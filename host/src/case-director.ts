import { z } from 'zod';
import { directorInventory, propose, proposeInteraction, proposePuzzle, responseBeats, selectPlan,
  type Context, type Plan, type Interaction } from './director-plans.js';
import { investigationFor, type Investigation, type CaseRecipe } from './investigation.js';
import { privateVoices } from './haunt-themes.js';
import { plannerWarming } from './director-runtime.js';
import { echoes, offerEchoes, permitted, scheduleEchoes, type EchoCue } from './echoes.js';

const Ready = z.object({
  revision: z.number().int().positive(), stopGeneration: z.number().int().nonnegative(),
  budget: z.number().int().min(0).max(3),
  echo: z.literal(true).optional(),
}).strict();

type Input = {
  phase: string; paused: boolean; now: number; clock: number;
  sockets: string[]; frame: string; tv: boolean; down: number; remaining?: number;
};
type Stage = {
  revision: number; context: Context; scope: string; plan: Plan; start: number;
  source: 'authored' | 'model' | 'fallback'; live: boolean; skipped: boolean;
  reaction?: Interaction; hit?: Plan['beats']; miss?: Plan['beats'];
  offer: string[]; cues: EchoCue[];
};
const preparation = new Map<string, Context['round']>([
  ['PREP', 'R1'], ['BREATHER_1', 'R2'], ['BREATHER_2', 'R3'],
]);

// A director belongs to one haunt, never to a player or the process.
// Proposals are examined on the next host snapshot, never committed in a fetch callback.
export class CaseDirector {
  private stage?: Stage;
  private job?: AbortController;
  private candidate?: string | CaseRecipe | Interaction;
  private generated = false;
  private verified?: Investigation;
  private readonly approved = new Map<Context['round'], Interaction>();
  private readonly attempts = { R1: 0, R2: 0, R3: 0 };
  private readonly ready = new Map<string, { at: number; budget: number; echo: boolean }>();
  private readonly echoEnabled = process.env.HAUNT_ECHOES === '1';
  private readonly force?: string;
  private readonly slates = new Map<Context['round'], string[]>();
  private readonly previous: string[] = [];
  private pressure: Context['pressure'] = 0;
  private suspended = false;
  private swarmCap = 0;
  private tv = false;

  constructor(private readonly haunt: Context['haunt'], private readonly revision: () => number,
    private readonly ask = propose, private readonly lockPuzzle?: (puzzle: Investigation) => void,
    private readonly used = new Set<string>()) {
    const id = process.env.HAUNT_ECHO_ID?.trim().toUpperCase();
    if (id && permitted(id, haunt)) this.force = id;
  }

  private cancel() {
    this.job?.abort();
    this.job = undefined;
    this.candidate = undefined;
  }

  dispose() {
    this.cancel();
    this.stage = undefined;
    this.ready.clear();
  }

  empty() {
    if (!this.stage?.live) this.dispose();
    this.ready.clear();
  }

  skip() {
    if (this.stage && !this.stage.live) {
      this.stage.skipped = true;
      this.cancel();
    }
  }

  acknowledge(socket: string, raw: unknown, stop: number, now: number) {
    if (this.suspended || !this.stage) return;
    const input = Ready.safeParse(raw);
    if (!input.success || input.data.revision !== this.stage.revision || input.data.stopGeneration !== stop) return;
    const last = this.ready.get(socket);
    if (last && now - last.at < 250 && input.data.budget >= last.budget && last.echo === !!input.data.echo) return;
    this.ready.set(socket, { budget: input.data.budget, at: now, echo: !!input.data.echo });
  }

  private floor(sockets: string[], now: number) {
    if (!sockets.length) return 0;
    let limit = 3;
    for (const id of sockets) {
      const report = this.ready.get(id);
      if (!report || now - report.at > 8000 || now < report.at) return 0;
      limit = Math.min(limit, report.budget);
    }
    return limit;
  }

