'use strict';

/*
 * Dark Sage full-haunt authoritative loop director (H9-01.name-and-wards, "Speak the Name").
 *
 * Pure, clock-injected (`advanceTo(realMs)`), seeded deterministic RNG (no wall clock, no unseeded randomness), built on
 * haunt-kit.js (clock, phases, ALL-STOP, seats, holds, command envelope/replay, judgement gate, checkpoint core).
 * Binding spec: C:/haunt-work/wave13/reviewed/H9-01-speak-the-name.md (the reviewed replacement for sections 2..end).
 * Tags: LOCKED = owner lock; DESIGN DRAFT = chosen by the reviewed spec, Ian may override.
 *
 * Fiction: a sage in disguise stands at `mouth` and never chases. It casts Transformation (STONE) on the loudest hero,
 * summons imps, and its Dread Field drains Sanity. Nobody wins by killing it. The party speaks a three-part name IN ORDER
 * (hall, corner-a, corner-b), two Wards stand at tribute-door and spine, and one Banisher holds Banish at `mouth` for
 * 2000 ms of credit while BOTH Wards are up. A wrong name order adds imps and a bigger Dread Field; movement speed NEVER
 * changes (owner lock).
 *
 * Flow: LOBBY -> begin -> PREP -> start -> R1 (3 imps, tutorial cast) -> BREATHER_1 -> R2 (2 waves x 2 imps, a real cast,
 * name PRACTICE, Ward pre-placement quota) -> BREATHER_2 -> R3 (name, Wards, Banish, casts every 30 s, Dread) -> COMPLETE | FAILED.
 *
 * Seat quotas (frozen at begin, announced at reveal):
 *   1 seat : place tribute-door + spine in R2; R3 needs the Banisher only.      minimum retained humans 1
 *   2 seats: place tribute-door in R2;        R3 needs the spine holder + Banisher. minimum retained 2
 *   3-8    : no placement;                    R3 needs door + spine holders + Banisher. minimum retained 3
 */

const { buildGraph } = require('./engine.js');
const fixture = require('./fixture.js');
const contract = require('../minotaur-scene/sandbox/contract.cjs');
const CAMP = require('../minotaur-scene/sandbox/content/campaign-lifecycle.cjs');

const {
  createHauntKit, createMulberry32, normalizeNonce, freshNonce, damageWindow, floorMs, clone, fail, ok,
  PLAY, MOVING, TERMINAL, PLAYABLE_NODES,
  HOLD_LEASE_MS, BREATHER_MS, DISCONNECT_GRACE_MS, MAX_PLAYERS, MAX_CATCHUP_MS,
} = require('./haunt-kit.js');

const SCENARIO_ID = 'H9-01.name-and-wards';
const DEFINITION_ID = 'campaign.tribute-is-due.draft';
const BANISHED_OUTCOME = 'SAGE_BANISHED';
const ALL_TRANSFORMED_OUTCOME = 'SAGE_ALL_TRANSFORMED';
const PARTY_WIPED_OUTCOME = 'PARTY_WIPED';
const INSUFFICIENT_ROSTER_OUTCOME = 'INSUFFICIENT_ROSTER';
const ROUND_TIME_UP_OUTCOME = 'ROUND_TIME_UP';

// Room graph roles (SOURCE: catalog.cjs H9-01.name-and-wards roles).
const FRAGMENT_NODES = ['hall', 'corner-a', 'corner-b']; // fragment 1, 2, 3
const WARD_DOOR_NODE = 'tribute-door'; // ward-door
const WARD_MIRROR_NODE = 'spine'; // ward-mirror
const WARD_NODES = [WARD_DOOR_NODE, WARD_MIRROR_NODE];
const SAGE_NODE = 'mouth'; // the stationary sage; Banish node; Dread Field centre
const ITEM_CAPACITY = 2; // Portable offerings only. Each hero's reusable Bless stone is separate.
const SPAWN_CYCLE = ['corner-a', 'corner-b', 'spine']; // repeating imp spawn order (shared rule)

const MIN_PLAYERS = 1; // DESIGN DRAFT (O-9)
const PLACE_DURATION_MS = 2000; // DESIGN DRAFT: R2 Ward pre-placement hold
const BANISH_DURATION_MS = 2000; // SOURCE (slice durationMs 2000): credited ms needed with both Wards up
const BLESS_DURATION_MS = 2000; // DESIGN DRAFT (troll precedent)
const BLESS_COOLDOWN_MS = 10000; // DESIGN DRAFT: actor cooldown, success only
const TUTORIAL_STONE_MS = 5000; // DESIGN DRAFT: R1 tutorial stone clears itself
const SOLO_THAW_MS = 10000; // DESIGN DRAFT: one automatic solo thaw per run (troll precedent)
const CAST_TELL_MS = 1500; // DESIGN DRAFT (>= 1000 floor): public SAGE_CAST tell
const CAST_BEAT_MS = 30000; // DESIGN DRAFT (O-11): R3 cast / imp refill cadence
const NOISE_WINDOW_MS = 10000; // DESIGN DRAFT (O-7): "loudest" window
const STILL_MS = 2000; // DESIGN DRAFT: continuous host-observed stillness that clears a ping
const POSE_GAP_MS = 500; // DESIGN DRAFT: max gap between pose samples
const NAMER_IDLE_MS = 15000; // DESIGN DRAFT: Namer abandonment
const NAME_RETRY_COOLDOWN_MS = 3000; // DESIGN DRAFT: team retry cooldown after an out-of-order tap
const TIER_CAP = 3; // DESIGN DRAFT (O-2): farthest reference distance from mouth
const DREAD_EVERY_MS = 5000; // DESIGN DRAFT
const DREAD_SANITY = 5; // DESIGN DRAFT
const ROUND_LIMIT_MS = 300000; // DESIGN DRAFT anti-stall backstop per active round -> ROUND_TIME_UP

const BOSS_HP_PARTY = 200; // LOCKED (vestigial: no kill win)
const BOSS_HP_SOLO = 100; // LOCKED
const STRIKE_DAMAGE = 20; // LOCKED base hit
const STRIKE_COOLDOWN_MS = 1000;
const STRIKE_RANGE_HOPS = 1;
const SUPPRESS_DAMAGE = 50; // LOCKED threshold: 50 damage ...
const SUPPRESS_WINDOW_MS = 5000; // ... in 5 s ...
const SUPPRESSED_DURATION_MS = 12000; // ... DESIGN DRAFT R3 suppression 12 s (includes the 2 s stun)

const IMP_HEALTH = 20; // LOCKED swarm
const IMP_DAMAGE = 10; // LOCKED swarm
const IMP_MOVE_EVERY_MS = 4000;
const IMP_ATTACK_EVERY_MS = 6000;
const IMP_TELL_MS = 1000;
const SIDESTEP_WINDOW_MS = 500;
const R1_IMP_COUNT = 3;
const R2_WAVES = 2;
const IMPS_PER_WAVE = 2;

const PLAYER_HP = 100;
const PLAYER_SANITY = 100;
const REVIVE_MS = 3000;
const REVIVE_HP = 50;
const REVIVE_SANITY = 0;
const TRACKING_IMMUNITY_DELAY_MS = 2500;

// Server-only fiction list: nonsense syllables, never a real name of worship (respect rule).
const FRAGMENT_POOL = ['VEK', 'ZOL', 'MIV', 'RUX', 'PEL', 'KAV', 'TOV', 'NIX'];

const cmpStr = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

function quotasFor(n) {
  if (n <= 1) return { seats: 1, placements: [WARD_DOOR_NODE, WARD_MIRROR_NODE], r3Roles: ['banisher'], minRetained: 1 };
  if (n === 2) return { seats: 2, placements: [WARD_DOOR_NODE], r3Roles: ['ward-mirror', 'banisher'], minRetained: 2 };
  return { seats: n, placements: [], r3Roles: ['ward-door', 'ward-mirror', 'banisher'], minRetained: 3 };
}

