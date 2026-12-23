'use strict';

/*
 * The Flood full-haunt authoritative loop director (H8-03.high-water, "boss is a timer").
 *
 * There is no monster. In R3 the house takes on water on a hidden schedule; every living player must stand in the high room
 * (BFS-farthest playable node from `hall`) and its seal (Health 50, 2 s hold to seal/re-seal) must be up before the clock runs
 * out. One player, the Watchman, is told each rise 5 s early on their own phone. Distinct from H4-03 Drowned: no salt, pour,
 * relic, body, stun or R3 swarm.
 *
 * Source: C:/haunt-work/wave13/specs/H8-03-the-flood.md (fiction, slug, ids) and reviewed/H8-03-the-flood.md (binding rules:
 * everything from section 2 on, plus the shared replacement text). Tags: SOURCE = number printed in the source; DESIGN DRAFT =
 * chosen by the reviewed text; LOCKED = owner lock.
 *
 * Pure and clock-injected (`advanceTo(realMs)`), seeded and deterministic (no Math.random, no wall clock). The haunt kit
 * (haunt-kit.js) owns the clock, phases, ALL-STOP, seats, holds, command envelope/replay, judgement gate and checkpoint core.
 *
 * Flow: LOBBY -> begin -> PREP -> start -> R1 (3 swarm) -> BREATHER_1 -> R2 (2 waves of 2 + a flood rehearsal) -> BREATHER_2
 *       -> R3 (rise + seal against a clock) -> COMPLETE | FAILED | STOPPED.
 *
 * Privacy: the ONLY secret is the exact impact time + surge target of the next rise (plus the not-yet-flooded order inside a
 * BFS ring). It lives in S.r3 / S.rehearsal / S.warn (server-private), reaches exactly one `you.warning` (the Watchman's, or
 * every seated phone once the Watchman is down/expired), and is never in a public snapshot, public log, error or event.
 */

const { buildGraph } = require('./engine.js');
const fixture = require('./fixture.js');
const CAMP = require('../minotaur-scene/sandbox/content/campaign-lifecycle.cjs');
const { soak, force } = require('./haunt-shop.js');
const {
  createHauntKit, createMulberry32, freshNonce, normalizeNonce, validateLayout, floorMs, clone, fail, ok,
  PLAY, MOVING, TERMINAL,
  HOLD_LEASE_MS, BREATHER_MS, DISCONNECT_GRACE_MS, MAX_PLAYERS, MAX_CATCHUP_MS,
} = require('./haunt-kit.js');

const SCENARIO_ID = 'H8-03.high-water'; // SOURCE: FIN/extra-haunts.cjs:6
const DEFINITION_ID = 'campaign.tribute-is-due.draft';
const SEAL_KIND = 'flood-seal';
const HOME_NODE = 'hall';

// Outcome codes.
const SEALED_OUTCOME = 'FLOOD_HIGH_ROOM_SEALED';
const TIME_UP_OUTCOME = 'FLOOD_TIME_UP';
const PARTY_WIPED_OUTCOME = 'PARTY_WIPED';
const INSUFFICIENT_ROSTER_OUTCOME = 'INSUFFICIENT_ROSTER';
const ROUND_TIME_UP_OUTCOME = 'ROUND_TIME_UP';
const HAUNT_STOPPED_OUTCOME = 'HAUNT_STOPPED'; // reserved: only an explicit outer-session abort (never ALL-STOP or host loss)
const HOST_LOST_OUTCOME = 'HOST_LOST'; // reserved: same

const MIN_PLAYERS = 1; // SOURCE: slice minPlayers 1 (extra-haunts.cjs:14)
const MULTI_MIN_RETAINED = 2; // DESIGN DRAFT (reviewed): two retained humans for multiplayer
const INVENTORY_CAPACITY = 2; // default Demon bag
// DESIGN DRAFT: portable supplies only. They never gate the seal or introduce a PREP quota.
const SUPPLY_NODES = [HOME_NODE, HOME_NODE, 'hall-fork'];

// LOCKED owner values. The Flood has no body, so boss HP is vestigial (reported by `begin` for host parity only).
const BOSS_HP_PARTY = 200;
const BOSS_HP_SOLO = 100;
const PLAYER_HP = 100;
const PLAYER_SANITY = 100;
const REVIVE_MS = 3000; // LOCKED
const REVIVE_HP = 50; // LOCKED
const REVIVE_SANITY = 0; // LOCKED ("to 50 HP and 0 Sanity")
const STRIKE_DAMAGE = 20; // base sword strike
const STRIKE_COOLDOWN_MS = 1000;
const STRIKE_RANGE_HOPS = 1;
const SWARM_HEALTH = 20; // LOCKED swarm
const SWARM_DAMAGE = 10; // LOCKED swarm
const R1_SWARM_COUNT = 3; // DESIGN DRAFT (reviewed)
const R2_WAVES = 2; // DESIGN DRAFT (reviewed)
const SWARM_PER_WAVE = 2;
const SPAWN_ORDER = ['corner-a', 'corner-b', 'spine']; // shared rule: repeating, blocked nodes skipped
const ENEMY_MOVE_EVERY_MS = 4000; // shared rule
const ENEMY_ATTACK_EVERY_MS = 6000; // shared rule (first check at spawn + 6000)
const TELEGRAPH_MS = 1000; // shared rule
const SIDESTEP_WINDOW_MS = 500; // shared rule: one sidestep in the last 500 ms before impact
const ROUND_TIME_LIMIT_MS = 300000; // DESIGN DRAFT anti-stall backstop for R1/R2
const TRACKING_IMMUNITY_DELAY_MS = 2500; // shared rule (Demon tracking protection)

const WATER_HP = 8; // DESIGN DRAFT: a water hit costs 8 HP ...
const WATER_SANITY = 6; // ... and 6 Sanity
const WATER_TICK_MS = 3000; // each flooded node ticks at flood time + 3000 and every 3000 after
const SEAL_MAX_HP = 50; // SOURCE DRAFT: barricade Health 50
const SEAL_RISE_DAMAGE = 10; // SOURCE DRAFT: 10 damage per rise
const SEAL_HOLD_MS = 2000; // SOURCE: 2 s hold
const R3_TIMER_MULTI_MS = 180000; // SOURCE DRAFT (L02:358)
const R3_TIMER_SOLO_MS = 240000; // SOURCE DRAFT (L02:364)
const RISE_SLOT_MS = 20000; // DESIGN DRAFT: rise i lands in slot (i-1) * 20000 ...
const RISE_MIN_OFFSET_MS = 10000; // ... at a private uniform integer offset 10000..19000 into the slot
const RISE_MAX_OFFSET_MS = 19000;
const RISES_MULTI = 9;
const RISES_SOLO = 12;
const WARNING_LEAD_MS = 5000; // SOURCE: flood-rise-warning.json leadMs
const REHEARSAL_MIN_MS = 8000; // R2 rehearsal rise delay, uniform integer 8000..12000
const REHEARSAL_MAX_MS = 12000;

// Independent private RNG streams (the pick never depends on a player answer; see stream()).
const TAG_REHEARSAL = 0x464c0001;
const TAG_RISE_TIME = 0x464c0002;
const TAG_RISE_SURGE = 0x464c0003;
const TAG_EXPANSION = 0x464c0004;

const FREEZE_REASONS = new Set(['all-stop', 'host-disconnected', 'host-expired']); // a freeze keeps outstanding attacks

const byOrd = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const pad = (v, w) => String(v).padStart(w, '0');

