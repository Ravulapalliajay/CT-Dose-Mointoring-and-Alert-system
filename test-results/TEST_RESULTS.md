# CT Dose Monitoring and Alert System — Verified Test Results

Last updated: **2026-12-18 (IST)**

## 1. Executed Test & Benchmark Summary

| Suite / Category | Command | Outcome | Observed Metrics |
|---|---|---|---|
| **Backend Unit, API, Validation, RBAC & Dose Range Tests** | `.\.venv\Scripts\python.exe manage.py test --verbosity=2` (in `CT-DOSE-BACKEND`) | **PASSED (20/20)** | `Ran 20 tests in 122.826s`, `OK`, exit code `0` |
| **Backend Sequential API Telemetry (inside `APITelemetryAndThroughputTests`)** | Included in `dose_monitoring.test_validation_and_load` | **PASSED** | `60 requests in 2.000s` (`30.0 req/s`, `mean=33.32ms`, `p95=110.76ms`) |
| **Backend Concurrent Load Benchmark** | `.\.venv\Scripts\python.exe manage.py run_load_benchmark --requests 140 --concurrency 8 --json-out "..\test-results\load-benchmark.json"` | **PASSED (140/140)** | `0` errors (`0.0%`), `22.82s`, `6.14 req/s`, `min=1.38ms`, `mean=1271.23ms`, `p50=585.58ms`, `p95=3524.67ms`, `max=3967.08ms` |
| **Web Frontend UI & Validation Tests** | `npm.cmd test` (`vitest run`, in `CT-DOSE-FRONTEND\WEB-APP`) | **PASSED (7/7)** | `Test Files 2 passed (2)`, `Tests 7 passed (7)` in `9.12s` (`App.test.tsx`: 3, `ValidationAndUI.test.tsx`: 4) |
| **Web Frontend TypeScript + Production Build** | `npm.cmd run build` (`tsc --noEmit && vite build`, in `CT-DOSE-FRONTEND\WEB-APP`) | **PASSED** | `2138 modules transformed`, `built in 18.75s`, exit code `0` |
| **Mobile App TypeScript Check** | `npm.cmd run typecheck` (`tsc --noEmit`, in `CT-DOSE-FRONTEND\MOBILE-APP`) | **PASSED** | Exit code `0` |

## 2. Backend Test Coverage Breakdown (20/20 Passing)

- `dose_monitoring.test_validation_and_load.ValidationAndSecurityAPITests` (4 tests)
  - Unauthenticated (`401`) and malformed JWT (`401`) rejection across protected endpoints (`/api/patients/`, `/api/scans/`, `/api/dose/analytics/`, `/api/alerts/`, `/api/qr/dashboard/`, `/api/settings/`).
  - Role-based access control (`403` enforcement for Viewer & Technician vs Admin access).
  - Scan input validation (`400` on negative/zero CTDIvol, negative DLP, `number_of_phases=0`, missing patient/scanner) + DELETE protection (`405` preserving clinical scan history).
  - Parameterized ORM safety against SQLi/XSS search strings and invalid/empty QR token rejection (`400`/`404`).
- `dose_monitoring.test_validation_and_load.APITelemetryAndThroughputTests` (1 test)
  - 60 authenticated sequential requests across `/api/health/`, `/api/patients/`, `/api/scans/`, `/api/dose/analytics/`, `/api/alerts/`, `/api/qr/dashboard/`.
- `dose_monitoring.tests.DoseRangeClassificationTests` (2 tests)
  - Three-level dose classification (Normal / Warning / Critical) and independent CTDIvol & DLP evaluation, scan types, age groups, and DRL threshold audit/permissions.
- `dose_monitoring.tests.VATrackDatasetAndEDRLTests` (2 tests)
  - VATrack 2023 age/weight class mapping, Table 1 EDRL evaluation, and multistep CSV ingestion/analytics aggregation.
- `qr_records.tests.QRPatientRecordsAPITests` (3 tests)
  - Automatic PII-free QR generation on patient creation, revocation/regeneration/expiry/access logs, and role-scoped QR verification.
- `scans.tests.CTDoseSystemAPITests` (8 tests)
  - Head CT demo exceedance alert generation, notifications, login/logout token blacklisting, public registration privilege safety, audit logs on scan/DRL edits, duplicate/negative scan checks, PDF report & analytics endpoints, and alert acknowledge/review/close workflow.

## 3. Note on Uploaded Excel Workbook (`master-report_1500_test_cases_report.xlsx`)

The uploaded 6-sheet Excel workbook (`Master Dashboard`, `Selenium - Website Tests`, `Appium - Android Tests`, `Unit Tests - API`, `Validation Tests`, `Load Testing - Performance`) contains 1,500 pre-filled rows belonging to an unrelated application (`HyperDetectAI`, `com.hyperdetect.ai.MainActivity`, `YOLOv8n.tflite`, `640x640x3` tensors, `CalculateIoU`, `Express middleware router`, `POST /api/detect`, `Pictures/HyperDetectAI`). Furthermore, Selenium, Playwright, and Appium are not installed in this environment. Accordingly, those unrelated `HyperDetectAI` browser/Android rows were not executed or falsely claimed against CT Dose; instead, authentic CT Dose tests were executed across API unit, input/RBAC validation, concurrent API load benchmarking, Web UI/build, and Mobile TypeScript verification.
