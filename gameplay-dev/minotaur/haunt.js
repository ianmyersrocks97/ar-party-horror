'use strict';

/*
 * Minotaur full-haunt loop director (spec: ops/haunt-build/minotaur-full-haunt-spec.md s1, s5 lane C).
 *
 * Wraps engine.js (holds / witness / ALL-STOP, brain seam) + brain.js (monster) +
 * campaign-lifecycle.cjs (phases) + tribute-rounds.cjs (R2 waves, 50/5s stun).
 * Pure and clock-injected: the only time input is the `real` ms passed to
 * advanceTo/dispatch. Play time (`vt`) only runs in R1/R2/R3 and never while
 * ALL-STOPped, so breathers and stops freeze the brain, fell windows and timers.
 *
 * Flow: LOBBY -> begin -> PREP -> start -> R1 -> BREATHER_1 -> R2 -> BREATHER_2 -> R3
 *       -> (10 true tributes + thread at exit door) COMPLETE | (all downed) FAILED.
 */

const { createEngine } = require('./engine.js');
const brainLib = require('./brain.js');
const fixture = require('./fixture.js');
const contract = require('../minotaur-scene/sandbox/contract.cjs');
const CAMP = require('../minotaur-scene/sandbox/content/campaign-lifecycle.cjs');
const TR = require('../minotaur-scene/sandbox/content/tribute-rounds.cjs');

const DEFINITION_ID = 'campaign.tribute-is-due.draft';

// ---- constants. LOCKED = user lock; OPEN = default chosen for the lane, Ian may override.
const FELL_DOWN_MS = 10000;        // OPEN: haunt exception (OQ-L07-07); generic stun is 2000
const FELL_DAMAGE = 50;            // LOCKED: 50 damage ...
const FELL_WINDOW_MS = 5000;       // LOCKED: ... in 5 s
const R1_CLEAR_DELIVERIES = 2;     // OPEN: R1 clears at 2 true deliveries
const R2_WAVES = 3;                // OPEN: R2 clears when 3 waves are cleared
const BREATHER_MS = 45000;         // OPEN: 30-60 s source range
const FALSE_OFFERINGS = 2;         // OPEN: 2 of the 10 base offerings are false (L07:97-113)
const TRIBUTES_TO_WIN = 10;        // DRAFT L07: 10 true tributes
const PREP_FOUND_MIN = 3;          // PROPOSED L07:543; OPEN: "found" = picked up at least once
const PLAYER_HP = 100;             // OPEN: no source number
const REVIVE_MS = 3000;            // OPEN: no source number
const REVIVE_HP = 50;              // OPEN: no source number
const THREAD_NODE = 'corner-a';    // DRAFT L07:146: thread spawns at a corner anchor
const EXIT_NODE = 'hall';          // OPEN: exit door anchor; the fixture has no named exit
const THREAD_LAY_MS = 5000;        // PROPOSED: 5 s hold at the exit door
const WAVE_PASS_AFTER_MS = 12000;  // OPEN: Director fires each wave's Minotaur pass this long after the wave starts
const HIT_RANGE_HOPS = 1;          // OPEN: hit/throw reach, in graph hops
const R2_STUN_MS = 2000;           // LOCKED: R2 stun buys 2 s, no fell
const MAX_PLAYERS = 8;
const DISCONNECT_GRACE_MS = 60000; // OPEN: a lost game ends this long after the last live player is downed/gone; play clock, ALL-STOP and breathers pause it
const BREATHER_FULL_HEAL = true;   // OPEN: breather restores everyone to full hp and revives the downed

const PLAY = ['R1', 'R2', 'R3'];
const MOVING = ['PREP', 'R1', 'BREATHER_1', 'R2', 'BREATHER_2', 'R3'];
const TERMINAL = ['COMPLETE', 'FAILED', 'STOPPED'];
const HAUNT_CMDS = new Set(['begin', 'start', 'pickThread', 'layThread', 'strikeWave', 'hitMinotaur', 'revive', 'resume']);

const OFFERINGS = fixture.OFFERINGS.map((o) => Object.assign({}, o)).concat([
  { id: 'off-11', label: 'DEV offering 11 (replacement)', nodeId: 'hall-fork' },
  { id: 'off-12', label: 'DEV offering 12 (replacement)', nodeId: 'corner-b' },
]);

const clone = (x) => JSON.parse(JSON.stringify(x));
const fail = (code, message) => ({ ok: false, error: { code, message } });
const ok = (extra) => Object.assign({ ok: true }, extra || {});

