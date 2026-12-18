from datetime import date, time, timedelta
from decimal import Decimal
from django.core.cache import cache
from django.test import override_settings
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase
from accounts.models import Department, Doctor, Hospital, User
from patients.models import Patient
from qr_records.models import PatientQRCode, QRAccessLog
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
        "DEFAULT_THROTTLE_RATES": {"qr_verify": "1000/minute"},
        "DEFAULT_PAGINATION_CLASS": "config.pagination.StandardResultsSetPagination",
        "PAGE_SIZE": 20,
    }
)
class QRPatientRecordsAPITests(APITestCase):
    def setUp(self):
        cache.clear()
        self.hospital = Hospital.objects.create(
            name="QR Test Medical Center", code="QTMC", city="Boston"
        )
        self.dept_neuro = Department.objects.create(
            hospital=self.hospital, name="Neurology", code="NEURO"
        )
        self.dept_rad = Department.objects.create(
            hospital=self.hospital, name="Radiology", code="RAD"
        )
        self.admin = User.objects.create_superuser(
            email="admin@qrtest.org",
            password="StrongPassword123!",
            first_name="Admin",
            last_name="QR",
            hospital=self.hospital,
            department=self.dept_rad,
        )
        self.tech = User.objects.create_user(
            email="tech@qrtest.org",
            password="StrongPassword123!",
            first_name="Tech",
            last_name="QR",
            role=User.Role.TECHNICIAN,
            hospital=self.hospital,
            department=self.dept_rad,
        )
        self.doc_neuro_user = User.objects.create_user(
            email="doc.neuro@qrtest.org",
            password="StrongPassword123!",
            first_name="Neuro",
            last_name="Doc",
            role=User.Role.DOCTOR,
            hospital=self.hospital,
            department=self.dept_neuro,
        )
        self.doc_neuro = Doctor.objects.create(
            user=self.doc_neuro_user,
            hospital=self.hospital,
            department=self.dept_neuro,
            doctor_code="DOC-N1",
            full_name="Dr. Neuro Doc",
        )
        self.doc_other_user = User.objects.create_user(
            email="doc.other@qrtest.org",
            password="StrongPassword123!",
            first_name="Other",
            last_name="Doc",
            role=User.Role.DOCTOR,
            hospital=self.hospital,
            department=self.dept_rad,
        )
        self.scanner = CTScanner.objects.create(
            scanner_code="CT-QR1",
            name="SOMATOM Test",
            manufacturer="Siemens",
            serial_number="SN-QR-1",
            hospital=self.hospital,
            department=self.dept_neuro,
        )
        self.protocol = ScanProtocol.objects.create(
            protocol_code="PROT-QR1",
            name="Head CT",
            scan_type="Head CT",
            body_region="Head",
        )

    def _login(self, email):
        res = self.client.post(
            "/api/auth/login/",
            {"email": email, "password": "StrongPassword123!"},
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {res.data['access']}")

    def test_auto_qr_generation_on_patient_registration_contains_no_pii(self):
        self._login("tech@qrtest.org")
        res = self.client.post(
            "/api/patients/",
            {
                "full_name": "Elena Fictional",
                "date_of_birth": "1984-07-22",
                "contact_phone": "+15559990000",
                "hospital_registration_number": "MRN-QR-101",
                "department": self.dept_neuro.id,
                "referring_doctor": self.doc_neuro.id,
            },
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_201_CREATED)
        patient_id = res.data["id"]
        patient_code = res.data["patient_id"]

        qr_res = self.client.get(f"/api/qr/patient/{patient_id}/")
        self.assertEqual(qr_res.status_code, status.HTTP_200_OK)
        token = qr_res.data["qr_identifier"]
        self.assertTrue(token.startswith("QR-"))
        self.assertGreater(len(token), 30)
        # Ensure QR token never embeds PII or patient ID
        for forbidden in ["Elena", "Fictional", "1984", "555999", patient_code, "MRN-QR-101"]:
            self.assertNotIn(forbidden, token)

    def test_qr_verify_returns_scans_dose_and_blocks_unauthenticated_and_unauthorized(self):
        patient = Patient.objects.create(
            patient_id="CT900",
            full_name="Marcus Sample",
            hospital_registration_number="MRN-QR-900",
            hospital=self.hospital,
            department=self.dept_neuro,
            referring_doctor=self.doc_neuro,
            created_by=self.tech,
        )
        CTScan.objects.create(
            patient=patient,
            hospital=self.hospital,
            department=self.dept_neuro,
            scanner=self.scanner,
            protocol=self.protocol,
            scan_date=date(2026, 12, 17),
            scan_time=time(10, 30),
            scan_type="Head CT",
            body_region="Head",
            ctdivol=Decimal("52.00"),
            dlp=Decimal("890.00"),
            referring_doctor=self.doc_neuro,
            technician=self.tech,
        )
        qr = PatientQRCode.objects.get(patient=patient, status=PatientQRCode.Status.ACTIVE)

        # Unauthenticated blocked
        self.client.credentials()
        unauth = self.client.post("/api/qr/verify/", {"qr_identifier": qr.qr_identifier}, format="json")
        self.assertEqual(unauth.status_code, status.HTTP_401_UNAUTHORIZED)

        # Unauthorized doctor from different department blocked
        self._login("doc.other@qrtest.org")
        unauth_doc = self.client.post("/api/qr/verify/", {"qr_identifier": qr.qr_identifier}, format="json")
        self.assertEqual(unauth_doc.status_code, status.HTTP_403_FORBIDDEN)

        # Authorized referring doctor succeeds
        self._login("doc.neuro@qrtest.org")
        ok = self.client.post("/api/qr/verify/", {"qr_identifier": qr.qr_identifier}, format="json")
        self.assertEqual(ok.status_code, status.HTTP_200_OK)
        self.assertEqual(ok.data["patient"]["patient_id"], "CT900")
        self.assertEqual(ok.data["dose_monitoring"]["total_scans"], 1)
        self.assertEqual(ok.data["dose_monitoring"]["cumulative_ctdivol"], 52.0)
        self.assertEqual(ok.data["dose_monitoring"]["cumulative_dlp"], 890.0)

    def test_qr_revoke_regenerate_expiry_invalid_and_access_history(self):
        patient = Patient.objects.create(
            patient_id="CT901",
            full_name="Sophia Fictional",
            hospital_registration_number="MRN-QR-901",
            hospital=self.hospital,
            department=self.dept_rad,
            created_by=self.admin,
        )
        qr = PatientQRCode.objects.get(patient=patient, status=PatientQRCode.Status.ACTIVE)
        old_token = qr.qr_identifier

        self._login("admin@qrtest.org")
        # Invalid QR token
        inv = self.client.post("/api/qr/verify/", {"qr_identifier": "QR-INVALID-TOKEN"}, format="json")
        self.assertEqual(inv.status_code, status.HTTP_404_NOT_FOUND)

        # Regenerate QR -> old token stops working, new token works
        regen = self.client.post(f"/api/qr/regenerate/{qr.id}/", {}, format="json")
        self.assertEqual(regen.status_code, status.HTTP_201_CREATED)
        new_id = regen.data["id"]
        new_token = regen.data["qr_identifier"]
        self.assertNotEqual(old_token, new_token)

        old_try = self.client.post("/api/qr/verify/", {"qr_identifier": old_token}, format="json")
        self.assertEqual(old_try.status_code, status.HTTP_403_FORBIDDEN)

        new_try = self.client.post("/api/qr/verify/", {"qr_identifier": new_token}, format="json")
        self.assertEqual(new_try.status_code, status.HTTP_200_OK)

        # Revoke QR -> cannot retrieve records
        rev = self.client.post(f"/api/qr/revoke/{new_id}/", {}, format="json")
        self.assertEqual(rev.status_code, status.HTTP_200_OK)
        rev_try = self.client.post("/api/qr/verify/", {"qr_identifier": new_token}, format="json")
        self.assertEqual(rev_try.status_code, status.HTTP_403_FORBIDDEN)

        # Expired QR -> returns 410 Gone
        gen = self.client.post("/api/qr/generate/", {"patient": patient.id}, format="json")
        self.assertEqual(gen.status_code, status.HTTP_201_CREATED)
        exp_qr = PatientQRCode.objects.get(pk=gen.data["id"])
        exp_qr.expires_at = timezone.now() - timedelta(minutes=5)
        exp_qr.save()
        exp_try = self.client.post("/api/qr/verify/", {"qr_identifier": exp_qr.qr_identifier}, format="json")
        self.assertEqual(exp_try.status_code, status.HTTP_410_GONE)

        # Verify access history & dashboard
        hist = self.client.get("/api/qr/access-history/")
        self.assertEqual(hist.status_code, status.HTTP_200_OK)
        self.assertGreaterEqual(hist.data["count"], 5)
        for entry in hist.data["results"]:
            # Never log raw token in plain text
            self.assertNotIn(new_token, entry["details"])
            self.assertNotIn(old_token, entry["details"])

        dash = self.client.get("/api/qr/dashboard/")
        self.assertEqual(dash.status_code, status.HTTP_200_OK)
        self.assertIn("active_qr_codes", dash.data["kpis"])

