import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { CheckCircle2, QrCode, ShieldOff, Users } from "lucide-react";
import api from "../services/api";
import QRSubNav from "../components/QRSubNav";
import QRCodeImage, { downloadQRCodePng } from "../components/QRCodeImage";
import { PatientQRCode, QRAccessLog } from "../types";

interface QRDashboardPayload {
  kpis: {
    total_patients: number;
    total_qr_codes: number;
    active_qr_codes: number;
    revoked_qr_codes: number;
    expired_qr_codes: number;
  };
  recent_qr_codes: PatientQRCode[];
  recent_access_logs: QRAccessLog[];
}

export default function QRDashboardPage() {
  const [data, setData] = useState<QRDashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .get<QRDashboardPayload>("/qr/dashboard/")
      .then((res) => setData(res.data))
      .finally(() => setLoading(false));
  }, []);

  const kpis = data?.kpis;
  const cards = [
    { label: "Total Registered Patients", value: kpis?.total_patients ?? 0, icon: Users, cls: "text-[#0F2942] bg-sky-50" },
    { label: "Total Generated QR Codes", value: kpis?.total_qr_codes ?? 0, icon: QrCode, cls: "text-[#1D6FA5] bg-sky-50" },
    { label: "Active QR Codes", value: kpis?.active_qr_codes ?? 0, icon: CheckCircle2, cls: "text-emerald-700 bg-emerald-50" },
    { label: "Revoked QR Codes", value: kpis?.revoked_qr_codes ?? 0, icon: ShieldOff, cls: "text-rose-700 bg-rose-50" },
  ];

  return (
    <div className="space-y-6">
      <QRSubNav />

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <div
              key={c.label}
              className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div>
                <p className="text-xs font-medium text-slate-500">{c.label}</p>
                <p className="mt-1.5 text-2xl font-bold text-[#0F2942]">
                  {loading ? "—" : c.value}
                </p>
              </div>
              <div className={`flex h-11 w-11 items-center justify-center rounded-xl ${c.cls}`}>
                <Icon className="h-5 w-5" aria-hidden="true" />
              </div>
            </div>
          );
        })}
      </section>

      <section className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-semibold text-[#0F2942]">Recently Generated QR Codes</h2>
            <Link to="/qr-records/list" className="text-xs font-semibold text-[#1D6FA5] hover:underline">
              View All
            </Link>
          </div>
          <div className="space-y-3">
            {(data?.recent_qr_codes || []).map((qr) => (
              <div
                key={qr.id}
                className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 bg-[#F4F6F8]/60 p-3.5"
              >
                <div className="flex items-center gap-3">
                  <QRCodeImage
                    value={qr.scan_url || qr.qr_identifier}
                    size={56}
                    alt={`QR for ${qr.patient_code}`}
                    encodeUrl={!qr.scan_url}
                  />
                  <div>
                    <div className="font-semibold text-[#0F2942]">
                      {qr.patient_code} — {qr.patient_name}
                    </div>
                    <div className="text-xs text-slate-500">
                      Status:{" "}
                      <span
                        className={`font-semibold ${
                          qr.status === "ACTIVE" ? "text-emerald-700" : "text-rose-700"
                        }`}
                      >
                        {qr.status}
                      </span>{" "}
                      • {qr.patient_registration_date || new Date(qr.created_at).toLocaleDateString()}
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {qr.status === "ACTIVE" && (
                    <Link
                      to={`/qr/scan/${qr.qr_identifier}`}
                      className="rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-xs font-semibold text-[#1D6FA5] hover:bg-sky-100"
                    >
                      Medical Record
                    </Link>
                  )}
                  <Link
                    to={`/qr-records/${qr.id}`}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-[#0F2942] hover:bg-sky-50"
                  >
                    Details
                  </Link>
                  <button
                    type="button"
                    onClick={() => downloadQRCodePng(qr.qr_identifier, qr.patient_code)}
                    className="rounded-lg bg-[#1D6FA5] px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-[#0F2942]"
                  >
                    PNG
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-semibold text-[#0F2942]">Recent QR Access Activity</h2>
            <Link to="/qr-records/history" className="text-xs font-semibold text-[#1D6FA5] hover:underline">
              Full Audit Log
            </Link>
          </div>
          <div className="space-y-2.5">
            {(data?.recent_access_logs || []).length === 0 ? (
              <p className="text-sm text-slate-500">No QR access events recorded yet.</p>
            ) : (
              (data?.recent_access_logs || []).map((log) => (
                <div key={log.id} className="rounded-lg border border-slate-200 p-3 text-xs">
                  <div className="flex items-center justify-between font-semibold text-[#0F2942]">
                    <span>
                      {log.action} — {log.access_status}
                    </span>
                    <span className="text-slate-400">
                      {new Date(log.access_time).toLocaleString()}
                    </span>
                  </div>
                  <p className="mt-1 text-slate-600">{log.details}</p>
                  <p className="mt-0.5 text-slate-400">User: {log.accessed_by_name}</p>
                </div>
              ))
            )}
          </div>
        </div>
      </section>
    </div>
  );
}

