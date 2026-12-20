'use strict';

const { buildGraph } = require('./engine.js');
const fixture = require('./fixture.js');
const CAMP = require('../minotaur-scene/sandbox/content/campaign-lifecycle.cjs');
const { createHauntKit, validateLayout, freshNonce, clone, ok, fail, PLAY, MOVING, MAX_PLAYERS } = require('./haunt-kit.js');

// H7-01, boss-fights-fleshed lines 346–353 and the sandbox Three Seals slice.
const SCENARIO_ID = 'H7-01.three-seals';
const DEFINITION_ID = 'campaign.tribute-is-due.draft';
const ANCHORS = Object.freeze(['hall-fork', 'corner-b', 'tribute-door']);
const SEAL_MS = 5000;
const MIN_PLAYERS = 3;
const SOLO_NOTICE = 'Solo unavailable. Three players must hold different seals together.';
const DOOR = 'tribute-door';
const BOSS_DAMAGE = 20; // user-locks §R
const STRIKE_DAMAGE = 20; // user-locks §R, sword
const WITHDRAW_MS = 2000;
const STUN_WINDOW_MS = 5000;
const STUN_DAMAGE = 50;

// DESIGN DRAFT: R1 teaches striking and dodging at the fork. R2 rehearses
// clearing the door from an adjacent node. R3 adds one flood-spawn per seat,
// distributed around the anchors, and repeats the denial until the coil closes.
// All attack cadence, ranges, clear time, spawn placement and deadlines below are draft.
const CLEAR_MS = 2000;
const TELL_MS = 3500;
const CYCLE_MS = 14000;
const SWARM_CYCLE_MS = 10000;
const COIL_LIMIT_MS = 90000;
const REHEARSAL_LIMIT_MS = 120000;
const SWARM_DAMAGE = 10;
const STRIKE_COOLDOWN_MS = 1000;
const CLEAR = 'clear-denial';
const SEAL = 'leviathan-seal';

