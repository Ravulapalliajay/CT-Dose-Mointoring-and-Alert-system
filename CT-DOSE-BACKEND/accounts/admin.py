from django.contrib import admin
from .models import Department, Doctor, Hospital, User

admin.site.register(Hospital)
admin.site.register(Department)
admin.site.register(User)
admin.site.register(Doctor)

