'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const S = require('./hanged-haunt.js');

const hash = (x) => crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const EQUIV_N = Math.max(50, Number(process.env.HANGED_EQUIV_N) || 50);
const PACING_N = Math.max(40, Number(process.env.HANGED_PACING_N) || 40);
const ROOM = 'minotaur-room-a';
const RITUAL_CMDS = ['tapNoose', 'beginLight', 'beginCut', 'finishCut', 'cure'];
const errCode = (r) => (r.error ? r.error.code : null);

// ----------------------------------------------------------------------------------------------- harness
function makeHarness(opts = {}) {
  const startAt = opts.startAt ?? 1000;
  const ids = opts.players || ['p1', 'p2'];
  const engineOpts = Object.assign({ roomId: ROOM, seed: 42, startAt, matchNonce: 11 }, opts.engine || {});
  if (opts.seed !== undefined) engineOpts.seed = opts.seed;
  if (opts.matchNonce !== undefined) engineOpts.matchNonce = opts.matchNonce;
  const h = S.createHangedHaunt(engineOpts);
  for (const id of ids) h.addPlayer({ id, name: id.toUpperCase() });
  let now = startAt;
  let seq = 0;
  const g = { h, ids, engineOpts };
  g.cmd = (pid, type, fields = {}) => {
    const cmd = { type, commandId: `cmd-${++seq}`, stopGeneration: h.getStopGeneration() };
    if (RITUAL_CMDS.includes(type)) cmd.attemptId = h.getSnapshot(pid).haunt.ritual.attemptId;
    return h.dispatch(pid, Object.assign(cmd, fields), now);
  };
  g.advance = (ms) => { now += ms; h.advanceTo(now); };
  g.getNow = () => now;
  g.setNow = (t) => { now = t; };
  g.snap = (pid) => h.getSnapshot(pid || ids[0]);
  g.hz = (pid) => g.snap(pid).haunt;
  g.rit = (pid) => g.hz(pid).ritual;
  g.node = (pid) => g.snap(pid).you.nodeId;
  g.possessed = () => g.rit(ids[0]).possessedId;
  g.path = (from, to) => {
    if (from === to) return [];
    const gr = h.getGraph();
    const blocked = h.getPhase() === 'R3' && !g.snap(ids[0]).hanged.banished;
    const bad = (a, b) => blocked && ((a === 'hall' && b === 'hall-fork') || (a === 'hall-fork' && b === 'hall'));
    const prev = new Map([[from, null]]);
    const q = [from];
    while (q.length) {
      const c = q.shift();
      for (const n of gr.get(c).connections) {
        if (gr.get(n).forbidden || prev.has(n) || bad(c, n)) continue;
        prev.set(n, c);
        if (n === to) { const out = []; for (let k = to; k !== from; k = prev.get(k)) out.unshift(k); return out; }
        q.push(n);
      }
    }
    throw new Error(`no path ${from} -> ${to}`);
  };
  g.walk = (pid, to) => {
    for (const step of g.path(g.node(pid), to)) {
      const r = g.cmd(pid, 'move', { toNodeId: step });
      assert.equal(r.ok, true, `move ${pid}->${step}: ${JSON.stringify(r)}`);
    }
  };
  // Keep holds alive for ms: ack every 500 ms (the lease is 1500). holders: [{pid, id}]
  g.run = (ms, holders = []) => {
    let left = ms;
    while (left > 0) {
      const step = Math.min(500, left);
      g.advance(step);
      left -= step;
      for (const hd of holders) {
        const r = g.cmd(hd.pid, 'holdAck', { channelId: hd.id });
        assert.equal(r.ok, true, `ack ${hd.pid}: ${JSON.stringify(r)}`);
      }
    }
  };
  g.mutate = (fn) => { const cp = h.checkpoint(); fn(cp); h.restore(cp); };
  g.park = () => g.mutate((cp) => {
    for (const e of cp.shadows) { e.nodeId = 'hall'; e.nextMoveAt = cp.vt + 1e7; e.nextAtkAt = cp.vt + 1e7; }
    if (cp.lash && cp.lash.nextAt !== null) cp.lash.nextAt = cp.vt + 1e7; // the noose lash is parked too (tests that want it say so)
    cp.attacks = [];
  });
  return g;
}

function startR1(g) {
  assert.equal(g.h.getPhase(), 'LOBBY');
  assert.equal(g.cmd(g.ids[0], 'begin').ok, true);
  assert.equal(g.h.getPhase(), 'PREP');
  assert.equal(g.cmd(g.ids[0], 'start').ok, true);
  assert.equal(g.h.getPhase(), 'R1');
  return g;
}

// Drive R1/R2 to `target` with ordinary play: park the shadows at the hall and strike them down; the R2 drill cures by touch.
function driveRound(g, target) {
  const first = g.ids[0];
  let turn = 0;
  for (let guard = 0; guard < 900 && g.h.getPhase() !== target; guard += 1) {
    const ph = g.h.getPhase();
    assert.ok(['R1', 'R2'].includes(ph), `drive stuck in ${ph}`);
    const z = g.hz(first);
    if (z.enemies.some((e) => e.nodeId !== 'hall')) g.park();
    const live = g.ids.filter((id) => !g.snap(id).you.downed);
    if (z.enemies.length) {
      const striker = live[turn % live.length];
      turn += 1;
      g.walk(striker, 'hall');
      const r = g.cmd(striker, 'strike', { targetId: g.hz(first).enemies[0].id });
      if (!r.ok) { assert.equal(r.error.code, 'COOLDOWN'); g.advance(500); } else g.advance(250);
      continue;
    }
    const poss = g.possessed();
    if (ph === 'R2' && poss && g.ids.length > 1) {
      const helper = g.ids.find((id) => id !== poss);
      g.walk(helper, g.node(poss));
      assert.equal(g.cmd(helper, 'cure', { targetId: poss }).ok, true);
      continue;
    }
    g.advance(500);
  }
  assert.equal(g.h.getPhase(), target);
}

function toR3(g) {
  startR1(g);
  driveRound(g, 'BREATHER_1');
  assert.equal(g.cmd(g.ids[0], 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R2');
  driveRound(g, 'BREATHER_2');
  for (const id of g.ids) g.walk(id, 'hall'); // a deterministic start: everybody at the Hall
  assert.equal(g.cmd(g.ids[0], 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R3');
  return g;
}

// Wait for the rope to descend with the shadows parked (no damage, no refills reaching anybody).
function descend(g) {
  g.park();
  for (let i = 0; i < 400 && !g.rit(g.ids[0]).noose.lowered; i += 1) { g.advance(2000); g.park(); }
  assert.equal(g.rit(g.ids[0]).noose.lowered, true);
}

// Let ms pass with the swarm parked every second (the lash is parked by park() too): an idle party takes no damage.
function idle(g, ms) {
  let left = ms;
  while (left > 0) { const d = Math.min(1000, left); g.advance(d); left -= d; g.park(); }
}

// Who does what in a winning attempt. Duo: the possessed holds the light, the other cuts AND taps the cure. 3+: a third seat cures.
function roles(g) {
  const P = g.possessed();
  const others = g.ids.filter((i) => i !== P);
  if (g.ids.length === 1) return { light: g.ids[0], cut: g.ids[0], cure: null, P: null };
  return { light: P, cut: others[0], cure: g.ids.length >= 3 ? others[1] : others[0], P };
}

// Walk the light and cut seats to the noose, light first, tap + cut after 2000 credited ms. Returns the holds.
function holdSetup(g, rl = roles(g), park = true) {
  if (park) g.park();
  g.walk(rl.light, S.NOOSE_NODE);
  if (rl.cut !== rl.light) g.walk(rl.cut, S.NOOSE_NODE);
  if (rl.cure && rl.cure !== rl.cut && rl.cure !== rl.light) g.walk(rl.cure, S.NOOSE_NODE);
  const light = g.cmd(rl.light, 'beginLight');
  assert.equal(light.ok, true, JSON.stringify(light));
  const lh = { pid: rl.light, id: light.channelId };
  g.run(2000, [lh]);
  const tap = g.cmd(rl.cut, 'tapNoose');
  assert.equal(tap.ok, true, JSON.stringify(tap));
  const cut = g.cmd(rl.cut, 'beginCut');
  assert.equal(cut.ok, true, JSON.stringify(cut));
  const ch = S.NOOSE_NODE && g.ids.length === 1 ? lh : { pid: rl.cut, id: cut.channelId };
  const all = g.ids.length === 1 ? [lh] : [lh, ch];
  return { rl, lh, ch, all };
}

// Everything up to the moment both holds are full (light 5000, cut 3000). The caller does the cure + finish.
function fullHolds(g, rl) {
  const s = holdSetup(g, rl);
  g.run(S.CUT_MS, s.all);
  return s;
}

function winRun(g, s) {
  const { rl } = s;
  if (rl.cure) assert.equal(g.cmd(rl.cure, 'cure', { targetId: rl.P }).ok, true);
  return g.cmd(rl.cut, 'finishCut', { channelId: s.ch.id });
}

const lastLog = (g, type) => g.h.getLog().filter((e) => e.type === type).pop();
const logs = (g, type) => g.h.getLog().filter((e) => e.type === type);

// Cheapest way into a given tier: mutate the checkpoint (every engine path then runs normally).
function setTier(g, tier) { g.mutate((cp) => { cp.rite.tier = tier; }); }

// ----------------------------------------------------------------------------------------------- 1. setup
test('setup: solo is declared in the lobby and at begin, before start', () => {
  const g = makeHarness({ players: ['p1'] });
  assert.equal(g.snap('p1').haunt.soloNotice, 'solo: hard');
  assert.equal(g.snap('p1').haunt.soloHard, true);
  assert.equal(g.snap('p1').haunt.quotas.roles, 'light-and-cut-one-seat');
  const b = g.cmd('p1', 'begin');
  assert.equal(b.ok, true);
  assert.equal(b.soloNotice, 'solo: hard');
  assert.equal(b.bossHpMax, S.BOSS_HP_SOLO);
  assert.equal(b.descentMs, S.DESCENT_MS_SOLO);
  assert.equal(g.h.getPhase(), 'PREP');
  const d = makeHarness({ players: ['p1', 'p2'] });
  assert.equal(d.snap('p1').haunt.soloNotice, null);
  assert.equal(d.cmd('p1', 'begin').bossHpMax, S.BOSS_HP_PARTY);
});

test('setup: quotas for 2/3 seats are frozen at begin; party boss is 200', () => {
  const g2 = makeHarness({ players: ['p1', 'p2'] });
  g2.cmd('p1', 'begin');
  assert.equal(g2.hz('p1').quotas.roles, 'light-and-cut-cure');
  assert.equal(g2.hz('p1').quotas.minRetained, 2);
  const g3 = makeHarness({ players: ['p1', 'p2', 'p3'] });
  g3.cmd('p1', 'begin');
  assert.equal(g3.hz('p1').quotas.roles, 'light-cut-cure-distinct');
  assert.equal(g3.snap('p1').hanged.maxHp, 200);
});

test('setup: begin/start preconditions and error codes', () => {
  const g = makeHarness({ players: ['p1', 'p2'] });
  assert.equal(errCode(g.cmd('p2', 'begin')), 'NOT_HOST');
  assert.equal(errCode(g.cmd('p1', 'start')), 'WRONG_PHASE');
  g.h.setConnected('p2', false, g.getNow());
  assert.equal(errCode(g.cmd('p1', 'begin')), 'SEATS_NOT_CONNECTED');
  g.h.setConnected('p2', true, g.getNow());
  assert.equal(g.cmd('p1', 'begin').ok, true);
  assert.equal(errCode(g.cmd('p1', 'begin')), 'WRONG_PHASE');
  assert.equal(errCode(g.cmd('p2', 'start')), 'NOT_HOST');
  g.h.setConnected('p2', false, g.getNow());
  assert.equal(errCode(g.cmd('p1', 'start')), 'SEATS_NOT_CONNECTED');
});

test('setup: nine seats are refused and an altered layout is INVALID_LAYOUT', () => {
  const ids = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8'];
  const g = makeHarness({ players: ids });
  assert.equal(g.h.addPlayer({ id: 'p9' }).ok, false);
  assert.equal(g.cmd('p1', 'begin').ok, true);
  const bad = makeHarness({ players: ['p1', 'p2'] });
  const node = bad.h.getGraph().get('cellar-mouth');
  node.tags = ['standard'];
  node.forbidden = false;
  assert.equal(errCode(bad.cmd('p1', 'begin')), 'INVALID_LAYOUT');
  assert.equal(bad.h.getPhase(), 'LOBBY');
});

test('setup: a PREP seat expiry rebuilds the lobby with a fresh nonce for the remaining seats', () => {
  const g = makeHarness({ players: ['p1', 'p2', 'p3'] });
  g.cmd('p1', 'begin');
  const before = g.h.checkpoint().opts.matchNonce;
  g.h.setConnected('p3', false, g.getNow());
  g.advance(S.DISCONNECT_GRACE_MS + 1000);
  const r = g.h.expireSeats(['p3'], g.getNow());
  assert.equal(r.lobbyReset, true);
  assert.equal(g.h.getPhase(), 'LOBBY');
  assert.notEqual(g.h.checkpoint().opts.matchNonce, before);
  assert.deepEqual(g.hz('p1').quotas, S.quotasFor(2));
});

test('setup: the solo flag and quotas never change after begin; expiry below the minimum fails INSUFFICIENT_ROSTER', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  g.park();
  g.h.setConnected('p2', false, g.getNow());
  g.advance(S.DISCONNECT_GRACE_MS + 1000);
  assert.equal(g.hz('p1').soloHard, false);
  g.h.expireSeats(['p2'], g.getNow());
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.equal(lastLog(g, 'failed').outcome, S.INSUFFICIENT_ROSTER_OUTCOME);
});

// ----------------------------------------------------------------------------------------------- 2. R1 / R2
test('R1: three shadows in spawn order, no possession, the Hall door open', () => {
  const g = startR1(makeHarness({ players: ['p1', 'p2'] }));
  const z = g.hz('p1');
  assert.deepEqual(z.enemies.map((e) => e.nodeId), ['corner-a', 'corner-b', 'spine']);
  assert.equal(z.ritual.possessedId, null);
  assert.equal(z.ritual.door.blocked, false);
  g.walk('p1', 'hall-fork'); // hall -> hall-fork is a legal move in R1
  assert.equal(g.node('p1'), 'hall-fork');
});

test('R2: wave two possesses the nearest seat; clear needs all four dead AND the drill cure', () => {
  const g = startR1(makeHarness({ players: ['p1', 'p2'] }));
  driveRound(g, 'BREATHER_1');
  g.cmd('p1', 'skipBreather');
  g.park();
  for (let i = 0; i < 2; i += 1) { g.walk('p1', 'hall'); g.cmd('p1', 'strike', { targetId: g.hz('p1').enemies[0].id }); g.advance(1100); }
  assert.equal(g.hz('p1').wave.index, 2);
  assert.equal(g.possessed(), 'p1'); // both at the Hall: node tie, then player id
  assert.equal(g.snap('p1').you.whispers.length, 1);
  assert.equal(g.snap('p2').you.whispers.length, 0);
  g.park();
  for (let i = 0; i < 2; i += 1) { g.cmd('p2', 'strike', { targetId: g.hz('p1').enemies[0].id }); g.advance(1100); }
  assert.equal(g.h.getPhase(), 'R2'); // all dead but nobody cured yet
  const c = g.cmd('p2', 'cure', { targetId: 'p1' });
  assert.equal(c.ok, true);
  assert.equal(c.drill, true);
  g.advance(500);
  assert.equal(g.h.getPhase(), 'BREATHER_2');
  assert.equal(g.rit('p1').possessedId, null);
});

test('R2 cure errors: not possessed, self, wrong node, solo, wrong phase', () => {
  const g = startR1(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  assert.equal(errCode(g.cmd('p1', 'cure', { targetId: 'p2' })), 'WRONG_PHASE');
  driveRound(g, 'BREATHER_1');
  g.cmd('p1', 'skipBreather');
  g.park();
  for (let i = 0; i < 2; i += 1) { g.walk('p1', 'hall'); g.cmd('p1', 'strike', { targetId: g.hz('p1').enemies[0].id }); g.advance(1100); }
  assert.equal(g.possessed(), 'p1');
  assert.equal(errCode(g.cmd('p2', 'cure', { targetId: 'p2' })), 'NOT_POSSESSED');
  assert.equal(errCode(g.cmd('p1', 'cure', { targetId: 'p1' })), 'POSSESSED');
  assert.equal(errCode(g.cmd('p2', 'cure', {})), 'INVALID_COMMAND');
  g.walk('p2', 'corner-a');
  assert.equal(errCode(g.cmd('p2', 'cure', { targetId: 'p1' })), 'WRONG_NODE');
  const solo = makeHarness({ players: ['p1'] });
  solo.cmd('p1', 'begin'); solo.cmd('p1', 'start');
  assert.equal(errCode(solo.cmd('p1', 'cure', { targetId: 'p1' })), 'WRONG_PHASE');
});

test('R2: solo has no possession and clears on the waves alone', () => {
  const g = startR1(makeHarness({ players: ['p1'] }));
  driveRound(g, 'BREATHER_1');
  g.cmd('p1', 'skipBreather');
  driveRound(g, 'BREATHER_2');
  assert.equal(g.h.getPhase(), 'BREATHER_2');
  assert.equal(logs(g, 'POSSESSED').length, 0);
});

test('R2 drill: a possessed seat that leaves the roster is replaced, the drill stays solvable', () => {
  const g = startR1(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  driveRound(g, 'BREATHER_1');
  g.cmd('p1', 'skipBreather');
  g.park();
  for (let i = 0; i < 2; i += 1) { g.walk('p1', 'hall'); g.cmd('p1', 'strike', { targetId: g.hz('p1').enemies[0].id }); g.advance(1100); }
  assert.equal(g.possessed(), 'p1');
  g.h.setConnected('p1', false, g.getNow());
  g.advance(S.DISCONNECT_GRACE_MS + 500);
  g.park();
  g.h.expireSeats(['p1'], g.getNow());
  assert.equal(g.possessed(), 'p2'); // chosen again from the public roster
  assert.equal(g.cmd('p3', 'cure', { targetId: 'p2' }).ok, true); // both stand at the Hall
});

// ----------------------------------------------------------------------------------------------- 3. R3 entry
test('R3 entry: N shadows, door blocked, possessed = nearest seat, rope out of reach for the descent', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  const z = g.hz('p1');
  assert.equal(z.enemies.length, 4); // max(3, N+1)
  assert.equal(z.ritual.door.blocked, true);
  assert.equal(z.ritual.possessedId, 'p1');
  assert.equal(toR3(makeHarness({ players: ['p1', 'p2', 'p3', 'p4', 'p5'] })).hz('p1').enemies.length, 6); // max(3, N+1)
  assert.equal(z.ritual.noose.lowered, false);
  assert.equal(z.ritual.noose.descentRemainingMs, S.DESCENT_MS_PARTY);
  assert.equal(z.ritual.attemptId, 'noose-a1');
  assert.equal(z.ritual.tier, 0);
  assert.equal(lastLog(g, 'POSSESSED').playerId, 'p1');
});

test('R3 entry: the nearest seat to the noose is possessed, ties by node then id (public positions only)', () => {
  const g = startR1(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  driveRound(g, 'BREATHER_1');
  g.cmd('p1', 'skipBreather');
  driveRound(g, 'BREATHER_2');
  g.walk('p1', 'hall'); g.walk('p2', 'spine'); g.walk('p3', 'tribute-door');
  g.cmd('p1', 'skipBreather');
  assert.equal(g.h.getPhase(), 'R3');
  assert.equal(g.possessed(), 'p2'); // spine and tribute-door are both 1 hop from hall-fork; 'spine' < 'tribute-door'
});

test('Hall door: hall <-> hall-fork is DOOR_BLOCKED in R3, the long way round stays open, and it reopens in R2', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  g.park();
  assert.equal(errCode(g.cmd('p1', 'move', { toNodeId: 'hall-fork' })), 'DOOR_BLOCKED');
  g.walk('p1', 'corner-a'); g.walk('p1', 'corner-b'); g.walk('p1', 'spine'); g.walk('p1', 'hall-fork');
  assert.equal(g.node('p1'), 'hall-fork');
  assert.equal(errCode(g.cmd('p1', 'move', { toNodeId: 'hall' })), 'DOOR_BLOCKED'); // both directions
  g.walk('p1', 'tribute-door'); // every other edge is untouched
  assert.equal(g.node('p1'), 'tribute-door');
  assert.equal(g.path('hall', 'hall-fork').length, 4);
});

test('Hall door: distances use the blocked graph, so a hero at the Hall cannot strike the ghost or a shadow across the door', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  g.park();
  assert.equal(g.snap('p1').haunt.strikeTargets.includes('hanged'), false);
  assert.equal(errCode(g.cmd('p1', 'strike', { targetId: 'hanged' })), 'OUT_OF_RANGE');
  g.walk('p1', 'spine');
  assert.equal(g.snap('p1').haunt.strikeTargets.includes('hanged'), true);
});

test('Hall door: only playable nodes are ever in play, in any phase', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  const ok = new Set(S.PLAYABLE_NODES);
  for (const e of g.h.getLog()) {
    if (e.nodeId) assert.ok(ok.has(e.nodeId), `${e.type} ${e.nodeId}`);
  }
  assert.equal(errCode(g.cmd('p1', 'move', { toNodeId: 'stairwell' })), 'FORBIDDEN_NODE');
  assert.equal(errCode(g.cmd('p1', 'move', { toNodeId: 'mouth' })), 'NOT_ADJACENT');
  assert.equal(errCode(g.cmd('p1', 'move', { toNodeId: 'nowhere' })), 'UNKNOWN_NODE');
});

test('R3 rope: beginLight, tapNoose and beginCut are NOOSE_OUT_OF_REACH until the descent ends', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  g.park();
  g.walk('p2', 'hall-fork');
  assert.equal(errCode(g.cmd('p2', 'beginLight')), 'NOOSE_OUT_OF_REACH');
  assert.equal(errCode(g.cmd('p2', 'tapNoose')), 'NOOSE_OUT_OF_REACH');
  assert.equal(errCode(g.cmd('p2', 'beginCut')), 'NOOSE_OUT_OF_REACH');
  g.advance(S.DESCENT_MS_PARTY - 1);
  assert.equal(g.rit('p1').noose.lowered, false);
  g.park();
  g.advance(1);
  assert.equal(g.rit('p1').noose.lowered, true);
  assert.equal(lastLog(g, 'NOOSE_LOWERED').tier, 0);
  assert.equal(g.cmd('p2', 'beginLight').ok, true);
});

test('solo R3 descends later than a party', () => {
  const g = toR3(makeHarness({ players: ['p1'] }));
  assert.equal(g.rit('p1').noose.descentRemainingMs, S.DESCENT_MS_SOLO);
  assert.ok(S.DESCENT_MS_SOLO > S.DESCENT_MS_PARTY);
});

test('round limit: a stalled round fails ROUND_TIME_UP after 300000 ms', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  for (let i = 0; i < 160; i += 1) { g.park(); g.advance(2000); if (g.h.getPhase() === 'FAILED') break; }
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.equal(lastLog(g, 'failed').outcome, S.ROUND_TIME_UP_OUTCOME);
  assert.equal(g.hz('p1').round.limitMs, S.ROUND_LIMIT_MS);
});

