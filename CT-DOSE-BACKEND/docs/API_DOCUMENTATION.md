# REST API Documentation

- **Base URL (Local Dev)**: `http://127.0.0.1:8000/api`
- **Interactive Swagger UI**: `http://127.0.0.1:8000/api/docs/`
- **Interactive ReDoc**: `http://127.0.0.1:8000/api/redoc/`
- **OpenAPI Schema**: `http://127.0.0.1:8000/api/schema/`

All protected endpoints require header: `Authorization: Bearer <access_token>`.

## 1. Authentication (`/api/auth/`)

| Method | Endpoint | Access | Description |
|---|---|---|---|
| `POST` | `/api/auth/login/` | Public | Obtain JWT `access`, `refresh`, and `user` profile |
| `POST` | `/api/auth/refresh/` | Public | Rotate refresh token and issue new access token |
| `POST` | `/api/auth/logout/` | Authenticated | Blacklist refresh token and log audit entry |
| `POST` | `/api/auth/register/` | Public | Create a read-only `VIEWER` account (`ADMIN` blocked) |
| `GET`/`PUT` | `/api/auth/me/` | Authenticated | Get or update profile, `expo_push_token`, and notification preferences |
| `POST` | `/api/auth/password-reset/` | Public | Issue password reset token via email |
| `POST` | `/api/auth/password-reset/confirm/` | Public | Confirm token and update password |

## 2. Patients (`/api/patients/`)

| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET` | `/api/patients/` | Authenticated (role-scoped) | Search/filter patients with cumulative dose aggregates |
| `POST` | `/api/patients/` | Admin, Technician | Register new patient (auto-generates `CTxxx` ID) |
| `GET` | `/api/patients/{id}/` | Authenticated | View patient details |
| `PUT`/`PATCH` | `/api/patients/{id}/` | Admin, Technician | Update patient details (audited) |

## 3. Scanners & Protocols (`/api/scanners/`, `/api/protocols/`)

- `GET/POST/PUT/PATCH /api/scanners/` (Read: All authenticated; Write: Admin)
- `GET/POST/PUT/PATCH /api/protocols/` (Read: All authenticated; Write: Admin)

## 4. CT Scans (`/api/scans/`)

| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET` | `/api/scans/` | Authenticated | Search, filter, sort, paginate scan history |
| `POST` | `/api/scans/` | Admin, Technician | Register scan, validate doses, auto-evaluate DRL, trigger alerts |
| `GET` | `/api/scans/{id}/` | Authenticated | View full scan details + DRL comparison + alert info |
| `PUT`/`PATCH` | `/api/scans/{id}/` | Admin, Technician | Correct scan with mandatory `correction_reason` (audited + re-evaluated) |
| `GET` | `/api/scans/export/` | Authenticated | Export filtered scan history as CSV |

## 5. Dose Monitoring & Analytics (`/api/dose/`)

- `GET /api/dose/`: Scan-wise CTDIvol and DLP values compared against applicable DRLs
- `GET /api/dose/patient/{id}/`: Patient-wise historical dose trend and cumulative dose summary
- `GET /api/dose/analytics/`: Live KPIs, monthly activity, dose trends, scan categories, scanner & protocol comparisons
- `GET/POST/PATCH /api/dose/reference-levels/`: Manage protocol/scanner-specific DRLs (Admin write, audited)

## 6. Alerts (`/api/alerts/`)

- `GET /api/alerts/`: List alerts filtered by category, status, department, scan type, date range
- `POST /api/alerts/`: Create alert
- `PATCH /api/alerts/{id}/acknowledge/`: Acknowledge alert (Admin, Doctor, Technician)
- `POST /api/alerts/{id}/review/`: Add clinical review status & comments (Doctor, Admin)
- `POST /api/alerts/{id}/assign/`: Assign alert to a doctor (Doctor, Admin)
- `POST /api/alerts/{id}/close/`: Close alert with mandatory `closure_reason` (Doctor, Admin)

## 7. Notifications (`/api/notifications/`)

