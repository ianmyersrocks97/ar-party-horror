'use strict';

/*
 * Hulking Brute full-haunt authoritative loop director (H1-02.lay-them-to-rest: "Lay them to rest").
 *
 * Pure, clock-injected (`advanceTo(realMs)`), no wall-clock reads, no Math.random: the only seeded draw is the pure
 * tie-break between two simultaneous noises. Built on haunt-kit.js (clock, phases, ALL-STOP, seats, holds, command
 * envelope, judgement gate, checkpoint core). Spec: C:/haunt-work/wave13/reviewed/H1-02-hulking-brute.md (binding) +
 * specs/H1-02-hulking-brute.md (fiction/slug/ids only). Tags: LOCKED = owner lock; SOURCE = number printed in the source
 * or the finale slice; DESIGN DRAFT = chosen by the reviewed spec, Ian may override.
 *
 * Flow: LOBBY -> begin (solo: hard when one seat) -> PREP (pick up spent throwables) -> start -> R1 (3 shamblers)
 *   -> BREATHER_1 -> R2 (barricade 50; wave 1 = 2, wave 2 = 2 + the invulnerable brute at tribute-door; clear = all four
 *   dead AND one manual repair) -> BREATHER_2 -> R3 (brute at the door + N shamblers refilled every 30 s).
 * Win (R3 only, the ONLY route): knock the brute down (50 damage in 5 s, 12 s fall window), then a 3 s wipe hold at
 *   `mouth` with the barricade standing -> BRUTE_LAID_TO_REST. Burial offerings are NOT a win route.
 * Loss: three failed falls (BRUTE_RECOVERED_X3), PARTY_WIPED, INSUFFICIENT_ROSTER, ROUND_TIME_UP.
 *
 * Shared rules and ordering live in the kit. The Brute adds board repairs, the attributed fall and wipe,
 * Chain Tag pursuit, sabotage, and trusted pose stillness for private noise selection.
 */

const { buildGraph } = require('./engine.js');
const fixture = require('./fixture.js');
const contract = require('../minotaur-scene/sandbox/contract.cjs');
const CAMP = require('../minotaur-scene/sandbox/content/campaign-lifecycle.cjs');
const HAUNT_FINALES = require('../minotaur-scene/sandbox/content/haunt-finales.json');

const {
  createHauntKit, createMulberry32, damageWindow, freshNonce, normalizeNonce, floorMs, clone, fail, ok,
  PLAY, MOVING, TERMINAL,
  HOLD_LEASE_MS, BREATHER_MS, DISCONNECT_GRACE_MS, MAX_PLAYERS, MAX_CATCHUP_MS,
} = require('./haunt-kit.js');

const BRUTE_SCENARIO = HAUNT_FINALES.scenarios.find((s) => s.id === 'H1-02.lay-them-to-rest');
const role = (name, fallback) => (BRUTE_SCENARIO && BRUTE_SCENARIO.roles && BRUTE_SCENARIO.roles[name]) || fallback;
const scnInt = (key, fallback) => (BRUTE_SCENARIO && Number.isInteger(BRUTE_SCENARIO[key]) ? BRUTE_SCENARIO[key] : fallback);

const SCENARIO_ID = BRUTE_SCENARIO ? BRUTE_SCENARIO.id : 'H1-02.lay-them-to-rest';
const DEFINITION_ID = 'campaign.tribute-is-due.draft';
const LAID_TO_REST_OUTCOME = 'BRUTE_LAID_TO_REST';
const RECOVERED_X3_OUTCOME = 'BRUTE_RECOVERED_X3';
const PARTY_WIPED_OUTCOME = 'PARTY_WIPED';
const INSUFFICIENT_ROSTER_OUTCOME = 'INSUFFICIENT_ROSTER';
const ROUND_TIME_UP_OUTCOME = 'ROUND_TIME_UP';
const HAUNT_STOPPED_OUTCOME = 'HAUNT_STOPPED'; // host-level codes: the engine never emits these itself
const HOST_LOST_OUTCOME = 'HOST_LOST';

const BARRICADE_NODE = role('brute-barricade', 'tribute-door'); // SOURCE slice
const WIPE_NODE = role('brute-wipe', 'mouth'); // SOURCE slice
const BOARD_NODE = 'spine'; // DESIGN DRAFT (reviewed): the safe side of the doorway
const BRUTE_INSIDE_NODE = 'hall-fork'; // DESIGN DRAFT: where a broken door lets the brute in
const SPAWN_CYCLE = ['corner-a', 'corner-b', 'spine']; // DESIGN DRAFT (shared rules)
const HALL_NODE = 'hall';

const BARRICADE_MAX_HP = scnInt('barricadeMaxHealth', 50); // SOURCE
const BRUTE_HIT_DAMAGE = scnInt('bruteHitDamage', 20); // LOCKED boss hit
const REBOARD_DURATION_MS = scnInt('reboardDurationMs', 10000); // SOURCE (DRAFT in source)
const WIPE_DURATION_MS = scnInt('wipeDurationMs', 3000); // SOURCE
const MIN_PLAYERS = scnInt('minPlayers', 1);
const MULTI_MIN_HUMANS = 2; // reviewed: multiplayer requires two retained humans

const BOSS_HP_PARTY = 200; // LOCKED
const BOSS_HP_SOLO = 100; // LOCKED
const SUPPRESS_DAMAGE = 50; // LOCKED threshold: 50 damage ...
const SUPPRESS_WINDOW_MS = 5000; // ... inside 5 s ...
const SUPPRESSED_DURATION_MS = 12000; // DESIGN DRAFT (overseer): ... opens a 12 s fall window (includes the 2 s stun)
const MAX_FAILED_FALLS = 3; // DESIGN DRAFT
const RECOVERY_HEAL_FRACTION = 0.5; // damageWindow.recover sets HP to exactly half of maximum

const BRUTE_SWING_EVERY_MS = 6000; // DESIGN DRAFT
const BRUTE_WINDUP_MS = 1500; // DESIGN DRAFT (>= 1000 floor)
const SABOTAGE_CHECK_MS = 4000; // DESIGN DRAFT
const SABOTAGE_TELL_MS = 1000;
const SABOTAGE_DAMAGE = 10;

const SHAMBLER_HP = 20; // LOCKED swarm
const SHAMBLER_DAMAGE = 10; // LOCKED swarm
const SHAMBLER_TELL_MS = 1000; // LOCKED minimum
const SHAMBLER_STEP_MS = 4000; // DESIGN DRAFT
const SHAMBLER_ATTACK_EVERY_MS = 6000; // DESIGN DRAFT (first check at spawn + 6000)
const SIDESTEP_WINDOW_MS = 500;
const CHAIN_TAG_MS = 5000; // DESIGN DRAFT (L02 281)
const CHAIN_TELL_MS = 1000;
const CHAIN_DAMAGE = 10;
const THROW_STUN_MS = 2000; // SOURCE (L02 286)
const REFILL_EVERY_MS = 30000; // SOURCE (L02 281, 287)
const R1_SHAMBLERS = 3;
const R2_WAVES = 2;
const R2_WAVE_SIZE = 2;
const ROUND_TIME_LIMIT_MS = 300000; // DESIGN DRAFT anti-stall backstop per active round

const NOISE_WINDOW_MS = 10000; // DESIGN DRAFT
const STILL_SILENCE_MS = 2000; // DESIGN DRAFT
const POSE_MAX_GAP_MS = 500; // DESIGN DRAFT

const STRIKE_DAMAGE = 20; // LOCKED boss hit / base sword
const STRIKE_COOLDOWN_MS = 1000;
const STRIKE_RANGE_HOPS = 1;
const INVENTORY_CAPACITY = 2; // Demon capacity rule
const PLAYER_HP = 100;
const PLAYER_SANITY = 100;
const REVIVE_MS = 3000; // LOCKED
const REVIVE_HP = 50; // LOCKED
const REVIVE_SANITY = 0; // LOCKED
const TRACKING_IMMUNITY_DELAY_MS = 2500;
const SOLO_NOTICE = 'solo: hard';
const THROWABLE_TYPE = 'SPENT_THROWABLE';

// Wipe-hold cancellations that are administrative (stop, freeze, round end, the engine's own recovery): never a failed fall.
const NO_COUNT_REASONS = new Set(['all-stop', 'stop-generation', 'channels-cancelled', 'host-disconnected', 'host-expired',
  'failed', 'complete', 'brute-recovered', 'wipe-complete', 'round-cleared', 'round-time-up']);
// cancelChannels reasons that freeze (rather than end) in-flight tells.
const KEEP_TELLS_REASONS = new Set(['all-stop', 'host-disconnected', 'host-expired']);

const ord = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const pad3 = (v) => String(v).padStart(3, '0');

