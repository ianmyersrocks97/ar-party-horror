'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const P = require('./pharaoh-haunt.js');

const hash = (x) => crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const EQUIV_N = Math.max(50, Number(process.env.PHARAOH_EQUIV_N) || 50);
const PACING_N = Math.max(8, Number(process.env.PHARAOH_PACING_N) || 40);
const FAR = 1e9;
// r1 pacing floors (overseer ruling): damage per seat and the share of runs where a mummy interrupted a burn hold.
const PACING_FLOOR = { 3: { damagePerSeat: 20, interrupted: 0.25 }, 4: { damagePerSeat: 20, interrupted: 0.25 }, 5: { damagePerSeat: 20, interrupted: 0.25 }, 8: { damagePerSeat: 20, interrupted: 0 } }; // N=8 interrupted: OPEN owner question O-1 (5 extras kill every sent mummy; measured 1/40 runs)

// ----------------------------------------------------------------------------------------------- harness
function makeHarness(opts = {}) {
  const startAt = opts.startAt ?? 1000;
  const h = P.createPharaohHaunt(Object.assign({ roomId: 'minotaur-room-a', seed: 42, startAt, matchNonce: 11 }, opts.engine || {}));
  const ids = opts.players || ['p1', 'p2', 'p3'];
  for (const id of ids) h.addPlayer({ id, name: id.toUpperCase() });
  let now = startAt;
  let seq = 0;
  const cmd = (pid, type, fields = {}) => h.dispatch(pid, Object.assign({ type, commandId: `cmd-${++seq}`, stopGeneration: h.getStopGeneration() }, fields), now);
  const advance = (ms) => { now += ms; h.advanceTo(now); };
  const snap = (pid = null) => h.getSnapshot(pid);
  const g = { h, cmd, advance, snap, ids, getNow: () => now, setNow: (t) => { now = t; }, nextId: () => `cmd-${++seq}` };
  g.route = (from, to) => {
    if (from === to) return [];
    const graph = h.getGraph();
    const prev = new Map([[from, null]]);
    const q = [from];
    while (q.length) {
      const c = q.shift();
      for (const n of graph.get(c).connections) {
        if (graph.get(n).forbidden || prev.has(n)) continue;
        prev.set(n, c);
        if (n === to) {
          const out = [];
          for (let k = to; k !== from; k = prev.get(k)) out.unshift(k);
          return out;
        }
        q.push(n);
      }
    }
    throw new Error(`no route ${from} -> ${to}`);
  };
  g.walkTo = (pid, node) => {
    for (const step of g.route(snap(pid).you.nodeId, node)) {
      const r = cmd(pid, 'move', { toNodeId: step });
      assert.equal(r.ok, true, `move ${pid} -> ${step}: ${JSON.stringify(r)}`);
    }
  };
  return g;
}

function tweak(g, fn) {
  const cp = g.h.checkpoint();
  fn(cp);
  g.h.restore(cp);
}
// Freeze aggression so a scripted scenario is deterministic (mummy moves/attacks, swing, refills pushed far away).
function quiet(g) {
  tweak(g, (cp) => {
    const far = cp.vt + FAR;
    for (const e of cp.enemies) { e.nextMoveAt = far; e.nextAttackAt = far; }
    cp.attacks = [];
    if (cp.boss.nextSwingAt !== null) cp.boss.nextSwingAt = far;
    if (cp.round.refillAt !== null) cp.round.refillAt = far;
  });
}
const aliveEnemies = (g) => g.snap().haunt.enemies.filter((e) => e.alive);
const items = (g) => g.h.getDirectorSnapshot().director.items;

function begun(g, pid, type, fields) {
  const r = g.cmd(pid, type, fields);
  assert.equal(r.ok, true, `${type} ${pid}: ${JSON.stringify(r)}`);
  return { pid, channelId: r.channelId };
}
// Hold-and-ack loop for any number of simultaneous holders: ack every 500 ms, never on the last tick.
function holdFor(g, holders, ms) {
  let el = 0;
  while (el < ms) {
    const step = Math.min(500, ms - el);
    g.advance(step);
    el += step;
    if (el < ms) for (const hd of holders) assert.equal(g.cmd(hd.pid, 'holdAck', { channelId: hd.channelId }).ok, true);
  }
}

// Kill every live mummy with REAL strikes (frozen mummies stay put).
function strikeDown(g, pid) {
  for (let guard = 0; guard < 80; guard += 1) {
    quiet(g);
    const live = aliveEnemies(g);
    if (!live.length) return;
    const e = live[0];
    const graph = g.h.getGraph();
    const here = g.snap(pid).you.nodeId;
    const near = (n) => n === e.nodeId || graph.get(n).connections.includes(e.nodeId);
    if (!near(here)) {
      const goal = Array.from(graph.values()).filter((n) => !n.forbidden && near(n.id))
        .sort((a, b) => g.route(here, a.id).length - g.route(here, b.id).length)[0];
      g.walkTo(pid, goal.id);
    }
    const r = g.cmd(pid, 'strike', { targetId: e.id });
    if (!r.ok) assert.equal(r.error.code, 'COOLDOWN', JSON.stringify(r));
    g.advance(1000);
  }
  assert.fail('could not clear mummies');
}

function stagedTorch(g) {
  return items(g).filter((i) => i.state === 'STAGED').sort((a, b) => a.id.localeCompare(b.id))[0];
}
function fetchTorch(g, pid) {
  const it = stagedTorch(g);
  g.walkTo(pid, it.nodeId);
  const r = g.cmd(pid, 'pickupItem', { itemId: it.id });
  assert.equal(r.ok, true, JSON.stringify(r));
  return it.id;
}
function lightTorch(g, pid, itemId) {
  g.walkTo(pid, P.BRAZIER_NODE);
  const hd = begun(g, pid, 'beginLight', { itemId });
  holdFor(g, [hd], P.LIGHT_MS);
  const f = g.cmd(pid, 'finishLight', { channelId: hd.channelId });
  assert.equal(f.ok, true, JSON.stringify(f));
}

