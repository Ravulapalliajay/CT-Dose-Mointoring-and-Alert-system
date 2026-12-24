import React, { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Download, FileHeart, Power, Printer, RefreshCw, ShieldOff } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import api from "../services/api";
import QRSubNav from "../components/QRSubNav";
import QRCodeImage, { downloadQRCodePng } from "../components/QRCodeImage";
import { PatientQRCode, QRAccessLog } from "../types";

export default function QRDetailsPage() {
  const { qrId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const isAdmin = user?.role === "ADMIN";
  const canManage = Boolean(user && ["ADMIN", "TECHNICIAN"].includes(user.role));

  const [qr, setQr] = useState<PatientQRCode | null>(null);
  const [logs, setLogs] = useState<QRAccessLog[]>([]);
  const [error, setError] = useState("");

  const loadDetail = useCallback(async () => {
    try {
      const res = await api.get<{ qr: PatientQRCode; access_logs: QRAccessLog[] }>(
        `/qr/codes/${qrId}/`
      );
      setQr(res.data.qr);
      setLogs(res.data.access_logs || []);
    } catch {
      setError("QR code record not found or inaccessible.");
    }
  }, [qrId]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  const handleRevoke = async () => {
    if (!qr) return;
    await api.post(`/qr/revoke/${qr.id}/`, { reason: "Revoked from QR details page" });
    loadDetail();
  };

  const handleToggleStatus = async () => {
    if (!qr) return;
    await api.post(`/qr/toggle-status/${qr.id}/`, {
      status: qr.status === "ACTIVE" ? "INACTIVE" : "ACTIVE",
    });
    loadDetail();
  };

  const handleRegenerate = async () => {
    if (!qr) return;
    const res = await api.post<PatientQRCode>(`/qr/regenerate/${qr.id}/`, {});
    navigate(`/qr-records/${res.data.id}`);
  };

  return (
    <div className="space-y-6">
      <QRSubNav />

      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          {error}
        </div>
      )}

      {qr && (
        <>
          <div className="flex flex-col gap-6 rounded-xl border border-slate-200 bg-white p-6 shadow-sm md:flex-row">
            <div className="flex flex-col items-center gap-3">
              <QRCodeImage
                value={qr.scan_url || qr.qr_identifier}
                size={200}
                alt={`QR ${qr.patient_code}`}
                encodeUrl={!qr.scan_url}
              />
              <span
                className={`rounded-full px-3 py-1 text-xs font-semibold ${
                  qr.status === "ACTIVE"
                    ? "bg-emerald-50 text-emerald-700"
                    : qr.status === "INACTIVE"
                    ? "bg-amber-50 text-amber-800"
                    : "bg-rose-50 text-rose-700"
                }`}
              >
                {qr.status}
              </span>
            </div>

            <div className="flex-1 space-y-3 text-sm">
              <h2 className="text-xl font-bold text-[#0F2942]">
                {qr.patient_code} — {qr.patient_name}
              </h2>
              <div className="grid grid-cols-1 gap-2 rounded-xl bg-[#F4F6F8] p-4 sm:grid-cols-2">
                <div><strong>QR Record ID:</strong> #{qr.id}</div>
                <div><strong>Hospital:</strong> {qr.hospital_name || "City General Medical Center"}</div>
                <div><strong>Department:</strong> {qr.department_name || "—"}</div>
                <div><strong>Created:</strong> {new Date(qr.created_at).toLocaleString()}</div>
                <div><strong>Created By:</strong> {qr.created_by_name || "System"}</div>
                <div>
                  <strong>Expires:</strong>{" "}
                  {qr.expires_at ? new Date(qr.expires_at).toLocaleString() : "No expiration"}
                </div>
                {qr.revoked_at && (
                  <div className="sm:col-span-2 text-rose-700">
                    <strong>Revoked:</strong> {new Date(qr.revoked_at).toLocaleString()} by{" "}
                    {qr.revoked_by_name || "Staff"}
                  </div>
                )}
              </div>

              <p className="text-xs text-slate-500">
                Security Notice: This QR code carries only an opaque access token. Patient identity and CT dose values require valid hospital JWT authentication.
              </p>

              <div className="flex flex-wrap gap-2 pt-2">
                {qr.status === "ACTIVE" && (
                  <Link
                    to={`/qr/scan/${qr.qr_identifier}`}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F2942] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D6FA5]"
                  >
                    <FileHeart className="h-4 w-4" />
                    <span>Open Medical &amp; Dose Record</span>
                  </Link>
                )}
                <button
                  type="button"
                  onClick={() => downloadQRCodePng(qr.qr_identifier, qr.patient_code)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#1D6FA5] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0F2942]"
                >
                  <Download className="h-4 w-4" />
                  <span>Download QR Code (PNG)</span>
                </button>
                <Link
                  to={`/qr-records/${qr.id}/print`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-[#0F2942] hover:bg-slate-50"
                >
                  <Printer className="h-4 w-4" />
                  <span>Print QR Card</span>
                </Link>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={handleRegenerate}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                  >
                    <RefreshCw className="h-4 w-4" />
                    <span>Regenerate QR Code</span>
                  </button>
                )}
                {canManage && (qr.status === "ACTIVE" || qr.status === "INACTIVE") && (
                  <button
                    type="button"
                    onClick={handleToggleStatus}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    <Power className="h-4 w-4" />
                    <span>{qr.status === "ACTIVE" ? "Set Inactive" : "Activate QR"}</span>
                  </button>
                )}
                {canManage && qr.status === "ACTIVE" && (
                  <button
                    type="button"
                    onClick={handleRevoke}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-800 hover:bg-rose-100"
                  >
                    <ShieldOff className="h-4 w-4" />
                    <span>Revoke QR Code</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h3 className="mb-3 text-base font-semibold text-[#0F2942]">
              Access History for QR #{qr.id}
            </h3>
            <div className="table-wrapper" tabIndex={0} role="region" aria-label="QR access logs">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#0F2942] uppercase text-white">
                  <tr>
                    <th className="px-3 py-2.5">Timestamp</th>
                    <th className="px-3 py-2.5">Staff Member</th>
                    <th className="px-3 py-2.5">Action</th>
                    <th className="px-3 py-2.5">Result</th>
                    <th className="px-3 py-2.5">Summary</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {logs.map((l) => (
                    <tr key={l.id}>
                      <td className="px-3 py-2.5 text-slate-500">
                        {new Date(l.access_time).toLocaleString()}
                      </td>
                      <td className="px-3 py-2.5 font-medium">{l.accessed_by_name}</td>
                      <td className="px-3 py-2.5 font-semibold text-[#1D6FA5]">{l.action}</td>
                      <td className="px-3 py-2.5 font-semibold">{l.access_status}</td>
                      <td className="px-3 py-2.5 text-slate-600">{l.details}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

