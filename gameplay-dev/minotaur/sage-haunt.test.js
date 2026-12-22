'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const S = require('./sage-haunt.js');

const hash = (x) => crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const EQUIV_N = Math.max(50, Number(process.env.SAGE_EQUIV_N) || 50);

// ----------------------------------------------------------------------------------------------- harness
function makeHarness(opts = {}) {
  const startAt = opts.startAt ?? 1000;
  const ids = opts.players || ['p1', 'p2', 'p3'];
  const h = S.createSageHaunt(Object.assign({ roomId: 'minotaur-room-a', seed: 42, startAt, matchNonce: 11 }, opts.engine || {}, opts.seed !== undefined ? { seed: opts.seed } : {}, opts.matchNonce !== undefined ? { matchNonce: opts.matchNonce } : {}));
  for (const id of ids) h.addPlayer({ id, name: id.toUpperCase() });
  let now = startAt;
  let seq = 0;
  const g = { h, ids };
  g.cmd = (pid, type, fields = {}) => {
    const cmd = { type, commandId: `cmd-${++seq}`, stopGeneration: h.getStopGeneration() };
    if (type === 'speakFragment' || type === 'submitFragment') cmd.attemptId = h.getSnapshot(pid).haunt.name?.attemptId;
    return h.dispatch(pid, Object.assign(cmd, fields), now);
  };
  g.advance = (ms) => { now += ms; h.advanceTo(now); };
  g.getNow = () => now;
  g.setNow = (t) => { now = t; };
  g.nextId = () => `cmd-${++seq}`;
  g.snap = (pid) => h.getSnapshot(pid || ids[0]);
  g.hz = (pid) => g.snap(pid).haunt;
  g.node = (pid) => g.snap(pid).you.nodeId;
  g.path = (from, to) => {
    if (from === to) return [];
    const gr = h.getGraph();
    const prev = new Map([[from, null]]);
    const q = [from];
    while (q.length) {
      const c = q.shift();
      for (const n of gr.get(c).connections) {
        if (gr.get(n).forbidden || prev.has(n)) continue;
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
  // Keep a hold alive for ms: ack every 500 ms (the lease is 1500). holders: [{pid, id}]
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
    for (const e of cp.imps) { e.nodeId = 'hall'; e.nextMoveAt = cp.vt + 1e7; e.nextAtkAt = cp.vt + 1e7; }
    cp.attacks = [];
  });
  return g;
}

function toPrep(g) {
  assert.equal(g.h.getPhase(), 'LOBBY');
  const r = g.cmd(g.ids[0], 'begin');
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(g.h.getPhase(), 'PREP');
  return g;
}
function startR1(g) {
  toPrep(g);
  const r = g.cmd(g.ids[0], 'start');
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(g.h.getPhase(), 'R1');
  return g;
}

function holdRun(g, pid, id, ms) { g.run(ms, [{ pid, id }]); }

// Drive R1/R2 to `target` phase with the honest client: kill parked imps, cure stone, place Wards.
function driveRound(g, target) {
  const first = g.ids[0];
  for (let guard = 0; guard < 800 && g.h.getPhase() !== target; guard += 1) {
    const ph = g.h.getPhase();
    assert.ok(['R1', 'R2'].includes(ph), `drive stuck in ${ph}`);
    const z = g.hz(first);
    if (z.enemies.some((e) => e.nodeId !== 'hall')) g.park();
    const live = g.ids.map((id) => g.snap(id).you).filter((y) => !y.stone && !y.downed);
    if (z.stoned.length) {
      if (g.ids.length > 1) {
        const stoneId = z.stoned[0];
        const blesser = live.find((y) => y.id !== stoneId);
        assert.ok(blesser, 'no able blesser');
        g.walk(blesser.id, g.node(stoneId));
        const b = g.cmd(blesser.id, 'blessStone', { targetId: stoneId });
        assert.equal(b.ok, true, JSON.stringify(b));
        holdRun(g, blesser.id, b.channelId, S.BLESS_DURATION_MS);
        const f = g.cmd(blesser.id, 'finishBlessStone', { channelId: b.channelId });
        assert.equal(f.ok, true, JSON.stringify(f));
        g.advance(S.BLESS_COOLDOWN_MS); // a blesser is reusable only after the cooldown
      } else g.advance(1000);
      continue;
    }
    if (z.enemies.length) {
      const striker = live[0];
      if (!striker) { g.advance(500); continue; }
      g.walk(striker.id, 'hall');
      const r = g.cmd(striker.id, 'strike', { targetId: z.enemies[0].id });
      if (!r.ok) { assert.equal(r.error.code, 'COOLDOWN'); g.advance(500); } else g.advance(250);
      continue;
    }
    if (ph === 'R2' && z.placements.required.some((n) => !z.placements.placed.includes(n))) {
      const node = z.placements.required.find((n) => !z.placements.placed.includes(n));
      const p = live[0];
      g.walk(p.id, node);
      const r = g.cmd(p.id, 'placeWard');
      assert.equal(r.ok, true, JSON.stringify(r));
      holdRun(g, p.id, r.channelId, S.PLACE_DURATION_MS);
      const f = g.cmd(p.id, 'finishPlaceWard', { channelId: r.channelId });
      assert.equal(f.ok, true, JSON.stringify(f));
      g.walk(p.id, 'hall');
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
  assert.equal(g.cmd(g.ids[0], 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R3');
  return g;
}

function answerOf(g) { return g.h.getDirectorSnapshot().director.name.answer; }

function speakAll(g, pid) {
  for (let i = 1; i <= 3; i += 1) {
    g.walk(pid, S.FRAGMENT_NODES[i - 1]);
    const r = g.cmd(pid, 'speakFragment', { fragmentIndex: i });
    assert.equal(r.ok && r.accepted, true, `fragment ${i}: ${JSON.stringify(r)}`);
  }
  assert.equal(g.hz(pid).name.complete, true);
}

// Three-seat R3 win setup: p2 door ward, p3 mirror ward, p1 names then banishes.
function holdWards(g, a = 'p2', b = 'p3') {
  g.walk(a, S.WARD_DOOR_NODE);
  const ra = g.cmd(a, 'beginWard');
  assert.equal(ra.ok, true, JSON.stringify(ra));
  g.walk(b, S.WARD_MIRROR_NODE);
  const rb = g.cmd(b, 'beginWard');
  assert.equal(rb.ok, true, JSON.stringify(rb));
  return [{ pid: a, id: ra.channelId }, { pid: b, id: rb.channelId }];
}

const errCode = (r) => (r.error ? r.error.code : null);

// ----------------------------------------------------------------------------------------------- 1. setup, quotas, begin
test('setup: solo is declared in the lobby and at begin, before start', () => {
  const g = makeHarness({ players: ['p1'] });
  const z = g.hz('p1');
  assert.equal(z.soloHard, true);
  assert.equal(z.soloNotice, 'solo: hard');
  assert.deepEqual(z.quotas.placements, ['tribute-door', 'spine']);
  const b = g.cmd('p1', 'begin');
  assert.equal(b.ok, true);
  assert.equal(b.soloNotice, 'solo: hard');
  assert.equal(b.bossHpMax, S.BOSS_HP_SOLO);
  assert.equal(b.roundLimitMs, S.ROUND_LIMIT_MS);
  assert.deepEqual(b.quotas, { seats: 1, placements: ['tribute-door', 'spine'], r3Roles: ['banisher'], minRetained: 1 });
  assert.equal(g.h.getPhase(), 'PREP');
});

test('setup: quotas for 1/2/3/4 seats are frozen at begin and announced', () => {
  const want = {
    1: { placements: ['tribute-door', 'spine'], r3Roles: ['banisher'], minRetained: 1 },
    2: { placements: ['tribute-door'], r3Roles: ['ward-mirror', 'banisher'], minRetained: 2 },
    3: { placements: [], r3Roles: ['ward-door', 'ward-mirror', 'banisher'], minRetained: 3 },
    4: { placements: [], r3Roles: ['ward-door', 'ward-mirror', 'banisher'], minRetained: 3 },
  };
  for (const n of [1, 2, 3, 4]) {
    const players = ['p1', 'p2', 'p3', 'p4'].slice(0, n);
    const g = makeHarness({ players });
    const b = g.cmd('p1', 'begin');
    assert.equal(b.ok, true);
    assert.equal(b.bossHpMax, n === 1 ? 100 : 200);
    assert.deepEqual(b.quotas, Object.assign({ seats: n }, want[n]));
    assert.equal(b.soloNotice, n === 1 ? 'solo: hard' : null);
    // announced at reveal in the public log and frozen thereafter
    const begin = g.h.getRecentLog(5).find((e) => e.type === 'begin');
    assert.deepEqual(begin.placements, want[n].placements);
    assert.deepEqual(g.hz('p1').quotas, Object.assign({ seats: n }, want[n]));
  }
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
  g.h.setConnected('p2', true, g.getNow());
  assert.equal(g.cmd('p1', 'start').ok, true);
  assert.equal(g.h.addPlayer({ id: 'p9' }).error.code, 'HAUNT_STARTED'); // no late joins
  assert.equal(errCode(g.cmd('p1', 'frobnicate')), 'UNKNOWN_COMMAND');
});

test('setup: the solo flag and quotas never change after begin, even if a seat drops or expires', () => {
  const g = makeHarness({ players: ['p1', 'p2', 'p3'] });
  startR1(g);
  g.park();
  g.h.setConnected('p3', false, g.getNow());
  g.advance(S.DISCONNECT_GRACE_MS + 10);
  g.h.expireSeats(['p3'], g.getNow());
  assert.equal(g.hz('p1').soloHard, false); // never converted to solo
  assert.equal(g.hz('p1').quotas.minRetained, 3);
  assert.equal(g.h.getPhase(), 'FAILED'); // 2 retained < 3 required
  assert.equal(g.h.getCampaign().failure.reason, 'insufficient-roster');
});

// ----------------------------------------------------------------------------------------------- 2. round flow
test('R1: three imps, first imp death starts ONE tutorial cast on the striker, tutorial stone clears itself', () => {
  const g = startR1(makeHarness());
  assert.equal(g.hz('p1').enemies.length, S.R1_IMP_COUNT);
  assert.deepEqual(g.hz('p1').enemies.map((e) => e.nodeId), ['corner-a', 'corner-b', 'spine']); // repeating spawn order
  g.park();
  const e = g.hz('p1').enemies;
  assert.equal(g.cmd('p1', 'strike', { targetId: e[0].id }).dead, true);
  const cast = g.hz('p2').cast;
  assert.equal(cast.targetId, 'p1'); // the loudest (just struck)
  assert.equal(cast.resolveInMs, S.CAST_TELL_MS);
  g.advance(S.CAST_TELL_MS);
  assert.equal(g.snap('p1').you.stone, true);
  assert.equal(g.hz('p2').cast, null);
  // a second imp death starts NO further cast
  assert.equal(g.cmd('p2', 'strike', { targetId: e[1].id }).dead, true);
  assert.equal(g.hz('p2').cast, null);
  g.advance(S.TUTORIAL_STONE_MS); // tutorial stone clears itself
  assert.equal(g.snap('p1').you.stone, false);
  assert.equal(g.h.getPhase(), 'R1');
});

test('R1 clear needs all three dead AND the tutorial tell resolved', () => {
  const g = startR1(makeHarness());
  g.park();
  const ids = g.hz('p1').enemies.map((x) => x.id);
  assert.equal(g.cmd('p1', 'strike', { targetId: ids[0] }).ok, true);
  assert.equal(g.cmd('p2', 'strike', { targetId: ids[1] }).ok, true);
  assert.equal(g.cmd('p3', 'strike', { targetId: ids[2] }).ok, true);
  assert.equal(g.h.getPhase(), 'R1'); // cast still pending
  g.advance(S.CAST_TELL_MS - 1);
  assert.equal(g.h.getPhase(), 'R1');
  g.advance(1);
  assert.equal(g.h.getPhase(), 'BREATHER_1');
  // breather: full heal, physical position retained, tutorial stone gone
  const you = g.snap('p1').you;
  assert.equal(you.stone, false);
  assert.equal(you.nodeId, 'hall');
  assert.equal(you.hp, S.PLAYER_HP);
});

test('R1: the first killing strike creates fresh noise even after two seconds of verified silence', () => {
  const g = startR1(makeHarness());
  stillSamples(g, ['p1'], S.STILL_MS);
  assert.equal(g.cmd('p1', 'reportMotion', { isStill: true }).ok, true);
  assert.equal(g.hz('p1').cast, null);
  const imp = g.hz('p1').enemies.find((e) => e.nodeId === 'corner-a');
  assert.equal(g.cmd('p1', 'strike', { targetId: imp.id }).dead, true);
  assert.equal(g.hz('p1').cast.targetId, 'p1');
  assert.equal(g.h.getLog().filter((x) => x.type === 'SAGE_CAST' && x.tutorial).length, 1);
});

test('R2: two waves of two, wave two starts one real cast, clear needs placements, no stone, all dead', () => {
  const g = makeHarness({ players: ['p1', 'p2', 'p3'] });
  startR1(g);
  driveRound(g, 'BREATHER_1');
  g.cmd('p1', 'skipBreather');
  assert.equal(g.h.getPhase(), 'R2');
  assert.equal(g.hz('p1').enemies.length, 2);
  assert.equal(g.hz('p1').wave.index, 1);
  g.park();
  const w1 = g.hz('p1').enemies;
  g.cmd('p1', 'strike', { targetId: w1[0].id });
  assert.equal(g.hz('p1').cast, null);
  g.advance(1);
  g.cmd('p2', 'strike', { targetId: w1[1].id }); // last wave-1 imp: wave 2 spawns and the real cast starts NOW
  assert.equal(g.hz('p1').enemies.length, 2);
  assert.equal(g.hz('p1').wave.index, 2);
  assert.equal(g.hz('p1').cast.targetId, 'p2'); // most recent noise
  g.advance(S.CAST_TELL_MS);
  assert.equal(g.snap('p2').you.stone, true);
  g.park();
  const w2 = g.hz('p1').enemies;
  g.cmd('p1', 'strike', { targetId: w2[0].id });
  g.cmd('p3', 'strike', { targetId: w2[1].id });
  assert.equal(g.h.getPhase(), 'R2'); // p2 still stone
  const b = g.cmd('p1', 'blessStone', { targetId: 'p2' });
  assert.equal(b.ok, true);
  holdRun(g, 'p1', b.channelId, S.BLESS_DURATION_MS);
  assert.equal(g.cmd('p1', 'finishBlessStone', { channelId: b.channelId }).ok, true);
  assert.equal(g.h.getPhase(), 'BREATHER_2'); // 3 seats: no placement quota
});

test('R2 last imp before placement: duo stays in R2 until the placement quota is met', () => {
  const g = makeHarness({ players: ['p1', 'p2'] });
  startR1(g);
  driveRound(g, 'BREATHER_1');
  g.cmd('p1', 'skipBreather');
  g.park();
  for (const e of g.hz('p1').enemies) { g.cmd('p1', 'strike', { targetId: e.id }); g.advance(S.STRIKE_COOLDOWN_MS); }
  g.advance(S.CAST_TELL_MS + 1000);
  g.park();
  // cure and clear wave 2 but skip placement
  for (let guard = 0; guard < 40; guard += 1) {
    const z = g.hz('p1');
    if (z.stoned.length) {
      const stoneId = z.stoned[0];
      const other = stoneId === 'p1' ? 'p2' : 'p1';
      const b = g.cmd(other, 'blessStone', { targetId: stoneId });
      holdRun(g, other, b.channelId, S.BLESS_DURATION_MS);
      g.cmd(other, 'finishBlessStone', { channelId: b.channelId });
      continue;
    }
    if (!z.enemies.length) break;
    g.cmd(g.ids.find((id) => !g.snap(id).you.stone), 'strike', { targetId: z.enemies[0].id });
    g.advance(S.STRIKE_COOLDOWN_MS);
  }
  assert.equal(g.hz('p1').enemies.length, 0);
  assert.equal(g.h.getPhase(), 'R2'); // quota outstanding keeps R2 open
  assert.deepEqual(g.hz('p1').placements, { required: ['tribute-door'], placed: [] });
});


// ----------------------------------------------------------------------------------------------- 3. the name
function r3(opts = {}) {
  const g = toR3(makeHarness(opts));
  g.park();
  g.t0 = g.h.getNow();
  g.untilR3 = (ms) => g.advance(g.t0 + ms - g.h.getNow());
  return g;
}
const nameView = (g, pid = 'p3') => g.hz(pid).name;

test('name: spoken in order across hall, corner-a, corner-b; each accepted fragment becomes public', () => {
  const g = r3();
  assert.equal(nameView(g).progress, 0);
  const answer = answerOf(g);
  g.walk('p1', 'hall');
  const r1 = g.cmd('p1', 'speakFragment', { fragmentIndex: 1 });
  assert.deepEqual([r1.ok, r1.accepted, r1.progress, r1.complete], [true, true, 1, false]);
  assert.deepEqual(nameView(g).revealed, [answer[0], null, null]);
  assert.equal(nameView(g).namerId, 'p1');
  g.walk('p1', 'corner-a');
  assert.equal(g.cmd('p1', 'speakFragment', { fragmentIndex: 2 }).progress, 2);
  g.walk('p1', 'corner-b');
  const r3_ = g.cmd('p1', 'speakFragment', { fragmentIndex: 3 });
  assert.deepEqual([r3_.progress, r3_.complete], [3, true]);
  assert.deepEqual(nameView(g).revealed, answer);
  assert.equal(nameView(g).complete, true);
  assert.equal(nameView(g).namerId, null);
  assert.equal(g.hz('p2').tier, 0); // a correct run never raises tier
});

test('name: wrong order in R3 raises tier by one, spawns one imp, resets prefix and owner, imposes a 3000 ms team cooldown', () => {
  const g = r3();
  const imps0 = g.hz('p1').impCount;
  g.walk('p1', 'corner-a');
  const r = g.cmd('p1', 'speakFragment', { fragmentIndex: 2 }); // legal index AHEAD of the next one
  assert.deepEqual([r.ok, r.accepted, r.outOfOrder], [true, false, true]);
  const z = g.hz('p3');
  assert.equal(z.tier, 1);
  assert.equal(z.dreadRadius, 1);
  assert.equal(z.impCount, imps0 + 1);
  assert.equal(z.name.progress, 0);
  assert.equal(z.name.namerId, null);
  assert.equal(z.name.cooldownRemainingMs, S.NAME_RETRY_COOLDOWN_MS);
  const ev = g.h.getLog().filter((e) => e.type === 'FRAGMENT_OUT_OF_ORDER');
  assert.equal(ev.length, 1);
  assert.deepEqual(Object.keys(ev[0]).sort(), ['phase', 't', 'type']); // no expected text, no attempted content
  // team cooldown: every tap by anyone is blocked without mutation, retries never raise tier
  g.walk('p1', 'hall');
  assert.equal(errCode(g.cmd('p1', 'speakFragment', { fragmentIndex: 1 })), 'RITUAL_BLOCKED');
  g.walk('p2', 'corner-a');
  g.cmd('p2', 'speakFragment', { fragmentIndex: 2 });
  g.cmd('p2', 'speakFragment', { fragmentIndex: 3 });
  assert.equal(g.hz('p3').tier, 1);
  g.advance(S.NAME_RETRY_COOLDOWN_MS);
  assert.equal(g.cmd('p1', 'speakFragment', { fragmentIndex: 1 }).accepted, true);
});

test('name: legal 1 -> 3 is an accepted wrong order; spoken text stays public after the reset', () => {
  const g = r3();
  const answer = answerOf(g);
  g.cmd('p1', 'speakFragment', { fragmentIndex: 1 });
  g.walk('p1', 'corner-b');
  const r = g.cmd('p1', 'speakFragment', { fragmentIndex: 3 });
  assert.equal(r.outOfOrder, true);
  const n = nameView(g);
  assert.equal(n.progress, 0);
  assert.equal(n.namerId, null);
  assert.deepEqual(n.revealed, [answer[0], null, null]); // permanent for the round
  assert.equal(g.hz('p3').tier, 1);
});

test('name: duplicates, wrong node, wrong actor, malformed, post-completion taps are rejected without mutation', () => {
  const g = r3();
  g.cmd('p1', 'speakFragment', { fragmentIndex: 1 });
  g.walk('p2', 'corner-a');
  const before = hash([g.hz('p3').name, g.hz('p3').tier, g.hz('p3').impCount, g.h.getLog().length]);
  assert.equal(errCode(g.cmd('p1', 'speakFragment', { fragmentIndex: 1 })), 'RITUAL_BLOCKED'); // duplicate of the prefix
  assert.equal(errCode(g.cmd('p1', 'speakFragment', { fragmentIndex: 2 })), 'RITUAL_BLOCKED'); // wrong node (still at hall)
  assert.equal(errCode(g.cmd('p2', 'speakFragment', { fragmentIndex: 2 })), 'RITUAL_BLOCKED'); // another actor's tap
  assert.equal(errCode(g.cmd('p2', 'speakFragment', { fragmentIndex: 1 })), 'RITUAL_BLOCKED');
  assert.equal(g.cmd('p1', 'speakFragment', { fragmentIndex: 0 }).error.code, 'INVALID_COMMAND');
  assert.equal(g.cmd('p1', 'speakFragment', { fragmentIndex: 4 }).error.code, 'INVALID_COMMAND');
  assert.equal(g.cmd('p1', 'speakFragment', { fragmentIndex: 1.5 }).error.code, 'INVALID_COMMAND');
  assert.equal(g.cmd('p1', 'speakFragment', {}).error.code, 'INVALID_COMMAND');
  assert.equal(g.cmd('p1', 'speakFragment', { fragmentIndex: '2' }).error.code, 'INVALID_COMMAND');
  assert.equal(hash([g.hz('p3').name, g.hz('p3').tier, g.hz('p3').impCount, g.h.getLog().length]), before);
  // finish the name, then any later tap is refused
  g.walk('p1', 'corner-a');
  g.cmd('p1', 'speakFragment', { fragmentIndex: 2 });
  g.walk('p1', 'corner-b');
  g.cmd('p1', 'speakFragment', { fragmentIndex: 3 });
  assert.equal(g.hz('p3').name.complete, true);
  assert.equal(errCode(g.cmd('p1', 'speakFragment', { fragmentIndex: 3 })), 'RITUAL_BLOCKED');
  assert.equal(errCode(g.cmd('p2', 'speakFragment', { fragmentIndex: 2 })), 'RITUAL_BLOCKED');
  assert.equal(g.hz('p3').tier, 0);
});

test('name: phase gating (no name in R1 / lobby), busy actors cannot tap', () => {
  const g = makeHarness();
  assert.equal(errCode(g.cmd('p1', 'speakFragment', { fragmentIndex: 1 })), 'WRONG_PHASE');
  startR1(g);
  assert.equal(errCode(g.cmd('p1', 'speakFragment', { fragmentIndex: 1 })), 'WRONG_PHASE');
  const g3 = r3();
  g3.walk('p1', 'tribute-door');
  assert.equal(g3.cmd('p1', 'beginWard').ok, true);
  assert.equal(errCode(g3.cmd('p1', 'speakFragment', { fragmentIndex: 1 })), 'ALREADY_CHANNELLING');
  assert.equal(g3.hz('p3').name.namerId, null);
  assert.equal(g3.hz('p3').wards.door.holderId, 'p1');
});

test('name: Namer abandons after 15000 ms of inactivity (no tier); only the Namer can continue', () => {
  const g = r3();
  g.cmd('p1', 'speakFragment', { fragmentIndex: 1 });
  g.advance(S.NAMER_IDLE_MS - 1);
  assert.equal(nameView(g).progress, 1);
  g.advance(1);
  assert.equal(nameView(g).progress, 0);
  assert.equal(nameView(g).namerId, null);
  assert.equal(g.hz('p3').tier, 0);
  assert.ok(g.h.getLog().some((e) => e.type === 'name-reset' && e.reason === 'inactive'));
  // each accepted tap refreshes the inactivity clock
  g.cmd('p1', 'speakFragment', { fragmentIndex: 1 });
  g.advance(10000);
  g.walk('p1', 'corner-a');
  g.cmd('p1', 'speakFragment', { fragmentIndex: 2 });
  g.advance(10000);
  assert.equal(nameView(g).progress, 2);
});

test('name: a Namer who becomes incapable (stone / down / disconnect / tracking lost) resets the prefix without tier', () => {
  for (const how of ['stone', 'down', 'disconnect', 'tracking']) {
    const g = r3();
    const n = how === 'disconnect' ? 'p2' : 'p1'; // the host's drop only freezes play, so drop a non-host Namer
    g.cmd(n, 'speakFragment', { fragmentIndex: 1 });
    assert.equal(nameView(g).progress, 1);
    if (how === 'disconnect') g.h.setConnected(n, false, g.getNow());
    else if (how === 'tracking') assert.equal(g.cmd(n, 'trackingState', { state: 'lost' }).ok, true);
    else g.mutate((cp) => { const p = cp.players.find((x) => x.id === n); if (how === 'stone') p.stone = true; else p.downed = true; });
    g.cmd('p3', 'reportMotion', { isStill: false });
    assert.equal(nameView(g).progress, 0, how);
    assert.equal(nameView(g).namerId, null, how);
    assert.equal(g.hz('p2').tier, 0, how);
  }
});

test('name: a completed sequence stays latched whatever happens to the Namer; the Namer may become any finisher', () => {
  const g = r3();
  speakAll(g, 'p1');
  g.mutate((cp) => { cp.players.find((x) => x.id === 'p1').stone = true; });
  g.cmd('p2', 'reportMotion', { isStill: false });
  assert.equal(nameView(g).complete, true);
  g.mutate((cp) => { cp.players.find((x) => x.id === 'p1').stone = false; });
  g.cmd('p2', 'reportMotion', { isStill: false });
  g.walk('p1', 'tribute-door');
  assert.equal(g.cmd('p1', 'beginWard').ok, true); // the Namer is a free role after completion
  assert.equal(nameView(g).complete, true);
});

test('name: tier saturates at 3, Dread radius = tier, imp cap follows, and nothing changes movement speed', () => {
  const g = r3();
  const base = g.hz('p1').impCount;
  for (let i = 1; i <= 5; i += 1) {
    g.walk('p1', 'corner-a');
    g.cmd('p1', 'speakFragment', { fragmentIndex: 2 });
    g.advance(S.NAME_RETRY_COOLDOWN_MS);
    g.walk('p1', 'hall');
    assert.equal(g.hz('p3').tier, Math.min(i, S.TIER_CAP));
  }
  const z = g.hz('p3');
  assert.equal(z.tier, 3);
  assert.equal(z.dreadRadius, 3);
  assert.equal(z.impCount, base + 3); // one extra imp per EFFECTIVE increase only
  // no speed concept exists anywhere in the public or private views; movement stays one legal edge per accepted move
  assert.equal(/speed|velocity/i.test(JSON.stringify([g.snap('p1'), g.h.getDirectorSnapshot(), g.h.checkpoint()])), false);
  assert.equal(errCode(g.cmd('p1', 'move', { toNodeId: 'spine' })), 'NOT_ADJACENT');
  assert.equal(g.cmd('p1', 'move', { toNodeId: 'hall-fork' }).nodeId, 'hall-fork');
  // wave cadence and attack cadence are untouched by tier
  assert.equal(S.IMP_MOVE_EVERY_MS, 4000);
  assert.equal(S.IMP_ATTACK_EVERY_MS, 6000);
});

test('name: R2 is PRACTICE (feedback only, no tier) and everything is cleared at BREATHER_2; R3 uses an independent draw', () => {
  const g = makeHarness();
  startR1(g);
  driveRound(g, 'BREATHER_1');
  g.cmd('p1', 'skipBreather');
  assert.equal(g.hz('p1').name.practice, true);
  const practiceAnswer = answerOf(g);
  g.park();
  g.cmd('p1', 'move', { toNodeId: 'corner-a' });
  const wrong = g.cmd('p1', 'speakFragment', { fragmentIndex: 2 });
  assert.equal(wrong.outOfOrder, true);
  assert.equal(g.hz('p2').tier, 0); // practice never raises tier
  assert.equal(g.hz('p2').name.cooldownRemainingMs, S.NAME_RETRY_COOLDOWN_MS);
  assert.equal(g.h.getLog().filter((e) => e.type === 'FRAGMENT_OUT_OF_ORDER').length, 1);
  g.walk('p1', 'hall');
  g.advance(S.NAME_RETRY_COOLDOWN_MS);
  g.cmd('p1', 'speakFragment', { fragmentIndex: 1 });
  driveRound(g, 'BREATHER_2');
  assert.equal(g.hz('p1').name, null); // practice progress and name cleared
  g.cmd('p1', 'skipBreather');
  assert.equal(g.hz('p1').name.practice, false);
  assert.equal(g.hz('p1').name.progress, 0);
  assert.deepEqual(g.hz('p1').name.revealed, [null, null, null]);
  assert.equal(g.hz('p1').tier, 0);
  assert.equal(answerOf(g).length, 3);
  for (const t of answerOf(g).concat(practiceAnswer)) assert.ok(S.FRAGMENT_POOL.includes(t));
});

test('name: R2 and R3 draws are separate streams and never steered by player answers / party size', () => {
  let differ = 0;
  for (let seed = 1; seed <= 12; seed += 1) {
    const a = makeHarness({ seed, matchNonce: 5 });
    startR1(a);
    driveRound(a, 'BREATHER_1');
    a.cmd('p1', 'skipBreather');
    const r2a = answerOf(a);
    driveRound(a, 'BREATHER_2');
    a.cmd('p1', 'skipBreather');
    const r3a = answerOf(a);
    if (hash(r2a) !== hash(r3a)) differ += 1;
    // a different party size and different play reach the SAME R3 draw: it derives from (seed, nonce, round) only
    const b = makeHarness({ seed, matchNonce: 5, players: ['p1', 'p2'] });
    startR1(b);
    driveRound(b, 'BREATHER_1');
    b.cmd('p1', 'skipBreather');
    driveRound(b, 'BREATHER_2');
    b.cmd('p1', 'skipBreather');
    assert.deepEqual(answerOf(b), r3a);
  }
  assert.ok(differ >= 8, `R3 must not always reuse the practice draw (${differ}/12 differ)`);
});

// ----------------------------------------------------------------------------------------------- 4. wards and placement
function duoR2() {
  const g = makeHarness({ players: ['p1', 'p2'] });
  startR1(g);
  driveRound(g, 'BREATHER_1');
  g.cmd('p1', 'skipBreather');
  assert.equal(g.h.getPhase(), 'R2');
  g.park();
  return g;
}

test('placement: R2 hold at a required vacant node, 2000 ms, exclusive, WARD_PREPLACED logged once, permanent', () => {
  const g = duoR2();
  assert.equal(errCode(g.cmd('p1', 'placeWard')), 'NOT_REQUIRED'); // hall
  g.walk('p1', 'spine');
  assert.equal(errCode(g.cmd('p1', 'placeWard')), 'NOT_REQUIRED'); // duo places tribute-door only
  g.walk('p1', 'tribute-door');
  g.walk('p2', 'tribute-door');
  const r = g.cmd('p1', 'placeWard');
  assert.equal(r.ok, true);
  assert.equal(r.kind, 'sage-place');
  assert.equal(errCode(g.cmd('p2', 'placeWard')), 'WARD_OCCUPIED');
  assert.equal(errCode(g.cmd('p1', 'placeWard')), 'ALREADY_CHANNELLING');
  assert.equal(errCode(g.cmd('p1', 'finishPlaceWard', { channelId: r.channelId })), 'HOLD_TOO_SHORT');
  g.run(S.PLACE_DURATION_MS - 1, [{ pid: 'p1', id: r.channelId }]);
  assert.equal(errCode(g.cmd('p1', 'finishPlaceWard', { channelId: r.channelId })), 'HOLD_TOO_SHORT');
  g.run(1, [{ pid: 'p1', id: r.channelId }]);
  const f = g.cmd('p1', 'finishPlaceWard', { channelId: r.channelId });
  assert.deepEqual([f.ok, f.completed, f.nodeId], [true, true, 'tribute-door']);
  assert.equal(g.h.getLog().filter((e) => e.type === 'WARD_PREPLACED').length, 1);
  assert.deepEqual(g.hz('p2').placements, { required: ['tribute-door'], placed: ['tribute-door'] });
  assert.equal(errCode(g.cmd('p1', 'placeWard')), 'WARD_PLACED');
  assert.equal(errCode(g.cmd('p1', 'finishPlaceWard', { channelId: r.channelId })), 'NO_ACTIVE_HOLD'); // a delayed duplicate cannot redo it
  assert.equal(g.h.getLog().filter((e) => e.type === 'WARD_PREPLACED').length, 1);
});

test('placement: abandoning the hold banks nothing (move away, lapse, cancel all restart from zero)', () => {
  const g = duoR2();
  g.walk('p1', 'tribute-door');
  let r = g.cmd('p1', 'placeWard');
  g.run(1500, [{ pid: 'p1', id: r.channelId }]);
  g.walk('p1', 'hall-fork'); // leaving the anchor cancels
  g.walk('p1', 'tribute-door');
  assert.equal(errCode(g.cmd('p1', 'finishPlaceWard', { channelId: r.channelId })), 'NO_ACTIVE_HOLD');
  r = g.cmd('p1', 'placeWard');
  g.run(1999, [{ pid: 'p1', id: r.channelId }]);
  assert.equal(errCode(g.cmd('p1', 'finishPlaceWard', { channelId: r.channelId })), 'HOLD_TOO_SHORT'); // restarted at zero
  assert.equal(g.cmd('p1', 'cancel', { channelId: r.channelId }).cancelled, true);
  r = g.cmd('p1', 'placeWard');
  g.advance(S.HOLD_LEASE_MS); // lapse without an ack
  assert.equal(errCode(g.cmd('p1', 'finishPlaceWard', { channelId: r.channelId })), 'NO_ACTIVE_HOLD');
  assert.equal(g.hz('p2').placements.placed.length, 0);
});

test('placement: persists across BREATHER_2 into R3 and a missing planter changes nothing', () => {
  const g = makeHarness({ players: ['p1', 'p2'] });
  toR3(g);
  assert.deepEqual(g.hz('p1').placements.placed, ['tribute-door']);
  assert.equal(g.hz('p1').wards.door.state, 'placed');
  assert.equal(g.hz('p1').wards.mirror.state, 'open');
  g.park();
  assert.equal(errCode(g.cmd('p1', 'placeWard')), 'WRONG_PHASE'); // R2 only
  g.walk('p1', 'tribute-door');
  assert.equal(errCode(g.cmd('p1', 'beginWard')), 'WARD_PLACED'); // placed nodes are not held
  g.h.setConnected('p2', false, g.getNow());
  assert.equal(g.hz('p1').wards.door.state, 'placed'); // no dependency on planter connectivity
});

test('placement: solo places both Wards in R2 and they persist to R3; breather keeps placements but clears name and tier', () => {
  const g = makeHarness({ players: ['p1'] });
  toR3(g);
  assert.deepEqual(g.hz('p1').placements.placed, ['tribute-door', 'spine']);
  assert.equal(g.hz('p1').wards.door.state, 'placed');
  assert.equal(g.hz('p1').wards.mirror.state, 'placed');
  assert.equal(g.h.getLog().filter((e) => e.type === 'WARD_PREPLACED').length, 2);
});

test('R3 Ward hold: immediately active, leased only by holdAck, no stacking, exclusive per node, release by finish or cancel', () => {
  const g = r3();
  assert.equal(errCode(g.cmd('p1', 'beginWard')), 'WRONG_NODE'); // hall
  g.walk('p1', 'tribute-door');
  g.walk('p2', 'tribute-door');
  const a = g.cmd('p1', 'beginWard');
  assert.equal(a.ok, true);
  assert.equal(g.hz('p3').wards.door.state, 'held');
  assert.equal(g.hz('p3').wards.door.holderId, 'p1');
  assert.equal(errCode(g.cmd('p2', 'beginWard')), 'WARD_OCCUPIED');
  assert.equal(errCode(g.cmd('p1', 'beginWard')), 'ALREADY_CHANNELLING');
  assert.equal(errCode(g.cmd('p1', 'beginWard')), 'ALREADY_CHANNELLING'); // repeating begin never extends the lease
  const lease0 = g.snap('p1').you.hold.leaseExpiresAt;
  g.advance(1000);
  g.cmd('p1', 'beginWard');
  g.cmd('p1', 'move', { toNodeId: 'tribute-door' }).ok; // same-node move is illegal, not a renewal
  assert.equal(g.snap('p1').you.hold.leaseExpiresAt, lease0);
  assert.equal(errCode(g.cmd('p1', 'finishWard', {})), 'INVALID_COMMAND'); // channelId required
  assert.equal(errCode(g.cmd('p1', 'finishWard', { channelId: 'hold-999' })), 'STALE_CHANNEL');
  assert.equal(g.cmd('p1', 'finishWard', { channelId: a.channelId }).released, true);
  assert.equal(g.hz('p3').wards.door.state, 'open');
  const b = g.cmd('p2', 'beginWard'); // a different holder may now own it
  assert.equal(b.ok, true);
  assert.equal(g.cmd('p2', 'cancel', { channelId: b.channelId }).cancelled, true);
  assert.equal(g.hz('p3').wards.door.state, 'open');
  assert.equal(errCode(g.cmd('p2', 'cancel', {})), null); // nothing held: ok:true cancelled:false
});

test('leases: ack at 1499 ms extends, 1500 ms is too late; only holdAck renews', () => {
  const g = r3();
  g.walk('p1', 'tribute-door');
  const a = g.cmd('p1', 'beginWard');
  g.advance(1499);
  const ack = g.cmd('p1', 'holdAck', { channelId: a.channelId });
  assert.equal(ack.ok, true);
  assert.equal(ack.leaseExpiresAt, g.h.getNow() + S.HOLD_LEASE_MS);
  g.advance(S.HOLD_LEASE_MS - 1);
  assert.equal(g.hz('p3').wards.door.state, 'held');
  g.advance(1); // exactly 1500 after the last ack: lapsed
  assert.equal(g.hz('p3').wards.door.state, 'open');
  assert.equal(errCode(g.cmd('p1', 'holdAck', { channelId: a.channelId })), 'NO_ACTIVE_HOLD');
  assert.ok(g.h.getLog().some((e) => e.type === 'hold-cancelled' && e.reason === 'lease-expired'));
  // a begin 1499 ms in does not extend anything either
  const b = g.cmd('p1', 'beginWard');
  g.advance(1499);
  assert.equal(errCode(g.cmd('p1', 'beginWard')), 'ALREADY_CHANNELLING');
  g.advance(1);
  assert.equal(g.hz('p3').wards.door.state, 'open');
  assert.equal(b.ok, true);
});


// ----------------------------------------------------------------------------------------------- 5. Banish
function banishSetup(opts = {}) {
  const g = r3(opts);
  g.t0 = g.h.getNow();
  g.untilR3 = (ms) => g.advance(g.t0 + ms - g.h.getNow());
  speakAll(g, 'p1');
  const wards = holdWards(g);
  g.walk('p1', 'mouth');
  const b = g.cmd('p1', 'beginBanish');
  assert.equal(b.ok, true, JSON.stringify(b));
  g.banisher = { pid: 'p1', id: b.channelId };
  g.wards = wards;
  g.all = () => [...g.wards, g.banisher];
  return g;
}
const banishView = (g) => g.hz('p3').banish;
const finishBanish = (g) => g.cmd('p1', 'finishBanish', { channelId: g.banisher.id });

test('Banish win: name complete, both Wards held, 2000 credited ms; ledger gets base 20 once; terminal is final', () => {
  const g = banishSetup();
  const hpBefore = g.snap('p3').sage.hp;
  assert.equal(errCode(finishBanish(g)), 'RITUAL_BLOCKED'); // 0 credit
  g.run(1999, g.all());
  assert.deepEqual([banishView(g).creditMs, banishView(g).paused], [1999, false]);
  assert.equal(errCode(finishBanish(g)), 'RITUAL_BLOCKED');
  g.run(1, g.all());
  assert.equal(banishView(g).creditMs, 2000);
  assert.equal(g.h.getPhase(), 'R3'); // never auto-completes: the finish is an explicit command
  g.run(3000, g.all());
  assert.equal(g.h.getPhase(), 'R3');
  const f = finishBanish(g);
  assert.deepEqual([f.ok, f.banished, f.outcome], [true, true, 'SAGE_BANISHED']);
  assert.equal(g.h.getPhase(), 'COMPLETE');
  assert.equal(g.snap('p3').sage.hp, hpBefore - S.STRIKE_DAMAGE); // the ledger entry, once
  assert.equal(g.snap('p3').sage.outcome, 'SAGE_BANISHED');
  assert.ok(g.h.getLog().some((e) => e.type === 'SAGE_BANISHED'));
  assert.equal(g.h.getCampaign().phase, 'COMPLETE');
  assert.equal(errCode(g.cmd('p1', 'move', { toNodeId: 'spine' })), 'HAUNT_OVER');
  assert.equal(errCode(finishBanish(g)), 'WRONG_PHASE'); // a delayed duplicate cannot undo or redo a resolved outcome
  assert.equal(g.snap('p3').sage.hp, hpBefore - S.STRIKE_DAMAGE);
});

test('Banish start: needs R3, node, complete name, both Wards; one Banisher; channelId required on finish', () => {
  const g = r3();
  g.walk('p1', 'mouth');
  assert.equal(errCode(g.cmd('p1', 'beginBanish')), 'RITUAL_BLOCKED'); // name incomplete (neutral code)
  g.walk('p1', 'hall');
  speakAll(g, 'p1');
  g.walk('p1', 'mouth');
  assert.equal(errCode(g.cmd('p1', 'beginBanish')), 'RITUAL_BLOCKED'); // no Wards
  g.walk('p2', 'tribute-door');
  const w = g.cmd('p2', 'beginWard');
  assert.equal(errCode(g.cmd('p1', 'beginBanish')), 'RITUAL_BLOCKED'); // one Ward only
  g.walk('p3', 'spine');
  g.cmd('p3', 'beginWard');
  g.walk('p3', 'spine');
  assert.equal(errCode(g.cmd('p3', 'beginBanish')), 'ALREADY_CHANNELLING');
  const b = g.cmd('p1', 'beginBanish');
  assert.equal(b.ok, true);
  assert.equal(b.paused, false);
  assert.equal(errCode(g.cmd('p1', 'beginBanish')), 'ALREADY_CHANNELLING'); // repeat never extends the lease
  g.walk('p2', 'hall'); // p2 leaves its Ward: pauses, does not end the Banish
  assert.equal(banishView(g).paused, true);
  assert.equal(errCode(g.cmd('p1', 'finishBanish', {})), 'INVALID_COMMAND');
  assert.equal(errCode(g.cmd('p1', 'finishBanish', { channelId: 'hold-1' })), 'STALE_CHANNEL');
  assert.equal(errCode(g.cmd('p3', 'finishBanish', { channelId: b.channelId })), 'NO_ACTIVE_HOLD');
  assert.equal(w.ok, true);
});

test('Banish phase / node errors: R2 is WRONG_PHASE, off-node is WRONG_NODE, second Banisher is refused', () => {
  const g = banishSetup({ players: ['p1', 'p2', 'p3', 'p4'] });
  g.walk('p4', 'mouth');
  assert.equal(errCode(g.cmd('p4', 'beginBanish')), 'BANISH_IN_PROGRESS');
  g.walk('p4', 'spine');
  assert.equal(errCode(g.cmd('p4', 'beginBanish')), 'WRONG_NODE');
  const r2 = duoR2();
  assert.equal(errCode(r2.cmd('p1', 'beginBanish')), 'WRONG_PHASE');
  assert.equal(errCode(r2.cmd('p1', 'finishBanish', { channelId: 'x' })), 'WRONG_PHASE');
});

test('Banish credit is the exact overlap: 1200 ms, Ward lost 4000 ms while acking, re-hold 799 ms rejected, +1 ms wins', () => {
  const g = banishSetup();
  g.run(1200, g.all());
  assert.equal(banishView(g).creditMs, 1200);
  assert.equal(g.cmd('p2', 'finishWard', { channelId: g.wards[0].id }).ok, true); // Ward drops: pauses immediately
  assert.equal(banishView(g).paused, true);
  g.run(4000, [g.wards[1], g.banisher]); // the Banisher keeps acking their own lease
  assert.deepEqual([banishView(g).creditMs, banishView(g).paused], [1200, true]); // no credit for the gap
  assert.equal(g.snap('p1').you.hold.remainingMs, 800);
  assert.equal(g.snap('p1').you.hold.paused, true);
  const again = g.cmd('p2', 'beginWard');
  assert.equal(again.ok, true);
  g.wards[0] = { pid: 'p2', id: again.channelId };
  assert.equal(banishView(g).paused, false);
  g.run(799, g.all());
  assert.equal(banishView(g).creditMs, 1999);
  assert.equal(g.snap('p1').you.hold.remainingMs, 1);
  assert.equal(g.snap('p1').you.hold.paused, false);
  assert.equal(errCode(finishBanish(g)), 'RITUAL_BLOCKED');
  g.run(1, g.all());
  assert.equal(finishBanish(g).outcome, 'SAGE_BANISHED');
});

test('Banish: a paused ritual rejects finish even at full credit and never auto-completes on re-hold', () => {
  const g = banishSetup();
  g.run(2000, g.all());
  assert.equal(banishView(g).creditMs, 2000);
  g.cmd('p3', 'finishWard', { channelId: g.wards[1].id }); // Ward drops on the very instant of the finish
  assert.equal(banishView(g).paused, true);
  assert.equal(errCode(finishBanish(g)), 'RITUAL_BLOCKED');
  const again = g.cmd('p3', 'beginWard');
  g.wards[1] = { pid: 'p3', id: again.channelId };
  assert.equal(g.h.getPhase(), 'R3'); // re-holding the Ward is not a completion
  assert.equal(finishBanish(g).ok, true);
});

test('Banish: losing the Banisher (lease lapse / cancel / move / all-stop) clears ALL credit', () => {
  for (const how of ['lapse', 'cancel', 'move', 'stop']) {
    const g = banishSetup();
    g.run(1200, g.all());
    assert.equal(banishView(g).creditMs, 1200);
    if (how === 'lapse') g.run(S.HOLD_LEASE_MS, [g.wards[0], g.wards[1]]); // Wards keep acking, the Banisher does not
    else if (how === 'cancel') g.cmd('p1', 'cancel', { channelId: g.banisher.id });
    else if (how === 'move') g.cmd('p1', 'move', { toNodeId: 'spine' });
    else {
      assert.equal(g.cmd('p2', 'allStop').ok, true);
      g.cmd('p1', 'resume');
    }
    assert.equal(banishView(g).holderId, null, how);
    assert.equal(banishView(g).creditMs, 0, how);
    // a fresh Banish starts from zero; nothing was banked
    if (how === 'stop') { assert.equal(g.hz('p3').wards.door.state, 'open'); continue; }
    if (how === 'move') g.walk('p1', 'mouth');
    const nb = g.cmd('p1', 'beginBanish');
    assert.equal(nb.ok, true, how);
    assert.equal(banishView(g).creditMs, 0, how);
  }
});

test('Banish: a Ward expiring exactly at the finish beats the finish', () => {
  const win = banishSetup();
  const lose = banishSetup();
  for (const [g, exact] of [[win, false], [lose, true]]) {
    const wardAcks = [g.wards[1], g.banisher];
    g.advance(1000);
    for (const hd of g.all()) g.cmd(hd.pid, 'holdAck', { channelId: hd.id }); // all leases now end at +2500
    g.run(exact ? 1500 : 1499, wardAcks); // p2 stops acking; the others keep going
    if (!exact) assert.equal(finishBanish(g).outcome, 'SAGE_BANISHED'); // the Ward is still up 1 ms before its lapse
    else {
      assert.equal(errCode(finishBanish(g)), 'RITUAL_BLOCKED'); // the lapse at the same instant is processed first
      assert.equal(banishView(g).paused, true);
      assert.equal(g.hz('p3').wards.door.state, 'open');
    }
  }
});

test('Banish: a replacement Ward holder at that node resumes from the retained credit', () => {
  const g = banishSetup({ players: ['p1', 'p2', 'p3', 'p4'] });
  g.run(1500, g.all());
  g.cmd('p2', 'cancel', { channelId: g.wards[0].id });
  g.walk('p2', 'hall');
  g.advance(1000);
  g.cmd('p1', 'holdAck', { channelId: g.banisher.id });
  g.cmd('p3', 'holdAck', { channelId: g.wards[1].id });
  assert.deepEqual([banishView(g).creditMs, banishView(g).paused], [1500, true]);
  g.walk('p4', 'tribute-door');
  const r = g.cmd('p4', 'beginWard');
  assert.equal(r.ok, true);
  g.wards[0] = { pid: 'p4', id: r.channelId };
  g.run(500, g.all());
  assert.equal(banishView(g).creditMs, 2000);
  assert.equal(finishBanish(g).ok, true);
});

test('Banish under a host pause: credit and leases freeze, host return resumes the same hold (no erased action)', () => {
  const g = banishSetup();
  g.run(1000, g.all());
  const vt = g.h.getNow();
  assert.equal(g.h.setConnected('p1', false, g.getNow()).ok, true); // p1 is the host AND the Banisher
  assert.equal(g.h.isHostPaused(), true);
  g.advance(100000);
  assert.equal(g.h.getNow(), vt); // nothing advanced
  assert.equal(errCode(g.cmd('p2', 'move', { toNodeId: 'hall' })), 'HOST_PAUSED');
  assert.equal(banishView(g).creditMs, 1000);
  assert.equal(g.hz('p3').wards.door.state, 'held');
  assert.equal(g.h.setConnected('p1', true, g.getNow()).ok, true);
  assert.equal(g.h.isHostPaused(), false);
  g.run(1000, g.all()); // the very same holds are still valid
  assert.equal(banishView(g).creditMs, 2000);
  assert.equal(finishBanish(g).ok, true);
});

test('Banish: checkpoint/restore round trip mid-R3 with every hold open', () => {
  const g = banishSetup();
  g.run(1000, g.all());
  const cp = JSON.parse(JSON.stringify(g.h.checkpoint()));
  const h2 = S.createSageHaunt({ roomId: 'minotaur-room-a', checkpoint: cp });
  for (const id of g.ids) assert.equal(hash(h2.getSnapshot(id)), hash(g.h.getSnapshot(id)));
  assert.equal(hash(h2.checkpoint()), hash(g.h.checkpoint()));
  // both continue identically from the same instant
  const now = g.getNow();
  for (const eng of [g.h, h2]) {
    for (let i = 1; i <= 2; i += 1) {
      eng.advanceTo(now + i * 500);
      for (const hd of g.all()) assert.equal(eng.dispatch(hd.pid, { type: 'holdAck', commandId: `ck-${i}-${hd.pid}`, stopGeneration: 0, channelId: hd.id }, now + i * 500).ok, true);
    }
  }
  assert.equal(h2.getSnapshot('p3').haunt.banish.creditMs, 2000);
  assert.equal(hash(h2.checkpoint()), hash(g.h.checkpoint()));
  const f = h2.dispatch('p1', { type: 'finishBanish', commandId: 'ck-fin', stopGeneration: 0, channelId: g.banisher.id }, now + 1000);
  assert.equal(f.outcome, 'SAGE_BANISHED');
});

// ----------------------------------------------------------------------------------------------- 6. Transformation, noise, rescue
// p1 strikes at 26 s, p2 strikes at 27 s; the first R3 beat is at 30 s.
function noisyR3(opts = {}) {
  const g = r3(opts);
  g.t0 = g.h.getNow();
  g.untilR3 = (ms) => g.advance(g.t0 + ms - g.h.getNow());
  g.untilR3(26000);
  const imps = g.hz('p1').enemies.map((e) => e.id);
  assert.equal(g.cmd('p1', 'strike', { targetId: imps[0] }).ok, true);
  g.advance(1000);
  assert.equal(g.cmd('p2', 'strike', { targetId: imps[1] }).ok, true);
  return g;
}
function stillSamples(g, pids, ms) {
  for (let left = ms; left > 0; left -= 500) {
    for (const pid of pids) g.cmd(pid, 'reportMotion', { isStill: true });
    g.advance(Math.min(500, left));
  }
}

test('Transformation: the LOUDEST (most recent noise in 10 s) hero is announced at the beat, resolves 1500 ms later', () => {
  const g = noisyR3();
  g.untilR3(29999);
  assert.equal(g.hz('p3').cast, null); // never announced before selection
  g.untilR3(30000);
  const c = g.hz('p3').cast;
  assert.deepEqual([c.targetId, c.resolveInMs], ['p2', S.CAST_TELL_MS]);
  const ev = g.h.getLog().filter((e) => e.type === 'SAGE_CAST' && e.phase === 'R3');
  assert.equal(ev.length, 1);
  assert.equal(ev[0].targetId, 'p2');
  g.advance(S.CAST_TELL_MS - 1);
  assert.equal(g.snap('p2').you.stone, false);
  g.advance(1);
  assert.equal(g.snap('p2').you.stone, true);
  assert.deepEqual(g.hz('p3').stoned, ['p2']);
  assert.equal(g.hz('p3').cast, null);
  // refilled to N live imps at the beat (never accumulates)
  assert.equal(g.hz('p3').impCount, 3);
});

test('Transformation: host-observed stillness (>= 2000 ms, samples <= 500 ms apart) silences a ping', () => {
  const g = noisyR3();
  stillSamples(g, ['p2'], 3000); // 27000 -> 30000: p2 silent at the beat, p1 is not
  assert.equal(g.h.getNow() - g.t0, 30000);
  assert.equal(g.hz('p3').cast.targetId, 'p1');
});

test('Transformation: everyone silent skips the cast (public skip, no target, no stone)', () => {
  const g = noisyR3();
  stillSamples(g, ['p1', 'p2'], 3000);
  assert.equal(g.hz('p3').cast, null);
  assert.ok(g.h.getLog().some((e) => e.type === 'sage-cast-skipped'));
  assert.equal(g.h.getLog().filter((e) => e.type === 'SAGE_CAST' && e.phase === 'R3').length, 0);
  g.advance(S.CAST_TELL_MS);
  assert.deepEqual(g.hz('p3').stoned, []);
});

test('Transformation: a pose gap > 500 ms restarts stillness; movement and a fresh action break it', () => {
  // gap: sample at 27000, then nothing until 28500; only 1500 ms of fresh stillness at the 30000 beat -> p2 is still loud
  let g = noisyR3();
  g.cmd('p2', 'reportMotion', { isStill: true });
  g.advance(1500);
  stillSamples(g, ['p2'], 1500);
  assert.equal(g.h.getNow() - g.t0, 30000);
  assert.equal(g.hz('p3').cast.targetId, 'p2');
  // At 29000 the trusted stream confirms two seconds. Moving later cannot resurrect the old ping.
  g = noisyR3();
  stillSamples(g, ['p2'], 2000);
  assert.equal(g.cmd('p2', 'reportMotion', { isStill: true }).ok, true);
  const quiet = g.h.checkpoint().players.find((p) => p.id === 'p2');
  assert.deepEqual([quiet.noiseAt, quiet.noiseNode], [null, null]);
  assert.equal(g.cmd('p2', 'move', { toNodeId: 'hall-fork' }).ok, true);
  g.advance(1000);
  assert.equal(g.hz('p3').cast.targetId, 'p1');
  // a fresh action resets stillness AND is newer noise
  g = noisyR3();
  stillSamples(g, ['p2'], 2000); // 29000, p2 silent so far
  assert.equal(g.cmd('p2', 'reportMotion', { isStill: true }).ok, true);
  assert.equal(g.cmd('p2', 'strike', { targetId: g.hz('p1').enemies[0].id }).ok, true);
  stillSamples(g, ['p2'], 1000);
  assert.equal(g.hz('p3').cast.targetId, 'p2');
});

test('Transformation: reportMotion accepts only a trusted boolean sample (no steadyMs total)', () => {
  const g = r3();
  assert.equal(errCode(g.cmd('p1', 'reportMotion', { steadyMs: 99999 })), 'INVALID_COMMAND');
  assert.equal(errCode(g.cmd('p1', 'reportMotion', { isStill: 'yes' })), 'INVALID_COMMAND');
  assert.equal(g.cmd('p1', 'reportMotion', { isStill: true }).ok, true);
  assert.equal(errCode(g.cmd('p1', 'reportMotion', { isStill: true, steadyMs: 1e9 })), null);
});

test('Transformation: without motion delivery a ping ages out after 10000 ms (cast skipped, public skip event)', () => {
  const g = r3();
  g.t0 = g.h.getNow();
  g.advance(15000);
  g.cmd('p1', 'strike', { targetId: g.hz('p1').enemies[0].id }); // 15000 ms before the beat
  g.advance(g.t0 + 30000 - g.h.getNow());
  assert.equal(g.hz('p3').cast, null);
  assert.ok(g.h.getLog().some((e) => e.type === 'sage-cast-skipped' && e.phase === 'R3'));
  // contrast: a ping 9999 ms old still counts
  const h = r3();
  h.t0 = h.h.getNow();
  h.advance(20001);
  h.cmd('p1', 'strike', { targetId: h.hz('p1').enemies[0].id });
  h.advance(h.t0 + 30000 - h.h.getNow());
  assert.equal(h.hz('p3').cast.targetId, 'p1');
});


test('Transformation: simultaneous loudest actors are resolved by a private seeded choice (deterministic per seed, both reachable)', () => {
  const pick = (seed, speak) => {
    const g = r3({ seed });
    g.untilR3(28000);
    const imps = g.hz('p1').enemies.map((e) => e.id);
    assert.equal(g.cmd('p1', 'strike', { targetId: imps[0] }).ok, true);
    assert.equal(g.cmd('p2', 'strike', { targetId: imps[1] }).ok, true); // the same instant
    if (speak) assert.equal(g.cmd('p1', 'speakFragment', { fragmentIndex: 1 }).accepted, true);
    g.untilR3(30000);
    return g.hz('p3').cast.targetId;
  };
  const seen = new Set();
  for (let seed = 1; seed <= 24; seed += 1) {
    const t = pick(seed);
    assert.ok(t === 'p1' || t === 'p2');
    assert.equal(pick(seed, true), t, 'name progress must not steer a future tie');
    seen.add(t);
  }
  assert.equal(seen.size, 2);
});

test('Stone: cancels channels and naming, cannot act, is immune to imps, cannot be targeted by another cast', () => {
  const g = noisyR3();
  g.walk('p2', 'tribute-door');
  g.cmd('p2', 'beginWard');
  g.mutate((cp) => { cp.players.find((x) => x.id === 'p2').noiseAt = cp.vt; }); // p2 is the loudest at the beat
  g.untilR3(30000);
  assert.equal(g.hz('p3').cast.targetId, 'p2');
  g.advance(S.CAST_TELL_MS);
  assert.equal(g.snap('p2').you.stone, true);
  assert.equal(g.hz('p3').wards.door.state, 'open'); // the hold dropped with the stone
  assert.equal(g.snap('p2').you.hold, null);
  for (const [type, fields] of [['move', { toNodeId: 'hall' }], ['strike', { targetId: 'x' }], ['beginWard', {}], ['speakFragment', { fragmentIndex: 1 }],
    ['beginBanish', {}], ['blessStone', { targetId: 'p1' }], ['revive', { targetId: 'p1' }], ['sidestep', {}], ['placeWard', {}]]) {
    assert.equal(errCode(g.cmd('p2', type, fields)), 'PLAYER_STONE', type);
  }
  assert.equal(g.cmd('p2', 'allStop').ok, true); // safety controls stay available
  g.cmd('p1', 'resume');
  assert.equal(g.cmd('p2', 'cancel', {}).cancelled, false);
  // imps: p1 and p3 leave; an imp at hall with a due attack check finds no able target (p2 is stone)
  g.walk('p1', 'corner-b');
  g.walk('p3', 'corner-b');
  g.mutate((cp) => { const e = cp.imps[0]; e.nodeId = 'hall'; e.nextAtkAt = cp.vt + 100; e.nextMoveAt = cp.vt + 1e7; });
  g.advance(3000);
  assert.equal(g.hz('p3').attacks.length, 0);
  assert.equal(g.snap('p2').you.hp, S.PLAYER_HP);
  // the next beat never targets a stone hero even with a fresh noise record on them
  g.mutate((cp) => { for (const p of cp.players) p.noiseAt = p.id === 'p2' ? cp.vt : null; });
  g.untilR3(60000);
  assert.equal(g.hz('p3').cast, null);
});

test('Stone: a cast whose target stops being able during the tell fizzles; sidestep cannot evade a cast', () => {
  const g = noisyR3();
  g.untilR3(30000);
  assert.equal(g.hz('p3').cast.targetId, 'p2');
  assert.equal(errCode(g.cmd('p2', 'sidestep')), 'NO_CHARGE');
  g.mutate((cp) => { cp.players.find((x) => x.id === 'p2').downed = true; });
  g.advance(S.CAST_TELL_MS);
  assert.equal(g.snap('p2').you.stone, false);
  assert.ok(g.h.getLog().some((e) => e.type === 'sage-cast-fizzled'));
  const h = noisyR3();
  h.untilR3(30000);
  assert.equal(errCode(h.cmd('p2', 'sidestep')), 'NO_CHARGE');
  h.advance(S.CAST_TELL_MS);
  assert.equal(h.snap('p2').you.stone, true); // sidestep did not help
});

function stoneAt(g, pid, extra = {}) {
  g.mutate((cp) => { Object.assign(cp.players.find((x) => x.id === pid), { stone: true, stoneAt: cp.vt }, extra); });
}

test('Bless: 2000 ms exclusive hold by a connected teammate at the SAME node, own item, 10000 ms cooldown on success only', () => {
  const g = r3();
  stoneAt(g, 'p2');
  const b = g.cmd('p1', 'blessStone', { targetId: 'p2' });
  assert.equal(b.ok, true);
  assert.equal(b.itemId, 'bless-stone-p1');
  assert.equal(errCode(g.cmd('p3', 'blessStone', { targetId: 'p2' })), 'BLESS_IN_PROGRESS');
  assert.equal(errCode(g.cmd('p1', 'finishBlessStone', { channelId: b.channelId })), 'HOLD_TOO_SHORT');
  g.run(S.BLESS_DURATION_MS - 1, [{ pid: 'p1', id: b.channelId }]);
  assert.equal(errCode(g.cmd('p1', 'finishBlessStone', { channelId: b.channelId })), 'HOLD_TOO_SHORT');
  g.run(1, [{ pid: 'p1', id: b.channelId }]);
  const f = g.cmd('p1', 'finishBlessStone', { channelId: b.channelId });
  assert.deepEqual([f.ok, f.targetId], [true, 'p2']);
  assert.equal(g.snap('p2').you.stone, false);
  assert.equal(g.snap('p1').you.bless.readyInMs, S.BLESS_COOLDOWN_MS);
  stoneAt(g, 'p3');
  assert.equal(errCode(g.cmd('p1', 'blessStone', { targetId: 'p3' })), 'BLESS_COOLDOWN');
  g.advance(S.BLESS_COOLDOWN_MS - 1);
  assert.equal(errCode(g.cmd('p1', 'blessStone', { targetId: 'p3' })), 'BLESS_COOLDOWN');
  g.advance(1);
  const b2 = g.cmd('p1', 'blessStone', { targetId: 'p3' });
  assert.equal(b2.ok, true);
  assert.equal(g.cmd('p1', 'cancel', { channelId: b2.channelId }).cancelled, true);
  assert.equal(g.cmd('p1', 'blessStone', { targetId: 'p3' }).ok, true); // a failed attempt costs no cooldown
});

test('Bless: every refusal has its own code (self, not stone, wrong node, item, unknown, disconnected, malformed)', () => {
  const g = r3();
  stoneAt(g, 'p2');
  assert.equal(errCode(g.cmd('p1', 'blessStone', {})), 'INVALID_COMMAND');
  assert.equal(errCode(g.cmd('p1', 'blessStone', { targetId: 'nobody' })), 'UNKNOWN_PLAYER');
  assert.equal(errCode(g.cmd('p1', 'blessStone', { targetId: 'p1' })), 'CANNOT_BLESS_SELF');
  assert.equal(errCode(g.cmd('p1', 'blessStone', { targetId: 'p3' })), 'NOT_STONE');
  assert.equal(errCode(g.cmd('p1', 'blessStone', { targetId: 'p2', itemId: 'bless-stone-p3' })), 'ITEM_NOT_OWNED'); // no item transfer
  g.walk('p1', 'hall-fork');
  assert.equal(errCode(g.cmd('p1', 'blessStone', { targetId: 'p2' })), 'WRONG_NODE');
  g.walk('p1', 'hall');
  g.h.setConnected('p2', false, g.getNow());
  assert.equal(errCode(g.cmd('p1', 'blessStone', { targetId: 'p2' })), 'NOT_CONNECTED');
  g.h.setConnected('p2', true, g.getNow());
  const ph = makeHarness();
  assert.equal(errCode(ph.cmd('p1', 'blessStone', { targetId: 'p2' })), 'WRONG_PHASE');
  toPrep(ph);
  assert.equal(errCode(ph.cmd('p1', 'blessStone', { targetId: 'p2' })), 'WRONG_PHASE');
});

test('Bless: rechecked at finish and cancelled when the target thaws / the blesser is hurt or stoned; works in any play round', () => {
  const g = startR1(makeHarness());
  g.park();
  stoneAt(g, 'p2'); // R1 counts as a play round
  const b = g.cmd('p1', 'blessStone', { targetId: 'p2' });
  assert.equal(b.ok, true);
  g.mutate((cp) => { cp.players.find((x) => x.id === 'p2').stone = false; }); // thawed meanwhile
  g.advance(1); // the next step revalidates and cancels the hold
  assert.equal(errCode(g.cmd('p1', 'holdAck', { channelId: b.channelId })), 'NO_ACTIVE_HOLD');
  assert.equal(g.snap('p1').you.hold, null);
  g.advance(S.BLESS_DURATION_MS);
  assert.equal(errCode(g.cmd('p1', 'finishBlessStone', { channelId: b.channelId })), 'NO_ACTIVE_HOLD');
  stoneAt(g, 'p2');
  const c = g.cmd('p1', 'blessStone', { targetId: 'p2' });
  g.mutate((cp) => { cp.players.find((x) => x.id === 'p1').stone = true; }); // the blesser is stoned
  g.cmd('p3', 'reportMotion', { isStill: false });
  assert.equal(g.snap('p1').you.hold, null);
  assert.equal(c.ok, true);
});

test('Solo: tutorial stone never spends the one automatic thaw; the first REAL petrification does; a second one is SAGE_ALL_TRANSFORMED', () => {
  const g = makeHarness({ players: ['p1'] });
  startR1(g);
  g.park();
  g.cmd('p1', 'strike', { targetId: g.hz('p1').enemies[0].id });
  g.advance(S.CAST_TELL_MS);
  assert.equal(g.snap('p1').you.stone, true); // tutorial stone
  assert.equal(g.h.getDirectorSnapshot().director.soloThawUsed, false);
  assert.equal(g.h.getPhase(), 'R1'); // a tutorial stone can never be a loss
  g.advance(S.TUTORIAL_STONE_MS);
  assert.equal(g.snap('p1').you.stone, false);
  // R2 -> R3 on a fresh solo run: the first REAL petrification (R2's cast) spent the thaw, exactly 10000 ms
  const r = r3({ players: ['p1'] });
  const log = r.h.getLog();
  const real = log.find((e) => e.type === 'player-petrified' && !e.tutorial);
  const thaw = log.find((e) => e.type === 'stone-thawed' && e.reason === 'solo-thaw');
  assert.ok(real && thaw);
  assert.equal(thaw.t - real.t, S.SOLO_THAW_MS);
  assert.equal(log.filter((e) => e.type === 'stone-thawed' && e.reason === 'tutorial-expired').length, 1); // the tutorial stone was separate
  // R3: no thaw left, so the next petrification ends the run
  r.untilR3(28000);
  r.cmd('p1', 'strike', { targetId: r.hz('p1').enemies[0].id });
  r.untilR3(30000);
  r.advance(S.CAST_TELL_MS);
  assert.equal(r.h.getPhase(), 'FAILED');
  assert.ok(r.h.getLog().some((e) => e.type === 'failed' && e.outcome === 'SAGE_ALL_TRANSFORMED'));
});

test('SAGE_ALL_TRANSFORMED: every living hero stone with no pending thaw; grace seats, tutorial stone and zero-living never count', () => {
  const duo = () => { const g = makeHarness({ players: ['p1', 'p2'] }); startR1(g); g.park(); return g; };
  let g = duo();
  stoneAt(g, 'p1');
  stoneAt(g, 'p2');
  g.advance(1);
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.ok(g.h.getLog().some((e) => e.type === 'failed' && e.outcome === 'SAGE_ALL_TRANSFORMED'));
  // a non-stone reserved teammate inside the reconnect grace keeps the run alive
  g = duo();
  stoneAt(g, 'p2');
  g.h.setConnected('p1', false, g.getNow());
  g.advance(S.DISCONNECT_GRACE_MS - 1);
  assert.equal(g.h.getPhase(), 'R1');
  // tutorial stones are excluded
  g = duo();
  stoneAt(g, 'p1', { stoneTutorial: true, thawAt: 99999999 });
  stoneAt(g, 'p2', { stoneTutorial: true, thawAt: 99999999 });
  g.advance(1);
  assert.equal(g.h.getPhase(), 'R1');
  // a pending thaw defers the verdict
  g = duo();
  stoneAt(g, 'p1', { thawAt: 99999999 });
  stoneAt(g, 'p2');
  g.advance(1);
  assert.equal(g.h.getPhase(), 'R1');
  // zero living is PARTY_WIPED, never all-stone
  g = duo();
  g.mutate((cp) => { for (const p of cp.players) { p.downed = true; p.hp = 0; p.stone = false; } });
  g.advance(1);
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.ok(g.h.getLog().some((e) => e.type === 'failed' && e.outcome === 'PARTY_WIPED'));
});

test('PARTY_WIPED: all down, with the loss order PARTY_WIPED before everything else', () => {
  const g = makeHarness({ players: ['p1', 'p2', 'p3'] });
  startR1(g);
  g.mutate((cp) => {
    for (const p of cp.players) { p.hp = 10; p.nodeId = 'hall'; }
    for (const e of cp.imps) { e.nodeId = 'hall'; e.nextAtkAt = cp.vt + 100; e.nextMoveAt = cp.vt + 1e7; }
  });
  for (let i = 0; i < 60 && g.h.getPhase() === 'R1'; i += 1) g.advance(500);
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.equal(g.h.getCampaign().failure.reason, 'party-wiped');
  assert.ok(g.h.getLog().some((e) => e.type === 'failed' && e.outcome === 'PARTY_WIPED'));
});

// ----------------------------------------------------------------------------------------------- 7. suppression
function strikers(opts = {}) {
  const g = r3(opts);
  for (const id of g.ids) g.walk(id, 'spine');
  return g;
}
const hitSage = (g, pid) => g.cmd(pid, 'strike', { targetId: 'sage' });

test('Suppression: 50 damage in 5000 ms (three strikes, any actors) suppresses 12000 ms and cancels the pending cast', () => {
  const g = strikers();
  g.untilR3(28000);
  assert.equal(hitSage(g, 'p1').suppressedNow, false); // the noise that makes p1 the beat's target
  g.untilR3(30000);
  assert.ok(g.hz('p3').cast); // a Transformation is announced at the beat
  assert.equal(hitSage(g, 'p2').suppressedNow, false);
  assert.equal(g.snap('p3').sage.suppressed, false);
  const r = hitSage(g, 'p3');
  assert.deepEqual([r.ok, r.suppressedNow, r.damage], [true, true, S.STRIKE_DAMAGE]);
  assert.equal(g.snap('p3').sage.suppressed, true);
  assert.equal(g.snap('p3').sage.suppressedRemainingMs, S.SUPPRESSED_DURATION_MS);
  assert.equal(g.hz('p3').cast, null);
  assert.ok(g.h.getLog().some((e) => e.type === 'sage-cast-cancelled'));
  g.advance(S.CAST_TELL_MS);
  assert.equal(g.snap('p1').you.stone || g.snap('p2').you.stone || g.snap('p3').you.stone, false); // the cast never lands
  g.advance(1000);
  assert.equal(errCode(hitSage(g, 'p1')), 'SAGE_SUPPRESSED');
  const left = g.snap('p3').sage.suppressedRemainingMs;
  g.advance(left - 1);
  assert.equal(g.snap('p3').sage.suppressed, true);
  g.advance(1);
  assert.equal(g.snap('p3').sage.suppressed, false);
  assert.equal(hitSage(g, 'p1').ok, true);
});

test('Suppression window is rolling: strikes 3000 ms apart never total 50 until three land inside 5000 ms', () => {
  const g = strikers({ players: ['p1', 'p2', 'p3'] });
  assert.equal(hitSage(g, 'p1').suppressedNow, false);
  g.advance(3000);
  assert.equal(hitSage(g, 'p1').suppressedNow, false);
  g.advance(3000);
  assert.equal(hitSage(g, 'p1').suppressedNow, false); // 3000 and 6000 only: 40
  g.advance(1000);
  assert.equal(hitSage(g, 'p1').suppressedNow, true); // 3000, 6000, 7000 inside 5000 ms: 60
});

test('Suppression skips the beat (refill and cast) and Dread; both resume after recovery', () => {
  const g = strikers();
  g.walk('p3', 'mouth');
  g.walk('p1', 'hall');
  assert.equal(g.cmd('p1', 'strike', { targetId: g.hz('p1').enemies[0].id }).dead, true);
  g.walk('p1', 'spine');
  assert.equal(g.hz('p1').impCount, 2);
  g.untilR3(28000);
  hitSage(g, 'p1'); g.advance(1); hitSage(g, 'p2'); g.advance(1); hitSage(g, 'p3'); // suppressed from ~28002 to ~40002
  const s0 = g.snap('p3').you.sanity; // the ticks at 5..25 s landed on the mouth before the suppression
  assert.ok(s0 < S.PLAYER_SANITY);
  g.untilR3(39000);
  assert.equal(g.hz('p3').cast, null);
  assert.equal(g.hz('p1').impCount, 2); // the suppressed beat did not refill the missing imp
  assert.equal(g.snap('p3').you.sanity, s0); // no Dread tick landed while suppressed
  assert.ok(g.h.getLog().some((e) => e.type === 'sage-beat-skipped'));
  const before = g.h.getLog().filter((e) => e.type === 'dread-tick').length;
  g.untilR3(45000);
  assert.ok(g.h.getLog().filter((e) => e.type === 'dread-tick').length > before);
  assert.equal(g.snap('p3').you.sanity, s0 - S.DREAD_SANITY); // only the 45 s tick; skipped ticks were never banked
  g.untilR3(59999);
  assert.equal(g.hz('p1').impCount, 2);
  g.advance(1);
  assert.equal(g.hz('p1').impCount, 3);
});

test('Banish still wins while the sage is suppressed, adds its 20 to the ledger once; the vestigial HP never wins', () => {
  const g = banishSetup({ players: ['p1', 'p2', 'p3', 'p4'] });
  g.walk('p4', 'spine');
  for (let i = 0; i < 3; i += 1) { assert.equal(hitSage(g, 'p4').ok, true); g.run(1000, g.all()); }
  assert.equal(g.snap('p4').sage.suppressed, true);
  g.run(2000, g.all());
  assert.equal(banishView(g).creditMs >= 2000, true);
  const f = finishBanish(g);
  assert.deepEqual([f.ok, f.outcome], [true, 'SAGE_BANISHED']);
  assert.equal(g.snap('p4').sage.hp, g.snap('p4').sage.maxHp - 3 * S.STRIKE_DAMAGE - S.STRIKE_DAMAGE);
  assert.equal(g.h.getPhase(), 'COMPLETE');
  // never a win by damage alone: even at 0 HP the phase stays R3
  const h = strikers();
  h.mutate((cp) => { for (const k of Object.keys(cp)) if (cp[k] && cp[k].hp !== undefined && cp[k].maxHp !== undefined) cp[k].hp = 0; });
  assert.equal(h.h.getPhase(), 'R3');
});

// ----------------------------------------------------------------------------------------------- 8. Dread
test('Dread: every 5000 ms in R3, 5 Sanity to living connected heroes within tier hops of the mouth; zero Sanity never downs', () => {
  const g = r3();
  g.walk('p1', 'mouth');
  g.walk('p2', 'spine');
  g.untilR3(4999);
  assert.equal(g.snap('p1').you.sanity, S.PLAYER_SANITY);
  g.untilR3(5000);
  assert.equal(g.snap('p1').you.sanity, S.PLAYER_SANITY - S.DREAD_SANITY); // tier 0 reaches only the mouth
  assert.equal(g.snap('p2').you.sanity, S.PLAYER_SANITY);
  assert.equal(g.snap('p3').you.sanity, S.PLAYER_SANITY);
  // a wrong order raises the tier to 1: the spine is now inside the radius
  g.walk('p3', 'corner-a');
  g.cmd('p3', 'speakFragment', { fragmentIndex: 2 });
  assert.equal(g.h.getLog().filter((e) => e.type === 'FRAGMENT_OUT_OF_ORDER').length, 1);
  assert.equal(g.hz('p3').dreadRadius, 1);
  g.park();
  g.untilR3(10000);
  assert.equal(g.snap('p1').you.sanity, S.PLAYER_SANITY - 2 * S.DREAD_SANITY);
  assert.equal(g.snap('p2').you.sanity, S.PLAYER_SANITY - S.DREAD_SANITY);
  assert.equal(g.snap('p3').you.sanity, S.PLAYER_SANITY);
  // sanity floors at zero without downing anyone
  g.mutate((cp) => { cp.players.find((x) => x.id === 'p1').sanity = 3; });
  g.untilR3(15000);
  assert.deepEqual([g.snap('p1').you.sanity, g.snap('p1').you.downed], [0, false]);
});

// ----------------------------------------------------------------------------------------------- 9. losses
test('ROUND_TIME_UP: 299999 ms is still R1, 300000 ms fails', () => {
  const g = startR1(makeHarness());
  g.park();
  g.advance(S.ROUND_LIMIT_MS - 1);
  assert.equal(g.h.getPhase(), 'R1');
  g.advance(1);
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.ok(g.h.getLog().some((e) => e.type === 'failed' && e.outcome === 'ROUND_TIME_UP'));
});

test('Duo losing a seat fails INSUFFICIENT_ROSTER and is never converted to solo; a PREP expiry rebuilds a fresh lobby', () => {
  const g = startR1(makeHarness({ players: ['p1', 'p2'] }));
  g.park();
  g.h.setConnected('p2', false, g.getNow());
  g.advance(S.DISCONNECT_GRACE_MS - 1);
  assert.equal(g.h.getPhase(), 'R1'); // inside the grace the verdict waits
  g.advance(10);
  g.h.expireSeats(['p2'], g.getNow());
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.ok(g.h.getLog().some((e) => e.type === 'failed' && e.outcome === 'INSUFFICIENT_ROSTER'));
  assert.equal(g.hz('p1').soloHard, false);
  const p = makeHarness();
  toPrep(p);
  p.h.setConnected('p3', false, p.getNow());
  p.advance(S.DISCONNECT_GRACE_MS + 10);
  p.h.expireSeats(['p3'], p.getNow());
  assert.equal(p.h.getPhase(), 'LOBBY');
  assert.equal(p.cmd('p1', 'begin').ok, true);
});

// ----------------------------------------------------------------------------------------------- 10. kit invariants through the engine
test('All-stop: any seat (even stone/downed) stops once; stale generations bounce; host-only resume; channels cancelled; cast and attacks re-telegraphed', () => {
  const g = noisyR3();
  g.untilR3(30000);
  const target = g.hz('p3').cast.targetId;
  g.walk('p3', 'tribute-door');
  const w = g.cmd('p3', 'beginWard');
  g.advance(1000);
  g.mutate((cp) => { cp.players.find((x) => x.id === 'p3').downed = true; });
  const a = g.cmd('p3', 'allStop');
  assert.deepEqual([a.ok, g.h.getStopGeneration()], [true, 1]);
  assert.equal(g.cmd('p3', 'allStop').alreadyStopped, true);
  assert.equal(g.h.getStopGeneration(), 1);
  assert.equal(g.snap('p1').you.hold, null);
  const old = g.h.dispatch('p1', { type: 'move', commandId: 'old-1', stopGeneration: 0, toNodeId: 'hall-fork' }, g.getNow());
  assert.equal(errCode(old), 'STALE_GENERATION');
  assert.equal(errCode(g.cmd('p1', 'move', { toNodeId: 'hall-fork' })), 'STOPPED');
  assert.equal(errCode(g.cmd('p2', 'resume')), 'NOT_HOST');
  g.advance(20000); // frozen: nothing resolves
  assert.equal(g.snap('p1').you.stone, false);
  assert.equal(g.cmd('p1', 'resume').ok, true);
  assert.equal(g.h.getStopGeneration(), 1); // resume never rewinds or bumps it
  assert.equal(w.ok, true);
  const c = g.hz('p1').cast;
  assert.deepEqual([c.targetId, c.resolveInMs], [target, S.CAST_TELL_MS]); // same target, full tell again
});

test('Host pause freezes every clock; commands are refused until the host is back', () => {
  const g = noisyR3();
  g.untilR3(30000);
  g.advance(500);
  const before = hash([g.hz('p3'), g.h.getNow()]);
  g.h.setConnected('p1', false, g.getNow());
  assert.equal(g.h.isHostPaused(), true);
  g.advance(60000);
  assert.equal(errCode(g.cmd('p2', 'move', { toNodeId: 'hall-fork' })), 'HOST_PAUSED');
  g.h.setConnected('p1', true, g.getNow());
  assert.equal(g.h.isHostPaused(), false);
  assert.equal(hash([g.hz('p3'), g.h.getNow()]), before);
});

test('Batch expireSeats is order independent and promotes the host once', () => {
  const build = () => {
    const g = r3({ players: ['p1', 'p2', 'p3', 'p4', 'p5'] });
    g.walk('p2', 'tribute-door');
    g.cmd('p2', 'beginWard');
    g.walk('p3', 'spine');
    g.cmd('p3', 'beginWard');
    for (const id of ['p1', 'p2', 'p3']) g.h.setConnected(id, false, g.getNow());
    g.advance(S.DISCONNECT_GRACE_MS + 10);
    return g;
  };
  const a = build(); a.h.expireSeats(['p1', 'p2', 'p3'], a.getNow());
  const b = build(); b.h.expireSeats(['p3', 'p1', 'p2'], b.getNow());
  assert.equal(hash(a.h.checkpoint()), hash(b.h.checkpoint()));
  assert.equal(a.h.getLog().filter((e) => e.type === 'host-promoted').length, 1);
  assert.equal(a.h.getHost(), 'p4');
  assert.equal(a.h.getPhase(), 'FAILED'); // 2 retained < 3 required -> judged once after the batch
  assert.equal(a.h.getLog().filter((e) => e.type === 'failed').length, 1);
  assert.equal(a.h.getPhase(), b.h.getPhase());
});

test('Replay: a repeated commandId returns the first result without a second effect; ids are scoped per player', () => {
  const g = r3();
  const mk = (id, to) => ({ type: 'move', commandId: id, stopGeneration: 0, toNodeId: to });
  const r1 = g.h.dispatch('p1', mk('same', 'hall-fork'), g.getNow());
  assert.equal(r1.ok, true);
  const r2 = g.h.dispatch('p1', mk('same', 'spine'), g.getNow());
  assert.deepEqual([r2.replayed, g.node('p1')], [true, 'hall-fork']);
  assert.equal(g.h.dispatch('p2', mk('same', 'hall-fork'), g.getNow()).replayed, undefined);
});

test('A huge clock jump is clamped promptly and resolves the same as a catch-up', () => {
  const g = startR1(makeHarness());
  g.park();
  const t = Date.now();
  g.advance(1e12);
  assert.ok(Date.now() - t < 5000);
  assert.ok(g.h.getLog().some((e) => e.type === 'clock-jump-clamped'));
  assert.equal(g.h.getPhase(), 'FAILED');
});

test('Chunked advance equals coarse steps across seeds, legal holds, expiries and attacks', () => {
  for (let seed = 1; seed <= EQUIV_N; seed += 1) {
    let x = seed * 2654435761 >>> 0;
    const rnd = () => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return x / 4294967296; };
    const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3', 'p4'], seed, matchNonce: seed * 17 }));
    if (seed % 2) assert.equal(g.cmd('p1', 'speakFragment', { fragmentIndex: 1 }).accepted, true);
    else speakAll(g, 'p1');
    holdWards(g);
    if (seed % 2 === 0) {
      g.walk('p1', 'mouth');
      assert.equal(g.cmd('p1', 'beginBanish').ok, true);
    }
    g.h.leave('p4');
    g.advance(Math.floor(rnd() * 1200));
    const cp = g.h.checkpoint();
    assert.equal(cp.holds.length, seed % 2 ? 2 : 3);
    const big = S.createSageHaunt({ roomId: 'minotaur-room-a', checkpoint: cp });
    const split = S.createSageHaunt({ roomId: 'minotaur-room-a', checkpoint: cp });
    const expiry = cp.real + (seed % 3 === 0 ? S.DISCONNECT_GRACE_MS : Math.floor(rnd() * 3000));
    let at = cp.real;
    for (const end of [expiry, cp.real + 150000]) {
      big.advanceTo(end);
      while (at < end) {
        at = Math.min(end, at + 1 + Math.floor(rnd() * 4000));
        split.advanceTo(at);
      }
      if (end === expiry) for (const h of [big, split]) assert.equal(h.expireSeat('p4').expired, true);
      assert.equal(hash(split.checkpoint()), hash(big.checkpoint()), `seed ${seed}, clock ${end}`);
    }
  }
});

// ----------------------------------------------------------------------------------------------- 11. privacy
test('Privacy: answers reach only the viewer standing on the fragment node (and the director); spoken ones become public', () => {
  const g = r3();
  const ans = answerOf(g);
  g.walk('p3', 'spine');
  g.walk('p2', 'corner-b');
  const q = (t) => `"${t}"`;
  const mine = g.snap('p1');
  assert.equal(mine.you.fragment.text, ans[0]);
  assert.equal(g.snap('p2').you.fragment.text, ans[2]);
  assert.equal(g.snap('p3').you.fragment, null);
  const other = JSON.stringify(g.snap('p3'));
  for (const t of ans) assert.equal(other.includes(q(t)), false, `leak ${t}`);
  for (const t of ans) {
    assert.equal(JSON.stringify(g.h.getLog()).includes(q(t)), false);
    assert.equal(JSON.stringify(g.h.getRecentLog()).includes(q(t)), false);
  }
  assert.deepEqual(g.h.getDirectorSnapshot().director.name.answer, ans);
  const g2 = r3({ matchNonce: 99 });
  g2.walk('p3', 'spine');
  g2.walk('p2', 'corner-b');
  assert.notDeepEqual(answerOf(g2), ans);
  assert.equal(JSON.stringify(g2.snap('p3')), JSON.stringify(g.snap('p3')));
  assert.equal(JSON.stringify(g2.h.snapshot(null)), JSON.stringify(g.h.snapshot(null)));
  assert.deepEqual(g2.h.getLog(), g.h.getLog());
  g.cmd('p1', 'speakFragment', { fragmentIndex: 1 });
  assert.ok(JSON.stringify(g.snap('p3')).includes(q(ans[0]))); // spoken once: public
});

// ----------------------------------------------------------------------------------------------- 12. determinism
test('Determinism: two engines, same seed, nonce and script, end identical (state, snapshots, log)', () => {
  const run = () => {
    const g = banishSetup({ seed: 7, matchNonce: 5 });
    g.run(3000, g.all());
    finishBanish(g);
    return g;
  };
  const a = run();
  const b = run();
  assert.equal(hash(a.h.checkpoint()), hash(b.h.checkpoint()));
  assert.equal(JSON.stringify(a.h.getLog()), JSON.stringify(b.h.getLog()));
  for (const id of a.ids) assert.equal(JSON.stringify(a.snap(id)), JSON.stringify(b.snap(id)));
});

// ----------------------------------------------------------------------------------------------- 13. overseer kit-hardening
test('Overseer #1: a stale-generation or lapsed-lease hold is never confirmed; it is cancelled', () => {
  const g = r3();
  g.walk('p1', 'tribute-door');
  const w = g.cmd('p1', 'beginWard');
  g.mutate((cp) => { cp.holds[0].stopGeneration = cp.stopGeneration + 5; });
  assert.ok(['STALE_GENERATION', 'NO_ACTIVE_HOLD'].includes(errCode(g.cmd('p1', 'finishWard', { channelId: w.channelId }))));
  assert.equal(g.snap('p1').you.hold, null);
  assert.equal(g.hz('p3').wards.door.state, 'open');
  const g2 = r3();
  g2.walk('p1', 'tribute-door');
  const w2 = g2.cmd('p1', 'beginWard');
  g2.mutate((cp) => { cp.holds[0].leaseExpiresAt = cp.vt - 1; });
  assert.ok(['NO_ACTIVE_HOLD', 'LEASE_EXPIRED'].includes(errCode(g2.cmd('p1', 'finishWard', { channelId: w2.channelId }))));
  assert.equal(g2.snap('p1').you.hold, null);
});

test('Overseer #4: every hold or revive start while channelling is ALREADY_CHANNELLING', () => {
  const g = r3();
  g.walk('p1', 'tribute-door');
  g.walk('p2', 'tribute-door');
  g.mutate((cp) => { cp.players.find((x) => x.id === 'p2').downed = true; cp.players.find((x) => x.id === 'p2').hp = 0; });
  const ward = g.cmd('p1', 'beginWard');
  assert.equal(ward.ok, true);
  for (const [t, f] of [['beginWard', {}], ['beginBanish', {}], ['blessStone', { targetId: 'p3' }], ['revive', { targetId: 'p2' }]]) {
    assert.equal(errCode(g.cmd('p1', t, f)), 'ALREADY_CHANNELLING', t);
  }
  assert.equal(g.cmd('p1', 'cancel', { channelId: ward.channelId }).cancelled, true);
  { const rr = g.cmd('p1', 'revive', { targetId: 'p2' }); assert.equal(rr.ok, true, JSON.stringify(rr)); }
  for (const [t, f] of [['beginWard', {}], ['blessStone', { targetId: 'p3' }], ['revive', { targetId: 'p2' }]]) {
    assert.equal(errCode(g.cmd('p1', t, f)), 'ALREADY_CHANNELLING', `${t} while reviving`);
  }
});

test('Overseer #8: a checkpoint is a deep clone; later play never mutates it, and restoring it reproduces that moment', () => {
  const g = r3();
  g.walk('p1', 'tribute-door');
  g.cmd('p1', 'beginWard');
  const cp = g.h.checkpoint();
  const frozen = JSON.stringify(cp);
  g.advance(800);
  g.cmd('p2', 'move', { toNodeId: 'hall-fork' });
  g.cmd('p3', 'speakFragment', { fragmentIndex: 1 });
  g.h.checkpoint(); // taking more checkpoints never disturbs the earlier one either
  assert.equal(JSON.stringify(cp), frozen);
  const h = S.createSageHaunt({ roomId: 'minotaur-room-a', checkpoint: cp });
  assert.equal(JSON.stringify(h.checkpoint()), frozen);
  const first = h.getSnapshot('p1');
  h.advanceTo(cp.real + 600);
  assert.equal(JSON.stringify(cp), frozen);
  assert.notEqual(JSON.stringify(h.getSnapshot('p1')), JSON.stringify(first));
});

test('Transformed Ward holder: the Ward drops and the Banish credit pauses; a same-node cure plus a new hold resumes and wins (no solo carry)', () => {
  const g = r3({ players: ['p1', 'p2', 'p3', 'p4'] });
  speakAll(g, 'p1');
  g.walk('p1', 'mouth');
  g.untilR3(29998);
  g.walk('p3', 'spine');
  const mirror = g.cmd('p3', 'beginWard');
  g.advance(1);
  g.walk('p2', 'tribute-door');
  const door = g.cmd('p2', 'beginWard'); // most recent noise when the 30 s cast chooses
  g.wards = [{ pid: 'p2', id: door.channelId }, { pid: 'p3', id: mirror.channelId }];
  g.run(1, g.wards);
  assert.equal(g.hz('p4').cast.targetId, 'p2');
  g.run(300, g.wards);
  const b0 = g.cmd('p1', 'beginBanish');
  assert.equal(b0.ok, true);
  g.banisher = { pid: 'p1', id: b0.channelId };
  g.all = () => [...g.wards, g.banisher];
  g.run(1199, g.all());
  assert.equal(banishView(g).creditMs, 1199);
  g.advance(1);
  assert.equal(g.snap('p2').you.stone, true);
  assert.equal(g.hz('p4').wards.door.state, 'open');
  const paused = banishView(g);
  assert.equal(paused.paused, true);
  const frozen = paused.creditMs;
  assert.equal(frozen, 1200);
  const keep = [g.banisher, g.wards[1]];
  g.walk('p4', 'tribute-door');
  const b = g.cmd('p4', 'blessStone', { targetId: 'p2' });
  assert.equal(b.ok, true, JSON.stringify(b));
  const holders = [...keep, { pid: 'p4', id: b.channelId }];
  g.run(S.BLESS_DURATION_MS, holders);
  assert.equal(banishView(g).creditMs, frozen); // paused: nothing credited meanwhile
  assert.equal(g.cmd('p4', 'finishBlessStone', { channelId: b.channelId }).ok, true);
  assert.equal(g.snap('p2').you.stone, false);
  assert.equal(errCode(finishBanish(g)), 'RITUAL_BLOCKED'); // still short and paused
  const w = g.cmd('p2', 'beginWard');
  assert.equal(w.ok, true);
  const all = [...keep, { pid: 'p2', id: w.channelId }];
  g.run(799, all);
  assert.equal(errCode(finishBanish(g)), 'RITUAL_BLOCKED');
  g.run(1, all);
  assert.equal(banishView(g).creditMs, 2000);
  const f = finishBanish(g);
  assert.deepEqual([f.ok, f.outcome], [true, 'SAGE_BANISHED']);
});

test('Suppression window boundary: a strike exactly 5000 ms old has left the window', () => {
  const g = strikers();
  assert.equal(hitSage(g, 'p1').suppressedNow, false);
  g.advance(2500);
  assert.equal(hitSage(g, 'p2').suppressedNow, false);
  g.advance(2500);
  assert.equal(hitSage(g, 'p3').suppressedNow, false); // the first hit is exactly 5000 ms old: 40, not 60
  g.advance(1);
  assert.equal(hitSage(g, 'p1').suppressedNow, true); // 2500, 5000 and now: inside the window
});

for (const size of [1, 2, 3, 4]) {
  test(`Full game: ${size} seat(s) win from the lobby with moving imps, normal casts and only player commands`, () => {
    const g = startR1(makeHarness({ players: ['p1', 'p2', 'p3', 'p4'].slice(0, size) }));
    function slay() {
      const imp = g.hz().enemies[0];
      g.walk('p1', imp.nodeId);
      assert.equal(g.cmd('p1', 'strike', { targetId: imp.id }).dead, true);
    }
    slay();
    g.advance(S.STRIKE_COOLDOWN_MS);
    slay();
    g.advance(S.CAST_TELL_MS - S.STRIKE_COOLDOWN_MS);
    assert.equal(g.snap('p1').you.stone, true);
    g.advance(S.TUTORIAL_STONE_MS);
    slay();
    assert.equal(g.h.phase(), 'BREATHER_1');
    assert.equal(g.cmd('p1', 'skipBreather').phase, 'R2');
    slay();
    g.advance(S.STRIKE_COOLDOWN_MS);
    slay();
    assert.equal(g.hz().wave.index, 2);
    g.advance(S.CAST_TELL_MS);
    assert.equal(g.snap('p1').you.stone, true);
    if (size === 1) g.advance(S.SOLO_THAW_MS);
    else {
      g.walk('p2', g.node('p1'));
      const bless = g.cmd('p2', 'blessStone', { targetId: 'p1' });
      assert.equal(bless.ok, true);
      holdRun(g, 'p2', bless.channelId, S.BLESS_DURATION_MS);
      assert.equal(g.cmd('p2', 'finishBlessStone', { channelId: bless.channelId }).completed, true);
    }
    assert.equal(g.snap('p1').you.stone, false);
    slay();
    g.advance(S.STRIKE_COOLDOWN_MS);
    slay();
    const placements = size === 1 ? ['tribute-door', 'spine'] : size === 2 ? ['tribute-door'] : [];
    for (const node of placements) {
      assert.equal(g.h.phase(), 'R2');
      g.walk('p1', node);
      const w = g.cmd('p1', 'placeWard');
      assert.equal(w.ok, true);
      holdRun(g, 'p1', w.channelId, S.PLACE_DURATION_MS);
      assert.equal(g.cmd('p1', 'finishPlaceWard', { channelId: w.channelId }).completed, true);
    }
    assert.equal(g.h.phase(), 'BREATHER_2');
    assert.deepEqual(g.hz().placements.placed, placements);
    assert.equal(g.cmd('p1', 'skipBreather').phase, 'R3');
    speakAll(g, 'p1');
    const holders = [];
    for (const [pid, node] of [['p2', 'spine'], ['p3', 'tribute-door']]) {
      if (!g.ids.includes(pid)) continue;
      g.walk(pid, node);
      const ward = g.cmd(pid, 'beginWard');
      assert.equal(ward.ok, true);
      holders.push({ pid, id: ward.channelId });
    }
    g.walk('p1', 'mouth');
    const banish = g.cmd('p1', 'beginBanish');
    assert.equal(banish.ok, true);
    holders.push({ pid: 'p1', id: banish.channelId });
    g.run(S.BANISH_DURATION_MS, holders);
    assert.equal(g.cmd('p1', 'finishBanish', { channelId: banish.channelId }).outcome, 'SAGE_BANISHED');
    assert.equal(g.h.phase(), 'COMPLETE');
    assert.equal(errCode(g.cmd('p1', 'allStop')), 'HAUNT_OVER');
    assert.equal(g.h.phase(), 'COMPLETE');
    assert.equal(g.h.getLog().filter((e) => e.type === 'complete').length, 1);
  });
}

test('A PREP move, a clear and both timed and skipped breathers preserve real-world positions', () => {
  const g = toPrep(makeHarness());
  g.walk('p3', 'corner-b');
  assert.equal(g.cmd('p1', 'start').ok, true);
  assert.equal(g.node('p3'), 'corner-b');
  driveRound(g, 'BREATHER_1');
  assert.equal(g.node('p3'), 'corner-b');
  g.walk('p3', 'mouth');
  g.advance(S.BREATHER_MS);
  assert.equal(g.h.phase(), 'R2');
  assert.equal(g.node('p3'), 'mouth');
  driveRound(g, 'BREATHER_2');
  assert.equal(g.node('p3'), 'mouth');
  g.walk('p3', 'spine');
  assert.equal(g.cmd('p1', 'skipBreather').phase, 'R3');
  assert.equal(g.node('p3'), 'spine');
});

test('R2 settles on expiry of the last stone or pending cast target, before any further tick', () => {
  for (const petrified of [true, false]) {
    const g = startR1(makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] }));
    driveRound(g, 'BREATHER_1');
    assert.equal(g.cmd('p1', 'skipBreather').phase, 'R2');
    g.park();
    const kill = (pid) => assert.equal(g.cmd(pid, 'strike', { targetId: g.hz().enemies[0].id }).dead, true);
    kill('p1');
    g.advance(1);
    kill('p4');
    assert.equal(g.hz().cast.targetId, 'p4');
    g.park();
    kill('p2');
    kill('p3');
    assert.equal(g.hz().impCount, 0);
    if (petrified) g.advance(S.CAST_TELL_MS);
    assert.equal(g.snap('p4').you.stone, petrified);
    g.h.leave('p4', g.getNow());
    assert.equal(g.h.phase(), 'R2');
    const vt = g.h.getNow();
    assert.equal(g.h.expireSeat('p4', g.getNow()).expired, true);
    assert.equal(g.h.phase(), 'BREATHER_2');
    assert.equal(g.h.getLog().at(-1).t, vt);
    const cp = g.h.checkpoint();
    const advance = (parts) => {
      const h = S.createSageHaunt({ roomId: 'minotaur-room-a', checkpoint: cp });
      let now = cp.real;
      for (const part of parts) h.advanceTo(now += part);
      return h.checkpoint();
    };
    const one = advance([46000]);
    assert.equal(one.camp.phase, 'R3');
    assert.deepEqual(one, advance([1, 45999]));
    assert.deepEqual(advance([240000]), advance([1, 44999, 195000]));
  }
});

test('The final batch judges too few retained seats before crediting a cleared round', () => {
  const g = startR1(makeHarness());
  g.park();
  for (const pid of g.ids) assert.equal(g.cmd(pid, 'strike', { targetId: g.hz().enemies[0].id }).dead, true);
  g.h.leave('p1');
  assert.equal(g.h.expireSeat('p1').promotedHost, 'p2');
  assert.equal(g.h.phase(), 'FAILED');
  assert.equal(g.snap('p2').sage.outcome, 'INSUFFICIENT_ROSTER');
  assert.equal(g.h.getLog().some((e) => e.type === 'round-cleared'), false);
  assert.equal(errCode(g.cmd('p2', 'allStop')), 'HAUNT_OVER');
});

test('Naming rejects missing IDs, late practice, expired owners and old retries without changing the new attempt', () => {
  const g = duoR2();
  const practice = g.hz().name.attemptId;
  assert.equal(practice, 'name-r2-a1');
  driveRound(g, 'BREATHER_2');
  g.cmd('p1', 'skipBreather');
  g.park();
  assert.equal(g.hz().name.attemptId, 'name-r3-a1');
  const first = g.hz().name.attemptId;
  for (const attemptId of [undefined, null, 1, '']) {
    assert.equal(errCode(g.cmd('p1', 'speakFragment', { fragmentIndex: 1, attemptId })), 'INVALID_COMMAND');
  }
  assert.equal(errCode(g.cmd('p1', 'submitFragment', { fragmentIndex: 1, attemptId: practice })), 'STALE_ATTEMPT');
  assert.deepEqual(g.hz().name.revealed, [null, null, null]);
  assert.equal(g.hz().name.namerId, null);
  assert.equal(g.cmd('p1', 'speakFragment', { fragmentIndex: 1, attemptId: first }).accepted, true);
  g.walk('p1', 'corner-a');
  g.advance(S.NAMER_IDLE_MS);
  const second = g.hz().name.attemptId;
  assert.notEqual(second, first);
  const before = JSON.stringify([g.h.snapshot(null), g.h.getLog()]);
  assert.equal(errCode(g.cmd('p1', 'speakFragment', { fragmentIndex: 2, attemptId: first })), 'STALE_ATTEMPT');
  assert.equal(JSON.stringify([g.h.snapshot(null), g.h.getLog()]), before);
  const fields = { fragmentIndex: 2, attemptId: second, commandId: 'delayed-wrong-tap' };
  assert.equal(g.cmd('p1', 'submitFragment', fields).outOfOrder, true);
  const third = g.hz().name.attemptId;
  assert.notEqual(third, second);
  assert.equal(g.hz().tier, 1);
  for (let i = 0; i < 501; i += 1) {
    g.advance(20);
    assert.equal(g.cmd('p1', 'reportMotion', { isStill: false }).ok, true);
  }
  const count = g.hz().impCount;
  assert.equal(g.cmd('p1', 'submitFragment', fields).replayed, true);
  assert.equal(errCode(g.cmd('p1', 'speakFragment', { fragmentIndex: 2, attemptId: second })), 'STALE_ATTEMPT');
  assert.equal(g.hz().impCount, count);
  assert.equal(g.hz().tier, 1);
  assert.equal(g.hz().name.attemptId, third);
  assert.equal(g.h.getLog().filter((e) => e.type === 'FRAGMENT_OUT_OF_ORDER').length, 1);
  assert.equal(g.cmd('p2', 'speakFragment', { fragmentIndex: 1, attemptId: third }).accepted, true);
});

test('A resolved fragment remains consumed for the attempt after general replay eviction and restore', () => {
  const g = r3();
  const fragment = { commandId: 'fragment-first', fragmentIndex: 1, attemptId: g.hz().name.attemptId };
  assert.equal(g.cmd('p1', 'speakFragment', fragment).accepted, true);
  for (let i = 0; i < 501; i += 1) assert.equal(g.cmd('p1', 'cancel').ok, true);
  const cp = g.h.checkpoint();
  assert.equal(cp.seen.some(([key]) => key.includes('fragment-first')), false);
  g.h.restore(cp);
  assert.equal(errCode(g.cmd('p1', 'speakFragment', fragment)), 'RITUAL_BLOCKED');
  assert.equal(g.hz().name.progress, 1);
  assert.equal(g.h.getLog().filter((e) => e.type === 'FRAGMENT_SPOKEN').length, 1);
  g.h.setTrackingState('p1', 'lost');
  g.h.setTrackingState('p1', 'tracking');
  assert.notEqual(g.hz().name.attemptId, fragment.attemptId);
  assert.equal(g.cmd('p1', 'speakFragment', fragment).replayed, true); // previous rejection is cached
  assert.equal(errCode(g.cmd('p1', 'speakFragment', { ...fragment, commandId: 'late-retry' })), 'STALE_ATTEMPT');
  assert.equal(g.hz().name.namerId, null);
});

test('A host downed during R1 keeps their revive through a repeated host drop and a long pause', () => {
  const g = startR1(makeHarness());
  g.park();
  g.mutate((cp) => Object.assign(cp.players[0], { downed: true, hp: 0, sanity: 12 }));
  assert.equal(g.cmd('p2', 'revive', { targetId: 'p1' }).ok, true);
  assert.equal(g.cmd('p3', 'revive', { targetId: 'p1' }).ok, true); // revives are concurrent: a second reviver may join
  assert.equal(g.cmd('p3', 'cancelRevive').ok, true);
  g.advance(1000);
  g.h.leave('p1');
  g.h.leave('p1');
  g.advance(90000);
  assert.equal(g.hz('p2').revives[0].remainingMs, 2000);
  g.h.setConnected('p1', true);
  g.advance(1999);
  assert.equal(g.snap('p1').you.downed, true);
  g.advance(1);
  const revived = g.snap('p1').you;
  assert.deepEqual([revived.downed, revived.hp, revived.sanity], [false, 50, 0]);
  assert.equal(g.hz().revives.length, 0);
  assert.equal(g.h.getLog().filter((e) => e.type === 'revived').length, 1);
  assert.equal(g.h.getLog().some((e) => e.type === 'revive-cancelled' && e.reviverId === 'p2'), false);
});

test('Sidestep evades all imminent imp hits in the final 500 ms and does not grant persistent immunity', () => {
  for (const dodge of [false, true]) {
    const g = startR1(makeHarness({ players: ['p1'] }));
    g.walk('p1', 'corner-a');
    g.advance(S.IMP_ATTACK_EVERY_MS + S.IMP_TELL_MS - S.SIDESTEP_WINDOW_MS - 1);
    const incoming = g.hz().attacks.length;
    assert.ok(incoming >= 2);
    assert.equal(errCode(g.cmd('p1', 'sidestep')), 'TOO_EARLY');
    g.advance(1);
    if (dodge) {
      assert.equal(g.cmd('p1', 'sidestep').evaded, incoming);
      assert.equal(g.hz().attacks.length, 0);
      assert.equal(errCode(g.cmd('p1', 'sidestep')), 'NO_CHARGE');
    }
    g.advance(S.SIDESTEP_WINDOW_MS);
    assert.equal(g.snap('p1').you.hp, S.PLAYER_HP - (dodge ? 0 : incoming * S.IMP_DAMAGE));
    g.advance(S.IMP_ATTACK_EVERY_MS);
    assert.ok(g.snap('p1').you.hp < S.PLAYER_HP);
  }
});

test('Repeated stop and resume cannot overwrite an outstanding Transformation on the next beat', () => {
  const g = noisyR3();
  g.untilR3(30000);
  const first = g.hz().cast;
  assert.equal(first.targetId, 'p2');
  g.park();
  for (let i = 0; i < 21; i += 1) {
    g.advance(1400);
    assert.equal(g.cmd('p2', 'allStop').ok, true);
    assert.equal(g.cmd('p1', 'resume').ok, true);
    assert.deepEqual(g.hz().cast, first);
  }
  assert.equal(g.cmd('p1', 'strike', { targetId: g.hz().enemies[0].id }).dead, true);
  g.untilR3(60000);
  assert.deepEqual(g.hz().cast, { ...first, resolveInMs: 900 });
  assert.equal(g.h.getLog().filter((e) => e.type === 'SAGE_CAST' && e.phase === 'R3').length, 1);
  g.advance(899);
  assert.equal(g.snap('p2').you.stone, false);
  g.advance(1);
  assert.equal(g.snap('p2').you.stone, true);
  assert.equal(g.snap('p1').you.stone, false);
});

test('Restore removes stale Ward dependencies before either Banish or an acknowledgement can use them', () => {
  for (const stale of ['lease', 'generation']) {
    const g = banishSetup();
    g.run(2000, g.all());
    const cp = g.h.checkpoint();
    const ward = cp.holds.find((ch) => ch.playerId === 'p2');
    if (stale === 'lease') ward.leaseExpiresAt = cp.vt;
    else ward.stopGeneration += 1;
    g.h.restore(cp);
    assert.equal(g.hz().wards.door.state, 'open');
    assert.equal(banishView(g).paused, true);
    assert.equal(errCode(finishBanish(g)), 'RITUAL_BLOCKED');
    assert.equal(errCode(g.cmd('p2', 'holdAck', { channelId: ward.id })), 'NO_ACTIVE_HOLD');
    assert.equal(g.h.phase(), 'R3');
    assert.equal(g.cmd('p2', 'beginWard').ok, true);
    assert.equal(finishBanish(g).outcome, 'SAGE_BANISHED');
  }
});

test('Rebasing a saved game discards downtime and preserves every active lease and credited millisecond', () => {
  const g = banishSetup();
  g.run(1200, g.all());
  const cp = g.h.checkpoint();
  const resumedAt = cp.real + 3600000;
  const restored = S.createSageHaunt({ roomId: 'minotaur-room-a', checkpoint: cp, startAt: resumedAt });
  g.h.restore(cp, resumedAt);
  g.setNow(resumedAt);
  assert.deepEqual(restored.checkpoint(), g.h.checkpoint());
  g.advance(0);
  assert.equal(g.h.getNow(), cp.vt);
  assert.equal(banishView(g).creditMs, 1200);
  assert.deepEqual(g.h.checkpoint().holds, cp.holds);
  g.run(800, g.all());
  assert.equal(finishBanish(g).outcome, 'SAGE_BANISHED');
});

test('A tracking blink or a frozen non-host interruption drops the Ward even if the player is back on thaw', () => {
  for (const kind of ['tracking', 'connection']) {
    const g = banishSetup();
    g.run(1000, g.all());
    if (kind === 'tracking') {
      g.h.setTrackingState('p2', 'lost');
      g.h.setTrackingState('p2', 'tracking');
    } else {
      g.h.leave('p1');
      g.h.leave('p2');
      g.h.setConnected('p2', true);
      g.h.setConnected('p1', true);
    }
    assert.equal(g.hz().wards.door.state, 'open');
    assert.equal(g.hz().wards.mirror.state, 'held');
    g.run(2000, [g.wards[1], g.banisher]);
    assert.equal(banishView(g).creditMs, 1000);
    assert.equal(errCode(finishBanish(g)), 'RITUAL_BLOCKED');
    assert.equal(errCode(g.cmd('p2', 'holdAck', { channelId: g.wards[0].id })), 'NO_ACTIVE_HOLD');
  }
});

test('Privacy: an observer, host, promoted host and reconnect see identical full payloads under different private state', () => {
  const make = (matchNonce, hp, sanity) => {
    const g = r3({ matchNonce, players: ['p1', 'p2', 'p3', 'p4'] });
    for (const id of ['p1', 'p2', 'p3']) g.walk(id, 'spine');
    g.mutate((cp) => Object.assign(cp.players.find((p) => p.id === 'p4'), { hp, sanity }));
    return g;
  };
  const a = make(11, 70, 23);
  const b = make(99, 99, 87);
  assert.notDeepEqual(answerOf(a), answerOf(b));
  assert.notEqual(a.snap('p4').you.hp, b.snap('p4').you.hp);
  assert.notEqual(a.snap('p4').you.sanity, b.snap('p4').you.sanity);
  for (const g of [a, b]) {
    assert.equal(g.snap('p4').you.fragment.text, answerOf(g)[0]);
    for (const player of g.h.snapshot(null).players) {
      assert.deepEqual(Object.keys(player).sort(), ['connected', 'downed', 'id', 'name', 'nodeId', 'roles', 'stone']);
    }
  }
  function compare() {
    for (const id of [null, 'spectator', 'p1', 'p2', 'p3']) {
      assert.equal(a.h.snapshot(id).you?.fragment ?? null, null);
      assert.equal(JSON.stringify(a.h.snapshot(id)), JSON.stringify(b.h.snapshot(id)), `viewer ${id}`);
    }
    assert.equal(JSON.stringify(a.h.getLog()), JSON.stringify(b.h.getLog()));
    assert.equal(JSON.stringify(a.h.getRecentLog(8)), JSON.stringify(b.h.getRecentLog(8)));
  }
  compare();
  for (const g of [a, b]) {
    g.h.leave('p3');
    g.advance(123);
    g.h.setConnected('p3', true);
    g.h.leave('p1');
    assert.equal(g.h.expireSeat('p1').promotedHost, 'p2');
    g.h.restore(g.h.checkpoint());
  }
  compare();
  const wrongNode = (g) => g.cmd('p2', 'speakFragment', { fragmentIndex: 1 });
  assert.deepEqual(wrongNode(a), wrongNode(b));
  compare();
});

test('Privacy: future cast targets diverge only at the public tell for otherwise identical runs', () => {
  const choices = new Set();
  let common;
  for (let nonce = 1; nonce <= 24 && choices.size < 2; nonce += 1) {
    const g = r3({ matchNonce: nonce });
    g.walk('p3', 'spine');
    g.untilR3(28000);
    for (const pid of ['p1', 'p2']) assert.equal(g.cmd(pid, 'strike', { targetId: g.hz().enemies[0].id }).ok, true);
    g.untilR3(29999);
    const projections = JSON.stringify([g.h.snapshot(null), g.h.snapshot('p3'), g.h.getLog(), g.h.getRecentLog()]);
    assert.equal(g.hz().cast, null);
    if (common === undefined) common = projections;
    else assert.equal(projections, common);
    g.advance(1);
    choices.add(g.hz().cast.targetId);
  }
  assert.deepEqual([...choices].sort(), ['p1', 'p2']);
});

// Review regressions: only the sender sees command identifiers and private item results.
test('Sage review: a pickup probe cannot distinguish another bag from a remote node or unknown item', () => {
  function probe(itemId, carried) {
    const g = toPrep(makeHarness());
    g.walk('p2', 'corner-b');
    if (carried) assert.equal(g.cmd('p1', 'pickupItem', { itemId: 'off-01' }).ok, true);
    const before = g.snap('p2');
    const result = g.cmd('p2', 'pickupItem', { commandId: 'same-probe', itemId });
    assert.deepEqual(g.snap('p2'), before);
    assert.equal(errCode(result), 'ITEM_UNAVAILABLE');
    return result;
  }
  const remote = probe('off-01', false);
  assert.deepEqual(probe('off-01', true), remote);
  assert.deepEqual(probe('unknown', false), remote);
  assert.doesNotMatch(JSON.stringify(remote), /off-01|CARRIED|STAGED|hall|p1/);
});

test('Sage review: a sender gets its commandId on success, rejection, envelope failure and replay only', () => {
  const g = toPrep(makeHarness());
  const command = { commandId: 'sender-only-pickup', itemId: 'off-01', type: 'pickupItem', stopGeneration: 0 };
  const picked = g.h.command('p1', command, g.getNow());
  assert.equal(picked.ok, true);
  assert.equal(picked.commandId, command.commandId);
  assert.deepEqual(g.h.dispatch('p1', command), { ...picked, replayed: true });
  const denied = g.h.command('p2', command);
  assert.equal(denied.ok, false);
  assert.equal(denied.commandId, command.commandId);
  assert.deepEqual(g.h.dispatch('p2', command), { ...denied, replayed: true });
  const stale = g.cmd('p1', 'move', { commandId: 'sender-only-stale', stopGeneration: -1 });
  assert.equal(errCode(stale), 'STALE_GENERATION');
  assert.equal(stale.commandId, 'sender-only-stale');
  assert.doesNotMatch(JSON.stringify([g.snap('p1'), g.snap('p2'), g.h.snapshot(null), g.h.getLog()]), /sender-only-|commandId/);
});

for (const verb of ['speakFragment', 'submitFragment']) {
  test(`Sage review: ${verb} owns one role until completion, without blocking another hero's Ward`, () => {
    const g = r3();
    g.walk('p1', 'hall');
    assert.equal(g.cmd('p1', verb, { fragmentIndex: 1 }).accepted, true);
    const name = nameView(g);
    for (const pid of g.ids) g.walk(pid, 'tribute-door');
    assert.equal(errCode(g.cmd('p1', 'beginWard')), 'ALREADY_CHANNELLING');
    assert.equal(g.hz().wards.door.state, 'open');
    assert.deepEqual(g.snap('p2').players.find((p) => p.id === 'p1').roles, ['namer']);
    assert.equal(g.cmd('p2', 'beginWard').ok, true);
    assert.equal(errCode(g.cmd('p2', verb, { fragmentIndex: 2 })), 'ALREADY_CHANNELLING');
    assert.deepEqual(nameView(g), name);
    for (const fragmentIndex of [2, 3]) {
      g.walk('p1', S.FRAGMENT_NODES[fragmentIndex - 1]);
      assert.equal(g.cmd('p1', verb, { fragmentIndex }).accepted, true);
    }
    g.walk('p1', 'spine');
    assert.equal(g.cmd('p1', 'beginWard').ok, true);
    assert.deepEqual(g.snap('p2').players.find((p) => p.id === 'p1').roles, ['ward-mirror']);
  });
}

test('Sage review: restoring a legacy Namer with a Ward drops the conflicting hold and preserves the attempt', () => {
  const g = r3();
  g.walk('p1', 'hall');
  assert.equal(g.cmd('p1', 'speakFragment', { fragmentIndex: 1 }).accepted, true);
  const name = g.h.checkpoint().name;
  g.walk('p1', 'tribute-door');
  g.advance(S.NAMER_IDLE_MS);
  const ward = g.cmd('p1', 'beginWard');
  assert.ok(ward.channelId);
  g.mutate((cp) => { cp.name = { ...name, namerLastAt: cp.vt }; });
  assert.equal(nameView(g).namerId, 'p1');
  assert.equal(g.hz().wards.door.state, 'open');
  assert.equal(errCode(g.cmd('p1', 'holdAck', { channelId: ward.channelId })), 'NO_ACTIVE_HOLD');
  g.walk('p1', 'corner-a');
  assert.equal(g.cmd('p1', 'submitFragment', { fragmentIndex: 2 }).progress, 2);
});

test('Sage review: practice placement and rescues cannot overlap a live Namer, inactivity releases the role', () => {
  const g = duoR2();
  g.walk('p1', 'hall');
  assert.equal(g.cmd('p1', 'submitFragment', { fragmentIndex: 1 }).progress, 1);
  g.walk('p1', 'tribute-door');
  assert.equal(errCode(g.cmd('p1', 'placeWard')), 'ALREADY_CHANNELLING');
  g.advance(S.NAMER_IDLE_MS);
  assert.equal(g.cmd('p1', 'placeWard').ok, true);

  const r = r3();
  for (const pid of r.ids) r.walk(pid, 'hall');
  assert.equal(r.cmd('p1', 'speakFragment', { fragmentIndex: 1 }).accepted, true);
  stoneAt(r, 'p2');
  r.mutate((cp) => Object.assign(cp.players.find((p) => p.id === 'p3'), { downed: true, hp: 0 }));
  assert.equal(errCode(r.cmd('p1', 'blessStone', { targetId: 'p2' })), 'ALREADY_CHANNELLING');
  assert.equal(errCode(r.cmd('p1', 'revive', { targetId: 'p3' })), 'ALREADY_CHANNELLING');
  assert.equal(r.snap('p1').you.hold, null);
  assert.deepEqual(r.hz().revives, []);
  assert.equal(nameView(r).namerId, 'p1');
});

test('Sage review: Ward acknowledgements and releases need the exact current channel', () => {
  const g = r3();
  const [a, b] = holdWards(g);
  const before = g.snap(a.pid).you.hold;
  g.advance(500);
  for (const verb of ['holdAck', 'cancel', 'finishWard']) {
    assert.equal(errCode(g.cmd(a.pid, verb, { holdId: a.id })), 'INVALID_COMMAND');
    assert.equal(errCode(g.cmd(a.pid, verb, { channelId: b.id })), 'STALE_CHANNEL');
    assert.equal(g.snap(a.pid).you.hold.leaseExpiresAt, before.leaseExpiresAt);
  }
  assert.equal(g.cmd(a.pid, 'finishWard', { channelId: a.id }).released, true);
  const next = g.cmd(a.pid, 'beginWard');
  assert.notEqual(next.channelId, a.id);
  for (const verb of ['holdAck', 'cancel', 'finishWard']) {
    assert.equal(errCode(g.cmd(a.pid, verb, { channelId: a.id })), 'STALE_CHANNEL');
  }
  assert.equal(g.snap(a.pid).you.hold.id, next.channelId);
  assert.equal(g.snap(b.pid).you.hold.id, b.id);
});

test('Sage review: a replayed Ward heartbeat never renews its lease after a checkpoint', () => {
  const g = r3();
  g.walk('p2', 'tribute-door');
  const { channelId } = g.cmd('p2', 'beginWard');
  const packet = { commandId: 'one-heartbeat', channelId };
  g.advance(500);
  const first = g.cmd('p2', 'holdAck', packet);
  assert.equal(first.leaseExpiresAt, g.h.getNow() + 1500);
  g.h.restore(JSON.stringify(g.h.checkpoint()));
  g.advance(1000);
  g.cmd('p2', 'holdAck', packet);
  g.advance(500);
  assert.equal(g.hz().wards.door.state, 'open');
  assert.equal(g.snap('p2').you.hold, null);
});

test('Sage review: replaying a single motion sample every 500 ms cannot silence the 27000 ms strike', () => {
  const g = r3();
  g.walk('p1', 'mouth');
  g.untilR3(27000);
  assert.equal(hitSage(g, 'p1').ok, true);
  for (let i = 0; i < 6; i += 1) {
    g.cmd('p1', 'reportMotion', { commandId: 'one-pose', isStill: true });
    g.advance(500);
  }
  assert.equal(g.h.getNow() - g.t0, 30000);
  assert.equal(g.hz().cast?.targetId, 'p1');
  assert.equal(g.h.getLog().some((e) => e.phase === 'R3' && e.type === 'sage-cast-skipped'), false);
});

test('Sage review: old motion after a full reply cache and a restore cannot manufacture silence', () => {
  const g = r3();
  g.walk('p1', 'mouth');
  for (let i = 0; i < 505; i++) {
    assert.equal(g.cmd('p1', 'reportMotion', { commandId: 'retired-' + i, isStill: true }).ok, true);
  }
  g.untilR3(27000);
  assert.equal(hitSage(g, 'p1').ok, true);
  g.h.restore(JSON.parse(JSON.stringify(g.h.checkpoint())));
  for (let i = 0; i < 5; i++) {
    assert.equal(g.cmd('p1', 'reportMotion', { commandId: 'retired-' + i, isStill: true }).replayed, true);
    g.advance(500);
  }
  g.untilR3(30000);
  assert.equal(g.hz().cast?.targetId, 'p1');
});

test('Sage review: losing the third seat at the beat cannot create a new imp or cast', () => {
  const g = r3();
  g.walk('p1', 'mouth');
  g.untilR3(27000);
  assert.equal(hitSage(g, 'p1').ok, true);
  assert.equal(g.h.leave('p3', g.getNow()).ok, true);
  g.mutate((cp) => { cp.imps.pop(); });
  const before = g.h.getLog().length;
  assert.equal(g.h.expireSeats(['p3'], g.getNow() + 3000).ok, true);
  const events = g.h.getLog().slice(before);
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.equal(events.find((e) => e.type === 'failed').outcome, 'INSUFFICIENT_ROSTER');
  assert.ok(!events.some((e) => /imp-spawn|SAGE_CAST|attack-started/.test(e.type)), JSON.stringify(events));
});

function expiryAroundPetrification(disconnectAt) {
  const g = r3();
  g.walk('p1', 'mouth');
  g.walk('p2', 'mouth');
  g.walk('p3', 'hall');
  // Leave the imps at hall with their normal attack cadence. P3 takes the hits and goes down.
  g.mutate((cp) => { for (const imp of cp.imps) imp.nextAtkAt = cp.vt + S.IMP_ATTACK_EVERY_MS; });
  g.untilR3(27000);
  assert.equal(g.snap('p3').you.downed, true);
  assert.equal(hitSage(g, 'p1').ok, true);
  g.untilR3(disconnectAt);
  assert.deepEqual(g.hz().stoned, ['p1']);
  assert.equal(g.h.leave('p3', g.getNow()).ok, true);
  const expires = g.getNow() + S.DISCONNECT_GRACE_MS;
  g.untilR3(87000);
  assert.equal(hitSage(g, 'p2').ok, true);
  g.untilR3(90000);
  assert.equal(g.hz().cast.targetId, 'p2');
  return { g, expires };
}

for (const tickFirst of [false, true]) {
  test(`Sage review: P3 expiry at +91500 beats all-stone loss (${tickFirst ? 'tick then batch' : 'batch advances clock'})`, () => {
    const { g, expires } = expiryAroundPetrification(31500);
    assert.equal(expires - g.getNow(), S.CAST_TELL_MS);
    if (tickFirst) g.untilR3(91500);
    assert.equal(g.h.expireSeats(['p3'], expires).expired, true);
    assert.equal(g.h.getNow() - g.t0, 91500);
    assert.deepEqual(g.hz().stoned, ['p1', 'p2']);
    assert.equal(g.h.getPhase(), 'FAILED');
    assert.equal(g.snap().sage.outcome, 'INSUFFICIENT_ROSTER');
    assert.deepEqual(g.h.getLog().filter((e) => e.type === 'failed').map((e) => e.outcome), ['INSUFFICIENT_ROSTER']);
  });
}

test('Sage review: an all-stone loss one millisecond before seat expiry still stands', () => {
  const { g, expires } = expiryAroundPetrification(31501);
  assert.equal(expires - g.getNow(), S.CAST_TELL_MS + 1);
  assert.equal(g.h.expireSeats(['p3'], expires).expired, true);
  assert.equal(g.snap().sage.outcome, 'SAGE_ALL_TRANSFORMED');
  assert.equal(g.h.getNow() - g.t0, 91500);
});

test('Inventory: local pickups, capacity, drops, use while busy, private logs and return on seat expiry', () => {
  const g = makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] });
  assert.equal(errCode(g.cmd('p4', 'pickupItem', { itemId: 'off-01' })), 'NOT_STARTED');
  toPrep(g);
  const here = g.snap('p4').you.nearbyItems;
  assert.equal(here.length, S.ITEM_CAPACITY);
  assert.equal(errCode(g.cmd('p4', 'pickupItem', { itemId: 'off-03' })), 'ITEM_UNAVAILABLE');
  for (const itemId of here) assert.equal(g.cmd('p4', 'pickupItem', { itemId }).ok, true);
  assert.deepEqual(g.snap('p4').you.inventory, here);
  assert.deepEqual(g.snap('p1').you.inventory, []);
  assert.equal(errCode(g.cmd('p2', 'dropItem', { itemId: here[0] })), 'ITEM_NOT_CARRIED');
  g.walk('p4', 'hall-fork');
  const local = g.snap('p4').you.nearbyItems[0];
  assert.ok(local);
  assert.equal(errCode(g.cmd('p4', 'pickupItem', { itemId: local })), 'BAG_FULL');
  assert.equal(g.cmd('p4', 'dropItem', { itemId: here[0] }).ok, true);
  assert.equal(g.cmd('p4', 'pickupItem', { itemId: local }).ok, true);
  assert.equal(g.cmd('p1', 'start').ok, true);
  g.h.restore(g.h.checkpoint());
  assert.deepEqual(g.snap('p4').you.inventory, [here[1], local].sort());
  assert.equal(g.snap('p4').you.bless.itemId, 'bless-stone-p4');
  assert.equal(g.cmd('p4', 'dropItem', { itemId: local }).ok, true);
  assert.equal(g.cmd('p4', 'pickupItem', { itemId: local }).ok, true);
  assert.equal(g.h.getDirectorSnapshot().director.noise.find((p) => p.id === 'p4').noiseAt, g.h.getNow());
  g.mutate((cp) => Object.assign(cp.players[0], { downed: true, hp: 0 }));
  assert.equal(g.cmd('p4', 'revive', { targetId: 'p1' }).ok, true);
  assert.equal(errCode(g.cmd('p4', 'dropItem', { itemId: local })), 'ALREADY_CHANNELLING');
  assert.equal(errCode(g.cmd('p4', 'pickupItem', { itemId: here[0] })), 'ALREADY_CHANNELLING');
  assert.ok(g.h.getPrivateLog().some((e) => e.itemId === local));
  assert.equal(JSON.stringify([g.h.snapshot(null), g.h.getLog()]).includes('off-'), false);
  g.h.leave('p4');
  assert.equal(g.h.expireSeat('p4').expired, true);
  g.walk('p2', 'hall-fork');
  assert.deepEqual(g.snap('p2').you.nearbyItems, [...here, local].sort());
  assert.equal(g.cmd('p2', 'pickupItem', { itemId: local }).ok, true);
});

