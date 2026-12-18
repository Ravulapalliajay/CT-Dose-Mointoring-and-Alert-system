from django.urls import path
from .views import (
    AlertHistoryReportView,
    MonthlyHospitalReportView,
    PatientDoseReportView,
    ProtocolWiseReportView,
    ScannerWiseReportView,
    SingleScanReportView,
)

urlpatterns = [
    path("reports/patient/<int:pk>/", PatientDoseReportView.as_view(), name="report-patient"),
    path("reports/scan/<int:pk>/", SingleScanReportView.as_view(), name="report-scan"),
    path("reports/monthly/", MonthlyHospitalReportView.as_view(), name="report-monthly"),
    path("reports/scanners/", ScannerWiseReportView.as_view(), name="report-scanners"),
    path("reports/protocols/", ProtocolWiseReportView.as_view(), name="report-protocols"),
    path("reports/alerts/", AlertHistoryReportView.as_view(), name="report-alerts"),
]

