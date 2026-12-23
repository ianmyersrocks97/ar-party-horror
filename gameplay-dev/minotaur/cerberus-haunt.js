'use strict';

/*
 * Cerberus full-haunt authoritative loop director (H5-03.cerberus-gate —
 * Cerberus: Three-Headed Gate).
 *
 * Pure, clock-injected (`advanceTo(realMs)`), seeded deterministic RNG (no
 * wall-clock reads, no unseeded randomness). Reuses brain.js (Cerberus movement/
 * patrol/chase/stun/down/attack), campaign-lifecycle.cjs (multi-round phases),
 * fixture.js (graph), contract.cjs (metric room layouts), and
 * haunt-finales-wave2.json (H5-03.cerberus-gate parameters).
 *
 * Designed for location-based phone AR with very little touchscreen input:
 * physical sidestep dodges Pup/Hound lunges and Cerberus's telegraphed Mark Dash
 * (un-dodged hits deal 15 HP and add +1 markTag; 3 markTags fail the haunt as
 * CERBERUS_TRIBUTE_TAKEN). Players win in R3 either by delivering 3 witnessed
 * obol tributes at `tribute-door` and gathering all living players there for a
 * 2s Gate Pass (CERBERUS_GATE_PASSED), or by speaking Cerberus's true name at
 * `spine`, suppressing Cerberus (50 dmg in 5s -> 12s suppression), and holding
 * the Obsidian Mirror at `spine` for 2s (CERBERUS_BANISHED).
 *
 * Flow:
 *   LOBBY -> begin (bossHpMax: 100 solo / 200 party) -> PREP (pick up >= 2 items:
 *     obol-01, obol-02, obol-03, obsidian-mirror)
 *   -> start -> R1 (3 Cerberus Pups pup-01..03 patrolling & telegraphing lunges)
 *   -> BREATHER_1 (45s, full heal, host-only skipBreather)
 *   -> R2 (2 waves x 2 Gate Hounds + active Cerberus prowl & telegraphed Mark Dash)
 *   -> BREATHER_2 (45s, full heal, host-only skipBreather)
 *   -> R3 (Cerberus: Three-Headed Gate —
 *      Win Path A [Gate Passage]: deliver 3 witnessed obols at `tribute-door`
 *        (2s hold each; solo uses Director witness) + gather all living connected
 *        players at `tribute-door` for 2s `beginGatePass`/`finishGatePass`
 *        -> COMPLETE CERBERUS_GATE_PASSED;
 *      Win Path B [True-Name Mirror Banish]: `speakTrueName` at `spine` +
 *        suppress Cerberus (50 dmg in 5s -> 12s suppressed) + 2s
 *        `beginMirrorBanish`/`finishMirrorBanish` with `obsidian-mirror` at `spine`
 *        -> COMPLETE CERBERUS_BANISHED)
 *   -> COMPLETE | FAILED | STOPPED.
 */

const { buildGraph, MAX_SEEN } = require('./engine.js');
const brainLib = require('./brain.js');
const fixture = require('./fixture.js');
const contract = require('../minotaur-scene/sandbox/contract.cjs');
const CAMP = require('../minotaur-scene/sandbox/content/campaign-lifecycle.cjs');
const HAUNT_FINALES_WAVE2 = require('../minotaur-scene/sandbox/content/haunt-finales-wave2.json');
const { soak, force } = require('./haunt-shop.js');

const CERBERUS_SCENARIO = HAUNT_FINALES_WAVE2.scenarios.find((s) => s.id === 'H5-03.cerberus-gate');

const SCENARIO_ID = CERBERUS_SCENARIO ? CERBERUS_SCENARIO.id : 'H5-03.cerberus-gate';
const DEFINITION_ID = 'campaign.tribute-is-due.draft';
const GATE_PASSED_OUTCOME = 'CERBERUS_GATE_PASSED';
const BANISHED_OUTCOME = 'CERBERUS_BANISHED';
const TRIBUTE_TAKEN_OUTCOME = 'CERBERUS_TRIBUTE_TAKEN';

const TRIBUTE_NODE = CERBERUS_SCENARIO && CERBERUS_SCENARIO.roles && CERBERUS_SCENARIO.roles['cerberus-tribute']
  ? CERBERUS_SCENARIO.roles['cerberus-tribute']
  : 'tribute-door';
const GATE_NODE = CERBERUS_SCENARIO && CERBERUS_SCENARIO.roles && CERBERUS_SCENARIO.roles['cerberus-gate']
  ? CERBERUS_SCENARIO.roles['cerberus-gate']
  : 'tribute-door';
const MIRROR_NODE = CERBERUS_SCENARIO && CERBERUS_SCENARIO.roles && CERBERUS_SCENARIO.roles['cerberus-mirror']
  ? CERBERUS_SCENARIO.roles['cerberus-mirror']
  : 'spine';

const TRIBUTE_DURATION_MS = CERBERUS_SCENARIO && Number.isInteger(CERBERUS_SCENARIO.tributeDurationMs)
  ? CERBERUS_SCENARIO.tributeDurationMs
  : 2000;
const GATE_DURATION_MS = CERBERUS_SCENARIO && Number.isInteger(CERBERUS_SCENARIO.gateDurationMs)
  ? CERBERUS_SCENARIO.gateDurationMs
  : 2000;
const BANISH_DURATION_MS = CERBERUS_SCENARIO && Number.isInteger(CERBERUS_SCENARIO.banishDurationMs)
  ? CERBERUS_SCENARIO.banishDurationMs
  : 2000;
const TRIBUTES_REQUIRED = CERBERUS_SCENARIO && Number.isInteger(CERBERUS_SCENARIO.tributesRequired)
  ? CERBERUS_SCENARIO.tributesRequired
  : 3;
const MAX_MARK_TAGS = CERBERUS_SCENARIO && Number.isInteger(CERBERUS_SCENARIO.maxMarkTags)
  ? CERBERUS_SCENARIO.maxMarkTags
  : 3;

const PREP_FOUND_MIN = 2;
const HOLD_LEASE_MS = 1500;
const BREATHER_MS = 45000;
const R1_PUP_COUNT = 3;
const R2_WAVES = 2;
const HOUNDS_PER_WAVE = 2;

const BOSS_HP_PARTY = 200;
const BOSS_HP_SOLO = 100;
const SUPPRESS_DAMAGE = 50;
const SUPPRESS_WINDOW_MS = 5000;
const SUPPRESSED_DURATION_MS = 12000;
const RECOVERY_HP_RATIO = 0.5;
const R2_STUN_MS = 2000;

const OBSIDIAN_MIRROR_BONUS = 15;
const MARK_DASH_DAMAGE = 15;
const CERBERUS_MELEE_DAMAGE = 20;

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
  OBSIDIAN_MIRROR_BONUS,
  PUP_HEALTH: 40,
  PUP_DAMAGE: 15,
  HOUND_HEALTH: 25,
  HOUND_DAMAGE: 15,
  MARK_DASH_DAMAGE,
  CERBERUS_MELEE_DAMAGE,
  LUNGE_TELEGRAPH_MS: 1500,
  MARK_DASH_TELEGRAPH_MS: 1500,
  SIDESTEP_EARLY_MS: 500,
  STUMBLE_MS: 2000,
  PUP_LUNGE_EVERY_MS: 6000,
  HOUND_LUNGE_EVERY_MS: 5000,
  MARK_DASH_EVERY_MS: 7000,
  ENEMY_PATROL_EVERY_MS: 4000,
  STRIKE_COOLDOWN_MS: 1000,
  STRIKE_RANGE_HOPS: 1,
};
const CFG = ATTACK_CONFIG;

