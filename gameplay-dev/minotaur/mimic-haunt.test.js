'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const M = require('./mimic-haunt.js');

const hash = (x) => crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const EQUIV_N = Math.max(50, Number(process.env.MIMIC_EQUIV_N) || 50);
const PACE_N = Math.max(40, Number(process.env.MIMIC_PACE_N) || 40);
const ROOM = 'minotaur-room-a';
const FAR = 1e9;
const ATTEMPT_CMDS = ['beginCall', 'finishCall', 'beginCapture', 'finishCapture', 'beginCore', 'finishCore'];
const code = (r) => (r.ok ? 'ok' : r.error.code);
const PIDS = (n) => Array.from({ length: n }, (_, i) => `p${i + 1}`);

// ----------------------------------------------------------------------------------------------- harness
function makeHarness(opts = {}) {
  const startAt = 1000;
  const ids = PIDS(opts.n || 2);
  const h = M.createMimicHaunt(Object.assign({ roomId: ROOM, seed: opts.seed ?? 42, startAt, matchNonce: opts.matchNonce ?? 11 }, opts.engine || {}));
  for (const id of ids) assert.equal(h.addPlayer({ id, name: id.toUpperCase() }).ok, true);
  let now = startAt;
  let seq = 0;
  const g = { h, ids };
  g.cmd = (pid, type, fields = {}) => {
    const c = { type, commandId: `c${++seq}`, stopGeneration: h.getStopGeneration() };
    if (ATTEMPT_CMDS.includes(type)) c.attemptId = h.getSnapshot(pid).haunt.calls.attemptId;
    return h.dispatch(pid, Object.assign(c, fields), now);
  };
  g.ok = (pid, type, fields) => { const r = g.cmd(pid, type, fields); assert.equal(r.ok, true, `${pid} ${type}: ${JSON.stringify(r)}`); return r; };
  g.advance = (ms) => { now += ms; h.advanceTo(now); };
  g.now = () => now;
  g.hz = (pid) => h.getSnapshot(pid || ids[0]).haunt;
  g.and = () => g.hz().android;
  g.calls = () => g.hz().calls;
  g.mutate = (fn) => { const cp = h.checkpoint(); fn(cp); h.restore(cp); };
  g.seat = (cp, pid) => cp.players.find((p) => p.id === pid);
  g.place = (pid, nodeId) => g.mutate((cp) => { const p = g.seat(cp, pid); if (p) p.nodeId = nodeId; });
  g.quiet = () => g.mutate((cp) => {
    cp.sparks = [];
    cp.attacks = [];
    cp.nextRefillAt = null;
    if (cp.mimic.nextRushAt !== null) cp.mimic.nextRushAt = cp.vt + FAR;
    if (cp.mimic.android.down) cp.mimic.android.down.nextArcAt = cp.vt + FAR;
  });
  // advance ms while acking every listed hold
  g.run = (ms, holds = []) => {
    let left = ms;
    while (left > 0) {
      const step = Math.min(500, left);
      g.advance(step);
      left -= step;
      for (const hd of holds) g.ok(hd.pid, 'holdAck', { channelId: hd.id });
    }
  };
  g.hold = (pid, type, fields) => ({ pid, id: g.ok(pid, type, fields).channelId });
  // jump to R3 with no sparks and no tells
  g.toR3 = (quiet = true) => {
    g.ok('p1', 'begin');
    g.ok('p1', 'start');
    g.mutate((cp) => { cp.sparks = []; });
    g.ok('p1', 'reportMotion', { isStill: true });
    g.ok('p1', 'skipBreather');
    g.mutate((cp) => { cp.sparks = []; cp.wave = 2; cp.mimic.practice = { by: 'p1', path: ['mouth'] }; });
    g.ok('p1', 'reportMotion', { isStill: true });
    g.ok('p1', 'skipBreather');
    assert.equal(h.phase(), 'R3');
    if (quiet) g.quiet();
    return g;
  };
  // a finished call from `room` by pid; a solo third call also waits out the delay
  g.call = (room, pid = 'p1') => {
    g.place(pid, room);
    const hd = g.hold(pid, 'beginCall');
    g.run(M.CALL_MS, [hd]);
    return g.ok(pid, 'finishCall', { channelId: hd.id });
  };
  g.arrive = () => { let n = 0; while (g.and().state === 'WALKING' || g.calls().soundsInMs !== null) { g.advance(500); assert.ok(++n < 200); } };
  g.settleIdle = () => { let n = 0; while (!['IDLE'].includes(g.and().state)) { g.advance(500); assert.ok(++n < 200, g.and().state); } };
  g.pull = (room, pid = 'p1') => { g.call(room, pid); g.arrive(); g.settleIdle(); };
  g.toOnVent = () => { let n = 0; while (g.and().nodeId !== 'spine') { g.advance(250); assert.ok(++n < 200); assert.notEqual(g.h.phase(), 'FAILED'); } };
  // cut the walking third call as `pid`
  g.cut = (pid) => {
    g.toOnVent();
    g.place(pid, 'spine');
    const hd = g.hold(pid, 'beginCut');
    g.run(M.CUT_MS, [hd]);
    return g.ok(pid, 'finishCut', { channelId: hd.id });
  };
  g.capture = (pid) => {
    g.place(pid, 'spine');
    const hd = g.hold(pid, 'beginCapture');
    g.run(M.CAPTURE_MS, [hd]);
    g.ok(pid, 'reportMotion', { isStill: true });
    return g.ok(pid, 'finishCapture', { channelId: hd.id });
  };
  g.core = (pid) => {
    const hd = g.hold(pid, 'beginCore');
    g.run(M.CORE_MS, [hd]);
    return g.ok(pid, 'finishCore', { channelId: hd.id });
  };
  g.shutdown = () => {
    for (const pid of ids) g.place(pid, 'spine');
    const holds = ids.map((pid) => g.hold(pid, 'beginDefuse'));
    g.run(M.DEFUSE_MS, holds);
    return g.ok(holds[0].pid, 'finishDefuse', { channelId: holds[0].id });
  };
  // pulls + third call walking over the vent
  g.third = (pid = 'p1') => { g.pull('hall', pid); g.pull('hall-fork', pid); g.call('mouth', pid); return g; };
  g.downIt = (caller = 'p1', cutter = ids.length > 1 ? 'p2' : 'p1') => {
    g.third(caller);
    if (ids.length === 1) g.run(M.SOLO_DELAY_MS);
    assert.equal(g.cut(cutter).landed, true);
    return g;
  };
  return g;
}

// ----------------------------------------------------------------------------------------------- full wins
for (const n of [1, 2, 3, 8]) {
  test(`full win with ${n} seat(s): two pulls, third call over the vent, capture, core, shutdown`, () => {
    const g = makeHarness({ n }).toR3();
    g.downIt();
    const capturer = g.ids[n >= 3 ? 2 : 0];
    g.capture(capturer);
    g.core(capturer);
    g.shutdown();
    assert.equal(g.h.phase(), 'COMPLETE');
    assert.equal(g.hz().outcome, M.WIN_OUTCOME);
  });
}

test('R1 and R2 clear through ordinary commands, practice call uses no room, practice cut does nothing', () => {
  const g = makeHarness({ n: 2 });
  g.ok('p1', 'begin');
  g.ok('p1', 'start');
  const clearSparks = () => {
    for (const e of g.hz().enemies) {
      g.place('p2', e.nodeId);
      g.ok('p2', 'strike', { targetId: e.id });
      g.advance(1000);
    }
  };
  clearSparks();
  assert.equal(g.h.phase(), 'BREATHER_1');
  g.ok('p1', 'skipBreather');
  g.place('p1', 'mouth');
  assert.equal(code(g.cmd('p1', 'beginCall')), 'ANDROID_ALREADY_HERE', 'the copy starts at the den');
  g.call('hall');
  assert.deepEqual(g.calls().usedRooms, []);
  assert.ok(g.calls().practice.path.length > 1);
  g.place('p2', 'spine');
  g.mutate((cp) => { cp.sparks.forEach((e) => { e.nodeId = 'corner-a'; e.nextMoveAt = cp.vt + FAR; e.nextAtkAt = cp.vt + FAR; }); });
  const hd = g.hold('p2', 'beginCut');
  g.run(M.CUT_MS, [hd]);
  assert.equal(g.ok('p2', 'finishCut', { channelId: hd.id }).landed, false);
  clearSparks();
  clearSparks();
  assert.equal(g.h.phase(), 'BREATHER_2');
  g.ok('p1', 'skipBreather');
  assert.equal(g.and().nodeId, 'mouth');
  assert.equal(g.calls().attemptId, 1);
});

// ----------------------------------------------------------------------------------------------- winnability proof
test('the winning-room table matches the graph and tie rule', () => {
  const crossing = (from) => M.CALL_ROOMS.filter((r) => r !== from && M.crossesVent(from, r)).sort();
  assert.deepEqual(crossing('hall-fork'), ['corner-b', 'mouth']);
  assert.deepEqual(crossing('tribute-door'), ['corner-b', 'mouth']);
  assert.deepEqual(crossing('corner-b'), ['hall-fork', 'mouth', 'tribute-door']);
  assert.deepEqual(crossing('mouth'), ['corner-a', 'corner-b', 'hall', 'hall-fork', 'tribute-door']);
  assert.deepEqual(M.walkPath('tribute-door', 'corner-a'), ['tribute-door', 'hall-fork', 'hall', 'corner-a']);
});

test('exhaustive: every call order and every failed or voided try leaves a winning call on the real engine', () => {
  const g = makeHarness({ n: 2 }).toR3();
  const legal = () => {
    const out = [];
    const cp = g.h.checkpoint();
    for (const room of M.CALL_ROOMS) {
      g.place('p1', room);
      if (g.cmd('p1', 'beginCall').ok) out.push(room);
      g.h.restore(cp, g.now());
    }
    return out;
  };
  const stateKey = () => ({ node: g.and().nodeId, used: g.calls().usedRooms, try: g.calls().try, failed: g.calls().failed });
  let tries = 0;
  const min = [99, 99, 99];
  function thirdTry(t) {
    if (t === 3) { assert.equal(g.h.phase(), 'FAILED'); assert.equal(g.hz().outcome, M.CALLS_X3_OUTCOME); return; }
    const rooms = legal();
    const winners = rooms.filter((r) => M.crossesVent(g.and().nodeId, r));
    min[t] = Math.min(min[t], winners.length);
    assert.ok(winners.length >= 1, `no winning room at try ${t + 1}: ${JSON.stringify(stateKey())}`);
    const before = g.h.checkpoint();
    for (const room of rooms) {
      const crosses = winners.includes(room);
      tries += 1;
      // failure by arrival (nobody cuts)
      g.h.restore(before, g.now());
      g.call(room);
      g.arrive();
      assert.equal(g.calls().failed, t + 1);
      if (t < 2) { g.settleIdle(); g.quiet(); assert.equal(g.and().nodeId, 'mouth'); }
      thirdTry(t + 1);
      if (!crosses) continue;
      // voided by a safety stop: exactly the state before it
      g.h.restore(before, g.now());
      const pre = stateKey();
      g.call(room);
      g.ok('p2', 'allStop');
      g.ok('p1', 'resume');
      assert.deepEqual(stateKey(), pre);
      assert.equal(g.and().state, 'SEARCHING');
      g.settleIdle();
      assert.ok(legal().some((r) => M.crossesVent(g.and().nodeId, r)));
      // failure by a lapsed down window (same rooms remain as after an arrival failure)
      if (room === winners[0]) {
        g.h.restore(before, g.now());
        g.call(room);
        assert.equal(g.cut('p2').landed, true);
        g.quiet();
        g.run(M.DOWN_MS);
        assert.equal(g.calls().failed, t + 1);
        if (t < 2) { g.settleIdle(); g.quiet(); }
        thirdTry(t + 1);
      }
    }
    g.h.restore(before, g.now());
  }
  const root = g.h.checkpoint();
  let orders = 0;
  for (const first of M.CALL_ROOMS.filter((r) => r !== 'mouth')) {
    for (const second of M.SECOND_ROOMS.filter((r) => r !== first)) {
      g.h.restore(root, g.now());
      g.pull(first);
      g.quiet();
      g.pull(second);
      g.quiet();
      orders += 1;
      thirdTry(0);
    }
  }
  assert.equal(orders, 12);
  assert.ok(tries > 400, `tries ${tries}`);
  assert.ok(min[0] >= 1 && min[1] >= 2 && min[2] >= 1, `minimum winning rooms ${min}`);
});

