'use strict';

const { buildGraph } = require('./engine.js');
const fixture = require('./fixture.js');
const CAMP = require('../minotaur-scene/sandbox/content/campaign-lifecycle.cjs');
const {
  createHauntKit, createMulberry32, normalizeNonce, freshNonce, validateLayout, clone, ok, fail,
  PLAY, MOVING, TERMINAL, HOLD_LEASE_MS, BREATHER_MS,
} = require('./haunt-kit.js');

const SCENARIO_ID = 'H1-01.burn-the-darkness';
const DEFINITION_ID = 'campaign.tribute-is-due.draft';
const MIN_PLAYERS = 1;
const HOME_NODE = 'hall';
const ANCHOR_NODES = Object.freeze(['hall', 'hall-fork', 'corner-a', 'corner-b', 'tribute-door']);
const BURN_MS = 5000;
const TAG_LIMIT = 3;
const WAVE_MS = 30000;
const BURN_KIND = 'darkness-burn';
const BOSS_HP_SOLO = 100;
const RUNNER_DAMAGE = 20;
const SHAMBLER_DAMAGE = 10;
const STRIKE_DAMAGE = 20;

// DESIGN DRAFT: R1 teaches leased burns at one anchor. R2 adds a second
// anchor and one shambler to teach pursuit, interruption and close strikes.
const R1_ANCHORS = Object.freeze(['hall']);
const R2_ANCHORS = Object.freeze(['hall-fork', 'corner-a']);
const SHAMBLER_HP = 20; // DESIGN DRAFT for this encounter
const RUNNER_STEP_MS = 7000; // DESIGN DRAFT
const SHAMBLER_STEP_MS = 6000; // DESIGN DRAFT
const TELL_MS = 2000; // DESIGN DRAFT
const STRIKE_COOLDOWN_MS = 1000; // DESIGN DRAFT
const TRACKING_IMMUNITY_MS = 2500; // DESIGN DRAFT
const SPAWNS = Object.freeze(['mouth', 'spine', 'corner-b']); // DESIGN DRAFT, seeded initial wave entry
const WIN = 'DARKNESS_ANCHORS_BURNED';
const TAGGED_OUT = 'DARKNESS_THREE_TAGS';
const PARTY_WIPED = 'PARTY_WIPED';
const HOST_LOST = 'HOST_LOST';

