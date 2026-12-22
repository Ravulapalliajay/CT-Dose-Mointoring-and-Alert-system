export type UserRole = "ADMIN" | "DOCTOR" | "TECHNICIAN" | "VIEWER";

export interface User {
  id: number;
  email: string;
  first_name: string;
  last_name: string;
  full_name: string;
  role: UserRole;
  hospital?: number | null;
  hospital_name?: string;
  department?: number | null;
  department_name?: string;
  phone?: string;
  employee_id?: string;
  is_active: boolean;
  expo_push_token?: string;
  notification_preferences?: {
    in_app: boolean;
    email: boolean;
    push: boolean;
    critical_only: boolean;
  };
}

export interface Department {
  id: number;
  hospital: number;
  name: string;
  code: string;
  floor_or_wing?: string;
  is_active: boolean;
}

export interface Doctor {
  id: number;
  user?: number | null;
  hospital: number;
  department?: number | null;
  doctor_code: string;
  full_name: string;
  specialization: string;
  email?: string;
}

export interface Patient {
  id: number;
  patient_id: string;
  full_name: string;
  date_of_birth?: string | null;
  age?: number | null;
  sex: string;
  contact_phone?: string;
  hospital_registration_number: string;
  hospital: number;
  department?: number | null;
  department_name?: string;
  referring_doctor?: number | null;
  referring_doctor_name?: string;
  registration_date: string;
  total_scans: number;
  cumulative_ctdivol: number;
  cumulative_dlp: number;
  active_alerts_count: number;
}

export interface CTScanner {
  id: number;
  scanner_code: string;
  name: string;
  manufacturer: string;
  model_name?: string;
  serial_number: string;
  hospital?: number;
  hospital_name?: string;
  department?: number | null;
  department_name?: string;
  location?: string;
  installation_date?: string | null;
  is_active: boolean;
  status_display?: string;
  total_scans?: number;
  last_data_received?: string | null;
}

export interface ScanProtocol {
  id: number;
  protocol_code: string;
  name: string;
  scan_type: string;
  body_region: string;
  patient_group: "ADULT" | "PEDIATRIC";
  default_phases: number;
}

export interface CTScan {
  id: number;
  scan_id: string;
  patient: number;
  patient_code: string;
  patient_name: string;
  department?: number | null;
  department_name?: string;
  scanner: number;
  scanner_name: string;
  scanner_model?: string;
  scanner_manufacturer: string;
  protocol?: number | null;
  protocol_display: string;
  scan_date: string;
  scan_time: string;
  scan_type: string;
  body_region: string;
  age_class?: string;
  patient_group: "ADULT" | "PEDIATRIC";
  ctdivol: string | number;
  dlp: string | number;
  dlp_source: string;
  ctdivol_status?: "NORMAL" | "WARNING" | "HIGH_PRIORITY" | "CRITICAL" | "NO_REFERENCE";
  dlp_status?: "NORMAL" | "WARNING" | "HIGH_PRIORITY" | "CRITICAL" | "NO_REFERENCE";
  dose_classification?: "NORMAL" | "WARNING" | "HIGH_PRIORITY" | "CRITICAL" | "NO_REFERENCE";
  number_of_phases: number;
  referring_doctor?: number | null;
  referring_doctor_name?: string;
  technician_name?: string;
  notes?: string;
  is_corrected: boolean;
  correction_reason?: string;
  alert_info?: {
    has_alert: boolean;
    id?: number;
    alert_id?: string;
    category: string;
    status: string;
    status_label?: string;
    trigger_reason?: string;
  };
  drl_comparison?: {
    category: string;
    ctdivol_status?: string;
    dlp_status?: string;
    ctdivol_percent_of_ref?: number | null;
    dlp_percent_of_ref?: number | null;
    warning_percentage?: number | null;
    critical_percentage?: number | null;
    reference_level_name?: string | null;
    base_ctdivol_reference?: number | null;
    base_dlp_reference?: number | null;
    ctdivol_warning?: number | null;
    ctdivol_critical?: number | null;
    dlp_warning?: number | null;
    dlp_critical?: number | null;
    trigger_reason?: string;
  };
}

export interface DoseAlert {
  id: number;
  alert_id: string;
  scan: number;
  scan_code: string;
  scan_type: string;
  scan_date: string;
  scanner_id?: number;
  scanner_code?: string;
  scanner_name?: string;
  scanner_model?: string;
  department_id?: number | null;
  department_name?: string;
  patient: number;
  patient_code: string;
  patient_name: string;
  recorded_ctdivol: string | number;
  recorded_dlp: string | number;
  reference_ctdivol?: string | number | null;
  reference_dlp?: string | number | null;
  category: "NORMAL" | "WARNING" | "HIGH_PRIORITY" | "CRITICAL";
  ctdivol_status?: string;
  dlp_status?: string;
  status: "NEW" | "OPEN" | "ACKNOWLEDGED" | "UNDER_REVIEW" | "REVIEWED" | "CLOSED";
  status_label?: string;
  acknowledged_by_name?: string | null;
  acknowledged_at?: string | null;
  reviewed_by_name?: string | null;
  reviewed_at?: string | null;
  closed_by_name?: string | null;
  closed_at?: string | null;
  closure_reason?: string;
  escalation_due_at?: string | null;
  escalated_at?: string | null;
  escalation_count?: number;
  escalated_to?: number | null;
  escalated_to_name?: string | null;
  trigger_reason: string;
  assignments?: Array<{
    id: number;
    assigned_doctor: number;
    assigned_doctor_name: string;
    is_active: boolean;
  }>;
  reviews?: Array<{
    id: number;
    reviewer_name: string;
    review_status: string;
    comments: string;
    reviewed_at: string;
  }>;
  created_at: string;
}

