from rest_framework import serializers
from .models import CTScanner, ScanProtocol


class CTScannerSerializer(serializers.ModelSerializer):
    hospital_name = serializers.CharField(source="hospital.name", read_only=True)
    department_name = serializers.CharField(source="department.name", read_only=True)
    total_scans = serializers.IntegerField(source="scans.count", read_only=True)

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
            "total_scans",
            "created_at",
        ]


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

