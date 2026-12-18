# CT Dose Monitoring and Alert System (`CT DoseGuard`)

A full-stack healthcare software platform for monitoring CT radiation dose metrics (**CTDIvol** in `mGy` and **DLP** in `mGy·cm`), comparing recorded acquisitions against configurable protocol-specific **Diagnostic Reference Levels (DRLs)**, generating automated clinical review alerts, sending notifications, and producing standardized PDF reports.

---

## Architecture Overview

| Layer | Technology Stack | Location |
|---|---|---|
| **Backend API** | Python, Django, Django REST Framework, SimpleJWT, ReportLab, drf-spectacular | `backend/` |
| **Database** | PostgreSQL (production) / SQLite (optional local dev mode) | `backend/config/settings.py` |
| **Web Application** | React 18, Vite, Tailwind CSS, Recharts, Axios | `web-app/` |
| **Mobile Application** | React Native, Expo, TypeScript, React Navigation, Expo Notifications, SecureStore | `mobile-app/` |
| **Documentation** | Architecture, Database, API, Installation, Deployment & Testing Guides | `documentation/` |

---

## Key Clinical & Safety Design Principles

1. **Protocol-Specific DRLs**: Never applies a single universal dose threshold across all CT examinations. DRLs are resolved by protocol, scanner, scan type, body region, and patient group (`ADULT` / `PEDIATRIC`).
2. **Review Signal Only**: A DRL exceedance is a trigger for clinical and technical review—not proof of an unsafe scan or individual patient injury. The system never cancels scans or makes automated clinical decisions.
3. **Dose Calculation & Preservation**: Scanner-reported DLP values are preserved with `dlp_source=SCANNER_REPORTED`. When omitted for a single compatible acquisition with `scan_length_cm`, `DLP = CTDIvol × Scan Length` is computed (`dlp_source=CALCULATED`). Multi-phase acquisitions record separate phases without invalid assumptions. Effective dose (`mSv`) is intentionally not estimated without validated conversion factors.
4. **Immutable Clinical Records & Audit Logs**: Permanent deletion of clinical CT scan history and patients is blocked. Authorized scan corrections require a documented reason and are logged in `AuditLog`. All DRL threshold updates record actor, timestamp, previous values, new values, and reason.

---

## Development Demo Credentials

Seeded via `python manage.py seed_demo_data` (fictional data only):

| Role | Email | Password |
|---|---|---|
| **Admin (Dev Only)** | `admin@citygeneral.org` | `Admin@CTDose2026!` |
| **Doctor** | `dr.marcus@citygeneral.org` | `Doctor@CT2026!` |
| **Radiology Technician** | `tech.alex@citygeneral.org` | `Tech@CT2026!` |
| **Viewer** | `viewer@citygeneral.org` | `Viewer@CT2026!` |

> **Security Note:** Change the development administrator password immediately before any shared or production deployment using `python manage.py changepassword admin@citygeneral.org`, or set `DEV_ADMIN_EMAIL` and `DEV_ADMIN_PASSWORD` in `backend/.env` before seeding.

---

## Documentation Index

- [Database Design](DATABASE_DESIGN.md)
- [REST API Documentation](API_DOCUMENTATION.md)
- [Installation & Deployment Guide](INSTALLATION_GUIDE.md)
- [Testing Guide](TESTING_GUIDE.md)

