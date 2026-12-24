import os
from datetime import date, time, timedelta
from decimal import Decimal
from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone
from accounts.models import Department, Doctor, Hospital, User
from alerts.models import ClinicalReview, DoseAlert
from alerts.services import evaluate_and_sync_scan_alert
from dose_monitoring.models import DoseRecord, DoseReferenceLevel
from dose_monitoring.services import evaluate_dose_against_drl
from patients.models import MedicalRecord, Patient
from scanners.models import CTScanner, ScanProtocol
from scans.models import CTScan


def ensure_medical_and_dose_backfill():
    """Idempotently backfill Patient address/contacts, MedicalRecord, and DoseRecord rows."""
    demo_clinical = [
        ("Persistent occipital headache following minor fall", "Mild hypertension (controlled)", "None known"),
        ("Persistent cough & dyspnea rule-out PE", "Seasonal asthma", "Penicillin"),
        ("Right lower quadrant abdominal pain", "Appendectomy (2018)", "Latex"),
        ("Pre-operative coronary evaluation", "Hyperlipidemia", "Iodinated contrast (mild rash)"),
        ("Acute focal neurological deficit", "Atrial fibrillation on anticoagulation", "Sulfonamides"),
        ("Staging abdominal contrast follow-up", "Type 2 Diabetes Mellitus", "None known"),
    ]
    for idx, pat in enumerate(Patient.objects.all().order_by("id")):
        changed = []
        if not pat.contact_phone:
            pat.contact_phone = f"+1 (555) 310-{1000 + idx:04d}"
            changed.append("contact_phone")
        if not pat.contact_email:
            slug = pat.full_name.lower().replace(" ", ".").replace("'", "")
            pat.contact_email = f"{slug}@example.org"
            changed.append("contact_email")
        if not pat.address:
            pat.address = f"{100 + idx * 7} Oakwood Avenue, Metro City, CA"
            changed.append("address")
        if changed:
            pat.save(update_fields=changed)

        ind, hist, allg = demo_clinical[idx % len(demo_clinical)]
        mr, created = MedicalRecord.objects.get_or_create(
            patient=pat,
            defaults={
                "medical_record_number": pat.hospital_registration_number,
                "clinical_indication": ind,
                "previous_medical_history": hist,
                "allergies": allg,
            },
        )
        if not created and not mr.clinical_indication:
            mr.clinical_indication = ind
            mr.previous_medical_history = hist
            mr.allergies = allg
            mr.save(update_fields=["clinical_indication", "previous_medical_history", "allergies", "updated_at"])

    # Sync normalized DoseRecord rows & radiologist names
    for scan in CTScan.objects.select_related("patient", "scanner", "protocol", "referring_doctor").all():
        if not scan.radiologist_name and scan.referring_doctor:
            scan.radiologist_name = scan.referring_doctor.full_name
            scan.save(update_fields=["radiologist_name"])
        if not DoseRecord.objects.filter(scan=scan).exists():
            ev = evaluate_dose_against_drl(
                ctdivol=scan.ctdivol,
                dlp=scan.dlp,
                hospital_id=scan.hospital_id,
                protocol=scan.protocol,
                scanner=scan.scanner,
                scan_type=scan.scan_type,
                body_region=scan.body_region,
                patient_group=scan.patient_group,
                age_group=getattr(scan, "age_class", "") or "ANY",
            )
            DoseRecord.objects.create(
                patient=scan.patient,
                scan=scan,
                ctdivol=scan.ctdivol,
                dlp=scan.dlp,
                scan_type=scan.scan_type,
                body_region=scan.body_region,
                scanner_model=scan.scanner.model_name or scan.scanner.name,
                scan_date=scan.scan_date,
                scan_time=scan.scan_time,
                dose_status=ev["category"],
                ctdivol_reference=ev["reference_ctdivol"],
                dlp_reference=ev["reference_dlp"],
            )


