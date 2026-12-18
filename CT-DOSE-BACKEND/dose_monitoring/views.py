from collections import defaultdict
from django.db.models import Avg, Count, Q
from django.db.models.functions import TruncMonth
from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.response import Response
from rest_framework.views import APIView
from accounts.models import Hospital, User, default_dose_threshold_settings
from accounts.permissions import IsActiveAuthenticated, IsAdminOrReadOnly, IsAdminOrTechnician
from alerts.models import DoseAlert
from alerts.serializers import DoseAlertSerializer
from audit.utils import log_audit
from patients.models import Patient
from scanners.models import CTScanner
from scans.models import CTScan
from scans.serializers import CTScanSerializer
from .models import DoseReferenceLevel
from .serializers import DoseReferenceLevelSerializer
from .services import evaluate_dose_against_drl
from .vatrack_analytics import get_vatrack_analytics_payload, import_dosewatch_csv


def _scope_scans_for_user(qs, user, params):
    if user.role == User.Role.DOCTOR:
        qs = qs.filter(
            Q(referring_doctor__user=user)
            | Q(patient__referring_doctor__user=user)
            | Q(alert__assignments__assigned_doctor__user=user)
            | (Q(department=user.department) if user.department_id else Q(pk__isnull=True))
        ).distinct()
    elif user.role == User.Role.VIEWER and user.department_id:
        qs = qs.filter(department=user.department)

    date_from = params.get("date_from")
    if date_from:
        qs = qs.filter(scan_date__gte=date_from)
    date_to = params.get("date_to")
    if date_to:
        qs = qs.filter(scan_date__lte=date_to)
    department = params.get("department")
    if department:
        qs = qs.filter(department_id=department)
    scan_type = params.get("scan_type")
    if scan_type:
        qs = qs.filter(scan_type__iexact=scan_type)
    scanner = params.get("scanner")
    if scanner:
        qs = qs.filter(scanner_id=scanner)
    dataset_source = params.get("dataset_source")
    if dataset_source and dataset_source != "ALL":
        qs = qs.filter(dataset_source=dataset_source)
    return qs


class DoseReferenceLevelViewSet(viewsets.ModelViewSet):
    queryset = DoseReferenceLevel.objects.select_related(
        "hospital", "protocol", "scanner", "updated_by"
    ).all()
    serializer_class = DoseReferenceLevelSerializer
    permission_classes = [IsAdminOrReadOnly]
    filterset_fields = ["scan_type", "body_region", "patient_group", "protocol", "scanner", "is_active"]
    search_fields = ["name", "scan_type", "body_region", "clinical_guidance_source"]

    def perform_create(self, serializer):
        reason = serializer.validated_data.pop("reason", "Initial DRL configuration")
        drl = serializer.save(updated_by=self.request.user)
        log_audit(
            actor=self.request.user,
            action="DRL_CREATE",
            model_name="DoseReferenceLevel",
            object_id=drl.id,
            summary=f"Created DRL '{drl.name}' for {drl.scan_type} ({drl.patient_group}).",
            new_values={
                "ctdivol_warning": str(drl.ctdivol_warning),
                "ctdivol_critical": str(drl.ctdivol_critical),
                "dlp_warning": str(drl.dlp_warning),
                "dlp_critical": str(drl.dlp_critical),
            },
            reason=reason,
            request=self.request,
        )

    def perform_update(self, serializer):
        reason = serializer.validated_data.pop("reason", "")
        if not reason:
            reason = "Clinical DRL threshold update"
        prev = {
            "ctdivol_warning": str(serializer.instance.ctdivol_warning),
            "ctdivol_critical": str(serializer.instance.ctdivol_critical),
            "dlp_warning": str(serializer.instance.dlp_warning),
            "dlp_critical": str(serializer.instance.dlp_critical),
            "is_active": serializer.instance.is_active,
        }
        drl = serializer.save(updated_by=self.request.user)
        log_audit(
            actor=self.request.user,
            action="DRL_UPDATE",
            model_name="DoseReferenceLevel",
            object_id=drl.id,
            summary=f"Updated DRL '{drl.name}' ({drl.scan_type}).",
            previous_values=prev,
            new_values={
                "ctdivol_warning": str(drl.ctdivol_warning),
                "ctdivol_critical": str(drl.ctdivol_critical),
                "dlp_warning": str(drl.dlp_warning),
                "dlp_critical": str(drl.dlp_critical),
                "is_active": drl.is_active,
            },
            reason=reason,
            request=self.request,
        )