test('call rules: rooms used only on finish, second-room rule, already here, one solo delay at a time, stale attempt', () => {
  const g = makeHarness({ n: 2 }).toR3();
  g.place('p1', 'spine');
  assert.equal(code(g.cmd('p1', 'beginCall')), 'NOT_A_CALL_ROOM');
  g.place('p1', 'mouth');
  assert.equal(code(g.cmd('p1', 'beginCall')), 'ANDROID_ALREADY_HERE');
  g.place('p1', 'hall');
  g.place('p2', 'corner-a');
  const hd = g.hold('p1', 'beginCall');
  assert.equal(code(g.cmd('p1', 'finishCall', { channelId: hd.id })), 'HOLD_TOO_SHORT');
  const solo = makeHarness({ n: 1 }).toR3();
  solo.pull('hall');
  solo.pull('hall-fork');
  solo.call('mouth');
  solo.place('p1', 'corner-a');
  assert.equal(code(solo.cmd('p1', 'beginCall')), 'CALL_IN_PROGRESS');
  g.ok('p1', 'cancel', { channelId: hd.id });
  assert.deepEqual(g.calls().usedRooms, [], 'a cancelled call uses nothing');
  assert.equal(code(g.cmd('p1', 'beginCall')), 'COOLDOWN');
  g.run(3000);
  const old = g.calls().attemptId;
  g.pull('hall');
  assert.equal(code(g.cmd('p1', 'beginCall', { attemptId: old })), 'STALE_ATTEMPT');
  g.place('p1', 'hall');
  assert.equal(code(g.cmd('p1', 'beginCall')), 'ROOM_USED');
  g.place('p1', 'corner-a');
  assert.equal(code(g.cmd('p1', 'beginCall')), 'NOT_A_SECOND_ROOM');
  g.call('corner-b');
  g.arrive();
  assert.equal(g.and().state, 'SEARCHING');
  g.place('p1', 'mouth');
  assert.equal(code(g.cmd('p1', 'beginCall')), 'ANDROID_BUSY');
  g.run(M.SEARCH_MS - 500);
  assert.equal(code(g.cmd('p1', 'beginCall')), 'ANDROID_BUSY');
  g.run(500);
  g.ok('p1', 'beginCall');
});

test('a call hold is capped so one seat cannot squat the call channel', () => {
  const g = makeHarness({ n: 2 }).toR3();
  g.place('p1', 'hall');
  g.place('p2', 'corner-a');
  const hd = g.hold('p1', 'beginCall');
  g.run(M.CALL_MAX_MS, [hd]);
  g.advance(1);
  assert.equal(code(g.cmd('p1', 'holdAck', { channelId: hd.id })), 'NO_ACTIVE_HOLD');
  assert.equal(code(g.cmd('p1', 'beginCall')), 'COOLDOWN');
  g.ok('p2', 'beginCall');
});

test('lease: 1499 ms ack holds, 1500 ms lapses; duplicate command ids replay without effect', () => {
  const g = makeHarness({ n: 2 }).toR3();
  g.place('p1', 'hall');
  const hd = g.hold('p1', 'beginCall');
  g.advance(1499);
  g.ok('p1', 'holdAck', { channelId: hd.id });
  g.advance(1500);
  assert.equal(code(g.cmd('p1', 'holdAck', { channelId: hd.id })), 'NO_ACTIVE_HOLD');
  g.run(3000);
  const a = g.cmd('p1', 'move', { toNodeId: 'corner-a', commandId: 'dup' });
  const b = g.cmd('p1', 'move', { toNodeId: 'corner-a', commandId: 'dup' });
  assert.equal(a.ok, true);
  assert.equal(b.replayed, true);
});

// ----------------------------------------------------------------------------------------------- the cut
function walkingThird(n = 2) {
  const g = makeHarness({ n }).toR3();
  g.third();
  return g;
}
const cutAt = (heldMs) => {
  const g = walkingThird();
  g.toOnVent();
  // the android leaves after one hop (8000 ms at tier 0), so every length up to 4500 still finds it there
  g.place('p2', 'spine');
  const hd = g.hold('p2', 'beginCut');
  g.run(Math.min(heldMs, M.CUT_MAX_MS), [hd]);
  if (heldMs > M.CUT_MAX_MS) g.advance(heldMs - M.CUT_MAX_MS);
  return { g, r: g.cmd('p2', 'finishCut', { channelId: hd.id }) };
};
test('cut: 2999 too short, 3000 and 4500 land, 4501 overloads', () => {
  assert.equal(code(cutAt(2999).r), 'HOLD_TOO_SHORT');
  assert.equal(cutAt(3000).r.landed, true);
  assert.equal(cutAt(4500).r.landed, true);
  const { g, r } = cutAt(4501);
  assert.equal(code(r), 'CUT_OVERLOADED');
  assert.equal(code(g.cmd('p2', 'beginCut')), 'COOLDOWN');
});

test('cut: before the call sounds (solo) it lands; off the vent and during a pull it fizzles', () => {
  const g = makeHarness({ n: 2 }).toR3();
  g.place('p2', 'spine');
  g.call('hall-fork');
  let hd = g.hold('p2', 'beginCut');
  g.run(M.CUT_MS, [hd]);
  assert.equal(g.ok('p2', 'finishCut', { channelId: hd.id }).landed, false, 'a pull is never cut');
  assert.equal(g.calls().failed, 0, 'a fizzle is not a failure');
  // cut started while the android is still on its way: a fizzle if it finishes before it reaches the vent
  g.arrive();
  g.settleIdle();
  g.pull('corner-b');
  g.run(3000);
  g.call('tribute-door'); // corner-b -> spine -> tribute-door
  assert.equal(g.and().nodeId, 'corner-b');
  g.place('p2', 'spine');
  hd = g.hold('p2', 'beginCut');
  g.run(M.CUT_MS, [hd]);
  assert.equal(g.ok('p2', 'finishCut', { channelId: hd.id }).landed, false, 'not on the vent yet');
  // solo: hold started during the delay, released on the vent
  const s = makeHarness({ n: 1 }).toR3();
  s.pull('hall');
  s.pull('hall-fork');
  s.call('mouth');
  assert.ok(s.calls().soundsInMs > 11000, 'solo third call is delayed');
  assert.equal(s.and().state, 'IDLE');
  s.run(M.SOLO_DELAY_MS);
  assert.equal(s.cut('p1').landed, true);
});

test('cut: a spark on the vent jams it and ends a live hold', () => {
  const g = walkingThird();
  g.toOnVent();
  g.place('p2', 'spine');
  const hd = g.hold('p2', 'beginCut');
  g.mutate((cp) => { cp.sparks = [{ id: 'spark-9', serial: 9, nodeId: 'spine', health: 20, nextMoveAt: cp.vt + FAR, nextAtkAt: cp.vt + FAR }]; });
  assert.equal(code(g.cmd('p2', 'finishCut', { channelId: hd.id })), 'NO_ACTIVE_HOLD');
  assert.equal(code(g.cmd('p2', 'beginCut')), 'BREAKER_JAMMED');
  g.ok('p2', 'strike', { targetId: 'spark-9' });
  assert.equal(g.hz().breaker.jammed, false);
});

test('roles: caller cannot cut; from 4 current seats capture is neither caller nor cutter; restrictions lapse', () => {
  const g = walkingThird(4);
  g.place('p1', 'spine');
  assert.equal(code(g.cmd('p1', 'beginCut')), 'CALLER_CANNOT_CUT');
  assert.equal(g.cut('p2').landed, true);
  g.quiet();
  g.ok('p3', 'move', { toNodeId: 'corner-a' }); // p3 is still playing
  g.place('p1', 'spine');
  assert.equal(code(g.cmd('p1', 'beginCapture')), 'ROLE_CONFLICT');
  assert.equal(code(g.cmd('p2', 'beginCapture')), 'ROLE_CONFLICT');
  // p3 and p4 drop: the seats are still retained, so the restriction holds until one expires
  g.h.setConnected('p3', false, g.now());
  g.h.setConnected('p4', false, g.now());
  assert.equal(code(g.cmd('p1', 'beginCapture')), 'ROLE_CONFLICT');
  const w = walkingThird(3);
  w.h.setConnected('p2', false, w.now());
  w.h.setConnected('p3', false, w.now());
  w.place('p1', 'spine');
  assert.equal(code(w.cmd('p1', 'beginCut')), 'CALLER_CANNOT_CUT');
  w.run(60000);
  w.h.expireSeats(['p2', 'p3'], w.now());
  assert.equal(w.h.phase(), 'FAILED', 'a party that falls below two is over');
});

test('core: the captor has a head start, then any eligible seat may pull, so a silent captor cannot block', () => {
  const g = walkingThird(4);
  g.cut('p2');
  g.quiet();
  g.capture('p3');
  g.place('p4', 'spine');
  assert.equal(code(g.cmd('p4', 'beginCore')), 'ROLE_CONFLICT');
  g.run(M.CORE_CLAIM_MS);
  g.core('p4');
  assert.equal(g.hz().down.coreOut, true);
});

// ----------------------------------------------------------------------------------------------- capture
test('capture: host stillness only, motion break, stale sample, wrong node, cap', () => {
  const g = makeHarness({ n: 2 }).toR3();
  g.downIt();
  g.quiet();
  g.place('p1', 'mouth');
  assert.equal(code(g.cmd('p1', 'beginCapture')), 'WRONG_NODE');
  g.place('p1', 'spine');
  let hd = g.hold('p1', 'beginCapture');
  g.run(1499, [hd]);
  g.ok('p1', 'reportMotion', { isStill: true });
  assert.equal(code(g.cmd('p1', 'finishCapture', { channelId: hd.id })), 'HOLD_TOO_SHORT');
  g.advance(1);
  g.advance(500);
  assert.equal(code(g.cmd('p1', 'finishCapture', { channelId: hd.id, isStill: true, still: true })), 'NOT_STILL', 'a claimed flag or a 501 ms old sample is nothing');
  g.ok('p1', 'reportMotion', { isStill: false });
  g.advance(500);
  g.ok('p1', 'reportMotion', { isStill: false });
  assert.equal(code(g.cmd('p1', 'finishCapture', { channelId: hd.id })), 'NO_ACTIVE_HOLD', 'two moving samples cancel');
  g.run(3000);
  hd = g.hold('p1', 'beginCapture');
  g.ok('p2', 'reportMotion', { isStill: true });
  g.run(1500, [hd]);
  assert.equal(code(g.cmd('p1', 'finishCapture', { channelId: hd.id })), 'NOT_STILL', 'another seat\'s stillness does not count');
  g.ok('p1', 'reportMotion', { isStill: true });
  g.ok('p1', 'finishCapture', { channelId: hd.id });
});

