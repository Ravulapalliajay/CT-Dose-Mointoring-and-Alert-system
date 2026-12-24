import io
import re
from datetime import timedelta
from django.conf import settings
from django.db import transaction
from django.db.models import Q
from django.http import HttpResponse
from django.utils import timezone
from PIL import Image, ImageDraw
from reportlab.graphics.barcode.qr import QrCodeWidget
from rest_framework import generics, status
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView
from accounts.models import User
from accounts.permissions import (
    IsActiveAuthenticated,
    IsAdminOrTechnician,
    IsClinicalStaff,
)
from alerts.models import DoseAlert
from alerts.serializers import DoseAlertSerializer
from audit.utils import get_client_ip, log_audit
from dose_monitoring.services import evaluate_dose_against_drl
from patients.models import MedicalRecord, Patient
from scans.models import CTScan
from scans.serializers import CTScanSerializer
from .models import PatientQRCode, QRAccessLog, generate_secure_qr_identifier
from .serializers import (
    PatientQRCodeSerializer,
    QRAccessLogSerializer,
    QRGenerateRequestSerializer,
    QRVerifyRequestSerializer,
)


def user_can_access_patient(user: User, patient: Patient) -> bool:
    if not user or not user.is_authenticated or not user.is_active:
        return False
    if user.role in (User.Role.ADMIN, User.Role.TECHNICIAN):
        return True
    if user.role == User.Role.DOCTOR:
        if patient.referring_doctor and patient.referring_doctor.user_id == user.id:
            return True
        if CTScan.objects.filter(patient=patient, referring_doctor__user=user).exists():
            return True
        if DoseAlert.objects.filter(
            patient=patient, assignments__assigned_doctor__user=user
        ).exists():
            return True
        if user.department_id and patient.department_id == user.department_id:
            return True
        return False
    if user.role == User.Role.VIEWER:
        if not user.department_id:
            return True
        return patient.department_id == user.department_id
    return False


def _scope_qr_queryset(user: User):
    qs = PatientQRCode.objects.select_related(
        "patient",
        "patient__hospital",
        "patient__department",
        "patient__referring_doctor",
        "created_by",
        "revoked_by",
    ).all()
    if user.role == User.Role.DOCTOR:
        qs = qs.filter(
            Q(patient__referring_doctor__user=user)
            | Q(patient__scans__referring_doctor__user=user)
            | Q(patient__alerts__assignments__assigned_doctor__user=user)
            | (
                Q(patient__department=user.department)
                if user.department_id
                else Q(pk__isnull=True)
            )
        ).distinct()
    elif user.role == User.Role.VIEWER and user.department_id:
        qs = qs.filter(patient__department=user.department)
    return qs


class QRDashboardView(APIView):
    permission_classes = [IsActiveAuthenticated]

    def get(self, request):
        qr_qs = _scope_qr_queryset(request.user)
        now = timezone.now()
        # Synchronize expired status only when rows actually need updating (avoids write locks on GET)
        expired_qs = qr_qs.filter(status=PatientQRCode.Status.ACTIVE, expires_at__lt=now)
        if expired_qs.exists():
            expired_qs.update(status=PatientQRCode.Status.EXPIRED)

        patients_count = Patient.objects.count()
        total_qr = qr_qs.count()
        active_qr = qr_qs.filter(status=PatientQRCode.Status.ACTIVE).count()
        inactive_qr = qr_qs.filter(status=PatientQRCode.Status.INACTIVE).count()
        revoked_qr = qr_qs.filter(status=PatientQRCode.Status.REVOKED).count()
        expired_qr = qr_qs.filter(status=PatientQRCode.Status.EXPIRED).count()

        recent_qr_codes = PatientQRCodeSerializer(qr_qs[:8], many=True).data
        recent_logs_qs = QRAccessLog.objects.select_related(
            "patient_qr__patient", "accessed_by"
        )
        if request.user.role == User.Role.VIEWER:
            recent_logs_qs = recent_logs_qs.filter(accessed_by=request.user)
        recent_access_logs = QRAccessLogSerializer(
            recent_logs_qs[:8], many=True
        ).data

        return Response(
            {
                "kpis": {
                    "total_patients": patients_count,
                    "total_qr_codes": total_qr,
                    "active_qr_codes": active_qr,
                    "inactive_qr_codes": inactive_qr,
                    "revoked_qr_codes": revoked_qr,
                    "expired_qr_codes": expired_qr,
                },
                "recent_qr_codes": recent_qr_codes,
                "recent_access_logs": recent_access_logs,
            }
        )


