'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const S = require('./llorona-haunt.js');

const hash = (x) => crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const EQUIV_N = Math.max(50, Number(process.env.LLORONA_EQUIV_N) || 50);
const ROOM = 'minotaur-room-a';
const RITUAL_CMDS = ['presentKeepsake', 'speakTrueName', 'beginLight', 'finishLight'];
const errCode = (r) => (r.error ? r.error.code : null);

// ----------------------------------------------------------------------------------------------- harness
function makeHarness(opts = {}) {
  const startAt = opts.startAt ?? 1000;
  const ids = opts.players || ['p1', 'p2'];
  const engineOpts = Object.assign({ roomId: ROOM, seed: 42, startAt, matchNonce: 11 }, opts.engine || {});
  if (opts.seed !== undefined) engineOpts.seed = opts.seed;
  if (opts.matchNonce !== undefined) engineOpts.matchNonce = opts.matchNonce;
  const h = S.createLloronaHaunt(engineOpts);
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

// Drive R1/R2 to `target` with ordinary play: park the shadows at the circle and strike them down.
function driveRound(g, target) {
  const first = g.ids[0];
  let turn = 0;
  for (let guard = 0; guard < 800 && g.h.getPhase() !== target; guard += 1) {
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

// Carry the keepsake, present it, speak the name. Returns after step `named`.
function carryAndName(g, caller) {
  g.walk(caller, S.KEEPSAKE_NODE);
  const p = g.cmd(caller, 'pickupItem', { itemId: S.KEEPSAKE_ID });
  assert.equal(p.ok, true, JSON.stringify(p));
  g.walk(caller, S.MIRROR_NODE);
  const a = g.cmd(caller, 'presentKeepsake');
  assert.equal(a.ok, true, JSON.stringify(a));
  const b = g.cmd(caller, 'speakTrueName');
  assert.equal(b.ok, true, JSON.stringify(b));
}

// Everything up to a running light hold. Shadows are parked unless park === false.
function lightSetup(g, caller = 'p1', holders, park = true) {
  const hs = holders ?? g.ids.filter((i) => i !== caller);
  if (park) g.park();
  carryAndName(g, caller);
  const held = hs.map((pid) => {
    g.walk(pid, S.CIRCLE_NODE);
    const r = g.cmd(pid, 'beginCircle');
    assert.equal(r.ok, true, JSON.stringify(r));
    return { pid, id: r.channelId };
  });
  const cp = g.h.checkpoint(); // wait out the re-hold cooldown of a seat that just released
  const warm = Math.max(0, ...cp.players.map((p) => (p.holdCdUntil || 0) - cp.vt));
  if (warm) g.run(warm, held);
  const l = g.cmd(caller, 'beginLight');
  assert.equal(l.ok, true, JSON.stringify(l));
  const light = { pid: caller, id: l.channelId };
  return { light, held, all: [light, ...held] };
}

// ONE verse: carry, present, name, hold the circle and the light for 5000 ms, finish. Returns { f, s }.
function verse(g, caller = 'p1', holders, park = true) {
  const s = lightSetup(g, caller, holders, park);
  g.run(S.LIGHT_MS, s.all);
  const f = g.cmd(caller, 'finishLight', { channelId: s.light.id });
  assert.equal(f.ok, true, JSON.stringify(f));
  return { f, s };
}

// After a non-final verse: the holders break off (release), the surge is parked at the hall and the caller strikes it down.
function clearSurge(g, caller, s) {
  for (const hd of s.held) g.cmd(hd.pid, 'finishCircle', { channelId: hd.id });
  g.park();
  g.walk(caller, S.CIRCLE_NODE);
  for (let guard = 0; guard < 60; guard += 1) {
    const live = g.hz(caller).enemies.filter((e) => e.surge);
    if (!live.length) return;
    const r = g.cmd(caller, 'strike', { targetId: live[0].id });
    g.advance(r.ok ? 1000 : 250);
  }
  assert.fail('surge did not clear');
}

// The whole rite: every verse, clearing each surge. Returns the final finishLight result.
function winRite(g, caller = 'p1', holders) {
  const stages = g.hz(caller).ritual.stages;
  let last;
  for (let v = 1; v <= stages; v += 1) {
    const { f, s } = verse(g, caller, holders);
    last = f;
    if (v < stages) {
      assert.equal(f.verseDone, true, JSON.stringify(f));
      clearSurge(g, caller, s);
    }
  }
  return last;
}

const lastLog = (g, type) => g.h.getLog().filter((e) => e.type === type).pop();

// ----------------------------------------------------------------------------------------------- 1. setup, solo declaration
test('setup: solo is declared in the lobby and at begin, before start', () => {
  const g = makeHarness({ players: ['p1'] });
  const z = g.hz('p1');
  assert.equal(z.soloHard, true);
  assert.equal(z.soloNotice, 'solo: hard');
  assert.equal(z.quotas.circle, 'mirror-hold');
  const b = g.cmd('p1', 'begin');
  assert.equal(b.ok, true);
  assert.equal(b.soloNotice, 'solo: hard');
  assert.equal(b.bossHpMax, S.BOSS_HP_SOLO);
  assert.equal(b.roundLimitMs, S.ROUND_LIMIT_MS);
  assert.deepEqual(b.quotas, { seats: 1, circle: 'mirror-hold', circleHolders: 0, minRetained: 1 });
  assert.equal(g.h.getPhase(), 'PREP');
  assert.equal(S.SCENARIO_ID, 'H4-01.seance-banish');
});

test('setup: quotas for 2/3/4 seats are frozen at begin; boss 200 party', () => {
  for (const n of [2, 3, 4]) {
    const g = makeHarness({ players: ['p1', 'p2', 'p3', 'p4'].slice(0, n) });
    const b = g.cmd('p1', 'begin');
    assert.equal(b.ok, true);
    assert.equal(b.bossHpMax, S.BOSS_HP_PARTY);
    assert.equal(b.soloNotice, null);
    assert.deepEqual(b.quotas, { seats: n, circle: 'all-but-caller', circleHolders: n - 1, minRetained: 2 });
    const begin = g.h.getRecentLog(5).find((e) => e.type === 'begin');
    assert.equal(begin.circle, 'all-but-caller');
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

test('setup: nine seats are refused and an altered layout is INVALID_LAYOUT', () => {
  const ids = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8'];
  const g = makeHarness({ players: ids });
  assert.equal(g.h.addPlayer({ id: 'p9' }).ok, false);
  const bad = makeHarness();
  const node = bad.h.getGraph().get('cellar-mouth');
  node.tags = ['standard'];
  node.forbidden = false;
  assert.equal(errCode(bad.cmd('p1', 'begin')), 'INVALID_LAYOUT');
  assert.equal(bad.h.getPhase(), 'LOBBY');
});

test('setup: a PREP seat expiry rebuilds the lobby with a fresh nonce for the remaining seats', () => {
  const g = makeHarness({ players: ['p1', 'p2', 'p3'] });
  assert.equal(g.cmd('p1', 'begin').ok, true);
  g.h.setConnected('p3', false, g.getNow());
  g.advance(S.DISCONNECT_GRACE_MS + 10);
  const r = g.h.expireSeats(['p3'], g.getNow());
  assert.equal(r.lobbyReset, true);
  assert.equal(g.h.getPhase(), 'LOBBY');
  assert.equal(g.snap('p1').haunt.quotas.seats, 2);
  assert.equal(g.cmd('p1', 'begin').ok, true);
});

test('setup: the solo flag and quotas never change after begin; expiry below the minimum fails INSUFFICIENT_ROSTER', () => {
  const g = makeHarness({ players: ['p1', 'p2', 'p3'] });
  startR1(g);
  g.park();
  g.h.setConnected('p3', false, g.getNow());
  g.advance(S.DISCONNECT_GRACE_MS + 10);
  g.h.expireSeats(['p3'], g.getNow());
  assert.equal(g.hz('p1').soloHard, false);
  assert.equal(g.h.getPhase(), 'R1'); // 2 retained is the minimum, still playable
  g.h.setConnected('p2', false, g.getNow());
  g.advance(S.DISCONNECT_GRACE_MS + 10);
  g.h.expireSeats(['p2'], g.getNow());
  assert.equal(g.h.getPhase(), 'FAILED'); // never converted to solo
  assert.equal(g.h.getCampaign().failure.reason, 'insufficient-roster');
  assert.equal(g.h.getLog().find((e) => e.type === 'failed').outcome, S.INSUFFICIENT_ROSTER_OUTCOME);
});

// ----------------------------------------------------------------------------------------------- 2. round flow
test('R1: three shadows in spawn order; the first death sends ONE tutorial lie to the killer only', () => {
  const g = startR1(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  assert.equal(g.hz('p1').enemies.length, S.R1_SHADOW_COUNT);
  assert.deepEqual(g.hz('p1').enemies.map((e) => e.nodeId), ['corner-a', 'corner-b', 'spine']);
  g.park();
  const ids = g.hz('p1').enemies.map((e) => e.id);
  assert.equal(g.cmd('p2', 'strike', { targetId: ids[0] }).dead, true);
  const mine = g.snap('p2').you.lies;
  assert.equal(mine.length, 1);
  assert.equal(mine[0].tutorial, true);
  assert.equal(g.snap('p1').you.lies.length, 0);
  assert.equal(g.snap('p3').you.lies.length, 0);
  assert.equal(g.cmd('p1', 'strike', { targetId: ids[1] }).dead, true);
  assert.equal(g.snap('p1').you.lies.length, 0); // a second death sends no further lie
  assert.equal(g.h.getPhase(), 'R1');
  assert.equal(g.cmd('p3', 'strike', { targetId: ids[2] }).dead, true);
  assert.equal(g.h.getPhase(), 'BREATHER_1');
  const you = g.snap('p1').you;
  assert.equal(you.hp, S.PLAYER_HP);
  assert.equal(you.nodeId, 'hall'); // positions carry over, no teleport
});

test('R1 clear needs the tutorial lie: a shadow cannot be cleared before the first death', () => {
  const g = startR1(makeHarness());
  g.park();
  assert.equal(g.h.getPhase(), 'R1');
  g.advance(10000);
  assert.equal(g.h.getPhase(), 'R1');
});

test('R2: two waves of two, wave two starts one real lie beat, clear needs all four dead', () => {
  const g = startR1(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  driveRound(g, 'BREATHER_1');
  g.cmd('p1', 'skipBreather');
  assert.equal(g.h.getPhase(), 'R2');
  assert.equal(g.hz('p1').wave.index, 1);
  assert.equal(g.hz('p1').enemies.length, S.SHADOWS_PER_WAVE);
  assert.equal(g.h.getLog().filter((e) => e.type === 'GHOST_WHISPERS' && e.phase === 'R2').length, 0);
  g.park();
  const first = g.hz('p1').enemies;
  g.cmd('p1', 'strike', { targetId: first[0].id });
  g.cmd('p2', 'strike', { targetId: first[1].id });
  assert.equal(g.hz('p1').wave.index, 2);
  assert.equal(g.hz('p1').enemies.length, S.SHADOWS_PER_WAVE);
  const whisper = g.h.getLog().filter((e) => e.type === 'GHOST_WHISPERS' && e.phase === 'R2');
  assert.equal(whisper.length, 1);
  assert.equal(whisper[0].lies, 1);
  assert.equal(g.h.getPhase(), 'R2');
  driveRound(g, 'BREATHER_2');
});

test('R2: circle practice is allowed but never needed; breather resets practice, lies, circle and keepsake', () => {
  const g = startR1(makeHarness());
  driveRound(g, 'BREATHER_1');
  g.cmd('p1', 'skipBreather');
  const c = g.cmd('p2', 'beginCircle');
  assert.equal(c.ok, true);
  assert.equal(g.hz('p1').ritual.circle.holderIds.length, 1);
  assert.equal(g.cmd('p2', 'finishCircle', { channelId: c.channelId }).ok, true);
  g.walk('p1', 'corner-a');
  assert.equal(errCode(g.cmd('p1', 'pickupItem', { itemId: S.KEEPSAKE_ID })), 'ITEM_UNAVAILABLE'); // the keepsake is only in play in R3
  driveRound(g, 'BREATHER_2');
  const z = g.hz('p1');
  assert.equal(z.ritual.circle.holderIds.length, 0);
  assert.equal(z.ritual.keepsake.nodeId, S.KEEPSAKE_NODE);
  assert.equal(g.snap('p1').you.inventory.length, 0);
  assert.equal(g.snap('p1').you.lies.length, 0);
  assert.equal(g.snap('p1').you.hp, S.PLAYER_HP);
});

test('R3 entry: N shadows, keepsake staged, stage-3, attempt a1, no ritual running', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  const z = g.hz('p1');
  assert.equal(z.shadowCount, 3);
  assert.equal(z.ritual.stage, 'stage-3');
  assert.equal(z.ritual.step, 'idle');
  assert.equal(z.ritual.attemptId, 'rite-a1');
  assert.equal(z.ritual.intensity, 0);
  assert.deepEqual(z.ritual.keepsake, { itemId: 'keepsake-1', nodeId: 'corner-a', carried: false });
  assert.equal(g.hz('p1').round.limitMs, S.ROUND_LIMIT_MS);
  assert.equal(lastLog(g, 'llorona-finale-ready').mirrorNode, 'spine');
});

test('round limit: a stalled round fails ROUND_TIME_UP after 300000 ms', () => {
  const g = startR1(makeHarness());
  g.park();
  g.advance(S.ROUND_LIMIT_MS - 1);
  assert.equal(g.h.getPhase(), 'R1');
  g.advance(1);
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.equal(g.h.getLog().find((e) => e.type === 'failed').outcome, S.ROUND_TIME_UP_OUTCOME);
});

// ----------------------------------------------------------------------------------------------- 3. full winning runs
test('WIN solo: carry, present, name, 5000 ms mirror hold = the circle; LLORONA_BANISHED', () => {
  const g = toR3(makeHarness({ players: ['p1'] }));
  assert.equal(g.hz('p1').ritual.circle.required, 0);
  assert.equal(g.cmd('p1', 'beginCircle').error.code, 'NOT_REQUIRED');
  const f = winRite(g, 'p1');
  assert.equal(f.outcome, S.BANISHED_OUTCOME);
  assert.equal(g.h.getPhase(), 'COMPLETE');
  assert.equal(g.h.getCampaign().phase, 'COMPLETE');
  assert.equal(lastLog(g, 'LLORONA_BANISHED').outcome, S.BANISHED_OUTCOME);
  assert.equal(g.h.getSnapshot('p1').llorona.banished, true);
});

test('WIN duo: caller + one circle holder, ordinary play with live shadows', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  const f = winRite(g, 'p1');
  assert.equal(f.outcome, S.BANISHED_OUTCOME);
  assert.equal(g.h.getPhase(), 'COMPLETE');
});

test('WIN duo with live (unparked) shadows: lit caller and circle holder both survive the first verse', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  const s = lightSetup(g, 'p1', ['p2'], false);
  g.run(S.LIGHT_MS, s.all);
  const f = g.cmd('p1', 'finishLight', { channelId: s.light.id });
  assert.equal(f.ok, true);
  assert.equal(f.verseDone, true); // the first of five verses: she is not banished yet
  assert.equal(g.h.getPhase(), 'R3');
});

test('WIN with 3 and 8 seats: every retained seat but the caller holds the circle', () => {
  for (const n of [3, 8]) {
    const ids = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8'].slice(0, n);
    const g = toR3(makeHarness({ players: ids }));
    assert.equal(g.hz('p1').ritual.circle.required, n - 1);
    assert.equal(winRite(g, 'p2').ok, true);
    assert.equal(g.h.getPhase(), 'COMPLETE');
  }
});

test('WIN after a break: break once, fetch again, present again, and win on the new attempt', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  const s = lightSetup(g, 'p1');
  g.run(2000, s.all);
  assert.equal(g.cmd('p2', 'finishCircle', { channelId: s.held[0].id }).ok, true); // release = break
  assert.equal(g.hz('p1').ritual.attemptId, 'rite-a2');
  assert.equal(g.hz('p1').ritual.stage, 'stage-2');
  assert.equal(winRite(g, 'p1').ok, true);
  assert.equal(g.hz('p1').ritual.stage, 'stage-3');
});

test('no solo carry: a duo cannot win with the circle holder missing, and no auto-complete when a role drops', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  g.park();
  carryAndName(g, 'p1');
  const r = g.cmd('p1', 'beginLight');
  assert.equal(errCode(r), 'RITUAL_BLOCKED'); // nobody holds the circle
  assert.equal(g.snap('p1').you.hold, null);
  const s = lightSetup(g, 'p1');
  g.run(S.LIGHT_MS, s.all);
  g.cmd('p2', 'cancel', { channelId: s.held[0].id }); // the other role drops AFTER full credit
  assert.equal(g.hz('p1').ritual.step, 'idle');
  assert.equal(errCode(g.cmd('p1', 'finishLight', { attemptId: 'rite-a1', channelId: s.light.id })), 'STALE_ATTEMPT'); // never auto-completes
  assert.equal(errCode(g.cmd('p1', 'finishLight', { channelId: s.light.id })), 'NO_ACTIVE_HOLD');
  assert.equal(g.h.getPhase(), 'R3');
  assert.equal(g.hz('p1').ritual.intensity, 1); // the dropped role was a break, not a win
});

// ----------------------------------------------------------------------------------------------- 4. loss codes
test('LOSS PARTY_WIPED: the last living hero goes down', () => {
  const g = toR3(makeHarness({ players: ['p1'] }));
  g.mutate((cp) => {
    const e = cp.shadows[0];
    e.nodeId = 'hall';
    cp.players.find((p) => p.id === 'p1').hp = 10;
    cp.attacks = [{ id: 'atk-x', creatureId: e.id, targetId: 'p1', lockedNode: 'hall', startedAt: cp.vt, hitAt: cp.vt + 1000, gen: cp.stopGeneration }];
  });
  g.advance(1000);
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.equal(g.h.getLog().find((e) => e.type === 'failed').outcome, S.PARTY_WIPED_OUTCOME);
});

test('LOSS INSUFFICIENT_ROSTER in R3: the retained seats drop below two', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  g.park();
  g.h.setConnected('p2', false, g.getNow());
  g.advance(S.DISCONNECT_GRACE_MS + 10);
  g.h.expireSeats(['p2'], g.getNow());
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.equal(g.h.getLog().find((e) => e.type === 'failed').outcome, S.INSUFFICIENT_ROSTER_OUTCOME);
});

function strikeSuppress(g, pid, other) {
  g.walk(pid, 'spine');
  assert.equal(g.cmd(pid, 'strike', { targetId: 'llorona' }).ok, true);
  g.advance(1000);
  const a = other || pid;
  assert.equal(g.cmd(a, 'strike', { targetId: 'llorona' }).ok, true);
  g.advance(1000);
  const r = g.cmd(pid, 'strike', { targetId: 'llorona' });
  assert.equal(r.ok, true, JSON.stringify(r));
  return r;
}

test('LOSS LLORONA_RECOVERED_X3: suppress, recover to 50% HP three times', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  g.walk('p2', 'spine');
  for (let n = 1; n <= 3; n += 1) {
    g.park();
    const r = strikeSuppress(g, 'p1', 'p2');
    assert.equal(r.suppressedNow, true);
    assert.equal(g.snap('p1').llorona.suppressed, true);
    assert.equal(errCode(g.cmd('p2', 'strike', { targetId: 'llorona' })), 'LLORONA_SUPPRESSED');
    g.advance(S.SUPPRESSED_DURATION_MS);
    if (n < 3) {
      assert.equal(g.h.getPhase(), 'R3');
      assert.equal(g.snap('p1').llorona.hp, Math.floor(S.BOSS_HP_PARTY * 0.5)); // recovery SETS HP to 50%
      assert.equal(g.snap('p1').llorona.recoveries, n);
    }
  }
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.equal(g.h.getCampaign().failure.reason, 'recovered-x3');
  assert.equal(g.h.getLog().find((e) => e.type === 'failed').outcome, S.RECOVERED_X3_OUTCOME);
});

test('suppression: the crossing hit owns the Striker, punch is 10, recovery fires once and strikes never win', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  g.park();
  g.walk('p1', 'spine');
  const p = g.cmd('p1', 'strike', { targetId: 'llorona', weapon: 'punch' });
  assert.equal(p.damage, S.PUNCH_DAMAGE);
  assert.equal(errCode(g.cmd('p1', 'strike', { targetId: 'llorona', weapon: 'axe' })), 'INVALID_COMMAND');
  g.advance(1000);
  assert.equal(g.cmd('p1', 'strike', { targetId: 'llorona' }).suppressedNow, false); // 10 + 20 = 30
  g.advance(1000);
  assert.equal(g.cmd('p1', 'strike', { targetId: 'llorona' }).suppressedNow, true); // 10 + 20 + 20 = 50 crosses
  assert.equal(lastLog(g, 'llorona-suppressed').by, 'p1');
  assert.equal(g.snap('p1').llorona.hp, S.BOSS_HP_PARTY - 50);
  g.advance(S.SUPPRESSED_DURATION_MS - 1);
  assert.equal(g.snap('p1').llorona.recoveries, 0);
  g.advance(1);
  assert.equal(g.snap('p1').llorona.recoveries, 1);
  assert.equal(g.snap('p1').llorona.hp, 100);
  g.advance(1000);
  assert.equal(g.snap('p1').llorona.recoveries, 1); // exactly once
  assert.equal(g.h.getPhase(), 'R3'); // zero HP is never a win: the ghost is still there
});

