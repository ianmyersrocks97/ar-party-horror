'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const S = require('./scarecrow-haunt.js');

const EQUIV_N = Math.max(50, Number(process.env.SCARECROW_EQUIV_N) || 50);
const PACE_N = Math.max(40, Number(process.env.SCARECROW_PACE_N) || 40);
const ROOM = 'minotaur-room-a';
const FAR = 1e9;
const DEG = Math.PI / 180;
const R = Math.SQRT1_2;
const yawQ = (yaw) => [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)];
// Yaw that looks from `from` to `to` (identity looks along -Z, +90 deg about +Y looks along -X).
const yawTo = (from, to) => Math.atan2(-(to[0] - from[0]), -(to[2] - from[2]));

// ----------------------------------------------------------------------------------------------- harness
function game(players = 2, opts = {}) {
  const ids = Array.from({ length: players }, (_, i) => `p${i + 1}`);
  const h = S.createScarecrowHaunt(Object.assign({ roomId: ROOM, seed: 7, matchNonce: 3, startAt: 0 }, opts));
  for (const id of ids) h.addPlayer({ id });
  const g = { h, ids, now: 0, seq: 0 };
  g.cmd = (pid, type, f = {}) => h.dispatch(pid, { type, commandId: `c${++g.seq}`, stopGeneration: h.getStopGeneration(), ...f }, g.now);
  g.snap = (pid = ids[0]) => h.getSnapshot(pid);
  g.sc = () => g.snap().haunt.scarecrow;
  g.you = (pid) => g.snap(pid).you;
  g.watcher = () => g.sc().watcherId;
  g.tells = (kind = 'scythe') => g.snap().haunt.attacks.filter((a) => a.kind === kind);
  g.positions = () => h.checkpoint().opts.positions;
  // A pose 1 m beside the seat's node, turned `off` degrees away from the scarecrow.
  g.pose = (pid, off = 0, extra = {}) => {
    const p = g.positions()[g.you(pid).nodeId];
    const at = [p[0] + 0.9, 1.4, p[2] + 0.4];
    const yaw = yawTo(at, g.positions()[g.sc().nodeId]) + off * DEG;
    return h.reportPose(pid, { position: at, rotation: yawQ(yaw), trackingState: 'tracking', ...extra }, g.now);
  };
  g.advance = (ms) => { g.now += ms; h.advanceTo(g.now); };
  // Advance with heartbeats: `aim` seats stay on the scarecrow, `away` seats look elsewhere, holds are acknowledged.
  g.run = (ms, { aim = [], away = [], holds = [] } = {}) => {
    let left = ms;
    while (left > 0) {
      for (const id of aim) g.pose(id, 0);
      for (const id of away) g.pose(id, 180);
      for (const hd of holds) g.cmd(hd.pid, 'holdAck', { channelId: hd.id });
      const step = Math.min(500, left);
      g.advance(step);
      left -= step;
    }
  };
  g.mutate = (fn) => { const cp = h.checkpoint(); fn(cp); h.restore(cp); };
  // Test shortcuts: `still` roots the scarecrow for good; `unroot` ends its root on the next millisecond.
  g.still = () => { g.mutate((cp) => { cp.scare.rootUntil = FAR; }); return g; };
  g.unroot = () => { g.mutate((cp) => { cp.scare.rootUntil = cp.vt + 1; }); g.advance(1); };
  g.begin = () => {
    assert.equal(g.cmd('p1', 'begin').ok, true);
    for (const id of ids) g.pose(id, 180);
    assert.equal(g.cmd('p1', 'start').ok, true);
    return g;
  };
  // Clear R1 and R2 by fiat and stand every seat in the scarecrow's room at R3 t+0. quiet: no crows.
  g.r3 = (quiet = true) => {
    g.begin();
    g.mutate((cp) => { cp.crows = []; cp.attacks = []; });
    g.advance(1);
    assert.equal(g.h.phase(), 'BREATHER_1');
    g.cmd('p1', 'skipBreather');
    g.mutate((cp) => { cp.crows = []; cp.attacks = []; cp.rd.wave = 2; cp.scare.knots = 1; });
    g.advance(1);
    assert.equal(g.h.phase(), 'BREATHER_2');
    g.cmd('p1', 'skipBreather');
    assert.equal(g.h.phase(), 'R3');
    g.mutate((cp) => {
      if (quiet) { cp.crows = []; cp.attacks = []; cp.rd.nextVolleyAt = FAR; }
      for (const p of cp.players) p.nodeId = 'mouth';
    });
    return g;
  };
  g.cut = (pid, type = 'beginCut') => g.cmd(pid, type, { attemptId: g.sc().attemptId });
  g.finish = (pid, channelId, type = 'finishCut') => g.cmd(pid, type, { attemptId: g.sc().attemptId, channelId });
  g.log = (type) => h.getLog().filter((e) => e.type === type);
  return g;
}

// ----------------------------------------------------------------------------------------------- gaze math
test('forward is (-2(xz+wy), -2(yz-wx), -(1-2(x^2+y^2))) for hand-computed quaternions', () => {
  const near = (q, want) => S.forwardOf(q).forEach((v, i) => assert.ok(Math.abs(v - want[i]) < 1e-9, `${q} -> ${S.forwardOf(q)} != ${want}`));
  near([0, 0, 0, 1], [0, 0, -1]); // north (-Z): identity
  near([0, R, 0, R], [-1, 0, 0]); // west (-X): +90 deg about +Y
  near([0, 1, 0, 0], [0, 0, 1]); // south (+Z): 180 deg
  near([0, -R, 0, R], [1, 0, 0]); // east (+X): -90 deg about +Y
  near([R, 0, 0, R], [0, 1, 0]); // up: +90 deg about +X
  near([-R, 0, 0, R], [0, -1, 0]); // down
  near([0, 1.05 * R, 0, 1.05 * R], [-1, 0, 0]); // length inside 0.9-1.1 is normalised
  for (const bad of [[0, 0, 0, 0], [0, 0, 0, 1.2], [0, 0, 0, 0.8], [0, 0, 1], null, 'x', [NaN, 0, 0, 1], [0, Infinity, 0, 1], [0, 0, 0, '1']]) {
    assert.equal(S.forwardOf(bad), null, String(bad));
  }
});

test('each compass direction is on target only for the target in that direction', () => {
  const dirs = { north: [[0, 0, 0, 1], [0, 0, -3]], west: [[0, R, 0, R], [-3, 0, 0]], south: [[0, 1, 0, 0], [0, 0, 3]], east: [[0, -R, 0, R], [3, 0, 0]] };
  for (const [name, [q]] of Object.entries(dirs)) {
    for (const [other, [, target]] of Object.entries(dirs)) assert.equal(S.aimedAt([0, 0, 0], S.forwardOf(q), target, 25), name === other, `${name} at ${other}`);
  }
  assert.equal(S.aimedAt([0, 0, 0], S.forwardOf([R, 0, 0, R]), [0, 0, -3], 25), false); // up
  assert.equal(S.aimedAt([0, 0, 0], S.forwardOf([-R, 0, 0, R]), [0, 0, -3], 25), false); // down
});

test('cone table: 24/26/31/33 deg, the 60 deg near ring, the skip and the pitch limit', () => {
  assert.equal(S.GAZE_TAKE_HALF_ANGLE_DEG, 25);
  assert.equal(S.GAZE_KEEP_HALF_ANGLE_DEG, 32);
  assert.equal(S.GAZE_STALE_MS, 1500);
  const at = (deg, d, limit) => S.aimedAt([0, 1.4, 0], S.forwardOf(yawQ(deg * DEG)), [0, 0, -d], limit);
  for (const sign of [1, -1]) {
    assert.equal(at(sign * 24, 3, 25), true);
    assert.equal(at(sign * 26, 3, 25), false);
    assert.equal(at(sign * 31, 3, 32), true);
    assert.equal(at(sign * 33, 3, 32), false);
    assert.equal(at(sign * 59, 0.5, 25), true);
    assert.equal(at(sign * 61, 0.5, 25), false);
  }
  assert.equal(at(180, 0.29, 25), true);
  assert.equal(at(180, 0.31, 25), false);
  const pitched = (y) => S.aimedAt([0, 0, 0], [0, y, -Math.sqrt(1 - y * y)], [0, 0, -3], 25);
  assert.equal(pitched(0.69), true);
  assert.equal(pitched(-0.69), true);
  assert.equal(pitched(0.71), false);
  assert.equal(pitched(-0.71), false);
});

