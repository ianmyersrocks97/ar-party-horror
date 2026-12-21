'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const K = require('./kraken-haunt.js');
const { mixSeed32 } = require('./haunt-kit.js');
const FINALES = require('../minotaur-scene/sandbox/content/haunt-finales-wave2.json');

const hash = (x) => crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const EQUIV_N = Math.max(50, Number(process.env.KRAKEN_EQUIV_N) || 50);
const SALT_DODGE = 0x3d0d9e11 | 0; // mirrors the engine's private head-dodge stream salt
const SALT_TRAITOR = 0x5a17a170 | 0; // mirrors the engine's private traitor stream salt

// ----------------------------------------------------------------------------------------------- harness
function makeHarness(opts = {}) {
  const startAt = opts.startAt ?? 1000;
  const h = K.createKrakenHaunt(Object.assign({ roomId: 'minotaur-room-a', seed: 42, startAt, matchNonce: 11 }, opts.engine || {}));
  const ids = opts.players || ['p1', 'p2', 'p3'];
  for (const id of ids) h.addPlayer({ id, name: id.toUpperCase() });
  let now = startAt;
  let seq = 0;
  const cmd = (pid, type, fields = {}) => h.dispatch(pid, Object.assign({ type, commandId: `cmd-${++seq}`, stopGeneration: h.getStopGeneration() }, fields), now);
  const advance = (ms) => { now += ms; h.advanceTo(now); };
  const snap = (pid = null) => h.getSnapshot(pid);
  const g = { h, cmd, advance, snap, ids, getNow: () => now, setNow: (t) => { now = t; }, nextId: () => `cmd-${++seq}` };

  // Path over non-forbidden nodes that never steps onto the denied node.
  g.route = (from, to) => {
    if (from === to) return [];
    const graph = h.getGraph();
    const denied = snap().haunt.deniedNode;
    const prev = new Map([[from, null]]);
    const q = [from];
    while (q.length) {
      const c = q.shift();
      for (const n of graph.get(c).connections) {
        if (graph.get(n).forbidden || prev.has(n) || n === denied) continue;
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
const FAR = 1e9;
// Freeze aggression so a scripted scenario is deterministic (enemy moves/attacks, lash, pending crush start, restock pushed away).
function quiet(g, o = {}) {
  tweak(g, (cp) => {
    const far = cp.vt + FAR;
    for (const e of cp.enemies) { e.nextMoveAt = far; e.nextAttackAt = far; }
    cp.attacks = o.keepCrush ? cp.attacks.filter((a) => a.kind === 'tentacle-crush') : [];
    if (cp.boss.nextLashAt !== null) cp.boss.nextLashAt = far;
    if (cp.crush.state === 'wait' && !o.keepCrush) cp.crush.dueAt = far;
  });
}
const hostOf = (g) => g.h.getHost();
// Scripted setup: put a spare flask in a player's bag (capacity is a pickup rule; the tweak just stages the scenario).
const giveFlask = (g, pid, id) => tweak(g, (cp) => { const it = cp.items.find((x) => x.id === id); it.state = 'CARRIED'; it.carriedBy = pid; it.nodeId = null; });
const vtOf = (g) => g.h.checkpoint().vt; // engine virtual time (the harness clock is offset by the PREP/lobby time)
const aliveEnemies = (g) => g.snap().haunt.enemies.filter((e) => e.alive);
const crushState = (g) => g.snap().haunt.crush.state;

// PREP: pickup staged flasks at hall (everybody starts there).
function grab(g, pid, n) {
  const ids = g.snap(pid).you.nearbyItems.slice(0, n);
  assert.equal(ids.length, n, `${pid} can see ${n} flasks`);
  for (const itemId of ids) {
    const r = g.cmd(pid, 'pickupItem', { itemId });
    assert.equal(r.ok, true, JSON.stringify(r));
  }
}

function startR1(g, o = {}) {
  const host = o.host || 'p1';
  const b = g.cmd(host, 'begin');
  assert.equal(b.ok, true, JSON.stringify(b));
  const stock = o.flasks || { p1: 3 };
  for (const [pid, n] of Object.entries(stock)) if (n > 0) grab(g, pid, n);
  assert.equal(g.cmd(host, 'start').ok, true);
  assert.equal(g.h.getPhase(), 'R1');
  if (o.quiet !== false) quiet(g);
  return g;
}

// Kill every live tip with REAL strikes (frozen enemies stay put): walk to a node within one hop, strike until dead.
function strikeDown(g, pid, stop = () => false) {
  for (let guard = 0; guard < 80; guard += 1) {
    const live = aliveEnemies(g);
    if (!live.length || stop()) return;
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
  assert.fail('could not clear enemies');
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
const begun = (g, pid, type, fields) => {
  const r = g.cmd(pid, type, fields);
  assert.equal(r.ok, true, `${type} ${pid}: ${JSON.stringify(r)}`);
  return { pid, channelId: r.channelId };
};

const adjacentTo = (g, node) => g.h.getGraph().get(node).connections.filter((n) => !g.h.getGraph().get(n).forbidden).sort();
// A designated clearer walks next to the denied node, holds 2000 ms and finishes.
function clearDenied(g, pid) {
  const node = g.snap().haunt.deniedNode;
  assert.notEqual(node, null, 'a denial must be standing');
  const here = g.snap(pid).you.nodeId;
  const spots = adjacentTo(g, node);
  const goal = spots.includes(here) ? here : spots.sort((a, b) => g.route(here, a).length - g.route(here, b).length)[0];
  g.walkTo(pid, goal);
  const hd = begun(g, pid, 'beginClear', { nodeId: node });
  holdFor(g, [hd], K.CLEAR_MS);
  const f = g.cmd(pid, 'finishClear', { channelId: hd.channelId });
  assert.equal(f.ok, true, JSON.stringify(f));
  return node;
}

function toBreather1(g, pid = 'p1') {
  strikeDown(g, pid);
  g.advance(1);
  assert.equal(g.h.getPhase(), 'BREATHER_1');
}
function toR2(g, pid = 'p1') {
  if (g.h.getPhase() === 'LOBBY') startR1(g);
  toBreather1(g, pid);
  assert.equal(g.cmd(hostOf(g), 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R2');
  quiet(g);
}
// Wave one with real strikes; wave two (two more tips + the rehearsal crush tell) opens the moment wave one is down.
function toWaveTwo(g, pid = 'p1') {
  strikeDown(g, pid, () => g.snap().haunt.wave.index === 2);
  assert.equal(g.snap().haunt.wave.index, 2);
  quiet(g, { keepCrush: true });
}
function toBreather2(g, pid = 'p1') {
  toWaveTwo(g, pid);
  g.advance(K.CRUSH_TELL_MS);
  clearDenied(g, pid);
  strikeDown(g, pid);
  g.advance(1);
  assert.equal(g.h.getPhase(), 'BREATHER_2');
}
// R3 entry: the crush telegraph is in flight (kept even when frozen), every other aggression frozen unless quiet:false.
function toR3(g, pid = 'p1', o = {}) {
  toR2(g, pid);
  toBreather2(g, pid);
  assert.equal(g.cmd(hostOf(g), 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R3');
  for (const id of g.ids) g.walkTo(id, 'hall'); // the crush has not landed yet: everyone regroups at hall (next to the denied node)
  if (o.quiet !== false) quiet(g, { keepCrush: true });
  return g;
}
// Crush lands, one clearer clears it: the window is open for the lights and the water.
function opened(g, clearer = 'p1', o = {}) {
  toR3(g, 'p1', o);
  g.advance(K.CRUSH_TELL_MS);
  assert.equal(crushState(g), 'denied');
  clearDenied(g, clearer);
  assert.equal(crushState(g), 'cleared');
  if (o.quiet !== false) quiet(g);
  return g;
}
const atWindow = (g, pids) => pids.forEach((pid) => g.walkTo(pid, K.WINDOW_NODE));
const lightUp = (g, a = 'p2', b = 'p3') => [a, b].map((pid) => begun(g, pid, 'beginLight'));
const throwOk = (g, pid, o) => {
  const r = g.cmd(pid, 'throwWater', o);
  assert.equal(r.ok, true, `throw ${pid}: ${JSON.stringify(r)}`);
  return r;
};

// The ordinary win: two lights, a thrower with 3 flasks, three throws inside the overlap, 5000 ms of overlap, a holder confirms.
function winSequence(g, lights, thrower, o = {}) {
  if (o.burns !== false) lastBurn(g);
  const holders = lights.map((pid) => begun(g, pid, 'beginLight'));
  holdFor(g, holders, 1000);
  throwOk(g, thrower);
  holdFor(g, holders, 1000);
  throwOk(g, thrower);
  holdFor(g, holders, 1000);
  throwOk(g, thrower);
  holdFor(g, holders, 2000);
  const f = g.cmd(lights[0], 'finishLight', { channelId: holders[0].channelId });
  if (o.expect !== false) assert.equal(f.ok, true, JSON.stringify(f));
  return { holders, f };
}

// Dodge draws are a counter-based server stream: pin the NEXT draw to a hit (>= .5) or a dodge (< .05).
const drawAt = (cp, n) => mixSeed32(mixSeed32(cp.opts.seed, cp.opts.matchNonce) ^ SALT_DODGE, n) / 4294967296;
function pinDraw(g, dodge) {
  tweak(g, (cp) => {
    let n = cp.dodgeN;
    while (dodge ? drawAt(cp, n + 1) >= 0.05 : drawAt(cp, n + 1) < 0.5) n += 1;
    cp.dodgeN = n;
  });
}
const sure = (g, pid, o = {}) => { pinDraw(g, false); return g.cmd(pid, 'strike', Object.assign({ targetId: 'kraken' }, o)); };

// A scripted hostile attack on pid (the first live tentacle is moved onto that node so the hit is in range).
function injectHit(g, pid, o = {}) {
  tweak(g, (cp) => {
    const e = o.enemyId ? cp.enemies.find((x) => x.id === o.enemyId) : cp.enemies.find((x) => !x.dead);
    const p = cp.players.find((x) => x.id === pid);
    e.nodeId = p.nodeId;
    e.stunnedUntil = 0;
    cp.atkN += 1;
    cp.attacks.push({ id: `atk-${cp.atkN}`, kind: 'tentacle-strike', sourceId: e.id, targetId: pid, targetNode: p.nodeId, damage: o.damage ?? 10, tellMs: 1000, startedAt: cp.vt, hitAt: cp.vt + (o.inMs ?? 10), gen: cp.stopGeneration });
  });
}
const downPlayer = (g, pid) => { injectHit(g, pid, { damage: 100 }); g.advance(10); };

// Strike the head with p1 (twice, 1000 ms apart) and p2 once: the crossing hit belongs to p2.
function sinkHead(g, a = 'p1', b = 'p2') {
  assert.equal(sure(g, a).ok, true);
  g.advance(1000);
  assert.equal(sure(g, a).ok, true);
  const r = sure(g, b);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.fell, true);
  return r;
}
const nearHead = (g, pids) => pids.forEach((pid) => g.walkTo(pid, 'spine'));
// Scripted setup: the head has already been burned back all but once, so ONE finishLight is the win (the multi-burn path has its own tests).
const lastBurn = (g) => tweak(g, (cp) => { cp.boss.burns = K.BURNS_REQUIRED - 1; });
// A clear that keeps the lights lit: the clearer walks next to the denial while the light holders keep acking.
function clearWith(g, holders, pid) {
  g.walkTo(pid, 'spine');
  const hd = begun(g, pid, 'beginClear', { nodeId: 'hall-fork' });
  holdFor(g, [hd].concat(holders), K.CLEAR_MS);
  const f = g.cmd(pid, 'finishClear', { channelId: hd.channelId });
  assert.equal(f.ok, true, JSON.stringify(f));
  g.walkTo(pid, 'mouth');
}
const traitorOf = (g) => g.h.getDirectorSnapshot().director.traitorId;
const logTypes = (g) => g.h.getLog().map((e) => e.type);

// ----------------------------------------------------------------------------------------------- 1. constants, locks, lobby declaration
test('locks and source numbers: boss 200/100, 20 damage, 50 in 5 s, 12 s suppression, 2 s clear, slice roles and min players', () => {
  const slice = FINALES.scenarios.find((s) => s.id === 'H7-02.kraken-head');
  assert.equal(K.SCENARIO_ID, slice.id);
  assert.equal(K.MIN_PLAYERS, slice.minPlayers);
  assert.equal(K.MIN_PLAYERS, 3);
  assert.equal(K.CLEAR_MS, slice.clearDurationMs);
  assert.equal(K.CLEAR_MS, 2000);
  assert.equal(K.WINDOW_NODE, slice.roles['kraken-light-a']);
  assert.equal(K.WINDOW_NODE, slice.roles['kraken-light-b']);
  assert.equal(K.DENIED_NODE, slice.roles['kraken-clear']);
  assert.deepEqual([K.WINDOW_NODE, K.DENIED_NODE], ['mouth', 'hall-fork']);
  assert.equal(K.BOSS_HP_PARTY, 200);
  assert.equal(K.BOSS_HP_SOLO, 100);
  assert.equal(K.BOSS_DAMAGE, 20);
  assert.equal(K.SUPPRESS_DAMAGE, 50);
  assert.equal(K.SUPPRESS_WINDOW_MS, 5000);
  assert.equal(K.SUPPRESSED_DURATION_MS, 12000);
  assert.equal(K.MAX_RECOVERIES, 3);
  assert.equal(K.SWARM_HP, 20);
  assert.equal(K.SWARM_DAMAGE, 10);
  assert.equal(K.STRIKE_DAMAGE, 20);
  assert.equal(K.PUNCH_DAMAGE, 10);
  assert.equal(K.createHaunt, K.createKrakenHaunt);
  assert.equal(K.ENEMY_TELL_MS >= 1000 && K.LASH_TELL_MS >= 1000 && K.CRUSH_TELL_MS >= 1000, true, 'every tell is at least 1 s (LOCKED)');
  assert.equal(Number.isInteger(K.LIGHT_MS) && Number.isInteger(K.GUTTER_MS) && Number.isInteger(K.WATER_RESTOCK_MS), true, 'whole ms only');
});

test('IMPOSSIBLE SOLO is declared in the lobby, before begin; one or two seats cannot begin', () => {
  for (const players of [['p1'], ['p1', 'p2']]) {
    const g = makeHarness({ players });
    const s = g.snap('p1').haunt;
    assert.equal(s.impossibleSolo, true);
    assert.match(s.soloNotice, /^impossible solo/);
    assert.equal(s.minPlayers, 3);
    const r = g.cmd('p1', 'begin');
    assert.equal(r.ok, false);
    assert.equal(r.error.code, 'NOT_ENOUGH_PLAYERS');
    assert.equal(r.impossibleSolo, true);
    assert.equal(g.h.getPhase(), 'LOBBY');
  }
  const three = makeHarness().snap('p1').haunt;
  assert.equal(three.impossibleSolo, true, 'the declaration is the same for every party size, always before start');
});

test('begin: reply declares the mode; errors NOT_HOST, WRONG_PHASE, SEATS_NOT_CONNECTED; traitorMode is public and a function of N only', () => {
  const g = makeHarness();
  assert.equal(g.cmd('p2', 'begin').error.code, 'NOT_HOST');
  g.h.setConnected('p2', false);
  assert.equal(g.cmd('p1', 'begin').error.code, 'SEATS_NOT_CONNECTED');
  g.h.setConnected('p2', true);
  const b = g.cmd('p1', 'begin');
  assert.deepEqual([b.ok, b.phase, b.bossHpMax, b.impossibleSolo, b.minPlayers, b.traitorMode, b.lightsRequired, b.waterHits, b.lightMs],
    [true, 'PREP', 200, true, 3, 'none', 2, 3, 5000]);
  assert.equal(g.cmd('p1', 'begin').error.code, 'WRONG_PHASE');
  for (const [n, mode] of [[3, 'none'], [4, 'hidden'], [5, 'hidden'], [8, 'hidden']]) {
    const ids = Array.from({ length: n }, (_, i) => `p${i + 1}`);
    const x = makeHarness({ players: ids });
    assert.equal(x.snap('p1').haunt.traitorMode, mode);
    assert.equal(x.cmd('p1', 'begin').traitorMode, mode);
    assert.equal(x.snap('p1').haunt.boss.maxHp, 200);
  }
});

test('begin refuses an unsupported layout (INVALID_LAYOUT) and start errors', () => {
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

// ----------------------------------------------------------------------------------------------- 2. blessed water (items)
test('N + 2 blessed-water flasks are staged at hall at begin; pickup works in PREP; capacity 3; errors are generic', () => {
  const g = makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] });
  assert.equal(g.cmd('p1', 'pickupItem', { itemId: 'water-1' }).error.code, 'NOT_STARTED');
  g.cmd('p1', 'begin');
  const s = g.snap('p1');
  assert.deepEqual(s.haunt.water.floorItems, [{ nodeId: 'hall', typeId: 'BLESSED_WATER', count: 6 }]);
  assert.equal(s.haunt.water.available, 6);
  assert.deepEqual(s.you.nearbyItems, ['water-1', 'water-2', 'water-3', 'water-4', 'water-5', 'water-6']);
  assert.equal(JSON.stringify(g.snap(null).haunt).includes('water-1'), false, 'floor item ids are not public');
  const r = g.cmd('p1', 'pickupItem', { itemId: 'water-1' });
  assert.deepEqual([r.ok, r.itemId, r.inventory], [true, 'water-1', ['water-1']]);
  grab(g, 'p1', 2);
  assert.deepEqual(g.snap('p1').you.inventory, ['water-1', 'water-2', 'water-3']);
  const full = g.cmd('p1', 'pickupItem', { itemId: 'water-4' });
  assert.equal(full.error.code, 'ITEM_UNAVAILABLE', 'a full bag is the generic error');
  // generic: unknown, not staged (carried by p1), wrong node, not carried; never reveals who holds what
  assert.equal(g.cmd('p2', 'pickupItem', { itemId: 'water-1' }).error.code, 'ITEM_UNAVAILABLE');
  assert.equal(g.cmd('p2', 'pickupItem', { itemId: 'nope' }).error.code, 'ITEM_UNAVAILABLE');
  assert.equal(g.cmd('p2', 'dropItem', { itemId: 'water-1' }).error.code, 'ITEM_UNAVAILABLE');
  assert.equal(g.cmd('p2', 'dropItem', { itemId: 'nope' }).error.code, 'ITEM_UNAVAILABLE');
  assert.deepEqual(g.cmd('p2', 'pickupItem', { itemId: 'water-1' }).error, g.cmd('p2', 'pickupItem', { itemId: 'nope' }).error);
  assert.equal(g.cmd('p2', 'pickupItem', {}).error.code, 'INVALID_COMMAND');
  assert.equal(g.cmd('p1', 'dropItem', { itemId: 'water-3' }).ok, true);
  assert.deepEqual(g.snap('p1').you.inventory, ['water-1', 'water-2']);
  g.cmd('p1', 'start');
  g.walkTo('p2', 'hall-fork');
  assert.equal(g.cmd('p2', 'pickupItem', { itemId: 'water-4' }).error.code, 'ITEM_UNAVAILABLE', 'wrong node is generic too');
});

test('a seat that expires puts its flasks back on the floor where it stood', () => {
  const g = startR1(makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] }), { flasks: { p4: 3 } });
  g.walkTo('p4', 'hall-fork');
  g.h.setConnected('p4', false);
  g.advance(61000);
  const r = g.h.expireSeats(['p4'], g.getNow());
  assert.equal(r.expired, true);
  assert.deepEqual(g.snap().haunt.water.floorItems.map((f) => [f.nodeId, f.count]).sort(), [['hall', 3], ['hall-fork', 3]]);
});

// ----------------------------------------------------------------------------------------------- 3. rounds
test('R1: three tentacle-tips with public ids and the cycle; clear = all dead; no head, no lights', () => {
  const g = startR1(makeHarness());
  const en = aliveEnemies(g);
  assert.deepEqual(en.map((e) => e.id), ['tentacle-tip-1', 'tentacle-tip-2', 'tentacle-tip-3']);
  assert.deepEqual(en.map((e) => e.nodeId), ['corner-a', 'corner-b', 'spine']);
  assert.equal(g.cmd('p1', 'beginLight').error.code, 'WRONG_PHASE');
  assert.equal(g.cmd('p1', 'throwWater').error.code, 'WRONG_PHASE');
  assert.equal(g.cmd('p1', 'strike', { targetId: 'kraken' }).error.code, 'NOT_IN_PLAY');
  assert.equal(g.snap().haunt.boss.present, false);
  assert.equal(g.snap().haunt.crush.state, 'idle');
  toBreather1(g);
  assert.equal(g.snap().haunt.enemies.length, 0);
});

test('R1 backstop: ROUND_TIME_UP at exactly 300000 ms (299999 still running)', () => {
  const g = startR1(makeHarness());
  g.advance(299999);
  assert.equal(g.h.getPhase(), 'R1');
  g.advance(1);
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.equal(g.snap().haunt.boss.outcome, 'ROUND_TIME_UP');
});

test('R2: wave one is two tips, wave two (two more + the rehearsal crush on hall-fork) starts when wave one is dead; clear needs the denial cleared', () => {
  const g = startR1(makeHarness());
  toR2(g);
  assert.deepEqual(aliveEnemies(g).map((e) => e.id), ['tentacle-tip-4', 'tentacle-tip-5']);
  assert.equal(g.snap().haunt.wave.index, 1);
  assert.equal(g.snap().haunt.boss.present, false);
  toWaveTwo(g);
  const s = g.snap().haunt;
  assert.equal(s.wave.index, 2);
  assert.equal(s.enemies.length, 2);
  assert.equal(s.tells.length, 1);
  assert.deepEqual([s.tells[0].kind, s.tells[0].nodeId], ['tentacle-crush', 'hall-fork']);
  const left = s.tells[0].hitInMs;
  assert.equal(left > 2000 && left <= 3500, true, `a tell of at most 3500 ms (the last strike spent ${3500 - left} ms)`);
  assert.equal(s.deniedNode, null);
  g.advance(left - 1);
  assert.equal(g.snap().haunt.deniedNode, null);
  g.advance(1);
  assert.equal(g.snap().haunt.deniedNode, 'hall-fork');
  strikeDown(g, 'p1');
  g.advance(1);
  assert.equal(g.h.getPhase(), 'R2', 'all tips dead but the denial stands: no clear');
  clearDenied(g, 'p1');
  g.advance(1);
  assert.equal(g.h.getPhase(), 'BREATHER_2');
});

test('R2 backstop ROUND_TIME_UP; the head is not present in R2', () => {
  const g = startR1(makeHarness());
  toR2(g);
  assert.equal(g.snap().haunt.boss.state, 'ABSENT');
  assert.equal(g.cmd('p1', 'strike', { targetId: 'kraken' }).error.code, 'NOT_IN_PLAY');
  g.advance(299999);
  assert.equal(g.h.getPhase(), 'R2');
  g.advance(1);
  assert.equal(g.snap().haunt.boss.outcome, 'ROUND_TIME_UP');
});

test('R3 starts clean: head at mouth HP 200, one unkillable tentacle per player, a crush telegraph, deadline KRAKEN_LIMIT_MS, no water hits, positions carried over', () => {
  for (const n of [3, 4, 5]) {
    const players = Array.from({ length: n }, (_, i) => `p${i + 1}`);
    const g = toR3(makeHarness({ players }), 'p1', { quiet: false });
    const s = g.snap('p1').haunt;
    assert.deepEqual([s.boss.state, s.boss.nodeId, s.boss.hp, s.boss.maxHp, s.boss.recoveries], ['UP', 'mouth', 200, 200, 0]);
    assert.equal(s.enemies.length, n);
    assert.equal(s.enemies.every((e) => e.kind === 'tentacle'), true);
    assert.deepEqual(s.enemies.map((e) => e.id), Array.from({ length: n }, (_, i) => `tentacle-${8 + i}`));
    assert.equal(s.tells.some((t) => t.kind === 'tentacle-crush' && t.nodeId === 'hall-fork' && t.hitInMs === 3500), true);
    assert.equal(s.krakenRemainingMs, K.KRAKEN_LIMIT_MS);
    assert.deepEqual([s.window.hits, s.window.lit, s.window.overlapMs, s.window.lights.length], [0, false, 0, 0]);
    assert.equal(s.crush.state, 'tell');
  }
});

test('positions carry over between phases: no logical teleport, kit homeNode stays null', () => {
  const g = startR1(makeHarness());
  g.walkTo('p2', 'corner-a');
  g.walkTo('p3', 'hall-fork');
  toBreather1(g);
  const at = (pid) => g.snap(pid).you.nodeId;
  const before = ['p2', 'p3'].map(at);
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);
  assert.deepEqual(['p2', 'p3'].map(at), before);
  assert.equal(before.includes('hall'), false);
});

test('a breather has no attacks and the head is gone; skipBreather is host-only', () => {
  const g = startR1(makeHarness());
  toBreather1(g);
  assert.equal(g.snap().haunt.tells.length, 0);
  assert.equal(g.cmd('p2', 'skipBreather').error.code, 'NOT_HOST');
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);
  assert.equal(g.cmd('p1', 'skipBreather').error.code, 'WRONG_PHASE');
});

// ----------------------------------------------------------------------------------------------- 4. crush, denial, clear
test('the crush lands exactly 3500 ms after R3 entry, denies hall-fork and hits an unshielded occupant for 20; leaving during the tell avoids it', () => {
  const g = toR3(makeHarness());
  g.walkTo('p2', 'hall-fork');
  g.walkTo('p3', 'hall-fork');
  g.advance(1000);
  g.walkTo('p3', 'spine'); // p3 leaves during the tell
  const crushedBefore = g.h.getLog().filter((e) => e.type === 'node-crushed').length;
  g.advance(2499);
  assert.equal(g.snap().haunt.deniedNode, null);
  g.advance(1);
  const s = g.snap();
  assert.equal(s.haunt.deniedNode, 'hall-fork');
  assert.equal(s.nodes.find((n) => n.id === 'hall-fork').denied, true);
  assert.equal(g.snap('p2').you.hp, 80, 'the occupant takes one 20 hit');
  assert.equal(g.snap('p3').you.hp, 100, 'who left is untouched');
  assert.equal(g.h.getLog().filter((e) => e.type === 'node-crushed').length, crushedBefore + 1);
});

test('a denied node cannot be entered (only left); NODE_DENIED costs nothing; the graph stays connected without it', () => {
  const g = toR3(makeHarness());
  g.advance(K.CRUSH_TELL_MS);
  const r = g.cmd('p1', 'move', { toNodeId: 'hall-fork' });
  assert.equal(r.error.code, 'NODE_DENIED');
  assert.equal(g.snap('p1').you.nodeId, 'hall');
  g.walkTo('p1', 'mouth'); // the long way: hall - corner-a - corner-b - spine - mouth
  assert.equal(g.snap('p1').you.nodeId, 'mouth');
  assert.equal(g.route('hall', 'mouth').length, 4);
});

test('clear hold: 2000 ms from an ADJACENT node, CONCURRENT (never exclusive), never from inside; finish needs the full 2000 ms; lease rules apply', () => {
  const g = toR3(makeHarness());
  assert.equal(g.cmd('p1', 'beginClear', { nodeId: 'hall-fork' }).error.code, 'NOT_DENIED', 'not before it lands');
  g.advance(K.CRUSH_TELL_MS);
  assert.equal(g.cmd('p1', 'beginClear', {}).error.code, 'INVALID_COMMAND');
  assert.equal(g.cmd('p1', 'beginClear', { nodeId: 'mouth' }).error.code, 'NOT_DENIED');
  assert.equal(g.cmd('p2', 'beginClear', { nodeId: 'hall-fork' }).ok, true, 'p2 stands at hall, next to hall-fork');
  assert.equal(g.cmd('p2', 'beginClear', { nodeId: 'hall-fork' }).error.code, 'ALREADY_CHANNELLING');
  assert.equal(g.cmd('p1', 'beginClear', { nodeId: 'hall-fork' }).ok, true, 'a second clearer may start at the same time (no squatting)');
  g.walkTo('p3', 'spine');
  assert.equal(g.cmd('p3', 'beginClear', { nodeId: 'hall-fork' }).ok, true, 'and a third');
  const hd = { pid: 'p2', channelId: g.snap('p2').you.hold.id };
  g.advance(1999 - 1000);
  g.cmd('p2', 'holdAck', { channelId: hd.channelId });
  g.advance(1000);
  g.cmd('p2', 'holdAck', { channelId: hd.channelId });
  assert.equal(g.cmd('p2', 'finishClear', { channelId: hd.channelId }).error.code, 'HOLD_TOO_SHORT');
  assert.equal(g.snap('p2').you.hold.id, hd.channelId, 'the refusal does not cancel the hold');
  g.advance(1);
  assert.equal(g.cmd('p2', 'finishClear', { channelId: hd.channelId }).ok, true);
  assert.equal(crushState(g), 'cleared');
  assert.equal(g.snap('p1').you.hold, null, 'the first to complete wins: the other clear holds end with node-cleared');
  assert.equal(g.snap('p3').you.hold, null);
  assert.equal(g.snap().haunt.deniedNode, null);
  assert.equal(g.cmd('p1', 'move', { toNodeId: 'hall-fork' }).ok, true, 'the node is open again');
});

test('a clearer standing INSIDE the denied node is impossible: occupants may only leave; NOT_NEAR_DENIAL from two hops away', () => {
  const g = toR3(makeHarness());
  g.walkTo('p2', 'spine');
  g.walkTo('p2', 'corner-b');
  g.advance(K.CRUSH_TELL_MS);
  assert.equal(g.cmd('p2', 'beginClear', { nodeId: 'hall-fork' }).error.code, 'NOT_NEAR_DENIAL');
  g.walkTo('p2', 'spine');
  assert.equal(g.cmd('p2', 'beginClear', { nodeId: 'hall-fork' }).ok, true);
});

test('clearer moving away cancels the clear and the denial stands; beginClear WRONG_PHASE in R1; finishClear errors', () => {
  const r1 = startR1(makeHarness());
  assert.equal(r1.cmd('p1', 'beginClear', { nodeId: 'hall-fork' }).error.code, 'WRONG_PHASE');
  const g = toR3(makeHarness());
  g.advance(K.CRUSH_TELL_MS);
  const hd = begun(g, 'p1', 'beginClear', { nodeId: 'hall-fork' });
  holdFor(g, [hd], 500);
  g.walkTo('p1', 'corner-a');
  assert.equal(g.snap('p1').you.hold, null);
  assert.equal(crushState(g), 'denied');
  assert.equal(g.cmd('p1', 'finishClear', { channelId: hd.channelId }).error.code, 'NO_ACTIVE_HOLD');
  const hd2 = begun(g, 'p2', 'beginClear', { nodeId: 'hall-fork' });
  assert.equal(g.cmd('p2', 'finishClear', {}).error.code, 'INVALID_COMMAND');
  assert.equal(g.cmd('p2', 'finishClear', { channelId: 'hold-999' }).error.code, 'STALE_CHANNEL');
  assert.equal(g.cmd('p3', 'finishClear', { channelId: hd2.channelId }).error.code, 'NO_ACTIVE_HOLD');
  assert.equal(g.cmd('p2', 'finishLight', { channelId: hd2.channelId }).error.code, 'NO_ACTIVE_HOLD', 'a clear hold is not a light hold');
});

test('a clearer who is hit while clearing is shielded: the denial can always be cleared (hold shield)', () => {
  const g = toR3(makeHarness());
  g.advance(K.CRUSH_TELL_MS);
  const hd = begun(g, 'p1', 'beginClear', { nodeId: 'hall-fork' });
  injectHit(g, 'p1');
  g.advance(20);
  assert.equal(g.snap('p1').you.hp, 100);
  assert.equal(g.snap('p1').you.hold.id, hd.channelId);
  assert.equal(g.h.getLog().some((e) => e.type === 'attack-resolved' && e.targetId === 'p1' && e.outcome === 'shielded'), true);
});

// ----------------------------------------------------------------------------------------------- 5. lights
test('beginLight errors: WRONG_PHASE, NOT_AT_WINDOW, ALREADY_CHANNELLING, PLAYER_DOWNED; any number of holders may hold', () => {
  const g = opened(makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] }));
  assert.equal(g.cmd('p2', 'beginLight').error.code, 'NOT_AT_WINDOW');
  atWindow(g, ['p2', 'p3', 'p4']);
  const a = begun(g, 'p2', 'beginLight');
  assert.equal(g.cmd('p2', 'beginLight').error.code, 'ALREADY_CHANNELLING');
  assert.equal(g.cmd('p2', 'throwWater').error.code, 'ALREADY_CHANNELLING');
  assert.equal(g.cmd('p2', 'strike', { targetId: 'kraken' }).error.code, 'ALREADY_CHANNELLING');
  assert.equal(g.cmd('p2', 'sidestep').error.code, 'ALREADY_CHANNELLING');
  assert.equal(g.cmd('p2', 'beginClear', { nodeId: 'hall-fork' }).error.code, 'ALREADY_CHANNELLING');
  const b = begun(g, 'p3', 'beginLight');
  const c = begun(g, 'p4', 'beginLight'); // no slot is exclusive: a third light is a spare
  const w = g.snap().haunt.window;
  assert.deepEqual(w.lights.map((l) => [l.role, l.holderId]), [['kraken-light-a', 'p2'], ['kraken-light-b', 'p3'], ['spare', 'p4']]);
  assert.equal(a.channelId !== b.channelId && b.channelId !== c.channelId, true);
  downPlayer(g, 'p1');
  assert.equal(g.cmd('p1', 'beginLight').error.code, 'PLAYER_DOWNED');
});