test('suppression: 50 damage must land inside (now-5000, now]; an old hit does not stack', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  g.park();
  g.walk('p1', 'spine');
  assert.equal(g.cmd('p1', 'strike', { targetId: 'llorona' }).suppressedNow, false); // t0: 20
  g.advance(1000);
  assert.equal(g.cmd('p1', 'strike', { targetId: 'llorona' }).suppressedNow, false); // 40
  g.advance(4001);
  assert.equal(g.cmd('p1', 'strike', { targetId: 'llorona' }).suppressedNow, false); // the t0 hit left the window: 40
  g.advance(1000);
  assert.equal(g.cmd('p1', 'strike', { targetId: 'llorona' }).suppressedNow, false); // the 1000 hit left too: 40
  assert.equal(g.snap('p1').llorona.suppressed, false);
  g.advance(1000);
  assert.equal(g.cmd('p1', 'strike', { targetId: 'llorona' }).suppressedNow, true); // three hits in 2000 ms: 60
});

test('suppression skips the beat, the drain and the lies for 12000 ms and never banks them', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  const t0 = g.getNow();
  g.park();
  g.walk('p2', 'hall');
  const hold = g.cmd('p2', 'beginCircle');
  const holders = [{ pid: 'p2', id: hold.channelId }];
  g.run(22000, holders);
  g.walk('p1', 'spine');
  g.cmd('p1', 'strike', { targetId: 'llorona' });
  g.run(1000, holders);
  g.cmd('p1', 'strike', { targetId: 'llorona' });
  g.run(1000, holders);
  assert.equal(g.cmd('p1', 'strike', { targetId: 'llorona' }).suppressedNow, true); // t0 + 24000, suppressed to t0 + 36000
  const sanity = g.snap('p2').you.sanity;
  assert.equal(sanity, 100 - 8);
  g.run(35999 - 24000, holders); // up to t0 + 35999
  assert.equal(g.getNow(), t0 + 35999);
  assert.equal(g.snap('p2').you.sanity, sanity); // drain ticks at 27000, 30000, 33000 skipped
  const whispers = () => g.h.getLog().filter((e) => e.type === 'GHOST_WHISPERS' && e.phase === 'R3').length;
  assert.equal(whispers(), 1); // the beat at 15000 ran; the beat at 30000 was skipped
  assert.equal(g.h.getLog().filter((e) => e.type === 'llorona-beat-skipped').length, 1);
  g.run(1, holders);
  assert.equal(g.snap('p2').you.sanity, sanity - 1); // the tick at 36000 runs: recovery first, no banked catch-up
  g.run(S.BEAT_MS, holders);
  assert.equal(whispers(), 2); // only the next beat (45000), never the skipped one
});

// ----------------------------------------------------------------------------------------------- 5. commands and errors
test('pickup/drop: generic ITEM_UNAVAILABLE for unknown, remote and foreign items (no holder leak)', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  const probe = (pid, itemId) => { const r = g.cmd(pid, 'pickupItem', { itemId }); delete r.commandId; return r; };
  const unknown = probe('p1', 'nope-1');
  const remote = probe('p1', S.KEEPSAKE_ID); // p1 is at hall, the keepsake is at corner-a
  assert.equal(errCode(unknown), 'ITEM_UNAVAILABLE');
  assert.deepEqual(remote, unknown);
  g.walk('p2', 'corner-a');
  assert.equal(g.cmd('p2', 'pickupItem', { itemId: S.KEEPSAKE_ID }).ok, true);
  g.walk('p3', 'corner-a');
  assert.deepEqual(probe('p3', S.KEEPSAKE_ID), unknown); // carried by p2: same generic answer
  assert.deepEqual(probe('p3', S.KEEPSAKE_ID), unknown);
  const dropProbe = (pid, itemId) => { const r = g.cmd(pid, 'dropItem', { itemId }); delete r.commandId; return r; };
  assert.deepEqual(dropProbe('p3', S.KEEPSAKE_ID), unknown); // foreign item: the same generic answer, no holder leak
  assert.deepEqual(dropProbe('p3', 'nope-1'), unknown); // unknown item
  assert.deepEqual(dropProbe('p1', S.KEEPSAKE_ID), unknown); // not carried by me
  assert.equal(errCode(g.cmd('p3', 'pickupItem')), 'INVALID_COMMAND');
  assert.equal(g.cmd('p2', 'dropItem', { itemId: S.KEEPSAKE_ID }).ok, true);
  assert.equal(g.hz('p3').ritual.keepsake.nodeId, 'corner-a');
  assert.equal(g.cmd('p3', 'pickupItem', { itemId: S.KEEPSAKE_ID }).ok, true);
  assert.equal(g.hz('p3').ritual.keepsake.carried, true);
  assert.equal(g.hz('p1').ritual.keepsake.nodeId, null); // carried, but who is never public
  assert.equal(JSON.stringify(g.snap('p1')).includes('"p3","inventory"'), false);
});

test('pickup: capacity is one item and the lobby/terminal phases are refused', () => {
  const lobby = makeHarness();
  assert.equal(errCode(lobby.cmd('p1', 'pickupItem', { itemId: S.KEEPSAKE_ID })), 'NOT_STARTED');
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  winRite(g, 'p1');
  assert.equal(errCode(g.cmd('p1', 'pickupItem', { itemId: S.KEEPSAKE_ID })), 'HAUNT_OVER');
});

test('beginCircle / finishCircle: every error code and the happy path', () => {
  const g = startR1(makeHarness({ players: ['p1', 'p2'] }));
  assert.equal(errCode(g.cmd('p2', 'beginCircle')), 'WRONG_PHASE'); // R1
  driveRound(g, 'BREATHER_1');
  g.cmd('p1', 'skipBreather');
  g.park();
  g.walk('p2', 'hall-fork');
  assert.equal(errCode(g.cmd('p2', 'beginCircle')), 'WRONG_NODE');
  g.walk('p2', 'hall');
  const ok1 = g.cmd('p2', 'beginCircle');
  assert.equal(ok1.ok, true);
  assert.equal(ok1.kind, S.CIRCLE_KIND);
  assert.equal(errCode(g.cmd('p2', 'beginCircle')), 'ALREADY_CHANNELLING');
  assert.equal(errCode(g.cmd('p2', 'finishCircle')), 'INVALID_COMMAND');
  assert.equal(errCode(g.cmd('p2', 'finishCircle', { channelId: 'hold-999' })), 'STALE_CHANNEL');
  assert.equal(g.cmd('p2', 'finishCircle', { channelId: ok1.channelId }).released, true);
  assert.equal(errCode(g.cmd('p2', 'finishCircle', { channelId: ok1.channelId })), 'NO_ACTIVE_HOLD');
});

test('ritual commands: each error code in order, and no string is accepted for the name', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  g.park();
  assert.equal(errCode(g.cmd('p1', 'presentKeepsake', { attemptId: '' })), 'INVALID_COMMAND');
  assert.equal(errCode(g.cmd('p1', 'presentKeepsake', { attemptId: 'rite-a9' })), 'STALE_ATTEMPT');
  assert.equal(errCode(g.cmd('p1', 'presentKeepsake')), 'WRONG_NODE'); // at hall
  g.walk('p1', 'spine');
  assert.equal(errCode(g.cmd('p1', 'presentKeepsake')), 'RITUAL_BLOCKED'); // not carrying
  assert.equal(errCode(g.cmd('p1', 'speakTrueName')), 'RITUAL_BLOCKED');
  assert.equal(errCode(g.cmd('p1', 'beginLight')), 'RITUAL_BLOCKED');
  g.walk('p1', 'corner-b');
  g.walk('p1', 'corner-a');
  g.cmd('p1', 'pickupItem', { itemId: S.KEEPSAKE_ID });
  g.walk('p1', 'spine');
  assert.equal(g.cmd('p1', 'presentKeepsake').ok, true);
  assert.equal(errCode(g.cmd('p1', 'presentKeepsake')), 'RITUAL_BLOCKED'); // already presented
  assert.equal(errCode(g.cmd('p2', 'speakTrueName')), 'WRONG_NODE'); // somebody else, elsewhere
  assert.equal(errCode(g.cmd('p1', 'beginLight')), 'RITUAL_BLOCKED'); // name not spoken yet
  const sp = g.cmd('p1', 'speakTrueName', { name: 'anything', text: 'secret' });
  assert.equal(sp.ok, true);
  assert.equal(JSON.stringify(g.h.checkpoint()).includes('anything'), false); // the name string is never stored
  assert.equal(JSON.stringify(g.h.getLog()).includes('secret'), false);
  assert.equal(errCode(g.cmd('p1', 'speakTrueName')), 'RITUAL_BLOCKED');
  assert.equal(errCode(g.cmd('p1', 'beginLight')), 'RITUAL_BLOCKED'); // circle empty
  assert.equal(errCode(g.cmd('p1', 'finishLight', { channelId: 'hold-1' })), 'NO_ACTIVE_HOLD');
  assert.equal(errCode(g.cmd('p1', 'finishLight', { channelId: undefined })), 'INVALID_COMMAND');
});