// ----------------------------------------------------------------------------------------------- engine gaze
test('a missing, malformed or non-finite pose never counts and never throws', () => {
  const g = game(2).r3().still();
  const p = g.positions().mouth;
  const good = { position: [p[0], 1.4, p[2] + 1], rotation: [0, 0, 0, 1], trackingState: 'tracking' };
  const bad = [undefined, null, 5, 'pose', [], {}, { trackingState: 'tracking' }, { ...good, rotation: undefined }, { ...good, position: undefined },
    { ...good, rotation: [0, 0, 0] }, { ...good, rotation: [NaN, 0, 0, 1] }, { ...good, rotation: [0, 0, 0, Infinity] }, { ...good, rotation: [0, 0, 0, 3] },
    { ...good, position: [NaN, 0, 0] }, { ...good, position: [0, 0] }, { ...good, position: ['1', 0, 1] }, { ...good, trackingState: 'limited' },
    { ...good, trackingState: undefined }];
  for (const sample of bad) {
    g.h.reportPose('p1', good, g.now);
    assert.equal(g.watcher(), 'p1');
    const r = g.h.reportPose('p1', sample, g.now); // the newest sample wins
    assert.equal(r.accepted, false, JSON.stringify(sample));
    assert.equal(g.watcher(), null, JSON.stringify(sample));
    g.mutate((cp) => { cp.players[0].eye = 0; });
  }
  assert.equal(g.h.reportPose('nobody', good, g.now).error.code, 'UNKNOWN_PLAYER');
  for (const real of [NaN, undefined, -5, Infinity]) assert.doesNotThrow(() => g.h.reportPose('p1', good, real));
});

test('staleness: 1500 ms still watches, 1501 does not; a 1000 ms heartbeat holds without a gap', () => {
  const g = game(2).r3();
  g.pose('p1');
  g.advance(1500);
  assert.equal(g.watcher(), 'p1');
  g.advance(1);
  assert.equal(g.watcher(), null);

  const b = game(2).r3();
  const creaks = b.log('creak').length;
  for (let i = 0; i < 7; i += 1) { b.pose('p1'); b.advance(1000); assert.equal(b.watcher(), 'p1'); }
  assert.equal(b.log('watch-taken').length, 1);
  assert.equal(b.log('creak').length, creaks);
});

test('only the room of the scarecrow or one hop from it can watch', () => {
  const g = game(2).r3();
  g.mutate((cp) => { cp.players[0].nodeId = 'spine'; cp.players[1].nodeId = 'hall-fork'; });
  g.pose('p2');
  assert.equal(g.watcher(), null); // two hops from mouth
  g.pose('p1');
  assert.equal(g.watcher(), 'p1');
});

// ----------------------------------------------------------------------------------------------- eyes and the watch
test('eye limit: watched at 7999, blinded at 8000, creak with no successor', () => {
  const g = game(2).r3();
  g.unroot();
  g.pose('p1');
  g.run(7999, { aim: ['p1'] });
  assert.equal(g.watcher(), 'p1');
  assert.equal(g.you('p1').eyeMs, 7999);
  assert.equal(g.tells().length, 0);
  g.advance(1);
  assert.equal(g.watcher(), null);
  assert.equal(g.you('p1').blinded, true);
  assert.equal(g.tells().length, 1);
  assert.equal(g.tells()[0].hitInMs, 1500);
});

test('handover happens in the same millisecond, with no creak', () => {
  const g = game(3).r3();
  g.unroot();
  g.pose('p2');
  g.advance(100);
  g.pose('p1');
  g.advance(100);
  g.pose('p3');
  const creaks = g.log('creak').length;
  g.run(7800, { aim: ['p1', 'p2', 'p3'] });
  assert.equal(g.watcher(), 'p1'); // p2's eyes ran out; p1 has been on target longer than p3
  const taken = g.log('watch-taken').map((e) => e.playerId);
  assert.deepEqual(taken, ['p2', 'p1']);
  assert.equal(g.log('creak').length, creaks);
});

test('eyes refill after 4000 ms off the watch, not 3999; a blinded seat must look away once', () => {
  const g = game(2).r3().still();
  g.pose('p1');
  g.run(5000, { aim: ['p1'] });
  g.pose('p1', 180);
  g.run(3999, { away: ['p1'] });
  assert.equal(g.you('p1').eyeMs, 5000);
  g.advance(1);
  assert.equal(g.you('p1').eyeMs, 0);

  g.pose('p1');
  g.run(8000, { aim: ['p1'] });
  assert.equal(g.you('p1').blinded, true);
  g.run(12000, { aim: ['p1'] }); // a phone propped on the scarecrow never watches again
  assert.equal(g.watcher(), null);
  assert.equal(g.you('p1').lookAway, true);
  g.pose('p1', 180);
  g.pose('p1');
  assert.equal(g.watcher(), 'p1');
});

test('quick glances cannot beat the 8 s limit: taking the watch costs 1000 ms', () => {
  const g = game(2).r3().still();
  let glances = 0;
  for (let i = 0; i < 20 && !g.you('p1').blinded; i += 1) {
    g.pose('p1');
    glances += 1;
    g.advance(50);
    g.pose('p1', 180);
    g.advance(3000); // just short of a rest
  }
  assert.equal(glances, 8);
  g.pose('p1');
  assert.equal(g.watcher(), null);
});

test('a two-degree cone wobble inside the keep angle keeps the watch; a new taker needs 25', () => {
  const g = game(2).r3();
  g.pose('p1', 28);
  assert.equal(g.watcher(), null);
  g.pose('p1', 20);
  g.pose('p1', 31);
  assert.equal(g.watcher(), 'p1');
  g.pose('p1', 34);
  assert.equal(g.watcher(), null);
});

// ----------------------------------------------------------------------------------------------- start and gaze-ready
test('start needs gaze-ready seats: clear error before, works once poses arrive in PREP', () => {
  for (const [n, need] of [[1, 1], [2, 2], [5, 2]]) {
    const g = game(n);
    assert.equal(g.h.reportPose('p1', { position: [0, 0, 0], rotation: [0, 0, 0, 1], trackingState: 'tracking' }, 0).gazeReady, false); // before begin
    const b = g.cmd('p1', 'begin');
    assert.equal(b.soloNotice, n === 1 ? 'solo: hard' : null);
    for (let i = 0; i < need - 1; i += 1) g.pose(g.ids[i]);
    g.h.reportPose(g.ids[need - 1], { position: [1, 1, 1], trackingState: 'tracking' }, 0); // no rotation
    const r = g.cmd('p1', 'start');
    assert.equal(r.error.code, 'NO_GAZE_POSE');
    assert.match(r.error.message, /ready/);
    assert.equal(g.h.phase(), 'PREP');
    g.advance(600000); // PREP has no clock: a late phone is not a softlock
    g.pose(g.ids[need - 1]);
    assert.deepEqual(g.snap().haunt.gazeReadyIds, g.ids.slice(0, need));
    assert.equal(g.cmd('p1', 'start').ok, true);
    assert.equal(g.h.phase(), 'R1');
  }
});

test('a party whose phones stop reporting gaze mid-run ends, never sticks', () => {
  const g = game(3).r3();
  g.advance(400000);
  assert.equal(g.h.phase(), 'FAILED');
  assert.equal(g.sc().outcome, 'SCARECROW_AT_GATE_X3');
});

// ----------------------------------------------------------------------------------------------- creak, hop, scythe
test('a watch cancels the creak; the next creak is a fresh 1500 ms', () => {
  const g = game(2).r3();
  g.unroot();
  g.advance(999);
  assert.equal(g.tells()[0].hitInMs, 501);
  g.pose('p1');
  assert.equal(g.tells().length, 0);
  assert.equal(g.sc().nodeId, 'mouth');
  g.pose('p1', 180);
  assert.equal(g.tells()[0].hitInMs, 1500);
});