test('down window: capture then lapse counts one failure; the core wins at deadline-1 and loses at the deadline', () => {
  for (const [early, won] of [[1, true], [0, false]]) {
    const g = makeHarness({ n: 2 }).toR3();
    g.downIt();
    g.quiet();
    g.capture('p1');
    g.run(g.hz().down.windowRemainingMs - M.CORE_MS - early);
    const hd = g.hold('p1', 'beginCore');
    g.run(M.CORE_MS - 500, [hd]);
    g.advance(500);
    const r = g.cmd('p1', 'finishCore', { channelId: hd.id });
    assert.equal(r.ok, won, JSON.stringify(r));
    assert.equal(g.calls().failed, won ? 0 : 1);
    if (!won) assert.equal(g.hz().down, null);
  }
});

const awake = (g) => g.mutate((cp) => { for (const p of cp.players) p.idleMs = 0; });

test('shutdown hold at 3+: all but one, one drop below that pauses the credit; arc hits do not cancel', () => {
  const g = makeHarness({ n: 4 }).toR3();
  g.downIt();
  g.quiet();
  g.capture('p3');
  g.core('p3');
  for (const p of g.ids) g.place(p, 'spine');
  awake(g);
  assert.equal(g.hz().shutdown.required, 3);
  const a = g.hold('p1', 'beginDefuse');
  const b = g.hold('p2', 'beginDefuse');
  g.run(6000, [a, b]);
  assert.equal(g.hz().shutdown.creditMs, 0);
  const c = g.hold('p3', 'beginDefuse');
  g.run(2000, [a, b, c]);
  g.ok('p3', 'cancel', { channelId: c.id });
  g.run(3000, [a, b]);
  assert.equal(g.hz().shutdown.creditMs, 2000);
  assert.equal(code(g.cmd('p1', 'finishDefuse', { channelId: a.id })), 'HOLD_TOO_SHORT');
  g.mutate((cp) => { cp.mimic.android.down.nextArcAt = cp.vt; });
  const d = g.hold('p4', 'beginDefuse'); // any seat may fill in
  g.run(3000, [a, b, d]);
  assert.ok(g.h.getSnapshot('p1').you.hp < 100, 'the arc hits holders');
  g.ok('p2', 'finishDefuse', { channelId: b.id });
  assert.equal(g.h.phase(), 'COMPLETE');
});

// ----------------------------------------------------------------------------------------------- stop / drop / unsettled
const INTERRUPTS = {
  allStop: (g) => { g.ok('p2', 'allStop'); g.advance(5000); g.ok('p1', 'resume'); },
  hostDrop: (g) => { g.h.setConnected('p1', false, g.now()); g.advance(5000); g.h.setConnected('p1', true, g.now()); },
};
for (const [name, interrupt] of Object.entries(INTERRUPTS)) {
  test(`${name}: a crossing walk that has not left the vent is voided and spends nothing`, () => {
    for (const onVent of [false, true]) {
      const g = walkingThird(2);
      if (onVent) g.toOnVent();
      const before = g.calls();
      interrupt(g);
      assert.equal(g.and().nodeId, 'hall-fork');
      assert.deepEqual(g.calls().usedRooms, before.usedRooms.filter((r) => r !== 'mouth'));
      assert.equal(g.calls().failed, 0);
      assert.equal(g.calls().try, 1);
      assert.ok(g.calls().attemptId > before.attemptId);
    }
  });
  test(`${name}: a wrong room, or a cut already missed, is never taken back`, () => {
    const g = makeHarness({ n: 2 }).toR3();
    g.pull('hall');
    g.pull('hall-fork');
    g.call('corner-a'); // misses the vent
    interrupt(g);
    assert.equal(g.and().state, 'WALKING');
    g.arrive();
    assert.equal(g.calls().failed, 1);
    assert.ok(g.calls().usedRooms.includes('corner-a'));
    const p = makeHarness({ n: 2 }).toR3();
    p.pull('hall');
    p.pull('corner-b');
    p.call('hall-fork'); // corner-b -> spine -> hall-fork
    p.toOnVent();
    let n = 0;
    while (p.and().nodeId === 'spine' && p.and().state === 'WALKING') { p.advance(250); assert.ok(++n < 100); }
    assert.equal(p.calls().failed, 1, 'arrival past the vent fails');
    const q = makeHarness({ n: 2 }).toR3();
    q.pull('hall');
    q.pull('hall-fork');
    q.call('corner-b'); // hall-fork -> spine -> corner-b
    q.toOnVent();
    q.advance(M.HOP_MS[0]);
    assert.equal(q.calls().failed, 1);
  });
}

test('a walk already past the vent resumes after a stop and still fails', () => {
  const g = makeHarness({ n: 2 }).toR3();
  g.pull('hall-fork');
  g.pull('corner-b');
  g.call('hall'); // corner-b -> corner-a -> hall : does not cross
  g.ok('p2', 'allStop');
  g.ok('p1', 'resume');
  g.arrive();
  assert.equal(g.calls().failed, 1);
  const p = walkingThird(2);
  p.mutate((cp) => { const w = cp.mimic.android.walk; w.path = ['hall-fork', 'spine', 'corner-b', 'corner-a']; w.room = 'corner-a'; w.i = 2; cp.mimic.android.node = 'corner-b'; });
  p.ok('p2', 'allStop');
  p.ok('p1', 'resume');
  assert.equal(p.and().state, 'WALKING');
  p.arrive();
  assert.equal(p.calls().failed, 1);
});

test('cutter disconnect voids once per run only; a non-cutter disconnect and tracking loss never void', () => {
  const g = walkingThird(3);
  const drop = () => {
    g.place('p2', 'spine');
    g.ok('p2', 'beginCut');
    g.h.setConnected('p2', false, g.now());
    g.h.setConnected('p2', true, g.now());
  };
  g.h.setConnected('p3', false, g.now());
  g.h.setConnected('p3', true, g.now());
  assert.equal(g.and().state, 'WALKING');
  drop();
  assert.equal(g.and().state, 'SEARCHING');
  g.settleIdle();
  g.call('mouth');
  g.run(3000);
  drop();
  assert.equal(g.and().state, 'WALKING', 'only once');
  const t = walkingThird(2);
  t.toOnVent();
  t.place('p2', 'spine');
  t.ok('p2', 'beginCut');
  t.ok('p2', 'trackingState', { state: 'lost' });
  t.ok('p1', 'trackingState', { state: 'lost' });
  assert.equal(t.and().state, 'WALKING');
  t.arrive();
  assert.equal(t.calls().failed, 1);
});

test('unsettled roster: voids a crossing walk, pauses the timers, refuses objective commands, resumes a wrong room', () => {
  const u = makeHarness({ n: 3 }).toR3();
  u.pull('hall');
  u.pull('hall-fork');
  u.h.setConnected('p3', false, u.now());
  u.run(57000);
  u.call('mouth');
  u.advance(1000);
  assert.equal(u.and().state, 'SEARCHING', 'voided');
  assert.ok(u.calls().usedRooms.length === 2 && !u.calls().usedRooms.includes('mouth'));
  assert.equal(u.calls().failed, 0);
  const left = u.and().searchRemainingMs;
  u.advance(5000);
  assert.equal(u.and().searchRemainingMs, left, 'frozen');
  u.place('p1', 'mouth');
  assert.equal(code(u.cmd('p1', 'beginCall')), 'ANDROID_BUSY');
  u.place('p2', 'spine');
  assert.equal(code(u.cmd('p2', 'beginCut')), 'ROSTER_UNSETTLED');
  const w = makeHarness({ n: 3 }).toR3();
  w.pull('hall');
  w.pull('hall-fork');
  w.h.setConnected('p3', false, w.now());
  w.run(57000);
  w.call('corner-a');
  w.advance(1000);
  const node = w.and().nodeId;
  w.advance(30000);
  assert.equal(w.and().nodeId, node);
  w.h.setConnected('p3', true, w.now());
  w.arrive();
  assert.equal(w.calls().failed, 1);
});

test('ALL-STOP keeps the down window, tops up only a window that could still be finished; tells are re-issued in full', () => {
  const g = makeHarness({ n: 2 }).toR3();
  g.downIt();
  g.quiet();
  g.run(14000);
  g.ok('p2', 'allStop');
  g.ok('p1', 'resume');
  assert.equal(g.hz().down.windowRemainingMs, M.DOWN_RESUME_MIN_MS);
  g.run(2000);
  g.ok('p2', 'allStop');
  g.ok('p1', 'resume');
  assert.equal(g.hz().down.windowRemainingMs, M.DOWN_RESUME_MIN_MS, 'every stop, not once');
  g.run(6000);
  g.ok('p2', 'allStop');
  g.ok('p1', 'resume');
  assert.equal(g.hz().down.windowRemainingMs, 2000, 'too late for capture and core: not extended');
  g.mutate((cp) => { cp.mimic.android.down.nextArcAt = cp.vt; });
  g.advance(1000);
  g.ok('p2', 'allStop');
  g.ok('p1', 'resume');
  assert.equal(g.hz().attacks[0].hitInMs, M.ROOM_TELL_MS);
});

test('no cooldown after ALL-STOP or a stun', () => {
  const g = makeHarness({ n: 2 }).toR3();
  g.place('p1', 'hall');
  g.ok('p1', 'beginCall');
  g.ok('p2', 'allStop');
  g.ok('p1', 'resume');
  g.ok('p1', 'beginCall');
});

// ----------------------------------------------------------------------------------------------- tells, sparks, stun
test('room tell: per-hero sidestep, own view carries targetId, public view never does; tracking loss does not dodge', () => {
  const g = makeHarness({ n: 2 }).toR3();
  g.place('p1', 'corner-a');
  g.place('p2', 'corner-a');
  g.mutate((cp) => { cp.attacks = [{ id: 'atk-900', kind: 'rush', nodeIds: ['corner-a'], hitAt: cp.vt + 1500, evaded: [] }]; });
  assert.equal(g.hz('p1').attacks[0].targetId, 'p1');
  assert.equal(g.hz('p2').attacks[0].targetId, 'p2');
  assert.equal(g.h.getSnapshot(null).haunt.attacks[0].targetId, undefined);
  assert.equal(code(g.cmd('p1', 'sidestep')), 'TOO_EARLY');
  g.advance(1000);
  g.ok('p1', 'sidestep');
  g.ok('p2', 'trackingState', { state: 'lost' });
  g.advance(500);
  assert.equal(g.h.getSnapshot('p1').you.hp, 100);
  assert.equal(g.h.getSnapshot('p2').you.hp, 80);
});

