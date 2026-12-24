from django.db import transaction
from django.db.models.signals import post_save
from django.dispatch import receiver
from patients.models import MedicalRecord, Patient
from .models import PatientQRCode, QRAccessLog


@receiver(post_save, sender=Patient)
def create_qr_on_patient_registration(sender, instance, created, **kwargs):
    if not created:
        return
    with transaction.atomic():
        if not MedicalRecord.objects.filter(patient=instance).exists():
            MedicalRecord.objects.create(
                patient=instance,
                medical_record_number=instance.hospital_registration_number,
                updated_by=instance.created_by,
            )
        if not PatientQRCode.objects.filter(
            patient=instance, status=PatientQRCode.Status.ACTIVE
        ).exists():
            qr = PatientQRCode.objects.create(
                patient=instance,
                created_by=instance.created_by,
            )
            QRAccessLog.objects.create(
                patient_qr=qr,
                accessed_by=instance.created_by,
                access_status=QRAccessLog.AccessStatus.SUCCESS,
                action=QRAccessLog.Action.GENERATE,
                details=f"Automatically generated QR record #{qr.id} on registration of {instance.patient_id}.",
            )

