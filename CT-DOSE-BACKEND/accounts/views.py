from decimal import Decimal
import secrets
from datetime import timedelta
from django.conf import settings
from django.core.mail import send_mail
from django.utils import timezone
from rest_framework import generics, permissions, status, viewsets
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView
from rest_framework_simplejwt.tokens import RefreshToken
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView

from audit.utils import log_audit
from .models import Department, Doctor, Hospital, User
from .permissions import IsActiveAuthenticated, IsAdminOrReadOnly, IsAdminRole
from .serializers import (
    CustomTokenObtainPairSerializer,
    DepartmentSerializer,
    DoctorSerializer,
    HospitalSerializer,
    PasswordResetConfirmSerializer,
    PasswordResetRequestSerializer,
    ProfileUpdateSerializer,
    PublicRegistrationSerializer,
    UserCreateUpdateSerializer,
    UserSerializer,
)


class LoginView(TokenObtainPairView):
    permission_classes = [permissions.AllowAny]
    serializer_class = CustomTokenObtainPairSerializer
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "login"

    def post(self, request, *args, **kwargs):
        response = super().post(request, *args, **kwargs)
        if response.status_code == 200:
            email = request.data.get("email", "")
            user = User.objects.filter(email__iexact=email).first()
            if user:
                log_audit(
                    actor=user,
                    action="LOGIN",
                    model_name="User",
                    object_id=user.id,
                    summary=f"User {user.email} signed in.",
                    request=request,
                )
        return response


class RefreshView(TokenRefreshView):
    permission_classes = [permissions.AllowAny]


class LogoutView(APIView):
    permission_classes = [IsActiveAuthenticated]

    def post(self, request):
        refresh_token = request.data.get("refresh")
        if refresh_token:
            try:
                token = RefreshToken(refresh_token)
                token.blacklist()
            except Exception:
                pass
        log_audit(
            actor=request.user,
            action="LOGOUT",
            model_name="User",
            object_id=request.user.id,
            summary=f"User {request.user.email} signed out.",
            request=request,
        )
        return Response({"detail": "Successfully logged out."}, status=status.HTTP_200_OK)


class RegisterViewerView(generics.CreateAPIView):
    permission_classes = [permissions.AllowAny]
    serializer_class = PublicRegistrationSerializer

    def create(self, request, *args, **kwargs):
        hospital = Hospital.objects.first()
        if hospital and not hospital.security_settings.get("allow_public_viewer_registration", True):
            return Response(
                {"detail": "Public registration is currently disabled by hospital administration."},
                status=status.HTTP_403_FORBIDDEN,
            )
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        log_audit(
            actor=user,
            action="REGISTER",
            model_name="User",
            object_id=user.id,
            summary=f"Public registration created VIEWER account {user.email}.",
            request=request,
        )
        return Response(UserSerializer(user).data, status=status.HTTP_201_CREATED)