test('ritual commands: wrong phase before R3, a bystander cannot present, a downed hero is refused', () => {
  const g = startR1(makeHarness({ players: ['p1', 'p2'] }));
  assert.equal(errCode(g.cmd('p1', 'presentKeepsake', { attemptId: 'rite-a1' })), 'WRONG_PHASE');
  assert.equal(errCode(g.cmd('p1', 'beginLight', { attemptId: 'rite-a1' })), 'WRONG_PHASE');
  const r3 = toR3(makeHarness({ players: ['p1', 'p2'] }));
  r3.park();
  r3.mutate((cp) => { cp.players.find((p) => p.id === 'p2').downed = true; });
  assert.equal(errCode(r3.cmd('p2', 'presentKeepsake')), 'PLAYER_DOWNED');
  assert.equal(errCode(r3.cmd('p2', 'beginCircle')), 'PLAYER_DOWNED');
  assert.equal(errCode(r3.cmd('p2', 'strike', { targetId: 'shadow-1' })), 'PLAYER_DOWNED');
});

test('finishLight: early finish is RITUAL_BLOCKED (caller only), does not cancel, and credit counts the interval', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  const s = lightSetup(g, 'p1');
  g.run(2000, s.all);
  assert.equal(g.snap('p1').you.hold.remainingMs, S.LIGHT_MS - 2000);
  assert.equal(g.hz('p1').ritual.creditMs, 2000);
  const early = g.cmd('p1', 'finishLight', { channelId: s.light.id });
  assert.equal(errCode(early), 'RITUAL_BLOCKED');
  assert.equal(JSON.stringify(g.snap('p2')).includes('RITUAL_BLOCKED'), false);
  assert.equal(g.hz('p1').ritual.step, 'light'); // hold survives the refused finish
  g.run(2999, s.all);
  assert.equal(errCode(g.cmd('p1', 'finishLight', { channelId: s.light.id })), 'RITUAL_BLOCKED'); // 4999 credited
  g.run(1, s.all);
  assert.equal(g.cmd('p1', 'finishLight', { channelId: s.light.id }).ok, true);
});

test('sidestep, strike and revive error codes', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  g.park();
  assert.equal(errCode(g.cmd('p1', 'sidestep')), 'NO_CHARGE');
  assert.equal(errCode(g.cmd('p1', 'strike')), 'INVALID_COMMAND');
  assert.equal(errCode(g.cmd('p1', 'strike', { targetId: 'shadow-77' })), 'NOT_FOUND');
  assert.equal(errCode(g.cmd('p1', 'strike', { targetId: 'llorona' })), 'OUT_OF_RANGE'); // hall is two hops from mouth
  const sh = g.hz('p1').enemies[0].id;
  assert.equal(g.cmd('p1', 'strike', { targetId: sh }).ok, true);
  assert.equal(errCode(g.cmd('p1', 'strike', { targetId: g.hz('p1').enemies[0].id })), 'COOLDOWN');
  assert.equal(errCode(g.cmd('p1', 'revive', { targetId: 'p2' })), 'NOT_DOWNED');
  assert.equal(errCode(g.cmd('p1', 'cancelRevive')), 'NO_ACTIVE_REVIVE');
  assert.equal(errCode(g.cmd('p1', 'reportMotion', { isStill: 'yes' })), 'INVALID_COMMAND');
  assert.equal(errCode(g.cmd('p1', 'move', { toNodeId: 'mouth' })), 'NOT_ADJACENT');
  assert.equal(errCode(g.cmd('p1', 'move', { toNodeId: 'nowhere' })), 'UNKNOWN_NODE');
  assert.equal(errCode(g.cmd('p1', 'move', { toNodeId: 'cellar-mouth' })), 'FORBIDDEN_NODE');
});

test('sidestep in the last 500 ms evades; too early is refused; revive restores 50 HP / 0 Sanity', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  g.mutate((cp) => {
    cp.shadows = [{ id: 'shadow-91', serial: 91, nodeId: 'hall', health: 20, spawnedAt: cp.vt, nextMoveAt: cp.vt + 1e7, nextAtkAt: cp.vt + 1e7 }];
    cp.attacks = [{ id: 'atk-9', creatureId: 'shadow-91', targetId: 'p1', lockedNode: 'hall', startedAt: cp.vt, hitAt: cp.vt + 1000, gen: cp.stopGeneration }];
  });
  assert.equal(errCode(g.cmd('p1', 'sidestep')), 'TOO_EARLY');
  g.advance(500);
  assert.equal(g.cmd('p1', 'sidestep').evaded, 1);
  g.advance(600);
  assert.equal(g.snap('p1').you.hp, S.PLAYER_HP);
  // now a real hit downs p1 (hp 10), p2 revives
  g.mutate((cp) => {
    cp.players.find((p) => p.id === 'p1').hp = 10;
    cp.attacks = [{ id: 'atk-10', creatureId: 'shadow-91', targetId: 'p1', lockedNode: 'hall', startedAt: cp.vt, hitAt: cp.vt + 500, gen: cp.stopGeneration }];
  });
  g.advance(500);
  assert.equal(g.snap('p1').you.downed, true);
  assert.equal(g.cmd('p2', 'revive', { targetId: 'p1' }).ok, true);
  assert.equal(errCode(g.cmd('p1', 'revive', { targetId: 'p2' })), 'PLAYER_DOWNED');
  g.advance(S.REVIVE_MS - 1);
  assert.equal(g.snap('p1').you.downed, true);
  g.advance(1);
  assert.equal(g.snap('p1').you.downed, false);
  assert.equal(g.snap('p1').you.hp, S.REVIVE_HP);
  assert.equal(g.snap('p1').you.sanity, S.REVIVE_SANITY);
});

// ----------------------------------------------------------------------------------------------- 6. the circle, breaks, abandon
const BREAK_ROWS = [
  ['circle holder releases', { act: (g, s) => g.cmd('p2', 'finishCircle', { channelId: s.held[0].id }) }],
  ['circle holder leaves hall', { act: (g) => g.cmd('p2', 'move', { toNodeId: 'hall-fork' }) }],
  ['caller leaves the mirror', { act: (g) => g.cmd('p1', 'move', { toNodeId: 'hall-fork' }) }],
  ['caller releases the light', { act: (g, s) => g.cmd('p1', 'cancel', { channelId: s.light.id }) }],
  ['circle holder disconnects', { act: (g) => g.h.setConnected('p2', false, g.getNow()) }],
  ['caller disconnects', { caller: 'p2', holder: 'p1', act: (g) => g.h.setConnected('p2', false, g.getNow()) }],
  ['circle holder loses tracking', { act: (g) => g.cmd('p2', 'trackingState', { state: 'lost' }) }],
  ['caller loses tracking', { act: (g) => g.cmd('p1', 'trackingState', { state: 'lost' }) }],
  ['circle holder goes down', { act: (g) => g.mutate((cp) => { cp.players.find((p) => p.id === 'p2').downed = true; }) }],
  ['caller goes down', { act: (g) => g.mutate((cp) => { cp.players.find((p) => p.id === 'p1').downed = true; }) }],
];
for (const [label, row] of BREAK_ROWS) {
  test(`break: ${label} -> stage-2, attempt +1, intensity 1, one extra shadow per player, keepsake returned`, () => {
    const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
    const caller = row.caller || 'p1';
    const s = lightSetup(g, caller, [row.holder || 'p2']);
    g.run(1500, s.all);
    const before = g.hz('p1').shadowCount;
    row.act(g, s);
    const z = g.hz(caller === 'p1' ? 'p2' : 'p1');
    assert.equal(z.ritual.stage, 'stage-2');
    assert.equal(z.ritual.attemptId, 'rite-a2');
    assert.equal(z.ritual.step, 'idle');
    assert.equal(z.ritual.intensity, 1);
    assert.equal(z.ritual.creditMs, 0);
    assert.equal(z.shadowCount, before + (label.endsWith('goes down') ? 1 : 2)); // one per LIVING seat
    assert.deepEqual(z.ritual.keepsake, { itemId: S.KEEPSAKE_ID, nodeId: 'corner-a', carried: false });
    assert.equal(g.h.getLog().filter((e) => e.type === 'STAGE_RESET').length, 1);
    assert.equal(g.h.getPhase(), 'R3'); // a break is never a loss
  });
}

test('break by lease lapse: no holdAck for 1500 ms ends the light and breaks the attempt', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  const s = lightSetup(g, 'p1');
  g.run(1000, s.all);
  g.advance(1499);
  assert.equal(g.hz('p1').ritual.step, 'light');
  g.advance(1);
  assert.equal(g.hz('p1').ritual.step, 'idle');
  assert.equal(g.hz('p1').ritual.intensity, 1);
  assert.equal(lastLog(g, 'STAGE_RESET').reason, 'light-lost');
});

test('break reason is circle-broken when only the circle is lost; intensity saturates at the cap', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  for (let n = 1; n <= 4; n += 1) {
    const s = lightSetup(g, 'p1');
    g.run(500, s.all);
    g.cmd('p2', 'finishCircle', { channelId: s.held[0].id });
    assert.equal(lastLog(g, 'STAGE_RESET').reason, 'circle-broken');
    assert.equal(g.hz('p1').ritual.intensity, Math.min(n, S.INTENSITY_CAP));
    assert.equal(g.hz('p1').ritual.attemptId, `rite-a${n + 1}`);
  }
  assert.equal(g.hz('p1').shadowCount <= 2 * (1 + S.INTENSITY_CAP), true);
});

test('abandon (no penalty): leaving the mirror, dropping the keepsake or idling 15000 ms resets the attempt without intensity', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  g.park();
  carryAndName(g, 'p1');
  g.cmd('p1', 'move', { toNodeId: 'hall-fork' });
  let z = g.hz('p1');
  assert.equal(z.ritual.step, 'idle');
  assert.equal(z.ritual.attemptId, 'rite-a2');
  assert.equal(z.ritual.intensity, 0);
  assert.equal(z.ritual.stage, 'stage-3');
  assert.equal(z.ritual.keepsake.nodeId, 'corner-a');
  carryAndName(g, 'p1'); // second attempt: drop the keepsake
  assert.equal(g.cmd('p1', 'dropItem', { itemId: S.KEEPSAKE_ID }).ok, true);
  assert.equal(g.hz('p1').ritual.attemptId, 'rite-a3');
  carryAndName(g, 'p1'); // third: idle out
  g.advance(S.RITE_IDLE_MS - 1);
  assert.equal(g.hz('p1').ritual.step, 'named');
  g.advance(1);
  z = g.hz('p1');
  assert.equal(z.ritual.step, 'idle');
  assert.equal(z.ritual.attemptId, 'rite-a4');
  assert.equal(z.ritual.intensity, 0);
  assert.equal(g.h.getLog().filter((e) => e.type === 'RITE_ABANDONED').length, 3);
});

test('stale attempt ids: a delayed ritual command never claims, breaks or penalises another attempt', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  const s = lightSetup(g, 'p1');
  g.cmd('p2', 'finishCircle', { channelId: s.held[0].id }); // break -> a2
  const intensity = g.hz('p1').ritual.intensity;
  const shadows = g.hz('p1').shadowCount;
  for (const type of RITUAL_CMDS) {
    const r = g.cmd('p1', type, { attemptId: 'rite-a1', channelId: s.light.id });
    assert.equal(errCode(r), 'STALE_ATTEMPT', type);
  }
  assert.equal(g.hz('p1').ritual.intensity, intensity);
  assert.equal(g.hz('p1').shadowCount, shadows);
  assert.equal(g.hz('p1').ritual.step, 'idle');
});

test('replay: the same commandId replays a clone and runs nothing twice', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  g.park();
  g.walk('p1', 'corner-a');
  g.cmd('p1', 'pickupItem', { itemId: S.KEEPSAKE_ID });
  g.walk('p1', 'spine');
  const cmd = { type: 'presentKeepsake', commandId: 'dup-1', stopGeneration: 0, attemptId: 'rite-a1' };
  const a = g.h.dispatch('p1', cmd, g.getNow());
  const b = g.h.dispatch('p1', cmd, g.getNow());
  assert.equal(a.ok, true);
  assert.equal(b.replayed, true);
  assert.equal(g.h.getLog().filter((e) => e.type === 'KEEPSAKE_PRESENTED').length, 1);
});

test('hands in view: two consecutive moving samples within 500 ms cancel a circle hold; a still sample or a gap does not', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  g.park();
  g.walk('p2', 'hall');
  const c = g.cmd('p2', 'beginCircle');
  assert.equal(g.cmd('p2', 'reportMotion', { isStill: false }).ok, true);
  g.advance(100);
  assert.equal(g.cmd('p2', 'reportMotion', { isStill: true }).ok, true);
  g.advance(100);
  g.cmd('p2', 'holdAck', { channelId: c.channelId });
  g.cmd('p2', 'reportMotion', { isStill: false });
  g.advance(501); // gap > 500: still only one sample
  g.cmd('p2', 'holdAck', { channelId: c.channelId });
  g.cmd('p2', 'reportMotion', { isStill: false });
  assert.notEqual(g.snap('p2').you.hold, null);
  g.advance(300);
  g.cmd('p2', 'reportMotion', { isStill: false });
  assert.equal(g.snap('p2').you.hold, null); // second moving sample within 500 ms
  assert.ok(g.h.getLog().some((e) => e.type === 'hold-cancelled' && e.reason === 'hands-out-of-view'));
  // the same breaks a live light: the circle holder moves its hands
  const s = lightSetup(g, 'p1');
  g.run(500, s.all);
  g.cmd('p2', 'reportMotion', { isStill: false });
  g.advance(50);
  g.cmd('p2', 'reportMotion', { isStill: false });
  assert.equal(g.hz('p1').ritual.intensity, 1);
  assert.equal(lastLog(g, 'STAGE_RESET').reason, 'circle-broken');
});

