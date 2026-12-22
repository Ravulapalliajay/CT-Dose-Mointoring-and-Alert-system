import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  BellRing,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  MessageSquarePlus,
  Search,
  ShieldAlert,
  UserCheck,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useAlarm } from "../context/AlarmContext";
import api from "../services/api";
import { formatEscalationCountdown } from "../components/EmergencyAlertOverlay";
import ModalDialog from "../components/ModalDialog";
import StatusBadge from "../components/StatusBadge";
import {
  AlarmEvent,
  CTScanner,
  Department,
  Doctor,
  DoseAlert,
} from "../types";

export default function AlertsPage() {
  const { user } = useAuth();
  const {
    config: alarmCfg,
    muted,
    snoozedUntil,
    criticalCount,
    highPriorityCount,
    warningCount,
    isRinging,
    isHighPriorityRinging,
    toggleMute,
    snoozeAll,
    escalateNow,
    testSound,
    refreshAlarms,
  } = useAlarm();

  const canAck = Boolean(user && ["ADMIN", "DOCTOR", "TECHNICIAN"].includes(user.role));
  const canReviewOrClose = Boolean(user && ["ADMIN", "DOCTOR"].includes(user.role));

  const [viewMode, setViewMode] = useState<"alerts" | "events">("alerts");
  const [alerts, setAlerts] = useState<DoseAlert[]>([]);
  const [alarmEvents, setAlarmEvents] = useState<AlarmEvent[]>([]);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [deptStats, setDeptStats] = useState<
    Array<{
      department_id: number | null;
      department_name: string;
      total: number;
      warning: number;
      high_priority: number;
      critical: number;
      unacknowledged: number;
    }>
  >([]);
  const [scanners, setScanners] = useState<CTScanner[]>([]);
  const [normalScansCount, setNormalScansCount] = useState(0);

  const [category, setCategory] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [departmentFilter, setDepartmentFilter] = useState("");
  const [scannerFilter, setScannerFilter] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);

  const [selected, setSelected] = useState<DoseAlert | null>(null);
  const [reviewStatus, setReviewStatus] = useState("JUSTIFIED_CLINICAL");
  const [markAlertStatus, setMarkAlertStatus] = useState("REVIEWED");
  const [reviewComment, setReviewComment] = useState("");
  const [assignDoctorId, setAssignDoctorId] = useState("");
  const [closureReason, setClosureReason] = useState("");
  const [actionError, setActionError] = useState("");

  const fetchLookups = useCallback(async () => {
    try {
      const [dRes, deptRes, scanRes, analyticsRes, alarmAnalyticsRes] = await Promise.all([
        api.get("/doctors/", { params: { page_size: 100 } }),
        api.get("/departments/", { params: { page_size: 100 } }),
        api.get("/scanners/", { params: { page_size: 100 } }),
        api.get("/dose/analytics/"),
        api.get("/alerts/analytics/"),
      ]);
      setDoctors(dRes.data.results || []);
      setDepartments(deptRes.data.results || []);
      setScanners(scanRes.data.results || []);
      setNormalScansCount(analyticsRes.data?.kpis?.normal_scans || 0);
      setDeptStats(alarmAnalyticsRes.data?.department_stats || []);
    } catch {
      // Ignore optional lookup errors
    }
  }, []);

  const fetchAlerts = useCallback(async () => {
    setLoading(true);
    try {
      const params: Record<string, string | number> = { page_size: 100 };
      if (category) params.category = category;
      if (statusFilter) params.status = statusFilter;
      if (departmentFilter) params.department = departmentFilter;
      if (scannerFilter) params.scanner = scannerFilter;
      if (dateFrom) params.date_from = dateFrom;
      if (dateTo) params.date_to = dateTo;
      if (search.trim()) params.search = search.trim();

      const [aRes, eRes] = await Promise.all([
        api.get("/alerts/", { params }),
        api.get("/alerts/alarm-events/"),
      ]);
      setAlerts(aRes.data.results || []);
      setAlarmEvents(eRes.data || []);
    } finally {
      setLoading(false);
    }
  }, [
    category,
    statusFilter,
    departmentFilter,
    scannerFilter,
    dateFrom,
    dateTo,
    search,
  ]);

  useEffect(() => {
    fetchLookups();
  }, [fetchLookups]);

  useEffect(() => {
    fetchAlerts();
  }, [fetchAlerts]);

  const reloadSelected = async (id: number) => {
    const res = await api.get<DoseAlert>(`/alerts/${id}/`);
    setSelected(res.data);
    await Promise.all([fetchAlerts(), refreshAlarms()]);
  };

  const handleAcknowledge = async (id: number) => {
    setActionError("");
    try {
      await api.patch(`/alerts/${id}/acknowledge/`, {
        notes: "Acknowledged in Advanced Alert Center.",
      });
      if (selected?.id === id) await reloadSelected(id);
      else await Promise.all([fetchAlerts(), refreshAlarms()]);
    } catch (err: any) {
      setActionError(err.response?.data?.message || "Could not acknowledge alert.");
    }
  };

  const handleEscalate = async (id: number) => {
    setActionError("");
    try {
      await escalateNow(id);
      if (selected?.id === id) await reloadSelected(id);
      else await Promise.all([fetchAlerts(), fetchLookups()]);
    } catch (err: any) {
      setActionError(err.response?.data?.detail || "Could not escalate alert.");
    }
  };

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || !assignDoctorId) return;
    setActionError("");
    try {
      await api.post(`/alerts/${selected.id}/assign/`, {
        assigned_doctor: Number(assignDoctorId),
      });
      setAssignDoctorId("");
      await reloadSelected(selected.id);
    } catch (err: any) {
      setActionError(err.response?.data?.detail || "Could not assign doctor.");
    }
  };

  const handleAddReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setActionError("");
    try {
      await api.post(`/alerts/${selected.id}/review/`, {
        review_status: reviewStatus,
        alert_status: markAlertStatus,
        comments: reviewComment,
      });
      setReviewComment("");
      await reloadSelected(selected.id);
    } catch (err: any) {
      setActionError(err.response?.data?.detail || "Failed to add clinical review.");
    }
  };

  const handleSetStatus = async (targetStatus: string) => {
    if (!selected) return;
    setActionError("");
    try {
      await api.post(`/alerts/${selected.id}/set-status/`, { status: targetStatus });
      await reloadSelected(selected.id);
    } catch (err: any) {
      setActionError(err.response?.data?.detail || "Could not update alert status.");
    }
  };

  const handleCloseAlert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setActionError("");
    try {
      await api.post(`/alerts/${selected.id}/close/`, {
        closure_reason: closureReason,
      });
      setClosureReason("");
      await reloadSelected(selected.id);
    } catch (err: any) {
      setActionError(err.response?.data?.detail || "Closure reason is required.");
    }
  };

  const isSnoozedNow = Boolean(snoozedUntil && Date.now() < snoozedUntil);

  return (
    <div className="space-y-5">
      {/* 4-Level Classification Summary & Smart Audio/Voice Alarm Panel */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold uppercase text-emerald-800">
            <span>Green &ndash; Normal Dose</span>
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="mt-2 text-2xl font-bold text-emerald-900">{normalScansCount}</div>
          <div className="mt-1 text-xs text-emerald-700">Within DRL &mdash; silent</div>
        </div>

        <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold uppercase text-amber-900">
            <span>Yellow &ndash; Warning</span>
            <BellRing className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="mt-2 text-2xl font-bold text-amber-950">{warningCount}</div>
          <div className="mt-1 text-xs text-amber-800">2 electronic beeps &bull; Active</div>
        </div>

        <div className="rounded-xl border border-orange-300 bg-orange-50/90 p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold uppercase text-orange-900">
            <span>Orange &ndash; High Priority</span>
            <AlertTriangle
              className={`h-4 w-4 ${isHighPriorityRinging ? "animate-pulse text-orange-600" : ""}`}
              aria-hidden="true"
            />
          </div>
          <div className="mt-2 text-2xl font-bold text-orange-950">{highPriorityCount}</div>
          <div className="mt-1 text-xs text-orange-800">Repeating tone + voice</div>
        </div>

        <div className="rounded-xl border border-rose-200 bg-rose-50/80 p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold uppercase text-rose-800">
            <span>Red &ndash; Critical</span>
            <ShieldAlert
              className={`h-4 w-4 ${isRinging ? "animate-pulse" : ""}`}
              aria-hidden="true"
            />
          </div>
          <div className="mt-2 text-2xl font-bold text-rose-900">{criticalCount}</div>
          <div className="mt-1 text-xs text-rose-700">Emergency siren + full-screen</div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold uppercase text-[#0F2942]">
            <span>Audio &amp; Voice Controls</span>
            {muted ? (
              <VolumeX className="h-4 w-4 text-slate-500" aria-hidden="true" />
            ) : (
              <Volume2 className="h-4 w-4 text-[#1D6FA5]" aria-hidden="true" />
            )}
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={toggleMute}
              className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-100"
            >
              {muted ? "Unmute" : "Mute"}
            </button>
            <button
              type="button"
              onClick={() => snoozeAll(alarmCfg.snooze_minutes || 5)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-100"
            >
              <Clock className="h-3 w-3" aria-hidden="true" />
              <span>Snooze {alarmCfg.snooze_minutes || 5}m</span>
            </button>
            <button
              type="button"
              onClick={() => testSound("WARNING")}
              className="rounded-lg border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-100"
            >
              Test Warning
            </button>
            <button
              type="button"
              onClick={() => testSound("HIGH_PRIORITY")}
              className="rounded-lg border border-orange-300 bg-orange-50 px-2 py-1 text-[11px] font-semibold text-orange-900 hover:bg-orange-100"
            >
              Test High
            </button>
            <button
              type="button"
              onClick={() => testSound("CRITICAL")}
              className="rounded-lg border border-rose-300 bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-800 hover:bg-rose-100"
            >
              Test Critical
            </button>
            <button
              type="button"
              onClick={() => testSound("VOICE")}
              className="rounded-lg border border-sky-300 bg-sky-50 px-2 py-1 text-[11px] font-semibold text-[#0F2942] hover:bg-sky-100"
            >
              Test Voice
            </button>
          </div>
          <div className="mt-2 text-[11px] text-slate-500">
            Status:{" "}
            <strong>
              {!alarmCfg.enabled
                ? "Disabled in Settings"
                : muted
                ? "Muted (alerts preserved)"
                : isSnoozedNow
                ? "Snoozed"
                : isRinging
                ? "Ringing Critical Siren"
                : isHighPriorityRinging
                ? "Ringing High-Priority Tone"
                : "Armed & Monitoring"}
            </strong>{" "}
            &bull; Vol {Math.round((alarmCfg.volume ?? 0.75) * 100)}%
          </div>
        </div>
      </div>

      {deptStats.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="mb-2.5 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#0F2942]">
            <Building2 className="h-4 w-4 text-[#1D6FA5]" aria-hidden="true" />
            <span>Department-Wise Alert Summary (Click to Filter)</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {deptStats.map((d) => {
              const isSelected = Boolean(d.department_id && departmentFilter === String(d.department_id));
              return (
                <button
                  key={d.department_name}
                  type="button"
                  onClick={() =>
                    setDepartmentFilter((prev) =>
                      d.department_id && prev === String(d.department_id)
                        ? ""
                        : d.department_id
                        ? String(d.department_id)
                        : ""
                    )
                  }
                  className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs transition ${
                    isSelected
                      ? "border-[#1D6FA5] bg-sky-50 text-[#0F2942] ring-1 ring-[#1D6FA5]"
                      : "border-slate-200 bg-[#F8FAFC] text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  <span className="font-semibold">{d.department_name}</span>
                  <span className="rounded bg-amber-100 px-1.5 py-0.5 font-semibold text-amber-900">
                    W:{d.warning}
                  </span>
                  <span className="rounded bg-orange-100 px-1.5 py-0.5 font-semibold text-orange-900">
                    H:{d.high_priority}
                  </span>
                  <span className="rounded bg-rose-100 px-1.5 py-0.5 font-semibold text-rose-900">
                    C:{d.critical}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Filters & Mode Toggle */}
      <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-lg border border-slate-200 bg-[#F4F6F8] p-1">
            <button
              type="button"
              onClick={() => setViewMode("alerts")}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
                viewMode === "alerts"
                  ? "bg-[#0F2942] text-white"
                  : "text-slate-700 hover:bg-white"
              }`}
            >
              Alerts &amp; Clinical Review ({alerts.length})
            </button>
            <button
              type="button"
              onClick={() => setViewMode("events")}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
                viewMode === "events"
                  ? "bg-[#0F2942] text-white"
                  : "text-slate-700 hover:bg-white"
              }`}
            >
              Alarm Events &amp; Acknowledgments ({alarmEvents.length})
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setSearch("");
              setCategory("");
              setStatusFilter("");
              setDepartmentFilter("");
              setScannerFilter("");
              setDateFrom("");
              setDateTo("");
            }}
            className="text-xs font-semibold text-[#1D6FA5] hover:underline"
          >
            Reset Filters
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search Patient ID, Alert ID, Scan ID..."
              aria-label="Search alerts by Patient ID or Alert ID"
              className="min-h-[42px] w-full rounded-lg border border-slate-300 pl-9 pr-3 text-sm"
            />
          </div>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            aria-label="Filter by dose classification"
            className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-3 text-sm"
          >
            <option value="">All Classifications</option>
            <option value="WARNING">Yellow - Warning</option>
            <option value="HIGH_PRIORITY">Orange - High Priority</option>
            <option value="CRITICAL">Red - Critical</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter by alert status"
            className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-3 text-sm"
          >
            <option value="">All Statuses</option>
            <option value="NEW">New</option>
            <option value="ACKNOWLEDGED">Acknowledged</option>
            <option value="UNDER_REVIEW">Under Review</option>
            <option value="REVIEWED">Reviewed</option>
            <option value="CLOSED">Closed</option>
          </select>
          <select
            value={departmentFilter}
            onChange={(e) => setDepartmentFilter(e.target.value)}
            aria-label="Filter by department"
            className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-3 text-sm"
          >
            <option value="">All Departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          <select
            value={scannerFilter}
            onChange={(e) => setScannerFilter(e.target.value)}
            aria-label="Filter by CT scanner"
            className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-3 text-sm"
          >
            <option value="">All Scanners</option>
            {scanners.map((s) => (
              <option key={s.id} value={s.id}>
                {s.scanner_code} &mdash; {s.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
          <label className="flex items-center gap-2">
            <span className="font-medium">Scan Date From:</span>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm text-slate-800"
            />
          </label>
          <label className="flex items-center gap-2">
            <span className="font-medium">To:</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm text-slate-800"
            />
          </label>
        </div>
      </div>

      {viewMode === "alerts" ? (
        <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="table-wrapper" tabIndex={0} role="region" aria-label="Radiation dose alerts">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#0F2942] text-xs uppercase text-white">
                <tr>
                  <th className="px-4 py-3">Alert ID &amp; Created</th>
                  <th className="px-4 py-3">Patient / Scanner / Scan</th>
                  <th className="px-4 py-3">CTDIvol &amp; DLP vs Ref</th>
                  <th className="px-4 py-3">Classification</th>
                  <th className="px-4 py-3">Status &amp; Acknowledgment</th>
                  <th className="px-4 py-3">Assigned Staff</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="p-6 text-center text-slate-500">
                      Loading alerts...
                    </td>
                  </tr>
                ) : alerts.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-6 text-center text-slate-500">
                      No dose review alerts match the current filters.
                    </td>
                  </tr>
                ) : (
                  alerts.map((a) => {
                    const activeAssign = (a.assignments || []).find((x) => x.is_active);
                    const needsAck = a.status === "OPEN" || a.status === "NEW";
                    return (
                      <tr key={a.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3 font-semibold text-[#0F2942]">
                          <div>{a.alert_id}</div>
                          <div className="text-xs font-normal text-slate-500">
                            {new Date(a.created_at).toLocaleString()}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-[#0F2942]">
                            {a.patient_code} &bull; {a.scan_code}
                          </div>
                          <div className="text-xs text-slate-600">
                            {a.scanner_code || a.scanner_name} ({a.department_name || "Radiology"})
                          </div>
                          <div className="text-xs text-slate-500">{a.scan_type}</div>
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <div>
                            CTDIvol: <strong>{a.recorded_ctdivol}</strong> / {a.reference_ctdivol || "N/A"} mGy{" "}
                            {a.ctdivol_status && (
                              <span className="font-semibold text-slate-600">({a.ctdivol_status})</span>
                            )}
                          </div>
                          <div>
                            DLP: <strong className="text-[#1D6FA5]">{a.recorded_dlp}</strong> /{" "}
                            {a.reference_dlp || "N/A"} mGy·cm{" "}
                            {a.dlp_status && (
                              <span className="font-semibold text-slate-600">({a.dlp_status})</span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge value={a.category} />
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <StatusBadge value={a.status_label || a.status} />
                          {a.acknowledged_by_name && (
                            <div className="mt-1 text-[11px] text-slate-600">
                              Ack: <strong>{a.acknowledged_by_name}</strong>
                              {a.acknowledged_at
                                ? ` (${new Date(a.acknowledged_at).toLocaleString()})`
                                : ""}
                            </div>
                          )}
                          {needsAck && a.escalation_due_at && (
                            <div className="mt-1 text-[11px] font-semibold text-orange-800">
                              {a.escalated_at
                                ? `Escalated (${a.escalation_count || 1}) to ${
                                    a.escalated_to_name || "Supervisor"
                                  }`
                                : `Escalates in ${formatEscalationCountdown(a.escalation_due_at)}`}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-700">
                          <div>{activeAssign?.assigned_doctor_name || "Unassigned"}</div>
                          {a.reviewed_by_name && (
                            <div className="text-[11px] text-slate-500">
                              Reviewed: {a.reviewed_by_name}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {canAck && needsAck && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleAcknowledge(a.id)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-xs font-semibold text-[#0F2942] hover:bg-sky-100"
                                >
                                  <Check className="h-3.5 w-3.5" />
                                  <span>Acknowledge</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleEscalate(a.id)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-orange-200 bg-orange-50 px-2 py-1.5 text-xs font-semibold text-orange-900 hover:bg-orange-100"
                                >
                                  <ArrowUpRight className="h-3.5 w-3.5" />
                                  <span>Escalate</span>
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setActionError("");
                                setSelected(a);
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-[#1D6FA5] hover:bg-slate-100"
                            >
                              <MessageSquarePlus className="h-3.5 w-3.5" />
                              <span>Review</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="table-wrapper" tabIndex={0} role="region" aria-label="Alarm event log">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#0F2942] text-xs uppercase text-white">
                <tr>
                  <th className="px-4 py-3">Timestamp</th>
                  <th className="px-4 py-3">Event Type</th>
                  <th className="px-4 py-3">Severity</th>
                  <th className="px-4 py-3">Alert / Patient / Scanner</th>
                  <th className="px-4 py-3">Staff Actor</th>
                  <th className="px-4 py-3">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {alarmEvents.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-6 text-center text-slate-500">
                      No alarm events recorded yet.
                    </td>
                  </tr>
                ) : (
                  alarmEvents.map((ev) => (
                    <tr key={ev.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 text-xs text-slate-600">
                        {new Date(ev.created_at).toLocaleString()}
                      </td>
                      <td className="px-4 py-3 font-semibold text-[#0F2942]">
                        {ev.event_type.replaceAll("_", " ")}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge value={ev.severity} />
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700">
                        {ev.alert_code ? (
                          <div>
                            <strong>{ev.alert_code}</strong> &bull; {ev.patient_code} &bull;{" "}
                            {ev.scanner_code}
                          </div>
                        ) : (
                          <span>System Audio Test</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700">
                        {ev.actor_name}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">{ev.details}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ModalDialog
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={`Dose Alert Review — ${selected?.alert_id || ""}`}
        maxWidth="max-w-3xl"
      >
        {selected && (
          <div className="space-y-5">
            {actionError && (
              <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
                {actionError}
              </div>
            )}

            <div className="grid grid-cols-2 gap-4 rounded-xl bg-[#F4F6F8] p-4 sm:grid-cols-4">
              <div>
                <div className="text-xs text-slate-500">Patient / Scan</div>
                <div className="font-semibold text-[#0F2942]">
                  {selected.patient_code} / {selected.scan_code}
                </div>
                <div className="text-[11px] text-slate-500">
                  {selected.scanner_code || selected.scanner_name}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Category / Status</div>
                <div className="mt-1 flex flex-wrap gap-1">
                  <StatusBadge value={selected.category} />
                  <StatusBadge value={selected.status_label || selected.status} />
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">CTDIvol vs Ref</div>
                <div className="font-semibold">
                  {selected.recorded_ctdivol} / {selected.reference_ctdivol || "N/A"} mGy
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">DLP vs Ref</div>
                <div className="font-semibold text-[#1D6FA5]">
                  {selected.recorded_dlp} / {selected.reference_dlp || "N/A"} mGy·cm
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 rounded-lg border border-slate-200 p-3 text-xs text-slate-700 sm:grid-cols-2">
              <div>
                <strong className="text-[#0F2942]">Alert Created: </strong>
                {new Date(selected.created_at).toLocaleString()}
              </div>
              <div>
                <strong className="text-[#0F2942]">Acknowledged: </strong>
                {selected.acknowledged_by_name
                  ? `${selected.acknowledged_by_name} (${new Date(
                      selected.acknowledged_at || ""
                    ).toLocaleString()})`
                  : "Pending acknowledgment"}
              </div>
              <div className="sm:col-span-2">
                <strong className="text-[#0F2942]">Trigger Criteria: </strong>
                {selected.trigger_reason}
              </div>
            </div>

            <div>
              <h2 className="text-sm font-semibold text-[#0F2942]">
                Clinical Review History ({selected.reviews?.length || 0})
              </h2>
              <div className="mt-2 space-y-2">
                {(selected.reviews || []).length === 0 ? (
                  <p className="text-xs text-slate-500">No clinical reviews recorded yet.</p>
                ) : (
                  (selected.reviews || []).map((r) => (
                    <div key={r.id} className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                      <div className="flex justify-between font-semibold text-[#0F2942]">
                        <span>
                          {r.reviewer_name} ({r.review_status.replaceAll("_", " ")})
                        </span>
                        <span className="text-slate-400">
                          {new Date(r.reviewed_at).toLocaleString()}
                        </span>
                      </div>
                      <p className="mt-1 text-slate-700">{r.comments}</p>
                    </div>
                  ))
                )}
              </div>
            </div>

            {canReviewOrClose && (
              <div className="grid grid-cols-1 gap-4 border-t border-slate-200 pt-4 sm:grid-cols-2">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 sm:col-span-2">
                  <span className="text-xs font-semibold text-[#0F2942]">
                    Update Review Workflow Status ({selected.reviewed_by_name ? `Last reviewed by ${selected.reviewed_by_name}` : "Unreviewed"}):
                  </span>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => handleSetStatus("UNDER_REVIEW")}
                      className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-800 hover:bg-indigo-100"
                    >
                      Under Review
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSetStatus("REVIEWED")}
                      className="rounded-lg border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-semibold text-teal-800 hover:bg-teal-100"
                    >
                      Mark Reviewed
                    </button>
                  </div>
                </div>
                <form onSubmit={handleAssign} className="space-y-2 rounded-xl border border-slate-200 p-4">
                  <h3 className="flex items-center gap-1.5 text-sm font-semibold text-[#0F2942]">
                    <UserCheck className="h-4 w-4" />
                    <span>Assign Reviewing Doctor</span>
                  </h3>
                  <select
                    required
                    value={assignDoctorId}
                    onChange={(e) => setAssignDoctorId(e.target.value)}
                    className="min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
                  >
                    <option value="">Select Doctor</option>
                    {doctors.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.full_name} ({d.specialization})
                      </option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    className="min-h-[38px] w-full rounded-lg bg-[#0F2942] text-xs font-semibold text-white hover:bg-[#1D6FA5]"
                  >
                    Assign Alert
                  </button>
                </form>

                <form onSubmit={handleCloseAlert} className="space-y-2 rounded-xl border border-slate-200 p-4">
                  <h3 className="text-sm font-semibold text-[#0F2942]">
                    Close Alert with Documented Reason
                  </h3>
                  <input
                    required
                    value={closureReason}
                    onChange={(e) => setClosureReason(e.target.value)}
                    placeholder="Documented closure reason..."
                    className="min-h-[40px] w-full rounded-lg border border-slate-300 px-3 text-sm"
                  />
                  <button
                    type="submit"
                    disabled={selected.status === "CLOSED"}
                    className="min-h-[38px] w-full rounded-lg bg-slate-800 text-xs font-semibold text-white hover:bg-slate-900 disabled:opacity-50"
                  >
                    {selected.status === "CLOSED" ? "Alert Closed" : "Close Alert"}
                  </button>
                </form>

                <form
                  onSubmit={handleAddReview}
                  className="space-y-3 rounded-xl border border-slate-200 p-4 sm:col-span-2"
                >
                  <h3 className="text-sm font-semibold text-[#0F2942]">Add Clinical Review Comments</h3>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <select
                      value={reviewStatus}
                      onChange={(e) => setReviewStatus(e.target.value)}
                      className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-3 text-sm"
                    >
                      <option value="JUSTIFIED_CLINICAL">Clinically Justified</option>
                      <option value="PROTOCOL_ADJUSTMENT">Protocol Adjustment Recommended</option>
                      <option value="EQUIPMENT_CHECK">Scanner / Physics Check Requested</option>
                      <option value="CLOSED">Review Completed</option>
                    </select>
                    <select
                      value={markAlertStatus}
                      onChange={(e) => setMarkAlertStatus(e.target.value)}
                      aria-label="Alert workflow status after review"
                      className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-3 text-sm"
                    >
                      <option value="UNDER_REVIEW">Status: Under Review</option>
                      <option value="REVIEWED">Status: Reviewed</option>
                    </select>
                    <input
                      required
                      value={reviewComment}
                      onChange={(e) => setReviewComment(e.target.value)}
                      placeholder="Enter clinical review justification or recommendations..."
                      className="min-h-[40px] rounded-lg border border-slate-300 px-3 text-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    className="min-h-[40px] rounded-lg bg-[#1D6FA5] px-5 text-xs font-semibold text-white hover:bg-[#0F2942]"
                  >
                    Submit Clinical Review
                  </button>
                </form>
              </div>
            )}
          </div>
        )}
      </ModalDialog>
    </div>
  );
}
