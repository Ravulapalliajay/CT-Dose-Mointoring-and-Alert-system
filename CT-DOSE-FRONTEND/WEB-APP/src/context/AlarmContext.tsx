import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import api from "../services/api";
import { AudioAlarmSettings, DoseAlert } from "../types";
import {
  isAudioContextUnlocked,
  playCriticalAlarmPulse,
  playHighPriorityTone,
  playWarningChime,
  speakVoiceAnnouncement,
  stopVoiceAnnouncements,
  unlockAudioContext,
} from "../utils/audioAlarm";

const DEFAULT_AUDIO_CFG: AudioAlarmSettings = {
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
};

interface AlarmContextValue {
  config: AudioAlarmSettings;
  activeAlerts: DoseAlert[];
  criticalAlerts: DoseAlert[];
  highPriorityAlerts: DoseAlert[];
  warningAlerts: DoseAlert[];
  criticalCount: number;
  highPriorityCount: number;
  warningCount: number;
  muted: boolean;
  snoozedUntil: number | null;
  audioUnlocked: boolean;
  isRinging: boolean;
  isHighPriorityRinging: boolean;
  emergencyAlert: DoseAlert | null;
  lastError: string;
  enableAudio: () => Promise<boolean>;
  toggleMute: () => Promise<void>;
  snoozeAll: (minutes?: number) => Promise<void>;
  acknowledgeAlert: (alertId: number) => Promise<void>;
  escalateNow: (alertId: number) => Promise<void>;
  dismissEmergencyScreen: (alertId: number) => void;
  openEmergencyScreen: () => void;
  testSound: (severity: "WARNING" | "HIGH_PRIORITY" | "CRITICAL" | "VOICE") => Promise<boolean>;
  refreshAlarms: () => Promise<void>;
}

const AlarmContext = createContext<AlarmContextValue | undefined>(undefined);

