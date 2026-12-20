'use strict';

/*
 * haunt-kit: the hardened, haunt-independent infrastructure extracted from demon-haunt.js (670bab0) and hardened after the
 * Wave 13 kit review (GPT round 1 + the guardian / flood / brute / sage engine reviews). A new haunt writes only its own
 * mechanics and hands the kit a state object plus a few hooks.
 *
 * Principle: MANDATORY infrastructure lives in the kit and cannot be skipped by a hook. Hooks exist only for haunt mechanics,
 * verdicts, timer contributions and haunt-owned extra channels. The kit owns ordering. Unknown hook names are a TypeError at
 * construction (a renamed hook never silently stops being called).
 *
 * Shape: createHauntKit({ getState, hooks, homeNode?, telemetryCommands?, rosterGate? }) -> plain functions that read/write the
 * haunt's state object `S` (fetched through getState() on every call, so reset()/restore() may replace S). The haunt owns S;
 * the kit only requires these fields on it (everything else is the haunt's business):
 *   real, lastReal, vt, host, players:Map, camp, preStopCamp, holds:Map, holdN, breatherElapsed,
 *   stopped, stopGeneration, stoppedAt, stoppedBy, hostPaused, pauseOnHostDisconnect,
 *   trackingImmunityDelayMs, seen:Map, log:[], privateLog:[]
 * (optional: `items` Map for the inventory helper). The kit adds ONE field of its own, `S.kit` ({phase, interrupted, resets}),
 * created lazily and round-tripped by checkpointCore/restoreCore.
 * Seat fields the KIT initialises for every seat (addPlayer / lobby rebuild; hooks.newPlayer only adds the haunt's own fields):
 *   id, name, connected, downed, goneMs, trackingState, trackingLostAtVt, trackingImmune.
 * Hold fields: id, kind, playerId, itemId, typeId, nodeId, startedAt, completeAt, leaseExpiresAt, holdAcknowledgedAt,
 * stopGeneration.
 *
 * HOOKS (required: timers, playStep, runCommand, judge; everything else is optional):
 *   timers(scan)            CONTRIBUTE deadlines with scan.future(t) / scan.edge(t). The kit scans seat grace + hold leases itself.
 *   playStep(dt)            one deterministic step (call kit.stepClock(dt) first, then kit.expireHolds()).
 *   runCommand(pid, cmd)    the haunt's command switch (the kit has already validated the envelope and checked the replay table).
 *   judge(phase, roster)    the verdict. Reached ONLY through the kit's gate.
 *   checkProgress()         the haunt's objective check (round cleared, boss done ...).
 *   validateChannels(ctx)   re-validate haunt channels; ctx.interrupted lists seats that broke while the host froze play.
 *   cancelChannels(reason) / cancelPlayerChannels(pid, reason)   EXTRA haunt-owned channels only (revives, attacks). The kit
 *                           has already cancelled every kit hold.
 *   deferJudge, holdPriority(ch), isChannelling(pid), onHoldCancelled(ch, pid, reason), onAllStop, onResume (thaw),
 *   afterResume (post-judgement effects), onPhaseEnter(ph), onConnectionChanged(ctx), onConnectionSettled(ctx),
 *   onRosterReconciled(ctx), onSeatStateChanged(p, ctx), releaseSeat(p), rebuildLobby(plan), newPlayer, afterJoin.
 *
 * INVARIANT CHECKLIST (the review checklist for every haunt built on this kit; every line is covered by a test in
 * haunt-kit.test.js and the demon suite proves them end to end). Each line says what the KIT enforces and what the HAUNT must
 * still do.
 *
 *  RNG
 *   [R1] KIT: seeded and deterministic (mulberry32 over mixSeed32(seed, matchNonce)); no Math.random, no wall clock.
 *        HAUNT: derive every random pick from the kit RNG or CAMP.nextRandom; never from player answers (hidden schedules).
 *   [R2] KIT: the host's matchNonce (string or int) is mixed in; a missing nonce is 0 (reproducible).
 *        HAUNT: pass the host CSPRNG matchNonce through build(); a lobby rebuild MUST use K.freshNonce(old, plan.resetN).
 *  CLOCK
 *   [C1] KIT: whole milliseconds only (real time floored; timer deadlines must be whole non-negative numbers or Infinity,
 *        else TypeError in dev / clamped in production). HAUNT: floor its own config ms (floorMs).
 *   [C2] KIT: time never runs backwards (advanceTo(real < lastReal) -> false, nothing changes).
 *   [C3] KIT: event-to-event stepping over ONE scan = the kit's own seat/hold deadlines + the minimum of what hooks.timers
 *        contributes; a step is a finite integer 0 <= step <= remaining, so a hook can neither skip a kit deadline nor
 *        overrun the caller's slice. HAUNT: contribute EVERY private deadline (telegraphs, spawns, private schedules).
 *   [C4] KIT: due-now timers are drained first at the current instant, at most MAX_DRAIN (16) zero-length steps in a row.
 *   [C5] KIT: a non-positive step exits the loop; the clock can never spin.
 *   [C6] KIT: at most MAX_CATCHUP_MS (900000) of real time is simulated per call; the excess is dropped and logged
 *        (`clock-jump-clamped`). Chunked advances under the cap equal one big advance.
 *   [C7] KIT: time left after a phase change keeps flowing into the next phase; campaign timestamps follow the step.
 *   [C8] KIT: a frozen session consumes no virtual time but lastReal still advances. Frozen = stopped, hostPaused, no campaign
 *        OR AN EMPTY ROSTER (K-F: no spawns, refills, casts or damage with zero seats).
 *   [C9] KIT: restoreCore(c, defaults, realNow) REBASES the real clock (K-D): lastReal = realNow, virtual deadlines kept, the
 *        downtime is not simulated. Same-timeline restore (no realNow) stays bit-identical.
 *  PHASES
 *   [P1] KIT: LOBBY -> PREP -> R1 -> BREATHER_1 -> R2 -> BREATHER_2 -> R3 -> COMPLETE | FAILED | STOPPED. phase() reports
 *        STOPPED while latched; activeLogicalPhase() sees through the latch. HAUNT: drive the campaign through CAMP.
 *   [P2] KIT: a breather cannot end with no seats and never spins. Every entry into a play phase (breather end, a command that
 *        reports PREP ready, ...) runs, in order: REGROUP every seat at homeNode (K-L; OPT-IN, default null = positions carry over), hooks.onPhaseEnter,
 *        onRosterReconciled('phase-entry'), the gated judge. So roster loss during a breather is judged on entry, BEFORE any
 *        private timer runs (K-C). HAUNT: set the round up in onPhaseEnter; call kit.syncPhase() from a command if it must
 *        order its own log lines after the entry.
 *   [P3] KIT: skipBreather is host-only and only inside a breather.
 *   [P4] KIT: COMPLETE and FAILED are FINAL (K-E): allStop/forceAllStop/resume answer HAUNT_OVER and the outcome stays.
 *  ALL-STOP
 *   [A1] KIT: allStop latches STOPPED, bumps stopGeneration once, cancels EVERY kit hold (reason all-stop) BEFORE calling
 *        hooks.cancelChannels, and is idempotent. HAUNT: cancel its extra channels and keep attacks/tells re-telegraphable.
 *   [A2] KIT: resume is host-only, only while stopped, keeps the SAME stopGeneration; then thaw (onResume) -> roster
 *        reconcile -> gated judge -> afterResume (offers etc.). HAUNT: thaw state in onResume; never judge there.
 *   [A3] KIT: a hold carries its stopGeneration; a confirmation (requireHold / holdAck) of a stale-generation or lapsed-lease
 *        hold is REFUSED and the hold cancelled, including holds restored from a checkpoint. HAUNT: stamp attacks with
 *        S.stopGeneration and drop stale ones (kit.retelegraph re-issues survivors with the same ids).
 *  SEATS
 *   [S1] KIT: a host disconnect FREEZES play (hostPaused). Non-host interruptions during the freeze are RECORDED at once
 *        (S.kit.interrupted) and delivered exactly once on thaw as ctx.interrupted (K-B). HAUNT: invalidate dependants of
 *        those seats in validateChannels(ctx).
 *   [S2] KIT: reconnect grace: a seat dropped for < DISCONNECT_GRACE_MS (60s virtual) is still living; the boundary is a
 *        scheduled deadline.
 *   [S3] KIT: expireSeats(ids, real) is a BATCH in canonical (sorted) order: release every seat, promote the host once,
 *        reconcile once, judge ONCE against the FINAL roster (judge is suppressed inside the batch), then run the progress
 *        check (K-M). Carried items return to their node automatically. The result never depends on id order or duplicates.
 *   [S4] KIT: return {ok:false, expired:false} when nothing expired, else {ok:true, expired:true, promotedHost, hostResumed,
 *        previousHost?, lobbyReset?}.
 *   [S5] KIT: promotion prefers a connected seat; a disconnected successor keeps the match paused and ALWAYS cancels channels
 *        (host-disconnected), also when it was already paused; nobody left cancels host-expired.
 *   [S6] KIT: setConnected is IDEMPOTENT (K-I): a repeated connect/disconnect changes nothing. Every seat-state mutator
 *        (setConnected, setTrackingState, down, revive) runs the post-change pipeline at once (K-A): cancel the seat's own
 *        channels, validateChannels, onRosterReconciled, gated judge, progress check; kit.batch(fn) runs it once for a group.
 *   [S7] KIT: with seat expiry in PREP the lobby is REBUILT (K-G, fresh nonce, cleared replay cache, empty roster included,
 *        generation kept+1, stop latch reconciled) when hooks.rebuildLobby exists. HAUNT: supply rebuildLobby (build a fresh S).
 *  HOLDS / CHANNELS
 *   [H1] KIT: a hold's 1500 ms lease is renewed ONLY by holdAck, and holdAck refuses a lapsed or stale-generation hold (K-J).
 *   [H2] KIT: one channel per actor: newHold returns {err: ALREADY_CHANNELLING} while isBusy(pid) (a hold or a haunt channel).
 *   [H3] KIT: expiry is batched and totally ordered: priority desc, then playerId, then hold id (no insertion order).
 *   [H4] KIT: cancelHold is the one exit for a hold. PUBLIC log `hold-cancelled {kind, playerId, nodeId, reason}`; the ids
 *        (channelId, itemId) go to the PRIVATE log only. cancel/holdAck/finish answer STALE_CHANNEL on a channelId mismatch.
 *   [H5] KIT: dropping the item that backs a hold cancels the hold. HAUNT: log its own item events.
 *  COMMANDS
 *   [D1] KIT: the envelope is validated before anything runs (object, commandId, integer stopGeneration, known connected
 *        seat, STALE_GENERATION, HOST_PAUSED / STOPPED / TRACKING_LOST allow-lists). Default seats can command (S.kit seats).
 *   [D2] KIT: replay is keyed by the tuple JSON.stringify([pid, commandId]); a replay returns a clone plus replayed:true and
 *        runs nothing. Heartbeat IDs belong to their live hold. Motion, pose and custom telemetry have a separate
 *        per-player replay window, so they can never flush a real command (K-N).
 *   [D3] KIT: after a command the kit syncs the phase, re-validates channels unless hostPaused and re-checks progress unless
 *        stopped/hostPaused.
 *  JUDGEMENT
 *   [J1] KIT: nothing is judged while hostPaused, stopped, outside a play phase, with an empty roster, inside a batch, while
 *        the haunt defers judgement. With cfg.rosterGate, only hooks.judgeUnsettled(ph, roster) may resolve an independent
 *        deadline or scenario loss while a seat is past grace. Roster verdicts and progress wait for the expiry batch.
 *   [J2] KIT: judgement runs after resume, after an expiry batch, after every seat-state change and on every play-phase entry.
 *   [J3] KIT: kit.rosterStatus() -> {size, living, able, unsettled[], settled} is the shared quorum helper.
 *  CHECKPOINTS / SNAPSHOTS / LOGS
 *   [K1] KIT: a checkpoint is SERVER-PRIVATE; checkpointCore returns a DEEP CLONE (never live references).
 *   [K2] KIT: checkpointCore/restoreCore round-trip every kit field; seats are rebuilt in sorted-id order with the saved key
 *        order (defaults only fill what is missing), each seat getting its OWN fresh defaults (no shared mutable objects).
 *   [K3] KIT: public log (log) and private log (plog) are separate arrays; getRecentLog never reads the private one.
 *        HAUNT: classify every field it logs; the kit cannot (P2-12), so each haunt needs public-output privacy tests.
 *   [K4] KIT: stopView/holdView carry no private data. HAUNT: snapshot construction and private-data classification.
 *  HELPERS
 *   [L1] KIT: validateLayout(graph): the playable nodes are EXACTLY hall, hall-fork, tribute-door, spine, corner-a, corner-b,
 *        mouth, none carries a forbidden tag, and they are connected. HAUNT: call it in begin and refuse on failure.
 *   [L2] KIT: pickupItem / dropItem / inventoryOf / releaseCarriedItems share the item rules (phase gating, validated
 *        capacity, item returns to its node on expiry). HAUNT: its own item mechanics and logging.
 *   [L3] KIT: damageWindow (rolling attributed window, exactly-once suppression and recovery) and retelegraph(attacks, tellFor).
 *        HAUNT: scenario mechanics (what suppression does, what an attack is).
 */

