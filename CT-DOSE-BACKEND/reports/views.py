from collections import defaultdict
from django.db.models import Avg, Count, Q
from django.http import HttpResponse
from django.utils import timezone
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView
from accounts.models import Hospital
from accounts.permissions import IsActiveAuthenticated
from alerts.models import DoseAlert
from dose_monitoring.services import evaluate_dose_against_drl, resolve_applicable_drl
from patients.models import Patient
from scans.models import CTScan
from .pdf_generator import (
    generate_alert_history_pdf,
    generate_monthly_dose_pdf,
    generate_patient_dose_pdf,
    generate_protocol_comparison_pdf,
    generate_scanner_comparison_pdf,
    generate_single_scan_pdf,
)


def _pdf_response(pdf_bytes: bytes, filename: str) -> HttpResponse:
    response = HttpResponse(pdf_bytes, content_type="application/pdf")
    response["Content-Disposition"] = f'attachment; filename="{filename}"'
    return response


class PatientDoseReportView(APIView):
    permission_classes = [IsActiveAuthenticated]

    def get(self, request, pk):
        patient = Patient.objects.select_related("hospital", "department", "referring_doctor").filter(pk=pk).first()
        if not patient:
            return Response({"detail": "Patient not found."}, status=status.HTTP_404_NOT_FOUND)
        scans = (
            CTScan.objects.filter(patient=patient)
            .select_related("scanner", "protocol", "alert", "alert__acknowledged_by")
            .prefetch_related("alert__reviews__reviewer")
            .order_by("-scan_date", "-scan_time")
        )
        scan_rows = []
        for s in scans:
            drl = resolve_applicable_drl(
                hospital_id=s.hospital_id,
                protocol=s.protocol,
                scanner=s.scanner,
                scan_type=s.scan_type,
                body_region=s.body_region,
                patient_group=s.patient_group,
            )
            scan_rows.append({"scan": s, "drl": drl})

        pdf = generate_patient_dose_pdf(
            patient.hospital, patient, scan_rows, request.user.full_name
        )
        return _pdf_response(pdf, f"patient_dose_report_{patient.patient_id}.pdf")


class SingleScanReportView(APIView):
    permission_classes = [IsActiveAuthenticated]

    def get(self, request, pk):
        scan = (
            CTScan.objects.select_related(
                "patient",
                "hospital",
                "department",
                "scanner",
                "protocol",
                "referring_doctor",
                "technician",
                "alert",
                "alert__acknowledged_by",
            )
            .prefetch_related("alert__reviews__reviewer")
            .filter(pk=pk)
            .first()
        )
        if not scan:
            return Response({"detail": "Scan not found."}, status=status.HTTP_404_NOT_FOUND)

        drl = resolve_applicable_drl(
            hospital_id=scan.hospital_id,
            protocol=scan.protocol,
            scanner=scan.scanner,
            scan_type=scan.scan_type,
            body_region=scan.body_region,
            patient_group=scan.patient_group,
        )
        pdf = generate_single_scan_pdf(scan.hospital, scan, drl, request.user.full_name)
        return _pdf_response(pdf, f"ct_scan_report_{scan.scan_id}.pdf")


class MonthlyHospitalReportView(APIView):
    permission_classes = [IsActiveAuthenticated]

    def get(self, request):
        hospital = Hospital.objects.first()
        now = timezone.now()
        year = int(request.query_params.get("year", now.year))
        month = request.query_params.get("month")

        scans_qs = CTScan.objects.select_related(
            "patient", "scanner", "protocol", "alert", "alert__acknowledged_by"
        ).filter(scan_date__year=year)
        if month:
            scans_qs = scans_qs.filter(scan_date__month=int(month))
            period_label = f"{year}-{int(month):02d}"
        else:
            period_label = f"{year} (All Months)"

        if request.query_params.get("department"):
            scans_qs = scans_qs.filter(department_id=request.query_params["department"])

        agg = scans_qs.aggregate(avg_ctdivol=Avg("ctdivol"), avg_dlp=Avg("dlp"))
        alerts_qs = DoseAlert.objects.filter(scan__in=scans_qs).exclude(category="NORMAL")
        kpis = {
            "total_scans": scans_qs.count(),
            "scans_requiring_review": alerts_qs.count(),
            "active_alerts": alerts_qs.exclude(status="CLOSED").count(),
            "avg_ctdivol": round(float(agg["avg_ctdivol"] or 0), 2),
            "avg_dlp": round(float(agg["avg_dlp"] or 0), 2),
        }
        scans_data = [{"scan": s} for s in scans_qs.order_by("-scan_date", "-scan_time")]
        pdf = generate_monthly_dose_pdf(
            hospital, period_label, kpis, scans_data, request.user.full_name
        )
        return _pdf_response(pdf, f"monthly_dose_report_{period_label}.pdf")