export function AlarmProvider({ children }: { children: React.ReactNode }) {
  const [config, setConfig] = useState<AudioAlarmSettings>(DEFAULT_AUDIO_CFG);
  const [activeAlerts, setActiveAlerts] = useState<DoseAlert[]>([]);
  const [muted, setMuted] = useState(false);
  const [snoozedUntil, setSnoozedUntil] = useState<number | null>(null);
  const [audioUnlocked, setAudioUnlocked] = useState<boolean>(() => isAudioContextUnlocked());
  const [dismissedEmergencyIds, setDismissedEmergencyIds] = useState<number[]>([]);
  const [lastError, setLastError] = useState("");

  // Deduplication sets so continuous polling never replays duplicate warning tones or voice bursts.
  const playedWarningIdsRef = useRef<Set<number>>(new Set());
  const playedHighPriorityInitialIdsRef = useRef<Set<number>>(new Set());
  const playedCriticalInitialIdsRef = useRef<Set<number>>(new Set());
  const escalatedCheckAtRef = useRef<number>(0);
  const initializedRef = useRef(false);

  const criticalAlerts = useMemo(
    () => activeAlerts.filter((a) => a.category === "CRITICAL"),
    [activeAlerts]
  );
  const highPriorityAlerts = useMemo(
    () => activeAlerts.filter((a) => a.category === "HIGH_PRIORITY"),
    [activeAlerts]
  );
  const warningAlerts = useMemo(
    () => activeAlerts.filter((a) => a.category === "WARNING"),
    [activeAlerts]
  );

  const isSnoozed = Boolean(snoozedUntil && Date.now() < snoozedUntil);
  const isRinging =
    config.enabled &&
    !muted &&
    !isSnoozed &&
    config.play_on_critical &&
    criticalAlerts.length > 0;
  const isHighPriorityRinging =
    config.enabled &&
    !muted &&
    !isSnoozed &&
    config.play_on_high_priority &&
    !isRinging &&
    highPriorityAlerts.length > 0;

  const emergencyAlert = useMemo(
    () => criticalAlerts.find((c) => !dismissedEmergencyIds.includes(c.id)) || null,
    [criticalAlerts, dismissedEmergencyIds]
  );

  const enableAudio = useCallback(async () => {
    const ok = await unlockAudioContext();
    setAudioUnlocked(ok);
    return ok;
  }, []);

  useEffect(() => {
    const onInteract = async () => {
      const ok = await unlockAudioContext();
      if (ok) {
        setAudioUnlocked(true);
      }
    };
    window.addEventListener("pointerdown", onInteract, { passive: true });
    window.addEventListener("keydown", onInteract, { passive: true });
    return () => {
      window.removeEventListener("pointerdown", onInteract);
      window.removeEventListener("keydown", onInteract);
    };
  }, []);

  const refreshAlarms = useCallback(async () => {
    try {
      const res = await api.get("/alerts/alarm-config/");
      const cfg: AudioAlarmSettings = {
        ...DEFAULT_AUDIO_CFG,
        ...(res.data?.audio_alarm_settings || {}),
      };
      const alerts: DoseAlert[] = res.data?.active_alerts || [];
      const overdueCount: number = res.data?.overdue_escalation_count || 0;
      setConfig(cfg);
      setActiveAlerts(alerts);

      // Automatically trigger backend escalation when unacknowledged alerts exceed escalation timeout.
      if (overdueCount > 0 && Date.now() - escalatedCheckAtRef.current > 15000) {
        escalatedCheckAtRef.current = Date.now();
        api
          .post("/alerts/check-escalations/", {})
          .then((eRes) => {
            if ((eRes.data?.escalated_count || 0) > 0) {
              api.get("/alerts/alarm-config/").then((r2) => {
                setActiveAlerts(r2.data?.active_alerts || []);
              });
            }
          })
          .catch(() => {});
      }

      const currentlySnoozed = Boolean(snoozedUntil && Date.now() < snoozedUntil);
      const canPlay = cfg.enabled && !muted && !currentlySnoozed;

      if (!initializedRef.current) {
        // Seed existing warning IDs on first mount so page load does not replay historical warning chimes.
        alerts.forEach((a) => {
          if (a.category === "WARNING") playedWarningIdsRef.current.add(a.id);
        });
        initializedRef.current = true;
      }

      if (canPlay) {
        // 1. RED – CRITICAL: Emergency siren + voice announcement
        const newCriticals = alerts.filter(
          (a) => a.category === "CRITICAL" && !playedCriticalInitialIdsRef.current.has(a.id)
        );
        if (newCriticals.length > 0 && cfg.play_on_critical) {
          newCriticals.forEach((c) => playedCriticalInitialIdsRef.current.add(c.id));
          const topCrit = newCriticals[0];
          const played = await playCriticalAlarmPulse(cfg.volume);
          if (played) setAudioUnlocked(true);
          if (cfg.voice_announcements_enabled) {
            speakVoiceAnnouncement(
              `Critical CT dose alert. Patient ${topCrit.patient_code}. Scanner ${
                topCrit.scanner_code || topCrit.scanner_name || "CT"
              }. Immediate review required.`,
              cfg.volume
            );
          }
          api
            .post(`/alerts/${topCrit.id}/alarm-event/`, {
              event_type: "CRITICAL_PLAYED",
              details: `Critical emergency siren & voice alert triggered for ${topCrit.alert_id}.`,
            })
            .catch(() => {});
        }

        // 2. ORANGE – HIGH PRIORITY: Warning tone + voice announcement
        const newHigh = alerts.filter(
          (a) =>
            a.category === "HIGH_PRIORITY" &&
            !playedHighPriorityInitialIdsRef.current.has(a.id)
        );
        if (newHigh.length > 0 && cfg.play_on_high_priority) {
          newHigh.forEach((h) => playedHighPriorityInitialIdsRef.current.add(h.id));
          const topHp = newHigh[0];
          const played = await playHighPriorityTone(cfg.volume);
          if (played) setAudioUnlocked(true);
          if (cfg.voice_announcements_enabled && newCriticals.length === 0) {
            speakVoiceAnnouncement(
              "High priority. Please review the CT scan record.",
              cfg.volume
            );
          }
          api
            .post(`/alerts/${topHp.id}/alarm-event/`, {
              event_type: "HIGH_PRIORITY_PLAYED",
              details: `High-priority alarm tone & voice triggered for ${topHp.alert_id}.`,
            })
            .catch(() => {});
        }

        // 3. YELLOW – WARNING: Two short electronic beeps once per event
        const newWarnings = alerts.filter(
          (a) => a.category === "WARNING" && !playedWarningIdsRef.current.has(a.id)
        );
        if (newWarnings.length > 0 && cfg.play_on_warning) {
          newWarnings.forEach((w) => playedWarningIdsRef.current.add(w.id));
          const topW = newWarnings[0];
          const played = await playWarningChime(cfg.volume);
          if (played) setAudioUnlocked(true);
          api
            .post(`/alerts/${topW.id}/alarm-event/`, {
              event_type: "WARNING_PLAYED",
              details: `Two short warning beeps played for ${topW.alert_id}.`,
            })
            .catch(() => {});
        }
      }
    } catch {
      // Non-blocking poll
    }
  }, [muted, snoozedUntil]);

  useEffect(() => {
    refreshAlarms();
    const poll = setInterval(refreshAlarms, 10000);
    return () => clearInterval(poll);
  }, [refreshAlarms]);

  // Repeat RED emergency siren + voice reminder until acknowledged, muted, or snoozed.
  useEffect(() => {
    if (!isRinging) return;
    const intervalMs = Math.max(2000, (config.critical_repeat_seconds || 4) * 1000);
    let ticks = 0;
    const timer = setInterval(async () => {
      ticks += 1;
      const ok = await playCriticalAlarmPulse(config.volume);
      if (ok) setAudioUnlocked(true);
      if (config.voice_announcements_enabled && ticks % 3 === 0 && criticalAlerts[0]) {
        const c = criticalAlerts[0];
        speakVoiceAnnouncement(
          `Critical CT dose alert. Patient ${c.patient_code}. Scanner ${
            c.scanner_code || c.scanner_name || "CT"
          }. Immediate review required.`,
          config.volume
        );
      }
    }, intervalMs);
    return () => clearInterval(timer);
  }, [isRinging, config.critical_repeat_seconds, config.volume, config.voice_announcements_enabled, criticalAlerts]);

  // Repeat ORANGE high-priority warning tone until acknowledged, muted, or snoozed.
  useEffect(() => {
    if (!isHighPriorityRinging) return;
    const intervalMs = Math.max(3000, (config.high_priority_repeat_seconds || 8) * 1000);
    const timer = setInterval(async () => {
      const ok = await playHighPriorityTone(config.volume);
      if (ok) setAudioUnlocked(true);
    }, intervalMs);
    return () => clearInterval(timer);
  }, [isHighPriorityRinging, config.high_priority_repeat_seconds, config.volume]);

  useEffect(() => {
    if (!snoozedUntil) return;
    const remaining = snoozedUntil - Date.now();
    if (remaining <= 0) {
      setSnoozedUntil(null);
      return;
    }
    const timer = setTimeout(() => setSnoozedUntil(null), remaining + 100);
    return () => clearTimeout(timer);
  }, [snoozedUntil]);

  const toggleMute = useCallback(async () => {
    const nextMuted = !muted;
    setMuted(nextMuted);
    if (nextMuted) stopVoiceAnnouncements();
    setLastError("");
    const primary = criticalAlerts[0] || highPriorityAlerts[0] || activeAlerts[0];
    if (primary) {
      try {
        await api.post(`/alerts/${primary.id}/alarm-event/`, {
          event_type: nextMuted ? "MUTED" : "UNMUTED",
          details: nextMuted
            ? "Audio alarm muted by staff (visual alert preserved)."
            : "Audio alarm unmuted by staff.",
        });
      } catch {
        // Ignore if viewer lacks write permission
      }
    }
  }, [muted, criticalAlerts, highPriorityAlerts, activeAlerts]);

  const snoozeAll = useCallback(
    async (minutes?: number) => {
      const mins = minutes || config.snooze_minutes || 5;
      setSnoozedUntil(Date.now() + mins * 60 * 1000);
      stopVoiceAnnouncements();
      setLastError("");
      const primary = criticalAlerts[0] || highPriorityAlerts[0] || activeAlerts[0];
      if (primary) {
        try {
          await api.post(`/alerts/${primary.id}/alarm-event/`, {
            event_type: "SNOOZED",
            snooze_minutes: mins,
            details: `Audio alarm snoozed for ${mins} minutes.`,
          });
        } catch {
          // Ignore if viewer lacks write permission
        }
      }
    },
    [config.snooze_minutes, criticalAlerts, highPriorityAlerts, activeAlerts]
  );

  const acknowledgeAlert = useCallback(
    async (alertId: number) => {
      setLastError("");
      stopVoiceAnnouncements();
      try {
        await api.patch(`/alerts/${alertId}/acknowledge/`, {
          notes: "Acknowledged via Multi-Level Alarm Interface.",
        });
        await refreshAlarms();
      } catch (err: any) {
        setLastError(err.response?.data?.detail || "Could not acknowledge alert.");
      }
    },
    [refreshAlarms]
  );

  const escalateNow = useCallback(
    async (alertId: number) => {
      setLastError("");
      try {
        await api.post(`/alerts/${alertId}/escalate/`, {
          reason: "Manual supervisor escalation triggered from clinical alarm panel.",
        });
        await refreshAlarms();
      } catch (err: any) {
        setLastError(err.response?.data?.detail || "Could not escalate alert.");
      }
    },
    [refreshAlarms]
  );

  const dismissEmergencyScreen = useCallback((alertId: number) => {
    setDismissedEmergencyIds((prev) =>
      prev.includes(alertId) ? prev : [...prev, alertId]
    );
  }, []);

  const openEmergencyScreen = useCallback(() => {
    setDismissedEmergencyIds([]);
  }, []);

  const testSound = useCallback(
    async (severity: "WARNING" | "HIGH_PRIORITY" | "CRITICAL" | "VOICE") => {
      const unlocked = await unlockAudioContext();
      setAudioUnlocked(unlocked);
      let played = false;
      if (severity === "CRITICAL") {
        played = await playCriticalAlarmPulse(config.volume);
        if (config.voice_announcements_enabled) {
          speakVoiceAnnouncement(
            "Critical CT dose alert. Patient CT005. Scanner CT02. Immediate review required.",
            config.volume
          );
        }
      } else if (severity === "HIGH_PRIORITY") {
        played = await playHighPriorityTone(config.volume);
        if (config.voice_announcements_enabled) {
          speakVoiceAnnouncement(
            "High priority. Please review the CT scan record.",
            config.volume
          );
        }
      } else if (severity === "VOICE") {
        played = speakVoiceAnnouncement(
          "Warning. CT dose reference level exceeded.",
          config.volume
        );
      } else {
        played = await playWarningChime(config.volume);
      }
      try {
        await api.post("/alerts/test-alarm/", { severity });
      } catch {
        // Optional audit logging if clinical role
      }
      return played;
    },
    [config.volume, config.voice_announcements_enabled]
  );

  return (
    <AlarmContext.Provider
      value={{
        config,
        activeAlerts,
        criticalAlerts,
        highPriorityAlerts,
        warningAlerts,
        criticalCount: criticalAlerts.length,
        highPriorityCount: highPriorityAlerts.length,
        warningCount: warningAlerts.length,
        muted,
        snoozedUntil,
        audioUnlocked,
        isRinging,
        isHighPriorityRinging,
        emergencyAlert,
        lastError,
        enableAudio,
        toggleMute,
        snoozeAll,
        acknowledgeAlert,
        escalateNow,
        dismissEmergencyScreen,
        openEmergencyScreen,
        testSound,
        refreshAlarms,
      }}
    >
      {children}
    </AlarmContext.Provider>
  );
}

export function useAlarm() {
  const ctx = useContext(AlarmContext);
  if (!ctx) throw new Error("useAlarm must be used within AlarmProvider");
  return ctx;
}
