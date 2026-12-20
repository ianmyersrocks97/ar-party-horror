'use strict';

// Direct tests for every invariant in haunt-kit.js's checklist, using a tiny fake haunt built on the kit (no demon).
// Failing-first proof: HAUNT_KIT_UNDER_TEST=<path to the pre-hardening kit> runs the SAME tests against it (the fake then wires
// the legacy hook names); every hardening test must fail there and pass on the real kit.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const K = require(process.env.HAUNT_KIT_UNDER_TEST || './haunt-kit.js');
const CAMP = require('../minotaur-scene/sandbox/content/campaign-lifecycle.cjs');
const { MAX_SEEN, buildGraph } = require('./engine.js');
const fixture = require('./fixture.js');

const LEGACY = !K.freshNonce; // true only against the pre-hardening kit
const DEF = 'campaign.tribute-is-due.draft';
const { createHauntKit, createDeadlineScan, ok, fail, clone } = K;
const canon = (v) => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x)
  ? Object.keys(x).sort().reduce((o, key) => { o[key] = x[key]; return o; }, {}) : x));

// ------------------------------------------------------------ the fake haunt
// Commands: begin / start / clear (campaign steps), fail (loss), hold / finish / holdAck / cancel (channels), bump (counts
// executions), pickupItem / dropItem (inventory helper), trackingState, reportMotion (telemetry), move, allStop / resume /
// skipBreather (kit), noop.
//
// Options: startAt, tickEvery, privateEvery (a private schedule), timers (raw), nextOverride (a hook that ignores the kit scan),
// minRoster (judge fails the run below it), clearWhenSize (progress clears R1 at that roster size), judgeOnHoldCancel,
// bareSeats (no newPlayer hook), rebuild (supply rebuildLobby), homeNode, rosterGate, noAfterResume, pauseOnHostDisconnect.
function makeFake(o = {}) {
  let S;
  const calls = {
    steps: [], judged: [], judgeRoster: [], cancelAll: [], cancelPlayer: [], validate: 0, validateCtx: [], progress: 0,
    phaseEnter: [], releases: [], roster: [], conn: [], settled: [], afterResume: 0, order: [], holdCancelled: [], enterNodes: [],
  };
  const rep = {
    PREP: CAMP.createPhaseReporter(DEF, 'PREP', (e) => e.ready === true),
    R1: CAMP.createPhaseReporter(DEF, 'R1', (e) => e.complete === true),
    fail: CAMP.createPhaseReporter(DEF, 'R1', (e) => e.bad === true),
  };
  const build = (opts = {}) => {
    const items = new Map();
    for (const [id, nodeId] of [['item-a', 'n1'], ['item-b', 'n2'], ['item-c', 'n1']]) {
      items.set(id, { id, typeId: id.toUpperCase(), state: 'STAGED', nodeId, carriedBy: null });
    }
    return {
      opts: { matchNonce: opts.matchNonce === undefined ? 7 : opts.matchNonce },
      real: opts.startAt === undefined ? (o.startAt || 0) : opts.startAt,
      lastReal: opts.startAt === undefined ? (o.startAt || 0) : opts.startAt,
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
      pauseOnHostDisconnect: o.pauseOnHostDisconnect !== false,
      trackingImmunityDelayMs: 0,
      seen: new Map(),
      log: [],
      privateLog: [],
      counter: 0,
      busy: new Set(),
      items,
    };
  };
  S = build();
  let kit;
  function runCommand(pid, cmd) {
    switch (cmd.type) {
      case 'begin':
        S.camp = CAMP.createCampaign(DEF, 'PROGRESSIVE', {
          runId: 'fake', hostActorId: S.host, layoutId: 'room', partyAtStart: kit.playersSorted().map((p) => p.id), seed: 1, now: S.real,
        });
        return ok({ phase: kit.phase() });
      case 'start':
        S.camp = CAMP.reportPhaseOutcome(S.camp, rep.PREP, { ready: true }, S.real);
        if (cmd.syncNow && !LEGACY) kit.syncPhase();
        return ok({ phase: kit.phase() });
      case 'clear':
        S.camp = CAMP.reportPhaseOutcome(S.camp, rep.R1, { complete: true }, S.real);
        return ok({ phase: kit.phase() });
      case 'fail':
        S.camp = CAMP.failCampaign(S.camp, rep.fail, { bad: true }, S.real);
        return ok({ phase: kit.phase() });
      case 'hold': {
        if (LEGACY) {
          const ch = kit.newHold(pid, cmd.kind || 'plain', 'n1', cmd.ms || 5000);
          return ok(kit.holdResult(ch));
        }
        const r = kit.newHold(pid, cmd.kind || 'plain', 'n1', cmd.ms || 5000, cmd.itemId);
        return r.err || ok(kit.holdResult(r.ch));
      }
      case 'holdAck': return kit.holdAck(pid, cmd);
      case 'cancel': return kit.cancelCommand(pid, cmd);
      case 'finish': {
        const r = kit.requireHold(pid, 'plain', cmd, cmd.tooShort === false ? null : 'too short');
        return r.err || ok({ finished: true });
      }
      case 'bump': S.counter += 1; return ok({ n: S.counter });
      case 'reportMotion': S.counter += 1; return ok({ n: S.counter });
      case 'move': kit.player(pid).nodeId = cmd.nodeId; return ok({ nodeId: cmd.nodeId });
      case 'pickupItem': {
        const r = kit.pickupItem(pid, cmd, { capacity: o.capacity, guard: o.guard });
        return r.err || ok({ itemId: r.item.id });
      }
      case 'dropItem': {
        const r = kit.dropItem(pid, cmd);
        return r.err || ok({ itemId: r.item.id, nodeId: r.item.nodeId });
      }
      case 'trackingState': return kit.setTrackingState(pid, cmd.state);
      case 'allStop': return kit.doAllStop(pid);
      case 'resume': return kit.resume(pid);
      case 'skipBreather': return kit.skipBreather(pid);
      case 'noop': return ok();
      default: return fail('UNKNOWN_COMMAND', 'unknown');
    }
  }
  const timerContributions = (scan) => {
    if (o.tickEvery) scan.edge(S.nextTick === undefined ? (S.nextTick = o.tickEvery) : S.nextTick);
    if (o.privateEvery) scan.edge(S.nextPriv === undefined ? (S.nextPriv = o.privateEvery) : S.nextPriv);
  };
  const hooks = {
    timers: LEGACY
      ? (limit) => {
        if (o.nextOverride !== undefined || o.timersRaw) return o.timersRaw ? o.timersRaw(limit, S) : { due: false, next: o.nextOverride };
        const scan = createDeadlineScan(S.vt, limit);
        kit.scanSeatAndHoldTimers(scan);
        timerContributions(scan);
        return scan.result();
      }
      : (scan) => {
        if (o.timersRaw) return o.timersRaw(scan, S);
        if (o.nextOverride !== undefined) return { due: false, next: o.nextOverride };
        timerContributions(scan);
        return undefined;
      },
    playStep: (dt) => {
      calls.steps.push(dt);
      kit.stepClock(dt);
      kit.expireHolds();
      if (o.tickEvery && S.vt >= S.nextTick) { S.ticks = (S.ticks || 0) + 1; S.nextTick += o.tickEvery; }
      if (o.privateEvery && S.vt >= S.nextPriv) { S.nextPriv += o.privateEvery; kit.judge(); }
    },
    runCommand,
    judge: (ph, roster) => {
      calls.judged.push(ph);
      calls.judgeRoster.push(S.players.size);
      calls.order.push('judge');
      if (o.minRoster && S.players.size < o.minRoster && S.failedAt === undefined) S.failedAt = S.vt;
      void roster;
    },
    checkProgress: () => {
      calls.progress += 1;
      calls.order.push('progress');
      if (o.clearWhenSize !== undefined && kit.phase() === 'R1' && S.players.size <= o.clearWhenSize) {
        S.camp = CAMP.reportPhaseOutcome(S.camp, rep.R1, { complete: true }, S.real);
      }
    },
    validateChannels: (ctx) => { calls.validate += 1; calls.validateCtx.push(ctx); calls.order.push('validate'); },
    cancelChannels: (reason) => { calls.cancelAll.push(reason); },
    cancelPlayerChannels: (pid, reason) => { calls.cancelPlayer.push([pid, reason]); },
    holdPriority: (ch) => (ch.kind === 'caller' ? 1 : 0),
    isChannelling: (pid) => S.busy.has(pid),
    onHoldCancelled: (ch, pid, reason) => { calls.holdCancelled.push([pid, reason]); if (o.judgeOnHoldCancel) kit.judge(); },
    onResume: () => { calls.order.push('thaw'); },
    afterResume: () => { calls.afterResume += 1; calls.order.push('afterResume'); },
    onPhaseEnter: (ph) => {
      calls.phaseEnter.push(ph);
      calls.enterNodes.push(Array.from(S.players.values()).map((p) => p.nodeId).join(','));
      calls.order.push(`enter:${ph}`);
    },
    onConnectionChanged: (ctx) => { calls.conn.push(Object.assign({}, ctx, { player: undefined })); calls.order.push('conn'); },
    onConnectionSettled: (ctx) => { calls.settled.push(ctx.playerId); calls.order.push('settled'); },
    onRosterReconciled: (ctx) => { calls.roster.push(ctx); calls.order.push('roster'); },
    releaseSeat: (p) => { calls.releases.push(p.id); kit.cancelHold(p.id, 'seat-expired'); },
    newPlayer: (id, name) => (LEGACY
      ? { id, name, connected: true, downed: false, goneMs: 0, trackingState: 'tracking', trackingLostAtVt: null, trackingImmune: false, nodeId: 'hall' }
      : { nodeId: 'hall' }),
    afterJoin: (id) => ({ playerId: id }),
    rebuildLobby: (plan) => { S = build({ matchNonce: K.freshNonce(S.opts.matchNonce, plan.resetN), startAt: plan.startAt }); },
  };
  if (o.bareSeats) delete hooks.newPlayer;
  if (o.judgeUnsettled) hooks.judgeUnsettled = o.judgeUnsettled;
  if (o.noAfterResume) delete hooks.afterResume;
  if (!o.rebuild) delete hooks.rebuildLobby;
  if (LEGACY) {
    for (const name of ['onConnectionChanged', 'onConnectionSettled', 'onRosterReconciled', 'rebuildLobby']) delete hooks[name];
    hooks.afterHostSettled = () => { calls.order.push('roster'); };
    hooks.afterResume = o.noAfterResume ? undefined : () => { calls.afterResume += 1; kit.judge(); };
    if (o.noAfterResume) delete hooks.afterResume;
  }
  const kitCfg = { getState: () => S, hooks };
  if (o.homeNode !== undefined) kitCfg.homeNode = o.homeNode;
  if (o.rosterGate) kitCfg.rosterGate = true;
  kit = createHauntKit(kitCfg);
  const api = {
    kit, calls, rep,
    get S() { return S; },
    join(...ids) { for (const id of ids) assert.equal(kit.addPlayer({ id }).ok, true); return api; },
    cmd(pid, type, extra, real) {
      return kit.dispatch(pid, Object.assign({ type, commandId: `c${++api.n}`, stopGeneration: S.stopGeneration }, extra || {}), real);
    },
    n: 0,
    // join p1..pN, begin, start: R1 running at vt 0
    toR1(n = 2) {
      const ids = Array.from({ length: n }, (_, i) => `p${i + 1}`);
      api.join(...ids);
      assert.equal(api.cmd('p1', 'begin').ok, true);
      assert.equal(api.cmd('p1', 'start').ok, true);
      assert.equal(kit.phase(), 'R1');
      return ids;
    },
    toBreather(n = 2) { api.toR1(n); assert.equal(api.cmd('p1', 'clear').ok, true); assert.equal(kit.phase(), 'BREATHER_1'); },
    logTypes: () => S.log.map((e) => e.type),
    logOf: (type) => S.log.filter((e) => e.type === type),
  };
  return api;
}

// ------------------------------------------------------------ RNG [R1] [R2]
test('R1/R2 RNG: seeded and deterministic, nonce is mixed in, absent nonce == 0, string nonce is stable', () => {
  const seq = (seed, nonce) => { const r = K.createMulberry32(seed, nonce); return Array.from({ length: 8 }, () => r.next()); };
  assert.deepEqual(seq(42, 7), seq(42, 7));
  assert.notDeepEqual(seq(42, 7), seq(42, 8));
  assert.notDeepEqual(seq(42, 7), seq(43, 7));
  assert.deepEqual(seq(42), seq(42, 0));
  assert.deepEqual(seq(42, 'room-nonce'), seq(42, 'room-nonce'));
  assert.notDeepEqual(seq(42, 'room-nonce'), seq(42, 'other'));
  assert.equal(K.normalizeNonce('abc'), K.normalizeNonce('abc'));
  assert.equal(K.normalizeNonce(undefined), 0);
  assert.equal(K.normalizeNonce(''), 0);
  const r = K.createMulberry32(1, 1);
  for (let i = 0; i < 200; i += 1) { const v = r.int(5); assert.ok(Number.isInteger(v) && v >= 0 && v < 5); }
  assert.equal(r.int(1), 0);
  assert.equal(r.int(0), 0);
  assert.equal(K.mixSeed32(1.5, 2), K.mixSeed32(1, 2)); // a non-integer seed falls back to 1: never NaN
});

// ------------------------------------------------------------ clock
test('C1 whole milliseconds: floorMs floors config values and rejects negative/NaN; fractional real time is floored before any mutation', () => {
  assert.equal(K.floorMs(12.9, 5), 12);
  assert.equal(K.floorMs(0, 5), 0);
  assert.equal(K.floorMs(-1, 5), 5);
  assert.equal(K.floorMs(NaN, 5), 5);
  assert.equal(K.floorMs(undefined, 5), 5);
  const f = makeFake({ startAt: 1000 });
  f.toR1();
  assert.equal(f.kit.advanceTo(1234.9), true);
  assert.equal(f.S.lastReal, 1234);
  assert.equal(f.S.real, 1234);
  assert.equal(f.S.vt, 234); // 1234 - 1000, never 234.9
  assert.ok(Number.isInteger(f.S.vt));
});

test('C2 time never runs backwards: an older or non-finite real returns false and changes nothing', () => {
  const f = makeFake();
  f.toR1();
  f.kit.advanceTo(5000);
  const before = canon({ vt: f.S.vt, lastReal: f.S.lastReal, real: f.S.real, log: f.S.log });
  assert.equal(f.kit.advanceTo(4999), false);
  assert.equal(f.kit.advanceTo(NaN), false);
  assert.equal(f.kit.advanceTo(Infinity), false);
  assert.equal(f.kit.advanceTo(undefined), false);
  assert.equal(canon({ vt: f.S.vt, lastReal: f.S.lastReal, real: f.S.real, log: f.S.log }), before);
  assert.equal(f.kit.advanceTo(5000), true); // equal is a no-op, not an error
});