function createHaunt(options = {}) {
  let S;

  // ------------------------------------------------------------ build / state
  function build(opts) {
    const layout = contract.layouts.find((l) => l.roomId === opts.roomId);
    if (!layout) throw new TypeError(`unknown room ${opts.roomId}`);
    const seed = (Number.isInteger(opts.seed) ? opts.seed : 0) >>> 0;
    const startAt = Number.isInteger(opts.startAt) ? opts.startAt : 0;
    const st = {
      opts: { roomId: opts.roomId, seed, startAt }, layout,
      graph: fixture.config().graph, positions: brainLib.positionsFromLayout(layout),
      real: startAt, lastReal: startAt, vt: 0, host: null, players: new Map(),
      camp: null, preStopCamp: null, tr: null, falseIds: [], found: [], delivered: [], falseLays: 0,
      thread: { nodeId: THREAD_NODE, carriedBy: null, laid: false, channel: null },
      fell: null, fells: 0, hitWindow: [], revives: [], breatherElapsed: 0, wavePassAt: null,
      stopped: false, log: [], engSeq: 0, cmdN: 0, cur: null, savedBrain: null, eng: null, rep: null,
    };
    st.cur = brainLib.createBrain({
      graph: st.graph, positions: st.positions, seed, startNodeId: fixture.CREATURE.startNodeId, startAt: 0,
    });
    const proxy = {
      getState: () => st.cur.getState(),
      setPlayers: (l) => st.cur.setPlayers(l),
      advanceTo: (t) => st.cur.advanceTo(t),
      // the monster hears nothing in LOBBY/PREP/breathers/stop/terminal
      noise: (n, r, src) => (isPlay(st) ? st.cur.noise(n, r, src) : { heard: false, reason: 'inactive' }),
      stop: () => { st.savedBrain = st.cur.toJSON(); st.cur.stop(); },
    };
    st.eng = createEngine({
      graph: st.graph, offerings: OFFERINGS.map((o) => Object.assign({}, o)),
      round: { id: 'HAUNT', deliveriesTarget: 1000, channelMs: 3000, doorNodeId: 'tribute-door', requireWitness: true },
      creature: fixture.CREATURE, brain: proxy, startAt: 0, devLabel: 'HAUNT FULL LOOP (DEV)',
    });
    const D = DEFINITION_ID;
    const done = (e) => e.complete === true;
    const down = (e) => e.allDowned === true;
    st.rep = {
      PREP: CAMP.createPhaseReporter(D, 'PREP', (e) => e.ready === true),
      R1: CAMP.createPhaseReporter(D, 'R1', done), R2: CAMP.createPhaseReporter(D, 'R2', done), R3: CAMP.createPhaseReporter(D, 'R3', done),
      fail: { R1: CAMP.createPhaseReporter(D, 'R1', down), R2: CAMP.createPhaseReporter(D, 'R2', down), R3: CAMP.createPhaseReporter(D, 'R3', down) },
      wave: TR.createWaveReporter((e) => e.allDead === true),
    };
    return st;
  }
  function isPlay(st) { return !st.stopped && !!st.camp && PLAY.includes(st.camp.phase); }

  const phase = () => (S.stopped ? 'STOPPED' : S.camp ? S.camp.phase : 'LOBBY');
  const log = (type, data) => S.log.push(Object.assign({ t: S.vt, phase: phase(), type }, data || {}));
  const player = (id) => S.players.get(id) || null;
  const playersSorted = () => Array.from(S.players.values()).sort((a, b) => (a.id < b.id ? -1 : 1));
  const trueDelivered = () => S.delivered.length;
  const brainState = () => S.cur.getCreatureState();

  // ------------------------------------------------------------ engine seam
  const engConnected = (p) => p.connected && !p.downed; // downed = off the engine (no witness, no channel, ignored by brain)
  function cancelChannels(reason) {
    for (const [pid, ch] of Array.from(S.eng._state.channels.entries())) {
      S.eng.dispatch(pid, { type: 'cancel', commandId: `hc-${++S.cmdN}`, stopGeneration: S.eng._state.stopGeneration, channelId: ch.id }, S.vt);
    }
    S.thread.channel = null; S.revives = [];
    if (reason) log('channels-cancelled', { reason });
  }

  function process() {
    for (let guard = 0; guard < 50; guard += 1) {
      const fresh = S.eng.getEvents().filter((e) => e.seq > S.engSeq);
      if (!fresh.length) return;
      for (const ev of fresh) {
        S.engSeq = ev.seq;
        if (ev.type === 'creature-attack') damage(ev.targetId, ev.damage, 'minotaur-melee');
        else if (ev.type === 'offering-picked-up' && !S.found.includes(ev.offeringId)) S.found.push(ev.offeringId);
        else if (ev.type === 'delivery-completed') onDelivery(ev);
      }
    }
  }

  function onDelivery(ev) {
    const fh = S.fell && S.fell.holder;
    if (fh && fh.kind === 'deliver' && fh.pid === ev.playerId) { S.fell.used = true; S.fell.holder = null; } // only a COMPLETED delivery spends the window
    if (S.falseIds.includes(ev.offeringId)) {
      S.falseLays += 1;
      log('false-offering', { offeringId: ev.offeringId, playerId: ev.playerId });
      // wrong lay wakes him: whole-house loud noise at the tribute door
      S.eng.noteNoise('tribute-door', { realOrFake: 'real', loud: true, radius: null }); // the tribute wakes him, not the player
      return;
    }
    S.delivered.push(ev.offeringId);
    log('tribute-delivered', { offeringId: ev.offeringId, playerId: ev.playerId, witnessId: ev.witnessId, count: S.delivered.length });
  }

  // ------------------------------------------------------------ players: damage / down / revive
  function damage(pid, amount, source) {
    const p = player(pid);
    if (!p || p.downed || !isPlay(S) || !Number.isInteger(amount) || amount <= 0) return false;
    p.hp = Math.max(0, p.hp - amount);
    log('damage', { playerId: pid, amount, hp: p.hp, source });
    if (p.hp === 0) goDown(p, source);
    return true;
  }
  function goDown(p, source) {
    p.downed = true; p.downedBy = source;
    S.eng.setConnected(p.id, false);
    if (S.thread.carriedBy === p.id) { S.thread.carriedBy = null; S.thread.nodeId = S.eng._state.players.get(p.id).nodeId; }
    S.thread.channel = S.thread.channel && S.thread.channel.playerId === p.id ? null : S.thread.channel;
    S.revives = S.revives.filter((r) => r.reviverId !== p.id);
    log('downed', { playerId: p.id, source });
    checkLose();
  }
  function revive(p, source) {
    p.downed = false; p.downedBy = null; p.hp = REVIVE_HP;
    S.eng.setConnected(p.id, p.connected);
    log('revived', { playerId: p.id, source });
  }
  function checkLose() {
    const ph = phase();
    if (!PLAY.includes(ph) || S.players.size === 0) return;
    // lost when nobody can still play: every player is downed, or gone past the grace (a reconnect resets goneMs)
    if (playersSorted().every((p) => p.downed || (!p.connected && (p.goneMs || 0) >= DISCONNECT_GRACE_MS))) {
      S.camp = CAMP.failCampaign(S.camp, S.rep.fail[ph], { allDowned: true }, S.real);
      cancelChannels('failed');
      log('failed', { delivered: trueDelivered() });
    }
  }

  // ------------------------------------------------------------ phases
  function reportClear(round) {
    S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep[`R${round}`], { complete: true }, S.real);
    S.breatherElapsed = 0; S.fell = null; S.hitWindow = [];
    cancelChannels();
    S.cur.dropTarget();
    if (BREATHER_FULL_HEAL) for (const p of playersSorted()) { p.hp = PLAYER_HP; if (p.downed) { p.downed = false; p.downedBy = null; S.eng.setConnected(p.id, p.connected); } }
    log('round-cleared', { round, delivered: trueDelivered() });
  }
  function endBreather() {
    S.camp = CAMP.advanceBreather(S.camp, { actorId: S.host, now: S.real });
    log('breather-ended', {});
    if (S.camp.phase === 'R2') {
      S.tr = TR.createRound(2, playersSorted().map((p) => ({ id: p.id, health: p.hp })), { seed: S.opts.seed, now: S.vt, layoutId: S.opts.roomId });
      ensureWaves(S.tr, R2_WAVES);
      S.wavePassAt = S.vt + WAVE_PASS_AFTER_MS;
    }
  }
  // ponytail: TR sizes waves from player count (3 players -> 2 waves); pad to R2_WAVES so the default "3 waves" holds.
  function ensureWaves(tr, n) {
    const pad = (v, w) => String(v).padStart(w, '0');
    while (tr.waves.length < n) {
      const start = tr.creatures.length;
      const ids = Array.from({ length: 10 }, (_, j) => `R2-creature-${pad(start + j + 1, 3)}`);
      for (const id of ids) tr.creatures.push({ id, kind: 'labyrinth-creature', health: 20, damage: 10, status: 'READY' });
      tr.waves.push({ id: `R2-wave-${pad(tr.waves.length + 1, 2)}`, status: 'ACTIVE', creatureIds: ids, minotaurPassCount: 0 });
      tr.count += 10;
    }
  }
  function waveLogic() {
    const tr = S.tr;
    if (!tr || tr.status !== 'ACTIVE') return;
    const wave = tr.waves[tr.currentWaveIndex];
    if (wave.minotaurPassCount === 0 && S.vt >= S.wavePassAt) {
      TR.markMinotaurPass(tr, wave.id, S.vt);
      S.eng.noteNoise('tribute-door', { realOrFake: 'real', loud: true, radius: null });
      log('minotaur-pass', { waveId: wave.id });
    }
    if (wave.minotaurPassCount === 1 && wave.creatureIds.every((id) => tr.creatures.find((c) => c.id === id).status === 'DEAD')) {
      TR.advanceWave(tr, S.rep.wave, { allDead: true }, S.vt);
      S.wavePassAt = S.vt + WAVE_PASS_AFTER_MS;
      log('wave-cleared', { waveId: wave.id });
    }
  }
  function checkProgress() {
    const ph = phase();
    if (ph === 'R1' && trueDelivered() >= R1_CLEAR_DELIVERIES) reportClear(1);
    else if (ph === 'R2' && S.tr && S.tr.status === 'WAVES_COMPLETE') reportClear(2);
    else if (ph === 'R3' && trueDelivered() >= TRIBUTES_TO_WIN && S.thread.laid) {
      S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep.R3, { complete: true }, S.real);
      S.camp = CAMP.finishDebrief(S.camp, S.real);
      cancelChannels();
      log('complete', { delivered: trueDelivered(), thread: true });
    }
  }

  // ------------------------------------------------------------ channels owned by the haunt
  const nodeOf = (pid) => S.eng._state.players.get(pid).nodeId;
  function validateChannels() {
    const t = S.thread.channel;
    if (t) {
      const p = player(t.playerId);
      if (!p || !p.connected || p.downed || nodeOf(p.id) !== EXIT_NODE || S.thread.carriedBy !== p.id) { S.thread.channel = null; log('thread-cancelled', { playerId: t.playerId }); }
    }
    S.revives = S.revives.filter((r) => {
      const a = player(r.reviverId); const b = player(r.targetId);
      const good = a && b && a.connected && !a.downed && b.downed && nodeOf(a.id) === nodeOf(b.id);
      if (!good) log('revive-cancelled', { reviverId: r.reviverId, targetId: r.targetId });
      return good;
    });
    // a cancelled/aborted hold releases its claim on the fell window
    const fh = S.fell && S.fell.holder;
    if (fh && !(fh.kind === 'thread' ? S.thread.channel : S.eng._state.channels.has(fh.pid))) S.fell.holder = null;
  }
  function completeChannels() {
    const t = S.thread.channel;
    if (t && S.vt >= t.completeAt) {
      if (S.fell && S.fell.holder && S.fell.holder.kind === 'thread') { S.fell.used = true; S.fell.holder = null; }
      S.thread.channel = null; S.thread.laid = true; S.thread.carriedBy = null; S.thread.nodeId = EXIT_NODE;
      log('thread-laid', { playerId: t.playerId });
    }
    for (const r of S.revives.slice()) {
      if (S.vt < r.completeAt) continue;
      S.revives.splice(S.revives.indexOf(r), 1);
      revive(player(r.targetId), `revive:${r.reviverId}`);
    }
  }

  // ------------------------------------------------------------ clock
  function advanceTo(real) {
    if (!Number.isFinite(real) || real < S.lastReal) return false;
    const dt = real - S.lastReal;
    S.lastReal = real; S.real = real;
    if (S.stopped || !S.camp || dt === 0) return true;
    const ph = S.camp.phase;
    if (ph === 'BREATHER_1' || ph === 'BREATHER_2') {
      S.breatherElapsed += dt;
      if (S.breatherElapsed >= BREATHER_MS) endBreather();
      return true;
    }
    if (!PLAY.includes(ph)) return true;
    S.vt += dt;
    for (const p of S.players.values()) if (!p.connected && !p.downed) p.goneMs = (p.goneMs || 0) + dt;
    S.eng.advanceTo(S.vt);
    process();
    if (S.fell && S.vt >= S.fell.until) S.fell = null;
    S.hitWindow = S.hitWindow.filter((h) => S.vt - h.at <= FELL_WINDOW_MS);
    validateChannels();
    completeChannels();
    if (phase() === 'R2') waveLogic();
    checkProgress();
    checkLose();
    return true;
  }

  // ------------------------------------------------------------ commands
  function envelope(pid, cmd) {
    if (typeof cmd.commandId !== 'string' || !cmd.commandId.trim()) return fail('INVALID_COMMAND', 'commandId required');
    if (!Number.isInteger(cmd.stopGeneration)) return fail('INVALID_COMMAND', 'stopGeneration required');
    const p = player(pid);
    if (!p) return fail('UNKNOWN_PLAYER', `unknown player ${pid}`);
    if (!p.connected) return fail('NOT_CONNECTED', 'player is not connected');
    if (cmd.stopGeneration !== S.eng._state.stopGeneration) return fail('STALE_GENERATION', 'command belongs to an older stop generation');
    if (S.stopped && cmd.type !== 'resume') return fail('STOPPED', 'the session is latched STOPPED');
    return null;
  }
  const hops = (a, b) => (a === b ? 0 : S.eng.getGraph().get(a).connections.includes(b) ? 1 : 2);

  function hauntCommand(pid, cmd) {
    const bad = envelope(pid, cmd);
    if (bad) return bad;
    const p = player(pid);
    const ph = phase();
    const needUp = () => (p.downed ? fail('PLAYER_DOWNED', 'you are down') : null);
    const isHost = pid === S.host;
    switch (cmd.type) {
      case 'begin': {
        if (!isHost) return fail('NOT_HOST', 'only the host can begin');
        if (ph !== 'LOBBY') return fail('WRONG_PHASE', `cannot begin from ${ph}`);
        S.camp = CAMP.createCampaign(DEFINITION_ID, 'PROGRESSIVE', {
          runId: `haunt-${S.opts.roomId}-${S.opts.seed}`, hostActorId: S.host, layoutId: S.opts.roomId,
          partyAtStart: playersSorted().map((x) => x.id), seed: S.opts.seed, now: S.real,
        });
        // 2 of the 10 base offerings (never a Starting Hall find) are false, seeded from the campaign rng
        const pool = fixture.OFFERINGS.filter((o) => o.nodeId !== 'hall').map((o) => o.id);
        while (S.falseIds.length < FALSE_OFFERINGS) S.falseIds.push(pool.splice(Math.floor(CAMP.nextRandom(S.camp) * pool.length), 1)[0]);
        S.falseIds.sort();
        if (S.players.size === 1) S.eng.getRound().requireWitness = false; // solo: the Director is the witness
        log('begin', { players: S.players.size, falseCount: S.falseIds.length });
        return ok();
      }
      case 'start': {
        if (!isHost) return fail('NOT_HOST', 'only the host can open the final room');
        if (ph !== 'PREP') return fail('WRONG_PHASE', `cannot start from ${ph}`);
        if (S.found.length < PREP_FOUND_MIN) return fail('PREP_NOT_READY', `find at least ${PREP_FOUND_MIN} offerings first`);
        S.camp = CAMP.reportPhaseOutcome(S.camp, S.rep.PREP, { ready: true }, S.real);
        log('start', {});
        return ok();
      }
      case 'resume': {
        if (!isHost) return fail('NOT_HOST', 'only the host can resume');
        if (!S.stopped) return fail('NOT_STOPPED', 'not stopped');
        S.stopped = false;
        if (S.preStopCamp) { S.camp = S.preStopCamp; S.preStopCamp = null; }
        const st = S.eng._state;
        st.stopped = false; st.stoppedAt = null; st.stoppedBy = null; st.roundState = S.eng.getRound().id; st.creature.frozen = false;
        S.cur = brainLib.restoreBrain(S.savedBrain, { graph: S.graph, positions: S.positions });
        S.cur.dropTarget(); // a clean resume: he does not pick up mid-charge
        S.savedBrain = null;
        log('resume', {});
        return ok({ stopGeneration: st.stopGeneration });
      }
      case 'pickThread': {
        const d = needUp(); if (d) return d;
        if (!MOVING.includes(ph) || ph === 'PREP') return fail('WRONG_PHASE', 'thread is not in play');
        if (S.thread.laid || S.thread.carriedBy) return fail('THREAD_TAKEN', 'thread is already carried or laid');
        if (S.thread.nodeId !== nodeOf(pid)) return fail('WRONG_NODE', `thread is at ${S.thread.nodeId}`);
        S.thread.carriedBy = pid; S.thread.nodeId = null;
        log('thread-picked', { playerId: pid });
        return ok();
      }
      case 'layThread': {
        const d = needUp(); if (d) return d;
        if (ph !== 'R3') return fail('WRONG_PHASE', 'the thread is laid in R3');
        if (S.thread.carriedBy !== pid) return fail('THREAD_NOT_CARRIED', 'you are not carrying the thread');
        if (nodeOf(pid) !== EXIT_NODE) return fail('WRONG_NODE', `lay the thread at ${EXIT_NODE}`);
        if (S.thread.channel) return fail('ALREADY_CHANNELLING', 'already laying');
        const w = useFellWindow(pid); if (w) return w;
        S.thread.channel = { playerId: pid, startedAt: S.vt, completeAt: S.vt + THREAD_LAY_MS };
        S.eng.noteNoise(EXIT_NODE, { realOrFake: 'real', sourcePlayerId: pid });
        log('thread-lay-started', { playerId: pid });
        return ok({ completeAt: S.thread.channel.completeAt });
      }
      case 'strikeWave': {
        const d = needUp(); if (d) return d;
        if (ph !== 'R2' || !S.tr || S.tr.status !== 'ACTIVE') return fail('WRONG_PHASE', 'no wave is active');
        const wave = S.tr.waves[S.tr.currentWaveIndex];
        // ponytail: DEV abstraction, one strike clears the current wave; real melee/aim is out of this lane.
        for (const id of wave.creatureIds) if (S.tr.creatures.find((c) => c.id === id).status !== 'DEAD') TR.damageCreature(S.tr, id, 20, S.vt);
        log('wave-struck', { waveId: wave.id, playerId: pid });
        return ok();
      }
      case 'hitMinotaur': {
        const d = needUp(); if (d) return d;
        if (!Number.isInteger(cmd.amount) || cmd.amount < 1 || cmd.amount > 200) return fail('INVALID_COMMAND', 'amount 1..200 required');
        if (ph !== 'R2' && ph !== 'R3') return fail('WRONG_PHASE', 'the Minotaur can only be hit in R2/R3');
        if (hops(nodeOf(pid), S.cur.getNodeId()) > HIT_RANGE_HOPS) return fail('OUT_OF_RANGE', 'too far from the Minotaur');
        if (ph === 'R2') {
          TR.recordR2MinotaurHit(S.tr, cmd.amount, S.vt);
          if (S.tr.minotaurStunnedUntil === S.vt + R2_STUN_MS) S.cur.stun(R2_STUN_MS); // stuns only; R2 never fells, no banking
        } else {
          S.hitWindow.push({ at: S.vt, amount: cmd.amount });
          const sum = S.hitWindow.reduce((a, h) => a + h.amount, 0);
          if (sum >= FELL_DAMAGE && brainState() !== 'Down' && S.cur.fell(FELL_DOWN_MS)) {
            S.hitWindow = []; S.fells += 1;
            S.fell = { startedAt: S.vt, until: S.vt + FELL_DOWN_MS, used: false, holder: null };
            log('fell', { by: pid, fells: S.fells });
          }
        }
        log('minotaur-hit', { playerId: pid, amount: cmd.amount });
        return ok();
      }
      case 'revive': {
        const d = needUp(); if (d) return d;
        const target = player(cmd.targetId);
        if (!PLAY.includes(ph)) return fail('WRONG_PHASE', 'no revives outside a round');
        if (!target || !target.downed) return fail('NOT_DOWNED', 'target is not down');
        if (nodeOf(pid) !== nodeOf(target.id)) return fail('WRONG_NODE', 'reach the downed player first');
        if (S.revives.some((r) => r.targetId === target.id)) return fail('ALREADY_REVIVING', 'already being revived');
        S.revives.push({ reviverId: pid, targetId: target.id, startedAt: S.vt, completeAt: S.vt + REVIVE_MS });
        return ok({ completeAt: S.vt + REVIVE_MS });
      }
      default: return fail('UNKNOWN_COMMAND', `unknown command type ${String(cmd.type)}`);
    }
  }
  // One delivery OR one thread-lay per fell window (L07:200): the window is spent when a channel starts in it.
  // A claim is held while the hold runs; a cancelled hold frees it, only a completed one sets used.
  function useFellWindow(pid) {
    if (!S.fell) return null;
    if (S.fell.used || S.fell.holder) return fail('FELL_WINDOW_USED', 'this fell window already has its delivery or thread-lay');
    S.fell.holder = { kind: 'thread', pid };
    return null;
  }

  function dispatch(pid, cmd, real) {
    if (Number.isFinite(real)) advanceTo(real);
    if (!cmd || typeof cmd !== 'object') return fail('INVALID_COMMAND', 'command object required');
    const ph = phase();
    let result;
    if (HAUNT_CMDS.has(cmd.type)) {
      result = hauntCommand(pid, cmd);
    } else {
      const p = player(pid);
      const t = cmd.type;
      if (p && ['move', 'pickup', 'deliver'].includes(t) && !S.stopped) {
        if (p.downed) return fail('PLAYER_DOWNED', 'you are down');
        if (ph === 'LOBBY') return fail('NOT_STARTED', 'the host has not begun the haunt');
        if (TERMINAL.includes(ph)) return fail('HAUNT_OVER', `the haunt is ${ph}`);
        if (t === 'deliver') {
          if (!PLAY.includes(ph)) return fail('ROUND_INACTIVE', 'tributes are delivered during a round');
          if (S.fell && (S.fell.used || S.fell.holder)) return fail('FELL_WINDOW_USED', 'this fell window already has its delivery or thread-lay');
        }
      }
      result = S.eng.dispatch(pid, cmd, S.vt);
      if (cmd.type === 'deliver' && result.ok && S.fell && S.eng._state.channels.has(pid)) S.fell.holder = { kind: 'deliver', pid };
      if (cmd.type === 'allStop' && result.ok && !result.alreadyStopped) onAllStop(pid);
    }
    process();
    validateChannels();
    if (!S.stopped) checkProgress();
    return result;
  }

  function onAllStop(pid) {
    S.stopped = true;
    if (S.camp && !TERMINAL.includes(S.camp.phase)) { S.preStopCamp = S.camp; S.camp = CAMP.allStop(S.camp, pid, S.real); }
    S.thread.channel = null; S.revives = [];
    log('all-stop', { by: pid });
  }

  // ------------------------------------------------------------ public api
  function addPlayer(input) {
    if (S.camp) return fail('HAUNT_STARTED', 'the haunt has begun');
    if (S.players.size >= MAX_PLAYERS) return fail('FULL', 'party is full');
    const id = String((input && input.id) || '').trim();
    const added = S.eng.addPlayer({ id, name: input && input.name, nodeId: 'hall' });
    if (!added.ok) return added;
    S.players.set(id, { id, hp: PLAYER_HP, downed: false, downedBy: null, connected: true, goneMs: 0 });
    if (!S.host) S.host = id;
    return added;
  }

  function setConnected(pid, connected, real) {
    if (Number.isFinite(real)) advanceTo(real);
    const p = player(pid);
    if (!p) return fail('UNKNOWN_PLAYER', `unknown player ${pid}`);
    p.connected = !!connected;
    if (connected) p.goneMs = 0;
    const res = S.eng.setConnected(pid, engConnected(p));
    if (!connected) { // a stripped bearer loses the thread and any haunt-owned hold
      if (S.thread.carriedBy === pid) { S.thread.carriedBy = null; S.thread.nodeId = nodeOf(pid); }
      validateChannels();
    }
    log(connected ? 'reconnected' : 'disconnected', { playerId: pid });
    process();
    return res;
  }

  function getSnapshot(pid) {
    const snap = S.eng.getSnapshot(pid);
    const ph = phase();
    const delivered = trueDelivered();
    const me = player(pid);
    snap.round = Object.assign(snap.round, {
      id: 'HAUNT', state: ph, deliveries: delivered, target: TRIBUTES_TO_WIN, complete: TERMINAL.includes(ph) && ph !== 'STOPPED',
    });
    for (const sp of snap.players) { const hp = player(sp.id); sp.connected = hp.connected; sp.hp = hp.hp; sp.downed = hp.downed; }
    if (snap.you && me) { snap.you.hp = me.hp; snap.you.downed = me.downed; snap.you.connected = me.connected; }
    snap.haunt = {
      phase: ph,
      tributesDelivered: delivered,
      tributesTarget: TRIBUTES_TO_WIN,
      tributesRemaining: Math.max(0, TRIBUTES_TO_WIN - delivered),
      thread: { laid: S.thread.laid, carriedBy: S.thread.carriedBy, nodeId: S.thread.nodeId, exitNodeId: EXIT_NODE, layingMs: S.thread.channel ? Math.max(0, S.thread.channel.completeAt - S.vt) : 0 },
      fell: S.fell ? { active: true, remainingMs: Math.max(0, S.fell.until - S.vt), used: S.fell.used } : { active: false, remainingMs: 0, used: false },
      breather: phase().startsWith('BREATHER') ? { remainingMs: Math.max(0, BREATHER_MS - S.breatherElapsed) } : null,
      wave: S.tr ? { index: Math.min(S.tr.currentWaveIndex + 1, S.tr.waves.length), total: S.tr.waves.length } : null,
      prep: { found: S.found.length, need: PREP_FOUND_MIN },
      host: S.host,
    };
    return snap;
  }

  // ------------------------------------------------------------ checkpoint / restore
  function checkpoint() {
    const st = S.eng._state;
    return clone({
      v: 1, opts: S.opts, real: S.real, lastReal: S.lastReal, vt: S.vt, host: S.host,
      players: Array.from(S.players.values()), camp: S.camp, preStopCamp: S.preStopCamp, tr: S.tr,
      falseIds: S.falseIds, found: S.found, delivered: S.delivered, falseLays: S.falseLays, thread: S.thread,
      fell: S.fell, fells: S.fells, hitWindow: S.hitWindow, revives: S.revives, breatherElapsed: S.breatherElapsed,
      wavePassAt: S.wavePassAt, stopped: S.stopped, log: S.log, cmdN: S.cmdN,
      brain: S.cur.toJSON(), savedBrain: S.savedBrain,
      engine: {
        players: Array.from(st.players.values()), offerings: Array.from(st.offerings.values()),
        channels: Array.from(st.channels.values()), deliveries: st.deliveries, stopGeneration: st.stopGeneration,
        stopped: st.stopped, stoppedAt: st.stoppedAt, stoppedBy: st.stoppedBy, roundState: st.roundState,
        roundCompleted: st.roundCompleted, creature: st.creature, requireWitness: S.eng.getRound().requireWitness,
      },
    });
  }

  function restore(cp) {
    const c = clone(typeof cp === 'string' ? JSON.parse(cp) : cp);
    S = build(c.opts);
    S.real = c.real; S.lastReal = c.lastReal; S.vt = c.vt; S.host = c.host;
    S.players = new Map(c.players.map((p) => [p.id, p]));
    S.camp = c.camp ? CAMP.restoreCampaign(c.camp) : null;
    S.preStopCamp = c.preStopCamp ? CAMP.restoreCampaign(c.preStopCamp) : null;
    S.tr = c.tr;
    for (const k of ['falseIds', 'found', 'delivered', 'falseLays', 'thread', 'fell', 'fells', 'hitWindow', 'revives', 'breatherElapsed', 'wavePassAt', 'stopped', 'log', 'cmdN', 'savedBrain']) S[k] = c[k];
    // brain continuity from toJSON; engine state overlaid (the engine has no serializer of its own)
    S.eng.advanceTo(S.vt);
    S.cur = brainLib.restoreBrain(c.brain, { graph: S.graph, positions: S.positions });
    const st = S.eng._state; const e = c.engine;
    st.players = new Map(e.players.map((p) => [p.id, p]));
    st.offerings = new Map(e.offerings.map((o) => [o.id, o]));
    st.channels = new Map(e.channels.map((ch) => [ch.playerId, ch]));
    for (const k of ['deliveries', 'stopGeneration', 'stopped', 'stoppedAt', 'stoppedBy', 'roundState', 'roundCompleted']) st[k] = e[k];
    st.creature = e.creature;
    S.eng.getRound().requireWitness = e.requireWitness;
    S.engSeq = S.eng.getEvents().reduce((m, ev) => Math.max(m, ev.seq), 0);
    return api;
  }

  S = build(options);
  const api = {
    addPlayer, setConnected, dispatch, advanceTo, getSnapshot, checkpoint,
    restore: (cp) => restore(cp),
    reset: (opts) => { S = build(Object.assign({}, S.opts, opts || {})); return api; },
    getPhase: phase, getLog: () => clone(S.log), getNow: () => S.vt,
    getBrain: () => S.cur, getCampaign: () => clone(S.camp), getTribute: () => clone(S.tr),
    // test/Director only: which offerings are false (never in a snapshot)
    _secret: () => ({ falseIds: S.falseIds.slice() }),
    get engine() { return S.eng; },
    get layout() { return S.layout; },
  };
  if (options.checkpoint) restore(options.checkpoint);
  return api;
}

module.exports = {
  createHaunt, DEFINITION_ID,
  FELL_DOWN_MS, FELL_DAMAGE, FELL_WINDOW_MS, R1_CLEAR_DELIVERIES, R2_WAVES, BREATHER_MS, FALSE_OFFERINGS, TRIBUTES_TO_WIN,
  PREP_FOUND_MIN, DISCONNECT_GRACE_MS, PLAYER_HP, REVIVE_MS, REVIVE_HP, THREAD_NODE, EXIT_NODE, THREAD_LAY_MS, WAVE_PASS_AFTER_MS,
  HIT_RANGE_HOPS, R2_STUN_MS, MAX_PLAYERS, BREATHER_FULL_HEAL, OFFERINGS,
};
