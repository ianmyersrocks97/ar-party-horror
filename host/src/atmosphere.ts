// One light reading and one scare schedule for the whole room. Two phones pointed at a lamp and at a dark corner
// disagree, so the host takes the median. Scares are announced ahead of time in host time and every phone plays the
// same curve from the same start, which holds them together better than streaming 30 light values a second would.
import { z } from 'zod';

export const LightSampleSchema = z.object({
  /** 0 = black, 1 = bright. Phone cameras auto-expose, so this is a relative level and never real lux. */
  level: z.number().finite().min(0).max(1),
  colorTempK: z.number().finite().min(1000).max(20000),
}).strict();
export type LightSample = z.infer<typeof LightSampleSchema>;

export const ATMOSPHERE_EFFECTS = {
  // Flicker noise is capped at 3 changes a second on the phone (photosensitive players).
  flicker: { flickerIntensity: 0.35, blackoutFactor: 1, durationMs: 3000 },
  // Never fully black: players are walking around a real room.
  blackout: { flickerIntensity: 0, blackoutFactor: 0.2, durationMs: 4000 },
  surge: { flickerIntensity: 0.3, blackoutFactor: 0.55, durationMs: 3500 },
} as const;
export type AtmosphereEffect = keyof typeof ATMOSPHERE_EFFECTS;
export interface AtmosphereOverride {
  id: number; effect: AtmosphereEffect; flickerIntensity: number; blackoutFactor: number;
  startsAtMs: number; durationMs: number; seed: number;
}
export interface AtmosphereMessage {
  serverTimeMs: number; roomBaseline: number; roomColorTempK: number; fogDensity: number; override: AtmosphereOverride | null;
}

const WINDOW_MS = 3000;       // rolling window per phone
const LEAD_MS = 250;          // time for the slowest phone on the Wi-Fi to hear about a scare before it starts
const BROADCAST_MS = 500;
const FOG: Record<string, number> = { R1: 0.05, R2: 0.09, R3: 0.14 };

export function median(values: number[]): number {
  const v = [...values].sort((a, b) => a - b), mid = v.length >> 1;
  return v.length % 2 ? v[mid]! : (v[mid - 1]! + v[mid]!) / 2;
}

export function createAtmosphere(random: () => number = Math.random) {
  const phones = new Map<string, Array<LightSample & { t: number }>>();
  let baseline = 0.5, kelvin = 5000, phase = '', lastRound = '', override: AtmosphereOverride | null = null;
  let nextScareAt = 0, lastSentAt = -Infinity, nextId = 1, dirty = false;

  function trigger(effect: AtmosphereEffect, t: number): AtmosphereOverride | null {
    if (!(phase in FOG)) return null;
    override = { id: nextId++, effect, ...ATMOSPHERE_EFFECTS[effect], startsAtMs: t + LEAD_MS, seed: Math.floor(random() * 0x7fffffff) };
    nextScareAt = t + 40000 + 35000 * random();
    dirty = true;
    return override;
  }

  return {
    trigger,
    /** Room light 0..1 with a running blackout in it, or null while no phone has measured the room. */
    level(t: number): number | null {
      if (!phones.size) return null;
      const dark = override && t >= override.startsAtMs && t <= override.startsAtMs + override.durationMs;
      return baseline * (dark ? override!.blackoutFactor : 1);
    },
    report(phoneId: string, sample: LightSample, t: number): void {
      const kept = (phones.get(phoneId) ?? []).filter((s) => t - s.t <= WINDOW_MS).slice(-31);
      kept.push({ ...sample, t });
      phones.set(phoneId, kept);
    },
    /** Returns a message when the phones need one. `playPhase` is '' outside a running round, which cancels any scare. */
    tick(playPhase: string, t: number): AtmosphereMessage | null {
      if (playPhase !== phase) {
        phase = playPhase;
        dirty = true;
        if (!(phase in FOG)) override = null;
        else if (phase !== lastRound) trigger('blackout', t);
        else nextScareAt = Math.max(nextScareAt, t + 10000); // coming back from a pause: never straight into a scare
        if (phase) lastRound = phase;
      }
      if (override && t > override.startsAtMs + override.durationMs) { override = null; dirty = true; }
      if (!override && phase in FOG && t >= nextScareAt) trigger((['flicker', 'flicker', 'blackout', 'surge'] as const)[Math.floor(random() * 4)]!, t);

      for (const [id, samples] of phones) if (t - samples.at(-1)!.t > WINDOW_MS) phones.delete(id);
      if (phones.size) {
        baseline = median([...phones.values()].map((s) => median(s.map((x) => x.level))));
        kelvin = median([...phones.values()].map((s) => median(s.map((x) => x.colorTempK))));
      }
      if (!dirty && t - lastSentAt < BROADCAST_MS) return null;
      dirty = false;
      lastSentAt = t;
      return { serverTimeMs: t, roomBaseline: Math.round(baseline * 1000) / 1000, roomColorTempK: Math.round(kelvin), fogDensity: FOG[phase] ?? 0, override };
    },
  };
}