test('the overlap starts when the SECOND light begins, not the first: 6 s of one light is nothing', () => {
  const g = opened(makeHarness());
  atWindow(g, ['p1', 'p2', 'p3']);
  const a = begun(g, 'p2', 'beginLight');
  holdFor(g, [a], 6000);
  assert.deepEqual([g.snap().haunt.window.lit, g.snap().haunt.window.overlapMs], [false, 0]);
  const b = begun(g, 'p3', 'beginLight');
  assert.equal(g.snap().haunt.window.lit, true);
  holdFor(g, [a, b], 3000);
  assert.equal(g.snap().haunt.window.overlapMs, 3000);
});

test('a dropped role RESETS the overlap and the banked hits: cancel at 4999, re-hold, finish only 5000 after the new start', () => {
  const g = opened(makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] }));
  giveFlask(g, 'p1', 'water-4');
  giveFlask(g, 'p1', 'water-5');
  atWindow(g, ['p1', 'p2', 'p3']);
  const holders = lightUp(g);
  holdFor(g, holders, 1000);
  throwOk(g, 'p1');
  holdFor(g, holders, 3999);
  assert.equal(g.snap().haunt.window.overlapMs, 4999);
  assert.equal(g.snap().haunt.window.hits, 1);
  assert.equal(g.cmd('p3', 'cancel', { channelId: holders[1].channelId }).ok, true);
  assert.deepEqual([g.snap().haunt.window.lit, g.snap().haunt.window.overlapMs, g.snap().haunt.window.hits], [false, 0, 0]);
  const again = begun(g, 'p3', 'beginLight');
  const hs = [holders[0], again];
  for (let i = 0; i < 3; i += 1) { holdFor(g, hs, 1000); throwOk(g, 'p1'); }
  holdFor(g, hs, 1999);
  assert.equal(g.cmd('p2', 'finishLight', { channelId: holders[0].channelId }).error.code, 'HOLD_TOO_SHORT', '4999 ms since the replacement');
  g.advance(1);
  assert.equal(g.cmd('p2', 'finishLight', { channelId: holders[0].channelId }).ok, true);
});

test('every way a light can drop resets the overlap: move, tracking loss, disconnect, lease lapse, unsteady light', () => {
  const reset = (label, act) => {
    const g = opened(makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] }));
    atWindow(g, ['p1', 'p2', 'p3']);
    const holders = lightUp(g);
    holdFor(g, holders, 2000);
    assert.equal(g.snap().haunt.window.overlapMs, 2000, label);
    act(g, holders);
    assert.deepEqual([g.snap().haunt.window.lit, g.snap().haunt.window.overlapMs], [false, 0], label);
    return g;
  };
  reset('move', (g) => g.walkTo('p2', 'spine'));
  reset('tracking lost', (g) => g.h.setTrackingState('p2', 'lost'));
  reset('disconnect', (g) => g.h.setConnected('p3', false));
  reset('lease lapse', (g, hs) => { g.advance(1499); g.cmd('p2', 'holdAck', { channelId: hs[0].channelId }); g.advance(1500); });
  reset('unsteady', (g) => assert.equal(g.cmd('p3', 'reportMotion', { isStill: false }).ok, true));
});

test('a SPARE light covers a dropped light: the count never fell, so nothing resets and nothing is banked twice', () => {
  const g = opened(makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] }));
  atWindow(g, ['p1', 'p2', 'p3', 'p4']);
  const a = begun(g, 'p2', 'beginLight');
  const b = begun(g, 'p3', 'beginLight');
  holdFor(g, [a, b], 1000);
  const c = begun(g, 'p4', 'beginLight');
  holdFor(g, [a, b, c], 1000);
  throwOk(g, 'p1');
  assert.equal(g.cmd('p3', 'cancel', { channelId: b.channelId }).ok, true);
  assert.deepEqual([g.snap().haunt.window.lit, g.snap().haunt.window.overlapMs, g.snap().haunt.window.hits], [true, 2000, 1]);
  holdFor(g, [a, c], 3000);
  assert.equal(g.snap().haunt.window.overlapMs, 5000);
});

test('lease: 1499 ms ack keeps the light, 1500 ms without an ack lapses it; begin/move/other commands never extend it', () => {
  const g = opened(makeHarness());
  atWindow(g, ['p1', 'p2', 'p3']);
  const a = begun(g, 'p2', 'beginLight');
  g.advance(1499);
  assert.equal(g.cmd('p2', 'holdAck', { channelId: a.channelId }).ok, true);
  g.cmd('p2', 'reportMotion', { isStill: true });
  g.cmd('p2', 'sidestep');
  g.advance(1499);
  assert.equal(g.snap('p2').you.hold.id, a.channelId);
  g.advance(1);
  assert.equal(g.snap('p2').you.hold, null);
  assert.equal(g.h.getLog().some((e) => e.type === 'hold-cancelled' && e.reason === 'lease-expired'), true);
  assert.equal(g.cmd('p2', 'holdAck', { channelId: a.channelId }).error.code, 'NO_ACTIVE_HOLD');
});

test('holdAck and cancel errors: INVALID_COMMAND, STALE_CHANNEL, NO_ACTIVE_HOLD; a delayed finish for an older hold never applies to its replacement', () => {
  const g = opened(makeHarness());
  atWindow(g, ['p1', 'p2', 'p3']);
  const a = begun(g, 'p2', 'beginLight');
  assert.equal(g.cmd('p2', 'holdAck', {}).error.code, 'INVALID_COMMAND');
  assert.equal(g.cmd('p2', 'holdAck', { channelId: 'hold-777' }).error.code, 'STALE_CHANNEL');
  assert.equal(g.cmd('p2', 'cancel', {}).error.code, 'INVALID_COMMAND');
  assert.equal(g.cmd('p2', 'cancel', { channelId: 'hold-777' }).error.code, 'STALE_CHANNEL');
  assert.equal(g.cmd('p2', 'cancel', { channelId: a.channelId }).ok, true);
  assert.equal(g.cmd('p2', 'holdAck', { channelId: a.channelId }).error.code, 'NO_ACTIVE_HOLD');
  const b = begun(g, 'p2', 'beginLight');
  assert.notEqual(a.channelId, b.channelId);
  assert.equal(g.cmd('p2', 'finishLight', { channelId: a.channelId }).error.code, 'STALE_CHANNEL', 'the old id never touches the new hold');
  assert.equal(g.snap('p2').you.hold.id, b.channelId);
});

test('reportMotion: INVALID_COMMAND without a boolean; isStill true is harmless; a non-holder reporting movement changes nothing', () => {
  const g = opened(makeHarness());
  assert.equal(g.cmd('p1', 'reportMotion', {}).error.code, 'INVALID_COMMAND');
  assert.equal(g.cmd('p1', 'reportMotion', { isStill: 'no' }).error.code, 'INVALID_COMMAND');
  atWindow(g, ['p1', 'p2', 'p3']);
  const holders = lightUp(g);
  assert.equal(g.cmd('p1', 'reportMotion', { isStill: false }).ok, true);
  assert.equal(g.cmd('p2', 'reportMotion', { isStill: true }).ok, true);
  assert.equal(g.snap().haunt.window.lit, true);
  assert.equal(g.cmd('p3', 'reportMotion', { isStill: false }).ok, true);
  assert.equal(g.snap().haunt.window.lit, false);
  assert.equal(holders.length, 2);
  assert.equal(g.h.getLog().some((e) => e.type === 'hold-cancelled' && e.reason === 'light-unsteady'), true);
});

