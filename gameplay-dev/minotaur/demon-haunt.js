'use strict';

/*
 * Demon Lord full-haunt authoritative loop director (H5-01.demon-banish —
 * Demon Lord: Loophole and Banish).
 *
 * Pure, clock-injected (`advanceTo(realMs)`), seeded deterministic RNG (no
 * wall-clock reads, no unseeded randomness). Reuses brain.js (Demon movement/
 * patrol/chase/stun/down/attack), campaign-lifecycle.cjs (multi-round phases),
 * fixture.js (graph), contract.cjs (metric room layouts), haunt-finales.json
 * (H5-01.demon-banish parameters) and haunt.js (shop catalog + professions).
 *
 * Source: sim/part2/hidden_files/gap-lane-02-boss-fights-fleshed-20261110.md
 * lines 322-331 (H5 Demon). Tags: LOCKED = user lock; SOURCE = number printed in
 * the source/scenario JSON; DESIGN DRAFT = chosen here, Ian may override.
 *
 * Flow:
 *   LOBBY -> begin (bossHpMax 100 solo / 200 party; solo declares "solo: hard")
 *   -> PREP (pick up >= 2 items: bagua-mirror, banish-sigil, circle-chalk)
 *   -> start -> R1 (3 imps) -> BREATHER_1 (45s, full heal, shop) -> R2 (2 waves
 *      x 2 hellhounds + active Demon with Noise Dash) -> BREATHER_2 -> R3
 *   -> COMPLETE | FAILED | STOPPED.
 *
 * Two Books (private bargain): at the start of each round (R1, R2, R3) ONE living
 * player is chosen by a matchNonce-seeded pick (host feeds crypto.randomInt) to
 * hear the whisper. Only that player's own `you.bargain` view and the Director
 * view (getDirectorSnapshot / getPrivateLog) ever show the text or the recipient.
 * Public snapshots, other players' `you`, players[], getLog/getRecentLog (host
 * recentEvents) and haunt status never carry it. A signed bargain is a contract,
 * not an instant loss: any living player breaks ALL signatures with a 10s hold
 * at `spine` (demon-loophole; needs a mirror item).
 *
 * Win (R3): `speakTrueName` at `spine`, then the Caller holds demon-banish at
 * `spine` for 2s while ALL other living connected players simultaneously hold
 * demon-circle at `hall`. A circle break pauses the ritual (progress kept) and
 * the Demon gains a Reaper Hunt mark on the weakest living player.
 */

const { buildGraph, MAX_SEEN } = require('./engine.js');
const brainLib = require('./brain.js');
const fixture = require('./fixture.js');
const contract = require('../minotaur-scene/sandbox/contract.cjs');
const CAMP = require('../minotaur-scene/sandbox/content/campaign-lifecycle.cjs');
const HAUNT_FINALES = require('../minotaur-scene/sandbox/content/haunt-finales.json');
const { SHOP_CATALOG, HAUNT_PROFESSIONS } = require('./haunt.js');

const DEMON_SCENARIO = HAUNT_FINALES.scenarios.find((s) => s.id === 'H5-01.demon-banish');
const role = (name, fallback) => (DEMON_SCENARIO && DEMON_SCENARIO.roles && DEMON_SCENARIO.roles[name]) || fallback;
const scnInt = (key, fallback) => (DEMON_SCENARIO && Number.isInteger(DEMON_SCENARIO[key]) ? DEMON_SCENARIO[key] : fallback);

const SCENARIO_ID = DEMON_SCENARIO ? DEMON_SCENARIO.id : 'H5-01.demon-banish';
const DEFINITION_ID = 'campaign.tribute-is-due.draft';
const BANISHED_OUTCOME = 'DEMON_BANISHED';
const BARGAIN_MAJORITY_OUTCOME = 'DEMON_BARGAIN_MAJORITY';
const REAPER_TAKEN_OUTCOME = 'DEMON_REAPER_TAKEN';
const PARTY_WIPED_OUTCOME = 'PARTY_WIPED';

const LOOPHOLE_NODE = role('demon-loophole', 'spine');
const CIRCLE_NODE = role('demon-circle', 'hall');
const BANISH_NODE = role('demon-banish', 'spine');
const TRUE_NAME_NODE = BANISH_NODE; // source: Caller speaks the true name at the mirror anchor

const LOOPHOLE_DURATION_MS = scnInt('loopholeDurationMs', 10000); // SOURCE 10s (DRAFT in source)
const BANISH_DURATION_MS = scnInt('banishDurationMs', 2000); // SOURCE 2s (DRAFT in source)
const CIRCLE_DURATION_MS = BANISH_DURATION_MS; // DESIGN DRAFT: circle holders hold the same 2s window
const MIN_PLAYERS = scnInt('minPlayers', 2);

const PREP_FOUND_MIN = 2; // DESIGN DRAFT (mirrors Cerberus)
const HOLD_LEASE_MS = 1500; // DESIGN DRAFT (mirrors siblings)
const BREATHER_MS = 45000; // DESIGN DRAFT (mirrors siblings)
const R1_IMP_COUNT = 3; // DESIGN DRAFT
const R2_WAVES = 2; // DESIGN DRAFT
const HOUNDS_PER_WAVE = 2; // DESIGN DRAFT

const BOSS_HP_PARTY = 200; // SOURCE (party 200)
const BOSS_HP_SOLO = 100; // SOURCE (solo 100). HP is vestigial: damage only stuns.
const SUPPRESS_DAMAGE = 50; // sibling threshold stun: 50 damage ...
const SUPPRESS_WINDOW_MS = 5000; // ... inside 5s ...
const SUPPRESSED_DURATION_MS = 12000; // ... suppresses the Demon 12s in R3 (buys the Caller time)
const R2_STUN_MS = 2000; // sibling R2 stun

const DEMON_DASH_DAMAGE = 20; // LOCKED boss hit
const DEMON_MELEE_DAMAGE = 20; // LOCKED boss hit
const NOISE_PINGS_TO_DASH = 3; // SOURCE: Noise Dash absorbs 3 noise pings, then dashes
const DASH_TELEGRAPH_MS = 1500; // DESIGN DRAFT (floor >= 1000 per L02 3.4)
const DASH_LANE_MIN_COS = 0.9; // DESIGN DRAFT: a 2-hop dash lane may bend at most ~25 degrees (forward collinear in room coordinates)
const DASH_RANGE_HOPS = 2; // DESIGN DRAFT: straight node-to-node lane, <= 2 hops (source: ~10m)
const DASH_RETRY_MS = 500; // DESIGN DRAFT: armed dash re-checks for a target this often

const SHIELD_COOLDOWN_MS = 10000; // SOURCE DRAFT: RIGHT PALM UP, cooldown 10s
const SHIELD_WINDOW_MS = 3000; // DESIGN DRAFT: a raised palm waits this long for one hit

const TAUNT_EVERY_MS = 15000; // SOURCE DRAFT: Static Mind, 1 per 15s (R3)
const TAUNT_SANITY_DAMAGE = 20; // SOURCE DRAFT: -20 Sanity, no Health damage

const REAPER_MAX_TAGS = 3; // DESIGN DRAFT: marked player tagged a 3rd time in R3 loses (mirrors Cerberus)
const BARGAIN_OFFER_ROUNDS = [1, 2, 3]; // DESIGN DRAFT: exactly one whisper offer per round
const R3_GRACE_MS = 20000; // DESIGN DRAFT (Ian-approved shape): a majority INHERITED into R3 gets this long to hold the loophole

const PLAYER_HP = 100;
const PLAYER_SANITY = 100;
const REVIVE_MS = 3000;
const REVIVE_HP = 50;
const MAX_PLAYERS = 8;
const HIT_RANGE_HOPS = 1;
const DISCONNECT_GRACE_MS = 60000;
const TRACKING_IMMUNITY_DELAY_MS = 2500;
const OFFER_ID_MAX = 32; // ids are `offer-<n>` (a handful of chars); the host schema may cap at 32
const MAX_CATCHUP_MS = 900000; // clock-jump clamp (same value as troll-haunt)
const BREATHER_FULL_HEAL = true;
const ROUND_CLEAR_COINS = 20; // mirrors haunt.js

const PLAY = ['R1', 'R2', 'R3'];
const MOVING = ['PREP', 'R1', 'BREATHER_1', 'R2', 'BREATHER_2', 'R3'];
const TERMINAL = ['COMPLETE', 'FAILED', 'STOPPED'];
const VALID_TRACKING_STATES = new Set(['tracking', 'limited', 'lost']);
const TRACKING_ALLOWED_CMDS = new Set(['allStop', 'cancel', 'cancelRevive', 'trackingState', 'resume']);
const HOST_PAUSED_ALLOWED_CMDS = new Set(['allStop', 'cancel', 'cancelRevive', 'trackingState']);
// Hold cancellations that are not a "circle break" (no pause mark): the round/session ended or froze.
const NO_BREAK_REASONS = new Set(['all-stop', 'failed', 'complete', 'ritual-complete', 'stop-generation', 'channels-cancelled', 'host-disconnected', 'host-expired']);

// A Caller hold cancelled for one of these keeps the ritual (the session froze or ended; nobody abandoned it).
const CALLER_KEEP_REASONS = new Set(['all-stop', 'failed', 'complete', 'stop-generation', 'channels-cancelled', 'host-disconnected', 'host-expired']);

const MIRROR_TYPES = ['BAGUA_MIRROR', 'YATA_MIRROR', 'OBSIDIAN_MIRROR'];

const ATTACK_CONFIG = {
  STRIKE_DAMAGE: 20,
  IMP_HEALTH: 40, // DESIGN DRAFT
  IMP_DAMAGE: 15, // DESIGN DRAFT
  HOUND_HEALTH: 25, // DESIGN DRAFT
  HOUND_DAMAGE: 15, // DESIGN DRAFT
  DEMON_DASH_DAMAGE,
  DEMON_MELEE_DAMAGE,
  LUNGE_TELEGRAPH_MS: 1500,
  DASH_TELEGRAPH_MS,
  SIDESTEP_EARLY_MS: 500,
  STUMBLE_MS: 2000,
  IMP_LUNGE_EVERY_MS: 6000,
  HOUND_LUNGE_EVERY_MS: 5000,
  ENEMY_PATROL_EVERY_MS: 4000,
  STRIKE_COOLDOWN_MS: 1000,
  STRIKE_RANGE_HOPS: 1,
};
const CFG = ATTACK_CONFIG;

// DESIGN DRAFT flavour for the whisper. The text is private: it never enters a public structure.
const BARGAIN_TEXTS = [
  { id: 'whisper-a', text: 'Sign, and the thing in the walls leaves your house alone. Only your name is owed.' },
  { id: 'whisper-b', text: 'Your friends cannot hear me. Sign, and I will let you walk out first.' },
  { id: 'whisper-c', text: 'One small signature and the hunt stops. Do not tell them what I offered.' },
];

// DESIGN DRAFT: only bagua-mirror has a mechanical use (loophole); sigil/chalk are PREP-count items.
const ITEMS = [
  { id: 'bagua-mirror', typeId: 'BAGUA_MIRROR', label: 'Bagua Mirror', nodeId: 'hall-fork', uses: 1, reusable: true, sanityCost: 0, cooldownMs: 0 },
  { id: 'banish-sigil', typeId: 'BANISH_SIGIL', label: 'Banish Sigil', nodeId: 'corner-a', uses: 1, reusable: true, sanityCost: 0, cooldownMs: 0 },
  { id: 'circle-chalk', typeId: 'CIRCLE_CHALK', label: 'Circle Chalk', nodeId: 'corner-b', uses: 1, reusable: true, sanityCost: 0, cooldownMs: 0 },
];
// Source: the loophole needs a mirror item (Bagua/Yata/Obsidian). Required iff a mirror item is a PREP pickup.
// Waiver: createDemonHaunt({ loopholeMirrorWaiver: true }) lifts the requirement (Director option).
const MIRROR_ITEM_IN_PREP = ITEMS.some((i) => MIRROR_TYPES.includes(i.typeId));

const SHOP_BY_ID = new Map(SHOP_CATALOG.map((item) => [item.id, item]));
const PROFESSION_BY_ID = new Map(HAUNT_PROFESSIONS.map((prof) => [prof.id, prof]));

const clone = (x) => JSON.parse(JSON.stringify(x));
const fail = (code, message) => ({ ok: false, error: { code, message } });
const ok = (extra) => Object.assign({ ok: true }, extra || {});

function normalizeNonce(nonce) {
  if (Number.isInteger(nonce)) return nonce | 0;
  if (typeof nonce === 'string' && nonce.length > 0) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < nonce.length; i += 1) {
      h ^= nonce.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h | 0;
  }
  return 0;
}

function mixSeed32(seed, nonce = 0) {
  let x = ((Number.isInteger(seed) ? seed : 1) ^ Math.imul(normalizeNonce(nonce), 0x9e3779b1)) >>> 0;
  x = (x + 0x9e3779b9) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0;
  return (x ^ (x >>> 16)) >>> 0;
}

function createMulberry32(seed, nonce = 0) {
  let state = mixSeed32(seed, nonce);
  return {
    next() {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 0x100000000;
    },
    int(max) {
      if (max <= 1) return 0;
      return Math.floor(this.next() * max);
    },
  };
}

