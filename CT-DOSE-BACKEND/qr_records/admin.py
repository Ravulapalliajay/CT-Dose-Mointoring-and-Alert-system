from django.contrib import admin
from .models import PatientQRCode, QRAccessLog

admin.site.register(PatientQRCode)
admin.site.register(QRAccessLog)

