import { randomInt } from 'node:crypto';
import { z } from 'zod';
import candidates from './director-candidates.json' with { type: 'json' };
import type { Plan } from './director-plans.js';

// Tier is a conservative eligibility rule. Profile stays null until measured on hardware.
const entry = z.object({
  id: z.string().regex(/^[AR]\d{3}$/), asset: z.string().regex(/^\w+$/),
  profile: z.null(), enabled: z.literal(true), budget: z.union([z.literal(1), z.literal(2)]),
  playback: z.enum(['apparition', 'room', 'sound']),
}).strict().refine(e => e.id.startsWith('A') === (e.playback === 'apparition') &&
  (e.budget === 1) === (e.playback === 'sound'));
const all = z.array(entry).length(400).parse(candidates);
export const echoes = new Map(all.map(e => [e.id, e]));
if (echoes.size !== all.length || new Set(all.map(e => e.asset)).size !== all.length ||
    all.filter(e => e.playback === 'apparition').length !== 349 ||
    all.filter(e => e.playback === 'sound').length !== 14)
  throw new Error('Incomplete or duplicate HAUNT interactions');

// Scarecrow is a gaze game. Keep the attacking silhouettes out of this pilot.
export function permitted(id: string, scarecrow: boolean) {
  const e = echoes.get(id);
  return !!e && (!scarecrow || !/^(melee|arm|proj|grab)_|pounce|dive_bomb/.test(e.asset));
}

export type EchoCue = { id: string; atMs: number; budget: number };

// A short, rotating slate keeps the model's prompt bounded. A host override is
// an exact catalogue ID, never a resource path. It cannot bypass budget or STOP.
export function offerEchoes(used: Set<string>, override?: string, scarecrow = false) {
  const offer: string[] = [];
  if (override && permitted(override, scarecrow)) offer.push(override);
  const kinds = ['apparition', 'room', 'sound'] as const;
  const order = randomInt(4) ? kinds : [kinds[2], kinds[0], kinds[1]];
  for (const kind of order) {
    const pool = all.filter(e => e.playback === kind && permitted(e.id, scarecrow) && !offer.includes(e.id));
    let available = pool.filter(e => !used.has(e.id));
    if (!available.length) {
      for (const e of pool) used.delete(e.id);
      available = pool;
    }
    const count = Math.min(kind === 'apparition' ? 4 : 2, available.length);
    for (let i = 0; i < count; i++) {
      const index = randomInt(i, available.length);
      [available[i], available[index]] = [available[index]!, available[i]!];
      offer.push(available[i]!.id);
    }
  }
  return offer;
}

// At most one prepared room effect and two performances. The swarm has the
// first 12s. Leave space on both sides of every authored beat, including shadows.
export function scheduleEchoes(plan: Plan, offer: string[], preferred?: string): EchoCue[] {
  const result: EchoCue[] = [];
  const tier = plan.budget;
  let room = false, motions = 0, atMs = 13000;
  const order = preferred && offer.includes(preferred) ? [preferred, ...offer] : offer;
  for (const id of order) {
    const e = echoes.get(id);
    if (!e || e.budget > tier || result.some(c => c.id === id)) continue;
    if (e.playback === 'apparition') {
      if (motions >= (tier === 3 ? 2 : 1)) continue;
      motions++;
    } else {
      if (room) continue;
      room = true;
    }
    for (const b of plan.beats) if (Math.abs(b.atMs - atMs) < 4000) atMs = b.atMs + 4000;
    result.push({ id, atMs, budget: e.budget });
    atMs += 14000;
  }
  return result;
}
