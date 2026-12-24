from datetime import date, datetime
from django.conf import settings
from django.core.validators import MinValueValidator
from django.db import models
from django.utils import timezone
from accounts.models import Department, Doctor, Hospital
from patients.models import Patient
from scanners.models import CTScanner, ScanProtocol


def default_scan_time():
    return timezone.localtime().time()


def generate_scan_id():
    year = timezone.now().year
    last = CTScan.objects.order_by("-id").first()
    next_num = (last.id + 1) if last else 1
    candidate = f"SCAN-{year}-{next_num:04d}"
    while CTScan.objects.filter(scan_id=candidate).exists():
        next_num += 1
        candidate = f"SCAN-{year}-{next_num:04d}"
    return candidate


class CTScan(models.Model):
    class DLPSource(models.TextChoices):
        SCANNER_REPORTED = "SCANNER_REPORTED", "Scanner Reported"
        CALCULATED = "CALCULATED", "Calculated (CTDIvol × Scan Length)"

    class PatientGroup(models.TextChoices):
        ADULT = "ADULT", "Adult"
        PEDIATRIC = "PEDIATRIC", "Pediatric"

    class EDRLStatus(models.TextChoices):
        OVER = "OVER", "Over"
        UNDER = "UNDER", "Under"
        NA = "NA", "NA"

    class DoseClassification(models.TextChoices):
        NORMAL = "NORMAL", "Normal"
        WARNING = "WARNING", "Warning"
        HIGH_PRIORITY = "HIGH_PRIORITY", "High Priority"
        CRITICAL = "CRITICAL", "Critical"
        NO_REFERENCE = "NO_REFERENCE", "No Reference"

    scan_id = models.CharField(max_length=40, unique=True, default=generate_scan_id)
    study_id = models.CharField(max_length=80, blank=True, db_index=True)
    dataset_source = models.CharField(max_length=32, default="HOSPITAL_DEMO", db_index=True)
    patient = models.ForeignKey(
        Patient, on_delete=models.PROTECT, related_name="scans"
    )
    hospital = models.ForeignKey(
        Hospital, on_delete=models.CASCADE, related_name="scans"
    )
    department = models.ForeignKey(
        Department, on_delete=models.SET_NULL, null=True, blank=True, related_name="scans"
    )
    scanner = models.ForeignKey(
        CTScanner, on_delete=models.PROTECT, related_name="scans"
    )
    protocol = models.ForeignKey(
        ScanProtocol, on_delete=models.SET_NULL, null=True, blank=True, related_name="scans"
    )
    protocol_name = models.CharField(max_length=180, blank=True)
    scan_date = models.DateField(default=date.today, db_index=True)
    scan_time = models.TimeField(default=default_scan_time)
    scan_type = models.CharField(max_length=120, db_index=True)
    body_region = models.CharField(max_length=120, db_index=True)
    series_description = models.TextField(blank=True)
    age_class = models.CharField(max_length=32, blank=True, db_index=True)
    edrl_status = models.CharField(
        max_length=10, choices=EDRLStatus.choices, default=EDRLStatus.NA, db_index=True
    )
    ctdivol_status = models.CharField(
        max_length=20,
        choices=DoseClassification.choices,
        default=DoseClassification.NORMAL,
        db_index=True,
    )
    dlp_status = models.CharField(
        max_length=20,
        choices=DoseClassification.choices,
        default=DoseClassification.NORMAL,
        db_index=True,
    )
    dose_classification = models.CharField(
        max_length=20,
        choices=DoseClassification.choices,
        default=DoseClassification.NORMAL,
        db_index=True,
    )
    patient_group = models.CharField(
        max_length=20, choices=PatientGroup.choices, default=PatientGroup.ADULT
    )
    ctdivol = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        validators=[MinValueValidator(0)],
        help_text="Recorded CTDIvol in mGy",
    )
    dlp = models.DecimalField(
        max_digits=12,
        decimal_places=2,
        validators=[MinValueValidator(0)],
        help_text="Recorded DLP in mGy·cm",
    )
    scan_length_cm = models.DecimalField(
        max_digits=8,
        decimal_places=2,
        null=True,
        blank=True,
        validators=[MinValueValidator(0)],
        help_text="Optional scan length in cm when DLP is calculated for single compatible acquisition",
    )
    dlp_source = models.CharField(
        max_length=24, choices=DLPSource.choices, default=DLPSource.SCANNER_REPORTED
    )
    number_of_phases = models.PositiveIntegerField(
        default=1, validators=[MinValueValidator(1)]
    )
    phase_details = models.JSONField(
        default=list,
        blank=True,
        help_text="Per-phase dose acquisitions when multiple phases are performed",
    )
    referring_doctor = models.ForeignKey(
        Doctor, on_delete=models.SET_NULL, null=True, blank=True, related_name="scans"
    )
    radiologist_name = models.CharField(max_length=120, blank=True)
    technician = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="performed_scans",
    )
    notes = models.TextField(blank=True)
    is_corrected = models.BooleanField(default=False)
    correction_reason = models.TextField(blank=True)
    corrected_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="corrected_scans",
    )
    corrected_at = models.DateTimeField(null=True, blank=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="created_scans",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-scan_date", "-scan_time", "-id"]

    def __str__(self):
        return f"{self.scan_id} | {self.patient.patient_id} | {self.scan_type}"