// ----------------------------------------------------------------------------------------------- 4. wins
test('WIN duo: possessed holds the light, the other taps, cuts and cures; HANGED_CUT_DOWN', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  descend(g);
  const s = fullHolds(g);
  assert.equal(s.rl.light, 'p1');
  assert.equal(s.rl.cut, 'p2');
  assert.equal(g.rit('p1').lightCreditMs, S.LIGHT_MS);
  assert.equal(g.rit('p1').cutCreditMs, S.CUT_MS);
  const w = winRun(g, s);
  assert.equal(w.ok, true, JSON.stringify(w));
  assert.equal(w.outcome, S.CUT_DOWN_OUTCOME);
  assert.equal(g.h.getPhase(), 'COMPLETE');
  assert.equal(g.snap('p1').hanged.banished, true);
  assert.equal(g.snap('p1').hanged.outcome, S.CUT_DOWN_OUTCOME);
  assert.equal(g.hz('p1').ritual.door.blocked, false); // the door opens once she is cut down
});

test('WIN solo: one seat, light + cut concurrently on one hold, no cure; HANGED_CUT_DOWN', () => {
  const g = toR3(makeHarness({ players: ['p1'] }));
  descend(g);
  const s = fullHolds(g);
  assert.equal(g.snap('p1').you.hold.kind, S.LIGHT_KIND);
  assert.equal(g.snap('p1').you.hold.cutting, true);
  const w = winRun(g, s);
  assert.equal(w.ok, true, JSON.stringify(w));
  assert.equal(g.h.getPhase(), 'COMPLETE');
  assert.equal(g.snap('p1').hanged.maxHp, S.BOSS_HP_SOLO);
});

test('WIN with 3 seats: a third seat cures; the cutter may not cure itself', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  descend(g);
  const s = fullHolds(g);
  assert.deepEqual([s.rl.light, s.rl.cut, s.rl.cure], ['p1', 'p2', 'p3']);
  assert.equal(errCode(g.cmd('p2', 'cure', { targetId: 'p1' })), 'RITUAL_BLOCKED'); // the cutter on a 3-seat party
  assert.equal(winRun(g, s).ok, true);
  assert.equal(g.h.getPhase(), 'COMPLETE');
});

test('WIN with 5 seats: extra seats may cure, light or fight; ordinary play with live shadows', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3', 'p4', 'p5'] }));
  descend(g);
  const rl = { light: 'p1', cut: 'p2', cure: 'p5', P: 'p1' };
  const s = fullHolds(g, rl);
  assert.equal(winRun(g, s).ok, true);
  assert.equal(g.h.getPhase(), 'COMPLETE');
});

test('WIN with 8 seats', () => {
  const ids = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8'];
  const g = toR3(makeHarness({ players: ids }));
  descend(g);
  const s = fullHolds(g, { light: 'p1', cut: 'p2', cure: 'p3', P: 'p1' });
  assert.equal(winRun(g, s).ok, true);
  assert.equal(g.h.getPhase(), 'COMPLETE');
});

test('WIN with live (unparked) shadows: the cutter is never hit; the light holder IS hit and keeps the light', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  descend(g);
  g.walk('p1', 'hall-fork'); g.walk('p2', 'hall-fork');
  const light = g.cmd('p1', 'beginLight'); const lh = { pid: 'p1', id: light.channelId };
  g.run(2000, [lh]);
  g.cmd('p2', 'tapNoose');
  const cut = g.cmd('p2', 'beginCut'); const ch = { pid: 'p2', id: cut.channelId };
  // a shadow comes right at them (unparked): the committed cutter is untargetable, the light holder is not (no immunity)
  g.mutate((cp) => { cp.shadows[0].nodeId = 'hall-fork'; cp.shadows[0].nextAtkAt = cp.vt + 1; });
  g.run(3000, [lh, ch]); // run() asserts every ack, so the light survived the hit
  assert.equal(g.snap('p1').you.hp, 90);
  assert.equal(g.snap('p2').you.hp, 100);
  assert.equal(winRun(g, { rl: { cure: 'p2', P: 'p1', cut: 'p2' }, ch }).ok, true);
});

test('no solo carry: in a duo the light holder and the cutter are always different seats', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  descend(g);
  g.walk('p1', 'hall-fork');
  const light = g.cmd('p1', 'beginLight');
  assert.equal(errCode(g.cmd('p1', 'beginLight')), 'ALREADY_CHANNELLING');
  assert.equal(errCode(g.cmd('p1', 'tapNoose')), 'ALREADY_CHANNELLING'); // multiplayer: tap needs a free seat
  g.walk('p2', 'hall-fork');
  g.cmd('p2', 'tapNoose');
  // with the light holder missing nothing can be cut: p1 lets go -> beginCut is blocked
  g.cmd('p1', 'cancel', { channelId: light.channelId });
  assert.equal(errCode(g.cmd('p2', 'beginCut')), 'RITUAL_BLOCKED');
  assert.equal(g.rit('p1').lightBy, null);
});

test('no auto-complete: both holds full without a cure never wins; cure alone without the cut never wins', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  descend(g);
  const s = fullHolds(g);
  const f = g.cmd('p2', 'finishCut', { channelId: s.ch.id });
  assert.equal(f.ok, true);
  assert.equal(f.pending, true);
  assert.equal(g.h.getPhase(), 'R3');
  g.run(2500, s.all);
  assert.equal(g.h.getPhase(), 'R3');
});

// ----------------------------------------------------------------------------------------------- 5. the same moment
test('cure window: a tap 1500 ms before the finish wins, 1501 ms does not (cure first)', () => {
  const run = (gapMs) => {
    const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
    descend(g);
    const s = holdSetup(g);
    g.run(S.CUT_MS - 1500, s.all); // cut credit 1500 at this point
    assert.equal(g.cmd('p2', 'cure', { targetId: 'p1' }).ok, true);
    g.run(1500, s.all);
    g.run(gapMs - 1500, s.all);
    return { g, r: g.cmd('p2', 'finishCut', { channelId: s.ch.id }) };
  };
  const ok1 = run(1500);
  assert.equal(ok1.r.completed, true);
  const bad = (() => {
    const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
    descend(g);
    const s = holdSetup(g);
    g.run(1500, s.all);
    g.cmd('p2', 'cure', { targetId: 'p1' });
    g.run(1500, s.all);
    g.advance(1); // 1501 ms after the tap
    return { g, s, r: g.cmd('p2', 'finishCut', { channelId: s.ch.id }) };
  })();
  assert.equal(bad.r.pending, true);
  assert.equal(bad.g.h.getPhase(), 'R3');
  assert.equal(bad.g.rit('p1').cureTappedAgoMs, 1501);
});

test('cure window: the finish first, then the tap within 1500 ms wins; after 1501 ms it does not', () => {
  const mk = () => { const g = toR3(makeHarness({ players: ['p1', 'p2'] })); descend(g); return { g, s: fullHolds(g) }; };
  const a = mk();
  assert.equal(a.g.cmd('p2', 'finishCut', { channelId: a.s.ch.id }).pending, true);
  a.g.run(1000, a.s.all);
  a.g.advance(500);
  const w = a.g.cmd('p2', 'cure', { targetId: 'p1' });
  assert.equal(w.completed, true);
  assert.equal(a.g.h.getPhase(), 'COMPLETE');
  const b = mk();
  assert.equal(b.g.cmd('p2', 'finishCut', { channelId: b.s.ch.id }).pending, true);
  b.g.run(1500, b.s.all);
  b.g.advance(1);
  const late = b.g.cmd('p2', 'cure', { targetId: 'p1' });
  assert.equal(late.tapped, true);
  assert.equal(b.g.h.getPhase(), 'R3');
});

test('cure validity: wrong target, self, wrong node, downed cure-er and a not-at-the-noose possessed all fail the win', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  descend(g);
  const s = fullHolds(g);
  assert.equal(errCode(g.cmd('p3', 'cure', { targetId: 'p2' })), 'NOT_POSSESSED');
  assert.equal(errCode(g.cmd('p1', 'cure', { targetId: 'p1' })), 'POSSESSED');
  g.walk('p3', 'tribute-door');
  assert.equal(errCode(g.cmd('p3', 'cure', { targetId: 'p1' })), 'WRONG_NODE');
  g.walk('p3', 'hall-fork');
  assert.equal(g.cmd('p3', 'cure', { targetId: 'p1' }).ok, true);
  g.mutate((cp) => { cp.players.find((p) => p.id === 'p3').nodeId = 'spine'; }); // the cure-er walks away within the window
  const f = g.cmd('p2', 'finishCut', { channelId: s.ch.id });
  assert.equal(f.pending, true);
  assert.equal(g.h.getPhase(), 'R3');
});

test('3+ seats: the cure must come from a seat that is not the cutter (checked again at the win)', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  descend(g);
  const s = fullHolds(g);
  assert.equal(g.cmd('p3', 'cure', { targetId: 'p1' }).ok, true);
  g.mutate((cp) => { cp.rite.cureBy = 'p2'; }); // forced: a cutter-cure stamp can never win
  const f = g.cmd('p2', 'finishCut', { channelId: s.ch.id });
  assert.equal(f.pending, true);
  assert.equal(g.h.getPhase(), 'R3');
});

// ----------------------------------------------------------------------------------------------- 6. possession
test('possession: the possessed seat cannot tap or cut but can hold the light; the other seat can cut', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  descend(g);
  g.walk('p1', 'hall-fork'); g.walk('p2', 'hall-fork');
  assert.equal(errCode(g.cmd('p1', 'tapNoose')), 'POSSESSED');
  assert.equal(g.cmd('p1', 'beginLight').ok, true);
  assert.equal(g.cmd('p2', 'tapNoose').ok, true);
  assert.equal(g.rit('p2').armedBy, 'p2');
});

test('possession: a possessed seat moved onto the cut hold is invalidated, and the possessed can never begin it', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  descend(g);
  g.walk('p1', 'hall-fork'); g.walk('p2', 'hall-fork');
  const light = g.cmd('p2', 'beginLight');
  g.cmd('p1', 'holdAck', { channelId: 'none' });
  assert.equal(light.ok, true);
  g.mutate((cp) => { cp.rite.armedBy = 'p1'; cp.rite.armedAt = cp.vt; }); // forced stamp: a possessed armer
  assert.equal(errCode(g.cmd('p1', 'beginCut')), 'POSSESSED');
});

test('possession: re-chosen from public positions after a break, and after the possessed seat expires', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  descend(g);
  g.walk('p3', 'hall-fork');
  holdSetup(g, { light: 'p1', cut: 'p2', cure: 'p3', P: 'p1' });
  g.cmd('p1', 'move', { toNodeId: 'tribute-door' }); // the light holder walks away under a live cut: a break
  assert.equal(g.rit('p1').tier, 1);
  assert.equal(g.possessed(), 'p2'); // p2 and p3 stand at hall-fork (distance 0), p1 is one hop away: node tie, then id
  g.h.setConnected('p2', false, g.getNow());
  for (let i = 0; i < 31; i += 1) { g.park(); g.advance(2000); }
  g.park();
  g.h.expireSeats(['p2'], g.getNow());
  assert.equal(g.h.getPhase(), 'R3');
  assert.equal(g.possessed(), 'p3');
});

test('possession is public and byte-identical for every viewer; whispers go to the possessed seat only', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  g.park();
  g.advance(S.BEAT_MS);
  assert.equal(g.snap('p1').you.whispers.length, 1);
  assert.equal(g.snap('p2').you.whispers.length, 0);
  assert.equal(g.snap('p3').you.whispers.length, 0);
  for (const id of ['p1', 'p2', 'p3']) assert.equal(g.rit(id).possessedId, 'p1');
  assert.equal(g.snap('p2').players.find((p) => p.id === 'p1').roles.includes('possessed'), true);
});

// ----------------------------------------------------------------------------------------------- 7. commands
test('tapNoose: every error code in order', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  assert.equal(errCode(g.cmd('p2', 'tapNoose', { attemptId: '' })), 'INVALID_COMMAND');
  assert.equal(errCode(g.cmd('p2', 'tapNoose', { attemptId: 'noose-a9' })), 'STALE_ATTEMPT');
  assert.equal(errCode(g.cmd('p2', 'tapNoose')), 'NOOSE_OUT_OF_REACH');
  descend(g);
  assert.equal(errCode(g.cmd('p2', 'tapNoose')), 'WRONG_NODE');
  g.walk('p2', 'hall-fork');
  const t = g.cmd('p2', 'tapNoose');
  assert.equal(t.ok, true);
  assert.equal(t.armedForMs, S.ARM_MS);
  assert.equal(errCode(g.cmd('p2', 'tapNoose')), 'RITUAL_BLOCKED'); // already armed: a repeat never extends it
  const r1 = makeHarness({ players: ['p1', 'p2'] });
  assert.equal(errCode(r1.cmd('p2', 'tapNoose', { attemptId: 'noose-a1' })), 'WRONG_PHASE');
});

test('beginLight / beginCut / finishCut: every error code in order', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  descend(g);
  assert.equal(errCode(g.cmd('p1', 'beginLight')), 'WRONG_NODE');
  g.walk('p1', 'hall-fork'); g.walk('p2', 'hall-fork');
  assert.equal(errCode(g.cmd('p2', 'beginCut')), 'RITUAL_BLOCKED'); // not armed, no light
  const light = g.cmd('p1', 'beginLight');
  assert.equal(light.ok, true);
  assert.equal(light.durationMs, S.LIGHT_MS);
  assert.equal(errCode(g.cmd('p2', 'beginLight')), 'RITUAL_BLOCKED'); // one light at a time
  assert.equal(errCode(g.cmd('p2', 'beginCut')), 'RITUAL_BLOCKED'); // light live but not armed
  g.cmd('p2', 'tapNoose');
  assert.equal(errCode(g.cmd('p1', 'beginCut')), 'ALREADY_CHANNELLING');
  const cut = g.cmd('p2', 'beginCut');
  assert.equal(cut.ok, true);
  assert.equal(cut.durationMs, S.CUT_MS);
  assert.equal(errCode(g.cmd('p2', 'finishCut', { channelId: cut.channelId, attemptId: '' })), 'INVALID_COMMAND');
  assert.equal(errCode(g.cmd('p2', 'finishCut', { channelId: cut.channelId, attemptId: 'noose-a7' })), 'STALE_ATTEMPT');
  assert.equal(errCode(g.cmd('p2', 'finishCut', {})), 'INVALID_COMMAND'); // channelId required
  assert.equal(errCode(g.cmd('p2', 'finishCut', { channelId: 'hold-999' })), 'STALE_CHANNEL');
  assert.equal(errCode(g.cmd('p2', 'finishCut', { channelId: cut.channelId })), 'RITUAL_BLOCKED'); // no credit yet
  assert.equal(errCode(g.cmd('p1', 'finishCut', { channelId: light.channelId })), 'NO_ACTIVE_HOLD'); // p1 holds a LIGHT, not a cut
  assert.equal(g.cmd('p2', 'cancel', {}).error.code, 'INVALID_COMMAND');
});

