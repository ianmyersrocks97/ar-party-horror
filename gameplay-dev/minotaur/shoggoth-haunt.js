'use strict';

/*
 * Shoggoth full-haunt authoritative loop director (H2-02.shoggoth-banish, "It comes through").
 *
 * Pure, clock-injected (`advanceTo(realMs)`), seeded deterministic RNG (no wall clock, no unseeded randomness), built on
 * haunt-kit.js (clock, phases, ALL-STOP, seats, holds, command envelope/replay, judgement gate, checkpoint core, inventory).
 * Binding spec: C:/haunt-work/wave14/specs/H2-02-shoggoth.md. Tags: LOCKED = owner lock; SOURCE = L02 / the finale slice;
 * DESIGN DRAFT = chosen by the spec, Ian may override.
 *
 * Fiction: a formless thing comes through the mirror. R3 has three public stages. THROUGH: its husks (shadows) come through
 * for THROUGH_MS. POSSESSION: it takes ONE hero (the Chosen, picked by a public rule): the Chosen is never killable, cannot
 * strike or lead, and must be CURED by a simultaneous gentle touch (>= 1-2 touchers + the Chosen's own yield, hands in view,
 * the room calm of husks). BANISH: once cured, one Caller taps the true name at the mirror (spine, no string stored) and holds
 * the mirror 5000 credited ms while every other retained seat holds the circle at hall (from 4 seats: all but ONE of them). A break (the mirror hold or the circle
 * is lost) re-possesses a hero, intensity +1: an intensified return to the R2 ritual state. Movement speed NEVER changes.
 *
 * Flow: LOBBY -> begin -> PREP -> start -> R1 (3 shadows, tutorial hallucination) -> BREATHER_1 -> R2 (2 waves x 2 shadows, a
 * real hallucination beat, circle practice) -> BREATHER_2 -> R3 (through -> possession -> banish) -> COMPLETE | FAILED.
 *
 * Seats: 2-8 only (IMPOSSIBLE SOLO, declared before start; the No-Traitor walk is an owner question, not built). No solo
 * carry: every win needs the Chosen + a toucher, then the Caller + the circle quota, simultaneously.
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

const SCENARIO_ID = 'H2-02.shoggoth-banish'; // SOURCE: slice id
const DEFINITION_ID = 'campaign.tribute-is-due.draft';
const BANISHED_OUTCOME = 'SHOGGOTH_BANISHED';
const RECOVERED_X3_OUTCOME = 'SHOGGOTH_RECOVERED_X3';
const PARTY_WIPED_OUTCOME = 'PARTY_WIPED';
const INSUFFICIENT_ROSTER_OUTCOME = 'INSUFFICIENT_ROSTER';
const ROUND_TIME_UP_OUTCOME = 'ROUND_TIME_UP';

// Room graph roles. SOURCE slice roles: shoggoth-circle = hall, shoggoth-mirror = spine. The rest is DESIGN DRAFT.
const CIRCLE_NODE = 'hall';
const MIRROR_NODE = 'spine';
const CURE_NODE = 'hall'; // SOURCE slice: "Cure the Chosen at hall"
const GHOST_NODE = 'mouth'; // DESIGN DRAFT: the vent, one hop off the mirror; the Shoggoth never walks
const SPAWN_CYCLE = ['corner-a', 'corner-b', 'spine']; // repeating shadow spawn order (shared rule)
const ITEM_CAPACITY = 1; // no portable item exists in this haunt: every pickup/drop answers ITEM_UNAVAILABLE

const CIRCLE_KIND = 'shoggoth-circle';
const MIRROR_KIND = 'shoggoth-mirror';
const TOUCH_KIND = 'shoggoth-touch';
const YIELD_KIND = 'shoggoth-yield';
const RITUAL_KINDS = [CIRCLE_KIND, MIRROR_KIND, TOUCH_KIND, YIELD_KIND];

const MIN_PLAYERS = 2; // SOURCE (L02:298 + slice minPlayers 2): impossible solo
const MIRROR_MS = 5000; // SOURCE: slice durationMs 5000
// DESIGN DRAFT, departs from the source "all players in the circle": from this many retained seats the circle may miss ONE, and no
// single seat may hold the finale up. 4, not 3: a trio's cure already needs all three seats (the Chosen + two touchers).
const SPARE_MIN_PLAYERS = 4;
const CHOSEN_PASS_MS = 45000; // DESIGN DRAFT (4+ seats): a Chosen who is not yielding this long after the taking is let go; it takes another, cure credit handed on
const MIRROR_CAP_MS = 20000; // DESIGN DRAFT (4+ seats): an unfinished mirror hold ends: banished if fully credited, else cut
// DESIGN DRAFT pacing (4+ seats): with a seat to spare the cure and banish got too easy, so the cure is longer and a slip dearer.
const CURE_SPARE_MS = 40000;
const CURE_SPARE_SLIP_MS = 9000;
const CURE_MS = 26000; // DESIGN DRAFT: credited gentle-touch time (calm room, all holders live)
const CURE_SLIP_MS = 7000; // DESIGN DRAFT (r2 P2-4): losing a required cure hold pauses the cure and costs this much credit, once per loss
const CURE_TOUCHERS_CAP = 2; // DESIGN DRAFT: simultaneous touchers = min(2, retained seats - 1)
const THROUGH_MS = 45000; // DESIGN DRAFT (r1 ruling P2-9): stage 1 "it comes through" lasts at least this long (and the room must be clear); never a pure timer, the cure and banish carry the pacing
// DESIGN DRAFT (r1 P2-9 pacing): the Chosen's release steadies the room: every hero still standing recovers this much HP when the cure lands.
const CURE_HEAL = 30;
const RITE_IDLE_MS = 15000; // DESIGN DRAFT: named-step abandonment (sage Namer precedent)
const INTENSITY_CAP = 2; // DESIGN DRAFT: bounds "one extra lie, one extra shadow per player"
const BEAT_MS = 30000; // DESIGN DRAFT: R3 shadow refill + hallucination beat cadence (shared rule)
const DRAIN_EVERY_MS = 3000; // SOURCE DRAFT: -20 Sanity per minute in the circle = 1 per 3 s
const DRAIN_SANITY = 1;
// DESIGN DRAFT (r1 ruling P1-2): a circle or cure holder at 0 Sanity loses the hold (public reason `sanity-broken`) and may re-hold once
// Sanity is above 0. A revive restores 0 Sanity (shared rule), so a seat NOT holding the circle recovers SANITY_REGEN per drain tick.
const SANITY_REGEN = 10;
const SANITY_BROKEN_REASON = 'sanity-broken';
// DESIGN DRAFT (r1 ruling P2-3): a hold its own holder ended starts a re-begin cooldown for THAT seat (hanged/darkness precedent).
const HOLD_COOLDOWN_MS = 3000;
const HOLD_COOLDOWN_REASONS = Object.freeze(['cancel', 'released', 'bearer-moved', 'lease-expired', 'hands-out-of-view', 'tracking-lost', 'hold-cap', 'disconnected']);
// DESIGN DRAFT (r1 P2-3): the open-ended circle hold is capped and re-lit under the same cooldown; never cut once the mirror is committed.
const CIRCLE_CAP_MS = 20000;
// OPEN OWNER QUESTION O-1: true = the Chosen is a public rule (nearest the mirror); false = a seeded server-secret draw.
const CHOSEN_PICK_PUBLIC = true;
const CIRCLE_BREAK_SAMPLES = 2; // DESIGN DRAFT: consecutive non-still samples that put hands out of view
const POSE_GAP_MS = 500; // DESIGN DRAFT: max gap between those samples
const LIE_SHOW_MS = 10000; // DESIGN DRAFT: how long a hallucination stays in the target's private view
const RECOVERY_LOSS = 3; // overseer ruling: the third recovery loses
const ROUND_LIMIT_MS = 300000; // DESIGN DRAFT anti-stall backstop per active round -> ROUND_TIME_UP

const STEP_FIRST_MS = 7000; // DESIGN DRAFT: first Mirror Step lunge this long after the possession starts
const STEP_EVERY_MS = 28000; // DESIGN DRAFT: then every 28 s, never in phase with the shadows' 6 s beats (stagger lesson)
const BANISH_STEP_MS = 4000; // DESIGN DRAFT (r1 P1-2): the cure pulls the next lunge to at most this far away, so the banish is never free
const STEP_TELL_MS = 1500; // DESIGN DRAFT: public tell, longer than a shadow's
const STEP_DAMAGE = 20; // LOCKED: boss hit 20 (r1 ruling P1-2: HP damage to every hero it targets, holders included; a hold survives the hit)
const ATTACK_STAGGER_MS = 1500; // DESIGN DRAFT: first shadow check at spawn+6000+1500*(serial%3): no single shared beat

const BOSS_HP_PARTY = 200; // LOCKED (vestigial: no kill win)
const BOSS_HP_SOLO = 100; // LOCKED (moot here: impossible solo; shown only in a one-seat lobby)
const STRIKE_DAMAGE = 20; // LOCKED base hit
const PUNCH_DAMAGE = 10; // LOCKED (LOCKS section R)
const STRIKE_COOLDOWN_MS = 1000;
const STRIKE_RANGE_HOPS = 1;
const MIN_DISTINCT_STRIKERS = 2; // 4+ seats: one seat alone can never stun (the 3rd recovery loses)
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

// Server-only fiction list: nonsense syllables, never a real name of worship (respect rule).
const LIE_LABELS = ['VEK', 'ZOL', 'MIV', 'RUX', 'PEL', 'KAV', 'TOV', 'NIX'];
const LIE_KINDS = ['fake-footsteps', 'false-reflection', 'false-name'];
const STOP_REASONS = ['all-stop', 'host-disconnected', 'host-expired'];
const STAGES = ['through', 'possession', 'banish'];

const cmpStr = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

// Circle holders needed (the Caller is never one of them).
const circleNeed = (n) => Math.max(0, n >= SPARE_MIN_PLAYERS ? n - 2 : n - 1);

function quotasFor(n) {
  if (n < MIN_PLAYERS) return { seats: n, circle: 'impossible-solo', circleHolders: 0, touchers: 0, minRetained: MIN_PLAYERS };
  return { seats: n, circle: n >= SPARE_MIN_PLAYERS ? 'all-but-caller-and-one' : 'all-but-caller', circleHolders: circleNeed(n), touchers: Math.min(CURE_TOUCHERS_CAP, n - 1), minRetained: MIN_PLAYERS };
}

function createShoggothHaunt(options = {}) {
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
      holdPriority: (ch) => (ch.kind === MIRROR_KIND ? 2 : ch.kind === YIELD_KIND ? 1 : 0),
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

  const freshRound = () => ({ tutorialStarted: false, wave: 0, lieSent: false, beat: 0 });
  const freshRite = () => ({
    stage: 'through', step: 'idle', attempt: 1, caller: null, lastAt: null, creditMs: 0, intensity: 0,
    chosen: null, lastChosen: null, passAt: null, failedCaller: null, barUntil: null, cured: false, cureCreditMs: 0, cureSlipped: false, possessions: 0, steps: 0, throughAt: null, nextStepAt: null,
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
      quotas: null,
      rite: freshRite(),
      lies: [],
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
      nextDrainAt: null,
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
  const lobbyQuotas = () => S.quotas || quotasFor(Math.max(1, S.players.size));
  const riteId = () => `rite-a${S.rite.attempt}`;
  const holdsOrdered = () => kit.holdEntriesByPriority().map(([, ch]) => ch);
  const liveAt = (ch, at) => ch.stopGeneration === S.stopGeneration && ch.leaseExpiresAt > at;
  const holdOfKind = (pid, kind, at = S.vt) => {
    const ch = S.holds.get(pid);
    return ch && ch.kind === kind && ch.nodeId === (kind === MIRROR_KIND ? MIRROR_NODE : CIRCLE_NODE) && liveAt(ch, at) ? ch : null;
  };
  const circleHoldOf = (pid, at) => holdOfKind(pid, CIRCLE_KIND, at);
  const mirrorHoldOf = (pid, at) => holdOfKind(pid, MIRROR_KIND, at);
  const ritualHoldOf = (pid, at = S.vt) => {
    const ch = S.holds.get(pid);
    return ch && RITUAL_KINDS.includes(ch.kind) && liveAt(ch, at) ? ch : null;
  };
  const isLit = (pid) => Boolean(mirrorHoldOf(pid)); // the mirror caller is never a valid shadow target
  const shadowCap = () => S.N * (1 + S.rite.intensity);
  const r3 = () => activeLogicalPhase() === 'R3';
  // The Chosen: possessed from the possession stage until cured. Never killable, never a strike or a lead.
  const possessedId = () => (r3() && S.rite.stage === 'possession' && !S.boss.banished ? S.rite.chosen : null);
  const isPossessed = (pid) => pid !== null && possessedId() === pid;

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

  // ------------------------------------------------------------ the circle (banish stage)
  // Enough retained seats other than the caller hold the circle, live and able (circleNeed: all of them, or all but one from 4 seats).
  const spare = () => S.players.size >= SPARE_MIN_PLAYERS;
  const cureMs = () => (spare() ? CURE_SPARE_MS : CURE_MS);
  const slipMs = () => (spare() ? CURE_SPARE_SLIP_MS : CURE_SLIP_MS);
  function circleComplete(at = S.vt, caller = S.rite.caller) {
    const need = circleNeed(S.players.size);
    return need > 0 && playersSorted().filter((p) => p.id !== caller && isAble(p) && circleHoldOf(p.id, at)).length >= need;
  }

  // ------------------------------------------------------------ possession and the cure
  // PUBLIC pick rule (no secret, no draw): the connected, living hero nearest the mirror; ties rotate by the public
  // possession counter so a re-possession after a break can take a different hero.
  // Rotation (r1 ruling P2-5): a seat that was just inside a committed channel is dropped first, then the previous Chosen; each
  // only when somebody else is left (in a duo the Caller is protected before the rotation).
  function pickChosen(previous = null, committed = null) {
    const d = distMap(MIRROR_NODE);
    // r2 P2-1: never take the last standing hero (nobody could revive or cure): hold the pick until another seat stands.
    if (playersSorted().filter((p) => !p.downed).length < 2) return null;
    const eligible = playersSorted().filter((p) => p.connected && !p.downed);
    const without = (list, id) => (list.some((p) => p.id !== id) ? list.filter((p) => p.id !== id) : list);
    const pool = without(without(eligible, committed), previous);
    if (!pool.length) return null;
    if (!CHOSEN_PICK_PUBLIC) return pool[createMulberry32(S.opts.seed, (S.opts.matchNonce + S.rite.possessions + 1) | 0).int(pool.length)].id;
    const rank = (p) => (d.has(p.nodeId) ? d.get(p.nodeId) : 99);
    const best = Math.min(...pool.map(rank));
    const tied = pool.filter((p) => rank(p) === best);
    return tied[S.rite.possessions % tied.length].id;
  }

  const touchersRequired = () => Math.min(CURE_TOUCHERS_CAP, Math.max(1, S.players.size - 1));
  const touchHoldOf = (pid, at) => holdOfKind(pid, TOUCH_KIND, at);
  const yieldHoldOf = (pid, at) => holdOfKind(pid, YIELD_KIND, at);
  function touchersAt(at = S.vt) {
    const chosen = S.rite.chosen;
    return playersSorted().filter((p) => p.id !== chosen && isAble(p) && p.nodeId === CURE_NODE && touchHoldOf(p.id, at));
  }
  function cureActive(at = S.vt) {
    const c = S.rite.chosen ? player(S.rite.chosen) : null;
    if (!c || !isAble(c) || c.nodeId !== CURE_NODE || !yieldHoldOf(c.id, at)) return false;
    return touchersAt(at).length >= touchersRequired();
  }
  // Calm: no husk stands in the cure room (credit pauses, the holds stay leased).
  const calm = () => !S.shadows.some((e) => e.nodeId === CURE_NODE);

  // The taken hero stops being a valid victim and a reviver at once, inside the command that took them (no next-tick cleanup).
  function takeHero(chosen) {
    S.rite.passAt = S.vt + CHOSEN_PASS_MS;
    dropAttacksAimedAt(chosen, 'target-possessed');
    cancelRevivesBy(chosen, 'possessed');
  }

  function beginPossession(reason, committed = null) {
    const r = S.rite;
    const chosen = pickChosen(r.lastChosen, committed);
    if (!chosen) return false;
    r.stage = 'possession';
    r.chosen = chosen;
    r.cured = false;
    r.cureCreditMs = 0;
    r.possessions += 1;
    if (r.nextStepAt === null) r.nextStepAt = S.vt + STEP_FIRST_MS;
    takeHero(chosen);
    log('POSSESSED', { playerId: chosen, attemptId: riteId(), reason });
    return true;
  }

  // The Chosen is gone (seat expired): pick again by the public rule, no penalty. The counter moves only on a REAL pick (r1 P1-1):
  // an empty pool for N kit steps must not make the next tie-break depend on how the clock was chunked.
  function repossess(reason, previous = S.rite.lastChosen) {
    for (const ch of holdsOrdered()) if (ch.kind === TOUCH_KIND || ch.kind === YIELD_KIND) cancelHold(ch.playerId, 'rechosen');
    if (reason !== 'yield-idle') S.rite.cureCreditMs = 0; // a passed taking hands its credit on
    const chosen = pickChosen(previous);
    S.rite.chosen = chosen;
    if (chosen) {
      S.rite.possessions += 1;
      takeHero(chosen);
      log('POSSESSED', { playerId: chosen, attemptId: riteId(), reason });
    }
  }

  // 4+ seats: a Chosen who is silent, blinking or losing tracking cannot hold the cure hostage. Only with no live yield; the cure credit
  // is handed on, so nothing earned is ever lost. Never while the able seats are only enough to touch: nobody who could still help is taken.
  function passTaking() {
    const r = S.rite;
    if (!spare() || S.vt < r.passAt || yieldHoldOf(r.chosen) || !kit.rosterStatus().settled) return;
    if (kit.rosterStatus().able <= touchersRequired()) return; // the next Chosen must leave enough helpers standing
    r.passAt = S.vt + CHOSEN_PASS_MS;
    const next = pickChosen(r.chosen);
    if (next && next !== r.chosen) repossess('yield-idle', r.chosen);
  }

  // The room steadies when the cure lands: every hero still standing recovers CURE_HEAL (never on a break: a break is not a reward).
  function steadyParty() {
    for (const p of playersSorted()) if (!p.downed) p.hp = Math.min(PLAYER_HP, p.hp + CURE_HEAL);
  }

  function completeCure(by) {
    const r = S.rite;
    const chosen = r.chosen;
    for (const ch of holdsOrdered()) if (ch.kind === TOUCH_KIND || ch.kind === YIELD_KIND) cancelHold(ch.playerId, 'cured');
    r.cured = true;
    r.stage = 'banish';
    r.chosen = null;
    r.lastChosen = chosen;
    r.cureCreditMs = 0;
    if (r.failedCaller) r.barUntil = S.vt + RITE_IDLE_MS; // after a break the others get the same head start at the new mirror
    r.nextStepAt = Math.min(r.nextStepAt, S.vt + BANISH_STEP_MS); // the Mirror Step follows into the banish (r1 P1-2); its open tells stay
    steadyParty();
    log('CHOSEN_CURED', { playerId: chosen, by, attemptId: riteId() });
  }

  // ------------------------------------------------------------ the rite (name, mirror)
  function newAttempt() {
    const r = S.rite;
    r.attempt += 1;
    r.step = 'idle';
    r.caller = null;
    r.lastAt = null;
    r.creditMs = 0;
  }

  // 4+ seats: the Caller who let an attempt down waits RITE_IDLE_MS before naming again, so an outsider cannot keep the finishing step.
  function barCaller(id) {
    if (!spare()) return;
    S.rite.failedCaller = id;
    S.rite.barUntil = S.vt + RITE_IDLE_MS;
  }

  // No penalty: the attempt never reached the mirror hold.
  function abandonRite(reason) {
    const r = S.rite;
    if (r.step !== 'named') return false;
    cancelHold(r.caller, 'rite-abandoned');
    barCaller(r.caller);
    newAttempt();
    log('RITE_ABANDONED', { attempt: r.attempt, reason });
    return true;
  }

  // A break: from the mirror step only. Back to possession (the R2 ritual state), intensity +1 (cap), one more shadow per
  // player at once; the cure is undone and a hero is taken again.
  function breakRite(reason) {
    const r = S.rite;
    if (r.step !== 'mirror') return false;
    const caller = r.caller;
    r.step = 'named'; // guards re-entry through onHoldCancelled
    if (caller) cancelHold(caller, 'rite-broken');
    if (reason === 'mirror-lost') barCaller(caller); // a broken circle is not the Caller's fault
    newAttempt();
    r.stage = 'possession';
    r.cured = false;
    r.cureCreditMs = 0;
    r.chosen = null;
    r.nextStepAt = S.vt + STEP_FIRST_MS;
    if (r.intensity < INTENSITY_CAP) {
      r.intensity += 1;
      for (let i = 0; i < S.N; i += 1) spawnShadow();
    }
    log('STAGE_RESET', { stage: 'possession', attempt: r.attempt, intensity: r.intensity, reason });
    beginPossession('break', caller); // rotate: not the last Chosen, never the seat that was just inside the mirror channel
    validateChannels(); // the circle holders are released AT the break, not at the next settle (chunk-independent)
    return true;
  }

  function riteCheck() {
    const r = S.rite;
    if (!r3() || isBossDone()) return;
    if (r.stage === 'possession') {
      if (!r.chosen || !S.players.has(r.chosen)) repossess('chosen-lost');
      return;
    }
    if (r.stage !== 'banish' || r.step === 'idle') return;
    const c = r.caller ? player(r.caller) : null;
    const callerOk = Boolean(c && isAble(c) && c.nodeId === MIRROR_NODE);
    if (r.step === 'mirror') {
      if (!callerOk || !mirrorHoldOf(r.caller)) breakRite('mirror-lost');
      else if (!circleComplete()) breakRite('circle-broken');
    } else if (!callerOk) abandonRite('caller-lost');
  }

  // Credit for the interval just elapsed, judged on the state that held across it. The kit splits the step at every lease
  // deadline, so the last millisecond before a drop still earns credit.
  // r1 P2-4: a seat past the reconnect grace but not yet expired pauses EVERY ritual credit and timer. Judged at the START of the
  // interval (the kit splits the step at the grace crossing), so the interval that ends at the crossing still counts.
  const unsettledBefore = (dt) => playersSorted().some((p) => !p.connected && (p.goneMs || 0) - dt >= DISCONNECT_GRACE_MS);

  function bankCredit(dt) {
    const r = S.rite;
    if (dt <= 0 || phase() !== 'R3' || isBossDone()) return;
    const from = S.vt - dt;
    // r1 P2-2: no cure or mirror credit accrues while the Shoggoth is stunned (holds stay leased, the clock does not bank).
    if (damageWindow.suppressed(S.boss, from) || unsettledBefore(dt)) return;
    if (r.stage === 'possession' && r.cured === false && cureActive(from) && calm()) {
      r.cureCreditMs = Math.min(cureMs(), r.cureCreditMs + dt);
      r.cureSlipped = false;
    } else if (r.stage === 'banish' && r.step === 'mirror' && mirrorHoldOf(r.caller, from) && circleComplete(from)) {
      r.creditMs = Math.min(MIRROR_MS, r.creditMs + dt);
    }
  }

  // r1 P2-3: a hold its own holder ended starts the re-begin cooldown (vt-based: chunked == coarse, survives a restore).
  // r1 P2-7: cure credit is charged only when the cure is no longer ACTIVE (the required live holds): a surplus toucher's lapse never is.
  // r2 P2-4: the charge is one bounded slice, once until credit accrues again (two holders dropping together pay once).
  function onHoldCancelled(ch, pid, reason) {
    const p = player(pid);
    if (p && RITUAL_KINDS.includes(ch.kind) && HOLD_COOLDOWN_REASONS.includes(reason)) p.holdCdUntil = S.vt + HOLD_COOLDOWN_MS;
    if (ch.kind === MIRROR_KIND) S.rite.creditMs = 0;
    else if ((ch.kind === TOUCH_KIND || ch.kind === YIELD_KIND) && !S.rite.cureSlipped && !cureActive()) {
      S.rite.cureCreditMs = Math.max(0, S.rite.cureCreditMs - slipMs());
      S.rite.cureSlipped = true;
    }
  }
  const holdCooldownMs = (p) => (p && p.holdCdUntil !== null && p.holdCdUntil !== undefined ? Math.max(0, p.holdCdUntil - S.vt) : 0);

  // ------------------------------------------------------------ hallucinations / lies (private reveal)
  // Content, targets and timing come ONLY from seed, matchNonce, round, beat and the public roster (hidden-schedule rule).
  // Always false when issued. Every kind consumes the same four draws, so the stream never shifts.
  function makeLie(rng, viewerId, id, tutorial) {
    const kindDraw = rng.int(LIE_KINDS.length);
    const whoDraw = rng.int(8);
    const labelDraw = rng.int(LIE_LABELS.length);
    const nodeDraw = rng.int(1000);
    const others = playersSorted().map((p) => p.id).filter((x) => x !== viewerId);
    const who = others.length ? others[whoDraw % others.length] : null;
    let kind = LIE_KINDS[kindDraw];
    let nodes = [];
    if (kind === 'false-reflection' && who === null) kind = 'fake-footsteps';
    if (kind === 'false-reflection') nodes = PLAYABLE_NODES.filter((n) => n !== player(who).nodeId); // a teammate where they are NOT
    else if (kind === 'fake-footsteps') { // footsteps where no husk stands and not the vent
      const taken = new Set(S.shadows.map((e) => e.nodeId).concat([GHOST_NODE]));
      nodes = PLAYABLE_NODES.filter((n) => !taken.has(n));
      if (!nodes.length) kind = 'false-name';
    }
    return {
      id, viewerId, kind, tutorial: Boolean(tutorial),
      claimNodeId: kind === 'false-name' ? null : nodes[nodeDraw % nodes.length],
      claimPlayerId: kind === 'false-reflection' ? who : null,
      label: kind === 'false-name' ? LIE_LABELS[labelDraw] : null,
      issuedAt: S.vt, expiresAt: S.vt + LIE_SHOW_MS,
    };
  }

  const lieRng = (round, beat) => createMulberry32(S.opts.seed, (S.opts.matchNonce + Math.imul(round * 131 + beat, 7919) + 104729) | 0);

  function pruneLies() { S.lies = S.lies.filter((l) => l.expiresAt > S.vt && S.players.has(l.viewerId)); }

  function issueLies(round, beat, quota) {
    pruneLies();
    const rng = lieRng(round, beat);
    // r1 P2-8: targets and content come from the PUBLIC roster only (connected, not down). A target whose tracking is lost or immune
    // simply receives nothing (its draws are still consumed), so one seat's private tracking never changes another seat's lies.
    const pool = playersSorted().filter((p) => p.connected && !p.downed).map((p) => p.id);
    const n = Math.min(quota, pool.length);
    const picked = [];
    for (let k = 0; k < n; k += 1) picked.push(pool.splice(rng.int(pool.length), 1)[0]);
    picked.forEach((vid, k) => {
      const lie = makeLie(rng, vid, `lie-r${round}-b${beat}-${k}`, false);
      const target = player(vid);
      if (!isAble(target) || target.trackingImmune) return;
      S.lies.push(lie);
      plog('lie-issued', { id: lie.id, viewerId: vid, kind: lie.kind, claimNodeId: lie.claimNodeId, claimPlayerId: lie.claimPlayerId, label: lie.label });
    });
    // Public count: the quota capped by the PUBLIC roster (connected, not down). Never the private tracking pool.
    const publicAble = playersSorted().filter((p) => p.connected && !p.downed).length;
    log('STATIC_MIND', { beat, lies: Math.min(quota, publicAble) });
    return n;
  }

  function issueTutorialLie(viewerId) {
    pruneLies();
    const lie = makeLie(lieRng(1, 0), viewerId, 'lie-r1-b0-0', true);
    S.lies.push(lie);
    plog('lie-issued', { id: lie.id, viewerId, kind: lie.kind, claimNodeId: lie.claimNodeId, claimPlayerId: lie.claimPlayerId, label: lie.label, tutorial: true });
    log('STATIC_MIND', { beat: 0, lies: 1, tutorial: true });
  }

  // ------------------------------------------------------------ shadows (husks)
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
  function dropAttacksAimedAt(pid, reason) {
    for (const a of S.attacks.slice()) if (a.targetId === pid) dropAttack(a, reason);
  }

  // A hero in the mirror hold (lit) is never a valid shadow target, and the possessed Chosen never is either: neither can
  // be the only valid target of an unavoidable hit (brute re-board lesson; the Chosen is never killable).
  function nearestTargets(fromNode, maxHops, includeLit, includeChosen) {
    const d = distMap(fromNode);
    return playersSorted().filter(isDamageable).filter((p) => includeLit || !isLit(p.id)).filter((p) => includeChosen || !isPossessed(p.id))
      .map((p) => ({ p, dist: d.has(p.nodeId) ? d.get(p.nodeId) : Infinity }))
      .filter((x) => x.dist <= maxHops)
      .sort((a, b) => (a.dist - b.dist) || cmpStr(a.p.nodeId, b.p.nodeId) || cmpStr(a.p.id, b.p.id));
  }

  // Husks gather around the Chosen too (they are drawn to the taken one): that is what keeps the cure room busy.
  function moveShadow(e) {
    const near = nearestTargets(e.nodeId, Infinity, true, true);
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
    const near = nearestTargets(e.nodeId, 1, false, false);
    if (!near.length) return; // skipped: nobody valid in reach
    const t = near[0].p;
    const atk = { id: `atk-${++S.atkN}`, creatureId: e.id, targetId: t.id, lockedNode: t.nodeId, startedAt: S.vt, hitAt: S.vt + SHADOW_TELL_MS, gen: S.stopGeneration };
    S.attacks.push(atk);
    log('attack-started', { id: atk.id, creatureId: e.id, targetId: t.id, hitInMs: SHADOW_TELL_MS });
  }

  // The Mirror Step (M-06): the Shoggoth steps through a node and lunges at every hero standing there. While it comes through
  // it steps to the hero nearest the mirror (ties rotate by the public step counter); once it has taken a hero it steps through
  // the Chosen's node, and in the banish through the circle. The Chosen and the lit Caller are never victims. Holding protects
  // nothing: a holder takes the full HP hit and keeps the hold.
  function startLunge() {
    const r = S.rite;
    r.steps += 1;
    let nodeId = null;
    if (r.stage === 'banish') {
      nodeId = CIRCLE_NODE; // r1 P1-2: it keeps stepping through the banish, aimed at the circle
    } else if (r.stage === 'possession') {
      const c = r.chosen ? player(r.chosen) : null;
      nodeId = c ? c.nodeId : null;
    } else if (r.stage === 'through') {
      const d = distMap(MIRROR_NODE);
      const pool = playersSorted().filter((p) => p.connected && !p.downed);
      const rank = (p) => (d.has(p.nodeId) ? d.get(p.nodeId) : 99);
      if (pool.length) {
        const best = Math.min(...pool.map(rank));
        const tied = pool.filter((p) => rank(p) === best);
        nodeId = tied[(r.steps - 1) % tied.length].nodeId;
      }
    }
    if (nodeId === null) return;
    const victims = playersSorted().filter((p) => p.id !== r.chosen && isDamageable(p) && !isLit(p.id) && p.nodeId === nodeId);
    for (const t of victims) {
      const atk = { id: `atk-${++S.atkN}`, creatureId: 'shoggoth', targetId: t.id, lockedNode: nodeId, startedAt: S.vt, hitAt: S.vt + STEP_TELL_MS, gen: S.stopGeneration };
      S.attacks.push(atk);
      log('attack-started', { id: atk.id, creatureId: 'shoggoth', targetId: t.id, hitInMs: STEP_TELL_MS, nodeId });
    }
  }

  function resolveDueAttacks() {
    for (const a of S.attacks.slice().sort((x, y) => (x.hitAt - y.hitAt) || cmpStr(x.id, y.id))) {
      if (!S.attacks.includes(a)) continue;
      const boss = a.creatureId === 'shoggoth';
      const e = boss ? null : shadowById(a.creatureId);
      const t = player(a.targetId);
      if (a.gen !== S.stopGeneration) dropAttack(a, 'stop-generation');
      else if (boss && (isSuppressed() || !r3())) dropAttack(a, 'step-ended');
      else if (!boss && !e) dropAttack(a, 'enemy-dead');
      else if (!t || t.downed || t.trackingImmune) dropAttack(a, 'target-incapacitated');
      else if (isLit(t.id)) dropAttack(a, 'target-lit'); // only the committed final channel (the lit mirror Caller) is out of reach
      else if (S.vt >= a.hitAt) {
        S.attacks.splice(S.attacks.indexOf(a), 1);
        const reach = boss ? t.nodeId === a.lockedNode : t.nodeId === a.lockedNode && hops(e.nodeId, t.nodeId) <= 1;
        if (reach) {
          // r1 P1-2 / P2-3: a hold grants no HP immunity: every hero it reaches takes the full hit and keeps the hold. damage() alone
          // refuses the possessed Chosen (the last guard: a forced attack on the Chosen resolves as a miss).
          const hurt = damage(t.id, boss ? STEP_DAMAGE : SHADOW_DAMAGE, boss ? 'mirror-step' : 'shadow-attack');
          log('attack-resolved', { id: a.id, creatureId: a.creatureId, targetId: t.id, outcome: hurt ? 'hit' : 'missed' });
        } else {
          log('attack-resolved', { id: a.id, creatureId: a.creatureId, targetId: t.id, outcome: 'missed' });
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

  function scheduleLunge() {
    const r = S.rite;
    if (r.nextStepAt === null || S.vt < r.nextStepAt || phase() !== 'R3' || isBossDone()) return;
    if (isSuppressed() && r.stage === 'banish') { // r2 P2-6: the banish lunge waits for the stun to end
      r.nextStepAt = S.boss.suppressedUntil;
      log('shoggoth-step-delayed', { reason: 'suppressed' });
      return;
    }
    r.nextStepAt += STEP_EVERY_MS;
    while (r.nextStepAt <= S.vt) r.nextStepAt += STEP_EVERY_MS; // a missed step is never caught up
    if (isSuppressed()) { log('shoggoth-step-skipped', { reason: 'suppressed' }); return; }
    startLunge();
  }

  // ------------------------------------------------------------ damage / down / revive
  function damage(pid, amount, source) {
    const p = player(pid);
    if (!p || p.downed || !isPlay() || !Number.isInteger(amount) || amount <= 0) return false;
    if (isPossessed(pid)) return false; // the Chosen is never killable: nothing reduces their HP
    p.hp = Math.max(0, p.hp - soak(p, amount));
    log('hit', { playerId: pid, source });
    // Being hit deals damage; it does not end a ritual hold (r1 P1-2). A revive channel is still interrupted.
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

  // ------------------------------------------------------------ ghost damage ledger, suppression, beats, drain
  function suppressGhost(by) {
    S.lies = []; // its hold on the mind falters: every hallucination currently shown disappears (from its own viewer only)
    for (const a of S.attacks.filter((x) => x.creatureId === 'shoggoth')) {
      dropAttack(a, 'suppressed');
      if (S.rite.stage === 'banish') S.rite.nextStepAt = S.boss.suppressedUntil; // r2 P2-6: delayed, not skipped
    }
    log('shoggoth-suppressed', { by, durationMs: SUPPRESSED_DURATION_MS });
  }

  function expireSuppression() {
    if (damageWindow.recover(S.boss, S.vt, S.boss)) {
      S.boss.recoveries += 1;
      log('shoggoth-recovered', { recoveries: S.boss.recoveries });
    }
  }

  function drainTick() {
    const ph = phase();
    if (ph !== 'R3' || S.nextDrainAt === null || S.vt < S.nextDrainAt) return;
    S.nextDrainAt += DRAIN_EVERY_MS;
    while (S.nextDrainAt <= S.vt) S.nextDrainAt += DRAIN_EVERY_MS;
    if (isSuppressed() || isBossDone()) return; // a suppressed tick is skipped, never banked
    for (const p of playersSorted()) {
      if (p.downed || !p.connected) continue;
      if (circleHoldOf(p.id)) p.sanity = Math.max(0, p.sanity - DRAIN_SANITY);
      else p.sanity = Math.min(PLAYER_SANITY, p.sanity + SANITY_REGEN); // r1 P1-2: a revived (0 Sanity) seat can re-hold soon
    }
  }

  function beat() {
    if (phase() !== 'R3' || S.nextBeatAt === null || S.vt < S.nextBeatAt || isBossDone()) return;
    S.nextBeatAt += BEAT_MS;
    while (S.nextBeatAt <= S.vt) S.nextBeatAt += BEAT_MS; // a missed beat is never caught up
    if (isSuppressed()) { log('shoggoth-beat-skipped', { reason: 'suppressed' }); return; }
    // r1 P2-9 pacing: while the whole cure is held (every required hold live) the brood keeps away: that beat is skipped, never banked.
    if (S.rite.stage === 'possession' && cureActive()) { log('shoggoth-beat-skipped', { reason: 'cure' }); return; }
    S.rd.beat += 1;
    while (S.shadows.length < shadowCap()) spawnShadow(); // refill, never accumulate
    issueLies(3, S.rd.beat, 1 + S.rite.intensity);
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
      // No attempt penalty from stop cleanup: a running mirror step falls back to named, everybody re-holds on resume.
      if (S.rite.step === 'mirror') { S.rite.step = 'named'; S.rite.creditMs = 0; S.rite.lastAt = S.vt; }
      S.rite.cureCreditMs = 0;
    } else {
      if (S.attacks.length) log('attacks-cancelled', { reason: reason || 'channels-cancelled', count: S.attacks.length });
      S.attacks = [];
    }
    if (reason) log('channels-cancelled', { reason });
  }

  function validateChannels() {
    const ph = phase();
    const rite = S.rite;
    for (const ch of holdsOrdered()) {
      const p = player(ch.playerId);
      let good = Boolean(p && isAble(p) && PLAY.includes(ph) && !isBossDone() && p.nodeId === ch.nodeId && liveAt(ch, S.vt));
      const banish = ph === 'R3' && rite.stage === 'banish';
      const possess = ph === 'R3' && rite.stage === 'possession';
      if (good && ch.kind === CIRCLE_KIND) good = ph === 'R2' || banish ? ch.nodeId === CIRCLE_NODE : false;
      else if (good && ch.kind === TOUCH_KIND) good = possess && ch.nodeId === CURE_NODE && rite.chosen !== ch.playerId;
      else if (good && ch.kind === YIELD_KIND) good = possess && ch.nodeId === CURE_NODE && rite.chosen === ch.playerId;
      else if (good && ch.kind === MIRROR_KIND) good = banish && ch.nodeId === MIRROR_NODE && rite.step === 'mirror' && rite.caller === ch.playerId;
      else if (good) good = false;
      if (!good) { cancelHold(ch.playerId, 'invalidated'); continue; }
      // r1 P1-2: a holder at 0 Sanity loses the hold (public reason sanity-broken); they may re-hold once Sanity > 0.
      if (ph === 'R3' && p.sanity <= 0) cancelHold(ch.playerId, SANITY_BROKEN_REASON);
      else if (ch.kind === CIRCLE_KIND && rite.step !== 'mirror' && S.vt - ch.startedAt >= CIRCLE_CAP_MS) cancelHold(ch.playerId, 'hold-cap');
      else if (ch.kind === MIRROR_KIND && spare() && S.vt - ch.startedAt >= MIRROR_CAP_MS && kit.rosterStatus().settled) {
        // full credit and a standing circle: the rite is done whether or not the Caller says so (nobody can sit on the win)
        if (rite.creditMs >= MIRROR_MS && circleComplete()) completeBanish(ch.playerId);
        else cancelHold(ch.playerId, 'hold-cap');
      }
    }
    riteCheck();
    S.revives = S.revives.filter((r) => {
      const good = reviveValid(r);
      if (!good) log('revive-cancelled', { reviverId: r.reviverId, targetId: r.targetId, reason: 'invalidated' });
      return good;
    });
  }

  function completeBanish(pid) {
    S.holds.delete(pid);
    S.rite.creditMs = 0;
    S.boss.damageTaken += STRIKE_DAMAGE; // the rite contributes base 20 through the same ledger, once, then wins
    S.boss.hp = Math.max(0, S.boss.hp - STRIKE_DAMAGE);
    S.boss.banished = true;
    S.boss.banishedBy = pid;
    S.boss.banishedAt = S.vt;
    damageWindow.clear(S.boss);
    S.boss.outcome = BANISHED_OUTCOME;
    S.boss.completedAt = S.vt;
    log('SHOGGOTH_BANISHED', { playerId: pid, nodeId: MIRROR_NODE, outcome: BANISHED_OUTCOME });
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
    const outcome = reason === 'recovered-x3' ? RECOVERED_X3_OUTCOME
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
  // PARTY_WIPED, INSUFFICIENT_ROSTER, scenario loss (SHOGGOTH_RECOVERED_X3), then any win.
  function judgeRun(ph, roster) {
    if (!roster.living) { failRun('party-wiped'); return; }
    if (S.quotas && roster.size < S.quotas.minRetained) { failRun('insufficient-roster'); return; }
    if (chosenAlone()) { failRun('party-wiped'); return; }
    judgeRecoveries();
  }

  // r1 P1-2 (a consequence of "the Chosen cannot revive"): while possessed, every other seat is down: nobody can cure, so the party is wiped.
  function chosenAlone() {
    const c = possessedId();
    return c !== null && !playersSorted().some((p) => p.id !== c && !p.downed);
  }

  // A seat past grace but not yet expired: only an independent scenario loss may resolve here. A roster loss (nobody living, or
  // too few settled seats) is owned by the expiry batch, which ranks PARTY_WIPED and INSUFFICIENT_ROSTER above X3.
  function judgeUnsettled(ph, roster) {
    if (roster.living === 0 || (S.quotas && roster.size - roster.unsettled.length < S.quotas.minRetained)) return;
    judgeRecoveries();
  }

  function judgeRecoveries() {
    if (S.boss.recoveries >= RECOVERY_LOSS) failRun('recovered-x3');
  }

  // ------------------------------------------------------------ rounds
  function beginRound(round) {
    S.roundDeadlineAt = S.vt + ROUND_LIMIT_MS;
    S.rd = freshRound();
    S.shadows = [];
    S.attacks = [];
    S.lies = [];
    S.rite = freshRite();
    damageWindow.clear(S.boss);
    S.spawnCursor = 0;
    S.nextBeatAt = null;
    S.nextDrainAt = null;
    for (const p of playersSorted()) { p.strikeAt = null; p.lastPoseAt = null; p.movingSample = false; p.holdCdUntil = null; }
    if (round === 1) {
      for (let i = 0; i < R1_SHADOW_COUNT; i += 1) spawnShadow();
    } else if (round === 2) {
      S.rd.wave = 1;
      for (let i = 0; i < SHADOWS_PER_WAVE; i += 1) spawnShadow();
    } else {
      for (let i = 0; i < S.N; i += 1) spawnShadow();
      S.rite.throughAt = S.vt + THROUGH_MS;
      S.rite.nextStepAt = S.vt + STEP_FIRST_MS;
      S.nextBeatAt = S.vt + BEAT_MS;
      S.nextDrainAt = S.vt + DRAIN_EVERY_MS;
      log('shoggoth-finale-ready', { circleNode: CIRCLE_NODE, cureNode: CURE_NODE, mirrorNode: MIRROR_NODE, ventNode: GHOST_NODE, mirrorMs: MIRROR_MS, cureMs: cureMs() });
    }
  }

  function reportClear(round) {
    S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep[`R${round}`], { complete: true }, S.real);
    S.breatherElapsed = 0;
    cancelChannels('round-cleared');
    S.shadows = [];
    S.lies = [];
    damageWindow.clear(S.boss);
    S.rite = freshRite();
    S.roundDeadlineAt = null;
    S.nextBeatAt = null;
    S.nextDrainAt = null;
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
      if (S.shadows.length === 0 && S.rd.tutorialStarted) reportClear(1);
    } else if (ph === 'R2') {
      if (S.rd.wave === 1 && S.shadows.length === 0) {
        S.rd.wave = 2;
        for (let i = 0; i < SHADOWS_PER_WAVE; i += 1) spawnShadow();
        S.rd.beat += 1;
        issueLies(2, S.rd.beat, 1); // wave two starts one REAL hallucination beat
        S.rd.lieSent = true;
      }
      if (S.rd.wave === 2 && S.shadows.length === 0 && S.rd.lieSent) reportClear(2);
    } else if (ph === 'R3') {
      if (S.boss.banished) {
        S.boss.outcome = BANISHED_OUTCOME;
        if (S.boss.completedAt === null) S.boss.completedAt = S.vt;
        S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep.R3, { complete: true }, S.real);
        S.camp = CAMP.finishDebrief(S.camp, S.real);
        S.roundDeadlineAt = null;
        cancelChannels('complete');
        log('complete', { outcome: BANISHED_OUTCOME });
      } else if (S.rite.stage === 'through' && S.rite.throughAt !== null && S.vt >= S.rite.throughAt && S.shadows.length === 0) {
        // it comes through once the time has passed AND the room is clear of husks: the taking calls the brood (r1 P2-9 pacing): one
        // husk per player at once, and the refill clock restarts, so the cure window is a calm gap between two waves, not a coin toss.
        if (beginPossession('through') && !isBossDone() && PLAY.includes(phase())) {
          for (let i = 0; i < S.N; i += 1) spawnShadow();
          S.nextBeatAt = S.vt + BEAT_MS;
        }
      } else if (S.rite.stage === 'possession') {
        if (!S.rite.chosen) repossess('no-chosen');
        else passTaking();
      }
    }
    // The kit calls progress after the last seat change and its loss verdict.
    if (!kit.canScheduleActions()) return;
    beat();
    scheduleLunge();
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
    kit.expireHolds();
    expireSuppression();
    // Settle all simultaneous hits and revives before judging losses and then objective progress.
    kit.batch(() => {
      const r = S.rite;
      if (r.step === 'named' && r.lastAt !== null && S.vt >= r.lastAt + RITE_IDLE_MS) abandonRite('inactive');
      activateDueTrackingImmunities();
      resolveDueAttacks();
      drainTick();
      completeRevives();
    });
  }

  // r1 P2-4: while a seat is unsettled the named-step idle clock and the through gate stand still (their deadlines slide by dt).
  function pauseObjectiveTimers(dt) {
    const r = S.rite;
    if (dt <= 0 || phase() !== 'R3' || !unsettledBefore(dt)) return;
    if (r.lastAt !== null) r.lastAt += dt;
    if (r.throughAt !== null && r.stage === 'through') r.throughAt += dt;
    if (r.passAt !== null && r.stage === 'possession') r.passAt += dt;
  }

  function timers({ edge, future }) {
    const action = kit.canScheduleActions() ? edge : future;
    for (const p of S.players.values()) {
      if (p.trackingState !== 'tracking' && !p.trackingImmune && p.trackingLostAtVt !== null) edge(p.trackingLostAtVt + S.trackingImmunityDelayMs);
    }
    if (S.roundDeadlineAt !== null) edge(S.roundDeadlineAt);
    if (S.boss.suppressedUntil !== null) edge(S.boss.suppressedUntil);
    const r = S.rite;
    if (r.step === 'named' && r.lastAt !== null) edge(r.lastAt + RITE_IDLE_MS);
    for (const rv of S.revives) edge(rv.completeAt);
    for (const a of S.attacks) edge(a.hitAt);
    for (const ch of S.holds.values()) if (ch.kind === CIRCLE_KIND && ch.startedAt + CIRCLE_CAP_MS > S.vt) edge(ch.startedAt + CIRCLE_CAP_MS);
    for (const ch of S.holds.values()) if (ch.kind === MIRROR_KIND && spare() && ch.startedAt + MIRROR_CAP_MS > S.vt) edge(ch.startedAt + MIRROR_CAP_MS);
    for (const e of S.shadows) { action(e.nextMoveAt); action(e.nextAtkAt); }
    const r3Live = phase() === 'R3' && !isBossDone();
    if (r3Live && S.nextBeatAt !== null) action(S.nextBeatAt);
    if (r3Live && S.nextDrainAt !== null) edge(S.nextDrainAt);
    if (r3Live && r.stage === 'through' && r.throughAt !== null) action(r.throughAt);
    if (r3Live && r.stage === 'possession' && r.passAt !== null && r.passAt > S.vt && spare()) action(r.passAt);
    if (r3Live && r.nextStepAt !== null) action(r.nextStepAt);
  }

  // A safety resume re-announces the same targets for the full tell. A host reconnect simply thaws the clock.
  function retelegraph() {
    kit.retelegraph(S.attacks, (a) => (a.creatureId === 'shoggoth' ? STEP_TELL_MS : SHADOW_TELL_MS));
    if (S.attacks.length) log('attacks-retelegraphed', { count: S.attacks.length });
  }

  // ------------------------------------------------------------ roster / connection / seat expiry
  function afterJoin(id) {
    S.boss.maxHp = S.players.size <= 1 ? BOSS_HP_SOLO : BOSS_HP_PARTY;
    S.boss.hp = S.boss.maxHp;
    const alone = S.players.size < MIN_PLAYERS;
    return { playerId: id, nodeId: 'hall', impossibleSolo: alone, soloNotice: alone ? 'impossible solo' : null };
  }

  function onConnectionChanged({ player: p, connected, hostDrop }) {
    p.lastPoseAt = null;
    p.movingSample = false;
    if (connected || hostDrop) return; // the host's loss freezes even a revive targeting that host
    for (const r of S.revives.filter((x) => x.targetId === p.id)) log('revive-cancelled', { reviverId: r.reviverId, targetId: p.id, reason: 'target-disconnected' });
    S.revives = S.revives.filter((r) => r.targetId !== p.id);
    // r2 P2-2: an open tell stays locked on its node (a tell lasts <= 1500 ms, so a drop-and-rejoin is never a dodge).
  }

  // Cleanup for ONE expiring (disconnected) seat. The kit deletes the seat, promotes the host once and judges ONCE after the batch.
  function releaseSeat(p) {
    cancelHold(p.id, 'seat-expired');
    cancelRevivesBy(p.id, 'seat-expired');
    S.revives = S.revives.filter((r) => r.targetId !== p.id);
    S.lies = S.lies.filter((l) => l.viewerId !== p.id);
    dropAttacksAimedAt(p.id, 'seat-expired');
  }

  const expireSeat = (pid, real) => expireSeats([pid], real);

  // ------------------------------------------------------------ commands
  // r1 P2-3 / P1-2: refusals specific to the asker (their own cooldown and Sanity, never anyone else's state).
  function holdRefusal(p) {
    const cd = holdCooldownMs(p);
    if (cd > 0) return fail('HOLD_COOLDOWN', `your hold needs ${cd} ms before it can begin again`);
    if (r3() && p.sanity <= 0) return fail('SANITY_BROKEN', 'your mind is too shaken to hold');
    return null;
  }

  function startHold(pid, kind, nodeId, durationMs) {
    const { ch, err } = newHold(pid, kind, nodeId, durationMs);
    if (err) return { err };
    return { ch };
  }

  function strikeGhost(pid, p, dmg) {
    if (phase() !== 'R3') return fail('WRONG_PHASE', 'the shoggoth can only be struck in R3');
    if (isBossDone()) return fail('ALREADY_COMPLETED', 'it is already banished');
    if (hops(p.nodeId, GHOST_NODE) > STRIKE_RANGE_HOPS) return fail('OUT_OF_RANGE', 'too far from it');
    if (isSuppressed()) return fail('SHOGGOTH_SUPPRESSED', 'it is suppressed; damage is rejected');
    S.boss.damageTaken += dmg; // vestigial HP: tracked, never lethal, never the win
    S.boss.hp = Math.max(0, S.boss.hp - dmg);
    let { crossed: suppressedNow } = damageWindow.record(S.boss, S.vt, pid, dmg, {
      threshold: spare() ? Infinity : SUPPRESS_DAMAGE, windowMs: SUPPRESS_WINDOW_MS, durationMs: SUPPRESSED_DURATION_MS,
    });
    // 4+ seats: the same 50 in 5 s must come from at least two seats (Deep One's two-striker rule).
    if (spare() && damageWindow.total(S.boss, S.vt, SUPPRESS_WINDOW_MS) >= SUPPRESS_DAMAGE &&
        new Set(S.boss.hits.map((x) => x.by)).size >= MIN_DISTINCT_STRIKERS) {
      Object.assign(S.boss, { suppressedUntil: S.vt + SUPPRESSED_DURATION_MS, striker: pid, hits: [] });
      suppressedNow = true;
    }
    if (suppressedNow) suppressGhost(pid);
    p.strikeAt = S.vt;
    log('shoggoth-struck', { playerId: pid, suppressed: isSuppressed() });
    return ok({ targetId: 'shoggoth', damage: dmg, suppressedNow, suppressed: isSuppressed() });
  }

  function strikeShadow(pid, p, tid, dmg) {
    const ph = phase();
    if (!PLAY.includes(ph)) return fail('WRONG_PHASE', 'no shadows to strike right now');
    const e = shadowById(tid); // a hero id (the Chosen included) is never a target: the same NOT_FOUND as any unknown id
    if (!e) return fail('NOT_FOUND', 'that target is not here');
    if (hops(p.nodeId, e.nodeId) > STRIKE_RANGE_HOPS) return fail('OUT_OF_RANGE', 'too far from the target');
    p.strikeAt = S.vt;
    e.health = Math.max(0, e.health - dmg);
    const dead = e.health === 0;
    log('enemy-struck', { playerId: pid, targetId: e.id, dead });
    if (dead) {
      S.shadows.splice(S.shadows.indexOf(e), 1);
      for (const a of S.attacks.filter((x) => x.creatureId === e.id)) dropAttack(a, 'enemy-dead');
      if (ph === 'R1' && !S.rd.tutorialStarted) { S.rd.tutorialStarted = true; issueTutorialLie(pid); } // first death = tutorial hallucination
    }
    return ok({ targetId: e.id, damage: dmg, remainingHealth: e.health, dead });
  }

  // Ritual commands carry the public attempt id: a delayed or replayed answer never reaches another attempt.
  function ritePrecheck(cmd) {
    if (phase() !== 'R3') return fail('WRONG_PHASE', 'the rite is performed in R3');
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
    const possessed = () => (isPossessed(pid) ? fail('POSSESSED', 'you are not yourself') : null);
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
        if (n === 1) return fail('IMPOSSIBLE_SOLO', 'impossible solo: this haunt needs 2 to 8 seats');
        if (n < MIN_PLAYERS || n > MAX_PLAYERS) return fail('INVALID_PARTY', 'host begin locks 2-8 seats');
        if (!playersSorted().every((x) => x.connected)) return fail('SEATS_NOT_CONNECTED', 'every reserved seat must be connected to begin');
        const layoutOk = kit.validateLayout(S.graph);
        if (!layoutOk.ok) return layoutOk;
        S.N = n;
        S.quotas = quotasFor(n);
        S.boss.maxHp = BOSS_HP_PARTY;
        S.boss.hp = S.boss.maxHp;
        S.camp = CAMP.createCampaign(DEFINITION_ID, 'PROGRESSIVE', {
          runId: `shoggoth-${S.opts.roomId}-${S.opts.seed}`,
          hostActorId: S.host,
          layoutId: S.opts.roomId,
          partyAtStart: playersSorted().map((x) => x.id),
          seed: S.opts.seed,
          now: S.real,
        });
        log('begin', { scenarioId: SCENARIO_ID, players: n, bossHpMax: S.boss.maxHp, circle: S.quotas.circle, touchers: S.quotas.touchers, minRetained: S.quotas.minRetained });
        return ok({
          phase: phase(), bossHpMax: S.boss.maxHp, impossibleSolo: false, soloNotice: null,
          quotas: clone(S.quotas), roundLimitMs: ROUND_LIMIT_MS,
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
        if (isBossDone()) return fail('ALREADY_COMPLETED', 'it is already banished');
        const pz = possessed(); if (pz) return pz;
        if (p.nodeId !== CIRCLE_NODE) return fail('WRONG_NODE', `stand at ${CIRCLE_NODE} to hold the circle`);
        if (ph === 'R3' && r.stage !== 'banish') return blocked();
        const rf = holdRefusal(p); if (rf) return rf;
        const h = startHold(pid, CIRCLE_KIND, CIRCLE_NODE, 0); // leased, no elapsed completion
        if (h.err) return h.err;
        p.movingSample = false; // only samples at/after the hold start count toward hands-out-of-view
        log('circle-hold-started', { playerId: pid, nodeId: CIRCLE_NODE });
        return ok(holdResult(h.ch));
      }
      case 'finishCircle': {
        const d = needAct(); if (d) return d;
        if (ph !== 'R2' && ph !== 'R3') return fail('WRONG_PHASE', 'the circle is held in R2 and R3');
        const h = requireOwnHold(pid, CIRCLE_KIND, cmd);
        if (h.err) return h.err;
        cancelHold(pid, 'released');
        return ok({ released: true, nodeId: h.ch.nodeId });
      }
      case 'beginTouch': {
        const d = needAct(); if (d) return d;
        const e = ritePrecheck(cmd); if (e) return e;
        const pz = possessed(); if (pz) return pz;
        if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
        if (p.nodeId !== CURE_NODE) return fail('WRONG_NODE', `touch at ${CURE_NODE}`);
        const c = r.chosen ? player(r.chosen) : null;
        if (r.stage !== 'possession' || !c || c.nodeId !== CURE_NODE) return blocked();
        const rf = holdRefusal(p); if (rf) return rf;
        const h = startHold(pid, TOUCH_KIND, CURE_NODE, cureMs());
        if (h.err) return h.err;
        p.movingSample = false;
        log('touch-started', { playerId: pid, attemptId: riteId() });
        return ok(holdResult(h.ch, { attemptId: riteId(), creditMs: r.cureCreditMs, durationMs: cureMs() }));
      }
      case 'beginYield': {
        const d = needAct(); if (d) return d;
        const e = ritePrecheck(cmd); if (e) return e;
        if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
        if (p.nodeId !== CURE_NODE) return fail('WRONG_NODE', `yield at ${CURE_NODE}`);
        if (r.stage !== 'possession' || r.chosen !== pid) return blocked();
        const rf = holdRefusal(p); if (rf) return rf;
        const h = startHold(pid, YIELD_KIND, CURE_NODE, cureMs());
        if (h.err) return h.err;
        p.movingSample = false;
        log('yield-started', { playerId: pid, attemptId: riteId() });
        return ok(holdResult(h.ch, { attemptId: riteId(), creditMs: r.cureCreditMs, durationMs: cureMs() }));
      }
      case 'finishCure': {
        const d = needAct(); if (d) return d;
        const e = ritePrecheck(cmd); if (e) return e;
        const h = requireOwnHold(pid, spare() && r.chosen !== pid ? TOUCH_KIND : YIELD_KIND, cmd); // 4+ seats: a toucher may finish it too
        if (h.err) return h.err;
        // Credit never completes by wall time: >= cureMs() credited ms AND every cure hold live AT RECEIPT AND the room calm.
        if (!kit.rosterStatus().settled) return fail('ROSTER_UNSETTLED', 'wait for disconnected seats to be reconciled');
        if (r.stage !== 'possession' || (r.chosen !== pid && !spare()) || !cureActive() || !calm() || r.cureCreditMs < cureMs()) {
          plog('cure-blocked', { playerId: pid, creditMs: r.cureCreditMs });
          return blocked();
        }
        completeCure(pid);
        return ok({ cured: true, attemptId: riteId(), stage: r.stage });
      }
      case 'speakTrueName': {
        const d = needAct(); if (d) return d;
        const e = ritePrecheck(cmd); if (e) return e;
        if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
        if (p.nodeId !== MIRROR_NODE) return fail('WRONG_NODE', `speak the name at ${MIRROR_NODE}`);
        if (r.stage !== 'banish' || r.step !== 'idle') return blocked();
        if (spare() && r.failedCaller === pid && S.vt < r.barUntil) return blocked();
        r.step = 'named'; // a tap only: the name string is never stored or sent
        r.caller = pid;
        r.lastAt = S.vt;
        log('TRUE_NAME_SPOKEN', { playerId: pid, attemptId: riteId() });
        return ok({ attemptId: riteId(), step: r.step });
      }
      case 'beginMirror': {
        const d = needAct(); if (d) return d;
        const e = ritePrecheck(cmd); if (e) return e;
        if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
        if (p.nodeId !== MIRROR_NODE) return fail('WRONG_NODE', `hold the mirror at ${MIRROR_NODE}`);
        if (r.stage !== 'banish' || r.step !== 'named' || r.caller !== pid || !circleComplete()) { plog('mirror-blocked', { playerId: pid, step: r.step }); return blocked(); }
        const rf = holdRefusal(p); if (rf) return rf;
        const h = startHold(pid, MIRROR_KIND, MIRROR_NODE, MIRROR_MS);
        if (h.err) return h.err;
        p.movingSample = false; // r1 P2-1: only samples received after the hold starts count, the mirror hold included
        r.step = 'mirror';
        r.creditMs = 0;
        r.lastAt = null;
        dropAttacksAimedAt(pid, 'target-lit'); // inside the command: a tell aimed at the now-lit Caller never waits for a later tick
        log('mirror-started', { playerId: pid, attemptId: riteId() });
        return ok(holdResult(h.ch, { attemptId: riteId(), creditMs: 0, durationMs: MIRROR_MS }));
      }
      case 'finishMirror': {
        const d = needAct(); if (d) return d;
        const e = ritePrecheck(cmd); if (e) return e;
        const h = requireOwnHold(pid, MIRROR_KIND, cmd);
        if (h.err) return h.err;
        // Credit never completes by wall time: >= 5000 credited ms AND the circle complete AT RECEIPT.
        if (!kit.rosterStatus().settled) return fail('ROSTER_UNSETTLED', 'wait for disconnected seats to be reconciled');
        if (r.stage !== 'banish' || r.step !== 'mirror' || r.caller !== pid || p.nodeId !== MIRROR_NODE ||
            !circleComplete() || r.creditMs < MIRROR_MS) {
          plog('mirror-blocked', { playerId: pid, creditMs: r.creditMs });
          return blocked();
        }
        completeBanish(pid);
        return ok({ completed: true, banished: true, outcome: BANISHED_OUTCOME, nodeId: MIRROR_NODE });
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
        const pz = possessed(); if (pz) return pz;
        if (typeof cmd.targetId !== 'string' || !cmd.targetId.trim()) return fail('INVALID_COMMAND', 'targetId required');
        if (cmd.weapon !== undefined && cmd.weapon !== 'sword' && cmd.weapon !== 'punch') return fail('INVALID_COMMAND', 'weapon must be sword or punch');
        if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
        if (p.strikeAt !== null && S.vt - p.strikeAt < STRIKE_COOLDOWN_MS) return fail('COOLDOWN', 'strike is cooling down');
        const dmg = force(S, cmd.weapon === 'punch' ? PUNCH_DAMAGE : STRIKE_DAMAGE);
        const tid = cmd.targetId.trim();
        return tid === 'shoggoth' ? strikeGhost(pid, p, dmg) : strikeShadow(pid, p, tid, dmg);
      }
      case 'revive': {
        const d = needAct(); if (d) return d;
        if (!PLAY.includes(ph)) return fail('WRONG_PHASE', 'no revives outside a round');
        const pz = possessed(); if (pz) return pz; // r1 P1-2: the Chosen cannot revive anyone while possessed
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
    if (isPossessed(pid)) roles.push('chosen');
    if (S.rite.caller === pid && S.rite.step !== 'idle') roles.push('caller');
    if (circleHoldOf(pid)) roles.push('circle');
    if (touchHoldOf(pid)) roles.push('toucher');
    if (yieldHoldOf(pid)) roles.push('yielding');
    return roles;
  }

  function ritualView() {
    const r = S.rite;
    const live = r3();
    const holders = playersSorted().filter((p) => circleHoldOf(p.id)).map((p) => p.id);
    return {
      active: live,
      stage: r.stage,
      step: r.step,
      attemptId: riteId(),
      callerId: r.step === 'idle' ? null : r.caller,
      creditMs: r.step === 'mirror' ? r.creditMs : 0,
      durationMs: MIRROR_MS,
      intensity: r.intensity,
      chosenId: possessedId(),
      throughRemainingMs: live && r.stage === 'through' && r.throughAt !== null ? Math.max(0, r.throughAt - S.vt) : null,
      cure: {
        nodeId: CURE_NODE,
        required: touchersRequired(),
        toucherIds: playersSorted().filter((p) => touchHoldOf(p.id)).map((p) => p.id),
        yielding: Boolean(r.chosen && yieldHoldOf(r.chosen)),
        creditMs: r.stage === 'possession' ? r.cureCreditMs : 0,
        durationMs: cureMs(),
        calm: calm(),
        done: r.cured,
      },
      circle: {
        nodeId: CIRCLE_NODE,
        required: circleNeed(S.players.size),
        holderIds: holders,
        complete: S.camp && r.stage === 'banish' ? circleComplete() : false,
      },
      mirrorNodeId: MIRROR_NODE,
    };
  }

  function getSnapshot(pid, opts) {
    const ph = phase();
    const me = pid ? player(pid) : null;
    const myHold = me ? S.holds.get(me.id) || null : null;
    const suppressed = isSuppressed();
    const hold = myHold ? kit.holdView(myHold) : null;
    if (hold && hold.kind === MIRROR_KIND) {
      hold.remainingMs = Math.max(0, MIRROR_MS - S.rite.creditMs); // self view counts down credited progress
      hold.completeAt = S.vt + hold.remainingMs;
    } else if (hold && (hold.kind === TOUCH_KIND || hold.kind === YIELD_KIND)) {
      hold.remainingMs = Math.max(0, cureMs() - S.rite.cureCreditMs);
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
    if (me && !me.downed && PLAY.includes(ph) && !isPossessed(me.id)) {
      for (const e of S.shadows) if ((d.has(e.nodeId) ? d.get(e.nodeId) : Infinity) <= STRIKE_RANGE_HOPS) strikeTargets.push(e.id);
      if (ph === 'R3' && !suppressed && !isBossDone() && (d.has(GHOST_NODE) ? d.get(GHOST_NODE) : Infinity) <= STRIKE_RANGE_HOPS) strikeTargets.push('shoggoth');
    }

    const lies = me
      ? S.lies.filter((l) => l.viewerId === me.id && l.expiresAt > S.vt).map((l) => ({
        id: l.id, kind: l.kind, claimNodeId: l.claimNodeId, claimPlayerId: l.claimPlayerId, label: l.label,
        tutorial: l.tutorial, remainingMs: l.expiresAt - S.vt,
      }))
      : [];

    const snap = {
      type: 'snapshot',
      scenarioId: SCENARIO_ID,
      at: S.vt,
      stopGeneration: S.stopGeneration,
      round: { id: 'SHOGGOTH', scenarioId: SCENARIO_ID, state: ph, complete: TERMINAL.includes(ph) && ph !== 'STOPPED' },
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
        lies,
        hold,
        holdReadyInMs: holdCooldownMs(me),
      } : null,
      players,
      nodes,
      shoggoth: {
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
      creature: { species: 'shoggoth', nodeId: GHOST_NODE, frozen: true },
      haunt: {
        scenarioId: SCENARIO_ID,
        phase: ph,
        host: S.host,
        hostPaused: S.hostPaused,
        pauseReason: S.hostPaused ? 'host-disconnected' : null,
        minPlayers: MIN_PLAYERS,
        impossibleSolo: S.camp ? false : S.players.size < MIN_PLAYERS,
        soloNotice: !S.camp && S.players.size < MIN_PLAYERS ? 'impossible solo' : null,
        quotas: clone(lobbyQuotas()),
        round: {
          limitMs: ROUND_LIMIT_MS,
          remainingMs: S.roundDeadlineAt === null ? null : Math.max(0, S.roundDeadlineAt - S.vt),
        },
        ritual: ritualView(),
        shadowCount: S.shadows.length,
        breather: ph.startsWith('BREATHER') ? { remainingMs: Math.max(0, BREATHER_MS - S.breatherElapsed) } : null,
        wave: activeLogicalPhase() === 'R2' ? { index: S.rd.wave, total: R2_WAVES } : null,
        enemies,
        strikeTargets,
        attacks: S.attacks.map((a) => ({
          id: a.id, creatureId: a.creatureId, targetId: a.targetId, hitInMs: Math.max(0, a.hitAt - S.vt),
          nodeId: a.creatureId === 'shoggoth' ? a.lockedNode : null,
        })),
        revives: S.revives.map((x) => ({ reviverId: x.reviverId, targetId: x.targetId, remainingMs: Math.max(0, x.completeAt - S.vt) })),
      },
    };
    if (opts && opts.director === true) {
      // Director/host view only: every hallucination and the private log. Never served to a player.
      snap.director = {
        lies: clone(S.lies),
        beat: S.rd.beat,
        privateLog: clone(S.privateLog),
      };
    }
    return snap;
  }

  // ------------------------------------------------------------ checkpoint / restore
  // Server-private full state (carries every lie and the private log): persisted, never served to a client. The result is a
  // deep clone, so it can never change when the engine keeps running.
  function checkpoint() {
    return clone(Object.assign({ v: 1, scenarioId: SCENARIO_ID, opts: S.opts }, kit.checkpointCore(), {
      N: S.N,
      quotas: S.quotas,
      rite: S.rite,
      lies: S.lies,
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
      nextDrainAt: S.nextDrainAt,
    }));
  }

  function restore(cp, realNow) {
    const c = clone(typeof cp === 'string' ? JSON.parse(cp) : cp);
    S = build(c.opts);
    kit.restoreCore(c, seatDefaults, realNow);
    S.N = c.N || 0;
    S.quotas = c.quotas || null;
    S.rite = Object.assign(freshRite(), c.rite || {});
    // a checkpoint without the pass clock starts it now, so a restored Chosen is not swapped at once
    if (S.rite.stage === 'possession' && S.rite.passAt === null) S.rite.passAt = S.vt + CHOSEN_PASS_MS;
    S.lies = c.lies || [];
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
    S.nextDrainAt = c.nextDrainAt ?? null;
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
  createShoggothHaunt,
  createHaunt: createShoggothHaunt,
  SCENARIO_ID,
  DEFINITION_ID,
  BANISHED_OUTCOME,
  RECOVERED_X3_OUTCOME,
  PARTY_WIPED_OUTCOME,
  INSUFFICIENT_ROSTER_OUTCOME,
  ROUND_TIME_UP_OUTCOME,
  CIRCLE_NODE,
  CURE_NODE,
  MIRROR_NODE,
  GHOST_NODE,
  CIRCLE_KIND,
  MIRROR_KIND,
  TOUCH_KIND,
  YIELD_KIND,
  PLAYABLE_NODES,
  SPAWN_CYCLE,
  STAGES,
  ITEM_CAPACITY,
  MIN_PLAYERS,
  MAX_PLAYERS,
  MIRROR_MS,
  SPARE_MIN_PLAYERS,
  CHOSEN_PASS_MS,
  MIRROR_CAP_MS,
  MIN_DISTINCT_STRIKERS,
  CURE_MS,
  CURE_SPARE_MS,
  CURE_SPARE_SLIP_MS,
  CURE_TOUCHERS_CAP,
  CURE_SLIP_MS,
  THROUGH_MS,
  RITE_IDLE_MS,
  INTENSITY_CAP,
  BEAT_MS,
  DRAIN_EVERY_MS,
  DRAIN_SANITY,
  CIRCLE_BREAK_SAMPLES,
  POSE_GAP_MS,
  LIE_SHOW_MS,
  RECOVERY_LOSS,
  ROUND_LIMIT_MS,
  STEP_FIRST_MS,
  STEP_EVERY_MS,
  STEP_TELL_MS,
  BANISH_STEP_MS,
  STEP_DAMAGE,
  SANITY_REGEN,
  SANITY_BROKEN_REASON,
  HOLD_COOLDOWN_MS,
  HOLD_COOLDOWN_REASONS,
  CIRCLE_CAP_MS,
  CHOSEN_PICK_PUBLIC,
  CURE_HEAL,
  ATTACK_STAGGER_MS,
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
  SHADOW_TELL_MS,
  SIDESTEP_WINDOW_MS,
  R1_SHADOW_COUNT,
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
  LIE_LABELS,
  LIE_KINDS,
  quotasFor,
};
