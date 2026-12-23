'use strict';

/*
 * The Spitter full-haunt authoritative loop director (H1-03.own-mess: "Make it step in its own mess").
 *
 * Pure, clock-injected (`advanceTo(realMs)`), no wall clock and NO random draw at all: every cadence and pick is deterministic and
 * public. Built on haunt-kit.js. Spec (binding): C:/haunt-work/wave15/specs/H1-03-spitter.md.
 *
 * One hero baits a spit (a puddle), a DIFFERENT hero rings the bell that walks the Spitter into it; three fresh puddles dissolve it.
 * Loss: HOUSE_CUT (the puddles cut the house), PARTY_WIPED, INSUFFICIENT_ROSTER, ROUND_TIME_UP.
 *
 * Two clocks: `vt` is the kit's play clock; `ht` (haunt time) is vt minus the intervals in which a seat was past its reconnect grace
 * and not yet expired. Every haunt deadline is in `ht`, so an unsettled roster freezes puddles, spit, bell, hops, tells and waves at
 * once. Only the round timeout, revives and tracking immunity stay on vt.
 */

const { buildGraph } = require('./engine.js');
const fixture = require('./fixture.js');
const contract = require('../minotaur-scene/sandbox/contract.cjs');
const CAMP = require('../minotaur-scene/sandbox/content/campaign-lifecycle.cjs');
const { soak, force } = require('./haunt-shop.js');
const {
  createHauntKit, freshNonce, normalizeNonce, floorMs, clone, fail, ok,
  PLAY, MOVING, TERMINAL, PLAYABLE_NODES, BREATHER_MS, DISCONNECT_GRACE_MS,
} = require('./haunt-kit.js');

const SCENARIO_ID = 'H1-03.own-mess';
const DEFINITION_ID = 'campaign.tribute-is-due.draft'; // the shared slice definition every haunt uses (spec s0)
const DISSOLVED_OUTCOME = 'SPITTER_DISSOLVED';
const HOUSE_CUT_OUTCOME = 'HOUSE_CUT';
const PARTY_WIPED_OUTCOME = 'PARTY_WIPED';
const INSUFFICIENT_ROSTER_OUTCOME = 'INSUFFICIENT_ROSTER';
const ROUND_TIME_UP_OUTCOME = 'ROUND_TIME_UP';

const MIN_PLAYERS = 1;
const MULTI_MIN_HUMANS = 2;
const SPITTER_ID = 'spitter';
const SPITTER_NODE = 'mouth';
const BOSS_HP_PARTY = 200; // LOCKED
const BOSS_HP_SOLO = 100; // LOCKED
const BAR_PARTY = Object.freeze([67, 67, 66]);
const BAR_SOLO = Object.freeze([34, 33, 33]);
const SCORE_STEPS = 3;
const SOLO_STEP_HEAL = 75; // DESIGN DRAFT: nobody can revive a solo hero, so each scoring step gives some health back

const FRESH_PARTY_MS = 20000;
const FRESH_SOLO_MS = 35000;
const CRUST_MS = 12000;
const SPENT_LINGER_MS = 10000;
const ACID_DAMAGE = 10;
const ACID_EVERY_MS = 5000;
const CUT_ROOMS = 4;
const BAIT_DELAY_MS = 1000;
const SPIT_TELL_MS = 1500;
const SPIT_DAMAGE = 20; // LOCKED boss hit
const SPIT_COOLDOWN_MS = 10000;
const MARK_MS = 6000;
const FIRST_MARK_MS = 5000;
const QUIET_PARTY_MS = Object.freeze([15500, 12500, 9500]);
const QUIET_SOLO_MS = Object.freeze([24000, 18500, 14500]);
const BELL_COOLDOWN_MS = 4000;
const BELL_SEAT_COOLDOWN_MS = 8000; // one seat cannot take every ring
const DROP_BELL_MS = 8000;
const STEP_PARTY_MS = 4000;
const STEP_SOLO_MS = 5000;
const HARDEN_MS = 55000;
const HARDEN_SOLO_MS = 45000; // DESIGN DRAFT: solo keeps the shorter hide
const GAG_FIRST_MS = 7000;
const GAG_EVERY_MS = 12000;
const GAG_EVERY_SOLO_MS = 36000; // DESIGN DRAFT: solo has no second HP bar to share the cloud
const GAG_TELL_MS = 1500;
const GAG_CLEAR_MS = 1000;
const GAG_DAMAGE = 20; // LOCKED boss hit

const ZOMBIE_HP = 20; // LOCKED swarm
const ZOMBIE_DAMAGE = 10; // LOCKED swarm
const ZOMBIE_STEP_MS = 4000;
const ZOMBIE_TELL_MS = 1000;
const ZOMBIE_FIRST_MS = 6000;
const ZOMBIE_STAGGER_MS = 1500;
const ZOMBIE_EVERY_MS = 6000;
const WAVE_EVERY_MS = 30000;
const R1_ZOMBIES = 3;
const R2_WAVE_SIZE = 2;
const SPAWN_CYCLE = Object.freeze(['corner-a', 'corner-b', 'spine']);
const ROUND_TIME_LIMIT_MS = 300000;
const R3_TIME_PARTY_MS = 360000;
const R3_TIME_SOLO_MS = 420000;

const STRIKE_DAMAGE = 20;
const PUNCH_DAMAGE = 10;
const STRIKE_COOLDOWN_MS = 1000;
const SIDESTEP_WINDOW_MS = 500;
const PLAYER_HP = 100;
const PLAYER_SANITY = 100;
const REVIVE_MS = 3000;
const REVIVE_HP = 50;
const REVIVE_SANITY = 0;
const TRACKING_IMMUNITY_DELAY_MS = 2500;
const SOLO_NOTICE = 'solo: hard';
const SOLO_RULE = 'you do both jobs: drop a timed bell, then bait; three fresh puddles dissolve it, and puddles that cut the house lose';
const HALL_NODE = 'hall';

const KEEP_TELLS_REASONS = new Set(['all-stop', 'host-disconnected', 'host-expired']);
const ord = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const pad3 = (v) => String(v).padStart(3, '0');