// begin, start, clear R1 and R2 with real play (R2 includes lighting a torch at the brazier), stop at R3 entry.
function toR3(g, o = {}) {
  const host = 'p1';
  assert.equal(g.cmd(host, 'begin').ok, true);
  assert.equal(g.cmd(host, 'start').ok, true);
  strikeDown(g, host);
  assert.equal(g.h.getPhase(), 'BREATHER_1');
  assert.equal(g.cmd(host, 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R2');
  quiet(g);
  lightTorch(g, host, fetchTorch(g, host));
  strikeDown(g, host);
  assert.equal(g.h.getPhase(), 'BREATHER_2');
  assert.equal(g.cmd(host, 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R3');
  if (o.quiet !== false) quiet(g);
  return g;
}
const toR3Live = (g) => toR3(g, { quiet: false });
const unshroud = (g) => tweak(g, (cp) => { cp.round.slain = cp.round.needed; });
const clearMummies = (g) => tweak(g, (cp) => { for (const e of cp.enemies) { e.dead = true; e.hp = 0; } });
// Put a torch into a seat's bag (lit for `ms` from now, or unlit with ms = null) without playing the fetch.
function giveTorch(g, pid, ms = P.TORCH_BURN_MS, k = 0) {
  tweak(g, (cp) => {
    const free = cp.items.filter((i) => i.state === 'STAGED').sort((a, b) => a.id.localeCompare(b.id));
    let it = free[k];
    if (!it) { it = { id: `xtorch-${cp.items.length + 1}`, typeId: 'TORCH', state: 'STAGED', nodeId: null, carriedBy: null, litUntil: null }; cp.items.push(it); }
    it.state = 'CARRIED';
    it.carriedBy = pid;
    it.nodeId = null;
    it.litUntil = ms === null ? null : cp.vt + ms;
  });
  return g.snap(pid).you.inventory.slice(-1)[0];
}
function readyBurners(g, ids, ms = P.TORCH_BURN_MS) {
  for (const id of ids) { giveTorch(g, id, ms); g.walkTo(id, P.PHARAOH_NODE); }
}
// Scripted scenarios mute the Pharaoh's staggered sends by default (fall.sendsLeft = 0) so a hold script is deterministic;
// pass { sends: true } to keep them live (the sends tests, the equivalence base, the checkpoint test).
function staggerWith(g, a, b, o = {}) {
  const r1 = g.cmd(a, 'strike', { targetId: 'pharaoh' });
  assert.equal(r1.ok, true, JSON.stringify(r1));
  const r2 = g.cmd(b, 'strike', { targetId: 'pharaoh' });
  assert.equal(r2.ok, true, JSON.stringify(r2));
  assert.equal(r2.fell, true);
  if (!o.sends) muteSends(g);
  return r2;
}
const muteSends = (g) => tweak(g, (cp) => { if (cp.boss.fall) cp.boss.fall.sendsLeft = 0; });
// R3, unshrouded, three fire-bearing seats standing at mouth, mummies cleared and quiet.
function readyForBurn(g, ids = ['p1', 'p2', 'p3']) {
  toR3(g);
  unshroud(g);
  clearMummies(g);
  readyBurners(g, ids);
  return g;
}
const burnAll = (g, ids = ['p1', 'p2', 'p3']) => ids.map((id) => begun(g, id, 'beginBurn'));
const log = (g, type) => g.h.getLog().filter((e) => e.type === type);
const lastLog = (g, type) => log(g, type).slice(-1)[0];
const partyOf = (n) => Array.from({ length: n }, (_, i) => `p${i + 1}`);
const unsettled = (g, pid) => { g.h.setConnected(pid, false, g.getNow()); g.advance(60000); };
// Positions carry over between phases, so a scenario that depends on reach first sends everyone back to the brazier node.
const toHall = (g) => { for (const id of g.ids) g.walkTo(id, P.BRAZIER_NODE); };
// Hold-and-ack like holdFor, but acks on the last tick too (for holds that must outlive the call).
function holdAlways(g, holders, ms) {
  for (let el = 0; el < ms; el += 500) {
    g.advance(Math.min(500, ms - el));
    for (const hd of holders) g.cmd(hd.pid, 'holdAck', { channelId: hd.channelId });
  }
}
const swingTells = (g) => g.snap().haunt.tells.filter((t) => t.kind === 'pharaoh-swing');

// ----------------------------------------------------------------------------------------------- 1. setup, locks, declaration
test('locks and source numbers: boss 200/100, 20 damage, 50 in 5 s, 12 s, 3 recoveries, x2 / x0.5, slice roles at mouth, 3 s overlap', () => {
  assert.equal(P.BOSS_HP_PARTY, 200);
  assert.equal(P.BOSS_HP_SOLO, 100);
  assert.equal(P.BOSS_DAMAGE, 20);
  assert.equal(P.SUPPRESS_DAMAGE, 50);
  assert.equal(P.SUPPRESS_WINDOW_MS, 5000);
  assert.equal(P.SUPPRESSED_DURATION_MS, 12000);
  assert.equal(P.MAX_RECOVERIES, 3);
  assert.equal(P.STRIKE_DAMAGE, 20);
  assert.equal(P.PUNCH_DAMAGE, 10);
  assert.equal(P.FIRE_MULT, 2);
  assert.equal(P.NORMAL_DIV, 2);
  assert.equal(P.PHARAOH_NODE, 'mouth');
  assert.equal(P.BURN_SLOTS, 3);
  assert.equal(P.BURN_OVERLAP_MS, 3000);
  assert.equal(P.MIN_PLAYERS, 3);
  assert.equal(P.SCENARIO_ID, 'H8-02.pharaoh-burn');
  assert.equal(P.ENEMY_TELL_MS >= 1000 && P.SWING_TELL_MS >= 1000, true);
  const g = makeHarness();
  const nodes = g.snap().nodes;
  assert.equal(P.PHARAOH_NODE !== 'cellar-mouth', true);
  for (const n of [P.PHARAOH_NODE, P.BRAZIER_NODE, ...P.TORCH_NODES, ...P.SPAWN_CYCLE]) {
    assert.equal(nodes.find((x) => x.id === n).forbidden, false, `${n} is playable`);
  }
});

test('solo and duo are IMPOSSIBLE and declared in the lobby, before begin; three seats clear the notice', () => {
  for (const players of [['p1'], ['p1', 'p2']]) {
    const g = makeHarness({ players });
    const s = g.snap('p1').haunt;
    assert.equal(s.soloNotice, P.SOLO_NOTICE);
    assert.equal(s.solo.impossible, true);
    assert.equal(s.solo.active, true);
    assert.equal(s.soloHard, false);
    const b = g.cmd('p1', 'begin');
    assert.equal(b.ok, false);
    assert.equal(b.error.code, 'NOT_ENOUGH_PLAYERS');
    assert.equal(b.error.message.includes('solo: impossible'), true);
    assert.equal(g.h.getPhase(), 'LOBBY', 'nothing started');
  }
  const ok3 = makeHarness().snap('p1').haunt;
  assert.equal(ok3.soloNotice, null);
  assert.equal(ok3.solo.active, false);
  assert.equal(ok3.burnersRequired, 3);
  assert.equal(ok3.minPlayers, 3);
});

test('begin: host only, errors NOT_HOST, SEATS_NOT_CONNECTED, WRONG_PHASE; declares 200 HP and the torch count', () => {
  const g = makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] });
  assert.equal(g.cmd('p2', 'begin').error.code, 'NOT_HOST');
  g.h.setConnected('p4', false);
  assert.equal(g.cmd('p1', 'begin').error.code, 'SEATS_NOT_CONNECTED');
  g.h.setConnected('p4', true);
  const b = g.cmd('p1', 'begin');
  assert.deepEqual([b.ok, b.soloHard, b.soloNotice, b.bossHpMax, b.burnersRequired, b.torches], [true, false, null, 200, 3, 5]);
  assert.equal(g.cmd('p1', 'begin').error.code, 'WRONG_PHASE');
  assert.equal(g.h.addPlayer({ id: 'p9' }).error.code, 'HAUNT_STARTED');
});

test('begin refuses an unsupported layout (INVALID_LAYOUT); start errors', () => {
  const g = makeHarness();
  g.h.getGraph().get('cellar-mouth').tags = [];
  g.h.getGraph().get('cellar-mouth').forbidden = false;
  const r = g.cmd('p1', 'begin');
  assert.equal(r.ok, false);
  assert.equal(r.error.code, 'INVALID_LAYOUT');
  const h = makeHarness();
  assert.equal(h.cmd('p1', 'start').error.code, 'WRONG_PHASE');
  h.cmd('p1', 'begin');
  assert.equal(h.cmd('p2', 'start').error.code, 'NOT_HOST');
  h.h.setConnected('p3', false);
  assert.equal(h.cmd('p1', 'start').error.code, 'SEATS_NOT_CONNECTED');
});

test('party sizes 3..8 begin; a ninth seat is FULL; N + 1 torches are staged on playable nodes, never at the brazier', () => {
  for (const n of [3, 5, 8]) {
    const players = Array.from({ length: n }, (_, i) => `p${i + 1}`);
    const g = makeHarness({ players });
    assert.equal(g.cmd('p1', 'begin').ok, true);
    const its = items(g);
    assert.equal(its.length, n + 1);
    for (const it of its) {
      assert.equal(it.state, 'STAGED');
      assert.equal(P.TORCH_NODES.includes(it.nodeId), true);
      assert.notEqual(it.nodeId, P.BRAZIER_NODE);
      assert.equal(it.litUntil, null);
    }
    assert.equal(g.snap().haunt.floorTorches.reduce((a, r) => a + r.count, 0), n + 1);
  }
  const full = makeHarness({ players: Array.from({ length: 8 }, (_, i) => `p${i + 1}`) });
  assert.equal(full.h.addPlayer({ id: 'p9' }).error.code, 'FULL');
});

// ----------------------------------------------------------------------------------------------- 2. rounds
test('R1: three mummies with public serial ids on the spawn cycle; clear = all dead; no Pharaoh, no burning', () => {
  const g = makeHarness();
  g.cmd('p1', 'begin');
  g.cmd('p1', 'start');
  const en = aliveEnemies(g);
  assert.deepEqual(en.map((e) => e.id), ['mummy-001', 'mummy-002', 'mummy-003']);
  assert.deepEqual(en.map((e) => e.nodeId), ['corner-a', 'corner-b', 'spine']);
  assert.equal(g.cmd('p1', 'strike', { targetId: 'pharaoh' }).error.code, 'NOT_IN_PLAY');
  assert.equal(g.cmd('p1', 'beginBurn').error.code, 'WRONG_PHASE');
  assert.equal(g.snap().haunt.boss.present, false);
  quiet(g);
  strikeDown(g, 'p1');
  assert.equal(g.h.getPhase(), 'BREATHER_1');
  assert.equal(g.snap().haunt.enemies.length, 0);
  assert.equal(lastLog(g, 'round-cleared').round, 1);
});

test('R1 / R2 / R3 backstop: ROUND_TIME_UP at exactly 300000 ms (299999 still running)', () => {
  for (const target of ['R1', 'R2', 'R3']) {
    const g = makeHarness();
    g.cmd('p1', 'begin');
    g.cmd('p1', 'start');
    if (target !== 'R1') { quiet(g); strikeDown(g, 'p1'); g.cmd('p1', 'skipBreather'); }
    if (target === 'R3') { quiet(g); lightTorch(g, 'p1', fetchTorch(g, 'p1')); strikeDown(g, 'p1'); g.cmd('p1', 'skipBreather'); }
    assert.equal(g.h.getPhase(), target);
    quiet(g);
    const left = g.snap().haunt.roundRemainingMs;
    assert.equal(left, 300000);
    g.advance(left - 1);
    assert.equal(g.h.getPhase(), target, '299999 ms is still running');
    g.advance(1);
    assert.equal(g.h.getPhase(), 'FAILED');
    assert.equal(g.snap().haunt.boss.outcome, 'ROUND_TIME_UP');
  }
});

test('R2: wave one is two, wave two (two more) starts when wave one is dead; clear needs a torch lit at the brazier', () => {
  const g = makeHarness();
  g.cmd('p1', 'begin');
  g.cmd('p1', 'start');
  quiet(g);
  strikeDown(g, 'p1');
  g.cmd('p1', 'skipBreather');
  assert.equal(g.h.getPhase(), 'R2');
  assert.deepEqual(aliveEnemies(g).map((e) => e.id), ['mummy-004', 'mummy-005'], 'serials are run-wide and unique (R1 used 001-003)');
  assert.equal(g.snap().haunt.wave.index, 1);
  assert.equal(g.snap().haunt.boss.present, false, 'the Pharaoh is not in R2');
  quiet(g);
  const w1 = aliveEnemies(g);
  strikeDown(g, 'p1');
  assert.equal(g.h.getPhase(), 'R2', 'four dead is not enough without the flame');
  assert.equal(g.snap().haunt.wave.index, 2);
  assert.equal(g.snap().haunt.wave.torchLit, false);
  assert.equal(log(g, 'wave-started').length, 1);
  assert.equal(w1.length, 2);
  assert.equal(g.snap().haunt.enemies.length, 0);
  lightTorch(g, 'p1', fetchTorch(g, 'p1'));
  assert.equal(g.h.getPhase(), 'BREATHER_2', 'torch lit AND all four dead clears the round');
});

test('R3 starts clean: Pharaoh at mouth shrouded, N mummies, all torches out, 300000 ms, 4 x N to unshroud, HP 200', () => {
  for (const players of [['p1', 'p2', 'p3'], ['p1', 'p2', 'p3', 'p4', 'p5']]) {
    const g = toR3(makeHarness({ players }));
    const h = g.snap().haunt;
    assert.equal(h.phase, 'R3');
    assert.equal(h.boss.nodeId, 'mouth');
    assert.equal(h.boss.shrouded, true);
    assert.equal(h.boss.hp, 200);
    assert.equal(h.boss.maxHp, 200);
    assert.equal(h.procession.needed, 4 * players.length);
    assert.equal(h.procession.slain, 0);
    assert.equal(h.enemies.length, players.length);
    assert.equal(h.roundRemainingMs, 300000);
    assert.equal(items(g).every((i) => i.litUntil === null), true, 'round-scoped fire: everything is out at R3 entry');
    assert.equal(h.boss.recoveries, 0);
    assert.equal(h.burn.burners.length, 0);
  }
});

test('positions carry over between phases: no logical teleport, kit homeNode stays null', () => {
  const g = makeHarness();
  g.cmd('p1', 'begin');
  g.cmd('p1', 'start');
  g.walkTo('p2', 'spine');
  g.walkTo('p3', 'corner-b');
  quiet(g);
  strikeDown(g, 'p1');
  const before = g.snap().players.map((p) => [p.id, p.nodeId]);
  g.cmd('p1', 'skipBreather');
  assert.deepEqual(g.snap().players.map((p) => [p.id, p.nodeId]).filter(([id]) => id !== 'p1'), before.filter(([id]) => id !== 'p1'));
  assert.equal(g.snap('p2').you.nodeId, 'spine');
});

test('a breather has no attacks and no Pharaoh; skipBreather is host-only', () => {
  const g = makeHarness();
  g.cmd('p1', 'begin');
  g.cmd('p1', 'start');
  quiet(g);
  strikeDown(g, 'p1');
  assert.equal(g.cmd('p2', 'skipBreather').error.code, 'NOT_HOST');
  assert.equal(g.snap().haunt.tells.length, 0);
  const rem = g.snap().haunt.breather.remainingMs;
  g.advance(30000);
  assert.equal(g.snap('p1').you.hp, 100);
  assert.equal(g.snap().haunt.breather.remainingMs <= rem, true);
});

// ----------------------------------------------------------------------------------------------- 3. the damage table (fire x2 / normal x0.5)
function oneMummy(g, nodeId) {
  tweak(g, (cp) => {
    const far = cp.vt + FAR;
    const m = (id, serial, node) => ({ id, serial, kind: 'mummy', wave: 1, nodeId: node, hp: 20, maxHp: 20, damage: 10, dead: false, nextMoveAt: far, nextAttackAt: far });
    // a second, distant mummy keeps the round from clearing when the planted one dies
    cp.enemies = [m('mummy-001', 1, nodeId), m('mummy-003', 3, 'spine')];
  });
}
test('sword: normal 10 (two hits kill a mummy), fire 40 (one hit); punch: normal 5, fire 20; the reply says which', () => {
  const g = makeHarness();
  g.cmd('p1', 'begin');
  g.cmd('p1', 'start');
  quiet(g);
  oneMummy(g, 'hall');
  const id = aliveEnemies(g)[0].id;
  let r = g.cmd('p1', 'strike', { targetId: id });
  assert.deepEqual([r.ok, r.damage, r.fire, r.dead, r.remainingHealth], [true, 10, false, false, 10]);
  g.advance(1000);
  r = g.cmd('p1', 'strike', { targetId: id, weapon: 'punch' });
  assert.deepEqual([r.damage, r.fire, r.remainingHealth], [5, false, 5]);
  g.advance(1000);
  r = g.cmd('p1', 'strike', { targetId: id, weapon: 'punch' });
  assert.deepEqual([r.damage, r.remainingHealth], [5, 0]);
  assert.equal(r.dead, true);
  // fire
  oneMummy(g, 'hall');
  giveTorch(g, 'p1');
  g.advance(1000);
  r = g.cmd('p1', 'strike', { targetId: id, weapon: 'punch' });
  assert.deepEqual([r.damage, r.fire, r.remainingHealth], [20, true, 0], 'fire punch = 20');
  oneMummy(g, 'hall');
  g.advance(1000);
  r = g.cmd('p1', 'strike', { targetId: id });
  assert.deepEqual([r.damage, r.fire, r.dead], [40, true, true], 'fire sword = 40, one hit');
});

test('fire needs a LIT torch IN THE BAG: an unlit torch, a torch on the floor and an expired torch are all normal damage', () => {
  const g = makeHarness();
  g.cmd('p1', 'begin');
  g.cmd('p1', 'start');
  quiet(g);
  oneMummy(g, 'hall');
  const id = aliveEnemies(g)[0].id;
  giveTorch(g, 'p1', null);
  tweak(g, (cp) => { const staged = cp.items.find((i) => i.state === 'STAGED'); staged.litUntil = cp.vt + 20000; });
  let r = g.cmd('p1', 'strike', { targetId: id });
  assert.equal(r.fire, false, 'unlit carried torch, lit torch on the floor');
  assert.equal(r.damage, 10);
  tweak(g, (cp) => { const mine = cp.items.find((i) => i.carriedBy === 'p1'); mine.litUntil = cp.vt + 1500; });
  g.advance(1000);
  assert.equal(g.cmd('p1', 'strike', { targetId: id }).fire, true);
  oneMummy(g, 'hall');
  g.advance(1000); // the torch went out at +1500
  r = g.cmd('p1', 'strike', { targetId: id });
  assert.deepEqual([r.ok, r.fire], [true, false]);
});

test('strike errors: PLAYER_DOWNED, WRONG_PHASE, INVALID_COMMAND, UNKNOWN_TARGET, TARGET_DEAD, OUT_OF_RANGE, COOLDOWN, ALREADY_CHANNELLING', () => {
  const g = makeHarness();
  assert.equal(g.cmd('p1', 'strike', { targetId: 'mummy-001' }).error.code, 'WRONG_PHASE');
  g.cmd('p1', 'begin');
  g.cmd('p1', 'start');
  quiet(g);
  assert.equal(g.cmd('p1', 'strike', {}).error.code, 'INVALID_COMMAND');
  assert.equal(g.cmd('p1', 'strike', { targetId: 'mummy-001', weapon: 'axe' }).error.code, 'INVALID_COMMAND');
  assert.equal(g.cmd('p1', 'strike', { targetId: 'nobody' }).error.code, 'UNKNOWN_TARGET');
  assert.equal(g.cmd('p1', 'strike', { targetId: 'mummy-003' }).error.code, 'OUT_OF_RANGE', 'spine is 2 hops from hall');
  oneMummy(g, 'hall');
  const id = aliveEnemies(g)[0].id;
  assert.equal(g.cmd('p1', 'strike', { targetId: id }).ok, true);
  assert.equal(g.cmd('p1', 'strike', { targetId: id }).error.code, 'COOLDOWN');
  g.advance(999);
  assert.equal(g.cmd('p1', 'strike', { targetId: id }).error.code, 'COOLDOWN');
  g.advance(1);
  assert.equal(g.cmd('p1', 'strike', { targetId: id }).ok, true, 'second hit kills (10 + 10 = 20)');
  assert.equal(g.cmd('p1', 'strike', { targetId: id }).error.code, 'TARGET_DEAD');
  g.walkTo('p3', 'hall');
  tweak(g, (cp) => { cp.players.find((p) => p.id === 'p3').downed = true; });
  assert.equal(g.cmd('p3', 'strike', { targetId: id }).error.code, 'PLAYER_DOWNED');
});

test('a strike is refused while holding (ALREADY_CHANNELLING)', () => {
  const g = makeHarness();
  g.cmd('p1', 'begin');
  g.cmd('p1', 'start');
  quiet(g);
  const t = fetchTorch(g, 'p1');
  g.walkTo('p1', 'hall');
  begun(g, 'p1', 'beginLight', { itemId: t });
  assert.equal(g.cmd('p1', 'strike', { targetId: 'mummy-001' }).error.code, 'ALREADY_CHANNELLING');
  assert.equal(g.cmd('p1', 'sidestep').error.code, 'ALREADY_CHANNELLING');
});

test('the Pharaoh is SHROUDED until 4 x N mummies fall; the counter is public and the refusal costs no cooldown', () => {
  const g = toR3(makeHarness());
  readyBurners(g, ['p1']);
  assert.equal(g.cmd('p1', 'strike', { targetId: 'pharaoh' }).error.code, 'PHARAOH_SHROUDED');
  tweak(g, (cp) => { cp.round.slain = cp.round.needed - 1; });
  assert.equal(g.snap().haunt.boss.shrouded, true);
  assert.equal(g.cmd('p1', 'strike', { targetId: 'pharaoh' }).error.code, 'PHARAOH_SHROUDED');
  assert.equal(g.snap().haunt.procession.slain, 11);
  tweak(g, (cp) => { cp.round.slain = cp.round.needed; });
  assert.equal(g.snap().haunt.boss.shrouded, false);
  const r = g.cmd('p1', 'strike', { targetId: 'pharaoh' });
  assert.equal(r.ok, true, 'the refused attempts spent no cooldown');
});

test('real kills count toward the procession (any seat, normal or fire), and only R3 kills open the Pharaoh', () => {
  const g = toR3(makeHarness());
  assert.equal(g.snap().haunt.procession.slain, 0, 'R1/R2 kills did not carry over');
  const first = aliveEnemies(g)[0];
  g.walkTo('p2', first.nodeId);
  g.cmd('p2', 'strike', { targetId: first.id });
  g.advance(1000);
  g.cmd('p2', 'strike', { targetId: first.id });
  assert.equal(g.snap().haunt.procession.slain, 1);
});

test('five normal sword hits (50) inside 5 s stagger him; four do not; two fire hits (80) do', () => {
  const run = (setup) => {
    const g = readyForBurn(makeHarness({ players: ['p1', 'p2', 'p3', 'p4', 'p5'] }), ['p1', 'p2']);
    setup(g);
    return g;
  };
  const g = run(() => {});
  tweak(g, (cp) => { for (const it of cp.items) it.litUntil = null; });
  for (const id of ['p3', 'p4', 'p5']) g.walkTo(id, 'spine');
  const rs = [];
  for (const id of ['p1', 'p2', 'p3', 'p4']) rs.push(g.cmd(id, 'strike', { targetId: 'pharaoh' }));
  assert.deepEqual(rs.map((r) => [r.ok, r.damage, r.fell]), [[true, 10, false], [true, 10, false], [true, 10, false], [true, 10, false]]);
  assert.equal(rs[3].windowDamage, 40);
  g.advance(1000);
  const fifth = g.cmd('p5', 'strike', { targetId: 'pharaoh' });
  assert.equal(fifth.fell, true);
  assert.equal(fifth.windowDamage, 50);
});

test('the 5 s window is exclusive at its old edge: hits at 0, 2500, 5000 do not cross, hits at 0, 2500, 4999 do', () => {
  const mk = () => {
    const g = readyForBurn(makeHarness(), ['p1', 'p2']);
    tweak(g, (cp) => { for (const it of cp.items) it.litUntil = null; });
    return g;
  };
  // normal sword = 10; use fire for 40 + punch fire 20 to make three hits cross only inside the window
  const a = readyForBurn(makeHarness(), ['p1', 'p2']);
  tweak(a, (cp) => { for (const it of cp.items) it.litUntil = null; });
  a.cmd('p1', 'strike', { targetId: 'pharaoh', weapon: 'sword' });
  assert.ok(mk);
  const cross = (gapMs) => {
    const g = readyForBurn(makeHarness({ players: ['p1', 'p2', 'p3'] }), ['p1', 'p2', 'p3']);
    giveTorch(g, 'p1', 60000, 0);
    const r1 = g.cmd('p1', 'strike', { targetId: 'pharaoh' }); // fire sword 40
    assert.equal(r1.damage, 40);
    g.advance(gapMs);
    tweak(g, (cp) => { for (const it of cp.items) it.litUntil = null; const keep = cp.items.find((i) => i.carriedBy === 'p2'); keep.litUntil = cp.vt + 60000; });
    return g.cmd('p2', 'strike', { targetId: 'pharaoh', weapon: 'punch' }); // fire punch 20 -> 60 total if the first hit is still in the window
  };
  assert.equal(cross(4999).fell, true, 'the first hit is still inside (now-5000, now]');
  assert.equal(cross(5000).fell, false, 'the first hit just left the window');
});

test('the CROSSING hit owns the Striker (A 40 + B 40 -> B); boss damage is then refused for 12000 ms', () => {
  const g = readyForBurn(makeHarness(), ['p1', 'p2', 'p3']);
  staggerWith(g, 'p1', 'p2');
  const b = g.snap().haunt.boss;
  assert.equal(b.strikerId, 'p2');
  assert.equal(b.staggered, true);
  assert.equal(b.suppressionRemainingMs, 12000);
  assert.equal(g.cmd('p3', 'strike', { targetId: 'pharaoh' }).error.code, 'PHARAOH_STAGGERED');
  assert.equal(b.hp, 200 - 80 > 0 ? b.hp : 1, 'hp is displayed');
  assert.equal(g.snap().haunt.boss.hp, 120);
});

test('the stagger lasts exactly 12000 ms, then the Pharaoh recovers ONCE with HP SET to 50% (100), never healed +50%', () => {
  const g = readyForBurn(makeHarness(), ['p1', 'p2', 'p3']);
  staggerWith(g, 'p1', 'p2');
  assert.equal(g.snap().haunt.boss.hp, 120);
  g.advance(11999);
  assert.equal(g.snap().haunt.boss.staggered, true);
  assert.equal(g.snap().haunt.boss.recoveries, 0);
  g.advance(1);
  const b = g.snap().haunt.boss;
  assert.deepEqual([b.staggered, b.recoveries, b.hp, b.strikerId], [false, 1, 100, null]);
  assert.equal(log(g, 'pharaoh-recovered').length, 1);
  g.advance(20000);
  assert.equal(g.snap().haunt.boss.recoveries, 1, 'exactly once');
});

test('third recovery loses PHARAOH_RECOVERED_X3; boss HP alone never ends anything (floors at 1)', () => {
  const g = readyForBurn(makeHarness(), ['p1', 'p2', 'p3']);
  for (let k = 1; k <= 3; k += 1) {
    giveTorch(g, 'p1', 60000, 0);
    giveTorch(g, 'p2', 60000, 0);
    const ids = g.snap('p1').you.torches.concat(g.snap('p2').you.torches);
    assert.equal(ids.some((t) => t.lit), true);
    tweak(g, (cp) => { for (const pid of ['p1', 'p2']) for (const it of cp.items.filter((i) => i.carriedBy === pid)) it.litUntil = cp.vt + 60000; });
    g.advance(1000);
    const r = staggerWith(g, 'p1', 'p2');
    assert.equal(r.fell, true);
    g.advance(12000);
    assert.equal(g.snap().haunt.boss.recoveries, k);
    if (k < 3) assert.equal(g.h.getPhase(), 'R3');
  }
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.equal(g.snap().haunt.boss.outcome, 'PHARAOH_RECOVERED_X3');
  assert.equal(g.snap().haunt.boss.hp >= 1, true);
});

test('stagger cancels a pending swing and pauses the cadence; recovery restarts it with a fresh private draw', () => {
  const g = readyForBurn(makeHarness(), ['p1', 'p2', 'p3']);
  g.walkTo('p3', 'spine');
  tweak(g, (cp) => { cp.boss.nextSwingAt = cp.vt + 100; });
  g.advance(100);
  assert.equal(swingTells(g).length, 1);
  staggerWith(g, 'p1', 'p2');
  assert.equal(swingTells(g).length, 0, 'the tell is cancelled');
  assert.equal(g.h.getDirectorSnapshot().director.boss.nextSwingAt, null, 'cadence paused');
  g.advance(11999);
  assert.equal(swingTells(g).length, 0);
  g.advance(1);
  const next = g.h.getDirectorSnapshot().director.boss.nextSwingAt;
  assert.equal(next >= g.h.getNow() + P.SWING_BASE_MS && next <= g.h.getNow() + P.SWING_BASE_MS + P.SWING_JITTER_MS, true);
});

test('strike on the Pharaoh: OUT_OF_RANGE beyond one hop (spine is in range, hall-fork is not)', () => {
  const g = toR3(makeHarness());
  unshroud(g);
  g.walkTo('p1', 'hall-fork');
  assert.equal(g.cmd('p1', 'strike', { targetId: 'pharaoh' }).error.code, 'OUT_OF_RANGE');
  g.walkTo('p1', 'spine');
  assert.equal(g.cmd('p1', 'strike', { targetId: 'pharaoh' }).ok, true);
});

// ----------------------------------------------------------------------------------------------- 4. torches
test('pickup and drop: staged torches by node, ids in nearbyItems, capacity 2, drop returns the torch to the floor at the dropper\'s node', () => {
  const g = makeHarness();
  g.cmd('p1', 'begin');
  const here = g.snap('p1').you.nearbyItems;
  assert.deepEqual(here, [], 'no torch at the brazier');
  g.walkTo('p1', 'corner-a');
  const near = g.snap('p1').you.nearbyItems;
  assert.equal(near.length >= 1, true);
  const r = g.cmd('p1', 'pickupItem', { itemId: near[0] });
  assert.deepEqual([r.ok, r.itemId], [true, near[0]]);
  assert.deepEqual(g.snap('p1').you.inventory, [near[0]]);
  const d = g.cmd('p1', 'dropItem', { itemId: near[0] });
  assert.deepEqual([d.ok, d.nodeId], [true, 'corner-a']);
  assert.equal(g.snap('p1').you.inventory.length, 0);
  // capacity: two torches fit, the third is generic ITEM_UNAVAILABLE
  const g2 = makeHarness({ players: ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'] });
  g2.cmd('p1', 'begin');
  tweak(g2, (cp) => { cp.items.forEach((i) => { i.nodeId = 'hall'; }); });
  const ids = g2.snap('p1').you.nearbyItems;
  assert.equal(g2.cmd('p1', 'pickupItem', { itemId: ids[0] }).ok, true);
  assert.equal(g2.cmd('p1', 'pickupItem', { itemId: ids[1] }).ok, true);
  assert.equal(g2.cmd('p1', 'pickupItem', { itemId: ids[2] }).error.code, 'ITEM_UNAVAILABLE');
});

test('ITEM ERRORS ARE GENERIC: unknown, held by someone else, wrong node, bag full and not-carried all answer ITEM_UNAVAILABLE (same message)', () => {
  const g = makeHarness();
  g.cmd('p1', 'begin');
  g.cmd('p1', 'start');
  quiet(g);
  g.walkTo('p1', 'corner-a');
  const id = g.snap('p1').you.nearbyItems[0];
  g.cmd('p1', 'pickupItem', { itemId: id });
  g.walkTo('p2', 'corner-a');
  const errs = [
    g.cmd('p2', 'pickupItem', { itemId: id }), // held by p1
    g.cmd('p2', 'pickupItem', { itemId: 'torch-99' }), // unknown
    g.cmd('p3', 'pickupItem', { itemId: id }), // wrong node + held
    g.cmd('p2', 'dropItem', { itemId: id }), // not carried by p2
    g.cmd('p2', 'beginLight', { itemId: id }), // not carried by p2 (and p2 is not at the brazier: node comes first)
  ];
  assert.deepEqual(errs.slice(0, 4).map((e) => e.error.code), Array(4).fill('ITEM_UNAVAILABLE'));
  assert.equal(new Set(errs.slice(0, 4).map((e) => e.error.message)).size, 1, 'one generic message');
  assert.equal(errs[4].error.code, 'NOT_AT_BRAZIER');
  g.walkTo('p2', 'hall');
  assert.equal(g.cmd('p2', 'beginLight', { itemId: id }).error.code, 'ITEM_UNAVAILABLE');
  assert.equal(g.cmd('p2', 'pickupItem', {}).error.code, 'INVALID_COMMAND');
  assert.equal(g.cmd('p2', 'dropItem', {}).error.code, 'INVALID_COMMAND');
});

test('pickup / drop phase errors: NOT_STARTED in the lobby, allowed in PREP, a busy seat cannot pick up', () => {
  const g = makeHarness();
  assert.equal(g.cmd('p1', 'pickupItem', { itemId: 'torch-1' }).error.code, 'NOT_STARTED');
  assert.equal(g.cmd('p1', 'dropItem', { itemId: 'torch-1' }).error.code, 'WRONG_PHASE');
  g.cmd('p1', 'begin');
  g.walkTo('p1', 'corner-a');
  assert.equal(g.cmd('p1', 'pickupItem', { itemId: g.snap('p1').you.nearbyItems[0] }).ok, true, 'PREP allows pickup');
  const t = g.snap('p1').you.inventory[0];
  g.cmd('p1', 'start');
  quiet(g);
  g.walkTo('p1', 'hall');
  begun(g, 'p1', 'beginLight', { itemId: t });
  tweak(g, (cp) => { const it = cp.items.find((i) => i.state === 'STAGED'); it.nodeId = 'hall'; });
  assert.equal(g.cmd('p1', 'pickupItem', { itemId: g.snap('p1').you.nearbyItems[0] }).error.code, 'ALREADY_CHANNELLING');
});

test('light hold: 1500 ms at the brazier, lit for TORCH_BURN_MS (24000), finish early is HOLD_TOO_SHORT without mutation, relight refreshes', () => {
  const g = makeHarness();
  g.cmd('p1', 'begin');
  g.cmd('p1', 'start');
  quiet(g);
  const t = fetchTorch(g, 'p1');
  assert.equal(g.cmd('p1', 'beginLight', { itemId: t }).error.code, 'NOT_AT_BRAZIER');
  g.walkTo('p1', 'hall');
  assert.equal(g.cmd('p1', 'beginLight', {}).error.code, 'INVALID_COMMAND');
  const hd = begun(g, 'p1', 'beginLight', { itemId: t });
  assert.equal(g.snap().players.find((p) => p.id === 'p1').lighting, true);
  assert.deepEqual(g.snap().haunt.lighters, ['p1']);
  g.advance(1499);
  g.cmd('p1', 'holdAck', { channelId: hd.channelId });
  assert.equal(g.cmd('p1', 'finishLight', { channelId: hd.channelId }).error.code, 'HOLD_TOO_SHORT');
  assert.equal(items(g).find((i) => i.id === t).litUntil, null, 'no mutation');
  g.advance(1);
  const f = g.cmd('p1', 'finishLight', { channelId: hd.channelId });
  assert.deepEqual([f.ok, f.litForMs], [true, P.TORCH_BURN_MS]);
  const lit1 = items(g).find((i) => i.id === t).litUntil;
  assert.equal(lit1, g.h.getNow() + P.TORCH_BURN_MS);
  assert.equal(g.snap().players.find((p) => p.id === 'p1').lit, true);
  g.advance(10000);
  const hd2 = begun(g, 'p1', 'beginLight', { itemId: t });
  holdFor(g, [hd2], 1500);
  g.cmd('p1', 'finishLight', { channelId: hd2.channelId });
  assert.equal(items(g).find((i) => i.id === t).litUntil, g.h.getNow() + P.TORCH_BURN_MS, 'a relight refreshes to a full burn');
});

test('light errors: WRONG_PHASE (PREP), PLAYER_DOWNED, stale channel, finish without a hold, moving away cancels, ALREADY_CHANNELLING', () => {
  const g = makeHarness();
  g.cmd('p1', 'begin');
  assert.equal(g.cmd('p1', 'beginLight', { itemId: 'torch-1' }).error.code, 'WRONG_PHASE');
  g.cmd('p1', 'start');
  quiet(g);
  const t = fetchTorch(g, 'p1');
  g.walkTo('p1', 'hall');
  assert.equal(g.cmd('p1', 'finishLight', { channelId: 'hold-1' }).error.code, 'NO_ACTIVE_HOLD');
  const hd = begun(g, 'p1', 'beginLight', { itemId: t });
  assert.equal(g.cmd('p1', 'beginLight', { itemId: t }).error.code, 'ALREADY_CHANNELLING');
  assert.equal(g.cmd('p1', 'finishLight', {}).error.code, 'INVALID_COMMAND');
  assert.equal(g.cmd('p1', 'finishLight', { channelId: 'hold-77' }).error.code, 'STALE_CHANNEL');
  g.walkTo('p1', 'corner-a');
  assert.equal(g.snap('p1').you.hold, null, 'moving away cancelled the light');
  assert.equal(g.cmd('p1', 'finishLight', { channelId: hd.channelId }).error.code, 'NO_ACTIVE_HOLD');
  tweak(g, (cp) => { cp.players.find((p) => p.id === 'p1').downed = true; });
  assert.equal(g.cmd('p1', 'beginLight', { itemId: t }).error.code, 'PLAYER_DOWNED');
});

test('dropping the backing torch cancels the light hold (item-dropped); dropping another torch does not', () => {
  const g = makeHarness();
  g.cmd('p1', 'begin');
  g.cmd('p1', 'start');
  quiet(g);
  const a = fetchTorch(g, 'p1');
  const b = fetchTorch(g, 'p1');
  g.walkTo('p1', 'hall');
  begun(g, 'p1', 'beginLight', { itemId: a });
  assert.equal(g.cmd('p1', 'dropItem', { itemId: b }).ok, true);
  assert.notEqual(g.snap('p1').you.hold, null);
  assert.equal(g.cmd('p1', 'dropItem', { itemId: a }).ok, true);
  assert.equal(g.snap('p1').you.hold, null);
  assert.equal(log(g, 'hold-cancelled').some((e) => e.reason === 'item-dropped'), true);
});

test('a torch burns TORCH_BURN_MS exactly (one ms short lit, then out) wherever it is: carried or lying on the floor; torch-out is public', () => {
  const g = toR3(makeHarness());
  giveTorch(g, 'p1', 15000);
  tweak(g, (cp) => { const f = cp.items.find((i) => i.state === 'STAGED'); f.litUntil = cp.vt + 15000; });
  g.advance(14999);
  assert.equal(g.snap().players.find((p) => p.id === 'p1').lit, true);
  assert.equal(g.snap().haunt.floorTorches.some((r) => r.lit > 0), true);
  g.advance(1);
  assert.equal(g.snap().players.find((p) => p.id === 'p1').lit, false);
  assert.equal(g.snap().haunt.floorTorches.every((r) => r.lit === 0), true);
  assert.equal(log(g, 'torch-out').length >= 2, true);
});

test('all torches go out at a round clear and at R3 entry; carried torches stay carried', () => {
  const g = makeHarness();
  g.cmd('p1', 'begin');
  g.cmd('p1', 'start');
  quiet(g);
  const t = fetchTorch(g, 'p1');
  lightTorch(g, 'p1', t);
  assert.equal(items(g).find((i) => i.id === t).litUntil !== null, true);
  strikeDown(g, 'p1');
  assert.equal(g.h.getPhase(), 'BREATHER_1');
  const after = items(g).find((i) => i.id === t);
  assert.deepEqual([after.litUntil, after.state, after.carriedBy], [null, 'CARRIED', 'p1']);
});

test('the public flame is visible, the inventory is not: others see lit true/false, never torch ids', () => {
  const g = toR3(makeHarness());
  const id = giveTorch(g, 'p1', 15000);
  const other = JSON.stringify(g.snap('p2'));
  const tv = JSON.stringify(g.snap(null));
  assert.equal(other.includes(id) || tv.includes(id), false, 'item id never reaches another viewer');
  assert.equal(JSON.stringify(g.h.getLog()).includes(id), false);
  assert.equal(/hold-\d/.test(JSON.stringify(g.h.getLog())), false);
  assert.equal(g.snap('p2').players.find((p) => p.id === 'p1').lit, true);
  assert.equal(g.snap('p1').you.inventory.includes(id), true);
  assert.equal(g.snap('p1').you.torches.some((t) => t.lit), true);
});

// ----------------------------------------------------------------------------------------------- 5. burn
test('beginBurn errors in order: PLAYER_DOWNED, WRONG_PHASE, NOT_ABLE, NOT_AT_PHARAOH, PHARAOH_NOT_STAGGERED, NO_LIT_TORCH, ALREADY_CHANNELLING', () => {
  const g = makeHarness();
  assert.equal(g.cmd('p1', 'beginBurn').error.code, 'WRONG_PHASE');
  toR3(g);
  unshroud(g);
  clearMummies(g);
  assert.equal(g.cmd('p1', 'beginBurn').error.code, 'NOT_AT_PHARAOH');
  g.walkTo('p1', 'mouth');
  assert.equal(g.cmd('p1', 'beginBurn').error.code, 'PHARAOH_NOT_STAGGERED');
  giveTorch(g, 'p1', 60000);
  giveTorch(g, 'p2', 60000);
  g.walkTo('p2', 'mouth');
  staggerWith(g, 'p1', 'p2');
  assert.equal(g.cmd('p3', 'beginBurn').error.code, 'NOT_AT_PHARAOH');
  g.walkTo('p3', 'mouth');
  assert.equal(g.cmd('p3', 'beginBurn').error.code, 'NO_LIT_TORCH');
  giveTorch(g, 'p3', null);
  assert.equal(g.cmd('p3', 'beginBurn').error.code, 'NO_LIT_TORCH', 'an unlit torch is not fire');
  const hd = begun(g, 'p1', 'beginBurn');
  assert.equal(g.cmd('p1', 'beginBurn').error.code, 'ALREADY_CHANNELLING');
  assert.equal(hd.pid, 'p1');
  tweak(g, (cp) => { cp.players.find((p) => p.id === 'p2').downed = true; });
  assert.equal(g.cmd('p2', 'beginBurn').error.code, 'PLAYER_DOWNED');
});

test('BURN_FULL: only three burn slots; a fourth seat with fire is refused and can do another job', () => {
  const g = readyForBurn(makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] }), ['p1', 'p2', 'p3', 'p4']);
  staggerWith(g, 'p1', 'p2');
  burnAll(g, ['p1', 'p2', 'p3']);
  assert.equal(g.cmd('p4', 'beginBurn').error.code, 'BURN_FULL');
  assert.deepEqual(g.snap().haunt.burn.burners, ['p1', 'p2', 'p3']);
  assert.equal(g.snap().players.find((p) => p.id === 'p1').burning, true);
});