test('C3 event-to-event: steps land on the next deadline, and chunked advances equal one big advance', () => {
  const run = (slices) => {
    const f = makeFake({ tickEvery: 700 });
    f.toR1();
    let t = 0;
    for (const s of slices) { t += s; f.kit.advanceTo(t); }
    return { vt: f.S.vt, ticks: f.S.ticks, logs: f.S.log.length };
  };
  const one = run([10000]);
  assert.equal(one.ticks, Math.floor(10000 / 700));
  assert.deepEqual(run([3, 9997]), one);
  assert.deepEqual(run(Array.from({ length: 100 }, () => 100)), one);
  assert.deepEqual(run([1, 2, 3, 4, 9990]), one);
  // and the steps are deadline-to-deadline, not fixed ticks
  const f = makeFake({ tickEvery: 700 });
  f.toR1();
  f.kit.advanceTo(2000);
  assert.deepEqual(f.calls.steps.filter((x) => x > 0), [700, 700, 600]);
});

test('C6 clamp: at most 900000 ms is simulated per call, the excess is dropped and logged; exactly at the cap is not clamped', () => {
  const f = makeFake();
  f.toR1();
  f.kit.advanceTo(2000000);
  assert.equal(f.S.vt, K.MAX_CATCHUP_MS);
  assert.equal(f.S.lastReal, 2000000);
  assert.equal(f.S.real, 2000000);
  assert.deepEqual(f.logOf('clock-jump-clamped').map((e) => ({ requestedMs: e.requestedMs, simulatedMs: e.simulatedMs })), [{ requestedMs: 2000000, simulatedMs: 900000 }]);
  const g = makeFake();
  g.toR1();
  g.kit.advanceTo(900000);
  assert.equal(g.S.vt, 900000);
  assert.equal(g.logOf('clock-jump-clamped').length, 0);
  // the dropped excess is gone for good: the next call continues from the new lastReal
  f.kit.advanceTo(2000500);
  assert.equal(f.S.vt, K.MAX_CATCHUP_MS + 500);
});

test('C4/C5 runaway guards: at most 16 zero-length drains in a row, and a non-positive step exits instead of spinning', () => {
  const always = makeFake({ timersRaw: (scan) => ({ due: true }) });
  always.toR1();
  always.kit.advanceTo(1000);
  assert.equal(always.calls.steps.filter((x) => x === 0).length, K.MAX_DRAIN);
  assert.equal(K.MAX_DRAIN, 16);
  assert.equal(always.S.vt, 1000); // after the cap the remaining time is still consumed
  // a haunt contribution that is not in the future (next <= vt) cannot stall the kit: it is ignored, the step still runs and returns
  const stuck = makeFake({ timersRaw: (scan, S) => ({ due: false, next: S.vt }) });
  stuck.toR1();
  assert.equal(stuck.kit.advanceTo(5000), true);
  assert.deepEqual(stuck.calls.steps, [5000]);
  assert.equal(stuck.S.lastReal, 5000);
});

test('C7 time left over after a breather flows into the next phase, and campaign timestamps follow the step', () => {
  const f = makeFake({ tickEvery: 1000 });
  f.toBreather();
  const start = f.S.real;
  f.kit.advanceTo(start + K.BREATHER_MS + 3500);
  assert.deepEqual(f.calls.phaseEnter, ['R1', 'R2']);
  assert.equal(f.kit.phase(), 'R2');
  assert.equal(f.S.breatherElapsed, 0);
  assert.equal(f.S.vt, 3500); // the 3500 ms past the breather ran in R2 (the breather itself consumes no play vt)
  assert.equal(f.logOf('breather-ended')[0].reason, 'timer');
  assert.equal(f.logOf('breather-ended')[0].nextPhase, 'R2');
  assert.equal(f.S.real, start + K.BREATHER_MS + 3500);
});

test('P2 a breather with no seats cannot end and never spins', () => {
  const f = makeFake();
  f.toBreather();
  f.S.players.clear();
  assert.equal(f.kit.advanceTo(f.S.real + K.BREATHER_MS * 3), true);
  assert.equal(f.kit.phase(), 'BREATHER_1');
  assert.deepEqual(f.calls.phaseEnter, ['R1']);
});

test('C8 a frozen session consumes no virtual time but lastReal still advances (hostPaused, stopped, no campaign)', () => {
  const lobby = makeFake();
  lobby.join('p1');
  lobby.kit.advanceTo(9000);
  assert.equal(lobby.S.vt, 0);
  assert.equal(lobby.S.lastReal, 9000);

  const f = makeFake();
  f.toR1();
  f.kit.setConnected('p1', false); // host drop
  assert.equal(f.S.hostPaused, true);
  f.kit.advanceTo(30000);
  assert.equal(f.S.vt, 0);
  assert.equal(f.S.lastReal, 30000);
  assert.deepEqual(f.calls.steps, []);
  f.kit.setConnected('p1', true, 30000);
  assert.equal(f.S.hostPaused, false);
  f.kit.advanceTo(31000);
  assert.equal(f.S.vt, 1000); // only time after the resume counts

  const g = makeFake();
  g.toR1();
  g.cmd('p1', 'allStop');
  g.kit.advanceTo(8000);
  assert.equal(g.S.vt, 0);
});

test('deadline scan: edge past/now is due, future edges take the minimum, the limit caps, Infinity/undefined mean none', () => {
  const a = createDeadlineScan(100, 1000);
  a.edge(100); a.future(500); a.future(300); a.future(Infinity); a.edge(undefined); a.future(100); a.future(50);
  assert.deepEqual(a.result(), { due: true, next: 300 });
  const b = createDeadlineScan(100, 250);
  b.future(300); b.edge(260);
  assert.deepEqual(b.result(), { due: false, next: 250 });
  const c = createDeadlineScan(100, 1000);
  c.edge(101);
  assert.deepEqual(c.result(), { due: false, next: 101 });
});

test('P1-2 the kit always runs its own seat/hold scan: a hook that ignores it can neither delay a lease expiry nor overrun the slice', () => {
  // hook returns {due:false,next:limit} WITHOUT any seat/hold scan: the lease must still expire at exactly 1500 however time is sliced
  const run = (slices) => {
    const f = makeFake({ nextOverride: Infinity });
    f.toR1();
    f.cmd('p1', 'hold', { ms: 5000 });
    let t = 0;
    for (const s of slices) { t += s; f.kit.advanceTo(t); }
    const c = f.logOf('hold-cancelled');
    return { at: c.length ? c[0].t : null, vt: f.S.vt };
  };
  assert.deepEqual(run([3000]), { at: 1500, vt: 3000 });
  assert.deepEqual(run([1500, 1500]), { at: 1500, vt: 3000 });
  assert.deepEqual(run([1499, 1501]), { at: 1500, vt: 3000 });
  // a hook asking for next = 1,000,000 on a 10 ms request advances exactly 10 ms
  const g = makeFake({ nextOverride: 1000000 });
  g.toR1();
  g.kit.advanceTo(10);
  assert.equal(g.S.vt, 10);
  assert.deepEqual(g.calls.steps, [10]);
});

test('P1-2 contributions are validated: a non-finite, negative or fractional deadline is a TypeError in dev (Infinity/undefined = none)', () => {
  if (LEGACY) assert.fail('legacy kit has no contribution validation');
  for (const bad of [NaN, -5, 12.5, -Infinity, '10', {}]) {
    const f = makeFake({ timersRaw: (scan) => { scan.future(bad); } });
    f.toR1();
    assert.throws(() => f.kit.advanceTo(100), TypeError, String(bad));
  }
  const fine = makeFake({ timersRaw: (scan) => { scan.future(Infinity); scan.edge(undefined); scan.future(null); } });
  fine.toR1();
  assert.equal(fine.kit.advanceTo(100), true);
  // production clamps instead of throwing
  const prev = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  try {
    const f = makeFake({ timersRaw: (scan) => { scan.future(12.5); scan.future(NaN); scan.future(-3); } });
    f.toR1();
    assert.equal(f.kit.advanceTo(100), true);
    assert.equal(f.S.vt, 100);
    assert.ok(f.calls.steps.every((s) => Number.isInteger(s) && s >= 0 && s <= 100));
  } finally {
    process.env.NODE_ENV = prev;
  }
});

// ------------------------------------------------------------ holds [H1..H4]
test('H1 a lease is renewed ONLY by holdAck: no other command, begin, or time extends it', () => {
  const f = makeFake();
  f.toR1();
  const r = f.cmd('p1', 'hold');
  assert.equal(r.ok, true);
  assert.equal(r.leaseExpiresAt, 1500);
  const chId = r.channelId;
  f.kit.advanceTo(1000);
  for (const t of ['noop', 'bump', 'hold', 'finish']) f.cmd('p1', t, { channelId: chId });
  assert.equal(f.S.holds.get('p1').leaseExpiresAt, 1500, 'nothing but holdAck moves the lease');
  const ack = f.cmd('p1', 'holdAck', { channelId: chId });
  assert.equal(ack.ok, true);
  assert.equal(ack.leaseExpiresAt, 2500);
  f.kit.advanceTo(2499);
  assert.equal(f.S.holds.has('p1'), true);
  f.kit.advanceTo(2500);
  assert.equal(f.S.holds.has('p1'), false);
  assert.equal(f.logOf('hold-cancelled')[0].reason, 'lease-expired');
  // an ack can never SHORTEN a lease
  f.cmd('p2', 'hold');
  const lease = f.S.holds.get('p2').leaseExpiresAt;
  f.S.holds.get('p2').leaseExpiresAt = lease + 10000;
  f.cmd('p2', 'holdAck');
  assert.equal(f.S.holds.get('p2').leaseExpiresAt, lease + 10000);
  assert.equal(K.HOLD_LEASE_MS, 1500);
});

test('H1 a lapsed lease is cancelled at the exact lease instant even when no other timer exists (the lease is a deadline)', () => {
  const f = makeFake();
  f.toR1();
  f.cmd('p1', 'hold');
  f.kit.advanceTo(100000);
  assert.equal(f.logOf('hold-cancelled')[0].t, 1500);
  assert.equal(f.S.vt, 100000);
});

test('H2/P2-5 one channel per actor, enforced BY THE KIT: a second newHold while channelling is ALREADY_CHANNELLING and never overwrites', () => {
  const f = makeFake();
  f.toR1(3);
  assert.equal(f.cmd('p1', 'hold').ok, true);
  const again = f.cmd('p1', 'hold'); // the fake has NO guard of its own: this is the kit refusing
  assert.equal(again.ok, false);
  assert.equal(again.error.code, 'ALREADY_CHANNELLING');
  assert.equal(f.S.holds.get('p1').id, 'hold-1'); // the original survives untouched
  assert.equal(f.S.holdN, 1);
  assert.equal(f.cmd('p2', 'hold').ok, true); // another actor is independent
  f.S.busy.add('p3'); // a haunt-owned channel (e.g. a revive) is the same kind of busy
  assert.equal(f.cmd('p3', 'hold').error.code, 'ALREADY_CHANNELLING');
  assert.equal(f.S.holdN, 2);
  assert.equal(f.kit.isBusy('p3'), true);
  assert.equal(f.kit.isBusy('ghost'), false);
});

test('H3/P2-8 expiry is a TOTAL order (priority, then playerId, then hold id): callback order, no sorting, whatever the insertion order', () => {
  const orders = [['p1', 'p2', 'p3', 'p4'], ['p4', 'p3', 'p2', 'p1'], ['p3', 'p1', 'p4', 'p2'], ['p2', 'p4', 'p1', 'p3']];
  const seqs = orders.map((order) => {
    const f = makeFake();
    f.toR1(4);
    for (const pid of order) f.cmd(pid, 'hold', { kind: pid === 'p3' ? 'caller' : 'other' });
    f.calls.holdCancelled.length = 0;
    f.kit.advanceTo(1500);
    const cancelled = f.logOf('hold-cancelled');
    assert.equal(cancelled.length, 4);
    assert.ok(cancelled.every((e) => e.reason === 'lease-expired' && e.t === 1500));
    return f.calls.holdCancelled.map((c) => c[0]).join(','); // the order the HAUNT's callback saw: no sorting
  });
  assert.deepEqual(seqs, ['p3,p1,p2,p4', 'p3,p1,p2,p4', 'p3,p1,p2,p4', 'p3,p1,p2,p4']);
});

test('H3 holds created before an ALL-STOP die on the stopGeneration check', () => {
  const f = makeFake();
  f.toR1();
  f.cmd('p1', 'hold');
  f.S.holds.get('p1').leaseExpiresAt = 1e9;
  f.S.holds.get('p1').stopGeneration = -1; // a hold from an older generation that somehow survived
  f.kit.expireHolds();
  assert.equal(f.S.holds.size, 0);
  assert.equal(f.logOf('hold-cancelled')[0].reason, 'stop-generation');
});

test('H4 cancelHold is the one exit: public log has no ids, the private log keeps them; cancel/holdAck/finish honour channelId', () => {
  const f = makeFake();
  f.toR1();
  const r = f.cmd('p1', 'hold');
  assert.equal(f.cmd('p1', 'holdAck', { channelId: 'hold-999' }).error.code, 'STALE_CHANNEL');
  assert.equal(f.cmd('p1', 'cancel', { channelId: 'hold-999' }).error.code, 'STALE_CHANNEL');
  assert.equal(f.cmd('p1', 'finish', { channelId: 'hold-999' }).error.code, 'STALE_CHANNEL');
  assert.equal(f.cmd('p1', 'finish', { channelId: r.channelId }).error.code, 'HOLD_TOO_SHORT');
  assert.equal(f.cmd('p2', 'finish').error.code, 'NO_ACTIVE_HOLD');
  assert.equal(f.cmd('p2', 'holdAck').error.code, 'NO_ACTIVE_HOLD');
  assert.deepEqual(f.cmd('p2', 'cancel'), { ok: true, cancelled: false, alreadyStopped: false });
  assert.equal(f.S.holds.has('p1'), true, 'stale/short requests never cancel the hold');
  const c = f.cmd('p1', 'cancel', { channelId: r.channelId });
  assert.deepEqual(c, { ok: true, cancelled: true, channelId: r.channelId, kind: 'plain' });
  assert.equal(f.kit.cancelHold('p1', 'again'), false);
  assert.equal(f.kit.cancelHold('p2'), false);
  f.cmd('p2', 'hold');
  f.kit.cancelHold('p2');
  assert.equal(f.logOf('hold-cancelled').pop().reason, 'cancelled'); // default reason
  assert.equal(f.kit.holdOf('p1'), null);
  f.cmd('p1', 'hold', { kind: 'x' });
  assert.equal(f.kit.holdByKind('x').playerId, 'p1');
  assert.equal(f.kit.holdByKind('nope'), null);
});