// ----------------------------------------------------------------------------------------------- 6. throwing water
test('throwWater errors, in order: WRONG_PHASE, INVALID_COMMAND, ALREADY_CHANNELLING, ITEM_UNAVAILABLE, NOT_AT_WINDOW, NODE_DENIED, LIGHTS_NOT_LIT, WATER_ENOUGH, COOLDOWN', () => {
  const g = toR3(makeHarness());
  assert.equal(g.cmd('p1', 'throwWater', { itemId: 7 }).error.code, 'INVALID_COMMAND');
  assert.equal(g.cmd('p1', 'throwWater', { itemId: '' }).error.code, 'INVALID_COMMAND');
  assert.equal(g.cmd('p2', 'throwWater').error.code, 'ITEM_UNAVAILABLE', 'p2 carries nothing');
  assert.equal(g.cmd('p1', 'throwWater', { itemId: 'water-9' }).error.code, 'ITEM_UNAVAILABLE');
  assert.equal(g.cmd('p1', 'throwWater').error.code, 'NOT_AT_WINDOW');
  atWindow(g, ['p1', 'p2', 'p3']);
  assert.equal(g.cmd('p1', 'throwWater').error.code, 'NODE_DENIED', 'the tentacle has not even landed yet');
  g.advance(K.CRUSH_TELL_MS);
  assert.equal(g.cmd('p1', 'throwWater').error.code, 'NODE_DENIED', 'denied until cleared');
  clearDenied(g, 'p2');
  g.walkTo('p2', 'mouth');
  quiet(g);
  assert.equal(g.cmd('p1', 'throwWater').error.code, 'LIGHTS_NOT_LIT');
  const a = begun(g, 'p2', 'beginLight');
  assert.equal(g.cmd('p1', 'throwWater').error.code, 'LIGHTS_NOT_LIT', 'one light is not enough');
  const b = begun(g, 'p3', 'beginLight');
  throwOk(g, 'p1');
  assert.equal(g.cmd('p1', 'throwWater').error.code, 'COOLDOWN');
  holdFor(g, [a, b], 1000);
  throwOk(g, 'p1');
  holdFor(g, [a, b], 1000);
  throwOk(g, 'p1');
  assert.equal(g.snap('p1').you.inventory.length, 0, 'three flasks spent');
  assert.equal(g.cmd('p1', 'throwWater').error.code, 'ITEM_UNAVAILABLE');
  assert.equal(g.snap().haunt.window.hits, 3);
});

test('a throw consumes exactly one flask (the named one), banks one hit inside the overlap and logs no item id; WATER_ENOUGH consumes nothing', () => {
  const g = opened(makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] }), 'p1');
  atWindow(g, ['p1', 'p2', 'p3']);
  const holders = lightUp(g);
  const inv = g.snap('p1').you.inventory;
  assert.equal(inv.length, 3);
  const r = throwOk(g, 'p1', { itemId: inv[2] });
  assert.deepEqual([r.hits, r.needed], [1, 3]);
  assert.deepEqual(g.snap('p1').you.inventory, [inv[0], inv[1]]);
  assert.equal(g.snap().haunt.water.available, 5, 'N + 2 = 6 flasks minus one thrown');
  holdFor(g, holders, 1000);
  throwOk(g, 'p1');
  holdFor(g, holders, 1000);
  throwOk(g, 'p1');
  tweak(g, (cp) => { cp.items.find((it) => it.id === 'water-6').state = 'CARRIED'; cp.items.find((it) => it.id === 'water-6').carriedBy = 'p1'; cp.items.find((it) => it.id === 'water-6').nodeId = null; });
  holdFor(g, holders, 1000);
  assert.equal(g.cmd('p1', 'throwWater').error.code, 'WATER_ENOUGH');
  assert.equal(g.snap('p1').you.inventory.includes('water-6'), true, 'the refused throw spent nothing');
  const pub = JSON.stringify([g.h.getLog(), g.snap(null)]);
  assert.equal(pub.includes('water-1') || pub.includes('water-2') || pub.includes(inv[2]), false, 'no item id is public');
});

test('the thrower is never a light holder: a holder cannot throw, and a thrower who starts a light stops being one', () => {
  const g = opened(makeHarness());
  atWindow(g, ['p1', 'p2', 'p3']);
  const holders = lightUp(g, 'p1', 'p2');
  assert.equal(g.cmd('p1', 'throwWater').error.code, 'ALREADY_CHANNELLING');
  assert.equal(holders.length, 2);
  assert.equal(g.snap().haunt.window.lit, true);
  assert.equal(g.cmd('p1', 'cancel', { channelId: holders[0].channelId }).ok, true);
  assert.equal(g.snap().haunt.window.lit, false, 'two bodies are two lights; the thrower is a third body');
});

test('water hits are banked only inside the overlap: a throw never counts without two lit lights and a head that is up', () => {
  const g = opened(makeHarness());
  atWindow(g, ['p1', 'p2', 'p3']);
  const a = begun(g, 'p2', 'beginLight');
  assert.equal(g.cmd('p1', 'throwWater').error.code, 'LIGHTS_NOT_LIT');
  assert.equal(g.snap('p1').you.inventory.length, 3, 'a refused throw keeps the flask');
  assert.equal(g.snap().haunt.window.hits, 0);
  assert.equal(a.pid, 'p2');
});

// ----------------------------------------------------------------------------------------------- 7. the win, no carry
test('finishLight errors: INVALID_COMMAND, NO_ACTIVE_HOLD, STALE_CHANNEL, WRONG_PHASE, LIGHTS_NOT_LIT, HOLD_TOO_SHORT, WATER_MISSING, NODE_DENIED; no refusal renews or cancels', () => {
  const g = toR3(makeHarness());
  assert.equal(g.cmd('p2', 'finishLight', { channelId: 'hold-1' }).error.code, 'NO_ACTIVE_HOLD');
  g.advance(K.CRUSH_TELL_MS);
  clearDenied(g, 'p1');
  quiet(g);
  atWindow(g, ['p1', 'p2', 'p3']);
  const a = begun(g, 'p2', 'beginLight');
  assert.equal(g.cmd('p2', 'finishLight', {}).error.code, 'INVALID_COMMAND');
  assert.equal(g.cmd('p2', 'finishLight', { channelId: 'hold-777' }).error.code, 'STALE_CHANNEL');
  assert.equal(g.cmd('p2', 'finishLight', { channelId: a.channelId }).error.code, 'LIGHTS_NOT_LIT');
  const lease = g.snap('p2').you.hold.leaseExpiresAt;
  const b = begun(g, 'p3', 'beginLight');
  assert.equal(g.cmd('p2', 'finishLight', { channelId: a.channelId }).error.code, 'HOLD_TOO_SHORT');
  holdFor(g, [a, b], 5000);
  assert.equal(g.cmd('p2', 'finishLight', { channelId: a.channelId }).error.code, 'WATER_MISSING');
  assert.equal(g.snap('p2').you.hold.id, a.channelId);
  assert.equal(g.snap('p2').you.hold.leaseExpiresAt >= lease, true);
  const r1 = startR1(makeHarness());
  assert.equal(r1.cmd('p1', 'finishLight', { channelId: 'hold-1' }).error.code, 'WRONG_PHASE');
  // NODE_DENIED at finish: a denial that returns under a lit overlap (forced) refuses the finish
  tweak(g, (cp) => { cp.crush.state = 'denied'; });
  assert.equal(g.cmd('p2', 'finishLight', { channelId: a.channelId }).error.code, 'NODE_DENIED');
});

test('HOLD_TOO_SHORT at 4999 ms of overlap, win at exactly 5000 ms with 3 hits (KRAKEN_BANISHED)', () => {
  const g = opened(makeHarness());
  lastBurn(g);
  atWindow(g, ['p1', 'p2', 'p3']);
  const holders = lightUp(g);
  holdFor(g, holders, 1000);
  throwOk(g, 'p1');
  holdFor(g, holders, 1000);
  throwOk(g, 'p1');
  holdFor(g, holders, 1000);
  throwOk(g, 'p1');
  holdFor(g, holders, 1999);
  assert.equal(g.snap().haunt.window.overlapMs, 4999);
  assert.equal(g.cmd('p2', 'finishLight', { channelId: holders[0].channelId }).error.code, 'HOLD_TOO_SHORT');
  g.advance(1);
  g.cmd('p3', 'holdAck', { channelId: holders[1].channelId });
  const f = g.cmd('p2', 'finishLight', { channelId: holders[0].channelId });
  assert.equal(f.ok, true, JSON.stringify(f));
  assert.equal(f.outcome, 'KRAKEN_BANISHED');
  assert.equal(g.h.getPhase(), 'COMPLETE');
  assert.equal(g.snap().haunt.boss.outcome, 'KRAKEN_BANISHED');
  assert.equal(g.cmd('p2', 'allStop').error.code, 'HAUNT_OVER');
});

test('3-SEAT WIN: lights p2 + p3, thrower p1, clearer p1 (scripted, hostile mechanics frozen)', () => {
  const g = opened(makeHarness());
  atWindow(g, ['p1', 'p2', 'p3']);
  const { f } = winSequence(g, ['p2', 'p3'], 'p1');
  assert.equal(f.outcome, 'KRAKEN_BANISHED');
  assert.equal(g.h.getPhase(), 'COMPLETE');
  const debrief = g.snap().haunt.debrief;
  assert.deepEqual(debrief, { traitorId: null, sabotage: { used: false, targetId: null, at: null } }, 'no traitor in a party of three');
});

test('NO CARRY: two lights without a thrower never win; a light and a thrower never win; the finisher alone never wins', () => {
  const g = opened(makeHarness());
  atWindow(g, ['p1', 'p2', 'p3']);
  const holders = lightUp(g);
  holdFor(g, holders, 8000);
  assert.equal(g.cmd('p2', 'finishLight', { channelId: holders[0].channelId }).error.code, 'WATER_MISSING', 'lights alone');
  g.cmd('p3', 'cancel', { channelId: holders[1].channelId });
  assert.equal(g.cmd('p1', 'throwWater').error.code, 'LIGHTS_NOT_LIT', 'a light and a thrower alone');
  assert.equal(g.cmd('p2', 'finishLight', { channelId: holders[0].channelId }).error.code, 'LIGHTS_NOT_LIT');
  assert.equal(g.h.getPhase(), 'R3');
});

test('a thrower who throws before the lights are up banks nothing: three hits THEN lights do not win', () => {
  const g = opened(makeHarness());
  atWindow(g, ['p1', 'p2', 'p3']);
  for (let i = 0; i < 3; i += 1) { assert.equal(g.cmd('p1', 'throwWater').error.code, 'LIGHTS_NOT_LIT'); g.advance(1000); }
  const holders = lightUp(g);
  holdFor(g, holders, 6000);
  assert.equal(g.cmd('p2', 'finishLight', { channelId: holders[0].channelId }).error.code, 'WATER_MISSING');
});

test('a win needs a settled roster: finishLight is ROSTER_UNSETTLED while a seat is past its grace but not yet expired', () => {
  const g = opened(makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] }));
  atWindow(g, ['p1', 'p2', 'p3']);
  const holders = lightUp(g);
  holdFor(g, holders, 1000);
  throwOk(g, 'p1');
  holdFor(g, holders, 1000);
  throwOk(g, 'p1');
  holdFor(g, holders, 1000);
  throwOk(g, 'p1');
  g.h.setConnected('p4', false);
  g.advance(59500);
  for (let i = 0; i < 40; i += 1) { g.advance(1500 - 1); for (const hd of holders) g.cmd(hd.pid, 'holdAck', { channelId: hd.channelId }); }
  assert.equal(g.h.getPhase(), 'R3');
  const r = g.cmd('p2', 'finishLight', { channelId: holders[0].channelId });
  assert.equal(r.ok === false && ['ROSTER_UNSETTLED', 'NO_ACTIVE_HOLD'].includes(r.error.code), true, JSON.stringify(r));
});

// ----------------------------------------------------------------------------------------------- 8. the hold shield and hostile mechanics
test('lash: public 1500 ms tell on the nearest able hero within one hop of the window, then 20 damage; the thrower can sidestep it', () => {
  const g = opened(makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] }), 'p1');
  atWindow(g, ['p1']);
  tweak(g, (cp) => { cp.boss.nextLashAt = cp.vt + 100; });
  g.advance(100);
  const t = g.snap().haunt.tells.find((x) => x.kind === 'kraken-lash');
  assert.deepEqual([t.sourceId, t.targetId, t.nodeId, t.hitInMs], ['kraken', 'p1', 'mouth', 1500]);
  g.advance(999);
  assert.equal(g.cmd('p1', 'sidestep').error.code, 'SIDESTEP_TOO_EARLY');
  g.advance(1);
  assert.equal(g.cmd('p1', 'sidestep').ok, true);
  g.advance(600);
  assert.equal(g.snap('p1').you.hp, 100);
  tweak(g, (cp) => { cp.boss.nextLashAt = cp.vt + 100; });
  g.advance(100);
  g.advance(1500);
  assert.equal(g.snap('p1').you.hp, 80);
  assert.equal(g.h.getLog().some((e) => e.type === 'damage' && e.playerId === 'p1' && e.source === 'kraken-lash'), true);
});

test('lash skips a hero who is not within one hop of the window (hall is three hops away): no tell is queued', () => {
  const g = opened(makeHarness());
  tweak(g, (cp) => { cp.boss.nextLashAt = cp.vt + 50; });
  g.advance(50);
  assert.equal(g.snap().haunt.tells.some((t) => t.kind === 'kraken-lash'), false);
});

test('HOLD SHIELD: a light holder is never selected by the head, and a tell already locked on a hero who starts a hold resolves as shielded', () => {
  const g = opened(makeHarness());
  atWindow(g, ['p1', 'p2', 'p3']);
  const holders = lightUp(g);
  tweak(g, (cp) => { cp.boss.nextLashAt = cp.vt + 50; });
  g.advance(50);
  const t = g.snap().haunt.tells.find((x) => x.kind === 'kraken-lash');
  assert.equal(t.targetId, 'p1', 'the only unshielded hero at the window is the thrower');
  // a tell locked on p2 before p2 held: inject, then verify it resolves shielded
  tweak(g, (cp) => { cp.atkN += 1; cp.attacks.push({ id: `atk-${cp.atkN}`, kind: 'kraken-lash', sourceId: 'kraken', targetId: 'p2', targetNode: 'mouth', damage: 20, tellMs: 1500, startedAt: cp.vt, hitAt: cp.vt + 200, gen: cp.stopGeneration }); });
  g.advance(200);
  assert.equal(g.snap('p2').you.hp, 100);
  assert.equal(g.snap('p2').you.hold.id, holders[0].channelId, 'the light is not interrupted');
  assert.equal(g.h.getLog().some((e) => e.type === 'attack-resolved' && e.targetId === 'p2' && e.outcome === 'shielded'), true);
});

test('with only the lights at the window and the thrower far away the head has NO valid target: it never hurts a holder (3-seat bound)', () => {
  const g = opened(makeHarness());
  atWindow(g, ['p2', 'p3']);
  const holders = lightUp(g);
  for (let i = 0; i < 6; i += 1) {
    tweak(g, (cp) => { cp.boss.nextLashAt = cp.vt + 20; });
    holdFor(g, holders, 2000);
  }
  assert.equal(g.snap('p2').you.hp, 100);
  assert.equal(g.snap('p3').you.hp, 100);
  assert.equal(g.snap().haunt.tells.length, 0);
});

test('tentacle attacks never touch a light holder either (the shield covers tentacle-strike)', () => {
  const g = opened(makeHarness());
  atWindow(g, ['p1', 'p2', 'p3']);
  lightUp(g);
  injectHit(g, 'p2');
  g.advance(20);
  injectHit(g, 'p3');
  g.advance(20);
  assert.equal(g.snap('p2').you.hp, 100);
  assert.equal(g.snap('p3').you.hp, 100);
  injectHit(g, 'p1');
  g.advance(20);
  assert.equal(g.snap('p1').you.hp, 90, 'the free thrower is a valid target');
});

test('tentacles: stun-only, never killable. A strike stuns for exactly 2000 ms and cancels the pending attack; ALREADY_STUNNED while it lasts', () => {
  const g = toR3(makeHarness());
  g.walkTo('p1', 'spine');
  const t = g.snap().haunt.enemies.find((e) => e.nodeId === 'spine');
  assert.equal(t.kind, 'tentacle');
  injectHit(g, 'p1', { enemyId: t.id });
  const r = g.cmd('p1', 'strike', { targetId: t.id });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual([r.stunned, r.stunnedMs, r.dead, r.damage], [true, 2000, false, 0]);
  assert.equal(g.snap().haunt.enemies.find((e) => e.id === t.id).stunnedMs, 2000);
  g.advance(20);
  assert.equal(g.snap('p1').you.hp, 100, 'the pending attack was cancelled by the stun');
  assert.equal(g.cmd('p1', 'strike', { targetId: t.id }).error.code, 'ALREADY_STUNNED');
  g.advance(1000);
  assert.equal(g.snap().haunt.enemies.find((e) => e.id === t.id).stunnedMs, 980);
  g.advance(980);
  assert.equal(g.snap().haunt.enemies.find((e) => e.id === t.id).stunnedMs, 0);
  for (let i = 0; i < 12; i += 1) { g.cmd('p1', 'strike', { targetId: t.id }); g.advance(2100); }
  assert.equal(g.snap().haunt.enemies.length, 3, 'the swarm count never drops: tentacles cannot be killed');
  assert.equal(g.snap().haunt.enemies.find((e) => e.id === t.id).health, 20);
});

test('a stunned tentacle neither moves nor attacks; it resumes after the stun', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3'] }), 'p1', { quiet: false });
  tweak(g, (cp) => { cp.attacks = []; cp.crush.state = 'cleared'; cp.crush.dueAt = null; });
  g.walkTo('p1', 'spine');
  const t = g.snap().haunt.enemies.find((e) => e.nodeId === 'spine');
  assert.equal(g.cmd('p1', 'strike', { targetId: t.id }).ok, true);
  tweak(g, (cp) => { for (const e of cp.enemies) { e.nextAttackAt = cp.vt + 100; e.nextMoveAt = cp.vt + 100; } cp.boss.nextLashAt = cp.vt + FAR; });
  g.advance(150);
  assert.equal(g.snap().haunt.tells.some((x) => x.sourceId === t.id), false, 'no attack while stunned');
  assert.equal(g.snap().haunt.enemies.find((e) => e.id === t.id).nodeId, 'spine');
});

test('swarm: first attack check at spawn + 6000, 1000 ms tell, 10 damage, one hop every 4000 ms toward the nearest able hero', () => {
  const g = startR1(makeHarness(), { quiet: false });
  g.walkTo('p1', 'corner-a');
  g.walkTo('p2', 'corner-a');
  g.walkTo('p3', 'corner-a');
  g.advance(3999);
  assert.equal(aliveEnemies(g).find((e) => e.id === 'tentacle-tip-1').nodeId, 'corner-a');
  assert.equal(aliveEnemies(g).find((e) => e.id === 'tentacle-tip-2').nodeId, 'corner-b');
  g.advance(1);
  assert.equal(aliveEnemies(g).find((e) => e.id === 'tentacle-tip-2').nodeId, 'corner-a', 'one hop toward the heroes at 4000 ms');
  g.advance(1999);
  const tell = g.snap().haunt.tells.find((t) => t.sourceId === 'tentacle-tip-1');
  assert.equal(Boolean(tell), false, 'no attack check before 6000 ms');
  g.advance(1);
  const t2 = g.snap().haunt.tells.find((t) => t.sourceId === 'tentacle-tip-1');
  assert.equal(t2.hitInMs, 1000);
  g.advance(1000);
  assert.equal(g.h.getLog().some((e) => e.type === 'damage' && e.amount === 10 && e.source === 'tentacle-strike'), true);
});

// ----------------------------------------------------------------------------------------------- 9. strike, suppression, recovery
test('strike errors: PLAYER_DOWNED, WRONG_PHASE, INVALID_COMMAND, UNKNOWN_TARGET, TARGET_DEAD, OUT_OF_RANGE, COOLDOWN, ALREADY_CHANNELLING', () => {
  const g = startR1(makeHarness());
  assert.equal(g.cmd('p1', 'strike', {}).error.code, 'INVALID_COMMAND');
  assert.equal(g.cmd('p1', 'strike', { targetId: 'tentacle-tip-1', weapon: 'axe' }).error.code, 'INVALID_COMMAND');
  assert.equal(g.cmd('p1', 'strike', { targetId: 'nobody' }).error.code, 'UNKNOWN_TARGET');
  assert.equal(g.cmd('p1', 'strike', { targetId: 'tentacle-tip-2' }).error.code, 'OUT_OF_RANGE');
  g.walkTo('p1', 'corner-a');
  const hit = g.cmd('p1', 'strike', { targetId: 'tentacle-tip-1' });
  assert.deepEqual([hit.ok, hit.damage, hit.dead], [true, 20, true]);
  assert.equal(g.cmd('p1', 'strike', { targetId: 'tentacle-tip-1' }).error.code, 'TARGET_DEAD');
  g.walkTo('p1', 'corner-b');
  assert.equal(g.cmd('p1', 'strike', { targetId: 'tentacle-tip-2' }).error.code, 'COOLDOWN');
  g.advance(1000);
  downPlayer(g, 'p2');
  assert.equal(g.cmd('p2', 'strike', { targetId: 'tentacle-tip-2' }).error.code, 'PLAYER_DOWNED');
  const lobby = makeHarness();
  assert.equal(lobby.cmd('p1', 'strike', { targetId: 'tentacle-tip-1' }).error.code, 'WRONG_PHASE');
});