class QRCodeListView(generics.ListAPIView):
    serializer_class = PatientQRCodeSerializer
    permission_classes = [IsActiveAuthenticated]
    filterset_fields = ["status", "patient"]
    search_fields = ["patient__patient_id", "patient__full_name", "patient__hospital_registration_number"]
    ordering_fields = ["created_at", "status", "revoked_at", "patient__registration_date"]

    def get_queryset(self):
        return _scope_qr_queryset(self.request.user)


class QRCodeDetailView(APIView):
    permission_classes = [IsActiveAuthenticated]

    def get(self, request, qr_id):
        qr = _scope_qr_queryset(request.user).filter(pk=qr_id).first()
        if not qr:
            return Response({"detail": "QR record not found."}, status=status.HTTP_404_NOT_FOUND)
        if qr.status == PatientQRCode.Status.ACTIVE and qr.expires_at and qr.expires_at < timezone.now():
            qr.status = PatientQRCode.Status.EXPIRED
            qr.save(update_fields=["status", "updated_at"])
        logs = QRAccessLog.objects.filter(patient_qr=qr).select_related("accessed_by")[:20]
        return Response(
            {
                "qr": PatientQRCodeSerializer(qr).data,
                "access_logs": QRAccessLogSerializer(logs, many=True).data,
            }
        )


class QRGenerateView(APIView):
    permission_classes = [IsAdminOrTechnician]

    def post(self, request):
        serializer = QRGenerateRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        patient_ref = str(serializer.validated_data["patient"]).strip()
        if patient_ref.isdigit():
            patient = Patient.objects.filter(pk=int(patient_ref)).first()
        else:
            patient = Patient.objects.filter(patient_id__iexact=patient_ref).first()
        if not patient:
            return Response({"detail": "Patient not found."}, status=status.HTTP_404_NOT_FOUND)

        expires_at = serializer.validated_data.get("expires_at")
        days = serializer.validated_data.get("expires_in_days")
        if not expires_at and days:
            expires_at = timezone.now() + timedelta(days=days)

        ip = get_client_ip(request)
        with transaction.atomic():
            existing = (
                PatientQRCode.objects.select_for_update()
                .filter(patient=patient, status=PatientQRCode.Status.ACTIVE)
                .first()
            )
            if existing:
                if existing.expires_at and existing.expires_at < timezone.now():
                    existing.status = PatientQRCode.Status.EXPIRED
                    existing.save(update_fields=["status", "updated_at"])
                else:
                    return Response(
                        PatientQRCodeSerializer(existing).data,
                        status=status.HTTP_200_OK,
                    )

            qr = PatientQRCode.objects.create(
                patient=patient,
                qr_identifier=generate_secure_qr_identifier(),
                status=PatientQRCode.Status.ACTIVE,
                created_by=request.user,
                expires_at=expires_at,
            )
            QRAccessLog.objects.create(
                patient_qr=qr,
                accessed_by=request.user,
                access_status=QRAccessLog.AccessStatus.SUCCESS,
                action=QRAccessLog.Action.GENERATE,
                details=f"Generated QR record #{qr.id} for {patient.patient_id}.",
                ip_address=ip,
            )
            log_audit(
                actor=request.user,
                action="QR_GENERATE",
                model_name="PatientQRCode",
                object_id=qr.id,
                summary=f"Generated active QR record #{qr.id} for patient {patient.patient_id}.",
                request=request,
            )
        return Response(PatientQRCodeSerializer(qr).data, status=status.HTTP_201_CREATED)