test('overseer 1: public log hygiene - hold-cancelled never carries channelId/itemId/commandId publicly; the private log keeps the record', () => {
  const f = makeFake();
  f.toR1();
  const r = f.cmd('p1', 'hold', { itemId: 'item-a' });
  f.cmd('p1', 'cancel', { channelId: r.channelId, commandId: 'c-secret' });
  const pub = f.logOf('hold-cancelled')[0];
  assert.deepEqual(Object.keys(pub), ['t', 'phase', 'type', 'kind', 'playerId', 'nodeId', 'reason']);
  assert.equal(JSON.stringify(f.kit.getRecentLog(50)).includes(r.channelId), false);
  assert.equal(JSON.stringify(f.kit.getRecentLog(50)).includes('item-a'), false);
  const priv = f.kit.getPrivateLog().filter((e) => e.type === 'hold-cancelled');
  assert.deepEqual(priv.map((e) => [e.channelId, e.itemId, e.kind, e.playerId, e.reason]), [[r.channelId, 'item-a', 'plain', 'p1', 'cancel']]);
});

test('P1-1 ALL-STOP cancels EVERY kit hold itself (reason all-stop) even when the haunt cancelChannels hook does nothing; a pre-stop hold cannot finish after resume', () => {
  const f = makeFake();
  f.toR1(2);
  const r = f.cmd('p1', 'hold', { ms: 750 });
  f.kit.advanceTo(1000);
  f.cmd('p2', 'allStop');
  assert.equal(f.S.holds.size, 0);
  assert.deepEqual(f.logOf('hold-cancelled').map((e) => e.reason), ['all-stop']);
  assert.deepEqual(f.calls.cancelAll, ['all-stop'], 'the haunt hook still runs, for its EXTRA channels');
  f.cmd('p1', 'resume');
  const fin = f.cmd('p1', 'finish', { channelId: r.channelId, tooShort: false });
  assert.equal(fin.ok, false, 'the old hold cannot be completed after resume');
  assert.equal(fin.error.code, 'NO_ACTIVE_HOLD');
});

test('P1-1/K-J confirmation gate: a stale-generation or lapsed-lease hold is refused AND cancelled by requireHold and holdAck', () => {
  const stale = () => {
    const f = makeFake();
    f.toR1();
    f.cmd('p1', 'hold');
    f.S.holds.get('p1').stopGeneration = -1;
    return f;
  };
  let f = stale();
  assert.equal(f.cmd('p1', 'finish', { tooShort: false }).error.code, 'STALE_GENERATION');
  assert.equal(f.S.holds.size, 0);
  assert.equal(f.logOf('hold-cancelled')[0].reason, 'stop-generation');
  f = stale();
  assert.equal(f.cmd('p1', 'holdAck').error.code, 'STALE_GENERATION');
  assert.equal(f.S.holds.size, 0);
  const lapsed = () => {
    const g = makeFake();
    g.toR1();
    g.cmd('p1', 'hold', { ms: 100 });
    g.S.holds.get('p1').leaseExpiresAt = g.S.vt; // a lapsed lease that nobody has swept (e.g. restored from a checkpoint)
    return g;
  };
  let g = lapsed();
  assert.equal(g.cmd('p1', 'finish', { tooShort: false }).ok, false);
  assert.equal(g.S.holds.size, 0);
  assert.equal(g.logOf('hold-cancelled')[0].reason, 'lease-expired');
  g = lapsed();
  const ack = g.cmd('p1', 'holdAck');
  assert.equal(ack.ok, false);
  assert.equal(g.S.holds.size, 0, 'a lapsed lease can never be renewed');
});

test('K-J a lapsed lease restored from a checkpoint cannot be renewed by holdAck nor finished', () => {
  const f = makeFake();
  f.toR1();
  f.cmd('p1', 'hold', { ms: 100 });
  f.kit.advanceTo(700);
  const cp = f.kit.checkpointCore();
  cp.holds[0].leaseExpiresAt = cp.vt - 1; // the saved lease had lapsed
  const g = makeFake();
  g.kit.restoreCore(clone(cp), {});
  const ack = g.cmd('p1', 'holdAck');
  assert.equal(ack.ok, false);
  assert.equal(g.S.holds.size, 0);
  const h2 = makeFake();
  h2.kit.restoreCore(clone(cp), {});
  assert.equal(h2.cmd('p1', 'finish', { tooShort: false, commandId: 'fresh-finish' }).ok, false);
  assert.equal(h2.S.holds.size, 0);
});

// ------------------------------------------------------------ commands [D1..D3]
test('D1 the envelope validates before anything runs, in order', () => {
  const f = makeFake();
  f.toR1(2);
  const d = (pid, cmd) => f.kit.dispatch(pid, cmd);
  const code = (r) => r.error.code;
  assert.equal(code(d('p1', null)), 'INVALID_COMMAND');
  assert.equal(code(d('p1', 'x')), 'INVALID_COMMAND');
  assert.equal(code(d('p1', { type: 'bump', stopGeneration: 0 })), 'INVALID_COMMAND');
  assert.equal(code(d('p1', { type: 'bump', commandId: '  ', stopGeneration: 0 })), 'INVALID_COMMAND');
  assert.equal(code(d('p1', { type: 'bump', commandId: 'a' })), 'INVALID_COMMAND');
  assert.equal(code(d('p1', { type: 'bump', commandId: 'a', stopGeneration: '0' })), 'INVALID_COMMAND');
  assert.equal(code(d('ghost', { type: 'bump', commandId: 'a', stopGeneration: 0 })), 'UNKNOWN_PLAYER');
  assert.equal(code(d('p1', { type: 'bump', commandId: 'a', stopGeneration: 5 })), 'STALE_GENERATION');
  assert.equal(f.S.counter, 0, 'nothing ran');
  f.S.players.get('p2').trackingState = 'lost';
  assert.equal(code(d('p2', { type: 'bump', commandId: 't1', stopGeneration: 0 })), 'TRACKING_LOST');
  for (const t of ['cancel', 'trackingState']) {
    const r = d('p2', { type: t, commandId: `t-${t}`, stopGeneration: 0 });
    assert.notEqual(r.ok === false && r.error.code, 'TRACKING_LOST', t);
  }
  f.S.players.get('p2').trackingState = 'tracking';
  f.S.players.get('p2').connected = false;
  assert.equal(code(d('p2', { type: 'bump', commandId: 'nc', stopGeneration: 0 })), 'NOT_CONNECTED');
  f.S.players.get('p2').connected = true;
  f.S.hostPaused = true;
  assert.equal(code(d('p2', { type: 'bump', commandId: 'hp', stopGeneration: 0 })), 'HOST_PAUSED');
  assert.notEqual(d('p2', { type: 'cancel', commandId: 'hp2', stopGeneration: 0 }).ok, false);
  f.S.hostPaused = false;
  assert.deepEqual([...K.HOST_PAUSED_ALLOWED_CMDS].sort(), ['allStop', 'cancel', 'cancelRevive', 'trackingState']);
  assert.deepEqual([...K.TRACKING_ALLOWED_CMDS].sort(), ['allStop', 'cancel', 'cancelRevive', 'resume', 'trackingState']);
});

test('D2 replay is keyed by the TUPLE [pid, commandId]: no concatenation collisions; a replay runs nothing and returns a clone', () => {
  const f = makeFake();
  f.join('p2:x', 'p2');
  f.cmd('p2:x', 'begin'); // host is the first joiner, p2:x
  const run = (pid, id) => f.kit.dispatch(pid, { type: 'bump', commandId: id, stopGeneration: 0 });
  const a = run('p2:x', 'A');
  const b = run('p2', 'x:A'); // `${pid}:${commandId}` would collide with the line above
  assert.equal(a.n, 1);
  assert.equal(b.n, 2, 'a different tuple is a different command');
  assert.equal(f.S.counter, 2);
  const again = run('p2:x', 'A');
  assert.deepEqual(again, { ok: true, n: 1, replayed: true });
  assert.equal(f.S.counter, 2, 'a replay executes nothing');
  assert.ok(f.S.seen.has(JSON.stringify(['p2:x', 'A'])));
  assert.ok(f.S.seen.has(JSON.stringify(['p2', 'x:A'])));
  again.n = 99; // mutating a returned replay never corrupts the table
  assert.equal(run('p2:x', 'A').n, 1);
  assert.equal(a.replayed, undefined);
});

test('D2 the replay table is capped at MAX_SEEN per player (oldest evicted first)', () => {
  const f = makeFake();
  f.join('p1');
  const run = (id) => f.kit.dispatch('p1', { type: 'bump', commandId: id, stopGeneration: 0 });
  for (let i = 0; i < MAX_SEEN + 1; i += 1) run(`c${i}`);
  assert.equal(f.S.seen.size, MAX_SEEN);
  assert.equal(f.S.counter, MAX_SEEN + 1);
  assert.equal(run('c0').replayed, undefined); // evicted: executes again
  assert.equal(f.S.counter, MAX_SEEN + 2);
  assert.equal(run(`c${MAX_SEEN}`).replayed, true); // newest survived
});

test('K-N telemetry (holdAck, reportMotion, reportPose) bypasses the replay table and the cap is per player: 501 reports cannot evict a real command', () => {
  const f = makeFake();
  f.toR1(2);
  const real = (pid, id) => f.kit.dispatch(pid, { type: 'bump', commandId: id, stopGeneration: 0 });
  const first = real('p1', 'real-1');
  const other = real('p2', 'other-1');
  for (let i = 0; i < MAX_SEEN + 1; i += 1) {
    f.kit.dispatch('p1', { type: 'reportMotion', commandId: `m${i}`, stopGeneration: 0 });
    f.kit.dispatch('p2', { type: 'reportPose', commandId: `q${i}`, stopGeneration: 0 });
  }
  f.cmd('p1', 'hold');
  for (let i = 0; i < 40; i += 1) f.kit.dispatch('p1', { type: 'holdAck', commandId: `h${i}`, stopGeneration: 0 });
  const counter = f.S.counter;
  const again = real('p1', 'real-1'); // the phone retransmits
  assert.equal(again.replayed, true, 'the real command is still in the table');
  assert.equal(again.n, first.n);
  assert.equal(real('p2', 'other-1').replayed, true);
  assert.equal(f.S.counter, counter, 'it did not run twice');
  assert.equal(other.n > 0, true);
  assert.equal(Array.from(f.S.seen.keys()).some((k) => k.includes('reportMotion') || k.includes('"m0"')), false, 'telemetry never enters the table');
  // Heartbeats have their own replay protection, independent of ordinary commands and motion samples.
  const ack1 = f.kit.dispatch('p1', { type: 'holdAck', commandId: 'same', stopGeneration: 0 });
  const ack2 = f.kit.dispatch('p1', { type: 'holdAck', commandId: 'same', stopGeneration: 0 });
  assert.equal(ack1.replayed, undefined);
  assert.equal(ack2.replayed, true);
  // and one chatty player can no longer evict ANOTHER player's entries
  const g = makeFake();
  g.toR1(2);
  const p2first = g.kit.dispatch('p2', { type: 'bump', commandId: 'mine', stopGeneration: 0 });
  for (let i = 0; i < MAX_SEEN + 50; i += 1) g.kit.dispatch('p1', { type: 'bump', commandId: `b${i}`, stopGeneration: 0 });
  assert.equal(g.kit.dispatch('p2', { type: 'bump', commandId: 'mine', stopGeneration: 0 }).replayed, true);
  assert.equal(p2first.n > 0, true);
  assert.deepEqual(K.TELEMETRY_CMDS && [...K.TELEMETRY_CMDS].sort(), ['holdAck', 'reportMotion', 'reportPose']);
});

test('K-N duplicate telemetry cannot renew a lease or create new motion, including across a checkpoint', () => {
  const f = makeFake();
  f.toR1(2);
  const { channelId } = f.cmd('p1', 'hold');
  const ack = { type: 'holdAck', channelId, commandId: 'heartbeat', stopGeneration: 0 };
  const first = f.kit.dispatch('p1', ack, 500);
  assert.equal(first.leaseExpiresAt, 2000);
  for (let i = 0; i <= MAX_SEEN; i++) {
    f.cmd('p1', 'reportMotion', { commandId: 'motion-' + i });
  }
  const sample = { type: 'reportMotion', commandId: 'still', stopGeneration: 0 };
  const before = f.kit.dispatch('p1', sample, 600);
  const restored = makeFake();
  restored.kit.restoreCore(f.kit.checkpointCore());
  for (const g of [f, restored]) {
    const count = g.S.counter;
    assert.deepEqual(g.kit.dispatch('p1', sample, 1000), { ...before, replayed: true });
    assert.equal(g.S.counter, count);
    assert.equal(g.kit.dispatch('p2', sample).replayed, undefined);
    assert.deepEqual(g.kit.dispatch('p1', ack, 1400), { ...first, replayed: true });
    assert.equal(g.kit.holdOf('p1').holdAcknowledgedAt, 500);
    assert.equal(g.kit.holdOf('p1').leaseExpiresAt, 2000);
    assert.equal(JSON.stringify(g.kit.holdView(g.kit.holdOf('p1'))).includes('heartbeat'), false);
    assert.equal(g.kit.dispatch('p1', ack, 2000).error.code, 'NO_ACTIVE_HOLD');
    assert.equal(g.kit.holdOf('p1'), null);
  }
});

test('K-N early heartbeat IDs survive a long live hold and a save beyond the reply cache limit', () => {
  const f = makeFake();
  f.toR1(2);
  const expiry = (MAX_SEEN + 1) * 500 + 1500;
  const { channelId } = f.cmd('p1', 'hold', { ms: expiry });
  const heartbeat = (n) => ({ type: 'holdAck', channelId, commandId: 'ack-' + n, stopGeneration: 0 });
  let first;
  for (let i = 1; i <= MAX_SEEN + 1; i++) {
    const result = f.kit.dispatch('p1', heartbeat(i), i * 500);
    assert.equal(result.leaseExpiresAt, i * 500 + 1500);
    if (i === 1) first = result;
  }
  const restored = makeFake();
  restored.kit.restoreCore(JSON.parse(JSON.stringify(f.kit.checkpointCore())));
  for (const g of [f, restored]) {
    assert.deepEqual(g.kit.dispatch('p1', heartbeat(1), expiry - 500), { ...first, replayed: true });
    assert.equal(g.kit.holdOf('p1').leaseExpiresAt, expiry);
    assert.equal(g.kit.dispatch('p1', { type: 'finish', channelId, commandId: 'finish', stopGeneration: 0 }, expiry).error.code,
      'NO_ACTIVE_HOLD');
  }
});

