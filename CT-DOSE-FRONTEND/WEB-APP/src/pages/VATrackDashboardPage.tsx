import React, { useCallback, useEffect, useState } from "react";
import {
  BarChart3,
  BookOpen,
  FilterX,
  Search,
  Upload,
} from "lucide-react";
import {
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from "recharts";
import api from "../services/api";
import { useAuth } from "../context/AuthContext";
import ModalDialog from "../components/ModalDialog";

interface VATrackStudy {
  id: number;
  study_date: string;
  patient_id: string;
  patient_dob: string | null;
  age_class: string;
  sex: string;
  device_model: string;
  operator: string;
  local_study_description: string;
  targeted_body_part: string;
  study_id: string;
  ctdivol: number;
  dlp: number;
  total_dlp: number;
  series_description: string;
  edrl_status: "OVER" | "UNDER" | "NA";
}

interface VATrackPayload {
  total_studies: number;
  dataset_source: string;
  by_model: Array<{ model: string; count: number }>;
  flagged_studies: Array<{ status: string; label: string; count: number }>;
  by_body_part: Array<{ body_part: string; count: number }>;
  by_gender: Array<{ gender: string; code: string; count: number }>;
  by_age_class: Array<{ age_class: string; count: number }>;
  timeline_daily: Array<{ date: string; count: number }>;
  scatter_data: Array<{
    id: number;
    study_id: string;
    patient_id: string;
    body_part: string;
    model: string;
    ctdivol: number;
    total_dlp: number;
    edrl_status: "OVER" | "UNDER" | "NA";
  }>;
  studies_table: VATrackStudy[];
  table1_edrl: Array<{
    exam: string;
    group: string;
    ctdivol_mgy: number | null;
    dlp_mgycm: number;
  }>;
  paper_benchmark: {
    source: string;
    total_studies: number;
  };
}

export default function VATrackDashboardPage() {
  const { user } = useAuth();
  const canImport = Boolean(user && ["ADMIN", "TECHNICIAN"].includes(user.role));

  const [data, setData] = useState<VATrackPayload | null>(null);
  const [loading, setLoading] = useState(true);

  const [filters, setFilters] = useState({
    dataset_source: "VATRACK_2023",
    model: "",
    edrl_status: "",
    body_part: "",
    gender: "",
    age_class: "",
    patient_id: "",
  });

  const [edrlOpen, setEdrlOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [importResult, setImportResult] = useState<string>("");
  const [importErr, setImportErr] = useState<string>("");

  const fetchAnalytics = useCallback(async () => {
    setLoading(true);
    try {
      const params: Record<string, string> = {};
      Object.entries(filters).forEach(([k, v]) => {
        if (v) params[k] = v;
      });
      const res = await api.get<VATrackPayload>("/dose/vatrack-analytics/", { params });
      setData(res.data);
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    fetchAnalytics();
  }, [fetchAnalytics]);

  const toggleFilter = (key: keyof typeof filters, value: string) => {
    setFilters((prev) => ({
      ...prev,
      [key]: prev[key] === value ? "" : value,
    }));
  };

  const resetAll = () => {
    setFilters((prev) => ({
      dataset_source: prev.dataset_source,
      model: "",
      edrl_status: "",
      body_part: "",
      gender: "",
      age_class: "",
      patient_id: "",
    }));
  };

  const handleImportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!csvFile) return;
    setImportErr("");
    setImportResult("");
    const formData = new FormData();
    formData.append("file", csvFile);
    try {
      const res = await api.post("/dose/dataset/import/", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      setImportResult(
        `Cleaned ${res.data.cleaned_rows} rows (dropped ${res.data.dropped_rows}), aggregated ${res.data.aggregated_studies_created} studies, flagged ${res.data.edrl_over_count} EDRL exceedances.`
      );
      setFilters((prev) => ({ ...prev, dataset_source: "CSV_IMPORT" }));
    } catch (err: any) {
      setImportErr(err.response?.data?.detail || "Failed to import CSV dataset.");
    }
  };

  const scatterOver = (data?.scatter_data || []).filter((s) => s.edrl_status === "OVER");
  const scatterUnder = (data?.scatter_data || []).filter((s) => s.edrl_status === "UNDER");
  const scatterNa = (data?.scatter_data || []).filter((s) => s.edrl_status === "NA");

  const maxModel = Math.max(1, ...(data?.by_model || []).map((m) => m.count));
  const maxFlag = Math.max(1, ...(data?.flagged_studies || []).map((f) => f.count));
  const maxBody = Math.max(1, ...(data?.by_body_part || []).map((b) => b.count));
  const maxAge = Math.max(1, ...(data?.by_age_class || []).map((a) => a.count));

  return (
    <div className="space-y-5">
      {/* Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div>
          <div className="flex items-center gap-2">
            <BarChart3 className="h-5 w-5 text-[#1D6FA5]" />
            <h2 className="text-base font-bold text-[#0F2942]">
              VATrack Visual Analytics &amp; European DRL Benchmark
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-slate-600">
            Coordinated 9-view CT dose analytics based on Alotaibi &amp; Abukhodair (<em>Technologies</em> 2023, 11, 74). Click any chart bar to cross-filter all views.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={filters.dataset_source}
            onChange={(e) => setFilters({ ...filters, dataset_source: e.target.value })}
            aria-label="Dataset Source"
            className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-[#0F2942]"
          >
            <option value="VATRACK_2023">VATrack 2023 Benchmark (946 Studies)</option>
            <option value="CSV_IMPORT">Uploaded DoseWatch CSV</option>
            <option value="HOSPITAL_DEMO">Hospital Demo Cohort</option>
            <option value="ALL">All Combined Studies</option>
          </select>

          <button
            type="button"
            onClick={() => setEdrlOpen(true)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-[#0F2942] hover:bg-sky-50"
          >
            <BookOpen className="h-4 w-4 text-[#1D6FA5]" />
            <span>Table 1 EDRLs</span>
          </button>

          {canImport && (
            <button
              type="button"
              onClick={() => setImportOpen(true)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#1D6FA5] px-3.5 text-xs font-semibold text-white hover:bg-[#0F2942]"
            >
              <Upload className="h-4 w-4" />
              <span>Import DoseWatch CSV</span>
            </button>
          )}

          <button
            type="button"
            onClick={resetAll}
            className="inline-flex min-h-[40px] items-center gap-1 rounded-lg border border-slate-300 px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <FilterX className="h-4 w-4" />
            <span>Clear Filters</span>
          </button>
        </div>
      </div>

      {/* (A) Main 13-Attribute Table + Record Count */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
          <div className="text-sm font-semibold text-[#0F2942]">
            Record Count:{" "}
            <span className="rounded-md bg-[#E8F2FA] px-2.5 py-0.5 font-bold text-[#1D6FA5]">
              {loading ? "—" : data?.total_studies ?? 0}
            </span>
          </div>
          <div className="relative w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={filters.patient_id}
              onChange={(e) => setFilters({ ...filters, patient_id: e.target.value })}
              placeholder="Filter by Patient ID (e.g. 719766)..."
              aria-label="Filter VATrack by Patient ID"
              className="min-h-[36px] w-full rounded-lg border border-slate-300 pl-9 pr-3 text-xs"
            />
          </div>
        </div>

        <div className="table-wrapper max-h-72 overflow-y-auto" tabIndex={0} role="region" aria-label="VATrack 13-attribute studies table">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#0F2942] uppercase text-white">
              <tr>
                <th className="px-3 py-2.5">Study Date</th>
                <th className="px-3 py-2.5">Patient ID</th>
                <th className="px-3 py-2.5">DOB</th>
                <th className="px-3 py-2.5">Age Class</th>
                <th className="px-3 py-2.5">Sex</th>
                <th className="px-3 py-2.5">Device Model</th>
                <th className="px-3 py-2.5">Operator</th>
                <th className="px-3 py-2.5">Local Study Desc.</th>
                <th className="px-3 py-2.5">Body Part</th>
                <th className="px-3 py-2.5">Study ID</th>
                <th className="px-3 py-2.5">CTDI (mGy)</th>
                <th className="px-3 py-2.5">Total DLP</th>
                <th className="px-3 py-2.5">Series Description</th>
                <th className="px-3 py-2.5">EDRL</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(data?.studies_table || []).map((row) => (
                <tr key={row.id} className="hover:bg-slate-50">
                  <td className="px-3 py-2 whitespace-nowrap">{row.study_date}</td>
                  <td className="px-3 py-2 font-semibold text-[#0F2942]">{row.patient_id}</td>
                  <td className="px-3 py-2 whitespace-nowrap">{row.patient_dob || "—"}</td>
                  <td className="px-3 py-2 whitespace-nowrap">{row.age_class}</td>
                  <td className="px-3 py-2">{row.sex}</td>
                  <td className="px-3 py-2 whitespace-nowrap">{row.device_model}</td>
                  <td className="px-3 py-2">{row.operator}</td>
                  <td className="px-3 py-2">{row.local_study_description}</td>
                  <td className="px-3 py-2 font-medium">{row.targeted_body_part}</td>
                  <td className="px-3 py-2 font-mono text-[11px]">{row.study_id}</td>
                  <td className="px-3 py-2 font-semibold">{row.ctdivol}</td>
                  <td className="px-3 py-2 font-semibold text-[#1D6FA5]">{row.total_dlp}</td>
                  <td className="px-3 py-2 max-w-[200px] truncate" title={row.series_description}>
                    {row.series_description}
                  </td>
                  <td className="px-3 py-2">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        row.edrl_status === "OVER"
                          ? "bg-rose-100 text-rose-800"
                          : row.edrl_status === "UNDER"
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {row.edrl_status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Middle Row: (B) By Model + (C) Flagged Studies + (D) Scatter Plot */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-4">
          {/* (B) By Model */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h3 className="text-sm font-semibold text-[#0F2942]">(B) Imaging Device Model</h3>
            <div className="mt-3 space-y-2.5">
              {(data?.by_model || []).map((m) => {
                const active = filters.model === m.model;
                return (
                  <button
                    key={m.model}
                    type="button"
                    onClick={() => toggleFilter("model", m.model)}
                    className={`w-full rounded-lg border p-2 text-left text-xs transition ${
                      active ? "border-[#1D6FA5] bg-[#E8F2FA]" : "border-slate-200 hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex justify-between font-semibold text-[#0F2942]">
                      <span>{m.model}</span>
                      <span>{m.count}</span>
                    </div>
                    <div className="mt-1.5 h-2.5 w-full rounded bg-slate-100">
                      <div
                        className="h-2.5 rounded bg-[#1D6FA5]"
                        style={{ width: `${(m.count / maxModel) * 100}%` }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* (C) Flagged Studies according to EDRL */}
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h3 className="text-sm font-semibold text-[#0F2942]">
              (C) Flagged Studies (Table 1 EDRL)
            </h3>
            <div className="mt-3 space-y-2.5">
              {(data?.flagged_studies || []).map((f) => {
                const active = filters.edrl_status === f.status;
                const barColor =
                  f.status === "OVER"
                    ? "bg-rose-600"
                    : f.status === "UNDER"
                    ? "bg-emerald-600"
                    : "bg-slate-400";
                return (
                  <button
                    key={f.status}
                    type="button"
                    onClick={() => toggleFilter("edrl_status", f.status)}
                    className={`w-full rounded-lg border p-2 text-left text-xs transition ${
                      active ? "border-[#1D6FA5] bg-[#E8F2FA]" : "border-slate-200 hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex justify-between font-semibold text-[#0F2942]">
                      <span>{f.label}</span>
                      <span>{f.count}</span>
                    </div>
                    <div className="mt-1.5 h-2.5 w-full rounded bg-slate-100">
                      <div
                        className={`h-2.5 rounded ${barColor}`}
                        style={{ width: `${(f.count / maxFlag) * 100}%` }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* (D) Scatter Plot: Total CTDI vs Total DLP */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-[#0F2942]">
                (D) Total CTDIvol (mGy) vs. Total DLP (mGy·cm) per Study
              </h3>
              <p className="text-xs text-slate-500">
                Red = Over Table 1 EDRL | Green = Within EDRL | Grey = Missing Weight / Other (NA)
              </p>
            </div>
          </div>
          <div className="mt-3 h-72">
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart margin={{ top: 10, right: 20, bottom: 10, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis type="number" dataKey="total_dlp" name="Total DLP" unit=" mGy·cm" tick={{ fontSize: 11 }} />
                <YAxis type="number" dataKey="ctdivol" name="CTDIvol" unit=" mGy" tick={{ fontSize: 11 }} />
                <ZAxis range={[45, 45]} />
                <Tooltip
                  cursor={{ strokeDasharray: "3 3" }}
                  formatter={(value: unknown, name: string) => [String(value), name]}
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const p = payload[0].payload;
                    return (
                      <div className="rounded-lg border border-slate-200 bg-white p-2.5 text-xs shadow-md">
                        <div className="font-bold text-[#0F2942]">
                          Patient {p.patient_id} ({p.study_id})
                        </div>
                        <div>Body Part: {p.body_part} | {p.model}</div>
                        <div>CTDIvol: <strong>{p.ctdivol} mGy</strong></div>
                        <div>Total DLP: <strong className="text-[#1D6FA5]">{p.total_dlp} mGy·cm</strong></div>
                        <div>EDRL Status: <strong>{p.edrl_status}</strong></div>
                      </div>
                    );
                  }}
                />
                <Scatter name="Over EDRL" data={scatterOver} fill="#E11D48" />
                <Scatter name="Under EDRL" data={scatterUnder} fill="#059669" />
                <Scatter name="NA" data={scatterNa} fill="#64748B" />
              </ScatterChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Bottom Row: (E) Daily Timeline + (F) Body Part + (G) Gender + (H) Age Class */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* (E) Number of Studies / Day */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm lg:col-span-5">
          <h3 className="text-sm font-semibold text-[#0F2942]">(E) Number of Studies / Day</h3>
          <div className="mt-3 h-60">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data?.timeline_daily || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Line type="monotone" dataKey="count" name="Studies" stroke="#1D6FA5" strokeWidth={2} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* (F) Targeted Body Part */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm lg:col-span-3">
          <h3 className="text-sm font-semibold text-[#0F2942]">(F) Targeted Body Part</h3>
          <div className="mt-3 space-y-2">
            {(data?.by_body_part || []).map((b) => {
              const active = filters.body_part === b.body_part;
              return (
                <button
                  key={b.body_part}
                  type="button"
                  onClick={() => toggleFilter("body_part", b.body_part)}
                  className={`w-full rounded-lg border p-2 text-left text-xs ${
                    active ? "border-[#1D6FA5] bg-[#E8F2FA]" : "border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  <div className="flex justify-between font-semibold text-[#0F2942]">
                    <span>{b.body_part}</span>
                    <span>{b.count}</span>
                  </div>
                  <div className="mt-1 h-2 w-full rounded bg-slate-100">
                    <div
                      className="h-2 rounded bg-[#0F2942]"
                      style={{ width: `${(b.count / maxBody) * 100}%` }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* (G) Gender & (H) Age Class */}
        <div className="space-y-4 lg:col-span-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h3 className="text-sm font-semibold text-[#0F2942]">(G) Gender</h3>
            <div className="mt-2.5 grid grid-cols-2 gap-2">
              {(data?.by_gender || []).map((g) => {
                const active = filters.gender === g.code;
                return (
                  <button
                    key={g.code}
                    type="button"
                    onClick={() => toggleFilter("gender", g.code)}
                    className={`rounded-lg border p-2.5 text-left text-xs ${
                      active ? "border-[#1D6FA5] bg-[#E8F2FA]" : "border-slate-200 hover:bg-slate-50"
                    }`}
                  >
                    <div className="text-slate-500">{g.gender}</div>
                    <div className="text-lg font-bold text-[#0F2942]">{g.count}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <h3 className="text-sm font-semibold text-[#0F2942]">(H) Age Class</h3>
            <div className="mt-2 space-y-1.5">
              {(data?.by_age_class || []).map((a) => {
                const active = filters.age_class === a.age_class;
                return (
                  <button
                    key={a.age_class}
                    type="button"
                    onClick={() => toggleFilter("age_class", a.age_class)}
                    className={`w-full rounded-lg border px-2.5 py-1.5 text-left text-xs ${
                      active ? "border-[#1D6FA5] bg-[#E8F2FA]" : "border-slate-200 hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex justify-between font-medium text-[#0F2942]">
                      <span>{a.age_class}</span>
                      <span className="font-bold">{a.count}</span>
                    </div>
                    <div className="mt-1 h-1.5 w-full rounded bg-slate-100">
                      <div
                        className="h-1.5 rounded bg-[#1D6FA5]"
                        style={{ width: `${(a.count / maxAge) * 100}%` }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Table 1 EDRL Reference Modal */}
      <ModalDialog
        open={edrlOpen}
        onClose={() => setEdrlOpen(false)}
        title="Table 1 — European Diagnostic Reference Levels (EDRLs)"
      >
        <p className="mb-3 text-xs text-slate-600">
          Reference limits from ICRP Publication 135 / Alotaibi &amp; Abukhodair (<em>Technologies</em> 2023, 11, 74). Head limits use Age Group; Thorax and Abdomen limits use Weight Group.
        </p>
        <div className="table-wrapper" tabIndex={0} role="region" aria-label="Table 1 European DRLs">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#0F2942] uppercase text-white">
              <tr>
                <th className="px-3 py-2">Exam</th>
                <th className="px-3 py-2">Age or Weight Group</th>
                <th className="px-3 py-2">CTDIvol (mGy)</th>
                <th className="px-3 py-2">DLP (mGy·cm)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(data?.table1_edrl || []).map((r, idx) => (
                <tr key={idx}>
                  <td className="px-3 py-2 font-semibold text-[#0F2942]">{r.exam}</td>
                  <td className="px-3 py-2">{r.group}</td>
                  <td className="px-3 py-2">{r.ctdivol_mgy ?? "—"}</td>
                  <td className="px-3 py-2 font-semibold text-[#1D6FA5]">{r.dlp_mgycm}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </ModalDialog>

      {/* DoseWatch CSV Import Modal */}
      <ModalDialog
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Import DoseWatch / Excel CT Dataset (CSV)"
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleImportSubmit} className="space-y-4 text-sm">
          <p className="text-xs text-slate-600">
            Automatically cleans invalid rows, aggregates multi-step protocol series by{" "}
            <code>Patient ID + Study ID + Local Study Description</code>, sums step DLPs into Total DLP, and evaluates Table 1 EDRLs.
          </p>
          {importErr && (
            <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
              {importErr}
            </div>
          )}
          {importResult && (
            <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
              {importResult}
            </div>
          )}
          <input
            type="file"
            accept=".csv,text/csv"
            required
            onChange={(e) => setCsvFile(e.target.files?.[0] || null)}
            className="w-full rounded-lg border border-slate-300 p-2 text-xs"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setImportOpen(false)}
              className="rounded-lg border px-4 py-2 text-xs"
            >
              Close
            </button>
            <button
              type="submit"
              className="rounded-lg bg-[#1D6FA5] px-4 py-2 text-xs font-semibold text-white"
            >
              Clean, Aggregate &amp; Import
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}