test('PARTY WIN: three simultaneous 3000 ms burn holds while he is staggered -> PHARAOH_BURNED; the overlap starts at the LAST holder', () => {
  const g = readyForBurn(makeHarness(), ['p1', 'p2', 'p3']);
  staggerWith(g, 'p1', 'p2');
  const a = begun(g, 'p1', 'beginBurn');
  g.advance(500);
  const b = begun(g, 'p2', 'beginBurn');
  g.advance(500);
  const c = begun(g, 'p3', 'beginBurn');
  assert.equal(g.snap().haunt.burn.overlapActive, true);
  for (const x of [a, b]) g.cmd(x.pid, 'holdAck', { channelId: x.channelId });
  holdFor(g, [a, b, c], 2999);
  assert.equal(g.cmd('p1', 'finishBurn', { channelId: a.channelId }).error.code, 'HOLD_TOO_SHORT', '2999 ms of overlap');
  g.advance(1);
  assert.equal(g.snap().haunt.burn.overlapMs, 3000);
  const f = g.cmd('p2', 'finishBurn', { channelId: b.channelId });
  assert.deepEqual([f.ok, f.outcome], [true, 'PHARAOH_BURNED']);
  assert.equal(g.h.getPhase(), 'COMPLETE');
  assert.equal(g.snap().haunt.boss.outcome, 'PHARAOH_BURNED');
});

test('NO SOLO CARRY: one burner or two never win; two holders for 60 s get PARTNERS_NOT_READY and the hold continues', () => {
  const g = readyForBurn(makeHarness(), ['p1', 'p2', 'p3']);
  tweak(g, (cp) => { cp.items.forEach((i) => { if (i.litUntil !== null) i.litUntil = cp.vt + 900000; }); });
  staggerWith(g, 'p1', 'p2');
  tweak(g, (cp) => { cp.boss.fall.endAt = cp.vt + 900000; });
  const a = begun(g, 'p1', 'beginBurn');
  holdFor(g, [a], 5000);
  assert.equal(g.cmd('p1', 'finishBurn', { channelId: a.channelId }).error.code, 'PARTNERS_NOT_READY');
  const b = begun(g, 'p2', 'beginBurn');
  holdFor(g, [a, b], 5000);
  assert.equal(g.cmd('p2', 'finishBurn', { channelId: b.channelId }).error.code, 'PARTNERS_NOT_READY');
  assert.equal(g.h.getPhase(), 'R3');
  assert.notEqual(g.snap('p1').you.hold, null, 'the failed finish did not cancel the hold');
});

test('a dropped role RESETS the overlap: cancel at 2999, re-hold, finish only 3000 after the new start', () => {
  const g = readyForBurn(makeHarness(), ['p1', 'p2', 'p3']);
  staggerWith(g, 'p1', 'p2');
  const a = begun(g, 'p1', 'beginBurn');
  const b = begun(g, 'p2', 'beginBurn');
  const c = begun(g, 'p3', 'beginBurn');
  holdFor(g, [a, b, c], 2999);
  assert.equal(g.cmd('p3', 'cancel', { channelId: c.channelId }).ok, true);
  assert.equal(g.snap().haunt.burn.overlapActive, false);
  const c2 = begun(g, 'p3', 'beginBurn');
  g.advance(1);
  g.cmd('p1', 'holdAck', { channelId: a.channelId });
  g.cmd('p2', 'holdAck', { channelId: b.channelId });
  assert.equal(g.cmd('p1', 'finishBurn', { channelId: a.channelId }).error.code, 'HOLD_TOO_SHORT', 'no banked progress');
  holdFor(g, [a, b, c2], 2998);
  assert.equal(g.cmd('p1', 'finishBurn', { channelId: a.channelId }).error.code, 'HOLD_TOO_SHORT');
  g.advance(1);
  assert.equal(g.cmd('p1', 'finishBurn', { channelId: a.channelId }).ok, true);
});

test('every way a burner can drop resets the overlap: move, tracking loss, disconnect, lease lapse, a mummy hit, going down', () => {
  const run = (drop) => {
    const g = readyForBurn(makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] }), ['p1', 'p2', 'p3']);
    staggerWith(g, 'p1', 'p2');
    const hs = burnAll(g);
    g.advance(1000);
    for (const x of hs) g.cmd(x.pid, 'holdAck', { channelId: x.channelId });
    drop(g, hs);
    return g;
  };
  let g = run((x) => x.cmd('p3', 'move', { toNodeId: 'spine' }));
  assert.deepEqual(g.snap().haunt.burn.burners, ['p1', 'p2']);
  g = run((x) => x.cmd('p3', 'trackingState', { state: 'lost' }));
  assert.deepEqual(g.snap().haunt.burn.burners, ['p1', 'p2']);
  g = run((x) => x.h.setConnected('p3', false));
  assert.deepEqual(g.snap().haunt.burn.burners, ['p1', 'p2']);
  g = run((x, hs) => { x.advance(1000); for (const h of hs.slice(0, 2)) x.cmd(h.pid, 'holdAck', { channelId: h.channelId }); x.advance(500); });
  assert.deepEqual(g.snap().haunt.burn.burners, ['p1', 'p2'], 'p3 never acked: its lease lapsed');
  g = run((x) => { tweak(x, (cp) => { cp.attacks.push({ id: 'atk-99', kind: 'mummy-strike', sourceId: 'mummy-001', targetId: 'p3', targetNode: 'mouth', damage: 10, tellMs: 1000, startedAt: cp.vt, hitAt: cp.vt + 100, gen: cp.stopGeneration }); cp.enemies.push({ id: 'mummy-001', serial: 1, kind: 'mummy', wave: 3, nodeId: 'spine', hp: 20, maxHp: 20, damage: 10, dead: false, nextMoveAt: cp.vt + FAR, nextAttackAt: cp.vt + FAR }); }); x.advance(100); });
  assert.deepEqual(g.snap().haunt.burn.burners, ['p1', 'p2'], 'a mummy hit interrupts a burner (mummies are not shielded)');
  assert.equal(g.snap('p3').you.hp, 90);
  g = run((x) => { tweak(x, (cp) => { cp.players.find((p) => p.id === 'p3').hp = 5; cp.attacks.push({ id: 'atk-98', kind: 'mummy-strike', sourceId: 'mummy-001', targetId: 'p3', targetNode: 'mouth', damage: 10, tellMs: 1000, startedAt: cp.vt, hitAt: cp.vt + 100, gen: cp.stopGeneration }); cp.enemies.push({ id: 'mummy-001', serial: 1, kind: 'mummy', wave: 3, nodeId: 'spine', hp: 20, maxHp: 20, damage: 10, dead: false, nextMoveAt: cp.vt + FAR, nextAttackAt: cp.vt + FAR }); }); x.advance(100); });
  assert.equal(g.snap().players.find((p) => p.id === 'p3').downed, true);
  assert.deepEqual(g.snap().haunt.burn.burners, ['p1', 'p2']);
});

test('a torch going OUT mid-overlap drops that burner at the exact instant; a relight at the brazier and a fresh stagger then win', () => {
  const g = readyForBurn(makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] }), ['p1', 'p2', 'p3']);
  giveTorch(g, 'p4', 60000);
  g.walkTo('p4', 'spine');
  tweak(g, (cp) => { const mine = cp.items.filter((i) => i.carriedBy === 'p3'); mine.forEach((i) => { i.litUntil = cp.vt + 2000; }); });
  staggerWith(g, 'p1', 'p2');
  const hs = burnAll(g);
  holdFor(g, hs, 1999);
  assert.deepEqual(g.snap().haunt.burn.burners, ['p1', 'p2', 'p3']);
  g.advance(1); // p3's torch goes out at +2000
  assert.deepEqual(g.snap().haunt.burn.burners, ['p1', 'p2']);
  assert.equal(log(g, 'torch-out').some((e) => e.holderId === 'p3'), true);
  assert.equal(log(g, 'hold-cancelled').some((e) => e.playerId === 'p3' && e.reason === 'torch-out'), true, 'the burn hold is cancelled BECAUSE the torch went out');
  assert.equal(g.cmd('p3', 'finishBurn', { channelId: hs[2].channelId }).error.code, 'NO_ACTIVE_HOLD');
  assert.equal(g.cmd('p3', 'beginBurn').error.code, 'NO_LIT_TORCH');
  assert.equal(g.cmd('p1', 'finishBurn', { channelId: hs[0].channelId }).error.code, 'PARTNERS_NOT_READY');
  // p3 runs to the brazier, relights its own torch (1500 ms) and walks back; the 12 s stagger is still open
  const spare = g.snap('p3').you.inventory[0];
  assert.equal(g.snap().haunt.boss.suppressionRemainingMs > 0, true);
  g.walkTo('p3', 'hall');
  const hl = begun(g, 'p3', 'beginLight', { itemId: spare });
  for (const x of [hs[0], hs[1]]) g.cmd(x.pid, 'holdAck', { channelId: x.channelId });
  holdFor(g, [hl, hs[0], hs[1]], 1500);
  assert.equal(g.cmd('p3', 'finishLight', { channelId: hl.channelId }).ok, true);
  g.walkTo('p3', 'mouth');
  assert.equal(g.snap().haunt.boss.staggered, true, 'still staggered');
  const h3 = begun(g, 'p3', 'beginBurn');
  for (const x of [hs[0], hs[1]]) g.cmd(x.pid, 'holdAck', { channelId: x.channelId });
  holdFor(g, [h3, hs[0], hs[1]], 3000);
  const f = g.cmd('p1', 'finishBurn', { channelId: hs[0].channelId });
  assert.equal(f.ok, true, JSON.stringify(f));
  assert.equal(g.h.getPhase(), 'COMPLETE');
});