class QRByPatientView(APIView):
    permission_classes = [IsActiveAuthenticated]

    def get(self, request, patient_id):
        if str(patient_id).isdigit():
            patient = Patient.objects.filter(pk=int(patient_id)).first()
        else:
            patient = Patient.objects.filter(patient_id__iexact=str(patient_id)).first()

        if not patient:
            return Response({"detail": "Patient not found."}, status=status.HTTP_404_NOT_FOUND)
        if not user_can_access_patient(request.user, patient):
            return Response(
                {"detail": "You do not have permission to view this patient's QR record."},
                status=status.HTTP_403_FORBIDDEN,
            )

        qr = (
            PatientQRCode.objects.filter(patient=patient, status=PatientQRCode.Status.ACTIVE)
            .select_related("patient", "patient__hospital", "patient__department", "created_by")
            .first()
        )
        if not qr:
            qr = (
                PatientQRCode.objects.filter(patient=patient)
                .select_related("patient", "patient__hospital", "patient__department", "created_by", "revoked_by")
                .order_by("-created_at")
                .first()
            )
        if not qr:
            return Response({"detail": "No QR code exists for this patient."}, status=status.HTTP_404_NOT_FOUND)
        if qr.status == PatientQRCode.Status.ACTIVE and qr.expires_at and qr.expires_at < timezone.now():
            qr.status = PatientQRCode.Status.EXPIRED
            qr.save(update_fields=["status", "updated_at"])
        return Response(PatientQRCodeSerializer(qr).data)


class QRRevokeView(APIView):
    permission_classes = [IsAdminOrTechnician]

    def post(self, request, qr_id):
        ip = get_client_ip(request)
        with transaction.atomic():
            qr = PatientQRCode.objects.select_for_update().select_related("patient").filter(pk=qr_id).first()
            if not qr:
                return Response({"detail": "QR code record not found."}, status=status.HTTP_404_NOT_FOUND)
            if qr.status == PatientQRCode.Status.REVOKED:
                return Response(PatientQRCodeSerializer(qr).data, status=status.HTTP_200_OK)

            qr.status = PatientQRCode.Status.REVOKED
            qr.revoked_at = timezone.now()
            qr.revoked_by = request.user
            qr.save(update_fields=["status", "revoked_at", "revoked_by", "updated_at"])

            QRAccessLog.objects.create(
                patient_qr=qr,
                accessed_by=request.user,
                access_status=QRAccessLog.AccessStatus.REVOKED,
                action=QRAccessLog.Action.REVOKE,
                details=f"Revoked QR record #{qr.id} for {qr.patient.patient_id}.",
                ip_address=ip,
            )
            log_audit(
                actor=request.user,
                action="QR_REVOKE",
                model_name="PatientQRCode",
                object_id=qr.id,
                summary=f"Revoked QR record #{qr.id} for patient {qr.patient.patient_id}.",
                reason=request.data.get("reason", "Staff revocation"),
                request=request,
            )
        return Response(PatientQRCodeSerializer(qr).data)


class QRRegenerateView(APIView):
    permission_classes = [IsAdminOrTechnician]

    def post(self, request, qr_id):
        ip = get_client_ip(request)
        days = request.data.get("expires_in_days")
        expires_at = (
            timezone.now() + timedelta(days=int(days))
            if days
            else None
        )

        with transaction.atomic():
            old_qr = PatientQRCode.objects.select_for_update().select_related("patient").filter(pk=qr_id).first()
            if not old_qr:
                return Response({"detail": "QR code record not found."}, status=status.HTTP_404_NOT_FOUND)

            patient = old_qr.patient
            # Revoke all active QR codes for this patient atomically
            now = timezone.now()
            PatientQRCode.objects.filter(
                patient=patient, status=PatientQRCode.Status.ACTIVE
            ).update(
                status=PatientQRCode.Status.REVOKED,
                revoked_at=now,
                revoked_by=request.user,
                updated_at=now,
            )

            new_qr = PatientQRCode.objects.create(
                patient=patient,
                qr_identifier=generate_secure_qr_identifier(),
                status=PatientQRCode.Status.ACTIVE,
                created_by=request.user,
                expires_at=expires_at,
            )
            QRAccessLog.objects.create(
                patient_qr=new_qr,
                accessed_by=request.user,
                access_status=QRAccessLog.AccessStatus.SUCCESS,
                action=QRAccessLog.Action.REGENERATE,
                details=f"Regenerated QR record #{new_qr.id} (replaced #{old_qr.id}) for {patient.patient_id}.",
                ip_address=ip,
            )
            log_audit(
                actor=request.user,
                action="QR_REGENERATE",
                model_name="PatientQRCode",
                object_id=new_qr.id,
                summary=f"Regenerated QR record #{new_qr.id} for {patient.patient_id}; previous QR #{old_qr.id} revoked.",
                request=request,
            )
        return Response(PatientQRCodeSerializer(new_qr).data, status=status.HTTP_201_CREATED)


