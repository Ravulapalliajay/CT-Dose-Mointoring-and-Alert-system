from datetime import timedelta
from django.db.models import Q
from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response
from accounts.models import Doctor, Hospital, User
from accounts.permissions import IsActiveAuthenticated, IsClinicalStaff, IsDoctorOrAdmin
from audit.utils import log_audit
from notifications.services import dispatch_alert_notifications
from .models import AlarmEvent, AlertAssignment, ClinicalReview, DoseAlert
from .serializers import (
    AlarmEventSerializer,
    AlertAssignmentSerializer,
    ClinicalReviewSerializer,
    DoseAlertSerializer,
)


class DoseAlertViewSet(viewsets.ModelViewSet):
    serializer_class = DoseAlertSerializer
    filterset_fields = ["category", "patient", "scan"]
    search_fields = ["alert_id", "patient__patient_id", "patient__full_name", "scan__scan_id", "scan__scan_type"]
    ordering_fields = ["created_at", "category", "status", "recorded_dlp", "recorded_ctdivol"]

    def get_permissions(self):
        if self.action in ("create", "acknowledge", "alarm_event", "test_alarm"):
            return [IsClinicalStaff()]
        if self.action in ("review", "assign", "close", "set_status"):
            return [IsDoctorOrAdmin()]
        return [IsActiveAuthenticated()]

    def get_queryset(self):
        user = self.request.user
        qs = DoseAlert.objects.select_related(
            "scan",
            "scan__scanner",
            "scan__department",
            "patient",
            "reference_level",
            "acknowledged_by",
            "closed_by",
        ).prefetch_related(
            "assignments__assigned_doctor",
            "assignments__assigned_by",
            "reviews__reviewer",
        )
        if user.role == User.Role.DOCTOR:
            qs = qs.filter(
                Q(assignments__assigned_doctor__user=user)
                | Q(scan__referring_doctor__user=user)
                | Q(patient__referring_doctor__user=user)
                | (Q(scan__department=user.department) if user.department_id else Q(pk__isnull=True))
            ).distinct()
        elif user.role == User.Role.VIEWER and user.department_id:
            qs = qs.filter(scan__department=user.department)

        department = self.request.query_params.get("department")
        if department:
            qs = qs.filter(scan__department_id=department)
        scanner = self.request.query_params.get("scanner")
        if scanner:
            qs = qs.filter(scan__scanner_id=scanner)
        scan_type = self.request.query_params.get("scan_type")
        if scan_type:
            qs = qs.filter(scan__scan_type__iexact=scan_type)
        date_from = self.request.query_params.get("date_from")
        if date_from:
            qs = qs.filter(scan__scan_date__gte=date_from)
        date_to = self.request.query_params.get("date_to")
        if date_to:
            qs = qs.filter(scan__scan_date__lte=date_to)
        status_param = self.request.query_params.get("status")
        if status_param:
            up = status_param.upper()
            if up in ("NEW", "OPEN"):
                qs = qs.filter(status__in=[DoseAlert.Status.NEW, DoseAlert.Status.OPEN])
            else:
                qs = qs.filter(status=up)
        return qs

    def perform_create(self, serializer):
        alert = serializer.save()
        AlarmEvent.objects.create(
            alert=alert,
            event_type=AlarmEvent.EventType.TRIGGERED,
            severity=alert.category,
            actor=self.request.user,
            details=f"Alert {alert.alert_id} created manually ({alert.category}).",
        )
        log_audit(
            actor=self.request.user,
            action="CREATE_ALERT",
            model_name="DoseAlert",
            object_id=alert.alert_id,
            summary=f"Created alert {alert.alert_id} ({alert.category}).",
            request=self.request,
        )
        dispatch_alert_notifications(alert, send_external=True)

    @action(detail=True, methods=["patch", "post"])
    def acknowledge(self, request, pk=None):
        alert = self.get_object()
        prev_status = alert.status
        if alert.status in (DoseAlert.Status.NEW, DoseAlert.Status.OPEN):
            alert.status = DoseAlert.Status.ACKNOWLEDGED
        alert.acknowledged_by = request.user
        alert.acknowledged_at = timezone.now()
        alert.save()
        AlarmEvent.objects.create(
            alert=alert,
            event_type=AlarmEvent.EventType.ACKNOWLEDGED,
            severity=alert.category,
            actor=request.user,
            details=request.data.get("notes") or f"Alert {alert.alert_id} acknowledged by {request.user.email}.",
        )
        log_audit(
            actor=request.user,
            action="ACKNOWLEDGE_ALERT",
            model_name="DoseAlert",
            object_id=alert.alert_id,
            summary=f"Acknowledged alert {alert.alert_id}.",
            previous_values={"status": prev_status},
            new_values={"status": alert.status},
            reason=request.data.get("notes", ""),
            request=request,
        )
        return Response(DoseAlertSerializer(alert).data)

    @action(detail=True, methods=["post"])
    def review(self, request, pk=None):
        alert = self.get_object()
        comments = (request.data.get("comments") or "").strip()
        if not comments:
            return Response(
                {"detail": "Clinical review comments are required."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        review_status = request.data.get(
            "review_status", ClinicalReview.ReviewStatus.JUSTIFIED_CLINICAL
        )
        review = ClinicalReview.objects.create(
            alert=alert,
            scan=alert.scan,
            reviewer=request.user,
            review_status=review_status,
            comments=comments,
        )
        prev_status = alert.status
        alert.reviewed_by = request.user
        alert.reviewed_at = timezone.now()
        requested_alert_status = (request.data.get("alert_status") or "").upper()
        if requested_alert_status in (
            DoseAlert.Status.UNDER_REVIEW,
            DoseAlert.Status.REVIEWED,
        ):
            alert.status = requested_alert_status
        elif alert.status in (DoseAlert.Status.NEW, DoseAlert.Status.OPEN, DoseAlert.Status.ACKNOWLEDGED):
            alert.status = DoseAlert.Status.UNDER_REVIEW
        alert.save(update_fields=["status", "reviewed_by", "reviewed_at", "updated_at"])

        log_audit(
            actor=request.user,
            action="REVIEW_ALERT",
            model_name="DoseAlert",
            object_id=alert.alert_id,
            summary=f"Added clinical review ({review_status}) on alert {alert.alert_id}.",
            previous_values={"status": prev_status},
            new_values={"status": alert.status, "review_status": review_status},
            reason=comments,
            request=request,
        )
        return Response(
            {
                "review": ClinicalReviewSerializer(review).data,
                "alert": DoseAlertSerializer(alert).data,
            },
            status=status.HTTP_201_CREATED,
        )

    @action(detail=True, methods=["patch", "post"], url_path="set-status")
    def set_status(self, request, pk=None):
        alert = self.get_object()
        target_status = (request.data.get("status") or "").upper()
        allowed = {
            DoseAlert.Status.NEW,
            DoseAlert.Status.OPEN,
            DoseAlert.Status.UNDER_REVIEW,
            DoseAlert.Status.REVIEWED,
            DoseAlert.Status.CLOSED,
        }
        if target_status not in allowed:
            return Response(
                {"detail": "Invalid alert status. Allowed: NEW, UNDER_REVIEW, REVIEWED, CLOSED."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        prev_status = alert.status
        alert.status = target_status
        if target_status in (DoseAlert.Status.UNDER_REVIEW, DoseAlert.Status.REVIEWED):
            alert.reviewed_by = request.user
            alert.reviewed_at = timezone.now()
        if target_status == DoseAlert.Status.CLOSED:
            reason = (request.data.get("closure_reason") or request.data.get("notes") or "").strip()
            if not reason:
                return Response(
                    {"detail": "A documented closure reason is required when closing an alert."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            alert.closed_by = request.user
            alert.closed_at = timezone.now()
            alert.closure_reason = reason
        alert.save()
        log_audit(
            actor=request.user,
            action="UPDATE_ALERT_STATUS",
            model_name="DoseAlert",
            object_id=alert.alert_id,
            summary=f"Changed alert {alert.alert_id} status from {prev_status} to {target_status}.",
            previous_values={"status": prev_status},
            new_values={"status": target_status},
            reason=request.data.get("notes", ""),
            request=request,
        )
        return Response(DoseAlertSerializer(alert).data)

    @action(detail=True, methods=["post"])
    def assign(self, request, pk=None):
        alert = self.get_object()
        doctor_id = request.data.get("assigned_doctor")
        doctor = Doctor.objects.filter(pk=doctor_id, is_active=True).first()
        if not doctor:
            return Response(
                {"detail": "Valid active doctor is required for assignment."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        AlertAssignment.objects.filter(alert=alert, is_active=True).update(is_active=False)
        assignment = AlertAssignment.objects.create(
            alert=alert,
            assigned_doctor=doctor,
            assigned_by=request.user,
            notes=request.data.get("notes", ""),
            is_active=True,
        )
        if alert.status == DoseAlert.Status.OPEN:
            alert.status = DoseAlert.Status.UNDER_REVIEW
            alert.save(update_fields=["status", "updated_at"])
        dispatch_alert_notifications(alert, send_external=True)
        log_audit(
            actor=request.user,
            action="ASSIGN_ALERT",
            model_name="DoseAlert",
            object_id=alert.alert_id,
            summary=f"Assigned alert {alert.alert_id} to {doctor.full_name}.",
            request=request,
        )
        return Response(AlertAssignmentSerializer(assignment).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=["post"])
    def close(self, request, pk=None):
        alert = self.get_object()
        reason = (request.data.get("closure_reason") or "").strip()
        if not reason:
            return Response(
                {"detail": "A documented closure reason is required to close an alert."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        prev_status = alert.status
        alert.status = DoseAlert.Status.CLOSED
        alert.closed_by = request.user
        alert.closed_at = timezone.now()
        alert.closure_reason = reason
        alert.save()
        log_audit(
            actor=request.user,
            action="CLOSE_ALERT",
            model_name="DoseAlert",
            object_id=alert.alert_id,
            summary=f"Closed alert {alert.alert_id}.",
            previous_values={"status": prev_status},
            new_values={"status": alert.status},
            reason=reason,
            request=request,
        )
        return Response(DoseAlertSerializer(alert).data)

    def destroy(self, request, *args, **kwargs):
        return Response(
            {"detail": "Dose alerts cannot be permanently deleted; close them with a documented reason."},
            status=status.HTTP_405_METHOD_NOT_ALLOWED,
        )

    @action(detail=True, methods=["post"], url_path="alarm-event")
    def alarm_event(self, request, pk=None):
        alert = self.get_object()
        event_type = (request.data.get("event_type") or "").upper()
        valid_types = {c[0] for c in AlarmEvent.EventType.choices}
        if event_type not in valid_types:
            return Response(
                {"detail": f"Invalid event_type. Allowed: {', '.join(sorted(valid_types))}"},
                status=status.HTTP_400_BAD_REQUEST,
            )
        snoozed_until = None
        if event_type == AlarmEvent.EventType.SNOOZED:
            try:
                mins = int(request.data.get("snooze_minutes", 5))
            except (TypeError, ValueError):
                return Response(
                    {"detail": "snooze_minutes must be an integer."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if mins < 1 or mins > 120:
                return Response(
                    {"detail": "snooze_minutes must be between 1 and 120."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            snoozed_until = timezone.now() + timedelta(minutes=mins)

        evt = AlarmEvent.objects.create(
            alert=alert,
            event_type=event_type,
            severity=alert.category,
            actor=request.user,
            snoozed_until=snoozed_until,
            details=request.data.get("details")
            or f"Audio alarm {event_type} on {alert.alert_id} ({alert.category}).",
        )
        log_audit(
            actor=request.user,
            action=f"ALARM_{event_type}",
            model_name="DoseAlert",
            object_id=alert.alert_id,
            summary=f"Audio alarm event {event_type} on alert {alert.alert_id}.",
            request=request,
        )
        return Response(AlarmEventSerializer(evt).data, status=status.HTTP_201_CREATED)

    @action(detail=False, methods=["get"], url_path="alarm-events")
    def alarm_events(self, request):
        allowed_alerts = self.get_queryset().values_list("id", flat=True)
        qs = AlarmEvent.objects.select_related(
            "alert", "alert__patient", "alert__scan__scanner", "actor"
        ).filter(Q(alert_id__in=allowed_alerts) | Q(alert__isnull=True))
        event_type = request.query_params.get("event_type")
        if event_type:
            qs = qs.filter(event_type=event_type.upper())
        return Response(AlarmEventSerializer(qs[:60], many=True).data)

    @action(detail=False, methods=["post"], url_path="test-alarm")
    def test_alarm(self, request):
        severity = (request.data.get("severity") or "WARNING").upper()
        if severity not in (DoseAlert.Category.WARNING, DoseAlert.Category.CRITICAL):
            severity = DoseAlert.Category.WARNING
        evt = AlarmEvent.objects.create(
            alert=None,
            event_type=AlarmEvent.EventType.TEST_SOUND,
            severity=severity,
            actor=request.user,
            details=f"Administrator/staff tested {severity} audio alarm sound.",
        )
        log_audit(
            actor=request.user,
            action="TEST_AUDIO_ALARM",
            model_name="Hospital",
            object_id="AUDIO_ALARM",
            summary=f"Tested {severity} audio alarm sound.",
            request=request,
        )
        return Response(AlarmEventSerializer(evt).data, status=status.HTTP_201_CREATED)

    @action(detail=False, methods=["get"], url_path="alarm-config")
    def alarm_config(self, request):
        hospital = Hospital.objects.first()
        cfg = (
            dict(hospital.audio_alarm_settings or {})
            if hospital
            else {
                "enabled": True,
                "volume": 0.75,
                "play_on_warning": True,
                "play_on_critical": True,
                "critical_repeat_seconds": 4,
                "snooze_minutes": 5,
            }
        )
        active_qs = self.get_queryset().filter(
            status__in=[DoseAlert.Status.NEW, DoseAlert.Status.OPEN]
        )
        return Response(
            {
                "audio_alarm_settings": cfg,
                "active_critical_count": active_qs.filter(
                    category=DoseAlert.Category.CRITICAL
                ).count(),
                "active_warning_count": active_qs.filter(
                    category=DoseAlert.Category.WARNING
                ).count(),
                "active_alerts": DoseAlertSerializer(active_qs[:15], many=True).data,
            }
        )