function createDarknessHaunt(options = {}) {
  let S;
  const newSeat = () => ({ nodeId: HOME_NODE, hp: 100, tags: 0 });
  const kit = createHauntKit({
    getState: () => S,
    rosterGate: true,
    hooks: {
      newPlayer: newSeat,
      afterJoin: (id) => ({ playerId: id, nodeId: HOME_NODE, soloHard: true }),
      runCommand,
      timers,
      playStep,
      judge,
      onPhaseEnter: enterRound,
      onResume: () => kit.retelegraph(S.attacks, () => TELL_MS),
      rebuildLobby: (plan) => {
        S = build({ ...S.opts, startAt: plan.startAt, matchNonce: freshNonce(S.opts.matchNonce, plan.resetN) });
      },
      onRosterReconciled: ({ removed }) => {
        // The kit suppresses judgement with zero seats. Close the solo run
        // when its last reservation is explicitly released by the host.
        if (removed?.length && !S.players.size && S.camp && !TERMINAL.includes(kit.activeLogicalPhase())) {
          if (S.stopped) {
            S.outcome = HOST_LOST;
            S.attacks = [];
            return;
          }
          if (S.camp.phase.startsWith('BREATHER')) {
            S.camp = CAMP.advanceBreather(S.camp, { actorId: S.camp.hostActorId, now: S.real });
          }
          conclude(HOST_LOST, S.camp.phase);
        }
      },
    },
  });
  const { phase, player, log, cancelHold } = kit;

  function build(opts) {
    const startAt = Number.isFinite(opts.startAt) ? Math.floor(opts.startAt) : 0;
    const seed = Number.isInteger(opts.seed) ? opts.seed >>> 0 : 0;
    const matchNonce = normalizeNonce(opts.matchNonce ?? 0);
    const graph = buildGraph(opts.graph || fixture.config().graph);
    for (const n of opts.graph || []) if (n.forbidden === true) graph.get(n.id.trim()).forbidden = true;
    const validation = validateLayout(graph);
    const neighbors = new Map((validation.playable || []).map((id) => [
      id, graph.get(id).connections.filter((next) => validation.playable.includes(next)),
    ]));
    return {
      opts: { startAt, seed, matchNonce, roomId: opts.roomId || 'minotaur-room-a',
        ...(opts.graph ? { graph: clone(opts.graph) } : {}) },
      graph, validation, neighbors, real: startAt, lastReal: startAt, vt: 0,
      host: null, players: new Map(), camp: null, preStopCamp: null,
      holds: new Map(), holdN: 0, breatherElapsed: 0, stopped: false,
      stopGeneration: 0, stoppedAt: null, stoppedBy: null, hostPaused: false, pauseOnHostDisconnect: true,
      trackingImmunityDelayMs: TRACKING_IMMUNITY_MS, seen: new Map(), log: [], privateLog: [],
      encounter: null, attacks: [], outcome: null,
    };
  }

  function nextHop(from, to) {
    const next = new Map([[from, from]]);
    const queue = [from];
    for (const node of queue) {
      if (node === to) return next.get(node);
      for (const neighbor of S.neighbors.get(node)) {
        if (next.has(neighbor)) continue;
        next.set(neighbor, node === from ? neighbor : next.get(node));
        queue.push(neighbor);
      }
    }
    return from;
  }

  function spawn(kind, nodeId) {
    const runner = kind === 'runner';
    const e = S.encounter;
    e.enemies.push({
      id: runner ? 'runner' : `shambler-${++e.spawned}`, kind, nodeId,
      hp: runner ? BOSS_HP_SOLO : SHAMBLER_HP,
      nextAt: S.vt + (runner ? RUNNER_STEP_MS : SHAMBLER_STEP_MS),
    });
  }

  function enterRound(round) {
    const rng = createMulberry32(S.opts.seed, S.opts.matchNonce);
    S.encounter = {
      round, burned: [], enemies: [], spawned: 0, strikeAt: null,
      spawnOffset: rng.int(SPAWNS.length), waveAt: round === 'R3' ? S.vt + WAVE_MS : null,
    };
    S.attacks = [];
    if (round === 'R2') spawn('shambler', 'spine');
    if (round === 'R3') spawn('runner', 'mouth');
    log('round-started', { round });
  }

  function anchors(round) {
    if (round === 'R1') return R1_ANCHORS;
    if (round === 'R2') return R2_ANCHORS;
    if (round === 'R3') return ANCHOR_NODES;
    return [];
  }

  function reporter(round, key) {
    return CAMP.createPhaseReporter(DEFINITION_ID, round, (evidence) => evidence[key] === true);
  }

  function conclude(outcome, round) {
    S.outcome = outcome;
    S.attacks = [];
    kit.cancelAllHolds('round-ended');
    if (outcome === WIN) {
      S.camp = CAMP.reportPhaseOutcome(S.camp, reporter(round, 'complete'), { complete: true }, S.real);
      S.camp = CAMP.finishDebrief(S.camp, S.real);
    } else {
      S.camp = CAMP.failCampaign(S.camp, reporter(round, 'failed'), { failed: true, outcome }, S.real);
    }
    log('haunt-ended', { outcome });
  }

  function judge(round) {
    const p = player(S.host);
    const e = S.encounter;
    if (p.tags >= TAG_LIMIT) return conclude(TAGGED_OUT, round);
    if (p.hp <= 0) return conclude(PARTY_WIPED, round);
    if (e.burned.length !== anchors(round).length) return;
    if (round === 'R3') return conclude(WIN, round);
    if (e.enemies.length) return;
    S.camp = CAMP.reportPhaseOutcome(S.camp, reporter(round, 'complete'), { complete: true }, S.real);
    S.breatherElapsed = 0;
    p.hp = 100; // DESIGN DRAFT: training recovery between rounds
    log('round-cleared', { round });
  }

  function timers(scan) {
    const e = S.encounter;
    if (e.waveAt !== null) scan.edge(e.waveAt);
    for (const enemy of e.enemies) scan.edge(enemy.nextAt);
    for (const a of S.attacks) scan.edge(a.hitAt);
    const p = player(S.host);
    if (p.trackingLostAtVt !== null && !p.trackingImmune) {
      scan.edge(p.trackingLostAtVt + TRACKING_IMMUNITY_MS);
    }
  }

  function resolveAttacks(p) {
    const due = S.attacks.filter((a) => a.hitAt <= S.vt);
    S.attacks = S.attacks.filter((a) => a.hitAt > S.vt);
    for (const a of due) {
      if (a.gen !== S.stopGeneration || p.trackingImmune || p.nodeId !== a.nodeId) continue;
      const enemy = S.encounter.enemies.find((e) => e.id === a.enemyId);
      if (!enemy || enemy.nodeId !== a.nodeId) continue;
      cancelHold(p.id, 'hit');
      // DESIGN DRAFT: Runner contact counts toward the three-tag limit.
      // Shamblers interrupt and deal damage independently of that counter.
      if (enemy.kind === 'runner') p.tags += 1;
      p.hp = Math.max(0, p.hp - (enemy.kind === 'runner' ? RUNNER_DAMAGE : SHAMBLER_DAMAGE));
      log('attack-landed', { enemyId: enemy.id });
      if (p.hp === 0 || p.tags >= TAG_LIMIT) break;
    }
  }

  function playStep(dt) {
    kit.stepClock(dt);
    kit.expireHolds();
    const p = player(S.host);
    if (p.trackingLostAtVt !== null && S.vt >= p.trackingLostAtVt + TRACKING_IMMUNITY_MS) {
      p.trackingImmune = true;
      S.attacks = [];
    }
    resolveAttacks(p);
    if (p.hp === 0 || p.tags >= TAG_LIMIT) return kit.judge();

    const e = S.encounter;
    if (e.waveAt !== null && S.vt >= e.waveAt) {
      spawn('shambler', SPAWNS[(e.spawnOffset + e.spawned) % SPAWNS.length]);
      e.waveAt += WAVE_MS;
    }
    for (const enemy of e.enemies) {
      if (enemy.nextAt > S.vt) continue;
      const interval = enemy.kind === 'runner' ? RUNNER_STEP_MS : SHAMBLER_STEP_MS;
      enemy.nextAt = S.vt + interval;
      if (p.trackingImmune) continue;
      enemy.nodeId = nextHop(enemy.nodeId, p.nodeId);
      if (enemy.nodeId === p.nodeId && !S.attacks.some((a) => a.enemyId === enemy.id)) {
        S.attacks.push({ id: enemy.id, enemyId: enemy.id, nodeId: p.nodeId, hitAt: S.vt + TELL_MS, gen: S.stopGeneration });
      }
    }
  }

  function begin(pid) {
    if (pid !== S.host) return fail('NOT_HOST', 'only the host can begin');
    if (phase() !== 'LOBBY') return fail('WRONG_PHASE', 'begin from the lobby');
    if (S.players.size !== 1) return fail('MULTIPLAYER_PENDING', 'multiplayer tag consequences are pending');
    if (!S.validation.ok) return S.validation;
    S.camp = CAMP.createCampaign(DEFINITION_ID, 'PROGRESSIVE', {
      runId: `darkness-${S.opts.roomId}-${S.opts.seed}-${S.opts.matchNonce}`,
      hostActorId: pid, layoutId: S.opts.roomId, partyAtStart: [pid], seed: S.opts.seed, now: S.real,
    });
    return ok({ phase: phase(), soloHard: true, soloNotice: 'solo: hard', bossHpMax: BOSS_HP_SOLO });
  }

  function burn(p, cmd) {
    const round = phase();
    if (!PLAY.includes(round)) return fail('WRONG_PHASE', 'burn anchors during a round');
    if (cmd.type === 'beginBurn') {
      if (cmd.round !== round) return fail('STALE_ROUND', 'choose an anchor in the current round');
      if (cmd.nodeId !== p.nodeId || !anchors(round).includes(p.nodeId)) {
        return fail('NOT_AT_ANCHOR', 'reach an anchor in this round');
      }
      if (S.encounter.burned.includes(p.nodeId)) return fail('ALREADY_BURNED', 'the anchor is extinguished');
      const { ch, err } = kit.newHold(p.id, BURN_KIND, p.nodeId, BURN_MS);
      return err || ok(kit.holdResult(ch));
    }

    const { ch, err } = kit.requireHold(p.id, BURN_KIND, cmd, 'hold for five continuous seconds');
    if (err) return err;
    if (p.nodeId !== ch.nodeId || !anchors(round).includes(ch.nodeId) || S.encounter.burned.includes(ch.nodeId)) {
      cancelHold(p.id, 'invalidated');
      return fail('HOLD_INTERRUPTED', 'the anchor hold was interrupted');
    }
    S.holds.delete(p.id);
    S.encounter.burned.push(ch.nodeId);
    log('anchor-burned', { nodeId: ch.nodeId });
    kit.judge();
    return ok({ completed: true, nodeId: ch.nodeId, count: S.encounter.burned.length });
  }

  function strike(p, cmd) {
    if (!PLAY.includes(phase()) || cmd.round !== phase()) return fail('STALE_ROUND', 'choose a target in the current round');
    if (kit.isBusy(p.id)) return fail('ALREADY_CHANNELLING', 'finish or cancel your hold first');
    const e = S.encounter;
    const enemy = e.enemies.find((candidate) => candidate.id === cmd.targetId && candidate.kind === 'shambler');
    if (!enemy || (enemy.nodeId !== p.nodeId && !S.neighbors.get(p.nodeId).includes(enemy.nodeId))) {
      return fail('TARGET_UNAVAILABLE', 'no shambler in reach');
    }
    if (e.strikeAt !== null && S.vt - e.strikeAt < STRIKE_COOLDOWN_MS) {
      return fail('COOLDOWN', 'strike is cooling down');
    }
    e.strikeAt = S.vt;
    enemy.hp -= STRIKE_DAMAGE;
    if (enemy.hp <= 0) {
      e.enemies = e.enemies.filter((other) => other !== enemy);
      S.attacks = S.attacks.filter((a) => a.enemyId !== enemy.id);
    }
    kit.judge();
    return ok({ targetId: enemy.id, damage: STRIKE_DAMAGE, dead: enemy.hp <= 0 });
  }

  function acknowledge(pid, cmd) {
    const hold = kit.holdOf(pid);
    if (!Number.isSafeInteger(cmd.sequence) || cmd.sequence < 1) {
      return fail('INVALID_COMMAND', 'positive heartbeat sequence required');
    }
    if (hold?.id === cmd.channelId && cmd.sequence <= (hold.lastSequence || 0)) {
      return fail('STALE_HEARTBEAT', 'heartbeat was already superseded');
    }
    const result = kit.holdAck(pid, cmd);
    if (result.ok) hold.lastSequence = cmd.sequence;
    return result;
  }

  function runCommand(pid, cmd) {
    const p = player(pid);
    switch (cmd.type) {
      case 'allStop': return kit.doAllStop(pid);
      case 'resume': return kit.resume(pid);
      case 'trackingState': return kit.setTrackingState(pid, cmd.state);
      case 'begin': return begin(pid);
      case 'start':
        if (pid !== S.host) return fail('NOT_HOST', 'only the host can start');
        if (phase() !== 'PREP') return fail('WRONG_PHASE', 'start from preparation');
        S.camp = CAMP.reportPhaseOutcome(S.camp, reporter('PREP', 'ready'), { ready: true }, S.real);
        kit.syncPhase();
        return ok({ phase: phase() });
      case 'skipBreather': return kit.skipBreather(pid);
      case 'move':
        if (!MOVING.includes(phase())) return fail('WRONG_PHASE', 'movement is closed');
        if (!S.neighbors.has(cmd.toNodeId)) return fail('FORBIDDEN_NODE', 'destination is outside the playable layout');
        if (!S.neighbors.get(p.nodeId).includes(cmd.toNodeId)) return fail('NOT_ADJACENT', 'move one edge at a time');
        cancelHold(pid, 'moved');
        S.attacks = [];
        p.nodeId = cmd.toNodeId;
        return ok({ nodeId: p.nodeId });
      case 'beginBurn': return burn(p, cmd);
      case 'finishBurn':
      case 'holdAck':
      case 'cancel':
        if (typeof cmd.channelId !== 'string' || !cmd.channelId) return fail('INVALID_COMMAND', 'channelId required');
        if (cmd.type === 'holdAck') return acknowledge(pid, cmd);
        if (cmd.type === 'cancel') return kit.cancelCommand(pid, cmd);
        return burn(p, cmd);
      case 'strike': return strike(p, cmd);
      default: return fail('UNKNOWN_COMMAND', 'unknown Darkness command');
    }
  }

  function snapshot(viewerId) {
    const p = player(viewerId);
    const round = phase();
    const e = S.encounter;
    const hold = p && kit.holdOf(p.id);
    return {
      type: 'snapshot', scenarioId: SCENARIO_ID, at: S.vt, stopGeneration: S.stopGeneration,
      stop: kit.stopView(),
      round: { id: 'DARKNESS', scenarioId: SCENARIO_ID, state: round, complete: round === 'COMPLETE' },
      you: p ? {
        id: p.id, nodeId: p.nodeId, hp: p.hp, tags: p.tags, trackingState: p.trackingState,
        hold: hold ? kit.holdView(hold) : null,
        threats: S.attacks.map((a) => ({ enemyId: a.enemyId, nodeId: a.nodeId, hitInMs: Math.max(0, a.hitAt - S.vt) })),
      } : null,
      players: kit.playersSorted().map(({ id, name, nodeId, connected }) => ({ id, name, nodeId, connected })),
      nodes: Array.from(S.graph.values(), (node) => clone(node)),
      haunt: {
        scenarioId: SCENARIO_ID, phase: round, host: S.host, hostPaused: S.hostPaused,
        soloHard: true, soloNotice: 'solo: hard', multiplayerPending: true, minPlayers: MIN_PLAYERS,
        outcome: S.outcome, anchors: e ? anchors(e.round).slice() : [], burned: e ? e.burned.slice() : [],
        enemies: e ? e.enemies.map(({ id, kind, nodeId, hp }) => ({ id, kind, nodeId, hp })) : [],
        breather: round.startsWith('BREATHER') ? { remainingMs: BREATHER_MS - S.breatherElapsed } : null,
      },
    };
  }

  function checkpoint() {
    return clone({ ...kit.checkpointCore(), v: 1, scenarioId: SCENARIO_ID, opts: S.opts,
      encounter: S.encounter, attacks: S.attacks, outcome: S.outcome });
  }

  // Trusted server checkpoints only. Never invoke this through command().
  function restore(input, realNow) {
    const cp = clone(typeof input === 'string' ? JSON.parse(input) : input);
    if (cp?.v !== 1 || cp.scenarioId !== SCENARIO_ID) throw new TypeError('invalid Darkness checkpoint');
    S = build(cp.opts);
    kit.restoreCore(cp, newSeat, realNow);
    S.encounter = cp.encounter;
    S.attacks = cp.attacks;
    S.outcome = cp.outcome;
    return api;
  }

  function command(pid, cmd, real) {
    const result = kit.dispatch(pid, cmd, real);
    return typeof cmd?.commandId === 'string' ? { ...result, commandId: cmd.commandId } : result;
  }

  S = build(options);
  const api = {
    join: kit.addPlayer, addPlayer: kit.addPlayer,
    leave: (id, real) => kit.setConnected(id, false, real),
    setConnected: kit.setConnected, setTrackingState: kit.setTrackingState,
    expireSeats: kit.expireSeats, expireSeat: (id, real) => kit.expireSeats([id], real),
    advanceTo: kit.advanceTo, command, dispatch: command, forceAllStop: kit.forceAllStop,
    phase, getPhase: phase, snapshot, getSnapshot: snapshot, checkpoint, restore,
    getLog: kit.getLog, getRecentLog: kit.getRecentLog, getPrivateLog: kit.getPrivateLog,
    getNow: () => S.vt, getHost: () => S.host, getStopGeneration: () => S.stopGeneration,
    isHostPaused: () => S.hostPaused, getCampaign: () => clone(S.camp),
    reset: (opts) => { S = build({ ...S.opts, ...opts }); return api; },
  };
  if (options.checkpoint) restore(options.checkpoint, options.startAt);
  return api;
}

module.exports = {
  createDarknessHaunt, createHaunt: createDarknessHaunt,
  SCENARIO_ID, DEFINITION_ID, MIN_PLAYERS, HOME_NODE, ANCHOR_NODES, BURN_MS, TAG_LIMIT,
  WAVE_MS, BURN_KIND, HOLD_LEASE_MS, BREATHER_MS, BOSS_HP_SOLO, WIN, TAGGED_OUT, PARTY_WIPED, HOST_LOST,
};
