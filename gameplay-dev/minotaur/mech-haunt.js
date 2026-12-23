'use strict';

/*
 * The Heavy Combat Mech full-haunt authoritative loop director (H10-03, scenario `finale:H10-03` "Mech Core Word Defuse").
 * Engine slug `mech`. Built on haunt-kit.js exactly like guardian-haunt.js: the haunt owns state S, the kit owns the clock,
 * phases, ALL-STOP, seats, holds, command envelope/replay, judgement gate and checkpoint core.
 *
 * Binding spec: C:/haunt-work/wave14/specs/H10-03-mech.md. Tags: LOCKED = owner lock, SOURCE = number in the scenario JSON,
 * DESIGN DRAFT = chosen by the spec (each has an open owner question there).
 *
 * Flow: LOBBY -> begin (IMPOSSIBLE-SOLO declared in the lobby, 4+ seats, the traitor is drawn here) -> PREP -> start
 *   R1  three drones. Clear = all dead.
 *   R2  two drones; the moment they die two more + the mech (invulnerable) at tribute-door. Clear = four drones dead.
 *   R3  mech + N drones. Pooled stun (50 in 5 s from >= 2 distinct players, crossing hit = Striker) opens a 12 s suppression
 *       window. Inside it a different player holds the chest core at `mouth` for 3 s (start AND finish inside the window) while
 *       a watch hold is live at `spine`; then every required survivor holds the final anchor (`spine`) for 5 s together.
 *       An interrupted core hold is one recovery (HP SET to 50%); the third recovery is MECH_RECOVERED_X3.
 *   Traitor: one hidden seat, one sabotage charge in R3 (cut a core hold / reset the anchor holds), blocked + exposed when a
 *       live watch is on it. The identity lives only in S.traitorId (server-private) and the traitor's own self view.
 */

const { buildGraph } = require('./engine.js');
const fixture = require('./fixture.js');
const contract = require('../minotaur-scene/sandbox/contract.cjs');
const CAMP = require('../minotaur-scene/sandbox/content/campaign-lifecycle.cjs');
const ROBOT_CONFIG = require('../minotaur-scene/sandbox/content/robot-haunt-definitions.json');

const {
  createHauntKit, createMulberry32, damageWindow, freshNonce, normalizeNonce, floorMs, clone, fail, ok,
  PLAY, MOVING, TERMINAL,
  HOLD_LEASE_MS, BREATHER_MS, DISCONNECT_GRACE_MS, MAX_PLAYERS, MAX_CATCHUP_MS,
} = require('./haunt-kit.js');
const { soak, force } = require('./haunt-shop.js');

const SCENARIO = ROBOT_CONFIG.scenarios.find((s) => s.id === 'finale:H10-03');
const role = (name, fallback) => (SCENARIO && SCENARIO.roles && SCENARIO.roles[name]) || fallback;
const param = (name, key, fallback) => {
  const v = SCENARIO && SCENARIO.parameters && SCENARIO.parameters[name] && SCENARIO.parameters[name][key];
  return Number.isInteger(v) ? v : fallback;
};

const SCENARIO_ID = SCENARIO ? SCENARIO.id : 'finale:H10-03';
const DEFINITION_ID = 'campaign.tribute-is-due.draft';
const DEFUSED_OUTCOME = 'MECH_DEFUSED';
const RECOVERED_X3_OUTCOME = 'MECH_RECOVERED_X3';
const PARTY_WIPED_OUTCOME = 'PARTY_WIPED';
const INSUFFICIENT_ROSTER_OUTCOME = 'INSUFFICIENT_ROSTER';
const ROUND_TIME_UP_OUTCOME = 'ROUND_TIME_UP';

const CORE_NODE = role('core-word', 'mouth'); // SOURCE slice role
const WATCH_NODE = role('watcher', 'spine'); // SOURCE slice role
const ANCHOR_NODE = role('defuse', 'spine'); // SOURCE slice role (final anchor)
const MECH_NODE = 'tribute-door';
const SPAWN_NODE = 'hall';
const SPAWN_CYCLE = ['corner-a', 'corner-b', 'spine']; // DESIGN DRAFT: repeating drone spawn order

const MIN_PLAYERS = (SCENARIO && Number.isInteger(SCENARIO.minimumPlayers)) ? SCENARIO.minimumPlayers : 4; // SOURCE
const CORE_MS = param('coreHoldMs', 'value', 3000); // SOURCE
const DEFUSE_MS = param('defuseDurationMs', 'value', 5000); // SOURCE
const DEFUSE_MIN_HOLDERS = 2; // DESIGN DRAFT: the traitor can never complete the anchor alone (no solo carry)
const MIN_DISTINCT_STUNNERS = param('stunDamage', 'minimumDistinctStunners', 2); // SOURCE
const SABOTAGE_CHARGES = 1; // DESIGN DRAFT (source: "may sabotage one seal")
const SABOTAGE_KINDS = ['core', 'anchor'];

const BOSS_HP = 200; // LOCKED (party only; the haunt is impossible-solo)
const BOSS_DAMAGE = 20; // LOCKED
const SUPPRESS_DAMAGE = 50; // LOCKED stun threshold ...
const SUPPRESS_WINDOW_MS = 5000; // ... in 5 s: window (now-5000, now]
const SUPPRESSED_DURATION_MS = 12000; // DESIGN DRAFT overseer ruling (contains the 2 s stun, never 14 s)
const RECOVERY_HP_FRACTION = 0.5; // recovery SETS hp to 50% of max
const MAX_RECOVERIES = 3;
const MECH_CYCLE_MS = 8000; // DESIGN DRAFT: guardian precedent
const MECH_ANNOUNCE_AT_MS = 6500;
const MECH_TELL_MS = MECH_CYCLE_MS - MECH_ANNOUNCE_AT_MS; // 1500 ms (>= 1000 LOCKED)
// r1 pacing retune (DESIGN DRAFT, overseer rulings r1): the mech fights from R3 entry, its plating only opens after a beat,
// the core has two words (two falls), and after the last word the drones besiege the anchor.
const MECH_WORDS = 3; // core words to pull; each needs its own fall
const R3_FIRST_BEAT_MS = 3500; // R3 entry -> the first mech beat resolves
// Armor phases: the plating is closed (strikes are MECH_ARMORED) except for a VENT_MS window that opens VENT_FIRST_MS after the mech
// spawns or stands up, and again every VENT_EVERY_MS. A pure function of the virtual clock (no events), public in the mech view.
const VENT_MS = 6000;
const VENT_FIRST_MS = 22000;
const VENT_EVERY_MS = 28000;
const ENRAGE_STEP_MS = 1750; // each word pulled or recovery shortens the mech cycle by this much (tell stays 1500) ...
const MIN_CYCLE_MS = 4500; // ... down to this floor
const SIEGE_REFILL_MS = 12000; // after the last word: drones refill to SIEGE_MAX live
const SIEGE_MAX = 3;
const FALL_RESUME_FLOOR_MS = CORE_MS + 1000; // r2 P1: after an ALL-STOP resume an open fall keeps at least this much, so a fresh hold can still finish
const ENEMY_STAGGER_MS = 750; // first attack check offset per spawn serial (serial-1) % 4, so the beats never share a grid

const DRONE_HP = 20; // LOCKED swarm
const DRONE_DAMAGE = 10; // LOCKED swarm
const ENEMY_MOVE_MS = 4000;
const ENEMY_ATTACK_FIRST_MS = 6000;
const ENEMY_ATTACK_EVERY_MS = 6000;
const ENEMY_TELL_MS = 1000;
const SIDESTEP_WINDOW_MS = 500;
const WEAPON_DAMAGE = new Map([['sword', 20], ['punch', 10]]); // LOCKED sword 20, punch 10
const STRIKE_COOLDOWN_MS = 1000;
const R3_REFILL_MS = 30000;
const ROUND_LIMIT_MS = 300000;

const PLAYER_HP = 100;
const PLAYER_SANITY = 100;
const REVIVE_MS = 3000;
const REVIVE_HP = 50;
const REVIVE_SANITY = 0; // LOCKED
const HIT_RANGE_HOPS = 1;
const TRACKING_IMMUNITY_DELAY_MS = 2500;

const KIND_CORE = 'mech-core';
const KIND_WATCH = 'mech-watch';
const KIND_DEFUSE = 'mech-defuse';

const KEEP_ATTACKS_REASONS = new Set(['all-stop', 'host-disconnected']);

const cmpStr = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const numSuffix = (id) => Number(String(id).replace(/^\D+/, '')) || 0;