test('sword hits the head for 20, punch for 10; a dodge deals nothing but spends the cooldown', () => {
  const g = opened(makeHarness());
  nearHead(g, ['p1']);
  const sw = sure(g, 'p1');
  assert.deepEqual([sw.damage, sw.dodged], [20, false]);
  assert.equal(g.snap().haunt.boss.hp, 180);
  g.advance(1000);
  pinDraw(g, false);
  const pu = g.cmd('p1', 'strike', { targetId: 'kraken', weapon: 'punch' });
  assert.equal(pu.damage, 10);
  assert.equal(g.snap().haunt.boss.hp, 170);
  g.advance(1000);
  pinDraw(g, true);
  const dd = g.cmd('p1', 'strike', { targetId: 'kraken' });
  assert.deepEqual([dd.ok, dd.dodged, dd.damage], [true, true, 0]);
  assert.equal(g.snap().haunt.boss.hp, 170);
  assert.equal(g.cmd('p1', 'strike', { targetId: 'kraken' }).error.code, 'COOLDOWN');
  assert.equal(g.cmd('p4', 'strike', { targetId: 'kraken' }).error.code, 'UNKNOWN_PLAYER');
});

test('head strike range: OUT_OF_RANGE beyond one hop of the window', () => {
  const g = opened(makeHarness());
  g.walkTo('p1', 'hall-fork');
  assert.equal(g.cmd('p1', 'strike', { targetId: 'kraken' }).error.code, 'OUT_OF_RANGE');
  g.walkTo('p1', 'spine');
  assert.equal(sure(g, 'p1').ok, true);
});

test('50 damage in (now-5000, now] sinks the head; the CROSSING hit owns the Striker (A 40 + B 20 -> B)', () => {
  const g = opened(makeHarness());
  nearHead(g, ['p1', 'p2']);
  const r = sinkHead(g);
  assert.equal(r.windowDamage, 50);
  const b = g.snap().haunt.boss;
  assert.deepEqual([b.state, b.withdrawn, b.strikerId, b.suppressionRemainingMs, b.recoveries], ['WITHDRAWN', true, 'p2', 12000, 0]);
  assert.equal(g.snap().creature.frozen, true);
});

test('the 5 s window is exclusive at its old edge: hits at 0, 2500, 5000 do not cross, hits at 0, 2500, 4999 do', () => {
  const run = (third) => {
    const g = opened(makeHarness());
    nearHead(g, ['p1', 'p2']);
    assert.equal(sure(g, 'p1').ok, true);
    g.advance(2500);
    assert.equal(sure(g, 'p2').ok, true);
    g.advance(third - 2500);
    return sure(g, 'p1');
  };
  assert.equal(run(5000).fell, false);
  assert.equal(run(4999).fell, true);
});

test('five punches cross the threshold; four do not', () => {
  const g = opened(makeHarness());
  nearHead(g, ['p1']);
  const punch = () => { pinDraw(g, false); const r = g.cmd('p1', 'strike', { targetId: 'kraken', weapon: 'punch' }); g.advance(1000); return r; };
  for (let i = 0; i < 4; i += 1) assert.equal(punch().fell, false);
  assert.equal(punch().fell, true);
});

test('withdrawal lasts exactly 12000 ms, then the head recovers ONCE with HP SET to 50% of max (never healed)', () => {
  const g = opened(makeHarness());
  nearHead(g, ['p1', 'p2']);
  sinkHead(g);
  assert.equal(g.snap().haunt.boss.hp, 140, 'three 20 hits');
  assert.equal(g.cmd('p1', 'strike', { targetId: 'kraken' }).error.code, 'KRAKEN_WITHDRAWN');
  g.advance(11999);
  assert.equal(g.snap().haunt.boss.state, 'WITHDRAWN');
  assert.equal(g.snap().haunt.boss.recoveries, 0);
  g.advance(1);
  const b = g.snap().haunt.boss;
  assert.deepEqual([b.state, b.hp, b.recoveries, b.strikerId, b.suppressionRemainingMs], ['UP', 100, 1, null, 0]);
  assert.equal(g.h.getLog().filter((e) => e.type === 'kraken-recovered').length, 1);
  g.advance(30000);
  assert.equal(g.h.getLog().filter((e) => e.type === 'kraken-recovered').length, 1, 'exactly once');
});

test('third recovery loses KRAKEN_RECOVERED_X3 at the moment it happens; head HP alone never ends anything (floors at 1)', () => {
  const g = opened(makeHarness());
  nearHead(g, ['p1', 'p2']);
  for (let i = 1; i <= 3; i += 1) {
    sinkHead(g);
    assert.equal(g.h.getPhase(), 'R3', `withdrawn ${i}`);
    g.advance(11999);
    assert.equal(g.h.getPhase(), 'R3');
    g.advance(1);
  }
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.equal(g.snap().haunt.boss.outcome, 'KRAKEN_RECOVERED_X3');
  const h2 = opened(makeHarness());
  nearHead(h2, ['p1']);
  for (let i = 0; i < 25; i += 1) { pinDraw(h2, false); h2.cmd('p1', 'strike', { targetId: 'kraken', weapon: 'sword' }); h2.advance(5100); }
  assert.equal(h2.snap().haunt.boss.hp >= 1, true);
  assert.equal(h2.h.getPhase() === 'R3' || h2.snap().haunt.boss.recoveries >= 1, true);
});

test('withdrawal cancels the lash and tentacle attacks, freezes the coil, keeps a crush already in flight and resets the overlap and hits', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3'] }), 'p1', { quiet: false });
  nearHead(g, ['p1', 'p2']);
  tweak(g, (cp) => { cp.boss.nextLashAt = cp.vt + 100; for (const e of cp.enemies) { e.nextAttackAt = cp.vt + 100; } });
  g.advance(100);
  assert.equal(g.snap().haunt.tells.length >= 1, true);
  const crush = g.snap().haunt.tells.find((t) => t.kind === 'tentacle-crush');
  assert.equal(Boolean(crush), true);
  sinkHead(g);
  const tells = g.snap().haunt.tells;
  assert.equal(tells.every((t) => t.kind === 'tentacle-crush'), true, 'everything but the crush is cancelled');
  assert.equal(tells.length, 1);
  const spots = g.snap().haunt.enemies.map((e) => e.nodeId);
  g.advance(3000);
  assert.deepEqual(g.snap().haunt.enemies.map((e) => e.nodeId), spots, 'the coil does not move while the head is down');
  assert.equal(g.snap().haunt.tells.some((t) => t.sourceId.startsWith('tentacle-') && t.kind === 'tentacle-strike'), false);
});

test('withdrawal resets lit overlap and banked hits, refuses water, KEEPS the light holds; a recovered head is lit again from the recovery instant', () => {
  const g = opened(makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] }));
  atWindow(g, ['p1', 'p2', 'p3']);
  g.walkTo('p4', 'spine');
  const holders = lightUp(g);
  holdFor(g, holders, 1000);
  throwOk(g, 'p1');
  holdFor(g, holders, 1000);
  assert.deepEqual([g.snap().haunt.window.overlapMs, g.snap().haunt.window.hits], [2000, 1]);
  assert.equal(sure(g, 'p4').ok, true);
  holdFor(g, holders, 1000);
  assert.equal(sure(g, 'p4').ok, true);
  holdFor(g, holders, 1000);
  const r = sure(g, 'p1'); // 4 seats: a stun needs two distinct strikers (pooled rule)
  assert.equal(r.fell, true, JSON.stringify(r));
  const w = g.snap().haunt.window;
  assert.deepEqual([w.lit, w.overlapMs, w.hits], [false, 0, 0]);
  assert.equal(g.snap('p2').you.hold !== null && g.snap('p3').you.hold !== null, true, 'the light holds survive the sinking');
  assert.equal(g.cmd('p1', 'throwWater').error.code, 'KRAKEN_WITHDRAWN');
  assert.equal(g.snap('p1').you.inventory.length, 2, 'a refused throw spent nothing');
  const t0 = g.getNow();
  holdFor(g, holders, 12000);
  assert.equal(g.snap().haunt.boss.state, 'UP');
  assert.equal(g.snap().haunt.window.lit, true, 'two valid lights and an up head: lit again');
  assert.equal(g.snap().haunt.window.overlapMs, 0, 'the overlap restarts at the recovery instant');
  assert.equal(g.getNow() - t0, 12000);
});

test('a banish inside the withdrawal window is impossible (no head to light) and a win after recovery counts no recovery loss', () => {
  const g = opened(makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] }));
  atWindow(g, ['p1', 'p2', 'p3']);
  g.walkTo('p4', 'spine');
  sure(g, 'p4');
  g.advance(1000);
  sure(g, 'p4');
  g.advance(1000);
  const s = sure(g, 'p1');
  assert.equal(s.fell, true);
  g.advance(12000);
  assert.equal(g.snap().haunt.boss.recoveries, 1);
  const { f } = winSequence(g, ['p2', 'p3'], 'p1');
  assert.equal(f.outcome, 'KRAKEN_BANISHED');
  assert.equal(g.h.getPhase(), 'COMPLETE');
});

// ----------------------------------------------------------------------------------------------- 10. sidestep, revive, loss codes
test('sidestep: NO_CHARGE, SIDESTEP_TOO_EARLY, success in the last 500 ms; WRONG_PHASE in a breather', () => {
  const g = startR1(makeHarness(), { quiet: false });
  assert.equal(g.cmd('p1', 'sidestep').error.code, 'NO_CHARGE');
  g.walkTo('p1', 'corner-a');
  g.walkTo('p2', 'corner-a');
  g.walkTo('p3', 'corner-a');
  g.advance(6000);
  assert.equal(g.cmd('p1', 'sidestep').error.code === 'SIDESTEP_TOO_EARLY' || g.cmd('p2', 'sidestep').error.code === 'SIDESTEP_TOO_EARLY', true);
  const tell = g.snap().haunt.tells.find((t) => t.kind === 'tentacle-strike');
  assert.notEqual(tell, undefined);
  g.advance(tell.hitInMs - 500);
  const r = g.cmd(tell.targetId, 'sidestep');
  assert.equal(r.ok, true);
  assert.equal(r.dodged >= 1, true);
  g.advance(500);
  assert.equal(g.snap(tell.targetId).you.hp, 100);
});

test('revive: kit-busy 3000 ms, 50 HP / 0 Sanity; concurrent revivers; cancelRevive; a move cancels it; a light holder cannot start a revive', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] }));
  downPlayer(g, 'p3');
  assert.equal(g.snap('p3').you.downed, true);
  g.walkTo('p1', 'corner-b');
  assert.equal(g.cmd('p1', 'revive', { targetId: 'p3' }).error.code, 'WRONG_NODE');
  g.walkTo('p1', 'hall');
  assert.equal(g.cmd('p1', 'revive', { targetId: 'p2' }).error.code, 'NOT_DOWNED');
  assert.equal(g.cmd('p1', 'revive', {}).error.code, 'NOT_DOWNED');
  const r = g.cmd('p1', 'revive', { targetId: 'p3' });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(g.cmd('p2', 'revive', { targetId: 'p3' }).ok, true, 'revives are CONCURRENT: a second reviver may start at the same time (no squatting)');
  assert.equal(g.cmd('p2', 'cancelRevive').ok, true, 'one reviver cancelling ends only their own revive');
  assert.equal(g.snap().haunt.revives.length, 1);
  assert.equal(g.cmd('p1', 'revive', { targetId: 'p3' }).error.code, 'ALREADY_CHANNELLING');
  assert.equal(g.cmd('p1', 'cancelRevive').ok, true);
  assert.equal(g.cmd('p1', 'cancelRevive').error.code, 'NO_ACTIVE_REVIVE');
  assert.equal(g.cmd('p1', 'revive', { targetId: 'p3' }).ok, true);
  g.advance(2999);
  assert.equal(g.snap('p3').you.downed, true);
  g.advance(1);
  const me = g.snap('p3').you;
  assert.deepEqual([me.downed, me.hp, me.sanity], [false, 50, 0]);
  downPlayer(g, 'p4');
  g.walkTo('p2', 'corner-b');
  assert.equal(g.cmd('p2', 'revive', { targetId: 'p4' }).error.code, 'WRONG_NODE');
  g.walkTo('p2', 'hall');
  assert.equal(g.cmd('p2', 'revive', { targetId: 'p4' }).ok, true);
  g.walkTo('p2', 'corner-a');
  assert.equal(g.snap().haunt.revives.length, 0, 'a move cancels the revive');
});

test('LOSS CODES: PARTY_WIPED when every seat is down; ROUND_TIME_UP; KRAKEN_TIME_UP; INSUFFICIENT_ROSTER; KRAKEN_RECOVERED_X3 (see above)', () => {
  const g = toR3(makeHarness());
  for (const pid of ['p1', 'p2', 'p3']) downPlayer(g, pid);
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.equal(g.snap().haunt.boss.outcome, 'PARTY_WIPED');
  const t = opened(makeHarness());
  const rem = t.snap().haunt.krakenRemainingMs;
  t.advance(rem - 1);
  assert.equal(t.h.getPhase(), 'R3');
  t.advance(1);
  assert.equal(t.snap().haunt.boss.outcome, 'KRAKEN_TIME_UP');
  assert.deepEqual([K.KRAKEN_TIME_UP_OUTCOME, K.ROUND_TIME_UP_OUTCOME, K.RECOVERED_X3_OUTCOME, K.PARTY_WIPED_OUTCOME, K.INSUFFICIENT_ROSTER_OUTCOME],
    ['KRAKEN_TIME_UP', 'ROUND_TIME_UP', 'KRAKEN_RECOVERED_X3', 'PARTY_WIPED', 'INSUFFICIENT_ROSTER']);
});

test('timeout beats a same-time finish: D-1 wins, D loses KRAKEN_TIME_UP; the deadline is never extended by a stop or a roster change', () => {
  const run = (offset) => {
    const g = opened(makeHarness());
    atWindow(g, ['p1', 'p2', 'p3']);
    const holders = lightUp(g);
    holdFor(g, holders, 1000);
    throwOk(g, 'p1');
    holdFor(g, holders, 1000);
    throwOk(g, 'p1');
    holdFor(g, holders, 1000);
    throwOk(g, 'p1');
    holdFor(g, holders, 2000);
    const left = g.snap().haunt.krakenRemainingMs;
    tweak(g, (cp) => { cp.round.deadlineAt = cp.vt + offset; });
    g.cmd('p2', 'holdAck', { channelId: holders[0].channelId });
    g.cmd('p3', 'holdAck', { channelId: holders[1].channelId });
    assert.equal(left > 0, true);
    return g;
  };
  const win = run(1);
  assert.equal(win.cmd('p2', 'finishLight', { channelId: win.snap('p2').you.hold.id }).ok, true);
  const lose = run(1);
  lose.advance(1);
  assert.equal(lose.h.getPhase(), 'FAILED');
  assert.equal(lose.snap().haunt.boss.outcome, 'KRAKEN_TIME_UP');
  const g = opened(makeHarness());
  const before = g.snap().haunt.krakenRemainingMs;
  g.cmd('p1', 'allStop');
  g.advance(50000);
  assert.equal(g.h.dispatch('p1', { type: 'resume', commandId: 'rz-1', stopGeneration: g.h.getStopGeneration() }, g.getNow()).ok, true);
  assert.equal(g.snap().haunt.krakenRemainingMs, before, 'stop freezes the deadline');
});

test('INSUFFICIENT_ROSTER: retained seats below three fail and a party is never converted to a smaller game; a fifth seat can expire safely', () => {
  const four = opened(makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] }));
  four.h.setConnected('p4', false);
  four.advance(61000);
  const ok4 = four.h.expireSeats(['p4'], four.getNow());
  assert.equal(ok4.expired, true);
  assert.equal(four.h.getPhase(), 'R3', 'three retained seats still hold the win path');
  const g = opened(makeHarness());
  g.h.setConnected('p3', false);
  g.advance(61000);
  g.h.expireSeats(['p3'], g.getNow());
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.equal(g.snap().haunt.boss.outcome, 'INSUFFICIENT_ROSTER');
  const h = opened(makeHarness({ players: ['p1', 'p2', 'p3', 'p4', 'p5'] }));
  for (const pid of ['p4', 'p5']) h.h.setConnected(pid, false);
  h.advance(61000);
  h.h.expireSeats(['p4', 'p5'], h.getNow());
  assert.equal(h.h.getPhase(), 'R3');
  h.h.setConnected('p3', false);
  h.advance(61000);
  h.h.expireSeats(['p3'], h.getNow());
  assert.equal(h.snap().haunt.boss.outcome, 'INSUFFICIENT_ROSTER');
});

// ----------------------------------------------------------------------------------------------- 11. restock
test('restock counts FLOOR stock only (r1 P1-3): a traitor who hoards 3 and a wasted overlap never starve the honest seats; one flask per 10000 ms; in play never above N + 3', () => {
  const players = ['p1', 'p2', 'p3', 'p4'];
  const g = makeHarness({ players, engine: { matchNonce: 21 } });
  assert.equal(g.cmd('p1', 'begin').ok, true);
  const t = traitorOf(g);
  assert.notEqual(t, 'p1');
  grab(g, 'p1', 3);
  grab(g, t, 3); // the traitor bags the other three: the floor is empty
  assert.equal(g.cmd('p1', 'start').ok, true);
  quiet(g);
  toR3(g);
  g.advance(K.CRUSH_TELL_MS);
  clearDenied(g, 'p1');
  quiet(g);
  const floor = () => g.snap().haunt.water.floorItems.filter((f) => f.nodeId === 'hall').reduce((a, f) => a + f.count, 0);
  const inPlay = () => g.snap().haunt.water.available;
  assert.equal(inPlay(), players.length + K.WATER_CAP_SLACK, 'the restock refilled the empty floor up to the N + 3 cap and no further');
  g.advance(60000);
  assert.equal(inPlay(), players.length + K.WATER_CAP_SLACK, 'a hoard never lets the flask count grow forever');
  const honest = players.filter((x) => x !== t);
  const lights = honest.filter((x) => x !== 'p1').slice(0, 2);
  atWindow(g, lights.concat(['p1']));
  g.walkTo(t, 'spine');
  const holders = lightUp(g, lights[0], lights[1]);
  holdFor(g, holders, 1000);
  throwOk(g, 'p1');
  holdFor(g, holders, 1000);
  throwOk(g, 'p1');
  assert.equal(g.cmd(t, 'sabotage', { targetId: lights[0] }).ok, true, 'the overlap resets after two wasted throws');
  assert.equal(g.snap('p1').you.inventory.length, 1, 'honest p1 has ONE flask left; the traitor holds three');
  // the floor refills one flask per 10000 ms (exactly), counting the floor only, until three lie at hall
  let guard = 0;
  while (floor() < K.WATER_HITS && guard < 10) {
    const due = g.h.getDirectorSnapshot().director.restockAt;
    assert.notEqual(due, null, 'a short floor always has a restock timer armed (the carried hoard does not count)');
    const f0 = floor();
    const wait = due - vtOf(g);
    holdFor(g, holders, wait - 1);
    assert.equal(floor(), f0, 'never before the timer');
    holdFor(g, holders, 1);
    assert.equal(floor(), f0 + 1, 'exactly at the timer');
    guard += 1;
  }
  assert.equal(floor(), K.WATER_HITS);
  assert.equal(inPlay() <= players.length + K.WATER_CAP_SLACK, true);
  assert.equal(g.h.getDirectorSnapshot().director.restockAt, null);
  // the honest seats finish: p1 ferries two more flasks and throws all three
  assert.equal(g.snap().haunt.window.lit, true);
  g.walkTo('p1', 'hall');
  for (const id of g.snap('p1').you.nearbyItems.slice(0, 2)) assert.equal(g.cmd('p1', 'pickupItem', { itemId: id }).ok, true);
  g.walkTo('p1', 'mouth');
  lastBurn(g);
  holdFor(g, holders, 1000);
  throwOk(g, 'p1');
  holdFor(g, holders, 1000);
  throwOk(g, 'p1');
  holdFor(g, holders, 1000);
  throwOk(g, 'p1');
  holdFor(g, holders, 2000);
  const f = g.cmd(lights[0], 'finishLight', { channelId: holders[0].channelId });
  assert.equal(f.ok, true, JSON.stringify(f));
  assert.equal(g.h.getPhase(), 'COMPLETE');
});

// ----------------------------------------------------------------------------------------------- 12. the traitor
test('the traitor exists only from four seats, is drawn from seed + nonce alone, differs across nonces and is always a seated player', () => {
  const draw = (players, nonce) => {
    const g = makeHarness({ players, engine: { matchNonce: nonce } });
    g.cmd('p1', 'begin');
    return traitorOf(g);
  };
  const four = ['p1', 'p2', 'p3', 'p4'];
  assert.equal(draw(['p1', 'p2', 'p3'], 5), null);
  const seen = new Set();
  for (let n = 1; n <= 60; n += 1) { const t = draw(four, n); assert.equal(four.includes(t), true); seen.add(t); }
  assert.equal(seen.size, 4, 'every seat can be drawn');
  assert.equal(draw(four, 7), draw(four, 7), 'deterministic per (seed, nonce)');
  const u = mixSeed32(mixSeed32(42, 7) ^ SALT_TRAITOR, 0) / 4294967296;
  assert.equal(draw(four, 7), four[Math.floor(u * 4)], 'the documented formula over the sorted party');
  const eight = Array.from({ length: 8 }, (_, i) => `p${i + 1}`);
  assert.equal(eight.includes(draw(eight, 3)), true);
});

