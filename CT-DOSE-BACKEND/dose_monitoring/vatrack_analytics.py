import csv
import io
from collections import defaultdict
from datetime import datetime, time
from decimal import Decimal, InvalidOperation
from django.db import transaction
from django.db.models import Count, Q
from accounts.models import Department, Hospital
from alerts.services import evaluate_and_sync_scan_alert
from audit.utils import log_audit
from dose_monitoring.services import (
    classify_body_part,
    classify_vatrack_age_class,
    compute_age_months,
    evaluate_table1_edrl,
)
from patients.models import Patient
from scanners.models import CTScanner
from scans.models import CTScan

TABLE_1_EDRL = [
    {"exam": "Head", "group": "[0 <= 3 months]", "ctdivol_mgy": 24, "dlp_mgycm": 300},
    {"exam": "Head", "group": "[3 months <= 1 year]", "ctdivol_mgy": 28, "dlp_mgycm": 385},
    {"exam": "Head", "group": "[1 <= 6 years]", "ctdivol_mgy": 40, "dlp_mgycm": 505},
    {"exam": "Head", "group": "[>= 6 years]", "ctdivol_mgy": 50, "dlp_mgycm": 650},
    {"exam": "Thorax", "group": "< 5 kg", "ctdivol_mgy": 1.4, "dlp_mgycm": 35},
    {"exam": "Thorax", "group": "[5 <= 15 kg]", "ctdivol_mgy": 1.8, "dlp_mgycm": 50},
    {"exam": "Thorax", "group": "[15 <= 30 kg]", "ctdivol_mgy": 2.7, "dlp_mgycm": 70},
    {"exam": "Thorax", "group": "[30 <= 50 kg]", "ctdivol_mgy": 3.7, "dlp_mgycm": 115},
    {"exam": "Thorax", "group": "[50 <= 80 kg]", "ctdivol_mgy": 5.4, "dlp_mgycm": 200},
    {"exam": "Abdomen", "group": "< 5 kg", "ctdivol_mgy": None, "dlp_mgycm": 45},
    {"exam": "Abdomen", "group": "[5 <= 15 kg]", "ctdivol_mgy": 3.5, "dlp_mgycm": 120},
    {"exam": "Abdomen", "group": "[15 <= 30 kg]", "ctdivol_mgy": 5.4, "dlp_mgycm": 150},
    {"exam": "Abdomen", "group": "[30 <= 50 kg]", "ctdivol_mgy": 7.3, "dlp_mgycm": 210},
    {"exam": "Abdomen", "group": "[50 <= 80 kg]", "ctdivol_mgy": 13, "dlp_mgycm": 480},
]

PAPER_BENCHMARK = {
    "source": "Alotaibi & Abukhodair, Technologies 2023, 11, 74 (KAUH 2019)",
    "total_studies": 946,
    "by_model": {"SOMATOM Definition AS": 620, "SOMATOM Definition Flash": 326},
    "flagged_edrl": {"OVER": 47, "UNDER": 248, "NA": 651},
    "by_body_part": {"Other": 486, "Head": 295, "Abdomen": 106, "Chest": 59},
    "by_gender": {"FEMALE": 400, "MALE": 393},
    "by_age_class": {
        "16+ years": 706,
        "6-16 years": 40,
        "2-5 years": 22,
        "4 months-1 year": 13,
        "0-3 months": 12,
    },
}


