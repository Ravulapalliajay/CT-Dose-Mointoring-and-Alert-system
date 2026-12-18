from django.db.models import Count, Max, Sum
from rest_framework import serializers
from .models import Patient


class PatientSerializer(serializers.ModelSerializer):
    age = serializers.IntegerField(read_only=True)
    department_name = serializers.CharField(source="department.name", read_only=True)
    hospital_name = serializers.CharField(source="hospital.name", read_only=True)
    referring_doctor_name = serializers.CharField(
        source="referring_doctor.full_name", read_only=True
    )
    total_scans = serializers.SerializerMethodField()
    cumulative_ctdivol = serializers.SerializerMethodField()
    cumulative_dlp = serializers.SerializerMethodField()
    active_alerts_count = serializers.SerializerMethodField()
    last_scan_date = serializers.SerializerMethodField()

    class Meta:
        model = Patient
        fields = [
            "id",
            "patient_id",
            "full_name",
            "date_of_birth",
            "age",
            "sex",
            "weight_kg",
            "contact_phone",
            "contact_email",
            "hospital_registration_number",
            "hospital",
            "hospital_name",
            "department",
            "department_name",
            "referring_doctor",
            "referring_doctor_name",
            "registration_date",
            "total_scans",
            "cumulative_ctdivol",
            "cumulative_dlp",
            "active_alerts_count",
            "last_scan_date",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "patient_id", "created_at", "updated_at"]
        extra_kwargs = {
            "hospital": {"required": False},
        }

    def validate_hospital_registration_number(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError("Hospital registration number is required.")
        return value

    def get_total_scans(self, obj):
        if hasattr(obj, "annotated_total_scans"):
            return obj.annotated_total_scans or 0
        return obj.scans.count()

    def get_cumulative_ctdivol(self, obj):
        if hasattr(obj, "annotated_ctdivol"):
            return float(obj.annotated_ctdivol or 0)
        agg = obj.scans.aggregate(total=Sum("ctdivol"))
        return float(agg["total"] or 0)

    def get_cumulative_dlp(self, obj):
        if hasattr(obj, "annotated_dlp"):
            return float(obj.annotated_dlp or 0)
        agg = obj.scans.aggregate(total=Sum("dlp"))
        return float(agg["total"] or 0)

    def get_active_alerts_count(self, obj):
        return obj.alerts.exclude(status="CLOSED").exclude(category="NORMAL").count()

    def get_last_scan_date(self, obj):
        if hasattr(obj, "annotated_last_scan"):
            return obj.annotated_last_scan
        agg = obj.scans.aggregate(last=Max("scan_date"))
        return agg["last"]

