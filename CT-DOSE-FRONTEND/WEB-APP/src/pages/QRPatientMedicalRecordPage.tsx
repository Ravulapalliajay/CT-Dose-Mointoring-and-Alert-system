import React, { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, ShieldAlert } from "lucide-react";
import api from "../services/api";
import QRPatientMedicalView from "../components/QRPatientMedicalView";
import { QRVerifyResponse } from "../types";

export default function QRPatientMedicalRecordPage() {
  const { token } = useParams<{ token: string }>();
  const [data, setData] = useState<QRVerifyResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    if (!token) {
      setError("No QR token provided.");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    api
      .get<QRVerifyResponse>(`/qr/scan/${encodeURIComponent(token)}/`)
      .then((res) => {
        if (active) setData(res.data);
      })
      .catch((err: any) => {
        if (!active) return;
        if (!err?.response) {
          setError("Network error while verifying patient QR code.");
        } else {
          setError(
            err.response?.data?.detail ||
              err.response?.data?.message ||
              "Invalid, expired, inactive, or unauthorized QR code."
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  if (loading) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm font-medium text-[#0F2942] shadow-sm">
        Verifying patient QR credential and retrieving medical &amp; CT dose records...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="space-y-4">
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-900"
        >
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-rose-700" aria-hidden="true" />
          <div>
            <div className="font-bold">QR Patient Record Access Blocked</div>
            <p className="mt-1">{error || "Unable to load patient record."}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            to="/"
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 text-xs font-semibold text-[#0F2942] hover:bg-slate-100"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to Dashboard</span>
          </Link>
          <Link
            to="/qr-records/verify"
            className="inline-flex min-h-[40px] items-center rounded-lg bg-[#1D6FA5] px-4 text-xs font-semibold text-white hover:bg-[#0F2942]"
          >
            Open QR Scanner
          </Link>
        </div>
      </div>
    );
  }

  return <QRPatientMedicalView result={data} />;
}
