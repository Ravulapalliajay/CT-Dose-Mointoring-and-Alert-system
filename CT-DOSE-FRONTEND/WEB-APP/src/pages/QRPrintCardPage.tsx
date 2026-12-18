import React, { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Download, Printer } from "lucide-react";
import api from "../services/api";
import QRCodeImage, { downloadQRCodePng } from "../components/QRCodeImage";
import HospitalLogo from "../components/HospitalLogo";
import { PatientQRCode } from "../types";

export default function QRPrintCardPage() {
  const { qrId } = useParams();
  const [qr, setQr] = useState<PatientQRCode | null>(null);

  useEffect(() => {
    api.get(`/qr/codes/${qrId}/`).then((res) => setQr(res.data.qr));
  }, [qrId]);

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <Link
          to={qr ? `/qr-records/${qr.id}` : "/qr-records/list"}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#0F2942] hover:underline"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to QR Details</span>
        </Link>
        {qr && (
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => downloadQRCodePng(qr.qr_identifier, qr.patient_code)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-[#0F2942]"
            >
              <Download className="h-4 w-4" />
              <span>Download PNG</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1D6FA5] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0F2942]"
            >
              <Printer className="h-4 w-4" />
              <span>Print Patient QR Card</span>
            </button>
          </div>
        )}
      </div>

      {qr && (
        <div className="mx-auto max-w-md rounded-2xl border-2 border-[#0F2942] bg-white p-8 text-center shadow-sm">
          <div className="flex justify-center rounded-xl bg-[#0F2942] p-3">
            <HospitalLogo size={36} />
          </div>
          <h2 className="mt-4 text-lg font-bold text-[#0F2942]">
            {qr.hospital_name || "City General Medical Center"}
          </h2>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#1D6FA5]">
            CT Radiation Dose Record Access Card
          </p>

          <div className="my-6 flex justify-center">
            <QRCodeImage value={qr.qr_identifier} size={220} alt={`Printable QR for ${qr.patient_code}`} />
          </div>

          <div className="rounded-xl bg-[#F4F6F8] p-4">
            <div className="text-xs uppercase tracking-wider text-slate-500">Patient ID</div>
            <div className="mt-1 text-2xl font-bold tracking-wide text-[#0F2942]">
              {qr.patient_code}
            </div>
          </div>

          <div className="mt-5 rounded-xl border border-sky-200 bg-[#E8F2FA] p-3.5 text-left text-xs leading-relaxed text-[#0F2942]">
            <strong>Secure Scanning Instructions:</strong>
            <ul className="mt-1 list-disc space-y-1 pl-4">
              <li>Open <em>Scan Patient QR</em> in the authorized hospital mobile or web portal.</li>
              <li>Sign in with your hospital staff credentials before scanning.</li>
              <li>This card contains only an encrypted access identifier—no personal medical data is stored in the QR code.</li>
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}

