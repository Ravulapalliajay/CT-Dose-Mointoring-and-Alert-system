import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Cpu,
  Gauge,
  Info,
  Radio,
  RefreshCw,
  Scan,
  ShieldAlert,
  Users,
} from "lucide-react";
import { useAlarm } from "../context/AlarmContext";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import api from "../services/api";
import StatusBadge from "../components/StatusBadge";
import { CTScan, Department, DoseAlert } from "../types";

const PIE_COLORS = ["#0F2942", "#1D6FA5", "#38BDF8", "#64748B", "#0EA5E9", "#94A3B8"];

interface AnalyticsPayload {
  kpis: {
    total_patients: number;
    total_scans: number;
    normal_scans: number;
    warning_scans: number;
    critical_scans: number;
    no_reference_scans?: number;
    scans_requiring_review: number;
    active_alerts: number;
    scanner_count: number;
    monthly_scan_count: number;
    avg_ctdivol: number;
    avg_dlp: number;
  };
  dose_threshold_settings?: {
    warning_percentage: number;
    critical_percentage: number;
    disclaimer?: string;
  };
  monthly_activity: Array<{
    month: string;
    scan_count: number;
    alert_count: number;
    avg_ctdivol: number;
    avg_dlp: number;
  }>;
  dose_trends: Array<{
    scan_type: string;
    scan_count: number;
    normal_count: number;
    warning_count: number;
    critical_count: number;
    avg_ctdivol: number;
    avg_dlp: number;
    ref_ctdivol: number | null;
    ref_dlp: number | null;
  }>;
  protocol_comparisons: Array<{
    protocol_name: string;
    scan_type: string;
    scan_count: number;
    normal_count: number;
    warning_count: number;
    critical_count: number;
    avg_ctdivol: number;
    avg_dlp: number;
    ref_ctdivol: number | null;
    ref_dlp: number | null;
  }>;
  scan_categories: Array<{ name: string; value: number; percentage: number }>;
  recent_scans: CTScan[];
  recent_alerts: DoseAlert[];
}