const ITEMS = [
  {
    id: 'obol-01',
    typeId: 'OBOL_TRIBUTE',
    label: 'Obol Tribute I',
    nodeId: 'corner-a',
    uses: 1,
    reusable: false,
    sanityCost: 0,
    cooldownMs: 0,
  },
  {
    id: 'obol-02',
    typeId: 'OBOL_TRIBUTE',
    label: 'Obol Tribute II',
    nodeId: 'corner-b',
    uses: 1,
    reusable: false,
    sanityCost: 0,
    cooldownMs: 0,
  },
  {
    id: 'obol-03',
    typeId: 'OBOL_TRIBUTE',
    label: 'Obol Tribute III',
    nodeId: 'mouth',
    uses: 1,
    reusable: false,
    sanityCost: 0,
    cooldownMs: 0,
  },
  {
    id: 'obsidian-mirror',
    typeId: 'OBSIDIAN_MIRROR',
    label: 'Obsidian Mirror',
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

function createCerberusHaunt(options = {}) {
  let S;
  let expiryBatch = null; // scoped to one synchronous clock advance, never checkpointed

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
      pups: [],
      houndWaves: null, // { currentWaveIndex, waves: [{ id, status, enemies: [...] }] }
      boss: {
        hp: BOSS_HP_PARTY,
        maxHp: BOSS_HP_PARTY,
        suppressedUntil: null,
        recoveries: 0,
        tributesDelivered: 0,
        tributeHistory: [],
        markTags: 0,
        trueNameSpoken: false,
        trueNameSpokenBy: null,
        trueNameSpokenAt: null,
        gatePassed: false,
        gatePassedBy: null,
        gatePassedAt: null,
        banished: false,
        banishedBy: null,
        banishedAt: null,
        outcome: null,
        completedAt: null,
      },
      holds: new Map(), // playerId -> hold
      holdN: 0,
      revives: [],
      breatherElapsed: 0,
      cerberusHitWindow: [],
      attacks: [],
      atkN: 0,
      nextEnemyAttackAt: 0,
      nextMarkDashAt: 0,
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
    const failPred = (e) => e.allDowned === true || e.markTagsExceeded === true;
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
  const isBossDone = () => S.boss.gatePassed || S.boss.banished;
  const isGateReady = () => activeLogicalPhase() === 'R3' && !isBossDone() && S.boss.tributesDelivered >= TRIBUTES_REQUIRED;
  const isAllLivingAtGate = () => {
    const living = upPlayers();
    return living.length > 0 && living.every((p) => p.nodeId === GATE_NODE);
  };
  const isMirrorAvailable = () => activeLogicalPhase() === 'R3' && !isBossDone() && S.boss.trueNameSpoken && isSuppressed();

  function getTributeWitness(pid) {
    const living = upPlayers();
    if (living.length <= 1) {
      return { ok: true, witnessId: 'director', directorWitness: true };
    }
    const witness = living.find((p) => p.id !== pid && p.nodeId === TRIBUTE_NODE && p.trackingState === 'tracking');
    if (witness) {
      return { ok: true, witnessId: witness.id, directorWitness: false };
    }
    return { ok: false, witnessId: null, directorWitness: false };
  }

  function currentSuppressionDamage() {
    if (isSuppressed()) return SUPPRESS_DAMAGE;
    return S.cerberusHitWindow
      .filter((h) => S.vt - h.at <= SUPPRESS_WINDOW_MS)
      .reduce((acc, h) => acc + h.amount, 0);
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

  // ------------------------------------------------------------ enemies (R1 Pups / R2 Gate Hounds)
  function spawnR1Pups() {
    const pad = (v, w) => String(v).padStart(w, '0');
    const nodes = allowedNodeIds().filter((id) => id !== 'hall');
    S.pups = [];
    for (let i = 0; i < R1_PUP_COUNT; i += 1) {
      const id = `pup-${pad(i + 1, 2)}`;
      const nodeId = nodes[Math.floor(nextRand() * nodes.length)];
      S.pups.push({
        id,
        kind: 'cerberus-pup',
        nodeId,
        health: CFG.PUP_HEALTH,
        damage: CFG.PUP_DAMAGE,
        status: 'ALIVE',
        stumbledUntil: 0,
        nextPatrolAt: S.vt + CFG.ENEMY_PATROL_EVERY_MS,
      });
    }
    S.nextEnemyAttackAt = S.vt + CFG.PUP_LUNGE_EVERY_MS;
    log('pups-spawned', {
      count: S.pups.length,
      pups: S.pups.map((e) => ({ id: e.id, nodeId: e.nodeId })),
    });
  }

  function spawnR2HoundWaves() {
    const pad = (v, w) => String(v).padStart(w, '0');
    const nodes = allowedNodeIds();
    const waves = [];
    for (let w = 0; w < R2_WAVES; w += 1) {
      const enemies = [];
      for (let i = 0; i < HOUNDS_PER_WAVE; i += 1) {
        const id = `r2-w${w + 1}-hound-${pad(i + 1, 2)}`;
        const nodeId = nodes[Math.floor(nextRand() * nodes.length)];
        enemies.push({
          id,
          kind: 'gate-hound',
          nodeId,
          health: CFG.HOUND_HEALTH,
          damage: CFG.HOUND_DAMAGE,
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
    S.houndWaves = { currentWaveIndex: 0, waves };
    S.nextEnemyAttackAt = S.vt + CFG.HOUND_LUNGE_EVERY_MS;
    S.nextMarkDashAt = S.vt + CFG.MARK_DASH_EVERY_MS;
    log('wave-started', {
      waveId: waves[0].id,
      waveIndex: 1,
      totalWaves: R2_WAVES,
      count: waves[0].enemies.length,
    });
  }

  function activeEnemies() {
    const ph = activeLogicalPhase();
    if (ph === 'R1') return S.pups;
    if (ph === 'R2' && S.houndWaves && S.houndWaves.currentWaveIndex < S.houndWaves.waves.length) {
      const wave = S.houndWaves.waves[S.houndWaves.currentWaveIndex];
      return wave && wave.status === 'ACTIVE' ? wave.enemies : [];
    }
    return [];
  }

  function enemyById(id) {
    for (const e of S.pups) if (e.id === id) return e;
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
      const nextNode = opts[Math.floor(nextRand() * opts.length)];
      e.nodeId = nextNode;
      log('enemy-moved', { enemyId: e.id, kind: e.kind, nodeId: nextNode });
    }
  }

  // ------------------------------------------------------------ boss suppression / recovery
  function updateBossWindows() {
    if (isBossDone()) return;
    if (S.boss.suppressedUntil !== null && S.vt >= S.boss.suppressedUntil) {
      S.boss.suppressedUntil = null;
      S.boss.recoveries += 1;
      const halfHp = Math.max(1, Math.round(S.boss.maxHp * RECOVERY_HP_RATIO));
      S.boss.hp = Math.max(S.boss.hp, halfHp);
      for (const [pid, ch] of Array.from(S.holds.entries())) {
        if (ch.kind === 'cerberus-mirror') cancelHold(pid, 'cerberus-recovered');
      }
      recoverBrainFromDown();
      if (phase() === 'R3') {
        S.nextMarkDashAt = Math.max(S.nextMarkDashAt, S.vt + CFG.MARK_DASH_EVERY_MS);
      }
      log('cerberus-recovered', {
        reason: 'suppression-expired',
        recoveries: S.boss.recoveries,
        tributesDelivered: S.boss.tributesDelivered,
        tributesRequired: TRIBUTES_REQUIRED,
        trueNameSpoken: S.boss.trueNameSpoken,
        hp: S.boss.hp,
        maxHp: S.boss.maxHp,
      });
    }
  }

  function applyCerberusDamage(pid, amount, source) {
    const ph = phase();
    const wasSuppressed = isSuppressed();
    let damageDealt = 0;
    let suppressedNow = false;
    let stunned = false;

    if (ph === 'R3' && !isBossDone() && !wasSuppressed) {
      damageDealt = Math.min(S.boss.hp, amount);
      S.boss.hp = Math.max(0, S.boss.hp - amount);
      S.cerberusHitWindow = S.cerberusHitWindow.filter((h) => S.vt - h.at <= SUPPRESS_WINDOW_MS);
      S.cerberusHitWindow.push({ at: S.vt, amount });
      const windowSum = S.cerberusHitWindow.reduce((acc, h) => acc + h.amount, 0);

      if (windowSum >= SUPPRESS_DAMAGE || S.boss.hp === 0) {
        suppressedNow = true;
        S.boss.suppressedUntil = S.vt + SUPPRESSED_DURATION_MS;
        S.cerberusHitWindow = [];
        for (const a of S.attacks.filter((x) => x.creatureId === 'cerberus')) {
          dropAttack(a, 'cerberus-suppressed');
        }
        S.cur.fell(SUPPRESSED_DURATION_MS);
        log('cerberus-suppressed', {
          by: pid,
          source,
          durationMs: SUPPRESSED_DURATION_MS,
          suppressedUntil: S.boss.suppressedUntil,
          hp: S.boss.hp,
          maxHp: S.boss.maxHp,
          trueNameSpoken: S.boss.trueNameSpoken,
          mirrorNodeId: MIRROR_NODE,
        });
      }
    } else if (ph === 'R2') {
      S.cerberusHitWindow = S.cerberusHitWindow.filter((h) => S.vt - h.at <= SUPPRESS_WINDOW_MS);
      S.cerberusHitWindow.push({ at: S.vt, amount });
      const windowSum = S.cerberusHitWindow.reduce((acc, h) => acc + h.amount, 0);
      const cState = S.cur.getCreatureState();
      if (windowSum >= SUPPRESS_DAMAGE && cState !== 'Stunned' && cState !== 'Down' && cState !== 'Stopped') {
        S.cerberusHitWindow = [];
        stunned = S.cur.stun(R2_STUN_MS);
        if (stunned) {
          for (const a of S.attacks.filter((x) => x.creatureId === 'cerberus')) {
            dropAttack(a, 'cerberus-stunned');
          }
          log('cerberus-stunned', { by: pid, source, durationMs: R2_STUN_MS });
        }
      }
    }

    return { damageDealt, stunned, suppressedNow };
  }

  // ------------------------------------------------------------ holds / revives / attacks
  function checkChannelStart(pid) {
    // A restored hold may already be expired before the next clock step. Release
    // both its owner and its unique ritual role before anyone claims a channel.
    expireHolds();
    if (S.holds.has(pid) || S.revives.some((r) => r.reviverId === pid)) {
      return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
    }
    return null;
  }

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

  // Check at confirmation as well as on clock steps. An acknowledgement can
  // arrive at the saved instant of a restored hold, with no intervening tick.
  function checkLease(pid, ch) {
    if (ch.stopGeneration !== S.stopGeneration) {
      cancelHold(pid, 'stop-generation');
      return fail('STALE_GENERATION', 'hold belongs to an older stop generation');
    }
    if (S.vt >= ch.leaseExpiresAt) {
      cancelHold(pid, 'lease-expired');
      return fail('NO_ACTIVE_HOLD', 'the ritual hold expired');
    }
    return null;
  }

  function expireHolds() {
    for (const [pid, ch] of S.holds) checkLease(pid, ch);
  }

  function checkChannel(pid, ch, cmd) {
    if (!ch) return fail('NO_ACTIVE_HOLD', 'no active hold to acknowledge');
    const expired = checkLease(pid, ch);
    if (expired) return expired;
    if (typeof cmd.channelId !== 'string' || !cmd.channelId.trim()) return fail('INVALID_COMMAND', 'channelId required');
    if (cmd.channelId !== ch.id) return fail('STALE_CHANNEL', 'confirmation belongs to another hold');
    return null;
  }

  function validateChannels() {
    for (const [pid, ch] of Array.from(S.holds.entries())) {
      const p = player(pid);
      const item = ch.itemId ? S.items.get(ch.itemId) : null;
      const itemOk = !ch.itemId || Boolean(item && item.state === 'CARRIED' && item.carriedBy === pid && !item.spent && item.uses > 0);
      const baseOk = Boolean(p && p.connected && !p.downed && p.trackingState === 'tracking' &&
        phase() === 'R3' && !isBossDone() && p.nodeId === ch.nodeId && itemOk);

      if (!baseOk) {
        cancelHold(pid, 'invalidated');
        continue;
      }

      if (ch.kind === 'cerberus-tribute') {
        const witness = getTributeWitness(pid);
        if (S.boss.tributesDelivered >= TRIBUTES_REQUIRED) {
          cancelHold(pid, 'tributes-complete');
        } else if (!witness.ok) {
          cancelHold(pid, 'witness-lost');
        } else {
          // A different witness (including the solo director) can take over without
          // granting the bearer a new heartbeat or restarting the tribute.
          ch.witnessId = witness.witnessId;
          ch.directorWitness = witness.directorWitness;
        }
      } else if (ch.kind === 'cerberus-gate') {
        if (!isGateReady()) {
          cancelHold(pid, 'gate-not-ready');
        } else if (!isAllLivingAtGate()) {
          cancelHold(pid, 'player-left-gate');
        }
      } else if (ch.kind === 'cerberus-mirror') {
        if (!isMirrorAvailable()) {
          cancelHold(pid, 'window-expired');
        }
      } else {
        cancelHold(pid, 'invalidated');
      }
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

  function failRun(reason, evidence) {
    const ph = phase();
    if (!PLAY.includes(ph)) return;
    const outcome = reason === 'mark-tags-exceeded'
      ? TRIBUTE_TAKEN_OUTCOME
      : (S.boss.outcome || 'PARTY_WIPED');
    S.boss.outcome = outcome;
    S.camp = CAMP.failCampaign(S.camp, S.rep.fail[ph], evidence, S.real);
    cancelChannels('failed');
    S.cur.stop();
    log('failed', {
      outcome,
      reason,
      bossHp: S.boss.hp,
      bossMaxHp: S.boss.maxHp,
      tributesDelivered: S.boss.tributesDelivered,
      tributesRequired: TRIBUTES_REQUIRED,
      markTags: S.boss.markTags,
      maxMarkTags: MAX_MARK_TAGS,
    });
  }

  function checkLose() {
    const ph = phase();
    if (!PLAY.includes(ph) || S.hostPaused || S.players.size === 0) return;
    if (S.boss.markTags >= MAX_MARK_TAGS) {
      failRun('mark-tags-exceeded', { markTagsExceeded: true, markTags: S.boss.markTags });
      return;
    }
    // Only a party wipe depends on the final roster. A third mark still ends combat immediately.
    if (expiryBatch && S.vt === expiryBatch.at) return;
    if (playersSorted().every((p) => p.downed || (!p.connected && (p.goneMs || 0) >= DISCONNECT_GRACE_MS))) {
      failRun('party-wiped', { allDowned: true });
    }
  }

  // ------------------------------------------------------------ combat / telegraphed lunges & Mark Dash
  function beginAttack(a) {
    const telegraph = a.telegraphMs !== undefined ? a.telegraphMs : CFG.LUNGE_TELEGRAPH_MS;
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
    const isCerberus = a.creatureId === 'cerberus';
    const enemy = a.creatureId && !isCerberus ? enemyById(a.creatureId) : null;
    if (a.creatureId && !isCerberus && (!enemy || enemy.status !== 'ALIVE')) {
      dropAttack(a, 'enemy-dead');
      return false;
    }
    const idx = S.attacks.indexOf(a);
    if (idx !== -1) S.attacks.splice(idx, 1);

    let outcome = 'turned';
    let markTagged = false;
    if (timing === 'TOO_LATE') {
      outcome = 'hit';
      const dmg = a.damage !== undefined ? a.damage : (enemy ? enemy.damage : CFG.MARK_DASH_DAMAGE);
      if (a.kind === 'cerberus-mark-dash') {
        const target = player(a.targetId);
        const canLand = Boolean(target && !target.downed && isPlay(S) && !target.trackingImmune);
        if (canLand) {
          S.boss.markTags += 1;
          markTagged = true;
          if (S.boss.markTags >= MAX_MARK_TAGS) {
            S.boss.outcome = TRIBUTE_TAKEN_OUTCOME;
          }
        }
        const hit = damage(a.targetId, dmg, a.kind);
        if (hit && markTagged) {
          log('cerberus-mark-tagged', {
            id: a.id,
            targetId: a.targetId,
            damage: dmg,
            markTags: S.boss.markTags,
            maxMarkTags: MAX_MARK_TAGS,
          });
          checkLose();
        }
      } else {
        damage(a.targetId, dmg, a.kind);
      }
    } else if (timing === 'LAST_MOMENT') {
      outcome = 'stumble';
      if (enemy) enemy.stumbledUntil = Math.max(enemy.stumbledUntil || 0, S.vt + CFG.STUMBLE_MS);
      if (isCerberus) {
        const cState = S.cur.getCreatureState();
        if (cState !== 'Down' && cState !== 'Stopped' && !isSuppressed()) {
          S.cur.stun(CFG.STUMBLE_MS);
        }
        S.nextMarkDashAt = Math.max(S.nextMarkDashAt, S.vt + CFG.MARK_DASH_EVERY_MS);
      }
    }
    log('attack-resolved', {
      id: a.id,
      kind: a.kind,
      creatureId: a.creatureId || null,
      targetId: a.targetId,
      timing,
      outcome,
      markTagged,
      markTags: S.boss.markTags,
    });
    return true;
  }

  function attackLogic() {
    const ph = phase();
    for (const a of S.attacks.slice().sort((x, y) => x.hitAt - y.hitAt || (x.id < y.id ? -1 : 1))) {
      const p = player(a.targetId);
      const isCerberus = a.creatureId === 'cerberus';
      const e = a.creatureId && !isCerberus ? enemyById(a.creatureId) : null;
      if (a.gen !== S.stopGeneration) dropAttack(a, 'stop-generation');
      else if (!p || !p.connected || p.downed) dropAttack(a, 'target-down');
      else if (p.trackingImmune) dropAttack(a, 'target-tracking-immune');
      else if (isCerberus && (S.cur.getCreatureState() === 'Stunned' || S.cur.getCreatureState() === 'Stopped' || S.cur.getCreatureState() === 'Down' || isSuppressed() || isBossDone())) {
        dropAttack(a, 'cerberus-incapacitated');
      }
      else if (e && e.status !== 'ALIVE') dropAttack(a, 'enemy-dead');
      else if (S.vt >= a.hitAt) resolveAttack(a, 'TOO_LATE');
      if (!PLAY.includes(phase())) return;
    }

    if ((ph === 'R1' || ph === 'R2') && S.vt >= S.nextEnemyAttackAt) {
      const cadence = ph === 'R1' ? CFG.PUP_LUNGE_EVERY_MS : CFG.HOUND_LUNGE_EVERY_MS;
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
          kind: ph === 'R1' ? 'pup-lunge' : 'hound-lunge',
          creatureId: chosen.id,
          targetId: target.id,
          damage: chosen.damage,
          telegraphMs: CFG.LUNGE_TELEGRAPH_MS,
        });
      }
    }

    if ((ph === 'R2' || ph === 'R3') && S.vt >= S.nextMarkDashAt) {
      S.nextMarkDashAt = S.vt + CFG.MARK_DASH_EVERY_MS;
      const cState = S.cur.getCreatureState();
      const cerberusBusy = S.attacks.some((a) => a.creatureId === 'cerberus');
      if (!cerberusBusy && cState !== 'Stunned' && cState !== 'Down' && cState !== 'Stopped' && !isSuppressed() && !isBossDone()) {
        const cNode = S.cur.getNodeId();
        const targets = eligibleTargetPlayers().filter((p) => hops(p.nodeId, cNode) <= CFG.STRIKE_RANGE_HOPS);
        if (targets.length) {
          const target = targets[Math.floor(nextRand() * targets.length)];
          beginAttack({
            kind: 'cerberus-mark-dash',
            creatureId: 'cerberus',
            targetId: target.id,
            damage: CFG.MARK_DASH_DAMAGE,
            telegraphMs: CFG.MARK_DASH_TELEGRAPH_MS,
          });
        }
      }
    }
  }

  // ------------------------------------------------------------ phases / progression
  function reportClear(round) {
    S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep[`R${round}`], { complete: true }, S.real);
    S.breatherElapsed = 0;
    S.cerberusHitWindow = [];
    S.strikeAt = {};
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
      spawnR2HoundWaves();
    } else if (S.camp.phase === 'R3') {
      S.nextMarkDashAt = S.vt + CFG.MARK_DASH_EVERY_MS;
      log('cerberus-finale-ready', {
        tributeNode: TRIBUTE_NODE,
        gateNode: GATE_NODE,
        mirrorNode: MIRROR_NODE,
        tributeDurationMs: TRIBUTE_DURATION_MS,
        gateDurationMs: GATE_DURATION_MS,
        banishDurationMs: BANISH_DURATION_MS,
        tributesRequired: TRIBUTES_REQUIRED,
        maxMarkTags: MAX_MARK_TAGS,
        bossHp: S.boss.hp,
        bossMaxHp: S.boss.maxHp,
      });
    }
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
        log('wave-started', {
          waveId: nextWave.id,
          waveIndex: S.houndWaves.currentWaveIndex + 1,
          totalWaves: R2_WAVES,
          count: nextWave.enemies.length,
        });
      }
    }
  }

  function checkProgress() {
    const ph = phase();
    if (ph === 'R1') {
      if (S.pups.length > 0 && S.pups.every((e) => e.status === 'DEAD')) {
        reportClear(1);
      }
    } else if (ph === 'R2') {
      waveLogic();
      if (S.houndWaves && S.houndWaves.waves.every((w) => w.status === 'COMPLETED')) {
        reportClear(2);
      }
    } else if (ph === 'R3') {
      if (S.boss.gatePassed || S.boss.banished) {
        const outcome = S.boss.gatePassed ? GATE_PASSED_OUTCOME : BANISHED_OUTCOME;
        S.boss.outcome = outcome;
        if (S.boss.completedAt === null) S.boss.completedAt = S.vt;
        S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep.R3, { complete: true }, S.real);
        S.camp = CAMP.finishDebrief(S.camp, S.real);
        cancelChannels('complete');
        S.cur.stop();
        log('complete', {
          outcome,
          tributesDelivered: S.boss.tributesDelivered,
          tributesRequired: TRIBUTES_REQUIRED,
          trueNameSpoken: S.boss.trueNameSpoken,
          markTags: S.boss.markTags,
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
        damage(ev.targetId, ev.damage || CERBERUS_MELEE_DAMAGE, 'cerberus-melee');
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
    S.cerberusHitWindow = S.cerberusHitWindow.filter((h) => S.vt - h.at <= SUPPRESS_WINDOW_MS);
    validateChannels();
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
    if (S.stopped || S.hostPaused || !S.camp || S.players.size === 0 || totalDt === 0) return true;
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
      if (expiryBatch) expiryBatch.at = targetVt;
      let nextBoundary = targetVt;
      let wipeAt = S.vt;
      for (const p of S.players.values()) {
        if (!p.downed) {
          // Only the last absent survivor's grace deadline can cause a wipe. Avoid
          // introducing extra combat ticks while a living player is still connected.
          const grace = p.connected ? Infinity : DISCONNECT_GRACE_MS - (p.goneMs || 0);
          wipeAt = Math.max(wipeAt, S.vt + grace);
        }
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
      if (wipeAt > S.vt && wipeAt < nextBoundary) nextBoundary = wipeAt;
      if (S.boss.suppressedUntil !== null && S.boss.suppressedUntil > S.vt && S.boss.suppressedUntil < nextBoundary) {
        nextBoundary = S.boss.suppressedUntil;
      }
      for (const h of S.holds.values()) {
        if (h.leaseExpiresAt > S.vt && h.leaseExpiresAt < nextBoundary) {
          nextBoundary = h.leaseExpiresAt;
        }
      }
      for (const a of S.attacks) {
        if (a.hitAt > S.vt && a.hitAt < nextBoundary) {
          nextBoundary = a.hitAt;
        }
      }
      const curPh = phase();
      const cState = S.cur.getCreatureState();
      if ((curPh === 'R2' || curPh === 'R3') && !isSuppressed() && !isBossDone() &&
          cState !== 'Stunned' && cState !== 'Down' && cState !== 'Stopped' &&
          S.nextMarkDashAt > S.vt && S.nextMarkDashAt < nextBoundary) {
        nextBoundary = S.nextMarkDashAt;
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

  function runSidestep(pid) {
    const a = S.attacks.filter((x) => x.targetId === pid).sort((x, y) => x.hitAt - y.hitAt)[0];
    if (!a) return fail('NO_CHARGE', 'no telegraphed lunge or Mark Dash is aimed at you');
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
      dodgedMarkDash: a.kind === 'cerberus-mark-dash',
    });
  }

  function startTributeHold(pid, explicitItemId) {
    const p = player(pid);
    if (phase() !== 'R3') return fail('WRONG_PHASE', 'tributes are delivered in R3');
    if (isBossDone()) return fail('ALREADY_COMPLETED', 'Cerberus finale is already complete');
    if (S.boss.tributesDelivered >= TRIBUTES_REQUIRED) {
      return fail('TRIBUTES_COMPLETE', 'all 3 tributes are already delivered; gather at tribute-door for Gate Pass');
    }
    const conflict = checkChannelStart(pid); if (conflict) return conflict;
    for (const h of S.holds.values()) {
      if (h.kind === 'cerberus-tribute') return fail('TRIBUTE_IN_PROGRESS', 'another player is already delivering a tribute');
    }
    if (p.nodeId !== TRIBUTE_NODE) {
      return fail('WRONG_NODE', `move to ${TRIBUTE_NODE} to deliver an obol tribute`);
    }
    const obol = findCarriedItem(pid, 'OBOL_TRIBUTE', explicitItemId);
    if (!obol) return fail('ITEM_NOT_CARRIED', 'you must carry an obol tribute (obol-01..03)');
    if (obol.spent || obol.uses < 1) return fail('ITEM_SPENT', 'that obol has already been offered');

    const witness = getTributeWitness(pid);
    if (!witness.ok) {
      return fail('WITNESS_REQUIRED', `a distinct living connected witness must stand at ${TRIBUTE_NODE}`);
    }

    const channelId = `hold-${++S.holdN}`;
    const completeAt = S.vt + TRIBUTE_DURATION_MS;
    const ch = {
      id: channelId,
      kind: 'cerberus-tribute',
      playerId: pid,
      itemId: obol.id,
      typeId: obol.typeId,
      nodeId: TRIBUTE_NODE,
      witnessId: witness.witnessId,
      directorWitness: witness.directorWitness,
      startedAt: S.vt,
      completeAt,
      leaseExpiresAt: S.vt + HOLD_LEASE_MS,
      holdAcknowledgedAt: S.vt,
      stopGeneration: S.stopGeneration,
    };
    S.holds.set(pid, ch);
    noteNoise(TRIBUTE_NODE, { realOrFake: 'real', sourcePlayerId: pid });
    log('cerberus-tribute-hold-started', {
      channelId,
      playerId: pid,
      itemId: obol.id,
      nodeId: TRIBUTE_NODE,
      witnessId: witness.witnessId,
      directorWitness: witness.directorWitness,
      completeAt: ch.completeAt,
      leaseExpiresAt: ch.leaseExpiresAt,
      tributesDelivered: S.boss.tributesDelivered,
      tributesRequired: TRIBUTES_REQUIRED,
    });
    return ok({
      channelId,
      nodeId: TRIBUTE_NODE,
      itemId: obol.id,
      witnessId: witness.witnessId,
      directorWitness: witness.directorWitness,
      completeAt: ch.completeAt,
      leaseExpiresAt: ch.leaseExpiresAt,
      tributesDelivered: S.boss.tributesDelivered,
      tributesRequired: TRIBUTES_REQUIRED,
    });
  }

  function completeTributeHold(pid, ch, commandId) {
    const p = player(pid);
    const item = ch.itemId ? S.items.get(ch.itemId) : null;
    const itemOk = Boolean(item && item.typeId === 'OBOL_TRIBUTE' && item.state === 'CARRIED' && item.carriedBy === pid && !item.spent && item.uses > 0);
    if (!p || p.nodeId !== TRIBUTE_NODE || !itemOk) {
      cancelHold(pid, 'interrupted');
      return fail('HOLD_INTERRUPTED', 'tribute hold was interrupted');
    }
    const witness = getTributeWitness(pid);
    if (!witness.ok) {
      cancelHold(pid, 'witness-lost');
      return fail('WITNESS_REQUIRED', `a distinct living connected witness must remain at ${TRIBUTE_NODE}`);
    }

    S.holds.delete(pid);
    item.state = 'CONSUMED';
    item.carriedBy = null;
    item.nodeId = null;
    item.uses = 0;
    item.spent = true;

    S.boss.tributesDelivered += 1;
    S.boss.tributeHistory.push({
      tributeNumber: S.boss.tributesDelivered,
      by: pid,
      witnessId: witness.witnessId,
      directorWitness: witness.directorWitness,
      itemId: item.id,
      at: S.vt,
      channelId: ch.id,
      commandId,
    });
    noteNoise(TRIBUTE_NODE, { realOrFake: 'real', loud: true, radius: null, sourcePlayerId: pid });
    log('cerberus-tribute-delivered', {
      channelId: ch.id,
      playerId: pid,
      itemId: item.id,
      nodeId: TRIBUTE_NODE,
      witnessId: witness.witnessId,
      directorWitness: witness.directorWitness,
      tributesDelivered: S.boss.tributesDelivered,
      tributesRequired: TRIBUTES_REQUIRED,
      gateReady: isGateReady(),
    });
    return ok({
      completed: true,
      itemId: item.id,
      nodeId: TRIBUTE_NODE,
      witnessId: witness.witnessId,
      directorWitness: witness.directorWitness,
      tributesDelivered: S.boss.tributesDelivered,
      tributesRequired: TRIBUTES_REQUIRED,
      gateReady: isGateReady(),
      allLivingAtGate: isAllLivingAtGate(),
    });
  }

  function startGatePassHold(pid) {
    const p = player(pid);
    if (phase() !== 'R3') return fail('WRONG_PHASE', 'Gate Pass is performed in R3');
    if (isBossDone()) return fail('ALREADY_COMPLETED', 'Cerberus finale is already complete');
    if (S.boss.tributesDelivered < TRIBUTES_REQUIRED) {
      return fail('TRIBUTES_INCOMPLETE', `deliver ${TRIBUTES_REQUIRED} witnessed tributes at ${TRIBUTE_NODE} first`);
    }
    const conflict = checkChannelStart(pid); if (conflict) return conflict;
    for (const h of S.holds.values()) {
      if (h.kind === 'cerberus-gate') return fail('GATE_PASS_IN_PROGRESS', 'another player is already opening the gate');
    }
    if (p.nodeId !== GATE_NODE) {
      return fail('WRONG_NODE', `move to ${GATE_NODE} to pass the Three-Headed Gate`);
    }
    if (!isAllLivingAtGate()) {
      return fail('ALL_PLAYERS_AT_GATE_REQUIRED', `all living connected players must gather at ${GATE_NODE}`);
    }

    const channelId = `hold-${++S.holdN}`;
    const completeAt = S.vt + GATE_DURATION_MS;
    const ch = {
      id: channelId,
      kind: 'cerberus-gate',
      playerId: pid,
      itemId: null,
      typeId: null,
      nodeId: GATE_NODE,
      startedAt: S.vt,
      completeAt,
      leaseExpiresAt: S.vt + HOLD_LEASE_MS,
      holdAcknowledgedAt: S.vt,
      stopGeneration: S.stopGeneration,
    };
    S.holds.set(pid, ch);
    noteNoise(GATE_NODE, { realOrFake: 'real', sourcePlayerId: pid });
    log('cerberus-gate-hold-started', {
      channelId,
      playerId: pid,
      nodeId: GATE_NODE,
      completeAt: ch.completeAt,
      leaseExpiresAt: ch.leaseExpiresAt,
      playersAtGate: upPlayers().map((x) => x.id),
    });
    return ok({
      channelId,
      nodeId: GATE_NODE,
      completeAt: ch.completeAt,
      leaseExpiresAt: ch.leaseExpiresAt,
      playersAtGate: upPlayers().map((x) => x.id),
    });
  }

  function completeGatePassHold(pid, ch, commandId) {
    const p = player(pid);
    if (!p || p.nodeId !== GATE_NODE || !isGateReady()) {
      cancelHold(pid, 'interrupted');
      return fail('HOLD_INTERRUPTED', 'gate pass hold was interrupted');
    }
    if (!isAllLivingAtGate()) {
      cancelHold(pid, 'player-left-gate');
      return fail('ALL_PLAYERS_AT_GATE_REQUIRED', `all living connected players must remain at ${GATE_NODE}`);
    }

    S.holds.delete(pid);
    S.boss.gatePassed = true;
    S.boss.gatePassedBy = pid;
    S.boss.gatePassedAt = S.vt;
    S.boss.outcome = GATE_PASSED_OUTCOME;
    S.boss.completedAt = S.vt;
    const playersAtGate = upPlayers().map((x) => x.id);
    noteNoise(GATE_NODE, { realOrFake: 'real', loud: true, radius: null, sourcePlayerId: pid });
    log('cerberus-gate-passed', {
      channelId: ch.id,
      playerId: pid,
      commandId,
      nodeId: GATE_NODE,
      tributesDelivered: S.boss.tributesDelivered,
      playersAtGate,
      outcome: GATE_PASSED_OUTCOME,
    });
    return ok({
      completed: true,
      outcome: GATE_PASSED_OUTCOME,
      nodeId: GATE_NODE,
      tributesDelivered: S.boss.tributesDelivered,
      playersAtGate,
    });
  }

  function startMirrorBanishHold(pid, explicitItemId) {
    const p = player(pid);
    if (phase() !== 'R3') return fail('WRONG_PHASE', 'Mirror Banish is performed in R3');
    if (isBossDone()) return fail('ALREADY_COMPLETED', 'Cerberus finale is already complete');
    const conflict = checkChannelStart(pid); if (conflict) return conflict;
    for (const h of S.holds.values()) {
      if (h.kind === 'cerberus-mirror') return fail('BANISH_IN_PROGRESS', 'another player is already banishing Cerberus');
    }
    if (p.nodeId !== MIRROR_NODE) {
      return fail('WRONG_NODE', `move to ${MIRROR_NODE} to banish Cerberus with the Obsidian Mirror`);
    }
    if (!S.boss.trueNameSpoken) {
      return fail('TRUE_NAME_REQUIRED', `speak Cerberus's true name at ${MIRROR_NODE} first`);
    }
    if (!isSuppressed()) {
      return fail('CERBERUS_NOT_SUPPRESSED', 'suppress Cerberus with 50 damage in 5s before mirror banish');
    }
    const mirror = findCarriedItem(pid, 'OBSIDIAN_MIRROR', explicitItemId);
    if (!mirror) return fail('ITEM_NOT_CARRIED', 'you must carry the Obsidian Mirror (obsidian-mirror)');
    if (mirror.spent || mirror.uses < 1) return fail('ITEM_SPENT', 'Obsidian Mirror is unavailable');

    const channelId = `hold-${++S.holdN}`;
    const completeAt = S.vt + BANISH_DURATION_MS;
    const ch = {
      id: channelId,
      kind: 'cerberus-mirror',
      playerId: pid,
      itemId: mirror.id,
      typeId: mirror.typeId,
      nodeId: MIRROR_NODE,
      startedAt: S.vt,
      completeAt,
      leaseExpiresAt: S.vt + HOLD_LEASE_MS,
      holdAcknowledgedAt: S.vt,
      stopGeneration: S.stopGeneration,
    };
    S.holds.set(pid, ch);
    noteNoise(MIRROR_NODE, { realOrFake: 'real', sourcePlayerId: pid });
    log('cerberus-mirror-hold-started', {
      channelId,
      playerId: pid,
      itemId: mirror.id,
      nodeId: MIRROR_NODE,
      completeAt: ch.completeAt,
      leaseExpiresAt: ch.leaseExpiresAt,
    });
    return ok({
      channelId,
      nodeId: MIRROR_NODE,
      itemId: mirror.id,
      completeAt: ch.completeAt,
      leaseExpiresAt: ch.leaseExpiresAt,
    });
  }

  function completeMirrorBanishHold(pid, ch, commandId) {
    const p = player(pid);
    if (!S.boss.trueNameSpoken) {
      cancelHold(pid, 'true-name-missing');
      return fail('TRUE_NAME_REQUIRED', `speak Cerberus's true name at ${MIRROR_NODE} first`);
    }
    if (!isSuppressed()) {
      cancelHold(pid, 'window-expired');
      return fail('CERBERUS_NOT_SUPPRESSED', 'Cerberus suppression window expired');
    }
    const item = ch.itemId ? S.items.get(ch.itemId) : null;
    const itemOk = Boolean(item && item.typeId === 'OBSIDIAN_MIRROR' && item.state === 'CARRIED' && item.carriedBy === pid);
    if (!p || p.nodeId !== MIRROR_NODE || !itemOk) {
      cancelHold(pid, 'interrupted');
      return fail('HOLD_INTERRUPTED', 'mirror banish hold was interrupted');
    }

    S.holds.delete(pid);
    S.boss.banished = true;
    S.boss.banishedBy = pid;
    S.boss.banishedAt = S.vt;
    S.boss.suppressedUntil = null;
    S.boss.outcome = BANISHED_OUTCOME;
    S.boss.completedAt = S.vt;

    noteNoise(MIRROR_NODE, { realOrFake: 'real', loud: true, radius: null, sourcePlayerId: pid });
    log('cerberus-banished', {
      channelId: ch.id,
      playerId: pid,
      commandId,
      itemId: item.id,
      nodeId: MIRROR_NODE,
      outcome: BANISHED_OUTCOME,
    });
    return ok({
      completed: true,
      banished: true,
      outcome: BANISHED_OUTCOME,
      nodeId: MIRROR_NODE,
      itemId: item.id,
    });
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
        checkLose();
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
          runId: `cerberus-${S.opts.roomId}-${S.opts.seed}`,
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
        spawnR1Pups();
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
      case 'speakTrueName': {
        const d = needUp(); if (d) return d;
        if (ph !== 'R3') return fail('WRONG_PHASE', 'Cerberus\'s true name can only be spoken in R3');
        if (isBossDone()) return fail('ALREADY_COMPLETED', 'Cerberus finale is already complete');
        if (p.nodeId !== MIRROR_NODE) {
          return fail('WRONG_NODE', `move to ${MIRROR_NODE} to speak Cerberus's true name`);
        }
        if (S.boss.trueNameSpoken) {
          return ok({
            trueNameSpoken: true,
            alreadySpoken: true,
            nodeId: MIRROR_NODE,
            suppressed: isSuppressed(),
            mirrorAvailable: isMirrorAvailable(),
          });
        }
        S.boss.trueNameSpoken = true;
        S.boss.trueNameSpokenBy = pid;
        S.boss.trueNameSpokenAt = S.vt;
        noteNoise(MIRROR_NODE, { realOrFake: 'real', loud: true, radius: null, sourcePlayerId: pid });
        log('cerberus-true-name-spoken', { playerId: pid, nodeId: MIRROR_NODE });
        return ok({
          trueNameSpoken: true,
          alreadySpoken: false,
          nodeId: MIRROR_NODE,
          suppressed: isSuppressed(),
          mirrorAvailable: isMirrorAvailable(),
        });
      }
      case 'beginCerberusTribute': {
        const d = needUp(); if (d) return d;
        return startTributeHold(pid, cmd.itemId);
      }
      case 'finishCerberusTribute': {
        const d = needUp(); if (d) return d;
        if (ph !== 'R3') return fail('WRONG_PHASE', 'tributes are delivered in R3');
        const ch = S.holds.get(pid);
        if (!ch || ch.kind !== 'cerberus-tribute') return fail('NO_ACTIVE_HOLD', 'no active tribute hold');
        const invalid = checkChannel(pid, ch, cmd); if (invalid) return invalid;
        if (S.vt < ch.completeAt) return fail('HOLD_TOO_SHORT', '2 seconds of continuous tribute hold required');
        return completeTributeHold(pid, ch, cmd.commandId);
      }
      case 'beginGatePass': {
        const d = needUp(); if (d) return d;
        return startGatePassHold(pid);
      }
      case 'finishGatePass': {
        const d = needUp(); if (d) return d;
        if (ph !== 'R3') return fail('WRONG_PHASE', 'Gate Pass is performed in R3');
        const ch = S.holds.get(pid);
        if (!ch || ch.kind !== 'cerberus-gate') return fail('NO_ACTIVE_HOLD', 'no active gate pass hold');
        const invalid = checkChannel(pid, ch, cmd); if (invalid) return invalid;
        if (S.vt < ch.completeAt) return fail('HOLD_TOO_SHORT', '2 seconds of continuous gate pass hold required');
        return completeGatePassHold(pid, ch, cmd.commandId);
      }
      case 'beginMirrorBanish': {
        const d = needUp(); if (d) return d;
        return startMirrorBanishHold(pid, cmd.itemId);
      }
      case 'finishMirrorBanish': {
        const d = needUp(); if (d) return d;
        if (ph !== 'R3') return fail('WRONG_PHASE', 'Mirror Banish is performed in R3');
        const ch = S.holds.get(pid);
        if (!ch || ch.kind !== 'cerberus-mirror') return fail('NO_ACTIVE_HOLD', 'no active mirror banish hold');
        const invalid = checkChannel(pid, ch, cmd); if (invalid) return invalid;
        if (S.vt < ch.completeAt) return fail('HOLD_TOO_SHORT', '2 seconds of continuous mirror banish hold required');
        return completeMirrorBanishHold(pid, ch, cmd.commandId);
      }
      case 'holdAck': {
        const d = needUp(); if (d) return d;
        const ch = S.holds.get(pid);
        const invalid = checkChannel(pid, ch, cmd); if (invalid) return invalid;
        ch.holdAcknowledgedAt = S.vt;
        ch.leaseExpiresAt = S.vt + HOLD_LEASE_MS;
        (ch.renewals ||= []).push([cmd.commandId, ch.leaseExpiresAt]);
        return ok({ acked: true, channelId: ch.id, kind: ch.kind, leaseExpiresAt: ch.leaseExpiresAt });
      }
      case 'cancel': {
        const ch = S.holds.get(pid);
        if (!ch) return ok({ cancelled: false, alreadyStopped: S.stopped });
        if (cmd.channelId !== undefined && cmd.channelId !== ch.id) {
          return fail('STALE_CHANNEL', 'cancel belongs to another hold');
        }
        cancelHold(pid, 'cancel');
        return ok({ cancelled: true, channelId: ch.id, kind: ch.kind });
      }
      case 'sidestep': {
        const d = needUp(); if (d) return d;
        return runSidestep(pid);
      }
      case 'strike': {
        const d = needUp(); if (d) return d;
        if (typeof cmd.targetId !== 'string' || !cmd.targetId.trim()) return fail('INVALID_COMMAND', 'targetId required');
        const tid = cmd.targetId.trim();
        const mirror = findCarriedItem(pid, 'OBSIDIAN_MIRROR');
        const mirrorBonus = mirror && !mirror.spent && mirror.uses > 0 ? OBSIDIAN_MIRROR_BONUS : 0;
        const dmg = force(S, CFG.STRIKE_DAMAGE) + mirrorBonus;

        if (tid === 'cerberus') {
          if (ph !== 'R2' && ph !== 'R3') return fail('WRONG_PHASE', 'Cerberus can only be struck in R2/R3');
          if (hops(p.nodeId, S.cur.getNodeId()) > CFG.STRIKE_RANGE_HOPS) return fail('OUT_OF_RANGE', 'too far from Cerberus');
          if (S.vt - (S.strikeAt[pid] === undefined ? -Infinity : S.strikeAt[pid]) < CFG.STRIKE_COOLDOWN_MS) {
            return fail('COOLDOWN', 'strike is cooling down');
          }
          S.strikeAt[pid] = S.vt;
          const { damageDealt, stunned, suppressedNow } = applyCerberusDamage(pid, dmg, 'strike-cerberus');
          log('cerberus-struck', {
            playerId: pid,
            targetId: 'cerberus',
            damage: dmg,
            mirrorBonus,
            damageDealt,
            hp: S.boss.hp,
            maxHp: S.boss.maxHp,
            stunned,
            suppressed: isSuppressed(),
            suppressedNow,
          });
          return ok({
            targetId: 'cerberus',
            damage: dmg,
            mirrorBonus,
            damageDealt,
            hp: S.boss.hp,
            maxHp: S.boss.maxHp,
            stunned,
            suppressed: isSuppressed(),
            suppressedNow,
            mirrorAvailable: isMirrorAvailable(),
            suppressionWindowDamage: currentSuppressionDamage(),
            cerberusState: S.cur.getCreatureState(),
          });
        }

        if (ph !== 'R1' && ph !== 'R2') return fail('WRONG_PHASE', 'no Cerberus pups or gate hounds to strike right now');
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
          mirrorBonus,
          remainingHealth: target.health,
          dead: target.status === 'DEAD',
        });
        if (target.status === 'DEAD') {
          for (const a of S.attacks.filter((x) => x.creatureId === target.id)) dropAttack(a, 'enemy-dead');
        }
        return ok({
          targetId: target.id,
          damage: dmg,
          mirrorBonus,
          remainingHealth: target.health,
          dead: target.status === 'DEAD',
        });
      }
      case 'hitCerberus': {
        const d = needUp(); if (d) return d;
        const amount = cmd.amount === undefined ? CFG.STRIKE_DAMAGE : cmd.amount;
        if (!Number.isInteger(amount) || amount < 1 || amount > 200) {
          return fail('INVALID_COMMAND', 'amount 1..200 required');
        }
        if (ph !== 'R2' && ph !== 'R3') return fail('WRONG_PHASE', 'Cerberus can only be struck in R2/R3');
        if (hops(p.nodeId, S.cur.getNodeId()) > HIT_RANGE_HOPS) return fail('OUT_OF_RANGE', 'too far from Cerberus');

        const { damageDealt, stunned, suppressedNow } = applyCerberusDamage(pid, amount, 'hit-cerberus');
        log('cerberus-hit', {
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
          mirrorAvailable: isMirrorAvailable(),
          suppressionWindowDamage: currentSuppressionDamage(),
          cerberusState: S.cur.getCreatureState(),
        });
      }
      case 'revive': {
        const d = needUp(); if (d) return d;
        const target = player(cmd.targetId);
        if (!PLAY.includes(ph)) return fail('WRONG_PHASE', 'no revives outside a round');
        if (!target || !target.downed) return fail('NOT_DOWNED', 'target is not down');
        if (p.nodeId !== target.nodeId) return fail('WRONG_NODE', 'reach the downed player first');
        const conflict = checkChannelStart(pid); if (conflict) return conflict;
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
    const cached = S.seen.get(key);
    if (cmd.type === 'holdAck') {
      const ch = S.holds.get(pid);
      const renewal = ch?.renewals?.find(([id]) => id === cmd.commandId);
      // A retransmission must neither renew the lease nor report an expired heartbeat as live.
      if (renewal || cached) {
        const invalid = checkChannel(pid, ch, cmd);
        if (invalid) return invalid;
      }
      if (renewal) {
        return ok({ acked: true, channelId: ch.id, kind: ch.kind, leaseExpiresAt: renewal[1], replayed: true });
      }
    }
    if (cached) return Object.assign({}, clone(cached), { replayed: true });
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
        validateChannels();
        checkLose();
      }
    } else {
      if (pid === S.host && S.pauseOnHostDisconnect && S.camp && !TERMINAL.includes(S.camp.phase) && !S.stopped && !S.hostPaused) {
        S.hostPaused = true;
        // Host-drop pause freezes play clock, suppression timers, hold leases, and breathers
        // until the host reconnects.
        log('host-paused', { playerId: pid });
      } else {
        cancelPlayerChannels(pid, 'disconnected');
        if (!S.hostPaused) validateChannels();
      }
    }
    syncBrainPlayers();
    log(p.connected ? 'reconnected' : 'disconnected', { playerId: pid });
    return ok({ playerId: pid, connected: p.connected });
  }

  function expireSeat(pid, real) {
    return expireSeats([pid], real);
  }

  // The LAN host owns reconnect deadlines. Settle all due reservations at one instant,
  // with one promotion and one validation of the retained party's ritual roles.
  function expireSeats(ids, real) {
    const due = new Set(Array.isArray(ids) ? ids : []);
    const expired = new Set(playersSorted().filter((p) => !p.connected && due.has(p.id)).map((p) => p.id));
    if (Number.isFinite(real)) {
      if (expired.size) expiryBatch = { at: null };
      try { advanceTo(real); } finally { expiryBatch = null; }
    }
    if (!expired.size) return { ok: false, expired: false };

    // Return each unspent item to its bearer's last node while all seats still exist.
    for (const item of S.items.values()) {
      if (item.state === 'CARRIED' && expired.has(item.carriedBy)) {
        item.nodeId = player(item.carriedBy).nodeId;
        item.state = 'STAGED';
        item.carriedBy = null;
      }
    }
    for (const pid of expired) {
      cancelHold(pid, 'seat-expired');
      delete S.strikeAt[pid];
      S.players.delete(pid);
    }
    S.revives = S.revives.filter((r) => {
      if (!expired.has(r.reviverId) && !expired.has(r.targetId)) return true;
      log('revive-cancelled', { reviverId: r.reviverId, targetId: r.targetId, reason: 'seat-expired' });
      return false;
    });
    for (const a of S.attacks.slice()) {
      if (expired.has(a.targetId)) dropAttack(a, 'seat-expired');
    }
    syncBrainPlayers();

    const remaining = playersSorted();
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
    if (S.hostPaused) {
      // Do not cancel a frozen tribute on a temporary lack of witnesses. Rebind on thaw.
      for (const ch of S.holds.values()) {
        if (ch.kind === 'cerberus-tribute' && expired.has(ch.witnessId)) ch.witnessId = null;
      }
    } else {
      validateChannels();
      checkLose();
    }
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
    const cerberus = {
      species: 'cerberus',
      nodeId: bState.nodeId,
      state: bState.state,
      frozen: S.stopped || S.hostPaused || !isPlay(S) || suppressed,
      lastKnown: bState.lastKnown ? { nodeId: bState.lastKnown.nodeId, realOrFake: bState.lastKnown.realOrFake } : null,
    };

    const cerberusStatus = {
      hp: S.boss.hp,
      maxHp: S.boss.maxHp,
      suppressed,
      suppressedRemainingMs: suppressed ? Math.max(0, S.boss.suppressedUntil - S.vt) : 0,
      suppressionWindowDamage: currentSuppressionDamage(),
      suppressionThreshold: SUPPRESS_DAMAGE,
      tributesDelivered: S.boss.tributesDelivered,
      tributesRequired: TRIBUTES_REQUIRED,
      markTags: S.boss.markTags,
      maxMarkTags: MAX_MARK_TAGS,
      trueNameSpoken: S.boss.trueNameSpoken,
      gateReady: isGateReady(),
      allLivingAtGate: isAllLivingAtGate(),
      mirrorAvailable: isMirrorAvailable(),
      tributeNodeId: TRIBUTE_NODE,
      mirrorNodeId: MIRROR_NODE,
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
        strikeTargets.push('cerberus');
      }
    }

    return {
      type: 'snapshot',
      scenarioId: SCENARIO_ID,
      at: S.vt,
      stopGeneration: S.stopGeneration,
      round: {
        id: 'CERBERUS',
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
      cerberus,
      creature: clone(cerberus),
      haunt: {
        scenarioId: SCENARIO_ID,
        phase: ph,
        host: S.host,
        hostPaused: S.hostPaused,
        pauseReason: S.hostPaused ? 'host-disconnected' : null,
        prep: { found: S.found.length, need: PREP_FOUND_MIN, foundIds: S.found.slice() },
        cerberus: cerberusStatus,
        boss: clone(cerberusStatus),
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
  function reconcileRestoredChannels() {
    // Older builds appended revives in start order without enforcing one action
    // per owner. Preserve the first live claim, preferring a leased ritual on ties.
    const reviving = new Set();
    S.revives = S.revives.filter(({ reviverId, targetId, startedAt }) => {
      const hold = S.holds.get(reviverId);
      if (hold && !checkLease(reviverId, hold) && startedAt < hold.startedAt) {
        cancelHold(reviverId, 'channel-conflict');
      }
      if (S.holds.has(reviverId) || reviving.has(reviverId)) {
        log('revive-cancelled', { reviverId, targetId, reason: 'channel-conflict' });
        return false;
      }
      reviving.add(reviverId);
      return true;
    });
  }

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
      pups: S.pups,
      houndWaves: S.houndWaves,
      boss: S.boss,
      holds: Array.from(S.holds.values()),
      holdN: S.holdN,
      revives: S.revives,
      breatherElapsed: S.breatherElapsed,
      cerberusHitWindow: S.cerberusHitWindow,
      attacks: S.attacks,
      atkN: S.atkN,
      nextEnemyAttackAt: S.nextEnemyAttackAt,
      nextMarkDashAt: S.nextMarkDashAt,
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
    S.pups = c.pups || [];
    S.houndWaves = c.houndWaves || null;
    S.boss = Object.assign({
      hp: BOSS_HP_PARTY,
      maxHp: BOSS_HP_PARTY,
      suppressedUntil: null,
      recoveries: 0,
      tributesDelivered: 0,
      tributeHistory: [],
      markTags: 0,
      trueNameSpoken: false,
      trueNameSpokenBy: null,
      trueNameSpokenAt: null,
      gatePassed: false,
      gatePassedBy: null,
      gatePassedAt: null,
      banished: false,
      banishedBy: null,
      banishedAt: null,
      outcome: null,
      completedAt: null,
    }, c.boss || {});
    S.holds = new Map((c.holds || []).map((h) => [h.playerId, h]));
    // Older checkpoints granted time through completeAt + 1500 even with no
    // heartbeat. Keep any earlier deadline and cap it at the last actual pulse.
    for (const ch of S.holds.values()) {
      const ack = ch.holdAcknowledgedAt;
      ch.leaseExpiresAt = Number.isFinite(ack) && ack >= ch.startedAt && ack <= S.vt && Number.isFinite(ch.leaseExpiresAt)
        ? Math.min(ch.leaseExpiresAt, ack + HOLD_LEASE_MS) : S.vt;
    }
    S.holdN = c.holdN || 0;
    S.revives = c.revives || [];
    S.breatherElapsed = c.breatherElapsed || 0;
    S.cerberusHitWindow = c.cerberusHitWindow || [];
    S.attacks = c.attacks || [];
    S.atkN = c.atkN || 0;
    S.nextEnemyAttackAt = c.nextEnemyAttackAt || 0;
    S.nextMarkDashAt = c.nextMarkDashAt || 0;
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
    for (const ch of S.holds.values()) {
      // Recover the accepted renewals still available in older checkpoints.
      if (ch.renewals) continue;
      const prefix = `${ch.playerId}:`;
      ch.renewals = [];
      for (const [key, result] of S.seen) {
        if (key.startsWith(prefix) && result.acked === true && result.channelId === ch.id) {
          ch.renewals.push([key.slice(prefix.length), result.leaseExpiresAt]);
        }
      }
      if (!ch.renewals.length) delete ch.renewals;
    }
    S.log = c.log || [];
    S.savedBrain = c.savedBrain || null;
    S.cur = brainLib.restoreBrain(c.brain, { graph: S.graph, positions: S.positions });
    reconcileRestoredChannels();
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
  createCerberusHaunt,
  createHaunt: createCerberusHaunt,
  SCENARIO_ID,
  DEFINITION_ID,
  TRIBUTE_NODE,
  GATE_NODE,
  MIRROR_NODE,
  TRIBUTE_DURATION_MS,
  GATE_DURATION_MS,
  BANISH_DURATION_MS,
  TRIBUTES_REQUIRED,
  MAX_MARK_TAGS,
  BOSS_HP_PARTY,
  BOSS_HP_SOLO,
  SUPPRESS_DAMAGE,
  SUPPRESS_WINDOW_MS,
  SUPPRESSED_DURATION_MS,
  RECOVERY_HP_RATIO,
  R2_STUN_MS,
  OBSIDIAN_MIRROR_BONUS,
  MARK_DASH_DAMAGE,
  CERBERUS_MELEE_DAMAGE,
  GATE_PASSED_OUTCOME,
  BANISHED_OUTCOME,
  TRIBUTE_TAKEN_OUTCOME,
  HOLD_LEASE_MS,
  PREP_FOUND_MIN,
  BREATHER_MS,
  R1_PUP_COUNT,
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
  BREATHER_FULL_HEAL,
  ITEMS,
  ATTACK_CONFIG,
  HAUNT_FINALES_WAVE2,
};
