from decimal import Decimal, ROUND_HALF_UP
from typing import Optional
from django.db.models import Q
from .models import DoseReferenceLevel


def calculate_dlp_from_ctdivol(ctdivol: Decimal, scan_length_cm: Decimal) -> Decimal:
    """
    Calculate DLP = CTDIvol * Scan Length (cm) when compatible measurements
    for a single scan acquisition are provided and scanner DLP is not reported.
    """
    result = Decimal(str(ctdivol)) * Decimal(str(scan_length_cm))
    return result.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def compute_age_months(dob, study_date) -> Optional[float]:
    if not dob or not study_date:
        return None
    days = (study_date - dob).days
    if days < 0 or days > 120 * 365:
        return None
    return round(days / 30.4375, 2)


def classify_vatrack_age_class(age_months: Optional[float]) -> str:
    """Exact VATrack Figure 12 age class rules."""
    if age_months is None:
        return "NA"
    if age_months <= 3:
        return "0-3 months"
    if 3 < age_months < 13:
        return "4 months-1 year"
    if 12 < age_months <= 60:
        return "2-5 years"
    if 60 < age_months <= 192:
        return "6-16 years"
    if age_months > 192:
        return "16+ years"
    return "NA"


def classify_body_part(local_study_desc: str = "", raw_body_part: str = "") -> str:
    """Group protocols into Head, Chest, Abdomen, or Other per VATrack Figure 13."""
    text = f"{local_study_desc} {raw_body_part}".upper()
    if any(k in text for k in ("BRAIN", "HEAD", "CRAN", "SINUS", "NEURO")):
        return "Head"
    if any(k in text for k in ("CHEST", "THORAX", "LUNG", "PULM", "PE ")):
        return "Chest"
    if any(k in text for k in ("ABDOM", "ABDPEL", "PELV", "LIVER", "RENAL")):
        return "Abdomen"
    return "Other"


def evaluate_table1_edrl(
    *,
    body_part: str,
    age_months: Optional[float],
    weight_kg: Optional[float],
    ctdivol: Decimal,
    dlp: Decimal,
) -> dict:
    """
    Evaluate a CT study against Table 1 European Diagnostic Reference Levels (EDRL)
    from Alotaibi & Abukhodair (Technologies 2023, 11, 74).
    Returns {"status": "OVER" | "UNDER" | "NA", "ctdi_limit": ..., "dlp_limit": ..., "group": ...}.
    """
    part = classify_body_part(body_part, body_part)
    ctdi_limit = None
    dlp_limit = None
    group_label = None

    if part == "Head" and age_months is not None:
        if age_months <= 3:
            group_label, ctdi_limit, dlp_limit = "[0 <= 3 months]", Decimal("24"), Decimal("300")
        elif age_months <= 12:
            group_label, ctdi_limit, dlp_limit = "[3 months <= 1 year]", Decimal("28"), Decimal("385")
        elif age_months <= 72:
            group_label, ctdi_limit, dlp_limit = "[1 <= 6 years]", Decimal("40"), Decimal("505")
        else:
            group_label, ctdi_limit, dlp_limit = "[>= 6 years]", Decimal("50"), Decimal("650")

    elif part == "Chest" and weight_kg is not None:
        w = float(weight_kg)
        if w < 5:
            group_label, ctdi_limit, dlp_limit = "< 5 kg", Decimal("1.4"), Decimal("35")
        elif w <= 15:
            group_label, ctdi_limit, dlp_limit = "[5 <= 15 kg]", Decimal("1.8"), Decimal("50")
        elif w <= 30:
            group_label, ctdi_limit, dlp_limit = "[15 <= 30 kg]", Decimal("2.7"), Decimal("70")
        elif w <= 50:
            group_label, ctdi_limit, dlp_limit = "[30 <= 50 kg]", Decimal("3.7"), Decimal("115")
        elif w <= 80:
            group_label, ctdi_limit, dlp_limit = "[50 <= 80 kg]", Decimal("5.4"), Decimal("200")

    elif part == "Abdomen" and weight_kg is not None:
        w = float(weight_kg)
        if w < 5:
            group_label, ctdi_limit, dlp_limit = "< 5 kg", None, Decimal("45")
        elif w <= 15:
            group_label, ctdi_limit, dlp_limit = "[5 <= 15 kg]", Decimal("3.5"), Decimal("120")
        elif w <= 30:
            group_label, ctdi_limit, dlp_limit = "[15 <= 30 kg]", Decimal("5.4"), Decimal("150")
        elif w <= 50:
            group_label, ctdi_limit, dlp_limit = "[30 <= 50 kg]", Decimal("7.3"), Decimal("210")
        elif w <= 80:
            group_label, ctdi_limit, dlp_limit = "[50 <= 80 kg]", Decimal("13"), Decimal("480")

    if ctdi_limit is None and dlp_limit is None:
        return {
            "status": "NA",
            "group": None,
            "ctdi_limit": None,
            "dlp_limit": None,
        }

    ctdi_val = Decimal(str(ctdivol))
    dlp_val = Decimal(str(dlp))
    over_ctdi = ctdi_limit is not None and ctdi_val > ctdi_limit
    over_dlp = dlp_limit is not None and dlp_val > dlp_limit

    return {
        "status": "OVER" if (over_ctdi or over_dlp) else "UNDER",
        "group": group_label,
        "ctdi_limit": float(ctdi_limit) if ctdi_limit is not None else None,
        "dlp_limit": float(dlp_limit) if dlp_limit is not None else None,
    }


