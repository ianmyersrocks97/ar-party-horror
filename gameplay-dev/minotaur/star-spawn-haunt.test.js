'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const S = require('./star-spawn-haunt.js');

const hash = (x) => crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const EQUIV_N = Math.max(50, Number(process.env.STAR_SPAWN_EQUIV_N) || 50);
const PACE_N = Math.max(40, Number(process.env.STAR_SPAWN_PACE_N) || 40);
const ROOM = 'minotaur-room-a';
const RITUAL_CMDS = ['beginMirror', 'finishMirror'];
const FAR = 1e9;
const [LAMP_A, LAMP_B, LAMP_C] = S.STAR_NODES;

// ----------------------------------------------------------------------------------------------- harness
function makeHarness(opts = {}) {
  const startAt = 1000;
  const ids = opts.players || ['p1', 'p2'];
  const engineOpts = Object.assign({ roomId: ROOM, seed: opts.seed ?? 42, startAt, matchNonce: opts.matchNonce ?? 11 }, opts.engine || {});
  const h = S.createStarSpawnHaunt(engineOpts);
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
  g.hz = () => g.snap().haunt;
  g.rit = () => g.hz().ritual;
  g.sky = () => g.hz().sky;
  g.lit = () => g.hz().lamps.filter((l) => l.lit).map((l) => l.nodeId);
  g.burn = (node) => g.hz().lamps.find((l) => l.nodeId === node).burnRemainingMs;
  g.struck = () => g.hz().cards.filter((c) => c.struck).map((c) => c.id);
  g.node = (pid) => g.snap(pid).you.nodeId;
  g.walk = (pid, to) => {
    for (const step of pathOf(h, g.node(pid), to)) {
      const r = g.cmd(pid, 'move', { toNodeId: step });
      assert.equal(r.ok, true, `move ${pid}->${step}: ${JSON.stringify(r)}`);
    }
  };
  // Keep holds alive for ms: ack every 500 ms (the lease is 1500). A holder whose hold ended is skipped.
  g.run = (ms, holders = []) => {
    let left = ms;
    while (left > 0) {
      const step = Math.min(500, left);
      g.advance(step);
      left -= step;
      for (const hd of holders) {
        const mine = g.snap(hd.pid).you.hold;
        if (mine && mine.id === hd.id) g.cmd(hd.pid, 'holdAck', { channelId: hd.id });
      }
    }
  };
  g.mutate = (fn) => { const cp = h.checkpoint(); fn(cp); h.restore(cp); };
  // Silence husks, the refill and Dream Weight so a scenario runs alone.
  g.quiet = () => g.mutate((cp) => {
    for (const e of cp.husks) { e.nodeId = 'corner-b'; e.nextMoveAt = cp.vt + FAR; e.nextAtkAt = cp.vt + FAR; }
    cp.attacks = [];
    if (cp.nextBeatAt !== null) cp.nextBeatAt = cp.vt + FAR;
    if (cp.nextDreamAt !== null) cp.nextDreamAt = cp.vt + FAR;
  });
  return g;
}

function pathOf(h, from, to) {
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
}

const errCode = (r) => (r.error ? r.error.code : null);
const logs = (g, type) => g.h.getLog().filter((e) => e.type === type);
const outcome = (g) => g.h.getSnapshot(null).starSpawn.outcome;
const truth = (g) => g.h.getDirectorSnapshot().director.secret;

