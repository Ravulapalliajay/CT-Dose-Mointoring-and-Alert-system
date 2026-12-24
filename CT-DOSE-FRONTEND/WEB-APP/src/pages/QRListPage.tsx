import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Download,
  Eye,
  FileHeart,
  LayoutGrid,
  List,
  Power,
  Printer,
  RefreshCw,
  ScanLine,
  Search,
  ShieldOff,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import api from "../services/api";
import QRSubNav from "../components/QRSubNav";
import QRCodeImage, { downloadQRCodePng } from "../components/QRCodeImage";
import { PatientQRCode } from "../types";

export default function QRListPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === "ADMIN";
  const canManage = Boolean(user && ["ADMIN", "TECHNICIAN"].includes(user.role));

  const [items, setItems] = useState<PatientQRCode[]>([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [sortOrder, setSortOrder] = useState("-patient__registration_date");
  const [viewMode, setViewMode] = useState<"cards" | "table">("cards");
  const [loading, setLoading] = useState(true);

  const loadList = useCallback(async () => {
    setLoading(true);
    try {
      const params: Record<string, string | number> = {
        page_size: 100,
        ordering: sortOrder,
      };
      if (search.trim()) params.search = search.trim();
      if (statusFilter) params.status = statusFilter;
      const res = await api.get("/qr/codes/", { params });
      setItems(res.data.results || []);
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, sortOrder]);

  useEffect(() => {
    loadList();
  }, [loadList]);

  const handleRevoke = async (id: number) => {
    await api.post(`/qr/revoke/${id}/`, { reason: "Revoked via QR directory" });
    loadList();
  };

  const handleToggleStatus = async (qr: PatientQRCode) => {
    const target = qr.status === "ACTIVE" ? "INACTIVE" : "ACTIVE";
    await api.post(`/qr/toggle-status/${qr.id}/`, { status: target });
    loadList();
  };

  const handleRegenerate = async (id: number) => {
    await api.post(`/qr/regenerate/${id}/`, {});
    loadList();
  };

  const badgeCls = (status: string) => {
    if (status === "ACTIVE") return "bg-emerald-50 text-emerald-700";
    if (status === "INACTIVE") return "bg-amber-50 text-amber-800";
    return "bg-rose-50 text-rose-700";
  };

  return (
    <div className="space-y-5">
      <QRSubNav />

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-1 flex-wrap items-center gap-3">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search patient by name, ID, or MRN..."
              aria-label="Search patient QR codes"
              className="min-h-[42px] w-full rounded-lg border border-slate-300 pl-9 pr-3 text-sm"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter QR status"
            className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-3 text-sm"
          >
            <option value="">All Statuses</option>
            <option value="ACTIVE">ACTIVE</option>
            <option value="INACTIVE">INACTIVE</option>
            <option value="REVOKED">REVOKED</option>
            <option value="EXPIRED">EXPIRED</option>
          </select>
          <select
            value={sortOrder}
            onChange={(e) => setSortOrder(e.target.value)}
            aria-label="Sort by registration date"
            className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-3 text-sm"
          >
            <option value="-patient__registration_date">Registration Date (Newest)</option>
            <option value="patient__registration_date">Registration Date (Oldest)</option>
            <option value="-created_at">QR Created (Newest)</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-200 p-0.5">
            <button
              type="button"
              onClick={() => setViewMode("cards")}
              aria-label="Card view"
              className={`rounded-md p-2 ${viewMode === "cards" ? "bg-[#0F2942] text-white" : "text-slate-600"}`}
            >
              <LayoutGrid className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode("table")}
              aria-label="Table view"
              className={`rounded-md p-2 ${viewMode === "table" ? "bg-[#0F2942] text-white" : "text-slate-600"}`}
            >
              <List className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          <Link
            to="/qr-records/verify"
            className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-[#1D6FA5] px-4 text-xs font-semibold text-white hover:bg-[#0F2942]"
          >
            <ScanLine className="h-4 w-4" aria-hidden="true" />
            <span>Scan QR Code</span>
          </Link>
        </div>
      </div>

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 shadow-sm">
          Loading patient QR codes...
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 shadow-sm">
          No patient QR records match your filter.
        </div>
      ) : viewMode === "cards" ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {items.map((qr) => (
            <div
              key={qr.id}
              className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div className="flex items-start gap-4">
                <QRCodeImage
                  value={qr.scan_url || qr.qr_identifier}
                  size={84}
                  alt={`QR ${qr.patient_code}`}
                  encodeUrl={!qr.scan_url}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-[#0F2942]">{qr.patient_code}</span>
                    <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${badgeCls(qr.status)}`}>
                      {qr.status}
                    </span>
                  </div>
                  <div className="mt-0.5 truncate text-sm font-semibold text-slate-900">
                    {qr.patient_name}
                  </div>
                  <div className="mt-1 text-xs text-slate-500">
                    MRN: {qr.medical_record_number || "—"}
                  </div>
                  <div className="text-xs text-slate-500">
                    Registered: {qr.patient_registration_date || new Date(qr.created_at).toLocaleDateString()}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5 border-t border-slate-100 pt-3">
                <Link
                  to={`/qr-records/${qr.id}`}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-[#0F2942] hover:bg-sky-50"
                >
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Details</span>
                </Link>
                {qr.status === "ACTIVE" && (
                  <Link
                    to={`/qr/scan/${qr.qr_identifier}`}
                    className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-xs font-semibold text-[#1D6FA5] hover:bg-sky-100"
                  >
                    <FileHeart className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Medical Records</span>
                  </Link>
                )}
                <button
                  type="button"
                  onClick={() => downloadQRCodePng(qr.qr_identifier, qr.patient_code)}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#1D6FA5] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#0F2942]"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Download PNG</span>
                </button>
                <Link
                  to={`/qr-records/${qr.id}/print`}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                >
                  <Printer className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Print</span>
                </Link>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => handleRegenerate(qr.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-100"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Regenerate</span>
                  </button>
                )}
                {canManage && (qr.status === "ACTIVE" || qr.status === "INACTIVE") && (
                  <button
                    type="button"
                    onClick={() => handleToggleStatus(qr)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                  >
                    <Power className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{qr.status === "ACTIVE" ? "Set Inactive" : "Activate"}</span>
                  </button>
                )}
                {canManage && qr.status === "ACTIVE" && (
                  <button
                    type="button"
                    onClick={() => handleRevoke(qr.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-medium text-rose-800 hover:bg-rose-100"
                  >
                    <ShieldOff className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Revoke</span>
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="table-wrapper" tabIndex={0} role="region" aria-label="Patient QR code list">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#0F2942] text-xs uppercase text-white">
                <tr>
                  <th className="px-4 py-3">QR Preview</th>
                  <th className="px-4 py-3">Patient</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Registration Date</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((qr) => (
                  <tr key={qr.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <QRCodeImage
                        value={qr.scan_url || qr.qr_identifier}
                        size={52}
                        alt={`QR ${qr.patient_code}`}
                        encodeUrl={!qr.scan_url}
                      />
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-[#0F2942]">{qr.patient_code}</div>
                      <div className="text-xs text-slate-600">{qr.patient_name}</div>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${badgeCls(qr.status)}`}>
                        {qr.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {qr.patient_registration_date || new Date(qr.created_at).toLocaleDateString()}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex flex-wrap justify-end gap-1.5">
                        <Link
                          to={`/qr-records/${qr.id}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-[#0F2942] hover:bg-sky-50"
                        >
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Details</span>
                        </Link>
                        {qr.status === "ACTIVE" && (
                          <Link
                            to={`/qr/scan/${qr.qr_identifier}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-xs font-medium text-[#1D6FA5]"
                          >
                            <FileHeart className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Medical Records</span>
                          </Link>
                        )}
                        <button
                          type="button"
                          onClick={() => downloadQRCodePng(qr.qr_identifier, qr.patient_code)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-[#1D6FA5] hover:bg-sky-50"
                        >
                          <Download className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>PNG</span>
                        </button>
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => handleRegenerate(qr.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-100"
                          >
                            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Regenerate</span>
                          </button>
                        )}
                      </div>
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