test('dropping the backing torch cancels the burn hold (item-dropped) and the overlap resets', () => {
  const g = readyForBurn(makeHarness(), ['p1', 'p2', 'p3']);
  staggerWith(g, 'p1', 'p2');
  const hs = burnAll(g);
  holdFor(g, hs, 1000);
  const id = g.snap('p3').you.inventory[0];
  assert.equal(g.cmd('p3', 'dropItem', { itemId: id }).ok, true);
  assert.deepEqual(g.snap().haunt.burn.burners, ['p1', 'p2']);
  assert.equal(g.snap().haunt.floorTorches.some((r) => r.nodeId === 'mouth' && r.lit === 1), true, 'a lit torch lying at mouth can be picked up by another seat');
});

test('a lit torch lying at mouth is picked up and used: torch runners can feed burners', () => {
  const g = readyForBurn(makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] }), ['p1', 'p2', 'p3']);
  giveTorch(g, 'p4', 60000);
  g.walkTo('p4', 'mouth');
  const id = g.snap('p4').you.inventory[0];
  g.cmd('p4', 'dropItem', { itemId: id });
  assert.deepEqual(g.snap('p3').you.nearbyItems, [id]);
  tweak(g, (cp) => { cp.items.filter((i) => i.carriedBy === 'p3').forEach((i) => { i.state = 'STAGED'; i.carriedBy = null; i.nodeId = 'hall'; i.litUntil = null; }); });
  assert.equal(g.cmd('p3', 'pickupItem', { itemId: id }).ok, true);
  assert.equal(g.snap().players.find((p) => p.id === 'p3').lit, true);
});

test('finishBurn errors: WRONG_PHASE, NO_ACTIVE_HOLD, INVALID_COMMAND, STALE_CHANNEL, ROSTER_UNSETTLED (clears once the seat is expired)', () => {
  const lobby = makeHarness();
  assert.equal(lobby.cmd('p1', 'finishBurn', { channelId: 'hold-1' }).error.code, 'WRONG_PHASE');
  const g = readyForBurn(makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] }), ['p1', 'p2', 'p3']);
  assert.equal(g.cmd('p1', 'finishBurn', { channelId: 'hold-1' }).error.code, 'NO_ACTIVE_HOLD');
  staggerWith(g, 'p1', 'p2');
  tweak(g, (cp) => { cp.boss.fall.endAt = cp.vt + 900000; cp.items.forEach((i) => { if (i.litUntil !== null) i.litUntil = cp.vt + 900000; }); });
  const hs = burnAll(g);
  assert.equal(g.cmd('p1', 'finishBurn', {}).error.code, 'INVALID_COMMAND');
  assert.equal(g.cmd('p1', 'finishBurn', { channelId: 'hold-77' }).error.code, 'STALE_CHANNEL');
  g.h.setConnected('p4', false, g.getNow());
  holdFor(g, hs, 70000); // well past the disconnect grace: p4 is unsettled, not yet expired
  assert.equal(g.snap().haunt.burn.burners.length, 3);
  assert.equal(g.cmd('p1', 'finishBurn', { channelId: hs[0].channelId }).error.code, 'ROSTER_UNSETTLED');
  assert.equal(g.snap().haunt.burn.burners.length, 3, 'the refusal cancelled nothing');
  g.h.expireSeats(['p4'], g.getNow());
  for (const x of hs) g.cmd(x.pid, 'holdAck', { channelId: x.channelId });
  const f = g.cmd('p1', 'finishBurn', { channelId: hs[0].channelId });
  assert.equal(f.ok, true, JSON.stringify(f));
});

test('a win INSIDE the stagger is a win, not a recovery; at exactly the end instant expiry beats the finish (recovery, no win)', () => {
  const mk = () => {
    const g = readyForBurn(makeHarness(), ['p1', 'p2', 'p3']);
    staggerWith(g, 'p1', 'p2');
    return g;
  };
  const g = mk();
  g.advance(8000);
  const hs = burnAll(g);
  holdFor(g, hs, 3000);
  assert.equal(g.cmd('p1', 'finishBurn', { channelId: hs[0].channelId }).ok, true, 'finish at 11000 of 12000');
  assert.equal(g.snap().haunt.boss.recoveries, 0);
  const h = mk();
  h.advance(9000);
  const hh = burnAll(h);
  holdFor(h, hh, 2999);
  h.advance(1); // 12000 of the stagger: it ended at this instant
  const r = h.cmd('p1', 'finishBurn', { channelId: hh[0].channelId });
  assert.equal(r.ok, false, 'expiry beats finish');
  assert.equal(h.h.getPhase(), 'R3');
  assert.equal(h.snap().haunt.boss.recoveries, 1);
  assert.equal(log(h, 'hold-cancelled').some((e) => e.reason === 'pharaoh-recovered'), true);
});

test('burn cannot start or continue unless staggered: recovery cancels every burn hold; a new stagger is needed', () => {
  const g = readyForBurn(makeHarness(), ['p1', 'p2', 'p3']);
  staggerWith(g, 'p1', 'p2');
  g.advance(10000);
  const hs = burnAll(g);
  holdFor(g, hs, 2000);
  assert.equal(g.snap().haunt.burn.burners.length, 0, 'recovery at 12000 cancelled all three');
  assert.equal(g.cmd('p1', 'beginBurn').error.code, 'PHARAOH_NOT_STAGGERED');
});

// ----------------------------------------------------------------------------------------------- 6. the swing
test('swing: private jitter 0..3000 after 6000, public 1500 ms tell on the nearest hero within one hop of mouth, then 20 damage', () => {
  const g = toR3Live(makeHarness());
  const next = g.h.getDirectorSnapshot().director.boss.nextSwingAt;
  const t0 = g.h.getNow();
  assert.equal(next >= t0 + P.SWING_BASE_MS && next <= t0 + P.SWING_BASE_MS + P.SWING_JITTER_MS, true, `first swing ${next - t0}`);
  clearMummies(g);
  g.walkTo('p1', 'spine');
  g.advance(next - g.h.getNow() - 1);
  assert.equal(swingTells(g).length, 0, 'no tell before the beat');
  g.advance(1);
  const tell = swingTells(g)[0];
  assert.deepEqual([tell.sourceId, tell.targetId, tell.nodeId, tell.hitInMs], ['pharaoh', 'p1', 'spine', 1500]);
  g.advance(1499);
  assert.equal(g.snap('p1').you.hp, 100);
  g.advance(1);
  assert.equal(g.snap('p1').you.hp, 80);
  assert.equal(lastLog(g, 'attack-resolved').outcome, 'hit');
});

test('swing with nobody within TWO hops of mouth queues no tell: it SENDS one mummy at spine instead, and the cadence goes on', () => {
  const g = toR3Live(makeHarness());
  clearMummies(g);
  toHall(g);
  const first = g.h.getDirectorSnapshot().director.boss.nextSwingAt;
  const serial0 = g.snap().haunt.spawnSerial;
  g.advance(first - g.h.getNow());
  assert.equal(swingTells(g).length, 0);
  const sent = log(g, 'enemy-spawned').filter((e) => e.sentBy === 'pharaoh');
  assert.deepEqual(sent.map((e) => [e.enemyId, e.nodeId, e.reason]), [[`mummy-${String(serial0 + 1).padStart(3, '0')}`, 'spine', 'idle-swing']]);
  const m = g.h.checkpoint().enemies.find((e) => e.id === sent[0].enemyId);
  assert.equal(m.nextAttackAt, g.h.getNow() + P.SEND_FIRST_CHECK_MS, 'a sent mummy checks 500 ms after it appears');
  const second = g.h.getDirectorSnapshot().director.boss.nextSwingAt;
  assert.equal(second >= g.h.getNow() + P.SWING_BASE_MS && second <= g.h.getNow() + P.SWING_BASE_MS + P.SWING_JITTER_MS, true);
});

test('STRUCTURAL SHIELD: a stagger drops the open swing and disarms the swing clock, so a burner can never be the swing victim; the clock re-arms 6-9 s after recovery', () => {
  const g = readyForBurn(makeHarness(), ['p1', 'p2', 'p3']);
  tweak(g, (cp) => { cp.boss.nextSwingAt = cp.vt + 100; });
  g.advance(100);
  assert.equal(swingTells(g).length, 1, 'an idle hero at mouth is a valid swing target');
  const target = swingTells(g)[0].targetId;
  const others = ['p1', 'p2', 'p3'].filter((x) => x !== target);
  staggerWith(g, others[0], others[1]);
  assert.equal(swingTells(g).length, 0, 'the stagger dropped the pending swing');
  assert.equal(log(g, 'attack-cancelled').some((e) => e.kind === 'pharaoh-swing' && e.reason === 'pharaoh-staggered'), true);
  assert.equal(g.h.getDirectorSnapshot().director.boss.nextSwingAt, null, 'no swing is armed while staggered');
  const hs = burnAll(g);
  holdFor(g, hs, 2999);
  for (const id of ['p1', 'p2', 'p3']) assert.equal(g.snap(id).you.hp, 100, 'nobody is hit during the burn window');
  g.advance(1);
  g.cmd('p1', 'holdAck', { channelId: hs[0].channelId });
  g.advance(9001); // the stagger ends at 12000; no swing before then
  assert.equal(g.snap().haunt.boss.staggered, false);
  assert.equal(g.snap().haunt.burn.burners.length, 0, 'recovery cancels the burn holds');
  const next = g.h.getDirectorSnapshot().director.boss.nextSwingAt;
  assert.equal(next >= g.h.getNow() + P.SWING_BASE_MS && next <= g.h.getNow() + P.SWING_BASE_MS + P.SWING_JITTER_MS, true);
});

test('mummy attacks are NOT shielded: a burner is hit and interrupted; a teammate killing the mummy during its tell drops the attack', () => {
  const g = readyForBurn(makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] }), ['p1', 'p2', 'p3']);
  staggerWith(g, 'p1', 'p2');
  g.walkTo('p4', 'spine');
  tweak(g, (cp) => {
    cp.enemies.push({ id: 'mummy-050', serial: 50, kind: 'mummy', wave: 3, nodeId: 'spine', hp: 20, maxHp: 20, damage: 10, dead: false, nextMoveAt: cp.vt + FAR, nextAttackAt: cp.vt + 100 });
  });
  const hs = burnAll(g);
  g.advance(100);
  const tell = g.snap().haunt.tells.find((t) => t.sourceId === 'mummy-050');
  assert.notEqual(tell, undefined, 'a holder (or the idle p4) was selected by the mummy');
  giveTorch(g, 'p4', 60000);
  const r = g.cmd('p4', 'strike', { targetId: 'mummy-050' });
  assert.deepEqual([r.ok, r.dead, r.fire], [true, true, true], 'fire kills a mummy in one hit');
  assert.equal(g.snap().haunt.tells.some((t) => t.sourceId === 'mummy-050'), false, 'the attack is dropped (enemy-dead)');
  g.advance(1000);
  assert.equal(g.snap().haunt.burn.burners.length, 3, 'nobody was hit: the overlap survived');
  assert.ok(hs);
});

test('mummy attacks are NOT shielded (burners are the only targets in reach): the tell locks on a burner, lands, damages and interrupts the hold', () => {
  const g = readyForBurn(makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] }), ['p1', 'p2', 'p3']);
  staggerWith(g, 'p1', 'p2');
  tweak(g, (cp) => { cp.enemies.push({ id: 'mummy-050', serial: 50, kind: 'mummy', wave: 3, nodeId: 'spine', hp: 20, maxHp: 20, damage: 10, dead: false, nextMoveAt: cp.vt + FAR, nextAttackAt: cp.vt + 100 }); });
  const hs = burnAll(g);
  g.advance(100);
  const tell = g.snap().haunt.tells.find((t) => t.sourceId === 'mummy-050');
  assert.notEqual(tell, undefined, 'p4 waits at hall; only burners are within one hop of the mummy');
  assert.equal(['p1', 'p2', 'p3'].includes(tell.targetId), true);
  g.cmd(tell.targetId, 'holdAck', { channelId: hs.find((h) => h.pid === tell.targetId).channelId });
  g.advance(1000);
  assert.equal(g.snap(tell.targetId).you.hp, 90, 'the burner took the hit');
  assert.equal(g.snap().haunt.burn.burners.includes(tell.targetId), false, 'and its hold was interrupted');
});

test('tracking blip: a 2 ms tracking drop ON the swing beat does not skip the swing (locked on the last known node); the hit still lands', () => {
  const g = toR3Live(makeHarness());
  clearMummies(g);
  g.walkTo('p1', 'spine');
  for (let k = 0; k < 3; k += 1) {
    tweak(g, (cp) => { cp.players.find((p) => p.id === 'p1').hp = 100; cp.attacks = []; cp.boss.nextSwingAt = cp.vt + 8000; });
    g.advance(7999);
    assert.equal(g.cmd('p1', 'trackingState', { state: 'lost' }).ok, true);
    g.advance(1);
    const tell = swingTells(g)[0];
    assert.notEqual(tell, undefined, `blip ${k}: the swing was skipped`);
    assert.equal(tell.targetId, 'p1');
    assert.equal(tell.nodeId, 'spine');
    g.advance(1);
    assert.equal(g.cmd('p1', 'trackingState', { state: 'tracking' }).ok, true);
    g.advance(1499);
    assert.equal(g.snap('p1').you.hp, 80, `blip ${k}: the swing lands once tracking is back`);
  }
});

test('tracking blip: a mummy attack beat is not skipped either, but a hero lost for 2500 ms is untargetable', () => {
  const g = makeHarness();
  g.cmd('p1', 'begin');
  g.cmd('p1', 'start');
  g.walkTo('p1', 'corner-b');
  tweak(g, (cp) => { cp.enemies.forEach((e, i) => { e.nodeId = 'corner-b'; e.nextMoveAt = cp.vt + FAR; e.nextAttackAt = cp.vt + (i === 0 ? 3000 : FAR); }); });
  g.advance(2999);
  g.cmd('p1', 'trackingState', { state: 'lost' });
  g.advance(1);
  assert.equal(g.snap().haunt.tells.some((t) => t.sourceId === 'mummy-001' && t.targetId === 'p1'), true, 'blip on the beat: still targeted');
  g.cmd('p1', 'trackingState', { state: 'tracking' });
  g.advance(1000);
  assert.equal(g.snap('p1').you.hp, 90);
  tweak(g, (cp) => { cp.enemies.forEach((e, i) => { e.nextAttackAt = cp.vt + (i === 0 ? 3000 : FAR); }); });
  g.cmd('p1', 'trackingState', { state: 'lost' });
  g.advance(3000);
  assert.equal(g.snap('p1').you.trackingImmune, true);
  assert.equal(g.snap().haunt.tells.length, 0, 'an immune hero is not selected');
  assert.equal(g.snap('p1').you.hp, 90);
});

test('roles still need tracking: a tracking-lost seat cannot burn or light (the envelope refuses it)', () => {
  const g = readyForBurn(makeHarness(), ['p1', 'p2', 'p3']);
  staggerWith(g, 'p1', 'p2');
  g.cmd('p3', 'trackingState', { state: 'lost' });
  assert.equal(g.cmd('p3', 'beginBurn').error.code, 'TRACKING_LOST');
});

// ----------------------------------------------------------------------------------------------- 7. mummies
test('mummy: 20 HP, 10 damage, first attack check at spawn + ENEMY_ATTACK_FIRST_MS + a public-serial stagger, tell 1000 ms, one hop every ENEMY_MOVE_MS', () => {
  const g = makeHarness();
  g.cmd('p1', 'begin');
  g.cmd('p1', 'start');
  g.walkTo('p1', 'corner-a');
  tweak(g, (cp) => { cp.enemies.forEach((e, i) => { e.nodeId = 'corner-a'; e.nextMoveAt = cp.vt + FAR; if (i > 0) e.nextAttackAt = cp.vt + FAR; }); });
  const t0 = g.h.getNow();
  const first = g.h.checkpoint().enemies[0].nextAttackAt - t0;
  assert.equal(first, P.ENEMY_ATTACK_FIRST_MS, 'serial 1 is stagger slot 0');
  g.advance(first - 1);
  assert.equal(g.snap().haunt.tells.length, 0);
  g.advance(1);
  assert.deepEqual(g.snap().haunt.tells.map((t) => [t.kind, t.targetId, t.hitInMs]), [['mummy-strike', 'p1', 1000]]);
  g.advance(1000);
  assert.equal(g.snap('p1').you.hp, 90);
  const en = g.snap().haunt.enemies[0];
  assert.deepEqual([en.health, en.maxHealth], [20, 20]);
});

test('Wave 14 stagger: each mummy attack beat is phase-shifted by its PUBLIC spawn serial (900 ms slots)', () => {
  const g = toR3Live(makeHarness({ players: ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'] }));
  const cp = g.h.checkpoint();
  const beats = cp.enemies.map((e) => e.nextAttackAt - cp.vt);
  assert.deepEqual(beats.slice().sort((x, y) => x - y), [0, 1, 2, 3, 4, 5].map((k) => P.ENEMY_ATTACK_FIRST_MS + 900 * k), 'six different first beats');
  assert.equal(new Set(beats).size, 6);
  assert.equal(beats.includes(P.SWING_BASE_MS), false);
});

test('R3 refill: back up to N live every 30000 ms, never banks missed waves, skipped on an unsettled roster', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] }));
  tweak(g, (cp) => { cp.round.refillAt = cp.vt + 1000; });
  assert.equal(aliveEnemies(g).length, 4);
  const [a, b] = aliveEnemies(g);
  const s0 = g.snap().haunt.spawnSerial;
  clearMummies(g);
  g.advance(1000);
  assert.equal(aliveEnemies(g).length, 4, 'refilled up to N');
  assert.equal(g.snap().haunt.spawnSerial, s0 + 4);
  assert.ok(a && b);
  tweak(g, (cp) => { cp.enemies.find((e) => !e.dead).dead = true; cp.round.refillAt = cp.vt + 1000; });
  g.advance(1000);
  assert.equal(aliveEnemies(g).length, 4, 'only the missing one came');
  unsettled(g, 'p4');
  tweak(g, (cp) => { cp.enemies.forEach((e) => { e.dead = true; }); cp.round.refillAt = cp.vt + 500; });
  g.advance(500);
  assert.equal(aliveEnemies(g).length, 0, 'unsettled roster: no new spawn, and the missed wave is not banked');
});

test('sidestep: NO_CHARGE, SIDESTEP_TOO_EARLY, success in the last 500 ms; a holder cannot sidestep', () => {
  const g = toR3Live(makeHarness());
  clearMummies(g);
  assert.equal(g.cmd('p1', 'sidestep').error.code, 'NO_CHARGE');
  g.walkTo('p1', 'spine');
  tweak(g, (cp) => { cp.boss.nextSwingAt = cp.vt + 100; });
  g.advance(100);
  assert.equal(g.cmd('p1', 'sidestep').error.code, 'SIDESTEP_TOO_EARLY');
  g.advance(1000);
  const r = g.cmd('p1', 'sidestep');
  assert.deepEqual([r.ok, r.dodged], [true, 1]);
  g.advance(600);
  assert.equal(g.snap('p1').you.hp, 100);
  assert.equal(log(g, 'attack-resolved').some((e) => e.outcome === 'dodged'), true);
});