function createDemonHaunt(options = {}) {
  let S;

  // ------------------------------------------------------------ build / state
  function build(opts) {
    const layout = contract.layouts.find((l) => l.roomId === opts.roomId);
    if (!layout) throw new TypeError(`unknown room ${opts.roomId}`);
    const seed = (Number.isInteger(opts.seed) ? opts.seed : 0) >>> 0;
    // matchNonce: the host feeds crypto.randomInt here so the whisper pick is CSPRNG-seeded; absent = 0 (deterministic).
    const matchNonce = opts.matchNonce !== undefined ? normalizeNonce(opts.matchNonce) : 0;
    const startAt = Number.isFinite(opts.startAt) ? Math.floor(opts.startAt) : 0;
    // Every ms config value is a whole number: a fractional delay would put a timer boundary between two integer ticks.
    const trackingImmunityDelayMs = Number.isFinite(opts.trackingImmunityDelayMs) && opts.trackingImmunityDelayMs >= 0
      ? Math.floor(opts.trackingImmunityDelayMs)
      : TRACKING_IMMUNITY_DELAY_MS;
    const pauseOnHostDisconnect = opts.pauseOnHostDisconnect !== false;
    const loopholeMirrorWaiver = opts.loopholeMirrorWaiver === true;
    const savedOpts = { roomId: opts.roomId, seed, matchNonce, startAt, pauseOnHostDisconnect, trackingImmunityDelayMs, loopholeMirrorWaiver };
    if (opts.positions && typeof opts.positions === 'object') savedOpts.positions = clone(opts.positions);

    const positions = opts.positions && typeof opts.positions === 'object'
      ? Object.assign(brainLib.positionsFromLayout(layout), clone(opts.positions))
      : brainLib.positionsFromLayout(layout);
    const graph = buildGraph(fixture.config().graph);

    const items = new Map();
    for (const raw of ITEMS) {
      items.set(raw.id, {
        id: raw.id,
        typeId: raw.typeId,
        label: raw.label,
        state: 'STAGED', // 'STAGED' | 'CARRIED' | 'CONSUMED'
        nodeId: raw.nodeId,
        carriedBy: null,
        uses: raw.uses,
        reusable: Boolean(raw.reusable),
        spent: false,
        readyAt: 0,
        sanityCost: raw.sanityCost || 0,
        cooldownMs: raw.cooldownMs || 0,
      });
    }

    const st = {
      opts: savedOpts,
      layout,
      graph,
      positions,
      real: startAt,
      lastReal: startAt,
      vt: 0,
      host: null,
      players: new Map(),
      items,
      found: [],
      camp: null,
      preStopCamp: null,
      imps: [],
      houndWaves: null,
      boss: {
        hp: BOSS_HP_PARTY,
        maxHp: BOSS_HP_PARTY,
        suppressedUntil: null,
        recoveries: 0,
        damageTaken: 0, // HP is vestigial: damage only feeds the stun threshold
        noisePings: 0,
        dashArmed: false,
        blockedHits: 0,
        tauntCount: 0,
        trueNameSpoken: false,
        trueNameSpokenBy: null,
        trueNameSpokenAt: null,
        banished: false,
        banishedBy: null,
        banishedAt: null,
        outcome: null,
        completedAt: null,
      },
      // PRIVATE (Two Books). Never copied into a public structure; see getSnapshot / getDirectorSnapshot.
      // contracts: outstanding signatures, keyed by signer id, independent of roster membership.
      // graceUntil: R3 inherited-majority grace deadline (virtual clock). rearmRound: unused since offers are HELD (not re-rolled) across ALL-STOP; kept so old checkpoints restore.
      bargain: { offers: [], offerN: 0, offerDue: null, history: [], contracts: [], graceUntil: null, rearmRound: null },
      privateLog: [],
      hitDepth: 0, // >0 while a Demon hit resolves: loss evaluation and circle-break marks wait until the hit is fully resolved
      pendingMark: null,
      reaper: { markedId: null, tags: 0, marks: 0 },
      ritual: null, // { callerId, progressMs, circleFormed, paused, breaks }
      holds: new Map(),
      holdN: 0,
      revives: [],
      breatherElapsed: 0,
      demonHitWindow: [],
      attacks: [],
      atkN: 0,
      nextEnemyAttackAt: 0,
      nextDashCheckAt: 0,
      nextTauntAt: 0,
      strikeAt: {},
      itemN: 0,
      stopped: false,
      stopGeneration: 0,
      stoppedAt: null,
      stoppedBy: null,
      hostPaused: false,
      pauseOnHostDisconnect,
      trackingImmunityDelayMs,
      seen: new Map(),
      log: [],
      cur: null,
      savedBrain: null,
      rep: null,
    };

    st.cur = brainLib.createBrain({
      graph: st.graph,
      positions: st.positions,
      seed,
      startNodeId: fixture.CREATURE.startNodeId,
      startAt: 0,
    });

    const D = DEFINITION_ID;
    const done = (e) => e.complete === true;
    const failPred = (e) => e.allDowned === true || e.bargainMajority === true || e.reaperTaken === true;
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
  function isPlay(st) { return !st.stopped && !!st.camp && PLAY.includes(st.camp.phase); }
  const phase = () => (S.stopped ? 'STOPPED' : S.camp ? S.camp.phase : 'LOBBY');
  const activeLogicalPhase = () => (S.stopped && S.preStopCamp ? S.preStopCamp.phase : phase());
  // Public log: never carries bargain data (host maps getRecentLog -> recentEvents).
  const log = (type, data) => S.log.push(Object.assign({ t: S.vt, phase: phase(), type }, data || {}));
  // Director-only log: bargain offers / signatures / breaks.
  const plog = (type, data) => S.privateLog.push(Object.assign({ t: S.vt, phase: phase(), type }, data || {}));
  const player = (id) => S.players.get(id) || null;
  const playersSorted = () => Array.from(S.players.values()).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const itemsSorted = () => Array.from(S.items.values()).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const inventoryOf = (pid) => itemsSorted().filter((it) => it.state === 'CARRIED' && it.carriedBy === pid).map((it) => it.id);
  const upPlayers = () => playersSorted().filter((p) => p.connected && !p.downed);
  const eligibleTargetPlayers = () => upPlayers().filter((p) => !p.trackingImmune);
  const allowedNodeIds = () => Array.from(S.graph.values()).filter((n) => !n.forbidden).map((n) => n.id);
  const nextRand = () => (S.camp ? CAMP.nextRandom(S.camp) : 0);
  // OQ-12 DESIGN DRAFT: the solo placeholder. One player is "solo: hard" (100 HP, no circle holders needed, and no majority
  // is possible, so a lone signature can only BLOCK the banish until the loophole). Ian has not ruled on solo yet.
  const soloHard = () => S.players.size <= 1;
  const mirrorRequired = () => MIRROR_ITEM_IN_PREP && !S.opts.loopholeMirrorWaiver;

  const isSuppressed = () => S.boss.suppressedUntil !== null && S.vt < S.boss.suppressedUntil;
  const isBossDone = () => S.boss.banished;
  // R1 is imps only: the Demon does not move, hear, melee or dash until R2.
  const demonActivePhase = () => { const ph = activeLogicalPhase(); return ph === 'R2' || ph === 'R3'; };
  const demonCanAct = () => {
    const cs = S.cur.getCreatureState();
    return demonActivePhase() && cs !== 'Stunned' && cs !== 'Down' && cs !== 'Stopped' && !isSuppressed() && !isBossDone();
  };
  const holdOf = (pid) => S.holds.get(pid) || null;
  const holdByKind = (kind) => Array.from(S.holds.values()).find((h) => h.kind === kind) || null;
  // Contracts live in S.bargain.contracts, NOT on the roster: a signer who leaves still binds the house until the loophole.
  const isSigned = (pid) => S.bargain.contracts.some((c) => c.playerId === pid);
  const signedIds = () => Array.from(new Set(S.bargain.contracts.map((c) => c.playerId))).sort();
  // A seat is "living" while it is not downed and is connected or still inside the reconnect grace window.
  const seatLive = (p) => !p.downed && (p.connected || (p.goneMs || 0) < DISCONNECT_GRACE_MS);
  const livingSeats = () => playersSorted().filter(seatLive);
  // ONE active channel per actor: a hold (loophole / circle / banish) and a revive are the same kind of busy.
  const isBusy = (pid) => S.holds.has(pid) || S.revives.some((r) => r.reviverId === pid);

  function hops(a, b) {
    if (a === b) return 0;
    const from = S.graph.get(a);
    if (!from) return Infinity;
    const seen = new Map([[a, 0]]);
    const q = [a];
    while (q.length) {
      const c = q.shift();
      for (const n of S.graph.get(c).connections) {
        if (S.graph.get(n).forbidden || seen.has(n)) continue;
        seen.set(n, seen.get(c) + 1);
        if (n === b) return seen.get(n);
        q.push(n);
      }
    }
    return Infinity;
  }

  // Shortest node path a..b over non-forbidden nodes (inclusive of both ends), or null.
  function pathBetween(a, b) {
    if (!S.graph.get(a) || !S.graph.get(b)) return null;
    if (a === b) return [a];
    const prev = new Map([[a, null]]);
    const q = [a];
    while (q.length) {
      const c = q.shift();
      for (const n of S.graph.get(c).connections) {
        if (S.graph.get(n).forbidden || prev.has(n)) continue;
        prev.set(n, c);
        if (n === b) {
          const out = [];
          for (let k = b; k !== null; k = prev.get(k)) out.unshift(k);
          return out;
        }
        q.push(n);
      }
    }
    return null;
  }

  // A dash is a straight run: one hop always qualifies; a longer lane must keep going forward (no doubling back, no diagonal
  // jink) in the room's metric layout. Unknown coordinates -> single hop only.
  function laneIsStraight(lane) {
    if (!lane || lane.length < 2) return false;
    if (lane.length === 2) return true;
    const P = lane.map((id) => S.positions[id]);
    if (P.some((v) => !Array.isArray(v))) return false;
    const seg = (i) => P[i + 1].map((c, k) => c - P[i][k]);
    const dot = (u, v) => u.reduce((a, c, k) => a + c * v[k], 0);
    const norm = (u) => Math.sqrt(dot(u, u));
    for (let i = 0; i + 2 < lane.length; i += 1) {
      const u = seg(i);
      const v = seg(i + 1);
      const d = norm(u) * norm(v);
      if (!(d > 0) || dot(u, v) / d < DASH_LANE_MIN_COS) return false;
    }
    return true;
  }

  function syncBrainPlayers() {
    S.cur.setPlayers(playersSorted().map((p) => ({
      id: p.id,
      nodeId: p.nodeId,
      connected: p.connected,
      downed: p.downed,
    })));
  }

  function recoverBrainFromDown() {
    const bs = S.cur.toJSON();
    if (bs.state === 'Down') {
      bs.state = 'Patrol';
      bs.downUntil = 0;
      bs.chase = null;
      bs.attack = null;
      bs.lastKnown = null;
      bs.nextStepAt = Math.max(bs.now + 1200, S.vt + 1200);
      S.cur = brainLib.restoreBrain(bs, { graph: S.graph, positions: S.positions });
      syncBrainPlayers();
    }
  }

  // The Demon sleeps through R1 (its brain clock is not advanced). Wake it at the start of R2 on a fresh clock so it does
  // not replay the R1 minutes as a burst of patrol steps.
  function wakeDemon() {
    const bs = S.cur.toJSON();
    bs.now = S.vt;
    bs.state = 'Patrol';
    bs.chase = null;
    bs.attack = null;
    bs.lastKnown = null;
    bs.nextStepAt = S.vt + 1200;
    S.cur = brainLib.restoreBrain(bs, { graph: S.graph, positions: S.positions });
    for (const pl of S.players.values()) {
      if (pl.trackingImmune) S.cur.ignorePlayer(pl.id);
    }
    syncBrainPlayers();
  }

  // The Demon dashes node-to-node: relocate the brain, then it resumes patrolling.
  function relocateDemon(nodeId) {
    const bs = S.cur.toJSON();
    bs.nodeId = nodeId;
    bs.state = 'Patrol';
    bs.chase = null;
    bs.attack = null;
    bs.lastKnown = null;
    bs.nextStepAt = Math.max(bs.now + 1200, S.vt + 1200);
    S.cur = brainLib.restoreBrain(bs, { graph: S.graph, positions: S.positions });
    for (const pl of S.players.values()) {
      if (pl.trackingImmune) S.cur.ignorePlayer(pl.id);
    }
    syncBrainPlayers();
  }

  // Noise pings: every real noise the Demon actually hears in R2/R3 is "absorbed"; the 3rd arms Noise Dash.
  function noteNoise(nodeId, source) {
    if (!isPlay(S)) return { heard: false, reason: 'inactive' };
    if (!demonActivePhase()) return { heard: false, reason: 'dormant' };
    const radius = source && source.radius !== undefined ? source.radius : undefined;
    const res = S.cur.noise(nodeId, radius, source || {});
    const ph = phase();
    if (res.heard && !(source && source.noPing) && (ph === 'R2' || ph === 'R3') && demonCanAct() &&
        !S.boss.dashArmed && !S.attacks.some((a) => a.creatureId === 'demon')) {
      S.boss.noisePings += 1;
      log('demon-noise-ping', { count: S.boss.noisePings, nodeId });
      if (S.boss.noisePings >= NOISE_PINGS_TO_DASH) {
        S.boss.dashArmed = true;
        S.nextDashCheckAt = S.vt;
        log('demon-dash-armed', { count: S.boss.noisePings });
      }
    }
    return res;
  }

  // ------------------------------------------------------------ enemies (R1 imps / R2 hellhounds)
  function spawnR1Imps() {
    const pad = (v, w) => String(v).padStart(w, '0');
    const nodes = allowedNodeIds().filter((id) => id !== 'hall');
    S.imps = [];
    for (let i = 0; i < R1_IMP_COUNT; i += 1) {
      const nodeId = nodes[Math.floor(nextRand() * nodes.length)];
      S.imps.push({
        id: `imp-${pad(i + 1, 2)}`,
        kind: 'demon-imp',
        nodeId,
        health: CFG.IMP_HEALTH,
        damage: CFG.IMP_DAMAGE,
        status: 'ALIVE',
        stumbledUntil: 0,
        nextPatrolAt: S.vt + CFG.ENEMY_PATROL_EVERY_MS,
      });
    }
    S.nextEnemyAttackAt = S.vt + CFG.IMP_LUNGE_EVERY_MS;
    log('imps-spawned', { count: S.imps.length });
  }

  function spawnR2HoundWaves() {
    const pad = (v, w) => String(v).padStart(w, '0');
    const nodes = allowedNodeIds();
    const waves = [];
    for (let w = 0; w < R2_WAVES; w += 1) {
      const enemies = [];
      for (let i = 0; i < HOUNDS_PER_WAVE; i += 1) {
        const nodeId = nodes[Math.floor(nextRand() * nodes.length)];
        enemies.push({
          id: `r2-w${w + 1}-hound-${pad(i + 1, 2)}`,
          kind: 'hellhound',
          nodeId,
          health: CFG.HOUND_HEALTH,
          damage: CFG.HOUND_DAMAGE,
          status: 'ALIVE',
          stumbledUntil: 0,
          nextPatrolAt: S.vt + CFG.ENEMY_PATROL_EVERY_MS,
        });
      }
      waves.push({ id: `wave-${w + 1}`, status: w === 0 ? 'ACTIVE' : 'PENDING', enemies });
    }
    S.houndWaves = { currentWaveIndex: 0, waves };
    S.nextEnemyAttackAt = S.vt + CFG.HOUND_LUNGE_EVERY_MS;
    log('wave-started', { waveId: waves[0].id, waveIndex: 1, totalWaves: R2_WAVES, count: waves[0].enemies.length });
  }

  function activeEnemies() {
    const ph = activeLogicalPhase();
    if (ph === 'R1') return S.imps;
    if (ph === 'R2' && S.houndWaves && S.houndWaves.currentWaveIndex < S.houndWaves.waves.length) {
      const wave = S.houndWaves.waves[S.houndWaves.currentWaveIndex];
      return wave && wave.status === 'ACTIVE' ? wave.enemies : [];
    }
    return [];
  }

  function enemyById(id) {
    for (const e of S.imps) if (e.id === id) return e;
    if (S.houndWaves) {
      for (const w of S.houndWaves.waves) {
        for (const e of w.enemies) if (e.id === id) return e;
      }
    }
    return null;
  }

  function patrolEnemies() {
    const ph = phase();
    if (ph !== 'R1' && ph !== 'R2') return;
    const busy = new Set(S.attacks.map((a) => a.creatureId));
    const eligible = eligibleTargetPlayers();
    for (const e of activeEnemies()) {
      if (e.status !== 'ALIVE' || busy.has(e.id)) continue;
      if (S.vt < (e.stumbledUntil || 0)) continue;
      if (S.vt < (e.nextPatrolAt || 0)) continue;
      e.nextPatrolAt = S.vt + CFG.ENEMY_PATROL_EVERY_MS;
      if (eligible.some((p) => p.nodeId === e.nodeId)) continue;
      const node = S.graph.get(e.nodeId);
      if (!node) continue;
      const opts = node.connections.filter((nid) => {
        const target = S.graph.get(nid);
        return target && !target.forbidden;
      });
      if (!opts.length) continue;
      e.nodeId = opts[Math.floor(nextRand() * opts.length)];
      log('enemy-moved', { enemyId: e.id, kind: e.kind, nodeId: e.nodeId });
    }
  }

  // ------------------------------------------------------------ Two Books: private bargain
  function expireOffers() {
    for (const o of S.bargain.offers) {
      if (o.status === 'OFFERED' || o.status === 'HELD') {
        o.status = 'EXPIRED';
        o.answeredAt = S.vt;
        plog('bargain-expired', { offerId: o.id, recipientId: o.recipientId, round: o.round });
      }
    }
    S.bargain.offerDue = null;
  }

  // The whisper schedule is PUBLIC-DERIVED: the round's recipient and text depend only on (seed, matchNonce, round) and the public
  // seat roster / who is up. They never look at who signed or refused (nor at any counter those answers advance), so no player's
  // view of their own whisper can reveal another player's private choice. A recipient who already signed is still whispered to
  // (answering is a no-op), so being skipped is not observable either.
  function tryOffer() {
    if (S.bargain.offerDue === null || !isPlay(S) || S.hostPaused) return;
    const up = new Set(upPlayers().map((p) => p.id));
    if (!up.size) return; // first eligible moment: retried every step
    const round = S.bargain.offerDue;
    const seats = playersSorted();
    const base = createMulberry32(S.opts.seed, S.opts.matchNonce | 0).int(seats.length);
    let recipient = null;
    for (let k = 0; k < seats.length && !recipient; k += 1) {
      const seat = seats[(base + round - 1 + k) % seats.length];
      if (up.has(seat.id)) recipient = seat;
    }
    S.bargain.offerDue = null;
    S.bargain.offerN += 1; // private issuance count (Director/checkpoint only; never feeds an id, a pick or a view)
    const rng = createMulberry32(S.opts.seed, (S.opts.matchNonce + Math.imul(round, 7919)) | 0);
    const text = BARGAIN_TEXTS[rng.int(BARGAIN_TEXTS.length)];
    const offer = {
      // The visible id comes only from facts in the recipient's own view (the round). The global issuance counter `offerN`
      // depends on how OTHER players answered, so it stays private: never in an id, a snapshot, a log or an error.
      id: `offer-r${round}`,
      round,
      recipientId: recipient.id,
      textId: text.id,
      text: text.text,
      status: 'OFFERED',
      offeredAt: S.vt,
      answeredAt: null,
      // PRIVATE (Director/checkpoint only; never in a snapshot, log or error): the recipient was already signed when this was
      // issued. Such a repeat whisper is non-binding for its whole life: answering it can never create OR restore a contract
      // (a delayed answer must not undo a completed loophole).
      repeat: isSigned(recipient.id),
    };
    S.bargain.offers.push(offer);
    plog('bargain-offered', { offerId: offer.id, recipientId: recipient.id, round, textId: text.id });
  }

  function openOffer(pid) {
    return S.bargain.offers.find((o) => o.recipientId === pid && o.status === 'OFFERED') || null;
  }

  // Living signers among living seats only. Seats in reconnect grace still count as living (a flaky phone is not a loss).
  function majorityRule() {
    const seats = livingSeats();
    if (S.players.size < 2 || seats.length < 2) return false; // OQ-12 DESIGN DRAFT (solo placeholder): a lone seat can never be a majority
    const signed = seats.filter((p) => isSigned(p.id)).length;
    return signed * 2 > seats.length;
  }

  // The R3 inherited-majority grace only protects a majority that has been standing since R3 began. The moment the standing
  // majority is gone (a signer or seat leaves, even while frozen), the grace is void: any later majority is NEW and immediate.
  function reconcileGrace() {
    if (S.bargain.graceUntil !== null && !majorityRule()) S.bargain.graceUntil = null;
  }

  function breakContract(byId) {
    const ids = signedIds();
    S.bargain.contracts = [];
    if (ids.length) {
      S.bargain.history.push({ at: S.vt, brokenBy: byId, signedIds: ids });
      plog('bargain-broken', { brokenBy: byId, signedIds: ids });
    }
    return ids.length > 0;
  }

  // ------------------------------------------------------------ Demon damage: stun threshold only (HP vestigial)
  function updateBossWindows() {
    if (isBossDone()) return;
    if (S.boss.suppressedUntil !== null && S.vt >= S.boss.suppressedUntil) {
      S.boss.suppressedUntil = null;
      S.boss.recoveries += 1;
      recoverBrainFromDown();
      S.boss.noisePings = 0;
      S.boss.dashArmed = false;
      log('demon-recovered', { reason: 'suppression-expired', recoveries: S.boss.recoveries, trueNameSpoken: S.boss.trueNameSpoken });
    }
  }

  function applyDemonDamage(pid, amount, source) {
    const ph = phase();
    const wasSuppressed = isSuppressed();
    let suppressedNow = false;
    let stunned = false;
    S.boss.damageTaken += amount; // vestigial HP: tracked, never lethal, never the win

    if (ph === 'R3' && !isBossDone() && !wasSuppressed) {
      S.demonHitWindow = S.demonHitWindow.filter((h) => S.vt - h.at <= SUPPRESS_WINDOW_MS);
      S.demonHitWindow.push({ at: S.vt, amount });
      const windowSum = S.demonHitWindow.reduce((acc, h) => acc + h.amount, 0);
      if (windowSum >= SUPPRESS_DAMAGE) {
        suppressedNow = true;
        S.boss.suppressedUntil = S.vt + SUPPRESSED_DURATION_MS;
        S.demonHitWindow = [];
        S.boss.noisePings = 0;
        S.boss.dashArmed = false;
        for (const a of S.attacks.filter((x) => x.creatureId === 'demon')) dropAttack(a, 'demon-suppressed');
        S.cur.fell(SUPPRESSED_DURATION_MS);
        log('demon-suppressed', { by: pid, source, durationMs: SUPPRESSED_DURATION_MS, suppressedUntil: S.boss.suppressedUntil });
      }
    } else if (ph === 'R2') {
      S.demonHitWindow = S.demonHitWindow.filter((h) => S.vt - h.at <= SUPPRESS_WINDOW_MS);
      S.demonHitWindow.push({ at: S.vt, amount });
      const windowSum = S.demonHitWindow.reduce((acc, h) => acc + h.amount, 0);
      const cState = S.cur.getCreatureState();
      if (windowSum >= SUPPRESS_DAMAGE && cState !== 'Stunned' && cState !== 'Down' && cState !== 'Stopped') {
        S.demonHitWindow = [];
        stunned = S.cur.stun(R2_STUN_MS);
        if (stunned) {
          for (const a of S.attacks.filter((x) => x.creatureId === 'demon')) dropAttack(a, 'demon-stunned');
          log('demon-stunned', { by: pid, source, durationMs: R2_STUN_MS });
        }
      }
    }
    return { stunned, suppressedNow };
  }

  const currentWindowDamage = () => (isSuppressed()
    ? SUPPRESS_DAMAGE
    : S.demonHitWindow.filter((h) => S.vt - h.at <= SUPPRESS_WINDOW_MS).reduce((acc, h) => acc + h.amount, 0));

  // ------------------------------------------------------------ holds / revives / attacks
  function cancelHold(pid, reason) {
    const ch = S.holds.get(pid);
    if (!ch) return false;
    S.holds.delete(pid);
    log('hold-cancelled', { channelId: ch.id, kind: ch.kind, playerId: pid, itemId: ch.itemId, nodeId: ch.nodeId, reason: reason || 'cancelled' });
    if (ch.kind === 'demon-circle') onCircleHoldEnded(pid, reason);
    // The Caller abandoning (cancel, left the node, disconnected, downed, lease lapsed) wipes the ritual: progress and
    // circleFormed die with them, so a different Caller cannot inherit it and no false circle-break mark follows.
    // Session-level freezes (ALL-STOP / host loss) keep progress; startBanishHold still refuses to hand it to another Caller.
    if (ch.kind === 'demon-banish' && S.ritual && !CALLER_KEEP_REASONS.has(reason)) {
      log('ritual-abandoned', { playerId: pid, reason: reason || 'cancelled', progressMs: S.ritual.progressMs });
      S.ritual = null;
    }
    return true;
  }

  // Progress retained across an ALL-STOP belongs to a Caller who is still there. If that Caller walks off, drops, is downed or
  // their seat expires while no hold is live, the retained ritual dies with the abandonment (a live hold is wiped by cancelHold).
  function abandonRetainedRitual(pid, reason) {
    const live = S.holds.get(pid);
    if (!S.ritual || S.ritual.callerId !== pid || (live && live.kind === 'demon-banish')) return; // an unrelated hold shields nothing
    log('ritual-abandoned', { playerId: pid, reason, progressMs: S.ritual.progressMs });
    S.ritual = null;
  }

  // An enemy that leaves its attack state gets its next patrol scheduled explicitly, so an overdue patrol (skipped while it
  // was busy) never fires on whatever tick happens to come next.
  function enemyAttackEnded(a) {
    const e = a.creatureId && a.creatureId !== 'demon' ? enemyById(a.creatureId) : null;
    if (e) e.nextPatrolAt = S.vt + CFG.ENEMY_PATROL_EVERY_MS;
  }

  function dropAttack(a, reason) {
    const idx = S.attacks.indexOf(a);
    if (idx !== -1) S.attacks.splice(idx, 1);
    enemyAttackEnded(a);
    log('attack-cancelled', { id: a.id, kind: a.kind, creatureId: a.creatureId || null, targetId: a.targetId, reason });
  }

  function cancelAttacks(reason) {
    if (!S.attacks.length) return;
    log('attacks-cancelled', { reason, count: S.attacks.length });
    S.attacks = [];
  }

  function cancelPlayerChannels(pid, reason) {
    cancelHold(pid, reason);
    const before = S.revives.length;
    S.revives = S.revives.filter((r) => r.reviverId !== pid);
    if (S.revives.length !== before) log('revive-cancelled', { reviverId: pid, reason });
  }

  function cancelChannels(reason) {
    for (const pid of Array.from(S.holds.keys())) cancelHold(pid, reason || 'channels-cancelled');
    for (const r of S.revives) {
      log('revive-cancelled', { reviverId: r.reviverId, targetId: r.targetId, reason: reason || 'channels-cancelled' });
    }
    S.revives = [];
    cancelAttacks(reason || 'channels-cancelled');
    // A freeze (ALL-STOP, host loss, failure) keeps ritual progress but dissolves the circle: nobody is "holding" it any more,
    // so no later cancel can be read as a circle break (and no Reaper mark is attributed to it).
    if (S.ritual) {
      S.ritual.circleFormed = false;
      S.ritual.paused = true;
    }
    if (reason) log('channels-cancelled', { reason });
  }

  // Holds are processed Caller-first: abandonment by the Caller wipes the ritual BEFORE any circle break is evaluated, so the
  // outcome of simultaneous expiries never depends on insertion order.
  const holdEntriesCallerFirst = () => Array.from(S.holds.entries())
    .sort((a, b) => (b[1].kind === 'demon-banish') - (a[1].kind === 'demon-banish'));

  function expireHolds() {
    for (const [pid, ch] of holdEntriesCallerFirst()) {
      if (ch.stopGeneration !== S.stopGeneration) cancelHold(pid, 'stop-generation');
      else if (S.vt >= ch.leaseExpiresAt) cancelHold(pid, 'lease-expired');
    }
  }

  const mirrorOk = (pid, itemId) => {
    if (!mirrorRequired()) return true;
    const item = itemId ? S.items.get(itemId) : null;
    return Boolean(item && MIRROR_TYPES.includes(item.typeId) && item.state === 'CARRIED' && item.carriedBy === pid);
  };

  function validateChannels() {
    for (const [pid, ch] of holdEntriesCallerFirst()) {
      const p = player(pid);
      const baseOk = Boolean(p && p.connected && !p.downed && p.trackingState === 'tracking' &&
        PLAY.includes(phase()) && !isBossDone() && p.nodeId === ch.nodeId);
      if (!baseOk) {
        cancelHold(pid, 'invalidated');
        continue;
      }
      if (ch.kind === 'demon-loophole') {
        if (!mirrorOk(pid, ch.itemId)) cancelHold(pid, 'invalidated');
      } else if (ch.kind === 'demon-circle') {
        if (phase() !== 'R3') cancelHold(pid, 'invalidated');
      } else if (ch.kind === 'demon-banish') {
        if (phase() !== 'R3' || !S.boss.trueNameSpoken) cancelHold(pid, 'invalidated');
      } else {
        cancelHold(pid, 'invalidated');
      }
    }

    S.revives = S.revives.filter((r) => {
      const a = player(r.reviverId);
      const b = player(r.targetId);
      const good = !!(a && b && a.connected && !a.downed && a.trackingState === 'tracking' &&
        b.downed && b.connected && a.nodeId === b.nodeId && PLAY.includes(phase()));
      if (!good) log('revive-cancelled', { reviverId: r.reviverId, targetId: r.targetId, reason: 'invalidated' });
      return good;
    });
  }

  // Every revive due at this instant completes TOGETHER, then loss/offers are judged once: the verdict never depends on
  // insertion order, and nothing mutates after a terminal outcome (revives are cleared by the failure itself).
  function completeRevives() {
    const due = S.revives.filter((r) => S.vt >= r.completeAt);
    if (!due.length) return;
    S.revives = S.revives.filter((r) => !due.includes(r));
    for (const r of due) revive(player(r.targetId), `revive:${r.reviverId}`);
    reconcileRitual();
    tryOffer(); // a whisper that was waiting for a living player is issued now, not on whichever tick comes next
    checkLose(); // returning seats change the living-seat count (majority)
  }

  // ------------------------------------------------------------ banish ritual: circle, pause, Reaper Hunt mark
  const circleHolders = () => upPlayers().filter((p) => holdOf(p.id) && holdOf(p.id).kind === 'demon-circle');

  function ritualConditionsMet() {
    const banish = holdByKind('demon-banish');
    if (!banish || !S.boss.trueNameSpoken) return false;
    // OQ-12 DESIGN DRAFT (solo placeholder): no other living players -> no circle requirement (the Director witnesses, like Cerberus solo).
    return upPlayers().filter((p) => p.id !== banish.playerId)
      .every((p) => holdOf(p.id) && holdOf(p.id).kind === 'demon-circle');
  }

  // After a circle break the ritual stays paused until a player re-affirms the circle (beginCircle / beginBanish).
  const ritualRunning = () => Boolean(S.ritual) && !S.ritual.needsReform && ritualConditionsMet();

  function refreshRitual() {
    if (!S.ritual) return;
    if (ritualConditionsMet()) {
      S.ritual.circleFormed = true;
      S.ritual.paused = false;
      S.ritual.needsReform = false;
    }
  }

  // The circle's membership is judged the instant the roster changes (connect, disconnect, expiry, down, revive), exactly as the
  // next tick would judge it, but without crediting any progress. Otherwise a break at the same instant is attributed against
  // a stale circle and the result depends on whether a millisecond passed first.
  function reconcileRitual() {
    if (!S.ritual || isBossDone() || !PLAY.includes(phase())) return;
    // While the session is frozen (host pause / ALL-STOP) nothing is forming or breaking: the circle is judged on resume.
    if (S.hostPaused || S.stopped) return;
    if (ritualRunning()) {
      S.ritual.circleFormed = true;
      S.ritual.paused = false;
    } else {
      if (S.ritual.circleFormed && holdByKind('demon-banish')) S.ritual.circleFormed = false;
      S.ritual.paused = true;
    }
  }

  function ritualTick(dt) {
    if (!S.ritual || isBossDone()) return;
    if (ritualRunning()) {
      S.ritual.circleFormed = true;
      S.ritual.paused = false;
      S.ritual.progressMs = Math.min(BANISH_DURATION_MS, S.ritual.progressMs + dt);
    } else {
      // Circle changed without a holder breaking (e.g. a revived player now owes a hold): pause, no mark.
      if (S.ritual.circleFormed && holdByKind('demon-banish')) S.ritual.circleFormed = false;
      S.ritual.paused = true;
    }
  }

  function markWeakest(reason) {
    const living = upPlayers();
    if (!living.length) return null;
    const lowest = Math.min(...living.map((p) => p.hp));
    const tied = living.filter((p) => p.hp === lowest);
    const pick = tied[Math.floor(nextRand() * tied.length)];
    if (S.reaper.markedId !== pick.id) {
      S.reaper.markedId = pick.id;
      S.reaper.tags = 0;
    }
    S.reaper.marks += 1;
    log('reaper-marked', { playerId: pick.id, hp: pick.hp, reason, markTags: S.reaper.tags });
    return pick.id;
  }

  function onCircleHoldEnded(pid, reason) {
    // Holds may end during a freeze, but a circle break is a penalty and nothing is judged then: reconcileRitual() settles the
    // circle when play resumes (without a mark).
    if (!S.ritual || !S.ritual.circleFormed || !isPlay(S) || phase() !== 'R3' || S.stopped || S.hostPaused || isBossDone()) return;
    if (NO_BREAK_REASONS.has(reason)) return;
    S.ritual.circleFormed = false;
    S.ritual.paused = true;
    S.ritual.needsReform = true;
    S.ritual.breaks += 1;
    log('ritual-paused', { playerId: pid, reason: reason || 'circle-break', progressMs: S.ritual.progressMs });
    if (S.hitDepth > 0) S.pendingMark = 'circle-break'; // a Demon hit is mid-resolution: mark after it settles
    else markWeakest('circle-break');
  }

  // ------------------------------------------------------------ damage / down / revive / lose
  function damage(pid, amount, source) {
    const p = player(pid);
    if (!p || p.downed || !isPlay(S) || !Number.isInteger(amount) || amount <= 0) return false;
    if (p.trackingImmune) {
      log('damage-blocked-tracking-loss', { playerId: pid, amount, source });
      return false;
    }
    if (p.shieldUntil > S.vt) {
      // RIGHT PALM UP: blocks exactly 1 physical hit. A blocked hit is no damage, no mark tag, no stun-window input.
      p.shieldUntil = 0;
      S.boss.blockedHits += 1;
      log('hit-blocked', { playerId: pid, amount, source });
      return false;
    }
    let remaining = amount;
    let absorbed = 0;
    if (p.tattooPool > 0) {
      absorbed = Math.min(p.tattooPool, remaining);
      p.tattooPool -= absorbed;
      remaining -= absorbed;
    }
    if (remaining <= 0) {
      log('damage', { playerId: pid, amount: 0, absorbed, hp: p.hp, source });
      return true;
    }
    if (p.hp - remaining <= 0 && p.spotterArmed) {
      p.spotterArmed = false;
      p.hp = 10;
      log('spotter-saved', { playerId: pid, amount: remaining, hp: p.hp, source });
      cancelHold(pid, 'bearer-damaged');
      return true;
    }
    p.hp = Math.max(0, p.hp - remaining);
    log('damage', Object.assign({ playerId: pid, amount: remaining, hp: p.hp, source }, absorbed > 0 ? { absorbed } : {}));
    // Lethal: goDown sets `downed` BEFORE its channels are cancelled, so a zero-HP holder is never "living" for a circle-break mark.
    if (p.hp === 0) goDown(p, source);
    else cancelHold(pid, 'bearer-damaged');
    return true;
  }

  // A physical Demon hit, resolved atomically: the tag counts against the mark the victim carried BEFORE the hit; any
  // circle-break mark the hit causes is picked only after downing is resolved; loss is evaluated once at the end.
  function demonHit(pid, amount, source) {
    const markedBefore = phase() === 'R3' && S.reaper.markedId === pid;
    S.hitDepth += 1;
    const landed = damage(pid, amount, source);
    S.hitDepth -= 1;
    if (landed && markedBefore) {
      S.reaper.tags += 1;
      log('reaper-tagged', { playerId: pid, markTags: S.reaper.tags, maxMarkTags: REAPER_MAX_TAGS, source });
      if (S.reaper.tags >= REAPER_MAX_TAGS) S.boss.outcome = REAPER_TAKEN_OUTCOME;
    }
    if (S.pendingMark) {
      const why = S.pendingMark;
      S.pendingMark = null;
      if (S.reaper.tags < REAPER_MAX_TAGS) markWeakest(why);
    }
    checkLose();
    return landed;
  }

  function goDown(p, source) {
    p.downed = true;
    p.downedBy = source;
    cancelPlayerChannels(p.id, 'player-downed');
    abandonRetainedRitual(p.id, 'player-downed');
    for (const a of S.attacks.slice()) {
      if (a.targetId === p.id) dropAttack(a, 'target-down');
    }
    syncBrainPlayers();
    reconcileRitual();
    log('downed', { playerId: p.id, source });
    checkLose();
  }

  function revive(p, source) {
    if (!p) return;
    p.downed = false;
    p.downedBy = null;
    p.hp = REVIVE_HP;
    syncBrainPlayers();
    log('revived', { playerId: p.id, source });
  }

  function failRun(reason, evidence) {
    const ph = phase();
    if (!PLAY.includes(ph)) return;
    const outcome = reason === 'bargain-majority' ? BARGAIN_MAJORITY_OUTCOME
      : reason === 'reaper-taken' ? REAPER_TAKEN_OUTCOME
        : PARTY_WIPED_OUTCOME;
    S.boss.outcome = outcome;
    S.camp = CAMP.failCampaign(S.camp, S.rep.fail[ph], evidence, S.real);
    expireOffers(); // terminal: nothing may stay answerable
    cancelChannels('failed');
    S.cur.stop();
    // Public failure event: reason + outcome only, no signer ids.
    log('failed', { outcome, reason, markTags: S.reaper.tags, maxMarkTags: REAPER_MAX_TAGS });
  }

  function checkLose() {
    const ph = phase();
    // Nothing is judged while the session is frozen (host pause / ALL-STOP); the roster is judged when the freeze lifts.
    if (!PLAY.includes(ph) || S.players.size === 0 || S.hitDepth > 0 || S.hostPaused || S.stopped) return;
    if (S.reaper.tags >= REAPER_MAX_TAGS) {
      failRun('reaper-taken', { reaperTaken: true, markTags: S.reaper.tags });
      return;
    }
    if (ph === 'R3') {
      if (majorityRule()) {
        // A majority inherited into R3 has a grace window (virtual clock, frozen by ALL-STOP); a new one loses at once.
        if (S.bargain.graceUntil === null || S.vt >= S.bargain.graceUntil) {
          failRun('bargain-majority', { bargainMajority: true });
          return;
        }
      } else {
        S.bargain.graceUntil = null; // the inherited majority is gone: any future majority is new and immediate
      }
    }
    if (playersSorted().every((p) => p.downed || (!p.connected && (p.goneMs || 0) >= DISCONNECT_GRACE_MS))) {
      failRun('party-wiped', { allDowned: true });
    }
  }

  // ------------------------------------------------------------ combat / telegraphed lunges & Noise Dash
  function beginAttack(a) {
    const telegraph = a.telegraphMs !== undefined ? a.telegraphMs : CFG.LUNGE_TELEGRAPH_MS;
    const atk = Object.assign({ id: `atk-${++S.atkN}`, startedAt: S.vt, hitAt: S.vt + telegraph, gen: S.stopGeneration }, a);
    delete atk.telegraphMs;
    S.attacks.push(atk);
    log('attack-started', { id: atk.id, kind: atk.kind, creatureId: atk.creatureId || null, targetId: atk.targetId, hitAt: atk.hitAt });
  }

  function resolveAttack(a, timing) {
    const isDemon = a.creatureId === 'demon';
    const enemy = a.creatureId && !isDemon ? enemyById(a.creatureId) : null;
    if (a.creatureId && !isDemon && (!enemy || enemy.status !== 'ALIVE')) {
      dropAttack(a, 'enemy-dead');
      return false;
    }
    const idx = S.attacks.indexOf(a);
    if (idx !== -1) S.attacks.splice(idx, 1);
    enemyAttackEnded(a);

    let outcome = 'turned';
    if (timing === 'TOO_LATE') {
      outcome = 'hit';
      const dmg = a.damage !== undefined ? a.damage : (enemy ? enemy.damage : DEMON_DASH_DAMAGE);
      if (a.kind === 'demon-dash') {
        // The Demon runs the lane it telegraphed and lands on the recorded endpoint. It does NOT track the target:
        // only someone still standing on that endpoint is hit.
        const target = player(a.targetId);
        relocateDemon(a.toNodeId);
        noteNoise(a.toNodeId, { realOrFake: 'real', loud: true, radius: null, noPing: true });
        if (target && !target.downed && target.nodeId === a.toNodeId) {
          demonHit(a.targetId, dmg, a.kind);
        } else {
          outcome = 'missed';
          log('demon-dash-missed', { targetId: a.targetId, toNodeId: a.toNodeId });
        }
      } else {
        damage(a.targetId, dmg, a.kind);
      }
    } else if (timing === 'LAST_MOMENT') {
      outcome = 'stumble';
      if (enemy) enemy.stumbledUntil = Math.max(enemy.stumbledUntil || 0, S.vt + CFG.STUMBLE_MS);
      if (isDemon) {
        const cState = S.cur.getCreatureState();
        if (cState !== 'Down' && cState !== 'Stopped' && !isSuppressed()) S.cur.stun(CFG.STUMBLE_MS);
        S.boss.noisePings = 0;
      }
    }
    log('attack-resolved', { id: a.id, kind: a.kind, creatureId: a.creatureId || null, targetId: a.targetId, timing, outcome });
    return true;
  }

  // Due telegraphs resolve BEFORE any movement in the step (patrol), so what happens at an instant never depends on tick order.
  function resolveDueAttacks() {
    for (const a of S.attacks.slice().sort((x, y) => x.hitAt - y.hitAt || (x.id < y.id ? -1 : 1))) {
      const p = player(a.targetId);
      const isDemon = a.creatureId === 'demon';
      const e = a.creatureId && !isDemon ? enemyById(a.creatureId) : null;
      if (a.gen !== S.stopGeneration) dropAttack(a, 'stop-generation');
      else if (!p || !p.connected || p.downed) dropAttack(a, 'target-down');
      else if (p.trackingImmune) dropAttack(a, 'target-tracking-immune');
      else if (isDemon && (['Stunned', 'Stopped', 'Down'].includes(S.cur.getCreatureState()) || isSuppressed() || isBossDone())) {
        dropAttack(a, 'demon-incapacitated');
      } else if (e && e.status !== 'ALIVE') dropAttack(a, 'enemy-dead');
      else if (S.vt >= a.hitAt) resolveAttack(a, 'TOO_LATE');
      if (!PLAY.includes(phase())) return;
    }
  }

  function startAttacks() {
    const ph = phase();
    if ((ph === 'R1' || ph === 'R2') && S.vt >= S.nextEnemyAttackAt) {
      S.nextEnemyAttackAt = S.vt + (ph === 'R1' ? CFG.IMP_LUNGE_EVERY_MS : CFG.HOUND_LUNGE_EVERY_MS);
      const busy = new Set(S.attacks.map((a) => a.creatureId));
      const reach = (e) => eligibleTargetPlayers().filter((p) => hops(p.nodeId, e.nodeId) <= CFG.STRIKE_RANGE_HOPS);
      const pool = activeEnemies().filter((e) =>
        e.status === 'ALIVE' && !busy.has(e.id) && S.vt >= (e.stumbledUntil || 0) && reach(e).length > 0);
      if (pool.length) {
        const chosen = pool[Math.floor(nextRand() * pool.length)];
        const targets = reach(chosen);
        const target = targets[Math.floor(nextRand() * targets.length)];
        beginAttack({
          kind: ph === 'R1' ? 'imp-lunge' : 'hound-lunge',
          creatureId: chosen.id,
          targetId: target.id,
          damage: chosen.damage,
          telegraphMs: CFG.LUNGE_TELEGRAPH_MS,
        });
      }
    }

    // Noise Dash: armed by the 3rd absorbed ping; straight node-to-node lane, telegraphed, sidestep-dodgeable.
    if ((ph === 'R2' || ph === 'R3') && S.boss.dashArmed && S.vt >= S.nextDashCheckAt) {
      S.nextDashCheckAt = S.vt + DASH_RETRY_MS;
      if (demonCanAct() && !S.attacks.some((a) => a.creatureId === 'demon')) {
        const dNode = S.cur.getNodeId();
        // The lane is validated NOW (a real straight node path no longer than DASH_RANGE_HOPS) and recorded on the attack.
        const lanes = new Map();
        const targets = eligibleTargetPlayers().filter((p) => {
          const lane = pathBetween(dNode, p.nodeId);
          if (lane && lane.length - 1 <= DASH_RANGE_HOPS && laneIsStraight(lane)) lanes.set(p.id, lane);
          return lanes.has(p.id);
        });
        if (targets.length) {
          const target = targets[Math.floor(nextRand() * targets.length)];
          const lane = lanes.get(target.id);
          S.boss.dashArmed = false;
          S.boss.noisePings = 0;
          beginAttack({
            kind: 'demon-dash',
            creatureId: 'demon',
            targetId: target.id,
            damage: DEMON_DASH_DAMAGE,
            fromNodeId: dNode,
            toNodeId: lane[lane.length - 1],
            lane,
            telegraphMs: DASH_TELEGRAPH_MS,
          });
        }
      }
    }
  }

  // Static Mind: personal taunt in R3, Sanity only, never Health.
  function tauntLogic() {
    if (phase() !== 'R3' || isBossDone() || S.vt < S.nextTauntAt) return;
    S.nextTauntAt = S.vt + TAUNT_EVERY_MS;
    if (isSuppressed()) return; // a suppressed Demon cannot taunt: that tick is skipped, never banked for later
    const living = upPlayers();
    if (!living.length) return;
    const target = living[Math.floor(nextRand() * living.length)];
    target.sanity = Math.max(0, target.sanity - TAUNT_SANITY_DAMAGE);
    S.boss.tauntCount += 1;
    log('static-mind-taunt', { playerId: target.id, sanity: target.sanity, amount: TAUNT_SANITY_DAMAGE });
  }

  // ------------------------------------------------------------ phases / progression
  function reportClear(round) {
    S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep[`R${round}`], { complete: true }, S.real);
    S.breatherElapsed = 0;
    S.demonHitWindow = [];
    S.strikeAt = {};
    S.boss.noisePings = 0; // the breather resets the Demon's absorbed pings: an armed dash never carries into the next round
    S.boss.dashArmed = false;
    expireOffers();
    cancelChannels();
    S.cur.dropTarget();
    if (BREATHER_FULL_HEAL) {
      for (const p of playersSorted()) {
        p.hp = PLAYER_HP;
        p.sanity = PLAYER_SANITY;
        p.shieldUntil = 0;
        if (p.downed) {
          p.downed = false;
          p.downedBy = null;
        }
      }
      syncBrainPlayers();
    }
    for (const p of playersSorted()) if (p.connected) p.coins += ROUND_CLEAR_COINS;
    log('round-cleared', { round });
  }

  function endBreather(reason) {
    if (S.players.size === 0) return;
    S.camp = CAMP.advanceBreather(S.camp, { actorId: S.camp.hostActorId, now: S.real });
    S.breatherElapsed = 0;
    log('breather-ended', { reason: reason || 'timer', nextPhase: S.camp.phase });
    if (S.camp.phase === 'R2') {
      wakeDemon();
      spawnR2HoundWaves();
      S.bargain.offerDue = 2;
    } else if (S.camp.phase === 'R3') {
      S.nextTauntAt = S.vt + TAUNT_EVERY_MS;
      // A majority carried in from R1/R2 gets R3_GRACE_MS to break the contract; judged BEFORE this round's own whisper.
      S.bargain.graceUntil = majorityRule() ? S.vt + R3_GRACE_MS : null;
      if (S.bargain.graceUntil !== null) plog('bargain-grace-started', { untilVt: S.bargain.graceUntil, ms: R3_GRACE_MS });
      S.bargain.offerDue = 3;
      log('demon-finale-ready', {
        loopholeNode: LOOPHOLE_NODE,
        circleNode: CIRCLE_NODE,
        banishNode: BANISH_NODE,
        loopholeDurationMs: LOOPHOLE_DURATION_MS,
        banishDurationMs: BANISH_DURATION_MS,
        maxMarkTags: REAPER_MAX_TAGS,
      });
    }
    tryOffer();
    if (S.camp.phase === 'R3') checkLose();
  }

  function waveLogic() {
    if (!S.houndWaves || S.houndWaves.currentWaveIndex >= S.houndWaves.waves.length) return;
    const wave = S.houndWaves.waves[S.houndWaves.currentWaveIndex];
    if (!wave || wave.status !== 'ACTIVE') return;
    if (wave.enemies.every((e) => e.status === 'DEAD')) {
      wave.status = 'COMPLETED';
      log('wave-cleared', { waveId: wave.id, waveIndex: S.houndWaves.currentWaveIndex + 1 });
      S.houndWaves.currentWaveIndex += 1;
      if (S.houndWaves.currentWaveIndex < S.houndWaves.waves.length) {
        const nextWave = S.houndWaves.waves[S.houndWaves.currentWaveIndex];
        nextWave.status = 'ACTIVE';
        S.nextEnemyAttackAt = S.vt + CFG.HOUND_LUNGE_EVERY_MS;
        log('wave-started', { waveId: nextWave.id, waveIndex: S.houndWaves.currentWaveIndex + 1, totalWaves: R2_WAVES, count: nextWave.enemies.length });
      }
    }
  }

  function checkProgress() {
    const ph = phase();
    if (ph === 'R1') {
      if (S.imps.length > 0 && S.imps.every((e) => e.status === 'DEAD')) reportClear(1);
    } else if (ph === 'R2') {
      waveLogic();
      if (S.houndWaves && S.houndWaves.waves.every((w) => w.status === 'COMPLETED')) reportClear(2);
    } else if (ph === 'R3') {
      if (S.boss.banished) {
        S.boss.outcome = BANISHED_OUTCOME;
        if (S.boss.completedAt === null) S.boss.completedAt = S.vt;
        S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep.R3, { complete: true }, S.real);
        S.camp = CAMP.finishDebrief(S.camp, S.real);
        expireOffers(); // terminal: nothing may stay answerable
        cancelChannels('complete');
        S.cur.stop();
        log('complete', { outcome: BANISHED_OUTCOME, markTags: S.reaper.tags });
      }
    }
  }

  // ------------------------------------------------------------ tracking loss & anti-cheat delay
  function activateDueTrackingImmunities() {
    for (const p of playersSorted()) {
      if (p.trackingState !== 'tracking' && !p.trackingImmune && p.trackingLostAtVt !== null &&
          S.vt - p.trackingLostAtVt >= S.trackingImmunityDelayMs) {
        p.trackingImmune = true;
        S.cur.ignorePlayer(p.id);
        for (const a of S.attacks.slice()) {
          if (a.targetId === p.id) dropAttack(a, 'target-tracking-immune');
        }
        log('tracking-immunity-active', { playerId: p.id, state: p.trackingState, delayMs: S.trackingImmunityDelayMs });
      }
    }
  }

  function applyTrackingState(p, state) {
    if (!VALID_TRACKING_STATES.has(state)) return fail('INVALID_TRACKING_STATE', `invalid tracking state ${String(state)}`);
    if (state === 'tracking') {
      const wasLost = p.trackingState !== 'tracking';
      p.trackingState = 'tracking';
      p.trackingLostAtVt = null;
      p.trackingImmune = false;
      S.cur.unignorePlayer(p.id);
      if (wasLost) log('tracking-recovered', { playerId: p.id });
      return ok({ state: 'tracking', trackingImmune: false });
    }
    const wasTracking = p.trackingState === 'tracking';
    p.trackingState = state;
    if (wasTracking) {
      p.trackingLostAtVt = S.vt;
      cancelPlayerChannels(p.id, 'tracking-lost');
      log('tracking-lost', { playerId: p.id, state, immunityDelayMs: S.trackingImmunityDelayMs });
      if (S.trackingImmunityDelayMs === 0) {
        p.trackingImmune = true;
        S.cur.ignorePlayer(p.id);
        for (const a of S.attacks.slice()) {
          if (a.targetId === p.id) dropAttack(a, 'target-tracking-immune');
        }
        log('tracking-immunity-active', { playerId: p.id, state, delayMs: 0 });
      }
    }
    return ok({ state: p.trackingState, trackingImmune: p.trackingImmune });
  }

  function setTrackingState(pid, state, real) {
    if (Number.isFinite(real)) advanceTo(real);
    const p = player(pid);
    if (!p) return fail('UNKNOWN_PLAYER', `unknown player ${pid}`);
    return applyTrackingState(p, state);
  }

  // ------------------------------------------------------------ clock
  function processBrainEvents(events) {
    if (!Array.isArray(events)) return;
    for (const ev of events) {
      if (ev.type === 'attack') demonHit(ev.targetId, ev.damage || DEMON_MELEE_DAMAGE, 'demon-melee');
    }
  }

  function advancePlayStep(dt) {
    S.vt += dt;
    for (const p of S.players.values()) {
      if (!p.connected && !p.downed) p.goneMs = (p.goneMs || 0) + dt;
    }
    ritualTick(dt); // progress for the interval just elapsed, judged on the state that held across it
    updateBossWindows();
    if (!PLAY.includes(phase())) return;
    expireHolds();
    activateDueTrackingImmunities();
    syncBrainPlayers();
    tryOffer();
    if (demonActivePhase()) processBrainEvents(S.cur.advanceTo(S.vt));
    S.demonHitWindow = S.demonHitWindow.filter((h) => S.vt - h.at <= SUPPRESS_WINDOW_MS);
    validateChannels();
    completeRevives();
    resolveDueAttacks();
    if (!PLAY.includes(phase())) return;
    patrolEnemies();
    startAttacks();
    tauntLogic();
    checkProgress();
    checkLose();
  }

  // The brain's own next wake-up (mirrors brain.js wakeAt). The engine steps to it so Demon movement, telegraphs and melee
  // resolve at the same virtual instants no matter how the caller slices real time.
  function brainWakeAt() {
    const s = S.cur.toJSON();
    switch (s.state) {
      case 'Patrol': return s.nextStepAt;
      case 'Investigate':
      case 'Search': {
        const lk = s.lastKnown ? s.lastKnown.at + s.lastKnown.ttlMs : Infinity;
        return Math.min(s.nextStepAt, lk, s.state === 'Search' ? s.searchUntil : s.investigateUntil);
      }
      case 'Lose': return s.loseUntil;
      case 'Chase': return Math.min(s.nextStepAt, s.chase.lastInputAt + brainLib.CHASE_LOSE_MS);
      case 'Attack': return s.attack.hitAt;
      case 'Stunned': return s.stunUntil;
      case 'Down': return s.downUntil;
      default: return Infinity;
    }
  }

  // THE deadline scan. One pass over every timer the play step reads:
  //   due  = an edge-triggered timer is already at/before NOW and the next play step will consume it;
  //   next = the earliest FUTURE instant anything time-driven happens (capped at `limit`).
  // advanceTo drains everything due at the current VT first, then jumps to `next`, so the result never depends on slicing.
  // Level-triggered conditions (reconnect-grace expiry, R3 grace) are future-only boundaries: the step at that instant judges them.
  function timers(limit) {
    const vt = S.vt;
    const ph = phase();
    let due = false;
    let next = limit;
    const future = (t) => { if (Number.isFinite(t) && t > vt && t < next) next = t; };
    const edge = (t) => { if (Number.isFinite(t)) { if (t <= vt) due = true; else future(t); } };

    for (const p of S.players.values()) {
      if (p.trackingState !== 'tracking' && !p.trackingImmune && p.trackingLostAtVt !== null) {
        const at = p.trackingLostAtVt + S.trackingImmunityDelayMs;
        future(at - 1); // damage strictly before the anti-cheat delay resolves BEFORE immunity at `at`
        edge(at);
      }
      if (!p.connected && !p.downed) future(vt + (DISCONNECT_GRACE_MS - (p.goneMs || 0))); // reconnect grace expiry
    }
    if (S.boss.suppressedUntil !== null) edge(S.boss.suppressedUntil);
    for (const h of S.holds.values()) edge(h.leaseExpiresAt);
    for (const a of S.attacks) edge(a.hitAt); // lunge / dash telegraphs, stunned or not
    for (const r of S.revives) edge(r.completeAt);
    if (S.ritual && !isBossDone() && ritualRunning() && S.ritual.progressMs < BANISH_DURATION_MS) {
      future(vt + (BANISH_DURATION_MS - S.ritual.progressMs));
    }
    if (ph === 'R1' || ph === 'R2') {
      edge(S.nextEnemyAttackAt);
      const busy = new Set(S.attacks.map((a) => a.creatureId));
      for (const e of activeEnemies()) {
        if (e.status !== 'ALIVE') continue;
        future(e.stumbledUntil || 0);
        if (!busy.has(e.id)) {
          if ((e.stumbledUntil || 0) <= vt) edge(e.nextPatrolAt || 0); // a stumbled enemy's patrol waits for the stumble end
          else future(e.nextPatrolAt || 0);
        }
      }
    }
    if (ph === 'R2' || ph === 'R3') {
      edge(brainWakeAt()); // stun end, down end, chase/attack/patrol steps
      if (S.boss.dashArmed) edge(S.nextDashCheckAt); // even while the Demon is stunned: the retry cadence is the same
    }
    if (ph === 'R3') {
      if (!isBossDone()) edge(S.nextTauntAt); // even while suppressed: a due taunt is skipped, never banked
      if (S.bargain.graceUntil !== null) future(S.bargain.graceUntil);
    }
    return { due, next };
  }

  const MAX_DRAIN = 16; // zero-length steps allowed at one instant (a runaway guard, not an expected path)

  function advanceTo(realIn) {
    // Whole milliseconds only: a fractional clock input can never leave a sub-ms residue that the step loop cannot consume.
    const real = Number.isFinite(realIn) ? Math.floor(realIn) : realIn;
    if (!Number.isFinite(real) || real < S.lastReal) return false;
    const baseReal = S.lastReal;
    let totalDt = real - baseReal;
    S.lastReal = real;
    S.real = real;
    if (S.stopped || S.hostPaused || !S.camp || totalDt === 0) return true;
    // A phone asleep for days must not stall the host: at most MAX_CATCHUP_MS of real time is simulated per call; the excess
    // is dropped and logged (same rule as troll-haunt). Chunked advances below the cap equal one big advance exactly.
    if (totalDt > MAX_CATCHUP_MS) {
      log('clock-jump-clamped', { requestedMs: totalDt, simulatedMs: MAX_CATCHUP_MS });
      totalDt = MAX_CATCHUP_MS;
    }

    // Time that is left after a phase change (round cleared mid-advance, breather over) keeps flowing into the next phase,
    // so the result never depends on how the caller sliced real time.
    let remaining = totalDt;
    let drained = 0;
    while (remaining > 0 && !S.stopped && !S.hostPaused && S.camp) {
      const ph = S.camp.phase;
      if (ph === 'BREATHER_1' || ph === 'BREATHER_2') {
        const use = Math.min(remaining, BREATHER_MS - S.breatherElapsed);
        S.breatherElapsed += use;
        remaining -= use;
        S.real = baseReal + (totalDt - remaining); // campaign timestamps follow the step, not the end of the caller's slice
        if (S.breatherElapsed >= BREATHER_MS) endBreather('timer');
        if (S.camp.phase === ph) break; // could not leave the breather (no seats): exit, never spin
        continue;
      }
      if (!PLAY.includes(ph)) break;
      const t = timers(S.vt + remaining);
      if (t.due && drained < MAX_DRAIN) {
        // Something is already due at this instant (a command made it so, or the previous step did): consume it first.
        drained += 1;
        S.real = baseReal + (totalDt - remaining);
        advancePlayStep(0);
        continue;
      }
      drained = 0;
      const stepDt = t.next - S.vt;
      if (!(stepDt > 0)) break; // a non-positive step can never make progress: exit, never spin
      S.real = baseReal + (totalDt - remaining) + stepDt;
      advancePlayStep(stepDt);
      remaining -= stepDt;
    }
    S.real = real;
    return true;
  }

  // ------------------------------------------------------------ ALL-STOP
  function doAllStop(byId) {
    if (S.stopped) return ok({ alreadyStopped: true, stopGeneration: S.stopGeneration });
    S.stopped = true;
    S.stopGeneration += 1;
    S.stoppedAt = S.vt;
    S.stoppedBy = byId;
    S.savedBrain = S.cur.toJSON();
    S.cur.stop();
    // STOPPED hides an open whisper (HELD: not answerable, not visible) but never re-rolls it: resume re-shows the SAME offer
    // (same recipient, same text). A round still owed its whisper stays owed (offerDue is untouched; tryOffer waits for play).
    for (const o of S.bargain.offers) {
      if (o.status === 'OFFERED') {
        o.status = 'HELD';
        plog('bargain-held', { offerId: o.id, recipientId: o.recipientId, round: o.round });
      }
    }
    if (S.camp && !TERMINAL.includes(S.camp.phase)) {
      const campActor = S.camp.partyAtStart.includes(byId)
        ? byId
        : (S.host && S.camp.partyAtStart.includes(S.host) ? S.host : S.camp.partyAtStart[0]);
      S.preStopCamp = S.camp;
      S.camp = CAMP.allStop(S.camp, campActor, S.real);
    }
    cancelChannels('all-stop');
    log('all-stop', { by: byId, stopGeneration: S.stopGeneration });
    return ok({ stopGeneration: S.stopGeneration });
  }

  function forceAllStop(by, real) {
    if (Number.isFinite(real)) advanceTo(real);
    return doAllStop(String(by || S.host || 'server'));
  }

  // ------------------------------------------------------------ commands
  function envelope(pid, cmd) {
    if (!cmd || typeof cmd !== 'object') return fail('INVALID_COMMAND', 'command object required');
    if (typeof cmd.commandId !== 'string' || !cmd.commandId.trim()) return fail('INVALID_COMMAND', 'commandId required');
    if (!Number.isInteger(cmd.stopGeneration)) return fail('INVALID_COMMAND', 'stopGeneration required');
    const p = player(pid);
    if (!p) return fail('UNKNOWN_PLAYER', `unknown player ${pid}`);
    if (!p.connected) return fail('NOT_CONNECTED', 'player is not connected');
    if (cmd.stopGeneration !== S.stopGeneration) return fail('STALE_GENERATION', 'command belongs to an older stop generation');
    if (S.hostPaused && !HOST_PAUSED_ALLOWED_CMDS.has(cmd.type)) return fail('HOST_PAUSED', 'match is paused until the host reconnects');
    if (S.stopped && cmd.type !== 'resume' && cmd.type !== 'trackingState' && cmd.type !== 'allStop') {
      return fail('STOPPED', 'the session is latched STOPPED');
    }
    if (p.trackingState !== 'tracking' && !TRACKING_ALLOWED_CMDS.has(cmd.type)) {
      return fail('TRACKING_LOST', 'AR tracking lost; outgoing actions paused');
    }
    return null;
  }

  function findCarriedItem(pid, typeIds, explicitItemId) {
    const allowed = new Set(Array.isArray(typeIds) ? typeIds : [typeIds]);
    if (explicitItemId !== undefined) {
      if (typeof explicitItemId !== 'string' || !explicitItemId.trim()) return null;
      const it = S.items.get(explicitItemId.trim());
      if (!it || !allowed.has(it.typeId) || it.state !== 'CARRIED' || it.carriedBy !== pid) return null;
      return it;
    }
    return itemsSorted().find((it) => allowed.has(it.typeId) && it.state === 'CARRIED' && it.carriedBy === pid) || null;
  }

  function runSidestep(pid) {
    const a = S.attacks.filter((x) => x.targetId === pid).sort((x, y) => x.hitAt - y.hitAt)[0];
    if (!a) return fail('NO_CHARGE', 'no telegraphed lunge or Noise Dash is aimed at you');
    if (a.gen !== S.stopGeneration) {
      dropAttack(a, 'stop-generation');
      return fail('STALE_GENERATION', 'that attack belongs to an older stop generation');
    }
    const timing = S.vt - a.startedAt < CFG.SIDESTEP_EARLY_MS ? 'TOO_EARLY' : 'LAST_MOMENT';
    if (!resolveAttack(a, timing)) return fail('NO_CHARGE', 'that attack is gone');
    return ok({
      timing,
      attackId: a.id,
      kind: a.kind,
      outcome: timing === 'LAST_MOMENT' ? 'stumble' : 'turned',
      dodgedNoiseDash: a.kind === 'demon-dash',
    });
  }

  function newHold(pid, kind, nodeId, durationMs, itemId, typeId) {
    const channelId = `hold-${++S.holdN}`;
    const completeAt = S.vt + durationMs;
    const ch = {
      id: channelId,
      kind,
      playerId: pid,
      itemId: itemId || null,
      typeId: typeId || null,
      nodeId,
      startedAt: S.vt,
      completeAt,
      // Heartbeat continuity: the lease runs from NOW and only holdAck / re-affirm renews it, for every hold kind.
      leaseExpiresAt: S.vt + HOLD_LEASE_MS,
      holdAcknowledgedAt: S.vt,
      stopGeneration: S.stopGeneration,
    };
    S.holds.set(pid, ch);
    return ch;
  }

  const holdResult = (ch, extra) => Object.assign({
    channelId: ch.id,
    kind: ch.kind,
    nodeId: ch.nodeId,
    completeAt: ch.completeAt,
    leaseExpiresAt: ch.leaseExpiresAt,
  }, extra || {});

  function startLoopholeHold(pid, explicitItemId) {
    const p = player(pid);
    if (!PLAY.includes(phase())) return fail('WRONG_PHASE', 'the loophole is held during a round');
    if (isBossDone()) return fail('ALREADY_COMPLETED', 'the Demon is already banished');
    if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
    if (holdByKind('demon-loophole')) return fail('LOOPHOLE_IN_PROGRESS', 'another player is already holding the loophole');
    if (p.nodeId !== LOOPHOLE_NODE) return fail('WRONG_NODE', `move to ${LOOPHOLE_NODE} to hold the loophole`);
    let mirror = null;
    if (mirrorRequired()) {
      mirror = findCarriedItem(pid, MIRROR_TYPES, explicitItemId);
      if (!mirror) return fail('MIRROR_REQUIRED', 'the loophole is only found with a mirror item (Bagua/Yata/Obsidian)');
    }
    const ch = newHold(pid, 'demon-loophole', LOOPHOLE_NODE, LOOPHOLE_DURATION_MS, mirror && mirror.id, mirror && mirror.typeId);
    noteNoise(LOOPHOLE_NODE, { realOrFake: 'real', sourcePlayerId: pid });
    log('demon-loophole-hold-started', { channelId: ch.id, playerId: pid, nodeId: LOOPHOLE_NODE, itemId: ch.itemId, completeAt: ch.completeAt });
    return ok(holdResult(ch, { itemId: ch.itemId }));
  }

  function completeLoopholeHold(pid, ch, commandId) {
    if (mirrorRequired() && !mirrorOk(pid, ch.itemId)) {
      cancelHold(pid, 'interrupted');
      return fail('HOLD_INTERRUPTED', 'loophole hold was interrupted');
    }
    S.holds.delete(pid);
    const broken = breakContract(pid);
    noteNoise(LOOPHOLE_NODE, { realOrFake: 'real', loud: true, radius: null, sourcePlayerId: pid });
    // Neither the public event nor the acting player's result says whether anything was signed (Director log only).
    plog('loophole-held', { playerId: pid, broke: broken });
    log('demon-loophole-held', { channelId: ch.id, playerId: pid, nodeId: LOOPHOLE_NODE, commandId });
    return ok({ completed: true, nodeId: LOOPHOLE_NODE });
  }

  // Only holdAck extends a lease, and a fresh lease exists only for a hold a begin command just CREATED. A begin on a hold
  // that is still live is refused, except that a paused / needs-reform ritual lets it refresh ritual membership (the phone
  // re-sends begin exactly then); that path never touches the hold's lease.
  function reform(ch) {
    if (!S.ritual || !(S.ritual.needsReform || S.ritual.paused)) return fail('ALREADY_CHANNELLING', 'already holding; only a heartbeat keeps a hold alive');
    refreshRitual();
    return ok(holdResult(ch, { reaffirmed: true }));
  }

  function startCircleHold(pid) {
    const p = player(pid);
    if (phase() !== 'R3') return fail('WRONG_PHASE', 'the circle is held in R3');
    if (isBossDone()) return fail('ALREADY_COMPLETED', 'the Demon is already banished');
    const held = S.holds.get(pid);
    if (held && held.kind === 'demon-circle') return reform(held); // re-form after a break
    if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
    if (p.nodeId !== CIRCLE_NODE) return fail('WRONG_NODE', `move to ${CIRCLE_NODE} to hold the circle`);
    const ch = newHold(pid, 'demon-circle', CIRCLE_NODE, CIRCLE_DURATION_MS);
    log('demon-circle-hold-started', { channelId: ch.id, playerId: pid, nodeId: CIRCLE_NODE, completeAt: ch.completeAt });
    refreshRitual();
    return ok(holdResult(ch));
  }

  function startBanishHold(pid) {
    const p = player(pid);
    if (phase() !== 'R3') return fail('WRONG_PHASE', 'the banish is performed in R3');
    if (isBossDone()) return fail('ALREADY_COMPLETED', 'the Demon is already banished');
    const held = S.holds.get(pid);
    if (held && held.kind === 'demon-banish') return reform(held); // re-form after a break
    if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
    if (holdByKind('demon-banish')) return fail('BANISH_IN_PROGRESS', 'another player is already the Caller');
    if (p.nodeId !== BANISH_NODE) return fail('WRONG_NODE', `move to ${BANISH_NODE} to banish the Demon`);
    if (!S.boss.trueNameSpoken) return fail('TRUE_NAME_REQUIRED', `speak the Demon's true name at ${TRUE_NAME_NODE} first`);
    // Progress belongs to the Caller who earned it (it survives only a session-level freeze): a different Caller starts at 0.
    if (S.ritual && S.ritual.callerId !== pid) S.ritual = null;
    const progress = S.ritual ? S.ritual.progressMs : 0;
    if (!S.ritual) S.ritual = { callerId: pid, progressMs: 0, circleFormed: false, paused: true, needsReform: false, breaks: 0 };
    S.ritual.callerId = pid;
    const ch = newHold(pid, 'demon-banish', BANISH_NODE, Math.max(0, BANISH_DURATION_MS - progress));
    noteNoise(BANISH_NODE, { realOrFake: 'real', sourcePlayerId: pid });
    log('demon-banish-hold-started', { channelId: ch.id, playerId: pid, nodeId: BANISH_NODE, completeAt: ch.completeAt, progressMs: progress });
    refreshRitual();
    return ok(holdResult(ch, { progressMs: progress }));
  }

  // Every block reason reaches the acting player as the SAME neutral code; the real reason goes to the Director log only.
  function banishBlocked(pid, reason) {
    plog('banish-blocked', { playerId: pid, reason });
    return fail('RITUAL_BLOCKED', 'the ritual has not taken hold');
  }

  function completeBanishHold(pid, ch, commandId) {
    if (!S.boss.trueNameSpoken) {
      cancelHold(pid, 'true-name-missing');
      return banishBlocked(pid, 'TRUE_NAME_REQUIRED');
    }
    if (!S.ritual || S.ritual.progressMs < BANISH_DURATION_MS) {
      return banishBlocked(pid, S.ritual && S.ritual.paused ? 'RITUAL_PAUSED' : 'HOLD_TOO_SHORT');
    }
    if (!ritualRunning()) {
      S.ritual.paused = true;
      return banishBlocked(pid, 'RITUAL_PAUSED');
    }
    // DESIGN DRAFT: the ritual cannot complete while any bargain remains signed (outstanding contracts, signer present or not).
    if (signedIds().length > 0) return banishBlocked(pid, 'CONTRACT_BINDING');
    S.holds.delete(pid);
    for (const q of Array.from(S.holds.keys())) {
      if (S.holds.get(q).kind === 'demon-circle') cancelHold(q, 'ritual-complete');
    }
    S.boss.banished = true;
    S.boss.banishedBy = pid;
    S.boss.banishedAt = S.vt;
    S.boss.suppressedUntil = null;
    S.boss.outcome = BANISHED_OUTCOME;
    S.boss.completedAt = S.vt;
    S.ritual = null;
    noteNoise(BANISH_NODE, { realOrFake: 'real', loud: true, radius: null, noPing: true, sourcePlayerId: pid });
    log('demon-banished', { channelId: ch.id, playerId: pid, commandId, nodeId: BANISH_NODE, outcome: BANISHED_OUTCOME });
    return ok({ completed: true, banished: true, outcome: BANISHED_OUTCOME, nodeId: BANISH_NODE });
  }

  function requireHold(pid, kind, cmd, tooShort) {
    const ch = S.holds.get(pid);
    if (!ch || ch.kind !== kind) return { err: fail('NO_ACTIVE_HOLD', `no active ${kind} hold`) };
    if (cmd.channelId !== undefined && cmd.channelId !== ch.id) return { err: fail('STALE_CHANNEL', 'confirmation belongs to another hold') };
    if (tooShort && S.vt < ch.completeAt) return { err: fail('HOLD_TOO_SHORT', tooShort) };
    return { ch };
  }

  function strikeEnemyOrDemon(pid, p, tid, dmg, source) {
    const ph = phase();
    if (tid === 'demon') {
      if (ph !== 'R2' && ph !== 'R3') return fail('WRONG_PHASE', 'the Demon can only be struck in R2/R3');
      if (hops(p.nodeId, S.cur.getNodeId()) > CFG.STRIKE_RANGE_HOPS) return fail('OUT_OF_RANGE', 'too far from the Demon');
      const { stunned, suppressedNow } = applyDemonDamage(pid, dmg, source);
      log('demon-struck', { playerId: pid, targetId: 'demon', damage: dmg, stunned, suppressed: isSuppressed() });
      return ok({
        targetId: 'demon',
        damage: dmg,
        hp: S.boss.hp,
        maxHp: S.boss.maxHp,
        stunned,
        suppressed: isSuppressed(),
        suppressedNow,
        suppressionWindowDamage: currentWindowDamage(),
        demonState: S.cur.getCreatureState(),
      });
    }
    if (ph !== 'R1' && ph !== 'R2') return fail('WRONG_PHASE', 'no imps or hellhounds to strike right now');
    const target = activeEnemies().find((e) => e.id === tid);
    if (!target) return fail('NOT_IN_WAVE', 'that target is not active in the current wave');
    if (target.status === 'DEAD') return fail('TARGET_DEAD', 'that target is already dead');
    if (hops(p.nodeId, target.nodeId) > CFG.STRIKE_RANGE_HOPS) return fail('OUT_OF_RANGE', 'too far from the target');
    target.health = Math.max(0, target.health - dmg);
    if (target.health === 0) target.status = 'DEAD';
    log('enemy-struck', { playerId: pid, targetId: target.id, kind: target.kind, damage: dmg, remainingHealth: target.health, dead: target.status === 'DEAD' });
    if (target.status === 'DEAD') {
      for (const a of S.attacks.filter((x) => x.creatureId === target.id)) dropAttack(a, 'enemy-dead');
    }
    return ok({ targetId: target.id, damage: dmg, remainingHealth: target.health, dead: target.status === 'DEAD' });
  }

  function useShopItem(pid, p, cmd) {
    if (!PLAY.includes(phase())) return fail('WRONG_PHASE', 'items can only be used during an active round');
    if (typeof cmd.itemId !== 'string' || !cmd.itemId) return fail('INVALID_COMMAND', 'itemId required');
    const ownedIdx = p.items.findIndex((it) => it.uses > 0 && (it.instanceId === cmd.itemId || it.id === cmd.itemId));
    if (ownedIdx === -1) return fail('ITEM_NOT_OWNED', `you do not have item ${cmd.itemId}`);
    const owned = p.items[ownedIdx];
    let effect = {};
    if (owned.id === 'brick') {
      const implicit = !cmd.targetId && (phase() === 'R2' || phase() === 'R3') && hops(p.nodeId, S.cur.getNodeId()) <= HIT_RANGE_HOPS;
      const tid = implicit ? 'demon' : cmd.targetId;
      if (!tid) return fail('INVALID_TARGET', 'targetId required');
      const r = strikeEnemyOrDemon(pid, p, tid, 20, 'brick');
      if (!r.ok) return r;
      effect = { targetId: r.targetId, damage: 20 };
    } else if (owned.id === 'medkit') {
      if (p.hp >= PLAYER_HP) return fail('FULL_HP', 'already at full HP');
      const before = p.hp;
      p.hp = Math.min(PLAYER_HP, p.hp + 30);
      effect = { targetId: pid, healed: p.hp - before, hp: p.hp };
    } else if (owned.id === 'snack' || owned.id === 'shield') {
      const target = player(cmd.targetId || pid);
      if (!target) return fail('UNKNOWN_PLAYER', `unknown player ${cmd.targetId}`);
      if (!target.connected) return fail('NOT_CONNECTED', 'target player is not connected');
      if (target.downed) return fail('PLAYER_DOWNED', 'target player is down');
      if (target.id !== pid && p.nodeId !== target.nodeId) return fail('WRONG_NODE', 'target player must be at your node');
      if (owned.id === 'snack') {
        if (target.hp >= PLAYER_HP) return fail('FULL_HP', 'target is already at full HP');
        const before = target.hp;
        target.hp = Math.min(PLAYER_HP, target.hp + 20);
        effect = { targetId: target.id, healed: target.hp - before, hp: target.hp };
      } else {
        if (target.spotterArmed) return fail('ALREADY_ARMED', 'target already has Spotter Handshake armed');
        target.spotterArmed = true;
        effect = { targetId: target.id, spotterArmed: true };
      }
    } else {
      return fail('INVALID_ITEM', `unsupported item ${owned.id}`);
    }
    owned.uses -= 1;
    const remainingUses = owned.uses;
    if (owned.uses <= 0) p.items.splice(ownedIdx, 1);
    log('item-used', Object.assign({ playerId: pid, itemId: owned.id, instanceId: owned.instanceId, remainingUses }, effect));
    return ok(Object.assign({ itemId: owned.id, instanceId: owned.instanceId, remainingUses }, effect));
  }

  function runCommand(pid, cmd) {
    const p = player(pid);
    const ph = phase();
    const isHost = pid === S.host;
    const needUp = () => (p.downed ? fail('PLAYER_DOWNED', 'you are down') : null);

    switch (cmd.type) {
      case 'allStop': return doAllStop(pid);
      case 'resume': {
        if (!isHost) return fail('NOT_HOST', 'only the host can resume');
        if (!S.stopped) return fail('NOT_STOPPED', 'not stopped');
        S.stopped = false;
        S.stoppedAt = null;
        S.stoppedBy = null;
        if (S.preStopCamp) {
          S.camp = S.preStopCamp;
          S.preStopCamp = null;
        }
        S.cur = brainLib.restoreBrain(S.savedBrain, { graph: S.graph, positions: S.positions });
        S.cur.dropTarget();
        S.savedBrain = null;
        for (const pl of S.players.values()) {
          if (pl.trackingImmune) S.cur.ignorePlayer(pl.id);
          else S.cur.unignorePlayer(pl.id);
        }
        syncBrainPlayers();
        log('resume', { by: pid, stopGeneration: S.stopGeneration });
        // Roster changes made while frozen (seat expiry) are judged NOW, before anything is re-shown: the verdict is the
        // same whether time was advanced in one call or many.
        reconcileGrace();
        checkLose();
        if (isPlay(S)) {
          for (const o of S.bargain.offers) {
            if (o.status !== 'HELD') continue;
            o.status = 'OFFERED';
            plog('bargain-restored', { offerId: o.id, recipientId: o.recipientId, round: o.round });
          }
          tryOffer();
        }
        return ok({ stopGeneration: S.stopGeneration });
      }
      case 'trackingState': return applyTrackingState(p, cmd.state);
      case 'begin': {
        if (!isHost) return fail('NOT_HOST', 'only the host can begin');
        if (ph !== 'LOBBY') return fail('WRONG_PHASE', `cannot begin from ${ph}`);
        const bossHpMax = soloHard() ? BOSS_HP_SOLO : BOSS_HP_PARTY;
        S.boss.maxHp = bossHpMax;
        S.boss.hp = bossHpMax;
        S.camp = CAMP.createCampaign(DEFINITION_ID, 'PROGRESSIVE', {
          runId: `demon-${S.opts.roomId}-${S.opts.seed}`,
          hostActorId: S.host,
          layoutId: S.opts.roomId,
          partyAtStart: playersSorted().map((x) => x.id),
          seed: S.opts.seed,
          now: S.real,
        });
        for (const pl of playersSorted()) {
          if (pl.professionId === 'investor') pl.coins += 10;
          if (pl.professionId === 'tattoo-artist') pl.tattooPool = 10;
        }
        log('begin', { scenarioId: SCENARIO_ID, players: S.players.size, bossHpMax });
        return ok({ phase: phase(), bossHpMax, soloHard: soloHard(), soloNotice: soloHard() ? 'solo: hard' : null });
      }
      case 'start': {
        if (!isHost) return fail('NOT_HOST', 'only the host can start the haunt');
        if (ph !== 'PREP') return fail('WRONG_PHASE', `cannot start from ${ph}`);
        if (S.found.length < PREP_FOUND_MIN) return fail('PREP_NOT_READY', `find at least ${PREP_FOUND_MIN} items first`);
        S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep.PREP, { ready: true }, S.real);
        spawnR1Imps();
        syncBrainPlayers();
        S.bargain.offerDue = 1;
        tryOffer();
        log('start', {});
        return ok({ phase: phase() });
      }
      case 'skipBreather': {
        if (!isHost) return fail('NOT_HOST', 'only the host can skip the breather');
        if (ph !== 'BREATHER_1' && ph !== 'BREATHER_2') return fail('WRONG_PHASE', `no breather active in ${ph}`);
        endBreather('host-skip');
        return ok({ phase: phase() });
      }
      case 'selectProfession': {
        if (ph !== 'LOBBY') return fail('WRONG_PHASE', `cannot select profession from ${ph}`);
        if (typeof cmd.professionId !== 'string' || !PROFESSION_BY_ID.has(cmd.professionId)) {
          return fail('INVALID_PROFESSION', `unknown profession ${String(cmd.professionId)}`);
        }
        p.professionId = cmd.professionId;
        log('profession-selected', { playerId: pid, professionId: cmd.professionId });
        return ok({ professionId: cmd.professionId });
      }
      case 'shopBuy': {
        if (ph !== 'BREATHER_1' && ph !== 'BREATHER_2') return fail('WRONG_PHASE', 'shop is only open during breathers');
        const d = needUp(); if (d) return d;
        const item = typeof cmd.itemId === 'string' ? SHOP_BY_ID.get(cmd.itemId) : null;
        if (!item) return fail('INVALID_ITEM', `unknown shop item ${String(cmd.itemId)}`);
        const capacity = p.professionId === 'karen' ? 3 : 2;
        if (p.items.length >= capacity) return fail('BAG_FULL', `bag capacity (${capacity}) reached`);
        if (p.coins < item.cost) return fail('INSUFFICIENT_COINS', `need ${item.cost} coins, have ${p.coins}`);
        p.coins -= item.cost;
        const owned = { instanceId: `item-${++S.itemN}`, id: item.id, sourceId: item.sourceId, name: item.name, uses: item.uses };
        p.items.push(owned);
        log('shop-buy', { playerId: pid, itemId: item.id, cost: item.cost, coins: p.coins });
        return ok({ item: clone(owned), coins: p.coins });
      }
      case 'useItem': {
        const d = needUp(); if (d) return d;
        return useShopItem(pid, p, cmd);
      }
      case 'move': {
        const d = needUp(); if (d) return d;
        if (ph === 'LOBBY') return fail('NOT_STARTED', 'the host has not begun the haunt');
        if (TERMINAL.includes(ph)) return fail('HAUNT_OVER', `the haunt is ${ph}`);
        if (!MOVING.includes(ph)) return fail('WRONG_PHASE', `cannot move during ${ph}`);
        if (typeof cmd.toNodeId !== 'string' || !cmd.toNodeId.trim()) return fail('INVALID_COMMAND', 'toNodeId required');
        const target = S.graph.get(cmd.toNodeId.trim());
        if (!target) return fail('UNKNOWN_NODE', `node ${cmd.toNodeId} does not exist`);
        if (target.forbidden) return fail('FORBIDDEN_NODE', `${target.id} is ${target.tags.join('/')}`);
        const from = S.graph.get(p.nodeId);
        if (!from.connections.includes(target.id)) return fail('NOT_ADJACENT', `${target.id} is not connected to ${p.nodeId}`);
        cancelHold(pid, 'bearer-moved');
        abandonRetainedRitual(pid, 'bearer-moved');
        p.nodeId = target.id;
        syncBrainPlayers();
        noteNoise(target.id, { realOrFake: 'real', sourcePlayerId: pid });
        log('player-moved', { playerId: pid, nodeId: target.id });
        return ok({ nodeId: target.id, hp: p.hp });
      }
      case 'pickupItem': {
        const d = needUp(); if (d) return d;
        if (ph === 'LOBBY') return fail('NOT_STARTED', 'the host has not begun the haunt');
        if (TERMINAL.includes(ph)) return fail('HAUNT_OVER', `the haunt is ${ph}`);
        if (!MOVING.includes(ph)) return fail('WRONG_PHASE', `cannot pick up items during ${ph}`);
        if (typeof cmd.itemId !== 'string' || !cmd.itemId.trim()) return fail('INVALID_COMMAND', 'itemId required');
        const item = S.items.get(cmd.itemId.trim());
        if (!item) return fail('UNKNOWN_ITEM', `unknown item ${cmd.itemId}`);
        if (item.state !== 'STAGED') return fail('ITEM_NOT_STAGED', `item ${item.id} is ${item.state}`);
        if (item.nodeId !== p.nodeId) return fail('WRONG_NODE', `${item.id} is at ${item.nodeId}, you are at ${p.nodeId}`);
        item.state = 'CARRIED';
        item.carriedBy = pid;
        item.nodeId = null;
        if (!S.found.includes(item.id)) {
          S.found.push(item.id);
          p.coins += 10 + (p.professionId === 'entrepreneur' ? 10 : 0); // first discovery, mirrors haunt.js
        }
        log('item-picked-up', { playerId: pid, itemId: item.id, typeId: item.typeId, foundCount: S.found.length });
        return ok({ itemId: item.id, typeId: item.typeId });
      }
      case 'dropItem': {
        const d = needUp(); if (d) return d;
        if (ph === 'LOBBY' || TERMINAL.includes(ph)) return fail('WRONG_PHASE', `cannot drop items in ${ph}`);
        if (typeof cmd.itemId !== 'string' || !cmd.itemId.trim()) return fail('INVALID_COMMAND', 'itemId required');
        const item = S.items.get(cmd.itemId.trim());
        if (!item || item.state !== 'CARRIED' || item.carriedBy !== pid) return fail('ITEM_NOT_CARRIED', 'you are not carrying that item');
        const activeHold = S.holds.get(pid);
        if (activeHold && activeHold.itemId === item.id) cancelHold(pid, 'item-dropped');
        item.state = 'STAGED';
        item.carriedBy = null;
        item.nodeId = p.nodeId;
        log('item-dropped', { playerId: pid, itemId: item.id, nodeId: p.nodeId });
        return ok({ itemId: item.id, nodeId: p.nodeId });
      }
      case 'signBargain':
      case 'refuseBargain': {
        // Same generic error for "no whisper for you" whether or not anyone else got one.
        const d = needUp(); if (d) return d;
        // The answer must name the offer it answers (offerId = the id in your own you.bargain.offer). A delayed answer to an
        // older whisper can therefore never sign a newer one. Stale / no open offer: one neutral code, nothing logged publicly.
        if (typeof cmd.offerId !== 'string' || !cmd.offerId.trim() || cmd.offerId.length > OFFER_ID_MAX) return fail('INVALID_COMMAND', 'offerId required');
        const offer = PLAY.includes(ph) ? openOffer(pid) : null;
        if (!offer || offer.id !== cmd.offerId) return fail('OFFER_STALE', 'that bargain is no longer on the table');
        offer.answeredAt = S.vt;
        if (cmd.type === 'signBargain') {
          offer.status = 'SIGNED';
          if (!offer.repeat && !isSigned(pid)) S.bargain.contracts.push({ playerId: pid, offerId: offer.id, round: offer.round, signedAt: S.vt });
          plog('bargain-signed', { offerId: offer.id, playerId: pid, round: offer.round, binding: !offer.repeat });
          checkLose();
          return ok({ signed: isSigned(pid), round: offer.round });
        }
        offer.status = 'REFUSED';
        plog('bargain-refused', { offerId: offer.id, playerId: pid, round: offer.round });
        return ok({ signed: isSigned(pid), refused: true, round: offer.round }); // refusing never unsigns: report the truth
      }
      case 'speakTrueName': {
        const d = needUp(); if (d) return d;
        if (ph !== 'R3') return fail('WRONG_PHASE', 'the true name can only be spoken in R3');
        if (isBossDone()) return fail('ALREADY_COMPLETED', 'the Demon is already banished');
        if (p.nodeId !== TRUE_NAME_NODE) return fail('WRONG_NODE', `move to ${TRUE_NAME_NODE} to speak the true name`);
        if (S.boss.trueNameSpoken) return ok({ trueNameSpoken: true, alreadySpoken: true, nodeId: TRUE_NAME_NODE });
        S.boss.trueNameSpoken = true;
        S.boss.trueNameSpokenBy = pid;
        S.boss.trueNameSpokenAt = S.vt;
        noteNoise(TRUE_NAME_NODE, { realOrFake: 'real', loud: true, radius: null, noPing: true, sourcePlayerId: pid });
        log('demon-true-name-spoken', { playerId: pid, nodeId: TRUE_NAME_NODE });
        return ok({ trueNameSpoken: true, alreadySpoken: false, nodeId: TRUE_NAME_NODE });
      }
      case 'beginLoophole': {
        const d = needUp(); if (d) return d;
        return startLoopholeHold(pid, cmd.itemId);
      }
      case 'finishLoophole': {
        const d = needUp(); if (d) return d;
        const r = requireHold(pid, 'demon-loophole', cmd, '10 seconds of continuous loophole hold required');
        return r.err || completeLoopholeHold(pid, r.ch, cmd.commandId);
      }
      case 'beginCircle': {
        const d = needUp(); if (d) return d;
        return startCircleHold(pid);
      }
      case 'beginBanish': {
        const d = needUp(); if (d) return d;
        return startBanishHold(pid);
      }
      case 'finishBanish': {
        const d = needUp(); if (d) return d;
        if (ph !== 'R3') return fail('WRONG_PHASE', 'the banish is performed in R3');
        const r = requireHold(pid, 'demon-banish', cmd, null);
        return r.err || completeBanishHold(pid, r.ch, cmd.commandId);
      }
      case 'holdAck': {
        const d = needUp(); if (d) return d;
        const ch = S.holds.get(pid);
        if (!ch) return fail('NO_ACTIVE_HOLD', 'no active hold to acknowledge');
        if (cmd.channelId !== undefined && cmd.channelId !== ch.id) return fail('STALE_CHANNEL', 'heartbeat belongs to another hold');
        if (ch.stopGeneration !== S.stopGeneration) {
          cancelHold(pid, 'stop-generation');
          return fail('STALE_GENERATION', 'hold belongs to an older stop generation');
        }
        ch.holdAcknowledgedAt = S.vt;
        ch.leaseExpiresAt = Math.max(ch.leaseExpiresAt, S.vt + HOLD_LEASE_MS);
        return ok({ acked: true, channelId: ch.id, kind: ch.kind, leaseExpiresAt: ch.leaseExpiresAt });
      }
      case 'cancel': {
        const ch = S.holds.get(pid);
        if (!ch) return ok({ cancelled: false, alreadyStopped: S.stopped });
        if (cmd.channelId !== undefined && cmd.channelId !== ch.id) return fail('STALE_CHANNEL', 'cancel belongs to another hold');
        cancelHold(pid, 'cancel');
        return ok({ cancelled: true, channelId: ch.id, kind: ch.kind });
      }
      case 'sidestep': {
        const d = needUp(); if (d) return d;
        return runSidestep(pid);
      }
      case 'raiseShield': {
        // Pose: RIGHT PALM UP. Blocks the next physical hit within SHIELD_WINDOW_MS; cooldown starts at the raise.
        const d = needUp(); if (d) return d;
        if (!PLAY.includes(ph)) return fail('WRONG_PHASE', 'the shield is raised during a round');
        if (S.vt < p.shieldReadyAt) return fail('SHIELD_COOLDOWN', 'your palm shield is cooling down');
        p.shieldUntil = S.vt + SHIELD_WINDOW_MS;
        p.shieldReadyAt = S.vt + SHIELD_COOLDOWN_MS;
        log('shield-raised', { playerId: pid, durationMs: SHIELD_WINDOW_MS });
        return ok({ shieldUntil: p.shieldUntil, readyAt: p.shieldReadyAt, windowMs: SHIELD_WINDOW_MS, cooldownMs: SHIELD_COOLDOWN_MS });
      }
      case 'strike': {
        const d = needUp(); if (d) return d;
        if (typeof cmd.targetId !== 'string' || !cmd.targetId.trim()) return fail('INVALID_COMMAND', 'targetId required');
        if (S.vt - (S.strikeAt[pid] === undefined ? -Infinity : S.strikeAt[pid]) < CFG.STRIKE_COOLDOWN_MS) {
          return fail('COOLDOWN', 'strike is cooling down');
        }
        const res = strikeEnemyOrDemon(pid, p, cmd.targetId.trim(), CFG.STRIKE_DAMAGE, 'strike');
        if (res.ok) S.strikeAt[pid] = S.vt;
        return res;
      }
      case 'hitDemon': {
        const d = needUp(); if (d) return d;
        const amount = cmd.amount === undefined ? CFG.STRIKE_DAMAGE : cmd.amount;
        if (!Number.isInteger(amount) || amount < 1 || amount > 200) return fail('INVALID_COMMAND', 'amount 1..200 required');
        if (ph !== 'R2' && ph !== 'R3') return fail('WRONG_PHASE', 'the Demon can only be struck in R2/R3');
        if (hops(p.nodeId, S.cur.getNodeId()) > HIT_RANGE_HOPS) return fail('OUT_OF_RANGE', 'too far from the Demon');
        const { stunned, suppressedNow } = applyDemonDamage(pid, amount, 'hit-demon');
        log('demon-hit', { playerId: pid, amount, stunned, suppressed: isSuppressed() });
        return ok({
          amount,
          hp: S.boss.hp,
          maxHp: S.boss.maxHp,
          stunned,
          suppressed: isSuppressed(),
          suppressedNow,
          suppressionWindowDamage: currentWindowDamage(),
          demonState: S.cur.getCreatureState(),
        });
      }
      case 'revive': {
        const d = needUp(); if (d) return d;
        const target = player(cmd.targetId);
        if (!PLAY.includes(ph)) return fail('WRONG_PHASE', 'no revives outside a round');
        if (!target || !target.downed) return fail('NOT_DOWNED', 'target is not down');
        if (p.nodeId !== target.nodeId) return fail('WRONG_NODE', 'reach the downed player first');
        if (!target.connected) return fail('NOT_CONNECTED', 'target player is not connected');
        if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
        if (S.revives.some((r) => r.targetId === target.id)) return fail('ALREADY_REVIVING', 'already being revived');
        const reviveMs = p.professionId === 'locksmith' ? Math.round(REVIVE_MS * 0.9) : REVIVE_MS;
        S.revives.push({ reviverId: pid, targetId: target.id, startedAt: S.vt, completeAt: S.vt + reviveMs });
        log('revive-started', { reviverId: pid, targetId: target.id, completeAt: S.vt + reviveMs });
        return ok({ completeAt: S.vt + reviveMs });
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

  function dispatch(pid, cmd, real) {
    if (Number.isFinite(real)) advanceTo(real);
    const bad = envelope(pid, cmd);
    if (bad) return bad;
    const key = JSON.stringify([pid, cmd.commandId]); // tuple key: ('p2:x','A') can never collide with ('p2','x:A')
    if (S.seen.has(key)) return Object.assign({}, clone(S.seen.get(key)), { replayed: true });
    const result = runCommand(pid, cmd);
    S.seen.set(key, clone(result));
    if (S.seen.size > MAX_SEEN) S.seen.delete(S.seen.keys().next().value);
    if (!S.hostPaused) validateChannels();
    if (!S.stopped && !S.hostPaused) checkProgress();
    return result;
  }

  // ------------------------------------------------------------ roster / connection / seat expiry
  function addPlayer(input) {
    if (S.camp) return fail('HAUNT_STARTED', 'the haunt has begun');
    if (S.players.size >= MAX_PLAYERS) return fail('FULL', 'party is full');
    const id = String((input && input.id) || '').trim();
    if (!id) return fail('INVALID_PLAYER', 'player id required');
    if (S.players.has(id)) return fail('DUPLICATE_PLAYER', `player ${id} already joined`);
    const name = typeof (input && input.name) === 'string' && input.name.trim() ? input.name.trim() : id;
    S.players.set(id, {
      id,
      name,
      nodeId: 'hall',
      hp: PLAYER_HP,
      sanity: PLAYER_SANITY,
      downed: false,
      downedBy: null,
      connected: true,
      goneMs: 0,
      trackingState: 'tracking',
      trackingLostAtVt: null,
      trackingImmune: false,
      coins: 0,
      professionId: null,
      items: [],
      spotterArmed: false,
      tattooPool: 0,
      shieldUntil: 0,
      shieldReadyAt: 0,
    });
    if (!S.host) S.host = id;
    const lobbyMax = soloHard() ? BOSS_HP_SOLO : BOSS_HP_PARTY;
    S.boss.maxHp = lobbyMax;
    S.boss.hp = lobbyMax;
    syncBrainPlayers();
    return ok({ playerId: id, nodeId: 'hall', soloHard: soloHard() });
  }

  function setConnected(pid, connected, real) {
    if (Number.isFinite(real)) advanceTo(real);
    const p = player(pid);
    if (!p) return fail('UNKNOWN_PLAYER', `unknown player ${pid}`);
    p.connected = !!connected;
    reconcileGrace();
    // A host drop FREEZES play: a telegraphed attack aimed at the host survives the pause and resolves on resume, exactly as in
    // an uninterrupted run. Any other disconnect still cancels attacks aimed at the leaving player.
    const hostDrop = !p.connected && pid === S.host && S.pauseOnHostDisconnect && Boolean(S.camp) &&
      !TERMINAL.includes(S.camp.phase) && !S.stopped && !S.hostPaused;
    if (!p.connected) {
      abandonRetainedRitual(pid, 'disconnected');
      // A revive whose target drops is void immediately, host pause or not (a frozen clock must not keep a ghost revive alive).
      for (const r of S.revives.filter((x) => x.targetId === pid)) log('revive-cancelled', { reviverId: r.reviverId, targetId: pid, reason: 'target-disconnected' });
      S.revives = S.revives.filter((r) => r.targetId !== pid);
      // Same for a telegraphed attack aimed at them: dropped AT the disconnect, not at whichever step next notices.
      if (!hostDrop) for (const a of S.attacks.slice()) if (a.targetId === pid) dropAttack(a, 'target-down');
    }
    if (p.connected) {
      p.goneMs = 0;
      p.trackingState = 'tracking';
      p.trackingLostAtVt = null;
      p.trackingImmune = false;
      S.cur.unignorePlayer(pid);
      if (pid === S.host && S.hostPaused) {
        S.hostPaused = false;
        log('host-resumed', { playerId: pid });
      }
    } else if (pid === S.host && S.pauseOnHostDisconnect && S.camp && !TERMINAL.includes(S.camp.phase) && !S.stopped && !S.hostPaused) {
      S.hostPaused = true; // host-drop pause freezes play clock, timers, hold leases and breathers
      log('host-paused', { playerId: pid });
    } else {
      cancelPlayerChannels(pid, 'disconnected');
      if (!S.hostPaused) validateChannels();
    }
    syncBrainPlayers();
    reconcileRitual();
    log(p.connected ? 'reconnected' : 'disconnected', { playerId: pid });
    // Both directions re-evaluate: a returning seat changes the living-seat count (majority) just like a leaving one.
    if (p.connected) tryOffer();
    if (!S.hostPaused && !S.stopped && S.players.size > 0) checkLose();
    return ok({ playerId: pid, connected: p.connected });
  }

  // Remove ONE disconnected seat (no host promotion, no judgement): the shared per-seat part of expiry.
  function removeSeat(pid) {
    const p = player(pid);
    if (!p || p.connected) return false;
    // Carried items return to the floor so the party cannot soft-lock.
    for (const item of S.items.values()) {
      if (item.state === 'CARRIED' && item.carriedBy === pid) {
        item.state = 'STAGED';
        item.carriedBy = null;
        item.nodeId = p.nodeId;
      }
    }
    cancelHold(pid, 'seat-expired');
    abandonRetainedRitual(pid, 'seat-expired');
    S.revives = S.revives.filter((r) => r.reviverId !== pid && r.targetId !== pid);
    for (const a of S.attacks.slice()) {
      if (a.targetId === pid) dropAttack(a, 'seat-expired');
    }
    for (const o of S.bargain.offers) {
      if (o.recipientId === pid && (o.status === 'OFFERED' || o.status === 'HELD')) {
        o.status = 'EXPIRED';
        o.answeredAt = S.vt;
        plog('bargain-expired', { offerId: o.id, recipientId: pid, round: o.round, reason: 'seat-expired' });
      }
    }
    if (S.reaper.markedId === pid) S.reaper.markedId = null;
    S.players.delete(pid);
    return true;
  }

  // Expire every due seat TOGETHER: remove them all, promote the host once, judge once against the FINAL roster. The result
  // never depends on the order the ids are given (a host and a signer dropping at the same instant is one roster change).
  function expireSeats(playerIds, real) {
    if (Number.isFinite(real)) advanceTo(real);
    const ids = Array.from(new Set(Array.isArray(playerIds) ? playerIds.map(String) : []));
    const hostBefore = S.host;
    const removed = ids.filter((pid) => removeSeat(pid));
    if (!removed.length) return { ok: false, expired: false };
    syncBrainPlayers();
    reconcileGrace();
    reconcileRitual();

    let promotedHost = null;
    let previousHost = null;
    let hostResumed = false;
    if (hostBefore !== null && removed.includes(hostBefore) && S.host === hostBefore) {
      const pid = hostBefore;
      previousHost = pid;
      const nextConnected = playersSorted().find((x) => x.connected) || null;
      const nextAny = nextConnected || playersSorted()[0] || null;
      S.host = nextAny ? nextAny.id : null;
      if (S.host) {
        if (S.camp && S.camp.partyAtStart.includes(S.host)) S.camp.hostActorId = S.host;
        if (S.preStopCamp && S.preStopCamp.partyAtStart.includes(S.host)) S.preStopCamp.hostActorId = S.host;
        promotedHost = S.host;
        if (nextConnected) {
          if (S.hostPaused) {
            S.hostPaused = false;
            hostResumed = true;
          }
        } else if (S.pauseOnHostDisconnect && S.camp && !TERMINAL.includes(S.camp.phase) && !S.stopped) {
          const wasPaused = S.hostPaused;
          S.hostPaused = true;
          if (!wasPaused) cancelChannels('host-disconnected');
        }
        log('host-promoted', { previousHost: pid, newHost: S.host, reason: 'host-seat-expired' });
      } else {
        if (S.hostPaused) {
          S.hostPaused = false;
          hostResumed = true;
        }
        cancelChannels('host-expired');
        log('host-expired', { previousHost: pid });
      }
    }
    if (!S.hostPaused) validateChannels();
    reconcileRitual(); // a promoted host may have just lifted the pause
    if (!S.stopped && S.players.size > 0) checkLose();
    const out = { ok: true, expired: true, promotedHost, hostResumed };
    if (previousHost !== null && promotedHost !== null) out.previousHost = previousHost;
    return out;
  }

  const expireSeat = (pid, real) => expireSeats([pid], real);

  // ------------------------------------------------------------ snapshot (strict per-viewer privacy)
  function ritualView() {
    if (!S.ritual) return null;
    return {
      callerId: holdByKind('demon-banish') ? holdByKind('demon-banish').playerId : S.ritual.callerId,
      progressMs: S.ritual.progressMs,
      durationMs: BANISH_DURATION_MS,
      paused: S.ritual.paused,
      needsReform: S.ritual.needsReform,
      circleFormed: S.ritual.circleFormed,
      breaks: S.ritual.breaks,
    };
  }

  function directorBargainView() {
    const living = livingSeats().length;
    return {
      offers: clone(S.bargain.offers),
      signedIds: signedIds(),
      contracts: clone(S.bargain.contracts),
      graceRemainingMs: S.bargain.graceUntil === null ? 0 : Math.max(0, S.bargain.graceUntil - S.vt),
      majorityNeeded: Math.floor(living / 2) + 1,
      mirrorRequired: mirrorRequired(),
      history: clone(S.bargain.history),
    };
  }

  // viewer pid: that player's own `you` (incl. their private bargain). opts.director adds the Director-only view.
  function getSnapshot(pid, opts) {
    const ph = phase();
    const me = player(pid);
    const myHold = me ? S.holds.get(me.id) || null : null;
    const bState = S.cur.getState();
    const offer = me ? openOffer(me.id) : null;

    // STRICT PRIVACY: nothing below this line in players[] / haunt.* / creature may carry bargain data.
    const players = playersSorted().map((p) => ({
      id: p.id,
      name: p.name,
      nodeId: p.nodeId,
      hp: p.hp,
      sanity: p.sanity,
      downed: p.downed,
      connected: p.connected,
      trackingState: p.trackingState,
      trackingImmune: p.trackingImmune,
      inventory: inventoryOf(p.id),
      coins: p.coins,
      professionId: p.professionId,
      items: clone(p.items),
      spotterArmed: p.spotterArmed,
      shieldUp: p.shieldUntil > S.vt,
    }));

    const items = itemsSorted().map((it) => ({
      id: it.id,
      typeId: it.typeId,
      label: it.label,
      state: it.state,
      nodeId: it.nodeId,
      carriedBy: it.carriedBy,
      uses: it.uses,
      reusable: it.reusable,
      spent: it.spent,
      readyAt: it.readyAt,
    }));

    const nodes = Array.from(S.graph.values()).map((n) => ({
      id: n.id,
      label: n.label,
      tags: n.tags.slice(),
      forbidden: n.forbidden,
      connections: n.connections.slice(),
    }));

    const suppressed = isSuppressed();
    const demon = {
      species: 'demon-lord',
      nodeId: bState.nodeId,
      state: bState.state,
      frozen: S.stopped || S.hostPaused || !isPlay(S) || suppressed || !demonActivePhase(),
      lastKnown: bState.lastKnown ? { nodeId: bState.lastKnown.nodeId, realOrFake: bState.lastKnown.realOrFake } : null,
    };

    const demonStatus = {
      hp: S.boss.hp,
      maxHp: S.boss.maxHp,
      hpVestigial: true,
      suppressed,
      suppressedRemainingMs: suppressed ? Math.max(0, S.boss.suppressedUntil - S.vt) : 0,
      suppressionWindowDamage: currentWindowDamage(),
      suppressionThreshold: SUPPRESS_DAMAGE,
      noisePings: S.boss.noisePings,
      noisePingsToDash: NOISE_PINGS_TO_DASH,
      dashArmed: S.boss.dashArmed,
      trueNameSpoken: S.boss.trueNameSpoken,
      ritual: ritualView(),
      reaper: { markedId: S.reaper.markedId, tags: S.reaper.tags, maxTags: REAPER_MAX_TAGS },
      loopholeNodeId: LOOPHOLE_NODE,
      circleNodeId: CIRCLE_NODE,
      banishNodeId: BANISH_NODE,
      loopholeMirrorRequired: mirrorRequired(),
      blockedHits: S.boss.blockedHits,
      soloHard: soloHard(),
      outcome: S.boss.outcome,
    };

    const enemies = activeEnemies().map((e) => ({
      id: e.id,
      kind: e.kind,
      nodeId: e.nodeId,
      health: e.health,
      alive: e.status === 'ALIVE',
      stumbledUntil: e.stumbledUntil || 0,
    }));

    const waveView = (activeLogicalPhase() === 'R2' && S.houndWaves)
      ? {
          index: Math.min(S.houndWaves.currentWaveIndex + 1, S.houndWaves.waves.length),
          total: S.houndWaves.waves.length,
          remainingAlive: enemies.filter((e) => e.alive).length,
        }
      : null;

    const strikeTargets = [];
    if (me && !me.downed && PLAY.includes(ph)) {
      for (const e of enemies) {
        if (e.alive && hops(me.nodeId, e.nodeId) <= CFG.STRIKE_RANGE_HOPS) strikeTargets.push(e.id);
      }
      if ((ph === 'R2' || ph === 'R3') && !suppressed && hops(me.nodeId, bState.nodeId) <= HIT_RANGE_HOPS) {
        strikeTargets.push('demon');
      }
    }

    const snap = {
      type: 'snapshot',
      scenarioId: SCENARIO_ID,
      at: S.vt,
      stopGeneration: S.stopGeneration,
      round: {
        id: 'DEMON',
        scenarioId: SCENARIO_ID,
        state: ph,
        complete: TERMINAL.includes(ph) && ph !== 'STOPPED',
      },
      stop: { stopped: S.stopped, generation: S.stopGeneration, stoppedAt: S.stoppedAt, stoppedBy: S.stoppedBy },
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
        inventory: inventoryOf(me.id),
        coins: me.coins,
        professionId: me.professionId,
        items: clone(me.items),
        spotterArmed: me.spotterArmed,
        shield: {
          up: me.shieldUntil > S.vt,
          remainingMs: Math.max(0, me.shieldUntil - S.vt),
          readyInMs: Math.max(0, me.shieldReadyAt - S.vt),
        },
        // PRIVATE (Two Books): identical shape for every player; only the whispered player sees an offer.
        bargain: {
          offer: offer ? { offerId: offer.id, round: offer.round, textId: offer.textId, text: offer.text } : null,
          signed: isSigned(me.id),
        },
        hold: myHold ? {
          id: myHold.id,
          kind: myHold.kind,
          itemId: myHold.itemId,
          nodeId: myHold.nodeId,
          startedAt: myHold.startedAt,
          completeAt: myHold.completeAt,
          leaseExpiresAt: myHold.leaseExpiresAt,
          remainingMs: Math.max(0, myHold.completeAt - S.vt),
        } : null,
      } : null,
      players,
      items,
      nodes,
      demon,
      creature: clone(demon),
      haunt: {
        scenarioId: SCENARIO_ID,
        phase: ph,
        host: S.host,
        hostPaused: S.hostPaused,
        pauseReason: S.hostPaused ? 'host-disconnected' : null,
        minPlayers: MIN_PLAYERS,
        soloHard: soloHard(),
        soloNotice: soloHard() ? 'solo: hard' : null,
        prep: { found: S.found.length, need: PREP_FOUND_MIN, foundIds: S.found.slice() },
        demon: demonStatus,
        boss: clone(demonStatus),
        wave: waveView,
        breather: ph.startsWith('BREATHER') ? { remainingMs: Math.max(0, BREATHER_MS - S.breatherElapsed) } : null,
        shop: { open: ph === 'BREATHER_1' || ph === 'BREATHER_2', catalog: clone(SHOP_CATALOG) },
        professions: clone(HAUNT_PROFESSIONS),
        holds: Array.from(S.holds.values()).map((h) => ({
          id: h.id,
          kind: h.kind,
          playerId: h.playerId,
          itemId: h.itemId,
          nodeId: h.nodeId,
          startedAt: h.startedAt,
          completeAt: h.completeAt,
          leaseExpiresAt: h.leaseExpiresAt,
          remainingMs: Math.max(0, h.completeAt - S.vt),
        })),
        attacks: S.attacks.map((a) => ({
          id: a.id,
          kind: a.kind,
          creatureId: a.creatureId || null,
          targetId: a.targetId,
          hitInMs: Math.max(0, a.hitAt - S.vt),
        })),
        enemies,
        strikeTargets,
        revives: S.revives.map((r) => ({
          reviverId: r.reviverId,
          targetId: r.targetId,
          remainingMs: Math.max(0, r.completeAt - S.vt),
        })),
      },
    };
    if (opts && opts.director === true) {
      // Director/host view only: sees the whisper recipient/text and signatures (never leaked to players).
      snap.director = { bargain: directorBargainView(), privateLog: clone(S.privateLog) };
    }
    return snap;
  }

  // ------------------------------------------------------------ checkpoint / restore
  // Checkpoints are SERVER-PRIVATE full state (they carry matchNonce, offers, contracts and the private log, exactly like
  // fairy's carries its secret). The host persists them but never serves them to a client; only getSnapshot / getRecentLog
  // are public, and those are covered by the privacy tests.
  function checkpoint() {
    return clone({
      v: 1,
      scenarioId: SCENARIO_ID,
      opts: S.opts,
      real: S.real,
      lastReal: S.lastReal,
      vt: S.vt,
      host: S.host,
      players: playersSorted(),
      items: itemsSorted(),
      found: S.found,
      camp: S.camp,
      preStopCamp: S.preStopCamp,
      imps: S.imps,
      houndWaves: S.houndWaves,
      boss: S.boss,
      bargain: S.bargain,
      privateLog: S.privateLog,
      reaper: S.reaper,
      ritual: S.ritual,
      holds: Array.from(S.holds.values()),
      holdN: S.holdN,
      revives: S.revives,
      breatherElapsed: S.breatherElapsed,
      demonHitWindow: S.demonHitWindow,
      attacks: S.attacks,
      atkN: S.atkN,
      nextEnemyAttackAt: S.nextEnemyAttackAt,
      nextDashCheckAt: S.nextDashCheckAt,
      nextTauntAt: S.nextTauntAt,
      strikeAt: S.strikeAt,
      itemN: S.itemN,
      stopped: S.stopped,
      stopGeneration: S.stopGeneration,
      stoppedAt: S.stoppedAt,
      stoppedBy: S.stoppedBy,
      hostPaused: S.hostPaused,
      pauseOnHostDisconnect: S.pauseOnHostDisconnect,
      trackingImmunityDelayMs: S.trackingImmunityDelayMs,
      seen: Array.from(S.seen.entries()),
      log: S.log,
      brain: S.cur.toJSON(),
      savedBrain: S.savedBrain,
    });
  }

  function restore(cp) {
    const c = clone(typeof cp === 'string' ? JSON.parse(cp) : cp);
    const fresh = build(c.opts);
    S = fresh;
    S.real = c.real;
    S.lastReal = c.lastReal;
    S.vt = c.vt;
    S.host = c.host;
    S.players = new Map(c.players.map((p) => [p.id, Object.assign({
      coins: 0,
      professionId: null,
      items: [],
      spotterArmed: false,
      tattooPool: 0,
      shieldUntil: 0,
      shieldReadyAt: 0,
    }, p, {
      trackingState: p.trackingState || 'tracking',
      trackingLostAtVt: p.trackingLostAtVt ?? null,
      trackingImmune: Boolean(p.trackingImmune),
    })]));
    S.items = new Map(c.items.map((it) => [it.id, Object.assign({ reusable: false }, it)]));
    S.found = c.found || [];
    S.camp = c.camp ? CAMP.restoreCampaign(c.camp) : null;
    S.preStopCamp = c.preStopCamp ? CAMP.restoreCampaign(c.preStopCamp) : null;
    S.imps = c.imps || [];
    S.houndWaves = c.houndWaves || null;
    S.boss = Object.assign({}, S.boss, c.boss || {});
    S.bargain = Object.assign({ offers: [], offerN: 0, offerDue: null, history: [], contracts: [], graceUntil: null, rearmRound: null }, c.bargain || {});
    S.privateLog = c.privateLog || [];
    S.reaper = Object.assign({ markedId: null, tags: 0, marks: 0 }, c.reaper || {});
    S.ritual = c.ritual || null;
    S.holds = new Map((c.holds || []).map((h) => [h.playerId, h]));
    S.holdN = c.holdN || 0;
    S.revives = c.revives || [];
    S.breatherElapsed = c.breatherElapsed || 0;
    S.demonHitWindow = c.demonHitWindow || [];
    S.attacks = c.attacks || [];
    S.atkN = c.atkN || 0;
    S.nextEnemyAttackAt = c.nextEnemyAttackAt || 0;
    S.nextDashCheckAt = c.nextDashCheckAt || 0;
    S.nextTauntAt = c.nextTauntAt || 0;
    S.strikeAt = c.strikeAt || {};
    S.itemN = c.itemN || 0;
    S.stopped = Boolean(c.stopped);
    S.stopGeneration = c.stopGeneration || 0;
    S.stoppedAt = c.stoppedAt ?? null;
    S.stoppedBy = c.stoppedBy ?? null;
    S.hostPaused = Boolean(c.hostPaused);
    S.pauseOnHostDisconnect = c.pauseOnHostDisconnect !== false;
    if (Number.isFinite(c.trackingImmunityDelayMs) && c.trackingImmunityDelayMs >= 0) {
      S.trackingImmunityDelayMs = Math.floor(c.trackingImmunityDelayMs);
    }
    S.seen = new Map(c.seen || []);
    S.log = c.log || [];
    S.savedBrain = c.savedBrain || null;
    S.cur = brainLib.restoreBrain(c.brain, { graph: S.graph, positions: S.positions });
    return api;
  }

  S = build(options);
  const api = {
    addPlayer,
    setConnected,
    setTrackingState,
    dispatch,
    forceAllStop,
    expireSeat,
    expireSeats,
    advanceTo,
    getSnapshot,
    getDirectorSnapshot: () => getSnapshot(null, { director: true }),
    getPrivateLog: () => clone(S.privateLog),
    checkpoint,
    restore: (cp) => restore(cp),
    reset: (opts) => { S = build(Object.assign({}, S.opts, opts || {})); return api; },
    getPhase: phase,
    getLog: () => clone(S.log),
    getRecentLog: (n = 12) => {
      const count = Math.max(0, Math.floor(Number(n) || 0));
      return count === 0 ? [] : clone(S.log.slice(-count));
    },
    getNow: () => S.vt,
    getHost: () => S.host,
    getStopGeneration: () => S.stopGeneration,
    getBrain: () => S.cur,
    getCampaign: () => clone(S.camp),
    getGraph: () => S.graph,
    isHostPaused: () => S.hostPaused,
    setPositions: (pos) => {
      if (pos && typeof pos === 'object') {
        Object.assign(S.positions, clone(pos));
        S.opts.positions = clone(S.positions);
      }
    },
    get layout() { return S.layout; },
  };
  if (options.checkpoint) restore(options.checkpoint);
  return api;
}

