from rest_framework import serializers
from .models import AlarmEvent, AlertAssignment, ClinicalReview, DoseAlert


class AlarmEventSerializer(serializers.ModelSerializer):
    alert_code = serializers.CharField(source="alert.alert_id", read_only=True)
    patient_code = serializers.CharField(source="alert.patient.patient_id", read_only=True)
    scanner_code = serializers.CharField(source="alert.scan.scanner.scanner_code", read_only=True)
    actor_name = serializers.SerializerMethodField()
    actor_email = serializers.CharField(source="actor.email", read_only=True)

    class Meta:
        model = AlarmEvent
        fields = [
            "id",
            "alert",
            "alert_code",
            "patient_code",
            "scanner_code",
            "event_type",
            "severity",
            "actor",
            "actor_name",
            "actor_email",
            "snoozed_until",
            "details",
            "created_at",
        ]
        read_only_fields = ["id", "actor", "created_at"]

    def get_actor_name(self, obj):
        return obj.actor.full_name if obj.actor else "System"


class AlertAssignmentSerializer(serializers.ModelSerializer):
    assigned_doctor_name = serializers.CharField(
        source="assigned_doctor.full_name", read_only=True
    )
    assigned_by_name = serializers.CharField(
        source="assigned_by.full_name", read_only=True
    )

    class Meta:
        model = AlertAssignment
        fields = [
            "id",
            "alert",
            "assigned_doctor",
            "assigned_doctor_name",
            "assigned_by",
            "assigned_by_name",
            "assigned_at",
            "notes",
            "is_active",
        ]
        read_only_fields = ["id", "assigned_by", "assigned_at"]


class ClinicalReviewSerializer(serializers.ModelSerializer):
    reviewer_name = serializers.CharField(source="reviewer.full_name", read_only=True)
    reviewer_role = serializers.CharField(source="reviewer.role", read_only=True)

    class Meta:
        model = ClinicalReview
        fields = [
            "id",
            "alert",
            "scan",
            "reviewer",
            "reviewer_name",
            "reviewer_role",
            "review_status",
            "comments",
            "reviewed_at",
        ]
        read_only_fields = ["id", "alert", "scan", "reviewer", "reviewed_at"]


class DoseAlertSerializer(serializers.ModelSerializer):
    patient_code = serializers.CharField(source="patient.patient_id", read_only=True)
    patient_name = serializers.CharField(source="patient.full_name", read_only=True)
    scan_code = serializers.CharField(source="scan.scan_id", read_only=True)
    scan_type = serializers.CharField(source="scan.scan_type", read_only=True)
    scan_date = serializers.DateField(source="scan.scan_date", read_only=True)
    scanner_id = serializers.IntegerField(source="scan.scanner_id", read_only=True)
    scanner_code = serializers.CharField(source="scan.scanner.scanner_code", read_only=True)
    scanner_name = serializers.CharField(source="scan.scanner.name", read_only=True)
    scanner_model = serializers.SerializerMethodField()
    department_id = serializers.IntegerField(source="scan.department_id", read_only=True)
    department_name = serializers.CharField(
        source="scan.department.name", read_only=True
    )
    reference_level_name = serializers.CharField(
        source="reference_level.name", read_only=True
    )
    acknowledged_by_name = serializers.CharField(
        source="acknowledged_by.full_name", read_only=True
    )
    reviewed_by_name = serializers.CharField(
        source="reviewed_by.full_name", read_only=True
    )
    closed_by_name = serializers.CharField(
        source="closed_by.full_name", read_only=True
    )
    escalated_to_name = serializers.CharField(
        source="escalated_to.full_name", read_only=True
    )
    status_label = serializers.SerializerMethodField()
    assignments = AlertAssignmentSerializer(many=True, read_only=True)
    reviews = ClinicalReviewSerializer(many=True, read_only=True)

    class Meta:
        model = DoseAlert
        fields = [
            "id",
            "alert_id",
            "scan",
            "scan_code",
            "scan_type",
            "scan_date",
            "scanner_id",
            "scanner_code",
            "scanner_name",
            "scanner_model",
            "department_id",
            "department_name",
            "patient",
            "patient_code",
            "patient_name",
            "reference_level",
            "reference_level_name",
            "recorded_ctdivol",
            "recorded_dlp",
            "reference_ctdivol",
            "reference_dlp",
            "category",
            "ctdivol_status",
            "dlp_status",
            "status",
            "status_label",
            "trigger_reason",
            "acknowledged_by",
            "acknowledged_by_name",
            "acknowledged_at",
            "reviewed_by",
            "reviewed_by_name",
            "reviewed_at",
            "closed_by",
            "closed_by_name",
            "closed_at",
            "closure_reason",
            "escalation_due_at",
            "escalated_at",
            "escalation_count",
            "escalated_to",
            "escalated_to_name",
            "assignments",
            "reviews",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id",
            "alert_id",
            "acknowledged_by",
            "acknowledged_at",
            "reviewed_by",
            "reviewed_at",
            "closed_by",
            "closed_at",
            "created_at",
            "updated_at",
        ]

    def get_scanner_model(self, obj):
        return obj.scan.scanner.model_name or obj.scan.scanner.name

    def get_status_label(self, obj):
        if obj.status in (DoseAlert.Status.OPEN, DoseAlert.Status.NEW):
            return "New"
        return obj.get_status_display()

