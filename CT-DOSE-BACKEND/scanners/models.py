from django.db import models
from accounts.models import Department, Hospital


class CTScanner(models.Model):
    scanner_code = models.CharField(max_length=32, unique=True)
    name = models.CharField(max_length=150)
    manufacturer = models.CharField(max_length=120)
    model_name = models.CharField(max_length=120, blank=True)
    serial_number = models.CharField(max_length=100, unique=True)
    hospital = models.ForeignKey(
        Hospital, on_delete=models.CASCADE, related_name="scanners"
    )
    department = models.ForeignKey(
        Department, on_delete=models.SET_NULL, null=True, blank=True, related_name="scanners"
    )
    location = models.CharField(max_length=150, blank=True)
    installation_date = models.DateField(null=True, blank=True)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return f"{self.name} ({self.manufacturer})"


class ScanProtocol(models.Model):
    class PatientGroup(models.TextChoices):
        ADULT = "ADULT", "Adult"
        PEDIATRIC = "PEDIATRIC", "Pediatric"

    protocol_code = models.CharField(max_length=40, unique=True)
    name = models.CharField(max_length=180)
    scan_type = models.CharField(max_length=120, db_index=True)
    body_region = models.CharField(max_length=120, db_index=True)
    patient_group = models.CharField(
        max_length=20, choices=PatientGroup.choices, default=PatientGroup.ADULT
    )
    scanner = models.ForeignKey(
        CTScanner, on_delete=models.SET_NULL, null=True, blank=True, related_name="protocols"
    )
    default_phases = models.PositiveIntegerField(default=1)
    clinical_notes = models.TextField(blank=True)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["scan_type", "name"]

    def __str__(self):
        return f"{self.name} ({self.scan_type} - {self.patient_group})"

