'use strict';

/*
 * Pharaoh Mummy full-haunt authoritative loop director (H8-02.pharaoh-burn, "Burn Together"). Engine slug `pharaoh`.
 * Built on haunt-kit.js exactly like leviathan-haunt.js / brute-haunt.js: the haunt owns state S, the kit owns the clock, phases,
 * ALL-STOP, seats, holds, command envelope/replay, judgement gate, inventory helper and checkpoint core.
 *
 * Binding spec: C:/haunt-work/wave14/specs/H8-02-pharaoh.md (every number is tagged there: SOURCE / LOCKED / DESIGN DRAFT).
 *
 * Flow: LOBBY -> begin (impossible-solo/duo is declared in the lobby and refused here) -> PREP (pick torches up) -> start
 *   R1  three mummies. Clear = all dead.
 *   R2  wave one: two mummies; wave two: two mummies. Clear = four dead AND a torch lit at the brazier once.
 *   R3  the Pharaoh sits at mouth, shrouded, and sends N mummies every 30 s. After 4 x N mummies fall he can be struck
 *       (fire x2, normal x0.5). 50 damage in 5 s staggers him for 12 s; only then can three DISTINCT seats' burn holds (each
 *       carrying a lit torch, standing at mouth) overlap for 3000 ms and win. A stagger that ends first is a recovery (HP set to
 *       50%); three recoveries lose.
 * The fire producer (COM-84 is absent) is engine-defined: torches are kit inventory items, lit at the brazier (hall) by a 1500 ms
 * hold, burning TORCH_BURN_MS (24000 by default; a per-house calibration `opts.torchBurnMs`, clamped 15000-40000, because a
 * hop's walking time is a property of the house, not of the engine); a "fire contact" is a beginBurn hold by a seat carrying a
 * lit torch at mouth.
 * Pressure (r1 ruling): while he is staggered the Pharaoh SENDS floor((N-3)/2)+1 mummies at spine (one every 3000 ms), his
 * swing reaches 2 hops, and a swing that finds nobody in reach sends one mummy instead.
 */

const { buildGraph } = require('./engine.js');
const fixture = require('./fixture.js');
const contract = require('../minotaur-scene/sandbox/contract.cjs');
const CAMP = require('../minotaur-scene/sandbox/content/campaign-lifecycle.cjs');
const FINALES = require('../minotaur-scene/sandbox/content/haunt-finales-wave2.json');
const { soak, force } = require('./haunt-shop.js');

const {
  createHauntKit, damageWindow, freshNonce, mixSeed32, normalizeNonce, floorMs, clone, fail, ok,
  PLAY, MOVING, TERMINAL,
  HOLD_LEASE_MS, BREATHER_MS, DISCONNECT_GRACE_MS, MAX_PLAYERS, MAX_CATCHUP_MS,
} = require('./haunt-kit.js');

const SCENARIO = (FINALES.scenarios || []).find((s) => s.id === 'H8-02.pharaoh-burn');
const roleNode = (name, fallback) => (SCENARIO && SCENARIO.roles && SCENARIO.roles[name]) || fallback;

const SCENARIO_ID = 'H8-02.pharaoh-burn';
const DEFINITION_ID = 'campaign.tribute-is-due.draft';
const WIN_OUTCOME = 'PHARAOH_BURNED';
const RECOVERED_X3_OUTCOME = 'PHARAOH_RECOVERED_X3';
const PARTY_WIPED_OUTCOME = 'PARTY_WIPED';
const INSUFFICIENT_ROSTER_OUTCOME = 'INSUFFICIENT_ROSTER';
const ROUND_TIME_UP_OUTCOME = 'ROUND_TIME_UP';

const PHARAOH_NODE = roleNode('pharaoh-fire-1', 'mouth'); // SOURCE slice: all three fire roles stand at mouth
const BRAZIER_NODE = 'hall'; // DESIGN DRAFT: spawn node, 3 hops from mouth
const SPAWN_NODE = 'hall';
const SPAWN_CYCLE = ['corner-a', 'corner-b', 'spine']; // DESIGN DRAFT (shared): repeating mummy spawn order
const TORCH_NODES = ['corner-a', 'corner-b', 'tribute-door', 'hall-fork', 'spine']; // DESIGN DRAFT: stock, never the brazier
const MIN_PLAYERS = 3; // DESIGN DRAFT: 3 burners; solo and duo are impossible (source: "cannot be emulated by one actor")
const BURN_SLOTS = 3; // SOURCE: pharaoh-fire-1/2/3
const SOLO_NOTICE = 'solo: impossible, the Pharaoh needs three burners';

const BURN_OVERLAP_MS = SCENARIO && Number.isInteger(SCENARIO.burnDurationMs) ? SCENARIO.burnDurationMs : 3000; // SOURCE slice "simultaneous 3s fire holds"
const LIGHT_MS = 1500; // DESIGN DRAFT: short brazier hold
const TORCH_BURN_MS = 24000; // DESIGN DRAFT (OQ-2, overseer ruling r1): 3 hops hall -> mouth at ~4 s each + 3 s overlap + slack
const TORCH_BURN_MIN_MS = 15000; // per-house calibration clamp for opts.torchBurnMs
const TORCH_BURN_MAX_MS = 40000;
const FIRE_MULT = 2; // SOURCE L02: fire x2
const NORMAL_DIV = 2; // SOURCE L02: normal x0.5

const BOSS_HP_PARTY = 200; // LOCKED
const BOSS_HP_SOLO = 100; // LOCKED (unreachable: solo is impossible; exported for the lock record)
const BOSS_DAMAGE = 20; // LOCKED
const SUPPRESS_DAMAGE = 50; // LOCKED stun threshold: 50 damage ...
const SUPPRESS_WINDOW_MS = 5000; // ... in 5 s
const SUPPRESSED_DURATION_MS = 12000; // DESIGN DRAFT overseer ruling (includes the 2 s stun)
const MAX_RECOVERIES = 3; // overseer ruling: 3 recoveries lose
const PROCESSIONS = 4; // DESIGN DRAFT pacing: the Pharaoh is shrouded until PROCESSIONS x N mummies fall