def _normalize_age_group(age_class: str = "", age_group: str = "") -> str:
    raw = (age_group or age_class or "").strip()
    if not raw or raw.upper() in ("ANY", "NA", "N/A"):
        return "ANY"
    mapping = {
        "0-3 months": "0-3m",
        "0-3m": "0-3m",
        "[0 <= 3 months]": "0-3m",
        "4 months-1 year": "4m-1y",
        "3 months-1 year": "4m-1y",
        "4m-1y": "4m-1y",
        "1-6 years": "1-6y",
        "1-6y": "1-6y",
        "2-5 years": "2-5y",
        "2-5y": "2-5y",
        "6-16 years": "6-16y",
        "6-16y": "6-16y",
        ">= 6 years": "6y+",
        "6y+": "6y+",
        "16+ years": "16y+",
        "16y+": "16y+",
    }
    return mapping.get(raw.lower(), mapping.get(raw, raw))


def resolve_applicable_drl(
    *,
    hospital_id=None,
    protocol=None,
    scanner=None,
    scan_type: str = "",
    body_region: str = "",
    patient_group: str = "ADULT",
    age_group: str = "ANY",
    active_drls=None,
):
    if active_drls is None:
        drls = list(DoseReferenceLevel.objects.filter(is_active=True).order_by("id"))
    else:
        drls = active_drls

    if hospital_id:
        drls = [d for d in drls if d.hospital_id == hospital_id]

    protocol_id = getattr(protocol, "id", protocol)
    scanner_id = getattr(scanner, "id", scanner)
    st_lower = (scan_type or "").lower()
    br_lower = (body_region or "").lower()

    norm_age = _normalize_age_group(age_group=age_group)
    age_order = [norm_age, "ANY"] if norm_age != "ANY" else ["ANY"]

    drls_by_hw = sorted(
        drls,
        key=lambda d: (-(d.scanner_id or -1), -(d.protocol_id or -1)),
    )

    for ag in age_order:
        if protocol_id and scanner_id:
            m = next(
                (
                    d
                    for d in drls
                    if d.protocol_id == protocol_id
                    and d.scanner_id == scanner_id
                    and d.patient_group == patient_group
                    and d.age_group == ag
                ),
                None,
            )
            if m is not None:
                return m
        if protocol_id:
            for m in (
                next(
                    (
                        d
                        for d in drls
                        if d.protocol_id == protocol_id
                        and d.scanner_id is None
                        and d.patient_group == patient_group
                        and d.age_group == ag
                    ),
                    None,
                ),
                next(
                    (
                        d
                        for d in drls
                        if d.protocol_id == protocol_id
                        and d.patient_group == patient_group
                        and d.age_group == ag
                    ),
                    None,
                ),
                next(
                    (
                        d
                        for d in drls
                        if ag == "ANY" and d.protocol_id == protocol_id and d.age_group == "ANY"
                    ),
                    None,
                ),
            ):
                if m is not None:
                    return m
        if st_lower and br_lower and scanner_id:
            m = next(
                (
                    d
                    for d in drls
                    if (d.scan_type or "").lower() == st_lower
                    and (d.body_region or "").lower() == br_lower
                    and d.scanner_id == scanner_id
                    and d.patient_group == patient_group
                    and d.age_group == ag
                ),
                None,
            )
            if m is not None:
                return m
        if st_lower and scanner_id:
            m = next(
                (
                    d
                    for d in drls
                    if (d.scan_type or "").lower() == st_lower
                    and d.scanner_id == scanner_id
                    and d.patient_group == patient_group
                    and d.age_group == ag
                ),
                None,
            )
            if m is not None:
                return m
        if st_lower and br_lower:
            m = next(
                (
                    d
                    for d in drls
                    if (d.scan_type or "").lower() == st_lower
                    and (d.body_region or "").lower() == br_lower
                    and d.scanner_id is None
                    and d.patient_group == patient_group
                    and d.age_group == ag
                ),
                None,
            )
            if m is not None:
                return m
        if st_lower:
            m = next(
                (
                    d
                    for d in drls_by_hw
                    if (d.scan_type or "").lower() == st_lower
                    and d.patient_group == patient_group
                    and d.age_group == ag
                ),
                None,
            )
            if m is not None:
                return m
            m = next(
                (
                    d
                    for d in drls_by_hw
                    if (d.scan_type or "").lower() == st_lower and d.age_group == ag
                ),
                None,
            )
            if m is not None:
                return m
    return None


