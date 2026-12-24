from django.conf import settings
from rest_framework import serializers
from .models import PatientQRCode, QRAccessLog


class PatientQRCodeSerializer(serializers.ModelSerializer):
    patient_code = serializers.CharField(source="patient.patient_id", read_only=True)
    patient_name = serializers.CharField(source="patient.full_name", read_only=True)
    patient_registration_date = serializers.DateField(source="patient.registration_date", read_only=True)
    hospital_name = serializers.CharField(source="patient.hospital.name", read_only=True)
    department_name = serializers.CharField(source="patient.department.name", read_only=True)
    medical_record_number = serializers.CharField(
        source="patient.hospital_registration_number", read_only=True
    )
    created_by_name = serializers.CharField(source="created_by.full_name", read_only=True)
    revoked_by_name = serializers.CharField(source="revoked_by.full_name", read_only=True)
    scan_url = serializers.SerializerMethodField()
    download_url = serializers.SerializerMethodField()

    class Meta:
        model = PatientQRCode
        fields = [
            "id",
            "patient",
            "patient_code",
            "patient_name",
            "patient_registration_date",
            "hospital_name",
            "department_name",
            "medical_record_number",
            "qr_identifier",
            "scan_url",
            "download_url",
            "status",
            "created_by",
            "created_by_name",
            "revoked_by",
            "revoked_by_name",
            "created_at",
            "updated_at",
            "revoked_at",
            "expires_at",
        ]
        read_only_fields = [
            "id",
            "qr_identifier",
            "status",
            "created_by",
            "revoked_by",
            "created_at",
            "updated_at",
            "revoked_at",
        ]

    def get_scan_url(self, obj):
        base = getattr(settings, "FRONTEND_URL", "http://localhost:5173").rstrip("/")
        return f"{base}/qr/scan/{obj.qr_identifier}"

    def get_download_url(self, obj):
        return f"/qr/download/{obj.patient.patient_id}/"


class QRVerifyRequestSerializer(serializers.Serializer):
    qr_identifier = serializers.CharField(max_length=512)


class QRGenerateRequestSerializer(serializers.Serializer):
    patient = serializers.CharField(max_length=64)
    expires_in_days = serializers.IntegerField(required=False, min_value=1, max_value=3650)
    expires_at = serializers.DateTimeField(required=False, allow_null=True)


class QRAccessLogSerializer(serializers.ModelSerializer):
    patient_code = serializers.SerializerMethodField()
    patient_name = serializers.SerializerMethodField()
    accessed_by_name = serializers.SerializerMethodField()
    accessed_by_role = serializers.SerializerMethodField()
    qr_status = serializers.CharField(source="patient_qr.status", read_only=True)

    class Meta:
        model = QRAccessLog
        fields = [
            "id",
            "patient_qr",
            "patient_code",
            "patient_name",
            "qr_status",
            "accessed_by",
            "accessed_by_name",
            "accessed_by_role",
            "access_time",
            "access_status",
            "action",
            "details",
            "ip_address",
        ]

    def get_patient_code(self, obj):
        return obj.patient_qr.patient.patient_id if obj.patient_qr else None

    def get_patient_name(self, obj):
        return obj.patient_qr.patient.full_name if obj.patient_qr else None

    def get_accessed_by_name(self, obj):
        return obj.accessed_by.full_name if obj.accessed_by else "System"

    def get_accessed_by_role(self, obj):
        return obj.accessed_by.role if obj.accessed_by else None