export default function DashboardPage() {
  const { refreshAlarms } = useAlarm();
  const [analytics, setAnalytics] = useState<AnalyticsPayload | null>(null);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [filters, setFilters] = useState({ date_from: "", date_to: "", department: "" });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [liveMonitoring, setLiveMonitoring] = useState(true);
  const [lastSyncedAt, setLastSyncedAt] = useState<string>("");

  const fetchDashboard = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      setError("");
      try {
        const params: Record<string, string> = {};
        if (filters.date_from) params.date_from = filters.date_from;
        if (filters.date_to) params.date_to = filters.date_to;
        if (filters.department) params.department = filters.department;

        const [analyticsRes, deptRes] = await Promise.all([
          api.get<AnalyticsPayload>("/dose/analytics/", { params }),
          api.get<{ results: Department[] }>("/departments/", { params: { page_size: 100 } }),
        ]);
        setAnalytics(analyticsRes.data);
        setDepartments(deptRes.data.results || []);
        setLastSyncedAt(new Date().toLocaleTimeString());
        if (silent) {
          refreshAlarms();
        }
      } catch {
        setError("Failed to load live dashboard analytics from the backend.");
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [filters, refreshAlarms]
  );

  useEffect(() => {
    fetchDashboard(false);
  }, [fetchDashboard]);

  useEffect(() => {
    if (!liveMonitoring) return;
    const timer = setInterval(() => fetchDashboard(true), 10000);
    return () => clearInterval(timer);
  }, [liveMonitoring, fetchDashboard]);

  const kpis = analytics?.kpis;
  const thresholdCfg = analytics?.dose_threshold_settings;
  const warnPct = thresholdCfg?.warning_percentage ?? 100;
  const critPct = thresholdCfg?.critical_percentage ?? 150;

  const cards = [
    { label: "Total CT Scans", value: kpis?.total_scans ?? 0, icon: Scan, accent: "text-[#1D6FA5] bg-sky-50", border: "border-slate-200" },
    { label: `Normal Scans (<= ${warnPct}%)`, value: kpis?.normal_scans ?? 0, icon: CheckCircle2, accent: "text-emerald-700 bg-emerald-50", border: "border-emerald-200" },
    { label: `Warning Scans (${warnPct}%–${critPct}%)`, value: kpis?.warning_scans ?? 0, icon: AlertTriangle, accent: "text-yellow-700 bg-yellow-50", border: "border-yellow-200" },
    { label: `Critical Scans (> ${critPct}%)`, value: kpis?.critical_scans ?? 0, icon: ShieldAlert, accent: "text-rose-700 bg-rose-50", border: "border-rose-200" },
    { label: "Average CTDIvol", value: `${kpis?.avg_ctdivol ?? 0} mGy`, icon: Gauge, accent: "text-[#0F2942] bg-sky-50", border: "border-slate-200" },
    { label: "Average DLP", value: `${kpis?.avg_dlp ?? 0} mGy·cm`, icon: Activity, accent: "text-[#1D6FA5] bg-sky-50", border: "border-slate-200" },
    { label: "Total Registered Patients", value: kpis?.total_patients ?? 0, icon: Users, accent: "text-[#0F2942] bg-slate-100", border: "border-slate-200" },
    { label: "Active Dose Alerts / Scanners", value: `${kpis?.active_alerts ?? 0} / ${kpis?.scanner_count ?? 0}`, icon: Cpu, accent: "text-rose-700 bg-rose-50", border: "border-slate-200" },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
        <div className="flex items-center gap-2.5 text-xs">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-semibold ${
              liveMonitoring
                ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                : "border-slate-300 bg-slate-100 text-slate-600"
            }`}
          >
            <Radio
              className={`h-3.5 w-3.5 ${liveMonitoring ? "animate-pulse text-emerald-600" : ""}`}
              aria-hidden="true"
            />
            <span>{liveMonitoring ? "Live Dose Monitoring (10s Poll)" : "Live Polling Paused"}</span>
          </span>
          {lastSyncedAt && (
            <span className="text-slate-500">Last updated: {lastSyncedAt}</span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setLiveMonitoring((prev) => !prev)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            {liveMonitoring ? "Pause Live Feed" : "Resume Live Feed"}
          </button>
          <button
            type="button"
            onClick={() => fetchDashboard(false)}
            className="inline-flex items-center gap-1 rounded-lg bg-[#1D6FA5] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0F2942]"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Sync Now</span>
          </button>
        </div>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-end gap-4">
          <div>
            <label htmlFor="dash-from" className="mb-1 block text-xs font-semibold text-slate-600">
              From Date
            </label>
            <input
              id="dash-from"
              type="date"
              value={filters.date_from}
              onChange={(e) => setFilters({ ...filters, date_from: e.target.value })}
              className="min-h-[40px] rounded-lg border border-slate-300 px-3 text-sm"
            />
          </div>
          <div>
            <label htmlFor="dash-to" className="mb-1 block text-xs font-semibold text-slate-600">
              To Date
            </label>
            <input
              id="dash-to"
              type="date"
              value={filters.date_to}
              onChange={(e) => setFilters({ ...filters, date_to: e.target.value })}
              className="min-h-[40px] rounded-lg border border-slate-300 px-3 text-sm"
            />
          </div>
          <div>
            <label htmlFor="dash-dept" className="mb-1 block text-xs font-semibold text-slate-600">
              Department
            </label>
            <select
              id="dash-dept"
              value={filters.department}
              onChange={(e) => setFilters({ ...filters, department: e.target.value })}
              className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-3 text-sm"
            >
              <option value="">All Departments</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            onClick={() => setFilters({ date_from: "", date_to: "", department: "" })}
            className="min-h-[40px] rounded-lg border border-slate-300 px-3.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Reset Filters
          </button>
        </div>
      </section>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          {error}
        </div>
      )}

      <div className="flex items-start gap-3 rounded-xl border border-sky-200 bg-[#E8F2FA] p-4 text-xs text-[#0F2942]">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#1D6FA5]" aria-hidden="true" />
        <div>
          <span className="font-semibold">Configurable Dose Classification Guide: </span>
          <span className="font-semibold text-emerald-800">GREEN Normal</span> (&le; {warnPct}% of protocol DRL) •{" "}
          <span className="font-semibold text-yellow-800">YELLOW Warning</span> (&gt; {warnPct}% to {critPct}% of DRL) •{" "}
          <span className="font-semibold text-rose-800">RED Critical</span> (&gt; {critPct}% of DRL). Exceeding a configurable DRL is a signal for clinical/technical review, not proof of patient harm or a medical diagnosis.
        </div>
      </div>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className={`flex items-center justify-between rounded-xl border bg-white p-5 shadow-sm ${card.border}`}
            >
              <div>
                <p className="text-xs font-medium text-slate-500">{card.label}</p>
                <p className="mt-1.5 text-2xl font-bold text-[#0F2942]">
                  {loading ? "—" : card.value}
                </p>
              </div>
              <div className={`flex h-11 w-11 items-center justify-center rounded-xl ${card.accent}`}>
                <Icon className="h-5 w-5" aria-hidden="true" />
              </div>
            </div>
          );
        })}
      </section>

      <section className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-2">
          <h2 className="text-base font-semibold text-[#0F2942]">
            Monthly Dose Trends &amp; Scan Activity (CTDIvol / DLP / Scans)
          </h2>
          <div className="mt-4 h-72">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={analytics?.monthly_activity || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 12 }} />
                <Tooltip />
                <Legend />
                <Line type="monotone" dataKey="avg_dlp" name="Avg DLP (mGy·cm)" stroke="#1D6FA5" strokeWidth={2.5} dot={{ r: 4 }} />
                <Line type="monotone" dataKey="avg_ctdivol" name="Avg CTDIvol (mGy)" stroke="#0F2942" strokeWidth={2.5} dot={{ r: 4 }} />
                <Line type="monotone" dataKey="scan_count" name="CT Scans" stroke="#10B981" strokeWidth={2} dot={{ r: 3 }} />
                <Line type="monotone" dataKey="alert_count" name="Review Alerts" stroke="#E11D48" strokeWidth={2} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-semibold text-[#0F2942]">Scan Categories</h2>
          <div className="mt-4 h-72">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={analytics?.scan_categories || []}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  outerRadius={85}
                  label={({ name, percentage }) => `${name} (${percentage}%)`}
                >
                  {(analytics?.scan_categories || []).map((entry, idx) => (
                    <Cell key={entry.name} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-semibold text-[#0F2942]">
            CTDIvol Chart vs. Reference Level (mGy)
          </h2>
          <div className="mt-4 h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analytics?.dose_trends || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="scan_type" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 12 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="avg_ctdivol" name="Avg CTDIvol (mGy)" fill="#0F2942" radius={[4, 4, 0, 0]} />
                <Bar dataKey="ref_ctdivol" name="Ref CTDIvol (mGy)" fill="#94A3B8" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-semibold text-[#0F2942]">
            DLP Chart vs. Reference Level (mGy·cm)
          </h2>
          <div className="mt-4 h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analytics?.dose_trends || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="scan_type" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 12 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="avg_dlp" name="Avg DLP (mGy·cm)" fill="#1D6FA5" radius={[4, 4, 0, 0]} />
                <Bar dataKey="ref_dlp" name="Ref DLP (mGy·cm)" fill="#CBD5E1" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-semibold text-[#0F2942]">
            Scan-Type Comparison (Normal / Warning / Critical)
          </h2>
          <div className="mt-4 h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analytics?.dose_trends || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="scan_type" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 12 }} allowDecimals={false} />
                <Tooltip />
                <Legend />
                <Bar dataKey="normal_count" stackId="cls" name="Normal" fill="#10B981" />
                <Bar dataKey="warning_count" stackId="cls" name="Warning" fill="#EAB308" />
                <Bar dataKey="critical_count" stackId="cls" name="Critical" fill="#E11D48" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-semibold text-[#0F2942]">
            Protocol-Wise Averages &amp; Classification Counts
          </h2>
          <div className="table-wrapper mt-4 max-h-72 overflow-y-auto" tabIndex={0} role="region" aria-label="Protocol dose averages">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F4F6F8] uppercase text-slate-600">
                <tr>
                  <th className="px-3 py-2">Protocol (Type)</th>
                  <th className="px-3 py-2">Scans</th>
                  <th className="px-3 py-2">Avg CTDIvol</th>
                  <th className="px-3 py-2">Avg DLP</th>
                  <th className="px-3 py-2">N / W / C</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(analytics?.protocol_comparisons || []).map((p) => (
                  <tr key={p.protocol_name}>
                    <td className="px-3 py-2">
                      <div className="font-semibold text-[#0F2942]">{p.protocol_name}</div>
                      <div className="text-[11px] text-slate-500">{p.scan_type}</div>
                    </td>
                    <td className="px-3 py-2">{p.scan_count}</td>
                    <td className="px-3 py-2 font-medium">{p.avg_ctdivol} mGy</td>
                    <td className="px-3 py-2 font-medium text-[#1D6FA5]">{p.avg_dlp} mGy·cm</td>
                    <td className="px-3 py-2 font-semibold">
                      <span className="text-emerald-700">{p.normal_count}</span> /{" "}
                      <span className="text-yellow-700">{p.warning_count}</span> /{" "}
                      <span className="text-rose-700">{p.critical_count}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-base font-semibold text-[#0F2942]">Recent CT Scans</h2>
            <Link to="/scan-history" className="text-xs font-semibold text-[#1D6FA5] hover:underline">
              View All
            </Link>
          </div>
          <div className="table-wrapper" tabIndex={0} role="region" aria-label="Recent CT scans">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#F4F6F8] text-xs uppercase text-slate-600">
                <tr>
                  <th className="px-3 py-2.5">Scan ID</th>
                  <th className="px-3 py-2.5">Patient</th>
                  <th className="px-3 py-2.5">Type</th>
                  <th className="px-3 py-2.5">CTDIvol / DLP</th>
                  <th className="px-3 py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(analytics?.recent_scans || []).map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50">
                    <td className="px-3 py-2.5 font-medium text-[#0F2942]">{s.scan_id}</td>
                    <td className="px-3 py-2.5">{s.patient_code}</td>
                    <td className="px-3 py-2.5">{s.scan_type}</td>
                    <td className="px-3 py-2.5">
                      {s.ctdivol} mGy (<span className="font-semibold">{s.ctdivol_status || "NORMAL"}</span>) /{" "}
                      {s.dlp} mGy·cm (<span className="font-semibold">{s.dlp_status || "NORMAL"}</span>)
                    </td>
                    <td className="px-3 py-2.5">
                      <StatusBadge value={s.dose_classification || s.alert_info?.category || "NORMAL"} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-base font-semibold text-[#0F2942]">Recent Dose Review Alerts</h2>
            <Link to="/alerts" className="text-xs font-semibold text-[#1D6FA5] hover:underline">
              Manage Alerts
            </Link>
          </div>
          <div className="space-y-3">
            {(analytics?.recent_alerts || []).map((a) => (
              <div
                key={a.id}
                className="flex items-start justify-between gap-3 rounded-lg border border-slate-200 bg-[#F4F6F8]/60 p-3.5"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-[#0F2942]">{a.alert_id}</span>
                    <StatusBadge value={a.category} />
                    <StatusBadge value={a.status} />
                  </div>
                  <p className="mt-1 text-xs text-slate-600">
                    Patient {a.patient_code} • {a.scan_type} • CTDIvol {a.recorded_ctdivol} mGy / DLP {a.recorded_dlp} mGy·cm
                  </p>
                  <p className="mt-1 text-xs text-slate-500">{a.trigger_reason}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}

