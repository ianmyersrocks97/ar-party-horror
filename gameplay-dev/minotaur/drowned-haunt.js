'use strict';

/*
 * Drowned Ghost full-haunt authoritative loop director (H4-03.drowned-seal —
 * Drowned Ghost: Salt, Pour, and Carry).
 *
 * Pure, clock-injected (`advanceTo(realMs)`), seeded deterministic RNG (no
 * Date.now, no Math.random). Reuses brain.js (Drowned Ghost movement/patrol/
 * chase/stun/attack), campaign-lifecycle.cjs (multi-round phases), fixture.js
 * (graph), contract.cjs (metric room layouts), and haunt-finales.json
 * (H4-03.drowned-seal role nodes, hold durations, and countdown timers).
 *
 * Designed for location-based phone AR with minimal touchscreen interaction:
 * rising floodwaters spread BFS-style from corner-a across room nodes, pushing
 * players to physically relocate to dry ground while completing the ritual.
 *
 * Flow:
 *   LOBBY -> begin -> PREP (pick up >= 2 ritual items: sea-salt, blessing-flask, silver-bell)
 *   -> start -> R1 (3 Tide Wraiths patrolling & telegraphing surge-dashes)
 *   -> BREATHER_1 (45s, full heal)
 *   -> R2 (2 waves x 2 Undertow Shades + rising flood warning every 15s, receding on breather)
 *   -> BREATHER_2 (45s, full heal)
 *   -> R3 (Drowned Ghost Finale: 240s solo / 180s multiplayer timer;
 *      Step 1 Salt 5s at tribute-door w/ sea-salt ->
 *      Step 2 Pour 3s at mouth w/ blessing-flask [distinct player in MP] ->
 *      Step 3 Carry drowned-relic from hall to corner-b & Place 3s [2s + 50% carry penalty;
 *      distinct role in MP; dropping relic returns it to hall and raises waterLevel +1])
 *   -> COMPLETE (DROWNED_SEALED) | FAILED (DROWNED_SUBMERGED / ALL_DOWNED) | STOPPED.
 */

const { buildGraph, MAX_SEEN } = require('./engine.js');
const brainLib = require('./brain.js');
const fixture = require('./fixture.js');
const contract = require('../minotaur-scene/sandbox/contract.cjs');
const CAMP = require('../minotaur-scene/sandbox/content/campaign-lifecycle.cjs');
const FINALES_CONFIG = require('../minotaur-scene/sandbox/content/haunt-finales.json');

const DROWNED_SCENARIO = FINALES_CONFIG.scenarios.find((s) => s.id === 'H4-03.drowned-seal');

const SCENARIO_ID = DROWNED_SCENARIO.id;                            // 'H4-03.drowned-seal'
const DEFINITION_ID = 'campaign.tribute-is-due.draft';              // campaign-lifecycle.cjs infrastructure definition
const SEALED_OUTCOME = 'DROWNED_SEALED';
const SUBMERGED_OUTCOME = 'DROWNED_SUBMERGED';

const SALT_NODE = DROWNED_SCENARIO.roles['drowned-salt'];           // 'tribute-door'
const POUR_NODE = DROWNED_SCENARIO.roles['drowned-pour'];           // 'mouth'
const RELIC_SPAWN_NODE = 'hall';
const PLACE_NODE = DROWNED_SCENARIO.roles['drowned-place'];         // 'corner-b'
const FLOOD_ORIGIN_NODE = 'corner-a';

const SALT_DURATION_MS = DROWNED_SCENARIO.saltDurationMs;           // 5000
const POUR_DURATION_MS = DROWNED_SCENARIO.pourDurationMs;           // 3000
const PLACE_DURATION_MS = DROWNED_SCENARIO.placeDurationMs;         // 2000
const CARRY_PLACE_DURATION_MS = Math.round(PLACE_DURATION_MS * 1.5); // 3000 (+50% while carrying)
const SOLO_TIMER_MS = DROWNED_SCENARIO.soloTimerMs;                 // 240000
const MULTIPLAYER_TIMER_MS = DROWNED_SCENARIO.multiplayerTimerMs;   // 180000
const MAX_WATER_LEVEL = 4;

const R2_FLOOD_EXPAND_EVERY_MS = 15000;
const FLOOD_DAMAGE_EVERY_MS = 3000;
const FLOOD_HP_DAMAGE = 8;
const FLOOD_SANITY_DAMAGE = 6;

const PREP_FOUND_MIN = 2;
const HOLD_LEASE_MS = 1500;
const BREATHER_MS = 45000;
const R1_WRAITH_COUNT = 3;
const R2_WAVES = 2;
const SHADES_PER_WAVE = 2;

const DROWNED_STUN_DAMAGE = 50;
const DROWNED_STUN_WINDOW_MS = 5000;
const DROWNED_STUN_MS = 2000;
const DROWNED_MELEE_DAMAGE = 20;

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
  WRAITH_HEALTH: 40,
  WRAITH_DAMAGE: 12,
  SHADE_HEALTH: 20,
  SHADE_DAMAGE: 15,
  DROWNED_SURGE_DAMAGE: 15,
  SURGE_TELEGRAPH_MS: 1500,
  SIDESTEP_EARLY_MS: 500,
  STUMBLE_MS: 2000,
  WRAITH_SURGE_EVERY_MS: 6000,
  SHADE_SURGE_EVERY_MS: 5000,
  DROWNED_SURGE_EVERY_MS: 7000,
  ENEMY_PATROL_EVERY_MS: 4000,
  STRIKE_COOLDOWN_MS: 1000,
  STRIKE_RANGE_HOPS: 1,
};
const CFG = ATTACK_CONFIG;

const ITEMS = [
  {
    id: 'sea-salt',
    typeId: 'SEA_SALT',
    label: 'Sea Salt',
    nodeId: 'corner-a',
    uses: 1,
    reusable: false,
    sanityCost: 0,
    cooldownMs: 0,
  },
  {
    id: 'blessing-flask',
    typeId: 'BLESSING_FLASK',
    label: 'Blessing Flask',
    nodeId: 'corner-b',
    uses: 1,
    reusable: false,
    sanityCost: 0,
    cooldownMs: 0,
  },
  {
    id: 'silver-bell',
    typeId: 'SILVER_BELL',
    label: 'Silver Bell',
    nodeId: 'mouth',
    uses: 1,
    reusable: true,
    sanityCost: 0,
    cooldownMs: 0,
  },
  {
    id: 'drowned-relic',
    typeId: 'DROWNED_RELIC',
    label: 'Drowned Relic',
    nodeId: RELIC_SPAWN_NODE,
    uses: 1,
    reusable: true,
    sanityCost: 0,
    cooldownMs: 0,
  },
];

const clone = (x) => JSON.parse(JSON.stringify(x));
const fail = (code, message) => ({ ok: false, error: { code, message } });
const ok = (extra) => Object.assign({ ok: true }, extra || {});

function computeFloodOrder(graph, originId) {
  const order = [];
  if (!graph.has(originId)) return order;
  const visited = new Set([originId]);
  const queue = [originId];
  while (queue.length) {
    const curId = queue.shift();
    const node = graph.get(curId);
    if (!node || node.forbidden) continue;
    order.push(curId);
    for (const nxt of node.connections) {
      if (visited.has(nxt)) continue;
      const target = graph.get(nxt);
      if (!target || target.forbidden) continue;
      visited.add(nxt);
      queue.push(nxt);
    }
  }
  return order;
}

