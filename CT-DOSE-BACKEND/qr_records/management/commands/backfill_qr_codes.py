from django.core.management.base import BaseCommand
from django.db import transaction
from patients.models import Patient
from qr_records.models import PatientQRCode, QRAccessLog


class Command(BaseCommand):
    help = "Generate active QR codes for any existing patients that do not have one."

    @transaction.atomic
    def handle(self, *args, **options):
        created_count = 0
        for patient in Patient.objects.all():
            if not PatientQRCode.objects.filter(
                patient=patient, status=PatientQRCode.Status.ACTIVE
            ).exists():
                qr = PatientQRCode.objects.create(
                    patient=patient,
                    created_by=patient.created_by,
                )
                QRAccessLog.objects.create(
                    patient_qr=qr,
                    accessed_by=patient.created_by,
                    access_status=QRAccessLog.AccessStatus.SUCCESS,
                    action=QRAccessLog.Action.GENERATE,
                    details=f"Backfilled QR record #{qr.id} for {patient.patient_id}.",
                )
                created_count += 1
        self.stdout.write(
            self.style.SUCCESS(f"Backfilled {created_count} active PatientQRCode records.")
        )