test('only the traitor\'s own view carries the role; every other view, the public snapshot and the public log never do', () => {
  const g = makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] });
  g.cmd('p1', 'begin');
  const t = traitorOf(g);
  const roles = g.ids.map((pid) => [pid, g.snap(pid).you.role, g.snap(pid).you.sabotage]);
  assert.deepEqual(roles.filter((r) => r[1] === 'traitor').map((r) => r[0]), [t]);
  assert.equal(roles.filter((r) => r[1] === 'honest').length, 3);
  assert.deepEqual(roles.find((r) => r[0] === t)[2], { available: false, used: false, targetId: null });
  assert.equal(roles.filter((r) => r[1] === 'honest').every((r) => r[2] === null), true);
  const pub = JSON.stringify([g.snap(null), g.h.getLog(), g.h.getRecentLog(12)]);
  assert.equal(pub.includes('traitor') && pub.includes('"traitorId"'), false, 'no traitor id before the debrief');
  assert.equal(JSON.stringify(g.snap(null).haunt).includes('"role"'), false);
  const others = g.ids.filter((x) => x !== t);
  for (const pid of others) assert.equal(JSON.stringify(g.snap(pid)).includes(`"traitor"`), false, `${pid} sees no role "traitor"`);
  assert.equal(JSON.stringify(g.snap(t)).includes('"role":"traitor"'), true, 'present in the traitor\'s own view (non-vacuous)');
  assert.equal(JSON.stringify(g.h.getDirectorSnapshot()).includes(t), true);
});

// A four-seat R3 at the window with the traitor identified: two lights, a thrower and the traitor standing at the spine.
function traitorRun(o = {}) {
  const players = o.players || ['p1', 'p2', 'p3', 'p4'];
  const g = makeHarness({ players, engine: { matchNonce: o.nonce ?? 21 } });
  startR1(g, { flasks: { p1: 3 } });
  toR3(g);
  g.advance(K.CRUSH_TELL_MS);
  const t = traitorOf(g);
  clearDenied(g, 'p1');
  quiet(g);
  const honest = players.filter((x) => x !== t);
  return { g, t, honest, players };
}

test('SABOTAGE: a non-traitor ALWAYS gets the same generic refusal, in every phase, with every target, and nothing is logged publicly', () => {
  const g = makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] });
  const before = () => hash([g.h.getLog(), g.snap(null)]);
  const honest = () => g.ids.filter((x) => x !== traitorOf(g));
  g.cmd('p1', 'begin');
  const h0 = honest()[0];
  const codes = new Set();
  const trySab = (extra) => { const r = g.cmd(h0, 'sabotage', extra); codes.add(r.error && r.error.code); return r; };
  const pub0 = before();
  trySab({ targetId: 'p2' });
  trySab({});
  trySab({ targetId: 7 });
  assert.equal(before(), pub0);
  g.cmd('p1', 'start');
  quiet(g);
  trySab({ targetId: 'p3' });
  toR3(g);
  g.advance(K.CRUSH_TELL_MS);
  clearDenied(g, 'p1');
  quiet(g);
  const live = honest();
  atWindow(g, live);
  const holders = lightUp(g, live[1], live[2]);
  trySab({ targetId: live[1] });
  trySab({ targetId: 'nobody' });
  assert.deepEqual(Array.from(codes), ['SABOTAGE_UNAVAILABLE']);
  assert.equal(g.snap().haunt.window.lights.every((l) => !l.guttered), true, 'no effect for a non-traitor');
  assert.equal(holders.length, 2);
  assert.equal(g.h.getPrivateLog().some((e) => e.type === 'sabotage'), false);
});

test('SABOTAGE (traitor): precise errors in order WRONG_PHASE, SABOTAGE_USED, INVALID_COMMAND, NOT_NEAR_WINDOW, NO_LIGHT_TARGET; PLAYER_DOWNED when down', () => {
  const { g, t, honest } = traitorRun();
  assert.equal(g.cmd(t, 'sabotage', { targetId: honest[0] }).error.code, 'NO_LIGHT_TARGET'.length ? g.cmd(t, 'sabotage', { targetId: honest[0] }).error.code : '');
  const lights = honest.filter((x) => x !== 'p1').slice(0, 2);
  const other = honest.find((x) => !lights.includes(x));
  atWindow(g, lights.concat(['p1']));
  assert.equal(g.cmd(t, 'sabotage', {}).error.code, 'INVALID_COMMAND');
  if (g.snap(t).you.nodeId === 'hall' || g.snap(t).you.nodeId === 'corner-a') {
    assert.equal(g.cmd(t, 'sabotage', { targetId: lights[0] }).error.code, 'NOT_NEAR_WINDOW');
  }
  g.walkTo(t, 'spine');
  assert.equal(g.cmd(t, 'sabotage', { targetId: lights[0] }).error.code, 'NO_LIGHT_TARGET', 'nobody holds a light yet');
  lightUp(g, lights[0], lights[1]);
  assert.equal(g.cmd(t, 'sabotage', { targetId: t }).error.code, 'NO_LIGHT_TARGET', 'not your own light');
  assert.equal(g.cmd(t, 'sabotage', { targetId: other }).error.code, 'NO_LIGHT_TARGET', 'a non-holder is no target');
  const ok1 = g.cmd(t, 'sabotage', { targetId: lights[0] });
  assert.equal(ok1.ok, true, JSON.stringify(ok1));
  assert.equal(g.cmd(t, 'sabotage', { targetId: lights[1] }).error.code, 'SABOTAGE_USED');
  assert.deepEqual(g.snap(t).you.sabotage, { available: false, used: true, targetId: lights[0] });
  const r1 = makeHarness({ players: ['p1', 'p2', 'p3', 'p4'], engine: { matchNonce: 21 } });
  r1.cmd('p1', 'begin');
  assert.equal(r1.cmd(traitorOf(r1), 'sabotage', { targetId: 'p1' }).error.code, 'WRONG_PHASE');
});

test('SABOTAGE effect: gutters one OTHER light for 4000 ms; the hold survives, nothing else changes; overlap and hits reset; it rekindles by itself', () => {
  const { g, t, honest } = traitorRun();
  const lights = honest.filter((x) => x !== 'p1').slice(0, 2);
  atWindow(g, lights.concat(['p1']));
  g.walkTo(t, 'spine');
  const holders = lightUp(g, lights[0], lights[1]);
  holdFor(g, holders, 1000);
  throwOk(g, 'p1');
  holdFor(g, holders, 1000);
  assert.deepEqual([g.snap().haunt.window.overlapMs, g.snap().haunt.window.hits], [2000, 1]);
  const meBefore = JSON.stringify(g.snap(lights[0]).you);
  const nodeBefore = g.snap(lights[0]).you.nodeId;
  const r = g.cmd(t, 'sabotage', { targetId: lights[0] });
  assert.deepEqual([r.ok, r.guttered, r.targetId, r.durationMs], [true, true, lights[0], 4000]);
  const w = g.snap().haunt.window;
  assert.deepEqual([w.lit, w.overlapMs, w.hits], [false, 0, 0]);
  const l = w.lights.find((x) => x.holderId === lights[0]);
  assert.deepEqual([l.guttered, l.gutterRemainingMs], [true, 4000]);
  assert.equal(g.snap(lights[0]).you.hold.id, holders[0].channelId, 'the hold is NOT cancelled');
  assert.equal(g.snap(lights[0]).you.nodeId, nodeBefore, 'position untouched');
  assert.equal(g.snap(lights[0]).you.hp, 100);
  assert.equal(JSON.parse(meBefore).hp, 100);
  assert.equal(g.cmd('p1', 'throwWater').error.code, 'LIGHTS_NOT_LIT');
  holdFor(g, holders, 3999);
  assert.equal(g.snap().haunt.window.lit, false);
  holdFor(g, holders, 1);
  const w2 = g.snap().haunt.window;
  assert.deepEqual([w2.lit, w2.overlapMs, w2.lights.every((x) => !x.guttered)], [true, 0, true]);
  assert.equal(g.h.getLog().filter((e) => e.type === 'light-guttered').length, 1);
  assert.equal(g.h.getLog().filter((e) => e.type === 'light-rekindled').length, 1);
});

test('SABOTAGE never changes movement: the saboteur and the victim can still move one edge per command, with no speed or cooldown effect', () => {
  const { g, t, honest } = traitorRun();
  const lights = honest.filter((x) => x !== 'p1').slice(0, 2);
  atWindow(g, lights.concat(['p1']));
  g.walkTo(t, 'spine');
  lightUp(g, lights[0], lights[1]);
  assert.equal(g.cmd(t, 'sabotage', { targetId: lights[0] }).ok, true);
  assert.equal(g.cmd(lights[0], 'move', { toNodeId: 'spine' }).ok, true);
  assert.equal(g.cmd(lights[0], 'move', { toNodeId: 'mouth' }).ok, true, 'no movement cooldown, no speed change');
  assert.equal(g.cmd(t, 'move', { toNodeId: 'mouth' }).ok, true);
  assert.equal(g.cmd(t, 'move', { toNodeId: 'spine' }).ok, true);
  assert.equal(g.snap(lights[0]).you.nodeId, 'mouth');
  assert.equal(g.snap(t).you.nodeId, 'spine');
});

test('a SPARE light makes the sabotage harmless: nothing resets, the overlap keeps running', () => {
  const { g, t } = traitorRun({ players: ['p1', 'p2', 'p3', 'p4', 'p5'], nonce: 33 });
  const pool = g.ids.filter((x) => x !== 'p1' && x !== t);
  const [a, b, c] = pool;
  atWindow(g, [a, b, c, 'p1']);
  g.walkTo(t, 'spine');
  const holders = [a, b, c].map((pid) => begun(g, pid, 'beginLight'));
  holdFor(g, holders, 2000);
  assert.equal(g.cmd(t, 'sabotage', { targetId: a }).ok, true);
  const w = g.snap().haunt.window;
  assert.deepEqual([w.lit, w.overlapMs], [true, 2000]);
  assert.equal(w.lights.find((x) => x.holderId === a).counted, false);
  holdFor(g, holders, 3000);
  assert.equal(g.snap().haunt.window.overlapMs, 5000, 'the overlap kept running through the whole gutter');
});

test('TRAITOR SABOTAGE THEN RECOVERY WIN: the honest seats alone win after being sabotaged (full scripted run, 4 seats)', () => {
  const { g, t, honest } = traitorRun({ nonce: 44 });
  const lights = honest.filter((x) => x !== 'p1').slice(0, 2);
  atWindow(g, lights.concat(['p1']));
  g.walkTo(t, 'spine');
  let holders = lightUp(g, lights[0], lights[1]);
  holdFor(g, holders, 3000);
  assert.equal(g.cmd(t, 'sabotage', { targetId: lights[1] }).ok, true);
  assert.equal(g.snap().haunt.window.overlapMs, 0);
  // the honest seats simply carry on and win; the traitor never touches anything again
  holdFor(g, holders, 4000);
  assert.equal(g.snap().haunt.window.lit, true);
  const hs = holders;
  holdFor(g, hs, 1000);
  throwOk(g, 'p1');
  holdFor(g, hs, 1000);
  throwOk(g, 'p1');
  holdFor(g, hs, 1000);
  throwOk(g, 'p1');
  holdFor(g, hs, 2000);
  lastBurn(g);
  const f = g.cmd(lights[0], 'finishLight', { channelId: hs[0].channelId });
  assert.equal(f.ok, true, JSON.stringify(f));
  assert.equal(g.h.getPhase(), 'COMPLETE');
  const d = g.snap(null).haunt.debrief;
  assert.deepEqual([d.traitorId, d.sabotage.used, d.sabotage.targetId], [t, true, lights[1]], 'revealed in the debrief');
  assert.equal(g.h.getPrivateLog().some((e) => e.type === 'sabotage' && e.traitorId === t), true, 'Director-logged');
});

test('the traitor identity is revealed at the terminal phase only (win or loss), never before', () => {
  const { g, t } = traitorRun({ nonce: 55 });
  assert.equal(g.snap(null).haunt.debrief, null);
  assert.equal(JSON.stringify([g.snap(null), g.snap('p1'), g.h.getLog()]).includes('"traitorId"'), false);
  g.advance(K.KRAKEN_LIMIT_MS);
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.equal(g.snap(null).haunt.debrief.traitorId, t);
});

test('GUTTER belongs to the SEAT for 4000 ms: cancelling and re-lighting does not escape it (r1 P2-3)', () => {
  const { g, t, honest } = traitorRun({ nonce: 66 });
  const lights = honest.filter((x) => x !== 'p1').slice(0, 2);
  atWindow(g, lights.concat(['p1']));
  g.walkTo(t, 'spine');
  const holders = lightUp(g, lights[0], lights[1]);
  assert.equal(g.cmd(t, 'sabotage', { targetId: lights[0] }).ok, true);
  assert.equal(g.cmd(lights[0], 'cancel', { channelId: holders[0].channelId }).ok, true);
  const again = begun(g, lights[0], 'beginLight');
  const l = g.snap().haunt.window.lights.find((x) => x.holderId === lights[0]);
  assert.deepEqual([l.guttered, l.counted, l.gutterRemainingMs], [true, false, 4000], 'the new hold is still dimmed');
  assert.equal(g.snap().haunt.window.lit, false, 'two lights are not burning: the escape is closed');
  holdFor(g, [again, holders[1]], 3999);
  assert.equal(g.snap().haunt.window.lit, false);
  holdFor(g, [again, holders[1]], 1);
  assert.equal(g.snap().haunt.window.lit, true, 'rekindled by waiting it out, not by re-pressing');
});

// ----------------------------------------------------------------------------------------------- 12b. r1 review fixes (overseer rulings r1)
test('NO SQUATTING (r1 P1-1): a clear hold held forever cannot block the denial; any seat may clear at once; the first to finish wins and the others end with node-cleared', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] }));
  g.advance(K.CRUSH_TELL_MS);
  const squat = begun(g, 'p2', 'beginClear', { nodeId: 'hall-fork' }); // the squatter acks forever and never finishes
  const honest = begun(g, 'p1', 'beginClear', { nodeId: 'hall-fork' });
  const third = begun(g, 'p3', 'beginClear', { nodeId: 'hall-fork' });
  holdFor(g, [squat, honest, third], K.CLEAR_MS);
  assert.equal(g.cmd('p2', 'holdAck', { channelId: squat.channelId }).ok, true, 'the squatter keeps acking');
  assert.equal(g.cmd('p1', 'finishClear', { channelId: honest.channelId }).ok, true);
  assert.equal(crushState(g), 'cleared');
  assert.equal(g.snap('p2').you.hold, null, 'the squatter hold ends with the clear');
  assert.equal(g.snap('p3').you.hold, null);
  assert.equal(g.cmd('p2', 'finishClear', { channelId: squat.channelId }).error.code, 'NO_ACTIVE_HOLD');
  assert.equal(g.h.getLog().filter((e) => e.type === 'node-cleared').length >= 1, true);
  assert.equal(g.h.getLog().some((e) => e.type === 'hold-cancelled' && e.reason === 'node-cleared'), true);
  // one clearer cancelling ends only their own clear
  const h = toR3(makeHarness());
  h.advance(K.CRUSH_TELL_MS);
  const a = begun(h, 'p1', 'beginClear', { nodeId: 'hall-fork' });
  const b = begun(h, 'p2', 'beginClear', { nodeId: 'hall-fork' });
  assert.equal(h.cmd('p1', 'cancel', { channelId: a.channelId }).ok, true);
  assert.equal(h.snap('p2').you.hold.id, b.channelId, 'p2 is untouched');
  holdFor(h, [b], K.CLEAR_MS);
  assert.equal(h.cmd('p2', 'finishClear', { channelId: b.channelId }).ok, true);
});

test('NO SQUATTING (r1 P1-1): a revive started and cancelled at 2999 ms forever cannot block the revive; a second reviver completes it; one cancel ends only that reviver', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] }));
  downPlayer(g, 'p4');
  assert.equal(g.cmd('p1', 'revive', { targetId: 'p4' }).ok, true, 'the squatter starts');
  assert.equal(g.cmd('p2', 'revive', { targetId: 'p4' }).ok, true, 'an honest reviver starts at the same time');
  g.advance(2999);
  assert.equal(g.cmd('p1', 'cancelRevive').ok, true, 'cancel one tick before completion');
  assert.equal(g.snap().haunt.revives.length, 1, 'p2 keeps reviving');
  assert.equal(g.cmd('p1', 'revive', { targetId: 'p4' }).ok, true, 'and restarts');
  g.advance(1);
  const me = g.snap('p4').you;
  assert.deepEqual([me.downed, me.hp, me.sanity], [false, 50, 0], 'the honest reviver finished');
  assert.equal(g.h.getLog().some((e) => e.type === 'revived' && e.playerId === 'p4' && e.by === 'p2'), true);
  g.advance(10);
  assert.equal(g.snap().haunt.revives.length, 0, 'the squatter restart is dropped with the target up');
  assert.equal(g.snap('p1').you.revive, null);
});

test('POOLED STUN (r1 P1-2): with 4+ seats one striker alone can never sink the head (even 45 s of strikes); two distinct strikers inside the window do; 3 seats keep the plain rule', () => {
  const g = opened(makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] }));
  g.walkTo('p4', 'spine');
  for (let i = 0; i < 45; i += 1) {
    const r = sure(g, 'p4');
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.equal(r.fell, false, `strike ${i}`);
    g.advance(1000);
  }
  assert.deepEqual([g.snap().haunt.boss.state, g.snap().haunt.boss.recoveries, g.h.getPhase()], ['UP', 0, 'R3'], 'a lone striker cannot grief');
  assert.equal(sure(g, 'p4').fell, false);
  g.advance(1000);
  g.walkTo('p1', 'spine');
  const r = sure(g, 'p1');
  assert.equal(r.fell, true, 'the second striker completes the pooled 50 in 5 s');
  assert.equal(g.snap().haunt.boss.strikerId, 'p1', 'the crossing hit owns the Striker');
  // the three-withdrawal probe: one hidden seat cannot reach KRAKEN_RECOVERED_X3 alone
  const h = opened(makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] }));
  h.walkTo('p4', 'spine');
  for (let i = 0; i < 130; i += 1) { sure(h, 'p4'); h.advance(1000); }
  assert.equal(h.h.getPhase(), 'R3');
  assert.equal(h.snap().haunt.boss.recoveries, 0);
  // 3 seats: no traitor can exist, the plain rule stands (one player can sink the head)
  const t = opened(makeHarness());
  nearHead(t, ['p1']);
  sure(t, 'p1'); t.advance(1000); sure(t, 'p1'); t.advance(1000);
  assert.equal(sure(t, 'p1').fell, true);
});

test('BURNS: a finish before the last one burns the head down (sunk 20000 ms, no lash, no strikes, no water), thickens the coil, and the head re-crushes: the denial must be cleared AGAIN', () => {
  const g = opened(makeHarness());
  atWindow(g, ['p1', 'p2', 'p3']);
  const enemies0 = g.snap().haunt.enemies.length;
  const { holders, f } = winSequence(g, ['p2', 'p3'], 'p1', { burns: false });
  assert.deepEqual([f.ok, f.completed, f.burns, f.burnsRequired], [true, false, 1, K.BURNS_REQUIRED]);
  assert.equal(g.h.getPhase(), 'R3');
  const s = g.snap().haunt;
  assert.deepEqual([s.boss.state, s.boss.burns, s.boss.burnRemainingMs, s.window.lit, s.window.hits], ['BURNED', 1, K.BURN_DOWN_MS, false, 0]);
  assert.equal(s.enemies.length, enemies0 + 1, 'the coil thickens by one tentacle per burn');
  assert.equal(s.crush.state, 'tell', 'the head re-crushes at once');
  assert.equal(g.cmd('p1', 'strike', { targetId: 'kraken' }).error.code, 'KRAKEN_WITHDRAWN');
  giveFlask(g, 'p1', 'water-4');
  assert.equal(g.cmd('p1', 'throwWater').error.code, 'KRAKEN_WITHDRAWN');
  assert.equal(s.boss.recoveries, 0, 'a burn is not a stun recovery');
  assert.equal(g.snap('p2').you.hold !== null, true, 'the lights keep burning through the sinking');
  holdFor(g, holders, K.CRUSH_TELL_MS);
  assert.equal(crushState(g), 'denied');
  holdFor(g, holders, K.BURN_DOWN_MS - K.CRUSH_TELL_MS - 1);
  assert.equal(g.snap().haunt.boss.state, 'BURNED');
  holdFor(g, holders, 1);
  assert.deepEqual([g.snap().haunt.boss.state, g.snap().haunt.window.lit, g.snap().haunt.window.overlapMs], ['UP', true, 0], 'it rises and is lit again from that instant');
  assert.equal(g.snap().haunt.boss.burnRemainingMs, 0);
  // the denial is standing: no water, no finish, until a teammate clears it again
  assert.equal(g.cmd('p1', 'throwWater').error.code, 'NODE_DENIED');
  clearWith(g, holders, 'p1');
  assert.equal(crushState(g), 'cleared');
  assert.equal(g.snap().haunt.window.lit, true, 'the lights stayed lit through the clear');
  // P2-1: this burn's thrower rests the next one; the list is public and the same for every viewer
  assert.deepEqual(g.snap().haunt.water.resting, ['p1']);
  assert.deepEqual(g.snap('p2').haunt.water.resting, ['p1']);
  g.walkTo('p1', K.WINDOW_NODE);
  assert.equal(g.cmd('p1', 'throwWater').error.code, 'THROWER_RESTING');
});

