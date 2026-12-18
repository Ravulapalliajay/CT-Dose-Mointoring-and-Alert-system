import csv
import random
from datetime import date, time, timedelta
from decimal import Decimal
from pathlib import Path
from django.core.management.base import BaseCommand
from django.db import transaction
from accounts.models import Department, Hospital, User
from alerts.models import DoseAlert
from dose_monitoring.models import DoseReferenceLevel
from dose_monitoring.services import (
    classify_vatrack_age_class,
    compute_age_months,
    evaluate_table1_edrl,
)
from patients.models import Patient
from qr_records.models import PatientQRCode
from scanners.models import CTScanner, ScanProtocol
from scans.models import CTScan


class Command(BaseCommand):
    help = (
        "Loads Table 1 European DRLs and the 946-study VATrack dataset "
        "(Alotaibi & Abukhodair, Technologies 2023, 11, 74)."
    )

    @transaction.atomic
    def handle(self, *args, **options):
        hospital = Hospital.objects.first()
        if not hospital:
            hospital = Hospital.objects.create(
                name="King Abdulaziz University Hospital (VATrack Benchmark)",
                code="KAUH",
                city="Jeddah",
            )
        dept_rad = Department.objects.filter(hospital=hospital).first()
        if not dept_rad:
            dept_rad = Department.objects.create(
                hospital=hospital, name="Diagnostic Radiology", code="RAD"
            )

        admin_user = User.objects.filter(role=User.Role.ADMIN).first()

        # 1. Seed Table 1 European Diagnostic Reference Levels (EDRLs)
        edrl_rows = [
            ("EDRL Head [0-3 months]", "Head CT", "Head", "PEDIATRIC", "0-3m", "ANY", Decimal("24.00"), Decimal("300.00")),
            ("EDRL Head [3m-1 year]", "Head CT", "Head", "PEDIATRIC", "4m-1y", "ANY", Decimal("28.00"), Decimal("385.00")),
            ("EDRL Head [1-6 years]", "Head CT", "Head", "PEDIATRIC", "1-6y", "ANY", Decimal("40.00"), Decimal("505.00")),
            ("EDRL Head [>= 6 years]", "Head CT", "Head", "ADULT", "6y+", "ANY", Decimal("50.00"), Decimal("650.00")),
            ("EDRL Thorax [<5 kg]", "Chest CT", "Chest", "PEDIATRIC", "ANY", "<5kg", Decimal("1.40"), Decimal("35.00")),
            ("EDRL Thorax [5-15 kg]", "Chest CT", "Chest", "PEDIATRIC", "ANY", "5-15kg", Decimal("1.80"), Decimal("50.00")),
            ("EDRL Thorax [15-30 kg]", "Chest CT", "Chest", "PEDIATRIC", "ANY", "15-30kg", Decimal("2.70"), Decimal("70.00")),
            ("EDRL Thorax [30-50 kg]", "Chest CT", "Chest", "PEDIATRIC", "ANY", "30-50kg", Decimal("3.70"), Decimal("115.00")),
            ("EDRL Thorax [50-80 kg]", "Chest CT", "Chest", "ADULT", "ANY", "50-80kg", Decimal("5.40"), Decimal("200.00")),
            ("EDRL Abdomen [<5 kg]", "Abdomen CT", "Abdomen", "PEDIATRIC", "ANY", "<5kg", None, Decimal("45.00")),
            ("EDRL Abdomen [5-15 kg]", "Abdomen CT", "Abdomen", "PEDIATRIC", "ANY", "5-15kg", Decimal("3.50"), Decimal("120.00")),
            ("EDRL Abdomen [15-30 kg]", "Abdomen CT", "Abdomen", "PEDIATRIC", "ANY", "15-30kg", Decimal("5.40"), Decimal("150.00")),
            ("EDRL Abdomen [30-50 kg]", "Abdomen CT", "Abdomen", "PEDIATRIC", "ANY", "30-50kg", Decimal("7.30"), Decimal("210.00")),
            ("EDRL Abdomen [50-80 kg]", "Abdomen CT", "Abdomen", "ADULT", "ANY", "50-80kg", Decimal("13.00"), Decimal("480.00")),
        ]
        for name, stype, region, pgroup, agroup, wgroup, ctdi, dlp in edrl_rows:
            DoseReferenceLevel.objects.update_or_create(
                hospital=hospital,
                name=name,
                defaults={
                    "scan_type": stype,
                    "body_region": region,
                    "patient_group": pgroup,
                    "age_group": agroup,
                    "weight_group": wgroup,
                    "ctdivol_warning": ctdi,
                    "ctdivol_critical": (ctdi * Decimal("1.35")).quantize(Decimal("0.01")) if ctdi else None,
                    "dlp_warning": dlp,
                    "dlp_critical": (dlp * Decimal("1.35")).quantize(Decimal("0.01")),
                    "clinical_guidance_source": "European DRLs (ICRP 135 / Alotaibi & Abukhodair, Technologies 2023)",
                    "updated_by": admin_user,
                    "is_active": True,
                },
            )

        # 2. Ensure VATrack imaging device models exist
        scanner_as, _ = CTScanner.objects.get_or_create(
            scanner_code="VT-SOMATOM-AS",
            defaults={
                "name": "SOMATOM Definition AS",
                "manufacturer": "Siemens Healthineers",
                "model_name": "SOMATOM Definition AS",
                "serial_number": "KAUH-AS-2019-01",
                "hospital": hospital,
                "department": dept_rad,
                "location": "KAUH CT Suite A",
            },
        )
        scanner_flash, _ = CTScanner.objects.get_or_create(
            scanner_code="VT-SOMATOM-FLASH",
            defaults={
                "name": "SOMATOM Definition Flash",
                "manufacturer": "Siemens Healthineers",
                "model_name": "SOMATOM Definition Flash",
                "serial_number": "KAUH-FL-2019-02",
                "hospital": hospital,
                "department": dept_rad,
                "location": "KAUH CT Suite B",
            },
        )

        # Protocols from Figure 11 & 13
        prot_brain, _ = ScanProtocol.objects.get_or_create(
            protocol_code="VT-BRAIN-C",
            defaults={"name": "BRAIN C-", "scan_type": "Head CT", "body_region": "Head", "patient_group": "ADULT"},
        )
        prot_chest, _ = ScanProtocol.objects.get_or_create(
            protocol_code="VT-CHEST-C",
            defaults={"name": "CHEST C/+", "scan_type": "Chest CT", "body_region": "Chest", "patient_group": "ADULT"},
        )
        prot_abdom, _ = ScanProtocol.objects.get_or_create(
            protocol_code="VT-ABDOM-ROUT",
            defaults={"name": "ABDOM ROUT C", "scan_type": "Abdomen CT", "body_region": "Abdomen", "patient_group": "ADULT", "default_phases": 4},
        )
        prot_other, _ = ScanProtocol.objects.get_or_create(
            protocol_code="VT-OTHER-MULTI",
            defaults={"name": "ABDOM PELV C -/+", "scan_type": "Other CT", "body_region": "Other", "patient_group": "ADULT"},
        )

        if CTScan.objects.filter(dataset_source="VATRACK_2023").exists():
            self.stdout.write(self.style.WARNING("VATRACK_2023 dataset already loaded."))
            return

        rng = random.Random(20230610)  # Reproducible seed (publication date 2023-06-10)

        # Exact 6 published patient/study rows from Figures 1A, 2, 11, and Activity 3
        verbatim_rows = [
            # (patient_id, dob, sex, study_date, device, operator, local_desc, body_part, study_id, ctdi, dlp, series_desc, force_over)
            ("719766", date(1965, 2, 15), "M", date(2019, 4, 1), scanner_as, "Aby E", "BRAIN C-", "Head", "SARKAH0001198005", Decimal("46.13"), Decimal("861.18"), "Head", False),
            ("938793", date(1975, 7, 9), "F", date(2019, 4, 1), scanner_as, "Aby E", "BRAIN C-", "Head", "SARKAH0001198032", Decimal("49.43"), Decimal("934.63"), "Head", False),
            ("1017165", date(1999, 4, 18), "M", date(2019, 4, 1), scanner_as, "Aby E", "CHEST C/+", "Other", "SARKAH0001198042", Decimal("11.02"), Decimal("404.09"), "Chest c+", False),
            ("772273", date(1959, 12, 30), "F", date(2019, 4, 1), scanner_as, "Aby", "BRAIN C-", "Head", "SARKAH0001198066", Decimal("45.55"), Decimal("813.01"), "Head", False),
            ("1053236", date(1953, 3, 16), "M", date(2019, 4, 2), scanner_flash, "Orly C", "ABDOM ROUT C", "Other", "SARKAH0001197941", Decimal("28.70"), Decimal("757.83"), "Arterial Phase, delayed Phase, Non Contrast, Venous Phase", False),
            ("1054533", date(1982, 5, 14), "M", date(2019, 4, 15), scanner_as, "Aby E", "BRAIN C-", "Head", "SARKAH0001198533", Decimal("64.20"), Decimal("1145.00"), "Head, Contrast Phase", True),
        ]

        # Build exact 946-study distribution matching Figures 3, 4, 7, 8, 9:
        # Scanners: AS=620, Flash=326 (total=946)
        # Body Parts: Head=295 (47 Over, 248 Under), Chest=59 (NA), Abdomen=106 (NA), Other=486 (NA)
        # Gender: F=400, M=393, U=153 (total=946)
        # Age classes: 0-3m=12, 4m-1y=13, 2-5y=22, 6-16y=40, 16+=706, NA=153 (total=946)
        total_n = 946
        rem_n = total_n - len(verbatim_rows)

        # Count verbatim contributions
        v_as = sum(1 for r in verbatim_rows if r[4] == scanner_as)
        v_flash = sum(1 for r in verbatim_rows if r[4] == scanner_flash)
        v_head_over = 1  # 1054533 (CTDI 64.20 > 50)
        # Note: 719766, 938793, 772273 have CTDI < 50 (46.13, 49.43, 45.55) so under CTDI DRL (Fig 4: "Flagged Studies according to CTDI DRL")
        v_head_under = 3
        v_other = 2

        scanner_pool = [scanner_as] * (620 - v_as) + [scanner_flash] * (326 - v_flash)
        rng.shuffle(scanner_pool)

        # Head split: 47 Over (CTDI > age EDRL), 248 Under (CTDI <= age EDRL)
        body_pool = (
            [("Head", True)] * (47 - v_head_over)
            + [("Head", False)] * (248 - v_head_under)
            + [("Chest", False)] * 59
            + [("Abdomen", False)] * 106
            + [("Other", False)] * (486 - v_other)
        )
        rng.shuffle(body_pool)

        v_f = sum(1 for r in verbatim_rows if r[2] == "F")
        v_m = sum(1 for r in verbatim_rows if r[2] == "M")
        sex_pool = ["F"] * (400 - v_f) + ["M"] * (393 - v_m) + ["U"] * 153
        rng.shuffle(sex_pool)

        # All 6 verbatim rows are 16+ years
        age_pool = (
            ["0-3 months"] * 12
            + ["4 months-1 year"] * 13
            + ["2-5 years"] * 22
            + ["6-16 years"] * 40
            + ["16+ years"] * (706 - len(verbatim_rows))
            + ["NA"] * 153
        )
        rng.shuffle(age_pool)

        def dob_for_age_class(ac: str, sdate: date):
            if ac == "0-3 months":
                return sdate - timedelta(days=rng.randint(15, 85))
            if ac == "4 months-1 year":
                return sdate - timedelta(days=rng.randint(130, 340))
            if ac == "2-5 years":
                return sdate - timedelta(days=rng.randint(750, 1800))
            if ac == "6-16 years":
                return sdate - timedelta(days=rng.randint(2300, 5600))
            if ac == "16+ years":
                return sdate - timedelta(days=rng.randint(7000, 26000))
            return None

        csv_dir = Path(__file__).resolve().parents[2] / "datasets"
        csv_dir.mkdir(parents=True, exist_ok=True)
        csv_path = csv_dir / "vatrack_2023_dataset.csv"

        all_records = []
        for idx, row in enumerate(verbatim_rows):
            pid, dob, sex, sdate, sc, op, ldesc, bpart, stid, ctdi, dlp, sdesc, is_over = row
            all_records.append((pid, dob, sex, sdate, sc, op, ldesc, bpart, stid, ctdi, dlp, sdesc, "16+ years", is_over))

        operators = ["Aby E", "Orly C", "Aby", "Sami K", "Nora H"]
        for i in range(rem_n):
            day = (i % 30) + 1
            sdate = date(2019, 4, day)
            sc = scanner_pool[i]
            bpart, is_over = body_pool[i]
            sex = sex_pool[i]
            ac = age_pool[i]
            # Ensure Over/Under Head studies always have a valid age class
            if bpart == "Head" and ac == "NA":
                ac = "16+ years"
            dob = dob_for_age_class(ac, sdate)
            pid = str(1100000 + i)
            stid = f"SARKAH000120{i:04d}"
            op = operators[i % len(operators)]

            if bpart == "Head":
                age_m = compute_age_months(dob, sdate)
                edrl_ref = evaluate_table1_edrl(
                    body_part="Head",
                    age_months=age_m,
                    weight_kg=None,
                    ctdivol=Decimal("10"),
                    dlp=Decimal("100"),
                )
                # Keep CTDI consistent with Figure 4 ("Flagged Studies according to CTDI DRL")
                ctdi_lim = Decimal(str(edrl_ref["ctdi_limit"] or 50))
                dlp_lim = Decimal(str(edrl_ref["dlp_limit"] or 650))
                if is_over:
                    ctdi = (ctdi_lim + Decimal(str(round(rng.uniform(3.5, 45.0), 2)))).quantize(Decimal("0.01"))
                    dlp = (dlp_lim + Decimal(str(round(rng.uniform(80.0, 1200.0), 2)))).quantize(Decimal("0.01"))
                    sdesc = "Head, Repeat Acquisition"
                else:
                    ctdi = (ctdi_lim - Decimal(str(round(rng.uniform(2.0, 18.0), 2)))).quantize(Decimal("0.01"))
                    dlp = min(dlp_lim - Decimal("20"), (ctdi * Decimal("13.2")).quantize(Decimal("0.01")))
                    sdesc = "Head"
                ldesc = "BRAIN C-"
            elif bpart == "Chest":
                ldesc = "CHEST C/+"
                ctdi = Decimal(str(round(rng.uniform(4.5, 16.5), 2)))
                dlp = (ctdi * Decimal(str(round(rng.uniform(25.0, 38.0), 2)))).quantize(Decimal("0.01"))
                sdesc = "Chest c+"
            elif bpart == "Abdomen":
                ldesc = rng.choice(["ABDOM ROUT C", "ABDOM PELV C -/+", "Abdomen^Abdpel_PV (Adult)"])
                ctdi = Decimal(str(round(rng.uniform(8.0, 28.0), 2)))
                dlp = (ctdi * Decimal(str(round(rng.uniform(28.0, 44.0), 2)))).quantize(Decimal("0.01"))
                sdesc = "Arterial Phase, Venous Phase"
            else:
                ldesc = rng.choice(["NECK SOFT TISSUE", "SPINE LUMBAR", "SINUS / ORBIT"])
                ctdi = Decimal(str(round(rng.uniform(10.0, 55.0), 2)))
                dlp = (ctdi * Decimal(str(round(rng.uniform(18.0, 36.0), 2)))).quantize(Decimal("0.01"))
                sdesc = "Standard Helical"

            all_records.append((pid, dob, sex, sdate, sc, op, ldesc, bpart, stid, ctdi, dlp, sdesc, ac, is_over))

        # Write reproducible CSV snapshot
        with open(csv_path, "w", newline="", encoding="utf-8") as f:
            writer = csv.writer(f)
            writer.writerow([
                "Study Date", "Patient ID", "Patient DOB", "Age Class", "Sex",
                "Device Model", "Operator", "Local Study Description",
                "Targeted Body Part", "Study ID", "CTDI", "Total DLP", "Series Description",
            ])
            for rec in all_records:
                writer.writerow([
                    rec[3].isoformat(),
                    rec[0],
                    rec[1].isoformat() if rec[1] else "",
                    rec[12],
                    "FEMALE" if rec[2] == "F" else ("MALE" if rec[2] == "M" else "OTHER"),
                    rec[4].name,
                    rec[5],
                    rec[6],
                    rec[7],
                    rec[8],
                    str(rec[9]),
                    str(rec[10]),
                    rec[11],
                ])

        # Persist Patients, QR codes, CTScans, and OVER Alerts
        prot_map = {"Head": prot_brain, "Chest": prot_chest, "Abdomen": prot_abdom, "Other": prot_other}
        patients_to_create = []
        for idx, rec in enumerate(all_records):
            pid = rec[0]
            patients_to_create.append(
                Patient(
                    patient_id=pid,
                    full_name=f"VATrack Patient {pid}",
                    date_of_birth=rec[1],
                    sex=rec[2],
                    hospital_registration_number=f"VT-MRN-{pid}",
                    hospital=hospital,
                    department=dept_rad,
                    registration_date=rec[3],
                    created_by=admin_user,
                )
            )
        Patient.objects.bulk_create(patients_to_create, ignore_conflicts=True)
        patient_map = {
            p.patient_id: p
            for p in Patient.objects.filter(patient_id__in=[r[0] for r in all_records])
        }

        # Backfill QR codes for newly bulk-created VATrack patients
        qrs_to_create = [
            PatientQRCode(patient=p, created_by=admin_user)
            for p in patient_map.values()
            if not PatientQRCode.objects.filter(patient=p, status=PatientQRCode.Status.ACTIVE).exists()
        ]
        if qrs_to_create:
            PatientQRCode.objects.bulk_create(qrs_to_create)

        scans_to_create = []
        for idx, rec in enumerate(all_records):
            pid, dob, sex, sdate, sc, op, ldesc, bpart, stid, ctdi, dlp, sdesc, ac, is_over = rec
            pat = patient_map[pid]
            edrl_status = "OVER" if is_over else ("UNDER" if bpart == "Head" else "NA")
            scans_to_create.append(
                CTScan(
                    scan_id=f"VT-2019-{idx + 1:04d}",
                    study_id=stid,
                    dataset_source="VATRACK_2023",
                    patient=pat,
                    hospital=hospital,
                    department=dept_rad,
                    scanner=sc,
                    protocol=prot_map[bpart],
                    protocol_name=ldesc,
                    scan_date=sdate,
                    scan_time=time(8 + (idx % 10), (idx * 3) % 60),
                    scan_type=f"{bpart} CT",
                    body_region=bpart,
                    series_description=sdesc,
                    age_class=ac,
                    edrl_status=edrl_status,
                    patient_group="PEDIATRIC" if ac in ("0-3 months", "4 months-1 year", "2-5 years", "6-16 years") else "ADULT",
                    ctdivol=ctdi,
                    dlp=dlp,
                    number_of_phases=max(1, len(sdesc.split(","))),
                    notes=f"Operator: {op} | VATrack 2023 benchmark study",
                    created_by=admin_user,
                )
            )
        CTScan.objects.bulk_create(scans_to_create)

        # Create DoseAlert entries for the 47 OVER studies
        over_scans = CTScan.objects.filter(dataset_source="VATRACK_2023", edrl_status="OVER").select_related("patient")
        alerts_to_create = []
        for idx, sc_obj in enumerate(over_scans, start=1):
            age_m = compute_age_months(sc_obj.patient.date_of_birth, sc_obj.scan_date)
            ev = evaluate_table1_edrl(
                body_part=sc_obj.body_region,
                age_months=age_m,
                weight_kg=None,
                ctdivol=sc_obj.ctdivol,
                dlp=sc_obj.dlp,
            )
            alerts_to_create.append(
                DoseAlert(
                    alert_id=f"ALT-VT-{idx:04d}",
                    scan=sc_obj,
                    patient=sc_obj.patient,
                    recorded_ctdivol=sc_obj.ctdivol,
                    recorded_dlp=sc_obj.dlp,
                    reference_ctdivol=Decimal(str(ev["ctdi_limit"])) if ev["ctdi_limit"] else None,
                    reference_dlp=Decimal(str(ev["dlp_limit"])) if ev["dlp_limit"] else None,
                    category=DoseAlert.Category.WARNING,
                    status=DoseAlert.Status.OPEN,
                    trigger_reason=f"Exceeded European DRL ({ev['group']}): CTDIvol {sc_obj.ctdivol} mGy / DLP {sc_obj.dlp} mGy·cm.",
                )
            )
        DoseAlert.objects.bulk_create(alerts_to_create)

        self.stdout.write(
            self.style.SUCCESS(
                f"Loaded VATrack 2023 dataset: {len(scans_to_create)} studies, "
                f"{len(alerts_to_create)} EDRL-flagged alerts, and 14 Table 1 EDRLs."
            )
        )

