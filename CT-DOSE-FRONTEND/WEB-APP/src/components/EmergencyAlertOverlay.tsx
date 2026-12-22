import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  CheckCircle2,
  Clock,
  Eye,
  ShieldAlert,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useAlarm } from "../context/AlarmContext";

export function formatEscalationCountdown(dueIso?: string | null, nowMs?: number): string {
  if (!dueIso) return "Pending";
  const target = new Date(dueIso).getTime();
  if (Number.isNaN(target)) return "Pending";
  const diffSec = Math.max(0, Math.floor((target - (nowMs ?? Date.now())) / 1000));
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export default function EmergencyAlertOverlay() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const {
    config,
    emergencyAlert,
    criticalCount,
    muted,
    snoozedUntil,
    toggleMute,
    snoozeAll,
    acknowledgeAlert,
    dismissEmergencyScreen,
  } = useAlarm();

  const [nowMs, setNowMs] = useState(() => Date.now());
  const canAck = Boolean(user && ["ADMIN", "DOCTOR", "TECHNICIAN"].includes(user.role));

  useEffect(() => {
    if (!emergencyAlert) return;
    const t = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(t);
  }, [emergencyAlert]);

  if (!emergencyAlert) return null;

  const isSnoozed = Boolean(snoozedUntil && nowMs < snoozedUntil);
  const countdown = formatEscalationCountdown(emergencyAlert.escalation_due_at, nowMs);

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="emergency-alert-heading"
      className="fixed inset-0 z-50 flex items-center justify-center bg-rose-950/95 p-4 backdrop-blur-sm animate-in fade-in"
    >
      <div className="w-full max-w-3xl overflow-hidden rounded-2xl border-2 border-rose-400 bg-white shadow-2xl">
        {/* Top Critical Emergency Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 bg-gradient-to-r from-rose-700 via-red-700 to-rose-800 px-6 py-5 text-white">
          <div className="flex items-center gap-4">
            <div className="relative flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-white/15">
              <span
                className="absolute inset-0 animate-ping rounded-full bg-rose-300/40"
                aria-hidden="true"
              />
              <ShieldAlert className="relative h-9 w-9 text-white" aria-hidden="true" />
            </div>
            <div>
              <div className="text-xs font-bold uppercase tracking-widest text-rose-100">
                RED &mdash; CRITICAL EMERGENCY DOSE ALERT ({criticalCount} Active)
              </div>
              <h2 id="emergency-alert-heading" className="mt-0.5 text-xl font-extrabold">
                {emergencyAlert.alert_id} &bull; Immediate Clinical Review Required
              </h2>
            </div>
          </div>

          <div className="rounded-xl border border-white/25 bg-black/25 px-3.5 py-2 text-right text-xs">
            <div className="text-rose-100">
              {emergencyAlert.escalated_at ? "Supervisor Escalated" : "Escalation Countdown"}
            </div>
            <div className="mt-0.5 flex items-center justify-end gap-1.5 font-mono text-base font-bold text-white">
              <Clock className="h-4 w-4" aria-hidden="true" />
              <span>
                {emergencyAlert.escalated_at
                  ? `ESCALATED (${emergencyAlert.escalated_to_name || "Supervisor"})`
                  : countdown}
              </span>
            </div>
          </div>
        </div>

        {/* Clinical Details Grid */}
        <div className="space-y-5 p-6 text-slate-900">
          <div className="grid grid-cols-2 gap-4 rounded-xl border border-rose-200 bg-rose-50/70 p-4 sm:grid-cols-4">
            <div>
              <div className="text-[11px] font-semibold uppercase text-rose-700">Severity</div>
              <div className="mt-1 inline-flex rounded-full bg-rose-700 px-2.5 py-0.5 text-xs font-bold text-white">
                CRITICAL (RED)
              </div>
            </div>
            <div>
              <div className="text-[11px] font-semibold uppercase text-slate-500">Patient ID</div>
              <div className="mt-1 text-base font-bold text-[#0F2942]">
                {emergencyAlert.patient_code}
              </div>
              <div className="text-xs text-slate-600">{emergencyAlert.patient_name}</div>
            </div>
            <div>
              <div className="text-[11px] font-semibold uppercase text-slate-500">Scanner ID</div>
              <div className="mt-1 text-base font-bold text-[#0F2942]">
                {emergencyAlert.scanner_code || emergencyAlert.scanner_name}
              </div>
              <div className="text-xs text-slate-600">{emergencyAlert.scanner_model}</div>
            </div>
            <div>
              <div className="text-[11px] font-semibold uppercase text-slate-500">Department</div>
              <div className="mt-1 text-sm font-bold text-[#0F2942]">
                {emergencyAlert.department_name || "Radiology"}
              </div>
              <div className="text-xs text-slate-600">{emergencyAlert.scan_type}</div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-200 bg-[#F4F6F8] p-4">
              <div className="text-xs font-semibold text-slate-500">Recorded CTDIvol</div>
              <div className="mt-1 text-2xl font-extrabold text-rose-700">
                {emergencyAlert.recorded_ctdivol} mGy
              </div>
              <div className="text-xs text-slate-600">
                Reference: {emergencyAlert.reference_ctdivol || "N/A"} mGy (
                {emergencyAlert.ctdivol_status})
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-[#F4F6F8] p-4">
              <div className="text-xs font-semibold text-slate-500">Recorded DLP</div>
              <div className="mt-1 text-2xl font-extrabold text-rose-700">
                {emergencyAlert.recorded_dlp} mGy·cm
              </div>
              <div className="text-xs text-slate-600">
                Reference: {emergencyAlert.reference_dlp || "N/A"} mGy·cm (
                {emergencyAlert.dlp_status})
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-[#F4F6F8] p-4">
              <div className="text-xs font-semibold text-slate-500">Date &amp; Time</div>
              <div className="mt-1 text-sm font-bold text-[#0F2942]">
                {new Date(emergencyAlert.created_at).toLocaleString()}
              </div>
              <div className="text-xs text-slate-600">Scan: {emergencyAlert.scan_code}</div>
            </div>
          </div>

          <div className="rounded-xl border border-rose-200 bg-white p-4 text-sm">
            <div className="text-xs font-bold uppercase tracking-wider text-rose-700">
              Alert Reason
            </div>
            <p className="mt-1 font-medium text-slate-800">{emergencyAlert.trigger_reason}</p>
            <p className="mt-2 text-xs text-slate-500">
              Clinical Notice: Exceeding a configured Diagnostic Reference Level (DRL) triggers
              mandatory review; it is not proof of patient injury or an unsafe scan.
            </p>
          </div>

          {/* Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4">
            <div className="flex flex-wrap items-center gap-2">
              {canAck && (
                <button
                  type="button"
                  onClick={() => acknowledgeAlert(emergencyAlert.id)}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-emerald-700 px-5 text-sm font-bold text-white shadow-sm hover:bg-emerald-800"
                >
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  <span>Acknowledge Alert</span>
                </button>
              )}
              <button
                type="button"
                onClick={toggleMute}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-100"
              >
                {muted ? (
                  <VolumeX className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Volume2 className="h-4 w-4" aria-hidden="true" />
                )}
                <span>{muted ? "Unmute Siren" : "Mute Siren"}</span>
              </button>
              <button
                type="button"
                onClick={() => snoozeAll(config.snooze_minutes || 5)}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-4 text-sm font-semibold text-amber-950 hover:bg-amber-100"
              >
                <Clock className="h-4 w-4" aria-hidden="true" />
                <span>
                  {isSnoozed ? "Snoozed" : `Snooze ${config.snooze_minutes || 5}m`}
                </span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                dismissEmergencyScreen(emergencyAlert.id);
                navigate("/alerts");
              }}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#0F2942] px-4 text-sm font-semibold text-white hover:bg-[#1D6FA5]"
            >
              <Eye className="h-4 w-4" aria-hidden="true" />
              <span>View Details</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
