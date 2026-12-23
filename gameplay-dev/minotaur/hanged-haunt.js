'use strict';

/*
 * Hanged ghost full-haunt authoritative loop director (H4-02.noose-cut, "The Noose in the Hall Door").
 *
 * Pure, clock-injected (`advanceTo(realMs)`), seeded deterministic RNG (no wall clock, no unseeded randomness), built on
 * haunt-kit.js (clock, phases, ALL-STOP, seats, holds, command envelope/replay, judgement gate, checkpoint core).
 * Binding spec: C:/haunt-work/wave14/specs/H4-02-hanged.md. Tags: LOCKED = owner lock; SOURCE = L02 / the finale slice;
 * DESIGN DRAFT = chosen by the spec, Ian may override.
 *
 * Fiction: a woman hanged in the Hall doorway never chases. In R3 she BLOCKS the Hall door (the edge hall <-> hall-fork is
 * denied, the long way round stays open), possesses the seat nearest the noose, and whispers false hints to that seat only.
 * The party holds a steady light on the noose for 5000 credited ms, one seat taps and then holds the cut for 3000 credited ms
 * under that light, and a teammate touches the possessed seat within 1500 ms of the cut finishing. A fumble (the committed
 * light or cut is lost, or the cut waits too long) returns the ghost one tier higher; a fumble at the last tier loses.
 * Nobody wins by killing her. Movement speed NEVER changes (owner lock).
 *
 * Flow: LOBBY -> begin -> PREP -> start -> R1 (3 shadows) -> BREATHER_1 -> R2 (2 waves x 2 shadows, possession drill)
 * -> BREATHER_2 -> R3 (the noose) -> COMPLETE | FAILED.
 *
 * Seats: 1 = solo hard (no possession/cure; the cut hand is a flag on the light hold's heartbeat). 2-8: light holder and
 * cutter are different seats, the cure-er is another able seat (not the cutter with 3+ seats). No solo carry.
 */

const { buildGraph } = require('./engine.js');
const fixture = require('./fixture.js');
const contract = require('../minotaur-scene/sandbox/contract.cjs');
const CAMP = require('../minotaur-scene/sandbox/content/campaign-lifecycle.cjs');

const {
  createHauntKit, createMulberry32, normalizeNonce, freshNonce, damageWindow, floorMs, clone, fail, ok,
  PLAY, MOVING, TERMINAL, PLAYABLE_NODES,
  HOLD_LEASE_MS, BREATHER_MS, DISCONNECT_GRACE_MS, MAX_PLAYERS, MAX_CATCHUP_MS,
} = require('./haunt-kit.js');
const { soak, force } = require('./haunt-shop.js');

const SCENARIO_ID = 'H4-02.noose-cut'; // SOURCE: slice id
const DEFINITION_ID = 'campaign.tribute-is-due.draft';
const CUT_DOWN_OUTCOME = 'HANGED_CUT_DOWN';
const RECOVERED_X3_OUTCOME = 'HANGED_RECOVERED_X3';
const RETURNED_OUTCOME = 'HANGED_RETURNED';
const PARTY_WIPED_OUTCOME = 'PARTY_WIPED';
const INSUFFICIENT_ROSTER_OUTCOME = 'INSUFFICIENT_ROSTER';
const ROUND_TIME_UP_OUTCOME = 'ROUND_TIME_UP';

// Room graph roles. SOURCE slice: noose-light and noose-cut are both at hall-fork; the Hall exit remains hall.
const NOOSE_NODE = 'hall-fork';
const HALL_NODE = 'hall';
const GHOST_NODE = NOOSE_NODE; // the ghost hangs at the noose and never moves
const SPAWN_CYCLE = ['corner-a', 'corner-b', 'spine']; // repeating shadow spawn order (shared rule)

const LIGHT_KIND = 'hanged-light';
const CUT_KIND = 'hanged-cut';

const MIN_PLAYERS = 1; // DESIGN DRAFT (O-1): slice says 2, L02 allows solo hard
const LIGHT_MS = 5000; // SOURCE: slice lightDurationMs 5000
const CUT_MS = 3000; // SOURCE: slice cutDurationMs 3000
const CURE_WINDOW_MS = 1500; // DESIGN DRAFT: "at the same moment" = cure tap and cut finish within the lease length
const ARM_MS = 8000; // DESIGN DRAFT: a tap that nobody uses expires
const CUT_READY_MS = 5000; // DESIGN DRAFT: a ready cut may not be held forever
const TIER_MAX = 2; // DESIGN DRAFT: tiers 0..2, a break at tier 2 loses
const TIER_NAMES = ['HANGING', 'SWAYING', 'CHOKING'];
const RISE_MS_PER_TIER = 15000; // DESIGN DRAFT: after a break the rope is out of reach for 15000 x newTier
const DESCENT_MS_PARTY = 95000; // DESIGN DRAFT pacing: the rope hangs out of reach at R3 entry
const DESCENT_MS_SOLO = 130000; // DESIGN DRAFT pacing: solo is longer and has no helper
const BEAT_MS = 30000; // DESIGN DRAFT: R3 shadow refill + whisper cadence
const CIRCLE_BREAK_SAMPLES = 2; // DESIGN DRAFT: consecutive non-still samples that make the light unsteady
const POSE_GAP_MS = 500; // DESIGN DRAFT: max gap between those samples
const WHISPER_SHOW_MS = 10000; // DESIGN DRAFT: how long a whisper stays in the possessed seat's view
const RECOVERY_LOSS = 3; // overseer ruling: the third recovery loses
const ROUND_LIMIT_MS = 300000; // DESIGN DRAFT anti-stall backstop per active round -> ROUND_TIME_UP
// Overseer rulings r1 (20 Dec): R3 needs real threat, no free dodges, a stun with an upside. All DESIGN DRAFT.
const LIGHT_HOLD_CAP_MS = 20000; // a light hold lasts at most 20 s, then it must be re-lit (with the same cooldown)
const LIGHT_COOLDOWN_MS = 3000; // after a light ends (cancel, cap, lapse ...) that seat cannot begin another for 3 s
const CUT_CANCEL_RISE_MS = 5000; // cancelling an ARMED (committed) cut puts the rope out of reach for 5 s; not a break
const LASH_TELL_MS = 1500; // noose lash: public tell
const LASH_DAMAGE = 20; // noose lash: damage (a hit never cancels the light)
const LASH_FIRST_MS = 5000; // first lash after R3 entry
const LASH_SEAT_MS = 19000; // party: one lash per seat per this many ms, so the global interval is LASH_SEAT_MS / N, clamped
const LASH_SOLO_MS = 36000; // solo: one lash this often (no helper, no revive: a down is a wipe)
const LASH_MIN_MS = 2500;
const LASH_MAX_MS = 36000;
const LASH_CREATURE = 'hanged'; // attack records of the lash carry this creature id
const SHADOW_FAST_FIRST_MS = 1500; // R3 shadows: first attack check at spawn + 1500 + ((serial-1) mod 6) x 700
const SHADOW_FAST_STAGGER_MS = 700;
const SHADOW_FAST_STAGGER_SLOTS = 6;
const REFILL_DESCENT_MS = 15000; // R3 shadows refill every 15 s while the rope is still coming down
const STUN_SHORTEN_MS = 10000; // a stun shortens the remaining descent by 10 s (never below 0)
// A light that ended for one of these reasons starts no cooldown (round / stop / terminal cleanup, a rite break, a rope rise).
const NO_COOLDOWN_REASONS = ['all-stop', 'host-disconnected', 'host-expired', 'round-cleared', 'complete', 'failed', 'stop-generation',
  'seat-expired', 'rite-broken', 'rope-rose', 'channels-cancelled'];

const BOSS_HP_PARTY = 200; // LOCKED (vestigial: no kill win)
const BOSS_HP_SOLO = 100; // LOCKED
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
const SHADOW_ATTACK_STAGGER_MS = 1250; // DESIGN DRAFT: first attack check offset = ((serial-1) mod 4) x 1250
const SHADOW_ATTACK_STAGGER_SLOTS = 4;
const SHADOW_MOVE_STAGGER_MS = 1000; // DESIGN DRAFT: first move offset = ((serial-1) mod 3) x 1000
const SHADOW_MOVE_STAGGER_SLOTS = 3;
const SHADOW_TELL_MS = 1000;
const SIDESTEP_WINDOW_MS = 500;
const R1_SHADOW_COUNT = 3;
const SHADOW_BASE_MIN = 3; // DESIGN DRAFT: R3 shadow base = max(3, N+1) so a duo and solo still face a real swarm
const R2_WAVES = 2;
const SHADOWS_PER_WAVE = 2;

const PLAYER_HP = 100;
const PLAYER_SANITY = 100;
const REVIVE_MS = 3000;
const REVIVE_HP = 50;
const REVIVE_SANITY = 0;
const TRACKING_IMMUNITY_DELAY_MS = 2500;

// Server-only fiction list: nonsense syllables, never a real name of worship (respect rule).
const WHISPER_LABELS = ['VEK', 'ZOL', 'MIV', 'RUX', 'PEL', 'KAV', 'TOV', 'NIX'];
const WHISPER_KINDS = ['false-noose', 'fake-voice', 'false-name'];
const STOP_REASONS = ['all-stop', 'host-disconnected', 'host-expired'];
const VOLUNTARY_CANCEL = ['cancel', 'released']; // a hold the player let go of on purpose: abandon, never a break

const cmpStr = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

function quotasFor(n) {
  if (n <= 1) return { seats: 1, roles: 'light-and-cut-one-seat', minRetained: 1 };
  return { seats: n, roles: n === 2 ? 'light-and-cut-cure' : 'light-cut-cure-distinct', minRetained: 2 };
}