const CAMP = require('../minotaur-scene/sandbox/content/campaign-lifecycle.cjs');
const { MAX_SEEN, FORBIDDEN_TAGS } = require('./engine.js');

const HOLD_LEASE_MS = 1500;
const MAX_CATCHUP_MS = 900000;
const MAX_DRAIN = 16; // zero-length steps allowed at one instant (a runaway guard, not an expected path)
const BREATHER_MS = 45000;
const DISCONNECT_GRACE_MS = 60000;
const MAX_PLAYERS = 8;
const HOME_NODE = 'hall';
const PLAYABLE_NODES = ['hall', 'hall-fork', 'tribute-door', 'spine', 'corner-a', 'corner-b', 'mouth'];

const PLAY = ['R1', 'R2', 'R3'];
const MOVING = ['PREP', 'R1', 'BREATHER_1', 'R2', 'BREATHER_2', 'R3'];
const TERMINAL = ['COMPLETE', 'FAILED', 'STOPPED'];
const FINAL = ['COMPLETE', 'FAILED'];
const TRACKING_ALLOWED_CMDS = new Set(['allStop', 'cancel', 'cancelRevive', 'trackingState', 'resume']);
const HOST_PAUSED_ALLOWED_CMDS = new Set(['allStop', 'cancel', 'cancelRevive', 'trackingState']);
const TELEMETRY_CMDS = new Set(['holdAck', 'reportMotion', 'reportPose']);
const VALID_TRACKING_STATES = new Set(['tracking', 'limited', 'lost']);

const clone = (x) => JSON.parse(JSON.stringify(x));
const fail = (code, message) => ({ ok: false, error: { code, message } });
const ok = (extra) => Object.assign({ ok: true }, extra || {});
const byId = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

// ------------------------------------------------------------ seeded RNG
function normalizeNonce(nonce) {
  if (Number.isInteger(nonce)) return nonce | 0;
  if (typeof nonce === 'string' && nonce.length > 0) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < nonce.length; i += 1) {
      h ^= nonce.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return h | 0;
  }
  return 0;
}

function mixSeed32(seed, nonce = 0) {
  let x = ((Number.isInteger(seed) ? seed : 1) ^ Math.imul(normalizeNonce(nonce), 0x9e3779b1)) >>> 0;
  x = (x + 0x9e3779b9) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0;
  return (x ^ (x >>> 16)) >>> 0;
}

function createMulberry32(seed, nonce = 0) {
  let state = mixSeed32(seed, nonce);
  return {
    next() {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = Math.imul(state ^ (state >>> 15), 1 | state);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 0x100000000;
    },
    int(max) {
      if (max <= 1) return 0;
      return Math.floor(this.next() * max);
    },
  };
}

// A lobby rebuild MUST hand the new lobby a fresh matchNonce (an old nonce would replay the old private schedule).
const freshNonce = (oldNonce, resetN) => mixSeed32(normalizeNonce(oldNonce), resetN) | 0;

// ------------------------------------------------------------ clock helpers
// A config ms value is a whole number >= 0, else the fallback: a fractional delay would put a timer boundary between ticks.
const floorMs = (v, fallback) => (Number.isFinite(v) && v >= 0 ? Math.floor(v) : fallback);

const inDev = () => process.env.NODE_ENV !== 'production';

// A timer deadline is a whole non-negative number, or Infinity / undefined / null = "no deadline". Anything else (NaN, negative,
// fractional, a non-number) is a bug in the contributing hook: a TypeError in dev, clamped (ceil, floor 0) in production.
function normDeadline(t) {
  if (t === undefined || t === null || t === Infinity) return null;
  if (typeof t === 'number' && Number.isInteger(t) && t >= 0) return t;
  if (inDev()) throw new TypeError(`haunt-kit: a timer deadline must be a whole non-negative number or Infinity, got ${String(t)}`);
  return typeof t === 'number' && Number.isFinite(t) ? Math.max(0, Math.ceil(t)) : null;
}

// THE deadline scan. One pass over every timer a play step reads:
//   due  = an edge-triggered timer is already at/before NOW (the next play step will consume it);
//   next = the earliest FUTURE instant anything time-driven happens (capped at `limit`).
function createDeadlineScan(vt, limit) {
  let due = false;
  let next = limit;
  const future = (raw) => { const t = normDeadline(raw); if (t !== null && t > vt && t < next) next = t; };
  const edge = (raw) => {
    const t = normDeadline(raw);
    if (t === null) return;
    if (t <= vt) due = true;
    else if (t < next) next = t;
  };
  return { vt, limit, future, edge, result: () => ({ due, next }) };
}

