from datetime import date
from decimal import Decimal
from django.core.cache import cache
from django.test import override_settings
from rest_framework import status
from rest_framework.test import APITestCase
from accounts.models import Department, Hospital, User
from alerts.models import AlarmEvent, DoseAlert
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
class SmartAudioAlarmAndAlertCenterTests(APITestCase):
    def setUp(self):
        cache.clear()
        self.hospital = Hospital.objects.create(name="DoseGuard Audio Hospital", code="DGAH")
        self.dept_a = Department.objects.create(hospital=self.hospital, name="ER CT", code="ER")
        self.dept_b = Department.objects.create(hospital=self.hospital, name="Neuro CT", code="NEU")
        self.admin = User.objects.create_user(
            email="admin.alarm@dgah.org",
            password="StrongPassword123!",
            first_name="Admin",
            last_name="Guard",
            role=User.Role.ADMIN,
            hospital=self.hospital,
            department=self.dept_a,
        )
        self.tech = User.objects.create_user(
            email="tech.alarm@dgah.org",
            password="StrongPassword123!",
            first_name="Tech",
            last_name="Guard",
            role=User.Role.TECHNICIAN,
            hospital=self.hospital,
            department=self.dept_a,
        )
        self.scanner1 = CTScanner.objects.create(
            scanner_code="CT-ER-01",
            name="ER Revolution CT",
            manufacturer="GE",
            model_name="Revolution EVO",
            serial_number="SN-AUD-001",
            hospital=self.hospital,
            department=self.dept_a,
        )
        self.scanner2 = CTScanner.objects.create(
            scanner_code="CT-NEU-02",
            name="Neuro SOMATOM",
            manufacturer="Siemens",
            model_name="SOMATOM Edge",
            serial_number="SN-AUD-002",
            hospital=self.hospital,
            department=self.dept_b,
        )
        self.protocol = ScanProtocol.objects.create(
            protocol_code="PROT-CHEST-AUD",
            name="Chest Routine Audio Test",
            scan_type="Chest CT",
            body_region="Chest",
            patient_group=ScanProtocol.PatientGroup.ADULT,
            scanner=self.scanner1,
        )
        DoseReferenceLevel.objects.create(
            hospital=self.hospital,
            name="Chest Adult Audio DRL",
            scan_type="Chest CT",
            body_region="Chest",
            patient_group=DoseReferenceLevel.PatientGroup.ADULT,
            ctdivol_reference=Decimal("10.00"),
            dlp_reference=Decimal("400.00"),
            warning_percentage=Decimal("100.00"),
            critical_percentage=Decimal("150.00"),
            use_percentage_thresholds=True,
            is_active=True,
        )
        self.patient = Patient.objects.create(
            full_name="Audio Alarm Patient",
            date_of_birth=date(1980, 1, 15),
            sex=Patient.Sex.FEMALE,
            hospital_registration_number="HRN-AUD-001",
            hospital=self.hospital,
            department=self.dept_a,
        )

        res = self.client.post(
            "/api/auth/login/",
            {"email": "tech.alarm@dgah.org", "password": "StrongPassword123!"},
            format="json",
        )
        self.assertEqual(res.status_code, status.HTTP_200_OK)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {res.data['access']}")

    def test_alarm_trigger_filter_snooze_mute_ack_and_test_sound(self):
        # 1. Normal scan -> no alert, no triggered alarm
        r_norm = self.client.post(
            "/api/scans/",
            {
                "patient": self.patient.id,
                "scanner": self.scanner1.id,
                "protocol": self.protocol.id,
                "scan_type": "Chest CT",
                "body_region": "Chest",
                "ctdivol": "8.00",
                "dlp": "300.00",
                "scan_date": "2026-12-20",
            },
            format="json",
        )
        self.assertEqual(r_norm.status_code, status.HTTP_201_CREATED)
        self.assertEqual(DoseAlert.objects.count(), 0)

        # 2. Warning scan on scanner1 / dept_a
        r_warn = self.client.post(
            "/api/scans/",
            {
                "patient": self.patient.id,
                "scanner": self.scanner1.id,
                "department": self.dept_a.id,
                "protocol": self.protocol.id,
                "scan_type": "Chest CT",
                "body_region": "Chest",
                "ctdivol": "12.00",
                "dlp": "350.00",
                "scan_date": "2026-12-21",
            },
            format="json",
        )
        self.assertEqual(r_warn.status_code, status.HTTP_201_CREATED)

        # 3. Critical scan on scanner2 / dept_b
        r_crit = self.client.post(
            "/api/scans/",
            {
                "patient": self.patient.id,
                "scanner": self.scanner2.id,
                "department": self.dept_b.id,
                "scan_type": "Chest CT",
                "body_region": "Chest",
                "ctdivol": "18.00",
                "dlp": "720.00",
                "scan_date": "2026-12-22",
            },
            format="json",
        )
        self.assertEqual(r_crit.status_code, status.HTTP_201_CREATED)
        self.assertEqual(AlarmEvent.objects.filter(event_type=AlarmEvent.EventType.TRIGGERED).count(), 2)

        # 4. Alarm config reports 1 critical + 1 warning
        cfg_res = self.client.get("/api/alerts/alarm-config/")
        self.assertEqual(cfg_res.status_code, status.HTTP_200_OK)
        self.assertEqual(cfg_res.data["active_critical_count"], 1)
        self.assertEqual(cfg_res.data["active_warning_count"], 1)
        self.assertTrue(cfg_res.data["audio_alarm_settings"]["enabled"])

        # 5. Advanced Alert Center filters (scanner, department, date range, patient_code)
        f_scan2 = self.client.get(f"/api/alerts/?scanner={self.scanner2.id}")
        self.assertEqual(f_scan2.data["count"], 1)
        self.assertEqual(f_scan2.data["results"][0]["category"], "CRITICAL")

        f_dept1 = self.client.get(
            f"/api/alerts/?department={self.dept_a.id}&date_from=2026-12-21&date_to=2026-12-21"
        )
        self.assertEqual(f_dept1.data["count"], 1)
        self.assertEqual(f_dept1.data["results"][0]["category"], "WARNING")

        # 6. Mute & Snooze persist AlarmEvents and do NOT delete alerts
        crit_id = f_scan2.data["results"][0]["id"]
        mute_res = self.client.post(
            f"/api/alerts/{crit_id}/alarm-event/",
            {"event_type": "MUTED", "details": "Muted in control room"},
            format="json",
        )
        self.assertEqual(mute_res.status_code, status.HTTP_201_CREATED)

        bad_snooze = self.client.post(
            f"/api/alerts/{crit_id}/alarm-event/",
            {"event_type": "SNOOZED", "snooze_minutes": 999},
            format="json",
        )
        self.assertEqual(bad_snooze.status_code, status.HTTP_400_BAD_REQUEST)

        snooze_res = self.client.post(
            f"/api/alerts/{crit_id}/alarm-event/",
            {"event_type": "SNOOZED", "snooze_minutes": 5},
            format="json",
        )
        self.assertEqual(snooze_res.status_code, status.HTTP_201_CREATED)
        self.assertIsNotNone(snooze_res.data["snoozed_until"])
        self.assertEqual(DoseAlert.objects.count(), 2)

        # 7. Acknowledge transitions status & logs AlarmEvent + AuditLog
        ack_res = self.client.patch(f"/api/alerts/{crit_id}/acknowledge/", {}, format="json")
        self.assertEqual(ack_res.status_code, status.HTTP_200_OK)
        self.assertEqual(ack_res.data["status"], "ACKNOWLEDGED")
        self.assertIsNotNone(ack_res.data["acknowledged_by_name"])
        self.assertTrue(
            AlarmEvent.objects.filter(
                alert_id=crit_id, event_type=AlarmEvent.EventType.ACKNOWLEDGED
            ).exists()
        )
        self.assertTrue(AuditLog.objects.filter(action="ACKNOWLEDGE_ALERT").exists())

        # 8. Test alarm sound endpoint & alarm-events list
        test_res = self.client.post(
            "/api/alerts/test-alarm/", {"severity": "CRITICAL"}, format="json"
        )
        self.assertEqual(test_res.status_code, status.HTTP_201_CREATED)
        ev_res = self.client.get("/api/alerts/alarm-events/")
        self.assertEqual(ev_res.status_code, status.HTTP_200_OK)
        self.assertGreaterEqual(len(ev_res.data), 4)
