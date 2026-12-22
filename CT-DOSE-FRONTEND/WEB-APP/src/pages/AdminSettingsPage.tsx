import React, { useCallback, useEffect, useState } from "react";
import { Plus, Save, ShieldCheck, Volume2 } from "lucide-react";
import { useAlarm } from "../context/AlarmContext";
import api from "../services/api";
import ModalDialog from "../components/ModalDialog";
import {
  CTScanner,
  Department,
  DoseReferenceLevel,
  HospitalSettings,
  ScanProtocol,
  User,
  UserRole,
} from "../types";

interface AuditEntry {
  id: number;
  created_at: string;
  actor_email: string;
  action: string;
  summary: string;
  reason?: string;
}

const TABS = [
  { id: "hospital", label: "Hospital, Audio Alarm & Policies" },
  { id: "drls", label: "Reference Dose Levels (DRLs)" },
  { id: "departments", label: "Departments" },
  { id: "users", label: "Users & Roles" },
  { id: "scanners", label: "Scanners & Protocols" },
  { id: "audit", label: "Audit Trail" },
];

export default function AdminSettingsPage() {
  const { testSound, refreshAlarms } = useAlarm();
  const [tab, setTab] = useState("hospital");
  const [hospital, setHospital] = useState<HospitalSettings | null>(null);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [scanners, setScanners] = useState<CTScanner[]>([]);
  const [protocols, setProtocols] = useState<ScanProtocol[]>([]);
  const [drls, setDrls] = useState<DoseReferenceLevel[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditEntry[]>([]);
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [deptForm, setDeptForm] = useState({ name: "", code: "", floor_or_wing: "" });

  const [userModal, setUserModal] = useState(false);
  const [userForm, setUserForm] = useState({
    email: "",
    first_name: "",
    last_name: "",
    role: "TECHNICIAN" as UserRole,
    password: "",
  });

  const [drlModal, setDrlModal] = useState(false);
  const [editingDrl, setEditingDrl] = useState<DoseReferenceLevel | null>(null);
  const [drlForm, setDrlForm] = useState({
    name: "",
    scan_type: "",
    body_region: "",
    patient_group: "ADULT",
    age_group: "ANY",
    scanner: "",
    protocol: "",
    ctdivol_reference: "",
    dlp_reference: "",
    warning_percentage: "100",
    critical_percentage: "150",
    use_percentage_thresholds: true,
    ctdivol_warning: "",
    ctdivol_critical: "",
    dlp_warning: "",
    dlp_critical: "",
    clinical_guidance_source: "",
    reason: "",
  });

  const [protocolForm, setProtocolForm] = useState({
    protocol_code: "",
    name: "",
    scan_type: "Chest CT",
    body_region: "Chest",
    patient_group: "ADULT",
    scanner: "",
    default_phases: 1,
  });

  const [scannerForm, setScannerForm] = useState({
    scanner_code: "",
    name: "",
    manufacturer: "",
    serial_number: "",
    location: "",
  });

  const loadAll = useCallback(async () => {
    const [hRes, deptRes, uRes, sRes, pRes, drlRes, audRes] = await Promise.all([
      api.get("/settings/"),
      api.get("/departments/", { params: { page_size: 100 } }),
      api.get("/users/", { params: { page_size: 100 } }),
      api.get("/scanners/", { params: { page_size: 100 } }),
      api.get("/protocols/", { params: { page_size: 100 } }),
      api.get("/dose/reference-levels/", { params: { page_size: 100 } }),
      api.get("/audit-logs/", { params: { page_size: 50 } }),
    ]);
    setHospital(hRes.data);
    setDepartments(deptRes.data.results || []);
    setUsers(uRes.data.results || []);
    setScanners(sRes.data.results || []);
    setProtocols(pRes.data.results || []);
    setDrls(drlRes.data.results || []);
    setAuditLogs(audRes.data.results || []);
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleSaveHospital = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hospital) return;
    setStatusMsg("");
    setErrorMsg("");
    try {
      const res = await api.put("/settings/", {
        ...hospital,
        reason: "Administrative settings update",
      });
      setHospital(res.data);
      setStatusMsg("Hospital settings, audio alarm controls, and security policies saved.");
      await Promise.all([loadAll(), refreshAlarms()]);
    } catch {
      setErrorMsg("Failed to save hospital settings.");
    }
  };

  const handleAddDepartment = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    setStatusMsg("");
    try {
      await api.post("/departments/", {
        ...deptForm,
        hospital: hospital?.id,
      });
      setDeptForm({ name: "", code: "", floor_or_wing: "" });
      setStatusMsg("Department created and audited.");
      loadAll();
    } catch {
      setErrorMsg("Could not add department (ensure code is unique).");
    }
  };

  const handleToggleUserActive = async (u: User) => {
    await api.patch(`/users/${u.id}/`, { is_active: !u.is_active });
    loadAll();
  };

  const handleRoleChange = async (u: User, role: UserRole) => {
    await api.patch(`/users/${u.id}/`, { role });
    loadAll();
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    try {
      await api.post("/users/", { ...userForm, hospital: hospital?.id });
      setUserModal(false);
      setUserForm({ email: "", first_name: "", last_name: "", role: "TECHNICIAN", password: "" });
      loadAll();
    } catch (err: any) {
      setErrorMsg(JSON.stringify(err.response?.data?.details || "Failed to create user."));
    }
  };

  const openEditDrl = (d: DoseReferenceLevel) => {
    setEditingDrl(d);
    setDrlForm({
      name: d.name,
      scan_type: d.scan_type,
      body_region: d.body_region,
      patient_group: d.patient_group,
      age_group: d.age_group || "ANY",
      scanner: d.scanner ? String(d.scanner) : "",
      protocol: d.protocol ? String(d.protocol) : "",
      ctdivol_reference: String(d.ctdivol_reference ?? d.ctdivol_warning ?? ""),
      dlp_reference: String(d.dlp_reference ?? d.dlp_warning ?? ""),
      warning_percentage: String(d.warning_percentage ?? 100),
      critical_percentage: String(d.critical_percentage ?? 150),
      use_percentage_thresholds: d.use_percentage_thresholds ?? true,
      ctdivol_warning: String(d.ctdivol_warning ?? ""),
      ctdivol_critical: String(d.ctdivol_critical ?? ""),
      dlp_warning: String(d.dlp_warning ?? ""),
      dlp_critical: String(d.dlp_critical ?? ""),
      clinical_guidance_source: d.clinical_guidance_source,
      reason: "",
    });
    setDrlModal(true);
  };

  const openCreateDrl = () => {
    setEditingDrl(null);
    const wPct = hospital?.dose_threshold_settings?.warning_percentage ?? 100;
    const cPct = hospital?.dose_threshold_settings?.critical_percentage ?? 150;
    setDrlForm({
      name: "",
      scan_type: "Chest CT",
      body_region: "Chest",
      patient_group: "ADULT",
      age_group: "16y+",
      scanner: "",
      protocol: "",
      ctdivol_reference: "",
      dlp_reference: "",
      warning_percentage: String(wPct),
      critical_percentage: String(cPct),
      use_percentage_thresholds: true,
      ctdivol_warning: "",
      ctdivol_critical: "",
      dlp_warning: "",
      dlp_critical: "",
      clinical_guidance_source: "Hospital Radiation Safety Committee (Configurable Illustrative DRL)",
      reason: "New protocol DRL threshold configuration",
    });
    setDrlModal(true);
  };

  const handleSaveDrl = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    try {
      const payload: Record<string, unknown> = {
        hospital: hospital?.id,
        name: drlForm.name,
        scan_type: drlForm.scan_type,
        body_region: drlForm.body_region,
        patient_group: drlForm.patient_group,
        age_group: drlForm.age_group,
        scanner: drlForm.scanner ? Number(drlForm.scanner) : null,
        protocol: drlForm.protocol ? Number(drlForm.protocol) : null,
        warning_percentage: Number(drlForm.warning_percentage),
        critical_percentage: Number(drlForm.critical_percentage),
        use_percentage_thresholds: true,
        ctdivol_reference: drlForm.ctdivol_reference ? Number(drlForm.ctdivol_reference) : null,
        dlp_reference: Number(drlForm.dlp_reference),
        clinical_guidance_source: drlForm.clinical_guidance_source,
        reason: drlForm.reason,
      };
      if (editingDrl) {
        await api.patch(`/dose/reference-levels/${editingDrl.id}/`, payload);
      } else {
        await api.post("/dose/reference-levels/", payload);
      }
      setDrlModal(false);
      setStatusMsg("Reference dose level saved and recorded in the audit log.");
      loadAll();
    } catch (err: any) {
      setErrorMsg(JSON.stringify(err.response?.data?.details || "Failed to save DRL."));
    }
  };

  const handleAddProtocol = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    try {
      await api.post("/protocols/", {
        ...protocolForm,
        scanner: protocolForm.scanner ? Number(protocolForm.scanner) : null,
      });
      setProtocolForm({
        protocol_code: "",
        name: "",
        scan_type: "Chest CT",
        body_region: "Chest",
        patient_group: "ADULT",
        scanner: "",
        default_phases: 1,
      });
      setStatusMsg("Scan type / protocol added successfully.");
      loadAll();
    } catch (err: any) {
      setErrorMsg(JSON.stringify(err.response?.data?.details || "Failed to add protocol."));
    }
  };

  const handleAddScanner = async (e: React.FormEvent) => {
    e.preventDefault();
    await api.post("/scanners/", { ...scannerForm, hospital: hospital?.id });
    setScannerForm({ scanner_code: "", name: "", manufacturer: "", serial_number: "", location: "" });
    loadAll();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2 rounded-xl border border-slate-200 bg-white p-2 shadow-sm">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              setStatusMsg("");
              setErrorMsg("");
              setTab(t.id);
            }}
            className={`rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
              tab === t.id ? "bg-[#0F2942] text-white" : "text-slate-700 hover:bg-slate-100"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {statusMsg && (
        <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          {errorMsg}
        </div>
      )}

      {tab === "hospital" && hospital && (
        <form onSubmit={handleSaveHospital} className="space-y-6 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-base font-bold text-[#0F2942]">Hospital Information &amp; Policy Settings</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Hospital Name</label>
              <input
                value={hospital.name || ""}
                onChange={(e) => setHospital({ ...hospital, name: e.target.value })}
                className="min-h-[42px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Hospital Email</label>
              <input
                value={hospital.email || ""}
                onChange={(e) => setHospital({ ...hospital, email: e.target.value })}
                className="min-h-[42px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Phone</label>
              <input
                value={hospital.phone || ""}
                onChange={(e) => setHospital({ ...hospital, phone: e.target.value })}
                className="min-h-[42px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Address</label>
              <input
                value={hospital.address || ""}
                onChange={(e) => setHospital({ ...hospital, address: e.target.value })}
                className="min-h-[42px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 border-t border-slate-200 pt-5 md:grid-cols-3">
            <div>
              <h3 className="mb-2 text-sm font-semibold text-[#0F2942]">Notification Preferences</h3>
              <div className="space-y-2 text-sm">
                {[
                  ["email_on_warning", "Email on Warning Alert"],
                  ["email_on_critical", "Email on Critical Alert"],
                  ["push_on_critical", "Expo Push on Critical Alert"],
                  ["notify_referring_doctor", "Notify Referring Doctor"],
                ].map(([key, label]) => (
                  <label key={key} className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={Boolean(hospital.notification_settings?.[key])}
                      onChange={(e) =>
                        setHospital({
                          ...hospital,
                          notification_settings: {
                            ...hospital.notification_settings,
                            [key]: e.target.checked,
                          },
                        })
                      }
                      className="accent-[#1D6FA5]"
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </div>

            <div>
              <h3 className="mb-2 text-sm font-semibold text-[#0F2942]">Report Settings</h3>
              <label className="mb-1 block text-xs text-slate-600">Report Subtitle</label>
              <input
                value={String(hospital.report_settings?.header_subtitle || "")}
                onChange={(e) =>
                  setHospital({
                    ...hospital,
                    report_settings: {
                      ...hospital.report_settings,
                      header_subtitle: e.target.value,
                    },
                  })
                }
                className="min-h-[40px] w-full rounded-lg border border-slate-300 px-3 text-sm"
              />
            </div>

            <div>
              <h3 className="mb-2 text-sm font-semibold text-[#0F2942]">Security Settings</h3>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={Boolean(hospital.security_settings?.allow_public_viewer_registration)}
                  onChange={(e) =>
                    setHospital({
                      ...hospital,
                      security_settings: {
                        ...hospital.security_settings,
                        allow_public_viewer_registration: e.target.checked,
                      },
                    })
                  }
                  className="accent-[#1D6FA5]"
                />
                <span>Allow Public Viewer Registration</span>
              </label>
            </div>
          </div>

          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950">
            <div className="font-semibold">
              Dose Range Classification Percentages (Illustrative Demonstration Rules)
            </div>
            <p className="mt-1">
              Set the configurable Warning, optional High-Priority (Orange), and Critical percentage multipliers relative to each protocol reference level. Must be approved by a qualified medical physicist or radiologist before clinical use.
            </p>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block font-semibold">Warning Upper Normal Limit (%)</label>
                <input
                  type="number"
                  min="50"
                  max="200"
                  step="1"
                  value={hospital.dose_threshold_settings?.warning_percentage ?? 100}
                  onChange={(e) =>
                    setHospital({
                      ...hospital,
                      dose_threshold_settings: {
                        ...(hospital.dose_threshold_settings || { warning_percentage: 100, critical_percentage: 150 }),
                        warning_percentage: Number(e.target.value),
                      },
                    })
                  }
                  className="min-h-[40px] w-full rounded-lg border border-amber-300 bg-white px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold">High Priority Threshold (% optional)</label>
                <input
                  type="number"
                  min="100"
                  max="250"
                  step="1"
                  placeholder="e.g. 125"
                  value={hospital.dose_threshold_settings?.high_priority_percentage ?? ""}
                  onChange={(e) =>
                    setHospital({
                      ...hospital,
                      dose_threshold_settings: {
                        ...(hospital.dose_threshold_settings || { warning_percentage: 100, critical_percentage: 150 }),
                        high_priority_percentage: e.target.value === "" ? null : Number(e.target.value),
                      },
                    })
                  }
                  className="min-h-[40px] w-full rounded-lg border border-orange-300 bg-white px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold">Critical Threshold (%)</label>
                <input
                  type="number"
                  min="100"
                  max="300"
                  step="1"
                  value={hospital.dose_threshold_settings?.critical_percentage ?? 150}
                  onChange={(e) =>
                    setHospital({
                      ...hospital,
                      dose_threshold_settings: {
                        ...(hospital.dose_threshold_settings || { warning_percentage: 100, critical_percentage: 150 }),
                        critical_percentage: Number(e.target.value),
                      },
                    })
                  }
                  className="min-h-[40px] w-full rounded-lg border border-amber-300 bg-white px-3 text-sm"
                />
              </div>
            </div>
            <p className="mt-2 font-medium text-amber-900">
              Note: Exceeding a configured Diagnostic Reference Level (DRL) signals the need for clinical and technical review; it is not proof of patient injury or an unsafe examination.
            </p>
          </div>

          <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-4 text-xs text-[#0F2942]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-semibold">
                <Volume2 className="h-4 w-4 text-[#1D6FA5]" aria-hidden="true" />
                <span>Intelligent Multi-Level Audio, Voice &amp; Escalation Configuration</span>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => testSound("WARNING")}
                  className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 font-semibold text-amber-900 hover:bg-amber-100"
                >
                  Test Warning Beeps
                </button>
                <button
                  type="button"
                  onClick={() => testSound("HIGH_PRIORITY")}
                  className="rounded-lg border border-orange-300 bg-orange-50 px-3 py-1.5 font-semibold text-orange-900 hover:bg-orange-100"
                >
                  Test High-Priority Tone
                </button>
                <button
                  type="button"
                  onClick={() => testSound("CRITICAL")}
                  className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-1.5 font-semibold text-rose-800 hover:bg-rose-100"
                >
                  Test Critical Siren
                </button>
                <button
                  type="button"
                  onClick={() => testSound("VOICE")}
                  className="rounded-lg border border-sky-300 bg-white px-3 py-1.5 font-semibold text-[#0F2942] hover:bg-sky-100"
                >
                  Test Voice Announcement
                </button>
              </div>
            </div>
            <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-2">
                <label className="flex items-center gap-2 font-medium">
                  <input
                    type="checkbox"
                    checked={hospital.audio_alarm_settings?.enabled ?? true}
                    onChange={(e) =>
                      setHospital({
                        ...hospital,
                        audio_alarm_settings: {
                          ...(hospital.audio_alarm_settings || {
                            enabled: true,
                            volume: 0.75,
                            play_on_warning: true,
                            play_on_high_priority: true,
                            play_on_critical: true,
                            voice_announcements_enabled: true,
                            high_priority_repeat_seconds: 8,
                            critical_repeat_seconds: 4,
                            snooze_minutes: 5,
                            escalation_minutes: 5,
                          }),
                          enabled: e.target.checked,
                        },
                      })
                    }
                    className="accent-[#1D6FA5]"
                  />
                  <span>Enable Audio Alarms</span>
                </label>
                <label className="flex items-center gap-2 font-medium">
                  <input
                    type="checkbox"
                    checked={hospital.audio_alarm_settings?.play_on_warning ?? true}
                    onChange={(e) =>
                      setHospital({
                        ...hospital,
                        audio_alarm_settings: {
                          ...(hospital.audio_alarm_settings || {
                            enabled: true,
                            volume: 0.75,
                            play_on_warning: true,
                            play_on_high_priority: true,
                            play_on_critical: true,
                            voice_announcements_enabled: true,
                            high_priority_repeat_seconds: 8,
                            critical_repeat_seconds: 4,
                            snooze_minutes: 5,
                            escalation_minutes: 5,
                          }),
                          play_on_warning: e.target.checked,
                        },
                      })
                    }
                    className="accent-[#1D6FA5]"
                  />
                  <span>Play Yellow Warning Beeps</span>
                </label>
                <label className="flex items-center gap-2 font-medium">
                  <input
                    type="checkbox"
                    checked={hospital.audio_alarm_settings?.play_on_high_priority ?? true}
                    onChange={(e) =>
                      setHospital({
                        ...hospital,
                        audio_alarm_settings: {
                          ...(hospital.audio_alarm_settings || {
                            enabled: true,
                            volume: 0.75,
                            play_on_warning: true,
                            play_on_high_priority: true,
                            play_on_critical: true,
                            voice_announcements_enabled: true,
                            high_priority_repeat_seconds: 8,
                            critical_repeat_seconds: 4,
                            snooze_minutes: 5,
                            escalation_minutes: 5,
                          }),
                          play_on_high_priority: e.target.checked,
                        },
                      })
                    }
                    className="accent-[#1D6FA5]"
                  />
                  <span>Repeat Orange High-Priority Tone</span>
                </label>
                <label className="flex items-center gap-2 font-medium">
                  <input
                    type="checkbox"
                    checked={hospital.audio_alarm_settings?.play_on_critical ?? true}
                    onChange={(e) =>
                      setHospital({
                        ...hospital,
                        audio_alarm_settings: {
                          ...(hospital.audio_alarm_settings || {
                            enabled: true,
                            volume: 0.75,
                            play_on_warning: true,
                            play_on_high_priority: true,
                            play_on_critical: true,
                            voice_announcements_enabled: true,
                            high_priority_repeat_seconds: 8,
                            critical_repeat_seconds: 4,
                            snooze_minutes: 5,
                            escalation_minutes: 5,
                          }),
                          play_on_critical: e.target.checked,
                        },
                      })
                    }
                    className="accent-[#1D6FA5]"
                  />
                  <span>Repeat Red Critical Siren</span>
                </label>
                <label className="flex items-center gap-2 font-medium">
                  <input
                    type="checkbox"
                    checked={hospital.audio_alarm_settings?.voice_announcements_enabled ?? true}
                    onChange={(e) =>
                      setHospital({
                        ...hospital,
                        audio_alarm_settings: {
                          ...(hospital.audio_alarm_settings || {
                            enabled: true,
                            volume: 0.75,
                            play_on_warning: true,
                            play_on_high_priority: true,
                            play_on_critical: true,
                            voice_announcements_enabled: true,
                            high_priority_repeat_seconds: 8,
                            critical_repeat_seconds: 4,
                            snooze_minutes: 5,
                            escalation_minutes: 5,
                          }),
                          voice_announcements_enabled: e.target.checked,
                        },
                      })
                    }
                    className="accent-[#1D6FA5]"
                  />
                  <span>Enable Voice Announcements</span>
                </label>
              </div>
              <div>
                <label className="mb-1 block font-semibold">
                  Alarm Volume ({Math.round((hospital.audio_alarm_settings?.volume ?? 0.75) * 100)}%)
                </label>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  value={hospital.audio_alarm_settings?.volume ?? 0.75}
                  onChange={(e) =>
                    setHospital({
                      ...hospital,
                      audio_alarm_settings: {
                        ...(hospital.audio_alarm_settings || {
                          enabled: true,
                          volume: 0.75,
                          play_on_warning: true,
                          play_on_high_priority: true,
                          play_on_critical: true,
                          voice_announcements_enabled: true,
                          high_priority_repeat_seconds: 8,
                          critical_repeat_seconds: 4,
                          snooze_minutes: 5,
                          escalation_minutes: 5,
                        }),
                        volume: Number(e.target.value),
                      },
                    })
                  }
                  className="w-full accent-[#1D6FA5]"
                />
                <label className="mb-1 mt-3 block font-semibold">Default Snooze (Minutes)</label>
                <input
                  type="number"
                  min="1"
                  max="60"
                  value={hospital.audio_alarm_settings?.snooze_minutes ?? 5}
                  onChange={(e) =>
                    setHospital({
                      ...hospital,
                      audio_alarm_settings: {
                        ...(hospital.audio_alarm_settings || {
                          enabled: true,
                          volume: 0.75,
                          play_on_warning: true,
                          play_on_high_priority: true,
                          play_on_critical: true,
                          voice_announcements_enabled: true,
                          high_priority_repeat_seconds: 8,
                          critical_repeat_seconds: 4,
                          snooze_minutes: 5,
                          escalation_minutes: 5,
                        }),
                        snooze_minutes: Number(e.target.value),
                      },
                    })
                  }
                  className="min-h-[38px] w-full rounded-lg border border-sky-300 bg-white px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold">High-Priority Repeat (Seconds)</label>
                <input
                  type="number"
                  min="2"
                  max="60"
                  value={hospital.audio_alarm_settings?.high_priority_repeat_seconds ?? 8}
                  onChange={(e) =>
                    setHospital({
                      ...hospital,
                      audio_alarm_settings: {
                        ...(hospital.audio_alarm_settings || {
                          enabled: true,
                          volume: 0.75,
                          play_on_warning: true,
                          play_on_high_priority: true,
                          play_on_critical: true,
                          voice_announcements_enabled: true,
                          high_priority_repeat_seconds: 8,
                          critical_repeat_seconds: 4,
                          snooze_minutes: 5,
                          escalation_minutes: 5,
                        }),
                        high_priority_repeat_seconds: Number(e.target.value),
                      },
                    })
                  }
                  className="min-h-[38px] w-full rounded-lg border border-sky-300 bg-white px-3 text-sm"
                />
                <label className="mb-1 mt-3 block font-semibold">Critical Siren Repeat (Seconds)</label>
                <input
                  type="number"
                  min="2"
                  max="60"
                  value={hospital.audio_alarm_settings?.critical_repeat_seconds ?? 4}
                  onChange={(e) =>
                    setHospital({
                      ...hospital,
                      audio_alarm_settings: {
                        ...(hospital.audio_alarm_settings || {
                          enabled: true,
                          volume: 0.75,
                          play_on_warning: true,
                          play_on_high_priority: true,
                          play_on_critical: true,
                          voice_announcements_enabled: true,
                          high_priority_repeat_seconds: 8,
                          critical_repeat_seconds: 4,
                          snooze_minutes: 5,
                          escalation_minutes: 5,
                        }),
                        critical_repeat_seconds: Number(e.target.value),
                      },
                    })
                  }
                  className="min-h-[38px] w-full rounded-lg border border-sky-300 bg-white px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold">Escalation Timeout (Minutes)</label>
                <input
                  type="number"
                  min="1"
                  max="120"
                  value={hospital.audio_alarm_settings?.escalation_minutes ?? 5}
                  onChange={(e) =>
                    setHospital({
                      ...hospital,
                      audio_alarm_settings: {
                        ...(hospital.audio_alarm_settings || {
                          enabled: true,
                          volume: 0.75,
                          play_on_warning: true,
                          play_on_high_priority: true,
                          play_on_critical: true,
                          voice_announcements_enabled: true,
                          high_priority_repeat_seconds: 8,
                          critical_repeat_seconds: 4,
                          snooze_minutes: 5,
                          escalation_minutes: 5,
                        }),
                        escalation_minutes: Number(e.target.value),
                      },
                    })
                  }
                  className="min-h-[38px] w-full rounded-lg border border-sky-300 bg-white px-3 text-sm"
                />
                <p className="mt-2 text-[11px] text-slate-600">
                  Unacknowledged Critical/High-Priority alerts escalate automatically to the assigned supervisor.
                </p>
              </div>
            </div>
          </div>

          <button
            type="submit"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#1D6FA5] px-5 text-sm font-semibold text-white hover:bg-[#0F2942]"
          >
            <Save className="h-4 w-4" />
            <span>Save Settings</span>
          </button>
        </form>
      )}

      {tab === "departments" && (
        <div className="space-y-5 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-bold text-[#0F2942]">Hospital Department Management</h2>
          <form onSubmit={handleAddDepartment} className="grid grid-cols-1 gap-3 sm:grid-cols-4">
            <input
              required
              placeholder="Department Name (e.g. Pediatric Radiology)"
              value={deptForm.name}
              onChange={(e) => setDeptForm({ ...deptForm, name: e.target.value })}
              className="min-h-[40px] rounded-lg border border-slate-300 px-3 text-sm sm:col-span-2"
            />
            <input
              required
              placeholder="Code (e.g. PRAD)"
              value={deptForm.code}
              onChange={(e) => setDeptForm({ ...deptForm, code: e.target.value })}
              className="min-h-[40px] rounded-lg border border-slate-300 px-3 text-sm"
            />
            <button
              type="submit"
              className="inline-flex min-h-[40px] items-center justify-center gap-1 rounded-lg bg-[#1D6FA5] px-4 text-xs font-semibold text-white hover:bg-[#0F2942]"
            >
              <Plus className="h-4 w-4" />
              <span>Add Department</span>
            </button>
          </form>
          <div className="table-wrapper" tabIndex={0}>
            <table className="w-full text-left text-sm">
              <thead className="bg-[#0F2942] text-xs uppercase text-white">
                <tr>
                  <th className="px-3 py-2.5">Code</th>
                  <th className="px-3 py-2.5">Department Name</th>
                  <th className="px-3 py-2.5">Floor / Wing</th>
                  <th className="px-3 py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {departments.map((d) => (
                  <tr key={d.id}>
                    <td className="px-3 py-2.5 font-semibold text-[#0F2942]">{d.code}</td>
                    <td className="px-3 py-2.5">{d.name}</td>
                    <td className="px-3 py-2.5 text-slate-600">{d.floor_or_wing || "-"}</td>
                    <td className="px-3 py-2.5">
                      <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-800">
                        {d.is_active ? "Active" : "Inactive"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "drls" && (
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-[#0F2942]">
                Configurable Diagnostic Reference Levels (DRLs)
              </h2>
              <p className="text-xs text-slate-500">
                All DRL updates require a documented reason and are permanently logged in the audit trail.
              </p>
            </div>
            <button
              type="button"
              onClick={openCreateDrl}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1D6FA5] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0F2942]"
            >
              <Plus className="h-4 w-4" />
              <span>Add DRL</span>
            </button>
          </div>

          <div className="table-wrapper" tabIndex={0} role="region" aria-label="Configured DRLs">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#0F2942] text-xs uppercase text-white">
                <tr>
                  <th className="px-3 py-2.5">Name / Scope</th>
                  <th className="px-3 py-2.5">Scan Type / Group / Age</th>
                  <th className="px-3 py-2.5">CTDIvol Ref (Warn / Crit)</th>
                  <th className="px-3 py-2.5">DLP Ref (Warn / Crit)</th>
                  <th className="px-3 py-2.5">Last Updated</th>
                  <th className="px-3 py-2.5 text-right">Edit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {drls.map((d) => (
                  <tr key={d.id}>
                    <td className="px-3 py-2.5">
                      <div className="font-medium">{d.name}</div>
                      <div className="text-xs text-slate-500">
                        {d.scanner_name || "All Scanners"} • {d.protocol_name || "Any Protocol"}
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      <div>{d.scan_type} ({d.patient_group})</div>
                      <div className="text-xs text-slate-500">Age: {d.age_group || "ANY"}</div>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-semibold">Ref: {d.ctdivol_reference ?? d.ctdivol_warning ?? "N/A"} mGy</div>
                      <div className="text-xs text-slate-500">
                        {d.ctdivol_warning ?? "N/A"} / {d.ctdivol_critical ?? "N/A"} mGy ({d.warning_percentage ?? 100}% / {d.critical_percentage ?? 150}%)
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-semibold text-[#1D6FA5]">Ref: {d.dlp_reference ?? d.dlp_warning ?? "N/A"} mGy·cm</div>
                      <div className="text-xs text-slate-500">
                        {d.dlp_warning ?? "N/A"} / {d.dlp_critical ?? "N/A"} mGy·cm
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-xs text-slate-500">
                      <div>{d.updated_by_name || "System"}</div>
                      <div>{d.updated_at ? new Date(d.updated_at).toLocaleDateString() : "—"}</div>
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => openEditDrl(d)}
                        className="rounded-lg border border-slate-300 px-3 py-1 text-xs font-medium text-[#0F2942] hover:bg-sky-50"
                      >
                        Configure
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "users" && (
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-[#0F2942]">Hospital User &amp; Role Management</h2>
            <button
              type="button"
              onClick={() => setUserModal(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1D6FA5] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0F2942]"
            >
              <Plus className="h-4 w-4" />
              <span>Create User</span>
            </button>
          </div>
          <div className="table-wrapper" tabIndex={0} role="region" aria-label="System users">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#0F2942] text-xs uppercase text-white">
                <tr>
                  <th className="px-3 py-2.5">Name</th>
                  <th className="px-3 py-2.5">Email</th>
                  <th className="px-3 py-2.5">Role</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5 text-right">Account Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="px-3 py-2.5 font-medium">{u.full_name}</td>
                    <td className="px-3 py-2.5 text-slate-600">{u.email}</td>
                    <td className="px-3 py-2.5">
                      <select
                        value={u.role}
                        onChange={(e) => handleRoleChange(u, e.target.value as UserRole)}
                        aria-label={`Role for ${u.email}`}
                        className="rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                      >
                        <option value="ADMIN">ADMIN</option>
                        <option value="DOCTOR">DOCTOR</option>
                        <option value="TECHNICIAN">TECHNICIAN</option>
                        <option value="VIEWER">VIEWER</option>
                      </select>
                    </td>
                    <td className="px-3 py-2.5">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          u.is_active ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"
                        }`}
                      >
                        {u.is_active ? "Active" : "Deactivated"}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => handleToggleUserActive(u)}
                        className="rounded-lg border border-slate-300 px-3 py-1 text-xs font-medium hover:bg-slate-50"
                      >
                        {u.is_active ? "Deactivate" : "Activate"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "scanners" && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-base font-bold text-[#0F2942]">CT Scanners ({scanners.length})</h2>
            <ul className="divide-y divide-slate-100 text-sm">
              {scanners.map((s) => (
                <li key={s.id} className="py-2.5">
                  <div className="font-semibold text-[#0F2942]">
                    {s.scanner_code} — {s.name}
                  </div>
                  <div className="text-xs text-slate-500">
                    {s.manufacturer} | SN: {s.serial_number} | {s.location}
                  </div>
                </li>
              ))}
            </ul>
            <form onSubmit={handleAddScanner} className="space-y-2 border-t border-slate-200 pt-4">
              <h3 className="text-xs font-semibold uppercase text-slate-500">Register CT Scanner</h3>
              <div className="grid grid-cols-2 gap-2">
                <input
                  required
                  placeholder="Code (e.g. CT-04)"
                  value={scannerForm.scanner_code}
                  onChange={(e) => setScannerForm({ ...scannerForm, scanner_code: e.target.value })}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
                <input
                  required
                  placeholder="Name"
                  value={scannerForm.name}
                  onChange={(e) => setScannerForm({ ...scannerForm, name: e.target.value })}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
                <input
                  required
                  placeholder="Manufacturer"
                  value={scannerForm.manufacturer}
                  onChange={(e) => setScannerForm({ ...scannerForm, manufacturer: e.target.value })}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
                <input
                  required
                  placeholder="Serial Number"
                  value={scannerForm.serial_number}
                  onChange={(e) => setScannerForm({ ...scannerForm, serial_number: e.target.value })}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <button type="submit" className="rounded-lg bg-[#1D6FA5] px-4 py-2 text-xs font-semibold text-white">
                Add Scanner
              </button>
            </form>
          </div>

          <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-base font-bold text-[#0F2942]">Scan Types &amp; Approved Protocols ({protocols.length})</h2>
            <ul className="divide-y divide-slate-100 text-sm">
              {protocols.map((p) => (
                <li key={p.id} className="py-2.5">
                  <div className="font-semibold text-[#0F2942]">{p.name}</div>
                  <div className="text-xs text-slate-500">
                    {p.protocol_code} | {p.scan_type} ({p.body_region}, {p.patient_group})
                  </div>
                </li>
              ))}
            </ul>
            <form onSubmit={handleAddProtocol} className="space-y-2 border-t border-slate-200 pt-4">
              <h3 className="text-xs font-semibold uppercase text-slate-500">Add Scan Type &amp; Protocol</h3>
              <div className="grid grid-cols-2 gap-2">
                <input
                  required
                  placeholder="Code (e.g. PROT-PELV)"
                  value={protocolForm.protocol_code}
                  onChange={(e) => setProtocolForm({ ...protocolForm, protocol_code: e.target.value })}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
                <input
                  required
                  placeholder="Protocol Name"
                  value={protocolForm.name}
                  onChange={(e) => setProtocolForm({ ...protocolForm, name: e.target.value })}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
                <input
                  required
                  placeholder="Scan Type (e.g. Pelvis CT)"
                  value={protocolForm.scan_type}
                  onChange={(e) => setProtocolForm({ ...protocolForm, scan_type: e.target.value })}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
                <input
                  required
                  placeholder="Body Region (e.g. Pelvis)"
                  value={protocolForm.body_region}
                  onChange={(e) => setProtocolForm({ ...protocolForm, body_region: e.target.value })}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
                <select
                  value={protocolForm.patient_group}
                  onChange={(e) => setProtocolForm({ ...protocolForm, patient_group: e.target.value })}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                >
                  <option value="ADULT">Adult</option>
                  <option value="PEDIATRIC">Pediatric</option>
                </select>
                <select
                  value={protocolForm.scanner}
                  onChange={(e) => setProtocolForm({ ...protocolForm, scanner: e.target.value })}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                >
                  <option value="">All Scanners</option>
                  {scanners.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              </div>
              <button type="submit" className="rounded-lg bg-[#1D6FA5] px-4 py-2 text-xs font-semibold text-white">
                Add Scan Type / Protocol
              </button>
            </form>
          </div>
        </div>
      )}

      {tab === "audit" && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="mb-3 flex items-center gap-2 text-base font-bold text-[#0F2942]">
            <ShieldCheck className="h-5 w-5 text-[#1D6FA5]" />
            <span>System &amp; Clinical Audit Logs</span>
          </h2>
          <div className="table-wrapper" tabIndex={0} role="region" aria-label="Audit logs">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#0F2942] uppercase text-white">
                <tr>
                  <th className="px-3 py-2.5">Timestamp</th>
                  <th className="px-3 py-2.5">Actor</th>
                  <th className="px-3 py-2.5">Action</th>
                  <th className="px-3 py-2.5">Summary</th>
                  <th className="px-3 py-2.5">Reason / Changes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="px-3 py-2.5 text-slate-500">
                      {new Date(log.created_at).toLocaleString()}
                    </td>
                    <td className="px-3 py-2.5 font-medium">{log.actor_email || "System"}</td>
                    <td className="px-3 py-2.5 font-semibold text-[#1D6FA5]">{log.action}</td>
                    <td className="px-3 py-2.5">{log.summary}</td>
                    <td className="px-3 py-2.5 text-slate-600">{log.reason || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ModalDialog open={userModal} onClose={() => setUserModal(false)} title="Create Hospital User">
        <form onSubmit={handleCreateUser} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <input
              required
              placeholder="First Name"
              value={userForm.first_name}
              onChange={(e) => setUserForm({ ...userForm, first_name: e.target.value })}
              className="min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm"
            />
            <input
              required
              placeholder="Last Name"
              value={userForm.last_name}
              onChange={(e) => setUserForm({ ...userForm, last_name: e.target.value })}
              className="min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm"
            />
          </div>
          <input
            required
            type="email"
            placeholder="Email"
            value={userForm.email}
            onChange={(e) => setUserForm({ ...userForm, email: e.target.value })}
            className="min-h-[42px] w-full rounded-lg border border-slate-300 px-3 text-sm"
          />
          <select
            value={userForm.role}
            onChange={(e) => setUserForm({ ...userForm, role: e.target.value as UserRole })}
            className="min-h-[42px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm"
          >
            <option value="DOCTOR">Doctor</option>
            <option value="TECHNICIAN">Radiology Technician</option>
            <option value="VIEWER">Viewer</option>
            <option value="ADMIN">Administrator</option>
          </select>
          <input
            required
            type="password"
            minLength={8}
            placeholder="Initial Password"
            value={userForm.password}
            onChange={(e) => setUserForm({ ...userForm, password: e.target.value })}
            className="min-h-[42px] w-full rounded-lg border border-slate-300 px-3 text-sm"
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setUserModal(false)} className="rounded-lg border px-4 py-2 text-sm">
              Cancel
            </button>
            <button type="submit" className="rounded-lg bg-[#1D6FA5] px-5 py-2 text-sm font-semibold text-white">
              Create User
            </button>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog
        open={drlModal}
        onClose={() => setDrlModal(false)}
        title={editingDrl ? `Update DRL — ${editingDrl.name}` : "Create Diagnostic Reference Level"}
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSaveDrl} className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {[
              ["Head CT", "Head"],
              ["Chest CT", "Chest"],
              ["Abdomen CT", "Abdomen"],
              ["Pelvis CT", "Pelvis"],
              ["Abdomen-Pelvis CT", "Abdomen/Pelvis"],
            ].map(([st, br]) => (
              <button
                key={st}
                type="button"
                onClick={() => setDrlForm({ ...drlForm, scan_type: st, body_region: br })}
                className="rounded-full border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-medium text-[#0F2942] hover:bg-sky-100"
              >
                {st}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <input
              required
              placeholder="DRL Name"
              value={drlForm.name}
              onChange={(e) => setDrlForm({ ...drlForm, name: e.target.value })}
              className="min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm sm:col-span-2"
            />
            <input
              required
              placeholder="Scan Type (e.g. Chest CT)"
              value={drlForm.scan_type}
              onChange={(e) => setDrlForm({ ...drlForm, scan_type: e.target.value })}
              className="min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm"
            />
            <input
              required
              placeholder="Body Region"
              value={drlForm.body_region}
              onChange={(e) => setDrlForm({ ...drlForm, body_region: e.target.value })}
              className="min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm"
            />
            <select
              value={drlForm.patient_group}
              onChange={(e) => setDrlForm({ ...drlForm, patient_group: e.target.value })}
              aria-label="Patient Group"
              className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-3 text-sm"
            >
              <option value="ADULT">Adult</option>
              <option value="PEDIATRIC">Pediatric</option>
            </select>
            <select
              value={drlForm.age_group}
              onChange={(e) => setDrlForm({ ...drlForm, age_group: e.target.value })}
              aria-label="Patient Age Group"
              className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-3 text-sm"
            >
              <option value="ANY">Any Age</option>
              <option value="0-3m">0-3 months</option>
              <option value="4m-1y">4 months-1 year</option>
              <option value="1-6y">1-6 years</option>
              <option value="2-5y">2-5 years</option>
              <option value="6-16y">6-16 years</option>
              <option value="6y+">&gt;= 6 years</option>
              <option value="16y+">16+ years</option>
            </select>
            <select
              value={drlForm.scanner}
              onChange={(e) => setDrlForm({ ...drlForm, scanner: e.target.value })}
              aria-label="Scanner"
              className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-3 text-sm"
            >
              <option value="">All Scanners</option>
              {scanners.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
            <select
              value={drlForm.protocol}
              onChange={(e) => setDrlForm({ ...drlForm, protocol: e.target.value })}
              aria-label="Protocol"
              className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-3 text-sm"
            >
              <option value="">Protocol-Independent (Scan Type Level)</option>
              {protocols.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
            <input
              type="number"
              step="0.01"
              min="0.01"
              placeholder="Base CTDIvol Reference (100%, mGy)"
              value={drlForm.ctdivol_reference}
              onChange={(e) => setDrlForm({ ...drlForm, ctdivol_reference: e.target.value })}
              className="min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm"
            />
            <input
              required
              type="number"
              step="0.01"
              min="0.01"
              placeholder="Base DLP Reference (100%, mGy·cm)"
              value={drlForm.dlp_reference}
              onChange={(e) => setDrlForm({ ...drlForm, dlp_reference: e.target.value })}
              className="min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm"
            />
            <input
              required
              type="number"
              step="1"
              min="1"
              placeholder="Warning Cutoff % (e.g. 100)"
              value={drlForm.warning_percentage}
              onChange={(e) => setDrlForm({ ...drlForm, warning_percentage: e.target.value })}
              className="min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm"
            />
            <input
              required
              type="number"
              step="1"
              min="1"
              placeholder="Critical Cutoff % (e.g. 150)"
              value={drlForm.critical_percentage}
              onChange={(e) => setDrlForm({ ...drlForm, critical_percentage: e.target.value })}
              className="min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm"
            />
            {drlForm.dlp_reference && (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs sm:col-span-2">
                <strong>Computed Thresholds:</strong>{" "}
                <span className="text-emerald-800">
                  Normal &le; {((Number(drlForm.ctdivol_reference || 0) * Number(drlForm.warning_percentage || 100)) / 100).toFixed(2)} mGy /{" "}
                  {((Number(drlForm.dlp_reference || 0) * Number(drlForm.warning_percentage || 100)) / 100).toFixed(2)} mGy·cm
                </span>{" "}
                |{" "}
                <span className="text-rose-800">
                  Critical &gt; {((Number(drlForm.ctdivol_reference || 0) * Number(drlForm.critical_percentage || 150)) / 100).toFixed(2)} mGy /{" "}
                  {((Number(drlForm.dlp_reference || 0) * Number(drlForm.critical_percentage || 150)) / 100).toFixed(2)} mGy·cm
                </span>
              </div>
            )}
            <input
              required
              placeholder="Reason for DRL change (logged in AuditLog)"
              value={drlForm.reason}
              onChange={(e) => setDrlForm({ ...drlForm, reason: e.target.value })}
              className="min-h-[42px] rounded-lg border border-slate-300 px-3 text-sm sm:col-span-2"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setDrlModal(false)} className="rounded-lg border px-4 py-2 text-sm">
              Cancel
            </button>
            <button type="submit" className="rounded-lg bg-[#1D6FA5] px-5 py-2 text-sm font-semibold text-white">
              Save DRL
            </button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}

