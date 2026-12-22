// Web Audio API synthesizer for CT DoseGuard Smart Audio Alarms.
// Handles browser autoplay restrictions gracefully by unlocking AudioContext
// after the first user interaction.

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
  type: OscillatorType = "sine"
) {
  const now = ctx.currentTime + startOffsetSec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const clampedVol = Math.max(0.01, Math.min(1, volume)) * 0.35;

  osc.type = type;
  osc.frequency.setValueAtTime(freqHz, now);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(clampedVol, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(now);
  osc.stop(now + durationSec + 0.02);
}

/** Green – Normal dose: silent (no audio alarm). */
export function playNormalDoseSilence(): void {
  // Intentionally silent per radiation dose monitoring rules.
}

/** Yellow – Warning dose: short dual-tone chime. */
export async function playWarningChime(volume = 0.75): Promise<boolean> {
  const ready = await unlockAudioContext();
  const ctx = getAudioContext();
  if (!ready || !ctx) return false;

  scheduleTone(ctx, 660, 0, 0.16, volume, "triangle");
  scheduleTone(ctx, 880, 0.18, 0.22, volume, "triangle");
  return true;
}

/** Red – Critical dose: urgent triple-pulse hospital alarm. */
export async function playCriticalAlarmPulse(volume = 0.85): Promise<boolean> {
  const ready = await unlockAudioContext();
  const ctx = getAudioContext();
  if (!ready || !ctx) return false;

  scheduleTone(ctx, 987.77, 0.0, 0.16, volume, "sawtooth");
  scheduleTone(ctx, 1174.66, 0.2, 0.16, volume, "sawtooth");
  scheduleTone(ctx, 987.77, 0.4, 0.22, volume, "sawtooth");
  return true;
}