function createSageHaunt(options = {}) {
  let S;

  const kit = createHauntKit({
    getState: () => S,
    rosterGate: true,
    hooks: {
      timers,
      playStep: advancePlayStep,
      runCommand,
      judge: judgeRun,
      checkProgress,
      validateChannels,
      cancelChannels: cancelChannelExtras,
      cancelPlayerChannels: cancelPlayerExtras,
      holdPriority: (ch) => (ch.kind === 'sage-banish' ? 1 : 0),
      isChannelling: (pid) => S.revives.some((r) => r.reviverId === pid),
      onHoldCancelled: (ch) => { if (ch.kind === 'sage-banish') S.banishCredit = 0; },
      onResume: retelegraph,
      onPhaseEnter: (ph) => beginRound(Number(ph.slice(1))),
      onConnectionChanged,
      onSeatStateChanged,
      releaseSeat,
      rebuildLobby: (plan) => {
        S = build({ ...S.opts, matchNonce: freshNonce(S.opts.matchNonce, plan.resetN), startAt: plan.startAt });
      },
      newPlayer: () => seatDefaults(),
      afterJoin,
    },
  });
  const {
    phase, activeLogicalPhase, isPlay, log, plog, player, playersSorted, livingSeats,
    holdByKind, isBusy, newHold, holdResult, cancelHold,
    advanceTo, doAllStop, forceAllStop, addPlayer, setConnected, setTrackingState, expireSeats, getLog, getRecentLog,
  } = kit;

  // ------------------------------------------------------------ build / state
  const seatDefaults = () => ({
    nodeId: 'hall', hp: PLAYER_HP, sanity: PLAYER_SANITY,
    stone: false, stoneTutorial: false, stoneAt: null, thawAt: null, blessReadyAt: 0,
    noiseAt: null, noiseNode: null, stillSince: null, lastPoseAt: null, strikeAt: null,
  });

  const freshRound = () => ({ tutorialStarted: false, wave: 0 });

  function build(opts) {
    const layout = contract.layouts.find((l) => l.roomId === opts.roomId);
    if (!layout) throw new TypeError(`unknown room ${opts.roomId}`);
    const seed = (Number.isInteger(opts.seed) ? opts.seed : 0) >>> 0;
    const matchNonce = opts.matchNonce !== undefined ? normalizeNonce(opts.matchNonce) : 0;
    const startAt = Number.isFinite(opts.startAt) ? Math.floor(opts.startAt) : 0;
    const trackingImmunityDelayMs = floorMs(opts.trackingImmunityDelayMs, TRACKING_IMMUNITY_DELAY_MS);
    const pauseOnHostDisconnect = opts.pauseOnHostDisconnect !== false;
    const savedOpts = { roomId: opts.roomId, seed, matchNonce, startAt, pauseOnHostDisconnect, trackingImmunityDelayMs };
    const { graph: nodes, offerings } = fixture.config();
    const graph = buildGraph(nodes);

    const st = {
      opts: savedOpts,
      layout,
      graph,
      real: startAt,
      lastReal: startAt,
      vt: 0,
      host: null,
      players: new Map(),
      items: new Map(offerings.map((it) => [it.id, { ...it, typeId: 'OFFERING', state: 'STAGED', carriedBy: null }])),
      camp: null,
      preStopCamp: null,
      N: 0,
      solo: false,
      quotas: null,
      placed: { [WARD_DOOR_NODE]: false, [WARD_MIRROR_NODE]: false },
      name: null,
      tier: 0,
      imps: [],
      impSerial: 0,
      spawnCursor: 0,
      attacks: [],
      atkN: 0,
      cast: null,
      castN: 0,
      rd: freshRound(),
      boss: {
        ...damageWindow.create(), hp: BOSS_HP_PARTY, maxHp: BOSS_HP_PARTY, damageTaken: 0, recoveries: 0,
        banished: false, banishedBy: null, banishedAt: null, outcome: null, completedAt: null,
      },
      banishCredit: 0,
      soloThawUsed: false,
      revives: [],
      roundDeadlineAt: null,
      nextBeatAt: null,
      nextDreadAt: null,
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
    const D = DEFINITION_ID;
    const done = (e) => e.complete === true;
    const failPred = (e) => e.failed === true;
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
  const stoneHeroes = () => playersSorted().filter((p) => p.stone);
  const isAble = (p) => Boolean(p) && p.connected && !p.downed && !p.stone && p.trackingState === 'tracking';
  const isTargetable = (p) => isAble(p) && !p.trackingImmune;
  const ableHeroes = () => playersSorted().filter(isAble);
  const isSuppressed = () => damageWindow.suppressed(S.boss, S.vt);
  const isBossDone = () => S.boss.banished;
  const placementComplete = () => !S.quotas || S.quotas.placements.every((n) => S.placed[n]);
  const blessItemId = (pid) => `bless-stone-${pid}`;
  const soloHard = () => (S.camp ? S.solo : S.players.size <= 1);
  const lobbyQuotas = () => S.quotas || quotasFor(Math.max(1, S.players.size));
  // The Namer may keep moving, defending and tapping. A second live role must wait for release.
  const isNamer = (pid) => S.name?.namer === pid;
  const roleBusy = (pid) => isBusy(pid) || isNamer(pid);
  const holdsOrdered = () => kit.holdEntriesByPriority().map(([, ch]) => ch);
  const liveAt = (ch, at) => ch.stopGeneration === S.stopGeneration && ch.leaseExpiresAt > at;
  const wardHolderAt = (node, at = S.vt) => holdsOrdered().find((c) =>
    c.kind === 'sage-ward' && c.nodeId === node && liveAt(c, at)) || null;
  const bothWardsActive = (at = S.vt) => WARD_NODES.every((node) => S.placed[node] || wardHolderAt(node, at));

  function distMap(src) {
    const d = new Map([[src, 0]]);
    if (!S.graph.get(src)) return d;
    const q = [src];
    while (q.length) {
      const c = q.shift();
      for (const n of S.graph.get(c).connections) {
        const node = S.graph.get(n);
        if (!node || node.forbidden || d.has(n)) continue;
        d.set(n, d.get(c) + 1);
        q.push(n);
      }
    }
    return d;
  }
  const hops = (a, b) => { const v = distMap(a).get(b); return v === undefined ? Infinity : v; };
  const dreadRadius = () => S.tier; // graph hops from mouth; zero covers mouth

  // ------------------------------------------------------------ noise (private) and stillness
  // One record per actor. Only accepted strikes, sidesteps, pickups, revives and objective starts register.
  function noteNoise(p) {
    p.noiseAt = S.vt;
    p.noiseNode = p.nodeId;
    p.stillSince = null; // a fresh action resets stillness
  }

  function pickLoudest(castN) {
    const cand = ableHeroes().filter((p) => p.noiseAt !== null && S.vt - p.noiseAt < NOISE_WINDOW_MS && !p.trackingImmune);
    if (!cand.length) return { target: null, tied: 0 };
    const latest = Math.max(...cand.map((p) => p.noiseAt));
    const tied = cand.filter((p) => p.noiseAt === latest); // playersSorted order = sorted ids
    if (tied.length === 1) return { target: tied[0], tied: 1 };
    // Private seeded tie-break over sorted ids; an independent stream per cast, never fed by player answers.
    const rng = createMulberry32(S.opts.seed, (S.opts.matchNonce + Math.imul(castN, 7919) + 104729) | 0);
    return { target: tied[rng.int(tied.length)], tied: tied.length };
  }

  // ------------------------------------------------------------ name (ordered answers with attempt ownership)
  function freshName(round) {
    const rng = createMulberry32(S.opts.seed, (S.opts.matchNonce + Math.imul(round, 7919)) | 0); // separate private draw per round
    const answer = [0, 1, 2].map(() => FRAGMENT_POOL[rng.int(FRAGMENT_POOL.length)]);
    return { round, attempt: 1, practice: round === 2, answer, prefix: 0, revealed: [null, null, null], namer: null, namerLastAt: null, complete: false, cooldownUntil: 0 };
  }

  // Public counters only. A tap from practice or a prior owner must never start or penalize the next sequence.
  const attemptId = (n) => `name-r${n.round}-a${n.attempt}`;
  function nextAttempt(n) {
    n.attempt += 1;
    n.prefix = 0;
    n.namer = null;
    n.namerLastAt = null;
  }

  function resetNaming(reason) {
    const n = S.name;
    if (!n || n.complete || (n.prefix === 0 && n.namer === null)) return;
    nextAttempt(n);
    log('name-reset', { reason });
  }

  function bumpTier() {
    if (S.tier >= TIER_CAP) return false;
    S.tier += 1;
    spawnImp(); // each effective increase spawns one additional imp immediately; later waves use the new cap
    log('sage-tier', { tier: S.tier, radius: dreadRadius() });
    return true;
  }

  // ------------------------------------------------------------ imps
  function spawnImp() {
    const nodes = SPAWN_CYCLE.filter((id) => S.graph.get(id) && !S.graph.get(id).forbidden);
    const nodeId = nodes[S.spawnCursor % nodes.length];
    S.spawnCursor += 1;
    S.impSerial += 1; // public spawn serial, independent of every private draw
    const imp = {
      id: `imp-${S.impSerial}`, serial: S.impSerial, nodeId, health: IMP_HEALTH, spawnedAt: S.vt,
      nextMoveAt: S.vt + IMP_MOVE_EVERY_MS, nextAtkAt: S.vt + IMP_ATTACK_EVERY_MS,
    };
    S.imps.push(imp);
    log('imp-spawned', { enemyId: imp.id, nodeId });
    return imp;
  }
  const impById = (id) => S.imps.find((e) => e.id === id) || null;

  function dropAttack(a, reason) {
    const idx = S.attacks.indexOf(a);
    if (idx !== -1) S.attacks.splice(idx, 1);
    log('attack-cancelled', { id: a.id, creatureId: a.creatureId, targetId: a.targetId, reason });
  }
  function dropAttacksAimedAt(pid, reason) {
    for (const a of S.attacks.slice()) if (a.targetId === pid) dropAttack(a, reason);
  }

  function nearestTargets(fromNode, maxHops) {
    const d = distMap(fromNode);
    return playersSorted().filter(isTargetable)
      .map((p) => ({ p, dist: d.has(p.nodeId) ? d.get(p.nodeId) : Infinity }))
      .filter((x) => x.dist <= maxHops)
      .sort((a, b) => (a.dist - b.dist) || cmpStr(a.p.nodeId, b.p.nodeId) || cmpStr(a.p.id, b.p.id));
  }

  function moveImp(e) {
    const near = nearestTargets(e.nodeId, Infinity);
    if (!near.length || near[0].dist === 0) return; // none reachable, or already co-located
    const toTarget = distMap(near[0].p.nodeId);
    const here = toTarget.get(e.nodeId);
    const hopsTo = S.graph.get(e.nodeId).connections.filter((n) => S.graph.get(n) && !S.graph.get(n).forbidden)
      .filter((n) => toTarget.get(n) === here - 1).sort(cmpStr);
    if (!hopsTo.length) return;
    e.nodeId = hopsTo[0]; // the ordinal-first legal next hop among shortest paths
    log('enemy-moved', { enemyId: e.id, nodeId: e.nodeId });
  }

  function startImpAttack(e) {
    const near = nearestTargets(e.nodeId, 1);
    if (!near.length) return;
    const t = near[0].p;
    const atk = { id: `atk-${++S.atkN}`, creatureId: e.id, targetId: t.id, lockedNode: t.nodeId, startedAt: S.vt, hitAt: S.vt + IMP_TELL_MS, gen: S.stopGeneration };
    S.attacks.push(atk);
    log('attack-started', { id: atk.id, creatureId: e.id, targetId: t.id, hitInMs: IMP_TELL_MS });
  }

  // Outstanding attacks may still hit a connected, living, non-stone target at its locked node (also while tracking is
  // merely lost, until the anti-cheat immunity delay passes). An imp that died or no longer exists never lands a hit.
  function resolveDueAttacks() {
    for (const a of S.attacks.slice().sort((x, y) => (x.hitAt - y.hitAt) || cmpStr(x.id, y.id))) {
      if (!S.attacks.includes(a)) continue;
      const e = impById(a.creatureId);
      const t = player(a.targetId);
      if (a.gen !== S.stopGeneration) dropAttack(a, 'stop-generation');
      else if (!e) dropAttack(a, 'enemy-dead');
      else if (!t || !t.connected || t.downed || t.stone || t.trackingImmune) dropAttack(a, 'target-incapacitated');
      else if (S.vt >= a.hitAt) {
        S.attacks.splice(S.attacks.indexOf(a), 1);
        if (t.nodeId === a.lockedNode && hops(e.nodeId, t.nodeId) <= 1) {
          log('attack-resolved', { id: a.id, creatureId: e.id, targetId: t.id, outcome: 'hit' });
          damage(t.id, IMP_DAMAGE, 'imp-attack');
        } else {
          log('attack-resolved', { id: a.id, creatureId: e.id, targetId: t.id, outcome: 'missed' });
        }
      }
      if (!PLAY.includes(phase())) return;
    }
  }

  function scheduleImps() {
    for (const e of S.imps.slice().sort((a, b) => a.serial - b.serial)) {
      if (S.vt >= e.nextAtkAt) {
        e.nextAtkAt = S.vt + IMP_ATTACK_EVERY_MS;
        if (!S.attacks.some((a) => a.creatureId === e.id)) startImpAttack(e);
      }
      if (S.vt >= e.nextMoveAt) {
        e.nextMoveAt = S.vt + IMP_MOVE_EVERY_MS;
        if (!S.attacks.some((a) => a.creatureId === e.id)) moveImp(e);
      }
    }
  }

  // ------------------------------------------------------------ damage / down / revive
  function damage(pid, amount, source) {
    const p = player(pid);
    if (!p || p.downed || !isPlay() || !Number.isInteger(amount) || amount <= 0) return false;
    p.hp = Math.max(0, p.hp - amount);
    log('hit', { playerId: pid, source });
    cancelHold(pid, 'bearer-damaged'); // positive HP damage interrupts the actor's channel
    cancelRevivesBy(pid, 'bearer-damaged');
    if (p.hp === 0) kit.down(p.id, { source });
    return true;
  }

  function cancelRevivesBy(pid, reason) {
    const mine = S.revives.filter((r) => r.reviverId === pid);
    if (!mine.length) return;
    S.revives = S.revives.filter((r) => r.reviverId !== pid);
    for (const r of mine) log('revive-cancelled', { reviverId: pid, targetId: r.targetId, reason });
  }

  const reviveValid = (r) => {
    const a = player(r.reviverId);
    const b = player(r.targetId);
    return Boolean(a && b && isAble(a) && b.downed && b.connected && hops(a.nodeId, b.nodeId) <= 1 && PLAY.includes(phase()));
  };

  // Every revive due at this instant completes TOGETHER (sorted), then the roster is judged once by the step.
  function completeRevives() {
    const due = S.revives.filter((r) => S.vt >= r.completeAt)
      .sort((x, y) => cmpStr(x.reviverId, y.reviverId) || cmpStr(x.targetId, y.targetId));
    if (!due.length) return;
    S.revives = S.revives.filter((r) => !due.includes(r));
    for (const r of due) {
      if (!reviveValid(r)) { log('revive-cancelled', { reviverId: r.reviverId, targetId: r.targetId, reason: 'invalidated' }); continue; }
      kit.revive(r.targetId, { by: r.reviverId });
    }
  }

  // ------------------------------------------------------------ Transformation (cast / stone / rescue)
  function startCast(tutorial) {
    // A safety stop may carry a re-announced cast across the next beat. Never overwrite that tell or reroll its target.
    if (S.cast) return false;
    S.castN += 1;
    const castId = `cast-${S.castN}`; // public: derived from the public beat count, never from who was chosen
    const { target, tied } = pickLoudest(S.castN);
    if (!target) {
      log('sage-cast-skipped', { castId, reason: 'silent' });
      plog('cast-skipped', { castId });
      return false;
    }
    S.cast = { id: castId, targetId: target.id, startedAt: S.vt, resolveAt: S.vt + CAST_TELL_MS, tutorial: Boolean(tutorial), gen: S.stopGeneration };
    log('SAGE_CAST', { castId, targetId: target.id, resolveInMs: CAST_TELL_MS, tutorial: Boolean(tutorial) });
    plog('cast-selected', { castId, targetId: target.id, tied, noiseAt: target.noiseAt });
    return true;
  }

  function resolveCast() {
    const c = S.cast;
    if (!c || S.vt < c.resolveAt) return;
    S.cast = null;
    const t = player(c.targetId);
    if (t && isAble(t)) petrify(t, c.tutorial);
    else log('sage-cast-fizzled', { castId: c.id, targetId: c.targetId });
  }

  function petrify(p, tutorial) {
    p.stone = true;
    p.stoneTutorial = Boolean(tutorial);
    p.stoneAt = S.vt;
    p.thawAt = null;
    if (tutorial) p.thawAt = S.vt + TUTORIAL_STONE_MS;
    else if (S.solo && !S.soloThawUsed) { S.soloThawUsed = true; p.thawAt = S.vt + SOLO_THAW_MS; }
    cancelHold(p.id, 'petrified');
    cancelPlayerExtras(p.id, 'petrified');
    dropAttacksAimedAt(p.id, 'target-stone');
    log('player-petrified', { playerId: p.id, nodeId: p.nodeId, tutorial: Boolean(tutorial) });
  }

  function unstone(p, reason) {
    p.stone = false;
    p.stoneTutorial = false;
    p.stoneAt = null;
    p.thawAt = null;
    log('stone-thawed', { playerId: p.id, reason });
  }

  function thawDue() {
    for (const p of playersSorted()) {
      if (p.stone && p.thawAt !== null && S.vt >= p.thawAt) unstone(p, p.stoneTutorial ? 'tutorial-expired' : 'solo-thaw');
    }
  }

  // ------------------------------------------------------------ sage damage ledger, suppression, Dread
  function suppressSage(by) {
    if (S.cast) {
      log('sage-cast-cancelled', { castId: S.cast.id, reason: 'suppressed' });
      S.cast = null; // threshold cancels a pending Transformation
    }
    log('sage-suppressed', { by, durationMs: SUPPRESSED_DURATION_MS });
  }

  function expireSuppression() {
    if (damageWindow.recover(S.boss, S.vt, S.boss)) {
      S.boss.recoveries += 1;
      log('sage-recovered', { recoveries: S.boss.recoveries });
    }
  }

  function dreadTick() {
    if (phase() !== 'R3' || S.nextDreadAt === null || S.vt < S.nextDreadAt) return;
    S.nextDreadAt += DREAD_EVERY_MS;
    while (S.nextDreadAt <= S.vt) S.nextDreadAt += DREAD_EVERY_MS;
    if (isSuppressed() || isBossDone()) return; // a suppressed tick is skipped, never banked
    const d = distMap(SAGE_NODE);
    for (const p of playersSorted()) {
      if (p.downed || !p.connected) continue; // living connected heroes only (stone heroes are still living)
      if ((d.has(p.nodeId) ? d.get(p.nodeId) : Infinity) <= dreadRadius()) p.sanity = Math.max(0, p.sanity - DREAD_SANITY);
    }
    log('dread-tick', { radius: dreadRadius() });
  }

  function beat() {
    if (phase() !== 'R3' || S.nextBeatAt === null || S.vt < S.nextBeatAt || isBossDone()) return;
    S.nextBeatAt += CAST_BEAT_MS;
    while (S.nextBeatAt <= S.vt) S.nextBeatAt += CAST_BEAT_MS; // a missed beat is never caught up
    if (isSuppressed()) { log('sage-beat-skipped', { reason: 'suppressed' }); return; }
    while (S.imps.length < S.N + S.tier) spawnImp(); // refill to N + tier, never accumulate
    startCast(false);
  }

  // ------------------------------------------------------------ holds / channels
  function cancelPlayerExtras(pid, reason) {
    cancelRevivesBy(pid, reason);
    if (S.name && S.name.namer === pid) resetNaming('namer-incapacitated');
  }

  // The kit cancels holds itself on a safety stop. Local round and terminal transitions use the same order.
  function cancelChannels(reason) {
    kit.cancelAllHolds(reason);
    cancelChannelExtras(reason);
  }

  function cancelChannelExtras(reason) {
    for (const r of S.revives.slice().sort((x, y) => cmpStr(x.reviverId, y.reviverId))) {
      log('revive-cancelled', { reviverId: r.reviverId, targetId: r.targetId, reason: reason || 'channels-cancelled' });
    }
    S.revives = [];
    const frozen = reason === 'all-stop' || reason === 'host-disconnected' || reason === 'host-expired';
    if (!frozen) {
      if (S.attacks.length) log('attacks-cancelled', { reason: reason || 'channels-cancelled', count: S.attacks.length });
      S.attacks = [];
      S.cast = null;
    }
    if (reason) log('channels-cancelled', { reason });
  }

  function validateChannels({ interrupted = [] } = {}) {
    const ph = phase();
    for (const ch of holdsOrdered()) {
      const p = player(ch.playerId);
      const baseOk = Boolean(p && isAble(p) && !isNamer(p.id) && PLAY.includes(ph) && !isBossDone() && p.nodeId === ch.nodeId && liveAt(ch, S.vt));
      let good = baseOk;
      if (good && ch.kind === 'sage-place') good = ph === 'R2' && S.quotas.placements.includes(ch.nodeId) && !S.placed[ch.nodeId];
      else if (good && ch.kind === 'sage-ward') good = ph === 'R3' && WARD_NODES.includes(ch.nodeId) && !S.placed[ch.nodeId];
      else if (good && ch.kind === 'sage-banish') good = ph === 'R3' && ch.nodeId === SAGE_NODE && Boolean(S.name && S.name.complete);
      else if (good && ch.kind === 'sage-bless') {
        const t = player(ch.targetId);
        good = Boolean(t && t.stone && t.connected && t.nodeId === p.nodeId && !interrupted.includes(t.id));
      } else if (good && !['sage-place', 'sage-ward', 'sage-banish', 'sage-bless'].includes(ch.kind)) good = false;
      if (!good) cancelHold(ch.playerId, 'invalidated');
    }
    if (S.name && S.name.namer !== null && !isAble(player(S.name.namer))) resetNaming('namer-incapacitated');
    S.revives = S.revives.filter((r) => {
      const good = !isNamer(r.reviverId) && reviveValid(r) && !interrupted.includes(r.targetId);
      if (!good) log('revive-cancelled', { reviverId: r.reviverId, targetId: r.targetId, reason: 'invalidated' });
      return good;
    });
  }

  // Credit for the interval just elapsed, judged on the state that held across it: the Banish hold is live AND both Wards
  // are up. A Ward drop pauses immediately (credit is simply not added); credit is retained only while the same Banisher's
  // hold survives (a lost Banisher / stop / cancel / lapsed lease clears it through hooks.onHoldCancelled).
  function bankCredit(dt) {
    if (dt <= 0 || !PLAY.includes(phase()) || isBossDone()) return;
    const ch = holdByKind('sage-banish');
    // The kit splits the step at every lease deadline. The last millisecond before a drop still earns credit.
    const from = S.vt - dt;
    if (ch && liveAt(ch, from) && bothWardsActive(from)) S.banishCredit = Math.min(BANISH_DURATION_MS, S.banishCredit + dt);
  }

  // Sage requires an explicit id, including for non-timed Ward release and credited Banish.
  function requireOwnHold(pid, kind, cmd, needElapsed) {
    if (typeof cmd.channelId !== 'string' || !cmd.channelId) return { err: fail('INVALID_COMMAND', 'channelId required') };
    return kit.requireHold(pid, kind, cmd, needElapsed && 'hold the full duration first');
  }

  // ------------------------------------------------------------ judgement / terminal
  function failRun(reason) {
    const ph = phase();
    if (!PLAY.includes(ph)) return;
    const outcome = reason === 'all-transformed' ? ALL_TRANSFORMED_OUTCOME
      : reason === 'insufficient-roster' ? INSUFFICIENT_ROSTER_OUTCOME
        : reason === 'round-time-up' ? ROUND_TIME_UP_OUTCOME : PARTY_WIPED_OUTCOME;
    S.boss.outcome = outcome;
    S.boss.completedAt = S.vt;
    S.camp = CAMP.failCampaign(S.camp, S.rep.fail[ph], { failed: true, reason }, S.real);
    S.roundDeadlineAt = null;
    cancelChannels('failed');
    log('failed', { outcome, reason });
  }

  // The loss verdict, reached only through kit.judge (never judged frozen / empty). Order after the round timeout:
  // PARTY_WIPED, INSUFFICIENT_ROSTER, scenario loss (SAGE_ALL_TRANSFORMED), then any win.
  function judgeRun(ph, roster) {
    if (!roster.living) { failRun('party-wiped'); return; }
    if (S.quotas && roster.size < S.quotas.minRetained) { failRun('insufficient-roster'); return; }
    const living = livingSeats();
    // All living heroes stone with no pending thaw (a tutorial stone clears itself, so it never counts).
    if (living.length > 0 && living.every((p) => p.stone && !p.stoneTutorial && p.thawAt === null)) failRun('all-transformed');
  }

  // ------------------------------------------------------------ rounds
  function beginRound(round) {
    S.roundDeadlineAt = S.vt + ROUND_LIMIT_MS;
    S.rd = freshRound();
    S.imps = [];
    S.attacks = [];
    S.cast = null;
    damageWindow.clear(S.boss);
    S.spawnCursor = 0;
    S.banishCredit = 0;
    for (const p of playersSorted()) { p.noiseAt = null; p.noiseNode = null; p.strikeAt = null; p.stillSince = null; p.lastPoseAt = null; }
    if (round === 1) {
      for (let i = 0; i < R1_IMP_COUNT; i += 1) spawnImp();
    } else if (round === 2) {
      S.name = freshName(2);
      S.tier = 0;
      S.rd.wave = 1;
      for (let i = 0; i < IMPS_PER_WAVE; i += 1) spawnImp();
    } else {
      S.name = freshName(3);
      S.tier = 0;
      for (let i = 0; i < S.N; i += 1) spawnImp();
      S.nextBeatAt = S.vt + CAST_BEAT_MS;
      S.nextDreadAt = S.vt + DREAD_EVERY_MS;
      log('sage-finale-ready', { wardNodes: WARD_NODES.slice(), sageNode: SAGE_NODE, fragmentNodes: FRAGMENT_NODES.slice(), banishMs: BANISH_DURATION_MS });
    }
  }

  function reportClear(round) {
    S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep[`R${round}`], { complete: true }, S.real);
    S.breatherElapsed = 0;
    cancelChannels('round-cleared');
    S.imps = [];
    S.cast = null;
    damageWindow.clear(S.boss);
    S.banishCredit = 0;
    S.roundDeadlineAt = null;
    S.nextBeatAt = null;
    S.nextDreadAt = null;
    S.name = null; // practice progress, name and tier are cleared; placements and spent rescue deadlines are kept
    S.tier = 0;
    for (const p of playersSorted()) {
      p.hp = PLAYER_HP;
      p.sanity = PLAYER_SANITY;
      p.downed = false;
      p.stone = false;
      p.stoneTutorial = false;
      p.stoneAt = null;
      p.thawAt = null;
      // Keep the phone's physical node across the breather and the next round.
      p.noiseAt = null;
      p.noiseNode = null;
      p.strikeAt = null;
      p.stillSince = null;
      p.lastPoseAt = null;
    }
    log('round-cleared', { round });
  }

  function checkProgress() {
    const ph = phase();
    if (!isPlay() || S.players.size === 0 || !kit.rosterStatus().settled) return;
    if (ph === 'R1') {
      if (S.imps.length === 0 && S.cast === null && S.rd.tutorialStarted) reportClear(1);
    } else if (ph === 'R2') {
      if (S.rd.wave === 1 && S.imps.length === 0) {
        S.rd.wave = 2;
        for (let i = 0; i < IMPS_PER_WAVE; i += 1) spawnImp();
        startCast(false); // wave two starts one REAL cast
      }
      if (S.rd.wave === 2 && S.imps.length === 0 && S.cast === null && stoneHeroes().length === 0 && placementComplete()) reportClear(2);
    } else if (ph === 'R3') {
      if (S.boss.banished) {
        S.boss.outcome = BANISHED_OUTCOME;
        if (S.boss.completedAt === null) S.boss.completedAt = S.vt;
        S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep.R3, { complete: true }, S.real);
        S.camp = CAMP.finishDebrief(S.camp, S.real);
        S.roundDeadlineAt = null;
        cancelChannels('complete');
        log('complete', { outcome: BANISHED_OUTCOME });
      }
    }
  }

  // ------------------------------------------------------------ tracking loss & anti-cheat delay
  function activateDueTrackingImmunities() {
    for (const p of playersSorted()) {
      if (p.trackingState !== 'tracking' && !p.trackingImmune && p.trackingLostAtVt !== null &&
          S.vt - p.trackingLostAtVt >= S.trackingImmunityDelayMs) {
        p.trackingImmune = true;
        dropAttacksAimedAt(p.id, 'target-tracking-immune');
        log('tracking-immunity-active', { playerId: p.id });
      }
    }
  }

  function onSeatStateChanged(p, info) {
    if (info.change === 'down') {
      dropAttacksAimedAt(p.id, 'target-down');
      log('downed', { playerId: p.id, source: info.source });
    } else if (info.change === 'revive') {
      p.hp = REVIVE_HP;
      p.sanity = REVIVE_SANITY;
      log('revived', { playerId: p.id, by: info.by });
    } else if (info.recovered) {
      log('tracking-recovered', { playerId: p.id });
    } else if (info.lost) {
      p.stillSince = null;
      p.lastPoseAt = null;
      log('tracking-lost', { playerId: p.id });
      if (S.trackingImmunityDelayMs === 0) activateDueTrackingImmunities();
    }
  }

  // ------------------------------------------------------------ clock
  function advancePlayStep(dt) {
    kit.stepClock(dt);
    bankCredit(dt); // credit for the interval just elapsed, before anything changes at its end
    if (!PLAY.includes(phase())) return;
    if (S.roundDeadlineAt !== null && S.vt >= S.roundDeadlineAt) { failRun('round-time-up'); return; } // phase timeout first
    kit.expireHolds();
    expireSuppression();
    // Settle all simultaneous hits, petrifications and revives before judging losses and then objective progress.
    kit.batch(() => {
      thawDue();
      if (S.name && S.name.namer !== null && S.vt >= S.name.namerLastAt + NAMER_IDLE_MS) resetNaming('inactive');
      activateDueTrackingImmunities();
      resolveDueAttacks();
      resolveCast();
      dreadTick();
      completeRevives();
    });
    if (!PLAY.includes(phase())) return;
    beat(); // incoming actions
    scheduleImps();
  }

  function timers({ edge }) {
    for (const p of S.players.values()) {
      if (p.trackingState !== 'tracking' && !p.trackingImmune && p.trackingLostAtVt !== null) {
        const at = p.trackingLostAtVt + S.trackingImmunityDelayMs;
        edge(at);
      }
      if (p.stone && p.thawAt !== null) edge(p.thawAt);
    }
    if (S.roundDeadlineAt !== null) edge(S.roundDeadlineAt);
    if (S.boss.suppressedUntil !== null) edge(S.boss.suppressedUntil);
    if (S.cast) edge(S.cast.resolveAt);
    if (S.name && S.name.namer !== null) edge(S.name.namerLastAt + NAMER_IDLE_MS);
    for (const r of S.revives) edge(r.completeAt);
    for (const a of S.attacks) edge(a.hitAt);
    for (const e of S.imps) { edge(e.nextMoveAt); edge(e.nextAtkAt); }
    if (phase() === 'R3' && !isBossDone()) {
      if (S.nextBeatAt !== null) edge(S.nextBeatAt);
      if (S.nextDreadAt !== null) edge(S.nextDreadAt);
    }
  }

  // A safety resume re-announces the same targets for the full tell. A host reconnect simply thaws the clock.
  function retelegraph() {
    kit.retelegraph(S.attacks, () => IMP_TELL_MS);
    if (S.attacks.length) log('attacks-retelegraphed', { count: S.attacks.length });
    if (S.cast) {
      S.cast.gen = S.stopGeneration;
      S.cast.startedAt = S.vt;
      S.cast.resolveAt = S.vt + CAST_TELL_MS;
      log('sage-cast-retelegraphed', { castId: S.cast.id, targetId: S.cast.targetId, resolveInMs: CAST_TELL_MS });
    }
  }

  // ------------------------------------------------------------ roster / connection / seat expiry
  function afterJoin(id) {
    S.boss.maxHp = soloHard() ? BOSS_HP_SOLO : BOSS_HP_PARTY;
    S.boss.hp = S.boss.maxHp;
    return { playerId: id, nodeId: 'hall', soloHard: soloHard(), soloNotice: soloHard() ? 'solo: hard' : null };
  }

  function onConnectionChanged({ player: p, connected, hostDrop }) {
    p.stillSince = null;
    p.lastPoseAt = null;
    if (connected || hostDrop) return; // the host's loss freezes even a revive targeting that host
    for (const r of S.revives.filter((x) => x.targetId === p.id)) log('revive-cancelled', { reviverId: r.reviverId, targetId: p.id, reason: 'target-disconnected' });
    S.revives = S.revives.filter((r) => r.targetId !== p.id);
    dropAttacksAimedAt(p.id, 'target-disconnected');
  }

  // Cleanup for ONE expiring (disconnected) seat. The kit deletes the seat, promotes the host once and judges ONCE after the batch.
  function releaseSeat(p) {
    cancelHold(p.id, 'seat-expired');
    cancelRevivesBy(p.id, 'seat-expired');
    S.revives = S.revives.filter((r) => r.targetId !== p.id);
    if (S.name && S.name.namer === p.id) resetNaming('namer-incapacitated');
    dropAttacksAimedAt(p.id, 'seat-expired');
    if (S.cast && S.cast.targetId === p.id) { log('sage-cast-fizzled', { castId: S.cast.id, targetId: p.id }); S.cast = null; }
  }

  const expireSeat = (pid, real) => expireSeats([pid], real);

  // ------------------------------------------------------------ commands
  function startHold(pid, p, kind, nodeId, durationMs, extra) {
    const { ch, err } = newHold(pid, kind, nodeId, durationMs, extra && extra.itemId, extra && extra.typeId);
    if (err) return { err };
    if (extra && extra.targetId) ch.targetId = extra.targetId;
    noteNoise(p); // an objective hold start is a noise event
    return { ch };
  }

  function strikeSage(pid, p) {
    if (phase() !== 'R3') return fail('WRONG_PHASE', 'the sage can only be struck in R3');
    if (isBossDone()) return fail('ALREADY_COMPLETED', 'the sage is already banished');
    if (hops(p.nodeId, SAGE_NODE) > STRIKE_RANGE_HOPS) return fail('OUT_OF_RANGE', 'too far from the sage');
    if (isSuppressed()) return fail('SAGE_SUPPRESSED', 'the sage is suppressed; damage is rejected');
    S.boss.damageTaken += STRIKE_DAMAGE; // vestigial HP: tracked, never lethal, never the win
    S.boss.hp = Math.max(0, S.boss.hp - STRIKE_DAMAGE);
    const { crossed: suppressedNow } = damageWindow.record(S.boss, S.vt, pid, STRIKE_DAMAGE, {
      threshold: SUPPRESS_DAMAGE, windowMs: SUPPRESS_WINDOW_MS, durationMs: SUPPRESSED_DURATION_MS,
    });
    if (suppressedNow) suppressSage(pid);
    noteNoise(p);
    p.strikeAt = S.vt;
    log('sage-struck', { playerId: pid, suppressed: isSuppressed() });
    return ok({ targetId: 'sage', damage: STRIKE_DAMAGE, suppressedNow, suppressed: isSuppressed() });
  }

  function strikeImp(pid, p, tid) {
    const ph = phase();
    if (ph !== 'R1' && ph !== 'R2' && ph !== 'R3') return fail('WRONG_PHASE', 'no imps to strike right now');
    const e = impById(tid);
    if (!e) return fail('NOT_FOUND', 'that target is not here');
    if (hops(p.nodeId, e.nodeId) > STRIKE_RANGE_HOPS) return fail('OUT_OF_RANGE', 'too far from the target');
    noteNoise(p);
    p.strikeAt = S.vt;
    e.health = Math.max(0, e.health - STRIKE_DAMAGE);
    const dead = e.health === 0;
    log('enemy-struck', { playerId: pid, targetId: e.id, dead });
    if (dead) {
      S.imps.splice(S.imps.indexOf(e), 1);
      for (const a of S.attacks.filter((x) => x.creatureId === e.id)) dropAttack(a, 'enemy-dead');
      if (ph === 'R1' && !S.rd.tutorialStarted) { S.rd.tutorialStarted = true; startCast(true); } // first imp death = tutorial cast
    }
    return ok({ targetId: e.id, damage: STRIKE_DAMAGE, remainingHealth: e.health, dead });
  }

  function speakFragment(pid, p, cmd) {
    const ph = phase();
    if (ph !== 'R2' && ph !== 'R3') return fail('WRONG_PHASE', 'the name is spoken in R2 (practice) or R3');
    const idx = cmd.fragmentIndex;
    if (!Number.isInteger(idx) || idx < 1 || idx > 3) return fail('INVALID_COMMAND', 'fragmentIndex 1..3 required');
    if (typeof cmd.attemptId !== 'string' || !cmd.attemptId.trim()) return fail('INVALID_COMMAND', 'attemptId required');
    const n = S.name;
    if (!n || cmd.attemptId !== attemptId(n)) return fail('STALE_ATTEMPT', 'this naming attempt has ended');
    if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
    const blocked = () => fail('RITUAL_BLOCKED', 'the ritual has not taken hold');
    if (n.complete || S.vt < n.cooldownUntil) return blocked();
    if (FRAGMENT_NODES[idx - 1] !== p.nodeId) return blocked(); // wrong node
    if (n.namer !== null && n.namer !== pid) return blocked(); // wrong actor
    if (idx <= n.prefix) return blocked(); // duplicate of the current prefix
    if (idx === n.prefix + 1) {
      n.prefix += 1;
      n.revealed[idx - 1] = n.answer[idx - 1]; // a spoken fragment is public for the round, permanently
      n.namer = pid;
      n.namerLastAt = S.vt;
      log('FRAGMENT_SPOKEN', { playerId: pid, index: idx, text: n.answer[idx - 1] });
      if (n.prefix === 3) {
        n.complete = true; // latched: nobody can erase it
        n.namer = null;
        n.namerLastAt = null;
        log('name-complete', {});
      }
      return ok({ accepted: true, progress: n.prefix, complete: n.complete });
    }
    // A legal new index AHEAD of the next one: an accepted wrong order. Public event carries no expected or attempted content.
    nextAttempt(n);
    n.cooldownUntil = S.vt + NAME_RETRY_COOLDOWN_MS;
    log('FRAGMENT_OUT_OF_ORDER', {});
    if (!n.practice) bumpTier();
    return ok({ accepted: false, outOfOrder: true });
  }

  // Only the caller receives the correlation id. Keep it out of the event stream and viewer snapshots.
  function dispatch(pid, cmd, real) {
    const result = kit.dispatch(pid, cmd, real);
    return typeof cmd?.commandId === 'string' ? { ...result, commandId: cmd.commandId } : result;
  }

  function runCommand(pid, cmd) {
    const p = player(pid);
    const ph = phase();
    const isHost = pid === S.host;
    const needAct = () => (p.downed ? fail('PLAYER_DOWNED', 'you are down') : p.stone ? fail('PLAYER_STONE', 'you are turned to stone; a teammate must bless you') : null);
    const blocked = () => fail('RITUAL_BLOCKED', 'the ritual has not taken hold');

    switch (cmd.type) {
      case 'allStop': return doAllStop(pid);
      case 'resume': return kit.resume(pid);
      case 'trackingState': return setTrackingState(pid, cmd.state);
      case 'begin': {
        if (!isHost) return fail('NOT_HOST', 'only the host can begin');
        if (ph !== 'LOBBY') return fail('WRONG_PHASE', `cannot begin from ${ph}`);
        const n = S.players.size;
        if (n < MIN_PLAYERS || n > MAX_PLAYERS) return fail('INVALID_PARTY', 'host begin locks 1-8 seats');
        if (!playersSorted().every((x) => x.connected)) return fail('SEATS_NOT_CONNECTED', 'every reserved seat must be connected to begin');
        const layoutOk = kit.validateLayout(S.graph);
        if (!layoutOk.ok) return layoutOk;
        S.N = n;
        S.solo = n === 1;
        S.quotas = quotasFor(n);
        S.boss.maxHp = S.solo ? BOSS_HP_SOLO : BOSS_HP_PARTY;
        S.boss.hp = S.boss.maxHp;
        S.camp = CAMP.createCampaign(DEFINITION_ID, 'PROGRESSIVE', {
          runId: `sage-${S.opts.roomId}-${S.opts.seed}`,
          hostActorId: S.host,
          layoutId: S.opts.roomId,
          partyAtStart: playersSorted().map((x) => x.id),
          seed: S.opts.seed,
          now: S.real,
        });
        log('begin', { scenarioId: SCENARIO_ID, players: n, bossHpMax: S.boss.maxHp, solo: S.solo, placements: S.quotas.placements.slice(), minRetained: S.quotas.minRetained });
        return ok({
          phase: phase(), bossHpMax: S.boss.maxHp, soloHard: S.solo, soloNotice: S.solo ? 'solo: hard' : null,
          quotas: clone(S.quotas), roundLimitMs: ROUND_LIMIT_MS,
        });
      }
      case 'start': {
        if (!isHost) return fail('NOT_HOST', 'only the host can start the haunt');
        if (ph !== 'PREP') return fail('WRONG_PHASE', `cannot start from ${ph}`);
        if (!playersSorted().every((x) => x.connected)) return fail('SEATS_NOT_CONNECTED', 'every reserved seat must be connected to start');
        S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep.PREP, { ready: true }, S.real);
        kit.syncPhase();
        log('start', {});
        return ok({ phase: phase() });
      }
      case 'skipBreather': return kit.skipBreather(pid);
      case 'move': {
        const d = needAct(); if (d) return d;
        if (ph === 'LOBBY') return fail('NOT_STARTED', 'the host has not begun the haunt');
        if (TERMINAL.includes(ph)) return fail('HAUNT_OVER', `the haunt is ${ph}`);
        if (!MOVING.includes(ph)) return fail('WRONG_PHASE', `cannot move during ${ph}`);
        if (typeof cmd.toNodeId !== 'string' || !cmd.toNodeId.trim()) return fail('INVALID_COMMAND', 'toNodeId required');
        const target = S.graph.get(cmd.toNodeId.trim());
        if (!target) return fail('UNKNOWN_NODE', `node ${cmd.toNodeId} does not exist`);
        if (target.forbidden) return fail('FORBIDDEN_NODE', `${target.id} is not playable`);
        if (!S.graph.get(p.nodeId).connections.includes(target.id)) return fail('NOT_ADJACENT', `${target.id} is not connected to ${p.nodeId}`);
        cancelHold(pid, 'bearer-moved'); // leaving an anchor interrupts the channel
        cancelRevivesBy(pid, 'bearer-moved');
        p.nodeId = target.id;
        p.stillSince = null; // movement resets stillness
        log('player-moved', { playerId: pid, nodeId: target.id });
        return ok({ nodeId: target.id });
      }
      case 'pickupItem':
      case 'dropItem': {
        const guard = () => needAct() || (isBusy(pid) ? fail('ALREADY_CHANNELLING', 'already performing a hold or revive') : null);
        const pickup = cmd.type === 'pickupItem';
        const r = pickup ? kit.pickupItem(pid, cmd, { guard, capacity: ITEM_CAPACITY }) : kit.dropItem(pid, cmd, { guard });
        // An item probe must not reveal another hero's inventory or a remote staging node.
        if (pickup && r.err && ['UNKNOWN_ITEM', 'ITEM_NOT_STAGED', 'WRONG_NODE'].includes(r.err.error.code)) {
          return fail('ITEM_UNAVAILABLE', 'that item is not available here');
        }
        if (r.err) return r.err;
        if (pickup) noteNoise(p);
        plog(pickup ? 'item-picked-up' : 'item-dropped', { playerId: pid, itemId: r.item.id, nodeId: p.nodeId });
        return ok({ itemId: r.item.id, inventory: kit.inventoryOf(pid) });
      }
      case 'reportMotion': {
        // Trusted pose-derived stillness only (never a client total): one boolean per pose sample.
        if (typeof cmd.isStill !== 'boolean') return fail('INVALID_COMMAND', 'isStill boolean required');
        if (cmd.isStill) {
          if (p.stillSince === null || p.lastPoseAt === null || S.vt - p.lastPoseAt > POSE_GAP_MS) p.stillSince = S.vt;
          // Silence extinguishes the ping. Moving later cannot bring an old strike back to life.
          if (S.vt - p.stillSince >= STILL_MS) {
            p.noiseAt = null;
            p.noiseNode = null;
          }
        } else p.stillSince = null;
        p.lastPoseAt = S.vt;
        return ok({});
      }
      case 'submitFragment':
      case 'speakFragment': {
        const d = needAct(); if (d) return d;
        return speakFragment(pid, p, cmd);
      }
      case 'placeWard': {
        const d = needAct(); if (d) return d;
        if (ph !== 'R2') return fail('WRONG_PHASE', 'Wards are placed in R2');
        if (roleBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold, revive or naming sequence');
        if (!S.quotas.placements.includes(p.nodeId)) return fail('NOT_REQUIRED', 'no placement is required here');
        if (S.placed[p.nodeId]) return fail('WARD_PLACED', 'a Ward already stands here');
        if (holdsOrdered().some((c) => c.kind === 'sage-place' && c.nodeId === p.nodeId)) return fail('WARD_OCCUPIED', 'another player is placing here');
        const r = startHold(pid, p, 'sage-place', p.nodeId, PLACE_DURATION_MS);
        if (r.err) return r.err;
        log('ward-placement-started', { playerId: pid, nodeId: p.nodeId });
        return ok(holdResult(r.ch));
      }
      case 'finishPlaceWard': {
        const d = needAct(); if (d) return d;
        if (ph !== 'R2') return fail('WRONG_PHASE', 'Wards are placed in R2');
        const r = requireOwnHold(pid, 'sage-place', cmd, true);
        if (r.err) return r.err;
        const node = r.ch.nodeId;
        if (p.nodeId !== node || S.placed[node] || !S.quotas.placements.includes(node)) { cancelHold(pid, 'invalidated'); return fail('HOLD_INTERRUPTED', 'the placement was interrupted'); }
        S.holds.delete(pid);
        S.placed[node] = true; // permanent for this run: no HP, no repair, no dependency on the planter
        log('WARD_PREPLACED', { playerId: pid, nodeId: node });
        return ok({ completed: true, nodeId: node });
      }
      case 'beginWard': {
        const d = needAct(); if (d) return d;
        if (ph !== 'R3') return fail('WRONG_PHASE', 'Wards are held in R3');
        if (isBossDone()) return fail('ALREADY_COMPLETED', 'the sage is already banished');
        if (roleBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold, revive or naming sequence');
        if (!WARD_NODES.includes(p.nodeId)) return fail('WRONG_NODE', 'stand at a Ward node');
        if (S.placed[p.nodeId]) return fail('WARD_PLACED', 'this Ward is already placed');
        if (wardHolderAt(p.nodeId)) return fail('WARD_OCCUPIED', 'another player holds this Ward');
        const r = startHold(pid, p, 'sage-ward', p.nodeId, 0); // immediately active; no elapsed completion
        if (r.err) return r.err;
        log('ward-hold-started', { playerId: pid, nodeId: p.nodeId });
        return ok(holdResult(r.ch));
      }
      case 'finishWard': {
        const d = needAct(); if (d) return d;
        if (ph !== 'R3') return fail('WRONG_PHASE', 'Wards are held in R3');
        const r = requireOwnHold(pid, 'sage-ward', cmd, false);
        if (r.err) return r.err;
        cancelHold(pid, 'released');
        return ok({ released: true, nodeId: r.ch.nodeId });
      }
      case 'beginBanish': {
        const d = needAct(); if (d) return d;
        if (ph !== 'R3') return fail('WRONG_PHASE', 'the Banish is cast in R3');
        if (isBossDone()) return fail('ALREADY_COMPLETED', 'the sage is already banished');
        if (roleBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold, revive or naming sequence');
        if (p.nodeId !== SAGE_NODE) return fail('WRONG_NODE', `move to ${SAGE_NODE} to cast the Banish`);
        if (holdByKind('sage-banish')) return fail('BANISH_IN_PROGRESS', 'another player is already the Banisher');
        if (!S.name || !S.name.complete || !bothWardsActive()) { plog('banish-blocked', { playerId: pid, nameComplete: Boolean(S.name && S.name.complete) }); return blocked(); }
        const r = startHold(pid, p, 'sage-banish', SAGE_NODE, BANISH_DURATION_MS);
        if (r.err) return r.err;
        S.banishCredit = 0;
        log('banish-hold-started', { playerId: pid, nodeId: SAGE_NODE });
        return ok(holdResult(r.ch, { creditMs: 0, paused: false }));
      }
      case 'finishBanish': {
        const d = needAct(); if (d) return d;
        if (ph !== 'R3') return fail('WRONG_PHASE', 'the Banish is cast in R3');
        const r = requireOwnHold(pid, 'sage-banish', cmd, false);
        if (r.err) return r.err;
        // Credit never completes by wall time: >= 2000 credited ms AND both Wards active AT RECEIPT (a paused Banish is rejected).
        if (!kit.rosterStatus().settled || !S.name || !S.name.complete || p.nodeId !== SAGE_NODE || !bothWardsActive() || S.banishCredit < BANISH_DURATION_MS) {
          plog('banish-blocked', { playerId: pid, creditMs: S.banishCredit });
          return blocked();
        }
        S.holds.delete(pid);
        S.banishCredit = 0;
        S.boss.damageTaken += STRIKE_DAMAGE; // Banish contributes base 20 through the same ledger, once, then wins
        S.boss.hp = Math.max(0, S.boss.hp - STRIKE_DAMAGE);
        S.boss.banished = true;
        S.boss.banishedBy = pid;
        S.boss.banishedAt = S.vt;
        damageWindow.clear(S.boss);
        S.boss.outcome = BANISHED_OUTCOME;
        S.boss.completedAt = S.vt;
        log('SAGE_BANISHED', { playerId: pid, nodeId: SAGE_NODE, outcome: BANISHED_OUTCOME });
        return ok({ completed: true, banished: true, outcome: BANISHED_OUTCOME, nodeId: SAGE_NODE });
      }
      case 'blessStone': {
        const d = needAct(); if (d) return d;
        if (!PLAY.includes(ph)) return fail('WRONG_PHASE', 'Bless is performed during a round');
        if (roleBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold, revive or naming sequence');
        if (typeof cmd.targetId !== 'string' || !cmd.targetId.trim()) return fail('INVALID_COMMAND', 'targetId required');
        if (cmd.itemId !== undefined && cmd.itemId !== blessItemId(pid)) return fail('ITEM_NOT_OWNED', 'you can only use your own Bless stone');
        const t = player(cmd.targetId.trim());
        if (!t) return fail('UNKNOWN_PLAYER', `unknown player ${cmd.targetId}`);
        if (t.id === pid) return fail('CANNOT_BLESS_SELF', 'a stone player cannot bless themselves');
        if (!t.stone) return fail('NOT_STONE', 'that player is not turned to stone');
        if (!t.connected) return fail('NOT_CONNECTED', 'that player is not connected');
        if (p.nodeId !== t.nodeId) return fail('WRONG_NODE', 'stand at the stone player\'s node to bless them');
        if (S.vt < p.blessReadyAt) return fail('BLESS_COOLDOWN', 'your Bless stone is cooling down');
        if (holdsOrdered().some((c) => c.kind === 'sage-bless' && c.targetId === t.id)) return fail('BLESS_IN_PROGRESS', 'that player is already being blessed');
        const r = startHold(pid, p, 'sage-bless', p.nodeId, BLESS_DURATION_MS, { itemId: blessItemId(pid), typeId: 'BLESS_STONE', targetId: t.id });
        if (r.err) return r.err;
        log('bless-hold-started', { playerId: pid, targetId: t.id, nodeId: p.nodeId });
        return ok(holdResult(r.ch, { targetId: t.id, itemId: blessItemId(pid) }));
      }
      case 'finishBlessStone': {
        const d = needAct(); if (d) return d;
        if (!PLAY.includes(ph)) return fail('WRONG_PHASE', 'Bless is performed during a round');
        const r = requireOwnHold(pid, 'sage-bless', cmd, true);
        if (r.err) return r.err;
        const t = player(r.ch.targetId);
        if (!t || !t.stone || !t.connected || t.nodeId !== p.nodeId || S.vt < p.blessReadyAt) { // recheck at finish
          cancelHold(pid, 'invalidated');
          return fail('HOLD_INTERRUPTED', 'the bless was interrupted');
        }
        S.holds.delete(pid);
        unstone(t, 'blessed');
        p.blessReadyAt = S.vt + BLESS_COOLDOWN_MS; // cooldown on success only
        log('stone-freed', { playerId: pid, targetId: t.id, nodeId: p.nodeId });
        return ok({ completed: true, targetId: t.id, nodeId: p.nodeId });
      }
      case 'holdAck': {
        if (S.holds.has(pid) && typeof cmd.channelId !== 'string') return fail('INVALID_COMMAND', 'channelId required');
        return kit.holdAck(pid, cmd);
      }
      case 'cancel': {
        if (S.holds.has(pid) && typeof cmd.channelId !== 'string') return fail('INVALID_COMMAND', 'channelId required');
        return kit.cancelCommand(pid, cmd);
      }
      case 'sidestep': {
        const d = needAct(); if (d) return d;
        if (!PLAY.includes(ph)) return fail('WRONG_PHASE', 'sidestep during a round');
        if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
        const aimed = S.attacks.filter((a) => a.targetId === pid && a.gen === S.stopGeneration);
        if (!aimed.length) return fail('NO_CHARGE', 'no imp attack is aimed at you');
        const close = aimed.filter((a) => a.hitAt - S.vt <= SIDESTEP_WINDOW_MS);
        if (!close.length) return fail('TOO_EARLY', 'sidestep in the last 500 ms before the hit');
        for (const a of close) { dropAttack(a, 'sidestepped'); }
        noteNoise(p);
        return ok({ evaded: close.length });
      }
      case 'strike': {
        const d = needAct(); if (d) return d;
        if (!PLAY.includes(ph)) return fail('WRONG_PHASE', 'strike during a round');
        if (typeof cmd.targetId !== 'string' || !cmd.targetId.trim()) return fail('INVALID_COMMAND', 'targetId required');
        if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
        if (p.strikeAt !== null && S.vt - p.strikeAt < STRIKE_COOLDOWN_MS) return fail('COOLDOWN', 'strike is cooling down');
        const tid = cmd.targetId.trim();
        return tid === 'sage' ? strikeSage(pid, p) : strikeImp(pid, p, tid);
      }
      case 'revive': {
        const d = needAct(); if (d) return d;
        if (!PLAY.includes(ph)) return fail('WRONG_PHASE', 'no revives outside a round');
        if (roleBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold, revive or naming sequence');
        const t = player(cmd.targetId);
        if (!t || t.id === pid || !t.downed) return fail('NOT_DOWNED', 'target is not down');
        if (!t.connected) return fail('NOT_CONNECTED', 'target player is not connected');
        if (hops(p.nodeId, t.nodeId) > 1) return fail('WRONG_NODE', 'reach the downed player first');
        if (S.revives.some((r) => r.targetId === t.id)) return fail('ALREADY_REVIVING', 'already being revived');
        S.revives.push({ reviverId: pid, targetId: t.id, startedAt: S.vt, completeAt: S.vt + REVIVE_MS });
        noteNoise(p); // a revive start is a noise event
        log('revive-started', { reviverId: pid, targetId: t.id });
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

  // ------------------------------------------------------------ snapshot (strict per-viewer privacy)
  function publicRoles(pid) {
    const roles = [];
    if (isNamer(pid)) roles.push('namer');
    const h = S.holds.get(pid);
    if (h) {
      if (h.kind === 'sage-ward') roles.push(h.nodeId === WARD_DOOR_NODE ? 'ward-door' : 'ward-mirror');
      else if (h.kind === 'sage-banish') roles.push('banisher');
      else if (h.kind === 'sage-place') roles.push('placer');
      else if (h.kind === 'sage-bless') roles.push('blesser');
    }
    return roles;
  }

  function wardView(node) {
    const holder = wardHolderAt(node);
    return { nodeId: node, state: S.placed[node] ? 'placed' : holder ? 'held' : 'open', holderId: holder ? holder.playerId : null };
  }

  function nameView() {
    const n = S.name;
    if (!n) return null;
    return {
      attemptId: attemptId(n),
      practice: n.practice,
      progress: n.prefix,
      revealed: n.revealed.slice(), // spoken texts only: permanent public for the round
      complete: n.complete,
      namerId: n.namer,
      cooldownRemainingMs: Math.max(0, n.cooldownUntil - S.vt),
      nodes: FRAGMENT_NODES.slice(),
    };
  }

  function getSnapshot(pid, opts) {
    const ph = phase();
    const me = pid ? player(pid) : null;
    const myHold = me ? S.holds.get(me.id) || null : null;
    const suppressed = isSuppressed();
    const hold = myHold ? kit.holdView(myHold) : null;
    if (hold && hold.kind === 'sage-banish') {
      hold.remainingMs = Math.max(0, BANISH_DURATION_MS - S.banishCredit);
      hold.completeAt = S.vt + hold.remainingMs; // earliest finish if both Wards stay up from now
      hold.paused = !bothWardsActive();
    }
    const d = me ? distMap(me.nodeId) : null;

    const players = playersSorted().map((p) => ({
      id: p.id, name: p.name, nodeId: p.nodeId, connected: p.connected, downed: p.downed, stone: p.stone, roles: publicRoles(p.id),
    }));

    const nodes = Array.from(S.graph.values()).map((n) => ({
      id: n.id, label: n.label, tags: n.tags.slice(), forbidden: n.forbidden, connections: n.connections.slice(),
    }));

    const enemies = S.imps.map((e) => ({ id: e.id, kind: 'imp', nodeId: e.nodeId, health: e.health, alive: true }));
    const strikeTargets = [];
    if (me && !me.downed && !me.stone && PLAY.includes(ph)) {
      for (const e of S.imps) if ((d.has(e.nodeId) ? d.get(e.nodeId) : Infinity) <= STRIKE_RANGE_HOPS) strikeTargets.push(e.id);
      if (ph === 'R3' && !suppressed && !isBossDone() && (d.has(SAGE_NODE) ? d.get(SAGE_NODE) : Infinity) <= STRIKE_RANGE_HOPS) strikeTargets.push('sage');
    }

    // Local fragment text: ONLY the viewer's own `you`, only while able on that fragment's node during R2/R3.
    let fragment = null;
    if (me && S.name && (ph === 'R2' || ph === 'R3') && isAble(me)) {
      const i = FRAGMENT_NODES.indexOf(me.nodeId);
      if (i !== -1) fragment = { index: i + 1, text: S.name.answer[i] };
    }

    const banisher = holdByKind('sage-banish');
    const banishView = (ph === 'R3' || (ph === 'STOPPED' && activeLogicalPhase() === 'R3'))
      ? {
        holderId: banisher ? banisher.playerId : null,
        creditMs: banisher ? S.banishCredit : 0,
        durationMs: BANISH_DURATION_MS,
        paused: Boolean(banisher) && !bothWardsActive(),
      }
      : null;

    const snap = {
      type: 'snapshot',
      scenarioId: SCENARIO_ID,
      at: S.vt,
      stopGeneration: S.stopGeneration,
      round: { id: 'SAGE', scenarioId: SCENARIO_ID, state: ph, complete: TERMINAL.includes(ph) && ph !== 'STOPPED' },
      stop: kit.stopView(),
      you: me ? {
        id: me.id,
        name: me.name,
        nodeId: me.nodeId,
        hp: me.hp,
        sanity: me.sanity,
        downed: me.downed,
        stone: me.stone,
        connected: me.connected,
        trackingState: me.trackingState,
        trackingImmune: me.trackingImmune,
        bless: { itemId: blessItemId(me.id), readyInMs: Math.max(0, me.blessReadyAt - S.vt) },
        inventory: kit.inventoryOf(me.id),
        nearbyItems: Array.from(S.items.values()).filter((it) => it.state === 'STAGED' && it.nodeId === me.nodeId).map((it) => it.id).sort(),
        fragment,
        hold,
      } : null,
      players,
      nodes,
      sage: {
        nodeId: SAGE_NODE,
        hp: S.boss.hp,
        maxHp: S.boss.maxHp,
        hpVestigial: true,
        suppressed,
        suppressedRemainingMs: suppressed ? Math.max(0, S.boss.suppressedUntil - S.vt) : 0,
        suppressionThreshold: SUPPRESS_DAMAGE,
        banished: S.boss.banished,
        outcome: S.boss.outcome,
      },
      creature: { species: 'dark-sage', nodeId: SAGE_NODE, frozen: true },
      haunt: {
        scenarioId: SCENARIO_ID,
        phase: ph,
        host: S.host,
        hostPaused: S.hostPaused,
        pauseReason: S.hostPaused ? 'host-disconnected' : null,
        minPlayers: MIN_PLAYERS,
        soloHard: soloHard(),
        soloNotice: soloHard() ? 'solo: hard' : null,
        quotas: clone(lobbyQuotas()),
        round: {
          limitMs: ROUND_LIMIT_MS,
          remainingMs: S.roundDeadlineAt === null ? null : Math.max(0, S.roundDeadlineAt - S.vt),
        },
        name: nameView(),
        tier: S.tier,
        dreadRadius: dreadRadius(),
        impCount: S.imps.length,
        wards: { door: wardView(WARD_DOOR_NODE), mirror: wardView(WARD_MIRROR_NODE) },
        placements: { required: S.quotas ? S.quotas.placements.slice() : [], placed: WARD_NODES.filter((n) => S.placed[n]) },
        banish: banishView,
        cast: S.cast ? { castId: S.cast.id, targetId: S.cast.targetId, resolveInMs: Math.max(0, S.cast.resolveAt - S.vt) } : null,
        stoned: stoneHeroes().map((p) => p.id),
        breather: ph.startsWith('BREATHER') ? { remainingMs: Math.max(0, BREATHER_MS - S.breatherElapsed) } : null,
        wave: activeLogicalPhase() === 'R2' ? { index: S.rd.wave, total: R2_WAVES } : null,
        enemies,
        strikeTargets,
        attacks: S.attacks.map((a) => ({ id: a.id, creatureId: a.creatureId, targetId: a.targetId, hitInMs: Math.max(0, a.hitAt - S.vt) })),
        revives: S.revives.map((r) => ({ reviverId: r.reviverId, targetId: r.targetId, remainingMs: Math.max(0, r.completeAt - S.vt) })),
      },
    };
    if (opts && opts.director === true) {
      // Director/host view only: the secret strings, noise records and the private log. Never served to a player.
      snap.director = {
        name: S.name ? { round: S.name.round, answer: S.name.answer.slice() } : null,
        noise: playersSorted().map((p) => ({ id: p.id, noiseAt: p.noiseAt, noiseNode: p.noiseNode, stillSince: p.stillSince })),
        castN: S.castN,
        soloThawUsed: S.soloThawUsed,
        privateLog: clone(S.privateLog),
      };
    }
    return snap;
  }

  // ------------------------------------------------------------ checkpoint / restore
  // Server-private full state (carries the answer strings and the private log): persisted, never served to a client. The
  // result is a deep clone, so it can never change when the engine keeps running.
  function checkpoint() {
    return clone(Object.assign({ v: 1, scenarioId: SCENARIO_ID, opts: S.opts }, kit.checkpointCore(), {
      N: S.N,
      solo: S.solo,
      quotas: S.quotas,
      placed: S.placed,
      items: Array.from(S.items.values()),
      name: S.name,
      tier: S.tier,
      imps: S.imps,
      impSerial: S.impSerial,
      spawnCursor: S.spawnCursor,
      attacks: S.attacks,
      atkN: S.atkN,
      cast: S.cast,
      castN: S.castN,
      rd: S.rd,
      boss: S.boss,
      banishCredit: S.banishCredit,
      soloThawUsed: S.soloThawUsed,
      revives: S.revives,
      roundDeadlineAt: S.roundDeadlineAt,
      nextBeatAt: S.nextBeatAt,
      nextDreadAt: S.nextDreadAt,
    }));
  }

  function restore(cp, realNow) {
    const c = clone(typeof cp === 'string' ? JSON.parse(cp) : cp);
    S = build(c.opts);
    kit.restoreCore(c, seatDefaults, realNow);
    if (c.items) S.items = new Map(c.items.map((it) => [it.id, it]));
    S.N = c.N || 0;
    S.solo = Boolean(c.solo);
    S.quotas = c.quotas || null;
    S.placed = Object.assign({ [WARD_DOOR_NODE]: false, [WARD_MIRROR_NODE]: false }, c.placed || {});
    S.name = c.name || null;
    if (S.name && S.name.attempt === undefined) S.name.attempt = 1;
    S.tier = c.tier || 0;
    S.imps = c.imps || [];
    S.impSerial = c.impSerial || 0;
    S.spawnCursor = c.spawnCursor || 0;
    S.attacks = c.attacks || [];
    S.atkN = c.atkN || 0;
    S.cast = c.cast || null;
    S.castN = c.castN || 0;
    S.rd = Object.assign(freshRound(), c.rd || {});
    S.boss = Object.assign({}, S.boss, c.boss || {});
    if (c.hitWindow) S.boss.hits = c.hitWindow; // checkpoints from before the rolling-window migration
    S.banishCredit = c.banishCredit || 0;
    S.soloThawUsed = Boolean(c.soloThawUsed);
    S.revives = c.revives || [];
    S.roundDeadlineAt = c.roundDeadlineAt ?? null;
    S.nextBeatAt = c.nextBeatAt ?? null;
    S.nextDreadAt = c.nextDreadAt ?? null;
    kit.expireHolds();
    if (!S.hostPaused && !S.stopped) validateChannels();
    return api;
  }

  S = build(options);
  const api = {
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
  createSageHaunt,
  createHaunt: createSageHaunt,
  SCENARIO_ID,
  DEFINITION_ID,
  BANISHED_OUTCOME,
  ALL_TRANSFORMED_OUTCOME,
  PARTY_WIPED_OUTCOME,
  INSUFFICIENT_ROSTER_OUTCOME,
  ROUND_TIME_UP_OUTCOME,
  FRAGMENT_NODES,
  WARD_DOOR_NODE,
  WARD_MIRROR_NODE,
  WARD_NODES,
  SAGE_NODE,
  PLAYABLE_NODES,
  SPAWN_CYCLE,
  ITEM_CAPACITY,
  MIN_PLAYERS,
  MAX_PLAYERS,
  PLACE_DURATION_MS,
  BANISH_DURATION_MS,
  BLESS_DURATION_MS,
  BLESS_COOLDOWN_MS,
  TUTORIAL_STONE_MS,
  SOLO_THAW_MS,
  CAST_TELL_MS,
  CAST_BEAT_MS,
  NOISE_WINDOW_MS,
  STILL_MS,
  POSE_GAP_MS,
  NAMER_IDLE_MS,
  NAME_RETRY_COOLDOWN_MS,
  TIER_CAP,
  DREAD_EVERY_MS,
  DREAD_SANITY,
  ROUND_LIMIT_MS,
  BOSS_HP_PARTY,
  BOSS_HP_SOLO,
  STRIKE_DAMAGE,
  STRIKE_COOLDOWN_MS,
  SUPPRESS_DAMAGE,
  SUPPRESS_WINDOW_MS,
  SUPPRESSED_DURATION_MS,
  IMP_HEALTH,
  IMP_DAMAGE,
  IMP_MOVE_EVERY_MS,
  IMP_ATTACK_EVERY_MS,
  IMP_TELL_MS,
  SIDESTEP_WINDOW_MS,
  R1_IMP_COUNT,
  R2_WAVES,
  IMPS_PER_WAVE,
  PLAYER_HP,
  PLAYER_SANITY,
  REVIVE_MS,
  REVIVE_HP,
  REVIVE_SANITY,
  HOLD_LEASE_MS,
  BREATHER_MS,
  DISCONNECT_GRACE_MS,
  MAX_CATCHUP_MS,
  TRACKING_IMMUNITY_DELAY_MS,
  FRAGMENT_POOL,
  quotasFor,
};
