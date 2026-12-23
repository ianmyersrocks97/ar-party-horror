'use strict';

/*
 * Star-spawn full-haunt authoritative loop director (H2-03.star-spawn-clock, "Before the stars come right").
 *
 * Pure, clock-injected, seeded, built on haunt-kit.js. Binding spec: C:/haunt-work/wave15/specs/H2-03-star-spawn.md.
 * Tags: LOCKED = owner lock; SOURCE = L02; RULING = overseer; DESIGN DRAFT = chosen by the spec, Ian may override.
 * The shared H2 ritual functions (circleComplete, bankCredit, unsettledBefore, pauseObjectiveTimers, newAttempt, breakRite,
 * riteCheck, onHoldCancelled, suppression, timers, retelegraph, requireOwnHold, startHold) are copied from
 * shoggoth-haunt.js @ d90dcf4 and adapted (engines do not import each other).
 *
 * Fiction: keep three star-lamps burning against a countdown; each time all three burn at once a false name falls away.
 * Flow: LOBBY -> PREP -> R1 (3 husks) -> R2 (lamps, 2+2 husks) -> R3 (lamps, alignments, the true name) -> COMPLETE | FAILED.
 * Seats 1-8. Solo is "solo: hard". A duo needs speaker + partner; from 3 seats the circle may be one short of "everyone else".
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

const SCENARIO_ID = 'H2-03.star-spawn-clock';
const DEFINITION_ID = 'campaign.tribute-is-due.draft';
const BANISHED_OUTCOME = 'STAR_SPAWN_BANISHED';
const STARS_OUTCOME = 'STARS_CAME_RIGHT';
const RECOVERED_X3_OUTCOME = 'STAR_SPAWN_RECOVERED_X3';
const PARTY_WIPED_OUTCOME = 'PARTY_WIPED';
const INSUFFICIENT_ROSTER_OUTCOME = 'INSUFFICIENT_ROSTER';
const ROUND_TIME_UP_OUTCOME = 'ROUND_TIME_UP';

const CIRCLE_NODE = 'hall';
const MIRROR_NODE = 'spine';
const BOSS_NODE = 'spine';
const STAR_NODES = Object.freeze(['corner-a', 'tribute-door', 'mouth']); // also the public tie order
const SPAWN_CYCLE = ['corner-a', 'corner-b', 'spine'];
const BOSS_ID = 'star-spawn';
const ITEM_CAPACITY = 1; // no portable item exists: every pickup/drop answers ITEM_UNAVAILABLE

const LAMP_KIND = 'star-lamp';
const CIRCLE_KIND = 'star-circle';
const MIRROR_KIND = 'star-mirror';

const MIN_PLAYERS = 1;
const COUNTDOWN_MS = 270000; // DESIGN DRAFT (was 210000 before review r1)
const SOLO_EXTRA_MS = 120000; // SOURCE DRAFT L02:298
const BURN_MS = 60000; // DESIGN DRAFT
const SOLO_BURN_MS = 90000; // DESIGN DRAFT
const LAMP_MS = 4000; // DESIGN DRAFT
const SKY_FIRST_MS = 8000; // DESIGN DRAFT
const SKY_DARK_MS = 25000; // DESIGN DRAFT (was 35000)
const SOLO_SKY_DARK_MS = 20000; // DESIGN DRAFT: a lone walker also pays the travel time
const HOLDOUT_MS = 20000; // DESIGN DRAFT
const COUNTDOWN_CLAMP_MS = Object.freeze([150000, 600000]); // DESIGN DRAFT: house knob range
const BURN_CLAMP_MS = Object.freeze([30000, 180000]); // DESIGN DRAFT: house knob range
const CARD_COUNT = 5;
const ALIGN_TARGET = 3;
const MIRROR_MS = 5000; // SOURCE
const MIRROR_CAP_MS = 13000; // DESIGN DRAFT: per mirror hold
const GRACE_MS = 5000; // DESIGN DRAFT
const CIRCLE_CAP_MS = 20000; // DESIGN DRAFT
const HOLD_COOLDOWN_MS = 3000; // RULING shape
const HOLD_COOLDOWN_REASONS = Object.freeze(['cancel', 'released', 'bearer-moved', 'lease-expired', 'hands-out-of-view', 'tracking-lost', 'hold-cap', 'disconnected']);
const GRACE_REASONS = Object.freeze(['hands-out-of-view', 'tracking-lost', 'lease-expired', 'disconnected']);
const BREAK_REASONS = Object.freeze(['cancel', 'released', 'bearer-moved', 'player-downed', 'hold-cap']);
const CIRCLE_BREAK_SAMPLES = 2;
const POSE_GAP_MS = 500;
const RECOVERY_LOSS = 3; // RULING
const SPEAKER_BREAK_LIMIT = 2; // DESIGN DRAFT: a 3+ party's seat that broke the circle this often stops speaking
const REVIVE_COOLDOWN_MS = 3000; // RULING shape: after cancelRevive
const ROUND_LIMIT_MS = 300000; // R1/R2 only

const TIER_CAP = 2; // DESIGN DRAFT
const DREAM_EVERY_MS = Object.freeze([15000, 12000, 10000]); // by tier; DESIGN DRAFT (was 12/10/8 s)
const SNUFF_MS = Object.freeze([7000, 6000, 5000]); // by tier; DESIGN DRAFT
const DREAM_SOLO_FACTOR = 2.4; // DESIGN DRAFT: a lone hero takes every mark with nobody to revive: 36 / 28.8 / 24 s
const DREAM_FIRST_MS = 10000;
const DREAM_TELL_MS = 1500;
const DREAM_DAMAGE = 20; // LOCKED
const DREAM_MAX_MARKS = 2;
const BEAT_MS = 30000; // husk refill, no catch-up
const ATTACK_STAGGER_MS = 1500; // RULING stagger

const BOSS_HP_PARTY = 200; // LOCKED
const BOSS_HP_SOLO = 100; // LOCKED

const CARD_NAMES = Object.freeze(['Vekzol', 'Ruxmiv', 'Pelkav', 'Tovnix', 'Zolrux']); // nonsense syllables (respect rule)
const CARD_IDS = Object.freeze(CARD_NAMES.map((_, i) => `card-${i + 1}`));
const STOP_REASONS = ['all-stop', 'host-disconnected', 'host-expired'];

const STRIKE_DAMAGE = 20; // LOCKED base hit
const PUNCH_DAMAGE = 10; // LOCKED (LOCKS section R)
const STRIKE_COOLDOWN_MS = 1000;
const STRIKE_RANGE_HOPS = 1;
const SUPPRESS_DAMAGE = 50; // LOCKED threshold: 50 damage ...
const SUPPRESS_WINDOW_MS = 5000; // ... in 5 s ...
const SUPPRESSED_DURATION_MS = 12000; // ... DESIGN DRAFT R3 suppression 12 s (includes the 2 s stun)

const HUSK_HEALTH = 20; // LOCKED swarm
const HUSK_DAMAGE = 10; // LOCKED swarm
const HUSK_MOVE_EVERY_MS = 4000;
const HUSK_ATTACK_EVERY_MS = 6000;
const HUSK_TELL_MS = 1000;
const SIDESTEP_WINDOW_MS = 500;
const R1_HUSK_COUNT = 3;
const R2_WAVES = 2;
const HUSKS_PER_WAVE = 2;

const PLAYER_HP = 100;
const PLAYER_SANITY = 100;
const REVIVE_MS = 3000;
const REVIVE_HP = 50;
const REVIVE_SANITY = 0;
const TRACKING_IMMUNITY_DELAY_MS = 2500;

const cmpStr = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

// Other seats that must hold the circle: everyone else, but from 3 seats up one may be missing.
const circleNeed = (seats) => (seats <= 1 ? 0 : seats === 2 ? 1 : seats - 2);
const knob = (v, dflt, [lo, hi]) => Math.min(hi, Math.max(lo, floorMs(v, dflt)));

function quotasFor(n, opts = {}) {
  const solo = n <= 1;
  return {
    seats: n, solo, mode: solo ? 'solo: hard' : 'party',
    countdownMs: knob(opts.countdownMs, COUNTDOWN_MS + (solo ? SOLO_EXTRA_MS : 0), COUNTDOWN_CLAMP_MS),
    burnMs: knob(opts.burnMs, solo ? SOLO_BURN_MS : BURN_MS, BURN_CLAMP_MS),
    bossHp: solo ? BOSS_HP_SOLO : BOSS_HP_PARTY, minRetained: solo ? 1 : 2,
  };
}

function createStarSpawnHaunt(options = {}) {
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
      holdPriority: (ch) => (ch.kind === MIRROR_KIND ? 2 : ch.kind === CIRCLE_KIND ? 1 : 0),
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
    nodeId: 'hall', hp: PLAYER_HP, sanity: PLAYER_SANITY, strikeAt: null, lastPoseAt: null, movingSample: false,
    holdCdUntil: null, reviveCdUntil: null, markedAt: 0,
  });
  const freshRound = () => ({ wave: 0 });
  const freshRite = () => ({
    step: 'idle', attempt: 1, caller: null, cardId: null, creditMs: 0, graceUntil: null, graceUsed: false,
    align: 0, holdOutMs: 0, tier: 0, struck: [], barred: null, breaksBy: {}, graceBy: [],
  });
  const freshLamps = () => STAR_NODES.map((nodeId) => ({ nodeId, burnLeftMs: 0, litOnce: false }));

  function build(opts) {
    const layout = contract.layouts.find((l) => l.roomId === opts.roomId);
    if (!layout) throw new TypeError(`unknown room ${opts.roomId}`);
    const seed = (Number.isInteger(opts.seed) ? opts.seed : 0) >>> 0;
    const matchNonce = opts.matchNonce !== undefined ? normalizeNonce(opts.matchNonce) : 0;
    const startAt = Number.isFinite(opts.startAt) ? Math.floor(opts.startAt) : 0;
    const trackingImmunityDelayMs = floorMs(opts.trackingImmunityDelayMs, TRACKING_IMMUNITY_DELAY_MS);
    const pauseOnHostDisconnect = opts.pauseOnHostDisconnect !== false;
    const savedOpts = { roomId: opts.roomId, seed, matchNonce, startAt, pauseOnHostDisconnect, trackingImmunityDelayMs };
    // House calibration knobs (walking speed); absent = the spec's table.
    if (opts.countdownMs !== undefined) savedOpts.countdownMs = opts.countdownMs;
    if (opts.burnMs !== undefined) savedOpts.burnMs = opts.burnMs;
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
      items: new Map(),
      camp: null,
      preStopCamp: null,
      N: 0,
      quotas: null,
      rite: freshRite(),
      secret: null, // { trueId, order: false card ids in strike order }: Director, private log and checkpoint only
      lamps: freshLamps(),
      burnt: [], // lamps that ran out in the interval just banked (drained in the same play step)
      darkLeftMs: 0,
      starsLeftMs: null,
      husks: [],
      huskSerial: 0,
      spawnCursor: 0,
      attacks: [],
      atkN: 0,
      dreamN: 0,
      rd: freshRound(),
      boss: {
        ...damageWindow.create(), hp: BOSS_HP_PARTY, maxHp: BOSS_HP_PARTY, damageTaken: 0, recoveries: 0,
        banished: false, banishedBy: null, banishedAt: null, outcome: null, completedAt: null,
      },
      revives: [],
      roundDeadlineAt: null,
      nextBeatAt: null,
      nextDreamAt: null,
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
  const isSuppressed = (at = S.vt) => damageWindow.suppressed(S.boss, at);
  const isBossDone = () => S.boss.banished;
  const r3 = () => activeLogicalPhase() === 'R3';
  const lampsPhase = () => activeLogicalPhase() === 'R2' || r3();
  const isSolo = () => Boolean(S.quotas && S.quotas.solo);
  const lobbyQuotas = () => S.quotas || quotasFor(Math.max(1, S.players.size), S.opts);
  const riteId = () => `rite-a${S.rite.attempt}`;
  const holdsOrdered = () => kit.holdEntriesByPriority().map(([, ch]) => ch);
  const liveAt = (ch, at) => ch.stopGeneration === S.stopGeneration && ch.leaseExpiresAt > at;
  const holdOfKind = (pid, kind, at = S.vt) => {
    const ch = S.holds.get(pid);
    return ch && ch.kind === kind && liveAt(ch, at) ? ch : null;
  };
  const circleHoldOf = (pid, at) => holdOfKind(pid, CIRCLE_KIND, at);
  const mirrorHoldOf = (pid, at) => holdOfKind(pid, MIRROR_KIND, at);
  const isLit = (pid) => Boolean(mirrorHoldOf(pid)); // the final-hold speaker is never a target
  const huskCap = () => Math.min(S.N, S.players.size) * (1 + S.rite.tier);
  const lampAt = (nodeId) => S.lamps.find((l) => l.nodeId === nodeId) || null;
  const litCount = () => S.lamps.filter((l) => l.burnLeftMs > 0).length;
  const skyState = () => (!lampsPhase() ? 'none' : S.darkLeftMs > 0 ? 'dark' : 'open');
  const isStruck = (id) => S.rite.struck.some((x) => x.cardId === id);
  const holdOutActive = () => r3() && S.rite.step === 'idle' && S.rite.align >= ALIGN_TARGET && litCount() === STAR_NODES.length &&
    CARD_COUNT - S.rite.struck.length >= 2;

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

  // ------------------------------------------------------------ the sky and the lamps
  // The moment the sky darkens, live lamp holds are cancelled by the game (no cooldown).
  function darken() {
    S.darkLeftMs = isSolo() ? SOLO_SKY_DARK_MS : SKY_DARK_MS;
    S.rite.holdOutMs = 0;
    for (const ch of holdsOrdered()) if (ch.kind === LAMP_KIND) cancelHold(ch.playerId, 'sky-dark');
  }
  function allLampsOut() {
    for (const l of S.lamps) l.burnLeftMs = 0;
    for (const e of S.husks) e.snuffMs = 0;
  }

  function strikeCard(by, cardId) {
    const id = cardId || S.secret.order.find((c) => !isStruck(c));
    if (!id) return; // nothing false left in the order: strikes nothing
    S.rite.struck.push({ cardId: id, by });
    log('card-struck', { cardId: id, by });
  }

  // Called by the finishLamp that takes the burning count from 2 to 3.
  function alignment() {
    const r = S.rite;
    r.holdOutMs = 0;
    if (r.align >= ALIGN_TARGET) { log('stars-aligned', { count: r.align }); return; } // a relight: strikes nothing
    r.align += 1;
    log('stars-aligned', { count: r.align });
    strikeCard('sky');
    if (r.align < ALIGN_TARGET) { allLampsOut(); darken(); }
  }

  function lampOut(lamp, cause) {
    lamp.burnLeftMs = 0;
    for (const e of S.husks) if (e.nodeId === lamp.nodeId) e.snuffMs = 0;
    log('lamp-out', { nodeId: lamp.nodeId, cause });
    if (!r3()) return;
    if (S.rite.step === 'mirror') breakRite('lamp-snuffed');
    else if (S.rite.align >= ALIGN_TARGET) { allLampsOut(); darken(); }
  }

  // Lamps that burned out in the banked interval, then lamps a husk has stood on long enough.
  function resolveLampOuts() {
    for (const nodeId of S.burnt.splice(0)) lampOut(lampAt(nodeId), 'burnt-out');
    if (!lampsPhase() || isBossDone()) return;
    for (const l of S.lamps) {
      if (l.burnLeftMs <= 0) continue;
      if (S.husks.some((e) => e.nodeId === l.nodeId && e.snuffMs >= SNUFF_MS[S.rite.tier])) lampOut(l, 'snuffed');
    }
  }

  // ------------------------------------------------------------ the circle (final hold)
  // circleNeed() seats other than the speaker must hold the circle, live and able. Solo needs none.
  function circleComplete(at = S.vt, caller = S.rite.caller) {
    if (isSolo()) return true;
    const need = circleNeed(S.players.size);
    return need > 0 && playersSorted().filter((p) => p.id !== caller && isAble(p) && circleHoldOf(p.id, at)).length >= need;
  }

  // 3+ seats: whoever failed the last attempt may not speak in the next, and a seat that broke the circle twice stays out,
  // both only while another standing, connected seat may speak instead. Public facts only.
  function sitsOut(pid) {
    const r = S.rite;
    const marked = (id) => id === r.barred || (r.breaksBy[id] || 0) >= SPEAKER_BREAK_LIMIT;
    return S.players.size >= 3 && marked(pid) && playersSorted().some((p) => p.id !== pid && p.connected && !p.downed && !marked(p.id));
  }

  // ------------------------------------------------------------ the rite (name, mirror)
  function newAttempt() {
    const r = S.rite;
    r.attempt += 1;
    r.step = 'idle'; // first: guards re-entry through onHoldCancelled
    r.caller = null;
    r.cardId = null;
    r.creditMs = 0;
    r.graceUntil = null;
    r.graceUsed = false;
    r.graceBy = [];
    for (const ch of S.holds.values()) if (ch.kind === CIRCLE_KIND) ch.capFrom = S.vt; // the circle cap starts again
  }

  // No penalty: suppression, ALL-STOP, host loss, the speaker's seat expiring, or a break while the roster is unsettled.
  // A grace already running owes a penalty from before the interruption, so a stun, stop or host loss does not end that
  // attempt: the grace starts again in full after it (never skipped, never doubled).
  function endRite(reason) {
    const r = S.rite;
    if (r.step !== 'mirror') return false;
    if (r.graceUntil !== null && (reason === 'suppressed' || STOP_REASONS.includes(reason))) {
      const resumeAt = isSuppressed() ? S.boss.suppressedUntil : S.vt;
      r.graceUntil = resumeAt + GRACE_MS;
      for (const ch of S.holds.values()) if (ch.kind === MIRROR_KIND) ch.capFrom = resumeAt;
      return false;
    }
    const caller = r.caller;
    newAttempt();
    cancelHold(caller, 'rite-ended');
    log('RITE_ENDED', { attempt: r.attempt, reason });
    return true;
  }

  // Husk spawns outside the refill count the heroes still standing or holding a reservation, not the starting size.
  const livingCount = () => playersSorted().filter((p) => !p.downed).length;

  function gainTier() {
    if (S.rite.tier >= TIER_CAP) return;
    S.rite.tier += 1;
    for (let i = 0; i < livingCount(); i += 1) spawnHusk();
  }

  // A broken circle: tier +1, lamps out, sky dark, alignment count back to 2 and only the first two sky strikes stay.
  // `culprit` is the seat whose own act or lapse broke it (RULING r2): null when nobody could help it.
  function breakRite(reason, culprit = null) {
    const r = S.rite;
    if (r.step !== 'mirror') return false;
    if (!kit.rosterStatus().settled) return endRite(reason); // RULING: no tier or break while unsettled
    const caller = r.caller;
    newAttempt();
    r.barred = culprit;
    if (culprit) r.breaksBy[culprit] = (r.breaksBy[culprit] || 0) + 1;
    cancelHold(caller, 'rite-broken');
    r.align = Math.min(r.align, ALIGN_TARGET - 1);
    let sky = 0;
    r.struck = r.struck.filter((x) => x.by !== 'sky' || ++sky <= ALIGN_TARGET - 1);
    allLampsOut();
    darken();
    gainTier();
    log('CIRCLE_BROKEN', { attempt: r.attempt, tier: r.tier, reason });
    return true;
  }

  // An unrecovered grace: with the circle short, the holder who dropped out of it; otherwise the speaker if not back.
  function graceCulprit() {
    const r = S.rite;
    if (!circleComplete()) return r.graceBy.find((id) => id !== r.caller && !circleHoldOf(id) && player(id) && !player(id).downed) || null;
    return mirrorHoldOf(r.caller) ? null : r.caller;
  }

  function riteCheck() {
    const r = S.rite;
    if (!r3() || isBossDone() || r.step !== 'mirror') return;
    if (!S.players.has(r.caller)) endRite('speaker-gone');
    else if (r.graceUntil !== null && mirrorHoldOf(r.caller) && circleComplete()) {
      r.graceUntil = null;
      log('grace-recovered', { attempt: r.attempt });
    }
  }

  // Credit and every pausable objective timer for the interval just elapsed, judged on the state that held across it. The kit
  // splits the step at every lease deadline, so the last millisecond before a drop still earns credit.
  // A seat past the reconnect grace but not yet expired pauses EVERY one of them (judged at the START of the interval).
  const unsettledBefore = (dt) => playersSorted().some((p) => !p.connected && (p.goneMs || 0) - dt >= DISCONNECT_GRACE_MS);

  function bankCredit(dt) {
    const r = S.rite;
    const ph = phase();
    if (dt <= 0 || (ph !== 'R2' && ph !== 'R3') || isBossDone() || unsettledBefore(dt)) return;
    const from = S.vt - dt;
    if (ph === 'R3') {
      S.starsLeftMs = Math.max(0, S.starsLeftMs - dt); // a stun never pauses the countdown
      S.darkLeftMs = Math.max(0, S.darkLeftMs - dt); // nor the dark sky
    }
    // No snuff, lamp, hold-out or finale credit while stunned; lamp burn pauses too.
    if (isSuppressed(from)) return;
    for (const e of S.husks) {
      const lamp = lampAt(e.nodeId);
      if (lamp && lamp.burnLeftMs > 0) e.snuffMs += dt;
    }
    for (const ch of S.holds.values()) if (ch.kind === LAMP_KIND && liveAt(ch, from)) ch.creditMs += dt;
    if (r.step === 'mirror') { // burn and hold-out timers paused, grace included
      if (mirrorHoldOf(r.caller, from) && circleComplete(from)) r.creditMs = Math.min(MIRROR_MS, r.creditMs + dt);
      return;
    }
    if (holdOutActive()) r.holdOutMs = Math.min(HOLDOUT_MS, r.holdOutMs + dt);
    for (const l of S.lamps) {
      if (l.burnLeftMs <= 0) continue;
      l.burnLeftMs = Math.max(0, l.burnLeftMs - dt);
      if (l.burnLeftMs === 0) S.burnt.push(l.nodeId);
    }
  }

  // A hold its own holder ended starts the re-begin cooldown (vt-based: chunked == coarse, survives a restore). In the final
  // hold the first involuntary drop gets one grace; anything else the holder did breaks it at once.
  function onHoldCancelled(ch, pid, reason) {
    const p = player(pid);
    if (p && HOLD_COOLDOWN_REASONS.includes(reason)) p.holdCdUntil = S.vt + HOLD_COOLDOWN_MS;
    const r = S.rite;
    if (r.step !== 'mirror' || (ch.kind !== MIRROR_KIND && ch.kind !== CIRCLE_KIND)) return;
    if (ch.kind === CIRCLE_KIND && circleComplete()) return; // a spare seat: the quota still stands
    // Phones that drop in the same instant (one Wi-Fi hiccup) share the one grace.
    if (GRACE_REASONS.includes(reason) && r.graceUntil === S.vt + GRACE_MS) { r.graceBy.push(pid); return; }
    if (GRACE_REASONS.includes(reason) && !r.graceUsed) {
      r.graceUsed = true;
      r.graceBy = [pid];
      r.graceUntil = S.vt + GRACE_MS;
      log('grace-started', { attempt: r.attempt, graceMs: GRACE_MS });
    } else if (GRACE_REASONS.includes(reason) || BREAK_REASONS.includes(reason)) {
      // Going down is not a circle holder's choice. The speaker is safe while holding, so their down follows their own drop.
      breakRite(reason, reason === 'player-downed' && pid !== r.caller ? null : pid);
    }
  }
  const holdCooldownMs = (p) => (p && p.holdCdUntil !== null && p.holdCdUntil !== undefined ? Math.max(0, p.holdCdUntil - S.vt) : 0);

  // ------------------------------------------------------------ husks and Dream Weight
  function spawnHusk() {
    const nodes = SPAWN_CYCLE.filter((id) => S.graph.get(id) && !S.graph.get(id).forbidden);
    const nodeId = nodes[S.spawnCursor % nodes.length];
    S.spawnCursor += 1;
    S.huskSerial += 1; // public spawn serial, independent of every private draw
    const e = {
      id: `husk-${S.huskSerial}`, serial: S.huskSerial, nodeId, health: HUSK_HEALTH, spawnedAt: S.vt, snuffMs: 0,
      nextMoveAt: S.vt + HUSK_MOVE_EVERY_MS,
      nextAtkAt: S.vt + HUSK_ATTACK_EVERY_MS + (S.huskSerial % 3) * ATTACK_STAGGER_MS, // staggered beats
    };
    S.husks.push(e);
    log('husk-spawned', { enemyId: e.id, nodeId });
    return e;
  }
  const huskById = (id) => S.husks.find((e) => e.id === id) || null;

  function dropAttack(a, reason) {
    const idx = S.attacks.indexOf(a);
    if (idx !== -1) S.attacks.splice(idx, 1);
    log('attack-cancelled', { id: a.id, creatureId: a.creatureId, targetId: a.targetId, reason });
  }
  function dropAttacksAimedAt(pid, reason) {
    for (const a of S.attacks.slice()) if (a.targetId === pid) dropAttack(a, reason);
  }

  function nearestTargets(fromNode, maxHops, includeLit) {
    const d = distMap(fromNode);
    return playersSorted().filter(isDamageable).filter((p) => includeLit || !isLit(p.id))
      .map((p) => ({ p, dist: d.has(p.nodeId) ? d.get(p.nodeId) : Infinity }))
      .filter((x) => x.dist <= maxHops)
      .sort((a, b) => (a.dist - b.dist) || cmpStr(a.p.nodeId, b.p.nodeId) || cmpStr(a.p.id, b.p.id));
  }

  // The Chorus: a husk walks to the nearest burning lamp (ties by public order), else the nearest able hero.
  function moveHusk(e) {
    const d = distMap(e.nodeId);
    const lamp = S.lamps.filter((l) => l.burnLeftMs > 0).sort((a, b) => d.get(a.nodeId) - d.get(b.nodeId))[0];
    let goal = lamp ? lamp.nodeId : null;
    if (!goal) { const near = nearestTargets(e.nodeId, Infinity, true); goal = near.length ? near[0].p.nodeId : null; }
    if (!goal || goal === e.nodeId) return;
    const toGoal = distMap(goal);
    const here = toGoal.get(e.nodeId);
    const next = S.graph.get(e.nodeId).connections.filter((n) => S.graph.get(n) && !S.graph.get(n).forbidden)
      .filter((n) => toGoal.get(n) === here - 1).sort(cmpStr)[0];
    if (!next) return;
    e.nodeId = next;
    e.snuffMs = 0;
    log('enemy-moved', { enemyId: e.id, nodeId: e.nodeId });
  }

  function startHuskAttack(e) {
    const near = nearestTargets(e.nodeId, 1, false);
    if (!near.length) return; // skipped: nobody valid in reach
    const t = near[0].p;
    const atk = { id: `atk-${++S.atkN}`, creatureId: e.id, targetId: t.id, lockedNode: t.nodeId, startedAt: S.vt, hitAt: S.vt + HUSK_TELL_MS, gen: S.stopGeneration };
    S.attacks.push(atk);
    log('attack-started', { id: atk.id, creatureId: e.id, targetId: t.id, hitInMs: HUSK_TELL_MS });
  }

  // Dream Weight locks onto heroes, not places. Marks rotate: the longest-unmarked heroes first. The mark count uses only
  // public roster facts (connected, standing), so it never leaks a seat's private tracking.
  function startDream() {
    const standing = playersSorted().filter((p) => p.connected && !p.downed).length;
    const marks = Math.min(DREAM_MAX_MARKS, Math.ceil(standing / 3));
    const pool = playersSorted().filter((p) => isDamageable(p) && !isLit(p.id)).sort((a, b) => (a.markedAt - b.markedAt) || cmpStr(a.id, b.id));
    if (!pool.length) return;
    S.dreamN += 1;
    for (const t of pool.slice(0, marks)) {
      const atk = { id: `atk-${++S.atkN}`, creatureId: BOSS_ID, targetId: t.id, lockedNode: t.nodeId, startedAt: S.vt, hitAt: S.vt + DREAM_TELL_MS, gen: S.stopGeneration, prevMark: t.markedAt };
      t.markedAt = S.dreamN;
      S.attacks.push(atk);
      log('attack-started', { id: atk.id, creatureId: BOSS_ID, targetId: t.id, hitInMs: DREAM_TELL_MS });
    }
  }

  function resolveDueAttacks() {
    for (const a of S.attacks.slice().sort((x, y) => (x.hitAt - y.hitAt) || cmpStr(x.id, y.id))) {
      if (!S.attacks.includes(a)) continue;
      const boss = a.creatureId === BOSS_ID;
      const e = boss ? null : huskById(a.creatureId);
      const t = player(a.targetId);
      if (a.gen !== S.stopGeneration) dropAttack(a, 'stop-generation');
      else if (!boss && !e) dropAttack(a, 'enemy-dead');
      else if (!t || t.downed || t.trackingImmune) dropAttack(a, 'target-incapacitated');
      else if (isLit(t.id)) dropAttack(a, 'target-lit'); // only the committed final channel is out of reach
      else if (S.vt >= a.hitAt) {
        S.attacks.splice(S.attacks.indexOf(a), 1);
        // Dream Weight follows its hero; a husk swipe is locked to the node.
        const reach = boss || (t.nodeId === a.lockedNode && hops(e.nodeId, t.nodeId) <= 1);
        const hurt = reach && damage(t.id, boss ? DREAM_DAMAGE : HUSK_DAMAGE, boss ? 'dream-weight' : 'husk-attack');
        log('attack-resolved', { id: a.id, creatureId: a.creatureId, targetId: t.id, outcome: hurt ? 'hit' : 'missed' });
      }
      if (!PLAY.includes(phase())) return;
    }
  }

  function scheduleHusks() {
    if (isSuppressed()) return; // frozen
    for (const e of S.husks.slice().sort((a, b) => a.serial - b.serial)) {
      if (S.vt >= e.nextAtkAt) {
        e.nextAtkAt = S.vt + HUSK_ATTACK_EVERY_MS;
        if (!S.attacks.some((a) => a.creatureId === e.id)) startHuskAttack(e);
      }
      if (S.vt >= e.nextMoveAt) {
        e.nextMoveAt = S.vt + HUSK_MOVE_EVERY_MS;
        if (!S.attacks.some((a) => a.creatureId === e.id)) moveHusk(e);
      }
    }
  }

  function scheduleDream() {
    if (S.nextDreamAt === null || S.vt < S.nextDreamAt || phase() !== 'R3' || isBossDone()) return;
    if (isSuppressed()) { S.nextDreamAt = S.boss.suppressedUntil; return; } // delayed, never skipped
    while (S.nextDreamAt <= S.vt) S.nextDreamAt += DREAM_EVERY_MS[S.rite.tier] * (isSolo() ? DREAM_SOLO_FACTOR : 1); // never caught up
    startDream();
  }

  // ------------------------------------------------------------ damage / down / revive
  function damage(pid, amount, source) {
    const p = player(pid);
    if (!p || p.downed || !isPlay() || !Number.isInteger(amount) || amount <= 0) return false;
    p.hp = Math.max(0, p.hp - soak(p, amount));
    log('hit', { playerId: pid, source });
    // Being hit deals damage; it does not end a hold (RULING). A revive channel is still interrupted.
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

  // ------------------------------------------------------------ boss ledger, suppression, husk refill
  function suppressElder(by) {
    endRite('suppressed'); // a live final hold ends with no penalty
    for (const a of S.attacks.slice()) {
      if (a.creatureId === BOSS_ID) { // dropped, and restarts in full at recovery on the same heroes
        const t = player(a.targetId);
        if (t) t.markedAt = a.prevMark;
        S.nextDreamAt = S.boss.suppressedUntil;
      }
      dropAttack(a, 'suppressed');
    }
    for (const e of S.husks) { // frozen: their beats resume after the stun
      e.nextMoveAt += SUPPRESSED_DURATION_MS;
      e.nextAtkAt += SUPPRESSED_DURATION_MS;
    }
    log('star-spawn-suppressed', { by, durationMs: SUPPRESSED_DURATION_MS });
  }

  function expireSuppression() {
    if (damageWindow.recover(S.boss, S.vt, S.boss)) {
      S.boss.recoveries += 1;
      log('star-spawn-recovered', { recoveries: S.boss.recoveries });
    }
  }

  function beat() {
    if (phase() !== 'R3' || S.nextBeatAt === null || S.vt < S.nextBeatAt || isBossDone()) return;
    if (isSuppressed()) { S.nextBeatAt = S.boss.suppressedUntil; return; } // delayed, never skipped
    while (S.nextBeatAt <= S.vt) S.nextBeatAt += BEAT_MS; // no catch-up
    while (S.husks.length < huskCap()) spawnHusk();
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
    if (STOP_REASONS.includes(reason)) clearRiteProgress(reason);
    else {
      if (S.attacks.length) log('attacks-cancelled', { reason: reason || 'channels-cancelled', count: S.attacks.length });
      S.attacks = [];
    }
    if (reason) log('channels-cancelled', { reason });
  }

  // Safety stop / host loss: no penalty. Earned hold-out time stays; the final hold ends (unless a grace is owed) and snuff
  // progress restarts.
  function clearRiteProgress(reason) {
    endRite(reason);
    for (const e of S.husks) e.snuffMs = 0;
  }

  function validateChannels() {
    const ph = phase();
    for (const ch of holdsOrdered()) {
      const p = player(ch.playerId);
      let good = Boolean(p && isAble(p) && PLAY.includes(ph) && !isBossDone() && p.nodeId === ch.nodeId && liveAt(ch, S.vt));
      if (good && ch.kind === LAMP_KIND) good = (ph === 'R2' || ph === 'R3') && skyState() === 'open';
      else if (good && ch.kind === CIRCLE_KIND) good = ph === 'R3';
      else if (good && ch.kind === MIRROR_KIND) good = ph === 'R3' && S.rite.step === 'mirror' && S.rite.caller === ch.playerId;
      if (!good) { cancelHold(ch.playerId, 'invalidated'); continue; }
      if (!kit.rosterStatus().settled) continue; // caps stand still while a seat is unsettled
      if (ch.kind === CIRCLE_KIND && S.rite.step !== 'mirror' && S.vt - ch.capFrom >= CIRCLE_CAP_MS) cancelHold(ch.playerId, 'hold-cap');
      else if (ch.kind === MIRROR_KIND && S.vt - ch.capFrom >= MIRROR_CAP_MS) cancelHold(ch.playerId, 'hold-cap');
    }
    riteCheck();
    S.revives = S.revives.filter((r) => {
      const good = reviveValid(r);
      if (!good) log('revive-cancelled', { reviverId: r.reviverId, targetId: r.targetId, reason: 'invalidated' });
      return good;
    });
  }

  // An explicit channel id is required, including for the circle release.
  function requireOwnHold(pid, kind, cmd) {
    if (typeof cmd.channelId !== 'string' || !cmd.channelId) return { err: fail('INVALID_COMMAND', 'channelId required') };
    return kit.requireHold(pid, kind, cmd);
  }

  // ------------------------------------------------------------ judgement / terminal
  function failRun(reason) {
    const ph = phase();
    if (!PLAY.includes(ph)) return;
    const outcome = reason === 'recovered-x3' ? RECOVERED_X3_OUTCOME
      : reason === 'stars-came-right' ? STARS_OUTCOME
        : reason === 'insufficient-roster' ? INSUFFICIENT_ROSTER_OUTCOME
          : reason === 'round-time-up' ? ROUND_TIME_UP_OUTCOME : PARTY_WIPED_OUTCOME;
    S.boss.outcome = outcome;
    S.boss.completedAt = S.vt;
    S.camp = CAMP.failCampaign(S.camp, S.rep.fail[ph], { failed: true, reason }, S.real);
    S.roundDeadlineAt = null;
    cancelChannels('failed');
    log('failed', { outcome, reason });
  }

  function judgeRun(ph, roster) {
    if (!roster.living) { failRun('party-wiped'); return; }
    if (S.quotas && roster.size < S.quotas.minRetained) { failRun('insufficient-roster'); return; }
    judgeRecoveries();
  }

  // A seat past grace but not yet expired: only an independent scenario loss may resolve here.
  function judgeUnsettled(ph, roster) {
    if (roster.living === 0 || (S.quotas && roster.size - roster.unsettled.length < S.quotas.minRetained)) return;
    judgeRecoveries();
  }

  function judgeRecoveries() {
    if (S.boss.recoveries >= RECOVERY_LOSS) failRun('recovered-x3');
  }

  // ------------------------------------------------------------ rounds
  // Drawn at R3 entry from seed + matchNonce only, never from player timing.
  function drawSecret() {
    const rng = createMulberry32(S.opts.seed, (S.opts.matchNonce + 7919) | 0);
    const ids = CARD_IDS.slice();
    for (let i = ids.length - 1; i > 0; i -= 1) { const j = rng.int(i + 1); [ids[i], ids[j]] = [ids[j], ids[i]]; }
    S.secret = { trueId: ids[0], order: ids.slice(1) };
    plog('cards-drawn', clone(S.secret));
  }

  function beginRound(round) {
    S.roundDeadlineAt = round === 3 ? null : S.vt + ROUND_LIMIT_MS;
    S.rd = freshRound();
    S.husks = [];
    S.attacks = [];
    S.rite = freshRite();
    S.lamps = freshLamps();
    S.burnt = [];
    S.darkLeftMs = 0;
    S.starsLeftMs = null;
    damageWindow.clear(S.boss);
    S.spawnCursor = 0;
    S.nextBeatAt = null;
    S.nextDreamAt = null;
    for (const p of playersSorted()) { p.strikeAt = null; p.lastPoseAt = null; p.movingSample = false; p.holdCdUntil = null; p.reviveCdUntil = null; p.markedAt = 0; }
    if (round === 1) {
      for (let i = 0; i < R1_HUSK_COUNT; i += 1) spawnHusk();
    } else if (round === 2) {
      S.rd.wave = 1;
      for (let i = 0; i < HUSKS_PER_WAVE; i += 1) spawnHusk();
    } else {
      drawSecret();
      S.darkLeftMs = SKY_FIRST_MS;
      S.starsLeftMs = S.quotas.countdownMs;
      for (let i = 0; i < livingCount(); i += 1) spawnHusk();
      S.nextDreamAt = S.vt + DREAM_FIRST_MS;
      S.nextBeatAt = S.vt + BEAT_MS;
      log('stars-countdown', { countdownMs: S.starsLeftMs, mode: S.quotas.mode, starNodes: STAR_NODES.slice(), mirrorNode: MIRROR_NODE, circleNode: CIRCLE_NODE });
    }
  }

  function reportClear(round) {
    S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep[`R${round}`], { complete: true }, S.real);
    S.breatherElapsed = 0;
    cancelChannels('round-cleared');
    S.husks = [];
    S.lamps = freshLamps(); // all out, R2 flags discarded
    damageWindow.clear(S.boss);
    S.rite = freshRite();
    S.roundDeadlineAt = null;
    for (const p of playersSorted()) {
      p.hp = PLAYER_HP;
      p.sanity = PLAYER_SANITY;
      p.downed = false;
      // Keep the phone's physical node across the breather and the next round.
      p.strikeAt = null;
      p.lastPoseAt = null;
      p.movingSample = false;
      p.holdCdUntil = null;
      p.reviveCdUntil = null;
    }
    log('round-cleared', { round });
  }

  function checkProgress() {
    const ph = phase();
    if (!kit.canScheduleActions()) return;
    if (ph === 'R1') {
      if (S.husks.length === 0) reportClear(1);
    } else if (ph === 'R2') {
      if (S.rd.wave === 1 && S.husks.length === 0) {
        S.rd.wave = 2;
        for (let i = 0; i < HUSKS_PER_WAVE; i += 1) spawnHusk();
      }
      if (S.rd.wave === 2 && S.husks.length === 0 && S.lamps.every((l) => l.litOnce)) reportClear(2);
    } else if (ph === 'R3' && S.boss.banished) {
      S.boss.outcome = BANISHED_OUTCOME;
      S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep.R3, { complete: true }, S.real);
      S.camp = CAMP.finishDebrief(S.camp, S.real);
      S.roundDeadlineAt = null;
      cancelChannels('complete');
      log('complete', { outcome: BANISHED_OUTCOME });
    }
    // The kit calls progress after the last seat change and its loss verdict.
    if (!kit.canScheduleActions()) return;
    beat();
    scheduleDream();
    scheduleHusks();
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
      // The speaker, or too few other seats left to fill the circle. A grace survives any other seat going down.
      if (p.id === S.rite.caller) breakRite('player-downed', p.id);
      else if (playersSorted().filter((x) => x.id !== S.rite.caller && x.connected && !x.downed).length < circleNeed(S.players.size)) breakRite('player-downed');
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
    if (phase() === 'R3' && S.starsLeftMs <= 0) { failRun('stars-came-right'); return; } // beats a same-time finish
    kit.expireHolds();
    expireSuppression();
    // Settle all simultaneous hits and revives before judging losses and then objective progress.
    kit.batch(() => {
      const r = S.rite;
      if (r.step === 'mirror' && r.graceUntil !== null && S.vt >= r.graceUntil) breakRite('grace-expired', graceCulprit());
      activateDueTrackingImmunities();
      resolveLampOuts();
      resolveDueAttacks();
      completeRevives();
      if (holdOutActive() && r.holdOutMs >= HOLDOUT_MS) { r.holdOutMs = 0; strikeCard('sky'); }
    });
  }

  // While a seat is unsettled the grace and the hold caps stand still (their deadlines slide by dt).
  function pauseObjectiveTimers(dt) {
    if (dt <= 0 || phase() !== 'R3' || !unsettledBefore(dt)) return;
    if (S.rite.graceUntil !== null) S.rite.graceUntil += dt;
    for (const ch of S.holds.values()) if (ch.capFrom !== undefined) ch.capFrom += dt;
  }

  function timers({ edge, future }) {
    const action = kit.canScheduleActions() ? edge : future;
    for (const p of S.players.values()) {
      if (p.trackingState !== 'tracking' && !p.trackingImmune && p.trackingLostAtVt !== null) edge(p.trackingLostAtVt + S.trackingImmunityDelayMs);
    }
    if (S.roundDeadlineAt !== null) edge(S.roundDeadlineAt);
    if (S.boss.suppressedUntil !== null) edge(S.boss.suppressedUntil);
    const r = S.rite;
    if (r.graceUntil !== null) edge(r.graceUntil);
    for (const rv of S.revives) edge(rv.completeAt);
    for (const a of S.attacks) edge(a.hitAt);
    for (const ch of S.holds.values()) {
      if (ch.kind === CIRCLE_KIND) future(ch.capFrom + CIRCLE_CAP_MS);
      else if (ch.kind === MIRROR_KIND) future(ch.capFrom + MIRROR_CAP_MS);
    }
    for (const e of S.husks) { action(e.nextMoveAt); action(e.nextAtkAt); }
    const ph = phase();
    if (ph === 'R2' || ph === 'R3') {
      for (const l of S.lamps) if (l.burnLeftMs > 0) future(S.vt + l.burnLeftMs);
      for (const e of S.husks) {
        const lamp = lampAt(e.nodeId);
        if (lamp && lamp.burnLeftMs > 0) future(S.vt + Math.max(0, SNUFF_MS[r.tier] - e.snuffMs));
      }
    }
    if (ph === 'R3' && !isBossDone()) {
      future(S.vt + S.starsLeftMs);
      if (S.darkLeftMs > 0) future(S.vt + S.darkLeftMs);
      if (holdOutActive()) future(S.vt + HOLDOUT_MS - r.holdOutMs);
      if (S.nextBeatAt !== null) action(S.nextBeatAt);
      if (S.nextDreamAt !== null) action(S.nextDreamAt);
    }
  }

  // A safety resume re-announces the same targets for the full tell. A host reconnect simply thaws the clock.
  function retelegraph() {
    kit.retelegraph(S.attacks, (a) => (a.creatureId === BOSS_ID ? DREAM_TELL_MS : HUSK_TELL_MS));
    if (S.attacks.length) log('attacks-retelegraphed', { count: S.attacks.length });
  }

  // ------------------------------------------------------------ roster / connection / seat expiry
  function afterJoin(id) {
    S.boss.maxHp = quotasFor(S.players.size).bossHp;
    S.boss.hp = S.boss.maxHp;
    return { playerId: id, nodeId: 'hall', soloNotice: S.players.size === 1 ? 'solo: hard' : null };
  }

  function onConnectionChanged({ player: p, connected, hostDrop }) {
    p.lastPoseAt = null;
    p.movingSample = false;
    if (hostDrop) { // host loss: same cleanup as a safety stop
      if (S.holds.has(p.id)) p.holdCdUntil = S.vt + HOLD_COOLDOWN_MS; // reconnecting never skips your own hold cooldown
      clearRiteProgress('host-disconnected');
      kit.cancelAllHolds('host-disconnected');
      return;
    }
    if (connected) return;
    for (const r of S.revives.filter((x) => x.targetId === p.id)) log('revive-cancelled', { reviverId: r.reviverId, targetId: p.id, reason: 'target-disconnected' });
    S.revives = S.revives.filter((r) => r.targetId !== p.id);
    // An open tell stays on the hero: reconnecting never dodges it.
  }

  // Cleanup for ONE expiring (disconnected) seat. The kit deletes the seat, promotes the host once and judges ONCE after the batch.
  function releaseSeat(p) {
    cancelHold(p.id, 'seat-expired');
    cancelRevivesBy(p.id, 'seat-expired');
    S.revives = S.revives.filter((r) => r.targetId !== p.id);
    dropAttacksAimedAt(p.id, 'seat-expired');
  }

  const expireSeat = (pid, real) => expireSeats([pid], real);

  // ------------------------------------------------------------ commands
  function holdRefusal(p) {
    const cd = holdCooldownMs(p);
    return cd > 0 ? fail('HOLD_COOLDOWN', `your hold needs ${cd} ms before it can begin again`) : null;
  }

  function startHold(pid, kind, nodeId, durationMs) {
    const { ch, err } = newHold(pid, kind, nodeId, durationMs);
    if (err) return { err };
    ch.capFrom = S.vt;
    ch.creditMs = 0;
    player(pid).movingSample = false; // only samples received after the hold starts count
    return { ch };
  }

  const unsettledFail = () => (kit.rosterStatus().settled ? null : fail('ROSTER_UNSETTLED', 'wait for disconnected seats to be reconciled'));

  function strikeElder(pid, p, dmg) {
    if (phase() !== 'R3') return fail('WRONG_PHASE', 'the star-spawn can only be struck in R3');
    if (isBossDone()) return fail('ALREADY_COMPLETED', 'it is already banished');
    if (hops(p.nodeId, BOSS_NODE) > STRIKE_RANGE_HOPS) return fail('OUT_OF_RANGE', 'too far from it');
    if (isSuppressed()) return fail('STAR_SPAWN_SUPPRESSED', 'it is suppressed; damage is rejected');
    S.boss.damageTaken += dmg; // vestigial HP: never lethal, never the win
    S.boss.hp = Math.max(1, S.boss.hp - dmg);
    p.strikeAt = S.vt;
    // In a party one seat counts for at most 40 of the 50 in a window: a stun takes two strikers.
    const mine = S.boss.hits.filter((h) => h.by === pid && S.vt - h.at < SUPPRESS_WINDOW_MS).reduce((a, h) => a + h.amount, 0);
    const counted = isSolo() ? dmg : Math.max(0, Math.min(dmg, SUPPRESS_DAMAGE - PUNCH_DAMAGE - mine));
    const { crossed: suppressedNow } = damageWindow.record(S.boss, S.vt, pid, counted, {
      threshold: SUPPRESS_DAMAGE, windowMs: SUPPRESS_WINDOW_MS, durationMs: SUPPRESSED_DURATION_MS,
    });
    if (suppressedNow) suppressElder(pid);
    log('star-spawn-struck', { playerId: pid, suppressed: isSuppressed() });
    return ok({ targetId: BOSS_ID, damage: dmg, suppressedNow, suppressed: isSuppressed() });
  }

  function strikeHusk(pid, p, tid, dmg) {
    if (!PLAY.includes(phase())) return fail('WRONG_PHASE', 'no husks to strike right now');
    const e = huskById(tid);
    if (!e) return fail('NOT_FOUND', 'that target is not here');
    if (hops(p.nodeId, e.nodeId) > STRIKE_RANGE_HOPS) return fail('OUT_OF_RANGE', 'too far from the target');
    p.strikeAt = S.vt;
    e.health = Math.max(0, e.health - dmg);
    const dead = e.health === 0;
    log('enemy-struck', { playerId: pid, targetId: e.id, dead });
    if (dead) {
      S.husks.splice(S.husks.indexOf(e), 1);
      for (const a of S.attacks.filter((x) => x.creatureId === e.id)) dropAttack(a, 'enemy-dead');
    }
    return ok({ targetId: e.id, damage: dmg, remainingHealth: e.health, dead });
  }

  // Mirror commands carry the public attempt id: a delayed or replayed answer never reaches another attempt.
  function ritePrecheck(cmd) {
    if (phase() !== 'R3') return fail('WRONG_PHASE', 'the name is spoken in R3');
    if (typeof cmd.attemptId !== 'string' || !cmd.attemptId.trim()) return fail('INVALID_COMMAND', 'attemptId required');
    if (cmd.attemptId !== riteId()) return fail('STALE_ATTEMPT', 'this attempt has ended');
    if (isBossDone()) return fail('ALREADY_COMPLETED', 'it is already banished');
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
    const busy = () => (isBusy(pid) ? fail('ALREADY_CHANNELLING', 'already performing a hold or revive') : null);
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
        S.quotas = quotasFor(n, S.opts);
        S.boss.maxHp = S.quotas.bossHp;
        S.boss.hp = S.boss.maxHp;
        S.camp = CAMP.createCampaign(DEFINITION_ID, 'PROGRESSIVE', {
          runId: `star-spawn-${S.opts.roomId}-${S.opts.seed}`,
          hostActorId: S.host,
          layoutId: S.opts.roomId,
          partyAtStart: playersSorted().map((x) => x.id),
          seed: S.opts.seed,
          now: S.real,
        });
        const countdownMs = S.quotas.countdownMs;
        log('begin', { scenarioId: SCENARIO_ID, players: n, bossHpMax: S.boss.maxHp, mode: S.quotas.mode, countdownMs });
        return ok({ phase: phase(), bossHpMax: S.boss.maxHp, soloNotice: S.quotas.solo ? 'solo: hard' : null, quotas: clone(S.quotas), countdownMs, roundLimitMs: ROUND_LIMIT_MS });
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
        // No portable item exists in this haunt: every probe answers the same generic ITEM_UNAVAILABLE.
        const guard = () => needAct() || busy();
        const res = cmd.type === 'pickupItem' ? kit.pickupItem(pid, cmd, { guard, capacity: ITEM_CAPACITY }) : kit.dropItem(pid, cmd, { guard });
        if (res.err && !['UNKNOWN_ITEM', 'ITEM_NOT_STAGED', 'WRONG_NODE', 'ITEM_NOT_CARRIED', 'BAG_FULL'].includes(res.err.error.code)) return res.err;
        return fail('ITEM_UNAVAILABLE', 'that item is not available here');
      }
      case 'reportMotion': {
        // Trusted pose-derived stillness only: one boolean per pose sample. Hands in view approximation.
        if (typeof cmd.isStill !== 'boolean') return fail('INVALID_COMMAND', 'isStill boolean required');
        if (cmd.isStill) p.movingSample = false;
        else {
          const prev = p.movingSample && p.lastPoseAt !== null && S.vt - p.lastPoseAt <= POSE_GAP_MS ? 1 : 0;
          p.movingSample = true;
          if (prev + 1 >= CIRCLE_BREAK_SAMPLES && S.holds.has(pid)) {
            cancelHold(pid, 'hands-out-of-view');
            p.movingSample = false;
          }
        }
        p.lastPoseAt = S.vt;
        return ok({});
      }
      case 'beginLamp': {
        const d = needAct(); if (d) return d;
        if (ph !== 'R2' && ph !== 'R3') return fail('WRONG_PHASE', 'lamps are lit in R2 and R3');
        if (!lampAt(p.nodeId)) return fail('NOT_AT_STAR', 'stand at a star-point');
        if (skyState() !== 'open') return fail('SKY_DARK', 'the sky is dark');
        const rf = holdRefusal(p) || busy() || unsettledFail(); if (rf) return rf;
        const h = startHold(pid, LAMP_KIND, p.nodeId, LAMP_MS);
        if (h.err) return h.err;
        log('lamp-hold-started', { playerId: pid, nodeId: p.nodeId });
        return ok(holdResult(h.ch, { durationMs: LAMP_MS }));
      }
      case 'finishLamp': {
        const d = needAct(); if (d) return d;
        if (ph !== 'R2' && ph !== 'R3') return fail('WRONG_PHASE', 'lamps are lit in R2 and R3');
        const h = requireOwnHold(pid, LAMP_KIND, cmd);
        if (h.err) return h.err;
        if (isSuppressed()) return blocked();
        const uf = unsettledFail(); if (uf) return uf;
        if (h.ch.creditMs < LAMP_MS) return fail('HOLD_TOO_SHORT', 'keep holding the lamp');
        const lamp = lampAt(h.ch.nodeId);
        const before = litCount();
        S.holds.delete(pid);
        lamp.burnLeftMs = S.quotas.burnMs;
        lamp.litOnce = true;
        for (const e of S.husks) if (e.nodeId === lamp.nodeId) e.snuffMs = 0;
        // Others lighting the same lamp end without penalty: first to finish wins.
        for (const ch of holdsOrdered()) if (ch.kind === LAMP_KIND && ch.nodeId === lamp.nodeId) cancelHold(ch.playerId, 'lamp-lit');
        log('lamp-lit', { playerId: pid, nodeId: lamp.nodeId });
        if (ph === 'R3' && before === STAR_NODES.length - 1 && litCount() === STAR_NODES.length) alignment();
        return ok({ lit: true, nodeId: lamp.nodeId });
      }
      case 'beginCircle': {
        const d = needAct(); if (d) return d;
        if (ph !== 'R3') return fail('WRONG_PHASE', 'the circle is held in R3');
        // attemptId is optional on the circle: a re-begin during grace may name its attempt.
        if (cmd.attemptId !== undefined && cmd.attemptId !== riteId()) return fail('STALE_ATTEMPT', 'this attempt has ended');
        if (isSolo()) return blocked();
        if (p.nodeId !== CIRCLE_NODE) return fail('WRONG_NODE', `stand at ${CIRCLE_NODE} to hold the circle`);
        const rf = holdRefusal(p) || busy(); if (rf) return rf;
        const h = startHold(pid, CIRCLE_KIND, CIRCLE_NODE, 0); // leased, no elapsed completion
        if (h.err) return h.err;
        log('circle-hold-started', { playerId: pid, nodeId: CIRCLE_NODE });
        return ok(holdResult(h.ch));
      }
      case 'beginMirror': {
        const d = needAct(); if (d) return d;
        const e = ritePrecheck(cmd); if (e) return e;
        if (p.nodeId !== MIRROR_NODE) return fail('WRONG_NODE', `speak at ${MIRROR_NODE}`);
        if (!CARD_IDS.includes(cmd.cardId) || isStruck(cmd.cardId)) return fail('INVALID_COMMAND', 'choose a name card that is not struck');
        const again = r.step === 'mirror'; // a re-begin during the grace
        if (again && r.caller === pid && cmd.cardId !== r.cardId) return fail('INVALID_COMMAND', 'the same name card as before');
        if (!again && sitsOut(pid)) return fail('SPEAKER_SITS_OUT', 'your last name failed: let someone else speak');
        if (r.align < ALIGN_TARGET || litCount() < STAR_NODES.length || isSuppressed() || (again && r.caller !== pid) || !circleComplete(S.vt, pid)) {
          plog('mirror-blocked', { playerId: pid, step: r.step });
          return blocked();
        }
        const rf = holdRefusal(p) || busy() || unsettledFail(); if (rf) return rf;
        const h = startHold(pid, MIRROR_KIND, MIRROR_NODE, MIRROR_MS);
        if (h.err) return h.err;
        if (!again) {
          r.step = 'mirror';
          r.caller = pid;
          r.cardId = cmd.cardId;
          r.creditMs = 0;
          log('mirror-started', { playerId: pid, attemptId: riteId(), cardId: cmd.cardId });
        }
        dropAttacksAimedAt(pid, 'target-lit'); // inside the command: a tell never waits for a later tick
        return ok(holdResult(h.ch, { attemptId: riteId(), creditMs: r.creditMs, durationMs: MIRROR_MS }));
      }
      case 'finishMirror': {
        const d = needAct(); if (d) return d;
        const e = ritePrecheck(cmd); if (e) return e;
        const h = requireOwnHold(pid, MIRROR_KIND, cmd);
        if (h.err) return h.err;
        const uf = unsettledFail(); if (uf) return uf;
        // Credit never completes by wall time: >= 5000 credited ms AND the circle complete AT RECEIPT.
        if (r.creditMs < MIRROR_MS) return fail('HOLD_TOO_SHORT', 'keep holding the name');
        if (r.step !== 'mirror' || r.caller !== pid || isSuppressed() || !circleComplete()) return blocked();
        const cardId = r.cardId;
        newAttempt(); // before the hold ends: nothing below may read as a break
        S.holds.delete(pid);
        if (cardId !== S.secret.trueId) {
          r.barred = pid;
          log('wrong-name', { playerId: pid, cardId });
          strikeCard('wrong', cardId);
          allLampsOut();
          darken();
          gainTier();
          return ok({ completed: false, wrongName: true });
        }
        S.boss.damageTaken += STRIKE_DAMAGE; // the rite contributes base 20 once, then wins
        S.boss.hp = Math.max(1, S.boss.hp - STRIKE_DAMAGE);
        S.boss.banished = true;
        S.boss.banishedBy = pid;
        S.boss.banishedAt = S.vt;
        S.boss.outcome = BANISHED_OUTCOME;
        S.boss.completedAt = S.vt;
        damageWindow.clear(S.boss);
        log(BANISHED_OUTCOME, { playerId: pid, cardId, outcome: BANISHED_OUTCOME });
        return ok({ completed: true, banished: true, outcome: BANISHED_OUTCOME });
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
        const bz = busy(); if (bz) return bz;
        const aimed = S.attacks.filter((a) => a.targetId === pid && a.gen === S.stopGeneration);
        if (!aimed.length) return fail('NO_CHARGE', 'no attack is aimed at you');
        const close = aimed.filter((a) => a.hitAt - S.vt <= SIDESTEP_WINDOW_MS);
        if (!close.length) return fail('TOO_EARLY', 'sidestep in the last 500 ms before the hit');
        for (const a of close) dropAttack(a, 'sidestepped');
        return ok({ evaded: close.length });
      }
      case 'strike': {
        const d = needAct(); if (d) return d;
        if (!PLAY.includes(ph)) return fail('WRONG_PHASE', 'strike during a round');
        if (typeof cmd.targetId !== 'string' || !cmd.targetId.trim()) return fail('INVALID_COMMAND', 'targetId required');
        if (cmd.weapon !== undefined && cmd.weapon !== 'sword' && cmd.weapon !== 'punch') return fail('INVALID_COMMAND', 'weapon must be sword or punch');
        const bz = busy(); if (bz) return bz;
        if (p.strikeAt !== null && S.vt - p.strikeAt < STRIKE_COOLDOWN_MS) return fail('COOLDOWN', 'strike is cooling down');
        const dmg = force(S, cmd.weapon === 'punch' ? PUNCH_DAMAGE : STRIKE_DAMAGE);
        const tid = cmd.targetId.trim();
        return tid === BOSS_ID ? strikeElder(pid, p, dmg) : strikeHusk(pid, p, tid, dmg);
      }
      case 'revive': {
        const d = needAct(); if (d) return d;
        if (!PLAY.includes(ph)) return fail('WRONG_PHASE', 'no revives outside a round');
        const bz = busy(); if (bz) return bz;
        const t = player(cmd.targetId);
        if (!t || t.id === pid || !t.downed) return fail('NOT_DOWNED', 'target is not down');
        if (!t.connected) return fail('NOT_CONNECTED', 'target player is not connected');
        if (hops(p.nodeId, t.nodeId) > 1) return fail('WRONG_NODE', 'reach the downed player first');
        if (p.reviveCdUntil !== null && p.reviveCdUntil > S.vt) return fail('HOLD_COOLDOWN', `your revive needs ${p.reviveCdUntil - S.vt} ms before it can begin again`);
        S.revives.push({ reviverId: pid, targetId: t.id, startedAt: S.vt, completeAt: S.vt + REVIVE_MS });
        log('revive-started', { reviverId: pid, targetId: t.id });
        return ok({ completeAt: S.vt + REVIVE_MS });
      }
      case 'cancelRevive': {
        const idx = S.revives.findIndex((x) => x.reviverId === pid);
        if (idx === -1) return fail('NO_ACTIVE_REVIVE', 'no active revive to cancel');
        const [removed] = S.revives.splice(idx, 1);
        p.reviveCdUntil = S.vt + REVIVE_COOLDOWN_MS;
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
    if (S.rite.step === 'mirror' && S.rite.caller === pid) roles.push('speaker');
    if (circleHoldOf(pid)) roles.push('circle');
    if (holdOfKind(pid, LAMP_KIND)) roles.push('light-holder');
    return roles;
  }

  function ritualView() {
    const r = S.rite;
    return {
      active: r3(),
      step: r.step,
      attemptId: riteId(),
      callerId: r.caller,
      cardId: r.cardId,
      creditMs: r.creditMs,
      durationMs: MIRROR_MS,
      graceRemainingMs: r.graceUntil === null ? null : Math.max(0, r.graceUntil - S.vt),
      alignments: r.align,
      alignmentTarget: ALIGN_TARGET,
      holdOutMs: r.holdOutMs,
      holdOutTargetMs: HOLDOUT_MS,
      tier: r.tier,
      circle: {
        nodeId: CIRCLE_NODE,
        required: circleNeed(S.players.size),
        holderIds: playersSorted().filter((p) => circleHoldOf(p.id)).map((p) => p.id),
      },
      mirrorNodeId: MIRROR_NODE,
      sitOutIds: playersSorted().filter((p) => sitsOut(p.id)).map((p) => p.id),
    };
  }

  function getSnapshot(pid, opts) {
    const ph = phase();
    const me = pid ? player(pid) : null;
    const myHold = me ? S.holds.get(me.id) || null : null;
    const suppressed = isSuppressed();
    const hold = myHold ? kit.holdView(myHold) : null;
    if (hold && (hold.kind === MIRROR_KIND || hold.kind === LAMP_KIND)) { // self view counts down credited progress
      hold.remainingMs = Math.max(0, hold.kind === MIRROR_KIND ? MIRROR_MS - S.rite.creditMs : LAMP_MS - myHold.creditMs);
      hold.completeAt = S.vt + hold.remainingMs;
    }
    const d = me ? distMap(me.nodeId) : null;
    const inRange = (nodeId) => (d.has(nodeId) ? d.get(nodeId) : Infinity) <= STRIKE_RANGE_HOPS;
    const strikeTargets = [];
    if (me && !me.downed && PLAY.includes(ph)) {
      for (const e of S.husks) if (inRange(e.nodeId)) strikeTargets.push(e.id);
      if (ph === 'R3' && !suppressed && !isBossDone() && inRange(BOSS_NODE)) strikeTargets.push(BOSS_ID);
    }

    const snap = {
      type: 'snapshot',
      scenarioId: SCENARIO_ID,
      at: S.vt,
      stopGeneration: S.stopGeneration,
      round: { id: 'STAR_SPAWN', scenarioId: SCENARIO_ID, state: ph, complete: TERMINAL.includes(ph) && ph !== 'STOPPED' },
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
        hold,
        holdReadyInMs: holdCooldownMs(me),
      } : null,
      players: playersSorted().map((p) => ({ id: p.id, name: p.name, nodeId: p.nodeId, connected: p.connected, downed: p.downed, roles: publicRoles(p.id) })),
      nodes: Array.from(S.graph.values()).map((n) => ({ id: n.id, label: n.label, tags: n.tags.slice(), forbidden: n.forbidden, connections: n.connections.slice() })),
      starSpawn: {
        nodeId: BOSS_NODE,
        hp: S.boss.hp,
        maxHp: S.boss.maxHp,
        hpVestigial: true,
        suppressed,
        suppressedRemainingMs: suppressed ? Math.max(0, S.boss.suppressedUntil - S.vt) : 0,
        suppressionThreshold: SUPPRESS_DAMAGE,
        suppressionStrikers: isSolo() || S.players.size < 2 ? 1 : 2,
        recoveries: S.boss.recoveries,
        banished: S.boss.banished,
        outcome: S.boss.outcome,
      },
      creature: { species: 'star-spawn', nodeId: BOSS_NODE, frozen: true },
      haunt: {
        scenarioId: SCENARIO_ID,
        phase: ph,
        host: S.host,
        hostPaused: S.hostPaused,
        pauseReason: S.hostPaused ? 'host-disconnected' : null,
        minPlayers: MIN_PLAYERS,
        soloNotice: S.players.size && lobbyQuotas().solo ? 'solo: hard' : null,
        quotas: clone(lobbyQuotas()),
        round: { limitMs: ROUND_LIMIT_MS, remainingMs: S.roundDeadlineAt === null ? null : Math.max(0, S.roundDeadlineAt - S.vt) },
        countdownRemainingMs: S.starsLeftMs,
        sky: { state: skyState(), darkRemainingMs: S.darkLeftMs },
        lamps: S.lamps.map((l) => ({ nodeId: l.nodeId, lit: l.burnLeftMs > 0, burnRemainingMs: l.burnLeftMs, litOnce: l.litOnce })),
        cards: CARD_IDS.map((id, i) => ({ id, name: CARD_NAMES[i], struck: isStruck(id) })),
        ritual: ritualView(),
        huskCount: S.husks.length,
        breather: ph.startsWith('BREATHER') ? { remainingMs: Math.max(0, BREATHER_MS - S.breatherElapsed) } : null,
        wave: activeLogicalPhase() === 'R2' ? { index: S.rd.wave, total: R2_WAVES } : null,
        enemies: S.husks.map((e) => ({ id: e.id, kind: 'husk', nodeId: e.nodeId, health: e.health, alive: true })),
        strikeTargets,
        attacks: S.attacks.map((a) => ({ id: a.id, creatureId: a.creatureId, targetId: a.targetId, hitInMs: Math.max(0, a.hitAt - S.vt), nodeId: null })),
        revives: S.revives.map((x) => ({ reviverId: x.reviverId, targetId: x.targetId, remainingMs: Math.max(0, x.completeAt - S.vt) })),
      },
    };
    // Director/host view only: the cards' truth and the private log. Never served to a player.
    if (opts && opts.director === true) snap.director = { secret: clone(S.secret), privateLog: clone(S.privateLog) };
    return snap;
  }

  // ------------------------------------------------------------ checkpoint / restore
  // Server-private full state (carries the true card and the private log): persisted, never served to a client.
  const SAVED = ['N', 'quotas', 'rite', 'secret', 'lamps', 'burnt', 'darkLeftMs', 'starsLeftMs', 'husks', 'huskSerial', 'spawnCursor',
    'attacks', 'atkN', 'dreamN', 'rd', 'boss', 'revives', 'roundDeadlineAt', 'nextBeatAt', 'nextDreamAt'];

  function checkpoint() {
    const own = {};
    for (const k of SAVED) own[k] = S[k];
    return clone(Object.assign({ v: 1, scenarioId: SCENARIO_ID, opts: S.opts }, kit.checkpointCore(), own));
  }

  function restore(cp, realNow) {
    const c = clone(typeof cp === 'string' ? JSON.parse(cp) : cp);
    S = build(c.opts);
    kit.restoreCore(c, seatDefaults, realNow);
    for (const k of SAVED) if (c[k] !== undefined) S[k] = c[k];
    S.rite = { ...freshRite(), ...S.rite }; // older checkpoints lack the sit-out and grace fields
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
  createStarSpawnHaunt,
  createHaunt: createStarSpawnHaunt,
  SCENARIO_ID, DEFINITION_ID,
  BANISHED_OUTCOME, STARS_OUTCOME, RECOVERED_X3_OUTCOME, PARTY_WIPED_OUTCOME, INSUFFICIENT_ROSTER_OUTCOME, ROUND_TIME_UP_OUTCOME,
  CIRCLE_NODE, MIRROR_NODE, BOSS_NODE, BOSS_ID, STAR_NODES, SPAWN_CYCLE, PLAYABLE_NODES,
  LAMP_KIND, CIRCLE_KIND, MIRROR_KIND,
  MIN_PLAYERS, MAX_PLAYERS, ITEM_CAPACITY,
  COUNTDOWN_MS, SOLO_EXTRA_MS, BURN_MS, SOLO_BURN_MS, LAMP_MS, SKY_FIRST_MS, SKY_DARK_MS, SOLO_SKY_DARK_MS, HOLDOUT_MS,
  CARD_IDS, CARD_NAMES, ALIGN_TARGET, MIRROR_MS, MIRROR_CAP_MS, GRACE_MS, CIRCLE_CAP_MS,
  SPEAKER_BREAK_LIMIT, REVIVE_COOLDOWN_MS, COUNTDOWN_CLAMP_MS, BURN_CLAMP_MS, circleNeed,
  HOLD_COOLDOWN_MS, HOLD_COOLDOWN_REASONS, GRACE_REASONS, BREAK_REASONS,
  CIRCLE_BREAK_SAMPLES, POSE_GAP_MS, RECOVERY_LOSS, ROUND_LIMIT_MS,
  TIER_CAP, DREAM_EVERY_MS, DREAM_SOLO_FACTOR, SNUFF_MS, DREAM_FIRST_MS, DREAM_TELL_MS, DREAM_DAMAGE, DREAM_MAX_MARKS, BEAT_MS, ATTACK_STAGGER_MS,
  BOSS_HP_PARTY, BOSS_HP_SOLO, STRIKE_DAMAGE, PUNCH_DAMAGE, STRIKE_COOLDOWN_MS,
  SUPPRESS_DAMAGE, SUPPRESS_WINDOW_MS, SUPPRESSED_DURATION_MS,
  HUSK_HEALTH, HUSK_DAMAGE, HUSK_MOVE_EVERY_MS, HUSK_ATTACK_EVERY_MS, HUSK_TELL_MS, SIDESTEP_WINDOW_MS,
  R1_HUSK_COUNT, R2_WAVES, HUSKS_PER_WAVE,
  PLAYER_HP, REVIVE_MS, REVIVE_HP, HOLD_LEASE_MS, BREATHER_MS, DISCONNECT_GRACE_MS, TRACKING_IMMUNITY_DELAY_MS,
  quotasFor,
};
