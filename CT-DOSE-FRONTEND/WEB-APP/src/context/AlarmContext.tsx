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
  playWarningChime,
  unlockAudioContext,
} from "../utils/audioAlarm";

const DEFAULT_AUDIO_CFG: AudioAlarmSettings = {
  enabled: true,
  volume: 0.75,
  play_on_warning: true,
  play_on_critical: true,
  critical_repeat_seconds: 4,
  snooze_minutes: 5,
};

interface AlarmContextValue {
  config: AudioAlarmSettings;
  activeAlerts: DoseAlert[];
  criticalAlerts: DoseAlert[];
  warningAlerts: DoseAlert[];
  criticalCount: number;
  warningCount: number;
  muted: boolean;
  snoozedUntil: number | null;
  audioUnlocked: boolean;
  isRinging: boolean;
  lastError: string;
  enableAudio: () => Promise<boolean>;
  toggleMute: () => Promise<void>;
  snoozeAll: (minutes?: number) => Promise<void>;
  acknowledgeAlert: (alertId: number) => Promise<void>;
  testSound: (severity: "WARNING" | "CRITICAL") => Promise<boolean>;
  refreshAlarms: () => Promise<void>;
}

const AlarmContext = createContext<AlarmContextValue | undefined>(undefined);

export function AlarmProvider({ children }: { children: React.ReactNode }) {
  const [config, setConfig] = useState<AudioAlarmSettings>(DEFAULT_AUDIO_CFG);
  const [activeAlerts, setActiveAlerts] = useState<DoseAlert[]>([]);
  const [muted, setMuted] = useState(false);
  const [snoozedUntil, setSnoozedUntil] = useState<number | null>(null);
  const [audioUnlocked, setAudioUnlocked] = useState<boolean>(() => isAudioContextUnlocked());
  const [lastError, setLastError] = useState("");

  // Track which alert IDs have already emitted their initial notification sound so we avoid duplicate warning chimes.
  const playedWarningIdsRef = useRef<Set<number>>(new Set());
  const playedCriticalInitialIdsRef = useRef<Set<number>>(new Set());
  const initializedRef = useRef(false);

  const criticalAlerts = useMemo(
    () => activeAlerts.filter((a) => a.category === "CRITICAL"),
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

  const enableAudio = useCallback(async () => {
    const ok = await unlockAudioContext();
    setAudioUnlocked(ok);
    return ok;
  }, []);

  // Unlock Web Audio API on first user click or keydown to respect browser autoplay policies.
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
      setConfig(cfg);
      setActiveAlerts(alerts);

      const currentlySnoozed = Boolean(snoozedUntil && Date.now() < snoozedUntil);
      const canPlay = cfg.enabled && !muted && !currentlySnoozed;

      if (!initializedRef.current) {
        // Seed already-existing alerts on first load so opening the portal does not replay old warning chimes.
        alerts.forEach((a) => {
          if (a.category === "WARNING") playedWarningIdsRef.current.add(a.id);
        });
        initializedRef.current = true;
      }

      if (canPlay) {
        const newWarnings = alerts.filter(
          (a) => a.category === "WARNING" && !playedWarningIdsRef.current.has(a.id)
        );
        if (newWarnings.length > 0 && cfg.play_on_warning) {
          newWarnings.forEach((w) => playedWarningIdsRef.current.add(w.id));
          const played = await playWarningChime(cfg.volume);
          if (played) {
            setAudioUnlocked(true);
            api
              .post(`/alerts/${newWarnings[0].id}/alarm-event/`, {
                event_type: "WARNING_PLAYED",
                details: `Short warning chime played for ${newWarnings[0].alert_id}.`,
              })
              .catch(() => {});
          }
        }

        const newCriticals = alerts.filter(
          (a) => a.category === "CRITICAL" && !playedCriticalInitialIdsRef.current.has(a.id)
        );
        if (newCriticals.length > 0 && cfg.play_on_critical) {
          newCriticals.forEach((c) => playedCriticalInitialIdsRef.current.add(c.id));
          const played = await playCriticalAlarmPulse(cfg.volume);
          if (played) {
            setAudioUnlocked(true);
            api
              .post(`/alerts/${newCriticals[0].id}/alarm-event/`, {
                event_type: "CRITICAL_PLAYED",
                details: `Critical repeating alarm initiated for ${newCriticals[0].alert_id}.`,
              })
              .catch(() => {});
          }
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

  // Repeat critical alarm until acknowledged, muted, or snoozed.
  useEffect(() => {
    if (!isRinging) return;
    const intervalMs = Math.max(2000, (config.critical_repeat_seconds || 4) * 1000);
    const timer = setInterval(async () => {
      const ok = await playCriticalAlarmPulse(config.volume);
      if (ok) setAudioUnlocked(true);
    }, intervalMs);
    return () => clearInterval(timer);
  }, [isRinging, config.critical_repeat_seconds, config.volume]);

  // Expire snooze automatically when timer ends.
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
    setLastError("");
    const primary = criticalAlerts[0] || activeAlerts[0];
    if (primary) {
      try {
        await api.post(`/alerts/${primary.id}/alarm-event/`, {
          event_type: nextMuted ? "MUTED" : "UNMUTED",
          details: nextMuted
            ? "Audio alarm muted by staff (visual alert preserved)."
            : "Audio alarm unmuted by staff.",
        });
      } catch {
        // Ignore if viewer lacks clinical write permission
      }
    }
  }, [muted, criticalAlerts, activeAlerts]);

  const snoozeAll = useCallback(
    async (minutes?: number) => {
      const mins = minutes || config.snooze_minutes || 5;
      setSnoozedUntil(Date.now() + mins * 60 * 1000);
      setLastError("");
      const primary = criticalAlerts[0] || activeAlerts[0];
      if (primary) {
        try {
          await api.post(`/alerts/${primary.id}/alarm-event/`, {
            event_type: "SNOOZED",
            snooze_minutes: mins,
            details: `Audio alarm snoozed for ${mins} minutes.`,
          });
        } catch {
          // Ignore if viewer lacks clinical write permission
        }
      }
    },
    [config.snooze_minutes, criticalAlerts, activeAlerts]
  );

  const acknowledgeAlert = useCallback(
    async (alertId: number) => {
      setLastError("");
      try {
        await api.patch(`/alerts/${alertId}/acknowledge/`, {
          notes: "Acknowledged via Smart Audio Alarm bar.",
        });
        await refreshAlarms();
      } catch (err: any) {
        setLastError(err.response?.data?.detail || "Could not acknowledge alert.");
      }
    },
    [refreshAlarms]
  );

  const testSound = useCallback(
    async (severity: "WARNING" | "CRITICAL") => {
      const unlocked = await unlockAudioContext();
      setAudioUnlocked(unlocked);
      const played =
        severity === "CRITICAL"
          ? await playCriticalAlarmPulse(config.volume)
          : await playWarningChime(config.volume);
      try {
        await api.post("/alerts/test-alarm/", { severity });
      } catch {
        // Optional audit logging if clinical role
      }
      return played;
    },
    [config.volume]
  );

  return (
    <AlarmContext.Provider
      value={{
        config,
        activeAlerts,
        criticalAlerts,
        warningAlerts,
        criticalCount: criticalAlerts.length,
        warningCount: warningAlerts.length,
        muted,
        snoozedUntil,
        audioUnlocked,
        isRinging,
        lastError,
        enableAudio,
        toggleMute,
        snoozeAll,
        acknowledgeAlert,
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