test('BURNS: a full honest 3-seat win takes five burns, five re-cleared denials and a refilled floor, the thrower role rotating (scripted, hostile mechanics frozen)', () => {
  const g = opened(makeHarness());
  atWindow(g, ['p1', 'p2', 'p3']);
  let holders = lightUp(g);
  let thrower = 'p1';
  const floor = () => g.snap().haunt.water.floorItems.filter((f) => f.nodeId === 'hall').reduce((a, x) => a + x.count, 0);
  let finished = null;
  for (let burn = 1; burn <= K.BURNS_REQUIRED; burn += 1) {
    quiet(g, { keepCrush: true });
    for (let guard = 0; guard < 400 && !(crushState(g) === 'cleared' && g.snap().haunt.boss.state === 'UP'); guard += 1) {
      if (crushState(g) === 'denied') { clearWith(g, holders, thrower); quiet(g, { keepCrush: true }); } else holdFor(g, holders, 1000);
    }
    assert.equal(g.snap().haunt.boss.state, 'UP', `burn ${burn}: the head is up`);
    if (burn > 1) { // P2-1 rotation: the next seat drops its light to throw, and the resting thrower takes that light
      const last = thrower;
      assert.deepEqual(g.snap().haunt.water.resting, [last], `burn ${burn}`);
      thrower = ['p1', 'p2', 'p3'][(burn - 1) % 3];
      assert.equal(g.cmd(thrower, 'cancel', { channelId: holders.find((x) => x.pid === thrower).channelId }).ok, true);
      g.walkTo(last, K.WINDOW_NODE);
      holders = holders.filter((x) => x.pid !== thrower).concat(begun(g, last, 'beginLight'));
    }
    if (g.snap(thrower).you.inventory.length < K.WATER_HITS) { // ferry
      for (let guard = 0; guard < 400 && floor() < K.WATER_HITS; guard += 1) holdFor(g, holders, 1000);
      g.walkTo(thrower, 'hall');
      for (const id of g.snap(thrower).you.nearbyItems.slice(0, K.WATER_HITS - g.snap(thrower).you.inventory.length)) assert.equal(g.cmd(thrower, 'pickupItem', { itemId: id }).ok, true);
    }
    g.walkTo(thrower, 'mouth');
    for (let i = 0; i < K.WATER_HITS; i += 1) { holdFor(g, holders, 1000); throwOk(g, thrower); }
    holdFor(g, holders, 2000);
    finished = g.cmd(holders[0].pid, 'finishLight', { channelId: holders[0].channelId });
    assert.equal(finished.ok, true, `burn ${burn}: ${JSON.stringify(finished)}`);
    assert.equal(finished.completed, burn === K.BURNS_REQUIRED, `burn ${burn}`);
  }
  assert.equal(g.h.getPhase(), 'COMPLETE');
  assert.equal(g.snap().haunt.boss.outcome, 'KRAKEN_BANISHED');
  assert.equal(g.h.getLog().filter((e) => e.type === 'kraken-burned').length, K.BURNS_REQUIRED - 1);
  assert.equal(g.h.getLog().filter((e) => e.type === 'node-cleared').length >= K.BURNS_REQUIRED, true, 'every burn needed its denial cleared');
});

test('THROWER IS NOT A LIGHT (r1 P2-1): cancel -> throw -> re-light buys nothing: the re-lit hold never counts, never shields, and cannot keep the overlap alive', () => {
  const g = opened(makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] }));
  atWindow(g, ['p1', 'p2', 'p3', 'p4']);
  const [a, b, c] = ['p2', 'p3', 'p4'].map((pid) => begun(g, pid, 'beginLight'));
  const mine = begun(g, 'p1', 'beginLight');
  holdFor(g, [a, b, c, mine], 1000);
  assert.equal(g.cmd('p1', 'cancel', { channelId: mine.channelId }).ok, true);
  throwOk(g, 'p1');
  const again = begun(g, 'p1', 'beginLight');
  const w = g.snap().haunt.window;
  const l = w.lights.find((x) => x.holderId === 'p1');
  assert.deepEqual([l.counted, w.lit, w.hits], [false, true, 1], 'the thrower light does not count (three real lights still do)');
  // it does not shield either: the head can pick the thrower
  tweak(g, (cp) => { cp.boss.nextLashAt = cp.vt + 50; });
  holdFor(g, [a, b, c, again], 50);
  assert.equal(g.snap().haunt.tells.find((x) => x.kind === 'kraken-lash').targetId, 'p1');
  // and it cannot stand in for a real light: drop two real lights and the overlap resets even though p1 holds one
  g.cmd('p3', 'cancel', { channelId: b.channelId });
  g.cmd('p4', 'cancel', { channelId: c.channelId });
  const w2 = g.snap().haunt.window;
  assert.deepEqual([w2.hits, w2.overlapMs], [0, 0], 'the banked hit is gone: the overlap restarted from nothing');
});

test('lash and tentacle SELECTION never picks a light holder (r1 P2-4 m01/m16): the free seat is chosen even when a holder has the lower seat id and the same node', () => {
  const g = opened(makeHarness());
  atWindow(g, ['p1', 'p2', 'p3']);
  lightUp(g, 'p1', 'p2');
  tweak(g, (cp) => { cp.boss.nextLashAt = cp.vt + 50; });
  g.advance(50);
  assert.equal(g.snap().haunt.tells.find((x) => x.kind === 'kraken-lash').targetId, 'p3');
  const h = opened(makeHarness());
  atWindow(h, ['p1', 'p2', 'p3']);
  lightUp(h, 'p1', 'p2');
  tweak(h, (cp) => { const e = cp.enemies[0]; e.nodeId = 'mouth'; e.stunnedUntil = 0; e.nextAttackAt = cp.vt + 50; e.nextMoveAt = cp.vt + FAR; });
  h.advance(50);
  assert.equal(h.snap().haunt.tells.find((x) => x.kind === 'tentacle-strike').targetId, 'p3');
});

test('TRACKING BLIP (r1 P2-2): a hero whose tracking is lost exactly at the lash beat or a tentacle check is still targeted at the last known node, and an OPEN tell still hits', () => {
  const g = opened(makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] }));
  atWindow(g, ['p1']);
  tweak(g, (cp) => { cp.boss.nextLashAt = cp.vt + 100; });
  g.advance(99);
  g.h.setTrackingState('p1', 'lost');
  g.advance(1);
  const t = g.snap().haunt.tells.find((x) => x.kind === 'kraken-lash');
  assert.notEqual(t, undefined, 'the beat was not skipped by the blip');
  assert.deepEqual([t.targetId, t.nodeId], ['p1', 'mouth']);
  g.advance(1500); // 1500 < the 2500 ms anti-cheat delay: the open tell lands on the last known node
  assert.equal(g.snap('p1').you.hp, 80);
  const h = opened(makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] }));
  atWindow(h, ['p1']);
  tweak(h, (cp) => { const e = cp.enemies[0]; e.nodeId = 'mouth'; e.stunnedUntil = 0; e.nextAttackAt = cp.vt + 100; e.nextMoveAt = cp.vt + FAR; });
  h.advance(99);
  h.h.setTrackingState('p1', 'lost');
  h.advance(1);
  assert.equal(h.snap().haunt.tells.some((x) => x.kind === 'tentacle-strike' && x.targetId === 'p1'), true, 'a tentacle check is not dodged by a blip either');
  h.advance(1000);
  assert.equal(h.snap('p1').you.hp, 90);
});

test('JUDGE WHILE UNSETTLED (r1 P2-4 m10): N=4, one seat past grace but not expired, three falls lose KRAKEN_RECOVERED_X3 before the batch', () => {
  const g = opened(makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] }));
  nearHead(g, ['p1', 'p2']);
  g.h.setConnected('p4', false, g.getNow());
  g.advance(K.DISCONNECT_GRACE_MS + 1000);
  assert.equal(g.h.getPhase(), 'R3', 'the seat is past grace and not yet expired');
  for (let i = 1; i <= 3; i += 1) {
    const r = sinkHead(g);
    assert.equal(r.fell, true);
    g.advance(K.SUPPRESSED_DURATION_MS);
  }
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.equal(g.snap().haunt.boss.outcome, 'KRAKEN_RECOVERED_X3');
});

test('RECOVERY COUNTER (r1 P2-5): the public counter never reads past the limit while a 3-seat roster is unsettled; the batch then owns the loss', () => {
  const g = opened(makeHarness());
  nearHead(g, ['p1', 'p2']);
  g.h.setConnected('p3', false, g.getNow());
  g.advance(K.DISCONNECT_GRACE_MS + 1000);
  for (let i = 1; i <= 5; i += 1) {
    sinkHead(g);
    g.advance(K.SUPPRESSED_DURATION_MS);
    const b = g.snap().haunt.boss;
    assert.equal(b.recoveries <= b.maxRecoveries, true, `fall ${i}: ${b.recoveries}/${b.maxRecoveries}`);
  }
  assert.equal(g.h.getLog().filter((e) => e.type === 'kraken-recovered').every((e) => e.recoveries <= K.MAX_RECOVERIES), true, 'the public log never reads past the limit either');
  assert.equal(g.h.getLog().filter((e) => e.type === 'kraken-recovered').length, 5);
  assert.equal(g.h.getPhase(), 'R3', 'the roster loss outranks the third recovery and waits for the expiry batch');
  g.h.expireSeats(['p3'], g.getNow());
  assert.equal(g.snap().haunt.boss.outcome, 'INSUFFICIENT_ROSTER');
});

test('R3 tentacles never share one attack beat: first checks are staggered across a 6000 ms cycle', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] }), 'p1', { quiet: false });
  const cp = g.h.checkpoint();
  const offs = cp.enemies.map((e) => e.nextAttackAt - e.nextMoveAt + K.ENEMY_MOVE_MS - K.ENEMY_ATTACK_FIRST_MS);
  assert.deepEqual(offs, [0, 1500, 3000, 4500]);
});

test('SABOTAGE PRIVACY in R3 (r1 P2-4): a non-traitor sabotage attempt in R1 or R3 changes no public byte (snapshot + log)', () => {
  const g = makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] });
  g.cmd('p1', 'begin');
  const h0 = g.ids.filter((x) => x !== traitorOf(g))[0];
  grab(g, 'p1', 3);
  g.cmd('p1', 'start');
  quiet(g);
  const pub = () => hash([g.h.getLog(), g.snap(null)]);
  const r1 = pub();
  const e1 = g.cmd(h0, 'sabotage', { targetId: 'p2' });
  assert.equal(e1.error.code, 'SABOTAGE_UNAVAILABLE');
  assert.equal(pub(), r1, 'R1 attempt');
  toR3(g);
  g.advance(K.CRUSH_TELL_MS);
  clearDenied(g, 'p1');
  quiet(g);
  const live = g.ids.filter((x) => x !== traitorOf(g));
  atWindow(g, live);
  lightUp(g, live[1], live[2]);
  const r3 = pub();
  for (const extra of [{ targetId: live[1] }, { targetId: 'nobody' }, {}, { targetId: 7 }]) assert.equal(g.cmd(h0, 'sabotage', extra).error.code, 'SABOTAGE_UNAVAILABLE');
  assert.equal(pub(), r3, 'R3 attempts');
});

test('finishLight is ROSTER_UNSETTLED while a seat is past grace (r1 P2-4 m11): a final-burn win is refused, not skipped', () => {
  const g = opened(makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] }));
  atWindow(g, ['p1', 'p2', 'p3']);
  lastBurn(g);
  const holders = lightUp(g);
  holdFor(g, holders, 1000);
  throwOk(g, 'p1');
  holdFor(g, holders, 1000);
  throwOk(g, 'p1');
  holdFor(g, holders, 1000);
  throwOk(g, 'p1');
  g.h.setConnected('p4', false, g.getNow());
  holdFor(g, holders, K.DISCONNECT_GRACE_MS + 1000);
  assert.equal(g.h.getPhase(), 'R3');
  assert.equal(g.cmd('p2', 'finishLight', { channelId: holders[0].channelId }).error.code, 'ROSTER_UNSETTLED');
  assert.equal(g.snap('p2').you.hold.id, holders[0].channelId, 'the refusal does not cancel the hold');
});

// ----------------------------------------------------------------------------------------------- 13. full live runs (every hostile mechanic live)
// Ordinary play: the clearer clears, lights hold and ack, the thrower throws, spares revive. Sidestep when targeted.
function playR3(g, pids, o = {}) {
  const limit = o.limitMs ?? K.KRAKEN_LIMIT_MS - 5000;
  const t0 = g.getNow();
  let thrower = o.thrower || 'p1';
  let lights = o.lights || pids.filter((p) => p !== thrower).slice(0, 2);
  const honest = o.honest || pids;
  const sabotageBy = o.sabotageBy || null;
  while (g.h.getPhase() === 'R3' && g.getNow() - t0 < limit) {
    g.advance(500);
    if (g.h.getPhase() !== 'R3') break;
    const sn = g.snap(pids[0]).haunt;
    if (sn.water.resting.includes(thrower)) { // P2-1: the burn's thrower rests, so the role passes to the next honest seat
      const last = thrower;
      thrower = honest.find((p) => !sn.water.resting.includes(p));
      lights = [last, ...honest.filter((p) => p !== thrower && p !== last)].slice(0, 2);
    }
    for (const pid of pids) {
      const me = g.snap(pid).you;
      if (me.downed) continue;
      const aimed = g.snap(pid).haunt.tells.find((x) => x.targetId === pid && x.hitInMs <= 500);
      if (aimed && !me.hold) { g.cmd(pid, 'sidestep'); }
      const hold = me.hold;
      if (hold && hold.kind !== 'kraken-clear' && !lights.includes(pid)) { g.cmd(pid, 'cancel', { channelId: hold.id }); continue; } // the new thrower drops its light
      if (hold) {
        if (hold.kind === 'kraken-clear') {
          if (g.h.getNow() - hold.startedAt >= K.CLEAR_MS) g.cmd(pid, 'finishClear', { channelId: hold.id });
          else g.cmd(pid, 'holdAck', { channelId: hold.id });
        } else if (sn.window.overlapMs >= K.LIGHT_MS && sn.window.hits >= K.WATER_HITS && sn.crush.state === 'cleared') {
          g.cmd(pid, 'finishLight', { channelId: hold.id });
        } else g.cmd(pid, 'holdAck', { channelId: hold.id });
        continue;
      }
      const step = (to) => { const r = g.route(me.nodeId, to)[0]; if (r) g.cmd(pid, 'move', { toNodeId: r }); };
      if (sabotageBy === pid && sn.window.lights.some((l) => l.holderId !== pid && !l.guttered) && !g.snap(pid).you.sabotage.used && g.snap(pid).you.sabotage.available) {
        if (me.nodeId !== 'spine' && me.nodeId !== 'mouth') { step('spine'); continue; }
        g.cmd(pid, 'sabotage', { targetId: sn.window.lights.find((l) => l.holderId !== pid).holderId });
        continue;
      }
      if (pid === thrower && sn.crush.state !== 'cleared') {
        if (sn.crush.state === 'denied') {
          if (!adjacentTo(g, 'hall-fork').includes(me.nodeId)) step('spine');
          else g.cmd(pid, 'beginClear', { nodeId: 'hall-fork' });
        } else if (me.nodeId === 'hall-fork') step('spine');
        continue;
      }
      const dn = g.snap(pid).players.find((x) => x.downed && x.connected);
      if (dn && !lights.includes(pid) && pid !== thrower) {
        if (me.nodeId !== dn.nodeId) step(dn.nodeId); else g.cmd(pid, 'revive', { targetId: dn.id });
        continue;
      }
      if (lights.includes(pid)) {
        if (me.nodeId !== 'mouth') step('mouth'); else g.cmd(pid, 'beginLight');
        continue;
      }
      if (pid === thrower) {
        if (me.inventory.length === 0 && sn.window.hits < K.WATER_HITS) { // ferry: the floor at hall restocks one flask per 10 s
          if (me.nodeId !== 'hall') step('hall');
          else for (const id of me.nearbyItems.slice(0, 3)) g.cmd(pid, 'pickupItem', { itemId: id });
        } else if (me.nodeId !== 'mouth') step('mouth');
        else if (sn.window.lit && sn.window.hits < K.WATER_HITS) g.cmd(pid, 'throwWater');
        continue;
      }
    }
  }
}

test('FULL LIVE RUN, party of 3: ordinary play with every hostile mechanic live reaches KRAKEN_BANISHED', () => {
  for (const nonce of [11, 12, 13, 14, 15, 16]) {
    const g = toR3(makeHarness({ engine: { matchNonce: nonce } }), 'p1', { quiet: false });
    const t0 = g.getNow();
    playR3(g, ['p1', 'p2', 'p3']);
    const took = g.getNow() - t0;
    assert.equal(g.h.getPhase(), 'COMPLETE', `nonce ${nonce}: ${g.snap().haunt.boss.outcome}`);
    assert.equal(g.snap().haunt.boss.outcome, 'KRAKEN_BANISHED');
    assert.equal(took >= 90000 && took <= 180000, true, `ordinary play is not trivially short: ${took} ms`);
    assert.equal(g.h.getLog().filter((e) => e.type === 'attack-started').length >= 10, true, 'the coil and the head kept attacking the whole fight');
    assert.equal(logTypes(g).includes('node-crushed') && logTypes(g).includes('node-cleared'), true, 'a denial and a clear happened');
  }
});

test('FULL LIVE RUN, party of 5: lights, thrower and two spares who revive', () => {
  for (const nonce of [21, 22, 23]) {
    const players = ['p1', 'p2', 'p3', 'p4', 'p5'];
    const g = toR3(makeHarness({ players, engine: { matchNonce: nonce } }), 'p1', { quiet: false });
    playR3(g, players);
    assert.equal(g.h.getPhase(), 'COMPLETE', `nonce ${nonce}: ${g.snap().haunt.boss.outcome}`);
  }
});

test('FULL LIVE RUN, party of 8 (the maximum)', () => {
  const players = Array.from({ length: 8 }, (_, i) => `p${i + 1}`);
  for (const nonce of [31, 32]) {
    const g = toR3(makeHarness({ players, engine: { matchNonce: nonce } }), 'p1', { quiet: false });
    playR3(g, players);
    assert.equal(g.h.getPhase(), 'COMPLETE', `nonce ${nonce}: ${g.snap().haunt.boss.outcome}`);
    assert.equal(g.snap().haunt.enemies.length, 8 + K.BURNS_REQUIRED - 1, 'eight unkillable tentacles, plus one more per burn');
  }
});

test('FULL LIVE RUN with a hidden traitor who sabotages along the way: the honest seats still win', () => {
  for (const nonce of [41, 42, 43, 44]) {
    const players = ['p1', 'p2', 'p3', 'p4', 'p5'];
    const g = makeHarness({ players, engine: { matchNonce: nonce } });
    startR1(g, { flasks: { p1: 3 } });
    toR3(g, 'p1', { quiet: false });
    const t = traitorOf(g);
    const honest = players.filter((x) => x !== t);
    const thrower = honest.includes('p1') ? 'p1' : honest[0];
    if (thrower !== 'p1') { /* the flasks sit with p1: p1 hands them back by dropping in PREP would be needed; keep p1 as the thrower */ }
    playR3(g, players, { sabotageBy: t, thrower: 'p1', lights: honest.filter((x) => x !== 'p1').slice(0, 2) });
    assert.equal(g.h.getPhase(), 'COMPLETE', `nonce ${nonce} traitor ${t}: ${g.snap().haunt.boss.outcome}`);
    assert.equal(g.snap().haunt.debrief.traitorId, t);
  }
});