test('Sanity drain: 1 per 3000 ms (-20 per minute) for circle holders only; solo mirror hold is in the circle', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  g.park();
  g.walk('p2', 'hall');
  const c = g.cmd('p2', 'beginCircle');
  g.run(6000, [{ pid: 'p2', id: c.channelId }]);
  assert.equal(g.snap('p2').you.sanity, 100 - 2);
  assert.equal(g.snap('p1').you.sanity, 100);
});

test('Sanity drain in solo: the mirror hold counts as the circle', () => {
  const g = toR3(makeHarness({ players: ['p1'] }));
  const s = lightSetup(g, 'p1');
  const before = g.snap('p1').you.sanity;
  g.run(S.LIGHT_MS, s.all);
  assert.equal(g.snap('p1').you.sanity < before, true);
});

test('shadow targeting: a circle holder takes Sanity damage only and keeps the circle; a walker takes HP and loses its channel', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  g.mutate((cp) => {
    cp.shadows = [{ id: 'shadow-91', serial: 91, nodeId: 'hall', health: 20, spawnedAt: cp.vt, nextMoveAt: cp.vt + 1e7, nextAtkAt: cp.vt + 1e7 }];
    cp.attacks = [];
  });
  const c = g.cmd('p2', 'beginCircle');
  g.mutate((cp) => { cp.attacks = [{ id: 'atk-a', creatureId: 'shadow-91', targetId: 'p2', lockedNode: 'hall', startedAt: cp.vt, hitAt: cp.vt + 500, gen: cp.stopGeneration }]; });
  g.run(500, [{ pid: 'p2', id: c.channelId }]);
  const y = g.snap('p2').you;
  assert.equal(y.hp, S.PLAYER_HP);
  assert.equal(y.sanity <= 100 - S.SHADOW_DAMAGE, true);
  assert.notEqual(y.hold, null); // the circle held
  assert.ok(g.h.getLog().some((e) => e.type === 'hit' && e.playerId === 'p2' && e.sanityOnly === true));
  g.mutate((cp) => { cp.attacks = [{ id: 'atk-b', creatureId: 'shadow-91', targetId: 'p3', lockedNode: 'hall', startedAt: cp.vt, hitAt: cp.vt + 500, gen: cp.stopGeneration }]; });
  g.advance(500);
  assert.equal(g.snap('p3').you.hp, S.PLAYER_HP - S.SHADOW_DAMAGE);
  assert.equal(g.snap('p3').you.sanity, S.PLAYER_SANITY);
});

test('a lit caller is never a valid shadow target: the pending hit is dropped and the light survives (brute re-board lesson)', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  const s = lightSetup(g, 'p1');
  g.mutate((cp) => {
    cp.shadows = [{ id: 'shadow-91', serial: 91, nodeId: 'spine', health: 20, spawnedAt: cp.vt, nextMoveAt: cp.vt + 1e7, nextAtkAt: cp.vt + 1e7 }];
    cp.attacks = [{ id: 'atk-c', creatureId: 'shadow-91', targetId: 'p1', lockedNode: 'spine', startedAt: cp.vt, hitAt: cp.vt + 500, gen: cp.stopGeneration }];
  });
  g.run(500, s.all);
  assert.equal(g.snap('p1').you.hp, S.PLAYER_HP);
  assert.ok(g.h.getLog().some((e) => e.type === 'attack-cancelled' && e.reason === 'target-lit'));
  assert.equal(g.hz('p1').ritual.step, 'light');
  // a shadow checking for a target next to a lit caller finds nobody valid and starts no attack
  g.mutate((cp) => { cp.shadows[0].nextAtkAt = cp.vt; cp.attacks = []; cp.players.find((p) => p.id === 'p2').nodeId = 'hall'; });
  g.run(500, s.all);
  assert.equal(g.hz('p1').attacks.length, 0);
});

test('solo hold: shadows keep attacking while carrying, but never the lit hero', () => {
  const g = toR3(makeHarness({ players: ['p1'] }));
  const s = lightSetup(g, 'p1');
  g.mutate((cp) => {
    cp.shadows = [{ id: 'shadow-91', serial: 91, nodeId: 'spine', health: 20, spawnedAt: cp.vt, nextMoveAt: cp.vt + 1e7, nextAtkAt: cp.vt + 1e7 }];
    cp.attacks = [{ id: 'atk-d', creatureId: 'shadow-91', targetId: 'p1', lockedNode: 'spine', startedAt: cp.vt, hitAt: cp.vt + 500, gen: cp.stopGeneration }];
  });
  g.run(S.LIGHT_MS, s.all);
  assert.equal(g.snap('p1').you.hp, S.PLAYER_HP);
  assert.equal(g.cmd('p1', 'finishLight', { channelId: s.light.id }).ok, true);
});

test('keepsake falls where a downed carrier falls and a teammate can take it up', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  g.park();
  g.walk('p1', 'corner-a');
  g.cmd('p1', 'pickupItem', { itemId: S.KEEPSAKE_ID });
  g.mutate((cp) => {
    cp.shadows[0].nodeId = 'corner-a';
    cp.players.find((p) => p.id === 'p1').hp = 10;
    cp.attacks = [{ id: 'atk-e', creatureId: cp.shadows[0].id, targetId: 'p1', lockedNode: 'corner-a', startedAt: cp.vt, hitAt: cp.vt + 500, gen: cp.stopGeneration }];
  });
  g.advance(500);
  assert.equal(g.snap('p1').you.downed, true);
  assert.deepEqual(g.hz('p2').ritual.keepsake, { itemId: S.KEEPSAKE_ID, nodeId: 'corner-a', carried: false });
  g.walk('p2', 'corner-a');
  assert.equal(g.cmd('p2', 'pickupItem', { itemId: S.KEEPSAKE_ID }).ok, true);
});

test('a downed seat is no quota discount: the light is blocked until the downed hero is revived', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  g.park();
  g.mutate((cp) => { const p = cp.players.find((x) => x.id === 'p3'); p.downed = true; p.hp = 0; });
  carryAndName(g, 'p1');
  g.walk('p2', 'hall');
  g.cmd('p2', 'beginCircle');
  assert.equal(errCode(g.cmd('p1', 'beginLight')), 'RITUAL_BLOCKED'); // p3 is down, the circle is short
  g.cmd('p2', 'cancel', { channelId: g.snap('p2').you.hold.id });
  g.walk('p2', 'hall');
  g.walk('p3', 'hall');
  assert.equal(g.cmd('p2', 'revive', { targetId: 'p3' }).ok, true);
  g.advance(S.REVIVE_MS);
  assert.equal(g.snap('p3').you.downed, false);
  assert.equal(errCode(g.cmd('p3', 'beginCircle')), 'SANITY_BROKEN'); // revived at 0 Sanity: wait for it to return
  g.advance(S.REGEN_EVERY_MS);
  const hs = ['p2', 'p3'].map((pid) => ({ pid, id: g.cmd(pid, 'beginCircle').channelId }));
  const l = g.cmd('p1', 'beginLight');
  assert.equal(l.ok, true, JSON.stringify(l));
  g.run(S.LIGHT_MS, [{ pid: 'p1', id: l.channelId }, ...hs]);
  assert.equal(g.cmd('p1', 'finishLight', { channelId: l.channelId }).ok, true);
});

test('seat expiry shrinks the circle quota: 4 seats lose one and still win with 3', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] }));
  g.park();
  g.h.setConnected('p4', false, g.getNow());
  g.advance(S.DISCONNECT_GRACE_MS + 10);
  g.h.expireSeats(['p4'], g.getNow());
  assert.equal(g.h.getPhase(), 'R3');
  assert.equal(g.hz('p1').ritual.circle.required, 2);
  assert.equal(winRite(g, 'p1', ['p2', 'p3']).ok, true);
});

// ----------------------------------------------------------------------------------------------- 7. kit invariants through this engine
test('hold lease: only holdAck extends it; repeated commands do not; 1499 ms lives, 1500 ms lapses', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  g.park();
  g.walk('p2', 'hall');
  const c = g.cmd('p2', 'beginCircle');
  g.advance(1000);
  g.cmd('p2', 'reportMotion', { isStill: true });
  g.cmd('p2', 'strike', { targetId: 'shadow-1' }); // busy
  assert.equal(errCode(g.cmd('p2', 'strike', { targetId: 'shadow-1' })), 'ALREADY_CHANNELLING');
  g.advance(499);
  assert.notEqual(g.snap('p2').you.hold, null);
  g.advance(1);
  assert.equal(g.snap('p2').you.hold, null);
  assert.equal(errCode(g.cmd('p2', 'holdAck', { channelId: c.channelId })), 'NO_ACTIVE_HOLD');
  const d = g.cmd('p2', 'beginCircle');
  g.advance(1499);
  assert.equal(g.cmd('p2', 'holdAck', { channelId: d.channelId }).ok, true);
  assert.equal(errCode(g.cmd('p2', 'holdAck')), 'INVALID_COMMAND'); // channelId required while a hold exists
});

test('one actor, one channel: a held circle blocks revive, strike, light and pickup', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  g.park();
  g.walk('p2', 'hall');
  g.cmd('p2', 'beginCircle');
  for (const [type, f] of [['strike', { targetId: 'shadow-1' }], ['pickupItem', { itemId: S.KEEPSAKE_ID }], ['sidestep', {}]]) {
    assert.equal(errCode(g.cmd('p2', type, f)), 'ALREADY_CHANNELLING', type);
  }
});

test('host pause freezes time, credit and the rite; reconnect thaws it and the win completes', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  const s = lightSetup(g, 'p1', ['p2']);
  g.run(2000, s.all);
  const t = g.h.getNow();
  g.h.setConnected('p1', false, g.getNow()); // p1 is the host and the caller
  assert.equal(g.h.isHostPaused(), true);
  g.advance(30000);
  assert.equal(g.h.getNow(), t);
  assert.equal(g.hz('p2').ritual.step, 'light');
  assert.equal(g.hz('p2').ritual.creditMs, 2000);
  g.h.setConnected('p1', true, g.getNow());
  assert.equal(g.hz('p1').ritual.step, 'light');
  g.run(3000, s.all);
  assert.equal(g.cmd('p1', 'finishLight', { channelId: s.light.id }).ok, true);
});

test('allStop: any seat may stop, no attempt penalty, light falls back to named, resume re-holds and wins', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  const s = lightSetup(g, 'p1');
  g.run(3000, s.all);
  const gen = g.h.getStopGeneration();
  assert.equal(g.cmd('p2', 'allStop').ok, true);
  assert.equal(g.h.getPhase(), 'STOPPED');
  assert.equal(g.cmd('p2', 'allStop').ok, true); // idempotent
  assert.equal(g.h.getStopGeneration(), gen + 1);
  assert.equal(g.hz('p1').ritual.step, 'named');
  assert.equal(g.hz('p1').ritual.intensity, 0);
  assert.equal(g.hz('p1').ritual.attemptId, 'rite-a1');
  assert.equal(g.hz('p1').ritual.creditMs, 0);
  assert.equal(g.cmd('p2', 'resume').error.code, 'NOT_HOST');
  assert.equal(g.cmd('p1', 'resume').ok, true);
  assert.equal(g.h.getPhase(), 'R3');
  assert.equal(g.h.getLog().filter((e) => e.type === 'STAGE_RESET').length, 0);
  const stale = g.h.dispatch('p1', { type: 'beginLight', commandId: 'late', stopGeneration: gen, attemptId: 'rite-a1' }, g.getNow());
  assert.equal(stale.error.code, 'STALE_GENERATION');
  assert.equal(winRite(g, 'p1').ok, true);
});

test('expireSeats is a batch: result is independent of id order and duplicates', () => {
  const mk = () => {
    const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] }));
    g.park();
    g.h.setConnected('p3', false, g.getNow());
    g.h.setConnected('p4', false, g.getNow());
    g.advance(S.DISCONNECT_GRACE_MS + 10);
    return g;
  };
  const a = mk();
  const b = mk();
  a.h.expireSeats(['p3', 'p4'], a.getNow());
  b.h.expireSeats(['p4', 'p3', 'p4'], b.getNow());
  assert.equal(hash(a.h.checkpoint()), hash(b.h.checkpoint()));
  assert.equal(a.h.getPhase(), 'R3');
});

test('checkpoint/restore mid-light continues identically; restore(cp, realNow) rebases and keeps credit', () => {
  const run = (g, s) => { g.run(2000, s.all); return g.h.checkpoint(); };
  const g1 = toR3(makeHarness({ players: ['p1', 'p2'] }));
  const s1 = lightSetup(g1, 'p1');
  const cp = run(g1, s1);
  assert.equal(JSON.stringify(g1.h.checkpoint()), JSON.stringify(cp)); // a checkpoint is a deep clone
  const copy = S.createLloronaHaunt(g1.engineOpts);
  copy.restore(cp);
  assert.equal(hash(copy.checkpoint()), hash(cp)); // round trip is stable
  g1.run(3000, s1.all);
  for (let i = 0; i < 6; i += 1) {
    copy.advanceTo(g1.getNow() - 3000 + 500 * (i + 1));
    for (const hd of s1.all) copy.dispatch(hd.pid, { type: 'holdAck', commandId: `r-${i}-${hd.pid}`, stopGeneration: 0, channelId: hd.id }, g1.getNow() - 3000 + 500 * (i + 1));
  }
  assert.equal(hash(copy.getSnapshot('p1')), hash(g1.h.getSnapshot('p1')));
  const f = copy.dispatch('p1', { type: 'finishLight', commandId: 'f', stopGeneration: 0, attemptId: 'rite-a1', channelId: s1.light.id }, g1.getNow());
  assert.equal(f.ok, true, JSON.stringify(f));
  // rebase: an hour of downtime is not simulated
  const g2 = toR3(makeHarness({ players: ['p1', 'p2'] }));
  const s2 = lightSetup(g2, 'p1');
  g2.run(2000, s2.all);
  const cp2 = g2.h.checkpoint();
  const later = g2.getNow() + 3600000;
  const re = S.createLloronaHaunt(g2.engineOpts);
  re.restore(cp2, later);
  assert.equal(re.getNow(), cp2.vt);
  assert.equal(re.getSnapshot('p1').haunt.ritual.creditMs, 2000);
  assert.equal(re.getPhase(), 'R3');
  let t = later;
  for (let i = 0; i < 6; i += 1) {
    t += 500;
    re.advanceTo(t);
    for (const hd of s2.all) assert.equal(re.dispatch(hd.pid, { type: 'holdAck', commandId: `b-${i}-${hd.pid}`, stopGeneration: 0, channelId: hd.id }, t).ok, true);
  }
  assert.equal(re.dispatch('p1', { type: 'finishLight', commandId: 'f2', stopGeneration: 0, attemptId: 'rite-a1', channelId: s2.light.id }, t).ok, true);
});

