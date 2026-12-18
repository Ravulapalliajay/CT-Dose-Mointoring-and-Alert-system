import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Download, Printer, QrCode } from "lucide-react";
import api from "../services/api";
import QRSubNav from "../components/QRSubNav";
import QRCodeImage, { downloadQRCodePng } from "../components/QRCodeImage";
import { Patient, PatientQRCode } from "../types";

export default function QRGeneratePage() {
  const [patients, setPatients] = useState<Patient[]>([]);
  const [selectedPatient, setSelectedPatient] = useState("");
  const [expiresDays, setExpiresDays] = useState("");
  const [generated, setGenerated] = useState<PatientQRCode | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    api.get("/patients/", { params: { page_size: 200 } }).then((res) => {
      const list: Patient[] = res.data.results || [];
      setPatients(list);
      if (list[0]) setSelectedPatient(String(list[0].id));
    });
  }, []);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPatient) return;
    setError("");
    setLoading(true);
    try {
      const payload: Record<string, unknown> = { patient: Number(selectedPatient) };
      if (expiresDays) payload.expires_in_days = Number(expiresDays);
      const res = await api.post<PatientQRCode>("/qr/generate/", payload);
      setGenerated(res.data);
    } catch (err: any) {
      setError(err.response?.data?.detail || "Unable to generate QR code.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <QRSubNav />

      <div className="mx-auto max-w-2xl rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-lg font-bold text-[#0F2942]">Generate Patient QR Access Code</h2>
        <p className="mt-1 text-sm text-slate-600">
          QR codes encode only a cryptographically random access token—never patient name, DOB, or CT dose metrics.
        </p>

        {error && (
          <div role="alert" className="mt-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
            {error}
          </div>
        )}

        <form onSubmit={handleGenerate} className="mt-5 space-y-4">
          <div>
            <label htmlFor="qr-pat" className="mb-1 block text-sm font-medium text-slate-700">
              Select Patient *
            </label>
            <select
              id="qr-pat"
              required
              value={selectedPatient}
              onChange={(e) => setSelectedPatient(e.target.value)}
              className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
            >
              {patients.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.patient_id} — {p.full_name} ({p.hospital_registration_number})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="qr-exp" className="mb-1 block text-sm font-medium text-slate-700">
              Optional Expiration (Days, leave blank for non-expiring)
            </label>
            <input
              id="qr-exp"
              type="number"
              min={1}
              max={3650}
              value={expiresDays}
              onChange={(e) => setExpiresDays(e.target.value)}
              placeholder="e.g. 365"
              className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="inline-flex min-h-[46px] items-center gap-2 rounded-lg bg-[#1D6FA5] px-5 text-sm font-semibold text-white hover:bg-[#0F2942] disabled:opacity-60"
          >
            <QrCode className="h-4 w-4" />
            <span>{loading ? "Generating..." : "Generate / Retrieve Active QR"}</span>
          </button>
        </form>

        {generated && (
          <div className="mt-6 flex flex-col items-center gap-4 rounded-xl border border-sky-200 bg-[#E8F2FA] p-5 sm:flex-row">
            <QRCodeImage value={generated.qr_identifier} size={160} alt={`QR for ${generated.patient_code}`} />
            <div className="flex-1 space-y-2 text-sm">
              <div className="text-base font-bold text-[#0F2942]">
                {generated.patient_code} — {generated.patient_name}
              </div>
              <div className="text-xs text-slate-700">
                Status: <strong>{generated.status}</strong> | Created:{" "}
                {new Date(generated.created_at).toLocaleString()}
              </div>
              <div className="flex flex-wrap gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => downloadQRCodePng(generated.qr_identifier, generated.patient_code)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#1D6FA5] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#0F2942]"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download PNG</span>
                </button>
                <Link
                  to={`/qr-records/${generated.id}/print`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-[#0F2942] hover:bg-slate-50"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>Print QR Card</span>
                </Link>
                <Link
                  to={`/qr-records/${generated.id}`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-[#1D6FA5] hover:bg-slate-50"
                >
                  <span>Open Details</span>
                </Link>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

