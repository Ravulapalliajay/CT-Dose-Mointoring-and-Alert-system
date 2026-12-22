import React, { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Download, Info, Printer, Search } from "lucide-react";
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
import api, { downloadPdfReport } from "../services/api";
import StatusBadge from "../components/StatusBadge";
import { Patient } from "../types";

interface PatientDosePayload {
  patient: {
    id: number;
    patient_id: string;
    full_name: string;
    hospital_registration_number: string;
    department?: string | null;
    referring_doctor?: string | null;
  };
  summary: {
    total_scans: number;
    cumulative_ctdivol: number;
    cumulative_dlp: number;
  };
  scans: Array<{
    id: number;
    scan_id: string;
    scan_date: string;
    scan_time?: string;
    scan_type: string;
    scanner_name?: string;
    scanner_model?: string;
    ctdivol: number;
    ctdivol_status?: string;
    dlp: number;
    dlp_status?: string;
    status: string;
    dose_classification?: string;
    alert?: {
      alert_id: string;
      category: string;
      status: string;
      reviewed_by_name?: string | null;
      trigger_reason?: string;
    } | null;
  }>;
}

export default function PatientDoseHistoryPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [patients, setPatients] = useState<Patient[]>([]);
  const [patientSearch, setPatientSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string>(searchParams.get("patientId") || "");
  const [historyData, setHistoryData] = useState<PatientDosePayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const fetchPatients = useCallback(async () => {
    try {
      const res = await api.get("/patients/", {
        params: { page_size: 100, search: patientSearch.trim() || undefined },
      });
      const list: Patient[] = res.data.results || [];
      setPatients(list);
      if (!selectedId && list.length > 0) {
        setSelectedId(String(list[0].id));
      }
    } catch {
      setError("Could not load patient directory.");
    }
  }, [patientSearch, selectedId]);

  useEffect(() => {
    fetchPatients();
  }, [fetchPatients]);

  useEffect(() => {
    if (!selectedId) return;
    setLoading(true);
    setError("");
    api
      .get<PatientDosePayload>(`/dose/patient/${selectedId}/`)
      .then((res) => setHistoryData(res.data))
      .catch(() => setError("Unable to retrieve patient dose history."))
      .finally(() => setLoading(false));
  }, [selectedId]);

  const handleSelectPatient = (id: string) => {
    setSelectedId(id);
    if (id) setSearchParams({ patientId: id });
  };

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-3 rounded-xl border border-sky-200 bg-[#E8F2FA] p-4 text-xs text-[#0F2942]">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#1D6FA5]" aria-hidden="true" />
        <div>
          <strong>Monitoring Indicator Safety Rule:</strong> Cumulative DLP (mGy·cm) and cumulative
          CTDIvol (mGy) are historical exposure-index summaries for radiation safety review only. They
          are <strong>not</strong> effective radiation dose (mSv) estimates.
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={patientSearch}
            onChange={(e) => setPatientSearch(e.target.value)}
            placeholder="Filter patients by ID or name..."
            aria-label="Filter patients"
            className="min-h-[42px] w-full rounded-lg border border-slate-300 pl-9 pr-3 text-sm"
          />
        </div>
        <div>
          <select
            value={selectedId}
            onChange={(e) => handleSelectPatient(e.target.value)}
            aria-label="Select patient"
            className="min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
          >
            <option value="">Select Patient...</option>
            {patients.map((p) => (
              <option key={p.id} value={p.id}>
                {p.patient_id} &mdash; {p.full_name} ({p.total_scans} scans)
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={!selectedId}
            onClick={() =>
              selectedId &&
              downloadPdfReport(
                `/reports/patient/${selectedId}/`,
                `patient_dose_history_${historyData?.patient.patient_id || selectedId}.pdf`
              )
            }
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-[#1D6FA5] px-4 text-xs font-semibold text-white hover:bg-[#0F2942] disabled:opacity-50"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>Download Patient PDF</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Printer className="h-4 w-4" aria-hidden="true" />
            <span>Print</span>
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading patient dose history...
        </div>
      ) : historyData ? (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="text-xs font-medium text-slate-500">Patient</div>
              <div className="mt-1 text-base font-bold text-[#0F2942]">
                {historyData.patient.patient_id} &bull; {historyData.patient.full_name}
              </div>
              <div className="text-xs text-slate-500">
                Reg: {historyData.patient.hospital_registration_number}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="text-xs font-medium text-slate-500">Total CT Scans</div>
              <div className="mt-1 text-2xl font-bold text-[#0F2942]">
                {historyData.summary.total_scans}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="text-xs font-medium text-slate-500">
                Cumulative CTDIvol Sum (mGy)
              </div>
              <div className="mt-1 text-2xl font-bold text-[#0F2942]">
                {historyData.summary.cumulative_ctdivol}
              </div>
            </div>
            <div className="rounded-xl border border-sky-200 bg-sky-50/50 p-4 shadow-sm">
              <div className="text-xs font-medium text-[#1D6FA5]">
                Cumulative DLP Monitoring Indicator
              </div>
              <div className="mt-1 text-2xl font-bold text-[#1D6FA5]">
                {historyData.summary.cumulative_dlp} mGy·cm
              </div>
              <div className="text-[11px] text-slate-500">Technical index &ne; effective dose (mSv)</div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="mb-3 text-sm font-semibold text-[#0F2942]">
                Patient DLP Trend Across Scan Dates (mGy·cm)
              </h2>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={historyData.scans}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="scan_date" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend />
                    <Line
                      type="monotone"
                      dataKey="dlp"
                      name="Recorded DLP (mGy·cm)"
                      stroke="#1D6FA5"
                      strokeWidth={2.5}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="mb-3 text-sm font-semibold text-[#0F2942]">
                Patient CTDIvol per Examination (mGy)
              </h2>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={historyData.scans}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="scan_id" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend />
                    <Bar dataKey="ctdivol" name="CTDIvol (mGy)" fill="#0F2942" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          </div>

          <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-200 px-5 py-4">
              <h2 className="text-base font-semibold text-[#0F2942]">
                Chronological Scan &amp; Dose History
              </h2>
            </div>
            <div className="table-wrapper" tabIndex={0}>
              <table className="w-full text-left text-sm">
                <thead className="bg-[#0F2942] text-xs uppercase text-white">
                  <tr>
                    <th className="px-4 py-3">Scan ID</th>
                    <th className="px-4 py-3">Previous Scan Date</th>
                    <th className="px-4 py-3">Scan Type &amp; Scanner</th>
                    <th className="px-4 py-3">CTDIvol (mGy)</th>
                    <th className="px-4 py-3">DLP (mGy·cm)</th>
                    <th className="px-4 py-3">Classification</th>
                    <th className="px-4 py-3">Alert / Review</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {historyData.scans.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="p-6 text-center text-slate-500">
                        No CT scans recorded for this patient.
                      </td>
                    </tr>
                  ) : (
                    historyData.scans.map((s) => (
                      <tr key={s.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3 font-semibold text-[#0F2942]">{s.scan_id}</td>
                        <td className="px-4 py-3 text-xs text-slate-600">
                          {s.scan_date} {s.scan_time || ""}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium">{s.scan_type}</div>
                          <div className="text-xs text-slate-500">
                            {s.scanner_model || s.scanner_name}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-medium">
                          {s.ctdivol}{" "}
                          {s.ctdivol_status && (
                            <span className="text-xs text-slate-500">({s.ctdivol_status})</span>
                          )}
                        </td>
                        <td className="px-4 py-3 font-semibold text-[#1D6FA5]">
                          {s.dlp}{" "}
                          {s.dlp_status && (
                            <span className="text-xs text-slate-500">({s.dlp_status})</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge value={s.dose_classification || s.status} />
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600">
                          {s.alert ? (
                            <div>
                              <strong>{s.alert.alert_id}</strong> ({s.alert.status})
                            </div>
                          ) : (
                            "No exceedance alert"
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      ) : null}
    </div>
  );
}
