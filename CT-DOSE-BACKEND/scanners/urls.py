from django.urls import include, path
from rest_framework.routers import DefaultRouter
from .views import CTScannerViewSet, ScanProtocolViewSet

router = DefaultRouter()
router.register("scanners", CTScannerViewSet, basename="scanner")
router.register("protocols", ScanProtocolViewSet, basename="protocol")

urlpatterns = [
    path("", include(router.urls)),
]

