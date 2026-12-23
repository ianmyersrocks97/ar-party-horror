'use strict';

/*
 * The Head Comes Up full-haunt authoritative loop director (H7-02.kraken-head, Kraken). Engine slug `kraken`.
 * Built on haunt-kit.js exactly like guardian-/flood-/brute-haunt.js: the haunt owns state S, the kit owns the clock, phases,
 * ALL-STOP, seats, holds, command envelope/replay, judgement gate and checkpoint core.
 *
 * Binding spec: C:/haunt-work/wave14/specs/H7-02-kraken.md (every number is tagged there: SOURCE / LOCKED / DESIGN DRAFT).
 *
 * Flow: LOBBY (impossible-solo declared here) -> begin (3+ seats, N+2 blessed-water flasks staged at hall, traitor drawn when N >= 4)
 *   -> PREP -> start
 *   R1  three tentacle-tips. Clear = all dead.
 *   R2  wave one: two tips. Wave two (immediately after wave one clears): two tips + a rehearsal crush that denies hall-fork.
 *       Clear = four dead AND the denial cleared by a clear hold.
 *   R3  the head comes up at the window (mouth). A crush denies hall-fork (clear it first, 2 s). Two or more light holds at the
 *       window run a lit overlap; a third player throws blessed water (3 hits inside the overlap); after the overlap has run
 *       5000 ms a light holder confirms: KRAKEN_BANISHED. 50 damage in 5 s sinks the head for 12 s; three recoveries lose.
 *       A hidden traitor (N >= 4) can gutter one other light once for 4000 ms; the identity is revealed in the debrief only.
 */

const { buildGraph } = require('./engine.js');
const fixture = require('./fixture.js');
const contract = require('../minotaur-scene/sandbox/contract.cjs');
const CAMP = require('../minotaur-scene/sandbox/content/campaign-lifecycle.cjs');
const FINALES = require('../minotaur-scene/sandbox/content/haunt-finales-wave2.json');

const {
  createHauntKit, damageWindow, freshNonce, mixSeed32, normalizeNonce, floorMs, clone, fail, ok,
  PLAY, MOVING, TERMINAL,
  HOLD_LEASE_MS, BREATHER_MS, DISCONNECT_GRACE_MS, MAX_PLAYERS, MAX_CATCHUP_MS,
} = require('./haunt-kit.js');
const { soak, force } = require('./haunt-shop.js');

const SLICE = ((FINALES && FINALES.scenarios) || []).find((s) => s.id === 'H7-02.kraken-head');
const roleNode = (name, fallback) => (SLICE && SLICE.roles && SLICE.roles[name]) || fallback;

const SCENARIO_ID = 'H7-02.kraken-head';
const DEFINITION_ID = 'campaign.tribute-is-due.draft';
const WIN_OUTCOME = 'KRAKEN_BANISHED';
const KRAKEN_TIME_UP_OUTCOME = 'KRAKEN_TIME_UP';
const RECOVERED_X3_OUTCOME = 'KRAKEN_RECOVERED_X3';
const PARTY_WIPED_OUTCOME = 'PARTY_WIPED';
const INSUFFICIENT_ROSTER_OUTCOME = 'INSUFFICIENT_ROSTER';
const ROUND_TIME_UP_OUTCOME = 'ROUND_TIME_UP';

const WINDOW_NODE = roleNode('kraken-light-a', 'mouth'); // SOURCE slice: both lights and the water stand at mouth
const DENIED_NODE = roleNode('kraken-clear', 'hall-fork'); // SOURCE slice: the tentacle-denied node
const LIGHT_ROLES = ['kraken-light-a', 'kraken-light-b'];
const CLEAR_MS = SLICE && Number.isInteger(SLICE.clearDurationMs) ? SLICE.clearDurationMs : 2000; // SOURCE: 2 s
const LIGHT_MS = 5000; // DESIGN DRAFT: no source value; the sibling's 5 s seal
const LIGHTS_REQUIRED = 2; // SOURCE: two light-holders
const WATER_HITS = 3; // DESIGN DRAFT: no source count
const THROW_COOLDOWN_MS = 1000; // DESIGN DRAFT
const WATER_CAPACITY = 3; // DESIGN DRAFT: one carrier can supply every hit
const WATER_SPARE = 2; // DESIGN DRAFT: N + 2 flasks at hall
const WATER_RESTOCK_MS = 10000; // DESIGN DRAFT: a new flask every 10 s while fewer than WATER_HITS flasks lie on the floor at hall
const WATER_CAP_SLACK = 3; // DESIGN DRAFT (r1 ruling): flasks in play never exceed N + 3, so a hoard cannot grow forever and cannot starve the floor either
const BURNS_REQUIRED = 5; // DESIGN DRAFT (r1 pacing): the head must be burned back five times; each burn is a full lit overlap + three hits + a re-cleared denial
const BURN_DOWN_MS = 20000; // DESIGN DRAFT (r1 pacing): the head stays sunk after a burn while the coil thickens and the crush lands again
const WATER_TYPE = 'BLESSED_WATER';
const STOCK_NODE = 'hall';
const SPAWN_NODE = 'hall';
const SPAWN_CYCLE = ['corner-a', 'corner-b', 'spine']; // DESIGN DRAFT (shared): repeating support spawn order
const MIN_PLAYERS = 3; // SOURCE slice minPlayers; impossible solo
const TRAITOR_MIN_PARTY = 4; // DESIGN DRAFT
const GUTTER_MS = 4000; // DESIGN DRAFT
const SABOTAGE_RANGE_HOPS = 1; // DESIGN DRAFT

const BOSS_HP_PARTY = 200; // LOCKED
const BOSS_HP_SOLO = 100; // LOCKED (moot: the haunt is impossible solo)
const BOSS_DAMAGE = 20; // LOCKED
const SUPPRESS_DAMAGE = 50; // LOCKED stun threshold: 50 damage ...
const SUPPRESS_WINDOW_MS = 5000; // ... in 5 s
const SUPPRESSED_DURATION_MS = 12000; // DESIGN DRAFT overseer ruling (includes the 2 s stun)
const MAX_RECOVERIES = 3; // overseer ruling: 3 recoveries lose
const BOSS_DODGE = 0.1; // DESIGN DRAFT: L02 R3 H7 "Dodge 10%"
const MIN_DISTINCT_STRIKERS = 2; // overseer ruling r1: with a traitor possible (4+ seats) a stun needs two distinct strikers
const TENTACLE_STUN_MS = 2000; // SOURCE "stun-only" + LOCKED 2 s stun class

const KRAKEN_LIMIT_MS = 300000; // DESIGN DRAFT (r1 pacing: ordinary play is ~90-180 s, the limit is the anti-stall backstop)
const ROUND_LIMIT_MS = 300000; // DESIGN DRAFT shared anti-stall backstop (R1, R2)
const CRUSH_TELL_MS = 3500; // DESIGN DRAFT (tell >= 1000 LOCKED)
const CRUSH_RETRY_MS = 5000; // DESIGN DRAFT: roster unsettled / telegraph dropped
const LASH_EVERY_MS = 8000; // DESIGN DRAFT (Talos cycle precedent)
const LASH_TELL_MS = 1500;

const SWARM_HP = 20; // LOCKED swarm
const SWARM_DAMAGE = 10; // LOCKED swarm
const ENEMY_MOVE_MS = 4000; // DESIGN DRAFT (shared)
const ENEMY_ATTACK_FIRST_MS = 6000;
const ENEMY_ATTACK_EVERY_MS = 6000;
const ENEMY_TELL_MS = 1000; // LOCKED tells >= 1 s
const SIDESTEP_WINDOW_MS = 500;
const STRIKE_DAMAGE = 20; // LOCKED sword
const PUNCH_DAMAGE = 10; // LOCKED punch
const STRIKE_COOLDOWN_MS = 1000;
const HIT_RANGE_HOPS = 1;
// DESIGN DRAFT (20 Dec polish P2-3): every R3 tentacle owns one slot on a 24-slot beat grid (250 ms apart) anchored at the R3 start. The
// entry coil is spread evenly over the 6000 ms cycle; a burn's new tentacle takes the middle of the largest free gap. Checks stay on that
// grid through recoveries, stuns and late ticks, so no two live tentacles ever start a tell in the same ms (at most N + 4 <= 12 of them).
const TENTACLE_BEAT_SLOT_MS = 250;
const TENTACLE_BEAT_SLOTS = 24; // = ENEMY_ATTACK_EVERY_MS / TENTACLE_BEAT_SLOT_MS
// DESIGN DRAFT (20 Dec polish P2-2): a downed seat with this many live, unstunned tentacles within one hop is "surrounded": a revive in
// place is cancelled by the next hit, so the public hint names the counter (sink the head, revive inside the 12 s freeze).
const SURROUND_TENTACLES = 3;
const SINK_HINT_CODE = 'SINK_THE_HEAD';
const SINK_HINT_TEXT = 'a downed seat is surrounded: strike the head down (50 damage in 5 s) to freeze the coil for 12 s, then revive inside the freeze. It costs one recovery.';

