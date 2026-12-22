import React, { useCallback, useEffect, useState } from "react";
import { Info, Radio, RefreshCw } from "lucide-react";
import { useAlarm } from "../context/AlarmContext";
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
import StatusBadge from "../components/StatusBadge";
import { Department, Patient } from "../types";

interface DoseRow {
  id: number;
  scan_id: string;
  scan_date: string;
  scan_time?: string;
  patient_code: string;
  patient_name: string;
  scan_type: string;
  scanner_name: string;
  scanner_model?: string;
  protocol_name?: string;
  ctdivol: number;
  ctdivol_reference_warning?: number | null;
  ctdivol_percent_of_ref?: number | null;
  ctdivol_status?: string;
  dlp: number;
  dlp_reference_warning?: number | null;
  dlp_percent_of_ref?: number | null;
  dlp_status?: string;
  overall_status: string;
}

export default function DoseMonitoringPage() {
  const { refreshAlarms } = useAlarm();
  const [liveEnabled, setLiveEnabled] = useState(true);
  const [lastUpdated, setLastUpdated] = useState("");
  const [doseRows, setDoseRows] = useState<DoseRow[]>([]);
  const [analytics, setAnalytics] = useState<{
    protocol_comparisons?: Array<Record<string, unknown>>;
    scanner_comparisons?: Array<Record<string, unknown>>;
  } | null>(null);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [selectedPatientId, setSelectedPatientId] = useState("");
  const [patientTrend, setPatientTrend] = useState<{
    scans: Array<{ scan_date: string; dlp: number; ctdivol: number }>;
  } | null>(null);

  const [filters, setFilters] = useState({
    date_from: "",
    date_to: "",
    department: "",
    scan_type: "",
  });

  const fetchMonitoring = useCallback(async () => {
    const params: Record<string, string> = {};
    if (filters.date_from) params.date_from = filters.date_from;
    if (filters.date_to) params.date_to = filters.date_to;
    if (filters.department) params.department = filters.department;
    if (filters.scan_type) params.scan_type = filters.scan_type;

    const [doseRes, analyticsRes, deptRes, patRes] = await Promise.all([
      api.get("/dose/", { params }),
      api.get("/dose/analytics/", { params }),
      api.get("/departments/", { params: { page_size: 100 } }),
      api.get("/patients/", { params: { page_size: 100 } }),
    ]);
    setDoseRows(doseRes.data.results || []);
    setAnalytics(analyticsRes.data);
    setDepartments(deptRes.data.results || []);
    const pats: Patient[] = patRes.data.results || [];
    setPatients(pats);
    if (!selectedPatientId && pats.length > 0) {
      setSelectedPatientId(String(pats[0].id));
    }
    setLastUpdated(new Date().toLocaleTimeString());
  }, [filters, selectedPatientId]);

  useEffect(() => {
    fetchMonitoring();
  }, [fetchMonitoring]);

  useEffect(() => {
    if (!liveEnabled) return;
    const timer = setInterval(() => {
      fetchMonitoring();
      refreshAlarms();
    }, 10000);
    return () => clearInterval(timer);
  }, [liveEnabled, fetchMonitoring, refreshAlarms]);

  useEffect(() => {
    if (!selectedPatientId) return;
    api.get(`/dose/patient/${selectedPatientId}/`).then((res) => {
      setPatientTrend(res.data);
    });
  }, [selectedPatientId]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
        <div className="flex items-center gap-2 text-xs">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-semibold ${
              liveEnabled
                ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                : "border-slate-300 bg-slate-100 text-slate-600"
            }`}
          >
            <Radio
              className={`h-3.5 w-3.5 ${liveEnabled ? "animate-pulse text-emerald-600" : ""}`}
              aria-hidden="true"
            />
            <span>{liveEnabled ? "Live Dose Stream Active (10s Poll)" : "Live Stream Paused"}</span>
          </span>
          {lastUpdated && <span className="text-slate-500">Synced: {lastUpdated}</span>}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setLiveEnabled((p) => !p)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            {liveEnabled ? "Pause Live" : "Resume Live"}
          </button>
          <button
            type="button"
            onClick={() => {
              fetchMonitoring();
              refreshAlarms();
            }}
            className="inline-flex items-center gap-1 rounded-lg bg-[#1D6FA5] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0F2942]"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      <div className="flex items-start gap-3 rounded-xl border border-sky-200 bg-[#E8F2FA] p-4 text-sm text-[#0F2942]">
        <Info className="mt-0.5 h-5 w-5 shrink-0 text-[#1D6FA5]" aria-hidden="true" />
        <div>
          <span className="font-semibold">Diagnostic Reference Level (DRL) Guidance: </span>
          Reference levels are configured per examination, protocol, patient group, and scanner. A
          DRL exceedance is a signal for clinical and technical review, not proof of an unsafe scan
          or an individual patient injury.
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div>
          <label htmlFor="dm-from" className="mb-1 block text-xs font-semibold text-slate-600">
            From Date
          </label>
          <input
            id="dm-from"
            type="date"
            value={filters.date_from}
            onChange={(e) => setFilters({ ...filters, date_from: e.target.value })}
            className="min-h-[40px] rounded-lg border border-slate-300 px-3 text-sm"
          />
        </div>
        <div>
          <label htmlFor="dm-to" className="mb-1 block text-xs font-semibold text-slate-600">
            To Date
          </label>
          <input
            id="dm-to"
            type="date"
            value={filters.date_to}
            onChange={(e) => setFilters({ ...filters, date_to: e.target.value })}
            className="min-h-[40px] rounded-lg border border-slate-300 px-3 text-sm"
          />
        </div>
        <div>
          <label htmlFor="dm-dept" className="mb-1 block text-xs font-semibold text-slate-600">
            Department
          </label>
          <select
            id="dm-dept"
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
        <div>
          <label htmlFor="dm-type" className="mb-1 block text-xs font-semibold text-slate-600">
            Scan Type
          </label>
          <select
            id="dm-type"
            value={filters.scan_type}
            onChange={(e) => setFilters({ ...filters, scan_type: e.target.value })}
            className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-3 text-sm"
          >
            <option value="">All Scan Types</option>
            <option value="Head CT">Head CT</option>
            <option value="Chest CT">Chest CT</option>
            <option value="Abdomen CT">Abdomen CT</option>
            <option value="Pelvis CT">Pelvis CT</option>
            <option value="Abdomen-Pelvis CT">Abdomen-Pelvis CT</option>
            <option value="Cardiac CT">Cardiac CT</option>
            <option value="Spine CT">Spine CT</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-semibold text-[#0F2942]">
            Protocol-Wise CTDIvol vs. Reference DRL (mGy)
          </h2>
          <div className="mt-4 h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analytics?.protocol_comparisons || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="scan_type" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 12 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="avg_ctdivol" name="Avg CTDIvol (mGy)" fill="#1D6FA5" radius={[4, 4, 0, 0]} />
                <Bar dataKey="ref_ctdivol" name="DRL Warning (mGy)" fill="#CBD5E1" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-semibold text-[#0F2942]">
            Scanner-Wise Average Dose Comparison
          </h2>
          <div className="mt-4 h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analytics?.scanner_comparisons || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="scanner_name" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 12 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="avg_dlp" name="Avg DLP (mGy·cm)" fill="#0F2942" radius={[4, 4, 0, 0]} />
                <Bar dataKey="avg_ctdivol" name="Avg CTDIvol (mGy)" fill="#38BDF8" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-[#0F2942]">
              Patient-Wise Historical Dose Trend
            </h2>
            <p className="text-xs text-slate-500">
              Inspect recorded CTDIvol and DLP values across sequential CT examinations for a patient.
            </p>
          </div>
          <select
            value={selectedPatientId}
            onChange={(e) => setSelectedPatientId(e.target.value)}
            aria-label="Select patient for historical dose trend"
            className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-3 text-sm"
          >
            {patients.map((p) => (
              <option key={p.id} value={p.id}>
                {p.patient_id} — {p.full_name}
              </option>
            ))}
          </select>
        </div>

        <div className="mt-4 h-64">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={patientTrend?.scans || []}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
              <XAxis dataKey="scan_date" tick={{ fontSize: 12 }} />
              <YAxis tick={{ fontSize: 12 }} />
              <Tooltip />
              <Legend />
              <Line type="monotone" dataKey="dlp" name="DLP (mGy·cm)" stroke="#1D6FA5" strokeWidth={2.5} />
              <Line type="monotone" dataKey="ctdivol" name="CTDIvol (mGy)" stroke="#0F2942" strokeWidth={2.5} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-200 px-5 py-4">
          <h2 className="text-base font-semibold text-[#0F2942]">
            Scan-Wise CTDIvol &amp; DLP Monitoring ({doseRows.length} records)
          </h2>
        </div>
        <div className="table-wrapper" tabIndex={0} role="region" aria-label="Scan-wise CT dose monitoring">
          <table className="w-full text-left text-sm">
            <thead className="bg-[#0F2942] text-xs uppercase text-white">
              <tr>
                <th className="px-4 py-3">Scan ID</th>
                <th className="px-4 py-3">Patient</th>
                <th className="px-4 py-3">Protocol / Scanner</th>
                <th className="px-4 py-3">CTDIvol (mGy) &amp; Status</th>
                <th className="px-4 py-3">Ref CTDIvol</th>
                <th className="px-4 py-3">DLP (mGy·cm) &amp; Status</th>
                <th className="px-4 py-3">Ref DLP</th>
                <th className="px-4 py-3">Overall Classification</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {doseRows.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50">
                  <td className="px-4 py-3 font-semibold text-[#0F2942]">
                    <div>{r.scan_id}</div>
                    <div className="text-xs font-normal text-slate-500">
                      {r.scan_date} {r.scan_time || ""}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-medium">{r.patient_code}</div>
                    <div className="text-xs text-slate-500">{r.patient_name}</div>
                  </td>
                  <td className="px-4 py-3">
                    <div>{r.scan_type}</div>
                    <div className="text-xs text-slate-500">
                      {r.scanner_model || r.scanner_name}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-semibold">{r.ctdivol} mGy</div>
                    <div className="mt-1 flex items-center gap-1.5">
                      <StatusBadge value={r.ctdivol_status || "NORMAL"} />
                      {r.ctdivol_percent_of_ref != null && (
                        <span className="text-[11px] text-slate-500">{r.ctdivol_percent_of_ref}%</span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    {r.ctdivol_reference_warning ? `${r.ctdivol_reference_warning} mGy` : "N/A"}
                  </td>
                  <td className="px-4 py-3">
                    <div className="font-semibold text-[#1D6FA5]">{r.dlp} mGy·cm</div>
                    <div className="mt-1 flex items-center gap-1.5">
                      <StatusBadge value={r.dlp_status || "NORMAL"} />
                      {r.dlp_percent_of_ref != null && (
                        <span className="text-[11px] text-slate-500">{r.dlp_percent_of_ref}%</span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    {r.dlp_reference_warning ? `${r.dlp_reference_warning} mGy·cm` : "N/A"}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge value={r.overall_status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

