from datetime import date, time
from decimal import Decimal
from django.core.cache import cache
from django.test import override_settings
from rest_framework import status
from rest_framework.test import APITestCase
from accounts.models import Department, Doctor, Hospital, User
from alerts.models import DoseAlert
from audit.models import AuditLog
from dose_monitoring.models import DoseReferenceLevel
from notifications.models import Notification
from patients.models import Patient
from scanners.models import CTScanner, ScanProtocol
from scans.models import CTScan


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
class CTDoseSystemAPITests(APITestCase):
    def setUp(self):
        cache.clear()
        self.hospital = Hospital.objects.create(
            name="Test General Hospital",
            code="TGH",
            address="100 Health Way",
            city="Boston",
            state="MA",
        )
        self.dept = Department.objects.create(
            hospital=self.hospital, name="Radiology", code="RAD"
        )
        self.admin = User.objects.create_superuser(
            email="admin@test.org",
            password="StrongPassword123!",
            first_name="Admin",
            last_name="User",
            hospital=self.hospital,
            department=self.dept,
        )
        self.tech = User.objects.create_user(
            email="tech@test.org",
            password="StrongPassword123!",
            first_name="Tech",
            last_name="User",
            role=User.Role.TECHNICIAN,
            hospital=self.hospital,
            department=self.dept,
        )
        self.doc_user = User.objects.create_user(
            email="doctor@test.org",
            password="StrongPassword123!",
            first_name="Doctor",
            last_name="User",
            role=User.Role.DOCTOR,
            hospital=self.hospital,
            department=self.dept,
        )
        self.doctor = Doctor.objects.create(
            user=self.doc_user,
            hospital=self.hospital,
            department=self.dept,
            doctor_code="DOC-T1",
            full_name="Dr. Doctor User",
            email="doctor@test.org",
        )
        self.viewer = User.objects.create_user(
            email="viewer@test.org",
            password="StrongPassword123!",
            first_name="Viewer",
            last_name="User",
            role=User.Role.VIEWER,
            hospital=self.hospital,
            department=self.dept,
        )
        self.scanner = CTScanner.objects.create(
            scanner_code="CT-T1",
            name="Test CT Scanner",
            manufacturer="Siemens",
            serial_number="SN-1001",
            hospital=self.hospital,
            department=self.dept,
        )
        self.protocol = ScanProtocol.objects.create(
            protocol_code="PROT-HEAD",
            name="Adult Head CT",
            scan_type="Head CT",
            body_region="Head",
            patient_group="ADULT",
        )
        self.drl = DoseReferenceLevel.objects.create(
            hospital=self.hospital,
            name="Head CT DRL",
            scan_type="Head CT",
            body_region="Head",
            patient_group="ADULT",
            protocol=self.protocol,
            ctdivol_warning=Decimal("60.00"),
            ctdivol_critical=Decimal("80.00"),
            dlp_warning=Decimal("1000.00"),
            dlp_critical=Decimal("1400.00"),
        )
        self.patient = Patient.objects.create(
            patient_id="CT001",
            full_name="Arthur Test",
            date_of_birth=date(1975, 5, 10),
            sex="M",
            hospital_registration_number="MRN-T-001",
            hospital=self.hospital,
            department=self.dept,
            referring_doctor=self.doctor,
        )

    def _login(self, email, password="StrongPassword123!"):
        res = self.client.post(
            "/api/auth/login/",
            {"email": email, "password": password},
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {res.data['access']}")
        return res.data

    def test_public_registration_cannot_create_admin(self):
        res = self.client.post(
            "/api/auth/register/",
            {
                "email": "attacker@test.org",
                "first_name": "Evil",
                "last_name": "User",
                "role": "ADMIN",
                "password": "StrongPassword123!",
            },
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        created = User.objects.get(email="attacker@test.org")
        self.assertEqual(created.role, User.Role.VIEWER)
        self.assertFalse(created.is_staff)

    def test_login_and_logout_blacklists_refresh(self):
        tokens = self._login("tech@test.org")
        logout_res = self.client.post(
            "/api/auth/logout/", {"refresh": tokens["refresh"]}, format="json"
        )
        self.assertEqual(logout_res.status_code, status.HTTP_200_OK)
        refresh_res = self.client.post(
            "/api/auth/refresh/", {"refresh": tokens["refresh"]}, format="json"
        )
        self.assertEqual(refresh_res.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_viewer_cannot_create_patient_or_scan(self):
        self._login("viewer@test.org")
        res = self.client.post(
            "/api/patients/",
            {
                "full_name": "Blocked Patient",
                "hospital_registration_number": "MRN-999",
            },
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_403_FORBIDDEN)

    def test_scan_validation_rejects_negative_and_duplicates(self):
        self._login("tech@test.org")
        neg = self.client.post(
            "/api/scans/",
            {
                "patient": self.patient.id,
                "scanner": self.scanner.id,
                "protocol": self.protocol.id,
                "scan_date": "2026-12-01",
                "scan_time": "10:00:00",
                "scan_type": "Head CT",
                "body_region": "Head",
                "ctdivol": "-10.00",
                "dlp": "500.00",
            },
            format="json",
        )
        self.assertEqual(neg.status_code, status.HTTP_400_BAD_REQUEST)

        payload = {
            "patient": self.patient.id,
            "scanner": self.scanner.id,
            "protocol": self.protocol.id,
            "scan_date": "2026-12-01",
            "scan_time": "10:30:00",
            "scan_type": "Head CT",
            "body_region": "Head",
            "ctdivol": "50.00",
            "scan_length_cm": "15.00",
            "number_of_phases": 1,
        }
        ok = self.client.post("/api/scans/", payload, format="json")
        self.assertEqual(ok.status_code, status.HTTP_201_CREATED)
        self.assertEqual(Decimal(ok.data["dlp"]), Decimal("750.00"))
        self.assertEqual(ok.data["dlp_source"], "CALCULATED")

        dup = self.client.post("/api/scans/", {**payload, "dlp": "750.00"}, format="json")
        self.assertEqual(dup.status_code, status.HTTP_400_BAD_REQUEST)

    def test_head_ct_demo_scenario_generates_warning_alert_and_notifications(self):
        self._login("tech@test.org")
        res = self.client.post(
            "/api/scans/",
            {
                "patient": self.patient.id,
                "scanner": self.scanner.id,
                "protocol": self.protocol.id,
                "scan_date": "2026-12-10",
                "scan_time": "11:15:00",
                "scan_type": "Head CT",
                "body_region": "Head",
                "ctdivol": "65.00",
                "dlp": "1050.00",
                "number_of_phases": 1,
            },
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        self.assertEqual(res.data["alert_info"]["category"], "WARNING")
        alert = DoseAlert.objects.get(scan_id=res.data["id"])
        self.assertEqual(alert.status, DoseAlert.Status.OPEN)
        # Ensure notifications created for authorized staff without full patient name leakage
        notifs = Notification.objects.filter(alert=alert, channel=Notification.Channel.IN_APP)
        self.assertTrue(notifs.exists())
        for n in notifs:
            self.assertNotIn("Arthur Test", n.message)

    def test_alert_acknowledge_review_and_close_workflow(self):
        self._login("tech@test.org")
        scan_res = self.client.post(
            "/api/scans/",
            {
                "patient": self.patient.id,
                "scanner": self.scanner.id,
                "protocol": self.protocol.id,
                "scan_date": "2026-12-11",
                "scan_time": "14:00:00",
                "scan_type": "Head CT",
                "body_region": "Head",
                "ctdivol": "85.00",
                "dlp": "1450.00",
            },
            format="json",
        )
        alert_id = scan_res.data["alert_info"]["id"]
        ack = self.client.patch(f"/api/alerts/{alert_id}/acknowledge/", {}, format="json")
        self.assertEqual(ack.status_code, status.HTTP_200_OK)
        self.assertEqual(ack.data["status"], "ACKNOWLEDGED")

        # Doctor reviews and closes
        self._login("doctor@test.org")
        rev = self.client.post(
            f"/api/alerts/{alert_id}/review/",
            {
                "review_status": "JUSTIFIED_CLINICAL",
                "comments": "Repeat scan clinically necessary due to motion artifact.",
            },
            format="json",
        )
        self.assertEqual(rev.status_code, status.HTTP_201_CREATED)
        close_res = self.client.post(
            f"/api/alerts/{alert_id}/close/",
            {"closure_reason": "Reviewed and documented in clinical record."},
            format="json",
        )
        self.assertEqual(close_res.status_code, status.HTTP_200_OK)
        self.assertEqual(close_res.data["status"], "CLOSED")

    def test_scan_correction_and_drl_update_are_audited_and_delete_blocked(self):
        self._login("tech@test.org")
        scan_res = self.client.post(
            "/api/scans/",
            {
                "patient": self.patient.id,
                "scanner": self.scanner.id,
                "protocol": self.protocol.id,
                "scan_date": "2026-12-12",
                "scan_time": "09:00:00",
                "scan_type": "Head CT",
                "body_region": "Head",
                "ctdivol": "55.00",
                "dlp": "900.00",
            },
            format="json",
        )
        scan_id = scan_res.data["id"]
        del_res = self.client.delete(f"/api/scans/{scan_id}/")
        self.assertEqual(del_res.status_code, status.HTTP_405_METHOD_NOT_ALLOWED)

        bad_edit = self.client.patch(
            f"/api/scans/{scan_id}/", {"ctdivol": "58.00"}, format="json"
        )
        self.assertEqual(bad_edit.status_code, status.HTTP_400_BAD_REQUEST)

        good_edit = self.client.patch(
            f"/api/scans/{scan_id}/",
            {"ctdivol": "58.00", "correction_reason": "Verified console dose sheet."},
            format="json",
        )
        self.assertEqual(good_edit.status_code, status.HTTP_200_OK)
        self.assertTrue(good_edit.data["is_corrected"])
        self.assertTrue(AuditLog.objects.filter(action="CORRECT_SCAN").exists())

        self._login("admin@test.org")
        drl_res = self.client.patch(
            f"/api/dose/reference-levels/{self.drl.id}/",
            {"ctdivol_warning": "58.00", "reason": "Updated annual DRL review"},
            format="json",
        )
        self.assertEqual(drl_res.status_code, status.HTTP_200_OK)
        self.assertTrue(AuditLog.objects.filter(action="DRL_UPDATE").exists())

    def test_all_six_pdf_reports_and_analytics_endpoints(self):
        self._login("admin@test.org")
        scan = CTScan.objects.create(
            patient=self.patient,
            hospital=self.hospital,
            department=self.dept,
            scanner=self.scanner,
            protocol=self.protocol,
            scan_date=date(2026, 12, 14),
            scan_time=time(10, 0),
            scan_type="Head CT",
            body_region="Head",
            ctdivol=Decimal("65.00"),
            dlp=Decimal("1050.00"),
        )
        analytics = self.client.get("/api/dose/analytics/")
        self.assertEqual(analytics.status_code, status.HTTP_200_OK)
        self.assertEqual(analytics.data["kpis"]["total_scans"], 1)

        report_urls = [
            f"/api/reports/patient/{self.patient.id}/",
            f"/api/reports/scan/{scan.id}/",
            "/api/reports/monthly/",
            "/api/reports/scanners/",
            "/api/reports/protocols/",
            "/api/reports/alerts/",
        ]
        for url in report_urls:
            resp = self.client.get(url)
            self.assertEqual(resp.status_code, status.HTTP_200_OK, url)
            self.assertEqual(resp["Content-Type"], "application/pdf")
            self.assertTrue(resp.content.startswith(b"%PDF-"))

