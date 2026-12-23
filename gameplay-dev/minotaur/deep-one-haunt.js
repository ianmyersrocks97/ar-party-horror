'use strict';

/*
 * Deep One full-haunt authoritative loop director (H2-01.deep-one-name, "What the light reads").
 *
 * Pure, clock-injected, seeded, built on haunt-kit.js. Binding spec: C:/haunt-work/wave15/specs/H2-01-deep-one.md.
 * The shared H2 ritual functions are copied from shoggoth-haunt.js @ d90dcf4 (engines do not import each other).
 *
 * Core loop: one hero (the Reader) reads three glyphs off a surfacing elder by holding light, while another holds the
 * circle. A DIFFERENT hero says the name: taps one of 8 public cards and holds the mirror 5000 credited ms while light and
 * circle stay held. Wrong card: tier +1 (2nd wrong card loses). Broken circle: tier +1, new name, readings lost.
 * Solo ("solo: hard"): the same hero reads, then one combined mirror hold at spine.
 */

const { buildGraph } = require('./engine.js');
const fixture = require('./fixture.js');
const contract = require('../minotaur-scene/sandbox/contract.cjs');
const CAMP = require('../minotaur-scene/sandbox/content/campaign-lifecycle.cjs');
const { soak, force } = require('./haunt-shop.js');

const {
  createHauntKit, createMulberry32, normalizeNonce, freshNonce, damageWindow, floorMs, clone, fail, ok,
  PLAY, MOVING, TERMINAL, PLAYABLE_NODES,
  HOLD_LEASE_MS, BREATHER_MS, DISCONNECT_GRACE_MS, MAX_PLAYERS, MAX_CATCHUP_MS,
} = require('./haunt-kit.js');

const SCENARIO_ID = 'H2-01.deep-one-name';
const DEFINITION_ID = 'campaign.tribute-is-due.draft';
const BANISHED_OUTCOME = 'DEEP_ONE_BANISHED';
const NAME_SPENT_OUTCOME = 'DEEP_ONE_NAME_SPENT';
const RECOVERED_X3_OUTCOME = 'DEEP_ONE_RECOVERED_X3';
const PARTY_WIPED_OUTCOME = 'PARTY_WIPED';
const INSUFFICIENT_ROSTER_OUTCOME = 'INSUFFICIENT_ROSTER';
const ROUND_TIME_UP_OUTCOME = 'ROUND_TIME_UP';
const BOSS_ID = 'deep-one';

const CIRCLE_NODE = 'hall';
const MIRROR_NODE = 'spine';
const POOL_NODES = Object.freeze(['mouth', 'corner-b', 'tribute-door']); // public rotation, all one hop from the mirror
const SPAWN_CYCLE = ['corner-a', 'corner-b', 'spine'];
const TIDE_NODES = Object.freeze(['hall', 'spine']);
const ITEM_CAPACITY = 1; // no portable item exists here

const CIRCLE_KIND = 'deep-one-circle';
const LIGHT_KIND = 'deep-one-light';
const MIRROR_KIND = 'deep-one-mirror';
const RITUAL_KINDS = [CIRCLE_KIND, LIGHT_KIND, MIRROR_KIND];

const MIN_PLAYERS = 1;
const SOLO_NOTICE = 'solo: hard';
// Glyph candidates: two per slot, fictional shapes with a short spoken label. The 8 cards are every combination.
const GLYPHS = Object.freeze([['hook', 'ring'], ['eye', 'fork'], ['wave', 'tooth']]);
const CARDS = Object.freeze(Array.from({ length: 8 }, (_, i) => Object.freeze({
  id: `card-${i + 1}`, glyphs: Object.freeze(GLYPHS.map((pair, slot) => pair[(i >> (2 - slot)) & 1])),
})));
const READINGS_NEEDED = GLYPHS.length;
const READ_MS = 5000; // SOURCE: 5 s hold
const MIRROR_MS = 5000; // SOURCE
const FIRST_SURFACE_MS = 8000;
const DIVE_PARTY_MS = 22000;
const DIVE_SOLO_MS = 35000;
const READER_IDLE_MS = 20000; // a party Reader lapses this long after a surfacing with no new reading
const WRONG_LIMIT = 2; // the 2nd wrong card loses
const TIER_CAP = 2;
const UNDERTOW_FIRST_MS = 7000;
const UNDERTOW_EVERY_MS = Object.freeze([22000, 20000, 18000]); // by tier
const UNDERTOW_SOLO_EVERY_MS = Object.freeze([30000, 25000, 20000]); // solo is every tell's only target
const UNDERTOW_TELL_MS = 1500;
const UNDERTOW_DAMAGE = 20; // LOCKED boss hit
const TIDE_FIRST_MS = 15000;
const TIDE_EVERY_MS = 20000;
const TIDE_WARN_MS = 6000;
const TIDE_FLOOD_MS = 6000;
const GRACE_MS = 5000; // final-hold grace, once per attempt
const HOLD_CAP_MS = 20000; // circle and light
const MIRROR_CAP_MS = 13000;
const HOLD_COOLDOWN_MS = 3000;
const HOLD_COOLDOWN_REASONS = Object.freeze(['cancel', 'released', 'bearer-moved', 'lease-expired', 'hands-out-of-view', 'tracking-lost', 'hold-cap', 'disconnected', 'doused']);
const GRACE_REASONS = Object.freeze(['hands-out-of-view', 'tracking-lost', 'lease-expired', 'disconnected', 'cancel']); // 'cancel' = a lifted finger
const BREAK_REASONS = Object.freeze(['released', 'bearer-moved', 'player-downed', 'hold-cap', 'doused']); // break at once
const CIRCLE_BREAK_SAMPLES = 2;
const MIN_DISTINCT_STRIKERS = 2; // party only: one seat alone can never stun (the 3rd recovery loses)
const POSE_GAP_MS = 500;
const BEAT_MS = 30000; // R3 husk refill cadence
const RECOVERY_LOSS = 3;
const ROUND_LIMIT_MS = 300000; // R1, R2
const R3_LIMIT_MS = 360000;
const ATTACK_STAGGER_MS = 1500;

const BOSS_HP_PARTY = 200; // LOCKED (vestigial: no kill win)
const BOSS_HP_SOLO = 100; // LOCKED (one seat: "solo: hard")
const STRIKE_DAMAGE = 20; // LOCKED base hit
const PUNCH_DAMAGE = 10; // LOCKED (LOCKS section R)
const STRIKE_COOLDOWN_MS = 1000;
const STRIKE_RANGE_HOPS = 1;
const SUPPRESS_DAMAGE = 50; // LOCKED threshold: 50 damage ...
const SUPPRESS_WINDOW_MS = 5000; // ... in 5 s ...
const SUPPRESSED_DURATION_MS = 12000; // ... DESIGN DRAFT R3 suppression 12 s (includes the 2 s stun)

const SHADOW_HEALTH = 20; // LOCKED swarm
const SHADOW_DAMAGE = 10; // LOCKED swarm
const SHADOW_MOVE_EVERY_MS = 4000;
const SHADOW_ATTACK_EVERY_MS = 6000;
const SHADOW_TELL_MS = 1000;
const SIDESTEP_WINDOW_MS = 500;
const R1_SHADOW_COUNT = 3;
const R2_WAVES = 2;
const SHADOWS_PER_WAVE = 2;

const PLAYER_HP = 100;
const PLAYER_SANITY = 100;
const REVIVE_MS = 3000;
const REVIVE_HP = 50;
const REVIVE_SANITY = 0;
const TRACKING_IMMUNITY_DELAY_MS = 2500;
const STOP_REASONS = ['all-stop', 'host-disconnected', 'host-expired'];

const cmpStr = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

// Quotas are re-read LIVE from the retained seat count, so a party of 3+ that expires to 2 gets the duo row.
function quotasFor(n) {
  if (n <= 1) return { seats: n, finale: 'solo-combined', readingCircle: 0, lightHolders: 0, circleHolders: 0 };
  // 2 and 3 seats need everybody (three roles); from 4 up one seat may be missing from the circle, so one seat cannot block the finale.
  const circleHolders = n >= 4 ? n - 3 : n - 2;
  return { seats: n, finale: n === 2 ? 'light+mirror' : 'light+mirror+circle', readingCircle: 1, lightHolders: 1, circleHolders };
}

