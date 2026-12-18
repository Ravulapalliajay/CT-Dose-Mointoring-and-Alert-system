from rest_framework import generics
from accounts.permissions import IsAdminRole
from .models import AuditLog
from .serializers import AuditLogSerializer


class AuditLogListView(generics.ListAPIView):
    queryset = AuditLog.objects.select_related("actor").all()
    serializer_class = AuditLogSerializer
    permission_classes = [IsAdminRole]
    filterset_fields = ["action", "model_name", "actor"]
    search_fields = ["actor_email", "object_id", "summary", "reason"]
    ordering_fields = ["created_at", "action", "model_name"]

