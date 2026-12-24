'use strict';

/*
 * La Llorona / Yurei weeping woman full-haunt authoritative loop director (H4-01.seance-banish, "The Weeping Woman").
 *
 * Pure, clock-injected (`advanceTo(realMs)`), seeded deterministic RNG (no wall clock, no unseeded randomness), built on
 * haunt-kit.js (clock, phases, ALL-STOP, seats, holds, command envelope/replay, judgement gate, checkpoint core, inventory).
 * Binding spec: C:/haunt-work/wave14/specs/H4-01-llorona.md. Tags: LOCKED = owner lock; SOURCE = L02 / the finale slice;
 * DESIGN DRAFT = chosen by the spec, Ian may override.
 *
 * Fiction: a grieving ghost weeps at `mouth` and never chases. She lies (private false hints to ONE viewer each), sends
 * shadows, and drains Sanity from the circle. Nobody wins by killing her. The party holds the circle at `hall` while ONE
 * player carries the keepsake to the mirror (`spine`), presents it, taps "I said her name" (no string is stored or sent) and
 * holds the light for 5000 credited ms. A break resets to Stage 2 with one more lie and one more shadow per player.
 * R3 is five verses of that rite (solo six) with a shadow surge between them, a public-tell grasp that can hit holders, and
 * Sanity that breaks a hold at 0 and regenerates while not holding (spec sections 3, 4).
 * Movement speed NEVER changes (owner lock).
 *
 * Flow: LOBBY -> begin -> PREP -> start -> R1 (3 shadows, tutorial lie) -> BREATHER_1 -> R2 (2 waves x 2 shadows, a real lie
 * beat, circle practice) -> BREATHER_2 -> R3 (the rite) -> COMPLETE | FAILED.
 *
 * Seats: 1 = solo hard, the 5 s mirror hold is the circle (circle quota 0, min retained 1). 2-8 = every retained seat except
 * the caller holds the circle (min retained 2). No solo carry: a multiplayer win always needs 2+ simultaneous roles.
 */

const { buildGraph } = require('./engine.js');
const fixture = require('./fixture.js');
const contract = require('../minotaur-scene/sandbox/contract.cjs');
const CAMP = require('../minotaur-scene/sandbox/content/campaign-lifecycle.cjs');
const { soak, force } = require('./haunt-shop.js');

const {
  createHauntKit, createMulberry32, normalizeNonce, freshNonce, damageWindow, floorMs, clone, fail, ok,
  PLAY, MOVING, TERMINAL, PLAYABLE_NODES,
  HOLD_LEASE_MS, BREATHER_MS, DISCONNECT_GRACE_MS, MAX_PLAYERS, MAX_CATCHUP_MS,
} = require('./haunt-kit.js');

const SCENARIO_ID = 'H4-01.seance-banish'; // SOURCE: slice id
const DEFINITION_ID = 'campaign.tribute-is-due.draft';
const BANISHED_OUTCOME = 'LLORONA_BANISHED';
const RECOVERED_X3_OUTCOME = 'LLORONA_RECOVERED_X3';
const PARTY_WIPED_OUTCOME = 'PARTY_WIPED';
const INSUFFICIENT_ROSTER_OUTCOME = 'INSUFFICIENT_ROSTER';
const ROUND_TIME_UP_OUTCOME = 'ROUND_TIME_UP';

// Room graph roles. SOURCE slice roles: circle = hall, mirror-caller = spine. The rest is DESIGN DRAFT.
const CIRCLE_NODE = 'hall';
const MIRROR_NODE = 'spine';
const KEEPSAKE_NODE = 'corner-a'; // DESIGN DRAFT: forces a carry route away from the circle
const GHOST_NODE = 'mouth'; // DESIGN DRAFT: one hop off the mirror, stationary
const KEEPSAKE_ID = 'keepsake-1';
const SPAWN_CYCLE = ['corner-a', 'corner-b', 'spine']; // repeating shadow spawn order (shared rule)
const ITEM_CAPACITY = 1; // DESIGN DRAFT: the keepsake is the only item

const CIRCLE_KIND = 'llorona-circle';
const LIGHT_KIND = 'llorona-light';

const MIN_PLAYERS = 1; // DESIGN DRAFT (O-1): slice says 2, L02 allows solo hard
const LIGHT_MS = 5000; // SOURCE: slice durationMs 5000
const RITE_IDLE_MS = 15000; // DESIGN DRAFT: present/named abandonment (sage Namer precedent)
const INTENSITY_CAP = 2; // DESIGN DRAFT: bounds "one extra lie, one extra shadow per player"
const BEAT_MS = 15000; // DESIGN DRAFT (pacing r3, was 30000): R3 shadow refill + lie beat cadence
const DRAIN_EVERY_MS = 3000; // SOURCE DRAFT: -20 Sanity per minute in the circle = 1 per 3 s
const DRAIN_SANITY = 1;
// Pacing r3 (measured retune, overseer rulings). DESIGN DRAFT unless noted; every number is tuned by the 40-seed bot runs.
const LIGHT_STAGES = 5; // verses of the light: each a normal 5000 ms credited light hold; the last verse banishes
const SOLO_STAGES_EXTRA = 1; // solo plays 6 verses
const VERSE_RETURNS_KEEPSAKE = true; // a finished non-final verse puts the keepsake back at corner-a (new attempt id)
const SURGE_PER_SEAT = 3; // after each non-final verse: min(N x 3 + 1, SURGE_CAP) shadows at once ...
const SURGE_FLAT = 1;
const SURGE_CAP = 8; // ... so a big party is not buried (4 seats: 13 uncapped, 8 capped)
const SOLO_SURGE_EXTRA = 1; // solo surge = min(4, cap) + 1
const BREAK_BACK_VERSES = 1; // a broken light drops the party back one verse (min verse 1); an abandon keeps the verse
const GHOST_ID = 'llorona'; // the grasp's attacker id (public in tells)
const GRASP_TELL_MS = 1500; // public tell of her grasp
const GRASP_DAMAGE = 20; // HP; damage only, never cancels a hold
const GRASP_SEAT_MS = 55000; // each seat is grasped about once per this long: the ghost grasps every GRASP_SEAT_MS / N (staggered, rotating)
const GRASP_FIRST_MS = 8000; // first grasp this long after R3 entry
const REGEN_EVERY_MS = 1000; // R3 Sanity regeneration tick
const REGEN_SANITY = 5; // +5 per second while NOT holding (a circle holder at 0 Sanity can re-hold once above 0)
const SOLO_DRAIN_SANITY = 3; // solo drain per DRAIN_EVERY_MS tick for the WHOLE verse (carry through light), not only the mirror hold
const CIRCLE_BREAK_SAMPLES = 2; // DESIGN DRAFT: consecutive non-still samples that put hands out of view
const POSE_GAP_MS = 500; // DESIGN DRAFT: max gap between those samples
const LIE_SHOW_MS = 10000; // DESIGN DRAFT: how long a lie stays in the target's private view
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

const SHADOW_HEALTH = 20; // LOCKED swarm
const SHADOW_DAMAGE = 10; // LOCKED swarm
const SHADOW_MOVE_EVERY_MS = 4000;
const SHADOW_ATTACK_EVERY_MS = 6000;
const SHADOW_TELL_MS = 1000;
const HOLD_COOLDOWN_MS = 3000; // DESIGN DRAFT: a circle hold its own holder ended counts only 3 s after the release
const HOLD_COOLDOWN_REASONS = ['cancel', 'released', 'bearer-moved', 'lease-expired', 'hands-out-of-view', 'tracking-lost', 'disconnected'];
const SIDESTEP_WINDOW_MS = 500;
const R1_SHADOW_COUNT = 3;
const R2_WAVES = 2;
const SHADOWS_PER_WAVE = 2;