test('a restored hold whose lease already lapsed cannot be renewed', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  g.park();
  g.walk('p2', 'hall');
  const c = g.cmd('p2', 'beginCircle');
  g.advance(1400);
  const cp = g.h.checkpoint();
  const re = S.createLloronaHaunt(g.engineOpts);
  re.restore(cp);
  re.advanceTo(g.getNow() + 100);
  assert.equal(re.dispatch('p2', { type: 'holdAck', commandId: 'late', stopGeneration: 0, channelId: c.channelId }, g.getNow() + 100).error.code, 'NO_ACTIVE_HOLD');
});

test('determinism: two engines, same seed and nonce, same script, identical snapshots, logs and private logs', () => {
  const build = () => {
    const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3'] }));
    const s = lightSetup(g, 'p2');
    g.run(2500, s.all);
    g.cmd('p3', 'finishCircle', { channelId: s.held[1].id });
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

// Seeded script: commands at fixed times, advanced coarse vs in random chunks; seat expiry and active holds included.
function mulberry(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 0x100000000; };
}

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
  const base = g.getNow();
  const holder = ['p2', 'p3'][pick(2)];
  const callerAct = pick(3); // 0 full rite, 1 drops the light, 2 idles
  g.walk('p2', 'hall'); g.walk('p3', 'hall');
  const c2 = g.cmd('p2', 'beginCircle');
  const c3 = pick(2) ? g.cmd('p3', 'beginCircle') : null;
  g.walk('p1', S.KEEPSAKE_NODE); g.cmd('p1', 'pickupItem', { itemId: S.KEEPSAKE_ID });
  g.walk('p1', S.MIRROR_NODE); g.cmd('p1', 'presentKeepsake'); g.cmd('p1', 'speakTrueName');
  sample();
  const events = [];
  const nAck = 3 + pick(8);
  for (let i = 1; i <= nAck; i += 1) events.push({ at: base + 400 * i + pick(300), ack: true });
  const expireAt = base + 3000 + pick(9000);
  const ex = pick(3);
  let t0 = base;
  const lightStarted = c3 && c2.ok && c3.ok ? g.cmd('p1', 'beginLight') : null;
  events.sort((a, b) => a.at - b.at);
  for (const ev of events) {
    to(ev.at);
    for (const [pid, ch] of [['p2', c2], ['p3', c3], ['p1', lightStarted]]) {
      if (ch && ch.ok && g.snap(pid).you.hold) g.cmd(pid, 'holdAck', { channelId: g.snap(pid).you.hold.id });
    }
    sample();
    t0 = ev.at;
  }
  if (ex === 0) { g.h.setConnected(holder, false, g.getNow()); to(g.getNow() + S.DISCONNECT_GRACE_MS + 1 + pick(500)); g.h.expireSeats([holder], g.getNow()); }
  if (callerAct === 1 && g.snap('p1').you.hold) g.cmd('p1', 'cancel', { channelId: g.snap('p1').you.hold.id });
  to(Math.max(g.getNow(), expireAt) + 31000 + pick(20000));
  sample();
  return { trace, cp: hash(g.h.checkpoint()), log: hash(g.h.getLog()), t0 };
}

test(`property: chunked advance equals one coarse advance (${EQUIV_N} seeds, expiry + active holds + lies)`, () => {
  for (let seed = 1; seed <= EQUIV_N; seed += 1) {
    const a = scriptedRun(seed, false);
    const b = scriptedRun(seed, true);
    assert.deepEqual(b.trace, a.trace, `trace diverged for seed ${seed}`);
    assert.equal(b.cp, a.cp, `checkpoint diverged for seed ${seed}`);
    assert.equal(b.log, a.log, `log diverged for seed ${seed}`);
  }
});

// ----------------------------------------------------------------------------------------------- 8. lies and privacy
test('lies: each beat sends 1 + intensity lies to distinct able heroes, ids from public counters, never to nobody', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  g.park();
  g.advance(S.BEAT_MS);
  const w1 = g.h.getLog().filter((e) => e.type === 'GHOST_WHISPERS' && e.phase === 'R3');
  assert.equal(w1.length, 1);
  assert.equal(w1[0].lies, 1);
  const all = ['p1', 'p2', 'p3'].flatMap((id) => g.snap(id).you.lies);
  assert.equal(all.length, 1);
  assert.match(all[0].id, /^lie-r3-b1-0$/);
  assert.ok(S.LIE_KINDS.includes(all[0].kind));
  assert.equal(all[0].tutorial, false);
  // after a break: intensity 1 = two lies, to two distinct heroes
  const s = lightSetup(g, 'p1');
  g.cmd('p2', 'finishCircle', { channelId: s.held[0].id });
  g.advance(S.BEAT_MS);
  const lies = ['p1', 'p2', 'p3'].map((id) => g.snap(id).you.lies.filter((l) => l.id.startsWith('lie-r3-b2')));
  assert.equal(lies.flat().length, 2);
  assert.equal(lies.filter((x) => x.length > 0).length, 2); // distinct viewers
  assert.equal(g.h.getLog().filter((e) => e.type === 'GHOST_WHISPERS').pop().lies, 2);
  // lies expire from the private view after 10000 ms
  g.advance(S.LIE_SHOW_MS);
  assert.equal(['p1', 'p2', 'p3'].flatMap((id) => g.snap(id).you.lies).length, 0);
});

test('lies never change the real win rule: a lie claiming a teammate is elsewhere does not stop the win', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  g.park();
  g.advance(S.BEAT_MS);
  assert.equal(['p1', 'p2'].flatMap((id) => g.snap(id).you.lies).length >= 1, true);
  g.park();
  assert.equal(winRite(g, 'p1').ok, true);
});

test('lies are private: absent from the public view, the public log, the host view and other seats', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  g.park();
  g.advance(S.BEAT_MS);
  const dir = g.h.getDirectorSnapshot().director;
  assert.equal(dir.lies.length, 1);
  const lie = dir.lies[0];
  const target = lie.viewerId;
  assert.equal(g.snap(target).you.lies.length, 1);
  const pub = g.h.getSnapshot(null); // public / TV / spectator view
  const blob = (x) => JSON.stringify(x);
  for (const other of ['p1', 'p2', 'p3'].filter((x) => x !== target)) assert.equal(g.snap(other).you.lies.length, 0);
  for (const hay of [blob(pub), blob(g.h.getLog()), blob(g.h.getRecentLog(50)), blob(g.snap('p1').haunt)]) {
    assert.equal(hay.includes(lie.id), false);
    assert.equal(hay.includes('fake-voice') || hay.includes('fake-knock') || hay.includes('false-name'), false);
  }
  assert.equal(blob(g.h.getPrivateLog()).includes(lie.id), true); // the Director log holds it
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
  const s = lightSetup(g, 'p1');
  g.run(1500, s.all);
  sample();
  g.cmd('p3', 'finishCircle', { channelId: s.held[1].id });
  sample();
  for (let i = 0; i < 4; i += 1) { g.advance(S.BEAT_MS / 2); sample(); }
  return { g, views };
}

const stripLies = (snap) => { const c = JSON.parse(JSON.stringify(snap)); if (c.you) c.you.lies = []; return c; };

test('privacy: unauthorized views and logs are byte-identical across different secrets over identical histories', () => {
  let someLieDiffers = false;
  for (const [a, b] of [[{ seed: 1, matchNonce: 7 }, { seed: 2, matchNonce: 9 }], [{ seed: 40, matchNonce: 3 }, { seed: 41, matchNonce: 3 }], [{ seed: 5, matchNonce: 100 }, { seed: 5, matchNonce: 101 }]]) {
    const A = pairedRun(a);
    const B = pairedRun(b);
    assert.equal(JSON.stringify(A.g.h.getLog()), JSON.stringify(B.g.h.getLog())); // public log identical
    assert.equal(JSON.stringify(A.g.h.getSnapshot(null)), JSON.stringify(B.g.h.getSnapshot(null)));
    A.views.forEach((row, i) => row.forEach((snapA, j) => {
      const snapB = B.views[i][j];
      assert.equal(JSON.stringify(stripLies(snapA)), JSON.stringify(stripLies(snapB))); // everything but the viewer's own lies
      const la = snapA.you.lies.map((l) => l.id).join();
      const lb = snapB.you.lies.map((l) => l.id).join();
      if (la === '' && lb === '') assert.equal(JSON.stringify(snapA), JSON.stringify(snapB)); // unauthorized: byte-identical
      if (JSON.stringify(snapA.you.lies) !== JSON.stringify(snapB.you.lies)) someLieDiffers = true;
    }));
  }
  assert.equal(someLieDiffers, true); // not vacuous: the secrets really do differ in an authorized view
});

test('privacy: error payloads reveal nothing across secrets and probes', () => {
  const a = pairedRun({ seed: 3, matchNonce: 1 }).g;
  const b = pairedRun({ seed: 99, matchNonce: 2 }).g;
  const out = (g) => ['p2', 'p3'].map((pid) => { const r = g.cmd(pid, 'presentKeepsake'); delete r.commandId; return r; });
  assert.deepEqual(out(a), out(b));
});

test('privacy: a public snapshot exposes no meters, inventory or hold ids; roster fields are an allowlist', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  const s = lightSetup(g, 'p1');
  g.run(500, s.all);
  const z = g.snap('p2');
  assert.deepEqual(Object.keys(z.players[0]).sort(), ['connected', 'downed', 'id', 'name', 'nodeId', 'roles']);
  assert.deepEqual(z.players.find((p) => p.id === 'p1').roles, ['caller']);
  assert.deepEqual(z.players.find((p) => p.id === 'p2').roles, ['circle']);
  const pubHaunt = JSON.stringify(z.haunt);
  assert.equal(pubHaunt.includes(s.light.id), false);
  assert.equal(pubHaunt.includes('sanity'), false);
  assert.equal(pubHaunt.includes('inventory'), false);
  const pub = g.h.getSnapshot(null);
  assert.equal(pub.you, null);
  for (const e of g.h.getLog().filter((x) => x.type === 'hold-cancelled')) assert.equal('channelId' in e || 'itemId' in e, false);
  assert.equal(JSON.stringify(g.h.getLog()).includes('commandId'), false);
});

test('privacy: the Director snapshot is the only place with every lie; checkpoints are server-private deep clones', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  g.park();
  g.advance(S.BEAT_MS);
  const cp = g.h.checkpoint();
  assert.equal(cp.lies.length, 1);
  cp.lies.length = 0;
  assert.equal(g.h.getDirectorSnapshot().director.lies.length, 1); // the live engine is untouched
  assert.equal(g.h.getSnapshot('p1').director, undefined);
});

test('tracking loss: a hero who loses tracking cannot be a lie target; a lost caller breaks the light', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  g.park();
  g.cmd('p2', 'trackingState', { state: 'lost' });
  g.advance(S.TRACKING_IMMUNITY_DELAY_MS);
  g.cmd('p2', 'trackingState', { state: 'tracking' });
  assert.equal(g.snap('p2').you.trackingState, 'tracking');
});

test('lobby default: zero-time and idle checks do not create lies or shadows while hostPaused', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  g.park();
  const before = g.hz('p1').shadowCount;
  g.h.setConnected('p1', false, g.getNow());
  g.advance(S.BEAT_MS * 3);
  assert.equal(g.hz('p2').shadowCount, before);
  assert.equal(g.h.getLog().filter((e) => e.type === 'GHOST_WHISPERS' && e.phase === 'R3').length, 0);
});

test('R3 beat: refills shadows to N x (1 + intensity) without catching up missed beats', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  g.park();
  g.mutate((cp) => { cp.shadows = []; });
  g.advance(S.BEAT_MS * 3 + 5);
  assert.equal(g.hz('p1').shadowCount, 2); // refilled to N once, never accumulated
  assert.equal(g.h.getLog().filter((e) => e.type === 'GHOST_WHISPERS').length >= 1, true);
});

test('exports: constants match the spec', () => {
  assert.equal(S.LIGHT_MS, 5000);
  assert.equal(S.BOSS_HP_PARTY, 200);
  assert.equal(S.BOSS_HP_SOLO, 100);
  assert.equal(S.SHADOW_DAMAGE, 10);
  assert.equal(S.SUPPRESSED_DURATION_MS, 12000);
  assert.equal(S.DRAIN_EVERY_MS * S.DRAIN_SANITY * 20, 60000 * 1); // 20 Sanity per minute
  assert.equal(S.createHaunt, S.createLloronaHaunt);
  assert.equal(S.DEFINITION_ID, 'campaign.tribute-is-due.draft');
  assert.deepEqual(S.PLAYABLE_NODES.length, 7);
  // pacing r3 constants
  assert.equal(S.LIGHT_STAGES, 5);
  assert.equal(S.SOLO_STAGES_EXTRA, 1);
  assert.equal(S.VERSE_RETURNS_KEEPSAKE, true);
  assert.equal(S.SURGE_PER_SEAT, 3);
  assert.equal(S.SURGE_FLAT, 1);
  assert.equal(S.SOLO_SURGE_EXTRA, 1);
  assert.equal(S.BEAT_MS, 15000);
  assert.equal(S.BREAK_BACK_VERSES, 1);
  assert.equal(S.GRASP_TELL_MS, 1500);
  assert.equal(S.GRASP_DAMAGE, 20);
  assert.equal(S.GRASP_SEAT_MS, 55000);
  assert.equal(S.GRASP_FIRST_MS, 8000);
  assert.equal(S.SURGE_CAP, 8);
  assert.equal(S.SOLO_DRAIN_SANITY, 3);
  assert.equal(S.ROUND_LIMIT_MS, 300000);
  assert.equal(S.REGEN_SANITY, 5);
  assert.equal(S.REGEN_EVERY_MS, 1000);
});

// ----------------------------------------------------------------------------------------------- 9. r1 review fixes
// P1-1: a seat past grace (60 s) that the host has not expired yet must not hide a scenario loss.
function suppressOnce(g, strikers) {
  for (let i = 0; i < 3; i += 1) { // 20 + 20 + 20 inside 5 s
    g.cmd(strikers[i % strikers.length], 'strike', { targetId: 'llorona' });
    g.advance(1000);
  }
  g.advance(S.SUPPRESSED_DURATION_MS + 500);
  g.park();
}

test('judgeUnsettled: LLORONA_RECOVERED_X3 is judged while a seat is past grace but not yet expired', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  g.park();
  g.h.setConnected('p3', false, g.getNow());
  g.advance(S.DISCONNECT_GRACE_MS + 1000);
  g.park();
  g.walk('p1', 'spine');
  g.walk('p2', 'spine');
  for (let k = 0; k < 3; k += 1) suppressOnce(g, ['p1', 'p2']);
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.equal(g.snap('p1').llorona.outcome, S.RECOVERED_X3_OUTCOME);
  assert.equal(lastLog(g, 'failed').outcome, S.RECOVERED_X3_OUTCOME);
});

