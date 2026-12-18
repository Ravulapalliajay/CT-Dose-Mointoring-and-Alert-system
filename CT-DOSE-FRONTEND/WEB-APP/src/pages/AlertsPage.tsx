import React, { useCallback, useEffect, useState } from "react";
import { Check, MessageSquarePlus, Search, UserCheck } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import api from "../services/api";
import ModalDialog from "../components/ModalDialog";
import StatusBadge from "../components/StatusBadge";
import { Doctor, DoseAlert } from "../types";

export default function AlertsPage() {
  const { user } = useAuth();
  const canAck = Boolean(user && ["ADMIN", "DOCTOR", "TECHNICIAN"].includes(user.role));
  const canReviewOrClose = Boolean(user && ["ADMIN", "DOCTOR"].includes(user.role));

  const [alerts, setAlerts] = useState<DoseAlert[]>([]);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [category, setCategory] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);

  const [selected, setSelected] = useState<DoseAlert | null>(null);
  const [reviewStatus, setReviewStatus] = useState("JUSTIFIED_CLINICAL");
  const [markAlertStatus, setMarkAlertStatus] = useState("REVIEWED");
  const [reviewComment, setReviewComment] = useState("");
  const [assignDoctorId, setAssignDoctorId] = useState("");
  const [closureReason, setClosureReason] = useState("");
  const [actionError, setActionError] = useState("");

  const fetchAlerts = useCallback(async () => {
    setLoading(true);
    try {
      const params: Record<string, string | number> = { page_size: 100 };
      if (category) params.category = category;
      if (statusFilter) params.status = statusFilter;
      if (search.trim()) params.search = search.trim();
      const [aRes, dRes] = await Promise.all([
        api.get("/alerts/", { params }),
        api.get("/doctors/", { params: { page_size: 100 } }),
      ]);
      setAlerts(aRes.data.results || []);
      setDoctors(dRes.data.results || []);
    } finally {
      setLoading(false);
    }
  }, [category, statusFilter, search]);

  useEffect(() => {
    fetchAlerts();
  }, [fetchAlerts]);

  const reloadSelected = async (id: number) => {
    const res = await api.get<DoseAlert>(`/alerts/${id}/`);
    setSelected(res.data);
    fetchAlerts();
  };

  const handleAcknowledge = async (id: number) => {
    setActionError("");
    try {
      await api.patch(`/alerts/${id}/acknowledge/`, {});
      if (selected?.id === id) await reloadSelected(id);
      else fetchAlerts();
    } catch (err: any) {
      setActionError(err.response?.data?.message || "Could not acknowledge alert.");
    }
  };

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || !assignDoctorId) return;
    setActionError("");
    try {
      await api.post(`/alerts/${selected.id}/assign/`, {
        assigned_doctor: Number(assignDoctorId),
      });
      setAssignDoctorId("");
      await reloadSelected(selected.id);
    } catch (err: any) {
      setActionError(err.response?.data?.detail || "Could not assign doctor.");
    }
  };

  const handleAddReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setActionError("");
    try {
      await api.post(`/alerts/${selected.id}/review/`, {
        review_status: reviewStatus,
        alert_status: markAlertStatus,
        comments: reviewComment,
      });
      setReviewComment("");
      await reloadSelected(selected.id);
    } catch (err: any) {
      setActionError(err.response?.data?.detail || "Failed to add clinical review.");
    }
  };

  const handleSetStatus = async (targetStatus: string) => {
    if (!selected) return;
    setActionError("");
    try {
      await api.post(`/alerts/${selected.id}/set-status/`, { status: targetStatus });
      await reloadSelected(selected.id);
    } catch (err: any) {
      setActionError(err.response?.data?.detail || "Could not update alert status.");
    }
  };

  const handleCloseAlert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setActionError("");
    try {
      await api.post(`/alerts/${selected.id}/close/`, {
        closure_reason: closureReason,
      });
      setClosureReason("");
      await reloadSelected(selected.id);
    } catch (err: any) {
      setActionError(err.response?.data?.detail || "Closure reason is required.");
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="relative min-w-[240px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search Alert ID, Patient ID, Scan ID..."
            aria-label="Search alerts"
            className="min-h-[42px] w-full rounded-lg border border-slate-300 pl-9 pr-3 text-sm"
          />
        </div>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          aria-label="Filter by alert category"
          className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-3 text-sm"
        >
          <option value="">All Categories</option>
          <option value="WARNING">Warning</option>
          <option value="CRITICAL">Critical</option>
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="Filter by alert status"
          className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-3 text-sm"
        >
          <option value="">All Statuses</option>
          <option value="NEW">New</option>
          <option value="UNDER_REVIEW">Under Review</option>
          <option value="REVIEWED">Reviewed</option>
          <option value="CLOSED">Closed</option>
        </select>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="table-wrapper" tabIndex={0} role="region" aria-label="Radiation dose alerts">
          <table className="w-full text-left text-sm">
            <thead className="bg-[#0F2942] text-xs uppercase text-white">
              <tr>
                <th className="px-4 py-3">Alert ID</th>
                <th className="px-4 py-3">Patient / Scan</th>
                <th className="px-4 py-3">Recorded vs Reference</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Review Status</th>
                <th className="px-4 py-3">Assigned Staff</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="p-6 text-center text-slate-500">
                    Loading alerts...
                  </td>
                </tr>
              ) : alerts.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-6 text-center text-slate-500">
                    No dose review alerts match the current filters.
                  </td>
                </tr>
              ) : (
                alerts.map((a) => {
                  const activeAssign = (a.assignments || []).find((x) => x.is_active);
                  return (
                    <tr key={a.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 font-semibold text-[#0F2942]">
                        <div>{a.alert_id}</div>
                        <div className="text-xs font-normal text-slate-500">
                          {new Date(a.created_at).toLocaleDateString()}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium">
                          {a.patient_code} — {a.scan_code}
                        </div>
                        <div className="text-xs text-slate-500">{a.scan_type}</div>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <div>
                          CTDIvol: <strong>{a.recorded_ctdivol}</strong> / {a.reference_ctdivol || "N/A"} mGy{" "}
                          {a.ctdivol_status && <span className="font-semibold text-slate-600">({a.ctdivol_status})</span>}
                        </div>
                        <div>
                          DLP: <strong className="text-[#1D6FA5]">{a.recorded_dlp}</strong> /{" "}
                          {a.reference_dlp || "N/A"} mGy·cm{" "}
                          {a.dlp_status && <span className="font-semibold text-slate-600">({a.dlp_status})</span>}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge value={a.category} />
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge value={a.status_label || a.status} />
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700">
                        <div>{activeAssign?.assigned_doctor_name || "Unassigned"}</div>
                        {a.reviewed_by_name && (
                          <div className="text-[11px] text-slate-500">Reviewed: {a.reviewed_by_name}</div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {canAck && a.status === "OPEN" && (
                            <button
                              type="button"
                              onClick={() => handleAcknowledge(a.id)}
                              className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-xs font-semibold text-[#0F2942] hover:bg-sky-100"
                            >
                              <Check className="h-3.5 w-3.5" />
                              <span>Acknowledge</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setActionError("");
                              setSelected(a);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-[#1D6FA5] hover:bg-slate-100"
                          >
                            <MessageSquarePlus className="h-3.5 w-3.5" />
                            <span>Review</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <ModalDialog
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={`Dose Alert Review — ${selected?.alert_id || ""}`}
        maxWidth="max-w-3xl"
      >
        {selected && (
          <div className="space-y-5">
            {actionError && (
              <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
                {actionError}
              </div>
            )}

            <div className="grid grid-cols-2 gap-4 rounded-xl bg-[#F4F6F8] p-4 sm:grid-cols-4">
              <div>
                <div className="text-xs text-slate-500">Patient / Scan</div>
                <div className="font-semibold text-[#0F2942]">
                  {selected.patient_code} / {selected.scan_code}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Category / Status</div>
                <div className="mt-1 flex flex-wrap gap-1">
                  <StatusBadge value={selected.category} />
                  <StatusBadge value={selected.status} />
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">CTDIvol vs Ref</div>
                <div className="font-semibold">
                  {selected.recorded_ctdivol} / {selected.reference_ctdivol || "N/A"} mGy
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">DLP vs Ref</div>
                <div className="font-semibold text-[#1D6FA5]">
                  {selected.recorded_dlp} / {selected.reference_dlp || "N/A"} mGy·cm
                </div>
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 p-3 text-sm text-slate-700">
              <strong className="text-[#0F2942]">Trigger Criteria: </strong>
              {selected.trigger_reason}
            </div>

            <div>
              <h2 className="text-sm font-semibold text-[#0F2942]">
                Clinical Review History ({selected.reviews?.length || 0})
              </h2>
              <div className="mt-2 space-y-2">
                {(selected.reviews || []).length === 0 ? (
                  <p className="text-xs text-slate-500">No clinical reviews recorded yet.</p>
                ) : (
                  (selected.reviews || []).map((r) => (
                    <div key={r.id} className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                      <div className="flex justify-between font-semibold text-[#0F2942]">
                        <span>
                          {r.reviewer_name} ({r.review_status.replaceAll("_", " ")})
                        </span>
                        <span className="text-slate-400">
                          {new Date(r.reviewed_at).toLocaleString()}
                        </span>
                      </div>
                      <p className="mt-1 text-slate-700">{r.comments}</p>
                    </div>
                  ))
                )}
              </div>
            </div>

                {canReviewOrClose && (
              <div className="grid grid-cols-1 gap-4 border-t border-slate-200 pt-4 sm:grid-cols-2">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 sm:col-span-2">
                  <span className="text-xs font-semibold text-[#0F2942]">
                    Update Review Workflow Status ({selected.reviewed_by_name ? `Last reviewed by ${selected.reviewed_by_name}` : "Unreviewed"}):
                  </span>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => handleSetStatus("UNDER_REVIEW")}
                      className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-800 hover:bg-indigo-100"
                    >
                      Under Review
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSetStatus("REVIEWED")}
                      className="rounded-lg border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-semibold text-teal-800 hover:bg-teal-100"
                    >
                      Mark Reviewed
                    </button>
                  </div>
                </div>
                <form onSubmit={handleAssign} className="space-y-2 rounded-xl border border-slate-200 p-4">
                  <h3 className="flex items-center gap-1.5 text-sm font-semibold text-[#0F2942]">
                    <UserCheck className="h-4 w-4" />
                    <span>Assign Reviewing Doctor</span>
                  </h3>
                  <select
                    required
                    value={assignDoctorId}
                    onChange={(e) => setAssignDoctorId(e.target.value)}
                    className="min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
                  >
                    <option value="">Select Doctor</option>
                    {doctors.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.full_name} ({d.specialization})
                      </option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    className="min-h-[38px] w-full rounded-lg bg-[#0F2942] text-xs font-semibold text-white hover:bg-[#1D6FA5]"
                  >
                    Assign Alert
                  </button>
                </form>

                <form onSubmit={handleCloseAlert} className="space-y-2 rounded-xl border border-slate-200 p-4">
                  <h3 className="text-sm font-semibold text-[#0F2942]">
                    Close Alert with Documented Reason
                  </h3>
                  <input
                    required
                    value={closureReason}
                    onChange={(e) => setClosureReason(e.target.value)}
                    placeholder="Documented closure reason..."
                    className="min-h-[40px] w-full rounded-lg border border-slate-300 px-3 text-sm"
                  />
                  <button
                    type="submit"
                    disabled={selected.status === "CLOSED"}
                    className="min-h-[38px] w-full rounded-lg bg-slate-800 text-xs font-semibold text-white hover:bg-slate-900 disabled:opacity-50"
                  >
                    {selected.status === "CLOSED" ? "Alert Closed" : "Close Alert"}
                  </button>
                </form>

                <form
                  onSubmit={handleAddReview}
                  className="space-y-3 rounded-xl border border-slate-200 p-4 sm:col-span-2"
                >
                  <h3 className="text-sm font-semibold text-[#0F2942]">Add Clinical Review Comments</h3>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <select
                      value={reviewStatus}
                      onChange={(e) => setReviewStatus(e.target.value)}
                      className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-3 text-sm"
                    >
                      <option value="JUSTIFIED_CLINICAL">Clinically Justified</option>
                      <option value="PROTOCOL_ADJUSTMENT">Protocol Adjustment Recommended</option>
                      <option value="EQUIPMENT_CHECK">Scanner / Physics Check Requested</option>
                      <option value="CLOSED">Review Completed</option>
                    </select>
                    <select
                      value={markAlertStatus}
                      onChange={(e) => setMarkAlertStatus(e.target.value)}
                      aria-label="Alert workflow status after review"
                      className="min-h-[40px] rounded-lg border border-slate-300 bg-white px-3 text-sm"
                    >
                      <option value="UNDER_REVIEW">Status: Under Review</option>
                      <option value="REVIEWED">Status: Reviewed</option>
                    </select>
                    <input
                      required
                      value={reviewComment}
                      onChange={(e) => setReviewComment(e.target.value)}
                      placeholder="Enter clinical review justification or recommendations..."
                      className="min-h-[40px] rounded-lg border border-slate-300 px-3 text-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    className="min-h-[40px] rounded-lg bg-[#1D6FA5] px-5 text-xs font-semibold text-white hover:bg-[#0F2942]"
                  >
                    Submit Clinical Review
                  </button>
                </form>
              </div>
            )}
          </div>
        )}
      </ModalDialog>
    </div>
  );
}

