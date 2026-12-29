import { z } from 'zod';
import candidates from './director-candidates.json' with { type: 'json' };

// The feasibility inventory is a backlog, never an asset or executable allowlist.
// A new runtime effect still needs an explicit host binding, phone handler and tests.
const candidate = z.object({
  id: z.string().regex(/^[AR]\d{3}$/), asset: z.string().regex(/^\w+$/),
  profile: z.null(), enabled: z.literal(false),
}).strict();
export const directorInventory = new Map(candidates.filter(c => candidate.safeParse(c).success)
  .map(c => [c.id, c.asset]));

const context = z.object({
  haunt: z.enum(['werewolf', 'scarecrow']),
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

const catalog: Record<Context['haunt'], Plan[]> = {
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

const quiet = (): Plan => ({ id: 'quiet', beats: [], budget: 0, swarmLimit: 0 });

/** Independent copies so a prepared snapshot cannot modify the next scene. */
export function optionsFor(ctx: Context): Plan[] {
  const parsed = context.safeParse(ctx);
  if (!parsed.success) return [quiet()];
  const { haunt, round, pressure, previous, tv } = parsed.data;
  const candidates = catalog[haunt].filter(p => p.budget <= 3 - pressure && p.id !== previous.at(-1));
  // Different first choices between rounds. Prefer an unused scene within a tier.
  if (round === 'R2') candidates.reverse();
  candidates.sort((a, b) => b.budget - a.budget ||
    Number(previous.includes(a.id)) - Number(previous.includes(b.id)));
  const plans: Plan[] = candidates.map(p => ({
    ...p, beats: p.beats.map(b => ({ ...b })), swarmLimit: tv ? p.swarmLimit : 0,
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

async function readReply(response: Response): Promise<string | undefined> {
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
    return choice.parse(JSON.parse(envelope.message.content)).id;
  } finally {
    await reader.cancel();
  }
}

/** Loopback Ollama supplies a preference only. Never send raw player or evidence data. */
export async function propose(ctx: Context, signal: AbortSignal): Promise<string | undefined> {
  const model = process.env.HAUNT_DIRECTOR_MODEL?.trim();
  const port = process.env.HAUNT_DIRECTOR_PORT ?? '11434';
  if (signal.aborted || !model || !/^[a-z0-9_.-]+(:[a-z0-9_.-]+)?$/i.test(model) ||
      /cloud/i.test(model) || !/^[1-9]\d{0,4}$/.test(port) || Number(port) > 65535) return;
  const parsed = context.safeParse(ctx);
  if (!parsed.success) return;
  const { haunt, round, pressure, tv } = parsed.data;
  const plans = optionsFor(parsed.data);
  const ids = plans.map(p => p.id);
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(18000)]);
  try {
    const response = await fetch('http://127.0.0.1:' + port + '/api/chat', {
      method: 'POST', signal: deadline, redirect: 'error',
      headers: { 'content-type': 'application/json', 'accept-encoding': 'identity' },
      body: JSON.stringify({
        model, stream: false, think: false,
        options: { num_predict: 48, temperature: 0.25, num_ctx: 2048, num_gpu: 0, num_thread: 3 },
        format: {
          type: 'object', required: ['id'], additionalProperties: false,
          properties: { id: { type: 'string', enum: ids } },
        },
        messages: [
          { role: 'system', content: 'Choose one scene id for a horror game. Werewolf hunts by sound. Scarecrow moves unseen. Build tension over rounds. Pressure 0 is calm, 1 rising, 2 overwhelmed. Give overwhelmed players relief. Return only the requested JSON.' },
          { role: 'user', content: JSON.stringify({ haunt, round, pressure, tv, plans }) },
        ],
      }),
    });
    const id = await readReply(response);
    if (!deadline.aborted && id && ids.includes(id)) return id;
  } catch {
    // Cancellation, timeouts and invalid or missing replies all use the authored choice.
  }
  return undefined;
}
