import React from "react";
import { AlertTriangle, CheckCircle2, Clock, ShieldAlert } from "lucide-react";

const STYLES: Record<string, string> = {
  NORMAL: "bg-emerald-50 text-emerald-800 border-emerald-300",
  WARNING: "bg-yellow-50 text-yellow-900 border-yellow-300",
  HIGH_PRIORITY: "bg-orange-50 text-orange-900 border-orange-300",
  CRITICAL: "bg-rose-50 text-rose-800 border-rose-300",
  NEW: "bg-rose-50 text-rose-800 border-rose-300",
  OPEN: "bg-rose-50 text-rose-800 border-rose-300",
  ACKNOWLEDGED: "bg-sky-50 text-sky-800 border-sky-300",
  UNDER_REVIEW: "bg-indigo-50 text-indigo-800 border-indigo-300",
  REVIEWED: "bg-teal-50 text-teal-800 border-teal-300",
  CLOSED: "bg-slate-100 text-slate-700 border-slate-300",
  NO_REFERENCE: "bg-slate-100 text-slate-600 border-slate-300",
};

export default function StatusBadge({ value }: { value?: string }) {
  const key = (value || "NORMAL").toUpperCase();
  const cls = STYLES[key] || STYLES.NORMAL;

  const Icon =
    key === "CRITICAL" || key === "OPEN" || key === "NEW"
      ? ShieldAlert
      : key === "WARNING" || key === "HIGH_PRIORITY"
      ? AlertTriangle
      : key === "ACKNOWLEDGED" || key === "UNDER_REVIEW"
      ? Clock
      : CheckCircle2;

  const label = key === "OPEN" ? "NEW" : key.replaceAll("_", " ");

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${cls}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