def _extract_qr_token(raw_value: str) -> str:
    val = (raw_value or "").strip()
    if "/qr/scan/" in val:
        val = val.split("/qr/scan/")[-1].split("?")[0].split("#")[0].strip("/")
    match = re.search(r"(QR-[A-Za-z0-9_-]+)", val)
    return match.group(1) if match else val


def _build_qr_png_bytes(content: str) -> bytes:
    widget = QrCodeWidget(content)
    widget.getBounds()
    modules = widget.qr.getModuleCount()
    cell = 10
    pad = 4
    img_size = max(120, (modules + 2 * pad) * cell)
    img = Image.new("RGB", (img_size, img_size), "#FFFFFF")
    draw = ImageDraw.Draw(img)
    for r in range(modules):
        for c in range(modules):
            if widget.qr.isDark(r, c):
                x0 = (pad + c) * cell
                y0 = (pad + r) * cell
                draw.rectangle([x0, y0, x0 + cell - 1, y0 + cell - 1], fill="#0F2942")
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def _verify_token_and_build_response(request, raw_token: str) -> Response:
    token = _extract_qr_token(raw_token)
    ip = get_client_ip(request)

    qr = (
        PatientQRCode.objects.select_related(
            "patient",
            "patient__hospital",
            "patient__department",
            "patient__referring_doctor",
            "patient__medical_record",
        )
        .filter(qr_identifier=token)
        .first()
    )

    if not qr:
        QRAccessLog.objects.create(
            patient_qr=None,
            accessed_by=request.user,
            access_status=QRAccessLog.AccessStatus.INVALID,
            action=QRAccessLog.Action.VERIFY,
            details="Rejected invalid or unknown QR token.",
            ip_address=ip,
        )
        log_audit(
            actor=request.user,
            action="QR_VERIFY_INVALID",
            model_name="PatientQRCode",
            object_id="unknown",
            summary="Rejected unrecognized QR verification attempt.",
            request=request,
        )
        return Response(
            {"detail": "Invalid or unrecognized QR code."},
            status=status.HTTP_404_NOT_FOUND,
        )

    if qr.status == PatientQRCode.Status.INACTIVE:
        QRAccessLog.objects.create(
            patient_qr=qr,
            accessed_by=request.user,
            access_status=QRAccessLog.AccessStatus.INACTIVE,
            action=QRAccessLog.Action.VERIFY,
            details=f"Blocked inactive QR record #{qr.id} for {qr.patient.patient_id}.",
            ip_address=ip,
        )
        log_audit(
            actor=request.user,
            action="QR_VERIFY_INACTIVE",
            model_name="PatientQRCode",
            object_id=qr.id,
            summary=f"Blocked inactive QR verification attempt for {qr.patient.patient_id}.",
            request=request,
        )
        return Response(
            {"detail": "This QR code is currently INACTIVE and cannot retrieve patient records."},
            status=status.HTTP_403_FORBIDDEN,
        )

    if qr.status == PatientQRCode.Status.REVOKED:
        QRAccessLog.objects.create(
            patient_qr=qr,
            accessed_by=request.user,
            access_status=QRAccessLog.AccessStatus.REVOKED,
            action=QRAccessLog.Action.VERIFY,
            details=f"Blocked revoked QR record #{qr.id} for {qr.patient.patient_id}.",
            ip_address=ip,
        )
        log_audit(
            actor=request.user,
            action="QR_VERIFY_REVOKED",
            model_name="PatientQRCode",
            object_id=qr.id,
            summary=f"Blocked revoked QR verification attempt for {qr.patient.patient_id}.",
            request=request,
        )
        return Response(
            {"detail": "This QR code has been revoked and cannot retrieve patient records."},
            status=status.HTTP_403_FORBIDDEN,
        )

    if qr.status == PatientQRCode.Status.EXPIRED or (
        qr.expires_at and qr.expires_at < timezone.now()
    ):
        if qr.status != PatientQRCode.Status.EXPIRED:
            qr.status = PatientQRCode.Status.EXPIRED
            qr.save(update_fields=["status", "updated_at"])
        QRAccessLog.objects.create(
            patient_qr=qr,
            accessed_by=request.user,
            access_status=QRAccessLog.AccessStatus.EXPIRED,
            action=QRAccessLog.Action.VERIFY,
            details=f"Blocked expired QR record #{qr.id} for {qr.patient.patient_id}.",
            ip_address=ip,
        )
        log_audit(
            actor=request.user,
            action="QR_VERIFY_EXPIRED",
            model_name="PatientQRCode",
            object_id=qr.id,
            summary=f"Blocked expired QR verification attempt for {qr.patient.patient_id}.",
            request=request,
        )
        return Response(
            {"detail": "This QR code has expired. Please regenerate a new QR code."},
            status=status.HTTP_410_GONE,
        )

    patient = qr.patient
    if not user_can_access_patient(request.user, patient):
        QRAccessLog.objects.create(
            patient_qr=qr,
            accessed_by=request.user,
            access_status=QRAccessLog.AccessStatus.UNAUTHORIZED,
            action=QRAccessLog.Action.VERIFY,
            details=f"Denied unauthorized QR access for {patient.patient_id} by {request.user.role}.",
            ip_address=ip,
        )
        log_audit(
            actor=request.user,
            action="QR_VERIFY_UNAUTHORIZED",
            model_name="PatientQRCode",
            object_id=qr.id,
            summary=f"Denied unauthorized QR access to {patient.patient_id}.",
            request=request,
        )
        return Response(
            {"detail": "You do not have permission to access this patient's records."},
            status=status.HTTP_403_FORBIDDEN,
        )

    QRAccessLog.objects.create(
        patient_qr=qr,
        accessed_by=request.user,
        access_status=QRAccessLog.AccessStatus.SUCCESS,
        action=QRAccessLog.Action.VERIFY,
        details=f"Verified active QR record #{qr.id} for {patient.patient_id}.",
        ip_address=ip,
    )
    log_audit(
        actor=request.user,
        action="QR_VERIFY_SUCCESS",
        model_name="PatientQRCode",
        object_id=qr.id,
        summary=f"Verified QR record #{qr.id} for patient {patient.patient_id}.",
        request=request,
    )

    scans = (
        CTScan.objects.filter(patient=patient)
        .select_related("hospital", "scanner", "protocol", "department", "referring_doctor", "technician", "alert")
        .order_by("-scan_date", "-scan_time")
    )
    scans_list = list(scans)
    serialized_scans = CTScanSerializer(scans_list, many=True).data

    alerts = (
        DoseAlert.objects.filter(patient=patient)
        .exclude(category="NORMAL")
        .select_related("scan", "reference_level", "acknowledged_by", "closed_by")
        .prefetch_related("assignments__assigned_doctor", "reviews__reviewer")
        .order_by("-created_at")
    )
    serialized_alerts = DoseAlertSerializer(alerts, many=True).data

    ctdis = [float(s.ctdivol) for s in scans_list]
    dlps = [float(s.dlp) for s in scans_list]
    total_ctdivol = round(sum(ctdis), 2)
    total_dlp = round(sum(dlps), 2)
    scan_count = len(serialized_scans)

    dose_records = []
    for s in scans_list:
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
        dose_records.append(
            {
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
                "status": ev["category"],
            }
        )
    historical_ctdivol = list(reversed(dose_records))

    assigned_doctors = []
    for a in alerts:
        for assign in a.assignments.filter(is_active=True):
            assigned_doctors.append(assign.assigned_doctor.full_name)
    assigned_doctor = (
        assigned_doctors[0]
        if assigned_doctors
        else (patient.referring_doctor.full_name if patient.referring_doctor else "Unassigned")
    )

    clinical_review_status = "No Reviews Required"
    if serialized_alerts:
        latest_alert = serialized_alerts[0]
        if latest_alert.get("reviews"):
            clinical_review_status = latest_alert["reviews"][0]["review_status"].replace("_", " ")
        else:
            clinical_review_status = latest_alert["status"].replace("_", " ")

    mr = getattr(patient, "medical_record", None)
    if mr is None:
        mr, _ = MedicalRecord.objects.get_or_create(
            patient=patient,
            defaults={"medical_record_number": patient.hospital_registration_number},
        )

    frontend = getattr(settings, "FRONTEND_URL", "http://localhost:5173").rstrip("/")
    latest_dose_status = dose_records[0]["dose_status"] if dose_records else "NORMAL"

    return Response(
        {
            "qr_status": qr.status,
            "qr_id": qr.id,
            "qr_identifier": qr.qr_identifier,
            "qr_created_at": qr.created_at,
            "scan_url": f"{frontend}/qr/scan/{qr.qr_identifier}",
            "download_url": f"/qr/download/{patient.patient_id}/",
            "patient": {
                "id": patient.id,
                "patient_id": patient.patient_id,
                "full_name": patient.full_name,
                "date_of_birth": patient.date_of_birth.isoformat() if patient.date_of_birth else None,
                "age": patient.age,
                "sex": patient.sex,
                "gender": patient.get_sex_display(),
                "contact_phone": patient.contact_phone or "Not recorded",
                "contact_email": patient.contact_email or "Not recorded",
                "address": patient.address or "Not recorded",
                "hospital_name": patient.hospital.name if patient.hospital else "City General Medical Center",
                "hospital_registration_number": patient.hospital_registration_number,
                "registration_date": patient.registration_date.isoformat(),
                "department_name": patient.department.name if patient.department else None,
                "referring_doctor_name": (
                    patient.referring_doctor.full_name if patient.referring_doctor else None
                ),
            },
            "medical_info": {
                "medical_record_number": mr.medical_record_number,
                "referring_doctor_name": (
                    patient.referring_doctor.full_name if patient.referring_doctor else "Unassigned"
                ),
                "department_name": patient.department.name if patient.department else "General Radiology",
                "clinical_indication": mr.clinical_indication or "Routine diagnostic imaging evaluation",
                "previous_medical_history": mr.previous_medical_history or "None recorded",
                "allergies": mr.allergies or "No known allergies recorded",
            },
            "latest_scan": serialized_scans[0] if serialized_scans else None,
            "scans": serialized_scans,
            "dose_records": dose_records,
            "dose_monitoring": {
                "total_scans": scan_count,
                "latest_ctdivol": ctdis[0] if ctdis else 0,
                "latest_dlp": dlps[0] if dlps else 0,
                "highest_ctdivol": max(ctdis) if ctdis else 0,
                "highest_dlp": max(dlps) if dlps else 0,
                "cumulative_ctdivol": total_ctdivol,
                "cumulative_dlp": total_dlp,
                "average_ctdivol": round(total_ctdivol / scan_count, 2) if scan_count else 0,
                "average_dlp": round(total_dlp / scan_count, 2) if scan_count else 0,
                "dose_status": latest_dose_status,
                "historical_series": historical_ctdivol,
                "alerts": serialized_alerts,
                "active_alerts_count": sum(
                    1 for a in serialized_alerts if a["status"] != "CLOSED"
                ),
            },
            "additional": {
                "assigned_doctor": assigned_doctor,
                "scan_history_count": scan_count,
                "report_available": scan_count > 0,
                "patient_report_endpoint": f"/reports/patient/{patient.id}/",
                "clinical_review_status": clinical_review_status,
            },
        }
    )


