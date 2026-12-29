import { randomInt } from 'node:crypto';
import { z } from 'zod';
import { themes, isHaunt, privateVoices } from './haunt-themes.js';
import type { HauntType } from './unified-haunt.js';
import { caseConstraints, caseProps, caseRecipe } from './investigation.js';
import { echoes } from './echoes.js';
export const directorInventory = new Map([...echoes].map(([id, e]) => [id, e.asset]));

const context = z.object({
  haunt: z.custom<HauntType>(isHaunt),
  round: z.enum(['R1', 'R2', 'R3']),
  previous: z.array(z.string()),
  pressure: z.union([z.literal(0), z.literal(1), z.literal(2)]),
  tv: z.boolean(),
});
export type Context = z.infer<typeof context>;

const beat = z.object({
  effect: z.enum(['knock', 'footsteps', 'whisper', 'shadow']),
  atMs: z.number().int().min(5000).max(25000),
}).strict();
export type Beat = z.infer<typeof beat>;
export type Plan = {
  id: string;
  beats: Beat[];
  budget: 0 | 1 | 2 | 3;
  swarmLimit: 0 | 50 | 100 | 200;
};

// These relative tiers are pilot limits. Audio alone works even without a tracked TV.
function scene(id: string, budget: 1 | 2 | 3, ...cues: [number, Beat['effect']][]): Plan {
  const beats = cues.map(([atMs, effect]) => beat.parse({ atMs, effect }));
  if (beats.length !== budget + 1 ||
      beats.some((b, i) => i > 0 && b.atMs - beats[i - 1]!.atMs < 3000) ||
      beats.filter(b => b.effect === 'shadow').length !== (budget === 1 ? 0 : 1)) {
    throw new Error('Invalid director scene: ' + id);
  }
  return { id, beats, budget, swarmLimit: budget === 3 ? 200 : budget === 2 ? 100 : 50 };
}

const originals = {
  werewolf: [
    scene('porch', 1, [7800, 'footsteps'], [18300, 'knock']),
    scene('lost-voice', 1, [9100, 'whisper'], [20100, 'footsteps']),
    scene('visitor', 2, [6100, 'knock'], [13800, 'shadow'], [19700, 'footsteps']),
    scene('wolf-trail', 2, [7400, 'footsteps'], [11900, 'whisper'], [20500, 'shadow']),
    scene('pursuit', 3, [5700, 'footsteps'], [9900, 'knock'], [13900, 'shadow'], [18700, 'footsteps']),
    scene('threshold', 3, [6200, 'whisper'], [11100, 'footsteps'], [15400, 'shadow'], [21600, 'knock']),
  ],
  scarecrow: [
    scene('hayloft', 1, [8700, 'knock'], [19900, 'whisper']),
    scene('straw-rustle', 1, [6700, 'whisper'], [17400, 'knock']),
    scene('weathercock', 2, [8600, 'whisper'], [13900, 'shadow'], [21500, 'knock']),
    scene('empty-post', 2, [6600, 'knock'], [14700, 'footsteps'], [23100, 'shadow']),
    scene('field-watch', 3, [7100, 'knock'], [10900, 'knock'], [16200, 'shadow'], [20400, 'whisper']),
    scene('harvest', 3, [5900, 'footsteps'], [13100, 'shadow'], [16900, 'whisper'], [23800, 'knock']),
  ],
};

// Two arrangements per tier. Reuse the reviewed beat timings and vary the
// lead sound, answer and cadence to match the setting.
function arrangements(haunt: HauntType) {
  if (haunt === 'werewolf' || haunt === 'scarecrow') return originals[haunt];
  const { name, lead } = themes[haunt];
  const reply = lead === 'knock' ? 'footsteps' : 'knock';
  const tail = lead === 'whisper' ? 'footsteps' : 'whisper';
  return [
    scene(name + '-near', 1, [7200, lead], [18300, reply]),
    scene(name + '-far', 1, [8900, tail], [17100, lead]),
    scene(name + '-trace', 2, [6100, lead], [13800, 'shadow'], [19700, tail]),
    scene(name + '-return', 2, [7400, reply], [11900, lead], [20500, 'shadow']),
    scene(name + '-rise', 3, [5700, lead], [9900, reply], [13900, 'shadow'], [18700, lead]),
    scene(name + '-fall', 3, [6200, tail], [11100, lead], [15400, 'shadow'], [21600, reply]),
  ];
}
const catalog = new Map(Object.keys(themes).filter(isHaunt).map(h => [h, arrangements(h)]));