  private arm(input: Input, round: Context['round'], scope: string) {
    this.dispose();
    const context = { haunt: this.haunt, round, previous: [...this.previous], pressure: this.pressure, tv: input.tv };
    const offer = this.slates.get(round) ?? (this.echoEnabled ? offerEchoes(this.used, this.force, this.haunt) : []);
    this.slates.set(round, offer);
    this.stage = {
      offer, cues: [],
      revision: this.revision(), context, scope, plan: selectPlan(context, undefined, 3),
      start: input.clock, live: false, skipped: false, source: 'authored',
    };
    // A completed proposal contains no player data. Validate against the new
    // context and require new phone acknowledgements before it can be used.
    const saved = this.approved.get(round);
    if (saved) {
      const plan = selectPlan(context, saved.id, 3);
      if (plan.id === saved.id) {
        this.stage.plan = plan;
        this.stage.reaction = saved;
        this.stage.source = 'model';
      }
    }
    this.stage.cues = scheduleEchoes(this.stage.plan, offer, this.force || this.stage.reaction?.echo);
  }

  private request(stage: Stage, remaining: number) {
    const { context } = stage;
    const prep = context.round === 'R1';
    // The private Ollama process may still be warming on entry to PREP.
    if (this.job || this.attempts[context.round] >= 2 || stage.skipped || !process.env.HAUNT_DIRECTOR_MODEL ||
        (prep ? !this.lockPuzzle : remaining < 6000)) return;
    this.attempts[context.round]++;
    const job = this.job = new AbortController();
    const proposal = prep ? proposePuzzle(this.haunt, job.signal)
      : this.lockPuzzle ? proposeInteraction(context, job.signal, stage.offer) : this.ask(context, job.signal);
    void proposal.then(value => {
      if (this.job === job && !job.signal.aborted) this.candidate = value;
    }).catch(() => {}).finally(() => {
      if (this.job !== job) return;
      // Allow one retry after an interruption, never retry a completed or invalid reply.
      this.attempts[context.round] = 2;
      this.job = undefined;
    });
  }

  observe(input: Input, correct?: boolean) {
    this.tv = input.tv;
    if (input.phase === 'STOPPED' || input.paused) {
      if (!this.stage?.live) this.dispose();
      this.suspended = true;
      return;
    }
    this.suspended = false;
    const scope = JSON.stringify([input.frame, ...input.sockets]);
    const next = preparation.get(input.phase);
    if (next) {
      if (next === 'R1' && this.stage?.context.round === next && !this.stage.live && this.stage.scope !== scope) {
        // The PREP recipe has no roster or map input. Keep an in-flight call
        // across joins, but never carry over the old roster's readiness.
        this.stage.scope = scope;
        this.stage.revision = this.revision();
        this.ready.clear();
      }
      if (this.stage?.context.round !== next || this.stage.scope !== scope || this.stage.live)
        this.arm(input, next, scope);
      const stage = this.stage!;
      this.request(stage, input.remaining ?? 0);
      const candidate = this.candidate;
      if (candidate && typeof candidate !== 'string' && 'light' in candidate && next === 'R1') {
        const puzzle = investigationFor(this.haunt);
        if (puzzle.installRecipe(candidate)) this.verified = puzzle;
      } else if (candidate && (typeof candidate === 'string' || 'id' in candidate) &&
          !stage.skipped && (input.remaining ?? 0) >= 4000) {
        const id = typeof candidate === 'string' ? candidate : candidate.id;
        const choice = selectPlan(stage.context, id, 3);
        if (choice.id === id) {
          const cues = scheduleEchoes(choice, stage.offer, this.force || (typeof candidate === 'string' ? undefined : candidate.echo));
          if (choice.id !== stage.plan.id || cues.some((c, i) => c.id !== stage.cues[i]?.id)) {
            stage.revision = this.revision();
            this.ready.clear();
          }
          stage.plan = choice;
          stage.cues = cues;
          if (typeof candidate !== 'string' && choice.budget) {
            stage.reaction = candidate;
            this.approved.set(next, candidate);
          }
          stage.source = 'model';
        }
      }
      this.candidate = undefined;
      return;
    }
    const stage = this.stage;
    if (!stage || input.phase !== stage.context.round) {
      this.dispose();
      return;
    }
    if (!stage.live) {
      this.cancel();
      if (this.verified && this.lockPuzzle && stage.context.round === 'R1') {
        this.lockPuzzle(this.verified);
        this.generated = true;
      }
      this.verified = undefined;
      const limit = scope === stage.scope ? this.floor(input.sockets, input.now) : 0;
      const context = { ...stage.context, tv: input.tv };
      const plan = selectPlan(context, stage.skipped ? undefined : stage.plan.id, limit);
      if (stage.skipped) stage.source = 'authored';
      if (!limit || (!stage.skipped && stage.plan.id !== plan.id)) stage.source = 'fallback';
      if (stage.source !== 'model' || stage.reaction?.id !== plan.id) stage.reaction = undefined;
      // Only commit IDs that every phone saw in the acknowledged preview.
      // On a downgrade re-space them against the new scene and drop excess work.
      const confirmed = stage.cues.map(c => c.id);
      const keep = stage.reaction ? confirmed : stage.offer.filter(id =>
        confirmed.includes(id) && (!stage.skipped || id !== this.approved.get(stage.context.round)?.echo || id === this.force));
      stage.cues = limit && input.sockets.every(id => this.ready.get(id)?.echo)
        ? scheduleEchoes(plan, keep) : [];
      if (this.lockPuzzle && plan.budget && !privateVoices(this.haunt) && stage.context.round !== 'R1') {
        stage.hit = responseBeats(plan, true, stage.reaction);
        stage.miss = responseBeats(plan, false, stage.reaction);
      }
      // The v40 TV effect already has its own alignment, heat and frame-time guards.
      // Legacy phones cannot ACK the new audio, but retain their existing swarm path.
      const fresh = input.sockets.filter(id => input.now - (this.ready.get(id)?.at ?? -Infinity) <= 8000);
      const tier = fresh.length ? this.floor(fresh, input.now) : 3;
      // A late TV approval may expose the same round's swarm with no new model choice.
      this.swarmCap = fresh.length < input.sockets.length ? [0, 50, 100, 200][tier]! :
        selectPlan({ ...context, tv: true }, plan.id, limit).swarmLimit;
      stage.plan = plan;
      stage.live = true;
      this.previous.push(plan.id);
      this.pressure = 0;
    }
    if (input.down > 0) this.pressure = input.down >= 2 || this.pressure === 2 ? 2 : 1;
    // Choose the response only for the authenticated viewer. The shared plan and all
    // previews stay neutral. Keep cue count, spacing and the number of shadows fixed.
    const beats = correct === undefined ? stage.plan.beats : (correct ? stage.hit : stage.miss) ?? stage.plan.beats;
    const elapsedMs = Math.max(0, Math.floor(input.clock - stage.start));
    for (const cue of stage.cues) if (elapsedMs >= cue.atMs) this.used.add(cue.id);
    return {
      revision: stage.revision, round: stage.context.round, state: 'live' as const,
      elapsedMs, beats,
    };
  }