test('the hop scythes both nodes; sidestep is per seat; targetId only in the named seat own view', () => {
  const g = game(4).r3();
  g.mutate((cp) => { cp.players[1].nodeId = 'spine'; cp.players[2].nodeId = 'hall-fork'; });
  g.unroot();
  const [tell] = g.tells();
  assert.deepEqual(tell.nodeIds, ['mouth', 'spine']);
  assert.equal(g.h.getSnapshot(null).haunt.attacks[0].targetId, undefined);
  assert.equal(g.tells()[0].targetId, 'p1');
  assert.equal(g.h.getSnapshot('p3').haunt.attacks[0].targetId, undefined);
  assert.equal(g.cmd('p1', 'sidestep').error.code, 'TOO_EARLY');
  assert.equal(g.cmd('p3', 'sidestep').error.code, 'NO_CHARGE');
  g.advance(1000);
  assert.equal(g.cmd('p1', 'sidestep').ok, true);
  assert.equal(g.h.getSnapshot('p1').haunt.attacks[0].targetId, undefined);
  assert.equal(g.h.getSnapshot('p2').haunt.attacks[0].targetId, 'p2');
  g.advance(600);
  assert.equal(g.sc().nodeId, 'spine');
  assert.deepEqual(g.ids.map((id) => g.you(id).hp), [100, 80, 100, 80]);
});

test('three gate arrivals lose; the first two send it back to mouth, rooted', () => {
  const g = game(2).r3();
  g.mutate((cp) => { for (const p of cp.players) p.nodeId = 'corner-b'; });
  g.unroot();
  while (!g.sc().gates) g.advance(100);
  assert.equal(g.sc().nodeId, 'mouth');
  assert.ok(g.sc().rootedMs > 0);
  g.advance(100000);
  assert.equal(g.h.phase(), 'FAILED');
  assert.equal(g.sc().outcome, S.GATE_OUTCOME);
});

// ----------------------------------------------------------------------------------------------- knots, shriek, win
test('cut credit only accrues while watched; short finishes are refused; the watched finish works unwatched', () => {
  const g = game(2).r3();
  const r = g.cut('p2');
  assert.equal(r.ok, true, JSON.stringify(r));
  const holds = [{ pid: 'p2', id: r.channelId }];
  g.run(1000, { holds }); // rooted in the grace, but not watched: no credit in multiplayer
  assert.equal(g.you('p2').hold.creditMs, 0);
  g.pose('p1');
  g.run(3999, { aim: ['p1'], holds });
  assert.equal(g.you('p2').hold.creditMs, 3999);
  assert.equal(g.finish('p2', r.channelId).error.code, 'HOLD_TOO_SHORT');
  g.advance(1);
  g.pose('p1', 180);
  g.run(500, { holds });
  assert.equal(g.finish('p2', r.channelId).ok, true);
  assert.equal(g.sc().knots, 1);
  assert.equal(g.sc().hp, 150);
});

function cutOnce(g, cutter, watcher) {
  g.pose(watcher, 180);
  g.pose(watcher);
  const r = g.cut(cutter);
  assert.equal(r.ok, true, JSON.stringify(r));
  g.run(4000, { aim: [watcher], holds: [{ pid: cutter, id: r.channelId }] });
  return g.finish(cutter, r.channelId);
}

test('the shriek blinds everyone and the next knot unlocks on the public countdown', () => {
  for (const [n, lock, blind] of [[2, 24000, 1400], [4, 31000, 4400]]) {
    const g = game(n).r3();
    assert.equal(cutOnce(g, 'p2', 'p1').ok, true);
    assert.equal(g.watcher(), null);
    assert.equal(g.sc().shriekMs, blind);
    assert.equal(g.sc().knotLockMs, lock);
    assert.equal(g.tells().length, 1); // the root ended with the shriek
    g.run(blind - 1, { aim: ['p1'] });
    assert.equal(g.watcher(), null);
    g.advance(1);
    assert.equal(g.watcher(), 'p1');
    g.mutate((cp) => { cp.scare.nextCreakAt = FAR; });
    g.advance(lock - blind - 1);
    g.mutate((cp) => { for (const p of cp.players) p.nodeId = cp.scare.nodeId; });
    assert.equal(g.cut('p2').error.code, 'KNOT_LOCKED');
    g.advance(1);
    assert.equal(g.cut('p2').ok, true);
  }
});

test('a hop ends the cut; only the duo keeps the frayed knot', () => {
  for (const [n, kept] of [[2, 2000], [3, 0]]) {
    const g = game(n).r3();
    g.unroot();
    g.pose('p1');
    const r = g.cut('p2');
    g.run(2000, { aim: ['p1'], holds: [{ pid: 'p2', id: r.channelId }] });
    g.pose('p1', 180);
    g.run(1500, { holds: [{ pid: 'p2', id: r.channelId }] });
    assert.equal(g.you('p2').hold, null);
    assert.equal(g.sc().nodeId, 'spine');
    assert.equal(g.log('hold-cancelled').at(-1).reason, 'target-left');
    g.mutate((cp) => { for (const p of cp.players) p.nodeId = 'spine'; });
    assert.equal(g.cut('p2').error.code, 'COOLDOWN');
    g.advance(3000);
    g.mutate((cp) => { cp.scare.nodeId = 'spine'; for (const p of cp.players) p.nodeId = 'spine'; });
    const again = g.cut('p2');
    assert.equal(again.ok, true, JSON.stringify(again));
    assert.equal(g.you('p2').hold.creditMs, kept);
  }
});

test('solo: a 4000 ms watch roots it for 6000 ms, enough to cut; 3999 does not', () => {
  for (const [watch, rooted] of [[4000, 6000], [3999, 0]]) {
    const g = game(1).r3();
    g.unroot();
    g.pose('p1');
    g.run(watch, { aim: ['p1'] });
    const r = g.cut('p1');
    assert.equal(r.ok, true);
    assert.equal(g.sc().rootedMs, rooted);
    g.run(4000, { holds: [{ pid: 'p1', id: r.channelId }] });
    assert.equal(g.finish('p1', r.channelId).ok, rooted > 0);
  }
});

test('in a multiplayer party one seat alone never cuts a knot', () => {
  const g = game(2).r3();
  g.pose('p1');
  g.run(3000, { aim: ['p1'] });
  const r = g.cut('p1'); // the watcher starts cutting: busy, so the watch is gone
  assert.equal(g.watcher(), null);
  g.run(1400, { aim: ['p1'], holds: [{ pid: 'p1', id: r.channelId }] });
  assert.equal(g.you('p1').hold.creditMs, 0);
});

test('a partner who idles cannot be carried, even with a phone propped on the scarecrow', () => {
  for (const off of [180, 0]) { // phone face away, or propped pointing at the start node
    const g = game(2).r3();
    const p = g.positions().mouth;
    const at = [p[0] - 0.9, 1.4, p[2] + 0.4];
    const prop = { position: at, rotation: yawQ(yawTo(at, p) + off * DEG), trackingState: 'tracking' };
    let hold = null;
    while (g.h.phase() === 'R3' && g.now < 400000) {
      g.h.reportPose('p2', prop, g.now);
      const me = g.you('p1');
      const node = g.sc().nodeId;
      if (!me.hold) {
        hold = null;
        if (me.nodeId !== node) g.cmd('p1', 'move', { toNodeId: g.h.getGraph().get(me.nodeId).connections.includes(node) ? node : 'spine' });
        g.pose('p1', me.blinded || me.lookAway ? 180 : 0);
        if (g.sc().knotLockMs === 0 && g.watcher() === 'p2') {
          const r = g.cut('p1', g.sc().knots < 3 ? 'beginCut' : 'beginPull');
          if (r.ok) hold = r.channelId;
        }
      } else {
        g.cmd('p1', 'holdAck', { channelId: hold });
        if (me.hold.remainingMs === 0) g.finish('p1', hold, g.sc().knots < 3 ? 'finishCut' : 'finishPull');
      }
      g.advance(250);
    }
    assert.equal(g.h.phase(), 'FAILED', `off ${off}: knots ${g.sc().knots}`);
    assert.ok(g.sc().knots < 3);
  }
});

