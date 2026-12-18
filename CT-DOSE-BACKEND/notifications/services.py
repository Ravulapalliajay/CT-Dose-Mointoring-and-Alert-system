import logging
import requests
from django.conf import settings
from django.core.mail import send_mail
from accounts.models import User
from .models import Notification

logger = logging.getLogger(__name__)
EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send"


def _should_notify_user(user, category: str, channel: str) -> bool:
    if not user or not user.is_active:
        return False
    prefs = user.notification_preferences or {}
    if prefs.get("critical_only") and category != "CRITICAL":
        return False
    if channel == Notification.Channel.IN_APP:
        return prefs.get("in_app", True)
    if channel == Notification.Channel.EMAIL:
        return prefs.get("email", True)
    if channel == Notification.Channel.PUSH:
        return prefs.get("push", True) and bool(user.expo_push_token)
    return False


def _send_expo_push(token: str, title: str, body: str, data: dict) -> str:
    if not token or not (
        token.startswith("ExponentPushToken[") or token.startswith("ExpoPushToken[")
    ):
        return Notification.DeliveryStatus.SKIPPED
    headers = {"Content-Type": "application/json", "Accept": "application/json"}
    if settings.EXPO_PUSH_ACCESS_TOKEN:
        headers["Authorization"] = f"Bearer {settings.EXPO_PUSH_ACCESS_TOKEN}"
    payload = {
        "to": token,
        "sound": "default",
        "title": title,
        "body": body,
        "data": data,
    }
    try:
        resp = requests.post(EXPO_PUSH_URL, json=payload, headers=headers, timeout=5)
        if resp.status_code == 200:
            return Notification.DeliveryStatus.SENT
        logger.warning("Expo push failed (%s): %s", resp.status_code, resp.text)
        return Notification.DeliveryStatus.FAILED
    except Exception as exc:
        logger.warning("Expo push error: %s", exc)
        return Notification.DeliveryStatus.FAILED


def dispatch_alert_notifications(alert, send_external: bool = True):
    """
    Dispatch privacy-conscious in-app, email, and Expo push notifications
    to authorized hospital staff when a WARNING or CRITICAL dose alert is created.
    """
    if alert.category == "NORMAL":
        return []

    scan = alert.scan
    hospital = scan.hospital
    h_settings = (hospital.notification_settings if hospital else {}) or {}

    recipients = {}

    if h_settings.get("notify_admins", True):
        for admin_user in User.objects.filter(
            role=User.Role.ADMIN, is_active=True
        ).filter(hospital=hospital):
            recipients[admin_user.id] = admin_user

    if h_settings.get("notify_referring_doctor", True) and scan.referring_doctor and scan.referring_doctor.user:
        doc_user = scan.referring_doctor.user
        if doc_user.is_active:
            recipients[doc_user.id] = doc_user

    for assignment in alert.assignments.filter(is_active=True).select_related("assigned_doctor__user"):
        if assignment.assigned_doctor.user and assignment.assigned_doctor.user.is_active:
            recipients[assignment.assigned_doctor.user.id] = assignment.assigned_doctor.user

    if h_settings.get("notify_technician", True) and scan.technician and scan.technician.is_active:
        recipients[scan.technician.id] = scan.technician

    title = f"{alert.category} Dose Review Alert ({alert.alert_id})"
    # Privacy-conscious preview: avoid full patient name or personal contact info
    message = (
        f"Scan {scan.scan_id} ({scan.scan_type}) for Patient ID {scan.patient.patient_id} "
        f"recorded CTDIvol {scan.ctdivol} mGy and DLP {scan.dlp} mGy·cm. "
        f"Configured DRL review criterion exceeded ({alert.category})."
    )

    created_notifications = []
    email_enabled_for_cat = (
        h_settings.get("email_on_critical", True)
        if alert.category == "CRITICAL"
        else h_settings.get("email_on_warning", True)
    )
    push_enabled_for_cat = (
        h_settings.get("push_on_critical", True)
        if alert.category == "CRITICAL"
        else h_settings.get("push_on_warning", True)
    )

    for user in recipients.values():
        if _should_notify_user(user, alert.category, Notification.Channel.IN_APP):
            created_notifications.append(
                Notification.objects.create(
                    recipient=user,
                    alert=alert,
                    scan=scan,
                    title=title,
                    message=message,
                    channel=Notification.Channel.IN_APP,
                    delivery_status=Notification.DeliveryStatus.SENT,
                )
            )

        if (
            send_external
            and email_enabled_for_cat
            and _should_notify_user(user, alert.category, Notification.Channel.EMAIL)
        ):
            status_val = Notification.DeliveryStatus.SENT
            try:
                send_mail(
                    subject=f"[CT Dose Safety] {title}",
                    message=f"{message}\n\nPlease sign in to review and document clinical findings.",
                    from_email=settings.DEFAULT_FROM_EMAIL,
                    recipient_list=[user.email],
                    fail_silently=True,
                )
            except Exception:
                status_val = Notification.DeliveryStatus.FAILED
            created_notifications.append(
                Notification.objects.create(
                    recipient=user,
                    alert=alert,
                    scan=scan,
                    title=title,
                    message=message,
                    channel=Notification.Channel.EMAIL,
                    delivery_status=status_val,
                )
            )

        if (
            send_external
            and push_enabled_for_cat
            and _should_notify_user(user, alert.category, Notification.Channel.PUSH)
        ):
            push_status = _send_expo_push(
                user.expo_push_token,
                title,
                message,
                {"alertId": alert.id, "alertCode": alert.alert_id, "scanId": scan.id},
            )
            created_notifications.append(
                Notification.objects.create(
                    recipient=user,
                    alert=alert,
                    scan=scan,
                    title=title,
                    message=message,
                    channel=Notification.Channel.PUSH,
                    delivery_status=push_status,
                )
            )

    return created_notifications

