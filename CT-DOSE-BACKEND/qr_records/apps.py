from django.apps import AppConfig


class QrRecordsConfig(AppConfig):
    default_auto_field = "django.db.models.BigAutoField"
    name = "qr_records"

    def ready(self):
        import qr_records.signals  # noqa: F401

