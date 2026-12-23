'use strict';

/*
 * Scarecrow "Don't look away" (H0-04.dont-look-away), a haunt-kit engine.
 * Spec: C:/haunt-work/wave15/specs/H0-04-scarecrow.md. Tags: LOCKED / OWNER-A = owner; DESIGN DRAFT = tune freely.
 *
 * Someone keeps the camera on the scarecrow so it cannot move. Eyes last 8 s, so the watch is passed on while others cut
 * three knots and pull the straw heart. Gaze is HOST-DERIVED: the only input is reportPose(pid, {position, rotation,
 * trackingState}, serverArrivalMs). There is no client gaze verb, and no pose is ever in a view or log.
 *
 * R1: 3 crows (strike, sidestep). R2: 2 + 2 crows and the scarecrow with one practice knot. R3: three knots, then the heart.
 */

const { buildGraph } = require('./engine.js');
const fixture = require('./fixture.js');
const contract = require('../minotaur-scene/sandbox/contract.cjs');
const CAMP = require('../minotaur-scene/sandbox/content/campaign-lifecycle.cjs');
const { positionsFromLayout } = require('./brain.js');
const { soak, force } = require('./haunt-shop.js');
const {
  createHauntKit, normalizeNonce, freshNonce, floorMs, clone, fail, ok,
  PLAY, MOVING, TERMINAL, PLAYABLE_NODES, BREATHER_MS, DISCONNECT_GRACE_MS, MAX_PLAYERS,
} = require('./haunt-kit.js');

const SCENARIO_ID = 'H0-04.dont-look-away';
const DEFINITION_ID = 'campaign.tribute-is-due.draft'; // the shared infrastructure definition every haunt uses
const WIN_OUTCOME = 'SCARECROW_UNSTUFFED';
const GATE_OUTCOME = 'SCARECROW_AT_GATE_X3';
const PARTY_WIPED_OUTCOME = 'PARTY_WIPED';
const INSUFFICIENT_ROSTER_OUTCOME = 'INSUFFICIENT_ROSTER';
const ROUND_TIME_UP_OUTCOME = 'ROUND_TIME_UP';

const MIN_PLAYERS = 1;
const PATH = ['mouth', 'spine', 'hall-fork', 'hall']; // start -> field gate
const CROW_SPAWNS = ['corner-a', 'corner-b', 'spine'];

// ---- gaze: calibration knobs for the two-real-phone test (DESIGN DRAFT). Angles are HALF-angles, horizontal.
const GAZE_TAKE_HALF_ANGLE_DEG = 25;
const GAZE_KEEP_HALF_ANGLE_DEG = 32;
const GAZE_NEAR_HALF_ANGLE_DEG = 60;
const GAZE_NEAR_M = 0.75;
const GAZE_SKIP_ANGLE_M = 0.30;
const GAZE_MAX_PITCH_Y = 0.7; // |forward.y| above this = floor or ceiling
const GAZE_FLOOR_OK_M = 1.5; // closer than this, aiming down at its feet counts (positions are at floor height)
const GAZE_STALE_MS = 1500; // must exceed the phone's 1000 ms still heartbeat
const GAZE_MAX_HOPS = 1;

const EYE_LIMIT_MS = 8000; // OWNER-A
const EYE_REST_MS = 4000;
const EYE_TAKE_COST_MS = 1000;
const CREAK_MS = 1500; // OWNER-A warning
const ROOT_GRACE_MS = 8000; // round start (R2 and R3)
const ROOT_GATE_MS = 5000;
const ROOT_THAW_MS = 3000;
const SOLO_WATCH_FOR_ROOT_MS = 4000;
const SOLO_ROOT_MS = 6000;
const CUT_MS = 4000; // OWNER-A
const PULL_MS_SOLO = 4000;
const PULL_MS_PARTY = 5000;
const CUT_CAP_MS = 20000;
const PULL_CAP_MS = 8000;
const HOLD_COOLDOWN_MS = 3000;
// Pacing knobs by party size at begin (DESIGN DRAFT, tuned with engine bots; see the pacing table in the spec).
const KNOT_LOCK_MS = [24000, 24000, 31000]; // [solo, duo, 3+]
const SHRIEK_BLIND_MS = [1400, 1400, 4400]; // under CREAK_MS a phone held on target cancels the shriek's creak
const HOP_GAP_MS = [1000, 6000, 1500]; // hop impact to the next creak
const KEEP_CREDIT = [false, true, false]; // duo only: a knot or the heart stays frayed when its hold is broken off
const CROWD_EYES = 3; // R3: two may stare (Watcher and backup); a third pair of eyes makes it lash out
const CROWD_LASH_MS = [7500, 5000]; // [3-5 seats, 6+]: summed time with CROWD_EYES or more, then one lash
const bySize = (table, n) => table[n <= 1 ? 0 : n === 2 ? 1 : 2];
const KNOTS_R2 = 1;
const KNOTS_R3 = 3;
const GATE_LIMIT = 3; // OWNER-A
const SCYTHE_DAMAGE = 20; // LOCKED
const CROW_DAMAGE = 10; // LOCKED
const CROW_HEALTH = 20; // LOCKED
const CROW_TELL_MS = 1500;
const CROW_STAGGER_MS = 700;
const CROW_PECK_EVERY_MS = 6000;
const CROW_FIRST_MS = 2000; // R1 / R2 spawn to first dive tell
const VOLLEY_FIRST_MS = 8000;
const VOLLEY_EVERY_MS = 12000;
const VOLLEY_EVERY_SOLO_MS = 16000;
const R1_CROWS = 3;
const R2_WAVES = 2;
const R2_CROWS_PER_WAVE = 2;
const volleySize = (n) => Math.max(1, Math.min(3, n - 2));
const SIDESTEP_WINDOW_MS = 500;
const STRIKE_DAMAGE = 20; // LOCKED
const PUNCH_DAMAGE = 10; // LOCKED
const STRIKE_COOLDOWN_MS = 1000;
const BOSS_HP_PARTY = 200; // LOCKED (progress bar only)
const BOSS_HP_SOLO = 100; // LOCKED
const PLAYER_HP = 100;
const REVIVE_MS = 3000; // LOCKED
const REVIVE_HP = 50; // LOCKED
const TRACKING_IMMUNITY_DELAY_MS = 2500;
const ROUND_LIMIT_MS = 300000;
const R3_LIMIT_SOLO_MS = 360000;

const CUT_KIND = 'scarecrow-cut';
const PULL_KIND = 'scarecrow-pull';
const NO_COOLDOWN_REASONS = ['all-stop', 'host-disconnected', 'host-expired'];
const cmpStr = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

const finiteTuple = (v, n) => Array.isArray(v) && v.length === n && v.every(Number.isFinite);

// Camera forward (local -Z) of q = (x, y, z, w) in the room frame; null for anything that is not a sane unit quaternion.
function forwardOf(q) {
  if (!finiteTuple(q, 4)) return null;
  const len = Math.hypot(q[0], q[1], q[2], q[3]);
  if (!(len >= 0.9 && len <= 1.1)) return null;
  const x = q[0] / len;
  const y = q[1] / len;
  const z = q[2] / len;
  const w = q[3] / len;
  return [-2 * (x * z + w * y), -2 * (y * z - w * x), -(1 - 2 * (x * x + y * y))];
}