// ------------------------------------------------------------ hooks
const NOOP = () => {};
const DEFAULT_HOOKS = {
  checkProgress: NOOP,
  judgeUnsettled: NOOP,
  validateChannels: NOOP,
  cancelChannels: NOOP,
  cancelPlayerChannels: NOOP,
  deferJudge: () => false,
  holdPriority: () => 0,
  isChannelling: () => false,
  onHoldCancelled: NOOP,
  onAllStop: NOOP,
  onResume: NOOP,
  afterResume: NOOP,
  onPhaseEnter: NOOP,
  onConnectionChanged: NOOP,
  onConnectionSettled: NOOP,
  onRosterReconciled: NOOP,
  onSeatStateChanged: NOOP,
  releaseSeat: NOOP,
  rebuildLobby: null,
  newPlayer: () => ({}),
  afterJoin: () => ({}),
};
const REQUIRED_HOOKS = ['timers', 'playStep', 'runCommand', 'judge'];
const REMOVED_HOOKS = {
  onConnectedFlag: 'onConnectionChanged',
  onDisconnect: 'onConnectionChanged',
  onReconnect: 'onConnectionChanged',
  onReconnected: 'onConnectionSettled',
  syncRoster: 'onRosterReconciled',
  reconcile: 'onRosterReconciled',
  onSeatsRemoved: 'onRosterReconciled',
  afterHostSettled: 'onRosterReconciled',
};

