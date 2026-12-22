import React, { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Info } from "lucide-react";
import { useAlarm } from "../context/AlarmContext";
import api from "../services/api";
import StatusBadge from "../components/StatusBadge";
import { CTScan, CTScanner, Doctor, Patient, ScanProtocol } from "../types";

export default function ScanRegistrationPage() {
  const { refreshAlarms } = useAlarm();
  const [patients, setPatients] = useState<Patient[]>([]);
  const [scanners, setScanners] = useState<CTScanner[]>([]);
  const [protocols, setProtocols] = useState<ScanProtocol[]>([]);
  const [doctors, setDoctors] = useState<Doctor[]>([]);

  const todayStr = new Date().toISOString().slice(0, 10);
  const nowTimeStr = new Date().toTimeString().slice(0, 5);

  const [form, setForm] = useState({
    patient: "",
    scanner: "",
    protocol: "",
    scan_date: todayStr,
    scan_time: nowTimeStr,
    scan_type: "",
    body_region: "",
    patient_group: "ADULT" as "ADULT" | "PEDIATRIC",
    ctdivol: "",
    dlp: "",
    scan_length_cm: "",
    number_of_phases: 1,
    referring_doctor: "",
    notes: "",
  });

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [createdScan, setCreatedScan] = useState<CTScan | null>(null);

  useEffect(() => {
    Promise.all([
      api.get("/patients/", { params: { page_size: 200 } }),
      api.get("/scanners/", { params: { page_size: 100 } }),
      api.get("/protocols/", { params: { page_size: 100 } }),
      api.get("/doctors/", { params: { page_size: 100 } }),
    ]).then(([pRes, sRes, prRes, dRes]) => {
      setPatients(pRes.data.results || []);
      setScanners(sRes.data.results || []);
      setProtocols(prRes.data.results || []);
      setDoctors(dRes.data.results || []);
    });
  }, []);

  const handleProtocolChange = (protocolId: string) => {
    const prot = protocols.find((p) => String(p.id) === String(protocolId));
    if (prot) {
      setForm((prev) => ({
        ...prev,
        protocol: protocolId,
        scan_type: prot.scan_type,
        body_region: prot.body_region,
        patient_group: prot.patient_group,
        number_of_phases: prot.default_phases || 1,
      }));
    } else {
      setForm((prev) => ({ ...prev, protocol: protocolId }));
    }
  };

  const selectedPatient = patients.find((p) => String(p.id) === String(form.patient));
  const selectedScanner = scanners.find((s) => String(s.id) === String(form.scanner));

  const calculatedDlpPreview =
    !form.dlp &&
    Number(form.number_of_phases) === 1 &&
    Number(form.ctdivol) > 0 &&
    Number(form.scan_length_cm) > 0
      ? (Number(form.ctdivol) * Number(form.scan_length_cm)).toFixed(2)
      : null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setCreatedScan(null);

    if (Number(form.ctdivol) <= 0) {
      setError("CTDIvol must be greater than 0 mGy and cannot be negative.");
      return;
    }
    if (form.dlp !== "" && Number(form.dlp) <= 0) {
      setError("DLP cannot be negative or zero.");
      return;
    }
    if (form.dlp === "" && (!form.scan_length_cm || Number(form.number_of_phases) !== 1)) {
      setError(
        "Enter the scanner-reported DLP (mGy·cm), or provide Scan Length (cm) for a single-phase acquisition."
      );
      return;
    }

    setSubmitting(true);
    try {
      const payload: Record<string, unknown> = {
        patient: Number(form.patient),
        scanner: Number(form.scanner),
        protocol: form.protocol ? Number(form.protocol) : null,
        scan_date: form.scan_date,
        scan_time: form.scan_time.length === 5 ? `${form.scan_time}:00` : form.scan_time,
        scan_type: form.scan_type.trim(),
        body_region: form.body_region.trim(),
        patient_group: form.patient_group,
        ctdivol: form.ctdivol,
        number_of_phases: Number(form.number_of_phases),
        referring_doctor: form.referring_doctor ? Number(form.referring_doctor) : null,
        notes: form.notes,
      };
      if (form.dlp !== "") payload.dlp = form.dlp;
      else if (form.scan_length_cm !== "") payload.scan_length_cm = form.scan_length_cm;

      const res = await api.post<CTScan>("/scans/", payload);
      setCreatedScan(res.data);
      refreshAlarms();
    } catch (err: any) {
      const details = err.response?.data?.details;
      const msg =
        details && typeof details === "object"
          ? Object.entries(details)
              .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(" ") : v}`)
              .join(" | ")
          : err.response?.data?.message;
      setError(msg || "Failed to register CT scan.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-lg font-bold text-[#0F2942]">Register CT Scan &amp; Dose Acquisition</h2>
        <p className="mt-1 text-sm text-slate-600">
          Scan ID is auto-generated. Recorded CTDIvol (mGy) and DLP (mGy·cm) are automatically
          evaluated against the applicable protocol Diagnostic Reference Level (DRL).
        </p>

        {error && (
          <div role="alert" className="mt-4 rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
            {error}
          </div>
        )}

        {createdScan && (
          <div role="status" className="mt-4 rounded-xl border border-sky-200 bg-[#E8F2FA] p-4 text-sm text-[#0F2942]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-semibold">
                <CheckCircle2 className="h-5 w-5 text-emerald-700" />
                <span>CT Scan {createdScan.scan_id} saved successfully</span>
              </div>
              <StatusBadge value={createdScan.alert_info?.category || "NORMAL"} />
            </div>
            <p className="mt-2 text-xs text-slate-700">
              Recorded: CTDIvol <strong>{createdScan.ctdivol} mGy</strong> ({" "}
              {createdScan.drl_comparison?.ctdivol_status || createdScan.ctdivol_status || "NORMAL"}
              {createdScan.drl_comparison?.ctdivol_percent_of_ref != null
                ? `, ${createdScan.drl_comparison.ctdivol_percent_of_ref}% of ref`
                : ""}
              ) | DLP <strong>{createdScan.dlp} mGy·cm</strong> ({" "}
              {createdScan.drl_comparison?.dlp_status || createdScan.dlp_status || "NORMAL"}
              {createdScan.drl_comparison?.dlp_percent_of_ref != null
                ? `, ${createdScan.drl_comparison.dlp_percent_of_ref}% of ref`
                : ""}
              , {createdScan.dlp_source})
            </p>
            <p className="mt-1 text-[11px] text-slate-600">
              {createdScan.drl_comparison?.trigger_reason} Note: Reference exceedance signals review, not a medical diagnosis.
            </p>
            {createdScan.alert_info?.has_alert && (
              <p className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-rose-800">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>
                  Automated Alert {createdScan.alert_info.alert_id}: {createdScan.alert_info.trigger_reason}
                </span>
              </p>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="s-patient" className="mb-1 block text-sm font-medium text-slate-700">
                Patient *
              </label>
              <select
                id="s-patient"
                required
                value={form.patient}
                onChange={(e) => setForm({ ...form, patient: e.target.value })}
                className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="">Select Patient</option>
                {patients.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.patient_id} — {p.full_name}
                  </option>
                ))}
              </select>
              {selectedPatient && (
                <p className="mt-1 text-xs text-slate-500">
                  Selected: {selectedPatient.patient_id} ({selectedPatient.full_name})
                </p>
              )}
            </div>

            <div>
              <label htmlFor="s-scanner" className="mb-1 block text-sm font-medium text-slate-700">
                CT Scanner *
              </label>
              <select
                id="s-scanner"
                required
                value={form.scanner}
                onChange={(e) => setForm({ ...form, scanner: e.target.value })}
                className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="">Select CT Scanner</option>
                {scanners.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.manufacturer})
                  </option>
                ))}
              </select>
              {selectedScanner && (
                <p className="mt-1 text-xs text-slate-500">Manufacturer: {selectedScanner.manufacturer}</p>
              )}
            </div>

            <div>
              <label htmlFor="s-date" className="mb-1 block text-sm font-medium text-slate-700">
                Scan Date *
              </label>
              <input
                id="s-date"
                type="date"
                required
                value={form.scan_date}
                onChange={(e) => setForm({ ...form, scan_date: e.target.value })}
                className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>

            <div>
              <label htmlFor="s-time" className="mb-1 block text-sm font-medium text-slate-700">
                Scan Time *
              </label>
              <input
                id="s-time"
                type="time"
                required
                value={form.scan_time}
                onChange={(e) => setForm({ ...form, scan_time: e.target.value })}
                className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="s-protocol" className="mb-1 block text-sm font-medium text-slate-700">
                Scan Protocol
              </label>
              <select
                id="s-protocol"
                value={form.protocol}
                onChange={(e) => handleProtocolChange(e.target.value)}
                className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="">Select Approved Protocol (auto-fills examination fields)</option>
                {protocols.map((pr) => (
                  <option key={pr.id} value={pr.id}>
                    {pr.name} — {pr.scan_type} ({pr.patient_group})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="s-type" className="mb-1 block text-sm font-medium text-slate-700">
                Scan Type *
              </label>
              <input
                id="s-type"
                required
                value={form.scan_type}
                onChange={(e) => setForm({ ...form, scan_type: e.target.value })}
                placeholder="e.g. Head CT, Chest CT"
                className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>

            <div>
              <label htmlFor="s-region" className="mb-1 block text-sm font-medium text-slate-700">
                Body Region *
              </label>
              <input
                id="s-region"
                required
                value={form.body_region}
                onChange={(e) => setForm({ ...form, body_region: e.target.value })}
                placeholder="e.g. Head, Chest, Abdomen/Pelvis"
                className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>

            <div>
              <label htmlFor="s-group" className="mb-1 block text-sm font-medium text-slate-700">
                Patient Group
              </label>
              <select
                id="s-group"
                value={form.patient_group}
                onChange={(e) => setForm({ ...form, patient_group: e.target.value as "ADULT" | "PEDIATRIC" })}
                className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="ADULT">Adult</option>
                <option value="PEDIATRIC">Pediatric</option>
              </select>
            </div>

            <div>
              <label htmlFor="s-phases" className="mb-1 block text-sm font-medium text-slate-700">
                Number of Scan Phases *
              </label>
              <input
                id="s-phases"
                type="number"
                min={1}
                required
                value={form.number_of_phases}
                onChange={(e) => setForm({ ...form, number_of_phases: Number(e.target.value) })}
                className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>

            <div>
              <label htmlFor="s-ctdi" className="mb-1 block text-sm font-medium text-slate-700">
                CTDIvol (mGy) *
              </label>
              <input
                id="s-ctdi"
                type="number"
                step="0.01"
                min="0.01"
                required
                value={form.ctdivol}
                onChange={(e) => setForm({ ...form, ctdivol: e.target.value })}
                placeholder="e.g. 65.00"
                className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>

            <div>
              <label htmlFor="s-dlp" className="mb-1 block text-sm font-medium text-slate-700">
                Scanner-Reported DLP (mGy·cm)
              </label>
              <input
                id="s-dlp"
                type="number"
                step="0.01"
                min="0.01"
                value={form.dlp}
                onChange={(e) => setForm({ ...form, dlp: e.target.value })}
                placeholder="e.g. 1050.00 (or leave blank to calculate)"
                className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>

            <div>
              <label htmlFor="s-length" className="mb-1 block text-sm font-medium text-slate-700">
                Scan Length (cm) — optional if DLP reported
              </label>
              <input
                id="s-length"
                type="number"
                step="0.01"
                min="0.01"
                value={form.scan_length_cm}
                onChange={(e) => setForm({ ...form, scan_length_cm: e.target.value })}
                placeholder="Used for DLP = CTDIvol × Length"
                className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
              {calculatedDlpPreview && (
                <p className="mt-1 flex items-center gap-1 text-xs font-medium text-[#1D6FA5]">
                  <Info className="h-3.5 w-3.5" />
                  <span>Calculated DLP preview: {calculatedDlpPreview} mGy·cm</span>
                </p>
              )}
            </div>

            <div>
              <label htmlFor="s-doc" className="mb-1 block text-sm font-medium text-slate-700">
                Referring Doctor
              </label>
              <select
                id="s-doc"
                value={form.referring_doctor}
                onChange={(e) => setForm({ ...form, referring_doctor: e.target.value })}
                className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="">Use Patient Default Doctor</option>
                {doctors.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.full_name}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="s-notes" className="mb-1 block text-sm font-medium text-slate-700">
                Additional Notes
              </label>
              <textarea
                id="s-notes"
                rows={3}
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                placeholder="Clinical indication, contrast phase notes, or positioning details..."
                className="w-full rounded-lg border border-slate-300 p-3 text-sm"
              />
            </div>
          </div>

          <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[46px] rounded-lg bg-[#1D6FA5] px-6 text-sm font-semibold text-white shadow-sm hover:bg-[#0F2942] disabled:opacity-60"
            >
              {submitting ? "Evaluating & Saving..." : "Save CT Scan Record"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