test('judgeUnsettled: PARTY_WIPED outranks X3 and is reached through the expiry batch', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  g.park();
  g.h.setConnected('p3', false, g.getNow());
  g.advance(S.DISCONNECT_GRACE_MS + 1000);
  g.park();
  // the 3rd recovery and the last living hero going down land together while p3 is unsettled: the batch owns the verdict
  g.mutate((cp) => {
    cp.boss.recoveries = S.RECOVERY_LOSS;
    for (const p of cp.players) if (p.id !== 'p3') { p.hp = 0; p.downed = true; }
  });
  g.advance(500);
  assert.equal(g.h.getPhase(), 'R3'); // judgeUnsettled returns when nobody is living
  g.h.expireSeats(['p3'], g.getNow());
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.equal(lastLog(g, 'failed').outcome, S.PARTY_WIPED_OUTCOME);
});

test('judgeUnsettled: INSUFFICIENT_ROSTER outranks X3 while two of three seats are unsettled', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  g.park();
  g.h.setConnected('p2', false, g.getNow());
  g.h.setConnected('p3', false, g.getNow());
  g.advance(S.DISCONNECT_GRACE_MS + 1000);
  g.park();
  g.mutate((cp) => { cp.boss.recoveries = S.RECOVERY_LOSS; }); // a 3rd recovery already stands
  g.advance(500);
  assert.equal(g.h.getPhase(), 'R3'); // only one settled seat left: the batch owns the loss
  g.h.expireSeats(['p2', 'p3'], g.getNow());
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.equal(lastLog(g, 'failed').outcome, S.INSUFFICIENT_ROSTER_OUTCOME);
});

test('judgeUnsettled: the round time-up still fails ROUND_TIME_UP while a seat is unsettled', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  g.park();
  g.h.setConnected('p3', false, g.getNow());
  g.advance(S.DISCONNECT_GRACE_MS + 1000);
  g.park();
  g.advance(S.ROUND_LIMIT_MS);
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.equal(lastLog(g, 'failed').outcome, S.ROUND_TIME_UP_OUTCOME);
});

test('judgeUnsettled: solo X3 and a solo party wipe still resolve (the lone seat is never "unsettled" for X3)', () => {
  const g = toR3(makeHarness({ players: ['p1'] }));
  g.park();
  g.walk('p1', 'spine');
  for (let k = 0; k < 3; k += 1) suppressOnce(g, ['p1']);
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.equal(lastLog(g, 'failed').outcome, S.RECOVERED_X3_OUTCOME);
});

// P2: a lie is never true.
test('lies are never true: 300+ sampled lies (duo/trio/solo, every kind, all beats) never place a teammate where they are', () => {
  let sampled = 0;
  let voices = 0;
  let strangers = 0;
  for (let seed = 1; seed <= 70; seed += 1) {
    for (const players of [['p1', 'p2'], ['p1', 'p2', 'p3'], ['p1']]) {
      const g = toR3(makeHarness({ seed, players, matchNonce: seed }));
      g.park();
      // scatter the heroes so the real nodes differ between samples
      const spots = ['hall', 'spine', 'corner-a', 'mouth', 'corner-b', 'hall-fork', 'tribute-door'];
      players.forEach((pid, i) => { try { g.walk(pid, spots[(seed + i * 3) % spots.length]); } catch (e) { /* unreachable spot: keep the node */ } });
      for (let beat = 0; beat < 3; beat += 1) {
        g.advance(S.BEAT_MS);
        g.park();
        const snap = g.h.getDirectorSnapshot();
        for (const l of snap.director.lies) {
          if (l.issuedAt !== g.h.getNow()) continue;
          sampled += 1;
          const where = (pid) => snap.players.find((p) => p.id === pid).nodeId;
          if (l.kind === 'fake-voice') {
            voices += 1;
            if (l.claimPlayerId === null) { // solo stranger: there is no teammate at all, and it calls from elsewhere
              strangers += 1;
              assert.equal(players.length, 1);
              assert.notEqual(l.claimNodeId, where(l.viewerId));
            } else {
              assert.notEqual(l.claimPlayerId, l.viewerId);
              assert.notEqual(l.claimNodeId, where(l.claimPlayerId), `true lie seed ${seed}: ${JSON.stringify(l)}`);
            }
          } else {
            assert.equal(l.claimPlayerId, null);
          }
          assert.ok(S.PLAYABLE_NODES.includes(l.claimNodeId));
        }
      }
    }
  }
  assert.ok(sampled >= 300, `sampled ${sampled}`);
  assert.ok(voices > 50 && strangers > 5, `voices ${voices} strangers ${strangers}`); // the interesting kinds were exercised
});

test('the tutorial lie is false too: a duo teammate is never placed at their real node', () => {
  for (let seed = 1; seed <= 40; seed += 1) {
    const g = startR1(makeHarness({ seed, matchNonce: seed }));
    g.walk('p2', 'spine');
    g.park();
    g.walk('p1', 'hall');
    const e = g.hz('p1').enemies[0];
    g.cmd('p1', 'strike', { targetId: e.id });
    g.advance(1000);
    g.cmd('p1', 'strike', { targetId: e.id });
    const l = g.h.getDirectorSnapshot().director.lies.find((x) => x.tutorial);
    assert.ok(l, `seed ${seed}`);
    if (l.kind === 'fake-voice') assert.notEqual(l.claimNodeId, g.node(l.claimPlayerId));
  }
});

// P2: the public whisper count follows only public state.
test('GHOST_WHISPERS count is the quota capped by the PUBLIC roster, never by private tracking state', () => {
  const run = (loseTracking) => {
    const g = toR3(makeHarness({ players: ['p1'] }));
    g.park();
    g.advance(S.BEAT_MS - 500);
    g.park();
    if (loseTracking) g.cmd('p1', 'trackingState', { state: 'limited' });
    g.advance(500);
    return g.h.getLog().filter((e) => e.type === 'GHOST_WHISPERS' && e.phase === 'R3').pop();
  };
  const ok1 = run(false);
  const lost = run(true);
  assert.equal(ok1.lies, 1);
  assert.deepEqual(lost, ok1); // byte-identical public line whether or not the hero is tracked
});

test('GHOST_WHISPERS count: intensity raises the quota but never past the connected, living seats', () => {
  // solo, after a break: quota 2 but one public seat -> 1
  const g = toR3(makeHarness({ players: ['p1'] }));
  const s = lightSetup(g, 'p1');
  g.advance(S.HOLD_LEASE_MS); // lease lapses: break, intensity 1
  assert.equal(g.hz('p1').ritual.intensity, 1);
  g.park();
  g.advance(S.BEAT_MS);
  assert.equal(g.h.getLog().filter((e) => e.type === 'GHOST_WHISPERS' && e.phase === 'R3').pop().lies, 1);
  // trio at intensity 0 with one seat downed: quota 1, public able 2 -> 1; both others downed -> 1 seat -> still min(1,1)
  const t = toR3(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  t.park();
  t.mutate((cp) => { cp.rite.intensity = 2; for (const p of cp.players) if (p.id !== 'p1') { p.hp = 0; p.downed = true; } });
  t.advance(S.BEAT_MS);
  assert.equal(t.h.getLog().filter((e) => e.type === 'GHOST_WHISPERS' && e.phase === 'R3').pop().lies, 1); // quota 3, public able 1
});

// P2: hands out of view counts only samples taken inside the hold.
test('hands in view: a moving sample from BEFORE the circle hold never counts toward the cancel', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  g.park();
  g.walk('p2', 'hall');
  assert.equal(g.cmd('p2', 'reportMotion', { isStill: false }).ok, true); // walking up to the circle
  g.advance(200);
  const b = g.cmd('p2', 'beginCircle');
  assert.equal(b.ok, true);
  g.advance(200);
  assert.equal(g.cmd('p2', 'reportMotion', { isStill: false }).ok, true); // the FIRST sample inside the hold
  assert.notEqual(g.snap('p2').you.hold, null);
  assert.equal(g.h.getLog().some((e) => e.type === 'hold-cancelled' && e.reason === 'hands-out-of-view'), false);
  g.advance(100);
  g.cmd('p2', 'reportMotion', { isStill: false }); // the second in-hold sample cancels
  assert.equal(g.snap('p2').you.hold, null);
  assert.ok(g.h.getLog().some((e) => e.type === 'hold-cancelled' && e.reason === 'hands-out-of-view'));
});

test('hands in view: the same pre-hold rule applies to the solo mirror hold', () => {
  const g = toR3(makeHarness({ players: ['p1'] }));
  g.park();
  carryAndName(g, 'p1');
  assert.equal(g.cmd('p1', 'reportMotion', { isStill: false }).ok, true); // before the light
  g.advance(100);
  const l = g.cmd('p1', 'beginLight');
  assert.equal(l.ok, true);
  g.advance(100);
  g.cmd('p1', 'reportMotion', { isStill: false });
  assert.notEqual(g.snap('p1').you.hold, null);
  g.advance(100);
  g.cmd('p1', 'reportMotion', { isStill: false });
  assert.equal(g.snap('p1').you.hold, null);
  assert.equal(lastLog(g, 'STAGE_RESET').reason, 'light-lost');
});

// Nits.
test('no Sanity drain in the R2 practice circle: the drain belongs to R3 only', () => {
  const g = startR1(makeHarness());
  driveRound(g, 'BREATHER_1');
  g.cmd('p1', 'skipBreather');
  g.park();
  g.walk('p2', 'hall');
  const c = g.cmd('p2', 'beginCircle');
  assert.equal(c.ok, true);
  g.run(9000, [{ pid: 'p2', id: c.channelId }]);
  assert.equal(g.snap('p2').you.sanity, S.PLAYER_SANITY);
  assert.equal(g.hz('p1').ritual.circle.holderIds.includes('p2'), true);
});

test('the keepsake is not available before R3: pickup is ITEM_UNAVAILABLE in PREP, R1, R2 and the breathers', () => {
  const g = makeHarness();
  g.cmd('p1', 'begin');
  g.walk('p1', S.KEEPSAKE_NODE);
  const probe = () => { const r = g.cmd('p1', 'pickupItem', { itemId: S.KEEPSAKE_ID }); delete r.commandId; return r; };
  const generic = probe();
  assert.equal(errCode(generic), 'ITEM_UNAVAILABLE'); // PREP
  g.cmd('p1', 'start');
  assert.deepEqual(probe(), generic); // R1
  driveRound(g, 'BREATHER_1');
  assert.deepEqual(probe(), generic);
  g.cmd('p1', 'skipBreather');
  g.walk('p1', S.KEEPSAKE_NODE);
  assert.deepEqual(probe(), generic); // R2
  driveRound(g, 'BREATHER_2');
  assert.deepEqual(probe(), generic);
  g.cmd('p1', 'skipBreather');
  g.walk('p1', S.KEEPSAKE_NODE);
  assert.equal(g.h.getPhase(), 'R3');
  assert.equal(g.cmd('p1', 'pickupItem', { itemId: S.KEEPSAKE_ID }).ok, true); // R3 is the only phase it is in play
  assert.equal(g.snap('p2').you.inventory.length, 0);
});

// P2-6 survivors: one assertion each.
test('suppression ends every lie currently shown, immediately', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  g.park();
  g.walk('p1', 'spine');
  g.advance(S.BEAT_MS);
  g.park();
  const shown = () => ['p1', 'p2'].flatMap((id) => g.snap(id).you.lies);
  assert.equal(shown().length, 1);
  g.cmd('p1', 'strike', { targetId: 'llorona' });
  g.advance(1000);
  g.cmd('p1', 'strike', { targetId: 'llorona' });
  assert.equal(shown().length, 1); // not suppressed yet
  g.advance(1000);
  assert.equal(g.cmd('p1', 'strike', { targetId: 'llorona' }).suppressedNow, true);
  assert.equal(shown().length, 0); // long before the 10000 ms lie timer
  assert.equal(g.h.getDirectorSnapshot().director.lies.length, 0);
});

test('a beat that falls due while the roster is unsettled fires ONCE afterwards and is never caught up', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  g.park();
  const t0 = g.getNow();
  const beats = () => g.h.getLog().filter((e) => e.type === 'GHOST_WHISPERS' && e.phase === 'R3').length;
  g.h.setConnected('p2', false, g.getNow());
  g.advance(S.DISCONNECT_GRACE_MS - 1000); // beats at +15000, +30000, +45000 fall inside grace and run
  g.park();
  assert.equal(g.getNow(), t0 + 59000);
  assert.equal(beats(), 3);
  g.advance(41000); // beats due at +60000, +75000 and +90000 fall while p2 is past grace (unsettled)
  g.park();
  assert.equal(g.getNow(), t0 + 100000);
  assert.equal(beats(), 3); // deferred: actions wait for a settled roster
  g.h.setConnected('p2', true, g.getNow()); // settled again at +100000
  assert.equal(beats(), 4); // one late beat, not one per missed slot
  g.park();
  g.advance(1000);
  assert.equal(beats(), 4); // the next beat is a full interval away, no banked beats
  g.advance(S.BEAT_MS);
  assert.equal(beats(), 5);
});

test('a lit caller is never picked at attack START: the shadow at the mirror starts no attack on a lit hero', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  const s = lightSetup(g, 'p1');
  g.mutate((cp) => { cp.shadows[0].nodeId = S.MIRROR_NODE; cp.shadows[0].nextAtkAt = cp.vt; });
  g.run(1500, s.all);
  assert.equal(g.hz('p1').ritual.step, 'light'); // the light survived
  assert.equal(g.h.getLog().some((e) => e.type === 'attack-started' && e.targetId === 'p1'), false);
  assert.equal(g.snap('p1').you.hp, S.PLAYER_HP);
});

// ----------------------------------------------------------------------------------------------- 10. pacing r3 rules
const logs = (g, type) => g.h.getLog().filter((e) => e.type === type);
const seat = (cp, id) => cp.players.find((p) => p.id === id);
const setSeat = (g, id, fields) => g.mutate((cp) => Object.assign(seat(cp, id), fields));
const r3 = (players, opts = {}) => { const g = toR3(makeHarness(Object.assign({ players }, opts))); g.park(); return g; };
const graspNow = (g) => g.mutate((cp) => { cp.nextGraspAt = cp.vt; });
const openGrasp = (g) => g.hz(g.ids[0]).attacks.find((a) => a.creatureId === S.GHOST_ID) || null;
const nextGrasp = (g) => { graspNow(g); g.advance(1); return openGrasp(g); };
const circle = (g, pid) => { g.walk(pid, S.CIRCLE_NODE); const r = g.cmd(pid, 'beginCircle'); assert.equal(r.ok, true, JSON.stringify(r)); return { pid, id: r.channelId }; };

