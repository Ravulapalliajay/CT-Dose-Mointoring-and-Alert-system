import csv
from django.db.models import Q
from django.http import HttpResponse
from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response
from accounts.models import User
from accounts.permissions import IsActiveAuthenticated, IsAdminOrTechnician
from alerts.services import evaluate_and_sync_scan_alert
from audit.utils import log_audit
from config.cache_utils import build_analytics_cache_key, get_or_set_singleflight
from dose_monitoring.services import (
    classify_vatrack_age_class,
    compute_age_months,
    evaluate_table1_edrl,
)
from .models import CTScan
from .serializers import CTScanSerializer


class CTScanViewSet(viewsets.ModelViewSet):
    serializer_class = CTScanSerializer
    filterset_fields = [
        "patient",
        "scanner",
        "department",
        "scan_type",
        "body_region",
        "patient_group",
        "dose_classification",
        "referring_doctor",
    ]
    search_fields = [
        "scan_id",
        "patient__patient_id",
        "patient__full_name",
        "scan_type",
        "body_region",
        "scanner__name",
    ]
    ordering_fields = ["scan_date", "scan_time", "ctdivol", "dlp", "created_at"]

    def get_permissions(self):
        if self.action in ("create", "update", "partial_update"):
            return [IsAdminOrTechnician()]
        return [IsActiveAuthenticated()]

    def get_queryset(self):
        user = self.request.user
        qs = CTScan.objects.select_related(
            "patient",
            "hospital",
            "department",
            "scanner",
            "protocol",
            "referring_doctor",
            "technician",
            "alert",
        )
        if user.role == User.Role.DOCTOR:
            qs = qs.filter(
                Q(referring_doctor__user=user)
                | Q(patient__referring_doctor__user=user)
                | Q(alert__assignments__assigned_doctor__user=user)
                | (Q(department=user.department) if user.department_id else Q(pk__isnull=True))
            ).distinct()
        elif user.role == User.Role.VIEWER and user.department_id:
            qs = qs.filter(department=user.department)

        date_from = self.request.query_params.get("date_from")
        if date_from:
            qs = qs.filter(scan_date__gte=date_from)
        date_to = self.request.query_params.get("date_to")
        if date_to:
            qs = qs.filter(scan_date__lte=date_to)
        alert_category = self.request.query_params.get("alert_category")
        if alert_category:
            up = alert_category.upper()
            if up == "NORMAL":
                qs = qs.filter(
                    Q(dose_classification="NORMAL")
                    | (Q(alert__isnull=True) | Q(alert__category="NORMAL"))
                )
            elif up == "NO_REFERENCE":
                qs = qs.filter(dose_classification="NO_REFERENCE")
            else:
                qs = qs.filter(Q(alert__category=up) | Q(dose_classification=up))
        dataset_source = self.request.query_params.get("dataset_source")
        if dataset_source:
            qs = qs.filter(dataset_source=dataset_source)
        return qs

    def list(self, request, *args, **kwargs):
        cache_key = build_analytics_cache_key("scans_list", request.user, request.query_params, request.get_host())
        payload = get_or_set_singleflight(
            cache_key,
            lambda: super(CTScanViewSet, self).list(request, *args, **kwargs).data,
            ttl=300,
        )
        return Response(payload)

    def perform_create(self, serializer):
        patient = serializer.validated_data["patient"]
        scanner = serializer.validated_data["scanner"]
        protocol = serializer.validated_data.get("protocol")
        department = (
            serializer.validated_data.get("department")
            or patient.department
            or scanner.department
        )
        technician = serializer.validated_data.get("technician") or self.request.user
        referring_doctor = (
            serializer.validated_data.get("referring_doctor") or patient.referring_doctor
        )
        protocol_name = serializer.validated_data.get("protocol_name") or (
            protocol.name if protocol else ""
        )
        age_months = compute_age_months(patient.date_of_birth, serializer.validated_data.get("scan_date"))
        age_class = serializer.validated_data.get("age_class") or classify_vatrack_age_class(age_months)
        edrl_eval = evaluate_table1_edrl(
            body_part=f"{serializer.validated_data.get('scan_type', '')} {serializer.validated_data.get('body_region', '')}",
            age_months=age_months,
            weight_kg=float(patient.weight_kg) if patient.weight_kg is not None else None,
            ctdivol=serializer.validated_data["ctdivol"],
            dlp=serializer.validated_data["dlp"],
        )
        scan = serializer.save(
            hospital=patient.hospital,
            department=department,
            technician=technician,
            referring_doctor=referring_doctor,
            protocol_name=protocol_name,
            age_class=age_class,
            edrl_status=edrl_eval["status"],
            created_by=self.request.user,
        )
        log_audit(
            actor=self.request.user,
            action="CREATE_SCAN",
            model_name="CTScan",
            object_id=scan.scan_id,
            summary=(
                f"Recorded CT scan {scan.scan_id} for {scan.patient.patient_id} "
                f"({scan.scan_type}: CTDIvol={scan.ctdivol} mGy, DLP={scan.dlp} mGy·cm)."
            ),
            new_values={
                "ctdivol": str(scan.ctdivol),
                "dlp": str(scan.dlp),
                "dlp_source": scan.dlp_source,
            },
            request=self.request,
        )
        evaluate_and_sync_scan_alert(scan, actor=self.request.user, send_notifications=True)

    def perform_update(self, serializer):
        prev = {
            "ctdivol": str(serializer.instance.ctdivol),
            "dlp": str(serializer.instance.dlp),
            "scan_type": serializer.instance.scan_type,
            "number_of_phases": serializer.instance.number_of_phases,
        }
        scan = serializer.save(
            is_corrected=True,
            corrected_by=self.request.user,
            corrected_at=timezone.now(),
        )
        age_months = compute_age_months(scan.patient.date_of_birth, scan.scan_date)
        edrl_eval = evaluate_table1_edrl(
            body_part=f"{scan.scan_type} {scan.body_region}",
            age_months=age_months,
            weight_kg=float(scan.patient.weight_kg) if scan.patient.weight_kg is not None else None,
            ctdivol=scan.ctdivol,
            dlp=scan.dlp,
        )
        scan.age_class = classify_vatrack_age_class(age_months)
        scan.edrl_status = edrl_eval["status"]
        scan.save(update_fields=["age_class", "edrl_status"])
        log_audit(
            actor=self.request.user,
            action="CORRECT_SCAN",
            model_name="CTScan",
            object_id=scan.scan_id,
            summary=f"Corrected CT scan {scan.scan_id}.",
            previous_values=prev,
            new_values={
                "ctdivol": str(scan.ctdivol),
                "dlp": str(scan.dlp),
                "scan_type": scan.scan_type,
                "number_of_phases": scan.number_of_phases,
            },
            reason=scan.correction_reason,
            request=self.request,
        )
        evaluate_and_sync_scan_alert(scan, actor=self.request.user, send_notifications=True)

    @action(detail=False, methods=["get"])
    def export(self, request):
        qs = self.filter_queryset(self.get_queryset())
        response = HttpResponse(content_type="text/csv")
        response["Content-Disposition"] = 'attachment; filename="ct_scan_history.csv"'
        writer = csv.writer(response)
        writer.writerow([
            "Scan ID",
            "Patient ID",
            "Patient Name",
            "Scan Date",
            "Scan Time",
            "Scan Type",
            "Body Region",
            "Scanner",
            "CTDIvol (mGy)",
            "DLP (mGy*cm)",
            "DLP Source",
            "Alert Category",
            "Referring Doctor",
        ])
        for scan in qs[:1000]:
            alert = getattr(scan, "alert", None)
            writer.writerow([
                scan.scan_id,
                scan.patient.patient_id,
                scan.patient.full_name,
                scan.scan_date.isoformat(),
                scan.scan_time.strftime("%H:%M:%S"),
                scan.scan_type,
                scan.body_region,
                scan.scanner.name,
                str(scan.ctdivol),
                str(scan.dlp),
                scan.dlp_source,
                alert.category if alert else "NORMAL",
                scan.referring_doctor.full_name if scan.referring_doctor else "",
            ])
        return response

    def destroy(self, request, *args, **kwargs):
        return Response(
            {"detail": "Clinical CT scan history cannot be permanently deleted."},
            status=status.HTTP_405_METHOD_NOT_ALLOWED,
        )

