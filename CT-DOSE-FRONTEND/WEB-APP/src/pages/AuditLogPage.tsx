import React, { useCallback, useEffect, useState } from "react";
import { RefreshCw, Search, ShieldCheck } from "lucide-react";
import api from "../services/api";

interface AuditRecord {
  id: number;
  actor: number | null;
  actor_email: string;
  actor_name: string;
  action: string;
  model_name: string;
  object_id: string;
  summary: string;
  reason?: string;
  ip_address?: string | null;
  created_at: string;
}

const ACTION_OPTIONS = [
  "",
  "LOGIN",
  "LOGOUT",
  "CREATE_PATIENT",
  "UPDATE_PATIENT",
  "CREATE_SCAN",
  "CORRECT_SCAN",
  "GENERATE_ALERT",
  "ACKNOWLEDGE_ALERT",
  "REVIEW_ALERT",
  "CLOSE_ALERT",
  "SETTINGS_UPDATE",
  "DRL_CREATE",
  "DRL_UPDATE",
  "TEST_AUDIO_ALARM",
  "SIMULATE_SCANNER_DATA",
];

export default function AuditLogPage() {
  const [logs, setLogs] = useState<AuditRecord[]>([]);
  const [actionFilter, setActionFilter] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const fetchLogs = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params: Record<string, string | number> = { page_size: 100 };
      if (actionFilter) params.action = actionFilter;
      if (search.trim()) params.search = search.trim();
      const res = await api.get("/audit-logs/", { params });
      setLogs(res.data.results || []);
    } catch {
      setError("Could not load audit trail (Administrator access required).");
    } finally {
      setLoading(false);
    }
  }, [actionFilter, search]);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="h-5 w-5 text-[#1D6FA5]" aria-hidden="true" />
          <div>
            <h2 className="text-base font-semibold text-[#0F2942]">
              System &amp; Clinical Audit Trail
            </h2>
            <p className="text-xs text-slate-500">
              Immutable activity log for logins, patient/scan registration, dose edits, alerts, and admin settings
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={fetchLogs}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Refresh Logs</span>
        </button>
      </div>

      <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-3">
        <div className="relative sm:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by User Email, Record ID, Summary, or Reason..."
            aria-label="Search audit log"
            className="min-h-[42px] w-full rounded-lg border border-slate-300 pl-9 pr-3 text-sm"
          />
        </div>
        <select
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value)}
          aria-label="Filter by audit activity"
          className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-3 text-sm"
        >
          <option value="">All Activities</option>
          {ACTION_OPTIONS.filter(Boolean).map((act) => (
            <option key={act} value={act}>
              {act.replaceAll("_", " ")}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
          {error}
        </div>
      )}

      <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="table-wrapper" tabIndex={0} role="region" aria-label="Audit trail records">
          <table className="w-full text-left text-sm">
            <thead className="bg-[#0F2942] text-xs uppercase text-white">
              <tr>
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3">User ID &amp; Staff</th>
                <th className="px-4 py-3">Activity</th>
                <th className="px-4 py-3">Target Record</th>
                <th className="px-4 py-3">Summary &amp; Reason</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={5} className="p-6 text-center text-slate-500">
                    Loading audit logs...
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-6 text-center text-slate-500">
                    No audit entries match your filters.
                  </td>
                </tr>
              ) : (
                logs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {new Date(log.created_at).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <div className="font-semibold text-[#0F2942]">
                        {log.actor ? `User #${log.actor}` : "System"} &bull; {log.actor_name}
                      </div>
                      <div className="text-slate-500">{log.actor_email || "-"}</div>
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-flex rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-xs font-semibold text-[#0F2942]">
                        {log.action.replaceAll("_", " ")}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs font-medium text-slate-700">
                      {log.model_name}: <strong>{log.object_id}</strong>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700">
                      <div>{log.summary}</div>
                      {log.reason && (
                        <div className="mt-0.5 text-slate-500">Reason: {log.reason}</div>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