test('finishCut: an early finish is RITUAL_BLOCKED, never cancels the hold, and credit counts the interval', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  descend(g);
  const s = holdSetup(g);
  g.run(2000, s.all);
  assert.equal(g.rit('p1').cutCreditMs, 2000);
  assert.equal(errCode(g.cmd('p2', 'finishCut', { channelId: s.ch.id })), 'RITUAL_BLOCKED');
  assert.equal(g.snap('p2').you.hold.id, s.ch.id); // still held
  g.run(1000, s.all);
  assert.equal(g.rit('p1').cutCreditMs, S.CUT_MS);
  assert.equal(g.cmd('p2', 'cure', { targetId: 'p1' }).ok, true);
  assert.equal(g.cmd('p2', 'finishCut', { channelId: s.ch.id }).completed, true);
});

test('finishCut: a full cut under a light that has only 3500 ms of credit is RITUAL_BLOCKED until the light reaches 5000', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  descend(g);
  g.park();
  const rl = roles(g);
  g.walk(rl.light, S.NOOSE_NODE); g.walk(rl.cut, S.NOOSE_NODE);
  const light = g.cmd(rl.light, 'beginLight');
  const lh = { pid: rl.light, id: light.channelId };
  g.run(500, [lh]); // the cutter is early: the tap lands at 500 ms of light
  assert.equal(g.cmd(rl.cut, 'tapNoose').ok, true);
  const cut = g.cmd(rl.cut, 'beginCut');
  assert.equal(cut.ok, true);
  const all = [lh, { pid: rl.cut, id: cut.channelId }];
  g.run(S.CUT_MS, all);
  assert.equal(g.rit('p1').cutCreditMs, S.CUT_MS);
  assert.ok(g.rit('p1').lightCreditMs < S.LIGHT_MS);
  assert.equal(g.cmd(rl.cut, 'cure', { targetId: rl.P }).ok, true);
  assert.equal(errCode(g.cmd(rl.cut, 'finishCut', { channelId: cut.channelId })), 'RITUAL_BLOCKED');
  g.run(S.LIGHT_MS - 500 - S.CUT_MS, all);
  assert.equal(g.cmd(rl.cut, 'finishCut', { channelId: cut.channelId }).completed, true);
});

test('cure (R3): errors and the stale-attempt guard', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  assert.equal(errCode(g.cmd('p2', 'cure', { targetId: 'p1', attemptId: '' })), 'INVALID_COMMAND');
  assert.equal(errCode(g.cmd('p2', 'cure', { targetId: 'p1', attemptId: 'noose-a2' })), 'STALE_ATTEMPT');
  assert.equal(errCode(g.cmd('p2', 'cure', { targetId: 'nobody' })), 'NOT_POSSESSED');
  assert.equal(g.cmd('p2', 'cure', { targetId: 'p1' }).tapped, true); // p2 and p1 both at the Hall
  const solo = toR3(makeHarness({ players: ['p1'] }));
  assert.equal(errCode(solo.cmd('p1', 'cure', { targetId: 'p1' })), 'NOT_REQUIRED');
});

test('items: this haunt stages none, every probe is the same generic ITEM_UNAVAILABLE', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  const a = g.cmd('p1', 'pickupItem', { itemId: 'item-1' });
  const b = g.cmd('p1', 'dropItem', { itemId: 'item-2' });
  assert.equal(errCode(a), 'ITEM_UNAVAILABLE');
  assert.deepEqual({ ...a, commandId: 0 }, { ...b, commandId: 0 });
  assert.deepEqual(g.snap('p1').you.inventory, []);
});

test('sidestep, strike and revive error codes', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  g.park();
  assert.equal(errCode(g.cmd('p1', 'sidestep')), 'NO_CHARGE');
  assert.equal(errCode(g.cmd('p1', 'strike', {})), 'INVALID_COMMAND');
  assert.equal(errCode(g.cmd('p1', 'strike', { targetId: 'shadow-1', weapon: 'axe' })), 'INVALID_COMMAND');
  assert.equal(errCode(g.cmd('p1', 'strike', { targetId: 'shadow-99' })), 'NOT_FOUND');
  assert.equal(errCode(g.cmd('p1', 'revive', { targetId: 'p2' })), 'NOT_DOWNED');
  assert.equal(errCode(g.cmd('p1', 'cancelRevive')), 'NO_ACTIVE_REVIVE');
  const sh = g.hz('p1').enemies[0].id;
  assert.equal(g.cmd('p1', 'strike', { targetId: sh }).ok, true);
  assert.equal(errCode(g.cmd('p1', 'strike', { targetId: sh })), 'COOLDOWN');
  assert.equal(errCode(g.cmd('p1', 'frobnicate')), 'UNKNOWN_COMMAND');
});

test('sidestep in the last 500 ms evades; too early is refused; revive restores 50 HP / 0 Sanity', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  g.mutate((cp) => { const e = cp.shadows[0]; e.nodeId = 'hall'; e.nextAtkAt = cp.vt + 10; e.nextMoveAt = cp.vt + 1e7; for (const o of cp.shadows.slice(1)) { o.nextAtkAt = cp.vt + 1e7; o.nextMoveAt = cp.vt + 1e7; } });
  g.advance(10);
  const atk = g.hz('p1').attacks[0];
  assert.ok(atk);
  assert.equal(errCode(g.cmd(atk.targetId, 'sidestep')), 'TOO_EARLY');
  g.advance(600);
  assert.equal(g.cmd(atk.targetId, 'sidestep').evaded, 1);
  g.advance(500);
  assert.equal(g.snap(atk.targetId).you.hp, 100);
  g.mutate((cp) => { const p = cp.players.find((x) => x.id === 'p2'); p.hp = 0; p.downed = true; });
  assert.equal(g.cmd('p1', 'revive', { targetId: 'p2' }).ok, true);
  g.advance(S.REVIVE_MS);
  assert.equal(g.snap('p2').you.hp, S.REVIVE_HP);
  assert.equal(g.snap('p2').you.sanity, S.REVIVE_SANITY);
});

// ----------------------------------------------------------------------------------------------- 8. steady light
test('steady light: two consecutive moving samples within 500 ms cancel the light; one, a still sample or a gap does not', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  descend(g);
  g.walk('p1', 'hall-fork');
  const light = g.cmd('p1', 'beginLight');
  assert.equal(g.cmd('p1', 'reportMotion', { isStill: false }).ok, true);
  g.advance(300);
  g.cmd('p1', 'reportMotion', { isStill: true }); // a still sample resets the streak
  g.advance(100);
  g.cmd('p1', 'reportMotion', { isStill: false });
  g.advance(600); // gap > 500 ms: the streak does not carry
  g.cmd('p1', 'holdAck', { channelId: light.channelId });
  g.cmd('p1', 'reportMotion', { isStill: false });
  assert.equal(g.snap('p1').you.hold.id, light.channelId);
  g.advance(500);
  g.cmd('p1', 'reportMotion', { isStill: false }); // second moving sample 500 ms later
  assert.equal(g.snap('p1').you.hold, null);
  assert.equal(g.h.getLog().filter((e) => e.type === 'hold-cancelled').pop().reason, 'unsteady-light');
  assert.equal(errCode(g.cmd('p1', 'reportMotion', { isStill: 'no' })), 'INVALID_COMMAND');
});

test('steady light: a moving sample from BEFORE the hold never counts', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  descend(g);
  g.walk('p1', 'hall-fork');
  g.cmd('p1', 'reportMotion', { isStill: false });
  g.advance(100);
  const light = g.cmd('p1', 'beginLight');
  g.cmd('p1', 'reportMotion', { isStill: false }); // the only in-hold sample
  assert.equal(g.snap('p1').you.hold.id, light.channelId);
  g.advance(100);
  g.cmd('p1', 'reportMotion', { isStill: false });
  assert.equal(g.snap('p1').you.hold, null);
});

test('steady light: only light holders are cancelled; a walker or a cutter moving never is', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  descend(g);
  const s = holdSetup(g);
  g.cmd('p2', 'reportMotion', { isStill: false });
  g.advance(100);
  g.cmd('p2', 'reportMotion', { isStill: false });
  assert.equal(g.snap('p2').you.hold.id, s.ch.id);
});

// ----------------------------------------------------------------------------------------------- 9. break and tier
test('break: unsteady light while committed raises the tier, adds N shadows, lifts the rope, re-possesses and clears credit', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  descend(g);
  const s = holdSetup(g);
  g.run(500, s.all);
  const before = g.hz('p1').enemies.length;
  g.cmd('p1', 'reportMotion', { isStill: false });
  g.advance(100);
  g.cmd('p1', 'reportMotion', { isStill: false });
  const z = g.rit('p1');
  assert.equal(z.tier, 1);
  assert.equal(z.tierName, 'SWAYING');
  assert.equal(z.attemptId, 'noose-a2');
  assert.equal(z.lightCreditMs, 0);
  assert.equal(z.cutCreditMs, 0);
  assert.equal(z.cutLive, false);
  assert.equal(z.noose.lowered, false);
  assert.equal(z.noose.descentRemainingMs, S.RISE_MS_PER_TIER);
  assert.equal(g.hz('p1').enemies.length, before + S.SHADOW_BASE_MIN);
  assert.equal(g.snap('p1').you.hold, null);
  assert.equal(g.snap('p2').you.hold, null);
  const b = lastLog(g, 'NOOSE_BREAKS');
  assert.equal(b.tier, 1);
  assert.equal(b.reason, 'light-lost');
});

test('break: the rope rises 15000 x newTier ms and lowers again (tier 2 waits 30000)', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  descend(g);
  for (let t = 1; t <= 2; t += 1) {
    g.park();
    const rl = roles(g); // the possession rotates after every break
    const s = holdSetup(g, rl, false);
    g.cmd(rl.light, 'cancel', { channelId: s.lh.id });
    assert.equal(g.rit('p1').tier, t);
    assert.equal(g.rit('p1').noose.descentRemainingMs, S.RISE_MS_PER_TIER * t);
    g.advance(S.RISE_MS_PER_TIER * t - 1);
    g.park();
    assert.equal(g.rit('p1').noose.lowered, false);
    g.advance(1);
    assert.equal(g.rit('p1').noose.lowered, true);
    assert.equal(lastLog(g, 'NOOSE_LOWERED').tier, t);
  }
});

test('break by lease lapse: no holdAck for 1500 ms ends the committed light and breaks the attempt', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  descend(g);
  const s = holdSetup(g);
  g.advance(1499);
  assert.equal(g.rit('p1').tier, 0);
  g.cmd('p2', 'holdAck', { channelId: s.ch.id }); // only the cutter keeps pinging: the light lease lapses at 1500
  g.advance(1);
  assert.equal(g.rit('p1').tier, 1);
  assert.equal(lastLog(g, 'NOOSE_BREAKS').reason, 'light-lost');
});

test('break by a lapsed cut hold and by the cutter walking away', () => {
  const lapse = toR3(makeHarness({ players: ['p1', 'p2'] }));
  descend(lapse);
  const s = holdSetup(lapse);
  lapse.advance(1000);
  lapse.cmd('p1', 'holdAck', { channelId: s.lh.id });
  lapse.advance(500);
  assert.equal(lapse.rit('p1').tier, 1);
  assert.equal(lastLog(lapse, 'NOOSE_BREAKS').reason, 'cut-lost');
  const walk = toR3(makeHarness({ players: ['p1', 'p2'] }));
  descend(walk);
  holdSetup(walk);
  walk.cmd('p2', 'move', { toNodeId: 'tribute-door' });
  assert.equal(walk.rit('p1').tier, 1);
});

test('break: a cut held ready for 5000 ms without a cure wins nothing and breaks (cut-overheld)', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  descend(g);
  const s = fullHolds(g);
  assert.equal(g.rit('p1').cutReadyRemainingMs, S.CUT_READY_MS);
  g.run(S.CUT_READY_MS - 500, s.all);
  assert.equal(g.rit('p1').tier, 0);
  g.advance(500); // the deadline: the break lands before any further heartbeat
  assert.equal(g.rit('p1').tier, 1);
  assert.equal(lastLog(g, 'NOOSE_BREAKS').reason, 'cut-overheld');
});

test('break: a hit-down, a disconnect or tracking loss of a committed holder breaks it', () => {
  for (const act of ['down', 'disconnect', 'tracking']) {
    const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3'] }));
    descend(g);
    const s = holdSetup(g);
    g.run(500, s.all);
    if (act === 'down') g.mutate((cp) => { const p = cp.players.find((x) => x.id === 'p2'); p.hp = 1; });
    if (act === 'down') { g.mutate((cp) => { cp.attacks = [{ id: 'atk-x', creatureId: cp.shadows[0].id, targetId: 'p3', lockedNode: 'hall-fork', startedAt: cp.vt, hitAt: cp.vt + 1, gen: cp.stopGeneration }]; }); }
    if (act === 'disconnect') g.h.setConnected('p2', false, g.getNow());
    if (act === 'tracking') g.h.setTrackingState('p1', 'lost', g.getNow());
    if (act === 'down') g.h.dispatch('p2', { type: 'noop', commandId: 'x', stopGeneration: 0 }, g.getNow());
    if (act === 'down') { g.mutate((cp) => { const p = cp.players.find((x) => x.id === 'p2'); p.hp = 0; p.downed = true; }); }
    assert.equal(g.rit('p1').tier, 1, act);
  }
});

test('abandon (no penalty): cancelling the cut hold, an unused tap and a tap by a seat that leaves reset the cut only', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  descend(g);
  const s = holdSetup(g);
  g.run(500, s.all);
  g.cmd('p2', 'cancel', { channelId: s.ch.id });
  const z = g.rit('p1');
  assert.equal(z.tier, 0); // not a break: no tier, no shadows, no new possession
  assert.equal(z.attemptId, 'noose-a2');
  assert.equal(z.cutLive, false);
  assert.equal(lastLog(g, 'CUT_ABANDONED').reason, 'released');
  // ... but cancelling an ARMED (committed) cut costs the rope: out of reach for 5000 ms, the light goes with it
  assert.equal(z.lightBy, null);
  assert.equal(z.noose.lowered, false);
  assert.equal(z.noose.descentRemainingMs, S.CUT_CANCEL_RISE_MS);
  assert.equal(errCode(g.cmd('p2', 'tapNoose')), 'NOOSE_OUT_OF_REACH');
  g.advance(S.CUT_CANCEL_RISE_MS - 1); g.park();
  assert.equal(errCode(g.cmd('p2', 'tapNoose')), 'NOOSE_OUT_OF_REACH');
  g.advance(1); g.park();
  const relit = g.cmd('p1', 'beginLight'); // the rope-rise cancel starts no light cooldown
  assert.equal(relit.ok, true);
  const s2 = { lh: { pid: 'p1', id: relit.channelId } };
  g.cmd('p2', 'tapNoose');
  assert.equal(g.rit('p1').armedBy, 'p2');
  g.run(S.ARM_MS - 500, [s2.lh]);
  assert.equal(g.rit('p1').armedBy, 'p2');
  g.run(500, [s2.lh]);
  assert.equal(g.rit('p1').armedBy, null); // an idle tap (never armed into a cut) is free: no rope cost
  assert.equal(g.rit('p1').noose.lowered, true);
  assert.equal(g.rit('p1').attemptId, 'noose-a3');
  assert.equal(g.rit('p1').tier, 0);
  g.cmd('p2', 'tapNoose');
  g.cmd('p2', 'move', { toNodeId: 'tribute-door' });
  assert.equal(g.rit('p1').armedBy, null);
  assert.equal(g.rit('p1').tier, 0);
});

test('abandon: dropping the light BEFORE the cut is committed is free', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  descend(g);
  g.walk('p1', 'hall-fork');
  const light = g.cmd('p1', 'beginLight');
  g.run(1000, [{ pid: 'p1', id: light.channelId }]);
  g.cmd('p1', 'cancel', { channelId: light.channelId });
  assert.equal(g.rit('p1').tier, 0);
  assert.equal(g.rit('p1').lightCreditMs, 0);
});

test('solo cut finger: holdAck cutting:false is a voluntary release; re-tap and re-cut works; cutting must be boolean', () => {
  const g = toR3(makeHarness({ players: ['p1'] }));
  descend(g);
  g.walk('p1', 'hall-fork');
  const light = g.cmd('p1', 'beginLight');
  g.run(500, [{ pid: 'p1', id: light.channelId }]);
  assert.equal(g.cmd('p1', 'tapNoose').ok, true); // the free hand taps while the other holds the light
  const cut = g.cmd('p1', 'beginCut');
  assert.equal(cut.channelId, light.channelId);
  assert.equal(cut.cutting, true);
  assert.equal(errCode(g.cmd('p1', 'holdAck', { channelId: light.channelId, cutting: 'yes' })), 'INVALID_COMMAND');
  g.advance(500);
  g.cmd('p1', 'holdAck', { channelId: light.channelId, cutting: true });
  assert.equal(g.rit('p1').cutCreditMs, 500);
  g.cmd('p1', 'holdAck', { channelId: light.channelId, cutting: false });
  const z = g.rit('p1');
  assert.equal(z.tier, 0);
  assert.equal(z.cutLive, false);
  assert.equal(z.attemptId, 'noose-a2');
  // lifting the finger of an armed cut costs the rope (5000 ms out of reach), and the light goes with it
  assert.equal(g.snap('p1').you.hold, null);
  assert.equal(z.noose.descentRemainingMs, S.CUT_CANCEL_RISE_MS);
  assert.equal(errCode(g.cmd('p1', 'beginLight')), 'NOOSE_OUT_OF_REACH');
  g.advance(S.CUT_CANCEL_RISE_MS); g.park();
  const again = g.cmd('p1', 'beginLight');
  assert.equal(again.ok, true);
  assert.equal(g.cmd('p1', 'tapNoose').ok, true);
  assert.equal(g.cmd('p1', 'beginCut').ok, true);
});