test('rush starts at 12000 ms, names the caller while their call walks, never the same seat twice running otherwise, one node at any size, solo half as often again', () => {
  const g = makeHarness({ n: 2 }).toR3(false);
  g.mutate((cp) => { cp.sparks = []; cp.nextRefillAt = null; });
  g.place('p1', 'corner-a');
  g.place('p2', 'corner-b');
  g.advance(M.RUSH_FIRST_MS - 1);
  assert.equal(g.hz().attacks.length, 0);
  g.advance(1);
  assert.deepEqual(g.hz().attacks[0].nodeIds, ['corner-a']);
  g.advance(M.RUSH_EVERY_MS[0]);
  assert.deepEqual(g.hz().attacks[0].nodeIds, ['corner-b']);
  g.call('hall', 'p1');
  g.mutate((cp) => { cp.attacks = []; cp.mimic.nextRushAt = cp.vt; });
  g.advance(1);
  assert.deepEqual(g.hz().attacks[0].nodeIds, ['hall']);
  const big = makeHarness({ n: 5 }).toR3(false);
  big.mutate((cp) => { cp.sparks = []; cp.nextRefillAt = null; });
  ['hall', 'corner-a', 'corner-b', 'mouth', 'spine'].forEach((node, i) => big.place(`p${i + 1}`, node));
  big.advance(M.RUSH_FIRST_MS);
  assert.equal(big.hz().attacks[0].nodeIds.length, 1);
  const solo = makeHarness({ n: 1 }).toR3(false);
  solo.mutate((cp) => { cp.sparks = []; cp.nextRefillAt = null; });
  solo.advance(M.RUSH_FIRST_MS);
  assert.equal(solo.hz().attacks.length, 1);
  solo.advance(M.RUSH_EVERY_MS[0] * 1.5 - 1);
  assert.equal(solo.hz().attacks.length, 0);
  solo.advance(1);
  assert.equal(solo.hz().attacks.length, 1);
});

test('spark cap by party and tier; refill never exceeds it', () => {
  assert.deepEqual([0, 1, 2].map((t) => M.sparkCap(1, t)), [1, 2, 3]);
  assert.deepEqual([0, 1, 2].map((t) => M.sparkCap(2, t)), [2, 3, 4]);
  assert.deepEqual([0, 1, 2].map((t) => M.sparkCap(5, t)), [4, 4, 4]);
  const g = makeHarness({ n: 3 }).toR3(false);
  g.mutate((cp) => { cp.mimic.nextRushAt = null; cp.sparks.forEach((e) => { e.nextMoveAt = cp.vt + FAR; e.nextAtkAt = cp.vt + FAR; }); });
  g.advance(M.SPARK_REFILL_MS);
  assert.equal(g.hz().enemies.length, 3);
});

test('stun freezes the walk and calls, raises the tier and the hop speed, third recovery loses', () => {
  const g = walkingThird(3);
  g.toOnVent();
  const zap = () => {
    g.place('p2', 'spine');
    g.place('p1', 'spine');
    g.ok('p1', 'strike', { targetId: 'android' });
    g.ok('p2', 'strike', { targetId: 'android' });
    g.advance(1000);
    g.ok('p1', 'strike', { targetId: 'android' });
  };
  g.place('p3', 'spine');
  g.ok('p3', 'beginCut');
  zap();
  assert.equal(g.and().state, 'SUPPRESSED');
  assert.equal(g.h.getSnapshot('p3').you.hold, null);
  assert.equal(code(g.cmd('p3', 'beginCut')), 'ANDROID_STUNNED');
  assert.equal(code(g.cmd('p1', 'strike', { targetId: 'android' })), 'COOLDOWN');
  g.advance(1000);
  assert.equal(code(g.cmd('p1', 'strike', { targetId: 'android' })), 'ANDROID_SUPPRESSED');
  g.advance(11000);
  assert.equal(g.and().tier, 1);
  assert.equal(g.and().recoveries, 1);
  assert.equal(g.and().nodeId, 'spine');
  assert.equal(g.and().nextStepInMs, M.HOP_MS[1], 'the hop starts over, so the vent can still be cut');
  assert.equal(g.cut('p2').landed, true);
  const l = makeHarness({ n: 2 }).toR3();
  for (let i = 0; i < 3; i += 1) {
    l.place('p1', 'mouth');
    l.place('p2', 'mouth');
    l.ok('p1', 'strike', { targetId: 'android' });
    l.ok('p2', 'strike', { targetId: 'android' });
    l.advance(1000);
    l.ok('p1', 'strike', { targetId: 'android' });
    l.run(12000);
  }
  assert.equal(l.hz().outcome, M.RECOVERED_X3_OUTCOME);
});

test('a failed call raises the tier: the next walk is faster', () => {
  const g = walkingThird(2);
  assert.equal(g.and().nextStepInMs, M.HOP_MS[0]);
  g.arrive();
  g.settleIdle();
  g.quiet();
  g.call('corner-b');
  assert.equal(g.and().nextStepInMs, M.HOP_MS[1]);
});

test('revive, spark sidestep, tracking immunity, PREP expiry rebuild, determinism', () => {
  const g = makeHarness({ n: 2 }).toR3();
  g.mutate((cp) => { g.seat(cp, 'p2').hp = 20; cp.attacks = [{ id: 'atk-1', kind: 'rush', nodeIds: ['hall'], hitAt: cp.vt + 100, evaded: ['p1'] }]; });
  g.advance(100);
  assert.equal(code(g.cmd('p2', 'move', { toNodeId: 'corner-a' })), 'PLAYER_DOWNED');
  g.ok('p1', 'revive', { targetId: 'p2' });
  g.advance(M.REVIVE_MS);
  assert.equal(g.h.getSnapshot('p2').you.hp, M.REVIVE_HP);
  g.mutate((cp) => {
    cp.sparks = [{ id: 'spark-9', serial: 9, nodeId: 'hall', health: 20, nextMoveAt: cp.vt + FAR, nextAtkAt: cp.vt }];
  });
  g.advance(1);
  const target = g.hz().attacks[0].targetId;
  g.advance(600);
  g.ok(target, 'sidestep');
  g.ok('p2', 'trackingState', { state: 'lost' });
  g.advance(M.TRACKING_IMMUNITY_DELAY_MS);
  assert.equal(g.h.getSnapshot('p2').you.trackingImmune, true);
  assert.equal(code(g.cmd('p2', 'strike', { targetId: 'spark-9' })), 'TRACKING_LOST');
  const l = makeHarness({ n: 2 });
  l.ok('p1', 'begin');
  l.h.setConnected('p2', false, l.now());
  l.advance(60000);
  assert.equal(l.h.expireSeats(['p2'], l.now()).lobbyReset, true);
  assert.equal(l.h.phase(), 'LOBBY');
  const run = () => { const d = walkingThird(3); d.advance(9000); return hash([d.h.getSnapshot('p1'), d.h.getLog()]); };
  assert.equal(run(), run());
});

// ----------------------------------------------------------------------------------------------- losses
function failThrice(g) {
  g.third();
  for (let t = 0; t < 3; t += 1) {
    g.arrive();
    if (t === 2) break;
    g.settleIdle();
    g.quiet();
    g.call(['corner-b', 'corner-a'][t]);
  }
}
test('every loss code, and each with a seat past grace', () => {
  for (const ghost of [false, true]) {
    const lose = (setup) => {
      const g = makeHarness({ n: 3 }).toR3();
      if (ghost) { g.h.setConnected('p3', false, g.now()); g.run(61000); }
      setup(g);
      return g.hz().outcome;
    };
    assert.equal(lose((g) => g.advance(M.ROUND_LIMIT_MS[2])), M.ROUND_TIME_UP_OUTCOME);
    assert.equal(lose((g) => {
      for (let i = 0; i < 3; i += 1) {
        g.mutate((cp) => { cp.boss.recoveries = 2; cp.boss.suppressedUntil = cp.vt + 500; });
        g.advance(500);
      }
    }), M.RECOVERED_X3_OUTCOME);
    if (!ghost) assert.equal(lose(failThrice), M.CALLS_X3_OUTCOME);
    else {
      // unsettled: a wrong third room still fails and the third failure is judged at once
      const g = makeHarness({ n: 3 }).toR3();
      g.pull('hall');
      g.pull('hall-fork');
      g.h.setConnected('p3', false, g.now());
      g.run(30000);
      g.mutate((cp) => { cp.mimic.failed = 2; });
      g.call('corner-a');
      g.arrive();
      assert.equal(g.hz().outcome, M.CALLS_X3_OUTCOME);
    }
  }
  const wipe = makeHarness({ n: 2 }).toR3();
  wipe.mutate((cp) => {
    for (const p of cp.players) p.hp = 20;
    cp.attacks = [{ id: 'atk-1', kind: 'rush', nodeIds: cp.players.map((p) => p.nodeId), hitAt: cp.vt + 500, evaded: [] }];
  });
  wipe.advance(500);
  assert.equal(wipe.hz().outcome, M.PARTY_WIPED_OUTCOME);
  const short = makeHarness({ n: 2 }).toR3();
  short.h.setConnected('p2', false, short.now());
  short.run(60000);
  assert.equal(short.h.phase(), 'R3');
  short.h.expireSeats(['p2'], short.now());
  assert.equal(short.hz().outcome, M.INSUFFICIENT_ROSTER_OUTCOME);
  for (const phase of [1, 2]) {
    const g = makeHarness({ n: 2 });
    g.ok('p1', 'begin');
    g.ok('p1', 'start');
    if (phase === 2) { g.mutate((cp) => { cp.sparks = []; }); g.ok('p1', 'reportMotion', { isStill: true }); g.ok('p1', 'skipBreather'); }
    g.mutate((cp) => { cp.sparks.forEach((e) => { e.nextMoveAt = cp.vt + FAR; e.nextAtkAt = cp.vt + FAR; }); });
    g.advance(M.ROUND_LIMIT_MS[0]);
    assert.equal(g.hz().outcome, M.ROUND_TIME_UP_OUTCOME);
  }
});

// ----------------------------------------------------------------------------------------------- lobby, errors, privacy
test('lobby and envelope errors, solo declared hard, no item, no extra inputs', () => {
  const solo = makeHarness({ n: 1 });
  assert.equal(solo.hz().soloNotice, 'solo: hard');
  assert.equal(solo.ok('p1', 'begin').soloNotice, 'solo: hard');
  const g = makeHarness({ n: 2 });
  assert.equal(code(g.cmd('p2', 'begin')), 'NOT_HOST');
  assert.equal(code(g.cmd('p1', 'start')), 'WRONG_PHASE');
  g.ok('p1', 'begin');
  assert.equal(code(g.cmd('p1', 'pickupItem', { itemId: 'x' })), 'ITEM_UNAVAILABLE');
  assert.equal(code(g.cmd('p1', 'dropItem', { itemId: 'x' })), 'ITEM_UNAVAILABLE');
  assert.equal(code(g.cmd('p1', 'reportMotion', {})), 'INVALID_COMMAND');
  g.ok('p1', 'start');
  assert.equal(code(g.cmd('p1', 'move', { toNodeId: 'yard' })), 'FORBIDDEN_NODE');
  assert.equal(code(g.cmd('p1', 'move', { toNodeId: 'mouth' })), 'NOT_ADJACENT');
  assert.equal(code(g.cmd('p1', 'strike', { targetId: 'android' })), 'NOT_FOUND');
  assert.equal(code(g.cmd('p1', 'sidestep')), 'NO_CHARGE');
  assert.equal(code(g.cmd('p1', 'revive', { targetId: 'p2' })), 'NOT_DOWNED');
  assert.equal(code(g.cmd('p1', 'cancelRevive')), 'NO_ACTIVE_REVIVE');
  assert.equal(code(g.cmd('p1', 'beginDefuse')), 'WRONG_PHASE');
});