// Is a phone at `pos` looking along `fwd` aimed at `target`? `halfAngleDeg` is the far-range cone.
function aimedAt(pos, fwd, target, halfAngleDeg) {
  const dx = target[0] - pos[0];
  const dz = target[2] - pos[2];
  const d = Math.hypot(dx, dz);
  if (fwd[1] > GAZE_MAX_PITCH_Y || (fwd[1] < -GAZE_MAX_PITCH_Y && d >= GAZE_FLOOR_OK_M)) return false;
  if (d < GAZE_SKIP_ANGLE_M) return true;
  const flat = Math.hypot(fwd[0], fwd[2]);
  const cos = Math.max(-1, Math.min(1, (fwd[0] * dx + fwd[2] * dz) / (flat * d)));
  const limit = d < GAZE_NEAR_M ? GAZE_NEAR_HALF_ANGLE_DEG : halfAngleDeg;
  return Math.acos(cos) * 180 / Math.PI <= limit + 1e-9;
}

// Has the camera itself turned out of the keep angle since the eyes gave out? A gap in the poses, a wiped pose or the
// scarecrow leaving the cone is not a look away.
const turnedAway = (f, from) => !from || f[0] * from[0] + f[1] * from[1] + f[2] * from[2] <= Math.cos(GAZE_KEEP_HALF_ANGLE_DEG * Math.PI / 180);

