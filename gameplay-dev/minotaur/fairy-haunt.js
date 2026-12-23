'use strict';

/*
 * Sidhe Fairy Queen full-haunt authoritative loop director (H9-02.fairy-vote —
 * Sidhe Fairy Queen: Circle Vote and Banish).
 *
 * Pure, clock-injected (`advanceTo(realMs)`), seeded deterministic RNG (zero
 * wall-clock reads, zero unseeded randomness). Reuses brain.js (Fairy Queen movement/patrol/
 * chase/stun/attack), campaign-lifecycle.cjs (multi-round phases), fixture.js
 * (graph), contract.cjs (metric room layouts), and haunt-finales.json
 * (H9-02.fairy-vote role nodes and banish duration).
 *
 * Designed for location-based phone AR with minimal touchscreen input:
 * physical sidestep dodges against Glamour Wisp charm darts, Bramble Sprite
 * rushes, and Fairy Queen glamour lures; Rowan Charm stuns & lure disruption;
 * strict per-viewer private Changeling role assignment with Circle Vote;
 * True Name declaration at `spine`; and synchronized dual-node physical hold
 * (`fairy-ward` at `spine` + distinct `fairy-banish` at `mouth` for 2s),
 * plus a solo fallback unmasking the `glamour-decoy` at `corner-a`.
 *
 * Flow:
 *   LOBBY -> begin (bossHpMax: 100 solo / 200 party; deterministic secret changeling)
 *   -> PREP (find >= 2 items: cold-iron-nail, rowan-charm, true-name-scroll)
 *   -> start -> R1 (3 Glamour Wisps wisp-01..03 patrolling & telegraphing charm darts)
 *   -> BREATHER_1 (45s, full heal, host-only skipBreather)
 *   -> R2 (2 waves x 2 Bramble Sprites + Sidhe Queen glamour prowls & lures)
 *   -> BREATHER_2 (45s, full heal, host-only skipBreather)
 *   -> R3 (Circle Vote -> True Name at spine -> Dual-Node Ward at spine +
 *      Banish at mouth for 2s overlap -> COMPLETE FAIRY_QUEEN_BANISHED;
 *      wrong votes remove the voter and <2 living voters fails with
 *      FAILED FAIRY_CIRCLE_BROKEN)
 *   -> COMPLETE | FAILED | STOPPED.
 */

const { buildGraph, MAX_SEEN } = require('./engine.js');
const brainLib = require('./brain.js');
const fixture = require('./fixture.js');
const contract = require('../minotaur-scene/sandbox/contract.cjs');
const CAMP = require('../minotaur-scene/sandbox/content/campaign-lifecycle.cjs');
const HAUNT_FINALES = require('../minotaur-scene/sandbox/content/haunt-finales.json');
const { soak, force } = require('./haunt-shop.js');

const FAIRY_SCENARIO = HAUNT_FINALES.scenarios.find((s) => s.id === 'H9-02.fairy-vote');

const SCENARIO_ID = FAIRY_SCENARIO ? FAIRY_SCENARIO.id : 'H9-02.fairy-vote';
const DEFINITION_ID = 'campaign.tribute-is-due.draft';
const BANISHED_OUTCOME = 'FAIRY_QUEEN_BANISHED';
const CIRCLE_BROKEN_OUTCOME = 'FAIRY_CIRCLE_BROKEN';

const WARD_NODE = FAIRY_SCENARIO && FAIRY_SCENARIO.roles && FAIRY_SCENARIO.roles['fairy-ward']
  ? FAIRY_SCENARIO.roles['fairy-ward']
  : 'spine';
const BANISH_NODE = FAIRY_SCENARIO && FAIRY_SCENARIO.roles && FAIRY_SCENARIO.roles['fairy-banish']
  ? FAIRY_SCENARIO.roles['fairy-banish']
  : 'mouth';
const TRUE_NAME_NODE = 'spine';
const DECOY_NODE = 'corner-a';
const DECOY_TARGET_ID = 'glamour-decoy';

const BANISH_DURATION_MS = FAIRY_SCENARIO && Number.isInteger(FAIRY_SCENARIO.banishDurationMs)
  ? FAIRY_SCENARIO.banishDurationMs
  : 2000;

const BOSS_HP_PARTY = 200;
const BOSS_HP_SOLO = 100;

const COLD_IRON_BONUS = 20;
const ROWAN_CHARM_STUN_MS = 4000;
const FAIRY_MELEE_DAMAGE = 20;

const PREP_FOUND_MIN = 2;
const HOLD_LEASE_MS = 1500;
const BREATHER_MS = 45000;
const R1_WISP_COUNT = 3;
const R2_WAVES = 2;
const SPRITES_PER_WAVE = 2;

const PLAYER_HP = 100;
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
  STRIKE_DAMAGE: 20,
  COLD_IRON_BONUS,
  WISP_HEALTH: 35,
  WISP_DAMAGE: 15,
  SPRITE_HEALTH: 25,
  SPRITE_DAMAGE: 15,
  QUEEN_LURE_DAMAGE: 25,
  LURE_TELEGRAPH_MS: 1500,
  SIDESTEP_EARLY_MS: 500,
  STUMBLE_MS: 2000,
  WISP_DART_EVERY_MS: 6000,
  SPRITE_DART_EVERY_MS: 5000,
  QUEEN_LURE_EVERY_MS: 7000,
  ENEMY_PATROL_EVERY_MS: 4000,
  STRIKE_COOLDOWN_MS: 1000,
  STRIKE_RANGE_HOPS: 1,
};
const CFG = ATTACK_CONFIG;

const ITEMS = [
  {
    id: 'cold-iron-nail',
    typeId: 'COLD_IRON',
    label: 'Cold Iron Nail',
    nodeId: 'corner-a',
    uses: 1,
    reusable: true,
    sanityCost: 0,
    cooldownMs: 0,
  },
  {
    id: 'rowan-charm',
    typeId: 'ROWAN_CHARM',
    label: 'Rowan Charm',
    nodeId: 'corner-b',
    uses: 3,
    reusable: false,
    sanityCost: 10,
    cooldownMs: 15000,
  },
  {
    id: 'true-name-scroll',
    typeId: 'TRUE_NAME_SCROLL',
    label: 'True Name Scroll',
    nodeId: 'hall-fork',
    uses: 1,
    reusable: true,
    sanityCost: 0,
    cooldownMs: 0,
  },
];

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

