import { useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Building2,
  CheckCircle2,
  Clock,
  RefreshCw,
  ShieldAlert,
  TrendingUp,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import api from "../services/api";
import { AlarmEvent, Department } from "../types";

interface AnalyticsSummary {
  total_alarms: number;
  warning_alarms: number;
  high_priority_alarms: number;
  critical_alarms: number;
  acknowledged_alarms: number;
  unacknowledged_alarms: number;
  escalated_alarms: number;
  avg_acknowledgment_minutes: number;
}

interface MonthlyTrendRow {
  month: string;
  total: number;
  warning: number;
  high_priority: number;
  critical: number;
  acknowledged: number;
}

interface DepartmentStatRow {
  department_id: number | null;
  department_name: string;
  total: number;
  warning: number;
  high_priority: number;
  critical: number;
  unacknowledged: number;
}

interface AlarmAnalyticsPayload {
  summary: AnalyticsSummary;
  monthly_trends: MonthlyTrendRow[];
  department_stats: DepartmentStatRow[];
  recent_events: AlarmEvent[];
}

export default function AlarmAnalyticsPage() {
  const [data, setData] = useState<AlarmAnalyticsPayload | null>(null);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [selectedDept, setSelectedDept] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadAnalytics = async (deptId: string = selectedDept) => {
    setLoading(true);
    setError("");
    try {
      const [analyticsRes, deptRes] = await Promise.all([
        api.get("/alerts/analytics/", { params: deptId ? { department: deptId } : {} }),
        api.get("/departments/"),
      ]);
      setData(analyticsRes.data);
      setDepartments(deptRes.data.results || deptRes.data || []);
    } catch {
      setError("Failed to load alarm analytics data from the backend.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAnalytics("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const summary = data?.summary;
  const monthly = data?.monthly_trends || [];
  const deptStats = data?.department_stats || [];
  const recentEvents = data?.recent_events || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div>
          <h2 className="text-xl font-bold text-[#0F2942]">Alarm History &amp; Analytics</h2>
          <p className="mt-1 text-xs text-slate-600">
            Hospital-wide monitoring of Warning, High-Priority, and Critical CT dose review alarms, escalations, and staff acknowledgment response times.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter analytics by department"
            value={selectedDept}
            onChange={(e) => {
              const next = e.target.value;
              setSelectedDept(next);
              loadAnalytics(next);
            }}
            className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-3 text-sm text-[#0F2942]"
          >
            <option value="">All Departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => loadAnalytics(selectedDept)}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}

      {summary && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-slate-500">
              <span>Total Alarms</span>
              <Activity className="h-4 w-4 text-[#1D6FA5]" aria-hidden="true" />
            </div>
            <div className="mt-2 text-2xl font-bold text-[#0F2942]">{summary.total_alarms}</div>
            <div className="mt-1 text-xs text-slate-500">
              Escalated Events: <strong className="text-slate-700">{summary.escalated_alarms}</strong>
            </div>
          </div>

          <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 shadow-sm">
            <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-amber-800">
              <span>Yellow Warning Alarms</span>
              <AlertTriangle className="h-4 w-4 text-amber-600" aria-hidden="true" />
            </div>
            <div className="mt-2 text-2xl font-bold text-amber-900">{summary.warning_alarms}</div>
            <div className="mt-1 text-xs text-amber-800">
              High Priority (Orange): <strong>{summary.high_priority_alarms}</strong>
            </div>
          </div>

          <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-4 shadow-sm">
            <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-rose-800">
              <span>Red Critical Alarms</span>
              <ShieldAlert className="h-4 w-4 text-rose-600" aria-hidden="true" />
            </div>
            <div className="mt-2 text-2xl font-bold text-rose-900">{summary.critical_alarms}</div>
            <div className="mt-1 text-xs text-rose-800">
              Unacknowledged: <strong>{summary.unacknowledged_alarms}</strong>
            </div>
          </div>

          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 shadow-sm">
            <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-emerald-800">
              <span>Avg Acknowledgment Time</span>
              <Clock className="h-4 w-4 text-emerald-700" aria-hidden="true" />
            </div>
            <div className="mt-2 text-2xl font-bold text-emerald-900">
              {summary.avg_acknowledgment_minutes} min
            </div>
            <div className="mt-1 flex items-center gap-1 text-xs text-emerald-800">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Acknowledged: {summary.acknowledged_alarms}</span>
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center gap-2">
            <TrendingUp className="h-5 w-5 text-[#1D6FA5]" aria-hidden="true" />
            <h3 className="text-base font-bold text-[#0F2942]">Monthly Alarm Trends</h3>
          </div>
          {monthly.length === 0 ? (
            <p className="py-12 text-center text-xs text-slate-500">No monthly alarm trend data recorded yet.</p>
          ) : (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={monthly}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Line type="monotone" dataKey="warning" name="Warning" stroke="#D97706" strokeWidth={2} />
                  <Line type="monotone" dataKey="high_priority" name="High Priority" stroke="#EA580C" strokeWidth={2} />
                  <Line type="monotone" dataKey="critical" name="Critical" stroke="#DC2626" strokeWidth={2.5} />
                  <Line type="monotone" dataKey="acknowledged" name="Acknowledged" stroke="#059669" strokeWidth={2} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center gap-2">
            <Building2 className="h-5 w-5 text-[#1D6FA5]" aria-hidden="true" />
            <h3 className="text-base font-bold text-[#0F2942]">Department-Wise Alarm Breakdown</h3>
          </div>
          {deptStats.length === 0 ? (
            <p className="py-12 text-center text-xs text-slate-500">No department-level alarms recorded yet.</p>
          ) : (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={deptStats}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="department_name" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="warning" name="Warning" stackId="a" fill="#F59E0B" />
                  <Bar dataKey="high_priority" name="High Priority" stackId="a" fill="#F97316" />
                  <Bar dataKey="critical" name="Critical" stackId="a" fill="#E11D48" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h3 className="text-base font-bold text-[#0F2942]">Department-Wise Alarm Statistics</h3>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2.5 pr-4 font-semibold">Department</th>
                <th className="px-3 py-2.5 font-semibold">Total Alarms</th>
                <th className="px-3 py-2.5 font-semibold text-amber-700">Warning</th>
                <th className="px-3 py-2.5 font-semibold text-orange-700">High Priority</th>
                <th className="px-3 py-2.5 font-semibold text-rose-700">Critical</th>
                <th className="px-3 py-2.5 font-semibold">Unacknowledged</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {deptStats.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-slate-500">
                    No department statistics available.
                  </td>
                </tr>
              ) : (
                deptStats.map((row) => (
                  <tr key={row.department_name} className="hover:bg-slate-50">
                    <td className="py-2.5 pr-4 font-semibold text-[#0F2942]">{row.department_name}</td>
                    <td className="px-3 py-2.5 font-medium">{row.total}</td>
                    <td className="px-3 py-2.5 font-semibold text-amber-700">{row.warning}</td>
                    <td className="px-3 py-2.5 font-semibold text-orange-700">{row.high_priority}</td>
                    <td className="px-3 py-2.5 font-semibold text-rose-700">{row.critical}</td>
                    <td className="px-3 py-2.5 font-semibold text-slate-800">{row.unacknowledged}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h3 className="text-base font-bold text-[#0F2942]">Recent Alarm &amp; Escalation Event Log</h3>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2.5 pr-4 font-semibold">Event Type</th>
                <th className="px-3 py-2.5 font-semibold">Alert ID</th>
                <th className="px-3 py-2.5 font-semibold">Staff Member</th>
                <th className="px-3 py-2.5 font-semibold">Details</th>
                <th className="px-3 py-2.5 font-semibold">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {recentEvents.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-slate-500">
                    No alarm events logged yet.
                  </td>
                </tr>
              ) : (
                recentEvents.map((ev) => (
                  <tr key={ev.id} className="hover:bg-slate-50">
                    <td className="py-2.5 pr-4">
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-semibold text-[#0F2942]">
                        {ev.event_type}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 font-medium text-[#1D6FA5]">
                      {ev.alert_code || "Global"}
                    </td>
                    <td className="px-3 py-2.5 text-slate-700">{ev.actor_name || "System"}</td>
                    <td className="px-3 py-2.5 text-slate-600">{ev.details || "\u2014"}</td>
                    <td className="px-3 py-2.5 text-slate-500">
                      {new Date(ev.created_at).toLocaleString()}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