// ----------------------------------------------------------------------------------------------- crows, revive
test('crows dive at the watcher, die to one sword or two punches, and are reachable within one hop', () => {
  const g = game(4).r3(false).still();
  g.pose('p3');
  g.mutate((cp) => { cp.players.find((p) => p.id === 'p4').nodeId = 'corner-a'; cp.rd.nextVolleyAt = cp.vt + 1; });
  g.advance(1);
  const crows = g.snap().haunt.enemies;
  assert.equal(crows.length, S.volleySize(4));
  const dive = g.tells('dive')[0];
  assert.equal(dive.targetId, 'p3');
  assert.equal(g.cmd('p4', 'strike', { targetId: crows[0].id }).error.code, 'OUT_OF_RANGE');
  assert.equal(g.cmd('p1', 'strike', { targetId: crows[0].id, weapon: 'punch' }).dead, false);
  assert.equal(g.cmd('p1', 'strike', { targetId: crows[0].id, weapon: 'punch' }).error.code, 'COOLDOWN');
  assert.equal(g.cmd('p2', 'strike', { targetId: crows[0].id, weapon: 'punch' }).dead, true);
  assert.equal(g.watcher(), 'p3');
});

test('a crow peck does 10, breaks neither the watch nor a cut; the pull is immune', () => {
  const g = game(3).r3(false);
  g.mutate((cp) => { cp.scare.rootUntil = FAR; cp.rd.nextVolleyAt = cp.vt + 100; });
  g.pose('p1');
  const r = g.cut('p2');
  g.run(1700, { aim: ['p1'], holds: [{ pid: 'p2', id: r.channelId }] });
  assert.equal(g.you('p1').hp, 90);
  assert.equal(g.watcher(), 'p1');
  assert.ok(g.you('p2').hold);

  g.mutate((cp) => { cp.scare.knots = 3; cp.scare.knotUnlockAt = 0; cp.holds = []; cp.attacks = []; cp.crows = []; cp.rd.nextVolleyAt = FAR; });
  assert.equal(g.cut('p3', 'beginPull').ok, true);
  g.mutate((cp) => {
    cp.attacks = [
      { id: 'd', kind: 'dive', crowId: 'x', targetId: 'p3', hitAt: cp.vt + 10, startedAt: cp.vt, gen: 0 },
      { id: 's', kind: 'scythe', nodeIds: ['mouth', 'spine'], evaded: [], hitAt: cp.vt + 10, startedAt: cp.vt, gen: 0 },
    ];
    cp.scare.watch = null;
    for (const p of cp.players) p.gaze = null;
  });
  g.advance(20);
  assert.equal(g.you('p3').hp, 100);
});

test('with no watcher the dives rotate; a downed friend is revived in 3000 ms at 50 HP', () => {
  const g = game(3).r3(false);
  g.mutate((cp) => { cp.scare.rootUntil = FAR; cp.rd.nextVolleyAt = cp.vt + 1; });
  const targets = [];
  for (let i = 0; i < 4; i += 1) {
    g.advance(i ? 6000 : 100);
    targets.push(g.tells('dive')[0].targetId);
  }
  for (let i = 1; i < targets.length; i += 1) assert.notEqual(targets[i], targets[i - 1]);
  g.mutate((cp) => { cp.players[1].downed = true; cp.players[1].hp = 0; cp.crows = []; cp.attacks = []; cp.rd.nextVolleyAt = FAR; });
  assert.equal(g.cmd('p2', 'sidestep').error.code, 'PLAYER_DOWNED');
  assert.equal(g.cmd('p1', 'revive', { targetId: 'p2' }).ok, true);
  g.advance(3000);
  assert.equal(g.you('p2').hp, 50);
});

// ----------------------------------------------------------------------------------------------- loss codes and roster
test('ROUND_TIME_UP and PARTY_WIPED', () => {
  const g = game(2).begin();
  g.mutate((cp) => { cp.crows.forEach((c) => { c.nextDiveAt = FAR; }); });
  g.advance(300000);
  assert.equal(g.snap().haunt.scarecrow.outcome, S.ROUND_TIME_UP_OUTCOME);

  const w = game(2).begin();
  w.mutate((cp) => { for (const p of cp.players) p.hp = 10; });
  w.advance(20000);
  assert.equal(w.sc().outcome, S.PARTY_WIPED_OUTCOME);
});

test('the watcher leaving hands over at that millisecond; expiry below two seats fails', () => {
  const g = game(3).r3().still();
  g.pose('p2');
  g.pose('p3');
  g.h.setConnected('p2', false, g.now);
  assert.equal(g.watcher(), 'p3');
  g.h.setConnected('p2', true, g.now);
  assert.equal(g.watcher(), 'p3');
  g.h.setConnected('p2', false, g.now);
  g.h.setConnected('p3', false, g.now);
  g.advance(60000);
  g.h.expireSeats(['p2', 'p3'], g.now);
  assert.equal(g.h.phase(), 'FAILED');
  assert.equal(g.sc().outcome, S.INSUFFICIENT_ROSTER_OUTCOME);
});

test('an unsettled roster freezes scarecrow, eyes and credit, and refuses objective commands', () => {
  const g = game(3).r3();
  g.pose('p1');
  g.h.setConnected('p3', false, g.now);
  g.run(2000, { aim: ['p1'] });
  g.mutate((cp) => { cp.players[2].goneMs = 60000; });
  assert.equal(g.cut('p2').error.code, 'ROSTER_UNSETTLED');
  const before = [g.you('p1').eyeMs, g.sc().nodeId, g.sc().rootedMs, g.log('creak').length];
  g.run(20000, { aim: ['p1'] });
  assert.deepEqual([g.you('p1').eyeMs, g.sc().nodeId, g.sc().rootedMs, g.log('creak').length], before);
  assert.equal(g.h.phase(), 'R3');
});

test('ALL-STOP mid-creak keeps eye time, and resume tells the creak again for the full 1500 ms', () => {
  const g = game(2).r3();
  g.unroot();
  g.pose('p1');
  g.run(3000, { aim: ['p1'] });
  g.pose('p1', 180);
  assert.equal(g.tells().length, 1);
  g.advance(900);
  g.cmd('p2', 'allStop');
  g.pose('p1'); // ignored while stopped
  g.advance(60000);
  assert.equal(g.cmd('p1', 'resume').ok, true);
  assert.equal(g.watcher(), null);
  assert.equal(g.tells()[0].hitInMs, 1500);
  assert.equal(g.sc().rootedMs, 0);
  assert.equal(g.you('p1').eyeMs, 3000);
  g.pose('p1');
  assert.equal(g.watcher(), 'p1');
  assert.equal(g.tells().length, 0);
});

test('ALL-STOP and host loss with no creak open root it 3000 ms', () => {
  for (const [stop, go] of [[(g) => g.cmd('p2', 'allStop'), (g) => g.cmd('p1', 'resume')],
    [(g) => g.h.setConnected('p1', false, g.now), (g) => g.h.setConnected('p1', true, g.now)]]) {
    const g = game(2).r3();
    g.unroot();
    g.pose('p2');
    stop(g);
    g.advance(5000);
    go(g);
    assert.equal(g.sc().rootedMs, 3000);
    assert.equal(g.tells().length, 0);
  }
});

test('host drop freezes and cancels holds; the thaw roots it', () => {
  const g = game(3).r3();
  g.pose('p1');
  const r = g.cut('p2');
  assert.equal(r.ok, true);
  g.h.setConnected('p1', false, g.now);
  assert.equal(g.you('p2').hold, null);
  g.advance(100000);
  assert.equal(g.sc().nodeId, 'mouth');
  g.h.setConnected('p1', true, g.now);
  assert.equal(g.sc().rootedMs >= 3000, true);
  assert.equal(g.you('p2').holdReadyInMs, 0);
});

test('tracking loss drops watch and holds at once; all-blind starts nothing new but an open creak resolves', () => {
  const g = game(2).r3();
  g.unroot();
  g.pose('p1');
  g.h.setTrackingState('p1', 'tracking', g.now); // a good sample must not clear anything
  assert.equal(g.watcher(), 'p1');
  g.h.setTrackingState('p1', 'lost', g.now);
  g.h.setTrackingState('p2', 'lost', g.now);
  assert.equal(g.watcher(), null);
  assert.equal(g.tells().length, 1);
  g.advance(1500);
  assert.equal(g.sc().nodeId, 'spine');
  assert.equal(g.you('p1').hp, 80);
  const creaks = g.log('creak').length;
  g.advance(50000);
  assert.equal(g.log('creak').length, creaks);
  assert.equal(g.sc().nodeId, 'spine');
  g.advance(300000);
  assert.equal(g.sc().outcome, S.ROUND_TIME_UP_OUTCOME);
});