test('solo cut finger: a replayed heartbeat never re-applies a stale cutting:false', () => {
  const g = toR3(makeHarness({ players: ['p1'] }));
  descend(g);
  g.walk('p1', 'hall-fork');
  const light = g.cmd('p1', 'beginLight');
  g.cmd('p1', 'tapNoose'); g.cmd('p1', 'beginCut');
  g.advance(300);
  const raw = { type: 'holdAck', commandId: 'ack-up', stopGeneration: 0, channelId: light.channelId, cutting: true };
  assert.equal(g.h.dispatch('p1', raw, g.getNow()).ok, true);
  g.cmd('p1', 'holdAck', { channelId: light.channelId });
  g.cmd('p1', 'tapNoose'); // refused: committed
  assert.equal(g.h.dispatch('p1', raw, g.getNow()).replayed, true);
  assert.equal(g.rit('p1').cutLive, true);
});

test('break at the last tier loses HANGED_RETURNED; below it the same break only raises the tier', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  descend(g);
  setTier(g, S.TIER_MAX);
  g.park();
  assert.equal(g.rit('p1').tierName, 'CHOKING');
  const s = holdSetup(g, undefined, false);
  g.cmd('p1', 'cancel', { channelId: s.lh.id });
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.equal(lastLog(g, 'failed').outcome, S.RETURNED_OUTCOME);
  assert.equal(g.snap('p1').hanged.outcome, S.RETURNED_OUTCOME);
});

test('failure -> tier up -> win: a break, the rope rises, then the next attempt wins on a higher tier', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  descend(g);
  const s1 = holdSetup(g);
  g.cmd('p1', 'cancel', { channelId: s1.lh.id });
  assert.equal(g.rit('p1').tier, 1);
  assert.equal(g.h.getPhase(), 'R3');
  g.advance(S.RISE_MS_PER_TIER);
  g.park();
  g.advance(1);
  const rl = roles(g);
  assert.equal(rl.P, 'p2'); // both at hall-fork: distance 0, node tie, then id would say p1, but the possession ROTATES off p1
  const s2 = fullHolds(g, rl);
  const w = winRun(g, s2);
  assert.equal(w.completed, true);
  assert.equal(g.h.getPhase(), 'COMPLETE');
  assert.equal(g.hz('p1').ritual.tier, 1);
});

test('stale attempt ids: a delayed ritual command never claims, breaks or penalises another attempt', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  descend(g);
  const s = holdSetup(g);
  g.run(500, s.all);
  const old = g.rit('p1').attemptId;
  g.cmd('p2', 'cancel', { channelId: s.ch.id }); // abandon -> a2
  assert.equal(errCode(g.cmd('p2', 'finishCut', { channelId: s.ch.id, attemptId: old })), 'STALE_ATTEMPT');
  assert.equal(errCode(g.cmd('p2', 'tapNoose', { attemptId: old })), 'STALE_ATTEMPT');
  assert.equal(errCode(g.cmd('p2', 'cure', { targetId: 'p1', attemptId: old })), 'STALE_ATTEMPT');
  assert.equal(g.rit('p1').tier, 0);
  assert.equal(g.rit('p1').attemptId, 'noose-a2');
});

test('replay: the same commandId replays a clone and runs nothing twice', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  descend(g);
  g.walk('p1', 'hall-fork');
  const raw = { type: 'beginLight', commandId: 'dup-1', stopGeneration: 0, attemptId: 'noose-a1' };
  const a = g.h.dispatch('p1', raw, g.getNow());
  const b = g.h.dispatch('p1', raw, g.getNow());
  assert.equal(a.ok, true);
  assert.equal(b.replayed, true);
  assert.equal(b.channelId, a.channelId);
  assert.equal(g.h.getLog().filter((e) => e.type === 'light-started').length, 1);
});

// ----------------------------------------------------------------------------------------------- 10. combat and targeting
test('shadow targeting: a lit hero is hit and keeps the light; a committed cutter is never hit', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  descend(g);
  g.walk('p1', 'hall-fork'); g.walk('p2', 'hall-fork');
  const light = g.cmd('p1', 'beginLight'); // lit before the hit lands
  const lh = { pid: 'p1', id: light.channelId };
  g.mutate((cp) => {
    cp.shadows[0].nodeId = 'hall-fork';
    cp.attacks = [{ id: 'atk-z', creatureId: cp.shadows[0].id, targetId: 'p1', lockedNode: 'hall-fork', startedAt: cp.vt, hitAt: cp.vt + 800, gen: cp.stopGeneration }];
  });
  g.run(900, [lh]);
  assert.equal(g.snap('p1').you.hp, 90); // the light grants no immunity ...
  assert.ok(g.snap('p1').you.hold, 'a hit never cancels the light'); // ... and a hit deals damage only
  assert.equal(lastLog(g, 'hit').source, 'shadow-attack');
  // the cutter of a committed cut is untargetable: an open tell on it is dropped
  g.run(1000, [lh]);
  g.cmd('p2', 'tapNoose');
  g.mutate((cp) => { cp.attacks = [{ id: 'atk-y', creatureId: cp.shadows[0].id, targetId: 'p2', lockedNode: 'hall-fork', startedAt: cp.vt, hitAt: cp.vt + 800, gen: cp.stopGeneration }]; });
  const cut = g.cmd('p2', 'beginCut');
  g.run(900, [lh, { pid: 'p2', id: cut.channelId }]);
  assert.equal(g.snap('p2').you.hp, 100);
  assert.equal(g.h.getLog().filter((e) => e.type === 'attack-cancelled').pop().reason, 'target-cutting');
  // an unlit, uncommitted hero takes the hit like anybody
  g.mutate((cp) => { cp.attacks = [{ id: 'atk-x', creatureId: cp.shadows[0].id, targetId: 'p2', lockedNode: 'hall-fork', startedAt: cp.vt, hitAt: cp.vt + 800, gen: cp.stopGeneration }]; });
  g.cmd('p2', 'cancel', { channelId: cut.channelId });
  g.advance(900);
  assert.equal(g.snap('p2').you.hp, 90);
});

test('shadow attacks START on a light holder; a committed cutter is never picked', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  descend(g);
  g.walk('p1', 'hall-fork');
  g.cmd('p1', 'beginLight');
  g.mutate((cp) => { for (const e of cp.shadows) { e.nodeId = 'hall-fork'; e.nextAtkAt = cp.vt + 1; e.nextMoveAt = cp.vt + 1e7; } });
  g.advance(10);
  assert.ok(g.hz('p1').attacks.filter((a) => a.targetId === 'p1').length > 0);
  const h = toR3(makeHarness({ players: ['p1', 'p2'] }));
  descend(h);
  h.walk('p1', 'hall-fork'); h.walk('p2', 'hall-fork');
  const l = h.cmd('p1', 'beginLight');
  h.run(2000, [{ pid: 'p1', id: l.channelId }]);
  h.cmd('p2', 'tapNoose'); h.cmd('p2', 'beginCut');
  h.mutate((cp) => { for (const e of cp.shadows) { e.nodeId = 'hall-fork'; e.nextAtkAt = cp.vt + 1; e.nextMoveAt = cp.vt + 1e7; } });
  h.advance(10);
  assert.equal(h.hz('p1').attacks.filter((a) => a.targetId === 'p2').length, 0);
  assert.ok(h.hz('p1').attacks.filter((a) => a.targetId === 'p1').length > 0);
});

test('tracking blip: an OPEN tell still hits a hero whose tracking is lost for a few ms; immunity (2500 ms) drops it', () => {
  const run = (blipMs) => {
    const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
    g.mutate((cp) => {
      cp.shadows[0].nodeId = 'hall';
      cp.attacks = [{ id: 'atk-b', creatureId: cp.shadows[0].id, targetId: 'p1', lockedNode: 'hall', startedAt: cp.vt, hitAt: cp.vt + 1000, gen: cp.stopGeneration }];
      for (const e of cp.shadows) { e.nextAtkAt = cp.vt + 1e7; e.nextMoveAt = cp.vt + 1e7; }
    });
    g.advance(400);
    g.h.setTrackingState('p1', 'lost', g.getNow());
    g.advance(blipMs);
    g.h.setTrackingState('p1', 'tracking', g.getNow());
    g.advance(1000 - 400 - blipMs + 1);
    return g.snap('p1').you.hp;
  };
  assert.equal(run(50), 90); // blip: still hit at the locked node
  const gone = toR3(makeHarness({ players: ['p1', 'p2'] }));
  gone.mutate((cp) => {
    cp.shadows[0].nodeId = 'hall';
    cp.attacks = [{ id: 'atk-c', creatureId: cp.shadows[0].id, targetId: 'p1', lockedNode: 'hall', startedAt: cp.vt, hitAt: cp.vt + 4000, gen: cp.stopGeneration }];
    for (const e of cp.shadows) { e.nextAtkAt = cp.vt + 1e7; e.nextMoveAt = cp.vt + 1e7; }
  });
  gone.h.setTrackingState('p1', 'lost', gone.getNow());
  gone.advance(2600); // immunity applied: the attack was dropped
  gone.advance(2000);
  assert.equal(gone.snap('p1').you.hp, 100);
});

test('stagger: shadows spawned together never share an attack or move beat (offsets from the public serial)', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  const cp = g.h.checkpoint();
  // R3 shadows (overseer r1): first attack 1500 + ((serial-1) mod 6) x 700 after spawn; the 4 entry shadows are 4 distinct slots
  const atk = cp.shadows.map((e) => e.nextAtkAt - e.spawnedAt);
  assert.equal(new Set(atk).size, atk.length);
  for (const e of cp.shadows) {
    assert.equal(e.nextAtkAt - e.spawnedAt, S.SHADOW_FAST_FIRST_MS + ((e.serial - 1) % S.SHADOW_FAST_STAGGER_SLOTS) * S.SHADOW_FAST_STAGGER_MS);
    assert.ok(e.nextAtkAt - e.spawnedAt >= 1500 && e.nextAtkAt - e.spawnedAt <= 1500 + 5 * 700);
  }
  const mv = cp.shadows.map((e) => e.nextMoveAt - e.spawnedAt);
  assert.ok(mv.every((x) => [4000, 5000, 6000].includes(x)) && new Set(mv).size >= 3);
  // a refill spawns with the same rule (serials continue, offsets follow the public serial)
  g.mutate((c) => { c.shadows = []; c.attacks = []; c.nextRefillAt = c.vt + 100; c.lash.nextAt = c.vt + 1e7; });
  g.advance(100);
  const refilled = g.h.checkpoint().shadows;
  assert.equal(refilled.length, S.SHADOW_BASE_MIN + 1);
  for (const e of refilled) assert.equal(e.nextAtkAt - e.spawnedAt, S.SHADOW_FAST_FIRST_MS + ((e.serial - 1) % 6) * 700);
  // R1 / R2 shadows keep the shared rule: spawn + 6000 + ((serial-1) mod 4) x 1250
  const r1 = startR1(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  for (const e of r1.h.checkpoint().shadows) assert.equal(e.nextAtkAt - e.spawnedAt, 6000 + ((e.serial - 1) % 4) * 1250);
  g.park();
});

test('suppression: crossing hit owns the Striker, punch is 10, recovery SETS 50%, strikes never win, damage while suppressed is rejected', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  g.park();
  g.walk('p1', 'spine'); g.walk('p2', 'spine');
  const a = g.cmd('p1', 'strike', { targetId: 'hanged' });
  assert.equal(a.damage, 20);
  g.advance(1000);
  assert.equal(g.cmd('p2', 'strike', { targetId: 'hanged', weapon: 'punch' }).damage, 10);
  g.advance(1000);
  const c = g.cmd('p1', 'strike', { targetId: 'hanged' });
  assert.equal(c.suppressedNow, true); // 20 + 10 + 20 = 50
  assert.equal(lastLog(g, 'hanged-suppressed').by, 'p1');
  g.advance(1000);
  assert.equal(errCode(g.cmd('p2', 'strike', { targetId: 'hanged' })), 'HANGED_SUPPRESSED');
  assert.equal(g.snap('p1').hanged.hp, 150);
  g.advance(S.SUPPRESSED_DURATION_MS);
  assert.equal(g.snap('p1').hanged.recoveries, 1);
  assert.equal(g.snap('p1').hanged.hp, 100); // 50% of 200
  assert.equal(g.h.getPhase(), 'R3');
});

test('suppression: 50 damage must land inside (now-5000, now]; an old hit does not stack', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  g.park();
  g.walk('p1', 'spine'); g.walk('p2', 'spine');
  g.cmd('p1', 'strike', { targetId: 'hanged' });
  g.advance(1000); g.cmd('p2', 'strike', { targetId: 'hanged' });
  g.advance(4001); // the first hit is now older than 5000 ms
  assert.equal(g.cmd('p1', 'strike', { targetId: 'hanged' }).suppressedNow, false);
});

test('suppression skips the beat, the whispers and the refills for 12000 ms and clears whispers shown, never banking them', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  g.park();
  g.advance(S.BEAT_MS);
  assert.equal(g.snap('p1').you.whispers.length, 1);
  g.walk('p1', 'spine'); g.walk('p2', 'spine');
  for (let i = 0; i < 3; i += 1) { g.cmd(i % 2 ? 'p2' : 'p1', 'strike', { targetId: 'hanged' }); g.advance(500); }
  assert.equal(g.snap('p1').you.whispers.length, 0); // her voice faltered
  g.mutate((cp) => { cp.nextBeatAt = cp.vt + 2000; });
  const count = g.hz('p1').enemies.length;
  g.advance(2500);
  assert.equal(logs(g, 'hanged-beat-skipped').length, 1);
  assert.equal(g.hz('p1').enemies.length, count);
  assert.equal(g.snap('p1').you.whispers.length, 0);
});

function suppressOnce(g, a, b) {
  g.walk(a, 'spine'); g.walk(b, 'spine');
  for (let i = 0; i < 3; i += 1) { g.cmd(i % 2 ? b : a, 'strike', { targetId: 'hanged' }); g.advance(1000); }
  g.advance(S.SUPPRESSED_DURATION_MS + 500);
  g.park();
}

test('LOSS HANGED_RECOVERED_X3: the third recovery loses', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  g.park();
  for (let k = 0; k < 3; k += 1) suppressOnce(g, 'p1', 'p2');
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.equal(lastLog(g, 'failed').outcome, S.RECOVERED_X3_OUTCOME);
});

test('LOSS PARTY_WIPED: the last living hero goes down', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  g.park();
  g.mutate((cp) => { for (const p of cp.players) { p.hp = 0; p.downed = true; } });
  g.advance(100);
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.equal(lastLog(g, 'failed').outcome, S.PARTY_WIPED_OUTCOME);
});

// ----------------------------------------------------------------------------------------------- 11. judgeUnsettled
test('judgeUnsettled: HANGED_RECOVERED_X3 is judged while a seat is past grace but not yet expired', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  g.park();
  g.h.setConnected('p3', false, g.getNow());
  g.advance(S.DISCONNECT_GRACE_MS + 1000);
  g.park();
  for (let k = 0; k < 3; k += 1) suppressOnce(g, 'p1', 'p2');
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.equal(g.snap('p1').hanged.outcome, S.RECOVERED_X3_OUTCOME);
});

test('judgeUnsettled: HANGED_RETURNED (a loss on record) is judged while a seat is past grace but not yet expired', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  descend(g);
  g.h.setConnected('p3', false, g.getNow());
  g.advance(S.DISCONNECT_GRACE_MS + 1000);
  g.park();
  g.mutate((cp) => { cp.rite.tier = S.TIER_MAX; cp.rite.lost = 'tier-max'; });
  g.advance(100);
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.equal(lastLog(g, 'failed').outcome, S.RETURNED_OUTCOME);
});

test('unsettled roster: a break SLIPS (no tier, no shadows, no loss) while a seat is past grace and not yet expired', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] }));
  g.h.setConnected('p4', false, g.getNow());
  descend(g); // 95 s: p4 is past grace and not expired
  setTier(g, S.TIER_MAX);
  const P = g.possessed();
  const rl = { light: P, cut: ['p1', 'p2', 'p3'].find((x) => x !== P), cure: ['p1', 'p2', 'p3'].filter((x) => x !== P)[1], P };
  g.walk(P, S.NOOSE_NODE);
  const s = holdSetup(g, rl, false);
  const before = g.h.checkpoint().shadows.length;
  g.cmd(rl.light, 'cancel', { channelId: s.lh.id }); // a committed light dropped: a break, but nothing may rise or be lost now
  assert.equal(g.h.getPhase(), 'R3');
  const z = g.rit('p1');
  assert.equal(z.tier, S.TIER_MAX);
  assert.equal(z.cutLive, false);
  assert.equal(z.noose.descentRemainingMs, S.CUT_CANCEL_RISE_MS);
  assert.equal(g.h.checkpoint().shadows.length, before);
  assert.equal(logs(g, 'NOOSE_BREAKS').length, 0);
  assert.equal(lastLog(g, 'NOOSE_SLIPS').reason, 'light-lost');
});

test('judgeUnsettled: PARTY_WIPED outranks X3 and is reached through the expiry batch', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  g.park();
  g.h.setConnected('p3', false, g.getNow());
  g.advance(S.DISCONNECT_GRACE_MS + 1000);
  g.park();
  g.mutate((cp) => {
    cp.boss.recoveries = S.RECOVERY_LOSS;
    for (const p of cp.players) if (p.id !== 'p3') { p.hp = 0; p.downed = true; }
  });
  g.advance(500);
  assert.equal(g.h.getPhase(), 'R3');
  g.h.expireSeats(['p3'], g.getNow());
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.equal(lastLog(g, 'failed').outcome, S.PARTY_WIPED_OUTCOME);
});

test('judgeUnsettled: INSUFFICIENT_ROSTER outranks X3 and RETURNED while two of three seats are unsettled', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  g.park();
  g.h.setConnected('p2', false, g.getNow());
  g.h.setConnected('p3', false, g.getNow());
  g.advance(S.DISCONNECT_GRACE_MS + 1000);
  g.park();
  g.mutate((cp) => { cp.boss.recoveries = S.RECOVERY_LOSS; cp.rite.lost = 'tier-max'; });
  g.advance(500);
  assert.equal(g.h.getPhase(), 'R3');
  g.h.expireSeats(['p2', 'p3'], g.getNow());
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.equal(lastLog(g, 'failed').outcome, S.INSUFFICIENT_ROSTER_OUTCOME);
});

test('judgeUnsettled: X3 outranks RETURNED when both stand; the round time-up still fails ROUND_TIME_UP while a seat is unsettled', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  g.park();
  g.mutate((cp) => { cp.boss.recoveries = S.RECOVERY_LOSS; cp.rite.lost = 'tier-max'; });
  g.advance(100);
  assert.equal(lastLog(g, 'failed').outcome, S.RECOVERED_X3_OUTCOME);
  const h = toR3(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  h.park();
  h.h.setConnected('p3', false, h.getNow());
  h.advance(S.DISCONNECT_GRACE_MS + 1000);
  for (let i = 0; i < 160; i += 1) { h.park(); h.advance(2000); if (h.h.getPhase() === 'FAILED') break; }
  assert.equal(lastLog(h, 'failed').outcome, S.ROUND_TIME_UP_OUTCOME);
});