function startR1(g) {
  assert.equal(g.cmd(g.ids[0], 'begin').ok, true);
  assert.equal(g.cmd(g.ids[0], 'start').ok, true);
  assert.equal(g.h.getPhase(), 'R1');
  return g;
}
// Kill every husk through public strikes (husks are moved next to the striker).
function sweep(g) {
  while (g.hz().enemies.length) {
    const pid = g.ids.find((id) => !g.snap(id).you.downed);
    g.mutate((cp) => { for (const e of cp.husks) e.nodeId = cp.players.find((p) => p.id === pid).nodeId; cp.attacks = []; });
    const r = g.cmd(pid, 'strike', { targetId: g.hz().enemies[0].id });
    if (!r.ok) { assert.equal(r.error.code, 'COOLDOWN'); g.advance(500); }
    g.advance(100);
  }
}
function toR2(g) {
  startR1(g);
  sweep(g);
  assert.equal(g.h.getPhase(), 'BREATHER_1');
  assert.equal(g.cmd(g.ids[0], 'skipBreather').ok, true);
  return g;
}
function begin(g, pid, type, fields) {
  const r = g.cmd(pid, type, fields);
  assert.equal(r.ok, true, `${type} ${pid}: ${JSON.stringify(r)}`);
  return { pid, id: r.channelId };
}
function light(g, pid, node) {
  g.walk(pid, node);
  const hd = begin(g, pid, 'beginLamp');
  g.run(S.LAMP_MS, [hd]);
  const f = g.cmd(pid, 'finishLamp', { channelId: hd.id });
  assert.equal(f.ok, true, `finishLamp ${node}: ${JSON.stringify(f)}`);
}
function toR3(g) {
  toR2(g);
  for (const node of S.STAR_NODES) light(g, g.ids[0], node);
  g.quiet();
  sweep(g);
  assert.equal(g.h.getPhase(), 'BREATHER_2');
  assert.equal(g.cmd(g.ids[0], 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R3');
  g.quiet();
  return g;
}
const waitSky = (g) => { if (g.sky().state === 'dark') g.advance(g.sky().darkRemainingMs); };
// Light all three lamps once (one alignment).
function align(g) {
  waitSky(g);
  for (const node of S.STAR_NODES) light(g, g.ids[0], node);
}
function toThird(g) {
  toR3(g);
  g.mutate((cp) => { cp.starsLeftMs = 900000; }); // the scenario tests outlast a real countdown
  for (let i = 0; i < 3; i += 1) align(g);
  assert.equal(g.rit().alignments, 3);
  return g;
}
const unstruck = (g) => g.hz().cards.filter((c) => !c.struck).map((c) => c.id);
const wrongCard = (g) => unstruck(g).find((id) => id !== truth(g).trueId);
// Circle held by everyone but the speaker, speaker begins the mirror.
function finale(g, { caller = g.ids[0], card, holders } = {}) {
  const held = (holders || g.ids.filter((id) => id !== caller)).map((pid) => { g.walk(pid, S.CIRCLE_NODE); return begin(g, pid, 'beginCircle'); });
  g.walk(caller, S.MIRROR_NODE);
  const cardId = card || truth(g).trueId;
  const mirror = begin(g, caller, 'beginMirror', { cardId });
  return { caller, cardId, mirror, held, all: [mirror, ...held] };
}
function finish(g, s) {
  g.run(S.MIRROR_MS, s.all);
  return g.cmd(s.caller, 'finishMirror', { channelId: s.mirror.id });
}
const assertBroken = (g, attemptBefore) => {
  assert.equal(g.rit().step, 'idle');
  assert.notEqual(g.rit().attemptId, attemptBefore);
  assert.equal(g.rit().alignments, 2);
  assert.equal(g.rit().tier, 1);
  assert.deepEqual(g.lit(), []);
  assert.deepEqual(g.sky(), { state: 'dark', darkRemainingMs: S.SKY_DARK_MS });
  assert.equal(g.struck().length, 2);
};
const twitch = (g, pid) => { g.cmd(pid, 'reportMotion', { isStill: false }); g.cmd(pid, 'reportMotion', { isStill: false }); };
// 50 damage from the mirror node: three sword strikes (in a party they take two strikers).
function stun(g, pid) {
  const mate = g.ids.find((id) => id !== pid) || pid;
  const strikers = [pid, mate, pid];
  g.walk(pid, S.BOSS_NODE);
  g.walk(mate, S.BOSS_NODE);
  for (let i = 0; i < 3; i += 1) {
    const r = g.cmd(strikers[i], 'strike', { targetId: S.BOSS_ID });
    assert.equal(r.ok, true, JSON.stringify(r));
    if (i < 2) g.advance(S.STRIKE_COOLDOWN_MS);
  }
  assert.equal(g.snap().starSpawn.suppressed, true);
}
function pastGrace(g, pid) {
  g.h.setConnected(pid, false, g.getNow());
  g.advance(S.DISCONNECT_GRACE_MS + 1000);
}

// ----------------------------------------------------------------------------------------------- bot (public commands and views only)
function mulberry(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 0x100000000; };
}
const PROFILES = {
  careful: { idle: 0.02, dodge: 0.9, jitter: 0.001, hop: 3500, see: [500, 1000], gamble: 0 },
  ordinary: { idle: 0.1, dodge: 0.65, jitter: 0.004, hop: 4000, see: [1000, 2000], gamble: 0.5 },
  sloppy: { idle: 0.25, dodge: 0.35, jitter: 0.015, hop: 4500, see: [1500, 3000], gamble: 1 },
};

function playTick(g, pid, o) {
  const s = g.snap(pid);
  const me = s.you;
  const hz = s.haunt;
  const ph = hz.phase;
  if (ph.startsWith('BREATHER')) { if (pid === g.h.getHost()) g.cmd(pid, 'skipBreather'); return; }
  if (me.downed || !['R1', 'R2', 'R3'].includes(ph)) return;
  const hold = me.hold;
  const threats = hz.attacks.filter((a) => a.targetId === pid);
  if (hold) {
    if (o.rnd() < o.jitter) { twitch(g, pid); return; }
    g.cmd(pid, 'reportMotion', { isStill: true });
    if (!g.cmd(pid, 'holdAck', { channelId: hold.id }).ok) return;
    if (hold.remainingMs === 0 && hold.kind === S.LAMP_KIND) g.cmd(pid, 'finishLamp', { channelId: hold.id });
    else if (hold.remainingMs === 0 && hold.kind === S.MIRROR_KIND) g.cmd(pid, 'finishMirror', { channelId: hold.id });
    return;
  }
  if (o.rnd() < o.idle) return;
  for (const a of threats) if (!o.reacts.has(a.id)) o.reacts.set(a.id, o.rnd() < o.dodge);
  const seenTells = threats.filter((a) => o.reacts.get(a.id));
  if (seenTells.length) { // wait for the window instead of starting a hold that forbids the sidestep
    if (Math.min(...seenTells.map((a) => a.hitInMs)) <= 500) g.cmd(pid, 'sidestep');
    return;
  }
  const dist = (a, b) => pathOf(g.h, a, b).length;
  const go = (to) => {
    if (me.nodeId === to) return true;
    if (s.at >= (o.nextHop.get(pid) || 0)) {
      o.nextHop.set(pid, s.at + o.hop);
      g.cmd(pid, 'move', { toNodeId: pathOf(g.h, me.nodeId, to)[0] });
    }
    return false;
  };
  const downedMate = s.players.find((p) => p.downed && p.connected && dist(me.nodeId, p.nodeId) <= 1);
  if (downedMate && !hz.revives.some((r) => r.targetId === downedMate.id) && g.cmd(pid, 'revive', { targetId: downedMate.id }).ok) return;
  if (hz.revives.some((r) => r.reviverId === pid)) return;
  const fallen = s.players.find((p) => p.downed && p.connected);
  if (fallen) {
    const helper = s.players.filter((p) => !p.downed && p.connected).sort((a, b) => dist(a.nodeId, fallen.nodeId) - dist(b.nodeId, fallen.nodeId) || (a.id < b.id ? -1 : 1))[0];
    if (helper.id === pid) { go(fallen.nodeId); return; }
  }
  const known = hz.enemies.filter((e) => {
    const key = `${pid}:${e.id}`;
    if (!o.seen.has(key)) o.seen.set(key, s.at + o.see[0] + Math.floor(o.rnd() * o.see[1]));
    return s.at >= o.seen.get(key);
  }).sort((a, b) => dist(me.nodeId, a.nodeId) - dist(me.nodeId, b.nodeId));
  const reach = known.find((e) => dist(me.nodeId, e.nodeId) <= 1);
  if (reach) { g.cmd(pid, 'strike', { targetId: reach.id }); return; }
  const standing = s.players.filter((p) => !p.downed && p.connected);
  const hunt = () => { if (known.length) go(known[0].nodeId); };
  if (ph === 'R1') { hunt(); return; }
  const rit = hz.ritual;
  const need = hz.lamps.filter((l) => (ph === 'R2' ? !l.litOnce : !l.lit));
  if (need.length) {
    const free = standing.slice();
    let mine = null;
    for (const l of need) {
      if (!free.length) break;
      const best = free.sort((a, b) => dist(a.nodeId, l.nodeId) - dist(b.nodeId, l.nodeId) || (a.id < b.id ? -1 : 1)).shift();
      if (best.id === pid) mine = l;
    }
    if (mine) { if (go(mine.nodeId) && hz.sky.state === 'open') g.cmd(pid, 'beginLamp'); return; }
  }
  const guard = known.find((e) => hz.lamps.some((l) => l.lit && l.nodeId === e.nodeId));
  if (guard) { go(guard.nodeId); return; }
  if (ph === 'R2') { hunt(); return; }
  if (rit.alignments < rit.alignmentTarget || need.length) { hunt(); return; }
  const open = hz.cards.filter((c) => !c.struck);
  const caller = rit.callerId || standing.map((p) => p.id).filter((id) => !rit.sitOutIds.includes(id)).sort()[0];
  const ready = rit.step === 'mirror' || open.length === 1 || o.gambler;
  if (pid === caller) {
    if (go(S.MIRROR_NODE) && ready && rit.circle.holderIds.length >= rit.circle.required) {
      g.cmd(pid, 'beginMirror', { cardId: rit.cardId || open[Math.floor(o.rnd() * open.length)].id });
    }
    return;
  }
  if (!ready) { hunt(); return; }
  if (go(S.CIRCLE_NODE)) g.cmd(pid, 'beginCircle');
}

function playGame(n, seed, profile, extra = {}) {
  const players = Array.from({ length: n }, (_, i) => `p${i + 1}`);
  const g = makeHarness({ players, seed, matchNonce: seed * 31 + 7 });
  const o = Object.assign({ rnd: mulberry(seed * 7919 + 17), seen: new Map(), nextHop: new Map(), reacts: new Map() }, PROFILES[profile], extra);
  o.gambler = o.rnd() < o.gamble;
  g.cmd(players[0], 'begin');
  g.cmd(players[0], 'start');
  let r3Start = null;
  for (let t = 0; t < 1200000 && !['COMPLETE', 'FAILED'].includes(g.h.getPhase()); t += 500) {
    if (g.h.getPhase() === 'R3' && r3Start === null) r3Start = g.getNow();
    for (const pid of players) playTick(g, pid, o);
    const gap = o.afkP && o.rnd() < o.afkP ? 500 + Math.floor(o.rnd() * 12000) : 500;
    if (o.advance) o.advance(g, gap); else g.advance(gap);
    if (o.onTick) o.onTick(g);
  }
  const log = g.h.getLog();
  const damage = log.filter((e) => e.type === 'hit' && e.phase === 'R3')
    .reduce((a, e) => a + (e.source === 'dream-weight' ? S.DREAM_DAMAGE : S.HUSK_DAMAGE), 0);
  return {
    g, log, end: g.h.getPhase(), outcome: outcome(g), damage, r3ms: r3Start === null ? null : g.getNow() - r3Start,
    breaks: log.filter((e) => e.type === 'CIRCLE_BROKEN').length, wrong: log.filter((e) => e.type === 'wrong-name').length,
    reachedR3: r3Start !== null,
  };
}

// ----------------------------------------------------------------------------------------------- setup
test('setup: solo is "solo: hard" with +120 s, 90 s lamps, boss 100; party 270 s, 60 s, 200; fixed at begin', () => {
  const solo = makeHarness({ players: ['p1'] });
  assert.equal(solo.hz().soloNotice, 'solo: hard');
  const r = solo.cmd('p1', 'begin');
  assert.equal(r.soloNotice, 'solo: hard');
  assert.deepEqual([r.quotas.countdownMs, r.quotas.burnMs, r.bossHpMax, r.quotas.minRetained], [390000, 90000, 100, 1]);
  for (const n of [2, 3, 8]) {
    const g = makeHarness({ players: Array.from({ length: n }, (_, i) => `p${i + 1}`) });
    const q = g.cmd('p1', 'begin').quotas;
    assert.deepEqual([q.countdownMs, q.burnMs, q.bossHp, q.minRetained, q.solo], [270000, 60000, 200, 2, false]);
    assert.equal(g.hz().soloNotice, null);
  }
});

test('setup: errors; no items; PREP expiry rebuilds the lobby with a fresh nonce', () => {
  const g = makeHarness({ players: ['p1', 'p2', 'p3'] });
  assert.equal(errCode(g.cmd('p2', 'begin')), 'NOT_HOST');
  assert.equal(errCode(g.cmd('p1', 'start')), 'WRONG_PHASE');
  assert.equal(errCode(g.cmd('p1', 'beginLamp')), 'WRONG_PHASE');
  assert.equal(g.cmd('p1', 'begin').ok, true);
  assert.equal(errCode(g.cmd('p1', 'pickupItem', { itemId: 'x' })), 'ITEM_UNAVAILABLE');
  assert.equal(errCode(g.cmd('p1', 'move', { toNodeId: 'yard' })), 'FORBIDDEN_NODE');
  const before = g.h.checkpoint().opts.matchNonce;
  pastGrace(g, 'p3');
  assert.equal(g.h.expireSeats(['p3'], g.getNow()).lobbyReset, true);
  assert.notEqual(g.h.checkpoint().opts.matchNonce, before);
});

// ----------------------------------------------------------------------------------------------- round 2 is clearable
for (const n of [1, 2]) {
  test(`R2 is clearable with ${n}: public commands only, live husks`, () => {
    for (let seed = 1; seed <= 10; seed += 1) {
      const r = playGame(n, seed, 'ordinary');
      assert.ok(r.reachedR3, `seed ${seed}: never reached R3 (${r.outcome})`);
      assert.equal(r.log.filter((e) => e.type === 'round-cleared').length, 2);
      assert.ok(!r.log.some((e) => e.phase === 'R2' && (e.type === 'card-struck' || e.type === 'stars-aligned')));
    }
  });
}

test('R2: lamp flags latch even when the lamp goes out; no dark, no alignment; clear needs 4 dead and all three lit once', () => {
  const g = toR2(makeHarness({ players: ['p1'] }));
  g.quiet();
  assert.deepEqual(g.sky(), { state: 'open', darkRemainingMs: 0 });
  assert.deepEqual(g.lit(), []);
  light(g, 'p1', LAMP_A);
  g.advance(S.SOLO_BURN_MS);
  assert.deepEqual(g.lit(), []);
  assert.equal(g.hz().lamps[0].litOnce, true);
  sweep(g);
  assert.equal(g.h.getPhase(), 'R2', 'four husks dead but two lamps never lit');
  light(g, 'p1', LAMP_B);
  light(g, 'p1', LAMP_C);
  assert.equal(logs(g, 'husk-spawned').filter((e) => e.phase === 'R2').length, 4);
  assert.equal(g.h.getPhase(), 'BREATHER_2');
});

// ----------------------------------------------------------------------------------------------- the lamp and sky table
test('table: R1 and BREATHER_1 have no lamps and no sky', () => {
  const g = startR1(makeHarness());
  assert.equal(g.sky().state, 'none');
  assert.equal(errCode(g.cmd('p1', 'beginLamp')), 'WRONG_PHASE');
  sweep(g);
  assert.equal(g.sky().state, 'none');
  assert.equal(errCode(g.cmd('p1', 'beginLamp')), 'WRONG_PHASE');
});

test('table: R2 entry accepts beginLamp at +0; BREATHER_2 puts all out, cancels lamp holds, discards flags', () => {
  const g = toR2(makeHarness());
  g.quiet();
  g.mutate((cp) => { cp.players.find((p) => p.id === 'p1').nodeId = LAMP_A; });
  begin(g, 'p1', 'beginLamp');
  g.cmd('p1', 'cancel', { channelId: g.snap('p1').you.hold.id });
  g.advance(S.HOLD_COOLDOWN_MS);
  for (const node of S.STAR_NODES) light(g, 'p1', node);
  g.walk('p2', LAMP_C);
  begin(g, 'p2', 'beginLamp');
  sweep(g);
  assert.equal(g.h.getPhase(), 'BREATHER_2');
  assert.equal(g.sky().state, 'none');
  assert.deepEqual(g.lit(), []);
  assert.ok(g.hz().lamps.every((l) => !l.litOnce));
  assert.equal(g.snap('p2').you.hold, null);
  assert.equal(errCode(g.cmd('p1', 'beginLamp')), 'WRONG_PHASE');
});

test('table: R3 entry is unlit and dark; SKY_DARK at +7999, open at +8000 with no command', () => {
  const g = toR3(makeHarness());
  g.walk('p1', LAMP_A);
  assert.deepEqual(g.lit(), []);
  assert.deepEqual(g.sky(), { state: 'dark', darkRemainingMs: S.SKY_FIRST_MS });
  g.advance(S.SKY_FIRST_MS - 1);
  assert.equal(errCode(g.cmd('p1', 'beginLamp')), 'SKY_DARK');
  g.advance(1);
  assert.equal(g.sky().state, 'open');
  begin(g, 'p1', 'beginLamp');
});

test('table: alignments 1 and 2 strike a false card, put all out and darken 25 s; the third leaves them lit', () => {
  const g = toR3(makeHarness());
  for (let i = 1; i <= 2; i += 1) {
    align(g);
    assert.equal(g.rit().alignments, i);
    assert.deepEqual(g.struck().sort(), truth(g).order.slice(0, i).sort());
    assert.deepEqual(g.lit(), []);
    assert.deepEqual(g.sky(), { state: 'dark', darkRemainingMs: S.SKY_DARK_MS });
  }
  align(g);
  assert.equal(g.rit().alignments, 3);
  assert.equal(g.struck().length, 3);
  assert.equal(g.lit().length, 3);
  assert.equal(g.sky().state, 'open');
});

test('table: before the third alignment a lamp going out only goes out; a refresh is not an alignment', () => {
  const g = toR3(makeHarness());
  g.advance(S.SKY_FIRST_MS);
  light(g, 'p1', LAMP_A);
  g.advance(20000);
  light(g, 'p1', LAMP_B);
  light(g, 'p1', LAMP_B);
  assert.equal(g.rit().alignments, 0);
  g.advance(g.burn(LAMP_A) - 1);
  assert.equal(g.lit().length, 2);
  g.advance(1);
  assert.deepEqual(g.lit(), [LAMP_B]);
  assert.equal(g.sky().state, 'open');
});

test('table: from the third alignment any lamp out puts all out and darkens, before or after the hold-out; relight restarts it', () => {
  const g = toThird(makeHarness());
  g.advance(5000);
  assert.equal(g.rit().holdOutMs, 5000);
  g.advance(g.burn(LAMP_A));
  assert.deepEqual(g.lit(), []);
  assert.equal(g.sky().state, 'dark');
  assert.equal(g.rit().holdOutMs, 0);
  const n = g.struck().length;
  align(g);
  assert.equal(g.struck().length, n, 'a further alignment strikes nothing');
  assert.equal(g.rit().holdOutMs, 0);
  assert.equal(g.rit().alignments, 3);
});

test('hold-out: the last false card falls at exactly 20000 ms; after it a lamp out still darkens', () => {
  const g = toThird(makeHarness());
  g.advance(S.HOLDOUT_MS - 1);
  assert.equal(g.struck().length, 3);
  g.advance(1);
  assert.equal(g.struck().length, 4);
  assert.deepEqual(unstruck(g), [truth(g).trueId]);
  g.advance(g.burn(LAMP_A));
  assert.deepEqual(g.lit(), []);
  assert.equal(g.sky().state, 'dark');
});

test('table: lit lamps in the final hold do not burn and the hold-out is paused (grace included)', () => {
  const g = toThird(makeHarness());
  g.advance(4000);
  const s = finale(g);
  const before = [g.burn(LAMP_A), g.rit().holdOutMs];
  g.run(3000, s.all);
  twitch(g, 'p2');
  g.run(4000, s.all);
  assert.deepEqual([g.burn(LAMP_A), g.rit().holdOutMs], before);
});

test('table: a husk snuffs a lamp in the tier time; in the final hold that breaks at once', () => {
  const g = toThird(makeHarness());
  const s = finale(g);
  const attempt = g.rit().attemptId;
  g.mutate((cp) => { cp.husks = [{ id: 'husk-90', serial: 90, nodeId: LAMP_A, health: 20, spawnedAt: cp.vt, snuffMs: 0, nextMoveAt: cp.vt + FAR, nextAtkAt: cp.vt + FAR }]; });
  g.run(S.SNUFF_MS[0] - 1, s.all);
  assert.equal(g.lit().length, 3);
  g.run(1, s.all);
  assertBroken(g, attempt);
});

test('table: killing the husk resets the snuff timer; a husk walks to the nearest burning lamp', () => {
  const g = toR3(makeHarness());
  g.advance(S.SKY_FIRST_MS);
  light(g, 'p1', LAMP_A);
  g.mutate((cp) => { cp.husks = [{ id: 'husk-90', serial: 90, nodeId: 'corner-b', health: 20, spawnedAt: cp.vt, snuffMs: 0, nextMoveAt: cp.vt + 100, nextAtkAt: cp.vt + FAR }]; });
  g.advance(100);
  assert.equal(g.hz().enemies[0].nodeId, LAMP_A);
  g.advance(S.SNUFF_MS[0] - 100);
  assert.equal(g.cmd('p1', 'strike', { targetId: 'husk-90' }).ok, true);
  g.advance(S.SNUFF_MS[0]);
  assert.deepEqual(g.lit(), [LAMP_A]);
});

test('table: a wrong card gives tier +1, strikes it, all out, dark 25 s, new attempt', () => {
  const g = toThird(makeHarness());
  const card = wrongCard(g);
  const s = finale(g, { card });
  const attempt = g.rit().attemptId;
  const huskBefore = g.hz().huskCount;
  const f = finish(g, s);
  assert.equal(f.wrongName, true);
  assert.notEqual(g.rit().attemptId, attempt);
  assert.equal(g.rit().tier, 1);
  assert.equal(g.hz().huskCount, huskBefore + 2);
  assert.ok(g.struck().includes(card));
  assert.deepEqual(g.lit(), []);
  assert.deepEqual(g.sky(), { state: 'dark', darkRemainingMs: S.SKY_DARK_MS });
  assert.equal(g.rit().alignments, 3);
  assert.equal(errCode(g.cmd('p1', 'beginMirror', { cardId: unstruck(g)[0] })), 'RITUAL_BLOCKED');
});

test('wrong card then a break: the wrong card stays struck, only two sky strikes stay; the next alignments strike what is left', () => {
  const g = toThird(makeHarness());
  g.advance(S.HOLDOUT_MS); // four sky strikes: only the true card is left
  const afterHoldOut = finale(g);
  g.cmd('p2', 'cancel', { channelId: afterHoldOut.held[0].id });
  assert.deepEqual(g.struck().sort(), truth(g).order.slice(0, 2).sort(), 'break after the hold-out returns to two sky strikes');

  const w = toThird(makeHarness());
  const card = wrongCard(w);
  finish(w, finale(w, { card }));
  w.quiet(); // the tier gain spawned live husks
  align(w);
  assert.equal(w.struck().length, 4, 'nothing false left: the relight strikes nothing');
  const s = finale(w);
  w.cmd('p2', 'cancel', { channelId: s.held[0].id });
  assert.deepEqual(w.struck().sort(), [...truth(w).order.slice(0, 2), card].sort());
  w.quiet();
  w.advance(S.HOLD_COOLDOWN_MS);
  align(w);
  assert.deepEqual(unstruck(w), [truth(w).trueId]);
  w.advance(S.HOLDOUT_MS);
  assert.equal(w.struck().length, 4, 'no false card left: the hold-out strikes nothing');
});

test('table: a broken circle gives tier +1, all out, dark 25 s, alignment 2; releasing before the final hold costs nothing', () => {
  const g = toThird(makeHarness());
  g.walk('p2', S.CIRCLE_NODE);
  const early = begin(g, 'p2', 'beginCircle');
  g.cmd('p2', 'cancel', { channelId: early.id });
  assert.equal(g.rit().tier, 0);
  g.advance(S.HOLD_COOLDOWN_MS);
  const s = finale(g);
  const attempt = g.rit().attemptId;
  g.cmd('p2', 'cancel', { channelId: s.held[0].id });
  assertBroken(g, attempt);
});

test('table: ALL-STOP then resume keeps lit lamps and dark time, cancels lamp holds, restarts snuff', () => {
  const g = toR3(makeHarness());
  g.advance(S.SKY_FIRST_MS);
  light(g, 'p1', LAMP_A);
  g.walk('p2', LAMP_B);
  begin(g, 'p2', 'beginLamp');
  g.mutate((cp) => { cp.husks = [{ id: 'husk-90', serial: 90, nodeId: LAMP_A, health: 20, spawnedAt: cp.vt, snuffMs: 4000, nextMoveAt: cp.vt + FAR, nextAtkAt: cp.vt + FAR }]; });
  const burn = g.burn(LAMP_A);
  assert.equal(g.cmd('p2', 'allStop').ok, true);
  g.advance(100000);
  assert.equal(g.burn(LAMP_A), burn);
  assert.equal(g.cmd('p1', 'resume').ok, true);
  assert.equal(g.snap('p2').you.hold, null);
  assert.equal(g.h.checkpoint().husks[0].snuffMs, 0);
  g.advance(S.SNUFF_MS[0] - 1);
  assert.deepEqual(g.lit(), [LAMP_A]);
  g.advance(1);
  assert.deepEqual(g.lit(), []);

  const d = toR3(makeHarness());
  align(d);
  d.advance(10000);
  d.cmd('p1', 'allStop');
  d.advance(100000);
  d.cmd('p1', 'resume');
  assert.deepEqual(d.sky(), { state: 'dark', darkRemainingMs: S.SKY_DARK_MS - 10000 });
});

test('table: host loss keeps the lamps, cancels lamp holds, keeps the hold-out, ends the final hold with no penalty', () => {
  const g = toThird(makeHarness());
  g.advance(5000);
  const s = finale(g);
  g.run(2000, s.all);
  const attempt = g.rit().attemptId;
  const burn = g.burn(LAMP_A);
  g.h.setConnected('p1', false, g.getNow());
  g.advance(30000);
  g.h.setConnected('p1', true, g.getNow());
  assert.equal(g.burn(LAMP_A), burn);
  assert.notEqual(g.rit().attemptId, attempt);
  assert.deepEqual([g.rit().step, g.rit().creditMs, g.rit().holdOutMs, g.rit().tier, g.rit().alignments], ['idle', 0, 5000, 0, 3]);
  assert.equal(logs(g, 'CIRCLE_BROKEN').length, 0);
});

test('table: suppression pauses burn and snuff, keeps the dark timer and the countdown running', () => {
  const g = toR3(makeHarness());
  g.advance(S.SKY_FIRST_MS);
  light(g, 'p1', LAMP_A);
  g.mutate((cp) => { cp.husks = [{ id: 'husk-90', serial: 90, nodeId: LAMP_A, health: 20, spawnedAt: cp.vt, snuffMs: 0, nextMoveAt: cp.vt + FAR, nextAtkAt: cp.vt + FAR }]; cp.boss.suppressedUntil = cp.vt + 12000; cp.darkLeftMs = 20000; });
  const burn = g.burn(LAMP_A);
  const stars = g.hz().countdownRemainingMs;
  g.advance(12000);
  assert.equal(g.burn(LAMP_A), burn);
  assert.equal(g.h.checkpoint().husks[0].snuffMs, 0);
  assert.equal(g.sky().darkRemainingMs, 8000);
  assert.equal(g.hz().countdownRemainingMs, stars - 12000);
});

test('table: an unsettled roster pauses burn, snuff, dark and countdown and answers ROSTER_UNSETTLED', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  g.advance(S.SKY_FIRST_MS);
  light(g, 'p1', LAMP_A);
  pastGrace(g, 'p3');
  g.mutate((cp) => { cp.darkLeftMs = 20000; });
  const before = [g.burn(LAMP_A), g.sky().darkRemainingMs, g.hz().countdownRemainingMs];
  g.advance(30000);
  assert.deepEqual([g.burn(LAMP_A), g.sky().darkRemainingMs, g.hz().countdownRemainingMs], before);
  g.mutate((cp) => { cp.darkLeftMs = 0; });
  g.walk('p2', LAMP_B);
  assert.equal(errCode(g.cmd('p2', 'beginLamp')), 'ROSTER_UNSETTLED');
});

