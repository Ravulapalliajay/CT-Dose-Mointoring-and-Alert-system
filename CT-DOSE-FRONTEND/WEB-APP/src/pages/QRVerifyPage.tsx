import React, { useState } from "react";
import { Download, ScanLine, ShieldAlert } from "lucide-react";
import api, { downloadPdfReport } from "../services/api";
import QRSubNav from "../components/QRSubNav";
import StatusBadge from "../components/StatusBadge";
import { QRVerifyResponse } from "../types";

export default function QRVerifyPage() {
  const [token, setToken] = useState("");
  const [result, setResult] = useState<QRVerifyResponse | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setResult(null);
    setLoading(true);
    try {
      const res = await api.post<QRVerifyResponse>("/qr/verify/", {
        qr_identifier: token.trim(),
      });
      setResult(res.data);
    } catch (err: any) {
      setError(
        err.response?.data?.detail ||
          err.response?.data?.message ||
          "QR verification failed."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <QRSubNav />

      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-lg font-bold text-[#0F2942]">Scan &amp; Verify Patient QR Code</h2>
        <p className="mt-1 text-sm text-slate-600">
          Enter or paste a scanned QR identifier to verify status, permissions, and retrieve authorized CT dose records.
        </p>

        <form onSubmit={handleVerify} className="mt-4 flex flex-wrap gap-3">
          <input
            required
            value={token}
            onChange={(e) => setToken(e.target.value)}
            placeholder="Paste scanned QR identifier (e.g. QR-...)"
            aria-label="QR identifier"
            className="min-h-[44px] flex-1 rounded-lg border border-slate-300 px-3 text-sm"
          />
          <button
            type="submit"
            disabled={loading}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#1D6FA5] px-5 text-sm font-semibold text-white hover:bg-[#0F2942] disabled:opacity-60"
          >
            <ScanLine className="h-4 w-4" />
            <span>{loading ? "Verifying..." : "Verify QR Code"}</span>
          </button>
        </form>

        {error && (
          <div role="alert" className="mt-4 flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
            <ShieldAlert className="h-5 w-5 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {result && (
        <div className="space-y-5 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
            <div>
              <div className="text-xs font-semibold uppercase text-[#1D6FA5]">
                Verified Patient Record
              </div>
              <h3 className="text-xl font-bold text-[#0F2942]">
                {result.patient.patient_id} — {result.patient.full_name}
              </h3>
              <p className="text-xs text-slate-500">
                Reg. Date: {result.patient.registration_date} • Referring Doctor:{" "}
                {result.patient.referring_doctor_name || "Unassigned"} • Clinical Review:{" "}
                {result.additional.clinical_review_status}
              </p>
            </div>
            {result.additional.report_available && (
              <button
                type="button"
                onClick={() =>
                  downloadPdfReport(
                    result.additional.patient_report_endpoint,
                    `patient_dose_report_${result.patient.patient_id}.pdf`
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1D6FA5] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0F2942]"
              >
                <Download className="h-4 w-4" />
                <span>Download Dose PDF</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <div className="rounded-xl bg-[#F4F6F8] p-4">
              <div className="text-xs text-slate-500">Total Scans</div>
              <div className="text-xl font-bold text-[#0F2942]">{result.dose_monitoring.total_scans}</div>
            </div>
            <div className="rounded-xl bg-[#F4F6F8] p-4">
              <div className="text-xs text-slate-500">Cumulative CTDIvol</div>
              <div className="text-xl font-bold text-[#0F2942]">
                {result.dose_monitoring.cumulative_ctdivol} mGy
              </div>
            </div>
            <div className="rounded-xl bg-[#F4F6F8] p-4">
              <div className="text-xs text-slate-500">Cumulative DLP</div>
              <div className="text-xl font-bold text-[#1D6FA5]">
                {result.dose_monitoring.cumulative_dlp} mGy·cm
              </div>
            </div>
            <div className="rounded-xl bg-[#F4F6F8] p-4">
              <div className="text-xs text-slate-500">Active Alerts</div>
              <div className="text-xl font-bold text-rose-700">
                {result.dose_monitoring.active_alerts_count}
              </div>
            </div>
          </div>

          <div className="table-wrapper" tabIndex={0} role="region" aria-label="Verified patient CT scans">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#0F2942] text-xs uppercase text-white">
                <tr>
                  <th className="px-3 py-2.5">Scan ID</th>
                  <th className="px-3 py-2.5">Date</th>
                  <th className="px-3 py-2.5">Type / Region</th>
                  <th className="px-3 py-2.5">Scanner</th>
                  <th className="px-3 py-2.5">CTDIvol</th>
                  <th className="px-3 py-2.5">DLP</th>
                  <th className="px-3 py-2.5">Alert</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {result.scans.map((s) => (
                  <tr key={s.id}>
                    <td className="px-3 py-2.5 font-semibold text-[#0F2942]">{s.scan_id}</td>
                    <td className="px-3 py-2.5">{s.scan_date}</td>
                    <td className="px-3 py-2.5">{s.scan_type} ({s.body_region})</td>
                    <td className="px-3 py-2.5">{s.scanner_name}</td>
                    <td className="px-3 py-2.5">{s.ctdivol} mGy</td>
                    <td className="px-3 py-2.5 font-semibold text-[#1D6FA5]">{s.dlp} mGy·cm</td>
                    <td className="px-3 py-2.5">
                      <StatusBadge value={s.alert_info?.category || "NORMAL"} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

