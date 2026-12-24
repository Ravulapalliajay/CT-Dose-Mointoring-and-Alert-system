import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Download, Edit3, Eye, Plus, Printer, RefreshCw, Search, ShieldOff } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import api, { downloadPdfReport } from "../services/api";
import ModalDialog from "../components/ModalDialog";
import StatusBadge from "../components/StatusBadge";
import QRCodeImage, { downloadQRCodePng } from "../components/QRCodeImage";
import { Department, Doctor, Patient, PatientQRCode } from "../types";

const EMPTY_FORM = {
  full_name: "",
  date_of_birth: "",
  sex: "U",
  contact_phone: "",
  contact_email: "",
  address: "",
  hospital_registration_number: "",
  clinical_indication: "",
  previous_medical_history: "",
  allergies: "",
  department: "",
  referring_doctor: "",
};

interface PatientDoseProfile {
  patient: {
    id: number;
    patient_id: string;
    full_name: string;
    hospital_registration_number: string;
  };
  summary: {
    total_scans: number;
    cumulative_ctdivol: number;
    cumulative_dlp: number;
  };
  scans: Array<{
    id: number;
    scan_id: string;
    scan_date: string;
    scan_time?: string;
    scan_type: string;
    scanner_name?: string;
    scanner_model?: string;
    ctdivol: number;
    ctdivol_status?: string;
    dlp: number;
    dlp_status?: string;
    status: string;
    dose_classification?: string;
    alert?: {
      alert_id: string;
      category: string;
      status: string;
      status_label?: string;
      reviewed_by_name?: string | null;
      trigger_reason?: string;
    } | null;
    reviews?: Array<{
      id: number;
      reviewer_name: string;
      review_status: string;
      comments: string;
      reviewed_at: string;
    }>;
  }>;
  alert_history?: Array<{
    id: number;
    alert_id: string;
    scan_id: string;
    scan_type: string;
    scan_date: string;
    category: string;
    status: string;
    status_label?: string;
    reviewed_by_name?: string | null;
    trigger_reason: string;
    reviews?: Array<{
      id: number;
      reviewer_name: string;
      comments: string;
      reviewed_at: string;
    }>;
  }>;
}