const ROUND_LIMIT_MS = 300000; // DESIGN DRAFT shared anti-stall backstop (R1, R2, R3)
const SWING_BASE_MS = 6000; // DESIGN DRAFT: slow boss swing
const SWING_JITTER_MS = 3000; // DESIGN DRAFT: private seeded jitter 0..3000 added to every swing delay
const SWING_TELL_MS = 1500;
const SWING_REACH_HOPS = 2; // DESIGN DRAFT (overseer ruling r1): the swing reaches spine, hall-fork, tribute-door, corner-b
const SEND_NODE = 'spine'; // DESIGN DRAFT: the only approach to mouth
const SEND_FIRST_MS = 1000; // DESIGN DRAFT: the first send comes 1000 ms into the stagger (measured: at +3000 a burn begun inside 1.5 s ends before it can land)
const SEND_EVERY_MS = 3000; // DESIGN DRAFT (overseer ruling r1): then one sent mummy every 3000 ms while staggered
const SEND_FIRST_CHECK_MS = 500; // a sent mummy's first attack check (it is already at the burners' door)
const SEND_LIVE_CAP_FACTOR = 2; // DESIGN DRAFT: an idle-swing send is skipped while 2 x N mummies are already alive
// DESIGN DRAFT (r1 pacing): the whole delay (6000 + 0..3000 at N=3) is scaled by 3/N, so the swing pressure per seat stays constant
// as the extras multiply (measured: at N=8 an unscaled swing deals ~10 damage per seat, a third of the N=3 pressure).
const swingScale = (base, n) => Math.max(1, Math.round((base * MIN_PLAYERS) / Math.max(MIN_PLAYERS, n)));
const sendsPerStagger = (n) => Math.floor((n - 3) / 2) + 1; // N=3 -> 1, 4 -> 1, 5-6 -> 2, 7-8 -> 3

const MUMMY_HP = 20; // LOCKED swarm
const MUMMY_DAMAGE = 10; // LOCKED swarm
const ENEMY_MOVE_MS = 3000; // DESIGN DRAFT (shared)
const ENEMY_ATTACK_FIRST_MS = 2000;
const ENEMY_ATTACK_EVERY_MS = 3500;
const ENEMY_STAGGER_MS = 900; // DESIGN DRAFT (Wave 14 lesson): attack phase = ((serial-1) % SLOTS) * 900 from the PUBLIC spawn serial
const ENEMY_STAGGER_SLOTS = 6;
const ENEMY_TELL_MS = 1000; // LOCKED tells >= 1 s
const SIDESTEP_WINDOW_MS = 500;
const STRIKE_DAMAGE = 20; // LOCKED sword
const PUNCH_DAMAGE = 10; // LOCKED punch
const STRIKE_COOLDOWN_MS = 1000;
const REFILL_MS = 30000; // SOURCE L02: 1 per player every 30 s
const HIT_RANGE_HOPS = 1;

const PLAYER_HP = 100;
const PLAYER_SANITY = 100;
const REVIVE_MS = 3000;
const REVIVE_HP = 50;
const REVIVE_SANITY = 0; // LOCKED: +50 HP, 0 Sanity
const TRACKING_IMMUNITY_DELAY_MS = 2500;
const ITEM_CAPACITY = 2;
const TORCH_TYPE = 'TORCH';

const KIND_BURN = 'pharaoh-burn';
const KIND_LIGHT = 'pharaoh-light';
const KEEP_ATTACKS_REASONS = new Set(['all-stop', 'host-disconnected']); // interrupted attacks are re-telegraphed on resume
const GENERIC_ITEM_ERRORS = new Set(['UNKNOWN_ITEM', 'ITEM_NOT_STAGED', 'WRONG_NODE', 'BAG_FULL', 'ITEM_NOT_CARRIED']);

// Independent counter-based hidden stream (never derived from player answers).
const SALT_SWING = 0x5a17c0de | 0;

const cmpStr = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const numSuffix = (id) => Number(String(id).replace(/^\D+/, '')) || 0;
const pad3 = (v) => String(v).padStart(3, '0');

