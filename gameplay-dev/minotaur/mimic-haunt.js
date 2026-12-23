'use strict';

/*
 * Android mimic (H10-02.third-call, "3rd call") authoritative haunt director, built on haunt-kit.js.
 * Binding spec: C:/haunt-work/wave15/specs/H10-02-android-mimic.md. Every number not tagged OWNER / LOCKED there is DESIGN DRAFT.
 *
 * R3: the android walks to whatever it hears. Two calls pull it close (it searches the room after each), a third call must drag
 * it across the vent (spine), where a timed breaker cut drops it. CAPTURE (1500 ms on-screen hold, host-reported stillness,
 * android down, at spine), core pull, then a shutdown hold (duo: both; 3+: all but one non-idle seat, at least 2, DESIGN DRAFT).
 * A third failed third call loses. Solo: hard.
 */

const { buildGraph } = require('./engine.js');
const fixture = require('./fixture.js');
const contract = require('../minotaur-scene/sandbox/contract.cjs');
const CAMP = require('../minotaur-scene/sandbox/content/campaign-lifecycle.cjs');
const {
  createHauntKit, normalizeNonce, freshNonce, damageWindow, floorMs, clone, fail, ok,
  PLAY, MOVING, TERMINAL, PLAYABLE_NODES,
  HOLD_LEASE_MS, BREATHER_MS, DISCONNECT_GRACE_MS, MAX_PLAYERS,
} = require('./haunt-kit.js');
const { soak, force } = require('./haunt-shop.js');

const SCENARIO_ID = 'H10-02.third-call';
const DEFINITION_ID = 'campaign.tribute-is-due.draft';
const WIN_OUTCOME = 'MIMIC_SHUT_DOWN';
const CALLS_X3_OUTCOME = 'THIRD_CALL_FAILED_X3';
const RECOVERED_X3_OUTCOME = 'ANDROID_RECOVERED_X3';
const PARTY_WIPED_OUTCOME = 'PARTY_WIPED';
const INSUFFICIENT_ROSTER_OUTCOME = 'INSUFFICIENT_ROSTER';
const ROUND_TIME_UP_OUTCOME = 'ROUND_TIME_UP';

const VENT_NODE = 'spine';
const DEN_NODE = 'mouth';
const CALL_ROOMS = Object.freeze(['corner-a', 'corner-b', 'hall', 'hall-fork', 'mouth', 'tribute-door']);
const SECOND_ROOMS = Object.freeze(['corner-b', 'hall-fork', 'tribute-door']); // O-1: call 2 must leave it beside the vent
const SPAWN_CYCLE = Object.freeze(['corner-a', 'corner-b', 'spine']);

const CALL_KIND = 'mimic-call';
const CUT_KIND = 'mimic-cut';
const CAPTURE_KIND = 'mimic-capture';
const CORE_KIND = 'mimic-core';
const DEFUSE_KIND = 'mimic-defuse';

const CALL_MS = 2000;
const CALL_MAX_MS = 5000; // cap: one seat cannot squat the single call channel
const SOLO_DELAY_MS = 12000;
const CUT_MS = 3000; // OWNER
const CUT_MAX_MS = 4500;
const HOP_MS = Object.freeze([8000, 7500, 7000]); // by tier
const SEARCH_MS = 20000;
const VENT_RETURN_MS = 5000;
const DOWN_MS = 20000;
const DOWN_RESUME_MIN_MS = 8000;
const CAPTURE_MS = 1500; // OWNER
const CAPTURE_MAX_MS = 4500;
const STILL_FRESH_MS = 500;
const CORE_MS = 3000;
const CORE_MAX_MS = 6000;
const CORE_CLAIM_MS = 8000; // the captor's head start on the core; after it any eligible seat may pull (no silent squat)
const DEFUSE_MS = 5000; // SOURCE
const DEFUSE_CAP_MS = 20000;
const HOLD_COOLDOWN_MS = 3000;
const HOLD_COOLDOWN_REASONS = Object.freeze(['cancel', 'released', 'bearer-moved', 'lease-expired', 'tracking-lost',
  'disconnected', 'player-downed', 'hold-cap', 'overloaded', 'breaker-jammed', 'fizzled', 'moved']);
const ARC_FIRST_MS = 3000;
const ARC_EVERY_MS = 20000;
const RUSH_FIRST_MS = 12000;
const RUSH_EVERY_MS = Object.freeze([30000, 27000, 24000]); // by tier; solo x1.5
const SOLO_RUSH_FACTOR = 1.5;
const ROOM_TELL_MS = 1500;
const RUSH_DAMAGE = 20; // LOCKED (arc too)
const SPARK_HP = 20; // LOCKED
const SPARK_DAMAGE = 10; // LOCKED
const SPARK_HOP_MS = 4000;
const SPARK_ATTACK_MS = 6000;
const SPARK_STAGGER_MS = 1500;
const SPARK_TELL_MS = 1000;
const SPARK_REFILL_MS = 30000;
const SPARK_CAP = 4;
const R1_SPARKS = 3;
const R2_WAVE = 2;
const ROUND_LIMIT_MS = Object.freeze([300000, 300000, 360000]);
const BOSS_HP_PARTY = 200; // LOCKED
const BOSS_HP_SOLO = 100; // LOCKED
const STRIKE_DAMAGE = 20; // LOCKED
const PUNCH_DAMAGE = 10; // LOCKED
const STRIKE_COOLDOWN_MS = 1000;
const SUPPRESS_DAMAGE = 50; // LOCKED
const SUPPRESS_WINDOW_MS = 5000;
const SUPPRESSED_MS = 12000;
const RECOVERY_LOSS = 3;
const FAILED_CALL_LOSS = 3; // OWNER
const PLAYER_HP = 100;
const REVIVE_MS = 3000;
const REVIVE_HP = 50; // LOCKED
const IDLE_MS = 45000; // 3+ seats: this long with no accepted action and a seat stops counting until it acts
const SIDESTEP_WINDOW_MS = 500;
const TRACKING_IMMUNITY_DELAY_MS = 2500;
const MIN_PLAYERS = 1;

const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

// ------------------------------------------------------------ the walk (pure: the winnability proof uses these)
const GRAPH = buildGraph(fixture.config().graph);
const nbr = (graph, id) => graph.get(id).connections.filter((n) => graph.get(n) && !graph.get(n).forbidden).sort(cmp);
function distMap(src, graph = GRAPH) {
  const d = new Map([[src, 0]]);
  if (!graph.get(src)) return d;
  const q = [src];
  while (q.length) {
    const c = q.shift();
    for (const n of nbr(graph, c)) if (!d.has(n)) { d.set(n, d.get(c) + 1); q.push(n); }
  }
  return d;
}
// Shortest path, ties to the ordinal-first next node.
function walkPath(from, to, graph = GRAPH) {
  const d = distMap(to, graph);
  const path = [from];
  while (path[path.length - 1] !== to) {
    const cur = path[path.length - 1];
    const next = nbr(graph, cur).find((n) => d.get(n) === d.get(cur) - 1);
    if (next === undefined) return null;
    path.push(next);
  }
  return path;
}
const crossesVent = (from, room) => walkPath(from, room).includes(VENT_NODE);

const sparkCap = (n, tier) => (n <= 1 ? tier + 1 : Math.min(SPARK_CAP, n + tier));

