'use strict';

/*
 * The Moult full-haunt authoritative loop director (H3-03.the-moult, "The moult"; solo branch H3-03.the-moult.solo-no-traitor).
 *
 * Pure, clock-injected (`advanceTo(realMs)`), seeded deterministic RNG (no wall clock, no unseeded randomness), built on
 * haunt-kit.js (clock, phases, ALL-STOP, seats, holds, command envelope/replay, judgement gate, checkpoint core).
 * Binding spec: C:/haunt-work/wave14/specs/H3-03-moult.md (DESIGN DRAFT: source thaw duration and phase predicates are null).
 * Tags: SOURCE = from the slice / L02, LOCKED = owner lock, DESIGN DRAFT = chosen by the spec, Ian may override.
 *
 * Fiction: a Grey moults at the vent (`mouth`) into an M16 parasite beast. One seat of a multiplayer party is the Taken (a
 * SERVER-ONLY secret). The party collects 3 evidence pieces, names the Taken (vote), then a Caller speaks the true name at the
 * mirror (`spine`, 5000 ms hold) while the Striker's 50-in-5 s threshold suppression holds the beast off and nobody is frozen.
 * A wrong naming adds one tier = one more evidence piece AND one more frozen hero per beam; it never changes speed.
 * Solo = No-Traitor: no Taken, no vote; proof + the same banish hold.
 *
 * Flow: LOBBY -> begin -> PREP -> start -> R1 (3 greylings, tutorial beam) -> BREATHER_1 -> R2 (2 waves x 2, a real beam, thaw
 * rehearsal) -> BREATHER_2 -> R3 (evidence -> vote -> suppress -> true name) -> COMPLETE | FAILED.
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

const SCENARIO_ID = 'H3-03.the-moult';
const SOLO_SCENARIO_ID = 'H3-03.the-moult.solo-no-traitor';
const DEFINITION_ID = 'campaign.tribute-is-due.draft';
const NAMED_OUTCOME = 'MOULT_NAMED';
const COMPLETE_OUTCOME = 'MOULT_COMPLETE'; // loss: the third wrong naming completes the moult
const RECOVERED_X3_OUTCOME = 'MOULT_RECOVERED_X3';
const ALL_FROZEN_OUTCOME = 'MOULT_ALL_FROZEN';
const PARTY_WIPED_OUTCOME = 'PARTY_WIPED';
const INSUFFICIENT_ROSTER_OUTCOME = 'INSUFFICIENT_ROSTER';
const ROUND_TIME_UP_OUTCOME = 'ROUND_TIME_UP';

// Room graph roles (SOURCE: web-haunt-definitions.json H3-03.the-moult roles + dev fixture evidence nodes).
const EVIDENCE_NODES = ['hall', 'corner-a', 'corner-b']; // SOURCE dev fixture: evidence 1, 2, 3
const EXTRA_EVIDENCE_NODES = ['spine', 'tribute-door', 'hall-fork']; // DESIGN DRAFT: extra piece per wrong naming, playable nodes only
const MIRROR_NODE = 'spine'; // SOURCE mirror-caller
const BEAST_NODE = 'mouth'; // SOURCE vent-seal: the moulted beast stands at the vent
const ITEM_CAPACITY = 2; // Portable offerings only (shared rule)
const SPAWN_CYCLE = ['corner-a', 'corner-b', 'spine']; // repeating greyling spawn order (shared rule)

const MIN_PLAYERS = 1; // SOURCE haunt-definitions minPlayers 1 (solo branch)
const MIN_RETAINED_MULTI = 2; // DESIGN DRAFT: no solo carry, never convert multiplayer to solo
const EVIDENCE_COUNT = 3; // SOURCE evidenceCount
// r2: evidence holds are CONCURRENT (any number of holders on any staged piece, first finish collects). The hold length, the greyling
// crowd and the beam beat are per party size (R3_BY_N below): a lone hero cannot be both holder and escort.
// r3 P1-1: after a wrong naming the beams come faster than the full hold, so extra pieces take a hold shorter than a seat's longest
// beam gap (at every size and tier some seat gets >= 10000 ms between beams; tier 2 of a trio starves the seat nearest the beast).
// DESIGN DRAFT.
const EXTRA_HOLD_MS = 8000;
const TRUE_NAME_MS = 5000; // SOURCE sealDurationMs
const THAW_MS = 2000; // DESIGN DRAFT: source thaw duration is null (SPEC_BLOCKED_DRAFT_NO_DURATION)
const BEAM_TELL_MS = 2000; // SOURCE freezeLockMs (DRAFT_POST_MOULT)
const R3_FIRST_BEAM_MS = 6000; // DESIGN DRAFT (pacing r1): the first R3 beam lands soon after entry, not after 30 s
const NAME_WINDOW_MS = 40000; // DESIGN DRAFT (r2): the deliberation window; a unanimous electorate resolves at once, otherwise a strict majority resolves at window end
const VOTE_SPLIT_COOLDOWN_MS = 10000; // overseer r2: after VOTE_SPLIT a new vote can be called (by the first ballot) once 10 s have passed
const HOLD_REBEGIN_COOLDOWN_MS = 3000; // overseer r2: cancelling a hold starts a re-begin cooldown for that seat (no begin / cancel dodge)
const R3_GREY_STAGGER_MS = 600; // DESIGN DRAFT (stagger lesson): spawn serial slot k (0..2) attacks k * 600 ms later, so a wave is never one volley
const R3_GREY_STAGGER_SLOTS = 3;
const R3_REFILL_FIRST_MS = 10000; // first refill, offset from the first beam (6 s) and the beam beat
const TUTORIAL_FREEZE_MS = 5000; // DESIGN DRAFT: R1 tutorial freeze thaws itself
const SOLO_THAW_MS = 7000; // DESIGN DRAFT: nobody can thaw a solo
const SOLO_SAFE_MS = 15000; // 23 Dec phone test: every proof draws a beam, so a lone player was frozen most of the round
const WRONG_CAP = 3; // DESIGN DRAFT: tier cap, third wrong naming completes the moult
const WRONG_TIER_GAIN = 1; // SOURCE wrongTakenTierGain (DRAFT)
const RECOVERY_LOSS = 3; // overseer ruling: the third recovery loses
const CLUE_MIN_OTHERS = 3; // DESIGN DRAFT: a clue never identifies the Taken outright
const ROUND_LIMIT_MS = 300000; // DESIGN DRAFT anti-stall backstop per active round -> ROUND_TIME_UP

const BOSS_HP_PARTY = 200; // LOCKED (vestigial: no kill win)
const BOSS_HP_SOLO = 100; // LOCKED
const STRIKE_DAMAGE = 20; // LOCKED base hit
const STRIKE_COOLDOWN_MS = 1000;
const STRIKE_RANGE_HOPS = 1;
const SUPPRESS_DAMAGE = 50; // LOCKED threshold: 50 damage ...
const SUPPRESS_WINDOW_MS = 5000; // ... in 5 s ...
const SUPPRESSED_DURATION_MS = 12000; // ... DESIGN DRAFT R3 suppression 12 s (includes the 2 s stun)
const STRIKER_POOL_DAMAGE = 40; // overseer r2: seats OTHER than the finishing Caller dealt >= 40 damage between them inside the stun window (pooled)

const GREY_HEALTH = 20; // LOCKED swarm
const GREY_DAMAGE = 10; // LOCKED swarm
const GREY_MOVE_EVERY_MS = 4000;
const GREY_ATTACK_EVERY_MS = 6000;
const GREY_TELL_MS = 1000;
const SIDESTEP_WINDOW_MS = 500;
const R1_GREY_COUNT = 3;
// DESIGN DRAFT (pacing r2): R3 pressure by party size (index = N; N > 6 uses row 6 and adds one greyling per extra seat).
// greys = refill target, holdMs = evidence hold, beatMs = beam cadence (after the first beam at entry + 6 s), atkMs = an R3 greyling's
// first attack after it spawns (overseer r2: 2 s at N >= 4, the reviewer's measured set; gentler below so a split duo is not wiped).
const R3_BY_N = [null,
  { greys: 1, holdMs: 30000, beatMs: 45000, atkMs: 10000, refillMs: 40000 }, // solo: hard. Nothing to wait for (no vote), so its length is the work itself
  { greys: 2, holdMs: 21000, beatMs: 14000, atkMs: 5000, refillMs: 20000 },
  { greys: 3, holdMs: 24000, beatMs: 15000, atkMs: 3500, refillMs: 15000 },
  { greys: 6, holdMs: 28000, beatMs: 15000, atkMs: 2000, refillMs: 15000 },
  { greys: 7, holdMs: 24000, beatMs: 10000, atkMs: 2000, refillMs: 15000 },
  { greys: 8, holdMs: 25000, beatMs: 10000, atkMs: 2000, refillMs: 15000 },
];
const r3Row = (n) => R3_BY_N[Math.min(6, Math.max(1, n))];
const r3GreysFor = (n) => r3Row(n).greys + Math.max(0, n - 6);
const evidenceHoldFor = (n) => r3Row(n).holdMs;
const beatMsFor = (n) => r3Row(n).beatMs;
const r3AtkFor = (n) => r3Row(n).atkMs;
const refillMsFor = (n) => r3Row(n).refillMs;
const R2_WAVES = 2;
const GREYS_PER_WAVE = 2;

const PLAYER_HP = 100;
const PLAYER_SANITY = 100;
const REVIVE_MS = 3000;
const REVIVE_HP = 50;
const REVIVE_SANITY = 0;
const TRACKING_IMMUNITY_DELAY_MS = 2500;

const cmpStr = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

function createMoultHaunt(options = {}) {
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
      cancelPlayerChannels: cancelPlayerExtras,
      holdPriority: (ch) => (ch.kind === 'moult-name' ? 1 : 0),
      onHoldCancelled,
      isChannelling: (pid) => S.revives.some((r) => r.reviverId === pid),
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
    phase, activeLogicalPhase, isPlay, log, plog, player, playersSorted, livingSeats,
    holdByKind, isBusy, newHold, holdResult, cancelHold,
    advanceTo, doAllStop, forceAllStop, addPlayer, setConnected, setTrackingState, expireSeats, getLog, getRecentLog,
  } = kit;

  // ------------------------------------------------------------ build / state
  const seatDefaults = () => ({
    nodeId: 'hall', hp: PLAYER_HP, sanity: PLAYER_SANITY,
    frozen: false, frozenTutorial: false, frozenDropped: false, frozenAt: null, thawAt: null, strikeAt: null,
    clues: [], // PRIVATE: evidence clues, served only to this seat and the Director
    holdCdUntil: null, // r2: a hold this seat let go of starts a re-begin cooldown
  });

  const freshRound = () => ({ tutorialStarted: false, wave: 0 });
  // electorate: FROZEN when the vote opens (every seat not yet expired); null while the vote is closed.
  // splitUntil: after a VOTE_SPLIT the vote is closed until then; the first ballot after it calls a new vote.
  const freshVote = () => ({ attempt: 1, ballots: {}, electorate: null, readyAt: null, seq: 0, ballotSeq: {}, splitUntil: null });

  function build(opts) {
    const layout = contract.layouts.find((l) => l.roomId === opts.roomId);
    if (!layout) throw new TypeError(`unknown room ${opts.roomId}`);
    const seed = (Number.isInteger(opts.seed) ? opts.seed : 0) >>> 0;
    const matchNonce = opts.matchNonce !== undefined ? normalizeNonce(opts.matchNonce) : 0;
    const startAt = Number.isFinite(opts.startAt) ? Math.floor(opts.startAt) : 0;
    const trackingImmunityDelayMs = floorMs(opts.trackingImmunityDelayMs, TRACKING_IMMUNITY_DELAY_MS);
    const pauseOnHostDisconnect = opts.pauseOnHostDisconnect !== false;
    const savedOpts = { roomId: opts.roomId, seed, matchNonce, startAt, pauseOnHostDisconnect, trackingImmunityDelayMs };
    const { graph: nodes, offerings } = fixture.config();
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
      items: new Map(offerings.map((it) => [it.id, { ...it, typeId: 'OFFERING', state: 'STAGED', carriedBy: null }])),
      camp: null,
      preStopCamp: null,
      N: 0,
      solo: false,
      minRetained: 0,
      takenId: null, // SERVER-ONLY SECRET: never in a public log, public view or error
      takenGone: false, // PUBLIC after TAKEN_LOST: the Taken fled; the rest of the run is No-Traitor (evidence still required)
      exposed: false, // the name step is satisfied (correct naming or TAKEN_LOST); solo satisfies it at proof
      namedId: null, // set only on a CORRECT naming (public from then on)
      wrong: 0, // wrong-naming tier
      cleared: [], // publicly cleared seats (sorted)
      evidence: [],
      vote: freshVote(),
      greys: [],
      greySerial: 0,
      spawnCursor: 0,
      attacks: [],
      atkN: 0,
      beam: null,
      beamN: 0,
      lastBeamIds: [], // the seats the previous beam chose (public data): re-picks rotate
      rd: freshRound(),
      boss: {
        ...damageWindow.create(), hp: BOSS_HP_PARTY, maxHp: BOSS_HP_PARTY, damageTaken: 0, recoveries: 0,
        named: false, namedBy: null, namedAt: null, outcome: null, completedAt: null,
        contrib: {}, // damage per actor inside the window that opened the stun (the Striker rule)
      },
      revives: [],
      roundDeadlineAt: null,
      nextBeatAt: null,
      nextRefillAt: null,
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
  const frozenHeroes = () => playersSorted().filter((p) => p.frozen);
  const frozenWaiting = () => frozenHeroes().some((p) => p.connected); // r3 P1-2: somebody the party can actually thaw
  const isAble = (p) => Boolean(p) && p.connected && !p.downed && !p.frozen && p.trackingState === 'tracking';
  const isTargetable = (p) => isAble(p) && !p.trackingImmune;
  // Overseer r2 (no free dodge): starting a hold, thaw or revive grants NO immunity. Only the COMMITTED final channel (the Caller's
  // true-name hold) is immune, and only when it was already running when the tell opened (a hold begun mid-tell never dodges it).
  const callerHold = (p) => { const h = S.holds.get(p.id); return h && h.kind === 'moult-name' ? h : null; };
  const shielded = (p, tellAt) => { const h = callerHold(p); return Boolean(h && (tellAt === undefined || h.startedAt < tellAt)); };
  // Beam victims ignore tracking blips: a hero is a valid beam target while connected, up and not protected (>= 2500 ms lost).
  const beamEligible = (p, tellAt) => p.connected && !p.downed && !p.frozen && !(S.solo && S.vt < (p.thawedAt ?? -Infinity) + SOLO_SAFE_MS) && !p.trackingImmune && !shielded(p, tellAt);
  const ableHeroes = () => playersSorted().filter(isAble);
  const isSuppressed = () => damageWindow.suppressed(S.boss, S.vt);
  const isBossDone = () => S.boss.named;
  const soloHard = () => (S.camp ? S.solo : S.players.size <= 1);
  const minRetainedFor = (n) => (n <= 1 ? 1 : MIN_RETAINED_MULTI);
  const lobbyMinRetained = () => (S.camp ? S.minRetained : minRetainedFor(Math.max(1, S.players.size)));
  const holdsOrdered = () => kit.holdEntriesByPriority().map(([, ch]) => ch);
  const liveAt = (ch, at) => ch.stopGeneration === S.stopGeneration && ch.leaseExpiresAt > at;
  const attemptId = () => `vote-a${S.vote.attempt}`; // public counter only
  const evidenceDone = () => S.evidence.length >= EVIDENCE_COUNT && S.evidence.every((e) => e.state === 'COLLECTED');
  const evidenceCollected = () => S.evidence.filter((e) => e.state === 'COLLECTED').length;
  const nameStepDone = () => S.exposed; // correct naming, TAKEN_LOST, or the solo Director's call
  const clearBossWindow = () => { damageWindow.clear(S.boss); S.boss.contrib = {}; };
  // Overseer r2 striker rule: the seats OTHER than the (finishing) Caller dealt >= 40 damage BETWEEN THEM inside the stun window, and at
  // least one of them is still able. Pooled, so 20/20/20 is legal at N>=3 and a duo Caller cannot one-tap carry.
  const strikerPool = (callerId) => {
    const ids = Object.keys(S.boss.contrib || {}).filter((id) => id !== callerId && player(id)).sort(cmpStr);
    return { ids, damage: ids.reduce((a, id) => a + S.boss.contrib[id], 0), able: ids.some((id) => isAble(player(id))) };
  };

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

  // ------------------------------------------------------------ greylings (swarm)
  function spawnGrey() {
    // Overseer r2: R3 greylings spawn at the uncollected evidence nodes (public data), and attack 2 s after spawning.
    const r3 = phase() === 'R3';
    const ward = r3 ? S.evidence.filter((x) => x.state === 'STAGED').map((x) => x.nodeId) : [];
    const nodes = (ward.length ? ward : SPAWN_CYCLE).filter((id) => S.graph.get(id) && !S.graph.get(id).forbidden);
    const nodeId = nodes[S.spawnCursor % nodes.length];
    S.spawnCursor += 1;
    S.greySerial += 1; // public spawn serial, independent of every private draw
    const e = {
      id: `grey-${S.greySerial}`, serial: S.greySerial, nodeId, health: GREY_HEALTH, spawnedAt: S.vt,
      nextMoveAt: S.vt + GREY_MOVE_EVERY_MS, nextAtkAt: S.vt + (r3 ? r3AtkFor(S.N) + ((S.greySerial - 1) % R3_GREY_STAGGER_SLOTS) * R3_GREY_STAGGER_MS : GREY_ATTACK_EVERY_MS),
    };
    S.greys.push(e);
    log('greyling-spawned', { enemyId: e.id, nodeId });
    return e;
  }
  const greyById = (id) => S.greys.find((e) => e.id === id) || null;

  function dropAttack(a, reason) {
    const idx = S.attacks.indexOf(a);
    if (idx !== -1) S.attacks.splice(idx, 1);
    log('attack-cancelled', { id: a.id, creatureId: a.creatureId, targetId: a.targetId, reason });
  }
  function dropAttacksAimedAt(pid, reason) {
    for (const a of S.attacks.slice()) if (a.targetId === pid) dropAttack(a, reason);
  }

  // Only the committed Caller (true-name hold) is never a valid target (brute re-board ruling); evidence and thaw holders are hittable.
  function nearestTargets(fromNode, maxHops) {
    const d = distMap(fromNode);
    return playersSorted().filter((p) => isTargetable(p) && !shielded(p))
      .map((p) => ({ p, dist: d.has(p.nodeId) ? d.get(p.nodeId) : Infinity }))
      .filter((x) => x.dist <= maxHops)
      .sort((a, b) => (a.dist - b.dist) || cmpStr(a.p.nodeId, b.p.nodeId) || cmpStr(a.p.id, b.p.id));
  }

  function moveGrey(e) {
    const near = nearestTargets(e.nodeId, Infinity);
    if (!near.length || near[0].dist === 0) return;
    const toTarget = distMap(near[0].p.nodeId);
    const here = toTarget.get(e.nodeId);
    const hopsTo = S.graph.get(e.nodeId).connections.filter((n) => S.graph.get(n) && !S.graph.get(n).forbidden)
      .filter((n) => toTarget.get(n) === here - 1).sort(cmpStr);
    if (!hopsTo.length) return;
    e.nodeId = hopsTo[0];
    log('enemy-moved', { enemyId: e.id, nodeId: e.nodeId });
  }

  function startGreyAttack(e) {
    const near = nearestTargets(e.nodeId, 1);
    if (!near.length) return;
    const t = near[0].p;
    const atk = { id: `atk-${++S.atkN}`, creatureId: e.id, targetId: t.id, lockedNode: t.nodeId, startedAt: S.vt, hitAt: S.vt + GREY_TELL_MS, gen: S.stopGeneration };
    S.attacks.push(atk);
    log('attack-started', { id: atk.id, creatureId: e.id, targetId: t.id, hitInMs: GREY_TELL_MS });
  }

  function resolveDueAttacks() {
    for (const a of S.attacks.slice().sort((x, y) => (x.hitAt - y.hitAt) || cmpStr(x.id, y.id))) {
      if (!S.attacks.includes(a)) continue;
      const e = greyById(a.creatureId);
      const t = player(a.targetId);
      if (a.gen !== S.stopGeneration) dropAttack(a, 'stop-generation');
      else if (!e) dropAttack(a, 'enemy-dead');
      else if (!t || !t.connected || t.downed || t.frozen || t.trackingImmune) dropAttack(a, 'target-incapacitated');
      else if (S.vt >= a.hitAt) {
        S.attacks.splice(S.attacks.indexOf(a), 1);
        if (shielded(t, a.startedAt)) {
          log('attack-resolved', { id: a.id, creatureId: e.id, targetId: t.id, outcome: 'missed' });
        } else if (t.nodeId === a.lockedNode && hops(e.nodeId, t.nodeId) <= 1) {
          log('attack-resolved', { id: a.id, creatureId: e.id, targetId: t.id, outcome: 'hit' });
          damage(t.id, GREY_DAMAGE, 'greyling-attack');
        } else {
          log('attack-resolved', { id: a.id, creatureId: e.id, targetId: t.id, outcome: 'missed' });
        }
      }
      if (!PLAY.includes(phase())) return;
    }
  }

  function scheduleGreys() {
    for (const e of S.greys.slice().sort((a, b) => a.serial - b.serial)) {
      if (S.vt >= e.nextAtkAt) {
        e.nextAtkAt = S.vt + GREY_ATTACK_EVERY_MS;
        if (!S.attacks.some((a) => a.creatureId === e.id)) startGreyAttack(e);
      }
      if (S.vt >= e.nextMoveAt) {
        e.nextMoveAt = S.vt + GREY_MOVE_EVERY_MS;
        if (!S.attacks.some((a) => a.creatureId === e.id)) moveGrey(e);
      }
    }
  }

  // ------------------------------------------------------------ damage / down / revive
  function damage(pid, amount, source) {
    const p = player(pid);
    if (!p || p.downed || !isPlay() || !Number.isInteger(amount) || amount <= 0) return false;
    p.hp = Math.max(0, p.hp - soak(p, amount));
    log('hit', { playerId: pid, source });
    // Positive HP damage interrupts the actor's channel, EXCEPT an evidence or thaw hold: being hit deals damage only (the 20 Dec lesson).
    const own = S.holds.get(pid);
    if (!(own && (own.kind === 'moult-evidence' || own.kind === 'moult-thaw'))) cancelHold(pid, 'bearer-damaged');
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

  function completeRevives() {
    const due = S.revives.filter((r) => S.vt >= r.completeAt)
      .sort((x, y) => (x.completeAt - y.completeAt) || cmpStr(x.reviverId, y.reviverId)); // concurrent revives: the first to finish wins
    if (!due.length) return;
    S.revives = S.revives.filter((r) => !due.includes(r));
    for (const r of due) {
      if (!reviveValid(r)) { log('revive-cancelled', { reviverId: r.reviverId, targetId: r.targetId, reason: 'invalidated' }); continue; }
      kit.revive(r.targetId, { by: r.reviverId });
    }
  }

  // ------------------------------------------------------------ the beam (freeze) and thaw
  // Valid target = beamEligible (holders included). Ordered by PUBLIC data only: hops from the beast, node, id.
  // Overseer r2 (P2-7): in a party the beam never targets everyone (k <= N - 1, so somebody can always thaw); the tier cost the cap
  // removes becomes a SHORTER beat of single-target beams (beamPeriod), staggered one per beat and never two on one beat.
  const beamWanted = () => (phase() === 'R3' ? 1 + S.wrong * WRONG_TIER_GAIN : 1);
  const beamCap = () => (S.solo ? 1 : Math.max(1, S.N - 1));
  const beamPeriod = () => Math.floor(beatMsFor(S.N) / (1 + Math.max(0, beamWanted() - beamCap())));
  function beamTargets() {
    const d = distMap(BEAST_NODE);
    // Re-picks ROTATE (20 Dec lesson): the seats the previous beam chose go last, so one hold near the beast is never starved forever.
    const lastBeam = (id) => (S.lastBeamIds.includes(id) ? 1 : 0);
    const pool = playersSorted().filter((p) => beamEligible(p))
      .sort((a, b) => (lastBeam(a.id) - lastBeam(b.id)) || ((d.get(a.nodeId) ?? Infinity) - (d.get(b.nodeId) ?? Infinity)) || cmpStr(a.nodeId, b.nodeId) || cmpStr(a.id, b.id));
    // A party always keeps someone free to thaw: never more than (valid heroes - 1). A lone solo thaws itself on a timer.
    const k = Math.min(beamWanted(), beamCap(), S.solo ? pool.length : pool.length - 1);
    return pool.slice(0, Math.max(0, k));
  }

  function startBeam(tutorial) {
    // A safety stop may carry a re-announced beam across the next beat. Never overwrite that tell.
    if (S.beam) return false;
    const targets = beamTargets();
    S.beamN += 1;
    const beamId = `beam-${S.beamN}`; // public beat count, never derived from who was chosen
    if (!targets.length) { log('beam-skipped', { beamId, reason: 'no-target' }); return false; }
    S.lastBeamIds = targets.map((p) => p.id);
    S.beam = { id: beamId, targetIds: targets.map((p) => p.id), startedAt: S.vt, resolveAt: S.vt + BEAM_TELL_MS, tutorial: Boolean(tutorial), gen: S.stopGeneration };
    log('MOULT_BEAM', { beamId, targetIds: S.beam.targetIds.slice(), resolveInMs: BEAM_TELL_MS, tutorial: Boolean(tutorial) });
    return true;
  }

  function resolveBeam() {
    const b = S.beam;
    if (!b || S.vt < b.resolveAt) return;
    S.beam = null;
    if (b.gen !== S.stopGeneration) return;
    for (const pid of b.targetIds.slice().sort(cmpStr)) {
      const p = player(pid);
      if (p && beamEligible(p, b.startedAt)) freeze(p, b.tutorial); // a tracking blip or a hold begun mid-tell never dodges an open tell
      else log('beam-fizzled', { beamId: b.id, targetId: pid });
    }
    log('beam-resolved', { beamId: b.id });
  }

  function freeze(p, tutorial) {
    p.frozen = true;
    p.frozenTutorial = Boolean(tutorial);
    p.frozenAt = S.vt;
    p.frozenDropped = false;
    p.thawAt = tutorial ? S.vt + TUTORIAL_FREEZE_MS : (S.solo ? S.vt + SOLO_THAW_MS : null);
    cancelHold(p.id, 'frozen');
    cancelPlayerExtras(p.id, 'frozen');
    dropAttacksAimedAt(p.id, 'target-frozen');
    log('player-frozen', { playerId: p.id, nodeId: p.nodeId, tutorial: Boolean(tutorial) });
  }

  function unfreeze(p, reason) {
    p.frozen = false;
    p.frozenTutorial = false;
    p.frozenAt = null;
    p.thawAt = null;
    if (reason === 'solo-thaw') p.thawedAt = S.vt;
    log('player-thawed', { playerId: p.id, reason });
  }

  function thawDue() {
    for (const p of playersSorted()) {
      if (p.frozen && p.thawAt !== null && S.vt >= p.thawAt) unfreeze(p, p.frozenTutorial ? 'tutorial-expired' : 'solo-thaw');
    }
  }

  // ------------------------------------------------------------ the beast: damage ledger, suppression, recovery
  function suppressBeast(by) {
    if (S.beam) {
      log('beam-cancelled', { beamId: S.beam.id, reason: 'suppressed' });
      S.beam = null; // the threshold stun cancels a pending beam
    }
    log('beast-suppressed', { by, durationMs: SUPPRESSED_DURATION_MS });
  }

  function expireSuppression() {
    if (damageWindow.recover(S.boss, S.vt, S.boss)) {
      S.boss.contrib = {};
      S.boss.recoveries += 1;
      log('beast-recovered', { recoveries: S.boss.recoveries });
    }
  }

  // R3 support count: solo is NOT the easy mode (a lone hero fights three), parties fight one more than their size.
  const r3GreyTarget = () => Math.min(r3GreysFor(S.N), options.enemyCap ? options.enemyCap() : Infinity); // a small room holds fewer

  // Two independent clocks, never caught up: the beam beat and the greyling refill.
  function beat() {
    if (phase() !== 'R3' || isBossDone()) return;
    if (S.nextBeatAt !== null && S.vt >= S.nextBeatAt) {
      S.nextBeatAt += beamPeriod();
      while (S.nextBeatAt <= S.vt) S.nextBeatAt += beamPeriod();
      if (isSuppressed()) log('beat-skipped', { reason: 'suppressed' });
      else startBeam(false);
    }
    if (S.nextRefillAt !== null && S.vt >= S.nextRefillAt) {
      S.nextRefillAt += refillMsFor(S.N);
      while (S.nextRefillAt <= S.vt) S.nextRefillAt += refillMsFor(S.N);
      if (isSuppressed()) log('refill-skipped', { reason: 'suppressed' });
      else while (S.greys.length < r3GreyTarget()) spawnGrey(); // refill to the target, never accumulate
    }
  }

  // ------------------------------------------------------------ evidence, clues, vote (the hidden Taken)
  function giveClue(p, piece) {
    if (S.solo || S.takenId === null || S.takenGone) return;
    const known = new Set(p.clues.map((c) => c.playerId));
    const others = playersSorted().filter((q) => q.id !== p.id && !S.cleared.includes(q.id) && !known.has(q.id));
    if (others.length < CLUE_MIN_OTHERS) return; // depends on public counts only: never separates the Taken from an innocent
    const pool = others.filter((q) => q.id !== S.takenId);
    const idx = Number(piece.id.slice('evidence-'.length));
    const rng = createMulberry32(S.opts.seed, (S.opts.matchNonce + Math.imul(idx, 7919) + 15485863) | 0);
    const pick = pool[rng.int(pool.length)];
    p.clues.push({ pieceId: piece.id, kind: 'cleared', playerId: pick.id });
    plog('clue-given', { playerId: p.id, pieceId: piece.id, clearedId: pick.id });
  }

  function addExtraEvidence() {
    const nodeId = EXTRA_EVIDENCE_NODES[S.wrong - 1];
    if (!nodeId) return;
    const piece = { id: `evidence-${S.evidence.length + 1}`, nodeId, state: 'STAGED' };
    S.evidence.push(piece);
    log('evidence-appeared', { pieceId: piece.id, nodeId });
  }

  // Closed while a VOTE_SPLIT cooldown is pending (the first ballot after it calls a new vote).
  const voteOpen = () => phase() === 'R3' && !S.solo && !S.exposed && !isBossDone() && evidenceDone() && S.vote.splitUntil === null;

  // The electorate is FROZEN the moment the vote opens: EVERY non-expired seat then (overseer r2): a downed seat votes with a tap, a
  // disconnected seat votes once it is back inside the window. Tracking never affects eligibility or the count; only a host expiry
  // batch removes a seat (releaseSeat).
  const seatIds = () => playersSorted().map((p) => p.id);
  function openElectorate() {
    if (voteOpen() && !S.vote.electorate) S.vote.electorate = seatIds();
  }
  const electorate = () => S.vote.electorate || seatIds();

  // Overseer r2: NO pure timer. A target X is named AT ONCE when every elector other than X ballots for X (everyone who can name X did);
  // otherwise a STRICT majority of the frozen electorate OTHER than X names X when the window ends. Sorted, never insertion order.
  // Two candidates in the same state (a duo's p1 -> p2 and p2 -> p1): the higher count wins, then the one whose count formed FIRST.
  // No candidate at window end = VOTE_SPLIT: no naming, no tier; a new vote can be called after VOTE_SPLIT_COOLDOWN_MS.
  function tallyVotes() {
    if (!voteOpen() || !kit.rosterStatus().settled) return; // r3 P2-5: no tier while a seat is past grace and unexpired
    openElectorate();
    const atEnd = S.vote.readyAt !== null && S.vt >= S.vote.readyAt;
    const wins = [];
    for (const cand of playersSorted()) {
      if (S.cleared.includes(cand.id)) continue;
      const voters = S.vote.electorate.filter((id) => id !== cand.id && player(id));
      if (!voters.length) continue;
      const mine = voters.filter((id) => S.vote.ballots[id] === cand.id);
      const unanimous = mine.length === voters.length;
      if (!unanimous && !(atEnd && mine.length * 2 > voters.length)) continue;
      const seqs = mine.map((id) => S.vote.ballotSeq[id]).sort((a, b) => a - b);
      wins.push({ cand, cnt: mine.length, at: seqs[Math.floor(voters.length / 2)] }); // the ballot that made the majority
    }
    wins.sort((a, b) => (b.cnt - a.cnt) || (a.at - b.at) || cmpStr(a.cand.id, b.cand.id));
    if (wins.length) resolveNaming(wins[0].cand);
    else if (atEnd) splitVote();
  }

  function splitVote() {
    const attempt = attemptId();
    S.vote = { attempt: S.vote.attempt + 1, ballots: {}, electorate: null, readyAt: null, seq: 0, ballotSeq: {}, splitUntil: S.vt + VOTE_SPLIT_COOLDOWN_MS };
    log('VOTE_SPLIT', { attemptId: attempt });
  }

  function resolveNaming(x) {
    const attempt = attemptId();
    S.vote = { attempt: S.vote.attempt + 1, ballots: {}, electorate: null, readyAt: null, seq: 0, ballotSeq: {}, splitUntil: null };
    if (x.id === S.takenId) {
      S.exposed = true;
      S.namedId = x.id;
      log('TAKEN_NAMED', { playerId: x.id, attemptId: attempt });
      return;
    }
    S.wrong += 1;
    S.cleared = S.cleared.concat(x.id).sort(cmpStr);
    log('NAME_WRONG', { playerId: x.id, tier: S.wrong, attemptId: attempt });
    if (S.wrong < WRONG_CAP) addExtraEvidence();
    kit.judge(); // tier 3 completes the moult (loss)
  }

  // ------------------------------------------------------------ the true name (finale hold)
  // null when a Caller may hold / finish; otherwise a reason (never sent to a client verbatim: one generic error).
  function nameBlock(caller, starting) {
    if (phase() !== 'R3') return 'phase';
    if (isBossDone()) return 'done';
    if (!nameStepDone()) return 'name';
    if (!evidenceDone()) return 'evidence';
    if (!isSuppressed()) return 'suppression';
    if (starting && S.boss.suppressedUntil - S.vt <= TRUE_NAME_MS) return 'suppression-short';
    // r3 P1-2: only a CONNECTED frozen seat blocks (a disconnected one cannot be thawed). A running hold is broken only by a freeze
    // that lands during it, so a seat frozen earlier cannot knock the Caller off by reconnecting.
    // r4 P2-1: a frozen seat that drops stops blocking until it is frozen again, so flapping cannot refuse every start.
    const since = starting ? 0 : (S.holds.get(caller.id)?.startedAt ?? 0);
    if (frozenHeroes().some((p) => p.connected && !p.frozenDropped && p.frozenAt >= since)) return 'frozen';
    // The named Taken is a VICTIM, not a traitor: never the Caller, and no longer required at the mirror (cannot block by standing away).
    if (ableHeroes().some((p) => p.nodeId !== MIRROR_NODE && p.id !== S.namedId)) return 'present';
    if (!S.solo) {
      if (caller.id === S.namedId) return 'taken-caller';
      // No solo carry (pooled, overseer r2): the OTHER seats dealt >= 40 damage between them inside the stun window and one of them is
      // still present and able. A dropped Striker blocks the start and cancels a running hold.
      const pool = strikerPool(caller.id);
      if (pool.damage < STRIKER_POOL_DAMAGE) return 'striker';
      if (!pool.able) return 'striker-gone';
    }
    return null;
  }

  // ------------------------------------------------------------ holds / channels
  // Overseer r2 (no free dodge): a hold the seat lets go of (cancel, a lapsed lease, walking off) starts a re-begin cooldown. A hold the
  // game ends (a hit, a freeze, an invalidated piece, a stop, a round change) does not.
  const COOLDOWN_REASONS = ['cancel', 'lease-expired', 'bearer-moved', 'tracking-lost', 'disconnected']; // r3 P2-4: a blip is no dodge
  function onHoldCancelled(ch, pid, reason) {
    const p = player(pid);
    if (p && COOLDOWN_REASONS.includes(reason)) p.holdCdUntil = S.vt + HOLD_REBEGIN_COOLDOWN_MS;
  }
  const holdCooling = (p) => p.holdCdUntil !== null && S.vt < p.holdCdUntil;

  function cancelPlayerExtras(pid, reason) {
    cancelRevivesBy(pid, reason);
  }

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
    const frozenClock = reason === 'all-stop' || reason === 'host-disconnected' || reason === 'host-expired';
    if (!frozenClock) {
      if (S.attacks.length) log('attacks-cancelled', { reason: reason || 'channels-cancelled', count: S.attacks.length });
      S.attacks = [];
      S.beam = null;
    }
    if (reason) log('channels-cancelled', { reason });
  }

  function validateChannels({ interrupted = [] } = {}) {
    const ph = phase();
    for (const ch of holdsOrdered()) {
      const p = player(ch.playerId);
      let good = Boolean(p && isAble(p) && PLAY.includes(ph) && !isBossDone() && p.nodeId === ch.nodeId && liveAt(ch, S.vt));
      if (good && ch.kind === 'moult-evidence') {
        good = ph === 'R3' && S.evidence.some((e) => e.nodeId === ch.nodeId && e.state === 'STAGED');
      } else if (good && ch.kind === 'moult-thaw') {
        const t = player(ch.targetId);
        good = Boolean(t && t.frozen && t.connected && t.nodeId === p.nodeId && !interrupted.includes(t.id));
      } else if (good && ch.kind === 'moult-name') {
        good = nameBlock(p, false) === null;
      } else if (good && !['moult-evidence', 'moult-thaw', 'moult-name'].includes(ch.kind)) good = false;
      if (!good) cancelHold(ch.playerId, 'invalidated');
    }
    S.revives = S.revives.filter((r) => {
      const good = reviveValid(r) && !interrupted.includes(r.targetId);
      if (!good) log('revive-cancelled', { reviverId: r.reviverId, targetId: r.targetId, reason: 'invalidated' });
      return good;
    });
    if (S.beam) {
      const keep = S.beam.targetIds.filter((id) => player(id));
      if (keep.length !== S.beam.targetIds.length) {
        S.beam.targetIds = keep;
        if (!keep.length) { log('beam-cancelled', { beamId: S.beam.id, reason: 'no-target' }); S.beam = null; }
      }
    }
  }

  function requireOwnHold(pid, kind, cmd, needElapsed) {
    if (typeof cmd.channelId !== 'string' || !cmd.channelId) return { err: fail('INVALID_COMMAND', 'channelId required') };
    return kit.requireHold(pid, kind, cmd, needElapsed && 'hold the full duration first');
  }

  // ------------------------------------------------------------ judgement / terminal
  function failRun(reason) {
    const ph = phase();
    if (!PLAY.includes(ph)) return;
    const outcome = {
      'all-frozen': ALL_FROZEN_OUTCOME,
      'moult-complete': COMPLETE_OUTCOME,
      'recovered-x3': RECOVERED_X3_OUTCOME,
      'insufficient-roster': INSUFFICIENT_ROSTER_OUTCOME,
      'round-time-up': ROUND_TIME_UP_OUTCOME,
    }[reason] || PARTY_WIPED_OUTCOME;
    S.boss.outcome = outcome;
    S.boss.completedAt = S.vt;
    S.camp = CAMP.failCampaign(S.camp, S.rep.fail[ph], { failed: true, reason }, S.real);
    S.roundDeadlineAt = null;
    cancelChannels('failed');
    log('failed', { outcome, reason });
  }

  // Reached only through kit.judge. Order after the round timeout: PARTY_WIPED, INSUFFICIENT_ROSTER, MOULT_COMPLETE,
  // MOULT_RECOVERED_X3, MOULT_ALL_FROZEN (a win is decided by finishTrueName).
  function judgeRun(ph, roster) {
    if (!roster.living) { failRun('party-wiped'); return; }
    if (S.minRetained && roster.size < S.minRetained) { failRun('insufficient-roster'); return; }
    judgeScenario(ph);
  }

  // While a seat is past grace but not expired the kit calls ONLY this: PARTY_WIPED and INSUFFICIENT_ROSTER wait for the expiry
  // batch, every scenario loss is judged now (brute-haunt.js:412 pattern).
  function judgeUnsettled(ph, roster) {
    if (!roster.living || (S.minRetained && roster.size - roster.unsettled.length < S.minRetained)) return;
    judgeScenario(ph);
  }

  function judgeScenario(ph) {
    if (ph === 'R3' && S.wrong >= WRONG_CAP) { failRun('moult-complete'); return; }
    if (ph === 'R3' && S.boss.recoveries >= RECOVERY_LOSS) { failRun('recovered-x3'); return; }
    const living = livingSeats();
    // Every living hero frozen with no pending thaw (a tutorial freeze and a solo timed thaw clear themselves).
    if (living.length > 0 && living.every((p) => p.frozen && !p.frozenTutorial && p.thawAt === null)) failRun('all-frozen');
  }

  // ------------------------------------------------------------ rounds
  function resetSeatRound(p, heal) {
    if (heal) { p.hp = PLAYER_HP; p.sanity = PLAYER_SANITY; p.downed = false; }
    p.frozen = false;
    p.frozenTutorial = false;
    p.frozenAt = null;
    p.thawAt = null;
    p.strikeAt = null;
    p.holdCdUntil = null;
  }

  function beginRound(round) {
    S.roundDeadlineAt = S.vt + ROUND_LIMIT_MS;
    S.rd = freshRound();
    S.greys = [];
    S.attacks = [];
    S.beam = null;
    S.lastBeamIds = [];
    clearBossWindow();
    S.boss.recoveries = 0;
    S.spawnCursor = 0;
    S.nextBeatAt = null;
    S.nextRefillAt = null;
    for (const p of playersSorted()) { p.strikeAt = null; p.holdCdUntil = null; }
    if (round === 1) {
      for (let i = 0; i < R1_GREY_COUNT; i += 1) spawnGrey();
    } else if (round === 2) {
      S.rd.wave = 1;
      for (let i = 0; i < GREYS_PER_WAVE; i += 1) spawnGrey();
    } else {
      S.wrong = 0;
      S.cleared = [];
      S.exposed = S.takenGone; // a Taken who fled in an earlier phase keeps the name step satisfied (No-Traitor for the rest)
      S.namedId = null;
      S.vote = freshVote();
      S.evidence = EVIDENCE_NODES.map((nodeId, i) => ({ id: `evidence-${i + 1}`, nodeId, state: 'STAGED' }));
      for (let i = 0; i < r3GreyTarget(); i += 1) spawnGrey();
      S.nextBeatAt = S.vt + R3_FIRST_BEAM_MS;
      S.nextRefillAt = S.vt + R3_REFILL_FIRST_MS;
      log('moult-finale-ready', { mirrorNode: MIRROR_NODE, beastNode: BEAST_NODE, evidenceNodes: EVIDENCE_NODES.slice(), trueNameMs: TRUE_NAME_MS });
    }
  }

  function reportClear(round) {
    S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep[`R${round}`], { complete: true }, S.real);
    S.breatherElapsed = 0;
    cancelChannels('round-cleared');
    S.greys = [];
    S.beam = null;
    clearBossWindow();
    S.boss.recoveries = 0;
    S.roundDeadlineAt = null;
    S.nextBeatAt = null;
    S.nextRefillAt = null;
    S.evidence = [];
    S.wrong = 0;
    S.cleared = [];
    S.vote = freshVote();
    for (const p of playersSorted()) resetSeatRound(p, true); // keep the phone's physical node across the breather
    log('round-cleared', { round });
  }

  function checkProgress() {
    const ph = phase();
    if (!kit.canScheduleActions()) return;
    if (ph === 'R1') {
      if (S.greys.length === 0 && S.beam === null && S.rd.tutorialStarted) reportClear(1);
    } else if (ph === 'R2') {
      if (S.rd.wave === 1 && S.greys.length === 0) {
        S.rd.wave = 2;
        for (let i = 0; i < GREYS_PER_WAVE; i += 1) spawnGrey();
        startBeam(false); // wave two starts one REAL beam
      }
      if (S.rd.wave === 2 && S.greys.length === 0 && S.beam === null && !frozenWaiting()) reportClear(2);
    } else if (ph === 'R3') {
      if (S.solo && !S.exposed && evidenceDone()) { S.exposed = true; log('DIRECTOR_CALLED', {}); } // solo No-Traitor: nothing to decide, the Director calls it at once (overseer r2)
      tallyVotes();
      if (PLAY.includes(phase()) && S.boss.named) {
        S.boss.outcome = NAMED_OUTCOME;
        if (S.boss.completedAt === null) S.boss.completedAt = S.vt;
        S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep.R3, { complete: true }, S.real);
        S.camp = CAMP.finishDebrief(S.camp, S.real);
        S.roundDeadlineAt = null;
        cancelChannels('complete');
        log('complete', { outcome: NAMED_OUTCOME });
      }
    }
    if (!kit.canScheduleActions()) return;
    beat();
    scheduleGreys();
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
      log('tracking-lost', { playerId: p.id });
      if (S.trackingImmunityDelayMs === 0) activateDueTrackingImmunities();
    }
  }

  // ------------------------------------------------------------ clock
  function advancePlayStep(dt) {
    kit.stepClock(dt);
    if (!PLAY.includes(phase())) return;
    if (S.roundDeadlineAt !== null && S.vt >= S.roundDeadlineAt) { failRun('round-time-up'); return; } // phase timeout first
    kit.expireHolds();
    expireSuppression();
    // Settle all simultaneous hits, freezes and revives before judging losses and then objective progress.
    kit.batch(() => {
      thawDue();
      activateDueTrackingImmunities();
      resolveDueAttacks();
      resolveBeam();
      completeRevives();
    });
  }

  function timers({ edge, future }) {
    const action = kit.canScheduleActions() ? edge : future;
    for (const p of S.players.values()) {
      if (p.trackingState !== 'tracking' && !p.trackingImmune && p.trackingLostAtVt !== null) edge(p.trackingLostAtVt + S.trackingImmunityDelayMs);
      if (p.frozen && p.thawAt !== null) edge(p.thawAt);
    }
    if (S.roundDeadlineAt !== null) edge(S.roundDeadlineAt);
    if (S.vote.readyAt !== null && !S.exposed && phase() === 'R3') action(S.vote.readyAt);
    if (S.boss.suppressedUntil !== null) edge(S.boss.suppressedUntil);
    if (S.beam) edge(S.beam.resolveAt);
    for (const r of S.revives) edge(r.completeAt);
    for (const a of S.attacks) edge(a.hitAt);
    for (const e of S.greys) { action(e.nextMoveAt); action(e.nextAtkAt); }
    if (phase() === 'R3' && !isBossDone()) {
      if (S.nextBeatAt !== null) action(S.nextBeatAt);
      if (S.nextRefillAt !== null) action(S.nextRefillAt);
    }
  }

  // A safety resume re-announces the same targets for the full tell. A host reconnect simply thaws the clock.
  function retelegraph() {
    kit.retelegraph(S.attacks, () => GREY_TELL_MS);
    if (S.attacks.length) log('attacks-retelegraphed', { count: S.attacks.length });
    if (S.beam) {
      S.beam.gen = S.stopGeneration;
      S.beam.startedAt = S.vt;
      S.beam.resolveAt = S.vt + BEAM_TELL_MS;
      log('beam-retelegraphed', { beamId: S.beam.id, targetIds: S.beam.targetIds.slice(), resolveInMs: BEAM_TELL_MS });
    }
  }

  // ------------------------------------------------------------ roster / connection / seat expiry
  function afterJoin(id) {
    S.boss.maxHp = soloHard() ? BOSS_HP_SOLO : BOSS_HP_PARTY;
    S.boss.hp = S.boss.maxHp;
    return { playerId: id, nodeId: 'hall', soloHard: soloHard(), soloNotice: soloHard() ? 'solo: hard' : null };
  }

  function onConnectionChanged({ player: p, connected, hostDrop }) {
    if (connected || hostDrop) return; // the host's loss freezes even a revive targeting that host
    if (p.frozen) p.frozenDropped = true;
    for (const r of S.revives.filter((x) => x.targetId === p.id)) log('revive-cancelled', { reviverId: r.reviverId, targetId: p.id, reason: 'target-disconnected' });
    S.revives = S.revives.filter((r) => r.targetId !== p.id);
    dropAttacksAimedAt(p.id, 'target-disconnected');
  }

  // Cleanup for ONE expiring (disconnected) seat. The kit deletes the seat, promotes the host once and judges ONCE after the batch.
  function releaseSeat(p) {
    cancelHold(p.id, 'seat-expired');
    cancelRevivesBy(p.id, 'seat-expired');
    S.revives = S.revives.filter((r) => r.targetId !== p.id);
    dropAttacksAimedAt(p.id, 'seat-expired');
    delete S.vote.ballots[p.id];
    for (const k of Object.keys(S.vote.ballots)) if (S.vote.ballots[k] === p.id) delete S.vote.ballots[k];
    if (S.beam) S.beam.targetIds = S.beam.targetIds.filter((id) => id !== p.id);
    if (S.vote.electorate) S.vote.electorate = S.vote.electorate.filter((id) => id !== p.id);
    if (S.takenId === p.id && !S.takenGone && S.namedId === null && !S.solo && S.camp) {
      // The beast takes them. Disclosure happens only now, on the specified consequence. From here the run is No-Traitor:
      // the naming step is satisfied for the rest of the run (any phase), evidence is still required.
      S.takenGone = true;
      S.exposed = true;
      S.namedId = null;
      S.vote = { attempt: S.vote.attempt + 1, ballots: {}, electorate: null, readyAt: null, seq: 0, ballotSeq: {}, splitUntil: null };
      log('TAKEN_LOST', { playerId: p.id });
    }
  }

  const expireSeat = (pid, real) => expireSeats([pid], real);

  // ------------------------------------------------------------ commands
  function startHold(pid, kind, nodeId, durationMs, extra) {
    const { ch, err } = newHold(pid, kind, nodeId, durationMs);
    if (err) return { err };
    if (extra && extra.targetId) ch.targetId = extra.targetId;
    return { ch };
  }

  function strikeBeast(pid, p) {
    if (phase() !== 'R3') return fail('WRONG_PHASE', 'the beast can only be struck in R3');
    if (isBossDone()) return fail('ALREADY_COMPLETED', 'the beast is already named');
    if (hops(p.nodeId, BEAST_NODE) > STRIKE_RANGE_HOPS) return fail('OUT_OF_RANGE', 'too far from the beast');
    if (isSuppressed()) return fail('BEAST_SUPPRESSED', 'the beast is suppressed; damage is rejected');
    const prior = (S.boss.hits || []).filter((x) => S.vt - x.at < SUPPRESS_WINDOW_MS); // the window as it stood before this hit
    // A traitor can exist in every party, so one hero's hits alone never stun (else they could force MOULT_RECOVERED_X3). Public
    // rule: it depends on the party size only, never on who the Taken is.
    const lone = !S.solo && prior.every((x) => x.by === pid);
    S.boss.damageTaken += force(S, STRIKE_DAMAGE); // vestigial HP: tracked, never lethal, never the win
    S.boss.hp = Math.max(0, S.boss.hp - force(S, STRIKE_DAMAGE));
    const { crossed: suppressedNow } = damageWindow.record(S.boss, S.vt, pid, force(S, STRIKE_DAMAGE), {
      threshold: lone ? Infinity : SUPPRESS_DAMAGE, windowMs: SUPPRESS_WINDOW_MS, durationMs: SUPPRESSED_DURATION_MS,
    });
    if (suppressedNow) {
      const contrib = {};
      for (const x of prior) contrib[x.by] = (contrib[x.by] || 0) + x.amount;
      contrib[pid] = (contrib[pid] || 0) + force(S, STRIKE_DAMAGE);
      S.boss.contrib = contrib; // everything dealt inside the window that opened this stun
      suppressBeast(pid);
    }
    p.strikeAt = S.vt;
    log('beast-struck', { playerId: pid, suppressed: isSuppressed() });
    return ok({ targetId: 'beast', damage: force(S, STRIKE_DAMAGE), suppressedNow, suppressed: isSuppressed() });
  }

  function strikeGrey(pid, p, tid) {
    const ph = phase();
    if (!PLAY.includes(ph)) return fail('WRONG_PHASE', 'no greylings to strike right now');
    const e = greyById(tid);
    if (!e) return fail('NOT_FOUND', 'that target is not here');
    if (hops(p.nodeId, e.nodeId) > STRIKE_RANGE_HOPS) return fail('OUT_OF_RANGE', 'too far from the target');
    p.strikeAt = S.vt;
    e.health = Math.max(0, e.health - force(S, STRIKE_DAMAGE));
    const dead = e.health === 0;
    log('enemy-struck', { playerId: pid, targetId: e.id, dead });
    if (dead) {
      S.greys.splice(S.greys.indexOf(e), 1);
      for (const a of S.attacks.filter((x) => x.creatureId === e.id)) dropAttack(a, 'enemy-dead');
      if (ph === 'R1' && !S.rd.tutorialStarted) { S.rd.tutorialStarted = true; startBeam(true); } // first greyling death = tutorial beam
    }
    return ok({ targetId: e.id, damage: force(S, STRIKE_DAMAGE), remainingHealth: e.health, dead });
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
    const needAct = () => (p.downed ? fail('PLAYER_DOWNED', 'you are down') : p.frozen ? fail('PLAYER_FROZEN', 'you are frozen; a teammate must thaw you') : null);
    const blocked = () => fail('RITUAL_BLOCKED', 'the ritual has not taken hold');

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
        S.minRetained = minRetainedFor(n);
        S.boss.maxHp = S.solo ? BOSS_HP_SOLO : BOSS_HP_PARTY;
        S.boss.hp = S.boss.maxHp;
        if (!S.solo) {
          // The Taken: a private seeded draw over the sorted seat ids; never fed by a player answer.
          const ids = playersSorted().map((x) => x.id);
          S.takenId = ids[createMulberry32(S.opts.seed, (S.opts.matchNonce + 99991) | 0).int(ids.length)];
          plog('taken-assigned', { playerId: S.takenId });
        }
        S.camp = CAMP.createCampaign(DEFINITION_ID, 'PROGRESSIVE', {
          runId: `moult-${S.opts.roomId}-${S.opts.seed}`,
          hostActorId: S.host,
          layoutId: S.opts.roomId,
          partyAtStart: playersSorted().map((x) => x.id),
          seed: S.opts.seed,
          now: S.real,
        });
        log('begin', { scenarioId: S.solo ? SOLO_SCENARIO_ID : SCENARIO_ID, players: n, bossHpMax: S.boss.maxHp, solo: S.solo, minRetained: S.minRetained });
        return ok({
          phase: phase(), bossHpMax: S.boss.maxHp, soloHard: S.solo, soloNotice: S.solo ? 'solo: hard' : null,
          soloAdaptation: S.solo ? 'no-traitor' : null, minRetained: S.minRetained, roundLimitMs: ROUND_LIMIT_MS,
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
        log('player-moved', { playerId: pid, nodeId: target.id });
        return ok({ nodeId: target.id });
      }
      case 'pickupItem':
      case 'dropItem': {
        const guard = () => needAct() || (isBusy(pid) ? fail('ALREADY_CHANNELLING', 'already performing a hold or revive') : null);
        const pickup = cmd.type === 'pickupItem';
        const r = pickup ? kit.pickupItem(pid, cmd, { guard, capacity: ITEM_CAPACITY }) : kit.dropItem(pid, cmd, { guard });
        // An item probe must not reveal another hero's inventory or a remote staging node.
        if (pickup && r.err && ['UNKNOWN_ITEM', 'ITEM_NOT_STAGED', 'WRONG_NODE'].includes(r.err.error.code)) {
          return fail('ITEM_UNAVAILABLE', 'that item is not available here');
        }
        if (r.err) return r.err;
        plog(pickup ? 'item-picked-up' : 'item-dropped', { playerId: pid, itemId: r.item.id, nodeId: p.nodeId });
        return ok({ itemId: r.item.id, inventory: kit.inventoryOf(pid) });
      }
      case 'reportMotion':
      case 'reportPose': return ok({}); // this haunt has no stillness rule: telemetry is accepted and ignored
      case 'beginEvidence': {
        const d = needAct(); if (d) return d;
        if (ph !== 'R3') return fail('WRONG_PHASE', 'evidence is collected in R3');
        if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
        const piece = S.evidence.find((e) => e.nodeId === p.nodeId && e.state === 'STAGED');
        if (!piece) return fail('NO_EVIDENCE_HERE', 'there is no evidence to collect here');
        if (holdCooling(p)) return fail('HOLD_COOLDOWN', 'you let go of a hold a moment ago');
        // CONCURRENT (overseer r2): any number of holders at any staged piece; the first finish collects it and invalidates the rest.
        const r = startHold(pid, 'moult-evidence', p.nodeId, S.wrong > 0 ? EXTRA_HOLD_MS : evidenceHoldFor(S.N));
        if (r.err) return r.err;
        log('evidence-hold-started', { playerId: pid, nodeId: p.nodeId });
        return ok(holdResult(r.ch));
      }
      case 'finishEvidence': {
        const d = needAct(); if (d) return d;
        if (ph !== 'R3') return fail('WRONG_PHASE', 'evidence is collected in R3');
        const r = requireOwnHold(pid, 'moult-evidence', cmd, true);
        if (r.err) return r.err;
        const piece = S.evidence.find((e) => e.nodeId === r.ch.nodeId && e.state === 'STAGED');
        if (p.nodeId !== r.ch.nodeId || !piece) { cancelHold(pid, 'invalidated'); return fail('HOLD_INTERRUPTED', 'the collection was interrupted'); }
        S.holds.delete(pid);
        piece.state = 'COLLECTED';
        giveClue(p, piece);
        log('EVIDENCE_COLLECTED', { playerId: pid, pieceId: piece.id, nodeId: piece.nodeId, collected: evidenceCollected(), required: S.evidence.length });
        if (!evidenceDone() && !isSuppressed()) { startBeam(false); while (S.greys.length < r3GreyTarget()) spawnGrey(); log('beast-angered', { pieceId: piece.id }); } // each proof draws a beam and a wave
        if (evidenceDone() && !S.solo) S.vote.readyAt = S.vt + NAME_WINDOW_MS; // the deliberation window starts when the proof is complete (solo has nothing to decide)
        openElectorate(); // the vote opens now: freeze who may be counted
        return ok({ completed: true, pieceId: piece.id, nodeId: piece.nodeId, clue: p.clues.find((c) => c.pieceId === piece.id) || null });
      }
      case 'voteTaken': {
        // Voting is a tap (overseer r2): a downed or frozen seat may still vote; the kit still needs it connected and tracking.
        if (ph !== 'R3') return fail('WRONG_PHASE', 'the Taken is named in R3');
        if (S.solo) return fail('SOLO_NO_VOTE', 'solo is No-Traitor: the Director calls the name');
        if (typeof cmd.targetId !== 'string' || !cmd.targetId.trim()) return fail('INVALID_COMMAND', 'targetId required');
        if (typeof cmd.attemptId !== 'string' || !cmd.attemptId.trim()) return fail('INVALID_COMMAND', 'attemptId required');
        if (cmd.attemptId !== attemptId()) return fail('STALE_ATTEMPT', 'this vote has ended');
        // After a VOTE_SPLIT the vote is closed for VOTE_SPLIT_COOLDOWN_MS; the first ballot after that CALLS a new vote.
        const calling = S.vote.splitUntil !== null;
        if (calling && (S.vt < S.vote.splitUntil || phase() !== 'R3' || S.exposed || isBossDone() || !evidenceDone())) return blocked();
        if (!calling) openElectorate(); // (a restored older checkpoint may have an open vote with no frozen electorate yet)
        if (!calling && (!voteOpen() || !S.vote.electorate || !S.vote.electorate.includes(pid))) return blocked(); // closed, evidence incomplete or not an elector
        const t = player(cmd.targetId.trim());
        if (!t) return fail('UNKNOWN_PLAYER', `unknown player ${cmd.targetId}`);
        if (t.id === pid) return fail('SELF_VOTE', 'you cannot name yourself');
        if (S.cleared.includes(t.id)) return fail('NAME_CLEARED', 'that player is already cleared');
        if (calling) {
          S.vote.splitUntil = null;
          S.vote.electorate = seatIds();
          S.vote.readyAt = S.vt + NAME_WINDOW_MS;
          log('VOTE_CALLED', { attemptId: attemptId() });
        }
        if (S.vote.ballots[pid] === t.id) return ok({ accepted: true, unchanged: true, attemptId: attemptId() });
        S.vote.ballots[pid] = t.id;
        S.vote.ballotSeq[pid] = (S.vote.seq += 1);
        log('VOTE_CAST', { voterId: pid, targetId: t.id, attemptId: attemptId() });
        tallyVotes();
        return ok({ accepted: true, attemptId: attemptId(), resolved: S.vote.attempt > Number(/\d+$/.exec(cmd.attemptId)[0]) });
      }
      case 'beginThaw': {
        const d = needAct(); if (d) return d;
        if (!PLAY.includes(ph)) return fail('WRONG_PHASE', 'thaw is performed during a round');
        if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
        if (typeof cmd.targetId !== 'string' || !cmd.targetId.trim()) return fail('INVALID_COMMAND', 'targetId required');
        const t = player(cmd.targetId.trim());
        if (!t) return fail('UNKNOWN_PLAYER', `unknown player ${cmd.targetId}`);
        if (t.id === pid) return fail('CANNOT_THAW_SELF', 'a frozen hero cannot thaw themselves');
        if (!t.frozen) return fail('NOT_FROZEN', 'that player is not frozen');
        if (!t.connected) return fail('NOT_CONNECTED', 'that player is not connected');
        if (p.nodeId !== t.nodeId) return fail('WRONG_NODE', 'stand at the frozen player\'s node to thaw them');
        if (holdCooling(p)) return fail('HOLD_COOLDOWN', 'you let go of a hold a moment ago');
        const r = startHold(pid, 'moult-thaw', p.nodeId, THAW_MS, { targetId: t.id });
        if (r.err) return r.err;
        log('thaw-hold-started', { playerId: pid, targetId: t.id, nodeId: p.nodeId });
        return ok(holdResult(r.ch, { targetId: t.id }));
      }
      case 'finishThaw': {
        const d = needAct(); if (d) return d;
        if (!PLAY.includes(ph)) return fail('WRONG_PHASE', 'thaw is performed during a round');
        const r = requireOwnHold(pid, 'moult-thaw', cmd, true);
        if (r.err) return r.err;
        const t = player(r.ch.targetId);
        if (!t || !t.frozen || !t.connected || t.nodeId !== p.nodeId) {
          cancelHold(pid, 'invalidated');
          return fail('HOLD_INTERRUPTED', 'the thaw was interrupted');
        }
        S.holds.delete(pid);
        unfreeze(t, 'thawed');
        log('thaw-complete', { playerId: pid, targetId: t.id, nodeId: p.nodeId });
        return ok({ completed: true, targetId: t.id, nodeId: p.nodeId });
      }
      case 'beginTrueName': {
        const d = needAct(); if (d) return d;
        if (ph !== 'R3') return fail('WRONG_PHASE', 'the true name is spoken in R3');
        if (isBossDone()) return fail('ALREADY_COMPLETED', 'the beast is already named');
        if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
        if (p.nodeId !== MIRROR_NODE) return fail('WRONG_NODE', `move to ${MIRROR_NODE} to speak the true name`);
        if (holdCooling(p)) return fail('HOLD_COOLDOWN', 'you let go of a hold a moment ago');
        // CONCURRENT (overseer r2): several Callers may hold at once; the first valid finishTrueName wins.
        const why = nameBlock(p, true);
        if (why) { plog('true-name-blocked', { playerId: pid, why }); return blocked(); }
        const r = startHold(pid, 'moult-name', MIRROR_NODE, TRUE_NAME_MS);
        if (r.err) return r.err;
        log('true-name-hold-started', { playerId: pid, nodeId: MIRROR_NODE });
        return ok(holdResult(r.ch));
      }
      case 'finishTrueName': {
        const d = needAct(); if (d) return d;
        if (ph !== 'R3') return fail('WRONG_PHASE', 'the true name is spoken in R3');
        const r = requireOwnHold(pid, 'moult-name', cmd, false);
        if (r.err) return r.err;
        // Never completes by wall time: >= 5000 ms elapsed AND the full predicate AT RECEIPT (a recovery at this instant wins).
        if (!kit.rosterStatus().settled) return fail('ROSTER_UNSETTLED', 'wait for disconnected seats to be reconciled'); // the hold survives
        const why = nameBlock(p, false);
        if (S.vt < r.ch.completeAt || why || p.nodeId !== MIRROR_NODE) {
          plog('true-name-blocked', { playerId: pid, why: why || 'timing' });
          return blocked();
        }
        S.holds.delete(pid);
        S.boss.named = true;
        S.boss.namedBy = pid;
        S.boss.namedAt = S.vt;
        clearBossWindow();
        S.boss.outcome = NAMED_OUTCOME;
        S.boss.completedAt = S.vt;
        log('MOULT_NAMED', { playerId: pid, nodeId: MIRROR_NODE, outcome: NAMED_OUTCOME });
        return ok({ completed: true, named: true, outcome: NAMED_OUTCOME, nodeId: MIRROR_NODE });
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
        const beamAimed = S.beam && S.beam.gen === S.stopGeneration && S.beam.targetIds.includes(pid);
        if (!aimed.length && !beamAimed) return fail('NO_CHARGE', 'nothing is aimed at you');
        const close = aimed.filter((a) => a.hitAt - S.vt <= SIDESTEP_WINDOW_MS);
        const beamClose = beamAimed && S.beam.resolveAt - S.vt <= SIDESTEP_WINDOW_MS;
        if (!close.length && !beamClose) return fail('TOO_EARLY', 'sidestep in the last 500 ms before the hit');
        for (const a of close) dropAttack(a, 'sidestepped');
        if (beamClose) {
          S.beam.targetIds = S.beam.targetIds.filter((id) => id !== pid);
          log('beam-evaded', { beamId: S.beam.id, playerId: pid });
          if (!S.beam.targetIds.length) S.beam = null;
        }
        return ok({ evaded: close.length + (beamClose ? 1 : 0) });
      }
      case 'strike': {
        const d = needAct(); if (d) return d;
        if (!PLAY.includes(ph)) return fail('WRONG_PHASE', 'strike during a round');
        if (typeof cmd.targetId !== 'string' || !cmd.targetId.trim()) return fail('INVALID_COMMAND', 'targetId required');
        if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
        if (p.strikeAt !== null && S.vt - p.strikeAt < STRIKE_COOLDOWN_MS) return fail('COOLDOWN', 'strike is cooling down');
        const tid = cmd.targetId.trim();
        return tid === 'beast' ? strikeBeast(pid, p) : strikeGrey(pid, p, tid);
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
        const idx = S.revives.findIndex((r) => r.reviverId === pid);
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
    const h = S.holds.get(pid);
    if (h) {
      if (h.kind === 'moult-evidence') roles.push('collector');
      else if (h.kind === 'moult-thaw') roles.push('thawer');
      else if (h.kind === 'moult-name') roles.push('caller');
    }
    if (isSuppressed() && (S.boss.contrib[pid] || 0) > 0) roles.push('striker');
    return roles;
  }

  // Served to a viewer: never carries the Taken. The Director view exists only through getDirectorSnapshot.
  const getSnapshot = (pid) => snapshotFor(pid, false);

  function snapshotFor(pid, director) {
    const ph = phase();
    const me = pid ? player(pid) : null;
    const myHold = me ? S.holds.get(me.id) || null : null;
    const suppressed = isSuppressed();
    const hold = myHold ? kit.holdView(myHold) : null;
    const d = me ? distMap(me.nodeId) : null;

    const players = playersSorted().map((p) => ({
      id: p.id, name: p.name, nodeId: p.nodeId, connected: p.connected, downed: p.downed, frozen: p.frozen, roles: publicRoles(p.id),
    }));

    const nodes = Array.from(S.graph.values()).map((n) => ({
      id: n.id, label: n.label, tags: n.tags.slice(), forbidden: n.forbidden, connections: n.connections.slice(),
    }));

    const enemies = S.greys.map((e) => ({ id: e.id, kind: 'greyling', nodeId: e.nodeId, health: e.health, alive: true }));
    const strikeTargets = [];
    if (me && !me.downed && !me.frozen && PLAY.includes(ph)) {
      for (const e of S.greys) if ((d.has(e.nodeId) ? d.get(e.nodeId) : Infinity) <= STRIKE_RANGE_HOPS) strikeTargets.push(e.id);
      if (ph === 'R3' && !suppressed && !isBossDone() && (d.has(BEAST_NODE) ? d.get(BEAST_NODE) : Infinity) <= STRIKE_RANGE_HOPS) strikeTargets.push('beast');
    }

    const callers = holdsOrdered().filter((c) => c.kind === 'moult-name').map((c) => c.playerId); // priority, then id: a total order
    const finale = (ph === 'R3' || (ph === 'STOPPED' && activeLogicalPhase() === 'R3'))
      ? { holderId: callers.length ? callers[0] : null, holderIds: callers, durationMs: TRUE_NAME_MS, mirrorNode: MIRROR_NODE }
      : null;
    const eligible = electorate(); // frozen at vote open; never derived from private tracking

    const snap = {
      type: 'snapshot',
      scenarioId: S.solo ? SOLO_SCENARIO_ID : SCENARIO_ID,
      at: S.vt,
      stopGeneration: S.stopGeneration,
      round: { id: 'MOULT', scenarioId: S.solo ? SOLO_SCENARIO_ID : SCENARIO_ID, state: ph, complete: TERMINAL.includes(ph) && ph !== 'STOPPED' },
      stop: kit.stopView(),
      you: me ? {
        id: me.id,
        name: me.name,
        nodeId: me.nodeId,
        hp: me.hp,
        sanity: me.sanity,
        downed: me.downed,
        frozen: me.frozen,
        connected: me.connected,
        trackingState: me.trackingState,
        trackingImmune: me.trackingImmune,
        taken: S.takenId !== null && S.takenId === me.id, // PRIVATE: true only in the Taken's own view
        clues: me.clues.map((c) => ({ pieceId: c.pieceId, kind: c.kind, playerId: c.playerId })), // PRIVATE: own clues only
        inventory: kit.inventoryOf(me.id),
        nearbyItems: Array.from(S.items.values()).filter((it) => it.state === 'STAGED' && it.nodeId === me.nodeId).map((it) => it.id).sort(),
        hold,
      } : null,
      players,
      nodes,
      beast: {
        nodeId: BEAST_NODE,
        hp: S.boss.hp,
        maxHp: S.boss.maxHp,
        hpVestigial: true,
        suppressed,
        suppressedRemainingMs: suppressed ? Math.max(0, S.boss.suppressedUntil - S.vt) : 0,
        suppressionThreshold: SUPPRESS_DAMAGE,
        stunnedBy: suppressed ? S.boss.striker : null,
        recoveries: S.boss.recoveries,
        named: S.boss.named,
        outcome: S.boss.outcome,
      },
      creature: { species: 'grey-moulted', nodeId: BEAST_NODE, frozen: true },
      haunt: {
        scenarioId: S.solo ? SOLO_SCENARIO_ID : SCENARIO_ID,
        phase: ph,
        host: S.host,
        hostPaused: S.hostPaused,
        pauseReason: S.hostPaused ? 'host-disconnected' : null,
        minPlayers: MIN_PLAYERS,
        minRetained: lobbyMinRetained(),
        soloHard: soloHard(),
        soloNotice: soloHard() ? 'solo: hard' : null,
        soloAdaptation: soloHard() ? 'no-traitor' : null,
        round: {
          limitMs: ROUND_LIMIT_MS,
          remainingMs: S.roundDeadlineAt === null ? null : Math.max(0, S.roundDeadlineAt - S.vt),
        },
        evidence: {
          pieces: S.evidence.map((e) => ({ id: e.id, nodeId: e.nodeId, state: e.state })),
          collected: evidenceCollected(),
          required: S.evidence.length,
        },
        vote: {
          open: voteOpen(),
          attemptId: attemptId(),
          ballots: Object.keys(S.vote.ballots).sort(cmpStr).map((v) => ({ voterId: v, targetId: S.vote.ballots[v] })),
          eligible,
          resolvesInMs: S.vote.readyAt === null ? null : Math.max(0, S.vote.readyAt - S.vt),
          windowMs: NAME_WINDOW_MS,
          splitCooldownMs: S.vote.splitUntil === null ? null : Math.max(0, S.vote.splitUntil - S.vt), // after VOTE_SPLIT: the first ballot at 0 calls a new vote
          cleared: S.cleared.slice(),
          tier: S.wrong,
          tierCap: WRONG_CAP,
          namedTakenId: S.namedId, // null until a CORRECT naming; then public
          takenLost: S.takenGone,
        },
        beam: S.beam ? { beamId: S.beam.id, targetIds: S.beam.targetIds.slice(), resolveInMs: Math.max(0, S.beam.resolveAt - S.vt), tutorial: S.beam.tutorial } : null,
        finale,
        frozen: frozenHeroes().map((p) => p.id),
        impCount: S.greys.length,
        greylingCount: S.greys.length,
        breather: ph.startsWith('BREATHER') ? { remainingMs: Math.max(0, BREATHER_MS - S.breatherElapsed) } : null,
        wave: activeLogicalPhase() === 'R2' ? { index: S.rd.wave, total: R2_WAVES } : null,
        enemies,
        strikeTargets,
        attacks: S.attacks.map((a) => ({ id: a.id, creatureId: a.creatureId, targetId: a.targetId, hitInMs: Math.max(0, a.hitAt - S.vt) })),
        revives: S.revives.map((r) => ({ reviverId: r.reviverId, targetId: r.targetId, remainingMs: Math.max(0, r.completeAt - S.vt) })),
      },
    };
    if (director === true) {
      // Director/host view only: the Taken, every seat's clues and the private log. Never served to a player.
      snap.director = {
        takenId: S.takenId,
        clues: playersSorted().map((p) => ({ id: p.id, clues: clone(p.clues) })),
        exposed: S.exposed,
        privateLog: clone(S.privateLog),
      };
    }
    return snap;
  }

  // ------------------------------------------------------------ checkpoint / restore
  // Server-private full state (carries the Taken, clues and the private log): persisted, never served to a client.
  function checkpoint() {
    return clone(Object.assign({ v: 1, scenarioId: SCENARIO_ID, opts: S.opts }, kit.checkpointCore(), {
      N: S.N,
      solo: S.solo,
      minRetained: S.minRetained,
      takenId: S.takenId,
      takenGone: S.takenGone,
      exposed: S.exposed,
      namedId: S.namedId,
      wrong: S.wrong,
      cleared: S.cleared,
      evidence: S.evidence,
      vote: S.vote,
      items: Array.from(S.items.values()),
      greys: S.greys,
      greySerial: S.greySerial,
      spawnCursor: S.spawnCursor,
      attacks: S.attacks,
      atkN: S.atkN,
      beam: S.beam,
      beamN: S.beamN,
      lastBeamIds: S.lastBeamIds,
      rd: S.rd,
      boss: S.boss,
      revives: S.revives,
      roundDeadlineAt: S.roundDeadlineAt,
      nextBeatAt: S.nextBeatAt,
      nextRefillAt: S.nextRefillAt,
    }));
  }

  function restore(cp, realNow) {
    const c = clone(typeof cp === 'string' ? JSON.parse(cp) : cp);
    S = build(c.opts);
    kit.restoreCore(c, seatDefaults, realNow);
    if (c.items) S.items = new Map(c.items.map((it) => [it.id, it]));
    S.N = c.N || 0;
    S.solo = Boolean(c.solo);
    S.minRetained = c.minRetained || 0;
    S.takenId = c.takenId ?? null;
    S.takenGone = Boolean(c.takenGone);
    S.exposed = Boolean(c.exposed);
    S.namedId = c.namedId ?? null;
    S.wrong = c.wrong || 0;
    S.cleared = c.cleared || [];
    S.evidence = c.evidence || [];
    S.vote = Object.assign(freshVote(), c.vote || {});
    S.greys = c.greys || [];
    S.greySerial = c.greySerial || 0;
    S.spawnCursor = c.spawnCursor || 0;
    S.attacks = c.attacks || [];
    S.atkN = c.atkN || 0;
    S.beam = c.beam || null;
    S.beamN = c.beamN || 0;
    S.lastBeamIds = c.lastBeamIds || [];
    S.rd = Object.assign(freshRound(), c.rd || {});
    S.boss = Object.assign({}, S.boss, c.boss || {});
    S.revives = c.revives || [];
    S.roundDeadlineAt = c.roundDeadlineAt ?? null;
    S.nextBeatAt = c.nextBeatAt ?? null;
    S.nextRefillAt = c.nextRefillAt ?? null;
    kit.expireHolds();
    if (!S.hostPaused && !S.stopped) validateChannels();
    return api;
  }

  S = build(options);
  const api = {
    _live: () => S, // haunt-shop.js and haunt-bag.js only
    _drop: dropAttack,
    _free: (p) => p.frozen && (unfreeze(p, 'item'), true),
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
    getDirectorSnapshot: () => snapshotFor(null, true),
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
  createMoultHaunt,
  createHaunt: createMoultHaunt,
  SCENARIO_ID,
  SOLO_SCENARIO_ID,
  DEFINITION_ID,
  NAMED_OUTCOME,
  COMPLETE_OUTCOME,
  RECOVERED_X3_OUTCOME,
  ALL_FROZEN_OUTCOME,
  PARTY_WIPED_OUTCOME,
  INSUFFICIENT_ROSTER_OUTCOME,
  ROUND_TIME_UP_OUTCOME,
  EVIDENCE_NODES,
  EXTRA_EVIDENCE_NODES,
  MIRROR_NODE,
  BEAST_NODE,
  PLAYABLE_NODES,
  SPAWN_CYCLE,
  ITEM_CAPACITY,
  MIN_PLAYERS,
  MAX_PLAYERS,
  MIN_RETAINED_MULTI,
  EVIDENCE_COUNT,
  TRUE_NAME_MS,
  THAW_MS,
  BEAM_TELL_MS,
  R3_FIRST_BEAM_MS,
  NAME_WINDOW_MS,
  VOTE_SPLIT_COOLDOWN_MS,
  HOLD_REBEGIN_COOLDOWN_MS,
  r3AtkFor,
  refillMsFor,
  R3_REFILL_FIRST_MS,
  R3_BY_N,
  r3GreysFor,
  evidenceHoldFor,
  beatMsFor,
  R3_GREY_STAGGER_MS,
  R3_GREY_STAGGER_SLOTS,
  TUTORIAL_FREEZE_MS,
  SOLO_SAFE_MS,
  SOLO_THAW_MS,
  WRONG_CAP,
  WRONG_TIER_GAIN,
  RECOVERY_LOSS,
  CLUE_MIN_OTHERS,
  ROUND_LIMIT_MS,
  BOSS_HP_PARTY,
  BOSS_HP_SOLO,
  STRIKE_DAMAGE,
  STRIKE_COOLDOWN_MS,
  STRIKER_POOL_DAMAGE,
  SUPPRESS_DAMAGE,
  SUPPRESS_WINDOW_MS,
  SUPPRESSED_DURATION_MS,
  GREY_HEALTH,
  GREY_DAMAGE,
  GREY_MOVE_EVERY_MS,
  GREY_ATTACK_EVERY_MS,
  GREY_TELL_MS,
  SIDESTEP_WINDOW_MS,
  R1_GREY_COUNT,
  R2_WAVES,
  GREYS_PER_WAVE,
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
};