function createDeepOneHaunt(options = {}) {
  let S;

  const kit = createHauntKit({
    getState: () => S,
    rosterGate: true,
    privateTracking: true,
    hooks: {
      timers,
      playStep: advancePlayStep,
      runCommand,
      judge: judgeRun,
      judgeUnsettled,
      checkProgress,
      validateChannels,
      cancelChannels: cancelChannelExtras,
      cancelPlayerChannels: cancelRevivesBy,
      holdPriority: (ch) => (ch.kind === MIRROR_KIND ? 2 : ch.kind === LIGHT_KIND ? 1 : 0),
      isChannelling: (pid) => S.revives.some((r) => r.reviverId === pid),
      onHoldCancelled,
      onResume: retelegraph,
      onPhaseEnter: (ph) => beginRound(Number(ph.slice(1))),
      onConnectionChanged,
      onSeatStateChanged,
      releaseSeat,
      rebuildLobby: (plan) => {
        S = build({ ...S.opts, matchNonce: freshNonce(S.opts.matchNonce, plan.resetN), startAt: plan.startAt });
      },
      newPlayer: () => seatDefaults(),
      afterJoin,
    },
  });
  const {
    phase, activeLogicalPhase, isPlay, log, plog, player, playersSorted,
    isBusy, newHold, holdResult, cancelHold,
    advanceTo, doAllStop, forceAllStop, addPlayer, setConnected, setTrackingState, expireSeats, getLog, getRecentLog,
  } = kit;

  // ------------------------------------------------------------ build / state
  const seatDefaults = () => ({
    nodeId: 'hall', hp: PLAYER_HP, sanity: PLAYER_SANITY, strikeAt: null, lastPoseAt: null, movingSample: false, holdCdUntil: null,
  });

  const freshRound = () => ({ wave: 0, beat: 0 });
  const freshRite = () => ({
    // elder
    surfaced: false, surfaceAt: null, poolN: 0, readerIdleAt: null, readerKept: false,
    // name (the truth itself is derived from nameN, never stored)
    nameN: 0, readings: 0, reader: null, naming: false, struck: [], wrongBy: null, brokeBy: null, readBy: [], wrongNames: 0, practiceDone: false, tier: 0,
    // final hold
    attempt: 1, step: 'idle', caller: null, cardId: null, creditMs: 0, graceUntil: null, graceUsed: false,
    // pressure
    nextUndertowAt: null, lastTarget: null, tideN: 0, tideAt: null, tideNode: null, floodAt: null, floodUntil: null,
  });

  function build(opts) {
    const layout = contract.layouts.find((l) => l.roomId === opts.roomId);
    if (!layout) throw new TypeError(`unknown room ${opts.roomId}`);
    const seed = (Number.isInteger(opts.seed) ? opts.seed : 0) >>> 0;
    const matchNonce = opts.matchNonce !== undefined ? normalizeNonce(opts.matchNonce) : 0;
    const startAt = Number.isFinite(opts.startAt) ? Math.floor(opts.startAt) : 0;
    const trackingImmunityDelayMs = floorMs(opts.trackingImmunityDelayMs, TRACKING_IMMUNITY_DELAY_MS);
    const pauseOnHostDisconnect = opts.pauseOnHostDisconnect !== false;
    const savedOpts = { roomId: opts.roomId, seed, matchNonce, startAt, pauseOnHostDisconnect, trackingImmunityDelayMs };
    const { graph: nodes } = fixture.config();
    const graph = buildGraph(nodes);

    const st = {
      opts: savedOpts,
      layout,
      graph,
      real: startAt,
      lastReal: startAt,
      vt: 0,
      host: null,
      players: new Map(),
      items: new Map(), // no portable item in this haunt
      camp: null,
      preStopCamp: null,
      N: 0,
      rite: freshRite(),
      shadows: [],
      shadowSerial: 0,
      spawnCursor: 0,
      attacks: [],
      atkN: 0,
      rd: freshRound(),
      boss: {
        ...damageWindow.create(), hp: BOSS_HP_PARTY, maxHp: BOSS_HP_PARTY, damageTaken: 0, recoveries: 0,
        banished: false, banishedBy: null, banishedAt: null, outcome: null, completedAt: null,
      },
      revives: [],
      roundDeadlineAt: null,
      nextBeatAt: null,
      holds: new Map(),
      holdN: 0,
      breatherElapsed: 0,
      stopped: false,
      stopGeneration: 0,
      stoppedAt: null,
      stoppedBy: null,
      hostPaused: false,
      pauseOnHostDisconnect,
      trackingImmunityDelayMs,
      seen: new Map(),
      log: [],
      privateLog: [],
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
  // A new attack or hit selects a hero by public-ish fields plus the anti-cheat immunity only: a tracking blip never dodges.
  const isDamageable = (p) => Boolean(p) && p.connected && !p.downed && !p.trackingImmune;
  const isSuppressed = () => damageWindow.suppressed(S.boss, S.vt);
  const isBossDone = () => S.boss.banished;
  const isSolo = () => (S.camp ? S.N === 1 : S.players.size === 1);
  const riteId = () => `rite-a${S.rite.attempt}`;
  const holdsOrdered = () => kit.holdEntriesByPriority().map(([, ch]) => ch);
  const liveAt = (ch, at) => ch.stopGeneration === S.stopGeneration && ch.leaseExpiresAt > at;
  const holdOfKind = (pid, kind, at = S.vt) => {
    const ch = S.holds.get(pid);
    return ch && ch.kind === kind && liveAt(ch, at) ? ch : null;
  };
  const ritualHoldOf = (pid) => {
    const ch = S.holds.get(pid);
    return ch && RITUAL_KINDS.includes(ch.kind) && liveAt(ch, S.vt) ? ch : null;
  };
  const isLit = (pid) => Boolean(holdOfKind(pid, MIRROR_KIND)); // the speaker's committed hold is never targeted
  const r3 = () => activeLogicalPhase() === 'R3';
  const shadowCap = () => S.N * (1 + S.rite.tier);
  const poolNode = () => (activeLogicalPhase() === 'R2' ? POOL_NODES[0] : POOL_NODES[S.rite.poolN % POOL_NODES.length]);
  const floodedNode = () => (S.rite.floodUntil !== null && S.vt < S.rite.floodUntil ? S.rite.tideNode : null);

  // A private draw per (seed, matchNonce, name serial): a new name never depends on any answer.
  const trueCard = () => CARDS[createMulberry32(S.opts.seed, (S.opts.matchNonce + Math.imul(S.rite.nameN + 1, 7919) + 104729) | 0).int(CARDS.length)];

  function distMap(src) {
    const d = new Map([[src, 0]]);
    if (!S.graph.get(src)) return d;
    const q = [src];
    while (q.length) {
      const c = q.shift();
      for (const n of S.graph.get(c).connections) {
        const node = S.graph.get(n);
        if (!node || node.forbidden || d.has(n)) continue;
        d.set(n, d.get(c) + 1);
        q.push(n);
      }
    }
    return d;
  }
  const hops = (a, b) => { const v = distMap(a).get(b); return v === undefined ? Infinity : v; };

  // ------------------------------------------------------------ the final hold quota
  // Besides the speaker: one light and the quota of circle holders (duo: the light is the circle; solo: nobody).
  function supportOk(at, speaker) {
    if (S.players.size <= 1) return true;
    const others = playersSorted().filter((p) => p.id !== speaker);
    const lights = others.filter((p) => isAble(p) && holdOfKind(p.id, LIGHT_KIND, at));
    const circles = others.filter((p) => isAble(p) && holdOfKind(p.id, CIRCLE_KIND, at));
    return lights.length >= 1 && circles.length >= quotasFor(S.players.size).circleHolders;
  }
  function finaleComplete(at = S.vt) {
    const c = S.rite.caller ? player(S.rite.caller) : null;
    return Boolean(c && isAble(c) && holdOfKind(c.id, MIRROR_KIND, at) && supportOk(at, c.id));
  }
  // Unmet requirements judged on which holds EXIST: tells a required hold from a surplus one.
  function deficit(holds) {
    const caller = S.rite.caller;
    const speaking = holds.some((h) => h.kind === MIRROR_KIND && h.playerId === caller) ? 0 : 1;
    if (S.players.size <= 1) return speaking;
    const others = holds.filter((h) => h.playerId !== caller);
    const circles = others.filter((h) => h.kind === CIRCLE_KIND).length;
    return speaking + (others.some((h) => h.kind === LIGHT_KIND) ? 0 : 1) + Math.max(0, quotasFor(S.players.size).circleHolders - circles);
  }

  // ------------------------------------------------------------ elder: surface, dive, tier
  function surface() {
    const r = S.rite;
    r.surfaced = true;
    r.surfaceAt = null;
    r.readerIdleAt = S.vt + READER_IDLE_MS;
    r.readerKept = false;
    if (r3() && r.readings >= READINGS_NEEDED) r.naming = true;
    log('DEEP_ONE_SURFACED', { nodeId: poolNode(), naming: r.naming });
  }

  function dive() {
    const r = S.rite;
    r.surfaced = false;
    r.poolN += 1;
    r.surfaceAt = S.vt + (isSolo() ? DIVE_SOLO_MS : DIVE_PARTY_MS);
    for (const ch of holdsOrdered()) if (ch.kind === LIGHT_KIND) cancelHold(ch.playerId, 'dived');
    log('DEEP_ONE_DIVED', {});
  }

  // A tier gain: one husk per player at once, never past the new live cap.
  function tierUp() {
    const r = S.rite;
    if (r.tier >= TIER_CAP) return;
    r.tier += 1;
    for (let i = 0; i < S.N && S.shadows.length < shadowCap(); i += 1) spawnShadow();
  }

  // The Reader role is exclusive, so it lapses: the next finisher (or light, once all is read) takes over. Never solo (nobody to
  // take it), never in a duo (both seats are needed), never during the final hold; at naming a Reader who holds the light gets one
  // extra period, no more.
  function readerLapse() {
    const r = S.rite;
    if (r.readerIdleAt === null || S.vt < r.readerIdleAt || unsettledNow()) return;
    r.readerIdleAt = r.surfaced ? S.vt + READER_IDLE_MS : null;
    if (!r.surfaced || S.players.size <= 2 || r.step === 'mirror' || !r.reader) return;
    if (r.readings >= READINGS_NEEDED && !r.readerKept && holdOfKind(r.reader, LIGHT_KIND)) { r.readerKept = true; return; }
    clearReader(r.reader);
    // whoever else already holds the light takes over, so the glyphs never vanish from every screen
    const next = r.readings >= READINGS_NEEDED ? playersSorted().find((q) => !r.readBy.includes(q.id) && holdOfKind(q.id, LIGHT_KIND)) : null;
    if (next) { r.reader = next.id; log('READER', { playerId: next.id }); sawName(next.id); }
    r.readerKept = false;
  }

  // ------------------------------------------------------------ the rite (name, mirror)
  function newAttempt() {
    const r = S.rite;
    r.attempt += 1;
    r.step = 'idle';
    r.caller = null;
    r.cardId = null;
    r.creditMs = 0;
    r.graceUntil = null;
    r.graceUsed = false;
  }

  // No penalty (suppression, stop, host loss): the attempt id advances, no cooldown, no break.
  function endRite(reason) {
    const r = S.rite;
    if (r.step !== 'mirror') return false;
    const caller = r.caller;
    newAttempt(); // step is idle before the cancel, so onHoldCancelled cannot re-enter
    if (S.holds.get(caller)?.kind === MIRROR_KIND) cancelHold(caller, 'rite-ended');
    log('RITE_ENDED', { attempt: r.attempt, reason });
    return true;
  }

  // Broken circle: tier +1, the elder dives, new name, struck cards cleared, readings and Reader cleared. wrongNames stays.
  function breakRite(reason) {
    const r = S.rite;
    if (r.step !== 'mirror') return false;
    const caller = r.caller;
    // the speaker let go, or sat on a full hold without finishing until something else gave way
    if (S.holds.get(caller)?.kind !== MIRROR_KIND || r.creditMs >= MIRROR_MS) r.brokeBy = caller;
    newAttempt();
    if (S.holds.get(caller)?.kind === MIRROR_KIND) cancelHold(caller, 'rite-broken');
    r.nameN += 1;
    r.struck = [];
    r.readings = 0;
    r.reader = null;
    r.readBy = [];
    r.naming = false;
    dive();
    tierUp();
    log('STAGE_RESET', { attempt: r.attempt, tier: r.tier, reason });
    validateChannels(); // caps resume AT the break, not at the next settle (chunk-independent)
    return true;
  }

  // Grace bookkeeping, run inside every validate pass.
  function riteCheck() {
    const r = S.rite;
    if (!r3() || isBossDone() || r.step !== 'mirror') return;
    if (!S.players.has(r.caller)) { endRite('speaker-gone'); return; }
    if (r.graceUntil !== null && finaleComplete()) r.graceUntil = null;
  }

  function graceExpiry() {
    const r = S.rite;
    if (r.step !== 'mirror' || r.graceUntil === null || S.vt < r.graceUntil || unsettledNow()) return;
    if (finaleComplete()) r.graceUntil = null;
    else breakRite('grace-expired');
  }

  // r1 P2-4: a seat past the reconnect grace but not yet expired pauses EVERY ritual credit and timer. Judged at the START of the
  // interval (the kit splits the step at the grace crossing), so the interval that ends at the crossing still counts.
  const unsettledBefore = (dt) => playersSorted().some((p) => !p.connected && (p.goneMs || 0) - dt >= DISCONNECT_GRACE_MS);
  const unsettledNow = () => !kit.rosterStatus().settled;

  // Credit for the interval just elapsed, judged on the state that held across it.
  function bankCredit(dt) {
    const r = S.rite;
    const ph = phase();
    if (dt <= 0 || (ph !== 'R2' && ph !== 'R3') || isBossDone()) return;
    const from = S.vt - dt;
    if (damageWindow.suppressed(S.boss, from) || unsettledBefore(dt)) return;
    if (r.surfaced && r.readings < READINGS_NEEDED) {
      for (const ch of holdsOrdered()) {
        if (ch.kind !== LIGHT_KIND || !liveAt(ch, from)) continue;
        const lured = isSolo() || playersSorted().some((p) => p.id !== ch.playerId && isAble(p) && holdOfKind(p.id, CIRCLE_KIND, from));
        if (lured) ch.credit = Math.min(READ_MS, ch.credit + dt);
      }
    }
    if (ph === 'R3' && r.step === 'mirror' && r.graceUntil === null && finaleComplete(from)) r.creditMs = Math.min(MIRROR_MS, r.creditMs + dt);
  }

  // A hold its holder ended starts the re-begin cooldown; in the final hold it also spends the grace or breaks the rite.
  function onHoldCancelled(ch, pid, reason) {
    if (!RITUAL_KINDS.includes(ch.kind)) return;
    const p = player(pid);
    if (p && HOLD_COOLDOWN_REASONS.includes(reason)) p.holdCdUntil = S.vt + HOLD_COOLDOWN_MS;
    const r = S.rite;
    if (r.step !== 'mirror') return;
    const graced = GRACE_REASONS.includes(reason);
    if (!graced && !BREAK_REASONS.includes(reason)) return;
    const rest = Array.from(S.holds.values());
    if (deficit(rest) <= deficit(rest.concat(ch))) return; // a surplus hold: nothing was lost
    if (unsettledNow()) { endRite('roster-unsettled'); return; } // never a break while a seat is unsettled
    if (graced && r.graceUntil !== null) return; // further slips share the open window (it never moves)
    if (graced && !r.graceUsed) {
      r.graceUsed = true;
      r.graceUntil = S.vt + GRACE_MS;
      log('RITE_GRACE', { remainingMs: GRACE_MS });
    } else breakRite(graced ? 'second-drop' : reason);
  }
  const holdCooldownMs = (p) => (p && p.holdCdUntil !== null && p.holdCdUntil !== undefined ? Math.max(0, p.holdCdUntil - S.vt) : 0);

  // ------------------------------------------------------------ husks
  function spawnShadow() {
    const nodes = SPAWN_CYCLE.filter((id) => S.graph.get(id) && !S.graph.get(id).forbidden);
    const nodeId = nodes[S.spawnCursor % nodes.length];
    S.spawnCursor += 1;
    S.shadowSerial += 1; // public spawn serial, independent of every private draw
    const e = {
      id: `shadow-${S.shadowSerial}`, serial: S.shadowSerial, nodeId, health: SHADOW_HEALTH, spawnedAt: S.vt,
      nextMoveAt: S.vt + SHADOW_MOVE_EVERY_MS,
      nextAtkAt: S.vt + SHADOW_ATTACK_EVERY_MS + (S.shadowSerial % 3) * ATTACK_STAGGER_MS, // staggered beats
    };
    S.shadows.push(e);
    log('shadow-spawned', { enemyId: e.id, nodeId });
    return e;
  }
  const shadowById = (id) => S.shadows.find((e) => e.id === id) || null;

  function dropAttack(a, reason) {
    const idx = S.attacks.indexOf(a);
    if (idx !== -1) S.attacks.splice(idx, 1);
    log('attack-cancelled', { id: a.id, creatureId: a.creatureId, targetId: a.targetId, reason });
  }
  const dropAttacksAimedAt = (pid, reason) => { // husk bites only: an Undertow tell is on a NODE and stays
    for (const a of S.attacks.slice()) if (a.targetId === pid && a.creatureId !== BOSS_ID) dropAttack(a, reason);
  };

  function nearestTargets(fromNode, maxHops, includeLit) {
    const d = distMap(fromNode);
    return playersSorted().filter(isDamageable).filter((p) => includeLit || !isLit(p.id))
      .map((p) => ({ p, dist: d.has(p.nodeId) ? d.get(p.nodeId) : Infinity }))
      .filter((x) => x.dist <= maxHops)
      .sort((a, b) => (a.dist - b.dist) || cmpStr(a.p.nodeId, b.p.nodeId) || cmpStr(a.p.id, b.p.id));
  }

  // Husks walk to the nearest damageable hero.
  function moveShadow(e) {
    const near = nearestTargets(e.nodeId, Infinity, true);
    if (!near.length || near[0].dist === 0) return;
    const toTarget = distMap(near[0].p.nodeId);
    const here = toTarget.get(e.nodeId);
    const hopsTo = S.graph.get(e.nodeId).connections.filter((n) => S.graph.get(n) && !S.graph.get(n).forbidden)
      .filter((n) => toTarget.get(n) === here - 1).sort(cmpStr);
    if (!hopsTo.length) return;
    e.nodeId = hopsTo[0];
    log('enemy-moved', { enemyId: e.id, nodeId: e.nodeId });
  }

  function startShadowAttack(e) {
    const near = nearestTargets(e.nodeId, 1, false);
    if (!near.length) return; // skipped: nobody valid in reach
    const t = near[0].p;
    const atk = { id: `atk-${++S.atkN}`, creatureId: e.id, targetId: t.id, lockedNode: t.nodeId, startedAt: S.vt, hitAt: S.vt + SHADOW_TELL_MS, gen: S.stopGeneration };
    S.attacks.push(atk);
    log('attack-started', { id: atk.id, creatureId: e.id, targetId: t.id, hitInMs: SHADOW_TELL_MS });
  }

  // ------------------------------------------------------------ Undertow (node-wide boss tell)
  // Rotates through the connected, standing heroes by id (public). The speaker is never picked.
  function startUndertow() {
    const r = S.rite;
    const pool = playersSorted().filter((p) => p.connected && !p.downed && !isLit(p.id));
    if (!pool.length) return;
    const target = pool.find((p) => r.lastTarget === null || p.id > r.lastTarget) || pool[0];
    r.lastTarget = target.id;
    const atk = {
      id: `atk-${++S.atkN}`, creatureId: BOSS_ID, targetId: target.id, lockedNode: target.nodeId, startedAt: S.vt,
      hitAt: S.vt + UNDERTOW_TELL_MS, gen: S.stopGeneration,
      // a tell opened while a hero was connected stays on them through a disconnect (no reconnect dodge)
      seats: playersSorted().filter((p) => p.connected).map((p) => p.id), evaded: [],
    };
    S.attacks.push(atk);
    log('attack-started', { id: atk.id, creatureId: BOSS_ID, targetId: target.id, hitInMs: UNDERTOW_TELL_MS, nodeId: atk.lockedNode });
  }

  function resolveDueAttacks() {
    for (const a of S.attacks.slice().sort((x, y) => (x.hitAt - y.hitAt) || cmpStr(x.id, y.id))) {
      if (!S.attacks.includes(a)) continue;
      if (a.gen !== S.stopGeneration) { dropAttack(a, 'stop-generation'); continue; }
      if (a.creatureId === BOSS_ID) {
        if (S.vt < a.hitAt) continue;
        S.attacks.splice(S.attacks.indexOf(a), 1);
        const victims = playersSorted().filter((p) => p.nodeId === a.lockedNode && !p.downed && !p.trackingImmune && !isLit(p.id) &&
          (p.connected || a.seats.includes(p.id)) && !a.evaded.includes(p.id)).map((p) => p.id);
        for (const id of victims) damage(id, UNDERTOW_DAMAGE, 'undertow');
        log('attack-resolved', { id: a.id, creatureId: BOSS_ID, targetId: a.targetId, outcome: victims.length ? 'hit' : 'missed' });
      } else {
        const e = shadowById(a.creatureId);
        const t = player(a.targetId);
        if (!e) dropAttack(a, 'enemy-dead');
        else if (!t || t.downed || t.trackingImmune) dropAttack(a, 'target-incapacitated');
        else if (isLit(t.id)) dropAttack(a, 'target-lit');
        else if (S.vt >= a.hitAt) {
          S.attacks.splice(S.attacks.indexOf(a), 1);
          const hurt = t.nodeId === a.lockedNode && hops(e.nodeId, t.nodeId) <= 1 && damage(t.id, SHADOW_DAMAGE, 'shadow-attack');
          log('attack-resolved', { id: a.id, creatureId: a.creatureId, targetId: t.id, outcome: hurt ? 'hit' : 'missed' });
        }
      }
      if (!PLAY.includes(phase())) return;
    }
  }

  function scheduleShadows() {
    for (const e of S.shadows.slice().sort((a, b) => a.serial - b.serial)) {
      if (S.vt >= e.nextAtkAt) {
        e.nextAtkAt = S.vt + SHADOW_ATTACK_EVERY_MS;
        if (!S.attacks.some((a) => a.creatureId === e.id)) startShadowAttack(e);
      }
      if (S.vt >= e.nextMoveAt) {
        e.nextMoveAt = S.vt + SHADOW_MOVE_EVERY_MS;
        if (!S.attacks.some((a) => a.creatureId === e.id)) moveShadow(e);
      }
    }
  }

  function scheduleUndertow() {
    const r = S.rite;
    if (r.nextUndertowAt === null || S.vt < r.nextUndertowAt || phase() !== 'R3' || isBossDone()) return;
    if (isSuppressed()) { r.nextUndertowAt = S.boss.suppressedUntil; return; } // delayed, never skipped
    r.nextUndertowAt = S.vt + (isSolo() ? UNDERTOW_SOLO_EVERY_MS : UNDERTOW_EVERY_MS)[r.tier];
    startUndertow();
  }

  // ------------------------------------------------------------ the Tide
  function tideStep() {
    const r = S.rite;
    if (phase() !== 'R3' || isBossDone() || unsettledNow()) return;
    if (r.floodUntil !== null && S.vt >= r.floodUntil) { r.floodUntil = null; r.tideNode = null; }
    if (r.floodAt !== null && S.vt >= r.floodAt) {
      r.floodAt = null;
      r.floodUntil = S.vt + TIDE_FLOOD_MS;
      log('TIDE_FLOOD', { nodeId: r.tideNode, floodMs: TIDE_FLOOD_MS });
      // light and circle holds end; the speaker's mirror hold only solo, where it is also the light and the circle
      for (const ch of holdsOrdered()) {
        const p = player(ch.playerId);
        if (p && p.nodeId === r.tideNode && RITUAL_KINDS.includes(ch.kind) && (ch.kind !== MIRROR_KIND || isSolo())) cancelHold(ch.playerId, 'doused');
      }
    }
    if (r.tideAt !== null && S.vt >= r.tideAt) {
      r.tideNode = TIDE_NODES[r.tideN % TIDE_NODES.length];
      r.tideN += 1;
      r.floodAt = S.vt + TIDE_WARN_MS;
      r.tideAt = S.vt + TIDE_EVERY_MS;
      log('TIDE_WARNING', { nodeId: r.tideNode, inMs: TIDE_WARN_MS });
    }
  }

  // ------------------------------------------------------------ damage / down / revive
  function damage(pid, amount, source) {
    const p = player(pid);
    if (!p || p.downed || !isPlay() || !Number.isInteger(amount) || amount <= 0) return false;
    p.hp = Math.max(0, p.hp - soak(p, amount));
    log('hit', { playerId: pid, source });
    // Being hit deals damage; it does not end a ritual hold. A revive channel is still interrupted.
    cancelRevivesBy(pid, 'bearer-damaged');
    if (p.hp === 0) kit.down(p.id, { source });
    return true;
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

  // Every revive due at this instant completes TOGETHER (sorted), then the roster is judged once by the step.
  function completeRevives() {
    const due = S.revives.filter((r) => S.vt >= r.completeAt)
      .sort((x, y) => cmpStr(x.reviverId, y.reviverId) || cmpStr(x.targetId, y.targetId));
    if (!due.length) return;
    S.revives = S.revives.filter((r) => !due.includes(r));
    for (const r of due) {
      if (!reviveValid(r)) { log('revive-cancelled', { reviverId: r.reviverId, targetId: r.targetId, reason: 'invalidated' }); continue; }
      kit.revive(r.targetId, { by: r.reviverId });
    }
  }

  // ------------------------------------------------------------ suppression, refill
  // The stun delays and never skips: husks freeze, an open tell or flood warning restarts in full at recovery.
  function suppress(by) {
    const r = S.rite;
    const until = S.boss.suppressedUntil;
    endRite('suppressed');
    let openTell = false;
    for (const a of S.attacks.slice()) {
      if (a.creatureId === BOSS_ID) openTell = true;
      dropAttack(a, 'suppressed');
    }
    if (r.nextUndertowAt !== null) r.nextUndertowAt = openTell ? until : Math.max(r.nextUndertowAt, until);
    if (r.floodAt !== null) { r.floodAt = null; r.tideNode = null; r.tideN -= 1; r.tideAt = until; }
    else if (r.tideAt !== null) r.tideAt = Math.max(r.tideAt, until);
    for (const e of S.shadows) { e.nextMoveAt += SUPPRESSED_DURATION_MS; e.nextAtkAt += SUPPRESSED_DURATION_MS; }
    if (S.nextBeatAt !== null) S.nextBeatAt = Math.max(S.nextBeatAt, until);
    log('deep-one-suppressed', { by, durationMs: SUPPRESSED_DURATION_MS });
  }

  function expireSuppression() {
    if (damageWindow.recover(S.boss, S.vt, S.boss)) {
      S.boss.recoveries += 1;
      log('deep-one-recovered', { recoveries: S.boss.recoveries });
    }
  }

  function beat() {
    if (phase() !== 'R3' || S.nextBeatAt === null || S.vt < S.nextBeatAt || isBossDone()) return;
    S.nextBeatAt += BEAT_MS;
    while (S.nextBeatAt <= S.vt) S.nextBeatAt += BEAT_MS; // a missed beat is never caught up
    S.rd.beat += 1;
    while (S.shadows.length < shadowCap()) spawnShadow();
  }

  // ------------------------------------------------------------ holds / channels
  function cancelChannels(reason) {
    kit.cancelAllHolds(reason);
    cancelChannelExtras(reason);
  }

  function cancelChannelExtras(reason) {
    for (const r of S.revives.slice().sort((x, y) => cmpStr(x.reviverId, y.reviverId))) {
      log('revive-cancelled', { reviverId: r.reviverId, targetId: r.targetId, reason: reason || 'channels-cancelled' });
    }
    S.revives = [];
    if (STOP_REASONS.includes(reason)) endRite(reason); // no attempt penalty from stop cleanup
    else {
      if (S.attacks.length) log('attacks-cancelled', { reason: reason || 'channels-cancelled', count: S.attacks.length });
      S.attacks = [];
    }
    if (reason) log('channels-cancelled', { reason });
  }

  function validateChannels() {
    const ph = phase();
    const r = S.rite;
    for (const ch of holdsOrdered()) {
      if (S.holds.get(ch.playerId) !== ch) continue;
      const p = player(ch.playerId);
      let good = Boolean(p && isAble(p) && (ph === 'R2' || ph === 'R3') && !isBossDone() && p.nodeId === ch.nodeId);
      if (good && ch.kind === CIRCLE_KIND) good = ch.nodeId === CIRCLE_NODE && !(ph === 'R3' && isSolo());
      else if (good && ch.kind === LIGHT_KIND) good = r.surfaced && hops(ch.nodeId, poolNode()) <= 1;
      else if (good && ch.kind === MIRROR_KIND) good = ch.nodeId === MIRROR_NODE && r.step === 'mirror' && r.caller === ch.playerId;
      if (!good) cancelHold(ch.playerId, 'invalidated');
      else if (!liveAt(ch, S.vt)) cancelHold(ch.playerId, 'lease-expired');
      else if (ch.kind === MIRROR_KIND) { if (S.vt - ch.startedAt >= MIRROR_CAP_MS) cancelHold(ch.playerId, 'hold-cap'); }
      else if (r.step !== 'mirror' && S.vt - ch.startedAt >= HOLD_CAP_MS) cancelHold(ch.playerId, 'hold-cap');
    }
    riteCheck();
    S.revives = S.revives.filter((x) => {
      const good = reviveValid(x);
      if (!good) log('revive-cancelled', { reviverId: x.reviverId, targetId: x.targetId, reason: 'invalidated' });
      return good;
    });
  }

  // Sage-style: an explicit channel id is required, including for the non-timed circle release.
  function requireOwnHold(pid, kind, cmd) {
    if (typeof cmd.channelId !== 'string' || !cmd.channelId) return { err: fail('INVALID_COMMAND', 'channelId required') };
    return kit.requireHold(pid, kind, cmd);
  }

  // ------------------------------------------------------------ judgement / terminal
  function failRun(reason) {
    const ph = phase();
    if (!PLAY.includes(ph)) return;
    const outcome = reason === 'name-spent' ? NAME_SPENT_OUTCOME
      : reason === 'recovered-x3' ? RECOVERED_X3_OUTCOME
        : reason === 'insufficient-roster' ? INSUFFICIENT_ROSTER_OUTCOME
          : reason === 'round-time-up' ? ROUND_TIME_UP_OUTCOME : PARTY_WIPED_OUTCOME;
    S.boss.outcome = outcome;
    S.boss.completedAt = S.vt;
    S.camp = CAMP.failCampaign(S.camp, S.rep.fail[ph], { failed: true, reason }, S.real);
    S.roundDeadlineAt = null;
    cancelChannels('failed');
    log('failed', { outcome, reason });
  }

  const rosterShort = (size) => S.N > 1 && size < 2;

  // Order after the round timeout: PARTY_WIPED, INSUFFICIENT_ROSTER, NAME_SPENT, RECOVERED_X3, then any win.
  function judgeRun(ph, roster) {
    if (!roster.living) { failRun('party-wiped'); return; }
    if (rosterShort(roster.size)) { failRun('insufficient-roster'); return; }
    if (S.rite.wrongNames >= WRONG_LIMIT) { failRun('name-spent'); return; }
    judgeRecoveries();
  }

  // A seat past grace but not yet expired: only X3 may resolve, and only when no roster loss is pending.
  function judgeUnsettled(ph, roster) {
    if (roster.living === 0 || rosterShort(roster.size - roster.unsettled.length)) return;
    judgeRecoveries();
  }

  function judgeRecoveries() {
    if (S.boss.recoveries >= RECOVERY_LOSS) failRun('recovered-x3');
  }

  // ------------------------------------------------------------ rounds
  function beginRound(round) {
    S.roundDeadlineAt = S.vt + (round === 3 ? R3_LIMIT_MS : ROUND_LIMIT_MS);
    S.rd = freshRound();
    S.shadows = [];
    S.attacks = [];
    S.rite = freshRite();
    damageWindow.clear(S.boss);
    S.spawnCursor = 0;
    S.nextBeatAt = null;
    for (const p of playersSorted()) { p.strikeAt = null; p.lastPoseAt = null; p.movingSample = false; p.holdCdUntil = null; }
    if (round === 1) {
      for (let i = 0; i < R1_SHADOW_COUNT; i += 1) spawnShadow();
    } else if (round === 2) {
      S.rd.wave = 1;
      for (let i = 0; i < SHADOWS_PER_WAVE; i += 1) spawnShadow();
      S.rite.surfaceAt = S.vt + FIRST_SURFACE_MS;
    } else {
      for (let i = 0; i < S.N; i += 1) spawnShadow();
      S.rite.surfaceAt = S.vt + FIRST_SURFACE_MS;
      S.rite.nextUndertowAt = S.vt + UNDERTOW_FIRST_MS;
      S.rite.tideAt = S.vt + TIDE_FIRST_MS;
      S.nextBeatAt = S.vt + BEAT_MS;
      log('deep-one-finale-ready', { circleNode: CIRCLE_NODE, mirrorNode: MIRROR_NODE, poolNodes: POOL_NODES.slice() });
    }
  }

  function reportClear(round) {
    S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep[`R${round}`], { complete: true }, S.real);
    S.breatherElapsed = 0;
    cancelChannels('round-cleared');
    S.shadows = [];
    damageWindow.clear(S.boss);
    S.rite = freshRite();
    S.roundDeadlineAt = null;
    S.nextBeatAt = null;
    for (const p of playersSorted()) {
      p.hp = PLAYER_HP;
      p.sanity = PLAYER_SANITY;
      p.downed = false;
      // Keep the phone's physical node across the breather and the next round.
      p.strikeAt = null;
      p.lastPoseAt = null;
      p.movingSample = false;
      p.holdCdUntil = null;
    }
    log('round-cleared', { round });
  }

  function checkProgress() {
    const ph = phase();
    if (!kit.canScheduleActions()) return;
    if (ph === 'R1') {
      if (S.shadows.length === 0) reportClear(1);
    } else if (ph === 'R2') {
      if (S.rd.wave === 1 && S.shadows.length === 0) {
        S.rd.wave = 2;
        for (let i = 0; i < SHADOWS_PER_WAVE; i += 1) spawnShadow();
      }
      if (S.rd.wave === 2 && S.shadows.length === 0 && S.rite.practiceDone) reportClear(2);
    } else if (ph === 'R3' && S.boss.banished) {
      S.boss.outcome = BANISHED_OUTCOME;
      S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep.R3, { complete: true }, S.real);
      S.camp = CAMP.finishDebrief(S.camp, S.real);
      S.roundDeadlineAt = null;
      cancelChannels('complete');
      log('complete', { outcome: BANISHED_OUTCOME });
    }
    if (!kit.canScheduleActions()) return;
    beat();
    scheduleUndertow();
    scheduleShadows();
  }

  // ------------------------------------------------------------ tracking loss & anti-cheat delay
  function activateDueTrackingImmunities() {
    for (const p of playersSorted()) {
      if (p.trackingState !== 'tracking' && !p.trackingImmune && p.trackingLostAtVt !== null &&
          S.vt - p.trackingLostAtVt >= S.trackingImmunityDelayMs) {
        p.trackingImmune = true;
        dropAttacksAimedAt(p.id, 'target-tracking-immune');
        log('tracking-immunity-active', { playerId: p.id });
      }
    }
  }

  function onSeatStateChanged(p, info) {
    if (info.change === 'down') {
      dropAttacksAimedAt(p.id, 'target-down');
      log('downed', { playerId: p.id, source: info.source });
    } else if (info.change === 'revive') {
      p.hp = REVIVE_HP;
      p.sanity = REVIVE_SANITY;
      log('revived', { playerId: p.id, by: info.by });
    } else if (info.recovered) {
      log('tracking-recovered', { playerId: p.id });
    } else if (info.lost) {
      p.lastPoseAt = null;
      p.movingSample = false;
      log('tracking-lost', { playerId: p.id });
      if (S.trackingImmunityDelayMs === 0) activateDueTrackingImmunities();
    }
  }

  // ------------------------------------------------------------ clock
  function advancePlayStep(dt) {
    kit.stepClock(dt);
    bankCredit(dt); // credit for the interval just elapsed, before anything changes at its end
    pauseObjectiveTimers(dt);
    if (!PLAY.includes(phase())) return;
    if (S.roundDeadlineAt !== null && S.vt >= S.roundDeadlineAt) { failRun('round-time-up'); return; } // phase timeout first
    // Settle all simultaneous lapses, hazards, hits and revives before judging losses and then objective progress.
    kit.batch(() => {
      kit.expireHolds();
      expireSuppression();
      tideStep();
      activateDueTrackingImmunities();
      resolveDueAttacks();
      if (S.rite.surfaceAt !== null && S.vt >= S.rite.surfaceAt && !unsettledNow() && PLAY.includes(phase())) surface();
      graceExpiry();
      readerLapse();
      completeRevives();
    });
  }

  // While a seat is unsettled the dive timer, the Tide, the Undertow schedule and the grace window stand still.
  function pauseObjectiveTimers(dt) {
    const r = S.rite;
    if (dt <= 0 || !unsettledBefore(dt)) return;
    for (const k of ['readerIdleAt', 'surfaceAt', 'nextUndertowAt', 'tideAt', 'floodAt', 'floodUntil', 'graceUntil']) if (r[k] !== null) r[k] += dt;
  }

  function timers({ edge, future }) {
    const action = kit.canScheduleActions() ? edge : future;
    for (const p of S.players.values()) {
      if (p.trackingState !== 'tracking' && !p.trackingImmune && p.trackingLostAtVt !== null) edge(p.trackingLostAtVt + S.trackingImmunityDelayMs);
    }
    if (S.roundDeadlineAt !== null) edge(S.roundDeadlineAt);
    if (S.boss.suppressedUntil !== null) edge(S.boss.suppressedUntil);
    const r = S.rite;
    for (const rv of S.revives) edge(rv.completeAt);
    for (const a of S.attacks) edge(a.hitAt);
    for (const ch of S.holds.values()) {
      const end = ch.startedAt + (ch.kind === MIRROR_KIND ? MIRROR_CAP_MS : HOLD_CAP_MS);
      if (end > S.vt) edge(end);
    }
    for (const e of S.shadows) { action(e.nextMoveAt); action(e.nextAtkAt); }
    for (const t of [r.readerIdleAt, r.surfaceAt, r.tideAt, r.floodAt, r.floodUntil, r.graceUntil]) if (t !== null) action(t);
    if (phase() === 'R3' && !isBossDone()) {
      if (S.nextBeatAt !== null) action(S.nextBeatAt);
      if (r.nextUndertowAt !== null) action(r.nextUndertowAt);
    }
  }

  // A safety resume re-announces the same targets for the full tell.
  function retelegraph() {
    kit.retelegraph(S.attacks, (a) => (a.creatureId === BOSS_ID ? UNDERTOW_TELL_MS : SHADOW_TELL_MS));
    if (S.attacks.length) log('attacks-retelegraphed', { count: S.attacks.length });
  }

  // ------------------------------------------------------------ roster / connection / seat expiry
  function afterJoin(id) {
    S.boss.maxHp = S.players.size <= 1 ? BOSS_HP_SOLO : BOSS_HP_PARTY;
    S.boss.hp = S.boss.maxHp;
    return { playerId: id, nodeId: 'hall', soloNotice: S.players.size === 1 ? SOLO_NOTICE : null };
  }

  // The role survives a disconnect (no reconnect trick to shed it and speak); it passes when someone else reads or lights meanwhile.
  const readerHere = () => Boolean(S.rite.reader && (S.players.size <= 2 || player(S.rite.reader)?.connected));
  const sawName = (pid) => { if (!S.rite.readBy.includes(pid)) S.rite.readBy.push(pid); };
  // Seats that could still speak properly. From 4 up one of them may be silent, so a refusal needs two.
  const freshSpeakers = (pid) => playersSorted().filter((q) => q.id !== pid && q.id !== S.rite.reader && q.id !== S.rite.wrongBy && !S.rite.readBy.includes(q.id)).length;
  const spareNeed = () => (S.players.size >= 4 ? 2 : 1);
  function clearReader(pid) {
    if (S.rite.reader !== pid) return;
    S.rite.reader = null;
    log('READER_LEFT', {});
  }

  function onConnectionChanged({ player: p, connected, hostDrop }) {
    p.lastPoseAt = null;
    p.movingSample = false;
    if (hostDrop) { endRite('host-lost'); return; } // no penalty; the host's loss freezes everything else
    if (connected) return;
    for (const r of S.revives.filter((x) => x.targetId === p.id)) log('revive-cancelled', { reviverId: r.reviverId, targetId: p.id, reason: 'target-disconnected' });
    S.revives = S.revives.filter((r) => r.targetId !== p.id);
  }

  function releaseSeat(p) {
    cancelHold(p.id, 'seat-expired');
    cancelRevivesBy(p.id, 'seat-expired');
    S.revives = S.revives.filter((r) => r.targetId !== p.id);
    clearReader(p.id);
    dropAttacksAimedAt(p.id, 'seat-expired');
  }

  const expireSeat = (pid, real) => expireSeats([pid], real);

  // ------------------------------------------------------------ commands
  function holdRefusal(p) {
    const cd = holdCooldownMs(p);
    return cd > 0 ? fail('HOLD_COOLDOWN', `your hold needs ${cd} ms before it can begin again`) : null;
  }
  const busy = (pid) => (isBusy(pid) ? fail('ALREADY_CHANNELLING', 'already performing a hold or revive') : null);
  const unsettledRefusal = () => (unsettledNow() ? fail('ROSTER_UNSETTLED', 'wait for disconnected seats to be reconciled') : null);

  function startHold(pid, kind, nodeId, durationMs) {
    const { ch, err } = newHold(pid, kind, nodeId, durationMs);
    if (err) return { err };
    return { ch };
  }

  function strikeElder(pid, p, dmg) {
    if (phase() !== 'R3') return fail('WRONG_PHASE', 'the elder can only be struck in R3');
    if (!S.rite.surfaced) return fail('NOT_SURFACED', 'the elder is under');
    if (hops(p.nodeId, poolNode()) > STRIKE_RANGE_HOPS) return fail('OUT_OF_RANGE', 'too far from it');
    if (isSuppressed()) return fail('DEEP_ONE_SUPPRESSED', 'it is suppressed; damage is rejected');
    S.boss.damageTaken += dmg;
    S.boss.hp = Math.max(1, S.boss.hp - dmg); // never a kill win
    const solo = isSolo();
    let { crossed: suppressedNow } = damageWindow.record(S.boss, S.vt, pid, dmg, {
      threshold: solo ? SUPPRESS_DAMAGE : Infinity, windowMs: SUPPRESS_WINDOW_MS, durationMs: SUPPRESSED_DURATION_MS,
    });
    // Party: the same 50 in 5 s must come from at least two seats (Kraken's two-striker rule).
    if (!solo && damageWindow.total(S.boss, S.vt, SUPPRESS_WINDOW_MS) >= SUPPRESS_DAMAGE &&
        new Set(S.boss.hits.map((x) => x.by)).size >= MIN_DISTINCT_STRIKERS) {
      Object.assign(S.boss, { suppressedUntil: S.vt + SUPPRESSED_DURATION_MS, striker: pid, hits: [] });
      suppressedNow = true;
    }
    if (suppressedNow) suppress(pid);
    p.strikeAt = S.vt;
    log('deep-one-struck', { playerId: pid, suppressed: isSuppressed() });
    return ok({ targetId: BOSS_ID, damage: dmg, suppressedNow, suppressed: isSuppressed() });
  }

  function strikeShadow(pid, p, tid, dmg) {
    const ph = phase();
    if (!PLAY.includes(ph)) return fail('WRONG_PHASE', 'no shadows to strike right now');
    const e = shadowById(tid); // a hero id is never a target: the same NOT_FOUND as any unknown id
    if (!e) return fail('NOT_FOUND', 'that target is not here');
    if (hops(p.nodeId, e.nodeId) > STRIKE_RANGE_HOPS) return fail('OUT_OF_RANGE', 'too far from the target');
    p.strikeAt = S.vt;
    e.health = Math.max(0, e.health - dmg);
    const dead = e.health === 0;
    log('enemy-struck', { playerId: pid, targetId: e.id, dead });
    if (dead) {
      S.shadows.splice(S.shadows.indexOf(e), 1);
      for (const a of S.attacks.filter((x) => x.creatureId === e.id)) dropAttack(a, 'enemy-dead');
    }
    return ok({ targetId: e.id, damage: dmg, remainingHealth: e.health, dead });
  }

  // Ritual commands carry the public attempt id: a delayed or replayed answer never reaches another attempt.
  function ritePrecheck(cmd, phases) {
    if (!phases.includes(phase())) return fail('WRONG_PHASE', `the rite is performed in ${phases.join(' and ')}`);
    if (typeof cmd.attemptId !== 'string' || !cmd.attemptId.trim()) return fail('INVALID_COMMAND', 'attemptId required');
    if (cmd.attemptId !== riteId()) return fail('STALE_ATTEMPT', 'this attempt has ended');
    return null;
  }

  // Only the caller receives the correlation id. Keep it out of the event stream and viewer snapshots.
  function dispatch(pid, cmd, real) {
    const result = kit.dispatch(pid, cmd, real);
    return typeof cmd?.commandId === 'string' ? { ...result, commandId: cmd.commandId } : result;
  }

  function runCommand(pid, cmd) {
    const p = player(pid);
    const ph = phase();
    const isHost = pid === S.host;
    const needAct = () => (p.downed ? fail('PLAYER_DOWNED', 'you are down') : null);
    const blocked = () => fail('RITUAL_BLOCKED', 'the rite has not taken hold');
    const r = S.rite;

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
          runId: `deep-one-${S.opts.roomId}-${S.opts.seed}`,
          hostActorId: S.host,
          layoutId: S.opts.roomId,
          partyAtStart: playersSorted().map((x) => x.id),
          seed: S.opts.seed,
          now: S.real,
        });
        const soloNotice = n === 1 ? SOLO_NOTICE : null;
        log('begin', { scenarioId: SCENARIO_ID, players: n, bossHpMax: S.boss.maxHp, soloNotice });
        return ok({ phase: phase(), bossHpMax: S.boss.maxHp, soloNotice, quotas: quotasFor(n), roundLimitMs: ROUND_LIMIT_MS, finaleLimitMs: R3_LIMIT_MS });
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
        const d = needAct(); if (d) return d;
        if (ph === 'LOBBY') return fail('NOT_STARTED', 'the host has not begun the haunt');
        if (TERMINAL.includes(ph)) return fail('HAUNT_OVER', `the haunt is ${ph}`);
        if (!MOVING.includes(ph)) return fail('WRONG_PHASE', `cannot move during ${ph}`);
        if (typeof cmd.toNodeId !== 'string' || !cmd.toNodeId.trim()) return fail('INVALID_COMMAND', 'toNodeId required');
        const target = S.graph.get(cmd.toNodeId.trim());
        if (!target) return fail('UNKNOWN_NODE', `node ${cmd.toNodeId} does not exist`);
        if (target.forbidden) return fail('FORBIDDEN_NODE', `${target.id} is not playable`);
        if (!S.graph.get(p.nodeId).connections.includes(target.id)) return fail('NOT_ADJACENT', `${target.id} is not connected to ${p.nodeId}`);
        cancelHold(pid, 'bearer-moved'); // leaving an anchor interrupts the channel
        cancelRevivesBy(pid, 'bearer-moved');
        p.nodeId = target.id;
        p.movingSample = false;
        log('player-moved', { playerId: pid, nodeId: target.id });
        return ok({ nodeId: target.id });
      }
      case 'pickupItem':
      case 'dropItem': {
        // No portable item exists in this haunt: every probe answers the same generic ITEM_UNAVAILABLE (never who holds what).
        const pickup = cmd.type === 'pickupItem';
        const guard = () => needAct() || (isBusy(pid) ? fail('ALREADY_CHANNELLING', 'already performing a hold or revive') : null);
        const res = pickup ? kit.pickupItem(pid, cmd, { guard, capacity: ITEM_CAPACITY }) : kit.dropItem(pid, cmd, { guard });
        if (res.err && ['UNKNOWN_ITEM', 'ITEM_NOT_STAGED', 'WRONG_NODE', 'ITEM_NOT_CARRIED', 'BAG_FULL'].includes(res.err.error.code)) {
          return fail('ITEM_UNAVAILABLE', 'that item is not available here');
        }
        if (res.err) return res.err;
        return fail('ITEM_UNAVAILABLE', 'that item is not available here');
      }
      case 'reportMotion': {
        // Trusted pose-derived stillness only (never a client total): one boolean per pose sample. Hands in view approximation.
        if (typeof cmd.isStill !== 'boolean') return fail('INVALID_COMMAND', 'isStill boolean required');
        if (cmd.isStill) p.movingSample = false;
        else {
          const prev = p.movingSample && p.lastPoseAt !== null && S.vt - p.lastPoseAt <= POSE_GAP_MS ? 1 : 0;
          p.movingSample = true;
          if (prev + 1 >= CIRCLE_BREAK_SAMPLES && ritualHoldOf(pid)) {
            cancelHold(pid, 'hands-out-of-view');
            p.movingSample = false;
          }
        }
        p.lastPoseAt = S.vt;
        return ok({});
      }
      case 'beginCircle': {
        const d = needAct(); if (d) return d;
        if (ph !== 'R2' && ph !== 'R3') return fail('WRONG_PHASE', 'the circle is held in R2 and R3');
        if (p.nodeId !== CIRCLE_NODE) return fail('WRONG_NODE', `stand at ${CIRCLE_NODE} to hold the circle`);
        if (floodedNode() === p.nodeId) return fail('NODE_FLOODED', 'the floor is under water');
        if (ph === 'R3' && isSolo()) return blocked();
        const rf = holdRefusal(p) || busy(pid) || unsettledRefusal(); if (rf) return rf;
        const h = startHold(pid, CIRCLE_KIND, CIRCLE_NODE, 0); // leased, no elapsed completion
        if (h.err) return h.err;
        p.movingSample = false;
        log('circle-hold-started', { playerId: pid, nodeId: CIRCLE_NODE });
        return ok(holdResult(h.ch));
      }
      case 'beginLight': {
        const d = needAct(); if (d) return d;
        const e = ritePrecheck(cmd, ['R2', 'R3']); if (e) return e;
        if (!r.surfaced) return fail('NOT_SURFACED', 'the elder is under');
        if (hops(p.nodeId, poolNode()) > 1) return fail('WRONG_NODE', 'the light does not reach from here');
        if (floodedNode() === p.nodeId) return fail('NODE_FLOODED', 'the floor is under water');
        if (isSolo() && r.readings >= READINGS_NEEDED) return blocked(); // the solo finale is beginMirror only
        const rf = holdRefusal(p) || busy(pid) || unsettledRefusal(); if (rf) return rf;
        const h = startHold(pid, LIGHT_KIND, p.nodeId, READ_MS);
        if (h.err) return h.err;
        h.ch.credit = 0;
        p.movingSample = false;
        if (ph === 'R3' && r.readings >= READINGS_NEEDED && !readerHere()) { r.reader = pid; log('READER', { playerId: pid }); sawName(pid); }
        log('light-started', { playerId: pid, nodeId: p.nodeId });
        return ok(holdResult(h.ch, { attemptId: riteId(), durationMs: READ_MS }));
      }
      case 'finishLight': {
        const d = needAct(); if (d) return d;
        const e = ritePrecheck(cmd, ['R2', 'R3']); if (e) return e;
        const h = requireOwnHold(pid, LIGHT_KIND, cmd);
        if (h.err) return h.err;
        const u = unsettledRefusal(); if (u) return u;
        if (r.readings >= READINGS_NEEDED || isSuppressed()) return blocked();
        if (ph === 'R3' && readerHere() && r.reader !== pid) return fail('NOT_READER', 'another hero is the Reader');
        if (h.ch.credit < READ_MS) return fail('HOLD_TOO_SHORT', 'the light has not held long enough');
        cancelHold(pid, 'read');
        if (ph === 'R2') { // practice: nothing carries into R3, the elder is gone for the round
          r.practiceDone = true;
          r.surfaced = false;
          for (const ch of holdsOrdered()) if (ch.kind === LIGHT_KIND) cancelHold(ch.playerId, 'dived');
          log('practice-read', { playerId: pid });
          return ok({ practice: true });
        }
        if (!readerHere()) { r.reader = pid; log('READER', { playerId: pid }); }
        r.readings += 1;
        sawName(pid);
        plog('glyph-read', { playerId: pid, slot: r.readings, glyph: trueCard().glyphs[r.readings - 1] });
        log('READING', { playerId: pid, count: r.readings });
        dive();
        return ok({ readings: r.readings });
      }
      case 'beginMirror': {
        const d = needAct(); if (d) return d;
        const e = ritePrecheck(cmd, ['R3']); if (e) return e;
        if (p.nodeId !== MIRROR_NODE) return fail('WRONG_NODE', `speak at ${MIRROR_NODE}`);
        if (isSolo() && floodedNode() === MIRROR_NODE) return fail('NODE_FLOODED', 'the floor is under water');
        const resuming = r.step === 'mirror' && r.caller === pid;
        if (!CARDS.some((c) => c.id === cmd.cardId) || r.struck.includes(cmd.cardId) || (resuming && cmd.cardId !== r.cardId)) {
          return fail('INVALID_COMMAND', 'that card cannot be spoken');
        }
        if ((r.step === 'mirror' && !resuming) || !r.surfaced || !r.naming || isSuppressed() || !supportOk(S.vt, pid)) return blocked();
        if (!isSolo() && r.reader === pid) return fail('READER_CANNOT_SPEAK', 'the one who reads may not say it');
        if (!isSolo() && !resuming && r.readBy.includes(pid) && freshSpeakers(pid) >= spareNeed()) return fail('READER_CANNOT_SPEAK', 'the one who reads may not say it');
        if (!resuming && r.wrongBy === pid && playersSorted().some((q) => q.id !== pid && q.id !== r.reader)) return fail('SPEAKER_SPENT', 'another hero must say it now');
        if (!resuming && r.brokeBy === pid && S.players.size >= 4 && freshSpeakers(pid) >= spareNeed()) return fail('SPEAKER_SPENT', 'another hero must say it now');
        const rf = holdRefusal(p) || busy(pid) || unsettledRefusal(); if (rf) return rf;
        const h = startHold(pid, MIRROR_KIND, MIRROR_NODE, MIRROR_MS);
        if (h.err) return h.err;
        p.movingSample = false;
        if (!resuming) { r.step = 'mirror'; r.caller = pid; r.cardId = cmd.cardId; r.creditMs = 0; r.graceUsed = false; r.graceUntil = null; }
        dropAttacksAimedAt(pid, 'target-lit');
        log('mirror-started', { playerId: pid, attemptId: riteId() });
        return ok(holdResult(h.ch, { attemptId: riteId(), creditMs: r.creditMs, durationMs: MIRROR_MS }));
      }
      case 'finishMirror': {
        const d = needAct(); if (d) return d;
        const e = ritePrecheck(cmd, ['R3']); if (e) return e;
        const h = requireOwnHold(pid, MIRROR_KIND, cmd);
        if (h.err) return h.err;
        const u = unsettledRefusal(); if (u) return u;
        if (r.creditMs < MIRROR_MS) return fail('HOLD_TOO_SHORT', 'the name is not finished');
        if (r.step !== 'mirror' || r.caller !== pid || isSuppressed() || !r.surfaced || !finaleComplete()) return blocked();
        const cardId = r.cardId;
        S.holds.delete(pid);
        newAttempt();
        if (cardId !== trueCard().id) {
          r.wrongNames += 1;
          r.struck.push(cardId);
          r.wrongBy = pid;
          log('WRONG_NAME', { playerId: pid, cardId, wrongNames: r.wrongNames });
          if (r.wrongNames < WRONG_LIMIT) { dive(); tierUp(); validateChannels(); }
          else kit.judge();
          return ok({ wrongName: true });
        }
        S.boss.damageTaken += STRIKE_DAMAGE;
        S.boss.hp = Math.max(1, S.boss.hp - STRIKE_DAMAGE);
        S.boss.banished = true;
        S.boss.banishedBy = pid;
        S.boss.banishedAt = S.vt;
        damageWindow.clear(S.boss);
        S.boss.outcome = BANISHED_OUTCOME;
        S.boss.completedAt = S.vt;
        log('DEEP_ONE_BANISHED', { playerId: pid, nodeId: MIRROR_NODE, outcome: BANISHED_OUTCOME });
        return ok({ completed: true });
      }
      case 'holdAck': {
        if (S.holds.has(pid) && typeof cmd.channelId !== 'string') return fail('INVALID_COMMAND', 'channelId required');
        return kit.holdAck(pid, cmd);
      }
      case 'cancel': {
        if (S.holds.has(pid) && typeof cmd.channelId !== 'string') return fail('INVALID_COMMAND', 'channelId required');
        return kit.cancelCommand(pid, cmd);
      }
      case 'sidestep': {
        const d = needAct(); if (d) return d;
        if (!PLAY.includes(ph)) return fail('WRONG_PHASE', 'sidestep during a round');
        if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
        const aimed = S.attacks.filter((a) => a.gen === S.stopGeneration &&
          (a.creatureId === BOSS_ID ? a.lockedNode === p.nodeId && !a.evaded.includes(pid) : a.targetId === pid));
        if (!aimed.length) return fail('NO_CHARGE', 'no attack is aimed at you');
        const close = aimed.filter((a) => a.hitAt - S.vt <= SIDESTEP_WINDOW_MS);
        if (!close.length) return fail('TOO_EARLY', 'sidestep in the last 500 ms before the hit');
        for (const a of close) {
          if (a.creatureId === BOSS_ID) a.evaded.push(pid);
          else dropAttack(a, 'sidestepped');
        }
        return ok({ evaded: close.length });
      }
      case 'strike': {
        const d = needAct(); if (d) return d;
        if (!PLAY.includes(ph)) return fail('WRONG_PHASE', 'strike during a round');
        if (typeof cmd.targetId !== 'string' || !cmd.targetId.trim()) return fail('INVALID_COMMAND', 'targetId required');
        if (cmd.weapon !== undefined && cmd.weapon !== 'sword' && cmd.weapon !== 'punch') return fail('INVALID_COMMAND', 'weapon must be sword or punch');
        if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
        if (p.strikeAt !== null && S.vt - p.strikeAt < STRIKE_COOLDOWN_MS) return fail('COOLDOWN', 'strike is cooling down');
        const dmg = force(S, cmd.weapon === 'punch' ? PUNCH_DAMAGE : STRIKE_DAMAGE);
        const tid = cmd.targetId.trim();
        return tid === BOSS_ID ? strikeElder(pid, p, dmg) : strikeShadow(pid, p, tid, dmg);
      }
      case 'revive': {
        const d = needAct(); if (d) return d;
        if (!PLAY.includes(ph)) return fail('WRONG_PHASE', 'no revives outside a round');
        if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
        const t = player(cmd.targetId);
        if (!t || t.id === pid || !t.downed) return fail('NOT_DOWNED', 'target is not down');
        if (!t.connected) return fail('NOT_CONNECTED', 'target player is not connected');
        if (hops(p.nodeId, t.nodeId) > 1) return fail('WRONG_NODE', 'reach the downed player first');
        S.revives.push({ reviverId: pid, targetId: t.id, startedAt: S.vt, completeAt: S.vt + REVIVE_MS });
        log('revive-started', { reviverId: pid, targetId: t.id });
        return ok({ completeAt: S.vt + REVIVE_MS });
      }
      case 'cancelRevive': {
        const idx = S.revives.findIndex((x) => x.reviverId === pid);
        if (idx === -1) return fail('NO_ACTIVE_REVIVE', 'no active revive to cancel');
        const [removed] = S.revives.splice(idx, 1);
        log('revive-cancelled', { reviverId: pid, targetId: removed.targetId, reason: 'cancelled-by-player' });
        return ok({ cancelled: true, targetId: removed.targetId });
      }
      default:
        return fail('UNKNOWN_COMMAND', `unknown command type ${String(cmd.type)}`);
    }
  }

  // ------------------------------------------------------------ snapshot (strict per-viewer privacy)
  function publicRoles(pid) {
    const roles = [];
    if (S.rite.reader === pid) roles.push('reader');
    if (S.rite.caller === pid) roles.push('speaker');
    if (holdOfKind(pid, LIGHT_KIND)) roles.push('light');
    if (holdOfKind(pid, CIRCLE_KIND)) roles.push('circle');
    return roles;
  }

  function ritualView() {
    const r = S.rite;
    const holders = (kind) => playersSorted().filter((p) => holdOfKind(p.id, kind)).map((p) => p.id);
    return {
      active: r3(),
      surfaced: r.surfaced,
      poolNodeId: r.surfaced ? poolNode() : null,
      surfaceInMs: r.surfaceAt === null ? null : Math.max(0, r.surfaceAt - S.vt),
      tier: r.tier,
      readings: r.readings,
      readingsNeeded: READINGS_NEEDED,
      readerId: r.reader,
      practiceDone: r.practiceDone,
      namingOpen: r.naming,
      cards: r.naming ? CARDS.map((c) => ({ id: c.id, glyphs: c.glyphs.slice(), struck: r.struck.includes(c.id) })) : [],
      wrongNames: r.wrongNames,
      attemptId: riteId(),
      step: r.step,
      speakerId: r.caller,
      spokenCardId: r.step === 'mirror' ? r.cardId : null, // the speaker's tap, so the party can catch a slip
      spentSpeakerId: r.wrongBy,
      // why a beginMirror can be refused: both follow from the public log, nothing here depends on the name
      brokeSpeakerId: r.brokeBy,
      readByIds: r.readBy.slice(),
      creditMs: r.creditMs,
      durationMs: MIRROR_MS,
      graceRemainingMs: r.graceUntil === null ? null : Math.max(0, r.graceUntil - S.vt),
      circle: { nodeId: CIRCLE_NODE, required: quotasFor(S.players.size).circleHolders, holderIds: holders(CIRCLE_KIND) },
      lightHolderIds: holders(LIGHT_KIND),
      mirrorNodeId: MIRROR_NODE,
    };
  }

  function getSnapshot(pid, opts) {
    const ph = phase();
    const me = pid ? player(pid) : null;
    const myHold = me ? S.holds.get(me.id) || null : null;
    const suppressed = isSuppressed();
    const r = S.rite;
    const hold = myHold ? kit.holdView(myHold) : null;
    if (hold && hold.kind !== CIRCLE_KIND) { // the self view counts down credited progress, not wall time
      hold.creditMs = hold.kind === MIRROR_KIND ? r.creditMs : myHold.credit;
      hold.remainingMs = Math.max(0, (hold.kind === MIRROR_KIND ? MIRROR_MS : READ_MS) - hold.creditMs);
      hold.completeAt = S.vt + hold.remainingMs;
    }
    const d = me ? distMap(me.nodeId) : null;
    const near = (node) => (d.has(node) ? d.get(node) : Infinity) <= STRIKE_RANGE_HOPS;

    const players = playersSorted().map((p) => ({
      id: p.id, name: p.name, nodeId: p.nodeId, connected: p.connected, downed: p.downed, roles: publicRoles(p.id),
    }));
    const nodes = Array.from(S.graph.values()).map((n) => ({
      id: n.id, label: n.label, tags: n.tags.slice(), forbidden: n.forbidden, connections: n.connections.slice(),
    }));
    const enemies = S.shadows.map((e) => ({ id: e.id, kind: 'husk', nodeId: e.nodeId, health: e.health, alive: true }));
    const strikeTargets = [];
    if (me && !me.downed && PLAY.includes(ph)) {
      for (const e of S.shadows) if (near(e.nodeId)) strikeTargets.push(e.id);
      if (ph === 'R3' && r.surfaced && !suppressed && !isBossDone() && near(poolNode())) strikeTargets.push(BOSS_ID);
    }
    const flooded = floodedNode();

    const snap = {
      type: 'snapshot',
      scenarioId: SCENARIO_ID,
      at: S.vt,
      stopGeneration: S.stopGeneration,
      round: { id: 'DEEP_ONE', scenarioId: SCENARIO_ID, state: ph, complete: TERMINAL.includes(ph) && ph !== 'STOPPED' },
      stop: kit.stopView(),
      you: me ? {
        id: me.id,
        name: me.name,
        nodeId: me.nodeId,
        hp: me.hp,
        sanity: me.sanity,
        downed: me.downed,
        connected: me.connected,
        trackingState: me.trackingState,
        trackingImmune: me.trackingImmune,
        inventory: kit.inventoryOf(me.id),
        nearbyItems: [],
        // the only player-facing place the name ever appears: the Reader's own glyphs
        glyphs: r.reader === me.id ? trueCard().glyphs.slice(0, r.readings) : [],
        cardId: r.caller === me.id ? r.cardId : null,
        hold,
        holdReadyInMs: holdCooldownMs(me),
      } : null,
      players,
      nodes,
      deepOne: {
        nodeId: r.surfaced ? poolNode() : null,
        surfaced: r.surfaced,
        hp: S.boss.hp,
        maxHp: S.boss.maxHp,
        suppressed,
        suppressedRemainingMs: suppressed ? Math.max(0, S.boss.suppressedUntil - S.vt) : 0,
        suppressionThreshold: SUPPRESS_DAMAGE,
        recoveries: S.boss.recoveries,
        banished: S.boss.banished,
        outcome: S.boss.outcome,
      },
      creature: { species: BOSS_ID, nodeId: r.surfaced ? poolNode() : null, frozen: suppressed },
      haunt: {
        scenarioId: SCENARIO_ID,
        phase: ph,
        host: S.host,
        hostPaused: S.hostPaused,
        pauseReason: S.hostPaused ? 'host-disconnected' : null,
        minPlayers: MIN_PLAYERS,
        soloNotice: isSolo() ? SOLO_NOTICE : null,
        quotas: quotasFor(Math.max(1, S.players.size)),
        round: {
          limitMs: activeLogicalPhase() === 'R3' ? R3_LIMIT_MS : ROUND_LIMIT_MS,
          remainingMs: S.roundDeadlineAt === null ? null : Math.max(0, S.roundDeadlineAt - S.vt),
        },
        ritual: ritualView(),
        tide: {
          warningNodeId: r.floodAt === null ? null : r.tideNode,
          warningRemainingMs: r.floodAt === null ? null : Math.max(0, r.floodAt - S.vt),
          floodedNodeId: flooded,
          floodRemainingMs: flooded === null ? null : r.floodUntil - S.vt,
          // the schedule is public and fixed, so a party can time the 5 s finale between floods
          nextWarningInMs: r.tideAt === null ? null : Math.max(0, r.tideAt - S.vt),
          nextNodeId: r.tideAt === null ? null : TIDE_NODES[r.tideN % TIDE_NODES.length],
        },
        shadowCount: S.shadows.length,
        breather: ph.startsWith('BREATHER') ? { remainingMs: Math.max(0, BREATHER_MS - S.breatherElapsed) } : null,
        wave: activeLogicalPhase() === 'R2' ? { index: S.rd.wave, total: R2_WAVES } : null,
        enemies,
        strikeTargets,
        attacks: S.attacks.map((a) => ({
          id: a.id, creatureId: a.creatureId, targetId: a.targetId, hitInMs: Math.max(0, a.hitAt - S.vt),
          nodeId: a.creatureId === BOSS_ID ? a.lockedNode : null,
        })),
        revives: S.revives.map((x) => ({ reviverId: x.reviverId, targetId: x.targetId, remainingMs: Math.max(0, x.completeAt - S.vt) })),
      },
    };
    if (opts && opts.director === true) {
      // Director view only: the name and the private log. Never served to a player.
      snap.director = { trueCardId: trueCard().id, privateLog: clone(S.privateLog) };
    }
    return snap;
  }

  // ------------------------------------------------------------ checkpoint / restore
  function checkpoint() {
    return clone(Object.assign({ v: 1, scenarioId: SCENARIO_ID, opts: S.opts }, kit.checkpointCore(), {
      N: S.N,
      rite: S.rite,
      shadows: S.shadows,
      shadowSerial: S.shadowSerial,
      spawnCursor: S.spawnCursor,
      attacks: S.attacks,
      atkN: S.atkN,
      rd: S.rd,
      boss: S.boss,
      revives: S.revives,
      roundDeadlineAt: S.roundDeadlineAt,
      nextBeatAt: S.nextBeatAt,
    }));
  }

  function restore(cp, realNow) {
    const c = clone(typeof cp === 'string' ? JSON.parse(cp) : cp);
    S = build(c.opts);
    kit.restoreCore(c, seatDefaults, realNow);
    S.N = c.N || 0;
    S.rite = Object.assign(freshRite(), c.rite || {});
    if (S.rite.surfaced && S.rite.readerIdleAt === null) S.rite.readerIdleAt = S.vt + READER_IDLE_MS; // an older checkpoint
    S.shadows = c.shadows || [];
    S.shadowSerial = c.shadowSerial || 0;
    S.spawnCursor = c.spawnCursor || 0;
    S.attacks = c.attacks || [];
    S.atkN = c.atkN || 0;
    S.rd = Object.assign(freshRound(), c.rd || {});
    S.boss = Object.assign({}, S.boss, c.boss || {});
    S.revives = c.revives || [];
    S.roundDeadlineAt = c.roundDeadlineAt ?? null;
    S.nextBeatAt = c.nextBeatAt ?? null;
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
    expireSeat,
    expireSeats,
    advanceTo,
    getSnapshot,
    snapshot: getSnapshot,
    getDirectorSnapshot: () => getSnapshot(null, { director: true }),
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
  createDeepOneHaunt,
  createHaunt: createDeepOneHaunt,
  SCENARIO_ID, DEFINITION_ID, BOSS_ID,
  BANISHED_OUTCOME, NAME_SPENT_OUTCOME, RECOVERED_X3_OUTCOME, PARTY_WIPED_OUTCOME, INSUFFICIENT_ROSTER_OUTCOME, ROUND_TIME_UP_OUTCOME,
  CIRCLE_NODE, MIRROR_NODE, POOL_NODES, SPAWN_CYCLE, TIDE_NODES, PLAYABLE_NODES,
  CIRCLE_KIND, LIGHT_KIND, MIRROR_KIND, ITEM_CAPACITY, MIN_PLAYERS, MAX_PLAYERS, SOLO_NOTICE,
  GLYPHS, CARDS, READINGS_NEEDED, READ_MS, MIRROR_MS, FIRST_SURFACE_MS, DIVE_PARTY_MS, DIVE_SOLO_MS, WRONG_LIMIT, TIER_CAP,
  UNDERTOW_FIRST_MS, UNDERTOW_EVERY_MS, UNDERTOW_SOLO_EVERY_MS, UNDERTOW_TELL_MS, UNDERTOW_DAMAGE, TIDE_FIRST_MS, TIDE_EVERY_MS, TIDE_WARN_MS, TIDE_FLOOD_MS,
  READER_IDLE_MS, MIN_DISTINCT_STRIKERS, GRACE_MS, HOLD_CAP_MS, MIRROR_CAP_MS, HOLD_COOLDOWN_MS, HOLD_COOLDOWN_REASONS, CIRCLE_BREAK_SAMPLES, POSE_GAP_MS,
  BEAT_MS, RECOVERY_LOSS, ROUND_LIMIT_MS, R3_LIMIT_MS, ATTACK_STAGGER_MS,
  BOSS_HP_PARTY, BOSS_HP_SOLO, STRIKE_DAMAGE, PUNCH_DAMAGE, STRIKE_COOLDOWN_MS,
  SUPPRESS_DAMAGE, SUPPRESS_WINDOW_MS, SUPPRESSED_DURATION_MS,
  SHADOW_HEALTH, SHADOW_DAMAGE, SHADOW_MOVE_EVERY_MS, SHADOW_ATTACK_EVERY_MS, SHADOW_TELL_MS, SIDESTEP_WINDOW_MS,
  R1_SHADOW_COUNT, R2_WAVES, SHADOWS_PER_WAVE, PLAYER_HP, PLAYER_SANITY, REVIVE_MS, REVIVE_HP, REVIVE_SANITY,
  HOLD_LEASE_MS, BREATHER_MS, DISCONNECT_GRACE_MS, MAX_CATCHUP_MS, TRACKING_IMMUNITY_DELAY_MS,
  quotasFor,
};