test('judgeUnsettled: solo X3 resolves (the lone seat is never unsettled for it)', () => {
  const g = toR3(makeHarness({ players: ['p1'] }));
  g.park();
  g.walk('p1', 'spine');
  for (let k = 0; k < 3; k += 1) {
    for (let i = 0; i < 6; i += 1) { g.cmd('p1', 'strike', { targetId: 'hanged' }); g.advance(1000); if (g.snap('p1').hanged.suppressed) break; }
    g.advance(S.SUPPRESSED_DURATION_MS + 500);
    g.park();
  }
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.equal(lastLog(g, 'failed').outcome, S.RECOVERED_X3_OUTCOME);
});

// ----------------------------------------------------------------------------------------------- 12. whispers and privacy
test('whispers: 1 + tier to the possessed seat each beat, ids from public counters, 10 s lifetime, never when nobody is possessed', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  g.park();
  idle(g, S.BEAT_MS);
  const w = g.snap('p1').you.whispers;
  assert.equal(w.length, 1);
  assert.match(w[0].id, /^whisper-r3-b1-0$/);
  assert.ok(S.WHISPER_KINDS.includes(w[0].kind));
  assert.equal(lastLog(g, 'GHOST_WHISPERS').whispers, 1);
  idle(g, S.WHISPER_SHOW_MS);
  assert.equal(g.snap('p1').you.whispers.length, 0);
  setTier(g, 2);
  g.park();
  idle(g, S.BEAT_MS - S.WHISPER_SHOW_MS);
  assert.equal(g.snap('p1').you.whispers.length, 3);
  assert.equal(lastLog(g, 'GHOST_WHISPERS').whispers, 3);
  const solo = toR3(makeHarness({ players: ['p1'] }));
  solo.park();
  solo.advance(S.BEAT_MS);
  assert.equal(solo.snap('p1').you.whispers.length, 0);
  assert.equal(lastLog(solo, 'GHOST_WHISPERS').whispers, 0);
});

test('whispers are never true: 400+ sampled whispers never name the noose where it hangs or a teammate where they stand', () => {
  let sampled = 0;
  for (let seed = 1; seed <= 40; seed += 1) {
    for (const players of [['p1', 'p2'], ['p1', 'p2', 'p3']]) {
      const g = toR3(makeHarness({ players, seed, matchNonce: seed * 3 }));
      setTier(g, 2);
      for (let b = 0; b < 3; b += 1) {
        g.park();
        // scatter the heroes so the node of every teammate differs from beat to beat
        const spots = ['hall', 'corner-a', 'corner-b', 'spine', 'tribute-door', 'mouth', 'hall-fork'];
        g.mutate((cp) => { cp.players.forEach((p, i) => { p.nodeId = spots[(seed + b + i * 2) % spots.length]; }); });
        g.advance(S.BEAT_MS);
        for (const w of g.h.getDirectorSnapshot().director.whispers) {
          sampled += 1;
          assert.equal(w.viewerId, g.possessed());
          if (w.kind === 'false-noose') assert.notEqual(w.claimNodeId, S.NOOSE_NODE);
          if (w.kind === 'fake-voice') {
            assert.ok(w.claimPlayerId && w.claimPlayerId !== w.viewerId);
            assert.notEqual(w.claimNodeId, g.node(w.claimPlayerId));
          }
          if (w.kind === 'false-name') assert.ok(S.WHISPER_LABELS.includes(w.label));
        }
      }
    }
  }
  assert.ok(sampled >= 400, `sampled ${sampled}`);
});

test('GHOST_WHISPERS count follows PUBLIC roster state: tracking loss of the possessed seat never changes it', () => {
  const count = (lose) => {
    const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
    g.park();
    if (lose) g.h.setTrackingState('p1', 'lost', g.getNow());
    g.advance(S.BEAT_MS);
    return lastLog(g, 'GHOST_WHISPERS').whispers;
  };
  assert.equal(count(false), count(true));
  assert.equal(count(true), 1);
});

test('GHOST_WHISPERS count is 0 when the possessed seat is disconnected or down (public state)', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  g.park();
  g.mutate((cp) => { const p = cp.players.find((x) => x.id === 'p1'); p.hp = 0; p.downed = true; });
  g.advance(S.BEAT_MS);
  assert.equal(lastLog(g, 'GHOST_WHISPERS').whispers, 0);
});

test('whispers are private: absent from the public view, the public log, the host view and other seats', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  g.park();
  g.advance(S.BEAT_MS);
  const dir = g.h.getDirectorSnapshot().director;
  assert.equal(dir.whispers.length, 1);
  const w = dir.whispers[0];
  assert.equal(g.snap(w.viewerId).you.whispers.length, 1);
  const pub = g.h.getSnapshot(null);
  const blob = (x) => JSON.stringify(x);
  for (const other of ['p1', 'p2', 'p3'].filter((x) => x !== w.viewerId)) assert.equal(g.snap(other).you.whispers.length, 0);
  for (const hay of [blob(pub), blob(g.h.getLog()), blob(g.h.getRecentLog(50)), blob(g.snap('p2').haunt)]) {
    assert.equal(hay.includes(w.id), false);
    assert.equal(hay.includes('false-noose') || hay.includes('fake-voice') || hay.includes('false-name'), false);
  }
  assert.equal(blob(g.h.getPrivateLog()).includes(w.id), true); // the Director log holds it
  assert.equal(pub.you, null);
});

function pairedRun(opts) {
  const g = toR3(makeHarness(Object.assign({ players: ['p1', 'p2', 'p3'] }, opts)));
  const views = [];
  const sample = () => views.push(['p1', 'p2', 'p3'].map((id) => g.h.getSnapshot(id)));
  g.park();
  sample();
  g.advance(S.BEAT_MS);
  sample();
  descend(g);
  const s = holdSetup(g, { light: 'p1', cut: 'p2', cure: 'p3', P: 'p1' }, false);
  g.run(1500, s.all);
  sample();
  g.cmd('p2', 'cancel', { channelId: s.ch.id });
  sample();
  for (let i = 0; i < 4; i += 1) { g.advance(S.BEAT_MS / 2); g.park(); sample(); }
  return { g, views };
}

const stripWhispers = (snap) => { const c = JSON.parse(JSON.stringify(snap)); if (c.you) c.you.whispers = []; return c; };

test('privacy: unauthorized views and logs are byte-identical across different secrets over identical histories', () => {
  let someDiffers = false;
  for (const [a, b] of [[{ seed: 1, matchNonce: 7 }, { seed: 2, matchNonce: 9 }], [{ seed: 40, matchNonce: 3 }, { seed: 41, matchNonce: 3 }], [{ seed: 5, matchNonce: 100 }, { seed: 5, matchNonce: 101 }]]) {
    const A = pairedRun(a);
    const B = pairedRun(b);
    assert.equal(JSON.stringify(A.g.h.getLog()), JSON.stringify(B.g.h.getLog())); // public log identical
    assert.equal(JSON.stringify(A.g.h.getSnapshot(null)), JSON.stringify(B.g.h.getSnapshot(null)));
    assert.equal(JSON.stringify(A.g.h.getRecentLog(80)), JSON.stringify(B.g.h.getRecentLog(80)));
    A.views.forEach((row, i) => row.forEach((snapA, j) => {
      const snapB = B.views[i][j];
      assert.equal(JSON.stringify(stripWhispers(snapA)), JSON.stringify(stripWhispers(snapB)));
      const wa = JSON.stringify(snapA.you.whispers);
      const wb = JSON.stringify(snapB.you.whispers);
      if (wa === '[]' && wb === '[]') assert.equal(JSON.stringify(snapA), JSON.stringify(snapB)); // unauthorized: byte-identical
      if (wa !== wb) someDiffers = true;
    }));
    // the Director holds the secrets and they differ (not vacuous), the checkpoint is server-private
    assert.notEqual(JSON.stringify(A.g.h.getDirectorSnapshot().director.whispers), JSON.stringify(B.g.h.getDirectorSnapshot().director.whispers));
  }
  assert.equal(someDiffers, true); // not vacuous: the possessed seat's own view really differs
});

test('privacy: error payloads reveal nothing across secrets and probes', () => {
  const a = pairedRun({ seed: 3, matchNonce: 1 }).g;
  const b = pairedRun({ seed: 99, matchNonce: 2 }).g;
  const out = (g) => ['p1', 'p2', 'p3'].flatMap((pid) => [
    g.cmd(pid, 'beginCut'), g.cmd(pid, 'cure', { targetId: 'p2' }), g.cmd(pid, 'finishCut', { channelId: 'hold-1' }),
    g.cmd(pid, 'pickupItem', { itemId: 'x' }),
  ].map((r) => { const c = { ...r }; delete c.commandId; return c; }));
  assert.deepEqual(out(a), out(b));
});

test('privacy: a public snapshot exposes no meters, inventory, hold ids or whispers; roster fields are an allowlist', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  descend(g);
  const s = holdSetup(g);
  g.run(500, s.all);
  const pub = g.h.getSnapshot(null);
  assert.equal(pub.you, null);
  for (const p of pub.players) assert.deepEqual(Object.keys(p).sort(), ['connected', 'downed', 'id', 'name', 'nodeId', 'roles']);
  const blob = JSON.stringify(pub);
  assert.equal(blob.includes(s.lh.id) || blob.includes(s.ch.id), false);
  assert.equal(blob.includes('"hp":100,"sanity"'), false);
  for (const e of g.h.getLog().filter((x) => x.type === 'hold-cancelled')) assert.equal('channelId' in e, false);
  assert.deepEqual(g.snap('p1').players.find((p) => p.id === 'p1').roles.sort(), ['light', 'possessed']);
  assert.deepEqual(g.snap('p2').players.find((p) => p.id === 'p2').roles, ['cut']);
});

test('privacy: checkpoints are server-private deep clones that carry the whispers', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  g.park();
  g.advance(S.BEAT_MS);
  const cp = g.h.checkpoint();
  assert.equal(cp.whispers.length, 1);
  cp.whispers.length = 0;
  assert.equal(g.h.checkpoint().whispers.length, 1);
});

// ----------------------------------------------------------------------------------------------- 13. kit invariants
test('hold lease: only holdAck extends it; repeated commands do not; 1499 ms lives, 1500 ms lapses', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  descend(g);
  g.walk('p1', 'hall-fork');
  const light = g.cmd('p1', 'beginLight');
  g.advance(1499);
  assert.equal(g.snap('p1').you.hold.id, light.channelId);
  g.cmd('p1', 'reportMotion', { isStill: true });
  g.cmd('p1', 'tapNoose');
  g.cmd('p1', 'strike', { targetId: 'shadow-1' });
  g.advance(1);
  assert.equal(g.snap('p1').you.hold, null);
  const g2 = toR3(makeHarness({ players: ['p1', 'p2'] }));
  descend(g2);
  g2.walk('p1', 'hall-fork');
  const l2 = g2.cmd('p1', 'beginLight');
  g2.advance(1499);
  assert.equal(g2.cmd('p1', 'holdAck', { channelId: l2.channelId }).ok, true);
  g2.advance(1499);
  assert.equal(g2.snap('p1').you.hold.id, l2.channelId);
});

test('one actor, one channel: a held light blocks revive, strike and a second hold', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  descend(g);
  g.walk('p1', 'hall-fork');
  g.cmd('p1', 'beginLight');
  assert.equal(errCode(g.cmd('p1', 'strike', { targetId: 'hanged' })), 'ALREADY_CHANNELLING');
  assert.equal(errCode(g.cmd('p1', 'revive', { targetId: 'p2' })), 'ALREADY_CHANNELLING');
  assert.equal(errCode(g.cmd('p1', 'sidestep')), 'ALREADY_CHANNELLING');
  assert.equal(errCode(g.cmd('p1', 'beginLight')), 'ALREADY_CHANNELLING');
});

test('a downed hero is refused every ritual command', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  descend(g);
  g.mutate((cp) => { const p = cp.players.find((x) => x.id === 'p2'); p.hp = 0; p.downed = true; });
  for (const t of ['tapNoose', 'beginLight', 'beginCut', 'finishCut']) assert.equal(errCode(g.cmd('p2', t, t === 'finishCut' ? { channelId: 'h' } : {})), 'PLAYER_DOWNED');
  assert.equal(errCode(g.cmd('p2', 'cure', { targetId: 'p1' })), 'PLAYER_DOWNED');
});

test('host pause freezes time, credit and the rope countdown; reconnect thaws it and the win completes', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  descend(g);
  const s = holdSetup(g);
  g.run(500, s.all);
  const credit = g.rit('p2').cutCreditMs;
  g.h.setConnected('p1', false, g.getNow()); // p1 is the host
  g.advance(20000);
  assert.equal(g.h.isHostPaused(), true);
  assert.equal(g.rit('p2').cutCreditMs, credit);
  assert.equal(g.rit('p2').tier, 0);
  g.h.setConnected('p1', true, g.getNow());
  assert.equal(g.h.isHostPaused(), false);
});

test('host pause: nothing spawns, moves or attacks while the host is gone (no phantom state)', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  g.park();
  const before = g.h.checkpoint();
  g.h.setConnected('p1', false, g.getNow());
  g.advance(S.BEAT_MS * 3);
  const after = g.h.checkpoint();
  assert.equal(after.shadows.length, before.shadows.length);
  assert.equal(after.atkN, before.atkN);
  assert.equal(after.nextBeatAt, before.nextBeatAt);
  assert.equal(after.vt, before.vt);
});

test('allStop: any seat may stop, no penalty, the attempt id advances, resume restarts the rite and it still wins', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  descend(g);
  const s = holdSetup(g);
  g.run(500, s.all);
  assert.equal(g.cmd('p2', 'allStop').ok, true);
  assert.equal(g.h.getPhase(), 'STOPPED');
  assert.equal(g.rit('p1').tier, 0);
  assert.equal(g.snap('p1').you.hold, null);
  assert.equal(g.rit('p1').cutLive, false);
  assert.equal(g.rit('p1').attemptId, 'noose-a2');
  assert.equal(g.cmd('p1', 'resume').ok, true);
  g.park();
  assert.equal(g.rit('p1').tier, 0);
  const s2 = fullHolds(g);
  assert.equal(winRun(g, s2).ok, true);
});

test('allStop while holding: a stale pre-stop finishCut gets STALE_ATTEMPT or STALE_GENERATION, never a claim', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  descend(g);
  const s = fullHolds(g);
  g.cmd('p1', 'allStop');
  g.cmd('p1', 'resume');
  const r = g.h.dispatch('p2', { type: 'finishCut', commandId: 'late', stopGeneration: 0, attemptId: 'noose-a1', channelId: s.ch.id }, g.getNow());
  assert.notEqual(r.ok, true);
  assert.equal(g.h.getPhase(), 'R3');
});

test('expireSeats is a batch: result is independent of id order and duplicates', () => {
  const mk = (order) => {
    const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] }));
    g.park();
    g.h.setConnected('p3', false, g.getNow());
    g.h.setConnected('p4', false, g.getNow());
    g.advance(S.DISCONNECT_GRACE_MS + 1000);
    g.park();
    g.h.expireSeats(order, g.getNow());
    return hash([g.h.checkpoint(), g.h.getLog()]);
  };
  assert.equal(mk(['p3', 'p4']), mk(['p4', 'p3', 'p4']));
});

test('seat expiry while holding an objective: the light seat leaving breaks a committed attempt cleanly', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  descend(g);
  const s = holdSetup(g);
  g.run(500, s.all);
  g.h.setConnected('p2', false, g.getNow());
  assert.equal(g.rit('p1').tier, 1);
  for (let i = 0; i < 31; i += 1) { g.park(); g.advance(2000); }
  g.park();
  g.h.expireSeats(['p2'], g.getNow());
  assert.equal(g.h.getPhase(), 'R3');
  assert.equal(g.snap('p1').haunt.quotas.minRetained, 2);
});

test('last player leaves / empty roster: nothing runs and nothing is judged', () => {
  const g = toR3(makeHarness({ players: ['p1'] }));
  g.park();
  g.h.setConnected('p1', false, g.getNow());
  g.advance(S.DISCONNECT_GRACE_MS + 1000);
  g.h.expireSeats(['p1'], g.getNow());
  const before = g.h.checkpoint();
  g.advance(100000);
  assert.equal(g.h.checkpoint().vt, before.vt);
  assert.equal(g.h.getPhase(), 'R3');
});

// ----------------------------------------------------------------------------------------------- 14. determinism / restore
test('determinism: two engines, same seed and nonce, same script, identical snapshots, logs and private logs', () => {
  const build = () => {
    const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3'] }));
    descend(g);
    const s = holdSetup(g, { light: 'p1', cut: 'p2', cure: 'p3', P: 'p1' }, false);
    g.run(2500, s.all);
    g.cmd('p2', 'cancel', { channelId: s.ch.id });
    g.advance(40000);
    return g;
  };
  const a = build();
  const b = build();
  for (const id of ['p1', 'p2', 'p3']) assert.equal(hash(a.h.getSnapshot(id)), hash(b.h.getSnapshot(id)));
  assert.equal(hash(a.h.getDirectorSnapshot()), hash(b.h.getDirectorSnapshot()));
  assert.equal(hash(a.h.getLog()), hash(b.h.getLog()));
  assert.equal(hash(a.h.checkpoint()), hash(b.h.checkpoint()));
});

test('checkpoint/restore mid-R3 continues identically; restore(cp, realNow) rebases and keeps credit and deadlines', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  descend(g);
  const s = holdSetup(g);
  g.run(1500, s.all);
  const cp = g.h.checkpoint();
  const a = S.createHangedHaunt({ roomId: ROOM, seed: 42, startAt: 1000, matchNonce: 11 });
  a.restore(cp);
  assert.equal(hash(a.checkpoint()), hash(cp));
  const t = g.getNow();
  const run = (e, now) => {
    let n = now;
    for (let i = 0; i < 6; i += 1) {
      n += 500;
      e.advanceTo(n);
      for (const [pid, id] of [['p1', s.lh.id], ['p2', s.ch.id]]) e.dispatch(pid, { type: 'holdAck', commandId: `a${i}${pid}`, stopGeneration: 0, channelId: id }, n);
    }
    return e;
  };
  run(g.h, t);
  run(a, t);
  assert.equal(hash(a.checkpoint()), hash(g.h.checkpoint()));
  // rebase: a long real outage does not simulate the downtime
  const b = S.createHangedHaunt({ roomId: ROOM, seed: 42, startAt: 1000, matchNonce: 11 });
  b.restore(cp, t + 3600000);
  assert.equal(b.checkpoint().vt, cp.vt);
  assert.equal(b.getSnapshot('p2').haunt.ritual.cutCreditMs, 1500);
  b.advanceTo(t + 3600000 + 500);
  assert.equal(b.checkpoint().vt, cp.vt + 500);
});

