from django.urls import path
from .views import (
    QRAccessHistoryView,
    QRByPatientView,
    QRCodeDetailView,
    QRCodeListView,
    QRDashboardView,
    QRGenerateView,
    QRRegenerateView,
    QRRevokeView,
    QRVerifyView,
)

urlpatterns = [
    path("qr/dashboard/", QRDashboardView.as_view(), name="qr-dashboard"),
    path("qr/codes/", QRCodeListView.as_view(), name="qr-list"),
    path("qr/codes/<int:qr_id>/", QRCodeDetailView.as_view(), name="qr-detail"),
    path("qr/generate/", QRGenerateView.as_view(), name="qr-generate"),
    path("qr/patient/<str:patient_id>/", QRByPatientView.as_view(), name="qr-by-patient"),
    path("qr/verify/", QRVerifyView.as_view(), name="qr-verify"),
    path("qr/revoke/<int:qr_id>/", QRRevokeView.as_view(), name="qr-revoke"),
    path("qr/regenerate/<int:qr_id>/", QRRegenerateView.as_view(), name="qr-regenerate"),
    path("qr/access-history/", QRAccessHistoryView.as_view(), name="qr-access-history"),
]