class QRVerifyView(APIView):
    """
    POST /api/qr/verify/
    Verifies a scanned QR identifier or URL, enforces status and RBAC, logs access,
    and returns complete medical & CT dose records.
    """

    permission_classes = [IsActiveAuthenticated]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "qr_verify"

    def post(self, request):
        serializer = QRVerifyRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        return _verify_token_and_build_response(request, serializer.validated_data["qr_identifier"])


class QRScanByTokenView(APIView):
    """GET /api/qr/scan/{token}/ — Resolve protected QR token to authorized patient medical & dose record."""

    permission_classes = [IsActiveAuthenticated]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "qr_verify"

    def get(self, request, token):
        return _verify_token_and_build_response(request, token)


class QRDownloadView(APIView):
    """GET /api/qr/download/{patient_id}/ — Generate and download PNG QR image encoding only protected scan URL."""

    permission_classes = [IsActiveAuthenticated]

    def get(self, request, patient_id):
        if str(patient_id).isdigit():
            patient = Patient.objects.filter(pk=int(patient_id)).first()
        else:
            patient = Patient.objects.filter(patient_id__iexact=str(patient_id)).first()
        if not patient:
            return Response({"detail": "Patient not found."}, status=status.HTTP_404_NOT_FOUND)
        if not user_can_access_patient(request.user, patient):
            return Response(
                {"detail": "You do not have permission to download this patient's QR code."},
                status=status.HTTP_403_FORBIDDEN,
            )
        qr = (
            PatientQRCode.objects.filter(patient=patient, status=PatientQRCode.Status.ACTIVE).first()
            or PatientQRCode.objects.filter(patient=patient).order_by("-created_at").first()
        )
        if not qr:
            return Response({"detail": "No QR code found for patient."}, status=status.HTTP_404_NOT_FOUND)

        frontend = getattr(settings, "FRONTEND_URL", "http://localhost:5173").rstrip("/")
        scan_url = f"{frontend}/qr/scan/{qr.qr_identifier}"
        png_bytes = _build_qr_png_bytes(scan_url)

        QRAccessLog.objects.create(
            patient_qr=qr,
            accessed_by=request.user,
            access_status=QRAccessLog.AccessStatus.SUCCESS,
            action=QRAccessLog.Action.DOWNLOAD,
            details=f"Downloaded PNG QR card for {patient.patient_id}.",
            ip_address=get_client_ip(request),
        )
        resp = HttpResponse(png_bytes, content_type="image/png")
        resp["Content-Disposition"] = f'attachment; filename="patient_qr_{patient.patient_id}.png"'
        return resp