// ----------------------------------------------------------------------------------------------- commands and privacy
test('command errors', () => {
  const g = game(3);
  const code = (pid, type, f) => g.cmd(pid, type, f).error.code;
  assert.equal(code('p2', 'begin'), 'NOT_HOST');
  assert.equal(code('p1', 'start'), 'WRONG_PHASE');
  assert.equal(code('p1', 'move', { toNodeId: 'corner-a' }), 'NOT_STARTED');
  g.r3();
  assert.equal(code('p1', 'begin'), 'WRONG_PHASE');
  for (const type of ['reportGaze', 'reportPose', 'reportMotion']) assert.equal(code('p1', type, { still: true }), 'UNKNOWN_COMMAND');
  assert.equal(code('p1', 'strike', { targetId: 'scarecrow' }), 'BOSS_IMMUNE');
  assert.equal(code('p1', 'strike', { targetId: 'crow-99' }), 'NOT_FOUND');
  assert.equal(code('p1', 'strike', {}), 'INVALID_COMMAND');
  assert.equal(code('p1', 'move', { toNodeId: 'attic' }), 'UNKNOWN_NODE');
  assert.equal(code('p1', 'move', { toNodeId: 'cellar-mouth' }), 'FORBIDDEN_NODE');
  assert.equal(code('p1', 'move', { toNodeId: 'hall' }), 'NOT_ADJACENT');
  assert.equal(code('p1', 'pickupItem', { itemId: 'x' }), 'ITEM_UNAVAILABLE');
  assert.equal(code('p1', 'dropItem', { itemId: 'x' }), 'ITEM_UNAVAILABLE');
  assert.equal(code('p1', 'revive', { targetId: 'p2' }), 'NOT_DOWNED');
  assert.equal(code('p1', 'cancelRevive'), 'NO_ACTIVE_REVIVE');
  assert.equal(code('p1', 'holdAck', {}), 'NO_ACTIVE_HOLD');
  assert.equal(code('p1', 'beginCut', { attemptId: 'attempt-0' }), 'STALE_ATTEMPT');
  assert.equal(code('p1', 'beginPull', { attemptId: g.sc().attemptId }), 'KNOTS_REMAIN');
  assert.equal(code('p1', 'skipBreather'), 'WRONG_PHASE');
  assert.equal(code('p1', 'resume'), 'NOT_STOPPED');
  const r = g.cut('p2');
  assert.equal(g.cut('p2').error.code, 'ALREADY_CHANNELLING');
  assert.equal(code('p2', 'sidestep'), 'ALREADY_CHANNELLING');
  assert.equal(code('p2', 'holdAck', {}), 'INVALID_COMMAND');
  assert.equal(code('p2', 'holdAck', { channelId: 'hold-0' }), 'STALE_CHANNEL');
  assert.equal(code('p2', 'finishCut', { attemptId: g.sc().attemptId }), 'INVALID_COMMAND');
  assert.equal(g.finish('p2', 'hold-0').error.code, 'STALE_CHANNEL');
  assert.equal(g.cmd('p2', 'cancel', { channelId: r.channelId }).ok, true);
  assert.equal(g.cut('p2').error.code, 'COOLDOWN');
  g.mutate((cp) => { cp.scare.knots = 3; });
  assert.equal(g.cut('p3').error.code, 'KNOTS_DONE');
  g.mutate((cp) => { cp.players[2].nodeId = 'spine'; cp.scare.knots = 0; });
  assert.equal(g.cut('p3').error.code, 'WRONG_NODE');
  const gen = g.h.getStopGeneration();
  g.cmd('p1', 'allStop');
  assert.equal(g.h.dispatch('p1', { type: 'move', commandId: 'old', stopGeneration: gen, toNodeId: 'spine' }, g.now).error.code, 'STALE_GENERATION');
});

test('a cut is capped at 20 s and a pull at 8 s of wall time', () => {
  for (const [begin, cap] of [['beginCut', 20000], ['beginPull', 8000]]) {
    const g = game(3).r3();
    g.mutate((cp) => { cp.scare.knots = begin === 'beginPull' ? 3 : 0; cp.scare.rootUntil = FAR; });
    const r = g.cut('p2', begin);
    const holds = [{ pid: 'p2', id: r.channelId }];
    g.run(cap - 1, { holds });
    assert.ok(g.you('p2').hold);
    g.advance(1);
    assert.equal(g.you('p2').hold, null);
  }
});

test('no pose, rotation or position ever reaches a view or a log', () => {
  const g = game(2).r3();
  const sample = { position: [8.314159, 1.271828, 5.161803], rotation: [0.012345, 0.00123, 0.000456, 0.99992], trackingState: 'tracking' };
  g.h.reportPose('p1', sample, g.now);
  assert.ok(JSON.stringify(g.h.checkpoint()).includes('8.314159')); // the secret really is held
  const seen = JSON.stringify([g.h.getSnapshot('p1'), g.h.getSnapshot('p2'), g.h.getSnapshot(null), g.h.getDirectorSnapshot(), g.h.getLog(), g.h.getPrivateLog()]);
  for (const s of ['8.314159', '1.271828', '5.161803', '"fwd"', '"gaze"', 'rotation']) assert.ok(!seen.includes(s), s);
});

test('replayed commands run once; default positions can be rebound and begin refuses a missing one', () => {
  const g = game(2).r3();
  const cmd = { type: 'move', commandId: 'same', stopGeneration: g.h.getStopGeneration(), toNodeId: 'spine' };
  assert.equal(g.h.dispatch('p1', cmd, g.now).ok, true);
  assert.equal(g.h.dispatch('p1', cmd, g.now).replayed, true);
  assert.equal(g.log('player-moved').length, 1);

  const b = game(1);
  b.h.setPositions({ mouth: [NaN, 0, 0] });
  assert.equal(b.cmd('p1', 'begin').error.code, 'INVALID_LAYOUT');
  b.h.setPositions({ mouth: [1, 0, 1] });
  assert.equal(b.cmd('p1', 'begin').ok, true);
});

test('a seat expiring in PREP rebuilds a lobby that works', () => {
  const g = game(2);
  g.cmd('p1', 'begin');
  g.h.setConnected('p2', false, 0);
  g.now = 61000;
  assert.equal(g.h.expireSeats(['p2'], g.now).lobbyReset, true);
  assert.equal(g.h.phase(), 'LOBBY');
  assert.equal(g.cmd('p1', 'begin').ok, true);
  g.pose('p1');
  assert.equal(g.cmd('p1', 'start').ok, true);
});

// ----------------------------------------------------------------------------------------------- review r1 regressions
// p1 is blinded while its phone stays aimed at the scarecrow.
function blinded(players = 2) {
  const g = game(players).r3().still();
  g.pose('p1');
  g.run(8000, { aim: ['p1'] });
  assert.equal(g.you('p1').lookAway, true);
  return g;
}

test('r1 P1-1: only a real turn of 32 deg counts as looking away, not a lost packet, reconnect, blip, ALL-STOP or a hop', () => {
  const nothing = {
    'a 1.6 s packet gap': (g) => g.advance(1600),
    'a reconnect': (g) => { g.h.setConnected('p1', false, g.now); g.h.setConnected('p1', true, g.now); },
    'a tracking blip': (g) => { g.h.setTrackingState('p1', 'limited', g.now); g.h.setTrackingState('p1', 'tracking', g.now); },
    'ALL-STOP': (g) => { g.cmd('p1', 'allStop'); g.cmd('p1', 'resume'); },
    'a bad sample': (g) => g.pose('p1', 0, { trackingState: 'limited' }),
  };
  for (const [name, f] of Object.entries(nothing)) {
    const g = blinded();
    f(g);
    g.pose('p1');
    g.advance(5000);
    g.pose('p1');
    assert.equal(g.you('p1').lookAway, true, name);
    assert.equal(g.watcher(), null, name);
  }
  // the scarecrow walks out of the cone of a phone that never moved
  const g = blinded();
  const p = g.positions().mouth;
  const fixed = { position: [p[0] + 0.9, 1.4, p[2] + 0.4], rotation: yawQ(yawTo([p[0] + 0.9, 1.4, p[2] + 0.4], p)), trackingState: 'tracking' };
  g.h.setPositions({ mouth: [p[0] + 5, p[1], p[2] + 0.4] }); // now directly behind that camera
  g.h.reportPose('p1', fixed, g.now);
  assert.equal(g.you('p1').onTarget, false);
  assert.equal(g.you('p1').lookAway, true);
  for (const [deg, still] of [[31, true], [-31, true], [33, false], [-33, false]]) {
    const t = blinded();
    t.pose('p1', deg);
    assert.equal(t.you('p1').lookAway, still, `${deg} deg`);
  }
});

