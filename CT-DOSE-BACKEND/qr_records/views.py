from datetime import timedelta
from django.db import transaction
from django.db.models import Q
from django.utils import timezone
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
from patients.models import Patient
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
        # Synchronize expired status cleanly
        qr_qs.filter(
            status=PatientQRCode.Status.ACTIVE, expires_at__lt=now
        ).update(status=PatientQRCode.Status.EXPIRED)

        patients_count = Patient.objects.count()
        total_qr = qr_qs.count()
        active_qr = qr_qs.filter(status=PatientQRCode.Status.ACTIVE).count()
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
    ordering_fields = ["created_at", "status", "revoked_at"]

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
        patient_pk = serializer.validated_data["patient"]
        patient = Patient.objects.filter(pk=patient_pk).first()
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


class QRVerifyView(APIView):
    """
    POST /api/qr/verify/
    Verifies a scanned QR identifier, checks active status/expiry and user role permissions,
    logs access without storing raw secret identifiers in plain text, and returns authorized clinical data.
    """

    permission_classes = [IsActiveAuthenticated]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "qr_verify"

    def post(self, request):
        serializer = QRVerifyRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        token = serializer.validated_data["qr_identifier"].strip()
        ip = get_client_ip(request)

        qr = (
            PatientQRCode.objects.select_related(
                "patient",
                "patient__hospital",
                "patient__department",
                "patient__referring_doctor",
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

        # Authorized verification succeeded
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
            .select_related("scanner", "protocol", "department", "referring_doctor", "technician", "alert")
            .order_by("-scan_date", "-scan_time")
        )
        serialized_scans = CTScanSerializer(scans, many=True).data

        alerts = (
            DoseAlert.objects.filter(patient=patient)
            .exclude(category="NORMAL")
            .select_related("scan", "reference_level", "acknowledged_by", "closed_by")
            .prefetch_related("assignments__assigned_doctor", "reviews__reviewer")
            .order_by("-created_at")
        )
        serialized_alerts = DoseAlertSerializer(alerts, many=True).data

        total_ctdivol = round(sum(float(s.ctdivol) for s in scans), 2)
        total_dlp = round(sum(float(s.dlp) for s in scans), 2)
        scan_count = len(serialized_scans)

        historical_ctdivol = [
            {
                "scan_id": s.scan_id,
                "scan_date": s.scan_date.isoformat(),
                "scan_type": s.scan_type,
                "ctdivol": float(s.ctdivol),
                "dlp": float(s.dlp),
                "status": evaluate_dose_against_drl(
                    ctdivol=s.ctdivol,
                    dlp=s.dlp,
                    hospital_id=s.hospital_id,
                    protocol=s.protocol,
                    scanner=s.scanner,
                    scan_type=s.scan_type,
                    body_region=s.body_region,
                    patient_group=s.patient_group,
                )["category"],
            }
            for s in reversed(list(scans))
        ]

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

        return Response(
            {
                "qr_status": qr.status,
                "qr_id": qr.id,
                "qr_created_at": qr.created_at,
                "patient": {
                    "id": patient.id,
                    "patient_id": patient.patient_id,
                    "full_name": patient.full_name,
                    "hospital_registration_number": patient.hospital_registration_number,
                    "registration_date": patient.registration_date.isoformat(),
                    "department_name": patient.department.name if patient.department else None,
                    "referring_doctor_name": (
                        patient.referring_doctor.full_name if patient.referring_doctor else None
                    ),
                },
                "latest_scan": serialized_scans[0] if serialized_scans else None,
                "scans": serialized_scans,
                "dose_monitoring": {
                    "total_scans": scan_count,
                    "cumulative_ctdivol": total_ctdivol,
                    "cumulative_dlp": total_dlp,
                    "average_ctdivol": round(total_ctdivol / scan_count, 2) if scan_count else 0,
                    "average_dlp": round(total_dlp / scan_count, 2) if scan_count else 0,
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