test('Setup rejects a playable no-go room, a forbidden objective or a disconnected graph before locking the party', () => {
  for (const corrupt of [
    (gr) => Object.assign(gr.get('cellar-mouth'), { forbidden: false, tags: [] }),
    (gr) => gr.get('corner-b').tags.push('outside'),
    (gr) => { gr.get('spine').connections = gr.get('spine').connections.filter((x) => x !== 'mouth'); },
  ]) {
    const g = makeHarness();
    corrupt(g.h.getGraph());
    assert.equal(errCode(g.cmd('p1', 'begin')), 'INVALID_LAYOUT');
    assert.equal(g.h.phase(), 'LOBBY');
    assert.equal(g.h.getCampaign(), null);
  }
});

test('An expired stopped PREP seat clears the stop, old nonce, replay records and inventory, including an empty lobby', () => {
  for (const empty of [false, true]) {
    const g = toPrep(makeHarness({ players: ['p1', 'p2'] }));
    const id = g.snap('p1').you.nearbyItems[0];
    assert.equal(g.cmd('p1', 'pickupItem', { itemId: id }).ok, true);
    const before = g.h.checkpoint();
    assert.equal(g.cmd('p1', 'allStop').ok, true);
    g.h.leave('p2');
    if (empty) g.h.leave('p1');
    assert.equal(g.h.expireSeats(g.ids).lobbyReset, true);
    assert.equal(g.h.phase(), 'LOBBY');
    const reset = g.h.checkpoint();
    assert.notEqual(reset.opts.matchNonce, before.opts.matchNonce);
    assert.equal(reset.lobbyResets, 1);
    assert.equal(reset.seen.length, 0);
    assert.equal(reset.stopped, false);
    assert.equal(reset.players.length, empty ? 0 : 1);
    if (empty) assert.equal(g.h.join({ id: 'p1' }).ok, true);
    assert.deepEqual(g.snap('p1').you.inventory, []);
    assert.ok(g.snap('p1').you.nearbyItems.includes(id));
    assert.equal(g.cmd('p1', 'begin', { commandId: 'cmd-1' }).phase, 'PREP');
  }
});

test('Empty roster stops the clock and cannot spawn imps or resolve a cast', () => {
  const g = noisyR3();
  g.untilR3(30000);
  assert.ok(g.hz().cast);
  for (const id of g.ids) g.h.leave(id);
  assert.equal(g.h.expireSeats(g.ids).expired, true);
  const before = JSON.stringify([g.h.snapshot(null), g.h.getLog()]);
  g.advance(400000);
  assert.equal(JSON.stringify([g.h.snapshot(null), g.h.getLog()]), before);
});

test('A breather roster loss is judged exactly at the timed entry, before any cast or imp action', () => {
  const g = startR1(makeHarness({ players: ['p1', 'p2'] }));
  driveRound(g, 'BREATHER_1');
  g.h.leave('p2');
  g.h.expireSeat('p2');
  const vt = g.h.getNow();
  g.advance(g.hz().breather.remainingMs - 1);
  assert.equal(g.h.phase(), 'BREATHER_1');
  g.advance(100000);
  assert.equal(g.h.phase(), 'FAILED');
  assert.equal(g.h.getNow(), vt);
  assert.equal(g.snap('p1').sage.outcome, 'INSUFFICIENT_ROSTER');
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
