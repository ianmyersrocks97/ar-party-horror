'use strict';

/*
 * Reptilian Hunter full-haunt authoritative loop director (H3-02.no-more-hiding: "No more hiding").
 *
 * Pure, clock-injected (`advanceTo(realMs)`), no wall-clock reads, no Math.random: the only seeded draws are the hunter's
 * spawn node and the pure tie-break between two simultaneous noises. Built on haunt-kit.js (clock, phases, ALL-STOP, seats,
 * holds, command envelope, judgement gate, checkpoint core). Spec: C:/haunt-work/wave14/specs/H3-02-hunter.md (binding).
 * Tags: SOURCE = number printed in L02 or the finale slice; LOCKED = owner lock / overseer ruling; DESIGN DRAFT = chosen by
 * the spec, Ian may override.
 *
 * Flow: LOBBY -> begin (solo is IMPOSSIBLE: the win needs a different mirror holder) -> PREP (spent throwables)
 *   -> start -> R1 (3 hatchlings) -> BREATHER_1 -> R2 (2 + 2 hatchlings; the invulnerable hunter arrives with wave two; clear =
 *   all four dead AND one practice tag) -> BREATHER_2 -> R3 (hunter + N hatchlings refilled every 30 s).
 * Win (R3 only): reveal the hunter with the mirror held at spine, pin it (50 damage in 5 s, 12 s window), then land three
 *   tags from `mouth` inside that one pin while a DIFFERENT hero keeps the mirror -> HUNTER_EXPOSED.
 * Loss: third recovery (HUNTER_RECOVERED_X3), PARTY_FROZEN, PARTY_WIPED, INSUFFICIENT_ROSTER, ROUND_TIME_UP.
 */

const { buildGraph } = require('./engine.js');
const fixture = require('./fixture.js');
const contract = require('../minotaur-scene/sandbox/contract.cjs');
const CAMP = require('../minotaur-scene/sandbox/content/campaign-lifecycle.cjs');
const EXTRA = require('../minotaur-scene/sandbox/content/extra-haunts.cjs');
const { soak, force } = require('./haunt-shop.js');

const {
  createHauntKit, createMulberry32, damageWindow, freshNonce, normalizeNonce, floorMs, clone, fail, ok,
  PLAY, MOVING, TERMINAL,
  HOLD_LEASE_MS, BREATHER_MS, DISCONNECT_GRACE_MS, MAX_PLAYERS, MAX_CATCHUP_MS,
} = require('./haunt-kit.js');

const HUNTER_SCENARIO = EXTRA.scenarios.find((s) => s.id === EXTRA.HUNTER);
const role = (name, fallback) => (HUNTER_SCENARIO && HUNTER_SCENARIO.roles && HUNTER_SCENARIO.roles[name]) || fallback;

const SCENARIO_ID = EXTRA.HUNTER; // 'H3-02.no-more-hiding' (extra-haunts.cjs:5)
const DEFINITION_ID = 'campaign.tribute-is-due.draft';
const EXPOSED_OUTCOME = 'HUNTER_EXPOSED';
const RECOVERED_X3_OUTCOME = 'HUNTER_RECOVERED_X3';
const PARTY_FROZEN_OUTCOME = 'PARTY_FROZEN';
const PARTY_WIPED_OUTCOME = 'PARTY_WIPED';
const INSUFFICIENT_ROSTER_OUTCOME = 'INSUFFICIENT_ROSTER';
const ROUND_TIME_UP_OUTCOME = 'ROUND_TIME_UP';
const HAUNT_STOPPED_OUTCOME = 'HAUNT_STOPPED'; // host-level codes: the engine never emits these itself
const HOST_LOST_OUTCOME = 'HOST_LOST';

const MIRROR_NODE = role('hunter-mirror', 'spine'); // SOURCE slice
const TAG_NODE = role('hunter-tag', 'mouth'); // SOURCE slice
const HUNTER_SPAWN_NODES = ['corner-a', 'corner-b', 'tribute-door']; // DESIGN DRAFT: the far side of the room from the hall
const SPAWN_CYCLE = ['corner-a', 'corner-b', 'spine']; // DESIGN DRAFT (shared rules)
const HUNTER_PATROL = ['tribute-door', 'spine', 'corner-a', 'corner-b', 'hall-fork', 'mouth']; // DESIGN DRAFT: deterministic patrol when every able hero is an immune mirror holder
const HALL_NODE = 'hall';

const MIN_PLAYERS = Number.isInteger(HUNTER_SCENARIO && HUNTER_SCENARIO.minPlayers) ? HUNTER_SCENARIO.minPlayers : 2; // SOURCE slice
const TAGS_REQUIRED = 3; // SOURCE slice

const BOSS_HP = 200; // LOCKED party value (solo is impossible, so the solo 100 never applies)
const SUPPRESS_DAMAGE = 50; // LOCKED threshold: 50 damage ...
const SUPPRESS_WINDOW_MS = 5000; // ... inside 5 s ...
const SUPPRESSED_DURATION_MS = 12000; // DESIGN DRAFT (overseer): ... pins the hunter for 12 s (includes the 2 s stun)
const MAX_RECOVERIES = 3; // LOCKED (overseer): 3 recoveries lose
const RECOVERY_HEAL_FRACTION = 0.5; // damageWindow.recover sets HP to exactly half of maximum

const R3_MIRROR_COLD_MS = 85000; // DESIGN DRAFT pacing floor: the glare is cold for the first 85 s of R3 (the hunt) so ordinary play is not a 10 s sprint
const HUNTER_HIT_DAMAGE = 20; // LOCKED boss hit
const HUNTER_STEP_MS = 3000; // DESIGN DRAFT: "fast" (the swarm steps every 4000)
const HUNTER_MELEE_EVERY_MS = 6000; // DESIGN DRAFT (first check at arrival + 6000)
const HUNTER_MELEE_TELL_MS = 1500; // DESIGN DRAFT (>= 1000 floor)
const BEAM_CHECK_EVERY_MS = 4000; // DESIGN DRAFT
const BEAM_LOCK_MS = 3000; // SOURCE "3s stillness" (DRAFT in source)
const THAW_HOLD_MS = 2000; // DESIGN DRAFT: thaw duration unset in the source; shorter than the beam lock
const THAW_IMMUNITY_MS = 4000; // DESIGN DRAFT: stops a freeze loop
const TAG_COOLDOWN_MS = 1000; // DESIGN DRAFT (matches the strike cooldown)
const SIDESTEP_WINDOW_MS = 500;

const HATCHLING_HP = 20; // LOCKED swarm
const HATCHLING_DAMAGE = 10; // LOCKED swarm
const HATCHLING_TELL_MS = 1000; // LOCKED minimum
const HATCHLING_STEP_MS = 4000; // DESIGN DRAFT (shared rule)
const HATCHLING_ATTACK_EVERY_MS = 6000; // DESIGN DRAFT (first check at spawn + 6000)
const THROW_STUN_MS = 2000;
const REFILL_EVERY_MS = 30000;
const R1_HATCHLINGS = 3;
const R2_WAVES = 2;
const R2_WAVE_SIZE = 2;
const ROUND_TIME_LIMIT_MS = 300000; // DESIGN DRAFT anti-stall backstop per active round

const NOISE_WINDOW_MS = 10000; // DESIGN DRAFT
const STILL_SILENCE_MS = 2000; // DESIGN DRAFT
const POSE_MAX_GAP_MS = 500; // DESIGN DRAFT