test('revive: kit-busy 3000 ms, 50 HP / 0 Sanity; contention concurrent revivers; cancelRevive; a move cancels it', () => {
  const g = toR3(makeHarness());
  tweak(g, (cp) => { cp.players.find((p) => p.id === 'p2').downed = true; cp.players.find((p) => p.id === 'p2').hp = 0; });
  g.walkTo('p1', 'hall');
  assert.equal(g.cmd('p1', 'revive', { targetId: 'p3' }).error.code, 'NOT_DOWNED');
  assert.equal(g.cmd('p1', 'revive', { targetId: 'p2' }).ok, true);
  assert.equal(g.cmd('p3', 'revive', { targetId: 'p2' }).ok, true); // revives are concurrent: a second reviver may join
  assert.equal(g.cmd('p3', 'cancelRevive').ok, true);
  assert.equal(g.cmd('p1', 'revive', { targetId: 'p2' }).error.code, 'ALREADY_CHANNELLING');
  g.advance(2999);
  assert.equal(g.snap().players.find((p) => p.id === 'p2').downed, true);
  g.advance(1);
  assert.deepEqual([g.snap('p2').you.hp, g.snap('p2').you.sanity, g.snap().players.find((p) => p.id === 'p2').downed], [50, 0, false]);
  tweak(g, (cp) => { cp.players.find((p) => p.id === 'p2').downed = true; });
  g.cmd('p1', 'revive', { targetId: 'p2' });
  assert.equal(g.cmd('p1', 'cancelRevive').ok, true);
  assert.equal(g.cmd('p1', 'cancelRevive').error.code, 'NO_ACTIVE_REVIVE');
  g.cmd('p1', 'revive', { targetId: 'p2' });
  g.walkTo('p1', 'corner-b');
  assert.equal(g.cmd('p1', 'cancelRevive').error.code, 'NO_ACTIVE_REVIVE');
});

// ----------------------------------------------------------------------------------------------- 8. hold protocol
test('lease: 1499 ms ack keeps the hold, 1500 ms without an ack lapses it; begin/move/strike never extend it', () => {
  const g = readyForBurn(makeHarness(), ['p1', 'p2', 'p3']);
  staggerWith(g, 'p1', 'p2');
  const a = begun(g, 'p1', 'beginBurn');
  g.advance(1499);
  assert.equal(g.cmd('p1', 'holdAck', { channelId: a.channelId }).ok, true);
  g.advance(1499);
  assert.notEqual(g.snap('p1').you.hold, null);
  g.advance(1);
  assert.equal(g.snap('p1').you.hold, null, 'lapsed at exactly lease');
  const b = begun(g, 'p2', 'beginBurn');
  g.advance(1000);
  g.cmd('p2', 'strike', { targetId: 'mummy-001' });
  g.cmd('p2', 'beginBurn');
  g.advance(500);
  assert.equal(g.snap('p2').you.hold, null, 'other commands never renewed it');
  assert.equal(g.cmd('p2', 'holdAck', { channelId: b.channelId }).error.code, 'NO_ACTIVE_HOLD');
});

test('stale generation and stale channel: holdAck/cancel/finish for an older hold never affect its replacement', () => {
  const g = toR3(makeHarness());
  const t = fetchTorch(g, 'p1');
  g.walkTo('p1', 'hall');
  const old = begun(g, 'p1', 'beginLight', { itemId: t });
  g.cmd('p1', 'cancel', { channelId: old.channelId });
  const fresh = begun(g, 'p1', 'beginLight', { itemId: t });
  assert.equal(g.cmd('p1', 'holdAck', { channelId: old.channelId }).error.code, 'STALE_CHANNEL');
  assert.equal(g.cmd('p1', 'cancel', { channelId: old.channelId }).error.code, 'STALE_CHANNEL');
  assert.equal(g.cmd('p1', 'finishLight', { channelId: old.channelId }).error.code, 'STALE_CHANNEL');
  assert.equal(g.snap('p1').you.hold.id, fresh.channelId);
  assert.equal(g.cmd('p1', 'holdAck', {}).error.code, 'INVALID_COMMAND', 'channelId is required while holding');
  assert.equal(g.cmd('p1', 'cancel', {}).error.code, 'INVALID_COMMAND');
  assert.equal(g.h.dispatch('p1', { type: 'move', commandId: 'old-gen', stopGeneration: 7, toNodeId: 'hall-fork' }, g.getNow()).error.code, 'STALE_GENERATION');
});

test('command replay: the same commandId returns replayed and applies once (a replayed beginLight does not restart or extend)', () => {
  const g = toR3(makeHarness());
  const t = fetchTorch(g, 'p1');
  g.walkTo('p1', 'hall');
  const c = { type: 'beginLight', commandId: 'dup-1', stopGeneration: 0, itemId: t };
  const r1 = g.h.dispatch('p1', c, g.getNow());
  g.advance(1000);
  const r2 = g.h.dispatch('p1', c, g.getNow());
  assert.equal(r2.replayed, true);
  assert.deepEqual([r2.channelId, r2.leaseExpiresAt], [r1.channelId, r1.leaseExpiresAt]);
  assert.equal(r1.commandId, 'dup-1');
  assert.equal(g.snap('p1').you.hold.id, r1.channelId);
});

// ----------------------------------------------------------------------------------------------- 9. losses
test('PARTY_WIPED when every seat is down', () => {
  const g = toR3(makeHarness());
  tweak(g, (cp) => { for (const p of cp.players) { p.downed = true; p.hp = 0; } });
  g.advance(1);
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.equal(g.snap().haunt.boss.outcome, 'PARTY_WIPED');
});

test('INSUFFICIENT_ROSTER: retained seats below three fail, and a party is never converted to solo or duo', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] }));
  g.h.setConnected('p4', false, g.getNow());
  g.advance(60000);
  assert.equal(g.h.getPhase(), 'R3', 'past grace but a 4th seat is not yet expired: roster verdicts wait for the batch');
  const r = g.h.expireSeats(['p4'], g.getNow());
  assert.equal(r.expired, true);
  assert.equal(g.h.getPhase(), 'R3', 'three retained seats is still a party');
  g.h.setConnected('p3', false, g.getNow());
  g.advance(60000);
  g.h.expireSeats(['p3'], g.getNow());
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.equal(g.snap().haunt.boss.outcome, 'INSUFFICIENT_ROSTER');
  assert.equal(g.snap().haunt.soloHard, false);
});

test('a fourth player can expire without failing a party of three; the three keep the win path', () => {
  const g = readyForBurn(makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] }), ['p1', 'p2', 'p3']);
  g.h.setConnected('p4', false, g.getNow());
  g.advance(60000);
  g.h.expireSeats(['p4'], g.getNow());
  assert.equal(g.h.getPhase(), 'R3');
  tweak(g, (cp) => { cp.items.forEach((i) => { if (i.carriedBy) i.litUntil = cp.vt + 60000; }); });
  staggerWith(g, 'p1', 'p2');
  const hs = burnAll(g);
  holdFor(g, hs, 3000);
  assert.equal(g.cmd('p1', 'finishBurn', { channelId: hs[0].channelId }).ok, true);
});

test('kit judgeUnsettled: the deadline and the third recovery are judged while a seat is past grace but not expired', () => {
  const a = toR3(makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] }));
  unsettled(a, 'p4');
  tweak(a, (cp) => { cp.round.deadlineAt = cp.vt + 1000; });
  a.advance(1000);
  assert.equal(a.h.getPhase(), 'FAILED');
  assert.equal(a.snap().haunt.boss.outcome, 'ROUND_TIME_UP');
  const b = readyForBurn(makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] }), ['p1', 'p2', 'p3']);
  unsettled(b, 'p4');
  tweak(b, (cp) => { cp.boss.recoveries = 2; cp.items.forEach((i) => { if (i.carriedBy) i.litUntil = cp.vt + 60000; }); });
  staggerWith(b, 'p1', 'p2');
  b.advance(12000);
  assert.equal(b.h.getPhase(), 'FAILED');
  assert.equal(b.snap().haunt.boss.outcome, 'PHARAOH_RECOVERED_X3', 'judged without waiting for the expiry batch');
  const c = toR3(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  unsettled(c, 'p3');
  tweak(c, (cp) => { cp.round.deadlineAt = cp.vt + 1000; });
  c.advance(1000);
  assert.equal(c.snap().haunt.boss.outcome, 'ROUND_TIME_UP', 'even when the roster loss itself must wait for the batch');
});

test('timeout beats a same-time finish: D-1 wins, D loses ROUND_TIME_UP', () => {
  const mk = () => {
    const g = readyForBurn(makeHarness(), ['p1', 'p2', 'p3']);
    staggerWith(g, 'p1', 'p2');
    const hs = burnAll(g);
    holdFor(g, hs, 3000);
    return [g, hs];
  };
  const [a, ha] = mk();
  tweak(a, (cp) => { cp.round.deadlineAt = cp.vt + 1; });
  assert.equal(a.cmd('p1', 'finishBurn', { channelId: ha[0].channelId }).ok, true, 'D-1');
  const [b, hb] = mk();
  tweak(b, (cp) => { cp.round.deadlineAt = cp.vt + 1; cp.items.forEach((i) => { if (i.litUntil) i.litUntil = cp.vt + 60000; }); for (const c of cp.holds) c.leaseExpiresAt = cp.vt + 60000; });
  b.advance(1);
  assert.equal(b.h.getPhase(), 'FAILED');
  assert.equal(b.snap().haunt.boss.outcome, 'ROUND_TIME_UP');
  assert.equal(b.cmd('p1', 'finishBurn', { channelId: hb[0].channelId }).ok, false);
});

test('the deadline is never extended by a roster change or a stop', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] }));
  const left = g.snap().haunt.roundRemainingMs;
  g.h.setConnected('p4', false, g.getNow());
  g.advance(1000);
  g.cmd('p1', 'allStop');
  g.advance(5000);
  g.cmd('p1', 'resume');
  assert.equal(g.snap().haunt.roundRemainingMs, left - 1000, 'a stop freezes the clock, nothing adds to it');
});

// ----------------------------------------------------------------------------------------------- 10. kit invariants through the engine
test('ALL-STOP: idempotent, cancels holds, keeps a swing tell and re-telegraphs it for a FULL 1500 ms with the same id', () => {
  const g = toR3Live(makeHarness());
  clearMummies(g);
  g.walkTo('p1', 'spine');
  tweak(g, (cp) => { cp.boss.nextSwingAt = cp.vt + 100; });
  g.advance(100);
  g.advance(1000);
  const before = swingTells(g)[0];
  assert.equal(before.hitInMs, 500);
  const a = g.cmd('p2', 'allStop');
  const b = g.cmd('p3', 'allStop');
  assert.deepEqual([a.ok, b.ok, b.alreadyStopped], [true, true, true]);
  assert.equal(g.h.getStopGeneration(), 1);
  g.advance(60000);
  assert.equal(g.snap('p1').you.hp, 100, 'frozen');
  assert.equal(g.h.dispatch('p1', { type: 'resume', commandId: 'r0', stopGeneration: 0 }, g.getNow()).error.code, 'STALE_GENERATION');
  assert.equal(g.h.dispatch('p1', { type: 'resume', commandId: 'r1', stopGeneration: 1 }, g.getNow()).ok, true);
  const after = swingTells(g)[0];
  assert.deepEqual([after.id, after.targetId, after.hitInMs], [before.id, 'p1', 1500]);
  assert.equal(swingTells(g).length, 1, 'never duplicated');
});

test('ALL-STOP cancels a live burn hold; the stale holdAck is refused', () => {
  const g = readyForBurn(makeHarness(), ['p1', 'p2', 'p3']);
  staggerWith(g, 'p1', 'p2');
  const hs = burnAll(g);
  g.cmd('p3', 'allStop');
  assert.equal(g.snap().haunt.burn.burners.length, 0);
  assert.equal(g.cmd('p1', 'holdAck', { channelId: hs[0].channelId }).error.code, 'STOPPED');
});

test('post-terminal: allStop answers HAUNT_OVER; commands after a win or loss do nothing', () => {
  const g = toR3(makeHarness());
  g.advance(300000);
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.equal(g.cmd('p1', 'allStop').error.code, 'HAUNT_OVER');
  const frozen = hash(g.snap(null));
  assert.equal(g.cmd('p1', 'move', { toNodeId: 'hall' }).ok, false);
  assert.equal(g.cmd('p1', 'strike', { targetId: 'pharaoh' }).ok, false);
  assert.equal(g.cmd('p1', 'beginBurn').ok, false);
  assert.equal(hash(g.snap(null)), frozen, 'nothing changed');
});

test('host pause freezes everything: no clock, no tell, no spawn, no lease lapse; a frozen valid hold survives the thaw', () => {
  const g = readyForBurn(makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] }), ['p2', 'p3', 'p4']);
  staggerWith(g, 'p2', 'p3');
  const hs = burnAll(g, ['p2', 'p3', 'p4']);
  g.advance(500);
  for (const x of hs) g.cmd(x.pid, 'holdAck', { channelId: x.channelId });
  g.h.setConnected('p1', false, g.getNow());
  assert.equal(g.h.isHostPaused(), true);
  const vt = g.h.getNow();
  g.advance(120000);
  assert.equal(g.h.getNow(), vt, 'virtual time is frozen');
  assert.equal(g.snap('p2').you.hold.id, hs[0].channelId);
  g.h.setConnected('p1', true, g.getNow());
  assert.equal(g.h.isHostPaused(), false);
  assert.equal(g.snap().haunt.burn.burners.length, 3);
  holdFor(g, hs, 2500);
  assert.equal(g.cmd('p2', 'finishBurn', { channelId: hs[0].channelId }).ok, true, 'the frozen overlap resumes where it stopped');
});

test('host expiry promotes once; a promoted host inherits no private data (public views are the same)', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] }));
  g.h.setConnected('p1', false, g.getNow());
  const before = hash(g.snap(null));
  g.advance(60000);
  g.h.setConnected('p1', false, g.getNow());
  const r = g.h.expireSeats(['p1'], g.getNow());
  assert.equal(r.promotedHost, 'p2');
  assert.equal(g.h.getHost(), 'p2');
  assert.notEqual(before, undefined);
  assert.equal(JSON.stringify(g.snap('p2')).includes('nextSwingAt'), false);
});

test('batch expiry is order and duplicate independent', () => {
  const mk = () => toR3(makeHarness({ players: ['p1', 'p2', 'p3', 'p4', 'p5'] }));
  const out = [['p4', 'p5'], ['p5', 'p4', 'p4']].map((ids) => {
    const g = mk();
    for (const id of ['p4', 'p5']) g.h.setConnected(id, false, g.getNow());
    g.advance(60000);
    g.h.expireSeats(ids, g.getNow());
    return hash([g.h.checkpoint(), g.h.getLog()]);
  });
  assert.equal(out[0], out[1]);
});

test('a PREP seat expiry rebuilds the lobby with a fresh nonce, a cleared replay cache and the connected seats', () => {
  const g = makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] });
  g.cmd('p1', 'begin');
  g.h.setConnected('p4', false, g.getNow());
  g.advance(60000);
  const r = g.h.expireSeats(['p4'], g.getNow());
  assert.equal(r.lobbyReset, true);
  assert.equal(g.h.getPhase(), 'LOBBY');
  assert.equal(g.snap().players.length, 3);
  assert.equal(g.snap().haunt.floorTorches.length, 0, 'the staged torches are gone until the next begin');
  assert.equal(g.cmd('p1', 'begin').ok, true);
  assert.equal(items(g).length, 4, 'N + 1 for the rebuilt party of three');
});

test('disconnect cancels the seat\'s hold at once; reconnect never auto re-holds; the torches of an expired seat go back on the floor', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] }));
  const t = fetchTorch(g, 'p4');
  g.walkTo('p4', 'hall');
  begun(g, 'p4', 'beginLight', { itemId: t });
  g.h.setConnected('p4', false, g.getNow());
  assert.equal(g.snap().haunt.lighters.length, 0);
  g.h.setConnected('p4', true, g.getNow());
  assert.equal(g.snap('p4').you.hold, null);
  g.h.setConnected('p4', false, g.getNow());
  g.advance(60000);
  g.h.expireSeats(['p4'], g.getNow());
  const it = items(g).find((i) => i.id === t);
  assert.deepEqual([it.state, it.nodeId, it.carriedBy], ['STAGED', 'hall', null]);
});

test('terminal states carry no armed swing / refill timer, on a win and on a loss', () => {
  const win = readyForBurn(makeHarness(), ['p1', 'p2', 'p3']);
  staggerWith(win, 'p1', 'p2');
  const hs = burnAll(win);
  holdFor(win, hs, 3000);
  win.cmd('p1', 'finishBurn', { channelId: hs[0].channelId });
  const cp = win.h.checkpoint();
  assert.deepEqual([cp.boss.nextSwingAt, cp.round.refillAt, cp.round.deadlineAt], [null, null, null]);
  const lose = toR3Live(makeHarness());
  tweak(lose, (cp2) => { cp2.round.deadlineAt = cp2.vt + 10; });
  lose.advance(10);
  const cp2 = lose.h.checkpoint();
  assert.deepEqual([cp2.boss.nextSwingAt, cp2.round.refillAt], [null, null]);
  const before = lose.h.getLog().length;
  lose.advance(120000);
  assert.equal(lose.h.getLog().length, before, 'nothing fires after the terminal state');
});

test('unknown commands and the API aliases; reportMotion / reportPose are kit telemetry without a handler', () => {
  const g = makeHarness();
  assert.equal(g.cmd('p1', 'summon').error.code, 'UNKNOWN_COMMAND');
  assert.equal(g.cmd('p1', 'reportMotion').error.code, 'UNKNOWN_COMMAND');
  assert.equal(g.h.join, g.h.addPlayer);
  assert.equal(g.h.command, g.h.dispatch);
  assert.equal(g.h.snapshot, g.h.getSnapshot);
  assert.equal(P.createHaunt, P.createPharaohHaunt);
});

// ----------------------------------------------------------------------------------------------- 11. privacy
test('PRIVACY: identical public history + different seed or nonce = byte-identical unauthorized views, logs and errors until a swing tell opens', () => {
  const reach = (engine) => {
    const g = toR3Live(makeHarness({ engine }));
    clearMummies(g);
    g.walkTo('p1', 'spine');
    return g;
  };
  const pairs = [[{ matchNonce: 3 }, { matchNonce: 9 }], [{ seed: 1 }, { seed: 77 }], [{ matchNonce: 5, seed: 5 }, { matchNonce: 6, seed: 6 }]];
  let samples = 0;
  for (const [ea, eb] of pairs) {
    const A = reach(ea);
    const B = reach(eb);
    const sa = A.h.getDirectorSnapshot().director.boss.nextSwingAt;
    const sb = B.h.getDirectorSnapshot().director.boss.nextSwingAt;
    assert.notEqual(sa, sb, 'the secret is really present in the private view and differs');
    assert.equal(A.h.getDirectorSnapshot().director.privateLog.length, B.h.getDirectorSnapshot().director.privateLog.length);
    const limit = Math.min(sa, sb) - A.h.getNow();
    for (let t = 0; t < limit; t += 100) {
      const step = Math.min(100, limit - t - 1);
      if (step > 0) { A.advance(step); B.advance(step); }
      for (const viewer of ['p1', 'p2', 'p3', null]) assert.equal(hash(A.snap(viewer)), hash(B.snap(viewer)), `viewer ${viewer} at +${t}`);
      assert.equal(hash(A.h.getLog()), hash(B.h.getLog()));
      assert.equal(hash(A.h.getRecentLog(12)), hash(B.h.getRecentLog(12)));
      const ea2 = A.cmd('p2', 'finishBurn', { channelId: 'hold-1' });
      const eb2 = B.cmd('p2', 'finishBurn', { channelId: 'hold-1' });
      assert.equal(hash(Object.assign({}, ea2, { commandId: 0 })), hash(Object.assign({}, eb2, { commandId: 0 })));
      samples += 1;
      if (step <= 0) break;
    }
    A.advance(4000);
    B.advance(4000);
    assert.notEqual(hash(A.snap('p1')), hash(B.snap('p1')), 'after the telegraph the authorized disclosure differs');
  }
  assert.equal(samples >= 15, true, 'non-vacuous');
});