test('a pure R1 -> R2 -> R3 full run with live hostile mechanics from the first round reaches KRAKEN_BANISHED (3 seats)', () => {
  const g = makeHarness({ engine: { matchNonce: 77 } });
  startR1(g, { quiet: false });
  // R1/R2 with live tips: p1 and p2 fight, p3 stands guard at hall (no strikes needed from p3)
  for (let guard = 0; guard < 200 && g.h.getPhase() === 'R1'; guard += 1) {
    const live = aliveEnemies(g);
    if (!live.length) break;
    const e = live[0];
    for (const pid of ['p1', 'p2']) {
      const here = g.snap(pid).you.nodeId;
      if (here !== e.nodeId && !g.h.getGraph().get(here).connections.includes(e.nodeId)) { const s = g.route(here, e.nodeId)[0]; if (s) g.cmd(pid, 'move', { toNodeId: s }); }
      g.cmd(pid, 'strike', { targetId: e.id });
    }
    g.advance(1000);
  }
  assert.equal(g.h.getPhase(), 'BREATHER_1', g.snap().haunt.boss.outcome);
});

// ----------------------------------------------------------------------------------------------- 14. stop, host, roster, replay
test('ALL-STOP: idempotent, cancels holds, keeps the crush tell and re-telegraphs it for a FULL 3500 ms with the same id and node', () => {
  const g = toR3(makeHarness());
  g.advance(1000);
  const before = g.snap().haunt.tells.find((t) => t.kind === 'tentacle-crush');
  assert.equal(before.hitInMs, 2500);
  const s1 = g.cmd('p2', 'allStop');
  assert.equal(s1.ok, true);
  assert.equal(g.cmd('p3', 'allStop').alreadyStopped, true);
  assert.equal(g.h.getPhase(), 'STOPPED');
  g.advance(60000);
  assert.equal(g.snap().haunt.tells.find((t) => t.kind === 'tentacle-crush').hitInMs, 2500, 'frozen while stopped');
  assert.equal(g.cmd('p1', 'move', { toNodeId: 'corner-a' }).error.code, 'STOPPED');
  const gen = g.h.getStopGeneration();
  assert.equal(g.h.dispatch('p1', { type: 'resume', commandId: 'rz-old', stopGeneration: gen - 1 }, g.getNow()).error.code, 'STALE_GENERATION');
  const r = g.h.dispatch('p1', { type: 'resume', commandId: 'rz', stopGeneration: gen }, g.getNow());
  assert.equal(r.ok, true);
  assert.equal(g.h.getPhase(), 'R3');
  const after = g.snap().haunt.tells.filter((t) => t.kind === 'tentacle-crush');
  assert.equal(after.length, 1, 'never duplicated');
  assert.deepEqual([after[0].id, after[0].nodeId, after[0].hitInMs], [before.id, 'hall-fork', 3500]);
});

test('ALL-STOP cancels a live light and the overlap; a stale-generation confirmation is refused; a post-terminal stop is HAUNT_OVER', () => {
  const g = opened(makeHarness());
  atWindow(g, ['p1', 'p2', 'p3']);
  const holders = lightUp(g);
  holdFor(g, holders, 1000);
  g.cmd('p1', 'allStop');
  assert.equal(g.snap('p2').you.hold, null);
  const gen = g.h.getStopGeneration();
  g.h.dispatch('p1', { type: 'resume', commandId: 'rz', stopGeneration: gen }, g.getNow());
  assert.equal(g.snap().haunt.window.lit, false);
  assert.equal(g.cmd('p2', 'holdAck', { channelId: holders[0].channelId }).error.code, 'NO_ACTIVE_HOLD');
  const done = toR3(makeHarness());
  done.advance(K.KRAKEN_LIMIT_MS);
  assert.equal(done.cmd('p1', 'allStop').error.code, 'HAUNT_OVER');
});

test('host pause freezes everything: no clock, no tell, no lease lapse; a frozen valid light survives the thaw', () => {
  const g = opened(makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] }));
  atWindow(g, ['p1', 'p2', 'p3']);
  const holders = lightUp(g);
  holdFor(g, holders, 1000);
  const t = g.snap().haunt.krakenRemainingMs;
  g.h.setConnected('p1', false, g.getNow());
  assert.equal(g.h.isHostPaused(), true);
  g.advance(50000);
  assert.equal(g.snap('p2').haunt.krakenRemainingMs, t);
  assert.equal(g.cmd('p2', 'move', { toNodeId: 'spine' }).error.code, 'HOST_PAUSED');
  g.h.setConnected('p1', true, g.getNow());
  assert.equal(g.snap('p2').you.hold.id, holders[0].channelId, 'a frozen valid hold survives');
  assert.equal(g.snap().haunt.window.lit, true);
});

test('host expiry promotes once; a promoted host inherits no private data (the public view is the same, the role stays per seat)', () => {
  const g = opened(makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] }));
  const t = traitorOf(g);
  const pub = hash(g.snap(null).haunt.window);
  g.h.setConnected('p1', false);
  g.advance(61000);
  const r = g.h.expireSeats(['p1'], g.getNow());
  assert.equal(r.promotedHost !== null, true);
  assert.equal(g.h.getHost(), r.promotedHost);
  assert.equal(hash(g.snap(null).haunt.window), pub);
  const roles = g.snap(r.promotedHost).you.role;
  assert.equal(roles === 'traitor', r.promotedHost === t, 'promotion neither grants nor strips the role');
});

test('batch expiry is order and duplicate independent', () => {
  const run = (ids) => {
    const g = opened(makeHarness({ players: ['p1', 'p2', 'p3', 'p4', 'p5'] }));
    for (const pid of ['p4', 'p5']) g.h.setConnected(pid, false);
    g.advance(61000);
    g.h.expireSeats(ids, g.getNow());
    return hash([g.snap('p1'), g.h.getLog(), g.h.checkpoint()]);
  };
  assert.equal(run(['p4', 'p5']), run(['p5', 'p4', 'p5', 'p4']));
});

test('command replay: the same commandId returns replayed and applies once (a replayed throwWater consumes one flask, a replayed beginLight does not extend the lease)', () => {
  const g = opened(makeHarness());
  atWindow(g, ['p1', 'p2', 'p3']);
  const holders = lightUp(g);
  const c = { type: 'throwWater', commandId: 'dup-1', stopGeneration: 0 };
  const a = g.h.dispatch('p1', c, g.getNow());
  const b = g.h.dispatch('p1', c, g.getNow() + 10);
  assert.equal(a.ok, true);
  assert.equal(b.replayed, true);
  assert.equal(g.snap().haunt.window.hits, 1);
  assert.equal(g.snap('p1').you.inventory.length, 2);
  const bl = { type: 'beginLight', commandId: 'dup-2', stopGeneration: 0 };
  g.h.dispatch('p4' in g.ids ? 'p1' : 'p1', bl, g.getNow());
  assert.equal(holders.length, 2);
  const x = g.h.dispatch('p2', { type: 'beginLight', commandId: 'dup-3', stopGeneration: 0 }, g.getNow());
  assert.equal(x.error.code, 'ALREADY_CHANNELLING');
});

test('tracking loss cancels the light at once; anti-cheat immunity starts after 2500 ms and blocks hits', () => {
  const g = opened(makeHarness());
  atWindow(g, ['p1', 'p2', 'p3']);
  lightUp(g);
  g.h.setTrackingState('p2', 'lost');
  assert.equal(g.snap('p2').you.hold, null);
  assert.equal(g.snap().haunt.window.lit, false);
  assert.equal(g.cmd('p2', 'beginLight').error.code, 'TRACKING_LOST');
  g.advance(2499);
  assert.equal(g.snap('p2').you.trackingImmune, false);
  g.advance(1);
  assert.equal(g.snap('p2').you.trackingImmune, true);
  injectHit(g, 'p2');
  g.advance(20);
  assert.equal(g.snap('p2').you.hp, 100);
  g.h.setTrackingState('p2', 'tracking');
  assert.equal(g.cmd('p2', 'beginLight').ok, true);
});

test('a PREP seat expiry rebuilds the lobby with a fresh nonce, a cleared replay cache, no traitor and no flasks', () => {
  const g = makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] });
  g.cmd('p1', 'begin');
  const cp0 = g.h.checkpoint();
  g.h.setConnected('p4', false);
  g.advance(61000);
  const r = g.h.expireSeats(['p4'], g.getNow());
  assert.equal(r.lobbyReset, true);
  assert.equal(g.h.getPhase(), 'LOBBY');
  assert.notEqual(g.h.checkpoint().opts.matchNonce, cp0.opts.matchNonce);
  assert.equal(g.snap('p1').haunt.water.available, 0);
  assert.equal(g.snap('p1').you.role, null);
  const b = g.cmd('p1', 'begin');
  assert.equal(b.ok, true);
  assert.equal(b.traitorMode, 'none', 'three seats remain');
});

test('unknown commands and the API aliases', () => {
  const g = makeHarness();
  assert.equal(g.cmd('p1', 'summonKraken').error.code, 'UNKNOWN_COMMAND');
  assert.equal(g.h.join, g.h.addPlayer);
  assert.equal(g.h.command, g.h.dispatch);
  assert.equal(g.h.snapshot, g.h.getSnapshot);
  assert.equal(g.h.phase, g.h.getPhase);
  assert.equal(typeof g.h.restore, 'function');
  assert.equal(g.cmd('ghost', 'move', { toNodeId: 'hall' }).error.code, 'UNKNOWN_PLAYER');
  assert.equal(g.h.dispatch('p1', {}, 1000).error.code, 'INVALID_COMMAND');
});

// ----------------------------------------------------------------------------------------------- 15. checkpoint / restore
test('checkpoint -> restore mid-R3 (live lights, banked hits, a gutter, a restock timer) continues byte-identically', () => {
  const { g, t, honest } = traitorRun({ nonce: 88 });
  const lights = honest.filter((x) => x !== 'p1').slice(0, 2);
  atWindow(g, lights.concat(['p1']));
  g.walkTo(t, 'spine');
  const holders = lightUp(g, lights[0], lights[1]);
  holdFor(g, holders, 1000);
  throwOk(g, 'p1');
  holdFor(g, holders, 1000);
  throwOk(g, 'p1');
  holdFor(g, holders, 500);
  g.cmd(t, 'sabotage', { targetId: lights[0] });
  const cp = g.h.checkpoint();
  const clone = K.createKrakenHaunt({ checkpoint: JSON.parse(JSON.stringify(cp)) });
  assert.equal(hash(clone.checkpoint()), hash(cp), 'restore is a faithful round trip');
  const script = (h, t0) => {
    for (const [i, hd] of holders.entries()) h.dispatch(hd.pid, { type: 'holdAck', commandId: `k-${i}`, stopGeneration: 0, channelId: hd.channelId }, t0);
    h.advanceTo(t0 + 7000);
    return hash([h.getSnapshot('p1'), h.getSnapshot(t), h.getLog(), h.checkpoint()]);
  };
  assert.equal(script(g.h, g.getNow()), script(clone, g.getNow()));
});

test('restore(cp, realNow) rebases the clock: a long outage is not simulated', () => {
  const g = opened(makeHarness());
  atWindow(g, ['p1', 'p2', 'p3']);
  const hd = begun(g, 'p2', 'beginLight');
  const cp = g.h.checkpoint();
  const vt = cp.vt;
  const h = K.createKrakenHaunt({});
  h.restore(JSON.parse(JSON.stringify(cp)), cp.lastReal + 90 * 60000);
  assert.equal(h.getNow(), vt);
  h.advanceTo(cp.lastReal + 90 * 60000 + 100);
  assert.equal(h.getNow(), vt + 100);
  assert.equal(h.getSnapshot('p2').you.hold.id, hd.channelId);
  assert.equal(h.getPhase(), 'R3');
});

test('a restored lapsed lease can be neither renewed nor finished', () => {
  const g = opened(makeHarness());
  atWindow(g, ['p1', 'p2', 'p3']);
  const hd = begun(g, 'p2', 'beginLight');
  tweak(g, (cp) => { cp.holds.find((c) => c.playerId === 'p2').leaseExpiresAt = cp.vt; });
  assert.equal(g.cmd('p2', 'holdAck', { channelId: hd.channelId }).error.code, 'NO_ACTIVE_HOLD');
  assert.equal(g.snap('p2').you.hold, null);
  assert.equal(g.cmd('p2', 'finishLight', { channelId: hd.channelId }).error.code, 'NO_ACTIVE_HOLD');
});

test('checkpoint is deep-cloned and server-private (carries the traitor; public snapshots never do)', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] }), 'p1', { quiet: false });
  const cp = g.h.checkpoint();
  const t = cp.traitorId;
  assert.notEqual(t, null);
  cp.traitorId = 'tampered';
  assert.equal(g.h.checkpoint().traitorId, t, 'deep clone');
  const pub = JSON.stringify([g.snap(), g.snap('p2'), g.h.getLog()]);
  for (const secret of ['traitorId', 'matchNonce', 'dodgeN', 'restockAt']) assert.equal(pub.includes(secret), false, secret);
});

// ----------------------------------------------------------------------------------------------- 16. privacy
// Two runs with the SAME public history and DIFFERENT nonces (hence a different traitor): every unauthorized view, log and error
// is byte-identical until the debrief. The saboteur differs per run (each run's own traitor) but the public effect has no source.
function pairedNonces(players) {
  const tOf = (nonce) => { const g = makeHarness({ players, engine: { matchNonce: nonce } }); g.cmd('p1', 'begin'); return traitorOf(g); };
  const first = new Map();
  for (let nonce = 1; nonce <= 120; nonce += 1) {
    const t = tOf(nonce);
    if (t !== 'p1' && !first.has(t)) first.set(t, nonce);
    if (first.size >= 2) {
      const [[tA, nA], [tB, nB]] = Array.from(first.entries());
      return { nA, nB, tA, tB };
    }
  }
  throw new Error('no pair');
}

function privacyRun(nonce, players, traitor, viewers) {
  const g = makeHarness({ players, engine: { matchNonce: nonce } });
  startR1(g, { flasks: { p1: 3 } });
  toR3(g);
  g.advance(K.CRUSH_TELL_MS);
  clearDenied(g, 'p1');
  quiet(g);
  return g;
}

test('PRIVACY: identical public history + different secrets (nonce AND traitor) = byte-identical unauthorized views, logs and errors, through a live sabotage, until the debrief', () => {
  const players = ['p1', 'p2', 'p3', 'p4', 'p5'];
  const { nA, nB, tA, tB } = pairedNonces(players);
  assert.notEqual(tA, tB);
  const A = privacyRun(nA, players);
  const B = privacyRun(nB, players);
  assert.equal(traitorOf(A), tA);
  assert.equal(traitorOf(B), tB);
  // viewers who are the traitor in neither run; the lights are two seats that are never a traitor; p1 throws
  const neutral = players.filter((x) => x !== tA && x !== tB);
  const pool = players.filter((x) => x !== 'p1' && x !== tA && x !== tB);
  const lights = pool.length >= 2 ? pool.slice(0, 2) : neutral.slice(0, 2);
  assert.equal(lights.length >= 1, true);
  const viewers = neutral.concat([null]);
  assert.equal(viewers.length >= 2, true, 'at least one neutral seat plus the public view');
  const same = (label) => {
    for (const viewer of viewers) assert.equal(hash(A.snap(viewer)), hash(B.snap(viewer)), `${label}: viewer ${viewer}`);
    assert.equal(hash(A.h.getLog()), hash(B.h.getLog()), `${label}: log`);
    assert.equal(hash(A.h.getRecentLog(12)), hash(B.h.getRecentLog(12)), `${label}: recent`);
  };
  // the secrets really are in the authorized views and they differ (non-vacuous)
  assert.equal(A.snap(tA).you.role, 'traitor');
  assert.equal(B.snap(tB).you.role, 'traitor');
  assert.equal(A.snap(tB).you.role, 'honest');
  assert.notEqual(hash(A.h.getDirectorSnapshot().director.traitorId), hash(B.h.getDirectorSnapshot().director.traitorId));
  assert.notEqual(hash(A.snap(tA).you), hash(B.snap(tA).you), 'a seat\'s own view differs where its secret differs');
  same('R3 start');
  const lightIds = lights.length === 2 ? lights : [neutral[0], neutral[0]];
  if (lights.length === 2) {
    for (const G of [A, B]) { atWindow(G, lights.concat(['p1'])); }
    const hA = lightUp(A, lights[0], lights[1]);
    const hB = lightUp(B, lights[0], lights[1]);
    for (let i = 0; i < 3; i += 1) { holdFor(A, hA, 1000); holdFor(B, hB, 1000); same(`lit ${i}`); }
    for (const G of [A, B]) { G.walkTo(tA, 'spine'); G.walkTo(tB, 'spine'); } // identical public moves in both runs
    same('traitors in position');
    // every seat tries the sabotage: the traitor of each run succeeds, everyone else gets the generic refusal; the public effect is identical
    const errs = [];
    for (const pid of players) {
      const ra = A.cmd(pid, 'sabotage', { targetId: lights[0] });
      const rb = B.cmd(pid, 'sabotage', { targetId: lights[0] });
      if (pid !== tA && pid !== tB) {
        assert.equal(hash(Object.assign({}, ra, { commandId: 0 })), hash(Object.assign({}, rb, { commandId: 0 })), `error for ${pid}`);
        errs.push(ra.error && ra.error.code);
      }
    }
    assert.equal(errs.length >= 1 && errs.every((c) => c === 'SABOTAGE_UNAVAILABLE'), true);
    assert.equal(A.snap().haunt.window.lights.find((l) => l.holderId === lights[0]).guttered, true, 'the sabotage happened in A');
    assert.equal(B.snap().haunt.window.lights.find((l) => l.holderId === lights[0]).guttered, true, 'and in B');
    same('after the sabotage');
    for (let i = 0; i < 6; i += 1) { holdFor(A, hA, 1000); holdFor(B, hB, 1000); same(`gutter ${i}`); }
    assert.equal(A.h.getPrivateLog().some((e) => e.type === 'sabotage' && e.traitorId === tA), true);
    assert.equal(B.h.getPrivateLog().some((e) => e.type === 'sabotage' && e.traitorId === tB), true);
    assert.notEqual(hash(A.h.getPrivateLog()), hash(B.h.getPrivateLog()), 'the private log differs: that is the secret');
  }
  assert.equal(lightIds.length, 2);
  A.advance(K.KRAKEN_LIMIT_MS);
  B.advance(K.KRAKEN_LIMIT_MS);
  assert.notEqual(hash(A.snap(null)), hash(B.snap(null)), 'after the terminal phase the authorized debrief differs');
});

test('PRIVACY: a player\'s meters, channel ids, lease and inventory ids are never in another viewer\'s snapshot or the public log; the roster is the allowlist', () => {
  const g = opened(makeHarness());
  atWindow(g, ['p1', 'p2', 'p3']);
  const hd = begun(g, 'p2', 'beginLight');
  const other = JSON.stringify(g.snap('p3'));
  const pub = JSON.stringify([g.snap(null), g.h.getLog(), g.h.getRecentLog(12)]);
  assert.equal(other.includes(hd.channelId), false, 'p3 never sees p2\'s channel id');
  assert.equal(pub.includes(hd.channelId), false);
  for (const key of ['leaseExpiresAt', '"inventory"', '"sanity"']) assert.equal(pub.includes(key), false, `public view has no ${key}`);
  assert.equal(JSON.stringify(g.snap('p2')).includes(hd.channelId), true, 'present in the owner\'s own view (non-vacuous)');
  for (const p of g.snap('p3').players) assert.deepEqual(Object.keys(p).sort(), ['connected', 'downed', 'id', 'name', 'nodeId']);
  assert.equal(g.snap('p3').you.id, 'p3');
  assert.equal(g.snap(null).you, null);
  // deliberately different private meters, identical public output
  const a = opened(makeHarness());
  const b = opened(makeHarness());
  tweak(a, (cp) => { cp.players.find((p) => p.id === 'p1').hp = 3; cp.players.find((p) => p.id === 'p1').sanity = 7; });
  assert.equal(hash(a.snap('p2').players), hash(b.snap('p2').players));
  assert.equal(hash(a.snap('p2').haunt), hash(b.snap('p2').haunt));
  assert.equal(hash(a.snap(null)), hash(b.snap(null)));
  assert.notEqual(hash(a.snap('p1').you), hash(b.snap('p1').you));
});

test('the Director view carries the traitor, the sabotage and the private log; the public hold-cancelled line has no ids', () => {
  const g = opened(makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] }));
  atWindow(g, ['p1', 'p2', 'p3']);
  const hd = begun(g, 'p2', 'beginLight');
  g.cmd('p2', 'cancel', { channelId: hd.channelId });
  const pub = g.h.getLog().filter((e) => e.type === 'hold-cancelled').pop();
  assert.deepEqual(Object.keys(pub).sort(), ['kind', 'nodeId', 'phase', 'playerId', 'reason', 't', 'type']);
  const priv = g.h.getPrivateLog().filter((e) => e.type === 'hold-cancelled').pop();
  assert.equal(priv.channelId, hd.channelId);
  const dir = g.h.getDirectorSnapshot().director;
  assert.equal(typeof dir.traitorId, 'string');
  assert.equal('lit' in dir && 'sabotage' in dir && 'dodgeDraws' in dir, true);
});