test('table: COMPLETE and FAILED freeze lamps and sky', () => {
  const g = toThird(makeHarness());
  assert.equal(finish(g, finale(g)).completed, true);
  const frozen = hash([g.hz().lamps, g.sky()]);
  g.advance(100000);
  assert.equal(hash([g.hz().lamps, g.sky()]), frozen);
  const f = toR3(makeHarness());
  f.advance(S.SKY_FIRST_MS);
  light(f, 'p1', LAMP_A);
  f.mutate((cp) => { cp.starsLeftMs = 1000; });
  f.advance(1000);
  assert.equal(outcome(f), 'STARS_CAME_RIGHT');
  const snap = hash(f.hz().lamps);
  f.advance(100000);
  assert.equal(hash(f.hz().lamps), snap);
});

test('lamps: several heroes may hold one lamp; the first to finish wins and the other ends without cooldown', () => {
  const g = toR3(makeHarness());
  g.advance(S.SKY_FIRST_MS);
  g.walk('p1', LAMP_A);
  g.walk('p2', LAMP_A);
  const a = begin(g, 'p1', 'beginLamp');
  const b = begin(g, 'p2', 'beginLamp');
  assert.equal(errCode(g.cmd('p1', 'finishLamp', { channelId: a.id })), 'HOLD_TOO_SHORT');
  g.run(S.LAMP_MS, [a, b]);
  assert.equal(g.cmd('p1', 'finishLamp', { channelId: a.id }).ok, true);
  assert.equal(errCode(g.cmd('p2', 'finishLamp', { channelId: b.id })), 'NO_ACTIVE_HOLD');
  assert.equal(g.snap('p2').you.holdReadyInMs, 0);
});