function createDrownedHaunt(options = {}) {
  let S;

  // ------------------------------------------------------------ build / state
  function build(opts) {
    const layout = contract.layouts.find((l) => l.roomId === opts.roomId);
    if (!layout) throw new TypeError(`unknown room ${opts.roomId}`);
    const seed = (Number.isInteger(opts.seed) ? opts.seed : 0) >>> 0;
    const startAt = Number.isInteger(opts.startAt) ? opts.startAt : 0;
    const trackingImmunityDelayMs = Number.isFinite(opts.trackingImmunityDelayMs) && opts.trackingImmunityDelayMs >= 0
      ? opts.trackingImmunityDelayMs
      : TRACKING_IMMUNITY_DELAY_MS;
    const pauseOnHostDisconnect = opts.pauseOnHostDisconnect !== false;
    const savedOpts = { roomId: opts.roomId, seed, startAt, pauseOnHostDisconnect, trackingImmunityDelayMs };
    if (opts.positions && typeof opts.positions === 'object') savedOpts.positions = clone(opts.positions);

    const positions = opts.positions && typeof opts.positions === 'object'
      ? Object.assign(brainLib.positionsFromLayout(layout), clone(opts.positions))
      : brainLib.positionsFromLayout(layout);
    const graph = buildGraph(fixture.config().graph);
    const floodOrder = computeFloodOrder(graph, FLOOD_ORIGIN_NODE);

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
      floodOrder,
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
      wraiths: [],
      shadeWaves: null, // { currentWaveIndex, waves: [{ id, status, enemies: [...] }] }
      flood: {
        waterLevel: 0,
        floodedNodes: [],
        floodExpandEveryMs: null,
        nextFloodExpandAt: null,
        timerDurationMs: MULTIPLAYER_TIMER_MS,
        timerDeadlineAt: null,
        salted: false,
        saltedBy: null,
        saltedAt: null,
        poured: false,
        pouredBy: null,
        pouredAt: null,
        relicCarriedBy: null,
        relicNodeId: RELIC_SPAWN_NODE,
        placed: false,
        placedBy: null,
        placedAt: null,
        outcome: null,
      },
      holds: new Map(), // playerId -> hold
      holdN: 0,
      revives: [],
      breatherElapsed: 0,
      drownedHitWindow: [],
      attacks: [],
      atkN: 0,
      nextEnemyAttackAt: 0,
      nextGhostSurgeAt: 0,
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
    const failedPred = (e) => e.allDowned === true || e.submerged === true || e.timerExpired === true;
    st.rep = {
      PREP: CAMP.createPhaseReporter(D, 'PREP', (e) => e.ready === true),
      R1: CAMP.createPhaseReporter(D, 'R1', done),
      R2: CAMP.createPhaseReporter(D, 'R2', done),
      R3: CAMP.createPhaseReporter(D, 'R3', done),
      fail: {
        R1: CAMP.createPhaseReporter(D, 'R1', failedPred),
        R2: CAMP.createPhaseReporter(D, 'R2', failedPred),
        R3: CAMP.createPhaseReporter(D, 'R3', failedPred),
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
  const isNodeFlooded = (nodeId) => S.flood.floodedNodes.includes(nodeId);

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

  function canPerformPourRole(pid) {
    const living = upPlayers();
    if (living.length >= 2 && pid === S.flood.saltedBy) {
      return {
        allowed: false,
        message: 'in multiplayer a different living player must pour the blessing at mouth',
      };
    }
    return { allowed: true };
  }

  function canPerformPlaceRole(pid) {
    const living = upPlayers();
    if (living.length <= 1) return { allowed: true };
    if (living.length === 2) {
      if (pid === S.flood.pouredBy) {
        return {
          allowed: false,
          message: 'in 2-player games a different living player from the pourer must carry and place the relic',
        };
      }
      return { allowed: true };
    }
    // 3+ living connected players: must differ from both saltedBy and pouredBy when an eligible third player exists
    const eligibleThird = living.filter((pl) => pl.id !== S.flood.saltedBy && pl.id !== S.flood.pouredBy);
    if (eligibleThird.length > 0 && (pid === S.flood.saltedBy || pid === S.flood.pouredBy)) {
      return {
        allowed: false,
        message: 'in 3+ player games a distinct third living player must carry and place the relic',
      };
    }
    if (pid === S.flood.pouredBy) {
      return {
        allowed: false,
        message: 'a different living player from the pourer must carry and place the relic',
      };
    }
    return { allowed: true };
  }

  // ------------------------------------------------------------ flood / water level
  function syncFloodedNodes() {
    const count = Math.max(0, Math.min(S.flood.waterLevel, S.floodOrder.length));
    S.flood.floodedNodes = S.floodOrder.slice(0, count);
  }

  function resetFlood() {
    S.flood.waterLevel = 0;
    S.flood.floodedNodes = [];
    S.flood.floodExpandEveryMs = null;
    S.flood.nextFloodExpandAt = null;
    for (const p of S.players.values()) {
      p.floodExposureMs = 0;
    }
  }

  function failSubmerged(reason, evidence) {
    const ph = phase();
    if (!PLAY.includes(ph) || S.stopped) return false;
    S.flood.outcome = SUBMERGED_OUTCOME;
    S.camp = CAMP.failCampaign(S.camp, S.rep.fail[ph], evidence, S.real);
    cancelChannels(reason);
    S.cur.stop();
    log('failed', {
      outcome: SUBMERGED_OUTCOME,
      reason,
      waterLevel: S.flood.waterLevel,
      floodedNodes: S.flood.floodedNodes.slice(),
      timerRemainingMs: S.flood.timerDeadlineAt !== null ? Math.max(0, S.flood.timerDeadlineAt - S.vt) : null,
    });
    return true;
  }

  function raiseWaterLevel(reason, byPlayerId) {
    const ph = phase();
    if (!PLAY.includes(ph) || S.stopped) return false;
    S.flood.waterLevel = Math.min(MAX_WATER_LEVEL, S.flood.waterLevel + 1);
    syncFloodedNodes();
    log('flood-risen', {
      waterLevel: S.flood.waterLevel,
      maxWaterLevel: MAX_WATER_LEVEL,
      floodedNodes: S.flood.floodedNodes.slice(),
      reason,
      by: byPlayerId || null,
    });
    if (S.flood.waterLevel >= MAX_WATER_LEVEL) {
      failSubmerged('water-submerged', { submerged: true });
    }
    return true;
  }

  function handleRelicDrop(pid, reason) {
    const relic = S.items.get('drowned-relic');
    if (!relic || relic.state !== 'CARRIED' || relic.carriedBy !== pid) return false;
    const activeHold = S.holds.get(pid);
    if (activeHold && activeHold.kind === 'place') {
      cancelHold(pid, 'relic-dropped');
    }
    relic.state = 'STAGED';
    relic.carriedBy = null;
    relic.nodeId = RELIC_SPAWN_NODE;
    S.flood.relicCarriedBy = null;
    S.flood.relicNodeId = RELIC_SPAWN_NODE;
    log('relic-dropped', {
      playerId: pid,
      reason,
      relicNodeId: RELIC_SPAWN_NODE,
    });
    raiseWaterLevel(reason, pid);
    return true;
  }

  function updateFlood(dt) {
    const ph = phase();
    if (ph !== 'R2' && ph !== 'R3') return;

    // 1. Check R3 finale timer expiration first so exact-boundary timer expiry logs timer-expired
    if (ph === 'R3' && !S.flood.placed && S.flood.timerDeadlineAt !== null && S.vt >= S.flood.timerDeadlineAt) {
      failSubmerged('timer-expired', { timerExpired: true });
      return;
    }

    // 2. Periodic flood chill/drowning damage on nodes ALREADY flooded during this step (8 HP + 6 Sanity every 3000ms)
    if (S.flood.floodedNodes.length === 0) {
      for (const p of S.players.values()) p.floodExposureMs = 0;
    } else {
      for (const p of playersSorted()) {
        if (!p.connected || p.downed) {
          p.floodExposureMs = 0;
          continue;
        }
        if (!isNodeFlooded(p.nodeId)) {
          p.floodExposureMs = 0;
          continue;
        }
        if (p.trackingImmune) continue;
        p.floodExposureMs = (p.floodExposureMs || 0) + dt;
        while (p.floodExposureMs >= FLOOD_DAMAGE_EVERY_MS && !p.downed && PLAY.includes(phase())) {
          p.floodExposureMs -= FLOOD_DAMAGE_EVERY_MS;
          damage(p.id, FLOOD_HP_DAMAGE, 'flood-chill', {
            sanityDamage: FLOOD_SANITY_DAMAGE,
            interruptHold: false,
          });
        }
      }
      if (!PLAY.includes(phase())) return;
    }

    // 3. Deterministic BFS flood expansion cadence (newly flooded nodes begin accruing exposure after expansion)
    if (S.flood.nextFloodExpandAt !== null && S.flood.floodExpandEveryMs && S.vt >= S.flood.nextFloodExpandAt) {
      S.flood.nextFloodExpandAt += S.flood.floodExpandEveryMs;
      raiseWaterLevel('flood-cadence', null);
    }
  }

  // ------------------------------------------------------------ enemies (R1 Tide Wraiths / R2 Undertow Shades)
  function spawnR1Wraiths() {
    const pad = (v, w) => String(v).padStart(w, '0');
    const nodes = allowedNodeIds().filter((id) => id !== 'hall');
    S.wraiths = [];
    for (let i = 0; i < R1_WRAITH_COUNT; i += 1) {
      const id = `tide-wraith-${pad(i + 1, 2)}`;
      const nodeId = nodes[Math.floor(nextRand() * nodes.length)];
      S.wraiths.push({
        id,
        kind: 'tide-wraith',
        nodeId,
        health: CFG.WRAITH_HEALTH,
        damage: CFG.WRAITH_DAMAGE,
        status: 'ALIVE',
        stumbledUntil: 0,
        nextPatrolAt: S.vt + CFG.ENEMY_PATROL_EVERY_MS,
      });
    }
    S.nextEnemyAttackAt = S.vt + CFG.WRAITH_SURGE_EVERY_MS;
    log('wraiths-spawned', {
      count: S.wraiths.length,
      wraiths: S.wraiths.map((e) => ({ id: e.id, nodeId: e.nodeId })),
    });
  }

  function spawnR2ShadeWaves() {
    const pad = (v, w) => String(v).padStart(w, '0');
    const nodes = allowedNodeIds();
    const waves = [];
    for (let w = 0; w < R2_WAVES; w += 1) {
      const enemies = [];
      for (let i = 0; i < SHADES_PER_WAVE; i += 1) {
        const id = `r2-w${w + 1}-shade-${pad(i + 1, 2)}`;
        const nodeId = nodes[Math.floor(nextRand() * nodes.length)];
        enemies.push({
          id,
          kind: 'undertow-shade',
          nodeId,
          health: CFG.SHADE_HEALTH,
          damage: CFG.SHADE_DAMAGE,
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
    S.shadeWaves = { currentWaveIndex: 0, waves };
    S.nextEnemyAttackAt = S.vt + CFG.SHADE_SURGE_EVERY_MS;
    S.nextGhostSurgeAt = S.vt + CFG.DROWNED_SURGE_EVERY_MS;
    resetFlood();
    S.flood.floodExpandEveryMs = R2_FLOOD_EXPAND_EVERY_MS;
    S.flood.nextFloodExpandAt = S.vt + R2_FLOOD_EXPAND_EVERY_MS;
    log('wave-started', {
      waveId: waves[0].id,
      waveIndex: 1,
      totalWaves: R2_WAVES,
      count: waves[0].enemies.length,
    });
  }

  function activeEnemies() {
    const ph = activeLogicalPhase();
    if (ph === 'R1') return S.wraiths;
    if (ph === 'R2' && S.shadeWaves && S.shadeWaves.currentWaveIndex < S.shadeWaves.waves.length) {
      const wave = S.shadeWaves.waves[S.shadeWaves.currentWaveIndex];
      return wave && wave.status === 'ACTIVE' ? wave.enemies : [];
    }
    return [];
  }

  function enemyById(id) {
    for (const e of S.wraiths) if (e.id === id) return e;
    if (S.shadeWaves) {
      for (const w of S.shadeWaves.waves) {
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

  // ------------------------------------------------------------ Drowned Ghost stun/suppression
  function applyDrownedHit(pid, amount, source) {
    S.drownedHitWindow = S.drownedHitWindow.filter((h) => S.vt - h.at <= DROWNED_STUN_WINDOW_MS);
    S.drownedHitWindow.push({ at: S.vt, amount });
    const sum = S.drownedHitWindow.reduce((acc, h) => acc + h.amount, 0);
    const cState = S.cur.getCreatureState();
    let stunned = false;
    if (sum >= DROWNED_STUN_DAMAGE && cState !== 'Stunned' && cState !== 'Down' && cState !== 'Stopped') {
      S.drownedHitWindow = [];
      stunned = S.cur.stun(DROWNED_STUN_MS);
      if (stunned) {
        for (const a of S.attacks.filter((x) => x.creatureId === 'drowned-ghost')) {
          dropAttack(a, 'drowned-stunned');
        }
        log('drowned-stunned', { by: pid, source, durationMs: DROWNED_STUN_MS });
      }
    }
    return { stunned, windowDamage: sum };
  }

  // ------------------------------------------------------------ holds / revives / attacks
  function cancelHold(pid, reason) {
    const ch = S.holds.get(pid);
    if (!ch) return false;
    S.holds.delete(pid);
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
    for (const pid of Array.from(S.holds.keys())) {
      cancelHold(pid, reason || 'channels-cancelled');
    }
    for (const r of S.revives) {
      log('revive-cancelled', { reviverId: r.reviverId, targetId: r.targetId, reason: reason || 'channels-cancelled' });
    }
    S.revives = [];
    cancelAttacks(reason || 'channels-cancelled');
    if (reason) log('channels-cancelled', { reason });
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

  function validateChannels() {
    for (const [pid, ch] of Array.from(S.holds.entries())) {
      const p = player(pid);
      const item = S.items.get(ch.itemId);
      let valid = !!(p && p.connected && !p.downed && p.trackingState === 'tracking' &&
        phase() === 'R3' && p.nodeId === ch.nodeId &&
        item && item.state === 'CARRIED' && item.carriedBy === pid && !item.spent && item.uses > 0);
      if (valid) {
        if (ch.kind === 'salt') {
          valid = !S.flood.salted && item.typeId === 'SEA_SALT';
        } else if (ch.kind === 'pour') {
          valid = S.flood.salted && !S.flood.poured && item.typeId === 'BLESSING_FLASK' && canPerformPourRole(pid).allowed;
        } else if (ch.kind === 'place') {
          valid = S.flood.salted && S.flood.poured && !S.flood.placed &&
            item.typeId === 'DROWNED_RELIC' && canPerformPlaceRole(pid).allowed;
        } else {
          valid = false;
        }
      }
      if (!valid) cancelHold(pid, 'invalidated');
    }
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
      if (S.vt < r.completeAt) continue;
      S.revives.splice(S.revives.indexOf(r), 1);
      revive(player(r.targetId), `revive:${r.reviverId}`);
    }
  }

  // ------------------------------------------------------------ damage / down / revive / lose
  function damage(pid, amount, source, opts) {
    const p = player(pid);
    if (!p || p.downed || !isPlay(S) || !Number.isInteger(amount) || amount <= 0) return false;
    if (p.trackingImmune) {
      log('damage-blocked-tracking-loss', { playerId: pid, amount, source });
      return false;
    }
    const sanityLoss = opts && Number.isInteger(opts.sanityDamage) && opts.sanityDamage > 0 ? opts.sanityDamage : 0;
    const interruptHold = !opts || opts.interruptHold !== false;
    p.hp = Math.max(0, p.hp - amount);
    if (sanityLoss > 0) p.sanity = Math.max(0, p.sanity - sanityLoss);
    if (interruptHold) cancelHold(pid, 'bearer-damaged');
    log('damage', {
      playerId: pid,
      amount,
      sanityLoss,
      hp: p.hp,
      sanity: p.sanity,
      source,
    });
    if (p.hp === 0) goDown(p, source);
    return true;
  }

  function goDown(p, source) {
    p.downed = true;
    p.downedBy = source;
    p.floodExposureMs = 0;
    cancelPlayerChannels(p.id, 'player-downed');
    for (const a of S.attacks.slice()) {
      if (a.targetId === p.id) dropAttack(a, 'target-down');
    }
    handleRelicDrop(p.id, 'carrier-downed');
    syncBrainPlayers();
    log('downed', { playerId: p.id, source });
    if (PLAY.includes(phase())) checkLose();
  }

  function revive(p, source) {
    if (!p) return;
    p.downed = false;
    p.downedBy = null;
    p.hp = REVIVE_HP;
    p.floodExposureMs = 0;
    syncBrainPlayers();
    log('revived', { playerId: p.id, source });
  }

  function checkLose() {
    const ph = phase();
    if (!PLAY.includes(ph) || S.players.size === 0) return;
    if (playersSorted().every((p) => p.downed || (!p.connected && (p.goneMs || 0) >= DISCONNECT_GRACE_MS))) {
      S.camp = CAMP.failCampaign(S.camp, S.rep.fail[ph], { allDowned: true }, S.real);
      cancelChannels('failed');
      S.cur.stop();
      log('failed', {
        outcome: S.flood.outcome || 'ALL_DOWNED',
        reason: 'all-downed',
        waterLevel: S.flood.waterLevel,
        salted: S.flood.salted,
        poured: S.flood.poured,
        placed: S.flood.placed,
      });
    }
  }

  // ------------------------------------------------------------ combat / telegraphed surge-dashes
  function beginAttack(a) {
    const atk = Object.assign({
      id: `atk-${++S.atkN}`,
      startedAt: S.vt,
      hitAt: S.vt + CFG.SURGE_TELEGRAPH_MS,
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
    const isGhost = a.creatureId === 'drowned-ghost';
    const enemy = a.creatureId && !isGhost ? enemyById(a.creatureId) : null;
    if (a.creatureId && !isGhost && (!enemy || enemy.status !== 'ALIVE')) {
      dropAttack(a, 'enemy-dead');
      return false;
    }
    const idx = S.attacks.indexOf(a);
    if (idx !== -1) S.attacks.splice(idx, 1);

    let outcome = 'turned';
    if (timing === 'TOO_LATE') {
      outcome = 'hit';
      const dmg = a.damage !== undefined ? a.damage : (enemy ? enemy.damage : CFG.DROWNED_SURGE_DAMAGE);
      damage(a.targetId, dmg, a.kind);
    } else if (timing === 'LAST_MOMENT') {
      outcome = 'stumble';
      if (enemy) enemy.stumbledUntil = Math.max(enemy.stumbledUntil || 0, S.vt + CFG.STUMBLE_MS);
      if (isGhost) S.nextGhostSurgeAt = Math.max(S.nextGhostSurgeAt, S.vt + CFG.DROWNED_SURGE_EVERY_MS);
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
      const isGhost = a.creatureId === 'drowned-ghost';
      const e = a.creatureId && !isGhost ? enemyById(a.creatureId) : null;
      if (a.gen !== S.stopGeneration) dropAttack(a, 'stop-generation');
      else if (!p || !p.connected || p.downed) dropAttack(a, 'target-down');
      else if (p.trackingImmune) dropAttack(a, 'target-tracking-immune');
      else if (isGhost && (S.cur.getCreatureState() === 'Stunned' || S.cur.getCreatureState() === 'Stopped' || S.cur.getCreatureState() === 'Down')) {
        dropAttack(a, 'drowned-incapacitated');
      } else if (e && e.status !== 'ALIVE') dropAttack(a, 'enemy-dead');
      else if (S.vt >= a.hitAt) resolveAttack(a, 'TOO_LATE');
    }

    if ((ph === 'R1' || ph === 'R2') && S.vt >= S.nextEnemyAttackAt) {
      const cadence = ph === 'R1' ? CFG.WRAITH_SURGE_EVERY_MS : CFG.SHADE_SURGE_EVERY_MS;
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
          kind: ph === 'R1' ? 'tide-surge-dash' : 'undertow-surge',
          creatureId: chosen.id,
          targetId: target.id,
          damage: chosen.damage,
        });
      }
    }

    if ((ph === 'R2' || ph === 'R3') && S.vt >= S.nextGhostSurgeAt) {
      S.nextGhostSurgeAt = S.vt + CFG.DROWNED_SURGE_EVERY_MS;
      const gState = S.cur.getCreatureState();
      const ghostBusy = S.attacks.some((a) => a.creatureId === 'drowned-ghost');
      if (!ghostBusy && gState !== 'Stunned' && gState !== 'Down' && gState !== 'Stopped') {
        const gNode = S.cur.getNodeId();
        const targets = eligibleTargetPlayers().filter((p) => hops(p.nodeId, gNode) <= CFG.STRIKE_RANGE_HOPS);
        if (targets.length) {
          const target = targets[Math.floor(nextRand() * targets.length)];
          beginAttack({
            kind: 'drowned-surge',
            creatureId: 'drowned-ghost',
            targetId: target.id,
            damage: CFG.DROWNED_SURGE_DAMAGE,
          });
        }
      }
    }
  }

  // ------------------------------------------------------------ phases / progression
  function reportClear(round) {
    S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep[`R${round}`], { complete: true }, S.real);
    S.breatherElapsed = 0;
    S.drownedHitWindow = [];
    cancelChannels();
    S.cur.dropTarget();
    if (round === 2) {
      resetFlood();
      log('flood-receded', { round });
    }
    if (BREATHER_FULL_HEAL) {
      for (const p of playersSorted()) {
        p.hp = PLAYER_HP;
        p.sanity = PLAYER_SANITY;
        p.floodExposureMs = 0;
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
      spawnR2ShadeWaves();
    } else if (S.camp.phase === 'R3') {
      resetFlood();
      const isSolo = S.players.size <= 1;
      S.flood.timerDurationMs = isSolo ? SOLO_TIMER_MS : MULTIPLAYER_TIMER_MS;
      S.flood.timerDeadlineAt = S.vt + S.flood.timerDurationMs;
      S.flood.floodExpandEveryMs = Math.floor(S.flood.timerDurationMs / MAX_WATER_LEVEL);
      S.flood.nextFloodExpandAt = S.vt + S.flood.floodExpandEveryMs;
      S.nextGhostSurgeAt = S.vt + CFG.DROWNED_SURGE_EVERY_MS;
      log('drowned-finale-ready', {
        solo: isSolo,
        timerDurationMs: S.flood.timerDurationMs,
        timerDeadlineAt: S.flood.timerDeadlineAt,
        floodExpandEveryMs: S.flood.floodExpandEveryMs,
        saltNode: SALT_NODE,
        pourNode: POUR_NODE,
        relicSpawnNode: RELIC_SPAWN_NODE,
        placeNode: PLACE_NODE,
      });
    }
  }

  function waveLogic() {
    if (!S.shadeWaves || S.shadeWaves.currentWaveIndex >= S.shadeWaves.waves.length) return;
    const wave = S.shadeWaves.waves[S.shadeWaves.currentWaveIndex];
    if (!wave || wave.status !== 'ACTIVE') return;
    if (wave.enemies.every((e) => e.status === 'DEAD')) {
      wave.status = 'COMPLETED';
      log('wave-cleared', { waveId: wave.id, waveIndex: S.shadeWaves.currentWaveIndex + 1 });
      S.shadeWaves.currentWaveIndex += 1;
      if (S.shadeWaves.currentWaveIndex < S.shadeWaves.waves.length) {
        const nextWave = S.shadeWaves.waves[S.shadeWaves.currentWaveIndex];
        nextWave.status = 'ACTIVE';
        S.nextEnemyAttackAt = S.vt + CFG.SHADE_SURGE_EVERY_MS;
        log('wave-started', {
          waveId: nextWave.id,
          waveIndex: S.shadeWaves.currentWaveIndex + 1,
          totalWaves: R2_WAVES,
          count: nextWave.enemies.length,
        });
      }
    }
  }

  function checkProgress() {
    const ph = phase();
    if (ph === 'R1') {
      if (S.wraiths.length > 0 && S.wraiths.every((e) => e.status === 'DEAD')) {
        reportClear(1);
      }
    } else if (ph === 'R2') {
      waveLogic();
      if (S.shadeWaves && S.shadeWaves.waves.every((w) => w.status === 'COMPLETED')) {
        reportClear(2);
      }
    } else if (ph === 'R3') {
      if (S.flood.placed) {
        S.flood.outcome = SEALED_OUTCOME;
        S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep.R3, { complete: true }, S.real);
        S.camp = CAMP.finishDebrief(S.camp, S.real);
        cancelChannels('complete');
        S.cur.stop();
        log('complete', {
          outcome: SEALED_OUTCOME,
          waterLevel: S.flood.waterLevel,
          saltedBy: S.flood.saltedBy,
          pouredBy: S.flood.pouredBy,
          placedBy: S.flood.placedBy,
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
        damage(ev.targetId, ev.damage || DROWNED_MELEE_DAMAGE, 'drowned-melee');
      }
    }
  }

  function advancePlayStep(dt) {
    S.vt += dt;
    for (const p of S.players.values()) {
      if (!p.connected && !p.downed) p.goneMs = (p.goneMs || 0) + dt;
    }
    expireHolds();
    activateDueTrackingImmunities();
    updateFlood(dt);
    if (!PLAY.includes(phase())) return;
    syncBrainPlayers();
    const brainEvents = S.cur.advanceTo(S.vt);
    processBrainEvents(brainEvents);
    if (!PLAY.includes(phase())) return;
    S.drownedHitWindow = S.drownedHitWindow.filter((h) => S.vt - h.at <= DROWNED_STUN_WINDOW_MS);
    validateChannels();
    completeRevives();
    patrolEnemies();
    attackLogic();
    checkProgress();
    if (PLAY.includes(phase())) checkLose();
  }

  function advanceTo(real) {
    if (!Number.isFinite(real) || real < S.lastReal) return false;
    const totalDt = real - S.lastReal;
    S.lastReal = real;
    S.real = real;
    if (S.stopped || S.hostPaused || !S.camp || totalDt === 0) return true;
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

      // 1. Tracking immunity anti-cheat boundary (step to due - 1 first, then exact due)
      for (const p of S.players.values()) {
        if (p.trackingState !== 'tracking' && !p.trackingImmune && p.trackingLostAtVt !== null) {
          const due = p.trackingLostAtVt + S.trackingImmunityDelayMs;
          if (due - 1 > S.vt && due - 1 < nextBoundary) {
            nextBoundary = due - 1;
          } else if (due > S.vt && due < nextBoundary) {
            nextBoundary = due;
          }
        }
      }

      // 2. Flood expansion & R3 finale deadline boundaries
      if (S.flood.nextFloodExpandAt !== null && S.flood.nextFloodExpandAt > S.vt && S.flood.nextFloodExpandAt < nextBoundary) {
        nextBoundary = S.flood.nextFloodExpandAt;
      }
      if (S.flood.timerDeadlineAt !== null && S.flood.timerDeadlineAt > S.vt && S.flood.timerDeadlineAt < nextBoundary) {
        nextBoundary = S.flood.timerDeadlineAt;
      }

      // 3. Per-player flood chill damage boundary (every 3000ms on flooded node)
      if ((phase() === 'R2' || phase() === 'R3') && S.flood.floodedNodes.length > 0) {
        for (const p of S.players.values()) {
          if (p.connected && !p.downed && !p.trackingImmune && isNodeFlooded(p.nodeId)) {
            const left = Math.max(1, FLOOD_DAMAGE_EVERY_MS - (p.floodExposureMs || 0));
            const due = S.vt + left;
            if (due > S.vt && due < nextBoundary) nextBoundary = due;
          }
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
    const ready = carried.find((it) => !it.spent && it.uses > 0 && S.vt >= it.readyAt);
    if (ready) return ready;
    const usable = carried.find((it) => !it.spent && it.uses > 0);
    return usable || carried[0];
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
        return ok({ stopGeneration: S.stopGeneration });
      }
      case 'trackingState': {
        return applyTrackingState(p, cmd.state);
      }
      case 'begin': {
        if (!isHost) return fail('NOT_HOST', 'only the host can begin');
        if (ph !== 'LOBBY') return fail('WRONG_PHASE', `cannot begin from ${ph}`);
        const isSolo = S.players.size <= 1;
        S.flood.timerDurationMs = isSolo ? SOLO_TIMER_MS : MULTIPLAYER_TIMER_MS;
        S.camp = CAMP.createCampaign(DEFINITION_ID, 'PROGRESSIVE', {
          runId: `drowned-${S.opts.roomId}-${S.opts.seed}`,
          hostActorId: S.host,
          layoutId: S.opts.roomId,
          partyAtStart: playersSorted().map((x) => x.id),
          seed: S.opts.seed,
          now: S.real,
        });
        log('begin', {
          scenarioId: SCENARIO_ID,
          players: S.players.size,
          solo: isSolo,
          timerDurationMs: S.flood.timerDurationMs,
        });
        return ok({ phase: phase(), solo: isSolo, timerDurationMs: S.flood.timerDurationMs });
      }
      case 'start': {
        if (!isHost) return fail('NOT_HOST', 'only the host can start the haunt');
        if (ph !== 'PREP') return fail('WRONG_PHASE', `cannot start from ${ph}`);
        if (S.found.length < PREP_FOUND_MIN) {
          return fail('PREP_NOT_READY', `find at least ${PREP_FOUND_MIN} ritual items first`);
        }
        S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep.PREP, { ready: true }, S.real);
        spawnR1Wraiths();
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
        if (!isNodeFlooded(target.id)) p.floodExposureMs = 0;
        if (S.flood.relicCarriedBy === pid) S.flood.relicNodeId = target.id;
        syncBrainPlayers();
        noteNoise(target.id, { realOrFake: 'real', sourcePlayerId: pid });
        log('player-moved', { playerId: pid, nodeId: target.id, flooded: isNodeFlooded(target.id) });
        return ok({ nodeId: target.id, flooded: isNodeFlooded(target.id) });
      }
      case 'pickupItem': {
        const d = needUp(); if (d) return d;
        if (ph === 'LOBBY') return fail('NOT_STARTED', 'the host has not begun the haunt');
        if (TERMINAL.includes(ph)) return fail('HAUNT_OVER', `the haunt is ${ph}`);
        if (!MOVING.includes(ph)) return fail('WRONG_PHASE', `cannot pick up items during ${ph}`);
        if (typeof cmd.itemId !== 'string' || !cmd.itemId.trim()) return fail('INVALID_COMMAND', 'itemId required');
        const item = S.items.get(cmd.itemId.trim());
        if (!item) return fail('UNKNOWN_ITEM', `unknown item ${cmd.itemId}`);
        if (item.id === 'drowned-relic') {
          if (ph !== 'R3' || !S.flood.poured) {
            return fail('RELIC_LOCKED', 'salt tribute-door and pour the blessing at mouth before picking up the drowned relic');
          }
          const roleCheck = canPerformPlaceRole(pid);
          if (!roleCheck.allowed) return fail('ROLE_CONFLICT', roleCheck.message);
        }
        if (item.state !== 'STAGED') return fail('ITEM_NOT_STAGED', `item ${item.id} is ${item.state}`);
        if (item.nodeId !== p.nodeId) return fail('WRONG_NODE', `${item.id} is at ${item.nodeId}, you are at ${p.nodeId}`);
        item.state = 'CARRIED';
        item.carriedBy = pid;
        item.nodeId = null;
        if (item.id === 'drowned-relic') {
          S.flood.relicCarriedBy = pid;
          S.flood.relicNodeId = p.nodeId;
        } else if (!S.found.includes(item.id)) {
          S.found.push(item.id);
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
        if (item.id === 'drowned-relic') {
          handleRelicDrop(pid, 'drop-item');
          return ok({
            itemId: item.id,
            nodeId: RELIC_SPAWN_NODE,
            relicDropped: true,
            waterLevel: S.flood.waterLevel,
            floodedNodes: S.flood.floodedNodes.slice(),
          });
        }
        const activeHold = S.holds.get(pid);
        if (activeHold && activeHold.itemId === item.id) cancelHold(pid, 'item-dropped');
        item.state = 'STAGED';
        item.carriedBy = null;
        item.nodeId = p.nodeId;
        log('item-dropped', { playerId: pid, itemId: item.id, nodeId: p.nodeId });
        return ok({ itemId: item.id, nodeId: p.nodeId });
      }
      case 'beginSalt': {
        const d = needUp(); if (d) return d;
        if (ph !== 'R3') return fail('WRONG_PHASE', 'salting the seal door is performed in R3');
        if (S.flood.salted) return fail('ALREADY_SALTED', 'tribute-door is already salted');
        if (S.holds.has(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold');
        if (p.nodeId !== SALT_NODE) return fail('WRONG_NODE', `move to ${SALT_NODE} to salt the seal door`);
        for (const h of S.holds.values()) {
          if (h.kind === 'salt') return fail('SALT_IN_PROGRESS', 'another player is already salting tribute-door');
        }
        const item = findCarriedItem(pid, 'SEA_SALT', cmd.itemId);
        if (!item) return fail('ITEM_NOT_CARRIED', 'you must carry Sea Salt (sea-salt)');
        if (item.spent || item.uses < 1) return fail('ITEM_SPENT', 'Sea Salt has already been spent');

        const channelId = `hold-${++S.holdN}`;
        const ch = {
          id: channelId,
          kind: 'salt',
          playerId: pid,
          itemId: item.id,
          typeId: item.typeId,
          nodeId: SALT_NODE,
          startedAt: S.vt,
          completeAt: S.vt + SALT_DURATION_MS,
          leaseExpiresAt: S.vt + HOLD_LEASE_MS,
          holdAcknowledgedAt: S.vt,
          stopGeneration: S.stopGeneration,
        };
        S.holds.set(pid, ch);
        noteNoise(SALT_NODE, { realOrFake: 'real', sourcePlayerId: pid });
        log('salt-hold-started', {
          channelId,
          playerId: pid,
          itemId: item.id,
          nodeId: SALT_NODE,
          completeAt: ch.completeAt,
        });
        return ok({
          channelId,
          kind: 'salt',
          nodeId: SALT_NODE,
          itemId: item.id,
          durationMs: SALT_DURATION_MS,
          completeAt: ch.completeAt,
          leaseExpiresAt: ch.leaseExpiresAt,
        });
      }
      case 'finishSalt': {
        const d = needUp(); if (d) return d;
        if (ph !== 'R3') return fail('WRONG_PHASE', 'salting the seal door is performed in R3');
        const ch = S.holds.get(pid);
        if (!ch || ch.kind !== 'salt') return fail('NO_ACTIVE_HOLD', 'no active salt hold');
        if (cmd.channelId !== undefined && cmd.channelId !== ch.id) return fail('STALE_CHANNEL', 'confirmation belongs to another hold');
        if (S.vt < ch.completeAt) return fail('HOLD_TOO_SHORT', 'five seconds of continuous salt hold required');
        const item = S.items.get(ch.itemId);
        if (!item || item.state !== 'CARRIED' || item.carriedBy !== pid || p.nodeId !== SALT_NODE) {
          cancelHold(pid, 'interrupted');
          return fail('HOLD_INTERRUPTED', 'salt hold was interrupted');
        }
        S.holds.delete(pid);
        item.uses = Math.max(0, item.uses - 1);
        item.spent = item.uses === 0;
        item.state = 'CONSUMED';
        item.carriedBy = null;
        item.nodeId = null;

        S.flood.salted = true;
        S.flood.saltedBy = pid;
        S.flood.saltedAt = S.vt;
        noteNoise(SALT_NODE, { realOrFake: 'real', loud: true, radius: null, sourcePlayerId: pid });
        log('drowned-salted', {
          channelId: ch.id,
          playerId: pid,
          itemId: item.id,
          nodeId: SALT_NODE,
        });
        return ok({
          completed: true,
          step: 'salt',
          salted: true,
          saltedBy: pid,
          nodeId: SALT_NODE,
          itemId: item.id,
        });
      }
      case 'beginPour': {
        const d = needUp(); if (d) return d;
        if (ph !== 'R3') return fail('WRONG_PHASE', 'pouring the blessing is performed in R3');
        if (!S.flood.salted) return fail('SALT_REQUIRED', 'salt tribute-door before pouring at mouth');
        if (S.flood.poured) return fail('ALREADY_POURED', 'blessing has already been poured at mouth');
        const roleCheck = canPerformPourRole(pid);
        if (!roleCheck.allowed) return fail('ROLE_CONFLICT', roleCheck.message);
        if (S.holds.has(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold');
        if (p.nodeId !== POUR_NODE) return fail('WRONG_NODE', `move to ${POUR_NODE} to pour the blessing`);
        for (const h of S.holds.values()) {
          if (h.kind === 'pour') return fail('POUR_IN_PROGRESS', 'another player is already pouring at mouth');
        }
        const item = findCarriedItem(pid, 'BLESSING_FLASK', cmd.itemId);
        if (!item) return fail('ITEM_NOT_CARRIED', 'you must carry the Blessing Flask (blessing-flask)');
        if (item.spent || item.uses < 1) return fail('ITEM_SPENT', 'Blessing Flask has already been spent');

        const channelId = `hold-${++S.holdN}`;
        const ch = {
          id: channelId,
          kind: 'pour',
          playerId: pid,
          itemId: item.id,
          typeId: item.typeId,
          nodeId: POUR_NODE,
          startedAt: S.vt,
          completeAt: S.vt + POUR_DURATION_MS,
          leaseExpiresAt: S.vt + HOLD_LEASE_MS,
          holdAcknowledgedAt: S.vt,
          stopGeneration: S.stopGeneration,
        };
        S.holds.set(pid, ch);
        noteNoise(POUR_NODE, { realOrFake: 'real', sourcePlayerId: pid });
        log('pour-hold-started', {
          channelId,
          playerId: pid,
          itemId: item.id,
          nodeId: POUR_NODE,
          completeAt: ch.completeAt,
        });
        return ok({
          channelId,
          kind: 'pour',
          nodeId: POUR_NODE,
          itemId: item.id,
          durationMs: POUR_DURATION_MS,
          completeAt: ch.completeAt,
          leaseExpiresAt: ch.leaseExpiresAt,
        });
      }
      case 'finishPour': {
        const d = needUp(); if (d) return d;
        if (ph !== 'R3') return fail('WRONG_PHASE', 'pouring the blessing is performed in R3');
        const ch = S.holds.get(pid);
        if (!ch || ch.kind !== 'pour') return fail('NO_ACTIVE_HOLD', 'no active pour hold');
        if (cmd.channelId !== undefined && cmd.channelId !== ch.id) return fail('STALE_CHANNEL', 'confirmation belongs to another hold');
        if (S.vt < ch.completeAt) return fail('HOLD_TOO_SHORT', 'three seconds of continuous pour hold required');
        const roleCheck = canPerformPourRole(pid);
        if (!roleCheck.allowed) {
          cancelHold(pid, 'role-conflict');
          return fail('ROLE_CONFLICT', roleCheck.message);
        }
        const item = S.items.get(ch.itemId);
        if (!S.flood.salted || !item || item.state !== 'CARRIED' || item.carriedBy !== pid || p.nodeId !== POUR_NODE) {
          cancelHold(pid, 'interrupted');
          return fail('HOLD_INTERRUPTED', 'pour hold was interrupted');
        }
        S.holds.delete(pid);
        item.uses = Math.max(0, item.uses - 1);
        item.spent = item.uses === 0;
        item.state = 'CONSUMED';
        item.carriedBy = null;
        item.nodeId = null;

        S.flood.poured = true;
        S.flood.pouredBy = pid;
        S.flood.pouredAt = S.vt;
        noteNoise(POUR_NODE, { realOrFake: 'real', loud: true, radius: null, sourcePlayerId: pid });
        log('drowned-poured', {
          channelId: ch.id,
          playerId: pid,
          itemId: item.id,
          nodeId: POUR_NODE,
          relicNodeId: S.flood.relicNodeId,
        });
        return ok({
          completed: true,
          step: 'pour',
          poured: true,
          pouredBy: pid,
          nodeId: POUR_NODE,
          itemId: item.id,
          relicNodeId: S.flood.relicNodeId,
        });
      }
      case 'beginPlace': {
        const d = needUp(); if (d) return d;
        if (ph !== 'R3') return fail('WRONG_PHASE', 'placing the drowned relic is performed in R3');
        if (!S.flood.salted) return fail('SALT_REQUIRED', 'salt tribute-door first');
        if (!S.flood.poured) return fail('POUR_REQUIRED', 'pour the blessing at mouth first');
        if (S.flood.placed) return fail('ALREADY_PLACED', 'the drowned relic is already placed');
        const roleCheck = canPerformPlaceRole(pid);
        if (!roleCheck.allowed) return fail('ROLE_CONFLICT', roleCheck.message);
        if (S.holds.has(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold');
        if (p.nodeId !== PLACE_NODE) return fail('WRONG_NODE', `carry the relic to ${PLACE_NODE} to place it`);
        for (const h of S.holds.values()) {
          if (h.kind === 'place') return fail('PLACE_IN_PROGRESS', 'another player is already placing the relic');
        }
        const item = findCarriedItem(pid, 'DROWNED_RELIC', cmd.itemId);
        if (!item) return fail('ITEM_NOT_CARRIED', 'you must carry the Drowned Relic (drowned-relic)');

        const channelId = `hold-${++S.holdN}`;
        const ch = {
          id: channelId,
          kind: 'place',
          playerId: pid,
          itemId: item.id,
          typeId: item.typeId,
          nodeId: PLACE_NODE,
          startedAt: S.vt,
          completeAt: S.vt + CARRY_PLACE_DURATION_MS,
          leaseExpiresAt: S.vt + HOLD_LEASE_MS,
          holdAcknowledgedAt: S.vt,
          stopGeneration: S.stopGeneration,
        };
        S.holds.set(pid, ch);
        noteNoise(PLACE_NODE, { realOrFake: 'real', sourcePlayerId: pid });
        log('place-hold-started', {
          channelId,
          playerId: pid,
          itemId: item.id,
          nodeId: PLACE_NODE,
          durationMs: CARRY_PLACE_DURATION_MS,
          completeAt: ch.completeAt,
        });
        return ok({
          channelId,
          kind: 'place',
          nodeId: PLACE_NODE,
          itemId: item.id,
          durationMs: CARRY_PLACE_DURATION_MS,
          completeAt: ch.completeAt,
          leaseExpiresAt: ch.leaseExpiresAt,
        });
      }
      case 'finishPlace': {
        const d = needUp(); if (d) return d;
        if (ph !== 'R3') return fail('WRONG_PHASE', 'placing the drowned relic is performed in R3');
        const ch = S.holds.get(pid);
        if (!ch || ch.kind !== 'place') return fail('NO_ACTIVE_HOLD', 'no active place hold');
        if (cmd.channelId !== undefined && cmd.channelId !== ch.id) return fail('STALE_CHANNEL', 'confirmation belongs to another hold');
        if (S.vt < ch.completeAt) return fail('HOLD_TOO_SHORT', 'three seconds of continuous place hold required while carrying');
        const roleCheck = canPerformPlaceRole(pid);
        if (!roleCheck.allowed) {
          cancelHold(pid, 'role-conflict');
          return fail('ROLE_CONFLICT', roleCheck.message);
        }
        const item = S.items.get(ch.itemId);
        if (!S.flood.salted || !S.flood.poured || !item || item.state !== 'CARRIED' || item.carriedBy !== pid || p.nodeId !== PLACE_NODE) {
          cancelHold(pid, 'interrupted');
          return fail('HOLD_INTERRUPTED', 'place hold was interrupted');
        }
        S.holds.delete(pid);
        item.uses = 0;
        item.spent = true;
        item.state = 'CONSUMED';
        item.carriedBy = null;
        item.nodeId = PLACE_NODE;

        S.flood.placed = true;
        S.flood.placedBy = pid;
        S.flood.placedAt = S.vt;
        S.flood.relicCarriedBy = null;
        S.flood.relicNodeId = PLACE_NODE;
        S.flood.outcome = SEALED_OUTCOME;
        noteNoise(PLACE_NODE, { realOrFake: 'real', loud: true, radius: null, sourcePlayerId: pid });
        log('drowned-sealed', {
          channelId: ch.id,
          playerId: pid,
          itemId: item.id,
          nodeId: PLACE_NODE,
          outcome: SEALED_OUTCOME,
          waterLevel: S.flood.waterLevel,
        });
        return ok({
          completed: true,
          step: 'place',
          placed: true,
          placedBy: pid,
          outcome: SEALED_OUTCOME,
          nodeId: PLACE_NODE,
          itemId: item.id,
        });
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
        ch.leaseExpiresAt = Math.min(S.vt + HOLD_LEASE_MS, ch.completeAt + HOLD_LEASE_MS);
        return ok({ acked: true, channelId: ch.id, leaseExpiresAt: ch.leaseExpiresAt });
      }
      case 'cancel': {
        const ch = S.holds.get(pid);
        if (!ch) return ok({ cancelled: false, alreadyStopped: S.stopped });
        if (cmd.channelId !== undefined && cmd.channelId !== ch.id) {
          return fail('STALE_CHANNEL', 'cancel belongs to another hold');
        }
        cancelHold(pid, 'cancel');
        return ok({ cancelled: true, channelId: ch.id });
      }
      case 'strike': {
        const d = needUp(); if (d) return d;
        if (!PLAY.includes(ph)) return fail('WRONG_PHASE', 'no targets to strike right now');
        const requestedTarget = typeof cmd.targetId === 'string' ? cmd.targetId.trim() : '';

        // Allow striking/stunning the roaming Drowned Ghost in R2/R3 via strike
        if ((ph === 'R3' && (!requestedTarget || requestedTarget === 'drowned' || requestedTarget === 'drowned-ghost')) ||
            (ph === 'R2' && (requestedTarget === 'drowned' || requestedTarget === 'drowned-ghost'))) {
          if (hops(p.nodeId, S.cur.getNodeId()) > HIT_RANGE_HOPS) return fail('OUT_OF_RANGE', 'too far from the Drowned Ghost');
          if (S.vt - (S.strikeAt[pid] === undefined ? -Infinity : S.strikeAt[pid]) < CFG.STRIKE_COOLDOWN_MS) {
            return fail('COOLDOWN', 'strike is cooling down');
          }
          S.strikeAt[pid] = S.vt;
          const bell = findCarriedItem(pid, 'SILVER_BELL');
          const amount = bell ? DROWNED_STUN_DAMAGE : CFG.STRIKE_DAMAGE;
          const { stunned, windowDamage } = applyDrownedHit(pid, amount, bell ? 'silver-bell-strike' : 'strike');
          log('drowned-hit', {
            playerId: pid,
            amount,
            bellUsed: Boolean(bell),
            stunned,
            windowDamage,
          });
          return ok({
            targetId: 'drowned-ghost',
            amount,
            bellUsed: Boolean(bell),
            stunned,
            drownedState: S.cur.getCreatureState(),
          });
        }

        if (ph !== 'R1' && ph !== 'R2') return fail('WRONG_PHASE', 'no wraiths or shades to strike right now');
        if (!requestedTarget) return fail('INVALID_COMMAND', 'targetId required');
        const pool = activeEnemies();
        const target = pool.find((e) => e.id === requestedTarget);
        if (!target) return fail('NOT_IN_WAVE', 'that target is not active in the current wave');
        if (target.status === 'DEAD') return fail('TARGET_DEAD', 'that target is already dead');
        if (hops(p.nodeId, target.nodeId) > CFG.STRIKE_RANGE_HOPS) return fail('OUT_OF_RANGE', 'too far from the target');
        if (S.vt - (S.strikeAt[pid] === undefined ? -Infinity : S.strikeAt[pid]) < CFG.STRIKE_COOLDOWN_MS) {
          return fail('COOLDOWN', 'strike is cooling down');
        }
        S.strikeAt[pid] = S.vt;
        const bell = findCarriedItem(pid, 'SILVER_BELL');
        target.health = Math.max(0, target.health - CFG.STRIKE_DAMAGE);
        if (target.health === 0) {
          target.status = 'DEAD';
        } else if (bell) {
          target.stumbledUntil = Math.max(target.stumbledUntil || 0, S.vt + CFG.STUMBLE_MS);
          for (const a of S.attacks.filter((x) => x.creatureId === target.id)) dropAttack(a, 'bell-stunned');
        }
        log('enemy-struck', {
          playerId: pid,
          targetId: target.id,
          kind: target.kind,
          damage: CFG.STRIKE_DAMAGE,
          bellUsed: Boolean(bell),
          remainingHealth: target.health,
          dead: target.status === 'DEAD',
        });
        if (target.status === 'DEAD') {
          for (const a of S.attacks.filter((x) => x.creatureId === target.id)) dropAttack(a, 'enemy-dead');
        }
        return ok({
          targetId: target.id,
          remainingHealth: target.health,
          dead: target.status === 'DEAD',
          bellUsed: Boolean(bell),
        });
      }
      case 'hitDrowned': {
        const d = needUp(); if (d) return d;
        const bell = findCarriedItem(pid, 'SILVER_BELL');
        const amount = cmd.amount === undefined
          ? (bell ? DROWNED_STUN_DAMAGE : CFG.STRIKE_DAMAGE)
          : cmd.amount;
        if (!Number.isInteger(amount) || amount < 1 || amount > 200) {
          return fail('INVALID_COMMAND', 'amount 1..200 required');
        }
        if (ph !== 'R2' && ph !== 'R3') return fail('WRONG_PHASE', 'Drowned Ghost can only be struck in R2/R3');
        if (hops(p.nodeId, S.cur.getNodeId()) > HIT_RANGE_HOPS) return fail('OUT_OF_RANGE', 'too far from the Drowned Ghost');

        const { stunned, windowDamage } = applyDrownedHit(pid, amount, bell ? 'silver-bell-hit' : 'hit-drowned');
        log('drowned-hit', {
          playerId: pid,
          amount,
          bellUsed: Boolean(bell),
          stunned,
          windowDamage,
        });
        return ok({
          amount,
          bellUsed: Boolean(bell),
          stunned,
          drownedState: S.cur.getCreatureState(),
        });
      }
      case 'sidestep': {
        const d = needUp(); if (d) return d;
        const a = S.attacks.filter((x) => x.targetId === pid).sort((x, y) => x.hitAt - y.hitAt)[0];
        if (!a) return fail('NO_CHARGE', 'no telegraphed surge is aimed at you');
        if (a.gen !== S.stopGeneration) {
          dropAttack(a, 'stop-generation');
          return fail('STALE_GENERATION', 'that attack belongs to an older stop generation');
        }
        const timing = S.vt - a.startedAt < CFG.SIDESTEP_EARLY_MS ? 'TOO_EARLY' : 'LAST_MOMENT';
        if (!resolveAttack(a, timing)) return fail('NO_CHARGE', 'that attack is gone');
        return ok({ timing, attackId: a.id });
      }
      case 'revive': {
        const d = needUp(); if (d) return d;
        const target = player(cmd.targetId);
        if (!PLAY.includes(ph)) return fail('WRONG_PHASE', 'no revives outside a round');
        if (!target || !target.downed) return fail('NOT_DOWNED', 'target is not down');
        if (p.nodeId !== target.nodeId) return fail('WRONG_NODE', 'reach the downed player first');
        if (S.revives.some((r) => r.targetId === target.id)) return fail('ALREADY_REVIVING', 'already being revived');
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
    validateChannels();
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
      floodExposureMs: 0,
      trackingState: 'tracking',
      trackingLostAtVt: null,
      trackingImmune: false,
    });
    if (!S.host) S.host = id;
    S.flood.timerDurationMs = S.players.size <= 1 ? SOLO_TIMER_MS : MULTIPLAYER_TIMER_MS;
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
      p.floodExposureMs = 0;
      p.trackingState = 'tracking';
      p.trackingLostAtVt = null;
      p.trackingImmune = false;
      S.cur.unignorePlayer(pid);
      if (pid === S.host && S.hostPaused) {
        S.hostPaused = false;
        log('host-resumed', { playerId: pid });
      }
    } else {
      p.floodExposureMs = 0;
      if (pid === S.host && S.pauseOnHostDisconnect && S.camp && !TERMINAL.includes(S.camp.phase) && !S.stopped && !S.hostPaused) {
        S.hostPaused = true;
        cancelChannels('host-disconnected');
        log('host-paused', { playerId: pid });
      } else {
        cancelPlayerChannels(pid, 'disconnected');
        validateChannels();
      }
    }
    syncBrainPlayers();
    log(p.connected ? 'reconnected' : 'disconnected', { playerId: pid });
    return ok({ playerId: pid, connected: p.connected });
  }

  function expireSeat(pid, real) {
    if (Number.isFinite(real)) advanceTo(real);
    const p = player(pid);
    if (!p || p.connected) return { ok: false, expired: false };

    // Return carried relic via drop penalty if still held; return regular items to the floor at player's last node
    handleRelicDrop(pid, 'carrier-seat-expired');
    for (const item of S.items.values()) {
      if (item.state === 'CARRIED' && item.carriedBy === pid) {
        item.state = 'STAGED';
        item.carriedBy = null;
        item.nodeId = p.nodeId;
      }
    }
    cancelHold(pid, 'seat-expired');
    S.revives = S.revives.filter((r) => r.reviverId !== pid && r.targetId !== pid);
    for (const a of S.attacks.slice()) {
      if (a.targetId === pid) dropAttack(a, 'seat-expired');
    }
    S.players.delete(pid);
    syncBrainPlayers();

    let promotedHost = null;
    let hostResumed = false;
    if (S.host === pid) {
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
          hostResumed = false;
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
    validateChannels();
    if (!S.stopped && S.players.size > 0 && PLAY.includes(phase())) checkLose();
    return { ok: true, expired: true, promotedHost, hostResumed };
  }

  // ------------------------------------------------------------ snapshot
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
      connected: p.connected,
      onFloodedNode: isNodeFlooded(p.nodeId),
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
      flooded: isNodeFlooded(n.id),
      connections: n.connections.slice(),
    }));

    const drowned = {
      species: 'drowned-ghost',
      nodeId: bState.nodeId,
      state: bState.state,
      frozen: S.stopped || S.hostPaused || !isPlay(S),
      lastKnown: bState.lastKnown ? { nodeId: bState.lastKnown.nodeId, realOrFake: bState.lastKnown.realOrFake } : null,
    };

    const enemies = activeEnemies().map((e) => ({
      id: e.id,
      kind: e.kind,
      nodeId: e.nodeId,
      health: e.health,
      alive: e.status === 'ALIVE',
      stumbledUntil: e.stumbledUntil || 0,
    }));

    const waveView = (activeLogicalPhase() === 'R2' && S.shadeWaves)
      ? {
          index: Math.min(S.shadeWaves.currentWaveIndex + 1, S.shadeWaves.waves.length),
          total: S.shadeWaves.waves.length,
          remainingAlive: enemies.filter((e) => e.alive).length,
        }
      : null;

    const timerRemainingMs = S.flood.timerDeadlineAt !== null
      ? Math.max(0, S.flood.timerDeadlineAt - S.vt)
      : S.flood.timerDurationMs;

    const floodView = {
      waterLevel: S.flood.waterLevel,
      maxWaterLevel: MAX_WATER_LEVEL,
      floodedNodes: S.flood.floodedNodes.slice(),
      timerRemainingMs,
      salted: S.flood.salted,
      saltedBy: S.flood.saltedBy,
      poured: S.flood.poured,
      pouredBy: S.flood.pouredBy,
      relicCarriedBy: S.flood.relicCarriedBy,
      relicNodeId: S.flood.relicNodeId,
      placed: S.flood.placed,
      saltNodeId: SALT_NODE,
      pourNodeId: POUR_NODE,
      placeNodeId: PLACE_NODE,
      outcome: S.flood.outcome,
    };

    const strikeTargets = [];
    if (me && !me.downed && PLAY.includes(ph)) {
      for (const e of enemies) {
        if (e.alive && hops(me.nodeId, e.nodeId) <= CFG.STRIKE_RANGE_HOPS) strikeTargets.push(e.id);
      }
      if ((ph === 'R2' || ph === 'R3') && hops(me.nodeId, bState.nodeId) <= HIT_RANGE_HOPS) {
        strikeTargets.push('drowned-ghost');
      }
    }

    const snap = {
      type: 'snapshot',
      scenarioId: SCENARIO_ID,
      at: S.vt,
      stopGeneration: S.stopGeneration,
      round: {
        id: 'DROWNED',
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
        onFloodedNode: isNodeFlooded(me.nodeId),
        trackingState: me.trackingState,
        trackingImmune: me.trackingImmune,
        inventory: inventoryOf(me.id),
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
      drowned,
      creature: clone(drowned),
      haunt: {
        scenarioId: SCENARIO_ID,
        phase: ph,
        host: S.host,
        hostPaused: S.hostPaused,
        pauseReason: S.hostPaused ? 'host-disconnected' : null,
        prep: { found: S.found.length, need: PREP_FOUND_MIN, foundIds: S.found.slice() },
        flood: floodView,
        ritual: clone(floodView),
        wave: waveView,
        breather: ph.startsWith('BREATHER') ? { remainingMs: Math.max(0, BREATHER_MS - S.breatherElapsed) } : null,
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
      wraiths: S.wraiths,
      shadeWaves: S.shadeWaves,
      flood: S.flood,
      holds: Array.from(S.holds.values()),
      holdN: S.holdN,
      revives: S.revives,
      breatherElapsed: S.breatherElapsed,
      drownedHitWindow: S.drownedHitWindow,
      attacks: S.attacks,
      atkN: S.atkN,
      nextEnemyAttackAt: S.nextEnemyAttackAt,
      nextGhostSurgeAt: S.nextGhostSurgeAt,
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
    S.players = new Map(c.players.map((p) => [p.id, Object.assign({
      floodExposureMs: 0,
    }, p, {
      trackingState: p.trackingState || 'tracking',
      trackingLostAtVt: p.trackingLostAtVt ?? null,
      trackingImmune: Boolean(p.trackingImmune),
    })]));
    S.items = new Map(c.items.map((it) => [it.id, Object.assign({ reusable: false }, it)]));
    S.found = c.found || [];
    S.camp = c.camp ? CAMP.restoreCampaign(c.camp) : null;
    S.preStopCamp = c.preStopCamp ? CAMP.restoreCampaign(c.preStopCamp) : null;
    S.wraiths = c.wraiths || [];
    S.shadeWaves = c.shadeWaves || null;
    S.flood = Object.assign({
      waterLevel: 0,
      floodedNodes: [],
      floodExpandEveryMs: null,
      nextFloodExpandAt: null,
      timerDurationMs: MULTIPLAYER_TIMER_MS,
      timerDeadlineAt: null,
      salted: false,
      saltedBy: null,
      saltedAt: null,
      poured: false,
      pouredBy: null,
      pouredAt: null,
      relicCarriedBy: null,
      relicNodeId: RELIC_SPAWN_NODE,
      placed: false,
      placedBy: null,
      placedAt: null,
      outcome: null,
    }, c.flood || {});
    S.holds = new Map((c.holds || []).map((h) => [h.playerId, h]));
    S.holdN = c.holdN || 0;
    S.revives = c.revives || [];
    S.breatherElapsed = c.breatherElapsed || 0;
    S.drownedHitWindow = c.drownedHitWindow || [];
    S.attacks = c.attacks || [];
    S.atkN = c.atkN || 0;
    S.nextEnemyAttackAt = c.nextEnemyAttackAt || 0;
    S.nextGhostSurgeAt = c.nextGhostSurgeAt || 0;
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
  createDrownedHaunt,
  createHaunt: createDrownedHaunt,
  SCENARIO_ID,
  DEFINITION_ID,
  SALT_NODE,
  POUR_NODE,
  RELIC_SPAWN_NODE,
  PLACE_NODE,
  FLOOD_ORIGIN_NODE,
  SALT_DURATION_MS,
  POUR_DURATION_MS,
  PLACE_DURATION_MS,
  CARRY_PLACE_DURATION_MS,
  SOLO_TIMER_MS,
  MULTIPLAYER_TIMER_MS,
  MAX_WATER_LEVEL,
  R2_FLOOD_EXPAND_EVERY_MS,
  FLOOD_DAMAGE_EVERY_MS,
  FLOOD_HP_DAMAGE,
  FLOOD_SANITY_DAMAGE,
  SEALED_OUTCOME,
  SUBMERGED_OUTCOME,
  HOLD_LEASE_MS,
  PREP_FOUND_MIN,
  BREATHER_MS,
  R1_WRAITH_COUNT,
  R2_WAVES,
  SHADES_PER_WAVE,
  DROWNED_STUN_DAMAGE,
  DROWNED_STUN_WINDOW_MS,
  DROWNED_STUN_MS,
  DROWNED_MELEE_DAMAGE,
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
  FINALES_CONFIG,
};
