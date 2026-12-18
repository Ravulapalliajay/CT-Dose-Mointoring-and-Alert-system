from django.conf import settings
from django.db import models
from alerts.models import DoseAlert
from scans.models import CTScan


class Notification(models.Model):
    class Channel(models.TextChoices):
        IN_APP = "IN_APP", "In-App"
        EMAIL = "EMAIL", "Email"
        PUSH = "PUSH", "Expo Push"

    class DeliveryStatus(models.TextChoices):
        SENT = "SENT", "Sent"
        QUEUED = "QUEUED", "Queued"
        FAILED = "FAILED", "Failed"
        SKIPPED = "SKIPPED", "Skipped"

    recipient = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="notifications",
    )
    alert = models.ForeignKey(
        DoseAlert,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="notifications",
    )
    scan = models.ForeignKey(
        CTScan,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="notifications",
    )
    title = models.CharField(max_length=200)
    message = models.TextField(
        help_text="Privacy-conscious summary without unnecessary patient personal information."
    )
    channel = models.CharField(
        max_length=20, choices=Channel.choices, default=Channel.IN_APP
    )
    is_read = models.BooleanField(default=False, db_index=True)
    read_at = models.DateTimeField(null=True, blank=True)
    delivery_status = models.CharField(
        max_length=20, choices=DeliveryStatus.choices, default=DeliveryStatus.SENT
    )
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"[{self.channel}] {self.title} -> {self.recipient.email}"

