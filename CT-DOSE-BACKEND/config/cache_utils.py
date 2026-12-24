import hashlib
import json
import threading
from django.core.cache import cache
from django.db.models.signals import post_delete, post_save

ANALYTICS_VERSION_KEY = "ctdose:analytics_ver"
_KEY_LOCKS: dict[str, threading.Lock] = {}
_KEY_LOCKS_GUARD = threading.Lock()


def _get_lock(key: str) -> threading.Lock:
    with _KEY_LOCKS_GUARD:
        lock = _KEY_LOCKS.get(key)
        if lock is None:
            if len(_KEY_LOCKS) > 512:
                _KEY_LOCKS.clear()
            lock = threading.Lock()
            _KEY_LOCKS[key] = lock
        return lock


def get_analytics_cache_version() -> int:
    ver = cache.get(ANALYTICS_VERSION_KEY)
    if ver is None:
        cache.set(ANALYTICS_VERSION_KEY, 1, None)
        return 1
    return int(ver)


def bump_analytics_cache_version(sender=None, update_fields=None, **_kwargs) -> None:
    if sender is not None and sender.__name__ == "User" and update_fields:
        if set(update_fields) <= {"last_login"}:
            return
    try:
        cache.incr(ANALYTICS_VERSION_KEY)
    except ValueError:
        cache.set(ANALYTICS_VERSION_KEY, 2, None)


def build_analytics_cache_key(prefix: str, user, query_params, host: str = "") -> str:
    ver = get_analytics_cache_version()
    role = getattr(user, "role", "ANON")
    if role == "DOCTOR":
        scope = f"doc:{user.id}"
    elif role == "VIEWER":
        scope = f"viewer:{getattr(user, 'department_id', None)}"
    else:
        scope = "all"
    qp = sorted((k, v) for k, v in query_params.items())
    raw = json.dumps({"p": qp, "h": host}, sort_keys=True)
    digest = hashlib.sha256(raw.encode("utf-8")).hexdigest()[:16]
    return f"ctdose:{prefix}:v{ver}:{scope}:{digest}"


def get_or_set_singleflight(cache_key: str, compute_fn, ttl: int = 300):
    val = cache.get(cache_key)
    if val is not None:
        return val
    lock = _get_lock(cache_key)
    with lock:
        val = cache.get(cache_key)
        if val is not None:
            return val
        val = compute_fn()
        cache.set(cache_key, val, ttl)
        return val


def register_analytics_cache_signals() -> None:
    from accounts.models import Department, Doctor, Hospital, User
    from alerts.models import AlarmEvent, AlertAssignment, ClinicalReview, DoseAlert
    from dose_monitoring.models import DoseRecord, DoseReferenceLevel
    from scanners.models import CTScanner, ScanProtocol
    from scans.models import CTScan
    from patients.models import MedicalRecord, Patient

    for model in (
        CTScan,
        DoseAlert,
        AlarmEvent,
        AlertAssignment,
        ClinicalReview,
        Patient,
        MedicalRecord,
        DoseRecord,
        DoseReferenceLevel,
        CTScanner,
        ScanProtocol,
        Department,
        Doctor,
        Hospital,
        User,
    ):
        post_save.connect(
            bump_analytics_cache_version,
            sender=model,
            dispatch_uid=f"analytics_inv_save_{model.__name__}",
        )
        post_delete.connect(
            bump_analytics_cache_version,
            sender=model,
            dispatch_uid=f"analytics_inv_del_{model.__name__}",
        )