const quiet = (): Plan => ({ id: 'quiet', beats: [], budget: 0, swarmLimit: 0 });

/** Independent copies so a prepared snapshot cannot modify the next scene. */
export function optionsFor(ctx: Context): Plan[] {
  const parsed = context.safeParse(ctx);
  if (!parsed.success) return [quiet()];
  const { haunt, round, pressure, previous, tv } = parsed.data;
  const candidates = catalog.get(haunt)!.filter(p => p.budget <= 3 - pressure && p.id !== previous.at(-1));
  // Different first choices between rounds. Prefer an unused scene within a tier.
  if (round === 'R2') candidates.reverse();
  candidates.sort((a, b) => b.budget - a.budget ||
    Number(previous.includes(a.id)) - Number(previous.includes(b.id)));
  const plans: Plan[] = candidates.map(p => ({
    ...p, beats: p.beats.map(b => ({ ...b, effect: privateVoices(haunt) && b.effect !== 'shadow' ? 'footsteps' : b.effect })), swarmLimit: tv ? p.swarmLimit : 0,
  }));
  return [...plans, quiet()];
}

/** Re-resolve even a previously validated model answer against the current room. */
export function selectPlan(ctx: Context, suggestion: string | undefined, maxBudget: number): Plan {
  if (!Number.isInteger(maxBudget) || maxBudget < 1 || maxBudget > 3) return quiet();
  const available = optionsFor(ctx).filter(p => p.budget <= maxBudget);
  return available.find(p => p.id === suggestion) ?? available[0]!;
}

const reply = z.object({ done: z.literal(true), message: z.object({ content: z.string() }) });
const choice = z.object({ id: z.string() }).strict();

async function readReply(response: Response): Promise<unknown> {
  const reader = response.body?.getReader();
  if (!reader) return;
  const data = Buffer.alloc(8192);
  let size = 0;
  try {
    if (!response.ok) return;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      if (size + value.byteLength > data.length) return;
      data.set(value, size);
      size += value.byteLength;
    }
    const envelope = reply.parse(JSON.parse(data.toString('utf8', 0, size)));
    return JSON.parse(envelope.message.content);
  } finally {
    await reader.cancel();
  }
}

// All three tasks share the same local-only transport and resource limits.
async function generate(signal: AbortSignal, properties: Record<string, unknown>, instructions: string,
  input: object, creative = false): Promise<unknown> {
  const model = process.env.HAUNT_DIRECTOR_MODEL?.trim();
  const port = process.env.HAUNT_DIRECTOR_PORT ?? '11434';
  if (signal.aborted || !model || !/^[a-z0-9_.-]+(:[a-z0-9_.-]+)?$/i.test(model) ||
      /cloud/i.test(model) || !/^[1-9]\d{0,4}$/.test(port) || Number(port) > 65535) return;
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(18000)]);
  try {
    const response = await fetch('http://127.0.0.1:' + port + '/api/chat', {
      method: 'POST', signal: deadline, redirect: 'error',
      headers: { 'content-type': 'application/json', 'accept-encoding': 'identity' },
      body: JSON.stringify({
        model, stream: false, think: false,
        options: { num_predict: creative ? 96 : 48, temperature: creative ? 0.85 : 0.25, num_ctx: 2048, num_gpu: 0, num_thread: 3 },
        format: {
          type: 'object', required: Object.keys(properties), additionalProperties: false, properties,
        },
        messages: [
          { role: 'system', content: instructions + ' Return only the requested JSON.' },
          { role: 'user', content: JSON.stringify(input) },
        ],
      }),
    });
    const value = await readReply(response);
    if (!deadline.aborted) return value;
  } catch {
    // Cancellation, timeouts and invalid or missing replies all use the authored choice.
  }
  return undefined;
}

