from rest_framework import serializers
from .models import DoseReferenceLevel


class DoseReferenceLevelSerializer(serializers.ModelSerializer):
    hospital_name = serializers.CharField(source="hospital.name", read_only=True)
    protocol_name = serializers.CharField(source="protocol.name", read_only=True)
    scanner_name = serializers.CharField(source="scanner.name", read_only=True)
    updated_by_name = serializers.CharField(source="updated_by.full_name", read_only=True)
    reason = serializers.CharField(write_only=True, required=False, allow_blank=True)

    class Meta:
        model = DoseReferenceLevel
        fields = [
            "id",
            "hospital",
            "hospital_name",
            "name",
            "scan_type",
            "body_region",
            "patient_group",
            "age_group",
            "weight_group",
            "protocol",
            "protocol_name",
            "scanner",
            "scanner_name",
            "ctdivol_reference",
            "dlp_reference",
            "warning_percentage",
            "high_priority_percentage",
            "critical_percentage",
            "use_percentage_thresholds",
            "ctdivol_warning",
            "ctdivol_high_priority",
            "ctdivol_critical",
            "dlp_warning",
            "dlp_high_priority",
            "dlp_critical",
            "clinical_guidance_source",
            "effective_date",
            "is_active",
            "updated_by",
            "updated_by_name",
            "reason",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "updated_by", "created_at", "updated_at"]

    def validate(self, attrs):
        use_pct = attrs.get(
            "use_percentage_thresholds",
            getattr(self.instance, "use_percentage_thresholds", False),
        )
        warn_pct = attrs.get(
            "warning_percentage", getattr(self.instance, "warning_percentage", 100)
        )
        crit_pct = attrs.get(
            "critical_percentage", getattr(self.instance, "critical_percentage", 150)
        )
        if warn_pct is not None and crit_pct is not None and crit_pct < warn_pct:
            raise serializers.ValidationError(
                {"critical_percentage": "Critical percentage must be >= warning percentage."}
            )

        # Auto-enable percentage mode if base references are supplied without explicit cutoffs
        if (
            not use_pct
            and ("ctdivol_reference" in attrs or "dlp_reference" in attrs)
            and "ctdivol_critical" not in attrs
            and "dlp_critical" not in attrs
        ):
            attrs["use_percentage_thresholds"] = True
            use_pct = True

        ctdi_w = attrs.get("ctdivol_warning", getattr(self.instance, "ctdivol_warning", None))
        ctdi_c = attrs.get("ctdivol_critical", getattr(self.instance, "ctdivol_critical", None))
        dlp_w = attrs.get("dlp_warning", getattr(self.instance, "dlp_warning", None))
        dlp_c = attrs.get("dlp_critical", getattr(self.instance, "dlp_critical", None))
        ctdi_ref = attrs.get("ctdivol_reference", getattr(self.instance, "ctdivol_reference", None))
        dlp_ref = attrs.get("dlp_reference", getattr(self.instance, "dlp_reference", None))

        if not use_pct:
            if dlp_w is None and dlp_ref is None:
                raise serializers.ValidationError(
                    {"dlp_warning": "Provide either dlp_warning or dlp_reference."}
                )
            if ctdi_w is not None and ctdi_c is not None and ctdi_c < ctdi_w:
                raise serializers.ValidationError(
                    {"ctdivol_critical": "Critical CTDIvol threshold must be >= warning threshold."}
                )
            if dlp_w is not None and dlp_c is not None and dlp_c < dlp_w:
                raise serializers.ValidationError(
                    {"dlp_critical": "Critical DLP threshold must be >= warning threshold."}
                )
        else:
            if ctdi_ref is None and ctdi_w is not None:
                attrs["ctdivol_reference"] = ctdi_w
            if dlp_ref is None and dlp_w is not None:
                attrs["dlp_reference"] = dlp_w
            if attrs.get("dlp_reference", dlp_ref) is None and dlp_w is None:
                raise serializers.ValidationError(
                    {"dlp_reference": "A DLP reference value is required for percentage classification."}
                )
        return attrs

