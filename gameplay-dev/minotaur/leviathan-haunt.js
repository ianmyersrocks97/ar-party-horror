'use strict';

/*
 * The Coil Closes full-haunt authoritative loop director (H7-01.three-seals, Leviathan serpent). Engine slug `leviathan`.
 * Built on haunt-kit.js exactly like guardian-haunt.js: the haunt owns state S, the kit owns the clock, phases, ALL-STOP, seats,
 * holds, command envelope/replay, judgement gate and checkpoint core.
 *
 * Binding spec: C:/haunt-work/wave14/specs/H7-01-leviathan.md (every number is tagged there: SOURCE / LOCKED / DESIGN DRAFT).
 *
 * Flow: LOBBY -> begin ("solo: hard" / duo / party declared here, before start) -> PREP -> start
 *   R1  three flood-spawn. Clear = all dead.
 *   R2  wave one: two flood-spawn. Wave two (immediately after wave one clears): two flood-spawn + a rehearsal coil crush that
 *       denies one anchor. Clear = four dead AND the denial cleared by a clear hold.
 *   R3  the serpent coils at spine. A hidden schedule crushes (denies) anchors; the party clears them and holds the seals.
 *       Multiplayer: K = min(N,3) anchors held SIMULTANEOUSLY for 5000 ms (overlap resets on any drop). Solo: three seals held
 *       one at a time, each latched, 300000 ms deadline. 50 damage in 5 s withdraws the serpent for 12 s; three recoveries lose.
 */

const { buildGraph } = require('./engine.js');
const fixture = require('./fixture.js');
const contract = require('../minotaur-scene/sandbox/contract.cjs');
const CAMP = require('../minotaur-scene/sandbox/content/campaign-lifecycle.cjs');
const CATALOG = require('../minotaur-scene/sandbox/content/catalog.cjs');
const { soak, force } = require('./haunt-shop.js');

const {
  createHauntKit, damageWindow, freshNonce, mixSeed32, normalizeNonce, floorMs, clone, fail, ok,
  PLAY, MOVING, TERMINAL,
  HOLD_LEASE_MS, BREATHER_MS, DISCONNECT_GRACE_MS, MAX_PLAYERS, MAX_CATCHUP_MS,
} = require('./haunt-kit.js');

const SCENARIO = (CATALOG.scenarios || []).find((s) => s.id === 'H7-01.three-seals');
const roleNode = (name, fallback) => (SCENARIO && SCENARIO.roles && SCENARIO.roles[name]) || fallback;

const SCENARIO_ID = 'H7-01.three-seals';
const DEFINITION_ID = 'campaign.tribute-is-due.draft';
const WIN_OUTCOME = 'LEVIATHAN_THREE_SEALS';
const COIL_CLOSED_OUTCOME = 'COIL_CLOSED';
const RECOVERED_X3_OUTCOME = 'LEVIATHAN_RECOVERED_X3';
const PARTY_WIPED_OUTCOME = 'PARTY_WIPED';
const INSUFFICIENT_ROSTER_OUTCOME = 'INSUFFICIENT_ROSTER';
const ROUND_TIME_UP_OUTCOME = 'ROUND_TIME_UP';

const ANCHOR_ROLES = ['seal-a', 'seal-b', 'seal-c'];
const ANCHORS = Object.freeze([roleNode('seal-a', 'hall-fork'), roleNode('seal-b', 'corner-b'), roleNode('seal-c', 'tribute-door')]); // SOURCE
const SEAL_MS = SCENARIO && Number.isInteger(SCENARIO.durationMs) ? SCENARIO.durationMs : 5000; // SOURCE: 5 s each
const CLEAR_MS = 2000; // DESIGN DRAFT: Kraken "clear denied node (2s)" precedent
const BOSS_NODE = 'spine'; // DESIGN DRAFT: adjacent to all three anchors
const SPAWN_NODE = 'hall';
const SPAWN_CYCLE = ['corner-a', 'corner-b', 'spine']; // DESIGN DRAFT (shared): repeating support spawn order
const MIN_PLAYERS = 1; // solo is "hard", not impossible

const BOSS_HP_PARTY = 200; // LOCKED
const BOSS_HP_SOLO = 100; // LOCKED
const BOSS_DAMAGE = 20; // LOCKED
const SUPPRESS_DAMAGE = 50; // LOCKED stun threshold: 50 damage ...
const SUPPRESS_WINDOW_MS = 5000; // ... in 5 s
const SUPPRESSED_DURATION_MS = 12000; // DESIGN DRAFT overseer ruling (includes the 2 s stun)
const MAX_RECOVERIES = 3; // overseer ruling: 3 recoveries lose
const BOSS_DODGE = 0.1; // DESIGN DRAFT: L02 R3 H7 "Dodge 10%"

const COIL_LIMIT_PARTY_MS = 180000; // DESIGN DRAFT (coil-close timer unspecified; flood 180/240 precedent)
const COIL_LIMIT_SOLO_MS = 300000; // DESIGN DRAFT: "sequential with a longer timer"
const ROUND_LIMIT_MS = 300000; // DESIGN DRAFT shared anti-stall backstop (R1, R2)
const CRUSH_TELL_MS = 3500; // DESIGN DRAFT (tell >= 1000 LOCKED)
const CRUSH_FIRST_MIN_MS = 1000; // DESIGN DRAFT: the first landing (+3500 ms tell) opens the seals
const CRUSH_FIRST_MAX_MS = 4000;
const CRUSH_NEXT_MIN_MS = 15000; // DESIGN DRAFT
const CRUSH_NEXT_MAX_MS = 25000;
const CRUSH_RETRY_MS = 5000; // DESIGN DRAFT: no eligible anchor / roster unsettled
const SEAL_OPEN_CLEARS = 5; // DESIGN DRAFT pacing (r1 P2-3): multiplayer seals open once this many crushed doors were CLEARED
const SOLO_STAGE_CLEARS = Object.freeze([4, 5, 6]); // DESIGN DRAFT: solo seal i (0-based) opens at this many cleared doors (sequential stages)
const LASH_EVERY_MS = 8000; // DESIGN DRAFT (Talos cycle precedent)
const LASH_TELL_MS = 1500;

const SWARM_HP = 20; // LOCKED swarm
const SWARM_DAMAGE = 10; // LOCKED swarm
const ENEMY_MOVE_MS = 4000; // DESIGN DRAFT (shared)
const ENEMY_ATTACK_FIRST_MS = 6000;
const ENEMY_ATTACK_EVERY_MS = 6000;
const ENEMY_STAGGER_MS = 900; // DESIGN DRAFT (r1 P2-1): per-spawn attack phase = ((serial-1) % SLOTS) * 900 from the PUBLIC spawn serial
const ENEMY_STAGGER_SLOTS = 6;
const ENEMY_TELL_MS = 1000; // LOCKED tells >= 1 s
const SIDESTEP_WINDOW_MS = 500;
const STRIKE_DAMAGE = 20; // LOCKED sword
const PUNCH_DAMAGE = 10; // LOCKED punch
const STRIKE_COOLDOWN_MS = 1000;
const R3_REFILL_MS = 30000;
const HIT_RANGE_HOPS = 1;

