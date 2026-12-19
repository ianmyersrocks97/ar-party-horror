'use strict';

/*
 * Humming Clown full-haunt authoritative loop director (H0-03.humming-clown —
 * Humming Clown: Tell and Strike).
 *
 * Pure, clock-injected (`advanceTo(realMs)`), seeded deterministic RNG (no
 * wall-clock reads, no unseeded randomness). Reuses brain.js (Clown movement/patrol/chase/
 * stun/down/attack), campaign-lifecycle.cjs (multi-round phases), fixture.js
 * (graph), contract.cjs (metric room layouts), and haunt-finales-wave2.json
 * (H0-03.humming-clown parameters).
 *
 * Designed for location-based phone AR with very little touchscreen input:
 * physical sidestep dodges both Stalker/Mimic lunges and the 1.0 s Humming
 * Throw tell window (`dodgeThrow` or `sidestep`), Flash Bulb disrupts active
 * throws and builds suppression, and players land 3 suppressed 1.5 s strikes
 * at `mouth` to banish the Clown.
 *
 * Flow:
 *   LOBBY -> begin (bossHpMax: 100 solo / 200 party) -> PREP -> start
 *   -> R1 (3 Jack-in-Box Stalkers patrolling & telegraphing lunges)
 *   -> BREATHER_1 (45s, full heal)
 *   -> R2 (2 Waves x 2 Carnival Mimics + active 1.0s Humming Throw tells)
 *   -> BREATHER_2 (45s, full heal)
 *   -> R3 (Humming Clown: Tell and Strike — dodge 1.0s Humming Throws, deal
 *      50 dmg within 5s to suppress Clown for 10s, land 3 x 1.5s clown-strike
 *      holds at `mouth` while suppressed -> COMPLETE `CLOWN_BANISHED`)
 *   -> COMPLETE | FAILED | STOPPED.
 */

const { buildGraph, MAX_SEEN } = require('./engine.js');
const brainLib = require('./brain.js');
const fixture = require('./fixture.js');
const contract = require('../minotaur-scene/sandbox/contract.cjs');
const CAMP = require('../minotaur-scene/sandbox/content/campaign-lifecycle.cjs');
const HAUNT_FINALES_WAVE2 = require('../minotaur-scene/sandbox/content/haunt-finales-wave2.json');

const CLOWN_SCENARIO = HAUNT_FINALES_WAVE2.scenarios.find((s) => s.id === 'H0-03.humming-clown');

const SCENARIO_ID = CLOWN_SCENARIO ? CLOWN_SCENARIO.id : 'H0-03.humming-clown';
const DEFINITION_ID = 'campaign.tribute-is-due.draft';
const BANISHED_OUTCOME = 'CLOWN_BANISHED';

const STRIKE_NODE = CLOWN_SCENARIO && CLOWN_SCENARIO.roles && CLOWN_SCENARIO.roles['clown-strike']
  ? CLOWN_SCENARIO.roles['clown-strike']
  : 'mouth';
const STRIKE_DURATION_MS = CLOWN_SCENARIO && Number.isInteger(CLOWN_SCENARIO.strikeDurationMs)
  ? CLOWN_SCENARIO.strikeDurationMs
  : 1500;
const HITS_REQUIRED = CLOWN_SCENARIO && Number.isInteger(CLOWN_SCENARIO.hitsRequired)
  ? CLOWN_SCENARIO.hitsRequired
  : 3;
const TELL_WINDOW_MS = CLOWN_SCENARIO && Number.isInteger(CLOWN_SCENARIO.tellWindowMs)
  ? CLOWN_SCENARIO.tellWindowMs
  : 1000;

const PREP_FOUND_MIN = 2;
const HOLD_LEASE_MS = 1500;
const BREATHER_MS = 45000;
const R1_STALKER_COUNT = 3;
const R2_WAVES = 2;
const MIMICS_PER_WAVE = 2;

const BOSS_HP_PARTY = 200;
const BOSS_HP_SOLO = 100;
const SUPPRESS_DAMAGE = 50;
const SUPPRESS_WINDOW_MS = 5000;
const SUPPRESSED_DURATION_MS = 10000;
const RECOVERY_HP_RATIO = 0.5;
const STUN_DURATION_MS = 2000;

const THROW_DAMAGE = 20;
const FLASH_BULB_DAMAGE = 35;
const SLEDGE_PROP_BONUS = 20;
const CLOWN_MELEE_DAMAGE = 20;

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
  SLEDGE_PROP_BONUS,
  STALKER_HEALTH: 40,
  STALKER_DAMAGE: 15,
  MIMIC_HEALTH: 25,
  MIMIC_DAMAGE: 15,
  THROW_DAMAGE,
  TELL_WINDOW_MS,
  THROW_EVERY_MS: 6000,
  CHARGE_TELEGRAPH_MS: 1500,
  SIDESTEP_EARLY_MS: 500,
  STUMBLE_MS: 2000,
  STALKER_LUNGE_EVERY_MS: 6000,
  MIMIC_LUNGE_EVERY_MS: 5000,
  ENEMY_PATROL_EVERY_MS: 4000,
  STRIKE_COOLDOWN_MS: 1000,
  STRIKE_RANGE_HOPS: 1,
};
const CFG = ATTACK_CONFIG;

const ITEMS = [
  {
    id: 'sledge-prop',
    typeId: 'SLEDGE_PROP',
    label: 'Sledge Prop',
    nodeId: 'hall-fork',
    uses: 1,
    reusable: true,
    sanityCost: 0,
    cooldownMs: 0,
  },
  {
    id: 'flash-bulb',
    typeId: 'FLASH_BULB',
    label: 'Flash Bulb',
    nodeId: 'corner-a',
    uses: 3,
    reusable: false,
    sanityCost: 10,
    cooldownMs: 15000,
  },
  {
    id: 'brass-whistle',
    typeId: 'BRASS_WHISTLE',
    label: 'Brass Whistle',
    nodeId: 'corner-b',
    uses: 1,
    reusable: true,
    sanityCost: 0,
    cooldownMs: 0,
  },
];

const clone = (x) => JSON.parse(JSON.stringify(x));
const fail = (code, message) => ({ ok: false, error: { code, message } });
const ok = (extra) => Object.assign({ ok: true }, extra || {});

