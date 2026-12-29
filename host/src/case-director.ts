import { z } from 'zod';
import { directorInventory, propose, selectPlan, type Context, type Plan } from './director-plans.js';

const Ready = z.object({
  revision: z.number().int().positive(), stopGeneration: z.number().int().nonnegative(),
  budget: z.number().int().min(0).max(3),
}).strict();

type Input = {
  phase: string; paused: boolean; now: number; clock: number;
  sockets: string[]; frame: string; tv: boolean; down: number; remaining?: number;
};
type Stage = {
  revision: number; context: Context; scope: string; plan: Plan; start: number;
  source: 'authored' | 'model' | 'fallback'; live: boolean; skipped: boolean;
};
const preparation = new Map<string, Context['round']>([
  ['PREP', 'R1'], ['BREATHER_1', 'R2'], ['BREATHER_2', 'R3'],
]);

// A director belongs to one haunt, never to a player or the process.
// A proposed ID is only examined on the next host snapshot, never in a fetch callback.
export class CaseDirector {
  private stage?: Stage;
  private job?: AbortController;
  private candidate?: string;
  private readonly ready = new Map<string, { at: number; budget: number }>();
  private readonly previous: string[] = [];
  private pressure: Context['pressure'] = 0;
  private suspended = false;
  private swarmCap = 0;
  private tv = false;

  constructor(private readonly haunt: Context['haunt'], private readonly revision: () => number,
    private readonly ask = propose) {}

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
    if (last && now - last.at < 250 && input.data.budget >= last.budget) return;
    this.ready.set(socket, { budget: input.data.budget, at: now });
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
    this.stage = {
      revision: this.revision(), context, scope, plan: selectPlan(context, undefined, 3),
      start: input.clock, live: false, skipped: false, source: 'authored',
    };
    if (round === 'R1' || (input.remaining ?? 0) < 6000 || !process.env.HAUNT_DIRECTOR_MODEL) return;
    const job = this.job = new AbortController();
    void this.ask(context, job.signal).then(id => {
      if (this.job === job && !job.signal.aborted) this.candidate = id;
    }).catch(() => {}).finally(() => { if (this.job === job) this.job = undefined; });
  }

  observe(input: Input) {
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
      if (this.stage?.context.round !== next || this.stage.scope !== scope || this.stage.live)
        this.arm(input, next, scope);
      const stage = this.stage!;
      if (this.candidate && !stage.skipped && (input.remaining ?? 0) >= 4000) {
        const choice = selectPlan(stage.context, this.candidate, 3);
        if (choice.id === this.candidate) {
          if (choice.id !== stage.plan.id) {
            stage.revision = this.revision();
            this.ready.clear();
          }
          stage.plan = choice;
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
      const limit = scope === stage.scope ? this.floor(input.sockets, input.now) : 0;
      const context = { ...stage.context, tv: input.tv };
      const plan = selectPlan(context, stage.skipped ? undefined : stage.plan.id, limit);
      if (stage.skipped) stage.source = 'authored';
      if (!limit || (!stage.skipped && stage.plan.id !== plan.id)) stage.source = 'fallback';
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
    return {
      revision: stage.revision, round: stage.context.round, state: 'live' as const,
      elapsedMs: Math.max(0, Math.floor(input.clock - stage.start)), beats: stage.plan.beats,
    };
  }

  preview() {
    const s = this.stage;
    if (this.suspended || !s || s.live) return;
    return { revision: s.revision, round: s.context.round, state: 'prepare' as const, elapsedMs: 0, beats: s.plan.beats };
  }

  get swarmLimit() { return this.stage?.live && !this.suspended ? this.swarmCap : 0; }

  // Admin summary only. Keep proposed beats, roster, identifiers and evidence out of the console.
  status(now: number, sockets: string[]) {
    const s = this.stage;
    if (!s || this.suspended) return;
    return { round: s.context.round, state: s.live ? 'live' : 'prepare', source: s.source,
      planning: !!this.job, revision: s.revision, weakest: this.floor(sockets, now),
      ready: sockets.filter(id => {
        const r = this.ready.get(id);
        return r && r.budget > 0 && now - r.at <= 8000;
      }).length,
      scene: s.plan.id, inventory: directorInventory.size,
      budget: s.plan.budget, effects: s.plan.beats.length, swarmLimit: !this.tv ? 0 : s.live ? this.swarmCap : s.plan.swarmLimit };
  }
}
