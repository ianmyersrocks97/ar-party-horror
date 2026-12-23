'use strict';

/*
 * Jotunn Troll full-haunt authoritative loop director (H9-03.troll-toll —
 * "Pay the Toll").
 *
 * Pure, clock-injected (`advanceTo(realMs)`), seeded deterministic RNG (no
 * wall-clock reads, no unseeded randomness). Reuses brain.js (troll movement/
 * patrol/chase/stun/down/attack), campaign-lifecycle.cjs (multi-round phases),
 * fixture.js (graph), contract.cjs (metric room layouts), haunt-finales.json
 * (H9-03.troll-toll parameters) and haunt-finales-troll-riddles.json (the
 * riddle bank this engine loads).
 *
 * The troll is NEVER killed: HP is vestigial. Damage only feeds the threshold
 * stun (50 dmg / 5s -> 12s suppression). Combat is for the small monsters
 * (gnomes) and self-defence. Win = answer the 3-part Knowledge riddle in order,
 * power the 5th Sigil Circuit, then cross the bridge door while a different
 * living player holds the Ward. Wrong riddle answer = STONE (see below).
 *
 * Designed for location-based phone AR with very little touchscreen input:
 * physical sidestep dodges gnome Corner Crouch ambushes and the troll's
 * telegraphed Club Smash.
 *
 * Flow:
 *   LOBBY -> begin (minPlayers 1; soloMode when 1 player) -> PREP (pick up >= 1
 *     bless stone)
 *   -> start -> R1 (3 Gnomes crouched in corners; Corner Crouch ambush)
 *   -> BREATHER_1 (45s, full heal, host-only skipBreather)
 *   -> R2 (2 waves x 2 Gnomes + active troll prowl & telegraphed Club Smash)
 *   -> BREATHER_2 (45s, full heal, host-only skipBreather)
 *   -> R3 (Pay the Toll —
 *        riddle   `answerRiddle {part, choice}` at RIDDLE_NODE, parts 1..3 in order,
 *                 a different able voice per part where possible; a wrong answer
 *                 petrifies that player (STONE: cannot act, immune, not downed) and
 *                 the SAME part must be answered again by another voice; a stone
 *                 player is freed by `blessStone` (h9-bless-stone, 2s hold by a
 *                 teammate at the same node, carrying a bless stone);
 *        circuit  3s hold at `corner-a` powers the 5th Sigil Circuit (circuits 1-4
 *                 count as already powered; full 5-circuit network is OUT OF SCOPE).
 *                 Holding makes noise (~5m radius) that draws gnomes who harass the
 *                 holder; a gnome hit interrupts the hold;
 *        toll     after riddle + circuit, one player holds the bridge door
 *                 `tribute-door` for 2s while a DIFFERENT living player holds the
 *                 Ward at `spine` for that whole time (a dropped Ward PAUSES the
 *                 crossing, progress is kept) -> COMPLETE TROLL_TOLL_PAID.
 *                 SOLO: the Ward requirement is waived (Director witnesses).)
 *   -> COMPLETE | FAILED | STOPPED.
 *
 * Loss: all players downed (PARTY_WIPED) or every able player stone/downed
 * (TROLL_ALL_STONE). There is NO R3 time limit: the sibling engines
 * (cerberus/fairy) have none, so this one matches (DESIGN DRAFT).
 *
 * Every number below is tagged either LOCKED (taken from the source/contract) or
 * DESIGN DRAFT (see DESIGN_DRAFT_NUMBERS / LOCKED_NUMBERS exports).
 *
 * matchNonce: the HOST must pass a CSPRNG matchNonce (see generateMatchNonce())
 * so the riddle set and option order cannot be derived from the seed alone.
 */

const crypto = require('node:crypto');
const { renewLease, restoreRenewals } = require('./lease-renewal.js');
const { buildGraph, MAX_SEEN } = require('./engine.js');
const brainLib = require('./brain.js');
const fixture = require('./fixture.js');
const contract = require('../minotaur-scene/sandbox/contract.cjs');
const CAMP = require('../minotaur-scene/sandbox/content/campaign-lifecycle.cjs');
const HAUNT_FINALES = require('../minotaur-scene/sandbox/content/haunt-finales.json');
const RIDDLE_BANK = require('../minotaur-scene/sandbox/content/haunt-finales-troll-riddles.json');
const { soak, force } = require('./haunt-shop.js');

const TROLL_SCENARIO = HAUNT_FINALES.scenarios.find((s) => s.id === 'H9-03.troll-toll');
const roleNode = (role, fallback) => (
  TROLL_SCENARIO && TROLL_SCENARIO.roles && TROLL_SCENARIO.roles[role] ? TROLL_SCENARIO.roles[role] : fallback
);

const SCENARIO_ID = TROLL_SCENARIO ? TROLL_SCENARIO.id : 'H9-03.troll-toll';
const DEFINITION_ID = 'campaign.tribute-is-due.draft';
const TOLL_PAID_OUTCOME = 'TROLL_TOLL_PAID';
const ALL_STONE_OUTCOME = 'TROLL_ALL_STONE';
const PARTY_WIPED_OUTCOME = 'PARTY_WIPED';

const CIRCUIT_NODE = roleNode('troll-circuit', 'corner-a'); // LOCKED (content JSON)
const WARD_NODE = roleNode('troll-ward', 'spine'); // LOCKED (content JSON)
const BRIDGE_NODE = roleNode('troll-bridge', 'tribute-door'); // LOCKED (content JSON)
const RIDDLE_NODE = 'hall'; // DESIGN DRAFT: source names no riddle node. NOT hall-fork: that is a pass-through junction (hall -> hall-fork -> tribute-door is one pose step on device), so riddle cards would flash by. 'hall' is a room where players stand.

const CIRCUIT_DURATION_MS = TROLL_SCENARIO && Number.isInteger(TROLL_SCENARIO.circuitDurationMs)
  ? TROLL_SCENARIO.circuitDurationMs
  : 3000; // LOCKED (content JSON)
const BRIDGE_DURATION_MS = TROLL_SCENARIO && Number.isInteger(TROLL_SCENARIO.bridgeDurationMs)
  ? TROLL_SCENARIO.bridgeDurationMs
  : 2000; // LOCKED (content JSON)
const MIN_PLAYERS = TROLL_SCENARIO && Number.isInteger(TROLL_SCENARIO.minPlayers) ? TROLL_SCENARIO.minPlayers : 1; // LOCKED
const RIDDLE_PARTS = 3; // LOCKED (3-part riddle)
const CIRCUITS_REQUIRED = 5; // LOCKED (5th Sigil Circuit)
const CIRCUITS_PRE_POWERED = 4; // OUT OF SCOPE: circuits 1-4 count as already powered
const TROLL_MELEE_DAMAGE = 20; // LOCKED (boss hit 20)
const TROLL_CLUB_DAMAGE = 20; // LOCKED (boss hit 20)

const BLESS_DURATION_MS = 2000; // DESIGN DRAFT
const SOLO_STONE_THAW_MS = 10000; // DESIGN DRAFT: Director self-thaw delay for a petrified SOLO player, once per run
const CIRCUIT_NOISE_RADIUS_M = 5; // LOCKED-ish: source says ~5m / 4s
const CIRCUIT_NOISE_TTL_MS = 4000; // source "~5m/4s" (brain owns the ttl; documented only)
const GNOME_DRAW_DELAY_MS = 500; // DESIGN DRAFT: circuit noise -> gnome arrives
const R3_GNOME_CAP = 2; // DESIGN DRAFT: max live harassing gnomes
const PREP_FOUND_MIN = 1; // DESIGN DRAFT
const HOLD_LEASE_MS = 1500; // DESIGN DRAFT (sibling parity)
const BREATHER_MS = 45000; // DESIGN DRAFT (sibling parity)
const R1_GNOME_COUNT = 3; // DESIGN DRAFT (sibling parity)
const R2_WAVES = 2; // DESIGN DRAFT
const GNOMES_PER_WAVE = 2; // DESIGN DRAFT

const BOSS_HP_PARTY = 200; // DESIGN DRAFT (vestigial)
const BOSS_HP_SOLO = 100; // DESIGN DRAFT (vestigial)
const SUPPRESS_DAMAGE = 50; // DESIGN DRAFT (threshold stun, sibling parity)
const SUPPRESS_WINDOW_MS = 5000; // DESIGN DRAFT
const SUPPRESSED_DURATION_MS = 12000; // DESIGN DRAFT
const R2_STUN_MS = 2000; // DESIGN DRAFT

const PLAYER_HP = 100; // DESIGN DRAFT (sibling parity)
const PLAYER_SANITY = 100;
const REVIVE_MS = 3000;
const REVIVE_HP = 50;
const MAX_PLAYERS = 8;
const HIT_RANGE_HOPS = 1;
const DISCONNECT_GRACE_MS = 60000;
const TRACKING_IMMUNITY_DELAY_MS = 2500;
const BREATHER_FULL_HEAL = true;

const PLAY = ['R1', 'R2', 'R3'];
const MOVING = ['PREP', 'R1', 'BREATHER_1', 'R2', 'BREATHER_2', 'R3'];
const TERMINAL = ['COMPLETE', 'FAILED', 'STOPPED'];
const VALID_TRACKING_STATES = new Set(['tracking', 'limited', 'lost']);
const TRACKING_ALLOWED_CMDS = new Set(['allStop', 'cancel', 'cancelRevive', 'trackingState', 'resume']);
const HOST_PAUSED_ALLOWED_CMDS = new Set(['allStop', 'cancel', 'cancelRevive', 'trackingState']);

const ATTACK_CONFIG = {
  STRIKE_DAMAGE: 12, // DESIGN DRAFT: 2 hits kill a 20 HP gnome
  GNOME_BACKSTAB_DAMAGE: 20, // DESIGN DRAFT: strike on a stumbled gnome kills in 1 hit
  GNOME_HEALTH: 20, // DESIGN DRAFT (source: small monsters Health 20 DRAFT, 1-2 hits)
  GNOME_DAMAGE: 10, // DESIGN DRAFT
  TROLL_MELEE_DAMAGE, // LOCKED
  TROLL_CLUB_DAMAGE, // LOCKED
  AMBUSH_TELEGRAPH_MS: 1500, // DESIGN DRAFT
  CLUB_TELEGRAPH_MS: 1500, // DESIGN DRAFT
  SIDESTEP_EARLY_MS: 500, // DESIGN DRAFT
  STUMBLE_MS: 2000, // DESIGN DRAFT
  GNOME_AMBUSH_EVERY_MS: 5000, // DESIGN DRAFT
  TROLL_CLUB_EVERY_MS: 7000, // DESIGN DRAFT
  ENEMY_PATROL_EVERY_MS: 4000, // DESIGN DRAFT
  STRIKE_COOLDOWN_MS: 1000, // DESIGN DRAFT
  STRIKE_RANGE_HOPS: 1, // DESIGN DRAFT
};
const CFG = ATTACK_CONFIG;

// Corner Crouch spawns: gnomes wait crouched in these corner nodes (DESIGN DRAFT).
const CORNER_NODES = ['corner-a', 'corner-b'];

const ITEMS = [
  {
    id: 'bless-stone-01',
    typeId: 'BLESS_STONE', // h9-bless-stone
    label: 'Bless Stone I',
    nodeId: 'corner-b',
    uses: 1,
    reusable: true, // DESIGN DRAFT
    sanityCost: 0,
    cooldownMs: 0,
  },
  {
    id: 'bless-stone-02',
    typeId: 'BLESS_STONE',
    label: 'Bless Stone II',
    nodeId: 'mouth',
    uses: 1,
    reusable: true, // DESIGN DRAFT
    sanityCost: 0,
    cooldownMs: 0,
  },
];

// Every tunable that is NOT taken from the source. Tests assert these stay tagged.
const DESIGN_DRAFT_NUMBERS = {
  RIDDLE_NODE, BLESS_DURATION_MS, GNOME_DRAW_DELAY_MS, R3_GNOME_CAP, PREP_FOUND_MIN, HOLD_LEASE_MS, BREATHER_MS,
  R1_GNOME_COUNT, R2_WAVES, GNOMES_PER_WAVE, BOSS_HP_PARTY, BOSS_HP_SOLO, SUPPRESS_DAMAGE, SUPPRESS_WINDOW_MS,
  SUPPRESSED_DURATION_MS, R2_STUN_MS, PLAYER_HP, REVIVE_MS, REVIVE_HP, MAX_PLAYERS, DISCONNECT_GRACE_MS,
  TRACKING_IMMUNITY_DELAY_MS,
  STRIKE_DAMAGE: CFG.STRIKE_DAMAGE,
  GNOME_BACKSTAB_DAMAGE: CFG.GNOME_BACKSTAB_DAMAGE,
  GNOME_HEALTH: CFG.GNOME_HEALTH,
  GNOME_DAMAGE: CFG.GNOME_DAMAGE,
  AMBUSH_TELEGRAPH_MS: CFG.AMBUSH_TELEGRAPH_MS,
  CLUB_TELEGRAPH_MS: CFG.CLUB_TELEGRAPH_MS,
  SIDESTEP_EARLY_MS: CFG.SIDESTEP_EARLY_MS,
  STUMBLE_MS: CFG.STUMBLE_MS,
  GNOME_AMBUSH_EVERY_MS: CFG.GNOME_AMBUSH_EVERY_MS,
  TROLL_CLUB_EVERY_MS: CFG.TROLL_CLUB_EVERY_MS,
  ENEMY_PATROL_EVERY_MS: CFG.ENEMY_PATROL_EVERY_MS,
  STRIKE_COOLDOWN_MS: CFG.STRIKE_COOLDOWN_MS,
  SOLO_RIDDLE_SEQUENTIAL: true, // open question R3 OQ-05 (user to lock)
  SOLO_WARD_WAIVED: true, // Director witnesses, like Cerberus solo
  SOLO_STONE_SELF_THAW_MS: SOLO_STONE_THAW_MS, // solo: first petrification self-thaws after this much virtual time (Director)
  SOLO_STONE_THAW_USES: 1, // solo: a SECOND petrification is fatal TROLL_ALL_STONE
  R3_TIME_LIMIT_MS: null, // none: siblings (cerberus/fairy) use none
};
const LOCKED_NUMBERS = {
  CIRCUIT_DURATION_MS, BRIDGE_DURATION_MS, MIN_PLAYERS, RIDDLE_PARTS, CIRCUITS_REQUIRED, TROLL_MELEE_DAMAGE,
  TROLL_CLUB_DAMAGE, CIRCUIT_NOISE_RADIUS_M, CIRCUIT_NOISE_TTL_MS,
};

