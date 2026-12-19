'use strict';

/*
 * Dracula full-haunt authoritative loop director (H6-01.dracula).
 *
 * Pure, clock-injected (`advanceTo(realMs)`), seeded deterministic RNG (no
 * Date.now, no Math.random). Reuses brain.js (Dracula movement/patrol/chase/
 * stun/attack), campaign-lifecycle.cjs (multi-round phases), fixture.js (graph),
 * contract.cjs (metric room layouts), and dracula-mirror-ritual.json (H6-01
 * Mirror Banish item/ritual parameters).
 *
 * Flow:
 *   LOBBY -> begin -> PREP -> start -> R1 (Garlic Wards + Thralls)
 *   -> BREATHER_1 -> R2 (2 Bat Swarm Waves + Dracula Prowl)
 *   -> BREATHER_2 -> R3 (Mirror Banish at spine: Holy Water D02 + 2s Crucifix D01)
 *   -> COMPLETE | FAILED | STOPPED.
 */

const { buildGraph, MAX_SEEN } = require('./engine.js');
const brainLib = require('./brain.js');
const fixture = require('./fixture.js');
const contract = require('../minotaur-scene/sandbox/contract.cjs');
const CAMP = require('../minotaur-scene/sandbox/content/campaign-lifecycle.cjs');
const RITUAL_CONFIG = require('../minotaur-scene/sandbox/content/dracula-mirror-ritual.json');

const SCENARIO_ID = RITUAL_CONFIG.scenarioId;           // 'H6-01.dracula'
const DEFINITION_ID = 'campaign.tribute-is-due.draft';  // campaign-lifecycle.cjs infrastructure definition
const MIRROR_OUTCOME = RITUAL_CONFIG.outcome;           // 'DRACULA_MIRROR_BANISHED'

const WARD_NODES = ['tribute-door', 'hall-fork'];
const MIRROR_NODE = 'spine';

const PREP_FOUND_MIN = 2;
const GARLIC_HOLD_MS = 2000;
const CRUCIFIX_HOLD_MS = RITUAL_CONFIG.D01.verticalHoldMs; // 2000
const HOLD_LEASE_MS = 1000;
const BREATHER_MS = 45000;
const R1_THRALL_COUNT = 3;
const R2_WAVES = 2;
const BAT_SWARMS_PER_WAVE = 3;

const DRACULA_STUN_DAMAGE = 50;
const DRACULA_STUN_WINDOW_MS = 5000;
const DRACULA_STUN_MS = 2000;
const DRACULA_MELEE_DAMAGE = 20;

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
  THRALL_HEALTH: 40,
  THRALL_DAMAGE: 15,
  BAT_SWARM_HEALTH: 20,
  BAT_SWARM_DAMAGE: 10,
  CHARGE_TELEGRAPH_MS: 1500,
  SIDESTEP_EARLY_MS: 500,
  STUMBLE_MS: 2000,
  THRALL_CHARGE_EVERY_MS: 6000,
  SWARM_SWOOP_EVERY_MS: 5000,
  STRIKE_COOLDOWN_MS: 1000,
  STRIKE_RANGE_HOPS: 1,
};
const CFG = ATTACK_CONFIG;

const ITEMS = [
  {
    id: 'garlic-1',
    typeId: 'GARLIC',
    label: 'Garlic Braid 1',
    nodeId: 'hall',
    uses: 1,
    sanityCost: 0,
    cooldownMs: 0,
  },
  {
    id: 'garlic-2',
    typeId: 'GARLIC',
    label: 'Garlic Braid 2',
    nodeId: 'corner-a',
    uses: 1,
    sanityCost: 0,
    cooldownMs: 0,
  },
  {
    id: 'holy-water',
    typeId: 'D02',
    label: 'Holy Water',
    nodeId: 'corner-b',
    uses: RITUAL_CONFIG.D02.uses,
    sanityCost: RITUAL_CONFIG.D02.sanityCost,
    cooldownMs: RITUAL_CONFIG.D02.cooldownMs,
  },
  {
    id: 'crucifix',
    typeId: 'D01',
    label: 'Crucifix',
    nodeId: 'hall-fork',
    uses: RITUAL_CONFIG.D01.uses,
    sanityCost: RITUAL_CONFIG.D01.sanityCost,
    cooldownMs: RITUAL_CONFIG.D01.cooldownMs,
    verticalHoldMs: RITUAL_CONFIG.D01.verticalHoldMs,
  },
];