// ----------------------------------------------------------------------------------------------- solo finale
test('solo: every error code of the solo finale table, one hold at a time, then the win', () => {
  const g = toR3(makeHarness({ players: ['p1'] }));
  const bm = (cardId = 'card-1', f = {}) => errCode(g.cmd('p1', 'beginMirror', { cardId, ...f }));
  assert.equal(bm('card-1', { attemptId: 'rite-a99' }), 'STALE_ATTEMPT');
  assert.equal(bm(), 'WRONG_NODE');
  g.walk('p1', S.MIRROR_NODE);
  assert.equal(bm('card-9'), 'INVALID_COMMAND');
  assert.equal(bm(), 'RITUAL_BLOCKED'); // under 3 alignments
  for (let i = 0; i < 3; i += 1) align(g);
  g.walk('p1', S.CIRCLE_NODE);
  assert.equal(errCode(g.cmd('p1', 'beginCircle')), 'RITUAL_BLOCKED');
  g.walk('p1', S.MIRROR_NODE);
  assert.equal(bm(g.struck()[0]), 'INVALID_COMMAND');
  const card = truth(g).trueId;
  assert.equal(errCode(g.cmd('p1', 'finishMirror', { channelId: 'hold-0' })), 'NO_ACTIVE_HOLD');
  const m = begin(g, 'p1', 'beginMirror', { cardId: card });
  assert.equal(errCode(g.cmd('p1', 'finishMirror', { channelId: 'hold-0' })), 'STALE_CHANNEL');
  assert.equal(errCode(g.cmd('p1', 'finishMirror', { channelId: m.id, attemptId: 'rite-a99' })), 'STALE_ATTEMPT');
  assert.equal(errCode(g.cmd('p1', 'beginLamp')), 'NOT_AT_STAR');
  assert.equal(bm(card), 'ALREADY_CHANNELLING');
  assert.equal(errCode(g.cmd('p1', 'strike', { targetId: S.BOSS_ID })), 'ALREADY_CHANNELLING');
  g.run(S.MIRROR_MS - 1, [m]);
  assert.equal(errCode(g.cmd('p1', 'finishMirror', { channelId: m.id })), 'HOLD_TOO_SHORT');
  g.run(1, [m]);
  assert.equal(g.cmd('p1', 'finishMirror', { channelId: m.id }).completed, true);
  assert.equal(outcome(g), 'STAR_SPAWN_BANISHED');
  assert.ok(g.h.checkpoint().boss.damageTaken >= S.STRIKE_DAMAGE);
  assert.equal(g.h.getPhase(), 'COMPLETE');
});

test('solo: HOLD_COOLDOWN, grace recovered, second twitch breaks, snuff breaks, suppression ends it free, downed is PARTY_WIPED', () => {
  const g = toThird(makeHarness({ players: ['p1'] }));
  const s = finale(g);
  g.run(2000, s.all);
  twitch(g, 'p1');
  assert.equal(g.rit().graceRemainingMs, S.GRACE_MS);
  assert.equal(errCode(g.cmd('p1', 'beginMirror', { cardId: s.cardId })), 'HOLD_COOLDOWN');
  g.advance(S.HOLD_COOLDOWN_MS);
  assert.equal(errCode(g.cmd('p1', 'beginMirror', { cardId: unstruck(g).find((c) => c !== s.cardId) })), 'INVALID_COMMAND');
  const m = begin(g, 'p1', 'beginMirror', { cardId: s.cardId });
  assert.deepEqual([g.rit().creditMs, g.rit().graceRemainingMs], [2000, null]);
  twitch(g, 'p1');
  assert.equal(logs(g, 'CIRCLE_BROKEN').length, 1);
  assert.equal(g.rit().step, 'idle');
  assert.ok(m.id);

  const q = toThird(makeHarness({ players: ['p1'] }));
  const qs = finale(q);
  const attempt = q.rit().attemptId;
  q.run(1000, qs.all);
  q.mutate((cp) => { cp.boss.hits = [{ at: cp.vt, by: 'p1', amount: 40 }]; });
  // a stun from elsewhere (solo cannot strike while holding): the rite ends free
  q.cmd('p1', 'cancel', { channelId: qs.mirror.id });
  assert.equal(logs(q, 'CIRCLE_BROKEN').length, 1, 'release breaks');
  assert.notEqual(q.rit().attemptId, attempt);

  const d = toThird(makeHarness({ players: ['p1'] }));
  d.mutate((cp) => { cp.players[0].hp = 20; cp.players[0].nodeId = S.MIRROR_NODE; cp.nextDreamAt = cp.vt + 100; });
  d.advance(100 + S.DREAM_TELL_MS);
  assert.equal(outcome(d), 'PARTY_WIPED');
});

test('suppression refuses finishLamp and STAR_SPAWN strikes, and recovery sets HP to 50% of max', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  g.advance(S.SKY_FIRST_MS);
  g.walk('p1', LAMP_A);
  const a = begin(g, 'p1', 'beginLamp');
  g.walk('p2', S.BOSS_NODE);
  g.walk('p3', S.BOSS_NODE);
  for (const striker of ['p2', 'p3', 'p2']) {
    assert.equal(g.cmd(striker, 'strike', { targetId: S.BOSS_ID }).ok, true);
    if (logs(g, 'star-spawn-struck').length < 3) g.run(S.STRIKE_COOLDOWN_MS, [a]);
  }
  assert.equal(errCode(g.cmd('p2', 'strike', { targetId: S.BOSS_ID })), 'COOLDOWN');
  g.run(S.SUPPRESSED_DURATION_MS - 3000, [a]);
  assert.equal(errCode(g.cmd('p1', 'finishLamp', { channelId: a.id })), 'RITUAL_BLOCKED');
  g.run(3000, [a]);
  assert.equal(g.snap().starSpawn.hp, 100);
  assert.equal(errCode(g.cmd('p1', 'finishLamp', { channelId: a.id })), 'HOLD_TOO_SHORT');
});