test('K-N retired telemetry IDs cannot be re-applied after restore or displace current samples', () => {
  const f = makeFake();
  f.toR1(2);
  const sample = (i) => ({ type: 'reportMotion', commandId: 'pose-' + i, stopGeneration: 0 });
  for (let i = 0; i < MAX_SEEN + 5; i++) assert.equal(f.kit.dispatch('p1', sample(i)).ok, true);
  const cp = f.kit.checkpointCore();
  assert.equal(cp.samples.length, MAX_SEEN);
  assert.equal(cp.retiredSamples.length, 5);
  const restored = makeFake();
  restored.kit.restoreCore(JSON.parse(JSON.stringify(cp)));
  for (const g of [f, restored]) {
    const count = g.S.counter;
    for (let i = 0; i <= 5; i++) assert.equal(g.kit.dispatch('p1', sample(i), 500 * i).replayed, true);
    assert.equal(g.S.counter, count);
    assert.deepEqual(g.kit.checkpointCore().samples, cp.samples);
    assert.equal(g.kit.dispatch('p2', sample(1)).replayed, undefined);
    assert.equal(g.S.counter, count + 1);
  }
});

test('D2 failures are cached too: a rejected command replays as the same rejection', () => {
  const f = makeFake();
  f.toR1();
  const c = { type: 'finish', commandId: 'fin', stopGeneration: 0 };
  const first = f.kit.dispatch('p1', c);
  assert.equal(first.error.code, 'NO_ACTIVE_HOLD');
  f.cmd('p1', 'hold');
  assert.equal(f.kit.dispatch('p1', c).replayed, true);
  assert.equal(f.kit.dispatch('p1', c).error.code, 'NO_ACTIVE_HOLD');
});

test('D3 after a command: channels re-validated unless hostPaused, progress re-checked unless stopped/hostPaused', () => {
  const f = makeFake();
  f.toR1();
  const base = { v: f.calls.validate, p: f.calls.progress };
  f.cmd('p1', 'noop');
  assert.equal(f.calls.validate, base.v + 1);
  assert.equal(f.calls.progress, base.p + 1);
  f.S.hostPaused = true;
  f.cmd('p1', 'cancel');
  assert.equal(f.calls.validate, base.v + 1);
  assert.equal(f.calls.progress, base.p + 1);
  f.S.hostPaused = false;
  f.cmd('p1', 'allStop');
  assert.equal(f.calls.progress, base.p + 1, 'no progress check once stopped');
  assert.equal(f.calls.validate, base.v + 2, 'channels are still validated while stopped');
  // dispatch also advances the clock when given `real`
  const g = makeFake();
  g.toR1();
  g.kit.dispatch('p1', { type: 'noop', commandId: 'z', stopGeneration: 0 }, 4321.5);
  assert.equal(g.S.vt, 4321);
});

// ------------------------------------------------------------ ALL-STOP [A1..A3]
test('A1/A2/A3 ALL-STOP latches once, resume is host-only and keeps the generation, stale generations are refused', () => {
  const f = makeFake();
  f.toR1(2);
  f.cmd('p1', 'hold');
  const s1 = f.cmd('p2', 'allStop');
  assert.deepEqual(s1, { ok: true, stopGeneration: 1 });
  assert.equal(f.kit.phase(), 'STOPPED');
  assert.equal(f.kit.activeLogicalPhase(), 'R1');
  assert.deepEqual(f.calls.cancelAll, ['all-stop']);
  assert.equal(f.S.holds.size, 0);
  assert.equal(f.S.stoppedBy, 'p2');
  const again = f.cmd('p1', 'allStop', {}, undefined);
  assert.equal(again.error && again.error.code, undefined); // dispatch used the live generation: it is idempotent
  assert.deepEqual(f.kit.doAllStop('p1'), { ok: true, alreadyStopped: true, stopGeneration: 1 });
  assert.equal(f.S.stopGeneration, 1, 'idempotent: no second bump');
  // while stopped only resume / trackingState / allStop get through
  assert.equal(f.cmd('p1', 'bump').error.code, 'STOPPED');
  // a command from before the stop is stale
  const stale = f.kit.dispatch('p1', { type: 'bump', commandId: 'old', stopGeneration: 0 });
  assert.equal(stale.error.code, 'STALE_GENERATION');
  assert.equal(f.cmd('p2', 'resume').error.code, 'NOT_HOST');
  const res = f.cmd('p1', 'resume');
  assert.deepEqual(res, { ok: true, stopGeneration: 1 });
  assert.equal(f.kit.phase(), 'R1');
  assert.equal(f.S.stopped, false);
  assert.equal(f.S.stoppedAt, null);
  assert.equal(f.S.stoppedBy, null);
  assert.equal(f.cmd('p1', 'resume').error.code, 'NOT_STOPPED');
  assert.equal(f.cmd('p1', 'bump').ok, true);
  assert.equal(f.kit.dispatch('p1', { type: 'bump', commandId: 'old2', stopGeneration: 0 }).error.code, 'STALE_GENERATION');
  assert.equal(f.logOf('all-stop').length, 1);
  assert.equal(f.logOf('resume').length, 1);
  assert.equal(f.S.vt, 0);
});

test('A1 forceAllStop advances the clock first and defaults the actor to host, then "server"', () => {
  const f = makeFake({ startAt: 100 });
  f.toR1();
  f.kit.forceAllStop(undefined, 2100.9);
  assert.equal(f.S.vt, 2000);
  assert.equal(f.S.stoppedBy, 'p1');
  const g = makeFake();
  g.kit.forceAllStop(null);
  assert.equal(g.S.stoppedBy, 'server');
  const h = makeFake();
  h.toR1();
  h.kit.forceAllStop('p2');
  assert.equal(h.S.stoppedBy, 'p2');
  assert.equal(h.S.camp.partyAtStart.includes('p2'), true);
});

test('K-E terminal is FINAL: allStop / forceAllStop / resume after COMPLETE or FAILED are rejected and the outcome stays', () => {
  const failed = makeFake();
  failed.toR1(2);
  failed.cmd('p1', 'fail');
  assert.equal(failed.kit.phase(), 'FAILED');
  const r = failed.cmd('p2', 'allStop');
  assert.equal(r.ok, false);
  assert.equal(r.error.code, 'HAUNT_OVER');
  assert.equal(failed.kit.doAllStop('p1').error.code, 'HAUNT_OVER');
  assert.equal(failed.kit.forceAllStop('p1', 5000).error.code, 'HAUNT_OVER');
  assert.equal(failed.S.stopped, false);
  assert.equal(failed.S.stopGeneration, 0);
  assert.equal(failed.kit.phase(), 'FAILED', 'the outcome flag stays');
  assert.equal(failed.cmd('p1', 'resume').error.code, 'NOT_STOPPED');
  assert.equal(failed.logOf('all-stop').length, 0);
  const done = makeFake();
  done.toR1(2);
  done.S.camp.phase = 'COMPLETE';
  assert.equal(done.cmd('p1', 'allStop').error.code, 'HAUNT_OVER');
  assert.equal(done.kit.phase(), 'COMPLETE');
  // a stopped-then-final state (hand-built) cannot resume into a finished run either
  const odd = makeFake();
  odd.toR1(2);
  odd.S.stopped = true;
  odd.S.camp.phase = 'FAILED';
  assert.equal(odd.kit.resume('p1').error.code, 'HAUNT_OVER');
});

test('A2/P2-4 resume runs thaw -> reconcile -> gated judge -> afterResume, and judges even when the haunt supplies NO afterResume hook', () => {
  const f = makeFake({ noAfterResume: true });
  f.toR1(3);
  f.calls.judged.length = 0; // entering R1 was itself judged (K-C)
  f.cmd('p1', 'allStop');
  f.kit.setConnected('p3', false);
  f.kit.expireSeats(['p3']);
  assert.deepEqual(f.calls.judged, [], 'stopped: roster changes are not judged');
  f.cmd('p1', 'resume');
  assert.deepEqual(f.calls.judged, ['R1'], 'the roster changed while frozen is judged on resume');
  const g = makeFake();
  g.toR1(3);
  g.cmd('p1', 'allStop');
  g.calls.order.length = 0;
  g.cmd('p1', 'resume');
  const seq = g.calls.order.filter((x) => ['thaw', 'roster', 'judge', 'afterResume'].includes(x));
  assert.deepEqual(seq, ['thaw', 'roster', 'judge', 'afterResume']);
});

test('P3 skipBreather is host-only and only inside a breather', () => {
  const f = makeFake();
  f.toR1(2);
  assert.equal(f.cmd('p1', 'skipBreather').error.code, 'WRONG_PHASE');
  f.cmd('p1', 'clear');
  assert.equal(f.cmd('p2', 'skipBreather').error.code, 'NOT_HOST');
  assert.deepEqual(f.cmd('p1', 'skipBreather'), { ok: true, phase: 'R2' });
  assert.equal(f.logOf('breather-ended')[0].reason, 'host-skip');
  assert.deepEqual(f.calls.phaseEnter, ['R1', 'R2']);
  assert.equal(f.S.breatherElapsed, 0);
});

// ------------------------------------------------------------ seats [S1..S5]
test('seats: join rules (first joiner hosts, duplicate / empty / full / after-begin refused, id and name normalised)', () => {
  const f = makeFake();
  assert.equal(f.kit.addPlayer({ id: ' a ', name: '  Ann ' }).playerId, 'a');
  assert.equal(f.S.host, 'a');
  assert.equal(f.S.players.get('a').name, 'Ann'); // newPlayer hook gets the normalised (trimmed) id and name
  assert.equal(f.S.players.has('a'), true);
  assert.equal(f.kit.addPlayer({ id: 'a' }).error.code, 'DUPLICATE_PLAYER');
  assert.equal(f.kit.addPlayer({ id: '  ' }).error.code, 'INVALID_PLAYER');
  assert.equal(f.kit.addPlayer(null).error.code, 'INVALID_PLAYER');
  for (let i = 1; i < K.MAX_PLAYERS; i += 1) assert.equal(f.kit.addPlayer({ id: `s${i}` }).ok, true);
  assert.equal(f.kit.addPlayer({ id: 'extra' }).error.code, 'FULL');
  f.cmd('a', 'begin');
  assert.equal(f.kit.addPlayer({ id: 'late' }).error.code, 'HAUNT_STARTED');
});

test('P2-6 a seat with NO newPlayer hook is fully initialised by the kit and can command; getState / hook types are validated at construction', () => {
  const f = makeFake({ bareSeats: true });
  f.join('p1', 'p2');
  const p = f.S.players.get('p1');
  assert.deepEqual(
    [p.connected, p.downed, p.goneMs, p.trackingState, p.trackingLostAtVt, p.trackingImmune],
    [true, false, 0, 'tracking', null, false],
  );
  assert.equal(f.cmd('p1', 'begin').ok, true, 'the default seat can command (not NOT_CONNECTED)');
  assert.equal(f.cmd('p2', 'noop').ok, true);
  if (LEGACY) assert.fail('construction validation is new');
  const base = { timers() {}, playStep() {}, runCommand() {}, judge() {} };
  assert.throws(() => createHauntKit({}), /getState/);
  assert.throws(() => createHauntKit({ getState: 'nope', hooks: base }), /getState/);
  assert.throws(() => createHauntKit({ getState: () => ({}), hooks: Object.assign({}, base, { checkProgress: 'x' }) }), /hooks\.checkProgress must be a function/);
  assert.throws(() => createHauntKit({ getState: () => ({}), hooks: Object.assign({}, base, { frobnicate() {} }) }), /unknown hook frobnicate/);
  assert.throws(() => createHauntKit({ getState: () => null, hooks: base }).phase(), /getState\(\) must return/);
});

test('hook surface: the merged hooks are rejected by name with their replacement (a removed hook never silently stops being called)', () => {
  if (LEGACY) assert.fail('hook validation is new');
  const base = { timers() {}, playStep() {}, runCommand() {}, judge() {} };
  const renamed = {
    onConnectedFlag: 'onConnectionChanged', onDisconnect: 'onConnectionChanged', onReconnect: 'onConnectionChanged',
    onReconnected: 'onConnectionSettled', syncRoster: 'onRosterReconciled', reconcile: 'onRosterReconciled',
    onSeatsRemoved: 'onRosterReconciled', afterHostSettled: 'onRosterReconciled',
  };
  for (const [old, now] of Object.entries(renamed)) {
    assert.throws(() => createHauntKit({ getState: () => ({}), hooks: Object.assign({}, base, { [old]() {} }) }), new RegExp(`${old} was removed; use hooks.${now}`));
  }
});

test('S1 a host drop FREEZES play (not a loss); only the host triggers it; pauseOnHostDisconnect:false opts out; host return resumes', () => {
  const f = makeFake();
  f.toR1(3);
  f.calls.judged.length = 0; // entering R1 was itself judged (K-C)
  f.kit.setConnected('p2', false);
  assert.equal(f.S.hostPaused, false, 'a non-host drop never pauses');
  assert.deepEqual(f.calls.judged, ['R1'], 'but the roster is re-judged');
  f.kit.setConnected('p2', true);
  f.calls.judged.length = 0;
  f.kit.setConnected('p1', false);
  assert.equal(f.S.hostPaused, true);
  assert.deepEqual(f.logOf('host-paused'), [{ t: 0, phase: 'R1', type: 'host-paused', playerId: 'p1' }]);
  assert.deepEqual(f.calls.judged, [], 'nothing is judged while frozen');
  f.kit.setConnected('p2', false); // another drop during the freeze: still frozen, still not judged
  assert.deepEqual(f.calls.judged, []);
  f.kit.setConnected('p1', true);
  assert.equal(f.S.hostPaused, false);
  assert.equal(f.logOf('host-resumed').length, 1);
  assert.deepEqual(f.calls.judged, ['R1'], 'the roster is judged once the freeze lifts');
  const g = makeFake({ pauseOnHostDisconnect: false });
  g.toR1(2);
  g.kit.setConnected('p1', false);
  assert.equal(g.S.hostPaused, false);
  const lobby = makeFake();
  lobby.join('p1', 'p2');
  lobby.kit.setConnected('p1', false);
  assert.equal(lobby.S.hostPaused, false, 'no campaign yet: nothing to freeze');
  assert.equal(lobby.kit.setConnected('ghost', false).error.code, 'UNKNOWN_PLAYER');
});

