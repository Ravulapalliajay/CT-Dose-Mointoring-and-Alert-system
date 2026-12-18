# Testing Guide

## 1. Automated Backend Test Suite

Covers JWT login/logout/refresh, role-based access control, public registration restriction, patient registration, CTDIvol/DLP negative-value & duplicate validation, `DLP = CTDIvol × Scan Length` calculation, `CT001` Head CT `65 mGy / 1050 mGy·cm` DRL alert trigger, privacy-conscious notifications, alert acknowledge/review/close workflow, audited scan corrections, audited DRL updates, delete protection (`405`), and all 6 PDF report endpoints.

```bash
cd ct-dose-monitoring-system/backend
.\.venv\Scripts\python.exe manage.py test --verbosity=2
```

## 2. Automated Web Frontend Tests & Build Verification

```bash
cd ct-dose-monitoring-system/web-app
npm test
npm run build
```

## 3. Mobile TypeScript & Navigation Verification

```bash
cd ct-dose-monitoring-system/mobile-app
npm run typecheck
```

## 4. End-to-End Manual Demonstration Checklist

1. **Login & RBAC**: Sign in at `http://localhost:5173` as Technician (`tech.alex@citygeneral.org`), Doctor (`dr.marcus@citygeneral.org`), Admin (`admin@citygeneral.org`), and Viewer (`viewer@citygeneral.org`). Verify Admin Settings is accessible only to `ADMIN`.
2. **Demo Scenario (`CT001` Head CT)**:
   - As Technician, register a scan for `CT001` with `Head CT`, `CTDIvol = 65 mGy`, `DLP = 1050 mGy·cm` (against illustrative DRL `60 mGy / 1000 mGy·cm`).
   - Verify a `WARNING` alert is generated immediately and appears on the Dashboard, Alerts page, Notification bell, and Mobile Alerts screen.
3. **Clinical Review Workflow**:
   - Sign in as Doctor, open the alert, acknowledge it, submit clinical review comments, and close it with a documented reason.
4. **PDF Generation**:
   - Open **PDF Reports** on Web (or **Patient Reports** on Mobile) and download all 6 report types.
5. **Web-to-Mobile Sync**:
   - Register a new scan in the Web App and pull-to-refresh the Mobile Dashboard/Scan History to confirm real-time synchronization against the shared Django API & database.

