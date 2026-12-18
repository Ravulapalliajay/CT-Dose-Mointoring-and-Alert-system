from .models import AuditLog


def get_client_ip(request):
    if not request:
        return None
    x_forwarded_for = request.META.get("HTTP_X_FORWARDED_FOR")
    if x_forwarded_for:
        return x_forwarded_for.split(",")[0].strip()
    return request.META.get("REMOTE_ADDR")


def log_audit(
    actor,
    action: str,
    model_name: str,
    object_id: str,
    summary: str,
    previous_values=None,
    new_values=None,
    reason: str = "",
    request=None,
):
    return AuditLog.objects.create(
        actor=actor if getattr(actor, "is_authenticated", False) else None,
        actor_email=getattr(actor, "email", "") or "",
        action=action,
        model_name=model_name,
        object_id=str(object_id),
        summary=summary,
        previous_values=previous_values or {},
        new_values=new_values or {},
        reason=reason or "",
        ip_address=get_client_ip(request),
    )