test('PRIVACY: other viewers never see meters, channel ids, leases or item ids; the public roster is the allowlist', () => {
  const g = readyForBurn(makeHarness(), ['p1', 'p2', 'p3']);
  staggerWith(g, 'p1', 'p2');
  const hs = burnAll(g);
  const mine = g.snap('p1');
  assert.equal(mine.you.hold.id, hs[0].channelId);
  const mineItems = mine.you.inventory;
  assert.equal(mineItems.length > 0, true);
  for (const viewer of ['p2', 'p3', null]) {
    const text = JSON.stringify(g.snap(viewer));
    assert.equal(text.includes(hs[0].channelId) && viewer === null, false);
    for (const id of mineItems) assert.equal(text.includes(`"${id}"`) && viewer !== 'p1', false, `${viewer} sees ${id}`);
  }
  const row = g.snap('p2').players.find((p) => p.id === 'p1');
  assert.deepEqual(Object.keys(row).sort(), ['burning', 'connected', 'downed', 'id', 'lighting', 'lit', 'name', 'nodeId']);
  assert.equal(g.snap(null).you, null);
  assert.equal(JSON.stringify(g.snap('p2').haunt).includes('"hp":100,"sanity"'), false);
  const text = JSON.stringify([g.h.getLog(), g.h.getRecentLog(50)]);
  assert.equal(/hold-\d|torch-\d|cmd-\d/.test(text), false, 'no channel, item or command ids in the public log');
});

test('the Director view carries the swing schedule and the private log; the public hold-cancelled line has no ids', () => {
  const g = toR3Live(makeHarness());
  const t = fetchTorch(g, 'p2');
  g.walkTo('p2', 'hall');
  begun(g, 'p2', 'beginLight', { itemId: t });
  g.cmd('p2', 'cancel', { channelId: 'hold-1' });
  const d = g.h.getDirectorSnapshot().director;
  assert.equal(Number.isInteger(d.boss.nextSwingAt), true);
  assert.equal(d.privateLog.some((e) => e.type === 'hold-cancelled' && /^hold-\d+$/.test(e.channelId)), true);
  const pub = log(g, 'hold-cancelled').slice(-1)[0];
  assert.deepEqual(Object.keys(pub).sort(), ['kind', 'nodeId', 'phase', 'playerId', 'reason', 't', 'type']);
  assert.equal(JSON.stringify(g.snap('p1')).includes('nextSwingAt'), false);
});

test('errors never echo a secret: command ids go only to the sender, and a replay is stored per sender', () => {
  const g = toR3(makeHarness());
  const r = g.cmd('p2', 'beginBurn');
  assert.equal(r.commandId.startsWith('cmd-'), true);
  assert.equal(JSON.stringify(g.h.getLog()).includes(r.commandId), false);
});

// ----------------------------------------------------------------------------------------------- 12. determinism, checkpoint, restore
function script(g) {
  const out = [];
  const push = (r) => out.push(r.ok ? 1 : r.error.code);
  g.cmd('p1', 'begin'); g.cmd('p1', 'start'); quiet(g);
  push(g.cmd('p2', 'move', { toNodeId: 'hall-fork' }));
  push(g.cmd('p3', 'move', { toNodeId: 'corner-a' }));
  for (let i = 0; i < 12; i += 1) {
    g.advance(777 + i * 31);
    const live = aliveEnemies(g)[0];
    push(g.cmd('p1', 'strike', { targetId: live ? live.id : 'nope' }));
    push(g.cmd('p2', 'move', { toNodeId: i % 2 ? 'hall' : 'spine' }));
  }
  return out;
}

test('determinism: two engines, same seed and nonce, same script -> identical snapshots, logs and checkpoints', () => {
  const [a, b] = [makeHarness(), makeHarness()];
  assert.deepEqual(script(a), script(b));
  assert.equal(hash(a.h.checkpoint()), hash(b.h.checkpoint()));
  assert.equal(hash(a.h.getLog()), hash(b.h.getLog()));
  for (const v of ['p1', 'p2', null]) assert.equal(hash(a.snap(v)), hash(b.snap(v)));
});

test('checkpoint -> restore mid-R3 (live holds, a pending swing tell, lit torches) continues byte-identically', () => {
  const mk = () => {
    const g = readyForBurn(makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] }), ['p1', 'p2', 'p3']);
    staggerWith(g, 'p1', 'p2');
    burnAll(g, ['p1', 'p2']);
    g.walkTo('p4', 'spine');
    return g;
  };
  const a = mk();
  const cp = JSON.parse(JSON.stringify(a.h.checkpoint()));
  const b = P.createPharaohHaunt({ checkpoint: cp, startAt: a.getNow() });
  assert.equal(hash(b.checkpoint()), hash(a.h.checkpoint()));
  for (let i = 0; i < 40; i += 1) {
    a.advance(300);
    b.advanceTo(a.getNow());
    const hold = a.snap('p1').you.hold;
    if (hold) {
      const c = { type: 'holdAck', commandId: `x${i}`, stopGeneration: 0, channelId: hold.id };
      assert.deepEqual(a.h.dispatch('p1', c, a.getNow()), b.dispatch('p1', c, a.getNow()));
    }
  }
  assert.equal(hash(b.checkpoint()), hash(a.h.checkpoint()));
  assert.equal(hash(b.getLog()), hash(a.h.getLog()));
  assert.equal(hash(b.getSnapshot('p1')), hash(a.snap('p1')));
});

test('restore(cp, realNow) rebases the clock: a long outage is not simulated', () => {
  const g = toR3Live(makeHarness());
  const cp = g.h.checkpoint();
  const later = g.getNow() + 3600000;
  const r = P.createPharaohHaunt({}).restore(cp, later);
  assert.equal(r.getNow(), cp.vt);
  r.advanceTo(later + 1000);
  assert.equal(r.getNow(), cp.vt + 1000, 'only the time after the rebase runs');
  assert.equal(r.getPhase(), 'R3');
  const same = P.createPharaohHaunt({}).restore(cp);
  assert.equal(hash(same.checkpoint()), hash(cp));
});

test('a restored lapsed lease can be neither renewed nor finished', () => {
  const g = readyForBurn(makeHarness(), ['p1', 'p2', 'p3']);
  staggerWith(g, 'p1', 'p2');
  const hs = burnAll(g);
  holdFor(g, hs, 3000);
  const cp = g.h.checkpoint();
  for (const c of cp.holds) c.leaseExpiresAt = cp.vt;
  const r = P.createPharaohHaunt({}).restore(cp);
  const x = r.dispatch('p1', { type: 'finishBurn', commandId: 'f', stopGeneration: 0, channelId: hs[0].channelId }, g.getNow());
  assert.equal(x.ok, false);
  assert.equal(r.dispatch('p2', { type: 'holdAck', commandId: 'h', stopGeneration: 0, channelId: hs[1].channelId }, g.getNow()).ok, false);
});

test('a restored checkpoint whose partner left mouth or lost its flame cannot finish the burn', () => {
  const g = readyForBurn(makeHarness(), ['p1', 'p2', 'p3']);
  staggerWith(g, 'p1', 'p2');
  const hs = burnAll(g);
  holdFor(g, hs, 3000);
  for (const mutate of [(cp) => { cp.players.find((p) => p.id === 'p3').nodeId = 'spine'; }, (cp) => { for (const i of cp.items) if (i.carriedBy === 'p3') i.litUntil = cp.vt - 1; }]) {
    const cp = g.h.checkpoint();
    mutate(cp);
    const r = P.createPharaohHaunt({}).restore(cp);
    const x = r.dispatch('p1', { type: 'finishBurn', commandId: 'f', stopGeneration: 0, channelId: hs[0].channelId }, g.getNow());
    assert.equal(x.ok, false);
    assert.equal(x.error.code, 'PARTNERS_NOT_READY');
  }
});

test('the checkpoint is deep-cloned and server-private (carries the schedule); public snapshots never do', () => {
  const g = toR3Live(makeHarness());
  const cp = g.h.checkpoint();
  cp.boss.nextSwingAt = 5;
  assert.notEqual(g.h.checkpoint().boss.nextSwingAt, 5);
  assert.equal(JSON.stringify(cp).includes('matchNonce'), true);
  assert.equal(JSON.stringify(g.snap('p1')).includes('matchNonce'), false);
});

// property: chunked advance == one big advance, with seat expiry and active holds
let readyBase = null;
function r3Base() {
  if (readyBase) return readyBase;
  const g = makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] });
  toR3(g, { quiet: false });
  unshroud(g);
  clearMummies(g);
  readyBurners(g, ['p1', 'p2', 'p3', 'p4']);
  staggerWith(g, 'p1', 'p2', { sends: true }); // the sent mummy joins the chunked-vs-coarse property
  giveTorch(g, 'p3', 20000);
  begun(g, 'p1', 'beginBurn');
  begun(g, 'p2', 'beginBurn');
  readyBase = Object.assign(g.h.checkpoint(), { _at: g.getNow() });
  return readyBase;
}
function lcg(seed) {
  let x = (Math.imul(seed + 1, 2654435761) >>> 0) || 1;
  return (n) => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return Math.floor((x / 4294967296) * n); };
}
function equivRun(seed) {
  const base = JSON.parse(JSON.stringify(r3Base()));
  const rnd = lcg(seed);
  base.opts.matchNonce = seed * 7 + 3;
  base.opts.seed = seed;
  base.boss.fall.endAt = base.vt + 5000 + rnd(9000);
  base.round.refillAt = base.vt + 1000 + rnd(9000);
  base.enemies.push({ id: 'mummy-901', serial: 901, kind: 'mummy', wave: 3, nodeId: 'spine', hp: 20, maxHp: 20, damage: 10, dead: false, nextMoveAt: base.vt + 300 + rnd(3000), nextAttackAt: base.vt + 2000 + rnd(4000) });
  const A = P.createPharaohHaunt({ checkpoint: JSON.parse(JSON.stringify(base)) });
  const B = P.createPharaohHaunt({ checkpoint: JSON.parse(JSON.stringify(base)) });
  const pids = ['p1', 'p2', 'p3', 'p4'];
  const nodes = ['hall', 'hall-fork', 'tribute-door', 'spine', 'corner-a', 'corner-b', 'mouth'];
  let now = base._at;
  let a = now;
  let accepted = 0;
  let expired = false;
  for (let step = 0; step < 45; step += 1) {
    let target = now + 100 + rnd(2900);
    if (step === 30) A.setConnected('p4', false, now) && B.setConnected('p4', false, now);
    if (step === 36) target = now + 61000; // seat expiry with live holds, tells and mummies all in flight
    while (a < target) { a = Math.min(target, a + 1 + rnd(900)); A.advanceTo(a); }
    if (step === 36) {
      const ra = A.expireSeats(['p4'], target);
      const rb = B.expireSeats(['p4'], target);
      assert.deepEqual(ra, rb);
      expired = ra.expired === true;
    }
    const pid = pids[rnd(4)];
    const snap = A.getSnapshot(pid);
    const holdId = snap.you && snap.you.hold ? snap.you.hold.id : 'hold-0';
    const near = snap.you ? snap.you.nearbyItems.concat(snap.you.inventory) : [];
    const t = rnd(22);
    let cmd;
    if (t < 3) cmd = { type: 'move', toNodeId: nodes[rnd(nodes.length)] };
    else if (t < 6) { const ids = snap.haunt.enemies.map((e) => e.id).concat(['pharaoh']); cmd = { type: 'strike', targetId: ids[rnd(ids.length)], weapon: rnd(2) ? 'sword' : 'punch' }; }
    else if (t < 9) cmd = { type: 'beginBurn' };
    else if (t < 12) cmd = { type: 'holdAck', channelId: holdId };
    else if (t === 12) cmd = { type: 'finishBurn', channelId: holdId };
    else if (t === 13) cmd = { type: 'beginLight', itemId: near[0] || 'torch-1' };
    else if (t === 14) cmd = { type: 'finishLight', channelId: holdId };
    else if (t === 15) cmd = { type: 'sidestep' };
    else if (t === 16) cmd = { type: 'revive', targetId: pids[rnd(4)] };
    else if (t === 17) cmd = { type: 'cancel', channelId: holdId };
    else if (t === 18) cmd = { type: rnd(4) === 0 ? 'allStop' : 'resume' };
    else if (t === 19) cmd = { type: rnd(2) ? 'pickupItem' : 'dropItem', itemId: near[0] || 'torch-1' };
    else cmd = { type: 'trackingState', state: ['tracking', 'lost', 'limited'][rnd(3)] };
    const full = Object.assign({ commandId: `e-${seed}-${step}`, stopGeneration: A.getStopGeneration() }, cmd);
    const ra = A.dispatch(pid, full, target);
    const rb = B.dispatch(pid, full, target);
    assert.deepEqual(ra, rb, `seed ${seed} step ${step} ${JSON.stringify(cmd)}`);
    if (ra.ok) accepted += 1;
    if (rnd(14) === 0 && step < 30) { const flag = rnd(2) === 1; A.setConnected('p3', flag, target); B.setConnected('p3', flag, target); }
    now = target;
  }
  A.advanceTo(now + 7000);
  B.advanceTo(now + 7000);
  assert.equal(hash(A.checkpoint()), hash(B.checkpoint()), `seed ${seed}: chunked advance diverged from one big advance`);
  assert.equal(hash(A.getSnapshot('p1')), hash(B.getSnapshot('p1')));
  assert.equal(hash(A.getLog()), hash(B.getLog()));
  return { accepted, expired, phase: A.getPhase() };
}

test(`chunked advance equals one big advance (seeded property test with seat expiry and active holds, ${EQUIV_N} seeds; PHARAOH_EQUIV_N raises it)`, () => {
  let accepted = 0;
  let expiries = 0;
  for (let seed = 0; seed < EQUIV_N; seed += 1) { const r = equivRun(seed); accepted += r.accepted; expiries += r.expired ? 1 : 0; }
  assert.equal(accepted > EQUIV_N * 5, true, 'non-vacuous: the scripts really get commands accepted');
  assert.equal(expiries > EQUIV_N / 2, true, 'non-vacuous: seat expiry really happens in most runs');
});

test('the equivalence base is not vacuous: burn holds, a stagger recovery, swing tells, torch-outs and mummy moves fire inside the window', () => {
  const A = P.createPharaohHaunt({ checkpoint: JSON.parse(JSON.stringify(r3Base())) });
  let t = r3Base()._at;
  for (let i = 0; i < 90; i += 1) {
    t += 700;
    A.advanceTo(t);
    for (const [i2, pid] of ['p1', 'p2'].entries()) {
      const hold = A.getSnapshot(pid).you.hold;
      if (hold) A.dispatch(pid, { type: 'holdAck', commandId: `v-${i}-${i2}`, stopGeneration: 0, channelId: hold.id }, t);
    }
  }
  const seen = new Set(A.getLog().map((e) => e.type));
  for (const type of ['pharaoh-recovered', 'torch-out', 'enemy-moved', 'attack-started']) assert.equal(seen.has(type), true, type);
  assert.equal(A.getLog().some((e) => e.type === 'enemy-spawned' && e.sentBy === 'pharaoh' && e.reason === 'stagger'), true, 'a stagger send fires inside the window');
});

// ----------------------------------------------------------------------------------------------- 12b. r1 fixes (P1-1, P2-1 .. P2-6)
const nextSwingAt = (g) => g.h.getDirectorSnapshot().director.boss.nextSwingAt;
const toSwing = (g) => g.advance(nextSwingAt(g) - g.h.getNow());
const enemyRow = (g, id) => g.h.checkpoint().enemies.find((e) => e.id === id);

// P1-1 -----------------------------------------------------------------------------------------
test('P1-1 TORCH CALIBRATION: 24000 ms by default; opts.torchBurnMs is a per-house knob clamped to 15000..40000; it survives checkpoint, restore and reset', () => {
  assert.equal(P.TORCH_BURN_MS, 24000);
  assert.deepEqual([P.TORCH_BURN_MIN_MS, P.TORCH_BURN_MAX_MS], [15000, 40000]);
  const burn = (engine) => makeHarness({ engine }).snap().haunt.torchBurnMs;
  assert.equal(burn({}), 24000);
  assert.equal(burn({ torchBurnMs: 30000 }), 30000);
  assert.equal(burn({ torchBurnMs: 5000 }), 15000, 'clamped up');
  assert.equal(burn({ torchBurnMs: 99999 }), 40000, 'clamped down');
  assert.equal(burn({ torchBurnMs: 'x' }), 24000, 'not a number: the default');
  assert.equal(burn({ torchBurnMs: -3 }), 24000, 'negative: the default');
  assert.equal(burn({ torchBurnMs: 20000.9 }), 20000, 'floored');
  // the lit time really is the configured one: reply, the flame and the exact out instant
  const g = toR3Live(makeHarness({ engine: { torchBurnMs: 30000 } }));
  quiet(g);
  const id = fetchTorch(g, 'p1');
  g.walkTo('p1', P.BRAZIER_NODE);
  const hd = begun(g, 'p1', 'beginLight', { itemId: id });
  holdFor(g, [hd], P.LIGHT_MS);
  const f = g.cmd('p1', 'finishLight', { channelId: hd.channelId });
  assert.deepEqual([f.ok, f.litForMs], [true, 30000]);
  assert.equal(g.snap('p1').you.torches.find((t) => t.itemId === id).litRemainingMs, 30000);
  const g2 = makeHarness();
  g2.h.restore(g.h.checkpoint());
  assert.equal(g2.snap().haunt.torchBurnMs, 30000, 'restore keeps the calibration');
  g.advance(29999);
  assert.equal(g.snap('p1').players.find((p) => p.id === 'p1').lit, true);
  g.advance(1);
  assert.equal(g.snap('p1').players.find((p) => p.id === 'p1').lit, false);
  g.h.reset({});
  assert.equal(g.snap().haunt.torchBurnMs, 30000, 'reset keeps it too');
});

test('P1-1 WALKABLE: at 24000 ms three hops of 4.5 s still leave the burn window (the old 17500 ms could not)', () => {
  const hop = 4500;
  const left = (burnMs) => burnMs - 3 * hop;
  assert.equal(left(17500) < P.BURN_OVERLAP_MS + 2 * 1500, true, 'the old default is below the burn needs at 4.5 s per hop');
  assert.equal(left(P.TORCH_BURN_MS) >= P.BURN_OVERLAP_MS + 2 * 1500, true, 'the new default leaves overlap + two latencies');
});

// P2-1 (b): sends while staggered -------------------------------------------------------------------
test('P2-1(b) sendsPerStagger = floor((N-3)/2)+1: N=3,4 -> 1, 5,6 -> 2, 7,8 -> 3', () => {
  assert.deepEqual([3, 4, 5, 6, 7, 8].map(P.sendsPerStagger), [1, 1, 2, 2, 3, 3]);
  assert.equal(P.SEND_FIRST_MS, 1000);
  assert.equal(P.SEND_EVERY_MS, 3000);
  assert.equal(P.SEND_FIRST_CHECK_MS, 500);
});