class QRToggleStatusView(APIView):
    """POST /api/qr/toggle-status/{qr_id}/ — Toggle QR code between ACTIVE and INACTIVE."""

    permission_classes = [IsAdminOrTechnician]

    def post(self, request, qr_id):
        ip = get_client_ip(request)
        requested_status = (request.data.get("status") or "").upper().strip()
        with transaction.atomic():
            qr = (
                PatientQRCode.objects.select_for_update()
                .select_related("patient")
                .filter(pk=qr_id)
                .first()
            )
            if not qr:
                return Response({"detail": "QR code record not found."}, status=status.HTTP_404_NOT_FOUND)
            if qr.status == PatientQRCode.Status.REVOKED and requested_status != PatientQRCode.Status.ACTIVE:
                return Response(
                    {"detail": "Revoked QR code cannot be deactivated; regenerate a new QR code."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            target = (
                requested_status
                if requested_status in (PatientQRCode.Status.ACTIVE, PatientQRCode.Status.INACTIVE)
                else (
                    PatientQRCode.Status.INACTIVE
                    if qr.status == PatientQRCode.Status.ACTIVE
                    else PatientQRCode.Status.ACTIVE
                )
            )
            if target == PatientQRCode.Status.ACTIVE:
                PatientQRCode.objects.filter(
                    patient=qr.patient, status=PatientQRCode.Status.ACTIVE
                ).exclude(pk=qr.pk).update(status=PatientQRCode.Status.INACTIVE)
                qr.status = PatientQRCode.Status.ACTIVE
                qr.revoked_at = None
                qr.revoked_by = None
                action = QRAccessLog.Action.ACTIVATE
                acc_status = QRAccessLog.AccessStatus.SUCCESS
            else:
                qr.status = PatientQRCode.Status.INACTIVE
                action = QRAccessLog.Action.DEACTIVATE
                acc_status = QRAccessLog.AccessStatus.INACTIVE
            qr.save(update_fields=["status", "revoked_at", "revoked_by", "updated_at"])

            QRAccessLog.objects.create(
                patient_qr=qr,
                accessed_by=request.user,
                access_status=acc_status,
                action=action,
                details=f"Set QR #{qr.id} ({qr.patient.patient_id}) status to {qr.status}.",
                ip_address=ip,
            )
            log_audit(
                actor=request.user,
                action=f"QR_{action}",
                model_name="PatientQRCode",
                object_id=qr.id,
                summary=f"Updated QR #{qr.id} ({qr.patient.patient_id}) status to {qr.status}.",
                request=request,
            )
        return Response(PatientQRCodeSerializer(qr).data)


class QRAccessHistoryView(generics.ListAPIView):
    queryset = QRAccessLog.objects.select_related(
        "patient_qr", "patient_qr__patient", "accessed_by"
    ).all()
    serializer_class = QRAccessLogSerializer
    permission_classes = [IsClinicalStaff]
    filterset_fields = ["access_status", "action", "patient_qr", "accessed_by"]
    search_fields = [
        "patient_qr__patient__patient_id",
        "patient_qr__patient__full_name",
        "accessed_by__email",
        "details",
    ]
    ordering_fields = ["access_time", "access_status", "action"]