const PLAYER_HP = 100;
const PLAYER_SANITY = 100;
const REVIVE_MS = 3000;
const REVIVE_HP = 50;
const REVIVE_SANITY = 0; // LOCKED: +50 HP, 0 Sanity
const TRACKING_IMMUNITY_DELAY_MS = 2500;
const ITEM_CAPACITY = 2;

const KIND_SEAL = 'leviathan-seal';
const KIND_CLEAR = 'leviathan-clear';
const KEEP_ATTACKS_REASONS = new Set(['all-stop', 'host-disconnected']); // interrupted attacks are re-telegraphed on resume
const GENERIC_ITEM_ERRORS = new Set(['UNKNOWN_ITEM', 'ITEM_NOT_STAGED', 'WRONG_NODE', 'BAG_FULL', 'ITEM_NOT_CARRIED']);

// Independent counter-based hidden streams (never derived from player answers).
const SALT_TIME = 0x1badf00d | 0;
const SALT_TARGET = 0x2c0ffee1 | 0;
const SALT_DODGE = 0x3d0d9e11 | 0;

const cmpStr = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const numSuffix = (id) => Number(String(id).replace(/^\D+/, '')) || 0;

function createLeviathanHaunt(options = {}) {
  let S;

  const kit = createHauntKit({
    getState: () => S,
    homeNode: null, // positions carry over (overseer ruling): no logical teleport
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
      holdPriority: (ch) => (ch.kind === KIND_SEAL ? 1 : 0),
      isChannelling: (pid) => S.revives.some((r) => r.reviverId === pid),
      onResume: () => retelegraph(),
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
      solo: false,
      sealsReq: 3,
      sealed: [], // solo latch: anchors whose seal is complete
      items: new Map(),
      enemies: [],
      serialN: 0,
      spawnCursor: 0,
      attacks: [],
      atkN: 0,
      boss: {
        present: false, nodeId: BOSS_NODE, state: 'UP', hp: BOSS_HP_PARTY, maxHp: BOSS_HP_PARTY,
        recoveries: 0, nextLashAt: null, hitWindow: [], fall: null, fallN: 0, outcome: null,
      },
      // The hidden schedule lives here: nextAt, timeN and targetN never reach a public view.
      coil: { auto: false, nextAt: null, denied: null, timeN: 0, targetN: 0, crushes: 0, clears: 0 },
      round: { startedAt: 0, deadlineAt: null, wave: 0, refillAt: null, rehearsal: null },
      revives: [],
      strikeAt: {},
      dodgeN: 0,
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
  const soloHard = () => (S.camp ? S.solo : S.players.size <= 1);
  const partyN = () => (S.camp ? S.camp.partyAtStart.length : S.players.size);
  const sealsRequired = () => (S.camp ? S.sealsReq : (S.players.size <= 1 ? 3 : Math.min(S.players.size, 3)));
  const requiredHumans = () => (soloHard() ? 1 : sealsRequired());
  const bossMax = () => (soloHard() ? BOSS_HP_SOLO : BOSS_HP_PARTY);
  const coilLimit = () => (soloHard() ? COIL_LIMIT_SOLO_MS : COIL_LIMIT_PARTY_MS);
  const activeAnchors = () => (soloHard() ? ANCHORS.slice() : ANCHORS.slice(0, sealsRequired()));
  const able = (p) => Boolean(p) && !p.downed && p.connected && p.trackingState === 'tracking';
  const ablePlayers = () => playersSorted().filter(able);
  // r1 P2-2 (overseer ruling): a NEW lash/swarm tell may still pick a connected, living hero whose tracking loss is younger than
  // the anti-cheat delay (last known node), so a tracking blip on a public beat cannot skip an attack. After the delay: immune.
  const targetablePlayers = () => playersSorted().filter((p) => !p.downed && p.connected && !p.trackingImmune && !shielded(p.id));
  const clearsNeeded = () => (soloHard() ? SOLO_STAGE_CLEARS[Math.min(S.sealed.length, SOLO_STAGE_CLEARS.length - 1)] : SEAL_OPEN_CLEARS);
  const sealsOpen = () => S.coil.clears >= clearsNeeded();
  const shielded = (pid) => S.holds.has(pid); // a live hold is never a valid hostile target (overseer re-board lesson)
  const isFallen = () => S.boss.state === 'WITHDRAWN';
  const fallActive = () => Boolean(S.boss.fall) && !S.boss.fall.resolved;
  const bossUp = () => S.boss.present && S.boss.state === 'UP';
  const liveEnemies = () => S.enemies.filter((e) => !e.dead);
  const enemyById = (id) => S.enemies.find((e) => e.id === id) || null;
  const stream = (salt, n) => mixSeed32(mixSeed32(S.opts.seed, S.opts.matchNonce) ^ salt, n) / 4294967296;
  const intIn = (lo, hi, u) => lo + Math.floor(u * (hi - lo + 1));
  const crushAt = (nodeId) => S.attacks.some((a) => a.kind === 'coil-crush' && a.nodeId === nodeId);
  const crushPending = () => S.attacks.some((a) => a.kind === 'coil-crush');
  const sealHoldAt = (nodeId) => Array.from(S.holds.values()).find((c) => c.kind === KIND_SEAL && c.nodeId === nodeId) || null;
  const clearHoldFor = (nodeId) => Array.from(S.holds.values()).find((c) => c.kind === KIND_CLEAR && c.typeId === nodeId) || null;

  function neighbours(nodeId) {
    const n = S.graph.get(nodeId);
    return n ? n.connections.filter((c) => S.graph.get(c) && !S.graph.get(c).forbidden).slice().sort(cmpStr) : [];
  }

  // BFS distance map from a node over non-forbidden nodes (denial never blocks graph distance: enemies traverse it).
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
  const adjacent = (a, b) => neighbours(a).includes(b);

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

  // ------------------------------------------------------------ enemies (flood-spawn swarm)
  function spawnNode() {
    const node = SPAWN_CYCLE[S.spawnCursor % SPAWN_CYCLE.length];
    S.spawnCursor += 1;
    return node;
  }

  function spawnSwarm(count, wave) {
    for (let i = 0; i < count; i += 1) {
      S.serialN += 1;
      const e = {
        id: `flood-spawn-${S.serialN}`, serial: S.serialN, kind: 'flood-spawn', wave, nodeId: spawnNode(),
        hp: SWARM_HP, maxHp: SWARM_HP, damage: SWARM_DAMAGE, dead: false,
        nextMoveAt: S.vt + ENEMY_MOVE_MS,
        nextAttackAt: S.vt + ENEMY_ATTACK_FIRST_MS + ((S.serialN - 1) % ENEMY_STAGGER_SLOTS) * ENEMY_STAGGER_MS,
      };
      S.enemies.push(e);
      log('enemy-spawned', { enemyId: e.id, kind: e.kind, nodeId: e.nodeId });
    }
  }

  function killEnemy(e) {
    e.dead = true;
    e.hp = 0;
    for (const a of S.attacks.filter((x) => x.sourceId === e.id)) dropAttack(a, 'enemy-dead');
    log('enemy-died', { enemyId: e.id, kind: e.kind });
  }

  // ------------------------------------------------------------ attacks
  function beginAttack(a) {
    const atk = Object.assign({ id: `atk-${++S.atkN}`, startedAt: S.vt, gen: S.stopGeneration }, a);
    atk.hitAt = S.vt + atk.tellMs;
    S.attacks.push(atk);
    log('attack-started', { id: atk.id, kind: atk.kind, sourceId: atk.sourceId, targetId: atk.targetId, nodeId: atk.targetNode, hitAt: atk.hitAt });
    return atk;
  }

  function removeAttack(a) {
    const idx = S.attacks.indexOf(a);
    if (idx !== -1) S.attacks.splice(idx, 1);
  }

  // A crush telegraph that is dropped for any reason except a deliberate withdrawal is re-issued after a short retry.
  function crushDropped(reason) {
    if (S.coil.denied !== null) return;
    if (S.round.rehearsal === 'tell') S.round.rehearsal = 'pending';
    S.coil.nextAt = reason === 'leviathan-withdrew' ? null : S.vt + CRUSH_RETRY_MS;
  }

  function dropAttack(a, reason) {
    removeAttack(a);
    log('attack-cancelled', { id: a.id, kind: a.kind, sourceId: a.sourceId, targetId: a.targetId, reason });
    if (a.kind === 'coil-crush') crushDropped(reason);
  }

  function cancelAttacks(reason) {
    const crush = crushPending();
    if (S.attacks.length) log('attacks-cancelled', { reason, count: S.attacks.length });
    S.attacks = [];
    if (crush) crushDropped(reason);
  }

  function landCrush(a) {
    S.coil.denied = a.nodeId;
    S.coil.crushes += 1;
    if (S.round.rehearsal === 'tell') S.round.rehearsal = 'denied';
    log('node-crushed', { nodeId: a.nodeId });
    for (const p of playersSorted()) {
      if (p.nodeId === a.nodeId && p.connected && !p.downed && !shielded(p.id)) damage(p.id, BOSS_DAMAGE, 'coil-crush');
    }
  }

  function resolveAttack(a) {
    removeAttack(a);
    if (a.kind === 'coil-crush') {
      landCrush(a);
      log('attack-resolved', { id: a.id, kind: a.kind, sourceId: a.sourceId, targetId: null, outcome: 'landed' });
      return;
    }
    const isBoss = a.sourceId === 'leviathan';
    const src = isBoss ? null : enemyById(a.sourceId);
    if (isBoss ? !bossUp() : !src || src.dead) {
      log('attack-cancelled', { id: a.id, kind: a.kind, sourceId: a.sourceId, targetId: a.targetId, reason: 'source-gone' });
      return;
    }
    const t = player(a.targetId);
    const from = isBoss ? BOSS_NODE : src.nodeId;
    // Hit only if the locked target is still damageable at its locked node and in range.
    const stands = Boolean(t) && t.connected && !t.downed && !t.trackingImmune && t.nodeId === a.targetNode && hops(from, a.targetNode) <= HIT_RANGE_HOPS;
    if (stands && shielded(a.targetId)) {
      log('attack-resolved', { id: a.id, kind: a.kind, sourceId: a.sourceId, targetId: a.targetId, outcome: 'shielded' });
      return;
    }
    if (stands) damage(a.targetId, a.damage, a.kind);
    log('attack-resolved', { id: a.id, kind: a.kind, sourceId: a.sourceId, targetId: a.targetId, outcome: stands ? 'hit' : 'missed' });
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

  // ------------------------------------------------------------ coil: hidden crush schedule
  // Reasons the coil cannot schedule: not R3, not automatic, serpent withdrawn, a denial still standing.
  function scheduleCrush(lo, hi) {
    const c = S.coil;
    if (phase() !== 'R3' || !c.auto || !bossUp() || c.denied !== null) { c.nextAt = null; return; }
    c.timeN += 1;
    c.nextAt = S.vt + intIn(lo, hi, stream(SALT_TIME, c.timeN));
  }

  function startCrush() {
    const c = S.coil;
    const eligible = activeAnchors().filter((n) => c.denied !== n && !crushAt(n) && !S.sealed.includes(n) &&
      !Array.from(S.holds.values()).some((h) => h.nodeId === n)).sort(cmpStr);
    if (c.denied !== null || crushPending() || !eligible.length) {
      c.nextAt = S.vt + CRUSH_RETRY_MS;
      kit.plog('crush-skipped', { reason: eligible.length ? 'busy' : 'no-eligible-anchor' });
      return false;
    }
    c.targetN += 1;
    const node = eligible[Math.floor(stream(SALT_TARGET, c.targetN) * eligible.length)];
    c.nextAt = null;
    if (S.round.rehearsal === 'pending') S.round.rehearsal = 'tell';
    kit.plog('crush-chosen', { nodeId: node, targetN: c.targetN, eligible });
    log('roar', { scope: 'whole-house' });
    beginAttack({ kind: 'coil-crush', sourceId: 'leviathan', targetId: null, targetNode: node, nodeId: node, damage: BOSS_DAMAGE, tellMs: CRUSH_TELL_MS });
    return true;
  }

  function coilTick() {
    const c = S.coil;
    if (c.nextAt === null || S.vt < c.nextAt) return;
    const ph = phase();
    const live = (ph === 'R3' && c.auto && bossUp()) || (ph === 'R2' && S.round.rehearsal === 'pending');
    if (!live) { c.nextAt = null; return; }
    if (!kit.canScheduleActions()) { c.nextAt = S.vt + CRUSH_RETRY_MS; return; }
    startCrush();
  }

  function clearDenial(pid) {
    const node = S.coil.denied;
    S.coil.denied = null;
    log('node-cleared', { nodeId: node, playerId: pid });
    if (S.round.rehearsal === 'denied') S.round.rehearsal = 'done';
    else {
      S.coil.clears += 1;
      scheduleCrush(CRUSH_NEXT_MIN_MS, CRUSH_NEXT_MAX_MS);
    }
  }

  // ------------------------------------------------------------ the serpent
  function bossTick() {
    const b = S.boss;
    if (!bossUp() || b.nextLashAt === null || S.vt < b.nextLashAt) return;
    b.nextLashAt = S.vt + LASH_EVERY_MS;
    if (!kit.canScheduleActions() || S.attacks.some((a) => a.kind === 'leviathan-lash')) return;
    const hero = nearestHero(BOSS_NODE, targetablePlayers());
    if (hero && hero.dist <= HIT_RANGE_HOPS) {
      beginAttack({ kind: 'leviathan-lash', sourceId: 'leviathan', targetId: hero.p.id, targetNode: hero.p.nodeId, damage: BOSS_DAMAGE, tellMs: LASH_TELL_MS });
    }
  }

  function beginFall(pid, endAt) {
    const b = S.boss;
    b.fallN += 1;
    b.state = 'WITHDRAWN';
    b.fall = { id: `fall-${b.fallN}`, startAt: S.vt, endAt, strikerId: pid, resolved: false };
    b.nextLashAt = null;
    for (const a of S.attacks.filter((x) => x.sourceId === 'leviathan')) dropAttack(a, 'leviathan-withdrew');
    S.coil.nextAt = null;
    log('leviathan-withdrew', { strikerId: pid, durationMs: SUPPRESSED_DURATION_MS });
  }

  // The ONE place a withdrawal ends. Idempotent per fall: recovery fires exactly once.
  function recoverLeviathan(cause) {
    const b = S.boss;
    if (!b.fall || b.fall.resolved) return;
    b.fall.resolved = true;
    b.fall = null;
    b.state = 'UP';
    b.recoveries += 1;
    const window = { hits: b.hitWindow, suppressedUntil: S.vt, striker: null };
    damageWindow.recover(window, S.vt, b); // SETS hp to floor(50% of max)
    b.hitWindow = window.hits;
    b.nextLashAt = S.vt + LASH_EVERY_MS;
    if (S.coil.crushes === 0) scheduleCrush(CRUSH_FIRST_MIN_MS, CRUSH_FIRST_MAX_MS);
    else scheduleCrush(CRUSH_NEXT_MIN_MS, CRUSH_NEXT_MAX_MS);
    log('leviathan-recovered', { cause, recoveries: b.recoveries, maxRecoveries: MAX_RECOVERIES });
  }

  function updateFall() {
    const f = S.boss.fall;
    if (f && !f.resolved && S.vt >= f.endAt) recoverLeviathan('window-expired');
  }

  function applyBossDamage(pid, amount) {
    const b = S.boss;
    b.hp = Math.max(1, b.hp - amount); // active boss HP floors at 1: no HP-only fall or win
    const window = { hits: b.hitWindow, suppressedUntil: null, striker: null };
    const result = damageWindow.record(window, S.vt, pid, amount, {
      windowMs: SUPPRESS_WINDOW_MS, threshold: SUPPRESS_DAMAGE, durationMs: SUPPRESSED_DURATION_MS,
    });
    b.hitWindow = window.hits;
    if (result.crossed) beginFall(result.striker, result.suppressedUntil);
    return { fell: result.crossed, windowDamage: result.total };
  }

  // ------------------------------------------------------------ damage / down / revive
  function cancelRevivesOf(pid, reason) {
    const before = S.revives.length;
    S.revives = S.revives.filter((r) => r.reviverId !== pid);
    if (S.revives.length !== before) log('revive-cancelled', { reviverId: pid, reason });
  }

  function cancelChannels(reason) {
    kit.cancelAllHolds(reason);
    cancelChannelExtras(reason);
  }

  function cancelChannelExtras(reason) {
    for (const r of S.revives) log('revive-cancelled', { reviverId: r.reviverId, targetId: r.targetId, reason: reason || 'channels-cancelled' });
    S.revives = [];
    if (!KEEP_ATTACKS_REASONS.has(reason)) cancelAttacks(reason || 'channels-cancelled');
    if (reason) log('channels-cancelled', { reason });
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

  // ------------------------------------------------------------ seals: predicates and the collective overlap
  function sealPredicate(pid, ch) {
    const p = player(pid);
    if (!(phase() === 'R3' && able(p) && p.nodeId === ch.nodeId && ch.stopGeneration === S.stopGeneration)) return false;
    if (!activeAnchors().includes(ch.nodeId) || S.coil.denied === ch.nodeId) return false;
    return !(soloHard() && S.sealed.includes(ch.nodeId));
  }

  function clearPredicate(pid, ch) {
    const p = player(pid);
    if (!PLAY.includes(phase()) || phase() === 'R1' || !able(p) || ch.stopGeneration !== S.stopGeneration) return false;
    return S.coil.denied !== null && S.coil.denied === ch.typeId && p.nodeId === ch.nodeId && adjacent(p.nodeId, S.coil.denied);
  }

  // Multiplayer: every active anchor holds a valid, leased seal hold. The overlap started when the LAST of them began; any
  // dropped holder removes its hold, and a replacement starts a new overlap, so no progress is ever banked.
  function sealCollective() {
    const holds = [];
    for (const node of activeAnchors()) {
      const ch = sealHoldAt(node);
      if (!ch || S.vt >= ch.leaseExpiresAt || !sealPredicate(ch.playerId, ch)) return null;
      holds.push(ch);
    }
    return { holds, since: Math.max(...holds.map((c) => c.startedAt)) };
  }

  function validateChannels() {
    if (S.stopped) return;
    for (const [pid, ch] of kit.holdEntriesByPriority()) {
      const p = player(pid);
      let good = Boolean(p && able(p) && PLAY.includes(phase()) && ch.stopGeneration === S.stopGeneration);
      if (good && ch.kind === KIND_SEAL) good = sealPredicate(pid, ch);
      else if (good && ch.kind === KIND_CLEAR) good = clearPredicate(pid, ch);
      else if (good) good = false;
      if (!good) cancelHold(pid, 'invalidated');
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

  function resetEncounter() {
    S.enemies = [];
    S.attacks = [];
    S.revives = [];
    S.strikeAt = {};
    S.sealed = [];
    S.boss.present = false;
    S.boss.state = 'UP';
    S.boss.nextLashAt = null;
    S.boss.hitWindow = [];
    S.boss.fall = null;
    S.coil.auto = false;
    S.coil.nextAt = null;
    S.coil.denied = null;
    S.coil.crushes = 0;
    S.coil.clears = 0; // spec §4: R3 starts at 0
    S.round.rehearsal = null;
    S.round.wave = 0;
    S.round.refillAt = null;
  }

  function startRound(n) {
    resetEncounter();
    S.round.startedAt = S.vt;
    S.round.deadlineAt = S.vt + (n === 3 ? coilLimit() : ROUND_LIMIT_MS);
    if (n === 1) {
      spawnSwarm(3, 1);
    } else if (n === 2) {
      S.round.wave = 1;
      S.round.rehearsal = 'wait';
      spawnSwarm(2, 1);
    } else {
      S.boss.present = true;
      S.boss.state = 'UP';
      S.boss.recoveries = 0;
      S.boss.maxHp = bossMax();
      S.boss.hp = bossMax();
      S.boss.nextLashAt = S.vt + LASH_EVERY_MS;
      S.coil.auto = true;
      scheduleCrush(CRUSH_FIRST_MIN_MS, CRUSH_FIRST_MAX_MS);
      spawnSwarm(partyN(), 3);
      S.round.refillAt = S.vt + R3_REFILL_MS;
    }
    resetRoundMeters();
    log('round-started', { round: n });
  }

  function spawnWaveTwo() {
    S.round.wave = 2;
    spawnSwarm(2, 2);
    S.round.rehearsal = 'pending';
    if (kit.canScheduleActions()) startCrush();
    else S.coil.nextAt = S.vt + CRUSH_RETRY_MS;
    log('wave-started', { round: 2, wave: 2 });
  }

  function reportClear(round) {
    S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep[`R${round}`], { complete: true }, S.real);
    S.breatherElapsed = 0;
    cancelChannels('round-cleared');
    resetEncounter();
    S.round.deadlineAt = null;
    resetRoundMeters();
    log('round-cleared', { round });
  }

  function enterPhase(nextPhase) {
    if (nextPhase === 'R1') startRound(1);
    else if (nextPhase === 'R2') startRound(2);
    else if (nextPhase === 'R3') startRound(3);
  }

  // r1 P2-5b: a terminal checkpoint carries no armed crush / lash / refill timer (cancelChannels re-arms the crush retry).
  function quietTimers() {
    S.coil.nextAt = null;
    S.boss.nextLashAt = null;
    S.round.refillAt = null;
  }

  function winRun() {
    S.boss.outcome = WIN_OUTCOME;
    S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep.R3, { complete: true }, S.real);
    S.camp = CAMP.finishDebrief(S.camp, S.real);
    cancelChannels('complete');
    S.round.deadlineAt = null;
    quietTimers();
    log('complete', { outcome: WIN_OUTCOME });
  }

  function failRun(outcome) {
    const ph = phase();
    if (!PLAY.includes(ph)) return;
    S.boss.outcome = outcome;
    S.camp = CAMP.failCampaign(S.camp, S.rep.fail[ph], { failed: true, outcome }, S.real);
    cancelChannels('failed');
    quietTimers();
    log('failed', { outcome, recoveries: S.boss.recoveries });
  }

  // Timeout always wins. Roster loss waits for the expiry batch (rosterGate); a third recovery loses at once.
  function judgeRun() {
    if (S.round.deadlineAt !== null && S.vt >= S.round.deadlineAt) {
      failRun(phase() === 'R3' ? COIL_CLOSED_OUTCOME : ROUND_TIME_UP_OUTCOME);
      return;
    }
    const roster = kit.rosterStatus();
    if (roster.living === 0) {
      if (roster.settled) failRun(PARTY_WIPED_OUTCOME);
      return;
    }
    if (roster.size - roster.unsettled.length < requiredHumans()) {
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
      if (S.round.wave === 2 && S.enemies.every((e) => e.dead) && S.round.rehearsal === 'done') reportClear(2);
    }
  }

  // ------------------------------------------------------------ tracking loss & anti-cheat delay
  function dropAttacksAimedAt(pid, reason) {
    for (const a of S.attacks.slice()) if (a.targetId === pid) dropAttack(a, reason);
  }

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
    // 1) attack checks: nearest able hero <= 1 hop that is not in a live hold, locked pid + node, 1000 ms tell
    for (const e of enemies) {
      if (S.vt < e.nextAttackAt) continue;
      e.nextAttackAt = S.vt + ENEMY_ATTACK_EVERY_MS;
      if (!kit.canScheduleActions() || S.attacks.some((a) => a.sourceId === e.id)) continue;
      const hero = nearestHero(e.nodeId, targetablePlayers());
      if (hero && hero.dist <= HIT_RANGE_HOPS) {
        beginAttack({ kind: 'flood-spawn-strike', sourceId: e.id, targetId: hero.p.id, targetNode: hero.p.nodeId, damage: e.damage, tellMs: ENEMY_TELL_MS });
      }
    }
    // 2) patrol: one shortest legal hop toward the nearest able hero unless attacking or co-located
    for (const e of enemies) {
      if (S.vt < e.nextMoveAt) continue;
      e.nextMoveAt = S.vt + ENEMY_MOVE_MS;
      if (S.attacks.some((a) => a.sourceId === e.id)) continue;
      const hero = nearestHero(e.nodeId, ablePlayers());
      if (!hero || hero.dist === 0) continue;
      const to = nextHop(e.nodeId, hero.p.nodeId);
      if (to) { e.nodeId = to; log('enemy-moved', { enemyId: e.id, kind: e.kind, nodeId: to }); }
    }
  }

  function refillTick() {
    if (phase() !== 'R3' || S.round.refillAt === null || S.vt < S.round.refillAt) return;
    S.round.refillAt = S.vt + R3_REFILL_MS; // never accumulates missed waves
    if (!bossUp() || !kit.canScheduleActions()) return; // skip this refill without banking it
    spawnSwarm(Math.max(0, partyN() - liveEnemies().length), 3);
  }

  function advancePlayStep(dt) {
    kit.stepClock(dt);
    if (!PLAY.includes(phase())) return;
    if (S.round.deadlineAt !== null && S.vt >= S.round.deadlineAt) { kit.judge(); return; } // phase timeout first
    // Resolve simultaneous hits, hold losses and revives before the kit settles the verdict.
    kit.batch(() => {
      kit.expireHolds();
      updateFall();
      activateDueTrackingImmunities();
      resolveDueAttacks();
      coilTick();
      bossTick();
      enemyTick();
      refillTick();
      validateChannels();
      completeRevives();
    });
  }

  function timers({ edge }) {
    const ph = phase();
    for (const p of S.players.values()) {
      if (p.trackingState !== 'tracking' && !p.trackingImmune && p.trackingLostAtVt !== null) {
        edge(p.trackingLostAtVt + S.trackingImmunityDelayMs);
      }
    }
    for (const r of S.revives) edge(r.completeAt);
    for (const a of S.attacks) edge(a.hitAt);
    if (PLAY.includes(ph)) {
      if (S.round.deadlineAt !== null) edge(S.round.deadlineAt);
      if (fallActive()) edge(S.boss.fall.endAt);
      if (S.boss.nextLashAt !== null) edge(S.boss.nextLashAt);
      if (S.coil.nextAt !== null) edge(S.coil.nextAt);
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
  }

  // ------------------------------------------------------------ commands
  function startSeal(pid, p) {
    if (phase() !== 'R3') return fail('WRONG_PHASE', 'the seals are held in R3');
    if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
    if (!activeAnchors().includes(p.nodeId)) return fail('NOT_AT_SEAL', 'stand on an active seal anchor');
    if (!sealsOpen()) return fail('SEALS_LOCKED', 'the seals open once the coil has been forced to loosen enough crushed doors');
    if (S.coil.denied === p.nodeId) return fail('NODE_DENIED', 'the anchor is crushed shut: clear it first');
    if (crushAt(p.nodeId)) return fail('COIL_INCOMING', 'the coil is about to crush this anchor');
    if (soloHard() && S.sealed.includes(p.nodeId)) return fail('SEAL_ALREADY_SET', 'this seal is already set');
    if (sealHoldAt(p.nodeId)) return fail('ANCHOR_BUSY', 'another player holds this anchor');
    const r = newHold(pid, KIND_SEAL, p.nodeId, SEAL_MS);
    if (r.err) return r.err;
    log('seal-started', { nodeId: p.nodeId, playerId: pid });
    return ok(kit.holdResult(r.ch));
  }

  function finishSeal(pid, p, cmd) {
    if (phase() !== 'R3') return fail('WRONG_PHASE', 'the seals are held in R3');
    const solo = soloHard();
    const r = confirmHold(pid, KIND_SEAL, cmd, solo ? 'five seconds of continuous sealing required' : null);
    if (r.err) return r.err;
    if (!sealPredicate(pid, r.ch)) {
      cancelHold(pid, 'invalidated');
      return fail('HOLD_INTERRUPTED', 'the seal was interrupted');
    }
    if (!kit.rosterStatus().settled) return fail('ROSTER_UNSETTLED', 'wait for disconnected seats to be reconciled');
    if (solo) {
      const node = r.ch.nodeId;
      cancelHold(pid, 'seal-complete');
      S.sealed.push(node);
      log('seal-set', { nodeId: node, sealed: S.sealed.length });
      if (S.sealed.length >= ANCHORS.length) {
        winRun();
        return ok({ completed: true, outcome: WIN_OUTCOME, sealed: S.sealed.length, remaining: 0 });
      }
      return ok({ completed: true, sealed: S.sealed.length, remaining: ANCHORS.length - S.sealed.length });
    }
    const col = sealCollective();
    if (!col) return fail('PARTNERS_NOT_READY', 'every active anchor needs a live seal hold at the same time');
    if (S.vt - col.since < SEAL_MS) return fail('HOLD_TOO_SHORT', 'five seconds of simultaneous sealing required');
    winRun();
    return ok({ completed: true, outcome: WIN_OUTCOME });
  }

  function startClear(pid, p, cmd) {
    if (phase() !== 'R2' && phase() !== 'R3') return fail('WRONG_PHASE', 'nodes are cleared in R2 and R3');
    if (typeof cmd.nodeId !== 'string' || !cmd.nodeId.trim()) return fail('INVALID_COMMAND', 'nodeId required');
    if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
    const node = cmd.nodeId.trim();
    if (S.coil.denied !== node) return fail('NOT_DENIED', 'that node is not crushed shut');
    if (!adjacent(p.nodeId, node)) return fail('NOT_NEAR_DENIAL', 'stand on a node next to the crushed node');
    if (clearHoldFor(node)) return fail('CLEAR_RESERVED', 'someone is already clearing that node');
    const r = newHold(pid, KIND_CLEAR, p.nodeId, CLEAR_MS, null, node);
    if (r.err) return r.err;
    log('clear-started', { nodeId: node, playerId: pid });
    return ok(kit.holdResult(r.ch, { denied: node }));
  }

  function finishClear(pid, p, cmd) {
    if (phase() !== 'R2' && phase() !== 'R3') return fail('WRONG_PHASE', 'nodes are cleared in R2 and R3');
    const r = confirmHold(pid, KIND_CLEAR, cmd, 'two seconds of continuous clearing required');
    if (r.err) return r.err;
    if (!clearPredicate(pid, r.ch)) {
      cancelHold(pid, 'invalidated');
      return fail('HOLD_INTERRUPTED', 'the clear was interrupted');
    }
    const node = r.ch.typeId;
    cancelHold(pid, 'clear-complete');
    clearDenial(pid);
    return ok({ completed: true, nodeId: node });
  }

  // Validate the target first (a withdrawn serpent is LEVIATHAN_WITHDRAWN whatever the cooldown), then the cooldown, then apply.
  function strikeTarget(pid, p, cmd) {
    if (!PLAY.includes(phase())) return fail('WRONG_PHASE', 'strikes happen during a round');
    if (typeof cmd.targetId !== 'string' || !cmd.targetId.trim()) return fail('INVALID_COMMAND', 'targetId required');
    const weapon = cmd.weapon === undefined ? 'sword' : cmd.weapon;
    if (weapon !== 'sword' && weapon !== 'punch') return fail('INVALID_COMMAND', 'weapon must be sword or punch');
    if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
    const tid = cmd.targetId.trim();
    const e = tid === 'leviathan' ? null : enemyById(tid);
    const bad = tid === 'leviathan' ? bossStrikeError(p) : (!e ? fail('UNKNOWN_TARGET', 'no such target')
      : e.dead ? fail('TARGET_DEAD', 'that target is already dead')
        : hops(p.nodeId, e.nodeId) > HIT_RANGE_HOPS ? fail('OUT_OF_RANGE', 'too far from the target') : null);
    if (bad) return bad;
    if (S.vt - (S.strikeAt[pid] === undefined ? -Infinity : S.strikeAt[pid]) < STRIKE_COOLDOWN_MS) return fail('COOLDOWN', 'strike is cooling down');
    S.strikeAt[pid] = S.vt; // an accepted legal strike (even a dodged one) spends the cooldown
    const amount = force(S, weapon === 'punch' ? PUNCH_DAMAGE : STRIKE_DAMAGE);
    return tid === 'leviathan' ? strikeBoss(pid, amount) : strikeEnemy(pid, e, amount);
  }

  function strikeEnemy(pid, e, amount) {
    e.hp = Math.max(0, e.hp - amount);
    log('enemy-struck', { playerId: pid, targetId: e.id, damage: amount, dead: e.hp === 0 });
    if (e.hp === 0) killEnemy(e);
    return ok({ targetId: e.id, damage: amount, dodged: false, dead: e.dead, remainingHealth: e.hp });
  }

  function bossStrikeError(p) {
    if (!S.boss.present) return fail('NOT_IN_PLAY', 'the serpent has not coiled yet');
    if (isFallen()) return fail('LEVIATHAN_WITHDRAWN', 'the serpent has withdrawn');
    if (hops(p.nodeId, BOSS_NODE) > HIT_RANGE_HOPS) return fail('OUT_OF_RANGE', 'too far from the serpent');
    return null;
  }

  function strikeBoss(pid, amount) {
    S.dodgeN += 1;
    if (stream(SALT_DODGE, S.dodgeN) < BOSS_DODGE) { // an independent server draw per legal strike; a dodge still consumes the cooldown
      log('strike-dodged', { playerId: pid, targetId: 'leviathan' });
      return ok({ targetId: 'leviathan', damage: 0, dodged: true, fell: false });
    }
    const r = applyBossDamage(pid, amount);
    log('leviathan-struck', { playerId: pid, damage: amount, fell: r.fell });
    return ok({ targetId: 'leviathan', damage: amount, dodged: false, fell: r.fell, windowDamage: r.fell ? SUPPRESS_DAMAGE : r.windowDamage });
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
    if (S.coil.denied === target.id) return fail('NODE_DENIED', `${target.id} is crushed shut: a teammate must clear it`);
    cancelHold(pid, 'bearer-moved');
    cancelRevivesOf(pid, 'bearer-moved');
    p.nodeId = target.id;
    log('player-moved', { playerId: pid, nodeId: target.id });
    return ok({ nodeId: target.id });
  }

  // No item exists in this haunt: every item error is generic, so nothing reveals who holds what.
  function itemCommand(pid, cmd, pick) {
    const r = pick ? kit.pickupItem(pid, cmd, { capacity: ITEM_CAPACITY }) : kit.dropItem(pid, cmd);
    if (r.err) return GENERIC_ITEM_ERRORS.has(r.err.error.code) ? fail('ITEM_UNAVAILABLE', 'that item is not available') : r.err;
    return ok({ itemId: r.item.id });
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
        if (S.players.size < MIN_PLAYERS) return fail('NOT_ENOUGH_PLAYERS', `need ${MIN_PLAYERS} player`);
        if (playersSorted().some((x) => !x.connected)) return fail('SEATS_NOT_CONNECTED', 'every reserved seat must be connected');
        const layout = kit.validateLayout(S.graph);
        if (!layout.ok) return layout;
        S.solo = S.players.size === 1;
        S.sealsReq = S.solo ? 3 : Math.min(S.players.size, 3);
        S.boss.maxHp = bossMax();
        S.boss.hp = bossMax();
        S.camp = CAMP.createCampaign(DEFINITION_ID, 'PROGRESSIVE', {
          runId: `leviathan-${S.opts.roomId}-${S.opts.seed}`,
          hostActorId: S.host,
          layoutId: S.opts.roomId,
          partyAtStart: playersSorted().map((x) => x.id),
          seed: S.opts.seed,
          now: S.real,
        });
        log('begin', { scenarioId: SCENARIO_ID, players: S.players.size, bossHpMax: bossMax(), soloHard: S.solo, sealsRequired: sealsRequired() });
        return ok({ phase: phase(), bossHpMax: bossMax(), soloHard: S.solo, soloNotice: S.solo ? 'solo: hard' : null,
          sealsRequired: sealsRequired(), sealMode: S.solo ? 'sequential' : 'simultaneous' });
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
      case 'pickupItem': { const d = needUp(); return d || itemCommand(pid, cmd, true); }
      case 'dropItem': { const d = needUp(); return d || itemCommand(pid, cmd, false); }
      case 'strike': { const d = needUp(); return d || strikeTarget(pid, p, cmd); }
      case 'sidestep': { const d = needUp(); return d || runSidestep(pid); }
      case 'beginSeal': { const d = needUp(); return d || startSeal(pid, p); }
      case 'finishSeal': { const d = needUp(); return d || finishSeal(pid, p, cmd); }
      case 'beginClear': { const d = needUp(); return d || startClear(pid, p, cmd); }
      case 'finishClear': { const d = needUp(); return d || finishClear(pid, p, cmd); }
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

  // Every result (success or error) echoes the commandId back to the sender only; a replay returns the stored result + replayed.
  function dispatch(pid, cmd, real) {
    const res = kit.dispatch(pid, cmd, real);
    if (res && cmd && typeof cmd.commandId === 'string' && res.commandId === undefined) return Object.assign({ commandId: cmd.commandId }, res);
    return res;
  }

  // ------------------------------------------------------------ roster / connection / seat expiry
  function newSeat() {
    return { nodeId: SPAWN_NODE, hp: PLAYER_HP, sanity: PLAYER_SANITY };
  }

  function afterJoin(id) {
    S.boss.maxHp = bossMax();
    S.boss.hp = bossMax();
    return { playerId: id, nodeId: SPAWN_NODE, soloHard: soloHard() };
  }

  // A seat dropped its connection (the kit already flipped `connected`). A host drop FREEZES play and erases nothing.
  function onSeatDisconnect(p) {
    for (const r of S.revives.filter((x) => x.targetId === p.id)) log('revive-cancelled', { reviverId: r.reviverId, targetId: p.id, reason: 'target-disconnected' });
    S.revives = S.revives.filter((r) => r.targetId !== p.id);
    dropAttacksAimedAt(p.id, 'target-disconnected');
  }

  // Cleanup for ONE expiring seat. NEVER judges here: the kit deletes the seat, promotes the host once and judges once.
  function releaseSeat(p) {
    const pid = p.id;
    cancelHold(pid, 'seat-expired');
    for (const r of S.revives.filter((x) => x.reviverId === pid || x.targetId === pid)) log('revive-cancelled', { reviverId: r.reviverId, targetId: r.targetId, reason: 'seat-expired' });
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
      id: 'leviathan',
      species: 'serpent',
      present: b.present,
      nodeId: b.present ? b.nodeId : null,
      state: !b.present ? 'ABSENT' : b.state,
      withdrawn: b.present && b.state === 'WITHDRAWN',
      hp: b.hp,
      maxHp: b.maxHp,
      strikerId: f ? f.strikerId : null,
      suppressionRemainingMs: f ? Math.max(0, f.endAt - S.vt) : 0,
      suppressionThreshold: SUPPRESS_DAMAGE,
      recoveries: b.recoveries,
      maxRecoveries: MAX_RECOVERIES,
      outcome: b.outcome,
    };
  }

  function anchorsView() {
    return ANCHORS.map((nodeId, i) => {
      const ch = sealHoldAt(nodeId);
      const crush = S.attacks.find((a) => a.kind === 'coil-crush' && a.nodeId === nodeId);
      return {
        role: ANCHOR_ROLES[i],
        nodeId,
        active: activeAnchors().includes(nodeId),
        holderId: ch ? ch.playerId : null,
        sealed: S.sealed.includes(nodeId),
        denied: S.coil.denied === nodeId,
        crushInMs: crush ? Math.max(0, crush.hitAt - S.vt) : null,
      };
    });
  }

  function sealView() {
    const solo = soloHard();
    const ph = phase();
    const col = ph === 'R3' && !solo ? sealCollective() : null;
    return {
      mode: solo ? 'sequential' : 'simultaneous',
      required: sealsRequired(),
      durationMs: SEAL_MS,
      sealedCount: S.sealed.length,
      overlapActive: Boolean(col),
      overlapMs: col ? Math.min(SEAL_MS, Math.max(0, S.vt - col.since)) : 0,
    };
  }

  function getSnapshot(pid, opts) {
    const ph = phase();
    const me = pid ? player(pid) : null;
    const myHold = me ? S.holds.get(me.id) || null : null;
    const myRevive = me ? S.revives.find((r) => r.reviverId === me.id) || null : null;
    const players = playersSorted().map((p) => ({
      id: p.id, name: p.name, nodeId: p.nodeId, connected: p.connected, downed: p.downed,
      ...(opts?.director === true ? { trackingState: p.trackingState } : {}),
    }));
    const nodes = Array.from(S.graph.values()).map((n) => ({
      id: n.id, label: n.label, tags: n.tags.slice(), forbidden: n.forbidden, connections: n.connections.slice(), denied: S.coil.denied === n.id,
    }));
    const enemies = liveEnemies().map((e) => ({ id: e.id, kind: e.kind, nodeId: e.nodeId, health: e.hp, maxHealth: e.maxHp, alive: true }));
    const snap = {
      type: 'snapshot',
      scenarioId: SCENARIO_ID,
      at: S.vt,
      stopGeneration: S.stopGeneration,
      round: { id: 'LEVIATHAN', scenarioId: SCENARIO_ID, state: ph, complete: TERMINAL.includes(ph) && ph !== 'STOPPED' },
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
        inventory: kit.inventoryOf(me.id),
        hold: myHold ? kit.holdView(myHold) : null,
        revive: myRevive ? { targetId: myRevive.targetId, remainingMs: Math.max(0, myRevive.completeAt - S.vt) } : null,
      } : null,
      players,
      nodes,
      creature: { species: 'serpent', nodeId: S.boss.present ? S.boss.nodeId : null, frozen: S.stopped || S.hostPaused || !isPlay() || isFallen() },
      haunt: {
        scenarioId: SCENARIO_ID,
        phase: ph,
        host: S.host,
        hostPaused: S.hostPaused,
        pauseReason: S.hostPaused ? 'host-disconnected' : null,
        minPlayers: MIN_PLAYERS,
        partyN: partyN(),
        soloHard: soloHard(),
        soloNotice: soloHard() ? 'solo: hard' : null,
        soloAdaptations: soloHard() ? { bossHp: BOSS_HP_SOLO, sealMode: 'sequential', sealsLatch: true, coilLimitMs: COIL_LIMIT_SOLO_MS, floodSpawn: 1 } : null,
        sealsRequired: sealsRequired(),
        anchors: anchorsView(),
        seals: sealView(),
        deniedNode: S.coil.denied,
        sealsOpen: sealsOpen(),
        clearsDone: S.coil.clears,
        clearsNeeded: clearsNeeded(),
        clearDurationMs: CLEAR_MS,
        boss: bossView(),
        enemies,
        spawnSerial: S.serialN,
        tells: S.attacks.map((a) => ({ id: a.id, kind: a.kind, sourceId: a.sourceId, targetId: a.targetId, nodeId: a.targetNode, hitInMs: Math.max(0, a.hitAt - S.vt) })),
        revives: S.revives.map((r) => ({ reviverId: r.reviverId, targetId: r.targetId, remainingMs: Math.max(0, r.completeAt - S.vt) })),
        wave: ph === 'R2' ? { index: S.round.wave, total: 2 } : null,
        roundRemainingMs: S.round.deadlineAt === null ? null : Math.max(0, S.round.deadlineAt - S.vt),
        coilRemainingMs: ph === 'R3' && S.round.deadlineAt !== null ? Math.max(0, S.round.deadlineAt - S.vt) : null,
        breather: ph.startsWith('BREATHER') ? { remainingMs: Math.max(0, BREATHER_MS - S.breatherElapsed) } : null,
        recentEvents: getRecentLog(12),
      },
    };
    if (opts && opts.director === true) {
      snap.director = {
        privateLog: clone(S.privateLog), coil: clone(S.coil), fall: clone(S.boss.fall), hitWindow: clone(S.boss.hitWindow), dodgeDraws: S.dodgeN,
      };
    }
    return snap;
  }

  // ------------------------------------------------------------ checkpoint / restore
  // SERVER-PRIVATE full state (carries matchNonce and the hidden coil schedule). Deep-cloned.
  function checkpoint() {
    return clone(Object.assign({ v: 1, scenarioId: SCENARIO_ID, opts: S.opts }, kit.checkpointCore(), {
      solo: S.solo,
      sealsReq: S.sealsReq,
      sealed: S.sealed,
      enemies: S.enemies,
      serialN: S.serialN,
      spawnCursor: S.spawnCursor,
      attacks: S.attacks,
      atkN: S.atkN,
      boss: S.boss,
      coil: S.coil,
      round: S.round,
      revives: S.revives,
      strikeAt: S.strikeAt,
      dodgeN: S.dodgeN,
    }));
  }

  function restore(cp, realNow) {
    const c = clone(typeof cp === 'string' ? JSON.parse(cp) : cp);
    S = build(c.opts);
    kit.restoreCore(c, () => ({ connected: true, goneMs: 0, downed: false, ...newSeat() }), realNow);
    S.solo = Boolean(c.solo);
    S.sealsReq = Number.isInteger(c.sealsReq) ? c.sealsReq : 3;
    S.sealed = c.sealed || [];
    S.enemies = c.enemies || [];
    S.serialN = c.serialN || 0;
    S.spawnCursor = c.spawnCursor || 0;
    S.attacks = c.attacks || [];
    S.atkN = c.atkN || 0;
    S.boss = Object.assign({}, S.boss, c.boss || {});
    S.coil = Object.assign({}, S.coil, c.coil || {});
    S.round = Object.assign({}, S.round, c.round || {});
    S.revives = c.revives || [];
    S.strikeAt = c.strikeAt || {};
    S.dodgeN = c.dodgeN || 0;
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
  createLeviathanHaunt,
  createHaunt: createLeviathanHaunt,
  SCENARIO_ID,
  DEFINITION_ID,
  WIN_OUTCOME,
  COIL_CLOSED_OUTCOME,
  RECOVERED_X3_OUTCOME,
  PARTY_WIPED_OUTCOME,
  INSUFFICIENT_ROSTER_OUTCOME,
  ROUND_TIME_UP_OUTCOME,
  ANCHORS,
  ANCHOR_ROLES,
  BOSS_NODE,
  SPAWN_NODE,
  SPAWN_CYCLE,
  SEAL_MS,
  CLEAR_MS,
  MIN_PLAYERS,
  BOSS_HP_PARTY,
  BOSS_HP_SOLO,
  BOSS_DAMAGE,
  SUPPRESS_DAMAGE,
  SUPPRESS_WINDOW_MS,
  SUPPRESSED_DURATION_MS,
  MAX_RECOVERIES,
  BOSS_DODGE,
  COIL_LIMIT_PARTY_MS,
  COIL_LIMIT_SOLO_MS,
  ROUND_LIMIT_MS,
  CRUSH_TELL_MS,
  CRUSH_FIRST_MIN_MS,
  CRUSH_FIRST_MAX_MS,
  CRUSH_NEXT_MIN_MS,
  CRUSH_NEXT_MAX_MS,
  CRUSH_RETRY_MS,
  SEAL_OPEN_CLEARS,
  SOLO_STAGE_CLEARS,
  ENEMY_STAGGER_MS,
  ENEMY_STAGGER_SLOTS,
  LASH_EVERY_MS,
  LASH_TELL_MS,
  SWARM_HP,
  SWARM_DAMAGE,
  ENEMY_MOVE_MS,
  ENEMY_ATTACK_FIRST_MS,
  ENEMY_ATTACK_EVERY_MS,
  ENEMY_TELL_MS,
  SIDESTEP_WINDOW_MS,
  STRIKE_DAMAGE,
  PUNCH_DAMAGE,
  STRIKE_COOLDOWN_MS,
  R3_REFILL_MS,
  PLAYER_HP,
  PLAYER_SANITY,
  REVIVE_MS,
  REVIVE_HP,
  HIT_RANGE_HOPS,
  TRACKING_IMMUNITY_DELAY_MS,
  ITEM_CAPACITY,
  KIND_SEAL,
  KIND_CLEAR,
  HOLD_LEASE_MS,
  BREATHER_MS,
  DISCONNECT_GRACE_MS,
  MAX_PLAYERS,
  MAX_CATCHUP_MS,
};
