from datetime import timedelta
from django.utils import timezone
from accounts.models import Hospital, User
from audit.utils import log_audit
from dose_monitoring.models import DoseRecord
from dose_monitoring.services import evaluate_dose_against_drl
from notifications.models import Notification
from notifications.services import dispatch_alert_notifications
from .models import AlarmEvent, AlertAssignment, DoseAlert


def _get_escalation_minutes(hospital) -> int:
    if hospital and isinstance(hospital.audio_alarm_settings, dict):
        try:
            return max(1, int(hospital.audio_alarm_settings.get("escalation_minutes", 5)))
        except (TypeError, ValueError):
            pass
    return 5


def escalate_alert(alert: DoseAlert, actor=None, reason: str = "") -> bool:
    """
    Escalate an unacknowledged alert to an assigned supervisor/doctor or hospital admin.
    Idempotent for notifications when already escalated once unless manually re-escalated.
    Maintains original alert history and sends in-app notification only.
    """
    if alert.acknowledged_at or alert.status in (
        DoseAlert.Status.ACKNOWLEDGED,
        DoseAlert.Status.REVIEWED,
        DoseAlert.Status.CLOSED,
    ):
        return False

    hospital = alert.scan.hospital if alert.scan else Hospital.objects.first()
    active_assign = alert.assignments.filter(is_active=True).select_related("assigned_doctor__user").first()
    supervisor = None
    if active_assign and active_assign.assigned_doctor and active_assign.assigned_doctor.user:
        supervisor = active_assign.assigned_doctor.user
    if not supervisor:
        supervisor = (
            User.objects.filter(hospital=hospital, role=User.Role.ADMIN, is_active=True)
            .order_by("id")
            .first()
        )

    now = timezone.now()
    alert.escalated_at = now
    alert.escalation_count = (alert.escalation_count or 0) + 1
    if supervisor:
        alert.escalated_to = supervisor
    alert.save(update_fields=["escalated_at", "escalation_count", "escalated_to", "updated_at"])

    recipients = []
    if supervisor:
        recipients.append(supervisor)
    admins = list(
        User.objects.filter(hospital=hospital, role=User.Role.ADMIN, is_active=True).exclude(
            id=supervisor.id if supervisor else -1
        )
    )
    recipients.extend(admins)

    for rec in recipients:
        Notification.objects.create(
            recipient=rec,
            alert=alert,
            scan=alert.scan,
            title=f"ESCALATED {alert.category}: {alert.alert_id}",
            message=(
                f"Unacknowledged {alert.category} alert on {alert.scan.scanner.scanner_code} "
                f"(Patient {alert.patient.patient_id}) escalated to supervisor review."
            ),
            channel=Notification.Channel.IN_APP,
            delivery_status=Notification.DeliveryStatus.SENT,
        )

    evt_reason = reason or f"Unacknowledged alert escalated after timeout to {supervisor.full_name if supervisor else 'Supervisor'}."
    AlarmEvent.objects.create(
        alert=alert,
        event_type=AlarmEvent.EventType.ESCALATED,
        severity=alert.category,
        actor=actor,
        details=evt_reason,
    )
    log_audit(
        actor=actor,
        action="ESCALATE_ALERT",
        model_name="DoseAlert",
        object_id=alert.alert_id,
        summary=f"Escalated {alert.category} alert {alert.alert_id} (count={alert.escalation_count}).",
        new_values={
            "escalation_count": alert.escalation_count,
            "escalated_to": supervisor.email if supervisor else None,
        },
        reason=evt_reason,
    )
    return True