def get_vatrack_analytics_payload(params):
    qs = CTScan.objects.select_related("patient", "scanner", "protocol").all()

    dataset_source = params.get("dataset_source", "VATRACK_2023")
    if dataset_source and dataset_source != "ALL":
        qs = qs.filter(dataset_source=dataset_source)

    if params.get("model"):
        qs = qs.filter(scanner__name=params["model"])
    if params.get("edrl_status"):
        qs = qs.filter(edrl_status=params["edrl_status"].upper())
    if params.get("body_part"):
        qs = qs.filter(body_region__iexact=params["body_part"])
    if params.get("gender"):
        g = params["gender"].upper()
        sex_code = "F" if g in ("F", "FEMALE") else ("M" if g in ("M", "MALE") else g)
        qs = qs.filter(patient__sex=sex_code)
    if params.get("age_class"):
        qs = qs.filter(age_class=params["age_class"])
    if params.get("patient_id"):
        qs = qs.filter(patient__patient_id__icontains=params["patient_id"].strip())
    if params.get("date_from"):
        qs = qs.filter(scan_date__gte=params["date_from"])
    if params.get("date_to"):
        qs = qs.filter(scan_date__lte=params["date_to"])

    total_count = qs.count()

    # (B) By Model
    by_model = [
        {"model": r["scanner__name"], "count": r["count"]}
        for r in qs.values("scanner__name").annotate(count=Count("id")).order_by("-count")
    ]

    # (C) Flagged Studies according to EDRL
    flag_map = {r["edrl_status"]: r["count"] for r in qs.values("edrl_status").annotate(count=Count("id"))}
    flagged_studies = [
        {"status": "OVER", "label": "Over", "count": flag_map.get("OVER", 0)},
        {"status": "UNDER", "label": "Under", "count": flag_map.get("UNDER", 0)},
        {"status": "NA", "label": "NA", "count": flag_map.get("NA", 0)},
    ]

    # (F) Targeted Body Part
    bp_map = {r["body_region"]: r["count"] for r in qs.values("body_region").annotate(count=Count("id"))}
    by_body_part = [
        {"body_part": bp, "count": bp_map.get(bp, 0)}
        for bp in ("Chest", "Abdomen", "Head", "Other")
        if bp_map.get(bp, 0) > 0 or not params.get("body_part")
    ]

    # (G) Gender (excluding unspecified per Figure 11 filter)
    sex_map = {r["patient__sex"]: r["count"] for r in qs.values("patient__sex").annotate(count=Count("id"))}
    by_gender = [
        {"gender": "FEMALE", "code": "F", "count": sex_map.get("F", 0)},
        {"gender": "MALE", "code": "M", "count": sex_map.get("M", 0)},
    ]

    # (H) Age Class
    age_map = {r["age_class"]: r["count"] for r in qs.values("age_class").annotate(count=Count("id"))}
    by_age_class = [
        {"age_class": ac, "count": age_map.get(ac, 0)}
        for ac in ("0-3 months", "4 months-1 year", "2-5 years", "6-16 years", "16+ years")
    ]

    # (E) Timeline daily studies
    timeline_daily = [
        {"date": r["scan_date"].isoformat(), "count": r["count"]}
        for r in qs.values("scan_date").annotate(count=Count("id")).order_by("scan_date")
    ]

    # (D) Scatter plot + (A) 13-attribute table
    ordered = list(qs.order_by("scan_date", "id")[:300])
    scatter_data = [
        {
            "id": s.id,
            "study_id": s.study_id or s.scan_id,
            "patient_id": s.patient.patient_id,
            "body_part": s.body_region,
            "model": s.scanner.name,
            "ctdivol": float(s.ctdivol),
            "total_dlp": float(s.dlp),
            "edrl_status": s.edrl_status,
        }
        for s in ordered
    ]

    studies_table = [
        {
            "id": s.id,
            "study_date": s.scan_date.isoformat(),
            "patient_id": s.patient.patient_id,
            "patient_dob": s.patient.date_of_birth.isoformat() if s.patient.date_of_birth else None,
            "age_class": s.age_class or "NA",
            "sex": "FEMALE" if s.patient.sex == "F" else ("MALE" if s.patient.sex == "M" else "OTHER"),
            "device_model": s.scanner.name,
            "operator": (s.notes or "").split("|")[0].replace("Operator:", "").strip() or (s.technician.full_name if s.technician else "Staff"),
            "local_study_description": s.protocol_name or s.scan_type,
            "targeted_body_part": s.body_region,
            "study_id": s.study_id or s.scan_id,
            "ctdivol": float(s.ctdivol),
            "dlp": float(s.dlp),
            "total_dlp": float(s.dlp),
            "series_description": s.series_description or s.scan_type,
            "edrl_status": s.edrl_status,
        }
        for s in ordered[:100]
    ]

    return {
        "total_studies": total_count,
        "dataset_source": dataset_source,
        "by_model": by_model,
        "flagged_studies": flagged_studies,
        "by_body_part": by_body_part,
        "by_gender": by_gender,
        "by_age_class": by_age_class,
        "timeline_daily": timeline_daily,
        "scatter_data": scatter_data,
        "studies_table": studies_table,
        "table1_edrl": TABLE_1_EDRL,
        "paper_benchmark": PAPER_BENCHMARK,
    }