class ScannerWiseReportView(APIView):
    permission_classes = [IsActiveAuthenticated]

    def get(self, request):
        hospital = Hospital.objects.first()
        rows = (
            CTScan.objects.values(
                "scanner__scanner_code",
                "scanner__name",
                "scanner__manufacturer",
            )
            .annotate(
                scan_count=Count("id"),
                avg_ctdivol=Avg("ctdivol"),
                avg_dlp=Avg("dlp"),
                alert_count=Count("alert", filter=Q(alert__category__in=["WARNING", "CRITICAL"])),
            )
            .order_by("-scan_count")
        )
        scanner_rows = [
            {
                "scanner_code": r["scanner__scanner_code"],
                "scanner_name": r["scanner__name"],
                "manufacturer": r["scanner__manufacturer"],
                "scan_count": r["scan_count"],
                "avg_ctdivol": round(float(r["avg_ctdivol"] or 0), 2),
                "avg_dlp": round(float(r["avg_dlp"] or 0), 2),
                "alert_count": r["alert_count"],
            }
            for r in rows
        ]
        pdf = generate_scanner_comparison_pdf(
            hospital, scanner_rows, request.user.full_name
        )
        return _pdf_response(pdf, "scanner_wise_dose_report.pdf")


class ProtocolWiseReportView(APIView):
    permission_classes = [IsActiveAuthenticated]

    def get(self, request):
        hospital = Hospital.objects.first()
        scans = CTScan.objects.select_related("protocol", "scanner", "alert").all()
        groups = defaultdict(list)
        for s in scans:
            key = s.protocol.name if s.protocol else (s.protocol_name or s.scan_type)
            groups[key].append(s)

        protocol_rows = []
        for pname, plist in groups.items():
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
            )
            drl = ev["reference_level"]
            alert_count = sum(
                1 for x in plist if getattr(x, "alert", None) and x.alert.category != "NORMAL"
            )
            protocol_rows.append(
                {
                    "protocol_name": pname,
                    "scan_type": sample.scan_type,
                    "scan_count": len(plist),
                    "avg_ctdivol": round(sum(float(x.ctdivol) for x in plist) / len(plist), 2),
                    "ref_ctdivol": float(drl.ctdivol_warning) if drl else None,
                    "avg_dlp": round(sum(float(x.dlp) for x in plist) / len(plist), 2),
                    "ref_dlp": float(drl.dlp_warning) if drl else None,
                    "alert_count": alert_count,
                }
            )
        pdf = generate_protocol_comparison_pdf(
            hospital, protocol_rows, request.user.full_name
        )
        return _pdf_response(pdf, "protocol_wise_dose_report.pdf")


class AlertHistoryReportView(APIView):
    permission_classes = [IsActiveAuthenticated]

    def get(self, request):
        hospital = Hospital.objects.first()
        alerts = (
            DoseAlert.objects.exclude(category="NORMAL")
            .select_related("patient", "scan", "acknowledged_by", "closed_by")
            .prefetch_related("reviews__reviewer")
            .order_by("-created_at")
        )
        if request.query_params.get("category"):
            alerts = alerts.filter(category=request.query_params["category"].upper())
        if request.query_params.get("status"):
            alerts = alerts.filter(status=request.query_params["status"].upper())

        pdf = generate_alert_history_pdf(hospital, alerts, request.user.full_name)
        return _pdf_response(pdf, "alert_history_report.pdf")