function createHangedHaunt(options = {}) {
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
      holdPriority: (ch) => (ch.kind === LIGHT_KIND ? 1 : 0),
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
    lightCdUntil: null, // a light that ended starts a cooldown before THIS seat can begin another
  });

  const freshRound = () => ({ wave: 0, whisperSent: false, cured: false, beat: 0 });
  // tier survives an attempt (a break raises it); everything else is per attempt.
  const freshRite = () => ({
    attempt: 1, tier: 0, lost: null,
    armedBy: null, armedAt: null,
    lightBy: null, lightCredit: 0, lightCapAt: null,
    cutBy: null, cutLive: false, cutOn: false, cutCredit: 0, readyAt: null,
    cureAt: null, cureBy: null, finishAt: null,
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
      items: new Map(), // this haunt stages no items; the kit helper convention needs the (empty) map
      camp: null,
      preStopCamp: null,
      N: 0,
      solo: false,
      quotas: null,
      rite: freshRite(),
      poss: { id: null }, // the possessed seat: PUBLIC
      whispers: [],
      descentAt: null,
      lowered: false,
      nextRefillAt: null,
      lash: { nextAt: null, n: 0, last: {} }, // the noose lash: public schedule, public fair-share targeting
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
  const isTargetable = (p) => isAble(p) && !p.trackingImmune;
  const publicAble = (p) => Boolean(p) && p.connected && !p.downed; // PUBLIC roster state only (never tracking)
  const ableHeroes = () => playersSorted().filter(isAble);
  const isSuppressed = () => damageWindow.suppressed(S.boss, S.vt);
  const isBossDone = () => S.boss.banished;
  const soloHard = () => (S.camp ? S.solo : S.players.size <= 1);
  const lobbyQuotas = () => S.quotas || quotasFor(Math.max(1, S.players.size));
  const riteId = () => `noose-a${S.rite.attempt}`;
  const descentMs = () => (S.solo ? DESCENT_MS_SOLO : DESCENT_MS_PARTY);
  const holdsOrdered = () => kit.holdEntriesByPriority().map(([, ch]) => ch);
  const liveAt = (ch, at) => ch.stopGeneration === S.stopGeneration && ch.leaseExpiresAt > at;
  const holdOfKind = (pid, kind, at = S.vt) => {
    const ch = S.holds.get(pid);
    return ch && ch.kind === kind && ch.nodeId === NOOSE_NODE && liveAt(ch, at) ? ch : null;
  };
  const lightHoldOf = (pid, at) => holdOfKind(pid, LIGHT_KIND, at);
  const cutHoldOf = (pid, at) => holdOfKind(pid, CUT_KIND, at);
  const isLit = (pid) => Boolean(lightHoldOf(pid));
  // Only a seat in a COMMITTED cut (tap + beginCut) is untargetable. The light hold grants no immunity (overseer r1).
  const isCutter = (pid) => S.rite.cutLive && S.rite.cutBy === pid;
  const lightLive = (at) => Boolean(S.rite.lightBy && lightHoldOf(S.rite.lightBy, at));
  const shadowBase = () => Math.max(SHADOW_BASE_MIN, S.N + 1);
  const shadowCap = () => shadowBase() * (1 + S.rite.tier);
  const possessedId = () => S.poss.id;
  const isPossessed = (pid) => S.poss.id !== null && S.poss.id === pid;
  const lashEveryMs = () => (S.N <= 1 ? LASH_SOLO_MS : Math.max(LASH_MIN_MS, Math.min(LASH_MAX_MS, Math.round(LASH_SEAT_MS / S.N))));
  // A seat past the 60 s grace that the host has not expired yet. Evaluated on the state that held across a step.
  const rosterFrozenNow = () => playersSorted().some((p) => !p.connected && (p.goneMs || 0) >= DISCONNECT_GRACE_MS);
  // The rite clock (credit, ready / arm / cure windows, the light cap) stands still while the roster is unsettled or the ghost
  // is suppressed: a stun must not carry the rite, an unsettled roster must never cost a tier.
  const riteFrozen = () => phase() === 'R3' && (rosterFrozenNow() || isSuppressed());
  // The rope goes (back) out of reach for ms; the descent-time refills restart on their own grid.
  function raiseRope(ms) {
    S.lowered = false;
    S.descentAt = S.vt + ms;
    S.nextRefillAt = S.vt + REFILL_DESCENT_MS;
  }

  // The Hall door: in R3 (until the ghost is cut down) the edge hall <-> hall-fork is denied. Shared by every distance.
  const doorBlocked = () => activeLogicalPhase() === 'R3' && !isBossDone();
  const blockedEdge = (a, b) => doorBlocked() && ((a === HALL_NODE && b === NOOSE_NODE) || (a === NOOSE_NODE && b === HALL_NODE));

  function distMap(src) {
    const d = new Map([[src, 0]]);
    if (!S.graph.get(src)) return d;
    const q = [src];
    while (q.length) {
      const c = q.shift();
      for (const n of S.graph.get(c).connections) {
        const node = S.graph.get(n);
        if (!node || node.forbidden || d.has(n) || blockedEdge(c, n)) continue;
        d.set(n, d.get(c) + 1);
        q.push(n);
      }
    }
    return d;
  }
  const hops = (a, b) => { const v = distMap(a).get(b); return v === undefined ? Infinity : v; };

  // ------------------------------------------------------------ possession (public, no seeded draw)
  // The seat nearest the noose (public positions, door-aware), ties by node id then player id. Solo: nobody.
  // Overseer r1: rotate (the previously possessed seat is skipped whenever another eligible seat exists) and never re-possess the
  // committed cutter or the light holder while a cut is committed (no eligible seat -> possession lapses until the cut resolves).
  function pickPossessed(avoid = null) {
    if (S.solo || S.N <= 1) return null;
    const r = S.rite;
    const committed = phase() === 'R3' && r.cutLive;
    const d = distMap(NOOSE_NODE);
    const eligible = playersSorted().filter(publicAble).filter((p) => !(committed && (p.id === r.cutBy || p.id === r.lightBy)));
    const rotated = eligible.filter((p) => p.id !== avoid);
    const pool = (rotated.length ? rotated : eligible)
      .map((p) => ({ p, dist: d.has(p.nodeId) ? d.get(p.nodeId) : Infinity }))
      .sort((a, b) => (a.dist - b.dist) || cmpStr(a.p.nodeId, b.p.nodeId) || cmpStr(a.p.id, b.p.id));
    return pool.length ? pool[0].p.id : null;
  }

  function possess(avoid = null) {
    const id = pickPossessed(avoid);
    S.poss.id = id;
    if (id) log('POSSESSED', { playerId: id, tier: S.rite.tier });
    return id;
  }

  // A possession that lost its seat (expiry) is chosen again; R2 only while the drill is still open.
  function ensurePossession() {
    const ph = phase();
    const needs = (ph === 'R3' && !isBossDone()) || (ph === 'R2' && S.rd.wave === 2 && !S.rd.cured);
    if (!needs || S.solo || S.N <= 1) return;
    if (S.poss.id === null || !player(S.poss.id)) possess();
  }

  // ------------------------------------------------------------ the rite (light, tap, cut, cure)
  // Resets the CUT part of an attempt. The attempt id advances so a delayed answer never reaches the next attempt.
  function newAttempt() {
    const r = S.rite;
    r.attempt += 1;
    r.armedBy = null;
    r.armedAt = null;
    r.cutBy = null;
    r.cutLive = false;
    r.cutOn = false;
    r.cutCredit = 0;
    r.readyAt = null;
    r.cureAt = null;
    r.cureBy = null;
    r.finishAt = null;
  }

  // No penalty: the cut was never committed (idle tap), or the player let go on purpose.
  function abandonCut(reason) {
    const r = S.rite;
    if (!r.cutLive && !r.armedBy) return false;
    const was = r.cutLive;
    r.cutLive = false;
    if (r.cutBy && was && !S.solo) cancelHold(r.cutBy, 'cut-abandoned');
    if (was) {
      // Overseer r1: cancelling an ARMED (committed) cut costs the rope: out of reach for 5 s. Not a break, no tier. Cancelling
      // before it is armed (an idle tap, a tap by a seat that left) stays free.
      if (r.lightBy) cancelHold(r.lightBy, 'rope-rose');
      raiseRope(CUT_CANCEL_RISE_MS);
    }
    newAttempt();
    log('CUT_ABANDONED', { attempt: r.attempt, reason, risesForMs: was ? CUT_CANCEL_RISE_MS : 0 });
    return true;
  }

  // A break: the committed attempt failed. The ghost returns one tier higher; at the last tier the run is lost.
  function breakRite(reason) {
    const r = S.rite;
    if (!r.cutLive || isBossDone()) return false;
    const previous = S.poss.id;
    r.cutLive = false; // guards re-entry through onHoldCancelled
    if (r.lightBy) cancelHold(r.lightBy, 'rite-broken');
    if (r.cutBy) cancelHold(r.cutBy, 'rite-broken');
    r.lightBy = null;
    r.lightCredit = 0;
    r.lightCapAt = null;
    newAttempt();
    if (!kit.rosterStatus().settled) {
      // Overseer r1: no tier rises while a seat is past grace and not yet expired. The attempt slips (everything resets, the rope
      // is out of reach for 5 s) but the ghost does not return higher, no shadows spawn and nothing can be lost.
      raiseRope(CUT_CANCEL_RISE_MS);
      log('NOOSE_SLIPS', { tier: r.tier, reason, risesForMs: CUT_CANCEL_RISE_MS });
      return true;
    }
    if (r.tier >= TIER_MAX) {
      r.lost = 'tier-max';
      log('NOOSE_BREAKS', { tier: r.tier, reason, lost: true });
      return true;
    }
    r.tier += 1;
    raiseRope(RISE_MS_PER_TIER * r.tier);
    for (let i = 0; i < shadowBase(); i += 1) spawnShadow(true);
    possess(previous); // rotate: the seat that was possessed is skipped while another eligible seat exists
    log('NOOSE_BREAKS', { tier: r.tier, tierName: TIER_NAMES[r.tier], reason, lost: false, risesForMs: RISE_MS_PER_TIER * r.tier });
    return true;
  }

  function riteCheck() {
    const r = S.rite;
    if (activeLogicalPhase() !== 'R3' || isBossDone()) return;
    if (r.armedBy && !r.cutLive) {
      const a = player(r.armedBy);
      if (!a || !isAble(a) || a.nodeId !== NOOSE_NODE || isPossessed(a.id)) {
        newAttempt();
        log('NOOSE_DISARMED', { reason: 'armer-lost' });
      }
    }
    if (r.cutLive) {
      const lightOk = Boolean(r.lightBy && lightHoldOf(r.lightBy));
      const cutOk = S.solo ? r.cutOn : Boolean(r.cutBy && cutHoldOf(r.cutBy));
      if (!lightOk) breakRite('light-lost');
      else if (!cutOk) breakRite('cut-lost');
    }
  }

  // Credit for the interval just elapsed, judged on the state that held across it. The kit splits the step at every lease
  // deadline, so the last millisecond before a drop still earns credit. The cut only earns under a live light.
  // supp: the ghost was suppressed across the interval (a stun must not carry the rite: no credit). unsettled: a seat was past grace.
  function bankCredit(dt, supp, unsettled) {
    const r = S.rite;
    if (dt <= 0 || supp || phase() !== 'R3' || isBossDone()) return;
    const from = S.vt - dt;
    if (!(r.lightBy && lightHoldOf(r.lightBy, from))) return;
    r.lightCredit = Math.min(LIGHT_MS, r.lightCredit + dt);
    if (!r.cutLive) return;
    const cutLive = S.solo ? r.cutOn : Boolean(r.cutBy && cutHoldOf(r.cutBy, from));
    if (!cutLive) return;
    const prev = r.cutCredit;
    r.cutCredit = Math.min(CUT_MS, prev + dt);
    if (prev < CUT_MS && r.cutCredit >= CUT_MS && r.readyAt === null) r.readyAt = unsettled ? S.vt : from + (CUT_MS - prev); // a frozen clock starts counting now
  }

  function onHoldCancelled(ch, pid, reason) {
    const r = S.rite;
    if (ch.kind === LIGHT_KIND) {
      if (r.lightBy === pid) { r.lightBy = null; r.lightCredit = 0; r.lightCapAt = null; }
      const lp = player(pid);
      // Overseer r1: a light that ends (cancelled, capped, lapsed, moved off ...) starts a cooldown: no begin / cancel dodge.
      if (lp && !NO_COOLDOWN_REASONS.includes(reason)) lp.lightCdUntil = S.vt + LIGHT_COOLDOWN_MS;
    } else if (ch.kind === CUT_KIND) {
      // A cut the player let go of on purpose is an abandon (no penalty); any other loss while committed is a break (riteCheck).
      if (r.cutBy === pid && r.cutLive && VOLUNTARY_CANCEL.includes(reason)) abandonCut('released');
    }
  }

  // Everything the win needs, EXCEPT the cure. Evaluated at receipt of the later of cure tap / cut finish.
  function riteReady() {
    const r = S.rite;
    const c = r.cutBy ? player(r.cutBy) : null;
    if (!r.cutLive || !c || !isAble(c) || c.nodeId !== NOOSE_NODE) return false;
    if (r.cutCredit < CUT_MS || r.lightCredit < LIGHT_MS) return false;
    if (!(r.lightBy && lightHoldOf(r.lightBy))) return false;
    if (S.solo ? !r.cutOn : !cutHoldOf(c.id)) return false;
    return kit.rosterStatus().settled;
  }

  function cureOk() {
    if (S.solo) return true;
    const r = S.rite;
    const P = S.poss.id ? player(S.poss.id) : null;
    const u = r.cureBy ? player(r.cureBy) : null;
    if (!P || !isAble(P) || P.nodeId !== NOOSE_NODE) return false;
    if (!u || !isAble(u) || u.id === P.id || u.nodeId !== P.nodeId) return false;
    if (S.players.size >= 3 && (u.id === r.cutBy || u.id === r.lightBy)) return false; // a THIRD seat cures (no passive carry)
    if (r.cureAt === null || r.finishAt === null) return false;
    return Math.abs(r.cureAt - r.finishAt) <= CURE_WINDOW_MS;
  }

  function winNow(pid) {
    S.boss.damageTaken += STRIKE_DAMAGE; // the rite contributes base 20 through the same ledger, once, then wins
    S.boss.hp = Math.max(0, S.boss.hp - STRIKE_DAMAGE);
    S.boss.banished = true;
    S.boss.banishedBy = pid;
    S.boss.banishedAt = S.vt;
    damageWindow.clear(S.boss);
    S.boss.outcome = CUT_DOWN_OUTCOME;
    S.boss.completedAt = S.vt;
    S.poss.id = null;
    log('HANGED_CUT_DOWN', { playerId: pid, nodeId: NOOSE_NODE, outcome: CUT_DOWN_OUTCOME });
  }

  // ------------------------------------------------------------ whispers (private, to the possessed seat only)
  // Content, targets and timing come ONLY from seed, matchNonce, round, beat and the public roster. Always false when issued.
  // false-noose: the noose hangs somewhere it does not. fake-voice: a teammate calls from a node they are NOT at.
  // Every kind draws the same number of ints, so the stream never shifts.
  function makeWhisper(rng, viewerId, id) {
    const kind = WHISPER_KINDS[rng.int(WHISPER_KINDS.length)];
    const others = playersSorted().map((p) => p.id).filter((x) => x !== viewerId);
    const who = others.length ? others[rng.int(others.length)] : null;
    const label = WHISPER_LABELS[rng.int(WHISPER_LABELS.length)];
    const avoid = kind === 'false-noose' ? NOOSE_NODE : kind === 'fake-voice' && who !== null ? player(who).nodeId : null;
    const nodes = PLAYABLE_NODES.filter((n) => n !== avoid);
    const node = nodes[rng.int(nodes.length)];
    return {
      id, viewerId, kind,
      claimNodeId: kind === 'false-name' ? null : node,
      claimPlayerId: kind === 'fake-voice' ? who : null,
      label: kind === 'false-name' ? label : null,
      issuedAt: S.vt, expiresAt: S.vt + WHISPER_SHOW_MS,
    };
  }

  const whisperRng = (round, beat) => createMulberry32(S.opts.seed, (S.opts.matchNonce + Math.imul(round * 131 + beat, 7919) + 104729) | 0);

  function pruneWhispers() { S.whispers = S.whispers.filter((w) => w.expiresAt > S.vt && S.players.has(w.viewerId)); }

  function issueWhispers(round, beat, quota) {
    pruneWhispers();
    const rng = whisperRng(round, beat);
    const P = S.poss.id ? player(S.poss.id) : null;
    const n = publicAble(P) ? quota : 0; // PUBLIC state only: never the private tracking state
    for (let k = 0; k < n; k += 1) {
      const w = makeWhisper(rng, P.id, `whisper-r${round}-b${beat}-${k}`);
      S.whispers.push(w);
      plog('whisper-issued', { id: w.id, viewerId: P.id, kind: w.kind, claimNodeId: w.claimNodeId, claimPlayerId: w.claimPlayerId, label: w.label });
    }
    log('GHOST_WHISPERS', { beat, whispers: n });
    return n;
  }

  // ------------------------------------------------------------ shadows
  function spawnShadow(fast = false) {
    const nodes = SPAWN_CYCLE.filter((id) => S.graph.get(id) && !S.graph.get(id).forbidden);
    const nodeId = nodes[S.spawnCursor % nodes.length];
    S.spawnCursor += 1;
    S.shadowSerial += 1; // public spawn serial, independent of every private draw
    const k = S.shadowSerial - 1;
    const e = {
      id: `shadow-${S.shadowSerial}`, serial: S.shadowSerial, nodeId, health: SHADOW_HEALTH, spawnedAt: S.vt,
      // staggered beats (r1 lesson): the offsets come from the public serial only
      nextMoveAt: S.vt + SHADOW_MOVE_EVERY_MS + (k % SHADOW_MOVE_STAGGER_SLOTS) * SHADOW_MOVE_STAGGER_MS,
      // R3 shadows (overseer r1) attack sooner: first check at spawn + 1500 + ((serial-1) mod 6) x 700; R1 / R2 keep the shared rule.
      nextAtkAt: fast
        ? S.vt + SHADOW_FAST_FIRST_MS + (k % SHADOW_FAST_STAGGER_SLOTS) * SHADOW_FAST_STAGGER_MS
        : S.vt + SHADOW_ATTACK_EVERY_MS + (k % SHADOW_ATTACK_STAGGER_SLOTS) * SHADOW_ATTACK_STAGGER_MS,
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
  function dropAttacksAimedAt(pid, reason) {
    for (const a of S.attacks.slice()) if (a.targetId === pid) dropAttack(a, reason);
  }

  // Only a seat in a committed cut is never a valid target (the brute re-board lesson). The light hold grants no immunity: a hit
  // on a light holder deals damage only and never cancels the light (see damage()).
  function nearestTargets(fromNode, maxHops, includeCutter) {
    const d = distMap(fromNode);
    return playersSorted().filter(isTargetable).filter((p) => includeCutter || !isCutter(p.id))
      .map((p) => ({ p, dist: d.has(p.nodeId) ? d.get(p.nodeId) : Infinity }))
      .filter((x) => x.dist <= maxHops)
      .sort((a, b) => (a.dist - b.dist) || cmpStr(a.p.nodeId, b.p.nodeId) || cmpStr(a.p.id, b.p.id));
  }

  function moveShadow(e) {
    const near = nearestTargets(e.nodeId, Infinity, true);
    if (!near.length || near[0].dist === 0) return;
    const toTarget = distMap(near[0].p.nodeId);
    const here = toTarget.get(e.nodeId);
    const hopsTo = S.graph.get(e.nodeId).connections.filter((n) => S.graph.get(n) && !S.graph.get(n).forbidden && !blockedEdge(e.nodeId, n))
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

  // Tracking-blip rule: an OPEN tell still lands on its locked node while the hero is connected and living; only the 2500 ms
  // tracking immunity (or a disconnect / down / a started hold) drops it.
  function resolveDueAttacks() {
    for (const a of S.attacks.slice().sort((x, y) => (x.hitAt - y.hitAt) || cmpStr(x.id, y.id))) {
      if (!S.attacks.includes(a)) continue;
      const lash = a.creatureId === LASH_CREATURE;
      const e = lash ? null : shadowById(a.creatureId);
      const t = player(a.targetId);
      if (a.gen !== S.stopGeneration) dropAttack(a, 'stop-generation');
      else if (lash ? isBossDone() : !e) dropAttack(a, 'enemy-dead');
      else if (!t || !t.connected || t.downed || t.trackingImmune) dropAttack(a, 'target-incapacitated');
      else if (isCutter(t.id)) dropAttack(a, 'target-cutting');
      else if (S.vt >= a.hitAt) {
        S.attacks.splice(S.attacks.indexOf(a), 1);
        // The lash reaches the whole house (no range), but a hero who left the locked node is missed. A shadow needs reach <= 1.
        if (t.nodeId === a.lockedNode && (lash || hops(e.nodeId, t.nodeId) <= 1)) {
          log('attack-resolved', { id: a.id, creatureId: a.creatureId, targetId: t.id, outcome: 'hit' });
          damage(t.id, lash ? LASH_DAMAGE : SHADOW_DAMAGE, lash ? 'noose-lash' : 'shadow-attack');
        } else {
          log('attack-resolved', { id: a.id, creatureId: a.creatureId, targetId: t.id, outcome: 'missed' });
        }
      }
      if (!PLAY.includes(phase())) return;
    }
  }

  // The noose lash (overseer r1): the ghost herself lashes out from R3 entry, through the descent and the rite. Staggered, public
  // tell (1500 ms), 20 damage, aimed at any able non-cutter, fair share (the seat lashed longest ago, then player id). It follows
  // the tracking-blip rule like every tell. A suppressed ghost does not lash.
  function startLash() {
    const L = S.lash;
    const pool = playersSorted().filter(isTargetable).filter((p) => !isCutter(p.id));
    if (!pool.length) return; // nobody valid: skipped
    const t = pool.slice().sort((a, b) => ((L.last[a.id] || 0) - (L.last[b.id] || 0)) || cmpStr(a.id, b.id))[0];
    L.n += 1;
    L.last[t.id] = L.n;
    const atk = { id: `atk-${++S.atkN}`, creatureId: LASH_CREATURE, targetId: t.id, lockedNode: t.nodeId, startedAt: S.vt, hitAt: S.vt + LASH_TELL_MS, gen: S.stopGeneration };
    S.attacks.push(atk);
    log('attack-started', { id: atk.id, creatureId: LASH_CREATURE, targetId: t.id, hitInMs: LASH_TELL_MS });
  }

  function scheduleLash() {
    const L = S.lash;
    if (phase() !== 'R3' || isBossDone() || L.nextAt === null || isSuppressed() || S.vt < L.nextAt) return;
    L.nextAt = S.vt + lashEveryMs(); // never caught up
    startLash();
  }

  // While the rope is still coming down the shadows refill every 15 s (a missed refill is never caught up, suppression skips it).
  function refillDescent() {
    if (phase() !== 'R3' || isBossDone() || S.lowered || S.nextRefillAt === null || S.vt < S.nextRefillAt) return;
    S.nextRefillAt += REFILL_DESCENT_MS;
    while (S.nextRefillAt <= S.vt) S.nextRefillAt += REFILL_DESCENT_MS;
    if (isSuppressed()) return;
    let n = 0;
    while (S.shadows.length < shadowCap()) { spawnShadow(true); n += 1; }
    if (n) log('shadows-refilled', { count: n, during: 'descent' });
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

  // ------------------------------------------------------------ damage / down / revive
  function damage(pid, amount, source) {
    const p = player(pid);
    if (!p || p.downed || !isPlay() || !Number.isInteger(amount) || amount <= 0) return false;
    p.hp = Math.max(0, p.hp - soak(p, amount));
    log('hit', { playerId: pid, source });
    // Positive HP damage interrupts the actor's channel, EXCEPT the light hold: being hit deals damage only (overseer r1).
    const own = S.holds.get(pid);
    if (!(own && own.kind === LIGHT_KIND)) cancelHold(pid, 'bearer-damaged');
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

  // ------------------------------------------------------------ ghost damage ledger, suppression, beats
  // A stun (overseer r1) freezes the lash and the shadows for the whole suppression (open tells drop NOW, inside the command; their
  // schedules stand still, see advancePlayStep) and shortens the remaining descent by 10 s, never below 0. Credit for the rite does
  // not accrue while she is suppressed (no stun carry): the stun buys time and a shorter rope, nothing more.
  function suppressGhost(by) {
    S.whispers = []; // her voice falters: every whisper currently shown disappears
    for (const a of S.attacks.slice()) dropAttack(a, 'suppressed');
    let shortenedMs = 0;
    if (!S.lowered && S.descentAt !== null) {
      const before = S.descentAt;
      S.descentAt = Math.max(S.vt, S.descentAt - STUN_SHORTEN_MS);
      shortenedMs = before - S.descentAt;
      if (S.descentAt <= S.vt) { S.lowered = true; log('NOOSE_LOWERED', { tier: S.rite.tier, by: 'stun' }); }
    }
    log('hanged-suppressed', { by, durationMs: SUPPRESSED_DURATION_MS, shortenedMs });
  }

  function expireSuppression() {
    if (damageWindow.recover(S.boss, S.vt, S.boss)) {
      S.boss.recoveries += 1;
      log('hanged-recovered', { recoveries: S.boss.recoveries });
    }
  }

  function beat() {
    if (phase() !== 'R3' || S.nextBeatAt === null || S.vt < S.nextBeatAt || isBossDone()) return;
    S.nextBeatAt += BEAT_MS;
    while (S.nextBeatAt <= S.vt) S.nextBeatAt += BEAT_MS; // a missed beat is never caught up
    if (isSuppressed()) { log('hanged-beat-skipped', { reason: 'suppressed' }); return; }
    S.rd.beat += 1;
    while (S.shadows.length < shadowCap()) spawnShadow(true); // refill, never accumulate
    issueWhispers(3, S.rd.beat, 1 + S.rite.tier);
  }

  // ------------------------------------------------------------ holds / channels
  // The kit cancels holds itself on a safety stop. Local round and terminal transitions use the same order.
  function cancelChannels(reason) {
    kit.cancelAllHolds(reason);
    cancelChannelExtras(reason);
  }

  function cancelChannelExtras(reason) {
    for (const r of S.revives.slice().sort((x, y) => cmpStr(x.reviverId, y.reviverId))) {
      log('revive-cancelled', { reviverId: r.reviverId, targetId: r.targetId, reason: reason || 'channels-cancelled' });
    }
    S.revives = [];
    const frozen = STOP_REASONS.includes(reason);
    if (frozen) {
      // No penalty from stop cleanup: the whole attempt falls back, everybody re-holds on resume.
      const r = S.rite;
      r.lightBy = null;
      r.lightCredit = 0;
      if (r.armedBy || r.cutLive || r.cutBy) newAttempt();
    } else {
      if (S.attacks.length) log('attacks-cancelled', { reason: reason || 'channels-cancelled', count: S.attacks.length });
      S.attacks = [];
    }
    if (reason) log('channels-cancelled', { reason });
  }

  function validateChannels() {
    const ph = phase();
    const r = S.rite;
    for (const ch of holdsOrdered()) {
      const p = player(ch.playerId);
      let good = Boolean(p && isAble(p) && PLAY.includes(ph) && !isBossDone() && p.nodeId === ch.nodeId && liveAt(ch, S.vt));
      if (good && ch.kind === LIGHT_KIND) good = ph === 'R3' && ch.nodeId === NOOSE_NODE && S.lowered && r.lightBy === ch.playerId;
      else if (good && ch.kind === CUT_KIND) good = ph === 'R3' && ch.nodeId === NOOSE_NODE && S.lowered && r.cutLive && r.cutBy === ch.playerId && !isPossessed(ch.playerId);
      else if (good) good = false;
      if (!good) cancelHold(ch.playerId, 'invalidated');
    }
    riteCheck();
    S.revives = S.revives.filter((rv) => {
      const good = reviveValid(rv);
      if (!good) log('revive-cancelled', { reviverId: rv.reviverId, targetId: rv.targetId, reason: 'invalidated' });
      return good;
    });
  }

  // An explicit channel id is required, including for the solo cut finish.
  function requireOwnHold(pid, kind, cmd) {
    if (typeof cmd.channelId !== 'string' || !cmd.channelId) return { err: fail('INVALID_COMMAND', 'channelId required') };
    return kit.requireHold(pid, kind, cmd);
  }

  // ------------------------------------------------------------ judgement / terminal
  function failRun(reason) {
    const ph = phase();
    if (!PLAY.includes(ph)) return;
    const outcome = reason === 'recovered-x3' ? RECOVERED_X3_OUTCOME
      : reason === 'tier-max' ? RETURNED_OUTCOME
        : reason === 'insufficient-roster' ? INSUFFICIENT_ROSTER_OUTCOME
          : reason === 'round-time-up' ? ROUND_TIME_UP_OUTCOME : PARTY_WIPED_OUTCOME;
    S.boss.outcome = outcome;
    S.boss.completedAt = S.vt;
    S.camp = CAMP.failCampaign(S.camp, S.rep.fail[ph], { failed: true, reason }, S.real);
    S.roundDeadlineAt = null;
    cancelChannels('failed');
    log('failed', { outcome, reason });
  }

  // The loss verdict, reached only through kit.judge (never judged frozen / empty). Order after the round timeout:
  // PARTY_WIPED, INSUFFICIENT_ROSTER, scenario loss (HANGED_RECOVERED_X3, then HANGED_RETURNED), then any win.
  function judgeRun(ph, roster) {
    if (!roster.living) { failRun('party-wiped'); return; }
    if (S.quotas && roster.size < S.quotas.minRetained) { failRun('insufficient-roster'); return; }
    judgeScenarioLoss();
  }

  // A seat past grace but not yet expired: only an independent scenario loss may resolve here. A roster loss (nobody living, or
  // too few settled seats) is owned by the expiry batch, which ranks PARTY_WIPED and INSUFFICIENT_ROSTER above these.
  function judgeUnsettled(ph, roster) {
    if (roster.living === 0 || (!S.solo && S.quotas && roster.size - roster.unsettled.length < S.quotas.minRetained)) return;
    judgeScenarioLoss();
  }

  function judgeScenarioLoss() {
    if (S.boss.recoveries >= RECOVERY_LOSS) failRun('recovered-x3');
    else if (S.rite.lost === 'tier-max') failRun('tier-max');
  }

  // ------------------------------------------------------------ rounds
  function beginRound(round) {
    S.roundDeadlineAt = S.vt + ROUND_LIMIT_MS;
    S.rd = freshRound();
    S.shadows = [];
    S.attacks = [];
    S.whispers = [];
    S.rite = freshRite();
    S.poss = { id: null };
    S.descentAt = null;
    S.lowered = false;
    S.nextRefillAt = null;
    S.lash = { nextAt: null, n: 0, last: {} };
    damageWindow.clear(S.boss);
    S.spawnCursor = 0;
    S.nextBeatAt = null;
    for (const p of playersSorted()) { p.strikeAt = null; p.lastPoseAt = null; p.movingSample = false; p.lightCdUntil = null; }
    if (round === 1) {
      for (let i = 0; i < R1_SHADOW_COUNT; i += 1) spawnShadow();
    } else if (round === 2) {
      S.rd.wave = 1;
      for (let i = 0; i < SHADOWS_PER_WAVE; i += 1) spawnShadow();
    } else {
      for (let i = 0; i < shadowBase(); i += 1) spawnShadow(true);
      S.nextBeatAt = S.vt + BEAT_MS;
      S.descentAt = S.vt + descentMs();
      S.nextRefillAt = S.vt + REFILL_DESCENT_MS;
      S.lash.nextAt = S.vt + LASH_FIRST_MS;
      possess();
      log('hanged-finale-ready', {
        nooseNode: NOOSE_NODE, doorBlocked: [HALL_NODE, NOOSE_NODE], lightMs: LIGHT_MS, cutMs: CUT_MS, descentMs: descentMs(),
      });
    }
  }

  function reportClear(round) {
    S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep[`R${round}`], { complete: true }, S.real);
    S.breatherElapsed = 0;
    cancelChannels('round-cleared');
    S.shadows = [];
    S.whispers = [];
    damageWindow.clear(S.boss);
    S.rite = freshRite();
    S.poss = { id: null };
    S.roundDeadlineAt = null;
    S.nextBeatAt = null;
    S.descentAt = null;
    S.lowered = false;
    S.nextRefillAt = null;
    S.lash = { nextAt: null, n: 0, last: {} };
    for (const p of playersSorted()) {
      p.lightCdUntil = null;
      p.hp = PLAYER_HP;
      p.sanity = PLAYER_SANITY;
      p.downed = false;
      // Keep the phone's physical node across the breather and the next round.
      p.strikeAt = null;
      p.lastPoseAt = null;
      p.movingSample = false;
    }
    log('round-cleared', { round });
  }

  function checkProgress() {
    // A command (a cancel, a move) can end the run without any seat change: the break at the last tier is judged here.
    if (S.rite.lost && PLAY.includes(phase())) kit.judge();
    const ph = phase();
    if (!PLAY.includes(ph) || !kit.canScheduleActions()) return;
    ensurePossession();
    if (ph === 'R1') {
      if (S.shadows.length === 0) reportClear(1);
    } else if (ph === 'R2') {
      if (S.rd.wave === 1 && S.shadows.length === 0) {
        S.rd.wave = 2;
        for (let i = 0; i < SHADOWS_PER_WAVE; i += 1) spawnShadow();
        S.rd.beat += 1;
        if (!S.solo && S.N > 1) { // the possession drill: one possessed seat, one real whisper, cured by touch
          possess();
          issueWhispers(2, S.rd.beat, 1);
        }
        S.rd.whisperSent = true;
      }
      if (S.rd.wave === 2 && S.shadows.length === 0 && S.rd.whisperSent && (S.solo || S.rd.cured)) reportClear(2);
    } else if (ph === 'R3') {
      // The win is judged once the roster settles: both taps are on record but the win was refused while a seat was unsettled.
      const w = S.rite;
      if (!S.boss.banished && w.cutBy && w.cureAt !== null && w.finishAt !== null && riteReady() && cureOk()) winNow(w.cutBy);
      if (S.boss.banished) {
        S.boss.outcome = CUT_DOWN_OUTCOME;
        if (S.boss.completedAt === null) S.boss.completedAt = S.vt;
        S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep.R3, { complete: true }, S.real);
        S.camp = CAMP.finishDebrief(S.camp, S.real);
        S.roundDeadlineAt = null;
        cancelChannels('complete');
        log('complete', { outcome: CUT_DOWN_OUTCOME });
      }
    }
    // The kit calls progress after the last seat change and its loss verdict.
    if (!kit.canScheduleActions()) return;
    beat();
    refillDescent();
    scheduleShadows();
    scheduleLash();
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
    // The frozen state that HELD ACROSS the interval (the kit splits the step at the grace crossing and at suppressedUntil).
    const supp = phase() === 'R3' && isSuppressed();
    const unsettled = phase() === 'R3' && rosterFrozenNow();
    kit.stepClock(dt);
    if (supp || unsettled) pauseRiteClocks(dt);
    if (supp) freezeEnemyClocks(dt);
    bankCredit(dt, supp, unsettled); // credit for the interval just elapsed, before anything changes at its end
    if (!PLAY.includes(phase())) return;
    if (S.roundDeadlineAt !== null && S.vt >= S.roundDeadlineAt) { failRun('round-time-up'); return; } // phase timeout first
    kit.expireHolds();
    expireSuppression();
    // Settle all simultaneous hits and revives before judging losses and then objective progress.
    kit.batch(() => {
      const r = S.rite;
      if (phase() === 'R3' && !S.lowered && S.descentAt !== null && S.vt >= S.descentAt) {
        S.lowered = true;
        log('NOOSE_LOWERED', { tier: r.tier });
      }
      if (r.armedBy && !r.cutLive && r.armedAt !== null && S.vt >= r.armedAt + ARM_MS) {
        newAttempt();
        log('NOOSE_DISARMED', { reason: 'idle' });
      }
      if (r.lightBy && r.lightCapAt !== null && S.vt >= r.lightCapAt) cancelHold(r.lightBy, 'light-cap'); // must be re-lit
      if (r.cutLive && r.readyAt !== null && S.vt >= r.readyAt + CUT_READY_MS) breakRite('cut-overheld');
      activateDueTrackingImmunities();
      resolveDueAttacks();
      completeRevives();
    });
  }

  // Every rite deadline moves with the clock while it is frozen (unsettled roster, suppressed ghost): nothing ages, nothing fires.
  function pauseRiteClocks(dt) {
    const r = S.rite;
    for (const k of ['armedAt', 'readyAt', 'cureAt', 'finishAt', 'lightCapAt']) if (r[k] !== null) r[k] += dt;
  }

  function freezeEnemyClocks(dt) {
    for (const e of S.shadows) { e.nextMoveAt += dt; e.nextAtkAt += dt; }
    if (S.lash.nextAt !== null) S.lash.nextAt += dt;
  }

  function timers({ edge, future }) {
    const action = kit.canScheduleActions() ? edge : future;
    for (const p of S.players.values()) {
      if (p.trackingState !== 'tracking' && !p.trackingImmune && p.trackingLostAtVt !== null) edge(p.trackingLostAtVt + S.trackingImmunityDelayMs);
    }
    if (S.roundDeadlineAt !== null) edge(S.roundDeadlineAt);
    if (S.boss.suppressedUntil !== null) edge(S.boss.suppressedUntil);
    const r = S.rite;
    const frozen = riteFrozen(); // rite deadlines and enemy schedules stand still: they are not events while frozen
    const suppressed = phase() === 'R3' && isSuppressed();
    if (phase() === 'R3' && !S.lowered && S.descentAt !== null) edge(S.descentAt);
    if (!frozen) {
      if (r.armedBy && !r.cutLive && r.armedAt !== null) edge(r.armedAt + ARM_MS);
      if (r.cutLive && r.readyAt !== null) edge(r.readyAt + CUT_READY_MS);
      if (r.lightBy && r.lightCapAt !== null) edge(r.lightCapAt);
    }
    for (const rv of S.revives) edge(rv.completeAt);
    for (const a of S.attacks) edge(a.hitAt);
    if (!suppressed) {
      for (const e of S.shadows) { action(e.nextMoveAt); action(e.nextAtkAt); }
      if (phase() === 'R3' && !isBossDone() && S.lash.nextAt !== null) action(S.lash.nextAt);
    }
    if (phase() === 'R3' && !isBossDone() && !S.lowered && S.nextRefillAt !== null) action(S.nextRefillAt);
    if (phase() === 'R3' && !isBossDone() && S.nextBeatAt !== null) action(S.nextBeatAt);
  }

  // A safety resume re-announces the same targets for the full tell. A host reconnect simply thaws the clock.
  function retelegraph() {
    kit.retelegraph(S.attacks, (a) => (a.creatureId === LASH_CREATURE ? LASH_TELL_MS : SHADOW_TELL_MS));
    if (S.attacks.length) log('attacks-retelegraphed', { count: S.attacks.length });
  }

  // ------------------------------------------------------------ roster / connection / seat expiry
  function afterJoin(id) {
    S.boss.maxHp = soloHard() ? BOSS_HP_SOLO : BOSS_HP_PARTY;
    S.boss.hp = S.boss.maxHp;
    return { playerId: id, nodeId: 'hall', soloHard: soloHard(), soloNotice: soloHard() ? 'solo: hard' : null };
  }

  function onConnectionChanged({ player: p, connected, hostDrop }) {
    p.lastPoseAt = null;
    p.movingSample = false;
    if (connected || hostDrop) return; // the host's loss freezes even a revive targeting that host
    for (const r of S.revives.filter((x) => x.targetId === p.id)) log('revive-cancelled', { reviverId: r.reviverId, targetId: p.id, reason: 'target-disconnected' });
    S.revives = S.revives.filter((r) => r.targetId !== p.id);
    dropAttacksAimedAt(p.id, 'target-disconnected');
  }

  // Cleanup for ONE expiring (disconnected) seat. The kit deletes the seat, promotes the host once and judges ONCE after the batch.
  function releaseSeat(p) {
    cancelHold(p.id, 'seat-expired');
    cancelRevivesBy(p.id, 'seat-expired');
    S.revives = S.revives.filter((r) => r.targetId !== p.id);
    S.whispers = S.whispers.filter((w) => w.viewerId !== p.id);
    dropAttacksAimedAt(p.id, 'seat-expired');
    if (S.poss.id === p.id) S.poss.id = null; // the ghost picks again (ensurePossession) once the batch settles
    if (S.rite.cureBy === p.id) { S.rite.cureBy = null; S.rite.cureAt = null; }
  }

  const expireSeat = (pid, real) => expireSeats([pid], real);

  // ------------------------------------------------------------ commands
  function startHold(pid, kind, nodeId, durationMs) {
    const { ch, err } = newHold(pid, kind, nodeId, durationMs);
    if (err) return { err };
    return { ch };
  }

  function strikeGhost(pid, p, dmg) {
    if (phase() !== 'R3') return fail('WRONG_PHASE', 'the hanged ghost can only be struck in R3');
    if (isBossDone()) return fail('ALREADY_COMPLETED', 'she is already cut down');
    if (hops(p.nodeId, GHOST_NODE) > STRIKE_RANGE_HOPS) return fail('OUT_OF_RANGE', 'too far from her');
    if (isSuppressed()) return fail('HANGED_SUPPRESSED', 'she is suppressed; damage is rejected');
    S.boss.damageTaken += dmg; // vestigial HP: tracked, never lethal, never the win
    S.boss.hp = Math.max(0, S.boss.hp - dmg);
    const { crossed: suppressedNow } = damageWindow.record(S.boss, S.vt, pid, dmg, {
      threshold: SUPPRESS_DAMAGE, windowMs: SUPPRESS_WINDOW_MS, durationMs: SUPPRESSED_DURATION_MS,
    });
    if (suppressedNow) suppressGhost(pid);
    p.strikeAt = S.vt;
    log('hanged-struck', { playerId: pid, suppressed: isSuppressed() });
    return ok({ targetId: 'hanged', damage: dmg, suppressedNow, suppressed: isSuppressed() });
  }

  function strikeShadow(pid, p, tid, dmg) {
    const ph = phase();
    if (!PLAY.includes(ph)) return fail('WRONG_PHASE', 'no shadows to strike right now');
    const e = shadowById(tid);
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
  function ritePrecheck(cmd) {
    if (phase() !== 'R3') return fail('WRONG_PHASE', 'the noose is worked in R3');
    if (typeof cmd.attemptId !== 'string' || !cmd.attemptId.trim()) return fail('INVALID_COMMAND', 'attemptId required');
    if (cmd.attemptId !== riteId()) return fail('STALE_ATTEMPT', 'this attempt has ended');
    if (isBossDone()) return fail('ALREADY_COMPLETED', 'she is already cut down');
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
    const blocked = () => fail('RITUAL_BLOCKED', 'the rope has not given');
    const r = S.rite;
    const busyErr = () => fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
    const outOfReach = () => (S.lowered ? null : fail('NOOSE_OUT_OF_REACH', 'the rope hangs out of reach'));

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
        S.solo = n === 1;
        S.quotas = quotasFor(n);
        S.boss.maxHp = S.solo ? BOSS_HP_SOLO : BOSS_HP_PARTY;
        S.boss.hp = S.boss.maxHp;
        S.camp = CAMP.createCampaign(DEFINITION_ID, 'PROGRESSIVE', {
          runId: `hanged-${S.opts.roomId}-${S.opts.seed}`,
          hostActorId: S.host,
          layoutId: S.opts.roomId,
          partyAtStart: playersSorted().map((x) => x.id),
          seed: S.opts.seed,
          now: S.real,
        });
        log('begin', { scenarioId: SCENARIO_ID, players: n, bossHpMax: S.boss.maxHp, solo: S.solo, roles: S.quotas.roles, minRetained: S.quotas.minRetained });
        return ok({
          phase: phase(), bossHpMax: S.boss.maxHp, soloHard: S.solo, soloNotice: S.solo ? 'solo: hard' : null,
          quotas: clone(S.quotas), roundLimitMs: ROUND_LIMIT_MS, descentMs: descentMs(),
        });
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
        if (blockedEdge(p.nodeId, target.id)) return fail('DOOR_BLOCKED', 'the hanged ghost blocks the Hall door');
        cancelHold(pid, 'bearer-moved'); // leaving an anchor interrupts the channel
        cancelRevivesBy(pid, 'bearer-moved');
        p.nodeId = target.id;
        p.movingSample = false;
        log('player-moved', { playerId: pid, nodeId: target.id });
        return ok({ nodeId: target.id });
      }
      case 'pickupItem':
      case 'dropItem': {
        // This haunt stages no items: every probe answers the same generic code (never reveals anything).
        const d = needAct(); if (d) return d;
        if (isBusy(pid)) return busyErr();
        return fail('ITEM_UNAVAILABLE', 'that item is not available here');
      }
      case 'reportMotion': {
        // Trusted pose-derived stillness only (never a client total): one boolean per pose sample. Steady-light approximation.
        if (typeof cmd.isStill !== 'boolean') return fail('INVALID_COMMAND', 'isStill boolean required');
        if (cmd.isStill) p.movingSample = false;
        else {
          const prev = p.movingSample && p.lastPoseAt !== null && S.vt - p.lastPoseAt <= POSE_GAP_MS ? 1 : 0;
          p.movingSample = true;
          if (prev + 1 >= CIRCLE_BREAK_SAMPLES && isLit(pid)) {
            cancelHold(pid, 'unsteady-light');
            p.movingSample = false;
          }
        }
        p.lastPoseAt = S.vt;
        return ok({});
      }
      case 'tapNoose': {
        const d = needAct(); if (d) return d;
        const e = ritePrecheck(cmd); if (e) return e;
        const o = outOfReach(); if (o) return o;
        // Solo: the free hand taps while the other hand holds the light.
        if (isBusy(pid) && !(S.solo && isLit(pid))) return busyErr();
        if (p.nodeId !== NOOSE_NODE) return fail('WRONG_NODE', `tap the noose at ${NOOSE_NODE}`);
        if (isPossessed(pid)) return fail('POSSESSED', 'the possessed cannot touch the rope');
        if (r.armedBy || r.cutLive) return blocked();
        r.armedBy = pid;
        r.armedAt = S.vt;
        log('NOOSE_TAPPED', { playerId: pid, attemptId: riteId() });
        return ok({ attemptId: riteId(), armedForMs: ARM_MS });
      }
      case 'beginLight': {
        const d = needAct(); if (d) return d;
        const e = ritePrecheck(cmd); if (e) return e;
        const o = outOfReach(); if (o) return o;
        if (isBusy(pid)) return busyErr();
        if (p.nodeId !== NOOSE_NODE) return fail('WRONG_NODE', `hold the light at ${NOOSE_NODE}`);
        if (p.lightCdUntil !== null && S.vt < p.lightCdUntil) {
          return fail('LIGHT_COOLDOWN', `the light needs ${p.lightCdUntil - S.vt} ms before it can be lit again`);
        }
        if (lightLive(S.vt)) return blocked();
        const h = startHold(pid, LIGHT_KIND, NOOSE_NODE, LIGHT_MS);
        if (h.err) return h.err;
        r.lightBy = pid;
        r.lightCredit = 0;
        r.lightCapAt = S.vt + LIGHT_HOLD_CAP_MS;
        p.movingSample = false; // only samples at/after the hold start count toward an unsteady light
        log('light-started', { playerId: pid, attemptId: riteId() });
        return ok(holdResult(h.ch, { attemptId: riteId(), creditMs: 0, durationMs: LIGHT_MS }));
      }
      case 'beginCut': {
        const d = needAct(); if (d) return d;
        const e = ritePrecheck(cmd); if (e) return e;
        const o = outOfReach(); if (o) return o;
        if (S.solo) {
          if (p.nodeId !== NOOSE_NODE) return fail('WRONG_NODE', `cut the noose at ${NOOSE_NODE}`);
          const lh = lightHoldOf(pid);
          if (r.armedBy !== pid || r.cutLive || !lh || r.lightBy !== pid) { plog('cut-blocked', { playerId: pid }); return blocked(); }
          r.cutLive = true;
          r.cutBy = pid;
          r.cutOn = true;
          r.cutCredit = 0;
          r.readyAt = null;
          r.armedBy = null;
          r.armedAt = null;
          log('cut-started', { playerId: pid, attemptId: riteId() });
          return ok({ attemptId: riteId(), channelId: lh.id, kind: LIGHT_KIND, durationMs: CUT_MS, creditMs: 0, cutting: true });
        }
        if (isBusy(pid)) return busyErr();
        if (p.nodeId !== NOOSE_NODE) return fail('WRONG_NODE', `cut the noose at ${NOOSE_NODE}`);
        if (isPossessed(pid)) return fail('POSSESSED', 'the possessed cannot touch the rope');
        if (r.armedBy !== pid || r.cutLive || !lightLive(S.vt) || r.lightBy === pid) { plog('cut-blocked', { playerId: pid }); return blocked(); }
        const h = startHold(pid, CUT_KIND, NOOSE_NODE, CUT_MS);
        if (h.err) return h.err;
        r.cutLive = true;
        r.cutBy = pid;
        r.cutCredit = 0;
        r.readyAt = null;
        r.armedBy = null;
        r.armedAt = null;
        p.movingSample = false;
        log('cut-started', { playerId: pid, attemptId: riteId() });
        return ok(holdResult(h.ch, { attemptId: riteId(), creditMs: 0, durationMs: CUT_MS }));
      }
      case 'cure': {
        const d = needAct(); if (d) return d;
        if (ph !== 'R2' && ph !== 'R3') return fail('WRONG_PHASE', 'the cure is touched in R2 and R3');
        if (typeof cmd.targetId !== 'string' || !cmd.targetId.trim()) return fail('INVALID_COMMAND', 'targetId required');
        if (ph === 'R3') { const e = ritePrecheck(cmd); if (e) return e; }
        if (S.solo) return fail('NOT_REQUIRED', 'solo: nobody is possessed');
        const t = player(cmd.targetId.trim());
        if (!t || S.poss.id !== t.id) return fail('NOT_POSSESSED', 'that seat is not possessed');
        if (t.id === pid) return fail('POSSESSED', 'the possessed cannot cure themselves');
        if (S.revives.some((x) => x.reviverId === pid)) return busyErr(); // a revive is a channel; holds are free-hand
        if (p.nodeId !== t.nodeId) return fail('WRONG_NODE', 'touch the possessed seat where they stand');
        if (ph === 'R2') {
          S.poss.id = null;
          S.rd.cured = true;
          log('CURED', { playerId: t.id, by: pid, drill: true });
          return ok({ cured: true, drill: true, targetId: t.id });
        }
        // 3+ seats: the cure tap comes from a THIRD seat, neither the cutter nor the light holder (the possessed cannot stand idle).
        if (S.players.size >= 3 && (r.cutBy === pid || r.lightBy === pid)) { plog('cure-blocked', { playerId: pid }); return blocked(); }
        r.cureAt = S.vt;
        r.cureBy = pid;
        log('CURE_TAPPED', { playerId: pid, targetId: t.id, attemptId: riteId() });
        if (r.finishAt !== null && riteReady() && cureOk()) {
          winNow(r.cutBy);
          return ok({ completed: true, outcome: CUT_DOWN_OUTCOME, nodeId: NOOSE_NODE });
        }
        return ok({ attemptId: riteId(), tapped: true, windowMs: CURE_WINDOW_MS });
      }
      case 'finishCut': {
        const d = needAct(); if (d) return d;
        const e = ritePrecheck(cmd); if (e) return e;
        const h = requireOwnHold(pid, S.solo ? LIGHT_KIND : CUT_KIND, cmd);
        if (h.err) return h.err;
        // Credit never completes by wall time: >= 3000 cut credit AND >= 5000 light credit with the light still live AT RECEIPT.
        if (r.cutBy !== pid) { plog('cut-blocked', { playerId: pid, cut: r.cutCredit, light: r.lightCredit }); return blocked(); }
        // Roster state, not ritual state: a specific code is fine (and the rite clock stands still meanwhile, so nothing breaks).
        if (!kit.rosterStatus().settled) return fail('ROSTER_UNSETTLED', 'wait for disconnected seats to be reconciled');
        if (!riteReady()) {
          plog('cut-blocked', { playerId: pid, cut: r.cutCredit, light: r.lightCredit });
          return blocked();
        }
        r.finishAt = S.vt;
        if (cureOk()) {
          winNow(pid);
          return ok({ completed: true, outcome: CUT_DOWN_OUTCOME, nodeId: NOOSE_NODE });
        }
        return ok({ attemptId: riteId(), pending: true, windowMs: CURE_WINDOW_MS });
      }
      case 'holdAck': {
        if (S.holds.has(pid) && typeof cmd.channelId !== 'string') return fail('INVALID_COMMAND', 'channelId required');
        if (cmd.cutting !== undefined && typeof cmd.cutting !== 'boolean') return fail('INVALID_COMMAND', 'cutting must be a boolean');
        const res = kit.holdAck(pid, cmd);
        // Solo second hand: the heartbeat reports the cut finger. Lifting it is a voluntary release (no penalty).
        if (res.ok && !res.replayed && S.solo && cmd.cutting === false && r.cutLive && r.cutBy === pid && r.cutOn) abandonCut('finger-lifted');
        return res;
      }
      case 'cancel': {
        if (S.holds.has(pid) && typeof cmd.channelId !== 'string') return fail('INVALID_COMMAND', 'channelId required');
        return kit.cancelCommand(pid, cmd);
      }
      case 'sidestep': {
        const d = needAct(); if (d) return d;
        if (!PLAY.includes(ph)) return fail('WRONG_PHASE', 'sidestep during a round');
        if (isBusy(pid)) return busyErr();
        const aimed = S.attacks.filter((a) => a.targetId === pid && a.gen === S.stopGeneration);
        if (!aimed.length) return fail('NO_CHARGE', 'no shadow attack is aimed at you');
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
        if (isBusy(pid)) return busyErr();
        if (p.strikeAt !== null && S.vt - p.strikeAt < STRIKE_COOLDOWN_MS) return fail('COOLDOWN', 'strike is cooling down');
        const dmg = force(S, cmd.weapon === 'punch' ? PUNCH_DAMAGE : STRIKE_DAMAGE);
        const tid = cmd.targetId.trim();
        return tid === 'hanged' ? strikeGhost(pid, p, dmg) : strikeShadow(pid, p, tid, dmg);
      }
      case 'revive': {
        const d = needAct(); if (d) return d;
        if (!PLAY.includes(ph)) return fail('WRONG_PHASE', 'no revives outside a round');
        if (isBusy(pid)) return busyErr();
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
    const r = S.rite;
    if (isPossessed(pid)) roles.push('possessed');
    if (lightHoldOf(pid)) roles.push('light');
    if (cutHoldOf(pid) || (S.solo && r.cutOn && r.cutBy === pid)) roles.push('cut');
    if (r.armedBy === pid && !r.cutLive) roles.push('armed');
    return roles;
  }

  function ritualView() {
    const r = S.rite;
    const inR3 = S.camp ? activeLogicalPhase() === 'R3' : false;
    return {
      tier: r.tier,
      tierName: TIER_NAMES[r.tier],
      tierMax: TIER_MAX,
      attemptId: riteId(),
      lightMs: LIGHT_MS,
      cutMs: CUT_MS,
      lightCreditMs: r.lightBy ? r.lightCredit : 0,
      cutCreditMs: r.cutLive ? r.cutCredit : 0,
      lightBy: r.lightBy,
      lightCapRemainingMs: r.lightBy && r.lightCapAt !== null ? Math.max(0, r.lightCapAt - S.vt) : null,
      lightCapMs: LIGHT_HOLD_CAP_MS,
      armedBy: r.cutLive ? null : r.armedBy,
      cutBy: r.cutLive ? r.cutBy : null,
      cutLive: r.cutLive,
      cutReadyRemainingMs: r.cutLive && r.readyAt !== null ? Math.max(0, r.readyAt + CUT_READY_MS - S.vt) : null,
      possessedId: S.poss.id,
      cureWindowMs: CURE_WINDOW_MS,
      cureTappedAgoMs: r.cureAt === null ? null : S.vt - r.cureAt,
      door: { edge: [HALL_NODE, NOOSE_NODE], blocked: inR3 && !isBossDone() },
      noose: {
        nodeId: NOOSE_NODE,
        lowered: S.lowered,
        descentRemainingMs: inR3 && !S.lowered && S.descentAt !== null ? Math.max(0, S.descentAt - S.vt) : 0,
      },
    };
  }

  function getSnapshot(pid, opts) {
    const ph = phase();
    const me = pid ? player(pid) : null;
    const myHold = me ? S.holds.get(me.id) || null : null;
    const suppressed = isSuppressed();
    const hold = myHold ? kit.holdView(myHold) : null;
    if (hold && hold.kind === LIGHT_KIND) {
      hold.remainingMs = Math.max(0, LIGHT_MS - S.rite.lightCredit); // self view counts down credited progress
      hold.completeAt = S.vt + hold.remainingMs;
      if (S.solo) hold.cutting = Boolean(S.rite.cutOn);
    } else if (hold && hold.kind === CUT_KIND) {
      hold.remainingMs = Math.max(0, CUT_MS - S.rite.cutCredit);
      hold.completeAt = S.vt + hold.remainingMs;
    }
    const d = me ? distMap(me.nodeId) : null;

    const players = playersSorted().map((p) => ({
      id: p.id, name: p.name, nodeId: p.nodeId, connected: p.connected, downed: p.downed, roles: publicRoles(p.id),
    }));

    const nodes = Array.from(S.graph.values()).map((n) => ({
      id: n.id, label: n.label, tags: n.tags.slice(), forbidden: n.forbidden, connections: n.connections.slice(),
    }));

    const enemies = S.shadows.map((e) => ({ id: e.id, kind: 'shadow', nodeId: e.nodeId, health: e.health, alive: true }));
    const strikeTargets = [];
    if (me && !me.downed && PLAY.includes(ph)) {
      for (const e of S.shadows) if ((d.has(e.nodeId) ? d.get(e.nodeId) : Infinity) <= STRIKE_RANGE_HOPS) strikeTargets.push(e.id);
      if (ph === 'R3' && !suppressed && !isBossDone() && (d.has(GHOST_NODE) ? d.get(GHOST_NODE) : Infinity) <= STRIKE_RANGE_HOPS) strikeTargets.push('hanged');
    }

    const whispers = me
      ? S.whispers.filter((w) => w.viewerId === me.id && w.expiresAt > S.vt).map((w) => ({
        id: w.id, kind: w.kind, claimNodeId: w.claimNodeId, claimPlayerId: w.claimPlayerId, label: w.label,
        remainingMs: w.expiresAt - S.vt,
      }))
      : [];

    const snap = {
      type: 'snapshot',
      scenarioId: SCENARIO_ID,
      at: S.vt,
      stopGeneration: S.stopGeneration,
      round: { id: 'HANGED', scenarioId: SCENARIO_ID, state: ph, complete: TERMINAL.includes(ph) && ph !== 'STOPPED' },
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
        inventory: [],
        nearbyItems: [],
        whispers,
        hold,
        lightCooldownRemainingMs: me.lightCdUntil !== null && S.vt < me.lightCdUntil ? me.lightCdUntil - S.vt : 0,
      } : null,
      players,
      nodes,
      hanged: {
        nodeId: GHOST_NODE,
        hp: S.boss.hp,
        maxHp: S.boss.maxHp,
        hpVestigial: true,
        suppressed,
        suppressedRemainingMs: suppressed ? Math.max(0, S.boss.suppressedUntil - S.vt) : 0,
        suppressionThreshold: SUPPRESS_DAMAGE,
        recoveries: S.boss.recoveries,
        banished: S.boss.banished,
        outcome: S.boss.outcome,
      },
      creature: { species: 'hanged-ghost', nodeId: GHOST_NODE, frozen: true },
      haunt: {
        scenarioId: SCENARIO_ID,
        phase: ph,
        host: S.host,
        hostPaused: S.hostPaused,
        pauseReason: S.hostPaused ? 'host-disconnected' : null,
        minPlayers: MIN_PLAYERS,
        soloHard: soloHard(),
        soloNotice: soloHard() ? 'solo: hard' : null,
        quotas: clone(lobbyQuotas()),
        round: {
          limitMs: ROUND_LIMIT_MS,
          remainingMs: S.roundDeadlineAt === null ? null : Math.max(0, S.roundDeadlineAt - S.vt),
        },
        ritual: ritualView(),
        // Public: the edges the ghost denies right now. A player who physically walked through the real door while this is non-empty
        // is told to step back; re-syncing that player's logical position is the presenter's job (the engine never teleports).
        blockedEdges: doorBlocked() ? [[HALL_NODE, NOOSE_NODE]] : [],
        lash: S.lash.nextAt === null || isBossDone() ? null : { everyMs: lashEveryMs(), nextInMs: Math.max(0, S.lash.nextAt - S.vt), tellMs: LASH_TELL_MS, damage: LASH_DAMAGE },
        shadowCount: S.shadows.length,
        breather: ph.startsWith('BREATHER') ? { remainingMs: Math.max(0, BREATHER_MS - S.breatherElapsed) } : null,
        wave: activeLogicalPhase() === 'R2' ? { index: S.rd.wave, total: R2_WAVES } : null,
        enemies,
        strikeTargets,
        attacks: S.attacks.map((a) => ({ id: a.id, creatureId: a.creatureId, targetId: a.targetId, hitInMs: Math.max(0, a.hitAt - S.vt) })),
        revives: S.revives.map((x) => ({ reviverId: x.reviverId, targetId: x.targetId, remainingMs: Math.max(0, x.completeAt - S.vt) })),
      },
    };
    if (opts && opts.director === true) {
      // Director/host view only: every whisper and the private log. Never served to a player.
      snap.director = {
        whispers: clone(S.whispers),
        beat: S.rd.beat,
        privateLog: clone(S.privateLog),
      };
    }
    return snap;
  }

  // ------------------------------------------------------------ checkpoint / restore
  // Server-private full state (carries every whisper and the private log): persisted, never served to a client. The result is a
  // deep clone, so it can never change when the engine keeps running.
  function checkpoint() {
    return clone(Object.assign({ v: 1, scenarioId: SCENARIO_ID, opts: S.opts }, kit.checkpointCore(), {
      N: S.N,
      solo: S.solo,
      quotas: S.quotas,
      rite: S.rite,
      poss: S.poss,
      whispers: S.whispers,
      descentAt: S.descentAt,
      lowered: S.lowered,
      nextRefillAt: S.nextRefillAt,
      lash: S.lash,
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
    S.solo = Boolean(c.solo);
    S.quotas = c.quotas || null;
    S.rite = Object.assign(freshRite(), c.rite || {});
    S.poss = Object.assign({ id: null }, c.poss || {});
    S.whispers = c.whispers || [];
    S.descentAt = c.descentAt ?? null;
    S.lowered = Boolean(c.lowered);
    S.nextRefillAt = c.nextRefillAt ?? null;
    S.lash = Object.assign({ nextAt: null, n: 0, last: {} }, c.lash || {});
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
  createHangedHaunt,
  createHaunt: createHangedHaunt,
  SCENARIO_ID,
  DEFINITION_ID,
  CUT_DOWN_OUTCOME,
  RECOVERED_X3_OUTCOME,
  RETURNED_OUTCOME,
  PARTY_WIPED_OUTCOME,
  INSUFFICIENT_ROSTER_OUTCOME,
  ROUND_TIME_UP_OUTCOME,
  NOOSE_NODE,
  HALL_NODE,
  GHOST_NODE,
  LIGHT_KIND,
  CUT_KIND,
  PLAYABLE_NODES,
  SPAWN_CYCLE,
  MIN_PLAYERS,
  MAX_PLAYERS,
  LIGHT_MS,
  CUT_MS,
  CURE_WINDOW_MS,
  ARM_MS,
  CUT_READY_MS,
  TIER_MAX,
  TIER_NAMES,
  RISE_MS_PER_TIER,
  DESCENT_MS_PARTY,
  DESCENT_MS_SOLO,
  BEAT_MS,
  CIRCLE_BREAK_SAMPLES,
  POSE_GAP_MS,
  WHISPER_SHOW_MS,
  RECOVERY_LOSS,
  ROUND_LIMIT_MS,
  BOSS_HP_PARTY,
  BOSS_HP_SOLO,
  STRIKE_DAMAGE,
  PUNCH_DAMAGE,
  STRIKE_COOLDOWN_MS,
  SUPPRESS_DAMAGE,
  SUPPRESS_WINDOW_MS,
  SUPPRESSED_DURATION_MS,
  SHADOW_HEALTH,
  SHADOW_DAMAGE,
  SHADOW_MOVE_EVERY_MS,
  SHADOW_ATTACK_EVERY_MS,
  SHADOW_ATTACK_STAGGER_MS,
  SHADOW_ATTACK_STAGGER_SLOTS,
  SHADOW_MOVE_STAGGER_MS,
  SHADOW_MOVE_STAGGER_SLOTS,
  SHADOW_TELL_MS,
  SIDESTEP_WINDOW_MS,
  LIGHT_HOLD_CAP_MS,
  LIGHT_COOLDOWN_MS,
  CUT_CANCEL_RISE_MS,
  LASH_TELL_MS,
  LASH_DAMAGE,
  LASH_FIRST_MS,
  LASH_SEAT_MS,
  LASH_SOLO_MS,
  LASH_MIN_MS,
  LASH_MAX_MS,
  LASH_CREATURE,
  SHADOW_FAST_FIRST_MS,
  SHADOW_FAST_STAGGER_MS,
  SHADOW_FAST_STAGGER_SLOTS,
  REFILL_DESCENT_MS,
  STUN_SHORTEN_MS,
  R1_SHADOW_COUNT,
  SHADOW_BASE_MIN,
  R2_WAVES,
  SHADOWS_PER_WAVE,
  PLAYER_HP,
  PLAYER_SANITY,
  REVIVE_MS,
  REVIVE_HP,
  REVIVE_SANITY,
  HOLD_LEASE_MS,
  BREATHER_MS,
  DISCONNECT_GRACE_MS,
  MAX_CATCHUP_MS,
  TRACKING_IMMUNITY_DELAY_MS,
  WHISPER_LABELS,
  WHISPER_KINDS,
  quotasFor,
};