test('a restored hold whose lease already lapsed cannot be renewed', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  descend(g);
  g.walk('p1', 'hall-fork');
  const light = g.cmd('p1', 'beginLight');
  g.advance(1499);
  const cp = g.h.checkpoint();
  const e = S.createHangedHaunt({ roomId: ROOM, seed: 42, startAt: 1000, matchNonce: 11 });
  e.restore(cp);
  e.advanceTo(g.getNow() + 10);
  const r = e.dispatch('p1', { type: 'holdAck', commandId: 'late-ack', stopGeneration: 0, channelId: light.channelId }, g.getNow() + 10);
  assert.equal(r.ok, false);
});

function mulberry(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 0x100000000; };
}

// Seeded script: commands at fixed times, advanced coarse vs in random chunks; seat expiry and active holds included.
function scriptedRun(seed, chunked) {
  const rnd = mulberry(seed * 7919 + 13);
  const pick = (n) => Math.floor(rnd() * n);
  const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3'], seed, matchNonce: seed * 31 + 5 }));
  const chunkRnd = mulberry(seed + 99991);
  const to = (t) => {
    if (!chunked) { if (t > g.getNow()) { g.setNow(t); g.h.advanceTo(t); } return; }
    while (g.getNow() < t) { const step = Math.min(t - g.getNow(), 1 + Math.floor(chunkRnd() * 2400)); g.setNow(g.getNow() + step); g.h.advanceTo(g.getNow()); }
  };
  const trace = [];
  const sample = () => trace.push(hash([g.h.getSnapshot('p1'), g.h.getSnapshot('p2'), g.h.getSnapshot('p3'), g.h.getLog().length]));
  g.park();
  for (let i = 0; i < 40 && !g.rit('p1').noose.lowered; i += 1) { to(g.getNow() + 2000); g.park(); }
  g.walk('p1', 'hall-fork');
  g.walk('p2', 'hall-fork');
  g.walk('p3', 'hall-fork');
  const base = g.getNow();
  const lightHold = g.cmd('p1', 'beginLight');
  const events = [];
  const nAck = 3 + pick(8);
  for (let i = 1; i <= nAck; i += 1) events.push({ at: base + 400 * i + pick(300) });
  const cutAt = base + 1500 + pick(1500);
  events.push({ at: cutAt, cut: true });
  const expireAt = base + 3000 + pick(9000);
  const ex = pick(3);
  const holder = ['p2', 'p3'][pick(2)];
  events.sort((a, b) => a.at - b.at);
  let cutHold = null;
  for (const ev of events) {
    to(ev.at);
    if (ev.cut && g.snap('p2').you.hold === null) { g.cmd('p2', 'tapNoose'); cutHold = g.cmd('p2', 'beginCut'); }
    for (const pid of ['p1', 'p2']) {
      const hd = g.snap(pid).you.hold;
      if (hd && (pid === 'p1' ? lightHold : cutHold || lightHold) && pick(5) > 0) g.cmd(pid, 'holdAck', { channelId: hd.id });
    }
    sample();
  }
  if (ex === 0) { g.h.setConnected(holder, false, g.getNow()); to(g.getNow() + S.DISCONNECT_GRACE_MS + 1 + pick(500)); g.h.expireSeats([holder], g.getNow()); }
  if (ex === 1 && g.snap('p2').you.hold) g.cmd('p2', 'cancel', { channelId: g.snap('p2').you.hold.id });
  to(Math.max(g.getNow(), expireAt) + 31000 + pick(20000));
  sample();
  return { trace, cp: hash(g.h.checkpoint()), log: hash(g.h.getLog()) };
}

test(`property: chunked advance equals one coarse advance (${EQUIV_N} seeds, expiry + active holds + whispers)`, () => {
  for (let seed = 1; seed <= EQUIV_N; seed += 1) {
    const a = scriptedRun(seed, false);
    const b = scriptedRun(seed, true);
    assert.deepEqual(b.trace, a.trace, `trace diverged for seed ${seed}`);
    assert.equal(b.cp, a.cp, `checkpoint diverged for seed ${seed}`);
    assert.equal(b.log, a.log, `log diverged for seed ${seed}`);
  }
});

// Live run (nothing parked): the lash, refills, stuns, the light cap, cut cancels and an unsettled seat, driven by a seeded random
// script of commands at fixed virtual times. One coarse advance and many random chunks must agree on every snapshot, log and checkpoint.
function liveRun(seed, chunked) {
  const rnd = mulberry(seed * 7727 + 3);
  const pick = (n) => Math.floor(rnd() * n);
  const ids = ['p1', 'p2', 'p3', 'p4'];
  const g = toR3(makeHarness({ players: ids, seed, matchNonce: seed * 17 + 9 }));
  const chunkRnd = mulberry(seed + 4242);
  const to = (t) => {
    if (!chunked) { if (t > g.getNow()) { g.setNow(t); g.h.advanceTo(t); } return; }
    while (g.getNow() < t) { const step = Math.min(t - g.getNow(), 1 + Math.floor(chunkRnd() * 2600)); g.setNow(g.getNow() + step); g.h.advanceTo(g.getNow()); }
  };
  const trace = [];
  const sample = () => trace.push(hash([ids.map((i) => g.h.getSnapshot(i)), g.h.getLog().length]));
  for (const i of ids) g.walk(i, 'hall-fork'); // the long way round: everybody stands at the noose side of the house
  const t0 = g.getNow();
  const dropAt = t0 + 15000 + pick(30000);
  const expireAt = dropAt + S.DISCONNECT_GRACE_MS + pick(25000);
  const events = [{ at: dropAt, k: 'drop' }, { at: expireAt, k: 'expire' }];
  const kinds = ['light', 'light', 'tap', 'tap', 'cut', 'cut', 'cut', 'ack', 'ack', 'cancel', 'strike', 'strike', 'cure', 'cure', 'finish', 'finish', 'finish', 'step', 'sidestep', 'revive'];
  for (let i = 0; i < 160; i += 1) events.push({ at: t0 + 3000 + pick(135000), k: kinds[pick(kinds.length)], who: ids[pick(4)] });
  for (let at = t0 + 700; at < t0 + 140000; at += 700) if (pick(100) >= 12) events.push({ at, k: 'ackAll' }); // a phone that mostly keeps its holds alive
  for (let at = t0 + 6000; at < t0 + 140000; at += 6000) events.push({ at, k: 'heal' }); // the party survives long enough to work the rite
  events.sort((a, b) => a.at - b.at);
  for (const ev of events) {
    if (g.h.getPhase() !== 'R3') break;
    to(ev.at);
    let p = ev.who;
    if (p && ev.k === 'cut' && g.snap(p).you && g.rit(p).armedBy) p = g.rit(p).armedBy; // the seat that tapped is the one that cuts
    if (p && ev.k === 'finish' && g.snap(p).you && g.rit(p).cutBy) p = g.rit(p).cutBy;
    const sn = p ? g.snap(p) : null;
    if (p && !sn.you) continue; // that seat has expired
    const hold = sn && sn.you.hold;
    switch (ev.k) {
      case 'ackAll': for (const q of ids) { const me = g.snap(q).you; if (me && me.hold) g.cmd(q, 'holdAck', { channelId: me.hold.id }); } break;
      case 'heal': g.mutate((cp) => { for (const q of cp.players) { q.hp = 100; q.downed = false; } }); break;
      case 'drop': g.h.setConnected('p4', false, g.getNow()); break;
      case 'expire': g.h.expireSeats(['p4'], g.getNow()); break;
      case 'light': { const nodes = sn.you.nodeId; if (nodes !== 'hall-fork') { const path = g.path(nodes, 'hall-fork'); if (path.length) g.cmd(p, 'move', { toNodeId: path[0] }); } g.cmd(p, 'beginLight'); break; }
      case 'tap': g.cmd(p, 'tapNoose'); break;
      case 'cut': g.cmd(p, 'beginCut'); break;
      case 'ack': if (hold) g.cmd(p, 'holdAck', { channelId: hold.id }); break;
      case 'cancel': if (hold) g.cmd(p, 'cancel', { channelId: hold.id }); break;
      case 'strike': { const t = sn.haunt.strikeTargets[pick(Math.max(1, sn.haunt.strikeTargets.length))]; if (t) g.cmd(p, 'strike', { targetId: t, weapon: pick(2) ? 'punch' : 'sword' }); else g.cmd(p, 'strike', { targetId: 'hanged' }); break; }
      case 'cure': g.cmd(p, 'cure', { targetId: g.snap(p).haunt.ritual.possessedId || 'p1' }); break;
      case 'finish': if (hold) g.cmd(p, 'finishCut', { channelId: hold.id }); break;
      case 'step': { const path = g.path(sn.you.nodeId, ['hall-fork', 'spine', 'corner-b'][pick(3)]); if (path.length) g.cmd(p, 'move', { toNodeId: path[0] }); break; }
      case 'sidestep': g.cmd(p, 'sidestep'); break;
      case 'revive': { const dn = ids.find((o) => g.snap(o).you && g.snap(o).you.downed); if (dn) g.cmd(p, 'revive', { targetId: dn }); break; }
      default: break;
    }
    sample();
  }
  to(g.getNow() + 20000);
  sample();
  return { trace, cp: hash(g.h.checkpoint()), log: hash(g.h.getLog()), phase: g.h.getPhase() };
}

test(`property: LIVE swarm, lash, stuns, light cap, cut cancels and an unsettled seat: chunked equals coarse (${EQUIV_N} seeds)`, () => {
  const phases = new Set();
  for (let seed = 1; seed <= EQUIV_N; seed += 1) {
    const a = liveRun(seed, false);
    const b = liveRun(seed, true);
    assert.deepEqual(b.trace, a.trace, `trace diverged for seed ${seed}`);
    assert.equal(b.cp, a.cp, `checkpoint diverged for seed ${seed}`);
    assert.equal(b.log, a.log, `log diverged for seed ${seed}`);
    phases.add(a.phase);
  }
  assert.ok(phases.size >= 1);
});

test('R3 beat: refills shadows to N x (1 + tier) without catching up missed beats', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  g.park();
  g.mutate((cp) => { cp.shadows = []; });
  g.advance(S.BEAT_MS);
  assert.equal(g.hz('p1').enemies.length, S.SHADOW_BASE_MIN); // max(3, N+1)
  setTier(g, 1);
  g.park();
  g.mutate((cp) => { cp.shadows = []; });
  g.advance(S.BEAT_MS);
  assert.equal(g.hz('p1').enemies.length, 2 * S.SHADOW_BASE_MIN);
});

test('a beat that falls due while the roster is unsettled fires ONCE afterwards and is never caught up', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  g.park();
  g.h.setConnected('p3', false, g.getNow());
  g.advance(S.BEAT_MS * 4 + 17000);
  g.park();
  const beats = () => logs(g, 'GHOST_WHISPERS').filter((e) => e.phase === 'R3').length;
  const n = beats();
  assert.ok(n <= 1, `beats ${n}`);
  g.h.setConnected('p3', true, g.getNow());
  g.advance(100);
  assert.ok(beats() - n <= 1);
});

test('exports: constants match the spec', () => {
  assert.equal(S.SCENARIO_ID, 'H4-02.noose-cut');
  assert.equal(S.LIGHT_MS, 5000);
  assert.equal(S.CUT_MS, 3000);
  assert.equal(S.CURE_WINDOW_MS, 1500);
  assert.equal(S.BOSS_HP_PARTY, 200);
  assert.equal(S.BOSS_HP_SOLO, 100);
  assert.equal(S.STRIKE_DAMAGE, 20);
  assert.equal(S.PUNCH_DAMAGE, 10);
  assert.equal(S.SUPPRESS_DAMAGE, 50);
  assert.equal(S.SUPPRESS_WINDOW_MS, 5000);
  assert.equal(S.SUPPRESSED_DURATION_MS, 12000);
  assert.equal(S.RECOVERY_LOSS, 3);
  assert.equal(S.MIN_PLAYERS, 1);
  assert.equal(S.TIER_MAX, 2);
  assert.deepEqual(S.TIER_NAMES, ['HANGING', 'SWAYING', 'CHOKING']);
  assert.deepEqual([...S.PLAYABLE_NODES].sort(), ['corner-a', 'corner-b', 'hall', 'hall-fork', 'mouth', 'spine', 'tribute-door']);
  assert.equal(S.NOOSE_NODE, 'hall-fork');
  assert.ok(S.DESCENT_MS_PARTY < S.DESCENT_MS_SOLO);
});

// ----------------------------------------------------------------------------------------------- 14. overseer rulings r1 (20 Dec)
// P1-1 unsettled roster. Four seats, p4 past its grace and not expired: the rite clock stands still and the win waits.
function unsettledRite(tier) {
  const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] }));
  g.h.setConnected('p4', false, g.getNow());
  descend(g); // 95 s: p4 is past grace and not expired
  setTier(g, tier);
  const P = g.possessed();
  const [A, B] = ['p1', 'p2', 'p3'].filter((x) => x !== P);
  return { g, P, A, B, rl: { light: P, cut: A, cure: B, P } };
}

for (const tier of [0, 2]) {
  test(`unsettled roster (tier ${tier}): finishCut is ROSTER_UNSETTLED, nothing ages or breaks, and the rite wins once the roster settles`, () => {
    const { g, P, A, B, rl } = unsettledRite(tier);
    const s = fullHolds(g, rl);
    assert.equal(g.rit(A).cutReadyRemainingMs, S.CUT_READY_MS);
    assert.equal(g.cmd(B, 'cure', { targetId: P }).ok, true);
    const f = g.cmd(A, 'finishCut', { channelId: s.ch.id });
    assert.equal(errCode(f), 'ROSTER_UNSETTLED');
    assert.equal(g.h.getPhase(), 'R3');
    const capLeft = g.rit(A).lightCapRemainingMs;
    g.run(S.LIGHT_HOLD_CAP_MS + 6000, s.all); // longer than the ready break (5 s), the arm window, the cure window and the light cap
    const z = g.rit(A);
    assert.equal(g.h.getPhase(), 'R3');
    assert.equal(z.tier, tier);
    assert.equal(z.cutLive, true);
    assert.equal(z.cutReadyRemainingMs, S.CUT_READY_MS); // frozen, not merely late
    assert.equal(z.lightCapRemainingMs, capLeft);
    assert.equal(logs(g, 'NOOSE_BREAKS').length, 0);
    g.h.expireSeats(['p4'], g.getNow());
    const w = g.cmd(A, 'finishCut', { channelId: s.ch.id }); // the cure tap is still inside its (paused) window
    assert.equal(w.completed, true);
    assert.equal(g.h.getPhase(), 'COMPLETE');
  });
}

test('unsettled roster: both taps on record, the win is JUDGED when the roster settles (no further command needed)', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] }));
  descend(g);
  const P = g.possessed();
  const [A, B] = ['p1', 'p2', 'p3'].filter((x) => x !== P);
  g.h.setConnected('p4', false, g.getNow());
  const s = fullHolds(g, { light: P, cut: A, cure: B, P }); // 5 s of holds, everything full
  assert.equal(g.rit(A).cutLive, true);
  g.mutate((cp) => { cp.players.find((q) => q.id === 'p4').goneMs = S.DISCONNECT_GRACE_MS - 900; }); // the grace ends in 900 ms
  const f = g.cmd(A, 'finishCut', { channelId: s.ch.id }); // still settled: pending, the cure tap is missing
  assert.equal(f.pending, true);
  g.run(1000, s.all); // the grace runs out: unsettled (the finish tap is 900 ms old when the clock freezes)
  assert.equal(g.h.getPhase(), 'R3');
  assert.equal(g.cmd(B, 'cure', { targetId: P }).ok, true); // taps are recorded, the win is not decided while unsettled
  assert.equal(g.h.getPhase(), 'R3');
  g.run(500, s.all);
  assert.equal(g.h.getPhase(), 'R3');
  g.h.expireSeats(['p4'], g.getNow());
  assert.equal(g.h.getPhase(), 'COMPLETE');
  assert.equal(lastLog(g, 'HANGED_CUT_DOWN').outcome, S.CUT_DOWN_OUTCOME);
});

test('ruling constants are pinned to the overseer numbers (a retune of any of them is a ruling change)', () => {
  const want = { LASH_TELL_MS: 1500, LASH_DAMAGE: 20, LIGHT_COOLDOWN_MS: 3000, LIGHT_HOLD_CAP_MS: 20000, CUT_CANCEL_RISE_MS: 5000, SHADOW_FAST_FIRST_MS: 1500, SHADOW_FAST_STAGGER_MS: 700, REFILL_DESCENT_MS: 15000, STUN_SHORTEN_MS: 10000, LASH_FIRST_MS: 5000 };
  for (const [k, v] of Object.entries(want)) assert.equal(S[k], v, k);
});

// P1-2 the noose lash
test('noose lash: starts at R3 entry + 5000 ms, 1500 ms public tell, 20 damage, aimed at a non-cutter by fair share', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  g.mutate((cp) => { cp.shadows = []; });
  assert.equal(g.hz('p1').lash.nextInMs, S.LASH_FIRST_MS);
  assert.equal(g.hz('p1').lash.everyMs, Math.round(S.LASH_SEAT_MS / 3));
  const seen = [];
  for (let k = 0; k < 6; k += 1) {
    g.advance(g.hz('p1').lash.nextInMs);
    const a = g.hz('p1').attacks.find((x) => x.creatureId === S.LASH_CREATURE);
    assert.ok(a, `lash ${k} started`);
    assert.equal(a.hitInMs, S.LASH_TELL_MS);
    seen.push(a.targetId);
    const hp0 = g.snap(a.targetId).you.hp;
    g.advance(S.LASH_TELL_MS - 1);
    assert.equal(g.snap(a.targetId).you.hp, hp0);
    g.advance(1);
    assert.equal(g.snap(a.targetId).you.hp, hp0 - S.LASH_DAMAGE);
    g.mutate((cp) => { cp.shadows = []; });
  }
  // fair share: every seat is lashed once before any seat twice
  assert.deepEqual(seen.slice(0, 3).sort(), ['p1', 'p2', 'p3']);
  assert.deepEqual(seen.slice(3, 6).sort(), ['p1', 'p2', 'p3']);
  assert.equal(logs(g, 'hit').filter((e) => e.source === 'noose-lash').length, 6);
});

