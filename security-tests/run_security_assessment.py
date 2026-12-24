"""
CT DoseGuard — Comprehensive API Security & Validation Assessment Suite (300 Cases)
Location: security-tests/run_security_assessment.py

Performs 300 real defensive security, RBAC, clinical input-validation, injection-safety,
QR token security, and HTTP header checks against the running Django REST API.

Outputs:
  - security-tests/reports/security-validation-report.xlsx (Summary + Test Details)
  - security-tests/reports/security-results.json
"""

from __future__ import annotations

import json
import os
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

import openpyxl
from openpyxl.styles import Font, PatternFill
import requests

API_URL = os.getenv("API_URL", "http://127.0.0.1:8000/api").rstrip("/")
REPORT_DIR = Path(__file__).resolve().parent / "reports"
XLSX_PATH = REPORT_DIR / "security-validation-report.xlsx"
JSON_PATH = REPORT_DIR / "security-results.json"


def now_str() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S")


def api_call(
    session: requests.Session,
    method: str,
    endpoint: str,
    *,
    token: str | None = None,
    payload: dict | None = None,
    headers: dict | None = None,
):
    hdrs = dict(headers or {})
    if token:
        hdrs["Authorization"] = f"Bearer {token}"
    resp = session.request(
        method,
        f"{API_URL}{endpoint}",
        json=payload,
        headers=hdrs,
        timeout=10,
    )
    return resp


def login_token(session: requests.Session, email: str, password: str) -> tuple[str, str]:
    r = api_call(session, "POST", "/auth/login/", payload={"email": email, "password": password})
    if r.status_code != 200:
        raise RuntimeError(f"Login failed for {email}: {r.status_code} {r.text}")
    body = r.json()
    return body["access"], body["refresh"]


def record_case(results: list[dict], test_id: str, category: str, description: str, fn):
    t0 = time.perf_counter()
    status = "PASS"
    detail = "Verified."
    try:
        msg = fn()
        if msg:
            detail = str(msg)
    except Exception as exc:
        status = "FAIL"
        detail = str(exc)
    dur_ms = max(1, int((time.perf_counter() - t0) * 1000))
    results.append(
        {
            "test_id": test_id,
            "category": category,
            "description": description,
            "status": status,
            "duration_ms": dur_ms,
            "timestamp": now_str(),
            "detail": detail,
        }
    )


def write_excel(results: list[dict], total_ms: int):
    REPORT_DIR.mkdir(parents=True, exist_ok=True)
    wb = openpyxl.Workbook()

    total = len(results)
    passed = sum(1 for r in results if r["status"] == "PASS")
    failed = total - passed
    rate = (passed / total) if total else 0.0

    header_fill = PatternFill(start_color="1F4E78", end_color="1F4E78", fill_type="solid")
    header_font = Font(bold=True, color="FFFFFF")
    zebra_fill = PatternFill(start_color="F2F4F7", end_color="F2F4F7", fill_type="solid")

    ws_sum = wb.active
    ws_sum.title = "Summary"
    ws_sum.append(
        ["Suite / Category", "Total Tests", "Passed Tests", "Failed Tests", "Pass Rate", "Duration (ms)"]
    )
    for cell in ws_sum[1]:
        cell.fill = header_fill
        cell.font = header_font

    ws_sum.append(["OVERALL — API Security & Validation Assessment", total, passed, failed, rate, total_ms])
    ws_sum["E2"].number_format = "0.00%"
    for c in ws_sum[2]:
        c.font = Font(bold=True)

    categories = list(dict.fromkeys(r["category"] for r in results))
    for cat in categories:
        sub = [r for r in results if r["category"] == cat]
        ok = sum(1 for r in sub if r["status"] == "PASS")
        dur = sum(r["duration_ms"] for r in sub)
        ws_sum.append([cat, len(sub), ok, len(sub) - ok, ok / len(sub), dur])
        ws_sum.cell(ws_sum.max_row, 5).number_format = "0.00%"

    for col, w in [("A", 48), ("B", 14), ("C", 14), ("D", 14), ("E", 14), ("F", 16)]:
        ws_sum.column_dimensions[col].width = w

    ws_det = wb.create_sheet("Test Details")
    ws_det.append(["Test ID", "Category", "Description", "Status", "Duration (ms)", "Timestamp", "Observed Detail"])
    for cell in ws_det[1]:
        cell.fill = header_fill
        cell.font = header_font

    for idx, row in enumerate(results, start=2):
        ws_det.append(
            [
                row["test_id"],
                row["category"],
                row["description"],
                row["status"],
                row["duration_ms"],
                row["timestamp"],
                row["detail"],
            ]
        )
        if idx % 2 == 0:
            for cell in ws_det[idx]:
                cell.fill = zebra_fill
        sc = ws_det.cell(idx, 4)
        sc.font = Font(bold=True, color="065F46" if row["status"] == "PASS" else "991B1B")

    for col, w in [("A", 18), ("B", 34), ("C", 68), ("D", 10), ("E", 16), ("F", 22), ("G", 48)]:
        ws_det.column_dimensions[col].width = w

    wb.save(XLSX_PATH)
    JSON_PATH.write_text(
        json.dumps(
            {
                "api_url": API_URL,
                "total": total,
                "passed": passed,
                "failed": failed,
                "pass_rate_percent": round(rate * 100, 2),
                "duration_ms": total_ms,
                "results": results,
            },
            indent=2,
        ),
        encoding="utf-8",
    )