test('hook surface: onConnectionChanged gets {playerId, connected, wasHost, hostDrop, phase}; onConnectionSettled runs AFTER the judgement', () => {
  const f = makeFake();
  f.toR1(3);
  f.calls.conn.length = 0;
  f.calls.order.length = 0;
  f.kit.setConnected('p2', false);
  f.kit.setConnected('p1', false); // host drop
  f.kit.setConnected('p1', true);
  const pick = ({ playerId, connected, wasHost, hostDrop, phase }) => ({ playerId, connected, wasHost, hostDrop, phase });
  assert.deepEqual(f.calls.conn.map(pick), [
    { playerId: 'p2', connected: false, wasHost: false, hostDrop: false, phase: 'R1' },
    { playerId: 'p1', connected: false, wasHost: true, hostDrop: true, phase: 'R1' },
    { playerId: 'p1', connected: true, wasHost: true, hostDrop: false, phase: 'R1' },
  ]);
  const first = f.calls.order.slice(0, f.calls.order.indexOf('settled') + 1);
  assert.deepEqual(first.filter((x) => x !== 'validate' && x !== 'progress'), ['conn', 'roster', 'judge', 'settled']);
});

test('K-I setConnected is idempotent: a repeated disconnect/connect changes nothing (no logs, no cancelled holds, no hooks)', () => {
  const f = makeFake();
  f.toR1(3);
  f.cmd('p1', 'hold'); // the host holds something
  f.kit.setConnected('p1', false); // host drop: the freeze keeps the hold
  assert.equal(f.S.holds.has('p1'), true);
  const snap = canon({ log: f.S.log, holds: Array.from(f.S.holds.values()), host: f.S.hostPaused });
  const hooksBefore = [f.calls.conn.length, f.calls.cancelPlayer.length, f.calls.roster.length];
  const r = f.kit.setConnected('p1', false);
  assert.deepEqual(r, { ok: true, playerId: 'p1', connected: false });
  assert.equal(canon({ log: f.S.log, holds: Array.from(f.S.holds.values()), host: f.S.hostPaused }), snap);
  assert.equal(f.S.holds.has('p1'), true, 'the host-held channel survived the repeated disconnect');
  assert.deepEqual([f.calls.conn.length, f.calls.cancelPlayer.length, f.calls.roster.length], hooksBefore);
  // a repeated connect on a connected seat does not reset its tracking state either
  f.kit.setConnected('p1', true);
  f.S.players.get('p2').trackingState = 'limited';
  const n = f.S.log.length;
  assert.equal(f.kit.setConnected('p2', true).ok, true);
  assert.equal(f.S.players.get('p2').trackingState, 'limited');
  assert.equal(f.S.log.length, n);
});

test('S1 reconnect resets the per-seat transient fields', () => {
  const f = makeFake();
  f.toR1(2);
  const p = f.S.players.get('p2');
  f.kit.setConnected('p2', false);
  f.kit.advanceTo(5000);
  assert.equal(p.goneMs, 5000);
  p.trackingState = 'lost'; p.trackingLostAtVt = 3; p.trackingImmune = true;
  f.kit.setConnected('p2', true);
  assert.deepEqual([p.goneMs, p.trackingState, p.trackingLostAtVt, p.trackingImmune], [0, 'tracking', null, false]);
  assert.deepEqual(f.logOf('disconnected').concat(f.logOf('reconnected')).map((e) => e.type), ['disconnected', 'reconnected']);
});

test('S2 reconnect grace: a dropped seat is living for < 60s of virtual time and that boundary is a scheduled deadline', () => {
  const f = makeFake();
  f.toR1(2);
  f.kit.setConnected('p2', false);
  const p = f.S.players.get('p2');
  assert.equal(K.DISCONNECT_GRACE_MS, 60000);
  f.kit.advanceTo(59999);
  assert.equal(f.kit.seatLive(p), true);
  assert.equal(f.kit.livingSeats().length, 2);
  f.kit.advanceTo(60000);
  assert.equal(f.kit.seatLive(p), false);
  assert.equal(f.kit.livingSeats().length, 1);
  assert.equal(f.kit.upPlayers().length, 1);
  // the boundary is a step edge: the clock stops exactly at it
  const g = makeFake();
  g.toR1(2);
  g.kit.setConnected('p2', false);
  g.kit.advanceTo(200000);
  assert.ok(g.calls.steps.includes(60000), 'a step ends exactly at the grace boundary');
  // a downed seat is never living, connected or not
  const d = { downed: true, connected: true, goneMs: 0 };
  assert.equal(g.kit.seatLive(d), false);
});

test('S3/S4 expireSeats is a BATCH: order, duplicates and junk ids never change the result; one promotion; one reconcile; one judgement', () => {
  const variants = [['p1', 'p2', 'p3'], ['p3', 'p2', 'p1'], ['p2', 'p1', 'p3', 'p1', 'p3'], ['ghost', 'p1', 'p2', 'p3', 'p1']];
  const outs = variants.map((ids) => {
    const f = makeFake();
    f.toR1(4); // p4 stays connected and becomes host
    for (const id of ['p1', 'p2', 'p3']) f.kit.setConnected(id, false);
    f.S.hostPaused = false;
    f.calls.judged.length = 0;
    f.calls.roster.length = 0;
    f.calls.order.length = 0;
    const r = f.kit.expireSeats(ids);
    assert.deepEqual(r, { ok: true, expired: true, promotedHost: 'p4', hostResumed: false, previousHost: 'p1' });
    assert.deepEqual(f.calls.judged, ['R1'], 'judged ONCE against the final roster');
    assert.equal(f.calls.roster.length, 1, 'reconciled ONCE, after the promotion');
    assert.equal(f.calls.roster[0].reason, 'seats-removed');
    assert.deepEqual(f.calls.roster[0].removed, ['p1', 'p2', 'p3']);
    assert.equal(f.calls.roster[0].promotedHost, 'p4');
    assert.equal(f.logOf('host-promoted').length, 1);
    assert.deepEqual([...f.S.players.keys()], ['p4']);
    assert.equal(f.S.camp.hostActorId, 'p4');
    assert.deepEqual(f.calls.releases, ['p1', 'p2', 'p3'], 'seats are released in canonical (sorted) order');
    return canon({ log: f.S.log, host: f.S.host, releases: f.calls.releases });
  });
  assert.equal(new Set(outs).size, 1, 'identical state however the ids were ordered');
});

test('P2-7 a batch expiry has NO intermediate judgement: judge is suppressed inside the batch even when a hook asks for it, then one final gated judgement', () => {
  const f = makeFake({ judgeOnHoldCancel: true });
  f.toR1(4);
  for (const id of ['p1', 'p2', 'p3']) f.kit.setConnected(id, false);
  f.S.hostPaused = false;
  for (const id of ['p2', 'p3']) f.S.holds.set(id, { id: `hold-x${id}`, kind: 'plain', playerId: id, itemId: null, typeId: null, nodeId: 'n1', startedAt: 0, completeAt: 99999, leaseExpiresAt: 99999, holdAcknowledgedAt: 0, stopGeneration: 0 });
  f.calls.judged.length = 0;
  f.calls.judgeRoster.length = 0;
  f.kit.expireSeats(['p3', 'p2']);
  assert.deepEqual(f.calls.judged, ['R1'], 'exactly one judgement');
  assert.deepEqual(f.calls.judgeRoster, [2], 'against the FINAL roster (p1, p4), never an intermediate one');
});

test('S4/S5 expireSeats return contract and host promotion rules', () => {
  // nothing expired: only connected seats / unknown ids
  const a = makeFake();
  a.toR1(2);
  assert.deepEqual(a.kit.expireSeats(['p1', 'p2', 'ghost']), { ok: false, expired: false });
  assert.deepEqual(a.kit.expireSeats('nope'), { ok: false, expired: false });
  assert.deepEqual(a.kit.expireSeats(undefined), { ok: false, expired: false });
  assert.equal(a.S.players.size, 2);
  // a non-host seat expires: no promotion fields
  const b = makeFake();
  b.toR1(3);
  b.kit.setConnected('p3', false);
  assert.deepEqual(b.kit.expireSeats(['p3']), { ok: true, expired: true, promotedHost: null, hostResumed: false });
  assert.equal(b.S.host, 'p1');
  assert.equal('previousHost' in b.kit.expireSeats([]), false);
  // the paused host expires and a connected seat takes over: the pause lifts (hostResumed)
  const c = makeFake();
  c.toR1(3);
  c.kit.setConnected('p1', false);
  assert.equal(c.S.hostPaused, true);
  assert.deepEqual(c.kit.expireSeats(['p1']), { ok: true, expired: true, promotedHost: 'p2', hostResumed: true, previousHost: 'p1' });
  assert.equal(c.S.hostPaused, false);
  assert.deepEqual(c.logOf('host-promoted').map((e) => [e.previousHost, e.newHost, e.reason]), [['p1', 'p2', 'host-seat-expired']]);
  const e = makeFake();
  e.toR1(2);
  e.kit.setConnected('p2', false);
  e.kit.setConnected('p1', false);
  e.S.hostPaused = false; // as if pause were off
  e.calls.cancelAll.length = 0;
  e.calls.judged.length = 0;
  e.kit.expireSeats(['p1', 'p2']);
  // the whole roster is gone: no promotion, host cleared, channels cancelled 'host-expired'
  assert.equal(e.S.host, null);
  assert.deepEqual(e.calls.cancelAll, ['host-expired']);
  assert.deepEqual(e.logOf('host-expired'), [{ t: 0, phase: 'R1', type: 'host-expired', previousHost: 'p1' }]);
  assert.deepEqual(e.calls.judged, [], 'an empty roster is never judged');
});

test('S5/P2-9 a disconnected successor keeps the match paused and ALWAYS cancels channels (host-disconnected), also when it was already paused', () => {
  const f = makeFake();
  f.toR1(2);
  f.kit.setConnected('p2', false);
  f.S.hostPaused = false;
  f.kit.setConnected('p1', false);
  f.S.hostPaused = false; // host dropped with pause not yet engaged (e.g. restored state)
  f.calls.cancelAll.length = 0;
  const r = f.kit.expireSeats(['p1']);
  assert.deepEqual(r, { ok: true, expired: true, promotedHost: 'p2', hostResumed: false, previousHost: 'p1' });
  assert.equal(f.S.hostPaused, true);
  assert.deepEqual(f.calls.cancelAll, ['host-disconnected']);
  // already paused (the host's drop froze play): the channels that survived the freeze are cancelled by the promotion
  const d = makeFake();
  d.toR1(3);
  d.kit.setConnected('p2', false);
  d.kit.setConnected('p3', false);
  d.kit.setConnected('p1', false);
  assert.equal(d.S.hostPaused, true);
  d.S.holds.set('p2', { id: 'hold-9', kind: 'plain', playerId: 'p2', itemId: null, typeId: null, nodeId: 'n1', startedAt: 0, completeAt: 9999, leaseExpiresAt: 9999, holdAcknowledgedAt: 0, stopGeneration: 0 });
  d.calls.cancelAll.length = 0;
  const r2 = d.kit.expireSeats(['p1']);
  assert.deepEqual(r2, { ok: true, expired: true, promotedHost: 'p2', hostResumed: false, previousHost: 'p1' });
  assert.equal(d.S.hostPaused, true);
  assert.deepEqual(d.calls.cancelAll, ['host-disconnected'], 'cleanup is not skipped just because the match was already paused');
  assert.equal(d.S.holds.size, 0);
  assert.deepEqual(d.logOf('hold-cancelled').map((x) => x.reason), ['host-disconnected']);
});

test('expireSeats advances the clock first and a seat that is still connected is never removed', () => {
  const f = makeFake();
  f.toR1(2);
  f.kit.setConnected('p2', false);
  const r = f.kit.expireSeats(['p2'], 61000.7);
  assert.equal(r.ok, true);
  assert.equal(f.S.vt, 61000);
  assert.equal(f.S.players.has('p2'), false);
});

// ------------------------------------------------------------ judgement [J1/J2]
test('J1 nothing is judged while hostPaused, stopped, outside play, or empty; J2 judge() is the single door', () => {
  const lobby = makeFake();
  lobby.join('p1', 'p2');
  lobby.kit.judge();
  assert.deepEqual(lobby.calls.judged, [], 'LOBBY');
  const f = makeFake();
  f.toR1(2);
  f.calls.judged.length = 0;
  f.kit.judge();
  assert.deepEqual(f.calls.judged, ['R1']);
  f.S.hostPaused = true; f.kit.judge();
  f.S.hostPaused = false; f.S.stopped = true; f.kit.judge();
  f.S.stopped = false;
  assert.deepEqual(f.calls.judged, ['R1'], 'frozen sessions are not judged');
  const players = new Map(f.S.players);
  f.S.players.clear(); f.kit.judge();
  assert.deepEqual(f.calls.judged, ['R1'], 'empty roster');
  f.S.players = players;
  f.cmd('p1', 'clear');
  f.kit.judge();
  assert.deepEqual(f.calls.judged, ['R1'], 'breathers are not judged');
});

test('J1 deferJudge holds judgement back (a hit mid-resolution) and the hook is the only caller of judge', () => {
  let defer = true;
  let judged = 0;
  const S = { players: new Map([['p1', { id: 'p1' }]]), stopped: false, hostPaused: false, camp: { phase: 'R2' }, preStopCamp: null, log: [], vt: 0 };
  const kit = createHauntKit({ getState: () => S, hooks: { timers() {}, playStep() {}, runCommand() {}, judge: () => { judged += 1; }, deferJudge: () => defer } });
  kit.judge();
  assert.equal(judged, 0);
  defer = false;
  kit.judge();
  assert.equal(judged, 1);
  S.camp = { phase: 'BREATHER_1' };
  kit.judge();
  assert.equal(judged, 1, 'breathers are not judged');
});

test('required hooks are enforced at construction', () => {
  for (const name of ['timers', 'playStep', 'runCommand', 'judge']) {
    const hooks = { timers() {}, playStep() {}, runCommand() {}, judge() {} };
    delete hooks[name];
    assert.throws(() => createHauntKit({ getState: () => ({}), hooks }), new RegExp(`hooks.${name} is required`));
  }
});