class DoseMonitoringListView(APIView):
    """GET /api/dose/ — Scan-wise dose monitoring against configured DRLs."""

    permission_classes = [IsActiveAuthenticated]

    def get(self, request):
        qs = _scope_scans_for_user(
            CTScan.objects.select_related(
                "patient", "scanner", "protocol", "department", "alert"
            ).all(),
            request.user,
            request.query_params,
        )
        items = []
        for scan in qs[:200]:
            ev = evaluate_dose_against_drl(
                ctdivol=scan.ctdivol,
                dlp=scan.dlp,
                hospital_id=scan.hospital_id,
                protocol=scan.protocol,
                scanner=scan.scanner,
                scan_type=scan.scan_type,
                body_region=scan.body_region,
                patient_group=scan.patient_group,
                age_group=scan.age_class or "ANY",
            )
            drl = ev["reference_level"]
            items.append(
                {
                    "id": scan.id,
                    "scan_id": scan.scan_id,
                    "study_id": scan.study_id,
                    "dataset_source": scan.dataset_source,
                    "patient_id": scan.patient_id,
                    "patient_code": scan.patient.patient_id,
                    "patient_name": scan.patient.full_name,
                    "scan_date": scan.scan_date,
                    "scan_time": scan.scan_time.strftime("%H:%M:%S"),
                    "scan_type": scan.scan_type,
                    "body_region": scan.body_region,
                    "patient_group": scan.patient_group,
                    "age_class": scan.age_class,
                    "edrl_status": scan.edrl_status,
                    "department_name": scan.department.name if scan.department else None,
                    "scanner_name": scan.scanner.name,
                    "scanner_model": scan.scanner.model_name or scan.scanner.name,
                    "protocol_name": scan.protocol.name if scan.protocol else scan.protocol_name,
                    "ctdivol": float(scan.ctdivol),
                    "ctdivol_unit": "mGy",
                    "base_ctdivol_reference": ev.get("base_ctdivol_reference"),
                    "ctdivol_reference_warning": float(drl.ctdivol_warning) if drl and drl.ctdivol_warning is not None else None,
                    "ctdivol_reference_critical": float(drl.ctdivol_critical) if drl and drl.ctdivol_critical is not None else None,
                    "ctdivol_percent_of_ref": ev.get("ctdivol_percent_of_ref"),
                    "ctdivol_status": ev["ctdivol_status"],
                    "dlp": float(scan.dlp),
                    "dlp_unit": "mGy·cm",
                    "base_dlp_reference": ev.get("base_dlp_reference"),
                    "dlp_reference_warning": float(drl.dlp_warning) if drl and drl.dlp_warning is not None else None,
                    "dlp_reference_critical": float(drl.dlp_critical) if drl and drl.dlp_critical is not None else None,
                    "dlp_percent_of_ref": ev.get("dlp_percent_of_ref"),
                    "dlp_status": ev["dlp_status"],
                    "dlp_source": scan.dlp_source,
                    "warning_percentage": ev.get("warning_percentage"),
                    "critical_percentage": ev.get("critical_percentage"),
                    "overall_status": ev["category"],
                    "reference_level_name": drl.name if drl else None,
                    "clinical_guidance_source": drl.clinical_guidance_source if drl else None,
                    "trigger_reason": ev["trigger_reason"],
                }
            )
        return Response({"count": len(items), "results": items})