export default function PatientsPage() {
  const { user } = useAuth();
  const canEdit = Boolean(user && ["ADMIN", "TECHNICIAN"].includes(user.role));

  const [patients, setPatients] = useState<Patient[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [search, setSearch] = useState("");
  const [deptFilter, setDeptFilter] = useState("");
  const [loading, setLoading] = useState(true);

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState("");

  const [profileOpen, setProfileOpen] = useState(false);
  const [selectedProfile, setSelectedProfile] = useState<PatientDoseProfile | null>(null);
  const [profileQr, setProfileQr] = useState<PatientQRCode | null>(null);

  const fetchPatients = useCallback(async () => {
    setLoading(true);
    try {
      const params: Record<string, string | number> = { page_size: 100 };
      if (search.trim()) params.search = search.trim();
      if (deptFilter) params.department = deptFilter;
      const [patRes, deptRes, docRes] = await Promise.all([
        api.get("/patients/", { params }),
        api.get("/departments/", { params: { page_size: 100 } }),
        api.get("/doctors/", { params: { page_size: 100 } }),
      ]);
      setPatients(patRes.data.results || []);
      setDepartments(deptRes.data.results || []);
      setDoctors(docRes.data.results || []);
    } finally {
      setLoading(false);
    }
  }, [search, deptFilter]);

  useEffect(() => {
    fetchPatients();
  }, [fetchPatients]);

  const openCreate = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setFormError("");
    setFormOpen(true);
  };

  const openEdit = (p: Patient) => {
    setEditingId(p.id);
    setForm({
      full_name: p.full_name || "",
      date_of_birth: p.date_of_birth || "",
      sex: p.sex || "U",
      contact_phone: p.contact_phone || "",
      contact_email: p.contact_email || "",
      address: p.address || "",
      hospital_registration_number: p.hospital_registration_number || "",
      clinical_indication: p.clinical_indication || "",
      previous_medical_history: p.previous_medical_history || "",
      allergies: p.allergies || "",
      department: p.department ? String(p.department) : "",
      referring_doctor: p.referring_doctor ? String(p.referring_doctor) : "",
    });
    setFormError("");
    setFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");
    const payload = {
      ...form,
      date_of_birth: form.date_of_birth || null,
      department: form.department ? Number(form.department) : null,
      referring_doctor: form.referring_doctor ? Number(form.referring_doctor) : null,
    };
    try {
      if (editingId) {
        await api.patch(`/patients/${editingId}/`, payload);
      } else {
        await api.post("/patients/", payload);
      }
      setFormOpen(false);
      fetchPatients();
    } catch (err: any) {
      setFormError(
        err.response?.data?.message ||
          JSON.stringify(err.response?.data?.details || "Failed to save patient.")
      );
    }
  };

  const loadProfileQr = async (patientId: number) => {
    try {
      const qrRes = await api.get<PatientQRCode>(`/qr/patient/${patientId}/`);
      setProfileQr(qrRes.data);
    } catch {
      setProfileQr(null);
    }
  };

  const openProfile = async (patient: Patient) => {
    const [doseRes] = await Promise.all([
      api.get<PatientDoseProfile>(`/dose/patient/${patient.id}/`),
      loadProfileQr(patient.id),
    ]);
    setSelectedProfile(doseRes.data);
    setProfileOpen(true);
  };

  const handleRegenerateProfileQr = async () => {
    if (!profileQr || !selectedProfile) return;
    const res = await api.post<PatientQRCode>(`/qr/regenerate/${profileQr.id}/`, {});
    setProfileQr(res.data);
  };

  const handleRevokeProfileQr = async () => {
    if (!profileQr || !selectedProfile) return;
    const res = await api.post<PatientQRCode>(`/qr/revoke/${profileQr.id}/`, {});
    setProfileQr(res.data);
  };

  const handleGenerateProfileQr = async () => {
    if (!selectedProfile) return;
    const res = await api.post<PatientQRCode>("/qr/generate/", {
      patient: selectedProfile.patient.id,
    });
    setProfileQr(res.data);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <search className="flex flex-1 flex-wrap items-center gap-3">
          <div className="relative min-w-[240px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by Patient ID, name, or MRN..."
              aria-label="Search patients"
              className="min-h-[42px] w-full rounded-lg border border-slate-300 pl-9 pr-3 text-sm"
            />
          </div>
          <select
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            aria-label="Filter by department"
            className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-3 text-sm"
          >
            <option value="">All Departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </search>

        {canEdit && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-[#1D6FA5] px-4 text-sm font-semibold text-white hover:bg-[#0F2942]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Add Patient</span>
          </button>
        )}
      </div>

      <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="table-wrapper" tabIndex={0} role="region" aria-label="Registered patients">
          <table className="w-full text-left text-sm">
            <thead className="bg-[#0F2942] text-xs uppercase text-white">
              <tr>
                <th className="px-4 py-3">QR Pass</th>
                <th className="px-4 py-3">Patient ID &amp; Name</th>
                <th className="px-4 py-3">Age / Sex</th>
                <th className="px-4 py-3">Hospital Reg. No.</th>
                <th className="px-4 py-3">Department / Doctor</th>
                <th className="px-4 py-3">Scans</th>
                <th className="px-4 py-3">Cumulative Dose</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="p-6 text-center text-slate-500">
                    Loading patients...
                  </td>
                </tr>
              ) : patients.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-6 text-center text-slate-500">
                    No matching patients found.
                  </td>
                </tr>
              ) : (
                patients.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      {p.active_qr ? (
                        <div className="flex items-center gap-2">
                          <QRCodeImage
                            value={p.active_qr.scan_url || p.active_qr.qr_identifier}
                            size={44}
                            alt={`QR ${p.patient_id}`}
                            encodeUrl={!p.active_qr.scan_url}
                          />
                          <button
                            type="button"
                            onClick={() =>
                              downloadQRCodePng(p.active_qr!.qr_identifier, p.patient_id)
                            }
                            title="Download QR PNG"
                            className="rounded border border-slate-200 px-1.5 py-1 text-[11px] font-semibold text-[#1D6FA5] hover:bg-sky-50"
                          >
                            PNG
                          </button>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-[#0F2942]">{p.patient_id}</div>
                      <div className="font-medium text-slate-900">{p.full_name}</div>
                    </td>
                    <td className="px-4 py-3">{p.age ?? "N/A"} yrs / {p.sex}</td>
                    <td className="px-4 py-3 text-slate-600">{p.hospital_registration_number}</td>
                    <td className="px-4 py-3">
                      <div>{p.department_name || "—"}</div>
                      <div className="text-xs text-slate-500">{p.referring_doctor_name || "Unassigned"}</div>
                    </td>
                    <td className="px-4 py-3 font-semibold">{p.total_scans}</td>
                    <td className="px-4 py-3">
                      <div className="text-xs">CTDIvol: {p.cumulative_ctdivol} mGy</div>
                      <div className="text-xs font-medium text-[#1D6FA5]">
                        DLP: {p.cumulative_dlp} mGy·cm
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openProfile(p)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-[#0F2942] hover:bg-sky-50"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          <span>Profile</span>
                        </button>
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => openEdit(p)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            <span>Edit</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            downloadPdfReport(
                              `/reports/patient/${p.id}/`,
                              `patient_dose_report_${p.patient_id}.pdf`
                            )
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-[#1D6FA5] hover:bg-sky-50"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>PDF</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <ModalDialog
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingId ? "Edit Patient Details" : "Register New Patient"}
      >
        <form onSubmit={handleSave} className="space-y-4">
          {formError && (
            <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
              {formError}
            </div>
          )}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="p-name" className="mb-1 block text-sm font-medium text-slate-700">
                Patient Full Name *
              </label>
              <input
                id="p-name"
                required
                value={form.full_name}
                onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
            <div>
              <label htmlFor="p-dob" className="mb-1 block text-sm font-medium text-slate-700">
                Date of Birth
              </label>
              <input
                id="p-dob"
                type="date"
                value={form.date_of_birth}
                onChange={(e) => setForm({ ...form, date_of_birth: e.target.value })}
                className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
            <div>
              <label htmlFor="p-sex" className="mb-1 block text-sm font-medium text-slate-700">
                Sex (where clinically required)
              </label>
              <select
                id="p-sex"
                value={form.sex}
                onChange={(e) => setForm({ ...form, sex: e.target.value })}
                className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="U">Not Specified</option>
                <option value="M">Male</option>
                <option value="F">Female</option>
                <option value="O">Other</option>
              </select>
            </div>
            <div>
              <label htmlFor="p-mrn" className="mb-1 block text-sm font-medium text-slate-700">
                Hospital Registration Number *
              </label>
              <input
                id="p-mrn"
                required
                value={form.hospital_registration_number}
                onChange={(e) => setForm({ ...form, hospital_registration_number: e.target.value })}
                placeholder="e.g. MRN-2026-1050"
                className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
            <div>
              <label htmlFor="p-phone" className="mb-1 block text-sm font-medium text-slate-700">
                Contact Phone (optional)
              </label>
              <input
                id="p-phone"
                type="tel"
                value={form.contact_phone}
                onChange={(e) => setForm({ ...form, contact_phone: e.target.value })}
                className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
            <div>
              <label htmlFor="p-email" className="mb-1 block text-sm font-medium text-slate-700">
                Email Address (optional)
              </label>
              <input
                id="p-email"
                type="email"
                value={form.contact_email}
                onChange={(e) => setForm({ ...form, contact_email: e.target.value })}
                className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="p-addr" className="mb-1 block text-sm font-medium text-slate-700">
                Address (optional)
              </label>
              <input
                id="p-addr"
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="p-indication" className="mb-1 block text-sm font-medium text-slate-700">
                Clinical Indication
              </label>
              <input
                id="p-indication"
                value={form.clinical_indication}
                onChange={(e) => setForm({ ...form, clinical_indication: e.target.value })}
                placeholder="Reason for imaging or chief clinical complaint"
                className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
            <div>
              <label htmlFor="p-history" className="mb-1 block text-sm font-medium text-slate-700">
                Previous Medical History
              </label>
              <input
                id="p-history"
                value={form.previous_medical_history}
                onChange={(e) => setForm({ ...form, previous_medical_history: e.target.value })}
                className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
            <div>
              <label htmlFor="p-allergies" className="mb-1 block text-sm font-medium text-slate-700">
                Allergies
              </label>
              <input
                id="p-allergies"
                value={form.allergies}
                onChange={(e) => setForm({ ...form, allergies: e.target.value })}
                placeholder="e.g. None known, Iodinated contrast"
                className="min-h-[44px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
            <div>
              <label htmlFor="p-dept" className="mb-1 block text-sm font-medium text-slate-700">
                Department
              </label>
              <select
                id="p-dept"
                value={form.department}
                onChange={(e) => setForm({ ...form, department: e.target.value })}
                className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="">Select Department</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="p-doc" className="mb-1 block text-sm font-medium text-slate-700">
                Referring Doctor
              </label>
              <select
                id="p-doc"
                value={form.referring_doctor}
                onChange={(e) => setForm({ ...form, referring_doctor: e.target.value })}
                className="min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="">Select Referring Doctor</option>
                {doctors.map((doc) => (
                  <option key={doc.id} value={doc.id}>
                    {doc.full_name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="min-h-[44px] rounded-lg border border-slate-300 px-4 text-sm font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[44px] rounded-lg bg-[#1D6FA5] px-5 text-sm font-semibold text-white hover:bg-[#0F2942]"
            >
              Save Patient
            </button>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog
        open={profileOpen}
        onClose={() => setProfileOpen(false)}
        title={`Patient Profile — ${selectedProfile?.patient?.patient_id || ""}`}
        maxWidth="max-w-3xl"
      >
        {selectedProfile && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-4 rounded-xl bg-[#F4F6F8] p-4 sm:grid-cols-4">
              <div>
                <div className="text-xs text-slate-500">Patient Name</div>
                <div className="font-semibold text-[#0F2942]">{selectedProfile.patient.full_name}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">MRN</div>
                <div className="font-semibold">{selectedProfile.patient.hospital_registration_number}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Cumulative CTDIvol</div>
                <div className="font-semibold">{selectedProfile.summary.cumulative_ctdivol} mGy</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Cumulative DLP</div>
                <div className="font-semibold text-[#1D6FA5]">{selectedProfile.summary.cumulative_dlp} mGy·cm</div>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-[#F4F6F8] p-4">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[#0F2942]">
                  Patient Record QR Access
                </h2>
                {profileQr && (
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      profileQr.status === "ACTIVE"
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-rose-50 text-rose-700"
                    }`}
                  >
                    {profileQr.status}
                  </span>
                )}
              </div>
              {profileQr ? (
                <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
                  <QRCodeImage
                    value={profileQr.qr_identifier}
                    size={120}
                    alt={`QR for ${selectedProfile.patient.patient_id}`}
                  />
                  <div className="flex-1 space-y-2 text-xs">
                    <div>
                      <strong>Patient:</strong> {selectedProfile.patient.patient_id} —{" "}
                      {selectedProfile.patient.full_name}
                    </div>
                    <div>
                      <strong>Created:</strong>{" "}
                      {new Date(profileQr.created_at).toLocaleString()}
                    </div>
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      <Link
                        to={`/qr-records/${profileQr.id}`}
                        onClick={() => setProfileOpen(false)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-medium text-[#0F2942] hover:bg-sky-50"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>View QR Code</span>
                      </Link>
                      <button
                        type="button"
                        onClick={() =>
                          downloadQRCodePng(
                            profileQr.qr_identifier,
                            selectedProfile.patient.patient_id
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-lg bg-[#1D6FA5] px-2.5 py-1.5 font-semibold text-white hover:bg-[#0F2942]"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>Download QR Code</span>
                      </button>
                      <Link
                        to={`/qr-records/${profileQr.id}/print`}
                        onClick={() => setProfileOpen(false)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-100"
                      >
                        <Printer className="h-3.5 w-3.5" />
                        <span>Print QR Code</span>
                      </Link>
                      {canEdit && (
                        <>
                          <button
                            type="button"
                            onClick={handleRegenerateProfileQr}
                            className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 font-medium text-amber-800 hover:bg-amber-100"
                          >
                            <RefreshCw className="h-3.5 w-3.5" />
                            <span>Regenerate QR Code</span>
                          </button>
                          {profileQr.status === "ACTIVE" && (
                            <button
                              type="button"
                              onClick={handleRevokeProfileQr}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 font-medium text-rose-800 hover:bg-rose-100"
                            >
                              <ShieldOff className="h-3.5 w-3.5" />
                              <span>Revoke QR Code</span>
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-between text-xs text-slate-600">
                  <span>No active QR record generated for this patient.</span>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={handleGenerateProfileQr}
                      className="rounded-lg bg-[#1D6FA5] px-3 py-1.5 font-semibold text-white"
                    >
                      Generate QR Code
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#0F2942]">
                Recorded CT Scan History ({selectedProfile.summary.total_scans})
              </h2>
              <button
                type="button"
                onClick={() =>
                  downloadPdfReport(
                    `/reports/patient/${selectedProfile.patient.id}/`,
                    `patient_dose_report_${selectedProfile.patient.patient_id}.pdf`
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1D6FA5] px-3 py-2 text-xs font-semibold text-white hover:bg-[#0F2942]"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download Dose History PDF</span>
              </button>
            </div>

            <div className="table-wrapper" tabIndex={0} role="region" aria-label="Patient CT scan history">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="bg-slate-100 text-xs uppercase text-slate-600">
                  <tr>
                    <th className="px-3 py-2">Scan ID / Date &amp; Time</th>
                    <th className="px-3 py-2">Scan Type / Scanner</th>
                    <th className="px-3 py-2">CTDIvol (mGy)</th>
                    <th className="px-3 py-2">DLP (mGy·cm)</th>
                    <th className="px-3 py-2">Classification</th>
                    <th className="px-3 py-2">Alert &amp; Staff Review Comments</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {selectedProfile.scans.map((s) => (
                    <tr key={s.id}>
                      <td className="px-3 py-2">
                        <div className="font-medium text-[#0F2942]">{s.scan_id}</div>
                        <div className="text-xs text-slate-500">
                          {s.scan_date} {s.scan_time || ""}
                        </div>
                      </td>
                      <td className="px-3 py-2">
                        <div className="font-medium">{s.scan_type}</div>
                        <div className="text-xs text-slate-500">
                          {s.scanner_model || s.scanner_name || "CT Scanner"}
                        </div>
                      </td>
                      <td className="px-3 py-2">
                        <div className="font-semibold">{s.ctdivol}</div>
                        <div className="mt-1">
                          <StatusBadge value={s.ctdivol_status || "NORMAL"} />
                        </div>
                      </td>
                      <td className="px-3 py-2">
                        <div className="font-semibold text-[#1D6FA5]">{s.dlp}</div>
                        <div className="mt-1">
                          <StatusBadge value={s.dlp_status || "NORMAL"} />
                        </div>
                      </td>
                      <td className="px-3 py-2">
                        <StatusBadge value={s.dose_classification || s.status} />
                      </td>
                      <td className="px-3 py-2 text-xs">
                        {s.alert ? (
                          <div className="space-y-1">
                            <div className="font-semibold text-[#0F2942]">
                              {s.alert.alert_id} ({s.alert.status_label || s.alert.status})
                            </div>
                            {s.alert.reviewed_by_name && (
                              <div className="text-slate-600">Reviewed by: {s.alert.reviewed_by_name}</div>
                            )}
                            {(s.reviews || []).map((r) => (
                              <div key={r.id} className="rounded bg-slate-50 p-1.5 text-slate-700">
                                <strong>{r.reviewer_name}:</strong> {r.comments}
                              </div>
                            ))}
                          </div>
                        ) : (
                          <span className="text-slate-400">No exceedance alert</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {selectedProfile.alert_history && selectedProfile.alert_history.length > 0 && (
              <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                  Patient Dose Alert History ({selectedProfile.alert_history.length})
                </h3>
                {selectedProfile.alert_history.map((ah) => (
                  <div key={ah.id} className="rounded-lg border border-slate-200 bg-white p-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-[#0F2942]">
                        {ah.alert_id} • {ah.scan_id} ({ah.scan_type}, {ah.scan_date})
                      </span>
                      <div className="flex gap-1.5">
                        <StatusBadge value={ah.category} />
                        <StatusBadge value={ah.status_label || ah.status} />
                      </div>
                    </div>
                    <p className="mt-1 text-slate-600">{ah.trigger_reason}</p>
                    {(ah.reviews || []).map((r) => (
                      <p key={r.id} className="mt-1 text-slate-700">
                        <strong>{r.reviewer_name}:</strong> {r.comments}
                      </p>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </ModalDialog>
    </div>
  );
}