const story = 'Choose one scene id for a horror game. Build tension over rounds. Pressure 0 is calm, 1 rising, 2 overwhelmed. Give overwhelmed players relief.';
const words = (...values: string[]) => ({ type: 'string', enum: values });
const interaction = choice.extend({
  echo: z.string().optional(),
  calm: z.enum(['whisper', 'footsteps']),
  alarm: z.enum(['knock', 'footsteps']),
  delay: z.number().int().min(0).max(4),
});
export type Interaction = z.infer<typeof interaction>;

// Keep the wall scare and all subsequent cues synchronized across the room.
export function responseBeats(plan: Plan, correct: boolean, response?: Interaction): Beat[] {
  const opening = plan.beats.findIndex(b => b.effect !== 'shadow');
  return plan.beats.map((b, i) => {
    if (i !== opening) return b;
    const latest = Math.min(25000, (plan.beats[i + 1]?.atMs ?? 28000) - 3000);
    return { atMs: Math.min(latest, b.atMs + (response?.delay ?? 0) * 200),
      effect: correct ? response?.calm ?? 'whisper' : response?.alarm ?? 'knock' };
  });
}

/** Never send raw player or evidence data. A branch is selected on the host only. */
async function proposeScene(ctx: Context, signal: AbortSignal, reactive: boolean, offer: string[] = []) {
  const parsed = context.safeParse(ctx);
  if (!parsed.success) return;
  const { haunt, round, pressure, tv } = parsed.data;
  const plans = optionsFor(parsed.data);
  const ids = plans.map(p => p.id);
  const properties = { id: words(...ids) };
  const theme = themes[haunt];
  const input = { haunt, round, pressure, tv, plans, setting: theme.name, motif: echoes.get(theme.room)?.asset };
  if (!reactive) {
    const reply = choice.safeParse(await generate(signal, properties, story, input));
    if (reply.success && ids.includes(reply.data.id)) return reply.data.id;
    return;
  }
  const idsOffered = offer.filter(id => echoes.has(id)).slice(0, 10);
  const list = idsOffered.map(id => [id, echoes.get(id)!.asset]);
  const response = await generate(signal, {
    ...properties, calm: words('whisper', 'footsteps'), alarm: words('knock', 'footsteps'),
    ...(list.length ? { echo: words(...idsOffered) } : {}),
    delay: { type: 'integer', enum: [0, 1, 2, 3, 4] },
  }, story + ' Compose two different opening sounds. Calm means the player kept the curse contained. Alarm means it escaped. Use delay in fifths of a second for suspense.' +
    (list.length ? ' Pick one matching echo ID from echoes for a later haunting.' : ''),
    list.length ? { ...input, echoes: list } : input, true);
  const reply = interaction.safeParse(response);
  if (!reply.success || !ids.includes(reply.data.id) || (!list.length && reply.data.echo !== undefined)) return;
  const result = reply.data;
  if (result.echo && !idsOffered.includes(result.echo)) delete result.echo;
  if (result.calm !== result.alarm) return result;
  return result.echo ? { ...result, calm: 'whisper' as const, alarm: 'knock' as const, delay: 0 } : result.id;
}

export async function propose(ctx: Context, signal: AbortSignal) {
  const reply = await proposeScene(ctx, signal, false);
  return typeof reply === 'string' ? reply : undefined;
}

export async function proposeInteraction(ctx: Context, signal: AbortSignal, offer?: string[]) {
  return proposeScene(ctx, signal, true, offer);
}

export async function proposePuzzle(haunt: Context['haunt'], signal: AbortSignal) {
  const limits = caseConstraints(haunt);
  const index = { type: 'integer', enum: [0, 1, 2, 3] };
  const value = await generate(signal, {
    cause: words(...limits.cause), light: words(...limits.light), eye: words(...limits.eye),
    first: index, second: index,
    retry: words('light', 'eye'),
  }, 'Invent a two-part haunted object puzzle. Pick light and camera states where it moves. Does it need both, or is one sufficient? Choose cause accordingly. Pick a zero-based prop index from each list. Retry varies the follow-up test.',
  { haunt, ...caseProps(haunt), inspiration: ['a guilty witness', 'a stolen flame', 'a hidden twin', 'a false refuge'][randomInt(4)] }, true);
  const reply = caseRecipe.safeParse(value);
  if (reply.success) return reply.data;
}
