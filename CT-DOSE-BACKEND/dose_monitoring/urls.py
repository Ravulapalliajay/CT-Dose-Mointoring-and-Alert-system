from django.urls import include, path
from rest_framework.routers import DefaultRouter
from .views import (
    AITrendAnalysisView,
    DoseAnalyticsView,
    DoseMonitoringListView,
    DoseReferenceLevelViewSet,
    PatientDoseHistoryView,
    VATrackAnalyticsView,
    VATrackCSVImportView,
)

router = DefaultRouter()
router.register("dose/reference-levels", DoseReferenceLevelViewSet, basename="drl")

urlpatterns = [
    path("dose/", DoseMonitoringListView.as_view(), name="dose-monitoring-list"),
    path("dose/patient/<int:pk>/", PatientDoseHistoryView.as_view(), name="dose-patient-history"),
    path("dose/analytics/", DoseAnalyticsView.as_view(), name="dose-analytics"),
    path("dose/ai-trends/", AITrendAnalysisView.as_view(), name="dose-ai-trends"),
    path("dose/vatrack-analytics/", VATrackAnalyticsView.as_view(), name="vatrack-analytics"),
    path("dose/dataset/import/", VATrackCSVImportView.as_view(), name="vatrack-csv-import"),
    path("", include(router.urls)),
]