  preview() {
    const s = this.stage;
    if (this.suspended || !s || s.live) return;
    return { revision: s.revision, round: s.context.round, state: 'prepare' as const, elapsedMs: 0, beats: s.plan.beats };
  }

  get swarmLimit() { return this.stage?.live && !this.suspended ? this.swarmCap : 0; }

  echoView() {
    const s = this.stage;
    if (!s || this.suspended || !s.cues.length) return;
    return { revision: s.revision, round: s.context.round, cues: s.cues };
  }

  // Admin summary only. Keep proposed beats, roster, identifiers and evidence out of the console.
  status(now: number, sockets: string[]) {
    const s = this.stage;
    if (!s || this.suspended) return;
    return { round: s.context.round, state: s.live ? 'live' : 'prepare', source: s.source,
      ...(this.echoEnabled ? { echoes: s.cues.map(c => ({ ...c, name: echoes.get(c.id)!.asset })) } : {}),
      ...(this.lockPuzzle ? {
        puzzle: this.generated || this.verified && s.context.round === 'R1' ? 'model'
          : !s.live && s.context.round === 'R1' && (this.job || this.candidate) ? 'planning'
          : !s.live && s.context.round === 'R1' && plannerWarming() ? 'warming' : 'authored',
        interaction: s.reaction ? 'model' : 'authored',
      } : {}),
      planning: !!this.job || !!this.candidate, revision: s.revision, weakest: this.floor(sockets, now),
      ready: sockets.filter(id => {
        const r = this.ready.get(id);
        return r && r.budget > 0 && now - r.at <= 8000;
      }).length,
      scene: s.plan.id, inventory: directorInventory.size,
      budget: s.plan.budget, effects: s.plan.beats.length, swarmLimit: !this.tv ? 0 : s.live ? this.swarmCap : s.plan.swarmLimit };
  }
}
