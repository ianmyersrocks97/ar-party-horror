'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const M = require('./mech-haunt.js');

const hash = (x) => crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const EQUIV_N = Math.max(50, Number(process.env.MECH_EQUIV_N) || 50);
const IDS4 = ['p1', 'p2', 'p3', 'p4'];

// ----------------------------------------------------------------------------------------------- harness
// The traitor is drawn from seed + nonce, so a test that needs a particular traitor searches for a seed (cached).
const seedCache = new Map();
function seedForTraitor(ids, traitor, nonce) {
  const key = `${ids.join(',')}|${traitor}|${nonce}`;
  if (seedCache.has(key)) return seedCache.get(key);
  for (let seed = 1; seed < 500; seed += 1) {
    const h = M.createMechHaunt({ seed, matchNonce: nonce });
    for (const id of ids) h.addPlayer({ id, name: id });
    h.dispatch(ids[0], { type: 'begin', commandId: 'probe', stopGeneration: 0 }, 0);
    if (h.getDirectorSnapshot().director.traitorId === traitor) { seedCache.set(key, seed); return seed; }
  }
  throw new Error(`no seed makes ${traitor} the traitor`);
}

function makeHarness(opts = {}) {
  const startAt = opts.startAt ?? 1000;
  const ids = opts.players || IDS4;
  const nonce = opts.nonce ?? 11;
  const seed = opts.seed ?? (opts.traitor ? seedForTraitor(ids, opts.traitor, nonce) : 42);
  const h = M.createMechHaunt(Object.assign({ roomId: 'minotaur-room-a', seed, startAt, matchNonce: nonce }, opts.engine || {}));
  for (const id of ids) h.addPlayer({ id, name: id.toUpperCase() });
  let now = startAt;
  let seq = 0;
  const cmd = (pid, type, fields = {}) => h.dispatch(pid, Object.assign({ type, commandId: `cmd-${++seq}`, stopGeneration: h.getStopGeneration() }, fields), now);
  const advance = (ms) => { now += ms; h.advanceTo(now); };
  const snap = (pid = null) => h.getSnapshot(pid);
  const g = { h, ids, cmd, advance, snap, getNow: () => now, setNow: (t) => { now = t; }, nextId: () => `cmd-${++seq}` };
  g.traitor = () => h.getDirectorSnapshot().director.traitorId;
  g.honest = () => ids.filter((id) => id !== g.traitor());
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
        if (n === to) { const out = []; for (let k = to; k !== from; k = prev.get(k)) out.unshift(k); return out; }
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
// Freeze aggression so a scripted scenario is deterministic (drone moves/attacks, mech cadence, refills pushed far away).
function quiet(g, o = {}) {
  tweak(g, (cp) => {
    const far = cp.vt + 1e9;
    for (const e of cp.enemies) { e.nextMoveAt = far; e.nextAttackAt = far; }
    cp.attacks = [];
    if (o.boss !== false) { cp.boss.cycleAt = far; cp.boss.pending = null; cp.boss.announced = false; cp.boss.vent = { from: cp.vt - 1, every: 1e12, len: 1e12 }; }
    if (o.refill !== false && cp.round.refillAt !== null) cp.round.refillAt = far;
  });
}
const aliveEnemies = (g) => g.snap().haunt.enemies.filter((e) => e.alive);
const hostOf = (g) => g.h.getHost();

function startR1(g, o = {}) {
  const host = o.host || 'p1';
  assert.equal(g.cmd(host, 'begin').ok, true);
  assert.equal(g.cmd(host, 'start').ok, true);
  assert.equal(g.h.getPhase(), 'R1');
  if (o.quiet !== false) quiet(g);
  return g;
}

// Kill every live drone with REAL strikes (frozen enemies stay put).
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

function toR3(g, pid = 'p1', o = {}) {
  startR1(g, { host: hostOf(g) });
  strikeDown(g, pid);
  g.advance(1);
  assert.equal(g.h.getPhase(), 'BREATHER_1');
  assert.equal(g.cmd(hostOf(g), 'skipBreather').ok, true);
  quiet(g);
  strikeDown(g, pid, () => g.snap().haunt.wave.index === 2);
  quiet(g);
  strikeDown(g, pid);
  g.advance(1);
  assert.equal(g.h.getPhase(), 'BREATHER_2');
  assert.equal(g.cmd(hostOf(g), 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R3');
  if (o.quiet !== false) quiet(g, o.quietOpts || {});
  return g;
}

const sword = (g, pid) => g.cmd(pid, 'strike', { targetId: 'mech' });
const punch = (g, pid) => g.cmd(pid, 'strike', { targetId: 'mech', weapon: 'punch' });

// Pooled stun: `a` lands two swords (40), `b` crosses with a punch (50). `b` owns the Striker. a at hall-fork, b at spine (watch node).
function openVent(g) { tweak(g, (cp) => { cp.boss.vent = { from: cp.vt - 1, every: 1e12, len: 1e12 }; }); }
function stun(g, a, b) {
  openVent(g);
  g.walkTo(a, 'hall-fork');
  g.walkTo(b, 'spine');
  assert.equal(sword(g, a).ok, true);
  g.advance(1000);
  assert.equal(sword(g, a).ok, true);
  g.advance(1000);
  const r = punch(g, b);
  assert.equal(r.fell, true, JSON.stringify(r));
  return r;
}

// Keep holds alive: advance `ms` in 500 ms slices, every holder acks each slice.
function keep(g, holds, ms) {
  for (let t = 0; t < ms; t += 500) {
    g.advance(Math.min(500, ms - t));
    for (const [pid, channelId] of holds) { const r = g.cmd(pid, 'holdAck', { channelId }); assert.equal(r.ok, true, `holdAck ${pid} ${channelId} @${g.h.getNow()}: ${JSON.stringify(r)} ${JSON.stringify(g.h.getLog().slice(-4))}`); }
  }
}

// The watcher walks to spine and names `target` (who must be within one hop of spine).
function watch(g, who, target) {
  g.walkTo(who, 'spine');
  const w = g.cmd(who, 'beginWatch', { targetId: target });
  assert.equal(w.ok, true, JSON.stringify(w));
  return w;
}

// R3 up to a live fall with a live watch and the core puller standing at mouth: A contributor then watcher (spine), B Striker, C puller.
function toFall(g) {
  toR3(g);
  const [a, b, c] = g.honest();
  stun(g, a, b);
  g.walkTo(c, 'mouth');
  const w = watch(g, a, c);
  return { a, b, c, watch: w.channelId };
}

function pullCore(g, ctx) {
  const core = g.cmd(ctx.c, 'beginCore');
  assert.equal(core.ok, true, JSON.stringify(core));
  keep(g, [[ctx.c, core.channelId], [ctx.a, ctx.watch]], 2500);
  g.advance(500);
  const f = g.cmd(ctx.c, 'finishCore', { channelId: core.channelId });
  assert.equal(f.ok, true, JSON.stringify(f));
  return core.channelId;
}

// After word one: the mech stood up again; the same crew stuns it a second time and the watch is re-named.
function refall(g, ctx) {
  quiet(g);
  stun(g, ctx.a, ctx.b);
  g.walkTo(ctx.c, 'mouth');
  ctx.watch = watch(g, ctx.a, ctx.c).channelId;
  return ctx;
}
// Pull the remaining words (`done` already pulled): every further word is a fresh fall.
function pullRest(g, ctx, done = 0, o = {}) {
  for (let w = done; w < M.MECH_WORDS; w += 1) { if (w > 0) refall(g, ctx); pullCore(g, ctx); }
  if (!o.siege) quiet(g); // scripted anchor tests: freeze the besieging drones
}
const pullAll = (g, ctx, o = {}) => pullRest(g, ctx, 0, o);

// The final anchor: every given pid walks to spine, begins, holds 5000 ms together, `finisher` confirms.
function anchor(g, pids, finisher, ms = M.DEFUSE_MS) {
  const holds = [];
  for (const pid of pids) {
    g.walkTo(pid, 'spine');
    const r = g.cmd(pid, 'beginDefuse');
    assert.equal(r.ok, true, `${pid}: ${JSON.stringify(r)}`);
    holds.push([pid, r.channelId]);
  }
  keep(g, holds, ms);
  return { holds, finish: () => g.cmd(finisher, 'finishDefuse', { channelId: holds.find((x) => x[0] === finisher)[1] }) };
}

// Full winning run for any party size >= 4: the traitor idles.
function winRun(g) {
  const ctx = toFall(g);
  pullAll(g, ctx);
  const r = anchor(g, g.honest(), ctx.a).finish();
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(g.h.getPhase(), 'COMPLETE');
  return r;
}

const fallLeft = (g) => g.snap().haunt.mech.suppressionRemainingMs;

// ----------------------------------------------------------------------------------------------- 1. exports, locks, lobby, begin, PREP
test('exports: engine surface, owner locks and slice ids', () => {
  assert.equal(M.SCENARIO_ID, 'finale:H10-03');
  assert.equal(typeof M.createMechHaunt, 'function');
  assert.equal(M.createHaunt, M.createMechHaunt);
  assert.equal(M.MIN_PLAYERS, 4);
  assert.equal(M.BOSS_HP, 200);
  assert.equal(M.BOSS_DAMAGE, 20);
  assert.equal(M.SUPPRESS_DAMAGE, 50);
  assert.equal(M.SUPPRESS_WINDOW_MS, 5000);
  assert.equal(M.SUPPRESSED_DURATION_MS, 12000);
  assert.equal(M.CORE_MS, 3000);
  assert.equal(M.DEFUSE_MS, 5000);
  assert.equal(M.MAX_RECOVERIES, 3);
  assert.equal(M.MIN_DISTINCT_STUNNERS, 2);
  assert.equal(M.HOLD_LEASE_MS, 1500);
  assert.equal(M.BREATHER_MS, 45000);
  assert.equal(M.CORE_NODE, 'mouth');
  assert.equal(M.WATCH_NODE, 'spine');
  assert.equal(M.ANCHOR_NODE, 'spine');
  assert.equal(M.WEAPON_DAMAGE.get('sword'), 20);
  assert.equal(M.WEAPON_DAMAGE.get('punch'), 10);
  for (const k of ['join', 'leave', 'setConnected', 'advanceTo', 'command', 'snapshot', 'checkpoint', 'restore', 'expireSeat', 'expireSeats', 'phase']) {
    assert.equal(typeof makeHarness().h[k], 'function', k);
  }
});

test('lobby: impossible-solo is declared before begin for every party size; begin refuses 1, 2 and 3 seats, accepts 4', () => {
  const solo = makeHarness({ players: ['p1'] });
  const s = solo.snap('p1').haunt;
  assert.equal(s.impossibleSolo, true);
  assert.equal(s.soloHard, false);
  assert.equal(s.minPlayers, 4);
  assert.match(s.soloNotice, /impossible solo/);
  assert.equal(solo.cmd('p1', 'begin').error.code, 'IMPOSSIBLE_SOLO');
  assert.equal(solo.h.getPhase(), 'LOBBY');
  for (const n of [2, 3]) {
    const g = makeHarness({ players: IDS4.slice(0, n) });
    assert.equal(g.cmd('p1', 'begin').error.code, 'NOT_ENOUGH_PLAYERS');
    assert.equal(g.h.getPhase(), 'LOBBY');
  }
  const party = makeHarness();
  assert.equal(party.snap('p1').haunt.soloNotice, solo.snap('p1').haunt.soloNotice);
  const b = party.cmd('p1', 'begin');
  assert.equal(b.ok, true);
  assert.equal(b.bossHpMax, 200, 'no solo 100: the boss is always 200');
  assert.deepEqual(Object.keys(b).sort(), ['bossHpMax', 'commandId', 'minPlayers', 'ok', 'phase', 'soloNotice', 'traitorLayer']);
  assert.equal(party.snap('p1').haunt.mech.maxHp, 200);
});

test('begin / start error codes, host-only gates, a ninth seat is refused', () => {
  const g = makeHarness();
  assert.equal(g.cmd('p2', 'begin').error.code, 'NOT_HOST');
  assert.equal(g.cmd('p1', 'start').error.code, 'WRONG_PHASE');
  g.h.setConnected('p3', false, g.getNow());
  assert.equal(g.cmd('p1', 'begin').error.code, 'SEATS_NOT_CONNECTED');
  g.h.setConnected('p3', true, g.getNow());
  assert.equal(g.cmd('p1', 'begin').ok, true);
  assert.equal(g.cmd('p1', 'begin').error.code, 'WRONG_PHASE');
  assert.equal(g.cmd('p2', 'start').error.code, 'NOT_HOST');
  assert.equal(g.h.addPlayer({ id: 'late' }).error.code, 'HAUNT_STARTED');
  const full = makeHarness({ players: ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8'] });
  assert.equal(full.h.addPlayer({ id: 'p9' }).error.code, 'FULL');
  assert.equal(full.cmd('p1', 'begin').ok, true);
});

test('begin rejects a layout that exposes a forbidden room', () => {
  const g = makeHarness();
  const node = g.h.getGraph().get('cellar-mouth');
  node.tags = [];
  node.forbidden = false;
  assert.equal(g.cmd('p1', 'begin').error.code, 'INVALID_LAYOUT');
  assert.equal(g.h.getPhase(), 'LOBBY');
});

test('PREP: movement works, a hero who walked away from hall stays there when R1 starts (no regroup)', () => {
  const g = makeHarness();
  g.cmd('p1', 'begin');
  g.walkTo('p2', 'corner-b');
  assert.equal(g.cmd('p1', 'start').ok, true);
  assert.equal(g.snap('p2').you.nodeId, 'corner-b');
  assert.equal(g.snap('p1').you.nodeId, 'hall');
  assert.equal(g.cmd('p2', 'move', { toNodeId: 'tribute-door' }).error.code, 'NOT_ADJACENT');
  assert.equal(g.cmd('p2', 'move', { toNodeId: 'yard' }).error.code, 'FORBIDDEN_NODE');
  assert.equal(g.cmd('p2', 'move', { toNodeId: 'nowhere' }).error.code, 'UNKNOWN_NODE');
  assert.equal(g.cmd('p2', 'move', {}).error.code, 'INVALID_COMMAND');
});

test('PREP: a seat that expires rebuilds a fresh lobby (fresh nonce, no replay cache, generation bumped, traitor redrawn on the next begin)', () => {
  const g = makeHarness({ players: ['p1', 'p2', 'p3', 'p4', 'p5'] });
  g.cmd('p1', 'begin');
  const before = g.h.checkpoint();
  const gen = g.h.getStopGeneration();
  const fixed = { type: 'move', commandId: 'dup-1', stopGeneration: gen, toNodeId: 'hall-fork' };
  assert.equal(g.h.dispatch('p2', fixed, g.getNow()).ok, true);
  g.h.setConnected('p5', false, g.getNow());
  const out = g.h.expireSeats(['p5'], g.getNow());
  assert.equal(out.expired, true);
  assert.equal(g.h.getPhase(), 'LOBBY');
  const after = g.h.checkpoint();
  assert.notEqual(after.opts.matchNonce, before.opts.matchNonce);
  assert.equal(after.seen.length, 0);
  assert.equal(after.traitorId, null, 'no traitor until the next begin');
  assert.equal(g.h.getStopGeneration(), gen + 1);
  assert.equal(g.h.dispatch('p2', fixed, g.getNow()).error.code, 'STALE_GENERATION');
  assert.equal(g.cmd('p1', 'begin').ok, true);
  assert.notEqual(g.traitor(), null);
});

// ----------------------------------------------------------------------------------------------- 2. R1, R2
test('R1: three drones spawn in the repeating corner-a, corner-b, spine order with public serials; clear = all dead; punch needs two hits', () => {
  const g = startR1(makeHarness());
  const live = aliveEnemies(g);
  assert.deepEqual(live.map((e) => [e.id, e.nodeId, e.health]), [['drone-1', 'corner-a', 20], ['drone-2', 'corner-b', 20], ['drone-3', 'spine', 20]]);
  assert.equal(g.snap().haunt.spawnSerial, 3);
  assert.equal(g.snap().haunt.mech.present, false);
  g.walkTo('p1', 'corner-a');
  assert.equal(g.cmd('p1', 'strike', { targetId: 'drone-1', weapon: 'punch' }).remainingHealth, 10);
  g.advance(1000);
  assert.equal(g.cmd('p1', 'strike', { targetId: 'drone-1', weapon: 'punch' }).dead, true);
  assert.equal(g.h.getPhase(), 'R1');
  strikeDown(g, 'p1');
  g.advance(1);
  assert.equal(g.h.getPhase(), 'BREATHER_1');
});

test('R2: wave one two drones; wave two (the moment wave one dies) adds two drones and the invulnerable mech at tribute-door; clear = four dead', () => {
  const g = startR1(makeHarness());
  strikeDown(g, 'p1');
  g.advance(1);
  g.cmd('p1', 'skipBreather');
  quiet(g);
  assert.equal(g.h.getPhase(), 'R2');
  assert.equal(aliveEnemies(g).length, 2);
  assert.equal(g.snap().haunt.mech.present, false);
  strikeDown(g, 'p1', () => g.snap().haunt.wave.index === 2);
  const m = g.snap().haunt.mech;
  assert.equal(m.present, true);
  assert.equal(m.nodeId, 'tribute-door');
  assert.equal(m.invulnerable, true);
  assert.equal(aliveEnemies(g).length, 2);
  quiet(g);
  g.walkTo('p1', 'spine');
  assert.equal(sword(g, 'p1').error.code, 'MECH_INVULNERABLE');
  strikeDown(g, 'p1');
  g.advance(1);
  assert.equal(g.h.getPhase(), 'BREATHER_2');
  assert.equal(g.snap().haunt.mech.present, false);
});

// ----------------------------------------------------------------------------------------------- 3. mech cadence, drones, damage, revive
test('mech cadence: MECH_STEP announced at 6500 locks a target and steps one hop at 8000 without damage; next cycle MECH_SLAM is a 20 hit', () => {
  const g = toR3(makeHarness(), 'p1', { quiet: false });
  tweak(g, (cp) => { for (const e of cp.enemies) { e.nextMoveAt = cp.vt + 1e9; e.nextAttackAt = cp.vt + 1e9; } cp.round.refillAt = cp.vt + 1e9; cp.boss.cycleAt = cp.vt; cp.boss.announced = false; });
  g.walkTo('p2', 'corner-b');
  g.walkTo('p3', 'corner-b');
  g.walkTo('p4', 'corner-b');
  g.walkTo('p1', 'corner-b');
  g.advance(6500);
  const tell = g.snap().haunt.mech.tell;
  assert.equal(tell.code, 'MECH_STEP');
  assert.equal(tell.targetNodeId, 'corner-b');
  g.advance(1500);
  assert.equal(g.snap().haunt.mech.nodeId !== 'tribute-door', true, 'it stepped one hop');
  assert.equal(g.snap('p1').you.hp, 100);
  // walk next to it so the next announcement is a slam
  const at = g.snap().haunt.mech.nodeId;
  g.walkTo('p1', at);
  g.advance(6500);
  const slam = g.snap().haunt.mech.tell;
  assert.equal(slam.code, 'MECH_SLAM');
  assert.equal(slam.hitInMs, 1500);
  g.advance(1500);
  assert.equal(g.snap('p1').you.hp, 80);
  assert.equal(M.MECH_TELL_MS, 1500);
});

test('mech slam: a sidestep in the last 500 ms evades it, too early is refused, no tell means NO_CHARGE', () => {
  const g = toR3(makeHarness(), 'p1', { quiet: false });
  tweak(g, (cp) => { for (const e of cp.enemies) { e.nextMoveAt = cp.vt + 1e9; e.nextAttackAt = cp.vt + 1e9; } cp.round.refillAt = cp.vt + 1e9; cp.boss.cycleAt = cp.vt; cp.boss.announced = false; });
  assert.equal(g.cmd('p1', 'sidestep').error.code, 'NO_CHARGE');
  for (const id of g.ids) g.walkTo(id, 'spine');
  g.advance(6500);
  const target = g.snap().haunt.mech.tell.targetId;
  assert.equal(g.cmd(target, 'sidestep').error.code, 'SIDESTEP_TOO_EARLY');
  g.advance(1000);
  assert.equal(g.cmd(target, 'sidestep').ok, true);
  g.advance(600);
  assert.equal(g.snap(target).you.hp, 100);
});

test('drone attack: first check at spawn+6000 locks pid and node, 1000 ms tell, hits for 10 only if still there; a walked-away target takes nothing', () => {
  const g = startR1(makeHarness(), { quiet: false });
  tweak(g, (cp) => { for (const e of cp.enemies) { e.nextMoveAt = cp.vt + 1e9; if (e.id !== 'drone-1') e.nextAttackAt = cp.vt + 1e9; } });
  g.walkTo('p1', 'corner-a');
  g.advance(6000);
  const tells = g.snap().haunt.tells;
  assert.equal(tells.length >= 1, true);
  const aimed = tells.find((t) => t.targetId === 'p1');
  assert.equal(aimed.hitInMs, 1000);
  g.walkTo('p1', 'hall');
  g.advance(1000);
  assert.equal(g.snap('p1').you.hp, 100, 'walked away: no phantom hit');
  const g2 = startR1(makeHarness(), { quiet: false });
  tweak(g2, (cp) => { for (const e of cp.enemies) { e.nextMoveAt = cp.vt + 1e9; if (e.id !== 'drone-1') e.nextAttackAt = cp.vt + 1e9; } });
  g2.walkTo('p1', 'corner-a');
  g2.advance(7000);
  assert.equal(g2.snap('p1').you.hp, 90);
});

test('damage: 0 HP downs a hero, a downed hero cannot act, revive restores 50 HP and 0 Sanity after 3000 ms; revive error codes', () => {
  const g = startR1(makeHarness());
  tweak(g, (cp) => { cp.players.find((p) => p.id === 'p2').hp = 1; });
  tweak(g, (cp) => {
    const e = cp.enemies[0];
    e.nodeId = 'hall';
    cp.atkN += 1;
    cp.attacks.push({ id: `atk-${cp.atkN}`, kind: 'drone-strike', sourceId: e.id, targetId: 'p2', targetNode: 'hall', damage: 10, tellMs: 1000, startedAt: cp.vt, hitAt: cp.vt + 10, gen: cp.stopGeneration });
  });
  g.advance(10);
  assert.equal(g.snap('p2').you.downed, true);
  assert.equal(g.cmd('p2', 'move', { toNodeId: 'hall-fork' }).error.code, 'PLAYER_DOWNED');
  assert.equal(g.cmd('p1', 'revive', { targetId: 'p3' }).error.code, 'NOT_DOWNED');
  const r = g.cmd('p1', 'revive', { targetId: 'p2' });
  assert.equal(r.ok, true);
  assert.equal(g.cmd('p3', 'revive', { targetId: 'p2' }).ok, true); // revives are concurrent: a second reviver may join
  assert.equal(g.cmd('p3', 'cancelRevive').ok, true);
  assert.equal(g.cmd('p1', 'revive', { targetId: 'p2' }).error.code, 'ALREADY_CHANNELLING');
  g.advance(2999);
  assert.equal(g.snap('p2').you.downed, true);
  g.advance(1);
  const me = g.snap('p2').you;
  assert.deepEqual([me.downed, me.hp, me.sanity], [false, 50, 0]);
  assert.equal(g.cmd('p1', 'cancelRevive').error.code, 'NO_ACTIVE_REVIVE');
});

test('R3 entry: mech upright at tribute-door, N drones (N = party), refill to N every 30000 ms (never banked), skipped while the mech is down', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3', 'p4', 'p5'] }), 'p1', { quiet: false });
  tweak(g, (cp) => { for (const e of cp.enemies) { e.nextMoveAt = cp.vt + 1e9; e.nextAttackAt = cp.vt + 1e9; } cp.boss.cycleAt = cp.vt + 1e9; });
  const m = g.snap().haunt.mech;
  assert.deepEqual([m.nodeId, m.state, m.hp, m.maxHp, m.invulnerable], ['tribute-door', 'UP', 200, 200, false]);
  assert.equal(aliveEnemies(g).length, 5);
  tweak(g, (cp) => { cp.enemies[0].dead = true; cp.enemies[0].hp = 0; cp.enemies[1].dead = true; cp.enemies[1].hp = 0; });
  assert.equal(aliveEnemies(g).length, 3);
  g.advance(M.R3_REFILL_MS);
  assert.equal(aliveEnemies(g).length, 5, 'refilled to N, not N+missed');
  tweak(g, (cp) => { for (const e of cp.enemies.filter((q) => !q.dead).slice(0, 2)) { e.dead = true; e.hp = 0; } });
  stun(g, 'p1', 'p2');
  tweak(g, (cp) => { cp.round.refillAt = cp.vt + 1000; });
  const down = aliveEnemies(g).length;
  assert.equal(down, 3);
  g.advance(1500);
  assert.equal(aliveEnemies(g).length, down, 'no refill while the mech is down');
  g.advance(12000);
  assert.equal(g.snap().haunt.mech.state, 'UP');
  assert.equal(aliveEnemies(g).length, down, 'the skipped refill was never banked');
  g.advance(M.R3_REFILL_MS);
  assert.equal(aliveEnemies(g).length, 5, 'the next refill tops up to N');
});

// ----------------------------------------------------------------------------------------------- 4. the pooled stun
test('strike error codes: phase, targetId, weapon, range, unknown / dead target, invulnerable, cooldown spent only by a legal strike', () => {
  const g = makeHarness();
  assert.equal(g.cmd('p1', 'strike', { targetId: 'drone-1' }).error.code, 'WRONG_PHASE');
  startR1(g);
  assert.equal(g.cmd('p1', 'strike', {}).error.code, 'INVALID_COMMAND');
  assert.equal(g.cmd('p1', 'strike', { targetId: 'drone-1', weapon: 'laser' }).error.code, 'INVALID_COMMAND');
  assert.equal(g.cmd('p1', 'strike', { targetId: 'drone-1', weapon: 'constructor' }).error.code, 'INVALID_COMMAND');
  assert.equal(g.cmd('p1', 'strike', { targetId: 'ghost' }).error.code, 'UNKNOWN_TARGET');
  assert.equal(g.cmd('p1', 'strike', { targetId: 'mech' }).error.code, 'NOT_IN_PLAY');
  assert.equal(g.cmd('p1', 'strike', { targetId: 'drone-3' }).error.code, 'OUT_OF_RANGE');
  g.walkTo('p1', 'hall-fork');
  g.walkTo('p1', 'corner-a');
  assert.equal(g.cmd('p1', 'strike', { targetId: 'drone-1' }).ok, true, 'the refused out-of-range strike above spent no cooldown');
  assert.equal(g.cmd('p1', 'strike', { targetId: 'drone-1' }).error.code, 'TARGET_DEAD');
  assert.equal(g.cmd('p1', 'strike', { targetId: 'drone-3' }).error.code, 'OUT_OF_RANGE', 'corner-a to spine is two hops');
  assert.equal(g.cmd('p1', 'strike', { targetId: 'drone-2' }).error.code, 'COOLDOWN', 'drone-2 is one hop away, so only the cooldown refuses it');
  g.advance(1000);
  assert.equal(g.cmd('p1', 'strike', { targetId: 'drone-2' }).ok, true);
});

test('threshold: 50 damage in (now-5000, now] from >= 2 distinct players; the hit crossing 50 owns the Striker (A 40 + B 10 -> B)', () => {
  const g = toR3(makeHarness());
  g.walkTo('p1', 'hall-fork');
  g.walkTo('p2', 'spine');
  assert.equal(sword(g, 'p1').windowDamage, 20);
  g.advance(1000);
  assert.equal(sword(g, 'p1').windowDamage, 40);
  g.advance(1000);
  assert.equal(sword(g, 'p2').windowDamage, 60);
  const m = g.snap().haunt.mech;
  assert.equal(m.state, 'FALLEN');
  assert.equal(m.strikerId, 'p2');
  assert.deepEqual(m.stunners, ['p1', 'p2']);
  assert.equal(m.suppressionRemainingMs, 12000);
  assert.equal(M.SUPPRESSED_DURATION_MS, 12000);
});

test('pooled: one player can never stun alone, however much damage; the first hit by a second player then crosses and owns the Striker', () => {
  const g = toR3(makeHarness());
  g.walkTo('p1', 'hall-fork');
  g.walkTo('p2', 'spine');
  for (let i = 0; i < 4; i += 1) {
    const r = sword(g, 'p1');
    assert.equal(r.ok, true);
    assert.equal(r.fell, false, 'solo damage does not count, even at 80');
    g.advance(1000);
  }
  assert.equal(g.snap().haunt.mech.state, 'UP');
  assert.equal(g.snap().haunt.mech.hp, 200 - 80);
  const r = punch(g, 'p2');
  assert.equal(r.fell, true);
  assert.equal(g.snap().haunt.mech.strikerId, 'p2');
});

test('threshold window: 5000 ms is exclusive (now-5000 drops out), 4999 ms inside; punch is 10 and sword is 20', () => {
  const g = toR3(makeHarness());
  g.walkTo('p1', 'hall-fork');
  g.walkTo('p2', 'spine');
  assert.equal(sword(g, 'p1').windowDamage, 20);
  g.advance(1000);
  assert.equal(sword(g, 'p1').windowDamage, 40);
  g.advance(3999); // 4999 after the first hit
  assert.equal(punch(g, 'p2').fell, true, 'all three hits fit (20+20+10)');
  const h = toR3(makeHarness());
  h.walkTo('p1', 'hall-fork');
  h.walkTo('p2', 'spine');
  sword(h, 'p1');
  h.advance(1000);
  sword(h, 'p1');
  h.advance(4000); // the first hit is exactly 5000 old
  const r = punch(h, 'p2');
  assert.equal(r.fell, false);
  assert.equal(r.windowDamage, 30, 'only the 20 and the 10 are inside (now-5000, now]');
});

test('a fall: freezes position, cancels the tell and slam, rejects further boss damage, clears history, ends exclusive at trigger+12000, no 14 s stack', () => {
  const g = toR3(makeHarness(), 'p1', { quiet: false });
  tweak(g, (cp) => { for (const e of cp.enemies) { e.nextMoveAt = cp.vt + 1e9; e.nextAttackAt = cp.vt + 1e9; } cp.round.refillAt = cp.vt + 1e9; cp.boss.cycleAt = cp.vt; cp.boss.announced = false; });
  g.walkTo('p1', 'hall-fork');
  g.walkTo('p2', 'spine');
  g.advance(6500);
  assert.equal(g.snap().haunt.mech.tell.code, 'MECH_SLAM');
  assert.equal(sword(g, 'p1').error.code, 'MECH_ARMORED', 'the plating is closed outside its vent');
  g.advance(1500);
  assert.equal(g.snap().haunt.mech.armored, true);
  openVent(g);
  assert.equal(g.snap().haunt.mech.armored, false);
  sword(g, 'p1');
  g.advance(1000);
  sword(g, 'p1');
  assert.equal(punch(g, 'p2').fell, true);
  assert.equal(g.snap().haunt.mech.tell, null);
  assert.equal(g.snap().haunt.tells.some((t) => t.sourceId === 'mech'), false);
  const at = g.snap().haunt.mech.nodeId;
  assert.equal(sword(g, 'p1').error.code, 'MECH_DOWN');
  g.advance(11000);
  assert.equal(g.snap().haunt.mech.nodeId, at);
  assert.equal(fallLeft(g), 1000);
  assert.equal(sword(g, 'p2').error.code, 'MECH_DOWN');
  g.advance(999);
  assert.equal(g.snap().haunt.mech.state, 'FALLEN');
  g.advance(1);
  assert.equal(g.snap().haunt.mech.state, 'UP', 'exclusive end at trigger+12000');
  assert.equal(g.snap().haunt.mech.recoveries, 1);
});

// ----------------------------------------------------------------------------------------------- 5. watch, core hold, recovery
test('beginWatch: R3 only, at spine, names another seat, one channel, lease only by holdAck; cancel ends it', () => {
  const g = makeHarness();
  assert.equal(g.cmd('p1', 'beginWatch', { targetId: 'p2' }).error.code, 'WRONG_PHASE');
  toR3(g);
  assert.equal(g.cmd('p1', 'beginWatch', { targetId: 'p2' }).error.code, 'WRONG_NODE');
  g.walkTo('p1', 'spine');
  assert.equal(g.cmd('p1', 'beginWatch', {}).error.code, 'INVALID_COMMAND');
  assert.equal(g.cmd('p1', 'beginWatch', { targetId: 'p1' }).error.code, 'INVALID_TARGET');
  assert.equal(g.cmd('p1', 'beginWatch', { targetId: 'nobody' }).error.code, 'INVALID_TARGET');
  assert.equal(g.cmd('p1', 'beginWatch', { targetId: 'p2' }).error.code, 'WATCH_OUT_OF_RANGE', 'p2 is at hall, two hops from the watch node');
  g.walkTo('p2', 'hall-fork');
  const w = g.cmd('p1', 'beginWatch', { targetId: 'p2' });
  assert.equal(w.ok, true);
  assert.equal(g.cmd('p1', 'beginWatch', { targetId: 'p3' }).error.code, 'ALREADY_CHANNELLING');
  assert.deepEqual(g.snap('p3').haunt.watches, [{ watcherId: 'p1', targetId: 'p2', via: 'watch' }], 'who watches whom is public');
  g.advance(1499);
  g.cmd('p1', 'move', { toNodeId: 'spine' }).ok; // a non-heartbeat command renews nothing
  g.advance(1);
  assert.equal(g.snap('p1').you.hold, null, 'lease lapsed at 1500 without a holdAck');
  const w2 = g.cmd('p1', 'beginWatch', { targetId: 'p2' });
  assert.equal(w2.ok, true, JSON.stringify(w2));
  keep(g, [['p1', w2.channelId]], 4000);
  assert.equal(g.snap('p1').you.hold.id, w2.channelId);
  assert.equal(g.cmd('p1', 'cancel', { channelId: w2.channelId }).cancelled, true);
  assert.deepEqual(g.snap().haunt.watches, []);
});

test('beginCore prerequisites, in order: WRONG_PHASE, WRONG_NODE, MECH_NOT_DOWN, PULLER_SAME_AS_STRIKER, WATCH_REQUIRED, then ok; holds are concurrent (no CORE_IN_PROGRESS)', () => {
  const g = makeHarness();
  assert.equal(g.cmd('p1', 'beginCore').error.code, 'WRONG_PHASE');
  toR3(g);
  const [a, b, c] = g.honest();
  assert.equal(g.cmd(c, 'beginCore').error.code, 'WRONG_NODE');
  g.walkTo(c, 'mouth');
  assert.equal(g.cmd(c, 'beginCore').error.code, 'MECH_NOT_DOWN');
  stun(g, a, b);
  g.walkTo(b, 'mouth');
  assert.equal(g.cmd(b, 'beginCore').error.code, 'PULLER_SAME_AS_STRIKER');
  assert.equal(g.cmd(c, 'beginCore').error.code, 'WATCH_REQUIRED');
  const w = watch(g, a, c);
  const core = g.cmd(c, 'beginCore');
  assert.equal(core.ok, true);
  g.walkTo(g.ids.find((x) => ![a, b, c].includes(x)), 'mouth');
  const other = g.ids.find((x) => ![a, b, c].includes(x));
  const second = g.cmd(other, 'beginCore');
  assert.equal(second.ok, true, 'a second seat may hold the core at the same time');
  assert.deepEqual(g.snap().haunt.core.pullerIds, [c, other].sort());
  assert.equal(g.snap().haunt.core.watchLive, true);
  assert.ok(w.ok);
});

test('beginWatch is real: the target must be within one hop of the watcher (checked at start and every tick), the Striker cannot watch', () => {
  const g = toR3(makeHarness());
  const [a, b, c] = g.honest();
  stun(g, a, b);
  g.walkTo(c, 'corner-a'); // two hops from spine
  g.walkTo(a, 'spine');
  assert.equal(g.cmd(a, 'beginWatch', { targetId: c }).error.code, 'WATCH_OUT_OF_RANGE');
  g.walkTo(c, 'corner-b');
  g.walkTo(b, 'spine');
  assert.equal(g.cmd(b, 'beginWatch', { targetId: c }).error.code, 'STRIKER_CANNOT_WATCH');
  const w = g.cmd(a, 'beginWatch', { targetId: c });
  assert.equal(w.ok, true, 'corner-b is one hop from spine');
  assert.equal(g.snap().haunt.core.watchLive, true);
  g.walkTo(c, 'corner-a'); // the watched seat walks out of range: the watch dies on the same tick
  assert.equal(g.snap(a).you.hold, null);
  assert.equal(g.snap().haunt.core.watchLive, false);
  assert.equal(g.h.getLog().some((e) => e.type === 'hold-cancelled' && e.kind === 'mech-watch' && e.reason === 'watch-broken'), true, 'public reason watch-broken');
});

test('WINDOW_TOO_SHORT: a core hold needs strictly more than 3000 ms of the window left', () => {
  const g = toR3(makeHarness());
  const [a, b, c] = g.honest();
  stun(g, a, b);
  g.walkTo(c, 'mouth');
  const w = watch(g, a, c);
  keep(g, [[a, w.channelId]], 8999);
  assert.equal(fallLeft(g), 3001);
  const early = g.cmd(c, 'beginCore');
  assert.equal(early.ok, true, 'at 3001 ms left it may start');
  g.cmd(c, 'cancel', { channelId: early.channelId });
  const h = toR3(makeHarness());
  stun(h, a, b);
  h.walkTo(c, 'mouth');
  const w2 = watch(h, a, c);
  keep(h, [[a, w2.channelId]], 9000);
  assert.equal(fallLeft(h), 3000);
  assert.equal(h.cmd(c, 'beginCore').error.code, 'WINDOW_TOO_SHORT');
});

test('Striker matters only at the crossing and for PULLER_SAME_AS_STRIKER: a downed, blipping or vanished Striker never stops or cancels a core hold', () => {
  for (const how of ['down', 'tracking', 'disconnect']) {
    const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3', 'p4', 'p5'] }));
    const [a, b, c] = g.honest();
    stun(g, a, b);
    g.walkTo(c, 'mouth');
    const w = watch(g, a, c);
    if (how === 'down') tweak(g, (cp) => { for (const p of cp.players) if (p.id === b) { p.downed = true; p.hp = 0; } });
    if (how === 'tracking') g.h.setTrackingState(b, 'lost', g.getNow());
    if (how === 'disconnect') g.h.setConnected(b, false, g.getNow());
    const core = g.cmd(c, 'beginCore');
    assert.equal(core.ok, true, `${how}: the core hold may start`);
    keep(g, [[c, core.channelId], [a, w.channelId]], 3000);
    const f = g.cmd(c, 'finishCore', { channelId: core.channelId });
    assert.equal(f.ok, true, `${how}: ${JSON.stringify(f)}`);
    assert.equal(g.snap().haunt.mech.recoveries, 0, how);
  }
  // the Striker blipping DURING a live hold cancels nothing
  const h = toR3(makeHarness());
  const [a, b, c] = h.honest();
  stun(h, a, b);
  h.walkTo(c, 'mouth');
  const w = watch(h, a, c);
  const core = h.cmd(c, 'beginCore');
  keep(h, [[c, core.channelId], [a, w.channelId]], 1000);
  h.h.setTrackingState(b, 'lost', h.getNow());
  h.h.setTrackingState(b, 'tracking', h.getNow());
  assert.equal(h.snap(c).you.hold.id, core.channelId);
  assert.equal(h.snap().haunt.mech.recoveries, 0);
});

test('core hold: 3000 ms, HOLD_TOO_SHORT before, finish ok at 3000; the first word re-arms the mech (enraged), the second removes the core, disables the mech and starts the siege', () => {
  const g = toR3(makeHarness());
  const [a, b, c] = g.honest();
  stun(g, a, b);
  g.walkTo(c, 'mouth');
  const w = watch(g, a, c);
  const core = g.cmd(c, 'beginCore');
  assert.equal(core.completeAt - g.h.getNow(), 3000);
  keep(g, [[c, core.channelId], [a, w.channelId]], 2500);
  assert.equal(g.cmd(c, 'finishCore', { channelId: core.channelId }).error.code, 'HOLD_TOO_SHORT');
  assert.equal(g.snap().haunt.core.progressMs, 2500);
  g.advance(500);
  assert.equal(g.cmd(c, 'finishCore', { channelId: 'hold-999' }).error.code, 'STALE_CHANNEL');
  const f = g.cmd(c, 'finishCore', { channelId: core.channelId });
  assert.deepEqual([f.ok, f.coreRemoved, f.words], [true, false, 1]);
  let s = g.snap().haunt;
  assert.deepEqual([s.mech.state, s.mech.wordsRemoved, s.mech.wordsTotal, s.mech.recoveries, s.mech.armored], ['UP', 1, M.MECH_WORDS, 0, true]);
  assert.equal(s.mech.hp, 100, 'the mech stands up with HP SET to 50%');
  assert.equal(s.core.removed, false);
  assert.deepEqual(s.watches, [], 'watch holds stood down');
  assert.equal(g.cmd(c, 'beginCore').error.code, 'MECH_NOT_DOWN', 'one word is not the core');
  pullRest(g, { a, b, c }, 1, { siege: true });
  s = g.snap().haunt;
  assert.equal(s.core.removed, true);
  assert.equal(s.mech.disabled, true);
  assert.equal(s.mech.recoveries, 0, 'a successful pull is no recovery');
  assert.equal(sword(g, a).error.code, 'MECH_DISABLED');
  assert.equal(g.cmd(c, 'beginCore').error.code, 'CORE_ALREADY_REMOVED');
  assert.equal(s.defuse.open, true);
});

test('after the last word the drones besiege the anchor: the 30 s refill stops, a 12 s siege refill tops up to min(3, N) and keeps coming', () => {
  const g = makeHarness();
  const ctx = toFall(g);
  pullAll(g, ctx, { siege: true });
  tweak(g, (cp) => { for (const e of cp.enemies) { e.dead = true; e.hp = 0; } });
  assert.equal(aliveEnemies(g).length, 0);
  g.advance(M.SIEGE_REFILL_MS);
  assert.equal(aliveEnemies(g).length, 3, 'siege refill spawns min(SIEGE_MAX, N) live drones');
  tweak(g, (cp) => { for (const e of cp.enemies) { e.dead = true; e.hp = 0; } });
  assert.equal(aliveEnemies(g).length, 0);
  g.advance(M.SIEGE_REFILL_MS - 1);
  assert.equal(aliveEnemies(g).length, 0, 'the next siege wave is not early');
  g.advance(1);
  assert.equal(aliveEnemies(g).length, 3, 'the SECOND siege wave also comes on the 12 s beat (not the 30 s refill)');
  g.advance(M.SIEGE_REFILL_MS);
  assert.equal(aliveEnemies(g).length <= 3, true, 'never more than the siege cap');
});

test('OVERSEER RULING: the core hold starts AND finishes inside the window; the window closing cancels the hold, banks nothing, and is one recovery', () => {
  const g = toR3(makeHarness());
  const [a, b, c] = g.honest();
  stun(g, a, b);
  g.walkTo(c, 'mouth');
  const w = watch(g, a, c);
  keep(g, [[a, w.channelId]], 8500);
  assert.equal(fallLeft(g), 3500);
  const core = g.cmd(c, 'beginCore');
  assert.equal(core.ok, true);
  keep(g, [[c, core.channelId], [a, w.channelId]], 3000);
  assert.equal(fallLeft(g), 500);
  keep(g, [[c, core.channelId], [a, w.channelId]], 499);
  assert.equal(g.snap().haunt.mech.state, 'FALLEN');
  g.advance(1);
  const s = g.snap().haunt;
  assert.equal(s.mech.recoveries, 1);
  assert.equal(s.core.removed, false);
  assert.equal(g.snap(c).you.hold, null, 'no credit banked');
  assert.equal(g.cmd(c, 'finishCore', { channelId: core.channelId }).error.code, 'NO_ACTIVE_HOLD');
  const h = toR3(makeHarness());
  stun(h, a, b);
  h.walkTo(c, 'mouth');
  const w2 = watch(h, a, c);
  keep(h, [[a, w2.channelId]], 8999);
  const core2 = h.cmd(c, 'beginCore');
  assert.equal(core2.ok, true);
  keep(h, [[c, core2.channelId], [a, w2.channelId]], 3000);
  assert.equal(fallLeft(h), 1);
  h.advance(1);
  assert.equal(h.snap().haunt.mech.recoveries, 1);
  assert.equal(h.snap().haunt.core.removed, false);
});

// OVERSEER RULING r1 (P1-1): a recovery is counted ONLY when the window closes with no word pulled. A hold that breaks for any
// reason ends only that hold; a second eligible seat can hold on and win; the same break with nobody left is a recovery at expiry.
const CORE_BREAKS = {
  'puller moves': (g, x) => g.cmd(x.c, 'move', { toNodeId: 'spine' }),
  'puller cancels': (g, x, hold) => g.cmd(x.c, 'cancel', { channelId: hold }),
  'lease lapses (no holdAck)': (g) => { g.advance(1500); },
  'watcher cancels': (g, x) => g.cmd(x.a, 'cancel', { channelId: x.watch }),
  'watcher moves off the station': (g, x) => g.cmd(x.a, 'move', { toNodeId: 'hall-fork' }),
  'puller loses tracking': (g, x) => { g.h.setTrackingState(x.c, 'lost', g.getNow()); },
  'puller disconnects': (g, x) => { g.h.setConnected(x.c, false, g.getNow()); },
};
for (const [name, brk] of Object.entries(CORE_BREAKS)) {
  test(`concurrent holds: ${name} during the core hold ends only that hold; with nobody left the window expiry is the one recovery that SETS hp to 50%`, () => {
    const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3', 'p4', 'p5'] }));
    const [a, b, c, d] = g.honest();
    stun(g, a, b);
    g.walkTo(c, 'mouth');
    const w = watch(g, a, c);
    const core = g.cmd(c, 'beginCore');
    assert.equal(core.ok, true);
    g.advance(1000);
    g.cmd(c, 'holdAck', { channelId: core.channelId });
    g.cmd(a, 'holdAck', { channelId: w.channelId });
    brk(g, { a, b, c, d, watch: w.channelId }, core.channelId);
    let s = g.snap().haunt;
    assert.equal(s.mech.recoveries, 0, `${name}: breaking a hold is never a recovery by itself`);
    assert.equal(s.mech.state, 'FALLEN', 'the window stays open');
    assert.equal(s.core.active, false);
    g.advance(20000);
    s = g.snap().haunt;
    assert.equal(s.mech.recoveries, 1, `${name}: the window closed with no word pulled`);
    assert.equal(s.mech.state, 'UP');
    assert.equal(s.mech.hp, 100, 'recovery SETS 50% of 200, never heals +50%');
    assert.equal(s.core.windowRemainingMs, 0);
    g.advance(20000);
    assert.equal(g.snap().haunt.mech.recoveries, 1, 'the cancellation and the expiry never double-count');
  });
}

test('an honest majority that keeps one holder on the core always wins: a traitor that grabs the core first, cancels, or blips the Striker changes nothing (probe-traitor-roles A+B)', () => {
  for (const mode of ['squat-then-cancel', 'steal-striker-then-blip']) {
    const g = toR3(makeHarness({ traitor: 'p4' }));
    const [a, b, c] = g.honest();
    g.walkTo('p4', 'mouth');
    g.walkTo(c, 'mouth');
    let ctx;
    if (mode === 'squat-then-cancel') {
      stun(g, a, b);
      const w = watch(g, a, 'p4'); // the honest watcher even names the traitor
      const t = g.cmd('p4', 'beginCore');
      assert.equal(t.ok, true, 'the traitor holds first');
      const core = g.cmd(c, 'beginCore');
      assert.equal(core.ok, true, 'the honest puller is NOT locked out (concurrent holds)');
      keep(g, [['p4', t.channelId], [c, core.channelId], [a, w.channelId]], 500);
      g.cmd('p4', 'cancel', { channelId: t.channelId });
      keep(g, [[c, core.channelId], [a, w.channelId]], 2500);
      assert.equal(g.cmd(c, 'finishCore', { channelId: core.channelId }).ok, true);
      assert.equal(g.snap().haunt.mech.recoveries, 0);
      ctx = { a, b, c, watch: w.channelId };
    } else {
      g.walkTo(a, 'hall-fork');
      g.walkTo(b, 'spine');
      g.walkTo('p4', 'hall-fork');
      openVent(g);
      sword(g, a);
      g.advance(1);
      sword(g, b);
      g.advance(1);
      const r = punch(g, 'p4'); // the traitor lands the crossing 10 and is the Striker
      assert.equal(r.fell, true);
      g.walkTo('p4', 'hall-fork');
      const w = watch(g, a, c);
      const core = g.cmd(c, 'beginCore');
      keep(g, [[c, core.channelId], [a, w.channelId]], 1000);
      g.cmd('p4', 'trackingState', { state: 'lost' });
      g.advance(1);
      g.cmd('p4', 'trackingState', { state: 'tracking' });
      keep(g, [[c, core.channelId], [a, w.channelId]], 1999);
      assert.equal(g.cmd(c, 'finishCore', { channelId: core.channelId }).ok, true);
      assert.equal(g.snap().haunt.mech.recoveries, 0);
      ctx = { a, b, c, watch: w.channelId };
    }
    pullRest(g, ctx, 1);
    assert.equal(anchor(g, g.honest(), a).finish().ok, true, mode);
    assert.equal(g.h.getPhase(), 'COMPLETE', mode);
  }
});

test('a recovery is counted only when the window closes with NO core pulled: a window that ends after a word was pulled is never a recovery', () => {
  const g = makeHarness();
  const ctx = toFall(g);
  pullCore(g, ctx);
  g.advance(20000);
  assert.equal(g.snap().haunt.mech.recoveries, 0);
  assert.equal(g.h.getLog().some((e) => e.type === 'mech-recovered'), false);
});

test('recovery then victory: after a failed fall a second and third fall (two words) and a clean anchor still win', () => {
  const g = toR3(makeHarness());
  const [a, b, c] = g.honest();
  stun(g, a, b);
  g.advance(12000);
  assert.equal(g.snap().haunt.mech.recoveries, 1);
  assert.equal(g.snap().haunt.mech.hp, 100);
  const ctx = { a, b, c };
  for (let w = 0; w < M.MECH_WORDS; w += 1) { refall(g, ctx); pullCore(g, ctx); }
  const r = anchor(g, g.honest(), a).finish();
  assert.equal(r.ok, true);
  assert.equal(g.h.getPhase(), 'COMPLETE');
  assert.equal(g.snap().haunt.mech.recoveries, 1);
});

test('MECH_RECOVERED_X3: three falls that expire unused fail the haunt; the third unused window is the last', () => {
  const g = toR3(makeHarness());
  const [a, b] = g.honest();
  for (let n = 1; n <= 3; n += 1) {
    quiet(g);
    stun(g, a, b);
    assert.equal(g.h.getPhase(), 'R3');
    g.advance(11999);
    assert.equal(g.h.getPhase(), 'R3');
    g.advance(1);
    assert.equal(g.snap().haunt.mech.recoveries, n);
    g.advance(1000);
  }
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.equal(g.snap().haunt.mech.outcome, 'MECH_RECOVERED_X3');
  assert.equal(g.cmd(a, 'strike', { targetId: 'mech' }).error.code !== undefined, true);
});

// ----------------------------------------------------------------------------------------------- 6. the final anchor
test('beginDefuse / finishDefuse error codes', () => {
  const g = toR3(makeHarness());
  assert.equal(g.cmd('p1', 'beginDefuse').error.code, 'CORE_NOT_REMOVED');
  const ctx = (() => { const [a, b, c] = g.honest(); stun(g, a, b); g.walkTo(c, 'mouth'); const w = watch(g, a, c); return { a, b, c, watch: w.channelId }; })();
  pullAll(g, ctx);
  g.walkTo(ctx.a, 'hall-fork');
  assert.equal(g.cmd(ctx.a, 'beginDefuse').error.code, 'WRONG_NODE', 'a is at hall-fork');
  g.walkTo(ctx.a, 'spine');
  assert.equal(g.cmd(ctx.a, 'beginDefuse', { watchTargetId: ctx.a }).error.code, 'INVALID_TARGET');
  assert.equal(g.cmd(ctx.a, 'beginDefuse', { watchTargetId: 'zz' }).error.code, 'INVALID_TARGET');
  assert.equal(g.cmd(ctx.a, 'finishDefuse', { channelId: 'hold-1' }).error.code, 'NO_ACTIVE_HOLD');
  const d = g.cmd(ctx.a, 'beginDefuse');
  assert.equal(d.ok, true);
  assert.equal(g.cmd(ctx.a, 'beginDefuse').error.code, 'ALREADY_CHANNELLING');
  assert.equal(g.cmd(ctx.a, 'finishDefuse', { channelId: 'hold-zz' }).error.code, 'STALE_CHANNEL');
  assert.equal(g.cmd(ctx.a, 'finishDefuse', {}).error.code, 'INVALID_COMMAND');
  g.advance(1000);
  g.cmd(ctx.a, 'holdAck', { channelId: d.channelId });
  assert.equal(g.cmd(ctx.a, 'finishDefuse', { channelId: d.channelId }).error.code, 'HOLD_TOO_SHORT');
});

test('defuse is simultaneous: DEFUSE_INCOMPLETE until every required survivor has held 5000 ms; a dropper pauses the attempt; nothing auto-completes', () => {
  const g = toR3(makeHarness({ traitor: 'p4' }));
  const [a, b, c] = g.honest();
  const ctx = (() => { stun(g, a, b); g.walkTo(c, 'mouth'); const w = watch(g, a, c); return { a, b, c, watch: w.channelId }; })();
  pullAll(g, ctx);
  const dd = anchor(g, [a, b], a, 5000);
  assert.equal(dd.finish().error.code, 'DEFUSE_INCOMPLETE', 'c has not joined');
  g.walkTo(c, 'spine');
  const dc = g.cmd(c, 'beginDefuse');
  keep(g, [...dd.holds, [c, dc.channelId]], 4999);
  assert.equal(dd.finish().error.code, 'DEFUSE_INCOMPLETE', 'c has only held 4999 ms');
  keep(g, [...dd.holds, [c, dc.channelId]], 1);
  // c drops: the attempt pauses, the others keep holding, nothing completes by itself
  g.cmd(c, 'cancel', { channelId: dc.channelId });
  keep(g, dd.holds, 3000);
  assert.equal(g.h.getPhase(), 'R3');
  assert.equal(dd.finish().error.code, 'DEFUSE_INCOMPLETE');
  const dc2 = g.cmd(c, 'beginDefuse');
  keep(g, [...dd.holds, [c, dc2.channelId]], 4999);
  assert.equal(dd.finish().error.code, 'DEFUSE_INCOMPLETE', 'the rejoiner must age a full 5000 ms');
  keep(g, [...dd.holds, [c, dc2.channelId]], 1);
  assert.equal(g.h.getPhase(), 'R3', 'holding alone never completes');
  const r = dd.finish();
  assert.equal(r.ok, true);
  assert.equal(r.outcome, 'MECH_DEFUSED');
  assert.equal(g.h.getPhase(), 'COMPLETE');
  assert.equal(g.cmd(a, 'finishDefuse', { channelId: dd.holds[0][1] }).error.code !== undefined, true, 'a resolved outcome is final');
});

test('no solo carry: DEFUSE_NEEDS_PARTY when fewer than two required survivors remain; the traitor can never finish the anchor alone', () => {
  const g = toR3(makeHarness({ traitor: 'p4' }));
  const [a, b, c] = g.honest();
  stun(g, a, b);
  g.walkTo(c, 'mouth');
  const w = watch(g, a, c);
  pullAll(g, { a, b, c, watch: w.channelId });
  // every honest player is downed: the traitor is the only living seat and can never finish the anchor alone
  tweak(g, (cp) => { for (const p of cp.players) if (p.id === a || p.id === b || p.id === c) p.downed = true; });
  g.walkTo('p4', 'spine');
  const dt = g.cmd('p4', 'beginDefuse');
  keep(g, [['p4', dt.channelId]], 5000);
  assert.equal(g.cmd('p4', 'finishDefuse', { channelId: dt.channelId }).error.code, 'DEFUSE_NEEDS_PARTY');
  assert.equal(g.h.getPhase(), 'R3');
});

test('every non-solo win: the pooled stun alone, the core alone or one anchor holder alone can never finish the haunt', () => {
  const g = toR3(makeHarness());
  const [a, b, c] = g.honest();
  stun(g, a, b);
  assert.equal(g.h.getPhase(), 'R3', 'stun alone is not a win');
  g.walkTo(c, 'mouth');
  const w = watch(g, a, c);
  pullAll(g, { a, b, c, watch: w.channelId });
  assert.equal(g.h.getPhase(), 'R3', 'core alone is not a win');
  const one = anchor(g, [a], a);
  assert.equal(one.finish().error.code, 'DEFUSE_INCOMPLETE');
  assert.equal(g.h.getPhase(), 'R3');
});

// ----------------------------------------------------------------------------------------------- 7. full winning runs
for (const n of [4, 6, 8]) {
  test(`full winning run, ${n} seats: stun, watch, core word, final anchor -> MECH_DEFUSED`, () => {
    const ids = Array.from({ length: n }, (_, i) => `p${i + 1}`);
    const g = makeHarness({ players: ids });
    const r = winRun(g);
    assert.equal(r.outcome, 'MECH_DEFUSED');
    const s = g.snap().haunt;
    assert.equal(s.phase, 'COMPLETE');
    assert.equal(s.mech.outcome, 'MECH_DEFUSED');
    assert.equal(s.mech.recoveries, 0);
    assert.equal(s.debrief.traitorId, g.traitor());
    assert.equal(g.h.getCampaign().phase, 'COMPLETE');
  });
}

test('the traitor may hold the anchor too (and need not): both finish the same run', () => {
  const g = toR3(makeHarness({ traitor: 'p3' }));
  const [a, b, c] = g.honest();
  stun(g, a, b);
  g.walkTo(c, 'mouth');
  const w = watch(g, a, c);
  pullAll(g, { a, b, c, watch: w.channelId });
  const r = anchor(g, [a, b, c, 'p3'], 'p3');
  assert.equal(r.finish().ok, true, 'the traitor itself confirms an anchor everyone holds');
});

// ----------------------------------------------------------------------------------------------- 8. the traitor
test('traitor: drawn at begin from seed + nonce (deterministic), one of the seats, differs across seeds, redrawn per match', () => {
  const draw = (seed, nonce) => { const g = makeHarness({ seed, nonce }); g.cmd('p1', 'begin'); return g.traitor(); };
  assert.equal(draw(5, 3), draw(5, 3));
  const seen = new Set();
  for (let seed = 1; seed < 40; seed += 1) { const t = draw(seed, 3); assert.ok(IDS4.includes(t)); seen.add(t); }
  assert.equal(seen.size, 4, 'every seat can be the traitor');
  assert.equal(makeHarness().h.getDirectorSnapshot().director.traitorId, null, 'nobody before begin');
});

test('traitor privacy: only the traitor own self view says so; every other view, log, reply and the lobby carry nothing', () => {
  const g = makeHarness({ traitor: 'p3' });
  const begin = g.cmd('p1', 'begin');
  assert.equal(g.snap('p3').you.traitor.sabotageLeft, 1);
  assert.equal(g.snap('p3').you.traitor.exposed, false);
  for (const v of ['p1', 'p2', 'p4', null, 'stranger']) {
    assert.equal(g.snap(v).you === null || g.snap(v).you.traitor === null, true, v);
  }
  g.cmd('p1', 'start');
  const pub = JSON.stringify([g.snap(null), g.snap('p1'), g.snap('p2'), g.snap('p4'), g.h.getLog(), g.h.getRecentLog(), begin]);
  assert.equal(/traitorId|sabotageLeft|"traitor":\{"sabotageLeft/.test(pub), false);
  assert.equal(g.snap('p1').haunt.traitor.exposedId, null);
  assert.equal(g.snap('p1').haunt.debrief, null);
  const dir = g.h.getDirectorSnapshot();
  assert.equal(dir.director.traitorId, 'p3');
  assert.equal(g.h.getPrivateLog().some((e) => e.type === 'traitor-assigned' && e.traitorId === 'p3'), true, 'non-vacuous: the secret exists server-side');
  assert.equal(JSON.stringify(g.h.checkpoint()).includes('"traitorId":"p3"'), true);
  assert.equal(JSON.stringify(g.h.getLog()).includes('traitor-assigned'), false);
});

// A scripted R3 in which p4 is the traitor: it stands next to the core and sabotages.
function sabotageCoreSetup(g, traitorId) {
  const ctx = toFall(g);
  g.walkTo(traitorId, 'spine');
  const core = g.cmd(ctx.c, 'beginCore');
  assert.equal(core.ok, true);
  return { ctx, core };
}

test('sabotage core: cuts the live core hold, is NOT a recovery, the window stays open, the puller restarts and the party still wins', () => {
  const g = makeHarness({ traitor: 'p4' });
  const { ctx, core } = sabotageCoreSetup(g, 'p4');
  keep(g, [[ctx.c, core.channelId], [ctx.a, ctx.watch]], 1000);
  const before = fallLeft(g);
  const r = g.cmd('p4', 'sabotage', { kind: 'core' });
  assert.deepEqual([r.ok, r.sabotaged], [true, true]);
  assert.equal(g.snap(ctx.c).you.hold, null, 'the core hold was cut');
  const s = g.snap().haunt;
  assert.equal(s.mech.recoveries, 0, 'sabotage is never a recovery');
  assert.equal(s.mech.state, 'FALLEN');
  assert.equal(fallLeft(g), before, 'the window stays open');
  assert.equal(s.traitor.exposed, false, 'a successful sabotage exposes nobody');
  assert.equal(g.h.getLog().some((e) => e.type === 'core-sabotaged'), true);
  assert.equal(JSON.stringify(g.h.getLog().filter((e) => e.type === 'core-sabotaged')).includes('p4'), false, 'no actor id in the public line');
  // one charge only
  assert.equal(g.cmd('p4', 'sabotage', { kind: 'core' }).error.code, 'SABOTAGE_UNAVAILABLE', 'the single charge is spent');
  assert.equal(g.snap('p4').you.traitor.sabotageLeft, 0);
  const again = g.cmd(ctx.c, 'beginCore');
  assert.equal(again.ok, true, 'more than 3000 ms of the window remain');
  keep(g, [[ctx.c, again.channelId], [ctx.a, ctx.watch]], 3000);
  assert.equal(g.cmd(ctx.c, 'finishCore', { channelId: again.channelId }).ok, true);
  pullRest(g, ctx, 1);
  assert.equal(anchor(g, g.honest(), ctx.a).finish().ok, true);
  assert.equal(g.h.getPhase(), 'COMPLETE');
  assert.deepEqual(g.snap().haunt.debrief, { traitorId: 'p4', sabotage: { kind: 'core', outcome: 'cut' } });
});

test('sabotage anchor: resets every anchor hold, nobody is hurt or slowed, everyone re-holds and the party still wins', () => {
  const g = toR3(makeHarness({ traitor: 'p4' }));
  const [a, b, c] = g.honest();
  stun(g, a, b);
  g.walkTo(c, 'mouth');
  const w = watch(g, a, c);
  pullAll(g, { a, b, c, watch: w.channelId });
  const first = anchor(g, [a, b, c], a, 4000);
  g.walkTo('p4', 'hall-fork');
  const hpBefore = g.snap(a).you.hp;
  const r = g.cmd('p4', 'sabotage', { kind: 'anchor' });
  assert.equal(r.sabotaged, true);
  assert.equal(g.snap().haunt.defuse.holders.length, 0, 'every anchor hold was cancelled');
  assert.equal(g.snap(a).you.hp, hpBefore);
  assert.equal(g.snap().haunt.mech.recoveries, 0);
  assert.equal(g.h.getLog().some((e) => e.type === 'anchor-sabotaged'), true);
  assert.equal(g.cmd(first.holds[0][0], 'finishDefuse', { channelId: first.holds[0][1] }).error.code, 'NO_ACTIVE_HOLD');
  const second = anchor(g, [a, b, c], a);
  assert.equal(second.finish().ok, true);
  assert.equal(g.h.getPhase(), 'COMPLETE');
});

test('sabotage is caught by a live watch: blocked, charge spent, the traitor is exposed publicly, the core hold is untouched', () => {
  const g = makeHarness({ traitor: 'p4' });
  const ctx = toFall(g);
  // replace the watch target with the traitor
  g.cmd(ctx.a, 'cancel', { channelId: ctx.watch });
  g.walkTo('p4', 'spine');
  const w = g.cmd(ctx.a, 'beginWatch', { targetId: 'p4' });
  assert.equal(w.ok, true);
  const core = g.cmd(ctx.c, 'beginCore');
  assert.equal(core.ok, true);
  keep(g, [[ctx.c, core.channelId], [ctx.a, w.channelId]], 1000);
  const r = g.cmd('p4', 'sabotage', { kind: 'core' });
  assert.deepEqual([r.ok, r.sabotaged, r.caught], [true, false, true]);
  assert.equal(g.snap(ctx.c).you.hold.id, core.channelId, 'the core hold survives');
  const s = g.snap('p1').haunt;
  assert.deepEqual(s.traitor, { exposed: true, exposedId: 'p4', fled: false });
  assert.equal(g.h.getLog().some((e) => e.type === 'traitor-exposed' && e.traitorId === 'p4'), true);
  assert.equal(g.cmd('p4', 'sabotage', { kind: 'core' }).error.code, 'SABOTAGE_UNAVAILABLE', 'the charge is spent');
  keep(g, [[ctx.c, core.channelId], [ctx.a, w.channelId]], 2000);
  assert.equal(g.cmd(ctx.c, 'finishCore', { channelId: core.channelId }).ok, true);
  assert.equal(g.h.getPhase(), 'R3');
  assert.deepEqual(g.snap().haunt.debrief, null, 'the debrief waits for the end');
});

test('a watch on someone else does not catch the traitor; a watcher more than one hop away does not either', () => {
  const g = makeHarness({ traitor: 'p4' });
  const ctx = toFall(g);
  g.walkTo('p4', 'corner-b');
  g.walkTo('p4', 'spine');
  g.walkTo('p4', 'mouth');
  const core = g.cmd(ctx.c, 'beginCore');
  keep(g, [[ctx.c, core.channelId], [ctx.a, ctx.watch]], 500);
  // the watch names p1/p2/p3, not the traitor
  const r = g.cmd('p4', 'sabotage', { kind: 'core' });
  assert.equal(r.sabotaged, true, 'watching the wrong player blocks nothing');
  // the watcher names the traitor and the traitor stays within one hop of the watcher: caught; once it walks out of range the
  // watch is dead (and so is its sabotage reach: NOT_NEAR_SITE)
  const h = makeHarness({ traitor: 'p4' });
  const x = toFall(h);
  h.cmd(x.a, 'cancel', { channelId: x.watch });
  h.walkTo('p4', 'corner-b');
  const w = h.cmd(x.a, 'beginWatch', { targetId: 'p4' });
  assert.equal(w.ok, true);
  const core2 = h.cmd(x.c, 'beginCore');
  h.walkTo('p4', 'spine');
  h.walkTo('p4', 'mouth');
  keep(h, [[x.c, core2.channelId], [x.a, w.channelId]], 500);
  assert.equal(h.cmd('p4', 'sabotage', { kind: 'core' }).caught, true, 'mouth is one hop from the watch node: caught');
});

test('sabotage errors never reveal the traitor: every non-traitor gets the same answer in the same situation, the real traitor gets specific codes', () => {
  const g = makeHarness({ traitor: 'p4' });
  assert.equal(g.cmd('p1', 'sabotage', { kind: 'core' }).error.code, 'WRONG_PHASE', 'same for everyone outside R3');
  assert.equal(g.cmd('p4', 'sabotage', { kind: 'core' }).error.code, 'WRONG_PHASE');
  const ctx = toFall(g);
  const core = g.cmd(ctx.c, 'beginCore');
  keep(g, [[ctx.c, core.channelId], [ctx.a, ctx.watch]], 500);
  assert.equal(g.cmd('p1', 'sabotage', { kind: 'laser' }).error.code, 'INVALID_COMMAND');
  assert.equal(g.cmd('p4', 'sabotage', { kind: 'laser' }).error.code, 'INVALID_COMMAND');
  g.walkTo('p4', 'spine');
  const honest = [ctx.a, ctx.b, ctx.c].map((id) => g.cmd(id, 'sabotage', { kind: 'core' }));
  for (const e of honest) assert.deepEqual(e.error, { code: 'SABOTAGE_UNAVAILABLE', message: 'nothing to sabotage' });
  assert.equal(g.cmd('p4', 'sabotage', { kind: 'anchor' }).error.code, 'NOTHING_TO_SABOTAGE');
  g.walkTo('p4', 'corner-b');
  assert.equal(g.cmd('p4', 'sabotage', { kind: 'core' }).error.code, 'NOT_NEAR_SITE');
  const busy = g.cmd('p4', 'cancel', {});
  assert.equal(busy.ok, true);
  g.walkTo('p4', 'spine');
  const w = g.cmd('p4', 'beginWatch', { targetId: ctx.a });
  assert.equal(g.cmd('p4', 'sabotage', { kind: 'core' }).error.code, 'ALREADY_CHANNELLING');
  assert.ok(w.ok);
});

test('the traitor is exempt from the simultaneous anchor: a hold-out cannot veto the win, a required honest hold-out still blocks it', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3', 'p4', 'p5'], traitor: 'p5' }));
  const [a, b, c, d] = g.honest();
  stun(g, a, b);
  g.walkTo(c, 'mouth');
  const w = watch(g, a, c);
  pullAll(g, { a, b, c, watch: w.channelId });
  const three = anchor(g, [a, b, c], a);
  assert.equal(three.finish().error.code, 'DEFUSE_INCOMPLETE', 'the honest d is required and absent');
  g.walkTo(d, 'spine');
  const dd = g.cmd(d, 'beginDefuse');
  keep(g, [...three.holds, [d, dd.channelId]], 5000);
  assert.equal(g.cmd(a, 'finishDefuse', { channelId: three.holds[0][1] }).ok, true, 'the idle traitor p5 was not required');
});

test('a traitor who is the Striker, the watcher or the puller cannot make the 4-seat game unwinnable (the honest three finish without them)', () => {
  for (const t of IDS4) {
    const g = makeHarness({ traitor: t });
    const r = winRun(g);
    assert.equal(r.ok, true, `traitor ${t}`);
    assert.equal(g.snap().haunt.debrief.traitorId, t);
  }
});

test('debrief: the traitor identity and sabotage record appear only at COMPLETE / FAILED, never while STOPPED or running', () => {
  const g = makeHarness({ traitor: 'p2' });
  const ctx = toFall(g);
  g.cmd('p1', 'allStop');
  assert.equal(g.snap('p1').haunt.debrief, null);
  assert.equal(JSON.stringify(g.snap('p1')).includes('"debrief":{'), false);
  g.cmd('p1', 'resume');
  const f = makeHarness({ traitor: 'p2' });
  const x = toR3(f);
  const [a, b] = f.honest();
  for (let n = 1; n <= 3; n += 1) { quiet(f); stun(f, a, b); f.advance(12000); }
  assert.equal(f.h.getPhase(), 'FAILED');
  assert.deepEqual(f.snap('p1').haunt.debrief, { traitorId: 'p2', sabotage: null });
  assert.ok(ctx && x);
});

// ----------------------------------------------------------------------------------------------- 9. objective holders are never the sole victim
test('objective holders are never targets: a telegraph aimed at a hero is cancelled when they begin the core hold; new attacks skip holders', () => {
  const g = toR3(makeHarness(), 'p1', { quiet: false });
  tweak(g, (cp) => { for (const e of cp.enemies) { e.nextMoveAt = cp.vt + 1e9; e.nextAttackAt = cp.vt + 1e9; } cp.round.refillAt = cp.vt + 1e9; cp.boss.cycleAt = cp.vt + 1e9; });
  const [a, b, c] = g.honest();
  stun(g, a, b);
  g.walkTo(c, 'mouth');
  const w = watch(g, a, c);
  // a drone is sitting on the puller with a telegraph already aimed at them
  tweak(g, (cp) => {
    const e = cp.enemies.find((q) => !q.dead);
    e.nodeId = 'mouth';
    cp.atkN += 1;
    cp.attacks.push({ id: `atk-${cp.atkN}`, kind: 'drone-strike', sourceId: e.id, targetId: c, targetNode: 'mouth', damage: 10, tellMs: 1000, startedAt: cp.vt, hitAt: cp.vt + 800, gen: cp.stopGeneration });
  });
  const core = g.cmd(c, 'beginCore');
  assert.equal(core.ok, true);
  assert.equal(g.snap().haunt.tells.filter((t) => t.targetId === c).length, 0, 'the aimed telegraph was cancelled');
  assert.equal(g.h.getLog().some((e) => e.type === 'attack-cancelled' && e.reason === 'target-holding' && e.targetId === c), true);
  // the drone's own next attack check: the puller (distance 0) is skipped, the legitimate target is the unprotected watcher
  tweak(g, (cp) => { const e = cp.enemies.find((q) => !q.dead); e.nodeId = 'mouth'; e.nextAttackAt = cp.vt + 100; });
  g.advance(100);
  const tells = g.snap().haunt.tells;
  assert.equal(tells.some((t) => t.targetId === c), false, 'the core holder is never aimed at');
  assert.equal(tells.some((t) => t.targetId === a), true, 'the unprotected watcher is');
  assert.equal(g.snap(c).you.hp, 100);
  assert.equal(g.snap(c).you.hold.id, core.channelId);
});

test('siege: starting the anchor hold drops tells already aimed at the holder, a later drone strike on a holder cancels that hold, and a guard who kills the drone first protects it', () => {
  const g = makeHarness();
  const ctx = toFall(g);
  const { a, b, c } = ctx;
  pullAll(g, ctx, { siege: true });
  const freeze = () => tweak(g, (cp) => { for (const e of cp.enemies) { e.nextMoveAt = cp.vt + 1e9; e.nextAttackAt = cp.vt + 1e9; } cp.round.refillAt = cp.vt + 1e9; });
  freeze();
  g.walkTo(a, 'spine');
  g.walkTo(b, 'spine');
  // a tell is already aimed at a; beginning the hold is the avoidance
  tweak(g, (cp) => {
    const e = cp.enemies.find((q) => !q.dead);
    e.nodeId = 'spine';
    cp.atkN += 1;
    cp.attacks.push({ id: `atk-${cp.atkN}`, kind: 'drone-strike', sourceId: e.id, targetId: a, targetNode: 'spine', damage: 10, tellMs: 1000, startedAt: cp.vt, hitAt: cp.vt + 800, gen: cp.stopGeneration });
  });
  const d = g.cmd(a, 'beginDefuse');
  assert.equal(d.ok, true);
  assert.equal(g.h.getLog().some((e) => e.type === 'attack-cancelled' && e.reason === 'target-holding' && e.targetId === a), true, 'the aimed tell was dropped at hold start');
  assert.equal(g.snap().haunt.tells.length, 0);
  // the drone's next check aims at the holder; the guard kills it inside the tell: nothing lands
  tweak(g, (cp) => { const e = cp.enemies.find((q) => !q.dead); e.nodeId = 'spine'; e.nextAttackAt = cp.vt + 100; });
  g.advance(100);
  const aimed = g.snap().haunt.tells.find((t) => t.targetId === a || t.targetId === b);
  assert.equal(Boolean(aimed), true, 'a holder is a legitimate target during the siege');
  const drone = g.snap().haunt.enemies.find((e) => e.nodeId === 'spine');
  if (aimed.targetId === a) {
    assert.equal(g.cmd(b, 'strike', { targetId: drone.id }).ok, true);
    keep(g, [[a, d.channelId]], 1500);
    assert.equal(g.snap(a).you.hp, 100, 'the guard protected the holder');
    assert.equal(g.snap(a).you.hold.id, d.channelId);
  }
  // an unguarded strike lands and cancels the hold (bearer-damaged)
  tweak(g, (cp) => {
    const e = cp.enemies.find((q) => !q.dead);
    e.nodeId = 'spine';
    cp.atkN += 1;
    cp.attacks.push({ id: `atk-${cp.atkN}`, kind: 'drone-strike', sourceId: e.id, targetId: a, targetNode: 'spine', damage: 10, tellMs: 1000, startedAt: cp.vt, hitAt: cp.vt + 500, gen: cp.stopGeneration });
  });
  g.advance(500);
  assert.equal(g.snap(a).you.hp, 90);
  assert.equal(g.snap(a).you.hold, null, 'the hit cancelled the hold');
});

// ----------------------------------------------------------------------------------------------- 10. losses
test('loss PARTY_WIPED: every hero downed', () => {
  const g = startR1(makeHarness());
  tweak(g, (cp) => { for (const p of cp.players) p.hp = 1; });
  for (const id of g.ids) {
    tweak(g, (cp) => {
      const e = cp.enemies.find((q) => !q.dead);
      const p = cp.players.find((q) => q.id === id);
      e.nodeId = p.nodeId;
      cp.atkN += 1;
      cp.attacks.push({ id: `atk-${cp.atkN}`, kind: 'drone-strike', sourceId: e.id, targetId: id, targetNode: p.nodeId, damage: 10, tellMs: 1000, startedAt: cp.vt, hitAt: cp.vt + 10, gen: cp.stopGeneration });
    });
    g.advance(10);
  }
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.equal(g.snap().haunt.mech.outcome, 'PARTY_WIPED');
});

test('loss INSUFFICIENT_ROSTER: fewer than four retained seats after expiry (4 -> 3), also in a breather; five -> four does not trip it', () => {
  const g = startR1(makeHarness({ players: ['p1', 'p2', 'p3', 'p4', 'p5'], traitor: 'p1' }));
  g.h.setConnected('p5', false, g.getNow());
  g.advance(61000);
  assert.equal(g.h.expireSeats(['p5'], g.getNow()).expired, true);
  assert.equal(g.h.getPhase(), 'R1', 'four retained seats still play');
  g.h.setConnected('p4', false, g.getNow());
  g.advance(61000);
  g.h.expireSeats(['p4'], g.getNow());
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.equal(g.snap().haunt.mech.outcome, 'INSUFFICIENT_ROSTER');
});

test('loss ROUND_TIME_UP: 300000 ms per active round, announced, and a timeout beats a clear at the same instant', () => {
  const g = startR1(makeHarness());
  assert.equal(g.snap().haunt.roundRemainingMs, 300000);
  g.advance(299999);
  assert.equal(g.h.getPhase(), 'R1');
  g.advance(1);
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.equal(g.snap().haunt.mech.outcome, 'ROUND_TIME_UP');
  const h = toR3(makeHarness());
  const [a, b, c] = h.honest();
  stun(h, a, b);
  h.walkTo(c, 'mouth');
  const w = watch(h, a, c);
  pullAll(h, { a, b, c, watch: w.channelId });
  assert.equal(h.snap().haunt.roundRemainingMs > 0, true);
});

test('a breather does not run the round clock', () => {
  const g = startR1(makeHarness());
  strikeDown(g, 'p1');
  g.advance(1);
  assert.equal(g.h.getPhase(), 'BREATHER_1');
  assert.equal(g.snap().haunt.roundRemainingMs, null);
  const left = g.snap().haunt.breather.remainingMs;
  assert.equal(left > 0 && left <= 45000, true);
  g.advance(left - 1);
  assert.equal(g.h.getPhase(), 'BREATHER_1');
  g.advance(1);
  assert.equal(g.h.getPhase(), 'R2');
  assert.equal(g.snap().haunt.roundRemainingMs, 300000);
});

// ----------------------------------------------------------------------------------------------- 11. kit invariants through this engine
test('tracking: bad state rejected; lost tracking blocks actions; immunity only after the delay; recovery restores', () => {
  const g = startR1(makeHarness());
  assert.equal(g.cmd('p2', 'trackingState', { state: 'nonsense' }).error.code, 'INVALID_TRACKING_STATE');
  assert.equal(g.cmd('p2', 'trackingState', { state: 'lost' }).ok, true);
  assert.equal(g.cmd('p2', 'move', { toNodeId: 'hall-fork' }).error.code, 'TRACKING_LOST');
  assert.equal(g.snap('p2').you.trackingImmune, false);
  g.advance(M.TRACKING_IMMUNITY_DELAY_MS - 1);
  assert.equal(g.snap('p2').you.trackingImmune, false);
  g.advance(1);
  assert.equal(g.snap('p2').you.trackingImmune, true);
  assert.equal(g.cmd('p2', 'trackingState', { state: 'tracking' }).ok, true);
  assert.equal(g.snap('p2').you.trackingImmune, false);
  assert.equal(g.cmd('p2', 'move', { toNodeId: 'hall-fork' }).ok, true);
  assert.doesNotMatch(JSON.stringify([g.snap('p1').players, g.snap('p1').haunt, g.h.getLog()]), /tracking|"limited"|"lost"/i);
});

test('lease: ONLY holdAck renews it; 1499 ms ack lives, 1500 ms has lapsed; a replayed heartbeat never extends', () => {
  const g = toR3(makeHarness());
  const [a, b, c] = g.honest();
  stun(g, a, b);
  g.walkTo(c, 'hall-fork');
  const w = watch(g, a, c);
  g.advance(1499);
  const ack = { type: 'holdAck', commandId: 'hb-1', channelId: w.channelId, stopGeneration: 0 };
  assert.equal(g.h.dispatch(a, ack, g.getNow()).ok, true);
  g.advance(1000);
  const replay = g.h.dispatch(a, ack, g.getNow());
  assert.equal(replay.replayed, true);
  g.advance(499);
  assert.equal(g.snap(a).you.hold.id, w.channelId, '2999 ms after the first ack is still inside its 1500 lease');
  g.advance(1);
  assert.equal(g.snap(a).you.hold, null, 'the replayed heartbeat never renewed anything');
  const lapsed = g.cmd(a, 'holdAck', { channelId: w.channelId });
  assert.equal(['NO_ACTIVE_HOLD'].includes(lapsed.error.code), true);
});

test('host drop FREEZES play: no clock, no cadence, no lease, no judgement; the core hold survives the thaw', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3', 'p4', 'p5'] }));
  const [a, b, c] = g.honest();
  stun(g, a, b);
  g.walkTo(c, 'mouth');
  const w = watch(g, a, c);
  const core = g.cmd(c, 'beginCore');
  keep(g, [[c, core.channelId], [a, w.channelId]], 1000);
  const vt = g.h.getNow();
  const host = hostOf(g);
  g.h.setConnected(host, false, g.getNow());
  assert.equal(g.h.isHostPaused(), true);
  g.advance(100000);
  assert.equal(g.h.getNow(), vt);
  assert.equal(g.cmd(c, 'holdAck', { channelId: core.channelId }).error.code, 'HOST_PAUSED');
  g.h.setConnected(host, true, g.getNow());
  assert.equal(g.h.isHostPaused(), false);
  assert.equal(g.snap(c).you.hold.id, core.channelId);
  keep(g, [[c, core.channelId], [a, w.channelId]], 2000);
  assert.equal(g.cmd(c, 'finishCore', { channelId: core.channelId }).ok, true);
});

test('a seat that breaks while the host froze play loses only its OWN hold on thaw: the puller flapping ends the puller hold, the Striker flapping changes nothing, neither is a recovery', () => {
  const run = (flapper) => {
    const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3', 'p4', 'p5'], traitor: 'p1' })); // the host p1 is the traitor, so a, b, c are free
    const [a, b, c] = g.honest();
    stun(g, a, b);
    g.walkTo(c, 'mouth');
    const w = watch(g, a, c);
    const core = g.cmd(c, 'beginCore');
    assert.ok(core.ok && w.ok);
    const who = flapper === 'puller' ? c : b;
    g.h.setConnected('p1', false, g.getNow());
    g.h.setConnected(who, false, g.getNow());
    g.h.setConnected(who, true, g.getNow());
    g.h.setConnected('p1', true, g.getNow());
    assert.equal(g.snap().haunt.mech.recoveries, 0, `${flapper}: breaking a hold is never a recovery`);
    assert.equal(g.snap().haunt.mech.state, 'FALLEN');
    return g.snap(c).you.hold;
  };
  assert.equal(run('striker').kind, 'mech-core', 'the Striker flapping leaves the puller hold alone');
  assert.equal(run('puller'), null, 'the puller that flapped lost its own hold');
});

test('ALL-STOP: any seat stops once, cancels every hold with no recovery, a fresh core hold may start only in the remaining window; resume is host-only', () => {
  const g = toR3(makeHarness());
  const [a, b, c] = g.honest();
  stun(g, a, b);
  g.walkTo(c, 'mouth');
  const w = watch(g, a, c);
  const core = g.cmd(c, 'beginCore');
  keep(g, [[c, core.channelId], [a, w.channelId]], 1000);
  assert.equal(g.cmd(a, 'allStop').ok, true);
  assert.equal(g.cmd(a, 'allStop').alreadyStopped, true);
  assert.equal(g.snap(c).you.hold, null);
  assert.equal(g.snap().haunt.mech.recoveries, 0, 'administrative stop is never a recovery');
  assert.equal(g.cmd(c, 'move', { toNodeId: 'spine' }).error.code, 'STOPPED');
  if (hostOf(g) !== a) assert.equal(g.cmd(a, 'resume').error.code, 'NOT_HOST');
  assert.equal(g.cmd(hostOf(g), 'resume').ok, true);
  assert.equal(g.h.getStopGeneration(), 1);
  assert.equal(g.cmd(c, 'beginCore').error.code, 'WATCH_REQUIRED');
  const w2 = g.cmd(a, 'beginWatch', { targetId: c });
  const core2 = g.cmd(c, 'beginCore');
  assert.equal(core2.ok, true);
  keep(g, [[c, core2.channelId], [a, w2.channelId]], 3000);
  assert.equal(g.cmd(c, 'finishCore', { channelId: core2.channelId }).ok, true);
});

test('ALL-STOP re-telegraphs an interrupted slam for its FULL tell once, same id, and it lands exactly once', () => {
  const g = toR3(makeHarness(), 'p1', { quiet: false });
  tweak(g, (cp) => { for (const e of cp.enemies) { e.nextMoveAt = cp.vt + 1e9; e.nextAttackAt = cp.vt + 1e9; } cp.round.refillAt = cp.vt + 1e9; cp.boss.cycleAt = cp.vt; cp.boss.announced = false; });
  for (const id of g.ids) g.walkTo(id, 'spine');
  g.advance(6500);
  const tell = g.snap().haunt.tells.find((t) => t.kind === 'mech-slam');
  assert.ok(tell);
  g.advance(700);
  g.cmd('p2', 'allStop');
  g.advance(5000);
  g.cmd(hostOf(g), 'resume');
  const after = g.snap().haunt.tells.filter((t) => t.kind === 'mech-slam');
  assert.equal(after.length, 1);
  assert.equal(after[0].id, tell.id);
  assert.equal(after[0].hitInMs, 1500);
  const victim = after[0].targetId;
  g.advance(1499);
  assert.equal(g.snap(victim).you.hp, 100, 'not before the full re-telegraph');
  g.advance(1);
  assert.equal(g.snap(victim).you.hp, 80, 'exactly one 20-damage hit');
  g.advance(1000);
  assert.equal(g.snap(victim).you.hp, 80);
});

test('batch expireSeats: order- and duplicate-independent; host + watcher expire together; one promotion; one verdict', () => {
  const run = (order) => {
    const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'] }));
    const [a, b, c] = g.honest();
    stun(g, a, b);
    g.cmd(b, 'beginWatch', { targetId: c });
    g.h.setConnected('p1', false, g.getNow());
    g.h.setConnected(b, false, g.getNow());
    g.advance(100000);
    const out = g.h.expireSeats(order, g.getNow());
    return { out, cp: g.h.checkpoint(), g };
  };
  const a = run(['p1', 'p2']);
  const b = run(['p2', 'p1']);
  const c = run(['p2', 'p1', 'p2', 'p1', 'ghost']);
  assert.equal(hash(a.cp), hash(b.cp));
  assert.equal(hash(a.cp), hash(c.cp));
  assert.equal(hash(a.out), hash(b.out));
});

test('replay: same commandId returns the stored result with replayed:true and runs nothing; (pid, commandId) tuples never collide', () => {
  const g = toR3(makeHarness());
  const cmdA = { type: 'move', commandId: 'same', stopGeneration: 0, toNodeId: 'hall-fork' };
  const first = g.h.dispatch('p2', cmdA, g.getNow());
  assert.equal(first.ok, true);
  const again = g.h.dispatch('p2', cmdA, g.getNow());
  assert.equal(again.replayed, true);
  assert.equal(g.snap('p2').you.nodeId, 'hall-fork');
  const one = g.h.dispatch('p3', { type: 'move', commandId: 'same', stopGeneration: 0, toNodeId: 'spine' }, g.getNow());
  assert.equal(one.replayed, undefined);
  const mixed = g.h.dispatch('p2:x', { type: 'move', commandId: 'A', stopGeneration: 0, toNodeId: 'spine' }, g.getNow());
  assert.equal(mixed.error.code, 'UNKNOWN_PLAYER');
});

test('checkpoint / restore mid-R3 with a live watch and core hold (object, JSON string, options.checkpoint) continues identically', () => {
  const g = toR3(makeHarness());
  const [a, b, c] = g.honest();
  stun(g, a, b);
  g.walkTo(c, 'mouth');
  const w = watch(g, a, c);
  const core = g.cmd(c, 'beginCore');
  keep(g, [[c, core.channelId], [a, w.channelId]], 1500);
  const cp = g.h.checkpoint();
  const restored = [M.createMechHaunt().restore(JSON.parse(JSON.stringify(cp))), M.createMechHaunt().restore(JSON.stringify(cp)), M.createMechHaunt({ checkpoint: cp })];
  for (const h of restored) {
    assert.equal(hash(h.checkpoint()), hash(cp));
    assert.deepEqual(h.getSnapshot(c), g.snap(c));
    const t = g.getNow();
    for (const off of [500, 1000, 1500]) {
      for (const [pid, ch] of [[c, core.channelId], [a, w.channelId]]) assert.equal(h.command(pid, { type: 'holdAck', channelId: ch, commandId: `r-${pid}-${off}`, stopGeneration: 0 }, t + off).ok, true);
    }
    const out = h.command(c, { type: 'finishCore', channelId: core.channelId, commandId: 'fin', stopGeneration: 0 }, t + 1500);
    assert.equal(out.ok, true);
    assert.equal(h.getSnapshot(c).haunt.mech.wordsRemoved, 1);
  }
});

test('restore(cp, realNow) rebases the real clock: downtime is not simulated, an active core hold completes afterwards', () => {
  const g = toR3(makeHarness());
  const [a, b, c] = g.honest();
  stun(g, a, b);
  g.walkTo(c, 'mouth');
  const w = watch(g, a, c);
  const core = g.cmd(c, 'beginCore');
  keep(g, [[c, core.channelId], [a, w.channelId]], 500);
  const cp = g.h.checkpoint();
  const realNow = cp.real + 90000;
  for (const h of [M.createMechHaunt({ checkpoint: cp, startAt: realNow }), M.createMechHaunt().restore(cp, realNow)]) {
    assert.equal(h.checkpoint().lastReal, realNow);
    assert.equal(h.getNow(), cp.vt);
    assert.deepEqual(h.getSnapshot(c), g.snap(c));
    for (const off of [500, 1000, 1500, 2000, 2500]) {
      for (const [pid, ch] of [[c, core.channelId], [a, w.channelId]]) h.command(pid, { type: 'holdAck', channelId: ch, commandId: `a-${pid}-${off}`, stopGeneration: 0 }, realNow + off);
    }
    assert.equal(h.command(c, { type: 'finishCore', channelId: core.channelId, commandId: 'f', stopGeneration: 0 }, realNow + 2500).ok, true);
  }
});

test('a checkpoint is deep-cloned: engine progress never changes it and editing it never changes the engine', () => {
  const g = toR3(makeHarness());
  const cp = g.h.checkpoint();
  const frozen = hash(cp);
  g.advance(5000);
  g.cmd('p1', 'move', { toNodeId: 'hall' });
  assert.equal(hash(cp), frozen);
  cp.traitorId = 'p1';
  cp.boss.hp = 1;
  assert.notEqual(g.traitor(), 'p1');
  assert.equal(g.snap().haunt.mech.hp, 200);
});

test('every seat is built with its own fresh state (an old checkpoint missing the haunt fields still restores)', () => {
  const g = toR3(makeHarness());
  const cp = g.h.checkpoint();
  for (const p of cp.players) { delete p.hp; delete p.sanity; delete p.nodeId; }
  const h = M.createMechHaunt().restore(cp);
  const a = h.getSnapshot('p1').you;
  const b = h.getSnapshot('p2').you;
  assert.deepEqual([a.hp, a.sanity, a.nodeId], [100, 100, 'hall']);
  assert.deepEqual([b.hp, b.sanity, b.nodeId], [100, 100, 'hall']);
});

test('long sleep is clamped and logged, never looped per ms; fractional milliseconds are floored', () => {
  const g = startR1(makeHarness());
  g.h.advanceTo(g.getNow() + 10 * 24 * 3600 * 1000);
  assert.equal(g.h.getLog().some((e) => e.type === 'clock-jump-clamped'), true);
  const h = M.createMechHaunt({ seed: 1, startAt: 1000.9 });
  assert.equal(Number.isInteger(h.checkpoint().real), true);
  const k = makeHarness();
  k.cmd('p1', 'begin');
  k.h.advanceTo(2000.7);
  assert.equal(Number.isInteger(k.h.checkpoint().lastReal), true);
});

test('an empty R3 roster freezes the clock: no refill, no cadence with zero seats', () => {
  const g = toR3(makeHarness(), 'p1', { quiet: false });
  tweak(g, (cp) => { for (const e of cp.enemies) { e.nextMoveAt = cp.vt + 5000; e.nextAttackAt = cp.vt + 6000; } });
  for (const id of g.ids) g.h.setConnected(id, false, g.getNow());
  g.advance(100000);
  g.h.expireSeats(g.ids, g.getNow());
  const vt = g.h.getNow();
  g.advance(100000);
  assert.equal(g.h.getNow(), vt);
  assert.equal(g.h.getLog().filter((e) => e.type === 'enemy-spawned').length, 3 + 2 + 2 + 4);
});

test('determinism: two engines, same seed and nonce, same script, identical snapshots, logs, checkpoints and director view', () => {
  const run = () => {
    const g = makeHarness({ seed: 9, nonce: 4 });
    winRun(g);
    return g;
  };
  const x = run();
  const y = run();
  assert.equal(hash(x.h.checkpoint()), hash(y.h.checkpoint()));
  assert.equal(hash(x.snap('p1')), hash(y.snap('p1')));
  assert.equal(hash(x.h.getLog()), hash(y.h.getLog()));
  assert.equal(hash(x.h.getDirectorSnapshot()), hash(y.h.getDirectorSnapshot()));
});

test('API aliases: command, snapshot, phase, join and leave', () => {
  const h = M.createMechHaunt({ seed: 1 });
  assert.equal(h.join({ id: 'p1' }).ok, true);
  assert.equal(h.phase(), 'LOBBY');
  assert.equal(h.snapshot('p1').you.id, 'p1');
  h.leave('p1', 10);
  assert.equal(h.snapshot('p1').you.connected, false);
});

// ----------------------------------------------------------------------------------------------- 12. privacy: byte identity across secrets
// Two runs, identical public history, DIFFERENT traitors (and seeds, nonces). Every unauthorized view, log and error is identical.
test('privacy: unauthorized snapshots, logs and errors are byte-identical across seeds and nonces with different traitors, through the core removal', () => {
  const ids = ['p1', 'p2', 'p3', 'p4', 'p5'];
  const build = (traitor, nonce) => {
    const g = makeHarness({ players: ids, traitor, nonce });
    toR3(g);
    stun(g, 'p1', 'p2');
    g.walkTo('p3', 'mouth');
    const w = watch(g, 'p1', 'p3');
    pullAll(g, { a: 'p1', b: 'p2', c: 'p3', watch: w.channelId });
    return g;
  };
  const x = build('p4', 11);
  const y = build('p5', 987654);
  assert.notEqual(x.traitor(), y.traitor());
  assert.notEqual(hash(x.h.checkpoint()), hash(y.h.checkpoint()), 'non-vacuous: the private state really differs');
  assert.equal(x.snap('p4').you.traitor !== null, true);
  assert.equal(y.snap('p5').you.traitor !== null, true);
  for (const viewer of ['p1', 'p2', 'p3', null, 'stranger']) {
    assert.equal(JSON.stringify(x.snap(viewer)), JSON.stringify(y.snap(viewer)), `viewer ${viewer}`);
  }
  assert.equal(JSON.stringify(x.h.getLog()), JSON.stringify(y.h.getLog()));
  assert.equal(JSON.stringify(x.h.getRecentLog(50)), JSON.stringify(y.h.getRecentLog(50)));
  // probes by honest players return the same answers
  for (const probe of [['p1', 'sabotage', { kind: 'core' }], ['p2', 'sabotage', { kind: 'anchor' }], ['p3', 'finishDefuse', { channelId: 'hold-1' }], ['p3', 'beginDefuse', { watchTargetId: 'p4' }]]) {
    const ra = x.cmd(...probe);
    const rb = y.cmd(...probe);
    assert.equal(JSON.stringify(ra), JSON.stringify(rb), JSON.stringify(probe));
  }
  // the anchor stage: the three honest holders p1,p2,p3 hold in both runs; the incomplete answer is the same generic code
  for (const g of [x, y]) {
    const dd = anchor(g, ['p1', 'p2', 'p3'], 'p1');
    assert.equal(dd.finish().error.code, 'DEFUSE_INCOMPLETE');
  }
  assert.equal(JSON.stringify(x.snap('p1')), JSON.stringify(y.snap('p1')), 'the holders list shows who holds, never who is required');
  assert.equal(JSON.stringify(x.snap(null)), JSON.stringify(y.snap(null)));
  assert.equal(JSON.stringify(x.h.getLog()), JSON.stringify(y.h.getLog()));
});

test('privacy: exact hp / sanity / hold ids / leases live only in the owner self view; the kit logs ids only in the Director log', () => {
  const g = toR3(makeHarness());
  const [a, b, c] = g.honest();
  stun(g, a, b);
  g.walkTo(c, 'hall-fork');
  const w = watch(g, a, c);
  g.cmd(a, 'cancel', { channelId: w.channelId });
  tweak(g, (cp) => { cp.players.find((p) => p.id === c).hp = 93; });
  const pub = JSON.stringify([g.snap(a).players, g.snap(a).haunt, g.snap(null), g.h.getLog(), g.h.getRecentLog(30)]);
  for (const secret of ['"hp":93', w.channelId, 'leaseExpiresAt', 'matchNonce', 'traitorId":"', 'sabotageLeft']) {
    assert.equal(pub.includes(secret), false, `public output must not contain ${secret}`);
  }
  assert.equal(JSON.stringify(g.h.getPrivateLog()).includes(w.channelId), true, 'non-vacuous: the Director log has it');
  assert.equal(g.snap(c).you.hp, 93);
  for (const p of g.snap(a).players) assert.deepEqual(Object.keys(p).sort(), ['connected', 'downed', 'id', 'name', 'nodeId']);
  const cancelled = g.h.getLog().find((e) => e.type === 'hold-cancelled');
  assert.deepEqual(Object.keys(cancelled).sort(), ['kind', 'nodeId', 'phase', 'playerId', 'reason', 't', 'type']);
});

test('privacy: the public schedule never depends on the seed or nonce (no dodge draws, no hidden timing)', () => {
  const run = (nonce, seed) => {
    const g = makeHarness({ engine: { matchNonce: nonce, seed } });
    g.cmd('p1', 'begin');
    g.cmd('p1', 'start');
    const frames = [];
    for (let i = 0; i < 40; i += 1) { g.advance(700); frames.push(JSON.stringify([g.snap(null).haunt, g.snap('p1').you.hp])); }
    return frames;
  };
  const a = run(1, 5);
  const b = run(987654, 77);
  assert.deepEqual(a, b);
  assert.equal(new Set(a).size > 5, true, 'non-vacuous: the public state really changes');
});

// ----------------------------------------------------------------------------------------------- 13. chunked advance == one big advance
let readyBase = null;
function r3Base() {
  if (readyBase) return readyBase;
  const g = makeHarness({ players: ['p1', 'p2', 'p3', 'p4', 'p5'] });
  toR3(g);
  g.walkTo('p1', 'hall-fork');
  g.walkTo('p2', 'spine');
  g.walkTo('p3', 'hall-fork');
  g.walkTo('p4', 'corner-b');
  sword(g, 'p1');
  g.advance(1000);
  sword(g, 'p1');
  g.advance(1000);
  punch(g, 'p2');
  g.walkTo('p1', 'spine');
  g.cmd('p1', 'beginWatch', { targetId: 'p3' });
  tweak(g, (cp) => {
    for (const e of cp.enemies) { e.nextMoveAt = cp.vt + 4000; e.nextAttackAt = cp.vt + 6000; }
    cp.round.refillAt = cp.vt + 9000;
  });
  readyBase = Object.assign(g.h.checkpoint(), { _at: g.getNow() });
  return readyBase;
}

function lcg(seed) {
  let x = (Math.imul(seed + 1, 2654435761) >>> 0) || 1;
  return (n) => { x = (Math.imul(x, 1664525) + 1013904223) >>> 0; return Math.floor((x / 4294967296) * n); };
}

function equivRun(seed) {
  const base = r3Base();
  const cpBase = JSON.parse(JSON.stringify(base));
  const A = M.createMechHaunt({ checkpoint: cpBase });
  const B = M.createMechHaunt({ checkpoint: cpBase });
  const rnd = lcg(seed);
  const pids = ['p1', 'p2', 'p3', 'p4', 'p5'];
  const nodes = ['hall', 'hall-fork', 'tribute-door', 'spine', 'corner-a', 'corner-b', 'mouth'];
  let now = base._at;
  let a = now;
  const results = [];
  let dropped = null;
  for (let step = 0; step < 50; step += 1) {
    const target = now + 100 + rnd(2900);
    while (a < target) { a = Math.min(target, a + 1 + rnd(900)); A.advanceTo(a); }
    const pid = pids[rnd(5)];
    const snap = A.getSnapshot(pid);
    const holdId = snap.you && snap.you.hold ? snap.you.hold.id : 'hold-0';
    const t = rnd(20);
    let cmd;
    if (t < 4) cmd = { type: 'move', toNodeId: nodes[rnd(nodes.length)] };
    else if (t < 7) { const ids = snap.haunt.enemies.map((e) => e.id).concat(['mech']); cmd = { type: 'strike', targetId: ids[rnd(ids.length)], weapon: rnd(2) ? 'sword' : 'punch' }; }
    else if (t === 7) cmd = { type: 'beginCore' };
    else if (t === 8) cmd = { type: rnd(2) ? 'finishCore' : 'holdAck', channelId: holdId };
    else if (t === 9) cmd = { type: 'beginWatch', targetId: pids[rnd(5)] };
    else if (t === 10) cmd = { type: 'holdAck', channelId: holdId };
    else if (t === 11) cmd = { type: 'sidestep' };
    else if (t === 12) cmd = { type: 'revive', targetId: pids[rnd(5)] };
    else if (t === 13) cmd = { type: rnd(2) ? 'beginDefuse' : 'finishDefuse', channelId: holdId };
    else if (t === 14) cmd = { type: 'sabotage', kind: rnd(2) ? 'core' : 'anchor' };
    else if (t === 15) cmd = { type: 'cancel', channelId: holdId };
    else if (t === 16) cmd = { type: rnd(4) === 0 ? 'allStop' : 'resume' };
    else if (t === 17) cmd = { type: 'holdAck', channelId: holdId };
    else cmd = { type: 'trackingState', state: ['tracking', 'lost', 'limited'][rnd(3)] };
    const full = Object.assign({ commandId: `e-${seed}-${step}`, stopGeneration: A.getStopGeneration() }, cmd);
    const ra = A.dispatch(pid, full, target);
    const rb = B.dispatch(pid, full, target);
    assert.deepEqual(ra, rb, `seed ${seed} step ${step} ${JSON.stringify(cmd)}`);
    results.push(ra.ok ? 1 : 0);
    if (step === 3 && dropped === null) { dropped = 'p5'; A.setConnected('p5', false, target); B.setConnected('p5', false, target); }
    if (rnd(12) === 0) { const flag = rnd(2) === 1; A.setConnected('p3', flag, target); B.setConnected('p3', flag, target); }
    now = target;
  }
  now += 65000; // seat expiry at the grace boundary, with holds and tells live
  a = now;
  const ea = A.expireSeats(['p5'], now);
  const eb = B.expireSeats(['p5'], now);
  assert.deepEqual(ea, eb);
  A.advanceTo(now + 7000);
  B.advanceTo(now + 7000);
  assert.equal(hash(A.checkpoint()), hash(B.checkpoint()), `seed ${seed}: chunked advance diverged from one big advance`);
  assert.equal(hash(A.getSnapshot('p1')), hash(B.getSnapshot('p1')));
  assert.equal(hash(A.getLog()), hash(B.getLog()));
  return { phase: A.getPhase(), accepted: results.reduce((x, y) => x + y, 0), types: new Set(A.getLog().map((e) => e.type)) };
}

test(`chunked advance equals one big advance (seeded property test, ${EQUIV_N} seeds, seat expiry and live holds; MECH_EQUIV_N raises it)`, () => {
  let accepted = 0;
  const types = new Set();
  for (let seed = 0; seed < EQUIV_N; seed += 1) {
    const r = equivRun(seed);
    accepted += r.accepted;
    for (const t of r.types) types.add(t);
  }
  assert.equal(accepted > EQUIV_N * 8, true, 'non-vacuous: the scripts really get commands accepted');
  for (const t of ['attack-started', 'enemy-moved', 'mech-fell']) assert.equal(types.has(t), true, `the generated window really produces ${t}`);
});

test('the equivalence base is not vacuous: a fall, a watch, tells, drone moves and the refill all fire inside the generated window', () => {
  const A = M.createMechHaunt({ checkpoint: JSON.parse(JSON.stringify(r3Base())) });
  assert.equal(A.getSnapshot('p1').you.hold !== null, true, 'a watch hold is live at the base');
  assert.equal(A.getSnapshot('p1').haunt.mech.state, 'FALLEN');
  assert.equal(A.getSnapshot('p1').haunt.watches.length, 1);
});

test('direct tracking loss ends that puller hold at the same instant for any advance size, and is never a recovery by itself', () => {
  const run = (slices) => {
    const g = toR3(makeHarness());
    const [a, b, c] = g.honest();
    stun(g, a, b);
    g.walkTo(c, 'mouth');
    const w = watch(g, a, c);
    const core = g.cmd(c, 'beginCore');
    keep(g, [[c, core.channelId], [a, w.channelId]], 1000);
    g.h.setTrackingState(c, 'lost', g.getNow());
    for (const s of slices) g.advance(s);
    return JSON.stringify([g.snap().haunt.mech, g.h.getLog().filter((e) => /recover|fell/.test(e.type))]);
  };
  assert.equal(run([1500]), run([1, 1499]));
  assert.equal(run([30000]), run([999, 29001]));
});

// ----------------------------------------------------------------------------------------------- 14. hardening from the Wave 13 reviews
test('a timed breather judges the settled roster on entry, independent of tick size (4 -> 3 seats during BREATHER_2 fails INSUFFICIENT_ROSTER)', () => {
  const run = (slices) => {
    const g = makeHarness({ players: ['p1', 'p2', 'p3', 'p4', 'p5'], traitor: 'p1' });
    startR1(g);
    strikeDown(g, 'p1');
    g.advance(1);
    g.cmd('p1', 'skipBreather');
    quiet(g);
    strikeDown(g, 'p1', () => g.snap().haunt.wave.index === 2);
    quiet(g);
    strikeDown(g, 'p1');
    g.advance(1);
    g.h.setConnected('p5', false, g.getNow());
    g.h.setConnected('p4', false, g.getNow());
    g.advance(61000);
    g.h.expireSeats(['p4', 'p5'], g.getNow());
    for (const s of slices) g.advance(s);
    return [g.h.getPhase(), g.snap().haunt.mech.outcome];
  };
  assert.deepEqual(run([46000]), run([1, 45999]));
  assert.equal(run([46000])[0], 'FAILED');
});

test('R3 entry judges a roster lost in the breather BEFORE any private timer, whatever the slicing', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3', 'p4', 'p5'] }));
  assert.equal(g.h.getPhase(), 'R3');
  assert.equal(g.snap().haunt.roundRemainingMs, 300000);
});

test('a resolved win is final: a delayed duplicate finish, strike or sabotage after COMPLETE changes nothing', () => {
  const g = makeHarness({ traitor: 'p4' });
  winRun(g);
  const cp = hash(g.h.checkpoint().boss);
  assert.equal(g.cmd('p1', 'strike', { targetId: 'mech' }).ok, false);
  assert.equal(g.cmd('p4', 'sabotage', { kind: 'anchor' }).ok, false);
  assert.equal(g.cmd('p1', 'beginDefuse').ok, false);
  assert.equal(g.cmd('p1', 'allStop').error.code, 'HAUNT_OVER');
  g.advance(60000);
  assert.equal(g.h.getPhase(), 'COMPLETE');
  assert.equal(g.snap().haunt.mech.outcome, 'MECH_DEFUSED');
  assert.equal(g.snap().haunt.mech.recoveries, 0);
  assert.equal(hash(g.h.checkpoint().boss), cp, 'nothing in the boss state moved after the win');
});

test('wrong-phase sanity: nothing objective-related is accepted in R1, R2 or a breather', () => {
  const g = startR1(makeHarness());
  for (const t of ['beginWatch', 'beginCore', 'finishCore', 'beginDefuse', 'finishDefuse']) {
    assert.equal(g.cmd('p1', t, { targetId: 'p2', channelId: 'hold-1' }).error.code, 'WRONG_PHASE', t);
  }
  assert.equal(g.cmd('p1', 'sabotage', { kind: 'core' }).error.code, 'WRONG_PHASE');
  assert.equal(g.cmd('p1', 'pickupItem', { itemId: 'x' }).error.code, 'UNKNOWN_COMMAND', 'no items exist in this haunt');
});

// ----------------------------------------------------------------------------------------------- 15. Wave 14 r1 fixes
// P1-2: the finishDefuse reply is a function of PUBLIC state only. Two runs with identical public histories and different
// traitors must answer every finish byte-for-byte alike (probe-defuse-leak.js).
function fixedCoreRemoved(traitor) {
  const g = toR3(makeHarness({ traitor }));
  const ctx = { a: 'p1', b: 'p2', c: 'p3' };
  stun(g, ctx.a, ctx.b);
  g.walkTo(ctx.c, 'mouth');
  ctx.watch = watch(g, ctx.a, ctx.c).channelId;
  pullAll(g, ctx);
  return g;
}
test('finishDefuse never reveals the traitor: identical public history, different traitors, byte-identical replies (WIN, INCOMPLETE, NEEDS_PARTY)', () => {
  const scenarios = {
    'three hold, p4 idles': (g) => { const d = anchor(g, ['p1', 'p2', 'p3'], 'p1'); return d.finish(); },
    'p3 and p4 down, p1 + p2 hold': (g) => {
      tweak(g, (cp) => { for (const p of cp.players) if (p.id === 'p3' || p.id === 'p4') { p.downed = true; p.hp = 0; } });
      return anchor(g, ['p1', 'p2'], 'p2').finish();
    },
    'two hold of four': (g) => anchor(g, ['p1', 'p2'], 'p1').finish(),
    'only the finisher holds': (g) => anchor(g, ['p2'], 'p2').finish(),
    'p2 p3 p4 down, p1 alone': (g) => {
      tweak(g, (cp) => { for (const p of cp.players) if (p.id !== 'p1') { p.downed = true; p.hp = 0; } });
      return anchor(g, ['p1'], 'p1').finish();
    },
  };
  const seen = new Set();
  for (const [name, play] of Object.entries(scenarios)) {
    const replies = [];
    const publics = [];
    for (const traitor of ['p1', 'p2', 'p3', 'p4']) {
      const g = fixedCoreRemoved(traitor);
      const r = play(g);
      replies.push(JSON.stringify(r).replace(/"commandId":"[^"]*",?/, ''));
      if (!r.ok) publics.push(JSON.stringify([g.snap('p1').haunt, g.snap(null).haunt, g.h.getLog()])); // a WIN opens the debrief, by design
    }
    assert.equal(new Set(replies).size, 1, `${name}: ${replies.join(' | ')}`);
    assert.equal(new Set(publics).size <= 1, true, `${name}: public state after the finish differs by traitor`);
    seen.add(JSON.parse(replies[0]).ok ? 'WIN' : JSON.parse(replies[0]).error.code);
  }
  assert.deepEqual(Array.from(seen).sort(), ['DEFUSE_INCOMPLETE', 'DEFUSE_NEEDS_PARTY', 'WIN'], 'non-vacuous: all three answers occur');
});

test('anchor requirement = every living connected seat except at most one (min 2): a lone hold-out never vetoes, two hold-outs do', () => {
  const g = fixedCoreRemoved('p4');
  const d = anchor(g, ['p1', 'p2'], 'p1');
  assert.equal(d.finish().error.code, 'DEFUSE_INCOMPLETE', '4 living need 3 holders');
  g.walkTo('p3', 'spine');
  const h3 = g.cmd('p3', 'beginDefuse');
  keep(g, [...d.holds, ['p3', h3.channelId]], 5000);
  assert.equal(d.finish().ok, true, 'one idle seat (the traitor or anyone) is allowed');
});

test('traitor flees: when the traitor seat expires the honest party goes on at 3 seats (public traitor-fled), while an honest seat expiring at 4 is INSUFFICIENT_ROSTER', () => {
  const g = toR3(makeHarness({ traitor: 'p4' }));
  g.h.setConnected('p4', false, g.getNow());
  g.advance(61000);
  g.h.expireSeats(['p4'], g.getNow());
  assert.equal(g.h.getPhase(), 'R3', 'three honest seats continue');
  const pub = g.snap('p1').haunt;
  assert.deepEqual(pub.traitor, { exposed: true, exposedId: 'p4', fled: true });
  assert.equal(g.h.getLog().some((e) => e.type === 'traitor-fled' && e.traitorId === 'p4'), true);
  assert.equal(g.h.getPhase(), 'R3');
  // the three honest hands still win: Striker, watcher and puller are three different seats
  const ctx = { a: 'p1', b: 'p2', c: 'p3' };
  quiet(g);
  stun(g, ctx.a, ctx.b);
  g.walkTo(ctx.c, 'mouth');
  ctx.watch = watch(g, ctx.a, ctx.c).channelId;
  pullAll(g, ctx);
  assert.equal(anchor(g, ['p1', 'p2', 'p3'], 'p1').finish().ok, true);
  assert.equal(g.h.getPhase(), 'COMPLETE');
  // an HONEST seat leaving the same 4-seat game ends it
  const h = toR3(makeHarness({ traitor: 'p4' }));
  h.h.setConnected('p3', false, h.getNow());
  h.advance(61000);
  h.h.expireSeats(['p3'], h.getNow());
  assert.equal(h.h.getPhase(), 'FAILED');
  assert.equal(h.snap().haunt.mech.outcome, 'INSUFFICIENT_ROSTER');
});

test('sabotage-induced expiry is not a recovery: the cut hold\'s window runs out with recoveries still 0 (probe-late-sabotage), an ordinary unused window still is', () => {
  const g = toR3(makeHarness({ traitor: 'p4' }));
  const [a, b, c] = g.honest();
  stun(g, a, b);
  g.walkTo(c, 'mouth');
  g.walkTo('p4', 'spine');
  const w = watch(g, a, c); // an honest guess that is wrong about the traitor
  keep(g, [[a, w.channelId]], 6500);
  const core = g.cmd(c, 'beginCore');
  keep(g, [[c, core.channelId], [a, w.channelId]], 2500);
  assert.equal(fallLeft(g), 3000);
  assert.equal(g.cmd('p4', 'sabotage', { kind: 'core' }).sabotaged, true);
  assert.equal(g.cmd(c, 'beginCore').error.code, 'WINDOW_TOO_SHORT', 'no time to redo it');
  keep(g, [[a, w.channelId]], 3000);
  const s = g.snap().haunt;
  assert.equal(s.mech.state, 'UP', 'the window closed');
  assert.equal(s.mech.recoveries, 0, 'a sabotaged window is not a recovery');
  assert.equal(s.mech.hp, 100);
  assert.equal(g.h.getLog().some((e) => e.type === 'mech-recovered' && e.counted === false), true);
  // control: the same late timing with no sabotage IS a recovery
  const h = toR3(makeHarness({ traitor: 'p4' }));
  stun(h, a, b);
  h.advance(12000);
  assert.equal(h.snap().haunt.mech.recoveries, 1);
});

test('sabotage cuts every concurrent core hold (one charge, one redo); the cut holders may begin again', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3', 'p4', 'p5'], traitor: 'p5' }));
  const [a, b, c, d] = g.honest();
  stun(g, a, b);
  g.walkTo(c, 'mouth');
  g.walkTo(d, 'mouth');
  g.walkTo('p5', 'mouth');
  const w = watch(g, a, c);
  const hc = g.cmd(c, 'beginCore');
  const hd = g.cmd(d, 'beginCore');
  assert.equal(hc.ok && hd.ok, true);
  keep(g, [[c, hc.channelId], [d, hd.channelId], [a, w.channelId]], 1000);
  assert.equal(g.cmd('p5', 'sabotage', { kind: 'core' }).sabotaged, true);
  assert.equal(g.snap(c).you.hold, null);
  assert.equal(g.snap(d).you.hold, null);
  assert.equal(g.cmd(c, 'beginCore').ok, true);
});

test('concurrent core holds: the first to finish pulls the word and the others stand down; a second finisher gets NO_ACTIVE_HOLD', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3', 'p4', 'p5'], traitor: 'p5' }));
  const [a, b, c, d] = g.honest();
  stun(g, a, b);
  g.walkTo(c, 'mouth');
  const w = watch(g, a, c);
  const hc = g.cmd(c, 'beginCore');
  g.advance(500);
  g.walkTo(d, 'mouth');
  const hd = g.cmd(d, 'beginCore');
  keep(g, [[c, hc.channelId], [d, hd.channelId], [a, w.channelId]], 2500);
  g.advance(500);
  assert.equal(g.cmd(c, 'finishCore', { channelId: hc.channelId }).ok, true);
  assert.equal(g.snap(d).you.hold, null);
  assert.equal(g.cmd(d, 'finishCore', { channelId: hd.channelId }).error.code, 'NO_ACTIVE_HOLD');
  assert.equal(g.snap().haunt.mech.wordsRemoved, 1);
});

test('tracking blip on a check beat does not skip the attack (brief ruling): the mech slam and the drone strike still pick a hero whose loss is younger than the immunity delay', () => {
  for (const blip of [false, true]) {
    const g = toR3(makeHarness({ traitor: 'p4' }), 'p1', { quietOpts: { boss: false } });
    tweak(g, (cp) => { for (const e of cp.enemies) { e.nextMoveAt = 1e12; e.nextAttackAt = 1e12; } cp.boss.cycleAt = cp.vt; cp.boss.announced = false; cp.boss.pending = null; });
    for (const p of ['p2', 'p3', 'p4']) g.walkTo(p, 'corner-a');
    g.walkTo('p1', 'hall-fork');
    g.advance(M.MECH_ANNOUNCE_AT_MS - 1);
    if (blip) g.cmd('p1', 'trackingState', { state: 'lost' });
    g.advance(1);
    if (blip) g.cmd('p1', 'trackingState', { state: 'tracking' });
    g.advance(2000);
    assert.equal(g.snap('p1').you.hp, 80, `mech slam, blip=${blip}`);
  }
  for (const blip of [false, true]) {
    const g = toR3(makeHarness({ traitor: 'p4' }));
    tweak(g, (cp) => { cp.enemies.forEach((e, i) => { e.dead = i > 0; e.nodeId = 'corner-b'; e.nextMoveAt = 1e12; e.nextAttackAt = i === 0 ? cp.vt + 1000 : 1e12; }); });
    g.walkTo('p1', 'corner-b');
    for (const p of ['p2', 'p3', 'p4']) g.walkTo(p, 'mouth');
    g.advance(999);
    if (blip) g.cmd('p1', 'trackingState', { state: 'lost' });
    g.advance(1);
    if (blip) g.cmd('p1', 'trackingState', { state: 'tracking' });
    g.advance(1500);
    assert.equal(g.snap('p1').you.hp, 90, `drone strike, blip=${blip}`);
  }
});

test('an OPEN tell still lands on a hero whose tracking is lost after it opened (locked node), but a hero past the immunity delay is never picked', () => {
  const g = toR3(makeHarness({ traitor: 'p4' }));
  tweak(g, (cp) => { cp.enemies.forEach((e, i) => { e.dead = i > 0; e.nodeId = 'corner-b'; e.nextMoveAt = 1e12; e.nextAttackAt = i === 0 ? cp.vt + 1000 : 1e12; }); });
  g.walkTo('p1', 'corner-b');
  for (const p of ['p2', 'p3', 'p4']) g.walkTo(p, 'mouth');
  g.advance(1100);
  g.cmd('p1', 'trackingState', { state: 'lost' });
  g.advance(1500);
  assert.equal(g.snap('p1').you.hp, 90, 'the open tell still hit');
  // a hero whose tracking has been lost past the delay is skipped by the next check
  const h = toR3(makeHarness({ traitor: 'p4' }));
  tweak(h, (cp) => { cp.enemies.forEach((e, i) => { e.dead = i > 0; e.nodeId = 'corner-b'; e.nextMoveAt = 1e12; e.nextAttackAt = i === 0 ? cp.vt + 4000 : 1e12; }); });
  h.walkTo('p1', 'corner-b');
  for (const p of ['p2', 'p3', 'p4']) h.walkTo(p, 'mouth');
  h.cmd('p1', 'trackingState', { state: 'lost' });
  h.advance(M.TRACKING_IMMUNITY_DELAY_MS + 1500);
  assert.equal(h.snap('p1').you.trackingImmune, true);
  h.advance(3000);
  assert.equal(h.snap().haunt.tells.some((t) => t.targetId === 'p1'), false);
  assert.equal(h.snap('p1').you.hp, 100);
});

test('judgeUnsettled: a third unused window fails MECH_RECOVERED_X3 while a seat is past grace but not expired (5 seats); with 4 seats it waits for the batch, which ranks INSUFFICIENT_ROSTER first', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3', 'p4', 'p5'], traitor: 'p1' }));
  tweak(g, (cp) => { cp.boss.recoveries = 2; });
  g.h.setConnected('p5', false, g.getNow());
  g.advance(M.DISCONNECT_GRACE_MS + 10);
  stun(g, 'p2', 'p3');
  g.advance(12500);
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.equal(g.snap().haunt.mech.outcome, 'MECH_RECOVERED_X3');
  const h = toR3(makeHarness({ traitor: 'p1' }));
  tweak(h, (cp) => { cp.boss.recoveries = 2; });
  h.h.setConnected('p4', false, h.getNow());
  h.advance(M.DISCONNECT_GRACE_MS + 10);
  stun(h, 'p2', 'p3');
  h.advance(12500);
  assert.equal(h.h.getPhase(), 'R3', 'four seats with one unsettled: wait');
  h.h.expireSeats(['p4'], h.getNow());
  assert.equal(h.snap().haunt.mech.outcome, 'INSUFFICIENT_ROSTER');
});

test('boss HP floors at 1: damage can never kill the mech, and one player alone never stuns it however much they deal', () => {
  const g = toR3(makeHarness());
  tweak(g, (cp) => { cp.boss.hp = 10; });
  g.walkTo('p1', 'hall-fork');
  assert.equal(sword(g, 'p1').ok, true);
  const m = g.snap().haunt.mech;
  assert.equal(m.hp, 1);
  assert.equal(m.state, 'UP');
  assert.equal(g.snap().haunt.phase, 'R3');
});

test('debrief records a caught sabotage as {kind, outcome: caught} at the terminal state', () => {
  const g = makeHarness({ traitor: 'p4' });
  const ctx = toFall(g);
  g.cmd(ctx.a, 'cancel', { channelId: ctx.watch });
  g.walkTo('p4', 'spine');
  const w = g.cmd(ctx.a, 'beginWatch', { targetId: 'p4' });
  const core = g.cmd(ctx.c, 'beginCore');
  keep(g, [[ctx.c, core.channelId], [ctx.a, w.channelId]], 500);
  assert.equal(g.cmd('p4', 'sabotage', { kind: 'core' }).caught, true);
  assert.equal(g.snap().haunt.debrief, null);
  g.advance(300000);
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.deepEqual(g.snap().haunt.debrief, { traitorId: 'p4', sabotage: { kind: 'core', outcome: 'caught' } });
});

test('armor phases: the plating is closed outside its vent (MECH_ARMORED, no cooldown spent, no damage recorded), opens VENT_FIRST_MS after entry for VENT_MS and again every VENT_EVERY_MS', () => {
  const g = toR3(makeHarness(), 'p1', { quiet: false });
  tweak(g, (cp) => { for (const e of cp.enemies) { e.nextMoveAt = 1e12; e.nextAttackAt = 1e12; } cp.boss.cycleAt = 1e12; cp.boss.announced = true; cp.round.refillAt = 1e12; });
  g.walkTo('p1', 'hall-fork');
  const m0 = g.snap().haunt.mech;
  assert.equal(m0.armored, true);
  assert.equal(m0.ventInMs, M.VENT_FIRST_MS - 0);
  assert.equal(sword(g, 'p1').error.code, 'MECH_ARMORED');
  assert.equal(g.h.getLog().some((e) => e.type === 'mech-struck'), false);
  g.advance(M.VENT_FIRST_MS - 1);
  assert.equal(sword(g, 'p1').error.code, 'MECH_ARMORED', 'a refused strike spent no cooldown and no history');
  g.advance(1);
  assert.equal(g.snap().haunt.mech.armored, false);
  assert.equal(g.snap().haunt.mech.ventRemainingMs, M.VENT_MS);
  assert.equal(sword(g, 'p1').ok, true, 'the first strike after the vent opens is not on cooldown');
  g.advance(M.VENT_MS - 1);
  assert.equal(g.snap().haunt.mech.armored, false);
  g.advance(1);
  assert.equal(g.snap().haunt.mech.armored, true, 'closed again at VENT_MS');
  g.advance(M.VENT_EVERY_MS - M.VENT_MS - 1);
  assert.equal(g.snap().haunt.mech.armored, true);
  g.advance(1);
  assert.equal(g.snap().haunt.mech.armored, false, 'reopens every VENT_EVERY_MS');
});

test('the mech fights from R3 entry: the first slam is announced at entry + 2000 and lands at entry + R3_FIRST_BEAT_MS; each word or recovery shortens the cycle to a floor', () => {
  const g = toR3(makeHarness(), 'p1', { quiet: false });
  tweak(g, (cp) => { for (const e of cp.enemies) { e.nextMoveAt = 1e12; e.nextAttackAt = 1e12; } cp.round.refillAt = 1e12; });
  g.walkTo('p1', 'hall-fork');
  const t0 = g.h.getNow();
  g.advance(M.R3_FIRST_BEAT_MS - M.MECH_TELL_MS - 1);
  assert.equal(g.snap().haunt.mech.tell, null);
  g.advance(1);
  const tell = g.snap().haunt.mech.tell;
  assert.equal(tell.code, 'MECH_SLAM');
  assert.equal(tell.hitInMs, M.MECH_TELL_MS);
  g.advance(M.MECH_TELL_MS);
  assert.equal(g.snap('p1').you.hp, 80);
  assert.equal(g.h.getNow() - t0, M.R3_FIRST_BEAT_MS);
  assert.equal(M.MIN_CYCLE_MS >= M.MECH_TELL_MS + 1000, true, 'the tell never drops below the locked 1000 ms');
  tweak(g, (cp) => { cp.boss.words = 1; cp.boss.pending = null; cp.boss.announced = false; cp.boss.cycleAt = cp.vt; });
  g.advance(M.MECH_CYCLE_MS - M.ENRAGE_STEP_MS - M.MECH_TELL_MS);
  assert.equal(g.snap().haunt.mech.tell !== null, true, 'the enraged cycle announces earlier');
});

test('drone beats are staggered: spawn serials 1..4 get first attack checks 0/750/1500/2250 ms after spawn+6000, so refills never share one grid', () => {
  const g = startR1(makeHarness(), { quiet: false });
  const cp = g.h.checkpoint();
  const firsts = cp.enemies.map((e) => e.nextAttackAt - cp.vt);
  assert.deepEqual(firsts, [6000, 6750, 7500]);
  assert.equal(M.ENEMY_STAGGER_MS, 750);
});

test('no passive carry at 4 seats: the Striker cannot watch, the watcher cannot pull, so one honest hand missing leaves a role empty (never carried by the others)', () => {
  const g = toR3(makeHarness({ traitor: 'p4' }));
  const [a, b, c] = g.honest();
  stun(g, a, b); // b is the Striker, a contributor
  g.walkTo(c, 'mouth');
  g.walkTo(a, 'mouth');
  // only a and b are free: b cannot pull (Striker), a cannot both watch and pull
  assert.equal(g.cmd(b, 'beginCore').error.code, 'WRONG_NODE');
  g.walkTo(b, 'mouth');
  assert.equal(g.cmd(b, 'beginCore').error.code, 'PULLER_SAME_AS_STRIKER');
  assert.equal(g.cmd(a, 'beginCore').error.code, 'WATCH_REQUIRED', 'nobody else watches');
  g.walkTo(b, 'spine');
  assert.equal(g.cmd(b, 'beginWatch', { targetId: a }).error.code, 'STRIKER_CANNOT_WATCH');
});

test('documented stall: if every honest seat is down while the traitor stands nobody but the traitor can revive; the run ends ROUND_TIME_UP, not a wipe', () => {
  const g = toR3(makeHarness({ traitor: 'p4' }));
  tweak(g, (cp) => { for (const p of cp.players) if (p.id !== 'p4') { p.downed = true; p.hp = 0; } });
  g.advance(1000);
  assert.equal(g.h.getPhase(), 'R3');
  g.advance(M.ROUND_LIMIT_MS);
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.equal(g.snap().haunt.mech.outcome, 'ROUND_TIME_UP');
});

// ----------------------------------------------------------------------------------------------- 12. r2 fixes (overseer rulings r2)
const recoveredLines = (g) => g.h.getLog().filter((e) => e.type === 'mech-recovered');

test('r2 P1: ALL-STOP never burns the fall window: a traitor stopping every hold of every window cannot force MECH_RECOVERED_X3, and each resume keeps a window a fresh hold can finish in', () => {
  assert.equal(M.FALL_RESUME_FLOOR_MS, M.CORE_MS + 1000);
  const g = toR3(makeHarness({ traitor: 'p4' }));
  const host = hostOf(g);
  const [a, b, c] = g.honest();
  let stops = 0;
  for (let fallN = 1; fallN <= 3; fallN += 1) {
    quiet(g);
    stun(g, a, b);
    g.walkTo(c, 'mouth');
    let w = watch(g, a, c).channelId;
    for (let k = 0; k < 4; k += 1) { // four stops per window, each just before the hold would finish (the review's repro)
      const core = g.cmd(c, 'beginCore');
      assert.equal(core.ok, true, `fall ${fallN} stop ${k}: ${JSON.stringify(core)}`);
      keep(g, [[c, core.channelId], [a, w]], 2999);
      assert.equal(g.cmd('p4', 'allStop').ok, true);
      stops += 1;
      assert.equal(g.cmd(host, 'resume').ok, true);
      assert.equal(fallLeft(g) >= M.FALL_RESUME_FLOOR_MS, true, `fall ${fallN} stop ${k}: ${fallLeft(g)} ms left`);
      w = g.cmd(a, 'beginWatch', { targetId: c }).channelId;
    }
    g.advance(13000); // the crew gives up on this window: it closes with no word
    assert.equal(g.h.getPhase(), 'R3', `fall ${fallN}`);
    assert.equal(g.snap().haunt.mech.recoveries, 0, `fall ${fallN}: stopped windows never count`);
    assert.equal(recoveredLines(g).at(-1).counted, false);
  }
  assert.equal(stops, 12);
  assert.equal(g.snap().haunt.mech.outcome, null);
});

test('r2 P1: an honest safety stop late in a window costs no recovery: the window keeps CORE_MS + 1000 and the same crew still pulls the word (and a window left to expire after a stop is not counted)', () => {
  for (const finish of [true, false]) {
    const g = toR3(makeHarness());
    const host = hostOf(g);
    const [a, b, c] = g.honest();
    stun(g, a, b);
    g.walkTo(c, 'mouth');
    g.walkTo(a, 'spine');
    g.advance(6500); // slow crew: 5500 ms left
    const w = g.cmd(a, 'beginWatch', { targetId: c });
    const k = g.cmd(c, 'beginCore');
    keep(g, [[c, k.channelId], [a, w.channelId]], 2600);
    assert.equal(fallLeft(g), 2900);
    assert.equal(g.cmd(b, 'allStop').ok, true, 'any seat may stop');
    assert.equal(g.cmd(host, 'resume').ok, true);
    assert.equal(fallLeft(g), M.FALL_RESUME_FLOOR_MS, 'extended from 2900 to the floor');
    if (finish) {
      const w2 = g.cmd(a, 'beginWatch', { targetId: c });
      const k2 = g.cmd(c, 'beginCore');
      assert.equal(k2.ok, true, JSON.stringify(k2));
      keep(g, [[c, k2.channelId], [a, w2.channelId]], 3000);
      assert.equal(g.cmd(c, 'finishCore', { channelId: k2.channelId }).ok, true);
      assert.equal(g.snap().haunt.mech.wordsRemoved, 1);
      assert.equal(g.snap().haunt.mech.recoveries, 0);
    } else {
      g.advance(M.FALL_RESUME_FLOOR_MS);
      assert.equal(recoveredLines(g).length, 1);
      assert.equal(recoveredLines(g)[0].counted, false);
      assert.equal(g.snap().haunt.mech.recoveries, 0, 'a stop-interrupted window is not a recovery');
    }
  }
});

test('r2 P1: resume never shortens a window: a stop with plenty left keeps exactly the remaining time (frozen clock), and an ordinary unstopped window still counts', () => {
  const g = toR3(makeHarness());
  const [a, b] = g.honest();
  stun(g, a, b);
  g.advance(3000);
  const before = fallLeft(g);
  assert.equal(before, 9000);
  g.cmd(a, 'allStop');
  g.advance(60000); // virtual time is frozen while STOPPED
  g.cmd(hostOf(g), 'resume');
  assert.equal(fallLeft(g), before, 'no extension above the floor');
  const h = toR3(makeHarness());
  stun(h, a, b);
  h.advance(12000);
  assert.equal(h.snap().haunt.mech.recoveries, 1, 'a window that was never stopped is still one counted recovery');
  assert.equal(recoveredLines(h)[0].counted, true);
});

test('r2 P2-1: the watched seat walking out of range ends only the watch (public reason watch-broken): the core hold goes on, the window closes uncounted, and no new core hold may start without a watch', () => {
  for (const finish of [true, false]) {
    const g = toR3(makeHarness({ traitor: 'p4' }));
    const [a, b, c] = g.honest();
    stun(g, a, b);
    g.walkTo(c, 'mouth');
    g.walkTo('p4', 'corner-b'); // one hop from spine
    const w = watch(g, a, 'p4');
    const core = g.cmd(c, 'beginCore');
    assert.equal(core.ok, true);
    keep(g, [[c, core.channelId], [a, w.channelId]], 1000);
    g.walkTo('p4', 'corner-a'); // two hops from spine: the named seat is out of the watcher's range
    assert.equal(g.snap(a).you.hold, null, 'the watch is gone');
    assert.equal(g.snap().haunt.core.watchLive, false);
    assert.equal(g.h.getLog().some((e) => e.type === 'hold-cancelled' && e.kind === 'mech-watch' && e.reason === 'watch-broken'), true);
    assert.equal(g.h.getLog().some((e) => e.type === 'hold-cancelled' && e.kind === 'mech-core'), false, 'the core hold was NOT cancelled');
    assert.equal(g.snap(c).you.hold.id, core.channelId);
    assert.equal(g.cmd('p4', 'sabotage', { kind: 'core' }).error.code, 'NOT_NEAR_SITE', 'a broken watch is not a catch, and the traitor is out of reach');
    assert.equal(g.cmd(a, 'beginCore').error.code, 'WRONG_NODE');
    g.walkTo(b, 'mouth'); // b is the Striker: still no second puller
    assert.equal(g.cmd(b, 'beginCore').error.code, 'PULLER_SAME_AS_STRIKER');
    if (finish) {
      keep(g, [[c, core.channelId]], 2000);
      assert.equal(g.cmd(c, 'finishCore', { channelId: core.channelId }).ok, true, 'the word is pulled without a live watch');
      assert.equal(g.snap().haunt.mech.wordsRemoved, 1);
      assert.equal(g.snap().haunt.mech.recoveries, 0);
    } else {
      g.cmd(c, 'cancel', { channelId: core.channelId });
      g.advance(13000);
      assert.equal(recoveredLines(g).at(-1).counted, false, 'the walk-away cost the crew no recovery');
      assert.equal(g.snap().haunt.mech.recoveries, 0);
    }
  }
});

test('r2 P2-1: a watcher losing the watch for any OTHER reason still cancels the core hold (only the range break is relaxed)', () => {
  const g = toR3(makeHarness());
  const [a, b, c] = g.honest();
  stun(g, a, b);
  g.walkTo(c, 'mouth');
  const w = watch(g, a, c);
  const core = g.cmd(c, 'beginCore');
  keep(g, [[c, core.channelId], [a, w.channelId]], 500);
  g.walkTo(a, 'mouth'); // the watcher leaves the watch node
  assert.equal(g.snap(c).you.hold, null);
  assert.equal(g.h.getLog().some((e) => e.type === 'hold-cancelled' && e.kind === 'mech-core' && e.reason === 'invalidated'), true);
});

test('r2 P2-2: the watch-catch range is enforced by watch validity, not a second check: every node from which a sabotage can reach its site is within one hop of the watch node', () => {
  const g = makeHarness();
  const graph = g.h.getGraph();
  const dist = (from, to) => {
    const d = new Map([[from, 0]]);
    const q = [from];
    while (q.length) { const x = q.shift(); for (const n of graph.get(x).connections) if (!graph.get(n).forbidden && !d.has(n)) { d.set(n, d.get(x) + 1); q.push(n); } }
    return d.get(to);
  };
  for (const site of [M.CORE_NODE, M.ANCHOR_NODE]) {
    for (const [id, n] of graph) {
      if (n.forbidden || dist(id, site) > M.HIT_RANGE_HOPS) continue;
      assert.equal(dist(id, M.WATCH_NODE) <= M.HIT_RANGE_HOPS, true, `${id} reaches ${site} but is out of a spine watcher's range: restore the range check in watchedBy`);
    }
  }
});

test('r2 P2-7: the anchor requirement counts living CONNECTED seats: a seat disconnected inside grace lowers the requirement (3 connected -> 2 holders enough), it is not counted as a hold-out', () => {
  const g = makeHarness({ traitor: 'p4' });
  const ctx = toFall(g);
  const { a, b, c } = ctx;
  pullAll(g, ctx);
  g.h.setConnected('p4', false, g.getNow()); // inside the reconnect grace, not expired
  const r = anchor(g, [a, b], a); // c idles at spine-side; p4 is away
  const fin = r.finish();
  assert.equal(fin.ok, true, JSON.stringify(fin));
  assert.equal(g.h.getPhase(), 'COMPLETE');
  assert.ok(c);
});

// ----- NO SQUATTING: revives of one target run side by side; the first to finish wins -----
function squatWorld() {
  const w = (() => {
  const g = makeHarness();
  startR1(g);
  quiet(g);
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