function createLeviathanHaunt(options = {}) {
  let S;
  const newPlayer = () => ({ nodeId: 'hall', hp: 100 });
  const kit = createHauntKit({
    getState: () => S,
    rosterGate: true,
    hooks: {
      newPlayer, runCommand, timers, playStep, judge, onPhaseEnter: enterPhase,
      rebuildLobby: (plan) => {
        S = build({ ...S.opts, startAt: plan.startAt, matchNonce: freshNonce(S.opts.matchNonce, plan.resetN) });
      },
      onResume: retell,
      releaseSeat: (p) => { delete S.encounter?.strikeAt['seat:' + p.id]; },
      checkProgress: () => kit.judge(),
      onConnectionChanged: ({ hostDrop }) => {
        if (hostDrop) kit.cancelAllHolds('host-disconnected');
      },
      onConnectionSettled: ({ connected, wasHost }) => {
        if (connected && wasHost) retell();
      },
    },
  });

  function build(opts) {
    const saved = {
      roomId: opts.roomId || 'minotaur-room-a',
      seed: Number.isInteger(opts.seed) ? opts.seed : 0,
      matchNonce: opts.matchNonce ?? 0,
      startAt: Number.isFinite(opts.startAt) ? Math.floor(opts.startAt) : 0,
    };
    if (opts.graph) saved.graph = clone(opts.graph);
    const raw = saved.graph || fixture.config().graph;
    const graph = buildGraph(raw);
    for (const node of raw) if (node.forbidden === true) graph.get(node.id.trim()).forbidden = true;
    const validation = validateLayout(graph);
    return {
      opts: saved, graph, validation, real: saved.startAt, lastReal: saved.startAt, vt: 0,
      host: null, hostPaused: false, pauseOnHostDisconnect: true,
      camp: null, preStopCamp: null, stopped: false, stopGeneration: 0,
      players: new Map(), items: new Map(), seen: new Map(), holds: new Map(), holdN: 0,
      breatherElapsed: 0, log: [], privateLog: [], encounter: null, outcome: null,
    };
  }

  const able = (p) => p && p.connected && !p.downed && p.trackingState === 'tracking';
  const adjacent = (from, to) => S.graph.get(from)?.connections.includes(to) === true;
  const inRange = (from, to) => from === to || adjacent(from, to);

  function enterPhase(ph) {
    if (!PLAY.includes(ph)) {
      S.encounter = null;
      return;
    }
    const count = ph === 'R1' ? 1 : ph === 'R3' ? S.players.size : 0;
    S.encounter = {
      deadline: S.vt + (ph === 'R3' ? COIL_LIMIT_MS : REHEARSAL_LIMIT_MS),
      nextCoil: ph === 'R3' ? S.vt + CYCLE_MS : null,
      nextSwarm: count ? S.vt + SWARM_CYCLE_MS : null,
      denied: false, attacks: [], hits: [], withdrawnUntil: null, strikeAt: {},
      spawn: Array.from({ length: count }, (_, i) => ({
        id: 'flood-spawn-' + (i + 1), nodeId: ANCHORS[i % ANCHORS.length],
        // DESIGN DRAFT: one training hit or two finale hits to repel each spawn.
        pressure: ph === 'R1' ? 20 : 40,
      })),
    };
    if (ph !== 'R1') coil();
    kit.log('round-objective', { objective: {
      R1: 'Repel the flood-spawn at the fork.',
      R2: 'Clear the denied door from an adjacent node.',
      R3: 'Clear the door and hold all three seals together for five seconds.',
    }[ph] });
  }

  function coil() {
    const e = S.encounter;
    e.denied = true;
    for (const ch of S.holds.values()) {
      if (ch.kind === SEAL && ch.nodeId === DOOR) kit.cancelHold(ch.playerId, 'door-denied');
    }
    e.attacks.push({ kind: 'coil', nodeId: DOOR, hitAt: S.vt + TELL_MS });
    kit.log('roar', { scope: 'whole-house', deniedNode: DOOR, hitInMs: TELL_MS });
  }

  function retell() {
    if (!S.encounter) return;
    for (const attack of S.encounter.attacks) attack.hitAt = S.vt + TELL_MS;
    kit.log('tells-resumed');
  }

  function overlapAt() {
    if (S.encounter.denied) return null;
    const seals = Array.from(S.holds.values()).filter((ch) => {
      const p = kit.player(ch.playerId);
      return ch.kind === SEAL && able(p) && p.nodeId === ch.nodeId &&
        S.vt < ch.leaseExpiresAt && ch.stopGeneration === S.stopGeneration;
    });
    const trio = ANCHORS.map((node) => seals.find((ch) => ch.nodeId === node));
    if (!trio.every(Boolean)) return null;
    return Math.max(...trio.map((ch) => ch.startedAt)) + SEAL_MS;
  }

  function timers({ edge, future }) {
    const e = S.encounter;
    edge(e.deadline);
    edge(e.nextCoil);
    edge(e.nextSwarm);
    for (const attack of e.attacks) edge(attack.hitAt);
    for (const ch of S.holds.values()) if (ch.kind === CLEAR) edge(ch.completeAt);
    if (kit.phase() === 'R3') future(overlapAt());
  }

  function playStep(dt) {
    kit.stepClock(dt);
    kit.expireHolds();
    const e = S.encounter;
    kit.batch(() => {
      if (S.vt >= e.deadline) return;
      const due = e.attacks.filter((attack) => attack.hitAt <= S.vt);
      e.attacks = e.attacks.filter((attack) => attack.hitAt > S.vt);
      for (const attack of due) {
        for (const p of kit.playersSorted()) {
          if (!able(p) || p.nodeId !== attack.nodeId) continue;
          p.hp = Math.max(0, p.hp - (attack.kind === 'coil' ? BOSS_DAMAGE : SWARM_DAMAGE));
          kit.cancelHold(p.id, 'damaged');
          kit.log('damage', { playerId: p.id, source: attack.kind });
          if (p.hp === 0) kit.down(p.id, { source: attack.kind });
        }
      }
      if (e.nextCoil !== null && S.vt >= e.nextCoil) {
        e.nextCoil += CYCLE_MS;
        if (!(S.vt < e.withdrawnUntil)) coil();
      }
      if (e.nextSwarm !== null && S.vt >= e.nextSwarm) {
        e.nextSwarm += SWARM_CYCLE_MS;
        for (const nodeId of new Set(e.spawn.filter((spawn) => spawn.pressure > 0).map((spawn) => spawn.nodeId))) {
          e.attacks.push({ kind: 'flood-spawn', nodeId, hitAt: S.vt + TELL_MS });
          kit.log('swarm-tell', { nodeId, hitInMs: TELL_MS });
        }
      }
      for (const ch of S.holds.values()) {
        if (ch.kind !== CLEAR || ch.completeAt > S.vt) continue;
        kit.cancelHold(ch.playerId, 'cleared');
        e.denied = false;
        e.attacks = e.attacks.filter((attack) => attack.kind !== 'coil');
        kit.log('door-cleared', { nodeId: DOOR, playerId: ch.playerId });
      }
    });
  }

  function report(ph, event) {
    const key = Object.keys(event)[0];
    const reporter = CAMP.createPhaseReporter(DEFINITION_ID, ph, (data) => data[key] === true);
    S.camp = key === 'failed'
      ? CAMP.failCampaign(S.camp, reporter, event, S.real)
      : CAMP.reportPhaseOutcome(S.camp, reporter, event, S.real);
    if (S.camp.phase === 'DEBRIEF') S.camp = CAMP.finishDebrief(S.camp, S.real);
    if (PLAY.includes(ph)) {
      kit.cancelAllHolds('round-ended');
      S.encounter = null;
    }
    kit.syncPhase();
  }

  function judge(ph) {
    const e = S.encounter;
    const { living, size } = kit.rosterStatus();
    if (S.vt >= e.deadline || living < MIN_PLAYERS || size < MIN_PLAYERS) {
      S.outcome = S.vt >= e.deadline ? (ph === 'R3' ? 'COIL_CLOSED' : 'ROUND_TIME_UP')
        : living === 0 ? 'PARTY_WIPED' : 'INSUFFICIENT_ROSTER';
      report(ph, { failed: true, outcome: S.outcome });
      kit.log('failed', { outcome: S.outcome });
      return;
    }
    const overlap = ph === 'R3' ? overlapAt() : null;
    const won = (ph === 'R1' && e.spawn.every((spawn) => spawn.pressure === 0)) ||
      (ph === 'R2' && !e.denied) || (overlap !== null && S.vt >= overlap);
    if (!won) return;
    if (ph === 'R3') {
      S.outcome = 'LEVIATHAN_THREE_SEALS';
      kit.log('complete', { outcome: S.outcome });
    }
    report(ph, { complete: true });
  }

  function begin(pid) {
    if (pid !== S.host) return fail('NOT_HOST', 'Only the host can begin.');
    if (kit.phase() !== 'LOBBY') return fail('WRONG_PHASE', 'Begin from the lobby.');
    if (S.players.size < MIN_PLAYERS) return fail('MIN_PLAYERS', SOLO_NOTICE);
    if (!S.validation.ok) return S.validation;
    if (!kit.playersSorted().every(able)) return fail('ROSTER_NOT_READY', 'Every seat must be connected and tracking.');
    S.camp = CAMP.createCampaign(DEFINITION_ID, 'PROGRESSIVE', {
      runId: 'leviathan-' + S.opts.roomId, hostActorId: pid, layoutId: S.opts.roomId,
      partyAtStart: kit.playersSorted().map((p) => p.id), seed: S.opts.seed, now: S.real,
    });
    return ok({ phase: kit.phase(), minPlayers: MIN_PLAYERS, soloAvailable: false });
  }

  function start(pid) {
    if (pid !== S.host) return fail('NOT_HOST', 'Only the host can start.');
    if (kit.phase() !== 'PREP') return fail('WRONG_PHASE', 'Start from prep.');
    if (S.players.size < MIN_PLAYERS || !kit.playersSorted().every(able)) {
      return fail('ROSTER_NOT_READY', 'At least three seats must be connected and tracking.');
    }
    report('PREP', { ready: true });
    return ok({ phase: kit.phase() });
  }

  function move(p, to) {
    if (!MOVING.includes(kit.phase())) return fail('WRONG_PHASE', 'Movement is unavailable.');
    if (typeof to !== 'string' || !adjacent(p.nodeId, to) || S.graph.get(to)?.forbidden) {
      return fail('NOT_ADJACENT', 'Choose an adjacent playable node.');
    }
    if (S.encounter?.denied && to === DOOR) return fail('NODE_DENIED', 'A teammate needs to clear the door.');
    kit.cancelHold(p.id, 'bearer-moved');
    p.nodeId = to;
    return ok({ nodeId: to });
  }

  function strike(p, targetId) {
    const e = S.encounter;
    const boss = targetId === 'leviathan' && kit.phase() === 'R3';
    const spawn = e.spawn.find((entry) => entry.id === targetId && entry.pressure > 0);
    if (!(boss && inRange(p.nodeId, DOOR)) && !(spawn && inRange(p.nodeId, spawn.nodeId))) {
      return fail('TARGET_UNAVAILABLE', 'Approach an active target.');
    }
    if (boss && S.vt < e.withdrawnUntil) return fail('TARGET_UNAVAILABLE', 'The serpent has withdrawn.');
    if (kit.isBusy(p.id)) return fail('ALREADY_CHANNELLING', 'Release your hold before striking.');
    const strikeKey = 'seat:' + p.id;
    if (S.vt < (e.strikeAt[strikeKey] ?? -Infinity) + STRIKE_COOLDOWN_MS) {
      return fail('COOLDOWN', 'Wait before striking again.');
    }
    // Prefix the key so arbitrary player IDs cannot address object prototype properties.
    e.strikeAt[strikeKey] = S.vt;
    if (spawn) {
      spawn.pressure = Math.max(0, spawn.pressure - STRIKE_DAMAGE);
      return ok({ repelled: spawn.pressure === 0 });
    }
    e.hits = e.hits.filter((t) => S.vt - t < STUN_WINDOW_MS);
    e.hits.push(S.vt);
    if (e.hits.length * STRIKE_DAMAGE >= STUN_DAMAGE) {
      e.hits = [];
      e.withdrawnUntil = S.vt + WITHDRAW_MS;
      e.attacks = e.attacks.filter((attack) => attack.kind !== 'coil');
      kit.log('serpent-withdrew', { durationMs: WITHDRAW_MS });
    }
    return ok({ withdrawn: S.vt < e.withdrawnUntil });
  }

  function beginHold(p, kind, duration) {
    const node = kind === CLEAR ? DOOR : p.nodeId;
    if (Array.from(S.holds.values()).some((ch) => ch.kind === kind && ch.nodeId === node)) {
      return fail('ANCHOR_BUSY', 'Another player is holding here.');
    }
    const { ch, err } = kit.newHold(p.id, kind, node, duration);
    return err || ok(kit.holdResult(ch));
  }

  function runCommand(pid, cmd) {
    const p = kit.player(pid);
    switch (cmd.type) {
      case 'allStop': return kit.doAllStop(pid);
      case 'resume': return kit.resume(pid);
      case 'trackingState': return kit.setTrackingState(pid, cmd.state);
      case 'begin': return begin(pid);
      case 'start': return start(pid);
      case 'skipBreather': return kit.skipBreather(pid);
      case 'holdAck':
      case 'cancel':
        if (kit.holdOf(pid) && (typeof cmd.channelId !== 'string' || !cmd.channelId)) {
          return fail('INVALID_COMMAND', 'channelId required.');
        }
        return cmd.type === 'holdAck' ? kit.holdAck(pid, cmd) : kit.cancelCommand(pid, cmd);
      default: break;
    }
    if (!able(p)) return fail('PLAYER_UNAVAILABLE', 'You must be connected, tracking and upright.');
    if (cmd.type === 'move') return move(p, cmd.toNodeId);
    if (!kit.isPlay()) return fail('WRONG_PHASE', 'No encounter is active.');
    switch (cmd.type) {
      case 'beginSeal':
        if (kit.phase() !== 'R3' || !ANCHORS.includes(p.nodeId)) {
          return fail('NOT_AT_SEAL', 'Reach a finale anchor.');
        }
        if (p.nodeId === DOOR && S.encounter.denied) return fail('NODE_DENIED', 'Clear the door first.');
        return beginHold(p, SEAL, SEAL_MS);
      case 'beginClear':
        if (!S.encounter.denied || !adjacent(p.nodeId, DOOR)) {
          return fail('NO_DENIAL_IN_RANGE', 'Clear the denied door from an adjacent node.');
        }
        return beginHold(p, CLEAR, CLEAR_MS);
      case 'strike': return strike(p, cmd.targetId);
      default: return fail('UNKNOWN_COMMAND', 'Unknown encounter command.');
    }
  }

  function dispatch(pid, cmd, real) {
    const result = kit.dispatch(pid, cmd, real);
    return typeof cmd?.commandId === 'string' ? { ...result, commandId: cmd.commandId } : result;
  }

  function getSnapshot(pid) {
    const p = kit.player(pid);
    const ph = kit.phase();
    const e = S.encounter;
    const hold = p && kit.holdOf(pid);
    const overlap = ph === 'R3' ? overlapAt() : null;
    return {
      type: 'snapshot', scenarioId: SCENARIO_ID, at: S.vt, stopGeneration: S.stopGeneration,
      round: { id: 'LEVIATHAN', state: ph, complete: ['COMPLETE', 'FAILED'].includes(ph) },
      stop: kit.stopView(),
      you: p ? { id: p.id, nodeId: p.nodeId, hp: p.hp, trackingState: p.trackingState,
        downed: p.downed, hold: hold ? kit.holdView(hold) : null } : null,
      nodes: Array.from(S.graph.values(), clone),
      players: kit.playersSorted().map(({ id, name, nodeId, connected, downed }) => ({ id, name, nodeId, connected, downed })),
      haunt: {
        phase: ph, scenarioId: SCENARIO_ID, status: 'DESIGN DRAFT', host: S.host, hostPaused: S.hostPaused,
        minPlayers: MIN_PLAYERS, maxPlayers: MAX_PLAYERS, soloAvailable: false, soloNotice: SOLO_NOTICE,
        outcome: S.outcome, anchors: [...ANCHORS], sealDurationMs: SEAL_MS,
        overlapRemainingMs: overlap === null ? null : overlap - S.vt,
        deniedNode: e?.denied ? DOOR : null,
        deadlineRemainingMs: e ? e.deadline - S.vt : null,
        floodSpawn: e ? clone(e.spawn) : [],
        attacks: e ? e.attacks.map(({ kind, nodeId, hitAt }) => ({ kind, nodeId, hitInMs: hitAt - S.vt })) : [],
      },
    };
  }

  function checkpoint() {
    return clone({ v: 1, scenarioId: SCENARIO_ID, opts: S.opts, ...kit.checkpointCore(),
      encounter: S.encounter, outcome: S.outcome });
  }

  function restore(input, realNow) {
    const cp = clone(typeof input === 'string' ? JSON.parse(input) : input);
    if (cp?.v !== 1 || cp.scenarioId !== SCENARIO_ID) throw new TypeError('Invalid Leviathan checkpoint.');
    S = build(cp.opts);
    kit.restoreCore(cp, newPlayer, realNow);
    S.encounter = cp.encounter;
    S.outcome = cp.outcome;
    // DESIGN DRAFT: process downtime breaks contact. Require fresh live holds after restore.
    kit.cancelAllHolds('restored');
    return api;
  }

  S = build(options);
  const api = {
    addPlayer: kit.addPlayer, join: kit.addPlayer, setConnected: kit.setConnected, setTrackingState: kit.setTrackingState,
    dispatch, command: dispatch, advanceTo: kit.advanceTo, forceAllStop: kit.forceAllStop,
    expireSeats: kit.expireSeats, expireSeat: (pid, real) => kit.expireSeats([pid], real),
    getSnapshot, snapshot: getSnapshot, getDirectorSnapshot: () => ({
      ...getSnapshot(), director: { encounter: clone(S.encounter), privateLog: kit.getPrivateLog() },
    }),
    getPrivateLog: kit.getPrivateLog, getLog: kit.getLog, getRecentLog: kit.getRecentLog,
    getPhase: kit.phase, phase: kit.phase, getNow: () => S.vt, getHost: () => S.host,
    getStopGeneration: () => S.stopGeneration, getCampaign: () => clone(S.camp),
    getGraph: () => new Map(Array.from(S.graph, ([id, node]) => [id, clone(node)])),
    isHostPaused: () => S.hostPaused, checkpoint, restore,
    reset: (opts) => { S = build({ ...S.opts, ...opts }); return api; },
  };
  if (options.checkpoint) restore(options.checkpoint, options.startAt);
  return api;
}

module.exports = { createLeviathanHaunt, createHaunt: createLeviathanHaunt, SCENARIO_ID,
  DEFINITION_ID, MIN_PLAYERS, MAX_PLAYERS, ANCHORS, SEAL_MS, CLEAR_MS };


