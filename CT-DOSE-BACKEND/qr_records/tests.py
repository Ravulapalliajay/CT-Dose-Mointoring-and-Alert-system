from datetime import date, time
from decimal import Decimal
from django.test import override_settings
from rest_framework import status
from rest_framework.test import APITestCase
from accounts.models import Department, Doctor, Hospital, User
from dose_monitoring.models import DoseRecord, DoseReferenceLevel
from patients.models import MedicalRecord, Patient
from qr_records.models import PatientQRCode, QRAccessLog
from scanners.models import CTScanner, ScanProtocol
from scans.models import CTScan


@override_settings(
    REST_FRAMEWORK={
        "DEFAULT_AUTHENTICATION_CLASSES": (
            "rest_framework_simplejwt.authentication.JWTAuthentication",
        ),
        "DEFAULT_PERMISSION_CLASSES": ("rest_framework.permissions.IsAuthenticated",),
        "DEFAULT_THROTTLE_CLASSES": [],
    }
)
class QRMedicalRecordsUpgradeTests(APITestCase):
    def setUp(self):
        self.hospital = Hospital.objects.create(name="Metro General", code="MGH")
        self.dept_rad = Department.objects.create(hospital=self.hospital, name="Radiology", code="RAD")
        self.dept_er = Department.objects.create(hospital=self.hospital, name="ER Trauma", code="ER")

        self.admin = User.objects.create_superuser(
            email="admin@mgh.org",
            password="AdminPass@2026!",
            first_name="Sys",
            last_name="Admin",
            hospital=self.hospital,
            department=self.dept_rad,
        )
        self.doc_user = User.objects.create_user(
            email="doc@mgh.org",
            password="DocPass@2026!",
            first_name="Maya",
            last_name="Lin",
            role=User.Role.DOCTOR,
            hospital=self.hospital,
            department=self.dept_rad,
        )
        self.doctor = Doctor.objects.create(
            user=self.doc_user,
            hospital=self.hospital,
            department=self.dept_rad,
            doctor_code="D-01",
            full_name="Dr. Maya Lin",
            specialization="Neuroradiology",
            license_number="LIC-101",
            email="doc@mgh.org",
        )
        self.viewer_er = User.objects.create_user(
            email="viewer_er@mgh.org",
            password="ViewerPass@2026!",
            first_name="Sam",
            last_name="Viewer",
            role=User.Role.VIEWER,
            hospital=self.hospital,
            department=self.dept_er,
        )
        self.scanner = CTScanner.objects.create(
            scanner_code="CT-M1",
            name="Revolution Apex",
            manufacturer="GE",
            model_name="Revolution Apex",
            serial_number="SN-M1",
            hospital=self.hospital,
            department=self.dept_rad,
        )
        self.protocol = ScanProtocol.objects.create(
            protocol_code="P-HEAD",
            name="Routine Head CT",
            scan_type="Head CT",
            body_region="Head",
            patient_group="ADULT",
        )
        DoseReferenceLevel.objects.create(
            hospital=self.hospital,
            name="Head CT DRL",
            scan_type="Head CT",
            body_region="Head",
            patient_group="ADULT",
            protocol=self.protocol,
            ctdivol_reference=Decimal("60.00"),
            dlp_reference=Decimal("1000.00"),
            use_percentage_thresholds=True,
        )

    def test_patient_registration_auto_generates_unique_qr_and_medical_record(self):
        self.client.force_authenticate(user=self.admin)
        resp = self.client.post(
            "/api/patients/",
            {
                "full_name": "Elena Foster",
                "date_of_birth": "1985-05-15",
                "sex": "F",
                "contact_phone": "+1-555-0102",
                "contact_email": "elena@example.org",
                "address": "742 Evergreen Terrace",
                "hospital_registration_number": "MRN-9001",
                "clinical_indication": "Chronic migraine",
                "previous_medical_history": "Asthma",
                "allergies": "Penicillin",
                "department": self.dept_rad.id,
                "referring_doctor": self.doctor.id,
            },
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED)
        pid = resp.data["patient_id"]
        patient = Patient.objects.get(patient_id=pid)
        qr = PatientQRCode.objects.get(patient=patient, status="ACTIVE")
        mr = MedicalRecord.objects.get(patient=patient)

        self.assertEqual(mr.allergies, "Penicillin")
        self.assertEqual(mr.clinical_indication, "Chronic migraine")
        self.assertNotIn("Elena", qr.qr_identifier)
        self.assertNotIn(pid, qr.qr_identifier)

        # Register CT scan and check DoseRecord & QR scan endpoint
        from alerts.services import evaluate_and_sync_scan_alert

        scan = CTScan.objects.create(
            patient=patient,
            hospital=self.hospital,
            department=self.dept_rad,
            scanner=self.scanner,
            protocol=self.protocol,
            scan_date=date.today(),
            scan_time=time(10, 30),
            scan_type="Head CT",
            body_region="Head",
            ctdivol=Decimal("68.00"),
            dlp=Decimal("1120.00"),
            referring_doctor=self.doctor,
            radiologist_name="Dr. Maya Lin",
            notes="Non-contrast cranial evaluation",
        )
        evaluate_and_sync_scan_alert(scan, actor=self.admin, send_notifications=False)
        self.assertTrue(DoseRecord.objects.filter(scan=scan).exists())

        # Scan QR token via GET /api/qr/scan/{token}/
        scan_resp = self.client.get(f"/api/qr/scan/{qr.qr_identifier}/")
        self.assertEqual(scan_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(scan_resp.data["patient"]["patient_id"], pid)
        self.assertEqual(scan_resp.data["patient"]["address"], "742 Evergreen Terrace")
        self.assertEqual(scan_resp.data["medical_info"]["allergies"], "Penicillin")
        self.assertEqual(scan_resp.data["dose_monitoring"]["total_scans"], 1)
        self.assertEqual(scan_resp.data["dose_monitoring"]["latest_ctdivol"], 68.0)
        self.assertEqual(scan_resp.data["dose_monitoring"]["dose_status"], "WARNING")

        # Download PNG QR binary
        dl = self.client.get(f"/api/qr/download/{pid}/")
        self.assertEqual(dl.status_code, status.HTTP_200_OK)
        self.assertEqual(dl["Content-Type"], "image/png")
        self.assertTrue(dl.content.startswith(b"\x89PNG"))

        # Check patient ct-scans and dose-history string-id endpoints
        cs_resp = self.client.get(f"/api/patients/{pid}/ct-scans/")
        self.assertEqual(cs_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(cs_resp.data["count"], 1)

        dh_resp = self.client.get(f"/api/patients/{pid}/dose-history/")
        self.assertEqual(dh_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(dh_resp.data["summary"]["highest_dlp"], 1120.0)

        # Toggle INACTIVE blocks QR access cleanly
        tog = self.client.post(f"/api/qr/toggle-status/{qr.id}/", {"status": "INACTIVE"}, format="json")
        self.assertEqual(tog.status_code, status.HTTP_200_OK)
        blocked = self.client.get(f"/api/qr/scan/{qr.qr_identifier}/")
        self.assertEqual(blocked.status_code, status.HTTP_403_FORBIDDEN)

        # Cross-department VIEWER cannot access when ACTIVE either
        self.client.post(f"/api/qr/toggle-status/{qr.id}/", {"status": "ACTIVE"}, format="json")
        self.client.force_authenticate(user=self.viewer_er)
        unauth = self.client.get(f"/api/qr/scan/{qr.qr_identifier}/")
        self.assertEqual(unauth.status_code, status.HTTP_403_FORBIDDEN)
        self.assertTrue(QRAccessLog.objects.filter(access_status="UNAUTHORIZED").exists())

        # Unauthenticated rejected cleanly
        self.client.force_authenticate(user=None)
        anon = self.client.get(f"/api/qr/scan/{qr.qr_identifier}/")
        self.assertEqual(anon.status_code, status.HTTP_401_UNAUTHORIZED)