test('the engine has no hardware-key, camera-shot, sound or receipt input anywhere', () => {
  const src = fs.readFileSync(require.resolve('./mimic-haunt.js'), 'utf8');
  assert.doesNotMatch(src, /volume|photo|audio|receipt|microphone|keydown|shutter/i);
  const g = makeHarness({ n: 2 }).toR3();
  assert.doesNotMatch(JSON.stringify(g.h.getSnapshot('p1')), /volume|photo|audio|receipt/i);
});

test('privacy: channel ids never reach another viewer or the public log', () => {
  const g = makeHarness({ n: 2 }).toR3();
  g.place('p1', 'hall');
  const hd = g.hold('p1', 'beginCall');
  assert.ok(JSON.stringify(g.h.getSnapshot('p1')).includes(hd.id), 'the owner sees it');
  for (const view of [g.h.getSnapshot('p2'), g.h.getSnapshot(null), g.h.getLog()]) assert.ok(!JSON.stringify(view).includes(hd.id));
  g.ok('p1', 'cancel', { channelId: hd.id });
  assert.ok(!JSON.stringify(g.h.getLog()).includes(hd.id));
  assert.equal(code(g.cmd('p2', 'holdAck', { channelId: hd.id })), 'NO_ACTIVE_HOLD');
});

test('checkpoint/restore mid-walk continues identically, restore(cp, realNow) rebases', () => {
  const a = walkingThird(2);
  const cp = a.h.checkpoint();
  const b = M.createMimicHaunt({ roomId: ROOM });
  b.restore(JSON.stringify(cp));
  const c = M.createMimicHaunt({ roomId: ROOM });
  c.restore(cp, 900000);
  a.h.advanceTo(a.now() + 8000);
  b.advanceTo(a.now() + 8000);
  c.advanceTo(908000);
  assert.equal(hash(b.getSnapshot('p1')), hash(a.h.getSnapshot('p1')));
  assert.equal(hash(c.getSnapshot('p1')), hash(a.h.getSnapshot('p1')));
});

test(`chunked advance equals one big advance over ${EQUIV_N} seeds (walks, tells, expiry, holds, stun)`, () => {
  for (let seed = 1; seed <= EQUIV_N; seed += 1) {
    let x = seed * 2654435761 >>> 0;
    const rnd = (k) => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return (x >>> 8) % k; };
    const n = 2 + rnd(5);
    const rooms = ['corner-a', 'corner-b', 'hall', 'mouth', 'tribute-door', 'hall-fork'];
    const make = () => {
      const g = makeHarness({ n, seed }).toR3(false);
      return g;
    };
    const a = make();
    const b = make();
    const nodes = a.ids.map(() => M.PLAYABLE_NODES[rnd(7)]);
    for (const g of [a, b]) a.ids.forEach((id, i) => g.place(id, nodes[i]));
    const script = Array.from({ length: 14 }, () => ({ wait: 500 + rnd(9000), pick: rnd(6), who: rnd(n), room: rooms[rnd(6)], cuts: [1 + rnd(700), 1 + rnd(700)] }));
    for (const s of script) {
      const pid = a.ids[s.who];
      const t = a.now() + s.wait;
      a.h.advanceTo(t);
      for (let at = b.now(); at < t; at += s.cuts[at % 2]) b.h.advanceTo(Math.min(t, at));
      b.h.advanceTo(t);
      a.advance(s.wait);
      b.advance(s.wait);
      const act = (g) => {
        if (s.pick === 0) { g.place(pid, s.room); return g.cmd(pid, 'beginCall'); }
        if (s.pick === 1) { g.place(pid, 'spine'); return g.cmd(pid, 'beginCut'); }
        if (s.pick === 2) { g.h.setConnected(pid, false, g.now()); return null; }
        if (s.pick === 3) return g.cmd(pid, 'strike', { targetId: 'android' });
        if (s.pick === 4) { g.h.expireSeats([pid], g.now()); return null; }
        g.place(pid, s.room);
        const r = g.cmd(pid, 'beginCall');
        const seen = [code(r)];
        if (r.ok) {
          for (let t = 0; t < M.CALL_MS; t += 500) { g.advance(500); seen.push(code(g.cmd(pid, 'holdAck', { channelId: r.channelId }))); }
          seen.push(code(g.cmd(pid, 'finishCall', { channelId: r.channelId })));
        }
        return seen;
      };
      assert.deepEqual(act(b), act(a), `seed ${seed}`);
      assert.equal(hash(b.h.checkpoint().mimic), hash(a.h.checkpoint().mimic), `seed ${seed}`);
    }
    assert.equal(hash(b.h.getSnapshot(a.ids[0])), hash(a.h.getSnapshot(a.ids[0])), `seed ${seed}`);
    assert.equal(hash(b.h.getLog()), hash(a.h.getLog()), `seed ${seed}`);
  }
});

// ----------------------------------------------------------------------------------------------- round 1 review
const downed = (g, pid) => g.mutate((cp) => { Object.assign(g.seat(cp, pid), { downed: true, hp: 0 }); });
const stopResume = (g) => { g.ok('p2', 'allStop'); g.ok('p1', 'resume'); };

test('P1-1/P2-1: a squatter cannot lock the call, breaker, capture or core; first finish wins, no cooldown for the rest', () => {
  const g = makeHarness({ n: 4 }).toR3();
  g.place('p4', 'corner-a');
  const squat = g.hold('p4', 'beginCall');
  g.place('p1', 'hall');
  const honest = g.hold('p1', 'beginCall');
  g.run(M.CALL_MS, [squat, honest]);
  g.ok('p1', 'finishCall', { channelId: honest.id });
  assert.equal(g.h.getSnapshot('p4').you.hold, null);
  assert.equal(g.h.getSnapshot('p4').you.holdReadyInMs, 0);
  g.arrive();
  g.settleIdle();
  g.pull('hall-fork');
  g.call('mouth');
  g.toOnVent();
  g.place('p4', 'spine');
  // p4 starts first and keeps acking; p2 starts beside it and finishes
  const race = (begin, ms) => {
    g.place('p2', 'spine');
    g.place('p3', 'spine');
    const who = begin === 'beginCut' ? 'p2' : 'p3';
    const holds = [g.hold('p4', begin), g.hold(who, begin)];
    g.run(ms, holds);
    g.ok(who, 'reportMotion', { isStill: true });
    const r = g.ok(who, begin.replace('begin', 'finish'), { channelId: holds[1].id });
    const loser = g.h.getSnapshot('p4').you;
    assert.equal(loser.hold, null, begin);
    assert.equal(loser.holdReadyInMs, 0, begin);
    return r;
  };
  assert.equal(race('beginCut', M.CUT_MS).landed, true);
  g.quiet();
  race('beginCapture', M.CAPTURE_MS);
  g.run(M.CORE_CLAIM_MS);
  race('beginCore', M.CORE_MS);
  assert.equal(g.hz().down.coreOut, true);
});

test('P1-2: late stops and host drops never run a winnable down window out', () => {
  for (const interrupt of [stopResume, (g) => { g.h.setConnected('p1', false, g.now()); g.h.setConnected('p1', true, g.now()); }]) {
    const g = makeHarness({ n: 2 }).toR3();
    g.downIt();
    g.quiet();
    g.place('p2', 'spine');
    g.run(14000);
    for (let i = 0; i < 12; i += 1) {
      let hd = g.h.getSnapshot('p2').you.hold; // a hold survives a host drop, not a stop
      if (!hd) { g.hold('p2', 'beginCapture'); hd = g.h.getSnapshot('p2').you.hold; }
      g.run(M.CAPTURE_MS - 10, [{ pid: 'p2', id: hd.id }]);
      interrupt(g);
      g.ok('p2', 'cancel', { channelId: hd.id }) ;
      g.run(M.HOLD_LEASE_MS * 2);
      interrupt(g);
    }
    assert.equal(g.calls().failed, 0);
    g.capture('p2');
    g.core('p2');
    assert.equal(g.hz().down.coreOut, true);
  }
});

test('P1-3: a partner who drops or goes down does not hand the cut to the caller; at 4 one seat cannot do it all', () => {
  for (const [n, lose] of [[2, (g, p) => g.h.setConnected(p, false, g.now())], [2, downed], [4, (g, p) => g.h.setConnected(p, false, g.now())]]) {
    const g = makeHarness({ n }).toR3();
    g.third();
    for (const p of g.ids.slice(1)) lose(g, p);
    g.place('p1', 'spine');
    assert.equal(code(g.cmd('p1', 'beginCut')), 'CALLER_CANNOT_CUT');
  }
});

test('P1-4: a stop or host drop gives back a try that could still be cut, never one already lost', () => {
  const interrupts = [stopResume, (g) => { g.h.setConnected('p1', false, g.now()); g.h.setConnected('p1', true, g.now()); }];
  for (const interrupt of interrupts) {
    const g = walkingThird(2);
    g.toOnVent();
    g.place('p2', 'spine');
    g.advance(g.and().nextStepInMs - M.CUT_MS - 1);
    interrupt(g);
    assert.equal(g.and().state, 'SEARCHING', '3001 ms left: still cuttable');
    const late = walkingThird(2);
    late.toOnVent();
    late.advance(late.and().nextStepInMs - M.CUT_MS);
    interrupt(late);
    assert.equal(late.and().state, 'WALKING', 'no cut can be finished any more');
    late.arrive();
    assert.equal(late.calls().failed, 1);
  }
  const held = walkingThird(2); // a live cut hold that will land counts, even with too little time for a new one
  held.toOnVent();
  held.place('p2', 'spine');
  held.advance(held.and().nextStepInMs - 3500);
  const hd = held.hold('p2', 'beginCut');
  held.run(1000, [hd]);
  held.ok('p1', 'allStop');
  held.ok('p1', 'resume');
  assert.equal(held.and().state, 'SEARCHING');
  const cooling = walkingThird(2); // the only allowed cutter is on cooldown too long
  cooling.toOnVent();
  cooling.place('p2', 'spine');
  const c = cooling.hold('p2', 'beginCut');
  cooling.run(M.CUT_MS, [c]);
  cooling.ok('p2', 'cancel', { channelId: c.id });
  stopResume(cooling);
  assert.equal(cooling.and().state, 'WALKING');
  const stunned = walkingThird(2);
  stunned.toOnVent();
  stunned.advance(M.HOP_MS[0] - 500);
  stunned.mutate((cp) => { cp.boss.suppressedUntil = cp.vt + 5000; });
  stopResume(stunned);
  assert.equal(stunned.and().path, null, 'voided: the hop starts over after a stun');
});

test('P1-4: a cooldown running out during a roster freeze does not hand back a lost try', () => {
  const g = walkingThird(3);
  g.toOnVent();
  g.h.setConnected('p3', false, g.now());
  g.mutate((cp) => { g.seat(cp, 'p3').goneMs = 59999; g.seat(cp, 'p2').holdCdUntil = cp.vt + 3000; cp.mimic.android.walk.nextStepAt = cp.vt + 5000; });
  g.advance(1);
  assert.equal(g.and().state, 'WALKING');
  g.advance(10000);
  assert.equal(g.and().state, 'WALKING');
});