// ------------------------------------------------------------ logs / snapshots / checkpoints [K1..K4]
test('K3 public and private logs are separate; recent log never reads the private one', () => {
  const f = makeFake();
  f.toR1();
  f.kit.plog('secret', { who: 'p2' });
  f.kit.log('public', { x: 1 });
  assert.deepEqual(f.kit.getPrivateLog().map((e) => e.type), ['secret']);
  assert.equal(f.kit.getLog().some((e) => e.type === 'secret'), false);
  assert.equal(f.kit.getRecentLog(5).some((e) => e.type === 'secret'), false);
  assert.equal(JSON.stringify(f.kit.getRecentLog(1000)).includes('secret'), false);
  assert.deepEqual(f.kit.getRecentLog(0), []);
  assert.deepEqual(f.kit.getRecentLog(-3), []);
  assert.deepEqual(f.kit.getRecentLog('x'), []);
  assert.equal(f.kit.getRecentLog(1).length, 1);
  assert.equal(f.kit.getRecentLog().length <= 12, true);
  const copy = f.kit.getLog();
  copy.push({ type: 'tamper' });
  assert.equal(f.kit.getLog().some((e) => e.type === 'tamper'), false, 'getters return copies');
  assert.deepEqual(Object.keys(f.logOf('public')[0]), ['t', 'phase', 'type', 'x']);
  assert.equal(f.kit.getPrivateLog()[0].phase, 'R1');
});

test('K4 stopView / holdView expose only public hold and stop facts; holdView keeps a fixed key order', () => {
  const f = makeFake();
  f.toR1();
  assert.deepEqual(f.kit.stopView(), { stopped: false, generation: 0, stoppedAt: null, stoppedBy: null });
  f.cmd('p1', 'hold');
  f.kit.advanceTo(400);
  const ch = f.S.holds.get('p1');
  assert.deepEqual(Object.keys(f.kit.holdView(ch)), ['id', 'kind', 'itemId', 'nodeId', 'startedAt', 'completeAt', 'leaseExpiresAt', 'remainingMs']);
  assert.deepEqual(Object.keys(f.kit.holdView(ch, true)), ['id', 'kind', 'playerId', 'itemId', 'nodeId', 'startedAt', 'completeAt', 'leaseExpiresAt', 'remainingMs']);
  assert.equal(f.kit.holdView(ch).remainingMs, 4600);
  assert.equal('stopGeneration' in f.kit.holdView(ch, true), false);
  assert.equal(f.kit.isPlay(), true);
  f.cmd('p1', 'allStop');
  assert.equal(f.kit.isPlay(), false);
  assert.deepEqual(f.kit.stopView(), { stopped: true, generation: 1, stoppedAt: 400, stoppedBy: 'p1' });
});

test('K1/K2 checkpoint core round-trips every field the kit owns (incl. the replay table) and heals missing tracking fields', () => {
  const f = makeFake();
  f.toR1(3);
  f.cmd('p2', 'hold');
  f.kit.advanceTo(700);
  f.kit.plog('p', { a: 1 });
  f.kit.setConnected('p3', false);
  f.cmd('p1', 'bump');
  const cp = clone(f.kit.checkpointCore());
  const g = makeFake();
  g.kit.restoreCore(clone(cp), {});
  assert.deepEqual(canon(g.kit.checkpointCore()), canon(cp));
  const dflt = makeFake();
  dflt.kit.restoreCore(clone(cp), { extra: 7, name: 'x' });
  assert.equal(dflt.S.players.get('p1').extra, 7, 'haunt defaults fill fields an old checkpoint lacks');
  assert.equal(dflt.S.players.get('p1').name, 'p1', 'but never override saved fields');
  assert.equal(g.kit.phase(), 'R1');
  assert.equal(g.S.holds.get('p2').id, 'hold-1');
  assert.equal(g.S.holdN, 1);
  // the replay table survives: the same command id is a replay, not a re-run
  const again = g.kit.dispatch('p1', { type: 'bump', commandId: 'c' + (f.n), stopGeneration: 0 });
  assert.equal(again.replayed, true);
  // an old checkpoint without tracking fields is healed
  const old = clone(cp);
  for (const p of old.players) { delete p.trackingState; delete p.trackingLostAtVt; delete p.trackingImmune; }
  delete old.trackingImmunityDelayMs;
  delete old.holds;
  delete old.seen;
  const h = makeFake();
  h.kit.restoreCore(old, {});
  for (const p of h.S.players.values()) assert.deepEqual([p.trackingState, p.trackingLostAtVt, p.trackingImmune], ['tracking', null, false]);
  assert.equal(h.S.holds.size, 0);
  assert.equal(h.S.seen.size, 0);
  // a stopped checkpoint keeps both campaigns
  f.cmd('p1', 'allStop');
  const stopped = clone(f.kit.checkpointCore());
  const s = makeFake();
  s.kit.restoreCore(clone(stopped), {});
  assert.equal(s.kit.phase(), 'STOPPED');
  assert.equal(s.kit.activeLogicalPhase(), 'R1');
  assert.equal(s.S.stopGeneration, 1);
});

test('P2-10 checkpointCore returns an independent deep clone: later steps never change a captured checkpoint, nor does editing it change the live state', () => {
  const f = makeFake();
  f.toR1(2);
  f.cmd('p1', 'hold');
  const cp = f.kit.checkpointCore();
  assert.equal(cp.holds[0].leaseExpiresAt, 1500);
  f.kit.advanceTo(500);
  assert.equal(f.cmd('p1', 'holdAck').ok, true);
  assert.equal(f.S.holds.get('p1').leaseExpiresAt, 2000);
  assert.equal(cp.holds[0].leaseExpiresAt, 1500, 'the captured lease did not move');
  assert.equal(cp.vt, 0);
  assert.equal(cp.log.length < f.S.log.length || cp.log.length === f.S.log.length, true);
  cp.players[0].connected = false;
  cp.holds[0].leaseExpiresAt = 1;
  cp.camp.phase = 'TAMPERED';
  cp.log.push({ type: 'tamper' });
  assert.equal(f.S.players.get('p1').connected, true);
  assert.equal(f.S.holds.get('p1').leaseExpiresAt, 2000);
  assert.equal(f.kit.phase(), 'R1');
  assert.equal(f.S.log.some((e) => e.type === 'tamper'), false);
  for (const key of ['camp', 'players', 'holds', 'log', 'privateLog', 'seen']) {
    assert.notEqual(f.kit.checkpointCore()[key], f.kit.checkpointCore()[key], key);
  }
});

test('P2-3 restored seats never share mutable defaults: each seat gets its OWN fresh copy (object or factory form)', () => {
  const f = makeFake();
  f.toR1(2);
  const cp = clone(f.kit.checkpointCore());
  for (const p of cp.players) delete p.items; // an older checkpoint without the field
  for (const defaults of [{ items: [], bag: { n: 0 } }, () => ({ items: [], bag: { n: 0 } })]) {
    const g = makeFake();
    g.kit.restoreCore(clone(cp), defaults);
    const [a, b] = [g.S.players.get('p1'), g.S.players.get('p2')];
    assert.notEqual(a.items, b.items);
    a.items.push('brick');
    a.bag.n += 1;
    assert.deepEqual(b.items, [], 'P1 buys a Brick; P2 does not get it');
    assert.equal(b.bag.n, 0);
  }
});

test('K-7 stable key order: restore keeps the saved seat key order and sorted player ids, so one round trip never changes the checkpoint bytes', () => {
  const f = makeFake();
  f.join('p3', 'p1', 'p2');
  for (const id of ['p1', 'p2', 'p3']) f.S.players.get(id).extra = id; // an extra haunt field AFTER the kit fields
  f.cmd('p3', 'begin');
  f.cmd('p3', 'start');
  const first = f.kit.checkpointCore();
  const g = makeFake();
  g.kit.restoreCore(clone(first), { extra: 'default', zed: 1 });
  const second = g.kit.checkpointCore();
  assert.deepEqual(second.players.map((p) => p.id), ['p1', 'p2', 'p3']);
  assert.deepEqual(Object.keys(second.players[0]), Object.keys(first.players[0].zed === undefined ? first.players[0] : first.players[0]).concat(['zed']));
  second.players.forEach((p) => delete p.zed);
  assert.equal(JSON.stringify(second.players), JSON.stringify(first.players));
  const third = makeFake();
  third.kit.restoreCore(clone(second), {});
  assert.equal(JSON.stringify(third.kit.checkpointCore()), JSON.stringify(second));
  assert.deepEqual([...g.S.players.keys()], ['p1', 'p2', 'p3']);
});

test('K-D restore rebases the real clock: restoreCore(cp, defaults, realNow) keeps every virtual deadline and does NOT simulate the downtime', () => {
  const f = makeFake({ tickEvery: 700 });
  f.toR1(2);
  f.cmd('p1', 'hold', { ms: 100000 });
  f.kit.advanceTo(1000);
  const cp = clone(f.kit.checkpointCore());
  // same-timeline restore is bit-identical and keeps simulating real time normally
  const same = makeFake({ tickEvery: 700 });
  same.kit.restoreCore(clone(cp), {});
  same.kit.advanceTo(1400);
  f.kit.advanceTo(1400);
  assert.equal(same.S.vt, f.S.vt);
  // a restore long after: the downtime is not simulated
  const later = makeFake({ tickEvery: 700 });
  later.kit.restoreCore(clone(cp), {}, cp.lastReal + 90000);
  assert.equal(later.S.lastReal, cp.lastReal + 90000);
  assert.equal(later.S.real, cp.lastReal + 90000);
  assert.equal(later.S.vt, cp.vt);
  later.kit.advanceTo(cp.lastReal + 90000 + 100);
  assert.equal(later.S.vt, cp.vt + 100, 'only the 100 ms AFTER the restore were simulated');
  assert.equal(later.S.holds.has('p1'), true, 'the hold did not expire during the downtime');
  // and a restore onto a LOWER clock (the host rebooted: monotonic time restarted) works the same
  const earlier = makeFake({ tickEvery: 700 });
  earlier.kit.restoreCore(clone(cp), {}, 5);
  earlier.kit.advanceTo(105);
  assert.equal(earlier.S.vt, cp.vt + 100);
  // a continuing run resumes the SAME virtual schedule: ticks are not skipped or doubled
  const control = makeFake({ tickEvery: 700 });
  control.kit.restoreCore(clone(cp), {});
  control.kit.advanceTo(cp.lastReal + 100);
  assert.equal(control.S.vt, later.S.vt);
});

// ------------------------------------------------------------ roster / lobby / pipeline
test('K-A seat-state mutators run the post-change pipeline AT ONCE: setTrackingState / down / revive validate + judge immediately', () => {
  const f = makeFake({ tickEvery: 5000 });
  f.toR1(3);
  f.cmd('p2', 'hold');
  f.calls.judged.length = 0;
  const v0 = f.calls.validate;
  const r = f.kit.setTrackingState('p2', 'lost');
  assert.deepEqual(r, { ok: true, state: 'lost', trackingImmune: false });
  assert.equal(f.S.holds.has('p2'), false, 'the seat\'s own channels are cancelled at once');
  assert.equal(f.logOf('hold-cancelled')[0].reason, 'tracking-lost');
  assert.equal(f.calls.validate, v0 + 1);
  assert.deepEqual(f.calls.judged, ['R1'], 'judged immediately, not at the next command or tick');
  assert.equal(f.S.players.get('p2').trackingLostAtVt, 0);
  // lose AND regain tracking at the same timestamp: both transitions are processed, in order
  f.kit.setTrackingState('p3', 'lost');
  f.kit.setTrackingState('p3', 'tracking');
  assert.equal(f.calls.judged.length, 3);
  assert.equal(f.S.players.get('p3').trackingLostAtVt, null);
  assert.equal(f.kit.setTrackingState('p3', 'bogus').error.code, 'INVALID_TRACKING_STATE');
  assert.equal(f.kit.setTrackingState('ghost', 'lost').error.code, 'UNKNOWN_PLAYER');
  // down / revive
  f.cmd('p3', 'hold');
  f.calls.judged.length = 0;
  assert.equal(f.kit.down('p3', { source: 'brute' }), true);
  assert.equal(f.S.players.get('p3').downed, true);
  assert.equal(f.S.holds.has('p3'), false);
  assert.deepEqual(f.calls.judged, ['R1']);
  assert.equal(f.kit.down('p3'), false, 'already down: idempotent');
  assert.equal(f.kit.revive('p3'), true);
  assert.equal(f.kit.revive('p3'), false);
  assert.deepEqual(f.calls.judged, ['R1', 'R1']);
  // a group of changes through batch() runs the pipeline ONCE
  f.calls.judged.length = 0;
  f.kit.batch(() => { f.kit.down('p1'); f.kit.down('p3'); });
  assert.deepEqual(f.calls.judged, ['R1']);
});

test('K-A the trackingState command goes through the same pipeline (no judge is missed between ticks)', () => {
  const f = makeFake();
  f.toR1(2);
  f.calls.judged.length = 0;
  f.cmd('p2', 'trackingState', { state: 'lost' });
  assert.equal(f.calls.judged.length >= 1, true);
  assert.equal(f.S.players.get('p2').trackingState, 'lost');
});

test('K-B non-host interruptions during a host freeze are RECORDED at once and settled exactly once on thaw; an uninterrupted hold survives', () => {
  const f = makeFake();
  f.toR1(3); // p1 host, p2 striker-ish, p3 holds a channel nobody interrupted
  f.cmd('p3', 'hold');
  f.kit.setConnected('p1', false); // host drop: freeze
  f.kit.setConnected('p2', false); // a non-host drops DURING the freeze ...
  f.kit.setConnected('p2', true); // ... and comes straight back
  assert.deepEqual(f.S.kit.interrupted, ['p2'], 'recorded at once');
  assert.equal(f.calls.validateCtx.filter((c) => c.interrupted.length).length, 0, 'but not settled while frozen');
  f.calls.validateCtx.length = 0;
  f.calls.roster.length = 0;
  f.kit.setConnected('p1', true); // host returns
  assert.deepEqual(f.calls.validateCtx.map((c) => c.interrupted), [['p2']], 'settled once, on thaw');
  assert.deepEqual(f.calls.roster.map((c) => c.interrupted), [['p2']]);
  assert.deepEqual(f.S.kit.interrupted, []);
  assert.equal(f.S.holds.has('p3'), true, 'the uninterrupted hold survives');
  f.kit.advanceTo(10);
  f.cmd('p1', 'noop');
  assert.equal(f.calls.validateCtx.filter((c) => c.interrupted.length).length, 1, 'never delivered a second time');
  // a tracking loss and a down during the freeze are recorded too; promotion thaws as well
  const g = makeFake();
  g.toR1(4);
  g.kit.setConnected('p1', false);
  g.kit.setTrackingState('p2', 'limited');
  g.kit.down('p3');
  assert.deepEqual(g.S.kit.interrupted, ['p2', 'p3']);
  g.kit.setConnected('p1', false);
  g.calls.validateCtx.length = 0;
  g.kit.expireSeats(['p1']);
  assert.deepEqual(g.calls.validateCtx.map((c) => c.interrupted), [['p2', 'p3']]);
  // the interruption record survives a checkpoint round trip
  const h = makeFake();
  h.toR1(3);
  h.kit.setConnected('p1', false);
  h.kit.setConnected('p2', false);
  const cp = clone(h.kit.checkpointCore());
  const r = makeFake();
  r.kit.restoreCore(cp, {});
  assert.deepEqual(r.S.kit.interrupted, ['p2']);
});

