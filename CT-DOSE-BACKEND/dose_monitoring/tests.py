from datetime import date
from decimal import Decimal
from django.core.cache import cache
from django.test import override_settings
from rest_framework import status
from rest_framework.test import APITestCase
from accounts.models import Department, Doctor, Hospital, User
from alerts.models import DoseAlert
from audit.models import AuditLog
from dose_monitoring.models import DoseReferenceLevel
from dose_monitoring.services import (
    classify_vatrack_age_class,
    evaluate_table1_edrl,
)
from patients.models import Patient
from scanners.models import CTScanner, ScanProtocol


class VATrackDatasetAndEDRLTests(APITestCase):
    def setUp(self):
        cache.clear()
        self.hospital = Hospital.objects.create(name="KAUH Test", code="KAUHT")
        self.dept = Department.objects.create(hospital=self.hospital, name="Radiology", code="RAD")
        self.tech = User.objects.create_user(
            email="tech@vatrack.org",
            password="StrongPassword123!",
            first_name="Aby",
            last_name="Tech",
            role=User.Role.TECHNICIAN,
            hospital=self.hospital,
            department=self.dept,
        )
        res = self.client.post(
            "/api/auth/login/",
            {"email": "tech@vatrack.org", "password": "StrongPassword123!"},
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {res.data['access']}")

    def test_table1_edrl_age_and_weight_classification(self):
        # Figure 12 age classes
        self.assertEqual(classify_vatrack_age_class(2.0), "0-3 months")
        self.assertEqual(classify_vatrack_age_class(8.0), "4 months-1 year")
        self.assertEqual(classify_vatrack_age_class(36.0), "2-5 years")
        self.assertEqual(classify_vatrack_age_class(120.0), "6-16 years")
        self.assertEqual(classify_vatrack_age_class(300.0), "16+ years")

        # Table 1 Head >= 6 years (50 mGy / 650 mGy·cm)
        under = evaluate_table1_edrl(
            body_part="Head",
            age_months=480.0,
            weight_kg=None,
            ctdivol=Decimal("46.13"),
            dlp=Decimal("620.00"),
        )
        self.assertEqual(under["status"], "UNDER")

        over = evaluate_table1_edrl(
            body_part="Head",
            age_months=480.0,
            weight_kg=None,
            ctdivol=Decimal("64.20"),
            dlp=Decimal("1145.00"),
        )
        self.assertEqual(over["status"], "OVER")

        # Chest missing weight -> NA (as reported in Section 3.2)
        na_chest = evaluate_table1_edrl(
            body_part="Chest",
            age_months=300.0,
            weight_kg=None,
            ctdivol=Decimal("11.02"),
            dlp=Decimal("404.09"),
        )
        self.assertEqual(na_chest["status"], "NA")

        # Abdomen 50-80 kg (13 mGy / 480 mGy·cm)
        over_abd = evaluate_table1_edrl(
            body_part="Abdomen",
            age_months=300.0,
            weight_kg=65.0,
            ctdivol=Decimal("16.00"),
            dlp=Decimal("520.00"),
        )
        self.assertEqual(over_abd["status"], "OVER")

    def test_csv_import_aggregates_multistep_protocols_and_feeds_analytics(self):
        csv_payload = "\n".join([
            "Study Date,Patient ID,Patient DOB,Sex,Device Model,Operator,Local Study Description,Targeted Body Part,Study ID,CTDI,Total DLP,Series Description",
            "2019-04-02,1053236,1953-03-16,MALE,SOMATOM Definition Flash,Orly C,ABDOM ROUT C,Other,SARKAH0001197941,28.70,250.00,Arterial Phase",
            "2019-04-02,1053236,1953-03-16,MALE,SOMATOM Definition Flash,Orly C,ABDOM ROUT C,Other,SARKAH0001197941,28.70,507.83,Venous Phase",
            "2019-04-15,1054533,1982-05-14,MALE,SOMATOM Definition AS,Aby E,BRAIN C-,Head,SARKAH0001198533,64.20,1145.00,Head",
            "2019-04-15,,1982-05-14,MALE,SOMATOM Definition AS,Aby E,BRAIN C-,Head,MISSING_PID,20.00,300.00,Head",
        ])

        imp = self.client.post("/api/dose/dataset/import/", {"csv_text": csv_payload}, format="json")
        self.assertEqual(imp.status_code, status.HTTP_201_CREATED)
        self.assertEqual(imp.data["cleaned_rows"], 3)
        self.assertEqual(imp.data["dropped_rows"], 1)
        self.assertEqual(imp.data["aggregated_studies_created"], 2)
        self.assertEqual(imp.data["edrl_over_count"], 1)

        analytics = self.client.get("/api/dose/vatrack-analytics/", {"dataset_source": "CSV_IMPORT"})
        self.assertEqual(analytics.status_code, status.HTTP_200_OK)
        self.assertEqual(analytics.data["total_studies"], 2)
        rows = analytics.data["studies_table"]
        abdom = [r for r in rows if r["patient_id"] == "1053236"][0]
        self.assertEqual(abdom["total_dlp"], 757.83)
        self.assertIn("Arterial Phase", abdom["series_description"])
        self.assertIn("Venous Phase", abdom["series_description"])

        # Cross-filter by edrl_status=OVER
        over_only = self.client.get(
            "/api/dose/vatrack-analytics/",
            {"dataset_source": "CSV_IMPORT", "edrl_status": "OVER"},
        )
        self.assertEqual(over_only.data["total_studies"], 1)
        self.assertEqual(over_only.data["studies_table"][0]["patient_id"], "1054533")


@override_settings(
    REST_FRAMEWORK={
        "DEFAULT_AUTHENTICATION_CLASSES": (
            "rest_framework_simplejwt.authentication.JWTAuthentication",
        ),
        "DEFAULT_PERMISSION_CLASSES": (
            "rest_framework.permissions.IsAuthenticated",
        ),
        "DEFAULT_THROTTLE_CLASSES": [],
        "DEFAULT_THROTTLE_RATES": {"login": "1000/minute", "qr_verify": "1000/minute"},
        "DEFAULT_PAGINATION_CLASS": "config.pagination.StandardResultsSetPagination",
        "PAGE_SIZE": 20,
    }
)
class DoseRangeClassificationTests(APITestCase):
    def setUp(self):
        cache.clear()
        self.hospital = Hospital.objects.create(name="Metro Dose Hospital", code="MDH")
        self.dept = Department.objects.create(hospital=self.hospital, name="Radiology", code="RAD")
        self.admin = User.objects.create_superuser(
            email="admin@dose.org",
            password="StrongPassword123!",
            first_name="Admin",
            last_name="Dose",
            hospital=self.hospital,
            department=self.dept,
        )
        self.tech = User.objects.create_user(
            email="tech@dose.org",
            password="StrongPassword123!",
            first_name="Tech",
            last_name="Dose",
            role=User.Role.TECHNICIAN,
            hospital=self.hospital,
            department=self.dept,
        )
        self.doc_user = User.objects.create_user(
            email="doc@dose.org",
            password="StrongPassword123!",
            first_name="Doc",
            last_name="Dose",
            role=User.Role.DOCTOR,
            hospital=self.hospital,
            department=self.dept,
        )
        self.doctor = Doctor.objects.create(
            user=self.doc_user,
            hospital=self.hospital,
            department=self.dept,
            doctor_code="DOC-DRL",
            full_name="Dr. Dose",
            email="doc@dose.org",
        )
        self.viewer = User.objects.create_user(
            email="viewer@dose.org",
            password="StrongPassword123!",
            first_name="Viewer",
            last_name="Dose",
            role=User.Role.VIEWER,
            hospital=self.hospital,
            department=self.dept,
        )
        self.scanner = CTScanner.objects.create(
            scanner_code="CT-D1",
            name="Revolution CT Apex",
            manufacturer="GE HealthCare",
            model_name="Revolution Apex",
            serial_number="SN-D1",
            hospital=self.hospital,
            department=self.dept,
        )
        self.chest_prot = ScanProtocol.objects.create(
            protocol_code="P-CHEST",
            name="Adult Chest Standard",
            scan_type="Chest CT",
            body_region="Chest",
            patient_group="ADULT",
        )
        self.head_prot = ScanProtocol.objects.create(
            protocol_code="P-HEAD",
            name="Adult Head Standard",
            scan_type="Head CT",
            body_region="Head",
            patient_group="ADULT",
        )
        self.ped_head_prot = ScanProtocol.objects.create(
            protocol_code="P-HEAD-PED",
            name="Pediatric Head Standard",
            scan_type="Head CT",
            body_region="Head",
            patient_group="PEDIATRIC",
        )
        # Illustrative Chest CT reference: CTDIvol 10 mGy, DLP 400 mGy*cm (100% warn, 150% crit)
        self.chest_drl = DoseReferenceLevel.objects.create(
            hospital=self.hospital,
            name="Chest CT Illustrative DRL",
            scan_type="Chest CT",
            body_region="Chest",
            patient_group="ADULT",
            age_group="16y+",
            protocol=self.chest_prot,
            ctdivol_reference=Decimal("10.00"),
            dlp_reference=Decimal("400.00"),
            warning_percentage=Decimal("100.00"),
            critical_percentage=Decimal("150.00"),
            use_percentage_thresholds=True,
            updated_by=self.admin,
        )
        # Different scan type with different DRL (Head CT 60 mGy / 1000 mGy*cm)
        self.head_drl = DoseReferenceLevel.objects.create(
            hospital=self.hospital,
            name="Head CT Illustrative DRL",
            scan_type="Head CT",
            body_region="Head",
            patient_group="ADULT",
            age_group="16y+",
            protocol=self.head_prot,
            ctdivol_reference=Decimal("60.00"),
            dlp_reference=Decimal("1000.00"),
            warning_percentage=Decimal("100.00"),
            critical_percentage=Decimal("150.00"),
            use_percentage_thresholds=True,
            updated_by=self.admin,
        )
        # Pediatric age-group specific DRL
        self.ped_head_drl = DoseReferenceLevel.objects.create(
            hospital=self.hospital,
            name="Pediatric Head CT DRL (6-16y)",
            scan_type="Head CT",
            body_region="Head",
            patient_group="PEDIATRIC",
            age_group="6-16y",
            protocol=self.ped_head_prot,
            ctdivol_reference=Decimal("35.00"),
            dlp_reference=Decimal("550.00"),
            warning_percentage=Decimal("100.00"),
            critical_percentage=Decimal("150.00"),
            use_percentage_thresholds=True,
            updated_by=self.admin,
        )
        self.patient = Patient.objects.create(
            patient_id="CT-TST-001",
            full_name="Sam Example",
            date_of_birth=date(1985, 4, 15),
            sex="M",
            hospital_registration_number="MRN-DRL-1",
            hospital=self.hospital,
            department=self.dept,
            referring_doctor=self.doctor,
        )
        self.ped_patient = Patient.objects.create(
            patient_id="CT-TST-002",
            full_name="Maya Child",
            date_of_birth=date(2015, 6, 1),
            sex="F",
            hospital_registration_number="MRN-DRL-2",
            hospital=self.hospital,
            department=self.dept,
            referring_doctor=self.doctor,
        )

    def _login(self, email):
        res = self.client.post(
            "/api/auth/login/",
            {"email": email, "password": "StrongPassword123!"},
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {res.data['access']}")

    def _post_scan(self, *, patient=None, protocol=None, scan_type="Chest CT", body_region="Chest", patient_group="ADULT", ctdivol="8.00", dlp="300.00", scan_time="10:00:00"):
        return self.client.post(
            "/api/scans/",
            {
                "patient": (patient or self.patient).id,
                "scanner": self.scanner.id,
                "protocol": protocol.id if protocol else None,
                "scan_date": "2026-12-15",
                "scan_time": scan_time,
                "scan_type": scan_type,
                "body_region": body_region,
                "patient_group": patient_group,
                "ctdivol": ctdivol,
                "dlp": dlp,
                "number_of_phases": 1,
            },
            format="json",
        )

    def test_percentage_classification_cases_1_to_7(self):
        self._login("tech@dose.org")

        # 1. Dose within reference level (<= 100%) -> NORMAL (no alert)
        s_norm = self._post_scan(protocol=self.chest_prot, ctdivol="8.00", dlp="300.00", scan_time="09:00:00")
        self.assertEqual(s_norm.status_code, status.HTTP_201_CREATED)
        self.assertEqual(s_norm.data["ctdivol_status"], "NORMAL")
        self.assertEqual(s_norm.data["dlp_status"], "NORMAL")
        self.assertEqual(s_norm.data["dose_classification"], "NORMAL")
        self.assertFalse(s_norm.data["alert_info"]["has_alert"])

        # Boundary: exact 100% -> NORMAL
        s_edge = self._post_scan(protocol=self.chest_prot, ctdivol="10.00", dlp="400.00", scan_time="09:15:00")
        self.assertEqual(s_edge.status_code, status.HTTP_201_CREATED)
        self.assertEqual(s_edge.data["dose_classification"], "NORMAL")

        # 2. Dose > 100% and <= 150% -> WARNING
        s_warn = self._post_scan(protocol=self.chest_prot, ctdivol="12.00", dlp="500.00", scan_time="09:30:00")
        self.assertEqual(s_warn.status_code, status.HTTP_201_CREATED)
        self.assertEqual(s_warn.data["ctdivol_status"], "WARNING")
        self.assertEqual(s_warn.data["dlp_status"], "WARNING")
        self.assertEqual(s_warn.data["dose_classification"], "WARNING")
        self.assertTrue(s_warn.data["alert_info"]["has_alert"])
        self.assertEqual(s_warn.data["alert_info"]["category"], "WARNING")

        # 3. Dose > 150% -> CRITICAL
        s_crit = self._post_scan(protocol=self.chest_prot, ctdivol="16.00", dlp="700.00", scan_time="09:45:00")
        self.assertEqual(s_crit.status_code, status.HTTP_201_CREATED)
        self.assertEqual(s_crit.data["ctdivol_status"], "CRITICAL")
        self.assertEqual(s_crit.data["dlp_status"], "CRITICAL")
        self.assertEqual(s_crit.data["dose_classification"], "CRITICAL")
        self.assertEqual(s_crit.data["alert_info"]["category"], "CRITICAL")

        # 4. Separate comparison: CTDIvol WARNING with NORMAL DLP -> CTDIvol=WARNING, DLP=NORMAL, overall=WARNING
        s_split1 = self._post_scan(protocol=self.chest_prot, ctdivol="12.00", dlp="300.00", scan_time="10:00:00")
        self.assertEqual(s_split1.status_code, status.HTTP_201_CREATED)
        self.assertEqual(s_split1.data["ctdivol_status"], "WARNING")
        self.assertEqual(s_split1.data["dlp_status"], "NORMAL")
        self.assertEqual(s_split1.data["dose_classification"], "WARNING")

        # 5. Separate comparison: DLP CRITICAL with NORMAL CTDIvol -> CTDIvol=NORMAL, DLP=CRITICAL, overall=CRITICAL
        s_split2 = self._post_scan(protocol=self.chest_prot, ctdivol="8.00", dlp="700.00", scan_time="10:15:00")
        self.assertEqual(s_split2.status_code, status.HTTP_201_CREATED)
        self.assertEqual(s_split2.data["ctdivol_status"], "NORMAL")
        self.assertEqual(s_split2.data["dlp_status"], "CRITICAL")
        self.assertEqual(s_split2.data["dose_classification"], "CRITICAL")

        # 6. Missing reference value -> NO_REFERENCE and no false alert
        s_noref = self._post_scan(protocol=None, scan_type="Sinus CT", body_region="Head", ctdivol="25.00", dlp="300.00", scan_time="10:30:00")
        self.assertEqual(s_noref.status_code, status.HTTP_201_CREATED)
        self.assertEqual(s_noref.data["ctdivol_status"], "NO_REFERENCE")
        self.assertEqual(s_noref.data["dlp_status"], "NO_REFERENCE")
        self.assertEqual(s_noref.data["dose_classification"], "NO_REFERENCE")
        self.assertFalse(s_noref.data["alert_info"]["has_alert"])

        # 7. Invalid / negative dose values rejected
        bad_ctdi = self._post_scan(protocol=self.chest_prot, ctdivol="-2.00", dlp="300.00", scan_time="10:45:00")
        self.assertEqual(bad_ctdi.status_code, status.HTTP_400_BAD_REQUEST)
        bad_dlp = self._post_scan(protocol=self.chest_prot, ctdivol="8.00", dlp="-50.00", scan_time="10:50:00")
        self.assertEqual(bad_dlp.status_code, status.HTTP_400_BAD_REQUEST)

    def test_scan_types_age_groups_alerts_history_and_threshold_permissions(self):
        self._login("tech@dose.org")

        # 8. Different scan types & age groups use distinct reference levels
        # 50 mGy / 850 mGy*cm is NORMAL for Adult Head CT (60/1000)
        head_adult = self._post_scan(
            patient=self.patient,
            protocol=self.head_prot,
            scan_type="Head CT",
            body_region="Head",
            patient_group="ADULT",
            ctdivol="50.00",
            dlp="850.00",
            scan_time="11:00:00",
        )
        self.assertEqual(head_adult.status_code, status.HTTP_201_CREATED)
        self.assertEqual(head_adult.data["dose_classification"], "NORMAL")

        # Same 50 mGy / 850 mGy*cm on Pediatric Head CT (35/550 ref -> 142.9% / 154.5%) is CRITICAL
        head_ped = self._post_scan(
            patient=self.ped_patient,
            protocol=self.ped_head_prot,
            scan_type="Head CT",
            body_region="Head",
            patient_group="PEDIATRIC",
            ctdivol="50.00",
            dlp="850.00",
            scan_time="11:15:00",
        )
        self.assertEqual(head_ped.status_code, status.HTTP_201_CREATED)
        self.assertEqual(head_ped.data["ctdivol_status"], "WARNING")
        self.assertEqual(head_ped.data["dlp_status"], "CRITICAL")
        self.assertEqual(head_ped.data["dose_classification"], "CRITICAL")
        alert_id = head_ped.data["alert_info"]["id"]

        # 9. Unauthorized users cannot edit DRL thresholds or hospital settings
        for role_email in ("tech@dose.org", "doc@dose.org", "viewer@dose.org"):
            self._login(role_email)
            drl_denied = self.client.patch(
                f"/api/dose/reference-levels/{self.chest_drl.id}/",
                {"ctdivol_reference": "15.00"},
                format="json",
            )
            self.assertEqual(drl_denied.status_code, status.HTTP_403_FORBIDDEN)
            settings_denied = self.client.put(
                "/api/settings/",
                {"dose_threshold_settings": {"warning_percentage": 110, "critical_percentage": 160}},
                format="json",
            )
            self.assertEqual(settings_denied.status_code, status.HTTP_403_FORBIDDEN)

        # Doctor reviews alert and moves workflow to REVIEWED -> CLOSED
        self._login("doc@dose.org")
        rev_res = self.client.post(
            f"/api/alerts/{alert_id}/review/",
            {
                "review_status": "PROTOCOL_ADJUSTMENT",
                "alert_status": "REVIEWED",
                "comments": "Pediatric DLP exceeded 150%; verify age protocol selection.",
            },
            format="json",
        )
        self.assertEqual(rev_res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(rev_res.data["alert"]["status"], "REVIEWED")
        self.assertEqual(rev_res.data["alert"]["reviewed_by_name"], "Doc Dose")

        # Patient scan history returns scan type, scanner model, classification, alert history, and review comments
        hist = self.client.get(f"/api/dose/patient/{self.ped_patient.id}/")
        self.assertEqual(hist.status_code, status.HTTP_200_OK)
        self.assertEqual(hist.data["scans"][0]["scanner_model"], "Revolution Apex")
        self.assertEqual(hist.data["scans"][0]["reviews"][0]["comments"], "Pediatric DLP exceeded 150%; verify age protocol selection.")
        self.assertEqual(len(hist.data["alert_history"]), 1)

        # Admin can add a scan type/protocol & configure percentage thresholds with AuditLog entry
        self._login("admin@dose.org")
        prot_res = self.client.post(
            "/api/protocols/",
            {
                "protocol_code": "P-PELV",
                "name": "Adult Pelvis Standard",
                "scan_type": "Pelvis CT",
                "body_region": "Pelvis",
                "patient_group": "ADULT",
            },
            format="json",
        )
        self.assertEqual(prot_res.status_code, status.HTTP_201_CREATED)

        upd_settings = self.client.put(
            "/api/settings/",
            {
                "dose_threshold_settings": {"warning_percentage": 110, "critical_percentage": 160},
                "reason": "Annual medical physicist threshold calibration",
            },
            format="json",
        )
        self.assertEqual(upd_settings.status_code, status.HTTP_200_OK)
        self.chest_drl.refresh_from_db()
        self.assertEqual(self.chest_drl.ctdivol_warning, Decimal("11.00"))
        self.assertEqual(self.chest_drl.ctdivol_critical, Decimal("16.00"))
        self.assertTrue(AuditLog.objects.filter(action="SETTINGS_UPDATE").exists())

        # Dashboard analytics exposes Normal/Warning/Critical KPI counts & separate scan-type averages
        dash = self.client.get("/api/dose/analytics/")
        self.assertEqual(dash.status_code, status.HTTP_200_OK)
        self.assertGreaterEqual(dash.data["kpis"]["normal_scans"], 1)
        self.assertGreaterEqual(dash.data["kpis"]["critical_scans"], 1)

