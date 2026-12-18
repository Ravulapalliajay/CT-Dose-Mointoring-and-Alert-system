# CT Dose Monitoring and Alert System — Verified Test Results

**Executed:** 2026-12-18 (Windows 11 local verification)  
**GitHub Actions Workflow:** [`.github/workflows/ci.yml`](../.github/workflows/ci.yml)

| Suite | Command | Passed | Failed | Duration | Status |
|---|---|---:|---:|---:|---|
| Backend API, Dose Range, VATrack & QR Tests | `python manage.py test --verbosity=2` | 15 | 0 | 94.292s | PASS |
| Web App Unit & UI Tests (Vitest) | `npm test` | 3 | 0 | 8.92s | PASS |
| Web App Typecheck & Production Build | `npm run build` (`tsc --noEmit && vite build`) | 1 build | 0 | 17.02s | PASS |
| Mobile App TypeScript Check | `npm run typecheck` (`tsc --noEmit`) | 1 check | 0 | — | PASS |

## Backend Test Cases (`15/15` Passed)
- `dose_monitoring.tests.DoseRangeClassificationTests.test_percentage_classification_cases_1_to_7` — Normal (`<=100%`), Warning (`>100%–150%`), Critical (`>150%`), separate CTDIvol Warning + Normal DLP, separate DLP Critical + Normal CTDIvol, missing DRL (`NO_REFERENCE`), negative dose rejection (`400`)
- `dose_monitoring.tests.DoseRangeClassificationTests.test_scan_types_age_groups_alerts_history_and_threshold_permissions` — Scan-type/age-group DRLs, non-admin `403` threshold protection, `REVIEWED` alert transition, patient history comments, audited settings update, dashboard KPIs
- `dose_monitoring.tests.VATrackDatasetAndEDRLTests.test_csv_import_aggregates_multistep_protocols_and_feeds_analytics`
- `dose_monitoring.tests.VATrackDatasetAndEDRLTests.test_table1_edrl_age_and_weight_classification`
- `qr_records.tests.QRPatientRecordsAPITests` (3 tests) — Auto-QR generation without PII, revoke/regenerate/expiry/access logs, role-scoped verify & unauthorized blocking
- `scans.tests.CTDoseSystemAPITests` (8 tests) — Registration security, login/logout JWT blacklist, viewer RBAC, scan validation & duplicate guard, Head CT warning/notifications, acknowledge/review/close alert workflow, audited corrections & delete block, 6 PDF reports & analytics

## Web App Unit Tests (`3/3` Passed)
- `src/__tests__/App.test.tsx` — Login form accessibility & password toggle, `StatusBadge` (`NORMAL`, `WARNING`, `CRITICAL`, `NO REFERENCE`, `NEW`, `REVIEWED`), one-click demo login controls

## Note on Attached Workbook
The attached Excel workbook (`Master Dashboard`, `Selenium - Website Tests`, `Appium - Android Tests`, `Unit Tests - API`, `Validation Tests`, `Load Testing - Performance`) describes an unrelated **`HyperDetectAI`** YOLOv8 / Express / Android app (`com.hyperdetect.ai.MainActivity`, `YOLOv8n.tflite`, `Express middleware router`, `Helmet`) with pre-filled `2026-08-26` timestamps, rather than executable CT Dose tests.