test('r1 P2-2: within 0.3 m of its spot, turning around is looking away', () => {
  const g = game(2).r3().still();
  const m = g.positions().mouth;
  const say = (yaw) => g.h.reportPose('p1', { position: [m[0], 1.4, m[2] + 0.1], rotation: yawQ(yaw * DEG), trackingState: 'tracking' }, g.now);
  say(0);
  for (let i = 0; i < 9; i += 1) { g.advance(1000); say(0); }
  assert.equal(g.you('p1').lookAway, true);
  say(180);
  assert.equal(g.you('p1').lookAway, false);
});

test('r1 P2-1: two may stare; a third pair of eyes makes it lash out, at 7500 ms summed (5000 ms for 6+ seats)', () => {
  const two = game(3).r3().still();
  two.run(20000, { aim: ['p1', 'p2'] });
  assert.equal(two.sc().crowded, false);
  assert.equal(two.sc().lashInMs, 7500);

  for (const [n, limit] of [[3, 7500], [5, 7500], [6, 5000]]) {
    const g = game(n).r3().still();
    const stare = ['p1', 'p2', 'p3'];
    g.run(3000, { aim: stare });
    assert.equal(g.sc().crowded, true);
    assert.equal(g.sc().lashInMs, limit - 3000);
    g.pose('p3', 180);
    g.run(400, { aim: ['p1', 'p2'] }); // the total waits (all of this is inside the first 8 s of eyes)
    assert.equal(g.sc().lashInMs, limit - 3000);
    g.run(limit - 3000 - 1, { aim: stare });
    assert.equal(g.tells('lash').length, 0);
    g.advance(1);
    const [tell] = g.tells('lash');
    assert.equal(tell.hitInMs, 1500);
    assert.deepEqual(tell.nodeIds.slice().sort(), ['mouth', 'spine']);
    assert.equal(tell.targetId, 'p1'); // own view, for the host's sidestep
    g.run(1000, { aim: stare });
    assert.equal(g.cmd('p2', 'sidestep').ok, true);
    g.run(500, { aim: stare });
    assert.deepEqual(g.ids.slice(0, 3).map((id) => g.you(id).hp), [80, 100, 80]);
    assert.equal(g.sc().nodeId, 'mouth'); // watched all along: it hits without moving
    assert.ok(g.watcher());
  }
});

test('r1 P2-1: ALL-STOP and host loss do not dodge a lash', () => {
  for (const [stop, go] of [[(g) => g.cmd('p2', 'allStop'), (g) => g.cmd('p1', 'resume')],
    [(g) => g.h.setConnected('p1', false, g.now), (g) => g.h.setConnected('p1', true, g.now)]]) {
    const g = game(3).r3().still();
    g.run(7500, { aim: ['p1', 'p2', 'p3'] });
    g.advance(1400);
    stop(g);
    assert.equal(g.sc().crowded, false);
    g.advance(9000);
    go(g);
    assert.equal(g.tells('lash')[0].hitInMs, 1500);
    g.advance(1500);
    assert.equal(g.you('p2').hp, 80);
  }
});

test('r2 P1-1: a propped phone cannot be rested by taking the watch off it; a real turn clears it', () => {
  const g = game(2).r3().still();
  g.pose('p2');
  g.run(7000, { aim: ['p2'] });
  g.cmd('p1', 'allStop');
  g.cmd('p1', 'resume');
  g.pose('p1');
  g.run(4500, { aim: ['p1', 'p2'] }); // p2 rests its eyes without moving the phone
  g.pose('p1', 180);
  assert.equal(g.watcher(), 'p2');
  g.run(2000, { aim: ['p2'], away: ['p1'] });
  g.pose('p1', 180);
  g.cmd('p1', 'allStop');
  g.cmd('p1', 'resume');
  g.pose('p2');
  assert.equal(g.you('p2').lookAway, true);
  assert.equal(g.watcher(), null);
  g.pose('p2', 180);
  g.pose('p2');
  assert.equal(g.you('p2').lookAway, false);
});

test('r1 P2-3: a host drop keeps the creak and tells it again in full once, so repeated drops cannot stop a hop; promotion too', () => {
  const g = game(3).r3();
  g.unroot();
  for (const left of [1500, 100]) { // the second drop gets only the time that was left
    g.advance(1400);
    g.h.setConnected('p1', false, g.now);
    g.advance(2000);
    g.h.setConnected('p1', true, g.now);
    assert.equal(g.tells()[0].hitInMs, left);
    assert.equal(g.sc().rootedMs, 0);
  }
  g.advance(100);
  assert.equal(g.sc().nodeId, 'spine');

  const x = game(3).r3();
  x.unroot();
  x.advance(1000);
  x.h.setConnected('p1', false, x.now);
  x.advance(61000);
  assert.equal(x.h.expireSeats(['p1'], x.now).hostResumed, true);
  assert.equal(x.h.getSnapshot('p2').haunt.attacks.find((a) => a.kind === 'scythe').hitInMs, 1500);
});

test('r1 P2-5: the knot countdown waits while nobody can track', () => {
  const g = game(1).r3();
  assert.equal(cutSolo(g).ok, true);
  g.advance(1000);
  const left = g.sc().knotLockMs;
  g.h.setTrackingState('p1', 'lost', g.now);
  g.advance(100000);
  assert.equal(g.sc().knotLockMs, left);
  g.h.setTrackingState('p1', 'tracking', g.now);
  g.advance(1000);
  assert.equal(g.sc().knotLockMs, left - 1000);
});

function cutSolo(g) {
  g.pose('p1');
  g.run(4000, { aim: ['p1'] });
  const r = g.cut('p1');
  g.run(4000, { holds: [{ pid: 'p1', id: r.channelId }] });
  return g.finish('p1', r.channelId);
}

test('r1 P2-6: with nobody watching, crow targets do not show who lost tracking, and the blind seat is not hurt', () => {
  const run = (lose) => {
    const g = game(4).r3(false).still();
    g.mutate((cp) => { cp.rd.nextVolleyAt = cp.vt + 2500; });
    const seen = [];
    for (let i = 0; i < 90; i += 1) {
      if (i === 2 && lose) g.h.setTrackingState('p3', 'lost', g.now);
      g.advance(500);
      seen.push(JSON.stringify(['p1', 'p2', 'p4', null].map((id) => g.h.getSnapshot(id))));
    }
    return { g, seen };
  };
  const a = run(false);
  const b = run(true);
  assert.deepEqual(b.seen, a.seen);
  assert.ok(a.g.you('p3').hp < 100); // it really was targeted
  assert.equal(b.g.you('p3').hp, 100);
});

test('r1 P2-8: attempt ids keep counting across rounds, so a late command stays stale', () => {
  const g = game(2).begin();
  const seen = [g.sc().attemptId];
  g.mutate((cp) => { cp.crows = []; cp.attacks = []; });
  g.advance(1);
  g.cmd('p1', 'skipBreather');
  seen.push(g.sc().attemptId);
  g.mutate((cp) => { cp.crows = []; cp.attacks = []; cp.rd.wave = 2; cp.scare.knots = 1; });
  g.advance(1);
  g.cmd('p1', 'skipBreather');
  seen.push(g.sc().attemptId);
  assert.equal(g.h.phase(), 'R3');
  assert.equal(new Set(seen).size, 3, seen.join());
  g.mutate((cp) => { for (const p of cp.players) p.nodeId = 'mouth'; });
  assert.equal(g.cmd('p2', 'beginCut', { attemptId: seen[1] }).error.code, 'STALE_ATTEMPT');
});