function createMechHaunt(options = {}) {
  let S;

  const kit = createHauntKit({
    getState: () => S,
    homeNode: null, // positions carry over (overseer ruling)
    rosterGate: true,
    privateTracking: true,
    hooks: {
      timers,
      playStep: (dt) => advancePlayStep(dt),
      runCommand: (pid, cmd) => runCommand(pid, cmd),
      judge: judgeRun,
      judgeUnsettled: judgeRun,
      checkProgress: () => {
        kit.judge();
        progress();
      },
      validateChannels,
      cancelChannels: cancelChannelExtras,
      cancelPlayerChannels: cancelRevivesOf,
      holdPriority: (ch) => (ch.kind === KIND_CORE ? 1 : 0),
      isChannelling: (pid) => S.revives.some((r) => r.reviverId === pid),
      onAllStop: () => stopFall(),
      onResume: () => { retelegraph(); resumeFall(); },
      onPhaseEnter: (ph) => enterPhase(ph),
      onConnectionChanged: ({ player, connected, hostDrop }) => {
        if (!connected && !hostDrop) onSeatDisconnect(player);
      },
      onSeatStateChanged,
      releaseSeat,
      rebuildLobby,
      newPlayer: newSeat,
      afterJoin: (id) => afterJoin(id),
    },
  });
  const { phase, isPlay, log, player, playersSorted, isBusy, newHold, cancelHold, setTrackingState,
    requireHold, advanceTo, doAllStop, forceAllStop, addPlayer, setConnected, expireSeats } = kit;

  // ------------------------------------------------------------ state
  function build(opts) {
    const roomId = opts.roomId || 'minotaur-room-a';
    const layout = contract.layouts.find((l) => l.roomId === roomId);
    if (!layout) throw new TypeError(`unknown room ${roomId}`);
    const seed = (Number.isInteger(opts.seed) ? opts.seed : 0) >>> 0;
    const matchNonce = opts.matchNonce !== undefined ? normalizeNonce(opts.matchNonce) : 0;
    const startAt = Number.isFinite(opts.startAt) ? Math.floor(opts.startAt) : 0;
    const trackingImmunityDelayMs = floorMs(opts.trackingImmunityDelayMs, TRACKING_IMMUNITY_DELAY_MS);
    const pauseOnHostDisconnect = opts.pauseOnHostDisconnect !== false;
    const savedOpts = { roomId, seed, matchNonce, startAt, pauseOnHostDisconnect, trackingImmunityDelayMs };

    const D = DEFINITION_ID;
    const failPred = (e) => e.failed === true;
    const st = {
      opts: savedOpts,
      layout,
      graph: buildGraph(fixture.config().graph),
      real: startAt,
      lastReal: startAt,
      vt: 0,
      host: null,
      players: new Map(),
      camp: null,
      preStopCamp: null,
      traitorId: null, // SERVER-PRIVATE: drawn at begin from seed + nonce
      traitor: { exposed: false, fled: false, sabotage: null }, // sabotage: { kind, outcome: 'cut' | 'caught', at }
      enemies: [],
      serialN: 0,
      spawnCursor: 0,
      attacks: [],
      atkN: 0,
      boss: {
        present: false, nodeId: MECH_NODE, state: 'UP', hp: BOSS_HP, maxHp: BOSS_HP,
        recoveries: 0, words: 0, vent: { from: 0, every: VENT_EVERY_MS, len: 0 }, coreRemoved: false, cycleAt: 0, announced: false, pending: null,
        hitWindow: [], fall: null, fallN: 0, defeated: false, outcome: null,
      },
      round: { startedAt: 0, deadlineAt: null, wave: 0, refillAt: null },
      revives: [],
      strikeAt: {},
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
    st.rep = {
      PREP: CAMP.createPhaseReporter(D, 'PREP', (e) => e.ready === true),
      R1: CAMP.createPhaseReporter(D, 'R1', (e) => e.complete === true),
      R2: CAMP.createPhaseReporter(D, 'R2', (e) => e.complete === true),
      R3: CAMP.createPhaseReporter(D, 'R3', (e) => e.complete === true),
      fail: {
        R1: CAMP.createPhaseReporter(D, 'R1', failPred),
        R2: CAMP.createPhaseReporter(D, 'R2', failPred),
        R3: CAMP.createPhaseReporter(D, 'R3', failPred),
      },
    };
    return st;
  }

  // ------------------------------------------------------------ small helpers
  const partyN = () => (S.camp ? S.camp.partyAtStart.length : S.players.size);
  const able = (p) => Boolean(p) && !p.downed && p.connected && p.trackingState === 'tracking';
  const holdsOfKind = (kind) => Array.from(S.holds.values()).filter((c) => c.kind === kind);
  const coreHold = () => holdsOfKind(KIND_CORE)[0] || null;
  const isCoreHolder = (pid) => { const h = S.holds.get(pid); return Boolean(h) && h.kind === KIND_CORE; };
  // A hero whose tracking just blipped is still engageable until the kit immunity delay passes (brief tracking-blip ruling).
  const engageable = () => playersSorted().filter((p) => p.connected && !p.downed && !p.trackingImmune);
  // brute lesson: a core-hold bearer is never a target. Anchor holders ARE (drone siege), but starting the hold drops tells aimed at them.
  const targetable = () => engageable().filter((p) => !isCoreHolder(p.id));
  const isFallen = () => S.boss.state === 'FALLEN';
  const fallActive = () => Boolean(S.boss.fall) && !S.boss.fall.resolved;
  const bossUp = () => S.boss.present && S.boss.state === 'UP';
  const liveEnemies = () => S.enemies.filter((e) => !e.dead);
  const enemyById = (id) => S.enemies.find((e) => e.id === id) || null;
  const distinct = (hits) => Array.from(new Set(hits.map((x) => x.by))).sort();

  function neighbours(nodeId) {
    const n = S.graph.get(nodeId);
    return n ? n.connections.filter((c) => S.graph.get(c) && !S.graph.get(c).forbidden).slice().sort(cmpStr) : [];
  }

  function distMap(from) {
    const d = new Map([[from, 0]]);
    const q = [from];
    while (q.length) {
      const c = q.shift();
      for (const n of neighbours(c)) {
        if (d.has(n)) continue;
        d.set(n, d.get(c) + 1);
        q.push(n);
      }
    }
    return d;
  }
  const hops = (a, b) => { const d = distMap(a).get(b); return d === undefined ? Infinity : d; };

  function nextHop(from, to) {
    if (from === to) return null;
    const d = distMap(to);
    const here = d.get(from);
    if (here === undefined) return null;
    return neighbours(from).find((n) => d.get(n) === here - 1) || null;
  }

  // Nearest of `heroes` to `from`: shortest-path distance, then hero node, then pid (ordinal).
  function nearestHero(from, heroes) {
    const d = distMap(from);
    const cand = heroes.map((p) => ({ p, dist: d.has(p.nodeId) ? d.get(p.nodeId) : Infinity })).filter((c) => c.dist !== Infinity);
    cand.sort((a, b) => a.dist - b.dist || cmpStr(a.p.nodeId, b.p.nodeId) || cmpStr(a.p.id, b.p.id));
    return cand.length ? cand[0] : null;
  }

  function confirmHold(pid, kind, cmd, tooShort) {
    if (S.holds.has(pid) && typeof cmd.channelId !== 'string') return { err: fail('INVALID_COMMAND', 'channelId required') };
    return requireHold(pid, kind, cmd, tooShort);
  }

  // ------------------------------------------------------------ enemies
  function spawnNode() {
    for (let k = 0; k < SPAWN_CYCLE.length; k += 1) {
      const node = SPAWN_CYCLE[S.spawnCursor % SPAWN_CYCLE.length];
      S.spawnCursor += 1;
      if (S.graph.get(node) && !S.graph.get(node).forbidden) return node;
    }
    return SPAWN_CYCLE[0];
  }

  function spawnDrone(wave) {
    S.serialN += 1;
    const e = {
      id: `drone-${S.serialN}`,
      serial: S.serialN,
      kind: 'drone',
      wave,
      nodeId: spawnNode(),
      hp: DRONE_HP,
      maxHp: DRONE_HP,
      damage: DRONE_DAMAGE,
      dead: false,
      nextMoveAt: S.vt + ENEMY_MOVE_MS,
      nextAttackAt: S.vt + ENEMY_ATTACK_FIRST_MS + ((S.serialN - 1) % 4) * ENEMY_STAGGER_MS,
    };
    S.enemies.push(e);
    log('enemy-spawned', { enemyId: e.id, kind: e.kind, nodeId: e.nodeId });
    return e;
  }
  const spawnDrones = (count, wave) => { for (let i = 0; i < count; i += 1) spawnDrone(wave); };

  function killEnemy(e) {
    e.dead = true;
    e.hp = 0;
    for (const a of S.attacks.filter((x) => x.sourceId === e.id)) dropAttack(a, 'enemy-dead');
    log('enemy-died', { enemyId: e.id, kind: e.kind });
  }

  function spawnMech() {
    S.boss.present = true;
    S.boss.nodeId = MECH_NODE;
    S.boss.state = 'UP';
    S.boss.cycleAt = S.vt;
    S.boss.announced = false;
    S.boss.pending = null;
    S.boss.hitWindow = [];
    S.boss.fall = null;
    log('mech-online', { nodeId: MECH_NODE });
  }

  // ------------------------------------------------------------ attacks
  function beginAttack(a) {
    const atk = Object.assign({ id: `atk-${++S.atkN}`, startedAt: S.vt, gen: S.stopGeneration }, a);
    atk.hitAt = S.vt + atk.tellMs;
    S.attacks.push(atk);
    log('attack-started', { id: atk.id, kind: atk.kind, sourceId: atk.sourceId, targetId: atk.targetId, hitAt: atk.hitAt });
    return atk;
  }

  function removeAttack(a) {
    const idx = S.attacks.indexOf(a);
    if (idx !== -1) S.attacks.splice(idx, 1);
    if (S.boss.pending && S.boss.pending.atkId === a.id) S.boss.pending = null;
  }

  function dropAttack(a, reason) {
    removeAttack(a);
    log('attack-cancelled', { id: a.id, kind: a.kind, sourceId: a.sourceId, targetId: a.targetId, reason });
  }

  function cancelAttacks(reason) {
    if (S.attacks.length) log('attacks-cancelled', { reason, count: S.attacks.length });
    S.attacks = [];
    S.boss.pending = null;
  }

  function dropAttacksAimedAt(pid, reason) {
    for (const a of S.attacks.slice()) if (a.targetId === pid) dropAttack(a, reason);
  }

  function resolveAttack(a) {
    removeAttack(a);
    const isBoss = a.sourceId === 'mech';
    const src = isBoss ? null : enemyById(a.sourceId);
    if (isBoss ? !bossUp() : !src || src.dead) {
      log('attack-cancelled', { id: a.id, kind: a.kind, sourceId: a.sourceId, targetId: a.targetId, reason: 'source-gone' });
      return;
    }
    const t = player(a.targetId);
    const from = isBoss ? S.boss.nodeId : src.nodeId;
    // Hit only if the locked target is still damageable at its locked node and in range, and is not holding an objective.
    const lands = Boolean(t) && t.connected && !t.downed && !t.trackingImmune && t.nodeId === a.targetNode &&
      hops(from, a.targetNode) <= HIT_RANGE_HOPS && !isCoreHolder(t.id);
    if (lands) damage(a.targetId, a.damage, a.kind);
    log('attack-resolved', { id: a.id, kind: a.kind, sourceId: a.sourceId, targetId: a.targetId, outcome: lands ? 'hit' : 'missed' });
  }

  function resolveDueAttacks() {
    const due = S.attacks.filter((a) => a.hitAt <= S.vt).sort((x, y) => x.hitAt - y.hitAt || numSuffix(x.id) - numSuffix(y.id));
    for (const a of due) {
      if (!S.attacks.includes(a)) continue;
      if (a.gen !== S.stopGeneration) dropAttack(a, 'stop-generation');
      else resolveAttack(a);
      if (!PLAY.includes(phase())) return;
    }
  }

  // ------------------------------------------------------------ mech cadence
  const cycleLen = () => Math.max(MIN_CYCLE_MS, MECH_CYCLE_MS - ENRAGE_STEP_MS * (S.boss.words + S.boss.recoveries));
  const announceAt = () => cycleLen() - MECH_TELL_MS;

  function announceMech() {
    S.boss.announced = true;
    if (!kit.canScheduleActions()) return;
    const hero = nearestHero(S.boss.nodeId, targetable());
    if (!hero) return;
    const resolveAt = S.boss.cycleAt + cycleLen();
    const tell = Math.max(0, resolveAt - S.vt);
    if (hero.dist <= HIT_RANGE_HOPS) {
      const atk = beginAttack({ kind: 'mech-slam', sourceId: 'mech', targetId: hero.p.id, targetNode: hero.p.nodeId, damage: BOSS_DAMAGE, tellMs: tell });
      S.boss.pending = { kind: 'slam', code: 'MECH_SLAM', targetId: hero.p.id, targetNode: hero.p.nodeId, resolveAt, tellMs: tell, atkId: atk.id };
    } else {
      S.boss.pending = { kind: 'step', code: 'MECH_STEP', targetId: hero.p.id, targetNode: hero.p.nodeId, resolveAt, tellMs: tell };
    }
    log('mech-tell', { code: S.boss.pending.code, targetId: hero.p.id, targetNodeId: hero.p.nodeId, hitAt: resolveAt });
  }

  function mechTick() {
    if (!bossUp()) return;
    for (let guard = 0; guard < 4; guard += 1) {
      const b = S.boss;
      if (!b.announced && S.vt >= b.cycleAt + announceAt()) announceMech();
      if (S.vt >= b.cycleAt + cycleLen()) {
        if (b.pending && b.pending.kind === 'step') {
          const to = nextHop(b.nodeId, b.pending.targetNode);
          if (to) { b.nodeId = to; log('mech-stepped', { nodeId: to }); }
        }
        b.pending = null;
        b.cycleAt += cycleLen();
        b.announced = false;

      } else break;
    }
  }

  // ------------------------------------------------------------ damage / down / revive / lose
  function cancelRevivesOf(pid, reason) {
    const before = S.revives.length;
    S.revives = S.revives.filter((r) => r.reviverId !== pid);
    if (S.revives.length !== before) log('revive-cancelled', { reviverId: pid, reason });
  }

  function cancelChannelExtras(reason) {
    for (const r of S.revives) log('revive-cancelled', { reviverId: r.reviverId, targetId: r.targetId, reason: reason || 'channels-cancelled' });
    S.revives = [];
    if (!KEEP_ATTACKS_REASONS.has(reason)) cancelAttacks(reason || 'channels-cancelled');
    if (reason) log('channels-cancelled', { reason });
  }

  function cancelChannels(reason) {
    kit.cancelAllHolds(reason);
    cancelChannelExtras(reason);
  }

  function damage(pid, amount, source) {
    const p = player(pid);
    if (!p || p.downed || !isPlay() || !Number.isInteger(amount) || amount <= 0) return false;
    if (p.trackingImmune) { kit.plog('damage-blocked-tracking-loss', { playerId: pid, amount, source }); return false; }
    p.hp = Math.max(0, p.hp - soak(p, amount));
    log('damage', { playerId: pid, amount, source });
    if (p.hp === 0) kit.down(pid, { source });
    else {
      cancelHold(pid, 'bearer-damaged');
      cancelRevivesOf(pid, 'bearer-damaged');
    }
    return true;
  }

  function onSeatStateChanged(p, info) {
    if (info.change === 'down') {
      dropAttacksAimedAt(p.id, 'target-down');
      log('downed', { playerId: p.id, source: info.source });
    } else if (info.change === 'revive') {
      p.hp = info.by ? REVIVE_HP : PLAYER_HP;
      p.sanity = info.by ? REVIVE_SANITY : PLAYER_SANITY;
      if (info.by) log('revived', { playerId: p.id, by: info.by });
    } else if (info.recovered) {
      kit.plog('tracking-recovered', { playerId: p.id });
    } else if (info.lost) {
      kit.plog('tracking-lost', { playerId: p.id, state: info.state, immunityDelayMs: S.trackingImmunityDelayMs });
      if (S.trackingImmunityDelayMs === 0) enableTrackingImmunity(p);
    }
  }

  function validateRevives() {
    S.revives = S.revives.filter((r) => {
      const a = player(r.reviverId);
      const b = player(r.targetId);
      const good = r.gen === S.stopGeneration && able(a) && Boolean(b) && b.downed && b.connected && hops(a.nodeId, b.nodeId) <= HIT_RANGE_HOPS && PLAY.includes(phase());
      if (!good) log('revive-cancelled', { reviverId: r.reviverId, targetId: r.targetId, reason: 'invalidated' });
      return good;
    });
  }

  function completeRevives() {
    const due = S.revives.filter((r) => S.vt >= r.completeAt).sort((x, y) => cmpStr(x.reviverId, y.reviverId));
    if (!due.length) return;
    S.revives = S.revives.filter((r) => !due.includes(r));
    for (const r of due) kit.revive(r.targetId, { by: r.reviverId });
  }

  // ------------------------------------------------------------ the fall / core hold / recovery
  function beginFall(pid, stunners, endAt) {
    const b = S.boss;
    b.fallN += 1;
    b.state = 'FALLEN';
    b.pending = null;
    b.fall = { id: `fall-${b.fallN}`, startAt: S.vt, endAt, strikerId: pid, stunners, uncounted: false, watchBroken: false, resolved: false };
    for (const a of S.attacks.filter((x) => x.sourceId === 'mech')) dropAttack(a, 'mech-fell');
    log('mech-fell', { strikerId: pid, stunners, durationMs: SUPPRESSED_DURATION_MS });
  }

  // r2 P1: an ALL-STOP is a safety stop, never a lever. It cancels every hold, so the fall it interrupts can no longer be counted
  // (neither a traitor's repeated stops nor one honest late stop may cost a recovery), and on resume the window keeps at least
  // FALL_RESUME_FLOOR_MS so a fresh watch + core hold can still finish.
  function stopFall() { if (fallActive()) S.boss.fall.uncounted = true; }
  function resumeFall() {
    if (fallActive() && S.boss.fall.endAt - S.vt < FALL_RESUME_FLOOR_MS) S.boss.fall.endAt = S.vt + FALL_RESUME_FLOOR_MS;
  }

  // The ONE place a fall is resolved without a word pulled (the window closed). Idempotent per fall.
  // A recovery is counted only when the window closes with NO word pulled and no sabotage cut a hold in it. A cancelled hold,
  // a blip, a disconnect or a lost Striker never counts by itself: each only ends its own hold.
  function recoverMech(cause) {
    const b = S.boss;
    if (!b.fall || b.fall.resolved) return;
    const counted = !b.fall.uncounted;
    b.fall.resolved = true;
    for (const c of holdsOfKind(KIND_CORE)) cancelHold(c.playerId, 'recovered');
    b.fall = null;
    b.state = 'UP';
    if (counted) b.recoveries += 1;
    mechRises();
    log('mech-recovered', { cause, recoveries: b.recoveries, maxRecoveries: MAX_RECOVERIES, counted });
  }

  // The mech stands up again (window closed or a word was pulled): HP SET to 50%, cadence restarts, plating closed.
  function mechRises() {
    const b = S.boss;
    const window = { hits: b.hitWindow, suppressedUntil: S.vt, striker: null };
    damageWindow.recover(window, S.vt, b); // SETS hp to 50% of max
    b.hitWindow = window.hits;
    b.cycleAt = S.vt;
    b.announced = false;
    b.pending = null;
    scheduleVent();
  }

  function scheduleVent() { S.boss.vent = { from: S.vt + VENT_FIRST_MS, every: VENT_EVERY_MS, len: VENT_MS }; }
  const ventPhase = () => { const v = S.boss.vent; return S.vt < v.from ? -1 : (S.vt - v.from) % v.every; };
  const ventOpen = () => { const ph = ventPhase(); return ph >= 0 && ph < S.boss.vent.len; };

  // Pooled stun: the window (now-5000, now] must hold >= 50 damage from >= 2 DISTINCT players. The crossing hit owns the Striker.
  function applyBossDamage(pid, amount) {
    const b = S.boss;
    b.hp = Math.max(1, b.hp - amount); // active boss HP floors at 1: no HP-only fall or win
    const window = { hits: b.hitWindow, suppressedUntil: null, striker: null };
    damageWindow.record(window, S.vt, pid, amount, { windowMs: SUPPRESS_WINDOW_MS, threshold: Infinity, durationMs: SUPPRESSED_DURATION_MS });
    b.hitWindow = window.hits;
    const total = damageWindow.total(window, S.vt, SUPPRESS_WINDOW_MS);
    const stunners = distinct(window.hits);
    if (total >= SUPPRESS_DAMAGE && stunners.length >= MIN_DISTINCT_STUNNERS) {
      b.hitWindow = [];
      beginFall(pid, stunners, S.vt + SUPPRESSED_DURATION_MS);
      return { fell: true, windowDamage: total };
    }
    return { fell: false, windowDamage: total };
  }

  function updateFall() {
    const f = S.boss.fall;
    if (f && !f.resolved && S.vt >= f.endAt) recoverMech('window-expired');
  }

  // ------------------------------------------------------------ channel predicates
  // A watch is real: the watcher stands at the watch node AND within 1 hop of the player it names, checked every tick.
  // watchStands = every part of a watch except the named seat's range (r2 P2-1: that part alone ends only the watch).
  function watchStands(pid) {
    const p = player(pid);
    if (!(phase() === 'R3' && !S.boss.defeated && !S.boss.coreRemoved && S.boss.present && able(p) && p.nodeId === WATCH_NODE)) return false;
    const f = fallActive() ? S.boss.fall : null;
    return !(f && f.strikerId === pid); // the Striker can never be the watcher
  }
  function watchPredicate(pid, ch) {
    if (!watchStands(pid)) return false;
    const t = ch && ch.typeId ? player(ch.typeId) : null;
    return Boolean(t) && hops(player(pid).nodeId, t.nodeId) <= HIT_RANGE_HOPS;
  }

  // r2 P2-1: the watcher is fine but the NAMED seat walked out of range. Only the watch ends (public reason watch-broken). A core
  // hold already running stays valid, and the fall window is no longer counted (the watched seat cannot cost a recovery by walking).
  function breakRangedWatches() {
    for (const [pid, ch] of kit.holdEntriesByPriority()) {
      if (ch.kind !== KIND_WATCH || ch.stopGeneration !== S.stopGeneration || !PLAY.includes(phase()) || S.boss.defeated) continue;
      if (!watchStands(pid) || watchPredicate(pid, ch)) continue;
      if (fallActive()) { S.boss.fall.watchBroken = true; S.boss.fall.uncounted = true; }
      cancelHold(pid, 'watch-broken');
    }
  }

  // Some live watch hold by a player other than `exceptPid` (the core-puller can never be their own watcher).
  function hasWatch(exceptPid) {
    return holdsOfKind(KIND_WATCH).some((c) => c.playerId !== exceptPid && c.stopGeneration === S.stopGeneration &&
      S.vt < c.leaseExpiresAt && watchPredicate(c.playerId, c));
  }

  // Core holds are CONCURRENT: any eligible seat at the mouth may hold; the first to finish pulls the word.
  function corePredicate(pid, ch) {
    const f = S.boss.fall;
    const p = player(pid);
    if (!(phase() === 'R3' && !S.boss.defeated && !S.boss.coreRemoved && f && !f.resolved && f.id === ch.typeId)) return false;
    if (!(able(p) && p.nodeId === CORE_NODE && f.strikerId !== pid)) return false;
    return hasWatch(pid) || f.watchBroken;
  }

  function defusePredicate(pid) {
    const p = player(pid);
    return phase() === 'R3' && !S.boss.defeated && S.boss.coreRemoved && able(p) && p.nodeId === ANCHOR_NODE;
  }

  function validateChannels({ interrupted = [] } = {}) {
    if (S.stopped) return;
    breakRangedWatches();
    for (let pass = 0; pass < 3; pass += 1) {
      let changed = false;
      for (const [pid, ch] of kit.holdEntriesByPriority()) {
        const p = player(pid);
        let good = Boolean(p && able(p) && PLAY.includes(phase()) && !S.boss.defeated) && ch.stopGeneration === S.stopGeneration;
        if (good && ch.kind === KIND_WATCH) good = watchPredicate(pid, ch);
        else if (good && ch.kind === KIND_DEFUSE) good = defusePredicate(pid);
        else if (good && ch.kind === KIND_CORE) {
          good = corePredicate(pid, ch) && !interrupted.includes(pid);
        } else if (good) good = false;
        if (!good) { cancelHold(pid, 'invalidated'); changed = true; }
      }
      if (!changed) break;
    }
    validateRevives();
  }

  // ------------------------------------------------------------ phases / progression
  function resetRoundMeters() {
    kit.batch(() => {
      for (const p of playersSorted()) {
        p.hp = PLAYER_HP;
        p.sanity = PLAYER_SANITY;
        kit.revive(p.id);
      }
    });
  }

  function startRound(n) {
    S.enemies = [];
    S.attacks = [];
    S.revives = [];
    S.strikeAt = {};
    S.boss.present = false;
    S.boss.state = 'UP';
    S.boss.pending = null;
    S.boss.hitWindow = [];
    S.boss.fall = null;
    S.boss.words = 0;
    S.boss.vent = { from: 0, every: VENT_EVERY_MS, len: 0 };
    S.round = { startedAt: S.vt, deadlineAt: S.vt + ROUND_LIMIT_MS, wave: n === 2 ? 1 : 0, refillAt: null };
    if (n === 1) spawnDrones(3, 1);
    else if (n === 2) spawnDrones(2, 1);
    else if (n === 3) {
      spawnDrones(partyN(), 3);
      spawnMech();
      S.boss.cycleAt = S.vt - (MECH_CYCLE_MS - R3_FIRST_BEAT_MS); // the mech fights from entry
      scheduleVent();
      S.boss.coreRemoved = false;
      S.round.refillAt = S.vt + R3_REFILL_MS;
    }
    resetRoundMeters();
    log('round-started', { round: n });
  }

  function spawnWaveTwo() {
    S.round.wave = 2;
    spawnDrones(2, 2);
    spawnMech();
    log('wave-started', { round: 2, wave: 2 });
  }

  function reportClear(round) {
    S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep[`R${round}`], { complete: true }, S.real);
    S.breatherElapsed = 0;
    S.strikeAt = {};
    cancelChannels('round-cleared');
    S.enemies = [];
    S.boss.present = false;
    S.boss.state = 'UP';
    S.boss.pending = null;
    S.boss.hitWindow = [];
    S.boss.fall = null;
    S.boss.words = 0;
    S.boss.vent = { from: 0, every: VENT_EVERY_MS, len: 0 };
    S.round.deadlineAt = null;
    S.round.refillAt = null;
    resetRoundMeters();
    log('round-cleared', { round });
  }

  function enterPhase(nextPhase) {
    if (nextPhase === 'R1') startRound(1);
    else if (nextPhase === 'R2') startRound(2);
    else if (nextPhase === 'R3') startRound(3);
  }

  function finalizeWin() {
    S.boss.outcome = DEFUSED_OUTCOME;
    S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep.R3, { complete: true }, S.real);
    S.camp = CAMP.finishDebrief(S.camp, S.real);
    cancelChannels('complete');
    S.round.deadlineAt = null;
    log('complete', { outcome: DEFUSED_OUTCOME });
  }

  function failRun(outcome) {
    const ph = phase();
    if (!PLAY.includes(ph)) return;
    S.boss.outcome = outcome;
    S.camp = CAMP.failCampaign(S.camp, S.rep.fail[ph], { failed: true, outcome }, S.real);
    cancelChannels('failed');
    log('failed', { outcome, recoveries: S.boss.recoveries });
  }

  // Loss order after timeout: PARTY_WIPED, INSUFFICIENT_ROSTER, MECH_RECOVERED_X3 (then the win, in progress()).
  function judgeRun(_ph, roster) {
    if (S.round.deadlineAt !== null && S.vt >= S.round.deadlineAt) { failRun(ROUND_TIME_UP_OUTCOME); return; }
    if (roster.living === 0) {
      if (roster.settled) failRun(PARTY_WIPED_OUTCOME);
      return;
    }
    // If the traitor's seat fled (expired) the honest party may go on one seat short (overseer rulings r1).
    if (roster.size - roster.unsettled.length < (S.traitor.fled ? MIN_PLAYERS - 1 : MIN_PLAYERS)) {
      if (roster.settled) failRun(INSUFFICIENT_ROSTER_OUTCOME);
      return;
    }
    if (S.boss.recoveries >= MAX_RECOVERIES) failRun(RECOVERED_X3_OUTCOME);
  }

  function progress() {
    const ph = phase();
    if (!PLAY.includes(ph) || !kit.rosterStatus().settled) return;
    if (ph === 'R1') {
      if (S.enemies.length > 0 && S.enemies.every((e) => e.dead)) reportClear(1);
    } else if (ph === 'R2') {
      if (S.round.wave === 1 && S.enemies.filter((e) => e.wave === 1).every((e) => e.dead)) spawnWaveTwo();
      if (S.round.wave === 2 && S.enemies.every((e) => e.dead)) reportClear(2);
    } else if (ph === 'R3') {
      if (S.boss.defeated) finalizeWin();
    }
  }

  // ------------------------------------------------------------ tracking loss & anti-cheat delay
  function activateDueTrackingImmunities() {
    for (const p of playersSorted()) {
      if (p.trackingState !== 'tracking' && !p.trackingImmune && p.trackingLostAtVt !== null &&
          S.vt - p.trackingLostAtVt >= S.trackingImmunityDelayMs) {
        enableTrackingImmunity(p);
      }
    }
  }

  function enableTrackingImmunity(p) {
    p.trackingImmune = true;
    dropAttacksAimedAt(p.id, 'target-tracking-immune');
    kit.plog('tracking-immunity-active', { playerId: p.id, state: p.trackingState, delayMs: S.trackingImmunityDelayMs });
  }

  // ------------------------------------------------------------ clock
  function enemyTick() {
    const enemies = liveEnemies().sort((a, b) => a.serial - b.serial);
    for (const e of enemies) {
      if (S.vt < e.nextAttackAt) continue;
      e.nextAttackAt = S.vt + ENEMY_ATTACK_EVERY_MS;
      if (!kit.canScheduleActions() || S.attacks.some((a) => a.sourceId === e.id)) continue;
      const hero = nearestHero(e.nodeId, targetable());
      if (hero && hero.dist <= HIT_RANGE_HOPS) {
        beginAttack({ kind: 'drone-strike', sourceId: e.id, targetId: hero.p.id, targetNode: hero.p.nodeId, damage: e.damage, tellMs: ENEMY_TELL_MS });
      }
    }
    for (const e of enemies) {
      if (S.vt < e.nextMoveAt) continue;
      e.nextMoveAt = S.vt + ENEMY_MOVE_MS;
      if (S.attacks.some((a) => a.sourceId === e.id)) continue;
      const hero = nearestHero(e.nodeId, engageable());
      if (!hero || hero.dist === 0) continue;
      const to = nextHop(e.nodeId, hero.p.nodeId);
      if (to) { e.nodeId = to; log('enemy-moved', { enemyId: e.id, kind: e.kind, nodeId: to }); }
    }
  }

  function refillTick() {
    if (phase() !== 'R3' || S.round.refillAt === null || S.vt < S.round.refillAt) return;
    const siege = S.boss.coreRemoved;
    S.round.refillAt = S.vt + (siege ? SIEGE_REFILL_MS : R3_REFILL_MS); // never accumulates missed waves
    if (S.boss.defeated || isFallen() || !kit.canScheduleActions()) return; // skipped while the mech is down, never banked
    spawnDrones(Math.max(0, (siege ? Math.min(SIEGE_MAX, partyN()) : partyN()) - liveEnemies().length), 3);
  }

  function advancePlayStep(dt) {
    kit.stepClock(dt);
    if (!PLAY.includes(phase())) return;
    if (S.round.deadlineAt !== null && S.vt >= S.round.deadlineAt) { kit.judge(); return; } // phase timeout first
    kit.batch(() => {
      kit.expireHolds();
      updateFall();
      activateDueTrackingImmunities();
      resolveDueAttacks();
      mechTick();
      enemyTick();
      refillTick();
      validateChannels();
      completeRevives();
    });
  }

  function timers({ edge }) {
    const ph = phase();
    for (const p of S.players.values()) {
      if (p.trackingState !== 'tracking' && !p.trackingImmune && p.trackingLostAtVt !== null) edge(p.trackingLostAtVt + S.trackingImmunityDelayMs);
    }
    for (const r of S.revives) edge(r.completeAt);
    for (const a of S.attacks) edge(a.hitAt);
    if (PLAY.includes(ph)) {
      if (S.round.deadlineAt !== null) edge(S.round.deadlineAt);
      if (fallActive()) edge(S.boss.fall.endAt);
      if (bossUp()) {
        if (!S.boss.announced) edge(S.boss.cycleAt + announceAt());
        edge(S.boss.cycleAt + cycleLen());
      }
      for (const e of S.enemies) {
        if (e.dead) continue;
        edge(e.nextMoveAt);
        edge(e.nextAttackAt);
      }
      if (ph === 'R3' && S.round.refillAt !== null) edge(S.round.refillAt);
    }
  }

  // ALL-STOP resume: interrupted attacks are re-telegraphed for their FULL tell (same target, same id, never duplicated).
  function retelegraph() {
    kit.retelegraph(S.attacks, (a) => a.tellMs);
    const pd = S.boss.pending;
    if (pd && bossUp()) {
      pd.resolveAt = S.vt + pd.tellMs;
      S.boss.cycleAt = pd.resolveAt - cycleLen();
    }
  }

  // ------------------------------------------------------------ commands
  function startWatch(pid, p, cmd) {
    if (phase() !== 'R3') return fail('WRONG_PHASE', 'the watch is held in R3');
    if (typeof cmd.targetId !== 'string' || !cmd.targetId.trim()) return fail('INVALID_COMMAND', 'targetId required');
    if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
    if (p.nodeId !== WATCH_NODE) return fail('WRONG_NODE', `move to ${WATCH_NODE} to watch`);
    const tid = cmd.targetId.trim();
    if (tid === pid || !player(tid)) return fail('INVALID_TARGET', 'name another player to watch');
    if (!S.boss.present || S.boss.coreRemoved || S.boss.defeated) return fail('WATCH_NOT_NEEDED', 'there is nothing left to watch for');
    if (hops(p.nodeId, player(tid).nodeId) > HIT_RANGE_HOPS) return fail('WATCH_OUT_OF_RANGE', 'you can only watch someone within one hop of you');
    if (fallActive() && S.boss.fall.strikerId === pid) return fail('STRIKER_CANNOT_WATCH', 'the Striker cannot also be the watcher');
    const r = newHold(pid, KIND_WATCH, WATCH_NODE, 0, null, tid);
    if (r.err) return r.err;
    log('watch-started', { watcherId: pid, targetId: tid });
    return ok(kit.holdResult(r.ch, { targetId: tid }));
  }

  function startCore(pid, p) {
    if (phase() !== 'R3') return fail('WRONG_PHASE', 'the core is pulled in R3');
    if (S.boss.coreRemoved || S.boss.defeated) return fail('CORE_ALREADY_REMOVED', 'the core word is already removed');
    if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
    if (p.nodeId !== CORE_NODE) return fail('WRONG_NODE', `move to ${CORE_NODE} to pull the core word`);
    if (!fallActive()) return fail('MECH_NOT_DOWN', 'the mech is not down');
    const f = S.boss.fall;
    if (f.endAt - S.vt <= CORE_MS) return fail('WINDOW_TOO_SHORT', 'not enough of the fall is left for a full core hold');
    if (f.strikerId === pid) return fail('PULLER_SAME_AS_STRIKER', 'a different player must pull the core');
    if (!hasWatch(pid)) return fail('WATCH_REQUIRED', 'someone must be watching first');
    const r = newHold(pid, KIND_CORE, CORE_NODE, CORE_MS, null, f.id);
    if (r.err) return r.err;
    dropAttacksAimedAt(pid, 'target-holding');
    log('core-started', { pullerId: pid });
    return ok(kit.holdResult(r.ch));
  }

  function finishCore(pid, p, cmd) {
    if (phase() !== 'R3') return fail('WRONG_PHASE', 'the core is pulled in R3');
    const r = confirmHold(pid, KIND_CORE, cmd, 'three seconds of continuous core hold required');
    if (r.err) return r.err;
    const f = S.boss.fall;
    if (!f || f.resolved || f.id !== r.ch.typeId || S.vt >= f.endAt) return fail('WINDOW_CLOSED', 'the fall has ended');
    if (!corePredicate(pid, r.ch)) {
      cancelHold(pid, 'invalidated');
      return fail('HOLD_INTERRUPTED', 'the core hold was interrupted');
    }
    if (!kit.rosterStatus().settled) return fail('ROSTER_UNSETTLED', 'wait for disconnected seats to be reconciled');
    const b = S.boss;
    f.resolved = true;
    b.fall = null;
    b.words += 1;
    for (const c of holdsOfKind(KIND_CORE)) cancelHold(c.playerId, c.playerId === pid ? 'core-complete' : 'core-taken');
    for (const w of holdsOfKind(KIND_WATCH)) cancelHold(w.playerId, 'word-removed');
    for (const a of S.attacks.filter((x) => x.sourceId === 'mech')) dropAttack(a, 'mech-disabled');
    if (b.words >= MECH_WORDS) {
      b.coreRemoved = true;
      b.state = 'DISABLED';
      b.pending = null;
      S.round.refillAt = S.vt + SIEGE_REFILL_MS; // the drones besiege the anchor
      log('core-removed', { pullerId: pid, strikerId: f.strikerId, words: b.words });
    } else {
      b.state = 'UP';
      mechRises();
      S.round.refillAt = S.vt + R3_REFILL_MS;
      log('word-removed', { pullerId: pid, strikerId: f.strikerId, words: b.words, wordsTotal: MECH_WORDS });
    }
    return ok({ completed: true, coreRemoved: b.coreRemoved, words: b.words });
  }

  function startDefuse(pid, p, cmd) {
    if (phase() !== 'R3') return fail('WRONG_PHASE', 'the anchor is held in R3');
    if (S.boss.defeated) return fail('ALREADY_COMPLETED', 'the mech is already defused');
    if (!S.boss.coreRemoved) return fail('CORE_NOT_REMOVED', 'pull the core word first');
    if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
    if (p.nodeId !== ANCHOR_NODE) return fail('WRONG_NODE', `move to ${ANCHOR_NODE} to hold the anchor`);
    let watching = null;
    if (cmd.watchTargetId !== undefined) {
      if (typeof cmd.watchTargetId !== 'string' || cmd.watchTargetId === pid || !player(cmd.watchTargetId)) return fail('INVALID_TARGET', 'name another player to watch');
      watching = cmd.watchTargetId;
    }
    const r = newHold(pid, KIND_DEFUSE, ANCHOR_NODE, DEFUSE_MS, null, watching);
    if (r.err) return r.err;
    dropAttacksAimedAt(pid, 'target-holding');
    log('defuse-started', { holderId: pid });
    return ok(kit.holdResult(r.ch, { watchTargetId: watching }));
  }

  // Identity-independent requirement: every living connected seat except at most one (min 2) must hold the anchor together.
  // It reads only public state, so the reply never depends on who the traitor is.
  const livingConnected = () => kit.livingSeats().filter((x) => x.connected);
  const requiredHolders = (living) => Math.max(DEFUSE_MIN_HOLDERS, living - 1);
  function agedDefuse(id) {
    const h = S.holds.get(id);
    return Boolean(h) && h.kind === KIND_DEFUSE && h.stopGeneration === S.stopGeneration && S.vt < h.leaseExpiresAt &&
      S.vt - h.startedAt >= DEFUSE_MS && defusePredicate(id);
  }

  function finishDefuse(pid, p, cmd) {
    if (phase() !== 'R3') return fail('WRONG_PHASE', 'the anchor is held in R3');
    const r = confirmHold(pid, KIND_DEFUSE, cmd, 'five seconds of continuous anchor hold required');
    if (r.err) return r.err;
    if (!defusePredicate(pid)) {
      cancelHold(pid, 'invalidated');
      return fail('HOLD_INTERRUPTED', 'the anchor hold was interrupted');
    }
    if (!kit.rosterStatus().settled) return fail('ROSTER_UNSETTLED', 'wait for disconnected seats to be reconciled');
    const living = livingConnected();
    if (living.length < DEFUSE_MIN_HOLDERS) return fail('DEFUSE_NEEDS_PARTY', 'too few survivors to hold the anchor together');
    const aged = living.filter((x) => agedDefuse(x.id)).length;
    if (aged < requiredHolders(living.length)) return fail('DEFUSE_INCOMPLETE', 'nearly every surviving player must hold the anchor together');
    S.boss.defeated = true;
    for (const h of holdsOfKind(KIND_DEFUSE)) cancelHold(h.playerId, 'defuse-complete');
    log('mech-defused', { holders: aged });
    return ok({ completed: true, outcome: DEFUSED_OUTCOME });
  }

  // True when a live watch hold (or a defuse hold carrying watchTargetId) names `targetId`. The 1-hop range is NOT re-checked here:
  // a watch whose named seat walked out of range is already gone (breakRangedWatches, every tick and every command), so a
  // second check was dead code (r2 P2-2). Test: 'a watch the named seat walked out of range catches nothing'.
  function watchedBy(targetId) {
    if (!player(targetId)) return false;
    return Array.from(S.holds.values()).some((c) => (c.kind === KIND_WATCH || c.kind === KIND_DEFUSE) && c.typeId === targetId &&
      c.stopGeneration === S.stopGeneration && S.vt < c.leaseExpiresAt && able(player(c.playerId)));
  }

  function sabotage(pid, p, cmd) {
    if (phase() !== 'R3') return fail('WRONG_PHASE', 'sabotage happens in R3');
    if (typeof cmd.kind !== 'string' || !SABOTAGE_KINDS.includes(cmd.kind)) return fail('INVALID_COMMAND', 'kind must be core or anchor');
    // Everyone who is not the live, unspent traitor gets ONE generic answer, so probing reveals nothing.
    if (pid !== S.traitorId || S.traitor.exposed || S.traitor.sabotage || S.boss.defeated) return fail('SABOTAGE_UNAVAILABLE', 'nothing to sabotage');
    if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
    const siteNode = cmd.kind === 'core' ? CORE_NODE : ANCHOR_NODE;
    const victims = holdsOfKind(cmd.kind === 'core' ? KIND_CORE : KIND_DEFUSE).filter((c) => c.playerId !== pid);
    if (!victims.length) return fail('NOTHING_TO_SABOTAGE', 'no live hold to sabotage');
    if (hops(p.nodeId, siteNode) > HIT_RANGE_HOPS) return fail('NOT_NEAR_SITE', `get within one hop of ${siteNode}`);
    if (watchedBy(pid)) {
      S.traitor.sabotage = { kind: cmd.kind, outcome: 'caught', at: S.vt };
      S.traitor.exposed = true;
      log('traitor-exposed', { traitorId: pid, cause: 'caught' });
      return ok({ sabotaged: false, caught: true });
    }
    S.traitor.sabotage = { kind: cmd.kind, outcome: 'cut', at: S.vt };
    if (cmd.kind === 'core' && fallActive()) S.boss.fall.uncounted = true; // this window's expiry is not a recovery
    for (const c of kit.holdEntriesByPriority().map((e) => e[1]).filter((c) => victims.includes(c))) cancelHold(c.playerId, 'sabotaged');
    log(cmd.kind === 'core' ? 'core-sabotaged' : 'anchor-sabotaged', {});
    return ok({ sabotaged: true, kind: cmd.kind });
  }

  // Validate the target first (a fallen mech is MECH_DOWN whatever the cooldown), then the cooldown, then apply.
  function strikeTarget(pid, p, cmd) {
    if (!PLAY.includes(phase())) return fail('WRONG_PHASE', 'strikes happen during a round');
    if (typeof cmd.targetId !== 'string' || !cmd.targetId.trim()) return fail('INVALID_COMMAND', 'targetId required');
    const weapon = cmd.weapon === undefined ? 'sword' : cmd.weapon;
    if (typeof weapon !== 'string' || !WEAPON_DAMAGE.has(weapon)) return fail('INVALID_COMMAND', 'weapon must be sword or punch');
    if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
    const tid = cmd.targetId.trim();
    const e = tid === 'mech' ? null : enemyById(tid);
    const bad = tid === 'mech' ? mechStrikeError(p) : (!e ? fail('UNKNOWN_TARGET', 'no such target')
      : e.dead ? fail('TARGET_DEAD', 'that target is already dead')
        : hops(p.nodeId, e.nodeId) > HIT_RANGE_HOPS ? fail('OUT_OF_RANGE', 'too far from the target') : null);
    if (bad) return bad;
    if (S.vt - (S.strikeAt[pid] === undefined ? -Infinity : S.strikeAt[pid]) < STRIKE_COOLDOWN_MS) return fail('COOLDOWN', 'strike is cooling down');
    S.strikeAt[pid] = S.vt;
    const amount = force(S, WEAPON_DAMAGE.get(weapon));
    return tid === 'mech' ? strikeMech(pid, amount) : strikeEnemy(pid, e, amount);
  }

  function strikeEnemy(pid, e, amount) {
    e.hp = Math.max(0, e.hp - amount);
    log('enemy-struck', { playerId: pid, targetId: e.id, damage: amount, dead: e.hp === 0 });
    if (e.hp === 0) killEnemy(e);
    return ok({ targetId: e.id, damage: amount, dead: e.dead, remainingHealth: e.hp });
  }

  function mechStrikeError(p) {
    if (!S.boss.present) return fail('NOT_IN_PLAY', 'the mech is not online');
    if (phase() === 'R2') return fail('MECH_INVULNERABLE', 'the mech cannot be hurt yet');
    if (S.boss.coreRemoved) return fail('MECH_DISABLED', 'the mech is already shut down');
    if (isFallen()) return fail('MECH_DOWN', 'the mech is already down');
    if (!ventOpen()) return fail('MECH_ARMORED', 'the plating is closed; wait for it to vent');
    if (hops(p.nodeId, S.boss.nodeId) > HIT_RANGE_HOPS) return fail('OUT_OF_RANGE', 'too far from the mech');
    return null;
  }

  function strikeMech(pid, amount) {
    const r = applyBossDamage(pid, amount);
    log('mech-struck', { playerId: pid, damage: amount, fell: r.fell });
    return ok({ targetId: 'mech', damage: amount, fell: r.fell, windowDamage: r.windowDamage });
  }

  function runSidestep(pid) {
    if (!PLAY.includes(phase())) return fail('WRONG_PHASE', 'sidestep during a round');
    if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
    const aimed = S.attacks.filter((a) => a.targetId === pid);
    if (!aimed.length) return fail('NO_CHARGE', 'no telegraphed attack is aimed at you');
    const inWindow = aimed.filter((a) => a.hitAt - S.vt <= SIDESTEP_WINDOW_MS);
    if (!inWindow.length) return fail('SIDESTEP_TOO_EARLY', 'sidestep in the last 500 ms before impact');
    for (const a of inWindow) {
      removeAttack(a);
      log('attack-resolved', { id: a.id, kind: a.kind, sourceId: a.sourceId, targetId: pid, outcome: 'dodged' });
    }
    return ok({ dodged: inWindow.length });
  }

  function startRevive(pid, p, cmd) {
    if (!PLAY.includes(phase())) return fail('WRONG_PHASE', 'no revives outside a round');
    const target = typeof cmd.targetId === 'string' ? player(cmd.targetId) : null;
    if (!target || !target.downed) return fail('NOT_DOWNED', 'target is not down');
    if (!target.connected) return fail('NOT_CONNECTED', 'target player is not connected');
    if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
    if (hops(p.nodeId, target.nodeId) > HIT_RANGE_HOPS) return fail('WRONG_NODE', 'reach the downed player first');
    S.revives.push({ reviverId: pid, targetId: target.id, startedAt: S.vt, completeAt: S.vt + REVIVE_MS, gen: S.stopGeneration });
    log('revive-started', { reviverId: pid, targetId: target.id, completeAt: S.vt + REVIVE_MS });
    return ok({ completeAt: S.vt + REVIVE_MS });
  }

  function movePlayer(pid, p, cmd) {
    const ph = phase();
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
    cancelRevivesOf(pid, 'bearer-moved');
    p.nodeId = target.id;
    log('player-moved', { playerId: pid, nodeId: target.id });
    return ok({ nodeId: target.id });
  }

  function runCommand(pid, cmd) {
    const p = player(pid);
    const ph = phase();
    const isHost = pid === S.host;
    const needUp = () => (p.downed ? fail('PLAYER_DOWNED', 'you are down') : null);
    const hold = () => {
      if (S.holds.has(pid) && typeof cmd.channelId !== 'string') return fail('INVALID_COMMAND', 'channelId required');
      return null;
    };

    switch (cmd.type) {
      case 'allStop': return doAllStop(pid);
      case 'resume': return kit.resume(pid);
      case 'trackingState': return setTrackingState(pid, cmd.state);
      case 'begin': {
        if (!isHost) return fail('NOT_HOST', 'only the host can begin');
        if (ph !== 'LOBBY') return fail('WRONG_PHASE', `cannot begin from ${ph}`);
        if (S.players.size === 1) return fail('IMPOSSIBLE_SOLO', `this haunt needs ${MIN_PLAYERS}+ players`);
        if (S.players.size < MIN_PLAYERS) return fail('NOT_ENOUGH_PLAYERS', `need ${MIN_PLAYERS} players`);
        if (playersSorted().some((x) => !x.connected)) return fail('SEATS_NOT_CONNECTED', 'every reserved seat must be connected');
        const layout = kit.validateLayout(S.graph);
        if (!layout.ok) return layout;
        const ids = playersSorted().map((x) => x.id);
        S.traitorId = ids[createMulberry32(S.opts.seed, S.opts.matchNonce).int(ids.length)];
        kit.plog('traitor-assigned', { traitorId: S.traitorId });
        S.camp = CAMP.createCampaign(DEFINITION_ID, 'PROGRESSIVE', {
          runId: `mech-${S.opts.roomId}-${S.opts.seed}`,
          hostActorId: S.host,
          layoutId: S.opts.roomId,
          partyAtStart: ids,
          seed: S.opts.seed,
          now: S.real,
        });
        log('begin', { scenarioId: SCENARIO_ID, players: S.players.size, bossHpMax: BOSS_HP });
        return ok({ phase: phase(), bossHpMax: BOSS_HP, minPlayers: MIN_PLAYERS, soloNotice: soloNotice(), traitorLayer: true });
      }
      case 'start': {
        if (!isHost) return fail('NOT_HOST', 'only the host can start the haunt');
        if (ph !== 'PREP') return fail('WRONG_PHASE', `cannot start from ${ph}`);
        if (playersSorted().some((x) => !x.connected)) return fail('SEATS_NOT_CONNECTED', 'every reserved seat must be connected');
        S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep.PREP, { ready: true }, S.real);
        kit.syncPhase();
        log('start', {});
        return ok({ phase: phase() });
      }
      case 'skipBreather': return kit.skipBreather(pid);
      case 'move': { const d = needUp(); return d || movePlayer(pid, p, cmd); }
      case 'strike': { const d = needUp(); return d || strikeTarget(pid, p, cmd); }
      case 'sidestep': { const d = needUp(); return d || runSidestep(pid); }
      case 'beginWatch': { const d = needUp(); return d || startWatch(pid, p, cmd); }
      case 'beginCore': { const d = needUp(); return d || startCore(pid, p); }
      case 'finishCore': { const d = needUp(); return d || finishCore(pid, p, cmd); }
      case 'beginDefuse': { const d = needUp(); return d || startDefuse(pid, p, cmd); }
      case 'finishDefuse': { const d = needUp(); return d || finishDefuse(pid, p, cmd); }
      case 'sabotage': { const d = needUp(); return d || sabotage(pid, p, cmd); }
      case 'holdAck': { const d = needUp() || hold(); return d || kit.holdAck(pid, cmd); }
      case 'cancel': { const d = hold(); return d || kit.cancelCommand(pid, cmd); }
      case 'revive': { const d = needUp(); return d || startRevive(pid, p, cmd); }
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
    const res = kit.dispatch(pid, cmd, real);
    if (res && cmd && typeof cmd.commandId === 'string' && res.commandId === undefined) return Object.assign({ commandId: cmd.commandId }, res);
    return res;
  }

  // ------------------------------------------------------------ roster / connection / seat expiry
  const soloNotice = () => `impossible solo: needs ${MIN_PLAYERS}+ players`;

  function newSeat() {
    return { nodeId: SPAWN_NODE, hp: PLAYER_HP, sanity: PLAYER_SANITY };
  }

  function afterJoin(id) {
    return { playerId: id, nodeId: SPAWN_NODE, impossibleSolo: true };
  }

  function onSeatDisconnect(p) {
    for (const r of S.revives.filter((x) => x.targetId === p.id)) log('revive-cancelled', { reviverId: r.reviverId, targetId: p.id, reason: 'target-disconnected' });
    S.revives = S.revives.filter((r) => r.targetId !== p.id);
    dropAttacksAimedAt(p.id, 'target-down');
  }

  // Cleanup for ONE expiring seat. NEVER judges here: the kit deletes the seat, promotes the host once and judges once.
  function releaseSeat(p) {
    const pid = p.id;
    if (pid === S.traitorId && !S.traitor.fled && phase() !== 'LOBBY' && phase() !== 'PREP') {
      S.traitor.fled = true;
      S.traitor.exposed = true;
      log('traitor-fled', { traitorId: pid });
    }
    cancelHold(pid, 'seat-expired');
    S.revives = S.revives.filter((r) => r.reviverId !== pid && r.targetId !== pid);
    dropAttacksAimedAt(pid, 'seat-expired');
  }

  function rebuildLobby(plan) {
    S = build(Object.assign({}, S.opts, {
      matchNonce: freshNonce(S.opts.matchNonce, plan.resetN),
      startAt: plan.startAt,
    }));
  }

  const expireSeat = (pid, real) => expireSeats([pid], real);

  // ------------------------------------------------------------ snapshot (public allowlist; self view in `you`)
  const { getLog, getRecentLog } = kit;

  function bossView() {
    const b = S.boss;
    const f = fallActive() ? b.fall : null;
    return {
      id: 'mech',
      species: 'combat-mech',
      present: b.present,
      nodeId: b.present ? b.nodeId : null,
      state: !b.present ? 'ABSENT' : b.state,
      fallen: b.present && b.state === 'FALLEN',
      disabled: b.present && b.state === 'DISABLED',
      invulnerable: b.present && phase() !== 'R3',
      hp: b.hp,
      maxHp: b.maxHp,
      strikerId: f ? f.strikerId : null,
      stunners: f ? f.stunners.slice() : [],
      suppressionRemainingMs: f ? Math.max(0, f.endAt - S.vt) : 0,
      armored: b.present && phase() === 'R3' && b.state === 'UP' && !ventOpen(),
      ventInMs: b.present && b.state === 'UP' && phase() === 'R3' && b.vent.len > 0 ? (ventPhase() < 0 ? b.vent.from - S.vt : ventOpen() ? 0 : b.vent.every - ventPhase()) : null,
      ventRemainingMs: b.present && b.state === 'UP' && phase() === 'R3' && ventOpen() ? b.vent.len - ventPhase() : 0,
      wordsRemoved: b.words,
      wordsTotal: MECH_WORDS,
      suppressionThreshold: SUPPRESS_DAMAGE,
      recoveries: b.recoveries,
      maxRecoveries: MAX_RECOVERIES,
      tell: b.pending ? { code: b.pending.code, targetId: b.pending.targetId, targetNodeId: b.pending.targetNode, hitInMs: Math.max(0, b.pending.resolveAt - S.vt) } : null,
      outcome: b.outcome,
    };
  }

  function coreView() {
    const f = fallActive() ? S.boss.fall : null;
    const hs = holdsOfKind(KIND_CORE).sort((a, b) => a.startedAt - b.startedAt || cmpStr(a.playerId, b.playerId));
    const ch = hs[0] || null;
    return {
      nodeId: CORE_NODE,
      durationMs: CORE_MS,
      active: Boolean(ch),
      pullerId: ch ? ch.playerId : null,
      pullerIds: hs.map((c) => c.playerId).sort(),
      progressMs: ch ? Math.min(CORE_MS, Math.max(0, S.vt - ch.startedAt)) : 0,
      wordsRemoved: S.boss.words,
      wordsTotal: MECH_WORDS,
      windowRemainingMs: f ? Math.max(0, f.endAt - S.vt) : 0,
      removed: S.boss.coreRemoved,
      watchLive: hasWatch(null),
    };
  }

  function defuseView() {
    const holders = holdsOfKind(KIND_DEFUSE).sort((a, b) => cmpStr(a.playerId, b.playerId))
      .map((c) => ({ id: c.playerId, heldMs: Math.min(DEFUSE_MS, Math.max(0, S.vt - c.startedAt)) }));
    return { nodeId: ANCHOR_NODE, durationMs: DEFUSE_MS, open: S.boss.coreRemoved && !S.boss.defeated, holders };
  }

  function getSnapshot(pid, opts) {
    const ph = phase();
    const me = pid ? player(pid) : null;
    const myHold = me ? S.holds.get(me.id) || null : null;
    const myRevive = me ? S.revives.find((r) => r.reviverId === me.id) || null : null;
    const players = playersSorted().map((p) => ({
      id: p.id, name: p.name, nodeId: p.nodeId, connected: p.connected, downed: p.downed,
      ...(opts && opts.director === true ? { trackingState: p.trackingState } : {}),
    }));
    const nodes = Array.from(S.graph.values()).map((n) => ({
      id: n.id, label: n.label, tags: n.tags.slice(), forbidden: n.forbidden, connections: n.connections.slice(),
    }));
    const enemies = liveEnemies().map((e) => ({ id: e.id, kind: e.kind, nodeId: e.nodeId, health: e.hp, maxHealth: e.maxHp, alive: true }));
    const watches = Array.from(S.holds.values()).filter((c) => c.kind === KIND_WATCH || (c.kind === KIND_DEFUSE && c.typeId))
      .sort((a, b) => cmpStr(a.playerId, b.playerId)).map((c) => ({ watcherId: c.playerId, targetId: c.typeId, via: c.kind === KIND_WATCH ? 'watch' : 'defuse' }));
    const final = ph === 'COMPLETE' || ph === 'FAILED';
    const snap = {
      type: 'snapshot',
      scenarioId: SCENARIO_ID,
      at: S.vt,
      stopGeneration: S.stopGeneration,
      round: { id: 'MECH', scenarioId: SCENARIO_ID, state: ph, complete: TERMINAL.includes(ph) && ph !== 'STOPPED' },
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
        hold: myHold ? kit.holdView(myHold) : null,
        revive: myRevive ? { targetId: myRevive.targetId, remainingMs: Math.max(0, myRevive.completeAt - S.vt) } : null,
        traitor: me.id === S.traitorId ? { sabotageLeft: S.traitor.sabotage ? 0 : SABOTAGE_CHARGES, exposed: S.traitor.exposed } : null,
      } : null,
      players,
      nodes,
      creature: { species: 'combat-mech', nodeId: S.boss.present ? S.boss.nodeId : null, frozen: S.stopped || S.hostPaused || !isPlay() || isFallen() },
      haunt: {
        scenarioId: SCENARIO_ID,
        phase: ph,
        host: S.host,
        hostPaused: S.hostPaused,
        pauseReason: S.hostPaused ? 'host-disconnected' : null,
        minPlayers: MIN_PLAYERS,
        partyN: partyN(),
        soloHard: false,
        impossibleSolo: true,
        soloNotice: soloNotice(),
        traitorLayer: true,
        traitor: { exposed: S.traitor.exposed, exposedId: S.traitor.exposed ? S.traitorId : null, fled: S.traitor.fled },
        mech: bossView(),
        core: coreView(),
        watches,
        defuse: defuseView(),
        enemies,
        spawnSerial: S.serialN,
        tells: S.attacks.map((a) => ({ id: a.id, kind: a.kind, sourceId: a.sourceId, targetId: a.targetId, hitInMs: Math.max(0, a.hitAt - S.vt) })),
        revives: S.revives.map((r) => ({ reviverId: r.reviverId, targetId: r.targetId, remainingMs: Math.max(0, r.completeAt - S.vt) })),
        wave: ph === 'R2' ? { index: S.round.wave, total: 2 } : null,
        roundRemainingMs: S.round.deadlineAt === null ? null : Math.max(0, S.round.deadlineAt - S.vt),
        breather: ph.startsWith('BREATHER') ? { remainingMs: Math.max(0, BREATHER_MS - S.breatherElapsed) } : null,
        debrief: final ? { traitorId: S.traitorId, sabotage: S.traitor.sabotage ? { kind: S.traitor.sabotage.kind, outcome: S.traitor.sabotage.outcome } : null } : null,
        recentEvents: getRecentLog(12),
      },
    };
    if (opts && opts.director === true) {
      snap.director = { privateLog: clone(S.privateLog), traitorId: S.traitorId, sabotage: clone(S.traitor), fall: clone(S.boss.fall), hitWindow: clone(S.boss.hitWindow) };
    }
    return snap;
  }

  // ------------------------------------------------------------ checkpoint / restore
  // SERVER-PRIVATE full state (carries matchNonce and the traitor). Deep-cloned: a checkpoint never changes while the engine runs.
  function checkpoint() {
    return clone(Object.assign({ v: 1, scenarioId: SCENARIO_ID, opts: S.opts }, kit.checkpointCore(), {
      traitorId: S.traitorId,
      traitor: S.traitor,
      enemies: S.enemies,
      serialN: S.serialN,
      spawnCursor: S.spawnCursor,
      attacks: S.attacks,
      atkN: S.atkN,
      boss: S.boss,
      round: S.round,
      revives: S.revives,
      strikeAt: S.strikeAt,
    }));
  }

  function restore(cp, realNow) {
    const c = clone(typeof cp === 'string' ? JSON.parse(cp) : cp);
    S = build(c.opts);
    kit.restoreCore(c, () => ({ connected: true, goneMs: 0, downed: false, ...newSeat() }), realNow);
    S.traitorId = c.traitorId === undefined ? null : c.traitorId;
    S.traitor = Object.assign({ exposed: false, fled: false, sabotage: null }, c.traitor || {});
    S.enemies = c.enemies || [];
    S.serialN = c.serialN || 0;
    S.spawnCursor = c.spawnCursor || 0;
    S.attacks = c.attacks || [];
    S.atkN = c.atkN || 0;
    S.boss = Object.assign({}, S.boss, c.boss || {});
    const pending = S.boss.pending;
    if (phase() === 'FAILED' || phase() === 'COMPLETE') {
      S.attacks = [];
      S.boss.pending = null;
    } else if (pending && pending.kind === 'slam' && !S.attacks.some((a) => a.id === pending.atkId)) S.boss.pending = null;
    S.round = Object.assign({}, S.round, c.round || {});
    S.revives = c.revives || [];
    S.strikeAt = c.strikeAt || {};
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
  createMechHaunt,
  createHaunt: createMechHaunt,
  SCENARIO_ID,
  DEFINITION_ID,
  DEFUSED_OUTCOME,
  RECOVERED_X3_OUTCOME,
  PARTY_WIPED_OUTCOME,
  INSUFFICIENT_ROSTER_OUTCOME,
  ROUND_TIME_UP_OUTCOME,
  CORE_NODE,
  WATCH_NODE,
  ANCHOR_NODE,
  MECH_NODE,
  SPAWN_NODE,
  SPAWN_CYCLE,
  MIN_PLAYERS,
  CORE_MS,
  DEFUSE_MS,
  DEFUSE_MIN_HOLDERS,
  MIN_DISTINCT_STUNNERS,
  SABOTAGE_CHARGES,
  SABOTAGE_KINDS,
  BOSS_HP,
  BOSS_DAMAGE,
  SUPPRESS_DAMAGE,
  SUPPRESS_WINDOW_MS,
  SUPPRESSED_DURATION_MS,
  RECOVERY_HP_FRACTION,
  MAX_RECOVERIES,
  MECH_CYCLE_MS,
  MECH_ANNOUNCE_AT_MS,
  MECH_TELL_MS,
  MECH_WORDS,
  R3_FIRST_BEAT_MS,
  VENT_MS,
  VENT_FIRST_MS,
  VENT_EVERY_MS,
  ENRAGE_STEP_MS,
  MIN_CYCLE_MS,
  SIEGE_REFILL_MS,
  SIEGE_MAX,
  FALL_RESUME_FLOOR_MS,
  ENEMY_STAGGER_MS,
  DRONE_HP,
  DRONE_DAMAGE,
  ENEMY_MOVE_MS,
  ENEMY_ATTACK_FIRST_MS,
  ENEMY_ATTACK_EVERY_MS,
  ENEMY_TELL_MS,
  SIDESTEP_WINDOW_MS,
  STRIKE_COOLDOWN_MS,
  R3_REFILL_MS,
  ROUND_LIMIT_MS,
  PLAYER_HP,
  PLAYER_SANITY,
  REVIVE_MS,
  REVIVE_HP,
  HIT_RANGE_HOPS,
  TRACKING_IMMUNITY_DELAY_MS,
  HOLD_LEASE_MS,
  BREATHER_MS,
  DISCONNECT_GRACE_MS,
  MAX_PLAYERS,
  MAX_CATCHUP_MS,
  KIND_CORE,
  KIND_WATCH,
  KIND_DEFUSE,
  WEAPON_DAMAGE,
};