// p3 and p4 never do anything
function idleTwo() {
  const g = makeHarness({ n: 4 }).toR3();
  g.run(M.IDLE_MS);
  g.downIt();
  g.quiet();
  return g;
}
const holdBoth = (g, a, b) => {
  g.place(a, 'spine');
  g.place(b, 'spine');
  const holds = [g.hold(a, 'beginDefuse'), g.hold(b, 'beginDefuse')];
  g.run(M.DEFUSE_MS, holds);
  return g.cmd(a, 'finishDefuse', { channelId: holds[0].id });
};

test('idle seat at 4+: after 45 s it stops counting, so two active seats can finish; acting brings it back', () => {
  const g = idleTwo();
  g.capture('p1');
  g.core('p1');
  assert.equal(g.hz().shutdown.required, 2);
  assert.equal(holdBoth(g, 'p1', 'p2').ok, true);
  assert.equal(g.h.phase(), 'COMPLETE');
  const back = idleTwo();
  back.ok('p3', 'move', { toNodeId: 'hall-fork' });
  back.place('p1', 'spine');
  assert.equal(code(back.cmd('p1', 'beginCapture')), 'ROLE_CONFLICT');
  back.capture('p3');
  back.core('p3');
  assert.equal(back.hz().shutdown.required, 2);
  back.ok('p4', 'move', { toNodeId: 'hall-fork' });
  assert.equal(back.hz().shutdown.required, 3);
  assert.equal(code(holdBoth(back, 'p1', 'p2')), 'HOLD_TOO_SHORT');
});

test('idle seat: 45 s exactly, on either clock; phone telemetry is not an action', () => {
  const at = (ms, fiddle = () => {}) => {
    const g = walkingThird(4);
    g.cut('p2');
    g.quiet();
    g.ok('p3', 'trackingState', { state: 'tracking' }); // telemetry
    g.mutate((cp) => { for (const p of ['p3', 'p4']) g.seat(cp, p).idleMs = M.IDLE_MS - ms; });
    fiddle(g);
    g.advance(ms - 1);
    g.ok('p3', 'reportMotion', { isStill: true });
    g.place('p1', 'spine');
    assert.equal(code(g.cmd('p1', 'beginCapture')), 'ROLE_CONFLICT');
    g.advance(1);
    g.ok('p1', 'beginCapture');
  };
  at(1000);
  at(1000, (g) => { g.ok('p3', 'trackingState', { state: 'lost' }); g.ok('p3', 'trackingState', { state: 'tracking' }); });
});

test('idle seat: stops, host drops, downed time and replays do not count or reset', () => {
  const idleMs = (g, p) => g.h.checkpoint().players.find((x) => x.id === p).idleMs;
  const g = makeHarness({ n: 3 }).toR3();
  g.run(1000);
  const base = idleMs(g, 'p3');
  g.ok('p2', 'allStop');
  g.advance(60000);
  g.ok('p1', 'resume');
  g.h.setConnected('p1', false, g.now());
  g.advance(30000);
  g.h.setConnected('p1', true, g.now());
  assert.equal(idleMs(g, 'p3'), base);
  downed(g, 'p3');
  g.run(5000);
  assert.equal(idleMs(g, 'p3'), base);
  g.ok('p2', 'move', { toNodeId: 'corner-a', commandId: 'again' });
  g.run(1000);
  g.cmd('p2', 'move', { toNodeId: 'corner-a', commandId: 'again' });
  assert.equal(idleMs(g, 'p2'), 1000);
  g.cmd('p2', 'move', { toNodeId: 'mouth' });
  assert.equal(idleMs(g, 'p2'), 1000, 'a refused command is not an action');
});

test('idle rule never reopens solo carry: two seats change nothing, and one active seat of three cannot finish', () => {
  const duo = makeHarness({ n: 2 }).toR3();
  duo.run(M.IDLE_MS);
  duo.third();
  duo.place('p1', 'spine');
  assert.equal(code(duo.cmd('p1', 'beginCut')), 'CALLER_CANNOT_CUT');
  duo.cut('p2');
  duo.quiet();
  duo.capture('p1');
  duo.core('p1');
  duo.mutate((cp) => { duo.seat(cp, 'p2').idleMs = M.IDLE_MS; });
  duo.place('p1', 'spine');
  const hd = duo.hold('p1', 'beginDefuse');
  duo.run(M.DEFUSE_MS, [hd]);
  assert.equal(code(duo.cmd('p1', 'finishDefuse', { channelId: hd.id })), 'HOLD_TOO_SHORT');
  const three = makeHarness({ n: 3 }).toR3();
  three.run(M.IDLE_MS);
  three.third();
  three.place('p1', 'spine');
  assert.equal(code(three.cmd('p1', 'beginCut')), 'CALLER_CANNOT_CUT', 'idle seats never hand the caller the cut');
  three.cut('p2');
  three.quiet();
  three.mutate((cp) => { three.seat(cp, 'p2').idleMs = M.IDLE_MS; });
  three.capture('p1');
  three.core('p1');
  three.mutate((cp) => { three.seat(cp, 'p2').idleMs = M.IDLE_MS; });
  three.place('p1', 'spine');
  const only = three.hold('p1', 'beginDefuse');
  three.run(M.DEFUSE_MS, [only]);
  assert.equal(three.hz().shutdown.creditMs, 0);
  assert.equal(three.hz().shutdown.required, 2);
  assert.equal(code(three.cmd('p1', 'finishDefuse', { channelId: only.id })), 'HOLD_TOO_SHORT');
});

test('P2-2: a drop shorter than the tell dodges neither a room tell nor a spark; a long drop is spared', () => {
  for (const [goneFor, hp] of [[1, 80], [M.ROOM_TELL_MS, 80], [M.ROOM_TELL_MS + 1, 100]]) {
    const g = makeHarness({ n: 2 }).toR3();
    g.mutate((cp) => { cp.attacks = [{ id: 'atk-1', kind: 'rush', nodeIds: ['hall'], hitAt: cp.vt + 2000, evaded: [] }]; });
    g.advance(2000 - goneFor);
    g.h.setConnected('p2', false, g.now());
    g.advance(goneFor);
    g.h.setConnected('p2', true, g.now());
    assert.equal(g.h.getSnapshot('p2').you.hp, hp, `gone ${goneFor}`);
  }
  const g = makeHarness({ n: 2 }).toR3();
  g.mutate((cp) => { cp.sparks = [{ id: 'spark-9', serial: 9, nodeId: 'hall', health: 20, nextMoveAt: cp.vt + FAR, nextAtkAt: cp.vt }]; });
  g.advance(1);
  const t = g.hz().attacks[0].targetId;
  g.advance(M.SPARK_TELL_MS - 1);
  g.h.setConnected(t, false, g.now());
  g.advance(1);
  g.h.setConnected(t, true, g.now());
  assert.equal(g.h.getSnapshot(t).you.hp, 90);
});

test('P2-3: one seat alone cannot stun a party, solo still can', () => {
  const g = makeHarness({ n: 3 }).toR3();
  g.place('p3', 'mouth');
  for (let i = 0; i < 12; i += 1) { g.ok('p3', 'strike', { targetId: 'android' }); g.advance(1000); }
  assert.equal(g.and().state, 'IDLE');
  assert.equal(g.and().recoveries, 0);
  const s = makeHarness({ n: 1 }).toR3();
  s.place('p1', 'mouth');
  for (let i = 0; i < 3; i += 1) { s.ok('p1', 'strike', { targetId: 'android' }); s.advance(1000); }
  assert.equal(s.and().state, 'SUPPRESSED');
});

test('P2-4: one stray moving sample passes, one every 510 ms breaks the capture', () => {
  const g = makeHarness({ n: 2 }).toR3();
  g.downIt();
  g.quiet();
  g.place('p1', 'spine');
  let hd = g.hold('p1', 'beginCapture');
  g.ok('p1', 'reportMotion', { isStill: false });
  g.run(510, [hd]);
  g.ok('p1', 'reportMotion', { isStill: false });
  assert.equal(g.h.getSnapshot('p1').you.hold, null);
  g.run(M.HOLD_LEASE_MS * 2);
  hd = g.hold('p1', 'beginCapture');
  g.run(500, [hd]);
  g.ok('p1', 'reportMotion', { isStill: false });
  g.run(1000, [hd]);
  g.ok('p1', 'reportMotion', { isStill: true });
  g.ok('p1', 'finishCapture', { channelId: hd.id });
});

test('revives of one target run side by side; the first to finish wins', () => {
  const g = makeHarness({ n: 3 }).toR3();
  downed(g, 'p3');
  g.ok('p1', 'revive', { targetId: 'p3' });
  g.advance(1000);
  g.ok('p2', 'revive', { targetId: 'p3' });
  g.advance(1900);
  g.ok('p1', 'cancelRevive'); // a squatter restarting just short of the finish blocks nobody
  g.ok('p1', 'revive', { targetId: 'p3' });
  g.advance(1100);
  assert.equal(g.h.getSnapshot('p3').you.downed, false);
  assert.equal(g.h.getSnapshot('p3').you.hp, M.REVIVE_HP);
  assert.equal(g.hz().revives.length, 0);
  assert.equal(code(g.cmd('p1', 'cancelRevive')), 'NO_ACTIVE_REVIVE');
  assert.ok(!g.h.getLog().some((e) => e.type === 'revive-cancelled' && e.reason === 'invalidated'), 'rivals are cleared, not left to lapse');
  g.advance(3000);
  assert.equal(g.h.getLog().filter((e) => e.type === 'revived').length, 1);
});

test('a dropped or walked-off hold cools down', () => {
  const g = makeHarness({ n: 2 }).toR3();
  g.place('p2', 'spine');
  g.ok('p2', 'beginCut');
  g.h.setConnected('p2', false, g.now());
  g.h.setConnected('p2', true, g.now());
  assert.equal(g.h.getSnapshot('p2').you.holdReadyInMs, 3000);
  g.run(3000);
  g.ok('p2', 'beginCut');
  g.ok('p2', 'move', { toNodeId: 'mouth' });
  assert.equal(g.h.getSnapshot('p2').you.holdReadyInMs, 3000);
});

test('finishDefuse needs everyone still holding, even with the credit full', () => {
  const g = makeHarness({ n: 2 }).toR3();
  g.downIt();
  g.quiet();
  g.capture('p1');
  g.core('p1');
  g.place('p1', 'spine');
  g.place('p2', 'spine');
  const a = g.hold('p1', 'beginDefuse');
  const b = g.hold('p2', 'beginDefuse');
  g.run(M.DEFUSE_MS, [a, b]);
  g.ok('p2', 'cancel', { channelId: b.id });
  assert.equal(code(g.cmd('p1', 'finishDefuse', { channelId: a.id })), 'DEFUSE_INCOMPLETE');
});

test('the down window freezes while a seat is past grace, and a stun only delays a rush', () => {
  const g = makeHarness({ n: 3 }).toR3();
  g.downIt();
  g.quiet();
  g.h.setConnected('p3', false, g.now());
  g.mutate((cp) => { g.seat(cp, 'p3').goneMs = 59000; });
  g.advance(1000);
  const frozen = g.hz().down.windowRemainingMs;
  g.run(M.DOWN_MS * 2);
  assert.equal(g.hz().down.windowRemainingMs, frozen);
  assert.equal(g.calls().failed, 0);
  const r = makeHarness({ n: 2 }).toR3();
  r.mutate((cp) => { cp.mimic.nextRushAt = cp.vt + 30000; cp.attacks = [{ id: 'atk-1', kind: 'rush', nodeIds: ['hall'], hitAt: cp.vt + 1500, evaded: [] }]; });
  r.place('p1', 'mouth');
  r.place('p2', 'mouth');
  r.ok('p1', 'strike', { targetId: 'android' });
  r.ok('p2', 'strike', { targetId: 'android' });
  r.advance(1000);
  r.ok('p1', 'strike', { targetId: 'android' });
  assert.equal(r.hz().attacks.length, 0);
  r.run(12000);
  assert.ok(r.h.getLog().some((e) => e.type === 'attack-started' && e.kind === 'rush'), 'the rush comes after the stun');
});