const clone = (x) => JSON.parse(JSON.stringify(x));
const fail = (code, message) => ({ ok: false, error: { code, message } });
const ok = (extra) => Object.assign({ ok: true }, extra || {});

// ---------------------------------------------------------------- seeded RNG (fairy-haunt.js parity)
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

// Host helper: a CSPRNG matchNonce for createTrollHaunt({ matchNonce }).
function generateMatchNonce() {
  return crypto.randomInt(0, 0x7fffffff);
}

// Pick the riddle set + shuffle each part's options. Pure function of (seed, matchNonce).
// The result (answerIndex included) is server-secret and is never checkpointed.
function pickRiddle(seed, matchNonce) {
  const rng = createMulberry32(seed, matchNonce);
  const set = RIDDLE_BANK.sets[rng.int(RIDDLE_BANK.sets.length)];
  const parts = set.parts.map((part) => {
    const options = part.options.slice();
    for (let i = options.length - 1; i > 0; i -= 1) {
      const j = rng.int(i + 1);
      const t = options[i];
      options[i] = options[j];
      options[j] = t;
    }
    return { prompt: part.prompt, options, answerIndex: options.indexOf(part.answer) };
  });
  return { setId: set.id, parts };
}

function freshRiddleState() {
  const parts = [];
  for (let i = 1; i <= RIDDLE_PARTS; i += 1) {
    parts.push({ part: i, status: i === 1 ? 'OPEN' : 'LOCKED', solvedBy: null, solvedAt: null, solvedChoice: null, wrongBy: [] });
  }
  return { parts, answeredIds: [], wrongAttempts: 0 };
}

function freshBoss() {
  return {
    hp: BOSS_HP_PARTY,
    maxHp: BOSS_HP_PARTY,
    soloMode: false,
    suppressedUntil: null,
    recoveries: 0,
    soloThawUsed: false,
    circuitPowered: false,
    circuitPoweredBy: null,
    circuitPoweredAt: null,
    crossingMs: 0,
    tollPaid: false,
    tollPaidBy: null,
    tollPaidAt: null,
    outcome: null,
    completedAt: null,
  };
}

