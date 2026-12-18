from rest_framework import serializers
from .models import Notification


class NotificationSerializer(serializers.ModelSerializer):
    alert_code = serializers.CharField(source="alert.alert_id", read_only=True)
    alert_category = serializers.CharField(source="alert.category", read_only=True)
    scan_code = serializers.CharField(source="scan.scan_id", read_only=True)

    class Meta:
        model = Notification
        fields = [
            "id",
            "recipient",
            "alert",
            "alert_code",
            "alert_category",
            "scan",
            "scan_code",
            "title",
            "message",
            "channel",
            "is_read",
            "read_at",
            "delivery_status",
            "created_at",
        ]
        read_only_fields = ["id", "recipient", "created_at"]

