import React, { useCallback, useEffect, useState } from "react";
import { BrainCircuit, Info, Sparkles, TrendingUp } from "lucide-react";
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
import { Department } from "../types";

interface AITrendPayload {
  summary: {
    analyzed_scans: number;
    outlier_count: number;
    protocol_count: number;
    months_analyzed: number;
  };
  insights: string[];
  monthly_trends: Array<{
    month: string;
    scan_count: number;
    avg_ctdivol: number;
    avg_dlp: number;
    outlier_count: number;
  }>;
  protocol_comparisons: Array<{
    protocol_name: string;
    scan_type: string;
    scan_count: number;
    avg_ctdivol: number;
    avg_dlp: number;
    max_ctdivol: number;
    max_dlp: number;
    outlier_count: number;
  }>;
  outliers: Array<{
    id: number;
    scan_id: string;
    patient_code: string;
    scanner_code: string;
    scanner_name: string;
    scan_date: string;
    scan_type: string;
    protocol_name: string;
    ctdivol: number;
    dlp: number;
    cohort_avg_ctdivol: number;
    cohort_avg_dlp: number;
    ctdi_zscore: number;
    dlp_zscore: number;
    dose_classification: string;
    explanation: string;
    review_recommendation: string;
  }>;
  safety_disclaimer: string;
}

