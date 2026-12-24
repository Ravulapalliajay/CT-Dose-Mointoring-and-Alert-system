from django.conf import settings
from django.db import transaction
from django.db.models import Count, Max, Sum
from rest_framework import serializers
from .models import MedicalRecord, Patient


class PatientSerializer(serializers.ModelSerializer):
    age = serializers.IntegerField(read_only=True)
    department_name = serializers.CharField(source="department.name", read_only=True)
    hospital_name = serializers.CharField(source="hospital.name", read_only=True)
    referring_doctor_name = serializers.CharField(
        source="referring_doctor.full_name", read_only=True
    )
    medical_record_number = serializers.SerializerMethodField()
    clinical_indication = serializers.CharField(required=False, allow_blank=True, default="")
    previous_medical_history = serializers.CharField(required=False, allow_blank=True, default="")
    allergies = serializers.CharField(required=False, allow_blank=True, default="")
    active_qr = serializers.SerializerMethodField()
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
            "address",
            "hospital_registration_number",
            "medical_record_number",
            "clinical_indication",
            "previous_medical_history",
            "allergies",
            "hospital",
            "hospital_name",
            "department",
            "department_name",
            "referring_doctor",
            "referring_doctor_name",
            "registration_date",
            "active_qr",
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

    def to_representation(self, instance):
        data = super().to_representation(instance)
        mr = getattr(instance, "medical_record", None)
        if mr:
            data["clinical_indication"] = mr.clinical_indication or ""
            data["previous_medical_history"] = mr.previous_medical_history or ""
            data["allergies"] = mr.allergies or ""
        return data

    def get_medical_record_number(self, obj):
        mr = getattr(obj, "medical_record", None)
        return mr.medical_record_number if mr else obj.hospital_registration_number

    def get_active_qr(self, obj):
        qrs = list(obj.qr_codes.all())
        active = next((q for q in qrs if q.status == "ACTIVE"), None)
        chosen = active or (qrs[0] if qrs else None)
        if not chosen:
            return None
        frontend = getattr(settings, "FRONTEND_URL", "http://localhost:5173").rstrip("/")
        return {
            "id": chosen.id,
            "qr_identifier": chosen.qr_identifier,
            "status": chosen.status,
            "created_at": chosen.created_at,
            "scan_url": f"{frontend}/qr/scan/{chosen.qr_identifier}",
            "download_url": f"/qr/download/{obj.patient_id}/",
        }

    @transaction.atomic
    def create(self, validated_data):
        indication = validated_data.pop("clinical_indication", "")
        history = validated_data.pop("previous_medical_history", "")
        allergies = validated_data.pop("allergies", "")
        patient = super().create(validated_data)
        MedicalRecord.objects.update_or_create(
            patient=patient,
            defaults={
                "medical_record_number": patient.hospital_registration_number,
                "clinical_indication": indication,
                "previous_medical_history": history,
                "allergies": allergies,
                "updated_by": patient.created_by,
            },
        )
        return patient

    @transaction.atomic
    def update(self, instance, validated_data):
        has_clinical = any(
            k in validated_data
            for k in ("clinical_indication", "previous_medical_history", "allergies")
        )
        indication = validated_data.pop("clinical_indication", None)
        history = validated_data.pop("previous_medical_history", None)
        allergies = validated_data.pop("allergies", None)
        patient = super().update(instance, validated_data)
        mr, _ = MedicalRecord.objects.get_or_create(
            patient=patient,
            defaults={"medical_record_number": patient.hospital_registration_number},
        )
        changed = False
        if mr.medical_record_number != patient.hospital_registration_number:
            mr.medical_record_number = patient.hospital_registration_number
            changed = True
        if has_clinical:
            if indication is not None:
                mr.clinical_indication = indication
                changed = True
            if history is not None:
                mr.previous_medical_history = history
                changed = True
            if allergies is not None:
                mr.allergies = allergies
                changed = True
        if changed:
            mr.save()
        return patient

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
        if hasattr(obj, "annotated_active_alerts"):
            return obj.annotated_active_alerts or 0
        return obj.alerts.exclude(status="CLOSED").exclude(category="NORMAL").count()

    def get_last_scan_date(self, obj):
        if hasattr(obj, "annotated_last_scan"):
            return obj.annotated_last_scan
        agg = obj.scans.aggregate(last=Max("scan_date"))
        return agg["last"]

