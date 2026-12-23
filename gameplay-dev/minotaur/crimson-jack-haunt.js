'use strict';

/*
 * Crimson Jack full-haunt authoritative loop director (H0-02.lay-him-right, "Lay him right").
 *
 * Pure, clock-injected (`advanceTo(realMs)`), seeded deterministic RNG, built on haunt-kit.js (clock, phases, ALL-STOP, seats,
 * holds, command envelope/replay, judgement gate, checkpoint core, inventory).
 * Binding spec: C:/haunt-work/wave15/specs/H0-02-crimson-jack.md.
 *
 * Fiction: Crimson Jack has been buried badly before and walks home each time. Each mourner remembers one way it must NOT be
 * done. R3: pool the private clues, carry the right gift to the right grave, knock him down, start the rite while he is down,
 * and finish it (facing the right way) after he is up again while a friend holds the door. A wrong rest makes him worse; the
 * third loses.
 *
 * Seats 1-8. Solo ("solo: hard"): clues come from three stones, and the door is barred instead of held.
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

const SCENARIO_ID = 'H0-02.lay-him-right'; // DESIGN DRAFT: no slice exists
const DEFINITION_ID = 'campaign.tribute-is-due.draft'; // campaign-lifecycle.cjs infrastructure definition
const LAID_OUTCOME = 'JACK_LAID_TO_REST';
const RISEN_X3_OUTCOME = 'JACK_RISEN_X3';
const PARTY_WIPED_OUTCOME = 'PARTY_WIPED';
const INSUFFICIENT_ROSTER_OUTCOME = 'INSUFFICIENT_ROSTER';
const ROUND_TIME_UP_OUTCOME = 'ROUND_TIME_UP';

const DOOR_NODE = 'hall-fork';
const GIFT_NODE = 'hall';
const JACK_NODE = 'mouth'; // where he rises and is re-buried
const SPOTS = Object.freeze(['corner-a', 'corner-b', 'mouth', 'tribute-door']);
const GIFTS = Object.freeze(['ring', 'bread', 'coin', 'lantern']);
const FACINGS = Object.freeze(['hearth', 'door', 'window', 'stair']); // a tap choice, not phone heading
const CATEGORIES = Object.freeze(['spot', 'gift', 'facing']);
const VALUES = Object.freeze({ spot: SPOTS, gift: GIFTS, facing: FACINGS });
const STONES = Object.freeze({ 'corner-a': 'spot', spine: 'gift', 'corner-b': 'facing' }); // solo only
const SPAWN_CYCLE = ['corner-a', 'corner-b', 'spine'];

const DOOR_KIND = 'jack-door';
const RITE_KIND = 'jack-rite';
const ITEM_CAPACITY = 1;

const MIN_PLAYERS = 1;
const CLUE_EVERY_MS = 40000; // DESIGN DRAFT (pacing): spot at +0, gift at +40 s, facing at +80 s
const CLUE_SPILL_MS = 60000; // 3+ seats: a surfaced clue is copied to the next seat's phone this long after
// The role passes off a Heir who left, sits idle, or never finishes a rite.
const HEIR_GONE_MS = 5000;
const HEIR_IDLE_MS = 45000;
const HEIR_STALL_MS = 120000;
const HEIR_WARN_MS = 10000; // public countdown
const HEIR_WORK = Object.freeze(['move', 'pickupItem', 'dropItem', 'strike', 'sidestep', 'revive', 'beginRite']);
const SOLO_CLUE_EVERY_MS = 40000; // DESIGN DRAFT (pacing): solo stones light at +0, +40 s, +80 s
const SOLO_SWING_EXTRA_MS = 10000; // DESIGN DRAFT (pacing): a lone Heir has nobody to share his swings or revive them
const DUO_SWING_EXTRA_MS = 4000; // DESIGN DRAFT (pacing): two seats cannot spread the door swing either
const RISE_MS = 8000;
const RITE_MS = 5000; // OWNER-A: 5 s, credited only while he is up
const RITE_CAP_MS = 10000;
const WAKE_MS = 1500; // an accepted beginRite cuts the remaining down time to at most this
const SAFETY_DOWN_MS = 8000; // a safety stop that ends the rite puts him down again for this long
const DOOR_CAP_MS = 20000;
const BAR_HOLD_MS = 3000; // solo
const BAR_MS = 30000; // solo
const BAR_MIN_MS = 5000; // solo: beginRite needs this much bar left
const HOLD_COOLDOWN_MS = 3000;
// S2: a hold ended by one of these does not start the re-begin cooldown.
const SAFE_REASONS = Object.freeze(['all-stop', 'host-disconnected', 'host-expired', 'roster-unsettled']);
// A rite ended by one of these, or by a safety stop, gets one re-down per earned knock-down.
const BLIP_REASONS = Object.freeze(['tracking-lost', 'lease-expired']);
const DORMANT_MS = 8000; // after a wrong rest
const BRACED_MS = 20000; // after any get-up, hits add nothing to the knock-down window
const DOWN_MS = 12000;
const WRONG_REST_LOSS = 3;
const TIERS = Object.freeze([
  Object.freeze({ stepMs: 5000, swingCdMs: 6000 }),
  Object.freeze({ stepMs: 4000, swingCdMs: 5000 }),
  Object.freeze({ stepMs: 3000, swingCdMs: 4000 }),
]);
const SWING_TELL_MS = 1500;
const SWING_DAMAGE = 20;
const ROUND_LIMIT_MS = 300000; // R1 / R2
const R3_LIMIT_PARTY_MS = 420000;
const R3_LIMIT_SOLO_MS = 480000;
const REFILL_MS = 30000;
const ATTACK_STAGGER_MS = 1500;

const BOSS_HP_PARTY = 200; // LOCKED
const BOSS_HP_SOLO = 100; // LOCKED
const STRIKE_DAMAGE = 20; // LOCKED
const PUNCH_DAMAGE = 10; // LOCKED
const STRIKE_COOLDOWN_MS = 1000;
const STRIKE_RANGE_HOPS = 1;
const SUPPRESS_DAMAGE = 50; // LOCKED: 50 damage ...
const SUPPRESS_WINDOW_MS = 5000; // ... in 5 s

const HUSK_HEALTH = 20; // LOCKED
const HUSK_DAMAGE = 10; // LOCKED
const HUSK_MOVE_EVERY_MS = 4000;
const HUSK_ATTACK_EVERY_MS = 6000;
const HUSK_TELL_MS = 1000;
const SIDESTEP_WINDOW_MS = 500;
const R1_HUSK_COUNT = 3;
const R2_WAVES = 2;
const HUSKS_PER_WAVE = 2;

const PLAYER_HP = 100;
const PLAYER_SANITY = 100;
const REVIVE_MS = 3000;
const REVIVE_HP = 50;
const REVIVE_SANITY = 0;
const TRACKING_IMMUNITY_DELAY_MS = 2500;
const STOP_REASONS = ['all-stop', 'host-disconnected', 'host-expired'];

const cmpStr = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

// PURE: the secret answer and the seeded clue order of one attempt. Derived, never stored: a checkpoint needs only the nonce.
function drawFor(seed, matchNonce, attempt) {
  const rng = createMulberry32(seed, (normalizeNonce(matchNonce) + Math.imul(attempt, 7919) + 31) | 0);
  const answer = {};
  for (const c of CATEGORIES) answer[c] = VALUES[c][rng.int(VALUES[c].length)];
  const order = [];
  for (const c of CATEGORIES) {
    const wrong = VALUES[c].filter((v) => v !== answer[c]);
    while (wrong.length) {
      const v = wrong.splice(rng.int(wrong.length), 1)[0];
      order.push({ id: `not-${c}-${v}`, category: c, not: v });
    }
  }
  return { answer, order };
}

// PURE: clue i goes to seat i mod N in sorted seat order.
function dealFor(order, seatIds, pid) {
  const ids = seatIds.slice().sort(cmpStr);
  const at = ids.indexOf(pid);
  return at === -1 ? [] : order.filter((_, i) => i % ids.length === at);
}

function createCrimsonJackHaunt(options = {}) {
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
    nodeId: 'hall', hp: PLAYER_HP, sanity: PLAYER_SANITY, strikeAt: null, doorCdUntil: null, riteCdUntil: null,
  });
  const freshRite = () => ({ attempt: 1, wrongRests: 0, surfaceAt: null, read: [], creditMs: 0, facing: null, barUntil: null });
  const freshJack = (maxHp) => ({
    ...damageWindow.create(), risen: false, riseAt: null, nodeId: JACK_NODE, nextHopAt: null, swingReadyAt: 0, bracedUntil: null,
    hp: maxHp, maxHp, recoveries: 0, outcome: null, completedAt: null, regranted: false,
  });
  const stagedGifts = () => new Map(GIFTS.map((g) => [`gift-${g}`, { id: `gift-${g}`, typeId: g, state: 'STAGED', nodeId: GIFT_NODE, carriedBy: null }]));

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
      items: stagedGifts(),
      camp: null,
      preStopCamp: null,
      N: 0,
      heir: null,
      watch: { idleAt: 0, stallAt: 0, goneAt: 0 }, // the Heir's clocks, in virtual ms
      rite: freshRite(),
      jack: freshJack(BOSS_HP_PARTY),
      husks: [],
      huskSerial: 0,
      spawnCursor: 0,
      attacks: [],
      atkN: 0,
      wave: 0,
      revives: [],
      roundDeadlineAt: null,
      nextRefillAt: null,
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
  const isDamageable = (p) => Boolean(p) && p.connected && !p.downed && !p.trackingImmune;
  const isSolo = () => S.N === 1;
  const r3 = () => activeLogicalPhase() === 'R3';
  const tier = () => TIERS[Math.min(TIERS.length - 1, S.rite.wrongRests)];
  const attemptId = () => `rite-a${S.rite.attempt}`;
  const isDown = () => S.jack.suppressedUntil !== null;
  const isBraced = () => S.jack.bracedUntil !== null && S.vt < S.jack.bracedUntil;
  const liveAt = (ch, at) => ch.stopGeneration === S.stopGeneration && ch.leaseExpiresAt > at;
  const holdOfKind = (pid, kind, at = S.vt) => {
    const ch = S.holds.get(pid);
    return ch && ch.kind === kind && liveAt(ch, at) ? ch : null;
  };
  // The rite channel is the only committed (immune, untargeted) state in this haunt.
  const inRite = (pid) => Boolean(holdOfKind(pid, RITE_KIND));
  const riteHolder = () => (S.heir && inRite(S.heir) ? S.heir : null);
  const doorHolders = (at = S.vt) => playersSorted().filter((p) => (isSolo() || p.id !== S.heir) && isAble(p) && holdOfKind(p.id, DOOR_KIND, at));
  const barred = () => isSolo() && S.rite.barUntil !== null && S.vt < S.rite.barUntil;
  const barredView = () => (barred() ? S.rite.barUntil - S.vt : 0);
  // Solo: the bar was checked at beginRite and stays satisfied for that rite.
  const doorOk = (at = S.vt) => isSolo() || doorHolders(at).length > 0;
  const surfaced = (category) => Boolean(S.rite.surfaceAt) && S.vt >= S.rite.surfaceAt[CATEGORIES.indexOf(category)];
  const draw = () => drawFor(S.opts.seed, S.opts.matchNonce, S.rite.attempt);
  const huskCap = () => Math.ceil(S.N / 2);
  const jackSwing = () => S.attacks.find((a) => a.creatureId === 'jack') || null;

  // The seat's own clues, plus (3+ seats) late copies of the previous seat's, so one silent phone cannot sink the party.
  function dealt(order, pid) {
    const ids = playersSorted().map((p) => p.id);
    const at = (c) => S.rite.surfaceAt[CATEGORIES.indexOf(c.category)];
    const own = dealFor(order, ids, pid).filter((c) => surfaced(c.category));
    if (ids.length < 3) return own;
    const prev = ids[(ids.indexOf(pid) + ids.length - 1) % ids.length];
    return own.concat(dealFor(order, ids, prev).filter((c) => S.vt >= at(c) + CLUE_SPILL_MS));
  }

  // THE only place a clue leaves the server: the asking seat's own clues, during R3 only.
  function cluesOf(pid) {
    if (!r3() || !S.players.has(pid)) return [];
    const { order } = draw();
    const mine = isSolo() ? order.filter((c) => S.rite.read.includes(c.category))
      : dealt(order, pid);
    return mine.map((c) => ({ ...c }));
  }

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
  const nextHop = (from, to) => {
    const toTarget = distMap(to);
    const here = toTarget.get(from);
    return S.graph.get(from).connections.filter((n) => S.graph.get(n) && !S.graph.get(n).forbidden && toTarget.get(n) === here - 1).sort(cmpStr)[0] || null;
  };
  const byReach = (from, list) => {
    const d = distMap(from);
    const rank = (p) => (d.has(p.nodeId) ? d.get(p.nodeId) : 99);
    return list.slice().sort((a, b) => (rank(a) - rank(b)) || cmpStr(a.nodeId, b.nodeId) || cmpStr(a.id, b.id));
  };

  // ------------------------------------------------------------ Jack
  function dropSwing(reason) {
    for (const a of S.attacks.filter((x) => x.creatureId === 'jack')) dropAttack(a, reason);
  }

  // A safety stop ended the rite: he is down again with SAFETY_DOWN_MS left once play resumes, with no lockout (S2 / B2).
  function downAgain() {
    const j = S.jack;
    j.suppressedUntil = S.vt + SAFETY_DOWN_MS;
    j.bracedUntil = null;
    j.hits = [];
    dropSwing('jack-down');
    if (isSolo() && S.rite.barUntil !== null) S.rite.barUntil = Math.max(S.rite.barUntil, S.vt + SAFETY_DOWN_MS + BAR_MIN_MS);
    log('jack-down', { durationMs: SAFETY_DOWN_MS, reason: 'rite-interrupted' });
  }

  function getUp() {
    if (!damageWindow.recover(S.jack, S.vt, S.jack)) return; // sets HP to 50%
    S.jack.recoveries += 1;
    S.jack.bracedUntil = S.vt + BRACED_MS;
    S.jack.nextHopAt = S.vt + tier().stepMs;
    if (riteHolder()) S.jack.swingReadyAt = S.vt; // rising into a live rite: the door swing comes at once
    log('jack-up', { hp: S.jack.hp, bracedMs: BRACED_MS });
  }

  // Rise, walk, swing. Called from checkProgress, so it runs after every command and every clock event.
  function driveJack() {
    const j = S.jack;
    if (!j.risen) {
      if (j.riseAt === null || S.vt < j.riseAt) return;
      j.risen = true;
      j.nextHopAt = S.vt + tier().stepMs;
      log('jack-rose', { nodeId: j.nodeId });
    }
    if (isDown()) return;
    const rite = riteHolder();
    if (!rite && !jackSwing() && S.vt >= j.nextHopAt) {
      j.nextHopAt = S.vt + tier().stepMs;
      const heir = player(S.heir);
      const prey = isAble(heir) ? heir : byReach(j.nodeId, playersSorted().filter(isAble))[0];
      const step = prey && prey.nodeId !== j.nodeId ? nextHop(j.nodeId, prey.nodeId) : null;
      if (step) {
        j.nodeId = step;
        log('jack-moved', { nodeId: step });
      }
    }
    if (jackSwing() || S.vt < j.swingReadyAt) return;
    if (!rite && !playersSorted().some((p) => isAble(p) && p.nodeId === j.nodeId)) return;
    const nodeId = rite ? DOOR_NODE : j.nodeId;
    const atk = {
      id: `atk-${++S.atkN}`, creatureId: 'jack', kind: 'heavy-swing', nodeIds: [nodeId], door: Boolean(rite), evaded: [],
      startedAt: S.vt, hitAt: S.vt + SWING_TELL_MS, gen: S.stopGeneration,
    };
    S.attacks.push(atk);
    j.nextHopAt = Math.max(j.nextHopAt, atk.hitAt); // he does not move during a tell
    log('attack-started', { id: atk.id, creatureId: 'jack', nodeId, hitInMs: SWING_TELL_MS });
  }

  function strikeJack(pid, p, dmg) {
    const j = S.jack;
    if (phase() !== 'R3' || !j.risen) return fail('NOT_FOUND', 'that target is not here');
    if (hops(p.nodeId, j.nodeId) > STRIKE_RANGE_HOPS) return fail('OUT_OF_RANGE', 'too far from him');
    if (isDown()) return fail('JACK_DOWN', 'he is already down');
    if (!kit.rosterStatus().settled) return fail('ROSTER_UNSETTLED', 'wait for disconnected seats to be reconciled');
    p.strikeAt = S.vt;
    const braced = isBraced();
    j.hp = Math.max(1, j.hp - dmg); // never a kill win; the window below counts the nominal hit (solo would softlock otherwise)
    let knockedDown = false;
    if (!braced) {
      knockedDown = damageWindow.record(j, S.vt, pid, dmg, { threshold: SUPPRESS_DAMAGE, windowMs: SUPPRESS_WINDOW_MS, durationMs: DOWN_MS }).crossed;
    }
    log('jack-struck', { playerId: pid, braced, knockedDown });
    if (knockedDown) {
      dropSwing('jack-down');
      j.regranted = false;
      log('jack-down', { durationMs: DOWN_MS, by: pid });
    }
    return ok({ targetId: 'jack', damage: dmg, braced, knockedDown, down: isDown() });
  }

  // ------------------------------------------------------------ the rite
  // Called from the rite / door holder's own finish: removes the hold without a public "cancelled" line.
  function endHold(pid, reason) {
    const ch = S.holds.get(pid);
    if (!ch) return;
    S.holds.delete(pid);
    onHoldCancelled(ch, pid, reason);
  }

  function onHoldCancelled(ch, pid, reason) {
    const p = player(pid);
    const regrant = ch.kind === RITE_KIND && !S.jack.regranted && (SAFE_REASONS.includes(reason) || BLIP_REASONS.includes(reason));
    if (p && !SAFE_REASONS.includes(reason) && !regrant) p[ch.kind === RITE_KIND ? 'riteCdUntil' : 'doorCdUntil'] = S.vt + HOLD_COOLDOWN_MS;
    if (ch.kind !== RITE_KIND) return;
    S.rite.creditMs = 0;
    S.rite.facing = null;
    if (S.jack.nextHopAt !== null) S.jack.nextHopAt = Math.max(S.jack.nextHopAt, S.vt + tier().stepMs);
    if (regrant) { S.jack.regranted = true; downAgain(); }
  }

  // The answer is read here and nowhere in any error path.
  function restJack(pid, ch) {
    const p = player(pid);
    const { answer } = draw();
    const gift = S.items.get(ch.itemId);
    const right = p.nodeId === answer.spot && Boolean(gift) && gift.typeId === answer.gift && S.rite.facing === answer.facing;
    endHold(pid, right ? 'completed' : 'wrong-rest');
    if (right) {
      S.jack.outcome = LAID_OUTCOME;
      S.jack.completedAt = S.vt;
      S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep.R3, { complete: true }, S.real);
      S.camp = CAMP.finishDebrief(S.camp, S.real);
      S.roundDeadlineAt = null;
      cancelChannels('complete');
      log('complete', { outcome: LAID_OUTCOME });
      return ok({ completed: true, outcome: LAID_OUTCOME });
    }
    S.rite.wrongRests += 1;
    const n = S.rite.wrongRests;
    log('wrong-rest', { tier: n, attemptId: attemptId() });
    if (n >= WRONG_REST_LOSS) {
      failRun('jack-risen-x3');
      return ok({ wrongRest: true, tier: n });
    }
    for (const c of kit.holdEntriesByPriority()) cancelHold(c[0], 'wrong-rest');
    S.rite.attempt += 1;
    S.rite.barUntil = null;
    S.rite.read = [];
    S.rite.surfaceAt = [S.vt, S.vt, S.vt];
    S.items = stagedGifts();
    dropSwing('wrong-rest');
    Object.assign(S.jack, {
      nodeId: JACK_NODE, hp: S.jack.maxHp, hits: [], suppressedUntil: null, striker: null, bracedUntil: null, regranted: false,
      nextHopAt: S.vt + DORMANT_MS, swingReadyAt: S.vt + DORMANT_MS,
    });
    return ok({ wrongRest: true, tier: n });
  }

  // ------------------------------------------------------------ husks
  function spawnHusk() {
    const nodeId = SPAWN_CYCLE[S.spawnCursor % SPAWN_CYCLE.length];
    S.spawnCursor += 1;
    S.huskSerial += 1;
    const e = {
      id: `husk-${S.huskSerial}`, serial: S.huskSerial, nodeId, health: HUSK_HEALTH,
      nextMoveAt: S.vt + HUSK_MOVE_EVERY_MS,
      nextAtkAt: S.vt + HUSK_ATTACK_EVERY_MS + (S.huskSerial % 3) * ATTACK_STAGGER_MS,
    };
    S.husks.push(e);
    log('husk-spawned', { enemyId: e.id, nodeId });
  }
  const huskById = (id) => S.husks.find((e) => e.id === id) || null;

  function dropAttack(a, reason) {
    const idx = S.attacks.indexOf(a);
    if (idx !== -1) S.attacks.splice(idx, 1);
    log('attack-cancelled', { id: a.id, creatureId: a.creatureId, reason });
  }
  function dropAttacksAimedAt(pid, reason) {
    for (const a of S.attacks.slice()) if (a.targetId === pid) dropAttack(a, reason);
  }

  const huskTargets = (from) => byReach(from, playersSorted().filter((p) => isDamageable(p) && !inRite(p.id)));

  function scheduleHusks() {
    for (const e of S.husks.slice().sort((a, b) => a.serial - b.serial)) {
      const busy = () => S.attacks.some((a) => a.creatureId === e.id);
      if (S.vt >= e.nextAtkAt) {
        e.nextAtkAt = S.vt + HUSK_ATTACK_EVERY_MS;
        const t = huskTargets(e.nodeId).find((p) => hops(e.nodeId, p.nodeId) <= 1);
        if (t && !busy()) {
          const atk = { id: `atk-${++S.atkN}`, creatureId: e.id, targetId: t.id, lockedNode: t.nodeId, startedAt: S.vt, hitAt: S.vt + HUSK_TELL_MS, gen: S.stopGeneration };
          S.attacks.push(atk);
          log('attack-started', { id: atk.id, creatureId: e.id, targetId: t.id, hitInMs: HUSK_TELL_MS });
        }
      }
      if (S.vt >= e.nextMoveAt) {
        e.nextMoveAt = S.vt + HUSK_MOVE_EVERY_MS;
        const t = huskTargets(e.nodeId)[0];
        if (!busy() && t && t.nodeId !== e.nodeId) {
          const step = nextHop(e.nodeId, t.nodeId);
          if (step) {
            e.nodeId = step;
            log('enemy-moved', { enemyId: e.id, nodeId: step });
          }
        }
      }
    }
  }

  function resolveDueAttacks() {
    for (const a of S.attacks.slice().sort((x, y) => (x.hitAt - y.hitAt) || cmpStr(x.id, y.id))) {
      if (!S.attacks.includes(a)) continue;
      if (a.gen !== S.stopGeneration) dropAttack(a, 'stop-generation');
      else if (a.creatureId === 'jack') {
        if (S.vt >= a.hitAt) resolveSwing(a);
      } else {
        const e = huskById(a.creatureId);
        const t = player(a.targetId);
        if (!e) dropAttack(a, 'enemy-dead');
        else if (!t || t.downed || t.trackingImmune) dropAttack(a, 'target-incapacitated');
        else if (inRite(t.id)) dropAttack(a, 'target-committed');
        else if (S.vt >= a.hitAt) {
          S.attacks.splice(S.attacks.indexOf(a), 1);
          const hit = wasHere(t, a) && t.nodeId === a.lockedNode && hops(e.nodeId, t.nodeId) <= 1 && damage(t.id, HUSK_DAMAGE, 'husk');
          log('attack-resolved', { id: a.id, creatureId: a.creatureId, targetId: t.id, outcome: hit ? 'hit' : 'missed' });
        }
      }
      if (!PLAY.includes(phase())) return;
    }
  }

  // Dropping offline during a tell is never a dodge.
  const wasHere = (p, a) => !p.downed && !p.trackingImmune && (p.connected || (p.goneMs || 0) <= S.vt - a.startedAt);

  // A room tell: everyone damageable in the named node who did not step aside. The solo door swing only hits the barred door.
  function resolveSwing(a) {
    S.attacks.splice(S.attacks.indexOf(a), 1);
    S.jack.swingReadyAt = S.vt + tier().swingCdMs + (isSolo() ? SOLO_SWING_EXTRA_MS : S.N === 2 ? DUO_SWING_EXTRA_MS : 0);
    const victims = a.door && isSolo() ? [] : playersSorted()
      .filter((p) => wasHere(p, a) && a.nodeIds.includes(p.nodeId) && !a.evaded.includes(p.id) && !inRite(p.id));
    log('attack-resolved', { id: a.id, creatureId: 'jack', nodeId: a.nodeIds[0], outcome: victims.length ? 'hit' : 'missed' });
    for (const p of victims) if (PLAY.includes(phase())) damage(p.id, SWING_DAMAGE, 'heavy-swing');
  }

  // ------------------------------------------------------------ damage / down / revive
  function damage(pid, amount, source) {
    const p = player(pid);
    if (!p || p.downed || !isPlay()) return false;
    p.hp = Math.max(0, p.hp - soak(p, amount));
    log('hit', { playerId: pid, source });
    cancelRevivesBy(pid, 'bearer-damaged'); // a hit ends a revive, never a door hold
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
    return Boolean(a && b && isAble(a) && b.downed && hops(a.nodeId, b.nodeId) <= 1 && PLAY.includes(phase()));
  };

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
    if (!STOP_REASONS.includes(reason)) S.attacks = []; // a safety stop keeps tells to re-announce in full
    if (reason) log('channels-cancelled', { reason });
  }

  // ------------------------------------------------------------ the Heir
  const newWatch = () => ({ idleAt: S.vt, stallAt: S.vt, goneAt: S.vt });

  // The next seat in id order, wrapping. Public facts only: tracking is private and the choice is public.
  function nextHeir(old) {
    const up = playersSorted().filter((p) => p.id !== old && p.connected && !p.downed);
    return up.find((p) => cmpStr(p.id, old) > 0) || up[0] || null;
  }

  function setHeir(next, reason) {
    S.heir = next.id;
    S.watch = newWatch();
    if (S.holds.get(next.id)?.kind === DOOR_KIND) cancelHold(next.id, 'now-heir');
    log('heir-changed', { playerId: next.id, reason });
  }

  // Ms until the role passes, or null (solo, mid-rite, Jack down, nobody to take it). <= 0 means now.
  function heirPassIn() {
    const p = player(S.heir);
    if (isSolo() || phase() !== 'R3' || !p || !S.rite.surfaceAt || !nextHeir(S.heir)) return null;
    const out = S.rite.surfaceAt[CATEGORIES.length - 1]; // the clocks start once every clue is out
    const gone = p.connected ? Infinity : S.watch.goneAt + HEIR_GONE_MS - S.vt;
    const slack = riteHolder() || isDown() ? Infinity
      : Math.min(Math.max(S.watch.idleAt, out) + HEIR_IDLE_MS, Math.max(S.watch.stallAt, out) + HEIR_STALL_MS) - S.vt;
    const left = Math.min(gone, slack);
    return left === Infinity ? null : left;
  }

  function passHeir() {
    const left = heirPassIn();
    if (left === null || left > 0) return;
    const p = player(S.heir);
    const reason = !p.connected && S.vt >= S.watch.goneAt + HEIR_GONE_MS ? 'left' : 'idle';
    const next = nextHeir(S.heir);
    kit.releaseCarriedItems(p);
    setHeir(next, reason);
  }

  // A role may not pass to nobody: an expired Heir is replaced from the retained seats at once.
  function ensureHeir() {
    if (!S.camp || !S.N || S.players.has(S.heir) || !S.players.size) return;
    setHeir(nextHeir(S.heir) || playersSorted()[0], 'left');
  }

  function validateChannels() {
    ensureHeir();
    for (const [pid, ch] of kit.holdEntriesByPriority()) {
      if (S.holds.get(pid) !== ch) continue;
      const p = player(pid);
      let good = Boolean(p && isAble(p) && phase() === 'R3' && p.nodeId === ch.nodeId && liveAt(ch, S.vt));
      if (good && ch.kind === DOOR_KIND) good = ch.nodeId === DOOR_NODE && (isSolo() || pid !== S.heir);
      else if (good && ch.kind === RITE_KIND) good = pid === S.heir && kit.inventoryOf(pid).includes(ch.itemId);
      if (!good) cancelHold(pid, 'invalidated');
      else if (S.vt - ch.startedAt >= (ch.kind === RITE_KIND ? RITE_CAP_MS : DOOR_CAP_MS)) cancelHold(pid, 'hold-cap');
    }
    S.revives = S.revives.filter((r) => {
      const good = reviveValid(r);
      if (!good) log('revive-cancelled', { reviverId: r.reviverId, targetId: r.targetId, reason: 'invalidated' });
      return good;
    });
  }

  function requireOwnHold(pid, kind, cmd) {
    if (typeof cmd.channelId !== 'string' || !cmd.channelId) return { err: fail('INVALID_COMMAND', 'channelId required') };
    const ch = S.holds.get(pid);
    if (!ch || ch.kind !== kind || cmd.channelId !== ch.id) return { err: fail('STALE_CHANNEL', 'confirmation belongs to another hold') };
    return kit.requireHold(pid, kind, cmd);
  }

  // ------------------------------------------------------------ judgement / terminal
  function failRun(reason) {
    const ph = phase();
    if (!PLAY.includes(ph)) return;
    const outcome = reason === 'jack-risen-x3' ? RISEN_X3_OUTCOME
      : reason === 'insufficient-roster' ? INSUFFICIENT_ROSTER_OUTCOME
        : reason === 'round-time-up' ? ROUND_TIME_UP_OUTCOME : PARTY_WIPED_OUTCOME;
    S.jack.outcome = outcome;
    S.jack.completedAt = S.vt;
    S.camp = CAMP.failCampaign(S.camp, S.rep.fail[ph], { failed: true, reason }, S.real);
    S.roundDeadlineAt = null;
    cancelChannels('failed');
    log('failed', { outcome, reason });
  }

  function judgeRun(ph, roster) {
    if (!roster.living) failRun('party-wiped');
    else if (S.N >= 2 && roster.size < 2) failRun('insufficient-roster');
    else if (S.rite.wrongRests >= WRONG_REST_LOSS) failRun('jack-risen-x3');
  }

  // Past grace but not expired: roster losses wait for the expiry batch (S4).
  function judgeUnsettled() {
    if (S.rite.wrongRests >= WRONG_REST_LOSS) failRun('jack-risen-x3');
  }

  // ------------------------------------------------------------ rounds
  function beginRound(round) {
    S.roundDeadlineAt = S.vt + (round < 3 ? ROUND_LIMIT_MS : isSolo() ? R3_LIMIT_SOLO_MS : R3_LIMIT_PARTY_MS);
    S.husks = [];
    S.attacks = [];
    S.spawnCursor = 0;
    S.wave = 0;
    S.nextRefillAt = null;
    S.rite = freshRite();
    S.jack = freshJack(isSolo() ? BOSS_HP_SOLO : BOSS_HP_PARTY);
    for (const p of playersSorted()) { p.strikeAt = null; p.doorCdUntil = null; p.riteCdUntil = null; }
    if (round === 1) {
      for (let i = 0; i < R1_HUSK_COUNT; i += 1) spawnHusk();
    } else if (round === 2) {
      S.wave = 1;
      for (let i = 0; i < HUSKS_PER_WAVE; i += 1) spawnHusk();
    } else {
      S.items = stagedGifts();
      S.rite.surfaceAt = CATEGORIES.map((_, i) => S.vt + i * (isSolo() ? SOLO_CLUE_EVERY_MS : CLUE_EVERY_MS));
      S.jack.riseAt = S.vt + RISE_MS;
      S.watch = newWatch();
      for (let i = 0; i < huskCap(); i += 1) spawnHusk();
      S.nextRefillAt = S.vt + REFILL_MS;
      log('crimson-jack-finale-ready', { heirId: S.heir, doorNode: DOOR_NODE, spots: SPOTS.slice(), solo: isSolo() });
    }
  }

  function reportClear(round) {
    S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep[`R${round}`], { complete: true }, S.real);
    S.breatherElapsed = 0;
    cancelChannels('round-cleared');
    S.husks = [];
    S.roundDeadlineAt = null;
    for (const p of playersSorted()) {
      p.hp = PLAYER_HP;
      p.sanity = PLAYER_SANITY;
      p.downed = false;
      p.strikeAt = null;
      p.doorCdUntil = null;
      p.riteCdUntil = null;
    }
    log('round-cleared', { round });
  }

  function checkProgress() {
    if (!kit.canScheduleActions()) return;
    const ph = phase();
    if (ph === 'R1') {
      if (!S.husks.length) reportClear(1);
    } else if (ph === 'R2') {
      if (S.wave === 1 && !S.husks.length) {
        S.wave = 2;
        for (let i = 0; i < HUSKS_PER_WAVE; i += 1) spawnHusk();
      }
      if (S.wave === 2 && !S.husks.length) reportClear(2);
    } else {
      if (S.vt >= S.nextRefillAt) {
        while (S.nextRefillAt <= S.vt) S.nextRefillAt += REFILL_MS; // a missed refill is never caught up
        while (S.husks.length < huskCap()) spawnHusk();
      }
      passHeir();
      driveJack();
    }
    if (kit.canScheduleActions()) scheduleHusks();
  }

  // ------------------------------------------------------------ tracking loss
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
  const unsettledBefore = (dt) => playersSorted().some((p) => !p.connected && (p.goneMs || 0) - dt >= DISCONNECT_GRACE_MS);

  // Credit for the interval just elapsed, on the state that held across it: rite live, he was UP, the door held.
  function bankCredit(dt) {
    if (dt <= 0 || phase() !== 'R3' || unsettledBefore(dt)) return;
    const from = S.vt - dt;
    if (!S.heir || !holdOfKind(S.heir, RITE_KIND, from) || !S.jack.risen || isDown() || !doorOk(from)) return;
    S.rite.creditMs = Math.min(RITE_MS, S.rite.creditMs + dt);
  }

  // A seat past grace but unexpired freezes Jack's, the husks', the clues' and the bar's clocks (never the round clock).
  function slideObjectiveClocks(dt) {
    if (dt <= 0 || phase() !== 'R3' || !unsettledBefore(dt)) return;
    const j = S.jack;
    for (const k of ['riseAt', 'nextHopAt', 'swingReadyAt', 'suppressedUntil', 'bracedUntil']) if (j[k] !== null) j[k] += dt;
    for (const h of j.hits) h.at += dt;
    S.rite.surfaceAt = S.rite.surfaceAt.map((t) => t + dt);
    if (S.rite.barUntil !== null) S.rite.barUntil += dt;
    for (const k of Object.keys(S.watch)) S.watch[k] += dt;
    if (S.nextRefillAt !== null) S.nextRefillAt += dt;
    for (const e of S.husks) { e.nextMoveAt += dt; e.nextAtkAt += dt; }
  }

  function advancePlayStep(dt) {
    kit.stepClock(dt);
    bankCredit(dt);
    slideObjectiveClocks(dt);
    if (!PLAY.includes(phase())) return;
    if (S.roundDeadlineAt !== null && S.vt >= S.roundDeadlineAt) { failRun('round-time-up'); return; }
    kit.batch(() => {
      if (!kit.rosterStatus().settled) kit.cancelAllHolds('roster-unsettled');
      kit.expireHolds();
      if (phase() === 'R3') getUp();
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
    for (const rv of S.revives) edge(rv.completeAt);
    for (const a of S.attacks) edge(a.hitAt);
    for (const ch of S.holds.values()) {
      const cap = ch.startedAt + (ch.kind === RITE_KIND ? RITE_CAP_MS : DOOR_CAP_MS);
      if (cap > S.vt) edge(cap);
    }
    for (const e of S.husks) { action(e.nextMoveAt); action(e.nextAtkAt); }
    if (phase() !== 'R3') return;
    // Jack's walk and swing are driven by checkProgress after every step, so these only need to END a step: future, never edge.
    const j = S.jack;
    if (j.suppressedUntil !== null) edge(j.suppressedUntil);
    future(j.riseAt);
    future(j.nextHopAt);
    future(j.swingReadyAt);
    future(S.nextRefillAt);
    const passIn = heirPassIn();
    if (passIn !== null) future(S.vt + passIn);
  }

  function retelegraph() {
    kit.retelegraph(S.attacks, (a) => (a.creatureId === 'jack' ? SWING_TELL_MS : HUSK_TELL_MS));
    if (S.attacks.length) log('attacks-retelegraphed', { count: S.attacks.length });
  }

  // ------------------------------------------------------------ roster
  function afterJoin(id) {
    const solo = S.players.size === 1;
    S.jack.maxHp = solo ? BOSS_HP_SOLO : BOSS_HP_PARTY;
    S.jack.hp = S.jack.maxHp;
    return { playerId: id, nodeId: 'hall', solo, soloNotice: solo ? 'solo: hard' : null };
  }

  function onConnectionChanged({ player: p, connected, hostDrop }) {
    if (!connected && p.id === S.heir) S.watch.goneAt = S.vt;
    if (connected || hostDrop) return;
    // A revive already running on this seat keeps going, or a phone that keeps dropping could never be helped up.
    // An open tell stays locked on its node: a drop-and-rejoin is never a dodge.
  }

  function releaseSeat(p) {
    cancelHold(p.id, 'seat-expired');
    cancelRevivesBy(p.id, 'seat-expired');
    S.revives = S.revives.filter((r) => r.targetId !== p.id);
    dropAttacksAimedAt(p.id, 'seat-expired');
  }

  const expireSeat = (pid, real) => expireSeats([pid], real);

  // ------------------------------------------------------------ commands
  function dispatch(pid, cmd, real) {
    const result = kit.dispatch(pid, cmd, real);
    return typeof cmd?.commandId === 'string' ? { ...result, commandId: cmd.commandId } : result;
  }

  // R3 rite commands: phase, then the public attempt id (a stale answer never costs a wrong rest).
  function attemptCheck(cmd) {
    if (phase() !== 'R3') return fail('WRONG_PHASE', 'the rite is performed in R3');
    if (typeof cmd.attemptId !== 'string' || !cmd.attemptId) return fail('INVALID_COMMAND', 'attemptId required');
    if (cmd.attemptId !== attemptId()) return fail('STALE_ATTEMPT', 'this attempt has ended');
    return null;
  }
  const unsettled = () => (kit.rosterStatus().settled ? null : fail('ROSTER_UNSETTLED', 'wait for disconnected seats to be reconciled'));

  function runCommand(pid, cmd) {
    const wasHeir = pid === S.heir;
    const result = heroCommand(pid, cmd);
    // Only accepted work counts: acks, cancels, rejects and reconnects leave the idle clock running.
    if (result.ok && wasHeir && pid === S.heir && HEIR_WORK.includes(cmd.type)) S.watch.idleAt = S.vt;
    return result;
  }

  function heroCommand(pid, cmd) {
    const p = player(pid);
    const ph = phase();
    const isHost = pid === S.host;
    const needAct = () => (p.downed ? fail('PLAYER_DOWNED', 'you are down') : null);
    const channelling = () => (isBusy(pid) ? fail('ALREADY_CHANNELLING', 'already performing a hold or revive') : null);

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
        S.heir = playersSorted()[createMulberry32(S.opts.seed, (S.opts.matchNonce + 1) | 0).int(n)].id;
        S.jack = freshJack(n === 1 ? BOSS_HP_SOLO : BOSS_HP_PARTY);
        S.camp = CAMP.createCampaign(DEFINITION_ID, 'PROGRESSIVE', {
          runId: `crimson-jack-${S.opts.roomId}-${S.opts.seed}`,
          hostActorId: S.host,
          layoutId: S.opts.roomId,
          partyAtStart: playersSorted().map((x) => x.id),
          seed: S.opts.seed,
          now: S.real,
        });
        log('begin', { scenarioId: SCENARIO_ID, players: n, heirId: S.heir, bossHpMax: S.jack.maxHp, solo: n === 1 });
        return ok({ phase: phase(), heirId: S.heir, bossHpMax: S.jack.maxHp, solo: n === 1, soloNotice: n === 1 ? 'solo: hard' : null });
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
        cancelHold(pid, 'bearer-moved');
        cancelRevivesBy(pid, 'bearer-moved');
        p.nodeId = target.id;
        log('player-moved', { playerId: pid, nodeId: target.id });
        return ok({ nodeId: target.id });
      }
      case 'pickupItem':
      case 'dropItem': {
        const pickup = cmd.type === 'pickupItem';
        const guard = () => needAct() || channelling() ||
          (pickup && pid !== S.heir ? fail('ITEM_UNAVAILABLE', 'that item is not available here') : null);
        const res = pickup ? kit.pickupItem(pid, cmd, { guard, capacity: ITEM_CAPACITY }) : kit.dropItem(pid, cmd, { guard });
        if (res.err) {
          return ['UNKNOWN_ITEM', 'ITEM_NOT_STAGED', 'WRONG_NODE', 'ITEM_NOT_CARRIED', 'BAG_FULL'].includes(res.err.error.code)
            ? fail('ITEM_UNAVAILABLE', 'that item is not available here') : res.err;
        }
        log(pickup ? 'gift-taken' : 'gift-dropped', { playerId: pid, gift: res.item.typeId });
        return ok({ itemId: res.item.id });
      }
      case 'readStone': {
        const d = needAct(); if (d) return d;
        if (ph !== 'R3') return fail('WRONG_PHASE', 'the stones are read in R3');
        if (!isSolo()) return fail('NOT_SOLO', 'your clues come to your own phone');
        const category = STONES[p.nodeId];
        if (!category) return fail('WRONG_NODE', 'there is no mourning stone here');
        if (!surfaced(category)) return fail('STONE_DARK', 'the stone is still dark');
        const b = channelling(); if (b) return b;
        if (!S.rite.read.includes(category)) S.rite.read.push(category);
        log('stone-read', { playerId: pid, nodeId: p.nodeId });
        return ok({ clues: cluesOf(pid).filter((c) => c.category === category) });
      }
      case 'beginDoor': {
        const d = needAct(); if (d) return d;
        if (ph !== 'R3') return fail('WRONG_PHASE', 'the door is held in R3');
        if (!isSolo() && pid === S.heir) return fail('HEIR_CANNOT_HOLD', 'the Heir cannot hold the door');
        if (p.nodeId !== DOOR_NODE) return fail('WRONG_NODE', `the door is at ${DOOR_NODE}`);
        if (p.doorCdUntil !== null && S.vt < p.doorCdUntil) return fail('COOLDOWN', 'your arms need a moment');
        const b = channelling() || unsettled(); if (b) return b;
        const h = newHold(pid, DOOR_KIND, DOOR_NODE, isSolo() ? BAR_HOLD_MS : 0);
        if (h.err) return h.err;
        log('door-hold-started', { playerId: pid });
        return ok(holdResult(h.ch));
      }
      case 'finishDoor': {
        const d = needAct(); if (d) return d;
        if (ph !== 'R3') return fail('WRONG_PHASE', 'the door is held in R3');
        if (!isSolo()) return fail('NOT_SOLO', 'hold the door, do not bar it');
        const u = unsettled(); if (u) return u;
        const h = requireOwnHold(pid, DOOR_KIND, cmd);
        if (h.err) return h.err;
        if (S.vt < h.ch.completeAt) return fail('HOLD_TOO_SHORT', 'keep pushing the bar home');
        S.rite.barUntil = S.vt + BAR_MS;
        endHold(pid, 'barred');
        log('door-barred', { playerId: pid, durationMs: BAR_MS });
        return ok({ barredMs: BAR_MS });
      }
      case 'beginRite': {
        const d = needAct(); if (d) return d;
        const e = attemptCheck(cmd); if (e) return e;
        if (pid !== S.heir) return fail('NOT_HEIR', 'only the Heir speaks the rite');
        if (!FACINGS.includes(cmd.facing)) return fail('INVALID_COMMAND', 'facing must be hearth, door, window or stair');
        if (!SPOTS.includes(p.nodeId)) return fail('WRONG_NODE', 'this is not a grave');
        const gift = kit.inventoryOf(pid)[0];
        if (!gift) return fail('NO_GIFT', 'carry a gift to the grave');
        if (!S.jack.risen || !isDown() || !(isSolo() ? barred() && S.rite.barUntil - S.vt >= BAR_MIN_MS : doorOk())) {
          return fail('RITUAL_BLOCKED', 'he must be down and the door held');
        }
        if (p.riteCdUntil !== null && S.vt < p.riteCdUntil) return fail('COOLDOWN', 'gather yourself first');
        const b = channelling() || unsettled(); if (b) return b;
        const h = newHold(pid, RITE_KIND, p.nodeId, RITE_MS, gift);
        if (h.err) return h.err;
        S.rite.creditMs = 0;
        S.rite.facing = cmd.facing;
        dropAttacksAimedAt(pid, 'target-committed');
        S.jack.suppressedUntil = Math.min(S.jack.suppressedUntil, S.vt + WAKE_MS);
        log('rite-started', { playerId: pid, nodeId: p.nodeId, attemptId: attemptId(), wakesInMs: S.jack.suppressedUntil - S.vt });
        return ok(holdResult(h.ch, { attemptId: attemptId(), durationMs: RITE_MS }));
      }
      case 'finishRite': {
        const d = needAct(); if (d) return d;
        const e = attemptCheck(cmd); if (e) return e;
        const u = unsettled(); if (u) return u;
        const h = requireOwnHold(pid, RITE_KIND, cmd);
        if (h.err) return h.err;
        if (isDown() || !doorOk()) return fail('RITUAL_BLOCKED', 'he must be up and the door held');
        if (S.rite.creditMs < RITE_MS) return fail('HOLD_TOO_SHORT', 'the rite is not finished');
        return restJack(pid, h.ch);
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
        // A door holder may brace aside without letting go; every other channel blocks it.
        if (S.holds.get(pid)?.kind !== DOOR_KIND) { const b = channelling(); if (b) return b; }
        const aimed = S.attacks.filter((a) => a.gen === S.stopGeneration && (a.creatureId === 'jack'
          ? !(a.door && isSolo()) && a.nodeIds.includes(p.nodeId) && !a.evaded.includes(pid)
          : a.targetId === pid));
        if (!aimed.length) return fail('NO_CHARGE', 'no attack is aimed at you');
        const close = aimed.filter((a) => a.hitAt - S.vt <= SIDESTEP_WINDOW_MS);
        if (!close.length) return fail('TOO_EARLY', 'sidestep in the last 500 ms before the hit');
        for (const a of close) {
          if (a.creatureId === 'jack') a.evaded.push(pid);
          else dropAttack(a, 'sidestepped');
        }
        return ok({ evaded: close.length });
      }
      case 'strike': {
        const d = needAct(); if (d) return d;
        if (!PLAY.includes(ph)) return fail('WRONG_PHASE', 'strike during a round');
        if (typeof cmd.targetId !== 'string' || !cmd.targetId.trim()) return fail('INVALID_COMMAND', 'targetId required');
        if (cmd.weapon !== undefined && cmd.weapon !== 'sword' && cmd.weapon !== 'punch') return fail('INVALID_COMMAND', 'weapon must be sword or punch');
        const b = channelling(); if (b) return b;
        if (p.strikeAt !== null && S.vt - p.strikeAt < STRIKE_COOLDOWN_MS) return fail('COOLDOWN', 'strike is cooling down');
        const dmg = force(S, cmd.weapon === 'punch' ? PUNCH_DAMAGE : STRIKE_DAMAGE);
        const tid = cmd.targetId.trim();
        if (tid === 'jack') return strikeJack(pid, p, dmg);
        const husk = huskById(tid);
        if (!husk) return fail('NOT_FOUND', 'that target is not here');
        if (hops(p.nodeId, husk.nodeId) > STRIKE_RANGE_HOPS) return fail('OUT_OF_RANGE', 'too far from the target');
        p.strikeAt = S.vt;
        husk.health = Math.max(0, husk.health - dmg);
        const dead = husk.health === 0;
        log('enemy-struck', { playerId: pid, targetId: husk.id, dead });
        if (dead) {
          S.husks.splice(S.husks.indexOf(husk), 1);
          for (const a of S.attacks.filter((x) => x.creatureId === husk.id)) dropAttack(a, 'enemy-dead');
        }
        return ok({ targetId: husk.id, damage: dmg, remainingHealth: husk.health, dead });
      }
      case 'revive': {
        const d = needAct(); if (d) return d;
        if (!PLAY.includes(ph)) return fail('WRONG_PHASE', 'no revives outside a round');
        const b = channelling(); if (b) return b;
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
  function getSnapshot(pid, opts) {
    const ph = phase();
    const me = pid ? player(pid) : null;
    const myHold = me ? S.holds.get(me.id) || null : null;
    const hold = myHold ? kit.holdView(myHold) : null;
    if (hold && hold.kind === RITE_KIND) {
      hold.remainingMs = Math.max(0, RITE_MS - S.rite.creditMs);
      hold.completeAt = S.vt + hold.remainingMs;
    }
    const j = S.jack;
    const d = me ? distMap(me.nodeId) : null;
    const inReach = (nodeId) => (d.has(nodeId) ? d.get(nodeId) : Infinity) <= STRIKE_RANGE_HOPS;
    const down = isDown();
    const rite = riteHolder();
    const passView = () => {
      const left = heirPassIn();
      return left === null || left > HEIR_WARN_MS ? null : Math.max(0, left);
    };

    const roles = (id) => [
      ...(id === S.heir ? ['heir'] : []),
      ...(holdOfKind(id, DOOR_KIND) ? ['door'] : []),
      ...(holdOfKind(id, RITE_KIND) ? ['rite'] : []),
    ];
    const strikeTargets = [];
    if (me && !me.downed && PLAY.includes(ph)) {
      for (const e of S.husks) if (inReach(e.nodeId)) strikeTargets.push(e.id);
      if (ph === 'R3' && j.risen && !down && inReach(j.nodeId)) strikeTargets.push('jack');
    }
    const gifts = Array.from(S.items.values()).map((it) => ({ id: it.id, name: it.typeId, nodeId: it.nodeId, carriedBy: it.carriedBy }));

    const snap = {
      type: 'snapshot',
      scenarioId: SCENARIO_ID,
      at: S.vt,
      stopGeneration: S.stopGeneration,
      round: { id: 'CRIMSON_JACK', scenarioId: SCENARIO_ID, state: ph, complete: TERMINAL.includes(ph) && ph !== 'STOPPED' },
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
        nearbyItems: gifts.filter((g) => g.nodeId === me.nodeId && me.id === S.heir).map((g) => g.id),
        clues: cluesOf(me.id),
        hold,
        doorReadyInMs: me.doorCdUntil === null ? 0 : Math.max(0, me.doorCdUntil - S.vt),
        riteReadyInMs: me.riteCdUntil === null ? 0 : Math.max(0, me.riteCdUntil - S.vt),
      } : null,
      players: playersSorted().map((p) => ({
        id: p.id, name: p.name, nodeId: p.nodeId, connected: p.connected, downed: p.downed, roles: roles(p.id),
      })),
      nodes: Array.from(S.graph.values()).map((n) => ({
        id: n.id, label: n.label, tags: n.tags.slice(), forbidden: n.forbidden, connections: n.connections.slice(),
      })),
      jack: {
        risen: j.risen,
        nodeId: j.risen ? j.nodeId : null,
        riseInMs: !j.risen && j.riseAt !== null ? Math.max(0, j.riseAt - S.vt) : null,
        down,
        downRemainingMs: down ? Math.max(0, j.suppressedUntil - S.vt) : 0,
        braced: isBraced(),
        bracedRemainingMs: isBraced() ? j.bracedUntil - S.vt : 0,
        hp: j.hp,
        maxHp: j.maxHp,
        hpVestigial: true,
        tier: S.rite.wrongRests,
        recoveries: j.recoveries,
        outcome: j.outcome,
      },
      creature: { species: 'crimson-jack', nodeId: j.risen ? j.nodeId : null, frozen: down },
      haunt: {
        scenarioId: SCENARIO_ID,
        phase: ph,
        host: S.host,
        hostPaused: S.hostPaused,
        pauseReason: S.hostPaused ? 'host-disconnected' : null,
        minPlayers: MIN_PLAYERS,
        solo: (S.N || S.players.size) === 1,
        soloNotice: (S.N || S.players.size) === 1 ? 'solo: hard' : null,
        heirId: S.heir,
        heirPassInMs: passView(),
        round: { remainingMs: S.roundDeadlineAt === null ? null : Math.max(0, S.roundDeadlineAt - S.vt) },
        rite: {
          attemptId: attemptId(),
          wrongRests: S.rite.wrongRests,
          playerId: rite,
          creditMs: rite ? S.rite.creditMs : 0,
          durationMs: RITE_MS,
          spots: SPOTS.slice(),
          gifts: GIFTS.slice(),
          facings: FACINGS.slice(),
          clueInMs: r3() && S.rite.surfaceAt
            ? Object.fromEntries(CATEGORIES.map((c, i) => [c, Math.max(0, S.rite.surfaceAt[i] - S.vt)])) : null,
        },
        door: {
          nodeId: DOOR_NODE,
          holderIds: doorHolders().map((p) => p.id),
          barred: barred(),
          barRemainingMs: barredView(),
        },
        gifts,
        stones: isSolo() ? Object.entries(STONES).map(([nodeId, category]) => ({ nodeId, category, lit: surfaced(category) })) : [],
        breather: ph.startsWith('BREATHER') ? { remainingMs: Math.max(0, BREATHER_MS - S.breatherElapsed) } : null,
        wave: activeLogicalPhase() === 'R2' ? { index: S.wave, total: R2_WAVES } : null,
        enemies: S.husks.map((e) => ({ id: e.id, kind: 'husk', nodeId: e.nodeId, health: e.health, alive: true })),
        strikeTargets,
        attacks: S.attacks.map((a) => {
          const v = { id: a.id, creatureId: a.creatureId, hitInMs: Math.max(0, a.hitAt - S.vt) };
          if (a.creatureId !== 'jack') return Object.assign(v, { targetId: a.targetId, nodeId: null });
          Object.assign(v, { kind: a.kind, nodeIds: a.nodeIds.slice(), nodeId: a.nodeIds[0] });
          // Only the viewer's own copy of a room tell names them, so the host's physical-sidestep check works unchanged.
          if (me && !me.downed && !(a.door && isSolo()) && a.nodeIds.includes(me.nodeId) && !a.evaded.includes(me.id)) v.targetId = me.id;
          return v;
        }),
        revives: S.revives.map((x) => ({ reviverId: x.reviverId, targetId: x.targetId, remainingMs: Math.max(0, x.completeAt - S.vt) })),
      },
    };
    if (opts && opts.director === true) {
      const { answer, order } = draw();
      snap.director = { answer, order, facing: S.rite.facing, privateLog: clone(S.privateLog) };
    }
    return snap;
  }

  // ------------------------------------------------------------ checkpoint / restore
  const HAUNT_KEYS = ['N', 'heir', 'watch', 'rite', 'jack', 'husks', 'huskSerial', 'spawnCursor', 'attacks', 'atkN', 'wave', 'revives',
    'roundDeadlineAt', 'nextRefillAt'];

  function checkpoint() {
    const own = Object.fromEntries(HAUNT_KEYS.map((k) => [k, S[k]]));
    return clone(Object.assign({ v: 1, scenarioId: SCENARIO_ID, opts: S.opts }, kit.checkpointCore(), own, { items: Array.from(S.items.values()) }));
  }

  function restore(cp, realNow) {
    const c = clone(typeof cp === 'string' ? JSON.parse(cp) : cp);
    S = build(c.opts);
    kit.restoreCore(c, seatDefaults, realNow);
    for (const k of HAUNT_KEYS) S[k] = c[k];
    S.items = new Map(c.items.map((it) => [it.id, it]));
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
    reset: (opts) => { S = build(Object.assign({}, S.opts, { matchNonce: freshNonce(S.opts.matchNonce, 1) }, opts)); return api; },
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
  createCrimsonJackHaunt,
  createHaunt: createCrimsonJackHaunt,
  drawFor,
  dealFor,
  SCENARIO_ID,
  DEFINITION_ID,
  LAID_OUTCOME,
  RISEN_X3_OUTCOME,
  PARTY_WIPED_OUTCOME,
  INSUFFICIENT_ROSTER_OUTCOME,
  ROUND_TIME_UP_OUTCOME,
  DOOR_NODE,
  GIFT_NODE,
  JACK_NODE,
  SPOTS,
  GIFTS,
  FACINGS,
  CATEGORIES,
  STONES,
  DOOR_KIND,
  RITE_KIND,
  PLAYABLE_NODES,
  SPAWN_CYCLE,
  ITEM_CAPACITY,
  MIN_PLAYERS,
  MAX_PLAYERS,
  CLUE_EVERY_MS,
  CLUE_SPILL_MS,
  HEIR_GONE_MS,
  HEIR_IDLE_MS,
  HEIR_STALL_MS,
  HEIR_WARN_MS,
  SOLO_CLUE_EVERY_MS,
  SOLO_SWING_EXTRA_MS,
  DUO_SWING_EXTRA_MS,
  RISE_MS,
  RITE_MS,
  RITE_CAP_MS,
  WAKE_MS,
  SAFETY_DOWN_MS,
  DOOR_CAP_MS,
  BAR_HOLD_MS,
  BAR_MS,
  BAR_MIN_MS,
  HOLD_COOLDOWN_MS,
  SAFE_REASONS,
  DORMANT_MS,
  BRACED_MS,
  DOWN_MS,
  WRONG_REST_LOSS,
  TIERS,
  SWING_TELL_MS,
  SWING_DAMAGE,
  ROUND_LIMIT_MS,
  R3_LIMIT_PARTY_MS,
  R3_LIMIT_SOLO_MS,
  REFILL_MS,
  ATTACK_STAGGER_MS,
  BOSS_HP_PARTY,
  BOSS_HP_SOLO,
  STRIKE_DAMAGE,
  PUNCH_DAMAGE,
  STRIKE_COOLDOWN_MS,
  SUPPRESS_DAMAGE,
  SUPPRESS_WINDOW_MS,
  HUSK_HEALTH,
  HUSK_DAMAGE,
  HUSK_MOVE_EVERY_MS,
  HUSK_ATTACK_EVERY_MS,
  HUSK_TELL_MS,
  SIDESTEP_WINDOW_MS,
  R1_HUSK_COUNT,
  R2_WAVES,
  HUSKS_PER_WAVE,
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
};