const clone = (x) => JSON.parse(JSON.stringify(x));
const fail = (code, message) => ({ ok: false, error: { code, message } });
const ok = (extra) => Object.assign({ ok: true }, extra || {});

function createDraculaHaunt(options = {}) {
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
        spent: false,
        readyAt: 0,
        sanityCost: raw.sanityCost || 0,
        cooldownMs: raw.cooldownMs || 0,
        verticalHoldMs: raw.verticalHoldMs || 0,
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
      wardsPlaced: [],
      camp: null,
      preStopCamp: null,
      thralls: [],
      swarms: null, // { currentWaveIndex, waves: [{ id, status, enemies: [...] }] }
      mirror: {
        holyWaterApplied: false,
        holyWaterReceipt: null,
        crucifixConfirmed: false,
        crucifixReceipt: null,
        outcome: null,
        banishedAt: null,
      },
      holds: new Map(), // playerId -> hold
      holdN: 0,
      revives: [],
      breatherElapsed: 0,
      draculaHitWindow: [],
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
    const down = (e) => e.allDowned === true;
    st.rep = {
      PREP: CAMP.createPhaseReporter(D, 'PREP', (e) => e.ready === true),
      R1: CAMP.createPhaseReporter(D, 'R1', done),
      R2: CAMP.createPhaseReporter(D, 'R2', done),
      R3: CAMP.createPhaseReporter(D, 'R3', done),
      fail: {
        R1: CAMP.createPhaseReporter(D, 'R1', down),
        R2: CAMP.createPhaseReporter(D, 'R2', down),
        R3: CAMP.createPhaseReporter(D, 'R3', down),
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

  // ------------------------------------------------------------ enemies (R1 Thralls / R2 Bat Swarms)
  function spawnR1Thralls() {
    const pad = (v, w) => String(v).padStart(w, '0');
    const nodes = allowedNodeIds().filter((id) => id !== 'hall');
    S.thralls = [];
    for (let i = 0; i < R1_THRALL_COUNT; i += 1) {
      const id = `thrall-${pad(i + 1, 2)}`;
      const nodeId = nodes[Math.floor(nextRand() * nodes.length)];
      S.thralls.push({
        id,
        kind: 'thrall',
        nodeId,
        health: CFG.THRALL_HEALTH,
        damage: CFG.THRALL_DAMAGE,
        status: 'ALIVE',
        stumbledUntil: 0,
      });
    }
    S.nextEnemyAttackAt = S.vt + CFG.THRALL_CHARGE_EVERY_MS;
    log('thralls-spawned', { count: S.thralls.length, thralls: S.thralls.map((t) => ({ id: t.id, nodeId: t.nodeId })) });
  }

  function spawnR2Swarms() {
    const pad = (v, w) => String(v).padStart(w, '0');
    const nodes = allowedNodeIds();
    const waves = [];
    for (let w = 0; w < R2_WAVES; w += 1) {
      const enemies = [];
      for (let i = 0; i < BAT_SWARMS_PER_WAVE; i += 1) {
        const id = `r2-w${w + 1}-bat-${pad(i + 1, 2)}`;
        const nodeId = nodes[Math.floor(nextRand() * nodes.length)];
        enemies.push({
          id,
          kind: 'bat-swarm',
          nodeId,
          health: CFG.BAT_SWARM_HEALTH,
          damage: CFG.BAT_SWARM_DAMAGE,
          status: 'ALIVE',
          stumbledUntil: 0,
        });
      }
      waves.push({
        id: `wave-${w + 1}`,
        status: w === 0 ? 'ACTIVE' : 'PENDING',
        enemies,
      });
    }
    S.swarms = { currentWaveIndex: 0, waves };
    S.nextEnemyAttackAt = S.vt + CFG.SWARM_SWOOP_EVERY_MS;
    log('wave-started', { waveId: waves[0].id, waveIndex: 1, totalWaves: R2_WAVES, count: waves[0].enemies.length });
  }

  function activeEnemies() {
    const ph = activeLogicalPhase();
    if (ph === 'R1') return S.thralls;
    if (ph === 'R2' && S.swarms && S.swarms.currentWaveIndex < S.swarms.waves.length) {
      const wave = S.swarms.waves[S.swarms.currentWaveIndex];
      return wave && wave.status === 'ACTIVE' ? wave.enemies : [];
    }
    return [];
  }

  function enemyById(id) {
    for (const e of S.thralls) if (e.id === id) return e;
    if (S.swarms) {
      for (const w of S.swarms.waves) {
        for (const e of w.enemies) if (e.id === id) return e;
      }
    }
    return null;
  }

  // ------------------------------------------------------------ holds / channels / revives / attacks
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
      const validPhase = (ch.kind === 'garlic' && phase() === 'R1') || (ch.kind === 'crucifix' && phase() === 'R3');
      const valid = !!(p && p.connected && !p.downed && p.trackingState === 'tracking' &&
        validPhase && p.nodeId === ch.nodeId && item && item.state === 'CARRIED' && item.carriedBy === pid && !item.spent && item.uses > 0);
      if (!valid) cancelHold(pid, 'invalidated');
    }
    S.revives = S.revives.filter((r) => {
      const a = player(r.reviverId);
      const b = player(r.targetId);
      const good = !!(a && b && a.connected && !a.downed && a.trackingState === 'tracking' && b.downed && a.nodeId === b.nodeId && PLAY.includes(phase()));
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
    // Taking damage interrupts active holds (garlic ward / crucifix ritual)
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

  function checkLose() {
    const ph = phase();
    if (!PLAY.includes(ph) || S.players.size === 0) return;
    if (playersSorted().every((p) => p.downed || (!p.connected && (p.goneMs || 0) >= DISCONNECT_GRACE_MS))) {
      S.camp = CAMP.failCampaign(S.camp, S.rep.fail[ph], { allDowned: true }, S.real);
      cancelChannels('failed');
      S.cur.stop();
      log('failed', { wardsPlaced: S.wardsPlaced.length });
    }
  }

  // ------------------------------------------------------------ combat / telegraphed attacks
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
      damage(a.targetId, enemy ? enemy.damage : CFG.THRALL_DAMAGE, a.kind);
    } else if (timing === 'LAST_MOMENT') {
      outcome = 'stumble';
      if (enemy) enemy.stumbledUntil = Math.max(enemy.stumbledUntil || 0, S.vt + CFG.STUMBLE_MS);
    }
    log('attack-resolved', { id: a.id, kind: a.kind, creatureId: a.creatureId || null, targetId: a.targetId, timing, outcome });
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
      const cadence = ph === 'R1' ? CFG.THRALL_CHARGE_EVERY_MS : CFG.SWARM_SWOOP_EVERY_MS;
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
          kind: ph === 'R1' ? 'thrall-charge' : 'bat-swoop',
          creatureId: chosen.id,
          targetId: target.id,
        });
      }
    }
  }

  // ------------------------------------------------------------ phases / progression
  function reportClear(round) {
    S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep[`R${round}`], { complete: true }, S.real);
    S.breatherElapsed = 0;
    S.draculaHitWindow = [];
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
      spawnR2Swarms();
    } else if (S.camp.phase === 'R3') {
      log('mirror-ritual-ready', { nodeId: MIRROR_NODE });
    }
  }

  function waveLogic() {
    if (!S.swarms || S.swarms.currentWaveIndex >= S.swarms.waves.length) return;
    const wave = S.swarms.waves[S.swarms.currentWaveIndex];
    if (!wave || wave.status !== 'ACTIVE') return;
    if (wave.enemies.every((e) => e.status === 'DEAD')) {
      wave.status = 'COMPLETED';
      log('wave-cleared', { waveId: wave.id, waveIndex: S.swarms.currentWaveIndex + 1 });
      S.swarms.currentWaveIndex += 1;
      if (S.swarms.currentWaveIndex < S.swarms.waves.length) {
        const nextWave = S.swarms.waves[S.swarms.currentWaveIndex];
        nextWave.status = 'ACTIVE';
        S.nextEnemyAttackAt = S.vt + CFG.SWARM_SWOOP_EVERY_MS;
        log('wave-started', {
          waveId: nextWave.id,
          waveIndex: S.swarms.currentWaveIndex + 1,
          totalWaves: R2_WAVES,
          count: nextWave.enemies.length,
        });
      }
    }
  }

  function checkProgress() {
    const ph = phase();
    if (ph === 'R1') {
      if (WARD_NODES.every((n) => S.wardsPlaced.includes(n))) {
        reportClear(1);
      }
    } else if (ph === 'R2') {
      waveLogic();
      if (S.swarms && S.swarms.waves.every((w) => w.status === 'COMPLETED')) {
        reportClear(2);
      }
    } else if (ph === 'R3') {
      if (S.mirror.holyWaterApplied && S.mirror.crucifixConfirmed) {
        S.mirror.outcome = MIRROR_OUTCOME;
        S.mirror.banishedAt = S.vt;
        S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep.R3, { complete: true }, S.real);
        S.camp = CAMP.finishDebrief(S.camp, S.real);
        cancelChannels('complete');
        S.cur.stop();
        log('dracula-banished', { outcome: MIRROR_OUTCOME, nodeId: MIRROR_NODE });
        log('complete', { outcome: MIRROR_OUTCOME });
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
        damage(ev.targetId, ev.damage || DRACULA_MELEE_DAMAGE, 'dracula-melee');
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
    syncBrainPlayers();
    const brainEvents = S.cur.advanceTo(S.vt);
    processBrainEvents(brainEvents);
    S.draculaHitWindow = S.draculaHitWindow.filter((h) => S.vt - h.at <= DRACULA_STUN_WINDOW_MS);
    validateChannels();
    completeRevives();
    attackLogic();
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
          // Step to due - 1 first so any attack landing strictly before the anti-cheat delay
          // resolves BEFORE immunity activates at exact `due`.
          if (due - 1 > S.vt && due - 1 < nextBoundary) {
            nextBoundary = due - 1;
          } else if (due > S.vt && due < nextBoundary) {
            nextBoundary = due;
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

  function findCarriedItem(pid, typeId, explicitItemId) {
    if (explicitItemId !== undefined) {
      if (typeof explicitItemId !== 'string' || !explicitItemId.trim()) return null;
      const it = S.items.get(explicitItemId.trim());
      if (!it || it.typeId !== typeId || it.state !== 'CARRIED' || it.carriedBy !== pid) return null;
      return it;
    }
    return itemsSorted().find((it) => it.typeId === typeId && it.state === 'CARRIED' && it.carriedBy === pid && !it.spent && it.uses > 0) || null;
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
        // Re-apply current tracking immunity flags in case trackingState changed while STOPPED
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
        S.camp = CAMP.createCampaign(DEFINITION_ID, 'PROGRESSIVE', {
          runId: `dracula-${S.opts.roomId}-${S.opts.seed}`,
          hostActorId: S.host,
          layoutId: S.opts.roomId,
          partyAtStart: playersSorted().map((x) => x.id),
          seed: S.opts.seed,
          now: S.real,
        });
        log('begin', { scenarioId: SCENARIO_ID, players: S.players.size });
        return ok({ phase: phase() });
      }
      case 'start': {
        if (!isHost) return fail('NOT_HOST', 'only the host can start the haunt');
        if (ph !== 'PREP') return fail('WRONG_PHASE', `cannot start from ${ph}`);
        if (S.found.length < PREP_FOUND_MIN) {
          return fail('PREP_NOT_READY', `find at least ${PREP_FOUND_MIN} garlic/relic items first`);
        }
        S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep.PREP, { ready: true }, S.real);
        spawnR1Thralls();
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
      case 'placeGarlic': {
        const d = needUp(); if (d) return d;
        if (ph !== 'R1') return fail('WRONG_PHASE', 'garlic wards are hung in R1');
        if (S.holds.has(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold');
        const wardNodeId = cmd.wardNodeId !== undefined ? String(cmd.wardNodeId).trim() : p.nodeId;
        if (!WARD_NODES.includes(wardNodeId)) return fail('WRONG_NODE', `garlic wards must be placed at ${WARD_NODES.join(' or ')}`);
        if (p.nodeId !== wardNodeId) return fail('WRONG_NODE', `move to ${wardNodeId} to hang this ward`);
        if (S.wardsPlaced.includes(wardNodeId)) return fail('WARD_ALREADY_PLACED', `ward already placed at ${wardNodeId}`);
        for (const h of S.holds.values()) {
          if (h.kind === 'garlic' && h.nodeId === wardNodeId) return fail('WARD_IN_PROGRESS', `ward at ${wardNodeId} is already being hung`);
        }
        const item = findCarriedItem(pid, 'GARLIC', cmd.itemId);
        if (!item) return fail('ITEM_NOT_CARRIED', 'you must carry garlic to hang a ward');
        const channelId = `hold-${++S.holdN}`;
        const ch = {
          id: channelId,
          kind: 'garlic',
          playerId: pid,
          itemId: item.id,
          nodeId: wardNodeId,
          startedAt: S.vt,
          completeAt: S.vt + GARLIC_HOLD_MS,
          leaseExpiresAt: S.vt + HOLD_LEASE_MS,
          holdAcknowledgedAt: S.vt,
          stopGeneration: S.stopGeneration,
        };
        S.holds.set(pid, ch);
        noteNoise(wardNodeId, { realOrFake: 'real', sourcePlayerId: pid });
        log('garlic-hold-started', { channelId, playerId: pid, itemId: item.id, nodeId: wardNodeId, completeAt: ch.completeAt });
        return ok({ channelId, nodeId: wardNodeId, itemId: item.id, completeAt: ch.completeAt, leaseExpiresAt: ch.leaseExpiresAt });
      }
      case 'finishGarlic': {
        const d = needUp(); if (d) return d;
        if (ph !== 'R1') return fail('WRONG_PHASE', 'garlic wards are hung in R1');
        const ch = S.holds.get(pid);
        if (!ch || ch.kind !== 'garlic') return fail('NO_ACTIVE_HOLD', 'no active garlic hold');
        if (cmd.channelId !== undefined && cmd.channelId !== ch.id) return fail('STALE_CHANNEL', 'confirmation belongs to another hold');
        if (S.vt < ch.completeAt) return fail('HOLD_TOO_SHORT', 'two seconds of continuous hold required');
        const item = S.items.get(ch.itemId);
        if (!item || item.state !== 'CARRIED' || item.carriedBy !== pid || p.nodeId !== ch.nodeId) {
          cancelHold(pid, 'interrupted');
          return fail('HOLD_INTERRUPTED', 'garlic hold was interrupted');
        }
        S.holds.delete(pid);
        item.uses = Math.max(0, item.uses - 1);
        item.spent = item.uses === 0;
        item.state = 'CONSUMED';
        item.carriedBy = null;
        item.nodeId = ch.nodeId;
        if (!S.wardsPlaced.includes(ch.nodeId)) S.wardsPlaced.push(ch.nodeId);
        log('garlic-ward-placed', {
          channelId: ch.id,
          playerId: pid,
          itemId: item.id,
          nodeId: ch.nodeId,
          wardsPlaced: S.wardsPlaced.length,
        });
        return ok({ completed: true, nodeId: ch.nodeId, wardsPlaced: S.wardsPlaced.length });
      }
      case 'applyHolyWater': {
        const d = needUp(); if (d) return d;
        if (ph !== 'R3') return fail('WRONG_PHASE', 'holy water is applied to the mirror in R3');
        if (p.nodeId !== MIRROR_NODE) return fail('WRONG_NODE', `bring holy water to the mirror at ${MIRROR_NODE}`);
        if (S.mirror.holyWaterApplied) return fail('HOLY_WATER_ALREADY_APPLIED', 'holy water has already purified the mirror');
        const item = findCarriedItem(pid, 'D02', cmd.itemId);
        if (!item) return fail('ITEM_NOT_CARRIED', 'you must carry holy water (D02)');
        if (item.spent || item.uses < 1) return fail('ITEM_SPENT', 'holy water has no uses left');
        if (S.vt < item.readyAt) return fail('ITEM_ON_COOLDOWN', 'holy water is cooling down');
        if (p.sanity < item.sanityCost) return fail('INSUFFICIENT_SANITY', 'not enough sanity to apply holy water');
        p.sanity -= item.sanityCost;
        item.uses -= 1;
        item.spent = item.uses === 0;
        item.readyAt = S.vt + item.cooldownMs;
        S.mirror.holyWaterApplied = true;
        S.mirror.holyWaterReceipt = {
          source: 'D02_HOLY_WATER_PURIFY',
          actorId: pid,
          itemId: item.id,
          commandId: cmd.commandId,
          at: S.vt,
        };
        noteNoise(MIRROR_NODE, { realOrFake: 'real', loud: true, radius: null, sourcePlayerId: pid });
        log('mirror-holy-water-applied', { playerId: pid, itemId: item.id, nodeId: MIRROR_NODE });
        return ok({
          holyWaterApplied: true,
          crucifixConfirmed: S.mirror.crucifixConfirmed,
          sanity: p.sanity,
          usesRemaining: item.uses,
        });
      }
      case 'beginCrucifixHold': {
        const d = needUp(); if (d) return d;
        if (ph !== 'R3') return fail('WRONG_PHASE', 'the crucifix banish hold is performed in R3');
        if (p.nodeId !== MIRROR_NODE) return fail('WRONG_NODE', `stand at the mirror (${MIRROR_NODE}) to raise the crucifix`);
        if (S.mirror.crucifixConfirmed) return fail('CRUCIFIX_ALREADY_CONFIRMED', 'crucifix banish has already been confirmed');
        if (S.holds.has(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold');
        for (const h of S.holds.values()) {
          if (h.kind === 'crucifix') return fail('CRUCIFIX_IN_PROGRESS', 'another player is already holding the crucifix');
        }
        const item = findCarriedItem(pid, 'D01', cmd.itemId);
        if (!item) return fail('ITEM_NOT_CARRIED', 'you must carry the crucifix (D01)');
        if (item.spent || item.uses < 1) return fail('ITEM_SPENT', 'crucifix has no uses left');
        if (S.vt < item.readyAt) return fail('ITEM_ON_COOLDOWN', 'crucifix is cooling down');
        if (p.sanity < item.sanityCost) return fail('INSUFFICIENT_SANITY', 'not enough sanity to raise the crucifix');
        const channelId = `hold-${++S.holdN}`;
        const ch = {
          id: channelId,
          kind: 'crucifix',
          playerId: pid,
          itemId: item.id,
          nodeId: MIRROR_NODE,
          startedAt: S.vt,
          completeAt: S.vt + CRUCIFIX_HOLD_MS,
          leaseExpiresAt: S.vt + HOLD_LEASE_MS,
          holdAcknowledgedAt: S.vt,
          stopGeneration: S.stopGeneration,
        };
        S.holds.set(pid, ch);
        noteNoise(MIRROR_NODE, { realOrFake: 'real', sourcePlayerId: pid });
        log('crucifix-hold-started', { channelId, playerId: pid, itemId: item.id, nodeId: MIRROR_NODE, completeAt: ch.completeAt });
        return ok({ channelId, nodeId: MIRROR_NODE, itemId: item.id, completeAt: ch.completeAt, leaseExpiresAt: ch.leaseExpiresAt });
      }
      case 'finishCrucifixHold': {
        const d = needUp(); if (d) return d;
        if (ph !== 'R3') return fail('WRONG_PHASE', 'the crucifix banish hold is performed in R3');
        const ch = S.holds.get(pid);
        if (!ch || ch.kind !== 'crucifix') return fail('NO_ACTIVE_HOLD', 'no active crucifix hold');
        if (cmd.channelId !== undefined && cmd.channelId !== ch.id) return fail('STALE_CHANNEL', 'confirmation belongs to another hold');
        if (S.vt < ch.completeAt) return fail('HOLD_TOO_SHORT', 'two seconds of continuous crucifix hold required');
        const item = S.items.get(ch.itemId);
        if (!item || item.state !== 'CARRIED' || item.carriedBy !== pid || p.nodeId !== MIRROR_NODE) {
          cancelHold(pid, 'interrupted');
          return fail('HOLD_INTERRUPTED', 'crucifix hold was interrupted');
        }
        if (item.spent || item.uses < 1 || S.vt < item.readyAt || p.sanity < item.sanityCost) {
          cancelHold(pid, 'cannot-pay');
          return fail('INSUFFICIENT_RESOURCES', 'cannot pay crucifix ritual cost');
        }
        S.holds.delete(pid);
        p.sanity -= item.sanityCost;
        item.uses -= 1;
        item.spent = item.uses === 0;
        item.readyAt = S.vt + item.cooldownMs;
        S.mirror.crucifixConfirmed = true;
        S.mirror.crucifixReceipt = {
          source: 'D01_VERTICAL_BANISH',
          actorId: pid,
          itemId: item.id,
          commandId: cmd.commandId,
          channelId: ch.id,
          at: S.vt,
        };
        log('mirror-crucifix-confirmed', {
          channelId: ch.id,
          playerId: pid,
          itemId: item.id,
          nodeId: MIRROR_NODE,
        });
        return ok({
          completed: true,
          crucifixConfirmed: true,
          holyWaterApplied: S.mirror.holyWaterApplied,
          sanity: p.sanity,
          usesRemaining: item.uses,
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
        if (ph !== 'R1' && ph !== 'R2') return fail('WRONG_PHASE', 'no thralls or bat swarms to strike right now');
        if (typeof cmd.targetId !== 'string' || !cmd.targetId.trim()) return fail('INVALID_COMMAND', 'targetId required');
        const pool = activeEnemies();
        const target = pool.find((e) => e.id === cmd.targetId.trim());
        if (!target) return fail('NOT_IN_WAVE', 'that target is not active in the current wave');
        if (target.status === 'DEAD') return fail('TARGET_DEAD', 'that target is already dead');
        if (hops(p.nodeId, target.nodeId) > CFG.STRIKE_RANGE_HOPS) return fail('OUT_OF_RANGE', 'too far from the target');
        if (S.vt - (S.strikeAt[pid] === undefined ? -Infinity : S.strikeAt[pid]) < CFG.STRIKE_COOLDOWN_MS) {
          return fail('COOLDOWN', 'strike is cooling down');
        }
        S.strikeAt[pid] = S.vt;
        target.health = Math.max(0, target.health - CFG.STRIKE_DAMAGE);
        if (target.health === 0) target.status = 'DEAD';
        log('enemy-struck', {
          playerId: pid,
          targetId: target.id,
          kind: target.kind,
          damage: CFG.STRIKE_DAMAGE,
          remainingHealth: target.health,
          dead: target.status === 'DEAD',
        });
        if (target.status === 'DEAD') {
          for (const a of S.attacks.filter((x) => x.creatureId === target.id)) dropAttack(a, 'enemy-dead');
        }
        return ok({ targetId: target.id, remainingHealth: target.health, dead: target.status === 'DEAD' });
      }
      case 'sidestep': {
        const d = needUp(); if (d) return d;
        const a = S.attacks.filter((x) => x.targetId === pid).sort((x, y) => x.hitAt - y.hitAt)[0];
        if (!a) return fail('NO_CHARGE', 'no telegraphed attack is aimed at you');
        if (a.gen !== S.stopGeneration) {
          dropAttack(a, 'stop-generation');
          return fail('STALE_GENERATION', 'that attack belongs to an older stop generation');
        }
        const timing = S.vt - a.startedAt < CFG.SIDESTEP_EARLY_MS ? 'TOO_EARLY' : 'LAST_MOMENT';
        if (!resolveAttack(a, timing)) return fail('NO_CHARGE', 'that attack is gone');
        return ok({ timing, attackId: a.id });
      }
      case 'hitDracula': {
        const d = needUp(); if (d) return d;
        const amount = cmd.amount === undefined ? CFG.STRIKE_DAMAGE : cmd.amount;
        if (!Number.isInteger(amount) || amount < 1 || amount > 200) {
          return fail('INVALID_COMMAND', 'amount 1..200 required');
        }
        if (ph !== 'R2' && ph !== 'R3') return fail('WRONG_PHASE', 'Dracula can only be struck in R2/R3');
        if (hops(p.nodeId, S.cur.getNodeId()) > HIT_RANGE_HOPS) return fail('OUT_OF_RANGE', 'too far from Dracula');
        S.draculaHitWindow = S.draculaHitWindow.filter((h) => S.vt - h.at <= DRACULA_STUN_WINDOW_MS);
        S.draculaHitWindow.push({ at: S.vt, amount });
        const sum = S.draculaHitWindow.reduce((acc, h) => acc + h.amount, 0);
        let stunned = false;
        if (sum >= DRACULA_STUN_DAMAGE && S.cur.getCreatureState() !== 'Stunned') {
          S.draculaHitWindow = [];
          stunned = S.cur.stun(DRACULA_STUN_MS);
          if (stunned) log('dracula-stunned', { by: pid, durationMs: DRACULA_STUN_MS });
        }
        log('dracula-hit', { playerId: pid, amount, stunned });
        return ok({ amount, stunned, draculaState: S.cur.getCreatureState() });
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
      trackingState: 'tracking',
      trackingLostAtVt: null,
      trackingImmune: false,
    });
    if (!S.host) S.host = id;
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

    const dracula = {
      species: 'dracula',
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

    const waveView = (activeLogicalPhase() === 'R2' && S.swarms)
      ? {
          index: Math.min(S.swarms.currentWaveIndex + 1, S.swarms.waves.length),
          total: S.swarms.waves.length,
          remainingAlive: enemies.filter((e) => e.alive).length,
        }
      : null;

    const snap = {
      type: 'snapshot',
      scenarioId: SCENARIO_ID,
      at: S.vt,
      stopGeneration: S.stopGeneration,
      round: {
        id: 'DRACULA',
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
      dracula,
      creature: clone(dracula),
      haunt: {
        scenarioId: SCENARIO_ID,
        phase: ph,
        host: S.host,
        hostPaused: S.hostPaused,
        pauseReason: S.hostPaused ? 'host-disconnected' : null,
        prep: { found: S.found.length, need: PREP_FOUND_MIN, foundIds: S.found.slice() },
        wards: {
          requiredNodes: WARD_NODES.slice(),
          placedNodes: S.wardsPlaced.slice(),
          remainingNodes: WARD_NODES.filter((n) => !S.wardsPlaced.includes(n)),
        },
        wave: waveView,
        breather: ph.startsWith('BREATHER') ? { remainingMs: Math.max(0, BREATHER_MS - S.breatherElapsed) } : null,
        mirror: {
          nodeId: MIRROR_NODE,
          holyWaterApplied: S.mirror.holyWaterApplied,
          crucifixConfirmed: S.mirror.crucifixConfirmed,
          outcome: S.mirror.outcome,
          banishedAt: S.mirror.banishedAt,
        },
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
        strikeTargets: me && !me.downed && PLAY.includes(ph)
          ? enemies.filter((e) => e.alive && hops(me.nodeId, e.nodeId) <= CFG.STRIKE_RANGE_HOPS).map((e) => e.id)
          : [],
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
      wardsPlaced: S.wardsPlaced,
      camp: S.camp,
      preStopCamp: S.preStopCamp,
      thralls: S.thralls,
      swarms: S.swarms,
      mirror: S.mirror,
      holds: Array.from(S.holds.values()),
      holdN: S.holdN,
      revives: S.revives,
      breatherElapsed: S.breatherElapsed,
      draculaHitWindow: S.draculaHitWindow,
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
    S.items = new Map(c.items.map((it) => [it.id, it]));
    S.found = c.found || [];
    S.wardsPlaced = c.wardsPlaced || [];
    S.camp = c.camp ? CAMP.restoreCampaign(c.camp) : null;
    S.preStopCamp = c.preStopCamp ? CAMP.restoreCampaign(c.preStopCamp) : null;
    S.thralls = c.thralls || [];
    S.swarms = c.swarms || null;
    S.mirror = c.mirror;
    S.holds = new Map((c.holds || []).map((h) => [h.playerId, h]));
    S.holdN = c.holdN || 0;
    S.revives = c.revives || [];
    S.breatherElapsed = c.breatherElapsed || 0;
    S.draculaHitWindow = c.draculaHitWindow || [];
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
    getRecentLog: (n = 12) => clone(S.log.slice(-Math.max(0, Math.floor(Number(n) || 0)))),
    getNow: () => S.vt,
    getHost: () => S.host,
    getStopGeneration: () => S.stopGeneration,
    getBrain: () => S.cur,
    getCampaign: () => clone(S.camp),
    getGraph: () => S.graph,
    isHostPaused: () => S.hostPaused,
    setPositions: (pos) => { if (pos && typeof pos === 'object') Object.assign(S.positions, clone(pos)); },
    get layout() { return S.layout; },
  };
  if (options.checkpoint) restore(options.checkpoint);
  return api;
}

module.exports = {
  createDraculaHaunt,
  createHaunt: createDraculaHaunt,
  SCENARIO_ID,
  DEFINITION_ID,
  MIRROR_OUTCOME,
  WARD_NODES,
  MIRROR_NODE,
  ITEMS,
  PREP_FOUND_MIN,
  GARLIC_HOLD_MS,
  CRUCIFIX_HOLD_MS,
  HOLD_LEASE_MS,
  BREATHER_MS,
  R1_THRALL_COUNT,
  R2_WAVES,
  BAT_SWARMS_PER_WAVE,
  DRACULA_STUN_DAMAGE,
  DRACULA_STUN_WINDOW_MS,
  DRACULA_STUN_MS,
  DRACULA_MELEE_DAMAGE,
  PLAYER_HP,
  PLAYER_SANITY,
  REVIVE_MS,
  REVIVE_HP,
  MAX_PLAYERS,
  HIT_RANGE_HOPS,
  DISCONNECT_GRACE_MS,
  TRACKING_IMMUNITY_DELAY_MS,
  BREATHER_FULL_HEAL,
  ATTACK_CONFIG,
  RITUAL_CONFIG,
};