class PatientDoseHistoryView(APIView):
    """GET /api/dose/patient/{id}/ — Patient historical dose trend, alert history & reviews."""

    permission_classes = [IsActiveAuthenticated]

    def get(self, request, pk):
        patient = Patient.objects.filter(pk=pk).first()
        if not patient:
            return Response({"detail": "Patient not found."}, status=status.HTTP_404_NOT_FOUND)

        scans = (
            CTScan.objects.filter(patient=patient)
            .select_related("scanner", "protocol", "department", "alert", "alert__reviewed_by")
            .prefetch_related("alert__reviews__reviewer")
            .order_by("scan_date", "scan_time")
        )

        history = []
        alert_history = []
        total_ctdivol = 0.0
        total_dlp = 0.0
        for scan in scans:
            ev = evaluate_dose_against_drl(
                ctdivol=scan.ctdivol,
                dlp=scan.dlp,
                hospital_id=scan.hospital_id,
                protocol=scan.protocol,
                scanner=scan.scanner,
                scan_type=scan.scan_type,
                body_region=scan.body_region,
                patient_group=scan.patient_group,
                age_group=scan.age_class or "ANY",
            )
            drl = ev["reference_level"]
            total_ctdivol += float(scan.ctdivol)
            total_dlp += float(scan.dlp)
            alert_obj = getattr(scan, "alert", None)
            reviews_list = []
            alert_payload = None
            if alert_obj:
                reviews_list = [
                    {
                        "id": r.id,
                        "reviewer_name": r.reviewer.full_name if r.reviewer else "Staff",
                        "reviewer_role": r.reviewer.role if r.reviewer else "",
                        "review_status": r.review_status,
                        "comments": r.comments,
                        "reviewed_at": r.reviewed_at,
                    }
                    for r in alert_obj.reviews.all()
                ]
                alert_payload = {
                    "id": alert_obj.id,
                    "alert_id": alert_obj.alert_id,
                    "scan_id": scan.scan_id,
                    "scan_type": scan.scan_type,
                    "scan_date": scan.scan_date,
                    "category": alert_obj.category,
                    "ctdivol_status": alert_obj.ctdivol_status,
                    "dlp_status": alert_obj.dlp_status,
                    "status": alert_obj.status,
                    "status_label": (
                        "New"
                        if alert_obj.status in ("NEW", "OPEN")
                        else alert_obj.get_status_display()
                    ),
                    "trigger_reason": alert_obj.trigger_reason,
                    "reviewed_by_name": (
                        alert_obj.reviewed_by.full_name if alert_obj.reviewed_by else None
                    ),
                    "reviewed_at": alert_obj.reviewed_at,
                    "closure_reason": alert_obj.closure_reason,
                    "reviews": reviews_list,
                    "created_at": alert_obj.created_at,
                }
                alert_history.append(alert_payload)

            history.append(
                {
                    "id": scan.id,
                    "scan_id": scan.scan_id,
                    "scan_date": scan.scan_date,
                    "scan_time": scan.scan_time.strftime("%H:%M:%S"),
                    "scan_type": scan.scan_type,
                    "body_region": scan.body_region,
                    "patient_group": scan.patient_group,
                    "scanner_name": scan.scanner.name,
                    "scanner_model": scan.scanner.model_name or scan.scanner.name,
                    "protocol_name": scan.protocol.name if scan.protocol else scan.protocol_name,
                    "ctdivol": float(scan.ctdivol),
                    "dlp": float(scan.dlp),
                    "ctdivol_reference": float(drl.ctdivol_warning) if drl and drl.ctdivol_warning is not None else None,
                    "dlp_reference": float(drl.dlp_warning) if drl and drl.dlp_warning is not None else None,
                    "ctdivol_status": ev["ctdivol_status"],
                    "dlp_status": ev["dlp_status"],
                    "ctdivol_percent_of_ref": ev.get("ctdivol_percent_of_ref"),
                    "dlp_percent_of_ref": ev.get("dlp_percent_of_ref"),
                    "status": ev["category"],
                    "dose_classification": ev["category"],
                    "cumulative_dlp": round(total_dlp, 2),
                    "alert": alert_payload,
                    "reviews": reviews_list,
                }
            )

        return Response(
            {
                "patient": {
                    "id": patient.id,
                    "patient_id": patient.patient_id,
                    "full_name": patient.full_name,
                    "age": patient.age,
                    "sex": patient.sex,
                    "hospital_registration_number": patient.hospital_registration_number,
                },
                "summary": {
                    "total_scans": len(history),
                    "cumulative_ctdivol": round(total_ctdivol, 2),
                    "cumulative_dlp": round(total_dlp, 2),
                    "average_ctdivol": round(total_ctdivol / len(history), 2) if history else 0,
                    "average_dlp": round(total_dlp / len(history), 2) if history else 0,
                    "normal_scans": sum(1 for s in history if s["status"] == "NORMAL"),
                    "warning_scans": sum(1 for s in history if s["status"] == "WARNING"),
                    "critical_scans": sum(1 for s in history if s["status"] == "CRITICAL"),
                },
                "scans": history,
                "alert_history": alert_history,
            }
        )


