from django.contrib.auth.models import AbstractBaseUser, BaseUserManager, PermissionsMixin
from django.db import models
from django.utils import timezone


def default_notification_preferences():
    return {
        "in_app": True,
        "email": True,
        "push": True,
        "critical_only": False,
    }


def default_hospital_notification_settings():
    return {
        "email_on_warning": True,
        "email_on_critical": True,
        "push_on_warning": True,
        "push_on_critical": True,
        "notify_referring_doctor": True,
        "notify_technician": True,
        "notify_admins": True,
    }


def default_hospital_security_settings():
    return {
        "session_timeout_minutes": 30,
        "require_correction_reason": True,
        "enforce_strong_passwords": True,
        "allow_public_viewer_registration": True,
    }


def default_hospital_report_settings():
    return {
        "header_subtitle": "Department of Radiology & Radiation Safety",
        "footer_disclaimer": (
            "Notice: A Diagnostic Reference Level (DRL) exceedance is a trigger for clinical "
            "and technical review, not proof of an unsafe scan or individual patient injury."
        ),
        "include_logo": True,
        "include_reference_levels": True,
    }


def default_dose_threshold_settings():
    return {
        "warning_percentage": 100.0,
        "critical_percentage": 150.0,
        "disclaimer": (
            "Warning (>100% up to 150%) and Critical (>150%) percentages are illustrative "
            "software demonstration rules only and must be approved by a qualified medical "
            "physicist or radiologist."
        ),
    }


def default_audio_alarm_settings():
    return {
        "enabled": True,
        "volume": 0.75,
        "play_on_warning": True,
        "play_on_high_priority": True,
        "play_on_critical": True,
        "voice_announcements_enabled": True,
        "high_priority_repeat_seconds": 8,
        "critical_repeat_seconds": 4,
        "snooze_minutes": 5,
        "escalation_minutes": 5,
    }


class Hospital(models.Model):
    name = models.CharField(max_length=255)
    code = models.CharField(max_length=32, unique=True)
    address = models.TextField(blank=True)
    city = models.CharField(max_length=100, blank=True)
    state = models.CharField(max_length=100, blank=True)
    phone = models.CharField(max_length=40, blank=True)
    email = models.EmailField(blank=True)
    logo_url = models.URLField(blank=True)
    notification_settings = models.JSONField(default=default_hospital_notification_settings)
    security_settings = models.JSONField(default=default_hospital_security_settings)
    report_settings = models.JSONField(default=default_hospital_report_settings)
    dose_threshold_settings = models.JSONField(default=default_dose_threshold_settings)
    audio_alarm_settings = models.JSONField(default=default_audio_alarm_settings)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return f"{self.name} ({self.code})"


class Department(models.Model):
    hospital = models.ForeignKey(
        Hospital, on_delete=models.CASCADE, related_name="departments"
    )
    name = models.CharField(max_length=150)
    code = models.CharField(max_length=32)
    floor_or_wing = models.CharField(max_length=100, blank=True)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        unique_together = ("hospital", "code")
        ordering = ["name"]

    def __str__(self):
        return f"{self.name} ({self.code})"


class UserManager(BaseUserManager):
    def create_user(self, email, password=None, **extra_fields):
        if not email:
            raise ValueError("An email address is required.")
        email = self.normalize_email(email)
        extra_fields.setdefault("role", User.Role.VIEWER)
        user = self.model(email=email, **extra_fields)
        if password:
            user.set_password(password)
        else:
            user.set_unusable_password()
        user.save(using=self._db)
        return user

    def create_superuser(self, email, password=None, **extra_fields):
        extra_fields.setdefault("role", User.Role.ADMIN)
        extra_fields.setdefault("is_staff", True)
        extra_fields.setdefault("is_superuser", True)
        extra_fields.setdefault("is_active", True)

        if extra_fields.get("is_staff") is not True:
            raise ValueError("Superuser must have is_staff=True.")
        if extra_fields.get("is_superuser") is not True:
            raise ValueError("Superuser must have is_superuser=True.")
        return self.create_user(email, password, **extra_fields)


class User(AbstractBaseUser, PermissionsMixin):
    class Role(models.TextChoices):
        ADMIN = "ADMIN", "Admin"
        DOCTOR = "DOCTOR", "Doctor"
        TECHNICIAN = "TECHNICIAN", "Radiology Technician"
        VIEWER = "VIEWER", "Viewer"

    email = models.EmailField(unique=True)
    first_name = models.CharField(max_length=100)
    last_name = models.CharField(max_length=100)
    role = models.CharField(max_length=20, choices=Role.choices, default=Role.VIEWER)
    hospital = models.ForeignKey(
        Hospital, on_delete=models.SET_NULL, null=True, blank=True, related_name="users"
    )
    department = models.ForeignKey(
        Department, on_delete=models.SET_NULL, null=True, blank=True, related_name="users"
    )
    phone = models.CharField(max_length=40, blank=True)
    employee_id = models.CharField(max_length=50, blank=True)
    is_active = models.BooleanField(default=True)
    is_staff = models.BooleanField(default=False)
    expo_push_token = models.CharField(max_length=255, blank=True)
    notification_preferences = models.JSONField(default=default_notification_preferences)
    password_reset_token = models.CharField(max_length=128, blank=True)
    password_reset_expires_at = models.DateTimeField(null=True, blank=True)
    date_joined = models.DateTimeField(default=timezone.now)
    updated_at = models.DateTimeField(auto_now=True)

    objects = UserManager()

    USERNAME_FIELD = "email"
    REQUIRED_FIELDS = ["first_name", "last_name"]

    class Meta:
        ordering = ["first_name", "last_name"]

    @property
    def full_name(self):
        return f"{self.first_name} {self.last_name}".strip() or self.email

    def __str__(self):
        return f"{self.full_name} ({self.role})"


class Doctor(models.Model):
    user = models.OneToOneField(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="doctor_profile",
    )
    hospital = models.ForeignKey(
        Hospital, on_delete=models.CASCADE, related_name="doctors"
    )
    department = models.ForeignKey(
        Department, on_delete=models.SET_NULL, null=True, blank=True, related_name="doctors"
    )
    doctor_code = models.CharField(max_length=32, unique=True)
    full_name = models.CharField(max_length=200)
    specialization = models.CharField(max_length=150, default="Radiology / Diagnostic Imaging")
    license_number = models.CharField(max_length=80, blank=True)
    email = models.EmailField(blank=True)
    phone = models.CharField(max_length=40, blank=True)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["full_name"]

    def __str__(self):
        return f"{self.full_name} ({self.doctor_code})"