function createMimicHaunt(options = {}) {
  let S;

  const kit = createHauntKit({
    getState: () => S,
    rosterGate: true,
    privateTracking: true,
    hooks: {
      timers,
      playStep,
      runCommand,
      judge: judgeRun,
      judgeUnsettled,
      checkProgress,
      validateChannels,
      cancelChannels: cancelChannelExtras,
      cancelPlayerChannels: cancelRevivesBy,
      isChannelling: (pid) => S.revives.some((r) => r.reviverId === pid),
      onHoldCancelled,
      onAllStop: () => { voidThirdWalk('all-stop'); oweDownTime(); },
      onResume: thaw,
      onPhaseEnter: (ph) => beginRound(Number(ph.slice(1))),
      onConnectionChanged,
      onRosterReconciled: (ctx) => { if (ctx.hostResumed) grantDownTime(); },
      onSeatStateChanged,
      releaseSeat,
      rebuildLobby: (plan) => { S = build({ ...S.opts, matchNonce: freshNonce(S.opts.matchNonce, plan.resetN), startAt: plan.startAt }); },
      newPlayer: () => seatDefaults(),
      afterJoin,
    },
  });
  const {
    phase, activeLogicalPhase, log, plog, player, playersSorted, isBusy, newHold, holdResult, cancelHold,
    advanceTo, doAllStop, forceAllStop, addPlayer, setConnected, setTrackingState, expireSeats, getLog, getRecentLog,
  } = kit;

  const seatDefaults = () => ({
    nodeId: 'hall', hp: PLAYER_HP, strikeAt: null, holdCdUntil: null, stillAt: null, movedAt: null, overloadedCh: null, idleMs: 0,
  });
  const freshAndroid = () => ({ node: DEN_NODE, walk: null, pending: null, searchUntil: null, ventsUntil: null, down: null });
  const freshMimic = () => ({
    android: freshAndroid(), used: [], pulls: 0, failed: 0, attempt: 1, practice: null, creditMs: 0,
    cutterVoidUsed: false, frozen: false, lastRushPick: null, nextRushAt: null, moves: [],
  });

  function build(opts) {
    const layout = contract.layouts.find((l) => l.roomId === opts.roomId);
    if (!layout) throw new TypeError(`unknown room ${opts.roomId}`);
    const seed = (Number.isInteger(opts.seed) ? opts.seed : 0) >>> 0;
    const matchNonce = opts.matchNonce !== undefined ? normalizeNonce(opts.matchNonce) : 0;
    const startAt = Number.isFinite(opts.startAt) ? Math.floor(opts.startAt) : 0;
    const trackingImmunityDelayMs = floorMs(opts.trackingImmunityDelayMs, TRACKING_IMMUNITY_DELAY_MS);
    const pauseOnHostDisconnect = opts.pauseOnHostDisconnect !== false;
    const st = {
      opts: { roomId: opts.roomId, seed, matchNonce, startAt, pauseOnHostDisconnect, trackingImmunityDelayMs },
      layout,
      graph: buildGraph(fixture.config().graph),
      real: startAt, lastReal: startAt, vt: 0, host: null,
      players: new Map(), items: new Map(), camp: null, preStopCamp: null,
      N: 0,
      mimic: freshMimic(),
      sparks: [], sparkSerial: 0, spawnCursor: 0, wave: 0, nextRefillAt: null,
      attacks: [], atkN: 0,
      boss: { ...damageWindow.create(), hp: BOSS_HP_PARTY, maxHp: BOSS_HP_PARTY, recoveries: 0, outcome: null, completedAt: null },
      revives: [],
      roundDeadlineAt: null,
      holds: new Map(), holdN: 0, breatherElapsed: 0,
      stopped: false, stopGeneration: 0, stoppedAt: null, stoppedBy: null,
      hostPaused: false, pauseOnHostDisconnect, trackingImmunityDelayMs,
      seen: new Map(), log: [], privateLog: [],
      rep: null,
    };
    const D = DEFINITION_ID;
    const done = (e) => e.complete === true;
    const failPred = (e) => e.failed === true;
    st.rep = {
      PREP: CAMP.createPhaseReporter(D, 'PREP', (e) => e.ready === true),
      R1: CAMP.createPhaseReporter(D, 'R1', done),
      R2: CAMP.createPhaseReporter(D, 'R2', done),
      R3: CAMP.createPhaseReporter(D, 'R3', done),
      fail: {
        R1: CAMP.createPhaseReporter(D, 'R1', failPred),
        R2: CAMP.createPhaseReporter(D, 'R2', failPred),
        R3: CAMP.createPhaseReporter(D, 'R3', failPred),
      },
    };
    return st;
  }

  // ------------------------------------------------------------ helpers
  const isAble = (p) => Boolean(p) && p.connected && !p.downed && p.trackingState === 'tracking';
  const isTargetable = (p) => isAble(p) && !p.trackingImmune;
  const isStunned = () => damageWindow.suppressed(S.boss, S.vt);
  const tier = () => Math.min(2, S.boss.recoveries + S.mimic.failed);
  const hops = (a, b) => { const v = distMap(a, S.graph).get(b); return v === undefined ? Infinity : v; };
  const r3Live = () => activeLogicalPhase() === 'R3' && S.boss.outcome === null;
  const holdsOrdered = () => kit.holdEntriesByPriority().map(([, ch]) => ch);
  const holdsOfKind = (kind) => holdsOrdered().filter((c) => c.kind === kind);
  const liveAt = (ch, at) => ch.stopGeneration === S.stopGeneration && ch.leaseExpiresAt > at;
  const unsettledBefore = (dt) => playersSorted().some((p) => !p.connected && (p.goneMs || 0) - dt >= DISCONNECT_GRACE_MS);
  const settled = () => kit.rosterStatus().settled;
  // The third call now running (walking, or waiting on the solo delay).
  const thirdCall = () => {
    const a = S.mimic.android;
    return a.pending || (a.walk && a.walk.kind === 'third' ? a.walk : null);
  };
  const androidState = () => {
    const a = S.mimic.android;
    if (a.down) return a.down.coreOut ? 'CORE_OUT' : 'DOWN';
    if (a.ventsUntil !== null) return 'VENTS';
    if (isStunned()) return 'SUPPRESSED';
    if (a.walk) return 'WALKING';
    if (a.searchUntil !== null) return 'SEARCHING';
    return 'IDLE';
  };

  // ------------------------------------------------------------ roles
  // A restriction is waived only when no other seat is left to take the step: a drop or a down never hands it back.
  const idle = (p) => S.players.size >= 3 && p.idleMs >= IDLE_MS;
  function restricted(pid, barred, counts = () => true) {
    return barred.includes(pid) && playersSorted().some((p) => !barred.includes(p.id) && counts(p));
  }
  // Only the capture restriction (4+ retained seats) forgets idle seats. "Caller cannot cut" never does, so two seats must always act.
  const captureRestricted = (pid) => restricted(pid, captureBarred(), (p) => !idle(p));
  // The seats the final hold counts: every retained one that is not idle (holdersNeeded says how many must hold).
  const shutdownCrew = () => playersSorted().filter((p) => !idle(p));
  const cutBarred = () => { const c = thirdCall(); return S.N >= 2 && c ? [c.by] : []; };
  const captureBarred = () => {
    const d = S.mimic.android.down;
    return S.players.size >= 4 && d ? [d.caller, d.cutter] : [];
  };
  function coreConflict(pid) {
    const d = S.mimic.android.down;
    if (pid === d.captor) return false;
    if (isAble(player(d.captor)) && S.vt < d.coreFreeAt) return true;
    // the captor is out or too slow: the capture restriction applies to whoever steps in (the captor's own seat aside)
    return captureRestricted(pid);
  }

  // ------------------------------------------------------------ calls and walking
  function roomRefusal(room, ph) {
    const m = S.mimic;
    if (!CALL_ROOMS.includes(room)) return fail('NOT_A_CALL_ROOM', 'no call can be made from here');
    if (ph === 'R3') {
      if (m.used.includes(room)) return fail('ROOM_USED', 'it will not fall for that room again');
      if (m.pulls === 1 && !SECOND_ROOMS.includes(room)) return fail('NOT_A_SECOND_ROOM', 'the second call must come from beside the vent');
    }
    if ((ph === 'R3' ? m.android.node : DEN_NODE) === room) return fail('ANDROID_ALREADY_HERE', 'it is already in that room');
    return null;
  }

  function startWalk(room, by, kind) {
    const a = S.mimic.android;
    const path = walkPath(a.node, room, S.graph);
    a.searchUntil = null;
    a.walk = { room, by, kind, path, i: 0, nextStepAt: S.vt + HOP_MS[tier()] };
    log('android-walking', { path, by, call: kind === 'third' ? 3 : S.mimic.pulls });
  }

  function finishCall(pid, room) {
    const m = S.mimic;
    m.attempt += 1;
    if (activeLogicalPhase() === 'R2') {
      m.practice = { by: pid, path: walkPath(DEN_NODE, room, S.graph) };
      log('practice-call', { playerId: pid, path: m.practice.path });
      return { callNumber: 0, path: m.practice.path };
    }
    const third = m.pulls >= 2;
    m.used.push(room);
    if (!third) m.pulls += 1;
    const callNumber = third ? 3 : m.pulls;
    log('call-made', { playerId: pid, nodeId: room, callNumber, try: third ? m.failed + 1 : null });
    if (third && S.N === 1) {
      m.android.pending = { room, by: pid, soundsAt: S.vt + SOLO_DELAY_MS };
      return { callNumber, soundsAt: m.android.pending.soundsAt };
    }
    startWalk(room, pid, third ? 'third' : 'pull');
    return { callNumber, path: m.android.walk.path.slice() };
  }

  function soundPendingCall() {
    const a = S.mimic.android;
    const c = a.pending;
    if (!c || S.vt < c.soundsAt) return;
    a.pending = null;
    startWalk(c.room, c.by, 'third');
  }

  function stepWalk() {
    const a = S.mimic.android;
    const w = a.walk;
    if (!w || isStunned() || S.vt < w.nextStepAt) return;
    w.i += 1;
    a.node = w.path[w.i];
    log('android-moved', { nodeId: a.node });
    if (w.i < w.path.length - 1) { w.nextStepAt = S.vt + HOP_MS[tier()]; return; }
    a.walk = null;
    if (w.kind === 'third') { failThirdCall('arrived'); return; }
    a.searchUntil = S.vt + SEARCH_MS;
    log('android-searching', { nodeId: a.node });
  }

  // Safety stop, host loss, unsettled roster (and once per run a live cutter's drop): a third call that could still be cut is
  // voided and leaves no trace. A path that misses the vent, or is already past it, is never taken back.
  // Who still counts as a possible cutter ignores tracking (private) and the host's own drop.
  function stillCuttable(w, vent) {
    if (isStunned()) return true; // the hop restarts after the stun
    const leaves = w.nextStepAt + (vent - w.i) * HOP_MS[tier()];
    return holdsOfKind(CUT_KIND).some((ch) => ch.startedAt + CUT_MS < leaves)
      || playersSorted().some((p) => (p.connected || p.id === S.host) && !p.downed && !restricted(p.id, cutBarred()) && Math.max(S.vt, p.holdCdUntil || 0) + CUT_MS < leaves);
  }

  function voidThirdWalk(reason) {
    const a = S.mimic.android;
    const w = a.walk;
    if (!w || w.kind !== 'third' || activeLogicalPhase() !== 'R3' || S.boss.outcome !== null) return false;
    const vent = w.path.indexOf(VENT_NODE);
    if (vent < 0 || w.i > vent || !stillCuttable(w, vent)) return false;
    a.node = w.path[0];
    a.walk = null;
    a.searchUntil = S.vt + SEARCH_MS;
    S.mimic.used = S.mimic.used.filter((r) => r !== w.room);
    S.mimic.attempt += 1;
    for (const ch of holdsOfKind(CUT_KIND)) cancelHold(ch.playerId, 'voided');
    log('call-voided', { nodeId: w.room, reason });
    return true;
  }

  function failThirdCall(reason) {
    const m = S.mimic;
    m.failed += 1;
    m.attempt += 1;
    m.android.down = null;
    m.android.walk = null;
    m.android.ventsUntil = S.vt + VENT_RETURN_MS;
    S.attacks = S.attacks.filter((a) => a.kind !== 'arc');
    for (const ch of holdsOrdered()) if ([CUT_KIND, CAPTURE_KIND, CORE_KIND].includes(ch.kind)) cancelHold(ch.playerId, 'call-failed');
    log('third-call-failed', { reason, failedCalls: m.failed });
  }

  function dropAndroid(cutter) {
    const m = S.mimic;
    const a = m.android;
    const caller = a.walk.by;
    a.walk = null;
    a.down = {
      deadline: S.vt + DOWN_MS, caller, cutter, captor: null, coreFreeAt: null, coreOut: false,
      nextArcAt: S.vt + ARC_FIRST_MS, granted: true,
    };
    // the rush stops while it is down
    for (const atk of S.attacks.filter((x) => x.kind === 'rush')) dropAttack(atk, 'android-down');
    log('android-down', { by: cutter, nodeId: VENT_NODE });
  }

  function lapseDown() {
    const d = S.mimic.android.down;
    if (d && !d.coreOut && S.vt >= d.deadline) failThirdCall('window-lapsed');
  }

  function settleAndroidTimers() {
    const a = S.mimic.android;
    if (a.ventsUntil !== null && S.vt >= a.ventsUntil) {
      a.ventsUntil = null;
      a.node = DEN_NODE;
      log('android-returned', { nodeId: DEN_NODE });
    }
    if (a.searchUntil !== null && S.vt >= a.searchUntil) a.searchUntil = null;
  }

  function oweDownTime() {
    const d = S.mimic.android.down;
    if (!d || d.coreOut) return;
    const done = Math.max(0, ...holdsOfKind(d.captor ? CORE_KIND : CAPTURE_KIND).map((ch) => S.vt - ch.startedAt));
    const need = (d.captor ? 0 : CAPTURE_MS) + CORE_MS - Math.min(done, d.captor ? CORE_MS : CAPTURE_MS);
    if (d.deadline - S.vt > need) d.granted = false;
  }

  function grantDownTime() {
    const d = S.mimic.android.down;
    if (!d || d.coreOut || d.granted || d.deadline - S.vt >= DOWN_RESUME_MIN_MS) return;
    d.deadline = S.vt + DOWN_RESUME_MIN_MS;
    d.granted = true;
  }

  // ------------------------------------------------------------ sparks
  function spawnSpark() {
    const nodeId = SPAWN_CYCLE[S.spawnCursor % SPAWN_CYCLE.length];
    S.spawnCursor += 1;
    S.sparkSerial += 1;
    const e = {
      id: `spark-${S.sparkSerial}`, serial: S.sparkSerial, nodeId, health: SPARK_HP, nextMoveAt: S.vt + SPARK_HOP_MS,
      nextAtkAt: S.vt + SPARK_ATTACK_MS + SPARK_STAGGER_MS * (S.sparkSerial % 3),
    };
    S.sparks.push(e);
    log('spark-spawned', { enemyId: e.id, nodeId });
    jamBreaker();
  }
  const jammed = () => S.sparks.some((e) => e.nodeId === VENT_NODE);
  function jamBreaker() {
    if (jammed()) for (const ch of holdsOfKind(CUT_KIND)) cancelHold(ch.playerId, 'breaker-jammed');
  }

  function nearestHeroes(from) {
    const d = distMap(from, S.graph);
    return playersSorted().filter(isTargetable).map((p) => ({ p, dist: d.has(p.nodeId) ? d.get(p.nodeId) : Infinity }))
      .sort((a, b) => (a.dist - b.dist) || cmp(a.p.nodeId, b.p.nodeId) || cmp(a.p.id, b.p.id));
  }

  function scheduleSparks() {
    if (isStunned()) return;
    for (const e of S.sparks.slice().sort((a, b) => a.serial - b.serial)) {
      const tellOpen = () => S.attacks.some((a) => a.creatureId === e.id);
      if (S.vt >= e.nextAtkAt) {
        e.nextAtkAt = S.vt + SPARK_ATTACK_MS;
        const near = nearestHeroes(e.nodeId)[0];
        if (near && near.dist <= 1 && !tellOpen()) {
          const atk = { id: `atk-${++S.atkN}`, creatureId: e.id, targetId: near.p.id, nodeId: near.p.nodeId, hitAt: S.vt + SPARK_TELL_MS };
          S.attacks.push(atk);
          log('attack-started', { id: atk.id, creatureId: e.id, targetId: atk.targetId, hitInMs: SPARK_TELL_MS });
        }
      }
      if (S.vt >= e.nextMoveAt) {
        e.nextMoveAt = S.vt + SPARK_HOP_MS;
        const near = nearestHeroes(e.nodeId)[0];
        if (near && near.dist > 0 && near.dist !== Infinity && !tellOpen()) {
          e.nodeId = walkPath(e.nodeId, near.p.nodeId, S.graph)[1];
          log('enemy-moved', { enemyId: e.id, nodeId: e.nodeId });
          jamBreaker();
        }
      }
    }
    if (S.nextRefillAt !== null && S.vt >= S.nextRefillAt) {
      S.nextRefillAt = S.vt + SPARK_REFILL_MS;
      while (S.sparks.length < sparkCap(S.N, tier())) spawnSpark();
    }
  }

  // ------------------------------------------------------------ boss tells (rush, arc): one record per attack, many nodes
  function startRoomTell(kind, nodeIds) {
    const atk = { id: `atk-${++S.atkN}`, kind, nodeIds, hitAt: S.vt + ROOM_TELL_MS, evaded: [] };
    S.attacks.push(atk);
    log('attack-started', { id: atk.id, kind, nodeIds, hitInMs: ROOM_TELL_MS });
  }

  // Rotation: the next standing, tracked seat after the last pick (never twice running while another is eligible).
  function nextPick(pool) {
    const m = S.mimic;
    const after = pool.filter((p) => m.lastRushPick === null || cmp(p.id, m.lastRushPick) > 0);
    const p = after[0] || pool[0];
    m.lastRushPick = p.id;
    return p;
  }

  function scheduleBossTells() {
    const m = S.mimic;
    const a = m.android;
    if (!r3Live() || phase() !== 'R3' || isStunned()) return;
    if (a.down) {
      if (S.vt >= a.down.nextArcAt) { a.down.nextArcAt = S.vt + ARC_EVERY_MS; startRoomTell('arc', [VENT_NODE]); }
      return;
    }
    if (m.nextRushAt === null || S.vt < m.nextRushAt) return;
    m.nextRushAt = S.vt + RUSH_EVERY_MS[tier()] * (S.N === 1 ? SOLO_RUSH_FACTOR : 1);
    const pool = playersSorted().filter(isTargetable);
    if (!pool.length) return;
    const caller = a.walk ? player(a.walk.by) : null;
    const first = caller && isTargetable(caller) ? caller : nextPick(pool);
    startRoomTell('rush', [first.nodeId]);
  }

  function dropAttack(a, reason) {
    const i = S.attacks.indexOf(a);
    if (i !== -1) S.attacks.splice(i, 1);
    log('attack-cancelled', { id: a.id, reason });
  }

  // A tell lands on the locked node: tracking loss or a short disconnect never dodges it.
  function resolveDueAttacks() {
    for (const a of S.attacks.slice().sort((x, y) => (x.hitAt - y.hitAt) || cmp(x.id, y.id))) {
      if (S.vt < a.hitAt || !S.attacks.includes(a)) continue;
      S.attacks.splice(S.attacks.indexOf(a), 1);
      if (a.kind) {
        const victims = playersSorted().filter((p) => (p.connected || p.goneMs <= ROOM_TELL_MS) && !p.downed && a.nodeIds.includes(p.nodeId) && !a.evaded.includes(p.id));
        for (const p of victims) damage(p.id, RUSH_DAMAGE, a.kind);
        log('attack-resolved', { id: a.id, kind: a.kind, hit: victims.map((p) => p.id) });
      } else {
        const t = player(a.targetId);
        const e = S.sparks.find((x) => x.id === a.creatureId);
        const hit = Boolean(t && e && (t.connected || t.goneMs <= SPARK_TELL_MS) && !t.downed && t.nodeId === a.nodeId && hops(e.nodeId, t.nodeId) <= 1);
        if (hit) damage(t.id, SPARK_DAMAGE, 'spark');
        log('attack-resolved', { id: a.id, creatureId: a.creatureId, targetId: a.targetId, outcome: hit ? 'hit' : 'missed' });
      }
      if (!PLAY.includes(phase())) return;
    }
  }

  // ------------------------------------------------------------ damage / down / revive / stun
  function damage(pid, amount, source) {
    const p = player(pid);
    p.hp = Math.max(0, p.hp - soak(p, amount));
    log('hit', { playerId: pid, source });
    cancelRevivesBy(pid, 'bearer-damaged'); // a hit never ends an objective hold
    if (p.hp === 0) kit.down(pid, { source });
  }

  function cancelRevivesBy(pid, reason) {
    const mine = S.revives.filter((r) => r.reviverId === pid);
    if (!mine.length) return;
    S.revives = S.revives.filter((r) => r.reviverId !== pid);
    for (const r of mine) log('revive-cancelled', { reviverId: pid, targetId: r.targetId, reason });
  }
  const reviveValid = (r) => {
    const a = player(r.reviverId);
    const b = player(r.targetId);
    return Boolean(a && b && isAble(a) && b.downed && b.connected && hops(a.nodeId, b.nodeId) <= 1 && PLAY.includes(phase()));
  };
  function completeRevives() {
    const due = S.revives.filter((r) => S.vt >= r.completeAt).sort((x, y) => cmp(x.reviverId, y.reviverId));
    if (!due.length) return;
    S.revives = S.revives.filter((r) => !due.some((d) => d.targetId === r.targetId)); // first to finish wins
    for (const r of due) if (reviveValid(r)) kit.revive(r.targetId, { by: r.reviverId });
  }

  function stun(by) {
    for (const ch of holdsOrdered()) if (ch.kind === CALL_KIND || ch.kind === CUT_KIND) cancelHold(ch.playerId, 'stunned');
    for (const a of S.attacks.slice()) {
      if (a.kind === 'rush') S.mimic.nextRushAt = S.vt; // delayed to the end of the stun, never skipped
      dropAttack(a, 'android-stunned');
    }
    log('android-suppressed', { by, durationMs: SUPPRESSED_MS });
  }

  function expireSuppression() {
    if (!damageWindow.recover(S.boss, S.vt, S.boss)) return;
    S.boss.recoveries += 1;
    const w = S.mimic.android.walk;
    if (w) w.nextStepAt = S.vt + HOP_MS[tier()]; // the interrupted hop starts over, so a stun on the vent stays cuttable
    log('android-recovered', { recoveries: S.boss.recoveries });
  }

  // ------------------------------------------------------------ holds
  function onHoldCancelled(ch, pid, reason) {
    const p = player(pid);
    if (!p) return;
    if (HOLD_COOLDOWN_REASONS.includes(reason)) p.holdCdUntil = S.vt + HOLD_COOLDOWN_MS;
    if (reason === 'overloaded') p.overloadedCh = ch.id;
  }
  const cooldownMs = (p) => (p && p.holdCdUntil !== null ? Math.max(0, p.holdCdUntil - S.vt) : 0);

  const HOLD_CAPS = { [CALL_KIND]: CALL_MAX_MS, [CUT_KIND]: CUT_MAX_MS, [CAPTURE_KIND]: CAPTURE_MAX_MS, [CORE_KIND]: CORE_MAX_MS, [DEFUSE_KIND]: DEFUSE_CAP_MS };
  // The cap itself is still a legal finish: the hold ends one ms later.
  function expireCaps() {
    for (const ch of holdsOrdered()) {
      if (S.vt > ch.startedAt + HOLD_CAPS[ch.kind]) cancelHold(ch.playerId, ch.kind === CUT_KIND ? 'overloaded' : 'hold-cap');
    }
  }

  function validateChannels() {
    const ph = phase();
    for (const ch of holdsOrdered()) {
      const p = player(ch.playerId);
      const a = S.mimic.android;
      let good = Boolean(p && isAble(p) && PLAY.includes(ph) && p.nodeId === ch.nodeId && liveAt(ch, S.vt) && S.boss.outcome === null);
      if (good && ch.kind === CAPTURE_KIND) good = Boolean(a.down && !a.down.coreOut && !a.down.captor);
      if (good && ch.kind === CORE_KIND) good = Boolean(a.down && !a.down.coreOut && a.down.captor);
      if (good && ch.kind === DEFUSE_KIND) good = Boolean(a.down && a.down.coreOut);
      if (!good) cancelHold(ch.playerId, 'invalidated');
    }
    jamBreaker();
    S.revives = S.revives.filter((r) => {
      const good = reviveValid(r);
      if (!good) log('revive-cancelled', { reviverId: r.reviverId, targetId: r.targetId, reason: 'invalidated' });
      return good;
    });
  }

  function cancelChannelExtras(reason) {
    for (const r of S.revives.slice()) log('revive-cancelled', { reviverId: r.reviverId, targetId: r.targetId, reason });
    S.revives = [];
    if (!['all-stop', 'host-disconnected', 'host-expired'].includes(reason)) S.attacks = [];
  }

  function thaw() {
    for (const a of S.attacks) a.hitAt = S.vt + (a.kind ? ROOM_TELL_MS : SPARK_TELL_MS);
    if (S.attacks.length) log('attacks-retelegraphed', { count: S.attacks.length });
    grantDownTime();
  }

  // ------------------------------------------------------------ judgement / terminal
  function failRun(outcome) {
    const ph = phase();
    if (!PLAY.includes(ph)) return;
    S.boss.outcome = outcome;
    S.boss.completedAt = S.vt;
    S.camp = CAMP.failCampaign(S.camp, S.rep.fail[ph], { failed: true, reason: outcome }, S.real);
    S.roundDeadlineAt = null;
    kit.cancelAllHolds('failed');
    cancelChannelExtras('failed');
    log('failed', { outcome });
  }
  function judgeScenario() {
    if (S.mimic.failed >= FAILED_CALL_LOSS) failRun(CALLS_X3_OUTCOME);
    else if (S.boss.recoveries >= RECOVERY_LOSS) failRun(RECOVERED_X3_OUTCOME);
  }
  function judgeRun(ph, roster) {
    if (!roster.living) failRun(PARTY_WIPED_OUTCOME);
    else if (S.N >= 2 && roster.size < 2) failRun(INSUFFICIENT_ROSTER_OUTCOME);
    else judgeScenario();
  }
  // Roster losses wait for the reconnect or the expiry batch.
  function judgeUnsettled(ph, roster) {
    if (roster.living === 0 || (S.N >= 2 && roster.size - roster.unsettled.length < 2)) return;
    judgeScenario();
  }

  // ------------------------------------------------------------ rounds
  function beginRound(round) {
    S.roundDeadlineAt = S.vt + ROUND_LIMIT_MS[round - 1];
    S.mimic = freshMimic();
    S.sparks = [];
    S.attacks = [];
    S.spawnCursor = 0;
    S.nextRefillAt = null;
    S.wave = 0;
    damageWindow.clear(S.boss);
    for (const p of playersSorted()) Object.assign(p, { strikeAt: null, holdCdUntil: null, stillAt: null, movedAt: null, overloadedCh: null, idleMs: 0 });
    if (round === 1) {
      for (let i = 0; i < R1_SPARKS; i += 1) spawnSpark();
    } else if (round === 2) {
      S.wave = 1;
      for (let i = 0; i < R2_WAVE; i += 1) spawnSpark();
    } else {
      for (let i = 0; i < sparkCap(S.N, 0); i += 1) spawnSpark();
      S.nextRefillAt = S.vt + SPARK_REFILL_MS;
      S.mimic.nextRushAt = S.vt + RUSH_FIRST_MS;
      log('mimic-finale-ready', { ventNode: VENT_NODE, denNode: DEN_NODE, callRooms: CALL_ROOMS, secondRooms: SECOND_ROOMS });
    }
  }

  function reportClear(round) {
    S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep[`R${round}`], { complete: true }, S.real);
    S.breatherElapsed = 0;
    kit.cancelAllHolds('round-cleared');
    cancelChannelExtras('round-cleared');
    S.sparks = [];
    damageWindow.clear(S.boss);
    S.mimic = freshMimic();
    S.roundDeadlineAt = null;
    for (const p of playersSorted()) Object.assign(p, { hp: PLAYER_HP, downed: false, strikeAt: null, holdCdUntil: null });
    log('round-cleared', { round });
  }

  // The kit calls this after the last seat change and its loss verdict. New work (targets, spawns) starts here.
  function checkProgress() {
    const ph = phase();
    if (!kit.canScheduleActions()) return;
    if (ph === 'R1') {
      if (!S.sparks.length) reportClear(1);
    } else if (ph === 'R2') {
      if (!S.sparks.length && S.wave === 1) {
        S.wave = 2;
        for (let i = 0; i < R2_WAVE; i += 1) spawnSpark();
      }
      if (!S.sparks.length && S.wave === 2 && S.mimic.practice) reportClear(2);
    } else if (ph === 'R3' && S.boss.outcome === WIN_OUTCOME) {
      S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep.R3, { complete: true }, S.real);
      S.camp = CAMP.finishDebrief(S.camp, S.real);
      S.roundDeadlineAt = null;
      kit.cancelAllHolds('complete');
      cancelChannelExtras('complete');
      log('complete', { outcome: WIN_OUTCOME });
    }
    if (!kit.canScheduleActions()) return;
    scheduleBossTells();
    scheduleSparks();
  }

  // ------------------------------------------------------------ tracking immunity
  function activateImmunities() {
    for (const p of playersSorted()) {
      if (p.trackingState !== 'tracking' && !p.trackingImmune && p.trackingLostAtVt !== null &&
          S.vt - p.trackingLostAtVt >= S.trackingImmunityDelayMs) {
        p.trackingImmune = true;
        log('tracking-immunity-active', { playerId: p.id });
      }
    }
  }
  function onSeatStateChanged(p, info) {
    if (info.change === 'down') {
      for (const a of S.attacks.filter((x) => x.targetId === p.id)) dropAttack(a, 'target-down');
      log('downed', { playerId: p.id, source: info.source });
    } else if (info.change === 'revive') {
      p.hp = REVIVE_HP;
      log('revived', { playerId: p.id, by: info.by });
    } else if (info.lost) {
      p.stillAt = null;
      p.movedAt = null;
      log('tracking-lost', { playerId: p.id });
      if (S.trackingImmunityDelayMs === 0) activateImmunities();
    } else if (info.recovered) log('tracking-recovered', { playerId: p.id });
  }

  // ------------------------------------------------------------ clock
  function bankCredit(dt) {
    const m = S.mimic;
    const d = m.android.down;
    if (dt <= 0 || phase() !== 'R3' || !d || !d.coreOut || unsettledBefore(dt)) return;
    if (allHolding(S.vt - dt)) m.creditMs = Math.min(DEFUSE_MS, m.creditMs + dt);
  }
  // DESIGN DRAFT: from 3 retained seats one non-idle seat may be missing, so one seat cannot veto the run; never fewer than two.
  const holdersNeeded = () => Math.max(Math.min(2, S.players.size), S.players.size >= 3 ? shutdownCrew().length - 1 : 0);
  function allHolding(at) {
    const crew = shutdownCrew();
    return crew.filter((p) => {
      const ch = S.holds.get(p.id);
      return isAble(p) && ch && ch.kind === DEFUSE_KIND && p.nodeId === VENT_NODE && liveAt(ch, at);
    }).length >= holdersNeeded();
  }

  // While a seat is past grace (or the android is stunned) the deadlines it freezes slide with the clock.
  function pauseTimers(dt) {
    if (dt <= 0 || !PLAY.includes(phase())) return;
    const m = S.mimic;
    const a = m.android;
    const unsettled = unsettledBefore(dt);
    if (unsettled) {
      // hold cooldowns freeze too, or one running out here would give a lost try another chance
      for (const p of S.players.values()) if (p.holdCdUntil !== null && p.holdCdUntil > S.vt - dt) p.holdCdUntil += dt;
      if (a.walk) a.walk.nextStepAt += dt;
      if (a.pending) a.pending.soundsAt += dt;
      if (a.searchUntil !== null) a.searchUntil += dt;
      if (a.ventsUntil !== null) a.ventsUntil += dt;
      if (a.down) { a.down.deadline += dt; a.down.nextArcAt += dt; if (a.down.coreFreeAt !== null) a.down.coreFreeAt += dt; }
    }
    if (unsettled || damageWindow.suppressed(S.boss, S.vt - dt)) {
      for (const e of S.sparks) { e.nextMoveAt += dt; e.nextAtkAt += dt; }
      if (S.nextRefillAt !== null) S.nextRefillAt += dt;
      if (m.nextRushAt !== null) m.nextRushAt += dt;
    }
  }

  function playStep(dt) {
    kit.stepClock(dt);
    bankCredit(dt); // credit for the interval just elapsed, before anything changes at its end
    // vt stands still during a stop or a host drop, and downed time is not counted
    if (phase() === 'R3') for (const p of S.players.values()) if (!p.downed) p.idleMs += dt;
    pauseTimers(dt);
    if (!PLAY.includes(phase())) return;
    if (S.roundDeadlineAt !== null && S.vt >= S.roundDeadlineAt) { failRun(ROUND_TIME_UP_OUTCOME); return; }
    kit.expireHolds();
    expireCaps();
    kit.batch(() => {
      expireSuppression();
      activateImmunities();
      // Judged once, as the roster unsettles: during the freeze a cooldown could run out and hand back a lost try.
      const frozen = !settled();
      if (frozen && !S.mimic.frozen) voidThirdWalk('roster-unsettled');
      S.mimic.frozen = frozen;
      if (!frozen && phase() === 'R3') {
        lapseDown();
        settleAndroidTimers();
        soundPendingCall();
        stepWalk();
      }
      resolveDueAttacks();
      completeRevives();
    });
  }

  function timers({ edge, future }) {
    const live = kit.canScheduleActions();
    const m = S.mimic;
    const a = m.android;
    for (const p of S.players.values()) {
      if (p.trackingState !== 'tracking' && !p.trackingImmune && p.trackingLostAtVt !== null) edge(p.trackingLostAtVt + S.trackingImmunityDelayMs);
    }
    if (S.roundDeadlineAt !== null) edge(S.roundDeadlineAt);
    const stunned = isStunned();
    if (S.boss.suppressedUntil !== null) edge(S.boss.suppressedUntil);
    for (const rv of S.revives) edge(rv.completeAt);
    for (const atk of S.attacks) edge(atk.hitAt);
    for (const ch of S.holds.values()) edge(ch.startedAt + HOLD_CAPS[ch.kind] + 1);
    if (!live) return; // frozen deadlines slide with the clock: contributing them would only force tiny steps
    if (!stunned) {
      for (const e of S.sparks) { edge(e.nextMoveAt); edge(e.nextAtkAt); }
      if (S.nextRefillAt !== null) edge(S.nextRefillAt);
    }
    if (phase() !== 'R3') return;
    for (const p of S.players.values()) if (!p.downed && p.idleMs < IDLE_MS) edge(S.vt + IDLE_MS - p.idleMs);
    if (a.pending) edge(a.pending.soundsAt);
    if (a.searchUntil !== null) edge(a.searchUntil);
    if (a.ventsUntil !== null) edge(a.ventsUntil);
    if (a.walk && !stunned) edge(a.walk.nextStepAt);
    if (a.down) {
      if (!a.down.coreOut) edge(a.down.deadline);
      future(a.down.coreFreeAt);
      if (!stunned) edge(a.down.nextArcAt);
    } else if (m.nextRushAt !== null && !stunned) edge(m.nextRushAt);
  }

  // ------------------------------------------------------------ roster / connection / seat expiry
  function afterJoin(id) {
    S.boss.maxHp = S.players.size <= 1 ? BOSS_HP_SOLO : BOSS_HP_PARTY;
    S.boss.hp = S.boss.maxHp;
    return { playerId: id, nodeId: 'hall', soloNotice: S.players.size === 1 ? 'solo: hard' : null };
  }

  function onConnectionChanged({ player: p, connected, wasHost, hostDrop }) {
    p.stillAt = null;
    p.movedAt = null;
    if (connected) {
      if (wasHost && S.hostPaused) grantDownTime();
      return;
    }
    if (hostDrop) { voidThirdWalk('host-lost'); oweDownTime(); return; }
    const hold = S.holds.get(p.id);
    if (hold && hold.kind === CUT_KIND && !S.mimic.cutterVoidUsed && !S.hostPaused && voidThirdWalk('cutter-lost')) {
      S.mimic.cutterVoidUsed = true;
    }
    S.revives = S.revives.filter((r) => r.targetId !== p.id);
  }

  function releaseSeat(p) {
    cancelHold(p.id, 'seat-expired');
    cancelRevivesBy(p.id, 'seat-expired');
    S.revives = S.revives.filter((r) => r.targetId !== p.id);
    for (const a of S.attacks.filter((x) => x.targetId === p.id)) dropAttack(a, 'seat-expired');
  }

  // ------------------------------------------------------------ commands
  function dispatch(pid, cmd, real) {
    const result = kit.dispatch(pid, cmd, real);
    // Any accepted action by the player ends idleness. Pose and tracking telemetry come from the phone, not the person,
    // and a cancel does nothing on its own (with no hold it is still accepted).
    if (result.ok && !result.replayed && !['reportMotion', 'trackingState', 'cancel'].includes(cmd.type)) {
      const p = player(pid);
      if (p) p.idleMs = 0;
    }
    return typeof cmd?.commandId === 'string' ? { ...result, commandId: cmd.commandId } : result;
  }

  const stale = (cmd) => {
    if (!Number.isInteger(cmd.attemptId)) return fail('INVALID_COMMAND', 'attemptId required');
    return cmd.attemptId === S.mimic.attempt ? null : fail('STALE_ATTEMPT', 'this attempt has ended');
  };
  const unsettledFail = () => (settled() ? null : fail('ROSTER_UNSETTLED', 'wait for disconnected seats to be reconciled'));
  const busyFail = (pid) => (isBusy(pid) ? fail('ALREADY_CHANNELLING', 'already performing a hold or revive') : null);
  const coolFail = (p) => (cooldownMs(p) > 0 ? fail('COOLDOWN', `your hold needs ${cooldownMs(p)} ms before it can begin again`) : null);
  function ownHold(pid, kind, cmd) {
    if (typeof cmd.channelId !== 'string' || !cmd.channelId) return { err: fail('INVALID_COMMAND', 'channelId required') };
    return kit.requireHold(pid, kind, cmd);
  }
  const elapsed = (ch, ms) => (S.vt - ch.startedAt >= ms ? null : fail('HOLD_TOO_SHORT', 'keep holding'));

  function startHold(pid, kind, nodeId, ms, extra) {
    const { ch, err } = newHold(pid, kind, nodeId, ms);
    if (err) return err;
    log('hold-started', { playerId: pid, kind, nodeId });
    return ok(holdResult(ch, extra));
  }

  function beginCall(pid, p, cmd, ph) {
    const a = S.mimic.android;
    const e = stale(cmd) || roomRefusal(p.nodeId, ph);
    if (e) return e;
    if (a.pending) return fail('CALL_IN_PROGRESS', 'one call at a time'); // solo delay
    if (ph === 'R3' && (a.walk || a.searchUntil !== null || a.down || a.ventsUntil !== null)) return fail('ANDROID_BUSY', 'it cannot hear a call right now');
    if (isStunned()) return fail('ANDROID_STUNNED', 'it is stunned');
    return coolFail(p) || busyFail(pid) || unsettledFail() ||
      startHold(pid, CALL_KIND, p.nodeId, CALL_MS, { attemptId: S.mimic.attempt, durationMs: CALL_MS, maxMs: CALL_MAX_MS });
  }

  function captureRefusal(pid, p, cmd, core) {
    const e = stale(cmd);
    if (e) return e;
    const d = S.mimic.android.down;
    if (!d || d.coreOut) return fail('NOT_DOWN', 'it is not down');
    if (p.nodeId !== VENT_NODE) return fail('WRONG_NODE', `stand at ${VENT_NODE}`);
    if (core && !d.captor) return fail('NO_PROOF', 'capture first');
    if (!core && d.captor) return fail('ALREADY_DONE', 'already captured');
    if (core ? coreConflict(pid) : captureRestricted(pid)) return fail('ROLE_CONFLICT', 'someone else must do this');
    return null;
  }

  function runCommand(pid, cmd) {
    const p = player(pid);
    const ph = phase();
    const isHost = pid === S.host;
    const m = S.mimic;
    const a = m.android;
    const down = () => (p.downed ? fail('PLAYER_DOWNED', 'you are down') : null);
    const inRounds = (...list) => (list.includes(ph) ? null : fail('WRONG_PHASE', `not available in ${ph}`));
    const gate = (...list) => down() || inRounds(...list);

    switch (cmd.type) {
      case 'allStop': return doAllStop(pid);
      case 'resume': return kit.resume(pid);
      case 'trackingState': return setTrackingState(pid, cmd.state);
      case 'begin': {
        if (!isHost) return fail('NOT_HOST', 'only the host can begin');
        if (ph !== 'LOBBY') return fail('WRONG_PHASE', `cannot begin from ${ph}`);
        const n = S.players.size;
        if (n < MIN_PLAYERS || n > MAX_PLAYERS) return fail('INVALID_PARTY', 'host begin locks 1-8 seats');
        if (!playersSorted().every((x) => x.connected)) return fail('SEATS_NOT_CONNECTED', 'every reserved seat must be connected to begin');
        const layoutOk = kit.validateLayout(S.graph);
        if (!layoutOk.ok) return layoutOk;
        S.N = n;
        S.boss.maxHp = n === 1 ? BOSS_HP_SOLO : BOSS_HP_PARTY;
        S.boss.hp = S.boss.maxHp;
        S.camp = CAMP.createCampaign(DEFINITION_ID, 'PROGRESSIVE', {
          runId: `mimic-${S.opts.roomId}-${S.opts.seed}`, hostActorId: S.host, layoutId: S.opts.roomId,
          partyAtStart: playersSorted().map((x) => x.id), seed: S.opts.seed, now: S.real,
        });
        const soloNotice = n === 1 ? 'solo: hard' : null;
        log('begin', { scenarioId: SCENARIO_ID, players: n, bossHpMax: S.boss.maxHp, soloNotice });
        return ok({ phase: phase(), bossHpMax: S.boss.maxHp, soloNotice });
      }
      case 'start': {
        if (!isHost) return fail('NOT_HOST', 'only the host can start the haunt');
        if (ph !== 'PREP') return fail('WRONG_PHASE', `cannot start from ${ph}`);
        if (!playersSorted().every((x) => x.connected)) return fail('SEATS_NOT_CONNECTED', 'every reserved seat must be connected to start');
        S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep.PREP, { ready: true }, S.real);
        kit.syncPhase();
        log('start', {});
        return ok({ phase: phase() });
      }
      case 'skipBreather': return kit.skipBreather(pid);
      case 'move': {
        const d = down(); if (d) return d;
        if (!MOVING.includes(ph)) return fail('WRONG_PHASE', `cannot move during ${ph}`);
        const target = S.graph.get(typeof cmd.toNodeId === 'string' ? cmd.toNodeId.trim() : '');
        if (!target) return fail('UNKNOWN_NODE', 'that node does not exist');
        if (target.forbidden) return fail('FORBIDDEN_NODE', `${target.id} is not playable`);
        if (!S.graph.get(p.nodeId).connections.includes(target.id)) return fail('NOT_ADJACENT', `${target.id} is not connected to ${p.nodeId}`);
        cancelHold(pid, 'bearer-moved');
        cancelRevivesBy(pid, 'bearer-moved');
        p.nodeId = target.id;
        p.stillAt = null;
        if (S.N === 1) m.moves = m.moves.concat(target.id).slice(-3); // the solo echo: shown, no rules effect
        log('player-moved', { playerId: pid, nodeId: target.id });
        return ok({ nodeId: target.id });
      }
      case 'pickupItem':
      case 'dropItem':
        return fail('ITEM_UNAVAILABLE', 'that item is not available here');
      case 'reportMotion': {
        // Host-derived stillness only (the client schema must not carry this verb). Judged by engine time at arrival.
        if (typeof cmd.isStill !== 'boolean') return fail('INVALID_COMMAND', 'isStill boolean required');
        if (cmd.isStill) { p.stillAt = S.vt; return ok({}); }
        const prev = p.movedAt;
        p.stillAt = null;
        p.movedAt = S.vt;
        const ch = S.holds.get(pid);
        // One stray sample passes; a second within a capture's length breaks the hold.
        if (ch && ch.kind === CAPTURE_KIND && prev !== null && prev >= ch.startedAt && S.vt - prev <= CAPTURE_MS) cancelHold(pid, 'moved');
        return ok({});
      }
      case 'strike': {
        const d = gate(...PLAY); if (d) return d;
        if (typeof cmd.targetId !== 'string' || !cmd.targetId.trim()) return fail('INVALID_COMMAND', 'targetId required');
        if (cmd.weapon !== undefined && cmd.weapon !== 'sword' && cmd.weapon !== 'punch') return fail('INVALID_COMMAND', 'weapon must be sword or punch');
        const tid = cmd.targetId.trim();
        const spark = S.sparks.find((x) => x.id === tid);
        const boss = tid === 'android' && ph === 'R3' && !a.down && a.ventsUntil === null;
        if (!spark && !boss) return fail('NOT_FOUND', 'that target is not here');
        if (hops(p.nodeId, spark ? spark.nodeId : a.node) > 1) return fail('OUT_OF_RANGE', 'too far from the target');
        if (p.strikeAt !== null && S.vt - p.strikeAt < STRIKE_COOLDOWN_MS) return fail('COOLDOWN', 'strike is cooling down');
        const busy = busyFail(pid); if (busy) return busy;
        const dmg = force(S, cmd.weapon === 'punch' ? PUNCH_DAMAGE : STRIKE_DAMAGE);
        if (boss && isStunned()) return fail('ANDROID_SUPPRESSED', 'it is suppressed; damage is rejected');
        p.strikeAt = S.vt;
        if (spark) {
          spark.health = Math.max(0, spark.health - dmg);
          if (!spark.health) {
            S.sparks.splice(S.sparks.indexOf(spark), 1);
            for (const x of S.attacks.filter((y) => y.creatureId === tid)) dropAttack(x, 'enemy-dead');
          }
          log('enemy-struck', { playerId: pid, targetId: tid, dead: !spark.health });
          return ok({ targetId: tid, damage: dmg, remainingHealth: spark.health, dead: !spark.health });
        }
        S.boss.hp = Math.max(0, S.boss.hp - dmg);
        // In a party the stun needs two strikers: one seat alone could otherwise burn all three recoveries.
        const lone = S.N >= 2 && S.boss.hits.every((x) => x.by === pid || S.vt - x.at >= SUPPRESS_WINDOW_MS);
        const { crossed } = damageWindow.record(S.boss, S.vt, pid, dmg, { threshold: lone ? Infinity : SUPPRESS_DAMAGE, windowMs: SUPPRESS_WINDOW_MS, durationMs: SUPPRESSED_MS });
        if (crossed) stun(pid);
        log('android-struck', { playerId: pid });
        return ok({ targetId: 'android', damage: dmg, suppressedNow: crossed });
      }
      case 'sidestep': {
        const d = gate(...PLAY); if (d) return d;
        const busy = busyFail(pid); if (busy) return busy;
        const aimed = S.attacks.filter((x) => (x.kind ? x.nodeIds.includes(p.nodeId) && !x.evaded.includes(pid) : x.targetId === pid));
        if (!aimed.length) return fail('NO_CHARGE', 'no attack is aimed at you');
        const close = aimed.filter((x) => x.hitAt - S.vt <= SIDESTEP_WINDOW_MS);
        if (!close.length) return fail('TOO_EARLY', 'sidestep in the last 500 ms before the hit');
        for (const x of close) {
          if (x.kind) x.evaded.push(pid); // this hero only: the tell still lands on everyone else
          else dropAttack(x, 'sidestepped');
        }
        return ok({ evaded: close.length });
      }
      case 'revive': {
        const d = gate(...PLAY); if (d) return d;
        const busy = busyFail(pid); if (busy) return busy;
        const t = player(cmd.targetId);
        if (!t || t.id === pid || !t.downed) return fail('NOT_DOWNED', 'target is not down');
        if (!t.connected) return fail('NOT_CONNECTED', 'target player is not connected');
        if (hops(p.nodeId, t.nodeId) > 1) return fail('WRONG_NODE', 'reach the downed player first');
        S.revives.push({ reviverId: pid, targetId: t.id, completeAt: S.vt + REVIVE_MS });
        log('revive-started', { reviverId: pid, targetId: t.id });
        return ok({ completeAt: S.vt + REVIVE_MS });
      }
      case 'cancelRevive': {
        if (!S.revives.some((x) => x.reviverId === pid)) return fail('NO_ACTIVE_REVIVE', 'no active revive to cancel');
        cancelRevivesBy(pid, 'cancelled-by-player');
        return ok({ cancelled: true });
      }
      case 'holdAck':
        if (S.holds.has(pid) && typeof cmd.channelId !== 'string') return fail('INVALID_COMMAND', 'channelId required');
        return kit.holdAck(pid, cmd);
      case 'cancel':
        if (S.holds.has(pid) && typeof cmd.channelId !== 'string') return fail('INVALID_COMMAND', 'channelId required');
        return kit.cancelCommand(pid, cmd);
      case 'beginCall': return gate('R2', 'R3') || beginCall(pid, p, cmd, ph);
      case 'finishCall': {
        const d = gate('R2', 'R3') || stale(cmd); if (d) return d;
        const h = ownHold(pid, CALL_KIND, cmd); if (h.err) return h.err;
        const e = elapsed(h.ch, CALL_MS) || unsettledFail(); if (e) return e;
        S.holds.delete(pid);
        for (const o of holdsOfKind(CALL_KIND)) cancelHold(o.playerId, 'call-made');
        return ok(finishCall(pid, h.ch.nodeId));
      }
      case 'beginCut': {
        const d = gate('R2', 'R3'); if (d) return d;
        if (p.nodeId !== VENT_NODE) return fail('WRONG_NODE', `the breaker is at ${VENT_NODE}`);
        if (jammed()) return fail('BREAKER_JAMMED', 'a spark is jamming the breaker');
        if (restricted(pid, cutBarred())) return fail('CALLER_CANNOT_CUT', 'you made the call: someone else must cut');
        if (isStunned()) return fail('ANDROID_STUNNED', 'it is stunned');
        return coolFail(p) || busyFail(pid) || unsettledFail() || startHold(pid, CUT_KIND, VENT_NODE, CUT_MS, { durationMs: CUT_MS, maxMs: CUT_MAX_MS });
      }
      case 'finishCut': {
        const d = gate('R2', 'R3'); if (d) return d;
        if (!S.holds.has(pid) && p.overloadedCh !== null && cmd.channelId === p.overloadedCh) return fail('CUT_OVERLOADED', 'held too long: the breaker tripped');
        const h = ownHold(pid, CUT_KIND, cmd); if (h.err) return h.err;
        const e = elapsed(h.ch, CUT_MS) || unsettledFail(); if (e) return e;
        const w = a.walk;
        if (ph === 'R3' && w && w.kind === 'third' && a.node === VENT_NODE && !isStunned() && !restricted(pid, cutBarred())) {
          S.holds.delete(pid);
          for (const o of holdsOfKind(CUT_KIND)) cancelHold(o.playerId, 'landed'); // no cooldown
          dropAndroid(pid);
          return ok({ landed: true });
        }
        cancelHold(pid, 'fizzled');
        return ok({ landed: false });
      }
      case 'beginCapture':
      case 'beginCore': {
        const core = cmd.type === 'beginCore';
        const d = gate('R3') || captureRefusal(pid, p, cmd, core) || coolFail(p) || busyFail(pid) || unsettledFail();
        if (d) return d;
        return startHold(pid, core ? CORE_KIND : CAPTURE_KIND, VENT_NODE, core ? CORE_MS : CAPTURE_MS,
          { attemptId: m.attempt, durationMs: core ? CORE_MS : CAPTURE_MS, maxMs: core ? CORE_MAX_MS : CAPTURE_MAX_MS });
      }
      case 'finishCapture':
      case 'finishCore': {
        const core = cmd.type === 'finishCore';
        const d = gate('R3') || stale(cmd); if (d) return d;
        const h = ownHold(pid, core ? CORE_KIND : CAPTURE_KIND, cmd); if (h.err) return h.err;
        const e = elapsed(h.ch, core ? CORE_MS : CAPTURE_MS) || captureRefusal(pid, p, cmd, core) || unsettledFail();
        if (e) return e;
        // Stillness is the host's latest pose sample, never anything this command claims.
        if (!core && !(p.stillAt !== null && S.vt - p.stillAt <= STILL_FRESH_MS)) return fail('NOT_STILL', 'hold the phone still');
        S.holds.delete(pid);
        if (core) {
          a.down.coreOut = true;
          log('core-pulled', { playerId: pid });
          return ok({ coreOut: true });
        }
        a.down.captor = pid;
        a.down.coreFreeAt = S.vt + CORE_CLAIM_MS;
        log('captured', { playerId: pid });
        return ok({ captured: true });
      }
      case 'beginDefuse': {
        const d = gate('R3'); if (d) return d;
        if (!a.down || !a.down.coreOut) return fail('NOT_READY', 'the core is still in');
        if (p.nodeId !== VENT_NODE) return fail('WRONG_NODE', `stand at ${VENT_NODE}`);
        return coolFail(p) || busyFail(pid) || unsettledFail() || startHold(pid, DEFUSE_KIND, VENT_NODE, DEFUSE_MS, { durationMs: DEFUSE_MS });
      }
      case 'finishDefuse': {
        const d = gate('R3'); if (d) return d;
        const h = ownHold(pid, DEFUSE_KIND, cmd); if (h.err) return h.err;
        const u = unsettledFail(); if (u) return u;
        if (m.creditMs < DEFUSE_MS) return fail('HOLD_TOO_SHORT', 'keep holding together');
        if (!allHolding(S.vt)) return fail('DEFUSE_INCOMPLETE', 'not enough seats are holding');
        S.holds.delete(pid);
        S.boss.outcome = WIN_OUTCOME;
        S.boss.completedAt = S.vt;
        log('shut-down', { playerId: pid, outcome: WIN_OUTCOME });
        return ok({ completed: true, outcome: WIN_OUTCOME });
      }
      default:
        return fail('UNKNOWN_COMMAND', `unknown command type ${String(cmd.type)}`);
    }
  }

  // ------------------------------------------------------------ snapshot (allowlist)
  function getSnapshot(pid) {
    const ph = phase();
    const me = pid ? player(pid) : null;
    const m = S.mimic;
    const a = m.android;
    const d = a.down;
    const left = (t) => (t === null || t === undefined ? null : Math.max(0, t - S.vt));
    const myHold = me ? S.holds.get(me.id) || null : null;
    const third = thirdCall();
    const cutter = holdsOfKind(CUT_KIND)[0];
    return {
      type: 'snapshot',
      scenarioId: SCENARIO_ID,
      at: S.vt,
      stopGeneration: S.stopGeneration,
      round: { id: 'MIMIC', scenarioId: SCENARIO_ID, state: ph, complete: TERMINAL.includes(ph) && ph !== 'STOPPED' },
      stop: kit.stopView(),
      you: me ? {
        id: me.id, name: me.name, nodeId: me.nodeId, hp: me.hp, downed: me.downed, connected: me.connected,
        trackingState: me.trackingState, trackingImmune: me.trackingImmune,
        hold: myHold ? kit.holdView(myHold) : null,
        holdReadyInMs: cooldownMs(me),
        stillFresh: me.stillAt !== null && S.vt - me.stillAt <= STILL_FRESH_MS,
      } : null,
      players: playersSorted().map((p) => ({
        id: p.id, name: p.name, nodeId: p.nodeId, connected: p.connected, downed: p.downed,
        roles: S.holds.has(p.id) ? [S.holds.get(p.id).kind.slice('mimic-'.length)] : [],
      })),
      nodes: Array.from(S.graph.values()).map((n) => ({ id: n.id, label: n.label, tags: n.tags.slice(), forbidden: n.forbidden, connections: n.connections.slice() })),
      haunt: {
        scenarioId: SCENARIO_ID,
        phase: ph,
        host: S.host,
        hostPaused: S.hostPaused,
        soloNotice: (S.camp ? S.N === 1 : S.players.size === 1) ? 'solo: hard' : null,
        round: { remainingMs: left(S.roundDeadlineAt) },
        breather: ph.startsWith('BREATHER') ? { remainingMs: Math.max(0, BREATHER_MS - S.breatherElapsed) } : null,
        outcome: S.boss.outcome,
        android: {
          nodeId: a.ventsUntil !== null ? null : a.node,
          state: androidState(),
          path: a.walk ? a.walk.path.slice() : null,
          nextStepInMs: a.walk && !isStunned() ? left(a.walk.nextStepAt) : null,
          searchRemainingMs: left(a.searchUntil),
          ventsRemainingMs: left(a.ventsUntil),
          hp: S.boss.hp,
          maxHp: S.boss.maxHp,
          suppressedRemainingMs: isStunned() ? left(S.boss.suppressedUntil) : 0,
          recoveries: S.boss.recoveries,
          tier: tier(),
        },
        calls: {
          attemptId: m.attempt,
          ventNodeId: VENT_NODE,
          callRooms: CALL_ROOMS.slice(),
          secondRooms: SECOND_ROOMS.slice(),
          usedRooms: m.used.slice(),
          next: m.pulls < 2 ? m.pulls + 1 : 3,
          try: m.pulls < 2 ? null : Math.min(FAILED_CALL_LOSS, m.failed + 1),
          failed: m.failed,
          caller: third ? third.by : null,
          soundsInMs: a.pending ? left(a.pending.soundsAt) : null,
          practice: m.practice ? { path: m.practice.path.slice() } : null,
        },
        breaker: { heldBy: cutter ? cutter.playerId : null, jammed: jammed() },
        down: d ? {
          windowRemainingMs: d.coreOut ? null : left(d.deadline),
          captured: Boolean(d.captor), captorId: d.captor, coreOut: d.coreOut, cutterId: d.cutter,
          coreOpenInMs: d.captor ? left(d.coreFreeAt) : null,
        } : null,
        shutdown: d && d.coreOut ? { creditMs: m.creditMs, durationMs: DEFUSE_MS, holders: holdsOfKind(DEFUSE_KIND).length, required: holdersNeeded() } : null,
        echo: S.N === 1 ? m.moves.slice() : [],
        enemies: S.sparks.map((e) => ({ id: e.id, kind: 'spark', nodeId: e.nodeId, health: e.health, alive: true })),
        attacks: S.attacks.map((x) => (x.kind
          ? Object.assign({ id: x.id, kind: x.kind, nodeIds: x.nodeIds.slice(), hitInMs: left(x.hitAt) },
            me && !me.downed && x.nodeIds.includes(me.nodeId) && !x.evaded.includes(me.id) ? { targetId: me.id } : {})
          : { id: x.id, creatureId: x.creatureId, targetId: x.targetId, hitInMs: left(x.hitAt) })),
        revives: S.revives.map((x) => ({ reviverId: x.reviverId, targetId: x.targetId, remainingMs: left(x.completeAt) })),
      },
    };
  }

  // ------------------------------------------------------------ checkpoint / restore (server-private)
  const OWN = ['N', 'mimic', 'sparks', 'sparkSerial', 'spawnCursor', 'wave', 'nextRefillAt', 'attacks', 'atkN', 'boss', 'revives', 'roundDeadlineAt'];
  function checkpoint() {
    const own = {};
    for (const k of OWN) own[k] = S[k];
    return clone(Object.assign({ v: 1, scenarioId: SCENARIO_ID, opts: S.opts }, kit.checkpointCore(), own));
  }
  function restore(cp, realNow) {
    const c = clone(typeof cp === 'string' ? JSON.parse(cp) : cp);
    S = build(c.opts);
    kit.restoreCore(c, seatDefaults, realNow);
    for (const k of OWN) if (c[k] !== undefined) S[k] = c[k];
    kit.expireHolds();
    if (!S.hostPaused && !S.stopped) validateChannels();
    return api;
  }

  S = build(options);
  const api = {
    _live: () => S, // haunt-shop.js and haunt-bag.js only
    _drop: dropAttack,
    addPlayer,
    join: addPlayer,
    setConnected,
    leave: (pid, real) => setConnected(pid, false, real),
    setTrackingState,
    dispatch,
    command: dispatch,
    forceAllStop,
    expireSeat: (pid, real) => expireSeats([pid], real),
    expireSeats,
    advanceTo,
    getSnapshot,
    snapshot: getSnapshot,
    getPrivateLog: kit.getPrivateLog,
    checkpoint,
    restore,
    reset: (opts) => { S = build(Object.assign({}, S.opts, opts || {})); return api; },
    getPhase: phase,
    phase,
    getLog,
    getRecentLog,
    getNow: () => S.vt,
    getHost: () => S.host,
    getStopGeneration: () => S.stopGeneration,
    getCampaign: () => clone(S.camp),
    getGraph: () => S.graph,
    isHostPaused: () => S.hostPaused,
    get layout() { return S.layout; },
  };
  if (options.checkpoint) restore(options.checkpoint, options.startAt);
  return api;
}

