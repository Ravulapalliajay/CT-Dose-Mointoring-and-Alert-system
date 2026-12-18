from django.urls import include, path
from rest_framework.routers import DefaultRouter
from .views import CTScanViewSet

router = DefaultRouter()
router.register("scans", CTScanViewSet, basename="scan")

urlpatterns = [
    path("", include(router.urls)),
]

