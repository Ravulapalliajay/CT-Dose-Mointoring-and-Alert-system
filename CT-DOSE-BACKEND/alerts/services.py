from django.utils import timezone
from audit.utils import log_audit
from dose_monitoring.services import evaluate_dose_against_drl
from notifications.services import dispatch_alert_notifications
from .models import AlarmEvent, AlertAssignment, DoseAlert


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

