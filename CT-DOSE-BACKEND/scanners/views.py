from decimal import Decimal
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response
from accounts.models import Hospital
from accounts.permissions import IsActiveAuthenticated, IsAdminOrReadOnly, IsAdminOrTechnician
from alerts.services import evaluate_and_sync_scan_alert
from audit.utils import log_audit
from patients.models import Patient
from scans.models import CTScan
from scans.serializers import CTScanSerializer
from .models import CTScanner, ScanProtocol
from .serializers import CTScannerSerializer, ScanProtocolSerializer


class CTScannerViewSet(viewsets.ModelViewSet):
    queryset = CTScanner.objects.select_related("hospital", "department").all()
    serializer_class = CTScannerSerializer
    permission_classes = [IsAdminOrReadOnly]
    filterset_fields = ["hospital", "department", "manufacturer", "is_active"]
    search_fields = ["scanner_code", "name", "manufacturer", "model_name", "serial_number"]

    def perform_create(self, serializer):
        hospital = serializer.validated_data.get("hospital") or self.request.user.hospital or Hospital.objects.first()
        scanner = serializer.save(hospital=hospital)
        log_audit(
            actor=self.request.user,
            action="CREATE_SCANNER",
            model_name="CTScanner",
            object_id=scanner.scanner_code,
            summary=f"Added CT scanner {scanner.name} ({scanner.manufacturer}).",
            request=self.request,
        )

    def perform_update(self, serializer):
        scanner = serializer.save()
        log_audit(
            actor=self.request.user,
            action="UPDATE_SCANNER",
            model_name="CTScanner",
            object_id=scanner.scanner_code,
            summary=f"Updated CT scanner {scanner.name}.",
            request=self.request,
        )

    @action(detail=True, methods=["get"], permission_classes=[IsActiveAuthenticated])
    def scans(self, request, pk=None):
        scanner = self.get_object()
        qs = (
            CTScan.objects.filter(scanner=scanner)
            .select_related(
                "patient",
                "hospital",
                "department",
                "scanner",
                "protocol",
                "referring_doctor",
                "technician",
                "alert",
            )
            .order_by("-scan_date", "-scan_time", "-id")[:100]
        )
        return Response(CTScanSerializer(qs, many=True).data)

    @action(
        detail=True,
        methods=["post"],
        url_path="simulate-scan",
        permission_classes=[IsAdminOrTechnician],
    )
    def simulate_scan(self, request, pk=None):
        """
        Records a simulated demonstration CT scan for this scanner until real DICOM/PACS
        scanner integration is connected. Evaluates DRLs and triggers alerts normally.
        """
        scanner = self.get_object()
        if not scanner.is_active:
            return Response(
                {"detail": "Scanner is marked inactive/maintenance; activate it before simulating telemetry."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        patient = Patient.objects.order_by("id").first()
        if not patient:
            return Response(
                {"detail": "At least one registered patient is required to record simulated scanner telemetry."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        scenario = (request.data.get("scenario") or "WARNING").upper()
        presets = {
            "NORMAL": ("Chest CT", "Chest", Decimal("8.00"), Decimal("310.00")),
            "WARNING": ("Head CT", "Head", Decimal("65.00"), Decimal("1050.00")),
            "CRITICAL": ("Chest CT", "Chest", Decimal("18.50"), Decimal("740.00")),
        }
        scan_type, body_region, default_ctdi, default_dlp = presets.get(
            scenario, presets["WARNING"]
        )
        ctdivol = Decimal(str(request.data.get("ctdivol") or default_ctdi))
        dlp = Decimal(str(request.data.get("dlp") or default_dlp))
        if ctdivol <= 0 or dlp < 0:
            return Response(
                {"detail": "CTDIvol must be > 0 and DLP cannot be negative."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        protocol = (
            ScanProtocol.objects.filter(scanner=scanner, is_active=True).first()
            or ScanProtocol.objects.filter(scan_type=scan_type, is_active=True).first()
        )
        scan = CTScan.objects.create(
            patient=patient,
            hospital=scanner.hospital,
            department=scanner.department or patient.department,
            scanner=scanner,
            protocol=protocol,
            protocol_name=protocol.name if protocol else f"Simulated {scan_type}",
            scan_type=scan_type,
            body_region=body_region,
            patient_group=CTScan.PatientGroup.ADULT,
            ctdivol=ctdivol,
            dlp=dlp,
            dlp_source=CTScan.DLPSource.SCANNER_REPORTED,
            number_of_phases=1,
            technician=request.user,
            dataset_source="SIMULATED_SCANNER",
            notes=f"Simulated scanner telemetry ({scenario}) — demonstration only, not live modality output.",
        )
        alert, evaluation = evaluate_and_sync_scan_alert(scan, actor=request.user, send_notifications=True)
        log_audit(
            actor=request.user,
            action="SIMULATE_SCANNER_DATA",
            model_name="CTScan",
            object_id=scan.scan_id,
            summary=f"Recorded simulated {scenario} scan on {scanner.scanner_code} ({ctdivol} mGy / {dlp} mGy*cm).",
            request=request,
        )
        return Response(
            {
                "simulated": True,
                "disclaimer": "Simulated scanner data for demonstration only; no live CT scanner modality connected.",
                "scan": CTScanSerializer(scan).data,
                "classification": evaluation["category"],
                "alert_id": alert.alert_id if alert else None,
            },
            status=status.HTTP_201_CREATED,
        )


class ScanProtocolViewSet(viewsets.ModelViewSet):
    queryset = ScanProtocol.objects.select_related("scanner").all()
    serializer_class = ScanProtocolSerializer
    permission_classes = [IsAdminOrReadOnly]
    filterset_fields = ["scan_type", "body_region", "patient_group", "scanner", "is_active"]
    search_fields = ["protocol_code", "name", "scan_type", "body_region"]

    def perform_create(self, serializer):
        protocol = serializer.save()
        log_audit(
            actor=self.request.user,
            action="CREATE_PROTOCOL",
            model_name="ScanProtocol",
            object_id=protocol.protocol_code,
            summary=f"Created scan protocol {protocol.name}.",
            request=self.request,
        )

    def perform_update(self, serializer):
        protocol = serializer.save()
        log_audit(
            actor=self.request.user,
            action="UPDATE_PROTOCOL",
            model_name="ScanProtocol",
            object_id=protocol.protocol_code,
            summary=f"Updated scan protocol {protocol.name}.",
            request=self.request,
        )