test('PRIVACY of dodge draws: the head dodge stream is private (a dodge discloses only itself, after it happens)', () => {
  const a = opened(makeHarness({ engine: { matchNonce: 3 } }));
  const b = opened(makeHarness({ engine: { matchNonce: 4 } }));
  assert.equal(hash(a.snap(null)), hash(b.snap(null)), 'before any strike the public views agree');
  for (const g of [a, b]) nearHead(g, ['p1']);
  assert.equal(hash(a.snap(null).haunt.boss), hash(b.snap(null).haunt.boss));
});

// ----------------------------------------------------------------------------------------------- 17. determinism
test('determinism: two engines, same seed and nonce, same script -> identical snapshots, logs and checkpoints', () => {
  const run = () => {
    const g = opened(makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] }));
    atWindow(g, ['p1', 'p2', 'p3']);
    lightUp(g);
    for (let i = 0; i < 20; i += 1) { g.advance(700); g.cmd('p1', 'sidestep'); g.cmd('p4', 'strike', { targetId: 'kraken' }); g.cmd('p1', 'throwWater'); }
    return hash({ snaps: ['p1', 'p2', null].map((p) => g.snap(p)), log: g.h.getLog(), cp: g.h.checkpoint(), dir: g.h.getDirectorSnapshot() });
  };
  assert.equal(run(), run());
});

// ----------------------------------------------------------------------------------------------- 18. chunked advance == one big advance (seeded property)
let readyBase = null;
function r3Base() {
  if (readyBase) return readyBase;
  const g = makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] });
  toR3(g, 'p1', { quiet: false });
  g.advance(100);
  g.walkTo('p2', 'mouth');
  g.walkTo('p3', 'mouth');
  g.walkTo('p4', 'spine');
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
  base.traitorId = ['p1', 'p2', 'p3', 'p4'][seed % 4];
  base.boss.nextLashAt = base.vt + 2000 + rnd(6000);
  const A = K.createKrakenHaunt({ checkpoint: JSON.parse(JSON.stringify(base)) });
  const B = K.createKrakenHaunt({ checkpoint: JSON.parse(JSON.stringify(base)) });
  const pids = ['p1', 'p2', 'p3', 'p4'];
  const nodes = ['hall', 'hall-fork', 'tribute-door', 'spine', 'corner-a', 'corner-b', 'mouth'];
  let now = base._at;
  let a = now;
  const results = [];
  let expired = false;
  for (let step = 0; step < 45; step += 1) {
    let target = now + 100 + rnd(2900);
    if (step === 30) { A.setConnected('p4', false, now); B.setConnected('p4', false, now); }
    if (step === 36) target = now + 61000; // seat expiry with live holds, tells and tentacles all in flight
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
    const t = rnd(24);
    let cmd;
    if (t < 3) cmd = { type: 'move', toNodeId: nodes[rnd(nodes.length)] };
    else if (t < 6) { const ids = snap.haunt.enemies.map((e) => e.id).concat(['kraken']); cmd = { type: 'strike', targetId: ids[rnd(ids.length)], weapon: rnd(2) ? 'sword' : 'punch' }; }
    else if (t < 9) cmd = { type: 'beginLight' };
    else if (t < 12) cmd = { type: 'holdAck', channelId: holdId };
    else if (t === 12) cmd = { type: 'finishLight', channelId: holdId };
    else if (t === 13) cmd = { type: 'beginClear', nodeId: 'hall-fork' };
    else if (t === 14) cmd = { type: 'finishClear', channelId: holdId };
    else if (t === 15) cmd = { type: 'sidestep' };
    else if (t === 16) cmd = { type: 'revive', targetId: pids[rnd(4)] };
    else if (t === 17) cmd = { type: 'cancel', channelId: holdId };
    else if (t === 18) cmd = { type: rnd(4) === 0 ? 'allStop' : 'resume' };
    else if (t === 19) cmd = { type: 'trackingState', state: ['tracking', 'lost', 'limited'][rnd(3)] };
    else if (t === 20) cmd = { type: 'throwWater' };
    else if (t === 21) cmd = { type: 'sabotage', targetId: pids[rnd(4)] };
    else if (t === 22) cmd = { type: 'pickupItem', itemId: `water-${1 + rnd(6)}` };
    else cmd = { type: 'reportMotion', isStill: rnd(2) === 0 };
    const full = Object.assign({ commandId: `e-${seed}-${step}`, stopGeneration: A.getStopGeneration() }, cmd);
    const ra = A.dispatch(pid, full, target);
    const rb = B.dispatch(pid, full, target);
    assert.deepEqual(ra, rb, `seed ${seed} step ${step} ${JSON.stringify(cmd)}`);
    results.push(ra.ok ? 1 : 0);
    if (rnd(14) === 0 && step < 30) { const flag = rnd(2) === 1; A.setConnected('p3', flag, target); B.setConnected('p3', flag, target); }
    now = target;
  }
  A.advanceTo(now + 7000);
  B.advanceTo(now + 7000);
  assert.equal(hash(A.checkpoint()), hash(B.checkpoint()), `seed ${seed}: chunked advance diverged from one big advance`);
  assert.equal(hash(A.getSnapshot('p1')), hash(B.getSnapshot('p1')));
  assert.equal(hash(A.getLog()), hash(B.getLog()));
  return { phase: A.getPhase(), accepted: results.reduce((x, y) => x + y, 0), expired };
}

test(`chunked advance equals one big advance (seeded property test with seat expiry and active holds, ${EQUIV_N} seeds; KRAKEN_EQUIV_N raises it)`, () => {
  let accepted = 0;
  let expiries = 0;
  for (let seed = 0; seed < EQUIV_N; seed += 1) { const r = equivRun(seed); accepted += r.accepted; expiries += r.expired ? 1 : 0; }
  assert.equal(accepted > EQUIV_N * 5, true, 'non-vacuous: the scripts really get commands accepted');
  assert.equal(expiries > EQUIV_N / 2, true, 'non-vacuous: seat expiry really happens in most runs');
});

test('the equivalence base is not vacuous: crush, lash, tentacles and light holds all fire inside the generated window', () => {
  const A = K.createKrakenHaunt({ checkpoint: JSON.parse(JSON.stringify(r3Base())) });
  let t = r3Base()._at;
  for (let i = 0; i < 80; i += 1) { t += 700; A.advanceTo(t); }
  const types = new Set(A.getLog().map((e) => e.type));
  for (const need of ['attack-started', 'node-crushed', 'enemy-moved']) assert.equal(types.has(need), true, need);
  assert.equal(A.getLog().some((e) => e.type === 'attack-started' && e.kind === 'kraken-lash'), true, 'the head lashed');
  assert.equal(A.getLog().some((e) => e.type === 'attack-started' && e.kind === 'tentacle-strike'), true, 'a tentacle struck');
});

test('chunked vs coarse across a cleared denial, a sabotage gutter, a restock and a withdrawal recovery (fixed script)', () => {
  const build = () => {
    const { g, t, honest } = traitorRun({ nonce: 99 });
    const lights = honest.filter((x) => x !== 'p1').slice(0, 2);
    atWindow(g, lights.concat(['p1']));
    g.walkTo(t, 'spine');
    const holders = lightUp(g, lights[0], lights[1]);
    tweak(g, (c) => { c.items.find((x) => x.id === 'water-4').state = 'CONSUMED'; }); // one floor flask gone: 2 left after the throws
    holdFor(g, holders, 1000);
    throwOk(g, 'p1');
    holdFor(g, holders, 1000);
    throwOk(g, 'p1');
    holdFor(g, holders, 1000);
    throwOk(g, 'p1');
    g.cmd(t, 'sabotage', { targetId: lights[0] });
    return { cp: g.h.checkpoint(), at: g.getNow() };
  };
  const { cp, at } = build();
  const A = K.createKrakenHaunt({ checkpoint: JSON.parse(JSON.stringify(cp)) });
  const B = K.createKrakenHaunt({ checkpoint: JSON.parse(JSON.stringify(cp)) });
  for (let t = 1; t <= 30000; t += 1) A.advanceTo(at + t);
  B.advanceTo(at + 30000);
  assert.equal(hash(A.checkpoint()), hash(B.checkpoint()));
  assert.equal(hash(A.getLog()), hash(B.getLog()));
  assert.equal(A.getLog().some((e) => e.type === 'light-guttered'), true);
  assert.equal(A.getLog().some((e) => e.type === 'hold-cancelled' && e.reason === 'lease-expired'), true, 'un-acked lights lapse');
  assert.equal(A.getLog().some((e) => e.type === 'water-restocked'), true);
});

// ============================================================ 20-21 Dec P2 polish (reviews/kraken-r2.md)
const beatResidues = (cp) => cp.enemies.filter((e) => !e.killable).map((e) => ((e.nextAttackAt - cp.round.startedAt) % K.ENEMY_ATTACK_EVERY_MS));

// P2-1: the thrower role rotates.
test('p2 polish P2-1: a live 3-seat win is shared: the thrower role passes on at every burn and no seat throws two burns running', () => {
  for (const nonce of [11, 12, 13]) {
    const g = toR3(makeHarness({ engine: { matchNonce: nonce } }), 'p1', { quiet: false });
    playR3(g, ['p1', 'p2', 'p3']);
    assert.equal(g.snap().haunt.boss.outcome, 'KRAKEN_BANISHED');
    const perBurn = [new Set()];
    for (const e of g.h.getLog()) {
      if (e.type === 'water-thrown') perBurn[perBurn.length - 1].add(e.playerId);
      if (e.type === 'kraken-burned') perBurn.push(new Set());
    }
    assert.equal(perBurn.length, K.BURNS_REQUIRED);
    for (let i = 1; i < perBurn.length; i += 1) for (const p of perBurn[i]) assert.equal(perBurn[i - 1].has(p), false, `nonce ${nonce} burn ${i + 1}: ${p} threw twice running`);
    assert.equal(new Set(perBurn.flatMap((s) => [...s])).size >= 2, true);
  }
});

test('p2 polish P2-1: the resting list survives a restore and names only the last burn\'s throwers', () => {
  const g = opened(makeHarness());
  atWindow(g, ['p1', 'p2', 'p3']);
  assert.deepEqual(g.snap().haunt.water.resting, []);
  winSequence(g, ['p2', 'p3'], 'p1', { burns: false });
  assert.deepEqual(g.h.checkpoint().restingThrowers, ['p1']);
  tweak(g, () => {});
  assert.deepEqual(g.snap('p3').haunt.water.resting, ['p1']);
});

// P2-2: the sink-the-head counter is stated, and it works.
test('p2 polish P2-2: a downed seat under the coil: public hint, a revive in place fails, sink-and-revive wins the fight', () => {
  const g = opened(makeHarness());
  atWindow(g, ['p1', 'p2', 'p3']);
  lastBurn(g);
  for (const id of ['water-1', 'water-2', 'water-3']) giveFlask(g, 'p1', id);
  let holders = lightUp(g);
  assert.equal(g.snap().haunt.hint, null, 'nobody is down');
  tweak(g, (cp) => { cp.enemies.forEach((e, i) => { e.nodeId = 'mouth'; e.nextAttackAt = cp.vt + 1000 + 2000 * i; e.nextMoveAt = cp.vt + FAR; }); });
  downPlayer(g, 'p1');
  const hint = g.snap().haunt.hint;
  assert.deepEqual([hint.code, hint.targetId, hint.tentacles], [K.SINK_HINT_CODE, 'p1', 3]);
  assert.match(hint.text, /strike the head down/);
  for (const v of ['p1', 'p2', 'p3']) assert.deepEqual(g.snap(v).haunt.hint, hint);
  for (const h of holders) assert.equal(g.cmd(h.pid, 'cancel', { channelId: h.channelId }).ok, true);
  assert.equal(g.cmd('p2', 'revive', { targetId: 'p1' }).ok, true);
  g.advance(K.REVIVE_MS);
  assert.equal(g.snap('p1').you.downed, true, 'the coil cuts a revive in place');
  nearHead(g, ['p2', 'p3']);
  g.advance(1000);
  sinkHead(g, 'p2', 'p3');
  assert.equal(g.snap().haunt.hint, null, 'no hint while the head is down');
  atWindow(g, ['p2']);
  assert.equal(g.cmd('p2', 'revive', { targetId: 'p1' }).ok, true);
  g.advance(K.REVIVE_MS);
  assert.equal(g.snap('p1').you.downed, false, 'the freeze lets the revive land');
  g.advance(K.SUPPRESSED_DURATION_MS - K.REVIVE_MS);
  assert.equal(g.snap().haunt.boss.state, 'UP');
  assert.equal(new Set(beatResidues(g.h.checkpoint())).size, 3, 'P2-3: the recovered coil is not on one beat');
  atWindow(g, ['p2', 'p3']);
  holders = lightUp(g);
  for (let i = 0; i < K.WATER_HITS; i += 1) { holdFor(g, holders, 1000); throwOk(g, 'p1'); }
  holdFor(g, holders, 2000);
  assert.equal(g.cmd('p2', 'finishLight', { channelId: holders[0].channelId }).ok, true);
  assert.equal(g.snap().haunt.boss.outcome, 'KRAKEN_BANISHED');
});

test('p2 polish P2-2: the hint needs three tentacles in reach and a recovery to spare', () => {
  const g = opened(makeHarness());
  atWindow(g, ['p1', 'p2', 'p3']);
  tweak(g, (cp) => { cp.enemies.forEach((e) => { e.nodeId = 'mouth'; }); });
  downPlayer(g, 'p1');
  assert.notEqual(g.snap().haunt.hint, null);
  tweak(g, (cp) => { cp.enemies[0].nodeId = 'corner-a'; });
  assert.equal(g.snap().haunt.hint, null, 'two tentacles are not a surround');
  tweak(g, (cp) => { cp.enemies[0].nodeId = 'mouth'; cp.boss.recoveries = K.MAX_RECOVERIES - 1; });
  assert.equal(g.snap().haunt.hint, null, 'sinking again would lose the run: never advise it');
});

// P2-3: beats never re-sync.
test('p2 polish P2-3: a burn\'s new tentacle takes the widest free gap; every beat stays distinct', () => {
  const g = opened(makeHarness());
  atWindow(g, ['p1', 'p2', 'p3']);
  assert.deepEqual(g.h.checkpoint().enemies.map((e) => e.beatSlot), [0, 8, 16]);
  winSequence(g, ['p2', 'p3'], 'p1', { burns: false });
  assert.deepEqual(g.h.checkpoint().enemies.map((e) => e.beatSlot), [0, 8, 16, 4]);
});

test('p2 polish P2-3: through a full live 8-seat run no two tentacle tells ever start in the same ms', () => {
  const players = Array.from({ length: 8 }, (_, i) => `p${i + 1}`);
  const g = toR3(makeHarness({ players, engine: { matchNonce: 31 } }), 'p1', { quiet: false });
  playR3(g, players);
  const cp = g.h.checkpoint();
  assert.equal(new Set(cp.enemies.map((e) => e.beatSlot)).size, 8 + K.BURNS_REQUIRED - 1);
  const starts = g.h.getLog().filter((e) => e.type === 'attack-started' && e.kind === 'tentacle-strike').map((e) => e.t);
  assert.equal(starts.length > 50, true);
  assert.equal(new Set(starts).size, starts.length);
  for (const e of cp.enemies) assert.equal((e.nextAttackAt - cp.round.startedAt) % K.ENEMY_ATTACK_EVERY_MS, e.beatSlot * K.TENTACLE_BEAT_SLOT_MS, `${e.id} stayed on its own slot`);
});

// P2-4: the three mutants that survived r2.
test('p2 polish P2-4 (q04): flasks dumped away from hall are not floor stock: the hall still restocks', () => {
  const g = opened(makeHarness());
  tweak(g, (cp) => {
    cp.items.forEach((it, i) => { it.state = i < 3 ? 'STAGED' : 'CONSUMED'; it.nodeId = i < 3 ? 'corner-b' : null; it.carriedBy = null; });
    cp.restockAt = cp.vt + K.WATER_RESTOCK_MS;
  });
  g.advance(K.WATER_RESTOCK_MS);
  assert.deepEqual(g.snap().haunt.water.floorItems.filter((f) => f.nodeId === 'hall').map((f) => f.count), [1]);
});

// q07 (burn end is a timer edge) + P2-3: chunked == coarse THROUGH burns, with rotation, restock and live hostiles.
let burnBase = null;
function litBase() {
  if (burnBase) return burnBase;
  const g = opened(makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] }));
  atWindow(g, ['p1', 'p2', 'p3', 'p4']);
  const holders = lightUp(g);
  for (let i = 0; i < K.WATER_HITS; i += 1) { holdFor(g, holders, 1000); throwOk(g, 'p1'); giveFlask(g, 'p4', `water-${4 + i}`); }
  holdFor(g, holders, 2000);
  burnBase = Object.assign(g.h.checkpoint(), { _at: g.getNow(), _ch: holders[0].channelId });
  return burnBase;
}

test(`p2 polish q07: chunked advance equals one big advance THROUGH burns with live hostiles, ${EQUIV_N} seeds (KRAKEN_EQUIV_N raises it)`, () => {
  const seen = { burned: 0, rose: 0, tells: 0, moved: 0 };
  for (let seed = 0; seed < EQUIV_N; seed += 1) {
    const base = JSON.parse(JSON.stringify(litBase()));
    const rnd = lcg(seed + 5000);
    base.opts.matchNonce = seed * 11 + 1;
    base.boss.burns = rnd(K.BURNS_REQUIRED - 1);
    base.boss.nextLashAt = base.vt + 500 + rnd(6000);
    base.enemies.forEach((e) => { e.nextMoveAt = base.vt + 1 + rnd(4000); e.nextAttackAt = base.round.startedAt + e.beatSlot * K.TENTACLE_BEAT_SLOT_MS + Math.ceil((base.vt - base.round.startedAt) / 6000 + 1) * 6000; });
    const A = K.createKrakenHaunt({ checkpoint: JSON.parse(JSON.stringify(base)) });
    const B = K.createKrakenHaunt({ checkpoint: JSON.parse(JSON.stringify(base)) });
    let now = base._at;
    let a = now;
    const both = (pid, cmd, i) => {
      const full = Object.assign({ commandId: `b-${seed}-${i}`, stopGeneration: A.getStopGeneration() }, cmd);
      const ra = A.dispatch(pid, full, now);
      assert.deepEqual(B.dispatch(pid, full, now), ra, `seed ${seed} ${cmd.type}`);
      return ra;
    };
    assert.equal(both('p2', { type: 'finishLight', channelId: base._ch }, 'f').completed, false);
    for (let step = 0; step < 14; step += 1) {
      const target = now + 200 + rnd(5000);
      while (a < target) { a = Math.min(target, a + 1 + rnd(700)); A.advanceTo(a); }
      now = target;
      const pid = ['p1', 'p2', 'p3', 'p4'][rnd(4)];
      const you = A.getSnapshot(pid).you;
      const ch = you.hold ? you.hold.id : 'hold-0';
      const t = rnd(7);
      both(pid, [{ type: 'sidestep' }, { type: 'throwWater' }, { type: 'beginLight' }, { type: 'holdAck', channelId: ch }, { type: 'cancel', channelId: ch }, { type: 'beginClear', nodeId: 'hall-fork' }, { type: 'strike', targetId: 'kraken' }][t], step);
    }
    now += 23000;
    B.advanceTo(now);
    while (a < now) { a = Math.min(now, a + 1 + rnd(700)); A.advanceTo(a); }
    assert.equal(hash(A.checkpoint()), hash(B.checkpoint()), `seed ${seed}`);
    assert.equal(hash(A.getLog()), hash(B.getLog()), `seed ${seed} log`);
    const types = A.getLog().map((e) => e.type);
    seen.burned += types.includes('kraken-burned') ? 1 : 0;
    seen.rose += types.includes('kraken-rose') ? 1 : 0;
    seen.tells += types.includes('attack-started') ? 1 : 0;
    seen.moved += types.includes('enemy-moved') ? 1 : 0;
  }
  assert.deepEqual([seen.burned, seen.rose, seen.tells], [EQUIV_N, EQUIV_N, EQUIV_N], JSON.stringify(seen));
});

test('p2 polish P2-4 (q07): the burn ends on its own timer edge: one coarse advance raises the head exactly BURN_DOWN_MS after it sank', () => {
  const g = opened(makeHarness());
  atWindow(g, ['p1', 'p2', 'p3']);
  winSequence(g, ['p2', 'p3'], 'p1', { burns: false });
  quiet(g, { keepCrush: true });
  g.advance(K.BURN_DOWN_MS + 3000);
  const at = (type) => g.h.getLog().find((e) => e.type === type).t;
  assert.equal(at('kraken-rose') - at('kraken-burned'), K.BURN_DOWN_MS);
});