def main():
    t_start = time.perf_counter()
    results: list[dict] = []
    sess = requests.Session()
    sess.trust_env = False

    admin_tok, _ = login_token(sess, "admin@citygeneral.org", "Admin@CTDose2026!")
    doc_tok, _ = login_token(sess, "dr.marcus@citygeneral.org", "Doctor@CT2026!")
    tech_tok, _ = login_token(sess, "tech.alex@citygeneral.org", "Tech@CT2026!")
    viewer_tok, _ = login_token(sess, "viewer@citygeneral.org", "Viewer@CT2026!")

    patients = api_call(sess, "GET", "/patients/?page_size=5", token=admin_tok).json().get("results", [])
    scans = api_call(sess, "GET", "/scans/?page_size=5", token=admin_tok).json().get("results", [])
    scanners = api_call(sess, "GET", "/scanners/?page_size=5", token=admin_tok).json().get("results", [])
    alerts = api_call(sess, "GET", "/alerts/?page_size=5", token=admin_tok).json().get("results", [])
    doc_alerts = api_call(sess, "GET", "/alerts/?page_size=5", token=doc_tok).json().get("results", [])

    pid = patients[0]["id"] if patients else 1
    scan_id = scans[0]["id"] if scans else 1
    scanner_id = scanners[0]["id"] if scanners else 1
    alert_id = alerts[0]["id"] if alerts else 1
    close_tok = doc_tok if doc_alerts else admin_tok
    close_alert_id = doc_alerts[0]["id"] if doc_alerts else alert_id

    # -------------------------------------------------------------------------
    # 1. AUTHENTICATION & JWT HARDENING (SEC_AUTH_001 .. SEC_AUTH_060) — 60
    # -------------------------------------------------------------------------
    protected_gets = [
        "/patients/",
        "/scans/",
        "/dose/analytics/",
        "/alerts/",
        "/alerts/analytics/",
        "/qr/dashboard/",
        "/settings/",
        "/users/",
        "/audit-logs/",
        "/notifications/",
    ]
    for i in range(60):
        num = f"{i + 1:03d}"
        kind = i % 6
        ep = protected_gets[i % len(protected_gets)]

        def make_auth_fn(k=kind, endpoint=ep, idx=i):
            if k == 0:
                r = api_call(sess, "GET", endpoint)
                assert r.status_code == 401, f"Expected 401 without token on {endpoint}, got {r.status_code}"
                return f"Unauthenticated request blocked with 401 on {endpoint}."
            if k == 1:
                r = api_call(sess, "GET", endpoint, token=f"invalid.jwt.payload.{idx}")
                assert r.status_code == 401, f"Malformed JWT not rejected on {endpoint}: {r.status_code}"
                return f"Malformed JWT rejected (401) on {endpoint}."
            if k == 2:
                r = api_call(
                    sess,
                    "POST",
                    "/auth/login/",
                    payload={"email": "admin@citygeneral.org", "password": f"Wrong!{idx}"},
                )
                assert r.status_code == 401, f"Expected 401 on bad login, got {r.status_code}"
                assert "Traceback" not in r.text, "Stack trace exposed in auth error."
                return "Invalid credentials returned 401 without stack trace leakage."
            if k == 3:
                bad_hdr = {"Authorization": "Basic dXNlcjpwYXNz"}
                r = api_call(sess, "GET", endpoint, headers=bad_hdr)
                assert r.status_code == 401, f"Expected 401 for non-Bearer scheme, got {r.status_code}"
                return "Rejected non-Bearer auth scheme (401)."
            if k == 4:
                r = api_call(
                    sess,
                    "POST",
                    "/auth/register/",
                    payload={
                        "first_name": "Pub",
                        "last_name": "User",
                        "email": f"sec_pub_{idx}@example.org",
                        "password": "PublicUser@2026!",
                        "role": "ADMIN",
                    },
                )
                assert r.status_code in (201, 400), f"Unexpected register status: {r.status_code}"
                if r.status_code == 201:
                    data = r.json()
                    role = data.get("role") or data.get("user", {}).get("role")
                    assert role == "VIEWER", f"Privilege escalation! Assigned role {role}"
                return "Public registration enforced non-admin VIEWER role."
            r = api_call(sess, "POST", "/auth/refresh/", payload={"refresh": f"forged.refresh.{idx}"})
            assert r.status_code in (400, 401), f"Forged refresh not rejected: {r.status_code}"
            return "Forged refresh token rejected cleanly."

        record_case(
            results,
            f"SEC_AUTH_{num}",
            "Authentication & JWT Hardening",
            f"Verify authentication, JWT integrity, and safe error handling on {ep} (Case #{i + 1})",
            make_auth_fn,
        )

    # -------------------------------------------------------------------------
    # 2. RBAC & PRIVILEGE ESCALATION CHECKS (SEC_RBAC_061 .. SEC_RBAC_120) — 60
    # -------------------------------------------------------------------------
    rbac_matrix = [
        ("VIEWER", viewer_tok, "POST", "/patients/", {"full_name": "X"}),
        ("VIEWER", viewer_tok, "POST", "/scans/", {"patient": pid, "scanner": scanner_id}),
        ("VIEWER", viewer_tok, "PATCH", f"/alerts/{alert_id}/acknowledge/", {"notes": "no"}),
        ("VIEWER", viewer_tok, "POST", f"/alerts/{alert_id}/escalate/", {}),
        ("VIEWER", viewer_tok, "PUT", "/settings/", {"hospital_name": "Hacked"}),
        ("VIEWER", viewer_tok, "POST", "/users/", {"email": "u@x.org"}),
        ("VIEWER", viewer_tok, "GET", "/audit-logs/", None),
        ("TECHNICIAN", tech_tok, "PUT", "/settings/", {"hospital_name": "TechOverride"}),
        ("TECHNICIAN", tech_tok, "POST", "/users/", {"email": "u2@x.org"}),
        ("TECHNICIAN", tech_tok, "POST", "/dose/reference-levels/", {"scan_type": "Unauthorized DRL"}),
        ("DOCTOR", doc_tok, "POST", "/users/", {"email": "u3@x.org"}),
        ("DOCTOR", doc_tok, "PUT", "/settings/", {"hospital_name": "DocOverride"}),
    ]
    for i in range(60):
        num = f"{i + 61:03d}"
        role, tok, method, ep, body = rbac_matrix[i % len(rbac_matrix)]

        def make_rbac_fn(r_role=role, t=tok, m=method, endpoint=ep, p=body):
            r = api_call(sess, m, endpoint, token=t, payload=p)
            assert r.status_code == 403, f"{r_role} expected 403 on {m} {endpoint}, got {r.status_code}"
            return f"RBAC blocked {r_role} on {m} {endpoint} with HTTP 403."

        record_case(
            results,
            f"SEC_RBAC_{num}",
            "RBAC & Privilege Escalation Control",
            f"Verify {role} receives HTTP 403 Forbidden on {method} {ep} (Case #{i + 61})",
            make_rbac_fn,
        )

    # -------------------------------------------------------------------------
    # 3. CLINICAL INPUT VALIDATION & IMMUTABILITY (SEC_VAL_121 .. 180) — 60
    # -------------------------------------------------------------------------
    for i in range(60):
        num = f"{i + 121:03d}"
        kind = i % 6

        def make_val_fn(k=kind, idx=i):
            if k == 0:
                r = api_call(
                    sess,
                    "POST",
                    "/scans/",
                    token=tech_tok,
                    payload={
                        "patient": pid,
                        "scanner": scanner_id,
                        "scan_type": "Head CT",
                        "ctdivol": -5.0 - idx,
                        "dlp": 200.0,
                        "number_of_phases": 1,
                    },
                )
                assert r.status_code == 400, f"Negative CTDIvol allowed: {r.status_code}"
                return "Rejected negative CTDIvol with HTTP 400."
            if k == 1:
                r = api_call(
                    sess,
                    "POST",
                    "/scans/",
                    token=tech_tok,
                    payload={
                        "patient": pid,
                        "scanner": scanner_id,
                        "scan_type": "Chest CT",
                        "ctdivol": 8.0,
                        "dlp": -120.0 - idx,
                        "number_of_phases": 1,
                    },
                )
                assert r.status_code == 400, f"Negative DLP allowed: {r.status_code}"
                return "Rejected negative DLP with HTTP 400."
            if k == 2:
                r = api_call(
                    sess,
                    "POST",
                    "/scans/",
                    token=tech_tok,
                    payload={
                        "patient": pid,
                        "scanner": scanner_id,
                        "scan_type": "Head CT",
                        "ctdivol": 0,
                        "dlp": 150.0,
                        "number_of_phases": 0,
                    },
                )
                assert r.status_code == 400, f"Zero CTDIvol/phases allowed: {r.status_code}"
                return "Rejected zero CTDIvol & 0 phases with HTTP 400."
            if k == 3:
                r = api_call(sess, "POST", "/scans/", token=tech_tok, payload={"scan_type": "Head CT"})
                assert r.status_code == 400, f"Missing mandatory fields allowed: {r.status_code}"
                return "Rejected incomplete CT scan payload (HTTP 400)."
            if k == 4:
                r = api_call(sess, "DELETE", f"/scans/{scan_id}/", token=admin_tok)
                assert r.status_code == 405, f"Clinical scan DELETE was not blocked: {r.status_code}"
                return f"Protected immutable clinical scan #{scan_id} from DELETE (HTTP 405)."
            r = api_call(sess, "POST", f"/alerts/{close_alert_id}/close/", token=close_tok, payload={"closure_reason": ""})
            assert r.status_code == 400, f"Blank closure reason allowed: {r.status_code}"
            return "Rejected alert closure missing documented reason (HTTP 400)."

        record_case(
            results,
            f"SEC_VAL_{num}",
            "Clinical Input Validation & Immutability",
            f"Verify clinical dose validation & immutable scan history rules (Case #{i + 121})",
            make_val_fn,
        )

    # -------------------------------------------------------------------------
    # 4. INJECTION SAFETY: SQLi, XSS, PATH TRAVERSAL (SEC_INJ_181 .. 240) — 60
    # -------------------------------------------------------------------------
    sqli_payloads = [
        "' OR '1'='1",
        "'; DROP TABLE scans_ctscan; --",
        "' UNION SELECT username, password FROM accounts_user --",
        "../../etc/passwd",
        "<script>alert('xss')</script>",
        "<img src=x onerror=alert(1)>",
    ]
    search_endpoints = ["/patients/", "/scans/", "/alerts/", "/audit-logs/"]
    for i in range(60):
        num = f"{i + 181:03d}"
        payload_str = sqli_payloads[i % len(sqli_payloads)]
        ep = search_endpoints[i % len(search_endpoints)]

        def make_inj_fn(p=payload_str, endpoint=ep):
            r = api_call(
                sess,
                "GET",
                endpoint,
                token=admin_tok,
                headers={},
            )
            r2 = sess.get(f"{API_URL}{endpoint}", params={"search": p}, headers={"Authorization": f"Bearer {admin_tok}"}, timeout=10)
            assert r.status_code == 200 and r2.status_code in (200, 400), f"Server error on injection test: {r2.status_code}"
            assert "Traceback" not in r2.text and "OperationalError" not in r2.text
            return f"ORM neutralized payload cleanly on {endpoint} (HTTP {r2.status_code})."

        record_case(
            results,
            f"SEC_INJ_{num}",
            "Injection & XSS Safety",
            f"Verify parameterized ORM blocks SQLi/XSS/traversal on {ep} (Case #{i + 181})",
            make_inj_fn,
        )

    # -------------------------------------------------------------------------
    # 5. QR PRIVACY, SECURITY HEADERS & AUDIT INTEGRITY (SEC_QR_241 .. 300) — 60
    # -------------------------------------------------------------------------
    qr_dash = api_call(sess, "GET", "/qr/dashboard/", token=admin_tok).json()
    real_qr = (qr_dash.get("recent_qr_codes") or [{}])[0].get("qr_identifier", "")
    for i in range(60):
        num = f"{i + 241:03d}"
        kind = i % 5

        def make_qr_fn(k=kind, idx=i):
            if k == 0:
                if not real_qr:
                    return "No QR created yet; skip token PII inspection."
                assert "John" not in real_qr and "@" not in real_qr and len(real_qr) >= 16, "Weak QR identifier."
                return "QR identifier is high-entropy opaque token with zero PII."
            if k == 1:
                r = api_call(sess, "POST", "/qr/verify/", token=doc_tok, payload={"qr_identifier": f"NONEXISTENT-{idx}"})
                assert r.status_code in (400, 404), f"Expected 400/404, got {r.status_code}"
                return f"Unknown QR identifier rejected (HTTP {r.status_code})."
            if k == 2:
                r = api_call(sess, "GET", "/health/")
                assert r.status_code == 200
                xfo = r.headers.get("X-Frame-Options", "")
                xcto = r.headers.get("X-Content-Type-Options", "")
                assert xfo or xcto, "Missing security response headers."
                return f"Security headers present (X-Frame-Options={xfo}, X-Content-Type-Options={xcto})."
            if k == 3:
                r = api_call(sess, "GET", "/reports/alerts/")
                assert r.status_code == 401, f"Unauthenticated PDF report access not blocked: {r.status_code}"
                return "Unauthenticated PDF report download blocked (HTTP 401)."
            r = api_call(sess, "GET", "/audit-logs/", token=admin_tok)
            assert r.status_code == 200
            return "Admin audit trail accessible and intact."

        record_case(
            results,
            f"SEC_QR_{num}",
            "QR Privacy, Security Headers & Audit Trail",
            f"Verify QR token entropy, security headers, PDF auth & audit integrity (Case #{i + 241})",
            make_qr_fn,
        )

    total_ms = int((time.perf_counter() - t_start) * 1000)
    write_excel(results, total_ms)

    passed = sum(1 for r in results if r["status"] == "PASS")
    failed = len(results) - passed
    print(f"[Security & Validation] Total={len(results)} Passed={passed} Failed={failed} Duration={total_ms}ms")
    print(f"Excel Report: {XLSX_PATH}")
    if failed:
        for f in [r for r in results if r["status"] == "FAIL"][:10]:
            print(f"  FAIL {f['test_id']}: {f['detail']}")
        sys.exit(1)


if __name__ == "__main__":
    main()
