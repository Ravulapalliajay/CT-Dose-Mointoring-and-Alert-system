from django.urls import include, path
from rest_framework.routers import DefaultRouter
from .views import DoseAlertViewSet

router = DefaultRouter()
router.register("alerts", DoseAlertViewSet, basename="alert")

urlpatterns = [
    path("", include(router.urls)),
]