function createHauntKit(cfg) {
  if (!cfg || typeof cfg.getState !== 'function') throw new TypeError('haunt-kit: getState must be a function returning the state object');
  const hooksIn = cfg.hooks || {};
  for (const name of Object.keys(hooksIn)) {
    if (REMOVED_HOOKS[name]) throw new TypeError(`haunt-kit: hooks.${name} was removed; use hooks.${REMOVED_HOOKS[name]}`);
    if (!REQUIRED_HOOKS.includes(name) && !(name in DEFAULT_HOOKS)) throw new TypeError(`haunt-kit: unknown hook ${name}`);
    if (hooksIn[name] !== undefined && typeof hooksIn[name] !== 'function') throw new TypeError(`haunt-kit: hooks.${name} must be a function`);
  }
  const h = Object.assign({}, DEFAULT_HOOKS, hooksIn);
  for (const name of REQUIRED_HOOKS) {
    if (typeof h[name] !== 'function') throw new TypeError(`haunt-kit: hooks.${name} is required`);
  }
  // K-L regroup is OPT-IN (overseer 19 Dec): logical nodes follow the phone's physical position, so a teleport to hall would
  // desync AR localization. Pass homeNode:'hall' only for a scenario that physically gathers the party first.
  const homeNode = cfg.homeNode === undefined ? null : cfg.homeNode;
  const telemetry = new Set([...TELEMETRY_CMDS, ...(Array.isArray(cfg.telemetryCommands) ? cfg.telemetryCommands : [])]);
  const rosterGate = cfg.rosterGate === true; // block roster verdicts while a seat is past grace but not yet expired

  const st = () => {
    const S = cfg.getState();
    if (!S || typeof S !== 'object') throw new TypeError('haunt-kit: getState() must return the state object');
    return S;
  };

  // ---------------------------------------------------------- kit-private state (S.kit, created lazily, round-tripped)
  const logicalPhaseOf = (S) => (S.stopped && S.preStopCamp ? S.preStopCamp.phase : S.camp ? S.camp.phase : 'LOBBY');
  function ks() {
    const S = st();
    if (!S.kit) S.kit = { phase: logicalPhaseOf(S), interrupted: [], resets: 0 };
    return S.kit;
  }

  // ---------------------------------------------------------- phases / logs / seats (read side)
  const phase = () => { const S = st(); return S.stopped ? 'STOPPED' : S.camp ? S.camp.phase : 'LOBBY'; };
  const activeLogicalPhase = () => logicalPhaseOf(st());
  const isPlay = () => { const S = st(); return !S.stopped && !!S.camp && PLAY.includes(S.camp.phase); };
  // Public log: safe to hand to the host (recentEvents). Director-only log: private data (plog).
  // Handle legacy checkpoint events through the same path as new ones. Keep the
  // gameplay result visible, e.g. a cancelled repair, without exposing device state.
  function appendEvent(S, event) {
    if (cfg.privateTracking) {
      if (/^tracking-|^damage-blocked-tracking-loss$/.test(event.type)) {
        S.privateLog.push(event);
        return;
      }
      for (const field of ['cause', 'reason']) {
        if (typeof event[field] === 'string' && event[field].includes('tracking')) {
          event = { ...event, [field]: 'interrupted' };
        }
      }
    }
    S.log.push(event);
  }
  const log = (type, data) => { const S = st(); appendEvent(S, Object.assign({ t: S.vt, phase: phase(), type }, data || {})); };
  const plog = (type, data) => { const S = st(); S.privateLog.push(Object.assign({ t: S.vt, phase: phase(), type }, data || {})); };
  const player = (id) => st().players.get(id) || null;
  const playersSorted = () => Array.from(st().players.values()).sort((a, b) => byId(a.id, b.id));
  const upPlayers = () => playersSorted().filter((p) => p.connected && !p.downed);
  // A seat is "living" while it is not downed and is connected or still inside the reconnect grace window.
  const seatLive = (p) => !p.downed && (p.connected || (p.goneMs || 0) < DISCONNECT_GRACE_MS);
  const livingSeats = () => playersSorted().filter(seatLive);
  const getLog = () => clone(st().log);
  const getRecentLog = (n = 12) => {
    const count = Math.max(0, Math.floor(Number(n) || 0));
    return count === 0 ? [] : clone(st().log.slice(-count));
  };
  const getPrivateLog = () => clone(st().privateLog);

  // The real-time reservation deadline can fall before 60s of play (e.g. a breather froze the play clock).
  // Defer only the step tied with that removal. Earlier steps must still be able to end the run.
  let expiryBatch = null;
  const expiryDue = () => expiryBatch && st().real === expiryBatch.at;
  function rosterStatus() {
    const all = playersSorted();
    const due = expiryDue() ? expiryBatch.ids : null;
    const unsettled = all.filter((p) => !p.connected &&
      ((p.goneMs || 0) >= DISCONNECT_GRACE_MS || (due && due.has(p.id)))).map((p) => p.id);
    return {
      size: all.length,
      living: all.filter(seatLive).length,
      able: all.filter((p) => p.connected && !p.downed).length,
      unsettled,
      settled: unsettled.length === 0,
    };
  }

  // Resolve existing effects on the deadline, but wait for the new roster before creating work or choosing targets.
  const canScheduleActions = () => isPlay() && !st().hostPaused && st().players.size > 0 &&
    (!rosterGate || rosterStatus().settled);

  // ---------------------------------------------------------- judgement gate
  let batchDepth = 0; // >0 while a batch (expiry, revive group ...) is applying: nothing is judged, one pipeline runs at the end
  let pending = null;
  // The ONLY door to hooks.judge. Nothing is judged while the session is frozen; the roster is judged when it lifts.
  function judge() {
    const S = st();
    const ph = phase();
    if (batchDepth > 0 || !PLAY.includes(ph) || S.players.size === 0 || h.deferJudge() || S.hostPaused || S.stopped) return;
    const roster = rosterStatus();
    if (rosterGate && !roster.settled) {
      if (!expiryDue()) h.judgeUnsettled(ph, roster);
      return;
    }
    h.judge(ph, roster);
  }

  function checkProgress(afterCommand = false) {
    const S = st();
    if (S.stopped || S.hostPaused || S.players.size === 0 || batchDepth > 0) return;
    if (rosterGate && !rosterStatus().settled) {
      // A command (e.g. cancelling a third wipe) can cause a loss without changing any seat.
      if (afterCommand) judge();
      return;
    }
    h.checkProgress();
  }

  // The post-change pipeline every roster / seat-state change runs, in this fixed order:
  //   validate channels -> onRosterReconciled -> (between) -> gated judge -> progress check.
  const takeInterrupted = () => {
    const k = ks();
    const ids = Array.from(new Set(k.interrupted)).sort();
    k.interrupted = [];
    return ids;
  };
  function settle(ctxIn, between, o) {
    const S = st();
    const ctx = Object.assign({ interrupted: [] }, ctxIn, { phase: phase() });
    if (batchDepth > 0) {
      pending = pending
        ? Object.assign({}, pending, ctx, { interrupted: Array.from(new Set([...(pending.interrupted || []), ...ctx.interrupted])).sort() })
        : ctx;
      if (between) between();
      return;
    }
    if (!S.hostPaused && S.players.size > 0) h.validateChannels({ interrupted: ctx.interrupted.slice() });
    h.onRosterReconciled(ctx);
    if (between) between();
    judge();
    if (!(o && o.progress === false)) checkProgress();
  }
  // Run `fn` with the pipeline suppressed, then run it ONCE for the whole group (one final gated judgement).
  function batch(fn, ctx) {
    batchDepth += 1;
    let out;
    try {
      out = fn();
    } finally {
      batchDepth -= 1;
    }
    if (batchDepth === 0) {
      const c = pending || ctx || { reason: 'batch' };
      pending = null;
      settle(Object.assign({ reason: 'batch' }, c, ctx || {}));
    }
    return out;
  }

  // ---------------------------------------------------------- holds / channels
  const holdOf = (pid) => st().holds.get(pid) || null;
  const holdByKind = (kind) => Array.from(st().holds.values()).find((c) => c.kind === kind) || null;
  // ONE active channel per actor: a hold and any haunt channel (hooks.isChannelling, e.g. a revive) are the same busy.
  const isBusy = (pid) => st().holds.has(pid) || h.isChannelling(pid);
  const holdNum = (ch) => { const m = /(\d+)$/.exec(String(ch.id)); return m ? Number(m[1]) : 0; };

  // The lease runs from NOW and ONLY holdAck renews it, for every hold kind. A second hold for a busy actor is refused.
  function newHold(pid, kind, nodeId, durationMs, itemId, typeId) {
    const S = st();
    if (isBusy(pid)) return { err: fail('ALREADY_CHANNELLING', 'already performing a hold or revive') };
    const channelId = `hold-${++S.holdN}`;
    const completeAt = S.vt + floorMs(durationMs, 0);
    const ch = {
      id: channelId,
      kind,
      playerId: pid,
      itemId: itemId || null,
      typeId: typeId || null,
      nodeId,
      startedAt: S.vt,
      completeAt,
      leaseExpiresAt: S.vt + HOLD_LEASE_MS,
      holdAcknowledgedAt: S.vt,
      stopGeneration: S.stopGeneration,
    };
    S.holds.set(pid, ch);
    return { ch };
  }

  const holdResult = (ch, extra) => Object.assign({
    channelId: ch.id,
    kind: ch.kind,
    nodeId: ch.nodeId,
    completeAt: ch.completeAt,
    leaseExpiresAt: ch.leaseExpiresAt,
  }, extra || {});

  function cancelHold(pid, reason) {
    const S = st();
    const ch = S.holds.get(pid);
    if (!ch) return false;
    S.holds.delete(pid);
    const why = reason || 'cancelled';
    // Public log: no channel / item ids (they are private identifiers); the Director log keeps the full record.
    log('hold-cancelled', { kind: ch.kind, playerId: pid, nodeId: ch.nodeId, reason: why });
    plog('hold-cancelled', { channelId: ch.id, kind: ch.kind, playerId: pid, itemId: ch.itemId, nodeId: ch.nodeId, reason: why });
    h.onHoldCancelled(ch, pid, why);
    return true;
  }

  // Total order, never insertion order: highest hooks.holdPriority first (e.g. the Caller), then playerId, then hold id.
  const holdEntriesByPriority = () => Array.from(st().holds.entries()).sort((a, b) => {
    const pa = Number(h.holdPriority(a[1])) || 0;
    const pb = Number(h.holdPriority(b[1])) || 0;
    return (pb - pa) || byId(a[0], b[0]) || (holdNum(a[1]) - holdNum(b[1]));
  });

  // Every kit hold, in canonical order (ALL-STOP, host loss, round end ...). The haunt's extra channels are its own business.
  function cancelAllHolds(reason) {
    for (const [pid] of holdEntriesByPriority()) cancelHold(pid, reason || 'channels-cancelled');
  }

  function expireHolds() {
    const S = st();
    for (const [pid, ch] of holdEntriesByPriority()) {
      if (S.holds.get(pid) !== ch) continue; // a dependant's cancellation (onHoldCancelled) may already have removed it
      if (ch.stopGeneration !== S.stopGeneration) cancelHold(pid, 'stop-generation');
      else if (S.vt >= ch.leaseExpiresAt) cancelHold(pid, 'lease-expired');
    }
  }

  // The shared confirmation gate: a stale-generation or lapsed-lease hold is refused AND cancelled (also a restored one).
  function holdGate(pid, ch) {
    const S = st();
    if (ch.stopGeneration !== S.stopGeneration) {
      cancelHold(pid, 'stop-generation');
      return fail('STALE_GENERATION', 'hold belongs to an older stop generation');
    }
    if (S.vt >= ch.leaseExpiresAt) {
      cancelHold(pid, 'lease-expired');
      return fail('NO_ACTIVE_HOLD', 'the hold lease lapsed');
    }
    return null;
  }

  function requireHold(pid, kind, cmd, tooShort) {
    const S = st();
    const ch = S.holds.get(pid);
    if (!ch || ch.kind !== kind) return { err: fail('NO_ACTIVE_HOLD', `no active ${kind} hold`) };
    if (cmd.channelId !== undefined && cmd.channelId !== ch.id) return { err: fail('STALE_CHANNEL', 'confirmation belongs to another hold') };
    const gate = holdGate(pid, ch);
    if (gate) return { err: gate };
    if (tooShort && S.vt < ch.completeAt) return { err: fail('HOLD_TOO_SHORT', tooShort) };
    return { ch };
  }

  // Holds own every accepted heartbeat until they end. Rebuild the lookup lazily after a checkpoint.
  const ackLookups = new WeakMap();
  function holdAck(pid, cmd) {
    const S = st();
    const ch = S.holds.get(pid);
    if (!ch) return fail('NO_ACTIVE_HOLD', 'no active hold to acknowledge');
    if (cmd.channelId !== undefined && cmd.channelId !== ch.id) return fail('STALE_CHANNEL', 'heartbeat belongs to another hold');
    const gate = holdGate(pid, ch);
    if (gate) return gate;
    // Check liveness before returning a replay. A delayed packet for an expired channel can never succeed.
    // The private hold checkpoint carries this window through a restore, separately from pose traffic.
    const renewed = Math.max(ch.leaseExpiresAt, S.vt + HOLD_LEASE_MS);
    if (cmd.commandId) {
      const acks = ch.acks || (ch.acks = []);
      let lookup = ackLookups.get(ch);
      if (!lookup) { lookup = new Map(acks); ackLookups.set(ch, lookup); }
      if (lookup.has(cmd.commandId)) return ok({ acked: true, channelId: ch.id, kind: ch.kind,
        leaseExpiresAt: lookup.get(cmd.commandId), replayed: true });
      acks.push([cmd.commandId, renewed]);
      lookup.set(cmd.commandId, renewed);
    }
    ch.holdAcknowledgedAt = S.vt;
    ch.leaseExpiresAt = renewed;
    return ok({ acked: true, channelId: ch.id, kind: ch.kind, leaseExpiresAt: ch.leaseExpiresAt });
  }

  function cancelCommand(pid, cmd) {
    const S = st();
    const ch = S.holds.get(pid);
    if (!ch) return ok({ cancelled: false, alreadyStopped: S.stopped });
    if (cmd.channelId !== undefined && cmd.channelId !== ch.id) return fail('STALE_CHANNEL', 'cancel belongs to another hold');
    cancelHold(pid, 'cancel');
    return ok({ cancelled: true, channelId: ch.id, kind: ch.kind });
  }

  // One seat's own channels (its hold + the haunt's extras): used when the seat disconnects, loses tracking or goes down.
  function cancelSeatChannels(pid, reason) {
    cancelHold(pid, reason);
    h.cancelPlayerChannels(pid, reason);
  }

  // ---------------------------------------------------------- clock
  // Seat/hold timers every haunt has: reconnect-grace expiry (future-only, level-triggered) and hold lease expiry (edge). The
  // kit ALWAYS scans these itself; a hook can neither skip nor replace them.
  function scanSeatAndHoldTimers(scan) {
    const S = st();
    for (const p of S.players.values()) {
      if (!p.connected) scan.future(S.vt + (DISCONNECT_GRACE_MS - (p.goneMs || 0)));
    }
    for (const c of S.holds.values()) scan.edge(c.leaseExpiresAt);
  }

  // Virtual-time bookkeeping that opens every play step: advance vt, age every dropped seat toward its grace limit.
  function stepClock(dt) {
    const S = st();
    S.vt += dt;
    for (const p of S.players.values()) {
      if (!p.connected) p.goneMs = (p.goneMs || 0) + dt;
    }
  }

  function advanceTo(realIn) {
    const S = st();
    // Whole milliseconds only: a fractional clock input can never leave a sub-ms residue that the step loop cannot consume.
    const real = Number.isFinite(realIn) ? Math.floor(realIn) : realIn;
    if (!Number.isFinite(real) || real < S.lastReal) return false;
    const baseReal = S.lastReal;
    let totalDt = real - baseReal;
    S.lastReal = real;
    S.real = real;
    // Frozen: stopped, host paused, no campaign, no seats at all (K-F), or nothing to do.
    if (S.stopped || S.hostPaused || !S.camp || S.players.size === 0 || totalDt === 0) return true;
    // A phone asleep for days must not stall the host: at most MAX_CATCHUP_MS of real time is simulated per call.
    if (totalDt > MAX_CATCHUP_MS) {
      log('clock-jump-clamped', { requestedMs: totalDt, simulatedMs: MAX_CATCHUP_MS });
      totalDt = MAX_CATCHUP_MS;
    }

    // Time that is left after a phase change keeps flowing into the next phase, so the result never depends on slicing.
    let remaining = totalDt;
    let drained = 0;
    while (remaining > 0 && !S.stopped && !S.hostPaused && S.camp && S.players.size > 0) {
      const ph = S.camp.phase;
      if (ph === 'BREATHER_1' || ph === 'BREATHER_2') {
        const use = Math.min(remaining, BREATHER_MS - S.breatherElapsed);
        S.breatherElapsed += use;
        remaining -= use;
        S.real = baseReal + (totalDt - remaining); // campaign timestamps follow the step, not the end of the caller's slice
        if (S.breatherElapsed >= BREATHER_MS) endBreather('timer');
        if (S.camp.phase === ph) break; // could not leave the breather (no seats): exit, never spin
        continue;
      }
      if (!PLAY.includes(ph)) break;
      // ONE scan: the kit's own seat/hold deadlines + whatever the haunt contributes. The step is the minimum of all of them
      // and can never exceed the caller's slice (limit = vt + remaining).
      const scan = createDeadlineScan(S.vt, S.vt + remaining);
      scanSeatAndHoldTimers(scan);
      const contributed = h.timers(scan);
      if (contributed && typeof contributed === 'object') { // tolerated: a hook may return {due, next} instead of using scan.*
        if (contributed.due === true) scan.edge(S.vt);
        if ('next' in contributed) scan.future(contributed.next);
      }
      const t = scan.result();
      if (t.due && drained < MAX_DRAIN) {
        // Something is already due at this instant (a command made it so, or the previous step did): consume it first.
        drained += 1;
        S.real = baseReal + (totalDt - remaining);
        h.playStep(0);
        continue;
      }
      drained = 0;
      const stepDt = Math.min(t.next, S.vt + remaining) - S.vt;
      if (!(stepDt > 0)) break; // a non-positive step can never make progress: exit, never spin
      S.real = baseReal + (totalDt - remaining) + stepDt;
      h.playStep(stepDt);
      remaining -= stepDt;
    }
    S.real = real;
    return true;
  }

  // ---------------------------------------------------------- phases: round entry, breather, ALL-STOP, resume
  // Every entry into a play phase, however it was caused (breather end, a command that reports PREP ready), runs the same
  // sequence: regroup everyone at the home node (K-L), the haunt's setup (onPhaseEnter), then roster reconcile + gated judge
  // (K-C): a roster lost during a breather is judged on entry, before any private timer can run.
  function enterRound(ph) {
    const S = st();
    if (homeNode) {
      for (const p of S.players.values()) if (p.nodeId !== undefined) p.nodeId = homeNode;
    }
    h.onPhaseEnter(ph);
    settle({ reason: 'phase-entry' }, null, { progress: false });
  }

  function syncPhase() {
    const S = st();
    if (S.stopped) return;
    const k = ks();
    const ph = S.camp ? S.camp.phase : 'LOBBY';
    if (ph === k.phase) return;
    k.phase = ph;
    if (PLAY.includes(ph)) enterRound(ph);
  }

  function endBreather(reason) {
    const S = st();
    if (S.players.size === 0) return;
    S.camp = CAMP.advanceBreather(S.camp, { actorId: S.camp.hostActorId, now: S.real });
    S.breatherElapsed = 0;
    log('breather-ended', { reason: reason || 'timer', nextPhase: S.camp.phase });
    syncPhase();
  }

  function skipBreather(pid) {
    const S = st();
    if (pid !== S.host) return fail('NOT_HOST', 'only the host can skip the breather');
    const ph = phase();
    if (ph !== 'BREATHER_1' && ph !== 'BREATHER_2') return fail('WRONG_PHASE', `no breather active in ${ph}`);
    endBreather('host-skip');
    return ok({ phase: phase() });
  }

  const isFinal = (S) => Boolean(S.camp) && FINAL.includes(S.camp.phase);

  function doAllStop(byId2) {
    const S = st();
    if (S.stopped) return ok({ alreadyStopped: true, stopGeneration: S.stopGeneration });
    if (isFinal(S)) return fail('HAUNT_OVER', `the haunt is ${S.camp.phase}`); // K-E: terminal is final
    S.stopped = true;
    S.stopGeneration += 1;
    S.stoppedAt = S.vt;
    S.stoppedBy = byId2;
    h.onAllStop(byId2); // haunt-private freeze (save the creature brain, hold open offers, ...)
    if (S.camp && !TERMINAL.includes(S.camp.phase)) {
      const campActor = S.camp.partyAtStart.includes(byId2)
        ? byId2
        : (S.host && S.camp.partyAtStart.includes(S.host) ? S.host : S.camp.partyAtStart[0]);
      S.preStopCamp = S.camp;
      S.camp = CAMP.allStop(S.camp, campActor, S.real);
    }
    cancelAllHolds('all-stop'); // mandatory: a pre-stop hold can never be confirmed after resume
    h.cancelChannels('all-stop'); // the haunt's EXTRA channels
    log('all-stop', { by: byId2, stopGeneration: S.stopGeneration });
    return ok({ stopGeneration: S.stopGeneration });
  }

  function forceAllStop(by, real) {
    const S = st();
    if (Number.isFinite(real)) advanceTo(real);
    return doAllStop(String(by || S.host || 'server'));
  }

  function resume(pid) {
    const S = st();
    if (pid !== S.host) return fail('NOT_HOST', 'only the host can resume');
    if (!S.stopped) return fail('NOT_STOPPED', 'not stopped');
    if (isFinal(S)) return fail('HAUNT_OVER', `the haunt is ${S.camp.phase}`);
    S.stopped = false;
    S.stoppedAt = null;
    S.stoppedBy = null;
    if (S.preStopCamp) {
      S.camp = S.preStopCamp;
      S.preStopCamp = null;
    }
    h.onResume(pid); // 1. haunt-private thaw (restore the brain, ...)
    log('resume', { by: pid, stopGeneration: S.stopGeneration });
    // 2. Roster changes made while frozen are reconciled and JUDGED now, before anything is re-shown (same verdict however
    // time was sliced), 3. then the post-judgement effects (offers ...).
    settle({ reason: 'resume' });
    h.afterResume(pid);
    return ok({ stopGeneration: S.stopGeneration });
  }

  // ---------------------------------------------------------- command plumbing
  function envelope(pid, cmd) {
    const S = st();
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

  // Per-player replay accounting (K-N): counts live in a WeakMap keyed by the seen Map, rebuilt lazily from its keys.
  const seenCounts = new WeakMap();
  const seenOwner = (key) => { try { return JSON.parse(key)[0]; } catch (e) { return undefined; } };
  function remember(table, pid, key, result, retired) {
    let counts = seenCounts.get(table);
    if (!counts) {
      counts = new Map();
      for (const k of table.keys()) { const o = seenOwner(k); counts.set(o, (counts.get(o) || 0) + 1); }
      seenCounts.set(table, counts);
    }
    if (!table.has(key)) counts.set(pid, (counts.get(pid) || 0) + 1);
    table.set(key, clone(result));
    if (counts.get(pid) > MAX_SEEN) { // evict THIS player's oldest entry only: another player's retransmit window is never touched
      for (const k of table.keys()) {
        if (seenOwner(k) === pid) {
          // Keep the ID of an applied sample for the rest of this run. Its
          // full reply can age out without ever applying the sample again.
          if (retired && table.get(k)?.ok) retired.add(k);
          table.delete(k);
          counts.set(pid, counts.get(pid) - 1);
          break;
        }
      }
    }
  }

  function dispatch(pid, cmd, real) {
    const S = st();
    if (Number.isFinite(real)) advanceTo(real);
    const bad = envelope(pid, cmd);
    if (bad) return bad;
    let table = S.seen, retired = null;
    if (cmd.type === 'holdAck') table = null; // holdAck checks the channel and its private replay window
    else if (telemetry.has(cmd.type)) {
      const k = ks();
      table = k.samples || (k.samples = new Map());
      retired = k.retiredSamples || (k.retiredSamples = new Set());
    }
    const key = JSON.stringify([pid, cmd.commandId]); // tuple key: ('p2:x','A') can never collide with ('p2','x:A')
    if (table && table.has(key)) return Object.assign({}, clone(table.get(key)), { replayed: true });
    if (retired?.has(key)) return ok({ replayed: true });
    const result = h.runCommand(pid, cmd);
    if (table) remember(table, pid, key, result, retired);
    syncPhase(); // a command that moved the campaign into a play phase gets the same entry sequence as a breather end
    if (!S.hostPaused) h.validateChannels({ interrupted: [] });
    checkProgress(true);
    return result;
  }

  // ---------------------------------------------------------- seats
  const baseSeat = (id, name) => ({
    id,
    name,
    connected: true,
    downed: false,
    goneMs: 0,
    trackingState: 'tracking',
    trackingLostAtVt: null,
    trackingImmune: false,
  });

  function addPlayer(input) {
    const S = st();
    if (S.camp) return fail('HAUNT_STARTED', 'the haunt has begun');
    if (S.players.size >= MAX_PLAYERS) return fail('FULL', 'party is full');
    const id = String((input && input.id) || '').trim();
    if (!id) return fail('INVALID_PLAYER', 'player id required');
    if (S.players.has(id)) return fail('DUPLICATE_PLAYER', `player ${id} already joined`);
    const name = typeof (input && input.name) === 'string' && input.name.trim() ? input.name.trim() : id;
    S.players.set(id, Object.assign(baseSeat(id, name), h.newPlayer(id, name)));
    if (!S.host) S.host = id;
    return ok(h.afterJoin(id));
  }

  // Is the host leaving a running, un-latched campaign? Then play FREEZES instead of continuing without them.
  const hostDropFreezes = (S) => Boolean(S.camp) && S.pauseOnHostDisconnect &&
    !TERMINAL.includes(logicalPhaseOf(S)) && !S.hostPaused;

  // While the host froze play, a non-host seat that breaks is RECORDED; the haunt settles it exactly once on thaw.
  const recordInterruption = (pid) => { const S = st(); if (S.hostPaused && pid !== S.host) ks().interrupted.push(pid); };

  function setConnected(pid, connectedIn, real) {
    const S = st();
    if (Number.isFinite(real)) advanceTo(real);
    const p = player(pid);
    if (!p) return fail('UNKNOWN_PLAYER', `unknown player ${pid}`);
    const connected = !!connectedIn;
    if (p.connected === connected) return ok({ playerId: pid, connected }); // K-I: idempotent, touches nothing
    const wasHost = pid === S.host;
    p.connected = connected;
    // A host drop FREEZES play: a telegraphed attack aimed at the host survives the pause and resolves on resume.
    const hostDrop = !connected && wasHost && hostDropFreezes(S);
    if (connected) {
      p.goneMs = 0;
      p.trackingState = 'tracking';
      p.trackingLostAtVt = null;
      p.trackingImmune = false;
    }
    const ctx = { playerId: pid, connected, wasHost, hostDrop, phase: phase(), player: p };
    h.onConnectionChanged(ctx);
    let interrupted = [];
    if (connected) {
      if (wasHost && S.hostPaused) {
        S.hostPaused = false;
        log('host-resumed', { playerId: pid });
        interrupted = takeInterrupted(); // thaw: the interruptions recorded during the freeze are settled now, once
      }
    } else if (hostDrop) {
      S.hostPaused = true; // host-drop pause freezes play clock, timers, hold leases and breathers
      log('host-paused', { playerId: pid });
    } else {
      recordInterruption(pid);
      cancelSeatChannels(pid, 'disconnected');
    }
    settle({ reason: 'connection', playerId: pid, connected, interrupted }, () => {
      log(connected ? 'reconnected' : 'disconnected', { playerId: pid });
    });
    h.onConnectionSettled(ctx); // post-judgement effects (a whisper for a returning seat ...)
    return ok({ playerId: pid, connected });
  }

  // Tracking is a kit-owned seat field: the kit changes it, cancels the seat's own channels on loss, lets the haunt apply its
  // rules (anti-cheat immunity, logs) in onSeatStateChanged, then runs the post-change pipeline AT ONCE (K-A).
  function setTrackingState(pid, state, real) {
    const S = st();
    if (Number.isFinite(real)) advanceTo(real);
    const p = player(pid);
    if (!p) return fail('UNKNOWN_PLAYER', `unknown player ${pid}`);
    if (!VALID_TRACKING_STATES.has(state)) return fail('INVALID_TRACKING_STATE', `invalid tracking state ${String(state)}`);
    const previous = p.trackingState;
    if (state === 'tracking') {
      p.trackingState = 'tracking';
      p.trackingLostAtVt = null;
      p.trackingImmune = false;
      h.onSeatStateChanged(p, { change: 'tracking', previous, state, recovered: previous !== 'tracking', lost: false });
    } else {
      const lost = previous === 'tracking';
      p.trackingState = state;
      if (lost) {
        p.trackingLostAtVt = S.vt;
        recordInterruption(pid);
        cancelSeatChannels(pid, 'tracking-lost');
      }
      h.onSeatStateChanged(p, { change: 'tracking', previous, state, recovered: false, lost });
    }
    settle({ reason: 'seat-state', change: 'tracking', playerId: pid });
    return ok({ state: p.trackingState, trackingImmune: p.trackingImmune });
  }

  function down(pid, info) {
    const p = player(pid);
    if (!p || p.downed) return false;
    p.downed = true;
    recordInterruption(pid);
    cancelSeatChannels(pid, 'player-downed');
    h.onSeatStateChanged(p, Object.assign({}, info, { change: 'down' }));
    settle({ reason: 'seat-state', change: 'down', playerId: pid });
    return true;
  }

  function revive(pid, info) {
    const p = player(pid);
    if (!p || !p.downed) return false;
    p.downed = false;
    h.onSeatStateChanged(p, Object.assign({}, info, { change: 'revive' }));
    settle({ reason: 'seat-state', change: 'revive', playerId: pid });
    return true;
  }

  // Rebuild the lobby after a PREP seat expiry (K-G): fresh state from the haunt, fresh nonce, cleared replay cache, empty roster
  // allowed, generation kept and bumped (a delayed command from the old lobby is stale), stop latch reconciled.
  function rebuildLobby(old, resetReason) {
    const keep = playersSorted().filter((p) => p.connected).map((p) => ({ id: p.id, name: p.name }));
    const host = keep.some((k) => k.id === old.host) ? old.host : (keep.length ? keep[0].id : null);
    const resetN = ((old.kit && old.kit.resets) || 0) + 1;
    const plan = { keep, host, resetN, startAt: old.lastReal, stopGeneration: old.stopGeneration + 1, reason: resetReason };
    h.rebuildLobby(plan);
    const S = st();
    if (S === old) throw new TypeError('haunt-kit: hooks.rebuildLobby must replace the state object (S = build(...))');
    if (old.opts && S.opts && old.opts.matchNonce !== undefined && S.opts.matchNonce === old.opts.matchNonce) {
      throw new TypeError('haunt-kit: hooks.rebuildLobby must use a fresh matchNonce (K.freshNonce)');
    }
    S.kit = { phase: 'LOBBY', interrupted: [], resets: resetN };
    S.real = old.lastReal;
    S.lastReal = old.lastReal;
    S.camp = null;
    S.preStopCamp = null;
    S.stopped = false;
    S.stoppedAt = null;
    S.stoppedBy = null;
    S.hostPaused = false;
    S.stopGeneration = plan.stopGeneration;
    S.seen = new Map();
    S.holds = new Map();
    S.players = new Map();
    for (const k of keep) {
      const seat = Object.assign(baseSeat(k.id, k.name), h.newPlayer(k.id, k.name));
      // A fresh lobby clears encounter state, but the phone is still in the same room.
      const nodeId = old.players.get(k.id).nodeId;
      if (nodeId !== undefined) seat.nodeId = nodeId;
      S.players.set(k.id, seat);
    }
    S.host = host;
    for (const k of keep) h.afterJoin(k.id);
    log('lobby-reset', { reason: resetReason, players: keep.length });
    return plan;
  }

  // Expire every due seat TOGETHER (canonical sorted order): release them all, promote the host once, reconcile once, judge
  // once against the FINAL roster, then run the progress check (K-M) - all in this one call.
  function expireSeats(playerIds, real) {
    const S0 = st();
    const ids = Array.from(new Set(Array.isArray(playerIds) ? playerIds.map(String) : [])).sort();
    if (Number.isFinite(real)) {
      if (rosterGate && ids.some((id) => player(id)?.connected === false)) {
        expiryBatch = { at: Math.floor(real), ids: new Set(ids) };
      }
      try { advanceTo(real); } finally { expiryBatch = null; }
    }
    const hostBefore = S0.host;
    const wasPrep = typeof hooksIn.rebuildLobby === 'function' && activeLogicalPhase() === 'PREP';
    const removed = [];
    let promotedHost = null;
    let previousHost = null;
    let hostResumed = false;
    let interrupted = [];
    batchDepth += 1; // nothing is judged until the final roster stands
    try {
      for (const pid of ids) {
        const p = player(pid);
        if (!p || p.connected) continue;
        releaseCarriedItems(p); // carried items return to their node (inventory helper)
        h.releaseSeat(p); // haunt cleanup (cancel its channels/attacks, ...); never judges
        S0.players.delete(pid);
        removed.push(pid);
      }
      if (removed.length) {
        const k = ks();
        k.interrupted = k.interrupted.filter((x) => !removed.includes(x));
        if (hostBefore !== null && removed.includes(hostBefore) && S0.host === hostBefore) {
          previousHost = hostBefore;
          const nextConnected = playersSorted().find((x) => x.connected) || null;
          const nextAny = nextConnected || playersSorted()[0] || null;
          S0.host = nextAny ? nextAny.id : null;
          if (S0.host) {
            if (S0.camp && S0.camp.partyAtStart.includes(S0.host)) S0.camp.hostActorId = S0.host;
            if (S0.preStopCamp && S0.preStopCamp.partyAtStart.includes(S0.host)) S0.preStopCamp.hostActorId = S0.host;
            promotedHost = S0.host;
            if (nextConnected) {
              if (S0.hostPaused) {
                S0.hostPaused = false;
                hostResumed = true;
                interrupted = takeInterrupted();
              }
            } else if (S0.pauseOnHostDisconnect && S0.camp && !TERMINAL.includes(S0.camp.phase) && !S0.stopped) {
              S0.hostPaused = true;
              // ALWAYS cancel: the successor is not here, so nothing may keep running on the old host's behalf (also when the
              // match was already paused: its channels survived the freeze).
              cancelAllHolds('host-disconnected');
              h.cancelChannels('host-disconnected');
            }
            log('host-promoted', { previousHost: hostBefore, newHost: S0.host, reason: 'host-seat-expired' });
          } else {
            if (S0.hostPaused) {
              S0.hostPaused = false;
              hostResumed = true;
            }
            cancelAllHolds('host-expired');
            h.cancelChannels('host-expired');
            log('host-expired', { previousHost: hostBefore });
          }
        }
      }
    } finally {
      batchDepth -= 1;
    }
    if (!removed.length) return { ok: false, expired: false };
    const out = { ok: true, expired: true, promotedHost, hostResumed };
    if (previousHost !== null && promotedHost !== null) out.previousHost = previousHost;
    if (wasPrep) {
      const { host } = rebuildLobby(S0, 'prep-seat-expired');
      // A disconnected successor may itself have been released during the rebuild.
      out.promotedHost = host !== hostBefore ? host : null;
      if (out.promotedHost) out.previousHost = hostBefore;
      else delete out.previousHost;
      out.lobbyReset = true;
      return out;
    }
    settle({ reason: 'seats-removed', removed: removed.slice(), promotedHost, hostResumed, interrupted });
    return out;
  }

  // ---------------------------------------------------------- inventory helper (K-K)
  // Convention: S.items is a Map<id, {id, typeId, state:'STAGED'|'CARRIED'|'CONSUMED', nodeId, carriedBy}>. The helper owns the shared
  // rules (phase gating, validated capacity, return-to-node); the haunt owns item meaning, coins and its own log lines.
  const itemsOf = () => { const S = st(); return S.items instanceof Map ? S.items : new Map(); };
  const inventoryOf = (pid) => Array.from(itemsOf().values())
    .filter((it) => it.state === 'CARRIED' && it.carriedBy === pid).map((it) => it.id).sort();

  // opts: { capacity (default unlimited), guard() -> fail result | null (haunt-specific blockers: busy, webbed ...) }
  function pickupItem(pid, cmd, opts) {
    const o = opts || {};
    const p = player(pid);
    const ph = phase();
    if (ph === 'LOBBY') return { err: fail('NOT_STARTED', 'the host has not begun the haunt') };
    if (TERMINAL.includes(ph)) return { err: fail('HAUNT_OVER', `the haunt is ${ph}`) };
    if (!MOVING.includes(ph)) return { err: fail('WRONG_PHASE', `cannot pick up items during ${ph}`) };
    if (!cmd || typeof cmd.itemId !== 'string' || !cmd.itemId.trim()) return { err: fail('INVALID_COMMAND', 'itemId required') };
    const blocked = o.guard ? o.guard() : null;
    if (blocked) return { err: blocked };
    const item = itemsOf().get(cmd.itemId.trim());
    if (!item) return { err: fail('UNKNOWN_ITEM', `unknown item ${cmd.itemId}`) };
    if (item.state !== 'STAGED') return { err: fail('ITEM_NOT_STAGED', `item ${item.id} is ${item.state}`) };
    if (!p || item.nodeId !== p.nodeId) return { err: fail('WRONG_NODE', `${item.id} is at ${item.nodeId}, you are at ${p ? p.nodeId : 'nowhere'}`) };
    const capacity = Number.isInteger(o.capacity) && o.capacity >= 0 ? o.capacity : Infinity;
    if (inventoryOf(pid).length >= capacity) return { err: fail('BAG_FULL', `bag capacity (${capacity}) reached`) };
    item.state = 'CARRIED';
    item.carriedBy = pid;
    item.nodeId = null;
    return { item };
  }

  function dropItem(pid, cmd, opts) {
    const o = opts || {};
    const p = player(pid);
    const ph = phase();
    if (ph === 'LOBBY' || TERMINAL.includes(ph)) return { err: fail('WRONG_PHASE', `cannot drop items in ${ph}`) };
    if (!cmd || typeof cmd.itemId !== 'string' || !cmd.itemId.trim()) return { err: fail('INVALID_COMMAND', 'itemId required') };
    const blocked = o.guard ? o.guard() : null;
    if (blocked) return { err: blocked };
    const item = itemsOf().get(cmd.itemId.trim());
    if (!item || item.state !== 'CARRIED' || item.carriedBy !== pid) return { err: fail('ITEM_NOT_CARRIED', 'you are not carrying that item') };
    const active = st().holds.get(pid);
    if (active && active.itemId === item.id) cancelHold(pid, 'item-dropped'); // the backing item is gone: so is the hold
    item.state = 'STAGED';
    item.carriedBy = null;
    item.nodeId = p ? p.nodeId : null;
    return { item };
  }

  // A seat that leaves puts what it carried back on the floor where it stood (no soft-lock).
  function releaseCarriedItems(p) {
    for (const item of itemsOf().values()) {
      if (item.state === 'CARRIED' && item.carriedBy === p.id) {
        item.state = 'STAGED';
        item.carriedBy = null;
        item.nodeId = p.nodeId;
      }
    }
  }

  // ---------------------------------------------------------- re-telegraph (interrupted attacks on all-stop resume)
  // The attacks a freeze interrupted are re-issued with the SAME ids and a FULL tell from now, in the current generation, and a
  // duplicate id is dropped. `tellFor(a)` is the attack's own telegraph length.
  function retelegraph(attacks, tellFor) {
    const S = st();
    const seen = new Set();
    for (let i = 0; i < attacks.length; i += 1) {
      const a = attacks[i];
      if (seen.has(a.id)) { attacks.splice(i, 1); i -= 1; continue; }
      seen.add(a.id);
      a.startedAt = S.vt;
      a.hitAt = S.vt + floorMs(tellFor(a), 0);
      a.gen = S.stopGeneration;
    }
    return attacks;
  }

  // ---------------------------------------------------------- snapshot scaffolding (sub-objects only: the haunt owns key order)
  const stopView = () => { const S = st(); return { stopped: S.stopped, generation: S.stopGeneration, stoppedAt: S.stoppedAt, stoppedBy: S.stoppedBy }; };
  const holdView = (c, withPlayer) => {
    const S = st();
    const v = { id: c.id, kind: c.kind };
    if (withPlayer) v.playerId = c.playerId;
    v.itemId = c.itemId;
    v.nodeId = c.nodeId;
    v.startedAt = c.startedAt;
    v.completeAt = c.completeAt;
    v.leaseExpiresAt = c.leaseExpiresAt;
    v.remainingMs = Math.max(0, c.completeAt - S.vt);
    return v;
  };

  // ---------------------------------------------------------- checkpoint (server-private)
  // A DEEP CLONE: a captured checkpoint is independent of the live state (no later holdAck / step changes it).
  function checkpointCore() {
    const S = st();
    return clone({
      real: S.real,
      lastReal: S.lastReal,
      vt: S.vt,
      host: S.host,
      players: playersSorted(),
      camp: S.camp,
      preStopCamp: S.preStopCamp,
      privateLog: S.privateLog,
      holds: Array.from(S.holds.values()),
      holdN: S.holdN,
      breatherElapsed: S.breatherElapsed,
      stopped: S.stopped,
      stopGeneration: S.stopGeneration,
      stoppedAt: S.stoppedAt,
      stoppedBy: S.stoppedBy,
      hostPaused: S.hostPaused,
      pauseOnHostDisconnect: S.pauseOnHostDisconnect,
      trackingImmunityDelayMs: S.trackingImmunityDelayMs,
      seen: Array.from(S.seen.entries()),
      samples: Array.from(ks().samples || []),
      retiredSamples: Array.from(ks().retiredSamples || []),
      log: S.log,
      interrupted: ks().interrupted.slice(),
      lobbyResets: ks().resets,
    });
  }

  // A seat keeps its SAVED key order; `defaults` (an object, cloned per seat, or a function(seat) -> fresh object) only fills what an
  // older checkpoint lacks, so one round trip never reorders the keys and no two seats share a mutable default.
  function restoreSeat(p, defaults) {
    const seat = Object.assign({}, p);
    const fill = typeof defaults === 'function' ? defaults(p) : (defaults ? clone(defaults) : {});
    for (const key of Object.keys(fill || {})) if (!(key in seat)) seat[key] = fill[key];
    if (!seat.trackingState) seat.trackingState = 'tracking';
    if (seat.trackingLostAtVt === undefined) seat.trackingLostAtVt = null;
    seat.trackingImmune = Boolean(seat.trackingImmune);
    return seat;
  }

  // `c` is an already-cloned checkpoint. `realNow` (optional) REBASES the real clock (K-D): lastReal = realNow, every virtual
  // deadline kept, the downtime is NOT simulated. Without it the restore is same-timeline and bit-identical.
  function restoreCore(c, playerDefaults, realNow) {
    const S = st();
    const rebase = Number.isFinite(realNow) ? Math.floor(realNow) : null;
    S.real = rebase === null ? c.real : rebase;
    S.lastReal = rebase === null ? c.lastReal : rebase;
    S.vt = c.vt;
    S.host = c.host;
    S.players = new Map(c.players.slice().sort((a, b) => byId(a.id, b.id)).map((p) => [p.id, restoreSeat(p, playerDefaults)]));
    S.camp = c.camp ? CAMP.restoreCampaign(c.camp) : null;
    S.preStopCamp = c.preStopCamp ? CAMP.restoreCampaign(c.preStopCamp) : null;
    S.privateLog = c.privateLog || [];
    S.holds = new Map((c.holds || []).map((c2) => [c2.playerId, c2]));
    S.holdN = c.holdN || 0;
    S.breatherElapsed = c.breatherElapsed || 0;
    S.stopped = Boolean(c.stopped);
    S.stopGeneration = c.stopGeneration || 0;
    S.stoppedAt = c.stoppedAt ?? null;
    S.stoppedBy = c.stoppedBy ?? null;
    S.hostPaused = Boolean(c.hostPaused);
    S.pauseOnHostDisconnect = c.pauseOnHostDisconnect !== false;
    if (Number.isFinite(c.trackingImmunityDelayMs) && c.trackingImmunityDelayMs >= 0) {
      S.trackingImmunityDelayMs = Math.floor(c.trackingImmunityDelayMs);
    }
    S.seen = new Map(c.seen || []);
    S.log = [];
    for (const event of c.log || []) appendEvent(S, event);
    S.kit = { phase: logicalPhaseOf(S), interrupted: Array.isArray(c.interrupted) ? c.interrupted.slice() : [],
      resets: c.lobbyResets || 0, samples: new Map(c.samples || []), retiredSamples: new Set(c.retiredSamples || []) };
  }

  return {
    phase, activeLogicalPhase, isPlay, log, plog, player, playersSorted, upPlayers, seatLive, livingSeats, rosterStatus,
    getLog, getRecentLog, getPrivateLog,
    judge, batch,
    holdOf, holdByKind, isBusy, newHold, holdResult, cancelHold, cancelAllHolds, holdEntriesByPriority, expireHolds, requireHold,
    holdAck, cancelCommand,
    stepClock, advanceTo, canScheduleActions,
    syncPhase, endBreather, skipBreather, doAllStop, forceAllStop, resume,
    envelope, dispatch,
    addPlayer, setConnected, setTrackingState, down, revive, expireSeats,
    validateLayout, pickupItem, dropItem, inventoryOf, releaseCarriedItems, retelegraph,
    stopView, holdView, checkpointCore, restoreCore,
  };
}

// ------------------------------------------------------------ layout validation (K-H)
// The playable graph is EXACTLY the seven role nodes: each present, none carrying a forbidden tag, nothing else playable, and
// connected. `graph` is the engine's Map (or an array) of nodes {id, tags, forbidden, connections}. Every engine calls this in begin.
function validateLayout(graph) {
  const nodes = graph instanceof Map ? Array.from(graph.values()) : (Array.isArray(graph) ? graph : null);
  if (!nodes) return fail('INVALID_LAYOUT', 'a node graph is required');
  const byNode = new Map(nodes.map((n) => [n.id, n]));
  const hasForbiddenTag = (n) => (n.tags || []).some((t) => FORBIDDEN_TAGS.has(String(t).toLowerCase()));
  for (const id of PLAYABLE_NODES) {
    const n = byNode.get(id);
    if (!n) return fail('INVALID_LAYOUT', `layout is missing the ${id} node`);
    if (n.forbidden || hasForbiddenTag(n)) return fail('INVALID_LAYOUT', `${id} must be playable`);
  }
  const extra = nodes.filter((n) => !PLAYABLE_NODES.includes(n.id) && !n.forbidden && !hasForbiddenTag(n)).map((n) => n.id).sort();
  if (extra.length) return fail('INVALID_LAYOUT', `unexpected playable node(s): ${extra.join(', ')}`);
  const seen = new Set([PLAYABLE_NODES[0]]);
  const queue = [PLAYABLE_NODES[0]];
  while (queue.length) {
    const cur = byNode.get(queue.shift());
    for (const nid of cur.connections || []) {
      const n = byNode.get(nid);
      if (!n || seen.has(nid) || n.forbidden || hasForbiddenTag(n)) continue;
      seen.add(nid);
      queue.push(nid);
    }
  }
  const lost = PLAYABLE_NODES.filter((id) => !seen.has(id));
  if (lost.length) return fail('INVALID_LAYOUT', `playable nodes are not connected: ${lost.join(', ')}`);
  return ok({ playable: PLAYABLE_NODES.slice() });
}

// ------------------------------------------------------------ rolling attributed damage window (pure helpers over haunt state)
// State lives in the haunt's S (so it checkpoints): { hits:[{at,by,amount}], suppressedUntil, striker }.
// Threshold 50 inside (now-5000, now]; the CROSSING hit owns the Striker; exactly-once suppression and recovery; clear on
// trigger / recovery / phase change. Recovery SETS the boss hp to 50% of its max (the golem precedent), never heals +50%.
const damageWindow = {
  create: () => ({ hits: [], suppressedUntil: null, striker: null }),
  total(win, now, windowMs = 5000) {
    return win.hits.filter((x) => now - x.at < windowMs).reduce((a, x) => a + x.amount, 0);
  },
  suppressed: (win, now) => win.suppressedUntil !== null && now < win.suppressedUntil,
  record(win, now, by, amount, opts) {
    const o = Object.assign({ threshold: 50, windowMs: 5000, durationMs: 12000 }, opts);
    if (damageWindow.suppressed(win, now)) return { crossed: false, suppressed: true, total: o.threshold, striker: win.striker };
    win.hits = win.hits.filter((x) => now - x.at < o.windowMs);
    win.hits.push({ at: now, by, amount });
    const total = win.hits.reduce((a, x) => a + x.amount, 0);
    if (total >= o.threshold) {
      win.suppressedUntil = now + o.durationMs;
      win.striker = by; // the hit that crossed the threshold owns the Striker
      win.hits = [];
      return { crossed: true, suppressed: true, total, striker: by, suppressedUntil: win.suppressedUntil };
    }
    return { crossed: false, suppressed: false, total, striker: null };
  },
  // Exactly once per suppression: true on the single call that ends it, false before and after.
  recover(win, now, boss) {
    if (win.suppressedUntil === null || now < win.suppressedUntil) return false;
    win.suppressedUntil = null;
    win.striker = null;
    win.hits = [];
    if (boss && Number.isFinite(boss.maxHp)) boss.hp = Math.floor(boss.maxHp * 0.5);
    return true;
  },
  clear(win) { win.hits = []; win.striker = null; win.suppressedUntil = null; },
};

module.exports = {
  createHauntKit,
  createDeadlineScan,
  createMulberry32,
  mixSeed32,
  normalizeNonce,
  freshNonce,
  floorMs,
  validateLayout,
  damageWindow,
  clone,
  fail,
  ok,
  PLAY,
  MOVING,
  TERMINAL,
  PLAYABLE_NODES,
  TRACKING_ALLOWED_CMDS,
  HOST_PAUSED_ALLOWED_CMDS,
  TELEMETRY_CMDS,
  VALID_TRACKING_STATES,
  HOLD_LEASE_MS,
  MAX_CATCHUP_MS,
  MAX_DRAIN,
  BREATHER_MS,
  DISCONNECT_GRACE_MS,
  MAX_PLAYERS,
  HOME_NODE,
};
