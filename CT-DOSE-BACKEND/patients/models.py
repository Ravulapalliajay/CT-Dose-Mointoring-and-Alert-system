from datetime import date
from django.conf import settings
from django.db import models
from accounts.models import Department, Doctor, Hospital


def generate_patient_id():
    last = Patient.objects.order_by("-id").first()
    next_num = (last.id + 1) if last else 1
    candidate = f"CT{next_num:03d}"
    while Patient.objects.filter(patient_id=candidate).exists():
        next_num += 1
        candidate = f"CT{next_num:03d}"
    return candidate


class Patient(models.Model):
    class Sex(models.TextChoices):
        MALE = "M", "Male"
        FEMALE = "F", "Female"
        OTHER = "O", "Other"
        UNSPECIFIED = "U", "Not Specified"

    patient_id = models.CharField(max_length=32, unique=True, default=generate_patient_id)
    full_name = models.CharField(max_length=200)
    date_of_birth = models.DateField(null=True, blank=True)
    sex = models.CharField(max_length=1, choices=Sex.choices, default=Sex.UNSPECIFIED)
    weight_kg = models.DecimalField(
        max_digits=6,
        decimal_places=2,
        null=True,
        blank=True,
        help_text="Patient weight in kg (used for Thorax/Abdomen EDRL classification).",
    )
    contact_phone = models.CharField(max_length=40, blank=True)
    contact_email = models.EmailField(blank=True)
    address = models.TextField(blank=True)
    hospital_registration_number = models.CharField(max_length=64, unique=True)
    hospital = models.ForeignKey(
        Hospital, on_delete=models.CASCADE, related_name="patients"
    )
    department = models.ForeignKey(
        Department, on_delete=models.SET_NULL, null=True, blank=True, related_name="patients"
    )
    referring_doctor = models.ForeignKey(
        Doctor, on_delete=models.SET_NULL, null=True, blank=True, related_name="patients"
    )
    registration_date = models.DateField(default=date.today)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="registered_patients",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-registration_date", "-id"]

    @property
    def age(self):
        if not self.date_of_birth:
            return None
        today = date.today()
        return (
            today.year
            - self.date_of_birth.year
            - ((today.month, today.day) < (self.date_of_birth.month, self.date_of_birth.day))
        )

    def __str__(self):
        return f"{self.patient_id} - {self.full_name}"


class MedicalRecord(models.Model):
    """Clinical background linked one-to-one with a patient record."""

    patient = models.OneToOneField(
        Patient, on_delete=models.CASCADE, related_name="medical_record"
    )
    medical_record_number = models.CharField(max_length=64, unique=True)
    clinical_indication = models.TextField(blank=True)
    previous_medical_history = models.TextField(blank=True)
    allergies = models.TextField(blank=True)
    updated_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="updated_medical_records",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = "MedicalRecords"
        ordering = ["-updated_at"]

    def __str__(self):
        return f"MRN {self.medical_record_number} ({self.patient.patient_id})"

