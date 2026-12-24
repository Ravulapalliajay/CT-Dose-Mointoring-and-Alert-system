from decimal import Decimal
from rest_framework import serializers
from dose_monitoring.services import calculate_dlp_from_ctdivol, evaluate_dose_against_drl
from .models import CTScan


class CTScanSerializer(serializers.ModelSerializer):
    patient_code = serializers.CharField(source="patient.patient_id", read_only=True)
    patient_name = serializers.CharField(source="patient.full_name", read_only=True)
    scanner_name = serializers.CharField(source="scanner.name", read_only=True)
    scanner_model = serializers.SerializerMethodField()
    scanner_manufacturer = serializers.CharField(source="scanner.manufacturer", read_only=True)
    hospital_name = serializers.CharField(source="hospital.name", read_only=True)
    department_name = serializers.CharField(source="department.name", read_only=True)
    protocol_display = serializers.SerializerMethodField()
    referring_doctor_name = serializers.CharField(
        source="referring_doctor.full_name", read_only=True
    )
    technician_name = serializers.CharField(source="technician.full_name", read_only=True)
    radiologist_display = serializers.SerializerMethodField()
    scan_description = serializers.SerializerMethodField()
    alert_info = serializers.SerializerMethodField()
    drl_comparison = serializers.SerializerMethodField()

    dlp = serializers.DecimalField(max_digits=12, decimal_places=2, required=False)

    class Meta:
        model = CTScan
        fields = [
            "id",
            "scan_id",
            "study_id",
            "dataset_source",
            "patient",
            "patient_code",
            "patient_name",
            "hospital",
            "hospital_name",
            "department",
            "department_name",
            "scanner",
            "scanner_name",
            "scanner_model",
            "scanner_manufacturer",
            "protocol",
            "protocol_name",
            "protocol_display",
            "scan_date",
            "scan_time",
            "scan_type",
            "body_region",
            "series_description",
            "scan_description",
            "age_class",
            "edrl_status",
            "ctdivol_status",
            "dlp_status",
            "dose_classification",
            "patient_group",
            "ctdivol",
            "dlp",
            "scan_length_cm",
            "dlp_source",
            "number_of_phases",
            "phase_details",
            "referring_doctor",
            "referring_doctor_name",
            "radiologist_name",
            "radiologist_display",
            "technician",
            "technician_name",
            "notes",
            "is_corrected",
            "correction_reason",
            "corrected_by",
            "corrected_at",
            "alert_info",
            "drl_comparison",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id",
            "scan_id",
            "hospital",
            "dlp_source",
            "ctdivol_status",
            "dlp_status",
            "dose_classification",
            "is_corrected",
            "corrected_by",
            "corrected_at",
            "created_at",
            "updated_at",
        ]

    def get_scanner_model(self, obj):
        return obj.scanner.model_name or obj.scanner.name

    def get_protocol_display(self, obj):
        if obj.protocol:
            return obj.protocol.name
        return obj.protocol_name or "Standard Protocol"

    def get_radiologist_display(self, obj):
        if obj.radiologist_name:
            return obj.radiologist_name
        if obj.referring_doctor:
            return obj.referring_doctor.full_name
        return "Duty Radiologist"

    def get_scan_description(self, obj):
        parts = [p for p in (obj.series_description, obj.notes) if p and str(p).strip()]
        if parts:
            return " — ".join(parts)
        return f"{obj.scan_type} ({obj.body_region})"

    def get_alert_info(self, obj):
        alert = getattr(obj, "alert", None)
        if not alert:
            return {
                "has_alert": False,
                "category": "NORMAL",
                "status": "NORMAL",
            }
        return {
            "has_alert": True,
            "id": alert.id,
            "alert_id": alert.alert_id,
            "category": alert.category,
            "status": alert.status,
            "status_label": "New" if alert.status in ("NEW", "OPEN") else alert.get_status_display(),
            "reference_ctdivol": float(alert.reference_ctdivol) if alert.reference_ctdivol is not None else None,
            "reference_dlp": float(alert.reference_dlp) if alert.reference_dlp is not None else None,
            "trigger_reason": alert.trigger_reason,
        }

    def _get_active_drls(self):
        ctx_drls = self.context.get("active_drls") if isinstance(self.context, dict) else None
        if ctx_drls is not None:
            return ctx_drls
        if not hasattr(self, "_cached_active_drls"):
            from dose_monitoring.models import DoseReferenceLevel
            self._cached_active_drls = list(DoseReferenceLevel.objects.filter(is_active=True).order_by("id"))
        return self._cached_active_drls

    def get_drl_comparison(self, obj):
        ev = evaluate_dose_against_drl(
            ctdivol=obj.ctdivol,
            dlp=obj.dlp,
            hospital_id=obj.hospital_id,
            protocol=obj.protocol,
            scanner=obj.scanner,
            scan_type=obj.scan_type,
            body_region=obj.body_region,
            patient_group=obj.patient_group,
            age_group=obj.age_class or "ANY",
            active_drls=self._get_active_drls(),
        )
        drl = ev["reference_level"]
        return {
            "category": ev["category"],
            "ctdivol_status": ev["ctdivol_status"],
            "dlp_status": ev["dlp_status"],
            "ctdivol_percent_of_ref": ev["ctdivol_percent_of_ref"],
            "dlp_percent_of_ref": ev["dlp_percent_of_ref"],
            "warning_percentage": ev["warning_percentage"],
            "critical_percentage": ev["critical_percentage"],
            "reference_level_name": drl.name if drl else None,
            "base_ctdivol_reference": ev["base_ctdivol_reference"],
            "base_dlp_reference": ev["base_dlp_reference"],
            "ctdivol_warning": float(drl.ctdivol_warning) if drl and drl.ctdivol_warning is not None else None,
            "ctdivol_critical": float(drl.ctdivol_critical) if drl and drl.ctdivol_critical is not None else None,
            "dlp_warning": float(drl.dlp_warning) if drl and drl.dlp_warning is not None else None,
            "dlp_critical": float(drl.dlp_critical) if drl and drl.dlp_critical is not None else None,
            "clinical_guidance_source": drl.clinical_guidance_source if drl else None,
            "trigger_reason": ev["trigger_reason"],
        }

    def validate_ctdivol(self, value):
        if value is None or value < 0:
            raise serializers.ValidationError("CTDIvol cannot be negative.")
        if value == 0:
            raise serializers.ValidationError("CTDIvol must be greater than 0 mGy.")
        return value

    def validate_dlp(self, value):
        if value is not None and value < 0:
            raise serializers.ValidationError("DLP cannot be negative.")
        return value

    def validate_scan_length_cm(self, value):
        if value is not None and value <= 0:
            raise serializers.ValidationError("Scan length must be greater than 0 cm.")
        return value

    def validate_number_of_phases(self, value):
        if value is not None and value < 1:
            raise serializers.ValidationError("Number of scan phases must be at least 1.")
        return value

    def validate_phase_details(self, value):
        if not value:
            return []
        if not isinstance(value, list):
            raise serializers.ValidationError("phase_details must be a list of phase records.")
        for idx, phase in enumerate(value, start=1):
            if not isinstance(phase, dict):
                raise serializers.ValidationError(f"Phase {idx} must be an object.")
            p_ctdi = phase.get("ctdivol")
            p_dlp = phase.get("dlp")
            if p_ctdi is not None and Decimal(str(p_ctdi)) < 0:
                raise serializers.ValidationError(f"Phase {idx} CTDIvol cannot be negative.")
            if p_dlp is not None and Decimal(str(p_dlp)) < 0:
                raise serializers.ValidationError(f"Phase {idx} DLP cannot be negative.")
        return value

    def validate(self, attrs):
        instance = self.instance
        ctdivol = attrs.get("ctdivol", getattr(instance, "ctdivol", None))
        dlp = attrs.get("dlp", None if instance is None else instance.dlp)
        scan_length_cm = attrs.get("scan_length_cm", getattr(instance, "scan_length_cm", None))
        phases = attrs.get("number_of_phases", getattr(instance, "number_of_phases", 1))
        phase_details = attrs.get("phase_details", getattr(instance, "phase_details", []))

        if dlp is None:
            if phases == 1 and scan_length_cm is not None and ctdivol is not None:
                attrs["dlp"] = calculate_dlp_from_ctdivol(ctdivol, scan_length_cm)
                attrs["dlp_source"] = CTScan.DLPSource.CALCULATED
            elif phases > 1 and phase_details and all("dlp" in p and p["dlp"] is not None for p in phase_details):
                attrs["dlp"] = sum(Decimal(str(p["dlp"])) for p in phase_details)
                attrs["dlp_source"] = CTScan.DLPSource.SCANNER_REPORTED
            else:
                raise serializers.ValidationError(
                    {
                        "dlp": "DLP (mGy·cm) is required unless scan_length_cm is provided for a single compatible acquisition."
                    }
                )
        else:
            if instance is None or "dlp" in attrs:
                attrs["dlp_source"] = CTScan.DLPSource.SCANNER_REPORTED

        if attrs.get("dlp", dlp) <= 0:
            raise serializers.ValidationError({"dlp": "DLP must be greater than 0 mGy·cm."})

        if instance is not None:
            reason = (attrs.get("correction_reason") or "").strip()
            if not reason:
                raise serializers.ValidationError(
                    {"correction_reason": "A documented correction reason is required when editing a CT scan."}
                )
        else:
            patient = attrs.get("patient")
            scanner = attrs.get("scanner")
            scan_date = attrs.get("scan_date")
            scan_time = attrs.get("scan_time")
            scan_type = attrs.get("scan_type")
            final_dlp = attrs.get("dlp")
            if CTScan.objects.filter(
                patient=patient,
                scanner=scanner,
                scan_date=scan_date,
                scan_time=scan_time,
                scan_type=scan_type,
                ctdivol=ctdivol,
                dlp=final_dlp,
            ).exists():
                raise serializers.ValidationError(
                    "Duplicate CT scan record detected for the same patient, scanner, timestamp, and dose values."
                )

        return attrs