function createPharaohHaunt(options = {}) {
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
      judgeUnsettled: judgeRun, // Wave 14 lesson: a timeout / third recovery is judged while a seat is past grace but not expired
      checkProgress: () => {
        kit.judge();
        progress();
      },
      validateChannels,
      cancelChannels: cancelChannelExtras,
      cancelPlayerChannels: cancelRevivesOf,
      holdPriority: (ch) => (ch.kind === KIND_BURN ? 1 : 0),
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
    const torchBurnMs = Math.min(TORCH_BURN_MAX_MS, Math.max(TORCH_BURN_MIN_MS, floorMs(opts.torchBurnMs, TORCH_BURN_MS)));
    const savedOpts = { roomId, seed, matchNonce, startAt, pauseOnHostDisconnect, trackingImmunityDelayMs, torchBurnMs };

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
      items: new Map(), // torches: { id, typeId, state, nodeId, carriedBy, litUntil }
      itemN: 0,
      enemies: [],
      serialN: 0,
      spawnCursor: 0,
      attacks: [],
      atkN: 0,
      boss: {
        present: false, nodeId: PHARAOH_NODE, state: 'UP', hp: BOSS_HP_PARTY, maxHp: BOSS_HP_PARTY,
        recoveries: 0, nextSwingAt: null, swingN: 0, hitWindow: [], fall: null, fallN: 0, outcome: null,
      },
      round: { startedAt: 0, deadlineAt: null, wave: 0, refillAt: null, slain: 0, needed: 0, lit: false },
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
  // Solo and duo are impossible: the haunt never starts below MIN_PLAYERS, so there is no solo-hard mode to be in.
  const soloNotice = () => (!S.camp && S.players.size < MIN_PLAYERS ? SOLO_NOTICE : null);
  const bossMax = () => BOSS_HP_PARTY;
  const able = (p) => Boolean(p) && !p.downed && p.connected && p.trackingState === 'tracking';
  const ablePlayers = () => playersSorted().filter(able);
  // Wave 14 tracking-blip ruling: a NEW tell may still pick a connected, living hero whose tracking loss is younger than the
  // anti-cheat delay (last known node), so a few ms of lost tracking at a public beat cannot skip an attack. After the delay: immune.
  const targetablePlayers = () => playersSorted().filter((p) => !p.downed && p.connected && !p.trackingImmune);
  const bossUp = () => S.boss.present && S.boss.state === 'UP';
  const fallActive = () => Boolean(S.boss.fall) && !S.boss.fall.resolved;
  const shrouded = () => S.boss.present && S.round.slain < S.round.needed;
  const liveEnemies = () => S.enemies.filter((e) => !e.dead);
  const enemyById = (id) => S.enemies.find((e) => e.id === id) || null;
  const stream = (salt, n) => mixSeed32(mixSeed32(S.opts.seed, S.opts.matchNonce) ^ salt, n) / 4294967296;
  const intIn = (lo, hi, u) => lo + Math.floor(u * (hi - lo + 1));
  const itemsSorted = () => Array.from(S.items.values()).sort((a, b) => cmpStr(a.id, b.id));
  const lit = (it) => it.litUntil !== null && it.litUntil !== undefined && S.vt < it.litUntil;
  const carried = (pid) => itemsSorted().filter((it) => it.state === 'CARRIED' && it.carriedBy === pid);
  // The seat's brightest carried lit torch (latest deadline, then id) backs a burn hold; any lit carried torch makes a strike fire.
  const litTorchOf = (pid) => carried(pid).filter(lit).sort((a, b) => (b.litUntil - a.litUntil) || cmpStr(a.id, b.id))[0] || null;
  const fireOf = (pid) => litTorchOf(pid) !== null;
  const burnHolds = () => Array.from(S.holds.values()).filter((c) => c.kind === KIND_BURN).sort((a, b) => cmpStr(a.playerId, b.playerId));
  const lightHolds = () => Array.from(S.holds.values()).filter((c) => c.kind === KIND_LIGHT).sort((a, b) => cmpStr(a.playerId, b.playerId));
  const burning = (pid) => S.holds.get(pid)?.kind === KIND_BURN;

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

  // ------------------------------------------------------------ enemies (mummies)
  function spawnNode() {
    const node = SPAWN_CYCLE[S.spawnCursor % SPAWN_CYCLE.length];
    S.spawnCursor += 1;
    return node;
  }

  function spawnMummies(count, wave) {
    for (let i = 0; i < count; i += 1) {
      S.serialN += 1;
      const e = {
        id: `mummy-${pad3(S.serialN)}`, serial: S.serialN, kind: 'mummy', wave, nodeId: spawnNode(),
        hp: MUMMY_HP, maxHp: MUMMY_HP, damage: MUMMY_DAMAGE, dead: false,
        nextMoveAt: S.vt + ENEMY_MOVE_MS,
        nextAttackAt: S.vt + ENEMY_ATTACK_FIRST_MS + ((S.serialN - 1) % ENEMY_STAGGER_SLOTS) * ENEMY_STAGGER_MS,
      };
      S.enemies.push(e);
      log('enemy-spawned', { enemyId: e.id, kind: e.kind, nodeId: e.nodeId });
    }
  }

  // The Pharaoh SENDS a mummy at spine (r1 ruling): same stats and public serial ids, but its first attack check is 500 ms away
  // and the spawn cycle cursor is untouched. Sends are spaced 3000 ms apart, so their beats are phase-shifted by construction.
  function sendMummy(reason) {
    S.serialN += 1;
    const e = {
      id: `mummy-${pad3(S.serialN)}`, serial: S.serialN, kind: 'mummy', wave: 3, nodeId: SEND_NODE,
      hp: MUMMY_HP, maxHp: MUMMY_HP, damage: MUMMY_DAMAGE, dead: false,
      nextMoveAt: S.vt + ENEMY_MOVE_MS,
      nextAttackAt: S.vt + SEND_FIRST_CHECK_MS,
    };
    S.enemies.push(e);
    log('enemy-spawned', { enemyId: e.id, kind: e.kind, nodeId: e.nodeId, sentBy: 'pharaoh', reason });
  }

  function killEnemy(e) {
    e.dead = true;
    e.hp = 0;
    S.round.slain += 1;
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

  function dropAttack(a, reason) {
    removeAttack(a);
    log('attack-cancelled', { id: a.id, kind: a.kind, sourceId: a.sourceId, targetId: a.targetId, reason });
  }

  function cancelAttacks(reason) {
    if (S.attacks.length) log('attacks-cancelled', { reason, count: S.attacks.length });
    S.attacks = [];
  }

  function dropAttacksAimedAt(pid, reason) {
    for (const a of S.attacks.slice()) if (a.targetId === pid) dropAttack(a, reason);
  }

  function resolveAttack(a) {
    removeAttack(a);
    const isBoss = a.sourceId === 'pharaoh';
    const src = isBoss ? null : enemyById(a.sourceId);
    if (isBoss ? !bossUp() : !src || src.dead) {
      log('attack-cancelled', { id: a.id, kind: a.kind, sourceId: a.sourceId, targetId: a.targetId, reason: 'source-gone' });
      return;
    }
    const t = player(a.targetId);
    const from = isBoss ? PHARAOH_NODE : src.nodeId;
    // Hit only if the locked target is still damageable at its locked node and in range.
    const stands = Boolean(t) && t.connected && !t.downed && !t.trackingImmune && t.nodeId === a.targetNode && hops(from, a.targetNode) <= (isBoss ? SWING_REACH_HOPS : HIT_RANGE_HOPS);
    // Burners are never the swing's victim BY CONSTRUCTION: a burn hold exists only while the Pharaoh is staggered, and a
    // stagger drops every pending swing (beginFall) and disarms the swing clock; a swing only runs while UP (bossUp above).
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

  // ------------------------------------------------------------ the Pharaoh
  const swingDelay = () => {
  S.boss.swingN += 1;
  const n = partyN();
  return swingScale(SWING_BASE_MS, n) + intIn(0, swingScale(SWING_JITTER_MS, n), stream(SALT_SWING, S.boss.swingN));
};

  function bossTick() {
    const b = S.boss;
    if (!bossUp() || b.nextSwingAt === null || S.vt < b.nextSwingAt) return;
    b.nextSwingAt = S.vt + swingDelay();
    if (!kit.canScheduleActions() || S.attacks.some((a) => a.kind === 'pharaoh-swing')) return;
    const hero = nearestHero(PHARAOH_NODE, targetablePlayers());
    if (hero && hero.dist <= SWING_REACH_HOPS) {
      beginAttack({ kind: 'pharaoh-swing', sourceId: 'pharaoh', targetId: hero.p.id, targetNode: hero.p.nodeId, damage: BOSS_DAMAGE, tellMs: SWING_TELL_MS });
    } else if (liveEnemies().length < SEND_LIVE_CAP_FACTOR * partyN()) {
      sendMummy('idle-swing'); // nobody in reach: the swing becomes a sent mummy (the send itself discloses the beat, like a tell)
    }
  }

  // While staggered he sends mummies at spine (one every SEND_EVERY_MS) so the burners and the mummy-holders have a real job.
  function sendTick() {
    const f = S.boss.fall;
    if (!f || f.resolved || !f.sendsLeft || S.vt < f.nextSendAt) return;
    f.nextSendAt = S.vt + SEND_EVERY_MS;
    if (!kit.canScheduleActions()) return; // delayed, never banked (an unsettled roster / host pause creates no work)
    f.sendsLeft -= 1;
    sendMummy('stagger');
  }

  function beginFall(pid, endAt) {
    const b = S.boss;
    b.fallN += 1;
    b.state = 'STAGGERED';
    b.fall = { id: `fall-${b.fallN}`, startAt: S.vt, endAt, strikerId: pid, resolved: false, sendsLeft: sendsPerStagger(partyN()), nextSendAt: S.vt + SEND_FIRST_MS };
    b.nextSwingAt = null;
    for (const a of S.attacks.filter((x) => x.sourceId === 'pharaoh')) dropAttack(a, 'pharaoh-staggered');
    log('pharaoh-staggered', { strikerId: pid, durationMs: SUPPRESSED_DURATION_MS });
  }

  // The ONE place a stagger ends. Idempotent per fall: recovery fires exactly once.
  function recoverPharaoh(cause) {
    const b = S.boss;
    if (!b.fall || b.fall.resolved) return;
    b.fall.resolved = true;
    b.fall = null;
    b.state = 'UP';
    b.recoveries += 1;
    const window = { hits: b.hitWindow, suppressedUntil: S.vt, striker: null };
    damageWindow.recover(window, S.vt, b); // SETS hp to floor(50% of max), never heals +50%
    b.hitWindow = window.hits;
    for (const ch of burnHolds()) cancelHold(ch.playerId, 'pharaoh-recovered');
    b.nextSwingAt = S.vt + swingDelay();
    log('pharaoh-recovered', { cause, recoveries: Math.min(b.recoveries, MAX_RECOVERIES), maxRecoveries: MAX_RECOVERIES });
  }

  function updateFall() {
    const f = S.boss.fall;
    if (f && !f.resolved && S.vt >= f.endAt) recoverPharaoh('window-expired');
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

  // ------------------------------------------------------------ torches, light and burn holds
  // P2-4 (r1): a public torch line names the holder ONLY when that seat's public `lit` flag flips (its last lit torch went out).
  // A spare lit torch burning out while another stays lit logs without a holder or a node (the holder goes to the private log).
  function torchTick() {
    const out = itemsSorted().filter((it) => it.litUntil !== null && it.litUntil !== undefined && S.vt >= it.litUntil);
    for (const it of out) it.litUntil = null;
    for (const it of out) {
      const carriedBy = it.state === 'CARRIED' ? it.carriedBy : null;
      const flips = carriedBy !== null && !fireOf(carriedBy) && out.filter((o) => o.state === 'CARRIED' && o.carriedBy === carriedBy).slice(-1)[0] === it;
      if (carriedBy === null) log('torch-out', { holderId: null, nodeId: it.nodeId });
      else if (flips) log('torch-out', { holderId: carriedBy, nodeId: player(carriedBy)?.nodeId ?? null });
      else { log('torch-out', { holderId: null, nodeId: null }); kit.plog('torch-out', { holderId: carriedBy, itemId: it.id }); }
      for (const ch of Array.from(S.holds.values()).sort((a, b) => cmpStr(a.playerId, b.playerId))) {
        if (ch.kind === KIND_BURN && ch.itemId === it.id) cancelHold(ch.playerId, 'torch-out');
      }
    }
  }

  function extinguishAll() {
    for (const it of S.items.values()) it.litUntil = null;
  }

  function backing(ch) {
    const it = ch.itemId ? S.items.get(ch.itemId) : null;
    return it && it.state === 'CARRIED' && it.carriedBy === ch.playerId ? it : null;
  }

  function burnPredicate(pid, ch) {
    const p = player(pid);
    if (!(phase() === 'R3' && able(p) && p.nodeId === ch.nodeId && p.nodeId === PHARAOH_NODE && ch.stopGeneration === S.stopGeneration)) return false;
    if (!S.boss.present || !fallActive() || S.vt >= S.boss.fall.endAt) return false;
    const it = backing(ch);
    return Boolean(it) && lit(it);
  }

  function lightPredicate(pid, ch) {
    const p = player(pid);
    if (!(PLAY.includes(phase()) && able(p) && p.nodeId === ch.nodeId && p.nodeId === BRAZIER_NODE && ch.stopGeneration === S.stopGeneration)) return false;
    return Boolean(backing(ch));
  }

  // Three burn slots, all valid and leased at once. The overlap started when the LAST of them began; any dropped holder removes its
  // hold and a replacement starts a new overlap, so no progress is ever banked and a dropped role never auto-completes.
  function burnCollective() {
    const holds = burnHolds();
    if (holds.length !== BURN_SLOTS) return null;
    for (const ch of holds) if (S.vt >= ch.leaseExpiresAt || !burnPredicate(ch.playerId, ch)) return null;
    return { holds, since: Math.max(...holds.map((c) => c.startedAt)) };
  }

  function validateChannels() {
    if (S.stopped) return;
    for (const [pid, ch] of kit.holdEntriesByPriority()) {
      const p = player(pid);
      let good = Boolean(p && able(p) && PLAY.includes(phase()) && ch.stopGeneration === S.stopGeneration);
      if (good && ch.kind === KIND_BURN) good = burnPredicate(pid, ch);
      else if (good && ch.kind === KIND_LIGHT) good = lightPredicate(pid, ch);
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
    S.boss.present = false;
    S.boss.state = 'UP';
    S.boss.nextSwingAt = null;
    S.boss.hitWindow = [];
    S.boss.fall = null;
    S.round.wave = 0;
    S.round.refillAt = null;
    S.round.slain = 0;
    S.round.needed = 0;
    S.round.lit = false;
    extinguishAll();
  }

  function startRound(n) {
    resetEncounter();
    S.round.startedAt = S.vt;
    S.round.deadlineAt = S.vt + ROUND_LIMIT_MS;
    if (n === 1) {
      spawnMummies(3, 1);
    } else if (n === 2) {
      S.round.wave = 1;
      spawnMummies(2, 1);
    } else {
      S.boss.present = true;
      S.boss.state = 'UP';
      S.boss.recoveries = 0;
      S.boss.maxHp = bossMax();
      S.boss.hp = bossMax();
      S.boss.nextSwingAt = S.vt + swingDelay();
      S.round.needed = PROCESSIONS * partyN();
      spawnMummies(partyN(), 3);
      S.round.refillAt = S.vt + REFILL_MS;
    }
    resetRoundMeters();
    log('round-started', { round: n });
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

  // A terminal checkpoint carries no armed swing / refill timer.
  function quietTimers() {
    S.boss.nextSwingAt = null;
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
    log('failed', { outcome, recoveries: Math.min(S.boss.recoveries, MAX_RECOVERIES) });
  }

  // Timeout always wins. Roster loss waits for the expiry batch (rosterGate); a third recovery loses at once.
  function judgeRun() {
    if (S.round.deadlineAt !== null && S.vt >= S.round.deadlineAt) {
      failRun(ROUND_TIME_UP_OUTCOME);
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
      if (S.round.wave === 1 && S.enemies.filter((e) => e.wave === 1).every((e) => e.dead)) {
        S.round.wave = 2;
        spawnMummies(2, 2);
        log('wave-started', { round: 2, wave: 2 });
      }
      if (S.round.wave === 2 && S.enemies.every((e) => e.dead) && S.round.lit) reportClear(2);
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
    // 1) attack checks: nearest targetable hero <= 1 hop, locked pid + node, 1000 ms tell (a holder is NOT shielded from mummies)
    for (const e of enemies) {
      if (S.vt < e.nextAttackAt) continue;
      e.nextAttackAt = S.vt + ENEMY_ATTACK_EVERY_MS;
      if (!kit.canScheduleActions() || S.attacks.some((a) => a.sourceId === e.id)) continue;
      const hero = nearestHero(e.nodeId, targetablePlayers());
      if (hero && hero.dist <= HIT_RANGE_HOPS) {
        beginAttack({ kind: 'mummy-strike', sourceId: e.id, targetId: hero.p.id, targetNode: hero.p.nodeId, damage: e.damage, tellMs: ENEMY_TELL_MS });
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
    S.round.refillAt = S.vt + REFILL_MS; // never accumulates missed waves
    if (!S.boss.present || !kit.canScheduleActions()) return; // skip this refill without banking it
    spawnMummies(Math.max(0, partyN() - liveEnemies().length), 3);
  }

  function advancePlayStep(dt) {
    kit.stepClock(dt);
    if (!PLAY.includes(phase())) return;
    if (S.round.deadlineAt !== null && S.vt >= S.round.deadlineAt) { kit.judge(); return; } // phase timeout first
    // Resolve simultaneous hits, hold losses and revives before the kit settles the verdict.
    kit.batch(() => {
      kit.expireHolds();
      updateFall();
      torchTick();
      activateDueTrackingImmunities();
      resolveDueAttacks();
      bossTick();
      sendTick();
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
      if (S.boss.nextSwingAt !== null) edge(S.boss.nextSwingAt);
      if (fallActive() && S.boss.fall.sendsLeft > 0) edge(S.boss.fall.nextSendAt);
      for (const it of S.items.values()) if (it.litUntil !== null && it.litUntil !== undefined) edge(it.litUntil);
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
  function startLight(pid, p, cmd) {
    if (!PLAY.includes(phase())) return fail('WRONG_PHASE', 'torches are lit during a round');
    if (typeof cmd.itemId !== 'string' || !cmd.itemId.trim()) return fail('INVALID_COMMAND', 'itemId required');
    if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
    if (p.nodeId !== BRAZIER_NODE) return fail('NOT_AT_BRAZIER', `light torches at the brazier (${BRAZIER_NODE})`);
    const it = S.items.get(cmd.itemId.trim());
    if (!it || it.typeId !== TORCH_TYPE || it.state !== 'CARRIED' || it.carriedBy !== pid) return fail('ITEM_UNAVAILABLE', 'that item is not available');
    const r = newHold(pid, KIND_LIGHT, BRAZIER_NODE, LIGHT_MS, it.id, TORCH_TYPE);
    if (r.err) return r.err;
    log('light-started', { nodeId: BRAZIER_NODE, playerId: pid });
    return ok(kit.holdResult(r.ch));
  }

  function finishLight(pid, cmd) {
    if (!PLAY.includes(phase())) return fail('WRONG_PHASE', 'torches are lit during a round');
    const r = confirmHold(pid, KIND_LIGHT, cmd, 'one and a half seconds at the brazier required');
    if (r.err) return r.err;
    if (!lightPredicate(pid, r.ch)) {
      cancelHold(pid, 'invalidated');
      return fail('HOLD_INTERRUPTED', 'the lighting was interrupted');
    }
    const it = backing(r.ch);
    const wasLit = fireOf(pid);
    it.litUntil = S.vt + S.opts.torchBurnMs;
    S.round.lit = true;
    cancelHold(pid, 'light-complete');
    // P2-4: the lighter is named publicly only when that seat's public flame flips on; relighting while already lit names nobody.
    log('torch-lit', wasLit ? { nodeId: BRAZIER_NODE } : { nodeId: BRAZIER_NODE, playerId: pid });
    kit.plog('torch-lit', { playerId: pid, itemId: it.id, litUntil: it.litUntil });
    return ok({ completed: true, litForMs: S.opts.torchBurnMs });
  }

  function startBurn(pid, p) {
    if (phase() !== 'R3') return fail('WRONG_PHASE', 'the Pharaoh burns in R3');
    if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
    if (!able(p)) return fail('NOT_ABLE', 'you cannot act right now');
    if (p.nodeId !== PHARAOH_NODE) return fail('NOT_AT_PHARAOH', `stand at ${PHARAOH_NODE} to burn the Pharaoh`);
    if (!S.boss.present || !fallActive()) return fail('PHARAOH_NOT_STAGGERED', 'the wrappings only take fire while the Pharaoh is staggered');
    const torch = litTorchOf(pid);
    if (!torch) return fail('NO_LIT_TORCH', 'carry a lit torch to burn him');
    if (burnHolds().length >= BURN_SLOTS) return fail('BURN_FULL', 'three burners are already at the Pharaoh');
    const r = newHold(pid, KIND_BURN, PHARAOH_NODE, BURN_OVERLAP_MS, torch.id, TORCH_TYPE);
    if (r.err) return r.err;
    log('burn-started', { nodeId: PHARAOH_NODE, playerId: pid });
    return ok(kit.holdResult(r.ch));
  }

  function finishBurn(pid, cmd) {
    if (phase() !== 'R3') return fail('WRONG_PHASE', 'the Pharaoh burns in R3');
    const r = confirmHold(pid, KIND_BURN, cmd, null);
    if (r.err) return r.err;
    if (!burnPredicate(pid, r.ch)) {
      cancelHold(pid, 'invalidated');
      return fail('HOLD_INTERRUPTED', 'the burn was interrupted');
    }
    if (!kit.rosterStatus().settled) return fail('ROSTER_UNSETTLED', 'wait for disconnected seats to be reconciled');
    const col = burnCollective();
    if (!col) return fail('PARTNERS_NOT_READY', 'three burners with lit torches must hold at the same time');
    if (S.vt - col.since < BURN_OVERLAP_MS) return fail('HOLD_TOO_SHORT', 'three seconds of simultaneous burning required');
    winRun();
    return ok({ completed: true, outcome: WIN_OUTCOME });
  }

  // Validate the target first (a shrouded or staggered Pharaoh is refused whatever the cooldown), then the cooldown, then apply.
  function strikeTarget(pid, p, cmd) {
    if (!PLAY.includes(phase())) return fail('WRONG_PHASE', 'strikes happen during a round');
    if (typeof cmd.targetId !== 'string' || !cmd.targetId.trim()) return fail('INVALID_COMMAND', 'targetId required');
    const weapon = cmd.weapon === undefined ? 'sword' : cmd.weapon;
    if (weapon !== 'sword' && weapon !== 'punch') return fail('INVALID_COMMAND', 'weapon must be sword or punch');
    if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
    const tid = cmd.targetId.trim();
    const e = tid === 'pharaoh' ? null : enemyById(tid);
    const bad = tid === 'pharaoh' ? bossStrikeError(p) : (!e ? fail('UNKNOWN_TARGET', 'no such target')
      : e.dead ? fail('TARGET_DEAD', 'that target is already dead')
        : hops(p.nodeId, e.nodeId) > HIT_RANGE_HOPS ? fail('OUT_OF_RANGE', 'too far from the target') : null);
    if (bad) return bad;
    if (S.vt - (S.strikeAt[pid] === undefined ? -Infinity : S.strikeAt[pid]) < STRIKE_COOLDOWN_MS) return fail('COOLDOWN', 'strike is cooling down');
    S.strikeAt[pid] = S.vt; // an accepted legal strike spends the cooldown
    const base = force(S, weapon === 'punch' ? PUNCH_DAMAGE : STRIKE_DAMAGE);
    const fire = fireOf(pid);
    const amount = fire ? base * FIRE_MULT : base / NORMAL_DIV; // SOURCE L02: fire x2, normal x0.5
    return tid === 'pharaoh' ? strikeBoss(pid, amount, fire) : strikeEnemy(pid, e, amount, fire);
  }

  function strikeEnemy(pid, e, amount, fire) {
    e.hp = Math.max(0, e.hp - amount);
    log('enemy-struck', { playerId: pid, targetId: e.id, damage: amount, fire, dead: e.hp === 0 });
    if (e.hp === 0) killEnemy(e);
    return ok({ targetId: e.id, damage: amount, fire, dead: e.dead, remainingHealth: e.hp });
  }

  function bossStrikeError(p) {
    if (!S.boss.present) return fail('NOT_IN_PLAY', 'the Pharaoh is not in this chamber yet');
    if (shrouded()) return fail('PHARAOH_SHROUDED', 'the Pharaoh is shrouded until his procession has fallen');
    if (!bossUp()) return fail('PHARAOH_STAGGERED', 'the Pharaoh is already staggered');
    if (hops(p.nodeId, PHARAOH_NODE) > HIT_RANGE_HOPS) return fail('OUT_OF_RANGE', 'too far from the Pharaoh');
    return null;
  }

  function strikeBoss(pid, amount, fire) {
    const r = applyBossDamage(pid, amount);
    log('pharaoh-struck', { playerId: pid, damage: amount, fire, fell: r.fell });
    return ok({ targetId: 'pharaoh', damage: amount, fire, fell: r.fell, windowDamage: r.fell ? SUPPRESS_DAMAGE : r.windowDamage });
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

  // Every item error is generic (brief ruling): nothing reveals who holds what.
  function itemCommand(pid, p, cmd, pick) {
    let r;
    if (pick) {
      r = kit.pickupItem(pid, cmd, { capacity: ITEM_CAPACITY, guard: () => (isBusy(pid) ? fail('ALREADY_CHANNELLING', 'already performing a hold or revive') : null) });
    } else r = kit.dropItem(pid, cmd);
    if (r.err) return GENERIC_ITEM_ERRORS.has(r.err.error.code) ? fail('ITEM_UNAVAILABLE', 'that item is not available') : r.err;
    log(pick ? 'item-picked-up' : 'item-dropped', { nodeId: p.nodeId });
    kit.plog(pick ? 'item-picked-up' : 'item-dropped', { playerId: pid, itemId: r.item.id });
    return ok({ itemId: r.item.id, nodeId: p.nodeId });
  }

  function runBegin(pid) {
    if (pid !== S.host) return fail('NOT_HOST', 'only the host can begin');
    if (phase() !== 'LOBBY') return fail('WRONG_PHASE', `cannot begin from ${phase()}`);
    if (S.players.size < MIN_PLAYERS) return fail('NOT_ENOUGH_PLAYERS', `${SOLO_NOTICE} (need ${MIN_PLAYERS} players)`);
    if (playersSorted().some((x) => !x.connected)) return fail('SEATS_NOT_CONNECTED', 'every reserved seat must be connected');
    const layout = kit.validateLayout(S.graph);
    if (!layout.ok) return layout;
    S.boss.maxHp = bossMax();
    S.boss.hp = bossMax();
    S.camp = CAMP.createCampaign(DEFINITION_ID, 'PROGRESSIVE', {
      runId: `pharaoh-${S.opts.roomId}-${S.opts.seed}`,
      hostActorId: S.host,
      layoutId: S.opts.roomId,
      partyAtStart: playersSorted().map((x) => x.id),
      seed: S.opts.seed,
      now: S.real,
    });
    const n = S.players.size;
    for (let i = 1; i <= n + 1; i += 1) { // one torch per burner plus a spare, staged on playable nodes (never the brazier)
      S.items.set(`torch-${i}`, { id: `torch-${i}`, typeId: TORCH_TYPE, state: 'STAGED', nodeId: TORCH_NODES[(i - 1) % TORCH_NODES.length], carriedBy: null, litUntil: null });
    }
    S.itemN = n + 1;
    log('begin', { scenarioId: SCENARIO_ID, players: n, bossHpMax: bossMax(), burnersRequired: BURN_SLOTS });
    return ok({ phase: phase(), bossHpMax: bossMax(), soloHard: false, soloNotice: null, burnersRequired: BURN_SLOTS, torches: n + 1 });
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
      case 'begin': return runBegin(pid);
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
      case 'pickupItem': { const d = needUp(); return d || itemCommand(pid, p, cmd, true); }
      case 'dropItem': { const d = needUp(); return d || itemCommand(pid, p, cmd, false); }
      case 'strike': { const d = needUp(); return d || strikeTarget(pid, p, cmd); }
      case 'sidestep': { const d = needUp(); return d || runSidestep(pid); }
      case 'beginLight': { const d = needUp(); return d || startLight(pid, p, cmd); }
      case 'finishLight': { const d = needUp(); return d || finishLight(pid, cmd); }
      case 'beginBurn': { const d = needUp(); return d || startBurn(pid, p); }
      case 'finishBurn': { const d = needUp(); return d || finishBurn(pid, cmd); }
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
    return { playerId: id, nodeId: SPAWN_NODE, soloNotice: soloNotice() };
  }

  // A seat dropped its connection (the kit already flipped `connected`). A host drop FREEZES play and erases nothing.
  function onSeatDisconnect(p) {
    for (const r of S.revives.filter((x) => x.targetId === p.id)) log('revive-cancelled', { reviverId: r.reviverId, targetId: p.id, reason: 'target-disconnected' });
    S.revives = S.revives.filter((r) => r.targetId !== p.id);
    // P2-3 (r1): an OPEN tell aimed at this seat is NOT cancelled. It resolves at its locked node if the seat is connected again
    // by hitAt (resolveAttack), otherwise it misses; a short disconnect is no free dodge. Expiry still drops it (releaseSeat).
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
      id: 'pharaoh',
      species: 'pharaoh',
      present: b.present,
      nodeId: b.present ? b.nodeId : null,
      state: !b.present ? 'ABSENT' : b.state,
      staggered: b.present && b.state === 'STAGGERED',
      shrouded: shrouded(),
      hp: b.hp,
      maxHp: b.maxHp,
      strikerId: f ? f.strikerId : null,
      suppressionRemainingMs: f ? Math.max(0, f.endAt - S.vt) : 0,
      suppressionThreshold: SUPPRESS_DAMAGE,
      recoveries: Math.min(b.recoveries, MAX_RECOVERIES), // displayed value is clamped: a deferred verdict never shows 4 / 3
      maxRecoveries: MAX_RECOVERIES,
      sendsLeft: f ? (f.sendsLeft || 0) : 0,
      outcome: b.outcome,
    };
  }

  function burnView() {
    const holds = burnHolds();
    const col = phase() === 'R3' ? burnCollective() : null;
    return {
      required: BURN_SLOTS,
      durationMs: BURN_OVERLAP_MS,
      burners: holds.map((c) => c.playerId),
      overlapActive: Boolean(col),
      overlapMs: col ? Math.min(BURN_OVERLAP_MS, Math.max(0, S.vt - col.since)) : 0,
    };
  }

  function floorTorches() {
    const by = new Map();
    for (const it of itemsSorted()) {
      if (it.state !== 'STAGED') continue;
      const row = by.get(it.nodeId) || { nodeId: it.nodeId, count: 0, lit: 0 };
      row.count += 1;
      if (lit(it)) row.lit += 1;
      by.set(it.nodeId, row);
    }
    return Array.from(by.values()).sort((a, b) => cmpStr(a.nodeId, b.nodeId));
  }

  function getSnapshot(pid, opts) {
    const ph = phase();
    const me = pid ? player(pid) : null;
    const myHold = me ? S.holds.get(me.id) || null : null;
    const myRevive = me ? S.revives.find((r) => r.reviverId === me.id) || null : null;
    const players = playersSorted().map((p) => ({
      id: p.id, name: p.name, nodeId: p.nodeId, connected: p.connected, downed: p.downed,
      lit: fireOf(p.id), burning: burning(p.id), lighting: S.holds.get(p.id)?.kind === KIND_LIGHT,
      ...(opts?.director === true ? { trackingState: p.trackingState } : {}),
    }));
    const nodes = Array.from(S.graph.values()).map((n) => ({
      id: n.id, label: n.label, tags: n.tags.slice(), forbidden: n.forbidden, connections: n.connections.slice(),
    }));
    const enemies = liveEnemies().map((e) => ({ id: e.id, kind: e.kind, nodeId: e.nodeId, health: e.hp, maxHealth: e.maxHp, alive: true }));
    const notice = soloNotice();
    const snap = {
      type: 'snapshot',
      scenarioId: SCENARIO_ID,
      at: S.vt,
      stopGeneration: S.stopGeneration,
      round: { id: 'PHARAOH', scenarioId: SCENARIO_ID, state: ph, complete: TERMINAL.includes(ph) && ph !== 'STOPPED' },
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
        nearbyItems: itemsSorted().filter((it) => it.state === 'STAGED' && it.nodeId === me.nodeId).map((it) => it.id),
        torches: carried(me.id).map((it) => ({ itemId: it.id, lit: lit(it), litRemainingMs: lit(it) ? it.litUntil - S.vt : 0 })),
        hold: myHold ? kit.holdView(myHold) : null,
        revive: myRevive ? { targetId: myRevive.targetId, remainingMs: Math.max(0, myRevive.completeAt - S.vt) } : null,
      } : null,
      players,
      nodes,
      creature: { species: 'pharaoh', nodeId: S.boss.present ? S.boss.nodeId : null, frozen: S.stopped || S.hostPaused || !isPlay() || !bossUp() },
      haunt: {
        scenarioId: SCENARIO_ID,
        phase: ph,
        host: S.host,
        hostPaused: S.hostPaused,
        pauseReason: S.hostPaused ? 'host-disconnected' : null,
        minPlayers: MIN_PLAYERS,
        partyN: partyN(),
        soloHard: false,
        solo: { impossible: true, notice: SOLO_NOTICE, active: notice !== null },
        soloNotice: notice,
        burnersRequired: BURN_SLOTS,
        pharaohNode: PHARAOH_NODE,
        brazierNode: BRAZIER_NODE,
        lightDurationMs: LIGHT_MS,
        torchBurnMs: S.opts.torchBurnMs,
        floorTorches: floorTorches(),
        burn: burnView(),
        lighters: lightHolds().map((c) => c.playerId),
        procession: { slain: S.round.slain, needed: S.round.needed },
        boss: bossView(),
        enemies,
        spawnSerial: S.serialN,
        tells: S.attacks.map((a) => ({ id: a.id, kind: a.kind, sourceId: a.sourceId, targetId: a.targetId, nodeId: a.targetNode, hitInMs: Math.max(0, a.hitAt - S.vt) })),
        revives: S.revives.map((r) => ({ reviverId: r.reviverId, targetId: r.targetId, remainingMs: Math.max(0, r.completeAt - S.vt) })),
        wave: ph === 'R2' ? { index: S.round.wave, total: 2, torchLit: S.round.lit } : null,
        roundRemainingMs: S.round.deadlineAt === null ? null : Math.max(0, S.round.deadlineAt - S.vt),
        breather: ph.startsWith('BREATHER') ? { remainingMs: Math.max(0, BREATHER_MS - S.breatherElapsed) } : null,
        recentEvents: getRecentLog(12),
      },
    };
    if (opts && opts.director === true) {
      snap.director = {
        privateLog: clone(S.privateLog),
        boss: { nextSwingAt: S.boss.nextSwingAt, swingN: S.boss.swingN },
        fall: clone(S.boss.fall),
        hitWindow: clone(S.boss.hitWindow),
        items: itemsSorted().map((it) => clone(it)),
      };
    }
    return snap;
  }

  // ------------------------------------------------------------ checkpoint / restore
  // SERVER-PRIVATE full state (carries matchNonce and the swing schedule). Deep-cloned.
  function checkpoint() {
    return clone(Object.assign({ v: 1, scenarioId: SCENARIO_ID, opts: S.opts }, kit.checkpointCore(), {
      items: itemsSorted(),
      itemN: S.itemN,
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
    S.items = new Map((c.items || []).map((it) => [it.id, it]));
    S.itemN = c.itemN || 0;
    S.enemies = c.enemies || [];
    S.serialN = c.serialN || 0;
    S.spawnCursor = c.spawnCursor || 0;
    S.attacks = c.attacks || [];
    S.atkN = c.atkN || 0;
    S.boss = Object.assign({}, S.boss, c.boss || {});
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
  createPharaohHaunt,
  createHaunt: createPharaohHaunt,
  SCENARIO_ID,
  DEFINITION_ID,
  WIN_OUTCOME,
  RECOVERED_X3_OUTCOME,
  PARTY_WIPED_OUTCOME,
  INSUFFICIENT_ROSTER_OUTCOME,
  ROUND_TIME_UP_OUTCOME,
  PHARAOH_NODE,
  BRAZIER_NODE,
  SPAWN_NODE,
  SPAWN_CYCLE,
  TORCH_NODES,
  MIN_PLAYERS,
  BURN_SLOTS,
  SOLO_NOTICE,
  BURN_OVERLAP_MS,
  LIGHT_MS,
  TORCH_BURN_MS,
  TORCH_BURN_MIN_MS,
  TORCH_BURN_MAX_MS,
  FIRE_MULT,
  NORMAL_DIV,
  BOSS_HP_PARTY,
  BOSS_HP_SOLO,
  BOSS_DAMAGE,
  SUPPRESS_DAMAGE,
  SUPPRESS_WINDOW_MS,
  SUPPRESSED_DURATION_MS,
  MAX_RECOVERIES,
  PROCESSIONS,
  ROUND_LIMIT_MS,
  SWING_BASE_MS,
  SWING_JITTER_MS,
  SWING_TELL_MS,
  swingScale,
  SWING_REACH_HOPS,
  SEND_NODE,
  SEND_FIRST_MS,
  SEND_EVERY_MS,
  SEND_FIRST_CHECK_MS,
  SEND_LIVE_CAP_FACTOR,
  sendsPerStagger,
  MUMMY_HP,
  MUMMY_DAMAGE,
  ENEMY_MOVE_MS,
  ENEMY_ATTACK_FIRST_MS,
  ENEMY_ATTACK_EVERY_MS,
  ENEMY_STAGGER_MS,
  ENEMY_STAGGER_SLOTS,
  ENEMY_TELL_MS,
  SIDESTEP_WINDOW_MS,
  STRIKE_DAMAGE,
  PUNCH_DAMAGE,
  STRIKE_COOLDOWN_MS,
  REFILL_MS,
  PLAYER_HP,
  PLAYER_SANITY,
  REVIVE_MS,
  REVIVE_HP,
  HIT_RANGE_HOPS,
  TRACKING_IMMUNITY_DELAY_MS,
  ITEM_CAPACITY,
  TORCH_TYPE,
  KIND_BURN,
  KIND_LIGHT,
  HOLD_LEASE_MS,
  BREATHER_MS,
  DISCONNECT_GRACE_MS,
  MAX_PLAYERS,
  MAX_CATCHUP_MS,
};