const PLAYER_HP = 100;
const PLAYER_SANITY = 100;
const REVIVE_MS = 3000;
const REVIVE_HP = 50;
const REVIVE_SANITY = 0;
const TRACKING_IMMUNITY_DELAY_MS = 2500;

// Server-only fiction list: nonsense syllables, never a real name of worship (respect rule).
const LIE_LABELS = ['VEK', 'ZOL', 'MIV', 'RUX', 'PEL', 'KAV', 'TOV', 'NIX'];
const LIE_KINDS = ['fake-voice', 'fake-knock', 'false-name'];
const STOP_REASONS = ['all-stop', 'host-disconnected', 'host-expired'];

const cmpStr = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

function quotasFor(n) {
  if (n <= 1) return { seats: 1, circle: 'mirror-hold', circleHolders: 0, minRetained: 1 };
  return { seats: n, circle: 'all-but-caller', circleHolders: n - 1, minRetained: 2 };
}

function createLloronaHaunt(options = {}) {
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
      cancelPlayerChannels: cancelRevivesBy,
      holdPriority: (ch) => (ch.kind === LIGHT_KIND ? 1 : 0),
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
    phase, activeLogicalPhase, isPlay, log, plog, player, playersSorted, livingSeats,
    isBusy, newHold, holdResult, cancelHold,
    advanceTo, doAllStop, forceAllStop, addPlayer, setConnected, setTrackingState, expireSeats, getLog, getRecentLog,
  } = kit;

  // ------------------------------------------------------------ build / state
  const seatDefaults = () => ({
    nodeId: 'hall', hp: PLAYER_HP, sanity: PLAYER_SANITY, strikeAt: null, lastPoseAt: null, movingSample: false, holdCdUntil: 0,
  });

  const freshRound = () => ({ tutorialStarted: false, wave: 0, lieSent: false, beat: 0 });
  const freshRite = () => ({ verse: 1, step: 'idle', attempt: 1, caller: null, lastAt: null, creditMs: 0, stage: 'stage-3', intensity: 0 });
  const freshKeepsake = () => ({ id: KEEPSAKE_ID, typeId: 'KEEPSAKE', label: 'the keepsake', state: 'STAGED', nodeId: KEEPSAKE_NODE, carriedBy: null });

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
      items: new Map([[KEEPSAKE_ID, freshKeepsake()]]),
      camp: null,
      preStopCamp: null,
      N: 0,
      solo: false,
      quotas: null,
      rite: freshRite(),
      lies: [],
      shadows: [],
      shadowSerial: 0,
      spawnCursor: 0,
      attacks: [],
      atkN: 0,
      rd: freshRound(),
      boss: {
        ...damageWindow.create(), hp: BOSS_HP_PARTY, maxHp: BOSS_HP_PARTY, damageTaken: 0, recoveries: 0,
        banished: false, banishedBy: null, banishedAt: null, outcome: null, completedAt: null,
      },
      revives: [],
      roundDeadlineAt: null,
      nextBeatAt: null,
      nextDrainAt: null,
      nextRegenAt: null,
      nextGraspAt: null,
      graspLastId: null,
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
  const isTargetable = (p) => isAble(p) && !p.trackingImmune;
  const ableHeroes = () => playersSorted().filter(isAble);
  const isSuppressed = () => damageWindow.suppressed(S.boss, S.vt);
  const isBossDone = () => S.boss.banished;
  const soloHard = () => (S.camp ? S.solo : S.players.size <= 1);
  const lobbyQuotas = () => S.quotas || quotasFor(Math.max(1, S.players.size));
  const riteId = () => `rite-a${S.rite.attempt}`;
  const carries = (pid) => kit.inventoryOf(pid).includes(KEEPSAKE_ID);
  const holdsOrdered = () => kit.holdEntriesByPriority().map(([, ch]) => ch);
  const liveAt = (ch, at) => ch.stopGeneration === S.stopGeneration && ch.leaseExpiresAt > at;
  const circleHoldOf = (pid, at = S.vt) => {
    const ch = S.holds.get(pid);
    return ch && ch.kind === CIRCLE_KIND && ch.nodeId === CIRCLE_NODE && liveAt(ch, at) ? ch : null;
  };
  const lightHoldOf = (pid, at = S.vt) => {
    const ch = S.holds.get(pid);
    return ch && ch.kind === LIGHT_KIND && liveAt(ch, at) ? ch : null;
  };
  const isLit = (pid) => Boolean(lightHoldOf(pid));
  // Shadows never hit a lit hero. Her grasp may (damage only); ONLY the final verse's light hold is immune to it.
  const coveredByLight = (a) => isLit(a.targetId) && (a.creatureId !== GHOST_ID || isFinalVerse());
  // R3 pressure follows the heroes still living, not the party that started.
  const rosterN = () => Math.max(1, livingSeats().length);
  // In the circle: a live circle hold, or (solo only) the mirror hold that stands as the circle.
  const inCircle = (p, at = S.vt) => Boolean(circleHoldOf(p.id, at)) || (S.solo && Boolean(lightHoldOf(p.id, at)));
  const shadowCap = () => rosterN() * (1 + S.rite.intensity);
  const stagesTotal = () => LIGHT_STAGES + (S.solo ? SOLO_STAGES_EXTRA : 0);
  const isFinalVerse = () => S.rite.verse >= stagesTotal();
  const surgeLive = () => S.shadows.filter((e) => e.surge).length;
  const graspGapMs = () => Math.floor(GRASP_SEAT_MS / rosterN());
  // Solo has no circle: the whole verse (carry, present, name, light) stands as the haunting that drains it.
  const inSoloVerse = (p) => S.solo && (carries(p.id) || S.rite.step !== 'idle');
  // "Holding" = what drains and what blocks regeneration: a live circle hold, or (solo) the verse in progress.
  const isHolding = (p) => (S.solo ? inSoloVerse(p) : Boolean(circleHoldOf(p.id)));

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

  // ------------------------------------------------------------ circle
  // How long until this seat's live hold counts again after a hold it ended itself.
  const readyInMs = (p) => Math.max(0, p.holdCdUntil - S.vt);
  // Every retained seat except the caller must hold the circle, live and able. Solo: the mirror hold is the circle.
  function circleComplete(at = S.vt, caller = S.rite.caller) {
    if (S.solo) return true;
    const need = playersSorted().filter((p) => p.id !== caller);
    if (!need.length) return false;
    return need.every((p) => isAble(p) && circleHoldOf(p.id, at) && at >= p.holdCdUntil);
  }

  // ------------------------------------------------------------ the rite (keepsake, name, light)
  function returnKeepsake() {
    const it = S.items.get(KEEPSAKE_ID);
    it.state = 'STAGED';
    it.nodeId = KEEPSAKE_NODE;
    it.carriedBy = null;
  }

  function newAttempt() {
    const r = S.rite;
    r.attempt += 1;
    r.step = 'idle';
    r.caller = null;
    r.lastAt = null;
    r.creditMs = 0;
  }

  // No penalty: the attempt never reached the light.
  function abandonRite(reason) {
    const r = S.rite;
    if (r.step !== 'present' && r.step !== 'named') return false;
    cancelHold(r.caller, 'rite-abandoned');
    returnKeepsake();
    newAttempt();
    log('RITE_ABANDONED', { attempt: r.attempt, reason });
    return true;
  }

  // A break: from the light step only. Stage returns to 2, intensity +1 (cap), one more shadow per player at once.
  function breakRite(reason) {
    const r = S.rite;
    if (r.step !== 'light') return false;
    const caller = r.caller;
    r.step = 'named'; // guards re-entry through onHoldCancelled
    if (caller) cancelHold(caller, 'rite-broken');
    returnKeepsake();
    newAttempt();
    r.stage = 'stage-2';
    r.verse = Math.max(1, r.verse - BREAK_BACK_VERSES);
    if (r.intensity < INTENSITY_CAP) {
      r.intensity += 1;
      for (let i = 0, n = rosterN(); i < n; i += 1) spawnShadow();
    }
    log('STAGE_RESET', { stage: 2, attempt: r.attempt, intensity: r.intensity, verse: r.verse, reason });
    return true;
  }

  function riteCheck() {
    const r = S.rite;
    if (activeLogicalPhase() !== 'R3' || isBossDone() || r.step === 'idle') return;
    const c = r.caller ? player(r.caller) : null;
    const callerOk = Boolean(c && isAble(c) && c.nodeId === MIRROR_NODE && carries(c.id));
    if (r.step === 'light') {
      if (!callerOk || !lightHoldOf(r.caller)) breakRite('light-lost');
      else if (!circleComplete()) breakRite('circle-broken');
    } else if (!callerOk) abandonRite('caller-lost');
  }

  // Credit for the interval just elapsed, judged on the state that held across it: the light hold is live AND the circle is
  // complete. The kit splits the step at every lease deadline, so the last millisecond before a drop still earns credit.
  function bankCredit(dt) {
    const r = S.rite;
    if (dt <= 0 || phase() !== 'R3' || isBossDone() || r.step !== 'light') return;
    const from = S.vt - dt;
    if (damageWindow.suppressed(S.boss, from)) return; // no light credit while she is suppressed
    if (lightHoldOf(r.caller, from) && circleComplete(from)) r.creditMs = Math.min(LIGHT_MS, r.creditMs + dt);
  }

  function onHoldCancelled(ch, pid, reason) {
    const p = player(pid);
    if (p && ch.kind === CIRCLE_KIND && HOLD_COOLDOWN_REASONS.includes(reason)) p.holdCdUntil = S.vt + HOLD_COOLDOWN_MS;
    if (ch.kind !== LIGHT_KIND) return;
    S.rite.creditMs = 0;
  }

  // ------------------------------------------------------------ lies (private reveal)
  // Content, targets and timing come ONLY from seed, matchNonce, round, beat and the public able roster.
  // Always a false claim when issued. fake-voice names a teammate at a node they are NOT at (positions are public, so the
  // schedule still depends on public state only); solo has no teammate, so its voice is a stranger (claimPlayerId null) calling
  // from a node other than the viewer's own. Every kind draws the same number of ints, so the stream never shifts.
  function makeLie(rng, viewerId, id, tutorial) {
    const kind = LIE_KINDS[rng.int(LIE_KINDS.length)];
    const others = playersSorted().map((p) => p.id).filter((x) => x !== viewerId);
    const who = others.length ? others[rng.int(others.length)] : null;
    const label = LIE_LABELS[rng.int(LIE_LABELS.length)];
    const avoid = kind !== 'fake-voice' ? null : who !== null ? player(who).nodeId : player(viewerId).nodeId;
    const nodes = PLAYABLE_NODES.filter((n) => n !== avoid);
    const claimNodeId = nodes[rng.int(nodes.length)];
    return {
      id, viewerId, kind, claimNodeId, tutorial: Boolean(tutorial),
      claimPlayerId: kind === 'fake-voice' ? who : null,
      label: kind === 'false-name' ? label : null,
      issuedAt: S.vt, expiresAt: S.vt + LIE_SHOW_MS,
    };
  }

  const lieRng = (round, beat) => createMulberry32(S.opts.seed, (S.opts.matchNonce + Math.imul(round * 131 + beat, 7919) + 104729) | 0);

  function pruneLies() { S.lies = S.lies.filter((l) => l.expiresAt > S.vt && S.players.has(l.viewerId)); }

  function issueLies(round, beat, quota) {
    pruneLies();
    const rng = lieRng(round, beat);
    const pool = ableHeroes().filter((p) => !p.trackingImmune).map((p) => p.id);
    const n = Math.min(quota, pool.length);
    const picked = [];
    for (let k = 0; k < n; k += 1) picked.push(pool.splice(rng.int(pool.length), 1)[0]);
    picked.forEach((vid, k) => {
      const lie = makeLie(rng, vid, `lie-r${round}-b${beat}-${k}`, false);
      S.lies.push(lie);
      plog('lie-issued', { id: lie.id, viewerId: vid, kind: lie.kind, claimNodeId: lie.claimNodeId, claimPlayerId: lie.claimPlayerId, label: lie.label });
    });
    // Public count: the quota capped by the PUBLIC able roster (connected, not down). Never the private tracking pool.
    const publicAble = playersSorted().filter((p) => p.connected && !p.downed).length;
    log('GHOST_WHISPERS', { beat, lies: Math.min(quota, publicAble) });
    return n;
  }

  function issueTutorialLie(viewerId) {
    pruneLies();
    const lie = makeLie(lieRng(1, 0), viewerId, 'lie-r1-b0-0', true);
    S.lies.push(lie);
    plog('lie-issued', { id: lie.id, viewerId, kind: lie.kind, claimNodeId: lie.claimNodeId, claimPlayerId: lie.claimPlayerId, label: lie.label, tutorial: true });
    log('GHOST_WHISPERS', { beat: 0, lies: 1, tutorial: true });
  }

  // ------------------------------------------------------------ shadows
  function spawnShadow(surge = false) {
    const nodes = SPAWN_CYCLE.filter((id) => S.graph.get(id) && !S.graph.get(id).forbidden);
    const nodeId = nodes[S.spawnCursor % nodes.length];
    S.spawnCursor += 1;
    S.shadowSerial += 1; // public spawn serial, independent of every private draw
    const e = {
      id: `shadow-${S.shadowSerial}`, serial: S.shadowSerial, surge: Boolean(surge), nodeId, health: SHADOW_HEALTH, spawnedAt: S.vt,
      nextMoveAt: S.vt + SHADOW_MOVE_EVERY_MS, nextAtkAt: S.vt + SHADOW_ATTACK_EVERY_MS,
    };
    S.shadows.push(e);
    log('shadow-spawned', { enemyId: e.id, nodeId });
    return e;
  }
  const shadowById = (id) => S.shadows.find((e) => e.id === id) || null;

  function dropAttack(a, reason) {
    const idx = S.attacks.indexOf(a);
    if (idx !== -1) S.attacks.splice(idx, 1);
    log('attack-cancelled', { id: a.id, creatureId: a.creatureId, targetId: a.targetId, reason });
  }
  function dropAttacksAimedAt(pid, reason) {
    for (const a of S.attacks.slice()) if (a.targetId === pid) dropAttack(a, reason);
  }

  // A hero in an active light hold is never a valid shadow target (the brute re-board lesson): it can never be the only
  // valid target of an unavoidable hit that would make the objective impossible.
  function nearestTargets(fromNode, maxHops, includeLit) {
    const d = distMap(fromNode);
    return playersSorted().filter(isTargetable).filter((p) => includeLit || !isLit(p.id))
      .map((p) => ({ p, dist: d.has(p.nodeId) ? d.get(p.nodeId) : Infinity }))
      .filter((x) => x.dist <= maxHops)
      .sort((a, b) => (a.dist - b.dist) || cmpStr(a.p.nodeId, b.p.nodeId) || cmpStr(a.p.id, b.p.id));
  }

  function moveShadow(e) {
    const near = nearestTargets(e.nodeId, Infinity, true);
    if (!near.length || near[0].dist === 0) return;
    const toTarget = distMap(near[0].p.nodeId);
    const here = toTarget.get(e.nodeId);
    const hopsTo = S.graph.get(e.nodeId).connections.filter((n) => S.graph.get(n) && !S.graph.get(n).forbidden)
      .filter((n) => toTarget.get(n) === here - 1).sort(cmpStr);
    if (!hopsTo.length) return;
    e.nodeId = hopsTo[0];
    log('enemy-moved', { enemyId: e.id, nodeId: e.nodeId });
  }

  function startShadowAttack(e) {
    const near = nearestTargets(e.nodeId, 1, false);
    if (!near.length) return; // skipped: nobody valid in reach
    const t = near[0].p;
    const atk = { id: `atk-${++S.atkN}`, creatureId: e.id, targetId: t.id, lockedNode: t.nodeId, startedAt: S.vt, hitAt: S.vt + SHADOW_TELL_MS, gen: S.stopGeneration };
    S.attacks.push(atk);
    log('attack-started', { id: atk.id, creatureId: e.id, targetId: t.id, hitInMs: SHADOW_TELL_MS });
  }

  function resolveDueAttacks() {
    for (const a of S.attacks.slice().sort((x, y) => (x.hitAt - y.hitAt) || cmpStr(x.id, y.id))) {
      if (!S.attacks.includes(a)) continue;
      const ghost = a.creatureId === GHOST_ID;
      const e = ghost ? null : shadowById(a.creatureId);
      const t = player(a.targetId);
      if (a.gen !== S.stopGeneration) dropAttack(a, 'stop-generation');
      else if (!ghost && !e) dropAttack(a, 'enemy-dead');
      else if (!t || !t.connected || t.downed || t.trackingImmune) dropAttack(a, 'target-incapacitated');
      else if (coveredByLight(a)) dropAttack(a, 'target-lit');
      else if (S.vt >= a.hitAt) {
        S.attacks.splice(S.attacks.indexOf(a), 1);
        if (t.nodeId === a.lockedNode && (ghost || hops(e.nodeId, t.nodeId) <= 1)) {
          log('attack-resolved', { id: a.id, creatureId: a.creatureId, targetId: t.id, outcome: 'hit' });
          if (ghost) damage(t.id, GRASP_DAMAGE, 'llorona-grasp', { keepHold: true }); // damage only: a hit never cancels a hold
          else if (circleHoldOf(t.id)) shaken(t, SHADOW_DAMAGE); // the circle protects the body; the grief takes the mind
          else damage(t.id, SHADOW_DAMAGE, 'shadow-attack');
        } else {
          log('attack-resolved', { id: a.id, creatureId: a.creatureId, targetId: t.id, outcome: 'missed' });
        }
      }
      if (!PLAY.includes(phase())) return;
    }
  }

  function scheduleShadows() {
    for (const e of S.shadows.slice().sort((a, b) => a.serial - b.serial)) {
      if (S.vt >= e.nextAtkAt) {
        e.nextAtkAt = S.vt + SHADOW_ATTACK_EVERY_MS;
        if (!S.attacks.some((a) => a.creatureId === e.id)) startShadowAttack(e);
      }
      if (S.vt >= e.nextMoveAt) {
        e.nextMoveAt = S.vt + SHADOW_MOVE_EVERY_MS;
        if (!S.attacks.some((a) => a.creatureId === e.id)) moveShadow(e);
      }
    }
  }

  // ------------------------------------------------------------ damage / down / revive
  function shaken(p, amount) {
    p.sanity = Math.max(0, p.sanity - amount);
    log('hit', { playerId: p.id, source: 'shadow-attack', sanityOnly: true });
    sanityBreak();
  }

  // No passive carry: a holder at 0 Sanity loses the hold (public reason `sanity-broken`) and can re-hold once Sanity is above 0.
  // Solo: the mirror hold is the circle. R3 only (R2 is free practice).
  function sanityBreak() {
    if (phase() !== 'R3') return;
    for (const p of playersSorted()) {
      if (p.sanity > 0) continue;
      const ch = S.solo ? lightHoldOf(p.id) : circleHoldOf(p.id);
      if (ch) cancelHold(p.id, 'sanity-broken');
    }
  }

  // keepHold (her grasp): the damage lands, the hold and revive survive. Reaching 0 HP downs the hero, which ends them.
  function damage(pid, amount, source, opts = {}) {
    const p = player(pid);
    if (!p || p.downed || !isPlay() || !Number.isInteger(amount) || amount <= 0) return false;
    p.hp = Math.max(0, p.hp - soak(p, amount));
    log('hit', { playerId: pid, source });
    if (!opts.keepHold) {
      cancelHold(pid, 'bearer-damaged'); // positive HP damage interrupts the actor's channel
      cancelRevivesBy(pid, 'bearer-damaged');
    }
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

  // ------------------------------------------------------------ ghost damage ledger, suppression, beats, drain
  function suppressGhost(by) {
    S.lies = []; // her voice falters: every lie currently shown disappears (each only from its own viewer's private view)
    for (const a of S.attacks.filter((x) => x.creatureId === GHOST_ID)) dropAttack(a, 'suppressed'); // a stun cancels her open grasp, inside the command
    log('llorona-suppressed', { by, durationMs: SUPPRESSED_DURATION_MS });
  }

  function expireSuppression() {
    if (damageWindow.recover(S.boss, S.vt, S.boss)) {
      S.boss.recoveries += 1;
      log('llorona-recovered', { recoveries: S.boss.recoveries });
    }
  }

  function drainTick() {
    const ph = phase();
    if (ph !== 'R3' || S.nextDrainAt === null || S.vt < S.nextDrainAt) return;
    S.nextDrainAt += DRAIN_EVERY_MS;
    while (S.nextDrainAt <= S.vt) S.nextDrainAt += DRAIN_EVERY_MS;
    if (ph === 'R3' && (isSuppressed() || isBossDone())) return; // a suppressed tick is skipped, never banked
    for (const p of playersSorted()) {
      if (p.downed || !p.connected) continue;
      if (S.solo) { if (inSoloVerse(p)) p.sanity = Math.max(0, p.sanity - SOLO_DRAIN_SANITY); } // the whole verse, not only the mirror hold
      else if (inCircle(p)) p.sanity = Math.max(0, p.sanity - DRAIN_SANITY);
    }
    sanityBreak();
  }

  // +5 Sanity per second for every living, connected hero who is NOT holding (R3 only). Never banked while the clock is frozen.
  function regenTick() {
    if (phase() !== 'R3' || S.nextRegenAt === null || S.vt < S.nextRegenAt) return;
    S.nextRegenAt += REGEN_EVERY_MS;
    while (S.nextRegenAt <= S.vt) S.nextRegenAt += REGEN_EVERY_MS;
    if (isBossDone()) return;
    for (const p of playersSorted()) {
      if (p.downed || !p.connected || isHolding(p)) continue;
      p.sanity = Math.min(PLAYER_SANITY, p.sanity + REGEN_SANITY);
    }
  }

  // Her grasp: one open at a time, one seat per grasp in a rotation (staggered, never a shared beat), 1500 ms public tell, 20 HP.
  // Skipped while suppressed (never banked). The final verse's light hold is the only immune seat.
  function graspTick() {
    if (phase() !== 'R3' || S.nextGraspAt === null || S.vt < S.nextGraspAt || isBossDone()) return;
    S.nextGraspAt += graspGapMs();
    while (S.nextGraspAt <= S.vt) S.nextGraspAt += graspGapMs();
    if (isSuppressed()) { log('llorona-grasp-skipped', { reason: 'suppressed' }); return; }
    if (S.attacks.some((a) => a.creatureId === GHOST_ID)) return;
    // Every able seat takes a turn, holders included: a hold cannot dodge, so a seat that only holds is slowly worn down.
    // A tracking blip never skips her: only the anti-cheat immunity does.
    const pool = playersSorted().filter((p) => p.connected && !p.downed && !p.trackingImmune).filter((p) => !(isFinalVerse() && isLit(p.id)));
    if (!pool.length) return;
    const t = pool.find((p) => S.graspLastId === null || cmpStr(p.id, S.graspLastId) > 0) || pool[0];
    S.graspLastId = t.id;
    const atk = { id: `atk-${++S.atkN}`, creatureId: GHOST_ID, targetId: t.id, lockedNode: t.nodeId, startedAt: S.vt, hitAt: S.vt + GRASP_TELL_MS, gen: S.stopGeneration };
    S.attacks.push(atk);
    log('attack-started', { id: atk.id, creatureId: GHOST_ID, targetId: t.id, hitInMs: GRASP_TELL_MS });
  }

  function beat() {
    if (phase() !== 'R3' || S.nextBeatAt === null || S.vt < S.nextBeatAt || isBossDone()) return;
    S.nextBeatAt += BEAT_MS;
    while (S.nextBeatAt <= S.vt) S.nextBeatAt += BEAT_MS; // a missed beat is never caught up
    if (isSuppressed()) { log('llorona-beat-skipped', { reason: 'suppressed' }); return; }
    S.rd.beat += 1;
    while (S.shadows.length < shadowCap()) spawnShadow(); // refill, never accumulate
    issueLies(3, S.rd.beat, 1 + S.rite.intensity);
  }

  // ------------------------------------------------------------ holds / channels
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
    const frozen = STOP_REASONS.includes(reason);
    if (frozen) {
      // No attempt penalty from stop cleanup: a running light step falls back to named, everybody re-holds on resume.
      if (S.rite.step === 'light') { S.rite.step = 'named'; S.rite.creditMs = 0; S.rite.lastAt = S.vt; }
    } else {
      if (S.attacks.length) log('attacks-cancelled', { reason: reason || 'channels-cancelled', count: S.attacks.length });
      S.attacks = [];
    }
    if (reason) log('channels-cancelled', { reason });
  }

  function validateChannels() {
    const ph = phase();
    for (const ch of holdsOrdered()) {
      const p = player(ch.playerId);
      let good = Boolean(p && isAble(p) && PLAY.includes(ph) && !isBossDone() && p.nodeId === ch.nodeId && liveAt(ch, S.vt));
      if (good && ch.kind === CIRCLE_KIND) good = (ph === 'R2' || ph === 'R3') && !S.solo && ch.nodeId === CIRCLE_NODE;
      else if (good && ch.kind === LIGHT_KIND) {
        good = ph === 'R3' && ch.nodeId === MIRROR_NODE && S.rite.step === 'light' && S.rite.caller === ch.playerId && carries(p.id);
      } else if (good) good = false;
      if (!good) cancelHold(ch.playerId, 'invalidated');
    }
    riteCheck();
    S.revives = S.revives.filter((r) => {
      const good = reviveValid(r);
      if (!good) log('revive-cancelled', { reviverId: r.reviverId, targetId: r.targetId, reason: 'invalidated' });
      return good;
    });
  }

  // Sage-style: an explicit channel id is required, including for the non-timed circle release.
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
  // PARTY_WIPED, INSUFFICIENT_ROSTER, scenario loss (LLORONA_RECOVERED_X3), then any win.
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
    S.shadows = [];
    S.attacks = [];
    S.lies = [];
    S.rite = freshRite();
    returnKeepsake();
    damageWindow.clear(S.boss);
    S.spawnCursor = 0;
    S.nextBeatAt = null;
    S.nextDrainAt = null;
    S.nextRegenAt = null;
    S.nextGraspAt = null;
    S.graspLastId = null;
    for (const p of playersSorted()) { p.strikeAt = null; p.lastPoseAt = null; p.movingSample = false; }
    if (round === 1) {
      for (let i = 0; i < R1_SHADOW_COUNT; i += 1) spawnShadow();
    } else if (round === 2) {
      S.rd.wave = 1;
      for (let i = 0; i < SHADOWS_PER_WAVE; i += 1) spawnShadow();
    } else {
      for (let i = 0, n = rosterN(); i < n; i += 1) spawnShadow();
      S.nextBeatAt = S.vt + BEAT_MS;
      S.nextDrainAt = S.vt + DRAIN_EVERY_MS;
      S.nextRegenAt = S.vt + REGEN_EVERY_MS;
      S.nextGraspAt = S.vt + GRASP_FIRST_MS;
      log('llorona-finale-ready', { circleNode: CIRCLE_NODE, mirrorNode: MIRROR_NODE, ghostNode: GHOST_NODE, keepsakeNode: KEEPSAKE_NODE, lightMs: LIGHT_MS });
    }
  }

  function reportClear(round) {
    S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep[`R${round}`], { complete: true }, S.real);
    S.breatherElapsed = 0;
    cancelChannels('round-cleared');
    S.shadows = [];
    S.lies = [];
    damageWindow.clear(S.boss);
    S.rite = freshRite();
    returnKeepsake();
    S.roundDeadlineAt = null;
    S.nextBeatAt = null;
    S.nextDrainAt = null;
    S.nextRegenAt = null;
    S.nextGraspAt = null;
    for (const p of playersSorted()) {
      p.hp = PLAYER_HP;
      p.sanity = PLAYER_SANITY;
      p.downed = false;
      // Keep the phone's physical node across the breather and the next round.
      p.strikeAt = null;
      p.lastPoseAt = null;
      p.movingSample = false;
    }
    log('round-cleared', { round });
  }

  function checkProgress() {
    const ph = phase();
    if (!kit.canScheduleActions()) return;
    if (ph === 'R1') {
      if (S.shadows.length === 0 && S.rd.tutorialStarted) reportClear(1);
    } else if (ph === 'R2') {
      if (S.rd.wave === 1 && S.shadows.length === 0) {
        S.rd.wave = 2;
        for (let i = 0; i < SHADOWS_PER_WAVE; i += 1) spawnShadow();
        S.rd.beat += 1;
        issueLies(2, S.rd.beat, 1); // wave two starts one REAL lie beat
        S.rd.lieSent = true;
      }
      if (S.rd.wave === 2 && S.shadows.length === 0 && S.rd.lieSent) reportClear(2);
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
    // The kit calls progress after the last seat change and its loss verdict.
    if (!kit.canScheduleActions()) return;
    beat();
    graspTick();
    scheduleShadows();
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
      kit.releaseCarriedItems(p); // the keepsake falls where they fall
      log('downed', { playerId: p.id, source: info.source });
    } else if (info.change === 'revive') {
      p.hp = REVIVE_HP;
      p.sanity = REVIVE_SANITY;
      log('revived', { playerId: p.id, by: info.by });
    } else if (info.recovered) {
      log('tracking-recovered', { playerId: p.id });
    } else if (info.lost) {
      p.lastPoseAt = null;
      p.movingSample = false;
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
    // Settle all simultaneous hits and revives before judging losses and then objective progress.
    kit.batch(() => {
      const r = S.rite;
      if ((r.step === 'present' || r.step === 'named') && r.lastAt !== null && S.vt >= r.lastAt + RITE_IDLE_MS) abandonRite('inactive');
      activateDueTrackingImmunities();
      resolveDueAttacks();
      drainTick();
      regenTick();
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
    const r = S.rite;
    if ((r.step === 'present' || r.step === 'named') && r.lastAt !== null) edge(r.lastAt + RITE_IDLE_MS);
    for (const rv of S.revives) edge(rv.completeAt);
    for (const a of S.attacks) edge(a.hitAt);
    for (const e of S.shadows) { action(e.nextMoveAt); action(e.nextAtkAt); }
    if (phase() === 'R3' && !isBossDone() && S.nextBeatAt !== null) action(S.nextBeatAt);
    if (phase() === 'R3' && !isBossDone() && S.nextDrainAt !== null) edge(S.nextDrainAt);
    if (phase() === 'R3' && !isBossDone() && S.nextRegenAt !== null) edge(S.nextRegenAt);
    if (phase() === 'R3' && !isBossDone() && S.nextGraspAt !== null) action(S.nextGraspAt);
  }

  // A safety resume re-announces the same targets for the full tell. A host reconnect simply thaws the clock.
  function retelegraph() {
    kit.retelegraph(S.attacks, (a) => (a.creatureId === GHOST_ID ? GRASP_TELL_MS : SHADOW_TELL_MS));
    if (S.attacks.length) log('attacks-retelegraphed', { count: S.attacks.length });
  }

  // ------------------------------------------------------------ roster / connection / seat expiry
  function afterJoin(id) {
    S.boss.maxHp = soloHard() ? BOSS_HP_SOLO : BOSS_HP_PARTY;
    S.boss.hp = S.boss.maxHp;
    return { playerId: id, nodeId: 'hall', soloHard: soloHard(), soloNotice: soloHard() ? 'solo: hard' : null };
  }

  function onConnectionChanged({ player: p, connected, hostDrop }) {
    p.lastPoseAt = null;
    p.movingSample = false;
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
    S.lies = S.lies.filter((l) => l.viewerId !== p.id);
    dropAttacksAimedAt(p.id, 'seat-expired');
  }

  const expireSeat = (pid, real) => expireSeats([pid], real);

  // ------------------------------------------------------------ commands
  function startHold(pid, kind, nodeId, durationMs) {
    const { ch, err } = newHold(pid, kind, nodeId, durationMs);
    if (err) return { err };
    return { ch };
  }

  function strikeGhost(pid, p, dmg) {
    if (phase() !== 'R3') return fail('WRONG_PHASE', 'the weeping woman can only be struck in R3');
    if (isBossDone()) return fail('ALREADY_COMPLETED', 'she is already at rest');
    if (hops(p.nodeId, GHOST_NODE) > STRIKE_RANGE_HOPS) return fail('OUT_OF_RANGE', 'too far from her');
    if (isSuppressed()) return fail('LLORONA_SUPPRESSED', 'she is suppressed; damage is rejected');
    S.boss.damageTaken += dmg; // vestigial HP: tracked, never lethal, never the win
    S.boss.hp = Math.max(0, S.boss.hp - dmg);
    const { crossed: suppressedNow } = damageWindow.record(S.boss, S.vt, pid, dmg, {
      threshold: SUPPRESS_DAMAGE, windowMs: SUPPRESS_WINDOW_MS, durationMs: SUPPRESSED_DURATION_MS,
    });
    if (suppressedNow) suppressGhost(pid);
    p.strikeAt = S.vt;
    log('llorona-struck', { playerId: pid, suppressed: isSuppressed() });
    return ok({ targetId: 'llorona', damage: dmg, suppressedNow, suppressed: isSuppressed() });
  }

  function strikeShadow(pid, p, tid, dmg) {
    const ph = phase();
    if (!PLAY.includes(ph)) return fail('WRONG_PHASE', 'no shadows to strike right now');
    const e = shadowById(tid);
    if (!e) return fail('NOT_FOUND', 'that target is not here');
    if (hops(p.nodeId, e.nodeId) > STRIKE_RANGE_HOPS) return fail('OUT_OF_RANGE', 'too far from the target');
    p.strikeAt = S.vt;
    e.health = Math.max(0, e.health - dmg);
    const dead = e.health === 0;
    log('enemy-struck', { playerId: pid, targetId: e.id, dead });
    if (dead) {
      S.shadows.splice(S.shadows.indexOf(e), 1);
      for (const a of S.attacks.filter((x) => x.creatureId === e.id)) dropAttack(a, 'enemy-dead');
      if (ph === 'R1' && !S.rd.tutorialStarted) { S.rd.tutorialStarted = true; issueTutorialLie(pid); } // first death = tutorial lie
    }
    return ok({ targetId: e.id, damage: dmg, remainingHealth: e.health, dead });
  }

  // A finished NON-final verse: the keepsake goes back to corner-a under a new attempt id, the verse counter advances and a surge of
  // shadows rises at once: min(N x 3 + 1, cap), +1 solo. The light cannot be raised again until every surge shadow is dead.
  function finishVerse(pid) {
    const r = S.rite;
    const done = r.verse;
    if (VERSE_RETURNS_KEEPSAKE) {
      returnKeepsake();
      newAttempt();
    } else {
      r.step = 'named';
      r.lastAt = null;
    }
    r.verse += 1;
    r.stage = 'stage-3';
    const k = Math.min(Math.min(rosterN() * SURGE_PER_SEAT + SURGE_FLAT, SURGE_CAP) + (S.solo ? SOLO_SURGE_EXTRA : 0), options.enemyCap ? options.enemyCap() : Infinity); // a small room holds fewer
    for (let i = 0; i < k; i += 1) spawnShadow(true);
    log('VERSE_DONE', { playerId: pid, verse: done, of: stagesTotal(), surge: k });
    return ok({ completed: false, verseDone: true, verse: r.verse, of: stagesTotal(), surge: k, attemptId: riteId(), nodeId: MIRROR_NODE });
  }

  // Ritual commands carry the public attempt id: a delayed or replayed answer never reaches another attempt.
  function ritePrecheck(cmd) {
    if (phase() !== 'R3') return fail('WRONG_PHASE', 'the rite is performed in R3');
    if (typeof cmd.attemptId !== 'string' || !cmd.attemptId.trim()) return fail('INVALID_COMMAND', 'attemptId required');
    if (cmd.attemptId !== riteId()) return fail('STALE_ATTEMPT', 'this attempt has ended');
    if (isBossDone()) return fail('ALREADY_COMPLETED', 'she is already at rest');
    return null;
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
    const needAct = () => (p.downed ? fail('PLAYER_DOWNED', 'you are down') : null);
    const blocked = () => fail('RITUAL_BLOCKED', 'the rite has not taken hold');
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
          runId: `llorona-${S.opts.roomId}-${S.opts.seed}`,
          hostActorId: S.host,
          layoutId: S.opts.roomId,
          partyAtStart: playersSorted().map((x) => x.id),
          seed: S.opts.seed,
          now: S.real,
        });
        log('begin', { scenarioId: SCENARIO_ID, players: n, bossHpMax: S.boss.maxHp, solo: S.solo, circle: S.quotas.circle, minRetained: S.quotas.minRetained });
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
        p.movingSample = false;
        log('player-moved', { playerId: pid, nodeId: target.id });
        return ok({ nodeId: target.id });
      }
      case 'pickupItem':
      case 'dropItem': {
        const pickup = cmd.type === 'pickupItem';
        // The keepsake is only in play in R3 (it is re-staged when R3 starts): before that it is simply not available.
        const guard = () => needAct() || (isBusy(pid) ? fail('ALREADY_CHANNELLING', 'already performing a hold or revive') : null) ||
          (pickup && activeLogicalPhase() !== 'R3' ? fail('ITEM_UNAVAILABLE', 'that item is not available here') : null);
        const res = pickup ? kit.pickupItem(pid, cmd, { guard, capacity: ITEM_CAPACITY }) : kit.dropItem(pid, cmd, { guard });
        // An item probe must not reveal another hero's inventory or a remote staging node.
        if (res.err && ['UNKNOWN_ITEM', 'ITEM_NOT_STAGED', 'WRONG_NODE', 'ITEM_NOT_CARRIED'].includes(res.err.error.code)) {
          return fail('ITEM_UNAVAILABLE', 'that item is not available here');
        }
        if (res.err) return res.err;
        plog(pickup ? 'item-picked-up' : 'item-dropped', { playerId: pid, itemId: res.item.id, nodeId: p.nodeId });
        return ok({ itemId: res.item.id, inventory: kit.inventoryOf(pid) });
      }
      case 'reportMotion': {
        // Trusted pose-derived stillness only (never a client total): one boolean per pose sample. Hands in view approximation.
        if (typeof cmd.isStill !== 'boolean') return fail('INVALID_COMMAND', 'isStill boolean required');
        if (cmd.isStill) p.movingSample = false;
        else {
          const prev = p.movingSample && p.lastPoseAt !== null && S.vt - p.lastPoseAt <= POSE_GAP_MS ? 1 : 0;
          p.movingSample = true;
          if (prev + 1 >= CIRCLE_BREAK_SAMPLES && inCircle(p)) {
            cancelHold(pid, 'hands-out-of-view');
            p.movingSample = false;
          }
        }
        p.lastPoseAt = S.vt;
        return ok({});
      }
      case 'beginCircle': {
        const d = needAct(); if (d) return d;
        if (ph !== 'R2' && ph !== 'R3') return fail('WRONG_PHASE', 'the circle is held in R2 and R3');
        if (isBossDone()) return fail('ALREADY_COMPLETED', 'she is already at rest');
        if (S.solo) return fail('NOT_REQUIRED', 'solo: the mirror hold stands as the circle');
        if (p.nodeId !== CIRCLE_NODE) return fail('WRONG_NODE', `stand at ${CIRCLE_NODE} to hold the circle`);
        if (ph === 'R3' && p.sanity <= 0) return fail('SANITY_BROKEN', 'too shaken to hold the circle; wait for your Sanity to return'); // your own meter only
        const h = startHold(pid, CIRCLE_KIND, CIRCLE_NODE, 0); // leased, no elapsed completion
        if (h.err) return h.err;
        p.movingSample = false; // only samples at/after the hold start count toward hands-out-of-view
        log('circle-hold-started', { playerId: pid, nodeId: CIRCLE_NODE });
        return ok(holdResult(h.ch));
      }
      case 'finishCircle': {
        const d = needAct(); if (d) return d;
        if (ph !== 'R2' && ph !== 'R3') return fail('WRONG_PHASE', 'the circle is held in R2 and R3');
        const h = requireOwnHold(pid, CIRCLE_KIND, cmd);
        if (h.err) return h.err;
        cancelHold(pid, 'released');
        return ok({ released: true, nodeId: h.ch.nodeId });
      }
      case 'presentKeepsake': {
        const d = needAct(); if (d) return d;
        const e = ritePrecheck(cmd); if (e) return e;
        if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
        if (p.nodeId !== MIRROR_NODE) return fail('WRONG_NODE', `bring the keepsake to ${MIRROR_NODE}`);
        if (r.step !== 'idle' || !carries(pid)) return blocked();
        r.step = 'present';
        r.caller = pid;
        r.lastAt = S.vt;
        r.stage = 'stage-3';
        log('KEEPSAKE_PRESENTED', { playerId: pid, attemptId: riteId() });
        return ok({ attemptId: riteId(), step: r.step, stage: r.stage });
      }
      case 'speakTrueName': {
        const d = needAct(); if (d) return d;
        const e = ritePrecheck(cmd); if (e) return e;
        if (p.nodeId !== MIRROR_NODE) return fail('WRONG_NODE', `speak the name at ${MIRROR_NODE}`);
        if (r.step !== 'present' || r.caller !== pid) return blocked();
        r.step = 'named'; // a tap only: the name string is never stored or sent
        r.lastAt = S.vt;
        log('TRUE_NAME_SPOKEN', { playerId: pid, attemptId: riteId() });
        return ok({ attemptId: riteId(), step: r.step });
      }
      case 'beginLight': {
        const d = needAct(); if (d) return d;
        const e = ritePrecheck(cmd); if (e) return e;
        if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
        if (p.nodeId !== MIRROR_NODE) return fail('WRONG_NODE', `hold the light at ${MIRROR_NODE}`);
        // The surge gate: while any surge shadow lives the light cannot be raised (the holders must break off and fight, then re-form).
        // Solo: the mirror hold is the circle, so a solo hero at 0 Sanity cannot raise it either.
        if (r.step !== 'named' || r.caller !== pid || !carries(pid) || !circleComplete() || surgeLive() > 0 || (S.solo && p.sanity <= 0)) {
          plog('light-blocked', { playerId: pid, step: r.step });
          return blocked();
        }
        const h = startHold(pid, LIGHT_KIND, MIRROR_NODE, LIGHT_MS);
        if (h.err) return h.err;
        r.step = 'light';
        r.creditMs = 0;
        r.lastAt = null;
        if (S.solo) p.movingSample = false; // the solo mirror hold is the circle: same rule
        log('light-started', { playerId: pid, attemptId: riteId() });
        for (const a of S.attacks.filter((x) => x.targetId === pid && coveredByLight(x))) dropAttack(a, 'target-lit'); // logged inside the command
        return ok(holdResult(h.ch, { attemptId: riteId(), creditMs: 0, durationMs: LIGHT_MS }));
      }
      case 'finishLight': {
        const d = needAct(); if (d) return d;
        const e = ritePrecheck(cmd); if (e) return e;
        const h = requireOwnHold(pid, LIGHT_KIND, cmd);
        if (h.err) return h.err;
        // Credit never completes by wall time: >= 5000 credited ms AND the circle complete AT RECEIPT.
        if (!kit.rosterStatus().settled || r.step !== 'light' || r.caller !== pid || p.nodeId !== MIRROR_NODE || !carries(pid) ||
            !circleComplete() || r.creditMs < LIGHT_MS) {
          plog('light-blocked', { playerId: pid, creditMs: r.creditMs });
          return blocked();
        }
        S.holds.delete(pid);
        r.creditMs = 0;
        if (!isFinalVerse()) return finishVerse(pid);
        S.boss.damageTaken += STRIKE_DAMAGE; // the rite contributes base 20 through the same ledger, once, then wins
        S.boss.hp = Math.max(0, S.boss.hp - STRIKE_DAMAGE);
        S.boss.banished = true;
        S.boss.banishedBy = pid;
        S.boss.banishedAt = S.vt;
        damageWindow.clear(S.boss);
        S.boss.outcome = BANISHED_OUTCOME;
        S.boss.completedAt = S.vt;
        log('LLORONA_BANISHED', { playerId: pid, nodeId: MIRROR_NODE, outcome: BANISHED_OUTCOME });
        return ok({ completed: true, banished: true, outcome: BANISHED_OUTCOME, nodeId: MIRROR_NODE });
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
        if (!aimed.length) return fail('NO_CHARGE', 'no shadow attack is aimed at you');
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
        return tid === 'llorona' ? strikeGhost(pid, p, dmg) : strikeShadow(pid, p, tid, dmg);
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
    if (S.rite.caller === pid && S.rite.step !== 'idle') roles.push('caller');
    if (circleHoldOf(pid)) roles.push('circle');
    return roles;
  }

  function ritualView() {
    const r = S.rite;
    const it = S.items.get(KEEPSAKE_ID);
    const holders = playersSorted().filter((p) => circleHoldOf(p.id)).map((p) => p.id);
    return {
      stage: r.stage,
      step: r.step,
      attemptId: riteId(),
      callerId: r.step === 'idle' ? null : r.caller,
      creditMs: r.step === 'light' ? r.creditMs : 0,
      durationMs: LIGHT_MS,
      verse: r.verse,
      stages: stagesTotal(),
      surge: surgeLive(),
      intensity: r.intensity,
      circle: {
        nodeId: CIRCLE_NODE,
        required: S.solo ? 0 : Math.max(0, S.players.size - 1),
        holderIds: holders,
        // Longest wait among the current holders (the caller never counts). Follows public hold ends only.
        readyInMs: S.solo ? 0 : Math.max(0, ...holders.filter((id) => id !== r.caller).map((id) => readyInMs(player(id)))),
        complete: S.camp ? circleComplete() : false,
      },
      mirrorNodeId: MIRROR_NODE,
      keepsake: { itemId: KEEPSAKE_ID, nodeId: it.state === 'STAGED' ? it.nodeId : null, carried: it.state === 'CARRIED' },
    };
  }

  function getSnapshot(pid, opts) {
    const ph = phase();
    const me = pid ? player(pid) : null;
    const myHold = me ? S.holds.get(me.id) || null : null;
    const suppressed = isSuppressed();
    const hold = myHold ? kit.holdView(myHold) : null;
    if (hold && hold.kind === LIGHT_KIND) {
      hold.remainingMs = Math.max(0, LIGHT_MS - S.rite.creditMs); // self view counts down credited progress
      hold.completeAt = S.vt + hold.remainingMs;
    }
    const d = me ? distMap(me.nodeId) : null;

    const players = playersSorted().map((p) => ({
      id: p.id, name: p.name, nodeId: p.nodeId, connected: p.connected, downed: p.downed, roles: publicRoles(p.id),
    }));

    const nodes = Array.from(S.graph.values()).map((n) => ({
      id: n.id, label: n.label, tags: n.tags.slice(), forbidden: n.forbidden, connections: n.connections.slice(),
    }));

    const enemies = S.shadows.map((e) => ({ id: e.id, kind: 'shadow', surge: Boolean(e.surge), nodeId: e.nodeId, health: e.health, alive: true }));
    const strikeTargets = [];
    if (me && !me.downed && PLAY.includes(ph)) {
      for (const e of S.shadows) if ((d.has(e.nodeId) ? d.get(e.nodeId) : Infinity) <= STRIKE_RANGE_HOPS) strikeTargets.push(e.id);
      if (ph === 'R3' && !suppressed && !isBossDone() && (d.has(GHOST_NODE) ? d.get(GHOST_NODE) : Infinity) <= STRIKE_RANGE_HOPS) strikeTargets.push('llorona');
    }

    const lies = me
      ? S.lies.filter((l) => l.viewerId === me.id && l.expiresAt > S.vt).map((l) => ({
        id: l.id, kind: l.kind, claimNodeId: l.claimNodeId, claimPlayerId: l.claimPlayerId, label: l.label,
        tutorial: l.tutorial, remainingMs: l.expiresAt - S.vt,
      }))
      : [];

    const snap = {
      type: 'snapshot',
      scenarioId: SCENARIO_ID,
      at: S.vt,
      stopGeneration: S.stopGeneration,
      round: { id: 'LLORONA', scenarioId: SCENARIO_ID, state: ph, complete: TERMINAL.includes(ph) && ph !== 'STOPPED' },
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
        nearbyItems: Array.from(S.items.values()).filter((it) => it.state === 'STAGED' && it.nodeId === me.nodeId).map((it) => it.id).sort(),
        lies,
        hold,
        readyInMs: readyInMs(me),
      } : null,
      players,
      nodes,
      llorona: {
        nodeId: GHOST_NODE,
        hp: S.boss.hp,
        maxHp: S.boss.maxHp,
        hpVestigial: true,
        suppressed,
        suppressedRemainingMs: suppressed ? Math.max(0, S.boss.suppressedUntil - S.vt) : 0,
        suppressionThreshold: SUPPRESS_DAMAGE,
        recoveries: S.boss.recoveries,
        banished: S.boss.banished,
        outcome: S.boss.outcome,
      },
      creature: { species: 'weeping-woman', nodeId: GHOST_NODE, frozen: true },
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
        shadowCount: S.shadows.length,
        breather: ph.startsWith('BREATHER') ? { remainingMs: Math.max(0, BREATHER_MS - S.breatherElapsed) } : null,
        wave: activeLogicalPhase() === 'R2' ? { index: S.rd.wave, total: R2_WAVES } : null,
        enemies,
        strikeTargets,
        attacks: S.attacks.map((a) => ({ id: a.id, creatureId: a.creatureId, targetId: a.targetId, hitInMs: Math.max(0, a.hitAt - S.vt) })),
        revives: S.revives.map((x) => ({ reviverId: x.reviverId, targetId: x.targetId, remainingMs: Math.max(0, x.completeAt - S.vt) })),
      },
    };
    if (opts && opts.director === true) {
      // Director/host view only: every lie and the private log. Never served to a player.
      snap.director = {
        lies: clone(S.lies),
        beat: S.rd.beat,
        privateLog: clone(S.privateLog),
      };
    }
    return snap;
  }

  // ------------------------------------------------------------ checkpoint / restore
  // Server-private full state (carries every lie and the private log): persisted, never served to a client. The result is a
  // deep clone, so it can never change when the engine keeps running.
  function checkpoint() {
    return clone(Object.assign({ v: 1, scenarioId: SCENARIO_ID, opts: S.opts }, kit.checkpointCore(), {
      N: S.N,
      solo: S.solo,
      quotas: S.quotas,
      items: Array.from(S.items.values()),
      rite: S.rite,
      lies: S.lies,
      shadows: S.shadows,
      shadowSerial: S.shadowSerial,
      spawnCursor: S.spawnCursor,
      attacks: S.attacks,
      atkN: S.atkN,
      rd: S.rd,
      boss: S.boss,
      revives: S.revives,
      roundDeadlineAt: S.roundDeadlineAt,
      nextBeatAt: S.nextBeatAt,
      nextDrainAt: S.nextDrainAt,
      nextRegenAt: S.nextRegenAt,
      nextGraspAt: S.nextGraspAt,
      graspLastId: S.graspLastId,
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
    S.rite = Object.assign(freshRite(), c.rite || {});
    S.lies = c.lies || [];
    S.shadows = c.shadows || [];
    S.shadowSerial = c.shadowSerial || 0;
    S.spawnCursor = c.spawnCursor || 0;
    S.attacks = c.attacks || [];
    S.atkN = c.atkN || 0;
    S.rd = Object.assign(freshRound(), c.rd || {});
    S.boss = Object.assign({}, S.boss, c.boss || {});
    S.revives = c.revives || [];
    S.roundDeadlineAt = c.roundDeadlineAt ?? null;
    S.nextBeatAt = c.nextBeatAt ?? null;
    S.nextDrainAt = c.nextDrainAt ?? null;
    S.nextRegenAt = c.nextRegenAt ?? null;
    S.nextGraspAt = c.nextGraspAt ?? null;
    S.graspLastId = c.graspLastId ?? null;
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
  createLloronaHaunt,
  createHaunt: createLloronaHaunt,
  SCENARIO_ID,
  DEFINITION_ID,
  BANISHED_OUTCOME,
  RECOVERED_X3_OUTCOME,
  PARTY_WIPED_OUTCOME,
  INSUFFICIENT_ROSTER_OUTCOME,
  ROUND_TIME_UP_OUTCOME,
  CIRCLE_NODE,
  MIRROR_NODE,
  KEEPSAKE_NODE,
  GHOST_NODE,
  KEEPSAKE_ID,
  CIRCLE_KIND,
  LIGHT_KIND,
  PLAYABLE_NODES,
  SPAWN_CYCLE,
  ITEM_CAPACITY,
  MIN_PLAYERS,
  MAX_PLAYERS,
  LIGHT_MS,
  RITE_IDLE_MS,
  INTENSITY_CAP,
  BEAT_MS,
  DRAIN_EVERY_MS,
  DRAIN_SANITY,
  LIGHT_STAGES,
  SOLO_STAGES_EXTRA,
  VERSE_RETURNS_KEEPSAKE,
  SURGE_PER_SEAT,
  SURGE_FLAT,
  SURGE_CAP,
  SOLO_SURGE_EXTRA,
  BREAK_BACK_VERSES,
  GHOST_ID,
  GRASP_TELL_MS,
  GRASP_DAMAGE,
  GRASP_SEAT_MS,
  GRASP_FIRST_MS,
  REGEN_EVERY_MS,
  REGEN_SANITY,
  SOLO_DRAIN_SANITY,
  CIRCLE_BREAK_SAMPLES,
  POSE_GAP_MS,
  HOLD_COOLDOWN_MS,
  LIE_SHOW_MS,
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
  SHADOW_HEALTH,
  SHADOW_DAMAGE,
  SHADOW_MOVE_EVERY_MS,
  SHADOW_ATTACK_EVERY_MS,
  SHADOW_TELL_MS,
  SIDESTEP_WINDOW_MS,
  R1_SHADOW_COUNT,
  R2_WAVES,
  SHADOWS_PER_WAVE,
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
  LIE_LABELS,
  LIE_KINDS,
  quotasFor,
};
