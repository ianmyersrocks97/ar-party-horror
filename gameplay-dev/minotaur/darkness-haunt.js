'use strict';

/*
 * The Darkness full-haunt authoritative loop director (H1-01.burn-the-darkness: "Burn the Darkness").
 *
 * Pure, clock-injected (`advanceTo(realMs)`), no wall-clock reads and no Math.random. This haunt has NO random draw at all: every
 * cadence is deterministic and public (the seed and match nonce only name the run). Built on haunt-kit.js (clock, phases, ALL-STOP,
 * seats, holds, command envelope, judgement gate, checkpoint core). Spec (binding): C:/haunt-work/wave14/specs/H1-01-darkness.md.
 * Tags: LOCKED = owner lock; SOURCE = number printed in L02 or the finale slice; DESIGN DRAFT = chosen by the spec, Ian may override.
 *
 * Flow: LOBBY -> begin (solo: hard when one seat) -> PREP -> start -> R1 (3 shamblers) -> BREATHER_1 -> R2 (2 waves of 2, the
 *   Darkness joins at wave two, clear = all four dead AND one rehearsal anchor burned) -> BREATHER_2 -> R3 (all five anchors alight,
 *   the Darkness hunts, N shamblers refilled every 30 s).
 * Win (R3 only): burn all five anchors, each a 5 s kit hold -> DARKNESS_BURNED_OUT. Multiplayer: every burn needs a free Watcher
 *   (no solo carry); losing the Watcher RESETS the burn.
 * Loss: solo third tag (DARKNESS_THREE_TAGS), PARTY_WIPED, INSUFFICIENT_ROSTER, ROUND_TIME_UP. Multiplayer third tag DOWNS the hero
 *   (revivable, tags reset, never a quota discount).
 * The Darkness cannot be struck: its health is the burn meter (hp = max * (5 - burned) / 5), never a win route.
 */

const { buildGraph } = require('./engine.js');
const fixture = require('./fixture.js');
const contract = require('../minotaur-scene/sandbox/contract.cjs');
const CAMP = require('../minotaur-scene/sandbox/content/campaign-lifecycle.cjs');

const {
  createHauntKit, freshNonce, normalizeNonce, floorMs, clone, fail, ok,
  PLAY, MOVING, TERMINAL,
  HOLD_LEASE_MS, BREATHER_MS, DISCONNECT_GRACE_MS, MAX_PLAYERS, MAX_CATCHUP_MS,
} = require('./haunt-kit.js');
const { soak, force } = require('./haunt-shop.js');

const SCENARIO_ID = 'H1-01.burn-the-darkness'; // SOURCE slice id (extra-haunts.cjs:7)
const DEFINITION_ID = 'campaign.tribute-is-due.draft';
const BURNED_OUT_OUTCOME = 'DARKNESS_BURNED_OUT';
const THREE_TAGS_OUTCOME = 'DARKNESS_THREE_TAGS';
const PARTY_WIPED_OUTCOME = 'PARTY_WIPED';
const INSUFFICIENT_ROSTER_OUTCOME = 'INSUFFICIENT_ROSTER';
const ROUND_TIME_UP_OUTCOME = 'ROUND_TIME_UP';
const HAUNT_STOPPED_OUTCOME = 'HAUNT_STOPPED'; // host-level codes: the engine never emits these itself
const HOST_LOST_OUTCOME = 'HOST_LOST';

// SOURCE slice bindings burn-1 .. burn-5 (extra-haunts.cjs:19). The choice and the two left out (spine, mouth) are justified in spec s5.
const ANCHOR_NODES = Object.freeze(['hall', 'hall-fork', 'corner-a', 'corner-b', 'tribute-door']);
const ANCHORS_REQUIRED = ANCHOR_NODES.length; // SOURCE (5)
const BURN_MS = 5000; // SOURCE (L02:281, slice durationMs): ONE burn stage
// DESIGN DRAFT (overseer ruling r2, pacing): an R3 anchor goes out only after ANCHOR_STAGES 5 s stages (each anchor is still extinguished
// ONCE: the stages are progress toward that one extinguish). The R2 rehearsal anchor is a single stage. The Darkness RELIGHTS a partly
// burned anchor when it steps onto it, and only ONE burn runs in the room at a time. Solo (same 3 stages) forgives ONE tag per
// extinguished anchor: without it the human-model bot won only 25% of solo runs (a lone hero is always in the Darkness's reach).
const ANCHOR_STAGES = 3;
const REHEARSAL_STAGES = 1;
const TAG_LIMIT = 3; // SOURCE count (DRAFT in source)
const MIN_PLAYERS = 1; // SOURCE slice minPlayers
const MULTI_MIN_HUMANS = 2; // spec: multiplayer needs two retained seats
const WATCH_RANGE_HOPS = 1; // DESIGN DRAFT: a Watcher stands on the burner's node or one edge away
const DARKNESS_ID = 'darkness';
const DARKNESS_NODE = 'mouth'; // DESIGN DRAFT: the leaf and lair; never an anchor

const BOSS_HP_PARTY = 200; // LOCKED
const BOSS_HP_SOLO = 100; // LOCKED
const RUNNER_DAMAGE = 20; // LOCKED boss hit (a tag)
const RUNNER_STEP_MS = 2000; // DESIGN DRAFT: "Runner-form" is twice a shambler's pace (enemies only, never players)
const ATTACK_EVERY_MS = 6000; // DESIGN DRAFT (shared default; first check at spawn + 6000)
const TELL_MS = 1000; // LOCKED minimum
const SIDESTEP_WINDOW_MS = 500;