test('r1 P2-9: within 1.5 m aiming down at its feet counts; looking away, up, or down from further does not', () => {
  const at = (d, y, ahead = true) => S.aimedAt([0, 1.4, d], [0, y, (ahead ? -1 : 1) * Math.sqrt(1 - y * y)], [0, 0, 0], 25);
  assert.equal(at(1.0, -0.85), true);
  assert.equal(at(1.49, -0.75), true);
  assert.equal(at(1.51, -0.75), false);
  assert.equal(at(1.0, -0.85, false), false); // straight away from it
  assert.equal(at(1.0, 0.85), false); // ceiling
  assert.equal(S.aimedAt([0, 1.4, 1], [0, -1, 0], [0, 0, 0], 25), false); // straight down, no heading
});

test('r1 P2-10: the Watcher remaining eye time is public', () => {
  const g = game(2).r3().still();
  assert.equal(g.sc().eyeLeftMs, null);
  g.pose('p1');
  g.run(3000, { aim: ['p1'] });
  assert.equal(g.h.getSnapshot(null).haunt.scarecrow.eyeLeftMs, 5000);
});

test('revives of one friend run side by side; the first to finish wins, the rest drop quietly', () => {
  const g = game(3).r3().still();
  g.mutate((cp) => { cp.players[1].downed = true; cp.players[1].hp = 0; });
  assert.equal(g.cmd('p1', 'revive', { targetId: 'p2' }).ok, true);
  g.advance(2900);
  assert.equal(g.cmd('p3', 'revive', { targetId: 'p2' }).ok, true); // a squatter cannot hold the slot
  g.advance(100);
  assert.equal(g.you('p2').hp, 50);
  assert.deepEqual(g.snap().haunt.revives, []);
  g.advance(10000);
  assert.deepEqual(g.log('revived').map((e) => e.by), ['p1']);
  assert.equal(g.cmd('p3', 'revive', { targetId: 'p2' }).error.code, 'NOT_DOWNED');
});

// ----------------------------------------------------------------------------------------------- determinism
function script(seed, chunk) {
  const n = 1 + (seed % 4);
  // Two seeds in three start at R3 so the watch, creaks, volleys, holds and expiry are all exercised.
  const g = seed % 3 ? game(n, { seed, matchNonce: seed }).r3(false) : game(n, { seed, matchNonce: seed }).begin();
  if (seed % 3) g.mutate((cp) => { for (const p of cp.players) p.hp = 30; }); // so that someone goes down and is revived
  let x = seed * 2654435761 >>> 0;
  const rnd = (m) => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return Math.floor((x / 2 ** 32) * m); };
  for (let i = 0; i < 260; i += 1) {
    const pid = g.ids[rnd(n)];
    const what = rnd(16);
    if (g.h.phase() === 'STOPPED' && rnd(2)) g.cmd(g.h.getHost(), 'resume');
    const me = g.you(pid);
    const sc = g.sc();
    if (what < 4) g.pose(pid, what === 0 ? 180 : rnd(30));
    else if (what === 4) g.cut(pid, sc.knots < sc.knotsNeeded ? 'beginCut' : 'beginPull');
    else if (what === 5 && me.hold) g.finish(pid, me.hold.id, me.hold.kind.endsWith('cut') ? 'finishCut' : 'finishPull');
    else if (what === 6 && g.snap(pid).haunt.strikeTargets[0]) g.cmd(pid, 'strike', { targetId: g.snap(pid).haunt.strikeTargets[0] });
    else if (what === 7) g.cmd(pid, 'move', { toNodeId: sc.nodeId });
    else if (what === 8) g.cmd(pid, 'sidestep');
    else if (what === 9) g.h.setConnected(pid, !me.connected, g.now);
    else if (what === 10) g.cmd('p1', 'skipBreather');
    else if (what === 11) for (const id of g.ids) g.cmd(id, 'holdAck', { channelId: g.you(id).hold?.id });
    else if (what === 12 && rnd(3) === 0) g.cmd(pid, 'allStop');
    else if (what === 13) g.h.setTrackingState(pid, ['tracking', 'tracking', 'lost', 'limited'][rnd(4)], g.now);
    else if (what >= 14) { const down = g.ids.find((id) => id !== pid && g.you(id).downed); if (down) g.cmd(pid, 'revive', { targetId: down }); }
    let ms = 100 + rnd(1400);
    while (ms > 0) {
      const step = Math.min(chunk, ms);
      g.advance(step);
      ms -= step;
    }
    if (what === 9 && rnd(3) === 0 && !g.you(pid).connected) { g.advance(61000); g.h.expireSeats([pid], g.now); g.ids.splice(g.ids.indexOf(pid), 1); }
    if (i === 30 && chunk === 1e9) g.h.restore(g.h.checkpoint()); // a restore changes nothing
    if (!g.ids.length) break;
  }
  return JSON.stringify([g.h.getSnapshot(g.ids[0]), g.h.getLog(), g.h.getPrivateLog()]);
}

test(`chunked and coarse clocks agree over ${EQUIV_N} seeds, with a restore`, () => {
  const seen = new Set();
  for (let seed = 1; seed <= EQUIV_N; seed += 1) {
    const out = script(seed, 37);
    assert.equal(out, script(seed, 1e9), `seed ${seed}`);
    const [, pub, priv] = JSON.parse(out);
    for (const e of pub.concat(priv)) seen.add(e.type);
  }
  // not vacuous: the runs really hopped, watched, held and lost seats
  for (const type of ['scarecrow-hopped', 'watch-taken', 'cut-started', 'hold-cancelled', 'host-promoted', 'all-stop', 'resume', 'revive-started', 'revived', 'downed', 'tracking-lost']) assert.ok(seen.has(type), type);
});

test('restore mid-R3 keeps eye, fray and watch; restore(cp, realNow) does not simulate the downtime', () => {
  const g = game(2).r3();
  g.pose('p1');
  const r = g.cut('p2');
  g.run(2000, { aim: ['p1'], holds: [{ pid: 'p2', id: r.channelId }] });
  const cp = JSON.parse(JSON.stringify(g.h.checkpoint()));
  const b = S.createScarecrowHaunt({ roomId: ROOM });
  b.restore(cp);
  assert.deepEqual(b.getSnapshot('p1'), g.h.getSnapshot('p1'));
  assert.deepEqual(b.getSnapshot('p2'), g.h.getSnapshot('p2'));
  b.restore(cp, 9e6);
  b.advanceTo(9e6);
  assert.equal(b.getSnapshot('p1').you.eyeMs, 2000);
  assert.equal(b.getSnapshot('p1').haunt.scarecrow.watcherId, 'p1');
});

// ----------------------------------------------------------------------------------------------- pacing (engine bots)
// Relay bots: one watcher, one called backup, one cutter. careful / ordinary / sloppy differ in walk, reaction, lapses,
// how late the backup is called, dodging, and how much eye time they want left before cutting.
const PROFILES = {
  careful: { walk: 2500, react: [200, 500], lapsePerS: 0, lapse: [0, 0], lead: [3000, 3500], dodge: 0.95, margin: 4500 },
  ordinary: { walk: 3500, react: [300, 1500], lapsePerS: 0.02, lapse: [800, 1800], lead: [1500, 3000], dodge: 0.6, margin: 4000 },
  sloppy: { walk: 4000, react: [500, 2500], lapsePerS: 0.06, lapse: [1200, 3000], lead: [0, 2000], dodge: 0.3, margin: 0 },
};

