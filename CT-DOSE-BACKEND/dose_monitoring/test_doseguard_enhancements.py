from datetime import date
from decimal import Decimal
from django.core.cache import cache
from django.test import override_settings
from rest_framework import status
from rest_framework.test import APITestCase
from accounts.models import Department, Hospital, User
from alerts.models import DoseAlert
from audit.models import AuditLog
from dose_monitoring.models import DoseReferenceLevel
from patients.models import Patient
from scanners.models import CTScanner, ScanProtocol


NO_THROTTLE_REST = {
    "DEFAULT_AUTHENTICATION_CLASSES": (
        "rest_framework_simplejwt.authentication.JWTAuthentication",
    ),
    "DEFAULT_PERMISSION_CLASSES": (
        "rest_framework.permissions.IsAuthenticated",
    ),
    "DEFAULT_PAGINATION_CLASS": "rest_framework.pagination.PageNumberPagination",
    "PAGE_SIZE": 20,
    "DEFAULT_THROTTLE_CLASSES": [],
}


@override_settings(REST_FRAMEWORK=NO_THROTTLE_REST)
class DoseGuardEnhancementsTests(APITestCase):
    """Covers Stage 2 (Scanners, Patient Dose History), Stage 3 (AI Trends, Audit Log, PDF), Stage 4 (Audio Settings)."""

    def setUp(self):
        cache.clear()
        self.hospital = Hospital.objects.create(name="DoseGuard Center", code="DGC")
        self.dept = Department.objects.create(hospital=self.hospital, name="Radiology", code="RAD")
        self.admin = User.objects.create_user(
            email="admin.dg@dgc.org",
            password="StrongPassword123!",
            first_name="Admin",
            last_name="DGC",
            role=User.Role.ADMIN,
            hospital=self.hospital,
            department=self.dept,
        )
        self.scanner = CTScanner.objects.create(
            scanner_code="CT-DGC-01",
            name="DGC 128-Slice",
            manufacturer="Siemens",
            model_name="SOMATOM Go",
            serial_number="SN-DGC-001",
            hospital=self.hospital,
            department=self.dept,
        )
        self.protocol = ScanProtocol.objects.create(
            protocol_code="PROT-ABD-DGC",
            name="Abdomen Routine DGC",
            scan_type="Abdomen CT",
            body_region="Abdomen",
            patient_group=ScanProtocol.PatientGroup.ADULT,
            scanner=self.scanner,
        )
        DoseReferenceLevel.objects.create(
            hospital=self.hospital,
            name="Abdomen Adult DGC DRL",
            scan_type="Abdomen CT",
            body_region="Abdomen",
            patient_group=DoseReferenceLevel.PatientGroup.ADULT,
            ctdivol_reference=Decimal("15.00"),
            dlp_reference=Decimal("500.00"),
            warning_percentage=Decimal("100.00"),
            critical_percentage=Decimal("150.00"),
            use_percentage_thresholds=True,
            is_active=True,
        )
        self.patient = Patient.objects.create(
            full_name="Stage Test Patient",
            date_of_birth=date(1975, 4, 20),
            sex=Patient.Sex.MALE,
            hospital_registration_number="HRN-DGC-001",
            hospital=self.hospital,
            department=self.dept,
        )
        res = self.client.post(
            "/api/auth/login/",
            {"email": "admin.dg@dgc.org", "password": "StrongPassword123!"},
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {res.data['access']}")

    def test_scanner_simulate_scan_history_patient_history_and_pdf(self):
        # Create baseline normal scans so stdev + outlier calculation works reliably
        for idx, (ctdi, dlp, dt) in enumerate(
            [
                ("10.00", "350.00", "2026-10-10"),
                ("11.00", "380.00", "2026-11-10"),
                ("12.00", "400.00", "2026-11-20"),
                ("32.00", "1100.00", "2026-12-10"),
            ]
        ):
            r = self.client.post(
                "/api/scans/",
                {
                    "patient": self.patient.id,
                    "scanner": self.scanner.id,
                    "protocol": self.protocol.id,
                    "scan_type": "Abdomen CT",
                    "body_region": "Abdomen",
                    "ctdivol": ctdi,
                    "dlp": dlp,
                    "scan_date": dt,
                },
                format="json",
            )
            self.assertEqual(r.status_code, status.HTTP_201_CREATED)

        # Simulate scanner telemetry
        sim = self.client.post(
            f"/api/scanners/{self.scanner.id}/simulate-scan/",
            {"scenario": "CRITICAL"},
            format="json",
        )
        self.assertEqual(sim.status_code, status.HTTP_201_CREATED)
        self.assertTrue(sim.data["simulated"])

        # Scanner scan history & last_data_received
        sc_hist = self.client.get(f"/api/scanners/{self.scanner.id}/scans/")
        self.assertEqual(sc_hist.status_code, status.HTTP_200_OK)
        self.assertEqual(len(sc_hist.data), 5)

        sc_detail = self.client.get(f"/api/scanners/{self.scanner.id}/")
        self.assertIsNotNone(sc_detail.data["last_data_received"])
        self.assertEqual(sc_detail.data["total_scans"], 5)

        # Patient dose history
        pat_hist = self.client.get(f"/api/dose/patient/{self.patient.id}/")
        self.assertEqual(pat_hist.status_code, status.HTTP_200_OK)
        self.assertEqual(pat_hist.data["summary"]["total_scans"], 5)
        self.assertGreater(pat_hist.data["summary"]["cumulative_dlp"], 2000)

        # AI Trend Analysis detects statistical outlier & generates explanation
        ai_res = self.client.get("/api/dose/ai-trends/")
        self.assertEqual(ai_res.status_code, status.HTTP_200_OK)
        self.assertGreaterEqual(ai_res.data["summary"]["outlier_count"], 1)
        self.assertTrue(len(ai_res.data["outliers"]) >= 1)
        self.assertIn("explanation", ai_res.data["outliers"][0])
        self.assertIn("review_recommendation", ai_res.data["outliers"][0])

        # Improved PDF report returns valid PDF bytes
        pdf_res = self.client.get(f"/reports/patient/{self.patient.id}/")
        # Report URL is under /api/reports/
        pdf_res = self.client.get(f"/api/reports/patient/{self.patient.id}/")
        self.assertEqual(pdf_res.status_code, status.HTTP_200_OK)
        self.assertTrue(pdf_res.content.startswith(b"%PDF-"))

    def test_audio_alarm_settings_update_department_and_full_audit_trail(self):
        # Update hospital audio alarm settings with invalid then valid payload
        bad = self.client.put(
            "/api/settings/",
            {"audio_alarm_settings": {"enabled": True, "volume": 1.8}},
            format="json",
        )
        self.assertEqual(bad.status_code, status.HTTP_400_BAD_REQUEST)

        ok = self.client.put(
            "/api/settings/",
            {
                "audio_alarm_settings": {
                    "enabled": True,
                    "volume": 0.6,
                    "play_on_warning": True,
                    "play_on_critical": True,
                    "critical_repeat_seconds": 5,
                    "snooze_minutes": 10,
                }
            },
            format="json",
        )
        self.assertEqual(ok.status_code, status.HTTP_200_OK)
        self.assertEqual(ok.data["audio_alarm_settings"]["snooze_minutes"], 10)

        # Department creation
        dept_res = self.client.post(
            "/api/departments/",
            {"hospital": self.hospital.id, "name": "Pediatric CT", "code": "PEDCT"},
            format="json",
        )
        self.assertEqual(dept_res.status_code, status.HTTP_201_CREATED)

        # Verify key audit activities recorded (LOGIN, CREATE_SCAN, SETTINGS_UPDATE, CREATE_DEPARTMENT)
        aud_res = self.client.get("/api/audit-logs/")
        self.assertEqual(aud_res.status_code, status.HTTP_200_OK)
        actions = {row["action"] for row in aud_res.data["results"]}
        self.assertTrue({"LOGIN", "SETTINGS_UPDATE", "CREATE_DEPARTMENT"}.issubset(actions))
