import statistics
import time
from datetime import date
from decimal import Decimal
from django.core.cache import cache
from django.test import override_settings
from rest_framework import status
from rest_framework.test import APIClient, APITestCase
from accounts.models import Department, Doctor, Hospital, User
from dose_monitoring.models import DoseReferenceLevel
from patients.models import Patient
from qr_records.models import PatientQRCode
from scanners.models import CTScanner, ScanProtocol
from scans.models import CTScan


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
class ValidationAndSecurityAPITests(APITestCase):
    """Real input-validation, RBAC, injection-safety, and audit-protection tests."""

    def setUp(self):
        cache.clear()
        self.hospital = Hospital.objects.create(name="Test City Hospital", code="TCH")
        self.dept = Department.objects.create(
            hospital=self.hospital, name="Radiology", code="RAD"
        )
        self.admin = User.objects.create_user(
            email="admin.val@tch.org",
            password="StrongPassword123!",
            first_name="Admin",
            last_name="User",
            role=User.Role.ADMIN,
            hospital=self.hospital,
            department=self.dept,
        )
        self.tech = User.objects.create_user(
            email="tech.val@tch.org",
            password="StrongPassword123!",
            first_name="Tech",
            last_name="User",
            role=User.Role.TECHNICIAN,
            hospital=self.hospital,
            department=self.dept,
        )
        self.doctor_user = User.objects.create_user(
            email="doc.val@tch.org",
            password="StrongPassword123!",
            first_name="Doc",
            last_name="User",
            role=User.Role.DOCTOR,
            hospital=self.hospital,
            department=self.dept,
        )
        self.viewer = User.objects.create_user(
            email="viewer.val@tch.org",
            password="StrongPassword123!",
            first_name="Viewer",
            last_name="User",
            role=User.Role.VIEWER,
            hospital=self.hospital,
            department=self.dept,
        )
        self.doctor = Doctor.objects.create(
            user=self.doctor_user,
            hospital=self.hospital,
            department=self.dept,
            full_name="Dr. Val",
            license_number="LIC-VAL-01",
        )
        self.scanner = CTScanner.objects.create(
            scanner_code="CT-VAL-01",
            name="Scanner Val 128",
            manufacturer="Siemens",
            model_name="SOMATOM Val",
            serial_number="SN-VAL-001",
            hospital=self.hospital,
            department=self.dept,
        )
        self.protocol = ScanProtocol.objects.create(
            protocol_code="PROT-CHEST-VAL",
            name="Chest Routine Val",
            scan_type="Chest CT",
            body_region="Chest",
            patient_group=ScanProtocol.PatientGroup.ADULT,
            scanner=self.scanner,
        )
        self.drl = DoseReferenceLevel.objects.create(
            hospital=self.hospital,
            name="Chest Adult Val DRL",
            scan_type="Chest CT",
            body_region="Chest",
            patient_group=DoseReferenceLevel.PatientGroup.ADULT,
            protocol=self.protocol,
            ctdivol_reference=Decimal("10.00"),
            dlp_reference=Decimal("400.00"),
            warning_percentage=Decimal("100.00"),
            critical_percentage=Decimal("150.00"),
            use_percentage_thresholds=True,
            is_active=True,
        )
        self.patient = Patient.objects.create(
            full_name="Fictional Val Patient",
            date_of_birth=date(1985, 5, 10),
            sex=Patient.Sex.MALE,
            hospital_registration_number="HRN-VAL-001",
            hospital=self.hospital,
            department=self.dept,
            referring_doctor=self.doctor,
        )

    def _auth_client(self, email, password="StrongPassword123!"):
        client = APIClient()
        res = client.post(
            "/api/auth/login/",
            {"email": email, "password": password},
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        client.credentials(HTTP_AUTHORIZATION=f"Bearer {res.data['access']}")
        return client

    def test_unauthenticated_and_malformed_jwt_rejected(self):
        anon = APIClient()
        protected_paths = [
            "/api/patients/",
            "/api/scans/",
            "/api/dose/analytics/",
            "/api/alerts/",
            "/api/qr/dashboard/",
            "/api/settings/",
        ]
        for path in protected_paths:
            res = anon.get(path)
            self.assertEqual(
                res.status_code,
                status.HTTP_401_UNAUTHORIZED,
                f"Expected 401 on {path}, got {res.status_code}",
            )

        bad_jwt = APIClient()
        bad_jwt.credentials(HTTP_AUTHORIZATION="Bearer not.a.valid.jwt.token")
        res = bad_jwt.get("/api/patients/")
        self.assertEqual(res.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_rbac_enforcement_across_roles(self):
        viewer_client = self._auth_client("viewer.val@tch.org")
        tech_client = self._auth_client("tech.val@tch.org")
        admin_client = self._auth_client("admin.val@tch.org")

        # Viewer cannot register patients, create scans, or mutate DRLs
        r_pat = viewer_client.post(
            "/api/patients/",
            {
                "full_name": "Blocked Viewer Patient",
                "hospital_registration_number": "HRN-BLK-1",
            },
            format="json",
        )
        self.assertEqual(r_pat.status_code, status.HTTP_403_FORBIDDEN)

        r_scan = viewer_client.post(
            "/api/scans/",
            {
                "patient": self.patient.id,
                "scanner": self.scanner.id,
                "scan_type": "Chest CT",
                "body_region": "Chest",
                "ctdivol": "8.00",
                "dlp": "300.00",
            },
            format="json",
        )
        self.assertEqual(r_scan.status_code, status.HTTP_403_FORBIDDEN)

        # Technician cannot modify DRL thresholds or hospital settings
        r_drl_tech = tech_client.post(
            "/api/dose/reference-levels/",
            {
                "name": "Unauthorized Tech DRL",
                "scan_type": "Head CT",
                "body_region": "Head",
                "ctdivol_reference": "50.00",
                "dlp_reference": "900.00",
            },
            format="json",
        )
        self.assertEqual(r_drl_tech.status_code, status.HTTP_403_FORBIDDEN)

        r_users_tech = tech_client.get("/api/users/")
        self.assertEqual(r_users_tech.status_code, status.HTTP_403_FORBIDDEN)

        # Admin can access settings and users
        r_admin_settings = admin_client.get("/api/settings/")
        self.assertEqual(r_admin_settings.status_code, status.HTTP_200_OK)

    def test_scan_input_validation_and_history_immutability(self):
        tech_client = self._auth_client("tech.val@tch.org")

        invalid_payloads = [
            # Negative CTDIvol
            {
                "patient": self.patient.id,
                "scanner": self.scanner.id,
                "scan_type": "Chest CT",
                "body_region": "Chest",
                "ctdivol": "-5.00",
                "dlp": "300.00",
            },
            # Zero CTDIvol
            {
                "patient": self.patient.id,
                "scanner": self.scanner.id,
                "scan_type": "Chest CT",
                "body_region": "Chest",
                "ctdivol": "0.00",
                "dlp": "300.00",
            },
            # Negative DLP
            {
                "patient": self.patient.id,
                "scanner": self.scanner.id,
                "scan_type": "Chest CT",
                "body_region": "Chest",
                "ctdivol": "8.00",
                "dlp": "-120.00",
            },
            # Zero scan phases
            {
                "patient": self.patient.id,
                "scanner": self.scanner.id,
                "scan_type": "Chest CT",
                "body_region": "Chest",
                "ctdivol": "8.00",
                "dlp": "300.00",
                "number_of_phases": 0,
            },
            # Missing required patient & scanner
            {
                "scan_type": "Chest CT",
                "body_region": "Chest",
                "ctdivol": "8.00",
                "dlp": "300.00",
            },
        ]

        for payload in invalid_payloads:
            res = tech_client.post("/api/scans/", payload, format="json")
            self.assertEqual(
                res.status_code,
                status.HTTP_400_BAD_REQUEST,
                f"Expected 400 for invalid payload {payload}, got {res.status_code}",
            )

        # Valid scan creation and DELETE protection (clinical history immutability)
        valid_res = tech_client.post(
            "/api/scans/",
            {
                "patient": self.patient.id,
                "scanner": self.scanner.id,
                "protocol": self.protocol.id,
                "scan_type": "Chest CT",
                "body_region": "Chest",
                "ctdivol": "8.50",
                "dlp": "310.00",
                "number_of_phases": 1,
            },
            format="json",
        )
        self.assertEqual(valid_res.status_code, status.HTTP_201_CREATED)
        scan_pk = valid_res.data["id"]

        admin_client = self._auth_client("admin.val@tch.org")
        del_res = admin_client.delete(f"/api/scans/{scan_pk}/")
        self.assertEqual(del_res.status_code, status.HTTP_405_METHOD_NOT_ALLOWED)
        self.assertTrue(CTScan.objects.filter(id=scan_pk).exists())

    def test_sqli_and_xss_search_payloads_handled_safely_and_qr_verify_rejects_bad_tokens(self):
        tech_client = self._auth_client("tech.val@tch.org")

        # Parameterized ORM search prevents SQL injection and does not crash
        for payload in ("' OR 1=1 --", "<script>alert(1)</script>", "\"; DROP TABLE patients_patient; --"):
            res = tech_client.get(f"/api/patients/?search={payload}")
            self.assertEqual(res.status_code, status.HTTP_200_OK)
            self.assertEqual(res.data["count"], 0)

        # Patient table remains intact
        self.assertEqual(Patient.objects.filter(id=self.patient.id).count(), 1)

        # Unknown QR token rejected
        qr_res = tech_client.post(
            "/api/qr/verify/",
            {"qr_identifier": "NON-EXISTENT-RANDOM-TOKEN-XYZ"},
            format="json",
        )
        self.assertIn(
            qr_res.status_code,
            (status.HTTP_400_BAD_REQUEST, status.HTTP_404_NOT_FOUND),
        )

        # Empty QR token rejected
        qr_empty = tech_client.post("/api/qr/verify/", {"qr_identifier": ""}, format="json")
        self.assertEqual(qr_empty.status_code, status.HTTP_400_BAD_REQUEST)


@override_settings(REST_FRAMEWORK=NO_THROTTLE_REST)
class APITelemetryAndThroughputTests(APITestCase):
    """Measures real WSGI API latency and throughput across core CT Dose endpoints."""

    def setUp(self):
        cache.clear()
        self.hospital = Hospital.objects.create(name="Perf Hospital", code="PERF")
        self.dept = Department.objects.create(
            hospital=self.hospital, name="Radiology", code="RAD"
        )
        self.admin = User.objects.create_user(
            email="admin.perf@tch.org",
            password="StrongPassword123!",
            first_name="Perf",
            last_name="Admin",
            role=User.Role.ADMIN,
            hospital=self.hospital,
            department=self.dept,
        )
        self.scanner = CTScanner.objects.create(
            scanner_code="CT-PERF-01",
            name="Perf Scanner",
            manufacturer="GE",
            model_name="Revolution",
            serial_number="SN-PERF-001",
            hospital=self.hospital,
            department=self.dept,
        )
        self.patient = Patient.objects.create(
            full_name="Perf Test Patient",
            hospital_registration_number="HRN-PERF-001",
            hospital=self.hospital,
            department=self.dept,
        )
        CTScan.objects.create(
            patient=self.patient,
            hospital=self.hospital,
            department=self.dept,
            scanner=self.scanner,
            scan_type="Chest CT",
            body_region="Chest",
            ctdivol=Decimal("9.50"),
            dlp=Decimal("320.00"),
            technician=self.admin,
        )
        PatientQRCode.objects.get_or_create(
            patient=self.patient, defaults={"created_by": self.admin}
        )

        self.client = APIClient()
        res = self.client.post(
            "/api/auth/login/",
            {"email": "admin.perf@tch.org", "password": "StrongPassword123!"},
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {res.data['access']}")

    def test_multi_endpoint_throughput_and_latency(self):
        endpoints = [
            "/api/health/",
            "/api/patients/",
            "/api/scans/",
            "/api/dose/analytics/",
            "/api/alerts/",
            "/api/qr/dashboard/",
        ]
        iterations_per_endpoint = 10
        latencies_ms = []
        started = time.perf_counter()

        for _ in range(iterations_per_endpoint):
            for ep in endpoints:
                t0 = time.perf_counter()
                res = self.client.get(ep)
                elapsed_ms = (time.perf_counter() - t0) * 1000.0
                self.assertEqual(res.status_code, status.HTTP_200_OK)
                latencies_ms.append(elapsed_ms)

        total_sec = time.perf_counter() - started
        total_requests = len(latencies_ms)
        mean_ms = statistics.mean(latencies_ms)
        p95_ms = sorted(latencies_ms)[int(total_requests * 0.95) - 1]
        rps = total_requests / total_sec if total_sec > 0 else 0.0

        self.assertGreater(total_requests, 0)
        self.assertLess(p95_ms, 2000.0)
        print(
            f"\n[CT-Dose API Benchmark] {total_requests} requests in {total_sec:.3f}s "
            f"({rps:.1f} req/s | mean={mean_ms:.2f}ms | p95={p95_ms:.2f}ms)"
        )