function createFairyHaunt(options = {}) {
  let S;
  let expiryAtVt = null; // Set only during a synchronous batch clock advance.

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
    const savedOpts = {
      roomId: opts.roomId,
      seed,
      matchNonce,
      startAt,
      pauseOnHostDisconnect,
      trackingImmunityDelayMs,
    };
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
      wisps: [],
      spriteWaves: null, // { currentWaveIndex, waves: [{ id, status, enemies: [...] }] }
      boss: {
        hp: BOSS_HP_PARTY,
        maxHp: BOSS_HP_PARTY,
        soloMode: false,
        changelingId: null,
        changelingReassignCount: 0,
        changelingExposed: false,
        exposedBy: null,
        exposedAt: null,
        removedVoters: new Set(),
        trueNameSpoken: false,
        trueNameSpokenBy: null,
        trueNameSpokenAt: null,
        dualWardBanishMs: 0,
        banished: false,
        banishedBy: null,
        banishedAt: null,
        banishCommandId: null,
        outcome: null,
        completedAt: null,
      },
      holds: new Map(), // playerId -> hold
      holdN: 0,
      revives: [],
      breatherElapsed: 0,
      attacks: [],
      atkN: 0,
      nextEnemyAttackAt: 0,
      nextQueenLureAt: 0,
      strikeAt: {},
      stopped: false,
      stopGeneration: 0,
      stoppedAt: null,
      stoppedBy: null,
      checkRosterOnResume: false,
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
    const failPred = (e) => e.allDowned === true || e.circleBroken === true;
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
  const eligibleTargetPlayers = () => upPlayers().filter((p) => !p.trackingImmune);
  const allowedNodeIds = () => Array.from(S.graph.values()).filter((n) => !n.forbidden).map((n) => n.id);
  const nextRand = () => (S.camp ? CAMP.nextRandom(S.camp) : 0);

  const isBossDone = () => Boolean(S.boss.banished || S.boss.outcome === CIRCLE_BROKEN_OUTCOME);

  function eligibleVoters() {
    return playersSorted().filter((p) =>
      !p.downed &&
      (p.connected || (p.goneMs || 0) < DISCONNECT_GRACE_MS) &&
      !S.boss.removedVoters.has(p.id),
    );
  }

  function isRitualOpen() {
    return activeLogicalPhase() === 'R3' && !isBossDone() && S.boss.changelingExposed && S.boss.trueNameSpoken;
  }

  function isWardAvailable() {
    return isRitualOpen() && !S.boss.soloMode;
  }

  function isBanishAvailable() {
    return isRitualOpen();
  }

  function isValidRitualHolder(ch) {
    if (!ch) return false;
    const expectedNode = ch.kind === 'fairy-ward' ? WARD_NODE : ch.kind === 'fairy-banish' ? BANISH_NODE : null;
    if (!expectedNode) return false;
    const p = player(ch.playerId);
    return Boolean(
      p && p.connected && !p.downed && p.trackingState === 'tracking' &&
      !S.boss.removedVoters.has(p.id) &&
      p.nodeId === expectedNode && ch.nodeId === expectedNode &&
      ch.stopGeneration === S.stopGeneration && S.vt < ch.leaseExpiresAt,
    );
  }

  function getWardBanishHolds() {
    let wardHold = null;
    let banishHold = null;
    for (const ch of S.holds.values()) {
      if (ch.kind === 'fairy-ward') wardHold = ch;
      else if (ch.kind === 'fairy-banish') banishHold = ch;
    }
    let active = false;
    if (isRitualOpen()) {
      if (S.boss.soloMode) {
        active = isValidRitualHolder(banishHold);
      } else {
        active = Boolean(
          wardHold && banishHold &&
          wardHold.playerId !== banishHold.playerId &&
          isValidRitualHolder(wardHold) && isValidRitualHolder(banishHold),
        );
      }
    }
    return { wardHold, banishHold, active };
  }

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
    S.cur.setPlayers(playersSorted().map((p) => ({
      id: p.id,
      nodeId: p.nodeId,
      connected: p.connected,
      downed: p.downed,
    })));
  }

  function noteNoise(nodeId, source) {
    if (!isPlay(S)) return { heard: false, reason: 'inactive' };
    const radius = source && source.radius !== undefined ? source.radius : undefined;
    return S.cur.noise(nodeId, radius, source || {});
  }

  // ------------------------------------------------------------ enemies (R1 Glamour Wisps / R2 Bramble Sprites)
  function spawnR1Wisps() {
    const pad = (v, w) => String(v).padStart(w, '0');
    const nodes = allowedNodeIds().filter((id) => id !== 'hall');
    S.wisps = [];
    for (let i = 0; i < R1_WISP_COUNT; i += 1) {
      const id = `wisp-${pad(i + 1, 2)}`;
      const nodeId = nodes[Math.floor(nextRand() * nodes.length)];
      S.wisps.push({
        id,
        kind: 'glamour-wisp',
        nodeId,
        health: CFG.WISP_HEALTH,
        damage: CFG.WISP_DAMAGE,
        status: 'ALIVE',
        stumbledUntil: 0,
        nextPatrolAt: S.vt + CFG.ENEMY_PATROL_EVERY_MS,
      });
    }
    S.nextEnemyAttackAt = S.vt + CFG.WISP_DART_EVERY_MS;
    log('wisps-spawned', {
      count: S.wisps.length,
      wisps: S.wisps.map((e) => ({ id: e.id, nodeId: e.nodeId })),
    });
  }

  function spawnR2SpriteWaves() {
    const pad = (v, w) => String(v).padStart(w, '0');
    const nodes = allowedNodeIds();
    const waves = [];
    for (let w = 0; w < R2_WAVES; w += 1) {
      const enemies = [];
      for (let i = 0; i < SPRITES_PER_WAVE; i += 1) {
        const id = `r2-w${w + 1}-sprite-${pad(i + 1, 2)}`;
        const nodeId = nodes[Math.floor(nextRand() * nodes.length)];
        enemies.push({
          id,
          kind: 'bramble-sprite',
          nodeId,
          health: CFG.SPRITE_HEALTH,
          damage: CFG.SPRITE_DAMAGE,
          status: 'ALIVE',
          stumbledUntil: 0,
          nextPatrolAt: S.vt + CFG.ENEMY_PATROL_EVERY_MS,
        });
      }
      waves.push({
        id: `wave-${w + 1}`,
        status: w === 0 ? 'ACTIVE' : 'PENDING',
        enemies,
      });
    }
    S.spriteWaves = { currentWaveIndex: 0, waves };
    S.nextEnemyAttackAt = S.vt + CFG.SPRITE_DART_EVERY_MS;
    S.nextQueenLureAt = S.vt + CFG.QUEEN_LURE_EVERY_MS;
    log('wave-started', {
      waveId: waves[0].id,
      waveIndex: 1,
      totalWaves: R2_WAVES,
      count: waves[0].enemies.length,
    });
  }

  function activeEnemies() {
    const ph = activeLogicalPhase();
    if (ph === 'R1') return S.wisps;
    if (ph === 'R2' && S.spriteWaves && S.spriteWaves.currentWaveIndex < S.spriteWaves.waves.length) {
      const wave = S.spriteWaves.waves[S.spriteWaves.currentWaveIndex];
      return wave && wave.status === 'ACTIVE' ? wave.enemies : [];
    }
    return [];
  }

  function enemyById(id) {
    for (const e of S.wisps) if (e.id === id) return e;
    if (S.spriteWaves) {
      for (const w of S.spriteWaves.waves) {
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
      const nextNode = opts[Math.floor(nextRand() * opts.length)];
      e.nodeId = nextNode;
      log('enemy-moved', { enemyId: e.id, kind: e.kind, nodeId: nextNode });
    }
  }

  // ------------------------------------------------------------ holds / revives / attacks
  function cancelHold(pid, reason) {
    const ch = S.holds.get(pid);
    if (!ch) return false;
    S.holds.delete(pid);
    if (ch.kind === 'fairy-ward' || ch.kind === 'fairy-banish') {
      S.boss.dualWardBanishMs = 0;
    }
    log('hold-cancelled', {
      channelId: ch.id,
      kind: ch.kind,
      role: ch.role || null,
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
    for (const pid of Array.from(S.holds.keys())) {
      cancelHold(pid, reason || 'channels-cancelled');
    }
    S.boss.dualWardBanishMs = 0;
    for (const r of S.revives) {
      log('revive-cancelled', { reviverId: r.reviverId, targetId: r.targetId, reason: reason || 'channels-cancelled' });
    }
    S.revives = [];
    cancelAttacks(reason || 'channels-cancelled');
    if (reason) log('channels-cancelled', { reason });
  }

  // A late packet from a prior attempt must never act on the replacement channel.
  function matchesChannel(ch, cmd) {
    return typeof cmd.channelId === 'string' && cmd.channelId.length > 0 && cmd.channelId === ch.id;
  }

  function expireHolds() {
    for (const [pid, ch] of Array.from(S.holds.entries())) {
      if (ch.stopGeneration !== S.stopGeneration) {
        cancelHold(pid, 'stop-generation');
      } else if (S.vt >= ch.leaseExpiresAt) {
        cancelHold(pid, 'lease-expired');
      }
    }
  }

  function validateRitualHolds() {
    for (const [pid, ch] of S.holds) {
      if (!isRitualOpen()) cancelHold(pid, 'window-expired');
      else if (phase() !== 'R3' || !isValidRitualHolder(ch)) cancelHold(pid, 'invalidated');
    }
  }

  function validateChannels() {
    validateRitualHolds();
    S.revives = S.revives.filter((r) => {
      const a = player(r.reviverId);
      const b = player(r.targetId);
      const good = !!(a && b && a.connected && !a.downed && a.trackingState === 'tracking' &&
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

  // ------------------------------------------------------------ damage / down / revive / lose
  function damage(pid, amount, source) {
    const p = player(pid);
    if (!p || p.downed || !isPlay(S) || !Number.isInteger(amount) || amount <= 0) return false;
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

  function failCircleBroken(remainingCount) {
    const ph = phase();
    if (!PLAY.includes(ph)) return;
    S.boss.outcome = CIRCLE_BROKEN_OUTCOME;
    S.boss.completedAt = S.vt;
    S.camp = CAMP.failCampaign(S.camp, S.rep.fail[ph], { circleBroken: true }, S.real);
    cancelChannels('failed');
    S.cur.stop();
    log('failed', {
      outcome: CIRCLE_BROKEN_OUTCOME,
      eligibleVoterCount: remainingCount,
      removedVoterCount: S.boss.removedVoters.size,
      bossHp: S.boss.hp,
      bossMaxHp: S.boss.maxHp,
    });
  }

  function checkLose() {
    const ph = phase();
    if (!PLAY.includes(ph) || S.players.size === 0) return;
    // An earlier disconnect wipe stands. At the same instant as a seat batch,
    // judge the tied grace deadline after all due seats have left.
    const pastGrace = (ms) => S.vt === expiryAtVt ? ms > DISCONNECT_GRACE_MS : ms >= DISCONNECT_GRACE_MS;
    if (playersSorted().every((p) => p.downed || (!p.connected && pastGrace(p.goneMs || 0)))) {
      S.camp = CAMP.failCampaign(S.camp, S.rep.fail[ph], { allDowned: true }, S.real);
      cancelChannels('failed');
      S.cur.stop();
      log('failed', {
        outcome: S.boss.outcome || 'PARTY_WIPED',
        bossHp: S.boss.hp,
        bossMaxHp: S.boss.maxHp,
      });
    }
  }

  // ------------------------------------------------------------ combat / telegraphed darts & glamour lures
  function beginAttack(a) {
    const atk = Object.assign({
      id: `atk-${++S.atkN}`,
      startedAt: S.vt,
      hitAt: S.vt + CFG.LURE_TELEGRAPH_MS,
      gen: S.stopGeneration,
    }, a);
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
    const isQueen = a.creatureId === 'fairy-queen';
    const enemy = a.creatureId && !isQueen ? enemyById(a.creatureId) : null;
    if (a.creatureId && !isQueen && (!enemy || enemy.status !== 'ALIVE')) {
      dropAttack(a, 'enemy-dead');
      return false;
    }
    const idx = S.attacks.indexOf(a);
    if (idx !== -1) S.attacks.splice(idx, 1);

    let outcome = 'turned';
    if (timing === 'TOO_LATE') {
      outcome = 'hit';
      const dmg = a.damage !== undefined ? a.damage : (enemy ? enemy.damage : CFG.QUEEN_LURE_DAMAGE);
      damage(a.targetId, dmg, a.kind);
    } else if (timing === 'LAST_MOMENT') {
      outcome = 'stumble';
      if (enemy) enemy.stumbledUntil = Math.max(enemy.stumbledUntil || 0, S.vt + CFG.STUMBLE_MS);
      if (isQueen) {
        const qState = S.cur.getCreatureState();
        if (qState !== 'Down' && qState !== 'Stopped') {
          S.cur.stun(CFG.STUMBLE_MS);
        }
        S.nextQueenLureAt = Math.max(S.nextQueenLureAt, S.vt + CFG.QUEEN_LURE_EVERY_MS);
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

  function attackLogic() {
    const ph = phase();
    for (const a of S.attacks.slice().sort((x, y) => x.hitAt - y.hitAt || (x.id < y.id ? -1 : 1))) {
      const p = player(a.targetId);
      const isQueen = a.creatureId === 'fairy-queen';
      const e = a.creatureId && !isQueen ? enemyById(a.creatureId) : null;
      if (a.gen !== S.stopGeneration) dropAttack(a, 'stop-generation');
      else if (!p || !p.connected || p.downed) dropAttack(a, 'target-down');
      else if (p.trackingImmune) dropAttack(a, 'target-tracking-immune');
      else if (isQueen && (S.cur.getCreatureState() === 'Stunned' || S.cur.getCreatureState() === 'Stopped' || S.cur.getCreatureState() === 'Down')) {
        dropAttack(a, 'fairy-queen-incapacitated');
      }
      else if (e && e.status !== 'ALIVE') dropAttack(a, 'enemy-dead');
      else if (S.vt >= a.hitAt) resolveAttack(a, 'TOO_LATE');
    }

    if ((ph === 'R1' || ph === 'R2') && S.vt >= S.nextEnemyAttackAt) {
      const cadence = ph === 'R1' ? CFG.WISP_DART_EVERY_MS : CFG.SPRITE_DART_EVERY_MS;
      S.nextEnemyAttackAt = S.vt + cadence;
      const busy = new Set(S.attacks.map((a) => a.creatureId));
      const reach = (e) => eligibleTargetPlayers().filter((p) => hops(p.nodeId, e.nodeId) <= CFG.STRIKE_RANGE_HOPS);
      const pool = activeEnemies().filter((e) =>
        e.status === 'ALIVE' && !busy.has(e.id) && S.vt >= (e.stumbledUntil || 0) && reach(e).length > 0);
      if (pool.length) {
        const chosen = pool[Math.floor(nextRand() * pool.length)];
        const targets = reach(chosen);
        const target = targets[Math.floor(nextRand() * targets.length)];
        beginAttack({
          kind: ph === 'R1' ? 'wisp-charm-dart' : 'sprite-bramble-rush',
          creatureId: chosen.id,
          targetId: target.id,
          damage: chosen.damage,
        });
      }
    }

    if ((ph === 'R2' || ph === 'R3') && S.vt >= S.nextQueenLureAt) {
      S.nextQueenLureAt = S.vt + CFG.QUEEN_LURE_EVERY_MS;
      const qState = S.cur.getCreatureState();
      const queenBusy = S.attacks.some((a) => a.creatureId === 'fairy-queen');
      if (!queenBusy && qState !== 'Stunned' && qState !== 'Down' && qState !== 'Stopped') {
        const qNode = S.cur.getNodeId();
        const targets = eligibleTargetPlayers().filter((p) => hops(p.nodeId, qNode) <= CFG.STRIKE_RANGE_HOPS);
        if (targets.length) {
          const target = targets[Math.floor(nextRand() * targets.length)];
          beginAttack({
            kind: 'queen-glamour-lure',
            creatureId: 'fairy-queen',
            targetId: target.id,
            damage: CFG.QUEEN_LURE_DAMAGE,
          });
        }
      }
    }
  }

  // ------------------------------------------------------------ phases / progression
  function reportClear(round) {
    S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep[`R${round}`], { complete: true }, S.real);
    S.breatherElapsed = 0;
    S.strikeAt = {};
    S.boss.dualWardBanishMs = 0;
    cancelChannels();
    S.cur.dropTarget();
    if (BREATHER_FULL_HEAL) {
      for (const p of playersSorted()) {
        p.hp = PLAYER_HP;
        p.sanity = PLAYER_SANITY;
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
      spawnR2SpriteWaves();
    } else if (S.camp.phase === 'R3') {
      S.nextQueenLureAt = S.vt + CFG.QUEEN_LURE_EVERY_MS;
      // PRIVACY: never log changelingId before exposure!
      log('fairy-finale-ready', {
        wardNode: WARD_NODE,
        banishNode: BANISH_NODE,
        trueNameNode: TRUE_NAME_NODE,
        banishDurationMs: BANISH_DURATION_MS,
        soloMode: S.boss.soloMode,
        decoyNodeId: S.boss.soloMode ? DECOY_NODE : null,
        bossHp: S.boss.hp,
        bossMaxHp: S.boss.maxHp,
      });
    }
  }

  function waveLogic() {
    if (!S.spriteWaves || S.spriteWaves.currentWaveIndex >= S.spriteWaves.waves.length) return;
    const wave = S.spriteWaves.waves[S.spriteWaves.currentWaveIndex];
    if (!wave || wave.status !== 'ACTIVE') return;
    if (wave.enemies.every((e) => e.status === 'DEAD')) {
      wave.status = 'COMPLETED';
      log('wave-cleared', { waveId: wave.id, waveIndex: S.spriteWaves.currentWaveIndex + 1 });
      S.spriteWaves.currentWaveIndex += 1;
      if (S.spriteWaves.currentWaveIndex < S.spriteWaves.waves.length) {
        const nextWave = S.spriteWaves.waves[S.spriteWaves.currentWaveIndex];
        nextWave.status = 'ACTIVE';
        S.nextEnemyAttackAt = S.vt + CFG.SPRITE_DART_EVERY_MS;
        log('wave-started', {
          waveId: nextWave.id,
          waveIndex: S.spriteWaves.currentWaveIndex + 1,
          totalWaves: R2_WAVES,
          count: nextWave.enemies.length,
        });
      }
    }
  }

  function checkProgress() {
    const ph = phase();
    if (ph === 'R1') {
      if (S.wisps.length > 0 && S.wisps.every((e) => e.status === 'DEAD')) {
        reportClear(1);
      }
    } else if (ph === 'R2') {
      waveLogic();
      if (S.spriteWaves && S.spriteWaves.waves.every((w) => w.status === 'COMPLETED')) {
        reportClear(2);
      }
    } else if (ph === 'R3') {
      if (S.boss.banished) {
        S.boss.outcome = BANISHED_OUTCOME;
        if (S.boss.completedAt === null) S.boss.completedAt = S.vt;
        S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep.R3, { complete: true }, S.real);
        S.camp = CAMP.finishDebrief(S.camp, S.real);
        cancelChannels('complete');
        S.cur.stop();
        log('complete', {
          outcome: BANISHED_OUTCOME,
          wardNode: WARD_NODE,
          banishNode: BANISH_NODE,
          soloMode: S.boss.soloMode,
        });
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
      if (ev.type === 'attack') {
        damage(ev.targetId, ev.damage || FAIRY_MELEE_DAMAGE, 'fairy-queen-melee');
      }
    }
  }

  function advancePlayStep(dt) {
    S.vt += dt;
    for (const p of S.players.values()) {
      if (!p.connected && !p.downed) p.goneMs = (p.goneMs || 0) + dt;
    }
    if (!PLAY.includes(phase())) return;
    expireHolds();
    activateDueTrackingImmunities();
    syncBrainPlayers();
    const brainEvents = S.cur.advanceTo(S.vt);
    processBrainEvents(brainEvents);
    validateChannels();
    // Advance dual-node overlap ONLY while both fairy-ward (spine) and fairy-banish (mouth)
    // are held simultaneously by two distinct living voters (or solo banish hold in soloMode).
    if (phase() === 'R3') {
      if (getWardBanishHolds().active) {
        S.boss.dualWardBanishMs = Math.min(BANISH_DURATION_MS, S.boss.dualWardBanishMs + dt);
      } else if (S.boss.dualWardBanishMs !== 0) {
        S.boss.dualWardBanishMs = 0;
      }
    }
    completeRevives();
    patrolEnemies();
    attackLogic();
    checkProgress();
    checkLose();
  }

  function advanceTo(real) {
    if (!Number.isFinite(real) || real < S.lastReal) return false;
    const totalDt = real - S.lastReal;
    S.lastReal = real;
    S.real = real;
    if (S.stopped || S.hostPaused || !S.camp || !S.players.size || totalDt === 0) return true;
    const ph = S.camp.phase;
    if (ph === 'BREATHER_1' || ph === 'BREATHER_2') {
      S.breatherElapsed += totalDt;
      if (S.breatherElapsed >= BREATHER_MS) endBreather('timer');
      return true;
    }
    if (!PLAY.includes(ph)) return true;

    let remaining = totalDt;
    while (remaining > 0 && !S.stopped && !S.hostPaused && PLAY.includes(phase())) {
      const targetVt = S.vt + remaining;
      let nextBoundary = targetVt;
      for (const p of S.players.values()) {
        if (p.trackingState !== 'tracking' && !p.trackingImmune && p.trackingLostAtVt !== null) {
          const due = p.trackingLostAtVt + S.trackingImmunityDelayMs;
          // Step to due - 1 first so any damage landing strictly before the anti-cheat delay
          // resolves BEFORE immunity activates at exact `due`.
          if (due - 1 > S.vt && due - 1 < nextBoundary) {
            nextBoundary = due - 1;
          } else if (due > S.vt && due < nextBoundary) {
            nextBoundary = due;
          }
        }
      }
      for (const h of S.holds.values()) {
        if (h.leaseExpiresAt > S.vt && h.leaseExpiresAt < nextBoundary) {
          nextBoundary = h.leaseExpiresAt;
        }
      }
      const stepDt = nextBoundary - S.vt;
      advancePlayStep(stepDt);
      remaining -= stepDt;
    }
    return true;
  }

  // ------------------------------------------------------------ ALL-STOP
  function doAllStop(byId) {
    if (S.stopped) {
      return ok({ alreadyStopped: true, stopGeneration: S.stopGeneration });
    }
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
    const reusableReady = carried.find((it) => it.reusable && !it.spent && it.uses > 0 && S.vt >= it.readyAt);
    if (reusableReady) return reusableReady;
    const ready = carried.find((it) => !it.spent && it.uses > 0 && S.vt >= it.readyAt);
    if (ready) return ready;
    const usable = carried.find((it) => !it.spent && it.uses > 0);
    return usable || carried[0];
  }

  function runSidestep(pid) {
    const a = S.attacks.filter((x) => x.targetId === pid).sort((x, y) => x.hitAt - y.hitAt)[0];
    if (!a) return fail('NO_CHARGE', 'no telegraphed dart or glamour lure is aimed at you');
    if (a.gen !== S.stopGeneration) {
      dropAttack(a, 'stop-generation');
      return fail('STALE_GENERATION', 'that attack belongs to an older stop generation');
    }
    const timing = S.vt - a.startedAt < CFG.SIDESTEP_EARLY_MS ? 'TOO_EARLY' : 'LAST_MOMENT';
    if (!resolveAttack(a, timing)) return fail('NO_CHARGE', 'that attack is gone');
    return ok({ timing, attackId: a.id, outcome: timing === 'LAST_MOMENT' ? 'stumble' : 'turned' });
  }

  function assignInitialChangeling() {
    const ids = playersSorted().map((x) => x.id);
    if (ids.length <= 1) {
      S.boss.soloMode = true;
      S.boss.changelingId = DECOY_TARGET_ID;
    } else {
      S.boss.soloMode = false;
      const rng = createMulberry32(S.opts.seed, S.opts.matchNonce);
      S.boss.changelingId = ids[rng.int(ids.length)];
    }
  }

  function runCommand(pid, cmd) {
    const p = player(pid);
    const ph = phase();
    const isHost = pid === S.host;
    const needUp = () => (p.downed ? fail('PLAYER_DOWNED', 'you are down') : null);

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
        checkPendingRoster();
        return ok({ stopGeneration: S.stopGeneration });
      }
      case 'trackingState': {
        return applyTrackingState(p, cmd.state);
      }
      case 'begin': {
        if (!isHost) return fail('NOT_HOST', 'only the host can begin');
        if (ph !== 'LOBBY') return fail('WRONG_PHASE', `cannot begin from ${ph}`);
        const bossHpMax = S.players.size <= 1 ? BOSS_HP_SOLO : BOSS_HP_PARTY;
        S.boss.maxHp = bossHpMax;
        S.boss.hp = bossHpMax;
        assignInitialChangeling();
        S.camp = CAMP.createCampaign(DEFINITION_ID, 'PROGRESSIVE', {
          runId: `fairy-${S.opts.roomId}-${S.opts.seed}`,
          hostActorId: S.host,
          layoutId: S.opts.roomId,
          partyAtStart: playersSorted().map((x) => x.id),
          seed: S.opts.seed,
          now: S.real,
        });
        // PRIVACY: NEVER log changelingId on begin!
        log('begin', {
          scenarioId: SCENARIO_ID,
          players: S.players.size,
          bossHpMax,
          soloMode: S.boss.soloMode,
        });
        return ok({ phase: phase(), bossHpMax, soloMode: S.boss.soloMode });
      }
      case 'start': {
        if (!isHost) return fail('NOT_HOST', 'only the host can start the haunt');
        if (ph !== 'PREP') return fail('WRONG_PHASE', `cannot start from ${ph}`);
        if (S.found.length < PREP_FOUND_MIN) {
          return fail('PREP_NOT_READY', `find at least ${PREP_FOUND_MIN} iron/rowan/scroll items first`);
        }
        S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep.PREP, { ready: true }, S.real);
        spawnR1Wisps();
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
        const d = needUp(); if (d) return d;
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
        return ok({ nodeId: target.id });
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
        if (!S.found.includes(item.id)) S.found.push(item.id);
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
      case 'useRowanCharm': {
        const d = needUp(); if (d) return d;
        if (!PLAY.includes(ph)) return fail('WRONG_PHASE', 'Rowan Charm can only be used during an active round');
        if (isBossDone()) return fail('ALREADY_COMPLETED', 'the Fairy Queen has already been banished');
        const item = findCarriedItem(pid, 'ROWAN_CHARM', cmd.itemId);
        if (!item) return fail('ITEM_NOT_CARRIED', 'you must carry the Rowan Charm');
        if (item.spent || item.uses < 1) return fail('ITEM_SPENT', 'Rowan Charm has no uses left');
        if (S.vt < item.readyAt) return fail('ITEM_ON_COOLDOWN', 'Rowan Charm is cooling down');
        if (p.sanity < item.sanityCost) return fail('INSUFFICIENT_SANITY', 'not enough sanity to invoke the Rowan Charm');

        p.sanity -= item.sanityCost;
        item.uses -= 1;
        item.spent = item.uses === 0;
        item.readyAt = S.vt + item.cooldownMs;

        const stunnedEnemyIds = [];
        for (const e of activeEnemies()) {
          if (e.status === 'ALIVE' && hops(p.nodeId, e.nodeId) <= HIT_RANGE_HOPS) {
            e.stumbledUntil = Math.max(e.stumbledUntil || 0, S.vt + ROWAN_CHARM_STUN_MS);
            stunnedEnemyIds.push(e.id);
          }
        }

        let queenStunned = false;
        if ((ph === 'R2' || ph === 'R3') && hops(p.nodeId, S.cur.getNodeId()) <= HIT_RANGE_HOPS) {
          const qState = S.cur.getCreatureState();
          if (qState !== 'Down' && qState !== 'Stopped') {
            queenStunned = Boolean(S.cur.stun(ROWAN_CHARM_STUN_MS));
          }
          S.nextQueenLureAt = Math.max(S.nextQueenLureAt, S.vt + CFG.QUEEN_LURE_EVERY_MS);
        }

        let disruptedAttackCount = 0;
        for (const a of S.attacks.slice()) {
          const targetPl = player(a.targetId);
          const nearTarget = targetPl && hops(p.nodeId, targetPl.nodeId) <= HIT_RANGE_HOPS;
          const isStunnedEnemy = a.creatureId && stunnedEnemyIds.includes(a.creatureId);
          const isStunnedQueen = a.creatureId === 'fairy-queen' && (queenStunned || nearTarget);
          if (nearTarget || isStunnedEnemy || isStunnedQueen) {
            dropAttack(a, 'rowan-charm-disrupted');
            disruptedAttackCount += 1;
          }
        }

        // Solo R3 fallback: using Rowan Charm at corner-a exposes the glamour-decoy!
        let decoyExposedNow = false;
        if (ph === 'R3' && S.boss.soloMode && !S.boss.changelingExposed && p.nodeId === DECOY_NODE) {
          S.boss.changelingExposed = true;
          S.boss.exposedBy = pid;
          S.boss.exposedAt = S.vt;
          decoyExposedNow = true;
          log('changeling-exposed', {
            voterId: pid,
            exposedChangelingId: S.boss.changelingId,
            via: 'rowan-charm',
            soloMode: true,
          });
        }

        noteNoise(p.nodeId, { realOrFake: 'real', loud: true, radius: null, sourcePlayerId: pid });
        log('rowan-charm-used', {
          playerId: pid,
          itemId: item.id,
          sanity: p.sanity,
          usesRemaining: item.uses,
          stunnedEnemyIds,
          queenStunned,
          disruptedAttackCount,
          decoyExposedNow,
        });
        return ok({
          itemId: item.id,
          sanity: p.sanity,
          usesRemaining: item.uses,
          readyAt: item.readyAt,
          stunnedEnemyIds,
          queenStunned,
          disruptedAttackCount,
          decoyExposedNow,
          changelingExposed: S.boss.changelingExposed,
          exposedChangelingId: S.boss.changelingExposed ? S.boss.changelingId : null,
        });
      }
      case 'voteChangeling': {
        const d = needUp(); if (d) return d;
        if (ph !== 'R3') return fail('WRONG_PHASE', 'Circle Vote is performed in R3');
        if (isBossDone()) return fail('ALREADY_COMPLETED', 'the Fairy Queen encounter is already over');
        if (S.boss.changelingExposed) return fail('CHANGELING_ALREADY_EXPOSED', 'the changeling has already been exposed');
        if (S.boss.removedVoters.has(pid)) return fail('VOTER_REMOVED', 'you were removed from the voting circle');
        if (typeof cmd.targetId !== 'string' || !cmd.targetId.trim()) {
          return fail('INVALID_COMMAND', 'targetId required');
        }
        const tid = cmd.targetId.trim();

        if (S.boss.soloMode) {
          if (p.nodeId !== DECOY_NODE) {
            return fail('WRONG_NODE', `move to ${DECOY_NODE} to expose the glamour decoy`);
          }
          if (tid !== DECOY_TARGET_ID && !S.players.has(tid)) {
            return fail('UNKNOWN_TARGET', `unknown vote target ${tid}`);
          }
          if (tid === S.boss.changelingId) {
            S.boss.changelingExposed = true;
            S.boss.exposedBy = pid;
            S.boss.exposedAt = S.vt;
            log('changeling-exposed', {
              voterId: pid,
              exposedChangelingId: S.boss.changelingId,
              soloMode: true,
            });
            return ok({
              correct: true,
              votePenalty: false,
              removedFromCircle: false,
              changelingExposed: true,
              exposedChangelingId: S.boss.changelingId,
              eligibleVoterCount: eligibleVoters().length,
              trueNameNodeId: TRUE_NAME_NODE,
            });
          }
          // Wrong solo vote removes the sole voter -> circle broken
          S.boss.removedVoters.add(pid);
          const remaining = eligibleVoters().length;
          log('vote-wrong', {
            voterId: pid,
            targetId: tid,
            removedFromCircle: true,
            eligibleVoterCount: remaining,
          });
          failCircleBroken(remaining);
          return ok({
            correct: false,
            votePenalty: true,
            removedFromCircle: true,
            changelingExposed: false,
            eligibleVoterCount: remaining,
            failed: true,
            outcome: CIRCLE_BROKEN_OUTCOME,
          });
        }

        // Multiplayer Circle Vote
        if (!S.players.has(tid)) {
          return fail('UNKNOWN_TARGET', `unknown player ${tid}`);
        }
        if (tid === S.boss.changelingId) {
          S.boss.changelingExposed = true;
          S.boss.exposedBy = pid;
          S.boss.exposedAt = S.vt;
          log('changeling-exposed', {
            voterId: pid,
            exposedChangelingId: S.boss.changelingId,
            soloMode: false,
          });
          return ok({
            correct: true,
            votePenalty: false,
            removedFromCircle: false,
            changelingExposed: true,
            exposedChangelingId: S.boss.changelingId,
            eligibleVoterCount: eligibleVoters().length,
            trueNameNodeId: TRUE_NAME_NODE,
          });
        }

        // Wrong vote! Remove voter from voting circle; < 2 living non-removed voters fails!
        S.boss.removedVoters.add(pid);
        cancelHold(pid, 'voter-removed');
        const remaining = eligibleVoters().length;
        // PRIVACY: tid !== changelingId, never include changelingId here!
        log('vote-wrong', {
          voterId: pid,
          targetId: tid,
          removedFromCircle: true,
          eligibleVoterCount: remaining,
        });
        if (remaining < 2) {
          failCircleBroken(remaining);
          return ok({
            correct: false,
            votePenalty: true,
            removedFromCircle: true,
            changelingExposed: false,
            eligibleVoterCount: remaining,
            failed: true,
            outcome: CIRCLE_BROKEN_OUTCOME,
          });
        }
        return ok({
          correct: false,
          votePenalty: true,
          removedFromCircle: true,
          changelingExposed: false,
          eligibleVoterCount: remaining,
          failed: false,
          outcome: null,
        });
      }
      case 'speakTrueName': {
        const d = needUp(); if (d) return d;
        if (ph !== 'R3') return fail('WRONG_PHASE', 'True Name is spoken in R3');
        if (isBossDone()) return fail('ALREADY_COMPLETED', 'the Fairy Queen encounter is already over');
        if (S.boss.removedVoters.has(pid)) return fail('VOTER_REMOVED', 'you were removed from the voting circle');
        if (!S.boss.changelingExposed) return fail('CHANGELING_NOT_EXPOSED', 'expose the changeling in the Circle Vote first');
        if (S.boss.trueNameSpoken) return fail('TRUE_NAME_ALREADY_SPOKEN', 'the Fairy Queen True Name has already been spoken');
        if (p.nodeId !== TRUE_NAME_NODE) return fail('WRONG_NODE', `move to ${TRUE_NAME_NODE} to speak the True Name`);

        const scroll = findCarriedItem(pid, 'TRUE_NAME_SCROLL', cmd.itemId);
        const withScroll = Boolean(scroll);
        S.boss.trueNameSpoken = true;
        S.boss.trueNameSpokenBy = pid;
        S.boss.trueNameSpokenAt = S.vt;
        noteNoise(TRUE_NAME_NODE, { realOrFake: 'real', loud: true, radius: null, sourcePlayerId: pid });
        log('true-name-spoken', {
          playerId: pid,
          nodeId: TRUE_NAME_NODE,
          withScroll,
          wardNodeId: WARD_NODE,
          banishNodeId: BANISH_NODE,
        });
        return ok({
          trueNameSpoken: true,
          nodeId: TRUE_NAME_NODE,
          withScroll,
          wardAvailable: isWardAvailable(),
          banishAvailable: isBanishAvailable(),
          wardNodeId: WARD_NODE,
          banishNodeId: BANISH_NODE,
        });
      }
      case 'beginFairyWard': {
        const d = needUp(); if (d) return d;
        if (ph !== 'R3') return fail('WRONG_PHASE', 'Fairy Ward is performed in R3');
        if (isBossDone()) return fail('ALREADY_COMPLETED', 'the Fairy Queen encounter is already over');
        if (S.boss.removedVoters.has(pid)) return fail('VOTER_REMOVED', 'you were removed from the voting circle');
        if (!S.boss.changelingExposed) return fail('CHANGELING_NOT_EXPOSED', 'expose the changeling first');
        if (!S.boss.trueNameSpoken) return fail('TRUE_NAME_NOT_SPOKEN', 'speak the True Name at spine first');
        if (S.boss.soloMode) return fail('SOLO_NO_WARD_NEEDED', 'solo mode banishes directly at mouth without a ward holder');
        if (S.holds.has(pid)) return fail('ALREADY_CHANNELLING', 'already performing a ritual hold');
        if (S.revives.some((r) => r.reviverId === pid)) return fail('CHANNEL_BUSY', 'already performing a revive');
        if (p.nodeId !== WARD_NODE) return fail('WRONG_NODE', `move to ${WARD_NODE} to hold the fairy ward`);

        const { wardHold } = getWardBanishHolds();
        if (wardHold) return fail('SLOT_OCCUPIED', 'fairy-ward is already held by another voter');

        const channelId = `hold-${++S.holdN}`;
        const ch = {
          id: channelId,
          kind: 'fairy-ward',
          role: 'fairy-ward',
          playerId: pid,
          itemId: null,
          nodeId: WARD_NODE,
          startedAt: S.vt,
          completeAt: S.vt + BANISH_DURATION_MS,
          leaseExpiresAt: S.vt + HOLD_LEASE_MS,
          holdAcknowledgedAt: S.vt,
          stopGeneration: S.stopGeneration,
        };
        S.holds.set(pid, ch);
        const nowHolds = getWardBanishHolds();
        noteNoise(WARD_NODE, { realOrFake: 'real', sourcePlayerId: pid });
        log('fairy-ward-started', {
          channelId,
          role: 'fairy-ward',
          playerId: pid,
          nodeId: WARD_NODE,
          wardHolderId: nowHolds.wardHold ? nowHolds.wardHold.playerId : null,
          banishHolderId: nowHolds.banishHold ? nowHolds.banishHold.playerId : null,
          leaseExpiresAt: ch.leaseExpiresAt,
        });
        return ok({
          channelId,
          role: 'fairy-ward',
          nodeId: WARD_NODE,
          completeAt: ch.completeAt,
          leaseExpiresAt: ch.leaseExpiresAt,
          wardHolderId: nowHolds.wardHold ? nowHolds.wardHold.playerId : null,
          banishHolderId: nowHolds.banishHold ? nowHolds.banishHold.playerId : null,
          dualWardBanishMs: S.boss.dualWardBanishMs,
          banishDurationMs: BANISH_DURATION_MS,
        });
      }
      case 'beginFairyBanish': {
        const d = needUp(); if (d) return d;
        if (ph !== 'R3') return fail('WRONG_PHASE', 'Fairy Banish is performed in R3');
        if (isBossDone()) return fail('ALREADY_COMPLETED', 'the Fairy Queen encounter is already over');
        if (S.boss.removedVoters.has(pid)) return fail('VOTER_REMOVED', 'you were removed from the voting circle');
        if (!S.boss.changelingExposed) return fail('CHANGELING_NOT_EXPOSED', 'expose the changeling first');
        if (!S.boss.trueNameSpoken) return fail('TRUE_NAME_NOT_SPOKEN', 'speak the True Name at spine first');
        if (S.holds.has(pid)) return fail('ALREADY_CHANNELLING', 'already performing a ritual hold');
        if (S.revives.some((r) => r.reviverId === pid)) return fail('CHANNEL_BUSY', 'already performing a revive');
        if (p.nodeId !== BANISH_NODE) return fail('WRONG_NODE', `move to ${BANISH_NODE} to banish the Fairy Queen`);

        const { banishHold } = getWardBanishHolds();
        if (banishHold) return fail('SLOT_OCCUPIED', 'fairy-banish is already held by another voter');

        const channelId = `hold-${++S.holdN}`;
        const ch = {
          id: channelId,
          kind: 'fairy-banish',
          role: 'fairy-banish',
          playerId: pid,
          itemId: null,
          nodeId: BANISH_NODE,
          startedAt: S.vt,
          completeAt: S.vt + BANISH_DURATION_MS,
          leaseExpiresAt: S.vt + HOLD_LEASE_MS,
          holdAcknowledgedAt: S.vt,
          stopGeneration: S.stopGeneration,
        };
        S.holds.set(pid, ch);
        const nowHolds = getWardBanishHolds();
        noteNoise(BANISH_NODE, { realOrFake: 'real', sourcePlayerId: pid });
        log('fairy-banish-started', {
          channelId,
          role: 'fairy-banish',
          playerId: pid,
          nodeId: BANISH_NODE,
          wardHolderId: nowHolds.wardHold ? nowHolds.wardHold.playerId : null,
          banishHolderId: nowHolds.banishHold ? nowHolds.banishHold.playerId : null,
          leaseExpiresAt: ch.leaseExpiresAt,
          soloMode: S.boss.soloMode,
        });
        return ok({
          channelId,
          role: 'fairy-banish',
          nodeId: BANISH_NODE,
          completeAt: ch.completeAt,
          leaseExpiresAt: ch.leaseExpiresAt,
          wardHolderId: nowHolds.wardHold ? nowHolds.wardHold.playerId : null,
          banishHolderId: nowHolds.banishHold ? nowHolds.banishHold.playerId : null,
          dualWardBanishMs: S.boss.dualWardBanishMs,
          banishDurationMs: BANISH_DURATION_MS,
          soloMode: S.boss.soloMode,
        });
      }
      case 'finishFairyBanish': {
        const d = needUp(); if (d) return d;
        if (ph !== 'R3') return fail('WRONG_PHASE', 'Fairy Banish is performed in R3');
        if (isBossDone()) return fail('ALREADY_COMPLETED', 'the Fairy Queen encounter is already over');
        if (S.boss.removedVoters.has(pid)) return fail('VOTER_REMOVED', 'you were removed from the voting circle');
        const ch = S.holds.get(pid);
        if (!ch || ch.kind !== 'fairy-banish') return fail('NO_ACTIVE_HOLD', 'no active fairy-banish hold');
        if (!matchesChannel(ch, cmd)) {
          return fail('STALE_CHANNEL', 'confirmation belongs to another hold');
        }
        if (!S.boss.changelingExposed) return fail('CHANGELING_NOT_EXPOSED', 'expose the changeling first');
        if (!S.boss.trueNameSpoken) return fail('TRUE_NAME_NOT_SPOKEN', 'speak the True Name at spine first');

        const { wardHold, banishHold, active } = getWardBanishHolds();
        if (!active) {
          return fail(
            'NEED_WARD_AND_BANISH',
            'a distinct living voter must hold fairy-ward at spine while you hold fairy-banish at mouth',
          );
        }
        if (S.boss.dualWardBanishMs < BANISH_DURATION_MS) {
          return fail('HOLD_TOO_SHORT', 'two seconds of simultaneous ward and banish hold required');
        }

        const wardHolderId = wardHold ? wardHold.playerId : null;
        const banishHolderId = banishHold.playerId;
        const overlapMs = S.boss.dualWardBanishMs;
        S.holds.delete(banishHolderId);
        if (wardHolderId) S.holds.delete(wardHolderId);

        S.boss.banished = true;
        S.boss.banishedBy = wardHolderId ? [wardHolderId, banishHolderId] : [banishHolderId];
        S.boss.banishedAt = S.vt;
        S.boss.banishCommandId = cmd.commandId;
        S.boss.outcome = BANISHED_OUTCOME;
        S.boss.completedAt = S.vt;

        noteNoise(BANISH_NODE, { realOrFake: 'real', loud: true, radius: null, sourcePlayerId: pid });
        log('fairy-queen-banished', {
          by: pid,
          wardHolderId,
          banishHolderId,
          wardNodeId: WARD_NODE,
          banishNodeId: BANISH_NODE,
          dualWardBanishMs: overlapMs,
          soloMode: S.boss.soloMode,
          outcome: BANISHED_OUTCOME,
        });
        return ok({
          completed: true,
          outcome: BANISHED_OUTCOME,
          wardHolderId,
          banishHolderId,
          wardNodeId: WARD_NODE,
          banishNodeId: BANISH_NODE,
          dualWardBanishMs: overlapMs,
          soloMode: S.boss.soloMode,
        });
      }
      case 'holdAck': {
        const d = needUp(); if (d) return d;
        const ch = S.holds.get(pid);
        if (!ch) return fail('NO_ACTIVE_HOLD', 'no active hold to acknowledge');
        if (!matchesChannel(ch, cmd)) {
          return fail('STALE_CHANNEL', 'heartbeat belongs to another hold');
        }
        if (ch.stopGeneration !== S.stopGeneration) {
          cancelHold(pid, 'stop-generation');
          return fail('STALE_GENERATION', 'hold belongs to an older stop generation');
        }
        if (!isRitualOpen() || !isValidRitualHolder(ch)) {
          cancelHold(pid, 'invalidated');
          return fail('NO_ACTIVE_HOLD', 'the ritual hold is no longer active');
        }
        ch.holdAcknowledgedAt = S.vt;
        ch.leaseExpiresAt = S.vt + HOLD_LEASE_MS;
        return ok({
          acked: true,
          channelId: ch.id,
          role: ch.role || null,
          leaseExpiresAt: ch.leaseExpiresAt,
          dualWardBanishMs: S.boss.dualWardBanishMs,
        });
      }
      case 'cancel': {
        const ch = S.holds.get(pid);
        if (!ch) return ok({ cancelled: false, alreadyStopped: S.stopped });
        if (!matchesChannel(ch, cmd)) {
          return fail('STALE_CHANNEL', 'cancel belongs to another hold');
        }
        cancelHold(pid, 'cancel');
        return ok({ cancelled: true, channelId: ch.id, role: ch.role || null });
      }
      case 'strike': {
        const d = needUp(); if (d) return d;
        if (typeof cmd.targetId !== 'string' || !cmd.targetId.trim()) return fail('INVALID_COMMAND', 'targetId required');
        const tid = cmd.targetId.trim();
        const iron = findCarriedItem(pid, 'COLD_IRON');
        const ironBonus = iron && !iron.spent && iron.uses > 0 ? COLD_IRON_BONUS : 0;
        const dmg = force(S, CFG.STRIKE_DAMAGE) + ironBonus;

        if (tid === 'fairy-queen') {
          if (ph !== 'R2' && ph !== 'R3') return fail('WRONG_PHASE', 'the Fairy Queen can only be struck in R2/R3');
          if (hops(p.nodeId, S.cur.getNodeId()) > CFG.STRIKE_RANGE_HOPS) return fail('OUT_OF_RANGE', 'too far from the Fairy Queen');
          if (S.vt - (S.strikeAt[pid] === undefined ? -Infinity : S.strikeAt[pid]) < CFG.STRIKE_COOLDOWN_MS) {
            return fail('COOLDOWN', 'strike is cooling down');
          }
          S.strikeAt[pid] = S.vt;
          const damageDealt = Math.min(S.boss.hp, dmg);
          S.boss.hp = Math.max(0, S.boss.hp - dmg);
          log('fairy-struck', {
            playerId: pid,
            targetId: 'fairy-queen',
            damage: dmg,
            ironBonus,
            coldIron: ironBonus > 0,
            damageDealt,
            hp: S.boss.hp,
            maxHp: S.boss.maxHp,
          });
          return ok({
            targetId: 'fairy-queen',
            damage: dmg,
            ironBonus,
            coldIron: ironBonus > 0,
            damageDealt,
            hp: S.boss.hp,
            maxHp: S.boss.maxHp,
            fairyState: S.cur.getCreatureState(),
          });
        }

        if (ph !== 'R1' && ph !== 'R2') return fail('WRONG_PHASE', 'no glamour wisps or bramble sprites to strike right now');
        const pool = activeEnemies();
        const target = pool.find((e) => e.id === tid);
        if (!target) return fail('NOT_IN_WAVE', 'that target is not active in the current wave');
        if (target.status === 'DEAD') return fail('TARGET_DEAD', 'that target is already dead');
        if (hops(p.nodeId, target.nodeId) > CFG.STRIKE_RANGE_HOPS) return fail('OUT_OF_RANGE', 'too far from the target');
        if (S.vt - (S.strikeAt[pid] === undefined ? -Infinity : S.strikeAt[pid]) < CFG.STRIKE_COOLDOWN_MS) {
          return fail('COOLDOWN', 'strike is cooling down');
        }
        S.strikeAt[pid] = S.vt;
        target.health = Math.max(0, target.health - dmg);
        if (target.health === 0) target.status = 'DEAD';
        log('enemy-struck', {
          playerId: pid,
          targetId: target.id,
          kind: target.kind,
          damage: dmg,
          ironBonus,
          remainingHealth: target.health,
          dead: target.status === 'DEAD',
        });
        if (target.status === 'DEAD') {
          for (const a of S.attacks.filter((x) => x.creatureId === target.id)) dropAttack(a, 'enemy-dead');
        }
        return ok({
          targetId: target.id,
          damage: dmg,
          ironBonus,
          remainingHealth: target.health,
          dead: target.status === 'DEAD',
        });
      }
      case 'sidestep': {
        const d = needUp(); if (d) return d;
        return runSidestep(pid);
      }
      case 'hitFairy': {
        const d = needUp(); if (d) return d;
        if (ph !== 'R2' && ph !== 'R3') return fail('WRONG_PHASE', 'the Fairy Queen can only be struck in R2/R3');
        if (hops(p.nodeId, S.cur.getNodeId()) > HIT_RANGE_HOPS) return fail('OUT_OF_RANGE', 'too far from the Fairy Queen');

        const wantsIron = cmd.itemId === 'cold-iron-nail';
        let usedItem = null;
        let coldIron = false;
        let amount;

        if (wantsIron) {
          usedItem = findCarriedItem(pid, 'COLD_IRON', 'cold-iron-nail');
          if (!usedItem) return fail('ITEM_NOT_CARRIED', 'you must carry Cold Iron Nail');
          amount = cmd.amount === undefined ? CFG.STRIKE_DAMAGE + COLD_IRON_BONUS : cmd.amount;
          if (!Number.isInteger(amount) || amount < 1 || amount > 200) {
            return fail('INVALID_COMMAND', 'amount 1..200 required');
          }
          coldIron = true;
        } else {
          const carriedIron = findCarriedItem(pid, 'COLD_IRON');
          coldIron = Boolean(carriedIron || cmd.coldIron === true);
          const defaultAmt = CFG.STRIKE_DAMAGE + (carriedIron ? COLD_IRON_BONUS : 0);
          amount = cmd.amount === undefined ? defaultAmt : cmd.amount;
          if (!Number.isInteger(amount) || amount < 1 || amount > 200) {
            return fail('INVALID_COMMAND', 'amount 1..200 required');
          }
          usedItem = carriedIron;
        }

        const damageDealt = Math.min(S.boss.hp, amount);
        S.boss.hp = Math.max(0, S.boss.hp - amount);
        log('fairy-hit', {
          playerId: pid,
          itemId: usedItem ? usedItem.id : null,
          amount,
          coldIron,
          damageDealt,
          hp: S.boss.hp,
          maxHp: S.boss.maxHp,
        });
        return ok({
          itemId: usedItem ? usedItem.id : null,
          amount,
          coldIron,
          damageDealt,
          hp: S.boss.hp,
          maxHp: S.boss.maxHp,
          fairyState: S.cur.getCreatureState(),
        });
      }
      case 'revive': {
        const d = needUp(); if (d) return d;
        const target = player(cmd.targetId);
        if (!PLAY.includes(ph)) return fail('WRONG_PHASE', 'no revives outside a round');
        if (!target || !target.downed) return fail('NOT_DOWNED', 'target is not down');
        if (p.nodeId !== target.nodeId) return fail('WRONG_NODE', 'reach the downed player first');
        if (S.holds.has(pid) || S.revives.some((r) => r.reviverId === pid)) {
          return fail('CHANNEL_BUSY', 'already performing a hold or revive');
        }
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
    const hold = S.holds.get(pid);
    const renewal = hold?.renewals?.find(([id]) => id === cmd.commandId);
    if (renewal) return Object.assign({}, clone(renewal[1]), { replayed: true });
    const key = `${pid}:${cmd.commandId}`;
    if (S.seen.has(key)) {
      return Object.assign({}, clone(S.seen.get(key)), { replayed: true });
    }
    const result = runCommand(pid, cmd);
    if (cmd.type === 'holdAck' && result.ok) {
      // Keep accepted heartbeats with their channel after the shared replay cache evicts them.
      (hold.renewals ??= []).push([cmd.commandId, clone(result)]);
    }
    S.seen.set(key, clone(result));
    if (S.seen.size > MAX_SEEN) S.seen.delete(S.seen.keys().next().value);
    if (!S.hostPaused) validateChannels();
    if (!S.stopped) checkProgress();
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
    });
    if (!S.host) S.host = id;
    const lobbyMax = S.players.size <= 1 ? BOSS_HP_SOLO : BOSS_HP_PARTY;
    S.boss.maxHp = lobbyMax;
    S.boss.hp = lobbyMax;
    syncBrainPlayers();
    return ok({ playerId: id, nodeId: 'hall' });
  }

  function setConnected(pid, connected, real) {
    if (Number.isFinite(real)) advanceTo(real);
    const p = player(pid);
    if (!p) return fail('UNKNOWN_PLAYER', `unknown player ${pid}`);
    p.connected = !!connected;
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
    } else {
      if (pid === S.host && S.pauseOnHostDisconnect && S.camp && !TERMINAL.includes(S.camp.phase) && !S.stopped && !S.hostPaused) {
        // Freeze play clock, dual-hold overlap timer, hold leases, and breathers
        S.hostPaused = true;
        log('host-paused', { playerId: pid });
      } else {
        cancelPlayerChannels(pid, 'disconnected');
        if (!S.hostPaused) validateChannels();
      }
    }
    syncBrainPlayers();
    log(p.connected ? 'reconnected' : 'disconnected', { playerId: pid });
    if (p.connected && pid === S.host) checkPendingRoster();
    return ok({ playerId: pid, connected: p.connected });
  }

  function checkPendingRoster() {
    if (!S.checkRosterOnResume || S.hostPaused || S.stopped) return;
    S.checkRosterOnResume = false;
    checkRosterAfterExpiry();
  }

  function checkRosterAfterExpiry() {
    if (!S.players.size || !PLAY.includes(phase())) return;
    if (!S.boss.soloMode && !isBossDone()) {
      const count = eligibleVoters().length;
      if (count < 2) return failCircleBroken(count);
    }
    checkLose();
  }

  function expireSeat(pid, real) {
    return expireSeats([pid], real);
  }

  // The host owns the reconnect deadline. Settle all its due reservations together
  // so neither the secret role nor host authority can pass through a departing seat.
  function expireSeats(ids, real) {
    const due = new Set(Array.isArray(ids) ? ids : []);
    const expired = new Set(playersSorted().filter((p) => !p.connected && due.has(p.id)).map((p) => p.id));
    if (Number.isFinite(real)) {
      if (expired.size) expiryAtVt = S.vt + (real - S.lastReal);
      try { advanceTo(real); } finally { expiryAtVt = null; }
    }
    if (!expired.size) return { ok: false, expired: false };

    // Put each item back at its owner's last physical node before removing anyone.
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
      S.boss.removedVoters.delete(pid);
    }
    S.revives = S.revives.filter((r) => !expired.has(r.reviverId) && !expired.has(r.targetId));
    for (const a of S.attacks.slice()) {
      if (expired.has(a.targetId)) dropAttack(a, 'seat-expired');
    }
    syncBrainPlayers();

    // Handle roster shrink & changeling reassignment without ANY observable difference
    // between expiring the changeling vs expiring a non-changeling (strict privacy).
    const remaining = playersSorted();
    if (!S.boss.soloMode && S.camp && !TERMINAL.includes(activeLogicalPhase())) {
      if (remaining.length === 1 && !S.boss.changelingExposed && !S.boss.removedVoters.has(remaining[0].id)) {
        // Convert to solo decoy path so the lone remaining eligible player is not soft-locked.
        S.boss.soloMode = true;
        S.boss.changelingId = DECOY_TARGET_ID;
      } else if (!S.boss.changelingExposed && expired.has(S.boss.changelingId)) {
        const eligiblePool = remaining.filter((x) => !S.boss.removedVoters.has(x.id));
        if (eligiblePool.length > 0) {
          S.boss.changelingReassignCount += 1;
          const rng = createMulberry32(S.opts.seed, S.opts.matchNonce + S.boss.changelingReassignCount * 7919);
          S.boss.changelingId = eligiblePool[rng.int(eligiblePool.length)].id;
        } else {
          S.boss.changelingId = null;
        }
      } else if (remaining.length === 0) {
        S.boss.changelingId = null;
      }
    }

    // Neutral event emitted identically on EVERY seat expiry (never leaks changeling status).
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
          S.hostPaused = true;
          hostResumed = false;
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
    S.checkRosterOnResume = PLAY.includes(activeLogicalPhase()) && remaining.length > 0;
    checkPendingRoster();
    return { ok: true, expired: true, promotedHost, hostResumed };
  }

  // ------------------------------------------------------------ snapshot (strict per-viewer privacy)
  function getSnapshot(pid) {
    const ph = phase();
    const me = player(pid);
    const myHold = me ? S.holds.get(me.id) || null : null;
    const bState = S.cur.getState();

    // STRICT PRIVACY: players[] NEVER exposes changeling identity!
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

    const { wardHold, banishHold } = getWardBanishHolds();

    const fairy = {
      species: 'fairy-queen',
      nodeId: bState.nodeId,
      state: bState.state,
      frozen: S.stopped || S.hostPaused || !isPlay(S) || bState.state === 'Stunned',
      lastKnown: bState.lastKnown ? { nodeId: bState.lastKnown.nodeId, realOrFake: bState.lastKnown.realOrFake } : null,
    };

    // STRICT PRIVACY: exposedChangelingId is null until changelingExposed === true!
    const fairyStatus = {
      hp: S.boss.hp,
      maxHp: S.boss.maxHp,
      changelingExposed: S.boss.changelingExposed,
      exposedChangelingId: S.boss.changelingExposed ? S.boss.changelingId : null,
      removedVoterIds: Array.from(S.boss.removedVoters).sort(),
      eligibleVoterCount: eligibleVoters().length,
      trueNameSpoken: S.boss.trueNameSpoken,
      wardAvailable: isWardAvailable(),
      banishAvailable: isBanishAvailable(),
      wardHolderId: wardHold ? wardHold.playerId : null,
      banishHolderId: banishHold ? banishHold.playerId : null,
      dualWardBanishMs: S.boss.dualWardBanishMs,
      banishDurationMs: BANISH_DURATION_MS,
      wardNodeId: WARD_NODE,
      banishNodeId: BANISH_NODE,
      soloMode: S.boss.soloMode,
      decoyNodeId: S.boss.soloMode ? DECOY_NODE : null,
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

    const waveView = (activeLogicalPhase() === 'R2' && S.spriteWaves)
      ? {
          index: Math.min(S.spriteWaves.currentWaveIndex + 1, S.spriteWaves.waves.length),
          total: S.spriteWaves.waves.length,
          remainingAlive: enemies.filter((e) => e.alive).length,
        }
      : null;

    const strikeTargets = [];
    if (me && !me.downed && PLAY.includes(ph)) {
      for (const e of enemies) {
        if (e.alive && hops(me.nodeId, e.nodeId) <= CFG.STRIKE_RANGE_HOPS) strikeTargets.push(e.id);
      }
      if ((ph === 'R2' || ph === 'R3') && hops(me.nodeId, bState.nodeId) <= HIT_RANGE_HOPS) {
        strikeTargets.push('fairy-queen');
      }
    }

    const snap = {
      type: 'snapshot',
      scenarioId: SCENARIO_ID,
      at: S.vt,
      stopGeneration: S.stopGeneration,
      round: {
        id: 'FAIRY',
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
        connected: me.connected,
        trackingState: me.trackingState,
        trackingImmune: me.trackingImmune,
        inventory: inventoryOf(me.id),
        // STRICT PER-VIEWER PRIVACY: true ONLY for the changeling themselves!
        isChangeling: Boolean(S.boss.changelingId && me.id === S.boss.changelingId),
        removedFromCircle: S.boss.removedVoters.has(me.id),
        hold: myHold ? {
          id: myHold.id,
          kind: myHold.kind,
          role: myHold.role || null,
          itemId: myHold.itemId,
          nodeId: myHold.nodeId,
          startedAt: myHold.startedAt,
          completeAt: myHold.completeAt,
          leaseExpiresAt: myHold.leaseExpiresAt,
          remainingMs: (myHold.kind === 'fairy-ward' || myHold.kind === 'fairy-banish')
            ? Math.max(0, BANISH_DURATION_MS - S.boss.dualWardBanishMs)
            : Math.max(0, myHold.completeAt - S.vt),
        } : null,
      } : null,
      players,
      items,
      nodes,
      fairy,
      creature: clone(fairy),
      haunt: {
        scenarioId: SCENARIO_ID,
        phase: ph,
        host: S.host,
        hostPaused: S.hostPaused,
        pauseReason: S.hostPaused ? 'host-disconnected' : null,
        prep: { found: S.found.length, need: PREP_FOUND_MIN, foundIds: S.found.slice() },
        fairy: fairyStatus,
        boss: clone(fairyStatus),
        wave: waveView,
        breather: ph.startsWith('BREATHER') ? { remainingMs: Math.max(0, BREATHER_MS - S.breatherElapsed) } : null,
        holds: Array.from(S.holds.values()).map((h) => ({
          id: h.id,
          kind: h.kind,
          role: h.role || null,
          playerId: h.playerId,
          itemId: h.itemId,
          nodeId: h.nodeId,
          startedAt: h.startedAt,
          completeAt: h.completeAt,
          leaseExpiresAt: h.leaseExpiresAt,
          remainingMs: (h.kind === 'fairy-ward' || h.kind === 'fairy-banish')
            ? Math.max(0, BANISH_DURATION_MS - S.boss.dualWardBanishMs)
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
    return snap;
  }

  // ------------------------------------------------------------ checkpoint / restore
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
      wisps: S.wisps,
      spriteWaves: S.spriteWaves,
      boss: {
        hp: S.boss.hp,
        maxHp: S.boss.maxHp,
        soloMode: S.boss.soloMode,
        changelingId: S.boss.changelingId,
        changelingReassignCount: S.boss.changelingReassignCount,
        changelingExposed: S.boss.changelingExposed,
        exposedBy: S.boss.exposedBy,
        exposedAt: S.boss.exposedAt,
        removedVoterIds: Array.from(S.boss.removedVoters).sort(),
        trueNameSpoken: S.boss.trueNameSpoken,
        trueNameSpokenBy: S.boss.trueNameSpokenBy,
        trueNameSpokenAt: S.boss.trueNameSpokenAt,
        dualWardBanishMs: S.boss.dualWardBanishMs,
        banished: S.boss.banished,
        banishedBy: S.boss.banishedBy,
        banishedAt: S.boss.banishedAt,
        banishCommandId: S.boss.banishCommandId,
        outcome: S.boss.outcome,
        completedAt: S.boss.completedAt,
      },
      holds: Array.from(S.holds.values()),
      holdN: S.holdN,
      revives: S.revives,
      breatherElapsed: S.breatherElapsed,
      attacks: S.attacks,
      atkN: S.atkN,
      nextEnemyAttackAt: S.nextEnemyAttackAt,
      nextQueenLureAt: S.nextQueenLureAt,
      strikeAt: S.strikeAt,
      stopped: S.stopped,
      stopGeneration: S.stopGeneration,
      stoppedAt: S.stoppedAt,
      stoppedBy: S.stoppedBy,
      checkRosterOnResume: S.checkRosterOnResume || undefined,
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
      trackingState: p.trackingState || 'tracking',
      trackingLostAtVt: p.trackingLostAtVt ?? null,
      trackingImmune: Boolean(p.trackingImmune),
    })]));
    S.items = new Map(c.items.map((it) => [it.id, Object.assign({ reusable: false }, it)]));
    S.found = c.found || [];
    S.camp = c.camp ? CAMP.restoreCampaign(c.camp) : null;
    S.preStopCamp = c.preStopCamp ? CAMP.restoreCampaign(c.preStopCamp) : null;
    S.wisps = c.wisps || [];
    S.spriteWaves = c.spriteWaves || null;
    const cb = c.boss || {};
    S.boss = {
      hp: cb.hp ?? BOSS_HP_PARTY,
      maxHp: cb.maxHp ?? BOSS_HP_PARTY,
      soloMode: Boolean(cb.soloMode),
      changelingId: cb.changelingId ?? null,
      changelingReassignCount: cb.changelingReassignCount || 0,
      changelingExposed: Boolean(cb.changelingExposed),
      exposedBy: cb.exposedBy ?? null,
      exposedAt: cb.exposedAt ?? null,
      removedVoters: new Set(Array.isArray(cb.removedVoterIds) ? cb.removedVoterIds : []),
      trueNameSpoken: Boolean(cb.trueNameSpoken),
      trueNameSpokenBy: cb.trueNameSpokenBy ?? null,
      trueNameSpokenAt: cb.trueNameSpokenAt ?? null,
      dualWardBanishMs: cb.dualWardBanishMs || 0,
      banished: Boolean(cb.banished),
      banishedBy: cb.banishedBy ?? null,
      banishedAt: cb.banishedAt ?? null,
      banishCommandId: cb.banishCommandId ?? null,
      outcome: cb.outcome ?? null,
      completedAt: cb.completedAt ?? null,
    };
    S.holds = new Map((c.holds || []).map((h) => [h.playerId, h]));
    S.holdN = c.holdN || 0;
    // Older saves could contain a hold and revives for the same seat, or multiple revives.
    // Keep the hold and discard ambiguous revive progress so it cannot complete after restore.
    const savedRevives = c.revives || [];
    S.revives = savedRevives.filter((r) => !S.holds.has(r.reviverId)
      && !savedRevives.some((other) => other !== r && other.reviverId === r.reviverId));
    S.breatherElapsed = c.breatherElapsed || 0;
    S.attacks = c.attacks || [];
    S.atkN = c.atkN || 0;
    S.nextEnemyAttackAt = c.nextEnemyAttackAt || 0;
    S.nextQueenLureAt = c.nextQueenLureAt || 0;
    S.strikeAt = c.strikeAt || {};
    S.stopped = Boolean(c.stopped);
    S.stopGeneration = c.stopGeneration || 0;
    S.stoppedAt = c.stoppedAt ?? null;
    S.stoppedBy = c.stoppedBy ?? null;
    S.checkRosterOnResume = Boolean(c.checkRosterOnResume);
    S.hostPaused = Boolean(c.hostPaused);
    S.pauseOnHostDisconnect = c.pauseOnHostDisconnect !== false;
    if (Number.isFinite(c.trackingImmunityDelayMs) && c.trackingImmunityDelayMs >= 0) {
      S.trackingImmunityDelayMs = c.trackingImmunityDelayMs;
    }
    S.seen = new Map(c.seen || []);
    S.log = c.log || [];
    S.savedBrain = c.savedBrain || null;
    S.cur = brainLib.restoreBrain(c.brain, { graph: S.graph, positions: S.positions });
    // Older saves gave both roles the entire ritual duration on top of the initial lease.
    // Clamp to the last real signal and sweep now, before a same-tick finish or ack can spend stale overlap.
    for (const ch of S.holds.values()) {
      if (!ch.renewals) {
        // Older checkpoints kept acknowledgements only in the shared replay cache.
        const prefix = `${ch.playerId}:`;
        const renewals = Array.from(S.seen)
          .filter(([key, result]) => key.startsWith(prefix) && result?.acked && result.channelId === ch.id)
          .map(([key, result]) => [key.slice(prefix.length), result]);
        if (renewals.length) ch.renewals = renewals;
      }
      const signal = ch.holdAcknowledgedAt ?? ch.startedAt;
      const valid = Number.isFinite(ch.startedAt) && Number.isFinite(signal) && signal >= ch.startedAt && signal <= S.vt;
      ch.leaseExpiresAt = valid && Number.isFinite(ch.leaseExpiresAt) ? Math.min(ch.leaseExpiresAt, signal + HOLD_LEASE_MS) : S.vt;
    }
    expireHolds();
    if (!S.hostPaused) {
      validateRitualHolds();
      if (isRitualOpen() && !getWardBanishHolds().active) S.boss.dualWardBanishMs = 0;
    }
    return api;
  }

  S = build(options);
  const api = {
    _live: () => S, // haunt-shop.js and haunt-bag.js only
    _drop: dropAttack,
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
  createFairyHaunt,
  createHaunt: createFairyHaunt,
  SCENARIO_ID,
  DEFINITION_ID,
  WARD_NODE,
  BANISH_NODE,
  TRUE_NAME_NODE,
  DECOY_NODE,
  DECOY_TARGET_ID,
  BANISH_DURATION_MS,
  BOSS_HP_PARTY,
  BOSS_HP_SOLO,
  COLD_IRON_BONUS,
  ROWAN_CHARM_STUN_MS,
  FAIRY_MELEE_DAMAGE,
  BANISHED_OUTCOME,
  CIRCLE_BROKEN_OUTCOME,
  HOLD_LEASE_MS,
  PREP_FOUND_MIN,
  BREATHER_MS,
  R1_WISP_COUNT,
  R2_WAVES,
  SPRITES_PER_WAVE,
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
  HAUNT_FINALES,
};
