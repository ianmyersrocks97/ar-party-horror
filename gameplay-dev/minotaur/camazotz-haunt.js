'use strict';

/*
 * Camazotz bat-vampire full-haunt authoritative loop director (H6-02.light-ritual, "Light the Ritual").
 *
 * Pure, clock-injected (`advanceTo(realMs)`), seeded deterministic (no wall clock, no unseeded randomness), built on
 * haunt-kit.js (clock, phases, ALL-STOP, seats, holds, command envelope/replay, judgement gate, checkpoint core).
 * Binding spec: C:/haunt-work/wave14/specs/H6-02-camazotz.md. Tags: LOCKED = owner lock; SOURCE = L02 / the finale slice;
 * DESIGN DRAFT = chosen by the spec, Ian may override.
 *
 * Fiction: a bat-vampire hangs in the vent (`mouth`) and never moves. One player holds a light under him three times (3000 ms
 * each, solo 2000 ms) while EVERY retained seat proves silence by phone microphone samples (`reportSound{level, sampledAtMs}`,
 * trust-the-phone: the ENGINE applies the one LOUD_LEVEL threshold and judges freshness on receipt time) and the wardens keep the
 * bat swarm off the vent. A scream or a disconnect resets the current hold's credit and wakes one more bat (anonymous log line).
 * He swoops at any hero, the light holder included (public 1500 ms tell, 20 damage; a hit never breaks the hold and can be
 * sidestepped). A hold that ends unbanked costs a 3 s re-begin cooldown; no hold lives past 20 s. Stunning him pauses credit.
 * Nobody wins by killing him. Movement speed NEVER changes (owner lock).
 *
 * Flow: LOBBY -> begin -> PREP -> start -> R1 (3 bats) -> BREATHER_1 -> R2 (2 waves x 2 bats + a practice vigil) ->
 * BREATHER_2 -> R3 (three vigils, a closed-vent gap before each) -> COMPLETE | FAILED.
 *
 * Seats: 1 = solo hard (2 s holds, no warden needed, min retained 1). 2-8 = a holder plus a warden are both needed
 * (min retained 2). No solo carry: a multiplayer win always needs 2+ simultaneous roles.
 */

const { buildGraph } = require('./engine.js');
const fixture = require('./fixture.js');
const contract = require('../minotaur-scene/sandbox/contract.cjs');
const CAMP = require('../minotaur-scene/sandbox/content/campaign-lifecycle.cjs');
const { soak, force } = require('./haunt-shop.js');

const {
  createHauntKit, normalizeNonce, freshNonce, damageWindow, floorMs, clone, fail, ok,
  PLAY, MOVING, TERMINAL, PLAYABLE_NODES,
  HOLD_LEASE_MS, BREATHER_MS, DISCONNECT_GRACE_MS, MAX_PLAYERS, MAX_CATCHUP_MS,
} = require('./haunt-kit.js');

const SCENARIO_ID = 'H6-02.light-ritual'; // SOURCE: slice id
const DEFINITION_ID = 'campaign.tribute-is-due.draft';
const DRIVEN_OFF_OUTCOME = 'CAMAZOTZ_DRIVEN_OFF';
const RECOVERED_X3_OUTCOME = 'CAMAZOTZ_RECOVERED_X3';
const PARTY_WIPED_OUTCOME = 'PARTY_WIPED';
const INSUFFICIENT_ROSTER_OUTCOME = 'INSUFFICIENT_ROSTER';
const ROUND_TIME_UP_OUTCOME = 'ROUND_TIME_UP';

const VENT_NODE = 'mouth'; // SOURCE slice roles.vent; Camazotz hangs here and never moves
const CAMAZOTZ_NODE = VENT_NODE;
const CAMAZOTZ_ID = 'camazotz'; // creatureId of his own (swoop) attacks
const SPAWN_CYCLE = ['corner-a', 'corner-b', 'spine']; // repeating bat spawn order (shared rule)
const LIGHT_KIND = 'camazotz-light';

const MIN_PLAYERS = 1; // DESIGN DRAFT: L02:342 declares a solo variant
const LIGHT_COUNT = 3; // SOURCE: 3 holds
const LIGHT_MS = 3000; // SOURCE: slice durationMs 3000
const LIGHT_SOLO_MS = 2000; // SOURCE: L02:342 solo holds are 2 s
const PRACTICE_COUNT = 1; // DESIGN DRAFT: R2 practice vigil
const LIGHT_REBEGIN_MS = 3000; // overseer ruling: a hold that ends unbanked costs that seat 3 s before it can light again
const LIGHT_HOLD_CAP_MS = 20000; // overseer ruling: max age of one hold, heartbeats cannot extend it
const SOUND_GAP_MS = 1000; // overseer ruling: a quiet sample proves 1000 ms of vt; >= 1000 ms without one = unverified
const LOUD_LEVEL = 0.6; // DESIGN DRAFT r1 ruling 4: the ONE loudness threshold; phones send a level in [0,1], the engine decides
const SCREAM_PENALTY_COOLDOWN_MS = 6000; // DESIGN DRAFT: at most one echo bat per 6 s
const GAP_MS = 30000; // DESIGN DRAFT: closed-vent gap before each R3 vigil (party)
const GAP_SOLO_MS = 45000; // DESIGN DRAFT: solo gap (pacing)
const BEAT_MS = 3000; // DESIGN DRAFT r1 pacing: R3 trickle beat
const BAT_CAP_MIN = 3; // DESIGN DRAFT: a swarm is never smaller than 3 (solo included)
const BEAT_SOLO_MS = 6000; // DESIGN DRAFT r1 pacing: the solo trickle stays slow (a lone hero cannot hold and fight)
const MAX_LIVE_BATS = 8; // DESIGN DRAFT hard cap
const RECOVERY_LOSS = 3; // overseer ruling: the third recovery loses
const ROUND_LIMIT_MS = 300000; // DESIGN DRAFT anti-stall backstop per active round -> ROUND_TIME_UP

const BOSS_HP_PARTY = 200; // LOCKED (vestigial: no kill win)
const BOSS_HP_SOLO = 100; // LOCKED
const STRIKE_DAMAGE = 20; // LOCKED base hit
const PUNCH_DAMAGE = 10; // LOCKED (LOCKS section R)
const STRIKE_COOLDOWN_MS = 1000;
const STRIKE_RANGE_HOPS = 1;
const SUPPRESS_DAMAGE = 50; // LOCKED threshold: 50 damage ...
const SUPPRESS_WINDOW_MS = 5000; // ... in 5 s ...
const SUPPRESSED_DURATION_MS = 12000; // ... DESIGN DRAFT R3 suppression 12 s (includes the 2 s stun)

const BAT_HEALTH = 20; // LOCKED swarm
const BAT_DAMAGE = 10; // LOCKED swarm
const BAT_MOVE_EVERY_MS = 2000; // DESIGN DRAFT: flyers
const BAT_ATTACK_EVERY_MS = 4000; // DESIGN DRAFT
const BAT_FIRST_CHECK_MS = 1500; // DESIGN DRAFT: first check = spawn + 1500 + stagger (solo); party BAT_FIRST_CHECK_PARTY_MS
const BAT_FIRST_CHECK_PARTY_MS = 500; // DESIGN DRAFT r1 pacing: party first check at spawn + 500 (+ stagger), so the first tell resolves at +1500 at the earliest
const FLAME_RECHECK_MS = 2000; // DESIGN DRAFT r1: the flame bat re-checks every 2 s while a light is live (rhythm covers a 3 s hold)
const SWOOP_FIRST_MS = 6000; // DESIGN DRAFT r1 pacing: Camazotz's first swoop, from R3 entry
const SWOOP_BUDGET_MS = 16000; // DESIGN DRAFT r1 pacing: party swoops once per SWOOP_BUDGET_MS / N (duo 8 s, trio 5.3 s, 5 seats 3.2 s)
const SWOOP_SOLO_MS = 24000; // DESIGN DRAFT r1 pacing: the lone hero is swooped every 24 s (outside a hold)
const SWOOP_MIN_MS = 3000; // DESIGN DRAFT r1 pacing: floor (6+ seats)
const SWOOP_TELL_MS = 1500; // DESIGN DRAFT r1: a swoop is a public 1500 ms tell
const SWOOP_DAMAGE = 20; // LOCKED boss hit (all bosses: 20 per damaging hit)
const BAT_STAGGER_STEP_MS = 700; // DESIGN DRAFT: per-serial stagger so consecutive bats never share a beat
const BAT_TELL_MS = 1000; // LOCKED minimum public tell
// DESIGN DRAFT: lighting the vent draws ONE flame bat at the spine whose attack on the flame lands FLAME_BAT_CHECK_MS +
// BAT_TELL_MS = 2400 ms later and again every FLAME_RECHECK_MS (2 s) while the light is live. A 3000 ms party hold cannot
// finish while it lives (it gutters the flame at least every 2 s), so a warden MUST strike it (a lone holder is busy and cannot
// strike: no passive carry, no AFK carry), while the 2000 ms solo hold finishes before its first tell lands (+3000).
const FLAME_BAT_CHECK_MS = 1400;
const FLAME_BAT_CHECK_SOLO_MS = 2000; // DESIGN DRAFT r1: solo flame lands at +3000, after the 2000 ms hold
const SIDESTEP_WINDOW_MS = 500;
const R1_BAT_COUNT = 3;
const R2_WAVES = 2;
const BATS_PER_WAVE = 2;

