from rest_framework import viewsets
from accounts.permissions import IsAdminOrReadOnly
from audit.utils import log_audit
from .models import CTScanner, ScanProtocol
from .serializers import CTScannerSerializer, ScanProtocolSerializer


class CTScannerViewSet(viewsets.ModelViewSet):
    queryset = CTScanner.objects.select_related("hospital", "department").all()
    serializer_class = CTScannerSerializer
    permission_classes = [IsAdminOrReadOnly]
    filterset_fields = ["hospital", "department", "manufacturer", "is_active"]
    search_fields = ["scanner_code", "name", "manufacturer", "serial_number"]

    def perform_create(self, serializer):
        scanner = serializer.save()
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