module.exports = {
  createDemonHaunt,
  createHaunt: createDemonHaunt,
  SCENARIO_ID,
  DEFINITION_ID,
  LOOPHOLE_NODE,
  CIRCLE_NODE,
  BANISH_NODE,
  TRUE_NAME_NODE,
  LOOPHOLE_DURATION_MS,
  BANISH_DURATION_MS,
  CIRCLE_DURATION_MS,
  MIN_PLAYERS,
  BOSS_HP_PARTY,
  BOSS_HP_SOLO,
  SUPPRESS_DAMAGE,
  SUPPRESS_WINDOW_MS,
  SUPPRESSED_DURATION_MS,
  R2_STUN_MS,
  DEMON_DASH_DAMAGE,
  DEMON_MELEE_DAMAGE,
  NOISE_PINGS_TO_DASH,
  DASH_TELEGRAPH_MS,
  DASH_RANGE_HOPS,
  DASH_LANE_MIN_COS,
  SHIELD_COOLDOWN_MS,
  SHIELD_WINDOW_MS,
  TAUNT_EVERY_MS,
  TAUNT_SANITY_DAMAGE,
  REAPER_MAX_TAGS,
  BARGAIN_OFFER_ROUNDS,
  R3_GRACE_MS,
  BARGAIN_TEXTS,
  MIRROR_TYPES,
  BANISHED_OUTCOME,
  BARGAIN_MAJORITY_OUTCOME,
  REAPER_TAKEN_OUTCOME,
  PARTY_WIPED_OUTCOME,
  HOLD_LEASE_MS,
  PREP_FOUND_MIN,
  BREATHER_MS,
  R1_IMP_COUNT,
  R2_WAVES,
  HOUNDS_PER_WAVE,
  PLAYER_HP,
  PLAYER_SANITY,
  REVIVE_MS,
  REVIVE_HP,
  MAX_PLAYERS,
  HIT_RANGE_HOPS,
  DISCONNECT_GRACE_MS,
  TRACKING_IMMUNITY_DELAY_MS,
  MAX_CATCHUP_MS,
  OFFER_ID_MAX,
  BREATHER_FULL_HEAL,
  ROUND_CLEAR_COINS,
  ITEMS,
  ATTACK_CONFIG,
  SHOP_CATALOG,
  HAUNT_PROFESSIONS,
  HAUNT_FINALES,
};
