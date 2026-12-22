import React, { useCallback, useEffect, useState } from "react";
import { Activity, Cpu, Info, Play, Plus, RefreshCw } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useAlarm } from "../context/AlarmContext";
import api from "../services/api";
import ModalDialog from "../components/ModalDialog";
import StatusBadge from "../components/StatusBadge";
import { CTScan, CTScanner, Department } from "../types";

export default function ScannersPage() {
  const { user } = useAuth();
  const { refreshAlarms } = useAlarm();
  const isAdmin = user?.role === "ADMIN";
  const canSimulate = Boolean(user && ["ADMIN", "TECHNICIAN"].includes(user.role));

  const [scanners, setScanners] = useState<CTScanner[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [selectedScanner, setSelectedScanner] = useState<CTScanner | null>(null);
  const [scannerScans, setScannerScans] = useState<CTScan[]>([]);
  const [loadingScans, setLoadingScans] = useState(false);

  const [addOpen, setAddOpen] = useState(false);
  const [form, setForm] = useState({
    scanner_code: "",
    name: "",
    department: "",
    manufacturer: "",
    model_name: "",
    serial_number: "",
    location: "",
    is_active: true,
  });
  const [scenario, setScenario] = useState<"NORMAL" | "WARNING" | "CRITICAL">("WARNING");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const loadScanners = useCallback(async () => {
    try {
      const [sRes, dRes] = await Promise.all([
        api.get("/scanners/", { params: { page_size: 100 } }),
        api.get("/departments/", { params: { page_size: 100 } }),
      ]);
      const list: CTScanner[] = sRes.data.results || [];
      setScanners(list);
      setDepartments(dRes.data.results || []);
      if (!selectedScanner && list.length > 0) {
        setSelectedScanner(list[0]);
      }
    } catch {
      setErr("Could not load CT scanner fleet.");
    }
  }, [selectedScanner]);

  const loadScannerHistory = useCallback(async (scanner: CTScanner | null) => {
    if (!scanner) return;
    setLoadingScans(true);
    try {
      const res = await api.get<CTScan[]>(`/scanners/${scanner.id}/scans/`);
      setScannerScans(res.data || []);
    } catch {
      setScannerScans([]);
    } finally {
      setLoadingScans(false);
    }
  }, []);

  useEffect(() => {
    loadScanners();
  }, [loadScanners]);

  useEffect(() => {
    if (selectedScanner) {
      loadScannerHistory(selectedScanner);
    }
  }, [selectedScanner, loadScannerHistory]);

  const handleAddScanner = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setMsg("");
    try {
      await api.post("/scanners/", {
        ...form,
        department: form.department ? Number(form.department) : null,
      });
      setAddOpen(false);
      setForm({
        scanner_code: "",
        name: "",
        department: "",
        manufacturer: "",
        model_name: "",
        serial_number: "",
        location: "",
        is_active: true,
      });
      setMsg("CT scanner registered and audited.");
      loadScanners();
    } catch (error: any) {
      setErr(error.response?.data?.detail || "Failed to add CT scanner.");
    }
  };

  const handleToggleStatus = async (s: CTScanner) => {
    setErr("");
    setMsg("");
    try {
      await api.patch(`/scanners/${s.id}/`, { is_active: !s.is_active });
      setMsg(`Scanner ${s.scanner_code} updated to ${!s.is_active ? "Active" : "Maintenance"}.`);
      loadScanners();
    } catch (error: any) {
      setErr(error.response?.data?.detail || "Could not update scanner status.");
    }
  };

  const handleSimulateScan = async (s: CTScanner) => {
    setErr("");
    setMsg("");
    try {
      const res = await api.post(`/scanners/${s.id}/simulate-scan/`, { scenario });
      setMsg(
        `Simulated ${res.data.classification} scan ${res.data.scan.scan_id} recorded on ${s.scanner_code}.`
      );
      await Promise.all([loadScanners(), loadScannerHistory(s), refreshAlarms()]);
    } catch (error: any) {
      setErr(error.response?.data?.detail || "Could not simulate scan telemetry.");
    }
  };

  const activeCount = scanners.filter((s) => s.is_active).length;
  const totalRecorded = scanners.reduce((acc, s) => acc + (s.total_scans || 0), 0);

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-3 rounded-xl border border-sky-200 bg-[#E8F2FA] p-4 text-xs text-[#0F2942]">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#1D6FA5]" aria-hidden="true" />
        <div>
          <strong>Scanner Telemetry Notice:</strong> Scanner status and &ldquo;Last Data Received&rdquo;
          reflect recorded scans in the hospital database. Real-time DICOM/PACS modality feeds require
          explicit integration; the &ldquo;Simulate Telemetry&rdquo; action generates clearly labeled
          demonstration scan data for testing alerts and monitoring workflows.
        </div>
      </div>

      {msg && (
        <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          {msg}
        </div>
      )}
      {err && (
        <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
          {err}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-xs font-medium text-slate-500">Registered Scanners</div>
          <div className="mt-1 text-2xl font-bold text-[#0F2942]">{scanners.length}</div>
        </div>
        <div className="rounded-xl border border-emerald-200 bg-white p-4 shadow-sm">
          <div className="text-xs font-medium text-slate-500">Active Modality Nodes</div>
          <div className="mt-1 text-2xl font-bold text-emerald-700">{activeCount}</div>
        </div>
        <div className="rounded-xl border border-amber-200 bg-white p-4 shadow-sm">
          <div className="text-xs font-medium text-slate-500">Offline / Maintenance</div>
          <div className="mt-1 text-2xl font-bold text-amber-800">
            {scanners.length - activeCount}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-xs font-medium text-slate-500">Total Logged Scanner Studies</div>
          <div className="mt-1 text-2xl font-bold text-[#1D6FA5]">{totalRecorded}</div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex items-center gap-3 text-sm">
          <Cpu className="h-5 w-5 text-[#1D6FA5]" aria-hidden="true" />
          <span className="font-semibold text-[#0F2942]">CT Scanner Fleet Registry</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canSimulate && (
            <label className="inline-flex items-center gap-2 text-xs text-slate-700">
              <span>Simulation Preset:</span>
              <select
                value={scenario}
                onChange={(e) => setScenario(e.target.value as "NORMAL" | "WARNING" | "CRITICAL")}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold"
              >
                <option value="NORMAL">Normal (Green)</option>
                <option value="WARNING">Warning (Yellow)</option>
                <option value="CRITICAL">Critical (Red)</option>
              </select>
            </label>
          )}
          <button
            type="button"
            onClick={loadScanners}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Refresh</span>
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => setAddOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1D6FA5] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0F2942]"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Add CT Scanner</span>
            </button>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="table-wrapper" tabIndex={0} role="region" aria-label="CT Scanner fleet table">
          <table className="w-full text-left text-sm">
            <thead className="bg-[#0F2942] text-xs uppercase text-white">
              <tr>
                <th className="px-4 py-3">Scanner ID</th>
                <th className="px-4 py-3">Scanner Name &amp; Model</th>
                <th className="px-4 py-3">Department</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Last Data Received</th>
                <th className="px-4 py-3">Scans</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {scanners.map((s) => (
                <tr
                  key={s.id}
                  className={selectedScanner?.id === s.id ? "bg-sky-50/60" : "hover:bg-slate-50"}
                >
                  <td className="px-4 py-3 font-semibold text-[#0F2942]">{s.scanner_code}</td>
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-900">{s.name}</div>
                    <div className="text-xs text-slate-500">
                      {s.manufacturer} {s.model_name || ""} &bull; SN: {s.serial_number}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-700">
                    <div>{s.department_name || "Unassigned"}</div>
                    <div className="text-slate-400">{s.location || "-"}</div>
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                        s.is_active
                          ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                          : "border-slate-300 bg-slate-100 text-slate-700"
                      }`}
                    >
                      {s.is_active ? "Active" : "Maintenance"}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    {s.last_data_received
                      ? new Date(s.last_data_received).toLocaleString()
                      : "No scans received"}
                  </td>
                  <td className="px-4 py-3 font-semibold text-[#1D6FA5]">
                    {s.total_scans ?? 0}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex flex-wrap justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSelectedScanner(s)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-[#0F2942] hover:bg-slate-100"
                      >
                        <Activity className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>History</span>
                      </button>
                      {canSimulate && s.is_active && (
                        <button
                          type="button"
                          onClick={() => handleSimulateScan(s)}
                          className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-semibold text-[#1D6FA5] hover:bg-sky-100"
                        >
                          <Play className="h-3 w-3" aria-hidden="true" />
                          <span>Simulate Scan</span>
                        </button>
                      )}
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => handleToggleStatus(s)}
                          className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                        >
                          {s.is_active ? "Set Maintenance" : "Activate"}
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

      {selectedScanner && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-base font-semibold text-[#0F2942]">
              Scan History &mdash; {selectedScanner.scanner_code} ({selectedScanner.name})
            </h2>
            <span className="text-xs text-slate-500">
              Showing latest {scannerScans.length} studies
            </span>
          </div>
          <div className="table-wrapper" tabIndex={0}>
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-100 text-xs uppercase text-slate-600">
                <tr>
                  <th className="px-3 py-2">Scan ID</th>
                  <th className="px-3 py-2">Date / Time</th>
                  <th className="px-3 py-2">Patient</th>
                  <th className="px-3 py-2">Scan Type</th>
                  <th className="px-3 py-2">CTDIvol (mGy)</th>
                  <th className="px-3 py-2">DLP (mGy·cm)</th>
                  <th className="px-3 py-2">Classification</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loadingScans ? (
                  <tr>
                    <td colSpan={7} className="p-4 text-center text-slate-500">
                      Loading scanner studies...
                    </td>
                  </tr>
                ) : scannerScans.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-4 text-center text-slate-500">
                      No CT scan records logged on this scanner yet.
                    </td>
                  </tr>
                ) : (
                  scannerScans.map((sc) => (
                    <tr key={sc.id}>
                      <td className="px-3 py-2 font-semibold text-[#0F2942]">{sc.scan_id}</td>
                      <td className="px-3 py-2 text-xs text-slate-600">
                        {sc.scan_date} {sc.scan_time}
                      </td>
                      <td className="px-3 py-2 text-xs">
                        {sc.patient_code} ({sc.patient_name})
                      </td>
                      <td className="px-3 py-2">{sc.scan_type}</td>
                      <td className="px-3 py-2 font-medium">{sc.ctdivol}</td>
                      <td className="px-3 py-2 font-semibold text-[#1D6FA5]">{sc.dlp}</td>
                      <td className="px-3 py-2">
                        <StatusBadge value={sc.dose_classification || sc.alert_info?.category} />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <ModalDialog open={addOpen} onClose={() => setAddOpen(false)} title="Add CT Scanner">
        <form onSubmit={handleAddScanner} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Scanner ID / Code *</label>
              <input
                required
                placeholder="CT-SCAN-04"
                value={form.scanner_code}
                onChange={(e) => setForm({ ...form, scanner_code: e.target.value })}
                className="min-h-[40px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Scanner Name *</label>
              <input
                required
                placeholder="Main Radiology 256-Slice"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="min-h-[40px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Manufacturer *</label>
              <input
                required
                placeholder="Siemens / GE / Philips"
                value={form.manufacturer}
                onChange={(e) => setForm({ ...form, manufacturer: e.target.value })}
                className="min-h-[40px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Model</label>
              <input
                placeholder="SOMATOM Drive"
                value={form.model_name}
                onChange={(e) => setForm({ ...form, model_name: e.target.value })}
                className="min-h-[40px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Serial Number *</label>
              <input
                required
                placeholder="SN-CT-2026-004"
                value={form.serial_number}
                onChange={(e) => setForm({ ...form, serial_number: e.target.value })}
                className="min-h-[40px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">Department</label>
              <select
                value={form.department}
                onChange={(e) => setForm({ ...form, department: e.target.value })}
                className="min-h-[40px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
              >
                <option value="">Select Department</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-slate-700">Location / Room</label>
              <input
                placeholder="Building B, Room 104"
                value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
                className="min-h-[40px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setAddOpen(false)}
              className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-lg bg-[#1D6FA5] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0F2942]"
            >
              Save Scanner
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