const PLAYER_HP = 100;
const PLAYER_SANITY = 100;
const REVIVE_MS = 3000;
const REVIVE_HP = 50;
const REVIVE_SANITY = 0; // LOCKED: +50 HP, 0 Sanity
const TRACKING_IMMUNITY_DELAY_MS = 2500;

const KIND_LIGHT = 'kraken-light';
const KIND_CLEAR = 'kraken-clear';
const BOSS_ID = 'kraken';
const SOLO_NOTICE = 'impossible solo: the head needs two lights and a thrower (3+ players)';
const KEEP_ATTACKS_REASONS = new Set(['all-stop', 'host-disconnected']); // interrupted attacks are re-telegraphed on resume
const GENERIC_ITEM_ERRORS = new Set(['UNKNOWN_ITEM', 'ITEM_NOT_STAGED', 'WRONG_NODE', 'BAG_FULL', 'ITEM_NOT_CARRIED']);

// Independent counter-based hidden streams (never derived from player answers).
const SALT_TRAITOR = 0x5a17a170 | 0;
const SALT_DODGE = 0x3d0d9e11 | 0;

const cmpStr = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const numSuffix = (id) => Number(String(id).replace(/^\D+/, '')) || 0;

function createKrakenHaunt(options = {}) {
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
      holdPriority: (ch) => (ch.kind === KIND_LIGHT ? 1 : 0),
      isChannelling: (pid) => S.revives.some((r) => r.reviverId === pid),
      onResume: () => retelegraph(),
      onPhaseEnter: (ph) => enterPhase(ph),
      onHoldCancelled: (ch) => {
        syncLit();
      },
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
      traitorId: null, // SERVER-ONLY secret (drawn at begin, N >= 4)
      sabotage: { used: false, targetId: null, at: null },
      gutter: null, // { targetId, holdId, until }: PUBLIC (who is dimmed, never who dimmed it)
      lit: { since: null, hits: 0, throwers: [] }, // collective overlap clock + banked water hits + this overlap's throwers (reset together)
      restingThrowers: [], // the seats that threw in the LAST burn (public): they cannot throw in the next one (the role rotates)
      items: new Map(),
      waterN: 0,
      restockAt: null,
      enemies: [],
      serialN: 0,
      spawnCursor: 0,
      attacks: [],
      atkN: 0,
      boss: {
        present: false, nodeId: WINDOW_NODE, state: 'UP', hp: BOSS_HP_PARTY, maxHp: BOSS_HP_PARTY,
        recoveries: 0, burns: 0, burn: null, nextLashAt: null, hitWindow: [], fall: null, fallN: 0, outcome: null,
      },
      crush: { state: 'idle', dueAt: null }, // idle | wait | tell | denied | cleared
      round: { startedAt: 0, deadlineAt: null, wave: 0 },
      revives: [],
      strikeAt: {},
      throwAt: {},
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
  const partyN = () => (S.camp ? S.camp.partyAtStart.length : S.players.size);
  const traitorMode = () => (partyN() >= TRAITOR_MIN_PARTY ? 'hidden' : 'none');
  const able = (p) => Boolean(p) && !p.downed && p.connected && p.trackingState === 'tracking';
  const ablePlayers = () => playersSorted().filter(able);
  // A live hold is never a valid hostile target (overseer re-board lesson) ... except a light a THROWER re-lit after throwing in this overlap
  // (it never counts, so it must not shield either: the cancel -> throw -> re-light trick buys no safe zone).
  const shielded = (pid) => { const ch = S.holds.get(pid); return Boolean(ch) && !(ch.kind === KIND_LIGHT && S.lit.throwers.includes(pid)); };
  const targetable = (p) => Boolean(p) && p.connected && !p.downed && !p.trackingImmune; // hostile selection: a tracking blip is not a dodge
  const isFallen = () => S.boss.state === 'WITHDRAWN';
  const fallActive = () => Boolean(S.boss.fall) && !S.boss.fall.resolved;
  const bossUp = () => S.boss.present && S.boss.state === 'UP';
  const targetables = () => playersSorted().filter(targetable);
  const liveEnemies = () => S.enemies.filter((e) => !e.dead);
  const enemyById = (id) => S.enemies.find((e) => e.id === id) || null;
  const stream = (salt, n) => mixSeed32(mixSeed32(S.opts.seed, S.opts.matchNonce) ^ salt, n) / 4294967296;
  const crushPending = () => S.attacks.some((a) => a.kind === 'tentacle-crush');
  const isStunned = (e) => S.vt < (e.stunnedUntil || 0);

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

  // ------------------------------------------------------------ the traitor (server-only secret)
  function pickTraitor() {
    const party = S.camp.partyAtStart.slice().sort(cmpStr);
    if (party.length < TRAITOR_MIN_PARTY) return null;
    return party[Math.min(party.length - 1, Math.floor(stream(SALT_TRAITOR, 0) * party.length))];
  }

  // ------------------------------------------------------------ blessed water (items)
  function addFlask() {
    S.waterN += 1;
    const id = `water-${S.waterN}`;
    S.items.set(id, { id, typeId: WATER_TYPE, label: 'Blessed Water', state: 'STAGED', nodeId: STOCK_NODE, carriedBy: null });
    return id;
  }
  const flasks = () => Array.from(S.items.values()).filter((it) => it.typeId === WATER_TYPE);
  const flasksAvailable = () => flasks().filter((it) => it.state === 'STAGED' || it.state === 'CARRIED').length; // in play (floor + bags)
  const floorStock = () => flasks().filter((it) => it.state === 'STAGED' && it.nodeId === STOCK_NODE).length; // flasks lying at hall
  const flaskCap = () => partyN() + WATER_CAP_SLACK; // N + 3
  const carriedFlasks = (pid) => flasks().filter((it) => it.state === 'CARRIED' && it.carriedBy === pid).sort((a, b) => numSuffix(a.id) - numSuffix(b.id));

  // A deterministic public timer: while fewer than WATER_HITS flasks lie on the FLOOR at hall (bags do not count, so a hoard cannot starve
  // the floor) and fewer than N + 3 are in play, one appears at hall every WATER_RESTOCK_MS.
  const restockWanted = () => floorStock() < WATER_HITS && flasksAvailable() < flaskCap();
  function syncRestock() {
    const short = restockWanted();
    if (!short) S.restockAt = null;
    else if (S.restockAt === null) S.restockAt = S.vt + WATER_RESTOCK_MS;
  }

  function restockTick() {
    if (S.restockAt === null || S.vt < S.restockAt) return;
    S.restockAt = null;
    if (restockWanted()) {
      addFlask();
      log('water-restocked', { nodeId: STOCK_NODE });
    }
    syncRestock();
  }

  // ------------------------------------------------------------ lights: the collective overlap
  function lightPredicate(pid, ch) {
    const p = player(pid);
    return phase() === 'R3' && able(p) && p.nodeId === ch.nodeId && ch.nodeId === WINDOW_NODE && ch.stopGeneration === S.stopGeneration;
  }
  // The gutter belongs to the SEAT for GUTTER_MS: cancelling and re-lighting does not escape it.
  const isGuttered = (ch) => Boolean(S.gutter) && S.gutter.targetId === ch.playerId && S.vt < S.gutter.until;

  // Light holds that count toward the overlap right now: valid, leased, not guttered, and a head that is up to be lit.
  function litHolds() {
    if (!(phase() === 'R3' && bossUp())) return [];
    return Array.from(S.holds.values())
      .filter((ch) => ch.kind === KIND_LIGHT && S.vt < ch.leaseExpiresAt && lightPredicate(ch.playerId, ch) && !isGuttered(ch) && !S.lit.throwers.includes(ch.playerId))
      .sort((a, b) => a.startedAt - b.startedAt || cmpStr(a.playerId, b.playerId));
  }

  // The ONE place the overlap clock and the banked hits change. Idempotent. A dropped role resets; it never banks progress.
  function syncLit() {
    const n = litHolds().length;
    if (n >= LIGHTS_REQUIRED) {
      if (S.lit.since === null) S.lit.since = S.vt;
    } else if (S.lit.since !== null || S.lit.hits !== 0 || S.lit.throwers.length) {
      S.lit.since = null;
      S.lit.hits = 0;
      S.lit.throwers = [];
    }
  }
  const overlapMs = () => (S.lit.since === null ? 0 : S.vt - S.lit.since);

  // ------------------------------------------------------------ enemies (tentacle-tips in R1/R2, stun-only tentacles in R3)
  function spawnNode() {
    const node = SPAWN_CYCLE[S.spawnCursor % SPAWN_CYCLE.length];
    S.spawnCursor += 1;
    return node;
  }

  // The first grid beat of a tentacle's slot at or after t0 (every beat is spawn-independent: one grid per R3, anchored at its start).
  const tentacleBeatAt = (t0, slot) => {
    const origin = S.round.startedAt + slot * TENTACLE_BEAT_SLOT_MS;
    return origin + Math.ceil((t0 - origin) / ENEMY_ATTACK_EVERY_MS) * ENEMY_ATTACK_EVERY_MS;
  };

  // The middle of the widest gap between the live tentacles' slots (first widest wins).
  function freeBeatSlot() {
    const used = liveEnemies().filter((e) => !e.killable).map((e) => e.beatSlot).sort((a, b) => a - b);
    let best = 0;
    let widest = 0;
    used.forEach((slot, i) => {
      const gap = (used[(i + 1) % used.length] - slot + TENTACLE_BEAT_SLOTS) % TENTACLE_BEAT_SLOTS || TENTACLE_BEAT_SLOTS;
      if (gap > widest) { widest = gap; best = (slot + Math.floor(gap / 2)) % TENTACLE_BEAT_SLOTS; }
    });
    return best;
  }

  function spawnSwarm(count, wave, killable) {
    for (let i = 0; i < count; i += 1) {
      S.serialN += 1;
      const kind = killable ? 'tentacle-tip' : 'tentacle';
      // R3: a whole coil (count > 1, at R3 entry) spreads evenly; a single burn spawn fills the widest gap.
      const beatSlot = killable ? null : count > 1 ? Math.floor((TENTACLE_BEAT_SLOTS * i) / count) : freeBeatSlot();
      const e = {
        id: `${kind}-${S.serialN}`, serial: S.serialN, kind, wave, nodeId: spawnNode(), killable,
        hp: SWARM_HP, maxHp: SWARM_HP, damage: SWARM_DAMAGE, dead: false, stunnedUntil: 0,
        nextMoveAt: S.vt + ENEMY_MOVE_MS,
        beatSlot,
        nextAttackAt: killable ? S.vt + ENEMY_ATTACK_FIRST_MS : tentacleBeatAt(S.vt + ENEMY_ATTACK_FIRST_MS, beatSlot), // R3 tentacles never share one beat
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

  function stunEnemy(e) {
    e.stunnedUntil = S.vt + TENTACLE_STUN_MS;
    for (const a of S.attacks.filter((x) => x.sourceId === e.id)) dropAttack(a, 'enemy-stunned');
    log('enemy-stunned', { enemyId: e.id, kind: e.kind, durationMs: TENTACLE_STUN_MS });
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

  // A crush telegraph that is dropped for any reason is re-issued after a short retry (never lost, never duplicated).
  function crushDropped() {
    if (S.crush.state === 'tell') {
      S.crush.state = 'wait';
      S.crush.dueAt = S.vt + CRUSH_RETRY_MS;
    }
  }

  function dropAttack(a, reason) {
    removeAttack(a);
    log('attack-cancelled', { id: a.id, kind: a.kind, sourceId: a.sourceId, targetId: a.targetId, reason });
    if (a.kind === 'tentacle-crush') crushDropped();
  }

  function cancelAttacks(reason) {
    const crush = crushPending();
    if (S.attacks.length) log('attacks-cancelled', { reason, count: S.attacks.length });
    S.attacks = [];
    if (crush) crushDropped();
  }

  function landCrush() {
    S.crush.state = 'denied';
    S.crush.dueAt = null;
    log('node-crushed', { nodeId: DENIED_NODE });
    for (const p of playersSorted()) {
      if (p.nodeId === DENIED_NODE && p.connected && !p.downed && !shielded(p.id)) damage(p.id, BOSS_DAMAGE, 'tentacle-crush');
    }
  }

  function resolveAttack(a) {
    removeAttack(a);
    if (a.kind === 'tentacle-crush') {
      landCrush();
      log('attack-resolved', { id: a.id, kind: a.kind, sourceId: a.sourceId, targetId: null, outcome: 'landed' });
      return;
    }
    const isBoss = a.sourceId === BOSS_ID;
    const src = isBoss ? null : enemyById(a.sourceId);
    if (isBoss ? !bossUp() : !src || src.dead || isStunned(src)) {
      log('attack-cancelled', { id: a.id, kind: a.kind, sourceId: a.sourceId, targetId: a.targetId, reason: 'source-gone' });
      return;
    }
    const t = player(a.targetId);
    const from = isBoss ? WINDOW_NODE : src.nodeId;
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

  // ------------------------------------------------------------ the crush (denial of hall-fork)
  function startCrush() {
    S.crush.state = 'tell';
    S.crush.dueAt = null;
    log('roar', { scope: 'whole-house' });
    beginAttack({ kind: 'tentacle-crush', sourceId: 'tentacles', targetId: null, targetNode: DENIED_NODE, nodeId: DENIED_NODE, damage: BOSS_DAMAGE, tellMs: CRUSH_TELL_MS });
  }

  // Arm a crush: start it now when the session can schedule actions, else retry (roster unsettled / host paused).
  function armCrush() {
    S.crush.state = 'wait';
    S.crush.dueAt = S.vt;
    crushTick();
  }

  function crushTick() {
    const c = S.crush;
    if (c.state !== 'wait' || c.dueAt === null || S.vt < c.dueAt) return;
    if (!kit.canScheduleActions()) { c.dueAt = S.vt + CRUSH_RETRY_MS; return; }
    startCrush();
  }

  function clearDenial(pid) {
    S.crush.state = 'cleared';
    log('node-cleared', { nodeId: DENIED_NODE, playerId: pid });
  }

  // ------------------------------------------------------------ the head
  function bossTick() {
    const b = S.boss;
    if (!bossUp() || b.nextLashAt === null || S.vt < b.nextLashAt) return;
    b.nextLashAt = S.vt + LASH_EVERY_MS;
    if (!kit.canScheduleActions() || S.attacks.some((a) => a.kind === 'kraken-lash')) return;
    const hero = nearestHero(WINDOW_NODE, targetables().filter((p) => !shielded(p.id)));
    if (hero && hero.dist <= HIT_RANGE_HOPS) {
      beginAttack({ kind: 'kraken-lash', sourceId: BOSS_ID, targetId: hero.p.id, targetNode: hero.p.nodeId, damage: BOSS_DAMAGE, tellMs: LASH_TELL_MS });
    }
  }

  function beginFall(pid, endAt) {
    const b = S.boss;
    b.fallN += 1;
    b.state = 'WITHDRAWN';
    b.fall = { id: `fall-${b.fallN}`, startAt: S.vt, endAt, strikerId: pid, resolved: false };
    b.nextLashAt = null;
    // The whole coil recoils with the head: its lash and every tentacle attack are cancelled; a crush already in flight stays.
    for (const a of S.attacks.filter((x) => x.kind !== 'tentacle-crush')) dropAttack(a, 'kraken-withdrew');
    syncLit(); // no head to light: the overlap and the banked hits reset
    log('kraken-withdrew', { strikerId: pid, durationMs: SUPPRESSED_DURATION_MS });
  }

  // The ONE place a withdrawal ends. Idempotent per fall: recovery fires exactly once.
  function recoverKraken(cause) {
    const b = S.boss;
    if (!b.fall || b.fall.resolved) return;
    b.fall.resolved = true;
    b.fall = null;
    b.state = 'UP';
    b.recoveries = Math.min(MAX_RECOVERIES, b.recoveries + 1); // the public counter never reads past the limit
    const window = { hits: b.hitWindow, suppressedUntil: S.vt, striker: null };
    damageWindow.recover(window, S.vt, b); // SETS hp to floor(50% of max)
    b.hitWindow = window.hits;
    b.nextLashAt = S.vt + LASH_EVERY_MS;
    for (const e of liveEnemies()) { // the coil starts again from now, each tentacle back on its OWN beat slot (never one shared beat)
      e.nextMoveAt = S.vt + ENEMY_MOVE_MS;
      e.nextAttackAt = e.killable ? S.vt + ENEMY_ATTACK_FIRST_MS : tentacleBeatAt(S.vt + ENEMY_ATTACK_FIRST_MS, e.beatSlot);
    }
    syncLit(); // a head that is up again is lit again if two valid lights still stand
    log('kraken-recovered', { cause, recoveries: b.recoveries, maxRecoveries: MAX_RECOVERIES });
  }

  // A burn (finishLight before the last one): the head sinks for BURN_DOWN_MS, the coil thickens by one tentacle, the crush lands again.
  function burnHead(pid) {
    const b = S.boss;
    S.restingThrowers = S.lit.throwers.slice().sort(cmpStr); // read BEFORE syncLit() resets the overlap: this burn's throwers rest the next burn
    b.burns += 1;
    b.state = 'BURNED';
    b.burn = { until: S.vt + BURN_DOWN_MS };
    b.nextLashAt = null;
    b.hitWindow = [];
    for (const a of S.attacks.filter((x) => x.kind === 'kraken-lash')) dropAttack(a, 'kraken-burned');
    syncLit(); // a sunk head is not lit: the overlap and the banked hits reset
    spawnSwarm(1, 3, false);
    armCrush(); // the head re-crushes: the denial must be cleared AGAIN before the next burn can finish
    log('kraken-burned', { playerId: pid, burns: b.burns, burnsRequired: BURNS_REQUIRED, durationMs: BURN_DOWN_MS });
  }

  function updateBurn() {
    const b = S.boss;
    if (b.state !== 'BURNED' || !b.burn || S.vt < b.burn.until) return;
    b.state = 'UP';
    b.burn = null;
    b.nextLashAt = S.vt + LASH_EVERY_MS;
    syncLit();
    log('kraken-rose', { burns: b.burns });
  }

  function updateFall() {
    const f = S.boss.fall;
    if (f && !f.resolved && S.vt >= f.endAt) recoverKraken('window-expired');
  }

  function applyBossDamage(pid, amount) {
    const b = S.boss;
    b.hp = Math.max(1, b.hp - amount); // active head HP floors at 1: no HP-only fall or win
    // 3 seats (no traitor): the plain 50-in-5 s rule. 4+ seats (a traitor can exist): the same 50 in 5 s must come from >= 2 DISTINCT
    // strikers (the pooled rule), so one hidden seat can never sink the head alone. The crossing hit owns the Striker.
    const pooled = traitorMode() === 'hidden';
    const window = { hits: b.hitWindow, suppressedUntil: null, striker: null };
    const result = damageWindow.record(window, S.vt, pid, amount, {
      windowMs: SUPPRESS_WINDOW_MS, threshold: pooled ? Infinity : SUPPRESS_DAMAGE, durationMs: SUPPRESSED_DURATION_MS,
    });
    b.hitWindow = window.hits;
    if (pooled) {
      const total = damageWindow.total(window, S.vt, SUPPRESS_WINDOW_MS);
      const strikers = new Set(window.hits.map((x) => x.by));
      if (total >= SUPPRESS_DAMAGE && strikers.size >= MIN_DISTINCT_STRIKERS) {
        b.hitWindow = [];
        beginFall(pid, S.vt + SUPPRESSED_DURATION_MS);
        return { fell: true, windowDamage: total };
      }
      return { fell: false, windowDamage: total };
    }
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
    const done = new Set();
    for (const r of due) { // concurrent revivers: the first to complete wins; the rest are dropped by validateRevives (target no longer down)
      S.revives = S.revives.filter((x) => x !== r);
      if (done.has(r.targetId)) continue; // a second concurrent reviver finishing the same instant: the first (by seat id) won
      done.add(r.targetId);
      kit.revive(r.targetId, { by: r.reviverId });
    }
  }

  // ------------------------------------------------------------ holds: predicates
  function clearPredicate(pid, ch) {
    const p = player(pid);
    if (!(phase() === 'R2' || phase() === 'R3') || !able(p) || ch.stopGeneration !== S.stopGeneration) return false;
    return S.crush.state === 'denied' && ch.typeId === DENIED_NODE && p.nodeId === ch.nodeId && adjacent(p.nodeId, DENIED_NODE);
  }

  function validateChannels() {
    if (S.stopped) return;
    for (const [pid, ch] of kit.holdEntriesByPriority()) {
      const p = player(pid);
      let good = Boolean(p && able(p) && PLAY.includes(phase()) && ch.stopGeneration === S.stopGeneration);
      if (good && ch.kind === KIND_LIGHT) good = lightPredicate(pid, ch);
      else if (good && ch.kind === KIND_CLEAR) good = clearPredicate(pid, ch);
      else if (good) good = false;
      if (!good) cancelHold(pid, 'invalidated');
    }
    validateRevives();
    syncLit();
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
    S.throwAt = {};
    S.boss.present = false;
    S.boss.state = 'UP';
    S.boss.burns = 0;
    S.boss.burn = null;
    S.boss.nextLashAt = null;
    S.boss.hitWindow = [];
    S.boss.fall = null;
    S.crush = { state: 'idle', dueAt: null };
    S.lit = { since: null, hits: 0, throwers: [] };
    S.restingThrowers = [];
    S.gutter = null;
    S.round.wave = 0;
    S.spawnCursor = 0; // every round spawns corner-a, corner-b, spine from the top
  }

  function startRound(n) {
    resetEncounter();
    S.round.startedAt = S.vt;
    S.round.deadlineAt = S.vt + (n === 3 ? KRAKEN_LIMIT_MS : ROUND_LIMIT_MS);
    if (n === 1) {
      spawnSwarm(3, 1, true);
    } else if (n === 2) {
      S.round.wave = 1;
      spawnSwarm(2, 1, true);
    } else {
      S.sabotage = { used: false, targetId: null, at: null };
      S.boss.present = true;
      S.boss.state = 'UP';
      S.boss.recoveries = 0;
      S.boss.maxHp = BOSS_HP_PARTY;
      S.boss.hp = BOSS_HP_PARTY;
      S.boss.nextLashAt = S.vt + LASH_EVERY_MS;
      spawnSwarm(partyN(), 3, false);
      armCrush();
    }
    resetRoundMeters();
    log('round-started', { round: n });
  }

  function spawnWaveTwo() {
    S.round.wave = 2;
    spawnSwarm(2, 2, true);
    armCrush(); // the rehearsal crush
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

  function winRun() {
    S.boss.outcome = WIN_OUTCOME;
    S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep.R3, { complete: true }, S.real);
    S.camp = CAMP.finishDebrief(S.camp, S.real);
    cancelChannels('complete');
    S.round.deadlineAt = null;
    log('complete', { outcome: WIN_OUTCOME });
  }

  function failRun(outcome) {
    const ph = phase();
    if (!PLAY.includes(ph)) return;
    S.boss.outcome = outcome;
    S.camp = CAMP.failCampaign(S.camp, S.rep.fail[ph], { failed: true, outcome }, S.real);
    cancelChannels('failed');
    log('failed', { outcome, recoveries: S.boss.recoveries });
  }

  // Timeout always wins. Roster loss waits for the expiry batch (rosterGate); a third recovery loses at once.
  function judgeRun() {
    if (S.round.deadlineAt !== null && S.vt >= S.round.deadlineAt) {
      failRun(phase() === 'R3' ? KRAKEN_TIME_UP_OUTCOME : ROUND_TIME_UP_OUTCOME);
      return;
    }
    const roster = kit.rosterStatus();
    if (roster.living === 0) {
      if (roster.settled) failRun(PARTY_WIPED_OUTCOME);
      return;
    }
    if (roster.size - roster.unsettled.length < MIN_PLAYERS) {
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
      if (S.round.wave === 2 && S.enemies.every((e) => e.dead) && S.crush.state === 'cleared') reportClear(2);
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
    if (isFallen()) return; // the coil recoils with the head
    const enemies = liveEnemies().sort((a, b) => a.serial - b.serial);
    // 1) attack checks: nearest able hero <= 1 hop that is not in a live hold, locked pid + node, 1000 ms tell
    for (const e of enemies) {
      if (S.vt < e.nextAttackAt) continue;
      e.nextAttackAt = e.killable ? S.vt + ENEMY_ATTACK_EVERY_MS : tentacleBeatAt(S.vt + 1, e.beatSlot); // the next beat of its own slot (late ticks skip, never collapse)
      if (isStunned(e) || !kit.canScheduleActions() || S.attacks.some((a) => a.sourceId === e.id)) continue;
      const hero = nearestHero(e.nodeId, targetables().filter((p) => !shielded(p.id)));
      if (hero && hero.dist <= HIT_RANGE_HOPS) {
        beginAttack({ kind: 'tentacle-strike', sourceId: e.id, targetId: hero.p.id, targetNode: hero.p.nodeId, damage: e.damage, tellMs: ENEMY_TELL_MS });
      }
    }
    // 2) patrol: one shortest legal hop toward the nearest able hero unless attacking, stunned or co-located
    for (const e of enemies) {
      if (S.vt < e.nextMoveAt) continue;
      e.nextMoveAt = S.vt + ENEMY_MOVE_MS;
      if (isStunned(e) || S.attacks.some((a) => a.sourceId === e.id)) continue;
      const hero = nearestHero(e.nodeId, ablePlayers());
      if (!hero || hero.dist === 0) continue;
      const to = nextHop(e.nodeId, hero.p.nodeId);
      if (to) { e.nodeId = to; log('enemy-moved', { enemyId: e.id, kind: e.kind, nodeId: to }); }
    }
  }

  function tickGutter() {
    if (S.gutter && S.vt >= S.gutter.until) {
      const g = S.gutter;
      S.gutter = null;
      log('light-rekindled', { targetId: g.targetId, nodeId: WINDOW_NODE });
      syncLit();
    }
  }

  function advancePlayStep(dt) {
    kit.stepClock(dt);
    if (!PLAY.includes(phase())) return;
    if (S.round.deadlineAt !== null && S.vt >= S.round.deadlineAt) { kit.judge(); return; } // phase timeout first
    // Resolve simultaneous hits, hold losses and revives before the kit settles the verdict.
    kit.batch(() => {
      kit.expireHolds();
      updateFall();
      updateBurn();
      tickGutter();
      activateDueTrackingImmunities();
      resolveDueAttacks();
      crushTick();
      bossTick();
      enemyTick();
      restockTick();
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
      if (S.boss.burn) edge(S.boss.burn.until);
      if (S.boss.nextLashAt !== null) edge(S.boss.nextLashAt);
      if (S.crush.state === 'wait' && S.crush.dueAt !== null) edge(S.crush.dueAt);
      if (S.gutter) edge(S.gutter.until);
      if (S.restockAt !== null) edge(S.restockAt);
      if (!isFallen()) {
        for (const e of S.enemies) {
          if (e.dead) continue;
          edge(e.nextMoveAt);
          edge(e.nextAttackAt);
        }
      }
    }
  }

  // ALL-STOP resume: interrupted attacks are re-telegraphed for their FULL tell (same target, same id, never duplicated).
  function retelegraph() {
    kit.retelegraph(S.attacks, (a) => a.tellMs);
  }

  // ------------------------------------------------------------ commands
  function startLight(pid, p) {
    if (phase() !== 'R3') return fail('WRONG_PHASE', 'the lights are held in R3');
    if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
    if (p.nodeId !== WINDOW_NODE) return fail('NOT_AT_WINDOW', 'stand at the window');
    const r = newHold(pid, KIND_LIGHT, WINDOW_NODE, LIGHT_MS);
    if (r.err) return r.err;
    log('light-started', { nodeId: WINDOW_NODE, playerId: pid });
    syncLit();
    return ok(kit.holdResult(r.ch));
  }

  function finishLight(pid, p, cmd) {
    if (phase() !== 'R3') return fail('WRONG_PHASE', 'the lights are held in R3');
    const r = confirmHold(pid, KIND_LIGHT, cmd, null);
    if (r.err) return r.err;
    if (!lightPredicate(pid, r.ch)) {
      cancelHold(pid, 'invalidated');
      return fail('HOLD_INTERRUPTED', 'the light was interrupted');
    }
    if (!kit.rosterStatus().settled) return fail('ROSTER_UNSETTLED', 'wait for disconnected seats to be reconciled');
    syncLit();
    if (litHolds().length < LIGHTS_REQUIRED || S.lit.since === null) return fail('LIGHTS_NOT_LIT', 'two steady lights must burn at the window');
    if (S.crush.state !== 'cleared') return fail('NODE_DENIED', 'clear the crushed node first');
    if (overlapMs() < LIGHT_MS) return fail('HOLD_TOO_SHORT', 'five seconds of simultaneous light required');
    if (S.lit.hits < WATER_HITS) return fail('WATER_MISSING', 'blessed water must land three times inside the light');
    if (S.boss.burns + 1 < BURNS_REQUIRED) {
      burnHead(pid);
      return ok({ completed: false, burns: S.boss.burns, burnsRequired: BURNS_REQUIRED });
    }
    winRun();
    return ok({ completed: true, outcome: WIN_OUTCOME });
  }

  function throwWater(pid, p, cmd) {
    if (phase() !== 'R3') return fail('WRONG_PHASE', 'water is thrown in R3');
    if (cmd.itemId !== undefined && (typeof cmd.itemId !== 'string' || !cmd.itemId.trim())) return fail('INVALID_COMMAND', 'itemId must be a non-empty string');
    if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
    const mine = carriedFlasks(pid);
    const flask = cmd.itemId === undefined ? mine[0] : mine.find((it) => it.id === cmd.itemId.trim());
    if (!flask) return fail('ITEM_UNAVAILABLE', 'that item is not available');
    if (p.nodeId !== WINDOW_NODE) return fail('NOT_AT_WINDOW', 'throw from the window');
    if (!bossUp()) return fail('KRAKEN_WITHDRAWN', 'the head has sunk');
    if (S.crush.state !== 'cleared') return fail('NODE_DENIED', 'clear the crushed node first');
    // 20 Dec polish P2-1: the seat that threw in the last burn rests this one (the role rotates). Public history only, never the traitor.
    if (S.restingThrowers.includes(pid)) return fail('THROWER_RESTING', 'you threw last burn: another seat throws this one');
    syncLit();
    if (litHolds().length < LIGHTS_REQUIRED || S.lit.since === null) return fail('LIGHTS_NOT_LIT', 'two steady lights must burn at the window');
    if (S.lit.hits >= WATER_HITS) return fail('WATER_ENOUGH', 'the water has landed: finish the light');
    if (S.vt - (S.throwAt[pid] === undefined ? -Infinity : S.throwAt[pid]) < THROW_COOLDOWN_MS) return fail('COOLDOWN', 'throw is cooling down');
    S.throwAt[pid] = S.vt;
    flask.state = 'CONSUMED';
    flask.carriedBy = null;
    S.lit.hits += 1;
    if (!S.lit.throwers.includes(pid)) S.lit.throwers.push(pid); // a thrower never counts as a light in THIS overlap
    syncRestock();
    log('water-thrown', { playerId: pid, hits: S.lit.hits, needed: WATER_HITS });
    return ok({ hits: S.lit.hits, needed: WATER_HITS });
  }

  // Traitor only. A non-traitor ALWAYS gets the same generic refusal, whatever the phase or target: nothing else is logged.
  function runSabotage(pid, p, cmd) {
    if (pid !== S.traitorId) return fail('SABOTAGE_UNAVAILABLE', 'nothing to sabotage');
    if (phase() !== 'R3') return fail('WRONG_PHASE', 'sabotage happens in R3');
    if (S.sabotage.used) return fail('SABOTAGE_USED', 'sabotage is already spent');
    if (typeof cmd.targetId !== 'string' || !cmd.targetId.trim()) return fail('INVALID_COMMAND', 'targetId required');
    if (hops(p.nodeId, WINDOW_NODE) > SABOTAGE_RANGE_HOPS) return fail('NOT_NEAR_WINDOW', 'stand at the window or next to it');
    const tid = cmd.targetId.trim();
    const ch = S.holds.get(tid);
    if (tid === pid || !ch || ch.kind !== KIND_LIGHT || S.vt >= ch.leaseExpiresAt || !lightPredicate(tid, ch)) return fail('NO_LIGHT_TARGET', 'target another live light');
    S.sabotage = { used: true, targetId: tid, at: S.vt };
    S.gutter = { targetId: tid, until: S.vt + GUTTER_MS };
    kit.plog('sabotage', { traitorId: pid, targetId: tid });
    log('light-guttered', { targetId: tid, nodeId: WINDOW_NODE, durationMs: GUTTER_MS });
    syncLit();
    return ok({ guttered: true, targetId: tid, durationMs: GUTTER_MS });
  }

  function startClear(pid, p, cmd) {
    if (phase() !== 'R2' && phase() !== 'R3') return fail('WRONG_PHASE', 'nodes are cleared in R2 and R3');
    if (typeof cmd.nodeId !== 'string' || !cmd.nodeId.trim()) return fail('INVALID_COMMAND', 'nodeId required');
    if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
    const node = cmd.nodeId.trim();
    if (S.crush.state !== 'denied' || node !== DENIED_NODE) return fail('NOT_DENIED', 'that node is not crushed shut');
    if (!adjacent(p.nodeId, node)) return fail('NOT_NEAR_DENIAL', 'stand on a node next to the crushed node');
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
    for (const [other, ch] of Array.from(S.holds)) if (ch.kind === KIND_CLEAR) cancelHold(other, 'node-cleared'); // concurrent clears: the first wins
    clearDenial(pid);
    return ok({ completed: true, nodeId: node });
  }

  // Validate the target first (a sunk head is KRAKEN_WITHDRAWN whatever the cooldown), then the cooldown, then apply.
  function strikeTarget(pid, p, cmd) {
    if (!PLAY.includes(phase())) return fail('WRONG_PHASE', 'strikes happen during a round');
    if (typeof cmd.targetId !== 'string' || !cmd.targetId.trim()) return fail('INVALID_COMMAND', 'targetId required');
    const weapon = cmd.weapon === undefined ? 'sword' : cmd.weapon;
    if (weapon !== 'sword' && weapon !== 'punch') return fail('INVALID_COMMAND', 'weapon must be sword or punch');
    if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
    const tid = cmd.targetId.trim();
    const e = tid === BOSS_ID ? null : enemyById(tid);
    const bad = tid === BOSS_ID ? bossStrikeError(p) : (!e ? fail('UNKNOWN_TARGET', 'no such target')
      : e.dead ? fail('TARGET_DEAD', 'that target is already dead')
        : hops(p.nodeId, e.nodeId) > HIT_RANGE_HOPS ? fail('OUT_OF_RANGE', 'too far from the target')
          : (!e.killable && isStunned(e)) ? fail('ALREADY_STUNNED', 'that tentacle is already stunned') : null);
    if (bad) return bad;
    if (S.vt - (S.strikeAt[pid] === undefined ? -Infinity : S.strikeAt[pid]) < STRIKE_COOLDOWN_MS) return fail('COOLDOWN', 'strike is cooling down');
    S.strikeAt[pid] = S.vt; // an accepted legal strike (even a dodged one) spends the cooldown
    const amount = force(S, weapon === 'punch' ? PUNCH_DAMAGE : STRIKE_DAMAGE);
    return tid === BOSS_ID ? strikeBoss(pid, amount) : strikeEnemy(pid, e, amount);
  }

  function strikeEnemy(pid, e, amount) {
    if (!e.killable) { // tentacles are stun-only, never killable
      stunEnemy(e);
      log('enemy-struck', { playerId: pid, targetId: e.id, damage: 0, dead: false });
      return ok({ targetId: e.id, damage: 0, stunned: true, stunnedMs: TENTACLE_STUN_MS, dead: false });
    }
    e.hp = Math.max(0, e.hp - amount);
    log('enemy-struck', { playerId: pid, targetId: e.id, damage: amount, dead: e.hp === 0 });
    if (e.hp === 0) killEnemy(e);
    return ok({ targetId: e.id, damage: amount, dodged: false, dead: e.dead, remainingHealth: e.hp });
  }

  function bossStrikeError(p) {
    if (!S.boss.present) return fail('NOT_IN_PLAY', 'the head has not come up yet');
    if (S.boss.state !== 'UP') return fail('KRAKEN_WITHDRAWN', 'the head has sunk');
    if (hops(p.nodeId, WINDOW_NODE) > HIT_RANGE_HOPS) return fail('OUT_OF_RANGE', 'too far from the head');
    return null;
  }

  function strikeBoss(pid, amount) {
    S.dodgeN += 1;
    if (stream(SALT_DODGE, S.dodgeN) < BOSS_DODGE) { // an independent server draw per legal strike; a dodge still consumes the cooldown
      log('strike-dodged', { playerId: pid, targetId: BOSS_ID });
      return ok({ targetId: BOSS_ID, damage: 0, dodged: true, fell: false });
    }
    const r = applyBossDamage(pid, amount);
    log('kraken-struck', { playerId: pid, damage: amount, fell: r.fell });
    return ok({ targetId: BOSS_ID, damage: amount, dodged: false, fell: r.fell, windowDamage: r.fell ? SUPPRESS_DAMAGE : r.windowDamage });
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
    if (S.crush.state === 'denied' && target.id === DENIED_NODE) return fail('NODE_DENIED', `${target.id} is crushed shut: a teammate must clear it`);
    cancelHold(pid, 'bearer-moved');
    cancelRevivesOf(pid, 'bearer-moved');
    p.nodeId = target.id;
    log('player-moved', { playerId: pid, nodeId: target.id });
    return ok({ nodeId: target.id });
  }

  // Pickup / drop: the kit owns the shared rules; every item-specific refusal is the same generic error (nothing reveals who
  // holds what). A phase error stays a phase error.
  function itemCommand(pid, cmd, pick) {
    const r = pick ? kit.pickupItem(pid, cmd, { capacity: WATER_CAPACITY }) : kit.dropItem(pid, cmd);
    if (r.err) return GENERIC_ITEM_ERRORS.has(r.err.error.code) ? fail('ITEM_UNAVAILABLE', 'that item is not available') : r.err;
    kit.plog(pick ? 'item-picked-up' : 'item-dropped', { playerId: pid, itemId: r.item.id, nodeId: pick ? player(pid).nodeId : r.item.nodeId });
    syncRestock();
    return ok({ itemId: r.item.id, inventory: kit.inventoryOf(pid) });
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
        if (S.players.size < MIN_PLAYERS) return Object.assign(fail('NOT_ENOUGH_PLAYERS', `${SOLO_NOTICE}; need ${MIN_PLAYERS} players`), { impossibleSolo: true });
        if (playersSorted().some((x) => !x.connected)) return fail('SEATS_NOT_CONNECTED', 'every reserved seat must be connected');
        const layout = kit.validateLayout(S.graph);
        if (!layout.ok) return layout;
        S.boss.maxHp = BOSS_HP_PARTY;
        S.boss.hp = BOSS_HP_PARTY;
        S.camp = CAMP.createCampaign(DEFINITION_ID, 'PROGRESSIVE', {
          runId: `kraken-${S.opts.roomId}-${S.opts.seed}`,
          hostActorId: S.host,
          layoutId: S.opts.roomId,
          partyAtStart: playersSorted().map((x) => x.id),
          seed: S.opts.seed,
          now: S.real,
        });
        S.traitorId = pickTraitor();
        for (let i = 0; i < S.players.size + WATER_SPARE; i += 1) addFlask();
        log('begin', { scenarioId: SCENARIO_ID, players: S.players.size, bossHpMax: BOSS_HP_PARTY, impossibleSolo: true, traitorMode: traitorMode() });
        return ok({ phase: phase(), bossHpMax: BOSS_HP_PARTY, impossibleSolo: true, minPlayers: MIN_PLAYERS, traitorMode: traitorMode(),
          lightsRequired: LIGHTS_REQUIRED, waterHits: WATER_HITS, lightMs: LIGHT_MS });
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
      case 'beginLight': { const d = needUp(); return d || startLight(pid, p); }
      case 'finishLight': { const d = needUp(); return d || finishLight(pid, p, cmd); }
      case 'throwWater': { const d = needUp(); return d || throwWater(pid, p, cmd); }
      case 'sabotage': { const d = needUp(); return d || runSabotage(pid, p, cmd); }
      case 'beginClear': { const d = needUp(); return d || startClear(pid, p, cmd); }
      case 'finishClear': { const d = needUp(); return d || finishClear(pid, p, cmd); }
      case 'reportMotion': {
        // Host-derived steadiness: a light holder who reports `isStill: false` flickers the light out (spec section 7).
        if (typeof cmd.isStill !== 'boolean') return fail('INVALID_COMMAND', 'isStill boolean required');
        const ch = S.holds.get(pid);
        if (!cmd.isStill && ch && ch.kind === KIND_LIGHT) cancelHold(pid, 'light-unsteady');
        return ok({});
      }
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
    return { playerId: id, nodeId: SPAWN_NODE, impossibleSolo: true };
  }

  // A seat dropped its connection (the kit already flipped `connected`). A host drop FREEZES play and erases nothing.
  function onSeatDisconnect(p) {
    for (const r of S.revives.filter((x) => x.targetId === p.id)) log('revive-cancelled', { reviverId: r.reviverId, targetId: p.id, reason: 'target-disconnected' });
    S.revives = S.revives.filter((r) => r.targetId !== p.id);
    dropAttacksAimedAt(p.id, 'target-down');
  }

  // Cleanup for ONE expiring seat. NEVER judges here: the kit deletes the seat, promotes the host once and judges once.
  function releaseSeat(p) {
    const pid = p.id;
    cancelHold(pid, 'seat-expired');
    S.revives = S.revives.filter((r) => r.reviverId !== pid && r.targetId !== pid);
    dropAttacksAimedAt(pid, 'seat-expired');
    delete S.strikeAt[pid];
    delete S.throwAt[pid];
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
      id: BOSS_ID,
      species: 'kraken',
      present: b.present,
      nodeId: b.present ? b.nodeId : null,
      state: !b.present ? 'ABSENT' : b.state,
      withdrawn: b.present && b.state === 'WITHDRAWN',
      hp: b.hp,
      maxHp: b.maxHp,
      strikerId: f ? f.strikerId : null,
      suppressionRemainingMs: f ? Math.max(0, f.endAt - S.vt) : 0,
      suppressionThreshold: SUPPRESS_DAMAGE,
      recoveries: Math.min(MAX_RECOVERIES, b.recoveries),
      maxRecoveries: MAX_RECOVERIES,
      burns: b.burns,
      burnsRequired: BURNS_REQUIRED,
      burnRemainingMs: b.burn ? Math.max(0, b.burn.until - S.vt) : 0,
      outcome: b.outcome,
    };
  }

  function windowView() {
    const ph = phase();
    const counted = new Set(litHolds().map((c) => c.id));
    const holders = ph === 'R3'
      ? Array.from(S.holds.values()).filter((c) => c.kind === KIND_LIGHT)
        .sort((a, b) => a.startedAt - b.startedAt || cmpStr(a.playerId, b.playerId))
      : [];
    const lit = ph === 'R3' && S.lit.since !== null;
    return {
      nodeId: WINDOW_NODE,
      lit,
      overlapMs: lit ? Math.min(LIGHT_MS, overlapMs()) : 0,
      needMs: LIGHT_MS,
      hits: ph === 'R3' ? S.lit.hits : 0,
      hitsNeeded: WATER_HITS,
      burns: S.boss.burns,
      burnsRequired: BURNS_REQUIRED,
      lightsRequired: LIGHTS_REQUIRED,
      lights: holders.map((c, i) => ({
        role: LIGHT_ROLES[i] || 'spare',
        holderId: c.playerId,
        counted: counted.has(c.id),
        guttered: isGuttered(c),
        gutterRemainingMs: isGuttered(c) ? Math.max(0, S.gutter.until - S.vt) : 0,
      })),
    };
  }

  function floorItemsView() {
    const floor = {};
    for (const it of S.items.values()) if (it.state === 'STAGED' && it.typeId === WATER_TYPE) floor[it.nodeId] = (floor[it.nodeId] || 0) + 1;
    return Object.keys(floor).sort(cmpStr).map((nodeId) => ({ nodeId, typeId: WATER_TYPE, count: floor[nodeId] }));
  }

  // 20 Dec polish P2-2: public, derived from public positions only (never tracking, never the traitor). A downed seat with
  // SURROUND_TENTACLES live tentacles within one hop cannot be revived in place; the counter is sinking the head (it costs one recovery, so
  // it is only named while the third recovery is not the next one).
  function sinkHint() {
    if (phase() !== 'R3' || !bossUp() || S.boss.recoveries >= MAX_RECOVERIES - 1) return null;
    const live = liveEnemies().filter((e) => !isStunned(e));
    for (const p of playersSorted()) {
      if (!p.downed || !p.connected) continue;
      const near = live.filter((e) => hops(e.nodeId, p.nodeId) <= HIT_RANGE_HOPS).length;
      if (near >= SURROUND_TENTACLES) return { code: SINK_HINT_CODE, targetId: p.id, tentacles: near, text: SINK_HINT_TEXT };
    }
    return null;
  }

  function getSnapshot(pid, opts) {
    const ph = phase();
    const me = pid ? player(pid) : null;
    const myHold = me ? S.holds.get(me.id) || null : null;
    const myRevive = me ? S.revives.find((r) => r.reviverId === me.id) || null : null;
    const isTraitor = Boolean(me) && me.id === S.traitorId;
    const players = playersSorted().map((p) => ({
      id: p.id, name: p.name, nodeId: p.nodeId, connected: p.connected, downed: p.downed,
      ...(opts?.director === true ? { trackingState: p.trackingState } : {}),
    }));
    const nodes = Array.from(S.graph.values()).map((n) => ({
      id: n.id, label: n.label, tags: n.tags.slice(), forbidden: n.forbidden, connections: n.connections.slice(),
      denied: S.crush.state === 'denied' && n.id === DENIED_NODE,
    }));
    const enemies = liveEnemies().map((e) => ({
      id: e.id, kind: e.kind, nodeId: e.nodeId, health: e.hp, maxHealth: e.maxHp, alive: true,
      stunnedMs: Math.max(0, (e.stunnedUntil || 0) - S.vt),
    }));
    const crushTell = S.attacks.find((a) => a.kind === 'tentacle-crush') || null;
    const final = ph === 'COMPLETE' || ph === 'FAILED';
    const snap = {
      type: 'snapshot',
      scenarioId: SCENARIO_ID,
      at: S.vt,
      stopGeneration: S.stopGeneration,
      round: { id: 'KRAKEN', scenarioId: SCENARIO_ID, state: ph, complete: TERMINAL.includes(ph) && ph !== 'STOPPED' },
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
        role: S.camp ? (isTraitor ? 'traitor' : 'honest') : null,
        sabotage: isTraitor ? { available: ph === 'R3' && !S.sabotage.used, used: S.sabotage.used, targetId: S.sabotage.targetId } : null,
        inventory: kit.inventoryOf(me.id),
        nearbyItems: Array.from(S.items.values()).filter((it) => it.state === 'STAGED' && it.nodeId === me.nodeId).map((it) => it.id).sort(),
        throwReadyInMs: Math.max(0, (S.throwAt[me.id] === undefined ? -Infinity : S.throwAt[me.id]) + THROW_COOLDOWN_MS - S.vt),
        hold: myHold ? kit.holdView(myHold) : null,
        revive: myRevive ? { targetId: myRevive.targetId, remainingMs: Math.max(0, myRevive.completeAt - S.vt) } : null,
      } : null,
      players,
      nodes,
      creature: { species: 'kraken', nodeId: S.boss.present ? S.boss.nodeId : null, frozen: S.stopped || S.hostPaused || !isPlay() || (S.boss.present && S.boss.state !== 'UP') },
      haunt: {
        scenarioId: SCENARIO_ID,
        phase: ph,
        host: S.host,
        hostPaused: S.hostPaused,
        pauseReason: S.hostPaused ? 'host-disconnected' : null,
        minPlayers: MIN_PLAYERS,
        partyN: partyN(),
        impossibleSolo: true,
        soloNotice: SOLO_NOTICE,
        traitorMode: traitorMode(),
        window: windowView(),
        deniedNode: S.crush.state === 'denied' ? DENIED_NODE : null,
        crush: { state: S.crush.state, nodeId: DENIED_NODE, landsInMs: crushTell ? Math.max(0, crushTell.hitAt - S.vt) : null },
        clearDurationMs: CLEAR_MS,
        water: { hits: ph === 'R3' ? S.lit.hits : 0, needed: WATER_HITS, available: flasksAvailable(), floorItems: floorItemsView(), cooldownMs: THROW_COOLDOWN_MS,
          resting: ph === 'R3' ? S.restingThrowers.slice() : [] },
        hint: sinkHint(),
        boss: bossView(),
        enemies,
        spawnSerial: S.serialN,
        tells: S.attacks.map((a) => ({ id: a.id, kind: a.kind, sourceId: a.sourceId, targetId: a.targetId, nodeId: a.targetNode, hitInMs: Math.max(0, a.hitAt - S.vt) })),
        revives: S.revives.map((r) => ({ reviverId: r.reviverId, targetId: r.targetId, remainingMs: Math.max(0, r.completeAt - S.vt) })),
        wave: ph === 'R2' ? { index: S.round.wave, total: 2 } : null,
        roundRemainingMs: S.round.deadlineAt === null ? null : Math.max(0, S.round.deadlineAt - S.vt),
        krakenRemainingMs: ph === 'R3' && S.round.deadlineAt !== null ? Math.max(0, S.round.deadlineAt - S.vt) : null,
        breather: ph.startsWith('BREATHER') ? { remainingMs: Math.max(0, BREATHER_MS - S.breatherElapsed) } : null,
        debrief: final ? { traitorId: S.traitorId, sabotage: { used: S.sabotage.used, targetId: S.sabotage.targetId, at: S.sabotage.at } } : null,
        recentEvents: getRecentLog(12),
      },
    };
    if (opts && opts.director === true) {
      snap.director = {
        privateLog: clone(S.privateLog), traitorId: S.traitorId, sabotage: clone(S.sabotage), gutter: clone(S.gutter),
        crush: clone(S.crush), lit: clone(S.lit), fall: clone(S.boss.fall), hitWindow: clone(S.boss.hitWindow), dodgeDraws: S.dodgeN,
        restockAt: S.restockAt,
      };
    }
    return snap;
  }

  // ------------------------------------------------------------ checkpoint / restore
  // SERVER-PRIVATE full state (carries matchNonce and the traitor id). Deep-cloned.
  function checkpoint() {
    return clone(Object.assign({ v: 1, scenarioId: SCENARIO_ID, opts: S.opts }, kit.checkpointCore(), {
      traitorId: S.traitorId,
      sabotage: S.sabotage,
      gutter: S.gutter,
      lit: S.lit,
      restingThrowers: S.restingThrowers,
      items: Array.from(S.items.values()),
      waterN: S.waterN,
      restockAt: S.restockAt,
      enemies: S.enemies,
      serialN: S.serialN,
      spawnCursor: S.spawnCursor,
      attacks: S.attacks,
      atkN: S.atkN,
      boss: S.boss,
      crush: S.crush,
      round: S.round,
      revives: S.revives,
      strikeAt: S.strikeAt,
      throwAt: S.throwAt,
      dodgeN: S.dodgeN,
    }));
  }

  function restore(cp, realNow) {
    const c = clone(typeof cp === 'string' ? JSON.parse(cp) : cp);
    S = build(c.opts);
    kit.restoreCore(c, () => ({ connected: true, goneMs: 0, downed: false, ...newSeat() }), realNow);
    S.traitorId = c.traitorId === undefined ? null : c.traitorId;
    S.sabotage = Object.assign({}, S.sabotage, c.sabotage || {});
    S.gutter = c.gutter || null;
    S.lit = Object.assign({}, S.lit, c.lit || {});
    S.restingThrowers = c.restingThrowers || [];
    S.items = new Map((c.items || []).map((it) => [it.id, it]));
    S.waterN = c.waterN || 0;
    S.restockAt = c.restockAt === undefined ? null : c.restockAt;
    S.enemies = c.enemies || [];
    S.serialN = c.serialN || 0;
    S.spawnCursor = c.spawnCursor || 0;
    S.attacks = c.attacks || [];
    S.atkN = c.atkN || 0;
    S.boss = Object.assign({}, S.boss, c.boss || {});
    S.crush = Object.assign({}, S.crush, c.crush || {});
    S.round = Object.assign({}, S.round, c.round || {});
    S.revives = c.revives || [];
    S.strikeAt = c.strikeAt || {};
    S.throwAt = c.throwAt || {};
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
  createKrakenHaunt,
  createHaunt: createKrakenHaunt,
  SCENARIO_ID,
  DEFINITION_ID,
  WIN_OUTCOME,
  KRAKEN_TIME_UP_OUTCOME,
  RECOVERED_X3_OUTCOME,
  PARTY_WIPED_OUTCOME,
  INSUFFICIENT_ROSTER_OUTCOME,
  ROUND_TIME_UP_OUTCOME,
  WINDOW_NODE,
  DENIED_NODE,
  LIGHT_ROLES,
  SPAWN_NODE,
  SPAWN_CYCLE,
  STOCK_NODE,
  CLEAR_MS,
  LIGHT_MS,
  LIGHTS_REQUIRED,
  WATER_HITS,
  THROW_COOLDOWN_MS,
  WATER_CAPACITY,
  WATER_SPARE,
  WATER_RESTOCK_MS,
  WATER_CAP_SLACK,
  BURNS_REQUIRED,
  BURN_DOWN_MS,
  TENTACLE_BEAT_SLOT_MS,
  TENTACLE_BEAT_SLOTS,
  SURROUND_TENTACLES,
  SINK_HINT_CODE,
  MIN_DISTINCT_STRIKERS,
  WATER_TYPE,
  MIN_PLAYERS,
  TRAITOR_MIN_PARTY,
  GUTTER_MS,
  SABOTAGE_RANGE_HOPS,
  BOSS_HP_PARTY,
  BOSS_HP_SOLO,
  BOSS_DAMAGE,
  SUPPRESS_DAMAGE,
  SUPPRESS_WINDOW_MS,
  SUPPRESSED_DURATION_MS,
  MAX_RECOVERIES,
  BOSS_DODGE,
  TENTACLE_STUN_MS,
  KRAKEN_LIMIT_MS,
  ROUND_LIMIT_MS,
  CRUSH_TELL_MS,
  CRUSH_RETRY_MS,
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
  PLAYER_HP,
  PLAYER_SANITY,
  REVIVE_MS,
  REVIVE_HP,
  HIT_RANGE_HOPS,
  TRACKING_IMMUNITY_DELAY_MS,
  KIND_LIGHT,
  KIND_CLEAR,
  BOSS_ID,
  SOLO_NOTICE,
  HOLD_LEASE_MS,
  BREATHER_MS,
  DISCONNECT_GRACE_MS,
  MAX_PLAYERS,
  MAX_CATCHUP_MS,
};