class Command(BaseCommand):
    help = "Seeds realistic fictional demonstration data for CT Dose Monitoring & Alert System."

    @transaction.atomic
    def handle(self, *args, **options):
        if Patient.objects.exists():
            ensure_medical_and_dose_backfill()
            self.stdout.write(self.style.WARNING("Demo data already exists. Skipping duplicate seed (backfill verified)."))
            return

        hospital, _ = Hospital.objects.get_or_create(
            code="CGMC",
            defaults={
                "name": "City General Medical Center",
                "address": "450 Medical Center Parkway",
                "city": "Metro City",
                "state": "CA",
                "phone": "+1 (555) 234-8900",
                "email": "radiology-safety@citygeneral.org",
            },
        )

        dept_rad, _ = Department.objects.get_or_create(
            hospital=hospital,
            code="RAD",
            defaults={"name": "Diagnostic Radiology", "floor_or_wing": "Building A, Floor 2"},
        )
        dept_er, _ = Department.objects.get_or_create(
            hospital=hospital,
            code="ERCT",
            defaults={"name": "Emergency & Trauma CT", "floor_or_wing": "Emergency Wing, Ground Floor"},
        )
        dept_neuro, _ = Department.objects.get_or_create(
            hospital=hospital,
            code="NEURO",
            defaults={"name": "Neuro & Cardiac Imaging", "floor_or_wing": "Tower B, Floor 3"},
        )

        # Development-only Admin account
        admin_email = os.getenv("DEV_ADMIN_EMAIL", "admin@citygeneral.org")
        admin_password = os.getenv("DEV_ADMIN_PASSWORD", "Admin@CTDose2026!")
        admin_user = User.objects.create_superuser(
            email=admin_email,
            password=admin_password,
            first_name="Elena",
            last_name="Vance",
            hospital=hospital,
            department=dept_rad,
            employee_id="EMP-ADM-001",
            phone="+1 (555) 234-8901",
        )

        # 3 Doctors
        doctor_specs = [
            ("dr.marcus@citygeneral.org", "Marcus", "Sterling", dept_neuro, "DOC-001", "Neuroradiology", "MD-RAD-8812"),
            ("dr.priya@citygeneral.org", "Priya", "Nair", dept_rad, "DOC-002", "Body & Thoracic Imaging", "MD-RAD-8845"),
            ("dr.daniel@citygeneral.org", "Daniel", "Okafor", dept_er, "DOC-003", "Emergency Radiology", "MD-RAD-8891"),
        ]
        doctors = []
        for email, fn, ln, dept, code, spec, lic in doctor_specs:
            u = User.objects.create_user(
                email=email,
                password="Doctor@CT2026!",
                first_name=fn,
                last_name=ln,
                role=User.Role.DOCTOR,
                hospital=hospital,
                department=dept,
                employee_id=code,
            )
            d = Doctor.objects.create(
                user=u,
                hospital=hospital,
                department=dept,
                doctor_code=code,
                full_name=f"Dr. {fn} {ln}",
                specialization=spec,
                license_number=lic,
                email=email,
            )
            doctors.append(d)

        # 5 Radiology Technicians
        tech_specs = [
            ("tech.alex@citygeneral.org", "Alex", "Rivera", dept_rad, "TECH-001"),
            ("tech.maya@citygeneral.org", "Maya", "Chen", dept_rad, "TECH-002"),
            ("tech.liam@citygeneral.org", "Liam", "Patel", dept_er, "TECH-003"),
            ("tech.sofia@citygeneral.org", "Sofia", "Gomez", dept_neuro, "TECH-004"),
            ("tech.noah@citygeneral.org", "Noah", "Kim", dept_er, "TECH-005"),
        ]
        technicians = []
        for email, fn, ln, dept, code in tech_specs:
            t = User.objects.create_user(
                email=email,
                password="Tech@CT2026!",
                first_name=fn,
                last_name=ln,
                role=User.Role.TECHNICIAN,
                hospital=hospital,
                department=dept,
                employee_id=code,
            )
            technicians.append(t)

        # 1 Viewer account
        User.objects.create_user(
            email="viewer@citygeneral.org",
            password="Viewer@CT2026!",
            first_name="Jordan",
            last_name="Hayes",
            role=User.Role.VIEWER,
            hospital=hospital,
            department=dept_rad,
            employee_id="VIEW-001",
        )

        # 3 CT Scanners
        scanners = [
            CTScanner.objects.create(
                scanner_code="CT-01",
                name="SOMATOM Force Dual-Source",
                manufacturer="Siemens Healthineers",
                model_name="SOMATOM Force",
                serial_number="SH-SF-2023-019",
                hospital=hospital,
                department=dept_neuro,
                location="Neuro Suite 1",
                installation_date=date(2023, 3, 15),
            ),
            CTScanner.objects.create(
                scanner_code="CT-02",
                name="Revolution CT Apex",
                manufacturer="GE HealthCare",
                model_name="Revolution Apex",
                serial_number="GE-RA-2024-042",
                hospital=hospital,
                department=dept_rad,
                location="Radiology Bay 2",
                installation_date=date(2024, 1, 10),
            ),
            CTScanner.objects.create(
                scanner_code="CT-03",
                name="Incisive CT Emergency",
                manufacturer="Philips Healthcare",
                model_name="Incisive CT",
                serial_number="PH-IC-2022-108",
                hospital=hospital,
                department=dept_er,
                location="ER Trauma Bay 1",
                installation_date=date(2022, 9, 20),
            ),
        ]

        # Scan Protocols & Percentage-Based Illustrative DRLs (Head, Chest, Abdomen, Pelvis, Cardiac, Spine)
        protocol_defs = [
            ("PROT-HEAD-AD", "Routine Adult Head CT (Non-Contrast)", "Head CT", "Head", "ADULT", "16y+", 1, Decimal("60.00"), Decimal("1000.00"), None),
            ("PROT-CHEST-AD", "Adult Chest CT Standard", "Chest CT", "Chest", "ADULT", "16y+", 1, Decimal("10.00"), Decimal("400.00"), None),
            ("PROT-ABDOMEN-AD", "Adult Abdomen CT Contrast", "Abdomen CT", "Abdomen", "ADULT", "16y+", 1, Decimal("14.00"), Decimal("600.00"), None),
            ("PROT-PELVIS-AD", "Adult Pelvis CT Standard", "Pelvis CT", "Pelvis", "ADULT", "16y+", 1, Decimal("15.00"), Decimal("550.00"), None),
            ("PROT-ABDPEL-AD", "Adult Abdomen-Pelvis Contrast CT", "Abdomen-Pelvis CT", "Abdomen/Pelvis", "ADULT", "16y+", 2, Decimal("15.00"), Decimal("750.00"), None),
            ("PROT-CARD-AD", "Cardiac CT Angiography", "Cardiac CT", "Cardiac", "ADULT", "16y+", 1, Decimal("25.00"), Decimal("500.00"), scanners[0]),
            ("PROT-SPINE-AD", "Adult Lumbar Spine CT", "Spine CT", "Spine", "ADULT", "16y+", 1, Decimal("22.00"), Decimal("650.00"), None),
            ("PROT-HEAD-PED", "Pediatric Head CT Low-Dose", "Head CT", "Head", "PEDIATRIC", "6-16y", 1, Decimal("35.00"), Decimal("550.00"), None),
        ]
        protocols = {}
        for code, pname, stype, region, pgroup, agroup, phases, c_ref, d_ref, sc_override in protocol_defs:
            p = ScanProtocol.objects.create(
                protocol_code=code,
                name=pname,
                scan_type=stype,
                body_region=region,
                patient_group=pgroup,
                scanner=sc_override,
                default_phases=phases,
                clinical_notes=f"Standard hospital guidance for {pname}.",
            )
            protocols[code] = p
            DoseReferenceLevel.objects.create(
                hospital=hospital,
                name=f"DRL - {pname}",
                scan_type=stype,
                body_region=region,
                patient_group=pgroup,
                age_group=agroup,
                protocol=p,
                scanner=sc_override,
                ctdivol_reference=c_ref,
                dlp_reference=d_ref,
                warning_percentage=Decimal("100.00"),
                critical_percentage=Decimal("150.00"),
                use_percentage_thresholds=True,
                clinical_guidance_source="Illustrative Demo Reference Levels (100% Warning / 150% Critical)",
                updated_by=admin_user,
            )

        # 20 Fictional Sample Patients (CT001 .. CT020)
        patient_names = [
            ("Arthur Pendelton", date(1968, 4, 12), "M"),
            ("Beatrice Holloway", date(1975, 9, 23), "F"),
            ("Carlos Mendoza", date(1982, 1, 17), "M"),
            ("Diana Takahashi", date(1990, 6, 30), "F"),
            ("Edward Lindqvist", date(1959, 11, 5), "M"),
            ("Fatima Al-Mansoor", date(1986, 3, 14), "F"),
            ("George Kowalski", date(1971, 8, 28), "M"),
            ("Hannah Gallagher", date(1994, 12, 9), "F"),
            ("Ibrahim Hassan", date(1964, 5, 21), "M"),
            ("Julia Rossi", date(1979, 2, 19), "F"),
            ("Kevin O'Connor", date(1988, 7, 11), "M"),
            ("Laura Beaumont", date(1955, 10, 3), "F"),
            ("Mateo Silva", date(2016, 4, 25), "M"),
            ("Nadia Petrov", date(1984, 8, 16), "F"),
            ("Oscar Johansson", date(1973, 1, 29), "M"),
            ("Paula Benitez", date(1991, 9, 7), "F"),
            ("Quentin Mercer", date(1966, 6, 18), "M"),
            ("Rachel Goldstein", date(1980, 11, 24), "F"),
            ("Samuel Boateng", date(1977, 3, 8), "M"),
            ("Teresa Morales", date(1962, 12, 15), "F"),
        ]
        depts = [dept_neuro, dept_rad, dept_er]
        patients = []
        today = date.today()
        for idx, (full_name, dob, sex) in enumerate(patient_names, start=1):
            pid = f"CT{idx:03d}"
            p = Patient.objects.create(
                patient_id=pid,
                full_name=full_name,
                date_of_birth=dob,
                sex=sex,
                hospital_registration_number=f"MRN-2026-{1000 + idx}",
                hospital=hospital,
                department=depts[(idx - 1) % len(depts)],
                referring_doctor=doctors[(idx - 1) % len(doctors)],
                registration_date=today - timedelta(days=90 - idx * 2),
                created_by=admin_user,
            )
            patients.append(p)

        # Multiple CT scan records across recent months (Normal, Warning, Critical)
        scan_specs = [
            # Demonstration example for CT001 (Head CT exceeding 60 mGy / 1000 mGy·cm)
            (0, "PROT-HEAD-AD", 0, 0, Decimal("65.00"), Decimal("1050.00"), 1, 0, "WARNING", "Headache & trauma rule-out; slightly elevated head CTDIvol/DLP."),
            (0, "PROT-CHEST-AD", 1, 1, Decimal("8.00"), Decimal("300.00"), 1, 35, "NORMAL", "Follow-up chest evaluation (80% CTDIvol / 75% DLP)."),
            (1, "PROT-CHEST-AD", 1, 0, Decimal("12.00"), Decimal("360.00"), 1, 2, "WARNING", "Chest CT with elevated CTDIvol (120%) and normal DLP (90%)."),
            (2, "PROT-ABDPEL-AD", 2, 2, Decimal("18.50"), Decimal("890.00"), 2, 4, "WARNING", "Dual-phase trauma protocol."),
            (3, "PROT-CARD-AD", 0, 3, Decimal("21.00"), Decimal("430.00"), 1, 6, "NORMAL", "Coronary calcium & angiography."),
            (4, "PROT-HEAD-AD", 2, 4, Decimal("92.00"), Decimal("1520.00"), 1, 8, "CRITICAL", "Repeat positioning in acute stroke workup (>150% DRL)."),
            (5, "PROT-ABDOMEN-AD", 1, 1, Decimal("13.20"), Decimal("540.00"), 1, 11, "NORMAL", "Abdominal pain assessment."),
            (6, "PROT-SPINE-AD", 1, 0, Decimal("24.80"), Decimal("720.00"), 1, 14, "WARNING", "Lumbar spine degenerative evaluation."),
            (7, "PROT-CHEST-AD", 2, 2, Decimal("9.50"), Decimal("500.00"), 1, 18, "WARNING", "PE protocol chest scan (normal CTDIvol, 125% DLP)."),
            (8, "PROT-PELVIS-AD", 0, 3, Decimal("14.00"), Decimal("510.00"), 1, 21, "NORMAL", "Baseline pelvis CT."),
            (9, "PROT-ABDPEL-AD", 1, 1, Decimal("25.40"), Decimal("1180.00"), 2, 24, "CRITICAL", "High-BMI multiphase abdominal protocol."),
            (10, "PROT-SPINE-AD", 2, 4, Decimal("19.50"), Decimal("590.00"), 1, 28, "NORMAL", "Post-trauma spine clearing."),
            (11, "PROT-HEAD-AD", 0, 3, Decimal("63.50"), Decimal("1085.00"), 1, 32, "WARNING", "Mildly elevated dose in agitated patient."),
            (12, "PROT-HEAD-PED", 0, 3, Decimal("28.00"), Decimal("430.00"), 1, 36, "NORMAL", "Pediatric low-dose head CT."),
            (13, "PROT-CHEST-AD", 1, 1, Decimal("16.00"), Decimal("700.00"), 1, 40, "CRITICAL", "Chest CT exceeding 150% DRL (160% CTDIvol / 175% DLP)."),
            (14, "PROT-CARD-AD", 0, 0, Decimal("22.40"), Decimal("470.00"), 1, 45, "NORMAL", "Pre-op cardiac CT."),
            (15, "PROT-ABDOMEN-AD", 2, 2, Decimal("17.20"), Decimal("740.00"), 1, 50, "WARNING", "Single-phase contrast abdomen CT (>120% DRL)."),
            (16, "PROT-HEAD-AD", 2, 4, Decimal("58.20"), Decimal("980.00"), 1, 56, "NORMAL", "ER head trauma screening."),
            (17, "PROT-PELVIS-AD", 1, 1, Decimal("23.50"), Decimal("860.00"), 1, 62, "CRITICAL", "Pelvic trauma protocol exceeding 150% DRL."),
            (18, "PROT-SPINE-AD", 1, 0, Decimal("20.00"), Decimal("610.00"), 1, 68, "NORMAL", "Routine lumbar evaluation."),
            (19, "PROT-ABDPEL-AD", 2, 2, Decimal("16.80"), Decimal("810.00"), 2, 74, "WARNING", "Multiphase renal stone/contrast scan."),
            (2, "PROT-CHEST-AD", 1, 1, Decimal("9.80"), Decimal("370.00"), 1, 82, "NORMAL", "Prior chest CT baseline."),
            (4, "PROT-CHEST-AD", 1, 0, Decimal("9.60"), Decimal("385.00"), 1, 95, "NORMAL", "Pre-surgical chest CT."),
            (6, "PROT-HEAD-AD", 0, 3, Decimal("55.00"), Decimal("945.00"), 1, 110, "NORMAL", "Prior neuro CT."),
        ]

        created_alerts = []
        for idx, (p_idx, prot_code, sc_idx, tech_idx, ctdi, dlp, phases, days_ago, _, note) in enumerate(scan_specs):
            pat = patients[p_idx]
            prot = protocols[prot_code]
            sc = scanners[sc_idx]
            tech = technicians[tech_idx]
            scan = CTScan.objects.create(
                patient=pat,
                hospital=hospital,
                department=sc.department or pat.department,
                scanner=sc,
                protocol=prot,
                protocol_name=prot.name,
                scan_date=today - timedelta(days=days_ago),
                scan_time=time(9 + (idx % 9), (idx * 7) % 60),
                scan_type=prot.scan_type,
                body_region=prot.body_region,
                patient_group=prot.patient_group,
                age_class="6-16 years" if prot.patient_group == "PEDIATRIC" else "16+ years",
                ctdivol=ctdi,
                dlp=dlp,
                number_of_phases=phases,
                referring_doctor=pat.referring_doctor,
                technician=tech,
                notes=note,
                created_by=tech,
            )
            alert, _ = evaluate_and_sync_scan_alert(scan, actor=tech, send_notifications=False)
            if alert:
                created_alerts.append(alert)

        # Populate realistic varied alert statuses (Acknowledged, Under Review, Closed)
        # Keep the first alert (CT001 Head CT) OPEN so it immediately appears as active on the dashboard!
        if len(created_alerts) >= 5:
            a_ack = created_alerts[1]
            a_ack.status = DoseAlert.Status.ACKNOWLEDGED
            a_ack.acknowledged_by = doctors[2].user
            a_ack.acknowledged_at = timezone.now() - timedelta(days=2)
            a_ack.save()

            a_rev = created_alerts[2]
            a_rev.status = DoseAlert.Status.UNDER_REVIEW
            a_rev.acknowledged_by = doctors[0].user
            a_rev.acknowledged_at = timezone.now() - timedelta(days=5)
            a_rev.reviewed_by = doctors[0].user
            a_rev.reviewed_at = timezone.now() - timedelta(days=4)
            a_rev.save()
            ClinicalReview.objects.create(
                alert=a_rev,
                scan=a_rev.scan,
                reviewer=doctors[0].user,
                review_status=ClinicalReview.ReviewStatus.JUSTIFIED_CLINICAL,
                comments="Dual-phase abdominal protocol clinically justified; currently under follow-up review.",
            )

            a_reviewed = created_alerts[3]
            a_reviewed.status = DoseAlert.Status.REVIEWED
            a_reviewed.acknowledged_by = doctors[0].user
            a_reviewed.acknowledged_at = timezone.now() - timedelta(days=7)
            a_reviewed.reviewed_by = doctors[0].user
            a_reviewed.reviewed_at = timezone.now() - timedelta(days=6)
            a_reviewed.save()
            ClinicalReview.objects.create(
                alert=a_reviewed,
                scan=a_reviewed.scan,
                reviewer=doctors[0].user,
                review_status=ClinicalReview.ReviewStatus.PROTOCOL_ADJUSTMENT,
                comments="Acute stroke protocol required repeat acquisition (>150% DRL). Reviewed with CT team.",
            )

            a_closed = created_alerts[4]
            a_closed.status = DoseAlert.Status.CLOSED
            a_closed.acknowledged_by = doctors[1].user
            a_closed.acknowledged_at = timezone.now() - timedelta(days=10)
            a_closed.closed_by = doctors[1].user
            a_closed.closed_at = timezone.now() - timedelta(days=9)
            a_closed.closure_reason = "Verified patient habitus and multiphase clinical indication; protocol parameters within institutional tolerance."
            a_closed.save()
            ClinicalReview.objects.create(
                alert=a_closed,
                scan=a_closed.scan,
                reviewer=doctors[1].user,
                review_status=ClinicalReview.ReviewStatus.CLOSED,
                comments="Reviewed with lead CT technologist and medical physicist. Closed.",
            )

        ensure_medical_and_dose_backfill()
        self.stdout.write(
            self.style.SUCCESS(
                f"Seeded {Patient.objects.count()} patients, {CTScanner.objects.count()} scanners, "
                f"{CTScan.objects.count()} CT scans, and {DoseAlert.objects.count()} alerts."
            )
        )