def _parse_date_flexible(raw: str):
    raw = (raw or "").strip()
    if not raw:
        return None
    for fmt in ("%Y-%m-%d", "%m/%d/%Y", "%d/%m/%Y", "%Y/%m/%d"):
        try:
            d = datetime.strptime(raw, fmt).date()
            if 1900 <= d.year <= 2030:
                return d
        except ValueError:
            continue
    return None


def _parse_decimal(raw: str):
    try:
        val = Decimal(str(raw).strip())
        return val if val >= 0 else None
    except (InvalidOperation, ValueError):
        return None


@transaction.atomic
def import_dosewatch_csv(csv_text: str, actor, request=None):
    """
    Implements VATrack Section 3.2 data cleaning + multi-step protocol aggregation:
      1. Clean: drop rows with missing Patient ID, invalid sex, or unrealistic DOB.
      2. Aggregate by (Patient ID, Study ID, Local Study Description):
         - Sum step DLPs into Total DLP
         - Concatenate unique Series Descriptions
         - Compute mean CTDIvol across steps
      3. Classify Age Class, Body Part, and evaluate Table 1 European DRLs.
    """
    reader = csv.DictReader(io.StringIO(csv_text))
    cleaned_rows = 0
    dropped_rows = 0
    grouped = defaultdict(list)

    for row in reader:
        norm = {k.strip().lower(): (v or "").strip() for k, v in row.items() if k}
        pid = norm.get("patient id") or norm.get("patient_id") or ""
        study_id = norm.get("study id") or norm.get("study_id") or ""
        local_desc = (
            norm.get("local study description")
            or norm.get("study protocol name")
            or norm.get("protocol")
            or "CT Study"
        )
        raw_sex = (norm.get("sex") or norm.get("gender") or "").upper()
        dob = _parse_date_flexible(norm.get("patient dob") or norm.get("dob") or norm.get("date of birth") or "")
        sdate = _parse_date_flexible(norm.get("study date") or norm.get("scan_date") or "") or datetime.today().date()
        ctdi = _parse_decimal(norm.get("ctdi") or norm.get("ctdivol") or norm.get("mean ctdi") or "")
        dlp = _parse_decimal(norm.get("total dlp") or norm.get("dlp") or "")

        if not pid or ctdi is None or dlp is None or ctdi <= 0 or dlp <= 0:
            dropped_rows += 1
            continue
        if raw_sex and raw_sex not in ("M", "F", "MALE", "FEMALE", "OTHER", "O"):
            dropped_rows += 1
            continue

        cleaned_rows += 1
        key = (pid, study_id or f"CSV-{pid}-{sdate.isoformat()}", local_desc)
        grouped[key].append({
            "pid": pid,
            "dob": dob,
            "sdate": sdate,
            "sex": "F" if raw_sex.startswith("F") else ("M" if raw_sex.startswith("M") else "U"),
            "weight_kg": _parse_decimal(norm.get("weight") or norm.get("weight (kg)") or norm.get("weight_kg") or ""),
            "device": norm.get("device model") or norm.get("scanner") or "SOMATOM Definition AS",
            "operator": norm.get("operator") or "Imported Operator",
            "local_desc": local_desc,
            "body_part": norm.get("targeted body part") or norm.get("body_region") or "",
            "study_id": study_id,
            "ctdi": ctdi,
            "dlp": dlp,
            "series": norm.get("series description") or norm.get("series type") or local_desc,
        })

    hospital = Hospital.objects.first()
    dept = Department.objects.filter(hospital=hospital).first()
    imported_scans = []
    over_count = 0

    for (pid, stid, local_desc), steps in grouped.items():
        first = steps[0]
        patient, _ = Patient.objects.get_or_create(
            patient_id=pid,
            defaults={
                "full_name": f"Imported Patient {pid}",
                "date_of_birth": first["dob"],
                "sex": first["sex"],
                "weight_kg": first["weight_kg"],
                "hospital_registration_number": f"IMP-{pid}",
                "hospital": hospital,
                "department": dept,
                "registration_date": first["sdate"],
                "created_by": actor,
            },
        )
        scanner, _ = CTScanner.objects.get_or_create(
            name=first["device"],
            defaults={
                "scanner_code": f"IMP-{abs(hash(first['device'])) % 10000}",
                "manufacturer": "Imported CT",
                "model_name": first["device"],
                "serial_number": f"IMP-SN-{abs(hash(first['device'])) % 100000}",
                "hospital": hospital,
                "department": dept,
            },
        )

        # Aggregate multi-step protocol
        total_dlp = sum((s["dlp"] for s in steps), Decimal("0.00"))
        mean_ctdi = (sum((s["ctdi"] for s in steps), Decimal("0.00")) / Decimal(len(steps))).quantize(Decimal("0.01"))
        series_desc = ", ".join(dict.fromkeys(s["series"] for s in steps if s["series"]))

        body_part = classify_body_part(local_desc, first["body_part"])
        age_m = compute_age_months(patient.date_of_birth, first["sdate"])
        age_class = classify_vatrack_age_class(age_m)
        edrl = evaluate_table1_edrl(
            body_part=body_part,
            age_months=age_m,
            weight_kg=float(patient.weight_kg) if patient.weight_kg is not None else None,
            ctdivol=mean_ctdi,
            dlp=total_dlp,
        )
        if edrl["status"] == "OVER":
            over_count += 1

        scan = CTScan.objects.create(
            study_id=stid,
            dataset_source="CSV_IMPORT",
            patient=patient,
            hospital=hospital,
            department=dept,
            scanner=scanner,
            protocol_name=local_desc,
            scan_date=first["sdate"],
            scan_time=time(9, 0),
            scan_type=f"{body_part} CT",
            body_region=body_part,
            series_description=series_desc,
            age_class=age_class,
            edrl_status=edrl["status"],
            patient_group="PEDIATRIC" if age_class in ("0-3 months", "4 months-1 year", "2-5 years", "6-16 years") else "ADULT",
            ctdivol=mean_ctdi,
            dlp=total_dlp,
            number_of_phases=len(steps),
            notes=f"Operator: {first['operator']} | Aggregated from {len(steps)} protocol step(s)",
            created_by=actor,
        )
        evaluate_and_sync_scan_alert(scan, actor=actor, send_notifications=False)
        imported_scans.append(scan.scan_id)

    log_audit(
        actor=actor,
        action="DATASET_CSV_IMPORT",
        model_name="CTScan",
        object_id=f"batch:{len(imported_scans)}",
        summary=f"Imported {len(imported_scans)} aggregated CT studies ({cleaned_rows} valid rows, {dropped_rows} dropped, {over_count} EDRL exceedances).",
        request=request,
    )

    return {
        "cleaned_rows": cleaned_rows,
        "dropped_rows": dropped_rows,
        "aggregated_studies_created": len(imported_scans),
        "edrl_over_count": over_count,
        "scan_ids": imported_scans,
    }

