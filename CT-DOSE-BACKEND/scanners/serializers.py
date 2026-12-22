from rest_framework import serializers
from .models import CTScanner, ScanProtocol


class CTScannerSerializer(serializers.ModelSerializer):
    hospital_name = serializers.CharField(source="hospital.name", read_only=True)
    department_name = serializers.CharField(source="department.name", read_only=True)
    total_scans = serializers.IntegerField(source="scans.count", read_only=True)
    last_data_received = serializers.SerializerMethodField()
    status_display = serializers.SerializerMethodField()

    class Meta:
        model = CTScanner
        fields = [
            "id",
            "scanner_code",
            "name",
            "manufacturer",
            "model_name",
            "serial_number",
            "hospital",
            "hospital_name",
            "department",
            "department_name",
            "location",
            "installation_date",
            "is_active",
            "status_display",
            "total_scans",
            "last_data_received",
            "created_at",
        ]
        extra_kwargs = {
            "hospital": {"required": False},
        }

    def get_last_data_received(self, obj):
        latest = obj.scans.order_by("-created_at").values_list("created_at", flat=True).first()
        return latest.isoformat() if latest else None

    def get_status_display(self, obj):
        return "Active (Simulated Telemetry Ready)" if obj.is_active else "Offline / Maintenance"


class ScanProtocolSerializer(serializers.ModelSerializer):
    scanner_name = serializers.CharField(source="scanner.name", read_only=True)

    class Meta:
        model = ScanProtocol
        fields = [
            "id",
            "protocol_code",
            "name",
            "scan_type",
            "body_region",
            "patient_group",
            "scanner",
            "scanner_name",
            "default_phases",
            "clinical_notes",
            "is_active",
            "created_at",
        ]