function createClownHaunt(options = {}) {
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
      stalkers: [],
      mimicWaves: null, // { currentWaveIndex, waves: [{ id, status, enemies: [...] }] }
      boss: {
        hp: BOSS_HP_PARTY,
        maxHp: BOSS_HP_PARTY,
        suppressedUntil: null,
        recoveries: 0,
        hitsLanded: 0,
        strikeHistory: [],
        outcome: null,
      },
      activeThrow: null, // { id, targetId, startedAt, hitAt, gen }
      throwN: 0,
      nextThrowAt: 0,
      holds: new Map(), // playerId -> hold
      holdN: 0,
      revives: [],
      breatherElapsed: 0,
      clownHitWindow: [],
      attacks: [],
      atkN: 0,
      nextEnemyAttackAt: 0,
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
    const failPred = (e) => e.allDowned === true;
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

  const isSuppressed = () => S.boss.suppressedUntil !== null && S.vt < S.boss.suppressedUntil;
  const isBanished = () => S.boss.hitsLanded >= HITS_REQUIRED;
  const isStrikeAvailable = () => activeLogicalPhase() === 'R3' && !isBanished() && isSuppressed();

  function currentSuppressionDamage() {
    if (isSuppressed()) return SUPPRESS_DAMAGE;
    return S.clownHitWindow
      .filter((h) => S.vt - h.at <= SUPPRESS_WINDOW_MS)
      .reduce((acc, h) => acc + h.amount, 0);
  }

  function activeThrowView() {
    if (!S.activeThrow) return null;
    return {
      id: S.activeThrow.id,
      targetId: S.activeThrow.targetId,
      startedAt: S.activeThrow.startedAt,
      hitAt: S.activeThrow.hitAt,
      remainingMs: Math.max(0, S.activeThrow.hitAt - S.vt),
    };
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
    if (!isPlay(S)) return { heard: false, reason: 'inactive' };
    const radius = source && source.radius !== undefined ? source.radius : undefined;
    return S.cur.noise(nodeId, radius, source || {});
  }

  // ------------------------------------------------------------ Humming Throw (R2 / R3)
  function cancelActiveThrow(reason) {
    if (!S.activeThrow) return false;
    const thr = S.activeThrow;
    S.activeThrow = null;
    log('clown-throw-cancelled', {
      id: thr.id,
      targetId: thr.targetId,
      reason: reason || 'cancelled',
    });
    return true;
  }

  function launchHummingThrow() {
    const targets = eligibleTargetPlayers();
    if (!targets.length) {
      S.nextThrowAt = S.vt + CFG.THROW_EVERY_MS;
      return false;
    }
    const target = targets[Math.floor(nextRand() * targets.length)];
    S.activeThrow = {
      id: `throw-${++S.throwN}`,
      targetId: target.id,
      startedAt: S.vt,
      hitAt: S.vt + TELL_WINDOW_MS,
      gen: S.stopGeneration,
    };
    S.nextThrowAt = S.vt + CFG.THROW_EVERY_MS;
    log('clown-throw-started', {
      id: S.activeThrow.id,
      targetId: target.id,
      startedAt: S.activeThrow.startedAt,
      hitAt: S.activeThrow.hitAt,
      tellWindowMs: TELL_WINDOW_MS,
    });
    return true;
  }

  function updateActiveThrow() {
    const ph = phase();
    if (ph !== 'R2' && ph !== 'R3') {
      if (S.activeThrow) cancelActiveThrow('wrong-phase');
      return;
    }

    const cState = S.cur.getCreatureState();
    const clownBusyOrDown = isSuppressed() || isBanished() || cState === 'Stunned' || cState === 'Down' || cState === 'Stopped';

    if (S.activeThrow) {
      const thr = S.activeThrow;
      const target = player(thr.targetId);
      if (thr.gen !== S.stopGeneration) {
        cancelActiveThrow('stop-generation');
      } else if (clownBusyOrDown) {
        cancelActiveThrow(isSuppressed() ? 'clown-suppressed' : 'clown-incapacitated');
      } else if (!target || !target.connected || target.downed) {
        cancelActiveThrow('target-down');
      } else if (target.trackingImmune) {
        cancelActiveThrow('target-tracking-immune');
      } else if (S.vt >= thr.hitAt) {
        S.activeThrow = null;
        const hit = damage(thr.targetId, THROW_DAMAGE, 'clown-throw-hit');
        if (hit) {
          log('clown-throw-hit', {
            id: thr.id,
            targetId: thr.targetId,
            amount: THROW_DAMAGE,
            hp: target.hp,
          });
        }
      }
      return;
    }

    if (!clownBusyOrDown && S.vt >= S.nextThrowAt) {
      launchHummingThrow();
    }
  }

  // ------------------------------------------------------------ enemies (R1 Stalkers / R2 Mimics)
  function spawnR1Stalkers() {
    const pad = (v, w) => String(v).padStart(w, '0');
    const nodes = allowedNodeIds().filter((id) => id !== 'hall');
    S.stalkers = [];
    for (let i = 0; i < R1_STALKER_COUNT; i += 1) {
      const id = `stalker-${pad(i + 1, 2)}`;
      const nodeId = nodes[Math.floor(nextRand() * nodes.length)];
      S.stalkers.push({
        id,
        kind: 'jack-in-box-stalker',
        nodeId,
        health: CFG.STALKER_HEALTH,
        damage: CFG.STALKER_DAMAGE,
        status: 'ALIVE',
        stumbledUntil: 0,
        nextPatrolAt: S.vt + CFG.ENEMY_PATROL_EVERY_MS,
      });
    }
    S.nextEnemyAttackAt = S.vt + CFG.STALKER_LUNGE_EVERY_MS;
    log('stalkers-spawned', {
      count: S.stalkers.length,
      stalkers: S.stalkers.map((e) => ({ id: e.id, nodeId: e.nodeId })),
    });
  }

  function spawnR2MimicWaves() {
    const pad = (v, w) => String(v).padStart(w, '0');
    const nodes = allowedNodeIds();
    const waves = [];
    for (let w = 0; w < R2_WAVES; w += 1) {
      const enemies = [];
      for (let i = 0; i < MIMICS_PER_WAVE; i += 1) {
        const id = `r2-w${w + 1}-mimic-${pad(i + 1, 2)}`;
        const nodeId = nodes[Math.floor(nextRand() * nodes.length)];
        enemies.push({
          id,
          kind: 'carnival-mimic',
          nodeId,
          health: CFG.MIMIC_HEALTH,
          damage: CFG.MIMIC_DAMAGE,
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
    S.mimicWaves = { currentWaveIndex: 0, waves };
    S.nextEnemyAttackAt = S.vt + CFG.MIMIC_LUNGE_EVERY_MS;
    S.nextThrowAt = S.vt + CFG.THROW_EVERY_MS;
    log('wave-started', {
      waveId: waves[0].id,
      waveIndex: 1,
      totalWaves: R2_WAVES,
      count: waves[0].enemies.length,
    });
  }

  function activeEnemies() {
    const ph = activeLogicalPhase();
    if (ph === 'R1') return S.stalkers;
    if (ph === 'R2' && S.mimicWaves && S.mimicWaves.currentWaveIndex < S.mimicWaves.waves.length) {
      const wave = S.mimicWaves.waves[S.mimicWaves.currentWaveIndex];
      return wave && wave.status === 'ACTIVE' ? wave.enemies : [];
    }
    return [];
  }

  function enemyById(id) {
    for (const e of S.stalkers) if (e.id === id) return e;
    if (S.mimicWaves) {
      for (const w of S.mimicWaves.waves) {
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

  // ------------------------------------------------------------ boss suppression / recovery
  function updateBossWindows() {
    if (isBanished()) return;
    if (S.boss.suppressedUntil !== null && S.vt >= S.boss.suppressedUntil) {
      S.boss.suppressedUntil = null;
      S.boss.recoveries += 1;
      const halfHp = Math.max(1, Math.round(S.boss.maxHp * RECOVERY_HP_RATIO));
      S.boss.hp = Math.max(S.boss.hp, halfHp);
      for (const [pid, ch] of Array.from(S.holds.entries())) {
        if (ch.kind === 'clown-strike') cancelHold(pid, 'clown-recovered');
      }
      if (phase() === 'R3') {
        S.nextThrowAt = Math.max(S.nextThrowAt, S.vt + CFG.THROW_EVERY_MS);
      }
      log('clown-recovered', {
        reason: 'suppression-expired',
        recoveries: S.boss.recoveries,
        hitsLanded: S.boss.hitsLanded,
        hitsRequired: HITS_REQUIRED,
        hp: S.boss.hp,
        maxHp: S.boss.maxHp,
      });
    }
  }

  function applyClownDamage(pid, amount, source) {
    const ph = phase();
    const wasSuppressed = isSuppressed();
    let damageDealt = 0;
    let suppressedNow = false;
    let stunned = false;

    if (ph === 'R3' && !isBanished() && !wasSuppressed) {
      damageDealt = Math.min(S.boss.hp, amount);
      S.boss.hp = Math.max(0, S.boss.hp - amount);
      S.clownHitWindow = S.clownHitWindow.filter((h) => S.vt - h.at <= SUPPRESS_WINDOW_MS);
      S.clownHitWindow.push({ at: S.vt, amount });
      const windowSum = S.clownHitWindow.reduce((acc, h) => acc + h.amount, 0);

      if (windowSum >= SUPPRESS_DAMAGE || S.boss.hp === 0) {
        suppressedNow = true;
        S.boss.suppressedUntil = S.vt + SUPPRESSED_DURATION_MS;
        S.clownHitWindow = [];
        cancelActiveThrow('clown-suppressed');
        S.cur.fell(SUPPRESSED_DURATION_MS);
        log('clown-suppressed', {
          by: pid,
          source,
          durationMs: SUPPRESSED_DURATION_MS,
          suppressedUntil: S.boss.suppressedUntil,
          hp: S.boss.hp,
          maxHp: S.boss.maxHp,
          strikeNodeId: STRIKE_NODE,
          hitsLanded: S.boss.hitsLanded,
          hitsRequired: HITS_REQUIRED,
        });
      }
    } else if (ph === 'R2') {
      S.clownHitWindow = S.clownHitWindow.filter((h) => S.vt - h.at <= SUPPRESS_WINDOW_MS);
      S.clownHitWindow.push({ at: S.vt, amount });
      const windowSum = S.clownHitWindow.reduce((acc, h) => acc + h.amount, 0);
      const cState = S.cur.getCreatureState();
      if (windowSum >= SUPPRESS_DAMAGE && cState !== 'Stunned' && cState !== 'Down' && cState !== 'Stopped') {
        S.clownHitWindow = [];
        stunned = S.cur.stun(STUN_DURATION_MS);
        if (stunned) {
          cancelActiveThrow('clown-stunned');
          log('clown-stunned', { by: pid, source, durationMs: STUN_DURATION_MS });
        }
      }
    }

    return { damageDealt, stunned, suppressedNow };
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
      const item = ch.itemId ? S.items.get(ch.itemId) : null;
      const itemOk = !ch.itemId || Boolean(item && item.state === 'CARRIED' && item.carriedBy === pid && !item.spent && item.uses > 0);
      const validPhase = ch.kind === 'clown-strike' && phase() === 'R3';
      const validWindow = ch.kind === 'clown-strike' ? isStrikeAvailable() : true;
      const valid = !!(p && p.connected && !p.downed && p.trackingState === 'tracking' &&
        validPhase && validWindow && !isBanished() && p.nodeId === ch.nodeId && itemOk);
      if (!valid) cancelHold(pid, !validWindow ? 'window-expired' : 'invalidated');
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
  function damage(pid, amount, source) {
    const p = player(pid);
    if (!p || p.downed || !isPlay(S) || !Number.isInteger(amount) || amount <= 0) return false;
    if (p.trackingImmune) {
      log('damage-blocked-tracking-loss', { playerId: pid, amount, source });
      return false;
    }
    p.hp = Math.max(0, p.hp - amount);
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
    if (S.activeThrow && S.activeThrow.targetId === p.id) {
      cancelActiveThrow('target-down');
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

  function checkLose() {
    const ph = phase();
    if (!PLAY.includes(ph) || S.players.size === 0) return;
    if (playersSorted().every((p) => p.downed || (!p.connected && (p.goneMs || 0) >= DISCONNECT_GRACE_MS))) {
      S.camp = CAMP.failCampaign(S.camp, S.rep.fail[ph], { allDowned: true }, S.real);
      cancelChannels('failed');
      cancelActiveThrow('failed');
      S.cur.stop();
      log('failed', {
        outcome: S.boss.outcome || 'PARTY_WIPED',
        bossHp: S.boss.hp,
        bossMaxHp: S.boss.maxHp,
        hitsLanded: S.boss.hitsLanded,
        hitsRequired: HITS_REQUIRED,
      });
    }
  }

  // ------------------------------------------------------------ combat / telegraphed lunges
  function beginAttack(a) {
    const atk = Object.assign({
      id: `atk-${++S.atkN}`,
      startedAt: S.vt,
      hitAt: S.vt + CFG.CHARGE_TELEGRAPH_MS,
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
    const enemy = a.creatureId ? enemyById(a.creatureId) : null;
    if (a.creatureId && (!enemy || enemy.status !== 'ALIVE')) {
      dropAttack(a, 'enemy-dead');
      return false;
    }
    const idx = S.attacks.indexOf(a);
    if (idx !== -1) S.attacks.splice(idx, 1);

    let outcome = 'turned';
    if (timing === 'TOO_LATE') {
      outcome = 'hit';
      const dmg = a.damage !== undefined ? a.damage : (enemy ? enemy.damage : CFG.STALKER_DAMAGE);
      damage(a.targetId, dmg, a.kind);
    } else if (timing === 'LAST_MOMENT') {
      outcome = 'stumble';
      if (enemy) enemy.stumbledUntil = Math.max(enemy.stumbledUntil || 0, S.vt + CFG.STUMBLE_MS);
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
      const e = a.creatureId ? enemyById(a.creatureId) : null;
      if (a.gen !== S.stopGeneration) dropAttack(a, 'stop-generation');
      else if (!p || !p.connected || p.downed) dropAttack(a, 'target-down');
      else if (p.trackingImmune) dropAttack(a, 'target-tracking-immune');
      else if (e && e.status !== 'ALIVE') dropAttack(a, 'enemy-dead');
      else if (S.vt >= a.hitAt) resolveAttack(a, 'TOO_LATE');
    }

    if ((ph === 'R1' || ph === 'R2') && S.vt >= S.nextEnemyAttackAt) {
      const cadence = ph === 'R1' ? CFG.STALKER_LUNGE_EVERY_MS : CFG.MIMIC_LUNGE_EVERY_MS;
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
          kind: ph === 'R1' ? 'stalker-lunge' : 'mimic-lunge',
          creatureId: chosen.id,
          targetId: target.id,
          damage: chosen.damage,
        });
      }
    }
  }

  // ------------------------------------------------------------ phases / progression
  function reportClear(round) {
    S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep[`R${round}`], { complete: true }, S.real);
    S.breatherElapsed = 0;
    S.clownHitWindow = [];
    S.strikeAt = {};
    cancelActiveThrow('round-cleared');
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
      spawnR2MimicWaves();
    } else if (S.camp.phase === 'R3') {
      S.nextThrowAt = S.vt + CFG.THROW_EVERY_MS;
      log('clown-finale-ready', {
        strikeNode: STRIKE_NODE,
        strikeDurationMs: STRIKE_DURATION_MS,
        hitsRequired: HITS_REQUIRED,
        tellWindowMs: TELL_WINDOW_MS,
        bossHp: S.boss.hp,
        bossMaxHp: S.boss.maxHp,
      });
    }
  }

  function waveLogic() {
    if (!S.mimicWaves || S.mimicWaves.currentWaveIndex >= S.mimicWaves.waves.length) return;
    const wave = S.mimicWaves.waves[S.mimicWaves.currentWaveIndex];
    if (!wave || wave.status !== 'ACTIVE') return;
    if (wave.enemies.every((e) => e.status === 'DEAD')) {
      wave.status = 'COMPLETED';
      log('wave-cleared', { waveId: wave.id, waveIndex: S.mimicWaves.currentWaveIndex + 1 });
      S.mimicWaves.currentWaveIndex += 1;
      if (S.mimicWaves.currentWaveIndex < S.mimicWaves.waves.length) {
        const nextWave = S.mimicWaves.waves[S.mimicWaves.currentWaveIndex];
        nextWave.status = 'ACTIVE';
        S.nextEnemyAttackAt = S.vt + CFG.MIMIC_LUNGE_EVERY_MS;
        log('wave-started', {
          waveId: nextWave.id,
          waveIndex: S.mimicWaves.currentWaveIndex + 1,
          totalWaves: R2_WAVES,
          count: nextWave.enemies.length,
        });
      }
    }
  }

  function checkProgress() {
    const ph = phase();
    if (ph === 'R1') {
      if (S.stalkers.length > 0 && S.stalkers.every((e) => e.status === 'DEAD')) {
        reportClear(1);
      }
    } else if (ph === 'R2') {
      waveLogic();
      if (S.mimicWaves && S.mimicWaves.waves.every((w) => w.status === 'COMPLETED')) {
        reportClear(2);
      }
    } else if (ph === 'R3') {
      if (isBanished()) {
        S.boss.outcome = BANISHED_OUTCOME;
        S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep.R3, { complete: true }, S.real);
        S.camp = CAMP.finishDebrief(S.camp, S.real);
        cancelChannels('complete');
        cancelActiveThrow('complete');
        S.cur.stop();
        log('complete', {
          outcome: BANISHED_OUTCOME,
          strikeNode: STRIKE_NODE,
          hitsLanded: S.boss.hitsLanded,
          hitsRequired: HITS_REQUIRED,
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
        if (S.activeThrow && S.activeThrow.targetId === p.id) {
          cancelActiveThrow('target-tracking-immune');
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
        if (S.activeThrow && S.activeThrow.targetId === p.id) {
          cancelActiveThrow('target-tracking-immune');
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
        damage(ev.targetId, ev.damage || CLOWN_MELEE_DAMAGE, 'clown-melee');
      }
    }
  }

  function advancePlayStep(dt) {
    S.vt += dt;
    for (const p of S.players.values()) {
      if (!p.connected && !p.downed) p.goneMs = (p.goneMs || 0) + dt;
    }
    updateBossWindows();
    if (!PLAY.includes(phase())) return;
    expireHolds();
    activateDueTrackingImmunities();
    syncBrainPlayers();
    const brainEvents = S.cur.advanceTo(S.vt);
    processBrainEvents(brainEvents);
    S.clownHitWindow = S.clownHitWindow.filter((h) => S.vt - h.at <= SUPPRESS_WINDOW_MS);
    validateChannels();
    completeRevives();
    patrolEnemies();
    attackLogic();
    updateActiveThrow();
    checkProgress();
    checkLose();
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
      if (S.boss.suppressedUntil !== null && S.boss.suppressedUntil > S.vt && S.boss.suppressedUntil < nextBoundary) {
        nextBoundary = S.boss.suppressedUntil;
      }
      if (S.activeThrow && S.activeThrow.hitAt > S.vt && S.activeThrow.hitAt < nextBoundary) {
        nextBoundary = S.activeThrow.hitAt;
      }
      const curPh = phase();
      const cState = S.cur.getCreatureState();
      if ((curPh === 'R2' || curPh === 'R3') && !S.activeThrow && !isSuppressed() && !isBanished() &&
          cState !== 'Stunned' && cState !== 'Down' && cState !== 'Stopped' &&
          S.nextThrowAt > S.vt && S.nextThrowAt < nextBoundary) {
        nextBoundary = S.nextThrowAt;
      }
      for (const a of S.attacks) {
        if (a.hitAt > S.vt && a.hitAt < nextBoundary) {
          nextBoundary = a.hitAt;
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
    cancelActiveThrow('all-stop');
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

  function startClownStrikeHold(pid, explicitItemId) {
    const p = player(pid);
    if (phase() !== 'R3') return fail('WRONG_PHASE', 'Clown strike is performed in R3');
    if (isBanished()) return fail('ALREADY_BANISHED', 'the Humming Clown is already banished');
    if (S.holds.has(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold');
    if (p.nodeId !== STRIKE_NODE) return fail('WRONG_NODE', `move to ${STRIKE_NODE} to strike the suppressed Clown`);
    if (!isStrikeAvailable()) {
      return fail('CLOWN_NOT_SUPPRESSED', 'suppress the Clown with 50 damage in 5s before striking at mouth');
    }
    for (const h of S.holds.values()) {
      if (h.kind === 'clown-strike') return fail('STRIKE_IN_PROGRESS', 'another player is already striking the Clown');
    }

    let boundItem = null;
    if (explicitItemId !== undefined) {
      if (typeof explicitItemId !== 'string' || !explicitItemId.trim()) {
        return fail('ITEM_NOT_CARRIED', 'invalid itemId');
      }
      const it = S.items.get(explicitItemId.trim());
      if (!it || it.state !== 'CARRIED' || it.carriedBy !== pid) {
        return fail('ITEM_NOT_CARRIED', 'you are not carrying that item');
      }
      if (it.spent || it.uses < 1) {
        return fail('ITEM_SPENT', 'item is unavailable');
      }
      boundItem = it;
    }

    const channelId = `hold-${++S.holdN}`;
    const ch = {
      id: channelId,
      kind: 'clown-strike',
      playerId: pid,
      itemId: boundItem ? boundItem.id : null,
      typeId: boundItem ? boundItem.typeId : null,
      nodeId: STRIKE_NODE,
      startedAt: S.vt,
      completeAt: S.vt + STRIKE_DURATION_MS,
      leaseExpiresAt: S.vt + HOLD_LEASE_MS,
      holdAcknowledgedAt: S.vt,
      stopGeneration: S.stopGeneration,
    };
    S.holds.set(pid, ch);
    noteNoise(STRIKE_NODE, { realOrFake: 'real', sourcePlayerId: pid });
    log('clown-strike-hold-started', {
      channelId,
      playerId: pid,
      itemId: ch.itemId,
      nodeId: STRIKE_NODE,
      completeAt: ch.completeAt,
      hitsLanded: S.boss.hitsLanded,
      hitsRequired: HITS_REQUIRED,
    });
    return ok({
      channelId,
      nodeId: STRIKE_NODE,
      itemId: ch.itemId,
      completeAt: ch.completeAt,
      leaseExpiresAt: ch.leaseExpiresAt,
      hitsLanded: S.boss.hitsLanded,
      hitsRequired: HITS_REQUIRED,
    });
  }

  function completeClownStrikeHold(pid, ch, commandId) {
    const p = player(pid);
    if (!isStrikeAvailable()) {
      cancelHold(pid, 'window-expired');
      return fail('CLOWN_NOT_SUPPRESSED', 'Clown suppression window expired');
    }
    const item = ch.itemId ? S.items.get(ch.itemId) : null;
    const itemOk = !ch.itemId || Boolean(item && item.state === 'CARRIED' && item.carriedBy === pid);
    if (!p || p.nodeId !== STRIKE_NODE || !itemOk) {
      cancelHold(pid, 'interrupted');
      return fail('HOLD_INTERRUPTED', 'clown strike hold was interrupted');
    }
    S.holds.delete(pid);
    S.boss.hitsLanded += 1;
    S.boss.strikeHistory.push({
      hitNumber: S.boss.hitsLanded,
      by: pid,
      at: S.vt,
      channelId: ch.id,
      commandId,
      itemId: ch.itemId,
    });
    noteNoise(STRIKE_NODE, { realOrFake: 'real', loud: true, radius: null, sourcePlayerId: pid });
    log('clown-strike-landed', {
      channelId: ch.id,
      playerId: pid,
      itemId: ch.itemId,
      nodeId: STRIKE_NODE,
      hitsLanded: S.boss.hitsLanded,
      hitsRequired: HITS_REQUIRED,
    });

    if (S.boss.hitsLanded >= HITS_REQUIRED) {
      S.boss.suppressedUntil = null;
      S.boss.outcome = BANISHED_OUTCOME;
      log('clown-banished', {
        channelId: ch.id,
        playerId: pid,
        nodeId: STRIKE_NODE,
        hitsLanded: S.boss.hitsLanded,
        outcome: BANISHED_OUTCOME,
      });
      return ok({
        completed: true,
        banished: true,
        hitsLanded: S.boss.hitsLanded,
        hitsRequired: HITS_REQUIRED,
        outcome: BANISHED_OUTCOME,
        nodeId: STRIKE_NODE,
      });
    }

    // Clown reels back and recovers immediately, requiring a fresh suppression for the next strike
    S.boss.suppressedUntil = null;
    S.clownHitWindow = [];
    const halfHp = Math.max(1, Math.round(S.boss.maxHp * RECOVERY_HP_RATIO));
    S.boss.hp = Math.max(S.boss.hp, halfHp);
    recoverBrainFromDown();
    S.nextThrowAt = Math.max(S.nextThrowAt, S.vt + CFG.THROW_EVERY_MS);
    log('clown-recovered', {
      reason: 'strike-reel',
      hitsLanded: S.boss.hitsLanded,
      hitsRequired: HITS_REQUIRED,
      hp: S.boss.hp,
      maxHp: S.boss.maxHp,
    });
    return ok({
      completed: true,
      banished: false,
      hitsLanded: S.boss.hitsLanded,
      hitsRequired: HITS_REQUIRED,
      suppressed: false,
      hp: S.boss.hp,
      maxHp: S.boss.maxHp,
      nodeId: STRIKE_NODE,
    });
  }

  function dodgeActiveThrow(pid, via) {
    if (!S.activeThrow || S.activeThrow.targetId !== pid) {
      return fail('NO_ACTIVE_THROW', 'no humming throw is aimed at you');
    }
    if (S.activeThrow.gen !== S.stopGeneration) {
      cancelActiveThrow('stop-generation');
      return fail('STALE_GENERATION', 'that throw belongs to an older stop generation');
    }
    const thr = S.activeThrow;
    const remainingMs = Math.max(0, thr.hitAt - S.vt);
    S.activeThrow = null;
    log('clown-throw-dodged', {
      id: thr.id,
      targetId: pid,
      via,
      remainingMs,
    });
    return ok({
      dodged: true,
      dodgedThrow: true,
      throwId: thr.id,
      via,
      outcome: 'dodged',
      remainingMs,
    });
  }

  function runSidestep(pid) {
    const thr = S.activeThrow && S.activeThrow.targetId === pid ? S.activeThrow : null;
    const a = S.attacks.filter((x) => x.targetId === pid).sort((x, y) => x.hitAt - y.hitAt)[0] || null;
    if (thr && (!a || thr.hitAt <= a.hitAt)) {
      return dodgeActiveThrow(pid, 'sidestep');
    }
    if (!a) return fail('NO_CHARGE', 'no telegraphed attack or humming throw is aimed at you');
    if (a.gen !== S.stopGeneration) {
      dropAttack(a, 'stop-generation');
      return fail('STALE_GENERATION', 'that attack belongs to an older stop generation');
    }
    const timing = S.vt - a.startedAt < CFG.SIDESTEP_EARLY_MS ? 'TOO_EARLY' : 'LAST_MOMENT';
    if (!resolveAttack(a, timing)) return fail('NO_CHARGE', 'that attack is gone');
    return ok({ timing, attackId: a.id, outcome: timing === 'LAST_MOMENT' ? 'stumble' : 'turned' });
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
        const bossHpMax = S.players.size <= 1 ? BOSS_HP_SOLO : BOSS_HP_PARTY;
        S.boss.maxHp = bossHpMax;
        S.boss.hp = bossHpMax;
        S.camp = CAMP.createCampaign(DEFINITION_ID, 'PROGRESSIVE', {
          runId: `clown-${S.opts.roomId}-${S.opts.seed}`,
          hostActorId: S.host,
          layoutId: S.opts.roomId,
          partyAtStart: playersSorted().map((x) => x.id),
          seed: S.opts.seed,
          now: S.real,
        });
        log('begin', { scenarioId: SCENARIO_ID, players: S.players.size, bossHpMax });
        return ok({ phase: phase(), bossHpMax });
      }
      case 'start': {
        if (!isHost) return fail('NOT_HOST', 'only the host can start the haunt');
        if (ph !== 'PREP') return fail('WRONG_PHASE', `cannot start from ${ph}`);
        if (S.found.length < PREP_FOUND_MIN) {
          return fail('PREP_NOT_READY', `find at least ${PREP_FOUND_MIN} items first`);
        }
        S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep.PREP, { ready: true }, S.real);
        spawnR1Stalkers();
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
      case 'useFlashBulb': {
        const d = needUp(); if (d) return d;
        if (ph !== 'R2' && ph !== 'R3') return fail('WRONG_PHASE', 'Flash Bulb is used against the Clown in R2/R3');
        if (ph === 'R3' && isSuppressed()) {
          return fail('CLOWN_ALREADY_SUPPRESSED', 'the Clown is already suppressed; strike at mouth');
        }
        const item = findCarriedItem(pid, 'FLASH_BULB', cmd.itemId);
        if (!item) return fail('ITEM_NOT_CARRIED', 'you must carry the Flash Bulb');
        if (item.spent || item.uses < 1) return fail('ITEM_SPENT', 'Flash Bulb has no uses left');
        if (S.vt < item.readyAt) return fail('ITEM_ON_COOLDOWN', 'Flash Bulb is cooling down');
        if (p.sanity < item.sanityCost) return fail('INSUFFICIENT_SANITY', 'not enough sanity to fire Flash Bulb');
        if (hops(p.nodeId, S.cur.getNodeId()) > HIT_RANGE_HOPS) {
          return fail('OUT_OF_RANGE', 'move to the Clown node or an adjacent node to fire Flash Bulb');
        }

        p.sanity -= item.sanityCost;
        item.uses -= 1;
        item.spent = item.uses === 0;
        item.readyAt = S.vt + item.cooldownMs;

        let throwDisrupted = false;
        let disruptedThrowId = null;
        if (S.activeThrow) {
          disruptedThrowId = S.activeThrow.id;
          S.activeThrow = null;
          throwDisrupted = true;
          log('clown-throw-disrupted', { id: disruptedThrowId, by: pid, itemId: item.id });
        }

        const { damageDealt, stunned, suppressedNow } = applyClownDamage(pid, FLASH_BULB_DAMAGE, 'flash-bulb');
        noteNoise(p.nodeId, { realOrFake: 'real', loud: true, radius: null, sourcePlayerId: pid });
        log('flash-bulb-used', {
          playerId: pid,
          itemId: item.id,
          amount: FLASH_BULB_DAMAGE,
          damageDealt,
          hp: S.boss.hp,
          maxHp: S.boss.maxHp,
          sanity: p.sanity,
          usesRemaining: item.uses,
          stunned,
          suppressed: isSuppressed(),
          suppressedNow,
          throwDisrupted,
          disruptedThrowId,
        });
        return ok({
          itemId: item.id,
          amount: FLASH_BULB_DAMAGE,
          damageDealt,
          hp: S.boss.hp,
          maxHp: S.boss.maxHp,
          sanity: p.sanity,
          usesRemaining: item.uses,
          readyAt: item.readyAt,
          stunned,
          suppressed: isSuppressed(),
          suppressedNow,
          strikeAvailable: isStrikeAvailable(),
          suppressionWindowDamage: currentSuppressionDamage(),
          throwDisrupted,
          disruptedThrowId,
          activeThrow: activeThrowView(),
          clownState: S.cur.getCreatureState(),
        });
      }
      case 'beginClownStrike': {
        const d = needUp(); if (d) return d;
        return startClownStrikeHold(pid, cmd.itemId);
      }
      case 'finishClownStrike': {
        const d = needUp(); if (d) return d;
        if (ph !== 'R3') return fail('WRONG_PHASE', 'Clown strike is performed in R3');
        const ch = S.holds.get(pid);
        if (!ch || ch.kind !== 'clown-strike') return fail('NO_ACTIVE_HOLD', 'no active clown strike hold');
        if (cmd.channelId !== undefined && cmd.channelId !== ch.id) return fail('STALE_CHANNEL', 'confirmation belongs to another hold');
        if (S.vt < ch.completeAt) return fail('HOLD_TOO_SHORT', '1.5 seconds of continuous strike hold required');
        return completeClownStrikeHold(pid, ch, cmd.commandId);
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
      case 'dodgeThrow': {
        const d = needUp(); if (d) return d;
        if (ph !== 'R2' && ph !== 'R3') return fail('WRONG_PHASE', 'Humming Throw is only active in R2/R3');
        return dodgeActiveThrow(pid, 'dodgeThrow');
      }
      case 'sidestep': {
        const d = needUp(); if (d) return d;
        return runSidestep(pid);
      }
      case 'strike': {
        const d = needUp(); if (d) return d;
        if (typeof cmd.targetId !== 'string' || !cmd.targetId.trim()) return fail('INVALID_COMMAND', 'targetId required');
        const tid = cmd.targetId.trim();
        const sledge = findCarriedItem(pid, 'SLEDGE_PROP');
        const sledgeBonus = sledge && !sledge.spent && sledge.uses > 0 ? SLEDGE_PROP_BONUS : 0;
        const dmg = CFG.STRIKE_DAMAGE + sledgeBonus;

        if (tid === 'clown') {
          if (ph !== 'R2' && ph !== 'R3') return fail('WRONG_PHASE', 'the Clown can only be struck in R2/R3');
          if (hops(p.nodeId, S.cur.getNodeId()) > CFG.STRIKE_RANGE_HOPS) return fail('OUT_OF_RANGE', 'too far from the Clown');
          if (S.vt - (S.strikeAt[pid] === undefined ? -Infinity : S.strikeAt[pid]) < CFG.STRIKE_COOLDOWN_MS) {
            return fail('COOLDOWN', 'strike is cooling down');
          }
          S.strikeAt[pid] = S.vt;
          const { damageDealt, stunned, suppressedNow } = applyClownDamage(pid, dmg, 'strike-clown');
          log('clown-struck', {
            playerId: pid,
            targetId: 'clown',
            damage: dmg,
            sledgeBonus,
            damageDealt,
            hp: S.boss.hp,
            maxHp: S.boss.maxHp,
            stunned,
            suppressed: isSuppressed(),
            suppressedNow,
          });
          return ok({
            targetId: 'clown',
            damage: dmg,
            sledgeBonus,
            damageDealt,
            hp: S.boss.hp,
            maxHp: S.boss.maxHp,
            stunned,
            suppressed: isSuppressed(),
            suppressedNow,
            strikeAvailable: isStrikeAvailable(),
            suppressionWindowDamage: currentSuppressionDamage(),
            clownState: S.cur.getCreatureState(),
          });
        }

        if (ph !== 'R1' && ph !== 'R2') return fail('WRONG_PHASE', 'no stalkers or mimics to strike right now');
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
          sledgeBonus,
          remainingHealth: target.health,
          dead: target.status === 'DEAD',
        });
        if (target.status === 'DEAD') {
          for (const a of S.attacks.filter((x) => x.creatureId === target.id)) dropAttack(a, 'enemy-dead');
        }
        return ok({
          targetId: target.id,
          damage: dmg,
          sledgeBonus,
          remainingHealth: target.health,
          dead: target.status === 'DEAD',
        });
      }
      case 'hitClown': {
        const d = needUp(); if (d) return d;
        const amount = cmd.amount === undefined ? CFG.STRIKE_DAMAGE : cmd.amount;
        if (!Number.isInteger(amount) || amount < 1 || amount > 200) {
          return fail('INVALID_COMMAND', 'amount 1..200 required');
        }
        if (ph !== 'R2' && ph !== 'R3') return fail('WRONG_PHASE', 'the Clown can only be struck in R2/R3');
        if (hops(p.nodeId, S.cur.getNodeId()) > HIT_RANGE_HOPS) return fail('OUT_OF_RANGE', 'too far from the Clown');

        const { damageDealt, stunned, suppressedNow } = applyClownDamage(pid, amount, 'hit-clown');
        log('clown-hit', {
          playerId: pid,
          amount,
          damageDealt,
          hp: S.boss.hp,
          maxHp: S.boss.maxHp,
          stunned,
          suppressed: isSuppressed(),
          suppressedNow,
        });
        return ok({
          amount,
          damageDealt,
          hp: S.boss.hp,
          maxHp: S.boss.maxHp,
          stunned,
          suppressed: isSuppressed(),
          suppressedNow,
          strikeAvailable: isStrikeAvailable(),
          suppressionWindowDamage: currentSuppressionDamage(),
          clownState: S.cur.getCreatureState(),
        });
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
        S.hostPaused = true;
        // Host-drop pause freezes play clock, active throw tell timers, suppression timers,
        // hold leases, and breathers while pausing gameplay until the host reconnects.
        log('host-paused', { playerId: pid });
      } else {
        cancelPlayerChannels(pid, 'disconnected');
        if (S.activeThrow && S.activeThrow.targetId === pid) {
          cancelActiveThrow('target-disconnected');
        }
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

    // Return any carried items to the floor at the player's last node so the party cannot soft-lock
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
    if (S.activeThrow && S.activeThrow.targetId === pid) {
      cancelActiveThrow('seat-expired');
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
        cancelActiveThrow('host-expired');
        cancelChannels('host-expired');
        log('host-expired', { previousHost: pid });
      }
    }
    validateChannels();
    if (!S.stopped && S.players.size > 0) checkLose();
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
    const clown = {
      species: 'humming-clown',
      nodeId: bState.nodeId,
      state: bState.state,
      frozen: S.stopped || S.hostPaused || !isPlay(S) || suppressed,
      lastKnown: bState.lastKnown ? { nodeId: bState.lastKnown.nodeId, realOrFake: bState.lastKnown.realOrFake } : null,
    };

    const clownStatus = {
      hp: S.boss.hp,
      maxHp: S.boss.maxHp,
      suppressed,
      suppressedRemainingMs: suppressed ? Math.max(0, S.boss.suppressedUntil - S.vt) : 0,
      suppressionWindowDamage: currentSuppressionDamage(),
      suppressionThreshold: SUPPRESS_DAMAGE,
      hitsLanded: S.boss.hitsLanded,
      hitsRequired: HITS_REQUIRED,
      strikeAvailable: isStrikeAvailable(),
      strikeNodeId: STRIKE_NODE,
      activeThrow: activeThrowView(),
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

    const waveView = (activeLogicalPhase() === 'R2' && S.mimicWaves)
      ? {
          index: Math.min(S.mimicWaves.currentWaveIndex + 1, S.mimicWaves.waves.length),
          total: S.mimicWaves.waves.length,
          remainingAlive: enemies.filter((e) => e.alive).length,
        }
      : null;

    const strikeTargets = [];
    if (me && !me.downed && PLAY.includes(ph)) {
      for (const e of enemies) {
        if (e.alive && hops(me.nodeId, e.nodeId) <= CFG.STRIKE_RANGE_HOPS) strikeTargets.push(e.id);
      }
      if ((ph === 'R2' || ph === 'R3') && !suppressed && hops(me.nodeId, bState.nodeId) <= HIT_RANGE_HOPS) {
        strikeTargets.push('clown');
      }
    }

    return {
      type: 'snapshot',
      scenarioId: SCENARIO_ID,
      at: S.vt,
      stopGeneration: S.stopGeneration,
      round: {
        id: 'CLOWN',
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
      clown,
      creature: clone(clown),
      haunt: {
        scenarioId: SCENARIO_ID,
        phase: ph,
        host: S.host,
        hostPaused: S.hostPaused,
        pauseReason: S.hostPaused ? 'host-disconnected' : null,
        prep: { found: S.found.length, need: PREP_FOUND_MIN, foundIds: S.found.slice() },
        clown: clownStatus,
        boss: clone(clownStatus),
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
      stalkers: S.stalkers,
      mimicWaves: S.mimicWaves,
      boss: S.boss,
      activeThrow: S.activeThrow,
      throwN: S.throwN,
      nextThrowAt: S.nextThrowAt,
      holds: Array.from(S.holds.values()),
      holdN: S.holdN,
      revives: S.revives,
      breatherElapsed: S.breatherElapsed,
      clownHitWindow: S.clownHitWindow,
      attacks: S.attacks,
      atkN: S.atkN,
      nextEnemyAttackAt: S.nextEnemyAttackAt,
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
      trackingState: p.trackingState || 'tracking',
      trackingLostAtVt: p.trackingLostAtVt ?? null,
      trackingImmune: Boolean(p.trackingImmune),
    })]));
    S.items = new Map(c.items.map((it) => [it.id, Object.assign({ reusable: false }, it)]));
    S.found = c.found || [];
    S.camp = c.camp ? CAMP.restoreCampaign(c.camp) : null;
    S.preStopCamp = c.preStopCamp ? CAMP.restoreCampaign(c.preStopCamp) : null;
    S.stalkers = c.stalkers || [];
    S.mimicWaves = c.mimicWaves || null;
    S.boss = Object.assign({
      hp: BOSS_HP_PARTY,
      maxHp: BOSS_HP_PARTY,
      suppressedUntil: null,
      recoveries: 0,
      hitsLanded: 0,
      strikeHistory: [],
      outcome: null,
    }, c.boss || {});
    S.activeThrow = c.activeThrow || null;
    S.throwN = c.throwN || 0;
    S.nextThrowAt = c.nextThrowAt || 0;
    S.holds = new Map((c.holds || []).map((h) => [h.playerId, h]));
    S.holdN = c.holdN || 0;
    S.revives = c.revives || [];
    S.breatherElapsed = c.breatherElapsed || 0;
    S.clownHitWindow = c.clownHitWindow || [];
    S.attacks = c.attacks || [];
    S.atkN = c.atkN || 0;
    S.nextEnemyAttackAt = c.nextEnemyAttackAt || 0;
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
  createClownHaunt,
  createHaunt: createClownHaunt,
  SCENARIO_ID,
  DEFINITION_ID,
  STRIKE_NODE,
  STRIKE_DURATION_MS,
  HITS_REQUIRED,
  TELL_WINDOW_MS,
  BOSS_HP_PARTY,
  BOSS_HP_SOLO,
  SUPPRESS_DAMAGE,
  SUPPRESS_WINDOW_MS,
  SUPPRESSED_DURATION_MS,
  RECOVERY_HP_RATIO,
  STUN_DURATION_MS,
  THROW_DAMAGE,
  BANISHED_OUTCOME,
  HOLD_LEASE_MS,
  FLASH_BULB_DAMAGE,
  SLEDGE_PROP_BONUS,
  CLOWN_MELEE_DAMAGE,
  PREP_FOUND_MIN,
  BREATHER_MS,
  R1_STALKER_COUNT,
  R2_WAVES,
  MIMICS_PER_WAVE,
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
  HAUNT_FINALES_WAVE2,
};