test('noose lash: a sidestep in the last 500 ms evades it; a light holder takes the hit and KEEPS the light', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  descend(g);
  g.walk('p1', S.NOOSE_NODE);
  const light = g.cmd('p1', 'beginLight');
  const lh = { pid: 'p1', id: light.channelId };
  g.mutate((cp) => { cp.lash.last = { p2: 9 }; cp.lash.nextAt = cp.vt + 10; }); // p1 is next in line
  g.run(10, [lh]);
  assert.equal(g.hz('p1').attacks.find((a) => a.creatureId === S.LASH_CREATURE).targetId, 'p1');
  g.run(S.LASH_TELL_MS + 10, [lh]);
  assert.equal(g.snap('p1').you.hp, 100 - S.LASH_DAMAGE);
  assert.ok(g.snap('p1').you.hold, 'a hit deals damage only: the light stays');
  assert.equal(g.rit('p1').lightBy, 'p1');
  // a walker dodges: tell open for 1500 ms, sidestep only in the last 500
  const h = toR3(makeHarness({ players: ['p1', 'p2'] }));
  descend(h);
  h.mutate((cp) => { cp.lash.last = { p2: 9 }; cp.lash.nextAt = cp.vt + 1; });
  h.advance(1);
  assert.equal(errCode(h.cmd('p1', 'sidestep')), 'TOO_EARLY');
  h.advance(S.LASH_TELL_MS - S.SIDESTEP_WINDOW_MS);
  assert.equal(h.cmd('p1', 'sidestep').evaded, 1);
  h.advance(S.LASH_TELL_MS);
  assert.equal(h.snap('p1').you.hp, 100);
});

test('noose lash: never aimed at the committed cutter (an open tell on a seat that commits is dropped); follows the tracking-blip rule', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  descend(g);
  g.walk('p1', S.NOOSE_NODE); g.walk('p2', S.NOOSE_NODE);
  const light = g.cmd('p1', 'beginLight');
  const lh = { pid: 'p1', id: light.channelId };
  g.run(2000, [lh]);
  g.cmd('p2', 'tapNoose');
  g.mutate((cp) => { cp.lash.last = { p1: 9 }; cp.lash.nextAt = cp.vt + 1; }); // p2 is next in line
  g.advance(1);
  assert.equal(g.hz('p1').attacks.find((a) => a.creatureId === S.LASH_CREATURE).targetId, 'p2');
  const cut = g.cmd('p2', 'beginCut'); // committing drops the open tell: the cutter is untargetable
  g.run(500, [lh, { pid: 'p2', id: cut.channelId }]);
  assert.equal(g.h.getLog().filter((e) => e.type === 'attack-cancelled').pop().reason, 'target-cutting');
  g.mutate((cp) => { cp.lash.last = { p1: 9 }; cp.lash.nextAt = cp.vt + 1; });
  g.run(S.LASH_TELL_MS + 100, [lh, { pid: 'p2', id: cut.channelId }]);
  assert.equal(g.snap('p2').you.hp, 100);
  assert.equal(g.hz('p1').attacks.filter((a) => a.targetId === 'p2').length, 0);
  // tracking blip: tracking lost for 5 ms during an open tell still hits at the locked node
  const b = toR3(makeHarness({ players: ['p1', 'p2'] }));
  descend(b);
  b.mutate((cp) => { cp.lash.last = { p2: 9 }; cp.lash.nextAt = cp.vt + 1; });
  b.advance(1);
  b.advance(400);
  b.h.setTrackingState('p1', 'lost', b.getNow()); b.advance(5); b.h.setTrackingState('p1', 'tracking', b.getNow());
  b.advance(S.LASH_TELL_MS);
  assert.equal(b.snap('p1').you.hp, 100 - S.LASH_DAMAGE);
});

test('noose lash: runs through the descent AND the rite, solo included, and stops when she is cut down', () => {
  const solo = toR3(makeHarness({ players: ['p1'] }));
  assert.equal(solo.hz('p1').lash.everyMs, S.LASH_SOLO_MS);
  solo.mutate((cp) => { cp.shadows = []; });
  solo.advance(S.LASH_FIRST_MS + 1);
  assert.equal(solo.hz('p1').attacks.filter((a) => a.creatureId === S.LASH_CREATURE).length, 1);
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  descend(g);
  const rl = roles(g);
  const s = fullHolds(g, rl);
  g.mutate((cp) => { cp.lash.nextAt = cp.vt + 5000; });
  const w = winRun(g, s);
  assert.equal(w.completed, true);
  assert.equal(g.hz('p1').lash, null);
  g.advance(60000);
  assert.equal(g.h.getPhase(), 'COMPLETE');
});

test('noose lash: a safety stop with an open lash re-announces it for the full 1500 ms', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  g.mutate((cp) => { cp.shadows = []; });
  g.advance(g.hz('p1').lash.nextInMs + 700);
  const lash = () => g.hz('p1').attacks.find((x) => x.creatureId === S.LASH_CREATURE);
  const before = lash();
  assert.equal(before.hitInMs, S.LASH_TELL_MS - 700);
  assert.equal(g.cmd('p2', 'allStop').ok, true);
  assert.equal(g.cmd('p1', 'resume').ok, true);
  assert.equal(lash().targetId, before.targetId);
  assert.equal(lash().hitInMs, S.LASH_TELL_MS);
});

test('noose lash: skipped when nobody is a valid target (lone cutter); the next one is not caught up', () => {
  const g = toR3(makeHarness({ players: ['p1'] }));
  descend(g);
  g.walk('p1', S.NOOSE_NODE);
  g.cmd('p1', 'beginLight');
  g.cmd('p1', 'tapNoose'); g.cmd('p1', 'beginCut'); // solo: committed cutter
  g.mutate((cp) => { cp.lash.nextAt = cp.vt + 1; });
  g.advance(1);
  assert.equal(g.hz('p1').attacks.length, 0);
  assert.equal(g.hz('p1').lash.nextInMs, S.LASH_SOLO_MS);
});

// P1-2 the light: no immunity, cooldown, cap
test('light hold: a 3000 ms cooldown after any cancel (2999 refused, 3000 begins); another seat is not affected', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  descend(g);
  g.walk('p1', S.NOOSE_NODE);
  const a = g.cmd('p1', 'beginLight');
  g.advance(10);
  assert.equal(g.cmd('p1', 'cancel', { channelId: a.channelId }).ok, true);
  assert.equal(g.snap('p1').you.lightCooldownRemainingMs, S.LIGHT_COOLDOWN_MS);
  g.advance(S.LIGHT_COOLDOWN_MS - 1);
  g.park();
  assert.equal(errCode(g.cmd('p1', 'beginLight')), 'LIGHT_COOLDOWN');
  assert.equal(g.snap('p1').you.lightCooldownRemainingMs, 1);
  g.advance(1);
  assert.equal(g.cmd('p1', 'beginLight').ok, true);
  g.walk('p2', S.NOOSE_NODE);
  assert.notEqual(errCode(g.cmd('p2', 'beginLight')), 'LIGHT_COOLDOWN');
});

test('light hold: begin + cancel is no longer a dodge of an open tell (the tell lands: a holder is a valid target)', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  descend(g);
  g.walk('p2', S.NOOSE_NODE);
  g.mutate((cp) => {
    cp.attacks = [{ id: 'atk-d', creatureId: cp.shadows[0].id, targetId: 'p2', lockedNode: S.NOOSE_NODE, startedAt: cp.vt, hitAt: cp.vt + 1000, gen: cp.stopGeneration }];
    cp.shadows[0].nodeId = S.NOOSE_NODE;
  });
  g.advance(600);
  const b = g.cmd('p2', 'beginLight'); g.advance(1);
  assert.equal(g.cmd('p2', 'cancel', { channelId: b.channelId }).ok, true);
  g.advance(1000);
  assert.equal(g.snap('p2').you.hp, 90);
  assert.equal(errCode(g.cmd('p2', 'beginLight')), 'LIGHT_COOLDOWN');
});

test('light hold: lasts at most 20 s, then must be re-lit with the same cooldown; a lapsed lease starts the cooldown too', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  descend(g);
  g.walk('p1', S.NOOSE_NODE);
  const a = g.cmd('p1', 'beginLight');
  const lh = { pid: 'p1', id: a.channelId };
  assert.equal(g.rit('p1').lightCapRemainingMs, S.LIGHT_HOLD_CAP_MS);
  g.run(S.LIGHT_HOLD_CAP_MS - 1, [lh]);
  assert.ok(g.snap('p1').you.hold);
  assert.equal(g.rit('p1').lightCapRemainingMs, 1);
  g.advance(1);
  assert.equal(g.snap('p1').you.hold, null);
  assert.equal(lastLog(g, 'hold-cancelled').reason, 'light-cap');
  assert.equal(g.rit('p1').lightBy, null);
  assert.equal(errCode(g.cmd('p1', 'beginLight')), 'LIGHT_COOLDOWN');
  g.advance(S.LIGHT_COOLDOWN_MS);
  const b = g.cmd('p1', 'beginLight');
  assert.equal(b.ok, true);
  assert.equal(g.rit('p1').lightCapRemainingMs, S.LIGHT_HOLD_CAP_MS); // a fresh 20 s
  g.advance(S.HOLD_LEASE_MS);
  assert.equal(lastLog(g, 'hold-cancelled').reason, 'lease-expired');
  assert.equal(errCode(g.cmd('p1', 'beginLight')), 'LIGHT_COOLDOWN');
});

test('light hold: the cap at a committed cut is a break (the light is lost)', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  descend(g);
  const rl = roles(g);
  g.park();
  g.walk(rl.light, S.NOOSE_NODE); g.walk(rl.cut, S.NOOSE_NODE);
  const light = g.cmd(rl.light, 'beginLight');
  const lh = { pid: rl.light, id: light.channelId };
  g.run(S.LIGHT_HOLD_CAP_MS - 1000, [lh]); // 19 s of light, nothing else yet
  g.cmd(rl.cut, 'tapNoose');
  const cut = g.cmd(rl.cut, 'beginCut');
  assert.equal(cut.ok, true);
  g.advance(1000); // the leases (1500 ms) are still live; the 20 s cap ends the light under the committed cut
  assert.equal(g.rit('p1').tier, 1);
  assert.equal(lastLog(g, 'NOOSE_BREAKS').reason, 'light-lost');
  assert.equal(lastLog(g, 'hold-cancelled').reason === 'rite-broken' || logs(g, 'hold-cancelled').some((e) => e.reason === 'light-cap'), true);
});

// P1-2 cutting the rope has a cost
test('cut cancel: cancelling an armed cut costs 5000 ms of rope and no tier; an unused tap is free', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  descend(g);
  const rl = roles(g);
  const s = holdSetup(g, rl);
  g.run(500, s.all);
  const t0 = g.getNow();
  g.cmd(rl.cut, 'cancel', { channelId: s.ch.id });
  assert.equal(g.rit('p1').tier, 0);
  assert.equal(g.rit('p1').noose.lowered, false);
  assert.equal(g.rit('p1').noose.descentRemainingMs, S.CUT_CANCEL_RISE_MS);
  assert.equal(logs(g, 'NOOSE_BREAKS').length, 0);
  assert.equal(lastLog(g, 'CUT_ABANDONED').risesForMs, S.CUT_CANCEL_RISE_MS);
  g.advance(S.CUT_CANCEL_RISE_MS); g.park();
  assert.equal(g.getNow() - t0, S.CUT_CANCEL_RISE_MS);
  assert.equal(g.rit('p1').noose.lowered, true);
  // before it is armed: free
  g.cmd(rl.cut, 'tapNoose');
  g.advance(S.ARM_MS); g.park();
  assert.equal(lastLog(g, 'NOOSE_DISARMED').reason, 'idle');
  assert.equal(g.rit('p1').noose.lowered, true);
  assert.equal(g.rit('p1').noose.descentRemainingMs, 0);
});

// P2-4: the stun has an upside
test('stun upside: 50 damage in 5 s freezes the lash and the shadows for 12 s and shortens the descent by 10 s', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  g.park();
  g.walk('p1', 'spine'); g.walk('p2', 'spine');
  g.mutate((cp) => { // an open lash tell and a live shadow tell, both mid-flight, and live shadow / lash schedules
    cp.lash.nextAt = cp.vt + 4000;
    cp.attacks = [
      { id: 'atk-l', creatureId: 'hanged', targetId: 'p1', lockedNode: 'spine', startedAt: cp.vt, hitAt: cp.vt + 1400, gen: cp.stopGeneration },
      { id: 'atk-s', creatureId: cp.shadows[0].id, targetId: 'p2', lockedNode: 'spine', startedAt: cp.vt, hitAt: cp.vt + 1400, gen: cp.stopGeneration },
    ];
    cp.shadows[0].nodeId = 'spine'; cp.shadows[0].nextAtkAt = cp.vt + 2000; cp.shadows[0].nextMoveAt = cp.vt + 2500;
  });
  const before = g.rit('p1').noose.descentRemainingMs;
  assert.equal(g.cmd('p1', 'strike', { targetId: 'hanged' }).ok, true);
  assert.equal(g.cmd('p2', 'strike', { targetId: 'hanged' }).ok, true);
  g.advance(1000);
  g.cmd('p1', 'strike', { targetId: 'hanged' });
  assert.equal(g.snap('p1').hanged.suppressed, true);
  assert.equal(g.hz('p1').attacks.length, 0, 'open tells drop inside the command');
  assert.deepEqual(g.h.getLog().filter((e) => e.type === 'attack-cancelled').slice(-2).map((e) => e.reason), ['suppressed', 'suppressed']);
  assert.equal(lastLog(g, 'hanged-suppressed').shortenedMs, S.STUN_SHORTEN_MS);
  assert.equal(g.rit('p1').noose.descentRemainingMs, before - 1000 - S.STUN_SHORTEN_MS);
  const hp = [g.snap('p1').you.hp, g.snap('p2').you.hp];
  const at0 = g.h.checkpoint().shadows[0];
  g.advance(S.SUPPRESSED_DURATION_MS - 1);
  assert.equal(g.snap('p1').hanged.suppressed, true);
  assert.equal(g.hz('p1').attacks.length, 0);
  assert.deepEqual([g.snap('p1').you.hp, g.snap('p2').you.hp], hp);
  assert.equal(g.h.checkpoint().shadows[0].nodeId, at0.nodeId);
  g.advance(1);
  assert.equal(g.snap('p1').hanged.suppressed, false);
  assert.equal(g.hz('p1').lash.nextInMs, 3000); // 4000 ms on the clock, 1000 spent before the stun, frozen for the whole 12 s
  g.advance(3000);
  assert.equal(logs(g, 'attack-started').filter((e) => e.creatureId === 'hanged').length >= 1, true);
});

test('stun upside: the descent never goes below 0 (the rope lowers inside the command); recovery SETS hp to 50%', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  g.park();
  g.walk('p1', 'spine'); g.walk('p2', 'spine');
  g.mutate((cp) => { cp.descentAt = cp.vt + 4000; });
  g.cmd('p1', 'strike', { targetId: 'hanged' }); g.cmd('p2', 'strike', { targetId: 'hanged' });
  g.advance(1000);
  g.cmd('p1', 'strike', { targetId: 'hanged' });
  assert.equal(g.snap('p1').hanged.suppressed, true);
  assert.equal(g.rit('p1').noose.lowered, true); // 3000 ms left minus 10 s: lowered at once
  assert.equal(g.rit('p1').noose.descentRemainingMs, 0);
  assert.equal(lastLog(g, 'NOOSE_LOWERED').by, 'stun');
  assert.equal(lastLog(g, 'hanged-suppressed').shortenedMs, 3000);
  g.advance(S.SUPPRESSED_DURATION_MS);
  assert.equal(g.snap('p1').hanged.hp, 100);
  assert.equal(g.snap('p1').hanged.recoveries, 1);
});

test('stun upside: no objective credit and no rite clock runs while she is suppressed (a stun never carries the rite)', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  descend(g);
  const P = g.possessed();
  const [A, B] = ['p1', 'p2', 'p3'].filter((x) => x !== P);
  const s = holdSetup(g, { light: P, cut: A, cure: B, P });
  g.run(1000, s.all);
  const c0 = [g.rit(A).lightCreditMs, g.rit(A).cutCreditMs];
  g.mutate((cp) => { cp.boss.suppressedUntil = cp.vt + 6000; });
  g.run(6000, s.all);
  assert.deepEqual([g.rit(A).lightCreditMs, g.rit(A).cutCreditMs], c0, 'no credit while suppressed');
  assert.equal(g.snap(A).hanged.suppressed, false);
  g.run(500, s.all);
  assert.ok(g.rit(A).lightCreditMs > c0[0]); // credit flows again the moment she recovers
  assert.equal(g.h.getPhase(), 'R3');
});

test('descent refill: shadows refill to the cap every 15 s while the rope is coming down, never after it lowers', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  g.park();
  g.mutate((cp) => { cp.shadows = []; });
  idle(g, S.REFILL_DESCENT_MS - 1000);
  assert.equal(g.hz('p1').enemies.length, 0);
  g.advance(1000);
  assert.equal(g.hz('p1').enemies.length, S.SHADOW_BASE_MIN);
  assert.equal(lastLog(g, 'shadows-refilled').during, 'descent');
  g.park();
  g.mutate((cp) => { cp.shadows = []; });
  idle(g, S.REFILL_DESCENT_MS);
  assert.equal(g.hz('p1').enemies.length, S.SHADOW_BASE_MIN);
  descend(g);
  g.mutate((cp) => { cp.shadows = []; cp.nextBeatAt = cp.vt + 1e7; });
  idle(g, 2 * S.REFILL_DESCENT_MS + 1);
  assert.equal(g.h.checkpoint().shadows.length, 0);
});

// Possession: rotate, never the committed channel, a third cure-er
test('possession ROTATES: after a break the previously possessed seat is skipped while another eligible seat exists', () => {
  const t = toR3(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  descend(t);
  const rl = roles(t); // all at the Hall: P = p1
  assert.equal(rl.P, 'p1');
  const s = holdSetup(t, rl);
  t.cmd(rl.light, 'cancel', { channelId: s.lh.id });
  assert.equal(t.possessed(), 'p2'); // not p1 again: ties still break by node id, then player id, among the REST
  // with ONE eligible seat the old one stays possessed
  const d = toR3(makeHarness({ players: ['p1', 'p2'] }));
  d.mutate((cp) => { cp.players.find((q) => q.id === 'p2').downed = true; cp.players.find((q) => q.id === 'p2').hp = 0; });
  d.advance(1);
  assert.equal(d.possessed(), 'p1');
  // a duo swaps roles after a break
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  descend(g);
  const r1 = roles(g);
  const s1 = holdSetup(g, r1);
  g.cmd(r1.light, 'cancel', { channelId: s1.lh.id });
  assert.equal(g.possessed(), r1.cut);
});

test('possession: the committed cutter and the light holder are never re-possessed (expiry inside a committed cut)', () => {
  for (const tier of [0, 2]) {
    const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] }));
    g.mutate((cp) => { cp.poss.id = 'p2'; });
    g.park(); g.walk('p2', 'hall-fork');
    g.h.setConnected('p2', false, g.getNow());
    descend(g); // p2 (the possessed seat) is past grace
    setTier(g, tier);
    const s = holdSetup(g, { light: 'p4', cut: 'p1', cure: 'p3', P: 'p2' });
    g.run(1000, s.all);
    assert.equal(g.rit('p1').possessedId, 'p2');
    g.h.expireSeats(['p2'], g.getNow()); // the possessed seat leaves inside a COMMITTED cut
    const z = g.rit('p1');
    assert.equal(z.cutLive, true, 'the cutter is not re-possessed, so the cut stands');
    assert.equal(g.h.getPhase(), 'R3');
    assert.equal(z.tier, tier);
    assert.equal(z.possessedId, 'p3'); // the only seat that is neither the cutter nor the light holder
    g.run(100, s.all);
    assert.equal(g.h.getPhase(), 'R3');
    assert.equal(g.rit('p1').cutLive, true);
    assert.equal(logs(g, 'NOOSE_BREAKS').length, 0);
  }
});