export default function AITrendAnalysisPage() {
  const [data, setData] = useState<AITrendPayload | null>(null);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [department, setDepartment] = useState("");
  const [scanType, setScanType] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadTrends = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params: Record<string, string> = {};
      if (department) params.department = department;
      if (scanType) params.scan_type = scanType;
      const [trendRes, deptRes] = await Promise.all([
        api.get<AITrendPayload>("/dose/ai-trends/", { params }),
        api.get("/departments/", { params: { page_size: 100 } }),
      ]);
      setData(trendRes.data);
      setDepartments(deptRes.data.results || []);
    } catch {
      setError("Failed to load AI dose trend analysis.");
    } finally {
      setLoading(false);
    }
  }, [department, scanType]);

  useEffect(() => {
    loadTrends();
  }, [loadTrends]);

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-3 rounded-xl border border-sky-200 bg-[#E8F2FA] p-4 text-xs text-[#0F2942]">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#1D6FA5]" aria-hidden="true" />
        <div>
          <strong>Clinical Decision-Support Notice: </strong>
          {data?.safety_disclaimer ||
            "Statistical outlier and trend analysis assists quality assurance review only. It never diagnoses patients or automatically modifies CT scanner protocols."}
        </div>
      </div>

      <div className="flex flex-wrap items-end justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex items-center gap-2.5">
          <BrainCircuit className="h-5 w-5 text-[#1D6FA5]" aria-hidden="true" />
          <div>
            <h2 className="text-base font-semibold text-[#0F2942]">
              AI Statistical Dose Trend &amp; Outlier Analysis
            </h2>
            <p className="text-xs text-slate-500">
              Identifies elevated CTDIvol &amp; DLP z-scores (+1.5 SD), protocol shifts, and review opportunities
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-3">
          <select
            value={department}
            onChange={(e) => setDepartment(e.target.value)}
            aria-label="Filter AI analysis by department"
            className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-3 text-sm"
          >
            <option value="">All Departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          <select
            value={scanType}
            onChange={(e) => setScanType(e.target.value)}
            aria-label="Filter AI analysis by scan type"
            className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-3 text-sm"
          >
            <option value="">All Scan Types</option>
            <option value="Head CT">Head CT</option>
            <option value="Chest CT">Chest CT</option>
            <option value="Abdomen CT">Abdomen CT</option>
            <option value="Pelvis CT">Pelvis CT</option>
          </select>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
          {error}
        </div>
      )}

      {loading || !data ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Running statistical dose outlier &amp; trend analysis...
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="text-xs font-medium text-slate-500">Scans Analyzed</div>
              <div className="mt-1 text-2xl font-bold text-[#0F2942]">
                {data.summary.analyzed_scans}
              </div>
            </div>
            <div className="rounded-xl border border-amber-200 bg-white p-4 shadow-sm">
              <div className="text-xs font-medium text-slate-500">Statistical Outliers / Flags</div>
              <div className="mt-1 text-2xl font-bold text-amber-800">
                {data.summary.outlier_count}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="text-xs font-medium text-slate-500">Protocols Compared</div>
              <div className="mt-1 text-2xl font-bold text-[#1D6FA5]">
                {data.summary.protocol_count}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="text-xs font-medium text-slate-500">Months Covered</div>
              <div className="mt-1 text-2xl font-bold text-[#0F2942]">
                {data.summary.months_analyzed}
              </div>
            </div>
          </div>

          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-[#0F2942]">
              <Sparkles className="h-4 w-4 text-[#1D6FA5]" aria-hidden="true" />
              <span>Automated Quality Review Insights</span>
            </h3>
            <ul className="space-y-2 text-sm text-slate-700">
              {data.insights.map((line, i) => (
                <li
                  key={i}
                  className="flex items-start gap-2 rounded-lg border border-slate-100 bg-[#F4F6F8] px-3.5 py-2.5"
                >
                  <TrendingUp className="mt-0.5 h-4 w-4 shrink-0 text-[#1D6FA5]" aria-hidden="true" />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          </section>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <h3 className="mb-3 text-sm font-semibold text-[#0F2942]">
                Monthly Dose Trend &amp; Outlier Count
              </h3>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={data.monthly_trends}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend />
                    <Line
                      type="monotone"
                      dataKey="avg_dlp"
                      name="Mean DLP (mGy·cm)"
                      stroke="#1D6FA5"
                      strokeWidth={2.5}
                    />
                    <Line
                      type="monotone"
                      dataKey="avg_ctdivol"
                      name="Mean CTDIvol (mGy)"
                      stroke="#0F2942"
                      strokeWidth={2}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <h3 className="mb-3 text-sm font-semibold text-[#0F2942]">
                Protocol Comparison (Average vs Peak DLP)
              </h3>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.protocol_comparisons.slice(0, 8)}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                    <XAxis dataKey="protocol_name" tick={{ fontSize: 10 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend />
                    <Bar dataKey="avg_dlp" name="Avg DLP" fill="#1D6FA5" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="max_dlp" name="Max DLP" fill="#0F2942" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          </div>

          <section className="rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-200 px-5 py-4">
              <h3 className="text-base font-semibold text-[#0F2942]">
                Statistical Outliers &amp; Clinical Review Recommendations
              </h3>
            </div>
            <div className="table-wrapper" tabIndex={0}>
              <table className="w-full text-left text-sm">
                <thead className="bg-[#0F2942] text-xs uppercase text-white">
                  <tr>
                    <th className="px-4 py-3">Scan / Patient / Scanner</th>
                    <th className="px-4 py-3">Protocol</th>
                    <th className="px-4 py-3">Recorded vs Cohort Mean</th>
                    <th className="px-4 py-3">Z-Score / Class</th>
                    <th className="px-4 py-3">Explanation &amp; Recommendation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.outliers.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="p-6 text-center text-slate-500">
                        No unusual dose outliers detected.
                      </td>
                    </tr>
                  ) : (
                    data.outliers.map((o) => (
                      <tr key={o.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3">
                          <div className="font-semibold text-[#0F2942]">{o.scan_id}</div>
                          <div className="text-xs text-slate-600">
                            {o.patient_code} &bull; {o.scanner_code} &bull; {o.scan_date}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <div className="font-medium text-slate-900">{o.scan_type}</div>
                          <div className="text-slate-500">{o.protocol_name}</div>
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <div>
                            CTDIvol: <strong>{o.ctdivol}</strong> (avg {o.cohort_avg_ctdivol}) mGy
                          </div>
                          <div>
                            DLP: <strong className="text-[#1D6FA5]">{o.dlp}</strong> (avg{" "}
                            {o.cohort_avg_dlp}) mGy·cm
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <div className="mb-1 font-semibold text-slate-700">
                            z(CTDI)={o.ctdi_zscore} | z(DLP)={o.dlp_zscore}
                          </div>
                          <StatusBadge value={o.dose_classification} />
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-700">
                          <div>{o.explanation}</div>
                          <div className="mt-1 font-medium text-[#1D6FA5]">
                            {o.review_recommendation}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