test('K-C a play phase ENTRY regroups, runs onPhaseEnter, reconciles and judges: roster loss during a breather is judged on entry, not at the next private timer', () => {
  // paired trace: identical public history, two different PRIVATE schedules (nonce 14 vs 122). The failure time must not depend on them.
  const run = (privateEvery) => {
    const f = makeFake({ privateEvery, minRoster: 2, homeNode: 'hall' });
    f.toBreather(3);
    f.cmd('p1', 'noop');
    f.kit.setConnected('p3', false);
    f.kit.expireSeats(['p3']);
    f.kit.setConnected('p2', false);
    f.kit.expireSeats(['p2']); // roster 1 < minRoster 2 during the breather
    f.kit.advanceTo(f.S.real + K.BREATHER_MS + 400000);
    return { failedAt: f.S.failedAt, publicLog: f.S.log.filter((e) => e.type !== 'clock-jump-clamped').map((e) => [e.t, e.type]), phase: f.kit.phase() };
  };
  const a = run(11017);
  const b = run(16302);
  assert.equal(a.failedAt, 0, 'judged at R2 entry (virtual 0)');
  assert.equal(b.failedAt, 0);
  assert.deepEqual(a.publicLog, b.publicLog, 'identical public history regardless of the private schedule');
  // entry order: regroup -> onPhaseEnter -> reconcile -> judge
  const f = makeFake({ homeNode: 'hall' });
  f.toBreather(2);
  f.S.players.get('p1').nodeId = 'far';
  f.S.players.get('p2').nodeId = 'far';
  f.calls.order.length = 0;
  f.calls.enterNodes.length = 0;
  f.cmd('p1', 'skipBreather');
  assert.deepEqual(f.calls.enterNodes, ['hall,hall'], 'seats were regrouped BEFORE the haunt\'s setup hook');
  const ord = f.calls.order.filter((x) => x.startsWith('enter') || x === 'roster' || x === 'judge');
  assert.deepEqual(ord.slice(0, 3), ['enter:R2', 'roster', 'judge']);
});

test('K-C the grace cutoff is an event deadline and roster results never depend on how time is sliced (property test, seat expiry included)', () => {
  const N = Number(process.env.HAUNT_KIT_EQUIV_N) || 40;
  const lcg = (seed) => { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 0x100000000; }; };
  for (let seed = 1; seed <= N; seed += 1) {
    const rnd = lcg(seed);
    const events = [];
    let t = 0;
    for (let i = 0; i < 12; i += 1) {
      t += Math.floor(rnd() * 30000);
      const pid = `p${1 + Math.floor(rnd() * 4)}`;
      const kind = ['drop', 'return', 'expire', 'hold', 'track', 'down'][Math.floor(rnd() * 6)];
      events.push({ at: t, pid, kind });
    }
    const end = t + 120000;
    const play = (chunk) => {
      const f = makeFake({ tickEvery: 900, minRoster: 2, clearWhenSize: 1, privateEvery: 4100 });
      f.toR1(4);
      let cursor = 0;
      const to = (x) => {
        if (chunk) while (cursor + chunk < x) { cursor += chunk + Math.floor(rnd() * chunk); if (cursor < x) f.kit.advanceTo(cursor); }
        f.kit.advanceTo(x);
        cursor = Math.max(cursor, x);
      };
      for (const e of events) {
        to(e.at);
        if (!f.S.players.has(e.pid)) continue;
        if (e.kind === 'drop') f.kit.setConnected(e.pid, false);
        else if (e.kind === 'return') f.kit.setConnected(e.pid, true);
        else if (e.kind === 'expire') f.kit.expireSeats([e.pid]);
        else if (e.kind === 'hold' && f.S.players.get(e.pid).connected) f.cmd(e.pid, 'hold', { ms: 20000 });
        else if (e.kind === 'track') f.kit.setTrackingState(e.pid, f.S.players.get(e.pid).trackingState === 'lost' ? 'tracking' : 'lost');
        else if (e.kind === 'down') f.kit.down(e.pid);
      }
      to(end);
      return canon({
        vt: f.S.vt, phase: f.kit.phase(), failedAt: f.S.failedAt, host: f.S.host, paused: f.S.hostPaused,
        players: f.kit.playersSorted().map((p) => [p.id, p.connected, p.downed, p.goneMs, p.trackingState]),
        log: f.S.log.filter((e) => e.type !== 'clock-jump-clamped'), holds: Array.from(f.S.holds.values()),
      });
    };
    const whole = play(0);
    assert.equal(play(333), whole, `seed ${seed}: chunked (333) != whole`);
    assert.equal(play(5000), whole, `seed ${seed}: chunked (5000) != whole`);
  }
});

test('K-F an empty roster freezes ALL gameplay scheduling: no virtual time, no breather time, lastReal still advances', () => {
  const f = makeFake({ tickEvery: 500 });
  f.toR1(2);
  f.kit.setConnected('p2', false);
  f.kit.setConnected('p1', false);
  f.S.hostPaused = false;
  f.kit.expireSeats(['p1', 'p2']);
  assert.equal(f.S.players.size, 0);
  const vt = f.S.vt;
  const ticks = f.S.ticks || 0;
  const steps = f.calls.steps.length;
  f.kit.advanceTo(f.S.lastReal + 100000);
  assert.equal(f.S.vt, vt);
  assert.equal(f.S.ticks || 0, ticks, 'no tick, spawn, refill or cast with zero seats');
  assert.equal(f.calls.steps.length, steps);
  assert.equal(f.S.lastReal, 100000);
  const g = makeFake();
  g.toBreather(2);
  for (const id of ['p1', 'p2']) g.kit.setConnected(id, false);
  g.S.hostPaused = false;
  g.kit.expireSeats(['p1', 'p2']);
  g.kit.advanceTo(g.S.lastReal + K.BREATHER_MS * 2);
  assert.equal(g.S.breatherElapsed, 0, 'the breather clock does not run for an empty room either');
  assert.equal(g.kit.phase(), 'BREATHER_1');
});

test('K-G seat expiry in PREP REBUILDS the lobby (fresh nonce, cleared replay, generation kept+1, stop latch reconciled), also while STOPPED and with an empty roster', () => {
  const setup = () => {
    const f = makeFake({ rebuild: true });
    f.join('p1', 'p2');
    f.cmd('p1', 'begin');
    assert.equal(f.kit.phase(), 'PREP');
    return f;
  };
  // running PREP
  let f = setup();
  const nonce0 = f.S.opts.matchNonce;
  f.kit.setConnected('p2', false);
  let r = f.kit.expireSeats(['p2']);
  assert.equal(r.ok, true);
  assert.equal(r.lobbyReset, true);
  assert.equal(f.kit.phase(), 'LOBBY');
  assert.notEqual(f.S.opts.matchNonce, nonce0, 'fresh nonce');
  assert.equal(f.S.seen.size, 0, 'cleared replay cache');
  assert.equal(f.S.stopGeneration, 1, 'generation bumped: a delayed command from the old lobby is stale');
  assert.deepEqual([...f.S.players.keys()], ['p1']);
  assert.equal(f.S.host, 'p1');
  assert.equal(f.logOf('lobby-reset')[0].reason, 'prep-seat-expired');
  assert.equal(f.kit.addPlayer({ id: 'p9' }).ok, true, 'the lobby is joinable again');
  assert.equal(f.kit.dispatch('p1', { type: 'bump', commandId: 'late', stopGeneration: 0 }).error.code, 'STALE_GENERATION');
  // STOPPED PREP: must use the logical phase
  f = setup();
  f.cmd('p1', 'allStop');
  assert.equal(f.kit.phase(), 'STOPPED');
  f.kit.setConnected('p2', false);
  r = f.kit.expireSeats(['p2']);
  assert.equal(r.lobbyReset, true);
  assert.equal(f.S.stopped, false, 'the stop latch was reconciled by the rebuild');
  assert.equal(f.kit.phase(), 'LOBBY');
  assert.equal(f.S.opts.matchNonce === nonce0, false);
  assert.equal(f.cmd('p1', 'resume').error.code, 'NOT_STOPPED');
  // expire BOTH: no host, joinable, not HAUNT_STARTED
  f = setup();
  f.cmd('p1', 'allStop');
  f.kit.setConnected('p1', false);
  f.kit.setConnected('p2', false);
  r = f.kit.expireSeats(['p1', 'p2']);
  assert.equal(r.lobbyReset, true);
  assert.equal(f.S.host, null);
  assert.equal(f.S.stopped, false);
  assert.equal(f.kit.phase(), 'LOBBY');
  assert.equal(f.kit.addPlayer({ id: 'n1' }).ok, true);
  assert.equal(f.S.host, 'n1');
  // a haunt without rebuildLobby keeps its old behaviour; a rebuild that forgets the fresh nonce is refused
  const plain = makeFake();
  plain.join('p1', 'p2');
  plain.cmd('p1', 'begin');
  plain.kit.setConnected('p2', false);
  assert.equal(plain.kit.expireSeats(['p2']).lobbyReset, undefined);
  assert.equal(plain.kit.phase(), 'PREP');
});

test('K-G a PREP rebuild keeps physical positions and reports the actual host, including a stopped lobby', () => {
  for (const stopped of [false, true]) {
    const f = makeFake({ rebuild: true });
    f.join('a', 'b', 'c');
    f.cmd('a', 'begin');
    f.cmd('b', 'move', { nodeId: 'corner-a' });
    if (stopped) f.cmd('a', 'allStop');
    f.kit.setConnected('a', false);
    f.kit.setConnected('c', false);
    const reset = f.kit.expireSeats(['c']);
    assert.equal(reset.lobbyReset, true);
    assert.equal(reset.previousHost, 'a');
    assert.equal(reset.promotedHost, 'b');
    assert.equal(f.S.host, 'b');
    assert.equal(f.S.players.get('b').nodeId, 'corner-a');
    assert.deepEqual([...f.S.players.keys()], ['b']);
    assert.equal(f.kit.addPlayer({ id: 'late' }).ok, true);
    f.cmd('b', 'begin');
    f.kit.setConnected('late', false);
    f.kit.setConnected('b', false);
    assert.equal(f.kit.expireSeats(['b']).promotedHost, null);
    assert.equal(f.S.host, null);
  }
});

test('K-H layout validation: the playable graph is EXACTLY the seven roles, free of forbidden tags, and connected', () => {
  const raw = () => clone(fixture.config().graph);
  const check = (mutate) => { const g = raw(); mutate(g); return K.validateLayout(buildGraph(g)); };
  const good = K.validateLayout(buildGraph(raw()));
  assert.equal(good.ok, true);
  assert.deepEqual(good.playable, ['hall', 'hall-fork', 'tribute-door', 'spine', 'corner-a', 'corner-b', 'mouth']);
  // untagging cellar-mouth makes it playable: an eighth playable node
  const untagged = check((g) => { g.find((n) => n.id === 'cellar-mouth').tags = ['standard']; });
  assert.equal(untagged.ok, false);
  assert.equal(untagged.error.code, 'INVALID_LAYOUT');
  assert.match(untagged.error.message, /cellar-mouth/);
  // a role that is forbidden or missing
  assert.equal(check((g) => { g.find((n) => n.id === 'mouth').tags = ['no-go']; }).error.code, 'INVALID_LAYOUT');
  assert.equal(check((g) => { g.splice(g.findIndex((n) => n.id === 'corner-a'), 1); g.forEach((n) => { n.connections = (n.connections || []).filter((c) => c !== 'corner-a'); }); }).error.code, 'INVALID_LAYOUT');
  // disconnected playable graph
  const split = check((g) => {
    for (const n of g) n.connections = (n.connections || []).filter((c) => !(['mouth', 'spine'].includes(n.id) && ['spine', 'mouth'].includes(c)));
  });
  assert.equal(split.ok, false);
  assert.match(split.error.message, /connected/);
  assert.equal(K.validateLayout(null).ok, false);
  assert.equal(K.validateLayout([]).ok, false);
});

