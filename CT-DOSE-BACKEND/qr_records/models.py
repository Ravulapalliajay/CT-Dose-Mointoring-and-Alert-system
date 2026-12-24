import secrets
from django.conf import settings
from django.db import models
from django.db.models import Q
from patients.models import Patient


def generate_secure_qr_identifier() -> str:
    """
    Generate a cryptographically random, non-guessable QR access identifier.
    Never embeds patient ID, name, DOB, or clinical dose data.
    """
    return f"QR-{secrets.token_urlsafe(32)}"


class PatientQRCode(models.Model):
    class Status(models.TextChoices):
        ACTIVE = "ACTIVE", "Active"
        INACTIVE = "INACTIVE", "Inactive"
        REVOKED = "REVOKED", "Revoked"
        EXPIRED = "EXPIRED", "Expired"

    patient = models.ForeignKey(
        Patient, on_delete=models.CASCADE, related_name="qr_codes"
    )
    qr_identifier = models.CharField(
        max_length=128,
        unique=True,
        db_index=True,
        default=generate_secure_qr_identifier,
    )
    status = models.CharField(
        max_length=20, choices=Status.choices, default=Status.ACTIVE, db_index=True
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="created_qr_codes",
    )
    revoked_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="revoked_qr_codes",
    )
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    updated_at = models.DateTimeField(auto_now=True)
    revoked_at = models.DateTimeField(null=True, blank=True)
    expires_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["patient"],
                condition=Q(status="ACTIVE"),
                name="unique_active_qr_per_patient",
            )
        ]

    def __str__(self):
        return f"QR#{self.id} for {self.patient.patient_id} ({self.status})"


class QRAccessLog(models.Model):
    class AccessStatus(models.TextChoices):
        SUCCESS = "SUCCESS", "Success"
        INVALID = "INVALID", "Invalid"
        INACTIVE = "INACTIVE", "Inactive"
        REVOKED = "REVOKED", "Revoked"
        EXPIRED = "EXPIRED", "Expired"
        UNAUTHORIZED = "UNAUTHORIZED", "Unauthorized"

    class Action(models.TextChoices):
        GENERATE = "GENERATE", "Generate"
        VERIFY = "VERIFY", "Verify"
        REVOKE = "REVOKE", "Revoke"
        DEACTIVATE = "DEACTIVATE", "Deactivate"
        ACTIVATE = "ACTIVATE", "Activate"
        REGENERATE = "REGENERATE", "Regenerate"
        DOWNLOAD = "DOWNLOAD", "Download"
        VIEW = "VIEW", "View"

    patient_qr = models.ForeignKey(
        PatientQRCode,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="access_logs",
    )
    accessed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="qr_access_logs",
    )
    access_time = models.DateTimeField(auto_now_add=True, db_index=True)
    access_status = models.CharField(
        max_length=20, choices=AccessStatus.choices, db_index=True
    )
    action = models.CharField(
        max_length=20, choices=Action.choices, default=Action.VERIFY, db_index=True
    )
    details = models.CharField(
        max_length=255,
        blank=True,
        help_text="Non-sensitive summary; never logs the raw QR identifier in plain text.",
    )
    ip_address = models.GenericIPAddressField(null=True, blank=True)

    class Meta:
        ordering = ["-access_time"]

    def __str__(self):
        return f"[{self.access_time}] {self.action} {self.access_status}"

