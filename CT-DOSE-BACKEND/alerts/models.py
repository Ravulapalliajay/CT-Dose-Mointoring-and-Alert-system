from django.conf import settings
from django.db import models
from django.utils import timezone
from accounts.models import Doctor
from dose_monitoring.models import DoseReferenceLevel
from patients.models import Patient
from scans.models import CTScan


def generate_alert_id():
    year = timezone.now().year
    last = DoseAlert.objects.order_by("-id").first()
    next_num = (last.id + 1) if last else 1
    candidate = f"ALT-{year}-{next_num:04d}"
    while DoseAlert.objects.filter(alert_id=candidate).exists():
        next_num += 1
        candidate = f"ALT-{year}-{next_num:04d}"
    return candidate


class DoseAlert(models.Model):
    class Category(models.TextChoices):
        NORMAL = "NORMAL", "Normal"
        WARNING = "WARNING", "Warning"
        HIGH_PRIORITY = "HIGH_PRIORITY", "High Priority"
        CRITICAL = "CRITICAL", "Critical"

    class Status(models.TextChoices):
        NEW = "NEW", "New"
        OPEN = "OPEN", "Open"
        ACKNOWLEDGED = "ACKNOWLEDGED", "Acknowledged"
        UNDER_REVIEW = "UNDER_REVIEW", "Under Review"
        REVIEWED = "REVIEWED", "Reviewed"
        CLOSED = "CLOSED", "Closed"

    alert_id = models.CharField(max_length=40, unique=True, default=generate_alert_id)
    scan = models.OneToOneField(
        CTScan, on_delete=models.CASCADE, related_name="alert"
    )
    patient = models.ForeignKey(
        Patient, on_delete=models.CASCADE, related_name="alerts"
    )
    reference_level = models.ForeignKey(
        DoseReferenceLevel,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="alerts",
    )
    recorded_ctdivol = models.DecimalField(max_digits=10, decimal_places=2)
    recorded_dlp = models.DecimalField(max_digits=12, decimal_places=2)
    reference_ctdivol = models.DecimalField(
        max_digits=10, decimal_places=2, null=True, blank=True
    )
    reference_dlp = models.DecimalField(
        max_digits=12, decimal_places=2, null=True, blank=True
    )
    category = models.CharField(
        max_length=20, choices=Category.choices, default=Category.NORMAL, db_index=True
    )
    ctdivol_status = models.CharField(max_length=20, default="NORMAL")
    dlp_status = models.CharField(max_length=20, default="NORMAL")
    status = models.CharField(
        max_length=20, choices=Status.choices, default=Status.OPEN, db_index=True
    )
    trigger_reason = models.TextField(blank=True)
    acknowledged_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="acknowledged_alerts",
    )
    acknowledged_at = models.DateTimeField(null=True, blank=True)
    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="reviewed_alerts",
    )
    reviewed_at = models.DateTimeField(null=True, blank=True)
    closed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="closed_alerts",
    )
    closed_at = models.DateTimeField(null=True, blank=True)
    closure_reason = models.TextField(blank=True)
    escalation_due_at = models.DateTimeField(null=True, blank=True)
    escalated_at = models.DateTimeField(null=True, blank=True)
    escalation_count = models.PositiveIntegerField(default=0)
    escalated_to = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="escalated_alerts",
    )
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.alert_id} ({self.category} - {self.status})"


class AlertAssignment(models.Model):
    alert = models.ForeignKey(
        DoseAlert, on_delete=models.CASCADE, related_name="assignments"
    )
    assigned_doctor = models.ForeignKey(
        Doctor, on_delete=models.CASCADE, related_name="alert_assignments"
    )
    assigned_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="assigned_alerts_by_me",
    )
    assigned_at = models.DateTimeField(auto_now_add=True)
    notes = models.TextField(blank=True)
    is_active = models.BooleanField(default=True)

    class Meta:
        ordering = ["-assigned_at"]

    def __str__(self):
        return f"{self.alert.alert_id} -> {self.assigned_doctor.full_name}"


class ClinicalReview(models.Model):
    class ReviewStatus(models.TextChoices):
        PENDING = "PENDING", "Pending Review"
        JUSTIFIED_CLINICAL = "JUSTIFIED_CLINICAL", "Clinically Justified"
        PROTOCOL_ADJUSTMENT = "PROTOCOL_ADJUSTMENT", "Protocol Adjustment Recommended"
        EQUIPMENT_CHECK = "EQUIPMENT_CHECK", "Scanner / Physics Check Requested"
        CLOSED = "CLOSED", "Review Completed"

    alert = models.ForeignKey(
        DoseAlert, on_delete=models.CASCADE, related_name="reviews"
    )
    scan = models.ForeignKey(
        CTScan, on_delete=models.CASCADE, related_name="clinical_reviews"
    )
    reviewer = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        related_name="clinical_reviews",
    )
    review_status = models.CharField(
        max_length=32, choices=ReviewStatus.choices, default=ReviewStatus.PENDING
    )
    comments = models.TextField()
    reviewed_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-reviewed_at"]

    def __str__(self):
        return f"Review on {self.alert.alert_id} by {self.reviewer}"


class AlarmEvent(models.Model):
    class EventType(models.TextChoices):
        TRIGGERED = "TRIGGERED", "Alarm Triggered"
        WARNING_PLAYED = "WARNING_PLAYED", "Warning Beeps Played"
        HIGH_PRIORITY_PLAYED = "HIGH_PRIORITY_PLAYED", "High-Priority Tone Played"
        CRITICAL_PLAYED = "CRITICAL_PLAYED", "Critical Siren Played"
        VOICE_ANNOUNCED = "VOICE_ANNOUNCED", "Voice Announcement Played"
        MUTED = "MUTED", "Alarm Muted"
        UNMUTED = "UNMUTED", "Alarm Unmuted"
        SNOOZED = "SNOOZED", "Alarm Snoozed"
        ESCALATED = "ESCALATED", "Alert Escalated to Supervisor"
        ACKNOWLEDGED = "ACKNOWLEDGED", "Alarm Acknowledged"
        TEST_SOUND = "TEST_SOUND", "Alarm Sound Tested"

    alert = models.ForeignKey(
        DoseAlert,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="alarm_events",
    )
    event_type = models.CharField(
        max_length=24, choices=EventType.choices, db_index=True
    )
    severity = models.CharField(
        max_length=20,
        choices=DoseAlert.Category.choices,
        default=DoseAlert.Category.WARNING,
    )
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="alarm_events",
    )
    snoozed_until = models.DateTimeField(null=True, blank=True)
    details = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        target = self.alert.alert_id if self.alert else "SYSTEM_TEST"
        return f"{self.event_type} ({self.severity}) - {target}"


