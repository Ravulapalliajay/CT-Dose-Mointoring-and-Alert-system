# CT Dose Monitoring and Alert System — Verified Test Results

Last updated: **2026-12-22 (IST)**

## 1. Executed Test & Benchmark Summary

| Suite / Category | Command | Outcome | Observed Metrics |
|---|---|---|---|
| **Backend Unit, API, Validation, RBAC, Multi-Level Alarm & Dose Range Tests** | `.\.venv\Scripts\python.exe manage.py test --verbosity=2` (in `CT-DOSE-BACKEND`) | **PASSED (24/24)** | `Ran 24 tests in 148.962s`, `OK`, exit code `0` |
| **Backend Sequential API Telemetry (`APITelemetryAndThroughputTests`)** | Included in `dose_monitoring.test_validation_and_load` | **PASSED** | `60 requests in 1.485s` (`40.4 req/s`, `mean=24.74ms`, `p95=67.79ms`) |
| **Backend Concurrent Load Benchmark** | `.\.venv\Scripts\python.exe manage.py run_load_benchmark --requests 140 --concurrency 8 --json-out "..\test-results\load-benchmark.json"` | **PASSED (140/140)** | `0` errors (`0.0%`), `23.037s`, `6.08 req/s`, `min=1.48ms`, `mean=1278.01ms`, `p50=584.05ms`, `p95=3568.32ms`, `max=3978.19ms` |
| **Web Frontend UI, Alarm & Validation Tests** | `npm.cmd test` (`vitest run`, in `CT-DOSE-FRONTEND\WEB-APP`) | **PASSED (16/16)** | `Test Files 5 passed (5)`, `Tests 16 passed (16)` in `14.95s` (`App.test.tsx`: 3, `ValidationAndUI.test.tsx`: 4, `Stage1AlarmAndAlerts.test.tsx`: 1, `DoseGuardModules.test.tsx`: 3, `MultiLevelAlarmAndAnalytics.test.tsx`: 5) |
| **Web Frontend TypeScript + Production Build** | `npm.cmd run build` (`tsc --noEmit && vite build`, in `CT-DOSE-FRONTEND\WEB-APP`) | **PASSED** | `2146 modules transformed`, `built in 18.04s`, exit code `0` |
| **Mobile App TypeScript Check** | `npm.cmd run typecheck` (`tsc --noEmit`, in `CT-DOSE-FRONTEND\MOBILE-APP`) | **PASSED** | Exit code `0` |

## 2. Backend Test Coverage Breakdown (24/24 Passing)

- `alerts.tests.SmartAudioAlarmAndAlertCenterTests` (2 tests)
  - 3-tier & 4-level dose classification (`NORMAL`, `WARNING`, `HIGH_PRIORITY`, `CRITICAL`), alarm triggers, filtering, snooze/mute/acknowledge, escalation workflow & countdown, `GET /api/alerts/analytics/`, and test sound logging.
- `dose_monitoring.test_doseguard_enhancements.DoseGuardEnhancementsTests` (2 tests)
  - Audio/voice/escalation settings update, department management, scanner simulation telemetry, scan history, patient dose history, and PDF generation.
- `dose_monitoring.test_validation_and_load.ValidationAndSecurityAPITests` (4 tests)
  - Unauthenticated (`401`) and malformed JWT (`401`) rejection across protected endpoints (`/api/patients/`, `/api/scans/`, `/api/dose/analytics/`, `/api/alerts/`, `/api/qr/dashboard/`, `/api/settings/`).
  - Role-based access control (`403` enforcement for Viewer & Technician vs Admin access).
  - Scan input validation (`400` on negative/zero CTDIvol, negative DLP, `number_of_phases=0`, missing patient/scanner) + DELETE protection (`405` preserving clinical scan history).
  - Parameterized ORM safety against SQLi/XSS search strings and invalid/empty QR token rejection (`400`/`404`).
- `dose_monitoring.test_validation_and_load.APITelemetryAndThroughputTests` (1 test)
  - 60 authenticated sequential requests across `/api/health/`, `/api/patients/`, `/api/scans/`, `/api/dose/analytics/`, `/api/alerts/`, `/api/qr/dashboard/`.
- `dose_monitoring.tests.DoseRangeClassificationTests` (2 tests)
  - Percentage-based dose classification and independent CTDIvol & DLP evaluation, scan types, age groups, and DRL threshold audit/permissions.
- `dose_monitoring.tests.VATrackDatasetAndEDRLTests` (2 tests)
  - VATrack 2023 age/weight class mapping, Table 1 EDRL evaluation, and multistep CSV ingestion/analytics aggregation.
- `qr_records.tests.QRPatientRecordsAPITests` (3 tests)
  - Automatic PII-free QR generation on patient creation, revocation/regeneration/expiry/access logs, and role-scoped QR verification.
- `scans.tests.CTDoseSystemAPITests` (8 tests)
  - Head CT demo exceedance alert generation, notifications, login/logout token blacklisting, public registration privilege safety, audit logs on scan/DRL edits, duplicate/negative scan checks, PDF report & analytics endpoints, and alert acknowledge/review/close workflow.

## 3. Environment & Coverage Scope

- Executed suites cover Django backend unit/API/RBAC/input-validation tests, VATrack 2023 EDRL & multi-level dose classification tests, Smart Audio/Voice & Escalation tests, QR record tests, concurrent multi-endpoint API load benchmarking, Web UI/validation tests (`vitest` + `@testing-library/react`), Web TypeScript/Vite production build, and Mobile TypeScript type checking.
- Note: External Selenium/Appium E2E suites referenced in the uploaded spreadsheet template target separate browser/Android runners not installed in this environment.