class MeView(APIView):
    permission_classes = [IsActiveAuthenticated]

    def get(self, request):
        return Response(UserSerializer(request.user).data)

    def put(self, request):
        serializer = ProfileUpdateSerializer(request.user, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(UserSerializer(request.user).data)

    def patch(self, request):
        return self.put(request)


class PasswordResetRequestView(APIView):
    permission_classes = [permissions.AllowAny]

    def post(self, request):
        serializer = PasswordResetRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        email = serializer.validated_data["email"]
        user = User.objects.filter(email__iexact=email, is_active=True).first()
        dev_token = None
        if user:
            token = secrets.token_urlsafe(24)
            user.password_reset_token = token
            user.password_reset_expires_at = timezone.now() + timedelta(hours=1)
            user.save(update_fields=["password_reset_token", "password_reset_expires_at"])
            send_mail(
                subject="CT Dose Monitoring System - Password Reset",
                message=(
                    f"Use this token to reset your password within 1 hour: {token}\n"
                    f"Or open {settings.FRONTEND_URL}/reset-password?email={user.email}&token={token}"
                ),
                from_email=settings.DEFAULT_FROM_EMAIL,
                recipient_list=[user.email],
                fail_silently=True,
            )
            log_audit(
                actor=user,
                action="PASSWORD_RESET_REQUEST",
                model_name="User",
                object_id=user.id,
                summary=f"Password reset token issued for {user.email}.",
                request=request,
            )
            if settings.DEBUG:
                dev_token = token

        payload = {
            "detail": "If an active account matches that email, password reset instructions have been sent."
        }
        if dev_token:
            payload["dev_reset_token"] = dev_token
        return Response(payload, status=status.HTTP_200_OK)


class PasswordResetConfirmView(APIView):
    permission_classes = [permissions.AllowAny]

    def post(self, request):
        serializer = PasswordResetConfirmSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        email = serializer.validated_data["email"]
        token = serializer.validated_data["token"]
        new_password = serializer.validated_data["new_password"]

        user = User.objects.filter(email__iexact=email, is_active=True).first()
        if (
            not user
            or not user.password_reset_token
            or user.password_reset_token != token
            or not user.password_reset_expires_at
            or user.password_reset_expires_at < timezone.now()
        ):
            return Response(
                {"detail": "Invalid or expired password reset token."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        user.set_password(new_password)
        user.password_reset_token = ""
        user.password_reset_expires_at = None
        user.save()
        log_audit(
            actor=user,
            action="PASSWORD_RESET_CONFIRM",
            model_name="User",
            object_id=user.id,
            summary=f"Password reset completed for {user.email}.",
            request=request,
        )
        return Response({"detail": "Password has been reset successfully."}, status=status.HTTP_200_OK)


class UserViewSet(viewsets.ModelViewSet):
    queryset = User.objects.select_related("hospital", "department").all()
    permission_classes = [IsAdminRole]
    filterset_fields = ["role", "is_active", "department", "hospital"]
    search_fields = ["email", "first_name", "last_name", "employee_id"]

    def get_serializer_class(self):
        if self.action in ("create", "update", "partial_update"):
            return UserCreateUpdateSerializer
        return UserSerializer

    def perform_create(self, serializer):
        user = serializer.save()
        log_audit(
            actor=self.request.user,
            action="CREATE_USER",
            model_name="User",
            object_id=user.id,
            summary=f"Created user {user.email} with role {user.role}.",
            new_values={"email": user.email, "role": user.role, "is_active": user.is_active},
            request=self.request,
        )

    def perform_update(self, serializer):
        prev_role = serializer.instance.role
        prev_active = serializer.instance.is_active
        user = serializer.save()
        log_audit(
            actor=self.request.user,
            action="UPDATE_USER",
            model_name="User",
            object_id=user.id,
            summary=f"Updated user {user.email}.",
            previous_values={"role": prev_role, "is_active": prev_active},
            new_values={"role": user.role, "is_active": user.is_active},
            request=self.request,
        )

    def destroy(self, request, *args, **kwargs):
        user = self.get_object()
        if user.id == request.user.id:
            return Response(
                {"detail": "You cannot deactivate your own active administrator account."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        user.is_active = False
        user.save(update_fields=["is_active"])
        log_audit(
            actor=request.user,
            action="DEACTIVATE_USER",
            model_name="User",
            object_id=user.id,
            summary=f"Deactivated user {user.email}.",
            previous_values={"is_active": True},
            new_values={"is_active": False},
            request=request,
        )
        return Response(UserSerializer(user).data, status=status.HTTP_200_OK)


class HospitalViewSet(viewsets.ModelViewSet):
    queryset = Hospital.objects.all()
    serializer_class = HospitalSerializer
    permission_classes = [IsAdminOrReadOnly]


class DepartmentViewSet(viewsets.ModelViewSet):
    queryset = Department.objects.select_related("hospital").all()
    serializer_class = DepartmentSerializer
    permission_classes = [IsAdminOrReadOnly]
    filterset_fields = ["hospital", "is_active"]
    search_fields = ["name", "code"]

    def perform_create(self, serializer):
        dept = serializer.save()
        log_audit(
            actor=self.request.user,
            action="CREATE_DEPARTMENT",
            model_name="Department",
            object_id=dept.id,
            summary=f"Created department {dept.name} ({dept.code}).",
            request=self.request,
        )

    def perform_update(self, serializer):
        dept = serializer.save()
        log_audit(
            actor=self.request.user,
            action="UPDATE_DEPARTMENT",
            model_name="Department",
            object_id=dept.id,
            summary=f"Updated department {dept.name} ({dept.code}).",
            request=self.request,
        )


class DoctorViewSet(viewsets.ModelViewSet):
    queryset = Doctor.objects.select_related("hospital", "department", "user").all()
    serializer_class = DoctorSerializer
    permission_classes = [IsAdminOrReadOnly]
    filterset_fields = ["hospital", "department", "is_active"]
    search_fields = ["full_name", "doctor_code", "specialization", "email"]


class SettingsView(APIView):
    """Hospital-level configuration for hospital info, notifications, reports, and security."""

    def get_permissions(self):
        if self.request.method == "GET":
            return [IsActiveAuthenticated()]
        return [IsAdminRole()]

    def get(self, request):
        hospital = Hospital.objects.first()
        if not hospital:
            return Response({"detail": "No hospital configured."}, status=status.HTTP_404_NOT_FOUND)
        return Response(HospitalSerializer(hospital).data)

    def put(self, request):
        hospital = Hospital.objects.first()
        if not hospital:
            return Response({"detail": "No hospital configured."}, status=status.HTTP_404_NOT_FOUND)
        prev = HospitalSerializer(hospital).data
        prev_thresholds = dict(hospital.dose_threshold_settings or {})

        # Validate dose_threshold_settings if supplied
        incoming_dt = request.data.get("dose_threshold_settings")
        if isinstance(incoming_dt, dict):
            w_pct = float(incoming_dt.get("warning_percentage", prev_thresholds.get("warning_percentage", 100)))
            c_pct = float(incoming_dt.get("critical_percentage", prev_thresholds.get("critical_percentage", 150)))
            if w_pct <= 0 or c_pct < w_pct:
                return Response(
                    {"detail": "Warning percentage must be > 0 and critical percentage must be >= warning percentage."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        incoming_audio = request.data.get("audio_alarm_settings")
        if isinstance(incoming_audio, dict):
            prev_audio = dict(hospital.audio_alarm_settings or {})
            vol = float(incoming_audio.get("volume", prev_audio.get("volume", 0.75)))
            snooze_m = int(incoming_audio.get("snooze_minutes", prev_audio.get("snooze_minutes", 5)))
            repeat_s = int(incoming_audio.get("critical_repeat_seconds", prev_audio.get("critical_repeat_seconds", 4)))
            hp_repeat_s = int(incoming_audio.get("high_priority_repeat_seconds", prev_audio.get("high_priority_repeat_seconds", 8)))
            esc_m = int(incoming_audio.get("escalation_minutes", prev_audio.get("escalation_minutes", 5)))
            if vol < 0 or vol > 1:
                return Response(
                    {"detail": "Audio alarm volume must be between 0.0 and 1.0."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            if snooze_m < 1 or repeat_s < 2 or hp_repeat_s < 2 or esc_m < 1:
                return Response(
                    {"detail": "Snooze/escalation minutes must be >= 1 and repeat intervals must be >= 2 seconds."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

        serializer = HospitalSerializer(hospital, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        updated = serializer.save()

        new_dt = updated.dose_threshold_settings or {}
        if (
            isinstance(incoming_dt, dict)
            and request.data.get("apply_to_percentage_drls", True)
            and (
                new_dt.get("warning_percentage") != prev_thresholds.get("warning_percentage")
                or new_dt.get("critical_percentage") != prev_thresholds.get("critical_percentage")
            )
        ):
            from dose_monitoring.models import DoseReferenceLevel
            warn_dec = Decimal(str(new_dt.get("warning_percentage", 100)))
            crit_dec = Decimal(str(new_dt.get("critical_percentage", 150)))
            for drl in DoseReferenceLevel.objects.filter(
                hospital=updated, is_active=True, use_percentage_thresholds=True
            ):
                drl.warning_percentage = warn_dec
                if new_dt.get("high_priority_percentage") is not None:
                    drl.high_priority_percentage = Decimal(str(new_dt["high_priority_percentage"]))
                drl.critical_percentage = crit_dec
                drl.updated_by = request.user
                drl.save()

        log_audit(
            actor=request.user,
            action="SETTINGS_UPDATE",
            model_name="Hospital",
            object_id=updated.id,
            summary=f"Updated hospital settings for {updated.name}.",
            previous_values={
                "notification_settings": prev.get("notification_settings"),
                "security_settings": prev.get("security_settings"),
                "report_settings": prev.get("report_settings"),
                "dose_threshold_settings": prev.get("dose_threshold_settings"),
                "audio_alarm_settings": prev.get("audio_alarm_settings"),
            },
            new_values={
                "notification_settings": updated.notification_settings,
                "security_settings": updated.security_settings,
                "report_settings": updated.report_settings,
                "dose_threshold_settings": updated.dose_threshold_settings,
                "audio_alarm_settings": updated.audio_alarm_settings,
            },
            reason=request.data.get("reason", "Administrative configuration update"),
            request=request,
        )
        return Response(HospitalSerializer(updated).data)

