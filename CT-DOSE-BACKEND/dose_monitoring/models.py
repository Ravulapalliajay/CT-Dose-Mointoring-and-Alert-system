from datetime import date
from decimal import Decimal, ROUND_HALF_UP
from django.conf import settings
from django.core.validators import MinValueValidator
from django.db import models
from accounts.models import Hospital
from patients.models import Patient
from scanners.models import CTScanner, ScanProtocol


class DoseReferenceLevel(models.Model):
    """
    Configurable Diagnostic Reference Levels (DRLs) scoped by examination,
    protocol, patient group, scanner, and local clinical guidance.
    """

    class PatientGroup(models.TextChoices):
        ADULT = "ADULT", "Adult"
        PEDIATRIC = "PEDIATRIC", "Pediatric"

    class AgeGroup(models.TextChoices):
        ANY = "ANY", "Any Age"
        AGE_0_3M = "0-3m", "0-3 months"
        AGE_4M_1Y = "4m-1y", "4 months-1 year"
        AGE_1_6Y = "1-6y", "1-6 years"
        AGE_2_5Y = "2-5y", "2-5 years"
        AGE_6_16Y = "6-16y", "6-16 years"
        AGE_6_PLUS = "6y+", ">= 6 years"
        AGE_16_PLUS = "16y+", "16+ years"

    class WeightGroup(models.TextChoices):
        ANY = "ANY", "Any Weight"
        LT_5 = "<5kg", "< 5 kg"
        W_5_15 = "5-15kg", "5-15 kg"
        W_15_30 = "15-30kg", "15-30 kg"
        W_30_50 = "30-50kg", "30-50 kg"
        W_50_80 = "50-80kg", "50-80 kg"

    hospital = models.ForeignKey(
        Hospital, on_delete=models.CASCADE, related_name="reference_levels"
    )
    name = models.CharField(max_length=180)
    scan_type = models.CharField(max_length=120, db_index=True)
    body_region = models.CharField(max_length=120, blank=True, db_index=True)
    patient_group = models.CharField(
        max_length=20, choices=PatientGroup.choices, default=PatientGroup.ADULT
    )
    age_group = models.CharField(
        max_length=20, choices=AgeGroup.choices, default=AgeGroup.ANY, db_index=True
    )
    weight_group = models.CharField(
        max_length=20, choices=WeightGroup.choices, default=WeightGroup.ANY, db_index=True
    )
    protocol = models.ForeignKey(
        ScanProtocol,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="reference_levels",
    )
    scanner = models.ForeignKey(
        CTScanner,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="reference_levels",
    )
    ctdivol_reference = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        null=True,
        blank=True,
        validators=[MinValueValidator(0.01)],
        help_text="Configured 100% baseline CTDIvol reference in mGy",
    )
    dlp_reference = models.DecimalField(
        max_digits=12,
        decimal_places=2,
        null=True,
        blank=True,
        validators=[MinValueValidator(0.01)],
        help_text="Configured 100% baseline DLP reference in mGy·cm",
    )
    warning_percentage = models.DecimalField(
        max_digits=6,
        decimal_places=2,
        default=Decimal("100.00"),
        validators=[MinValueValidator(1)],
        help_text="Normal upper limit percentage of reference (default 100%)",
    )
    high_priority_percentage = models.DecimalField(
        max_digits=6,
        decimal_places=2,
        null=True,
        blank=True,
        validators=[MinValueValidator(1)],
        help_text="Optional warning upper limit percentage before Orange High Priority (e.g. 125%)",
    )
    critical_percentage = models.DecimalField(
        max_digits=6,
        decimal_places=2,
        default=Decimal("150.00"),
        validators=[MinValueValidator(1)],
        help_text="Warning/High-Priority upper limit percentage before Red Critical (default 150%)",
    )
    use_percentage_thresholds = models.BooleanField(
        default=False,
        help_text="When true, warning/high-priority/critical limits auto-compute from base references and percentages.",
    )
    ctdivol_warning = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        null=True,
        blank=True,
        validators=[MinValueValidator(0.01)],
    )
    ctdivol_high_priority = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        null=True,
        blank=True,
        validators=[MinValueValidator(0.01)],
    )
    ctdivol_critical = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        null=True,
        blank=True,
        validators=[MinValueValidator(0.01)],
    )
    dlp_warning = models.DecimalField(
        max_digits=12,
        decimal_places=2,
        null=True,
        blank=True,
        validators=[MinValueValidator(0.01)],
    )
    dlp_high_priority = models.DecimalField(
        max_digits=12,
        decimal_places=2,
        null=True,
        blank=True,
        validators=[MinValueValidator(0.01)],
    )
    dlp_critical = models.DecimalField(
        max_digits=12,
        decimal_places=2,
        null=True,
        blank=True,
        validators=[MinValueValidator(0.01)],
    )
    clinical_guidance_source = models.CharField(
        max_length=255,
        default="Local Hospital Radiation Safety Committee (Illustrative DRL)",
    )
    effective_date = models.DateField(default=date.today)
    is_active = models.BooleanField(default=True)
    updated_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="updated_drls",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["scan_type", "patient_group", "name"]

    def sync_thresholds_from_percentages(self):
        warn_pct = Decimal(str(self.warning_percentage or Decimal("100.00"))) / Decimal("100")
        crit_pct = Decimal(str(self.critical_percentage or Decimal("150.00"))) / Decimal("100")
        has_hp = (
            self.high_priority_percentage is not None
            and Decimal(str(self.warning_percentage or 100))
            < Decimal(str(self.high_priority_percentage))
            < Decimal(str(self.critical_percentage or 150))
        )
        hp_pct = (
            Decimal(str(self.high_priority_percentage)) / Decimal("100")
            if has_hp
            else None
        )
        if self.ctdivol_reference is not None:
            ref_c = Decimal(str(self.ctdivol_reference))
            self.ctdivol_warning = (ref_c * warn_pct).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
            self.ctdivol_high_priority = (
                (ref_c * hp_pct).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
                if hp_pct is not None
                else None
            )
            self.ctdivol_critical = (ref_c * crit_pct).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
        if self.dlp_reference is not None:
            ref_d = Decimal(str(self.dlp_reference))
            self.dlp_warning = (ref_d * warn_pct).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
            self.dlp_high_priority = (
                (ref_d * hp_pct).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
                if hp_pct is not None
                else None
            )
            self.dlp_critical = (ref_d * crit_pct).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)

    def save(self, *args, **kwargs):
        if self.use_percentage_thresholds:
            self.sync_thresholds_from_percentages()
        else:
            if self.ctdivol_reference is None and self.ctdivol_warning is not None:
                self.ctdivol_reference = self.ctdivol_warning
            if self.dlp_reference is None and self.dlp_warning is not None:
                self.dlp_reference = self.dlp_warning
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.name} ({self.scan_type} / {self.patient_group})"


class DoseRecord(models.Model):
    """Normalized radiation dose record per CT scan acquisition."""

    patient = models.ForeignKey(
        Patient, on_delete=models.CASCADE, related_name="dose_records"
    )
    scan = models.OneToOneField(
        "scans.CTScan", on_delete=models.CASCADE, related_name="dose_record"
    )
    ctdivol = models.DecimalField(max_digits=10, decimal_places=2)
    dlp = models.DecimalField(max_digits=12, decimal_places=2)
    scan_type = models.CharField(max_length=120, db_index=True)
    body_region = models.CharField(max_length=120, blank=True)
    scanner_model = models.CharField(max_length=160, blank=True)
    scan_date = models.DateField(db_index=True)
    scan_time = models.TimeField()
    dose_status = models.CharField(max_length=20, default="NORMAL", db_index=True)
    ctdivol_reference = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    dlp_reference = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True)
    recorded_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "DoseRecords"
        ordering = ["-scan_date", "-scan_time", "-id"]

    def __str__(self):
        return f"DoseRecord {self.scan.scan_id} ({self.dose_status})"