function createBruteHaunt(options = {}) {
  let S;

  // The kit reads S through this getter (reset()/restore() replace it). Hooks are plain closures over the helpers below.
  const kit = createHauntKit({
    getState: () => S,
    rosterGate: true,
    hooks: {
      timers,
      playStep: advancePlayStep,
      runCommand,
      judge: judgeRun,
      judgeUnsettled,
      checkProgress,
      validateChannels,
      cancelChannels: cancelChannelExtras,
      cancelPlayerChannels: cancelRevivesOf,
      holdPriority: (ch) => (ch.kind === 'wipe' ? 1 : 0),
      isChannelling: (pid) => S.revives.some((r) => r.reviverId === pid),
      onHoldCancelled: onHoldEnded,
      onResume: retelegraphAll,
      onPhaseEnter: enterPhase,
      onConnectionChanged: (ctx) => { if (!ctx.connected) onSeatDisconnect(ctx.player, ctx.hostDrop); },
      onSeatStateChanged,
      rebuildLobby,
      releaseSeat,
      newPlayer: newSeat,
      afterJoin,
    },
  });
  const {
    phase, isPlay, log, player, playersSorted, inventoryOf,
    holdOf, isBusy, newHold, holdResult, cancelHold, requireHold, expireHolds, holdEntriesByPriority,
    advanceTo, doAllStop, forceAllStop, dispatch, addPlayer, setConnected, setTrackingState, expireSeats,
  } = kit;

  // ------------------------------------------------------------ build / state
  function newBrute(maxHp) {
    return {
      present: false,
      state: 'absent', // 'absent' | 'blocking' (upright at the door) | 'inside' (door broken, at hall-fork) | 'fallen'
      nodeId: null,
      hp: maxHp,
      maxHp,
      cycleAt: 0, // impact instant of the current swing cycle
      windupStarted: false,
      failedFalls: 0,
      laidToRest: false,
    };
  }

  function newPose() { return { lastSampleAt: null, lastStill: false, stillSince: null }; }

  function build(opts) {
    const layout = contract.layouts.find((l) => l.roomId === opts.roomId);
    if (!layout) throw new TypeError(`unknown room ${opts.roomId}`);
    const seed = (Number.isInteger(opts.seed) ? opts.seed : 0) >>> 0;
    const matchNonce = opts.matchNonce !== undefined ? normalizeNonce(opts.matchNonce) : 0;
    const startAt = Number.isFinite(opts.startAt) ? Math.floor(opts.startAt) : 0;
    const trackingImmunityDelayMs = floorMs(opts.trackingImmunityDelayMs, TRACKING_IMMUNITY_DELAY_MS);
    const pauseOnHostDisconnect = opts.pauseOnHostDisconnect !== false;
    const savedOpts = { roomId: opts.roomId, seed, matchNonce, startAt, pauseOnHostDisconnect, trackingImmunityDelayMs };
    const graph = buildGraph(fixture.config().graph);

    const st = {
      opts: savedOpts,
      layout,
      graph,
      real: startAt,
      lastReal: startAt,
      vt: 0,
      host: null,
      players: new Map(),
      camp: null,
      preStopCamp: null,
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
      run: null, // { n, solo } fixed at begin: a disconnect never changes it
      items: new Map(),
      itemN: 0,
      round: null, // { n, startedAt, endsAt, nextRefillAt, wave }
      shamblers: [],
      shamblerN: 0,
      spawnCursor: 0,
      attacks: [], // every public tell: shambler / chain / sabotage / brute-board / brute-hero
      atkN: 0,
      marks: [], // Chain Tags
      markN: 0,
      barricade: { hp: BARRICADE_MAX_HP, repairDone: false },
      brute: newBrute(BOSS_HP_PARTY),
      fall: null, // { id, startedAt, endsAt, strikerId, wipe, nextSabotageCheckAt, saboteurId }
      fallN: 0,
      damage: damageWindow.create(),
      strikeAt: new Map(),
      noise: new Map(), // PRIVATE: pid -> { at, nodeId }
      revives: [],
      outcome: null,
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
  const soloHard = () => (S.run ? S.run.solo : S.players.size <= 1);
  const partyN = () => (S.run ? S.run.n : S.players.size);
  const bossMaxHp = () => (soloHard() ? BOSS_HP_SOLO : BOSS_HP_PARTY);
  const itemsSorted = () => Array.from(S.items.values()).sort((a, b) => ord(a.id, b.id));
  // Able = living, connected, tracking (no stone in this haunt). Only able actors fill roles or are chosen by NEW attacks.
  const able = (p) => Boolean(p) && p.connected && !p.downed && p.trackingState === 'tracking';
  const ablePlayers = () => playersSorted().filter(able);
  const bruteUpright = () => S.brute.present && (S.brute.state === 'blocking' || S.brute.state === 'inside');
  const bruteFallen = () => S.brute.present && S.brute.state === 'fallen';
  const inRoundPhase = () => PLAY.includes(phase());
  const liveShamblers = () => S.shamblers.filter((e) => e.status === 'ALIVE').sort((a, b) => a.serial - b.serial);
  const isStunned = (e) => S.vt < e.stunnedUntil;
  const shamblerById = (id) => S.shamblers.find((e) => e.id === id) || null;
  // A break moves the brute, but the entire doorway stays closed to entry until it is gone. Exit is always allowed.
  const doorBlocked = () => S.brute.present;

  function distMap(from) {
    const d = new Map([[from, 0]]);
    const q = [from];
    while (q.length) {
      const c = q.shift();
      for (const n of S.graph.get(c).connections) {
        if (S.graph.get(n).forbidden || d.has(n)) continue;
        d.set(n, d.get(c) + 1);
        q.push(n);
      }
    }
    return d;
  }

  function hops(a, b) {
    if (a === b) return 0;
    if (!S.graph.get(a) || !S.graph.get(b)) return Infinity;
    const d = distMap(a);
    return d.has(b) ? d.get(b) : Infinity;
  }

  // The ordinal-first legal next hop on a shortest path.
  function stepToward(from, to) {
    if (from === to) return null;
    const d = distMap(to);
    if (!d.has(from)) return null;
    const cand = S.graph.get(from).connections
      .filter((n) => !S.graph.get(n).forbidden && d.get(n) === d.get(from) - 1).sort(ord);
    return cand[0] || null;
  }

  // ------------------------------------------------------------ noise (PRIVATE) and trusted pose stillness
  function registerNoise(pid) {
    const p = player(pid);
    if (!p || !isPlay()) return;
    S.noise.set(pid, { at: S.vt, nodeId: p.nodeId });
    const po = p.pose; // a fresh action resets stillness: it restarts NOW only if the pose feed has been continuously still
    po.stillSince = po.lastStill && po.lastSampleAt !== null && S.vt - po.lastSampleAt <= POSE_MAX_GAP_MS ? S.vt : null;
  }

  // The latest valid ping, or null. Simultaneous actors are resolved by a PURE seeded pick over sorted ids (never a
  // stateful draw), so the answer is identical however real time was sliced.
  function currentPing() {
    const cutoff = S.vt - NOISE_WINDOW_MS;
    let bestAt = -Infinity;
    let tied = [];
    for (const pid of Array.from(S.noise.keys()).sort(ord)) {
      const r = S.noise.get(pid);
      if (r.at <= cutoff || !able(player(pid))) continue;
      if (r.at > bestAt) { bestAt = r.at; tied = [pid]; } else if (r.at === bestAt) tied.push(pid);
    }
    if (!tied.length) return null;
    const idx = tied.length === 1 ? 0
      : createMulberry32(S.opts.seed, (S.opts.matchNonce ^ Math.imul(bestAt | 0, 0x9e3779b1)) | 0).int(tied.length);
    return { pid: tied[idx], nodeId: S.noise.get(tied[idx]).nodeId, at: bestAt };
  }

  // Host-observed pose sample (never a client steadyMs total). Silence clears the actor's ping once 2000 ms of continuous
  // stillness is proven by samples no more than 500 ms apart.
  function reportPose(pid, sample, real) {
    if (Number.isFinite(real)) advanceTo(real);
    const p = player(pid);
    if (!p) return fail('UNKNOWN_PLAYER', `unknown player ${pid}`);
    if (!sample || typeof sample !== 'object' || typeof sample.still !== 'boolean') return fail('INVALID_COMMAND', 'still (boolean) required');
    if (S.stopped || S.hostPaused || !isPlay() || !p.connected) return ok({ ignored: true });
    const po = p.pose;
    const gap = po.lastSampleAt === null || S.vt - po.lastSampleAt > POSE_MAX_GAP_MS || p.trackingState !== 'tracking';
    if (!sample.still || p.trackingState !== 'tracking') po.stillSince = null;
    else if (gap || po.stillSince === null) po.stillSince = S.vt;
    po.lastSampleAt = S.vt;
    po.lastStill = sample.still && p.trackingState === 'tracking';
    if (po.stillSince !== null && S.vt - po.stillSince >= STILL_SILENCE_MS && S.noise.has(pid)) {
      S.noise.delete(pid);
      p.pose.stillSince = S.vt; // the ping is gone; stillness keeps counting but there is nothing left to silence
    }
    return ok({ ignored: false });
  }

  // ------------------------------------------------------------ damage / down / revive / lose
  function interruptActor(pid, reason) {
    cancelHold(pid, reason);
    cancelRevivesOf(pid, reason);
  }

  function cancelRevivesOf(pid, reason) {
    const mine = S.revives.filter((r) => r.reviverId === pid);
    if (mine.length) {
      S.revives = S.revives.filter((r) => r.reviverId !== pid);
      for (const r of mine) log('revive-cancelled', { reviverId: pid, targetId: r.targetId, reason });
    }
  }

  function damagePlayer(pid, amount, source) {
    const p = player(pid);
    if (!p || p.downed || !isPlay() || !Number.isInteger(amount) || amount <= 0) return false;
    if (p.trackingImmune) {
      log('damage-blocked-tracking-loss', { playerId: pid, amount, source });
      return false;
    }
    p.hp = Math.max(0, p.hp - amount);
    log('damage', { playerId: pid, amount, source });
    if (p.hp === 0) kit.down(pid, { source });
    else interruptActor(pid, 'bearer-damaged');
    return true;
  }

  function onSeatStateChanged(p, info) {
    if (info.change === 'down') {
      p.downedBy = info.source;
      for (const a of S.attacks.slice()) if (a.targetId === p.id) dropAttack(a, 'target-down');
      log('downed', { playerId: p.id, source: info.source });
    } else if (info.change === 'revive') {
      p.downedBy = null;
      p.hp = REVIVE_HP;
      p.sanity = REVIVE_SANITY;
      log('revived', { playerId: p.id, source: info.source });
    } else if (info.lost) {
      recordFrozenWipeInterruption(p.id);
      p.pose = newPose(); // tracking gaps reset stillness
      log('tracking-lost', { playerId: p.id, state: info.state, immunityDelayMs: S.trackingImmunityDelayMs });
      if (S.trackingImmunityDelayMs === 0) activateDueTrackingImmunities();
    } else if (info.recovered) log('tracking-recovered', { playerId: p.id });
  }

  function completeRevives() {
    const due = S.revives.filter((r) => S.vt >= r.completeAt)
      .sort((a, b) => ord(a.reviverId, b.reviverId) || ord(a.targetId, b.targetId));
    if (!due.length) return;
    S.revives = S.revives.filter((r) => !due.includes(r));
    for (const r of due) kit.revive(r.targetId, { source: `revive:${r.reviverId}` });
  }

  function failRun(outcome) {
    const ph = phase();
    if (!PLAY.includes(ph)) return;
    S.outcome = outcome;
    S.camp = CAMP.failCampaign(S.camp, S.rep.fail[ph], { failed: true, outcome }, S.real);
    cancelChannels('failed');
    log('failed', { outcome, failedFalls: S.brute.failedFalls });
  }

  // THE loss verdict (kit.judge is the only door). Order after the phase timeout: PARTY_WIPED, INSUFFICIENT_ROSTER, scenario loss.
  function judgeRun(ph, roster) {
    if (roster.living === 0) { failRun(PARTY_WIPED_OUTCOME); return; }
    if (!soloHard() && roster.size < MULTI_MIN_HUMANS) { failRun(INSUFFICIENT_ROSTER_OUTCOME); return; }
    judgeRecoveries(ph);
  }

  function judgeUnsettled(ph, roster) {
    // Leave a higher-priority roster loss to the expiry batch.
    if (roster.living === 0 || (!soloHard() && roster.size - roster.unsettled.length < MULTI_MIN_HUMANS)) return;
    judgeRecoveries(ph);
  }

  function judgeRecoveries(ph) {
    if (ph === 'R3' && S.brute.failedFalls >= MAX_FAILED_FALLS) failRun(RECOVERED_X3_OUTCOME);
  }

  // ------------------------------------------------------------ tells (shambler / chain / sabotage / brute swings)
  function beginAttack(a) {
    const atk = Object.assign({ id: `atk-${++S.atkN}`, startedAt: S.vt, gen: S.stopGeneration }, a);
    atk.hitAt = S.vt + atk.tellMs;
    S.attacks.push(atk);
    log('attack-started', { id: atk.id, kind: atk.kind, sourceId: atk.sourceId, targetId: atk.targetId || null, nodeId: atk.nodeId || null, hitAt: atk.hitAt });
    return atk;
  }

  function dropAttack(a, reason) {
    const idx = S.attacks.indexOf(a);
    if (idx !== -1) S.attacks.splice(idx, 1);
    log('attack-cancelled', { id: a.id, kind: a.kind, sourceId: a.sourceId, targetId: a.targetId || null, reason });
  }

  function cancelAttacks(reason) {
    if (!S.attacks.length) return;
    log('attacks-cancelled', { reason, count: S.attacks.length });
    S.attacks = [];
  }

  const isAttacking = (e) => S.attacks.some((a) => a.sourceId === e.id);

  // A dead or stunned shambler loses every tell, its Chain Tag mark and any sabotage assignment.
  function releaseShambler(e, reason) {
    for (const a of S.attacks.filter((x) => x.sourceId === e.id)) dropAttack(a, reason);
    for (const m of S.marks.filter((x) => x.attackerId === e.id)) removeMark(m, reason);
    if (S.fall && S.fall.saboteurId === e.id) S.fall.saboteurId = null;
    e.role = null;
    e.markId = null;
  }

  function removeMark(m, reason) {
    const idx = S.marks.indexOf(m);
    if (idx === -1) return;
    S.marks.splice(idx, 1);
    for (const a of S.attacks.filter((x) => x.kind === 'chain' && x.markId === m.id)) dropAttack(a, reason);
    const e = shamblerById(m.attackerId);
    if (e && e.markId === m.id) { e.markId = null; if (e.role === 'pursuer') e.role = null; }
    log('tag-cleared', { victimId: m.victimId, reason });
  }

  function killShambler(e, byId) {
    e.status = 'DEAD';
    releaseShambler(e, 'enemy-dead');
    log('enemy-struck', { playerId: byId, targetId: e.id, dead: true });
  }

  // ---- shambler hits and Chain Tag
  function tagVictim(e, victim) {
    if (e.role === 'pursuer' || !able(victim) || S.marks.some((m) => m.victimId === victim.id)) return;
    const nb = ablePlayers().filter((q) => q.id !== victim.id && hops(victim.nodeId, q.nodeId) === 1).sort((a, b) => ord(a.id, b.id))[0] || null;
    const m = {
      id: `tag-${++S.markN}`,
      victimId: victim.id,
      attackerId: e.id,
      startedAt: S.vt,
      endsAt: S.vt + CHAIN_TAG_MS,
      telegraphAt: S.vt + CHAIN_TAG_MS - CHAIN_TELL_MS,
      targetId: nb ? nb.id : null, // selected at impact; published only when the chain tell commits
      nodeId: nb ? nb.nodeId : null,
      published: false,
    };
    S.marks.push(m);
    log('tag-marked', { victimId: victim.id });
    if (nb) {
      // A hero attack announced before the fall still tags. Pursuit supersedes any new sabotage duty.
      if (S.fall && S.fall.saboteurId === e.id) S.fall.saboteurId = null;
      e.role = 'pursuer';
      e.markId = m.id;
      e.nodeId = victim.nodeId; // steps to the victim's node immediately
    }
  }

  function markTick() {
    for (const m of S.marks.slice().sort((a, b) => ord(a.id, b.id))) {
      const e = shamblerById(m.attackerId);
      if (!e || e.status !== 'ALIVE' || isStunned(e)) { removeMark(m, 'attacker-gone'); continue; }
      if (S.vt >= m.endsAt) { removeMark(m, 'expired'); continue; }
      if (!m.published && m.targetId !== null && S.vt >= m.telegraphAt) {
        const target = player(m.targetId);
        if (!able(target) || target.nodeId !== m.nodeId || hops(e.nodeId, m.nodeId) !== 1) {
          // Never reveal an invalid target, retry it on a later tick, or reroll the pursuit.
          m.targetId = null;
          m.nodeId = null;
          continue;
        }
        m.published = true;
        beginAttack({ kind: 'chain', markId: m.id, sourceId: e.id, targetId: m.targetId, nodeId: m.nodeId, damage: CHAIN_DAMAGE, tellMs: m.endsAt - S.vt });
      }
    }
  }

  // ---- resolving due tells (before any movement in the step)
  function resolveAttack(a) {
    const idx = S.attacks.indexOf(a);
    if (idx !== -1) S.attacks.splice(idx, 1);
    const src = a.sourceId === 'brute' ? null : shamblerById(a.sourceId);
    let outcome = 'hit';
    if (a.kind === 'shambler' || a.kind === 'chain') {
      const target = player(a.targetId);
      const inPlace = target && target.nodeId === a.nodeId && src && hops(src.nodeId, target.nodeId) <= 1;
      if (a.kind === 'chain' && !(target && able(target) && inPlace)) outcome = 'missed';
      else if (!inPlace || !target.connected || target.downed) outcome = 'missed';
      else {
        const landed = damagePlayer(a.targetId, a.damage, a.kind);
        outcome = landed ? 'hit' : 'blocked';
        if (landed && a.kind === 'shambler') tagVictim(src, target); // chain hits never tag (no recursion)
      }
      if (a.kind === 'chain') {
        const mark = S.marks.find((m) => m.id === a.markId);
        if (mark) removeMark(mark, 'chain-resolved');
      }
    } else if (a.kind === 'sabotage') {
      if (S.fall && bruteFallen() && S.barricade.hp > 0 && src && hops(src.nodeId, BARRICADE_NODE) <= 1) {
        S.barricade.hp = Math.max(0, S.barricade.hp - SABOTAGE_DAMAGE);
        log('barricade-sabotaged', { sourceId: a.sourceId, hp: S.barricade.hp });
        if (S.barricade.hp === 0) onBarricadeBroken('sabotage');
      } else outcome = 'missed';
    } else if (a.kind === 'brute-board') {
      if (bruteUpright() && S.barricade.hp > 0) {
        S.barricade.hp = Math.max(0, S.barricade.hp - BRUTE_HIT_DAMAGE);
        log('barricade-hit', { hp: S.barricade.hp });
        if (S.barricade.hp === 0) onBarricadeBroken('brute-swing');
      } else outcome = 'missed';
    } else if (a.kind === 'brute-hero') {
      const target = player(a.targetId);
      if (bruteUpright() && target && target.connected && !target.downed && holdOf(target.id)?.kind !== 'board' &&
          target.nodeId === a.nodeId && hops(S.brute.nodeId, target.nodeId) <= 1) {
        damagePlayer(a.targetId, BRUTE_HIT_DAMAGE, 'brute-swing');
      } else outcome = 'missed';
    }
    log('attack-resolved', { id: a.id, kind: a.kind, sourceId: a.sourceId, targetId: a.targetId || null, outcome });
  }

  function resolveDueAttacks() {
    for (const a of S.attacks.slice().sort((x, y) => x.hitAt - y.hitAt || ord(x.id, y.id))) {
      if (!S.attacks.includes(a)) continue;
      const src = a.sourceId === 'brute' ? null : shamblerById(a.sourceId);
      const p = a.targetId ? player(a.targetId) : null;
      if (a.gen !== S.stopGeneration) dropAttack(a, 'stop-generation');
      else if (a.sourceId !== 'brute' && (!src || src.status !== 'ALIVE')) dropAttack(a, 'enemy-dead');
      else if (src && isStunned(src)) dropAttack(a, 'enemy-stunned');
      else if (a.kind === 'chain' && !S.marks.some((m) => m.id === a.markId && m.attackerId === a.sourceId)) dropAttack(a, 'tag-cleared');
      else if (a.sourceId === 'brute' && !bruteUpright()) dropAttack(a, 'brute-incapacitated');
      else if (a.targetId && (!p || !p.connected || p.downed)) dropAttack(a, 'target-down');
      else if (p && p.trackingImmune) dropAttack(a, 'target-tracking-immune');
      else if (S.vt >= a.hitAt) resolveAttack(a);
      if (!inRoundPhase()) return;
    }
  }

  // ------------------------------------------------------------ the brute: barricade, swings, fall, recovery
  function onBarricadeBroken(why) {
    log('barricade-broken', { reason: why });
    if (S.brute.state === 'blocking') {
      S.brute.state = 'inside';
      S.brute.nodeId = BRUTE_INSIDE_NODE; // a break puts the brute inside at hall-fork
      for (const a of S.attacks.filter((x) => x.kind === 'brute-board')) dropAttack(a, 'barricade-broken');
    }
    if (S.fall && S.fall.saboteurId) {
      const e = shamblerById(S.fall.saboteurId);
      if (e) e.role = null;
      S.fall.saboteurId = null;
    }
    if (S.fall && S.fall.wipe) recoverBrute('barricade-broken'); // a break during a wipe cancels it and recovers once
  }

  function restartCycle() {
    for (const a of S.attacks.filter((x) => x.sourceId === 'brute')) dropAttack(a, 'cycle-restart');
    S.brute.cycleAt = S.vt + BRUTE_SWING_EVERY_MS;
    S.brute.windupStarted = false;
  }

  // Start of a swing: boards stand -> boards only; broken -> the nearest able hero within one hop (or skip). Never redirected.
  function bruteWindup() {
    const b = S.brute;
    if (!bruteUpright() || b.windupStarted || S.vt < b.cycleAt - BRUTE_WINDUP_MS) return;
    b.windupStarted = true;
    if (S.barricade.hp > 0) {
      beginAttack({ kind: 'brute-board', sourceId: 'brute', nodeId: BARRICADE_NODE, damage: BRUTE_HIT_DAMAGE, tellMs: b.cycleAt - S.vt });
      return;
    }
    // DESIGN DRAFT: a ten-second repair must fit even when the Brute swings every six seconds.
    // Active boarders are protected from Brute swings. A shambler can still interrupt the repair.
    const target = ablePlayers().filter((p) => holdOf(p.id)?.kind !== 'board' && hops(b.nodeId, p.nodeId) <= 1)
      .sort((x, y) => hops(b.nodeId, x.nodeId) - hops(b.nodeId, y.nodeId) || ord(x.id, y.id))[0];
    if (target) beginAttack({ kind: 'brute-hero', sourceId: 'brute', targetId: target.id, nodeId: target.nodeId, damage: BRUTE_HIT_DAMAGE, tellMs: b.cycleAt - S.vt });
  }

  function bruteCycleTick() {
    const b = S.brute;
    if (!bruteUpright() || !b.windupStarted || S.vt < b.cycleAt || S.attacks.some((a) => a.sourceId === 'brute')) return;
    b.cycleAt += BRUTE_SWING_EVERY_MS;
    b.windupStarted = false;
  }

  function spawnBrute() {
    S.brute = newBrute(bossMaxHp());
    S.brute.present = true;
    S.brute.state = 'blocking';
    S.brute.nodeId = BARRICADE_NODE;
    S.brute.cycleAt = S.vt + BRUTE_SWING_EVERY_MS;
    log('brute-arrived', { nodeId: BARRICADE_NODE, invulnerable: phase() !== 'R3' });
  }

  function triggerFall({ striker: strikerId, suppressedUntil }) {
    S.fallN += 1;
    S.fall = {
      id: `fall-${S.fallN}`,
      startedAt: S.vt,
      endsAt: suppressedUntil, // exclusive end
      strikerId,
      wipe: null,
      nextSabotageCheckAt: S.vt + SABOTAGE_CHECK_MS,
      saboteurId: null,
    };
    S.brute.state = 'fallen'; // position frozen where it stood
    for (const a of S.attacks.filter((x) => x.sourceId === 'brute')) dropAttack(a, 'brute-fallen');
    log('brute-fallen', { strikerId, endsAt: S.fall.endsAt, failedFalls: S.brute.failedFalls });
    sabotageCheck(); // immediately on fall
  }

  // The ONE recovery: exactly once per fall, however many things end it at the same instant.
  function recoverBrute(reason) {
    const f = S.fall;
    if (!f) return;
    S.fall = null;
    const b = S.brute;
    b.failedFalls += 1;
    for (const a of S.attacks.filter((x) => x.kind === 'sabotage')) dropAttack(a, 'brute-recovered');
    for (const e of S.shamblers) if (e.role === 'saboteur') e.role = null;
    for (const [pid, ch] of holdEntriesByPriority()) if (ch.kind === 'wipe') cancelHold(pid, 'brute-recovered');
    S.damage.suppressedUntil = S.vt; // an interrupted wipe ends suppression early
    damageWindow.recover(S.damage, S.vt, b);
    b.state = S.barricade.hp > 0 ? 'blocking' : 'inside';
    b.nodeId = b.state === 'blocking' ? BARRICADE_NODE : BRUTE_INSIDE_NODE;
    restartCycle();
    log('brute-recovered', { reason, failedFalls: b.failedFalls });
  }

  function fallExpiry() {
    if (S.fall && S.vt >= S.fall.endsAt) recoverBrute('window-expired');
  }

  // Sabotage: while fallen with boards up, the lowest-id live unstunned shambler works the boards (so a mid-wipe break stays reachable).
  function sabotageCheck() {
    const f = S.fall;
    if (!f) return;
    const previous = shamblerById(f.saboteurId);
    const sab = S.barricade.hp > 0
      ? liveShamblers().find((e) => !isStunned(e) && e.role !== 'pursuer')
      : null;
    if (previous !== sab) {
      if (previous && previous.role === 'saboteur') previous.role = null;
      f.saboteurId = sab ? sab.id : null;
      if (sab) {
        sab.role = 'saboteur';
        log('sabotage-assigned', { enemyId: sab.id });
      }
    }
    if (!sab) return;
    if (!isAttacking(sab) && hops(sab.nodeId, BARRICADE_NODE) <= 1) {
      beginAttack({ kind: 'sabotage', sourceId: sab.id, nodeId: BARRICADE_NODE, damage: SABOTAGE_DAMAGE, tellMs: SABOTAGE_TELL_MS });
    }
  }

  function sabotageTick() {
    if (S.fall && S.vt >= S.fall.nextSabotageCheckAt) {
      S.fall.nextSabotageCheckAt = S.vt + SABOTAGE_CHECK_MS;
      sabotageCheck();
    }
  }

  // ------------------------------------------------------------ shamblers
  function spawnShambler(wave) {
    S.shamblerN += 1;
    let nodeId = null;
    for (let k = 0; k < SPAWN_CYCLE.length && !nodeId; k += 1) {
      const cand = SPAWN_CYCLE[(S.spawnCursor + k) % SPAWN_CYCLE.length];
      if (!(doorBlocked() && cand === BARRICADE_NODE)) { nodeId = cand; S.spawnCursor += k + 1; }
    }
    const e = {
      id: `shambler-${pad3(S.shamblerN)}`, // a stable public spawn serial, independent of every private draw
      serial: S.shamblerN,
      wave,
      nodeId,
      hp: SHAMBLER_HP,
      status: 'ALIVE',
      stunnedUntil: 0,
      spawnedAt: S.vt,
      nextMoveAt: S.vt + SHAMBLER_STEP_MS,
      nextAttackAt: S.vt + SHAMBLER_ATTACK_EVERY_MS,
      role: null, // null | 'saboteur' | 'pursuer'
      markId: null,
    };
    S.shamblers.push(e);
    log('enemy-spawned', { enemyId: e.id, nodeId, wave });
    return e;
  }

  function startShamblerAttack(e, heroes, ping) {
    const reach = heroes.filter((p) => hops(e.nodeId, p.nodeId) <= 1);
    if (!reach.length) return;
    let t = ping ? reach.find((p) => p.id === ping.pid) : null; // prefer the ping's emitter when in range
    if (!t) {
      t = reach.slice().sort((x, y) => hops(e.nodeId, x.nodeId) - hops(e.nodeId, y.nodeId) || ord(x.nodeId, y.nodeId) || ord(x.id, y.id))[0];
    }
    beginAttack({ kind: 'shambler', sourceId: e.id, targetId: t.id, nodeId: t.nodeId, damage: SHAMBLER_DAMAGE, tellMs: SHAMBLER_TELL_MS });
  }

  function moveShambler(e, heroes, ping) {
    let goal = null;
    if (e.role === 'saboteur') {
      if (hops(e.nodeId, BARRICADE_NODE) <= 1) return;
      goal = BARRICADE_NODE;
    } else if (ping) goal = ping.nodeId;
    else {
      const d = distMap(e.nodeId);
      const near = heroes.filter((p) => d.has(p.nodeId))
        .sort((x, y) => d.get(x.nodeId) - d.get(y.nodeId) || ord(x.nodeId, y.nodeId) || ord(x.id, y.id))[0];
      goal = near ? near.nodeId : null;
    }
    if (!goal || goal === e.nodeId) return;
    const nxt = stepToward(e.nodeId, goal);
    if (nxt) {
      e.nodeId = nxt;
      log('enemy-moved', { enemyId: e.id, nodeId: nxt });
    }
  }

  function stepShamblers() {
    if (!inRoundPhase()) return;
    const heroes = ablePlayers();
    const ping = currentPing();
    for (const e of liveShamblers()) {
      if (S.vt >= e.nextAttackAt) {
        e.nextAttackAt = S.vt + SHAMBLER_ATTACK_EVERY_MS;
        if (!e.role && !isStunned(e) && !isAttacking(e)) startShamblerAttack(e, heroes, ping);
      }
      if (S.vt >= e.nextMoveAt) {
        e.nextMoveAt = S.vt + SHAMBLER_STEP_MS;
        if (e.role !== 'pursuer' && !isStunned(e) && !isAttacking(e)) moveShambler(e, heroes, ping);
      }
    }
  }

  function refillTick() {
    if (phase() !== 'R3' || !S.round || S.vt < S.round.nextRefillAt) return;
    S.round.nextRefillAt = S.vt + REFILL_EVERY_MS; // missed refills never accumulate
    const missing = partyN() - liveShamblers().length;
    for (let i = 0; i < missing; i += 1) spawnShambler(1);
  }

  // ------------------------------------------------------------ holds / channels
  const strikerLocked = (pid) => Boolean(S.fall && S.fall.wipe && !soloHard() && S.fall.strikerId === pid);

  function wipeProblem(pid) {
    const f = S.fall;
    if (phase() !== 'R3') return 'phase';
    if (!f || S.vt >= f.endsAt) return 'window';
    if (!f.wipe || f.wipe.holderId !== pid) return 'unclaimed';
    if (S.barricade.hp <= 0) return 'barricade';
    const p = player(pid);
    if (!able(p) || p.nodeId !== WIPE_NODE) return 'wiper';
    const striker = player(f.strikerId);
    if (!able(striker)) return 'striker-lost';
    if (!soloHard() && f.strikerId === pid) return 'same-actor';
    return null;
  }

  function onHoldEnded(ch, pid, reason) {
    if (ch.kind === 'wipe' && S.fall && S.fall.wipe && S.fall.wipe.holderId === pid) {
      S.fall.wipe = null;
      if (NO_COUNT_REASONS.has(reason)) return;
      if (S.hostPaused) S.fall.wipeInterrupted = true;
      else recoverBrute('wipe-interrupted');
    }
  }

  function recordFrozenWipeInterruption(pid) {
    const f = S.fall;
    if (S.hostPaused && f?.wipe && (pid === f.strikerId || pid === f.wipe.holderId)) f.wipeInterrupted = true;
  }

  function cancelChannels(reason) {
    kit.cancelAllHolds(reason);
    cancelChannelExtras(reason);
  }

  function cancelChannelExtras(reason) {
    for (const r of S.revives) log('revive-cancelled', { reviverId: r.reviverId, targetId: r.targetId, reason: reason || 'channels-cancelled' });
    S.revives = [];
    if (!KEEP_TELLS_REASONS.has(reason)) cancelAttacks(reason || 'channels-cancelled');
    if (reason) log('channels-cancelled', { reason });
  }

  function validateChannels({ interrupted = [] } = {}) {
    if (S.hostPaused || S.stopped || !S.players.size) return;
    const claim = S.fall && S.fall.wipe;
    if (S.fall?.wipeInterrupted || (claim && holdOf(claim.holderId)?.id !== claim.channelId)) recoverBrute('wipe-interrupted');
    for (const [pid, ch] of holdEntriesByPriority()) {
      const p = player(pid);
      const base = Boolean(p && p.connected && !p.downed && p.trackingState === 'tracking' && PLAY.includes(phase()) &&
        !S.brute.laidToRest && p.nodeId === ch.nodeId);
      if (!base) { cancelHold(pid, 'invalidated'); continue; }
      if (ch.kind === 'board') {
        if (!S.brute.present || !able(p)) cancelHold(pid, 'invalidated');
      } else if (ch.kind === 'wipe') {
        if (wipeProblem(pid) || interrupted.includes(S.fall.strikerId) || interrupted.includes(pid)) cancelHold(pid, 'invalidated');
      } else cancelHold(pid, 'invalidated');
    }
    S.revives = S.revives.filter((r) => {
      const a = player(r.reviverId);
      const b = player(r.targetId);
      const good = Boolean(able(a) && b && b.downed && b.connected && hops(a.nodeId, b.nodeId) <= 1 && PLAY.includes(phase()));
      if (!good) log('revive-cancelled', { reviverId: r.reviverId, targetId: r.targetId, reason: 'invalidated' });
      return good;
    });
  }

  // ------------------------------------------------------------ rounds / progression
  function startRound(n) {
    S.round = { n, startedAt: S.vt, endsAt: S.vt + ROUND_TIME_LIMIT_MS, nextRefillAt: S.vt + REFILL_EVERY_MS, wave: 1 };
    S.shamblers = [];
    S.shamblerN = 0;
    S.spawnCursor = 0;
    S.attacks = [];
    S.marks = [];
    S.noise = new Map();
    for (const p of S.players.values()) p.pose = newPose();
    S.strikeAt = new Map();
    damageWindow.clear(S.damage);
    S.fall = null;
    S.barricade = { hp: BARRICADE_MAX_HP, repairDone: false };
    S.brute = newBrute(bossMaxHp());
    if (n === 1) for (let i = 0; i < R1_SHAMBLERS; i += 1) spawnShambler(1);
    else if (n === 2) for (let i = 0; i < R2_WAVE_SIZE; i += 1) spawnShambler(1);
    else {
      spawnBrute();
      for (let i = 0; i < partyN(); i += 1) spawnShambler(1);
    }
    log('round-started', { round: n, deadlineMs: ROUND_TIME_LIMIT_MS });
  }

  function reportClear(round) {
    S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep[`R${round}`], { complete: true }, S.real);
    S.breatherElapsed = 0;
    cancelChannels('round-cleared');
    S.attacks = [];
    S.marks = [];
    S.noise = new Map();
    S.strikeAt = new Map();
    damageWindow.clear(S.damage);
    S.fall = null;
    S.shamblers = [];
    S.brute = newBrute(bossMaxHp());
    S.round = null;
    for (const p of playersSorted()) { // Heal in place. Logical nodes must stay aligned to the physical room.
      p.hp = PLAYER_HP;
      p.sanity = PLAYER_SANITY;
      p.downed = false;
      p.downedBy = null;
      p.pose = newPose();
    }
    log('round-cleared', { round });
  }

  function enterPhase(ph) {
    if (ph === 'R1') startRound(1);
    else if (ph === 'R2') startRound(2);
    else if (ph === 'R3') {
      startRound(3);
      log('brute-finale-ready', { wipeNode: WIPE_NODE, wipeDurationMs: WIPE_DURATION_MS, barricadeNode: BARRICADE_NODE, windowMs: SUPPRESSED_DURATION_MS });
    }
  }

  function checkProgress() {
    if (!isPlay() || !S.players.size || S.hostPaused) return;
    kit.judge(); // Commands such as cancelling a third wipe can end the run without changing a seat.
    const ph = phase();
    if (ph === 'R1') {
      if (S.shamblers.length > 0 && S.shamblers.every((e) => e.status === 'DEAD')) reportClear(1);
    } else if (ph === 'R2') {
      const w = S.round;
      if (!w) return;
      if (w.wave === 1 && S.shamblers.every((e) => e.status === 'DEAD')) {
        w.wave = 2;
        log('wave-cleared', { wave: 1 });
        for (let i = 0; i < R2_WAVE_SIZE; i += 1) spawnShambler(2);
        spawnBrute(); // invulnerable until R3; the swing cycle starts now
      } else if (w.wave === R2_WAVES && S.barricade.repairDone && S.shamblers.every((e) => e.status === 'DEAD')) reportClear(2);
    } else if (ph === 'R3') {
      if (S.brute.laidToRest) {
        S.outcome = LAID_TO_REST_OUTCOME;
        S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep.R3, { complete: true }, S.real);
        S.camp = CAMP.finishDebrief(S.camp, S.real);
        cancelChannels('complete');
        log('complete', { outcome: LAID_TO_REST_OUTCOME, failedFalls: S.brute.failedFalls });
      }
    }
  }

  // ------------------------------------------------------------ tracking loss & anti-cheat delay
  function activateDueTrackingImmunities() {
    for (const p of playersSorted()) {
      if (p.trackingState !== 'tracking' && !p.trackingImmune && p.trackingLostAtVt !== null &&
          S.vt - p.trackingLostAtVt >= S.trackingImmunityDelayMs) {
        p.trackingImmune = true;
        for (const a of S.attacks.slice()) if (a.targetId === p.id) dropAttack(a, 'target-tracking-immune');
        log('tracking-immunity-active', { playerId: p.id, state: p.trackingState, delayMs: S.trackingImmunityDelayMs });
      }
    }
  }

  // ------------------------------------------------------------ clock
  // Every deadline is folded into ONE scan together with the kit's seat/hold timers. `next` can never pass `limit`.
  function timers({ edge }) {
    const ph = phase();
    for (const p of S.players.values()) {
      if (p.trackingState !== 'tracking' && !p.trackingImmune && p.trackingLostAtVt !== null) {
        const at = p.trackingLostAtVt + S.trackingImmunityDelayMs;
        edge(at);
      }
    }
    if (S.round) edge(S.round.endsAt);
    if (S.fall) { edge(S.fall.endsAt); edge(S.fall.nextSabotageCheckAt); }
    for (const a of S.attacks) edge(a.hitAt);
    for (const r of S.revives) edge(r.completeAt);
    for (const m of S.marks) { edge(m.endsAt); if (!m.published && m.targetId !== null) edge(m.telegraphAt); }
    for (const e of S.shamblers) {
      if (e.status !== 'ALIVE') continue;
      edge(e.nextMoveAt);
      edge(e.nextAttackAt);
    }
    if (bruteUpright()) edge(S.brute.windupStarted ? S.brute.cycleAt : S.brute.cycleAt - BRUTE_WINDUP_MS);
    if (ph === 'R3' && S.round) edge(S.round.nextRefillAt);
  }

  // The order inside one instant: phase timeout, lease/window expiry, due tells + status changes, invalidations, revives,
  // new spawns/movement/tells, then roster/loss and objective clear (checkProgress).
  function advancePlayStep(dt) {
    kit.stepClock(dt);
    if (!inRoundPhase()) return;
    if (S.round && S.vt >= S.round.endsAt) { failRun(ROUND_TIME_UP_OUTCOME); return; }
    // Apply all simultaneous hits, cancellations and revives before the kit judges the final roster.
    kit.batch(() => {
      expireHolds();
      fallExpiry();
      activateDueTrackingImmunities();
      resolveDueAttacks();
      markTick();
      bruteCycleTick();
      validateChannels();
      completeRevives();
      refillTick();
      sabotageTick();
      stepShamblers();
      bruteWindup();
    });
  }

  // ALL-STOP: tells survive the freeze (same targets, no reroll) but are re-telegraphed for their FULL tell on resume.
  function retelegraphAll() {
    for (const a of kit.retelegraph(S.attacks, (attack) => attack.tellMs)) {
      if (a.sourceId === 'brute') S.brute.cycleAt = a.hitAt;
      if (a.kind === 'chain') for (const m of S.marks) if (m.id === a.markId) m.endsAt = a.hitAt;
    }
  }

  // ------------------------------------------------------------ commands
  const needChannelId = (pid, cmd) => (S.holds.has(pid) && typeof cmd.channelId !== 'string'
    ? fail('INVALID_COMMAND', 'channelId required') : null);

  function startBoard(pid, p) {
    if (!PLAY.includes(phase())) return fail('WRONG_PHASE', 'the barricade is boarded during a round');
    if (!S.brute.present) return fail('WRONG_PHASE', 'there is nothing to board against yet');
    if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
    if (strikerLocked(pid)) return fail('STRIKER_COMMITTED', 'the Striker keeps the fall during the wipe');
    if (!able(p)) return fail('NOT_ABLE', 'you cannot act right now');
    if (p.nodeId !== BOARD_NODE) return fail('WRONG_NODE', `move to ${BOARD_NODE} to board the door`);
    if (S.barricade.hp >= BARRICADE_MAX_HP) return fail('BARRICADE_INTACT', 'the barricade is already standing at full strength');
    if (Array.from(S.holds.values()).some((c) => c.kind === 'board')) return fail('BOARD_IN_PROGRESS', 'someone is already boarding');
    const { ch, err } = newHold(pid, 'board', BOARD_NODE, REBOARD_DURATION_MS);
    if (err) return err;
    registerNoise(pid);
    log('board-started', { playerId: pid, nodeId: BOARD_NODE });
    return ok(holdResult(ch));
  }

  function completeBoard(pid, ch) {
    const p = player(pid);
    if (!able(p) || p.nodeId !== BOARD_NODE || !S.brute.present) {
      cancelHold(pid, 'interrupted');
      return fail('HOLD_INTERRUPTED', 'board hold was interrupted');
    }
    S.holds.delete(pid);
    S.barricade.hp = BARRICADE_MAX_HP;
    S.barricade.repairDone = true;
    if (bruteUpright()) { // Any upright repair restarts the cycle, including a repair before the break.
      S.brute.state = 'blocking';
      S.brute.nodeId = BARRICADE_NODE;
      restartCycle();
    }
    log('barricade-repaired', { playerId: pid });
    return ok({ completed: true, hp: S.barricade.hp });
  }

  function startWipe(pid, p) {
    if (phase() !== 'R3') return fail('WRONG_PHASE', 'the wipe is performed in R3');
    if (S.brute.laidToRest) return fail('ALREADY_COMPLETED', 'the brute already lies at rest');
    if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
    if (strikerLocked(pid)) return fail('STRIKER_COMMITTED', 'the Striker keeps the fall during the wipe');
    if (!able(p)) return fail('NOT_ABLE', 'you cannot act right now');
    if (p.nodeId !== WIPE_NODE) return fail('NOT_AT_WIPE_NODE', `move to ${WIPE_NODE} to wipe the brute`);
    const f = S.fall;
    if (!f || !bruteFallen()) return fail('BRUTE_NOT_DOWN', 'knock the brute down first');
    if (S.barricade.hp <= 0) return fail('BARRICADE_DOWN', 'the barricade must stand for the whole wipe');
    if (f.wipe) return fail('WIPE_IN_PROGRESS', 'the wipe is already claimed');
    if (f.endsAt - S.vt <= WIPE_DURATION_MS) return fail('WINDOW_TOO_SHORT', 'not enough of the fall window is left');
    const striker = player(f.strikerId);
    if (!soloHard()) {
      if (f.strikerId === pid) return fail('SAME_STRIKER', 'the Striker cannot also be the wiper');
      if (!able(striker)) return fail('STRIKER_LOST', 'the Striker is no longer able to keep the fall');
      if (isBusy(striker.id)) return fail('STRIKER_BUSY', 'the Striker is busy with another channel');
    } else if (!able(striker)) return fail('STRIKER_LOST', 'the Striker is no longer able to keep the fall');
    const { ch, err } = newHold(pid, 'wipe', WIPE_NODE, WIPE_DURATION_MS);
    if (err) return err;
    f.wipe = { holderId: pid, channelId: ch.id, startedAt: S.vt };
    registerNoise(pid);
    log('wipe-started', { playerId: pid, nodeId: WIPE_NODE, strikerId: f.strikerId });
    return ok(holdResult(ch));
  }

  function completeWipe(pid, ch) {
    if (!kit.rosterStatus().settled) return fail('ROSTER_UNSETTLED', 'wait for disconnected seats to be reconciled');
    if (wipeProblem(pid)) {
      cancelHold(pid, 'interrupted');
      return fail('HOLD_INTERRUPTED', 'wipe hold was interrupted');
    }
    S.holds.delete(pid);
    S.fall.wipe = null;
    S.fall = null;
    damageWindow.clear(S.damage);
    S.brute.laidToRest = true;
    S.outcome = LAID_TO_REST_OUTCOME;
    log('brute-laid-to-rest', { playerId: pid, nodeId: WIPE_NODE, outcome: LAID_TO_REST_OUTCOME });
    return ok({ completed: true, outcome: LAID_TO_REST_OUTCOME, nodeId: WIPE_NODE });
  }

  function bruteHit(pid) {
    const b = S.brute;
    const hit = damageWindow.record(S.damage, S.vt, pid, STRIKE_DAMAGE, {
      threshold: SUPPRESS_DAMAGE, windowMs: SUPPRESS_WINDOW_MS, durationMs: SUPPRESSED_DURATION_MS,
    });
    b.hp = Math.max(1, b.hp - STRIKE_DAMAGE); // active boss HP never reaches 0: no HP-only fall or win
    log('brute-struck', { playerId: pid, damage: STRIKE_DAMAGE });
    if (hit.crossed) triggerFall(hit);
    return hit.total;
  }

  function runStrike(pid, p, cmd) {
    if (['amount', 'damage', 'hp'].some((k) => cmd[k] !== undefined)) return fail('INVALID_COMMAND', 'damage is server-derived');
    if (typeof cmd.targetId !== 'string' || !cmd.targetId.trim()) return fail('INVALID_COMMAND', 'targetId required');
    if (!PLAY.includes(phase())) return fail('WRONG_PHASE', 'nothing to strike outside a round');
    if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
    if (!able(p)) return fail('NOT_ABLE', 'you cannot act right now');
    if (S.vt - (S.strikeAt.has(pid) ? S.strikeAt.get(pid) : -Infinity) < STRIKE_COOLDOWN_MS) return fail('COOLDOWN', 'strike is cooling down');
    const tid = cmd.targetId.trim();
    if (tid === 'brute') {
      if (!S.brute.present) return fail('BRUTE_ABSENT', 'the brute is not here');
      if (phase() !== 'R3') return fail('BRUTE_INVULNERABLE', 'the brute cannot be hurt until the finale');
      if (S.brute.failedFalls >= MAX_FAILED_FALLS) return fail('ROSTER_UNSETTLED', 'wait for disconnected seats to be reconciled');
      if (bruteFallen()) return fail('BRUTE_FALLEN', 'the brute is already down');
      if (hops(p.nodeId, S.brute.nodeId) > STRIKE_RANGE_HOPS) return fail('OUT_OF_RANGE', 'too far from the brute');
      S.strikeAt.set(pid, S.vt);
      registerNoise(pid);
      const sum = bruteHit(pid);
      return ok({ targetId: 'brute', damage: STRIKE_DAMAGE, fallen: bruteFallen(), windowDamage: bruteFallen() ? SUPPRESS_DAMAGE : sum });
    }
    const e = shamblerById(tid);
    if (!e) return fail('NOT_IN_WAVE', 'that target is not here');
    if (e.status === 'DEAD') return fail('TARGET_DEAD', 'that target is already dead');
    if (hops(p.nodeId, e.nodeId) > STRIKE_RANGE_HOPS) return fail('OUT_OF_RANGE', 'too far from the target');
    S.strikeAt.set(pid, S.vt);
    registerNoise(pid);
    e.hp = Math.max(0, e.hp - STRIKE_DAMAGE);
    if (e.hp === 0) killShambler(e, pid);
    return ok({ targetId: e.id, damage: STRIKE_DAMAGE, remainingHealth: e.hp, dead: e.status === 'DEAD' });
  }

  function runUseItem(pid, p, cmd) {
    if (!PLAY.includes(phase())) return fail('WRONG_PHASE', 'items are thrown during a round');
    if (typeof cmd.itemId !== 'string' || !cmd.itemId.trim()) return fail('INVALID_COMMAND', 'itemId required');
    if (typeof cmd.targetId !== 'string' || !cmd.targetId.trim()) return fail('INVALID_COMMAND', 'targetId required');
    if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
    if (!able(p)) return fail('NOT_ABLE', 'you cannot act right now');
    const it = S.items.get(cmd.itemId.trim());
    if (!it || it.typeId !== THROWABLE_TYPE || it.state !== 'CARRIED' || it.carriedBy !== pid) return fail('ITEM_NOT_OWNED', 'you are not carrying that throwable');
    const tid = cmd.targetId.trim();
    if (tid === 'brute') return fail('INVALID_TARGET', 'the brute cannot be thrown at');
    const e = shamblerById(tid);
    if (!e) return fail('NOT_IN_WAVE', 'that target is not here');
    if (e.status === 'DEAD') return fail('TARGET_DEAD', 'that target is already dead');
    if (isStunned(e)) return fail('ALREADY_STUNNED', 'that target is already stunned');
    if (hops(p.nodeId, e.nodeId) > STRIKE_RANGE_HOPS) return fail('OUT_OF_RANGE', 'too far from the target');
    it.state = 'CONSUMED'; // spent exactly once
    it.carriedBy = null;
    e.stunnedUntil = S.vt + THROW_STUN_MS; // zero damage
    releaseShambler(e, 'enemy-stunned');
    log('item-thrown', { playerId: pid, targetId: e.id, stunMs: THROW_STUN_MS });
    return ok({ targetId: e.id, stunnedUntil: e.stunnedUntil, damage: 0 });
  }

  function runSidestep(pid) {
    if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
    const mine = S.attacks.filter((a) => a.targetId === pid && a.gen === S.stopGeneration);
    if (!mine.length) return fail('NO_CHARGE', 'no telegraphed attack is aimed at you');
    const due = mine.filter((a) => a.hitAt - S.vt <= SIDESTEP_WINDOW_MS);
    if (!due.length) return fail('SIDESTEP_TOO_EARLY', 'wait for the last half second of the tell');
    for (const a of due.sort((x, y) => x.hitAt - y.hitAt || ord(x.id, y.id))) { // one sidestep evades EVERY attack landing within 500 ms
      const idx = S.attacks.indexOf(a);
      if (idx !== -1) S.attacks.splice(idx, 1);
      log('attack-resolved', { id: a.id, kind: a.kind, sourceId: a.sourceId, targetId: pid, outcome: 'dodged' });
    }
    registerNoise(pid);
    return ok({ dodged: due.length });
  }

  function runMove(pid, p, cmd) {
    const ph = phase();
    if (ph === 'LOBBY') return fail('NOT_STARTED', 'the host has not begun the haunt');
    if (TERMINAL.includes(ph)) return fail('HAUNT_OVER', `the haunt is ${ph}`);
    if (!MOVING.includes(ph)) return fail('WRONG_PHASE', `cannot move during ${ph}`);
    if (typeof cmd.toNodeId !== 'string' || !cmd.toNodeId.trim()) return fail('INVALID_COMMAND', 'toNodeId required');
    const target = S.graph.get(cmd.toNodeId.trim());
    if (!target) return fail('UNKNOWN_NODE', `node ${cmd.toNodeId} does not exist`);
    if (target.forbidden) return fail('FORBIDDEN_NODE', `${target.id} is ${target.tags.join('/')}`);
    if (!S.graph.get(p.nodeId).connections.includes(target.id)) return fail('NOT_ADJACENT', `${target.id} is not connected to ${p.nodeId}`);
    if (target.id === BARRICADE_NODE && doorBlocked()) return fail('DOOR_BLOCKED', 'the brute blocks the tribute door');
    interruptActor(pid, 'bearer-moved');
    p.nodeId = target.id;
    p.pose.stillSince = null; // movement resets stillness
    p.pose.lastStill = false;
    log('player-moved', { playerId: pid, nodeId: target.id });
    return ok({ nodeId: target.id });
  }

  function runPickup(pid, cmd) {
    const { item: it, err } = kit.pickupItem(pid, cmd, {
      capacity: INVENTORY_CAPACITY,
      guard: () => isBusy(pid) ? fail('ALREADY_CHANNELLING', 'already performing a hold or revive') : null,
    });
    if (err) {
      if (['UNKNOWN_ITEM', 'ITEM_NOT_STAGED', 'WRONG_NODE'].includes(err.error.code)) return fail('ITEM_UNAVAILABLE', 'that item is unavailable');
      return err;
    }
    registerNoise(pid);
    log('item-picked-up', { typeId: it.typeId });
    kit.plog('item-picked-up', { playerId: pid, itemId: it.id });
    return ok({ itemId: it.id, typeId: it.typeId });
  }

  function runDrop(pid, p, cmd) {
    const { item: it, err } = kit.dropItem(pid, cmd);
    if (err) return err;
    log('item-dropped', { nodeId: p.nodeId });
    kit.plog('item-dropped', { playerId: pid, itemId: it.id });
    return ok({ itemId: it.id, nodeId: p.nodeId });
  }

  function runRevive(pid, p, cmd) {
    if (!PLAY.includes(phase())) return fail('WRONG_PHASE', 'no revives outside a round');
    const target = typeof cmd.targetId === 'string' ? player(cmd.targetId) : null;
    if (!target || target.id === pid || !target.downed) return fail('NOT_DOWNED', 'target is not down');
    if (!target.connected) return fail('NOT_CONNECTED', 'target player is not connected');
    if (!able(p)) return fail('NOT_ABLE', 'you cannot act right now');
    if (hops(p.nodeId, target.nodeId) > 1) return fail('WRONG_NODE', 'reach the downed player first');
    if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
    if (strikerLocked(pid)) return fail('STRIKER_COMMITTED', 'the Striker keeps the fall during the wipe');
    if (S.revives.some((r) => r.targetId === target.id)) return fail('ALREADY_REVIVING', 'already being revived');
    S.revives.push({ reviverId: pid, targetId: target.id, startedAt: S.vt, completeAt: S.vt + REVIVE_MS });
    registerNoise(pid);
    log('revive-started', { reviverId: pid, targetId: target.id, completeAt: S.vt + REVIVE_MS });
    return ok({ completeAt: S.vt + REVIVE_MS });
  }

  function runBegin(pid) {
    if (pid !== S.host) return fail('NOT_HOST', 'only the host can begin');
    if (phase() !== 'LOBBY') return fail('WRONG_PHASE', `cannot begin from ${phase()}`);
    const layoutOk = kit.validateLayout(S.graph);
    if (!layoutOk.ok) return layoutOk;
    const seats = playersSorted();
    if (seats.length < MIN_PLAYERS) return fail('NOT_ENOUGH_PLAYERS', `need at least ${MIN_PLAYERS} player`);
    if (!seats.every((p) => p.connected)) return fail('SEATS_NOT_CONNECTED', 'every reserved seat must be connected to begin');
    S.run = { n: seats.length, solo: seats.length === 1 };
    S.brute = newBrute(bossMaxHp());
    S.camp = CAMP.createCampaign(DEFINITION_ID, 'PROGRESSIVE', {
      runId: `brute-${S.opts.roomId}-${S.opts.seed}`,
      hostActorId: S.host,
      layoutId: S.opts.roomId,
      partyAtStart: seats.map((x) => x.id),
      seed: S.opts.seed,
      now: S.real,
    });
    for (let i = 1; i <= S.run.n; i += 1) { // N uniquely identified spent throwables wait at hall in PREP
      S.items.set(`throwable-${i}`, { id: `throwable-${i}`, typeId: THROWABLE_TYPE, label: 'Spent Throwable', state: 'STAGED', nodeId: HALL_NODE, carriedBy: null });
    }
    S.itemN = S.run.n;
    log('begin', { scenarioId: SCENARIO_ID, players: S.run.n, bossHpMax: bossMaxHp(), soloHard: S.run.solo });
    return ok({ phase: phase(), bossHpMax: bossMaxHp(), soloHard: S.run.solo, soloNotice: S.run.solo ? SOLO_NOTICE : null });
  }

  function runStart(pid) {
    if (pid !== S.host) return fail('NOT_HOST', 'only the host can start the haunt');
    if (phase() !== 'PREP') return fail('WRONG_PHASE', `cannot start from ${phase()}`);
    if (!playersSorted().every((p) => p.connected)) return fail('SEATS_NOT_CONNECTED', 'every reserved seat must be connected to start');
    S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep.PREP, { ready: true }, S.real);
    kit.syncPhase();
    log('start', {});
    return ok({ phase: phase() });
  }

  function runCommand(pid, cmd) {
    const p = player(pid);
    const ph = phase();
    const needUp = () => (p.downed ? fail('PLAYER_DOWNED', 'you are down') : null);
    switch (cmd.type) {
      case 'allStop': return doAllStop(pid);
      case 'resume': return kit.resume(pid);
      case 'trackingState': return setTrackingState(pid, cmd.state);
      case 'begin': return runBegin(pid);
      case 'start': return runStart(pid);
      case 'skipBreather': return kit.skipBreather(pid);
      case 'move': { const d = needUp(); return d || runMove(pid, p, cmd); }
      case 'pickupItem': { const d = needUp(); return d || runPickup(pid, cmd); }
      case 'dropItem': { const d = needUp(); return d || runDrop(pid, p, cmd); }
      case 'useItem': { const d = needUp(); return d || runUseItem(pid, p, cmd); }
      case 'strike': { const d = needUp(); return d || runStrike(pid, p, cmd); }
      case 'sidestep': { const d = needUp(); return d || runSidestep(pid); }
      case 'beginBoard': { const d = needUp(); return d || startBoard(pid, p); }
      case 'finishBoard': {
        const d = needUp(); if (d) return d;
        if (ph !== 'R2' && ph !== 'R3') return fail('WRONG_PHASE', 'the barricade is boarded during a round');
        const noId = needChannelId(pid, cmd); if (noId) return noId;
        const r = requireHold(pid, 'board', cmd, '10 seconds of continuous boarding required');
        return r.err || completeBoard(pid, r.ch);
      }
      case 'beginWipe': { const d = needUp(); return d || startWipe(pid, p); }
      case 'finishWipe': {
        const d = needUp(); if (d) return d;
        if (ph !== 'R3') return fail('WRONG_PHASE', 'the wipe is performed in R3');
        const noId = needChannelId(pid, cmd); if (noId) return noId;
        const r = requireHold(pid, 'wipe', cmd, '3 seconds of continuous wipe required');
        return r.err || completeWipe(pid, r.ch);
      }
      case 'holdAck': { const d = needUp(); return d || needChannelId(pid, cmd) || kit.holdAck(pid, cmd); }
      case 'cancel': return needChannelId(pid, cmd) || kit.cancelCommand(pid, cmd);
      case 'revive': { const d = needUp(); return d || runRevive(pid, p, cmd); }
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

  // ------------------------------------------------------------ roster / connection / seat expiry
  function newSeat() {
    return {
      nodeId: HALL_NODE,
      hp: PLAYER_HP,
      sanity: PLAYER_SANITY,
      downedBy: null,
      pose: newPose(), // each seat owns its own object
    };
  }

  function afterJoin(id) {
    S.brute.maxHp = bossMaxHp();
    S.brute.hp = S.brute.maxHp;
    return { playerId: id, nodeId: HALL_NODE, soloHard: soloHard() };
  }

  // A seat dropped (the kit already flipped `connected`). A HOST drop freezes play: nothing in flight is erased.
  function onSeatDisconnect(p, hostDrop) {
    p.pose = newPose();
    if (hostDrop) return;
    recordFrozenWipeInterruption(p.id);
    for (const r of S.revives.filter((x) => x.targetId === p.id)) log('revive-cancelled', { reviverId: r.reviverId, targetId: p.id, reason: 'target-disconnected' });
    S.revives = S.revives.filter((r) => r.targetId !== p.id);
    for (const a of S.attacks.slice()) if (a.targetId === p.id) dropAttack(a, 'target-down');
  }

  // Cleanup for ONE expiring seat. Never judges: the kit judges ONCE after the whole batch.
  function releaseSeat(p) {
    const pid = p.id;
    recordFrozenWipeInterruption(pid);
    cancelHold(pid, 'seat-expired');
    S.revives = S.revives.filter((r) => r.reviverId !== pid && r.targetId !== pid);
    for (const a of S.attacks.slice()) if (a.targetId === pid) dropAttack(a, 'seat-expired');
    for (const m of S.marks.filter((x) => x.victimId === pid)) removeMark(m, 'victim-gone');
    S.noise.delete(pid);
    S.strikeAt.delete(pid);
  }

  function rebuildLobby(plan) {
    S = build({ ...S.opts, startAt: plan.startAt, matchNonce: freshNonce(S.opts.matchNonce, plan.resetN) });
  }

  // ------------------------------------------------------------ snapshot (strict per-viewer privacy)

  function bruteView() {
    const b = S.brute;
    const windup = S.attacks.find((a) => a.sourceId === 'brute');
    return {
      present: b.present,
      state: b.state,
      nodeId: b.nodeId,
      hp: b.hp,
      maxHp: b.maxHp,
      invulnerable: b.present && phase() !== 'R3',
      windup: windup ? { kind: windup.kind, targetId: windup.targetId || null, hitInMs: Math.max(0, windup.hitAt - S.vt) } : null,
      failedFalls: b.failedFalls,
      maxFalls: MAX_FAILED_FALLS,
      fall: S.fall ? {
        remainingMs: Math.max(0, S.fall.endsAt - S.vt),
        strikerId: S.fall.strikerId,
        wipe: S.fall.wipe ? { wiperId: S.fall.wipe.holderId, progressMs: Math.min(WIPE_DURATION_MS, S.vt - S.fall.wipe.startedAt), durationMs: WIPE_DURATION_MS } : null,
      } : null,
      outcome: S.outcome,
    };
  }

  function getSnapshot(pid, opts) {
    const ph = phase();
    const me = pid ? player(pid) : null;
    const myHold = me ? S.holds.get(me.id) || null : null;
    const boardHold = Array.from(S.holds.values()).find((c) => c.kind === 'board') || null;
    const roles = (id) => ({
      striker: Boolean(S.fall && S.fall.strikerId === id),
      wiper: Boolean(S.fall && S.fall.wipe && S.fall.wipe.holderId === id),
      boarder: Boolean(boardHold && boardHold.playerId === id),
    });
    const players = playersSorted().map((p) => ({
      id: p.id, name: p.name, nodeId: p.nodeId, connected: p.connected, downed: p.downed, roles: roles(p.id),
    }));
    const strikeTargets = [];
    if (me && able(me) && PLAY.includes(ph) && !isBusy(me.id)) {
      for (const e of liveShamblers()) if (hops(me.nodeId, e.nodeId) <= STRIKE_RANGE_HOPS) strikeTargets.push(e.id);
      if (ph === 'R3' && S.brute.present && !bruteFallen() && hops(me.nodeId, S.brute.nodeId) <= STRIKE_RANGE_HOPS) strikeTargets.push('brute');
    }
    const floor = {};
    for (const it of itemsSorted()) if (it.state === 'STAGED') floor[it.nodeId] = (floor[it.nodeId] || 0) + 1;
    const snap = {
      type: 'snapshot',
      scenarioId: SCENARIO_ID,
      at: S.vt,
      stopGeneration: S.stopGeneration,
      round: { id: 'BRUTE', scenarioId: SCENARIO_ID, state: ph, complete: TERMINAL.includes(ph) && ph !== 'STOPPED' },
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
        inventory: inventoryOf(me.id),
        nearbyItems: itemsSorted().filter((it) => it.state === 'STAGED' && it.nodeId === me.nodeId).map((it) => it.id),
        strikeTargets,
        strikeReadyInMs: Math.max(0, (S.strikeAt.has(me.id) ? S.strikeAt.get(me.id) : -Infinity) + STRIKE_COOLDOWN_MS - S.vt),
        hold: myHold ? kit.holdView(myHold) : null,
        revive: (S.revives.find((r) => r.reviverId === me.id) || null) && { targetId: S.revives.find((r) => r.reviverId === me.id).targetId },
      } : null,
      players,
      nodes: Array.from(S.graph.values()).map((n) => ({ id: n.id, label: n.label, tags: n.tags.slice(), forbidden: n.forbidden, connections: n.connections.slice() })),
      haunt: {
        scenarioId: SCENARIO_ID,
        phase: ph,
        host: S.host,
        hostPaused: S.hostPaused,
        pauseReason: S.hostPaused ? 'host-disconnected' : null,
        minPlayers: MIN_PLAYERS,
        soloHard: soloHard(),
        soloNotice: soloHard() ? SOLO_NOTICE : null,
        roundDeadlineInMs: S.round ? Math.max(0, S.round.endsAt - S.vt) : null,
        floorItems: Object.keys(floor).sort(ord).map((nodeId) => ({ nodeId, typeId: THROWABLE_TYPE, count: floor[nodeId] })),
        enemies: liveShamblers().map((e) => ({ id: e.id, nodeId: e.nodeId, alive: true, stunnedMs: Math.max(0, e.stunnedUntil - S.vt) })),
        barricade: {
          nodeId: BARRICADE_NODE,
          hp: S.barricade.hp,
          maxHp: BARRICADE_MAX_HP,
          broken: S.barricade.hp <= 0,
          repairedThisRound: S.barricade.repairDone,
          repair: boardHold ? { boarderId: boardHold.playerId, progressMs: Math.min(REBOARD_DURATION_MS, S.vt - boardHold.startedAt), durationMs: REBOARD_DURATION_MS } : null,
        },
        brute: bruteView(),
        tags: S.marks.map((m) => (m.published
          ? { victimId: m.victimId, remainingMs: Math.max(0, m.endsAt - S.vt), targetId: m.targetId, nodeId: m.nodeId }
          : { victimId: m.victimId, remainingMs: Math.max(0, m.endsAt - S.vt) })),
        attacks: S.attacks.map((a) => ({ id: a.id, kind: a.kind, sourceId: a.sourceId, targetId: a.targetId || null, hitInMs: Math.max(0, a.hitAt - S.vt) })),
        revives: S.revives.map((r) => ({ reviverId: r.reviverId, targetId: r.targetId, remainingMs: Math.max(0, r.completeAt - S.vt) })),
        breather: ph.startsWith('BREATHER') ? { remainingMs: Math.max(0, BREATHER_MS - S.breatherElapsed) } : null,
        outcome: S.outcome,
      },
    };
    if (opts && opts.director === true) {
      const ping = currentPing();
      snap.director = {
        noise: Array.from(S.noise.entries()).sort((a, b) => ord(a[0], b[0])).map(([id, r]) => ({ id, at: r.at, nodeId: r.nodeId })),
        ping,
        privateLog: clone(S.privateLog),
      };
    }
    return snap;
  }

  // ------------------------------------------------------------ checkpoint / restore (SERVER-PRIVATE, deep-cloned)
  function checkpoint() {
    return clone(Object.assign({ v: 1, scenarioId: SCENARIO_ID, opts: S.opts }, kit.checkpointCore(), {
      run: S.run,
      items: itemsSorted(),
      itemN: S.itemN,
      round: S.round,
      shamblers: S.shamblers,
      shamblerN: S.shamblerN,
      spawnCursor: S.spawnCursor,
      attacks: S.attacks,
      atkN: S.atkN,
      marks: S.marks,
      markN: S.markN,
      barricade: S.barricade,
      brute: S.brute,
      fall: S.fall,
      fallN: S.fallN,
      hitWindow: S.damage.hits,
      strikeAt: Array.from(S.strikeAt.entries()),
      noise: Array.from(S.noise.entries()),
      revives: S.revives,
      outcome: S.outcome,
    }));
  }

  function restore(cp, realNow) {
    const c = clone(typeof cp === 'string' ? JSON.parse(cp) : cp);
    S = build(c.opts);
    kit.restoreCore(c, newSeat, realNow);
    S.run = c.run || null;
    S.items = new Map((c.items || []).map((it) => [it.id, it]));
    S.itemN = c.itemN || 0;
    S.round = c.round || null;
    S.shamblers = c.shamblers || [];
    S.shamblerN = c.shamblerN || 0;
    S.spawnCursor = c.spawnCursor || 0;
    S.attacks = c.attacks || [];
    S.atkN = c.atkN || 0;
    S.marks = c.marks || [];
    for (const a of S.attacks) {
      if (a.kind === 'chain' && !a.markId) a.markId = S.marks.find((m) => m.attackerId === a.sourceId && m.published)?.id;
    }
    S.markN = c.markN || 0;
    S.barricade = c.barricade || { hp: BARRICADE_MAX_HP, repairDone: false };
    S.brute = Object.assign(newBrute(BOSS_HP_PARTY), c.brute || {});
    S.fall = c.fall || null;
    S.fallN = c.fallN || 0;
    S.damage.hits = c.hitWindow || [];
    if (S.fall) {
      S.damage.striker = S.fall.strikerId;
      S.damage.suppressedUntil = S.fall.endsAt;
    }
    S.strikeAt = new Map(c.strikeAt || []);
    S.noise = new Map(c.noise || []);
    S.revives = c.revives || [];
    S.outcome = c.outcome || null;
    return api;
  }

  S = build(options);
  const api = {
    addPlayer,
    join: addPlayer,
    setConnected,
    leave: (pid, real) => setConnected(pid, false, real),
    setTrackingState,
    reportPose,
    dispatch,
    command: dispatch,
    forceAllStop,
    expireSeat: (pid, real) => expireSeats([pid], real),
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
    getLog: kit.getLog,
    getRecentLog: kit.getRecentLog,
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
  createBruteHaunt,
  createHaunt: createBruteHaunt,
  SCENARIO_ID,
  DEFINITION_ID,
  BARRICADE_NODE,
  WIPE_NODE,
  BOARD_NODE,
  BRUTE_INSIDE_NODE,
  SPAWN_CYCLE,
  BARRICADE_MAX_HP,
  BRUTE_HIT_DAMAGE,
  REBOARD_DURATION_MS,
  WIPE_DURATION_MS,
  MIN_PLAYERS,
  MULTI_MIN_HUMANS,
  BOSS_HP_PARTY,
  BOSS_HP_SOLO,
  SUPPRESS_DAMAGE,
  SUPPRESS_WINDOW_MS,
  SUPPRESSED_DURATION_MS,
  MAX_FAILED_FALLS,
  RECOVERY_HEAL_FRACTION,
  BRUTE_SWING_EVERY_MS,
  BRUTE_WINDUP_MS,
  SABOTAGE_CHECK_MS,
  SABOTAGE_TELL_MS,
  SABOTAGE_DAMAGE,
  SHAMBLER_HP,
  SHAMBLER_DAMAGE,
  SHAMBLER_TELL_MS,
  SHAMBLER_STEP_MS,
  SHAMBLER_ATTACK_EVERY_MS,
  SIDESTEP_WINDOW_MS,
  CHAIN_TAG_MS,
  CHAIN_TELL_MS,
  CHAIN_DAMAGE,
  THROW_STUN_MS,
  REFILL_EVERY_MS,
  R1_SHAMBLERS,
  R2_WAVES,
  R2_WAVE_SIZE,
  ROUND_TIME_LIMIT_MS,
  NOISE_WINDOW_MS,
  STILL_SILENCE_MS,
  POSE_MAX_GAP_MS,
  STRIKE_DAMAGE,
  STRIKE_COOLDOWN_MS,
  STRIKE_RANGE_HOPS,
  INVENTORY_CAPACITY,
  PLAYER_HP,
  PLAYER_SANITY,
  REVIVE_MS,
  REVIVE_HP,
  REVIVE_SANITY,
  TRACKING_IMMUNITY_DELAY_MS,
  SOLO_NOTICE,
  THROWABLE_TYPE,
  LAID_TO_REST_OUTCOME,
  RECOVERED_X3_OUTCOME,
  PARTY_WIPED_OUTCOME,
  INSUFFICIENT_ROSTER_OUTCOME,
  ROUND_TIME_UP_OUTCOME,
  HAUNT_STOPPED_OUTCOME,
  HOST_LOST_OUTCOME,
  HOLD_LEASE_MS,
  BREATHER_MS,
  DISCONNECT_GRACE_MS,
  MAX_PLAYERS,
  MAX_CATCHUP_MS,
  HAUNT_FINALES,
};