function createSpitterHaunt(options = {}) {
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
      judgeUnsettled: () => {}, // nothing fouls or heals while unsettled; the round timeout is judged in playStep
      checkProgress,
      validateChannels,
      cancelChannels: cancelChannelExtras,
      cancelPlayerChannels: cancelRevivesOf,
      isChannelling: (pid) => S.revives.some((r) => r.reviverId === pid),
      onResume: retelegraphAll,
      onPhaseEnter: enterPhase,
      onConnectionChanged: (ctx) => {
        if (ctx.connected && ctx.wasHost && S.hostPaused) retelegraphAll();
      },
      onRosterReconciled: (ctx) => { if (ctx.hostResumed) retelegraphAll(); },
      onSeatStateChanged,
      rebuildLobby,
      releaseSeat,
      newPlayer: newSeat,
      afterJoin: (id) => ({ playerId: id, nodeId: HALL_NODE, soloHard: soloHard() }),
    },
  });
  const {
    phase, isPlay, log, player, playersSorted, isBusy,
    advanceTo, forceAllStop, addPlayer, setConnected, setTrackingState, expireSeats, doAllStop,
  } = kit;

  // ------------------------------------------------------------ build / state
  const newBoss = () => ({ present: false, nodeId: null, hopAt: null, gagAt: null });

  function build(opts) {
    const roomId = opts.roomId || 'minotaur-room-a';
    const layout = contract.layouts.find((l) => l.roomId === roomId);
    if (!layout) throw new TypeError(`unknown room ${roomId}`);
    const seed = (Number.isInteger(opts.seed) ? opts.seed : 0) >>> 0;
    const matchNonce = opts.matchNonce !== undefined ? normalizeNonce(opts.matchNonce) : 0;
    const startAt = Number.isFinite(opts.startAt) ? Math.floor(opts.startAt) : 0;
    const trackingImmunityDelayMs = floorMs(opts.trackingImmunityDelayMs, TRACKING_IMMUNITY_DELAY_MS);
    const pauseOnHostDisconnect = opts.pauseOnHostDisconnect !== false;
    const st = {
      opts: { roomId, seed, matchNonce, startAt, pauseOnHostDisconnect, trackingImmunityDelayMs },
      layout,
      graph: buildGraph(fixture.config().graph),
      real: startAt, lastReal: startAt, vt: 0, ht: 0,
      host: null, players: new Map(), camp: null, preStopCamp: null,
      holds: new Map(), holdN: 0, breatherElapsed: 0,
      stopped: false, stopGeneration: 0, stoppedAt: null, stoppedBy: null, hostPaused: false,
      pauseOnHostDisconnect, trackingImmunityDelayMs,
      seen: new Map(), log: [], privateLog: [],
      run: null,
      round: null,
      zombies: [], zombieN: 0, spawnCursor: 0,
      boss: newBoss(),
      puddles: {},
      spit: null, mark: null, lastMarked: null, lastImpactAt: null, spitReadyAt: 0,
      noise: null, bell: null, bellReadyAt: 0, hardUntil: 0,
      attacks: [], atkN: 0,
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
  const bossHp = () => {
    const bar = soloHard() ? BAR_SOLO : BAR_PARTY;
    return bossMaxHp() - bar.slice(0, S.round && S.round.n === 3 ? S.round.score : 0).reduce((a, x) => a + x, 0);
  };
  const freshMs = () => (soloHard() ? FRESH_SOLO_MS : FRESH_PARTY_MS);
  const stepMs = () => (soloHard() ? STEP_SOLO_MS : STEP_PARTY_MS);
  const able = (p) => Boolean(p) && p.connected && !p.downed && p.trackingState === 'tracking';
  const ablePlayers = () => playersSorted().filter(able);
  const damageable = (p) => Boolean(p) && p.connected && !p.downed && !p.trackingImmune;
  // A locked tell lands on a seat that dropped during it: past the grace the haunt clock is frozen, so reconnecting cannot dodge.
  const strikable = (p) => Boolean(p) && !p.downed && !p.trackingImmune;
  // Zombie tells may still pick a hero whose tracking went lost less than the immunity delay ago (no camera-cover dodge).
  const targetable = (p) => damageable(p) && (p.trackingState === 'tracking' ||
    (p.trackingLostAtVt !== null && S.vt - p.trackingLostAtVt < S.trackingImmunityDelayMs));
  const unsettled = () => playersSorted().some((p) => !p.connected && (p.goneMs || 0) >= DISCONNECT_GRACE_MS);
  const fouled = (nodeId) => Object.prototype.hasOwnProperty.call(S.puddles, nodeId);
  const fouledRooms = () => PLAYABLE_NODES.filter(fouled);
  const liveZombies = () => S.zombies.filter((z) => z.status === 'ALIVE').sort((a, b) => a.serial - b.serial);
  const nextBeat = (next, period) => { let n = next + period; while (n <= S.ht) n += period; return n; };

  const neighbours = (id) => S.graph.get(id).connections.filter((n) => !S.graph.get(n).forbidden);
  function distMap(from) {
    const d = new Map([[from, 0]]);
    const q = [from];
    while (q.length) {
      const c = q.shift();
      for (const n of neighbours(c)) if (!d.has(n)) { d.set(n, d.get(c) + 1); q.push(n); }
    }
    return d;
  }
  const hops = (a, b) => (a === b ? 0 : distMap(a).get(b) ?? Infinity);
  function stepToward(from, to) {
    if (from === to) return null;
    const d = distMap(to);
    return neighbours(from).filter((n) => d.get(n) === d.get(from) - 1).sort(ord)[0] || null;
  }

  // "Cut in two": the unfouled rooms fall into two or more groups of at least two rooms each.
  function isSplit(fouledSet) {
    const seen = new Set(fouledSet);
    let big = 0;
    for (const start of PLAYABLE_NODES) {
      if (seen.has(start)) continue;
      let size = 0;
      const q = [start];
      seen.add(start);
      while (q.length) {
        const c = q.shift();
        size += 1;
        for (const n of neighbours(c)) if (!seen.has(n)) { seen.add(n); q.push(n); }
      }
      if (size >= 2) big += 1;
    }
    return big >= 2;
  }
  // Does a NEW puddle in `nodeId` cut the house when the rooms in `before` are fouled? A restart never does, nor does a split that
  // already stands.
  function cutsWith(nodeId, before) {
    if (before.includes(nodeId)) return false;
    const after = before.concat(nodeId);
    return after.length >= CUT_ROOMS || (isSplit(after) && !isSplit(before));
  }
  // When the pending spit (or mark) lands; with neither, when a bait taken now would.
  function impactAt() {
    if (S.spit) { const a = S.attacks.find((x) => x.kind === 'spit'); return a ? a.hitAt : S.spit.tellAt + SPIT_TELL_MS; }
    return S.mark ? S.mark.tellAt + SPIT_TELL_MS : S.ht + BAIT_DELAY_MS + SPIT_TELL_MS;
  }
  // THE cut predicate, shared by the phone flags and the impact: the room must cut with the puddles still wet at impact AND with the
  // rooms fouled when the pending mark or bait started, so a puddle drying in between never turns a safe room into a loss.
  function wouldCut(nodeId, at = impactAt()) {
    const had = (S.mark || S.spit)?.had ?? fouledRooms();
    return cutsWith(nodeId, fouledRooms().filter((r) => S.puddles[r].goneAt > at)) && cutsWith(nodeId, had);
  }

  // ------------------------------------------------------------ damage / down / revive / lose
  function cancelRevivesOf(pid, reason) {
    const mine = S.revives.filter((r) => r.reviverId === pid);
    if (!mine.length) return;
    S.revives = S.revives.filter((r) => r.reviverId !== pid);
    for (const r of mine) log('revive-cancelled', { reviverId: pid, targetId: r.targetId, reason });
  }

  // Acid never downs and never interrupts; every other hit does both.
  function damagePlayer(pid, amount, source) {
    const p = player(pid);
    const acid = source === 'acid';
    if (!(acid ? damageable(p) : strikable(p)) || !isPlay()) return false;
    const dealt = acid ? Math.min(amount, p.hp - 1) : Math.min(soak(p, amount), p.hp);
    if (dealt <= 0) { log('damage', { playerId: pid, source }); return false; } // same public line at 1 HP as at any other
    p.hp -= dealt;
    log('damage', { playerId: pid, source }); // exact HP is self-view only
    kit.plog('damage', { playerId: pid, amount: dealt, source });
    if (p.hp === 0) kit.down(pid, { source });
    else if (!acid) cancelRevivesOf(pid, 'bearer-damaged');
    return true;
  }

  function onSeatStateChanged(p, info) {
    if (info.change === 'down') {
      p.downedBy = info.source;
      p.acidAt = null;
      for (const a of S.attacks.slice()) if (a.targetId === p.id) dropAttack(a, 'target-down');
      log('downed', { playerId: p.id, source: info.source });
    } else if (info.change === 'revive') {
      p.downedBy = null;
      p.hp = REVIVE_HP;
      p.sanity = REVIVE_SANITY;
      p.acidAt = fouled(p.nodeId) ? S.ht + ACID_EVERY_MS : null;
      log('revived', { playerId: p.id, source: info.source });
    } else if (info.lost) {
      log('tracking-lost', { playerId: p.id, state: info.state });
      if (S.trackingImmunityDelayMs === 0) activateDueTrackingImmunities();
    } else if (info.recovered) {
      if (S.mark && soloHard() && phase() === 'R3' && wouldCut(S.mark.nodeId)) S.mark.tellAt = Math.max(S.mark.tellAt, S.ht + MARK_MS);
      log('tracking-recovered', { playerId: p.id });
    }
  }

  function activateDueTrackingImmunities() {
    for (const p of playersSorted()) {
      if (p.trackingState !== 'tracking' && !p.trackingImmune && p.trackingLostAtVt !== null &&
          S.vt - p.trackingLostAtVt >= S.trackingImmunityDelayMs) {
        p.trackingImmune = true;
        for (const a of S.attacks.slice()) if (a.targetId === p.id) dropAttack(a, 'target-tracking-immune');
        log('tracking-immunity-active', { playerId: p.id });
      }
    }
  }

  function failRun(outcome) {
    const ph = phase();
    if (!PLAY.includes(ph)) return;
    S.outcome = outcome;
    S.camp = CAMP.failCampaign(S.camp, S.rep.fail[ph], { failed: true, outcome }, S.real);
    cancelChannels('failed');
    log('failed', { outcome, score: S.round ? S.round.score : 0 });
  }

  // THE loss verdict. Order after the round timeout: PARTY_WIPED, INSUFFICIENT_ROSTER, HOUSE_CUT.
  function judgeRun(ph, roster) {
    if (roster.living === 0) failRun(PARTY_WIPED_OUTCOME);
    else if (!soloHard() && roster.size < MULTI_MIN_HUMANS) failRun(INSUFFICIENT_ROSTER_OUTCOME);
    else if (S.round && S.round.cut) failRun(HOUSE_CUT_OUTCOME);
  }

  // ------------------------------------------------------------ tells
  function beginAttack(a) {
    const atk = Object.assign({ id: `atk-${++S.atkN}`, startedAt: S.ht, gen: S.stopGeneration }, a);
    atk.hitAt = S.ht + atk.tellMs;
    S.attacks.push(atk);
    log('attack-started', { id: atk.id, kind: atk.kind, sourceId: atk.sourceId, targetId: atk.targetId || null, nodeIds: atk.nodeIds || null, hitInMs: atk.tellMs });
    return atk;
  }

  function dropAttack(a, reason) {
    const i = S.attacks.indexOf(a);
    if (i !== -1) S.attacks.splice(i, 1);
    log('attack-cancelled', { id: a.id, kind: a.kind, reason });
  }

  // ALL-STOP / host loss: open tells replay in full with the same target room. A gag never lands with a spit.
  function retelegraphAll() {
    for (const a of S.attacks) { a.startedAt = S.ht; a.hitAt = S.ht + a.tellMs; a.gen = S.stopGeneration; }
    if (S.attacks.some((a) => a.kind === 'spit')) {
      for (const a of S.attacks) if (a.kind === 'gag') a.hitAt += GAG_CLEAR_MS;
    }
  }

  // ------------------------------------------------------------ puddles / spit
  function impactSpit(a) {
    const spit = S.spit;
    const nodeId = a.nodeIds[0];
    // Judged while S.spit still carries `had`. In a party only an ignored mark can cut: a volunteer bait was refused if it would.
    const cut = phase() === 'R3' && (soloHard() || spit.auto) && wouldCut(nodeId, S.ht);
    S.spit = null;
    S.spitReadyAt = S.ht + SPIT_COOLDOWN_MS;
    S.lastImpactAt = S.ht;
    const old = S.puddles[nodeId];
    const goneAt = S.ht + freshMs() + CRUST_MS;
    if (old) {
      old.goneAt = goneAt; // restarts the clock only: never re-freshens, never loses
      log('puddle-renewed', { nodeId });
      return;
    }
    S.puddles[nodeId] = { baiter: spit.auto ? null : spit.baiter, sour: spit.auto, freshUntil: spit.auto ? S.ht : S.ht + freshMs(), goneAt, spent: false };
    for (const p of playersSorted()) if (p.nodeId === nodeId && !p.downed && p.acidAt === null) p.acidAt = S.ht + ACID_EVERY_MS;
    log('puddle', { nodeId, sour: spit.auto });
    if (cut) { S.round.cut = true; log('house-cut', { nodeId }); }
  }

  function expirePuddles() {
    for (const nodeId of fouledRooms()) {
      if (S.ht < S.puddles[nodeId].goneAt) continue;
      delete S.puddles[nodeId];
      for (const p of S.players.values()) if (p.nodeId === nodeId) p.acidAt = null;
      log('puddle-dried', { nodeId });
    }
  }

  function startSpitTells() {
    // P2-3: a solo hero whose camera dropped cannot walk or bait, so a mark that would cut waits with a fresh full warning.
    if (S.mark && S.ht >= S.mark.tellAt && soloHard() && player(S.mark.pid)?.trackingState !== 'tracking' &&
        wouldCut(S.mark.nodeId, S.ht + SPIT_TELL_MS)) S.mark.tellAt = S.ht + MARK_MS;
    if (S.mark && S.ht >= S.mark.tellAt) {
      S.spit = { auto: true, baiter: null, pid: S.mark.pid, nodeId: S.mark.nodeId, stage: 'wind', tellAt: S.ht, had: S.mark.had };
      S.mark = null;
    }
    if (S.spit && S.spit.stage === 'wind' && S.ht >= S.spit.tellAt) {
      S.spit.stage = 'tell';
      beginAttack({ kind: 'spit', sourceId: SPITTER_ID, nodeIds: [S.spit.nodeId], evaded: [], tellMs: SPIT_TELL_MS });
    }
  }

  function resolveAttack(a) {
    const i = S.attacks.indexOf(a);
    if (i !== -1) S.attacks.splice(i, 1);
    if (a.nodeIds) { // room tell
      const hit = playersSorted().filter((p) => a.nodeIds.includes(p.nodeId) && !a.evaded.includes(p.id) && strikable(p) && (p.connected || (p.goneMs || 0) <= a.tellMs));
      for (const p of hit) damagePlayer(p.id, a.kind === 'spit' ? SPIT_DAMAGE : GAG_DAMAGE, a.kind);
      log('attack-resolved', { id: a.id, kind: a.kind, nodeIds: a.nodeIds });
      if (a.kind === 'spit') impactSpit(a);
      return;
    }
    const src = S.zombies.find((z) => z.id === a.sourceId && z.status === 'ALIVE');
    const p = player(a.targetId);
    let outcome = 'missed';
    if (src && strikable(p) && p.nodeId === a.nodeId && hops(src.nodeId, p.nodeId) <= 1) outcome = damagePlayer(p.id, ZOMBIE_DAMAGE, a.kind) ? 'hit' : 'blocked';
    log('attack-resolved', { id: a.id, kind: a.kind, targetId: a.targetId, outcome });
  }

  function resolveDueAttacks() {
    for (const a of S.attacks.slice().sort((x, y) => x.hitAt - y.hitAt || ord(x.id, y.id))) {
      if (S.attacks.includes(a) && S.ht >= a.hitAt) resolveAttack(a);
    }
  }

  function tickAcid() {
    for (const p of playersSorted()) {
      if (p.acidAt === null || S.ht < p.acidAt) continue;
      p.acidAt = nextBeat(p.acidAt, ACID_EVERY_MS);
      if (fouled(p.nodeId)) damagePlayer(p.id, ACID_DAMAGE, 'acid');
    }
  }

  function ringDueBell() {
    if (!S.bell || S.ht < S.bell.at) return;
    const { nodeId, ringer } = S.bell;
    S.bell = null;
    ring(nodeId, ringer);
  }

  function ring(nodeId, ringer) {
    // Ringing the same room again during a walk keeps the earlier ringers, so a re-ring cannot spoil a teammate's score.
    const same = S.noise && S.noise.nodeId === nodeId && S.boss.hopAt !== null;
    S.noise = { nodeId, ringer, by: same ? S.noise.by.concat(ringer) : [ringer] };
    log('bell', { nodeId, ringer });
    const b = S.boss;
    if (b.present && b.hopAt === null && b.nodeId !== nodeId) b.hopAt = S.ht + stepMs();
  }

  // ------------------------------------------------------------ the Spitter
  function spawnBoss() {
    S.boss = { present: true, nodeId: SPITTER_NODE, hopAt: null, gagAt: phase() === 'R3' ? S.ht + GAG_FIRST_MS : null };
    log('spitter-arrived', { nodeId: SPITTER_NODE });
  }

  function hopBoss() {
    const b = S.boss;
    if (!b.present || b.hopAt === null || S.ht < b.hopAt || S.attacks.some((a) => a.kind === 'gag')) return;
    const nxt = S.noise ? stepToward(b.nodeId, S.noise.nodeId) : null;
    if (!nxt) { b.hopAt = null; return; }
    b.nodeId = nxt;
    b.hopAt = nxt === S.noise.nodeId ? null : S.ht + stepMs();
    log('spitter-moved', { nodeId: nxt });
    enterPuddle(nxt);
  }

  function enterPuddle(nodeId) {
    const q = S.puddles[nodeId];
    if (!q || q.sour || q.spent || S.ht >= q.freshUntil) return;
    if (S.ht < S.hardUntil) { log('no-score', { nodeId, reason: 'hardened' }); return; }
    const other = S.noise.by.find((x) => x !== q.baiter); // two jobs: the baiter cannot ring it in alone
    if (!soloHard() && other === undefined) { log('no-score', { nodeId, reason: 'same-seat' }); return; }
    q.spent = true;
    q.goneAt = S.ht + SPENT_LINGER_MS;
    if (phase() === 'R2') {
      S.round.practiced = true;
      log('practice-step', { nodeId });
      return;
    }
    S.round.score += 1;
    if (S.round.score < SCORE_STEPS) S.hardUntil = S.ht + (soloHard() ? HARDEN_SOLO_MS : HARDEN_MS);
    if (soloHard()) for (const p of S.players.values()) if (!p.downed) p.hp = Math.min(PLAYER_HP, p.hp + SOLO_STEP_HEAL);
    log('stepped', { nodeId, baiter: q.baiter, ringer: other ?? S.noise.ringer, score: S.round.score });
  }

  function startGag() {
    const b = S.boss;
    if (!b.present || b.gagAt === null || S.ht < b.gagAt || S.attacks.some((a) => a.kind === 'gag')) return;
    if (!ablePlayers().some((p) => p.nodeId === b.nodeId)) return; // armed: fires as soon as someone shares the room
    const spitHit = S.spit ? (S.spit.stage === 'tell' ? S.attacks.find((a) => a.kind === 'spit')?.hitAt : S.spit.tellAt + SPIT_TELL_MS)
      : S.mark ? S.mark.tellAt + SPIT_TELL_MS : null;
    if (spitHit != null && Math.abs(spitHit - (S.ht + GAG_TELL_MS)) < GAG_CLEAR_MS) { b.gagAt = spitHit + GAG_CLEAR_MS - GAG_TELL_MS; return; }
    b.gagAt = S.ht + (soloHard() ? GAG_EVERY_SOLO_MS : GAG_EVERY_MS);
    beginAttack({ kind: 'gag', sourceId: SPITTER_ID, nodeIds: [b.nodeId], evaded: [], tellMs: GAG_TELL_MS });
  }

  const markDueAt = () => (S.lastImpactAt === null ? S.round.startedHt + FIRST_MARK_MS
    : S.lastImpactAt + (soloHard() ? QUIET_SOLO_MS : QUIET_PARTY_MS)[S.round.score]);

  function startMark() {
    if (phase() !== 'R3' || S.mark || S.spit || S.ht < markDueAt()) return;
    const pool = ablePlayers();
    if (!pool.length) return;
    // Rotation by seat id: the next able hero after the last one marked.
    const p = pool.find((x) => S.lastMarked === null || ord(x.id, S.lastMarked) > 0) || pool[0];
    S.lastMarked = p.id;
    S.mark = { pid: p.id, nodeId: p.nodeId, tellAt: S.ht + MARK_MS, had: fouledRooms() };
    log('marked', { playerId: p.id, tellInMs: MARK_MS });
  }

  // ------------------------------------------------------------ zombies
  function spawnZombie() {
    S.zombieN += 1;
    const z = {
      id: `zombie-${pad3(S.zombieN)}`, serial: S.zombieN, nodeId: SPAWN_CYCLE[S.spawnCursor++ % SPAWN_CYCLE.length],
      hp: ZOMBIE_HP, status: 'ALIVE', nextMoveAt: S.ht + ZOMBIE_STEP_MS,
      nextAttackAt: S.ht + ZOMBIE_FIRST_MS + ZOMBIE_STAGGER_MS * (S.zombieN % 3),
    };
    S.zombies.push(z);
    log('enemy-spawned', { enemyId: z.id, nodeId: z.nodeId });
  }

  function stepZombies() {
    const heroes = playersSorted().filter(targetable);
    for (const z of liveZombies()) {
      const d = distMap(z.nodeId);
      const near = heroes.slice().sort((x, y) => d.get(x.nodeId) - d.get(y.nodeId) || ord(x.nodeId, y.nodeId) || ord(x.id, y.id))[0];
      const attacking = () => S.attacks.some((a) => a.sourceId === z.id);
      if (S.ht >= z.nextAttackAt) {
        z.nextAttackAt = nextBeat(z.nextAttackAt, ZOMBIE_EVERY_MS);
        if (!attacking() && near && d.get(near.nodeId) <= 1) beginAttack({ kind: 'zombie', sourceId: z.id, targetId: near.id, nodeId: near.nodeId, tellMs: ZOMBIE_TELL_MS });
      }
      if (S.ht >= z.nextMoveAt) {
        z.nextMoveAt = nextBeat(z.nextMoveAt, ZOMBIE_STEP_MS);
        const nxt = !attacking() && near ? stepToward(z.nodeId, near.nodeId) : null;
        if (nxt) { z.nodeId = nxt; log('enemy-moved', { enemyId: z.id, nodeId: nxt }); }
      }
    }
  }

  // ------------------------------------------------------------ channels
  function cancelChannelExtras(reason) {
    for (const r of S.revives) log('revive-cancelled', { reviverId: r.reviverId, targetId: r.targetId, reason: reason || 'channels-cancelled' });
    S.revives = [];
    if (!KEEP_TELLS_REASONS.has(reason)) S.attacks = [];
  }

  function cancelChannels(reason) {
    kit.cancelAllHolds(reason);
    cancelChannelExtras(reason);
  }

  function validateChannels() {
    if (S.hostPaused || S.stopped || !S.players.size) return;
    S.revives = S.revives.filter((r) => {
      const a = player(r.reviverId);
      const b = player(r.targetId);
      const good = Boolean(able(a) && b && b.downed && b.connected && hops(a.nodeId, b.nodeId) <= 1 && PLAY.includes(phase()));
      if (!good) log('revive-cancelled', { reviverId: r.reviverId, targetId: r.targetId, reason: 'invalidated' });
      return good;
    });
  }

  // ------------------------------------------------------------ rounds
  function resetField() {
    S.zombies = []; S.zombieN = 0; S.spawnCursor = 0;
    S.boss = newBoss();
    S.puddles = {};
    S.spit = null; S.mark = null; S.lastMarked = null; S.lastImpactAt = null; S.spitReadyAt = 0;
    S.noise = null; S.bell = null; S.bellReadyAt = 0; S.hardUntil = 0;
    S.attacks = [];
    S.strikeAt = new Map();
    for (const p of S.players.values()) { p.acidAt = null; p.bellAt = 0; }
  }

  function enterPhase(ph) {
    if (!PLAY.includes(ph)) return;
    const n = Number(ph.slice(1));
    const limit = n < 3 ? ROUND_TIME_LIMIT_MS : soloHard() ? R3_TIME_SOLO_MS : R3_TIME_PARTY_MS;
    resetField();
    S.round = { n, startedHt: S.ht, endsAt: S.vt + limit, nextRefillAt: S.ht + WAVE_EVERY_MS, wave: 1, score: 0, practiced: false, cut: false };
    log('round-started', { round: n, deadlineMs: limit });
    const count = n === 1 ? R1_ZOMBIES : n === 2 ? R2_WAVE_SIZE : partyN();
    for (let i = 0; i < count; i += 1) spawnZombie();
    if (n > 1) spawnBoss();
  }

  function reportClear(round) {
    S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep[`R${round}`], { complete: true }, S.real);
    S.breatherElapsed = 0;
    cancelChannels('round-cleared');
    resetField();
    S.round = null;
    for (const p of playersSorted()) { p.hp = PLAYER_HP; p.sanity = PLAYER_SANITY; p.downed = false; p.downedBy = null; }
    log('round-cleared', { round });
  }

  function winRun() {
    S.outcome = DISSOLVED_OUTCOME;
    S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep.R3, { complete: true }, S.real);
    S.camp = CAMP.finishDebrief(S.camp, S.real);
    cancelChannels('complete');
    log('complete', { outcome: DISSOLVED_OUTCOME });
  }

  function checkProgress() {
    kit.judge();
    if (!kit.canScheduleActions() || !S.round) return;
    const ph = phase();
    hopBoss();
    if (ph === 'R1') {
      if (S.zombies.every((z) => z.status === 'DEAD')) return reportClear(1);
    } else if (ph === 'R2') {
      if (S.zombies.every((z) => z.status === 'DEAD')) {
        if (S.round.wave === 1) {
          S.round.wave = 2;
          for (let i = 0; i < R2_WAVE_SIZE; i += 1) spawnZombie();
        } else if (S.round.practiced) return reportClear(2);
      }
    } else {
      if (S.round.score >= SCORE_STEPS) return winRun();
      if (S.ht >= S.round.nextRefillAt) {
        S.round.nextRefillAt = nextBeat(S.round.nextRefillAt, WAVE_EVERY_MS);
        const room = Math.max(0, 2 * partyN() - liveZombies().length);
        for (let i = 0; i < Math.min(partyN(), room); i += 1) spawnZombie();
      }
      startMark();
      startSpitTells();
      startGag();
    }
    stepZombies();
    if (ph === 'R2') startSpitTells();
    return undefined;
  }

  // ------------------------------------------------------------ clock
  function timers({ edge, future }) {
    for (const p of S.players.values()) {
      if (p.trackingState !== 'tracking' && !p.trackingImmune && p.trackingLostAtVt !== null) edge(p.trackingLostAtVt + S.trackingImmunityDelayMs);
    }
    if (S.round) edge(S.round.endsAt);
    for (const r of S.revives) edge(r.completeAt);
    if (unsettled() || !S.round) return;
    const at = (t) => { if (t !== null && t > S.ht) future(S.vt + (t - S.ht)); };
    for (const a of S.attacks) at(a.hitAt);
    for (const q of Object.values(S.puddles)) { at(q.goneAt); at(q.freshUntil); }
    for (const p of S.players.values()) at(p.acidAt);
    for (const z of liveZombies()) { at(z.nextMoveAt); at(z.nextAttackAt); }
    if (S.spit && S.spit.stage === 'wind') at(S.spit.tellAt);
    if (S.mark) at(S.mark.tellAt);
    if (S.bell) at(S.bell.at);
    at(S.boss.hopAt);
    at(S.boss.gagAt);
    if (phase() === 'R3') { at(S.round.nextRefillAt); at(markDueAt()); }
  }

  // Order inside one instant: round timeout, puddle expiry, hits (spit + cut), bell, revives, acid, roster/loss, then (checkProgress)
  // hop + scoring, win, spawns and new tells.
  function advancePlayStep(dt) {
    const settled = !unsettled(); // judged BEFORE the step: the grace boundary is a deadline, so a step never straddles it
    kit.stepClock(dt);
    if (!PLAY.includes(phase())) return;
    if (settled) S.ht += dt;
    if (S.round && S.vt >= S.round.endsAt) { failRun(ROUND_TIME_UP_OUTCOME); return; }
    kit.batch(() => {
      kit.expireHolds();
      activateDueTrackingImmunities();
      if (!unsettled()) {
        expirePuddles();
        resolveDueAttacks();
        ringDueBell();
      }
      validateChannels();
      const due = S.revives.filter((r) => S.vt >= r.completeAt).sort((a, b) => ord(a.reviverId, b.reviverId));
      S.revives = S.revives.filter((r) => !due.includes(r));
      for (const r of due) kit.revive(r.targetId, { source: `revive:${r.reviverId}` });
      if (!unsettled()) tickAcid();
    });
  }

  // ------------------------------------------------------------ commands
  const inMessRounds = () => phase() === 'R2' || phase() === 'R3';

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
    cancelRevivesOf(pid, 'bearer-moved');
    p.nodeId = target.id;
    // P1-2: in a party the aim never follows a hero INTO a cutting room; it stays on the last safe one.
    const steer = soloHard() || phase() !== 'R3' || !wouldCut(target.id);
    if (steer && S.spit && S.spit.stage === 'wind' && S.spit.pid === pid) S.spit.nodeId = target.id;
    if (steer && S.mark && S.mark.pid === pid) S.mark.nodeId = target.id;
    log('player-moved', { playerId: pid, nodeId: target.id });
    p.acidAt = null;
    if (fouled(target.id) && isPlay()) {
      p.acidAt = S.ht + ACID_EVERY_MS;
      damagePlayer(pid, ACID_DAMAGE, 'acid');
    }
    return ok({ nodeId: target.id });
  }

  function runTakeBait(pid, p) {
    if (!inMessRounds()) return fail('WRONG_PHASE', 'the spit is baited in R2 and R3');
    if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'already reviving');
    if (!kit.rosterStatus().settled) return fail('ROSTER_UNSETTLED', 'wait for disconnected seats');
    if (fouled(p.nodeId)) return fail('ROOM_FOULED', 'you are standing in it');
    if (S.spit) return fail('SPIT_PENDING', 'a spit is already coming');
    // A volunteer replacing a mark inherits the mark's saved rooms, so the flag every phone already shows stays true.
    const at = S.ht + BAIT_DELAY_MS + SPIT_TELL_MS;
    const cut = phase() === 'R3' && wouldCut(p.nodeId, at);
    if (cut && !soloHard()) return fail('WOULD_CUT', 'a puddle here cuts the house');
    if (!S.mark && S.ht < S.spitReadyAt) return fail('COOLDOWN', 'it has no spit left yet');
    const had = S.mark ? S.mark.had : fouledRooms();
    S.mark = null; // a volunteer replaces the mark
    S.spit = { auto: false, baiter: pid, pid, nodeId: p.nodeId, stage: 'wind', tellAt: S.ht + BAIT_DELAY_MS, had };
    log('bait', { playerId: pid });
    return ok({ tellInMs: BAIT_DELAY_MS, wouldCut: cut });
  }

  function runBell(pid, p, cmd, drop) {
    if (!inMessRounds()) return fail('WRONG_PHASE', 'the bell rings in R2 and R3');
    if (drop && !soloHard()) return fail('NOT_SOLO', 'only a solo hero drops a timed bell');
    if (!drop && soloHard()) return fail('SOLO_USES_DROP', 'solo: drop a timed bell');
    const nodeId = cmd.nodeId;
    if (!PLAYABLE_NODES.includes(nodeId)) return fail('UNKNOWN_NODE', 'no such room');
    if (hops(p.nodeId, nodeId) > 1) return fail('OUT_OF_RANGE', 'throw the sound one room at most');
    if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'already reviving');
    if (!kit.rosterStatus().settled) return fail('ROSTER_UNSETTLED', 'wait for disconnected seats');
    if (fouled(p.nodeId)) return fail('ROOM_FOULED', 'you are standing in it');
    if (liveZombies().some((z) => z.nodeId === p.nodeId)) return fail('BELL_MUFFLED', 'something is muffling the bell');
    if (drop && S.bell) return fail('BELL_ARMED', 'a bell is already armed');
    if (S.ht < S.bellReadyAt) return fail('COOLDOWN', 'the bell is still humming');
    if (!drop && S.ht < (p.bellAt || 0)) return fail('COOLDOWN', 'your hand is still ringing');
    S.bellReadyAt = S.ht + BELL_COOLDOWN_MS;
    if (!drop) p.bellAt = S.ht + BELL_SEAT_COOLDOWN_MS;
    if (drop) {
      S.bell = { nodeId, ringer: pid, at: S.ht + DROP_BELL_MS };
      log('bell-armed', { nodeId, ringer: pid, ringsInMs: DROP_BELL_MS });
      return ok({ nodeId, ringsInMs: DROP_BELL_MS });
    }
    ring(nodeId, pid);
    return ok({ nodeId });
  }

  function runStrike(pid, p, cmd) {
    if (['amount', 'damage', 'hp'].some((k) => cmd[k] !== undefined)) return fail('INVALID_COMMAND', 'damage is server-derived');
    if (cmd.weapon !== undefined && cmd.weapon !== 'sword' && cmd.weapon !== 'punch') return fail('INVALID_COMMAND', 'weapon must be sword or punch');
    if (typeof cmd.targetId !== 'string' || !cmd.targetId) return fail('INVALID_COMMAND', 'targetId required');
    if (!PLAY.includes(phase())) return fail('WRONG_PHASE', 'nothing to strike outside a round');
    if (cmd.targetId === SPITTER_ID) return fail('BOSS_IMMUNE', 'only its own mess can hurt it');
    const z = S.zombies.find((x) => x.id === cmd.targetId && x.status === 'ALIVE');
    if (!z) return fail('NOT_FOUND', 'that target is not here');
    if (hops(p.nodeId, z.nodeId) > 1) return fail('OUT_OF_RANGE', 'too far from the target');
    if (S.vt - (S.strikeAt.get(pid) ?? -Infinity) < STRIKE_COOLDOWN_MS) return fail('COOLDOWN', 'strike is cooling down');
    if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'already reviving');
    S.strikeAt.set(pid, S.vt);
    const damage = force(S, cmd.weapon === 'punch' ? PUNCH_DAMAGE : STRIKE_DAMAGE);
    z.hp = Math.max(0, z.hp - damage);
    if (z.hp === 0) {
      z.status = 'DEAD';
      for (const a of S.attacks.filter((x) => x.sourceId === z.id)) dropAttack(a, 'enemy-dead');
    }
    log('enemy-struck', { playerId: pid, targetId: z.id, dead: z.hp === 0 });
    return ok({ targetId: z.id, damage, remainingHealth: z.hp, dead: z.hp === 0 });
  }

  const aimedAt = (a, p) => (a.nodeIds ? a.nodeIds.includes(p.nodeId) && !a.evaded.includes(p.id) : a.targetId === p.id);

  function runSidestep(pid, p) {
    if (!PLAY.includes(phase())) return fail('WRONG_PHASE', 'sidestep during a round');
    if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'already reviving');
    const mine = S.attacks.filter((a) => aimedAt(a, p));
    if (!mine.length) return fail('NO_CHARGE', 'nothing is aimed at you');
    const due = mine.filter((a) => a.hitAt - S.ht <= SIDESTEP_WINDOW_MS);
    if (!due.length) return fail('TOO_EARLY', 'sidestep in the last half second');
    for (const a of due) {
      if (a.nodeIds) a.evaded.push(pid);
      else dropAttack(a, 'sidestepped');
    }
    return ok({ dodged: due.length });
  }

  function runRevive(pid, p, cmd) {
    if (!PLAY.includes(phase())) return fail('WRONG_PHASE', 'no revives outside a round');
    const target = typeof cmd.targetId === 'string' ? player(cmd.targetId) : null;
    if (!target || target.id === pid || !target.downed) return fail('NOT_DOWNED', 'target is not down');
    if (!target.connected) return fail('NOT_CONNECTED', 'target player is not connected');
    if (hops(p.nodeId, target.nodeId) > 1) return fail('WRONG_NODE', 'reach the downed player first');
    if (isBusy(pid)) return fail('ALREADY_CHANNELLING', 'already reviving');
    if (S.revives.some((r) => r.targetId === target.id)) return fail('ALREADY_REVIVING', 'already being revived');
    S.revives.push({ reviverId: pid, targetId: target.id, completeAt: S.vt + REVIVE_MS });
    log('revive-started', { reviverId: pid, targetId: target.id });
    return ok({ completeAt: S.vt + REVIVE_MS });
  }

  function runBegin(pid) {
    if (pid !== S.host) return fail('NOT_HOST', 'only the host can begin');
    if (phase() !== 'LOBBY') return fail('WRONG_PHASE', `cannot begin from ${phase()}`);
    const seats = playersSorted();
    if (seats.length < MIN_PLAYERS) return fail('INVALID_PARTY', 'need at least one player');
    if (!seats.every((p) => p.connected)) return fail('SEATS_NOT_CONNECTED', 'every reserved seat must be connected');
    const layoutOk = kit.validateLayout(S.graph);
    if (!layoutOk.ok) return layoutOk;
    S.run = { n: seats.length, solo: seats.length === 1 };
    S.camp = CAMP.createCampaign(DEFINITION_ID, 'PROGRESSIVE', {
      runId: `spitter-${S.opts.roomId}-${S.opts.seed}`, hostActorId: S.host, layoutId: S.opts.roomId,
      partyAtStart: seats.map((x) => x.id), seed: S.opts.seed, now: S.real,
    });
    log('begin', { scenarioId: SCENARIO_ID, players: S.run.n, soloHard: S.run.solo });
    return ok({ phase: phase(), bossHpMax: bossMaxHp(), soloHard: S.run.solo, soloNotice: S.run.solo ? SOLO_NOTICE : null, soloRule: S.run.solo ? SOLO_RULE : null });
  }

  function runStart(pid) {
    if (pid !== S.host) return fail('NOT_HOST', 'only the host can start the haunt');
    if (phase() !== 'PREP') return fail('WRONG_PHASE', `cannot start from ${phase()}`);
    if (!playersSorted().every((p) => p.connected)) return fail('SEATS_NOT_CONNECTED', 'every reserved seat must be connected');
    S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep.PREP, { ready: true }, S.real);
    kit.syncPhase();
    return ok({ phase: phase() });
  }

  function runCommand(pid, cmd) {
    const p = player(pid);
    const up = (fn) => (p.downed ? fail('PLAYER_DOWNED', 'you are down') : fn());
    switch (cmd.type) {
      case 'allStop': return doAllStop(pid);
      case 'resume': return kit.resume(pid);
      case 'trackingState': return setTrackingState(pid, cmd.state);
      case 'begin': return runBegin(pid);
      case 'start': return runStart(pid);
      case 'skipBreather': return kit.skipBreather(pid);
      case 'holdAck': return kit.holdAck(pid, cmd); // no holds in this haunt: NO_ACTIVE_HOLD
      case 'cancel': return fail('NO_ACTIVE_HOLD', 'no holds in this haunt');
      case 'move': return up(() => runMove(pid, p, cmd));
      case 'pickupItem':
      case 'dropItem': return up(() => fail('ITEM_UNAVAILABLE', 'that item is not available here'));
      case 'strike': return up(() => runStrike(pid, p, cmd));
      case 'sidestep': return up(() => runSidestep(pid, p));
      case 'takeBait': return up(() => runTakeBait(pid, p));
      case 'ringBell': return up(() => runBell(pid, p, cmd, false));
      case 'dropBell': return up(() => runBell(pid, p, cmd, true));
      case 'revive': return up(() => runRevive(pid, p, cmd));
      case 'cancelRevive': {
        const r = S.revives.find((x) => x.reviverId === pid);
        if (!r) return fail('NO_ACTIVE_REVIVE', 'no active revive to cancel');
        cancelRevivesOf(pid, 'cancelled-by-player');
        return ok({ cancelled: true, targetId: r.targetId });
      }
      default: return fail('UNKNOWN_COMMAND', `unknown command type ${String(cmd.type)}`);
    }
  }

  function dispatch(pid, cmd, real) {
    const result = kit.dispatch(pid, cmd, real);
    return typeof cmd?.commandId === 'string' ? { ...result, commandId: cmd.commandId } : result;
  }

  // ------------------------------------------------------------ seats
  function newSeat() {
    return { nodeId: HALL_NODE, hp: PLAYER_HP, sanity: PLAYER_SANITY, downedBy: null, acidAt: null, bellAt: 0 };
  }

  // One expiring seat. A spit in flight or a mark keeps the last node it knew; its puddle can then be scored by anyone's ring.
  function releaseSeat(p) {
    S.revives = S.revives.filter((r) => r.reviverId !== p.id && r.targetId !== p.id);
    for (const a of S.attacks.slice()) if (a.targetId === p.id) dropAttack(a, 'seat-expired');
    S.strikeAt.delete(p.id);
  }

  function rebuildLobby(plan) {
    S = build({ ...S.opts, startAt: plan.startAt, matchNonce: freshNonce(S.opts.matchNonce, plan.resetN) });
  }

  // ------------------------------------------------------------ snapshot
  const left = (t) => Math.max(0, t - S.ht);

  function getSnapshot(pid, opts) {
    const ph = phase();
    const me = pid ? player(pid) : null;
    const b = S.boss;
    const myRevive = me && S.revives.find((r) => r.reviverId === me.id);
    const hopTo = b.present && b.hopAt !== null && S.noise ? stepToward(b.nodeId, S.noise.nodeId) : null;
    const spitTell = S.attacks.find((a) => a.kind === 'spit');
    const snap = {
      type: 'snapshot',
      scenarioId: SCENARIO_ID,
      at: S.vt,
      stopGeneration: S.stopGeneration,
      round: { id: 'SPITTER', scenarioId: SCENARIO_ID, state: ph, complete: TERMINAL.includes(ph) && ph !== 'STOPPED' },
      stop: kit.stopView(),
      you: me ? {
        id: me.id, name: me.name, nodeId: me.nodeId, hp: me.hp, sanity: me.sanity, downed: me.downed, connected: me.connected,
        trackingState: me.trackingState, trackingImmune: me.trackingImmune,
        strikeTargets: able(me) && PLAY.includes(ph) ? liveZombies().filter((z) => hops(me.nodeId, z.nodeId) <= 1).map((z) => z.id) : [],
        strikeReadyInMs: Math.max(0, (S.strikeAt.get(me.id) ?? -Infinity) + STRIKE_COOLDOWN_MS - S.vt),
        wouldCut: ph === 'R3' && wouldCut(me.nodeId),
        bellReadyInMs: Math.max(left(S.bellReadyAt), left(me.bellAt || 0)),
        revive: myRevive ? { targetId: myRevive.targetId } : null,
      } : null,
      players: playersSorted().map((p) => ({ id: p.id, name: p.name, nodeId: p.nodeId, connected: p.connected, downed: p.downed })),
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
        roundDeadlineInMs: S.round ? Math.max(0, S.round.endsAt - S.vt) : null,
        nextWaveInMs: ph === 'R3' && S.round ? left(S.round.nextRefillAt) : null,
        spitter: {
          present: b.present, nodeId: b.nodeId, nextHopNodeId: hopTo, nextHopInMs: hopTo ? left(b.hopAt) : null,
          hp: bossHp(), maxHp: bossMaxHp(), untouchable: true, hardenedInMs: left(S.hardUntil),
        },
        score: S.round && S.round.n === 3 ? S.round.score : 0,
        scoreNeeded: SCORE_STEPS,
        practiced: ph === 'R2' && S.round ? S.round.practiced : null,
        noise: S.noise && { nodeId: S.noise.nodeId, ringerId: S.noise.ringer },
        bell: S.bell && { nodeId: S.bell.nodeId, ringerId: S.bell.ringer, ringsInMs: left(S.bell.at) },
        bellReadyInMs: left(S.bellReadyAt),
        spit: S.spit && { baiterId: S.spit.baiter, sour: S.spit.auto, roomId: spitTell ? spitTell.nodeIds[0] : null,
          impactInMs: spitTell ? left(spitTell.hitAt) : left(S.spit.tellAt + SPIT_TELL_MS) },
        spitReadyInMs: left(S.spitReadyAt),
        mark: S.mark && { playerId: S.mark.pid, tellInMs: left(S.mark.tellAt) },
        puddles: fouledRooms().map((nodeId) => {
          const q = S.puddles[nodeId];
          const state = q.sour ? 'sour' : q.spent ? 'spent' : S.ht < q.freshUntil ? 'fresh' : 'crust';
          return { nodeId, state, baiterId: q.baiter, freshInMs: state === 'fresh' ? left(q.freshUntil) : 0, goneInMs: left(q.goneAt) };
        }),
        cutWarning: ph === 'R3' && Boolean(S.mark || S.spit) && (soloHard() || Boolean(S.mark || S.spit.auto)) &&
          wouldCut((S.mark || S.spit).nodeId),
        fouledCount: fouledRooms().length,
        fouledLimit: CUT_ROOMS,
        enemies: liveZombies().map((z) => ({ id: z.id, nodeId: z.nodeId, alive: true })),
        attacks: S.attacks.map((a) => {
          const v = { id: a.id, kind: a.kind, sourceId: a.sourceId, hitInMs: left(a.hitAt) };
          if (a.nodeIds) {
            v.nodeIds = a.nodeIds.slice();
            if (me && aimedAt(a, me)) v.targetId = me.id; // own snapshot only: the host's sidestep check reads targetId
          } else v.targetId = a.targetId;
          return v;
        }),
        revives: S.revives.map((r) => ({ reviverId: r.reviverId, targetId: r.targetId, remainingMs: Math.max(0, r.completeAt - S.vt) })),
        breather: ph.startsWith('BREATHER') ? { remainingMs: Math.max(0, BREATHER_MS - S.breatherElapsed) } : null,
        outcome: S.outcome,
      },
    };
    if (opts && opts.director === true) snap.director = { privateLog: clone(S.privateLog) };
    return snap;
  }

  // ------------------------------------------------------------ checkpoint / restore
  const OWN = ['ht', 'run', 'round', 'zombies', 'zombieN', 'spawnCursor', 'boss', 'puddles', 'spit', 'mark', 'lastMarked', 'lastImpactAt',
    'spitReadyAt', 'noise', 'bell', 'bellReadyAt', 'hardUntil', 'attacks', 'atkN', 'revives', 'outcome'];

  function checkpoint() {
    const own = {};
    for (const k of OWN) own[k] = S[k];
    return clone(Object.assign({ v: 1, scenarioId: SCENARIO_ID, opts: S.opts }, kit.checkpointCore(), own, { strikeAt: Array.from(S.strikeAt.entries()) }));
  }

  function restore(cp, realNow) {
    const c = clone(typeof cp === 'string' ? JSON.parse(cp) : cp);
    if (!c || c.v !== 1 || c.scenarioId !== SCENARIO_ID) throw new TypeError('invalid Spitter checkpoint');
    S = build(c.opts);
    kit.restoreCore(c, newSeat, realNow);
    for (const k of OWN) S[k] = c[k];
    if (S.noise && !S.noise.by) S.noise.by = [S.noise.ringer]; // a save from before the ringer list
    S.strikeAt = new Map(c.strikeAt || []);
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
  createSpitterHaunt,
  createHaunt: createSpitterHaunt,
  SCENARIO_ID, DEFINITION_ID, MIN_PLAYERS, MULTI_MIN_HUMANS, SPITTER_ID, SPITTER_NODE,
  BOSS_HP_PARTY, BOSS_HP_SOLO, BAR_PARTY, BAR_SOLO, SCORE_STEPS, SOLO_STEP_HEAL,
  FRESH_PARTY_MS, FRESH_SOLO_MS, CRUST_MS, SPENT_LINGER_MS, ACID_DAMAGE, ACID_EVERY_MS, CUT_ROOMS,
  BAIT_DELAY_MS, SPIT_TELL_MS, SPIT_DAMAGE, SPIT_COOLDOWN_MS, MARK_MS, FIRST_MARK_MS, QUIET_PARTY_MS, QUIET_SOLO_MS,
  BELL_COOLDOWN_MS, BELL_SEAT_COOLDOWN_MS, DROP_BELL_MS, STEP_PARTY_MS, STEP_SOLO_MS, HARDEN_MS, HARDEN_SOLO_MS,
  GAG_FIRST_MS, GAG_EVERY_MS, GAG_EVERY_SOLO_MS, GAG_TELL_MS, GAG_CLEAR_MS, GAG_DAMAGE,
  ZOMBIE_HP, ZOMBIE_DAMAGE, ZOMBIE_STEP_MS, ZOMBIE_TELL_MS, ZOMBIE_FIRST_MS, ZOMBIE_STAGGER_MS, ZOMBIE_EVERY_MS,
  WAVE_EVERY_MS, R1_ZOMBIES, R2_WAVE_SIZE, ROUND_TIME_LIMIT_MS, R3_TIME_PARTY_MS, R3_TIME_SOLO_MS,
  STRIKE_DAMAGE, PUNCH_DAMAGE, STRIKE_COOLDOWN_MS, SIDESTEP_WINDOW_MS, PLAYER_HP, REVIVE_MS, REVIVE_HP,
  TRACKING_IMMUNITY_DELAY_MS, SOLO_NOTICE, SOLO_RULE,
  DISSOLVED_OUTCOME, HOUSE_CUT_OUTCOME, PARTY_WIPED_OUTCOME, INSUFFICIENT_ROSTER_OUTCOME, ROUND_TIME_UP_OUTCOME,
};