// ------------------------------------------------------------ layout (authoritative undirected playable graph)
function buildLayout(rawGraph) {
  const graph = buildGraph(rawGraph);
  for (const node of rawGraph) if (node.forbidden === true) graph.get(node.id.trim()).forbidden = true;
  const validation = validateLayout(graph);
  if (!validation.ok) return { graph, validation, highRoom: null };
  const playable = validation.playable.sort(byOrd);
  const isPlayable = new Set(playable);
  // buildGraph already symmetrises and sorts the edges; remove every forbidden shortcut.
  const nbr = new Map(playable.map((id) => [id, graph.get(id).connections.filter((n) => isPlayable.has(n))]));
  const dist = new Map();
  for (const a of playable) {
    const d = new Map([[a, 0]]);
    const q = [a];
    for (let i = 0; i < q.length; i += 1) {
      for (const n of nbr.get(q[i])) if (!d.has(n)) { d.set(n, d.get(q[i]) + 1); q.push(n); }
    }
    dist.set(a, d);
  }
  // Maximum BFS depth from hall, ties by ascending ordinal node id. Never hard-coded.
  const highRoom = Array.from(dist.get(HOME_NODE)).sort((a, b) => b[1] - a[1] || byOrd(a[0], b[0]))[0][0];
  return { graph, validation, playable, nbr, dist, highRoom };
}