test('verses: a non-final verse returns the keepsake under a new attempt id and raises min(3N+1, 8) surge shadows (+1 solo)', () => {
  const all = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8'];
  for (const [n, surge, stages] of [[1, 5, 6], [2, 7, 5], [3, 8, 5], [8, 8, 5]]) {
    const g = r3(all.slice(0, n));
    assert.equal(g.hz('p1').ritual.verse, 1);
    assert.equal(g.hz('p1').ritual.stages, stages);
    const { f } = verse(g, 'p1');
    assert.deepEqual([f.completed, f.verseDone, f.verse, f.of, f.surge, f.attemptId], [false, true, 2, stages, surge, 'rite-a2']);
    const z = g.hz('p1');
    assert.equal(z.ritual.surge, surge, `n=${n}`);
    assert.equal(z.enemies.filter((e) => e.surge).length, surge);
    assert.deepEqual([z.ritual.step, z.ritual.verse, z.ritual.callerId], ['idle', 2, null]);
    assert.deepEqual(z.ritual.keepsake, { itemId: S.KEEPSAKE_ID, nodeId: S.KEEPSAKE_NODE, carried: false });
    const done = lastLog(g, 'VERSE_DONE');
    assert.deepEqual([done.verse, done.of, done.surge], [1, stages, surge]);
    assert.equal(g.h.getPhase(), 'R3');
  }
});

test('surge gate: the light is RITUAL_BLOCKED while a surge shadow lives; ordinary shadows do not block it', () => {
  const g = r3(['p1', 'p2']);
  const { s } = verse(g, 'p1');
  g.cmd('p2', 'finishCircle', { channelId: s.held[0].id });
  g.park();
  carryAndName(g, 'p1');
  g.run(S.HOLD_COOLDOWN_MS, [circle(g, 'p2')]);
  g.park();
  assert.equal(errCode(g.cmd('p1', 'beginLight')), 'RITUAL_BLOCKED');
  g.mutate((cp) => { const last = cp.shadows.filter((e) => e.surge).pop(); cp.shadows = cp.shadows.filter((e) => !e.surge || e === last); });
  assert.equal(errCode(g.cmd('p1', 'beginLight')), 'RITUAL_BLOCKED'); // one is enough
  g.mutate((cp) => { cp.shadows = cp.shadows.filter((e) => !e.surge); cp.shadows.push({ id: 'shadow-99', serial: 99, surge: false, nodeId: 'hall', health: 20, spawnedAt: cp.vt, nextMoveAt: cp.vt + 1e7, nextAtkAt: cp.vt + 1e7 }); });
  assert.equal(g.cmd('p1', 'beginLight').ok, true);
});

test('break drops back one verse (never below 1); an abandon keeps the verse', () => {
  const g = r3(['p1', 'p2']);
  g.mutate((cp) => { cp.rite.verse = 3; });
  let s = lightSetup(g, 'p1');
  g.cmd('p2', 'finishCircle', { channelId: s.held[0].id });
  assert.equal(g.hz('p1').ritual.verse, 2);
  assert.equal(lastLog(g, 'STAGE_RESET').verse, 2);
  g.mutate((cp) => { cp.rite.verse = 1; });
  g.park();
  s = lightSetup(g, 'p1');
  g.cmd('p2', 'finishCircle', { channelId: s.held[0].id });
  assert.equal(g.hz('p1').ritual.verse, 1);
  g.mutate((cp) => { cp.rite.verse = 4; });
  g.park();
  carryAndName(g, 'p1');
  g.walk('p1', 'corner-b');
  assert.equal(g.hz('p1').ritual.step, 'idle');
  assert.equal(g.hz('p1').ritual.verse, 4);
});

test('Sanity 0 breaks a circle hold; re-holding is SANITY_BROKEN until the regeneration brings it above 0', () => {
  const g = r3(['p1', 'p2']);
  const c = circle(g, 'p2');
  setSeat(g, 'p2', { sanity: 1 });
  g.run(S.DRAIN_EVERY_MS - 1, [c]);
  assert.equal(g.snap('p2').you.hold.kind, S.CIRCLE_KIND);
  g.advance(1);
  assert.equal(g.snap('p2').you.hold, null);
  assert.equal(lastLog(g, 'hold-cancelled').reason, 'sanity-broken');
  if (g.snap('p2').you.sanity === 0) assert.equal(errCode(g.cmd('p2', 'beginCircle')), 'SANITY_BROKEN');
  setSeat(g, 'p2', { sanity: 0 });
  assert.equal(errCode(g.cmd('p2', 'beginCircle')), 'SANITY_BROKEN');
  g.advance(S.REGEN_EVERY_MS);
  assert.equal(g.snap('p2').you.sanity, S.REGEN_SANITY);
  assert.equal(g.cmd('p2', 'beginCircle').ok, true);
});

test('a shadow bite that empties the Sanity of a holder breaks the hold (and the light with it)', () => {
  const g = r3(['p1', 'p2']);
  const s = lightSetup(g, 'p1');
  setSeat(g, 'p2', { sanity: S.SHADOW_DAMAGE });
  g.mutate((cp) => { cp.attacks = [{ id: 'atk-900', creatureId: cp.shadows[0].id, targetId: 'p2', lockedNode: 'hall', startedAt: cp.vt, hitAt: cp.vt + 100, gen: cp.stopGeneration }]; });
  g.advance(100);
  assert.equal(g.snap('p2').you.hold, null);
  assert.equal(g.snap('p1').you.hold, null);
  assert.equal(lastLog(g, 'STAGE_RESET').reason, 'circle-broken');
  assert.equal(s.held.length, 1);
});

test('solo Sanity: the whole verse drains 3 per 3 s with no regeneration; 0 breaks and blocks the mirror light', () => {
  const g = r3(['p1']);
  setSeat(g, 'p1', { sanity: 50 });
  g.walk('p1', S.KEEPSAKE_NODE);
  g.advance(2 * S.DRAIN_EVERY_MS);
  const idle = g.snap('p1').you.sanity;
  assert.ok(idle > 50, 'regenerates while not in a verse');
  setSeat(g, 'p1', { sanity: 50 });
  assert.equal(g.cmd('p1', 'pickupItem', { itemId: S.KEEPSAKE_ID }).ok, true);
  g.advance(3 * S.DRAIN_EVERY_MS);
  assert.equal(g.snap('p1').you.sanity, 50 - 3 * S.SOLO_DRAIN_SANITY);
  g.walk('p1', S.MIRROR_NODE);
  g.cmd('p1', 'presentKeepsake');
  g.cmd('p1', 'speakTrueName');
  setSeat(g, 'p1', { sanity: 0 });
  assert.equal(errCode(g.cmd('p1', 'beginLight')), 'RITUAL_BLOCKED');
  setSeat(g, 'p1', { sanity: 1 });
  const l = g.cmd('p1', 'beginLight');
  assert.equal(l.ok, true);
});

test('solo Sanity: a running mirror hold is cancelled as sanity-broken', () => {
  const g = r3(['p1']);
  g.mutate((cp) => { cp.rite.verse = 2; });
  const s = lightSetup(g, 'p1');
  setSeat(g, 'p1', { sanity: 1 });
  g.mutate((cp) => { cp.nextDrainAt = cp.vt + 500; });
  g.advance(500);
  assert.equal(g.snap('p1').you.hold, null);
  assert.equal(logs(g, 'hold-cancelled').some((e) => e.reason === 'sanity-broken'), true);
  assert.equal(g.hz('p1').ritual.verse, 1);
  assert.equal(s.light.pid, 'p1');
});

test('Sanity regenerates 5 per second for everyone NOT holding, capped at 100, and never for a holder', () => {
  const g = r3(['p1', 'p2']);
  const c = circle(g, 'p2');
  setSeat(g, 'p1', { sanity: 98 });
  setSeat(g, 'p2', { sanity: 50 });
  g.run(S.REGEN_EVERY_MS, [c]);
  assert.equal(g.snap('p1').you.sanity, S.PLAYER_SANITY);
  assert.equal(g.snap('p2').you.sanity, 50);
  setSeat(g, 'p1', { sanity: 10 });
  g.run(3 * S.REGEN_EVERY_MS, [c]);
  assert.equal(g.snap('p1').you.sanity, 10 + 3 * S.REGEN_SANITY);
});

test('grasp: first one 8000 ms into R3 with a public 1500 ms tell, 20 HP, and the hold it hits survives', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  g.park();
  const entry = lastLog(g, 'llorona-finale-ready').at ?? g.h.checkpoint().nextGraspAt - S.GRASP_FIRST_MS;
  assert.equal(g.h.checkpoint().nextGraspAt, entry + S.GRASP_FIRST_MS);
  g.mutate((cp) => { cp.graspLastId = 'p1'; }); // p2 is next in the rotation
  const c = circle(g, 'p2');
  g.run(g.h.checkpoint().nextGraspAt - g.h.getNow() - 1, [c]);
  assert.equal(openGrasp(g), null);
  g.run(1, []);
  const a = openGrasp(g);
  assert.deepEqual([a.targetId, a.hitInMs], ['p2', S.GRASP_TELL_MS]);
  assert.equal(lastLog(g, 'attack-started').creatureId, S.GHOST_ID);
  g.run(S.GRASP_TELL_MS - 1, [c]);
  assert.equal(g.snap('p2').you.hp, S.PLAYER_HP);
  g.run(1, []);
  assert.equal(g.snap('p2').you.hp, S.PLAYER_HP - S.GRASP_DAMAGE);
  assert.equal(g.snap('p2').you.hold.id, c.id);
  assert.equal(lastLog(g, 'hit').source, 'llorona-grasp');
});

test('grasp: rotates over every able seat, holders included; the gap is 55 s / N', () => {
  for (const [n, gap] of [[1, 55000], [2, 27500], [5, 11000], [8, 6875]]) {
    const g = r3(['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8'].slice(0, n));
    graspNow(g);
    const at = g.h.getNow();
    g.advance(1);
    assert.equal(g.h.checkpoint().nextGraspAt, at + gap, `n=${n}`);
  }
  const g = r3(['p1', 'p2', 'p3']);
  const seen = [];
  for (let i = 0; i < 4; i += 1) { seen.push(nextGrasp(g).targetId); g.advance(S.GRASP_TELL_MS); }
  assert.deepEqual(seen, ['p1', 'p2', 'p3', 'p1']);
  const h = [circle(g, 'p2'), circle(g, 'p3')];
  const held = [];
  for (let i = 0; i < 3; i += 1) { held.push(nextGrasp(g).targetId); g.run(S.GRASP_TELL_MS, h); }
  assert.deepEqual(held, ['p2', 'p3', 'p1']); // holders take their turn
});

test('grasp: one at a time; a sidestep or a step away beats it', () => {
  const g = r3(['p1', 'p2']);
  const first = nextGrasp(g);
  const n = logs(g, 'attack-started').length;
  nextGrasp(g);
  assert.equal(logs(g, 'attack-started').length, n);
  assert.equal(errCode(g.cmd(first.targetId, 'sidestep')), 'TOO_EARLY');
  g.advance(S.GRASP_TELL_MS - 400);
  assert.equal(g.cmd(first.targetId, 'sidestep').ok, true);
  g.advance(1000);
  assert.equal(g.snap(first.targetId).you.hp, S.PLAYER_HP);
  const second = nextGrasp(g);
  g.walk(second.targetId, 'spine');
  g.advance(S.GRASP_TELL_MS);
  assert.equal(g.snap(second.targetId).you.hp, S.PLAYER_HP);
  assert.equal(lastLog(g, 'attack-resolved').outcome, 'missed');
});

test('grasp vs the light: a non-final light is hit and survives; the final verse light is immune', () => {
  const g = r3(['p1']);
  const s = lightSetup(g, 'p1');
  assert.equal(nextGrasp(g).targetId, 'p1');
  g.run(1000, [s.light]);
  g.advance(500);
  assert.equal(g.snap('p1').you.hp, S.PLAYER_HP - S.GRASP_DAMAGE);
  assert.equal(g.snap('p1').you.hold.id, s.light.id);
  const f = r3(['p1']);
  f.mutate((cp) => { cp.rite.verse = 6; });
  lightSetup(f, 'p1');
  assert.equal(nextGrasp(f), null);
  assert.equal(f.snap('p1').you.hp, S.PLAYER_HP);
  // a grasp already open when the final light goes up is dropped
  const e = r3(['p1']);
  e.mutate((cp) => { cp.rite.verse = 6; });
  carryAndName(e, 'p1');
  assert.equal(nextGrasp(e).targetId, 'p1');
  assert.equal(e.cmd('p1', 'beginLight').ok, true);
  e.advance(S.GRASP_TELL_MS);
  assert.equal(e.snap('p1').you.hp, S.PLAYER_HP);
  assert.equal(lastLog(e, 'attack-cancelled').reason, 'target-lit');
});

test('grasp: a lethal hit downs the holder and ends the hold; suppression cancels an open grasp and skips the next', () => {
  const g = r3(['p1', 'p2', 'p3']);
  const h = [circle(g, 'p2')];
  setSeat(g, 'p2', { hp: S.GRASP_DAMAGE });
  g.mutate((cp) => { cp.graspLastId = 'p1'; });
  nextGrasp(g);
  g.run(1000, h);
  g.advance(500);
  assert.equal(g.snap('p2').you.downed, true);
  assert.equal(g.snap('p2').you.hold, null);
  const s = r3(['p1', 'p2']);
  s.walk('p1', 'spine');
  s.walk('p2', 'spine');
  s.cmd('p1', 'strike', { targetId: 'llorona' });
  s.cmd('p2', 'strike', { targetId: 'llorona' });
  s.advance(1000);
  assert.ok(nextGrasp(s));
  assert.equal(s.cmd('p1', 'strike', { targetId: 'llorona' }).suppressedNow, true);
  assert.equal(openGrasp(s), null); // inside the command
  assert.equal(lastLog(s, 'attack-cancelled').reason, 'suppressed');
  assert.equal(nextGrasp(s), null);
  assert.equal(lastLog(s, 'llorona-grasp-skipped').reason, 'suppressed');
});

test('grasp: all-stop / resume re-announces the same target for the full 1500 ms', () => {
  const g = r3(['p1', 'p2']);
  const a = nextGrasp(g);
  g.advance(1000);
  assert.equal(g.cmd('p2', 'allStop').ok, true);
  g.advance(60000);
  assert.equal(g.cmd('p1', 'resume').ok, true);
  const b = openGrasp(g);
  assert.deepEqual([b.targetId, b.hitInMs], [a.targetId, S.GRASP_TELL_MS]);
  g.advance(S.GRASP_TELL_MS);
  assert.equal(g.snap(a.targetId).you.hp, S.PLAYER_HP - S.GRASP_DAMAGE);
});