const STRIKE_DAMAGE = 20; // LOCKED base sword
const STRIKE_COOLDOWN_MS = 1000;
const STRIKE_RANGE_HOPS = 1;
const SIGHT_HOPS = 1; // DESIGN DRAFT (ROSTER §5): line of sight = same node or one hop
const INVENTORY_CAPACITY = 2; // Demon capacity rule
const PLAYER_HP = 100;
const PLAYER_SANITY = 100;
const REVIVE_MS = 3000; // LOCKED
const REVIVE_HP = 50; // LOCKED
const REVIVE_SANITY = 0; // LOCKED
const TRACKING_IMMUNITY_DELAY_MS = 2500;
const SOLO_RULE = 'impossible';
const SOLO_NOTICE = 'solo: impossible';
const THROWABLE_TYPE = 'SPENT_THROWABLE';

// cancelChannels reasons that freeze (rather than end) in-flight tells.
const KEEP_TELLS_REASONS = new Set(['all-stop', 'host-disconnected', 'host-expired']);

const ord = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const pad3 = (v) => String(v).padStart(3, '0');

function createHunterHaunt(options = {}) {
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
      judgeUnsettled,
      checkProgress,
      validateChannels,
      cancelChannels: cancelChannelExtras,
      cancelPlayerChannels: cancelRevivesOf,
      holdPriority: (ch) => (ch.kind === 'mirror' ? 1 : 0),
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
    phase, isPlay, log, plog, player, playersSorted, inventoryOf,
    holdOf, isBusy, newHold, holdResult, cancelHold, requireHold, expireHolds, holdEntriesByPriority,
    advanceTo, doAllStop, forceAllStop, addPlayer, setConnected, setTrackingState, expireSeats,
  } = kit;

  // ------------------------------------------------------------ build / state
  function newHunter() {
    return {
      present: false,
      nodeId: null, // PRIVATE while camouflaged
      hp: BOSS_HP,
      maxHp: BOSS_HP,
      stepAt: 0,
      meleeAt: 0,
      beamAt: 0,
      recoveries: 0,
      exposed: false,
      patrolIdx: 0,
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
      run: null, // { n } fixed at begin: a disconnect never changes it
      items: new Map(),
      itemN: 0,
      round: null, // { n, startedAt, endsAt, nextRefillAt, wave, practiceDone }
      hatch: [],
      hatchN: 0,
      spawnCursor: 0,
      attacks: [], // every public tell: hatchling / hunter-melee / hunter-beam
      atkN: 0,
      hunter: newHunter(),
      revealN: 0, // public counter: one per mirror hold
      freezeN: 0, // public counter: one per freeze
      fall: null, // { id, startedAt, endsAt, strikerId, tags }
      fallN: 0,
      damage: damageWindow.create(),
      strikeAt: new Map(),
      tagAt: new Map(),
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
  const partyN = () => (S.run ? S.run.n : S.players.size);
  const itemsSorted = () => Array.from(S.items.values()).sort((a, b) => ord(a.id, b.id));
  // Able = living, connected, tracking, not frozen. Only able actors fill roles or are chosen by NEW attacks.
  const able = (p) => Boolean(p) && p.connected && !p.downed && p.trackingState === 'tracking' && !p.frozen;
  const ablePlayers = () => playersSorted().filter(able);
  const inRoundPhase = () => PLAY.includes(phase());
  const hunterActive = () => S.hunter.present && !S.fall && inRoundPhase();
  const liveHatchlings = () => S.hatch.filter((e) => e.status === 'ALIVE').sort((a, b) => a.serial - b.serial);
  const isStunned = (e) => S.vt < e.stunnedUntil;
  const hatchlingById = (id) => S.hatch.find((e) => e.id === id) || null;
  const mirrorHoldOf = () => Array.from(S.holds.values()).find((c) => c.kind === 'mirror') || null;
  const holdsMirror = (pid) => holdOf(pid)?.kind === 'mirror';

  // The hunter is REVEALED exactly while a valid mirror hold stands: released, lapsed or invalidated means hidden at once.
  function revealedHold() {
    const ch = mirrorHoldOf();
    if (!ch || !S.hunter.present || ch.stopGeneration !== S.stopGeneration || S.vt >= ch.leaseExpiresAt) return null;
    const p = player(ch.playerId);
    return able(p) && p.nodeId === MIRROR_NODE && inRoundPhase() ? ch : null;
  }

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

  // The latest valid ping, or null. Simultaneous actors are resolved by ordinal player id (NEVER a seeded draw: the
  // hunter's melee target is public, so a seeded tie-break would leak the seed/nonce into public bytes).
  function currentPing(forHunt) {
    const cutoff = S.vt - NOISE_WINDOW_MS;
    let bestAt = -Infinity;
    let tied = [];
    for (const pid of Array.from(S.noise.keys()).sort(ord)) {
      const r = S.noise.get(pid);
      if (r.at <= cutoff || !able(player(pid)) || (forHunt && holdsMirror(pid))) continue; // the hunter never follows an immune mirror holder
      if (r.at > bestAt) { bestAt = r.at; tied = [pid]; } else if (r.at === bestAt) tied.push(pid);
    }
    if (!tied.length) return null;
    return { pid: tied[0], nodeId: S.noise.get(tied[0]).nodeId, at: bestAt }; // tied is id-sorted: ordinal-first, no seeded draw
  }

  // Stillness is PROVEN only by continuous host-observed samples (<= 500 ms apart) that began at or before `since`.
  function stillProven(p, since) {
    const po = p.pose;
    return po.stillSince !== null && po.stillSince <= since && po.lastSampleAt !== null && S.vt - po.lastSampleAt <= POSE_MAX_GAP_MS;
  }

  // Host-observed pose sample (never a client steadyMs total). Silence clears the actor's ping once 2000 ms of continuous
  // stillness is proven; moving later can never bring the old ping back.
  function observePose(p, still) {
    if (S.stopped || S.hostPaused || !isPlay() || !p.connected || p.downed || p.frozen) return ok({ ignored: true });
    const po = p.pose;
    const gap = po.lastSampleAt === null || S.vt - po.lastSampleAt > POSE_MAX_GAP_MS || p.trackingState !== 'tracking';
    if (!still || p.trackingState !== 'tracking') po.stillSince = null;
    else if (gap || po.stillSince === null) po.stillSince = S.vt;
    po.lastSampleAt = S.vt;
    po.lastStill = still && p.trackingState === 'tracking';
    if (po.stillSince !== null && S.vt - po.stillSince >= STILL_SILENCE_MS && S.noise.has(p.id)) {
      S.noise.delete(p.id); // gone for good; proven stillness keeps counting (a beam lock must not be reset by silencing)
    }
    return ok({ ignored: false });
  }

  function reportPose(pid, sample, real) {
    if (Number.isFinite(real)) advanceTo(real);
    const p = player(pid);
    if (!p) return fail('UNKNOWN_PLAYER', `unknown player ${pid}`);
    if (!sample || typeof sample !== 'object' || typeof sample.still !== 'boolean') return fail('INVALID_COMMAND', 'still (boolean) required');
    return observePose(p, sample.still);
  }

  // ------------------------------------------------------------ damage / down / revive / freeze / lose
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
    p.hp = Math.max(0, p.hp - soak(p, amount));
    log('damage', { playerId: pid, amount, source });
    if (p.hp === 0) kit.down(pid, { source });
    else interruptActor(pid, 'bearer-damaged');
    return true;
  }

  function freezePlayer(p) {
    S.freezeN += 1;
    p.frozen = { id: `freeze-${S.freezeN}`, since: S.vt };
    p.pose = newPose();
    interruptActor(p.id, 'frozen');
    for (const a of S.attacks.slice()) if (a.targetId === p.id) dropAttack(a, 'target-frozen');
    log('frozen', { playerId: p.id, freezeId: p.frozen.id });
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
    log('failed', { outcome, recoveries: S.hunter.recoveries });
  }

  // THE loss verdict (kit.judge is the only door). Order after the phase timeout: PARTY_WIPED, INSUFFICIENT_ROSTER, scenario loss.
  function judgeRun(ph, roster) {
    if (roster.living === 0) { failRun(PARTY_WIPED_OUTCOME); return; }
    if (roster.size < MIN_PLAYERS) { failRun(INSUFFICIENT_ROSTER_OUTCOME); return; }
    if (judgeRecoveries(ph)) return;
    const living = kit.livingSeats(); // PARTY_FROZEN: nobody is free to thaw (a seat inside the grace window is still free)
    if ((ph === 'R2' || ph === 'R3') && living.length > 0 && living.every((p) => p.frozen)) failRun(PARTY_FROZEN_OUTCOME);
  }

  function judgeUnsettled(ph, roster) {
    // Leave a higher-priority roster loss to the expiry batch.
    if (roster.living === 0 || roster.size - roster.unsettled.length < MIN_PLAYERS) return;
    judgeRecoveries(ph);
  }

  function judgeRecoveries(ph) {
    if (ph === 'R3' && S.hunter.recoveries >= MAX_RECOVERIES) { failRun(RECOVERED_X3_OUTCOME); return true; }
    return false;
  }

  // ------------------------------------------------------------ tells (hatchling / hunter melee / hunter beam)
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
  const hunterAttacking = () => S.attacks.some((a) => a.sourceId === 'hunter');

  // A dead or stunned hatchling loses every tell.
  function releaseHatchling(e, reason) {
    for (const a of S.attacks.filter((x) => x.sourceId === e.id)) dropAttack(a, reason);
  }

  function killHatchling(e, byId) {
    e.status = 'DEAD';
    releaseHatchling(e, 'enemy-dead');
    log('enemy-struck', { playerId: byId, targetId: e.id, dead: true });
  }

  // ---- resolving due tells (before any movement in the step)
  function beamLands(a, target) {
    return Boolean(able(target) && target.nodeId === a.nodeId && !holdsMirror(target.id) && hops(S.hunter.nodeId, target.nodeId) <= SIGHT_HOPS &&
      stillProven(target, a.startedAt));
  }

  function resolveAttack(a) {
    const idx = S.attacks.indexOf(a);
    if (idx !== -1) S.attacks.splice(idx, 1);
    const target = player(a.targetId);
    let outcome = 'hit';
    if (a.kind === 'hatchling') {
      const src = hatchlingById(a.sourceId);
      if (!(target && target.nodeId === a.nodeId && src && hops(src.nodeId, target.nodeId) <= 1) || !target.connected || target.downed) outcome = 'missed';
      else outcome = damagePlayer(a.targetId, a.damage, a.kind) ? 'hit' : 'blocked';
    } else if (a.kind === 'hunter-melee') {
      if (holdsMirror(a.targetId) && able(target)) outcome = 'reflected'; // the mirror turns the blow
      else if (!(able(target) && target.nodeId === a.nodeId && hops(S.hunter.nodeId, target.nodeId) <= 1)) outcome = 'missed';
      else outcome = damagePlayer(a.targetId, HUNTER_HIT_DAMAGE, 'hunter-melee') ? 'hit' : 'blocked';
    } else if (a.kind === 'hunter-beam') {
      if (beamLands(a, target)) freezePlayer(target);
      else outcome = 'broken';
    }
    log('attack-resolved', { id: a.id, kind: a.kind, sourceId: a.sourceId, targetId: a.targetId || null, outcome });
  }

  function resolveDueAttacks() {
    for (const a of S.attacks.slice().sort((x, y) => x.hitAt - y.hitAt || ord(x.id, y.id))) {
      if (!S.attacks.includes(a)) continue;
      const src = a.sourceId === 'hunter' ? null : hatchlingById(a.sourceId);
      const p = a.targetId ? player(a.targetId) : null;
      if (a.gen !== S.stopGeneration) dropAttack(a, 'stop-generation');
      else if (a.sourceId === 'hunter' && !hunterActive()) dropAttack(a, 'hunter-pinned');
      else if (a.sourceId !== 'hunter' && (!src || src.status !== 'ALIVE')) dropAttack(a, 'enemy-dead');
      else if (src && isStunned(src)) dropAttack(a, 'enemy-stunned');
      else if (a.targetId && (!p || !p.connected || p.downed)) dropAttack(a, 'target-down');
      else if (p && p.frozen) dropAttack(a, 'target-frozen');
      else if (p && p.trackingImmune) dropAttack(a, 'target-tracking-immune');
      else if (S.vt >= a.hitAt) resolveAttack(a);
      if (!inRoundPhase()) return;
    }
  }

  // ------------------------------------------------------------ the hunter: arrival, hunt, pin, recovery
  function spawnHunter() {
    const living = playersSorted().filter((p) => !p.downed);
    const far = HUNTER_SPAWN_NODES.filter((n) => living.every((p) => hops(n, p.nodeId) >= 2));
    const pool = far.length ? far : HUNTER_SPAWN_NODES;
    const rn = S.round ? S.round.n : 0;
    const rng = createMulberry32(S.opts.seed, (S.opts.matchNonce ^ Math.imul(rn + 1, 0x9e3779b1)) | 0);
    const h = newHunter();
    h.present = true;
    h.nodeId = pool[rng.int(pool.length)];
    h.stepAt = S.vt + HUNTER_STEP_MS;
    h.meleeAt = S.vt + HUNTER_MELEE_EVERY_MS;
    h.beamAt = S.vt + BEAM_CHECK_EVERY_MS;
    S.hunter = h;
    log('hunter-arrived', { invulnerable: phase() !== 'R3' });
    plog('hunter-spawned', { nodeId: h.nodeId, pool: pool.slice() });
  }

  function restartCadences() {
    const h = S.hunter;
    h.stepAt = S.vt + HUNTER_STEP_MS;
    h.meleeAt = S.vt + HUNTER_MELEE_EVERY_MS;
    h.beamAt = S.vt + BEAM_CHECK_EVERY_MS;
  }

  function triggerFall({ striker: strikerId, suppressedUntil }) {
    S.fallN += 1;
    S.fall = { id: `fall-${S.fallN}`, startedAt: S.vt, endsAt: suppressedUntil, strikerId, tags: 0 }; // exclusive end
    for (const a of S.attacks.filter((x) => x.sourceId === 'hunter')) dropAttack(a, 'hunter-pinned');
    log('hunter-pinned', { strikerId, endsAt: S.fall.endsAt, recoveries: S.hunter.recoveries });
  }

  // The ONE recovery: exactly once per pin, however many things end it at the same instant.
  function recoverHunter(reason) {
    if (!S.fall) return;
    S.fall = null;
    const h = S.hunter;
    h.recoveries += 1;
    S.damage.suppressedUntil = S.vt; // an early end closes the suppression
    damageWindow.recover(S.damage, S.vt, h); // HP is SET to 50% of max
    restartCadences();
    log('hunter-recovered', { reason, recoveries: h.recoveries });
  }

  function fallExpiry() {
    if (S.fall && S.vt >= S.fall.endsAt) recoverHunter('window-expired');
  }

  function startMelee(heroes, ping) {
    const reach = heroes.filter((p) => !holdsMirror(p.id) && hops(S.hunter.nodeId, p.nodeId) <= 1);
    if (!reach.length) return;
    let t = ping ? reach.find((p) => p.id === ping.pid) : null; // prefer the ping's emitter when in range
    if (!t) t = reach.slice().sort((x, y) => hops(S.hunter.nodeId, x.nodeId) - hops(S.hunter.nodeId, y.nodeId) || ord(x.nodeId, y.nodeId) || ord(x.id, y.id))[0];
    beginAttack({ kind: 'hunter-melee', sourceId: 'hunter', targetId: t.id, nodeId: t.nodeId, tellMs: HUNTER_MELEE_TELL_MS });
  }

  function startBeam(heroes) {
    const reach = heroes.filter((p) => !holdsMirror(p.id) && S.vt >= p.beamImmuneUntil && hops(S.hunter.nodeId, p.nodeId) <= SIGHT_HOPS && stillProven(p, S.vt));
    if (!reach.length) return;
    const t = reach.slice().sort((x, y) => hops(S.hunter.nodeId, x.nodeId) - hops(S.hunter.nodeId, y.nodeId) || ord(x.nodeId, y.nodeId) || ord(x.id, y.id))[0];
    beginAttack({ kind: 'hunter-beam', sourceId: 'hunter', targetId: t.id, nodeId: t.nodeId, tellMs: BEAM_LOCK_MS });
  }

  // The hunter hunts the nearest NON-immune hero (a mirror holder is immune and never a goal). With none it patrols
  // HUNTER_PATROL in a fixed cycle, so it never parks on the holder.
  function moveHunter(heroes, ping) {
    const h = S.hunter;
    let goal = null;
    if (ping) goal = ping.nodeId;
    else {
      const d = distMap(h.nodeId);
      const near = heroes.filter((p) => !holdsMirror(p.id) && d.has(p.nodeId))
        .sort((x, y) => d.get(x.nodeId) - d.get(y.nodeId) || ord(x.nodeId, y.nodeId) || ord(x.id, y.id))[0];
      if (near) goal = near.nodeId;
      else {
        if (h.nodeId === HUNTER_PATROL[h.patrolIdx % HUNTER_PATROL.length]) h.patrolIdx += 1;
        goal = HUNTER_PATROL[h.patrolIdx % HUNTER_PATROL.length];
      }
    }
    if (!goal || goal === h.nodeId) return;
    const nxt = stepToward(h.nodeId, goal);
    if (nxt) {
      h.nodeId = nxt;
      plog('hunter-moved', { nodeId: nxt }); // PRIVATE: the public view sees the node only while revealed
    }
  }

  function stepHunter() {
    const h = S.hunter;
    if (!hunterActive()) return;
    const heroes = ablePlayers();
    const ping = currentPing(true);
    if (S.vt >= h.meleeAt) {
      h.meleeAt = S.vt + HUNTER_MELEE_EVERY_MS;
      if (!hunterAttacking()) startMelee(heroes, ping);
    }
    if (S.vt >= h.beamAt) {
      h.beamAt = S.vt + BEAM_CHECK_EVERY_MS;
      if (!hunterAttacking()) startBeam(heroes);
    }
    if (S.vt >= h.stepAt) {
      h.stepAt = S.vt + HUNTER_STEP_MS;
      if (!hunterAttacking()) moveHunter(heroes, ping);
    }
  }

  // ------------------------------------------------------------ hatchlings
  function spawnHatchling(wave) {
    S.hatchN += 1;
    const nodeId = SPAWN_CYCLE[S.spawnCursor % SPAWN_CYCLE.length];
    S.spawnCursor += 1;
    const e = {
      id: `hatchling-${pad3(S.hatchN)}`, // a stable public spawn serial, independent of every private draw
      serial: S.hatchN,
      wave,
      nodeId,
      hp: HATCHLING_HP,
      status: 'ALIVE',
      stunnedUntil: 0,
      spawnedAt: S.vt,
      nextMoveAt: S.vt + HATCHLING_STEP_MS,
      nextAttackAt: S.vt + HATCHLING_ATTACK_EVERY_MS,
    };
    S.hatch.push(e);
    log('enemy-spawned', { enemyId: e.id, nodeId, wave });
    return e;
  }

  function startHatchlingAttack(e, heroes) {
    const reach = heroes.filter((p) => hops(e.nodeId, p.nodeId) <= 1);
    if (!reach.length) return;
    const t = reach.slice().sort((x, y) => hops(e.nodeId, x.nodeId) - hops(e.nodeId, y.nodeId) || ord(x.nodeId, y.nodeId) || ord(x.id, y.id))[0];
    beginAttack({ kind: 'hatchling', sourceId: e.id, targetId: t.id, nodeId: t.nodeId, damage: HATCHLING_DAMAGE, tellMs: HATCHLING_TELL_MS });
  }

  // Hatchlings chase the nearest able hero only (public state): they never follow the private noise ping.
  function moveHatchling(e, heroes) {
    const d = distMap(e.nodeId);
    const near = heroes.filter((p) => d.has(p.nodeId))
      .sort((x, y) => d.get(x.nodeId) - d.get(y.nodeId) || ord(x.nodeId, y.nodeId) || ord(x.id, y.id))[0];
    const goal = near ? near.nodeId : null;
    if (!goal || goal === e.nodeId) return;
    const nxt = stepToward(e.nodeId, goal);
    if (nxt) {
      e.nodeId = nxt;
      log('enemy-moved', { enemyId: e.id, nodeId: nxt });
    }
  }

  function stepHatchlings() {
    if (!inRoundPhase()) return;
    const heroes = ablePlayers();
    for (const e of liveHatchlings()) {
      if (S.vt >= e.nextAttackAt) {
        e.nextAttackAt = S.vt + HATCHLING_ATTACK_EVERY_MS;
        if (!isStunned(e) && !isAttacking(e)) startHatchlingAttack(e, heroes);
      }
      if (S.vt >= e.nextMoveAt) {
        e.nextMoveAt = S.vt + HATCHLING_STEP_MS;
        if (!isStunned(e) && !isAttacking(e)) moveHatchling(e, heroes);
      }
    }
  }

  function refillTick() {
    if (phase() !== 'R3' || !S.round || S.vt < S.round.nextRefillAt) return;
    S.round.nextRefillAt = S.vt + REFILL_EVERY_MS; // missed refills never accumulate
    const missing = partyN() - liveHatchlings().length;
    for (let i = 0; i < missing; i += 1) spawnHatchling(1);
  }

  // ------------------------------------------------------------ holds / channels
  function onHoldEnded(ch, pid, reason) {
    if (ch.kind === 'mirror') log('hunter-hidden', { revealId: ch.revealId, reason }); // the node is private again at once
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

  function validateChannels() {
    if (S.hostPaused || S.stopped || !S.players.size) return;
    for (const [pid, ch] of holdEntriesByPriority()) {
      const p = player(pid);
      const ph = phase();
      const base = Boolean(able(p) && (ph === 'R2' || ph === 'R3') && p.nodeId === ch.nodeId);
      if (!base) { cancelHold(pid, 'invalidated'); continue; }
      if (ch.kind === 'mirror') {
        if (!S.hunter.present) cancelHold(pid, 'invalidated');
      } else if (ch.kind === 'thaw') {
        const t = player(ch.targetId);
        if (!(t && t.connected && t.frozen && t.frozen.id === ch.freezeId && t.nodeId === ch.nodeId)) cancelHold(pid, 'invalidated');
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
  function clearTransient() {
    S.attacks = [];
    S.noise = new Map();
    S.strikeAt = new Map();
    S.tagAt = new Map();
    damageWindow.clear(S.damage);
    S.fall = null;
    S.hatch = [];
    S.hatchN = 0;
    S.spawnCursor = 0;
    S.hunter = newHunter();
  }

  function startRound(n) {
    S.round = { n, startedAt: S.vt, endsAt: S.vt + ROUND_TIME_LIMIT_MS, nextRefillAt: S.vt + REFILL_EVERY_MS, wave: 1, practiceDone: false, mirrorOpensAt: n === 3 ? S.vt + R3_MIRROR_COLD_MS : 0 };
    clearTransient();
    for (const p of S.players.values()) p.pose = newPose();
    if (n === 1) for (let i = 0; i < R1_HATCHLINGS; i += 1) spawnHatchling(1);
    else if (n === 2) for (let i = 0; i < R2_WAVE_SIZE; i += 1) spawnHatchling(1);
    else {
      spawnHunter();
      for (let i = 0; i < partyN(); i += 1) spawnHatchling(1);
    }
    log('round-started', { round: n, deadlineMs: ROUND_TIME_LIMIT_MS });
  }

  function reportClear(round) {
    S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep[`R${round}`], { complete: true }, S.real);
    S.breatherElapsed = 0;
    cancelChannels('round-cleared');
    clearTransient();
    S.round = null;
    for (const p of playersSorted()) { // Heal in place. Logical nodes must stay aligned to the physical room.
      p.hp = PLAYER_HP;
      p.sanity = PLAYER_SANITY;
      p.downed = false;
      p.downedBy = null;
      p.frozen = null;
      p.beamImmuneUntil = 0;
      p.pose = newPose();
    }
    log('round-cleared', { round });
  }

  function enterPhase(ph) {
    if (ph === 'R1') startRound(1);
    else if (ph === 'R2') startRound(2);
    else if (ph === 'R3') {
      startRound(3);
      log('hunter-finale-ready', { mirrorNode: MIRROR_NODE, tagNode: TAG_NODE, tagsRequired: TAGS_REQUIRED, windowMs: SUPPRESSED_DURATION_MS, mirrorColdMs: R3_MIRROR_COLD_MS });
    }
  }

  function checkProgress() {
    kit.judge(); // Commands such as a third recovery can end the run without changing a seat.
    if (!kit.canScheduleActions()) return;
    // The kit runs this after judging a step or reconciling an expiry batch. Only a surviving party can receive new tells.
    if (phase() === 'R3' && S.hunter.exposed) { completeRun(); return; } // the winning tag ends the run: schedule nothing after it
    refillTick();
    stepHatchlings();
    stepHunter();
    const ph = phase();
    if (ph === 'R1') {
      if (S.hatch.length > 0 && S.hatch.every((e) => e.status === 'DEAD')) reportClear(1);
    } else if (ph === 'R2') {
      const w = S.round;
      if (!w) return;
      if (w.wave === 1 && S.hatch.every((e) => e.status === 'DEAD')) {
        w.wave = 2;
        log('wave-cleared', { wave: 1 });
        for (let i = 0; i < R2_WAVE_SIZE; i += 1) spawnHatchling(2);
        spawnHunter(); // invulnerable until R3
      } else if (w.wave === R2_WAVES && w.practiceDone && S.hatch.every((e) => e.status === 'DEAD')) reportClear(2);
    }
  }

  function completeRun() {
    S.outcome = EXPOSED_OUTCOME;
    S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep.R3, { complete: true }, S.real);
    S.camp = CAMP.finishDebrief(S.camp, S.real);
    cancelChannels('complete');
    log('complete', { outcome: EXPOSED_OUTCOME, recoveries: S.hunter.recoveries });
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
  function timers({ edge, future }) {
    const ph = phase();
    // Keep scanning future edges, but do not spin draining overdue actions while the host is still reconciling seats.
    const action = kit.canScheduleActions() ? edge : future;
    for (const p of S.players.values()) {
      if (p.trackingState !== 'tracking' && !p.trackingImmune && p.trackingLostAtVt !== null) edge(p.trackingLostAtVt + S.trackingImmunityDelayMs);
    }
    if (S.round) edge(S.round.endsAt);
    if (S.fall) edge(S.fall.endsAt);
    for (const a of S.attacks) edge(a.hitAt);
    for (const r of S.revives) edge(r.completeAt);
    for (const e of S.hatch) {
      if (e.status !== 'ALIVE') continue;
      action(e.nextMoveAt);
      action(e.nextAttackAt);
    }
    if (hunterActive()) {
      action(S.hunter.stepAt);
      action(S.hunter.meleeAt);
      action(S.hunter.beamAt);
    }
    if (ph === 'R3' && S.round) action(S.round.nextRefillAt);
  }

  // The order inside one instant: phase timeout, lease/window expiry, due tells + status changes, invalidations, revives,
  // roster/loss, then new spawns/movement/tells and objective clear (checkProgress).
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
      validateChannels();
      completeRevives();
    });
  }

  // ALL-STOP: tells survive the freeze (same targets, no reroll) but are re-telegraphed for their FULL tell on resume.
  function retelegraphAll() {
    kit.retelegraph(S.attacks, (attack) => attack.tellMs);
  }

  // ------------------------------------------------------------ commands
  const needChannelId = (pid, cmd) => (S.holds.has(pid) && typeof cmd.channelId !== 'string'
    ? fail('INVALID_COMMAND', 'channelId required') : null);

  function startMirror(pid, p) {
    const ph = phase();
    if (ph !== 'R2' && ph !== 'R3') return fail('WRONG_PHASE', 'the mirror is held during R2 and R3');
    if (!S.hunter.present) return fail('HUNTER_ABSENT', 'the hunter has not arrived');
    if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
    if (!able(p)) return fail('NOT_ABLE', 'you cannot act right now');
    if (S.round && S.vt < S.round.mirrorOpensAt) return fail('MIRROR_COLD', 'the mirror is still cold: survive the hunt'); // public clock only
    if (p.nodeId !== MIRROR_NODE) return fail('WRONG_NODE', `move to ${MIRROR_NODE} to hold the mirror`);
    if (mirrorHoldOf()) return fail('MIRROR_IN_USE', 'someone already holds the mirror');
    const { ch, err } = newHold(pid, 'mirror', MIRROR_NODE, 0); // open-ended: released with cancel, never finished
    if (err) return err;
    S.revealN += 1;
    ch.revealId = `reveal-${S.revealN}`;
    registerNoise(pid);
    log('hunter-revealed', { revealId: ch.revealId, playerId: pid });
    return ok(holdResult(ch, { revealId: ch.revealId }));
  }

  function startThaw(pid, p, cmd) {
    const ph = phase();
    if (ph !== 'R2' && ph !== 'R3') return fail('WRONG_PHASE', 'thawing happens during R2 and R3');
    if (typeof cmd.targetId !== 'string' || !cmd.targetId.trim() || typeof cmd.freezeId !== 'string' || !cmd.freezeId.trim()) {
      return fail('INVALID_COMMAND', 'targetId and freezeId required');
    }
    if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
    if (!able(p)) return fail('NOT_ABLE', 'you cannot act right now');
    const t = player(cmd.targetId.trim());
    if (!t || t.id === pid || !t.frozen) return fail('NOT_FROZEN', 'that hero is not frozen');
    if (t.frozen.id !== cmd.freezeId.trim()) return fail('STALE_FREEZE', 'that freeze is over; read the current freezeId');
    if (!t.connected || t.nodeId !== p.nodeId) return fail('WRONG_NODE', 'touch the frozen hero: stand at its node');
    if (Array.from(S.holds.values()).some((c) => c.kind === 'thaw' && c.targetId === t.id)) return fail('THAW_IN_PROGRESS', 'someone is already thawing that hero');
    const { ch, err } = newHold(pid, 'thaw', p.nodeId, THAW_HOLD_MS);
    if (err) return err;
    ch.targetId = t.id;
    ch.freezeId = t.frozen.id;
    registerNoise(pid);
    log('thaw-started', { playerId: pid, targetId: t.id, freezeId: t.frozen.id });
    return ok(holdResult(ch, { targetId: t.id, freezeId: t.frozen.id }));
  }

  function completeThaw(pid, ch) {
    const p = player(pid);
    const t = player(ch.targetId);
    if (!able(p) || !(t && t.connected && t.frozen && t.frozen.id === ch.freezeId && t.nodeId === p.nodeId)) {
      cancelHold(pid, 'interrupted');
      return fail('HOLD_INTERRUPTED', 'thaw hold was interrupted');
    }
    S.holds.delete(pid);
    t.frozen = null;
    t.beamImmuneUntil = S.vt + THAW_IMMUNITY_MS;
    t.pose = newPose(); // finishing a thaw is not itself noise (spec section 7 lists beginThaw only)
    log('thawed', { playerId: pid, targetId: t.id, freezeId: ch.freezeId });
    return ok({ completed: true, targetId: t.id });
  }

  function hunterHit(pid) {
    const h = S.hunter;
    const hit = damageWindow.record(S.damage, S.vt, pid, force(S, STRIKE_DAMAGE), {
      threshold: SUPPRESS_DAMAGE, windowMs: SUPPRESS_WINDOW_MS, durationMs: SUPPRESSED_DURATION_MS,
    });
    h.hp = Math.max(1, h.hp - force(S, STRIKE_DAMAGE)); // active boss HP never reaches 0: no HP-only fall or win
    log('hunter-struck', { playerId: pid, damage: force(S, STRIKE_DAMAGE) });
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
    if (tid === 'hunter') {
      if (!S.hunter.present) return fail('HUNTER_ABSENT', 'the hunter has not arrived');
      if (phase() !== 'R3') return fail('HUNTER_INVULNERABLE', 'the hunter cannot be hurt until the finale');
      if (S.hunter.recoveries >= MAX_RECOVERIES) return fail('ROSTER_UNSETTLED', 'wait for disconnected seats to be reconciled');
      if (!revealedHold()) return fail('HUNTER_HIDDEN', 'you cannot strike what you cannot see'); // same answer near or far
      if (S.fall) return fail('HUNTER_PINNED', 'the hunter is already pinned');
      if (hops(p.nodeId, S.hunter.nodeId) > STRIKE_RANGE_HOPS) return fail('OUT_OF_RANGE', 'too far from the hunter');
      S.strikeAt.set(pid, S.vt);
      registerNoise(pid);
      const sum = hunterHit(pid);
      return ok({ targetId: 'hunter', damage: force(S, STRIKE_DAMAGE), pinned: Boolean(S.fall), windowDamage: S.fall ? SUPPRESS_DAMAGE : sum });
    }
    const e = hatchlingById(tid);
    if (!e) return fail('NOT_IN_WAVE', 'that target is not here');
    if (e.status === 'DEAD') return fail('TARGET_DEAD', 'that target is already dead');
    if (hops(p.nodeId, e.nodeId) > STRIKE_RANGE_HOPS) return fail('OUT_OF_RANGE', 'too far from the target');
    S.strikeAt.set(pid, S.vt);
    registerNoise(pid);
    e.hp = Math.max(0, e.hp - force(S, STRIKE_DAMAGE));
    if (e.hp === 0) killHatchling(e, pid);
    return ok({ targetId: e.id, damage: force(S, STRIKE_DAMAGE), remainingHealth: e.hp, dead: e.status === 'DEAD' });
  }

  function runTag(pid, p, cmd) {
    const ph = phase();
    if (ph !== 'R2' && ph !== 'R3') return fail('WRONG_PHASE', 'tagging happens during R2 and R3');
    if (typeof cmd.revealId !== 'string' || !cmd.revealId.trim()) return fail('INVALID_COMMAND', 'revealId required');
    if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
    if (!able(p)) return fail('NOT_ABLE', 'you cannot act right now');
    if (p.nodeId !== TAG_NODE) return fail('NOT_AT_TAG_NODE', `move to ${TAG_NODE} to tag the hunter`);
    if (!S.hunter.present) return fail('HUNTER_ABSENT', 'the hunter has not arrived');
    const mirror = revealedHold();
    if (!mirror) return fail('HUNTER_HIDDEN', 'the hunter is hidden: a different hero must hold the mirror'); // same answer near or far
    if (cmd.revealId.trim() !== mirror.revealId) return fail('STALE_REVEAL', 'that reveal is over; read the current revealId');
    if (hops(p.nodeId, S.hunter.nodeId) > 1) return fail('OUT_OF_RANGE', 'too far from the hunter');
    if (S.vt - (S.tagAt.has(pid) ? S.tagAt.get(pid) : -Infinity) < TAG_COOLDOWN_MS) return fail('COOLDOWN', 'tag is cooling down');
    if (ph === 'R2') {
      if (S.round.practiceDone) return fail('PRACTICE_DONE', 'the practice tag is already landed');
      S.tagAt.set(pid, S.vt);
      S.round.practiceDone = true;
      registerNoise(pid);
      log('hunter-tagged', { playerId: pid, practice: true, mirrorHolderId: mirror.playerId });
      return ok({ practice: true });
    }
    const f = S.fall;
    if (!f) return fail('HUNTER_NOT_PINNED', 'pin the hunter first');
    if (!able(player(f.strikerId))) return fail('STRIKER_LOST', 'the Striker is no longer able to keep the pin');
    if (f.tags + 1 >= TAGS_REQUIRED && !kit.rosterStatus().settled) return fail('ROSTER_UNSETTLED', 'wait for disconnected seats to be reconciled');
    S.tagAt.set(pid, S.vt);
    f.tags += 1;
    registerNoise(pid);
    log('hunter-tagged', { playerId: pid, count: f.tags, required: TAGS_REQUIRED, mirrorHolderId: mirror.playerId });
    if (f.tags >= TAGS_REQUIRED) { // the third tag in one pin is the win; checkProgress completes the run
      S.fall = null;
      damageWindow.clear(S.damage);
      S.hunter.exposed = true;
      log('hunter-exposed', { playerId: pid, nodeId: TAG_NODE, outcome: EXPOSED_OUTCOME });
    }
    return ok({ count: f.tags, required: TAGS_REQUIRED, exposed: S.hunter.exposed });
  }

  function runUseItem(pid, p, cmd) {
    if (!PLAY.includes(phase())) return fail('WRONG_PHASE', 'items are thrown during a round');
    if (typeof cmd.itemId !== 'string' || !cmd.itemId.trim()) return fail('INVALID_COMMAND', 'itemId required');
    if (typeof cmd.targetId !== 'string' || !cmd.targetId.trim()) return fail('INVALID_COMMAND', 'targetId required');
    if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
    if (!able(p)) return fail('NOT_ABLE', 'you cannot act right now');
    const it = S.items.get(cmd.itemId.trim());
    if (!it || it.typeId !== THROWABLE_TYPE || it.state !== 'CARRIED' || it.carriedBy !== pid) return fail('ITEM_UNAVAILABLE', 'that item is unavailable');
    const tid = cmd.targetId.trim();
    if (tid === 'hunter') return fail('INVALID_TARGET', 'the hunter cannot be thrown at');
    const e = hatchlingById(tid);
    if (!e) return fail('NOT_IN_WAVE', 'that target is not here');
    if (e.status === 'DEAD') return fail('TARGET_DEAD', 'that target is already dead');
    if (isStunned(e)) return fail('ALREADY_STUNNED', 'that target is already stunned');
    if (hops(p.nodeId, e.nodeId) > STRIKE_RANGE_HOPS) return fail('OUT_OF_RANGE', 'too far from the target');
    it.state = 'CONSUMED'; // spent exactly once
    it.carriedBy = null;
    e.stunnedUntil = S.vt + THROW_STUN_MS; // zero damage
    releaseHatchling(e, 'enemy-stunned');
    log('item-thrown', { playerId: pid, targetId: e.id, stunMs: THROW_STUN_MS });
    return ok({ targetId: e.id, stunnedUntil: e.stunnedUntil, damage: 0 });
  }

  function runSidestep(pid) {
    if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
    const mine = S.attacks.filter((a) => a.targetId === pid && a.gen === S.stopGeneration && a.kind !== 'hunter-beam'); // the beam is broken by moving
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
      guard: () => (isBusy(pid) ? fail('ALREADY_CHANNELLING', 'already performing a hold or revive') : null),
    });
    if (err) {
      if (['UNKNOWN_ITEM', 'ITEM_NOT_STAGED', 'WRONG_NODE'].includes(err.error.code)) return fail('ITEM_UNAVAILABLE', 'that item is unavailable');
      return err;
    }
    registerNoise(pid);
    log('item-picked-up', { typeId: it.typeId });
    plog('item-picked-up', { playerId: pid, itemId: it.id });
    return ok({ itemId: it.id, typeId: it.typeId });
  }

  function runDrop(pid, p, cmd) {
    const { item: it, err } = kit.dropItem(pid, cmd);
    if (err) return err;
    log('item-dropped', { nodeId: p.nodeId });
    plog('item-dropped', { playerId: pid, itemId: it.id });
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
    if (seats.length === 1) return fail('SOLO_IMPOSSIBLE', `${SOLO_NOTICE}: a different hero must hold the mirror`);
    if (seats.length < MIN_PLAYERS) return fail('NOT_ENOUGH_PLAYERS', `need at least ${MIN_PLAYERS} players`);
    if (!seats.every((p) => p.connected)) return fail('SEATS_NOT_CONNECTED', 'every reserved seat must be connected to begin');
    S.run = { n: seats.length };
    S.hunter = newHunter();
    S.camp = CAMP.createCampaign(DEFINITION_ID, 'PROGRESSIVE', {
      runId: `hunter-${S.opts.roomId}-${S.opts.seed}`,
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
    log('begin', { scenarioId: SCENARIO_ID, players: S.run.n, bossHpMax: BOSS_HP });
    return ok({ phase: phase(), bossHpMax: BOSS_HP, soloRule: SOLO_RULE, soloNotice: null });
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
    const needAct = () => (p.downed ? fail('PLAYER_DOWNED', 'you are down') : (p.frozen ? fail('FROZEN', 'you are frozen: a teammate must thaw you') : null));
    switch (cmd.type) {
      case 'allStop': return doAllStop(pid);
      case 'resume': return kit.resume(pid);
      case 'trackingState': return setTrackingState(pid, cmd.state);
      case 'begin': return runBegin(pid);
      case 'start': return runStart(pid);
      case 'skipBreather': return kit.skipBreather(pid);
      case 'move': { const d = needAct(); return d || runMove(pid, p, cmd); }
      case 'pickupItem': { const d = needAct(); return d || runPickup(pid, cmd); }
      case 'dropItem': { const d = needAct(); return d || runDrop(pid, p, cmd); }
      case 'useItem': { const d = needAct(); return d || runUseItem(pid, p, cmd); }
      case 'strike': { const d = needAct(); return d || runStrike(pid, p, cmd); }
      case 'sidestep': { const d = needAct(); return d || runSidestep(pid); }
      case 'beginMirror': { const d = needAct(); return d || startMirror(pid, p); }
      case 'tagHunter': { const d = needAct(); return d || runTag(pid, p, cmd); }
      case 'beginThaw': { const d = needAct(); return d || startThaw(pid, p, cmd); }
      case 'finishThaw': {
        const d = needAct(); if (d) return d;
        if (ph !== 'R2' && ph !== 'R3') return fail('WRONG_PHASE', 'thawing happens during R2 and R3');
        const noId = needChannelId(pid, cmd); if (noId) return noId;
        const r = requireHold(pid, 'thaw', cmd, '2 seconds of continuous touch required');
        return r.err || completeThaw(pid, r.ch);
      }
      case 'holdAck': { const d = needAct(); return d || needChannelId(pid, cmd) || kit.holdAck(pid, cmd); }
      case 'cancel': return needChannelId(pid, cmd) || kit.cancelCommand(pid, cmd);
      case 'revive': { const d = needAct(); return d || runRevive(pid, p, cmd); }
      case 'cancelRevive': {
        const idx = S.revives.findIndex((r) => r.reviverId === pid);
        if (idx === -1) return fail('NO_ACTIVE_REVIVE', 'no active revive to cancel');
        const [removed] = S.revives.splice(idx, 1);
        log('revive-cancelled', { reviverId: pid, targetId: removed.targetId, reason: 'cancelled-by-player' });
        return ok({ cancelled: true, targetId: removed.targetId });
      }
      case 'reportMotion': { // trusted pose-derived stillness only: one boolean per sample; a client steadyMs total is ignored
        if (typeof cmd.isStill !== 'boolean') return fail('INVALID_COMMAND', 'isStill boolean required');
        return observePose(p, cmd.isStill);
      }
      default:
        return fail('UNKNOWN_COMMAND', `unknown command type ${String(cmd.type)}`);
    }
  }

  // The request ID belongs only in the sender's reply, including errors and replays.
  function dispatch(pid, cmd, real) {
    const result = kit.dispatch(pid, cmd, real);
    return typeof cmd?.commandId === 'string' ? { ...result, commandId: cmd.commandId } : result;
  }

  // ------------------------------------------------------------ roster / connection / seat expiry
  function newSeat() {
    return {
      nodeId: HALL_NODE,
      hp: PLAYER_HP,
      sanity: PLAYER_SANITY,
      downedBy: null,
      frozen: null, // { id, since } while frozen by the beam
      beamImmuneUntil: 0,
      pose: newPose(), // each seat owns its own object
    };
  }

  function afterJoin(id) {
    return { playerId: id, nodeId: HALL_NODE, soloRule: SOLO_RULE };
  }

  // A seat dropped (the kit already flipped `connected`). A HOST drop freezes play: nothing in flight is erased.
  function onSeatDisconnect(p, hostDrop) {
    p.pose = newPose();
    if (hostDrop) return;
    for (const r of S.revives.filter((x) => x.targetId === p.id)) log('revive-cancelled', { reviverId: r.reviverId, targetId: p.id, reason: 'target-disconnected' });
    S.revives = S.revives.filter((r) => r.targetId !== p.id);
    for (const a of S.attacks.slice()) if (a.targetId === p.id) dropAttack(a, 'target-down');
  }

  // Cleanup for ONE expiring seat. Never judges: the kit judges ONCE after the whole batch.
  function releaseSeat(p) {
    const pid = p.id;
    cancelHold(pid, 'seat-expired');
    S.revives = S.revives.filter((r) => r.reviverId !== pid && r.targetId !== pid);
    for (const a of S.attacks.slice()) if (a.targetId === pid) dropAttack(a, 'seat-expired');
    S.noise.delete(pid);
    S.strikeAt.delete(pid);
    S.tagAt.delete(pid);
  }

  function rebuildLobby(plan) {
    S = build({ ...S.opts, startAt: plan.startAt, matchNonce: freshNonce(S.opts.matchNonce, plan.resetN) });
  }

  // ------------------------------------------------------------ snapshot (strict per-viewer privacy)
  function hunterView() {
    const h = S.hunter;
    const mirror = revealedHold();
    const melee = S.attacks.find((a) => a.sourceId === 'hunter');
    return {
      present: h.present,
      revealed: Boolean(mirror),
      revealId: mirror ? mirror.revealId : null,
      nodeId: mirror ? h.nodeId : null, // authorized disclosure only while a valid mirror hold stands
      hp: h.hp,
      maxHp: h.maxHp,
      invulnerable: h.present && phase() !== 'R3',
      pinned: Boolean(S.fall),
      windup: melee ? { kind: melee.kind, targetId: melee.targetId || null, hitInMs: Math.max(0, melee.hitAt - S.vt) } : null,
      recoveries: h.recoveries,
      maxRecoveries: MAX_RECOVERIES,
      fall: S.fall ? {
        remainingMs: Math.max(0, S.fall.endsAt - S.vt),
        strikerId: S.fall.strikerId,
        tags: S.fall.tags,
        tagsRequired: TAGS_REQUIRED,
      } : null,
      practiceTagged: Boolean(S.round && S.round.practiceDone),
      outcome: S.outcome,
    };
  }

  function getSnapshot(pid, opts) {
    const ph = phase();
    const me = pid ? player(pid) : null;
    const myHold = me ? S.holds.get(me.id) || null : null;
    const mirror = mirrorHoldOf();
    const thawers = Array.from(S.holds.values()).filter((c) => c.kind === 'thaw');
    const roles = (id) => ({
      striker: Boolean(S.fall && S.fall.strikerId === id),
      mirror: Boolean(mirror && mirror.playerId === id),
      thawer: thawers.some((c) => c.playerId === id),
    });
    const players = playersSorted().map((p) => ({
      id: p.id, name: p.name, nodeId: p.nodeId, connected: p.connected, downed: p.downed,
      frozen: p.frozen ? { freezeId: p.frozen.id } : null, roles: roles(p.id),
    }));
    const strikeTargets = [];
    if (me && able(me) && PLAY.includes(ph) && !isBusy(me.id)) {
      for (const e of liveHatchlings()) if (hops(me.nodeId, e.nodeId) <= STRIKE_RANGE_HOPS) strikeTargets.push(e.id);
      if (ph === 'R3' && revealedHold() && !S.fall && hops(me.nodeId, S.hunter.nodeId) <= STRIKE_RANGE_HOPS) strikeTargets.push('hunter');
    }
    const floor = {};
    for (const it of itemsSorted()) if (it.state === 'STAGED') floor[it.nodeId] = (floor[it.nodeId] || 0) + 1;
    const seats = S.players.size;
    const snap = {
      type: 'snapshot',
      scenarioId: SCENARIO_ID,
      at: S.vt,
      stopGeneration: S.stopGeneration,
      round: { id: 'HUNTER', scenarioId: SCENARIO_ID, state: ph, complete: TERMINAL.includes(ph) && ph !== 'STOPPED' },
      stop: kit.stopView(),
      you: me ? {
        id: me.id,
        name: me.name,
        nodeId: me.nodeId,
        hp: me.hp,
        sanity: me.sanity,
        downed: me.downed,
        frozen: me.frozen ? { freezeId: me.frozen.id } : null,
        connected: me.connected,
        trackingState: me.trackingState,
        trackingImmune: me.trackingImmune,
        inventory: inventoryOf(me.id),
        nearbyItems: itemsSorted().filter((it) => it.state === 'STAGED' && it.nodeId === me.nodeId).map((it) => it.id),
        strikeTargets,
        strikeReadyInMs: Math.max(0, (S.strikeAt.has(me.id) ? S.strikeAt.get(me.id) : -Infinity) + STRIKE_COOLDOWN_MS - S.vt),
        tagReadyInMs: Math.max(0, (S.tagAt.has(me.id) ? S.tagAt.get(me.id) : -Infinity) + TAG_COOLDOWN_MS - S.vt),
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
        soloRule: SOLO_RULE,
        soloNotice: !S.run && seats <= 1 ? SOLO_NOTICE : null,
        roundDeadlineInMs: S.round ? Math.max(0, S.round.endsAt - S.vt) : null,
        mirrorOpensInMs: S.round && S.round.mirrorOpensAt > S.vt ? S.round.mirrorOpensAt - S.vt : null,
        floorItems: Object.keys(floor).sort(ord).map((nodeId) => ({ nodeId, typeId: THROWABLE_TYPE, count: floor[nodeId] })),
        enemies: liveHatchlings().map((e) => ({ id: e.id, nodeId: e.nodeId, alive: true, stunnedMs: Math.max(0, e.stunnedUntil - S.vt) })),
        mirror: mirror ? { nodeId: MIRROR_NODE, holderId: mirror.playerId, revealId: mirror.revealId } : null,
        hunter: hunterView(),
        attacks: S.attacks.map((a) => ({ id: a.id, kind: a.kind, sourceId: a.sourceId, targetId: a.targetId || null, hitInMs: Math.max(0, a.hitAt - S.vt) })),
        thaws: thawers.map((c) => ({ thawerId: c.playerId, targetId: c.targetId, freezeId: c.freezeId, progressMs: Math.min(THAW_HOLD_MS, S.vt - c.startedAt), durationMs: THAW_HOLD_MS })),
        revives: S.revives.map((r) => ({ reviverId: r.reviverId, targetId: r.targetId, remainingMs: Math.max(0, r.completeAt - S.vt) })),
        breather: ph.startsWith('BREATHER') ? { remainingMs: Math.max(0, BREATHER_MS - S.breatherElapsed) } : null,
        outcome: S.outcome,
      },
    };
    if (opts && opts.director === true) {
      snap.director = {
        hunterNodeId: S.hunter.present ? S.hunter.nodeId : null,
        noise: Array.from(S.noise.entries()).sort((a, b) => ord(a[0], b[0])).map(([id, r]) => ({ id, at: r.at, nodeId: r.nodeId })),
        ping: currentPing(),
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
      hatch: S.hatch,
      hatchN: S.hatchN,
      spawnCursor: S.spawnCursor,
      attacks: S.attacks,
      atkN: S.atkN,
      hunter: S.hunter,
      revealN: S.revealN,
      freezeN: S.freezeN,
      fall: S.fall,
      fallN: S.fallN,
      hitWindow: S.damage.hits,
      strikeAt: Array.from(S.strikeAt.entries()),
      tagAt: Array.from(S.tagAt.entries()),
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
    S.hatch = c.hatch || [];
    S.hatchN = c.hatchN || 0;
    S.spawnCursor = c.spawnCursor || 0;
    S.attacks = c.attacks || [];
    S.atkN = c.atkN || 0;
    S.hunter = Object.assign(newHunter(), c.hunter || {});
    S.revealN = c.revealN || 0;
    S.freezeN = c.freezeN || 0;
    S.fall = c.fall || null;
    S.fallN = c.fallN || 0;
    S.damage.hits = c.hitWindow || [];
    if (S.fall) {
      S.damage.striker = S.fall.strikerId;
      S.damage.suppressedUntil = S.fall.endsAt;
    }
    S.strikeAt = new Map(c.strikeAt || []);
    S.tagAt = new Map(c.tagAt || []);
    S.noise = new Map(c.noise || []);
    S.revives = c.revives || [];
    S.outcome = c.outcome || null;
    return api;
  }

  S = build(options);
  const api = {
    _live: () => S, // haunt-shop.js and haunt-bag.js only
    _drop: dropAttack,
    _free: (p) => Boolean(p.frozen) && ((p.frozen = null), true),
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
  createHunterHaunt,
  createHaunt: createHunterHaunt,
  SCENARIO_ID,
  DEFINITION_ID,
  MIRROR_NODE,
  TAG_NODE,
  HUNTER_SPAWN_NODES,
  SPAWN_CYCLE,
  R3_MIRROR_COLD_MS,
  MIN_PLAYERS,
  TAGS_REQUIRED,
  BOSS_HP,
  SUPPRESS_DAMAGE,
  SUPPRESS_WINDOW_MS,
  SUPPRESSED_DURATION_MS,
  MAX_RECOVERIES,
  RECOVERY_HEAL_FRACTION,
  HUNTER_HIT_DAMAGE,
  HUNTER_STEP_MS,
  HUNTER_MELEE_EVERY_MS,
  HUNTER_MELEE_TELL_MS,
  BEAM_CHECK_EVERY_MS,
  BEAM_LOCK_MS,
  THAW_HOLD_MS,
  THAW_IMMUNITY_MS,
  TAG_COOLDOWN_MS,
  SIDESTEP_WINDOW_MS,
  SIGHT_HOPS,
  HATCHLING_HP,
  HATCHLING_DAMAGE,
  HATCHLING_TELL_MS,
  HATCHLING_STEP_MS,
  HATCHLING_ATTACK_EVERY_MS,
  THROW_STUN_MS,
  REFILL_EVERY_MS,
  R1_HATCHLINGS,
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
  SOLO_RULE,
  SOLO_NOTICE,
  THROWABLE_TYPE,
  EXPOSED_OUTCOME,
  RECOVERED_X3_OUTCOME,
  PARTY_FROZEN_OUTCOME,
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
};