- `GET /api/notifications/`: List user notifications
- `GET /api/notifications/unread-count/`: Unread in-app count
- `POST /api/notifications/{id}/read/`: Mark single notification read
- `POST /api/notifications/mark-all-read/`: Mark all user notifications read

## 8. PDF Reports (`/api/reports/`)

- `GET /api/reports/patient/{id}/` — Individual Patient Dose History PDF
- `GET /api/reports/scan/{id}/` — Individual CT Scan PDF
- `GET /api/reports/monthly/` — Monthly Hospital Dose Monitoring PDF (`?year=2026&month=12`)
- `GET /api/reports/scanners/` — Scanner-Wise Dose Report PDF
- `GET /api/reports/protocols/` — Protocol-Wise Dose Comparison PDF
- `GET /api/reports/alerts/` — Alert History Report PDF

## 9. Administration (`/api/users/`, `/api/settings/`, `/api/audit-logs/`)

- `GET/POST/PATCH /api/users/` — User & role management + activation/deactivation (Admin)
- `GET/PUT /api/settings/` — Hospital profile, notification, report, and security settings (Admin write)
- `GET /api/audit-logs/` — Immutable audit log viewer (Admin)

## 10. QR Code Patient Records (`/api/qr/`)

| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET` | `/api/qr/dashboard/` | Authenticated | QR counts (total, active, revoked, expired), recent QR codes, recent access logs |
| `GET` | `/api/qr/codes/` | Authenticated (role-scoped) | Searchable/filterable list of patient QR records |
| `GET` | `/api/qr/codes/{qr_id}/` | Authenticated (role-scoped) | QR code details and access log history |
| `POST` | `/api/qr/generate/` | Admin, Technician | Generate or return active QR code for a patient (`expires_in_days` optional) |
| `GET` | `/api/qr/patient/{patient_id}/` | Authenticated (role-scoped) | Retrieve active/latest QR code by patient PK or `CTxxx` code |
| `POST` | `/api/qr/verify/` | Authenticated (rate-limited `60/min`) | Verify `{"qr_identifier": "..."}`, check status/expiry/permissions, log access, return authorized patient & dose records |
| `POST` | `/api/qr/revoke/{qr_id}/` | Admin, Technician | Revoke a QR code immediately |
| `POST` | `/api/qr/regenerate/{qr_id}/` | Admin, Technician | Atomically revoke old QR and issue a new active random identifier |
| `GET` | `/api/qr/access-history/` | Admin, Doctor, Technician | Searchable/filterable QR access audit trail (no plain-text secret tokens logged) |

## 11. VATrack 2023 Dataset & Cross-Filtered Dose Analytics (`/api/dose/`)

| Method | Endpoint | Access | Description |
|---|---|---|---|
| `GET` | `/api/dose/vatrack-analytics/` | Authenticated (role-scoped) | Cross-filtered 9-panel VATrack dashboard payload supporting `dataset_source` (`VATRACK_2023`, `CSV_IMPORT`, `HOSPITAL_DEMO`, `ALL`), `body_part`, `model`, `age_class`, `gender`, `edrl_status`, `study_id`, `patient_id`, and `search`, plus ICRP 135 Table 1 EDRL reference matrix and KAUH 2019 published benchmark metrics |
| `POST` | `/api/dose/dataset/import/` | Admin, Technician | Upload a DoseWatch-compatible CSV export (`file` multipart field) to execute row cleaning, multi-step protocol aggregation by `(Patient ID, Study ID, Local Study Description)`, ICRP 135 Table 1 EDRL flagging, and automatic `DoseAlert` creation |
| `POST` | `/api/alerts/{id}/set-status/` | Admin, Doctor | Transition alert workflow status across `NEW`/`OPEN`, `UNDER_REVIEW`, `REVIEWED`, and `CLOSED` (audited) |
| `GET/PUT` | `/api/settings/` | Authenticated / Admin | Includes configurable `dose_threshold_settings` (`warning_percentage`: default `100`, `critical_percentage`: default `150`) synced to percentage-based DRLs |