def _classify_single_metric(
    value: Decimal,
    base_ref: Optional[Decimal],
    warn_limit: Optional[Decimal],
    crit_limit: Optional[Decimal],
    high_priority_limit: Optional[Decimal] = None,
):
    if warn_limit is None and crit_limit is None:
        return "NO_REFERENCE", None
    pct = None
    ref = base_ref if base_ref is not None else warn_limit
    if ref and ref > 0:
        pct = float(((value / Decimal(str(ref))) * Decimal("100")).quantize(Decimal("0.1"), rounding=ROUND_HALF_UP))
    if crit_limit is not None and value > crit_limit:
        return "CRITICAL", pct
    if high_priority_limit is not None and value > high_priority_limit:
        return "HIGH_PRIORITY", pct
    if warn_limit is not None and value > warn_limit:
        return "WARNING", pct
    return "NORMAL", pct


def evaluate_dose_against_drl(
    *,
    ctdivol: Decimal,
    dlp: Decimal,
    hospital_id=None,
    protocol=None,
    scanner=None,
    scan_type: str = "",
    body_region: str = "",
    patient_group: str = "ADULT",
    age_group: str = "ANY",
    active_drls=None,
):
    drl = resolve_applicable_drl(
        hospital_id=hospital_id,
        protocol=protocol,
        scanner=scanner,
        scan_type=scan_type,
        body_region=body_region,
        patient_group=patient_group,
        age_group=age_group,
        active_drls=active_drls,
    )

    if drl is None:
        return {
            "reference_level": None,
            "category": "NO_REFERENCE",
            "ctdivol_status": "NO_REFERENCE",
            "dlp_status": "NO_REFERENCE",
            "ctdivol_percent_of_ref": None,
            "dlp_percent_of_ref": None,
            "warning_percentage": None,
            "critical_percentage": None,
            "reference_ctdivol": None,
            "reference_dlp": None,
            "base_ctdivol_reference": None,
            "base_dlp_reference": None,
            "trigger_reason": "No active DRL configured for this examination/protocol combination.",
        }

    ctdi = Decimal(str(ctdivol))
    dlp_val = Decimal(str(dlp))

    ctdi_base = drl.ctdivol_reference if drl.ctdivol_reference is not None else drl.ctdivol_warning
    dlp_base = drl.dlp_reference if drl.dlp_reference is not None else drl.dlp_warning

    ctdi_status, ctdi_pct = _classify_single_metric(
        ctdi,
        ctdi_base,
        drl.ctdivol_warning,
        drl.ctdivol_critical,
        getattr(drl, "ctdivol_high_priority", None),
    )
    dlp_status, dlp_pct = _classify_single_metric(
        dlp_val,
        dlp_base,
        drl.dlp_warning,
        drl.dlp_critical,
        getattr(drl, "dlp_high_priority", None),
    )

    reasons = []
    if ctdi_status in ("WARNING", "HIGH_PRIORITY", "CRITICAL"):
        if ctdi_status == "CRITICAL":
            ref_val = drl.ctdivol_critical
        elif ctdi_status == "HIGH_PRIORITY":
            ref_val = drl.ctdivol_high_priority
        else:
            ref_val = drl.ctdivol_warning
        pct_note = f" ({ctdi_pct}% of ref)" if ctdi_pct is not None else ""
        reasons.append(
            f"CTDIvol ({ctdi} mGy{pct_note}) exceeded {ctdi_status.lower().replace('_', ' ')} limit ({ref_val} mGy)"
        )
    if dlp_status in ("WARNING", "HIGH_PRIORITY", "CRITICAL"):
        if dlp_status == "CRITICAL":
            ref_val = drl.dlp_critical
        elif dlp_status == "HIGH_PRIORITY":
            ref_val = drl.dlp_high_priority
        else:
            ref_val = drl.dlp_warning
        pct_note = f" ({dlp_pct}% of ref)" if dlp_pct is not None else ""
        reasons.append(
            f"DLP ({dlp_val} mGy·cm{pct_note}) exceeded {dlp_status.lower().replace('_', ' ')} limit ({ref_val} mGy·cm)"
        )

    if "CRITICAL" in (ctdi_status, dlp_status):
        category = "CRITICAL"
    elif "HIGH_PRIORITY" in (ctdi_status, dlp_status):
        category = "HIGH_PRIORITY"
    elif "WARNING" in (ctdi_status, dlp_status):
        category = "WARNING"
    elif "NORMAL" in (ctdi_status, dlp_status):
        category = "NORMAL"
    else:
        category = "NO_REFERENCE"

    trigger_reason = (
        "; ".join(reasons)
        if reasons
        else f"Within configured DRL ({drl.name}: CTDIvol <= {drl.ctdivol_warning or 'N/A'} mGy, DLP <= {drl.dlp_warning or 'N/A'} mGy·cm)."
    )

    return {
        "reference_level": drl,
        "category": category,
        "ctdivol_status": ctdi_status,
        "dlp_status": dlp_status,
        "ctdivol_percent_of_ref": ctdi_pct,
        "dlp_percent_of_ref": dlp_pct,
        "warning_percentage": float(drl.warning_percentage),
        "high_priority_percentage": (
            float(drl.high_priority_percentage)
            if getattr(drl, "high_priority_percentage", None) is not None
            else None
        ),
        "critical_percentage": float(drl.critical_percentage),
        "reference_ctdivol": (
            drl.ctdivol_critical
            if ctdi_status == "CRITICAL"
            else drl.ctdivol_high_priority
            if ctdi_status == "HIGH_PRIORITY"
            else drl.ctdivol_warning
        ),
        "reference_dlp": (
            drl.dlp_critical
            if dlp_status == "CRITICAL"
            else drl.dlp_high_priority
            if dlp_status == "HIGH_PRIORITY"
            else drl.dlp_warning
        ),
        "base_ctdivol_reference": float(ctdi_base) if ctdi_base is not None else None,
        "base_dlp_reference": float(dlp_base) if dlp_base is not None else None,
        "trigger_reason": trigger_reason,
    }
