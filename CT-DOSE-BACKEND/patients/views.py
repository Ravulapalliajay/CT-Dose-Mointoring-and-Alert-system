from django.db.models import Count, Max, Q, Sum
from django.shortcuts import get_object_or_404
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response
from accounts.models import Hospital, User
from accounts.permissions import IsActiveAuthenticated, IsAdminOrTechnician
from audit.utils import log_audit
from config.cache_utils import build_analytics_cache_key, get_or_set_singleflight
from .models import Patient
from .serializers import PatientSerializer


class PatientViewSet(viewsets.ModelViewSet):
    serializer_class = PatientSerializer
    filterset_fields = ["department", "referring_doctor", "sex", "hospital"]
    search_fields = ["patient_id", "full_name", "hospital_registration_number"]
    ordering_fields = ["registration_date", "full_name", "patient_id", "created_at"]

    def get_permissions(self):
        if self.action in ("create", "update", "partial_update"):
            return [IsAdminOrTechnician()]
        return [IsActiveAuthenticated()]

    def get_queryset(self):
        user = self.request.user
        qs = (
            Patient.objects.select_related("hospital", "department", "referring_doctor", "medical_record")
            .prefetch_related("qr_codes")
            .annotate(
                annotated_total_scans=Count("scans", distinct=True),
                annotated_ctdivol=Sum("scans__ctdivol"),
                annotated_dlp=Sum("scans__dlp"),
                annotated_last_scan=Max("scans__scan_date"),
                annotated_active_alerts=Count(
                    "alerts",
                    filter=Q(alerts__category__in=["WARNING", "CRITICAL"]) & ~Q(alerts__status="CLOSED"),
                    distinct=True,
                ),
            )
            .order_by("-created_at", "id")
        )
        if user.role == User.Role.DOCTOR:
            qs = qs.filter(
                Q(referring_doctor__user=user)
                | Q(scans__referring_doctor__user=user)
                | Q(alerts__assignments__assigned_doctor__user=user)
                | (Q(department=user.department) if user.department_id else Q(pk__isnull=True))
            ).distinct()
        elif user.role == User.Role.VIEWER and user.department_id:
            qs = qs.filter(department=user.department)
        return qs

    def list(self, request, *args, **kwargs):
        cache_key = build_analytics_cache_key("patients_list", request.user, request.query_params, request.get_host())
        payload = get_or_set_singleflight(
            cache_key,
            lambda: super(PatientViewSet, self).list(request, *args, **kwargs).data,
            ttl=300,
        )
        return Response(payload)

    def perform_create(self, serializer):
        hospital = serializer.validated_data.get("hospital") or self.request.user.hospital or Hospital.objects.first()
        patient = serializer.save(created_by=self.request.user, hospital=hospital)
        log_audit(
            actor=self.request.user,
            action="CREATE_PATIENT",
            model_name="Patient",
            object_id=patient.patient_id,
            summary=f"Registered patient {patient.patient_id} ({patient.full_name}).",
            new_values={
                "patient_id": patient.patient_id,
                "hospital_registration_number": patient.hospital_registration_number,
            },
            request=self.request,
        )

    def perform_update(self, serializer):
        prev = {
            "full_name": serializer.instance.full_name,
            "department": serializer.instance.department_id,
            "referring_doctor": serializer.instance.referring_doctor_id,
        }
        patient = serializer.save()
        log_audit(
            actor=self.request.user,
            action="UPDATE_PATIENT",
            model_name="Patient",
            object_id=patient.patient_id,
            summary=f"Updated patient {patient.patient_id}.",
            previous_values=prev,
            new_values={
                "full_name": patient.full_name,
                "department": patient.department_id,
                "referring_doctor": patient.referring_doctor_id,
            },
            request=self.request,
        )

    def get_object(self):
        queryset = self.filter_queryset(self.get_queryset())
        lookup = str(self.kwargs.get(self.lookup_field, "")).strip()
        if lookup.isdigit():
            obj = get_object_or_404(queryset, pk=int(lookup))
        else:
            obj = get_object_or_404(queryset, patient_id__iexact=lookup)
        self.check_object_permissions(self.request, obj)
        return obj

    @action(detail=True, methods=["get"], url_path="ct-scans")
    def ct_scans(self, request, pk=None):
        from scans.models import CTScan
        from scans.serializers import CTScanSerializer

        patient = self.get_object()
        scans = (
            CTScan.objects.filter(patient=patient)
            .select_related("patient", "hospital", "department", "scanner", "protocol", "referring_doctor", "technician", "alert")
            .order_by("-scan_date", "-scan_time")
        )
        return Response({"count": scans.count(), "results": CTScanSerializer(scans, many=True).data})

    @action(detail=True, methods=["get"], url_path="dose-history")
    def dose_history(self, request, pk=None):
        from alerts.models import DoseAlert
        from alerts.serializers import DoseAlertSerializer
        from dose_monitoring.services import evaluate_dose_against_drl
        from scans.models import CTScan

        patient = self.get_object()
        scans = (
            CTScan.objects.filter(patient=patient)
            .select_related("scanner", "protocol", "hospital", "department", "alert")
            .order_by("-scan_date", "-scan_time")
        )
        scan_list = list(scans)
        count = len(scan_list)
        ctdis = [float(s.ctdivol) for s in scan_list]
        dlps = [float(s.dlp) for s in scan_list]
        dose_records = []
        historical_series = []
        for s in scan_list:
            ev = evaluate_dose_against_drl(
                ctdivol=s.ctdivol,
                dlp=s.dlp,
                hospital_id=s.hospital_id,
                protocol=s.protocol,
                scanner=s.scanner,
                scan_type=s.scan_type,
                body_region=s.body_region,
                patient_group=s.patient_group,
                age_group=s.age_class or "ANY",
            )
            drl = ev["reference_level"]
            row = {
                "scan_id": s.scan_id,
                "scan_date": s.scan_date.isoformat(),
                "scan_time": s.scan_time.strftime("%H:%M:%S"),
                "scan_type": s.scan_type,
                "body_region": s.body_region,
                "scanner_model": s.scanner.model_name or s.scanner.name,
                "ctdivol": float(s.ctdivol),
                "dlp": float(s.dlp),
                "dose_status": ev["category"],
                "ctdivol_status": ev["ctdivol_status"],
                "dlp_status": ev["dlp_status"],
                "ctdivol_reference": float(drl.ctdivol_warning) if drl and drl.ctdivol_warning is not None else None,
                "dlp_reference": float(drl.dlp_warning) if drl and drl.dlp_warning is not None else None,
            }
            dose_records.append(row)
        historical_series = list(reversed(dose_records))

        alerts = (
            DoseAlert.objects.filter(patient=patient)
            .exclude(category="NORMAL")
            .select_related("scan", "reference_level", "acknowledged_by", "closed_by")
            .order_by("-created_at")
        )
        return Response(
            {
                "patient": PatientSerializer(patient).data,
                "summary": {
                    "total_scans": count,
                    "latest_ctdivol": ctdis[0] if ctdis else 0,
                    "latest_dlp": dlps[0] if dlps else 0,
                    "average_ctdivol": round(sum(ctdis) / count, 2) if count else 0,
                    "average_dlp": round(sum(dlps) / count, 2) if count else 0,
                    "highest_ctdivol": max(ctdis) if ctdis else 0,
                    "highest_dlp": max(dlps) if dlps else 0,
                    "cumulative_ctdivol": round(sum(ctdis), 2),
                    "cumulative_dlp": round(sum(dlps), 2),
                    "dose_status": dose_records[0]["dose_status"] if dose_records else "NORMAL",
                },
                "dose_records": dose_records,
                "historical_series": historical_series,
                "alerts": DoseAlertSerializer(alerts, many=True).data,
            }
        )

    def destroy(self, request, *args, **kwargs):
        return Response(
            {"detail": "Clinical patient records cannot be permanently deleted."},
            status=status.HTTP_405_METHOD_NOT_ALLOWED,
        )