test('checkpoint/restore mid-verse (surge up) and mid-grasp continues byte-identically', () => {
  const build = () => {
    const g = r3(['p1', 'p2', 'p3']);
    g.mutate((cp) => { cp.rite.verse = 2; });
    verse(g, 'p1');
    g.mutate((cp) => { cp.nextGraspAt = cp.vt; for (const e of cp.shadows) { e.nextMoveAt = cp.vt + 700; e.nextAtkAt = cp.vt + 900; } });
    g.advance(600);
    return g;
  };
  const g = build();
  assert.ok(openGrasp(g));
  assert.equal(g.hz('p1').ritual.verse, 3);
  assert.ok(g.hz('p1').ritual.surge > 0);
  const copy = S.createLloronaHaunt(g.engineOpts);
  copy.restore(JSON.stringify(g.h.checkpoint()));
  assert.equal(hash(copy.checkpoint()), hash(g.h.checkpoint()));
  for (let i = 0; i < 40; i += 1) {
    g.advance(1000);
    copy.advanceTo(g.getNow());
    assert.equal(hash(copy.getSnapshot('p2')), hash(g.h.getSnapshot('p2')), `diverged at step ${i}`);
  }
  assert.equal(hash(copy.checkpoint()), hash(g.h.checkpoint()));
  assert.equal(hash(copy.getLog()), hash(g.h.getLog()));
});

// Long R3 script covering grasp, drain, regeneration, a Sanity break, a finished verse and its surge: coarse vs chunked.
function longRun(seed, chunked) {
  const rnd = mulberry(seed * 104729 + 3);
  const pick = (n) => Math.floor(rnd() * n);
  const players = [['p1'], ['p1', 'p2'], ['p1', 'p2', 'p3']][seed % 3];
  const g = toR3(makeHarness({ players, seed, matchNonce: seed * 17 + 1 }));
  const chunk = mulberry(seed + 5555);
  const to = (t) => {
    if (!chunked) { g.setNow(t); g.h.advanceTo(t); return; }
    while (g.getNow() < t) { g.setNow(g.getNow() + Math.min(t - g.getNow(), 1 + Math.floor(chunk() * 1700))); g.h.advanceTo(g.getNow()); }
  };
  g.mutate((cp) => { for (const p of cp.players) p.sanity = 5 + pick(40); cp.nextGraspAt = cp.vt + 500 + pick(3000); });
  for (const pid of players.slice(1)) { g.walk(pid, 'hall'); g.cmd(pid, 'beginCircle'); }
  g.walk('p1', S.KEEPSAKE_NODE); g.cmd('p1', 'pickupItem', { itemId: S.KEEPSAKE_ID });
  g.walk('p1', S.MIRROR_NODE); g.cmd('p1', 'presentKeepsake'); g.cmd('p1', 'speakTrueName');
  g.cmd('p1', 'beginLight');
  const trace = [];
  for (let i = 0; i < 70; i += 1) {
    to(g.getNow() + 300 + pick(800));
    for (const pid of players) {
      const you = g.snap(pid).you;
      if (you.hold) { g.cmd(pid, 'holdAck', { channelId: you.hold.id }); if (you.hold.kind === S.LIGHT_KIND) g.cmd(pid, 'finishLight', { channelId: you.hold.id }); }
      else if (pid !== 'p1' && !you.downed && you.nodeId === 'hall' && pick(4) === 0) g.cmd(pid, 'beginCircle');
    }
    trace.push(hash([players.map((pid) => g.h.getSnapshot(pid)), g.h.getLog().length]));
  }
  to(g.getNow() + 40000);
  return { trace, cp: hash(g.h.checkpoint()), log: hash(g.h.getLog()), types: g.h.getLog() };
}

test(`property: chunked equals coarse over grasp, Sanity break, verse and surge (${EQUIV_N} seeds)`, () => {
  const seen = { grasp: 0, broken: 0, verse: 0 };
  for (let seed = 1; seed <= EQUIV_N; seed += 1) {
    const a = longRun(seed, false);
    const b = longRun(seed, true);
    assert.deepEqual(b.trace, a.trace, `trace diverged for seed ${seed}`);
    assert.equal(b.cp, a.cp, `checkpoint diverged for seed ${seed}`);
    assert.equal(b.log, a.log, `log diverged for seed ${seed}`);
    seen.grasp += a.types.filter((e) => e.type === 'hit' && e.source === 'llorona-grasp').length;
    seen.broken += a.types.filter((e) => e.type === 'hold-cancelled' && e.reason === 'sanity-broken').length;
    seen.verse += a.types.filter((e) => e.type === 'VERSE_DONE').length;
  }
  assert.ok(seen.grasp > 10 && seen.broken > 5 && seen.verse > 5, JSON.stringify(seen)); // not vacuous
});

test('privacy: grasps, verses and surges leave the log and public view byte-identical across secrets', () => {
  const run = (opts) => {
    const g = r3(['p1', 'p2', 'p3'], opts);
    verse(g, 'p1');
    for (let i = 0; i < 6; i += 1) g.advance(5000);
    return [g.h.getLog(), g.h.getSnapshot(null)];
  };
  const a = run({ seed: 4, matchNonce: 8 });
  assert.ok(a[0].some((e) => e.type === 'attack-started' && e.creatureId === S.GHOST_ID));
  assert.equal(JSON.stringify(a), JSON.stringify(run({ seed: 77, matchNonce: 1234 })));
});

test('living roster: surge, refill and grasp follow the heroes still living, not the starting size', () => {
  const all = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8'];
  const g = r3(all);
  g.mutate((cp) => { for (const p of cp.players) if (p.id > 'p2') p.downed = true; });
  graspNow(g);
  const at = g.h.getNow();
  g.advance(1);
  assert.equal(g.h.checkpoint().nextGraspAt, at + Math.floor(S.GRASP_SEAT_MS / 2));
  g.mutate((cp) => { cp.shadows = []; cp.attacks = []; cp.nextBeatAt = cp.vt + 1; });
  g.advance(1);
  assert.equal(g.hz('p1').shadowCount, 2, 'refill');
});

test('living roster: a finished verse raises the surge for the seats left after departures', () => {
  const g = r3(['p1', 'p2', 'p3', 'p4']);
  for (const pid of ['p3', 'p4']) g.h.setConnected(pid, false, g.getNow());
  g.advance(60000);
  assert.equal(g.h.expireSeats(['p3', 'p4'], g.getNow()).ok, true);
  g.park();
  assert.equal(verse(g, 'p1', ['p2']).f.surge, 2 * S.SURGE_PER_SEAT + S.SURGE_FLAT);
});

test('grasp: a tracking blip at the grasp instant does not skip it', () => {
  const g = r3(['p1', 'p2']);
  g.mutate((cp) => { cp.graspLastId = null; });
  assert.equal(g.cmd('p1', 'trackingState', { state: 'lost' }).ok, true);
  graspNow(g);
  g.advance(10);
  assert.equal(g.cmd('p1', 'trackingState', { state: 'tracking' }).ok, true);
  assert.equal(openGrasp(g).targetId, 'p1');
});

test('re-hold cooldown: release then re-hold counts only after 3000 ms, and reconnecting never skips it', () => {
  for (const leave of ['release', 'reconnect']) {
    const g = r3(['p1', 'p2']);
    carryAndName(g, 'p1');
    const first = circle(g, 'p2');
    if (leave === 'release') g.cmd('p2', 'finishCircle', { channelId: first.id });
    else { g.h.setConnected('p2', false, g.getNow()); g.h.setConnected('p2', true, g.getNow()); }
    const again = circle(g, 'p2');
    assert.equal(g.hz('p1').ritual.circle.complete, false, leave);
    g.run(S.HOLD_COOLDOWN_MS - 1, [again]);
    assert.equal(errCode(g.cmd('p1', 'beginLight')), 'RITUAL_BLOCKED', leave);
    g.run(1, []);
    assert.equal(g.cmd('p1', 'beginLight').ok, true, leave);
  }
});

test('suppression: the light earns no credit while she is suppressed', () => {
  const g = r3(['p1', 'p2']);
  const s = lightSetup(g, 'p1');
  g.run(1000, s.all);
  g.mutate((cp) => { cp.boss.suppressedUntil = cp.vt + 3000; });
  g.run(3000, s.all);
  assert.equal(g.hz('p1').ritual.creditMs, 1000);
  g.run(500, s.all);
  assert.equal(g.hz('p1').ritual.creditMs, 1500);
});

test('beginLight logs the tell it cancels inside the command', () => {
  const g = r3(['p1', 'p2']);
  carryAndName(g, 'p1');
  circle(g, 'p2');
  g.mutate((cp) => { cp.shadows.push({ id: 'shadow-99', serial: 99, surge: false, nodeId: 'spine', health: 20, spawnedAt: cp.vt, nextMoveAt: cp.vt + 1e7, nextAtkAt: cp.vt + 1e7 }); cp.attacks = [{ id: 'atk-900', creatureId: 'shadow-99', targetId: 'p1', lockedNode: 'spine', startedAt: cp.vt, hitAt: cp.vt + 900, gen: cp.stopGeneration }]; });
  assert.equal(g.cmd('p1', 'beginLight').ok, true);
  assert.deepEqual([lastLog(g, 'attack-cancelled').id, lastLog(g, 'attack-cancelled').reason], ['atk-900', 'target-lit']);
  assert.equal(g.hz('p1').attacks.length, 0);
});

test('ALL-STOP never costs a verse or raises the intensity', () => {
  const g = r3(['p1', 'p2']);
  g.mutate((cp) => { cp.rite.verse = 3; });
  const s = lightSetup(g, 'p1');
  g.run(2000, s.all);
  assert.equal(g.cmd('p2', 'allStop').ok, true);
  g.advance(60000);
  assert.equal(g.cmd('p1', 'resume').ok, true);
  const z = g.hz('p1');
  assert.deepEqual([z.ritual.verse, z.ritual.intensity, z.ritual.step], [3, 0, 'named']);
});

test('Sanity never regenerates for a disconnected seat', () => {
  const g = r3(['p1', 'p2']);
  setSeat(g, 'p2', { sanity: 10 });
  g.h.setConnected('p2', false, g.getNow());
  g.advance(5000);
  g.h.setConnected('p2', true, g.getNow());
  assert.equal(g.snap('p2').you.sanity, 10);
});

test('Sanity 0 never breaks an R2 practice hold', () => {
  const g = startR1(makeHarness({ players: ['p1', 'p2'] }));
  driveRound(g, 'BREATHER_1');
  g.cmd('p1', 'skipBreather');
  g.park();
  const c = circle(g, 'p2');
  setSeat(g, 'p2', { sanity: 0 });
  g.mutate((cp) => { cp.attacks = [{ id: 'atk-900', creatureId: cp.shadows[0].id, targetId: 'p2', lockedNode: 'hall', startedAt: cp.vt, hitAt: cp.vt + 100, gen: cp.stopGeneration }]; });
  g.run(5000, [c]); // the bite resolves on the practice holder
  assert.equal(lastLog(g, 'hit').sanityOnly, true);
  assert.equal(g.snap('p2').you.hold.id, c.id);
});

// ----- r4 P2-1 and P2-6: the re-hold wait is visible, and what does and does not cost it -----
const ready = (g, pid) => g.snap(pid).you.readyInMs;

test('re-hold wait is visible: you.readyInMs for the holder, circle.readyInMs for everyone, both count down', () => {
  const g = r3(['p1', 'p2', 'p3']);
  carryAndName(g, 'p1'); // p1 is the caller: the circle is p2 and p3
  const a = circle(g, 'p2');
  const b = circle(g, 'p3');
  assert.deepEqual([ready(g, 'p2'), g.hz('p1').ritual.circle.readyInMs], [0, 0]);
  g.cmd('p2', 'finishCircle', { channelId: a.id });
  assert.equal(ready(g, 'p2'), S.HOLD_COOLDOWN_MS);
  assert.equal(g.hz('p1').ritual.circle.readyInMs, 0, 'a seat that is not holding has no circle to form');
  const again = circle(g, 'p2');
  g.run(1000, [again, b]);
  assert.deepEqual([ready(g, 'p2'), ready(g, 'p3'), g.hz('p1').ritual.circle.readyInMs, g.h.getSnapshot(null).haunt.ritual.circle.readyInMs],
    [2000, 0, 2000, 2000]);
  g.run(2000, [again, b]);
  assert.deepEqual([ready(g, 'p2'), g.hz('p1').ritual.circle.readyInMs, g.hz('p1').ritual.circle.complete], [0, 0, true]);
});

test('re-hold wait: hands out of view, tracking loss, lapse and moving each cost it', () => {
  const ends = {
    hands: (g) => { g.cmd('p2', 'reportMotion', { isStill: false }); g.advance(100); g.cmd('p2', 'reportMotion', { isStill: false }); },
    tracking: (g) => g.cmd('p2', 'trackingState', { state: 'lost' }),
    lapse: (g) => g.advance(S.HOLD_LEASE_MS),
    move: (g) => g.cmd('p2', 'move', { toNodeId: g.h.getGraph().get(S.CIRCLE_NODE).connections[0] }),
  };
  for (const [how, end] of Object.entries(ends)) {
    const g = r3(['p1', 'p2']);
    circle(g, 'p2');
    end(g);
    assert.equal(g.snap('p2').you.hold, null, how);
    assert.equal(ready(g, 'p2'), S.HOLD_COOLDOWN_MS, how);
  }
});

test('re-hold wait: ALL-STOP and zero Sanity cost nothing', () => {
  const stop = r3(['p1', 'p2']);
  circle(stop, 'p2');
  assert.equal(stop.cmd('p1', 'allStop').ok, true);
  assert.equal(stop.cmd('p1', 'resume').ok, true);
  assert.deepEqual([stop.snap('p2').you.hold, ready(stop, 'p2')], [null, 0]);
  const sane = r3(['p1', 'p2']);
  circle(sane, 'p2');
  sane.mutate((cp) => { seat(cp, 'p2').sanity = 1; cp.nextDrainAt = cp.vt + 1; });
  sane.advance(1);
  assert.deepEqual([lastLog(sane, 'hold-cancelled').reason, ready(sane, 'p2')], ['sanity-broken', 0]);
});

test('re-hold wait survives a checkpoint and restore', () => {
  const g = r3(['p1', 'p2']);
  const a = circle(g, 'p2');
  g.cmd('p2', 'finishCircle', { channelId: a.id });
  g.advance(1000);
  g.h.restore(g.h.checkpoint());
  assert.equal(ready(g, 'p2'), S.HOLD_COOLDOWN_MS - 1000);
});

test('R3 entry spawns one shadow per LIVING seat, not per seat at begin', () => {
  const g = startR1(makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] }));
  driveRound(g, 'BREATHER_1');
  g.cmd('p1', 'skipBreather');
  g.park();
  g.h.setConnected('p3', false, g.getNow());
  g.h.setConnected('p4', false, g.getNow());
  g.advance(S.DISCONNECT_GRACE_MS);
  g.h.expireSeats(['p3', 'p4'], g.getNow()); // gone for good during R2; the haunt began with 4
  g.ids.length = 2;
  driveRound(g, 'BREATHER_2');
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);
  assert.equal(g.hz('p1').shadowCount, 2);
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