function createFloodHaunt(options = {}) {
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
      checkProgress,
      validateChannels,
      cancelChannels: cancelChannelExtras,
      cancelPlayerChannels: cancelRevivesOf,
      isChannelling: (pid) => S.revives.some((r) => r.reviverId === pid),
      onResume: () => kit.retelegraph(S.attacks, () => TELEGRAPH_MS),
      onPhaseEnter: enterPhase,
      onConnectionChanged: onSeatConnection,
      onSeatStateChanged,
      onRosterReconciled,
      releaseSeat,
      rebuildLobby,
      newPlayer: newSeat,
      afterJoin: (id) => ({ playerId: id, nodeId: HOME_NODE, soloHard: soloHard() }),
    },
  });
  const {
    phase, isPlay, log, plog, player, playersSorted, livingSeats,
    holdOf, isBusy, newHold, holdResult, cancelHold, expireHolds,
    advanceTo, doAllStop, forceAllStop, addPlayer, setConnected, setTrackingState, expireSeats,
  } = kit;

  // ------------------------------------------------------------ build / state
  function build(opts) {
    const seed = (Number.isInteger(opts.seed) ? opts.seed : 0) >>> 0;
    const matchNonce = opts.matchNonce !== undefined ? normalizeNonce(opts.matchNonce) : 0;
    const startAt = Number.isFinite(opts.startAt) ? Math.floor(opts.startAt) : 0;
    const savedOpts = {
      roomId: opts.roomId || 'minotaur-room-a',
      seed,
      matchNonce,
      startAt,
      pauseOnHostDisconnect: opts.pauseOnHostDisconnect !== false,
      trackingImmunityDelayMs: floorMs(opts.trackingImmunityDelayMs, TRACKING_IMMUNITY_DELAY_MS),
    };
    if (opts.graph) savedOpts.graph = clone(opts.graph);
    const layout = buildLayout(opts.graph || fixture.config().graph);

    const D = DEFINITION_ID;
    const done = (e) => e.complete === true;
    const failPred = (e) => e.failed === true;
    return {
      opts: savedOpts,
      layout,
      real: startAt,
      lastReal: startAt,
      vt: 0,
      host: null,
      players: new Map(),
      items: new Map(SUPPLY_NODES.map((nodeId, index) => {
        const id = `sandbag-${index + 1}`;
        return [id, { id, typeId: 'SANDBAG', nodeId, state: 'STAGED', carriedBy: null }];
      })),
      camp: null,
      preStopCamp: null,
      solo: false, // locked at begin
      partyN: 0,
      outcome: null,
      roundStartVt: 0,
      enemies: [],
      enemyN: 0,
      spawnCursor: 0,
      waves: null, // R2 only: { spawned, total }
      attacks: [],
      atkN: 0,
      revives: [],
      strikeAt: new Map(),
      watchman: { id: null },
      warn: { current: null }, // PRIVATE: the open warning (routing state)
      warnSeq: new Map(), // PRIVATE: per-viewer delivery counters
      flood: { nodes: [] }, // public: [{ nodeId, floodedAt, nextTickAt }]
      rehearsal: null, // PRIVATE until impact
      r3: null, // PRIVATE until impact: schedule, surge targets, expansion order
      holds: new Map(),
      holdN: 0,
      breatherElapsed: 0,
      stopped: false,
      stopGeneration: 0,
      stoppedAt: null,
      stoppedBy: null,
      hostPaused: false,
      pauseOnHostDisconnect: savedOpts.pauseOnHostDisconnect,
      trackingImmunityDelayMs: savedOpts.trackingImmunityDelayMs,
      seen: new Map(),
      log: [],
      privateLog: [],
      rep: {
        PREP: CAMP.createPhaseReporter(D, 'PREP', (e) => e.ready === true),
        R1: CAMP.createPhaseReporter(D, 'R1', done),
        R2: CAMP.createPhaseReporter(D, 'R2', done),
        R3: CAMP.createPhaseReporter(D, 'R3', done),
        fail: {
          R1: CAMP.createPhaseReporter(D, 'R1', failPred),
          R2: CAMP.createPhaseReporter(D, 'R2', failPred),
          R3: CAMP.createPhaseReporter(D, 'R3', failPred),
        },
      },
    };
  }

  // ------------------------------------------------------------ helpers
  const L = () => S.layout;
  const hops = (a, b) => {
    const d = L().dist.get(a);
    return d && d.has(b) ? d.get(b) : Infinity;
  };
  const soloHard = () => (S.camp ? S.solo : S.players.size <= 1);
  const requiredLiving = () => (soloHard() ? 1 : MULTI_MIN_RETAINED);
  const deadlineMs = () => (soloHard() ? R3_TIMER_SOLO_MS : R3_TIMER_MULTI_MS);
  const risesTotal = () => (soloHard() ? RISES_SOLO : RISES_MULTI);
  const nonHighNodes = () => L().playable.filter((id) => id !== L().highRoom);
  // Independent private stream: depends only on (seed, matchNonce, tag), never on a player's answer or the roster.
  const stream = (tag) => createMulberry32(S.opts.seed, (S.opts.matchNonce ^ tag) | 0);
  const able = (p) => p.connected && !p.downed && p.trackingState === 'tracking';
  const damageable = (p) => p.connected && !p.downed && !p.trackingImmune;
  const seatedIds = () => playersSorted().map((p) => p.id);
  const enemyById = (id) => S.enemies.find((e) => e.id === id) || null;
  const arrived = (p) => able(p) && p.nodeId === L().highRoom;

  function newSeat() {
    return { nodeId: HOME_NODE, hp: PLAYER_HP, sanity: PLAYER_SANITY };
  }

  // ------------------------------------------------------------ warning routing (the one secret)
  const bumpSeq = (pid) => S.warnSeq.set(pid, (S.warnSeq.get(pid) || 0) + 1);
  const watchmanAvailable = () => {
    const p = S.watchman.id ? player(S.watchman.id) : null;
    return Boolean(p) && !p.downed; // a downed or expired Watchman is unavailable; a merely disconnected one is not
  };

  function openWarning(kind, ordinal, target, impactAt) {
    const shared = !watchmanAvailable();
    S.warn.current = { phase: kind, ordinal, target, openedAt: S.vt, impactAt, shared };
    if (shared) for (const id of seatedIds()) bumpSeq(id);
    else bumpSeq(S.watchman.id);
    plog('warning-opened', { phase: kind, ordinal, target, shared, impactAt });
  }

  // Watchman downed/expired mid-warning: the existing warning goes to every other seated phone now, with remaining time only.
  function promoteWarning() {
    const w = S.warn.current;
    if (!w || w.shared) return;
    w.shared = true;
    for (const id of seatedIds()) if (id !== S.watchman.id) bumpSeq(id);
    plog('warning-promoted', { phase: w.phase, ordinal: w.ordinal, impactAt: w.impactAt });
  }

  // ------------------------------------------------------------ flood: nodes, water hits, rises
  function floodNode(nodeId) {
    if (S.flood.nodes.some((n) => n.nodeId === nodeId)) return;
    S.flood.nodes.push({ nodeId, floodedAt: S.vt, nextTickAt: S.vt + WATER_TICK_MS });
  }

  // One water hit per actor per timestamp (callers pass a Set). Sorted by id so the result never depends on insertion order.
  function applyWaterHits(hitIds) {
    for (const pid of Array.from(hitIds).sort(byOrd)) damage(pid, WATER_HP, WATER_SANITY, 'water');
  }

  function tickFloodedNodes(hits) {
    for (const n of S.flood.nodes) {
      if (n.nextTickAt > S.vt) continue;
      while (n.nextTickAt <= S.vt) n.nextTickAt += WATER_TICK_MS; // coalesced: never a backlog of hits
      for (const p of playersSorted()) if (p.nodeId === n.nodeId && damageable(p)) hits.add(p.id);
    }
  }

  function startRehearsal() {
    const rng = stream(TAG_REHEARSAL);
    // On a star all six rooms tie at depth one, including the dry high room.
    const ring = L().nbr.get(HOME_NODE).filter((id) => id !== L().highRoom);
    const node = ring[rng.int(ring.length)];
    const delay = REHEARSAL_MIN_MS + rng.int(REHEARSAL_MAX_MS - REHEARSAL_MIN_MS + 1);
    S.rehearsal = { node, openAt: S.vt + delay - WARNING_LEAD_MS, impactAt: S.vt + delay, opened: false, done: false };
  }

  function buildR3() {
    const total = risesTotal();
    const tRng = stream(TAG_RISE_TIME);
    const sRng = stream(TAG_RISE_SURGE);
    const eRng = stream(TAG_EXPANSION);
    const others = nonHighNodes();
    const rises = [];
    for (let i = 0; i < total; i += 1) {
      rises.push({
        n: i + 1,
        impactAt: S.vt + i * RISE_SLOT_MS + RISE_MIN_OFFSET_MS + tRng.int(RISE_MAX_OFFSET_MS - RISE_MIN_OFFSET_MS + 1),
        surge: others[sRng.int(others.length)], // uniform with replacement over every non-high node
        opened: false,
        done: false,
      });
      rises[i].openAt = rises[i].impactAt - WARNING_LEAD_MS;
    }
    // Increasing BFS depth, private uniform shuffle (Fisher-Yates) inside each depth.
    const expansion = [];
    const depths = Array.from(new Set(others.map((id) => hops(HOME_NODE, id)))).sort((a, b) => a - b);
    for (const d of depths) {
      const ring = others.filter((id) => hops(HOME_NODE, id) === d);
      for (let i = ring.length - 1; i > 0; i -= 1) {
        const j = eRng.int(i + 1);
        [ring[i], ring[j]] = [ring[j], ring[i]];
      }
      expansion.push(...ring);
    }
    S.r3 = { startedAt: S.vt, deadline: S.vt + deadlineMs(), rises, expansion, cursor: 0, resolved: 0, sealHp: 0 };
  }

  const nextRise = () => (S.r3 ? S.r3.rises.find((r) => !r.done) || null : null);

  function stepWarnings() {
    const ph = phase();
    if (ph === 'R2' && S.rehearsal && !S.rehearsal.done) {
      const r = S.rehearsal;
      if (!r.opened && S.vt >= r.openAt) { r.opened = true; openWarning('R2', 1, r.node, r.impactAt); }
    } else if (ph === 'R3' && S.r3) {
      const r = nextRise();
      if (r && !r.opened && S.vt >= r.openAt) { r.opened = true; openWarning('R3', r.n, r.surge, r.impactAt); }
    }
  }

  // Impacts: the rehearsal flood (R2, node ticks only) or an R3 rise (next expansion node, seal damage, one surge hit).
  function stepImpacts(hits) {
    const ph = phase();
    if (ph === 'R2' && S.rehearsal && !S.rehearsal.done && S.vt >= S.rehearsal.impactAt) {
      const r = S.rehearsal;
      r.done = true;
      S.warn.current = null;
      floodNode(r.node);
      log('rise', { phase: 'R2', ordinal: 1, flooded: r.node, sound: 'water-rise' });
    } else if (ph === 'R3' && S.r3) {
      const r = nextRise();
      if (!r || S.vt < r.impactAt) return;
      r.done = true;
      S.r3.resolved += 1;
      S.warn.current = null;
      let flooded = null;
      if (S.r3.cursor < S.r3.expansion.length) { flooded = S.r3.expansion[S.r3.cursor]; S.r3.cursor += 1; floodNode(flooded); }
      S.r3.sealHp = Math.max(0, S.r3.sealHp - SEAL_RISE_DAMAGE); // an existing seal only: 0 stays 0
      log('rise', { phase: 'R3', ordinal: r.n, flooded, surge: r.surge, sealHp: S.r3.sealHp, sound: 'water-rise' });
      for (const p of playersSorted()) if (p.nodeId === r.surge && damageable(p)) hits.add(p.id);
    }
  }

  // ------------------------------------------------------------ damage / down / revive
  function damage(pid, hp, sanity, source) {
    const p = player(pid);
    if (!p || p.downed || !isPlay() || p.trackingImmune) return false;
    p.sanity = Math.max(0, p.sanity - sanity); // Sanity alone never downs and never interrupts a channel
    if (hp > 0) {
      p.hp = Math.max(0, p.hp - soak(p, hp));
      cancelPlayerChannels(pid, 'damaged'); // positive HP damage interrupts the actor's channel immediately
    }
    log('damage', { playerId: pid, source });
    if (p.hp === 0) kit.down(pid, { source });
    return true;
  }

  function onSeatStateChanged(p, info) {
    if (info.change === 'down') {
      for (const a of S.attacks.slice()) if (a.targetId === p.id) dropAttack(a, 'target-down');
      log('downed', { playerId: p.id, source: info.source });
    } else if (info.change === 'revive') {
      p.hp = REVIVE_HP;
      p.sanity = REVIVE_SANITY;
      log('revived', { playerId: p.id });
    } else if (info.lost) {
      log('tracking-lost', { playerId: p.id, state: info.state });
      if (S.trackingImmunityDelayMs === 0) activateDueTrackingImmunities();
    } else if (info.recovered) {
      log('tracking-recovered', { playerId: p.id });
    }
  }

  function completeRevives() {
    const due = S.revives.filter((r) => S.vt >= r.completeAt).sort((a, b) => a.completeAt - b.completeAt || byOrd(a.reviverId, b.reviverId));
    if (!due.length) return;
    S.revives = S.revives.filter((r) => !due.includes(r));
    for (const r of due) kit.revive(r.targetId);
  }

  // ------------------------------------------------------------ channels
  function cancelPlayerChannels(pid, reason) {
    cancelHold(pid, reason);
    cancelRevivesOf(pid, reason);
  }

  function cancelRevivesOf(pid, reason) {
    const gone = S.revives.filter((r) => r.reviverId === pid || r.targetId === pid);
    if (gone.length) {
      S.revives = S.revives.filter((r) => !gone.includes(r));
      for (const r of gone) log('revive-cancelled', { reviverId: r.reviverId, targetId: r.targetId, reason });
    }
  }

  function cancelChannels(reason) {
    kit.cancelAllHolds(reason);
    cancelChannelExtras(reason);
  }

  function cancelChannelExtras(reason) {
    for (const r of S.revives) log('revive-cancelled', { reviverId: r.reviverId, targetId: r.targetId, reason: reason || 'channels-cancelled' });
    S.revives = [];
    if (!FREEZE_REASONS.has(reason)) {
      if (S.attacks.length) log('attacks-cancelled', { reason: reason || 'channels-cancelled', count: S.attacks.length });
      S.attacks = [];
    }
    if (reason) log('channels-cancelled', { reason });
  }

  function validateChannels() {
    for (const [pid, ch] of kit.holdEntriesByPriority()) {
      const p = player(pid);
      const good = Boolean(p && p.connected && !p.downed && p.trackingState === 'tracking' && phase() === 'R3' &&
        ch.kind === SEAL_KIND && p.nodeId === ch.nodeId && ch.stopGeneration === S.stopGeneration);
      if (!good) cancelHold(pid, 'invalidated');
    }
    S.revives = S.revives.filter((r) => {
      const a = player(r.reviverId);
      const b = player(r.targetId);
      const good = Boolean(a && b && a.connected && !a.downed && a.trackingState === 'tracking' && b.downed && b.connected &&
        hops(a.nodeId, b.nodeId) <= 1 && PLAY.includes(phase()) && r.gen === S.stopGeneration);
      if (!good) log('revive-cancelled', { reviverId: r.reviverId, targetId: r.targetId, reason: 'invalidated' });
      return good;
    });
  }

  // ------------------------------------------------------------ swarm (R1 / R2)
  function spawnSwarm(count, wave) {
    for (let i = 0; i < count; i += 1) {
      const nodeId = SPAWN_ORDER[S.spawnCursor % SPAWN_ORDER.length];
      S.spawnCursor += 1;
      S.enemyN += 1;
      S.enemies.push({
        id: `swarm-${pad(S.enemyN, 2)}`, // public serial: independent of every private draw
        kind: 'swarm',
        wave,
        nodeId,
        health: SWARM_HEALTH,
        damage: SWARM_DAMAGE,
        alive: true,
        spawnedAt: S.vt,
        nextMoveAt: S.vt + ENEMY_MOVE_EVERY_MS,
        nextAttackAt: S.vt + ENEMY_ATTACK_EVERY_MS,
      });
    }
    log('swarm-spawned', { count, wave });
  }

  // Nearest able hero: shortest path distance, then node ordinal, then pid.
  function nearestAble(fromNode, maxHops) {
    let best = null;
    for (const p of playersSorted()) {
      if (!able(p)) continue;
      const d = hops(fromNode, p.nodeId);
      if (!(d <= maxHops)) continue;
      if (!best || d < best.d || (d === best.d && (byOrd(p.nodeId, best.p.nodeId) < 0 ||
        (p.nodeId === best.p.nodeId && byOrd(p.id, best.p.id) < 0)))) best = { p, d };
    }
    return best;
  }

  function nextHop(from, to) {
    const d = hops(from, to);
    return L().nbr.get(from).find((n) => hops(n, to) === d - 1) || from; // ordinal-first among the shortest paths
  }

  function beginAttack(e, target) {
    S.atkN += 1;
    const atk = { n: S.atkN, id: `atk-${S.atkN}`, enemyId: e.id, targetId: target.id, nodeId: target.nodeId, startedAt: S.vt, hitAt: S.vt + TELEGRAPH_MS, gen: S.stopGeneration };
    S.attacks.push(atk);
    log('attack-started', { id: atk.id, enemyId: e.id, targetId: target.id, nodeId: atk.nodeId, hitAt: atk.hitAt });
  }

  function dropAttack(a, reason) {
    const i = S.attacks.indexOf(a);
    if (i !== -1) S.attacks.splice(i, 1);
    log('attack-cancelled', { id: a.id, enemyId: a.enemyId, targetId: a.targetId, reason });
  }

  // Due telegraphs resolve BEFORE any movement in the step. A hit lands only if the locked target is still damageable at the
  // locked node and the enemy (alive) is still within 1 hop.
  function resolveDueAttacks() {
    for (const a of S.attacks.slice().sort((x, y) => x.hitAt - y.hitAt || x.n - y.n)) {
      if (a.hitAt > S.vt || !S.attacks.includes(a)) continue;
      const e = enemyById(a.enemyId);
      const p = player(a.targetId);
      if (a.gen !== S.stopGeneration) dropAttack(a, 'stop-generation');
      else if (!e || !e.alive) dropAttack(a, 'enemy-dead');
      else if (!p || !damageable(p)) dropAttack(a, 'target-unavailable');
      else {
        S.attacks.splice(S.attacks.indexOf(a), 1);
        const hit = p.nodeId === a.nodeId && hops(e.nodeId, a.nodeId) <= STRIKE_RANGE_HOPS;
        log('attack-resolved', { id: a.id, enemyId: e.id, targetId: p.id, outcome: hit ? 'hit' : 'missed' });
        if (hit) damage(p.id, e.damage, 0, 'swarm');
      }
      if (!PLAY.includes(phase())) return;
    }
  }

  function enemiesAct() {
    const ph = phase();
    if (ph !== 'R1' && ph !== 'R2') return;
    for (const e of S.enemies) {
      if (!e.alive) continue;
      if (e.nextMoveAt <= S.vt) {
        while (e.nextMoveAt <= S.vt) e.nextMoveAt += ENEMY_MOVE_EVERY_MS;
        if (!S.attacks.some((a) => a.enemyId === e.id)) {
          const t = nearestAble(e.nodeId, Infinity);
          if (t && t.d > 0) { e.nodeId = nextHop(e.nodeId, t.p.nodeId); log('enemy-moved', { enemyId: e.id, nodeId: e.nodeId }); }
        }
      }
      if (e.nextAttackAt <= S.vt) {
        while (e.nextAttackAt <= S.vt) e.nextAttackAt += ENEMY_ATTACK_EVERY_MS;
        if (!S.attacks.some((a) => a.enemyId === e.id)) {
          const t = nearestAble(e.nodeId, STRIKE_RANGE_HOPS);
          if (t) beginAttack(e, t.p);
        }
      }
    }
  }

  // ------------------------------------------------------------ rounds / progression
  function startRound() {
    S.roundStartVt = S.vt;
    S.enemies = [];
    S.attacks = [];
    S.revives = [];
    S.spawnCursor = 0;
    S.waves = null;
    S.rehearsal = null;
    S.r3 = null;
    S.warn.current = null;
    S.flood.nodes = [];
    S.strikeAt = new Map();
  }

  function announceWatchman() {
    const living = livingSeats();
    if (!living.length) return;
    // Seeded over sorted living seats only (public roster): never steered by an answer.
    const pick = createMulberry32(S.opts.seed, S.opts.matchNonce).int(living.length);
    S.watchman.id = living[pick].id;
    log('watchman-announced', { playerId: S.watchman.id });
  }

  function reportClear(round) {
    S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep[`R${round}`], { complete: true }, S.real);
    S.breatherElapsed = 0;
    cancelChannels('round-cleared');
    S.enemies = [];
    S.waves = null;
    S.rehearsal = null; // R2: drain + erase the pending warning and rehearsal counters
    S.warn.current = null;
    S.flood.nodes = [];
    S.strikeAt = new Map();
    // Heal for the breather, but logical nodes must still match the phones' physical locations.
    for (const p of playersSorted()) {
      p.hp = PLAYER_HP;
      p.sanity = PLAYER_SANITY;
      p.downed = false;
    }
    log('round-cleared', { round });
  }

  function enterPhase(nextPhase) {
    startRound();
    if (nextPhase === 'R1') {
      spawnSwarm(R1_SWARM_COUNT, 1);
      log('start', {});
      log('round-started', { round: 1 });
      log('ambient-water', {}); // unrelated to the secret schedule
    } else if (nextPhase === 'R2') {
      announceWatchman();
      S.waves = { spawned: 1, total: R2_WAVES };
      spawnSwarm(SWARM_PER_WAVE, 1);
      log('round-started', { round: 2 });
    } else if (nextPhase === 'R3') {
      buildR3();
      log('round-started', { round: 3 });
      log('finale-ready', { highRoom: L().highRoom, sealNode: L().highRoom, sealMaxHp: SEAL_MAX_HP, deadlineAt: S.r3.deadline, rises: S.r3.rises.length });
    }
  }

  function checkProgress() {
    const ph = phase();
    if (!kit.canScheduleActions()) return;
    if (ph === 'R1') {
      if (S.enemies.length && S.enemies.every((e) => !e.alive)) return reportClear(1);
    } else if (ph === 'R2' && S.waves) {
      if (S.waves.spawned < S.waves.total && S.enemies.every((e) => !e.alive)) {
        S.waves.spawned += 1;
        spawnSwarm(SWARM_PER_WAVE, S.waves.spawned);
        startRehearsal(); // wave two start: the secret neighbour and delay are drawn here
        log('wave-started', { wave: S.waves.spawned, total: S.waves.total });
      } else if (S.waves.spawned === S.waves.total && S.enemies.every((e) => !e.alive) && S.rehearsal && S.rehearsal.done) {
        return reportClear(2);
      }
    }
    // The kit runs this hook after the roster verdict, including a delayed expiry or reconnect.
    // Route outstanding warnings and choose new targets only for the surviving party.
    if (S.warn.current && !watchmanAvailable()) promoteWarning();
    stepWarnings();
    enemiesAct();
  }

  // ------------------------------------------------------------ verdicts
  function timeoutCode(ph) {
    if (ph === 'R3' && S.r3 && S.vt >= S.r3.deadline) return TIME_UP_OUTCOME;
    if ((ph === 'R1' || ph === 'R2') && S.vt >= S.roundStartVt + ROUND_TIME_LIMIT_MS) return ROUND_TIME_UP_OUTCOME;
    return null;
  }

  function failRun(code) {
    const ph = phase();
    if (!PLAY.includes(ph)) return;
    S.outcome = code;
    S.camp = CAMP.failCampaign(S.camp, S.rep.fail[ph], { failed: true, outcome: code }, S.real);
    cancelChannels('failed');
    S.warn.current = null;
    log('failed', { outcome: code });
  }

  function completeRun() {
    S.outcome = SEALED_OUTCOME;
    S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep.R3, { complete: true }, S.real);
    S.camp = CAMP.finishDebrief(S.camp, S.real);
    cancelChannels('complete');
    S.warn.current = null;
    log('complete', { outcome: SEALED_OUTCOME });
  }

  // Every living seat (retained, not downed, connected or inside the 60 s grace) must be connected, tracking and inside, the
  // seal must be up, and the living count must meet the minimum (1 solo, 2 multiplayer). Never true on an empty set.
  function winHolds(living) {
    if (!S.r3 || S.r3.sealHp <= 0 || living.length < requiredLiving()) return false;
    return living.every(arrived);
  }

  // THE verdict (reached only through kit.judge). Order: timeout, PARTY_WIPED, INSUFFICIENT_ROSTER, then the win. Roster-driven
  // verdicts wait while a seat is past the cutoff but not yet expired by the host batch.
  function judgeRun(ph) {
    const t = timeoutCode(ph);
    if (t) { failRun(t); return; }
    const living = livingSeats();
    if (!living.length) { failRun(PARTY_WIPED_OUTCOME); return; }
    if (!S.solo && S.players.size < MULTI_MIN_RETAINED) { failRun(INSUFFICIENT_ROSTER_OUTCOME); return; }
    if (ph === 'R3' && winHolds(living)) completeRun();
  }

  // ------------------------------------------------------------ tracking loss
  function activateDueTrackingImmunities() {
    for (const p of playersSorted()) {
      if (p.trackingState !== 'tracking' && !p.trackingImmune && p.trackingLostAtVt !== null &&
          S.vt - p.trackingLostAtVt >= S.trackingImmunityDelayMs) {
        p.trackingImmune = true;
        for (const a of S.attacks.slice()) if (a.targetId === p.id) dropAttack(a, 'target-tracking-immune');
        log('tracking-immunity-active', { playerId: p.id });
      }
    }
  }

  // ------------------------------------------------------------ clock
  function timers(scan) {
    const ph = phase();
    const { edge } = scan;
    // Pending roster changes can defer incoming actions. Keep their deadlines intact
    // without repeatedly draining a zero-time step while we wait for the host.
    const incoming = kit.canScheduleActions() ? edge : scan.future;
    for (const p of S.players.values()) {
      if (p.trackingState !== 'tracking' && !p.trackingImmune && p.trackingLostAtVt !== null) edge(p.trackingLostAtVt + S.trackingImmunityDelayMs);
    }
    for (const r of S.revives) edge(r.completeAt);
    for (const a of S.attacks) edge(a.hitAt);
    for (const n of S.flood.nodes) edge(n.nextTickAt);
    if (ph === 'R1' || ph === 'R2') {
      edge(S.roundStartVt + ROUND_TIME_LIMIT_MS);
      for (const e of S.enemies) if (e.alive) { incoming(e.nextMoveAt); incoming(e.nextAttackAt); }
    }
    if (ph === 'R2' && S.rehearsal && !S.rehearsal.done) {
      if (!S.rehearsal.opened) incoming(S.rehearsal.openAt);
      edge(S.rehearsal.impactAt);
    }
    if (ph === 'R3' && S.r3) {
      edge(S.r3.deadline);
      const r = nextRise();
      if (r) {
        if (!r.opened) incoming(r.openAt);
        edge(r.impactAt);
      }
    }
  }

  function advancePlayStep(dt) {
    kit.stepClock(dt);
    if (!PLAY.includes(phase())) return;
    const t = timeoutCode(phase());
    if (t) { failRun(t); return; } // the phase timeout comes first at a tie
    expireHolds();
    activateDueTrackingImmunities();
    // All hits at one instant land before revives. Judge only after the whole timestamp settles.
    kit.batch(() => {
      resolveDueAttacks();
      const hits = new Set(); // one water hit per actor per timestamp
      tickFloodedNodes(hits);
      stepImpacts(hits);
      applyWaterHits(hits);
      validateChannels();
      completeRevives();
    });
  }

  // ------------------------------------------------------------ commands
  function beginSeal(pid, p) {
    if (phase() !== 'R3') return fail('WRONG_PHASE', 'the seal is held in R3');
    if (S.r3.resolved < 1) return fail('SEAL_NOT_OPEN', 'the water has not risen yet');
    if (p.nodeId !== L().highRoom) return fail('NOT_AT_SEAL', `move to ${L().highRoom} to seal it`);
    if (S.r3.sealHp >= SEAL_MAX_HP) return fail('SEAL_FULL', 'the seal is already whole');
    const active = kit.holdByKind(SEAL_KIND);
    if (active && active.playerId !== pid) return fail('SEAL_BUSY', 'another player is already sealing');
    const { ch, err } = newHold(pid, SEAL_KIND, L().highRoom, SEAL_HOLD_MS);
    if (err) return err;
    log('seal-started', { playerId: pid, nodeId: ch.nodeId, completeAt: ch.completeAt });
    return ok(holdResult(ch));
  }

  function finishSeal(pid, p, cmd) {
    if (phase() !== 'R3') return fail('WRONG_PHASE', 'the seal is held in R3');
    if (holdOf(pid) && (typeof cmd.channelId !== 'string' || !cmd.channelId)) return fail('INVALID_COMMAND', 'channelId required');
    const r = kit.requireHold(pid, SEAL_KIND, cmd, '2 seconds of continuous seal hold required');
    if (r.err) return r.err;
    if (p.nodeId !== r.ch.nodeId || p.nodeId !== L().highRoom) { cancelHold(pid, 'invalidated'); return fail('HOLD_INTERRUPTED', 'the seal hold was interrupted'); }
    S.holds.delete(pid);
    S.r3.sealHp = SEAL_MAX_HP;
    log('seal-restored', { playerId: pid, sealHp: S.r3.sealHp });
    kit.judge();
    return ok({ completed: true, sealHp: S.r3.sealHp, nodeId: L().highRoom });
  }

  function strike(pid, p, cmd) {
    const ph = phase();
    if (typeof cmd.targetId !== 'string' || !cmd.targetId.trim()) return fail('INVALID_COMMAND', 'targetId required');
    if (ph !== 'R1' && ph !== 'R2') return fail('WRONG_PHASE', 'nothing to strike right now');
    if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'busy');
    if (S.vt - (S.strikeAt.has(pid) ? S.strikeAt.get(pid) : -Infinity) < STRIKE_COOLDOWN_MS) return fail('COOLDOWN', 'strike is cooling down');
    const e = enemyById(cmd.targetId.trim());
    if (!e) return fail('NOT_IN_WAVE', 'that target is not active in the current wave');
    if (!e.alive) return fail('TARGET_DEAD', 'that target is already dead');
    if (hops(p.nodeId, e.nodeId) > STRIKE_RANGE_HOPS) return fail('OUT_OF_RANGE', 'too far from the target');
    S.strikeAt.set(pid, S.vt);
    e.health = Math.max(0, e.health - force(S, STRIKE_DAMAGE)); // server-side damage only: any client amount is ignored
    if (e.health === 0) {
      e.alive = false;
      for (const a of S.attacks.filter((x) => x.enemyId === e.id)) dropAttack(a, 'enemy-dead');
    }
    log('enemy-struck', { playerId: pid, targetId: e.id, dead: !e.alive });
    return ok({ targetId: e.id, damage: force(S, STRIKE_DAMAGE), remainingHealth: e.health, dead: !e.alive });
  }

  function sidestep(pid) {
    if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'busy');
    const mine = S.attacks.filter((a) => a.targetId === pid && a.gen === S.stopGeneration);
    if (!mine.length) return fail('NO_CHARGE', 'no telegraphed attack is aimed at you');
    const soon = mine.filter((a) => a.hitAt - S.vt <= SIDESTEP_WINDOW_MS);
    if (!soon.length) return fail('TOO_EARLY', 'wait for the last 500 ms of the tell');
    for (const a of soon) {
      S.attacks.splice(S.attacks.indexOf(a), 1);
      log('attack-resolved', { id: a.id, enemyId: a.enemyId, targetId: pid, outcome: 'evaded' });
    }
    return ok({ evaded: soon.length });
  }

  function startRevive(pid, p, cmd) {
    if (!PLAY.includes(phase())) return fail('WRONG_PHASE', 'no revives outside a round');
    const target = typeof cmd.targetId === 'string' ? player(cmd.targetId) : null;
    if (!target || target.id === pid || !target.downed) return fail('NOT_DOWNED', 'target is not down');
    if (!target.connected) return fail('NOT_CONNECTED', 'target player is not connected');
    if (hops(p.nodeId, target.nodeId) > 1) return fail('OUT_OF_RANGE', 'reach the downed player first');
    if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
    S.revives.push({ reviverId: pid, targetId: target.id, startedAt: S.vt, completeAt: S.vt + REVIVE_MS, gen: S.stopGeneration });
    log('revive-started', { reviverId: pid, targetId: target.id, completeAt: S.vt + REVIVE_MS });
    return ok({ completeAt: S.vt + REVIVE_MS, targetId: target.id });
  }

  function beginHaunt(pid) {
    if (pid !== S.host) return fail('NOT_HOST', 'only the host can begin');
    if (phase() !== 'LOBBY') return fail('WRONG_PHASE', `cannot begin from ${phase()}`);
    if (!L().validation.ok) return L().validation;
    const seats = playersSorted();
    if (!seats.length) return fail('NO_PLAYERS', 'no seats');
    if (seats.some((x) => !x.connected)) return fail('NOT_ALL_CONNECTED', 'every reserved seat must be connected');
    S.solo = seats.length === 1;
    S.partyN = seats.length;
    S.camp = CAMP.createCampaign(DEFINITION_ID, 'PROGRESSIVE', {
      runId: `flood-${S.opts.roomId}-${S.opts.seed}`,
      hostActorId: S.host,
      layoutId: S.opts.roomId,
      partyAtStart: seats.map((x) => x.id),
      seed: S.opts.seed,
      now: S.real,
    });
    const bossHpMax = S.solo ? BOSS_HP_SOLO : BOSS_HP_PARTY;
    log('begin', { scenarioId: SCENARIO_ID, players: S.partyN, solo: S.solo, highRoom: L().highRoom });
    return ok({ phase: phase(), bossHpMax, soloHard: S.solo, soloNotice: S.solo ? 'solo: hard' : null, highRoom: L().highRoom });
  }

  function startHaunt(pid) {
    if (pid !== S.host) return fail('NOT_HOST', 'only the host can start the haunt');
    if (phase() !== 'PREP') return fail('WRONG_PHASE', `cannot start from ${phase()}`);
    if (playersSorted().some((x) => !x.connected)) return fail('NOT_ALL_CONNECTED', 'every reserved seat must be connected');
    S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep.PREP, { ready: true }, S.real);
    kit.syncPhase();
    return ok({ phase: phase() });
  }

  function runCommand(pid, cmd) {
    const p = player(pid);
    const ph = phase();
    const needUp = () => (p.downed ? fail('PLAYER_DOWNED', 'you are down') : null);

    // A restored old-generation hold must not occupy the seal or the actor's
    // hands. Confirmations use the kit's own gate to return STALE_GENERATION.
    if (S.holds.size && cmd.type !== 'finishSeal' && cmd.type !== 'holdAck') expireHolds();

    switch (cmd.type) {
      case 'allStop': return doAllStop(pid);
      case 'resume': return kit.resume(pid);
      case 'trackingState': return setTrackingState(pid, cmd.state);
      case 'begin': return beginHaunt(pid);
      case 'start': return startHaunt(pid);
      case 'skipBreather': return kit.skipBreather(pid);
      case 'move': {
        const d = needUp(); if (d) return d;
        if (ph === 'LOBBY') return fail('NOT_STARTED', 'the host has not begun the haunt');
        if (TERMINAL.includes(ph)) return fail('HAUNT_OVER', `the haunt is ${ph}`);
        if (!MOVING.includes(ph)) return fail('WRONG_PHASE', `cannot move during ${ph}`);
        if (typeof cmd.toNodeId !== 'string' || !cmd.toNodeId.trim()) return fail('INVALID_COMMAND', 'toNodeId required');
        const to = cmd.toNodeId.trim();
        if (!S.layout.graph.get(to)) return fail('UNKNOWN_NODE', `node ${to} does not exist`);
        if (!L().nbr.has(to)) return fail('FORBIDDEN_NODE', `${to} is not playable`);
        if (!L().nbr.get(p.nodeId).includes(to)) return fail('NOT_ADJACENT', `${to} is not connected to ${p.nodeId}`);
        cancelHold(pid, 'bearer-moved'); // leaving an anchor interrupts the channel
        p.nodeId = to;
        log('player-moved', { playerId: pid, nodeId: to });
        if (ph === 'R3') kit.judge(); // the last arrival wins immediately
        return ok({ nodeId: to });
      }
      case 'pickupItem':
      case 'dropItem': {
        const d = needUp(); if (d) return d;
        const pickup = cmd.type === 'pickupItem';
        const guard = () => isBusy(pid) ? fail('ALREADY_CHANNELLING', 'busy') : null;
        const { item, err } = pickup ? kit.pickupItem(pid, cmd, { capacity: INVENTORY_CAPACITY, guard }) : kit.dropItem(pid, cmd, { guard });
        // Never disclose a remote location or another player's inventory through an item probe.
        if (err && ['UNKNOWN_ITEM', 'ITEM_NOT_STAGED', 'WRONG_NODE'].includes(err.error.code)) {
          return fail('ITEM_UNAVAILABLE', 'that item is not available here');
        }
        if (err) return err;
        plog(pickup ? 'item-picked-up' : 'item-dropped', { playerId: pid, itemId: item.id, nodeId: p.nodeId });
        return ok(pickup ? { itemId: item.id, typeId: item.typeId } : { itemId: item.id, nodeId: p.nodeId });
      }
      case 'beginSeal': {
        const d = needUp(); if (d) return d;
        return beginSeal(pid, p);
      }
      case 'finishSeal': {
        const d = needUp(); if (d) return d;
        return finishSeal(pid, p, cmd);
      }
      case 'holdAck': {
        const d = needUp(); if (d) return d;
        if (holdOf(pid) && (typeof cmd.channelId !== 'string' || !cmd.channelId)) return fail('INVALID_COMMAND', 'channelId required');
        return kit.holdAck(pid, cmd);
      }
      case 'cancel': {
        if (holdOf(pid) && (typeof cmd.channelId !== 'string' || !cmd.channelId)) return fail('INVALID_COMMAND', 'channelId required');
        return kit.cancelCommand(pid, cmd);
      }
      case 'strike': {
        const d = needUp(); if (d) return d;
        return strike(pid, p, cmd);
      }
      case 'sidestep': {
        const d = needUp(); if (d) return d;
        if (!PLAY.includes(ph)) return fail('WRONG_PHASE', 'nothing to sidestep');
        return sidestep(pid);
      }
      case 'revive': {
        const d = needUp(); if (d) return d;
        return startRevive(pid, p, cmd);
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

  // Every result (success, error, replay) carries the sender's own commandId back.
  function dispatch(pid, cmd, real) {
    const res = kit.dispatch(pid, cmd, real);
    return cmd && typeof cmd.commandId === 'string' ? Object.assign({}, res, { commandId: cmd.commandId }) : res;
  }

  // ------------------------------------------------------------ roster / seats
  function onSeatConnection({ playerId, connected, hostDrop }) {
    // A host drop FREEZES play: an attack aimed at the host survives the pause. Any other drop voids attacks aimed at them now.
    if (!connected && !hostDrop) for (const a of S.attacks.slice()) if (a.targetId === playerId) dropAttack(a, 'target-unavailable');
  }

  function releaseSeat(p) {
    cancelPlayerChannels(p.id, 'seat-expired');
    for (const a of S.attacks.slice()) if (a.targetId === p.id) dropAttack(a, 'seat-expired');
    S.strikeAt.delete(p.id);
  }

  // Only cleanup runs before the kit judges the final roster.
  function onRosterReconciled(ctx) {
    if (ctx.reason !== 'seats-removed') return;
    for (const id of ctx.removed) S.warnSeq.delete(id);
  }

  function rebuildLobby(plan) {
    S = build(Object.assign({}, S.opts, {
      startAt: plan.startAt,
      matchNonce: freshNonce(S.opts.matchNonce, plan.resetN),
    }));
  }
  const expireSeat = (pid, real) => expireSeats([pid], real);

  // ------------------------------------------------------------ snapshot (strict per-viewer privacy)
  function warningView(me) {
    const w = S.warn.current;
    const authorized = Boolean(w) && (w.shared || me.id === S.watchman.id);
    return {
      seq: S.warnSeq.get(me.id) || 0,
      rise: authorized ? {
        phase: w.phase,
        ordinal: w.ordinal,
        target: w.target,
        remainingMs: Math.max(0, w.impactAt - S.vt), // recomputed on every authorized snapshot
        shared: w.shared,
        text: `The water will surge through ${S.layout.graph.get(w.target).label}.`,
        haptic: true,
        audible: false,
      } : null,
    };
  }

  function floodView(ph, seal) {
    const living = livingSeats();
    const live = Boolean(S.camp) && PLAY.includes(ph);
    return {
      highRoom: S.camp ? L().highRoom : null,
      sealNode: S.camp ? L().highRoom : null,
      floodedNodes: S.flood.nodes.map((n) => ({ nodeId: n.nodeId, floodedAt: n.floodedAt })),
      sealHp: S.r3 ? S.r3.sealHp : 0,
      sealMaxHp: SEAL_MAX_HP,
      sealOpen: Boolean(S.r3) && S.r3.resolved >= 1 && ph === 'R3',
      risesResolved: S.r3 ? S.r3.resolved : 0,
      risesTotal: risesTotal(),
      deadlineRemainingMs: S.r3 && ph === 'R3' ? Math.max(0, S.r3.deadline - S.vt) : null,
      arrivals: live ? {
        inside: living.filter(arrived).length,
        living: living.length,
        required: requiredLiving(),
      } : null,
      repair: seal ? { holderId: seal.playerId, remainingMs: Math.max(0, seal.completeAt - S.vt), durationMs: SEAL_HOLD_MS } : null,
      watchman: S.watchman.id,
    };
  }

  function getSnapshot(pid, opts) {
    const ph = phase();
    const me = pid === null || pid === undefined ? null : player(pid);
    const pending = kit.holdByKind(SEAL_KIND);
    const seal = pending && pending.stopGeneration === S.stopGeneration ? pending : null;
    const myHold = me && seal && seal.playerId === me.id ? seal : null;
    const enemies = S.enemies.map((e) => ({ id: e.id, kind: e.kind, wave: e.wave, nodeId: e.nodeId, health: e.health, alive: e.alive }));
    const strikeTargets = [];
    if (me && !me.downed && (ph === 'R1' || ph === 'R2')) {
      for (const e of enemies) if (e.alive && hops(me.nodeId, e.nodeId) <= STRIKE_RANGE_HOPS) strikeTargets.push(e.id);
    }
    const roundOpen = ph === 'R1' || ph === 'R2';
    const snap = {
      type: 'snapshot',
      scenarioId: SCENARIO_ID,
      at: S.vt,
      stopGeneration: S.stopGeneration,
      round: { id: 'FLOOD', scenarioId: SCENARIO_ID, state: ph, complete: TERMINAL.includes(ph) && ph !== 'STOPPED' },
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
        role: me.id === S.watchman.id ? 'watchman' : null,
        inventory: kit.inventoryOf(me.id),
        nearbyItems: MOVING.includes(ph) ? Array.from(S.items.values()).filter((it) => it.state === 'STAGED' && it.nodeId === me.nodeId).map((it) => it.id).sort() : [],
        warning: warningView(me), // PRIVATE: the Watchman's (or, once shared, everyone's) rise warning
        hold: myHold ? kit.holdView(myHold) : null,
      } : null,
      // Public roster allowlist: identity, node, connectivity, down status, named public role. No meters, no tracking state.
      players: playersSorted().map((p) => ({
        id: p.id, name: p.name, nodeId: p.nodeId, connected: p.connected, downed: p.downed, role: p.id === S.watchman.id ? 'watchman' : null,
      })),
      nodes: Array.from(S.layout.graph.values()).map((n) => ({ id: n.id, label: n.label, tags: n.tags.slice(), forbidden: n.forbidden, connections: n.connections.slice() })),
      haunt: {
        scenarioId: SCENARIO_ID,
        phase: ph,
        host: S.host,
        hostPaused: S.hostPaused,
        pauseReason: S.hostPaused ? 'host-disconnected' : null,
        minPlayers: MIN_PLAYERS,
        soloHard: soloHard(),
        soloNotice: soloHard() ? 'solo: hard' : null,
        adaptations: { deadlineMs: deadlineMs(), requiredLiving: requiredLiving(), rises: risesTotal() },
        roundDeadlineMs: roundOpen ? ROUND_TIME_LIMIT_MS : null,
        roundRemainingMs: roundOpen ? Math.max(0, S.roundStartVt + ROUND_TIME_LIMIT_MS - S.vt) : null,
        outcome: S.outcome,
        flood: floodView(ph, seal),
        wave: ph === 'R2' && S.waves ? { index: S.waves.spawned, total: S.waves.total, remainingAlive: enemies.filter((e) => e.alive).length } : null,
        breather: ph.startsWith('BREATHER') ? { remainingMs: Math.max(0, BREATHER_MS - S.breatherElapsed) } : null,
        attacks: S.attacks.map((a) => ({ id: a.id, enemyId: a.enemyId, targetId: a.targetId, nodeId: a.nodeId, hitInMs: Math.max(0, a.hitAt - S.vt) })),
        enemies,
        strikeTargets,
        revives: S.revives.map((r) => ({ reviverId: r.reviverId, targetId: r.targetId, remainingMs: Math.max(0, r.completeAt - S.vt) })),
      },
    };
    if (opts && opts.director === true) {
      // Director/server view only: the schedule, the expansion order and the routing state. Never sent to a phone or the TV.
      snap.director = {
        watchman: S.watchman.id,
        warning: clone(S.warn.current),
        warnSeq: Array.from(S.warnSeq.entries()),
        rehearsal: clone(S.rehearsal),
        schedule: S.r3 ? S.r3.rises.map((r) => ({ n: r.n, impactAt: r.impactAt, surge: r.surge, done: r.done })) : null,
        expansion: S.r3 ? S.r3.expansion.slice() : null,
        privateLog: clone(S.privateLog),
      };
    }
    return snap;
  }

  // ------------------------------------------------------------ checkpoint / restore (server-private)
  function checkpoint() {
    return clone(Object.assign({ v: 1, scenarioId: SCENARIO_ID, opts: S.opts }, kit.checkpointCore(), {
      items: Array.from(S.items.values()),
      solo: S.solo,
      partyN: S.partyN,
      outcome: S.outcome,
      roundStartVt: S.roundStartVt,
      enemies: S.enemies,
      enemyN: S.enemyN,
      spawnCursor: S.spawnCursor,
      waves: S.waves,
      attacks: S.attacks,
      atkN: S.atkN,
      revives: S.revives,
      strikeAt: Array.from(S.strikeAt.entries()),
      watchman: S.watchman,
      warn: S.warn,
      warnSeq: Array.from(S.warnSeq.entries()),
      flood: S.flood,
      rehearsal: S.rehearsal,
      r3: S.r3,
    }));
  }

  // `realNow` (optional): a fresh real-time baseline, so the downtime between checkpoint and restore is not simulated.
  function restore(cp, realNow) {
    const c = clone(typeof cp === 'string' ? JSON.parse(cp) : cp);
    S = build(c.opts);
    kit.restoreCore(c, newSeat, realNow);
    if (c.items) S.items = new Map(c.items.map((it) => [it.id, it]));
    S.solo = Boolean(c.solo);
    S.partyN = c.partyN || 0;
    S.outcome = c.outcome || null;
    S.roundStartVt = c.roundStartVt || 0;
    S.enemies = c.enemies || [];
    S.enemyN = c.enemyN || 0;
    S.spawnCursor = c.spawnCursor || 0;
    S.waves = c.waves || null;
    S.attacks = c.attacks || [];
    S.atkN = c.atkN || 0;
    S.revives = c.revives || [];
    S.strikeAt = new Map(c.strikeAt || []);
    S.watchman = c.watchman || { id: null };
    S.warn = c.warn || { current: null };
    S.warnSeq = new Map(c.warnSeq || []);
    S.flood = c.flood || { nodes: [] };
    S.rehearsal = c.rehearsal || null;
    S.r3 = c.r3 || null;
    // Zero elapsed time does not run a play step. Drop lapsed leases before the
    // first snapshot, while retaining valid holds on the saved virtual clock.
    for (const [pid, ch] of kit.holdEntriesByPriority()) {
      if (!(ch.leaseExpiresAt > S.vt)) cancelHold(pid, 'lease-expired');
    }
    return api;
  }

  S = build(options);
  const api = {
    _live: () => S, // haunt-shop.js and haunt-bag.js only
    _drop: dropAttack,
    addPlayer,
    join: addPlayer,
    setConnected,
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
    restore: (cp, realNow) => restore(cp, realNow),
    reset: (opts) => { S = build(Object.assign({}, S.opts, opts || {})); return api; },
    getPhase: phase,
    phase,
    getLog: kit.getLog,
    getRecentLog: kit.getRecentLog,
    getNow: () => S.vt,
    getHost: () => S.host,
    getStopGeneration: () => S.stopGeneration,
    getCampaign: () => clone(S.camp),
    getGraph: () => S.layout.graph,
    getHighRoom: () => S.layout.highRoom,
    isHostPaused: () => S.hostPaused,
  };
  if (options.checkpoint) restore(options.checkpoint, options.startAt);
  return api;
}

module.exports = {
  createFloodHaunt,
  createHaunt: createFloodHaunt,
  SCENARIO_ID,
  DEFINITION_ID,
  SEAL_KIND,
  HOME_NODE,
  SEALED_OUTCOME,
  TIME_UP_OUTCOME,
  PARTY_WIPED_OUTCOME,
  INSUFFICIENT_ROSTER_OUTCOME,
  ROUND_TIME_UP_OUTCOME,
  HAUNT_STOPPED_OUTCOME,
  HOST_LOST_OUTCOME,
  MIN_PLAYERS,
  INVENTORY_CAPACITY,
  MULTI_MIN_RETAINED,
  BOSS_HP_PARTY,
  BOSS_HP_SOLO,
  PLAYER_HP,
  PLAYER_SANITY,
  REVIVE_MS,
  REVIVE_HP,
  REVIVE_SANITY,
  STRIKE_DAMAGE,
  STRIKE_COOLDOWN_MS,
  STRIKE_RANGE_HOPS,
  SWARM_HEALTH,
  SWARM_DAMAGE,
  R1_SWARM_COUNT,
  R2_WAVES,
  SWARM_PER_WAVE,
  SPAWN_ORDER,
  ENEMY_MOVE_EVERY_MS,
  ENEMY_ATTACK_EVERY_MS,
  TELEGRAPH_MS,
  SIDESTEP_WINDOW_MS,
  ROUND_TIME_LIMIT_MS,
  TRACKING_IMMUNITY_DELAY_MS,
  WATER_HP,
  WATER_SANITY,
  WATER_TICK_MS,
  SEAL_MAX_HP,
  SEAL_RISE_DAMAGE,
  SEAL_HOLD_MS,
  R3_TIMER_MULTI_MS,
  R3_TIMER_SOLO_MS,
  RISE_SLOT_MS,
  RISE_MIN_OFFSET_MS,
  RISE_MAX_OFFSET_MS,
  RISES_MULTI,
  RISES_SOLO,
  WARNING_LEAD_MS,
  REHEARSAL_MIN_MS,
  REHEARSAL_MAX_MS,
  HOLD_LEASE_MS,
  BREATHER_MS,
  DISCONNECT_GRACE_MS,
  MAX_PLAYERS,
  MAX_CATCHUP_MS,
};