function createScarecrowHaunt(options = {}) {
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
      judgeUnsettled: () => judgeGate(),
      checkProgress,
      validateChannels,
      cancelChannels: cancelChannelExtras,
      cancelPlayerChannels: cancelRevivesBy,
      isChannelling: (pid) => S.revives.some((r) => r.reviverId === pid),
      onHoldCancelled,
      onAllStop: () => freeze(),
      onResume: () => thaw(true),
      onPhaseEnter: (ph) => beginRound(ph),
      onConnectionChanged,
      onRosterReconciled: (ctx) => { if (ctx.hostResumed) thaw(false); },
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
    phase, activeLogicalPhase, isPlay, log, player, playersSorted,
    isBusy, newHold, holdResult, cancelHold,
    advanceTo, doAllStop, forceAllStop, addPlayer, setConnected, setTrackingState, expireSeats, getLog, getRecentLog,
  } = kit;

  // ------------------------------------------------------------ build / state
  const seatDefaults = () => ({
    nodeId: 'hall', hp: PLAYER_HP, strikeAt: null, holdCdUntil: null,
    gaze: null, gazeReady: false, eye: 0, blinded: false, mustLookAway: false, blindFwd: null, stareMs: 0, offAt: 0, onSince: null,
  });
  const freshScare = () => ({
    nodeId: 'mouth', watch: null, rootUntil: 0, nextCreakAt: 0, shriekUntil: 0, knotUnlockAt: 0, knots: 0, gates: 0, attempt: 1, frayMs: 0, crowd: false, crowdMs: 0,
  });
  const freshRound = () => ({ wave: 0, nextVolleyAt: null, peckN: 0, lastPecked: null });

  function build(opts) {
    const layout = contract.layouts.find((l) => l.roomId === opts.roomId);
    if (!layout) throw new TypeError(`unknown room ${opts.roomId}`);
    const seed = (Number.isInteger(opts.seed) ? opts.seed : 0) >>> 0;
    const matchNonce = opts.matchNonce !== undefined ? normalizeNonce(opts.matchNonce) : 0;
    const startAt = Number.isFinite(opts.startAt) ? Math.floor(opts.startAt) : 0;
    const trackingImmunityDelayMs = floorMs(opts.trackingImmunityDelayMs, TRACKING_IMMUNITY_DELAY_MS);
    const pauseOnHostDisconnect = opts.pauseOnHostDisconnect !== false;
    const positions = Object.assign(positionsFromLayout(layout), clone(opts.positions || {}));
    const savedOpts = { roomId: opts.roomId, seed, matchNonce, startAt, pauseOnHostDisconnect, trackingImmunityDelayMs, positions };
    const { graph: nodes } = fixture.config();
    const st = {
      opts: savedOpts,
      layout,
      graph: buildGraph(nodes),
      positions,
      real: startAt,
      lastReal: startAt,
      vt: 0,
      host: null,
      players: new Map(),
      items: new Map(), // no portable item in this haunt
      camp: null,
      preStopCamp: null,
      N: 0,
      scare: freshScare(),
      crows: [],
      crowSerial: 0,
      attacks: [],
      atkN: 0,
      rd: freshRound(),
      boss: { hp: BOSS_HP_PARTY, maxHp: BOSS_HP_PARTY, outcome: null, completedAt: null, unstuffed: false },
      revives: [],
      roundDeadlineAt: null,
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
  const solo = () => S.N === 1;
  const isAble = (p) => Boolean(p) && p.connected && !p.downed && p.trackingState === 'tracking';
  const isDamageable = (p) => Boolean(p) && p.connected && !p.downed && !p.trackingImmune;
  const anyTracking = () => playersSorted().some(isAble);
  const canAct = () => kit.canScheduleActions() && anyTracking();
  const scarecrowOn = () => ['R2', 'R3'].includes(activeLogicalPhase()) && !S.boss.unstuffed;
  const knotsNeeded = () => (activeLogicalPhase() === 'R2' ? KNOTS_R2 : KNOTS_R3);
  const attemptId = () => `attempt-${S.scare.attempt}`;
  const pullMs = () => (solo() ? PULL_MS_SOLO : PULL_MS_PARTY);
  const durationOf = (kind) => (kind === CUT_KIND ? CUT_MS : pullMs());
  const capOf = (kind) => (kind === CUT_KIND ? CUT_CAP_MS : PULL_CAP_MS);
  const rooted = () => S.vt < S.scare.rootUntil;
  const rootFor = (ms) => { S.scare.rootUntil = Math.max(S.scare.rootUntil, S.vt + ms); };
  const holdsOrdered = () => kit.holdEntriesByPriority().map(([, ch]) => ch);
  const unsettledBefore = (dt) => playersSorted().some((p) => !p.connected && (p.goneMs || 0) - dt >= DISCONNECT_GRACE_MS);
  const nextNode = () => PATH[PATH.indexOf(S.scare.nodeId) + 1];
  const scythe = () => S.attacks.find((a) => a.kind === 'scythe') || null;
  const crowdLashMs = () => CROWD_LASH_MS[S.N <= 5 ? 0 : 1];

  function distMap(src) {
    const d = new Map([[src, 0]]);
    const q = [src];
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
  const hops = (a, b) => { const v = distMap(a).get(b); return v === undefined ? Infinity : v; };

  // ------------------------------------------------------------ gaze and the watch
  function onTarget(p, halfAngle) {
    const g = p.gaze;
    if (!g || p.trackingState !== 'tracking' || S.vt - g.at > GAZE_STALE_MS) return false;
    if (hops(p.nodeId, S.scare.nodeId) > GAZE_MAX_HOPS) return false;
    const target = S.positions[S.scare.nodeId];
    return finiteTuple(target, 3) && aimedAt(g.pos, g.fwd, target, halfAngle);
  }
  const qualifies = (p) => isAble(p) && !isBusy(p.id) && !p.blinded && !p.mustLookAway && S.vt >= S.scare.shriekUntil
    && onTarget(p, GAZE_TAKE_HALF_ANGLE_DEG);

  const isHolder = (p) => Boolean(S.scare.watch) && S.scare.watch.pid === p.id;
  function eyeOf(p) {
    const w = S.scare.watch;
    if (w && w.pid === p.id) return Math.min(EYE_LIMIT_MS, w.base + Math.max(EYE_TAKE_COST_MS, S.vt - w.since));
    return S.vt - p.offAt >= EYE_REST_MS ? 0 : p.eye;
  }

  // The one exit for the watch. `mayRoot`: the solo rooting rule applies (not for hop, shriek or a safety freeze).
  function releaseWatch(mayRoot) {
    S.scare.crowd = false; // resolveWatch counts the eyes again
    const w = S.scare.watch;
    if (!w) return;
    const p = player(w.pid);
    if (p) {
      p.eye = eyeOf(p);
      p.offAt = S.vt;
      p.stareMs += S.vt - w.since; // watched since the camera last really turned: a rest without a turn is not a rest
      if (p.gaze) p.blindFwd = p.gaze.fwd;
      if (p.eye >= EYE_LIMIT_MS) p.blinded = true;
      if (p.blinded || p.stareMs >= EYE_LIMIT_MS) p.mustLookAway = true;
      p.onSince = null;
    }
    S.scare.watch = null;
    if (mayRoot && solo() && S.vt - w.since >= SOLO_WATCH_FOR_ROOT_MS) rootFor(SOLO_ROOT_MS);
  }

  function resolveWatch() {
    for (const p of playersSorted()) {
      if (!isHolder(p) && (p.eye > 0 || p.blinded) && S.vt - p.offAt >= EYE_REST_MS) { p.eye = 0; p.blinded = false; }
    }
    if (!isPlay() || !scarecrowOn()) { releaseWatch(false); return; }
    // A blinded seat must really turn its camera once: a propped phone cannot be an eternal Watcher.
    for (const p of playersSorted()) if (p.gaze && turnedAway(p.gaze.fwd, p.blindFwd)) { p.mustLookAway = false; p.stareMs = 0; }
    const w = S.scare.watch;
    if (w) {
      const h = player(w.pid);
      if (!isAble(h) || isBusy(h.id) || !onTarget(h, GAZE_KEEP_HALF_ANGLE_DEG) || eyeOf(h) >= EYE_LIMIT_MS || S.vt < S.scare.shriekUntil) releaseWatch(true);
    }
    for (const p of playersSorted()) {
      if (qualifies(p)) { if (p.onSince === null) p.onSince = S.vt; } else if (!isHolder(p)) p.onSince = null;
    }
    pickWatcher();
    S.scare.crowd = activeLogicalPhase() === 'R3' && playersSorted().filter((p) => isHolder(p) || qualifies(p)).length >= CROWD_EYES;
  }

  function pickWatcher() {
    if (S.scare.watch) return;
    const waiting = playersSorted().filter(qualifies).sort((a, b) => (a.onSince - b.onSince) || cmpStr(a.id, b.id));
    for (const p of waiting) {
      S.scare.watch = { pid: p.id, since: S.vt, base: p.eye };
      p.blindFwd = p.gaze.fwd;
      if (p.eye + EYE_TAKE_COST_MS >= EYE_LIMIT_MS) { releaseWatch(false); continue; } // taking it blinds this seat at once
      log('watch-taken', { playerId: p.id });
      return;
    }
  }

  // ------------------------------------------------------------ reportPose (host only; never throws, never a command)
  function reportPose(pid, sample, real) {
    if (Number.isFinite(real)) advanceTo(real);
    const p = player(pid);
    if (!p) return fail('UNKNOWN_PLAYER', 'unknown player');
    if (!p.connected) return fail('NOT_CONNECTED', 'player is not connected');
    if (S.stopped || S.hostPaused || !S.camp) return ok({ accepted: false, gazeReady: p.gazeReady });
    const s = sample && typeof sample === 'object' ? sample : {};
    const fwd = s.trackingState === 'tracking' && p.trackingState === 'tracking' ? forwardOf(s.rotation) : null;
    const good = Boolean(fwd) && finiteTuple(s.position, 3);
    // The newest sample wins: a bad one replaces a good one, so it can never be watched on old data.
    p.gaze = good ? { pos: s.position.slice(), fwd, at: S.vt } : null;
    if (good) p.gazeReady = true;
    react();
    return ok({ accepted: good, gazeReady: p.gazeReady });
  }

  // ------------------------------------------------------------ the scarecrow
  function dropAttack(a, reason) {
    const i = S.attacks.indexOf(a);
    if (i === -1) return;
    S.attacks.splice(i, 1);
    log('attack-cancelled', { id: a.id, kind: a.kind, reason });
  }

  function endObjectiveHolds(reason) {
    for (const ch of holdsOrdered()) if (ch.kind === CUT_KIND || ch.kind === PULL_KIND) cancelHold(ch.playerId, reason);
  }

  // The one "something changed" pass. Idempotent at one instant, so it is safe after every command, pose and clock step.
  function react() {
    if (!isPlay() || S.hostPaused) return;
    resolveWatch();
    const tell = scythe();
    if (tell && S.scare.watch) dropAttack(tell, 'watched');
    if (!canAct()) return;
    if (scarecrowOn() && !S.scare.watch && !rooted() && !scythe() && S.vt >= S.scare.nextCreakAt) {
      const a = {
        id: `atk-${++S.atkN}`, kind: 'scythe', nodeIds: [S.scare.nodeId, nextNode()], startedAt: S.vt, hitAt: S.vt + CREAK_MS,
        gen: S.stopGeneration, evaded: [],
      };
      S.attacks.push(a);
      log('creak', { id: a.id, toNodeId: a.nodeIds[1], hitInMs: CREAK_MS });
    }
    if (S.scare.crowdMs >= crowdLashMs()) { // too many eyes: a room tell that watching cannot cancel
      S.scare.crowdMs = 0;
      const near = PLAYABLE_NODES.filter((id) => hops(id, S.scare.nodeId) <= 1);
      const a = { id: `atk-${++S.atkN}`, kind: 'lash', nodeIds: near, startedAt: S.vt, hitAt: S.vt + CREAK_MS, gen: S.stopGeneration, evaded: [] };
      S.attacks.push(a);
      log('lash', { id: a.id, hitInMs: CREAK_MS });
    }
    if (activeLogicalPhase() === 'R3' && S.rd.nextVolleyAt !== null && S.vt >= S.rd.nextVolleyAt) {
      const every = solo() ? VOLLEY_EVERY_SOLO_MS : VOLLEY_EVERY_MS;
      while (S.rd.nextVolleyAt <= S.vt) S.rd.nextVolleyAt += every; // a missed volley is never caught up
      spawnCrows(volleySize(S.N) - S.crows.length, 0);
    }
    for (const c of S.crows) if (S.vt >= c.nextDiveAt && !S.attacks.some((a) => a.crowId === c.id)) startDive(c);
  }

  function scytheHits(a) {
    for (const p of playersSorted()) {
      if (!a.nodeIds.includes(p.nodeId) || a.evaded.includes(p.id) || !isDamageable(p)) continue;
      const ch = S.holds.get(p.id);
      if (ch && ch.kind === PULL_KIND) continue; // the committed channel is immune
      damage(p.id, SCYTHE_DAMAGE, 'scythe');
    }
  }

  function hop(a) {
    scytheHits(a);
    endObjectiveHolds('target-left');
    S.scare.attempt += 1;
    const to = a.nodeIds[1];
    S.scare.nextCreakAt = S.vt + bySize(HOP_GAP_MS, S.N);
    if (to !== PATH[PATH.length - 1]) {
      S.scare.nodeId = to;
      log('scarecrow-hopped', { nodeId: to });
      return;
    }
    if (activeLogicalPhase() === 'R3') S.scare.gates += 1;
    S.scare.nodeId = PATH[0];
    rootFor(ROOT_GATE_MS);
    log('scarecrow-at-gate', { gates: S.scare.gates });
  }

  // ------------------------------------------------------------ crows
  function spawnCrows(count, firstDelay) {
    for (let i = 0; i < count; i += 1) {
      S.crowSerial += 1;
      const c = {
        id: `crow-${S.crowSerial}`, health: CROW_HEALTH, nodeId: CROW_SPAWNS[(S.crowSerial - 1) % CROW_SPAWNS.length],
        targetId: null, nextDiveAt: S.vt + firstDelay + i * CROW_STAGGER_MS,
      };
      S.crows.push(c);
      log('crow-spawned', { enemyId: c.id, nodeId: c.nodeId });
    }
  }
  const crowNode = (c) => { const t = c.targetId ? player(c.targetId) : null; return t ? t.nodeId : c.nodeId; };

  // Dives go for the Watcher; with none, rotate the PUBLIC roster (connected, up), never the same one twice running.
  // A seat that is not tracking still gets the tell, but it is harmless: skipping it would show the others who lost tracking.
  function startDive(c) {
    let t = S.scare.watch ? player(S.scare.watch.pid) : null;
    if (!t) {
      const up = playersSorted().filter((p) => p.connected && !p.downed);
      if (!up.length) return;
      const pool = up.length > 1 ? up.filter((p) => p.id !== S.rd.lastPecked) : up;
      t = pool[S.rd.peckN % pool.length];
      S.rd.peckN += 1;
    }
    S.rd.lastPecked = t.id;
    c.targetId = t.id;
    c.nextDiveAt = S.vt + CROW_PECK_EVERY_MS;
    S.attacks.push({ id: `atk-${++S.atkN}`, kind: 'dive', crowId: c.id, targetId: t.id, startedAt: S.vt, hitAt: S.vt + CROW_TELL_MS, gen: S.stopGeneration, harmless: !isAble(t) });
    log('attack-started', { id: `atk-${S.atkN}`, creatureId: c.id, targetId: t.id, hitInMs: CROW_TELL_MS });
  }

  function resolveDueAttacks() {
    for (const a of S.attacks.slice().sort((x, y) => (x.hitAt - y.hitAt) || cmpStr(x.id, y.id))) {
      if (!S.attacks.includes(a) || S.vt < a.hitAt) continue;
      S.attacks.splice(S.attacks.indexOf(a), 1);
      if (a.gen !== S.stopGeneration) continue;
      if (a.kind === 'lash') { scytheHits(a); continue; }
      if (a.kind === 'scythe') {
        if (!S.scare.watch) hop(a);
        continue;
      }
      const t = player(a.targetId);
      const ch = t ? S.holds.get(t.id) : null;
      const hit = !a.harmless && isDamageable(t) && !(ch && ch.kind === PULL_KIND);
      log('attack-resolved', { id: a.id, creatureId: a.crowId, targetId: a.targetId, outcome: hit ? 'hit' : 'missed' });
      if (hit) damage(t.id, CROW_DAMAGE, 'crow');
      if (!PLAY.includes(phase())) return;
    }
  }

  // ------------------------------------------------------------ damage / revive
  // Damage cancels no hold (RULING); only going down does.
  function damage(pid, amount, source) {
    const p = player(pid);
    if (!p || p.downed) return;
    p.hp = Math.max(0, p.hp - soak(p, amount));
    log('hit', { playerId: pid, source });
    cancelRevivesBy(pid, 'bearer-damaged');
    if (p.hp === 0) kit.down(p.id, { source });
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
  function completeRevives() {
    const due = S.revives.filter((r) => S.vt >= r.completeAt)
      .sort((x, y) => cmpStr(x.reviverId, y.reviverId) || cmpStr(x.targetId, y.targetId));
    if (!due.length) return;
    S.revives = S.revives.filter((r) => !due.includes(r));
    for (const r of due) if (reviveValid(r)) kit.revive(r.targetId, { by: r.reviverId });
  }

  // ------------------------------------------------------------ holds
  function onHoldCancelled(ch, pid, reason) {
    const p = player(pid);
    if (p && !NO_COOLDOWN_REASONS.includes(reason) && kit.rosterStatus().settled) p.holdCdUntil = S.vt + HOLD_COOLDOWN_MS;
  }
  const cooldownMs = (p) => (p.holdCdUntil === null ? 0 : Math.max(0, p.holdCdUntil - S.vt));

  // Credit for the interval just elapsed, judged on the state that held across it.
  function bankCredit(dt) {
    if (dt <= 0 || !isPlay() || unsettledBefore(dt)) return;
    if (!S.scare.watch && !(solo() && S.scare.rootUntil > S.vt - dt)) return;
    for (const ch of S.holds.values()) {
      ch.credit = Math.min(durationOf(ch.kind), ch.credit + dt);
      if (bySize(KEEP_CREDIT, S.N)) S.scare.frayMs = Math.max(S.scare.frayMs, ch.credit);
    }
  }

  function cancelChannelExtras(reason) {
    for (const r of S.revives.slice().sort((x, y) => cmpStr(x.reviverId, y.reviverId))) {
      log('revive-cancelled', { reviverId: r.reviverId, targetId: r.targetId, reason: reason || 'channels-cancelled' });
    }
    S.revives = [];
    if (!NO_COOLDOWN_REASONS.includes(reason)) S.attacks = [];
  }

  function validateChannels() {
    if (!S.camp) return;
    for (const ch of holdsOrdered()) {
      const p = player(ch.playerId);
      const good = isAble(p) && isPlay() && scarecrowOn() && p.nodeId === ch.nodeId && ch.nodeId === S.scare.nodeId;
      if (!good) cancelHold(ch.playerId, 'invalidated');
    }
    S.revives = S.revives.filter((r) => {
      const good = reviveValid(r);
      if (!good) log('revive-cancelled', { reviverId: r.reviverId, targetId: r.targetId, reason: 'invalidated' });
      return good;
    });
    if (isPlay() && !S.hostPaused) resolveWatch();
  }

  // ------------------------------------------------------------ safety freeze (ALL-STOP, host loss)
  // The watch is cleared (eye time kept) and every pose forgotten; open tells stay. On thaw an open creak or lash is told
  // again in full (after ALL-STOP the crow dives too); with no creak open the scarecrow is rooted so phones can re-aim.
  function freeze() {
    releaseWatch(false);
    for (const p of playersSorted()) { p.gaze = null; p.onSince = null; }
  }
  function thaw(stopped) {
    const again = stopped ? S.attacks : S.attacks.filter((a) => a.kind !== 'dive');
    kit.retelegraph(again, (a) => {
      if (a.kind === 'dive') return CROW_TELL_MS;
      const ms = a.retold ? a.hitAt - S.vt : CREAK_MS; // one full re-tell per attack, or a blip in every creak would stop every hop
      a.retold = true;
      return ms;
    });
    if (!scythe()) rootFor(ROOT_THAW_MS);
  }

  // ------------------------------------------------------------ judgement / terminal
  function failRun(outcome) {
    const ph = phase();
    if (!PLAY.includes(ph)) return;
    S.boss.outcome = outcome;
    S.boss.completedAt = S.vt;
    S.camp = CAMP.failCampaign(S.camp, S.rep.fail[ph], { failed: true, reason: outcome }, S.real);
    S.roundDeadlineAt = null;
    kit.cancelAllHolds('failed');
    cancelChannelExtras('failed');
    releaseWatch(false);
    log('failed', { outcome });
  }
  function judgeGate() { if (S.scare.gates >= GATE_LIMIT) failRun(GATE_OUTCOME); }
  function judgeRun(ph, roster) {
    if (!roster.living) failRun(PARTY_WIPED_OUTCOME);
    else if (S.N > 1 && roster.size < 2) failRun(INSUFFICIENT_ROSTER_OUTCOME);
    else judgeGate();
  }

  // ------------------------------------------------------------ rounds
  function beginRound(ph) {
    S.roundDeadlineAt = S.vt + (ph === 'R3' && solo() ? R3_LIMIT_SOLO_MS : ROUND_LIMIT_MS);
    S.rd = freshRound();
    S.scare = { ...freshScare(), attempt: S.scare.attempt + 1 }; // ids never repeat: a late command stays stale
    S.crows = [];
    S.attacks = [];
    // Virtual time stands still in PREP and breathers, so an old pose would look fresh: forget them all.
    for (const p of playersSorted()) {
      Object.assign(p, { strikeAt: null, holdCdUntil: null, gaze: null, eye: 0, blinded: false, mustLookAway: false, blindFwd: null, stareMs: 0, offAt: S.vt, onSince: null });
    }
    if (ph === 'R1') spawnCrows(R1_CROWS, CROW_FIRST_MS);
    else {
      S.scare.rootUntil = S.vt + ROOT_GRACE_MS;
      if (ph === 'R2') { S.rd.wave = 1; spawnCrows(R2_CROWS_PER_WAVE, CROW_FIRST_MS); }
      else S.rd.nextVolleyAt = S.vt + VOLLEY_FIRST_MS;
    }
  }

  function reportClear(round) {
    S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep[`R${round}`], { complete: true }, S.real);
    S.breatherElapsed = 0;
    kit.cancelAllHolds('round-cleared');
    cancelChannelExtras('round-cleared');
    releaseWatch(false);
    S.crows = [];
    S.roundDeadlineAt = null;
    for (const p of playersSorted()) { p.hp = PLAYER_HP; p.downed = false; p.strikeAt = null; p.holdCdUntil = null; }
    log('round-cleared', { round });
  }

  function checkProgress() {
    if (!kit.canScheduleActions()) return;
    const ph = phase();
    if (ph === 'R1') {
      if (!S.crows.length) { reportClear(1); return; }
    } else if (ph === 'R2') {
      if (S.rd.wave === 1 && !S.crows.length) { S.rd.wave = 2; spawnCrows(R2_CROWS_PER_WAVE, CROW_FIRST_MS); }
      if (S.rd.wave === 2 && !S.crows.length && S.scare.knots >= KNOTS_R2) { reportClear(2); return; }
    } else if (ph === 'R3' && S.boss.unstuffed) {
      S.boss.outcome = WIN_OUTCOME;
      S.boss.completedAt = S.vt;
      S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep.R3, { complete: true }, S.real);
      S.camp = CAMP.finishDebrief(S.camp, S.real);
      S.roundDeadlineAt = null;
      kit.cancelAllHolds('complete');
      cancelChannelExtras('complete');
      releaseWatch(false);
      log('complete', { outcome: WIN_OUTCOME });
      return;
    }
    react();
  }

  // ------------------------------------------------------------ clock
  function activateDueTrackingImmunities() {
    for (const p of playersSorted()) {
      if (p.trackingState !== 'tracking' && !p.trackingImmune && p.trackingLostAtVt !== null
          && S.vt - p.trackingLostAtVt >= S.trackingImmunityDelayMs) {
        p.trackingImmune = true;
        log('tracking-immunity-active', { playerId: p.id });
      }
    }
  }

  // While a seat is past grace but not expired, every objective deadline slides: scarecrow, crows, eyes and hold caps freeze.
  function slideFrozenTimers(dt) {
    if (dt <= 0 || !unsettledBefore(dt)) return;
    const sc = S.scare;
    for (const k of ['rootUntil', 'nextCreakAt', 'shriekUntil', 'knotUnlockAt']) if (sc[k] > S.vt - dt) sc[k] += dt;
    if (sc.watch) sc.watch.since += dt;
    for (const p of S.players.values()) p.offAt += dt;
    for (const c of S.crows) c.nextDiveAt += dt;
    for (const a of S.attacks) { a.startedAt += dt; a.hitAt += dt; }
    for (const ch of S.holds.values()) ch.startedAt += dt;
    if (S.rd.nextVolleyAt !== null) S.rd.nextVolleyAt += dt;
  }

  function advancePlayStep(dt) {
    kit.stepClock(dt);
    bankCredit(dt);
    if (S.scare.crowd && dt > 0 && !unsettledBefore(dt)) S.scare.crowdMs += dt;
    // While nobody can track, the knot countdown waits too: covering every camera must not run it down.
    if (dt > 0 && !unsettledBefore(dt) && !anyTracking() && S.scare.knotUnlockAt > S.vt - dt) S.scare.knotUnlockAt += dt;
    slideFrozenTimers(dt);
    if (!PLAY.includes(phase())) return;
    if (S.roundDeadlineAt !== null && S.vt >= S.roundDeadlineAt) { failRun(ROUND_TIME_UP_OUTCOME); return; }
    kit.expireHolds();
    for (const ch of holdsOrdered()) if (S.vt >= ch.startedAt + capOf(ch.kind)) cancelHold(ch.playerId, 'hold-cap');
    kit.batch(() => {
      activateDueTrackingImmunities();
      if (kit.canScheduleActions()) resolveWatch(); // expiries and rest first: they can stop a hop due this same millisecond
      resolveDueAttacks();
      completeRevives();
    });
  }

  function timers({ edge, future }) {
    for (const p of S.players.values()) {
      if (p.trackingState !== 'tracking' && !p.trackingImmune && p.trackingLostAtVt !== null) edge(p.trackingLostAtVt + S.trackingImmunityDelayMs);
    }
    if (S.roundDeadlineAt !== null) edge(S.roundDeadlineAt);
    for (const rv of S.revives) edge(rv.completeAt);
    if (!kit.rosterStatus().settled) return; // objective timers are frozen
    const action = canAct() ? edge : future;
    const sc = S.scare;
    for (const a of S.attacks) edge(a.hitAt);
    for (const ch of S.holds.values()) edge(ch.startedAt + capOf(ch.kind));
    if (sc.watch) edge(sc.watch.since + EYE_LIMIT_MS - sc.watch.base);
    for (const p of S.players.values()) {
      if (p.gaze) future(p.gaze.at + GAZE_STALE_MS + 1);
      future(p.offAt + EYE_REST_MS);
    }
    if (sc.crowd) action(S.vt + Math.max(0, crowdLashMs() - sc.crowdMs));
    future(sc.shriekUntil);
    future(sc.rootUntil);
    future(sc.nextCreakAt);
    for (const c of S.crows) action(c.nextDiveAt);
    if (S.rd.nextVolleyAt !== null) action(S.rd.nextVolleyAt);
  }

  // ------------------------------------------------------------ roster / connection / seats
  function afterJoin(id) {
    S.boss.maxHp = S.players.size <= 1 ? BOSS_HP_SOLO : BOSS_HP_PARTY;
    S.boss.hp = S.boss.maxHp;
    const alone = S.players.size === 1;
    return { playerId: id, nodeId: 'hall', soloNotice: alone ? 'solo: hard' : null };
  }

  function onConnectionChanged({ player: p, connected, hostDrop, wasHost }) {
    p.gaze = null;
    p.onSince = null;
    if (hostDrop) { kit.cancelAllHolds('host-disconnected'); freeze(); return; }
    if (connected) { if (wasHost && S.hostPaused) thaw(false); return; }
    S.revives = S.revives.filter((r) => r.targetId !== p.id); // open tells stay: a blip is never a dodge
  }

  function onSeatStateChanged(p, info) {
    if (info.change === 'down') log('downed', { playerId: p.id, source: info.source });
    else if (info.change === 'revive') { p.hp = REVIVE_HP; log('revived', { playerId: p.id, by: info.by }); }
    else if (p.trackingState !== 'tracking') {
      // The host also calls setTrackingState('tracking') on every good sample: that must not clear anything.
      p.gaze = null;
      p.onSince = null;
      if (info.lost) {
        log('tracking-lost', { playerId: p.id });
        if (S.trackingImmunityDelayMs === 0) activateDueTrackingImmunities();
      }
    }
  }

  function releaseSeat(p) {
    cancelHold(p.id, 'seat-expired');
    cancelRevivesBy(p.id, 'seat-expired');
    S.revives = S.revives.filter((r) => r.targetId !== p.id);
    if (S.scare.watch && S.scare.watch.pid === p.id) S.scare.watch = null;
    S.attacks = S.attacks.filter((a) => a.targetId !== p.id);
    for (const c of S.crows) if (c.targetId === p.id) c.targetId = null;
  }

  // ------------------------------------------------------------ commands
  const gazeReadyIds = () => playersSorted().filter((p) => p.gazeReady).map((p) => p.id);

  function beginObjective(pid, p, cmd, kind) {
    const ph = phase();
    if (p.downed) return fail('PLAYER_DOWNED', 'you are down');
    if (ph !== 'R3' && !(ph === 'R2' && kind === CUT_KIND)) return fail('WRONG_PHASE', 'not now');
    if (cmd.attemptId !== attemptId()) return fail('STALE_ATTEMPT', 'the scarecrow has moved on');
    if (p.nodeId !== S.scare.nodeId) return fail('WRONG_NODE', `the scarecrow is at ${S.scare.nodeId}`);
    if (kind === CUT_KIND && S.scare.knots >= knotsNeeded()) return fail('KNOTS_DONE', 'every knot is cut');
    if (kind === PULL_KIND && S.scare.knots < KNOTS_R3) return fail('KNOTS_REMAIN', 'cut every knot first');
    if (ph === 'R3' && S.vt < S.scare.knotUnlockAt) return fail('KNOT_LOCKED', `unlocks in ${S.scare.knotUnlockAt - S.vt} ms`);
    if (cooldownMs(p) > 0) return fail('COOLDOWN', `wait ${cooldownMs(p)} ms`);
    if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
    if (!kit.rosterStatus().settled) return fail('ROSTER_UNSETTLED', 'wait for disconnected seats to be reconciled');
    const { ch, err } = newHold(pid, kind, p.nodeId, durationOf(kind));
    if (err) return err;
    ch.credit = bySize(KEEP_CREDIT, S.N) ? Math.min(S.scare.frayMs, durationOf(kind)) : 0;
    log(kind === CUT_KIND ? 'cut-started' : 'pull-started', { playerId: pid, attemptId: attemptId() });
    return ok(holdResult(ch, { attemptId: attemptId(), durationMs: durationOf(kind) }));
  }

  function finishObjective(pid, p, cmd, kind) {
    const ph = phase();
    if (p.downed) return fail('PLAYER_DOWNED', 'you are down');
    if (ph !== 'R3' && !(ph === 'R2' && kind === CUT_KIND)) return fail('WRONG_PHASE', 'not now');
    if (cmd.attemptId !== attemptId()) return fail('STALE_ATTEMPT', 'the scarecrow has moved on');
    if (typeof cmd.channelId !== 'string' || !cmd.channelId) return fail('INVALID_COMMAND', 'channelId required');
    const h = kit.requireHold(pid, kind, cmd);
    if (h.err) return h.err;
    if (!kit.rosterStatus().settled) return fail('ROSTER_UNSETTLED', 'wait for disconnected seats to be reconciled');
    if (h.ch.credit < durationOf(kind)) return fail('HOLD_TOO_SHORT', 'it only counts while someone watches');
    S.holds.delete(pid);
    p.holdCdUntil = S.vt + HOLD_COOLDOWN_MS;
    S.boss.hp = Math.max(0, S.boss.hp - (ph === 'R3' ? S.boss.maxHp / (KNOTS_R3 + 1) : 0));
    if (kind === PULL_KIND) {
      S.boss.unstuffed = true;
      releaseWatch(false);
      return ok({ completed: true, outcome: WIN_OUTCOME });
    }
    S.scare.knots += 1;
    S.scare.frayMs = 0;
    S.scare.attempt += 1;
    endObjectiveHolds('knot-cut');
    log('knot-cut', { playerId: pid, knots: S.scare.knots });
    if (ph === 'R3') { // the shriek: every root ends and every eye shuts
      releaseWatch(false);
      S.scare.rootUntil = 0;
      S.scare.shriekUntil = S.vt + bySize(SHRIEK_BLIND_MS, S.N);
      S.scare.knotUnlockAt = S.vt + bySize(KNOT_LOCK_MS, S.N);
      log('shriek', { blindMs: bySize(SHRIEK_BLIND_MS, S.N), unlockInMs: bySize(KNOT_LOCK_MS, S.N) });
    }
    return ok({ knots: S.scare.knots });
  }

  function runCommand(pid, cmd) {
    const p = player(pid);
    const ph = phase();
    const isHost = pid === S.host;
    const needAct = () => (p.downed ? fail('PLAYER_DOWNED', 'you are down') : null);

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
        if (!PLAYABLE_NODES.every((id) => finiteTuple(S.positions[id], 3))) return fail('INVALID_LAYOUT', 'every playable node needs a position');
        S.N = n;
        S.boss.maxHp = n === 1 ? BOSS_HP_SOLO : BOSS_HP_PARTY;
        S.boss.hp = S.boss.maxHp;
        for (const x of playersSorted()) { x.gaze = null; x.gazeReady = false; }
        S.camp = CAMP.createCampaign(DEFINITION_ID, 'PROGRESSIVE', {
          runId: `scarecrow-${S.opts.roomId}-${S.opts.seed}`,
          hostActorId: S.host,
          layoutId: S.opts.roomId,
          partyAtStart: playersSorted().map((x) => x.id),
          seed: S.opts.seed,
          now: S.real,
        });
        log('begin', { scenarioId: SCENARIO_ID, players: n, bossHpMax: S.boss.maxHp });
        return ok({ phase: phase(), bossHpMax: S.boss.maxHp, soloNotice: n === 1 ? 'solo: hard' : null, roundLimitMs: ROUND_LIMIT_MS });
      }
      case 'start': {
        if (!isHost) return fail('NOT_HOST', 'only the host can start the haunt');
        if (ph !== 'PREP') return fail('WRONG_PHASE', `cannot start from ${ph}`);
        if (!playersSorted().every((x) => x.connected)) return fail('SEATS_NOT_CONNECTED', 'every reserved seat must be connected to start');
        const need = Math.min(2, S.N);
        const ready = gazeReadyIds().length;
        if (ready < need) {
          return fail('NO_GAZE_POSE', `${need} phone(s) must report a camera direction before the start, ${ready} ready: aim the phone at the room with tracking on`);
        }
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
        if (!target) return fail('UNKNOWN_NODE', 'that node does not exist');
        if (target.forbidden) return fail('FORBIDDEN_NODE', `${target.id} is not playable`);
        if (!S.graph.get(p.nodeId).connections.includes(target.id)) return fail('NOT_ADJACENT', `${target.id} is not connected to ${p.nodeId}`);
        cancelHold(pid, 'bearer-moved');
        cancelRevivesBy(pid, 'bearer-moved');
        p.nodeId = target.id;
        log('player-moved', { playerId: pid, nodeId: target.id });
        return ok({ nodeId: target.id });
      }
      case 'pickupItem':
      case 'dropItem': {
        const guard = () => needAct() || (isBusy(pid) ? fail('ALREADY_CHANNELLING', 'already performing a hold or revive') : null);
        const res = cmd.type === 'pickupItem' ? kit.pickupItem(pid, cmd, { guard }) : kit.dropItem(pid, cmd, { guard });
        if (res.err && !['UNKNOWN_ITEM', 'ITEM_NOT_CARRIED'].includes(res.err.error.code)) return res.err;
        return fail('ITEM_UNAVAILABLE', 'that item is not available here');
      }
      case 'beginCut': return beginObjective(pid, p, cmd, CUT_KIND);
      case 'beginPull': return beginObjective(pid, p, cmd, PULL_KIND);
      case 'finishCut': return finishObjective(pid, p, cmd, CUT_KIND);
      case 'finishPull': return finishObjective(pid, p, cmd, PULL_KIND);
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
        const aimed = S.attacks.filter((a) => a.gen === S.stopGeneration
          && (a.kind === 'dive' ? a.targetId === pid : a.nodeIds.includes(p.nodeId) && !a.evaded.includes(pid)));
        if (!aimed.length) return fail('NO_CHARGE', 'no attack is aimed at you');
        const close = aimed.filter((a) => a.hitAt - S.vt <= SIDESTEP_WINDOW_MS);
        if (!close.length) return fail('TOO_EARLY', 'sidestep in the last 500 ms before the hit');
        for (const a of close) {
          if (a.kind === 'dive') dropAttack(a, 'sidestepped');
          else a.evaded.push(pid); // a room tell stays open for everyone else
        }
        return ok({ evaded: close.length });
      }
      case 'strike': {
        const d = needAct(); if (d) return d;
        if (!PLAY.includes(ph)) return fail('WRONG_PHASE', 'strike during a round');
        if (typeof cmd.targetId !== 'string' || !cmd.targetId.trim()) return fail('INVALID_COMMAND', 'targetId required');
        if (cmd.weapon !== undefined && cmd.weapon !== 'sword' && cmd.weapon !== 'punch') return fail('INVALID_COMMAND', 'weapon must be sword or punch');
        if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
        if (p.strikeAt !== null && S.vt - p.strikeAt < STRIKE_COOLDOWN_MS) return fail('COOLDOWN', 'strike is cooling down');
        const tid = cmd.targetId.trim();
        if (tid === 'scarecrow') return fail('BOSS_IMMUNE', 'straw does not care: cut the knots');
        const c = S.crows.find((x) => x.id === tid);
        if (!c) return fail('NOT_FOUND', 'that target is not here');
        if (hops(p.nodeId, crowNode(c)) > 1) return fail('OUT_OF_RANGE', 'too far from the crow');
        p.strikeAt = S.vt;
        const dmg = force(S, cmd.weapon === 'punch' ? PUNCH_DAMAGE : STRIKE_DAMAGE);
        c.health = Math.max(0, c.health - dmg);
        const dead = c.health === 0;
        log('enemy-struck', { playerId: pid, targetId: c.id, dead });
        if (dead) {
          S.crows.splice(S.crows.indexOf(c), 1);
          for (const a of S.attacks.filter((x) => x.crowId === c.id)) dropAttack(a, 'enemy-dead');
        }
        return ok({ targetId: c.id, damage: dmg, remainingHealth: c.health, dead });
      }
      case 'revive': {
        const d = needAct(); if (d) return d;
        if (!PLAY.includes(ph)) return fail('WRONG_PHASE', 'no revives outside a round');
        if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
        const t = player(cmd.targetId);
        if (!t || t.id === pid || !t.downed) return fail('NOT_DOWNED', 'target is not down');
        if (!t.connected) return fail('NOT_CONNECTED', 'target player is not connected');
        if (hops(p.nodeId, t.nodeId) > 1) return fail('WRONG_NODE', 'reach the downed player first');
        S.revives.push({ reviverId: pid, targetId: t.id, completeAt: S.vt + REVIVE_MS });
        log('revive-started', { reviverId: pid, targetId: t.id });
        return ok({ completeAt: S.vt + REVIVE_MS });
      }
      case 'cancelRevive': {
        const i = S.revives.findIndex((x) => x.reviverId === pid);
        if (i === -1) return fail('NO_ACTIVE_REVIVE', 'no active revive to cancel');
        const [r] = S.revives.splice(i, 1);
        log('revive-cancelled', { reviverId: pid, targetId: r.targetId, reason: 'cancelled-by-player' });
        return ok({ cancelled: true, targetId: r.targetId });
      }
      default:
        return fail('UNKNOWN_COMMAND', 'unknown command type');
    }
  }

  function dispatch(pid, cmd, real) {
    const result = kit.dispatch(pid, cmd, real);
    return typeof cmd?.commandId === 'string' ? { ...result, commandId: cmd.commandId } : result;
  }

  // ------------------------------------------------------------ snapshot (no hidden information; never a pose)
  function getSnapshot(pid) {
    const ph = phase();
    const me = pid ? player(pid) : null;
    const sc = S.scare;
    const on = scarecrowOn();
    const myHold = me ? S.holds.get(me.id) || null : null;
    let hold = null;
    if (myHold) {
      hold = kit.holdView(myHold);
      hold.creditMs = myHold.credit; // credit, not wall time, finishes a cut or pull
      hold.remainingMs = durationOf(myHold.kind) - myHold.credit;
      hold.completeAt = S.vt + hold.remainingMs;
    }
    const attacks = S.attacks.map((a) => {
      if (a.kind === 'dive') return { id: a.id, kind: a.kind, creatureId: a.crowId, targetId: a.targetId, hitInMs: Math.max(0, a.hitAt - S.vt) };
      const v = { id: a.id, kind: a.kind, creatureId: 'scarecrow', nodeIds: a.nodeIds.slice(), hitInMs: Math.max(0, a.hitAt - S.vt), evaded: a.evaded.slice() };
      // Only in the seat's own view, so the host's physical-sidestep check works unchanged.
      if (me && !me.downed && a.nodeIds.includes(me.nodeId) && !a.evaded.includes(me.id)) v.targetId = me.id;
      return v;
    });
    const strikeTargets = me && !me.downed && PLAY.includes(ph) ? S.crows.filter((c) => hops(me.nodeId, crowNode(c)) <= 1).map((c) => c.id) : [];
    const w = sc.watch;
    return {
      type: 'snapshot',
      scenarioId: SCENARIO_ID,
      at: S.vt,
      stopGeneration: S.stopGeneration,
      round: { id: 'SCARECROW', scenarioId: SCENARIO_ID, state: ph, complete: TERMINAL.includes(ph) && ph !== 'STOPPED' },
      stop: kit.stopView(),
      you: me ? {
        id: me.id, name: me.name, nodeId: me.nodeId, hp: me.hp, downed: me.downed, connected: me.connected,
        trackingState: me.trackingState, trackingImmune: me.trackingImmune, inventory: [], nearbyItems: [],
        eyeMs: eyeOf(me), eyeLimitMs: EYE_LIMIT_MS, blinded: me.blinded && !(S.vt - me.offAt >= EYE_REST_MS),
        lookAway: me.mustLookAway,
        restRemainingMs: w && w.pid === me.id ? EYE_REST_MS : eyeOf(me) > 0 ? Math.max(0, EYE_REST_MS - (S.vt - me.offAt)) : 0,
        onTarget: on && onTarget(me, isHolder(me) ? GAZE_KEEP_HALF_ANGLE_DEG : GAZE_TAKE_HALF_ANGLE_DEG),
        watching: isHolder(me), gazeReady: me.gazeReady, hold, holdReadyInMs: cooldownMs(me),
      } : null,
      players: playersSorted().map((p) => ({
        id: p.id, name: p.name, nodeId: p.nodeId, connected: p.connected, downed: p.downed,
        roles: [isHolder(p) ? 'watcher' : null, S.holds.has(p.id) ? (S.holds.get(p.id).kind === CUT_KIND ? 'cutting' : 'pulling') : null].filter(Boolean),
      })),
      nodes: Array.from(S.graph.values()).map((n) => ({
        id: n.id, label: n.label, tags: n.tags.slice(), forbidden: n.forbidden, connections: n.connections.slice(),
      })),
      creature: { species: 'scarecrow', nodeId: sc.nodeId, frozen: !on || Boolean(w) || rooted() },
      haunt: {
        scenarioId: SCENARIO_ID,
        phase: ph,
        host: S.host,
        hostPaused: S.hostPaused,
        pauseReason: S.hostPaused ? 'host-disconnected' : null,
        minPlayers: MIN_PLAYERS,
        soloNotice: (S.camp ? S.N : S.players.size) === 1 ? 'solo: hard' : null,
        round: {
          limitMs: activeLogicalPhase() === 'R3' && solo() ? R3_LIMIT_SOLO_MS : ROUND_LIMIT_MS,
          remainingMs: S.roundDeadlineAt === null ? null : Math.max(0, S.roundDeadlineAt - S.vt),
        },
        gazeReadyIds: gazeReadyIds(),
        gazeNeeded: Math.min(2, S.camp ? S.N : S.players.size),
        scarecrow: {
          present: on,
          nodeId: sc.nodeId,
          watched: Boolean(w),
          watcherId: w ? w.pid : null,
          eyeLeftMs: w ? EYE_LIMIT_MS - eyeOf(player(w.pid)) : null, // public: the team has to call the backup in time
          crowded: sc.crowd, // too many eyes
          lashInMs: Math.max(0, crowdLashMs() - sc.crowdMs),
          rootedMs: Math.max(0, sc.rootUntil - S.vt),
          shriekMs: Math.max(0, sc.shriekUntil - S.vt),
          attemptId: attemptId(),
          knots: sc.knots,
          knotsNeeded: knotsNeeded(),
          frayedMs: sc.frayMs,
          knotLockMs: Math.max(0, sc.knotUnlockAt - S.vt),
          gates: sc.gates,
          gateLimit: GATE_LIMIT,
          hp: S.boss.hp,
          maxHp: S.boss.maxHp,
          cutMs: CUT_MS,
          pullMs: pullMs(),
          outcome: S.boss.outcome,
        },
        breather: ph.startsWith('BREATHER') ? { remainingMs: Math.max(0, BREATHER_MS - S.breatherElapsed) } : null,
        wave: activeLogicalPhase() === 'R2' ? { index: S.rd.wave, total: R2_WAVES } : null,
        enemies: S.crows.map((c) => ({ id: c.id, kind: 'crow', nodeId: crowNode(c), health: c.health, alive: true })),
        strikeTargets,
        attacks,
        holds: holdsOrdered().map((ch) => ({ playerId: ch.playerId, kind: ch.kind, creditMs: ch.credit, durationMs: durationOf(ch.kind) })),
        revives: S.revives.map((x) => ({ reviverId: x.reviverId, targetId: x.targetId, remainingMs: Math.max(0, x.completeAt - S.vt) })),
      },
    };
  }

  // ------------------------------------------------------------ checkpoint / restore (server-private: it holds poses)
  const OWN = ['N', 'scare', 'crows', 'crowSerial', 'attacks', 'atkN', 'rd', 'boss', 'revives', 'roundDeadlineAt'];
  function checkpoint() {
    const own = {};
    for (const k of OWN) own[k] = S[k];
    return clone(Object.assign({ v: 1, scenarioId: SCENARIO_ID, opts: S.opts }, kit.checkpointCore(), own));
  }
  function restore(cp, realNow) {
    const c = clone(typeof cp === 'string' ? JSON.parse(cp) : cp);
    S = build(c.opts);
    kit.restoreCore(c, seatDefaults, realNow);
    for (const k of OWN) S[k] = c[k];
    S.scare = { ...freshScare(), ...S.scare }; // fields an older checkpoint lacks
    kit.expireHolds();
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
    reportPose,
    setPositions: (pos) => {
      if (pos && typeof pos === 'object') {
        Object.assign(S.positions, clone(pos));
        S.opts.positions = S.positions;
      }
    },
    dispatch,
    command: dispatch,
    forceAllStop,
    expireSeat: (pid, real) => expireSeats([pid], real),
    expireSeats,
    advanceTo,
    getSnapshot,
    snapshot: getSnapshot,
    getDirectorSnapshot: () => getSnapshot(null),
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
  createScarecrowHaunt,
  createHaunt: createScarecrowHaunt,
  forwardOf,
  aimedAt,
  volleySize,
  SCENARIO_ID,
  DEFINITION_ID,
  WIN_OUTCOME,
  GATE_OUTCOME,
  PARTY_WIPED_OUTCOME,
  INSUFFICIENT_ROSTER_OUTCOME,
  ROUND_TIME_UP_OUTCOME,
  MIN_PLAYERS,
  MAX_PLAYERS,
  PLAYABLE_NODES,
  PATH,
  GAZE_TAKE_HALF_ANGLE_DEG,
  GAZE_KEEP_HALF_ANGLE_DEG,
  GAZE_NEAR_HALF_ANGLE_DEG,
  GAZE_NEAR_M,
  GAZE_SKIP_ANGLE_M,
  GAZE_MAX_PITCH_Y,
  GAZE_FLOOR_OK_M,
  GAZE_STALE_MS,
  EYE_LIMIT_MS,
  EYE_REST_MS,
  EYE_TAKE_COST_MS,
  CREAK_MS,
  ROOT_GRACE_MS,
  ROOT_GATE_MS,
  ROOT_THAW_MS,
  SOLO_WATCH_FOR_ROOT_MS,
  SOLO_ROOT_MS,
  CUT_MS,
  PULL_MS_SOLO,
  PULL_MS_PARTY,
  CUT_CAP_MS,
  PULL_CAP_MS,
  HOLD_COOLDOWN_MS,
  KNOT_LOCK_MS,
  SHRIEK_BLIND_MS,
  HOP_GAP_MS,
  KEEP_CREDIT,
  CROWD_EYES,
  CROWD_LASH_MS,
  GATE_LIMIT,
  SCYTHE_DAMAGE,
  CROW_DAMAGE,
  CROW_TELL_MS,
  CROW_PECK_EVERY_MS,
  VOLLEY_EVERY_MS,
  VOLLEY_EVERY_SOLO_MS,
  ROUND_LIMIT_MS,
  R3_LIMIT_SOLO_MS,
  BREATHER_MS,
  DISCONNECT_GRACE_MS,
};
