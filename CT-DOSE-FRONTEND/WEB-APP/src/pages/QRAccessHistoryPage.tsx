import React, { useCallback, useEffect, useState } from "react";
import { Search } from "lucide-react";
import api from "../services/api";
import QRSubNav from "../components/QRSubNav";
import { QRAccessLog } from "../types";

export default function QRAccessHistoryPage() {
  const [logs, setLogs] = useState<QRAccessLog[]>([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [actionFilter, setActionFilter] = useState("");
  const [loading, setLoading] = useState(true);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    try {
      const params: Record<string, string | number> = { page_size: 100 };
      if (search.trim()) params.search = search.trim();
      if (statusFilter) params.access_status = statusFilter;
      if (actionFilter) params.action = actionFilter;
      const res = await api.get("/qr/access-history/", { params });
      setLogs(res.data.results || []);
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, actionFilter]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  return (
    <div className="space-y-5">
      <QRSubNav />

      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search Patient ID, user email, or summary..."
            aria-label="Search QR access history"
            className="min-h-[42px] w-full rounded-lg border border-slate-300 pl-9 pr-3 text-sm"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="Filter by access status"
          className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-3 text-sm"
        >
          <option value="">All Access Results</option>
          <option value="SUCCESS">Success</option>
          <option value="REVOKED">Revoked</option>
          <option value="EXPIRED">Expired</option>
          <option value="INVALID">Invalid</option>
          <option value="UNAUTHORIZED">Unauthorized</option>
        </select>
        <select
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value)}
          aria-label="Filter by QR action"
          className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-3 text-sm"
        >
          <option value="">All Actions</option>
          <option value="VERIFY">Verify</option>
          <option value="GENERATE">Generate</option>
          <option value="REGENERATE">Regenerate</option>
          <option value="REVOKE">Revoke</option>
        </select>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="table-wrapper" tabIndex={0} role="region" aria-label="QR access history">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#0F2942] uppercase text-white">
              <tr>
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3">Patient</th>
                <th className="px-4 py-3">Accessed By</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Summary (No Secret Token Logged)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="p-6 text-center text-slate-500">
                    Loading QR access history...
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-6 text-center text-slate-500">
                    No QR access logs found.
                  </td>
                </tr>
              ) : (
                logs.map((l) => (
                  <tr key={l.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 text-slate-500">
                      {new Date(l.access_time).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 font-medium text-[#0F2942]">
                      {l.patient_code ? `${l.patient_code} (${l.patient_name})` : "—"}
                    </td>
                    <td className="px-4 py-3">
                      {l.accessed_by_name} ({l.accessed_by_role || "System"})
                    </td>
                    <td className="px-4 py-3 font-semibold text-[#1D6FA5]">{l.action}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2.5 py-0.5 font-semibold ${
                          l.access_status === "SUCCESS"
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-rose-50 text-rose-700"
                        }`}
                      >
                        {l.access_status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-600">{l.details}</td>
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

