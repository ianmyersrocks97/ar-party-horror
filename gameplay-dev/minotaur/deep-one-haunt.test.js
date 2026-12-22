'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const S = require('./deep-one-haunt.js');

const hash = (x) => crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const EQUIV_N = Math.max(50, Number(process.env.DEEP_ONE_EQUIV_N) || 50);
const PACE_N = Math.max(40, Number(process.env.DEEP_ONE_PACE_N) || 40);
const GUESS_N = Math.max(2000, Number(process.env.DEEP_ONE_GUESS_N) || 2000);
const ROOM = 'minotaur-room-a';
const RITUAL_CMDS = ['beginLight', 'finishLight', 'beginMirror', 'finishMirror'];
const FAR = 1e9;
const idsOf = (n) => Array.from({ length: n }, (_, i) => `p${i + 1}`);

// ----------------------------------------------------------------------------------------------- harness
function makeHarness(opts = {}) {
  const startAt = opts.startAt ?? 1000;
  const ids = opts.players || ['p1', 'p2'];
  const engineOpts = { roomId: ROOM, seed: opts.seed ?? 42, startAt, matchNonce: opts.matchNonce ?? 11 };
  const h = S.createDeepOneHaunt(engineOpts);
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
  g.rit = () => h.getSnapshot(null).haunt.ritual;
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
  // Park the husks and silence the Undertow, Tide and refill so a scenario runs alone.
  g.quiet = () => g.mutate((cp) => {
    for (const e of cp.shadows) { e.nodeId = 'corner-a'; e.nextMoveAt = cp.vt + FAR; e.nextAtkAt = cp.vt + FAR; }
    cp.attacks = [];
    cp.nextBeatAt = cp.vt + FAR;
    if (cp.rite.nextUndertowAt !== null) cp.rite.nextUndertowAt = cp.vt + FAR;
    if (cp.rite.tideAt !== null) cp.rite.tideAt = cp.vt + FAR;
    cp.rite.floodAt = null;
    cp.rite.floodUntil = null;
  });
  g.surfaceNow = () => { if (!g.rit().surfaced) { g.mutate((cp) => { cp.rite.surfaceAt = cp.vt + 1; }); g.advance(1); } };
  return g;
}