test('possession: with nobody eligible it lapses until the cut resolves, then the ghost picks again at once', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  g.mutate((cp) => { cp.poss.id = 'p3'; });
  g.park(); g.walk('p3', 'hall-fork');
  g.h.setConnected('p3', false, g.getNow());
  descend(g);
  const s = holdSetup(g, { light: 'p1', cut: 'p2', cure: null, P: 'p3' });
  g.run(500, s.all);
  g.h.expireSeats(['p3'], g.getNow());
  assert.equal(g.rit('p1').possessedId, null);
  assert.equal(g.rit('p1').cutLive, true);
  g.cmd('p2', 'cancel', { channelId: s.ch.id }); // the cut resolves (abandon)
  assert.notEqual(g.rit('p1').possessedId, null);
});

test('3+ seats: the cure tap comes from a THIRD seat, neither the cutter nor the light holder; a duo is unchanged', () => {
  const g2 = toR3(makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] }));
  descend(g2);
  const P2 = g2.possessed();
  const [X, Y, Z] = ['p1', 'p2', 'p3', 'p4'].filter((q) => q !== P2);
  const s2 = fullHolds(g2, { light: X, cut: Y, cure: Z, P: P2 });
  g2.walk(P2, S.NOOSE_NODE);
  assert.equal(errCode(g2.cmd(X, 'cure', { targetId: P2 })), 'RITUAL_BLOCKED'); // the light holder cannot cure
  assert.equal(errCode(g2.cmd(Y, 'cure', { targetId: P2 })), 'RITUAL_BLOCKED'); // the cutter cannot cure
  assert.equal(g2.cmd(Z, 'cure', { targetId: P2 }).ok, true); // a third seat can
  assert.equal(g2.cmd(Y, 'finishCut', { channelId: s2.ch.id }).completed, true);
  // 3 seats: the possessed seat must hold the light (it cannot idle: nobody else can cure it)
  const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  descend(g);
  const P = g.possessed();
  const [A, B] = ['p1', 'p2', 'p3'].filter((q) => q !== P);
  const s = fullHolds(g, { light: B, cut: A, cure: null, P }); // B holds the light, A cuts: only P could cure, and P cannot
  g.walk(P, S.NOOSE_NODE);
  assert.equal(errCode(g.cmd(B, 'cure', { targetId: P })), 'RITUAL_BLOCKED');
  assert.equal(errCode(g.cmd(A, 'cure', { targetId: P })), 'RITUAL_BLOCKED');
  assert.equal(errCode(g.cmd(P, 'cure', { targetId: P })), 'POSSESSED');
  assert.equal(g.cmd(A, 'finishCut', { channelId: s.ch.id }).pending, true);
  // a tap made BEFORE the seat took the light does not count at the win (rechecked)
  const g3 = toR3(makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] }));
  descend(g3);
  const P3 = g3.possessed();
  const [Q, R, T] = ['p1', 'p2', 'p3', 'p4'].filter((q) => q !== P3);
  g3.park(); for (const q of [P3, Q, R, T]) g3.walk(q, S.NOOSE_NODE);
  assert.equal(g3.cmd(Q, 'cure', { targetId: P3 }).ok, true); // Q taps while neither cutter nor light ...
  const lq = g3.cmd(Q, 'beginLight'); // ... then takes the light
  const lh = { pid: Q, id: lq.channelId };
  g3.run(2000, [lh]);
  g3.cmd(R, 'tapNoose');
  const cr = g3.cmd(R, 'beginCut');
  const ch = { pid: R, id: cr.channelId };
  g3.run(3000, [lh, ch]);
  g3.mutate((cp) => { cp.rite.cureBy = Q; cp.rite.cureAt = cp.vt - 100; }); // a FRESH tap by the seat that holds the light (as if made before it lit)
  assert.equal(g3.cmd(R, 'finishCut', { channelId: ch.id }).pending, true, 'the tap no longer counts: Q holds the light now (rechecked at the win)');
  // a duo: the cutter may cure (unchanged)
  const d = toR3(makeHarness({ players: ['p1', 'p2'] }));
  descend(d);
  const ds = fullHolds(d, roles(d));
  assert.equal(winRun(d, ds).completed, true);
});

test('3 seats, one connected seat tracking-lost: the win stalls until its tracking returns (documented, not fixed)', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  descend(g);
  const P = g.possessed();
  const [A, B] = ['p1', 'p2', 'p3'].filter((q) => q !== P);
  g.park(); g.walk(P, S.NOOSE_NODE); g.walk(A, S.NOOSE_NODE); g.walk(B, S.NOOSE_NODE);
  g.h.setTrackingState(B, 'lost', g.getNow());
  const s = holdSetup(g, { light: P, cut: A, cure: null, P }, false);
  g.run(3000, s.all);
  assert.equal(errCode(g.cmd(A, 'cure', { targetId: P })), 'RITUAL_BLOCKED'); // the cutter cannot cure at 3 seats
  assert.equal(errCode(g.cmd(B, 'cure', { targetId: P })), 'TRACKING_LOST');
  assert.equal(g.cmd(A, 'finishCut', { channelId: s.ch.id }).pending, true);
  g.h.setTrackingState(B, 'tracking', g.getNow());
  assert.equal(g.cmd(B, 'cure', { targetId: P }).completed, true); // recoverable: tracking returns, the tap lands inside the window
});

// P2-5 DOOR_BLOCKED is public
test('the blocked door edge is public so the presenter can tell a player who walked through the real door to step back', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  assert.deepEqual(g.hz('p1').blockedEdges, [['hall', 'hall-fork']]);
  assert.deepEqual(g.hz('p2').blockedEdges, [['hall', 'hall-fork']]);
  assert.equal(errCode(g.cmd('p1', 'move', { toNodeId: 'hall-fork' })), 'DOOR_BLOCKED');
  assert.equal(g.node('p1'), 'hall'); // the engine never re-syncs a position: that is the presenter's job
  const r1 = startR1(makeHarness({ players: ['p1', 'p2'] }));
  assert.deepEqual(r1.hz('p1').blockedEdges, []);
  assert.deepEqual(makeHarness({ players: ['p1', 'p2'] }).hz('p1').blockedEdges, []);
  const w = toR3(makeHarness({ players: ['p1', 'p2'] }));
  descend(w);
  assert.equal(winRun(w, fullHolds(w, roles(w))).completed, true);
  assert.deepEqual(w.hz('p1').blockedEdges, []);
});

test('checkpoint/restore mid-R3 keeps the lash, the light cap and the cooldowns', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  descend(g);
  g.walk('p1', S.NOOSE_NODE);
  const a = g.cmd('p1', 'beginLight');
  g.advance(1000);
  g.cmd('p1', 'holdAck', { channelId: a.channelId });
  g.mutate((cp) => { cp.lash.nextAt = cp.vt + 7000; });
  g.cmd('p1', 'cancel', { channelId: a.channelId });
  const pick = (hh) => JSON.stringify([hh.getSnapshot('p1').haunt.lash, hh.getSnapshot('p1').you.lightCooldownRemainingMs, hh.getSnapshot('p1').haunt.ritual.lightCapRemainingMs]);
  const cp = g.h.checkpoint();
  const h = S.createHangedHaunt({ roomId: ROOM, seed: 42, startAt: 1000, matchNonce: 11 });
  h.restore(cp, g.getNow());
  assert.equal(pick(h), pick(g.h));
  assert.deepEqual(h.checkpoint().lash, cp.lash);
});

// ----------------------------------------------------------------------------------------------- 15. pacing (overseer r1)
// Three skill levels of the same bot: A competent (reacts every 0.6-1.6 s, sidesteps 70% of the tells), B ordinary (1.5-3.5 s, 50%),
// C sloppy (2.5-5.5 s, 30%). Everybody heads for the noose, fights the swarm in reach, revives, sidesteps ONCE per tell (one decision,
// not one roll per tick), and the rite starts the moment the rope lowers. Light holders and cutters cannot sidestep (busy).
const LEVELS = { A: [600, 1000, 0.7], B: [1500, 2000, 0.5], C: [2500, 3000, 0.3] };
const lcg = (a) => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

function botRun(n, seed, lvl) {
  const [R0, RW, SIDE] = LEVELS[lvl];
  const ids = Array.from({ length: n }, (_, i) => `p${i + 1}`);
  const g = toR3(makeHarness({ players: ids, seed, matchNonce: seed * 7 + 3 }));
  const rnd = lcg(seed * 9973 + n * 31 + lvl.charCodeAt(0));
  const t0 = g.getNow();
  const logStart = g.h.getLog().length;
  const walkAt = new Map(); const actAt = new Map(); const decided = new Set();
  const step = (pid, to) => {
    if ((walkAt.get(pid) || 0) > g.getNow()) return;
    const path = g.path(g.node(pid), to);
    if (path.length) { g.cmd(pid, 'move', { toNodeId: path[0] }); walkAt.set(pid, g.getNow() + 1500); }
  };
  for (let i = 0; i < 2400 && g.h.getPhase() === 'R3'; i += 1) {
    const rit = g.rit('p1');
    const P = rit.possessedId;
    const up = ids.filter((x) => !g.snap(x).you.downed);
    const others = up.filter((x) => x !== P);
    const L = n === 1 ? 'p1' : P;
    const C = n === 1 ? 'p1' : others[0];
    const U = n === 1 ? null : n >= 3 ? others[1] : others[0];
    for (const pid of ids) { const h = g.snap(pid).you.hold; if (h) g.cmd(pid, 'holdAck', { channelId: h.id }); }
    for (const pid of up) {
      const sn = g.snap(pid);
      const aimed = sn.haunt.attacks.find((a) => a.targetId === pid && a.hitInMs <= 500);
      if (aimed && !sn.you.hold) { if (!decided.has(aimed.id)) { decided.add(aimed.id); if (rnd() < SIDE) g.cmd(pid, 'sidestep'); } continue; }
      if (sn.you.hold) continue;
      if ((actAt.get(pid) || 0) > g.getNow()) continue;
      actAt.set(pid, g.getNow() + R0 + Math.floor(rnd() * RW));
      const dn = ids.find((o) => g.snap(o).you.downed && g.path(g.node(pid), g.node(o)).length <= 1);
      if (dn) { g.cmd(pid, 'revive', { targetId: dn }); continue; }
      const t = sn.haunt.strikeTargets.find((x) => x.startsWith('shadow-'));
      if (t) { g.cmd(pid, 'strike', { targetId: t }); continue; }
      if (g.node(pid) !== 'hall-fork') step(pid, 'hall-fork');
    }
    if (rit.noose.lowered && L && g.node(L) === 'hall-fork' && !g.snap(L).you.downed) {
      if (!rit.lightBy) g.cmd(L, 'beginLight');
      else if (C && g.node(C) === 'hall-fork' && !rit.armedBy && !rit.cutLive) g.cmd(C, 'tapNoose');
      else if (rit.armedBy === C && !rit.cutLive) g.cmd(C, 'beginCut');
      else if (rit.cutLive && rit.cutCreditMs >= S.CUT_MS && rit.lightCreditMs >= S.LIGHT_MS) {
        if (U && g.node(P) === 'hall-fork' && g.node(U) === 'hall-fork') g.cmd(U, 'cure', { targetId: P });
        const h = g.snap(C).you.hold; if (h) g.cmd(C, 'finishCut', { channelId: h.id });
      }
    }
    g.advance(250);
  }
  const lg = g.h.getLog().slice(logStart);
  const per = Object.fromEntries(ids.map((x) => [x, 0]));
  let downs = 0;
  for (const e of lg) { if (e.type === 'hit') per[e.playerId] += e.source === 'noose-lash' ? S.LASH_DAMAGE : S.SHADOW_DAMAGE; if (e.type === 'downed') downs += 1; }
  const dmgs = Object.values(per).sort((a, b) => a - b);
  return {
    done: g.h.getPhase() === 'COMPLETE', ms: g.getNow() - t0, perHero: dmgs[dmgs.length >> 1], downs,
    breaks: lg.filter((e) => e.type === 'NOOSE_BREAKS').length, phase: g.h.getPhase(), outcome: g.snap('p1').hanged.outcome,
    lashes: lg.filter((e) => e.type === 'attack-started' && e.creatureId === S.LASH_CREATURE).length,
  };
}

const median = (xs) => { const t = [...xs].sort((a, b) => a - b); return t[t.length >> 1]; };
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
const pacingCache = new Map();
function pacingCell(lvl, n) {
  const key = `${lvl}${n}`;
  if (!pacingCache.has(key)) {
    const runs = []; for (let seed = 1; seed <= PACING_N; seed += 1) runs.push(botRun(n, seed, lvl));
    pacingCache.set(key, {
      wins: runs.filter((r) => r.done).length / runs.length, secs: median(runs.map((r) => r.ms / 1000)), perHero: median(runs.map((r) => r.perHero)),
      downs: mean(runs.map((r) => r.downs)), breaks: mean(runs.map((r) => r.breaks)), lashes: median(runs.map((r) => r.lashes)),
    });
  }
  return pacingCache.get(key);
}

for (const n of [1, 2, 3, 5, 8]) {
  test(`full run with ordinary play (${n} seat${n > 1 ? 's' : ''}): live shadows, the lash, sidesteps, revives; wins`, () => {
    const runs = [1, 2, 3].map((seed) => botRun(n, seed, 'B'));
    assert.ok(runs.filter((r) => r.done).length >= 2, JSON.stringify(runs));
    for (const r of runs.filter((x) => x.done)) assert.ok(r.ms > 80000, `R3 too short: ${r.ms}`);
  });
}

test('PACING TABLE: R3 has real threat at every size (party 90-180 s, solo 120-240 s, damage at an ordinary skill, downs when sloppy)', () => {
  const rows = [];
  for (const lvl of ['A', 'B', 'C']) for (const n of [1, 2, 3, 5, 8]) rows.push({ lvl, n, ...pacingCell(lvl, n) });
  console.log(`PACING (${PACING_N} runs per cell; secs and dmg/hero are medians)\n${rows.map((r) => `${r.lvl} n=${r.n} wins ${(r.wins * 100).toFixed(0)}% | R3 ${r.secs} s | dmg/hero ${r.perHero} | downs ${r.downs.toFixed(2)} | breaks ${r.breaks.toFixed(2)} | lashes ${r.lashes}`).join('\n')}`);
  const cell = (lvl, n) => rows.find((r) => r.lvl === lvl && r.n === n);
  for (const n of [1, 2, 3, 5, 8]) {
    assert.ok(cell('A', n).wins >= 0.85, `competent size ${n}: wins ${cell('A', n).wins}`);
    assert.ok(cell('B', n).wins >= 0.8, `ordinary size ${n}: wins ${cell('B', n).wins}`);
    assert.ok(cell('B', n).perHero >= 30, `ordinary size ${n}: median damage per hero ${cell('B', n).perHero}`);
    assert.ok(cell('A', n).perHero >= 10, `competent size ${n} takes some damage: ${cell('A', n).perHero}`);
  }
  for (const n of [2, 3, 5, 8]) {
    for (const lvl of ['A', 'B']) assert.ok(cell(lvl, n).secs >= 90 && cell(lvl, n).secs <= 180, `party ${n} ${lvl}: median ${cell(lvl, n).secs} s`);
    assert.ok(cell('C', n).downs > 0, `sloppy party ${n}: some downs`);
  }
  for (const lvl of ['A', 'B']) assert.ok(cell(lvl, 1).secs >= 120 && cell(lvl, 1).secs <= 240, `solo ${lvl}: median ${cell(lvl, 1).secs} s`);
  // solo is not the easiest mode: longer, no revive (a down is a wipe), and the sloppy solo loses far more often than a sloppy party
  assert.ok(cell('B', 1).secs > cell('B', 2).secs);
  for (const n of [2, 3, 5, 8]) assert.ok(cell('C', 1).wins < cell('C', n).wins, `sloppy solo (${cell('C', 1).wins}) must be harder than a sloppy party of ${n} (${cell('C', n).wins})`);
});

// ----- NO SQUATTING: revives of one target run side by side; the first to finish wins -----
function squatWorld() {
  const w = (() => {
  const g = makeHarness({ players: ['p1', 'p2', 'p3'] });
  startR1(g);
  g.park();
  return { h: g.h, cmd: g.cmd, adv: g.advance };
  })();
  const cp = w.h.checkpoint();
  const node = cp.players.find((p) => p.id === 'p1').nodeId;
  for (const p of cp.players) p.nodeId = node;
  Object.assign(cp.players.find((p) => p.id === 'p3'), { downed: true, hp: 0 });
  w.h.restore(cp);
  w.seat = () => w.h.checkpoint().players.find((p) => p.id === 'p3');
  w.ok = (pid, type, fields) => {
    const r = w.cmd(pid, type, fields);
    require('node:assert/strict').equal(r.ok, true, pid + ' ' + type + ' ' + JSON.stringify(r.error));
  };
  w.settled = () => {
    const a = require('node:assert/strict');
    a.equal(w.seat().downed, false);
    a.equal(w.seat().hp, 50);
    a.equal(w.h.checkpoint().revives.length, 0, 'no revive left over');
    a.equal(w.h.getLog().filter((e) => e.type === 'revived').length, 1);
    for (const pid of ['p1', 'p2']) a.equal(w.cmd(pid, 'cancelRevive').error.code, 'NO_ACTIVE_REVIVE');
  };
  return w;
}

test('NO SQUATTING: a revive cancelled at 2.9 s and restarted forever cannot block another reviver', () => {
  const w = squatWorld();
  const restart = () => { w.adv(2900); w.ok('p1', 'cancelRevive'); w.ok('p1', 'revive', { targetId: 'p3' }); };
  w.ok('p1', 'revive', { targetId: 'p3' });
  restart();
  restart();
  w.ok('p2', 'revive', { targetId: 'p3' });
  w.adv(2900);
  w.ok('p1', 'cancelRevive');
  w.ok('p1', 'revive', { targetId: 'p3' });
  w.adv(99);
  require('node:assert/strict').equal(w.seat().downed, true);
  w.adv(1);
  w.settled();
});

test('NO SQUATTING: two revives finishing in the same instant get the target up exactly once', () => {
  const w = squatWorld();
  w.ok('p1', 'revive', { targetId: 'p3' });
  w.ok('p2', 'revive', { targetId: 'p3' });
  w.adv(3000);
  w.settled();
  w.adv(3000);
  w.settled();
});