export interface NotificationItem {
  id: number;
  alert?: number | null;
  title: string;
  message: string;
  channel: string;
  is_read: boolean;
  created_at: string;
}

export interface DoseReferenceLevel {
  id: number;
  hospital: number;
  name: string;
  scan_type: string;
  body_region: string;
  patient_group: "ADULT" | "PEDIATRIC";
  age_group?: string;
  weight_group?: string;
  protocol?: number | null;
  protocol_name?: string | null;
  scanner?: number | null;
  scanner_name?: string | null;
  ctdivol_reference?: string | number | null;
  dlp_reference?: string | number | null;
  warning_percentage?: string | number;
  high_priority_percentage?: string | number | null;
  critical_percentage?: string | number;
  use_percentage_thresholds?: boolean;
  ctdivol_warning: string | number | null;
  ctdivol_high_priority?: string | number | null;
  ctdivol_critical: string | number | null;
  dlp_warning: string | number | null;
  dlp_high_priority?: string | number | null;
  dlp_critical: string | number | null;
  clinical_guidance_source: string;
  updated_by_name?: string | null;
  updated_at?: string;
  is_active: boolean;
}

export interface HospitalSettings {
  id: number;
  name: string;
  code: string;
  address: string;
  city: string;
  state: string;
  phone: string;
  email: string;
  notification_settings: Record<string, boolean>;
  security_settings: Record<string, unknown>;
  report_settings: Record<string, unknown>;
  dose_threshold_settings?: {
    warning_percentage: number;
    high_priority_percentage?: number | null;
    critical_percentage: number;
    disclaimer?: string;
  };
  audio_alarm_settings?: AudioAlarmSettings;
}

export interface AudioAlarmSettings {
  enabled: boolean;
  volume: number;
  play_on_warning: boolean;
  play_on_high_priority: boolean;
  play_on_critical: boolean;
  voice_announcements_enabled: boolean;
  high_priority_repeat_seconds: number;
  critical_repeat_seconds: number;
  snooze_minutes: number;
  escalation_minutes: number;
}

export interface AlarmEvent {
  id: number;
  alert?: number | null;
  alert_code?: string | null;
  patient_code?: string | null;
  scanner_code?: string | null;
  event_type: string;
  severity: "NORMAL" | "WARNING" | "HIGH_PRIORITY" | "CRITICAL";
  actor?: number | null;
  actor_name: string;
  actor_email?: string | null;
  snoozed_until?: string | null;
  details: string;
  created_at: string;
}

export interface PatientQRCode {
  id: number;
  patient: number;
  patient_code: string;
  patient_name: string;
  hospital_name?: string;
  department_name?: string;
  qr_identifier: string;
  status: "ACTIVE" | "REVOKED" | "EXPIRED";
  created_by?: number | null;
  created_by_name?: string;
  revoked_by?: number | null;
  revoked_by_name?: string;
  created_at: string;
  updated_at: string;
  revoked_at?: string | null;
  expires_at?: string | null;
}

export interface QRAccessLog {
  id: number;
  patient_qr?: number | null;
  patient_code?: string | null;
  patient_name?: string | null;
  qr_status?: string | null;
  accessed_by?: number | null;
  accessed_by_name: string;
  accessed_by_role?: string | null;
  access_time: string;
  access_status: "SUCCESS" | "INVALID" | "REVOKED" | "EXPIRED" | "UNAUTHORIZED";
  action: "GENERATE" | "VERIFY" | "REVOKE" | "REGENERATE" | "VIEW";
  details: string;
  ip_address?: string | null;
}

export interface QRVerifyResponse {
  qr_status: string;
  qr_id: number;
  qr_created_at: string;
  patient: {
    id: number;
    patient_id: string;
    full_name: string;
    hospital_registration_number: string;
    registration_date: string;
    department_name?: string | null;
    referring_doctor_name?: string | null;
  };
  latest_scan: CTScan | null;
  scans: CTScan[];
  dose_monitoring: {
    total_scans: number;
    cumulative_ctdivol: number;
    cumulative_dlp: number;
    average_ctdivol: number;
    average_dlp: number;
    alerts: DoseAlert[];
    active_alerts_count: number;
  };
  additional: {
    assigned_doctor: string;
    scan_history_count: number;
    report_available: boolean;
    patient_report_endpoint: string;
    clinical_review_status: string;
  };
}


