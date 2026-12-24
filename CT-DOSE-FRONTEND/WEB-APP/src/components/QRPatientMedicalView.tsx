import React from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  ArrowLeft,
  Download,
  FileHeart,
  Printer,
  QrCode,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { downloadPdfReport } from "../services/api";
import QRCodeImage, { downloadQRCodePng } from "./QRCodeImage";
import StatusBadge from "./StatusBadge";
import { QRVerifyResponse } from "../types";

export default function QRPatientMedicalView({
  result,
  onScanAnother,
}: {
  result: QRVerifyResponse;
  onScanAnother?: () => void;
}) {
  const { patient, medical_info, scans, dose_records, dose_monitoring, additional } = result;
  const doseRows =
    dose_records && dose_records.length > 0
      ? dose_records
      : scans.map((s) => ({
          scan_id: s.scan_id,
          scan_date: s.scan_date,
          scan_time: s.scan_time,
          scan_type: s.scan_type,
          body_region: s.body_region,
          scanner_model: s.scanner_model || s.scanner_name || "CT Scanner",
          ctdivol: Number(s.ctdivol),
          dlp: Number(s.dlp),
          dose_status: s.dose_classification || s.alert_info?.category || "NORMAL",
          ctdivol_status: s.ctdivol_status || "NORMAL",
          dlp_status: s.dlp_status || "NORMAL",
          ctdivol_reference: s.drl_comparison?.ctdivol_warning ?? null,
          dlp_reference: s.drl_comparison?.dlp_warning ?? null,
        }));

  const chartData =
    dose_monitoring.historical_series && dose_monitoring.historical_series.length > 0
      ? dose_monitoring.historical_series
      : [...doseRows].reverse();

  const overallStatus = dose_monitoring.dose_status || doseRows[0]?.dose_status || "NORMAL";

  return (
    <div className="space-y-6">
      {/* Top Action Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center gap-3">
          <Link
            to="/"
            className="no-print inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-[#0F2942] hover:bg-slate-100"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to Dashboard</span>
          </Link>
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase text-[#1D6FA5]">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              <span>Authorized Complete Patient Medical &amp; Dose Record</span>
            </div>
            <h2 className="mt-0.5 text-xl font-bold text-[#0F2942]">
              {patient.patient_id} &mdash; {patient.full_name}
            </h2>
          </div>
        </div>

        <div className="no-print flex flex-wrap items-center gap-2">
          {onScanAnother && (
            <button
              type="button"
              onClick={onScanAnother}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-[#0F2942] hover:bg-slate-100"
            >
              <QrCode className="h-4 w-4" aria-hidden="true" />
              <span>Scan Another QR</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 text-xs font-semibold text-[#0F2942] hover:bg-slate-100"
          >
            <Printer className="h-4 w-4" aria-hidden="true" />
            <span>Print Record</span>
          </button>
          {additional.report_available && (
            <button
              type="button"
              onClick={() =>
                downloadPdfReport(
                  additional.patient_report_endpoint,
                  `patient_dose_report_${patient.patient_id}.pdf`
                )
              }
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#1D6FA5] px-4 text-xs font-semibold text-white hover:bg-[#0F2942]"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>Download Dose PDF</span>
            </button>
          )}
        </div>
      </div>

      {/* Section A (Personal) + Section B (Medical) + QR Card */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* A. Personal Information */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-3 flex items-center gap-2 border-b border-slate-100 pb-2">
            <UserCheck className="h-4 w-4 text-[#1D6FA5]" aria-hidden="true" />
            <h3 className="text-sm font-bold uppercase tracking-wide text-[#0F2942]">
              A. Personal Information
            </h3>
          </div>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs">
            <div>
              <dt className="text-slate-500">Patient ID</dt>
              <dd className="font-bold text-[#0F2942]">{patient.patient_id}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Patient Name</dt>
              <dd className="font-semibold text-slate-900">{patient.full_name}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Age / Date of Birth</dt>
              <dd className="font-medium text-slate-800">
                {patient.age !== null && patient.age !== undefined ? `${patient.age} yrs` : "N/A"}{" "}
                {patient.date_of_birth ? `(${patient.date_of_birth})` : ""}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Gender</dt>
              <dd className="font-medium text-slate-800">{patient.gender || patient.sex || "Not Specified"}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Contact Number</dt>
              <dd className="font-medium text-slate-800">{patient.contact_phone || "Not recorded"}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Email Address</dt>
              <dd className="truncate font-medium text-slate-800">{patient.contact_email || "Not recorded"}</dd>
            </div>
            <div className="col-span-2">
              <dt className="text-slate-500">Address</dt>
              <dd className="font-medium text-slate-800">{patient.address || "Not recorded"}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Hospital Name</dt>
              <dd className="font-medium text-slate-800">{patient.hospital_name || "City General Medical Center"}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Registration Date</dt>
              <dd className="font-medium text-slate-800">{patient.registration_date}</dd>
            </div>
          </dl>
        </section>

        {/* B. Medical Information */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-3 flex items-center gap-2 border-b border-slate-100 pb-2">
            <FileHeart className="h-4 w-4 text-[#1D6FA5]" aria-hidden="true" />
            <h3 className="text-sm font-bold uppercase tracking-wide text-[#0F2942]">
              B. Medical Information
            </h3>
          </div>
          <dl className="space-y-2.5 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <dt className="text-slate-500">Medical Record Number</dt>
                <dd className="font-bold text-[#0F2942]">
                  {medical_info?.medical_record_number || patient.hospital_registration_number}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Department</dt>
                <dd className="font-medium text-slate-800">
                  {medical_info?.department_name || patient.department_name || "General Radiology"}
                </dd>
              </div>
            </div>
            <div>
              <dt className="text-slate-500">Referring Doctor Name</dt>
              <dd className="font-medium text-slate-800">
                {medical_info?.referring_doctor_name || patient.referring_doctor_name || "Unassigned"}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Clinical Indication</dt>
              <dd className="rounded-lg bg-[#F4F6F8] p-2 font-medium text-slate-800">
                {medical_info?.clinical_indication || "Diagnostic CT imaging evaluation"}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Previous Medical History</dt>
              <dd className="rounded-lg bg-[#F4F6F8] p-2 font-medium text-slate-800">
                {medical_info?.previous_medical_history || "None recorded"}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Allergies</dt>
              <dd className="rounded-lg border border-amber-200 bg-amber-50/70 p-2 font-semibold text-amber-950">
                {medical_info?.allergies || "No known allergies recorded"}
              </dd>
            </div>
          </dl>
        </section>

        {/* Patient QR Credential Summary */}
        <section className="flex flex-col items-center justify-between rounded-xl border border-slate-200 bg-white p-5 text-center shadow-sm">
          <div className="w-full">
            <div className="mb-2 flex items-center justify-between border-b border-slate-100 pb-2 text-left">
              <span className="text-xs font-bold uppercase tracking-wide text-[#0F2942]">
                Patient QR Pass
              </span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                  result.qr_status === "ACTIVE"
                    ? "bg-emerald-50 text-emerald-700"
                    : "bg-rose-50 text-rose-700"
                }`}
              >
                {result.qr_status}
              </span>
            </div>
          </div>
          {result.qr_identifier && (
            <QRCodeImage
              value={result.scan_url || result.qr_identifier}
              size={148}
              alt={`Patient QR for ${patient.patient_id}`}
              encodeUrl={!result.scan_url}
            />
          )}
          <div className="mt-3 space-y-1 text-xs text-slate-600">
            <div className="font-semibold text-[#0F2942]">
              {patient.patient_id} &bull; {patient.full_name}
            </div>
            <div>
              Clinical Review: <span className="font-semibold">{additional.clinical_review_status}</span>
            </div>
          </div>
          {result.qr_identifier && (
            <div className="no-print mt-3 flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={() => downloadQRCodePng(result.qr_identifier!, patient.patient_id)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1D6FA5] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#0F2942]"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Download QR PNG</span>
              </button>
              <Link
                to={`/qr-records/${result.qr_id}`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-[#0F2942] hover:bg-slate-50"
              >
                Manage QR
              </Link>
            </div>
          )}
        </section>
      </div>

      {/* Section 3: Dose Monitoring Dashboard inside Patient Details */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-[#1D6FA5]" aria-hidden="true" />
            <h3 className="text-base font-bold text-[#0F2942]">
              Radiation Dose Monitoring Summary
            </h3>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="text-slate-500">Current Dose Status:</span>
            <StatusBadge value={overallStatus} />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-7">
          <div className="rounded-xl bg-[#F4F6F8] p-3.5">
            <div className="text-[11px] font-medium text-slate-500">Total CT Scans</div>
            <div className="mt-1 text-xl font-bold text-[#0F2942]">
              {dose_monitoring.total_scans}
            </div>
          </div>
          <div className="rounded-xl bg-[#F4F6F8] p-3.5">
            <div className="text-[11px] font-medium text-slate-500">Latest CTDIvol</div>
            <div className="mt-1 text-lg font-bold text-[#0F2942]">
              {dose_monitoring.latest_ctdivol ?? doseRows[0]?.ctdivol ?? 0} mGy
            </div>
          </div>
          <div className="rounded-xl bg-[#F4F6F8] p-3.5">
            <div className="text-[11px] font-medium text-slate-500">Latest DLP</div>
            <div className="mt-1 text-lg font-bold text-[#1D6FA5]">
              {dose_monitoring.latest_dlp ?? doseRows[0]?.dlp ?? 0} mGy·cm
            </div>
          </div>
          <div className="rounded-xl bg-[#F4F6F8] p-3.5">
            <div className="text-[11px] font-medium text-slate-500">Average CTDIvol</div>
            <div className="mt-1 text-lg font-bold text-[#0F2942]">
              {dose_monitoring.average_ctdivol} mGy
            </div>
          </div>
          <div className="rounded-xl bg-[#F4F6F8] p-3.5">
            <div className="text-[11px] font-medium text-slate-500">Average DLP</div>
            <div className="mt-1 text-lg font-bold text-[#1D6FA5]">
              {dose_monitoring.average_dlp} mGy·cm
            </div>
          </div>
          <div className="rounded-xl bg-[#F4F6F8] p-3.5">
            <div className="text-[11px] font-medium text-slate-500">Highest Recorded Dose</div>
            <div className="mt-1 text-sm font-bold text-rose-700">
              {dose_monitoring.highest_ctdivol ?? 0} mGy / {dose_monitoring.highest_dlp ?? 0} mGy·cm
            </div>
          </div>
          <div className="rounded-xl bg-[#F4F6F8] p-3.5">
            <div className="text-[11px] font-medium text-slate-500">Active Alerts</div>
            <div className="mt-1 text-xl font-bold text-rose-700">
              {dose_monitoring.active_alerts_count}
            </div>
          </div>
        </div>

        <p className="mt-3 text-xs text-slate-500">
          Protocol- &amp; body-region-specific Diagnostic Reference Levels (DRLs):{" "}
          <span className="font-semibold text-emerald-700">GREEN = Normal</span> &bull;{" "}
          <span className="font-semibold text-amber-700">YELLOW = Warning</span> &bull;{" "}
          <span className="font-semibold text-rose-700">RED = Critical</span>. Exceeding a DRL signals a review check and does not constitute a diagnosis or proof of harm.
        </p>

        {chartData.length > 0 && (
          <div className="mt-4 h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="scan_id" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="ctdivol" name="CTDIvol (mGy)" fill="#0F2942" radius={[4, 4, 0, 0]} />
                <Bar dataKey="dlp" name="DLP (mGy·cm)" fill="#1D6FA5" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>

      {/* Section C: CT Scan Information */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h3 className="mb-3 text-sm font-bold uppercase tracking-wide text-[#0F2942]">
          C. CT Scan Information ({scans.length} Recorded)
        </h3>
        {scans.length === 0 ? (
          <p className="text-sm text-slate-500">No CT scan records logged for this patient yet.</p>
        ) : (
          <div className="table-wrapper" tabIndex={0} role="region" aria-label="CT Scan Information">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#0F2942] uppercase text-white">
                <tr>
                  <th className="px-3 py-2.5">CT Scan ID</th>
                  <th className="px-3 py-2.5">Scan Date &amp; Time</th>
                  <th className="px-3 py-2.5">Scan Type</th>
                  <th className="px-3 py-2.5">Body Part Scanned</th>
                  <th className="px-3 py-2.5">Scanner Model</th>
                  <th className="px-3 py-2.5">Hospital / Scan Centre</th>
                  <th className="px-3 py-2.5">Radiologist Name</th>
                  <th className="px-3 py-2.5">Scan Description</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {scans.map((s) => (
                  <tr key={s.id} className="hover:bg-slate-50">
                    <td className="px-3 py-2.5 font-semibold text-[#0F2942]">{s.scan_id}</td>
                    <td className="px-3 py-2.5">
                      {s.scan_date} {s.scan_time}
                    </td>
                    <td className="px-3 py-2.5 font-medium">{s.scan_type}</td>
                    <td className="px-3 py-2.5">{s.body_region}</td>
                    <td className="px-3 py-2.5">{s.scanner_model || s.scanner_name}</td>
                    <td className="px-3 py-2.5">
                      {s.hospital_name || patient.hospital_name || "City General Medical Center"}
                    </td>
                    <td className="px-3 py-2.5">
                      {s.radiologist_display || s.radiologist_name || s.referring_doctor_name || "Duty Radiologist"}
                    </td>
                    <td className="max-w-xs px-3 py-2.5 text-slate-600">
                      {s.scan_description || s.notes || s.protocol_display || "Diagnostic scan"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Section D: CT Radiation Dose Information Table */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h3 className="mb-3 text-sm font-bold uppercase tracking-wide text-[#0F2942]">
          D. CT Radiation Dose Information
        </h3>
        {doseRows.length === 0 ? (
          <p className="text-sm text-slate-500">No radiation dose entries available.</p>
        ) : (
          <div className="table-wrapper" tabIndex={0} role="region" aria-label="CT Radiation Dose Table">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#0F2942] uppercase text-white">
                <tr>
                  <th className="px-3 py-2.5">CT Scan ID</th>
                  <th className="px-3 py-2.5">CTDIvol (mGy)</th>
                  <th className="px-3 py-2.5">DLP (mGy&middot;cm)</th>
                  <th className="px-3 py-2.5">Scan Type</th>
                  <th className="px-3 py-2.5">Scanner Model</th>
                  <th className="px-3 py-2.5">Scan Date &amp; Time</th>
                  <th className="px-3 py-2.5">Dose Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {doseRows.map((d) => (
                  <tr key={d.scan_id} className="hover:bg-slate-50">
                    <td className="px-3 py-2.5 font-semibold text-[#0F2942]">{d.scan_id}</td>
                    <td className="px-3 py-2.5 font-semibold">
                      {d.ctdivol} mGy
                      {d.ctdivol_reference ? (
                        <span className="ml-1 text-[11px] font-normal text-slate-400">
                          (Ref {d.ctdivol_reference})
                        </span>
                      ) : null}
                    </td>
                    <td className="px-3 py-2.5 font-semibold text-[#1D6FA5]">
                      {d.dlp} mGy&middot;cm
                      {d.dlp_reference ? (
                        <span className="ml-1 text-[11px] font-normal text-slate-400">
                          (Ref {d.dlp_reference})
                        </span>
                      ) : null}
                    </td>
                    <td className="px-3 py-2.5">{d.scan_type}</td>
                    <td className="px-3 py-2.5">{d.scanner_model}</td>
                    <td className="px-3 py-2.5">
                      {d.scan_date} {d.scan_time}
                    </td>
                    <td className="px-3 py-2.5">
                      <StatusBadge value={d.dose_status || "NORMAL"} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