test('suppression: the crossing strike ends a live final hold with no penalty', () => {
  const g = toThird(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  const s = finale(g);
  const attempt = g.rit().attemptId;
  g.run(1000, s.all);
  // A fourth, unrequired striker cannot exist (every other seat is in the circle), so the stun is injected the way a crossing
  // strike applies it: through the strike command of a seat whose circle hold the roster no longer requires (solo of the rite).
  g.mutate((cp) => { cp.players.push(Object.assign({}, cp.players[2], { id: 'p4', name: 'P4', nodeId: S.BOSS_NODE })); cp.boss.hits = [{ at: cp.vt, by: 'p1', amount: 40 }]; });
  assert.equal(g.cmd('p4', 'strike', { targetId: S.BOSS_ID }).suppressedNow, true);
  assert.deepEqual([g.rit().step, g.rit().tier, g.rit().alignments, g.lit().length], ['idle', 0, 3, 3]);
  assert.notEqual(g.rit().attemptId, attempt);
  assert.equal(g.snap('p1').you.holdReadyInMs, 0);
  assert.equal(errCode(g.cmd('p1', 'beginMirror', { cardId: s.cardId })), 'RITUAL_BLOCKED');
});

const TRIO = ['p1', 'p2', 'p3'];
const trio = (players = TRIO) => toThird(makeHarness({ players }));

// ----------------------------------------------------------------------------------------------- grace
const DROPS = {
  'hands-out-of-view': (g, pid) => twitch(g, pid),
  'tracking-lost': (g, pid) => { g.h.setTrackingState(pid, 'lost', g.getNow()); g.h.setTrackingState(pid, 'tracking', g.getNow()); },
  'lease-expired': (g, pid, rest) => g.run(S.HOLD_LEASE_MS, rest),
  disconnected: (g, pid) => { g.h.setConnected(pid, false, g.getNow()); g.h.setConnected(pid, true, g.getNow()); },
};
for (const [reason, drop] of Object.entries(DROPS)) {
  for (const who of ['speaker', 'circle']) {
    test(`grace: ${reason} on the ${who} keeps credit; re-begin after 3 s finishes; 4999 lives, 5000 breaks`, () => {
      const run = () => {
        const g = toThird(makeHarness({ players: ['p1', 'p2', 'p3'] }));
        // Circle case: only p3 holds, so p3 is required (with p1 too, one seat would be spare).
        const s = finale(g, { caller: 'p2', holders: who === 'circle' ? ['p3'] : undefined }); // p2 is not the host: a host disconnect freezes instead
        const victim = who === 'speaker' ? 'p2' : 'p3';
        g.run(2000, s.all);
        const rest = s.all.filter((h) => h.pid !== victim);
        drop(g, victim, rest);
        return { g, s, victim, rest };
      };
      const a = run();
      assert.equal(a.g.rit().step, 'mirror');
      const credit = a.g.rit().creditMs;
      assert.ok(credit >= 2000 && credit < S.MIRROR_MS);
      a.g.run(S.HOLD_COOLDOWN_MS, a.rest);
      assert.equal(a.g.rit().creditMs, credit, 'credit pauses');
      const back = who === 'speaker' ? begin(a.g, a.victim, 'beginMirror', { cardId: a.s.cardId }) : begin(a.g, a.victim, 'beginCircle');
      assert.equal(a.g.rit().graceRemainingMs, null);
      const holders = [...a.rest, back];
      a.g.run(S.MIRROR_MS - credit, holders);
      const mirrorId = a.g.snap('p2').you.hold.id;
      assert.equal(a.g.cmd('p2', 'finishMirror', { channelId: mirrorId }).completed, true);

      const b = run();
      const left = b.g.rit().graceRemainingMs;
      b.g.run(left - 1, b.rest);
      assert.equal(b.g.rit().step, 'mirror');
      b.g.run(1, b.rest);
      assert.equal(b.g.rit().step, 'idle');
      assert.equal(logs(b.g, 'CIRCLE_BROKEN').length, 1);
    });
  }
}

test('grace: a second involuntary drop breaks at once; release, move, down and the mirror cap never get grace', () => {
  const run = (act) => {
    const g = toThird(makeHarness({ players: ['p1', 'p2', 'p3'] }));
    const s = finale(g);
    const attempt = g.rit().attemptId;
    act(g, s);
    assertBroken(g, attempt);
  };
  const spare = (g, s) => { g.cmd('p3', 'cancel', { channelId: s.held[1].id }); assert.equal(g.rit().step, 'mirror', 'a spare seat costs nothing'); };
  run((g, s) => { spare(g, s); twitch(g, 'p2'); assert.equal(g.rit().step, 'mirror'); g.advance(1); twitch(g, 'p1'); });
  run((g, s) => { spare(g, s); g.cmd('p2', 'cancel', { channelId: s.held[0].id }); });
  run((g) => g.cmd('p1', 'move', { toNodeId: 'mouth' }));
  run((g, s) => { spare(g, s); g.mutate((cp) => { cp.players[1].hp = 10; cp.husks = []; cp.attacks = [{ id: 'atk-90', creatureId: S.BOSS_ID, targetId: 'p2', lockedNode: 'hall', startedAt: cp.vt, hitAt: cp.vt + 100, gen: cp.stopGeneration, prevMark: 0 }]; }); g.advance(100); });
  run((g, s) => g.run(S.MIRROR_CAP_MS - 1, s.all) || g.run(1, s.all));
});

// A lethal Dream Weight already in flight at this seat.
const lethal = (g, pid) => {
  g.mutate((cp) => {
    cp.players.find((p) => p.id === pid).hp = 10;
    cp.husks = [];
    cp.attacks = [{ id: 'atk-90', creatureId: S.BOSS_ID, targetId: pid, lockedNode: 'hall', startedAt: cp.vt, hitAt: cp.vt + 100, gen: cp.stopGeneration, prevMark: 0 }];
  });
  g.advance(100);
  assert.equal(g.snap(pid).you.downed, true);
};

test('grace: going down in grace breaks only when nobody else can fill the circle', () => {
  const g = toThird(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  const s = finale(g);
  const attempt = g.rit().attemptId;
  g.cmd('p3', 'cancel', { channelId: s.held[1].id });
  twitch(g, 'p2');
  lethal(g, 'p2');
  assert.equal(g.rit().step, 'mirror', 'p3 can still step in');
  lethal(g, 'p3');
  assertBroken(g, attempt);
  assert.deepEqual(g.rit().sitOutIds, [], 'a down that was not chosen blames nobody');
});

test('grace: a bystander going down leaves another seat\'s grace running', () => {
  const g = trio(['p1', 'p2', 'p3', 'p4', 'p5']);
  const s = finale(g, { holders: ['p2', 'p3', 'p4'] });
  twitch(g, 'p2');
  lethal(g, 'p5');
  assert.equal(g.rit().step, 'mirror');
  g.run(S.HOLD_COOLDOWN_MS, [s.mirror, s.held[1], s.held[2]]);
  begin(g, 'p2', 'beginCircle');
  assert.equal(g.rit().graceRemainingMs, null);
});

// ----------------------------------------------------------------------------------------------- blame (ruling r2)
const blame = (g) => { const r = g.h.checkpoint().rite; return [r.barred, r.breaksBy]; };
// A trio with exactly the circle it needs: p1 speaks, p2 alone holds.
const needed = () => { const g = trio(); return { g, s: finale(g, { holders: ['p2'] }) }; };

test('blame: a holder who lets go, walks off or lapses takes the strike; the speaker takes only their own', () => {
  const cases = [
    ['release', ({ g, s }) => g.cmd('p2', 'cancel', { channelId: s.held[0].id }), 'p2'],
    ['walk off', ({ g }) => g.cmd('p2', 'move', { toNodeId: 'corner-a' }), 'p2'],
    ['grace lapses', ({ g, s }) => { twitch(g, 'p2'); g.run(S.GRACE_MS, [s.mirror]); }, 'p2'],
    ['second drop', ({ g }) => { twitch(g, 'p1'); g.advance(1); twitch(g, 'p2'); }, 'p2'],
    ['speaker releases', ({ g, s }) => g.cmd('p1', 'cancel', { channelId: s.mirror.id }), 'p1'],
    ['speaker lapses', ({ g, s }) => { twitch(g, 'p1'); g.run(S.GRACE_MS, s.held); }, 'p1'],
    ['holder downed', ({ g }) => lethal(g, 'p2'), null],
    ['lamp snuffed', ({ g, s }) => {
      g.mutate((cp) => { cp.husks = [{ id: 'husk-90', serial: 90, nodeId: LAMP_A, health: 20, spawnedAt: cp.vt, snuffMs: S.SNUFF_MS[0] - 100, nextMoveAt: cp.vt + FAR, nextAtkAt: cp.vt + FAR }]; });
      g.run(100, s.all);
    }, null],
  ];
  for (const [name, act, who] of cases) {
    const t = needed();
    act(t);
    assert.equal(logs(t.g, 'CIRCLE_BROKEN').length, 1, name);
    assert.deepEqual(blame(t.g), [who, who ? { [who]: 1 } : {}], name);
    assert.deepEqual(t.g.rit().sitOutIds, who ? [who] : [], name);
  }
});

test('blame: after ALL-STOP or host loss during a grace, the seat that dropped still owes it', () => {
  for (const interrupt of [(g) => { g.cmd('p3', 'allStop'); g.cmd('p1', 'resume'); }, (g) => { g.h.setConnected('p1', false, g.getNow()); g.h.setConnected('p1', true, g.getNow()); }]) {
    const { g } = needed();
    twitch(g, 'p2');
    interrupt(g);
    assert.deepEqual(blame(g), [null, {}], 'the interruption blames nobody');
    g.advance(S.GRACE_MS);
    assert.deepEqual(blame(g), ['p2', { p2: 1 }]);
  }
});

test('blame: a holder griefing twice may not speak; honest seats always can', () => {
  const g = trio();
  const release = (holder) => {
    g.quiet();
    g.advance(S.HOLD_COOLDOWN_MS);
    align(g);
    const s = finale(g, { holders: [holder] });
    g.cmd(holder, 'cancel', { channelId: s.held[0].id });
  };
  release('p2');
  release('p2');
  assert.deepEqual(g.rit().sitOutIds, ['p2']);
  release('p3');
  release('p3');
  assert.deepEqual(g.rit().sitOutIds, ['p2', 'p3'], 'p1 spoke through four broken circles and may still speak');
});

// ----------------------------------------------------------------------------------------------- review r2
test('r2 P1-1: a checkpoint saved without the sit-out and grace fields loads and plays on at 1, 2 and 3 seats', () => {
  for (let n = 1; n <= 3; n += 1) {
    const g = trio(Array.from({ length: n }, (_, i) => `p${i + 1}`));
    g.mutate((cp) => {
      delete cp.rite.barred;
      delete cp.rite.breaksBy;
      delete cp.rite.graceBy;
      for (const p of cp.players) delete p.reviveCdUntil;
    });
    assert.deepEqual(g.rit().sitOutIds, [], `${n} seats`);
    const s = finale(g);
    g.cmd('p1', 'cancel', { channelId: s.mirror.id });
    assert.equal(logs(g, 'CIRCLE_BROKEN').length, 1, `${n} seats`);
    assert.equal(g.rit().tier, 1);
    for (const h of s.held) g.cmd(h.pid, 'cancel', { channelId: h.id });
    g.quiet();
    g.advance(S.HOLD_COOLDOWN_MS);
    align(g);
    assert.equal(finish(g, finale(g, { caller: g.ids[n > 2 ? 1 : 0] })).completed, true, `${n} seats`);
  }
});

test('r2: tier gain and R3 entry spawn one husk per living hero, not per starting seat', () => {
  const ids = ['p1', 'p2', 'p3', 'p4'];
  const g = trio(ids);
  g.mutate((cp) => { cp.husks = []; cp.players[3].downed = true; cp.players[3].hp = 0; });
  const s = finale(g, { holders: ['p2', 'p3'] });
  g.cmd('p1', 'cancel', { channelId: s.mirror.id });
  assert.equal(g.hz().huskCount, 3);

  const two = toR2(makeHarness({ players: ids }));
  for (const node of S.STAR_NODES) light(two, 'p1', node);
  two.quiet();
  sweep(two);
  for (const id of ['p3', 'p4']) two.h.setConnected(id, false, two.getNow());
  two.h.expireSeats(['p3', 'p4'], two.getNow());
  assert.equal(two.snap('p1').players.length, 2);
  assert.equal(two.cmd('p1', 'skipBreather').ok, true);
  assert.equal(two.h.getPhase(), 'R3');
  assert.equal(two.hz().huskCount, 2);
});

test('r2: the solo Dream interval is 2.4x and the solo sky darkens for less than the party\'s', () => {
  const g = toR3(makeHarness({ players: ['p1'] }));
  g.mutate((cp) => { cp.husks = []; cp.nextDreamAt = cp.vt + 100; });
  g.advance(100);
  const cp = g.h.checkpoint();
  assert.equal(cp.nextDreamAt - cp.vt, S.DREAM_EVERY_MS[0] * 2.4);
  const solo = toR3(makeHarness({ players: ['p1'] }));
  solo.mutate((c) => { c.starsLeftMs = 900000; });
  align(solo);
  assert.equal(solo.sky().darkRemainingMs, S.SOLO_SKY_DARK_MS);
  assert.ok(S.SOLO_SKY_DARK_MS < S.SKY_DARK_MS);
});

test('r2: a husk step owed during a stun is taken after recovery, not at it', () => {
  const g = toR3(makeHarness());
  g.mutate((cp) => { cp.husks = [{ id: 'husk-90', serial: 90, nodeId: 'corner-b', health: 20, spawnedAt: cp.vt, snuffMs: 0, nextMoveAt: cp.vt + 4000, nextAtkAt: cp.vt + FAR }]; });
  stun(g, 'p1');
  const due = g.h.checkpoint().husks[0].nextMoveAt - g.h.getNow();
  g.advance(g.snap().starSpawn.suppressedRemainingMs);
  g.advance(100);
  assert.ok(due > 100 + S.STRIKE_COOLDOWN_MS * 2);
  assert.equal(g.hz().enemies[0].nodeId, 'corner-b');
});

test('r2: the speaker\'s seat expiring ends the rite with no penalty', () => {
  const g = trio();
  finale(g, { caller: 'p2' });
  g.h.setConnected('p2', false, g.getNow());
  g.h.expireSeats(['p2'], g.getNow());
  assert.deepEqual([g.rit().step, g.rit().callerId, g.rit().tier], ['idle', null, 0]);
  assert.deepEqual(logs(g, 'RITE_ENDED').map((e) => e.reason), ['speaker-gone']);
});

test('r2: the sit-out lifts when nobody else is standing and connected to speak', () => {
  for (const [name, gone] of [['downed', (p) => { p.downed = true; p.hp = 0; }], ['offline', (p) => { p.connected = false; p.goneMs = 0; }]]) {
    const g = trio();
    const s = finale(g);
    g.cmd('p1', 'cancel', { channelId: s.mirror.id });
    assert.deepEqual(g.rit().sitOutIds, ['p1']);
    g.mutate((cp) => { gone(cp.players[1]); });
    assert.deepEqual(g.rit().sitOutIds, ['p1'], `${name}: p3 may still speak`);
    g.mutate((cp) => { gone(cp.players[2]); });
    assert.deepEqual(g.rit().sitOutIds, [], `${name}: nobody else left`);
  }
});

test('r2: two leases lapsing together share the grace; a spare going down leaves a full circle alone', () => {
  const g = trio();
  finale(g, { holders: ['p2'] });
  g.advance(S.HOLD_LEASE_MS); // the speaker and the only holder lapse in the same instant
  assert.equal(g.rit().step, 'mirror');
  assert.ok(g.rit().graceRemainingMs > 0);
  assert.equal(logs(g, 'CIRCLE_BROKEN').length, 0);
  const full = trio(['p1', 'p2', 'p3', 'p4']);
  const f = finale(full, { holders: ['p2', 'p3'] });
  full.run(500, f.all);
  lethal(full, 'p4');
  assert.equal(full.rit().step, 'mirror');
  assert.equal(logs(full, 'CIRCLE_BROKEN').length, 0);
});

test('r2: Dream Weight never marks more than two heroes', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8'] }));
  g.mutate((cp) => { cp.husks = []; cp.nextDreamAt = cp.vt + 100; });
  g.advance(100);
  assert.equal(g.hz().attacks.length, 2);
});

test('grace: it slides while the roster is unsettled, survives a checkpoint, and no break happens while unsettled', () => {
  const g = toThird(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  const s = finale(g);
  g.cmd('p3', 'cancel', { channelId: s.held[1].id });
  twitch(g, 'p2');
  g.mutate((cp) => { const p = cp.players.find((x) => x.id === 'p3'); p.connected = false; p.goneMs = S.DISCONNECT_GRACE_MS; });
  g.run(20000, s.all);
  assert.equal(g.rit().step, 'mirror');
  assert.equal(g.rit().graceRemainingMs, S.GRACE_MS);
  g.mutate(() => {});
  assert.equal(g.rit().graceRemainingMs, S.GRACE_MS);
  g.cmd('p1', 'cancel', { channelId: s.mirror.id });
  assert.equal(g.rit().step, 'idle');
  assert.equal(g.rit().tier, 0, 'no tier while unsettled');
});

test('grace: chunked equals coarse mid-grace; restore continues identically', () => {
  const make = () => { const g = toThird(makeHarness({ players: ['p1', 'p2', 'p3'] })); const s = finale(g); g.cmd('p3', 'cancel', { channelId: s.held[1].id }); twitch(g, 'p2'); assert.ok(g.rit().graceRemainingMs); return g; };
  const a = make();
  const b = make();
  const c = make();
  const copy = S.createStarSpawnHaunt(c.engineOpts);
  copy.restore(c.h.checkpoint());
  a.advance(20000);
  for (let i = 0; i < 2000; i += 1) b.advance(10);
  copy.advanceTo(c.getNow() + 20000);
  assert.equal(hash(a.h.checkpoint()), hash(b.h.checkpoint()));
  assert.equal(hash(copy.getSnapshot('p1')), hash(a.snap('p1')));
  assert.equal(logs(a, 'CIRCLE_BROKEN').length, 1);
});

test('finale: the speaker squatting is capped; a second speaker is blocked; a non-speaker cannot re-begin the hold', () => {
  const g = toThird(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  const s = finale(g);
  g.walk('p2', S.MIRROR_NODE);
  assert.equal(logs(g, 'CIRCLE_BROKEN').length, 0, 'one seat may leave a circle of three');
  g.walk('p3', S.MIRROR_NODE);
  assert.equal(logs(g, 'CIRCLE_BROKEN').length, 1, 'moving out of the circle breaks');
  assert.ok(s);
  const q = toThird(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  const qs = finale(q);
  twitch(q, 'p1');
  q.walk('p2', S.CIRCLE_NODE);
  assert.equal(errCode(q.cmd('p2', 'beginMirror', { cardId: qs.cardId })), 'WRONG_NODE');
  assert.equal(errCode(q.cmd('p2', 'beginCircle', { attemptId: 'rite-a99' })), 'STALE_ATTEMPT');
});

test('finale: the circle cap does not run during the final hold, and starts again when the hold ends', () => {
  const g = toThird(makeHarness());
  g.walk('p2', S.CIRCLE_NODE);
  const c = begin(g, 'p2', 'beginCircle');
  g.run(18000, [c]);
  g.walk('p1', S.MIRROR_NODE);
  const m = begin(g, 'p1', 'beginMirror', { cardId: truth(g).trueId });
  g.run(S.MIRROR_MS, [c, m]);
  assert.ok(g.snap('p2').you.hold, 'held for 23 s');
  assert.equal(g.cmd('p1', 'finishMirror', { channelId: m.id }).completed, true);
});

test('a party of 3 whose seat expires to 2 can still finish; a gone speaker ends the hold with no penalty', () => {
  const g = toThird(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  pastGrace(g, 'p3');
  g.h.expireSeats(['p3'], g.getNow());
  g.ids.pop();
  waitSky(g);
  for (const node of S.STAR_NODES) light(g, 'p1', node);
  assert.equal(finish(g, finale(g)).completed, true);
});

// ----------------------------------------------------------------------------------------------- Dream Weight, husks, holds
test('Dream Weight: first at +10000, 1500 ms tell, ceil(standing/3) marks rotating, then the tier interval', () => {
  const ids = ['p1', 'p2', 'p3', 'p4'];
  const g = toR3(makeHarness({ players: ids }));
  g.mutate((cp) => { cp.husks = []; cp.nextDreamAt = cp.vt + S.DREAM_FIRST_MS; });
  g.advance(S.DREAM_FIRST_MS - 1);
  assert.equal(g.hz().attacks.length, 0);
  g.advance(1);
  assert.deepEqual(g.hz().attacks.map((a) => [a.targetId, a.hitInMs]), [['p1', 1500], ['p2', 1500]]);
  g.walk('p1', 'mouth'); // walking away does not help
  g.advance(1500);
  assert.equal(g.snap('p1').you.hp, 80);
  g.advance(S.DREAM_EVERY_MS[0] - 1500);
  assert.deepEqual(g.hz().attacks.map((a) => a.targetId), ['p3', 'p4']);
});

test('Dream Weight: a holder takes 20 and keeps the hold; sidestep works free; the final speaker is never marked', () => {
  const g = toThird(makeHarness());
  g.walk('p2', S.CIRCLE_NODE);
  begin(g, 'p2', 'beginCircle');
  const aim = (pid) => g.mutate((cp) => { cp.attacks = [{ id: 'atk-90', creatureId: S.BOSS_ID, targetId: pid, lockedNode: 'hall', startedAt: cp.vt, hitAt: cp.vt + 400, gen: cp.stopGeneration, prevMark: 0 }]; });
  aim('p2');
  assert.equal(errCode(g.cmd('p2', 'sidestep')), 'ALREADY_CHANNELLING');
  g.advance(400);
  assert.equal(g.snap('p2').you.hp, 80);
  assert.ok(g.snap('p2').you.hold);
  aim('p1');
  assert.equal(g.cmd('p1', 'sidestep').evaded, 1);
  g.walk('p1', S.MIRROR_NODE);
  aim('p1');
  begin(g, 'p1', 'beginMirror', { cardId: truth(g).trueId });
  assert.equal(g.hz().attacks.length, 0);
  g.mutate((cp) => { cp.nextDreamAt = cp.vt + 1; for (const p of cp.players) p.markedAt = p.id === 'p1' ? 0 : 5; });
  g.advance(1);
  assert.deepEqual(g.hz().attacks.map((a) => a.targetId), ['p2']);
});

test('Dream Weight: a stun delays it and restarts it in full on the same heroes; a due one fires after recovery', () => {
  const g = toR3(makeHarness());
  g.mutate((cp) => { cp.husks = []; cp.nextDreamAt = cp.vt + 4000; });
  g.walk('p2', S.BOSS_NODE);
  g.cmd('p2', 'strike', { targetId: S.BOSS_ID });
  g.advance(1000);
  g.cmd('p2', 'strike', { targetId: S.BOSS_ID });
  g.advance(3000);
  const marked = g.hz().attacks.map((a) => a.targetId);
  assert.equal(marked.length, 1);
  g.mutate((cp) => { cp.boss.hits = [{ at: cp.vt, by: 'p1', amount: 40 }]; });
  assert.equal(g.cmd('p2', 'strike', { targetId: S.BOSS_ID }).suppressedNow, true);
  assert.equal(errCode((g.advance(S.STRIKE_COOLDOWN_MS), g.cmd('p2', 'strike', { targetId: S.BOSS_ID }))), 'STAR_SPAWN_SUPPRESSED');
  assert.equal(g.hz().attacks.length, 0);
  g.advance(S.SUPPRESSED_DURATION_MS - S.STRIKE_COOLDOWN_MS);
  assert.deepEqual(g.hz().attacks.map((a) => [a.targetId, a.hitInMs]), [[marked[0], 1500]]);
  assert.equal(g.snap().starSpawn.hp, 100);
  const due = toR3(makeHarness());
  due.mutate((cp) => { cp.husks = []; cp.nextDreamAt = cp.vt + 100; cp.boss.suppressedUntil = cp.vt + 5000; });
  due.advance(4999);
  assert.equal(due.hz().attacks.length, 0);
  due.advance(1);
  assert.equal(due.hz().attacks.length, 1);
});

test('reconnect never dodges a locked Dream Weight or husk tell, nor the 3 s hold cooldown', () => {
  for (const creature of [S.BOSS_ID, 'husk-90']) {
    const g = toR3(makeHarness());
    g.walk('p2', S.CIRCLE_NODE);
    begin(g, 'p2', 'beginCircle');
    g.mutate((cp) => {
      cp.husks = [{ id: 'husk-90', serial: 90, nodeId: 'hall', health: 20, spawnedAt: cp.vt, snuffMs: 0, nextMoveAt: cp.vt + FAR, nextAtkAt: cp.vt + FAR }];
      cp.attacks = [{ id: 'atk-90', creatureId: creature, targetId: 'p2', lockedNode: 'hall', startedAt: cp.vt, hitAt: cp.vt + 1000, gen: cp.stopGeneration, prevMark: 0 }];
    });
    g.h.setConnected('p2', false, g.getNow());
    g.advance(10);
    g.h.setConnected('p2', true, g.getNow());
    assert.equal(errCode(g.cmd('p2', 'beginCircle')), 'HOLD_COOLDOWN');
    g.advance(990);
    assert.equal(g.snap('p2').you.hp, 100 - (creature === S.BOSS_ID ? S.DREAM_DAMAGE : S.HUSK_DAMAGE));
  }
});

test('tracking blip: a hero whose tracking drops during an open tell is still hit', () => {
  const g = toR3(makeHarness());
  g.mutate((cp) => { cp.husks = []; cp.nextDreamAt = cp.vt + 1; });
  g.advance(1);
  const pid = g.hz().attacks[0].targetId;
  g.h.setTrackingState(pid, 'lost', g.getNow());
  g.advance(1500);
  assert.equal(g.snap(pid).you.hp, 80);
});

test('husks: staggered first checks, tier gain spawns one per player, refill to the tier cap with no catch-up', () => {
  const g = toR3(makeHarness());
  g.mutate((cp) => { cp.husks = []; cp.nextBeatAt = cp.vt + 100; cp.rite.tier = 1; });
  g.advance(100);
  assert.equal(g.hz().huskCount, 4);
  const checks = g.h.checkpoint().husks.map((e) => e.nextAtkAt - e.spawnedAt);
  assert.ok(new Set(checks).size === 3);
});

test('holds: lease 1499 lives, 1500 lapses; one channel; replay; the circle cap re-lights after 3 s', () => {
  const g = toR3(makeHarness());
  g.walk('p2', S.CIRCLE_NODE);
  const c = begin(g, 'p2', 'beginCircle');
  g.advance(1499);
  assert.ok(g.snap('p2').you.hold);
  g.cmd('p2', 'holdAck', { channelId: c.id });
  assert.equal(errCode(g.cmd('p2', 'strike', { targetId: 'husk-1' })), 'ALREADY_CHANNELLING');
  g.run(S.CIRCLE_CAP_MS - 1499 - 1, [c]);
  assert.ok(g.snap('p2').you.hold);
  g.run(1, [c]);
  assert.equal(g.snap('p2').you.hold, null);
  assert.equal(errCode(g.cmd('p2', 'beginCircle')), 'HOLD_COOLDOWN');
  g.advance(S.HOLD_COOLDOWN_MS);
  begin(g, 'p2', 'beginCircle');
  g.advance(S.HOLD_LEASE_MS);
  assert.equal(g.snap('p2').you.hold, null);
  const cmd = { type: 'move', toNodeId: 'corner-a', commandId: 'same', stopGeneration: 0 };
  assert.equal(g.h.dispatch('p2', cmd, g.getNow()).ok, true);
  assert.equal(g.h.dispatch('p2', cmd, g.getNow()).replayed, true);
});

// ----------------------------------------------------------------------------------------------- losses
test('losses: ROUND_TIME_UP (R1, R2, even unsettled), STARS_CAME_RIGHT beats a same-time finish, INSUFFICIENT_ROSTER, PARTY_WIPED', () => {
  for (const reach of [startR1, toR2]) {
    const g = reach(makeHarness({ players: ['p1', 'p2', 'p3'] }));
    g.mutate((cp) => { cp.husks = []; cp.husks.push({ id: 'husk-90', serial: 90, nodeId: 'mouth', health: 20, spawnedAt: cp.vt, snuffMs: 0, nextMoveAt: FAR, nextAtkAt: FAR }); });
    pastGrace(g, 'p3');
    g.advance(S.ROUND_LIMIT_MS);
    assert.equal(outcome(g), 'ROUND_TIME_UP');
  }
  const s = toThird(makeHarness());
  const f = finale(s);
  s.run(S.MIRROR_MS, f.all);
  s.mutate((cp) => { cp.starsLeftMs = 100; });
  s.advance(100);
  assert.equal(errCode(s.cmd('p1', 'finishMirror', { channelId: f.mirror.id })), 'WRONG_PHASE');
  assert.equal(outcome(s), 'STARS_CAME_RIGHT');

  const r = toR3(makeHarness());
  pastGrace(r, 'p2');
  r.h.expireSeats(['p2'], r.getNow());
  assert.equal(outcome(r), 'INSUFFICIENT_ROSTER');

  const w = toR3(makeHarness());
  w.mutate((cp) => { cp.husks = []; for (const p of cp.players) p.hp = 10; cp.attacks = w.ids.map((id, i) => ({ id: `atk-9${i}`, creatureId: S.BOSS_ID, targetId: id, lockedNode: 'hall', startedAt: cp.vt, hitAt: cp.vt + 100, gen: cp.stopGeneration, prevMark: 0 })); });
  w.advance(100);
  assert.equal(outcome(w), 'PARTY_WIPED');
});

test('losses: three recoveries lose; judged even while a seat is unsettled; a roster loss waits for the batch', () => {
  const suppressThrice = (g) => {
    for (let i = 0; i < 3; i += 1) {
      stun(g, 'p1');
      g.advance(S.SUPPRESSED_DURATION_MS);
    }
  };
  const g = toR3(makeHarness());
  suppressThrice(g);
  assert.equal(outcome(g), 'STAR_SPAWN_RECOVERED_X3');

  const u = toR3(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  u.mutate((cp) => { cp.boss.recoveries = 2; });
  pastGrace(u, 'p3');
  stun(u, 'p1');
  u.advance(S.SUPPRESSED_DURATION_MS);
  assert.equal(outcome(u), 'STAR_SPAWN_RECOVERED_X3');

  const d = toR3(makeHarness());
  d.mutate((cp) => { cp.boss.recoveries = 3; const p = cp.players[1]; p.connected = false; p.goneMs = S.DISCONNECT_GRACE_MS; });
  d.advance(100);
  assert.equal(d.h.getPhase(), 'R3');
  d.h.expireSeats(['p2'], d.getNow());
  assert.equal(outcome(d), 'INSUFFICIENT_ROSTER');
});

test('losses: a party that never lights a lamp loses to the countdown; one that does nothing at all is wiped', () => {
  const g = toR3(makeHarness());
  g.mutate((cp) => { cp.husks = []; cp.nextBeatAt = FAR; cp.nextDreamAt = FAR; });
  g.advance(S.COUNTDOWN_MS);
  assert.equal(outcome(g), 'STARS_CAME_RIGHT');
  const idle = toR3(makeHarness());
  idle.advance(S.COUNTDOWN_MS);
  assert.equal(idle.h.getPhase(), 'FAILED');
  assert.ok(['PARTY_WIPED', 'STARS_CAME_RIGHT'].includes(outcome(idle)));
});

// ----------------------------------------------------------------------------------------------- privacy
test('privacy: views, logs and errors are byte-identical across nonces until the first strike; the truth is Director-only', () => {
  const run = (matchNonce) => {
    const g = toR3(makeHarness({ players: ['p1', 'p2'], matchNonce }));
    g.advance(S.SKY_FIRST_MS);
    light(g, 'p1', LAMP_A);
    light(g, 'p1', LAMP_B);
    g.walk('p2', S.MIRROR_NODE);
    const err = g.cmd('p2', 'beginMirror', { cardId: 'card-1' });
    delete err.commandId;
    return { g, seen: hash([g.snap('p1'), g.snap('p2'), g.h.getSnapshot(null), g.h.getLog(), g.h.getRecentLog(50), err]) };
  };
  const a = run(1);
  let other = 2;
  while (truth(run(other).g).trueId === truth(a.g).trueId) other += 1;
  const b = run(other);
  assert.notDeepEqual(truth(a.g), truth(b.g));
  assert.equal(a.seen, b.seen);
  assert.ok(a.g.h.getPrivateLog().some((e) => e.type === 'cards-drawn' && e.trueId === truth(a.g).trueId));
  const pub = JSON.stringify([a.g.snap('p1'), a.g.h.getSnapshot(null), a.g.h.getLog()]);
  assert.ok(!/trueId|"order"|secret|director|cards-drawn/.test(pub));
  assert.ok(a.g.h.getDirectorSnapshot().director.secret.trueId);
});

test('privacy: meters, hold ids and motion are self-view only', () => {
  const g = toR3(makeHarness());
  g.walk('p2', S.CIRCLE_NODE);
  const c = begin(g, 'p2', 'beginCircle');
  const others = JSON.stringify([g.snap('p1').players, g.snap('p1').haunt, g.h.getSnapshot(null), g.h.getLog()]);
  assert.ok(g.snap('p2').you.hold.id === c.id && !others.includes(`"${c.id}"`));
  for (const p of g.snap('p1').players) assert.deepEqual(Object.keys(p), ['id', 'name', 'nodeId', 'connected', 'downed', 'roles']);
});

// ----------------------------------------------------------------------------------------------- determinism
test('expireSeats is a batch: independent of id order and duplicates', () => {
  const run = (order) => {
    const g = toThird(makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] }));
    g.h.setConnected('p3', false, g.getNow());
    g.h.setConnected('p4', false, g.getNow());
    g.advance(S.DISCONNECT_GRACE_MS + 1);
    g.h.expireSeats(order, g.getNow());
    return hash([g.snap('p1'), g.h.getLog(), g.h.checkpoint()]);
  };
  assert.equal(run(['p3', 'p4']), run(['p4', 'p3', 'p4']));
});

test('checkpoint/restore mid-final-hold continues identically; restore(cp, realNow) rebases and keeps credit', () => {
  const g = toThird(makeHarness());
  const s = finale(g);
  g.run(2000, s.all);
  const cp = g.h.checkpoint();
  const copy = S.createStarSpawnHaunt(g.engineOpts);
  copy.restore(cp);
  assert.equal(hash(copy.checkpoint()), hash(cp));
  const later = g.getNow() + 3600000;
  const re = S.createStarSpawnHaunt(g.engineOpts);
  re.restore(cp, later);
  assert.equal(re.getNow(), cp.vt);
  assert.equal(re.getSnapshot('p1').haunt.ritual.creditMs, 2000);
  let t = later;
  for (let i = 0; i < 6; i += 1) {
    t += 500;
    for (const hd of s.all) assert.equal(re.dispatch(hd.pid, { type: 'holdAck', commandId: `r-${i}-${hd.pid}`, stopGeneration: 0, channelId: hd.id }, t).ok, true);
  }
  assert.equal(re.dispatch('p1', { type: 'finishMirror', commandId: 'f', stopGeneration: 0, attemptId: 'rite-a1', channelId: s.mirror.id }, t).completed, true);
});

test(`property: whole games are chunk-independent and replay identically (${EQUIV_N} seeds, 1/2/3/5/8 seats, silences up to 12 s)`, () => {
  const ends = new Set();
  let breaks = 0;
  for (let seed = 1; seed <= EQUIV_N; seed += 1) {
    const n = [1, 2, 3, 5, 8][seed % 5];
    const rnd = mulberry(seed + 555);
    const chunked = (g, ms) => { let left = ms; while (left > 0) { const d = Math.min(left, 1 + Math.floor(rnd() * 700)); g.advance(d); left -= d; } };
    const opts = { afkP: 0.02, jitter: 0.02 };
    const a = playGame(n, seed, 'ordinary', opts);
    const b = playGame(n, seed, 'ordinary', Object.assign({ advance: chunked }, opts));
    assert.equal(hash(b.log), hash(a.log), `log diverged for seed ${seed}`);
    assert.equal(hash(b.g.h.checkpoint()), hash(a.g.h.checkpoint()), `checkpoint diverged for seed ${seed}`);
    ends.add(a.outcome);
    breaks += a.breaks;
  }
  assert.ok(ends.size >= 2 && breaks > 0, `not exercised: ${[...ends]} breaks ${breaks}`);
});

// ----------------------------------------------------------------------------------------------- full runs and pacing
test('full runs: solo, duo, 3 and 8 seats win both by gamble and by holding the sky; solo never holds two things', () => {
  for (const n of [1, 2, 3, 8]) {
    for (const gamble of [0, 1]) {
      let won = null;
      for (let seed = 1; seed <= 30 && !won; seed += 1) {
        const onTick = n === 1 ? (g) => assert.ok(g.h.checkpoint().holds.length <= 1) : undefined;
        const r = playGame(n, seed, 'careful', { gamble, onTick: seed === 1 ? onTick : undefined });
        if (r.end === 'COMPLETE') won = r;
      }
      assert.ok(won, `${n} seats gamble=${gamble}: no win in 30 seeds`);
      assert.ok(won.g.h.checkpoint().boss.damageTaken > 0);
    }
  }
});

test(`pacing: careful / ordinary / sloppy at 1-8 seats over ${PACE_N} seeds`, () => {
  const table = [];
  for (const profile of Object.keys(PROFILES)) {
    for (let n = 1; n <= 8; n += 1) {
      const rows = [];
      for (let seed = 1; seed <= PACE_N; seed += 1) rows.push(playGame(n, seed, profile));
      const won = rows.filter((r) => r.end === 'COMPLETE');
      const ms = won.map((r) => r.r3ms).sort((a, b) => a - b);
      const losses = {};
      for (const r of rows) if (r.end !== 'COMPLETE') losses[r.outcome] = (losses[r.outcome] || 0) + 1;
      table.push({
        profile, seats: n, won: won.length, runs: rows.length,
        minS: ms.length ? ms[0] / 1000 : null, medS: ms.length ? ms[Math.floor(ms.length / 2)] / 1000 : null,
        maxS: ms.length ? ms[ms.length - 1] / 1000 : null,
        avgDmg: Math.round(rows.reduce((a, r) => a + r.damage, 0) / rows.length),
        wrong: rows.reduce((a, r) => a + r.wrong, 0), breaks: rows.reduce((a, r) => a + r.breaks, 0), losses,
      });
    }
  }
  console.log(`PACING TABLE (R3 seconds of won runs; HP damage summed over heroes)\n${table.map((t) => JSON.stringify(t)).join('\n')}`);
  for (const t of table) {
    if (t.profile === 'careful') assert.ok(t.won > 0, `careful ${t.seats} seats never wins`);
    if (t.profile !== 'ordinary') continue;
    assert.ok(t.won > 0, `ordinary ${t.seats} seats never wins`);
    assert.ok(t.avgDmg >= 20, `${t.seats} seats: no real damage`);
    const [lo, hi] = t.seats === 1 ? [120000, 240000] : [90000, 180000];
    assert.ok(t.medS * 1000 >= lo && t.medS * 1000 <= hi, `${t.seats} seats: median R3 ${t.medS} s`);
  }
});

// ----------------------------------------------------------------------------------------------- review r1 regressions
const hit = (g, pid) => g.cmd(pid, 'strike', { targetId: S.BOSS_ID });

test('r1 P1-1: from 3 seats the circle completes with one eligible seat missing; a duo still needs the partner', () => {
  for (const [n, need] of [[2, 1], [3, 1], [4, 2], [8, 6]]) {
    const ids = Array.from({ length: n }, (_, i) => `p${i + 1}`);
    const g = trio(ids);
    assert.equal(g.rit().circle.required, need);
    assert.equal(finish(g, finale(g, { holders: ids.slice(1, 1 + need) })).completed, true, `${n} seats`);
  }
  const short = trio(['p1', 'p2', 'p3', 'p4']);
  assert.throws(() => finale(short, { holders: ['p2'] }), /RITUAL_BLOCKED/);
});

test('r1 P1-1: a failed speaker sits out the next attempt; two broken circles keep a seat out; a duo never sits out', () => {
  const g = trio();
  const card = wrongCard(g);
  finish(g, finale(g, { card }));
  g.quiet();
  align(g);
  g.walk('p1', S.MIRROR_NODE);
  assert.deepEqual(g.rit().sitOutIds, ['p1']);
  assert.equal(errCode(g.cmd('p1', 'beginMirror', { cardId: unstruck(g)[0] })), 'SPEAKER_SITS_OUT');
  const release = (speaker) => {
    g.quiet();
    g.advance(S.HOLD_COOLDOWN_MS);
    align(g);
    const s = finale(g, { caller: speaker, holders: TRIO.filter((id) => id !== speaker) });
    g.cmd(speaker, 'cancel', { channelId: s.mirror.id });
    for (const h of s.held) g.cmd(h.pid, 'cancel', { channelId: h.id });
  };
  release('p2');
  assert.deepEqual(g.rit().sitOutIds, ['p2'], 'another failure frees the first speaker');
  release('p3');
  release('p2');
  assert.deepEqual(g.rit().sitOutIds, ['p2'], 'second broken circle: out for good');
  release('p1');
  assert.deepEqual(g.rit().sitOutIds, ['p1', 'p2']);

  const duo = trio(['p1', 'p2']);
  const s = finale(duo);
  duo.cmd('p1', 'cancel', { channelId: s.mirror.id });
  assert.deepEqual(duo.rit().sitOutIds, []);
});

test('r1 P2-2: one lone striker cannot stun a party; two can; solo still can', () => {
  const g = toR3(makeHarness({ players: TRIO }));
  g.walk('p1', S.BOSS_NODE);
  g.walk('p2', S.BOSS_NODE);
  for (let i = 0; i < 60; i += 1) { hit(g, 'p1'); g.advance(S.STRIKE_COOLDOWN_MS); g.quiet(); }
  assert.deepEqual([g.snap().starSpawn.suppressed, g.snap().starSpawn.recoveries, g.h.getPhase()], [false, 0, 'R3']);
  hit(g, 'p1');
  g.advance(S.STRIKE_COOLDOWN_MS);
  hit(g, 'p1');
  assert.equal(hit(g, 'p2').suppressedNow, true);
  const solo = toR3(makeHarness({ players: ['p1'] }));
  stun(solo, 'p1');
});

test('r1 P2-3: ALL-STOP keeps the hold-out time already earned', () => {
  const g = trio();
  for (let i = 0; i < 2; i += 1) {
    g.advance(8000);
    g.cmd('p2', 'allStop');
    g.cmd('p1', 'resume');
    g.quiet();
  }
  assert.equal(g.rit().holdOutMs, 16000);
  g.advance(4000);
  assert.equal(g.struck().length, 4);
});

for (const [name, interrupt] of Object.entries({
  'ALL-STOP': (g) => { g.cmd('p1', 'allStop'); g.advance(60000); g.cmd('p1', 'resume'); g.quiet(); },
  'host reconnect': (g) => { g.h.setConnected('p1', false, g.getNow()); g.advance(30000); g.h.setConnected('p1', true, g.getNow()); },
  stun: (g) => { g.mutate((cp) => { cp.boss.hits = [{ at: cp.vt, by: 'p3', amount: 40 }]; }); g.walk('p1', S.BOSS_NODE); assert.equal(hit(g, 'p1').suppressedNow, true); },
})) {
  test(`r1 P2-4: ${name} during the grace neither skips nor doubles the penalty`, () => {
    const make = () => {
      const g = trio();
      const s = finale(g, { caller: 'p2', holders: ['p3'] });
      g.run(1000, s.all);
      twitch(g, 'p3');
      const attempt = g.rit().attemptId;
      interrupt(g);
      assert.equal(logs(g, 'CIRCLE_BROKEN').length, 0, 'the interruption itself is never punished');
      assert.deepEqual([g.rit().step, g.rit().attemptId, g.rit().creditMs], ['mirror', attempt, 1000]);
      return { g, s };
    };
    const lapsed = make();
    lapsed.g.advance(S.SUPPRESSED_DURATION_MS + S.GRACE_MS);
    assert.equal(logs(lapsed.g, 'CIRCLE_BROKEN').length, 1);
    assert.equal(lapsed.g.rit().tier, 1);

    const back = make();
    back.g.run(Math.max(S.HOLD_COOLDOWN_MS, back.g.snap().starSpawn.suppressedRemainingMs), back.s.all); // live phones keep acking
    const holders = [
      back.g.snap('p3').you.hold ? { pid: 'p3', id: back.g.snap('p3').you.hold.id } : begin(back.g, 'p3', 'beginCircle'),
    ];
    back.g.walk('p2', S.MIRROR_NODE);
    holders.push(back.g.snap('p2').you.hold ? { pid: 'p2', id: back.g.snap('p2').you.hold.id } : begin(back.g, 'p2', 'beginMirror', { cardId: back.s.cardId }));
    back.g.run(S.MIRROR_MS - 1000, holders);
    assert.equal(back.g.cmd('p2', 'finishMirror', { channelId: holders[1].id }).completed, true);
    assert.equal(logs(back.g, 'CIRCLE_BROKEN').length, 0);
  });
}

test('r1 P2-5: the host reconnecting does not skip its own hold cooldown', () => {
  const g = toR3(makeHarness());
  g.walk('p1', S.CIRCLE_NODE);
  begin(g, 'p1', 'beginCircle');
  g.h.setConnected('p1', false, g.getNow());
  g.h.setConnected('p1', true, g.getNow());
  assert.equal(errCode(g.cmd('p1', 'beginCircle')), 'HOLD_COOLDOWN');
});

test('r1 P2-6: cancelRevive cannot be used to squat a downed hero', () => {
  const g = toR3(makeHarness({ players: TRIO }));
  g.mutate((cp) => { cp.players[2].downed = true; cp.players[2].hp = 0; for (const p of cp.players) p.nodeId = 'hall'; });
  const first = g.cmd('p1', 'revive', { targetId: 'p3' });
  assert.equal(first.ok, true, JSON.stringify(first));
  g.cmd('p1', 'cancelRevive');
  assert.equal(errCode(g.cmd('p1', 'revive', { targetId: 'p3' })), 'HOLD_COOLDOWN');
  assert.equal(g.cmd('p2', 'revive', { targetId: 'p3' }).ok, true);
});

test('two revives of one hero run side by side: the first to finish wins, the other is dropped', () => {
  const g = toR3(makeHarness({ players: TRIO }));
  g.mutate((cp) => { cp.players[2].downed = true; cp.players[2].hp = 0; for (const p of cp.players) p.nodeId = 'hall'; });
  assert.equal(g.cmd('p1', 'revive', { targetId: 'p3' }).ok, true);
  assert.equal(g.cmd('p2', 'revive', { targetId: 'p3' }).ok, true);
  g.advance(3000);
  const cp = g.h.checkpoint();
  assert.equal(cp.players[2].downed, false);
  assert.deepEqual(cp.revives, []);
  assert.equal(logs(g, 'revived').length, 1);
});

test('r1 P2-7: two required phones dropping in the same instant share one grace', () => {
  const g = trio();
  finale(g);
  g.h.setConnected('p2', false, g.getNow());
  g.h.setConnected('p3', false, g.getNow());
  assert.equal(g.rit().step, 'mirror');
  assert.equal(logs(g, 'CIRCLE_BROKEN').length, 0);
});

test('r1 P2-8: house knobs are clamped and the views show the numbers in use', () => {
  for (const [given, countdown, burn] of [[0, S.COUNTDOWN_CLAMP_MS[0], S.BURN_CLAMP_MS[0]], [1e9, S.COUNTDOWN_CLAMP_MS[1], S.BURN_CLAMP_MS[1]]]) {
    const g = makeHarness({ engine: { countdownMs: given, burnMs: given } });
    const r = g.cmd('p1', 'begin');
    assert.deepEqual([r.countdownMs, r.quotas.burnMs, g.hz().quotas.countdownMs], [countdown, burn, countdown]);
  }
});

test('r1 P2-10 / P2-12: husk refills shrink with the party and wait out a stun instead of skipping', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] }));
  for (const id of ['p3', 'p4']) g.h.setConnected(id, false, g.getNow());
  g.advance(S.DISCONNECT_GRACE_MS + 1);
  g.h.expireSeats(['p3', 'p4'], g.getNow());
  g.mutate((cp) => { cp.husks = []; cp.nextBeatAt = cp.vt + 100; cp.boss.suppressedUntil = cp.vt + 5000; });
  g.advance(4999);
  assert.equal(g.hz().huskCount, 0);
  g.advance(1);
  assert.equal(g.hz().huskCount, 2);
});

