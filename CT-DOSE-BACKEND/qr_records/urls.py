from django.urls import path
from .views import (
    QRAccessHistoryView,
    QRByPatientView,
    QRCodeDetailView,
    QRCodeListView,
    QRDashboardView,
    QRDownloadView,
    QRGenerateView,
    QRRegenerateView,
    QRRevokeView,
    QRScanByTokenView,
    QRToggleStatusView,
    QRVerifyView,
)

urlpatterns = [
    path("qr/dashboard/", QRDashboardView.as_view(), name="qr-dashboard"),
    path("qr/codes/", QRCodeListView.as_view(), name="qr-list"),
    path("qr/codes/<int:qr_id>/", QRCodeDetailView.as_view(), name="qr-detail"),
    path("qr/generate/", QRGenerateView.as_view(), name="qr-generate"),
    path("qr/patient/<str:patient_id>/", QRByPatientView.as_view(), name="qr-by-patient"),
    path("qr/scan/<str:token>/", QRScanByTokenView.as_view(), name="qr-scan-token"),
    path("qr/download/<str:patient_id>/", QRDownloadView.as_view(), name="qr-download-png"),
    path("qr/toggle-status/<int:qr_id>/", QRToggleStatusView.as_view(), name="qr-toggle-status"),
    path("qr/verify/", QRVerifyView.as_view(), name="qr-verify"),
    path("qr/revoke/<int:qr_id>/", QRRevokeView.as_view(), name="qr-revoke"),
    path("qr/regenerate/<int:qr_id>/", QRRegenerateView.as_view(), name="qr-regenerate"),
    path("qr/access-history/", QRAccessHistoryView.as_view(), name="qr-access-history"),
]

