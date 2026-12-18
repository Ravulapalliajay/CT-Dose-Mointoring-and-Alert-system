# Database Design (`ct-dose-monitoring-system`)

The backend uses **14 relational database models** designed for PostgreSQL (`psycopg`) with strict foreign-key integrity, timestamps, and immutable audit trails.

## Models Overview

| # | App | Model | Purpose |
|---|---|---|---|
| 1 | `accounts` | `User` | Custom email-authenticated user with roles (`ADMIN`, `DOCTOR`, `TECHNICIAN`, `VIEWER`), `expo_push_token`, and notification preferences |
| 2 | `accounts` | `Hospital` | Institution profile, report header/footer settings, notification settings, and security settings |
| 3 | `accounts` | `Department` | Clinical departments scoped to a `Hospital` |
| 4 | `accounts` | `Doctor` | Referring/reviewing physician profile linked to `User`, `Hospital`, and `Department` |
| 5 | `patients` | `Patient` | Minimal-PII patient record with auto-generated unique `patient_id` (e.g. `CT001`) and `hospital_registration_number` |
| 6 | `scanners` | `CTScanner` | CT scanner inventory (`scanner_code`, `name`, `manufacturer`, `model_name`, `serial_number`) |
| 7 | `scanners` | `ScanProtocol` | Approved CT protocols (`protocol_code`, `scan_type`, `body_region`, `patient_group`, `default_phases`) |
| 8 | `scans` | `CTScan` | CT dose record (`scan_id`, `ctdivol` in `mGy`, `dlp` in `mGy·cm`, `scan_length_cm`, `dlp_source`, `phase_details`, `is_corrected`, `correction_reason`) |
| 9 | `dose_monitoring` | `DoseReferenceLevel` | Configurable warning & critical DRLs per protocol, scanner, scan type, body region, and patient group |
| 10 | `alerts` | `DoseAlert` | Automated review alerts (`alert_id`, `category`: `NORMAL`/`WARNING`/`CRITICAL`, `status`: `OPEN`/`ACKNOWLEDGED`/`UNDER_REVIEW`/`CLOSED`, `closure_reason`) |
| 11 | `alerts` | `AlertAssignment` | Tracks doctor assignments for dose review alerts |
| 12 | `alerts` | `ClinicalReview` | Doctor/Admin clinical justification and review comments |
| 13 | `notifications` | `Notification` | Privacy-conscious `IN_APP`, `EMAIL`, and `PUSH` notifications with read status and delivery tracking |
| 14 | `audit` | `AuditLog` | Immutable trail of auth events, scan creations/corrections, DRL updates, alert actions, and settings updates |
| 15 | `qr_records` | `PatientQRCode` | Cryptographically random `qr_identifier`, `status` (`ACTIVE`/`REVOKED`/`EXPIRED`), `expires_at`, `revoked_at`, one active QR per patient constraint |
| 16 | `qr_records` | `QRAccessLog` | Tracks QR generation, verification, revocation, regeneration, and unauthorized attempts without logging raw secret tokens |

## Key Constraints & Integrity Rules

- **Unique Identifiers**: `Patient.patient_id`, `Patient.hospital_registration_number`, `CTScan.scan_id`, `DoseAlert.alert_id`, `CTScanner.serial_number`, and `ScanProtocol.protocol_code` are unique.
- **Duplicate Prevention**: `CTScanSerializer` rejects duplicate scan submissions matching the same patient, scanner, scan date, scan time, scan type, CTDIvol, and DLP.
- **Historical Preservation**: `PatientViewSet.destroy`, `CTScanViewSet.destroy`, and `DoseAlertViewSet.destroy` return `405 Method Not Allowed` so clinical history cannot be deleted via ordinary user actions.
- **Dose Units**: `CTDIvol` is stored in `mGy` (`DecimalField(10, 2)`) and `DLP` is stored in `mGy·cm` (`DecimalField(12, 2)`).

