import React, { useCallback, useEffect, useState } from "react";
import { Download, Edit3, Eye, FileDown, Search } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import api, { downloadPdfReport } from "../services/api";
import ModalDialog from "../components/ModalDialog";
import StatusBadge from "../components/StatusBadge";
import { CTScan, Department } from "../types";

export default function ScanHistoryPage() {
  const { user } = useAuth();
  const canCorrect = Boolean(user && ["ADMIN", "TECHNICIAN"].includes(user.role));

  const [scans, setScans] = useState<CTScan[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [count, setCount] = useState(0);
  const [page, setPage] = useState(1);

  const [search, setSearch] = useState("");
  const [department, setDepartment] = useState("");
  const [alertCategory, setAlertCategory] = useState("");
  const [ordering, setOrdering] = useState("-scan_date");
  const [loading, setLoading] = useState(true);

  const [detailScan, setDetailScan] = useState<CTScan | null>(null);
  const [editScan, setEditScan] = useState<CTScan | null>(null);
  const [editForm, setEditForm] = useState({ ctdivol: "", dlp: "", correction_reason: "" });
  const [editError, setEditError] = useState("");

  const fetchScans = useCallback(async () => {
    setLoading(true);
    try {
      const params: Record<string, string | number> = { page, page_size: 12, ordering };
      if (search.trim()) params.search = search.trim();
      if (department) params.department = department;
      if (alertCategory) params.alert_category = alertCategory;

      const [scanRes, deptRes] = await Promise.all([
        api.get("/scans/", { params }),
        api.get("/departments/", { params: { page_size: 100 } }),
      ]);
      setScans(scanRes.data.results || []);
      setCount(scanRes.data.count || 0);
      setDepartments(deptRes.data.results || []);
    } finally {
      setLoading(false);
    }
  }, [page, ordering, search, department, alertCategory]);

  useEffect(() => {
    fetchScans();
  }, [fetchScans]);

  const handleExportCsv = async () => {
    const res = await api.get("/scans/export/", {
      params: { search, department, alert_category: alertCategory },
      responseType: "blob",
    });
    const url = window.URL.createObjectURL(new Blob([res.data], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "ct_scan_history.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
  };

  const openCorrection = (s: CTScan) => {
    setEditScan(s);
    setEditForm({
      ctdivol: String(s.ctdivol),
      dlp: String(s.dlp),
      correction_reason: "",
    });
    setEditError("");
  };

  const handleSaveCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editScan) return;
    setEditError("");
    try {
      await api.patch(`/scans/${editScan.id}/`, editForm);
      setEditScan(null);
      fetchScans();
    } catch (err: any) {
      setEditError(
        err.response?.data?.message ||
          JSON.stringify(err.response?.data?.details || "Failed to submit correction.")
      );
    }
  };

  const totalPages = Math.max(1, Math.ceil(count / 12));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-1 flex-wrap items-center gap-3">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setPage(1);
                setSearch(e.target.value);
              }}
              placeholder="Search Scan ID, Patient ID, name, or type..."
              aria-label="Search scan history"
              className="min-h-[42px] w-full rounded-lg border border-slate-300 pl-9 pr-3 text-sm"
            />
          </div>
          <select
            value={department}
            onChange={(e) => {
              setPage(1);
              setDepartment(e.target.value);
            }}
            aria-label="Filter by department"
            className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-3 text-sm"
          >
            <option value="">All Departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          <select
            value={alertCategory}
            onChange={(e) => {
              setPage(1);
              setAlertCategory(e.target.value);
            }}
            aria-label="Filter by alert status"
            className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-3 text-sm"
          >
            <option value="">All Alert Statuses</option>
            <option value="NORMAL">Normal</option>
            <option value="WARNING">Warning</option>
            <option value="CRITICAL">Critical</option>
          </select>
          <select
            value={ordering}
            onChange={(e) => setOrdering(e.target.value)}
            aria-label="Sort scan records"
            className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-3 text-sm"
          >
            <option value="-scan_date">Newest First</option>
            <option value="scan_date">Oldest First</option>
            <option value="-dlp">Highest DLP</option>
            <option value="-ctdivol">Highest CTDIvol</option>
          </select>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          <FileDown className="h-4 w-4" />
          <span>Export CSV</span>
        </button>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="table-wrapper" tabIndex={0} role="region" aria-label="Complete CT scan history">
          <table className="w-full text-left text-sm">
            <thead className="bg-[#0F2942] text-xs uppercase text-white">
              <tr>
                <th className="px-4 py-3">Scan ID</th>
                <th className="px-4 py-3">Patient</th>
                <th className="px-4 py-3">Date &amp; Time</th>
                <th className="px-4 py-3">Scan Type / Scanner</th>
                <th className="px-4 py-3">CTDIvol</th>
                <th className="px-4 py-3">DLP</th>
                <th className="px-4 py-3">Classification</th>
                <th className="px-4 py-3">Referring Doctor</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={9} className="p-6 text-center text-slate-500">
                    Loading scan history...
                  </td>
                </tr>
              ) : scans.length === 0 ? (
                <tr>
                  <td colSpan={9} className="p-6 text-center text-slate-500">
                    No scan records found.
                  </td>
                </tr>
              ) : (
                scans.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-semibold text-[#0F2942]">
                      {s.scan_id}
                      {s.is_corrected && (
                        <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
                          Audited Edit
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium">{s.patient_code}</div>
                      <div className="text-xs text-slate-500">{s.patient_name}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div>{s.scan_date}</div>
                      <div className="text-xs text-slate-500">{s.scan_time}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div>{s.scan_type}</div>
                      <div className="text-xs text-slate-500">{s.scanner_model || s.scanner_name}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium">{s.ctdivol} mGy</div>
                      <div className="mt-1">
                        <StatusBadge value={s.ctdivol_status || "NORMAL"} />
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-[#1D6FA5]">{s.dlp} mGy·cm</div>
                      <div className="mt-1">
                        <StatusBadge value={s.dlp_status || "NORMAL"} />
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge value={s.dose_classification || s.alert_info?.category || "NORMAL"} />
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">{s.referring_doctor_name || "—"}</td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setDetailScan(s)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          <span>Details</span>
                        </button>
                        {canCorrect && (
                          <button
                            type="button"
                            onClick={() => openCorrection(s)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-xs font-medium text-amber-800 hover:bg-amber-50"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            <span>Correct</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            downloadPdfReport(
                              `/reports/scan/${s.id}/`,
                              `ct_scan_report_${s.scan_id}.pdf`
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-xs font-medium text-[#1D6FA5] hover:bg-sky-50"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>PDF</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-sm text-slate-600">
          <span>
            Showing page {page} of {totalPages} ({count} total scans)
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      <ModalDialog
        open={Boolean(detailScan)}
        onClose={() => setDetailScan(null)}
        title={`CT Scan Details — ${detailScan?.scan_id || ""}`}
      >
        {detailScan && (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-2 gap-3 rounded-xl bg-[#F4F6F8] p-4">
              <div><strong>Patient:</strong> {detailScan.patient_code} ({detailScan.patient_name})</div>
              <div><strong>Scanner:</strong> {detailScan.scanner_name} ({detailScan.scanner_manufacturer})</div>
              <div><strong>Date &amp; Time:</strong> {detailScan.scan_date} {detailScan.scan_time}</div>
              <div><strong>Protocol:</strong> {detailScan.protocol_display}</div>
              <div><strong>CTDIvol:</strong> {detailScan.ctdivol} mGy</div>
              <div><strong>DLP:</strong> {detailScan.dlp} mGy·cm ({detailScan.dlp_source})</div>
              <div><strong>Phases:</strong> {detailScan.number_of_phases}</div>
              <div><strong>Technician:</strong> {detailScan.technician_name || "—"}</div>
            </div>
            <div className="rounded-lg border border-slate-200 p-3">
              <strong>DRL Comparison:</strong> {detailScan.drl_comparison?.trigger_reason}
            </div>
            {detailScan.is_corrected && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                <strong>Audited Correction Reason:</strong> {detailScan.correction_reason}
              </div>
            )}
          </div>
        )}
      </ModalDialog>

      <ModalDialog
        open={Boolean(editScan)}
        onClose={() => setEditScan(null)}
        title={`Audited Scan Correction — ${editScan?.scan_id || ""}`}
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleSaveCorrection} className="space-y-4">
          {editError && (
            <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
              {editError}
            </div>
          )}
          <div>
            <label htmlFor="corr-ctdi" className="mb-1 block text-sm font-medium text-slate-700">
              Corrected CTDIvol (mGy) *
            </label>
            <input
              id="corr-ctdi"
              type="number"
              step="0.01"
              min="0.01"
              required
              value={editForm.ctdivol}
              onChange={(e) => setEditForm({ ...editForm, ctdivol: e.target.value })}
              className="min-h-[42px] w-full rounded-lg border border-slate-300 px-3 text-sm"
            />
          </div>
          <div>
            <label htmlFor="corr-dlp" className="mb-1 block text-sm font-medium text-slate-700">
              Corrected DLP (mGy·cm) *
            </label>
            <input
              id="corr-dlp"
              type="number"
              step="0.01"
              min="0.01"
              required
              value={editForm.dlp}
              onChange={(e) => setEditForm({ ...editForm, dlp: e.target.value })}
              className="min-h-[42px] w-full rounded-lg border border-slate-300 px-3 text-sm"
            />
          </div>
          <div>
            <label htmlFor="corr-reason" className="mb-1 block text-sm font-medium text-slate-700">
              Documented Reason for Correction (Logged in Audit Trail) *
            </label>
            <textarea
              id="corr-reason"
              required
              rows={3}
              value={editForm.correction_reason}
              onChange={(e) => setEditForm({ ...editForm, correction_reason: e.target.value })}
              placeholder="Explain why the dose values are being corrected..."
              className="w-full rounded-lg border border-slate-300 p-3 text-sm"
            />
          </div>
          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setEditScan(null)}
              className="min-h-[42px] rounded-lg border border-slate-300 px-4 text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[42px] rounded-lg bg-[#1D6FA5] px-5 text-sm font-semibold text-white hover:bg-[#0F2942]"
            >
              Save Audited Correction
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}

