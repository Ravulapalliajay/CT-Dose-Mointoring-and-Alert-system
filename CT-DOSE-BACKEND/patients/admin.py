from django.contrib import admin
from .models import MedicalRecord, Patient

admin.site.register(Patient)
admin.site.register(MedicalRecord)