const PLAYER_HP = 100;
const PLAYER_SANITY = 100;
const REVIVE_MS = 3000;
const REVIVE_HP = 50;
const REVIVE_SANITY = 0;
const TRACKING_IMMUNITY_DELAY_MS = 2500;
const STOP_REASONS = ['all-stop', 'host-disconnected', 'host-expired'];

const cmpStr = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

function quotasFor(n) {
  if (n <= 1) return { seats: 1, lightMs: LIGHT_SOLO_MS, lightCount: LIGHT_COUNT, warden: false, minRetained: 1 };
  return { seats: n, lightMs: LIGHT_MS, lightCount: LIGHT_COUNT, warden: true, minRetained: 2 };
}

function createCamazotzHaunt(options = {}) {
  let S;

  const kit = createHauntKit({
    getState: () => S,
    rosterGate: true,
    privateTracking: true,
    telemetryCommands: ['reportSound'],
    hooks: {
      timers,
      playStep: advancePlayStep,
      runCommand,
      judge: judgeRun,
      judgeUnsettled,
      checkProgress,
      validateChannels,
      cancelChannels: cancelChannelExtras,
      cancelPlayerChannels: cancelRevivesBy,
      isChannelling: (pid) => S.revives.some((r) => r.reviverId === pid),
      onHoldCancelled,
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
    phase, activeLogicalPhase, isPlay, log, plog, player, playersSorted,
    isBusy, newHold, holdResult, cancelHold,
    advanceTo, doAllStop, forceAllStop, addPlayer, setConnected, setTrackingState, expireSeats, getLog, getRecentLog,
  } = kit;

  // ------------------------------------------------------------ build / state
  const seatDefaults = () => ({
    nodeId: 'hall', hp: PLAYER_HP, sanity: PLAYER_SANITY, strikeAt: null, soundAt: null, sampledAtMs: null, loud: false, lightReadyAt: null,
  });

  const freshRound = () => ({ wave: 0 });
  const freshRite = () => ({
    banked: 0, attempt: 1, creditMs: 0, startedAt: null, holder: null, ventOpenAt: null, ventAnnounced: false, penaltyAt: null, pausedMs: 0,
  });

  function build(opts) {
    const layout = contract.layouts.find((l) => l.roomId === opts.roomId);
    if (!layout) throw new TypeError(`unknown room ${opts.roomId}`);
    const seed = (Number.isInteger(opts.seed) ? opts.seed : 0) >>> 0;
    const matchNonce = opts.matchNonce !== undefined ? normalizeNonce(opts.matchNonce) : 0;
    const startAt = Number.isFinite(opts.startAt) ? Math.floor(opts.startAt) : 0;
    const trackingImmunityDelayMs = floorMs(opts.trackingImmunityDelayMs, TRACKING_IMMUNITY_DELAY_MS);
    const pauseOnHostDisconnect = opts.pauseOnHostDisconnect !== false;
    const savedOpts = { roomId: opts.roomId, seed, matchNonce, startAt, pauseOnHostDisconnect, trackingImmunityDelayMs };
    const { graph: nodes } = fixture.config();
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
      items: new Map(),
      camp: null,
      preStopCamp: null,
      N: 0,
      solo: false,
      quotas: null,
      rite: freshRite(),
      bats: [],
      batSerial: 0,
      spawnCursor: 0,
      attacks: [],
      atkN: 0,
      rd: freshRound(),
      boss: {
        ...damageWindow.create(), hp: BOSS_HP_PARTY, maxHp: BOSS_HP_PARTY, damageTaken: 0, recoveries: 0,
        driven: false, drivenBy: null, drivenAt: null, outcome: null, completedAt: null,
        swoopAt: null, swoopN: 0,
      },
      revives: [],
      roundDeadlineAt: null,
      nextBeatAt: null,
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
  const isAble = (p) => Boolean(p) && p.connected && !p.downed && p.trackingState === 'tracking';
  // Tracking-blip ruling (darkness R-2): a NEW tell may still select a hero whose tracking loss is younger than the immunity delay.
  const isTargetable = (p) => Boolean(p) && p.connected && !p.downed && !p.trackingImmune &&
    (p.trackingState === 'tracking' || (p.trackingLostAtVt !== null && S.vt - p.trackingLostAtVt < S.trackingImmunityDelayMs));
  const isSuppressed = () => damageWindow.suppressed(S.boss, S.vt);
  const isDone = () => S.boss.driven;
  const soloHard = () => (S.camp ? S.solo : S.players.size <= 1);
  const lobbyQuotas = () => S.quotas || quotasFor(Math.max(1, S.players.size));
  const lightMs = () => (soloHard() ? LIGHT_SOLO_MS : LIGHT_MS);
  const gapMs = () => (S.solo ? GAP_SOLO_MS : GAP_MS);
  const beatMs = () => (S.solo ? BEAT_SOLO_MS : BEAT_MS);
  const batCap = () => Math.min(MAX_LIVE_BATS, options.enemyCap ? options.enemyCap() : Infinity, // a small room holds fewer
    Math.max(BAT_CAP_MIN, S.N * 2 + 1));
  const needed = () => (activeLogicalPhase() === 'R2' ? PRACTICE_COUNT : LIGHT_COUNT);
  const riteId = () => `light-a${S.rite.attempt}`;
  const holdsOrdered = () => kit.holdEntriesByPriority().map(([, ch]) => ch);
  const liveAt = (ch, at) => ch.stopGeneration === S.stopGeneration && ch.leaseExpiresAt > at;
  const lightHoldOf = (pid, at = S.vt) => {
    const ch = S.holds.get(pid);
    return ch && ch.kind === LIGHT_KIND && liveAt(ch, at) ? ch : null;
  };
  const isLit = (pid) => Boolean(lightHoldOf(pid));
  const liveLightHold = (at = S.vt) => holdsOrdered().find((ch) => ch.kind === LIGHT_KIND && liveAt(ch, at)) || null;
  const ventOpen = () => {
    const ph = activeLogicalPhase();
    if (ph === 'R2') return true;
    return ph === 'R3' && S.rite.ventOpenAt !== null && S.vt >= S.rite.ventOpenAt;
  };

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

  // ------------------------------------------------------------ silence proof (microphone)
  // Required: every RETAINED seat that is not downed (the holder included). A seat that is disconnected but still inside its
  // grace is required too (it is simply unverified: credit PAUSES, it never exempts); the host's expiry removes it.
  // Verified at t iff the seat delivered a quiet sample that arrived strictly after the hold started and less than SOUND_GAP_MS
  // of virtual time ago. Freshness is receipt time only: `sampledAtMs` is telemetry and never gates anything.
  const requiredSeats = () => playersSorted().filter((p) => !p.downed);
  const verifiedAt = (p, at) => p.connected && S.rite.startedAt !== null && p.soundAt !== null && p.soundAt > S.rite.startedAt && at - p.soundAt < SOUND_GAP_MS;
  const allVerified = (at = S.vt) => requiredSeats().every((p) => verifiedAt(p, at));
  // Multiplayer needs a warden: an able non-holder at the vent or one hop away. Solo: waived (the lone hero is every role).
  function wardenPresent(holderId) {
    if (S.solo) return true;
    return playersSorted().some((p) => p.id !== holderId && isAble(p) && hops(p.nodeId, VENT_NODE) <= 1);
  }
  // PUBLIC warden: no tracking in it (a warden's tracking loss must not name them); credit alone uses wardenPresent().
  const isPublicWarden = (p, holderId) => Boolean(p) && p.id !== holderId && p.connected && !p.downed && hops(p.nodeId, VENT_NODE) <= 1;
  const creditOk = (ch, at) => allVerified(at) && wardenPresent(ch.playerId);

  // Credit for the interval just elapsed, judged on the state that held across it. The kit splits steps at every lease,
  // suppression and verification deadline, so the last millisecond before a lapse still earns credit. While Camazotz is
  // suppressed the light is not on his open eyes: no credit accrues (r1 P1-1, the stun lever is a defence, not a key).
  function bankCredit(dt) {
    const r = S.rite;
    if (dt <= 0 || !PLAY.includes(phase()) || isDone() || r.holder === null || unsettledAcross(dt)) return; // r4 P2-1
    const from = S.vt - dt;
    const ch = lightHoldOf(r.holder, from);
    if (ch && !damageWindow.suppressed(S.boss, from) && creditOk(ch, from)) r.creditMs = Math.min(lightMs(), r.creditMs + dt);
  }

  // A missing proof from a CONNECTED seat is treated like a scream: credit resets (muting the microphone to shout never banks
  // anything). A disconnected seat inside grace only pauses credit (the disconnect itself was already one loud event).
  function lapseCheck() {
    const r = S.rite;
    if (r.holder === null || r.creditMs === 0) return;
    if (!liveLightHold() || requiredSeats().some((p) => p.connected && !verifiedAt(p, S.vt))) r.creditMs = 0;
  }

  // One loud event during a live hold: credit resets; the FIRST loud sample of a scream (or a disconnect) also wakes the swarm.
  // Anonymous on purpose (r1 P2-8): no player id in any public view or log.
  function loudEvent(edge) {
    S.rite.creditMs = 0;
    if (!edge) return;
    const woke = S.vt - (S.rite.penaltyAt === null ? -Infinity : S.rite.penaltyAt) >= SCREAM_PENALTY_COOLDOWN_MS && S.bats.length < MAX_LIVE_BATS;
    if (woke) { S.rite.penaltyAt = S.vt; spawnBat(); }
    log('SCREAM_HEARD', { woke });
  }

  function onHoldCancelled(ch, pid, reason) {
    if (ch.kind !== LIGHT_KIND) return;
    const p = player(pid);
    if (p && !STOP_REASONS.includes(reason)) p.lightReadyAt = S.vt + LIGHT_REBEGIN_MS; // a safety stop costs nothing
    const r = S.rite;
    r.creditMs = 0;
    r.startedAt = null;
    r.holder = null;
    r.attempt += 1; // the public attempt id advances every time a light hold ends
  }

  // ------------------------------------------------------------ bats
  function spawnBat(flame = false) {
    const nodes = SPAWN_CYCLE.filter((id) => S.graph.get(id) && !S.graph.get(id).forbidden);
    const nodeId = flame ? 'spine' : nodes[S.spawnCursor % nodes.length];
    if (!flame) S.spawnCursor += 1;
    S.batSerial += 1; // public spawn serial, independent of everything private
    const delay = isSuppressed() ? Math.max(0, S.boss.suppressedUntil - S.vt) : 0;
    const e = {
      id: `bat-${S.batSerial}`, serial: S.batSerial, nodeId, health: BAT_HEALTH, spawnedAt: S.vt,
      nextMoveAt: S.vt + delay + BAT_MOVE_EVERY_MS,
      nextAtkAt: S.vt + delay + (flame ? flameCheckMs() : (S.solo ? BAT_FIRST_CHECK_MS : BAT_FIRST_CHECK_PARTY_MS) + BAT_STAGGER_STEP_MS * ((S.batSerial - 1) % 5)),
      flame,
    };
    S.bats.push(e);
    log('bat-spawned', { enemyId: e.id, nodeId });
    return e;
  }
  const batById = (id) => S.bats.find((e) => e.id === id) || null;
  const flameCheckMs = () => (S.solo ? FLAME_BAT_CHECK_SOLO_MS : FLAME_BAT_CHECK_MS);

  // Lighting the vent draws ONE flame bat (r1 P2-5): an alive flame bat is reused (begin/cancel spam never stacks them), a new
  // one spawns only below MAX_LIVE_BATS, and a full swarm retags the bat nearest the spine. Its first check restarts now.
  function kindleFlameBat() {
    let f = S.bats.find((e) => e.flame);
    if (!f && S.bats.length < MAX_LIVE_BATS) f = spawnBat(true);
    else {
      if (!f) {
        f = S.bats.slice().sort((a, b) => (hops(a.nodeId, 'spine') - hops(b.nodeId, 'spine')) || (a.serial - b.serial))[0];
        f.flame = true;
      }
      // r3 P1-1: a re-lit flame bat flies back to the spine. Left where it was lured, its first check missed the whole 3 s hold.
      // r4 P2-2/P2-3: it leaves its open bite behind, and the move is marked so the renderer shows a fast flight.
      if (f.nodeId !== 'spine') {
        for (const a of S.attacks.filter((x) => x.creatureId === f.id)) dropAttack(a, 'flame-return');
        f.nodeId = 'spine';
        log('enemy-moved', { enemyId: f.id, nodeId: f.nodeId, reason: 'flame-return' });
      }
      f.nextAtkAt = S.vt + (isSuppressed() ? Math.max(0, S.boss.suppressedUntil - S.vt) : 0) + flameCheckMs();
    }
    return f;
  }

  function dropAttack(a, reason) {
    const idx = S.attacks.indexOf(a);
    if (idx !== -1) S.attacks.splice(idx, 1);
    log('attack-cancelled', { id: a.id, creatureId: a.creatureId, targetId: a.targetId, reason });
  }
  function dropAttacksAimedAt(pid, reason) {
    for (const a of S.attacks.slice()) if (a.targetId === pid) dropAttack(a, reason);
  }

  // A hero in a live light hold is never a valid BAT target (the light holds the bats off). His SWOOP still reaches the holder.
  function nearestTargets(fromNode, maxHops) {
    const d = distMap(fromNode);
    return playersSorted().filter((p) => isTargetable(p) && !isLit(p.id))
      .map((p) => ({ p, dist: d.has(p.nodeId) ? d.get(p.nodeId) : Infinity }))
      .filter((x) => x.dist <= maxHops)
      .sort((a, b) => (a.dist - b.dist) || cmpStr(a.p.nodeId, b.p.nodeId) || cmpStr(a.p.id, b.p.id));
  }

  function moveBat(e) {
    // The swarm is drawn to the flame: while a light is held every bat flies for the vent (a passive warden is no decoy).
    // Otherwise it hunts the nearest able hero.
    let goal;
    if (liveLightHold()) goal = VENT_NODE;
    else {
      const d = distMap(e.nodeId);
      const near = playersSorted().filter(isAble).filter((p) => d.has(p.nodeId))
        .sort((a, b) => (d.get(a.nodeId) - d.get(b.nodeId)) || cmpStr(a.nodeId, b.nodeId) || cmpStr(a.id, b.id))[0];
      goal = near ? near.nodeId : null;
    }
    if (!goal || goal === e.nodeId) return;
    const toTarget = distMap(goal);
    const here = toTarget.get(e.nodeId);
    const hopsTo = S.graph.get(e.nodeId).connections.filter((n) => S.graph.get(n) && !S.graph.get(n).forbidden)
      .filter((n) => toTarget.get(n) === here - 1).sort(cmpStr);
    if (!hopsTo.length) return;
    e.nodeId = hopsTo[0];
    log('enemy-moved', { enemyId: e.id, nodeId: e.nodeId });
  }

  function startBatAttack(e) {
    // The FLAME bat (and any other bat at the vent with no unlit hero to bite) goes for the flame (credit reset, no damage).
    // Every other bat bites the nearest valid unlit hero within 1 hop, wardens included (r1 pacing).
    if (liveLightHold() && hops(e.nodeId, VENT_NODE) <= 1 && (e.flame || !nearestTargets(e.nodeId, 1).length)) {
      const atk = { id: `atk-${++S.atkN}`, creatureId: e.id, targetId: 'vent', lockedNode: VENT_NODE, startedAt: S.vt, hitAt: S.vt + BAT_TELL_MS, gen: S.stopGeneration };
      S.attacks.push(atk);
      log('attack-started', { id: atk.id, creatureId: e.id, targetId: 'vent', hitInMs: BAT_TELL_MS });
      return;
    }
    const near = nearestTargets(e.nodeId, 1);
    if (!near.length) return; // skipped: nobody valid in reach
    const t = near[0].p;
    const atk = { id: `atk-${++S.atkN}`, creatureId: e.id, targetId: t.id, lockedNode: t.nodeId, startedAt: S.vt, hitAt: S.vt + BAT_TELL_MS, gen: S.stopGeneration };
    S.attacks.push(atk);
    log('attack-started', { id: atk.id, creatureId: e.id, targetId: t.id, hitInMs: BAT_TELL_MS });
  }

  function resolveDueAttacks() {
    for (const a of S.attacks.slice().sort((x, y) => (x.hitAt - y.hitAt) || cmpStr(x.id, y.id))) {
      if (!S.attacks.includes(a)) continue;
      const swoop = a.creatureId === CAMAZOTZ_ID;
      const e = swoop ? null : batById(a.creatureId);
      const vent = a.targetId === 'vent';
      const t = vent ? null : player(a.targetId);
      if (a.gen !== S.stopGeneration) dropAttack(a, 'stop-generation');
      else if (!swoop && !e) dropAttack(a, 'enemy-dead');
      else if (swoop && isSuppressed()) dropAttack(a, 'suppressed');
      else if (!vent && (!t || !t.connected || t.downed || t.trackingImmune)) dropAttack(a, 'target-incapacitated');
      else if (!vent && !swoop && isLit(t.id)) dropAttack(a, 'target-lit');
      else if (S.vt >= a.hitAt) {
        S.attacks.splice(S.attacks.indexOf(a), 1);
        if (vent) {
          if (liveLightHold() && hops(e.nodeId, VENT_NODE) <= 1) {
            S.rite.creditMs = 0; // the flame gutters: the hold stays live, credit restarts
            log('attack-resolved', { id: a.id, creatureId: e.id, targetId: 'vent', outcome: 'flame-guttered' });
          } else log('attack-resolved', { id: a.id, creatureId: e.id, targetId: 'vent', outcome: 'missed' });
        } else if (t.nodeId === a.lockedNode && (swoop || hops(e.nodeId, t.nodeId) <= 1)) {
          log('attack-resolved', { id: a.id, creatureId: a.creatureId, targetId: t.id, outcome: 'hit' });
          damage(t.id, swoop ? SWOOP_DAMAGE : BAT_DAMAGE, swoop ? 'swoop' : 'bat-attack');
        } else {
          log('attack-resolved', { id: a.id, creatureId: a.creatureId, targetId: t.id, outcome: 'missed' });
        }
      }
      if (!PLAY.includes(phase())) return;
    }
  }

  function scheduleBats() {
    for (const e of S.bats.slice().sort((a, b) => a.serial - b.serial)) {
      if (S.vt >= e.nextAtkAt) {
        e.nextAtkAt = S.vt + (e.flame && liveLightHold() ? FLAME_RECHECK_MS : BAT_ATTACK_EVERY_MS);
        if (!S.attacks.some((a) => a.creatureId === e.id)) startBatAttack(e);
      }
      if (S.vt >= e.nextMoveAt) {
        e.nextMoveAt = S.vt + BAT_MOVE_EVERY_MS;
        if (!S.attacks.some((a) => a.creatureId === e.id)) moveBat(e);
      }
    }
  }

  // Camazotz's SWOOP (r1 pacing): a public tell of SWOOP_TELL_MS, 20 damage, aimed round-robin at the targetable heroes, the
  // light holder included (r2 P1-1: the holder sidesteps or takes it; the hold survives). One swoop per cadence from R3 entry; never while suppressed; the hit follows the tracking-blip rule.
  const swoopEveryMs = () => (S.solo ? SWOOP_SOLO_MS : Math.max(SWOOP_MIN_MS, Math.round(SWOOP_BUDGET_MS / Math.max(1, S.N))));
  function swoopCheck() {
    const b = S.boss;
    if (phase() !== 'R3' || isDone() || b.swoopAt === null || S.vt < b.swoopAt) return;
    const every = swoopEveryMs();
    b.swoopAt += every;
    while (b.swoopAt <= S.vt) b.swoopAt += every; // never banked
    if (isSuppressed() || S.attacks.some((a) => a.creatureId === CAMAZOTZ_ID)) return;
    const cands = playersSorted().filter(isTargetable);
    if (!cands.length) return; // nobody valid: skipped
    const t = cands[b.swoopN % cands.length];
    b.swoopN += 1;
    const atk = { id: `atk-${++S.atkN}`, creatureId: CAMAZOTZ_ID, targetId: t.id, lockedNode: t.nodeId, startedAt: S.vt, hitAt: S.vt + SWOOP_TELL_MS, gen: S.stopGeneration };
    S.attacks.push(atk);
    log('attack-started', { id: atk.id, creatureId: CAMAZOTZ_ID, targetId: t.id, hitInMs: SWOOP_TELL_MS });
  }

  // ------------------------------------------------------------ damage / down / revive
  function damage(pid, amount, source) {
    const p = player(pid);
    if (!p || p.downed || !isPlay() || !Number.isInteger(amount) || amount <= 0) return false;
    p.hp = Math.max(0, p.hp - soak(p, amount));
    log('hit', { playerId: pid, source }); // never the amount: exact HP stays self-only
    // Damage never breaks a light hold (only a swoop can reach a holder; going down still ends it in the kit).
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

  // ------------------------------------------------------------ Camazotz ledger, suppression, beats
  function suppressCamazotz(by) {
    for (const a of S.attacks.slice()) dropAttack(a, 'suppressed'); // stun cancels every outstanding attack
    for (const e of S.bats) { e.nextMoveAt += SUPPRESSED_DURATION_MS; e.nextAtkAt += SUPPRESSED_DURATION_MS; } // stagger kept
    if (S.nextBeatAt !== null) S.nextBeatAt += SUPPRESSED_DURATION_MS; // the beat is skipped, never banked
    if (S.boss.swoopAt !== null) S.boss.swoopAt += SUPPRESSED_DURATION_MS; // so is his next swoop
    log('camazotz-suppressed', { by, durationMs: SUPPRESSED_DURATION_MS });
  }

  function expireSuppression() {
    if (damageWindow.recover(S.boss, S.vt, S.boss)) {
      S.boss.recoveries += 1;
      log('camazotz-recovered', { recoveries: S.boss.recoveries });
    }
  }

  // The trickle: ceil(N/2) bats per beat while below the cap. A missed beat is never caught up.
  function beat() {
    if (phase() !== 'R3' || S.nextBeatAt === null || S.vt < S.nextBeatAt || isDone()) return;
    S.nextBeatAt += beatMs();
    while (S.nextBeatAt <= S.vt) S.nextBeatAt += beatMs();
    if (isSuppressed()) return;
    for (let k = 0; k < Math.ceil(S.N / 2) && S.bats.length < batCap(); k += 1) spawnBat();
  }

  // ------------------------------------------------------------ holds / channels
  function cancelChannels(reason) {
    kit.cancelAllHolds(reason);
    cancelChannelExtras(reason);
  }

  function cancelChannelExtras(reason) {
    for (const r of S.revives.slice().sort((x, y) => cmpStr(x.reviverId, y.reviverId))) {
      log('revive-cancelled', { reviverId: r.reviverId, targetId: r.targetId, reason: reason || 'channels-cancelled' });
    }
    S.revives = [];
    if (!STOP_REASONS.includes(reason)) {
      if (S.attacks.length) log('attacks-cancelled', { reason: reason || 'channels-cancelled', count: S.attacks.length });
      S.attacks = [];
    }
    if (reason) log('channels-cancelled', { reason });
  }

  function validateChannels() {
    const ph = phase();
    for (const ch of holdsOrdered()) {
      const p = player(ch.playerId);
      const good = Boolean(p && isAble(p) && (ph === 'R2' || ph === 'R3') && !isDone() && ch.kind === LIGHT_KIND &&
        p.nodeId === ch.nodeId && ch.nodeId === VENT_NODE && liveAt(ch, S.vt));
      if (!good) cancelHold(ch.playerId, 'invalidated');
    }
    lapseCheck();
    S.revives = S.revives.filter((r) => {
      const good = reviveValid(r);
      if (!good) log('revive-cancelled', { reviverId: r.reviverId, targetId: r.targetId, reason: 'invalidated' });
      return good;
    });
  }

  // An explicit channel id is required for every hold command.
  function requireOwnHold(pid, kind, cmd) {
    if (typeof cmd.channelId !== 'string' || !cmd.channelId) return { err: fail('INVALID_COMMAND', 'channelId required') };
    return kit.requireHold(pid, kind, cmd);
  }

  // ------------------------------------------------------------ judgement / terminal
  function failRun(reason) {
    const ph = phase();
    if (!PLAY.includes(ph)) return;
    const outcome = reason === 'recovered-x3' ? RECOVERED_X3_OUTCOME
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
  // PARTY_WIPED, INSUFFICIENT_ROSTER, scenario loss (CAMAZOTZ_RECOVERED_X3), then any win.
  function judgeRun(ph, roster) {
    if (!roster.living) { failRun('party-wiped'); return; }
    if (S.quotas && roster.size < S.quotas.minRetained) { failRun('insufficient-roster'); return; }
    judgeRecoveries();
  }

  // A seat past grace but not yet expired: only an independent scenario loss may resolve here. A roster loss (nobody living, or
  // too few settled seats) is owned by the expiry batch, which ranks PARTY_WIPED and INSUFFICIENT_ROSTER above X3.
  function judgeUnsettled(ph, roster) {
    if (roster.living === 0 || (!S.solo && S.quotas && roster.size - roster.unsettled.length < S.quotas.minRetained)) return;
    judgeRecoveries();
  }

  function judgeRecoveries() {
    if (S.boss.recoveries >= RECOVERY_LOSS) failRun('recovered-x3');
  }

  // ------------------------------------------------------------ rounds
  function beginRound(round) {
    S.roundDeadlineAt = S.vt + ROUND_LIMIT_MS;
    S.rd = freshRound();
    S.bats = [];
    S.attacks = [];
    S.rite = freshRite();
    damageWindow.clear(S.boss);
    S.spawnCursor = 0;
    S.nextBeatAt = null;
    S.boss.swoopAt = null;
    S.boss.swoopN = 0;
    for (const p of playersSorted()) { p.strikeAt = null; p.soundAt = null; p.sampledAtMs = null; p.loud = false; p.lightReadyAt = null; }
    if (round === 1) {
      for (let i = 0; i < R1_BAT_COUNT; i += 1) spawnBat();
    } else if (round === 2) {
      S.rd.wave = 1;
      for (let i = 0; i < BATS_PER_WAVE; i += 1) spawnBat();
    } else {
      S.rite.ventOpenAt = S.vt + gapMs();
      for (let i = 0; i < S.N; i += 1) spawnBat();
      S.nextBeatAt = S.vt + beatMs();
      S.boss.swoopAt = S.vt + SWOOP_FIRST_MS;
      log('camazotz-finale-ready', { ventNodeId: VENT_NODE, lightMs: lightMs(), lightCount: LIGHT_COUNT, ventOpensInMs: gapMs() });
    }
  }

  function reportClear(round) {
    S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep[`R${round}`], { complete: true }, S.real);
    S.breatherElapsed = 0;
    cancelChannels('round-cleared');
    S.bats = [];
    damageWindow.clear(S.boss);
    S.rite = freshRite();
    S.roundDeadlineAt = null;
    S.nextBeatAt = null;
    for (const p of playersSorted()) {
      p.hp = PLAYER_HP;
      p.sanity = PLAYER_SANITY;
      p.downed = false;
      // Keep the phone's physical node across the breather and the next round.
      p.strikeAt = null;
      p.soundAt = null;
      p.sampledAtMs = null;
      p.loud = false;
    }
    S.boss.swoopAt = null;
    log('round-cleared', { round });
  }

  function checkProgress() {
    const ph = phase();
    if (!kit.canScheduleActions()) return;
    if (ph === 'R1') {
      if (S.bats.length === 0) reportClear(1);
    } else if (ph === 'R2') {
      if (S.rd.wave === 1 && S.bats.length === 0) {
        S.rd.wave = 2;
        for (let i = 0; i < BATS_PER_WAVE; i += 1) spawnBat();
      }
      if (S.rd.wave === 2 && S.bats.length === 0 && S.rite.banked >= PRACTICE_COUNT) reportClear(2);
    } else if (ph === 'R3') {
      if (S.boss.driven) {
        S.boss.outcome = DRIVEN_OFF_OUTCOME;
        if (S.boss.completedAt === null) S.boss.completedAt = S.vt;
        S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep.R3, { complete: true }, S.real);
        S.camp = CAMP.finishDebrief(S.camp, S.real);
        S.roundDeadlineAt = null;
        cancelChannels('complete');
        log('complete', { outcome: DRIVEN_OFF_OUTCOME });
      } else if (!S.rite.ventAnnounced && S.rite.ventOpenAt !== null && S.vt >= S.rite.ventOpenAt) {
        S.rite.ventAnnounced = true;
        log('VENT_OPEN', { banked: S.rite.banked });
      }
    }
    // The kit calls progress after the last seat change and its loss verdict.
    if (!kit.canScheduleActions()) return;
    beat();
    swoopCheck();
    scheduleBats();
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
      log('tracking-lost', { playerId: p.id });
      if (S.trackingImmunityDelayMs === 0) activateDueTrackingImmunities();
    }
  }

  // ------------------------------------------------------------ clock
  // r3 P2-3 / r4 P2-1: while a seat is past grace but unexpired the light earns nothing and the hold cap and re-begin cooldowns
  // stand still. Judged at the START of the interval just elapsed (the kit splits the step at the grace crossing).
  const unsettledAcross = (dt) => playersSorted().some((p) => !p.connected && (p.goneMs || 0) - dt >= DISCONNECT_GRACE_MS);
  function pauseObjectiveTimers(dt) {
    if (dt <= 0 || !unsettledAcross(dt)) return;
    if (S.rite.holder !== null) S.rite.pausedMs += dt;
    for (const p of S.players.values()) if (p.lightReadyAt !== null && p.lightReadyAt > S.vt - dt) p.lightReadyAt += dt;
  }

  function advancePlayStep(dt) {
    kit.stepClock(dt);
    bankCredit(dt); // credit for the interval just elapsed, before anything changes at its end
    if (!PLAY.includes(phase())) return;
    if (S.roundDeadlineAt !== null && S.vt >= S.roundDeadlineAt) { failRun('round-time-up'); return; } // phase timeout first
    pauseObjectiveTimers(dt);
    kit.expireHolds();
    const held = liveLightHold();
    if (held && S.vt - held.startedAt - S.rite.pausedMs >= LIGHT_HOLD_CAP_MS) cancelHold(held.playerId, 'hold-cap');
    lapseCheck();
    expireSuppression();
    // Settle all simultaneous hits and revives before judging losses and then objective progress.
    kit.batch(() => {
      activateDueTrackingImmunities();
      resolveDueAttacks();
      completeRevives();
    });
  }

  function timers({ edge, future }) {
    const action = kit.canScheduleActions() ? edge : future;
    for (const p of S.players.values()) {
      if (p.trackingState !== 'tracking' && !p.trackingImmune && p.trackingLostAtVt !== null) edge(p.trackingLostAtVt + S.trackingImmunityDelayMs);
    }
    if (S.roundDeadlineAt !== null) edge(S.roundDeadlineAt);
    if (S.boss.suppressedUntil !== null) edge(S.boss.suppressedUntil);
    for (const rv of S.revives) edge(rv.completeAt);
    for (const a of S.attacks) edge(a.hitAt);
    for (const e of S.bats) { action(e.nextMoveAt); action(e.nextAtkAt); }
    if (phase() === 'R3' && !isDone()) {
      if (S.nextBeatAt !== null) action(S.nextBeatAt);
      if (S.boss.swoopAt !== null) action(S.boss.swoopAt);
      if (!S.rite.ventAnnounced && S.rite.ventOpenAt !== null) action(S.rite.ventOpenAt);
    }
    // A proof lapses SOUND_GAP_MS after its sample: that instant is a deadline (credit resets there).
    if (S.rite.holder !== null && liveLightHold()) {
      edge(liveLightHold().startedAt + S.rite.pausedMs + LIGHT_HOLD_CAP_MS);
      for (const p of requiredSeats()) {
        if (p.connected && p.soundAt !== null && p.soundAt > S.rite.startedAt && p.soundAt + SOUND_GAP_MS > S.vt) edge(p.soundAt + SOUND_GAP_MS);
      }
    }
  }

  // A safety resume re-announces the same targets for the full tell. A host reconnect simply thaws the clock.
  function retelegraph() {
    kit.retelegraph(S.attacks, (a) => (a.creatureId === CAMAZOTZ_ID ? SWOOP_TELL_MS : BAT_TELL_MS));
    if (S.attacks.length) log('attacks-retelegraphed', { count: S.attacks.length });
  }

  // ------------------------------------------------------------ roster / connection / seat expiry
  function afterJoin(id) {
    S.boss.maxHp = soloHard() ? BOSS_HP_SOLO : BOSS_HP_PARTY;
    S.boss.hp = S.boss.maxHp;
    return { playerId: id, nodeId: 'hall', soloHard: soloHard(), soloNotice: soloHard() ? 'solo: hard' : null };
  }

  function onConnectionChanged({ player: p, connected, hostDrop }) {
    // A connection change starts a new microphone session: the seat's proof is gone and it must prove silence again.
    p.soundAt = null;
    p.sampledAtMs = null;
    p.loud = false;
    // A disconnect during a live light is one loud event (r1 ruling 5): credit resets, the swarm wakes. The seat stays required
    // (unverified) inside its grace, so credit only pauses until it reconnects and proves silence, or the host expires it.
    if (!connected && PLAY.includes(phase()) && S.rite.holder !== null && liveLightHold() && !p.downed) loudEvent(true);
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
    dropAttacksAimedAt(p.id, 'seat-expired');
  }

  const expireSeat = (pid, real) => expireSeats([pid], real);

  // ------------------------------------------------------------ commands
  function strikeCamazotz(pid, p, dmg) {
    if (phase() !== 'R3') return fail('WRONG_PHASE', 'Camazotz can only be struck in R3');
    if (isDone()) return fail('ALREADY_COMPLETED', 'he is already driven off');
    if (hops(p.nodeId, CAMAZOTZ_NODE) > STRIKE_RANGE_HOPS) return fail('OUT_OF_RANGE', 'too far from him');
    if (isSuppressed()) return fail('CAMAZOTZ_SUPPRESSED', 'he is suppressed; damage is rejected');
    S.boss.damageTaken += dmg; // vestigial HP: tracked, never lethal, never the win
    S.boss.hp = Math.max(0, S.boss.hp - dmg);
    const { crossed: suppressedNow } = damageWindow.record(S.boss, S.vt, pid, dmg, {
      threshold: SUPPRESS_DAMAGE, windowMs: SUPPRESS_WINDOW_MS, durationMs: SUPPRESSED_DURATION_MS,
    });
    if (suppressedNow) suppressCamazotz(pid);
    p.strikeAt = S.vt;
    log('camazotz-struck', { playerId: pid, suppressed: isSuppressed() });
    return ok({ targetId: 'camazotz', damage: dmg, suppressedNow, suppressed: isSuppressed() });
  }

  function strikeBat(pid, p, tid, dmg) {
    const ph = phase();
    if (!PLAY.includes(ph)) return fail('WRONG_PHASE', 'no bats to strike right now');
    const e = batById(tid);
    if (!e) return fail('NOT_FOUND', 'that target is not here');
    if (hops(p.nodeId, e.nodeId) > STRIKE_RANGE_HOPS) return fail('OUT_OF_RANGE', 'too far from the target');
    p.strikeAt = S.vt;
    e.health = Math.max(0, e.health - dmg);
    const dead = e.health === 0;
    log('enemy-struck', { playerId: pid, targetId: e.id, dead });
    if (dead) {
      S.bats.splice(S.bats.indexOf(e), 1);
      for (const a of S.attacks.filter((x) => x.creatureId === e.id)) dropAttack(a, 'enemy-dead');
    }
    return ok({ targetId: e.id, damage: dmg, remainingHealth: e.health, dead });
  }

  // Light commands carry the public attempt id: a delayed or replayed answer never reaches another attempt.
  function lightPrecheck(cmd) {
    const ph = phase();
    if (ph !== 'R2' && ph !== 'R3') return fail('WRONG_PHASE', 'the light is held in R2 and R3');
    if (typeof cmd.attemptId !== 'string' || !cmd.attemptId.trim()) return fail('INVALID_COMMAND', 'attemptId required');
    if (cmd.attemptId !== riteId()) return fail('STALE_ATTEMPT', 'this attempt has ended');
    return null;
  }

  // Microphone samples. Client-asserted (trust-the-phone): the phone measures a level in [0,1]; the engine applies the ONE
  // threshold (LOUD_LEVEL) and demands proof of silence. Freshness is the receipt time (virtual `vt`) and nothing else:
  // `sampledAtMs` is validated telemetry only, so a restarted or far-future token can never lock a seat out (r1 P1-3).
  function soundSample(pid, p, cmd) {
    if (typeof cmd.level !== 'number' || !Number.isFinite(cmd.level) || cmd.level < 0 || cmd.level > 1) return fail('INVALID_COMMAND', 'level number in [0,1] required');
    if (!Number.isSafeInteger(cmd.sampledAtMs) || cmd.sampledAtMs < 0) return fail('INVALID_COMMAND', 'sampledAtMs non-negative integer required');
    if (!S.camp) return ok({ recorded: false, loud: false });
    const loud = cmd.level >= LOUD_LEVEL;
    const wasLoud = p.loud;
    p.sampledAtMs = cmd.sampledAtMs; // telemetry
    p.loud = loud && !p.downed; // r3 P2-2: a downed seat's samples are kept so it stands up proven; its shouts reset nothing
    if (loud) p.soundAt = null; // a loud sample is never proof of silence: the seat must send a quiet one again
    else p.soundAt = S.vt;
    if (loud && !p.downed && PLAY.includes(phase()) && liveLightHold()) loudEvent(!wasLoud); // any scream resets the current hold's progress
    return ok({ recorded: true, loud });
  }

  function dispatch(pid, cmd, real) {
    const result = kit.dispatch(pid, cmd, real);
    return typeof cmd?.commandId === 'string' ? { ...result, commandId: cmd.commandId } : result;
  }

  function runCommand(pid, cmd) {
    const p = player(pid);
    const ph = phase();
    const isHost = pid === S.host;
    const needAct = () => (p.downed ? fail('PLAYER_DOWNED', 'you are down') : null);
    const blocked = () => fail('RITUAL_BLOCKED', 'the light has not taken hold');
    const r = S.rite;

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
          runId: `camazotz-${S.opts.roomId}-${S.opts.seed}`,
          hostActorId: S.host,
          layoutId: S.opts.roomId,
          partyAtStart: playersSorted().map((x) => x.id),
          seed: S.opts.seed,
          now: S.real,
        });
        log('begin', { scenarioId: SCENARIO_ID, players: n, bossHpMax: S.boss.maxHp, solo: S.solo, lightMs: lightMs(), minRetained: S.quotas.minRetained });
        return ok({
          phase: phase(), bossHpMax: S.boss.maxHp, soloHard: S.solo, soloNotice: S.solo ? 'solo: hard' : null,
          quotas: clone(S.quotas), lightMs: lightMs(), lightCount: LIGHT_COUNT, roundLimitMs: ROUND_LIMIT_MS,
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
        log('player-moved', { playerId: pid, nodeId: target.id });
        return ok({ nodeId: target.id });
      }
      case 'pickupItem':
      case 'dropItem': {
        const d = needAct(); if (d) return d;
        return fail('ITEM_UNAVAILABLE', 'that item is not available here'); // no items exist: one generic answer for every probe
      }
      case 'reportSound': return soundSample(pid, p, cmd);
      case 'beginLight': {
        const d = needAct(); if (d) return d;
        const e = lightPrecheck(cmd); if (e) return e;
        if (isDone() || r.banked >= needed()) return fail('ALREADY_COMPLETED', 'the light is already kindled');
        if (ph === 'R3' && !ventOpen()) return fail('VENT_CLOSED', 'Camazotz is still circling');
        if (p.nodeId !== VENT_NODE) return fail('WRONG_NODE', `hold the light at ${VENT_NODE}`);
        if (p.lightReadyAt !== null && S.vt < p.lightReadyAt) return fail('LIGHT_COOLDOWN', 'your light is still guttering');
        if (liveLightHold()) return fail('ANCHOR_BUSY', 'the light is already held');
        const made = newHold(pid, LIGHT_KIND, VENT_NODE, lightMs());
        if (made.err) return made.err;
        r.creditMs = 0;
        r.startedAt = S.vt;
        r.pausedMs = 0;
        r.holder = pid;
        for (const x of S.players.values()) x.loud = false; // a fresh hold is a fresh scream window
        // eager (r1 P1-2): bats never bite a lit holder, whatever the step size. An open swoop stays live.
        for (const x of S.attacks.slice()) if (x.targetId === pid && x.creatureId !== CAMAZOTZ_ID) dropAttack(x, 'target-lit');
        log('light-started', { playerId: pid, attemptId: riteId() });
        // The screech: the flame draws ONE flame bat at the spine and the swarm refills to its cap.
        kindleFlameBat();
        if (ph === 'R3') while (S.bats.length < batCap()) spawnBat();
        log('CAMAZOTZ_SCREECH', { banked: r.banked });
        return ok(holdResult(made.ch, { attemptId: riteId(), creditMs: 0, durationMs: lightMs() }));
      }
      case 'finishLight': {
        const d = needAct(); if (d) return d;
        const e = lightPrecheck(cmd); if (e) return e;
        const h = requireOwnHold(pid, LIGHT_KIND, cmd);
        if (h.err) return h.err;
        // Credit never completes by wall time: >= durationMs credited AND silence proven AND a warden present AT RECEIPT.
        if (!kit.rosterStatus().settled) return fail('ROSTER_UNSETTLED', 'wait for disconnected seats to be reconciled');
        if (r.holder !== pid || p.nodeId !== VENT_NODE || !lightHoldOf(pid) ||
            r.creditMs < lightMs() || !allVerified() || !wardenPresent(pid)) {
          plog('light-blocked', { playerId: pid, creditMs: r.creditMs });
          return blocked();
        }
        S.holds.delete(pid);
        r.creditMs = 0;
        r.startedAt = null;
        r.holder = null;
        r.attempt += 1;
        r.banked += 1;
        log('LIGHT_KINDLED', { playerId: pid, banked: r.banked, needed: needed() });
        if (ph === 'R3') {
          if (r.banked >= LIGHT_COUNT) {
            S.boss.damageTaken += STRIKE_DAMAGE; // the ritual contributes base 20 through the same ledger, once, then wins
            S.boss.hp = Math.max(0, S.boss.hp - STRIKE_DAMAGE);
            S.boss.driven = true;
            S.boss.drivenBy = pid;
            S.boss.drivenAt = S.vt;
            damageWindow.clear(S.boss);
            S.boss.outcome = DRIVEN_OFF_OUTCOME;
            S.boss.completedAt = S.vt;
            log('CAMAZOTZ_DRIVEN_OFF', { playerId: pid, outcome: DRIVEN_OFF_OUTCOME });
            return ok({ completed: true, driven: true, outcome: DRIVEN_OFF_OUTCOME, banked: r.banked });
          }
          // The vent closes for the next gap.
          r.ventOpenAt = S.vt + gapMs();
          r.ventAnnounced = false;
          log('VENT_RECLOSED', { banked: r.banked, ventOpensInMs: gapMs() });
        }
        return ok({ banked: r.banked, needed: needed(), completed: false });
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
        // A light holder MAY sidestep (the hold stays); a reviver may not.
        if (S.revives.some((x) => x.reviverId === pid)) return fail('ALREADY_CHANNELLING', 'already performing a revive');
        const aimed = S.attacks.filter((a) => a.targetId === pid && a.gen === S.stopGeneration);
        if (!aimed.length) return fail('NO_CHARGE', 'no bat attack is aimed at you');
        const close = aimed.filter((a) => a.hitAt - S.vt <= SIDESTEP_WINDOW_MS);
        if (!close.length) return fail('TOO_EARLY', 'sidestep in the last 500 ms before the hit');
        for (const a of close) dropAttack(a, 'sidestepped');
        return ok({ evaded: close.length });
      }
      case 'strike': {
        const d = needAct(); if (d) return d;
        if (!PLAY.includes(ph)) return fail('WRONG_PHASE', 'strike during a round');
        if (typeof cmd.targetId !== 'string' || !cmd.targetId.trim()) return fail('INVALID_COMMAND', 'targetId required');
        if (cmd.weapon !== undefined && cmd.weapon !== 'sword' && cmd.weapon !== 'punch') return fail('INVALID_COMMAND', 'weapon must be sword or punch');
        if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
        if (p.strikeAt !== null && S.vt - p.strikeAt < STRIKE_COOLDOWN_MS) return fail('COOLDOWN', 'strike is cooling down');
        const dmg = force(S, cmd.weapon === 'punch' ? PUNCH_DAMAGE : STRIKE_DAMAGE);
        const tid = cmd.targetId.trim();
        return tid === 'camazotz' ? strikeCamazotz(pid, p, dmg) : strikeBat(pid, p, tid, dmg);
      }
      case 'revive': {
        const d = needAct(); if (d) return d;
        if (!PLAY.includes(ph)) return fail('WRONG_PHASE', 'no revives outside a round');
        if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
        const t = player(cmd.targetId);
        if (!t || t.id === pid || !t.downed) return fail('NOT_DOWNED', 'target is not down');
        if (!t.connected) return fail('NOT_CONNECTED', 'target player is not connected');
        if (hops(p.nodeId, t.nodeId) > 1) return fail('WRONG_NODE', 'reach the downed player first');
        S.revives.push({ reviverId: pid, targetId: t.id, startedAt: S.vt, completeAt: S.vt + REVIVE_MS });
        log('revive-started', { reviverId: pid, targetId: t.id });
        return ok({ completeAt: S.vt + REVIVE_MS });
      }
      case 'cancelRevive': {
        const idx = S.revives.findIndex((x) => x.reviverId === pid);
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
    const live = liveLightHold();
    if (live && live.playerId === pid) roles.push('holder');
    else if (live && !S.solo) {
      if (isPublicWarden(player(pid), live.playerId)) roles.push('warden');
    }
    return roles;
  }

  function ritualView() {
    const r = S.rite;
    const live = liveLightHold();
    const req = requiredSeats();
    const ph = activeLogicalPhase();
    return {
      ventNodeId: VENT_NODE,
      attemptId: riteId(),
      banked: r.banked,
      needed: needed(),
      durationMs: lightMs(),
      creditMs: live ? r.creditMs : 0,
      holderId: live ? live.playerId : null,
      ventOpen: ventOpen(),
      ventOpensInMs: ph === 'R3' && r.ventOpenAt !== null && S.vt < r.ventOpenAt ? r.ventOpenAt - S.vt : 0,
      silence: live ? {
        required: req.length,
        verified: req.filter((p) => verifiedAt(p, S.vt)).length,
        ok: allVerified(),
        // public and anonymous: a count of unproven seats, never which (r2 P2-3)
        missing: req.filter((p) => !verifiedAt(p, S.vt)).length,
        notice: allVerified() ? null : 'SILENCE_NOT_PROVEN',
      } : null,
      wardenPresent: live ? (S.solo || playersSorted().some((p) => isPublicWarden(p, live.playerId))) : null,
      wardenRequired: Boolean(S.quotas ? S.quotas.warden : S.players.size > 1),
    };
  }

  function getSnapshot(pid, opts) {
    const ph = phase();
    const me = pid ? player(pid) : null;
    const myHold = me ? S.holds.get(me.id) || null : null;
    const suppressed = isSuppressed();
    const hold = myHold ? kit.holdView(myHold) : null;
    if (hold && hold.kind === LIGHT_KIND) {
      hold.remainingMs = Math.max(0, lightMs() - S.rite.creditMs); // self view counts down credited progress
      hold.completeAt = S.vt + hold.remainingMs;
    }
    const d = me ? distMap(me.nodeId) : null;

    const players = playersSorted().map((p) => ({
      id: p.id, name: p.name, nodeId: p.nodeId, connected: p.connected, downed: p.downed, roles: publicRoles(p.id),
    }));

    const nodes = Array.from(S.graph.values()).map((n) => ({
      id: n.id, label: n.label, tags: n.tags.slice(), forbidden: n.forbidden, connections: n.connections.slice(),
    }));

    const enemies = S.bats.map((e) => ({ id: e.id, kind: 'bat', nodeId: e.nodeId, health: e.health, alive: true, flame: Boolean(e.flame) }));
    const strikeTargets = [];
    if (me && !me.downed && PLAY.includes(ph)) {
      for (const e of S.bats) if ((d.has(e.nodeId) ? d.get(e.nodeId) : Infinity) <= STRIKE_RANGE_HOPS) strikeTargets.push(e.id);
      if (ph === 'R3' && !suppressed && !isDone() && (d.has(CAMAZOTZ_NODE) ? d.get(CAMAZOTZ_NODE) : Infinity) <= STRIKE_RANGE_HOPS) strikeTargets.push('camazotz');
    }

    const snap = {
      type: 'snapshot',
      scenarioId: SCENARIO_ID,
      at: S.vt,
      stopGeneration: S.stopGeneration,
      round: { id: 'CAMAZOTZ', scenarioId: SCENARIO_ID, state: ph, complete: TERMINAL.includes(ph) && ph !== 'STOPPED' },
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
        inventory: [],
        nearbyItems: [],
        lightReadyInMs: me.lightReadyAt === null ? 0 : Math.max(0, me.lightReadyAt - S.vt),
        // Own microphone proof only: never another seat's.
        mic: {
          verified: S.rite.holder !== null && liveLightHold() ? verifiedAt(me, S.vt) : null,
          lastSampleAgeMs: me.soundAt === null ? null : S.vt - me.soundAt,
        },
        hold,
      } : null,
      players,
      nodes,
      camazotz: {
        nodeId: CAMAZOTZ_NODE,
        hp: S.boss.hp,
        maxHp: S.boss.maxHp,
        hpVestigial: true,
        suppressed,
        suppressedRemainingMs: suppressed ? Math.max(0, S.boss.suppressedUntil - S.vt) : 0,
        suppressionThreshold: SUPPRESS_DAMAGE,
        recoveries: S.boss.recoveries,
        driven: S.boss.driven,
        outcome: S.boss.outcome,
      },
      creature: { species: 'bat-vampire', nodeId: CAMAZOTZ_NODE, frozen: true },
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
        ritual: ritualView(),
        batCount: S.bats.length,
        breather: ph.startsWith('BREATHER') ? { remainingMs: Math.max(0, BREATHER_MS - S.breatherElapsed) } : null,
        wave: activeLogicalPhase() === 'R2' ? { index: S.rd.wave, total: R2_WAVES } : null,
        enemies,
        strikeTargets,
        attacks: S.attacks.map((a) => ({ id: a.id, creatureId: a.creatureId, targetId: a.targetId, hitInMs: Math.max(0, a.hitAt - S.vt) })),
        revives: S.revives.map((x) => ({ reviverId: x.reviverId, targetId: x.targetId, remainingMs: Math.max(0, x.completeAt - S.vt) })),
      },
    };
    if (opts && opts.director === true) {
      // Director/host view only: the private log and the seat proof table. Never served to a player.
      snap.director = {
        privateLog: clone(S.privateLog),
        sound: playersSorted().map((p) => ({ id: p.id, soundAt: p.soundAt, sampledAtMs: p.sampledAtMs, loud: p.loud })),
      };
    }
    return snap;
  }

  // ------------------------------------------------------------ checkpoint / restore
  // Server-private full state: persisted, never served to a client. The result is a deep clone.
  function checkpoint() {
    return clone(Object.assign({ v: 1, scenarioId: SCENARIO_ID, opts: S.opts }, kit.checkpointCore(), {
      N: S.N,
      solo: S.solo,
      quotas: S.quotas,
      rite: S.rite,
      bats: S.bats,
      batSerial: S.batSerial,
      spawnCursor: S.spawnCursor,
      attacks: S.attacks,
      atkN: S.atkN,
      rd: S.rd,
      boss: S.boss,
      revives: S.revives,
      roundDeadlineAt: S.roundDeadlineAt,
      nextBeatAt: S.nextBeatAt,
    }));
  }

  function restore(cp, realNow) {
    const c = clone(typeof cp === 'string' ? JSON.parse(cp) : cp);
    S = build(c.opts);
    kit.restoreCore(c, seatDefaults, realNow);
    S.N = c.N || 0;
    S.solo = Boolean(c.solo);
    S.quotas = c.quotas || null;
    S.rite = Object.assign(freshRite(), c.rite || {});
    S.bats = c.bats || [];
    S.batSerial = c.batSerial || 0;
    S.spawnCursor = c.spawnCursor || 0;
    S.attacks = c.attacks || [];
    S.atkN = c.atkN || 0;
    S.rd = Object.assign(freshRound(), c.rd || {});
    S.boss = Object.assign({}, S.boss, c.boss || {});
    S.revives = c.revives || [];
    S.roundDeadlineAt = c.roundDeadlineAt ?? null;
    S.nextBeatAt = c.nextBeatAt ?? null;
    kit.expireHolds();
    if (!S.hostPaused && !S.stopped) validateChannels();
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
  createCamazotzHaunt,
  createHaunt: createCamazotzHaunt,
  SCENARIO_ID,
  DEFINITION_ID,
  DRIVEN_OFF_OUTCOME,
  RECOVERED_X3_OUTCOME,
  PARTY_WIPED_OUTCOME,
  INSUFFICIENT_ROSTER_OUTCOME,
  ROUND_TIME_UP_OUTCOME,
  VENT_NODE,
  CAMAZOTZ_NODE,
  LIGHT_KIND,
  PLAYABLE_NODES,
  SPAWN_CYCLE,
  MIN_PLAYERS,
  MAX_PLAYERS,
  LIGHT_COUNT,
  LIGHT_MS,
  LIGHT_SOLO_MS,
  PRACTICE_COUNT,
  LIGHT_REBEGIN_MS,
  LIGHT_HOLD_CAP_MS,
  SOUND_GAP_MS,
  LOUD_LEVEL,
  SCREAM_PENALTY_COOLDOWN_MS,
  GAP_MS,
  GAP_SOLO_MS,
  BEAT_MS,
  BEAT_SOLO_MS,
  BAT_CAP_MIN,
  MAX_LIVE_BATS,
  RECOVERY_LOSS,
  ROUND_LIMIT_MS,
  BOSS_HP_PARTY,
  BOSS_HP_SOLO,
  STRIKE_DAMAGE,
  PUNCH_DAMAGE,
  STRIKE_COOLDOWN_MS,
  SUPPRESS_DAMAGE,
  SUPPRESS_WINDOW_MS,
  SUPPRESSED_DURATION_MS,
  BAT_HEALTH,
  BAT_DAMAGE,
  BAT_MOVE_EVERY_MS,
  BAT_ATTACK_EVERY_MS,
  BAT_FIRST_CHECK_MS,
  BAT_STAGGER_STEP_MS,
  BAT_TELL_MS,
  FLAME_BAT_CHECK_MS,
  FLAME_BAT_CHECK_SOLO_MS,
  FLAME_RECHECK_MS,
  BAT_FIRST_CHECK_PARTY_MS,
  SWOOP_FIRST_MS,
  SWOOP_BUDGET_MS,
  SWOOP_SOLO_MS,
  SWOOP_MIN_MS,
  SWOOP_TELL_MS,
  SWOOP_DAMAGE,
  CAMAZOTZ_ID,
  SIDESTEP_WINDOW_MS,
  R1_BAT_COUNT,
  R2_WAVES,
  BATS_PER_WAVE,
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
  quotasFor,
};