function createTrollHaunt(options = {}) {
  let S;
  let expiryBatch = null; // synchronous clock advance only, never checkpointed

  // ------------------------------------------------------------ build / state
  function build(opts) {
    const layout = contract.layouts.find((l) => l.roomId === opts.roomId);
    if (!layout) throw new TypeError(`unknown room ${opts.roomId}`);
    const seed = (Number.isInteger(opts.seed) ? opts.seed : 0) >>> 0;
    const matchNonce = opts.matchNonce !== undefined ? normalizeNonce(opts.matchNonce) : 0;
    const startAt = Number.isInteger(opts.startAt) ? opts.startAt : 0;
    const trackingImmunityDelayMs = Number.isFinite(opts.trackingImmunityDelayMs) && opts.trackingImmunityDelayMs >= 0
      ? opts.trackingImmunityDelayMs
      : TRACKING_IMMUNITY_DELAY_MS;
    const pauseOnHostDisconnect = opts.pauseOnHostDisconnect !== false;
    const savedOpts = { roomId: opts.roomId, seed, matchNonce, startAt, pauseOnHostDisconnect, trackingImmunityDelayMs };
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
      gnomes: [], // R1 crouched gnomes
      gnomeWaves: null, // R2 { currentWaveIndex, waves: [{ id, status, enemies }] }
      r3Gnomes: [], // R3 circuit-noise harassers
      boss: freshBoss(),
      riddle: freshRiddleState(), // public progress only
      riddleSecret: pickRiddle(seed, matchNonce), // server-secret; rebuilt from opts, never checkpointed
      holds: new Map(), // playerId -> hold
      holdN: 0,
      revives: [],
      breatherElapsed: 0,
      trollHitWindow: [],
      attacks: [],
      atkN: 0,
      nextEnemyAttackAt: 0,
      nextTrollClubAt: 0,
      circuitDrawAt: null,
      gnomeN: 0,
      strikeAt: {},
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
    const failPred = (e) => e.allDowned === true || e.allStone === true;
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
  const log = (type, data) => S.log.push(Object.assign({ t: S.vt, phase: phase(), type }, data || {}));
  const player = (id) => S.players.get(id) || null;
  const playersSorted = () => Array.from(S.players.values()).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const itemsSorted = () => Array.from(S.items.values()).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const inventoryOf = (pid) => itemsSorted().filter((it) => it.state === 'CARRIED' && it.carriedBy === pid).map((it) => it.id);
  const upPlayers = () => playersSorted().filter((p) => p.connected && !p.downed);
  // "Able" = can act: connected, not downed, not stone.
  const ablePlayers = () => upPlayers().filter((p) => !p.stone);
  // A "voice" can answer right now: connected, up, not stone and AR tracking OK. Anyone else
  // is NOT an available voice, so they never block the same player from answering again.
  const voicePlayers = () => ablePlayers().filter((p) => p.trackingState === 'tracking');
  // The campaign as it was before an ALL-STOP latch (S.camp is STOPPED while stopped).
  const logicalCamp = () => (S.stopped && S.preStopCamp ? S.preStopCamp : S.camp);
  const eligibleTargetPlayers = () => ablePlayers().filter((p) => !p.trackingImmune);
  const stonePlayers = () => playersSorted().filter((p) => p.stone);
  const allowedNodeIds = () => Array.from(S.graph.values()).filter((n) => !n.forbidden).map((n) => n.id);
  const nextRand = () => (S.camp ? CAMP.nextRandom(S.camp) : 0);

  const isSuppressed = () => S.boss.suppressedUntil !== null && S.vt < S.boss.suppressedUntil;
  const isBossDone = () => S.boss.tollPaid;
  const solvedParts = () => S.riddle.parts.filter((p) => p.status === 'SOLVED').length;
  const isRiddleSolved = () => solvedParts() === RIDDLE_PARTS;
  const currentPartNo = () => {
    const open = S.riddle.parts.find((p) => p.status === 'OPEN');
    return open ? open.part : null;
  };
  const isTollReady = () => activeLogicalPhase() === 'R3' && !isBossDone() && isRiddleSolved() && S.boss.circuitPowered;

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

  function syncBrainPlayers() {
    // Statues are not targets: the troll treats a stone player like a downed one.
    S.cur.setPlayers(playersSorted().map((p) => ({
      id: p.id,
      nodeId: p.nodeId,
      connected: p.connected,
      downed: p.downed || p.stone,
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

  function noteNoise(nodeId, source) {
    if (!isPlay(S) || phase() === 'R1') return { heard: false, reason: 'inactive' }; // R1 = gnomes only, the troll sleeps
    const radius = source && source.radius !== undefined ? source.radius : undefined;
    return S.cur.noise(nodeId, radius, source || {});
  }

  // ------------------------------------------------------------ gnomes (R1 / R2 / R3 harassers)
  function makeGnome(id, nodeId, extra) {
    return Object.assign({
      id,
      kind: 'gnome',
      nodeId,
      health: CFG.GNOME_HEALTH,
      damage: CFG.GNOME_DAMAGE,
      status: 'ALIVE',
      crouched: false, // true = waiting in a corner for the Corner Crouch ambush
      harass: false, // true = R3 circuit harasser
      stumbledUntil: 0,
      nextPatrolAt: S.vt + CFG.ENEMY_PATROL_EVERY_MS,
    }, extra || {});
  }

  function cornerNodeIds() {
    const corners = CORNER_NODES.filter((id) => S.graph.has(id) && !S.graph.get(id).forbidden);
    return corners.length ? corners : allowedNodeIds().filter((id) => id !== 'hall');
  }

  function spawnR1Gnomes() {
    const pad = (v, w) => String(v).padStart(w, '0');
    const corners = cornerNodeIds();
    S.gnomes = [];
    for (let i = 0; i < R1_GNOME_COUNT; i += 1) {
      const nodeId = corners[Math.floor(nextRand() * corners.length)];
      S.gnomes.push(makeGnome(`gnome-${pad(i + 1, 2)}`, nodeId, { crouched: true }));
    }
    S.nextEnemyAttackAt = S.vt + CFG.GNOME_AMBUSH_EVERY_MS;
    log('gnomes-spawned', { count: S.gnomes.length, gnomes: S.gnomes.map((e) => ({ id: e.id, nodeId: e.nodeId })) });
  }

  function spawnR2GnomeWaves() {
    const pad = (v, w) => String(v).padStart(w, '0');
    const corners = cornerNodeIds();
    const waves = [];
    for (let w = 0; w < R2_WAVES; w += 1) {
      const enemies = [];
      for (let i = 0; i < GNOMES_PER_WAVE; i += 1) {
        const nodeId = corners[Math.floor(nextRand() * corners.length)];
        enemies.push(makeGnome(`r2-w${w + 1}-gnome-${pad(i + 1, 2)}`, nodeId, { crouched: true }));
      }
      waves.push({ id: `wave-${w + 1}`, status: w === 0 ? 'ACTIVE' : 'PENDING', enemies });
    }
    S.gnomeWaves = { currentWaveIndex: 0, waves };
    S.nextEnemyAttackAt = S.vt + CFG.GNOME_AMBUSH_EVERY_MS;
    S.nextTrollClubAt = S.vt + CFG.TROLL_CLUB_EVERY_MS;
    log('wave-started', { waveId: waves[0].id, waveIndex: 1, totalWaves: R2_WAVES, count: waves[0].enemies.length });
  }

  function activeEnemies() {
    const ph = activeLogicalPhase();
    if (ph === 'R1') return S.gnomes;
    if (ph === 'R2' && S.gnomeWaves && S.gnomeWaves.currentWaveIndex < S.gnomeWaves.waves.length) {
      const wave = S.gnomeWaves.waves[S.gnomeWaves.currentWaveIndex];
      return wave && wave.status === 'ACTIVE' ? wave.enemies : [];
    }
    if (ph === 'R3') return S.r3Gnomes;
    return [];
  }

  function enemyById(id) {
    for (const e of S.gnomes) if (e.id === id) return e;
    for (const e of S.r3Gnomes) if (e.id === id) return e;
    if (S.gnomeWaves) {
      for (const w of S.gnomeWaves.waves) {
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
      if (e.status !== 'ALIVE' || busy.has(e.id) || e.crouched || e.harass) continue;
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
      const nextNode = opts[Math.floor(nextRand() * opts.length)];
      e.nodeId = nextNode;
      log('enemy-moved', { enemyId: e.id, kind: e.kind, nodeId: nextNode });
    }
  }

  // R3: circuit noise draws a gnome that harasses the circuit holder.
  function drawCircuitGnome() {
    S.circuitDrawAt = null;
    if (phase() !== 'R3' || isBossDone()) return;
    const holder = Array.from(S.holds.values()).find((h) => h.kind === 'troll-circuit');
    if (!holder) return;
    const alive = S.r3Gnomes.filter((e) => e.status === 'ALIVE').length;
    if (alive >= R3_GNOME_CAP) return;
    const node = S.graph.get(CIRCUIT_NODE);
    const opts = node.connections.filter((nid) => S.graph.has(nid) && !S.graph.get(nid).forbidden);
    if (!opts.length) return;
    const nodeId = opts[Math.floor(nextRand() * opts.length)];
    const pad = (v) => String(v).padStart(2, '0');
    const gnome = makeGnome(`r3-gnome-${pad(++S.gnomeN)}`, nodeId, { harass: true });
    S.r3Gnomes.push(gnome);
    log('gnome-drawn', { gnomeId: gnome.id, nodeId, holderId: holder.playerId, noiseRadiusM: CIRCUIT_NOISE_RADIUS_M });
    const target = player(holder.playerId);
    if (target && !target.downed && !target.stone && !target.trackingImmune && hops(target.nodeId, gnome.nodeId) <= CFG.STRIKE_RANGE_HOPS) {
      beginAttack({
        kind: 'gnome-ambush',
        creatureId: gnome.id,
        targetId: target.id,
        damage: gnome.damage,
        telegraphMs: CFG.AMBUSH_TELEGRAPH_MS,
      });
    }
  }

  // ------------------------------------------------------------ troll threshold stun (HP is vestigial)
  function currentSuppressionDamage() {
    if (isSuppressed()) return SUPPRESS_DAMAGE;
    return S.trollHitWindow
      .filter((h) => S.vt - h.at <= SUPPRESS_WINDOW_MS)
      .reduce((acc, h) => acc + h.amount, 0);
  }

  function updateBossWindows() {
    if (isBossDone()) return;
    if (S.boss.suppressedUntil !== null && S.vt >= S.boss.suppressedUntil) {
      S.boss.suppressedUntil = null;
      S.boss.recoveries += 1;
      recoverBrainFromDown();
      if (phase() === 'R3') {
        S.nextTrollClubAt = Math.max(S.nextTrollClubAt, S.vt + CFG.TROLL_CLUB_EVERY_MS);
      }
      log('troll-recovered', { reason: 'suppression-expired', recoveries: S.boss.recoveries });
    }
  }

  // The troll is never killed: damage is counted only toward the stun threshold.
  function applyTrollDamage(pid, amount, source) {
    const ph = phase();
    const wasSuppressed = isSuppressed();
    let suppressedNow = false;
    let stunned = false;

    if (ph === 'R3' && !isBossDone() && !wasSuppressed) {
      S.trollHitWindow = S.trollHitWindow.filter((h) => S.vt - h.at <= SUPPRESS_WINDOW_MS);
      S.trollHitWindow.push({ at: S.vt, amount });
      const windowSum = S.trollHitWindow.reduce((acc, h) => acc + h.amount, 0);
      if (windowSum >= SUPPRESS_DAMAGE) {
        suppressedNow = true;
        S.boss.suppressedUntil = S.vt + SUPPRESSED_DURATION_MS;
        S.trollHitWindow = [];
        for (const a of S.attacks.filter((x) => x.creatureId === 'troll')) dropAttack(a, 'troll-suppressed');
        S.cur.fell(SUPPRESSED_DURATION_MS);
        log('troll-suppressed', { by: pid, source, durationMs: SUPPRESSED_DURATION_MS, suppressedUntil: S.boss.suppressedUntil });
      }
    } else if (ph === 'R2') {
      S.trollHitWindow = S.trollHitWindow.filter((h) => S.vt - h.at <= SUPPRESS_WINDOW_MS);
      S.trollHitWindow.push({ at: S.vt, amount });
      const windowSum = S.trollHitWindow.reduce((acc, h) => acc + h.amount, 0);
      const cState = S.cur.getCreatureState();
      if (windowSum >= SUPPRESS_DAMAGE && cState !== 'Stunned' && cState !== 'Down' && cState !== 'Stopped') {
        S.trollHitWindow = [];
        stunned = S.cur.stun(R2_STUN_MS);
        if (stunned) {
          for (const a of S.attacks.filter((x) => x.creatureId === 'troll')) dropAttack(a, 'troll-stunned');
          log('troll-stunned', { by: pid, source, durationMs: R2_STUN_MS });
        }
      }
    }
    return { damageCounted: amount, stunned, suppressedNow };
  }

  // ------------------------------------------------------------ holds / revives / attacks
  function cancelHold(pid, reason) {
    const ch = S.holds.get(pid);
    if (!ch) return false;
    S.holds.delete(pid);
    if (ch.kind === 'troll-crossing') S.boss.crossingMs = 0;
    log('hold-cancelled', {
      channelId: ch.id,
      kind: ch.kind,
      playerId: pid,
      itemId: ch.itemId,
      nodeId: ch.nodeId,
      reason: reason || 'cancelled',
    });
    return true;
  }

  function dropAttack(a, reason) {
    const idx = S.attacks.indexOf(a);
    if (idx !== -1) S.attacks.splice(idx, 1);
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
    S.boss.crossingMs = 0;
    S.circuitDrawAt = null;
    for (const r of S.revives) {
      log('revive-cancelled', { reviverId: r.reviverId, targetId: r.targetId, reason: reason || 'channels-cancelled' });
    }
    S.revives = [];
    cancelAttacks(reason || 'channels-cancelled');
    if (reason) log('channels-cancelled', { reason });
  }

  function expireHolds() {
    for (const [pid, ch] of Array.from(S.holds.entries())) {
      if (ch.stopGeneration !== S.stopGeneration) cancelHold(pid, 'stop-generation');
      else if (S.vt >= ch.leaseExpiresAt) cancelHold(pid, 'lease-expired');
    }
  }

  // One channel per actor: a player running ANY hold (bless / circuit / crossing / Ward) or a revive
  // is busy and cannot start another.
  function actorBusy(pid) {
    return S.holds.has(pid) || S.revives.some((r) => r.reviverId === pid);
  }

  function holdValidFor(ch, expectedNode) {
    const p = player(ch.playerId);
    return Boolean(p && p.connected && !p.downed && !p.stone && p.trackingState === 'tracking' &&
      p.nodeId === expectedNode && ch.nodeId === expectedNode && ch.stopGeneration === S.stopGeneration);
  }

  // Toll crossing: bridge hold + (multiplayer) a DIFFERENT living player's Ward hold.
  function getCrossing() {
    let crossing = null;
    let ward = null;
    for (const ch of S.holds.values()) {
      if (ch.kind === 'troll-crossing') crossing = ch;
      else if (ch.kind === 'troll-ward') ward = ch;
    }
    const crossingOk = Boolean(crossing && holdValidFor(crossing, BRIDGE_NODE));
    const wardOk = Boolean(ward && holdValidFor(ward, WARD_NODE) && crossing && ward.playerId !== crossing.playerId);
    const active = isTollReady() && crossingOk && (S.boss.soloMode || wardOk);
    return { crossing, ward, crossingOk, wardOk, active };
  }

  function validateChannels() {
    for (const [pid, ch] of Array.from(S.holds.entries())) {
      const p = player(pid);
      const item = ch.itemId ? S.items.get(ch.itemId) : null;
      const itemOk = !ch.itemId || Boolean(item && item.state === 'CARRIED' && item.carriedBy === pid && !item.spent && item.uses > 0);
      const baseOk = Boolean(p && p.connected && !p.downed && !p.stone && p.trackingState === 'tracking' &&
        phase() === 'R3' && !isBossDone() && p.nodeId === ch.nodeId && itemOk);
      if (!baseOk) {
        cancelHold(pid, 'invalidated');
        continue;
      }
      if (ch.kind === 'troll-circuit') {
        if (S.boss.circuitPowered) cancelHold(pid, 'circuit-powered');
      } else if (ch.kind === 'troll-crossing') {
        if (!isTollReady()) cancelHold(pid, 'toll-not-ready');
      } else if (ch.kind === 'troll-ward') {
        if (!isTollReady()) cancelHold(pid, 'toll-not-ready');
        else if (S.boss.soloMode) cancelHold(pid, 'solo-ward-waived');
      } else if (ch.kind === 'troll-bless') {
        const target = player(ch.targetId);
        if (!target || !target.stone || target.nodeId !== p.nodeId) cancelHold(pid, 'target-invalid');
      } else {
        cancelHold(pid, 'invalidated');
      }
    }

    S.revives = S.revives.filter((r) => {
      const a = player(r.reviverId);
      const b = player(r.targetId);
      const good = !!(a && b && a.connected && b.connected && !a.downed && !a.stone && a.trackingState === 'tracking' &&
        b.downed && a.nodeId === b.nodeId && PLAY.includes(phase()));
      if (!good) log('revive-cancelled', { reviverId: r.reviverId, targetId: r.targetId, reason: 'invalidated' });
      return good;
    });
  }

  function completeRevives() {
    for (const r of S.revives.slice()) {
      if (S.vt < r.completeAt || !S.revives.includes(r)) continue;
      S.revives = S.revives.filter((x) => x.targetId !== r.targetId); // first to finish wins
      revive(player(r.targetId), `revive:${r.reviverId}`);
    }
  }

  // ------------------------------------------------------------ damage / down / stone / revive / lose
  function damage(pid, amount, source) {
    const p = player(pid);
    if (!p || p.downed || !isPlay(S) || !Number.isInteger(amount) || amount <= 0) return false;
    if (p.stone) {
      log('damage-blocked-stone', { playerId: pid, amount, source });
      return false;
    }
    if (p.trackingImmune) {
      log('damage-blocked-tracking-loss', { playerId: pid, amount, source });
      return false;
    }
    p.hp = Math.max(0, p.hp - soak(p, amount));
    cancelHold(pid, 'bearer-damaged');
    log('damage', { playerId: pid, amount, hp: p.hp, source });
    if (p.hp === 0) goDown(p, source);
    return true;
  }

  function goDown(p, source) {
    p.downed = true;
    p.downedBy = source;
    cancelPlayerChannels(p.id, 'player-downed');
    for (const a of S.attacks.slice()) {
      if (a.targetId === p.id) dropAttack(a, 'target-down');
    }
    syncBrainPlayers();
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

  // Wrong riddle answer: the speaker turns to stone. Stone players cannot act, are
  // immune, are not targeted, and do NOT count as downed. Their items fall to the floor.
  function petrify(p, part) {
    p.stone = true;
    p.stoneAt = S.vt;
    cancelPlayerChannels(p.id, 'petrified');
    for (const item of S.items.values()) {
      if (item.state === 'CARRIED' && item.carriedBy === p.id) {
        item.state = 'STAGED';
        item.carriedBy = null;
        item.nodeId = p.nodeId;
      }
    }
    for (const a of S.attacks.slice()) {
      if (a.targetId === p.id) dropAttack(a, 'target-stone');
    }
    // SOLO: the Director thaws a lone petrified player once per run after a fixed virtual delay.
    p.thawAt = null;
    if (S.boss.soloMode && !S.boss.soloThawUsed) {
      S.boss.soloThawUsed = true;
      p.thawAt = S.vt + SOLO_STONE_THAW_MS;
    }
    syncBrainPlayers();
    log('player-petrified', { playerId: p.id, part, nodeId: p.nodeId, selfThawMs: p.thawAt === null ? null : SOLO_STONE_THAW_MS });
    checkLose();
  }

  function thawDue() {
    for (const p of playersSorted()) {
      if (p.stone && p.thawAt !== null && S.vt >= p.thawAt) {
        p.stone = false;
        p.stoneAt = null;
        p.thawAt = null;
        syncBrainPlayers();
        log('stone-thawed', { playerId: p.id, source: 'director-self-thaw' });
      }
    }
  }

  function failRun(reason, evidence) {
    const ph = phase();
    if (!PLAY.includes(ph)) return;
    const outcome = reason === 'all-stone' ? ALL_STONE_OUTCOME : PARTY_WIPED_OUTCOME;
    S.boss.outcome = outcome;
    S.boss.completedAt = S.vt;
    S.camp = CAMP.failCampaign(S.camp, S.rep.fail[ph], evidence, S.real);
    cancelChannels('failed');
    S.cur.stop();
    log('failed', {
      outcome,
      reason,
      stoneCount: stonePlayers().length,
      solvedParts: solvedParts(),
      circuitPowered: S.boss.circuitPowered,
    });
  }

  function checkLose() {
    if (expiryBatch && S.vt === expiryBatch.at) return; // judge ties after all due seats have left
    const ph = phase();
    if (!PLAY.includes(ph) || S.players.size === 0) return;
    const gone = (p) => !p.connected && (p.goneMs || 0) >= DISCONNECT_GRACE_MS;
    const all = playersSorted();
    if (all.some((p) => !p.downed && !gone(p) && (!p.stone || p.thawAt !== null))) return; // pending Director thaw is not a loss
    if (all.some((p) => p.stone && !gone(p))) failRun('all-stone', { allStone: true });
    else failRun('party-wiped', { allDowned: true });
  }

  // ------------------------------------------------------------ combat / telegraphed ambushes & Club Smash
  function beginAttack(a) {
    const telegraph = a.telegraphMs !== undefined ? a.telegraphMs : CFG.AMBUSH_TELEGRAPH_MS;
    const atk = Object.assign({
      id: `atk-${++S.atkN}`,
      startedAt: S.vt,
      hitAt: S.vt + telegraph,
      gen: S.stopGeneration,
    }, a);
    delete atk.telegraphMs;
    S.attacks.push(atk);
    log('attack-started', {
      id: atk.id,
      kind: atk.kind,
      creatureId: atk.creatureId || null,
      targetId: atk.targetId,
      hitAt: atk.hitAt,
    });
  }

  function resolveAttack(a, timing) {
    const isTroll = a.creatureId === 'troll';
    const enemy = a.creatureId && !isTroll ? enemyById(a.creatureId) : null;
    if (a.creatureId && !isTroll && (!enemy || enemy.status !== 'ALIVE')) {
      dropAttack(a, 'enemy-dead');
      return false;
    }
    const idx = S.attacks.indexOf(a);
    if (idx !== -1) S.attacks.splice(idx, 1);

    let outcome = 'turned';
    if (timing === 'TOO_LATE') {
      outcome = 'hit';
      const dmg = a.damage !== undefined ? a.damage : (enemy ? enemy.damage : CFG.TROLL_CLUB_DAMAGE);
      damage(a.targetId, dmg, a.kind);
      if (enemy) { // ambush spent: the gnome is now loose, next patrol is scheduled from NOW
        enemy.crouched = false;
        enemy.nextPatrolAt = S.vt + CFG.ENEMY_PATROL_EVERY_MS;
      }
    } else if (timing === 'LAST_MOMENT') {
      outcome = 'stumble';
      if (enemy) {
        enemy.stumbledUntil = Math.max(enemy.stumbledUntil || 0, S.vt + CFG.STUMBLE_MS);
        enemy.crouched = false;
        enemy.nextPatrolAt = Math.max(enemy.nextPatrolAt || 0, enemy.stumbledUntil);
      }
      if (isTroll) {
        const cState = S.cur.getCreatureState();
        if (cState !== 'Down' && cState !== 'Stopped' && !isSuppressed()) S.cur.stun(CFG.STUMBLE_MS);
        S.nextTrollClubAt = Math.max(S.nextTrollClubAt, S.vt + CFG.TROLL_CLUB_EVERY_MS);
      }
    }
    log('attack-resolved', {
      id: a.id,
      kind: a.kind,
      creatureId: a.creatureId || null,
      targetId: a.targetId,
      timing,
      outcome,
    });
    return true;
  }

  function trollIncapacitated() {
    const cs = S.cur.getCreatureState();
    return cs === 'Stunned' || cs === 'Stopped' || cs === 'Down' || isSuppressed() || isBossDone();
  }

  function attackLogic() {
    const ph = phase();
    for (const a of S.attacks.slice().sort((x, y) => x.hitAt - y.hitAt || (x.id < y.id ? -1 : 1))) {
      const p = player(a.targetId);
      const isTroll = a.creatureId === 'troll';
      const e = a.creatureId && !isTroll ? enemyById(a.creatureId) : null;
      if (a.gen !== S.stopGeneration) dropAttack(a, 'stop-generation');
      else if (!p || !p.connected || p.downed) dropAttack(a, 'target-down');
      else if (p.stone) dropAttack(a, 'target-stone');
      else if (p.trackingImmune) dropAttack(a, 'target-tracking-immune');
      else if (isTroll && trollIncapacitated()) dropAttack(a, 'troll-incapacitated');
      else if (e && e.status !== 'ALIVE') dropAttack(a, 'enemy-dead');
      else if (S.vt >= a.hitAt) resolveAttack(a, 'TOO_LATE');
      if (!PLAY.includes(phase())) return;
    }

    if (PLAY.includes(ph) && S.vt >= S.nextEnemyAttackAt) {
      S.nextEnemyAttackAt = S.vt + CFG.GNOME_AMBUSH_EVERY_MS;
      const busy = new Set(S.attacks.map((a) => a.creatureId));
      const reach = (e) => eligibleTargetPlayers().filter((p) => hops(p.nodeId, e.nodeId) <= CFG.STRIKE_RANGE_HOPS);
      const pool = activeEnemies().filter((e) =>
        e.status === 'ALIVE' && !busy.has(e.id) && S.vt >= (e.stumbledUntil || 0) && reach(e).length > 0);
      if (pool.length) {
        const chosen = pool[Math.floor(nextRand() * pool.length)];
        const targets = reach(chosen);
        // R3 harassers prefer the circuit holder.
        const holderId = chosen.harass ? (Array.from(S.holds.values()).find((h) => h.kind === 'troll-circuit') || {}).playerId : null;
        const target = targets.find((p) => p.id === holderId) || targets[Math.floor(nextRand() * targets.length)];
        beginAttack({
          kind: 'gnome-ambush',
          creatureId: chosen.id,
          targetId: target.id,
          damage: chosen.damage,
          telegraphMs: CFG.AMBUSH_TELEGRAPH_MS,
        });
      }
    }

    if ((ph === 'R2' || ph === 'R3') && S.vt >= S.nextTrollClubAt) {
      S.nextTrollClubAt = S.vt + CFG.TROLL_CLUB_EVERY_MS;
      const trollBusy = S.attacks.some((a) => a.creatureId === 'troll');
      if (!trollBusy && !trollIncapacitated()) {
        const tNode = S.cur.getNodeId();
        const targets = eligibleTargetPlayers().filter((p) => hops(p.nodeId, tNode) <= CFG.STRIKE_RANGE_HOPS);
        if (targets.length) {
          const target = targets[Math.floor(nextRand() * targets.length)];
          beginAttack({
            kind: 'troll-club',
            creatureId: 'troll',
            targetId: target.id,
            damage: CFG.TROLL_CLUB_DAMAGE,
            telegraphMs: CFG.CLUB_TELEGRAPH_MS,
          });
        }
      }
    }
  }

  // ------------------------------------------------------------ phases / progression
  function reportClear(round) {
    S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep[`R${round}`], { complete: true }, S.real);
    S.breatherElapsed = 0;
    S.trollHitWindow = [];
    S.strikeAt = {};
    cancelChannels();
    S.cur.dropTarget();
    if (BREATHER_FULL_HEAL) {
      for (const p of playersSorted()) {
        p.hp = PLAYER_HP;
        p.sanity = PLAYER_SANITY;
        p.stone = false;
        if (p.downed) {
          p.downed = false;
          p.downedBy = null;
        }
      }
      syncBrainPlayers();
    }
    log('round-cleared', { round });
  }

  function endBreather(reason) {
    if (S.players.size === 0) return;
    S.camp = CAMP.advanceBreather(S.camp, { actorId: S.camp.hostActorId, now: S.real });
    S.breatherElapsed = 0;
    log('breather-ended', { reason: reason || 'timer', nextPhase: S.camp.phase });
    if (S.camp.phase === 'R2') {
      // R1 is gnomes-only: the troll's brain was never advanced. Wake it on the current clock.
      const bs = S.cur.toJSON();
      if (bs.state !== 'Stopped') {
        bs.now = S.vt;
        bs.state = 'Patrol';
        bs.chase = null;
        bs.attack = null;
        bs.lastKnown = null;
        bs.nextStepAt = S.vt + 1200;
        S.cur = brainLib.restoreBrain(bs, { graph: S.graph, positions: S.positions });
        syncBrainPlayers();
      }
      spawnR2GnomeWaves();
    } else if (S.camp.phase === 'R3') {
      S.nextTrollClubAt = S.vt + CFG.TROLL_CLUB_EVERY_MS;
      S.nextEnemyAttackAt = S.vt + CFG.GNOME_AMBUSH_EVERY_MS;
      log('troll-finale-ready', {
        riddleNode: RIDDLE_NODE,
        circuitNode: CIRCUIT_NODE,
        wardNode: WARD_NODE,
        bridgeNode: BRIDGE_NODE,
        riddleParts: RIDDLE_PARTS,
        circuitDurationMs: CIRCUIT_DURATION_MS,
        bridgeDurationMs: BRIDGE_DURATION_MS,
        soloMode: S.boss.soloMode,
      });
    }
  }

  function waveLogic() {
    if (!S.gnomeWaves || S.gnomeWaves.currentWaveIndex >= S.gnomeWaves.waves.length) return;
    const wave = S.gnomeWaves.waves[S.gnomeWaves.currentWaveIndex];
    if (!wave || wave.status !== 'ACTIVE') return;
    if (wave.enemies.every((e) => e.status === 'DEAD')) {
      wave.status = 'COMPLETED';
      log('wave-cleared', { waveId: wave.id, waveIndex: S.gnomeWaves.currentWaveIndex + 1 });
      S.gnomeWaves.currentWaveIndex += 1;
      if (S.gnomeWaves.currentWaveIndex < S.gnomeWaves.waves.length) {
        const nextWave = S.gnomeWaves.waves[S.gnomeWaves.currentWaveIndex];
        nextWave.status = 'ACTIVE';
        S.nextEnemyAttackAt = S.vt + CFG.GNOME_AMBUSH_EVERY_MS;
        log('wave-started', {
          waveId: nextWave.id,
          waveIndex: S.gnomeWaves.currentWaveIndex + 1,
          totalWaves: R2_WAVES,
          count: nextWave.enemies.length,
        });
      }
    }
  }

  function checkProgress() {
    const ph = phase();
    if (ph === 'R1') {
      if (S.gnomes.length > 0 && S.gnomes.every((e) => e.status === 'DEAD')) reportClear(1);
    } else if (ph === 'R2') {
      waveLogic();
      if (S.gnomeWaves && S.gnomeWaves.waves.every((w) => w.status === 'COMPLETED')) reportClear(2);
    } else if (ph === 'R3') {
      if (S.boss.tollPaid) {
        S.boss.outcome = TOLL_PAID_OUTCOME;
        if (S.boss.completedAt === null) S.boss.completedAt = S.vt;
        S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep.R3, { complete: true }, S.real);
        S.camp = CAMP.finishDebrief(S.camp, S.real);
        cancelChannels('complete');
        S.cur.stop();
        log('complete', { outcome: TOLL_PAID_OUTCOME, soloMode: S.boss.soloMode, directorWitness: S.boss.soloMode });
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
      if (ev.type === 'attack') damage(ev.targetId, ev.damage || TROLL_MELEE_DAMAGE, 'troll-melee');
    }
  }

  function advancePlayStep(dt) {
    // Crossing progress accrues over the interval that was valid at its START, so a Ward whose
    // lease expires exactly at the end of this step still banks that last stretch. A dropped
    // Ward pauses (never resets) it.
    if (phase() === 'R3' && !isBossDone() && getCrossing().active) {
      S.boss.crossingMs = Math.min(BRIDGE_DURATION_MS, S.boss.crossingMs + dt);
    }
    S.vt += dt;
    for (const p of S.players.values()) {
      if (!p.connected && !p.downed) p.goneMs = (p.goneMs || 0) + dt;
    }
    thawDue();
    updateBossWindows();
    if (!PLAY.includes(phase())) return;
    expireHolds();
    activateDueTrackingImmunities();
    syncBrainPlayers();
    // R1 = gnomes only (like Cerberus pups-only R1): the troll neither moves nor strikes.
    if (phase() !== 'R1') processBrainEvents(S.cur.advanceTo(S.vt));
    S.trollHitWindow = S.trollHitWindow.filter((h) => S.vt - h.at <= SUPPRESS_WINDOW_MS);
    validateChannels();
    if (S.circuitDrawAt !== null && S.vt >= S.circuitDrawAt) drawCircuitGnome();
    completeRevives();
    patrolEnemies();
    attackLogic();
    // An attack that resolved / dropped above may have freed a gnome whose patrol is overdue:
    // let it move at THIS instant, not on whichever tick comes next.
    patrolEnemies();
    checkProgress();
    checkLose();
  }

  // The ONE place that knows every timer. Returns the earliest instant strictly after S.vt at which
  // time-driven state changes (or Infinity). advanceTo steps event-to-event with it, so outcomes can
  // never depend on how the host chops the clock.
  function nextDeadline() {
    let best = Infinity;
    const consider = (t) => { if (Number.isFinite(t) && t > S.vt && t < best) best = t; };
    const ph = phase();
    for (const p of S.players.values()) {
      if (p.trackingState !== 'tracking' && !p.trackingImmune && p.trackingLostAtVt !== null) {
        const due = p.trackingLostAtVt + S.trackingImmunityDelayMs;
        // Step to due - 1 first so damage landing strictly before the anti-cheat delay
        // resolves BEFORE immunity activates at exact `due`.
        consider(due - 1);
        consider(due);
      }
      if (p.thawAt !== null && p.thawAt !== undefined) consider(p.thawAt);
      if (!p.connected && !p.downed) consider(S.vt + (DISCONNECT_GRACE_MS - (p.goneMs || 0)));
    }
    if (S.boss.suppressedUntil !== null) consider(S.boss.suppressedUntil);
    for (const h of S.holds.values()) consider(h.leaseExpiresAt);
    for (const a of S.attacks) consider(a.hitAt);
    for (const r of S.revives) consider(r.completeAt);
    consider(S.circuitDrawAt === null ? NaN : S.circuitDrawAt);
    // gnome cadence + patrol + stumble
    consider(S.nextEnemyAttackAt);
    for (const e of activeEnemies()) {
      if (e.status !== 'ALIVE') continue;
      consider(e.stumbledUntil || 0);
      if (!e.crouched && !e.harass) consider(e.nextPatrolAt || 0);
    }
    // troll: club cadence is consumed by attackLogic whether or not the troll is stunned / suppressed
    if (ph === 'R2' || ph === 'R3') consider(S.nextTrollClubAt);
    if (ph !== 'R1') {
      const bs = S.cur.toJSON();
      // Mirror of the brain's own wake schedule, so the brain is advanced at each of its
      // deadlines (otherwise its events would be stamped with the end of a long step).
      const lk = bs.lastKnown ? bs.lastKnown.at + bs.lastKnown.ttlMs : Infinity;
      switch (bs.state) {
        case 'Patrol': consider(bs.nextStepAt); break;
        case 'Investigate': consider(Math.min(bs.nextStepAt, lk, bs.investigateUntil)); break;
        case 'Search': consider(Math.min(bs.nextStepAt, lk, bs.searchUntil)); break;
        case 'Lose': consider(bs.loseUntil); break;
        case 'Chase': consider(bs.chase ? Math.min(bs.nextStepAt, bs.chase.lastInputAt + brainLib.CHASE_LOSE_MS) : bs.nextStepAt); break;
        case 'Attack': consider(bs.attack ? bs.attack.hitAt : NaN); break;
        case 'Stunned': consider(bs.stunUntil); break;
        case 'Down': consider(bs.downUntil); break;
        default: break;
      }
    }
    return best;
  }

  // Safety valve for absurd clock jumps (a phone asleep for days): at most this much real time is
  // simulated per advanceTo call; the excess is dropped and logged ('clock-jump-clamped'), never thrown.
  // Chunked advances below the cap are bit-identical to one big advance.
  const MAX_CATCHUP_MS = 900000;
  const MAX_STEPS_PER_CALL = 400000;

  function advanceTo(realIn) {
    if (!Number.isFinite(realIn)) return false;
    const real = Math.floor(realIn); // whole milliseconds, BEFORE any mutation
    if (real < S.lastReal) return false;
    let totalDt = real - S.lastReal;
    S.lastReal = real;
    S.real = real;
    if (S.stopped || S.hostPaused || !S.camp || totalDt === 0) return true;
    if (totalDt > MAX_CATCHUP_MS) {
      log('clock-jump-clamped', { requestedMs: totalDt, simulatedMs: MAX_CATCHUP_MS });
      totalDt = MAX_CATCHUP_MS;
    }
    let remaining = totalDt;
    // Leave on real lack of progress (same vt, phase, breather clock and remaining), never on a count of
    // productive iterations. If a call is still too long, the unsimulated rest stays owed to lastReal.
    let lastMark = null;
    for (let steps = 0; remaining > 0 && !S.stopped && !S.hostPaused && S.camp; steps += 1) {
      if (steps >= MAX_STEPS_PER_CALL) { S.lastReal = real - remaining; break; }
      const mark = `${S.vt}|${S.camp.phase}|${S.breatherElapsed}|${remaining}`;
      if (mark === lastMark) break; // an iteration that changed nothing: nothing more can happen
      lastMark = mark;
      const ph = S.camp.phase;
      if (ph === 'BREATHER_1' || ph === 'BREATHER_2') {
        if (S.players.size === 0) return true; // nobody left to end it: nothing can progress
        // Carry leftover time across the breather into the next phase inside the same advance.
        const need = Math.max(0, BREATHER_MS - S.breatherElapsed);
        if (remaining < need) { S.breatherElapsed += remaining; return true; }
        S.breatherElapsed += need;
        remaining -= need;
        endBreather('timer');
        if (S.camp.phase === ph) return true; // the breather could not end: stop, never spin
        continue;
      }
      if (!PLAY.includes(ph)) return true;
      // Breathers consume real time without changing vt. Resolve the batch's exact play
      // boundary here, leaving every earlier loss (including disconnect grace) untouched.
      if (expiryBatch) expiryBatch.at = S.vt + remaining;
      // Process everything already due at the CURRENT instant before choosing the next boundary
      // (brain wakes, cadence ticks and timers that came due at a phase change or an earlier step).
      advancePlayStep(0);
      if (S.stopped || S.hostPaused || !S.camp || !PLAY.includes(phase())) continue;
      const stepDt = Math.min(remaining, nextDeadline() - S.vt);
      if (!(stepDt > 0)) break;
      advancePlayStep(stepDt);
      remaining -= stepDt;
    }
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
    const actorId = String(by || S.host || 'server');
    return doAllStop(actorId);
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
    const carried = itemsSorted().filter((it) => allowed.has(it.typeId) && it.state === 'CARRIED' && it.carriedBy === pid);
    if (!carried.length) return null;
    const ready = carried.find((it) => !it.spent && it.uses > 0 && S.vt >= it.readyAt);
    if (ready) return ready;
    const usable = carried.find((it) => !it.spent && it.uses > 0);
    return usable || carried[0];
  }

  function runSidestep(pid) {
    const a = S.attacks.filter((x) => x.targetId === pid).sort((x, y) => x.hitAt - y.hitAt)[0];
    if (!a) return fail('NO_CHARGE', 'no telegraphed ambush or Club Smash is aimed at you');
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
      dodgedClub: a.kind === 'troll-club',
    });
  }

  // ---- riddle / stone
  function ableOthersWhoHaveNotAnswered(pid) {
    return voicePlayers().filter((x) => x.id !== pid && !S.riddle.answeredIds.includes(x.id));
  }

  function riddlePartView(part) {
    const base = { part: part.part, status: part.status };
    // Nothing of the riddle (prompt/options identify the set) is shown before R3 starts.
    if (part.status === 'OPEN' && activeLogicalPhase() === 'R3') {
      const secret = S.riddleSecret.parts[part.part - 1];
      return Object.assign(base, { prompt: secret.prompt, options: secret.options.slice(), wrongBy: part.wrongBy.slice() });
    }
    if (part.status === 'SOLVED') {
      const secret = S.riddleSecret.parts[part.part - 1];
      return Object.assign(base, {
        prompt: secret.prompt,
        solvedBy: part.solvedBy,
        solvedWith: secret.options[part.solvedChoice],
      });
    }
    return { part: part.part, status: part.status === 'SOLVED' ? 'SOLVED' : 'LOCKED' }; // LOCKED: no prompt, no options
  }

  function runAnswerRiddle(pid, p, cmd) {
    const ph = phase();
    if (ph !== 'R3') return fail('WRONG_PHASE', 'the troll asks its riddle in R3');
    if (isBossDone()) return fail('ALREADY_COMPLETED', 'the toll is already paid');
    if (p.nodeId !== RIDDLE_NODE) return fail('WRONG_NODE', `move to ${RIDDLE_NODE} to answer the riddle`);
    if (isRiddleSolved()) return fail('RIDDLE_COMPLETE', 'all riddle parts are already answered');
    if (!Number.isInteger(cmd.part) || cmd.part < 1 || cmd.part > RIDDLE_PARTS) return fail('INVALID_COMMAND', 'part 1..3 required');
    if (!Number.isInteger(cmd.choice) || cmd.choice < 0) return fail('INVALID_COMMAND', 'choice (option index) required');
    const current = currentPartNo();
    if (cmd.part !== current) return fail('RIDDLE_OUT_OF_ORDER', `answer the riddle in order: part ${current} is next`);
    if (actorBusy(pid)) return fail('ALREADY_CHANNELLING', 'finish or cancel your hold or revive first');
    const secret = S.riddleSecret.parts[current - 1];
    if (cmd.choice >= secret.options.length) return fail('INVALID_COMMAND', `choice must be 0..${secret.options.length - 1}`);
    // Each part by a different able voice where possible (solo: one player answers all, DRAFT).
    if (!S.boss.soloMode && S.riddle.answeredIds.includes(pid) && ableOthersWhoHaveNotAnswered(pid).length > 0) {
      return fail('SAME_VOICE_NOT_ALLOWED', 'another able player must voice this part');
    }
    const part = S.riddle.parts[current - 1];
    if (cmd.choice === secret.answerIndex) {
      part.status = 'SOLVED';
      part.solvedBy = pid;
      part.solvedAt = S.vt;
      part.solvedChoice = cmd.choice;
      if (!S.riddle.answeredIds.includes(pid)) S.riddle.answeredIds.push(pid);
      const next = S.riddle.parts[current];
      if (next) next.status = 'OPEN';
      log('riddle-part-solved', { playerId: pid, part: current, solvedParts: solvedParts() });
      return ok({
        part: current,
        accepted: true,
        petrified: false,
        solvedParts: solvedParts(),
        nextPart: next ? next.part : null,
        riddleComplete: isRiddleSolved(),
      });
    }
    part.wrongBy.push(pid);
    S.riddle.wrongAttempts += 1;
    log('riddle-part-failed', { playerId: pid, part: current, wrongAttempts: S.riddle.wrongAttempts });
    petrify(p, current);
    return ok({ part: current, accepted: false, petrified: true, solvedParts: solvedParts(), nextPart: current });
  }

  function startBlessHold(pid, p, cmd) {
    if (phase() !== 'R3') return fail('WRONG_PHASE', 'Bless is performed in R3');
    if (isBossDone()) return fail('ALREADY_COMPLETED', 'the toll is already paid');
    if (typeof cmd.targetId !== 'string' || !cmd.targetId.trim()) return fail('INVALID_COMMAND', 'targetId required');
    const target = player(cmd.targetId.trim());
    if (!target) return fail('UNKNOWN_PLAYER', `unknown player ${cmd.targetId}`);
    if (target.id === pid) return fail('CANNOT_BLESS_SELF', 'a stone player cannot bless themselves');
    if (!target.stone) return fail('NOT_STONE', 'that player is not turned to stone');
    if (p.nodeId !== target.nodeId) return fail('WRONG_NODE', 'stand at the stone player\'s node to bless them');
    if (actorBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
    for (const h of S.holds.values()) {
      if (h.kind === 'troll-bless' && h.targetId === target.id) return fail('BLESS_IN_PROGRESS', 'that player is already being blessed');
    }
    const stone = findCarriedItem(pid, 'BLESS_STONE', cmd.itemId);
    if (!stone) return fail('ITEM_NOT_CARRIED', 'you must carry a bless stone (h9-bless-stone)');
    if (stone.spent || stone.uses < 1) return fail('ITEM_SPENT', 'that bless stone is spent');

    const channelId = `hold-${++S.holdN}`;
    const completeAt = S.vt + BLESS_DURATION_MS;
    const ch = {
      id: channelId,
      kind: 'troll-bless',
      playerId: pid,
      targetId: target.id,
      itemId: stone.id,
      typeId: stone.typeId,
      nodeId: p.nodeId,
      startedAt: S.vt,
      completeAt,
      leaseExpiresAt: S.vt + HOLD_LEASE_MS, // renewed by holdAck; no ack = expires
      holdAcknowledgedAt: S.vt,
      stopGeneration: S.stopGeneration,
    };
    S.holds.set(pid, ch);
    log('troll-bless-hold-started', { channelId, playerId: pid, targetId: target.id, nodeId: p.nodeId, completeAt });
    return ok({ channelId, targetId: target.id, nodeId: p.nodeId, itemId: stone.id, completeAt, leaseExpiresAt: ch.leaseExpiresAt });
  }

  function completeBlessHold(pid, ch, commandId) {
    const p = player(pid);
    const target = player(ch.targetId);
    const item = S.items.get(ch.itemId);
    const itemOk = Boolean(item && item.state === 'CARRIED' && item.carriedBy === pid);
    if (!p || !target || !target.stone || target.nodeId !== p.nodeId || !itemOk) {
      cancelHold(pid, 'interrupted');
      return fail('HOLD_INTERRUPTED', 'bless hold was interrupted');
    }
    S.holds.delete(pid);
    target.stone = false;
    target.stoneAt = null;
    syncBrainPlayers();
    log('stone-freed', { channelId: ch.id, playerId: pid, targetId: target.id, commandId, nodeId: p.nodeId });
    return ok({ completed: true, targetId: target.id, nodeId: p.nodeId });
  }

  // ---- circuit
  function startCircuitHold(pid, p) {
    if (phase() !== 'R3') return fail('WRONG_PHASE', 'the 5th circuit is powered in R3');
    if (isBossDone()) return fail('ALREADY_COMPLETED', 'the toll is already paid');
    if (S.boss.circuitPowered) return fail('CIRCUIT_ALREADY_POWERED', 'the 5th circuit is already powered');
    if (actorBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
    for (const h of S.holds.values()) {
      if (h.kind === 'troll-circuit') return fail('CIRCUIT_IN_PROGRESS', 'another player is already powering the circuit');
    }
    if (p.nodeId !== CIRCUIT_NODE) return fail('WRONG_NODE', `move to ${CIRCUIT_NODE} to power the 5th circuit`);

    const channelId = `hold-${++S.holdN}`;
    const completeAt = S.vt + CIRCUIT_DURATION_MS;
    const ch = {
      id: channelId,
      kind: 'troll-circuit',
      playerId: pid,
      itemId: null,
      typeId: null,
      nodeId: CIRCUIT_NODE,
      startedAt: S.vt,
      completeAt,
      leaseExpiresAt: S.vt + HOLD_LEASE_MS, // renewed by holdAck; no ack = expires
      holdAcknowledgedAt: S.vt,
      stopGeneration: S.stopGeneration,
    };
    S.holds.set(pid, ch);
    S.circuitDrawAt = S.vt + GNOME_DRAW_DELAY_MS;
    noteNoise(CIRCUIT_NODE, { realOrFake: 'real', sourcePlayerId: pid, radius: CIRCUIT_NOISE_RADIUS_M });
    log('troll-circuit-hold-started', { channelId, playerId: pid, nodeId: CIRCUIT_NODE, completeAt, noiseRadiusM: CIRCUIT_NOISE_RADIUS_M });
    return ok({
      channelId,
      nodeId: CIRCUIT_NODE,
      completeAt,
      leaseExpiresAt: ch.leaseExpiresAt,
      circuitsPowered: CIRCUITS_PRE_POWERED,
      circuitsRequired: CIRCUITS_REQUIRED,
    });
  }

  function completeCircuitHold(pid, ch, commandId) {
    const p = player(pid);
    if (!p || p.nodeId !== CIRCUIT_NODE) {
      cancelHold(pid, 'interrupted');
      return fail('HOLD_INTERRUPTED', 'circuit hold was interrupted');
    }
    S.holds.delete(pid);
    S.circuitDrawAt = null;
    S.boss.circuitPowered = true;
    S.boss.circuitPoweredBy = pid;
    S.boss.circuitPoweredAt = S.vt;
    noteNoise(CIRCUIT_NODE, { realOrFake: 'real', sourcePlayerId: pid, radius: CIRCUIT_NOISE_RADIUS_M });
    log('troll-circuit-powered', { channelId: ch.id, playerId: pid, commandId, nodeId: CIRCUIT_NODE });
    return ok({
      completed: true,
      nodeId: CIRCUIT_NODE,
      circuitsPowered: CIRCUITS_REQUIRED,
      circuitsRequired: CIRCUITS_REQUIRED,
      tollReady: isTollReady(),
    });
  }

  // ---- toll (bridge crossing + ward)
  function startCrossingHold(pid, p) {
    if (phase() !== 'R3') return fail('WRONG_PHASE', 'the bridge is crossed in R3');
    if (isBossDone()) return fail('ALREADY_COMPLETED', 'the toll is already paid');
    if (!isRiddleSolved()) return fail('RIDDLE_INCOMPLETE', 'answer all 3 riddle parts first');
    if (!S.boss.circuitPowered) return fail('CIRCUIT_UNPOWERED', `power the 5th circuit at ${CIRCUIT_NODE} first`);
    if (actorBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
    for (const h of S.holds.values()) {
      if (h.kind === 'troll-crossing') return fail('CROSSING_IN_PROGRESS', 'another player is already crossing');
    }
    if (p.nodeId !== BRIDGE_NODE) return fail('WRONG_NODE', `move to ${BRIDGE_NODE} to cross the bridge door`);

    const channelId = `hold-${++S.holdN}`;
    const completeAt = S.vt + BRIDGE_DURATION_MS;
    const ch = {
      id: channelId,
      kind: 'troll-crossing',
      playerId: pid,
      itemId: null,
      typeId: null,
      nodeId: BRIDGE_NODE,
      startedAt: S.vt,
      completeAt,
      leaseExpiresAt: S.vt + HOLD_LEASE_MS, // renewed by holdAck; no ack = expires
      holdAcknowledgedAt: S.vt,
      stopGeneration: S.stopGeneration,
    };
    S.holds.set(pid, ch);
    S.boss.crossingMs = 0;
    noteNoise(BRIDGE_NODE, { realOrFake: 'real', sourcePlayerId: pid });
    log('troll-crossing-hold-started', { channelId, playerId: pid, nodeId: BRIDGE_NODE, soloMode: S.boss.soloMode });
    const { ward } = getCrossing();
    return ok({
      channelId,
      nodeId: BRIDGE_NODE,
      completeAt,
      leaseExpiresAt: ch.leaseExpiresAt,
      wardRequired: !S.boss.soloMode,
      wardHolderId: ward ? ward.playerId : null,
      directorWitness: S.boss.soloMode,
      crossingMs: S.boss.crossingMs,
      bridgeDurationMs: BRIDGE_DURATION_MS,
    });
  }

  function startWardHold(pid, p) {
    if (phase() !== 'R3') return fail('WRONG_PHASE', 'the Ward is held in R3');
    if (isBossDone()) return fail('ALREADY_COMPLETED', 'the toll is already paid');
    if (S.boss.soloMode) return fail('SOLO_NO_WARD_NEEDED', 'solo: the Director witnesses the crossing, no Ward needed');
    if (!isTollReady()) return fail('TOLL_NOT_READY', 'answer the riddle and power the 5th circuit first');
    if (actorBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
    for (const h of S.holds.values()) {
      if (h.kind === 'troll-ward') return fail('SLOT_OCCUPIED', 'the Ward is already held');
    }
    if (p.nodeId !== WARD_NODE) return fail('WRONG_NODE', `move to ${WARD_NODE} to hold the Ward`);

    const channelId = `hold-${++S.holdN}`;
    const completeAt = S.vt + BRIDGE_DURATION_MS;
    const ch = {
      id: channelId,
      kind: 'troll-ward',
      playerId: pid,
      itemId: null,
      typeId: null,
      nodeId: WARD_NODE,
      startedAt: S.vt,
      completeAt,
      leaseExpiresAt: S.vt + HOLD_LEASE_MS, // renewed by holdAck; no ack = expires
      holdAcknowledgedAt: S.vt,
      stopGeneration: S.stopGeneration,
    };
    S.holds.set(pid, ch);
    noteNoise(WARD_NODE, { realOrFake: 'real', sourcePlayerId: pid });
    log('troll-ward-hold-started', { channelId, playerId: pid, nodeId: WARD_NODE });
    const { crossing } = getCrossing();
    return ok({
      channelId,
      nodeId: WARD_NODE,
      completeAt,
      leaseExpiresAt: ch.leaseExpiresAt,
      crossingHolderId: crossing ? crossing.playerId : null,
      crossingMs: S.boss.crossingMs,
    });
  }

  function completeCrossing(pid, ch, commandId) {
    const p = player(pid);
    if (!p || p.nodeId !== BRIDGE_NODE || !isTollReady()) {
      cancelHold(pid, 'interrupted');
      return fail('HOLD_INTERRUPTED', 'crossing hold was interrupted');
    }
    const c = getCrossing();
    // Full 2s of valid overlap already earned = paid, even if the Ward's lease lapsed right at the end.
    if (S.boss.crossingMs < BRIDGE_DURATION_MS) {
      if (!c.active) {
        return fail('WARD_REQUIRED', `a different living player must hold the Ward at ${WARD_NODE} while you cross`);
      }
      return fail('HOLD_TOO_SHORT', '2 seconds of crossing with the Ward held required');
    }
    const wardHolderId = c.ward && !S.boss.soloMode ? c.ward.playerId : null;
    S.holds.delete(pid);
    if (wardHolderId) S.holds.delete(wardHolderId);
    S.boss.tollPaid = true;
    S.boss.tollPaidBy = pid;
    S.boss.tollPaidAt = S.vt;
    S.boss.outcome = TOLL_PAID_OUTCOME;
    S.boss.completedAt = S.vt;
    noteNoise(BRIDGE_NODE, { realOrFake: 'real', loud: true, radius: null, sourcePlayerId: pid });
    log('troll-toll-paid', {
      channelId: ch.id,
      playerId: pid,
      commandId,
      wardHolderId,
      directorWitness: S.boss.soloMode,
      outcome: TOLL_PAID_OUTCOME,
    });
    return ok({
      completed: true,
      outcome: TOLL_PAID_OUTCOME,
      nodeId: BRIDGE_NODE,
      wardHolderId,
      directorWitness: S.boss.soloMode,
    });
  }

  function runCommand(pid, cmd) {
    const p = player(pid);
    const ph = phase();
    const isHost = pid === S.host;
    // Stone players can only allStop / cancel / trackingState / cancelRevive.
    const needAct = () => {
      if (p.downed) return fail('PLAYER_DOWNED', 'you are down');
      if (p.stone) return fail('PLAYER_STONE', 'you are turned to stone; a teammate must bless you');
      return null;
    };

    switch (cmd.type) {
      case 'allStop': {
        return doAllStop(pid);
      }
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
        // Roster may have changed while stopped: re-evaluate solo eligibility and the loss rules.
        recomputeSolo('resume');
        validateChannels();
        checkLose();
        return ok({ stopGeneration: S.stopGeneration });
      }
      case 'trackingState': {
        return applyTrackingState(p, cmd.state);
      }
      case 'begin': {
        if (!isHost) return fail('NOT_HOST', 'only the host can begin');
        if (ph !== 'LOBBY') return fail('WRONG_PHASE', `cannot begin from ${ph}`);
        if (S.players.size < MIN_PLAYERS) return fail('NOT_ENOUGH_PLAYERS', `need at least ${MIN_PLAYERS} player`);
        const soloMode = S.players.size <= 1;
        const bossHpMax = soloMode ? BOSS_HP_SOLO : BOSS_HP_PARTY;
        S.boss.soloMode = soloMode;
        S.boss.maxHp = bossHpMax;
        S.boss.hp = bossHpMax;
        S.camp = CAMP.createCampaign(DEFINITION_ID, 'PROGRESSIVE', {
          runId: `troll-${S.opts.roomId}-${S.opts.seed}`,
          hostActorId: S.host,
          layoutId: S.opts.roomId,
          partyAtStart: playersSorted().map((x) => x.id),
          seed: S.opts.seed,
          now: S.real,
        });
        log('begin', { scenarioId: SCENARIO_ID, players: S.players.size, bossHpMax, soloMode });
        return ok({ phase: phase(), bossHpMax, soloMode });
      }
      case 'start': {
        if (!isHost) return fail('NOT_HOST', 'only the host can start the haunt');
        if (ph !== 'PREP') return fail('WRONG_PHASE', `cannot start from ${ph}`);
        if (S.found.length < PREP_FOUND_MIN) {
          return fail('PREP_NOT_READY', `find at least ${PREP_FOUND_MIN} item first`);
        }
        S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep.PREP, { ready: true }, S.real);
        spawnR1Gnomes();
        syncBrainPlayers();
        log('start', {});
        return ok({ phase: phase() });
      }
      case 'skipBreather': {
        if (!isHost) return fail('NOT_HOST', 'only the host can skip the breather');
        if (ph !== 'BREATHER_1' && ph !== 'BREATHER_2') return fail('WRONG_PHASE', `no breather active in ${ph}`);
        endBreather('host-skip');
        return ok({ phase: phase() });
      }
      case 'move': {
        const d = needAct(); if (d) return d;
        if (ph === 'LOBBY') return fail('NOT_STARTED', 'the host has not begun the haunt');
        if (TERMINAL.includes(ph)) return fail('HAUNT_OVER', `the haunt is ${ph}`);
        if (!MOVING.includes(ph)) return fail('WRONG_PHASE', `cannot move during ${ph}`);
        if (typeof cmd.toNodeId !== 'string' || !cmd.toNodeId.trim()) return fail('INVALID_COMMAND', 'toNodeId required');
        const target = S.graph.get(cmd.toNodeId.trim());
        if (!target) return fail('UNKNOWN_NODE', `node ${cmd.toNodeId} does not exist`);
        if (target.forbidden) return fail('FORBIDDEN_NODE', `${target.id} is ${target.tags.join('/')}`);
        const from = S.graph.get(p.nodeId);
        if (!from.connections.includes(target.id)) {
          return fail('NOT_ADJACENT', `${target.id} is not connected to ${p.nodeId}`);
        }
        cancelHold(pid, 'bearer-moved');
        p.nodeId = target.id;
        syncBrainPlayers();
        noteNoise(target.id, { realOrFake: 'real', sourcePlayerId: pid });
        log('player-moved', { playerId: pid, nodeId: target.id });
        return ok({ nodeId: target.id, hp: p.hp });
      }
      case 'pickupItem': {
        const d = needAct(); if (d) return d;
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
        if (!S.found.includes(item.id)) S.found.push(item.id);
        log('item-picked-up', { playerId: pid, itemId: item.id, typeId: item.typeId, foundCount: S.found.length });
        return ok({ itemId: item.id, typeId: item.typeId });
      }
      case 'dropItem': {
        const d = needAct(); if (d) return d;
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
      case 'answerRiddle': {
        const d = needAct(); if (d) return d;
        return runAnswerRiddle(pid, p, cmd);
      }
      case 'blessStone': {
        const d = needAct(); if (d) return d;
        return startBlessHold(pid, p, cmd);
      }
      case 'finishBlessStone': {
        const d = needAct(); if (d) return d;
        if (ph !== 'R3') return fail('WRONG_PHASE', 'Bless is performed in R3');
        const ch = S.holds.get(pid);
        if (!ch || ch.kind !== 'troll-bless') return fail('NO_ACTIVE_HOLD', 'no active bless hold');
        if (cmd.channelId !== ch.id) return fail('STALE_CHANNEL', 'confirmation belongs to another hold');
        if (S.vt < ch.completeAt) return fail('HOLD_TOO_SHORT', '2 seconds of continuous bless hold required');
        return completeBlessHold(pid, ch, cmd.commandId);
      }
      case 'beginTrollCircuit': {
        const d = needAct(); if (d) return d;
        return startCircuitHold(pid, p);
      }
      case 'finishTrollCircuit': {
        const d = needAct(); if (d) return d;
        if (ph !== 'R3') return fail('WRONG_PHASE', 'the 5th circuit is powered in R3');
        const ch = S.holds.get(pid);
        if (!ch || ch.kind !== 'troll-circuit') return fail('NO_ACTIVE_HOLD', 'no active circuit hold');
        if (cmd.channelId !== ch.id) return fail('STALE_CHANNEL', 'confirmation belongs to another hold');
        if (S.vt < ch.completeAt) return fail('HOLD_TOO_SHORT', '3 seconds of continuous circuit hold required');
        return completeCircuitHold(pid, ch, cmd.commandId);
      }
      case 'beginTrollCrossing': {
        const d = needAct(); if (d) return d;
        return startCrossingHold(pid, p);
      }
      case 'beginTrollWard': {
        const d = needAct(); if (d) return d;
        return startWardHold(pid, p);
      }
      case 'finishTrollCrossing': {
        const d = needAct(); if (d) return d;
        if (ph !== 'R3') return fail('WRONG_PHASE', 'the bridge is crossed in R3');
        if (isBossDone()) return fail('ALREADY_COMPLETED', 'the toll is already paid');
        const ch = S.holds.get(pid);
        if (!ch || ch.kind !== 'troll-crossing') return fail('NO_ACTIVE_HOLD', 'no active crossing hold');
        if (cmd.channelId !== ch.id) return fail('STALE_CHANNEL', 'confirmation belongs to another hold');
        return completeCrossing(pid, ch, cmd.commandId);
      }
      case 'holdAck': {
        const d = needAct(); if (d) return d;
        const ch = S.holds.get(pid);
        if (!ch) return fail('NO_ACTIVE_HOLD', 'no active hold to acknowledge');
        if (cmd.channelId !== ch.id) return fail('STALE_CHANNEL', 'heartbeat belongs to another hold');
        if (ch.stopGeneration !== S.stopGeneration) {
          cancelHold(pid, 'stop-generation');
          return fail('STALE_GENERATION', 'hold belongs to an older stop generation');
        }
        const expiresAt = Math.max(ch.leaseExpiresAt, S.vt + HOLD_LEASE_MS);
        return renewLease(ch, cmd.commandId, S.vt, expiresAt, { channelId: ch.id, kind: ch.kind });
      }
      case 'cancel': {
        const ch = S.holds.get(pid);
        if (!ch) return ok({ cancelled: false, alreadyStopped: S.stopped });
        if (cmd.channelId !== undefined && cmd.channelId !== ch.id) return fail('STALE_CHANNEL', 'cancel belongs to another hold');
        cancelHold(pid, 'cancel');
        return ok({ cancelled: true, channelId: ch.id, kind: ch.kind });
      }
      case 'sidestep': {
        const d = needAct(); if (d) return d;
        return runSidestep(pid);
      }
      case 'strike': {
        const d = needAct(); if (d) return d;
        if (typeof cmd.targetId !== 'string' || !cmd.targetId.trim()) return fail('INVALID_COMMAND', 'targetId required');
        const tid = cmd.targetId.trim();

        if (tid === 'troll') {
          if (ph !== 'R2' && ph !== 'R3') return fail('WRONG_PHASE', 'the troll can only be struck in R2/R3');
          if (hops(p.nodeId, S.cur.getNodeId()) > CFG.STRIKE_RANGE_HOPS) return fail('OUT_OF_RANGE', 'too far from the troll');
          if (S.vt - (S.strikeAt[pid] === undefined ? -Infinity : S.strikeAt[pid]) < CFG.STRIKE_COOLDOWN_MS) {
            return fail('COOLDOWN', 'strike is cooling down');
          }
          S.strikeAt[pid] = S.vt;
          const { damageCounted, stunned, suppressedNow } = applyTrollDamage(pid, force(S, CFG.STRIKE_DAMAGE), 'strike-troll');
          log('troll-struck', { playerId: pid, damage: force(S, CFG.STRIKE_DAMAGE), stunned, suppressed: isSuppressed(), suppressedNow });
          return ok({
            targetId: 'troll',
            damage: force(S, CFG.STRIKE_DAMAGE),
            damageCounted,
            hpVestigial: true,
            stunned,
            suppressed: isSuppressed(),
            suppressedNow,
            suppressionWindowDamage: currentSuppressionDamage(),
            trollState: S.cur.getCreatureState(),
          });
        }

        const pool = activeEnemies();
        const target = pool.find((e) => e.id === tid);
        if (!target) return fail('NOT_IN_WAVE', 'that target is not active right now');
        if (target.status === 'DEAD') return fail('TARGET_DEAD', 'that target is already dead');
        if (hops(p.nodeId, target.nodeId) > CFG.STRIKE_RANGE_HOPS) return fail('OUT_OF_RANGE', 'too far from the target');
        if (S.vt - (S.strikeAt[pid] === undefined ? -Infinity : S.strikeAt[pid]) < CFG.STRIKE_COOLDOWN_MS) {
          return fail('COOLDOWN', 'strike is cooling down');
        }
        S.strikeAt[pid] = S.vt;
        // A stumbled gnome (just dodged) is exposed: backstab kills it in 1 hit; otherwise 2 hits.
        const exposed = S.vt < (target.stumbledUntil || 0);
        const dmg = exposed ? force(S, CFG.GNOME_BACKSTAB_DAMAGE) : force(S, CFG.STRIKE_DAMAGE);
        target.health = Math.max(0, target.health - dmg);
        if (target.health === 0) target.status = 'DEAD';
        log('enemy-struck', {
          playerId: pid,
          targetId: target.id,
          kind: target.kind,
          damage: dmg,
          backstab: exposed,
          remainingHealth: target.health,
          dead: target.status === 'DEAD',
        });
        if (target.status === 'DEAD') {
          for (const a of S.attacks.filter((x) => x.creatureId === target.id)) dropAttack(a, 'enemy-dead');
        }
        return ok({
          targetId: target.id,
          damage: dmg,
          backstab: exposed,
          remainingHealth: target.health,
          dead: target.status === 'DEAD',
        });
      }
      case 'hitTroll': {
        const d = needAct(); if (d) return d;
        const amount = cmd.amount === undefined ? CFG.STRIKE_DAMAGE : cmd.amount;
        if (!Number.isInteger(amount) || amount < 1 || amount > 200) return fail('INVALID_COMMAND', 'amount 1..200 required');
        if (ph !== 'R2' && ph !== 'R3') return fail('WRONG_PHASE', 'the troll can only be struck in R2/R3');
        if (hops(p.nodeId, S.cur.getNodeId()) > HIT_RANGE_HOPS) return fail('OUT_OF_RANGE', 'too far from the troll');
        const { damageCounted, stunned, suppressedNow } = applyTrollDamage(pid, amount, 'hit-troll');
        log('troll-hit', { playerId: pid, amount, stunned, suppressed: isSuppressed(), suppressedNow });
        return ok({
          amount,
          damageCounted,
          hpVestigial: true,
          stunned,
          suppressed: isSuppressed(),
          suppressedNow,
          suppressionWindowDamage: currentSuppressionDamage(),
          trollState: S.cur.getCreatureState(),
        });
      }
      case 'revive': {
        const d = needAct(); if (d) return d;
        const target = player(cmd.targetId);
        if (!PLAY.includes(ph)) return fail('WRONG_PHASE', 'no revives outside a round');
        if (!target || !target.downed) return fail('NOT_DOWNED', 'target is not down');
        if (p.nodeId !== target.nodeId) return fail('WRONG_NODE', 'reach the downed player first');
        if (target.id === pid) return fail('CANNOT_REVIVE_SELF', 'you cannot revive yourself');
        if (actorBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
        S.revives.push({ reviverId: pid, targetId: target.id, startedAt: S.vt, completeAt: S.vt + REVIVE_MS });
        log('revive-started', { reviverId: pid, targetId: target.id, completeAt: S.vt + REVIVE_MS });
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

  function dispatch(pid, cmd, real) {
    if (Number.isFinite(real)) advanceTo(real);
    const bad = envelope(pid, cmd);
    if (bad) return bad;
    const key = `${pid}:${cmd.commandId}`;
    if (S.seen.has(key)) {
      return Object.assign({}, clone(S.seen.get(key)), { replayed: true });
    }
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
      stone: false,
      stoneAt: null,
      thawAt: null,
      connected: true,
      goneMs: 0,
      trackingState: 'tracking',
      trackingLostAtVt: null,
      trackingImmune: false,
    });
    if (!S.host) S.host = id;
    const lobbyMax = S.players.size <= 1 ? BOSS_HP_SOLO : BOSS_HP_PARTY;
    S.boss.maxHp = lobbyMax;
    S.boss.hp = lobbyMax;
    S.boss.soloMode = S.players.size <= 1;
    syncBrainPlayers();
    return ok({ playerId: id, nodeId: 'hall' });
  }

  function setConnected(pid, connected, real) {
    if (Number.isFinite(real)) advanceTo(real);
    const p = player(pid);
    if (!p) return fail('UNKNOWN_PLAYER', `unknown player ${pid}`);
    p.connected = !!connected;
    if (!p.connected) {
      // A revive on a target who drops is void whatever else (host pause) happens.
      const before = S.revives.length;
      S.revives = S.revives.filter((r) => r.targetId !== pid);
      if (S.revives.length !== before) log('revive-cancelled', { targetId: pid, reason: 'target-disconnected' });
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
      S.hostPaused = true;
      log('host-paused', { playerId: pid });
    } else {
      cancelPlayerChannels(pid, 'disconnected');
      if (!S.hostPaused) validateChannels();
    }
    syncBrainPlayers();
    log(p.connected ? 'reconnected' : 'disconnected', { playerId: pid });
    return ok({ playerId: pid, connected: p.connected });
  }

  // Roster shrink to ONE player converts to solo (sequential riddle, Ward waived). Evaluated against
  // the PRE-STOP campaign so an ALL-STOP latch can not hide a live haunt from this check.
  function recomputeSolo(reason) {
    const lc = logicalCamp();
    if (!S.boss.soloMode && lc && !TERMINAL.includes(lc.phase) && S.players.size === 1) {
      S.boss.soloMode = true;
      log('solo-promoted', { reason });
      return true;
    }
    return false;
  }

  function expireSeat(pid, real) {
    return expireSeats([pid], real);
  }

  // The host decides which reservations are due. Settle the whole group at one clock
  // instant so a departing player can never become an interim host or solo survivor.
  function expireSeats(ids, real) {
    const due = new Set(Array.isArray(ids) ? ids : []);
    const expired = new Set(playersSorted().filter((p) => !p.connected && due.has(p.id)).map((p) => p.id));
    if (Number.isFinite(real)) {
      if (expired.size) expiryBatch = { at: null };
      try { advanceTo(real); } finally { expiryBatch = null; }
    }
    if (!expired.size) return { ok: false, expired: false };

    // Return each carried item to its owner's last node before removing any seats.
    for (const item of S.items.values()) {
      if (item.state === 'CARRIED' && expired.has(item.carriedBy)) {
        item.nodeId = player(item.carriedBy).nodeId;
        item.state = 'STAGED';
        item.carriedBy = null;
      }
    }
    for (const pid of expired) {
      cancelHold(pid, 'seat-expired');
      S.players.delete(pid);
    }
    // A retained Bless actor may be frozen, so ordinary channel validation can be paused.
    for (const [pid, ch] of S.holds) {
      if (expired.has(ch.targetId)) cancelHold(pid, 'target-invalid');
    }
    S.revives = S.revives.filter((r) => !expired.has(r.reviverId) && !expired.has(r.targetId));
    for (const a of S.attacks.slice()) {
      if (expired.has(a.targetId)) dropAttack(a, 'seat-expired');
    }
    // Keep solved parts, but only retained voices count toward the next answer.
    S.riddle.answeredIds = S.riddle.answeredIds.filter((id) => !expired.has(id));
    syncBrainPlayers();

    // Roster shrink to ONE player converts to solo (sequential riddle, Ward waived) so the
    // lone survivor is never soft-locked waiting for a second voice.
    const remaining = playersSorted();
    recomputeSolo('roster-shrink');
    for (let i = 0; i < expired.size; i += 1) log('seat-expired', { remainingPlayers: remaining.length });

    let promotedHost = null;
    let hostResumed = false;
    if (expired.has(S.host)) {
      const previousHost = S.host;
      const nextConnected = remaining.find((x) => x.connected) || null;
      const nextAny = nextConnected || remaining[0] || null;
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
          hostResumed = false;
          if (!wasPaused) cancelChannels('host-disconnected');
        }
        log('host-promoted', { previousHost, newHost: S.host, reason: 'host-seat-expired' });
      } else {
        if (S.hostPaused) {
          S.hostPaused = false;
          hostResumed = true;
        }
        cancelChannels('host-expired');
        log('host-expired', { previousHost });
      }
    }
    if (!S.hostPaused) validateChannels();
    if (!S.stopped && S.players.size > 0) checkLose();
    return { ok: true, expired: true, promotedHost, hostResumed };
  }

  // ------------------------------------------------------------ snapshot (strict: no unanswered riddle answers)
  function circuitView() {
    const holder = Array.from(S.holds.values()).find((h) => h.kind === 'troll-circuit') || null;
    return {
      nodeId: CIRCUIT_NODE,
      durationMs: CIRCUIT_DURATION_MS,
      powered: S.boss.circuitPowered,
      poweredBy: S.boss.circuitPoweredBy,
      holderId: holder ? holder.playerId : null,
      circuitsPowered: S.boss.circuitPowered ? CIRCUITS_REQUIRED : CIRCUITS_PRE_POWERED, // circuits 1-4 count as powered
      circuitsRequired: CIRCUITS_REQUIRED,
      noiseRadiusM: CIRCUIT_NOISE_RADIUS_M,
    };
  }

  function tollView() {
    const c = getCrossing();
    return {
      ready: isTollReady(),
      bridgeNodeId: BRIDGE_NODE,
      wardNodeId: WARD_NODE,
      bridgeDurationMs: BRIDGE_DURATION_MS,
      crossingMs: S.boss.crossingMs,
      crossingHolderId: c.crossing ? c.crossing.playerId : null,
      wardHolderId: c.ward ? c.ward.playerId : null,
      wardRequired: !S.boss.soloMode,
      wardActive: c.wardOk,
      crossingActive: c.active,
      paused: Boolean(c.crossingOk && !S.boss.soloMode && !c.wardOk && S.boss.crossingMs > 0),
      paid: S.boss.tollPaid,
    };
  }

  function getSnapshot(pid) {
    const ph = phase();
    const me = player(pid);
    const myHold = me ? S.holds.get(me.id) || null : null;
    const bState = S.cur.getState();

    const players = playersSorted().map((p) => ({
      id: p.id,
      name: p.name,
      nodeId: p.nodeId,
      hp: p.hp,
      sanity: p.sanity,
      downed: p.downed,
      stone: p.stone,
      connected: p.connected,
      trackingState: p.trackingState,
      trackingImmune: p.trackingImmune,
      inventory: inventoryOf(p.id),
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
    const troll = {
      species: 'jotunn-troll',
      nodeId: bState.nodeId,
      state: bState.state,
      frozen: S.stopped || S.hostPaused || !isPlay(S) || suppressed || ph === 'R1',
      lastKnown: bState.lastKnown ? { nodeId: bState.lastKnown.nodeId, realOrFake: bState.lastKnown.realOrFake } : null,
    };

    const riddleView = {
      nodeId: RIDDLE_NODE,
      totalParts: RIDDLE_PARTS,
      solvedParts: solvedParts(),
      currentPart: currentPartNo(),
      complete: isRiddleSolved(),
      wrongAttempts: S.riddle.wrongAttempts,
      sequentialSolo: S.boss.soloMode,
      parts: S.riddle.parts.map(riddlePartView),
      // The riddle set id is only disclosed once the riddle is fully answered.
      setId: isRiddleSolved() ? S.riddleSecret.setId : null,
    };

    const trollStatus = {
      hp: S.boss.hp,
      maxHp: S.boss.maxHp,
      hpVestigial: true,
      suppressed,
      suppressedRemainingMs: suppressed ? Math.max(0, S.boss.suppressedUntil - S.vt) : 0,
      suppressionWindowDamage: currentSuppressionDamage(),
      suppressionThreshold: SUPPRESS_DAMAGE,
      soloMode: S.boss.soloMode,
      minPlayers: MIN_PLAYERS,
      riddle: riddleView,
      stoneIds: stonePlayers().map((x) => x.id),
      soloThaw: {
        delayMs: SOLO_STONE_THAW_MS,
        used: S.boss.soloThawUsed,
        remainingMs: (() => {
          const t = stonePlayers().find((x) => x.thawAt !== null && x.thawAt !== undefined);
          return t ? Math.max(0, t.thawAt - S.vt) : null;
        })(),
      },
      stoneCount: stonePlayers().length,
      circuit: circuitView(),
      toll: tollView(),
      riddleNodeId: RIDDLE_NODE,
      circuitNodeId: CIRCUIT_NODE,
      wardNodeId: WARD_NODE,
      bridgeNodeId: BRIDGE_NODE,
      outcome: S.boss.outcome,
    };

    const enemies = activeEnemies().map((e) => ({
      id: e.id,
      kind: e.kind,
      nodeId: e.nodeId,
      health: e.health,
      alive: e.status === 'ALIVE',
      crouched: Boolean(e.crouched),
      harass: Boolean(e.harass),
      stumbledUntil: e.stumbledUntil || 0,
    }));

    const waveView = (activeLogicalPhase() === 'R2' && S.gnomeWaves)
      ? {
          index: Math.min(S.gnomeWaves.currentWaveIndex + 1, S.gnomeWaves.waves.length),
          total: S.gnomeWaves.waves.length,
          remainingAlive: enemies.filter((e) => e.alive).length,
        }
      : null;

    const strikeTargets = [];
    if (me && !me.downed && !me.stone && PLAY.includes(ph)) {
      for (const e of enemies) {
        if (e.alive && hops(me.nodeId, e.nodeId) <= CFG.STRIKE_RANGE_HOPS) strikeTargets.push(e.id);
      }
      if ((ph === 'R2' || ph === 'R3') && !suppressed && hops(me.nodeId, bState.nodeId) <= HIT_RANGE_HOPS) {
        strikeTargets.push('troll');
      }
    }

    return {
      type: 'snapshot',
      scenarioId: SCENARIO_ID,
      at: S.vt,
      stopGeneration: S.stopGeneration,
      round: {
        id: 'TROLL',
        scenarioId: SCENARIO_ID,
        state: ph,
        complete: TERMINAL.includes(ph) && ph !== 'STOPPED',
      },
      stop: {
        stopped: S.stopped,
        generation: S.stopGeneration,
        stoppedAt: S.stoppedAt,
        stoppedBy: S.stoppedBy,
      },
      you: me ? {
        id: me.id,
        name: me.name,
        nodeId: me.nodeId,
        hp: me.hp,
        sanity: me.sanity,
        downed: me.downed,
        stone: me.stone,
        thawRemainingMs: me.stone && me.thawAt !== null && me.thawAt !== undefined ? Math.max(0, me.thawAt - S.vt) : null,
        connected: me.connected,
        trackingState: me.trackingState,
        trackingImmune: me.trackingImmune,
        inventory: inventoryOf(me.id),
        hold: myHold ? {
          id: myHold.id,
          kind: myHold.kind,
          itemId: myHold.itemId,
          targetId: myHold.targetId || null,
          nodeId: myHold.nodeId,
          startedAt: myHold.startedAt,
          completeAt: myHold.completeAt,
          leaseExpiresAt: myHold.leaseExpiresAt,
          remainingMs: myHold.kind === 'troll-crossing'
            ? Math.max(0, BRIDGE_DURATION_MS - S.boss.crossingMs)
            : Math.max(0, myHold.completeAt - S.vt),
        } : null,
      } : null,
      players,
      items,
      nodes,
      troll,
      creature: clone(troll),
      haunt: {
        scenarioId: SCENARIO_ID,
        phase: ph,
        host: S.host,
        hostPaused: S.hostPaused,
        pauseReason: S.hostPaused ? 'host-disconnected' : null,
        prep: { found: S.found.length, need: PREP_FOUND_MIN, foundIds: S.found.slice() },
        troll: trollStatus,
        boss: clone(trollStatus),
        wave: waveView,
        breather: ph.startsWith('BREATHER') ? { remainingMs: Math.max(0, BREATHER_MS - S.breatherElapsed) } : null,
        holds: Array.from(S.holds.values()).map((h) => ({
          id: h.id,
          kind: h.kind,
          playerId: h.playerId,
          targetId: h.targetId || null,
          itemId: h.itemId,
          nodeId: h.nodeId,
          startedAt: h.startedAt,
          completeAt: h.completeAt,
          leaseExpiresAt: h.leaseExpiresAt,
          remainingMs: h.kind === 'troll-crossing'
            ? Math.max(0, BRIDGE_DURATION_MS - S.boss.crossingMs)
            : Math.max(0, h.completeAt - S.vt),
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
  }

  // ------------------------------------------------------------ checkpoint / restore
  // SERVER-PRIVATE full state (carries seed + matchNonce, from which the answer key is re-derived).
  // Never send a checkpoint to a client; the host serves only getSnapshot()/getRecentLog().
  // The riddle answers are NOT in the checkpoint: they are re-derived from
  // opts.seed + opts.matchNonce by build(), so a checkpoint never carries an answer key.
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
      gnomes: S.gnomes,
      gnomeWaves: S.gnomeWaves,
      r3Gnomes: S.r3Gnomes,
      boss: S.boss,
      riddle: S.riddle,
      holds: Array.from(S.holds.values()),
      holdN: S.holdN,
      revives: S.revives,
      breatherElapsed: S.breatherElapsed,
      trollHitWindow: S.trollHitWindow,
      attacks: S.attacks,
      atkN: S.atkN,
      nextEnemyAttackAt: S.nextEnemyAttackAt,
      nextTrollClubAt: S.nextTrollClubAt,
      circuitDrawAt: S.circuitDrawAt,
      gnomeN: S.gnomeN,
      strikeAt: S.strikeAt,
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
    S = build(c.opts);
    S.real = c.real;
    S.lastReal = c.lastReal;
    S.vt = c.vt;
    S.host = c.host;
    S.players = new Map(c.players.map((p) => [p.id, Object.assign({}, p, {
      stone: Boolean(p.stone),
      stoneAt: p.stoneAt ?? null,
      thawAt: p.thawAt ?? null,
      trackingState: p.trackingState || 'tracking',
      trackingLostAtVt: p.trackingLostAtVt ?? null,
      trackingImmune: Boolean(p.trackingImmune),
    })]));
    S.items = new Map(c.items.map((it) => [it.id, Object.assign({ reusable: false }, it)]));
    S.found = c.found || [];
    S.camp = c.camp ? CAMP.restoreCampaign(c.camp) : null;
    S.preStopCamp = c.preStopCamp ? CAMP.restoreCampaign(c.preStopCamp) : null;
    S.gnomes = c.gnomes || [];
    S.gnomeWaves = c.gnomeWaves || null;
    S.r3Gnomes = c.r3Gnomes || [];
    S.boss = Object.assign(freshBoss(), c.boss || {});
    S.riddle = Object.assign(freshRiddleState(), c.riddle || {});
    S.holds = new Map((c.holds || []).map((h) => [h.playerId, h]));
    S.holdN = c.holdN || 0;
    S.revives = c.revives || [];
    S.breatherElapsed = c.breatherElapsed || 0;
    S.trollHitWindow = c.trollHitWindow || [];
    S.attacks = c.attacks || [];
    S.atkN = c.atkN || 0;
    S.nextEnemyAttackAt = c.nextEnemyAttackAt || 0;
    S.nextTrollClubAt = c.nextTrollClubAt || 0;
    S.circuitDrawAt = c.circuitDrawAt ?? null;
    S.gnomeN = c.gnomeN || 0;
    S.strikeAt = c.strikeAt || {};
    S.stopped = Boolean(c.stopped);
    S.stopGeneration = c.stopGeneration || 0;
    S.stoppedAt = c.stoppedAt ?? null;
    S.stoppedBy = c.stoppedBy ?? null;
    S.hostPaused = Boolean(c.hostPaused);
    S.pauseOnHostDisconnect = c.pauseOnHostDisconnect !== false;
    if (Number.isFinite(c.trackingImmunityDelayMs) && c.trackingImmunityDelayMs >= 0) {
      S.trackingImmunityDelayMs = c.trackingImmunityDelayMs;
    }
    S.seen = new Map(c.seen || []);
    restoreRenewals(S.holds, S.seen);
    S.log = c.log || [];
    S.savedBrain = c.savedBrain || null;
    S.cur = brainLib.restoreBrain(c.brain, { graph: S.graph, positions: S.positions });
    return api;
  }

  S = build(options);
  const api = {
    _live: () => S, // haunt-shop.js and haunt-bag.js only
    _drop: dropAttack,
    _free: (p) => p.stone && ((p.stone = false), (p.stoneAt = null), (p.thawAt = null), syncBrainPlayers(), true),
    addPlayer,
    setConnected,
    setTrackingState,
    dispatch,
    forceAllStop,
    expireSeat,
    expireSeats,
    advanceTo,
    getSnapshot,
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
    // Test/server-only: the secret answer key for the current match. NEVER send to clients.
    _riddleSecretForTests: () => clone(S.riddleSecret),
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
  createTrollHaunt,
  createHaunt: createTrollHaunt,
  generateMatchNonce,
  pickRiddle,
  mixSeed32,
  createMulberry32,
  SCENARIO_ID,
  DEFINITION_ID,
  CIRCUIT_NODE,
  WARD_NODE,
  BRIDGE_NODE,
  RIDDLE_NODE,
  CIRCUIT_DURATION_MS,
  BRIDGE_DURATION_MS,
  BLESS_DURATION_MS,
  SOLO_STONE_THAW_MS,
  MIN_PLAYERS,
  RIDDLE_PARTS,
  CIRCUITS_REQUIRED,
  CIRCUITS_PRE_POWERED,
  CIRCUIT_NOISE_RADIUS_M,
  GNOME_DRAW_DELAY_MS,
  R3_GNOME_CAP,
  BOSS_HP_PARTY,
  BOSS_HP_SOLO,
  SUPPRESS_DAMAGE,
  SUPPRESS_WINDOW_MS,
  SUPPRESSED_DURATION_MS,
  R2_STUN_MS,
  TROLL_MELEE_DAMAGE,
  TROLL_CLUB_DAMAGE,
  TOLL_PAID_OUTCOME,
  ALL_STONE_OUTCOME,
  PARTY_WIPED_OUTCOME,
  HOLD_LEASE_MS,
  PREP_FOUND_MIN,
  BREATHER_MS,
  R1_GNOME_COUNT,
  R2_WAVES,
  GNOMES_PER_WAVE,
  PLAYER_HP,
  PLAYER_SANITY,
  REVIVE_MS,
  REVIVE_HP,
  MAX_PLAYERS,
  HIT_RANGE_HOPS,
  DISCONNECT_GRACE_MS,
  TRACKING_IMMUNITY_DELAY_MS,
  BREATHER_FULL_HEAL,
  ITEMS,
  ATTACK_CONFIG,
  DESIGN_DRAFT_NUMBERS,
  LOCKED_NUMBERS,
  RIDDLE_BANK,
  HAUNT_FINALES,
};
