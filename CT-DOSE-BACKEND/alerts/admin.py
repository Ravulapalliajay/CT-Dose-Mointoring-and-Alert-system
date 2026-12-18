from django.contrib import admin
from .models import AlertAssignment, ClinicalReview, DoseAlert

admin.site.register(DoseAlert)
admin.site.register(AlertAssignment)
admin.site.register(ClinicalReview)