def evaluate_and_sync_scan_alert(scan, actor=None, send_notifications: bool = True):
    """
    Evaluate a CTScan against the applicable DRL and create/update a DoseAlert
    if a configured review criterion is exceeded (WARNING or CRITICAL).
    Never cancels a scan or makes automated clinical decisions.
    """
    evaluation = evaluate_dose_against_drl(
        ctdivol=scan.ctdivol,
        dlp=scan.dlp,
        hospital_id=scan.hospital_id,
        protocol=scan.protocol,
        scanner=scan.scanner,
        scan_type=scan.scan_type,
        body_region=scan.body_region,
        patient_group=scan.patient_group,
        age_group=getattr(scan, "age_class", "") or "ANY",
    )

    category = evaluation["category"]
    scan.ctdivol_status = evaluation["ctdivol_status"]
    scan.dlp_status = evaluation["dlp_status"]
    scan.dose_classification = category
    scan.save(update_fields=["ctdivol_status", "dlp_status", "dose_classification"])

    DoseRecord.objects.update_or_create(
        scan=scan,
        defaults={
            "patient": scan.patient,
            "ctdivol": scan.ctdivol,
            "dlp": scan.dlp,
            "scan_type": scan.scan_type,
            "body_region": scan.body_region,
            "scanner_model": scan.scanner.model_name or scan.scanner.name,
            "scan_date": scan.scan_date,
            "scan_time": scan.scan_time,
            "dose_status": category,
            "ctdivol_reference": evaluation["reference_ctdivol"],
            "dlp_reference": evaluation["reference_dlp"],
        },
    )

    existing_alert = DoseAlert.objects.filter(scan=scan).first()

    if category in ("NORMAL", "NO_REFERENCE"):
        if existing_alert and existing_alert.status != DoseAlert.Status.CLOSED:
            existing_alert.status = DoseAlert.Status.CLOSED
            existing_alert.closed_by = actor
            existing_alert.closed_at = timezone.now()
            existing_alert.closure_reason = (
                "Automatically closed after scan correction brought dose within configured DRL."
            )
            existing_alert.save()
        return None, evaluation

    if existing_alert:
        existing_alert.reference_level = evaluation["reference_level"]
        existing_alert.recorded_ctdivol = scan.ctdivol
        existing_alert.recorded_dlp = scan.dlp
        existing_alert.reference_ctdivol = evaluation["reference_ctdivol"]
        existing_alert.reference_dlp = evaluation["reference_dlp"]
        existing_alert.category = category
        existing_alert.ctdivol_status = evaluation["ctdivol_status"]
        existing_alert.dlp_status = evaluation["dlp_status"]
        existing_alert.trigger_reason = evaluation["trigger_reason"]
        if existing_alert.status == DoseAlert.Status.CLOSED:
            existing_alert.status = DoseAlert.Status.OPEN
            existing_alert.closed_by = None
            existing_alert.closed_at = None
            existing_alert.closure_reason = ""
        existing_alert.save()
        alert = existing_alert
        is_new = False
    else:
        esc_mins = _get_escalation_minutes(scan.hospital)
        alert = DoseAlert.objects.create(
            scan=scan,
            patient=scan.patient,
            reference_level=evaluation["reference_level"],
            recorded_ctdivol=scan.ctdivol,
            recorded_dlp=scan.dlp,
            reference_ctdivol=evaluation["reference_ctdivol"],
            reference_dlp=evaluation["reference_dlp"],
            category=category,
            ctdivol_status=evaluation["ctdivol_status"],
            dlp_status=evaluation["dlp_status"],
            status=DoseAlert.Status.OPEN,
            trigger_reason=evaluation["trigger_reason"],
            escalation_due_at=timezone.now() + timedelta(minutes=esc_mins),
        )
        if scan.referring_doctor:
            AlertAssignment.objects.create(
                alert=alert,
                assigned_doctor=scan.referring_doctor,
                assigned_by=actor,
                notes="Automatically assigned to referring doctor for dose review.",
            )
        AlarmEvent.objects.create(
            alert=alert,
            event_type=AlarmEvent.EventType.TRIGGERED,
            severity=alert.category,
            actor=actor,
            details=(
                f"Automated {alert.category} dose alarm triggered for {scan.patient.patient_id} "
                f"on {scan.scanner.scanner_code} ({scan.scan_type}: CTDIvol={scan.ctdivol} mGy, DLP={scan.dlp} mGy*cm)."
            ),
        )
        log_audit(
            actor=actor,
            action="GENERATE_ALERT",
            model_name="DoseAlert",
            object_id=alert.alert_id,
            summary=(
                f"Generated {alert.category} alert {alert.alert_id} for {scan.patient.patient_id} "
                f"({scan.scan_id} on {scan.scanner.scanner_code})."
            ),
            new_values={
                "category": alert.category,
                "ctdivol": str(scan.ctdivol),
                "dlp": str(scan.dlp),
            },
        )
        is_new = True

    if is_new and send_notifications:
        dispatch_alert_notifications(alert, send_external=True)

    return alert, evaluation