test('K-K inventory helper: validated capacity, phase gating, return-to-node on expiry, replay-safe', () => {
  const f = makeFake({ capacity: 1 });
  f.join('p1', 'p2');
  assert.equal(f.cmd('p1', 'pickupItem', { itemId: 'item-a' }).error.code, 'NOT_STARTED');
  f.cmd('p1', 'begin');
  f.cmd('p1', 'move', { nodeId: 'n1' });
  f.cmd('p2', 'move', { nodeId: 'n2' });
  const pick = (pid, id) => f.cmd(pid, 'pickupItem', { itemId: id });
  assert.equal(f.cmd('p1', 'pickupItem', {}).error.code, 'INVALID_COMMAND');
  assert.equal(pick('p1', 'nope').error.code, 'UNKNOWN_ITEM');
  assert.equal(pick('p2', 'item-a').error.code, 'WRONG_NODE');
  assert.deepEqual(pick('p1', 'item-a'), { ok: true, itemId: 'item-a' });
  assert.equal(pick('p2', 'item-a').error.code, 'ITEM_NOT_STAGED');
  assert.equal(pick('p1', 'item-c').error.code, 'BAG_FULL', 'validated capacity');
  assert.deepEqual(f.kit.inventoryOf('p1'), ['item-a']);
  assert.equal(f.cmd('p2', 'dropItem', { itemId: 'item-a' }).error.code, 'ITEM_NOT_CARRIED');
  assert.equal(f.cmd('p1', 'dropItem', {}).error.code, 'INVALID_COMMAND');
  assert.deepEqual(f.cmd('p1', 'dropItem', { itemId: 'item-a' }), { ok: true, itemId: 'item-a', nodeId: 'n1' });
  assert.equal(f.S.items.get('item-a').state, 'STAGED');
  // replay-safe: a retransmitted pickup (same commandId) is a replay, never a second pickup or an error
  const c = { type: 'pickupItem', commandId: 'rt-1', stopGeneration: 0, itemId: 'item-a' };
  const first = f.kit.dispatch('p1', c);
  assert.equal(first.ok, true);
  const second = f.kit.dispatch('p1', c);
  assert.deepEqual(second, Object.assign({}, first, { replayed: true }));
  assert.deepEqual(f.kit.inventoryOf('p1'), ['item-a']);
  // dropping the item that backs a hold cancels the hold
  f.cmd('p1', 'dropItem', { itemId: 'item-a' });
  pick('p1', 'item-a');
  f.cmd('p1', 'hold', { itemId: 'item-a' });
  f.cmd('p1', 'dropItem', { itemId: 'item-a' });
  assert.equal(f.S.holds.has('p1'), false);
  assert.equal(f.logOf('hold-cancelled').pop().reason, 'item-dropped');
  // a guard (haunt blockers: busy, webbed ...) runs before the item is looked up
  const g = makeFake({ guard: () => fail('NODE_WEBBED', 'cut the web first') });
  g.join('p1');
  g.cmd('p1', 'begin');
  assert.equal(g.cmd('p1', 'pickupItem', { itemId: 'nope' }).error.code, 'NODE_WEBBED');
  // items return to their node when a seat expires (no soft lock), without any haunt code
  const h = makeFake();
  h.join('p1', 'p2');
  h.cmd('p1', 'begin');
  h.cmd('p1', 'move', { nodeId: 'n1' });
  h.cmd('p1', 'pickupItem', { itemId: 'item-a' });
  assert.equal(h.S.items.get('item-a').state, 'CARRIED');
  h.kit.setConnected('p1', false);
  h.kit.expireSeats(['p1']);
  assert.deepEqual([h.S.items.get('item-a').state, h.S.items.get('item-a').carriedBy, h.S.items.get('item-a').nodeId], ['STAGED', null, 'n1']);
  // terminal / lobby phases
  const t = makeFake();
  t.toR1(2);
  t.cmd('p1', 'fail');
  assert.equal(t.cmd('p1', 'pickupItem', { itemId: 'item-a' }).error.code, 'HAUNT_OVER');
  assert.equal(t.cmd('p1', 'dropItem', { itemId: 'item-a' }).error.code, 'WRONG_WORD'.replace('WRONG_WORD', 'WRONG_PHASE'));
});

test('K-L opt-in regroup: with homeNode set, round entry regroups every actor (PREP and breather movement never carry into a round); the default carries positions over', () => {
  const f = makeFake({ homeNode: 'hall' });
  f.join('p1', 'p2');
  f.cmd('p1', 'begin');
  f.cmd('p1', 'move', { nodeId: 'cellar' });
  f.cmd('p2', 'move', { nodeId: 'yard' });
  f.cmd('p1', 'start');
  assert.deepEqual(f.calls.enterNodes, ['hall,hall'], 'R1 entry: regrouped before onPhaseEnter');
  assert.deepEqual([...f.S.players.values()].map((p) => p.nodeId), ['hall', 'hall']);
  f.cmd('p2', 'move', { nodeId: 'spine' });
  f.cmd('p1', 'clear');
  f.cmd('p1', 'move', { nodeId: 'mouth' });
  f.kit.advanceTo(K.BREATHER_MS);
  assert.equal(f.kit.phase(), 'R2');
  assert.deepEqual([...f.S.players.values()].map((p) => p.nodeId), ['hall', 'hall'], 'R2 entry: regrouped');
  // the same rule when the host skips
  const g = makeFake({ homeNode: 'hall' });
  g.toBreather(2);
  g.cmd('p1', 'move', { nodeId: 'mouth' });
  g.cmd('p1', 'skipBreather');
  assert.equal(g.S.players.get('p1').nodeId, 'hall');
  // the DEFAULT (overseer 19 Dec) carries positions over: logical nodes follow the phone, no teleport
  const o = makeFake();
  o.join('p1', 'p2');
  o.cmd('p1', 'begin');
  o.cmd('p1', 'move', { nodeId: 'cellar' });
  o.cmd('p1', 'start');
  assert.equal(o.S.players.get('p1').nodeId, 'cellar');
  // entry is observed even when the command does not ask for it (and only once)
  const s = makeFake();
  s.join('p1', 'p2');
  s.cmd('p1', 'begin');
  s.cmd('p1', 'start', { syncNow: true });
  s.cmd('p1', 'noop');
  assert.deepEqual(s.calls.phaseEnter, ['R1']);
});

test('K-M roster changes settle the round at once: after an expiry batch the kit runs reconcile -> gated judge -> progress in ONE call', () => {
  const f = makeFake({ clearWhenSize: 3 });
  f.toR1(4);
  f.kit.setConnected('p4', false);
  f.calls.order.length = 0;
  f.kit.expireSeats(['p4']);
  assert.equal(f.kit.phase(), 'BREATHER_1', 'the round whose objective is now met advances immediately, not at the next advance');
  const seq = f.calls.order.filter((x) => ['roster', 'judge', 'progress'].includes(x));
  assert.deepEqual(seq, ['roster', 'judge', 'progress']);
  // granularity: advancing afterwards does not change anything about WHEN the breather started
  const real = f.S.real;
  f.kit.advanceTo(real + K.BREATHER_MS - 1);
  assert.equal(f.kit.phase(), 'BREATHER_1');
  f.kit.advanceTo(real + K.BREATHER_MS);
  assert.equal(f.kit.phase(), 'R2');
  // the same single-call rule for setConnected and the seat-state mutators
  const g = makeFake({ clearWhenSize: 3 });
  g.toR1(4);
  g.S.players.delete('p4');
  g.kit.setTrackingState('p1', 'limited');
  assert.equal(g.kit.phase(), 'BREATHER_1');
  // progress is not run while frozen
  const h = makeFake({ clearWhenSize: 3 });
  h.toR1(4);
  h.kit.setConnected('p1', false);
  h.kit.setConnected('p4', false);
  h.kit.expireSeats(['p4']);
  assert.equal(h.kit.phase(), 'R1', 'hostPaused: nothing settles until the host returns');
  h.kit.setConnected('p1', true);
  assert.equal(h.kit.phase(), 'BREATHER_1', 'and it settles the moment the freeze lifts');
});

test('roster gate defers progress for a downed seat due for removal, without deferring scenario deadlines', () => {
  const pending = [];
  const f = makeFake({ rosterGate: true, judgeUnsettled: (ph, roster) => pending.push([ph, roster.unsettled]) });
  f.toR1(3);
  f.kit.down('p3');
  f.kit.setConnected('p3', false);
  f.kit.advanceTo(59999);
  assert.equal(f.kit.rosterStatus().settled, true);
  f.kit.advanceTo(60000);
  assert.deepEqual(f.kit.rosterStatus().unsettled, ['p3']);
  f.calls.progress = 0;
  f.calls.judged.length = 0;
  f.kit.judge();
  f.cmd('p1', 'noop');
  assert.deepEqual(pending.at(-1), ['R1', ['p3']]);
  assert.equal(f.calls.progress, 0);
  assert.deepEqual(f.calls.judged, []);
  f.kit.expireSeats(['p3'], 60000);
  assert.deepEqual(f.calls.judged, ['R1']);
  assert.equal(f.calls.progress, 1);
});

test('dropping a host during ALL STOP preserves the same targeted tells as dropping before stop', () => {
  const f = makeFake();
  f.toR1(2);
  f.cmd('p2', 'allStop');
  f.kit.setConnected('p1', false);
  assert.equal(f.calls.conn.at(-1).hostDrop, true);
  assert.equal(f.calls.cancelPlayer.length, 0);
  f.kit.setConnected('p1', true);
  assert.equal(f.cmd('p1', 'resume').ok, true);
  assert.equal(f.kit.phase(), 'R1');
});

test('overseer 4: roster quorum helper - living / able / unsettled (past grace, not yet expired); cfg.rosterGate blocks verdicts while unsettled', () => {
  const f = makeFake({ rosterGate: true });
  f.toR1(3);
  assert.deepEqual(f.kit.rosterStatus(), { size: 3, living: 3, able: 3, unsettled: [], settled: true });
  f.kit.setConnected('p3', false);
  f.kit.down('p2');
  assert.deepEqual(f.kit.rosterStatus(), { size: 3, living: 2, able: 1, unsettled: [], settled: true });
  f.kit.advanceTo(60000);
  const st = f.kit.rosterStatus();
  assert.deepEqual([st.living, st.able, st.unsettled, st.settled], [1, 1, ['p3'], false]);
  f.calls.judged.length = 0;
  f.kit.judge();
  assert.deepEqual(f.calls.judged, [], 'blocked while a seat is past grace and not yet expired');
  f.kit.expireSeats(['p3']);
  assert.deepEqual(f.calls.judged, ['R1'], 'the batch settled it');
  assert.equal(f.kit.rosterStatus().settled, true);
  // a reconnect also settles it
  const g = makeFake({ rosterGate: true });
  g.toR1(2);
  g.kit.setConnected('p2', false);
  g.kit.advanceTo(61000);
  g.calls.judged.length = 0;
  g.kit.judge();
  assert.deepEqual(g.calls.judged, []);
  g.kit.setConnected('p2', true);
  assert.deepEqual(g.calls.judged, ['R1']);
  // without the gate the verdict is not blocked (demon keeps its own past-grace rule)
  const d = makeFake();
  d.toR1(2);
  d.kit.setConnected('p2', false);
  d.kit.advanceTo(61000);
  d.calls.judged.length = 0;
  d.kit.judge();
  assert.deepEqual(d.calls.judged, ['R1']);
});

test('overseer 5: rolling attributed damage window - threshold 50 in (now-5000, now], crossing hit owns the Striker, exactly-once suppression and recovery SETS hp to 50%', () => {
  const w = K.damageWindow.create();
  assert.deepEqual(K.damageWindow.record(w, 0, 'a', 20), { crossed: false, suppressed: false, total: 20, striker: null });
  const mid = K.damageWindow.record(w, 4999, 'b', 20); // 0 is still inside (4999-0 < 5000)
  assert.equal(mid.crossed, false);
  assert.equal(mid.total, 40);
  const edge = K.damageWindow.record(w, 5000, 'c', 20); // the hit at 0 left the window: 40 (b,c), not 60
  assert.equal(edge.crossed, false);
  assert.equal(edge.total, 40);
  const cross = K.damageWindow.record(w, 5100, 'd', 20);
  assert.equal(cross.crossed, true);
  assert.equal(cross.striker, 'd', 'the crossing hit owns the Striker');
  assert.equal(cross.total, 60);
  assert.equal(w.suppressedUntil, 5100 + 12000);
  assert.deepEqual(w.hits, [], 'cleared on trigger');
  // while suppressed nothing re-triggers
  assert.deepEqual(K.damageWindow.record(w, 6000, 'e', 50), { crossed: false, suppressed: true, total: 50, striker: 'd' });
  assert.equal(K.damageWindow.suppressed(w, 17099), true);
  assert.equal(K.damageWindow.suppressed(w, 17100), false);
  // exactly-once recovery that SETS hp to 50% of max (never +50%)
  const boss = { hp: 10, maxHp: 200 };
  assert.equal(K.damageWindow.recover(w, 17099, boss), false);
  assert.equal(K.damageWindow.recover(w, 17100, boss), true);
  assert.equal(boss.hp, 100);
  assert.equal(K.damageWindow.recover(w, 20000, boss), false, 'exactly once');
  assert.equal(w.striker, null);
  const solo = { hp: 90, maxHp: 100 };
  const w2 = K.damageWindow.create();
  K.damageWindow.record(w2, 0, 'a', 50);
  K.damageWindow.recover(w2, 12000, solo);
  assert.equal(solo.hp, 50);
  K.damageWindow.record(w2, 13000, 'a', 20);
  K.damageWindow.clear(w2);
  assert.deepEqual(w2, { hits: [], suppressedUntil: null, striker: null });
  assert.equal(K.damageWindow.total(w2, 0), 0);
});

test('overseer 6: retelegraph re-issues interrupted attacks with the SAME ids, a FULL tell from now, the new generation, and no duplicates', () => {
  const f = makeFake();
  f.toR1(2);
  f.kit.advanceTo(2000);
  f.cmd('p1', 'allStop');
  f.cmd('p1', 'resume');
  const attacks = [
    { id: 'atk-1', startedAt: 500, hitAt: 2500, gen: 0, kind: 'a' },
    { id: 'atk-2', startedAt: 1000, hitAt: 2100, gen: 0, kind: 'b' },
    { id: 'atk-1', startedAt: 500, hitAt: 2500, gen: 0, kind: 'a' },
  ];
  const out = f.kit.retelegraph(attacks, (a) => (a.kind === 'a' ? 1500 : 800));
  assert.equal(out, attacks);
  assert.deepEqual(attacks.map((a) => [a.id, a.startedAt, a.hitAt, a.gen]), [['atk-1', 2000, 3500, 1], ['atk-2', 2000, 2800, 1]]);
});

test('PREP -> R1 through the command path fires the entry sequence exactly once (observed automatically)', () => {
  const f = makeFake();
  f.toR1(2);
  assert.deepEqual(f.calls.phaseEnter, ['R1']);
  f.kit.advanceTo(1000);
  f.cmd('p1', 'noop');
  assert.deepEqual(f.calls.phaseEnter, ['R1']);
  f.cmd('p1', 'allStop');
  f.cmd('p1', 'resume');
  assert.deepEqual(f.calls.phaseEnter, ['R1'], 'a resume is not a phase entry');
});

test('exports: constants and shape the haunts depend on', () => {
  assert.deepEqual(K.PLAY, ['R1', 'R2', 'R3']);
  assert.deepEqual(K.MOVING, ['PREP', 'R1', 'BREATHER_1', 'R2', 'BREATHER_2', 'R3']);
  assert.deepEqual(K.TERMINAL, ['COMPLETE', 'FAILED', 'STOPPED']);
  assert.equal(K.MAX_CATCHUP_MS, 900000);
  assert.equal(K.BREATHER_MS, 45000);
  assert.equal(K.MAX_PLAYERS, 8);
  assert.deepEqual(K.ok({ a: 1 }), { ok: true, a: 1 });
  assert.deepEqual(K.ok(), { ok: true });
  assert.deepEqual(K.fail('X', 'y'), { ok: false, error: { code: 'X', message: 'y' } });
  const o = { a: [1, { b: 2 }] };
  const c = K.clone(o);
  c.a[1].b = 3;
  assert.equal(o.a[1].b, 2);
});