const SHAMBLER_HP = 20; // LOCKED swarm
const SHAMBLER_DAMAGE = 10; // LOCKED swarm
const SHAMBLER_STEP_MS = 4000; // DESIGN DRAFT (shared default)
// DESIGN DRAFT (overseer ruling, r1 P1): each shambler's check grid is phase-shifted off the Darkness's 6000 ms beat, by serial:
// first check at spawn + 6000 + 1000 * (1 + (serial - 1) % 5), then every 6000. Deterministic and public; it gives the Watcher a job.
const SHAMBLER_PHASE_STEP_MS = 1000;
const SHAMBLER_PHASE_SLOTS = 5;
const REFILL_EVERY_MS = 30000; // SOURCE (L02:281, 287)
const R1_SHAMBLERS = 3;
const R2_WAVES = 2;
const R2_WAVE_SIZE = 2;
const SPAWN_CYCLE = ['corner-a', 'corner-b', 'spine']; // DESIGN DRAFT (shared rules)
const ROUND_TIME_LIMIT_MS = 300000; // DESIGN DRAFT anti-stall backstop per active round

const STRIKE_DAMAGE = 20; // LOCKED base sword
const STRIKE_COOLDOWN_MS = 1000;
const STRIKE_RANGE_HOPS = 1;
const PLAYER_HP = 100;
const PLAYER_SANITY = 100;
const REVIVE_MS = 3000; // LOCKED
const REVIVE_HP = 50; // LOCKED
const REVIVE_SANITY = 0; // LOCKED
const TRACKING_IMMUNITY_DELAY_MS = 2500;
const SOLO_NOTICE = 'solo: hard';
// Declared before start (owner lock): it must state the real rule. HP, not tags, ends most solo losses (measured r3: 6 HP wipes vs 3 tag losses).
const SOLO_RULE = 'burn all 5 anchors before the third tag; each anchor you burn out forgives one tag, and losing all your HP also ends the run';
const HALL_NODE = 'hall';
const WATCHER_HINT = 'stand with the burner, strike what comes, draw the dark away';
// DESIGN DRAFT (overseer lesson "no free dodges", r3 P2-1): a burn that its own burner ends (cancel, a move away, a lapsed lease, a tracking
// loss) starts a re-begin cooldown for THAT seat, so begin / cancel can never squat the room's single burn slot. A burn ended by anything
// else (a hit, the Watcher lost, a stop, a round end) costs nothing: the victim is not punished for the boss's hit.
const BURN_COOLDOWN_MS = 3000;
const BURN_COOLDOWN_REASONS = Object.freeze(['cancel', 'bearer-moved', 'lease-expired', 'tracking-lost']);

// cancelChannels reasons that freeze (rather than end) in-flight tells.
const KEEP_TELLS_REASONS = new Set(['all-stop', 'host-disconnected', 'host-expired']);

const ord = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const pad3 = (v) => String(v).padStart(3, '0');