class DoseAnalyticsView(APIView):
    """GET /api/dose/analytics/ — Live DB-backed dashboard & comparison analytics."""

    permission_classes = [IsActiveAuthenticated]

    def get(self, request):
        params = request.query_params.copy()
        params.setdefault("dataset_source", "HOSPITAL_DEMO")
        scans_qs = _scope_scans_for_user(
            CTScan.objects.select_related(
                "patient", "scanner", "protocol", "department", "alert", "referring_doctor"
            ).all(),
            request.user,
            params,
        )

        patients_qs = Patient.objects.all()
        if request.query_params.get("department"):
            patients_qs = patients_qs.filter(department_id=request.query_params["department"])

        alerts_qs = DoseAlert.objects.filter(scan__in=scans_qs).exclude(category="NORMAL")
        active_alerts_qs = alerts_qs.exclude(status="CLOSED")

        now = timezone.now()
        monthly_scans = scans_qs.filter(
            scan_date__year=now.year, scan_date__month=now.month
        ).count()

        agg = scans_qs.aggregate(
            avg_ctdivol=Avg("ctdivol"),
            avg_dlp=Avg("dlp"),
        )

        # Monthly activity (line chart)
        monthly_rows = (
            scans_qs.annotate(month=TruncMonth("scan_date"))
            .values("month")
            .annotate(
                scan_count=Count("id"),
                avg_ctdivol=Avg("ctdivol"),
                avg_dlp=Avg("dlp"),
                alert_count=Count("alert", filter=Q(alert__category__in=["WARNING", "CRITICAL"])),
            )
            .order_by("month")
        )
        monthly_activity = [
            {
                "month": row["month"].strftime("%Y-%m") if row["month"] else "",
                "scan_count": row["scan_count"],
                "alert_count": row["alert_count"],
                "avg_ctdivol": round(float(row["avg_ctdivol"] or 0), 2),
                "avg_dlp": round(float(row["avg_dlp"] or 0), 2),
            }
            for row in monthly_rows
        ]

        # Dose trends & scan categories by scan_type (bar & pie charts)
        total_scans_count = scans_qs.count()
        type_rows = (
            scans_qs.values("scan_type")
            .annotate(
                scan_count=Count("id"),
                avg_ctdivol=Avg("ctdivol"),
                avg_dlp=Avg("dlp"),
                normal_count=Count("id", filter=Q(dose_classification="NORMAL")),
                warning_count=Count(
                    "id",
                    filter=Q(dose_classification="WARNING") | Q(alert__category="WARNING"),
                ),
                critical_count=Count(
                    "id",
                    filter=Q(dose_classification="CRITICAL") | Q(alert__category="CRITICAL"),
                ),
                alert_count=Count("alert", filter=Q(alert__category__in=["WARNING", "CRITICAL"])),
            )
            .order_by("-scan_count")
        )
        dose_trends = []
        scan_categories = []
        for row in type_rows:
            st = row["scan_type"]
            drl = DoseReferenceLevel.objects.filter(
                scan_type__iexact=st, is_active=True
            ).first()
            dose_trends.append(
                {
                    "scan_type": st,
                    "scan_count": row["scan_count"],
                    "normal_count": row["normal_count"],
                    "warning_count": row["warning_count"],
                    "critical_count": row["critical_count"],
                    "avg_ctdivol": round(float(row["avg_ctdivol"] or 0), 2),
                    "avg_dlp": round(float(row["avg_dlp"] or 0), 2),
                    "ref_ctdivol": float(drl.ctdivol_warning) if drl and drl.ctdivol_warning is not None else None,
                    "ref_ctdivol_critical": float(drl.ctdivol_critical) if drl and drl.ctdivol_critical is not None else None,
                    "ref_dlp": float(drl.dlp_warning) if drl and drl.dlp_warning is not None else None,
                    "ref_dlp_critical": float(drl.dlp_critical) if drl and drl.dlp_critical is not None else None,
                    "alert_count": row["alert_count"],
                }
            )
            scan_categories.append(
                {
                    "name": st,
                    "value": row["scan_count"],
                    "percentage": round((row["scan_count"] / total_scans_count) * 100, 1)
                    if total_scans_count
                    else 0,
                }
            )

        # Scanner-wise comparison
        scanner_rows = (
            scans_qs.values("scanner__id", "scanner__name", "scanner__manufacturer")
            .annotate(
                scan_count=Count("id"),
                avg_ctdivol=Avg("ctdivol"),
                avg_dlp=Avg("dlp"),
                alert_count=Count("alert", filter=Q(alert__category__in=["WARNING", "CRITICAL"])),
            )
            .order_by("-scan_count")
        )
        scanner_comparisons = [
            {
                "scanner_id": r["scanner__id"],
                "scanner_name": r["scanner__name"],
                "manufacturer": r["scanner__manufacturer"],
                "scan_count": r["scan_count"],
                "avg_ctdivol": round(float(r["avg_ctdivol"] or 0), 2),
                "avg_dlp": round(float(r["avg_dlp"] or 0), 2),
                "alert_count": r["alert_count"],
            }
            for r in scanner_rows
        ]

        # Protocol-wise comparison
        protocol_groups = defaultdict(list)
        for s in scans_qs:
            key = s.protocol.name if s.protocol else (s.protocol_name or s.scan_type)
            protocol_groups[key].append(s)

        protocol_comparisons = []
        for pname, plist in protocol_groups.items():
            avg_c = sum(float(x.ctdivol) for x in plist) / len(plist)
            avg_d = sum(float(x.dlp) for x in plist) / len(plist)
            sample = plist[0]
            ev = evaluate_dose_against_drl(
                ctdivol=sample.ctdivol,
                dlp=sample.dlp,
                hospital_id=sample.hospital_id,
                protocol=sample.protocol,
                scanner=sample.scanner,
                scan_type=sample.scan_type,
                body_region=sample.body_region,
                patient_group=sample.patient_group,
                age_group=sample.age_class or "ANY",
            )
            drl = ev["reference_level"]
            protocol_comparisons.append(
                {
                    "protocol_name": pname,
                    "scan_type": sample.scan_type,
                    "scan_count": len(plist),
                    "normal_count": sum(1 for x in plist if x.dose_classification == "NORMAL"),
                    "warning_count": sum(1 for x in plist if x.dose_classification == "WARNING"),
                    "critical_count": sum(1 for x in plist if x.dose_classification == "CRITICAL"),
                    "avg_ctdivol": round(avg_c, 2),
                    "avg_dlp": round(avg_d, 2),
                    "ref_ctdivol": float(drl.ctdivol_warning) if drl and drl.ctdivol_warning is not None else None,
                    "ref_dlp": float(drl.dlp_warning) if drl and drl.dlp_warning is not None else None,
                }
            )

        normal_scans = scans_qs.filter(dose_classification="NORMAL").count()
        warning_scans = scans_qs.filter(
            Q(dose_classification="WARNING") | Q(alert__category="WARNING")
        ).distinct().count()
        critical_scans = scans_qs.filter(
            Q(dose_classification="CRITICAL") | Q(alert__category="CRITICAL")
        ).distinct().count()
        no_ref_scans = scans_qs.filter(dose_classification="NO_REFERENCE").count()

        hospital = Hospital.objects.first()
        threshold_settings = (
            hospital.dose_threshold_settings
            if hospital and hospital.dose_threshold_settings
            else default_dose_threshold_settings()
        )

        recent_scans = CTScanSerializer(scans_qs.order_by("-scan_date", "-scan_time")[:6], many=True).data
        recent_alerts = DoseAlertSerializer(
            alerts_qs.select_related("scan", "patient", "reference_level", "reviewed_by").order_by("-created_at")[:6],
            many=True,
        ).data

        return Response(
            {
                "kpis": {
                    "total_patients": patients_qs.count(),
                    "total_scans": total_scans_count,
                    "normal_scans": normal_scans,
                    "warning_scans": warning_scans,
                    "critical_scans": critical_scans,
                    "no_reference_scans": no_ref_scans,
                    "scans_requiring_review": alerts_qs.count(),
                    "active_alerts": active_alerts_qs.count(),
                    "critical_alerts": active_alerts_qs.filter(category="CRITICAL").count(),
                    "warning_alerts": active_alerts_qs.filter(category="WARNING").count(),
                    "scanner_count": CTScanner.objects.filter(is_active=True).count(),
                    "monthly_scan_count": monthly_scans,
                    "avg_ctdivol": round(float(agg["avg_ctdivol"] or 0), 2),
                    "avg_dlp": round(float(agg["avg_dlp"] or 0), 2),
                },
                "dose_threshold_settings": threshold_settings,
                "monthly_activity": monthly_activity,
                "dose_trends": dose_trends,
                "scan_categories": scan_categories,
                "scanner_comparisons": scanner_comparisons,
                "protocol_comparisons": protocol_comparisons,
                "recent_scans": recent_scans,
                "recent_alerts": recent_alerts,
            }
        )


class VATrackAnalyticsView(APIView):
    """
    GET /api/dose/vatrack-analytics/
    9-panel coordinated visual analytics matching Alotaibi & Abukhodair (Technologies 2023, 11, 74).
    """

    permission_classes = [IsActiveAuthenticated]

    def get(self, request):
        return Response(get_vatrack_analytics_payload(request.query_params))


class VATrackCSVImportView(APIView):
    """
    POST /api/dose/dataset/import/
    Cleans, aggregates multi-step CT protocols, and evaluates DoseWatch CSV rows against Table 1 EDRLs.
    """

    permission_classes = [IsAdminOrTechnician]

    def post(self, request):
        csv_file = request.FILES.get("file")
        csv_text = request.data.get("csv_text")
        if csv_file:
            csv_text = csv_file.read().decode("utf-8", errors="replace")
        if not csv_text or not str(csv_text).strip():
            return Response(
                {"detail": "Upload a CSV file ('file') or provide 'csv_text'."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        summary = import_dosewatch_csv(str(csv_text), request.user, request=request)
        return Response(summary, status=status.HTTP_201_CREATED)