function botRun(n, kind, seed) {
  const P = PROFILES[kind];
  let x = Math.imul(seed, 2654435761) >>> 0;
  const r = () => (x = (Math.imul(x, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  const between = ([a, b]) => Math.floor(a + r() * (b - a));
  const g = game(n, { seed, matchNonce: seed });
  const { h, ids, cmd } = g;
  const pos = g.positions();
  const bots = new Map(ids.map((id) => [id, { aim: false, want: false, wantAt: 0, sentAt: -1e9, sent: null, lapseUntil: 0, movedAt: 0, ackAt: 0, lead: 0, busyAt: 0, doneAt: 0, strikeAt: 0 }]));
  const step = (from, to) => { // first hop of a shortest path
    const graph = h.getGraph();
    const prev = new Map([[to, null]]);
    const q = [to];
    while (q.length) { const c = q.shift(); for (const y of graph.get(c).connections) if (!graph.get(y).forbidden && !prev.has(y)) { prev.set(y, c); q.push(y); } }
    return prev.get(from);
  };
  const send = (id, b, aim) => {
    const me = h.getSnapshot(id);
    const p = pos[me.you.nodeId];
    const at = [p[0] + 0.9, 1.4, p[2] + 0.4];
    const key = `${aim}:${me.haunt.scarecrow.nodeId}:${me.you.nodeId}`;
    if (key === b.sent && g.now - b.sentAt < 1000) return;
    b.sent = key; b.sentAt = g.now;
    h.reportPose(id, { position: at, rotation: yawQ(yawTo(at, pos[me.haunt.scarecrow.nodeId]) + (aim ? 0 : Math.PI)), trackingState: 'tracking' }, g.now);
  };
  cmd('p1', 'begin');
  ids.forEach((id) => send(id, bots.get(id), false));
  assert.equal(cmd('p1', 'start').ok, true);
  let r3At = null;
  let damage = 0;
  let cutter = null;
  const lastHp = {};
  for (; g.now < 1_500_000; g.now += 100) {
    h.advanceTo(g.now);
    const ph = h.phase();
    if (ph === 'COMPLETE' || ph === 'FAILED') break;
    if (ph.startsWith('BREATHER')) { cmd('p1', 'skipBreather'); continue; }
    if (ph === 'R3' && r3At === null) r3At = g.now;
    const views = new Map(ids.map((id) => [id, h.getSnapshot(id)]));
    const you = (id) => views.get(id).you;
    const sc = views.get('p1').haunt.scarecrow;
    if (ph === 'R3') for (const id of ids) { const hp = you(id).hp; if (lastHp[id] > hp) damage += lastHp[id] - hp; lastHp[id] = hp; }
    const up = ids.filter((id) => !you(id).downed);
    const knotOpen = sc.present && sc.knotLockMs === 0 && (sc.knots < sc.knotsNeeded || ph === 'R3');
    const holding = ids.find((id) => you(id).hold);
    const fresh = up.filter((id) => !you(id).blinded && !you(id).lookAway && id !== holding).sort((a, b) => you(a).eyeMs - you(b).eyeMs);
    const watcher = sc.watcherId;
    const primary = watcher || fresh[0] || null;
    let backup = fresh.find((id) => id !== primary) || null;
    if (n > 1) {
      if (holding) cutter = holding;
      else if (!cutter || !up.includes(cutter) || cutter === primary || you(cutter).holdReadyInMs > 0) {
        cutter = up.filter((id) => id !== primary && you(id).holdReadyInMs === 0).sort((a, b) => you(b).eyeMs - you(a).eyeMs)[0] || null;
      }
      if (backup === cutter && fresh.length > 2) backup = fresh.find((id) => id !== primary && id !== cutter);
    } else cutter = up[0];
    for (const id of ids) {
      const b = bots.get(id);
      const v = views.get(id);
      const me = v.you;
      if (me.downed) continue;
      const tell = v.haunt.attacks.find((a) => a.targetId === id && a.hitInMs <= 500 && a.hitInMs > 300);
      if (tell && b.dodged !== tell.id) { b.dodged = tell.id; if (r() < P.dodge) cmd(id, 'sidestep'); }
      if (sc.present && me.nodeId !== sc.nodeId && !me.hold) {
        if (g.now - b.movedAt >= P.walk) { cmd(id, 'move', { toNodeId: step(me.nodeId, sc.nodeId) }); b.movedAt = g.now; }
      } else b.movedAt = g.now;
      let want;
      if (n === 1 || id === primary) want = true;
      else if (id === backup) want = kind === 'careful' || !watcher || 8000 - you(primary).eyeMs <= b.lead;
      else want = false;
      if (me.blinded || me.lookAway) want = false;
      if (want !== b.want) { b.want = want; b.wantAt = g.now + between(P.react); if (want) b.lead = between(P.lead); }
      if (b.aim !== b.want && g.now >= b.wantAt) b.aim = b.want;
      if (b.aim && r() < P.lapsePerS / 10) b.lapseUntil = g.now + between(P.lapse);
      send(id, b, b.aim && g.now >= b.lapseUntil);
      if (me.hold) {
        if (g.now >= b.ackAt) { b.ackAt = g.now + 500; cmd(id, 'holdAck', { channelId: me.hold.id }); }
        if (me.hold.remainingMs === 0) {
          if (!b.doneAt) b.doneAt = g.now + between(P.react) / 2;
          if (g.now >= b.doneAt) {
            cmd(id, me.hold.kind.endsWith('cut') ? 'finishCut' : 'finishPull', { attemptId: v.haunt.scarecrow.attemptId, channelId: me.hold.id });
            b.doneAt = 0;
          }
        }
        continue;
      }
      b.doneAt = 0;
      const down = ids.find((y) => y !== id && you(y).downed);
      // Live revive list, not this tick's view: a player sees that somebody is already on it.
      if (down && id !== watcher && n > 1 && !h.getSnapshot(id).haunt.revives.some((y) => y.reviverId === id || y.targetId === down)) cmd(id, 'revive', { targetId: down });
      if (v.haunt.revives.some((y) => y.reviverId === id)) continue;
      if (id === cutter && knotOpen && me.nodeId === sc.nodeId && me.holdReadyInMs === 0) {
        const spare = backup && backup !== id && you(backup).eyeMs < 4000;
        const go = n === 1 ? watcher === id && me.eyeMs >= 4300 : watcher && watcher !== id && (8000 - you(watcher).eyeMs >= P.margin || spare);
        if (go) {
          if (!b.busyAt) b.busyAt = g.now + between(P.react);
          if (g.now >= b.busyAt) { b.busyAt = 0; cmd(id, sc.knots < sc.knotsNeeded ? 'beginCut' : 'beginPull', { attemptId: sc.attemptId }); continue; }
        }
      }
      const t = v.haunt.strikeTargets[0];
      if (t && (ph === 'R1' || n <= 2 || (id !== watcher && id !== cutter))) {
        if (g.now >= b.strikeAt) { cmd(id, 'strike', { targetId: t }); b.strikeAt = g.now + 1000 + between(P.react); }
      } else if (!sc.present && v.haunt.enemies.length && !t && me.nodeId !== v.haunt.enemies[0].nodeId && g.now - (b.hunt || 0) >= P.walk) {
        cmd(id, 'move', { toNodeId: step(me.nodeId, v.haunt.enemies[0].nodeId) });
        b.hunt = g.now;
      }
    }
  }
  return { win: h.phase() === 'COMPLETE', r3Ms: g.now - r3At, damage: damage / n };
}

test(`pacing, ${PACE_N} seeds: ordinary R3 median 90-180 s with damage, careful wins, sloppy wins 50-97% at every size`, () => {
  const rows = [];
  for (let n = 1; n <= 8; n += 1) {
    for (const kind of Object.keys(PROFILES)) {
      const res = Array.from({ length: PACE_N }, (_, i) => botRun(n, kind, i + 1));
      const wins = res.filter((x) => x.win);
      const t = wins.map((x) => x.r3Ms).sort((a, b) => a - b);
      rows.push({ n, kind, wins: wins.length, medianS: Math.round(t[t.length >> 1] / 1000), damage: Math.round(wins.reduce((a, x) => a + x.damage, 0) / wins.length) });
    }
  }
  console.table(rows);
  for (const row of rows) {
    const why = JSON.stringify(row);
    if (row.kind === 'careful') assert.ok(row.wins >= PACE_N * 0.95, why);
    if (row.kind === 'ordinary') assert.ok(row.wins >= PACE_N * 0.9 && row.medianS > 90 && row.medianS <= 180 && row.damage > 0, why);
    if (row.kind === 'sloppy') assert.ok(row.wins >= PACE_N * 0.5 && row.wins <= PACE_N * 0.97, why); // 40 seeds are noisy; the target is 60-90
  }
});