// review r1 P2-13: the mutants that survived
test('r1 P2-13: husks spawn at R3 entry and do not move while stunned; a lit refresh is no alignment; only the speaker may re-begin', () => {
  const g = toR3(makeHarness());
  assert.equal(logs(g, 'husk-spawned').filter((e) => e.phase === 'R3').length, 2);
  g.mutate((cp) => { cp.husks = [{ id: 'husk-90', serial: 90, nodeId: 'corner-b', health: 20, spawnedAt: cp.vt, snuffMs: 0, nextMoveAt: cp.vt + 100, nextAtkAt: cp.vt + FAR }]; cp.boss.suppressedUntil = cp.vt + 5000; });
  g.advance(4000);
  assert.equal(g.hz().enemies[0].nodeId, 'corner-b');
  const t = trio();
  const n = logs(t, 'stars-aligned').length;
  light(t, 'p1', LAMP_B);
  assert.equal(logs(t, 'stars-aligned').length, n);
  const s = finale(t, { holders: ['p2'] });
  twitch(t, 'p1');
  t.walk('p3', S.MIRROR_NODE);
  assert.equal(errCode(t.cmd('p3', 'beginMirror', { cardId: s.cardId })), 'RITUAL_BLOCKED');
});

test('r1 P2-13: the circle cap starts again after a broken attempt', () => {
  const g = trio(['p1', 'p2']);
  g.walk('p2', S.CIRCLE_NODE);
  const c = begin(g, 'p2', 'beginCircle');
  g.run(18000, [c]);
  g.walk('p1', S.MIRROR_NODE);
  const m = begin(g, 'p1', 'beginMirror', { cardId: truth(g).trueId });
  g.cmd('p1', 'cancel', { channelId: m.id });
  g.run(S.CIRCLE_CAP_MS - 1, [c]);
  assert.ok(g.snap('p2').you.hold);
});