function createDarknessHaunt(options = {}) {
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
      onHoldCancelled,
      checkProgress,
      validateChannels,
      cancelChannels: cancelChannelExtras,
      cancelPlayerChannels: cancelRevivesOf,
      isChannelling: (pid) => S.revives.some((r) => r.reviverId === pid),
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
    phase, isPlay, log, player, playersSorted,
    holdOf, isBusy, newHold, holdResult, cancelHold, requireHold, expireHolds, holdEntriesByPriority,
    advanceTo, doAllStop, forceAllStop, addPlayer, setConnected, setTrackingState, expireSeats,
  } = kit;

  // ------------------------------------------------------------ build / state
  const newDarkness = () => ({ id: DARKNESS_ID, present: false, nodeId: null, spawnedAt: 0, nextMoveAt: 0, nextAttackAt: 0 });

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
      round: null, // { n, startedAt, endsAt, nextRefillAt, wave, burned }
      shamblers: [],
      shamblerN: 0,
      spawnCursor: 0,
      darkness: newDarkness(),
      attacks: [], // every public tell: shambler / runner
      atkN: 0,
      strikeAt: new Map(),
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
  // Able = living, connected, tracking. Only able actors fill roles or are chosen by NEW attacks.
  const able = (p) => Boolean(p) && p.connected && !p.downed && p.trackingState === 'tracking';
  const ablePlayers = () => playersSorted().filter(able);
  // New tells may select a connected, living hero whose tracking went lost less than the immunity delay ago (last known node), so a
  // camera cover at the check beat never skips the tell. Roles (burner, Watcher, strike, revive) still need `able`.
  const targetable = (p) => Boolean(p) && p.connected && !p.downed && (p.trackingState === 'tracking' ||
    (p.trackingLostAtVt !== null && S.vt - p.trackingLostAtVt < S.trackingImmunityDelayMs)); // the strict < IS the immunity boundary
  const targetablePlayers = () => playersSorted().filter(targetable);
  const shamblerPhaseMs = (serial) => SHAMBLER_PHASE_STEP_MS * (1 + ((serial - 1) % SHAMBLER_PHASE_SLOTS));
  const inRoundPhase = () => PLAY.includes(phase());
  const liveShamblers = () => S.shamblers.filter((e) => e.status === 'ALIVE').sort((a, b) => a.serial - b.serial);
  const shamblerById = (id) => S.shamblers.find((e) => e.id === id) || null;
  const burnedCount = () => (S.round ? S.round.burned.length : 0);
  const darknessHp = () => Math.floor((bossMaxHp() * (ANCHORS_REQUIRED - burnedCount())) / ANCHORS_REQUIRED);
  const stagesNeeded = () => (phase() !== 'R3' ? REHEARSAL_STAGES : ANCHOR_STAGES);
  const stageOf = (nodeId) => (S.round && S.round.stages[nodeId]) || 0;
  // A late tick (a roster-unsettled window, a coarse step) SKIPS the beats it missed: the enemy stays on its own grid, so the r1
  // stagger can never collapse onto one beat. In normal play vt === next, so this is exactly next + period.
  const nextBeat = (next, period) => { let n = next + period; while (n <= S.vt) n += period; return n; };
  const burnHolds = () => Array.from(S.holds.values()).filter((c) => c.kind === 'burn').sort((a, b) => ord(a.playerId, b.playerId));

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

  // The Watcher (spec s2): an able hero other than the burner, free of any hold or revive, on the burner's node or one edge away.
  const watcherFor = (burnerId, nodeId) => ablePlayers()
    .find((q) => q.id !== burnerId && !isBusy(q.id) && hops(q.nodeId, nodeId) <= WATCH_RANGE_HOPS) || null;

  // ------------------------------------------------------------ damage / tags / down / revive / lose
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
      log('damage-blocked-tracking-loss', { playerId: pid, source });
      return false;
    }
    p.hp = Math.max(0, p.hp - soak(p, amount));
    log('damage', { playerId: pid, source }); // exact HP is self-view only (spec s11): the amount goes to the Director log
    kit.plog('damage', { playerId: pid, amount, source });
    if (p.hp === 0) kit.down(pid, { source });
    else interruptActor(pid, 'bearer-damaged');
    return true;
  }

  // A landed Darkness hit is a tag. Solo: the third ends the run (judged). Multiplayer: the third DOWNS the hero (revivable).
  function tagHero(p) {
    p.tags += 1;
    log('tagged', { playerId: p.id, count: p.tags });
    if (p.tags >= TAG_LIMIT && !soloHard() && !p.downed) kit.down(p.id, { source: 'darkness-tags' });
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
      p.tags = 0; // spec s7: a revived hero is pulled back from the dark
      log('revived', { playerId: p.id, source: info.source });
    } else if (info.lost) {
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
    log('failed', { outcome, burned: burnedCount() });
  }

  // THE loss verdict (kit.judge is the only door). Order after the phase timeout: PARTY_WIPED, INSUFFICIENT_ROSTER, scenario loss.
  function judgeRun(ph, roster) {
    if (roster.living === 0) { failRun(PARTY_WIPED_OUTCOME); return; }
    if (!soloHard() && roster.size < MULTI_MIN_HUMANS) { failRun(INSUFFICIENT_ROSTER_OUTCOME); return; }
    judgeTags();
  }

  function judgeUnsettled(ph, roster) {
    // Leave a higher-priority roster loss to the expiry batch.
    if (roster.living === 0 || (!soloHard() && roster.size - roster.unsettled.length < MULTI_MIN_HUMANS)) return;
    judgeTags();
  }

  function judgeTags() {
    if (soloHard() && playersSorted().some((p) => p.tags >= TAG_LIMIT)) failRun(THREE_TAGS_OUTCOME);
  }

  // ------------------------------------------------------------ tells (shambler / Darkness)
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
  const sourceOf = (id) => {
    if (id === DARKNESS_ID) return S.darkness.present ? S.darkness : null;
    const e = shamblerById(id);
    return e && e.status === 'ALIVE' ? e : null;
  };

  function killShambler(e, byId) {
    e.status = 'DEAD';
    for (const a of S.attacks.filter((x) => x.sourceId === e.id)) dropAttack(a, 'enemy-dead');
    log('enemy-struck', { playerId: byId, targetId: e.id, dead: true });
  }

  function resolveAttack(a) {
    const idx = S.attacks.indexOf(a);
    if (idx !== -1) S.attacks.splice(idx, 1);
    const src = sourceOf(a.sourceId);
    const target = player(a.targetId);
    let outcome = 'hit';
    if (!target || target.nodeId !== a.nodeId || !src || hops(src.nodeId, target.nodeId) > 1 || !target.connected || target.downed) outcome = 'missed';
    else {
      const landed = damagePlayer(a.targetId, a.damage, a.kind);
      outcome = landed ? 'hit' : 'blocked';
      if (landed && a.kind === 'runner') tagHero(target);
    }
    log('attack-resolved', { id: a.id, kind: a.kind, sourceId: a.sourceId, targetId: a.targetId || null, outcome });
  }

  // Resolve due tells before any movement in the step. A tell whose source is gone or whose target is down/immune never lands.
  function resolveDueAttacks() {
    for (const a of S.attacks.slice().sort((x, y) => x.hitAt - y.hitAt || ord(x.id, y.id))) {
      if (!S.attacks.includes(a)) continue;
      const src = sourceOf(a.sourceId);
      const p = a.targetId ? player(a.targetId) : null;
      if (a.gen !== S.stopGeneration) dropAttack(a, 'stop-generation');
      else if (!src) dropAttack(a, 'enemy-gone');
      else if (a.targetId && (!p || !p.connected || p.downed)) dropAttack(a, 'target-down');
      else if (p && p.trackingImmune) dropAttack(a, 'target-tracking-immune');
      else if (S.vt >= a.hitAt) resolveAttack(a);
      if (!inRoundPhase()) return;
    }
  }

  // ------------------------------------------------------------ the Darkness and the shamblers
  function spawnDarkness() {
    S.darkness = Object.assign(newDarkness(), {
      present: true, nodeId: DARKNESS_NODE, spawnedAt: S.vt,
      nextMoveAt: S.vt + RUNNER_STEP_MS, nextAttackAt: S.vt + ATTACK_EVERY_MS,
    });
    log('darkness-arrived', { nodeId: DARKNESS_NODE });
  }

  function spawnShambler(wave) {
    S.shamblerN += 1;
    const nodeId = SPAWN_CYCLE[S.spawnCursor % SPAWN_CYCLE.length];
    S.spawnCursor += 1;
    const e = {
      id: `shambler-${pad3(S.shamblerN)}`, // a stable public spawn serial
      serial: S.shamblerN,
      wave,
      nodeId,
      hp: SHAMBLER_HP,
      status: 'ALIVE',
      spawnedAt: S.vt,
      nextMoveAt: S.vt + SHAMBLER_STEP_MS,
      nextAttackAt: S.vt + ATTACK_EVERY_MS + shamblerPhaseMs(S.shamblerN),
    };
    S.shamblers.push(e);
    log('enemy-spawned', { enemyId: e.id, nodeId, wave });
    return e;
  }

  // Nearest by shortest path, then node id, then hero id (all ordinal: no insertion order, no draw).
  function nearestHero(from, heroes, maxHops) {
    const d = distMap(from);
    return heroes.filter((p) => d.has(p.nodeId) && d.get(p.nodeId) <= maxHops)
      .sort((x, y) => d.get(x.nodeId) - d.get(y.nodeId) || ord(x.nodeId, y.nodeId) || ord(x.id, y.id))[0] || null;
  }

  function stepActor(e, kind, targets, walkTo) {
    if (S.vt >= e.nextAttackAt) {
      e.nextAttackAt = nextBeat(e.nextAttackAt, ATTACK_EVERY_MS);
      if (!isAttacking(e)) {
        const t = nearestHero(e.nodeId, targets, 1);
        if (t) {
          beginAttack({ kind, sourceId: e.id, targetId: t.id, nodeId: t.nodeId, damage: kind === 'runner' ? RUNNER_DAMAGE : SHAMBLER_DAMAGE, tellMs: TELL_MS });
        }
      }
    }
    if (S.vt >= e.nextMoveAt) {
      e.nextMoveAt = nextBeat(e.nextMoveAt, kind === 'runner' ? RUNNER_STEP_MS : SHAMBLER_STEP_MS);
      if (!isAttacking(e)) {
        const near = nearestHero(e.nodeId, walkTo, Infinity);
        const nxt = near && near.nodeId !== e.nodeId ? stepToward(e.nodeId, near.nodeId) : null;
        if (nxt) {
          e.nodeId = nxt;
          log('enemy-moved', { enemyId: e.id, nodeId: nxt });
          // The Darkness relights a PARTLY burned anchor it steps onto (never an extinguished one): the Watchers' lure job.
          if (kind === 'runner' && stageOf(nxt) > 0 && !S.round.burned.includes(nxt)) {
            delete S.round.stages[nxt];
            log('anchor-relit', { nodeId: nxt });
          }
        }
      }
    }
  }

  function stepEnemies() {
    if (!inRoundPhase()) return;
    const heroes = ablePlayers();
    const targets = targetablePlayers();
    // R3: shamblers walk toward the active burner (nearest burner by path, then node id, then hero id), else the nearest able hero.
    const burners = phase() === 'R3' ? heroes.filter((p) => S.holds.has(p.id) && S.holds.get(p.id).kind === 'burn') : [];
    // r3 P2-3: enemies walk toward the same set their tells select (`targets`), so a short tracking loss never changes public movement and a
    // lure does not silently fail on a blip. Past the immunity delay the hero drops out of both (spec §11: the accepted residual).
    if (S.darkness.present) stepActor(S.darkness, 'runner', targets, targets);
    for (const e of liveShamblers()) stepActor(e, 'shambler', targets, burners.length ? burners : targets);
  }

  function refillTick() {
    if (phase() !== 'R3' || !S.round || S.vt < S.round.nextRefillAt) return;
    S.round.nextRefillAt = nextBeat(S.round.nextRefillAt, REFILL_EVERY_MS); // missed refills never accumulate
    const missing = partyN() - liveShamblers().length;
    for (let i = 0; i < missing; i += 1) spawnShambler(1);
  }

  // ------------------------------------------------------------ holds / channels
  // Why a burn hold is no longer valid, or null. Pure: it reads state and changes nothing.
  function burnProblem(pid, ch) {
    const p = player(pid);
    const ph = phase();
    if (!able(p) || p.nodeId !== ch.nodeId || (ph !== 'R2' && ph !== 'R3') || !S.round || S.round.burned.includes(ch.nodeId)) return 'invalidated';
    if (!soloHard() && !watcherFor(pid, ch.nodeId)) return 'interrupted'; // generic: a public log never says WHY the Watcher failed
    return null;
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

  // Revives first, then ALL burn holds are judged against the SAME state and cancelled together: a cancelled burner can never
  // become another burn's Watcher inside the same pass, so the result does not depend on hold or id order.
  function validateChannels() {
    if (S.hostPaused || S.stopped || !S.players.size) return;
    S.revives = S.revives.filter((r) => {
      const a = player(r.reviverId);
      const b = player(r.targetId);
      const good = Boolean(able(a) && b && b.downed && b.connected && hops(a.nodeId, b.nodeId) <= 1 && PLAY.includes(phase()));
      if (!good) log('revive-cancelled', { reviverId: r.reviverId, targetId: r.targetId, reason: 'invalidated' });
      return good;
    });
    const bad = [];
    for (const [pid, ch] of holdEntriesByPriority()) {
      const p = player(pid);
      const base = Boolean(p && p.connected && !p.downed && p.trackingState === 'tracking' && PLAY.includes(phase()) && p.nodeId === ch.nodeId);
      const why = !base || ch.kind !== 'burn' ? 'invalidated' : burnProblem(pid, ch);
      if (why) bad.push([pid, why]);
    }
    for (const [pid, why] of bad) cancelHold(pid, why);
  }

  // ------------------------------------------------------------ rounds / progression
  function startRound(n) {
    S.round = { n, startedAt: S.vt, endsAt: S.vt + ROUND_TIME_LIMIT_MS, nextRefillAt: S.vt + REFILL_EVERY_MS, wave: 1, burned: [], stages: {} };
    S.shamblers = [];
    S.shamblerN = 0;
    S.spawnCursor = 0;
    S.attacks = [];
    S.strikeAt = new Map();
    S.darkness = newDarkness();
    for (const p of S.players.values()) { p.tags = 0; p.burnCdUntil = null; }
    if (n === 1) for (let i = 0; i < R1_SHAMBLERS; i += 1) spawnShambler(1);
    else if (n === 2) for (let i = 0; i < R2_WAVE_SIZE; i += 1) spawnShambler(1);
    else {
      spawnDarkness();
      for (let i = 0; i < partyN(); i += 1) spawnShambler(1);
    }
    log('round-started', { round: n, deadlineMs: ROUND_TIME_LIMIT_MS });
  }

  function reportClear(round) {
    S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep[`R${round}`], { complete: true }, S.real);
    S.breatherElapsed = 0;
    cancelChannels('round-cleared');
    S.attacks = [];
    S.strikeAt = new Map();
    S.shamblers = [];
    S.darkness = newDarkness();
    S.round = null;
    for (const p of playersSorted()) { // Heal in place. Logical nodes must stay aligned to the physical room.
      p.hp = PLAYER_HP;
      p.sanity = PLAYER_SANITY;
      p.tags = 0;
      p.downed = false;
      p.downedBy = null;
    }
    log('round-cleared', { round });
  }

  function enterPhase(ph) {
    if (ph === 'R1') startRound(1);
    else if (ph === 'R2') startRound(2);
    else if (ph === 'R3') {
      startRound(3);
      log('darkness-finale-ready', { anchors: ANCHOR_NODES.slice(), burnMs: BURN_MS, tagLimit: TAG_LIMIT });
    }
  }

  function winRun() {
    S.outcome = BURNED_OUT_OUTCOME;
    S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep.R3, { complete: true }, S.real);
    S.camp = CAMP.finishDebrief(S.camp, S.real);
    cancelChannels('complete');
    log('complete', { outcome: BURNED_OUT_OUTCOME, burned: burnedCount() });
  }

  function checkProgress() {
    kit.judge(); // Commands such as a revive or a cancel can end the run without changing a seat.
    if (!kit.canScheduleActions()) return;
    const ph = phase();
    if (ph === 'R3' && S.round && S.round.burned.length === ANCHORS_REQUIRED) { winRun(); return; }
    // The kit runs this after judging a step or reconciling an expiry batch. Only a surviving party can receive new tells.
    refillTick();
    stepEnemies();
    if (ph === 'R1') {
      if (S.shamblers.length > 0 && S.shamblers.every((e) => e.status === 'DEAD')) reportClear(1);
    } else if (ph === 'R2') {
      const w = S.round;
      if (!w) return;
      if (w.wave === 1 && S.shamblers.every((e) => e.status === 'DEAD')) {
        w.wave = 2;
        log('wave-cleared', { wave: 1 });
        for (let i = 0; i < R2_WAVE_SIZE; i += 1) spawnShambler(2);
        spawnDarkness(); // the hunt starts now
      } else if (w.wave === R2_WAVES && w.burned.length >= 1 && S.shamblers.every((e) => e.status === 'DEAD')) reportClear(2);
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
  function timers({ edge, future }) {
    const action = kit.canScheduleActions() ? edge : future;
    for (const p of S.players.values()) {
      if (p.trackingState !== 'tracking' && !p.trackingImmune && p.trackingLostAtVt !== null) edge(p.trackingLostAtVt + S.trackingImmunityDelayMs);
    }
    if (S.round) edge(S.round.endsAt);
    for (const a of S.attacks) edge(a.hitAt);
    for (const r of S.revives) edge(r.completeAt);
    for (const e of S.shamblers) {
      if (e.status !== 'ALIVE') continue;
      action(e.nextMoveAt);
      action(e.nextAttackAt);
    }
    if (S.darkness.present) { action(S.darkness.nextMoveAt); action(S.darkness.nextAttackAt); }
    if (phase() === 'R3' && S.round) action(S.round.nextRefillAt);
  }

  // Overseer ruling: while a live shambler stands on the burner's node the burn PAUSES (no reset, nothing lost): the hold's earliest
  // finish slides by the paused time. Shambler positions only change at step edges and commands, so one interval has one answer.
  function pauseBurns(dt) {
    if (!(dt > 0)) return;
    for (const ch of burnHolds()) if (liveShamblers().some((e) => e.nodeId === ch.nodeId)) ch.completeAt += dt;
  }

  // The order inside one instant: phase timeout, lease expiry, due tells + status changes, invalidations, revives, roster/loss,
  // then new spawns/movement/tells and the objective (checkProgress).
  function advancePlayStep(dt) {
    kit.stepClock(dt);
    if (!inRoundPhase()) return;
    pauseBurns(dt);
    if (S.round && S.vt >= S.round.endsAt) { failRun(ROUND_TIME_UP_OUTCOME); return; }
    // Apply all simultaneous hits, cancellations and revives before the kit judges the final roster.
    kit.batch(() => {
      expireHolds();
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

  // r3 P2-1: the burn that its own burner ended starts the re-begin cooldown (vt-based, so chunked == coarse and it survives a restore).
  function onHoldCancelled(ch, pid, reason) {
    const p = player(pid);
    if (ch.kind === 'burn' && p && BURN_COOLDOWN_REASONS.includes(reason)) p.burnCdUntil = S.vt + BURN_COOLDOWN_MS;
  }

  const burnCooldownMs = (p) => (p && p.burnCdUntil !== null && p.burnCdUntil !== undefined ? Math.max(0, p.burnCdUntil - S.vt) : 0);

  function startBurn(pid, p) {
    const ph = phase();
    if (ph !== 'R2' && ph !== 'R3') return fail('WRONG_PHASE', 'anchors burn in R2 and R3');
    if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
    if (!able(p)) return fail('NOT_ABLE', 'you cannot act right now');
    if (!ANCHOR_NODES.includes(p.nodeId)) return fail('NOT_AT_ANCHOR', 'reach an anchor first');
    if (S.round.burned.includes(p.nodeId)) return fail('ALREADY_BURNED', 'that anchor is already burned out');
    if (burnCooldownMs(p) > 0) return fail('BURN_COOLDOWN', `your flame needs ${burnCooldownMs(p)} ms before it can be lit again`);
    if (burnHolds().some((c) => c.nodeId === p.nodeId)) return fail('ANCHOR_BUSY', 'someone is already burning this anchor');
    if (burnHolds().length) return fail('ANCHOR_BUSY', 'the dark lets one flame die at a time'); // one burn in the room, whatever the party size
    if (!soloHard() && !watcherFor(pid, p.nodeId)) return fail('NO_WATCHER', 'a free teammate must watch the anchor (same node or one hop away)');
    const { ch, err } = newHold(pid, 'burn', p.nodeId, BURN_MS);
    if (err) return err;
    log('burn-started', { playerId: pid, nodeId: p.nodeId });
    return ok(holdResult(ch));
  }

  function completeBurn(pid, ch) {
    if (!kit.rosterStatus().settled) return fail('ROSTER_UNSETTLED', 'wait for disconnected seats to be reconciled');
    if (burnProblem(pid, ch)) {
      cancelHold(pid, 'interrupted');
      return fail('HOLD_INTERRUPTED', 'burn hold was interrupted');
    }
    S.holds.delete(pid);
    const stage = stageOf(ch.nodeId) + 1;
    const need = stagesNeeded();
    if (stage < need) { // one stage of the anchor's burn: progress, not an extinguish
      S.round.stages[ch.nodeId] = stage;
      log('anchor-dimmed', { playerId: pid, nodeId: ch.nodeId, stage, stages: need });
      return ok({ completed: false, nodeId: ch.nodeId, stage, stages: need, count: burnedCount(), outcome: null });
    }
    delete S.round.stages[ch.nodeId];
    S.round.burned.push(ch.nodeId);
    const count = S.round.burned.length;
    const burner = player(pid);
    if (soloHard() && phase() === 'R3' && burner.tags > 0) { // solo knob (DESIGN DRAFT): each extinguished anchor forgives one tag
      burner.tags -= 1;
      log('tag-forgiven', { playerId: pid, count: burner.tags });
    }
    log('anchor-burned', { playerId: pid, nodeId: ch.nodeId, count });
    return ok({ completed: true, nodeId: ch.nodeId, stage, stages: need, count, outcome: phase() === 'R3' && count === ANCHORS_REQUIRED ? BURNED_OUT_OUTCOME : null });
  }

  function runStrike(pid, p, cmd) {
    if (['amount', 'damage', 'hp'].some((k) => cmd[k] !== undefined)) return fail('INVALID_COMMAND', 'damage is server-derived');
    if (typeof cmd.targetId !== 'string' || !cmd.targetId.trim()) return fail('INVALID_COMMAND', 'targetId required');
    if (!PLAY.includes(phase())) return fail('WRONG_PHASE', 'nothing to strike outside a round');
    if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'already performing a hold or revive');
    if (!able(p)) return fail('NOT_ABLE', 'you cannot act right now');
    if (S.vt - (S.strikeAt.has(pid) ? S.strikeAt.get(pid) : -Infinity) < STRIKE_COOLDOWN_MS) return fail('COOLDOWN', 'strike is cooling down');
    const tid = cmd.targetId.trim();
    if (tid === DARKNESS_ID) return fail('DARKNESS_UNTOUCHABLE', 'the dark cannot be struck, only burned out');
    const e = shamblerById(tid);
    if (!e) return fail('NOT_IN_WAVE', 'that target is not here');
    if (e.status === 'DEAD') return fail('TARGET_DEAD', 'that target is already dead');
    if (hops(p.nodeId, e.nodeId) > STRIKE_RANGE_HOPS) return fail('OUT_OF_RANGE', 'too far from the target');
    S.strikeAt.set(pid, S.vt);
    e.hp = Math.max(0, e.hp - force(S, STRIKE_DAMAGE));
    if (e.hp === 0) killShambler(e, pid);
    return ok({ targetId: e.id, damage: force(S, STRIKE_DAMAGE), remainingHealth: e.hp, dead: e.status === 'DEAD' });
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
    log('player-moved', { playerId: pid, nodeId: target.id });
    return ok({ nodeId: target.id });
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
    S.camp = CAMP.createCampaign(DEFINITION_ID, 'PROGRESSIVE', {
      runId: `darkness-${S.opts.roomId}-${S.opts.seed}`,
      hostActorId: S.host,
      layoutId: S.opts.roomId,
      partyAtStart: seats.map((x) => x.id),
      seed: S.opts.seed,
      now: S.real,
    });
    log('begin', { scenarioId: SCENARIO_ID, players: S.run.n, bossHpMax: bossMaxHp(), soloHard: S.run.solo });
    return ok({
      phase: phase(), bossHpMax: bossMaxHp(), soloHard: S.run.solo,
      soloNotice: S.run.solo ? SOLO_NOTICE : null, soloRule: S.run.solo ? SOLO_RULE : null,
    });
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
      case 'strike': { const d = needUp(); return d || runStrike(pid, p, cmd); }
      case 'sidestep': { const d = needUp(); return d || runSidestep(pid); }
      case 'beginBurn': { const d = needUp(); return d || startBurn(pid, p); }
      case 'finishBurn': {
        const d = needUp(); if (d) return d;
        if (ph !== 'R2' && ph !== 'R3') return fail('WRONG_PHASE', 'anchors burn in R2 and R3');
        const noId = needChannelId(pid, cmd); if (noId) return noId;
        const r = requireHold(pid, 'burn', cmd, '5 seconds of continuous burning required');
        return r.err || completeBurn(pid, r.ch);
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

  // The request ID belongs only in the sender's reply, including errors and replays.
  function dispatch(pid, cmd, real) {
    const result = kit.dispatch(pid, cmd, real);
    return typeof cmd?.commandId === 'string' ? { ...result, commandId: cmd.commandId } : result;
  }

  // ------------------------------------------------------------ roster / connection / seat expiry
  function newSeat() {
    return { nodeId: HALL_NODE, hp: PLAYER_HP, sanity: PLAYER_SANITY, tags: 0, downedBy: null, burnCdUntil: null };
  }

  function afterJoin(id) {
    return { playerId: id, nodeId: HALL_NODE, soloHard: soloHard() };
  }

  // A seat dropped (the kit already flipped `connected`). A HOST drop freezes play: nothing in flight is erased.
  function onSeatDisconnect(p, hostDrop) {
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
    S.strikeAt.delete(pid);
  }

  function rebuildLobby(plan) {
    S = build({ ...S.opts, startAt: plan.startAt, matchNonce: freshNonce(S.opts.matchNonce, plan.resetN) });
  }

  // ------------------------------------------------------------ snapshot (strict per-viewer privacy)
  function darknessView() {
    const d = S.darkness;
    const tell = S.attacks.find((a) => a.sourceId === DARKNESS_ID);
    return {
      present: d.present,
      nodeId: d.present ? d.nodeId : null,
      hp: darknessHp(),
      maxHp: bossMaxHp(),
      untouchable: true,
      windup: tell ? { targetId: tell.targetId, hitInMs: Math.max(0, tell.hitAt - S.vt) } : null,
      // Its cadence is public by design (r3 P2-4): a hop every 2000 ms, a check (a tell at a hero within one hop) every 6000 ms.
      nextStepInMs: d.present ? Math.max(0, d.nextMoveAt - S.vt) : null,
      nextCheckInMs: d.present ? Math.max(0, d.nextAttackAt - S.vt) : null,
    };
  }

  function getSnapshot(pid, opts) {
    const ph = phase();
    const me = pid ? player(pid) : null;
    const myHold = me ? S.holds.get(me.id) || null : null;
    const burns = burnHolds();
    const burned = S.round ? S.round.burned : [];
    const roleOf = (p) => ({
      burner: burns.some((c) => c.playerId === p.id),
      watcher: !soloHard() && p.connected && !p.downed && !isBusy(p.id) && burns.some((c) => hops(p.nodeId, c.nodeId) <= WATCH_RANGE_HOPS), // no tracking state: it is self-only
    });
    const players = playersSorted().map((p) => ({
      id: p.id, name: p.name, nodeId: p.nodeId, connected: p.connected, downed: p.downed, tags: p.tags, roles: roleOf(p),
    }));
    const strikeTargets = [];
    if (me && able(me) && PLAY.includes(ph) && !isBusy(me.id)) {
      for (const e of liveShamblers()) if (hops(me.nodeId, e.nodeId) <= STRIKE_RANGE_HOPS) strikeTargets.push(e.id);
    }
    const active = ph === 'R2' || ph === 'R3';
    const snap = {
      type: 'snapshot',
      scenarioId: SCENARIO_ID,
      at: S.vt,
      stopGeneration: S.stopGeneration,
      round: { id: 'DARKNESS', scenarioId: SCENARIO_ID, state: ph, complete: TERMINAL.includes(ph) && ph !== 'STOPPED' },
      stop: kit.stopView(),
      you: me ? {
        id: me.id,
        name: me.name,
        nodeId: me.nodeId,
        hp: me.hp,
        sanity: me.sanity,
        tags: me.tags,
        downed: me.downed,
        connected: me.connected,
        trackingState: me.trackingState,
        trackingImmune: me.trackingImmune,
        strikeTargets,
        strikeReadyInMs: Math.max(0, (S.strikeAt.has(me.id) ? S.strikeAt.get(me.id) : -Infinity) + STRIKE_COOLDOWN_MS - S.vt),
        burnReadyInMs: burnCooldownMs(me),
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
        soloRule: soloHard() ? SOLO_RULE : null,
        tagLimit: TAG_LIMIT,
        roundDeadlineInMs: S.round ? Math.max(0, S.round.endsAt - S.vt) : null,
        nextRefillInMs: ph === 'R3' && S.round ? Math.max(0, S.round.nextRefillAt - S.vt) : null,
        anchorsActive: active,
        // Public hint for the phone: a shambler tell on the burner is avoidable by a Watcher already standing with the burner (or by
        // the burner cancelling). Derived from public burns only, so it never forecasts a secret.
        watcherHint: !soloHard() && burns.length ? WATCHER_HINT : null,
        anchorsRequired: ANCHORS_REQUIRED,
        burnedCount: burned.length,
        rehearsalDone: ph === 'R2' ? burned.length >= 1 : null,
        anchors: ANCHOR_NODES.map((nodeId) => {
          const c = burns.find((x) => x.nodeId === nodeId);
          return {
            nodeId,
            burned: burned.includes(nodeId),
            stage: stageOf(nodeId),
            stages: stagesNeeded(),
            burn: c ? { burnerId: c.playerId, progressMs: Math.max(0, Math.min(BURN_MS, BURN_MS - (c.completeAt - S.vt))), durationMs: BURN_MS,
              paused: liveShamblers().some((e) => e.nodeId === nodeId) } : null,
          };
        }),
        darkness: darknessView(),
        enemies: liveShamblers().map((e) => ({ id: e.id, nodeId: e.nodeId, alive: true })),
        attacks: S.attacks.map((a) => ({ id: a.id, kind: a.kind, sourceId: a.sourceId, targetId: a.targetId || null, hitInMs: Math.max(0, a.hitAt - S.vt) })),
        revives: S.revives.map((r) => ({ reviverId: r.reviverId, targetId: r.targetId, remainingMs: Math.max(0, r.completeAt - S.vt) })),
        breather: ph.startsWith('BREATHER') ? { remainingMs: Math.max(0, BREATHER_MS - S.breatherElapsed) } : null,
        outcome: S.outcome,
      },
    };
    if (opts && opts.director === true) snap.director = { privateLog: clone(S.privateLog) };
    return snap;
  }

  // ------------------------------------------------------------ checkpoint / restore (SERVER-PRIVATE, deep-cloned)
  function checkpoint() {
    return clone(Object.assign({ v: 1, scenarioId: SCENARIO_ID, opts: S.opts }, kit.checkpointCore(), {
      run: S.run,
      round: S.round,
      shamblers: S.shamblers,
      shamblerN: S.shamblerN,
      spawnCursor: S.spawnCursor,
      darkness: S.darkness,
      attacks: S.attacks,
      atkN: S.atkN,
      strikeAt: Array.from(S.strikeAt.entries()),
      revives: S.revives,
      outcome: S.outcome,
    }));
  }

  function restore(cp, realNow) {
    const c = clone(typeof cp === 'string' ? JSON.parse(cp) : cp);
    if (!c || c.v !== 1 || c.scenarioId !== SCENARIO_ID) throw new TypeError('invalid Darkness checkpoint');
    S = build(c.opts);
    kit.restoreCore(c, newSeat, realNow);
    S.run = c.run || null;
    S.round = c.round || null;
    if (S.round && !S.round.stages) S.round.stages = {};
    S.shamblers = c.shamblers || [];
    S.shamblerN = c.shamblerN || 0;
    S.spawnCursor = c.spawnCursor || 0;
    S.darkness = Object.assign(newDarkness(), c.darkness || {});
    S.attacks = c.attacks || [];
    S.atkN = c.atkN || 0;
    S.strikeAt = new Map(c.strikeAt || []);
    S.revives = c.revives || [];
    S.outcome = c.outcome || null;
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
  createDarknessHaunt,
  createHaunt: createDarknessHaunt,
  SCENARIO_ID,
  DEFINITION_ID,
  ANCHOR_NODES,
  ANCHORS_REQUIRED,
  BURN_MS,
  ANCHOR_STAGES,
  REHEARSAL_STAGES,
  WATCHER_HINT,
  BURN_COOLDOWN_MS,
  BURN_COOLDOWN_REASONS,
  TAG_LIMIT,
  MIN_PLAYERS,
  MULTI_MIN_HUMANS,
  WATCH_RANGE_HOPS,
  DARKNESS_ID,
  DARKNESS_NODE,
  BOSS_HP_PARTY,
  BOSS_HP_SOLO,
  RUNNER_DAMAGE,
  RUNNER_STEP_MS,
  ATTACK_EVERY_MS,
  TELL_MS,
  SIDESTEP_WINDOW_MS,
  SHAMBLER_HP,
  SHAMBLER_DAMAGE,
  SHAMBLER_STEP_MS,
  SHAMBLER_PHASE_STEP_MS,
  SHAMBLER_PHASE_SLOTS,
  REFILL_EVERY_MS,
  R1_SHAMBLERS,
  R2_WAVES,
  R2_WAVE_SIZE,
  SPAWN_CYCLE,
  ROUND_TIME_LIMIT_MS,
  STRIKE_DAMAGE,
  STRIKE_COOLDOWN_MS,
  STRIKE_RANGE_HOPS,
  PLAYER_HP,
  PLAYER_SANITY,
  REVIVE_MS,
  REVIVE_HP,
  REVIVE_SANITY,
  TRACKING_IMMUNITY_DELAY_MS,
  SOLO_NOTICE,
  SOLO_RULE,
  BURNED_OUT_OUTCOME,
  THREE_TAGS_OUTCOME,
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