for (const [n, sends] of [[3, 1], [5, 2], [8, 3]]) {
  test(`P2-1(b) a stagger SENDS ${sends} mummy(ies) at spine for N=${n}: one every 3000 ms, 500 ms first check, then 3500 ms beats; sendsLeft is public`, () => {
    const g = readyForBurn(makeHarness({ players: partyOf(n) }), ['p1', 'p2', 'p3']);
    staggerWith(g, 'p1', 'p2', { sends: true });
    const t0 = g.h.getNow();
    assert.equal(g.snap().haunt.boss.sendsLeft, sends);
    const sentLog = () => log(g, 'enemy-spawned').filter((e) => e.sentBy === 'pharaoh');
    assert.equal(sentLog().length, 0);
    for (let k = 1; k <= sends; k += 1) {
      const at = P.SEND_FIRST_MS + (k - 1) * P.SEND_EVERY_MS; // +1000, then every 3000 ms
      g.advance(at - (g.h.getNow() - t0) - 1);
      assert.equal(sentLog().length, k - 1, `no send before ${at} ms`);
      g.advance(1);
      assert.equal(sentLog().length, k);
      const e = sentLog()[k - 1];
      assert.deepEqual([e.nodeId, e.reason, e.t], ['spine', 'stagger', t0 + at]);
      const row = enemyRow(g, e.enemyId);
      assert.deepEqual([row.hp, row.damage, row.nextAttackAt], [20, 10, g.h.getNow() + 500]);
      assert.equal(g.snap().haunt.boss.sendsLeft, sends - k);
    }
    g.advance(3000);
    assert.equal(sentLog().length, sends, 'no more than the allowance');
    // serial ids are run-wide and public; the spawn cycle cursor was never touched
    assert.equal(sentLog().every((e, i, a) => i === 0 || e.enemyId > a[i - 1].enemyId), true);
  });
}

test('P2-1(b) the allowance restarts with each stagger and ends with it: sends stop at the recovery', () => {
  const g = readyForBurn(makeHarness({ players: partyOf(8) }), ['p1', 'p2', 'p3']);
  staggerWith(g, 'p1', 'p2', { sends: true });
  g.advance(P.SEND_FIRST_MS); // one of three sent, then recovery cancels the remaining ones
  tweak(g, (cp) => { cp.boss.fall.endAt = cp.vt + 500; });
  g.advance(500);
  assert.equal(g.snap().haunt.boss.staggered, false);
  assert.equal(g.snap().haunt.boss.sendsLeft, 0);
  g.advance(9000);
  assert.equal(log(g, 'enemy-spawned').filter((e) => e.sentBy === 'pharaoh' && e.reason === 'stagger').length, 1, 'nothing after the recovery');
  // the next stagger has a full allowance again
  tweak(g, (cp) => { cp.boss.nextSwingAt = cp.vt + FAR; });
  clearMummies(g);
  g.advance(1000); // strike cooldown
  staggerWith(g, 'p1', 'p2', { sends: true });
  assert.equal(g.snap().haunt.boss.sendsLeft, 3);
});

test('P2-1(b) HOLD-OFF IS A JOB: at N=3 the seat that does not burn yet kills the sent mummy in its tell, so the other two keep burning and the party wins', () => {
  const g = readyForBurn(makeHarness(), ['p1', 'p2', 'p3']);
  staggerWith(g, 'p1', 'p2', { sends: true });
  const t0 = g.h.getNow();
  g.advance(500);
  const a = begun(g, 'p1', 'beginBurn');
  const b = begun(g, 'p2', 'beginBurn');
  holdAlways(g, [a, b], 500); // t0 + 1000: the mummy appears at spine
  const sent = log(g, 'enemy-spawned').find((e) => e.sentBy === 'pharaoh');
  assert.equal(Boolean(sent), true);
  holdAlways(g, [a, b], 500); // t0 + 1500: its 500 ms first check opens a public tell on a burner
  const tell = g.snap().haunt.tells.find((x) => x.sourceId === sent.enemyId);
  assert.equal(Boolean(tell), true, 'the sent mummy opened a tell');
  assert.equal(tell.hitInMs, 1000);
  const r = g.cmd('p3', 'strike', { targetId: sent.enemyId }); // p3 carries fire: one hit kills
  assert.equal(r.ok && r.dead, true, JSON.stringify(r));
  assert.equal(log(g, 'attack-cancelled').some((e) => e.sourceId === sent.enemyId && e.reason === 'enemy-dead'), true);
  const c = begun(g, 'p3', 'beginBurn');
  holdAlways(g, [a, b, c], 3000);
  const fin = g.cmd('p1', 'finishBurn', { channelId: a.channelId });
  assert.deepEqual([fin.ok, fin.outcome], [true, 'PHARAOH_BURNED']);
  assert.equal(g.h.getNow() - t0 < P.SUPPRESSED_DURATION_MS, true);
});

test('P2-1(b) WITHOUT a hold-off the sent mummy hits a burner at its tell: the hold is cancelled (bearer-damaged) and the overlap restarts', () => {
  const g = readyForBurn(makeHarness(), ['p1', 'p2', 'p3']);
  staggerWith(g, 'p1', 'p2', { sends: true });
  g.advance(500);
  const hs = burnAll(g);
  holdAlways(g, hs, 2500); // +3000: the mummy (spawned at +1000, tell at +1500) landed at +2500
  const dmg = log(g, 'damage').filter((e) => e.source === 'mummy-strike');
  assert.equal(dmg.length, 1);
  assert.equal(log(g, 'hold-cancelled').some((e) => e.kind === P.KIND_BURN && e.reason === 'bearer-damaged'), true);
  assert.equal(g.snap().haunt.burn.burners.length, 2);
  assert.equal(g.snap().haunt.burn.overlapActive, false, 'the overlap is gone until a third burner is back');
});

test('P2-1(b) a delayed send is never banked: an unsettled roster creates no work, and the stagger ends without catching up', () => {
  const g = readyForBurn(makeHarness({ players: partyOf(4) }), ['p1', 'p2', 'p3']);
  staggerWith(g, 'p1', 'p2', { sends: true });
  tweak(g, (cp) => { cp.players.find((p) => p.id === 'p4').connected = false; cp.players.find((p) => p.id === 'p4').goneMs = 61000; });
  g.advance(11000); // inside the stagger, p4 is past grace: no send is created
  assert.equal(log(g, 'enemy-spawned').filter((e) => e.sentBy === 'pharaoh').length, 0);
  assert.equal(g.snap().haunt.boss.sendsLeft, 1, 'the send was delayed, not consumed');
});

test('P2-1 swing cadence scales 3/N: 6000 + 0..3000 at N=3, 2250 + 0..1125 at N=8; the first swing and the re-arm after a recovery use the scaled range', () => {
  assert.deepEqual([P.swingScale(P.SWING_BASE_MS, 3), P.swingScale(P.SWING_JITTER_MS, 3)], [6000, 3000]);
  assert.deepEqual([P.swingScale(P.SWING_BASE_MS, 8), P.swingScale(P.SWING_JITTER_MS, 8)], [2250, 1125]);
  const g = toR3Live(makeHarness({ players: partyOf(8) }));
  const t0 = g.h.getNow();
  const first = nextSwingAt(g) - t0;
  assert.equal(first >= 2250 && first <= 2250 + 1125, true, `first swing ${first}`);
  clearMummies(g);
  tweak(g, (cp) => { cp.round.slain = cp.round.needed; cp.boss.nextSwingAt = cp.vt + FAR; cp.round.refillAt = cp.vt + FAR; });
  readyBurners(g, ['p1', 'p2']);
  staggerWith(g, 'p1', 'p2');
  tweak(g, (cp) => { cp.boss.fall.endAt = cp.vt + 100; });
  g.advance(100);
  const rearm = nextSwingAt(g) - g.h.getNow();
  assert.equal(rearm >= 2250 && rearm <= 2250 + 1125, true, `re-armed after ${rearm}`);
});

// P2-1(c): swing reach + idle send ------------------------------------------------------------
test('P2-1(c) the swing reaches TWO hops: spine, hall-fork, tribute-door and corner-b get a 1500 ms tell and a 20 damage hit; hall and corner-a do not', () => {
  for (const node of ['spine', 'hall-fork', 'tribute-door', 'corner-b']) {
    const g = toR3Live(makeHarness());
    clearMummies(g);
    toHall(g);
    g.walkTo('p1', node);
    toSwing(g);
    const tell = swingTells(g)[0];
    assert.deepEqual([tell.targetId, tell.nodeId, tell.hitInMs], ['p1', node, 1500], node);
    g.advance(1499);
    assert.equal(g.snap('p1').you.hp, 100);
    g.advance(1);
    assert.equal(g.snap('p1').you.hp, 80, `${node}: the hit landed`);
    assert.equal(lastLog(g, 'attack-resolved').outcome, 'hit');
  }
  for (const node of ['hall', 'corner-a']) {
    const g = toR3Live(makeHarness());
    clearMummies(g);
    toHall(g);
    g.walkTo('p1', node);
    toSwing(g);
    assert.equal(swingTells(g).length, 0, `${node} is 3 hops away`);
  }
});

test('P2-1(c) nearest hero first: a seat at spine is chosen over one at hall-fork; a locked seat that moved out of reach is missed', () => {
  const g = toR3Live(makeHarness());
  clearMummies(g);
  toHall(g);
  g.walkTo('p1', 'hall-fork');
  g.walkTo('p2', 'spine');
  toSwing(g);
  assert.equal(swingTells(g)[0].targetId, 'p2');
  g.walkTo('p2', 'hall-fork');
  g.advance(1500);
  assert.equal(g.snap('p2').you.hp, 100);
  assert.equal(lastLog(g, 'attack-resolved').outcome, 'missed');
});

test('P2-1(c) an idle swing sends a mummy; the send is skipped while 2 x N mummies are alive', () => {
  const g = toR3Live(makeHarness());
  clearMummies(g);
  toHall(g);
  tweak(g, (cp) => {
    for (let i = 0; i < 2 * 3; i += 1) cp.enemies.push({ id: `mummy-9${i}`, serial: 90 + i, kind: 'mummy', wave: 3, nodeId: 'corner-a', hp: 20, maxHp: 20, damage: 10, dead: false, nextMoveAt: cp.vt + FAR, nextAttackAt: cp.vt + FAR });
    cp.round.refillAt = cp.vt + FAR;
  });
  toSwing(g);
  assert.equal(log(g, 'enemy-spawned').filter((e) => e.sentBy === 'pharaoh').length, 0, 'cap reached: no send');
  tweak(g, (cp) => { cp.enemies.find((e) => e.id === 'mummy-90').dead = true; cp.round.refillAt = cp.vt + FAR; });
  toSwing(g);
  assert.equal(log(g, 'enemy-spawned').filter((e) => e.sentBy === 'pharaoh').length, 1, 'one below the cap: the idle swing sends');
});

test('P2-1(c) an idle swing is not a stagger send: it sends nothing while the roster is unsettled, and the structural shield still holds (no swing during a burn)', () => {
  const g = readyForBurn(makeHarness({ players: partyOf(4) }), ['p1', 'p2', 'p3']);
  unsettled(g, 'p4');
  const before = log(g, 'enemy-spawned').length;
  tweak(g, (cp) => { cp.boss.nextSwingAt = cp.vt + 10; });
  g.advance(10);
  assert.equal(log(g, 'enemy-spawned').length, before, 'canScheduleActions gates the send');
});

// P2-2 ------------------------------------------------------------------------------------------
function thirdRecoveryWhilePastGrace(n) {
  const g = toR3(makeHarness({ players: partyOf(n) }));
  tweak(g, (cp) => { cp.round.slain = cp.round.needed; cp.boss.recoveries = 2; cp.boss.nextSwingAt = cp.vt + FAR; cp.enemies.forEach((e) => { e.dead = true; e.hp = 0; }); });
  g.walkTo('p1', 'spine');
  g.walkTo('p2', 'spine');
  const last = `p${n}`;
  g.h.setConnected(last, false, g.getNow());
  g.advance(60000); // the last seat is past grace but NOT expired
  for (let i = 0; i < 3; i += 1) { g.cmd('p1', 'strike', { targetId: 'pharaoh' }); g.cmd('p2', 'strike', { targetId: 'pharaoh' }); g.advance(1000); }
  assert.equal(g.snap().haunt.boss.staggered, true);
  muteSends(g);
  g.advance(13000);
  return { g, last };
}

test('P2-2 judgeUnsettled (N=4): the third recovery is judged AT ONCE while one seat is past grace and a third seat keeps the roster at three', () => {
  const { g } = thirdRecoveryWhilePastGrace(4);
  assert.deepEqual([g.h.getPhase(), g.snap().haunt.boss.outcome], ['FAILED', 'PHARAOH_RECOVERED_X3']);
});

test('P2-2 judgeUnsettled (N=3): the verdict is DEFERRED while the pending expiry could produce INSUFFICIENT_ROSTER; the displayed recoveries clamp at 3; reconnect then judges RECOVERED_X3', () => {
  const { g, last } = thirdRecoveryWhilePastGrace(3);
  const b = g.snap().haunt.boss;
  assert.deepEqual([g.h.getPhase(), b.outcome, b.recoveries], ['R3', null, 3], 'deferred, not judged');
  // a further stagger and recovery while deferred: the shown number never passes 3
  g.advance(1000);
  for (let i = 0; i < 3; i += 1) { g.cmd('p1', 'strike', { targetId: 'pharaoh' }); g.cmd('p2', 'strike', { targetId: 'pharaoh' }); g.advance(1000); }
  assert.equal(g.snap().haunt.boss.staggered, true);
  muteSends(g);
  g.advance(13000);
  assert.equal(g.h.checkpoint().boss.recoveries, 4, 'the internal counter went on');
  assert.equal(g.snap().haunt.boss.recoveries, 3, 'the displayed counter is clamped');
  assert.equal(lastLog(g, 'pharaoh-recovered').recoveries, 3, 'and so is the public log line');
  assert.equal(g.h.getPhase(), 'R3');
  g.h.setConnected(last, true, g.getNow());
  g.advance(1);
  assert.deepEqual([g.h.getPhase(), g.snap().haunt.boss.outcome], ['FAILED', 'PHARAOH_RECOVERED_X3']);
});

test('P2-2 judgeUnsettled (N=3): the expiry of the past-grace seat wins the precedence with INSUFFICIENT_ROSTER, not RECOVERED_X3', () => {
  const { g, last } = thirdRecoveryWhilePastGrace(3);
  assert.equal(g.h.getPhase(), 'R3');
  g.h.expireSeat(last, g.getNow());
  assert.deepEqual([g.h.getPhase(), g.snap().haunt.boss.outcome], ['FAILED', 'INSUFFICIENT_ROSTER']);
});

// P2-3 ------------------------------------------------------------------------------------------
function openSwingOn(g, pid) {
  clearMummies(g);
  g.walkTo(pid, 'spine');
  toSwing(g);
  assert.equal(swingTells(g)[0].targetId, pid);
}

test('P2-3 a disconnect no longer cancels an open tell: reconnecting before the hit leaves it live and it lands on the locked node', () => {
  const g = toR3Live(makeHarness());
  openSwingOn(g, 'p2');
  g.advance(500);
  g.h.setConnected('p2', false, g.getNow());
  g.advance(10);
  g.h.setConnected('p2', true, g.getNow());
  assert.equal(swingTells(g).length, 1, 'the tell stayed open');
  g.advance(1500);
  assert.equal(g.snap('p2').you.hp, 80, 'the blip is not a dodge');
  assert.equal(lastLog(g, 'attack-resolved').outcome, 'hit');
  assert.equal(log(g, 'attack-cancelled').some((e) => e.reason === 'target-disconnected'), false);
});

test('P2-3 a seat that is still disconnected at hitAt is simply missed (no damage, not cancelled); its public tell stays visible meanwhile', () => {
  const g = toR3Live(makeHarness());
  openSwingOn(g, 'p2');
  g.h.setConnected('p2', false, g.getNow());
  g.advance(1000);
  assert.equal(swingTells(g).length, 1);
  g.advance(500);
  assert.equal(lastLog(g, 'attack-resolved').outcome, 'missed');
  assert.equal(log(g, 'attack-cancelled').some((e) => e.reason === 'target-disconnected'), false);
  g.h.setConnected('p2', true, g.getNow());
  assert.equal(g.snap('p2').you.hp, 100);
});

test('P2-3 the same rule holds for a mummy tell; an EXPIRED seat still drops its tells', () => {
  const g = toR3Live(makeHarness());
  clearMummies(g);
  toHall(g);
  g.walkTo('p2', 'spine');
  tweak(g, (cp) => { cp.boss.nextSwingAt = cp.vt + FAR; cp.round.refillAt = cp.vt + FAR; cp.enemies.push({ id: 'mummy-070', serial: 70, kind: 'mummy', wave: 3, nodeId: 'spine', hp: 20, maxHp: 20, damage: 10, dead: false, nextMoveAt: cp.vt + FAR, nextAttackAt: cp.vt + 100 }); });
  g.advance(100);
  assert.equal(g.snap().haunt.tells.some((t) => t.sourceId === 'mummy-070' && t.targetId === 'p2'), true);
  g.h.setConnected('p2', false, g.getNow());
  g.advance(10);
  g.h.setConnected('p2', true, g.getNow());
  g.advance(1000);
  assert.equal(g.snap('p2').you.hp, 90);
  // expiry: the seat is gone, so its tell is dropped (seat-expired), never resolved
  const h = toR3(makeHarness());
  unsettled(h, 'p3');
  tweak(h, (cp) => { cp.attacks.push({ id: 'atk-99', kind: 'pharaoh-swing', sourceId: 'pharaoh', targetId: 'p3', targetNode: 'hall', damage: 20, tellMs: 1500, startedAt: cp.vt, gen: cp.stopGeneration, hitAt: cp.vt + 1000 }); });
  h.h.expireSeat('p3', h.getNow());
  assert.equal(log(h, 'attack-cancelled').some((e) => e.targetId === 'p3' && e.reason === 'seat-expired'), true);
});

// P2-4 ------------------------------------------------------------------------------------------
test('P2-4 a public torch-out line names the holder only when that seat\'s public flame flips; a spare lit torch burning out names nobody and no node (the private log has the holder)', () => {
  const g = toR3Live(makeHarness());
  quiet(g);
  tweak(g, (cp) => {
    const its = cp.items.slice(0, 2);
    for (const it of its) { it.state = 'CARRIED'; it.carriedBy = 'p1'; it.nodeId = null; }
    its[0].litUntil = cp.vt + 1000;
    its[1].litUntil = cp.vt + 9000;
  });
  g.advance(1100);
  assert.equal(g.snap('p2').players.find((p) => p.id === 'p1').lit, true, 'the public flame did not flip');
  let line = lastLog(g, 'torch-out');
  assert.deepEqual([line.holderId, line.nodeId], [null, null], 'no holder, no node for the spare torch');
  assert.equal(JSON.stringify(g.h.getLog()).includes('"p1"') && /torch-out[^}]*"p1"/.test(JSON.stringify(g.h.getLog())), false);
  assert.equal(g.h.getPrivateLog().some((e) => e.type === 'torch-out' && e.holderId === 'p1'), true, 'the private log keeps it');
  g.advance(8000);
  assert.equal(g.snap('p2').players.find((p) => p.id === 'p1').lit, false);
  line = lastLog(g, 'torch-out');
  assert.deepEqual([line.holderId, line.nodeId], ['p1', g.snap().players.find((p) => p.id === 'p1').nodeId], 'the last lit torch: the flame flipped, so the holder is public');
});

test('P2-4 two of one bag\'s torches going out in the same instant: only the line for the flip names the holder; a floor torch keeps its node', () => {
  const g = toR3Live(makeHarness());
  quiet(g);
  tweak(g, (cp) => {
    const its = cp.items.slice(0, 3);
    for (const it of its.slice(0, 2)) { it.state = 'CARRIED'; it.carriedBy = 'p1'; it.nodeId = null; it.litUntil = cp.vt + 500; }
    its[2].litUntil = cp.vt + 500; // staged on the floor
  });
  g.advance(500);
  const lines = log(g, 'torch-out').slice(-3);
  assert.equal(lines.length, 3);
  assert.equal(lines.filter((l) => l.holderId === 'p1').length, 1, 'exactly one line for the flip');
  assert.equal(lines.filter((l) => l.holderId === null && l.nodeId !== null).length, 1, 'the floor torch is public by node');
  assert.equal(lines.filter((l) => l.holderId === null && l.nodeId === null).length, 1);
});