// ----------------------------------------------------------------------------------------------- review r2
// core pulled by `captor`, no sparks or tells, nobody idle yet
function coreOut(n, captor = n > 3 ? 'p3' : 'p1') {
  const g = makeHarness({ n }).toR3();
  g.downIt();
  g.quiet();
  g.capture(captor);
  g.core(captor);
  for (const p of g.ids) g.place(p, 'spine');
  awake(g);
  return g;
}
const idleMsOf = (g, p) => g.h.checkpoint().players.find((x) => x.id === p).idleMs;

test('r2 P1-1: from 3 seats one seat that keeps acting but skips the final hold cannot veto it; never fewer than two', () => {
  for (const [n, need] of [[2, 2], [3, 2], [4, 3], [6, 5], [8, 7]]) {
    const g = coreOut(n);
    assert.equal(g.hz().shutdown.required, need, `${n} seats`);
    const out = g.ids[n - 1];
    if (n > 2) g.ok(out, 'move', { toNodeId: 'mouth' }); // busy elsewhere, not idle
    const holds = g.ids.slice(0, need - 1).map((p) => g.hold(p, 'beginDefuse'));
    g.run(M.DEFUSE_MS, holds);
    assert.equal(g.hz().shutdown.creditMs, 0, `${n} seats: one holder short`);
    holds.push(g.hold(g.ids[need - 1], 'beginDefuse'));
    g.run(M.DEFUSE_MS, holds);
    g.ok('p1', 'finishDefuse', { channelId: holds[0].id });
    assert.equal(g.h.phase(), 'COMPLETE', `${n} seats`);
  }
});

test('r2: the capture limit applies from 4 current seats, not the count at begin', () => {
  const three = walkingThird(3);
  three.cut('p2');
  three.quiet();
  three.ok('p3', 'move', { toNodeId: 'corner-a' });
  three.capture('p1'); // the caller may capture at 3
  const shrunk = walkingThird(4);
  shrunk.cut('p2');
  shrunk.quiet();
  shrunk.ok('p3', 'move', { toNodeId: 'corner-a' });
  shrunk.place('p2', 'spine');
  assert.equal(code(shrunk.cmd('p2', 'beginCapture')), 'ROLE_CONFLICT');
  shrunk.h.setConnected('p4', false, shrunk.now());
  shrunk.h.expireSeats(['p4'], shrunk.now());
  shrunk.ok('p2', 'beginCapture');
});

test('r2 P2-1: an empty cancel is not an action', () => {
  const g = makeHarness({ n: 3 }).toR3();
  g.run(2000);
  const before = idleMsOf(g, 'p3');
  assert.equal(g.ok('p3', 'cancel').cancelled, false);
  assert.equal(idleMsOf(g, 'p3'), before);
});

test('r2 P2-2: a host drop gives back the try when the host is the only allowed cutter', () => {
  for (const n of [1, 2]) {
    for (const [left, state] of [[6000, 'SEARCHING'], [M.CUT_MS, 'WALKING']]) {
      const g = makeHarness({ n }).toR3();
      g.third(n === 1 ? 'p1' : 'p2');
      if (n === 1) g.run(M.SOLO_DELAY_MS);
      g.toOnVent();
      g.advance(g.and().nextStepInMs - left);
      g.h.setConnected('p1', false, g.now());
      assert.equal(g.and().state, state, `${n} seats, ${left} ms left`);
    }
  }
});

test('r2 P2-2: a stop gives the try back whether or not the duo partner is tracked', () => {
  for (const state of ['tracking', 'lost']) {
    const g = walkingThird(2);
    g.toOnVent();
    g.ok('p2', 'trackingState', { state });
    g.ok('p1', 'allStop');
    g.ok('p1', 'resume');
    assert.equal(g.and().state, 'SEARCHING', state);
  }
});

test('r2 P2-3: cooldowns freeze with the roster, so ALL-STOP cannot re-judge a lost try into a free one', () => {
  const g = walkingThird(3);
  g.toOnVent();
  g.h.setConnected('p3', false, g.now());
  g.mutate((cp) => { g.seat(cp, 'p3').goneMs = 59999; g.seat(cp, 'p2').holdCdUntil = cp.vt + 3000; cp.mimic.android.walk.nextStepAt = cp.vt + 5000; });
  g.advance(1);
  const cooldown = g.h.getSnapshot('p2').you.holdReadyInMs;
  g.advance(10000);
  assert.equal(g.h.getSnapshot('p2').you.holdReadyInMs, cooldown);
  g.ok('p2', 'allStop');
  g.ok('p1', 'resume');
  assert.equal(g.and().state, 'WALKING');
});

test('a roster freeze judges the walking try once: a later revive does not re-judge it', () => {
  const g = walkingThird(3);
  g.toOnVent();
  g.h.setConnected('p3', false, g.now());
  g.mutate((cp) => { g.seat(cp, 'p3').goneMs = 59999; Object.assign(g.seat(cp, 'p2'), { downed: true, hp: 0 }); });
  g.advance(1);
  g.mutate((cp) => { Object.assign(g.seat(cp, 'p2'), { downed: false, hp: 50 }); });
  g.advance(100);
  assert.equal(g.and().state, 'WALKING');
});

test('shutdown credit does not accrue while a seat is past grace', () => {
  const g = coreOut(3);
  const holds = [g.hold('p1', 'beginDefuse'), g.hold('p2', 'beginDefuse')];
  g.h.setConnected('p3', false, g.now());
  g.mutate((cp) => { g.seat(cp, 'p3').goneMs = 60000; });
  g.run(2000, holds);
  assert.equal(g.hz().shutdown.creditMs, 0);
});

test('a seat going idle lowers the holders needed at that exact moment, on a coarse clock too', () => {
  const g = coreOut(4);
  g.ok('p3', 'move', { toNodeId: 'mouth' });
  g.hold('p1', 'beginDefuse');
  g.hold('p2', 'beginDefuse');
  g.mutate((cp) => { g.seat(cp, 'p4').idleMs = M.IDLE_MS - 200; });
  g.advance(500);
  assert.equal(g.hz().shutdown.creditMs, 300);
});

test('the stop top-up counts the progress of a live capture hold', () => {
  const g = makeHarness({ n: 2 }).toR3();
  g.downIt();
  g.quiet();
  g.mutate((cp) => { cp.mimic.android.down.deadline = cp.vt + 5000; });
  g.place('p1', 'spine');
  const hd = g.hold('p1', 'beginCapture');
  g.run(1000, [hd]); // 4000 left, 3500 still needed
  stopResume(g);
  assert.equal(g.hz().down.windowRemainingMs, M.DOWN_RESUME_MIN_MS);
});

test('a live cut hold ending exactly as the android leaves is not given back', () => {
  const g = walkingThird(2);
  g.toOnVent();
  g.place('p2', 'spine');
  g.advance(g.and().nextStepInMs - M.CUT_MS);
  g.ok('p2', 'beginCut');
  stopResume(g);
  assert.equal(g.and().state, 'WALKING');
});

test('a second roster freeze in the same run also gives the try back', () => {
  const g = walkingThird(3);
  const freeze = () => {
    g.h.setConnected('p3', false, g.now());
    g.mutate((cp) => { g.seat(cp, 'p3').goneMs = 59999; });
    g.advance(1);
    assert.equal(g.and().state, 'SEARCHING');
    g.h.setConnected('p3', true, g.now());
    g.advance(1);
  };
  freeze();
  g.settleIdle();
  g.call('mouth');
  freeze();
});

test('moving samples: one from before the hold does not count, two exactly 1500 ms apart do', () => {
  const g = makeHarness({ n: 2 }).toR3();
  g.downIt();
  g.quiet();
  g.place('p1', 'spine');
  g.ok('p1', 'reportMotion', { isStill: false });
  g.advance(1);
  const hd = g.hold('p1', 'beginCapture');
  g.advance(100);
  g.ok('p1', 'reportMotion', { isStill: false });
  assert.notEqual(g.h.getSnapshot('p1').you.hold, null);
  g.run(M.CAPTURE_MS, [hd]);
  g.ok('p1', 'reportMotion', { isStill: false });
  assert.equal(g.h.getSnapshot('p1').you.hold, null);
});

test('a short drop does not dodge a spark for a seat that is not the host', () => {
  const g = makeHarness({ n: 2 }).toR3();
  g.mutate((cp) => {
    cp.sparks = [{ id: 'spark-9', serial: 9, nodeId: 'hall', health: 20, nextMoveAt: cp.vt + FAR, nextAtkAt: cp.vt + FAR }];
    cp.attacks = [{ id: 'atk-1', creatureId: 'spark-9', targetId: 'p2', nodeId: 'hall', hitAt: cp.vt + 1000 }];
  });
  g.advance(500);
  g.h.setConnected('p2', false, g.now());
  g.advance(500);
  g.h.setConnected('p2', true, g.now());
  assert.equal(g.h.getSnapshot('p2').you.hp, 90);
});

test('a duo stun needs the partner within 5000 ms', () => {
  const run = (at) => {
    const g = makeHarness({ n: 2 }).toR3();
    g.place('p1', 'mouth');
    g.place('p2', 'mouth');
    g.ok('p2', 'strike', { targetId: 'android', weapon: 'punch' });
    g.advance(2000);
    g.ok('p1', 'strike', { targetId: 'android' });
    g.advance(1500);
    g.ok('p1', 'strike', { targetId: 'android', weapon: 'punch' });
    g.advance(at - 3500);
    return g.ok('p1', 'strike', { targetId: 'android' }).suppressedNow; // 50 of p1's own inside the window
  };
  assert.equal(run(4999), true);
  assert.equal(run(5000), false);
  assert.equal(run(6000), false);
  const solo = makeHarness({ n: 2 }).toR3();
  solo.place('p1', 'mouth');
  for (let i = 0; i < 4; i += 1) { assert.equal(solo.ok('p1', 'strike', { targetId: 'android' }).suppressedNow, false); solo.advance(1000); }
});

