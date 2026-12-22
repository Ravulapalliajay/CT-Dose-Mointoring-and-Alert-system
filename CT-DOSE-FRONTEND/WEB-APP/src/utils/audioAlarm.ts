// Multi-Level Web Audio API synthesizer + Browser Speech Synthesis for CT DoseGuard.
// Levels:
//   GREEN  (NORMAL)        -> Silent
//   YELLOW (WARNING)       -> Two short electronic beeps
//   ORANGE (HIGH_PRIORITY) -> Repeating warning tone + voice announcement
//   RED    (CRITICAL)      -> Repeating emergency-style siren + voice announcement

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === "closed") {
    sharedAudioCtx = new Ctx();
  }
  return sharedAudioCtx;
}

export async function unlockAudioContext(): Promise<boolean> {
  const ctx = getAudioContext();
  if (!ctx) return false;
  if (ctx.state === "suspended") {
    try {
      await ctx.resume();
    } catch {
      return false;
    }
  }
  return ctx.state === "running";
}

export function isAudioContextUnlocked(): boolean {
  if (!sharedAudioCtx) return false;
  return sharedAudioCtx.state === "running";
}

function scheduleTone(
  ctx: AudioContext,
  freqHz: number,
  startOffsetSec: number,
  durationSec: number,
  volume: number,
  type: OscillatorType = "sine",
  endFreqHz?: number
) {
  const now = ctx.currentTime + startOffsetSec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const clampedVol = Math.max(0.01, Math.min(1, volume)) * 0.35;

  osc.type = type;
  osc.frequency.setValueAtTime(freqHz, now);
  if (endFreqHz !== undefined) {
    osc.frequency.linearRampToValueAtTime(endFreqHz, now + durationSec);
  }

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(clampedVol, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(now);
  osc.stop(now + durationSec + 0.02);
}

/** GREEN – NORMAL: silent (no alarm). */
export function playNormalDoseSilence(): void {
  // Intentionally silent.
}

/** YELLOW – WARNING: Two short electronic beeps. */
export async function playWarningChime(volume = 0.75): Promise<boolean> {
  const ready = await unlockAudioContext();
  const ctx = getAudioContext();
  if (!ready || !ctx) return false;

  scheduleTone(ctx, 880, 0.0, 0.11, volume, "square");
  scheduleTone(ctx, 880, 0.16, 0.11, volume, "square");
  return true;
}

/** ORANGE – HIGH_PRIORITY: Repeating dual-pitch warning tone. */
export async function playHighPriorityTone(volume = 0.8): Promise<boolean> {
  const ready = await unlockAudioContext();
  const ctx = getAudioContext();
  if (!ready || !ctx) return false;

  scheduleTone(ctx, 698.46, 0.0, 0.18, volume, "triangle");
  scheduleTone(ctx, 932.33, 0.22, 0.2, volume, "triangle");
  scheduleTone(ctx, 698.46, 0.46, 0.18, volume, "triangle");
  return true;
}

/** RED – CRITICAL: Repeating emergency-style siren. */
export async function playCriticalAlarmPulse(volume = 0.9): Promise<boolean> {
  const ready = await unlockAudioContext();
  const ctx = getAudioContext();
  if (!ready || !ctx) return false;

  scheduleTone(ctx, 760, 0.0, 0.28, volume, "sawtooth", 1220);
  scheduleTone(ctx, 1220, 0.3, 0.28, volume, "sawtooth", 760);
  scheduleTone(ctx, 760, 0.62, 0.28, volume, "sawtooth", 1220);
  return true;
}

/** Browser Speech Synthesis for Smart Voice Announcements. */
export function speakVoiceAnnouncement(text: string, volume = 0.85): boolean {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    return false;
  }
  if (typeof SpeechSynthesisUtterance === "undefined") {
    return false;
  }
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.volume = Math.max(0, Math.min(1, volume));
    utterance.rate = 0.98;
    utterance.pitch = 1.0;
    utterance.lang = "en-US";
    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    return false;
  }
}

export function stopVoiceAnnouncements(): void {
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore synthesis cancel errors
    }
  }
}