module.exports = {
  createMimicHaunt,
  createHaunt: createMimicHaunt,
  SCENARIO_ID, DEFINITION_ID, MIN_PLAYERS, MAX_PLAYERS, PLAYABLE_NODES,
  WIN_OUTCOME, CALLS_X3_OUTCOME, RECOVERED_X3_OUTCOME, PARTY_WIPED_OUTCOME, INSUFFICIENT_ROSTER_OUTCOME, ROUND_TIME_UP_OUTCOME,
  VENT_NODE, DEN_NODE, CALL_ROOMS, SECOND_ROOMS, SPAWN_CYCLE,
  CALL_KIND, CUT_KIND, CAPTURE_KIND, CORE_KIND, DEFUSE_KIND,
  CALL_MS, CALL_MAX_MS, SOLO_DELAY_MS, CUT_MS, CUT_MAX_MS, HOP_MS, SEARCH_MS, VENT_RETURN_MS, DOWN_MS, DOWN_RESUME_MIN_MS,
  CAPTURE_MS, CAPTURE_MAX_MS, STILL_FRESH_MS, CORE_MS, CORE_MAX_MS, CORE_CLAIM_MS, DEFUSE_MS, DEFUSE_CAP_MS, HOLD_COOLDOWN_MS,
  ARC_FIRST_MS, ARC_EVERY_MS, RUSH_FIRST_MS, RUSH_EVERY_MS, SOLO_RUSH_FACTOR, ROOM_TELL_MS, RUSH_DAMAGE,
  SPARK_HOP_MS, SPARK_ATTACK_MS, SPARK_TELL_MS, SPARK_REFILL_MS, ROUND_LIMIT_MS, SUPPRESSED_MS, RECOVERY_LOSS, FAILED_CALL_LOSS,
  BOSS_HP_PARTY, BOSS_HP_SOLO, REVIVE_MS, REVIVE_HP, SIDESTEP_WINDOW_MS, TRACKING_IMMUNITY_DELAY_MS,
  HOLD_LEASE_MS, BREATHER_MS, DISCONNECT_GRACE_MS, IDLE_MS,
  walkPath, crossesVent, distMap, sparkCap,
};