// ----------------------------------------------------------------------------------------------- pacing bots
// R3 is played through the public commands. Human delays are guesses: reaction/think, per-hop walking, sidestep skill, wrong rooms.
const PROFILES = {
  careful: { react: [300, 900], think: [1000, 3000], hop: 1800, dodge: 0.85, wrong: 0 },
  ordinary: { react: [700, 3200], think: [3000, 9000], hop: 2800, dodge: 0.65, wrong: 0.1 },
  sloppy: { react: [1500, 5500], think: [6000, 15000], hop: 4000, dodge: 0.4, wrong: 0.3 },
};
function playBot(n, name, seed) {
  const prof = PROFILES[name];
  let x = (Math.imul(seed, 2654435761) ^ (n * 977)) >>> 0;
  const rnd = () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 4294967296; };
  const between = ([lo, hi]) => lo + Math.floor(rnd() * (hi - lo));
  const g = makeHarness({ n, seed, matchNonce: seed });
  const { h, ids } = g;
  g.ok('p1', 'begin');
  g.ok('p1', 'start');
  const bots = ids.map((id) => ({ id, hold: null, ackAt: 0, moveAt: 0, due: new Map(), seen: new Map() }));
  let plan = null; // the room the team wants to call from, per attempt
  let skip = 0;
  const caller = bots[0];
  const cutter = bots[n > 1 ? 1 : 0];
  const capturer = bots[n > 2 ? 2 : 0];
  // act only after the same intent has been there for a human delay
  const ready = (b, key, range) => {
    if (!b.due.has(key)) b.due.set(key, g.now() + between(range));
    return g.now() >= b.due.get(key);
  };
  const begin = (b, type) => {
    const r = g.cmd(b.id, type);
    if (r.ok) b.hold = { id: r.channelId, kind: type.slice(5), since: g.now() };
    return r;
  };
  const finish = (b, type) => { const r = g.cmd(b.id, type, { channelId: b.hold.id }); if (r.ok || r.error.code !== 'HOLD_TOO_SHORT') b.hold = null; return r; };
  const drop = (b) => { if (b.hold) { g.cmd(b.id, 'cancel', { channelId: b.hold.id }); b.hold = null; } };
  const go = (b, me, to) => {
    if (me.nodeId === to) return true;
    if (g.now() >= b.moveAt) {
      drop(b);
      g.cmd(b.id, 'move', { toNodeId: M.walkPath(me.nodeId, to)[1] });
      b.moveAt = g.now() + prof.hop;
    }
    return false;
  };
  let r3Start = null;
  let guard = 0;
  while (!['COMPLETE', 'FAILED'].includes(h.phase())) {
    assert.ok(++guard < 6000, `bot stuck ${n} ${name} ${seed}`);
    g.advance(250);
    const ph = h.phase();
    if (ph.startsWith('BREATHER')) { if (++skip > 8) { g.cmd('p1', 'skipBreather'); skip = 0; } continue; }
    if (ph === 'R3' && r3Start === null) r3Start = h.getNow();
    const v = h.getSnapshot(null);
    const z = v.haunt;
    const a = z.android;
    const down = z.down;
    for (const b of bots) {
      const me = v.players.find((p) => p.id === b.id);
      if (!me || me.downed) { b.hold = null; continue; }
      if (b.hold && !me.roles.includes(b.hold.kind.toLowerCase())) b.hold = null;
      if (b.hold && g.now() >= b.ackAt) { g.cmd(b.id, 'holdAck', { channelId: b.hold.id }); b.ackAt = g.now() + 500; }
      // tells: decide once per attack whether this hero reacts
      const aimed = z.attacks.find((t) => (t.kind ? t.nodeIds.includes(me.nodeId) : t.targetId === b.id));
      if (aimed && !b.hold) {
        if (!b.seen.has(aimed.id)) b.seen.set(aimed.id, rnd() < prof.dodge);
        if (b.seen.get(aimed.id) && aimed.hitInMs <= 500) g.cmd(b.id, 'sidestep');
      }
      const role = { calls: b === caller, cuts: b === cutter, captures: b === capturer };
      if (b.hold && b.hold.kind === 'Call') { if (g.now() - b.hold.since >= M.CALL_MS) finish(b, 'finishCall'); continue; }
      if (b.hold && b.hold.kind === 'Cut') {
        const held = g.now() - b.hold.since;
        if (held >= M.CUT_MS && (ph !== 'R3' || a.nodeId === 'spine')) finish(b, 'finishCut');
        else if (held >= M.CUT_MAX_MS - 250) drop(b);
        continue;
      }
      if (b.hold && b.hold.kind === 'Capture') {
        g.cmd(b.id, 'reportMotion', { isStill: true });
        if (g.now() - b.hold.since >= M.CAPTURE_MS) finish(b, 'finishCapture');
        continue;
      }
      if (b.hold && b.hold.kind === 'Core') { if (g.now() - b.hold.since >= M.CORE_MS) finish(b, 'finishCore'); continue; }
      if (b.hold && b.hold.kind === 'Defuse') { if (z.shutdown && z.shutdown.creditMs >= M.DEFUSE_MS) finish(b, 'finishDefuse'); continue; }

      const hurt = v.players.find((p) => p.downed);
      const sparks = z.enemies.slice().sort((p, q) => M.distMap(me.nodeId).get(p.nodeId) - M.distMap(me.nodeId).get(q.nodeId) || (p.id < q.id ? -1 : 1));
      const near = sparks.find((e) => M.distMap(me.nodeId).get(e.nodeId) <= 1);
      const swing = () => { if (near && ready(b, `hit ${near.id}`, prof.react)) { g.cmd(b.id, 'strike', { targetId: near.id }); b.due.delete(`hit ${near.id}`); return true; } return false; };
      const rescue = () => {
        if (!hurt || z.revives.some((q) => q.targetId === hurt.id)) return z.revives.some((q) => q.reviverId === b.id);
        const helper = bots.find((o) => { const s = v.players.find((p) => p.id === o.id); return s && !s.downed && !o.hold; });
        if (helper !== b) return false;
        if (M.distMap(me.nodeId).get(hurt.nodeId) > 1) go(b, me, hurt.nodeId);
        else if (ready(b, `revive ${hurt.id}`, prof.react)) g.cmd(b.id, 'revive', { targetId: hurt.id });
        return true;
      };
      if (z.revives.some((q) => q.reviverId === b.id)) continue;

      if (ph === 'R1' || ph === 'R2') {
        if (ph === 'R2' && role.calls && !z.calls.practice) {
          if (me.nodeId === 'mouth') go(b, me, 'spine');
          else if (ready(b, 'practice', prof.think)) begin(b, 'beginCall');
          continue;
        }
        if (rescue() || swing()) continue;
        if (sparks.length) go(b, me, sparks[0].nodeId);
        continue;
      }
      if (down && down.coreOut) {
        if (rescue()) continue;
        if (go(b, me, 'spine') && ready(b, 'defuse', prof.react)) begin(b, 'beginDefuse');
        continue;
      }
      if (down) {
        const mine = down.captured ? (b.id === down.captorId || down.coreOpenInMs === 0) : role.captures;
        if (mine) {
          if (go(b, me, 'spine') && ready(b, down.captured ? 'core' : 'cap', prof.react)) begin(b, down.captured ? 'beginCore' : 'beginCapture');
          continue;
        }
        if (rescue() || swing()) continue;
        if (n > 1) go(b, me, ['hall-fork', 'mouth', 'corner-b', 'tribute-door'][ids.indexOf(b.id) % 4]);
        continue;
      }
      // calling and cutting; a spark within reach gets hit first
      if (near && swing()) continue;
      const third = z.calls.next === 3;
      const walkingThird = third && (a.state === 'WALKING' || a.state === 'SUPPRESSED') && a.path;
      if (role.calls && (a.state === 'IDLE' || a.state === 'SEARCHING') && z.calls.soundsInMs === null) {
        if (!plan || plan.attempt !== z.calls.attemptId) {
          const legal = M.CALL_ROOMS.filter((r) => r !== a.nodeId && !z.calls.usedRooms.includes(r) && (z.calls.next !== 2 || M.SECOND_ROOMS.includes(r)));
          const good = third ? legal.filter((r) => M.crossesVent(a.nodeId, r)) : legal;
          const bad = legal.filter((r) => !good.includes(r));
          const pool = third && bad.length && rnd() < prof.wrong ? bad : good;
          plan = { attempt: z.calls.attemptId, room: pool[Math.floor(rnd() * pool.length)] };
        }
        if (go(b, me, plan.room) && a.state === 'IDLE' && ready(b, `call ${plan.attempt}`, prof.think)) begin(b, 'beginCall');
        continue;
      }
      if (role.cuts && (walkingThird || z.calls.soundsInMs !== null || (third && a.state !== 'VENTS'))) {
        if (!go(b, me, 'spine')) continue;
        const jam = z.enemies.find((e) => e.nodeId === 'spine');
        if (jam) { swing(); continue; }
        const vent = walkingThird ? a.path.indexOf('spine') : -1;
        const now = a.nodeId === 'spine';
        const soon = vent > 0 && a.path[a.path.indexOf(a.nodeId) + 1] === 'spine' && a.nextStepInMs !== null && a.nextStepInMs <= 1000;
        if (walkingThird && (now || soon) && ready(b, `cut ${z.calls.attemptId}`, prof.react)) begin(b, 'beginCut');
        else swing();
        continue;
      }
      if (rescue() || swing()) continue;
      // guards clear the breaker and the sparks, and otherwise do not bunch up
      if (role.calls) continue;
      const target = sparks.find((e) => e.nodeId === 'spine') || sparks[ids.indexOf(b.id) % (sparks.length || 1)];
      if (target) go(b, me, target.nodeId);
    }
  }
  const log = h.getLog();
  const hits = log.filter((e) => e.type === 'hit' && e.phase === 'R3');
  const dmg = hits.reduce((s, e) => s + (e.source === 'spark' ? 10 : 20), 0) / n;
  const boss = hits.filter((e) => e.source !== 'spark').length * 20 / n;
  return { win: h.phase() === 'COMPLETE', why: h.getSnapshot(null).haunt.outcome, ms: r3Start === null ? null : h.getNow() - r3Start, dmg, boss };
}

test(`pacing bots: every size 1-8, ${PACE_N} seeds each (table printed)`, { timeout: 900000 }, () => {
  const med = (a) => a.slice().sort((p, q) => p - q)[a.length >> 1];
  const table = {};
  for (let n = 1; n <= 8; n += 1) {
    for (const name of Object.keys(PROFILES)) {
      const runs = Array.from({ length: PACE_N }, (_, s) => playBot(n, name, s + 1));
      const wins = runs.filter((r) => r.win);
      const why = {};
      for (const r of runs.filter((q) => !q.win)) why[r.why] = (why[r.why] || 0) + 1;
      const row = {
        win: wins.length, minS: Math.round(Math.min(...wins.map((r) => r.ms)) / 1000), medS: Math.round(med(wins.map((r) => r.ms)) / 1000),
        dmg: Math.round(wins.reduce((p, r) => p + r.dmg, 0) / wins.length), bossDmg: Math.round(wins.reduce((p, r) => p + r.boss, 0) / wins.length),
        lost: JSON.stringify(why),
      };
      table[`${n} ${name}`] = row;
      console.log(`PACE N=${n} ${name.padEnd(8)} win ${row.win}/${PACE_N} min ${row.minS}s med ${row.medS}s dmg/hero ${row.dmg} (boss ${row.bossDmg}) lost ${row.lost}`);
    }
  }
  for (let n = 1; n <= 8; n += 1) {
    const o = table[`${n} ordinary`];
    const c = table[`${n} careful`];
    assert.ok(c.win >= PACE_N * 0.9, `careful can win at ${n}: ${c.win}`);
    assert.ok(o.win >= PACE_N * (n === 1 ? 0.75 : 0.9), `ordinary wins at ${n}: ${o.win}`);
    assert.ok(table[`${n} sloppy`].win >= PACE_N * 0.6, `sloppy wins at ${n}: ${table[`${n} sloppy`].win}`);
    assert.ok(o.medS >= 90 && o.medS <= 180, `ordinary median at ${n}: ${o.medS}`);
    assert.ok(o.dmg > 0, `ordinary takes damage at ${n}`);
  }
});