function startR1(g) {
  assert.equal(g.cmd(g.ids[0], 'begin').ok, true);
  assert.equal(g.cmd(g.ids[0], 'start').ok, true);
  assert.equal(g.h.getPhase(), 'R1');
  return g;
}
const clearWave = (g, fn) => { g.mutate((cp) => { cp.shadows = []; cp.attacks = []; if (fn) fn(cp); }); g.advance(1); };
function toR2(g) {
  startR1(g);
  clearWave(g);
  assert.equal(g.cmd(g.ids[0], 'skipBreather').ok, true);
  return g;
}
function toR3(g) {
  toR2(g);
  clearWave(g, (cp) => { cp.rd.wave = 2; cp.rite.practiceDone = true; });
  assert.equal(g.cmd(g.ids[0], 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R3');
  return g;
}

const ok = (r) => { assert.equal(r.ok, true, JSON.stringify(r)); return r; };
const errCode = (r) => (r.error ? r.error.code : null);
const lastLog = (g, type) => g.h.getLog().filter((e) => e.type === type).pop();
const logs = (g, type) => g.h.getLog().filter((e) => e.type === type);
const pub = (g) => g.h.getSnapshot(null);
const truth = (g) => g.h.getDirectorSnapshot().director.trueCardId;
const wrongCard = (g) => S.CARDS.find((c) => c.id !== truth(g) && !g.rit().struck?.includes(c.id) && !(g.rit().cards.find((x) => x.id === c.id) || {}).struck).id;

function hold(g, pid, kind, extra) {
  const node = { beginCircle: S.CIRCLE_NODE, beginLight: S.MIRROR_NODE, beginMirror: S.MIRROR_NODE }[kind];
  if (kind === 'beginLight' ? !['spine', g.rit().poolNodeId].includes(g.node(pid)) : g.node(pid) !== node) g.walk(pid, node);
  const r = ok(g.cmd(pid, kind, extra));
  return { pid, id: r.channelId };
}

// One reading by `reader` (the second seat holds the circle in multiplayer), then the elder dives.
function readOnce(g, reader = 'p1') {
  g.surfaceNow();
  const lure = g.ids.length > 1 ? g.ids.find((i) => i !== reader) : null;
  const held = [];
  if (lure) held.push(g.snap(lure).you.hold ? { pid: lure, id: g.snap(lure).you.hold.id } : hold(g, lure, 'beginCircle'));
  const light = hold(g, reader, 'beginLight');
  g.run(S.READ_MS, [...held, light]);
  ok(g.cmd(reader, 'finishLight', { channelId: light.id }));
  if (lure) { // release the lure without its cooldown so the scenario takes no extra time
    ok(g.cmd(lure, 'cancel', { channelId: held[0].id }));
    g.mutate((cp) => { cp.players.find((p) => p.id === lure).holdCdUntil = null; });
  }
}

// R3, quiet, three readings done and the elder surfaced with naming open.
function toFinale(g, reader = 'p1') {
  toR3(g);
  g.quiet();
  for (let i = 0; i < 3; i += 1) readOnce(g, reader);
  g.surfaceNow();
  assert.equal(g.rit().namingOpen, true);
  return g;
}

// Roles: p1 reads and lights, p2 speaks, the rest hold the circle. Solo: p1 does the one combined hold.
function finaleSetup(g, card, o = {}) {
  const solo = g.ids.length === 1;
  const speaker = o.speaker || (solo ? 'p1' : 'p2');
  const lightId = o.light || 'p1';
  const support = [];
  if (!solo) {
    support.push(g.snap(lightId).you.hold ? { pid: lightId, id: g.snap(lightId).you.hold.id } : hold(g, lightId, 'beginLight'));
    const spare = g.ids.filter((i) => i !== speaker && i !== lightId);
    for (const id of spare.slice(spare.length - g.rit().circle.required)) {
      support.push(g.snap(id).you.hold ? { pid: id, id: g.snap(id).you.hold.id } : hold(g, id, 'beginCircle'));
    }
  }
  const mirror = hold(g, speaker, 'beginMirror', { cardId: card || truth(g) });
  return { mirror, light: support[0] || null, circles: support.slice(1), support, all: [mirror, ...support], speaker };
}

function speak(g, card, o) {
  const s = finaleSetup(g, card, o);
  g.run(S.MIRROR_MS, s.all);
  return { s, r: g.cmd(s.speaker, 'finishMirror', { channelId: s.mirror.id }) };
}

// After a wrong card: the elder comes back and every support hold is let go and re-taken cleanly.
function resurface(g) {
  for (const id of g.ids) { const hd = g.snap(id).you.hold; if (hd) g.cmd(id, 'cancel', { channelId: hd.id }); }
  g.surfaceNow();
  g.advance(S.HOLD_COOLDOWN_MS);
}

// ----------------------------------------------------------------------------------------------- 1. setup
test('setup: solo is declared "solo: hard" in the lobby and at begin; boss 100 solo / 200 party', () => {
  const g = makeHarness({ players: ['p1'] });
  assert.equal(g.hz().soloNotice, 'solo: hard');
  assert.equal(pub(g).deepOne.maxHp, 100);
  assert.equal(ok(g.cmd('p1', 'begin')).soloNotice, 'solo: hard');
  assert.equal(g.hz().soloNotice, 'solo: hard');
  const duo = makeHarness();
  assert.equal(ok(duo.cmd('p1', 'begin')).soloNotice, null);
  assert.equal(pub(duo).deepOne.maxHp, 200);
});

test('setup: quotas by retained seats; begin/start errors; altered layout; PREP expiry rebuilds the lobby', () => {
  assert.deepEqual(S.quotasFor(1), { seats: 1, finale: 'solo-combined', readingCircle: 0, lightHolders: 0, circleHolders: 0 });
  assert.equal(S.quotasFor(2).circleHolders, 0);
  assert.equal(S.quotasFor(8).circleHolders, 5);
  const g = makeHarness({ players: idsOf(3) });
  assert.equal(errCode(g.cmd('p2', 'begin')), 'NOT_HOST');
  g.h.setConnected('p2', false, g.getNow());
  assert.equal(errCode(g.cmd('p1', 'begin')), 'SEATS_NOT_CONNECTED');
  g.h.setConnected('p2', true, g.getNow());
  ok(g.cmd('p1', 'begin'));
  assert.equal(errCode(g.cmd('p1', 'begin')), 'WRONG_PHASE');
  const before = g.h.checkpoint().opts.matchNonce;
  g.h.setConnected('p3', false, g.getNow());
  g.advance(S.DISCONNECT_GRACE_MS + 1);
  assert.equal(g.h.expireSeats(['p3'], g.getNow()).lobbyReset, true);
  assert.equal(g.h.getPhase(), 'LOBBY');
  assert.notEqual(g.h.checkpoint().opts.matchNonce, before);
  const bad = makeHarness();
  const node = bad.h.getGraph().get('cellar-mouth');
  node.tags = ['standard'];
  node.forbidden = false;
  assert.equal(errCode(bad.cmd('p1', 'begin')), 'INVALID_LAYOUT');
});

// ----------------------------------------------------------------------------------------------- 2. rounds
test('R1: three husks in spawn order, staggered; clear heals and breathes', () => {
  const g = startR1(makeHarness());
  assert.deepEqual(pub(g).haunt.enemies.map((e) => e.nodeId), ['corner-a', 'corner-b', 'spine']);
  assert.equal(new Set(g.h.checkpoint().shadows.map((e) => e.nextAtkAt)).size, 3);
  assert.equal(errCode(g.cmd('p1', 'strike', { targetId: 'deep-one' })), 'WRONG_PHASE');
  clearWave(g);
  assert.equal(g.h.getPhase(), 'BREATHER_1');
});

test('R2: two waves of two; the elder surfaces at +8000 for one lured practice reading; nothing carries into R3', () => {
  const g = toR2(makeHarness());
  g.mutate((cp) => { for (const e of cp.shadows) { e.nextAtkAt = cp.vt + FAR; e.nextMoveAt = cp.vt + FAR; } });
  g.advance(7999);
  assert.equal(g.rit().surfaced, false);
  g.advance(1);
  assert.equal(g.rit().poolNodeId, 'mouth');
  const light = hold(g, 'p1', 'beginLight');
  g.run(6000, [light]);
  assert.equal(g.snap('p1').you.hold.creditMs, 0, 'no lure, no credit');
  const lure = hold(g, 'p2', 'beginCircle');
  g.run(4500, [light, lure]);
  assert.equal(errCode(g.cmd('p1', 'finishLight', { channelId: light.id })), 'HOLD_TOO_SHORT');
  g.run(500, [light, lure]);
  assert.equal(ok(g.cmd('p1', 'finishLight', { channelId: light.id })).practice, true);
  assert.equal(g.rit().practiceDone, true);
  assert.equal(g.rit().readings, 0);
  assert.equal(g.rit().readerId, null);
  clearWave(g);
  assert.equal(g.h.getPhase(), 'R2', 'wave two first');
  assert.equal(pub(g).haunt.enemies.length, 2);
  clearWave(g);
  assert.equal(g.h.getPhase(), 'BREATHER_2');
});

test('R2 does not clear without the practice reading; solo practice needs no lure', () => {
  const g = toR2(makeHarness({ players: ['p1'] }));
  clearWave(g, (cp) => { cp.rd.wave = 2; });
  assert.equal(g.h.getPhase(), 'R2');
  g.surfaceNow();
  const light = hold(g, 'p1', 'beginLight');
  g.run(S.READ_MS, [light]);
  ok(g.cmd('p1', 'finishLight', { channelId: light.id }));
  g.advance(1);
  assert.equal(g.h.getPhase(), 'BREATHER_2');
});

// ----------------------------------------------------------------------------------------------- 3. reading
test('R3 reading: surfaces at +8000, rotates pools, dives 22000 party / 35000 solo, naming opens after three', () => {
  for (const [n, dive] of [[1, 35000], [2, 22000]]) {
    const g = toR3(makeHarness({ players: idsOf(n) }));
    g.quiet();
    g.advance(8000);
    const pools = [];
    for (let i = 0; i < 3; i += 1) {
      pools.push(g.rit().poolNodeId);
      assert.equal(g.rit().namingOpen, false);
      assert.deepEqual(g.rit().cards, []);
      readOnce(g);
      assert.equal(g.rit().surfaced, false);
      assert.equal(g.rit().surfaceInMs, dive);
      assert.equal(g.rit().readings, i + 1);
      assert.equal(g.rit().readerId, 'p1');
      assert.deepEqual(g.snap('p1').you.glyphs, S.CARDS.find((c) => c.id === truth(g)).glyphs.slice(0, i + 1));
      g.advance(dive - 1);
      assert.equal(g.rit().surfaced, false);
      g.advance(1);
    }
    assert.deepEqual(pools, ['mouth', 'corner-b', 'tribute-door']);
    assert.equal(g.rit().namingOpen, true);
    assert.equal(g.rit().cards.length, 8);
    assert.deepEqual(g.rit().cards.map((c) => c.id), S.CARDS.map((c) => c.id), 'fixed public order');
  }
});

test('reading errors: STALE_ATTEMPT, NOT_SURFACED, WRONG_NODE, NOT_READER, stale channel; concurrent light holds', () => {
  const g = toR3(makeHarness({ players: idsOf(3) }));
  g.quiet();
  assert.equal(errCode(g.cmd('p1', 'beginLight')), 'NOT_SURFACED');
  g.surfaceNow();
  assert.equal(errCode(g.cmd('p1', 'beginLight', { attemptId: 'rite-a9' })), 'STALE_ATTEMPT');
  assert.equal(errCode(g.cmd('p1', 'beginLight', { attemptId: undefined })), 'INVALID_COMMAND');
  assert.equal(errCode(g.cmd('p1', 'beginLight')), 'WRONG_NODE'); // hall is two hops from the mouth
  readOnce(g, 'p1');
  g.surfaceNow();
  g.advance(S.HOLD_COOLDOWN_MS);
  const lure = hold(g, 'p3', 'beginCircle');
  const a = hold(g, 'p2', 'beginLight');
  const b = hold(g, 'p1', 'beginLight');
  g.run(S.READ_MS, [lure, a, b]);
  assert.equal(errCode(g.cmd('p2', 'finishLight', { channelId: a.id })), 'NOT_READER');
  assert.equal(errCode(g.cmd('p1', 'finishLight', { channelId: a.id })), 'STALE_CHANNEL');
  assert.equal(errCode(g.cmd('p1', 'finishLight', { channelId: undefined })), 'INVALID_COMMAND');
  ok(g.cmd('p1', 'finishLight', { channelId: b.id }));
  assert.equal(g.snap('p2').you.hold, null, 'the dive ends every light');
  assert.equal(g.snap('p2').you.holdReadyInMs, 0, 'ended by the game: no cooldown');
});

test('Reader leaves or goes down: the next to read or light while they are away takes over; a downed Reader stays', () => {
  for (const readings of [1, 2, 3]) {
    const g = toR3(makeHarness({ players: idsOf(3) }));
    g.quiet();
    for (let i = 0; i < readings; i += 1) readOnce(g, 'p2');
    g.mutate((cp) => { cp.players.find((p) => p.id === 'p2').downed = true; });
    assert.equal(g.rit().readerId, 'p2', 'downed stays Reader');
    g.mutate((cp) => { cp.players.find((p) => p.id === 'p2').downed = false; });
    g.h.setConnected('p2', false, g.getNow());
    assert.equal(g.rit().readerId, 'p2', 'kept until someone else takes it');
    assert.equal(g.rit().readings, readings, 'readings kept');
    g.surfaceNow();
    g.advance(S.HOLD_COOLDOWN_MS);
    if (readings < 3) {
      const lure = hold(g, 'p1', 'beginCircle');
      const l = hold(g, 'p3', 'beginLight');
      g.run(S.READ_MS, [lure, l]);
      ok(g.cmd('p3', 'finishLight', { channelId: l.id }));
    } else hold(g, 'p3', 'beginLight');
    assert.equal(g.rit().readerId, 'p3');
    assert.equal(g.snap('p3').you.glyphs.length, Math.min(3, readings + 1), 'sees every read glyph');
    g.advance(S.DISCONNECT_GRACE_MS + 1);
    const taken = g.rit().readerId; // p3, or lapsed again by now (tested on its own)
    assert.notEqual(taken, 'p2');
    g.h.expireSeats(['p2'], g.getNow());
    assert.equal(g.rit().readerId, taken, 'the old Reader expiring leaves the new one alone');
  }
});

// ----------------------------------------------------------------------------------------------- 4. wins
for (const n of [1, 2, 3, 8]) {
  test(`win: ${n} seats, three readings and the true card -> DEEP_ONE_BANISHED`, () => {
    const g = toFinale(makeHarness({ players: idsOf(n) }));
    const { r } = speak(g);
    assert.equal(ok(r).completed, true);
    assert.equal(g.h.getPhase(), 'COMPLETE');
    assert.equal(pub(g).deepOne.outcome, 'DEEP_ONE_BANISHED');
  });
}

test('one honest misread still wins (solo and duo): struck card, tier 1, name and readings kept', () => {
  for (const n of [1, 2]) {
    const g = toFinale(makeHarness({ players: idsOf(n) }));
    const name = truth(g);
    const bad = wrongCard(g);
    const first = speak(g, bad);
    assert.deepEqual([first.r.ok, first.r.wrongName], [true, true]);
    assert.equal(g.h.getPhase(), 'R3');
    assert.equal(g.rit().tier, 1);
    assert.equal(g.rit().wrongNames, 1);
    assert.equal(g.rit().attemptId, 'rite-a2');
    assert.equal(g.rit().surfaced, false);
    assert.equal(g.rit().readings, 3);
    assert.equal(g.snap('p1').you.glyphs.length, 3);
    assert.equal(g.rit().cards.find((c) => c.id === bad).struck, true);
    assert.equal(truth(g), name);
    resurface(g);
    g.walk(n === 1 ? 'p1' : 'p2', 'spine');
    assert.equal(errCode(g.cmd(n === 1 ? 'p1' : 'p2', 'beginMirror', { cardId: bad })), 'INVALID_COMMAND');
    assert.equal(ok(speak(g).r).completed, true);
    assert.equal(g.h.getPhase(), 'COMPLETE');
  }
});

// ----------------------------------------------------------------------------------------------- 5. wrong cards
test('2nd wrong card = DEEP_ONE_NAME_SPENT; a replayed finishMirror counts once; a struck card cannot be spoken', () => {
  const g = toFinale(makeHarness());
  const bad = wrongCard(g);
  const s = finaleSetup(g, bad);
  g.run(S.MIRROR_MS, s.all);
  const cmd = { type: 'finishMirror', commandId: 'once', stopGeneration: 0, attemptId: 'rite-a1', channelId: s.mirror.id };
  ok(g.h.dispatch('p2', cmd, g.getNow()));
  assert.equal(g.h.dispatch('p2', cmd, g.getNow()).replayed, true);
  assert.equal(g.rit().wrongNames, 1);
  resurface(g);
  g.walk('p2', 'spine');
  hold(g, 'p1', 'beginLight');
  assert.equal(errCode(g.cmd('p2', 'beginMirror', { cardId: bad })), 'INVALID_COMMAND');
  assert.equal(errCode(g.cmd('p2', 'beginMirror', { cardId: 'card-9' })), 'INVALID_COMMAND');
  const second = speak(g, wrongCard(g));
  assert.equal(second.r.wrongName, true);
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.equal(pub(g).deepOne.outcome, S.NAME_SPENT_OUTCOME);
});

test('2nd wrong card loses even with a broken circle between: new name, struck cleared, wrongNames kept', () => {
  const g = toFinale(makeHarness());
  speak(g, wrongCard(g));
  resurface(g);
  const s = finaleSetup(g, wrongCard(g));
  g.cmd('p1', 'cancel', { channelId: s.light.id });
  g.advance(S.GRACE_MS);
  assert.equal(g.rit().tier, 2);
  assert.equal(g.rit().readings, 0);
  assert.equal(g.rit().readerId, null);
  assert.equal(g.rit().namingOpen, false);
  assert.equal(g.rit().wrongNames, 1);
  g.quiet();
  resurface(g);
  for (let i = 0; i < 3; i += 1) readOnce(g);
  g.surfaceNow();
  g.advance(S.HOLD_COOLDOWN_MS);
  assert.ok(g.rit().cards.every((c) => !c.struck));
  speak(g, wrongCard(g));
  assert.equal(pub(g).deepOne.outcome, S.NAME_SPENT_OUTCOME);
});

test('a script that tries every card in turn never gets a third try', () => {
  for (let nonce = 1; nonce <= 30; nonce += 1) {
    const g = toFinale(makeHarness({ players: ['p1'], matchNonce: nonce }));
    let tries = 0;
    for (const c of S.CARDS) {
      if (g.h.getPhase() !== 'R3') break;
      tries += 1;
      speak(g, c.id);
      if (g.h.getPhase() === 'R3') resurface(g);
    }
    assert.ok(tries <= 2);
  }
});

test(`pure guessing wins at most 25% (+/- 3) over ${GUESS_N} seeds; 23.4% when a break redraws the name in between`, () => {
  const base = toFinale(makeHarness());
  const s0 = finaleSetup(base, 'card-1'); // a live finale; only the speaker's card and the secret change per run
  base.run(S.MIRROR_MS, s0.all);
  const cp = base.h.checkpoint();
  const now = base.getNow();
  const host = S.createDeepOneHaunt(base.engineOpts);
  let wins = 0;
  let broken = 0;
  let seq = 0;
  const draw = mulberry(987654);
  const pick = (list) => list[Math.floor(draw() * list.length)];
  for (let seed = 1; seed <= GUESS_N; seed += 1) {
    const c = JSON.parse(JSON.stringify(cp));
    c.opts.matchNonce = seed * 7 + 3;
    const first = pick(S.CARDS).id;
    c.rite.cardId = first;
    host.restore(c);
    const send = (pid, type, f) => host.dispatch(pid, Object.assign({ type, commandId: `g-${++seq}`, stopGeneration: 0 }, f), now);
    const r = send('p2', 'finishMirror', { attemptId: 'rite-a1', channelId: s0.mirror.id });
    if (r.completed) { wins += 1; broken += 1; continue; }
    assert.equal(r.wrongName, true);
    // second (last) guess: any other card, same name
    const again = host.checkpoint();
    const second = pick(S.CARDS.filter((x) => x.id !== first)).id;
    if (second === host.getDirectorSnapshot().director.trueCardId) wins += 1;
    assert.equal(again.rite.wrongNames, 1);
    // the same second guess after a broken circle: a freshly drawn name, nothing struck
    again.rite.nameN += 1;
    again.rite.struck = [];
    host.restore(again);
    if (pick(S.CARDS).id === host.getDirectorSnapshot().director.trueCardId) broken += 1;
  }
  const rate = wins / GUESS_N;
  console.log(`GUESS RATE ${(rate * 100).toFixed(2)}% of ${GUESS_N} (bound 25%)`);
  assert.ok(Math.abs(rate - 0.25) <= 0.03, String(rate));
  console.log(`GUESS RATE with a break between ${(broken / GUESS_N * 100).toFixed(2)}% (bound 23.4%)`);
  assert.ok(Math.abs(broken / GUESS_N - 0.234) <= 0.03, String(broken / GUESS_N));
});

// ----------------------------------------------------------------------------------------------- 6. privacy
function pairedRun(matchNonce) {
  const g = toR3(makeHarness({ players: idsOf(3), matchNonce }));
  const views = [];
  const sample = () => views.push([g.h.getSnapshot(null), g.h.getSnapshot('p2'), g.h.getSnapshot('p3'), g.h.getLog(), g.h.getRecentLog(50)]);
  g.quiet();
  for (let i = 0; i < 3; i += 1) { readOnce(g); sample(); }
  g.surfaceNow();
  g.advance(S.HOLD_COOLDOWN_MS);
  sample();
  const errors = [
    g.cmd('p3', 'beginMirror', { cardId: 'card-9' }), g.cmd('p2', 'finishMirror', { channelId: 'x' }),
    g.cmd('p1', 'beginMirror', { cardId: 'card-1' }), g.cmd('p2', 'strike', { targetId: 'nobody' }),
  ].map((r) => r.error);
  const s = finaleSetup(g, 'card-3');
  g.run(2000, s.all);
  sample();
  return { g, views, errors, reader: g.h.getSnapshot('p1') };
}

test('privacy: the name is in the Reader\'s view only; every other view, log and error is byte-identical across names', () => {
  const A = pairedRun(1);
  let B = null;
  for (let n = 2; !B; n += 1) { const c = pairedRun(n); if (truth(c.g) !== truth(A.g)) B = c; }
  assert.equal(JSON.stringify(A.views), JSON.stringify(B.views));
  assert.equal(JSON.stringify(A.errors), JSON.stringify(B.errors));
  assert.notDeepEqual(A.reader.you.glyphs, B.reader.you.glyphs); // not vacuous
  assert.deepEqual(A.reader.you.glyphs, S.CARDS.find((c) => c.id === truth(A.g)).glyphs);
  assert.ok(JSON.stringify(A.g.h.getPrivateLog()).includes('glyph-read'));
  const open = JSON.stringify([A.views, A.errors]);
  for (const word of ['trueCard', 'glyph-read', 'nameN', 'matchNonce', 'seed', 'commandId']) assert.equal(open.includes(`"${word}"`), false, word);
  assert.equal(pub(A.g).you, null);
  for (const pid of ['p2', 'p3']) assert.deepEqual(A.g.snap(pid).you.glyphs, []);
  assert.equal(A.g.snap('p3').you.cardId, null, 'the cardId field is the speaker\'s own');
  assert.equal(A.g.rit().spokenCardId, 'card-3', 'the tap is public while it is spoken (same in both runs)');
  assert.equal(A.g.snap('p2').you.cardId, 'card-3');
});

test('privacy: a winning run never logs or publishes the card that was spoken', () => {
  const g = toFinale(makeHarness());
  ok(speak(g).r);
  const open = JSON.stringify([g.h.getLog(), pub(g), g.snap('p2')]);
  assert.equal(open.includes('"cardId":"card-'), false);
  assert.equal(pub(g).haunt.ritual.cards.every((c) => !c.struck), true);
});

// ----------------------------------------------------------------------------------------------- 7. finale rules
test('finale errors in order (solo table) and short finishMirror changes nothing', () => {
  const g = toFinale(makeHarness({ players: ['p1'] }));
  assert.equal(errCode(g.cmd('p1', 'beginCircle')), 'WRONG_NODE');
  g.walk('p1', 'hall');
  assert.equal(errCode(g.cmd('p1', 'beginCircle')), 'RITUAL_BLOCKED');
  assert.equal(errCode(g.cmd('p1', 'beginMirror', { cardId: truth(g) })), 'WRONG_NODE');
  g.walk('p1', 'spine');
  assert.equal(errCode(g.cmd('p1', 'beginLight')), 'RITUAL_BLOCKED');
  assert.equal(errCode(g.cmd('p1', 'beginMirror', { cardId: truth(g), attemptId: 'rite-a0' })), 'STALE_ATTEMPT');
  assert.equal(errCode(g.cmd('p1', 'beginMirror', { cardId: 'nope' })), 'INVALID_COMMAND');
  assert.equal(errCode(g.cmd('p1', 'finishMirror', { channelId: 'hold-1' })), 'NO_ACTIVE_HOLD');
  g.mutate((cp) => { cp.rite.tideNode = 'spine'; cp.rite.floodUntil = cp.vt + 100; });
  assert.equal(errCode(g.cmd('p1', 'beginMirror', { cardId: truth(g) })), 'NODE_FLOODED');
  g.advance(100);
  const m = hold(g, 'p1', 'beginMirror', { cardId: truth(g) });
  assert.equal(errCode(g.cmd('p1', 'beginMirror', { cardId: truth(g) })), 'ALREADY_CHANNELLING');
  assert.equal(errCode(g.cmd('p1', 'finishMirror', { channelId: 'hold-999' })), 'STALE_CHANNEL');
  g.run(4500, [m]);
  assert.equal(errCode(g.cmd('p1', 'finishMirror', { channelId: m.id })), 'HOLD_TOO_SHORT');
  assert.equal(g.snap('p1').you.hold.creditMs, 4500);
  g.run(500, [m]);
  g.mutate((cp) => { cp.players[0].downed = true; });
  assert.equal(errCode(g.cmd('p1', 'finishMirror', { channelId: m.id })), 'PLAYER_DOWNED');
});

test('duo: the Reader cannot speak; the light must be live; the circle is the light', () => {
  const g = toFinale(makeHarness());
  g.walk('p2', 'spine');
  assert.equal(errCode(g.cmd('p2', 'beginMirror', { cardId: truth(g) })), 'RITUAL_BLOCKED');
  hold(g, 'p2', 'beginLight');
  g.walk('p1', 'spine');
  assert.equal(errCode(g.cmd('p1', 'beginMirror', { cardId: truth(g) })), 'READER_CANNOT_SPEAK');
  assert.equal(S.quotasFor(2).circleHolders, 0);
});

test('4 seats: one circle holder is needed; a down never lowers the quota', () => {
  const g = toFinale(makeHarness({ players: idsOf(4) }));
  hold(g, 'p1', 'beginLight');
  g.walk('p2', 'spine');
  assert.equal(errCode(g.cmd('p2', 'beginMirror', { cardId: truth(g) })), 'RITUAL_BLOCKED');
  g.mutate((cp) => { for (const id of ['p3', 'p4']) cp.players.find((p) => p.id === id).downed = true; });
  assert.equal(errCode(g.cmd('p2', 'beginMirror', { cardId: truth(g) })), 'RITUAL_BLOCKED');
});

test('a party of 3 that expires down to 2 switches to the duo rules and can still finish', () => {
  const g = toFinale(makeHarness({ players: idsOf(3) }));
  assert.equal(g.rit().circle.required, 1);
  g.h.setConnected('p3', false, g.getNow());
  g.walk('p2', 'spine');
  hold(g, 'p1', 'beginLight');
  assert.equal(errCode(g.cmd('p2', 'beginMirror', { cardId: truth(g) })), 'RITUAL_BLOCKED', 'still a retained seat');
  g.advance(S.DISCONNECT_GRACE_MS + 1);
  g.h.expireSeats(['p3'], g.getNow());
  g.ids = ['p1', 'p2'];
  assert.equal(g.h.getPhase(), 'R3');
  assert.equal(g.hz().quotas.finale, 'light+mirror');
  assert.equal(g.rit().circle.required, 0);
  g.surfaceNow();
  assert.equal(ok(speak(g).r).completed, true);
});

test('a duo that drops to one seat fails INSUFFICIENT_ROSTER (never converted to solo)', () => {
  const g = toFinale(makeHarness());
  g.h.setConnected('p2', false, g.getNow());
  g.advance(S.DISCONNECT_GRACE_MS + 1);
  g.h.expireSeats(['p2'], g.getNow());
  assert.equal(pub(g).deepOne.outcome, S.INSUFFICIENT_ROSTER_OUTCOME);
});

// ----------------------------------------------------------------------------------------------- 8. grace
// A four-seat finale (speaker p2, light p3, circle p4, p1 spare) with 2000 ms credited. p1 is the host, so no role
// under test is the host (a host drop freezes play instead).
function midRite(o) {
  const g = toFinale(makeHarness(Object.assign({ players: idsOf(4) }, o)), 'p3');
  const s = finaleSetup(g, null, { speaker: 'p2', light: 'p3' });
  g.run(2000, s.all);
  const who = { circle: s.support.find((x) => x.pid === 'p4'), light: s.light, speaker: s.mirror };
  return { g, s, who, rest: (role) => s.all.filter((x) => x !== who[role]) };
}
const DROPS = {
  'finger-lifted': (g, hd) => { g.cmd(hd.pid, 'cancel', { channelId: hd.id }); },
  'hands-out-of-view': (g, hd) => { g.cmd(hd.pid, 'reportMotion', { isStill: false }); g.cmd(hd.pid, 'reportMotion', { isStill: false }); },
  'tracking-lost': (g, hd) => { g.h.setTrackingState(hd.pid, 'lost', g.getNow()); g.h.setTrackingState(hd.pid, 'tracking', g.getNow()); },
  disconnected: (g, hd) => { g.h.setConnected(hd.pid, false, g.getNow()); g.h.setConnected(hd.pid, true, g.getNow()); },
  'lease-expired': (g, hd, others) => {
    g.run(1000, others);
    g.advance(500);
    for (const x of others) g.cmd(x.pid, 'holdAck', { channelId: x.id });
  },
};
function rejoinHold(g, role, pid) {
  if (role === 'circle') return g.cmd(pid, 'beginCircle');
  if (role === 'light') return g.cmd(pid, 'beginLight');
  return g.cmd(pid, 'beginMirror', { cardId: g.snap(pid).you.cardId });
}

for (const reason of Object.keys(DROPS)) {
  for (const role of ['circle', 'light', 'speaker']) {
    test(`grace: ${reason} on the ${role} keeps credit, re-begin after 3000 ms continues, a second drop breaks`, () => {
      const { g, who, rest } = midRite();
      const hd = who[role];
      DROPS[reason](g, hd, rest(role));
      assert.equal(g.rit().step, 'mirror');
      assert.ok(g.rit().graceRemainingMs > 0);
      const credit = g.rit().creditMs;
      assert.ok(credit >= 2000);
      assert.equal(errCode(rejoinHold(g, role, hd.pid)), 'HOLD_COOLDOWN');
      g.run(3000, rest(role));
      assert.equal(g.rit().creditMs, credit, 'paused');
      if (role === 'speaker') {
        const other = S.CARDS.find((c) => c.id !== g.snap(hd.pid).you.cardId).id;
        assert.equal(errCode(g.cmd(hd.pid, 'beginMirror', { cardId: other })), 'INVALID_COMMAND');
      }
      const again = { pid: hd.pid, id: ok(rejoinHold(g, role, hd.pid)).channelId };
      assert.equal(g.rit().graceRemainingMs, null);
      g.run(500, [...rest(role), again]);
      assert.equal(g.rit().creditMs, credit + 500);
      DROPS[reason](g, again, rest(role));
      assert.equal(g.rit().step, 'idle');
      assert.equal(g.rit().tier, 1);
      assert.equal(lastLog(g, 'STAGE_RESET').attempt, 2);
    });
  }
}

test('grace expires at exactly 5000 ms: re-begin at 4999 saves the rite, 5000 breaks it', () => {
  for (const [at, saved] of [[4999, true], [5000, false]]) {
    const { g, who, rest } = midRite();
    DROPS['hands-out-of-view'](g, who.light);
    g.run(4999, rest('light'));
    g.advance(at - 4999);
    const r = g.cmd(who.light.pid, 'beginLight', { attemptId: 'rite-a1' });
    assert.equal(r.ok, saved, `${at}: ${JSON.stringify(r)}`);
    assert.equal(g.rit().step, saved ? 'mirror' : 'idle');
    assert.equal(g.rit().tier, saved ? 0 : 1);
  }
});

const BREAKS = {
  move: (g, hd) => g.cmd(hd.pid, 'move', { toNodeId: g.node(hd.pid) === 'hall' ? 'hall-fork' : 'mouth' }),
  down: (g, hd) => {
    g.mutate((cp) => {
      cp.players.find((p) => p.id === hd.pid).hp = 5;
      cp.shadows = [{ id: 'shadow-80', serial: 80, nodeId: g.node(hd.pid), health: 20, spawnedAt: cp.vt, nextMoveAt: cp.vt + FAR, nextAtkAt: cp.vt + FAR }];
      cp.attacks = [{ id: 'atk-80', creatureId: 'shadow-80', targetId: hd.pid, lockedNode: g.node(hd.pid), startedAt: cp.vt, hitAt: cp.vt + 100, gen: cp.stopGeneration }];
    });
    g.advance(100);
  },
};
for (const how of Object.keys(BREAKS)) {
  for (const role of ['circle', 'light', 'speaker']) {
    if (how === 'down' && role === 'speaker') continue; // the speaker is immune: see the Undertow tests
    test(`no grace: ${how} by the ${role} breaks at once (tier +1, new name, readings and Reader cleared)`, () => {
      const { g, who } = midRite();
      BREAKS[how](g, who[role]);
      assert.equal(g.rit().step, 'idle');
      assert.equal(g.rit().tier, 1);
      assert.equal(g.rit().readings, 0);
      assert.equal(g.rit().readerId, null);
      assert.equal(g.rit().surfaced, false);
      assert.equal(g.rit().attemptId, 'rite-a2');
      assert.equal(g.h.getPhase(), 'R3');
      assert.equal(lastLog(g, 'STAGE_RESET').tier, 1);
    });
  }
}

test('a surplus hold letting go costs nothing; releasing before the final hold costs nothing', () => {
  const { g } = midRite({ players: idsOf(4) });
  assert.equal(g.rit().step, 'mirror');
  const g2 = toFinale(makeHarness({ players: idsOf(3) }));
  const a = hold(g2, 'p1', 'beginLight');
  const b = hold(g2, 'p3', 'beginLight');
  g2.cmd('p1', 'cancel', { channelId: a.id });
  g2.cmd('p3', 'cancel', { channelId: b.id });
  assert.equal(g2.rit().tier, 0);
  assert.equal(g2.rit().readings, 3);
});

test('mirror cap 13000 breaks; circle and light caps (20000) do not run during the final hold', () => {
  const g = toFinale(makeHarness());
  const l = hold(g, 'p1', 'beginLight');
  g.run(18000, [l]);
  const s = finaleSetup(g);
  g.run(4000, s.all);
  assert.equal(g.rit().step, 'mirror', 'light is past 20 s but the rite is running');
  g.run(8999, s.all);
  assert.equal(g.rit().step, 'mirror');
  g.advance(1);
  assert.equal(g.rit().step, 'idle');
  assert.equal(g.rit().tier, 1);
  const g2 = toR3(makeHarness());
  g2.quiet();
  const c = hold(g2, 'p1', 'beginCircle');
  g2.run(19999, [c]);
  g2.advance(1);
  assert.equal(g2.snap('p1').you.hold, null);
  assert.equal(g2.snap('p1').you.holdReadyInMs, 3000);
});

test('grace survives checkpoint/restore and chunked = coarse', () => {
  const { g, who } = midRite();
  DROPS.disconnected(g, who.circle);
  const cp = g.h.checkpoint();
  const a = S.createDeepOneHaunt(g.engineOpts);
  const b = S.createDeepOneHaunt(g.engineOpts);
  a.restore(cp);
  b.restore(cp);
  const t = g.getNow();
  a.advanceTo(t + 6000);
  for (let x = t; x <= t + 6000; x += 137) b.advanceTo(x);
  b.advanceTo(t + 6000);
  assert.equal(hash(a.checkpoint()), hash(b.checkpoint()));
  assert.equal(hash(a.getLog()), hash(b.getLog()));
  assert.equal(a.getSnapshot('p1').haunt.ritual.tier, 1);
});

// ----------------------------------------------------------------------------------------------- 9. tide
test('tide: +15000 warns hall, floods 6000 later for 6000, then alternates to spine every 20000', () => {
  const g = toR3(makeHarness());
  g.mutate((cp) => { cp.shadows = []; cp.nextBeatAt = cp.vt + FAR; cp.rite.nextUndertowAt = cp.vt + FAR; });
  g.advance(14999);
  assert.equal(g.hz().tide.warningNodeId, null);
  g.advance(1);
  assert.equal(g.hz().tide.warningNodeId, 'hall');
  const c = hold(g, 'p1', 'beginCircle'); // the warning still allows it
  g.run(5999, [c]);
  g.advance(1);
  assert.equal(g.hz().tide.floodedNodeId, 'hall');
  assert.equal(g.hz().tide.nextNodeId, 'spine');
  assert.equal(g.hz().tide.nextWarningInMs, 14000);
  assert.equal(g.snap('p1').you.hold, null);
  assert.equal(g.snap('p1').you.holdReadyInMs, 3000);
  assert.equal(errCode(g.cmd('p1', 'beginCircle')), 'NODE_FLOODED');
  assert.equal(lastLog(g, 'hold-cancelled').reason, 'doused');
  g.advance(6000);
  assert.equal(g.hz().tide.floodedNodeId, null);
  g.advance(8000);
  assert.equal(g.hz().tide.warningNodeId, 'spine');
});

test('tide during the final hold: a douse breaks; in solo a flood of spine breaks', () => {
  const { g } = midRite();
  g.mutate((cp) => { cp.rite.tideN = 0; cp.rite.tideNode = 'hall'; cp.rite.floodAt = cp.vt + 1; });
  g.advance(1);
  assert.equal(g.rit().tier, 1);
  const solo = toFinale(makeHarness({ players: ['p1'] }));
  const s = finaleSetup(solo);
  solo.run(1000, s.all);
  solo.mutate((cp) => { cp.rite.tideNode = 'spine'; cp.rite.floodAt = cp.vt + 1; });
  solo.advance(1);
  assert.equal(solo.rit().tier, 1);
  assert.equal(solo.rit().readings, 0);
  const duo = toFinale(makeHarness());
  duo.walk('p1', 'mouth');
  const d = finaleSetup(duo);
  duo.mutate((cp) => { cp.rite.tideNode = 'spine'; cp.rite.floodAt = cp.vt + 1; });
  duo.advance(1);
  assert.equal(duo.snap(d.speaker).you.hold.kind, S.MIRROR_KIND, 'the party speaker is not doused');
});

// ----------------------------------------------------------------------------------------------- 10. undertow and husks
function underTow(g, at = 1) { g.mutate((cp) => { cp.rite.nextUndertowAt = cp.vt + at; }); g.advance(at); return pub(g).haunt.attacks.find((a) => a.creatureId === 'deep-one'); }

test('undertow: first at +7000, public 1500 ms node tell, rotates heroes, 20 to everyone there; walking away or sidestep evades', () => {
  const g = toR3(makeHarness({ players: idsOf(3) }));
  g.mutate((cp) => { cp.shadows = []; });
  g.advance(6999);
  assert.equal(pub(g).haunt.attacks.length, 0);
  g.advance(1);
  const a = pub(g).haunt.attacks[0];
  assert.deepEqual([a.targetId, a.nodeId, a.hitInMs], ['p1', 'hall', 1500]);
  assert.equal(errCode(g.cmd('p2', 'sidestep')), 'TOO_EARLY');
  g.walk('p1', 'corner-a');
  g.advance(1000);
  ok(g.cmd('p2', 'sidestep'));
  assert.equal(errCode(g.cmd('p2', 'sidestep')), 'NO_CHARGE');
  g.advance(500);
  assert.deepEqual(['p1', 'p2', 'p3'].map((id) => g.snap(id).you.hp), [100, 100, 80]);
  assert.equal(underTow(g).targetId, 'p2', 'never the same hero twice running');
});

test('undertow: a holder cannot sidestep and keeps the hold; the speaker is immune and never picked', () => {
  const { g, s } = midRite();
  const tow = underTow(g);
  assert.notEqual(tow.targetId, 'p2');
  assert.equal(errCode(g.cmd('p4', 'sidestep')), 'ALREADY_CHANNELLING');
  g.run(1500, s.all);
  assert.equal(g.rit().step, 'mirror');
  assert.equal(g.snap('p2').you.hp, 100);
  g.mutate((cp) => { cp.rite.lastTarget = 'p1'; });
  assert.equal(underTow(g).targetId, 'p3');
});

test('undertow and husk bite: disconnect + reconnect inside the tell still takes the hit and the 3000 ms cooldown', () => {
  const g = toR3(makeHarness());
  g.quiet();
  const c = hold(g, 'p2', 'beginCircle');
  underTow(g);
  g.h.setConnected('p2', false, g.getNow());
  g.h.setConnected('p2', true, g.getNow());
  assert.ok(c.id);
  assert.equal(g.snap('p2').you.holdReadyInMs, 3000);
  g.advance(1500);
  assert.equal(g.snap('p2').you.hp, 80);
  g.mutate((cp) => {
    cp.shadows = [{ id: 'shadow-70', serial: 70, nodeId: 'hall', health: 20, spawnedAt: cp.vt, nextMoveAt: cp.vt + FAR, nextAtkAt: cp.vt + 1 }];
  });
  g.advance(1);
  const bite = pub(g).haunt.attacks.find((a) => a.creatureId === 'shadow-70');
  g.h.setTrackingState(bite.targetId, 'lost', g.getNow());
  g.advance(1000);
  assert.equal(lastLog(g, 'attack-resolved').outcome, 'hit');
});

test('revive: 3000 ms to 50 HP; errors; a downed duo partner is revivable; solo down and duo wipe are PARTY_WIPED', () => {
  const g = toR3(makeHarness());
  g.quiet();
  assert.equal(errCode(g.cmd('p1', 'revive', { targetId: 'p2' })), 'NOT_DOWNED');
  g.mutate((cp) => { const p = cp.players.find((x) => x.id === 'p2'); p.downed = true; p.hp = 0; });
  ok(g.cmd('p1', 'revive', { targetId: 'p2' }));
  assert.equal(errCode(g.cmd('p1', 'beginCircle')), 'ALREADY_CHANNELLING');
  g.advance(3000);
  assert.equal(g.snap('p2').you.hp, 50);
  for (const n of [1, 2]) {
    const w = toR3(makeHarness({ players: idsOf(n) }));
    w.quiet();
    w.mutate((cp) => { for (const p of cp.players) p.hp = 20; });
    underTow(w);
    w.advance(1500);
    assert.equal(pub(w).deepOne.outcome, S.PARTY_WIPED_OUTCOME);
  }
});

// ----------------------------------------------------------------------------------------------- 11. suppression
function suppressOnce(g, striker = 'p1', holders = [], mate = 'p2') {
  g.surfaceNow();
  g.walk(striker, 'spine');
  g.walk(mate, 'spine');
  ok(g.cmd(striker, 'strike', { targetId: 'deep-one' }));
  g.run(1000, holders);
  ok(g.cmd(mate, 'strike', { targetId: 'deep-one' }));
  g.run(1000, holders);
  return ok(g.cmd(striker, 'strike', { targetId: 'deep-one' }));
}

test('suppression: 3rd recovery = DEEP_ONE_RECOVERED_X3; recovery SETS 50%; strikes never kill; NOT_SURFACED', () => {
  const g = toR3(makeHarness());
  g.quiet();
  g.walk('p1', 'spine');
  assert.equal(errCode(g.cmd('p1', 'strike', { targetId: 'deep-one' })), 'NOT_SURFACED');
  for (let i = 1; i <= 3; i += 1) {
    assert.equal(suppressOnce(g).suppressedNow, true);
    g.advance(1000);
    assert.equal(errCode(g.cmd('p1', 'strike', { targetId: 'deep-one' })), 'DEEP_ONE_SUPPRESSED');
    g.advance(11000);
    if (i < 3) assert.equal(pub(g).deepOne.hp, 100);
  }
  assert.equal(pub(g).deepOne.outcome, S.RECOVERED_X3_OUTCOME);
});

test('suppression over a due Undertow and Tide: both fire after recovery, in full, none lost; no reading credit', () => {
  const g = toR3(makeHarness({ players: idsOf(4) }));
  g.quiet();
  g.surfaceNow();
  g.mutate((cp) => { cp.rite.nextUndertowAt = cp.vt + 2500; cp.rite.tideAt = cp.vt + 500; });
  const lure = hold(g, 'p3', 'beginCircle');
  const light = hold(g, 'p2', 'beginLight');
  suppressOnce(g, 'p1', [lure, light], 'p4'); // +2000: the flood warning is open, the undertow is not yet due
  assert.equal(g.hz().tide.warningNodeId, null);
  const credit = g.snap('p2').you.hold.creditMs;
  g.run(S.SUPPRESSED_DURATION_MS - 1, [lure, light]);
  assert.equal(g.snap('p2').you.hold.creditMs, credit);
  assert.equal(logs(g, 'attack-started').length, 0);
  g.advance(1);
  assert.equal(g.hz().tide.warningNodeId, 'hall', 'the dropped warning restarts in full');
  assert.equal(g.hz().tide.warningRemainingMs, S.TIDE_WARN_MS);
  assert.equal(logs(g, 'attack-started').filter((e) => e.creatureId === 'deep-one').length, 1);
});

test('suppression ends a live final hold with no penalty and no cooldown; beginMirror refused until recovery', () => {
  const g = toFinale(makeHarness({ players: idsOf(2) }));
  const s = finaleSetup(g);
  g.run(2000, s.all);
  g.mutate((cp) => { cp.boss.hits = [{ at: cp.vt, by: 'p2', amount: 40 }]; });
  g.mutate((cp) => { cp.holds = cp.holds.filter((h) => h.playerId !== 'p1'); cp.players.find((p) => p.id === 'p1').nodeId = 'spine'; });
  ok(g.cmd('p1', 'strike', { targetId: 'deep-one' }));
  assert.equal(g.rit().step, 'idle');
  assert.equal(g.rit().creditMs, 0);
  assert.equal(g.rit().tier, 0);
  assert.equal(g.rit().readings, 3);
  assert.equal(g.rit().attemptId, 'rite-a2');
  assert.equal(g.snap(s.speaker).you.hold, null);
  assert.equal(g.snap(s.speaker).you.holdReadyInMs, 0);
  assert.equal(errCode(g.cmd('p2', 'beginMirror', { cardId: truth(g) })), 'RITUAL_BLOCKED');
  g.advance(S.SUPPRESSED_DURATION_MS);
  g.quiet();
  assert.equal(ok(speak(g).r).completed, true);
});

// ----------------------------------------------------------------------------------------------- 12. roster, stop, clock
test('unsettled seat: objective commands answer ROSTER_UNSETTLED; dive, tide and grace stand still; no break', () => {
  const g = toR3(makeHarness({ players: idsOf(3) }));
  g.quiet();
  g.mutate((cp) => { cp.rite.tideAt = cp.vt + 70000; });
  g.h.setConnected('p3', false, g.getNow());
  g.advance(S.DISCONNECT_GRACE_MS);
  g.walk('p1', 'hall');
  assert.equal(errCode(g.cmd('p1', 'beginCircle')), 'ROSTER_UNSETTLED');
  g.advance(100000);
  assert.equal(logs(g, 'TIDE_WARNING').length, 0);
});

test('unsettled seat mid-rite: the grace window stands still, and a release never breaks (no tier)', () => {
  const vanish = (m) => m.mutate((cp) => {
    Object.assign(cp.players.find((p) => p.id === 'p4'), { connected: false, goneMs: S.DISCONNECT_GRACE_MS });
    cp.holds = cp.holds.filter((h) => h.playerId !== 'p4');
  });
  const a = midRite();
  DROPS['hands-out-of-view'](a.g, a.who.light);
  vanish(a.g);
  const left = a.g.rit().graceRemainingMs;
  a.g.run(8000, a.rest('light').filter((x) => x.pid !== 'p4'));
  assert.equal(a.g.rit().graceRemainingMs, left);
  assert.equal(a.g.rit().tier, 0);
  const b = midRite();
  vanish(b.g);
  b.g.cmd('p3', 'cancel', { channelId: b.who.light.id });
  assert.equal(b.g.rit().step, 'idle');
  assert.equal(b.g.rit().tier, 0);
  assert.equal(b.g.rit().readings, 3);
});

test('judgeUnsettled: X3 resolves past grace; a duo leaves it to the expiry batch; round time-up is never gated', () => {
  const g = toR3(makeHarness({ players: idsOf(3) }));
  g.quiet();
  g.h.setConnected('p3', false, g.getNow());
  g.advance(S.DISCONNECT_GRACE_MS + 1);
  g.mutate((cp) => { cp.boss.recoveries = S.RECOVERY_LOSS; });
  g.advance(500);
  assert.equal(pub(g).deepOne.outcome, S.RECOVERED_X3_OUTCOME);
  const d = toR3(makeHarness());
  d.quiet();
  d.h.setConnected('p2', false, d.getNow());
  d.advance(S.DISCONNECT_GRACE_MS + 1);
  d.mutate((cp) => { cp.boss.recoveries = S.RECOVERY_LOSS; });
  d.advance(500);
  assert.equal(d.h.getPhase(), 'R3');
  d.h.expireSeats(['p2'], d.getNow());
  assert.equal(pub(d).deepOne.outcome, S.INSUFFICIENT_ROSTER_OUTCOME);
  const t = toR3(makeHarness({ players: idsOf(3) }));
  t.quiet();
  t.h.setConnected('p3', false, t.getNow());
  t.advance(S.R3_LIMIT_MS);
  assert.equal(pub(t).deepOne.outcome, S.ROUND_TIME_UP_OUTCOME);
});

test('round limits: 300000 in R1, 360000 in R3, exact', () => {
  for (const [make, limit] of [[startR1, 300000], [toR3, 360000]]) {
    const g = make(makeHarness());
    g.quiet();
    assert.equal(g.hz().round.remainingMs, limit);
    g.advance(limit - 1);
    assert.notEqual(g.h.getPhase(), 'FAILED');
    g.advance(1);
    assert.equal(pub(g).deepOne.outcome, S.ROUND_TIME_UP_OUTCOME);
  }
});

test('hold protocol: 1499 ms lives, 1500 lapses; one channel per actor; repeats do not extend; no items', () => {
  const g = toR3(makeHarness());
  g.quiet();
  const c = hold(g, 'p1', 'beginCircle');
  assert.equal(errCode(g.cmd('p1', 'beginCircle')), 'ALREADY_CHANNELLING');
  assert.equal(errCode(g.cmd('p1', 'sidestep')), 'ALREADY_CHANNELLING');
  assert.equal(errCode(g.cmd('p1', 'holdAck', { channelId: undefined })), 'INVALID_COMMAND');
  g.advance(1499);
  ok(g.cmd('p1', 'holdAck', { channelId: c.id }));
  g.advance(1499);
  assert.ok(g.snap('p1').you.hold);
  g.advance(1);
  assert.equal(g.snap('p1').you.hold, null);
  assert.equal(errCode(g.cmd('p1', 'pickupItem', { itemId: 'x' })), 'ITEM_UNAVAILABLE');
  assert.equal(errCode(g.cmd('p1', 'dropItem', { itemId: 'x' })), 'ITEM_UNAVAILABLE');
});

test('hands in view: two moving samples within 500 ms cancel; one, a gap, or a sample before the hold do not', () => {
  const g = toR3(makeHarness());
  g.quiet();
  g.cmd('p1', 'reportMotion', { isStill: false });
  const c = hold(g, 'p1', 'beginCircle');
  g.cmd('p1', 'reportMotion', { isStill: false });
  assert.ok(g.snap('p1').you.hold);
  g.run(600, [c]);
  g.cmd('p1', 'reportMotion', { isStill: false });
  assert.ok(g.snap('p1').you.hold);
  g.cmd('p1', 'reportMotion', { isStill: false });
  assert.equal(g.snap('p1').you.hold, null);
  assert.equal(errCode(g.cmd('p1', 'reportMotion', {})), 'INVALID_COMMAND');
});

test('all-stop and host loss end the final hold with no penalty; resume re-tells and the run can still win', () => {
  for (const how of ['stop', 'host']) {
    const { g } = midRite();
    if (how === 'stop') {
      underTow(g);
      ok(g.cmd('p3', 'allStop'));
      g.advance(50000);
      ok(g.cmd('p1', 'resume'));
      assert.equal(pub(g).haunt.attacks[0].hitInMs, 1500);
    } else {
      g.h.setConnected('p1', false, g.getNow()); // p1 is the host
      g.advance(20000);
      assert.equal(pub(g).haunt.hostPaused, true);
      g.h.setConnected('p1', true, g.getNow());
    }
    assert.equal(g.rit().step, 'idle');
    assert.equal(g.rit().creditMs, 0);
    assert.equal(g.rit().tier, 0);
    assert.equal(g.rit().readings, 3);
    g.quiet();
    resurface(g);
    assert.equal(ok(speak(g).r).completed, true, how);
  }
});

test('expireSeats is a batch: independent of id order and duplicates', () => {
  const run = (order) => {
    const g = toFinale(makeHarness({ players: idsOf(4) }));
    for (const id of ['p3', 'p4']) g.h.setConnected(id, false, g.getNow());
    g.advance(S.DISCONNECT_GRACE_MS + 1);
    g.h.expireSeats(order, g.getNow());
    return hash([g.h.getSnapshot('p1'), g.h.getLog(), g.h.checkpoint()]);
  };
  assert.equal(run(['p3', 'p4']), run(['p4', 'p3', 'p4']));
});

test('determinism and checkpoint/restore mid-rite; restore(cp, realNow) rebases and keeps credit', () => {
  const a = midRite();
  const b = midRite();
  assert.equal(hash(a.g.h.checkpoint()), hash(b.g.h.checkpoint()));
  const cp = a.g.h.checkpoint();
  const later = a.g.getNow() + 3600000;
  const re = S.createDeepOneHaunt(a.g.engineOpts);
  re.restore(cp, later);
  assert.equal(re.getNow(), cp.vt);
  let t = later;
  let n = 0;
  for (let i = 0; i < 6; i += 1) {
    t += 500;
    re.advanceTo(t);
    for (const hd of a.s.all) ok(re.dispatch(hd.pid, { type: 'holdAck', commandId: `r${++n}`, stopGeneration: 0, channelId: hd.id }, t));
  }
  assert.equal(ok(re.dispatch('p2', { type: 'finishMirror', commandId: 'f', stopGeneration: 0, attemptId: 'rite-a1', channelId: a.s.mirror.id }, t)).completed, true);
});

// ----------------------------------------------------------------------------------------------- 12b. review r1 regressions
// Every support seat re-acks or re-takes its job; `jobs`: pid -> command.
function keep(g, ms, jobs) {
  for (let t = 0; t < ms; t += 500) {
    for (const [pid, type] of Object.entries(jobs)) {
      const h = g.snap(pid).you.hold;
      if (h) g.cmd(pid, 'holdAck', { channelId: h.id }); else g.cmd(pid, type);
    }
    g.advance(500);
  }
}

test('P1-1: from 4 seats up one silent seat cannot block the finale; 2 and 3 seats still need everybody', () => {
  assert.deepEqual([2, 3, 4, 5, 8].map((n) => S.quotasFor(n).circleHolders), [0, 1, 1, 2, 5]);
  for (const n of [4, 8]) {
    const g = toFinale(makeHarness({ players: idsOf(n) }));
    const idle = `p${n}`;
    const held = [hold(g, 'p1', 'beginLight')];
    for (const id of g.ids.slice(2, -1)) held.push(hold(g, id, 'beginCircle'));
    const m = hold(g, 'p2', 'beginMirror', { cardId: truth(g) });
    g.run(S.MIRROR_MS, [...held, m]);
    assert.equal(ok(g.cmd('p2', 'finishMirror', { channelId: m.id })).completed, true);
    assert.equal(g.snap(idle).you.hold, null);
  }
});

test('P1-2: a Reader who stops, or holds and never finishes, lapses 20 s after the surfacing and another takes over', () => {
  for (const squats of [false, true]) {
    const g = toR3(makeHarness({ players: idsOf(3) }));
    g.quiet();
    readOnce(g, 'p2');
    g.surfaceNow();
    g.advance(S.HOLD_COOLDOWN_MS);
    g.walk('p3', 'spine');
    const jobs = { p1: 'beginCircle', p3: 'beginLight' };
    if (squats) jobs.p2 = 'beginLight';
    keep(g, S.READER_IDLE_MS - S.HOLD_COOLDOWN_MS - 500, jobs);
    assert.equal(g.rit().readerId, 'p2', 'not before 20 s');
    assert.equal(errCode(g.cmd('p3', 'finishLight', { channelId: g.snap('p3').you.hold.id })), 'NOT_READER');
    keep(g, 500, jobs);
    assert.equal(g.rit().readerId, null);
    ok(g.cmd('p3', 'finishLight', { channelId: g.snap('p3').you.hold.id }));
    assert.equal(g.rit().readerId, 'p3');
    assert.equal(g.snap('p3').you.glyphs.length, 2);
  }
});

test('P1-2: at naming the Reader keeps the role only by holding the light; never lapses solo or mid-rite', () => {
  for (const holds of [true, false]) {
    const g = toFinale(makeHarness({ players: idsOf(3) }));
    keep(g, S.READER_IDLE_MS + 1000, holds ? { p1: 'beginLight' } : {});
    assert.equal(g.rit().readerId, holds ? 'p1' : null);
  }
  const solo = toFinale(makeHarness({ players: ['p1'] }));
  solo.run(S.READER_IDLE_MS * 3);
  assert.equal(solo.snap('p1').you.glyphs.length, 3, 'solo keeps its glyphs');
  const rite = toFinale(makeHarness({ players: idsOf(3) }));
  rite.run(S.READER_IDLE_MS - 4000);
  const s = finaleSetup(rite);
  rite.run(5000, s.all);
  assert.equal(rite.rit().step, 'mirror');
  assert.equal(rite.rit().readerId, 'p1');
});

test('P2-2: the seat that spoke a wrong card may not speak again while another non-Reader exists', () => {
  const g = toFinale(makeHarness({ players: idsOf(3) }));
  speak(g, wrongCard(g));
  assert.equal(g.rit().spentSpeakerId, 'p2');
  resurface(g);
  hold(g, 'p1', 'beginLight');
  hold(g, 'p3', 'beginCircle');
  g.walk('p2', 'spine');
  assert.equal(errCode(g.cmd('p2', 'beginMirror', { cardId: truth(g) })), 'SPEAKER_SPENT');
  resurface(g);
  assert.equal(ok(speak(g, null, { speaker: 'p3' }).r).completed, true);
  const duo = toFinale(makeHarness()); // only one possible speaker: no lock-out
  speak(duo, wrongCard(duo));
  resurface(duo);
  assert.equal(ok(speak(duo).r).completed, true);
});

test('P2-3: a disconnect does not shed the Reader role; it passes only when someone else lights; expiry clears it', () => {
  for (const n of [2, 3]) {
    const g = toFinale(makeHarness({ players: idsOf(n) }), 'p2'); // not the host: a host drop freezes play instead
    g.walk('p2', 'spine');
    g.h.setConnected('p2', false, g.getNow());
    g.h.setConnected('p2', true, g.getNow());
    g.advance(S.HOLD_COOLDOWN_MS);
    assert.equal(g.rit().readerId, 'p2');
    hold(g, 'p1', 'beginLight');
    if (n === 3) hold(g, 'p3', 'beginCircle');
    assert.equal(errCode(g.cmd('p2', 'beginMirror', { cardId: truth(g) })), 'READER_CANNOT_SPEAK');
  }
  const g = toFinale(makeHarness({ players: idsOf(3) }), 'p2');
  g.h.setConnected('p2', false, g.getNow());
  g.advance(S.DISCONNECT_GRACE_MS + 1);
  g.mutate((cp) => { cp.rite.reader = 'p2'; cp.rite.readerIdleAt = null; }); // no idle lapse: only the expiry may clear it
  assert.equal(g.rit().readerId, 'p2');
  g.h.expireSeats(['p2'], g.getNow());
  assert.equal(g.rit().readerId, null, 'releaseSeat clears the Reader');
});

test('P2-4: in a party one seat can never stun; two seats hitting together do; solo stuns alone', () => {
  const hit = (g, pid) => { g.walk(pid, 'spine'); return ok(g.cmd(pid, 'strike', { targetId: 'deep-one' })).suppressedNow; };
  const g = toR3(makeHarness({ players: idsOf(3) }));
  g.quiet();
  g.surfaceNow();
  for (let i = 0; i < 12; i += 1) { assert.equal(hit(g, 'p1'), false); g.advance(1000); }
  assert.equal(pub(g).deepOne.recoveries, 0);
  assert.equal(hit(g, 'p2'), true);
  const solo = toR3(makeHarness({ players: ['p1'] }));
  solo.quiet();
  solo.surfaceNow();
  assert.deepEqual([0, 1, 2].map(() => { const r = hit(solo, 'p1'); solo.advance(1000); return r; }), [false, false, true]);
});

test('P2-5: a second slip inside the open grace shares the window; the window never moves', () => {
  const { g, who, s } = midRite();
  g.run(1500, s.all.filter((x) => x !== who.circle && x !== who.light)); // both phones lapse together
  assert.equal(g.rit().step, 'mirror');
  assert.equal(g.rit().tier, 0);
  const left = g.rit().graceRemainingMs;
  g.cmd(who.speaker.pid, 'cancel', { channelId: who.speaker.id });
  assert.equal(g.rit().graceRemainingMs, left);
  g.advance(left);
  assert.equal(g.rit().step, 'idle');
  assert.equal(g.rit().tier, 1);
});

test('P2-6: the spoken card is public while it is being spoken, and only then', () => {
  const g = toFinale(makeHarness({ players: idsOf(3) }));
  assert.equal(g.rit().spokenCardId, null);
  const bad = wrongCard(g);
  const s = finaleSetup(g, bad);
  assert.equal(g.rit().spokenCardId, bad);
  g.run(S.MIRROR_MS, s.all);
  ok(g.cmd(s.speaker, 'finishMirror', { channelId: s.mirror.id }));
  assert.equal(g.rit().spokenCardId, null);
});

test('P2-8: the Undertow schedule stands still while a seat is unsettled', () => {
  const g = toR3(makeHarness({ players: idsOf(3) }));
  g.quiet();
  g.h.setConnected('p3', false, g.getNow());
  g.advance(S.DISCONNECT_GRACE_MS);
  g.mutate((cp) => { cp.rite.nextUndertowAt = cp.vt + 5000; });
  g.advance(20000);
  assert.equal(logs(g, 'attack-started').length, 0);
  assert.equal(g.h.checkpoint().rite.nextUndertowAt - g.h.checkpoint().vt, 5000);
});

test('P2-8: a tier gain spawns one husk per player at once', () => {
  const g = toFinale(makeHarness({ players: idsOf(3) }));
  g.mutate((cp) => { cp.shadows = []; });
  speak(g, wrongCard(g));
  assert.equal(pub(g).haunt.shadowCount, 3);
});

test('P2-8: a hold past its cap ends at the break', () => {
  const g = toFinale(makeHarness({ players: idsOf(3) }));
  const circle = hold(g, 'p3', 'beginCircle');
  g.run(15000, [circle]);
  const s = finaleSetup(g);
  g.run(6000, s.all);
  assert.ok(g.snap('p3').you.hold, 'caps are off during the final hold');
  g.cmd('p2', 'move', { toNodeId: 'hall-fork' });
  assert.equal(g.rit().step, 'idle');
  assert.equal(g.snap('p3').you.hold, null);
});

test('revive: two revivers run side by side; the first to finish wins and the other is dropped', () => {
  const g = toR3(makeHarness({ players: idsOf(3) }));
  g.quiet();
  g.mutate((cp) => { const p = cp.players.find((x) => x.id === 'p3'); p.downed = true; p.hp = 0; });
  ok(g.cmd('p1', 'revive', { targetId: 'p3' }));
  g.advance(1000);
  ok(g.cmd('p2', 'revive', { targetId: 'p3' })); // nobody can squat the revive
  g.advance(1500);
  ok(g.cmd('p1', 'cancelRevive'));
  ok(g.cmd('p1', 'revive', { targetId: 'p3' }));
  g.advance(S.REVIVE_MS - 1500);
  assert.equal(g.snap('p3').you.downed, false, 'p2 was not reset by the other seat');
  assert.deepEqual(pub(g).haunt.revives, []);
  g.advance(S.REVIVE_MS);
  assert.equal(logs(g, 'revived').length, 1);
});

// ----------------------------------------------------------------------------------------------- 12b. review r2
// Three clean readings by `reader` again after a break, then the elder back with naming open.
function reread(g, reader = 'p1') {
  resurface(g);
  g.quiet();
  for (let i = 0; i < 3; i += 1) readOnce(g, reader);
  g.surfaceNow();
  g.advance(S.HOLD_COOLDOWN_MS);
}

test('r2 P1-1: from 4 seats a speaker who lets go and breaks the rite may not take the mirror again', () => {
  const g = toFinale(makeHarness({ players: idsOf(4) }));
  const s = finaleSetup(g);
  g.cmd('p2', 'cancel', { channelId: s.mirror.id }); // lets go once and stays away
  g.run(S.GRACE_MS - 500, s.support);
  g.advance(500);
  assert.equal(g.rit().tier, 1);
  reread(g);
  hold(g, 'p1', 'beginLight');
  hold(g, 'p4', 'beginCircle');
  g.walk('p2', 'spine');
  assert.equal(errCode(g.cmd('p2', 'beginMirror', { cardId: truth(g) })), 'SPEAKER_SPENT');
  assert.equal(g.rit().brokeSpeakerId, 'p2');
  assert.equal(ok(speak(g, null, { speaker: 'p3' }).r).completed, true);
});

test('a speaker who fills the hold and never finishes is remembered, whatever breaks the rite', () => {
  const g = toFinale(makeHarness({ players: idsOf(4) }));
  const s = finaleSetup(g);
  g.run(S.MIRROR_MS + 500, [...s.support, s.mirror]);
  assert.equal(g.rit().creditMs, S.MIRROR_MS);
  g.cmd('p4', 'move', { toNodeId: 'hall-fork' }); // the circle gives way while p2 still holds
  assert.equal(g.rit().step, 'idle');
  assert.equal(g.rit().brokeSpeakerId, 'p2');
});

test('r2 P1-1: no lock-out when another seat broke the rite, or at 3 seats', () => {
  const other = toFinale(makeHarness({ players: idsOf(4) }));
  finaleSetup(other);
  other.cmd('p4', 'move', { toNodeId: 'hall-fork' }); // the circle breaks it
  assert.equal(other.rit().step, 'idle');
  assert.equal(other.rit().brokeSpeakerId, null);
  const g = toFinale(makeHarness({ players: idsOf(3) }));
  finaleSetup(g);
  g.cmd('p2', 'move', { toNodeId: 'hall-fork' });
  assert.equal(g.rit().brokeSpeakerId, 'p2');
  reread(g);
  assert.equal(ok(speak(g, null, { speaker: 'p2' }).r).completed, true);
});

test('r2 former Reader: refused at 3 and 4 seats after one role change', () => {
  for (const n of [3, 4]) {
    const g = toFinale(makeHarness({ players: idsOf(n) }), 'p2');
    g.advance(S.READER_IDLE_MS); // p2 holds no light: the role lapses
    g.advance(S.HOLD_COOLDOWN_MS);
    hold(g, 'p3', 'beginLight');
    assert.equal(g.rit().readerId, 'p3');
    assert.deepEqual(g.rit().readByIds, ['p2', 'p3']);
    hold(g, n === 3 ? 'p1' : 'p4', 'beginCircle');
    g.walk('p2', 'spine');
    assert.equal(errCode(g.cmd('p2', 'beginMirror', { cardId: truth(g) })), 'READER_CANNOT_SPEAK', `${n} seats`);
  }
});

test('r2 former Reader may speak when one wrong card, one role change and one idle seat leave nobody else (no deadlock)', () => {
  const g = toFinale(makeHarness({ players: idsOf(4) }));
  speak(g, wrongCard(g), { speaker: 'p3' });
  resurface(g);
  g.quiet();
  g.advance(S.READER_IDLE_MS); // p1 holds no light: the role lapses
  assert.equal(g.rit().readerId, null);
  g.surfaceNow();
  hold(g, 'p2', 'beginLight');
  assert.equal(g.rit().readerId, 'p2');
  hold(g, 'p3', 'beginCircle'); // p4 does nothing
  const m = hold(g, 'p1', 'beginMirror', { cardId: truth(g) });
  g.run(S.MIRROR_MS, [m, ...['p2', 'p3'].map((pid) => ({ pid, id: g.snap(pid).you.hold.id }))]);
  assert.equal(ok(g.cmd('p1', 'finishMirror', { channelId: m.id })).completed, true);
});

test('r2 duo: the Reader role never moves, so the Reader can never speak', () => {
  const g = toFinale(makeHarness(), 'p2'); // not the host: a host drop freezes play instead
  g.advance(S.READER_IDLE_MS * 3);
  assert.equal(g.rit().readerId, 'p2');
  g.h.setConnected('p2', false, g.getNow());
  hold(g, 'p1', 'beginLight');
  assert.equal(g.rit().readerId, 'p2');
  assert.deepEqual(g.rit().readByIds, ['p2']);
  g.h.setConnected('p2', true, g.getNow());
  g.walk('p2', 'spine');
  assert.equal(errCode(g.cmd('p2', 'beginMirror', { cardId: truth(g) })), 'READER_CANNOT_SPEAK');
});

test('r2 P2-2: at naming a lit Reader keeps the role at 20 s and loses it at 40 s', () => {
  const g = toFinale(makeHarness({ players: idsOf(3) }));
  keep(g, S.READER_IDLE_MS + 1000, { p1: 'beginLight' });
  assert.equal(g.rit().readerId, 'p1');
  keep(g, S.READER_IDLE_MS, { p1: 'beginLight' });
  assert.notEqual(g.rit().readerId, 'p1');
});

test('r2 P2-3: when a Reader on the circle lapses, the light holder takes over', () => {
  const g = toFinale(makeHarness({ players: idsOf(3) }));
  g.walk('p1', 'hall');
  g.walk('p3', 'spine');
  g.advance(2000);
  keep(g, S.READER_IDLE_MS - 2000, { p1: 'beginCircle', p3: 'beginLight' });
  assert.equal(g.rit().readerId, 'p3');
  assert.equal(g.snap('p3').you.glyphs.length, 3);
});

test('r2 P2-4: a checkpoint without a Reader timer still lapses', () => {
  const g = toFinale(makeHarness({ players: idsOf(3) }));
  g.mutate((cp) => { cp.rite.readerIdleAt = null; });
  g.advance(S.READER_IDLE_MS);
  assert.equal(g.rit().readerId, null);
});

test('r2 lapse: none during the final hold, even with the Reader holding nothing', () => {
  const g = toFinale(makeHarness({ players: idsOf(4) }));
  g.run(S.READER_IDLE_MS - 3000);
  const s = finaleSetup(g, null, { light: 'p3' });
  g.run(4000, s.all);
  assert.equal(g.rit().step, 'mirror');
  assert.equal(g.rit().readerId, 'p1');
});

test('r2 lapse: repeats every 20 s while the elder stays up', () => {
  const g = toFinale(makeHarness({ players: idsOf(3) }));
  g.advance(S.READER_IDLE_MS);
  assert.equal(g.rit().readerId, null);
  const l = hold(g, 'p3', 'beginLight');
  ok(g.cmd('p3', 'cancel', { channelId: l.id }));
  g.advance(S.READER_IDLE_MS);
  assert.equal(g.rit().readerId, null);
});

test('r2 lapse: the timer stands still while a seat is unsettled', () => {
  const g = toFinale(makeHarness({ players: idsOf(4) }));
  g.mutate((cp) => { cp.rite.readerIdleAt = cp.vt + FAR; });
  g.h.setConnected('p4', false, g.getNow());
  g.advance(S.DISCONNECT_GRACE_MS);
  g.mutate((cp) => { cp.rite.readerIdleAt = cp.vt + 5000; });
  g.advance(20000);
  assert.equal(g.rit().readerId, 'p1');
  assert.equal(g.h.checkpoint().rite.readerIdleAt - g.h.checkpoint().vt, 5000);
});

test('r2 lapse: lands exactly on time inside one coarse step', () => {
  const g = toFinale(makeHarness({ players: idsOf(3) }));
  g.advance(S.READER_IDLE_MS + 5000);
  assert.equal(g.rit().readerId, null);
  assert.equal(g.h.checkpoint().rite.readerIdleAt - g.h.checkpoint().vt, S.READER_IDLE_MS - 5000);
});

test('r2 the spent speaker is kept across a break', () => {
  const g = toFinale(makeHarness({ players: idsOf(4) }));
  speak(g, wrongCard(g));
  resurface(g);
  finaleSetup(g, null, { speaker: 'p3' });
  g.cmd('p3', 'move', { toNodeId: 'hall-fork' });
  assert.equal(g.rit().readings, 0, 'the rite broke');
  assert.equal(g.rit().spentSpeakerId, 'p2');
  reread(g);
  hold(g, 'p1', 'beginLight');
  hold(g, 'p4', 'beginCircle');
  g.walk('p2', 'spine');
  assert.equal(errCode(g.cmd('p2', 'beginMirror', { cardId: truth(g) })), 'SPEAKER_SPENT');
});

// ----------------------------------------------------------------------------------------------- 13. bots, pacing
function mulberry(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 0x100000000; };
}
// hopMs = walking pace; notice = husk reaction; idleP = not looking at the phone; jitterP = shaky hands per held tick.
const STYLES = {
  careful: { hopMs: 2000, notice: 1500, idleP: 0.02, dodgeP: 0.9, jitterP: 0.001, misreadP: 0, watchTide: true, timeTide: true },
  ordinary: { hopMs: 3500, notice: 3000, idleP: 0.1, dodgeP: 0.6, jitterP: 0.004, misreadP: 0.12, watchTide: true },
  sloppy: { hopMs: 4500, notice: 4500, idleP: 0.2, dodgeP: 0.3, jitterP: 0.012, misreadP: 0.25, watchTide: false },
};
const distOf = (g, a, b) => g.path(a, b).length;

function botTick(g, pid, o) {
  const s = g.snap(pid);
  const me = s.you;
  const hz = s.haunt;
  const rit = hz.ritual;
  const ph = hz.phase;
  if (ph.startsWith('BREATHER')) { if (pid === g.h.getHost()) g.cmd(pid, 'skipBreather'); return; }
  if (!['R1', 'R2', 'R3'].includes(ph) || me.downed) return;
  const walk = (to) => {
    if (me.nodeId === to || s.at < (o.nextHop.get(pid) || 0)) return me.nodeId === to;
    o.nextHop.set(pid, s.at + o.hopMs);
    g.cmd(pid, 'move', { toNodeId: g.path(me.nodeId, to)[0] });
    return g.node(pid) === to;
  };
  const threats = hz.attacks.filter((a) => (a.creatureId === 'deep-one' ? a.nodeId === me.nodeId : a.targetId === pid));
  const holding = me.hold;
  if (!holding && o.rnd() < o.idleP) return;
  if (!holding && threats.length && Math.min(...threats.map((a) => a.hitInMs)) <= 500 && o.rnd() < o.dodgeP) { g.cmd(pid, 'sidestep'); return; }
  const up = s.players.filter((p) => !p.downed && p.connected).map((p) => p.id);
  const downedMate = s.players.find((p) => p.downed && p.connected && distOf(g, me.nodeId, p.nodeId) <= 1);
  if (holding) {
    if (rit.step !== 'mirror' && threats.length && o.rnd() < o.dodgeP) { g.cmd(pid, 'cancel', { channelId: holding.id }); return; }
    if (downedMate && rit.step !== 'mirror' && !hz.revives.some((r) => r.targetId === downedMate.id)) { g.cmd(pid, 'cancel', { channelId: holding.id }); return; }
    if (o.rnd() < o.jitterP) { g.cmd(pid, 'reportMotion', { isStill: false }); g.cmd(pid, 'reportMotion', { isStill: false }); return; }
    g.cmd(pid, 'reportMotion', { isStill: true });
    if (!g.cmd(pid, 'holdAck', { channelId: holding.id }).ok) return;
    if (holding.kind === S.LIGHT_KIND && rit.readings < 3 && holding.creditMs >= S.READ_MS) g.cmd(pid, 'finishLight', { channelId: holding.id });
    else if (holding.kind === S.MIRROR_KIND && holding.creditMs >= S.MIRROR_MS) g.cmd(pid, 'finishMirror', { channelId: holding.id });
    return;
  }
  if (downedMate && !hz.revives.some((r) => r.targetId === downedMate.id) && g.cmd(pid, 'revive', { targetId: downedMate.id }).ok) return;
  if (hz.revives.some((r) => r.reviverId === pid)) return;
  const fight = () => {
    const known = hz.enemies.filter((e) => {
      const key = `${pid}:${e.id}`;
      if (!o.seen.has(key)) o.seen.set(key, s.at + o.notice * (0.5 + o.rnd()));
      return s.at >= o.seen.get(key);
    });
    const near = known.sort((a, b) => distOf(g, me.nodeId, a.nodeId) - distOf(g, me.nodeId, b.nodeId))[0];
    if (!near) return false;
    if (distOf(g, me.nodeId, near.nodeId) > 1) walk(g.path(me.nodeId, near.nodeId).slice(-2)[0]);
    else g.cmd(pid, 'strike', { targetId: near.id });
    return true;
  };
  const wet = (node) => hz.tide.floodedNodeId === node || (o.watchTide && hz.tide.warningNodeId === node);
  const lightFrom = () => (wet('spine') || (o.timeTide && hz.tide.nextNodeId === 'spine' && hz.tide.nextWarningInMs < 3000) ? rit.poolNodeId : 'spine');
  const huskHere = hz.enemies.some((e) => distOf(g, me.nodeId, e.nodeId) <= 1);
  if (ph === 'R1' || (ph === 'R2' && (rit.practiceDone || !rit.surfaced))) { fight(); return; }
  const solo = s.players.length === 1;
  const reader = rit.readerId && up.includes(rit.readerId) ? rit.readerId : up[0];
  if (rit.readings < 3) {
    const lure = solo ? null : up.find((x) => x !== reader);
    if (pid === reader) {
      if (huskHere && fight()) return;
      if (!rit.surfaced) { if (!fight()) walk('spine'); return; }
      if (walk(lightFrom())) g.cmd(pid, 'beginLight');
    } else if (pid === lure) {
      if (huskHere && fight()) return;
      if (walk('hall') && !wet('hall')) g.cmd(pid, 'beginCircle');
    } else fight();
    return;
  }
  // finale: the Reader lights, the next hero speaks what the Reader calls out, the rest hold the circle
  // a seat whose card was wrong answers SPEAKER_SPENT: the party hands the card to someone else
  const speaker = solo ? pid : (up.find((x) => x !== reader && x !== rit.spentSpeakerId) || up.find((x) => x !== reader));
  const light = solo ? null : (up.includes(reader) && reader !== speaker ? reader : up.find((x) => x !== speaker));
  if (huskHere && rit.step !== 'mirror' && fight()) return;
  if (!rit.surfaced) { if (!fight()) walk(pid === speaker || pid === light ? 'spine' : 'hall'); return; }
  if (pid === speaker) {
    if (!walk('spine')) return;
    if (o.watchTide && rit.step === 'idle') {
      const risky = (node) => wet(node) || (o.timeTide && hz.tide.nextNodeId === node && hz.tide.nextWarningInMs < 3000);
      if (solo ? risky('spine') : s.players.length > 2 && risky('hall')) return;
    }
    let card = me.cardId;
    if (!card) {
      const called = g.snap(rit.readerId || pid).you.glyphs.slice();
      if (called.length < 3) return;
      if (!o.misread.has(rit.attemptId)) o.misread.set(rit.attemptId, o.rnd() < o.misreadP ? Math.floor(o.rnd() * 3) : -1);
      const slot = o.misread.get(rit.attemptId);
      if (slot >= 0) called[slot] = S.GLYPHS[slot].find((x) => x !== called[slot]);
      const match = rit.cards.find((c) => !c.struck && c.glyphs.join() === called.join()) || rit.cards.find((c) => !c.struck);
      card = match.id;
    }
    g.cmd(pid, 'beginMirror', { cardId: card });
  } else if (pid === light) {
    if (walk(lightFrom())) g.cmd(pid, 'beginLight');
  } else if (walk('hall') && !wet('hall')) g.cmd(pid, 'beginCircle');
  else if (me.nodeId === 'hall') fight();
}

function playBots(n, seed, style, extra = {}) {
  const players = idsOf(n);
  const g = makeHarness({ players, seed, matchNonce: seed * 31 + 7 });
  const o = Object.assign({ rnd: mulberry(seed * 7919 + n), seen: new Map(), nextHop: new Map(), misread: new Map() }, STYLES[style], extra);
  g.cmd('p1', 'begin');
  g.cmd('p1', 'start');
  let r3Start = null;
  let stuck = 0;
  for (let t = 0; t < 1200000 && !['COMPLETE', 'FAILED'].includes(g.h.getPhase()); t += 500) {
    if (g.h.getPhase() === 'R3' && r3Start === null) r3Start = g.getNow();
    for (const pid of players) botTick(g, pid, o);
    if (extra.check) stuck += extra.check(g);
    g.advance(500);
  }
  const log = g.h.getLog();
  const r3Hits = log.filter((e) => e.type === 'hit' && e.phase === 'R3');
  return {
    g, log, stuck, end: g.h.getPhase(), outcome: pub(g).deepOne.outcome,
    r3ms: r3Start === null ? null : g.getNow() - r3Start,
    hpDamage: r3Hits.reduce((a, e) => a + (e.source === 'undertow' ? S.UNDERTOW_DAMAGE : S.SHADOW_DAMAGE), 0),
    resets: log.filter((e) => e.type === 'STAGE_RESET').length,
  };
}

test('full runs from the lobby: careful bots banish the Deep One at 1, 2, 3 and 8 seats using public commands only', () => {
  for (const n of [1, 2, 3, 8]) {
    const r = playBots(n, 7, 'careful');
    assert.equal(r.outcome, 'DEEP_ONE_BANISHED', `${n} seats: ${r.outcome}`);
    assert.equal(r.log.filter((e) => e.type === 'complete').length, 1);
  }
});

test('no dead state: solo and duo always have an accepted command before an outcome (move is always legal)', () => {
  for (const n of [1, 2]) {
    let checked = 0;
    playBots(n, 3, 'sloppy', {
      check: (g) => {
        if (!['R1', 'R2', 'R3'].includes(g.h.getPhase())) return 0;
        const standing = g.ids.filter((id) => !g.snap(id).you.downed);
        assert.ok(standing.length >= 1, 'a live round with nobody standing');
        checked += 1;
        return 0;
      },
    });
    assert.ok(checked > 100);
  }
});

test(`pacing: ordinary-play R3 median 90-180 s with real damage; careful can win (${PACE_N} seeds per cell)`, () => {
  const table = [];
  for (const style of ['careful', 'ordinary', 'sloppy']) {
    for (const n of [1, 2, 3, 5, 8]) {
      const rows = [];
      for (let seed = 1; seed <= PACE_N; seed += 1) rows.push(playBots(n, seed, style));
      const done = rows.filter((r) => r.end === 'COMPLETE');
      const ms = done.map((r) => r.r3ms).sort((a, b) => a - b);
      const at = (p) => (ms.length ? ms[Math.min(ms.length - 1, Math.floor(ms.length * p))] / 1000 : null);
      const losses = {};
      for (const r of rows.filter((x) => x.end !== 'COMPLETE')) losses[r.outcome] = (losses[r.outcome] || 0) + 1;
      table.push({
        style, seats: n, won: `${done.length}/${rows.length}`, minS: at(0), medianS: at(0.5), p90S: at(0.9),
        dmg: Math.round(rows.reduce((a, r) => a + r.hpDamage, 0) / rows.length), breaks: rows.reduce((a, r) => a + r.resets, 0), losses,
      });
    }
  }
  console.log('PACING TABLE (R3 seconds of winning runs, mean HP damage per run)\n' + table.map((t) => JSON.stringify(t)).join('\n'));
  for (const t of table) {
    if (t.style === 'careful') assert.ok(Number(t.won.split('/')[0]) >= PACE_N * 0.9, JSON.stringify(t));
    if (t.style === 'ordinary') {
      assert.ok(Number(t.won.split('/')[0]) >= PACE_N * 0.5, JSON.stringify(t));
      assert.ok(t.medianS >= 90 && t.medianS <= (t.seats === 1 ? 240 : 180), JSON.stringify(t));
      assert.ok(t.dmg >= 20, JSON.stringify(t));
    }
  }
});

// ----------------------------------------------------------------------------------------------- 14. chunk independence, exports
function scripted(seed, chunked) {
  const rnd = mulberry(seed * 104729 + 3);
  const pick = (n) => Math.floor(rnd() * n);
  const chunkRnd = mulberry(seed + 4242);
  const g = toFinale(makeHarness({ players: idsOf(3), seed, matchNonce: seed + 17 }));
  g.mutate((cp) => {
    for (const e of cp.shadows) { e.nextMoveAt = cp.vt + 4000; e.nextAtkAt = cp.vt + 6000; }
    cp.nextBeatAt = cp.vt + 9000; cp.rite.nextUndertowAt = cp.vt + 2000 + pick(3000); cp.rite.tideAt = cp.vt + 1000 + pick(9000);
  });
  const to = (t) => {
    if (!chunked) { if (t > g.getNow()) { g.setNow(t); g.h.advanceTo(t); } return; }
    while (g.getNow() < t) { const step = Math.min(t - g.getNow(), 1 + Math.floor(chunkRnd() * 1900)); g.setNow(g.getNow() + step); g.h.advanceTo(g.getNow()); }
  };
  const s = finaleSetup(g, pick(2) ? truth(g) : wrongCard(g));
  const trace = [];
  const base = g.getNow();
  const cut = 1 + pick(10);
  const dropped = s.all[pick(3)];
  for (let i = 1; i <= 12; i += 1) {
    to(base + 450 * i + pick(60));
    for (const hd of s.all) if (g.snap(hd.pid).you.hold && !(hd === dropped && i >= cut)) g.cmd(hd.pid, 'holdAck', { channelId: g.snap(hd.pid).you.hold.id });
    trace.push(hash(['p1', 'p2', 'p3'].map((id) => g.h.getSnapshot(id))));
  }
  if (pick(3) === 0) { g.h.setConnected('p3', false, g.getNow()); to(g.getNow() + S.DISCONNECT_GRACE_MS + 1); g.h.expireSeats(['p3'], g.getNow()); }
  to(g.getNow() + 45000);
  trace.push(hash(g.h.getLog()));
  return { trace, cp: hash(g.h.checkpoint()) };
}

test(`property: chunked advance equals one coarse advance (${EQUIV_N} seeds: holds, grace, expiry, tide, undertow)`, () => {
  for (let seed = 1; seed <= EQUIV_N; seed += 1) {
    const a = scripted(seed, false);
    const b = scripted(seed, true);
    assert.deepEqual(b.trace, a.trace, `trace diverged for seed ${seed}`);
    assert.equal(b.cp, a.cp, `checkpoint diverged for seed ${seed}`);
  }
});

test('exports and nodes: constants match the spec; only playable nodes are used', () => {
  assert.equal(S.SCENARIO_ID, 'H2-01.deep-one-name');
  assert.deepEqual([S.READ_MS, S.MIRROR_MS, S.GRACE_MS, S.HOLD_CAP_MS, S.MIRROR_CAP_MS, S.HOLD_COOLDOWN_MS], [5000, 5000, 5000, 20000, 13000, 3000]);
  assert.deepEqual([S.DIVE_PARTY_MS, S.DIVE_SOLO_MS, S.R3_LIMIT_MS, S.WRONG_LIMIT, S.TIER_CAP], [22000, 35000, 360000, 2, 2]);
  assert.deepEqual([S.UNDERTOW_EVERY_MS, S.UNDERTOW_SOLO_EVERY_MS], [[22000, 20000, 18000], [30000, 25000, 20000]]);
  assert.deepEqual([S.READER_IDLE_MS, S.MIN_DISTINCT_STRIKERS], [20000, 2]);
  assert.equal(new Set(S.CARDS.map((c) => c.glyphs.join())).size, 8);
  for (const n of [...S.POOL_NODES, ...S.SPAWN_CYCLE, ...S.TIDE_NODES, S.CIRCLE_NODE, S.MIRROR_NODE]) assert.ok(S.PLAYABLE_NODES.includes(n));
});