test('P2-4 a public torch-lit line names the lighter only when their flame flips on; relighting while already lit names nobody', () => {
  const g = toR3Live(makeHarness());
  quiet(g);
  const first = fetchTorch(g, 'p1');
  lightTorch(g, 'p1', first);
  assert.equal(lastLog(g, 'torch-lit').playerId, 'p1');
  g.advance(1000);
  lightTorch(g, 'p1', first); // relight while lit: the flame was already public
  assert.equal(lastLog(g, 'torch-lit').playerId, undefined);
  assert.equal(JSON.stringify(g.h.getLog()).includes('torch-1'), false, 'no item id either');
});

// P2-6: R10 and R11 -----------------------------------------------------------------------------
test('P2-6 R10: a disconnect never changes the spawn budget: the refill tops up to N AT START even with a seat down or expired', () => {
  const g = toR3Live(makeHarness({ players: partyOf(4) }));
  tweak(g, (cp) => { cp.players.find((p) => p.id === 'p4').downed = true; cp.players.find((p) => p.id === 'p4').hp = 0; });
  clearMummies(g);
  tweak(g, (cp) => { cp.round.refillAt = cp.vt + 500; cp.boss.nextSwingAt = cp.vt + FAR; });
  g.advance(500);
  assert.equal(aliveEnemies(g).length, 4, 'a downed seat does not shrink the wave');
  // an expired seat (the roster is 3 now) does not shrink it either
  const h = toR3Live(makeHarness({ players: partyOf(4) }));
  quiet(h);
  h.h.setConnected('p4', false, h.getNow());
  h.advance(60000);
  h.h.expireSeat('p4', h.getNow());
  assert.equal(h.h.getPhase(), 'R3');
  clearMummies(h);
  tweak(h, (cp) => { cp.round.refillAt = cp.vt + 500; cp.boss.nextSwingAt = cp.vt + FAR; });
  h.advance(500);
  assert.equal(aliveEnemies(h).length, 4, 'N is fixed at begin');
});

test('P2-6 R11: the procession quota is 4 x N at R3 entry whoever is connected then (a disconnected seat does not lower it)', () => {
  const g = makeHarness({ players: partyOf(5) });
  assert.equal(g.cmd('p1', 'begin').ok, true);
  assert.equal(g.cmd('p1', 'start').ok, true);
  strikeDown(g, 'p1');
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);
  quiet(g);
  lightTorch(g, 'p1', fetchTorch(g, 'p1'));
  strikeDown(g, 'p1');
  assert.equal(g.h.getPhase(), 'BREATHER_2');
  g.h.setConnected('p5', false, g.getNow()); // gone for the whole breather transition, inside the grace
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R3');
  assert.equal(g.snap().haunt.procession.needed, P.PROCESSIONS * 5);
  assert.equal(g.snap().haunt.procession.needed, 20);
});

// ----------------------------------------------------------------------------------------------- 13. ordinary-play bot, full runs and pacing
// An independent "human" bot (the r1 reviewer's, adapted to the r1 rulings): it reads only the public view and its own `you`
// block, walks `walkMs` per hop, acts after a 600-1500 ms latency, notices a new mummy only after that latency, and catches a
// last-500-ms sidestep `react` % of the time. Burners = p1..p3; every other seat is an extra. Postures: extras BLOCK at spine, or
// PACK at mouth with the burners. At N=3 the last burner is the hold-off: it kills a sent mummy before it joins the burn.
function humanRun(g, o = {}) {
  const WALK = o.walkMs || 3000;
  const [LMIN, LMAX] = o.latency || [600, 1500];
  const REACT = o.react === undefined ? 70 : o.react;
  const PACK = o.posture === 'pack';
  const rnd = lcg(o.seed === undefined ? 1 : o.seed);
  const ids = g.ids;
  const n = ids.length;
  const burners = ids.slice(0, 3);
  const extras = ids.slice(3);
  const busy = {};
  const decided = {};
  const noticeAt = {};
  const lastStrike = {};
  const lat = () => LMIN + rnd(LMAX - LMIN + 1);
  const dist = (a, b) => g.route(a, b).length;
  const now = () => g.getNow();
  const noticed = (pid, e) => { const k = `${pid}:${e.id}`; if (noticeAt[k] === undefined) noticeAt[k] = now() + lat(); return now() >= noticeAt[k]; };
  const step = (pid, from, to) => { const r = g.route(from, to); if (r.length && g.cmd(pid, 'move', { toNodeId: r[0] }).ok) busy[pid] = now() + WALK; };
  const canStrike = (pid) => now() - (lastStrike[pid] === undefined ? -1e9 : lastStrike[pid]) >= P.STRIKE_COOLDOWN_MS;
  const strike = (pid, t) => { const r = g.cmd(pid, 'strike', { targetId: t }); if (r.ok) { lastStrike[pid] = now(); busy[pid] = now() + lat() / 2; } return r; };
  function fightNear(pid, me, H, maxHop = 1) {
    const en = H.enemies.filter((e) => noticed(pid, e)).map((e) => ({ e, d: dist(me.nodeId, e.nodeId) })).sort((a, b) => a.d - b.d || a.e.id.localeCompare(b.e.id))[0];
    if (!en) return false;
    if (en.d <= 1) { if (canStrike(pid)) strike(pid, en.e.id); return true; }
    if (en.d <= maxHop) { step(pid, me.nodeId, en.e.nodeId); return true; }
    return false;
  }
  const myLit = (me) => Math.max(0, ...me.torches.filter((t) => t.lit).map((t) => t.litRemainingMs));
  function getTorch(pid, me, H) {
    if (me.torches.length) return true;
    if (me.nearbyItems.length) { g.cmd(pid, 'pickupItem', { itemId: me.nearbyItems[0] }); busy[pid] = now() + lat(); return false; }
    const f = H.floorTorches.filter((r) => r.count > 0).sort((a, b) => dist(me.nodeId, a.nodeId) - dist(me.nodeId, b.nodeId))[0];
    if (f) step(pid, me.nodeId, f.nodeId);
    return false;
  }
  function act(pid) {
    const s = g.snap(pid);
    const me = s.you;
    const H = s.haunt;
    if (me.downed) return;
    if (me.hold) { // the phone UI auto-acks a pressed hold every 500 ms
      if (me.hold.kind === P.KIND_LIGHT) g.cmd(pid, me.hold.remainingMs === 0 ? 'finishLight' : 'holdAck', { channelId: me.hold.id });
      else g.cmd(pid, H.burn.overlapActive && H.burn.overlapMs >= P.BURN_OVERLAP_MS ? 'finishBurn' : 'holdAck', { channelId: me.hold.id });
      return;
    }
    const tell = H.tells.find((t) => t.targetId === pid && t.hitInMs <= 500);
    if (tell) {
      if (!(tell.id in decided)) decided[tell.id] = rnd(100) < REACT;
      if (decided[tell.id]) { g.cmd(pid, 'sidestep'); return; }
    }
    if (now() < (busy[pid] || 0)) return;
    const ally = s.players.find((p) => p.downed && p.id !== pid && dist(me.nodeId, p.nodeId) <= 1);
    if (ally && !H.revives.some((r) => r.targetId === ally.id)) { g.cmd(pid, 'revive', { targetId: ally.id }); busy[pid] = now() + 3200; return; }
    if (H.phase !== 'R3') {
      if (H.phase === 'R2' && pid === 'p1' && !H.wave.torchLit) {
        if (!getTorch(pid, me, H)) return;
        if (me.nodeId !== P.BRAZIER_NODE) { step(pid, me.nodeId, P.BRAZIER_NODE); return; }
        g.cmd(pid, 'beginLight', { itemId: me.torches[0].itemId });
        return;
      }
      if (!fightNear(pid, me, H, 9)) getTorch(pid, me, H);
      busy[pid] = Math.max(busy[pid] || 0, now() + lat() / 2);
      return;
    }
    const B = H.boss;
    if (!burners.includes(pid)) { // extras: mummy-holders; they also open the stagger
      if (fightNear(pid, me, H, 2)) return;
      const ready = s.players.filter((p) => burners.includes(p.id)).every((p) => p.nodeId === P.PHARAOH_NODE && p.lit);
      const post = PACK ? (ready || !B.shrouded ? P.PHARAOH_NODE : P.BRAZIER_NODE) : 'spine';
      if (me.nodeId !== post) { step(pid, me.nodeId, post); return; }
      if (!B.shrouded && !B.staggered && ready && canStrike(pid)) strike(pid, 'pharaoh');
      return;
    }
    if (B.shrouded) { // phase 1: hunt the procession; carry an unlit torch meanwhile; avoid mouth
      if (!me.torches.length && me.nearbyItems.length) { g.cmd(pid, 'pickupItem', { itemId: me.nearbyItems[0] }); return; }
      if (fightNear(pid, me, H, 9)) return;
      if (H.procession.needed - H.procession.slain <= n && me.nodeId !== P.BRAZIER_NODE && !H.enemies.length) step(pid, me.nodeId, P.BRAZIER_NODE);
      return;
    }
    const lit = myLit(me);
    const hopsToMouth = dist(me.nodeId, P.PHARAOH_NODE);
    if (B.staggered) {
      if (pid === burners[2] && me.nodeId === P.PHARAOH_NODE) { // the seat that burns last holds off a sent mummy first
        const m = H.enemies.filter((e) => noticed(pid, e)).map((e) => ({ e, d: dist(me.nodeId, e.nodeId) })).filter((x) => x.d <= 1).sort((a, b) => a.d - b.d || a.e.id.localeCompare(b.e.id))[0];
        if (m) { if (canStrike(pid)) strike(pid, m.e.id); return; }
      }
      if (lit > 0 && me.nodeId === P.PHARAOH_NODE) { const r = g.cmd(pid, 'beginBurn'); busy[pid] = now() + (r.ok ? 0 : lat()); return; }
      if (lit > hopsToMouth * WALK) { step(pid, me.nodeId, P.PHARAOH_NODE); return; }
    }
    const need = Math.min(hopsToMouth * WALK + 6000, g.h.getSnapshot(null).haunt.torchBurnMs - 1000); // walk + strike + 3 s burn + slack
    if (lit < need && !(me.nodeId === P.PHARAOH_NODE && lit > 4500)) {
      if (!getTorch(pid, me, H)) return;
      if (me.nodeId !== P.BRAZIER_NODE) { if (!fightNear(pid, me, H, 0)) step(pid, me.nodeId, P.BRAZIER_NODE); return; }
      const together = s.players.filter((p) => burners.includes(p.id) && !p.downed).every((p) => p.nodeId === P.BRAZIER_NODE || p.lit);
      if (together) g.cmd(pid, 'beginLight', { itemId: me.torches.slice().sort((a, b) => a.litRemainingMs - b.litRemainingMs)[0].itemId });
      return;
    }
    const squadLit = s.players.filter((p) => burners.includes(p.id) && !p.downed).every((p) => p.lit);
    if (me.nodeId === P.BRAZIER_NODE && !squadLit && !B.staggered) return; // wait for the squad to light, then walk together
    if (me.nodeId !== P.PHARAOH_NODE) { if (!fightNear(pid, me, H, 0)) step(pid, me.nodeId, P.PHARAOH_NODE); return; }
    if (fightNear(pid, me, H, 0)) return;
    const allHere = s.players.filter((p) => burners.includes(p.id)).every((p) => p.nodeId === P.PHARAOH_NODE && p.lit)
      && (!PACK || s.players.filter((p) => extras.includes(p.id)).every((p) => p.nodeId === P.PHARAOH_NODE));
    if (allHere && !B.staggered && canStrike(pid) && (extras.length === 0 ? pid !== burners[2] : true)) strike(pid, 'pharaoh');
  }
  const limit = now() + (o.maxMs || 1500000);
  let r3At = null;
  let shieldViol = 0;
  while (now() < limit && !['COMPLETE', 'FAILED'].includes(g.h.getPhase())) {
    const ph = g.h.getPhase();
    if (ph === 'LOBBY') g.cmd(g.h.getHost(), 'begin');
    else if (ph === 'PREP') g.cmd(g.h.getHost(), 'start');
    else if (ph.startsWith('BREATHER')) g.cmd(g.h.getHost(), 'skipBreather');
    else for (const pid of ids) act(pid);
    if (g.h.getPhase() === 'R3') {
      if (r3At === null) r3At = g.h.getNow();
      const pub = g.snap(null).haunt;
      if (pub.burn.burners.length && pub.tells.some((t) => t.kind === 'pharaoh-swing')) shieldViol += 1;
    }
    g.advance(250);
  }
  const L = g.h.getLog();
  const inR3 = (e) => r3At !== null && e.t >= r3At;
  const dmgEv = L.filter((e) => e.type === 'damage' && inR3(e));
  const boss = g.snap(null).haunt.boss;
  return {
    phase: g.h.getPhase(), outcome: boss.outcome, r3Ms: r3At === null ? null : g.h.getNow() - r3At,
    dmg: dmgEv.reduce((a, e) => a + e.amount, 0),
    mummyHits: dmgEv.filter((e) => e.source === 'mummy-strike').length,
    swingHits: dmgEv.filter((e) => e.source === 'pharaoh-swing').length,
    downs: L.filter((e) => e.type === 'downed' && inR3(e)).length,
    rec: boss.recoveries,
    interrupted: L.filter((e) => e.type === 'hold-cancelled' && e.kind === P.KIND_BURN && e.reason === 'bearer-damaged' && inR3(e)).length,
    sent: L.filter((e) => e.type === 'enemy-spawned' && e.sentBy === 'pharaoh').length,
    shieldViol,
  };
}

for (const n of [3, 5, 8]) {
  test(`FULL LIVE RUN, party of ${n}: ordinary play (every hostile mechanic live, 3 s per hop) reaches PHARAOH_BURNED`, () => {
    const g = makeHarness({ players: partyOf(n), engine: { seed: 100 + n, matchNonce: n } });
    const r = humanRun(g, { seed: n, walkMs: 3000 });
    assert.deepEqual([r.phase, r.outcome], ['COMPLETE', 'PHARAOH_BURNED'], JSON.stringify(r));
    const burned = g.h.getLog().filter((e) => e.type === 'burn-started');
    assert.equal(new Set(burned.map((e) => e.playerId)).size >= 3, true, 'three DISTINCT seats really burned');
    if (n === 3) assert.equal(g.h.getLog().some((e) => e.type === 'pharaoh-struck' && e.fire), true, 'fire hurt him (N=3: the burners strike)');
    assert.equal(r.shieldViol, 0, 'a burn hold and an open swing tell never coexist');
  });
}

test('FULL LIVE RUN: a party that never dodges (react 0) still wins or fails honestly, takes real damage, and never stalls past ROUND_TIME_UP', () => {
  const g = makeHarness({ players: partyOf(4), engine: { seed: 9, matchNonce: 2 } });
  const r = humanRun(g, { seed: 9, react: 0 });
  assert.equal(['COMPLETE', 'FAILED'].includes(r.phase), true, JSON.stringify(r));
  assert.equal(r.dmg > 0, true, 'real damage was taken');
});

test('P1-1 REACHABLE: the win survives walking 3.5, 4.0 and 4.5 s per hop at N=3 and N=5 (the old 17500 ms torch lost every run from 4 s per hop)', () => {
  for (const walkMs of [3500, 4000, 4500]) {
    for (const n of [3, 5]) {
      let wins = 0;
      const RUNS = 6;
      for (let k = 0; k < RUNS; k += 1) {
        const g = makeHarness({ players: partyOf(n), engine: { seed: 31 * k + n, matchNonce: k + 5 * n } });
        const r = humanRun(g, { seed: 17 * k + n, walkMs, posture: k % 2 ? 'pack' : 'block' });
        if (r.outcome === 'PHARAOH_BURNED') wins += 1;
      }
      assert.equal(wins >= Math.ceil(RUNS * 0.5), true, `n=${n} walk ${walkMs} ms: ${wins}/${RUNS} wins`);
    }
  }
});

test('PACING (Wave 14, r1): ordinary-play R3 is 90-180 s with REAL damage, interrupted burns and no free wins, for 3, 4, 5 and 8 seats at 3-4.5 s per hop (PHARAOH_PACING_N runs each)', () => {
  const rows = [];
  const med = (xs) => { const q = xs.slice().sort((a, b) => a - b); return q.length ? q[Math.floor(q.length / 2)] : null; };
  const WALKS = [3000, 3500, 4000, 4500];
  for (const n of [3, 4, 5, 8]) {
    const runs = [];
    for (let k = 0; k < PACING_N; k += 1) {
      const g = makeHarness({ players: partyOf(n), engine: { seed: 1000 * n + k, matchNonce: k * 31 + n } });
      runs.push(humanRun(g, { seed: 7919 * k + n, walkMs: WALKS[k % 4], posture: k % 2 ? 'pack' : 'block' }));
    }
    const wins = runs.filter((r) => r.outcome === 'PHARAOH_BURNED');
    rows.push({
      n, wins: wins.length, runs: runs.length, medianR3s: med(wins.map((r) => r.r3Ms)) / 1000,
      minR3s: Math.min(...wins.map((r) => r.r3Ms)) / 1000, maxR3s: Math.max(...wins.map((r) => r.r3Ms)) / 1000,
      medianDamagePerSeat: med(runs.map((r) => r.dmg)) / n, zeroDamageRuns: runs.filter((r) => r.dmg === 0).length,
      interruptedRuns: runs.filter((r) => r.interrupted > 0).length, medianSent: med(runs.map((r) => r.sent)),
      medianMummyHits: med(runs.map((r) => r.mummyHits)), medianSwingHits: med(runs.map((r) => r.swingHits)),
      medianDowns: med(runs.map((r) => r.downs)), recoveries: runs.reduce((a, r) => a + r.rec, 0), shieldViol: runs.reduce((a, r) => a + r.shieldViol, 0),
    });
  }
  if (process.env.PHARAOH_PACING_PRINT) console.log(JSON.stringify(rows));
  for (const row of rows) {
    const { n, runs } = row;
    const tag = JSON.stringify(row);
    assert.equal(row.wins >= Math.ceil(runs * (n === 3 ? 0.6 : 0.7)), true, `n=${n}: ordinary play wins most runs (N=3 at least 60%) ${tag}`);
    assert.equal(row.medianR3s >= 90 && row.medianR3s <= 180, true, `n=${n}: median R3 ${row.medianR3s} s is in 90-180 s ${tag}`);
    assert.equal(row.minR3s >= 60, true, `n=${n}: no trivially short run ${tag}`);
    assert.equal(row.zeroDamageRuns <= Math.floor(runs * 0.1), true, `n=${n}: at most 10% of runs end with zero damage ${tag}`);
    assert.equal(row.medianDamagePerSeat >= PACING_FLOOR[n].damagePerSeat, true, `n=${n}: median damage per seat >= ${PACING_FLOOR[n].damagePerSeat} ${tag}`);
    assert.equal(row.interruptedRuns >= Math.ceil(runs * PACING_FLOOR[n].interrupted), true, `n=${n}: a mummy interrupted a burn hold in >= ${PACING_FLOOR[n].interrupted * 100}% of runs ${tag}`);
    assert.equal(row.shieldViol, 0, `n=${n}: the structural shield held on every step ${tag}`);
  }
});

// ----- NO SQUATTING: revives of one target run side by side; the first to finish wins -----
function squatWorld() {
  const w = (() => {
  const g = makeHarness({ players: ['p1', 'p2', 'p3'] });
  toR3(g);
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
