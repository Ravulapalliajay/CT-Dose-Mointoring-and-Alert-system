import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Download, Eye, Printer, RefreshCw, Search, ShieldOff } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import api from "../services/api";
import QRSubNav from "../components/QRSubNav";
import QRCodeImage, { downloadQRCodePng } from "../components/QRCodeImage";
import { PatientQRCode } from "../types";

export default function QRListPage() {
  const { user } = useAuth();
  const canManage = Boolean(user && ["ADMIN", "TECHNICIAN"].includes(user.role));

  const [items, setItems] = useState<PatientQRCode[]>([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [loading, setLoading] = useState(true);

  const loadList = useCallback(async () => {
    setLoading(true);
    try {
      const params: Record<string, string | number> = { page_size: 100 };
      if (search.trim()) params.search = search.trim();
      if (statusFilter) params.status = statusFilter;
      const res = await api.get("/qr/codes/", { params });
      setItems(res.data.results || []);
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter]);

  useEffect(() => {
    loadList();
  }, [loadList]);

  const handleRevoke = async (id: number) => {
    await api.post(`/qr/revoke/${id}/`, { reason: "Revoked via QR directory" });
    loadList();
  };

  const handleRegenerate = async (id: number) => {
    await api.post(`/qr/regenerate/${id}/`, {});
    loadList();
  };

  return (
    <div className="space-y-5">
      <QRSubNav />

      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="relative min-w-[240px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search Patient ID, name, or MRN..."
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
          <option value="ACTIVE">Active</option>
          <option value="REVOKED">Revoked</option>
          <option value="EXPIRED">Expired</option>
        </select>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="table-wrapper" tabIndex={0} role="region" aria-label="Patient QR code list">
          <table className="w-full text-left text-sm">
            <thead className="bg-[#0F2942] text-xs uppercase text-white">
              <tr>
                <th className="px-4 py-3">QR Preview</th>
                <th className="px-4 py-3">Patient</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Created</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={5} className="p-6 text-center text-slate-500">
                    Loading patient QR codes...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-6 text-center text-slate-500">
                    No QR codes found.
                  </td>
                </tr>
              ) : (
                items.map((qr) => (
                  <tr key={qr.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <QRCodeImage value={qr.qr_identifier} size={52} alt={`QR ${qr.patient_code}`} />
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-[#0F2942]">{qr.patient_code}</div>
                      <div className="text-xs text-slate-600">{qr.patient_name}</div>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          qr.status === "ACTIVE"
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-rose-50 text-rose-700"
                        }`}
                      >
                        {qr.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {new Date(qr.created_at).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex flex-wrap justify-end gap-1.5">
                        <Link
                          to={`/qr-records/${qr.id}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-[#0F2942] hover:bg-sky-50"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          <span>Details</span>
                        </Link>
                        <button
                          type="button"
                          onClick={() => downloadQRCodePng(qr.qr_identifier, qr.patient_code)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-[#1D6FA5] hover:bg-sky-50"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>PNG</span>
                        </button>
                        <Link
                          to={`/qr-records/${qr.id}/print`}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                        >
                          <Printer className="h-3.5 w-3.5" />
                          <span>Print</span>
                        </Link>
                        {canManage && qr.status === "ACTIVE" && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleRegenerate(qr.id)}
                              className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-100"
                            >
                              <RefreshCw className="h-3.5 w-3.5" />
                              <span>Regenerate</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRevoke(qr.id)}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-medium text-rose-800 hover:bg-rose-100"
                            >
                              <ShieldOff className="h-3.5 w-3.5" />
                              <span>Revoke</span>
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

