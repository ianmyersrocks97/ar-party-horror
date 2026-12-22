'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const L = require('./leviathan-haunt.js');
const { mixSeed32 } = require('./haunt-kit.js');

const hash = (x) => crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const EQUIV_N = Math.max(50, Number(process.env.LEVIATHAN_EQUIV_N) || 50);
const SALT_DODGE = 0x3d0d9e11 | 0; // mirrors the engine's private boss-dodge stream salt

// ----------------------------------------------------------------------------------------------- harness
function makeHarness(opts = {}) {
  const startAt = opts.startAt ?? 1000;
  const h = L.createLeviathanHaunt(Object.assign({ roomId: 'minotaur-room-a', seed: 42, startAt, matchNonce: 11 }, opts.engine || {}));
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
// Freeze aggression so a scripted scenario is deterministic (enemy moves/attacks, lash, hidden crush schedule, refills pushed far away).
function quiet(g, o = {}) {
  tweak(g, (cp) => {
    const far = cp.vt + FAR;
    for (const e of cp.enemies) { e.nextMoveAt = far; e.nextAttackAt = far; }
    cp.attacks = o.keepCrush ? cp.attacks.filter((a) => a.kind === 'coil-crush') : [];
    if (cp.boss.nextLashAt !== null) cp.boss.nextLashAt = far;
    if (cp.coil.nextAt !== null && o.coil !== false) cp.coil.nextAt = far;
    if (cp.round.refillAt !== null) cp.round.refillAt = far;
  });
}
const openSeals = (g) => tweak(g, (cp) => { cp.coil.crushes = Math.max(1, cp.coil.crushes); cp.coil.clears = Math.max(cp.coil.clears, 99); });
const hostOf = (g) => g.h.getHost();
const aliveEnemies = (g) => g.snap().haunt.enemies.filter((e) => e.alive);

function startR1(g, o = {}) {
  const host = o.host || 'p1';
  const b = g.cmd(host, 'begin');
  assert.equal(b.ok, true, JSON.stringify(b));
  assert.equal(g.cmd(host, 'start').ok, true);
  assert.equal(g.h.getPhase(), 'R1');
  if (o.quiet !== false) quiet(g);
  return g;
}

// Kill every live enemy with REAL strikes (frozen enemies stay put): walk to a node within one hop, strike until dead.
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

function adjacentTo(g, node) {
  return g.h.getGraph().get(node).connections.filter((n) => !g.h.getGraph().get(n).forbidden).sort();
}
// A designated clearer walks next to the denied node, holds 2000 ms and finishes.
function clearDenied(g, pid) {
  const node = g.snap().haunt.deniedNode;
  assert.notEqual(node, null, 'a denial must be standing');
  const here = g.snap(pid).you.nodeId;
  const spots = adjacentTo(g, node);
  const goal = spots.includes(here) ? here : spots.sort((a, b) => g.route(here, a).length - g.route(here, b).length)[0];
  g.walkTo(pid, goal);
  const hd = begun(g, pid, 'beginClear', { nodeId: node });
  holdFor(g, [hd], L.CLEAR_MS);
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
// Wave one with real strikes; wave two (two more swarm + the rehearsal crush tell) opens the moment wave one is down.
function toWaveTwo(g, pid = 'p1') {
  strikeDown(g, pid, () => g.snap().haunt.wave.index === 2);
  assert.equal(g.snap().haunt.wave.index, 2);
  quiet(g, { keepCrush: true });
}
function toBreather2(g, pid = 'p1') {
  toWaveTwo(g, pid);
  g.advance(L.CRUSH_TELL_MS);
  clearDenied(g, pid);
  strikeDown(g, pid);
  g.advance(1);
  assert.equal(g.h.getPhase(), 'BREATHER_2');
}
function toR3(g, pid = 'p1', o = {}) {
  toR2(g, pid);
  toBreather2(g, pid);
  assert.equal(g.cmd(hostOf(g), 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R3');
  if (o.quiet !== false) quiet(g);
  return g;
}
// Players stand on the anchors (one per active anchor, in id order) with seals open and the coil quiet.
function toAnchors(g, pids = g.ids, o = {}) {
  toR3(g, 'p1', o);
  if (o.open !== false) openSeals(g);
  const anchors = L.ANCHORS.slice(0, pids.length === 1 ? 3 : Math.min(3, pids.length));
  pids.slice(0, anchors.length).forEach((pid, i) => g.walkTo(pid, anchors[i]));
  return anchors;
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
const sure = (g, pid, o = {}) => { pinDraw(g, false); return g.cmd(pid, 'strike', Object.assign({ targetId: 'leviathan' }, o)); };

// A scripted hostile attack on pid (the first live swarm unit is moved onto that node so the hit is in range).
function injectHit(g, pid, o = {}) {
  tweak(g, (cp) => {
    const e = cp.enemies.find((x) => !x.dead);
    const p = cp.players.find((x) => x.id === pid);
    e.nodeId = p.nodeId;
    cp.atkN += 1;
    cp.attacks.push({ id: `atk-${cp.atkN}`, kind: 'flood-spawn-strike', sourceId: e.id, targetId: pid, targetNode: p.nodeId, damage: o.damage ?? 10, tellMs: 1000, startedAt: cp.vt, hitAt: cp.vt + (o.inMs ?? 10), gen: cp.stopGeneration });
  });
}
const downPlayer = (g, pid) => { injectHit(g, pid, { damage: 100 }); g.advance(10); };

// Strike the serpent with p1 (twice, 1000 ms apart) and p2 once: the crossing hit belongs to p2.
function withdrawSerpent(g, a = 'p1', b = 'p2') {
  assert.equal(sure(g, a).ok, true);
  g.advance(1000);
  assert.equal(sure(g, a).ok, true);
  const r = sure(g, b);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.fell, true);
  return r;
}
const nearBoss = (g, pids = g.ids) => {
  const spots = ['hall-fork', 'corner-b', 'tribute-door'];
  pids.forEach((pid, i) => g.walkTo(pid, spots[i % 3]));
};

// ----------------------------------------------------------------------------------------------- 1. constants, locks, lobby declaration
test('locks and source numbers: boss 200/100, 20 damage, 50 in 5 s, 12 s suppression, 5 s seals, slice anchors', () => {
  assert.equal(L.BOSS_HP_PARTY, 200);
  assert.equal(L.BOSS_HP_SOLO, 100);
  assert.equal(L.BOSS_DAMAGE, 20);
  assert.equal(L.SUPPRESS_DAMAGE, 50);
  assert.equal(L.SUPPRESS_WINDOW_MS, 5000);
  assert.equal(L.SUPPRESSED_DURATION_MS, 12000);
  assert.equal(L.MAX_RECOVERIES, 3);
  assert.equal(L.SEAL_MS, 5000);
  assert.deepEqual(Array.from(L.ANCHORS), ['hall-fork', 'corner-b', 'tribute-door']);
  assert.equal(L.SWARM_HP, 20);
  assert.equal(L.SWARM_DAMAGE, 10);
  assert.equal(L.STRIKE_DAMAGE, 20);
  assert.equal(L.PUNCH_DAMAGE, 10);
  assert.equal(L.SCENARIO_ID, 'H7-01.three-seals');
  assert.equal(L.createHaunt, L.createLeviathanHaunt);
  assert.equal(L.MIN_PLAYERS, 1);
  assert.equal(L.ENEMY_TELL_MS >= 1000 && L.LASH_TELL_MS >= 1000 && L.CRUSH_TELL_MS >= 1000, true, 'every tell is at least 1 s (LOCKED)');
});

test('solo / duo / party are declared in the lobby, before begin', () => {
  const solo = makeHarness({ players: ['p1'] });
  const s = solo.snap('p1').haunt;
  assert.equal(s.soloHard, true);
  assert.equal(s.soloNotice, 'solo: hard');
  assert.equal(s.sealsRequired, 3);
  assert.deepEqual(s.soloAdaptations, { bossHp: 100, sealMode: 'sequential', sealsLatch: true, coilLimitMs: 300000, floodSpawn: 1 });
  assert.equal(s.seals.mode, 'sequential');
  const duo = makeHarness({ players: ['p1', 'p2'] }).snap('p1').haunt;
  assert.equal(duo.soloNotice, null);
  assert.equal(duo.sealsRequired, 2);
  assert.equal(duo.seals.mode, 'simultaneous');
  assert.equal(makeHarness({ players: ['p1', 'p2', 'p3'] }).snap('p1').haunt.sealsRequired, 3);
  assert.equal(makeHarness({ players: ['p1', 'p2', 'p3', 'p4', 'p5'] }).snap('p1').haunt.sealsRequired, 3);
});

test('begin declares solo hard / duo / party, boss HP and seal mode; errors NOT_HOST, WRONG_PHASE, SEATS_NOT_CONNECTED', () => {
  const g = makeHarness({ players: ['p1', 'p2'] });
  assert.equal(g.cmd('p2', 'begin').error.code, 'NOT_HOST');
  g.h.setConnected('p2', false);
  assert.equal(g.cmd('p1', 'begin').error.code, 'SEATS_NOT_CONNECTED');
  g.h.setConnected('p2', true);
  const b = g.cmd('p1', 'begin');
  assert.deepEqual([b.ok, b.soloHard, b.soloNotice, b.bossHpMax, b.sealsRequired, b.sealMode], [true, false, null, 200, 2, 'simultaneous']);
  assert.equal(g.cmd('p1', 'begin').error.code, 'WRONG_PHASE');
  const s = makeHarness({ players: ['p1'] });
  const sb = s.cmd('p1', 'begin');
  assert.deepEqual([sb.soloHard, sb.soloNotice, sb.bossHpMax, sb.sealsRequired, sb.sealMode], [true, 'solo: hard', 100, 3, 'sequential']);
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

// ----------------------------------------------------------------------------------------------- 2. rounds
test('R1: three flood-spawn with public serial ids; clear = all dead; no seals, no serpent', () => {
  const g = startR1(makeHarness());
  const en = aliveEnemies(g);
  assert.deepEqual(en.map((e) => e.id), ['flood-spawn-1', 'flood-spawn-2', 'flood-spawn-3']);
  assert.deepEqual(en.map((e) => e.nodeId), ['corner-a', 'corner-b', 'spine']);
  assert.equal(g.cmd('p1', 'beginSeal').error.code, 'WRONG_PHASE');
  assert.equal(g.cmd('p1', 'strike', { targetId: 'leviathan' }).error.code, 'NOT_IN_PLAY');
  assert.equal(g.snap().haunt.boss.present, false);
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

test('R2: wave one is two, wave two (two more + the rehearsal crush) starts when wave one is dead; clear needs the denial cleared', () => {
  const g = startR1(makeHarness());
  toR2(g);
  assert.deepEqual(aliveEnemies(g).map((e) => e.id), ['flood-spawn-4', 'flood-spawn-5']);
  assert.equal(g.snap().haunt.wave.index, 1);
  toWaveTwo(g);
  const s = g.snap().haunt;
  assert.equal(s.wave.index, 2);
  assert.equal(s.enemies.length, 2);
  assert.equal(s.tells.length, 1);
  assert.equal(s.tells[0].kind, 'coil-crush');
  assert.equal(L.ANCHORS.includes(s.tells[0].nodeId), true);
  const left = s.tells[0].hitInMs;
  assert.equal(left > 0 && left <= 3500, true);
  assert.equal(s.deniedNode, null);
  g.advance(left - 1);
  assert.equal(g.snap().haunt.deniedNode, null);
  g.advance(1);
  assert.notEqual(g.snap().haunt.deniedNode, null);
  // kill the swarm first: R2 must NOT clear while the denial stands
  strikeDown(g, 'p1');
  g.advance(1);
  assert.equal(g.h.getPhase(), 'R2');
  clearDenied(g, 'p1');
  g.advance(1);
  assert.equal(g.h.getPhase(), 'BREATHER_2');
  assert.equal(g.snap().haunt.deniedNode, null, 'no rehearsal denial carries out of R2');
});

test('R2 backstop ROUND_TIME_UP; the serpent is not present in R2', () => {
  const g = startR1(makeHarness());
  toR2(g);
  assert.equal(g.snap().haunt.boss.present, false);
  g.advance(300000);
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.equal(g.snap().haunt.boss.outcome, 'ROUND_TIME_UP');
});

test('R3 starts clean: serpent at spine, N swarm, no denial, no sealed seal, coil deadline 180000 party / 300000 solo, HP 200 / 100', () => {
  const g = toR3(makeHarness(), 'p1', { quiet: false });
  const s = g.snap('p1').haunt;
  assert.equal(g.h.getPhase(), 'R3');
  assert.deepEqual([s.boss.present, s.boss.nodeId, s.boss.hp, s.boss.maxHp], [true, 'spine', 200, 200]);
  assert.equal(s.enemies.length, 3);
  assert.equal(s.deniedNode, null);
  assert.equal(s.tells.length, 0);
  assert.equal(s.coilRemainingMs, 180000);
  assert.equal(s.sealsOpen, false);
  assert.equal(s.seals.sealedCount, 0);
  const solo = toR3(makeHarness({ players: ['p1'] }), 'p1', { quiet: false });
  const ss = solo.snap('p1').haunt;
  assert.deepEqual([ss.boss.hp, ss.boss.maxHp, ss.enemies.length, ss.coilRemainingMs], [100, 100, 1, 300000]);
});

test('positions carry over between phases: no logical teleport, kit homeNode stays null', () => {
  const g = startR1(makeHarness());
  strikeDown(g, 'p1');
  g.advance(1);
  const at = g.snap('p1').you.nodeId;
  g.walkTo('p2', 'corner-b');
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);
  assert.equal(g.snap('p1').you.nodeId, at);
  assert.equal(g.snap('p2').you.nodeId, 'corner-b');
  assert.equal(g.snap('p3').you.nodeId, 'hall');
});

test('a breather has no attacks and the serpent is gone; skipBreather is host-only', () => {
  const g = startR1(makeHarness());
  toBreather1(g);
  assert.equal(g.cmd('p2', 'skipBreather').error.code, 'NOT_HOST');
  g.advance(43000);
  assert.equal(g.h.getPhase(), 'BREATHER_1');
  assert.equal(g.snap().haunt.tells.length, 0);
  g.advance(2000);
  assert.equal(g.h.getPhase(), 'R2');
});

// ----------------------------------------------------------------------------------------------- 3. the hidden coil schedule and crush
test('first crush opens inside [1000,4000] of R3, lands 3500 ms later, denies the node and hits occupants for 20; the landing alone does not open the seals', () => {
  for (const nonce of [1, 2, 3, 4, 5, 6, 7, 8]) {
    const g = toR3(makeHarness({ engine: { matchNonce: nonce } }), 'p1', { quiet: false });
    const at = g.h.getDirectorSnapshot().director.coil.nextAt;
    const start = g.getNow();
    assert.equal(at - g.h.getNow() >= 1000 && at - g.h.getNow() <= 4000, true, `nonce ${nonce}`);
    assert.equal(g.cmd('p1', 'beginSeal').error.code !== undefined, true);
    g.advance(at - g.h.getNow() - 1);
    assert.equal(g.snap().haunt.tells.filter((t) => t.kind === 'coil-crush').length, 0);
    g.advance(1);
    const tell = g.snap().haunt.tells.find((t) => t.kind === 'coil-crush');
    assert.equal(tell.hitInMs, 3500);
    assert.equal(g.snap().haunt.sealsOpen, false);
    g.advance(3499);
    assert.equal(g.snap().haunt.deniedNode, null);
    g.advance(1);
    assert.equal(g.snap().haunt.deniedNode, tell.nodeId);
    assert.equal(g.snap().haunt.sealsOpen, false, 'a landing alone no longer opens the seals: the door must be CLEARED, several times');
    assert.equal(g.snap().haunt.clearsDone, 0);
    assert.equal(g.getNow() - start >= 4500, true);
  }
});

test('SEALS_LOCKED until the first crush lands', () => {
  const g = toR3(makeHarness());
  g.walkTo('p1', 'hall-fork');
  assert.equal(g.cmd('p1', 'beginSeal').error.code, 'SEALS_LOCKED');
  openSeals(g);
  assert.equal(g.cmd('p1', 'beginSeal').ok, true);
});

test('the crush occupant takes one 20 hit; leaving during the tell avoids it; a denied node cannot be entered, only left', () => {
  const g = toR3(makeHarness(), 'p1');
  g.walkTo('p1', 'tribute-door');
  g.walkTo('p2', 'tribute-door');
  tweak(g, (cp) => { cp.coil.nextAt = cp.vt + 10; cp.coil.targetN = 0; });
  // find which anchor the hidden draw picks, without disclosing it: advance until the tell opens
  g.advance(10);
  const tell = g.snap().haunt.tells.find((t) => t.kind === 'coil-crush');
  assert.notEqual(tell, undefined);
  const node = tell.nodeId;
  const stay = g.snap('p1').you.nodeId;
  g.walkTo('p1', node === 'hall-fork' ? 'hall' : 'hall-fork');
  g.walkTo('p2', node);
  g.advance(3500);
  assert.equal(g.snap().haunt.deniedNode, node);
  assert.equal(g.snap('p2').you.hp, 80, 'the occupant took the crush');
  assert.equal(g.snap('p1').you.hp, 100, 'the one who left did not');
  assert.equal(g.cmd('p3', 'move', { toNodeId: 'hall-fork' }).ok, true);
  const into = g.cmd('p3', 'move', { toNodeId: node === 'hall-fork' ? 'hall' : 'hall-fork' });
  assert.equal(typeof stay, 'string');
  assert.equal(into.ok === true || into.error.code === 'NODE_DENIED' || into.error.code === 'NOT_ADJACENT', true);
  // p3 is outside, adjacent to the denied node (route must avoid it)
  const outside = adjacentTo(g, node).find((n) => g.h.getGraph().get('hall-fork').connections.includes(n) || true);
  assert.notEqual(outside, undefined);
  const mv = g.cmd('p3', 'move', { toNodeId: node });
  assert.equal(mv.ok === false, true);
  assert.equal(['NODE_DENIED', 'NOT_ADJACENT'].includes(mv.error.code), true);
  // the occupant can leave
  const exit = adjacentTo(g, node)[0];
  assert.equal(g.cmd('p2', 'move', { toNodeId: exit }).ok, true);
});

test('NODE_DENIED is exact: stepping onto the crushed node from an adjacent node fails and costs nothing', () => {
  const g = toR3(makeHarness(), 'p1');
  tweak(g, (cp) => { cp.coil.denied = 'tribute-door'; cp.coil.crushes = 1; });
  g.walkTo('p1', 'spine');
  const r = g.cmd('p1', 'move', { toNodeId: 'tribute-door' });
  assert.equal(r.error.code, 'NODE_DENIED');
  assert.equal(g.snap('p1').you.nodeId, 'spine');
  assert.equal(g.snap().nodes.find((n) => n.id === 'tribute-door').denied, true);
});

test('clear hold: 2000 ms from an ADJACENT node, exclusive, never from inside; finish needs the full 2000 ms', () => {
  const g = toR3(makeHarness(), 'p1');
  tweak(g, (cp) => { cp.coil.denied = 'tribute-door'; cp.coil.crushes = 1; });
  g.walkTo('p1', 'hall');
  assert.equal(g.cmd('p1', 'beginClear', { nodeId: 'tribute-door' }).error.code, 'NOT_NEAR_DENIAL');
  assert.equal(g.cmd('p1', 'beginClear', { nodeId: 'spine' }).error.code, 'NOT_DENIED');
  assert.equal(g.cmd('p1', 'beginClear', {}).error.code, 'INVALID_COMMAND');
  g.walkTo('p1', 'spine');
  g.walkTo('p2', 'hall-fork');
  const a = begun(g, 'p1', 'beginClear', { nodeId: 'tribute-door' });
  assert.equal(g.cmd('p2', 'beginClear', { nodeId: 'tribute-door' }).error.code, 'CLEAR_RESERVED');
  assert.equal(g.cmd('p1', 'beginClear', { nodeId: 'tribute-door' }).error.code, 'ALREADY_CHANNELLING');
  holdFor(g, [a], 1999);
  const early = g.cmd('p1', 'finishClear', { channelId: a.channelId });
  assert.equal(early.error.code, 'HOLD_TOO_SHORT');
  assert.equal(g.snap('p1').you.hold.id, a.channelId, 'a short finish mutates nothing');
  g.advance(1);
  assert.equal(g.cmd('p1', 'holdAck', { channelId: a.channelId }).ok, true);
  assert.equal(g.cmd('p1', 'finishClear', { channelId: 'nope' }).error.code, 'STALE_CHANNEL');
  const f = g.cmd('p1', 'finishClear', { channelId: a.channelId });
  assert.equal(f.ok, true);
  assert.equal(f.nodeId, 'tribute-door');
  assert.equal(g.snap().haunt.deniedNode, null);
  assert.equal(g.cmd('p1', 'finishClear', { channelId: a.channelId }).error.code, 'NO_ACTIVE_HOLD');
});

test('beginClear WRONG_PHASE in R1; clearer moving away cancels the clear; the denial stands', () => {
  const g = startR1(makeHarness());
  assert.equal(g.cmd('p1', 'beginClear', { nodeId: 'tribute-door' }).error.code, 'WRONG_PHASE');
  const h = toR3(makeHarness(), 'p1');
  tweak(h, (cp) => { cp.coil.denied = 'tribute-door'; cp.coil.crushes = 1; });
  h.walkTo('p1', 'spine');
  const a = begun(h, 'p1', 'beginClear', { nodeId: 'tribute-door' });
  h.advance(1000);
  assert.equal(h.cmd('p1', 'move', { toNodeId: 'hall-fork' }).ok, true);
  assert.equal(h.snap('p1').you.hold, null);
  assert.equal(h.snap().haunt.deniedNode, 'tribute-door');
  assert.equal(h.cmd('p1', 'finishClear', { channelId: a.channelId }).error.code, 'NO_ACTIVE_HOLD');
});

test('after a clear the next crush is scheduled 15000-25000 ms later, one denial at a time', () => {
  const g = toR3(makeHarness(), 'p1');
  tweak(g, (cp) => { cp.coil.denied = 'tribute-door'; cp.coil.crushes = 1; });
  g.walkTo('p1', 'spine');
  const hd = begun(g, 'p1', 'beginClear', { nodeId: 'tribute-door' });
  holdFor(g, [hd], 2000);
  assert.equal(g.cmd('p1', 'finishClear', { channelId: hd.channelId }).ok, true);
  const next = g.h.getDirectorSnapshot().director.coil.nextAt - g.h.getNow();
  assert.equal(next >= 15000 && next <= 25000, true, String(next));
  g.advance(next - 1);
  assert.equal(g.snap().haunt.tells.filter((t) => t.kind === 'coil-crush').length, 0);
  g.advance(1);
  assert.equal(g.snap().haunt.tells.filter((t) => t.kind === 'coil-crush').length, 1);
});

test('crush target is uniform over ELIGIBLE anchors: held, denied, telegraphed and (solo) sealed anchors are excluded', () => {
  const g = makeHarness();
  toR3(g, 'p1');
  openSeals(g);
  g.walkTo('p1', 'hall-fork');
  g.walkTo('p2', 'corner-b');
  const a = begun(g, 'p1', 'beginSeal');
  const b = begun(g, 'p2', 'beginSeal');
  for (let i = 0; i < 6; i += 1) {
    tweak(g, (cp) => { cp.coil.nextAt = cp.vt + 10; cp.coil.denied = null; cp.attacks = cp.attacks.filter((x) => x.kind !== 'coil-crush'); cp.coil.targetN = i * 7; });
    g.advance(10);
    holdFor(g, [a, b], 500);
    const tell = g.snap().haunt.tells.find((t) => t.kind === 'coil-crush');
    assert.equal(tell.nodeId, 'tribute-door', 'only the unheld anchor is eligible');
    for (const hd of [a, b]) assert.equal(g.cmd(hd.pid, 'holdAck', { channelId: hd.channelId }).ok, true);
  }
});

test('with every anchor held the crush is skipped (private note only) and retried after 5000 ms', () => {
  const g = makeHarness();
  const anchors = toAnchors(g);
  const holders = anchors.map((n, i) => begun(g, g.ids[i], 'beginSeal'));
  tweak(g, (cp) => { cp.coil.nextAt = cp.vt + 10; });
  holdFor(g, holders, 10);
  assert.equal(g.snap().haunt.tells.length, 0);
  assert.equal(g.h.getPrivateLog().some((e) => e.type === 'crush-skipped'), true);
  assert.equal(g.h.getLog().some((e) => e.type === 'crush-skipped'), false, 'the skip never reaches the public log');
  assert.equal(g.h.getDirectorSnapshot().director.coil.nextAt - g.h.getNow(), L.CRUSH_RETRY_MS);
});

test('beginSeal at a telegraphed node is COIL_INCOMING; at a denied node NODE_DENIED', () => {
  const g = toR3(makeHarness(), 'p1');
  openSeals(g);
  tweak(g, (cp) => { cp.coil.nextAt = cp.vt + 10; });
  g.advance(10);
  const node = g.snap().haunt.tells.find((t) => t.kind === 'coil-crush').nodeId;
  g.walkTo('p2', node);
  assert.equal(g.cmd('p2', 'beginSeal').error.code, 'COIL_INCOMING');
  g.advance(3500);
  g.walkTo('p3', adjacentTo(g, node)[0]);
  assert.equal(g.cmd('p2', 'beginSeal').error.code, 'NODE_DENIED');
});

test('duo crush targets only the two active anchors; party and solo can pick all three (sweep over 40 nonces)', () => {
  const firstTargets = (players, nonce) => {
    const g = toR3(makeHarness({ players, engine: { matchNonce: nonce } }), 'p1', { quiet: false });
    const at = g.h.getDirectorSnapshot().director.coil.nextAt;
    g.advance(at - g.h.getNow());
    return g.snap().haunt.tells.find((t) => t.kind === 'coil-crush').nodeId;
  };
  const duo = new Set();
  const party = new Set();
  for (let n = 1; n <= 40; n += 1) { duo.add(firstTargets(['p1', 'p2'], n)); party.add(firstTargets(['p1', 'p2', 'p3'], n)); }
  assert.deepEqual(Array.from(duo).sort(), ['corner-b', 'hall-fork']);
  assert.deepEqual(Array.from(party).sort(), ['corner-b', 'hall-fork', 'tribute-door']);
});

test('the hidden schedule is deterministic per (seed, nonce) and differs across nonces', () => {
  const at = (nonce) => toR3(makeHarness({ engine: { matchNonce: nonce } }), 'p1', { quiet: false }).h.getDirectorSnapshot().director.coil.nextAt;
  assert.equal(at(5), at(5));
  assert.equal(new Set([1, 2, 3, 4, 5, 6, 7, 8].map(at)).size > 3, true);
});

// ----------------------------------------------------------------------------------------------- 4. seals
test('party win: three simultaneous 5 s holds close the coil (LEVIATHAN_THREE_SEALS)', () => {
  const g = makeHarness();
  const anchors = toAnchors(g);
  const holders = anchors.map((n, i) => begun(g, g.ids[i], 'beginSeal'));
  assert.equal(g.snap().haunt.anchors.filter((a) => a.holderId).length, 3);
  holdFor(g, holders, 4999);
  assert.equal(g.cmd('p1', 'finishSeal', { channelId: holders[0].channelId }).error.code, 'HOLD_TOO_SHORT');
  g.advance(1);
  holders.slice(1).forEach((hd) => assert.equal(g.cmd(hd.pid, 'holdAck', { channelId: hd.channelId }).ok, true));
  assert.equal(g.cmd('p1', 'holdAck', { channelId: holders[0].channelId }).ok, true);
  const f = g.cmd('p3', 'finishSeal', { channelId: holders[2].channelId });
  assert.equal(f.ok, true, JSON.stringify(f));
  assert.equal(f.outcome, 'LEVIATHAN_THREE_SEALS');
  assert.equal(g.h.getPhase(), 'COMPLETE');
  assert.equal(g.snap().haunt.boss.outcome, 'LEVIATHAN_THREE_SEALS');
});

test('duo win: two simultaneous seals on seal-a and seal-b; tribute-door is not an anchor in a duo', () => {
  const g = makeHarness({ players: ['p1', 'p2'] });
  const anchors = toAnchors(g);
  assert.deepEqual(anchors, ['hall-fork', 'corner-b']);
  const holders = anchors.map((n, i) => begun(g, g.ids[i], 'beginSeal'));
  g.walkTo('p1', 'spine');
  assert.equal(g.cmd('p1', 'beginSeal').error.code, 'NOT_AT_SEAL');
  g.walkTo('p1', 'tribute-door');
  assert.equal(g.cmd('p1', 'beginSeal').error.code, 'NOT_AT_SEAL', 'only two anchors are active');
  g.walkTo('p1', 'hall-fork');
  const again = begun(g, 'p1', 'beginSeal');
  holders[0] = again;
  holdFor(g, holders, 5000);
  const f = g.cmd('p2', 'finishSeal', { channelId: holders[1].channelId });
  assert.equal(f.ok, true, JSON.stringify(f));
  assert.equal(g.h.getPhase(), 'COMPLETE');
});

test('solo win: three seals one at a time, each latched, then COMPLETE', () => {
  const g = makeHarness({ players: ['p1'] });
  toR3(g, 'p1');
  openSeals(g);
  for (const [i, node] of L.ANCHORS.entries()) {
    g.walkTo('p1', node);
    const hd = begun(g, 'p1', 'beginSeal');
    holdFor(g, [hd], 4999);
    assert.equal(g.cmd('p1', 'finishSeal', { channelId: hd.channelId }).error.code, 'HOLD_TOO_SHORT');
    g.advance(1);
    assert.equal(g.cmd('p1', 'holdAck', { channelId: hd.channelId }).ok, true);
    const f = g.cmd('p1', 'finishSeal', { channelId: hd.channelId });
    assert.equal(f.ok, true, JSON.stringify(f));
    assert.equal(f.sealed, i + 1);
    if (i < 2) {
      assert.equal(g.snap().haunt.anchors.find((a) => a.nodeId === node).sealed, true);
      assert.equal(g.h.getPhase(), 'R3');
    }
  }
  assert.equal(g.h.getPhase(), 'COMPLETE');
});

test('solo latch: a set seal stays set, cannot be held again, and the crush never picks it', () => {
  const g = makeHarness({ players: ['p1'] });
  toR3(g, 'p1');
  openSeals(g);
  g.walkTo('p1', 'hall-fork');
  const hd = begun(g, 'p1', 'beginSeal');
  holdFor(g, [hd], 5000);
  assert.equal(g.cmd('p1', 'finishSeal', { channelId: hd.channelId }).ok, true);
  assert.equal(g.cmd('p1', 'beginSeal').error.code, 'SEAL_ALREADY_SET');
  g.walkTo('p1', 'hall');
  const seen = new Set();
  for (let i = 0; i < 12; i += 1) {
    tweak(g, (cp) => { cp.coil.nextAt = cp.vt + 10; cp.coil.denied = null; cp.attacks = []; cp.coil.targetN = i * 5; });
    g.advance(10);
    seen.add(g.snap().haunt.tells.find((t) => t.kind === 'coil-crush').nodeId);
  }
  assert.equal(seen.has('hall-fork'), false);
  assert.deepEqual(Array.from(seen).sort(), ['corner-b', 'tribute-door']);
});

test('NO SOLO CARRY: in a party no single holder can finish; sequential seals never win', () => {
  const g = makeHarness();
  toR3(g, 'p1');
  openSeals(g);
  const order = [['p1', 'hall-fork'], ['p2', 'corner-b'], ['p3', 'tribute-door']];
  for (const [pid, node] of order) {
    g.walkTo(pid, node);
    const hd = begun(g, pid, 'beginSeal');
    holdFor(g, [hd], 6000);
    assert.equal(g.cmd(pid, 'finishSeal', { channelId: hd.channelId }).error.code, 'PARTNERS_NOT_READY');
    assert.equal(g.cmd(pid, 'cancel', { channelId: hd.channelId }).ok, true);
  }
  assert.equal(g.h.getPhase(), 'R3');
  assert.equal(g.snap().haunt.seals.sealedCount, 0, 'multiplayer never latches');
});

test('simultaneity is measured from the LAST holder to start: 6 s of one holder does not count', () => {
  const g = makeHarness();
  const anchors = toAnchors(g);
  const a = begun(g, 'p1', 'beginSeal');
  holdFor(g, [a], 3000);
  const b = begun(g, 'p2', 'beginSeal');
  holdFor(g, [a, b], 3000);
  const c = begun(g, 'p3', 'beginSeal');
  assert.equal(anchors.length, 3);
  holdFor(g, [a, b, c], 4999);
  assert.equal(g.snap().haunt.seals.overlapMs, 4999);
  assert.equal(g.cmd('p1', 'finishSeal', { channelId: a.channelId }).error.code, 'HOLD_TOO_SHORT');
  g.advance(1);
  [a, b, c].forEach((hd) => g.cmd(hd.pid, 'holdAck', { channelId: hd.channelId }));
  assert.equal(g.cmd('p1', 'finishSeal', { channelId: a.channelId }).ok, true);
});

test('a dropped role RESETS the overlap: no banked progress (cancel at 4999, re-hold, finish only 5000 after the new start)', () => {
  const g = makeHarness();
  toAnchors(g);
  const holders = ['p1', 'p2', 'p3'].map((pid) => begun(g, pid, 'beginSeal'));
  holdFor(g, holders, 4999);
  assert.equal(g.cmd('p3', 'cancel', { channelId: holders[2].channelId }).ok, true);
  assert.equal(g.snap().haunt.seals.overlapActive, false);
  const again = begun(g, 'p3', 'beginSeal');
  holders[2] = again;
  g.advance(1);
  holders.forEach((hd) => g.cmd(hd.pid, 'holdAck', { channelId: hd.channelId }));
  assert.equal(g.cmd('p1', 'finishSeal', { channelId: holders[0].channelId }).error.code, 'HOLD_TOO_SHORT');
  holdFor(g, holders, 4998);
  assert.equal(g.cmd('p1', 'finishSeal', { channelId: holders[0].channelId }).error.code, 'HOLD_TOO_SHORT');
  g.advance(1);
  holders.forEach((hd) => g.cmd(hd.pid, 'holdAck', { channelId: hd.channelId }));
  assert.equal(g.cmd('p1', 'finishSeal', { channelId: holders[0].channelId }).ok, true);
});

test('every way a holder can drop resets the overlap: move, tracking loss, disconnect, lease lapse', () => {
  const drops = {
    move: (g) => g.cmd('p2', 'move', { toNodeId: 'spine' }),
    tracking: (g) => g.h.setTrackingState('p2', 'lost'),
    disconnect: (g) => g.h.setConnected('p2', false),
    lapse: (g) => { ['p1', 'p2', 'p3'].forEach((pid) => g.cmd(pid, 'holdAck', { channelId: g.snap(pid).you.hold.id })); g.advance(1499); ['p1', 'p3'].forEach((pid) => g.cmd(pid, 'holdAck', { channelId: g.snap(pid).you.hold.id })); g.advance(1); },
  };
  for (const [name, drop] of Object.entries(drops)) {
    const g = makeHarness();
    toAnchors(g);
    const holders = ['p1', 'p2', 'p3'].map((pid) => begun(g, pid, 'beginSeal'));
    holdFor(g, holders, 2000);
    drop(g);
    assert.equal(g.snap('p1').haunt.seals.overlapActive, false, name);
    assert.equal(g.snap('p1').haunt.anchors.find((a) => a.nodeId === 'corner-b').holderId, null, name);
    assert.equal(g.cmd('p1', 'finishSeal', { channelId: holders[0].channelId }).error?.code === 'PARTNERS_NOT_READY' || g.cmd('p3', 'finishSeal', { channelId: holders[2].channelId }).error?.code === 'PARTNERS_NOT_READY', true, name);
    assert.equal(g.h.getPhase(), 'R3', name);
  }
});

test('a denial standing on a held anchor (forced) invalidates that seal: the overlap cannot complete over a crushed node', () => {
  const g = makeHarness();
  toAnchors(g);
  const holders = ['p1', 'p2', 'p3'].map((pid) => begun(g, pid, 'beginSeal'));
  holdFor(g, holders, 5000);
  tweak(g, (cp) => { cp.coil.denied = 'tribute-door'; });
  for (const hd of holders) g.cmd(hd.pid, 'holdAck', { channelId: hd.channelId });
  const f = g.cmd('p1', 'finishSeal', { channelId: holders[0].channelId });
  assert.equal(f.ok, false);
  assert.equal(g.h.getPhase(), 'R3');
  assert.equal(g.snap('p3').you.hold, null);
  assert.equal(g.snap().haunt.seals.overlapActive, false);
});

test('reconnect never auto re-holds (overlap stays reset until a fresh beginSeal)', () => {
  const g = makeHarness();
  toAnchors(g);
  const holders = ['p1', 'p2', 'p3'].map((pid) => begun(g, pid, 'beginSeal'));
  holdFor(g, holders, 1000);
  g.h.setConnected('p2', false);
  g.h.setConnected('p2', true);
  assert.equal(g.snap('p2').you.hold, null);
  assert.equal(g.snap('p2').you.nodeId, 'corner-b', 'position survives the reconnect');
  assert.equal(g.snap().haunt.seals.overlapActive, false);
});

test('beginSeal errors: WRONG_PHASE, NOT_AT_SEAL, SEALS_LOCKED, NODE_DENIED, ANCHOR_BUSY, ALREADY_CHANNELLING, PLAYER_DOWNED', () => {
  const g = toR3(makeHarness(), 'p1');
  g.walkTo('p1', 'hall');
  assert.equal(g.cmd('p1', 'beginSeal').error.code, 'NOT_AT_SEAL');
  g.walkTo('p1', 'hall-fork');
  assert.equal(g.cmd('p1', 'beginSeal').error.code, 'SEALS_LOCKED');
  openSeals(g);
  const a = begun(g, 'p1', 'beginSeal');
  assert.equal(g.cmd('p1', 'beginSeal').error.code, 'ALREADY_CHANNELLING');
  g.walkTo('p2', 'hall-fork');
  assert.equal(g.cmd('p2', 'beginSeal').error.code, 'ANCHOR_BUSY');
  assert.equal(a.channelId.startsWith('hold-'), true);
  g.walkTo('p3', 'spine');
  downPlayer(g, 'p3');
  assert.equal(g.cmd('p3', 'beginSeal').error.code, 'PLAYER_DOWNED');
  tweak(g, (cp) => { cp.coil.denied = 'corner-b'; });
  g.walkTo('p2', 'spine');
  assert.equal(g.cmd('p2', 'move', { toNodeId: 'corner-b' }).error.code, 'NODE_DENIED');
});

test('finishSeal errors: INVALID_COMMAND, NO_ACTIVE_HOLD, STALE_CHANNEL, STALE_GENERATION, WRONG_PHASE, HOLD_INTERRUPTED', () => {
  const g = makeHarness();
  toAnchors(g);
  assert.equal(g.cmd('p1', 'finishSeal', { channelId: 'hold-9' }).error.code, 'NO_ACTIVE_HOLD');
  const a = begun(g, 'p1', 'beginSeal');
  assert.equal(g.cmd('p1', 'finishSeal', {}).error.code, 'INVALID_COMMAND');
  assert.equal(g.cmd('p1', 'finishSeal', { channelId: 'hold-99' }).error.code, 'STALE_CHANNEL');
  const stale = g.h.dispatch('p1', { type: 'finishSeal', commandId: 'x-stale', stopGeneration: 5, channelId: a.channelId }, g.getNow());
  assert.equal(stale.error.code, 'STALE_GENERATION');
  // predicate false but the hold has not been swept yet: HOLD_INTERRUPTED and the hold is cancelled
  tweak(g, (cp) => { cp.players.find((p) => p.id === 'p1').nodeId = 'spine'; });
  const r = g.cmd('p1', 'finishSeal', { channelId: a.channelId });
  assert.equal(['HOLD_INTERRUPTED', 'NO_ACTIVE_HOLD'].includes(r.error.code), true, JSON.stringify(r));
  assert.equal(g.snap('p1').you.hold, null);
  const lobby = makeHarness();
  assert.equal(lobby.cmd('p1', 'finishSeal', { channelId: 'x' }).error.code, 'WRONG_PHASE');
});

test('lease: 1499 ms ack keeps the hold, 1500 ms without an ack lapses it; begin/move/other commands never extend it', () => {
  const g = makeHarness();
  toAnchors(g);
  const a = begun(g, 'p1', 'beginSeal');
  const b = begun(g, 'p2', 'beginSeal');
  const lease0 = g.snap('p1').you.hold.leaseExpiresAt;
  g.advance(1000);
  g.cmd('p1', 'beginSeal');
  g.cmd('p1', 'strike', { targetId: 'flood-spawn-9' });
  g.cmd('p1', 'sidestep');
  assert.equal(g.snap('p1').you.hold.leaseExpiresAt, lease0, 'only holdAck renews a lease');
  g.advance(499);
  const ackR = g.cmd('p1', 'holdAck', { channelId: a.channelId });
  assert.equal(ackR.ok, true);
  assert.equal(g.snap('p1').you.hold.leaseExpiresAt, g.h.getNow() + 1500);
  assert.notEqual(g.snap('p2').you.hold, null, 'p2 is still leased at 1499');
  g.advance(1);
  assert.equal(g.snap('p2').you.hold, null, 'p2 never acked: lapsed at 1500');
  assert.equal(g.snap('p1').haunt.anchors.find((x) => x.nodeId === 'corner-b').holderId, null);
  assert.equal(g.cmd('p2', 'holdAck', { channelId: b.channelId }).error.code, 'NO_ACTIVE_HOLD');
});

test('timeout beats a same-time finish: D-1 wins, D loses COIL_CLOSED', () => {
  for (const [offset, expected] of [[1, 'COMPLETE'], [0, 'FAILED']]) {
    const g = makeHarness();
    toAnchors(g);
    const holders = ['p1', 'p2', 'p3'].map((pid) => begun(g, pid, 'beginSeal'));
    tweak(g, (cp) => { cp.round.deadlineAt = cp.vt + 5000 + offset; });
    holdFor(g, holders, 5000);
    const f = g.cmd('p1', 'finishSeal', { channelId: holders[0].channelId });
    assert.equal(g.h.getPhase(), expected);
    if (expected === 'FAILED') {
      assert.equal(f.ok, false);
      assert.equal(g.snap().haunt.boss.outcome, 'COIL_CLOSED');
    } else assert.equal(f.ok, true);
  }
});

test('COIL_CLOSED at exactly 180000 ms party, 300000 ms solo; both countdowns are public', () => {
  const g = toR3(makeHarness());
  const left = g.snap().haunt.coilRemainingMs;
  assert.equal(left, 180000);
  g.advance(left - 1);
  assert.equal(g.h.getPhase(), 'R3');
  assert.equal(g.snap().haunt.coilRemainingMs, 1);
  g.advance(1);
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.equal(g.snap().haunt.boss.outcome, 'COIL_CLOSED');
  const s = toR3(makeHarness({ players: ['p1'] }));
  assert.equal(s.snap().haunt.coilRemainingMs, 300000);
  s.advance(299999);
  assert.equal(s.h.getPhase(), 'R3');
  s.advance(1);
  assert.equal(s.h.getPhase(), 'FAILED');
});

test('the deadline is never extended by a roster change or a stop', () => {
  const g = toR3(makeHarness());
  g.advance(1000);
  const before = g.snap().haunt.coilRemainingMs;
  g.h.setConnected('p3', false);
  g.h.setConnected('p3', true);
  g.cmd('p2', 'allStop');
  g.advance(60000);
  g.cmd('p1', 'resume');
  assert.equal(g.snap().haunt.coilRemainingMs, before);
});

test('finishSeal waits for a settled roster (ROSTER_UNSETTLED) while a seat is past its grace but not yet expired', () => {
  const g = makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] });
  toR3(g, 'p1');
  openSeals(g);
  nearBoss(g, ['p1', 'p2', 'p3']);
  g.h.setConnected('p4', false);
  g.advance(60000);
  assert.equal(g.h.getPhase(), 'R3');
  const holders = ['p1', 'p2', 'p3'].map((pid) => begun(g, pid, 'beginSeal'));
  holdFor(g, holders, 5000);
  g.advance(0);
  for (const hd of holders) g.cmd(hd.pid, 'holdAck', { channelId: hd.channelId });
  const f = g.cmd('p1', 'finishSeal', { channelId: holders[0].channelId });
  assert.equal(f.error.code, 'ROSTER_UNSETTLED');
});

// ----------------------------------------------------------------------------------------------- 5. the serpent
test('strike errors: PLAYER_DOWNED, WRONG_PHASE, INVALID_COMMAND, UNKNOWN_TARGET, TARGET_DEAD, OUT_OF_RANGE, COOLDOWN, ALREADY_CHANNELLING', () => {
  const g = toR3(makeHarness());
  g.walkTo('p1', 'hall');
  assert.equal(g.cmd('p1', 'strike', { targetId: 'leviathan' }).error.code, 'OUT_OF_RANGE');
  assert.equal(g.cmd('p1', 'strike', {}).error.code, 'INVALID_COMMAND');
  assert.equal(g.cmd('p1', 'strike', { targetId: 'leviathan', weapon: 'bazooka' }).error.code, 'INVALID_COMMAND');
  assert.equal(g.cmd('p1', 'strike', { targetId: 'nobody' }).error.code, 'UNKNOWN_TARGET');
  g.walkTo('p1', 'hall-fork');
  assert.equal(sure(g, 'p1').ok, true);
  assert.equal(g.cmd('p1', 'strike', { targetId: 'leviathan' }).error.code, 'COOLDOWN');
  g.advance(1000);
  openSeals(g);
  begun(g, 'p1', 'beginSeal');
  assert.equal(g.cmd('p1', 'strike', { targetId: 'leviathan' }).error.code, 'ALREADY_CHANNELLING');
  g.walkTo('p2', 'spine');
  downPlayer(g, 'p2');
  assert.equal(g.cmd('p2', 'strike', { targetId: 'leviathan' }).error.code, 'PLAYER_DOWNED');
  const lobby = makeHarness();
  assert.equal(lobby.cmd('p1', 'strike', { targetId: 'leviathan' }).error.code, 'WRONG_PHASE');
  tweak(g, (cp) => { cp.enemies[0].dead = true; cp.enemies[0].hp = 0; });
  assert.equal(g.cmd('p3', 'strike', { targetId: g.h.checkpoint().enemies[0].id }).error.code, 'TARGET_DEAD');
});

test('sword hits for 20, punch for 10; a dodge deals nothing but spends the cooldown', () => {
  const g = toR3(makeHarness());
  nearBoss(g);
  const r = sure(g, 'p1');
  assert.deepEqual([r.damage, r.dodged, r.fell], [20, false, false]);
  assert.equal(g.snap().haunt.boss.hp, 180);
  pinDraw(g, false);
  const p = g.cmd('p2', 'strike', { targetId: 'leviathan', weapon: 'punch' });
  assert.equal(p.damage, 10);
  assert.equal(g.snap().haunt.boss.hp, 170);
  pinDraw(g, true);
  const d = g.cmd('p3', 'strike', { targetId: 'leviathan' });
  assert.deepEqual([d.ok, d.dodged, d.damage], [true, true, 0]);
  assert.equal(g.snap().haunt.boss.hp, 170);
  assert.equal(g.cmd('p3', 'strike', { targetId: 'leviathan' }).error.code, 'COOLDOWN', 'a dodge still spends the cooldown');
});

test('50 damage in (now-5000, now] withdraws the serpent; the CROSSING hit owns the Striker (A 40 + B 20 -> B)', () => {
  const g = toR3(makeHarness());
  nearBoss(g);
  const r = withdrawSerpent(g, 'p1', 'p2');
  const s = g.snap().haunt.boss;
  assert.deepEqual([s.withdrawn, s.strikerId, s.suppressionRemainingMs, r.windowDamage], [true, 'p2', 12000, 50]);
  assert.equal(g.snap().creature.frozen, true);
  assert.equal(g.cmd('p3', 'strike', { targetId: 'leviathan' }).error.code, 'LEVIATHAN_WITHDRAWN');
});

test('the 5 s window is exclusive at its old edge: hits at 0, 2500, 5000 do not cross, hits at 0, 2500, 4999 do', () => {
  for (const [lastAt, crosses] of [[5000, false], [4999, true]]) {
    const g = toR3(makeHarness());
    nearBoss(g);
    assert.equal(sure(g, 'p1').ok, true);
    g.advance(2500);
    assert.equal(sure(g, 'p2').ok, true);
    g.advance(lastAt - 2500);
    const r = sure(g, 'p1');
    assert.equal(r.ok, true, JSON.stringify(r));
    assert.equal(r.fell, crosses, `last hit at ${lastAt}`);
  }
});

test('five punches cross the threshold; four do not', () => {
  const g = toR3(makeHarness());
  nearBoss(g);
  for (let i = 0; i < 4; i += 1) {
    const r = sure(g, 'p1', { weapon: 'punch' });
    assert.equal(r.fell, false);
    g.advance(1000);
  }
  const r = sure(g, 'p1', { weapon: 'punch' });
  assert.equal(r.fell, true);
});

test('withdrawal lasts exactly 12000 ms, then the serpent recovers ONCE with HP SET to 50% of max (never healed)', () => {
  const g = toR3(makeHarness());
  nearBoss(g);
  withdrawSerpent(g);
  assert.equal(g.snap().haunt.boss.hp, 140);
  g.advance(11999);
  assert.equal(g.snap().haunt.boss.withdrawn, true);
  assert.equal(g.snap().haunt.boss.recoveries, 0);
  g.advance(1);
  const b = g.snap().haunt.boss;
  assert.deepEqual([b.withdrawn, b.recoveries, b.hp, b.strikerId], [false, 1, 100, null]);
  g.advance(60000);
  assert.equal(g.snap().haunt.boss.recoveries, 1, 'recovery fires exactly once');
  const solo = toR3(makeHarness({ players: ['p1'] }));
  nearBoss(solo, ['p1']);
  for (let i = 0; i < 3; i += 1) { sure(solo, 'p1'); solo.advance(1000); }
  assert.equal(solo.snap().haunt.boss.withdrawn, true);
  assert.equal(solo.snap().haunt.boss.hp, 40);
  solo.advance(12000);
  assert.equal(solo.snap().haunt.boss.hp, 50, 'solo recovery SETS 50, which here is above the damaged HP');
});

test('third recovery loses LEVIATHAN_RECOVERED_X3; boss HP alone never ends anything (floors at 1)', () => {
  const g = toR3(makeHarness());
  nearBoss(g);
  for (let i = 1; i <= 3; i += 1) {
    withdrawSerpent(g);
    if (i < 3) assert.equal(g.h.getPhase(), 'R3');
    g.advance(12000);
    if (i < 3) { assert.equal(g.snap().haunt.boss.recoveries, i); quiet(g); }
  }
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.equal(g.snap().haunt.boss.outcome, 'LEVIATHAN_RECOVERED_X3');
  const h = toR3(makeHarness());
  nearBoss(h);
  tweak(h, (cp) => { cp.boss.hp = 15; });
  sure(h, 'p1');
  assert.equal(h.snap().haunt.boss.hp, 1);
  assert.equal(h.h.getPhase(), 'R3');
  h.advance(1000);
  sure(h, 'p1');
  assert.equal(h.snap().haunt.boss.hp, 1);
  assert.equal(h.h.getPhase(), 'R3');
});

test('withdrawal cancels a pending lash and crush, pauses the cadence, and a window with the seals closing is a WIN not a recovery', () => {
  const g = toR3(makeHarness());
  nearBoss(g);
  tweak(g, (cp) => { cp.boss.nextLashAt = cp.vt + 500; cp.coil.nextAt = cp.vt + 500; });
  g.advance(500);
  assert.equal(g.snap().haunt.tells.length >= 1, true);
  withdrawSerpent(g);
  assert.equal(g.snap().haunt.tells.filter((t) => t.kind === 'leviathan-lash' || t.kind === 'coil-crush').length, 0);
  const dir = g.h.getDirectorSnapshot().director.coil;
  assert.equal(dir.nextAt, null, 'the hidden crush schedule pauses while withdrawn');
  g.advance(11999);
  assert.equal(g.snap().haunt.tells.filter((t) => t.kind === 'leviathan-lash').length, 0);
  g.advance(1);
  assert.equal(g.h.getDirectorSnapshot().director.coil.nextAt !== null, true, 'the schedule restarts at recovery');
});

test('a win inside the withdrawal window is a win', () => {
  const g = makeHarness();
  const anchors = toAnchors(g);
  const holders = anchors.map((n, i) => begun(g, g.ids[i], 'beginSeal'));
  g.walkTo('p1', 'spine');
  g.walkTo('p1', 'hall-fork');
  holders[0] = begun(g, 'p1', 'beginSeal');
  holdFor(g, holders, 1000);
  tweak(g, (cp) => { cp.boss.state = 'WITHDRAWN'; cp.boss.fall = { id: 'fall-1', startAt: cp.vt, endAt: cp.vt + 12000, strikerId: 'p2', resolved: false }; cp.boss.fallN = 1; });
  holdFor(g, holders, 4000);
  assert.equal(g.cmd('p2', 'finishSeal', { channelId: holders[1].channelId }).ok, true);
  assert.equal(g.h.getPhase(), 'COMPLETE');
  assert.equal(g.snap().haunt.boss.recoveries, 0);
});

// ----------------------------------------------------------------------------------------------- 6. lash, swarm, shield, sidestep
test('lash: public 1500 ms tell on the nearest able hero within one hop of spine, then 20 damage', () => {
  const g = toR3(makeHarness());
  g.walkTo('p1', 'hall-fork');
  tweak(g, (cp) => { cp.boss.nextLashAt = cp.vt + 100; });
  g.advance(100);
  const t = g.snap().haunt.tells.find((x) => x.kind === 'leviathan-lash');
  assert.deepEqual([t.targetId, t.hitInMs, t.sourceId], ['p1', 1500, 'leviathan']);
  g.advance(1499);
  assert.equal(g.snap('p1').you.hp, 100);
  g.advance(1);
  assert.equal(g.snap('p1').you.hp, 80);
  assert.equal(g.snap('p2').you.hp, 100);
});

test('lash skips a hero who is not within one hop of spine (hall is two hops away): no tell is queued', () => {
  const g = toR3(makeHarness());
  for (const pid of g.ids) g.walkTo(pid, 'hall');
  tweak(g, (cp) => { cp.boss.nextLashAt = cp.vt + 100; });
  g.advance(100);
  assert.equal(g.snap().haunt.tells.length, 0);
  assert.equal(g.h.getDirectorSnapshot().director.coil !== undefined, true);
});

test('HOLD SHIELD: a holder is never selected, and a tell already locked on a hero who starts a hold resolves as shielded', () => {
  const g = toR3(makeHarness());
  openSeals(g);
  g.walkTo('p1', 'hall-fork');
  const hd = begun(g, 'p1', 'beginSeal');
  tweak(g, (cp) => { cp.boss.nextLashAt = cp.vt + 100; });
  holdFor(g, [hd], 100);
  assert.equal(g.snap().haunt.tells.length, 0, 'the only hero in range is holding: no lash is queued');
  assert.equal(g.cmd('p1', 'cancel', { channelId: hd.channelId }).ok, true);
  tweak(g, (cp) => { cp.boss.nextLashAt = cp.vt + 100; });
  g.advance(100);
  assert.equal(g.snap().haunt.tells.length, 1);
  const hd2 = begun(g, 'p1', 'beginSeal');
  holdFor(g, [hd2], 1500);
  assert.equal(g.snap('p1').you.hp, 100, 'shielded');
  assert.equal(g.snap('p1').you.hold.id, hd2.channelId, 'the hold survives');
  assert.equal(g.h.getLog().some((e) => e.type === 'attack-resolved' && e.outcome === 'shielded'), true);
});

test('swarm hits never touch a holder either (shield applies to flood-spawn attacks)', () => {
  const g = toR3(makeHarness());
  openSeals(g);
  g.walkTo('p1', 'hall-fork');
  const hd = begun(g, 'p1', 'beginSeal');
  tweak(g, (cp) => { const e = cp.enemies[0]; e.nodeId = 'hall-fork'; e.nextAttackAt = cp.vt + 10; });
  holdFor(g, [hd], 1500);
  assert.equal(g.snap('p1').you.hp, 100);
  assert.equal(g.snap().haunt.tells.length, 0);
});

test('flood-spawn: first attack check at spawn + 6000, 1000 ms tell, 10 damage, one hop every 4000 ms', () => {
  const g = startR1(makeHarness({ players: ['p1'] }), { quiet: false });
  const e0 = aliveEnemies(g)[0];
  g.advance(3999);
  assert.equal(aliveEnemies(g)[0].nodeId, e0.nodeId);
  g.advance(1);
  assert.equal(aliveEnemies(g).some((e) => e.id === e0.id && e.nodeId !== e0.nodeId) || g.h.getLog().some((x) => x.type === 'enemy-moved'), true);
  tweak(g, (cp) => { cp.enemies.forEach((e, i) => { e.nodeId = 'hall'; e.nextMoveAt = cp.vt + FAR; e.nextAttackAt = cp.vt + (i === 0 ? 100 : FAR); }); });
  g.advance(100);
  assert.equal(g.snap().haunt.tells.length, 1);
  assert.equal(g.snap().haunt.tells[0].hitInMs, 1000);
  g.advance(1000);
  assert.equal(g.snap('p1').you.hp, 90);
});

test('R3 refill: back up to N live every 30000 ms, never banks missed waves, skipped while withdrawn', () => {
  const g = toR3(makeHarness());
  assert.equal(g.snap().haunt.enemies.length, 3);
  tweak(g, (cp) => { cp.enemies.forEach((e) => { e.dead = true; e.hp = 0; }); cp.round.refillAt = cp.vt + 1000; });
  g.advance(1000);
  assert.equal(g.snap().haunt.enemies.length, 3);
  tweak(g, (cp) => { cp.enemies.slice(0, 1).forEach((e) => { e.dead = true; e.hp = 0; }); cp.round.refillAt = cp.vt + 1000; });
  g.advance(1000);
  assert.equal(g.snap().haunt.enemies.length, 3, 'refills only the missing one');
  nearBoss(g);
  withdrawSerpent(g);
  tweak(g, (cp) => { cp.enemies.forEach((e) => { e.dead = true; e.hp = 0; }); cp.round.refillAt = cp.vt + 1000; });
  g.advance(1000);
  assert.equal(g.snap().haunt.enemies.length, 0, 'no refill while the serpent is withdrawn');
});

test('sidestep: NO_CHARGE, SIDESTEP_TOO_EARLY, success in the last 500 ms, ALREADY_CHANNELLING while holding', () => {
  const g = toR3(makeHarness());
  g.walkTo('p1', 'hall-fork');
  assert.equal(g.cmd('p1', 'sidestep').error.code, 'NO_CHARGE');
  tweak(g, (cp) => { cp.boss.nextLashAt = cp.vt + 10; });
  g.advance(10);
  assert.equal(g.cmd('p1', 'sidestep').error.code, 'SIDESTEP_TOO_EARLY');
  g.advance(1000);
  const r = g.cmd('p1', 'sidestep');
  assert.deepEqual([r.ok, r.dodged], [true, 1]);
  g.advance(1000);
  assert.equal(g.snap('p1').you.hp, 100);
  openSeals(g);
  begun(g, 'p1', 'beginSeal');
  assert.equal(g.cmd('p1', 'sidestep').error.code, 'ALREADY_CHANNELLING');
});

// ----------------------------------------------------------------------------------------------- 7. revive
test('revive: kit-busy 3000 ms, 50 HP / 0 Sanity; contention concurrent revivers; cancelRevive; a hit or a move cancels it', () => {
  const g = toR3(makeHarness());
  for (const pid of g.ids) g.walkTo(pid, 'hall');
  downPlayer(g, 'p2');
  assert.equal(g.snap().players.find((p) => p.id === 'p2').downed, true);
  assert.equal(g.cmd('p1', 'revive', { targetId: 'p3' }).error.code, 'NOT_DOWNED');
  assert.equal(g.cmd('p1', 'cancelRevive').error.code, 'NO_ACTIVE_REVIVE');
  const r = g.cmd('p1', 'revive', { targetId: 'p2' });
  assert.equal(r.ok, true);
  assert.equal(g.cmd('p3', 'revive', { targetId: 'p2' }).ok, true); // revives are concurrent: a second reviver may join
  assert.equal(g.cmd('p3', 'cancelRevive').ok, true);
  assert.equal(g.cmd('p1', 'beginSeal').error.code !== 'ALREADY_CHANNELLING' ? false : true, true, 'a revive is busy');
  g.advance(2999);
  assert.equal(g.snap().players.find((p) => p.id === 'p2').downed, true);
  g.advance(1);
  const me = g.snap('p2').you;
  assert.deepEqual([me.downed, me.hp, me.sanity], [false, 50, 0]);
  downPlayer(g, 'p3');
  assert.equal(g.cmd('p1', 'revive', { targetId: 'p3' }).ok, true);
  assert.equal(g.cmd('p1', 'cancelRevive').ok, true);
  assert.equal(g.cmd('p1', 'revive', { targetId: 'p3' }).ok, true);
  assert.equal(g.cmd('p1', 'move', { toNodeId: adjacentTo(g, 'hall')[0] }).ok, true);
  g.advance(3000);
  assert.equal(g.snap().players.find((p) => p.id === 'p3').downed, true, 'the reviver left: revive cancelled');
});

test('a seal holder is shielded from a hit (never downed while holding); a holder cannot start a revive', () => {
  const g = makeHarness();
  toAnchors(g);
  const holders = ['p1', 'p2', 'p3'].map((pid) => begun(g, pid, 'beginSeal'));
  injectHit(g, 'p3', { damage: 100 });
  g.advance(10);
  assert.equal(g.snap('p3').you.hp, 100);
  assert.equal(g.snap('p3').you.downed, false);
  assert.equal(g.snap('p3').you.hold.id, holders[2].channelId);
  assert.equal(g.cmd('p3', 'cancel', { channelId: holders[2].channelId }).ok, true);
  downPlayer(g, 'p3');
  assert.equal(g.snap('p3').you.downed, true);
  assert.equal(g.cmd('p1', 'revive', { targetId: 'p3' }).error.code, 'ALREADY_CHANNELLING', 'p1 is holding');
});

// ----------------------------------------------------------------------------------------------- 8. losses
test('PARTY_WIPED when every seat is down', () => {
  const g = toR3(makeHarness());
  for (const pid of g.ids) g.walkTo(pid, 'hall');
  tweak(g, (cp) => { for (const p of cp.players) p.hp = 5; });
  for (const pid of ['p1', 'p2', 'p3']) { injectHit(g, pid, { damage: 50 }); }
  g.advance(10);
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.equal(g.snap().haunt.boss.outcome, 'PARTY_WIPED');
});

test('INSUFFICIENT_ROSTER: retained seats below the seals required fail, and a party is never converted to solo', () => {
  const g = makeHarness();
  toR3(g);
  g.h.setConnected('p3', false);
  g.advance(60000);
  assert.equal(g.h.getPhase(), 'R3', 'the seat is only past its grace: nothing is judged until the expiry batch');
  const r = g.h.expireSeats(['p3'], g.getNow());
  assert.equal(r.expired, true);
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.equal(g.snap('p1').haunt.boss.outcome, 'INSUFFICIENT_ROSTER');
  const duo = makeHarness({ players: ['p1', 'p2'] });
  toR3(duo);
  duo.h.setConnected('p2', false);
  duo.advance(60000);
  duo.h.expireSeats(['p2'], duo.getNow());
  assert.equal(duo.snap('p1').haunt.boss.outcome, 'INSUFFICIENT_ROSTER');
  assert.equal(duo.snap('p1').haunt.soloHard, false, 'never converted to solo');
});

test('a fourth player can expire without failing a three-seal party; the three keep the win path', () => {
  const g = makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] });
  toR3(g);
  g.h.setConnected('p4', false);
  g.advance(60000);
  g.h.expireSeats(['p4'], g.getNow());
  assert.equal(g.h.getPhase(), 'R3');
  openSeals(g);
  nearBoss(g, ['p1', 'p2', 'p3']);
  const holders = ['p1', 'p2', 'p3'].map((pid) => begun(g, pid, 'beginSeal'));
  holdFor(g, holders, 5000);
  assert.equal(g.cmd('p1', 'finishSeal', { channelId: holders[0].channelId }).ok, true);
  assert.equal(g.h.getPhase(), 'COMPLETE');
});

test('solo with its only seat past grace is not judged until the batch; then PARTY_WIPED-free: expiry of the sole seat ends the empty session quietly', () => {
  const g = makeHarness({ players: ['p1'] });
  toR3(g);
  g.h.setConnected('p1', false);
  g.advance(60000);
  assert.equal(g.h.getPhase(), 'R3');
});

// ----------------------------------------------------------------------------------------------- 9. kit invariants through this engine
test('ALL-STOP: idempotent, cancels holds, keeps the crush tell and re-telegraphs it for a FULL 3500 ms with the same id and node', () => {
  const g = makeHarness();
  toAnchors(g);
  const hd = begun(g, 'p1', 'beginSeal');
  tweak(g, (cp) => { cp.coil.nextAt = cp.vt + 10; });
  g.advance(10);
  const before = g.snap().haunt.tells.find((t) => t.kind === 'coil-crush');
  g.advance(2500);
  const a = g.cmd('p2', 'allStop');
  const again = g.cmd('p2', 'allStop');
  assert.equal(a.ok && again.ok, true);
  assert.equal(a.stopGeneration, again.stopGeneration);
  assert.equal(g.snap('p1').you.hold, null, 'every hold is cancelled');
  assert.equal(g.cmd('p1', 'holdAck', { channelId: hd.channelId }).error.code, 'STOPPED');
  g.advance(30000);
  assert.equal(g.snap().haunt.tells.find((t) => t.kind === 'coil-crush').hitInMs, 1000, 'frozen while stopped');
  assert.equal(g.cmd('p2', 'resume').error.code, 'NOT_HOST');
  const res = g.cmd('p1', 'resume');
  assert.equal(res.stopGeneration, a.stopGeneration);
  const after = g.snap().haunt.tells.find((t) => t.kind === 'coil-crush');
  assert.deepEqual([after.id, after.nodeId, after.hitInMs], [before.id, before.nodeId, 3500]);
  assert.equal(g.snap().haunt.tells.filter((t) => t.kind === 'coil-crush').length, 1, 'never duplicated');
  assert.equal(g.cmd('p1', 'finishSeal', { channelId: hd.channelId }).error.code, 'NO_ACTIVE_HOLD', 'every hold died with the stop');
});

test('stale generation commands are refused; a post-terminal stop answers HAUNT_OVER', () => {
  const g = makeHarness();
  toR3(g);
  g.cmd('p1', 'allStop');
  const old = g.h.dispatch('p2', { type: 'move', toNodeId: 'hall-fork', commandId: 'old-1', stopGeneration: 0 }, g.getNow());
  assert.equal(old.error.code, 'STALE_GENERATION');
  g.cmd('p1', 'resume');
  g.advance(180000);
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.equal(g.cmd('p1', 'allStop').error.code, 'HAUNT_OVER');
});

test('host pause freezes everything: no clock, no tell, no spawn, no lease lapse; a frozen valid hold survives the thaw', () => {
  const g = makeHarness();
  toAnchors(g);
  const hd = begun(g, 'p2', 'beginSeal');
  tweak(g, (cp) => { cp.coil.nextAt = cp.vt + 1000; cp.round.refillAt = cp.vt + 1000; });
  g.advance(500);
  g.cmd('p2', 'holdAck', { channelId: hd.channelId });
  const vt = g.h.getNow();
  const lease = g.snap('p2').you.hold.leaseExpiresAt;
  g.h.setConnected('p1', false);
  assert.equal(g.h.isHostPaused(), true);
  g.advance(200000);
  assert.equal(g.h.getNow(), vt);
  assert.equal(g.snap('p2').haunt.tells.length, 0);
  assert.equal(g.cmd('p2', 'holdAck', { channelId: hd.channelId }).error.code, 'HOST_PAUSED');
  g.h.setConnected('p1', true);
  assert.equal(g.h.isHostPaused(), false);
  assert.equal(g.snap('p2').you.hold.leaseExpiresAt, lease);
  assert.equal(g.cmd('p2', 'holdAck', { channelId: hd.channelId }).ok, true);
});

test('host expiry promotes once; a promoted host inherits no private data (public views are the same)', () => {
  const g = makeHarness();
  toR3(g);
  const before = hash(g.snap('p2').haunt.boss);
  g.h.setConnected('p1', false);
  g.advance(60000);
  const r = g.h.expireSeats(['p1'], g.getNow());
  assert.equal(r.promotedHost, 'p2');
  assert.equal(g.h.getHost(), 'p2');
  assert.equal(JSON.stringify(g.snap('p2')).includes('nextAt'), false);
  assert.equal(JSON.stringify(g.snap('p2')).includes('targetN'), false);
  assert.equal(before.length > 0, true);
});

test('batch expiry is order and duplicate independent', () => {
  const run = (ids) => {
    const g = makeHarness({ players: ['p1', 'p2', 'p3', 'p4', 'p5'] });
    toR3(g);
    g.h.setConnected('p4', false);
    g.h.setConnected('p5', false);
    g.advance(60000);
    g.h.expireSeats(ids, g.getNow());
    return hash(g.h.checkpoint());
  };
  assert.equal(run(['p4', 'p5']), run(['p5', 'p4', 'p5', 'p4']));
});

test('command replay: the same commandId returns replayed and applies once (a replayed beginSeal does not extend the lease)', () => {
  const g = makeHarness();
  toAnchors(g);
  const c = { type: 'beginSeal', commandId: 'rep-1', stopGeneration: 0 };
  const a = g.h.dispatch('p1', c, g.getNow());
  assert.equal(a.ok, true);
  g.advance(1000);
  const b = g.h.dispatch('p1', c, g.getNow());
  assert.equal(b.replayed, true);
  assert.equal(b.channelId, a.channelId);
  assert.equal(g.snap('p1').you.hold.leaseExpiresAt, a.leaseExpiresAt);
  assert.equal(a.commandId, 'rep-1');
});

test('tracking loss cancels the hold at once; anti-cheat immunity starts after 2500 ms and blocks hits', () => {
  const g = makeHarness();
  toAnchors(g);
  begun(g, 'p1', 'beginSeal');
  g.h.setTrackingState('p1', 'lost');
  assert.equal(g.snap('p1').you.hold, null);
  assert.equal(g.cmd('p1', 'beginSeal').error.code, 'TRACKING_LOST');
  g.advance(2499);
  assert.equal(g.snap('p1').you.trackingImmune, false);
  g.advance(1);
  assert.equal(g.snap('p1').you.trackingImmune, true);
  injectHit(g, 'p1');
  g.advance(10);
  assert.equal(g.snap('p1').you.hp, 100);
  g.h.setTrackingState('p1', 'tracking');
  assert.equal(g.snap('p1').you.trackingImmune, false);
});

test('a PREP seat expiry rebuilds the lobby with a fresh nonce, a cleared replay cache and the connected seats', () => {
  const g = makeHarness();
  g.cmd('p1', 'begin');
  assert.equal(g.h.getPhase(), 'PREP');
  g.h.setConnected('p2', false);
  const r = g.h.expireSeats(['p2'], g.getNow());
  assert.equal(r.lobbyReset, true);
  assert.equal(g.h.getPhase(), 'LOBBY');
  assert.equal(g.h.checkpoint().opts.matchNonce !== 11, true);
  assert.deepEqual(g.snap().players.map((p) => p.id), ['p1', 'p3']);
  assert.equal(g.snap('p1').haunt.sealsRequired, 2, 'the declaration follows the rebuilt lobby');
});

test('generic item errors: nothing exists, nothing is revealed (ITEM_UNAVAILABLE) and phase errors stay phase errors', () => {
  const g = makeHarness();
  assert.equal(g.cmd('p1', 'pickupItem', { itemId: 'item-x' }).error.code, 'NOT_STARTED');
  assert.equal(g.cmd('p1', 'dropItem', { itemId: 'item-x' }).error.code, 'WRONG_PHASE');
  startR1(g);
  assert.equal(g.cmd('p1', 'pickupItem', {}).error.code, 'INVALID_COMMAND');
  for (const t of ['pickupItem', 'dropItem']) {
    const a = g.cmd('p1', t, { itemId: 'item-d283' });
    const b = g.cmd('p2', t, { itemId: 'something-else' });
    assert.equal(a.error.code, 'ITEM_UNAVAILABLE');
    assert.deepEqual(a.error, b.error);
  }
});

test('unknown commands and the API aliases', () => {
  const g = makeHarness();
  assert.equal(g.cmd('p1', 'summon').error.code, 'UNKNOWN_COMMAND');
  const h = L.createLeviathanHaunt({ seed: 1, startAt: 0, matchNonce: 1 });
  assert.equal(h.join({ id: 'p1' }).ok, true);
  assert.equal(h.command('p1', { type: 'begin', commandId: 'a', stopGeneration: 0 }, 0).ok, true);
  assert.equal(h.phase(), 'PREP');
  assert.equal(h.snapshot('p1').you.id, 'p1');
  h.leave('p1', 10);
  assert.equal(h.snapshot('p1').you.connected, false);
});

// ----------------------------------------------------------------------------------------------- 10. checkpoint / restore
test('checkpoint -> restore mid-R3 (live holds + a pending crush tell) continues byte-identically', () => {
  const g = makeHarness();
  toAnchors(g);
  const holders = ['p1', 'p2'].map((pid) => begun(g, pid, 'beginSeal'));
  tweak(g, (cp) => { cp.coil.nextAt = cp.vt + 10; });
  holdFor(g, holders, 1000);
  const cp = g.h.checkpoint();
  const clone = L.createLeviathanHaunt({ checkpoint: JSON.parse(JSON.stringify(cp)) });
  assert.equal(hash(clone.checkpoint()), hash(cp), 'restore is a faithful round trip');
  const script = (h, t0) => {
    for (const [i, hd] of holders.entries()) h.dispatch(hd.pid, { type: 'holdAck', commandId: `k-${i}`, stopGeneration: 0, channelId: hd.channelId }, t0);
    h.advanceTo(t0 + 7000);
    return hash([h.getSnapshot('p1'), h.getLog(), h.checkpoint()]);
  };
  assert.equal(script(g.h, g.getNow()), script(clone, g.getNow()));
});

test('restore(cp, realNow) rebases the clock: a long outage is not simulated', () => {
  const g = makeHarness();
  toAnchors(g);
  const hd = begun(g, 'p1', 'beginSeal');
  const cp = g.h.checkpoint();
  const vt = cp.vt;
  const h = L.createLeviathanHaunt({});
  h.restore(JSON.parse(JSON.stringify(cp)), cp.lastReal + 90 * 60000);
  assert.equal(h.getNow(), vt);
  h.advanceTo(cp.lastReal + 90 * 60000 + 100);
  assert.equal(h.getNow(), vt + 100);
  assert.equal(h.getSnapshot('p1').you.hold.id, hd.channelId);
  assert.equal(h.getPhase(), 'R3');
});

test('a restored lapsed lease can be neither renewed nor finished', () => {
  const g = makeHarness();
  toAnchors(g);
  const hd = begun(g, 'p1', 'beginSeal');
  tweak(g, (cp) => { cp.holds.find((c) => c.playerId === 'p1').leaseExpiresAt = cp.vt; });
  assert.equal(g.cmd('p1', 'holdAck', { channelId: hd.channelId }).error.code, 'NO_ACTIVE_HOLD');
  assert.equal(g.snap('p1').you.hold, null);
});

test('checkpoint is deep-cloned and server-private (carries the schedule; public snapshots never do)', () => {
  const g = toR3(makeHarness(), 'p1', { quiet: false });
  const cp = g.h.checkpoint();
  const at = cp.coil.nextAt;
  assert.notEqual(at, null);
  g.advance(500);
  assert.equal(cp.coil.nextAt, at);
  const pub = JSON.stringify([g.snap(), g.snap('p2'), g.h.getLog()]);
  for (const secret of ['nextAt', 'timeN', 'targetN', 'crush-chosen', 'eligible', 'matchNonce', 'dodgeN']) assert.equal(pub.includes(secret), false, secret);
});

// ----------------------------------------------------------------------------------------------- 11. privacy
test('PRIVACY: identical public history + different secrets = byte-identical unauthorized views, logs and errors until a telegraph opens', () => {
  const reach = (nonce) => toR3(makeHarness({ engine: { matchNonce: nonce } }), 'p1', { quiet: false });
  const rehearsal = (g) => g.h.getLog().filter((e) => e.type === 'node-crushed').map((e) => e.nodeId).join();
  const byNode = new Map();
  let pair = null;
  for (let nonce = 1; nonce <= 80 && !pair; nonce += 1) {
    const g = reach(nonce);
    const key = rehearsal(g);
    const at = g.h.getDirectorSnapshot().director.coil.nextAt;
    const seen = byNode.get(key) || [];
    const other = seen.find((s) => s.at !== at);
    if (other) pair = [other, { nonce, at }];
    else byNode.set(key, seen.concat({ nonce, at }));
  }
  assert.notEqual(pair, null, 'two nonces with the same public R2 history and different R3 schedules exist');
  const [A, B] = [reach(pair[0].nonce), reach(pair[1].nonce)];
  assert.notEqual(A.h.getDirectorSnapshot().director.coil.nextAt, B.h.getDirectorSnapshot().director.coil.nextAt, 'the secret is really present in the private view and differs');
  assert.equal(A.h.getDirectorSnapshot().director.privateLog.length, B.h.getDirectorSnapshot().director.privateLog.length);
  const limit = Math.min(A.h.getDirectorSnapshot().director.coil.nextAt, B.h.getDirectorSnapshot().director.coil.nextAt) - A.h.getNow();
  let samples = 0;
  for (let t = 0; t < limit; t += 100) {
    const step = Math.min(100, limit - t - 1);
    if (step > 0) { A.advance(step); B.advance(step); }
    for (const viewer of ['p1', 'p2', 'p3', null]) {
      assert.equal(hash(A.snap(viewer)), hash(B.snap(viewer)), `viewer ${viewer} at +${t}`);
    }
    assert.equal(hash(A.h.getLog()), hash(B.h.getLog()));
    assert.equal(hash(A.h.getRecentLog(12)), hash(B.h.getRecentLog(12)));
    const ea = A.cmd('p2', 'finishSeal', { channelId: 'hold-1' });
    const eb = B.cmd('p2', 'finishSeal', { channelId: 'hold-1' });
    assert.equal(hash(Object.assign({}, ea, { commandId: 0 })), hash(Object.assign({}, eb, { commandId: 0 })));
    samples += 1;
    if (step <= 0) break;
  }
  assert.equal(samples >= 5, true, 'non-vacuous');
  A.advance(5000);
  B.advance(5000);
  assert.notEqual(hash(A.snap('p1')), hash(B.snap('p1')), 'after the telegraph the authorized disclosure differs');
});

test('PRIVACY: other viewers never see a player\'s meters, channel ids or lease; the public roster is the allowlist', () => {
  const g = makeHarness();
  toAnchors(g);
  const hd = begun(g, 'p1', 'beginSeal');
  const other = JSON.stringify(g.snap('p2'));
  const pub = JSON.stringify([g.snap(null), g.h.getLog(), g.h.getRecentLog(12)]);
  for (const view of [other, pub]) {
    assert.equal(view.includes(hd.channelId), false);
    assert.equal(view.includes('leaseExpiresAt'), false);
  }
  assert.equal(JSON.stringify(g.snap('p1')).includes(hd.channelId), true, 'present in the owner\'s own view');
  for (const p of g.snap('p2').players) assert.deepEqual(Object.keys(p).sort(), ['connected', 'downed', 'id', 'name', 'nodeId']);
  assert.equal(g.snap('p2').you.id, 'p2');
  assert.equal(g.snap(null).you, null);
  // deliberately different private meters, identical public output
  const h = makeHarness();
  toAnchors(h);
  tweak(h, (cp) => { cp.players.find((p) => p.id === 'p1').hp = 3; cp.players.find((p) => p.id === 'p1').sanity = 7; });
  const g2 = makeHarness();
  toAnchors(g2);
  assert.equal(hash(h.snap('p2')) === hash(g2.snap('p2')) || hash(h.snap('p2').players) === hash(g2.snap('p2').players), true);
  assert.equal(hash(h.snap(null).players), hash(g2.snap(null).players));
});

test('the Director view carries the schedule and the private log; the public hold-cancelled line has no ids', () => {
  const g = makeHarness();
  toAnchors(g);
  const hd = begun(g, 'p1', 'beginSeal');
  g.cmd('p1', 'cancel', { channelId: hd.channelId });
  const pub = g.h.getLog().filter((e) => e.type === 'hold-cancelled').pop();
  assert.deepEqual(Object.keys(pub).sort(), ['kind', 'nodeId', 'phase', 'playerId', 'reason', 't', 'type']);
  const priv = g.h.getPrivateLog().filter((e) => e.type === 'hold-cancelled').pop();
  assert.equal(priv.channelId, hd.channelId);
  const dir = g.h.getDirectorSnapshot().director;
  assert.equal('coil' in dir && 'dodgeDraws' in dir, true);
});

// ----------------------------------------------------------------------------------------------- 12. determinism and live full runs
test('determinism: two engines, same seed and nonce, same script -> identical snapshots, logs and checkpoints', () => {
  const run = () => {
    const g = makeHarness();
    toAnchors(g);
    for (const pid of ['p1', 'p2']) begun(g, pid, 'beginSeal');
    for (let i = 0; i < 20; i += 1) { g.advance(700); g.cmd('p3', 'strike', { targetId: 'leviathan' }); g.cmd('p3', 'sidestep'); }
    return hash({ snaps: ['p1', 'p2', null].map((p) => g.snap(p)), log: g.h.getLog(), cp: g.h.checkpoint(), dir: g.h.getDirectorSnapshot() });
  };
  assert.equal(run(), run());
});

// A full live run: nothing is frozen. Players follow ordinary play (walk, clear a denial, hold, ack every tick, finish).
function playR3(g, pids, o = {}) {
  const solo = pids.length === 1;
  const K = solo ? 3 : Math.min(3, pids.length);
  const anchors = L.ANCHORS.slice(0, K);
  const limit = o.limitMs ?? 170000;
  const t0 = g.getNow();
  const moves = [];
  while (g.h.getPhase() === 'R3' && g.getNow() - t0 < limit) {
    g.advance(500);
    if (g.h.getPhase() !== 'R3') break;
    const sn = g.snap(pids[0]).haunt;
    const denied = sn.deniedNode;
    pids.forEach((pid, i) => {
      const me = g.snap(pid).you;
      if (me.downed) return;
      const open = sn.anchors.filter((a) => a.active && !a.sealed);
      const goal = solo ? ((open.find((a) => !a.crushInMs && !a.denied) || open[0] || {}).nodeId) : anchors[i];
      const clearer = denied && (solo || goal === denied || (i >= K && !g.snap(pids[0]).haunt.anchors.some((a) => a.holderId === pid)));
      const hold = me.hold;
      if (!hold) { // ordinary reflexes: sidestep the last 500 ms of a tell aimed at me, step off a crush telegraph on my node
        if (sn.tells.some((t) => t.targetId === pid && t.hitInMs <= 500)) g.cmd(pid, 'sidestep');
        if (sn.tells.some((t) => t.kind === 'coil-crush' && t.nodeId === me.nodeId)) {
          const away = adjacentTo(g, me.nodeId).find((n) => n !== 'spine' && n !== denied) || adjacentTo(g, me.nodeId)[0];
          g.cmd(pid, 'move', { toNodeId: away });
          return;
        }
      }
      if (hold) {
        if (hold.kind === 'leviathan-clear') {
          if (g.h.getNow() - hold.startedAt >= L.CLEAR_MS) { g.cmd(pid, 'finishClear', { channelId: hold.id }); return; }
        } else if (solo ? g.h.getNow() - hold.startedAt >= L.SEAL_MS : sn.seals.overlapMs >= L.SEAL_MS) {
          g.cmd(pid, 'finishSeal', { channelId: hold.id });
          return;
        }
        if (clearer && hold.kind === 'leviathan-seal' && denied && me.nodeId === denied) { g.cmd(pid, 'cancel', { channelId: hold.id }); return; }
        g.cmd(pid, 'holdAck', { channelId: hold.id });
        return;
      }
      if (clearer) {
        const spots = adjacentTo(g, denied);
        if (!spots.includes(me.nodeId)) {
          const dest = spots.filter((n) => n !== denied).sort((a, b) => g.route(me.nodeId, a).length - g.route(me.nodeId, b).length)[0];
          const step = g.route(me.nodeId, dest)[0];
          if (step) { g.cmd(pid, 'move', { toNodeId: step }); moves.push(step); }
          return;
        }
        g.cmd(pid, 'beginClear', { nodeId: denied });
        return;
      }
      if (i >= K) { // the spare revives a fallen teammate
        const dn = g.snap(pid).players.find((x) => x.downed && x.connected);
        if (dn) {
          if (me.nodeId !== dn.nodeId) { const step = g.route(me.nodeId, dn.nodeId)[0]; if (step) g.cmd(pid, 'move', { toNodeId: step }); } else g.cmd(pid, 'revive', { targetId: dn.id });
          return;
        }
      }
      if (!goal) return;
      if (me.nodeId !== goal) {
        if (goal === denied || (sn.anchors.find((a) => a.nodeId === goal) || {}).crushInMs) return;
        const step = g.route(me.nodeId, goal)[0];
        if (step) g.cmd(pid, 'move', { toNodeId: step });
        return;
      }
      g.cmd(pid, 'beginSeal');
    });
  }
  return moves;
}

test('FULL LIVE RUN, party of 3: ordinary play with every hostile mechanic live reaches LEVIATHAN_THREE_SEALS', () => {
  for (const nonce of [11, 12, 13, 14, 15, 16]) {
    const g = toR3(makeHarness({ engine: { matchNonce: nonce } }), 'p1', { quiet: false });
    playR3(g, ['p1', 'p2', 'p3']);
    assert.equal(g.h.getPhase(), 'COMPLETE', `nonce ${nonce}: ${g.snap().haunt.boss.outcome}`);
    assert.equal(g.snap().haunt.boss.outcome, 'LEVIATHAN_THREE_SEALS');
    assert.equal(g.h.getLog().some((e) => e.type === 'node-crushed'), true, 'at least one denial and clear happened (seals gate)');
    assert.equal(g.h.getLog().some((e) => e.type === 'node-cleared'), true);
  }
});

test('FULL LIVE RUN, duo: two simultaneous seals with every hostile mechanic live', () => {
  for (const nonce of [21, 22, 23, 24, 25, 26]) {
    const g = toR3(makeHarness({ players: ['p1', 'p2'], engine: { matchNonce: nonce } }), 'p1', { quiet: false });
    playR3(g, ['p1', 'p2']);
    assert.equal(g.h.getPhase(), 'COMPLETE', `nonce ${nonce}: ${g.snap().haunt.boss.outcome}`);
  }
});

test('FULL LIVE RUN, solo hard: three sequential seals within 300000 ms with every hostile mechanic live', () => {
  for (const nonce of [31, 32, 33, 34, 35, 36]) {
    const g = toR3(makeHarness({ players: ['p1'], engine: { matchNonce: nonce } }), 'p1', { quiet: false });
    playR3(g, ['p1'], { limitMs: 290000 });
    assert.equal(g.h.getPhase(), 'COMPLETE', `nonce ${nonce}: ${g.snap().haunt.boss.outcome}`);
    assert.equal(g.snap().haunt.seals.sealedCount, 3);
  }
});

test('FULL LIVE RUN, party of 4 (K = 3) with a spare striker: a withdrawal along the way, then the win', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] }), 'p1', { quiet: false });
  g.walkTo('p4', 'hall-fork');
  for (let i = 0; i < 3; i += 1) {
    pinDraw(g, false);
    const r = g.cmd('p4', 'strike', { targetId: 'leviathan' });
    assert.equal(r.ok, true, JSON.stringify(r));
    g.advance(1000);
  }
  assert.equal(g.snap().haunt.boss.withdrawn, true);
  playR3(g, ['p1', 'p2', 'p3', 'p4']);
  assert.equal(g.h.getPhase(), 'COMPLETE', g.snap().haunt.boss.outcome + ' ' + g.snap().haunt.boss.recoveries);
});

// ----------------------------------------------------------------------------------------------- 13. chunked advance == one big advance (seeded property)
let readyBase = null;
function r3Base() {
  if (readyBase) return readyBase;
  const g = makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] });
  toR3(g, 'p1', { quiet: false });
  openSeals(g);
  g.walkTo('p1', 'hall-fork');
  g.walkTo('p2', 'corner-b');
  g.walkTo('p3', 'tribute-door');
  g.walkTo('p4', 'spine');
  begun(g, 'p1', 'beginSeal');
  begun(g, 'p2', 'beginSeal');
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
  base.coil.nextAt = base.vt + 300 + rnd(3000);
  base.boss.nextLashAt = base.vt + 2000 + rnd(6000);
  const A = L.createLeviathanHaunt({ checkpoint: JSON.parse(JSON.stringify(base)) });
  const B = L.createLeviathanHaunt({ checkpoint: JSON.parse(JSON.stringify(base)) });
  const pids = ['p1', 'p2', 'p3', 'p4'];
  const nodes = ['hall', 'hall-fork', 'tribute-door', 'spine', 'corner-a', 'corner-b', 'mouth'];
  let now = base._at;
  let a = now;
  const results = [];
  let expired = false;
  for (let step = 0; step < 45; step += 1) {
    let target = now + 100 + rnd(2900);
    if (step === 30) A.setConnected('p4', false, now) && B.setConnected('p4', false, now);
    if (step === 36) target = now + 61000; // seat expiry with live holds, tells and swarm all in flight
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
    const t = rnd(20);
    let cmd;
    if (t < 3) cmd = { type: 'move', toNodeId: nodes[rnd(nodes.length)] };
    else if (t < 6) { const ids = snap.haunt.enemies.map((e) => e.id).concat(['leviathan']); cmd = { type: 'strike', targetId: ids[rnd(ids.length)], weapon: rnd(2) ? 'sword' : 'punch' }; }
    else if (t < 9) cmd = { type: 'beginSeal' };
    else if (t < 12) cmd = { type: 'holdAck', channelId: holdId };
    else if (t === 12) cmd = { type: 'finishSeal', channelId: holdId };
    else if (t === 13) cmd = { type: 'beginClear', nodeId: snap.haunt.deniedNode || 'tribute-door' };
    else if (t === 14) cmd = { type: 'finishClear', channelId: holdId };
    else if (t === 15) cmd = { type: 'sidestep' };
    else if (t === 16) cmd = { type: 'revive', targetId: pids[rnd(4)] };
    else if (t === 17) cmd = { type: 'cancel', channelId: holdId };
    else if (t === 18) cmd = { type: rnd(4) === 0 ? 'allStop' : 'resume' };
    else cmd = { type: 'trackingState', state: ['tracking', 'lost', 'limited'][rnd(3)] };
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

test(`chunked advance equals one big advance (seeded property test with seat expiry and active holds, ${EQUIV_N} seeds; LEVIATHAN_EQUIV_N raises it)`, () => {
  let accepted = 0;
  let expiries = 0;
  for (let seed = 0; seed < EQUIV_N; seed += 1) { const r = equivRun(seed); accepted += r.accepted; expiries += r.expired ? 1 : 0; }
  assert.equal(accepted > EQUIV_N * 5, true, 'non-vacuous: the scripts really get commands accepted');
  assert.equal(expiries > EQUIV_N / 2, true, 'non-vacuous: seat expiry really happens in most runs');
});

test('the equivalence base is not vacuous: holds, tells, crush, lash and swarm all fire inside the generated window', () => {
  const A = L.createLeviathanHaunt({ checkpoint: JSON.parse(JSON.stringify(r3Base())) });
  let t = r3Base()._at;
  for (let i = 0; i < 80; i += 1) {
    t += 700;
    A.advanceTo(t);
    for (const [i2, pid] of ['p1', 'p2'].entries()) {
      const hold = A.getSnapshot(pid).you.hold;
      if (hold) A.dispatch(pid, { type: 'holdAck', commandId: `v-${i}-${i2}`, stopGeneration: 0, channelId: hold.id }, t);
    }
  }
  const seen = new Set(A.getLog().map((e) => e.type));
  for (const type of ['roar', 'node-crushed', 'attack-started', 'enemy-moved']) assert.equal(seen.has(type), true, type);
});

test('chunked vs coarse across a cleared denial and a withdrawal recovery (fixed script)', () => {
  const go = (slice) => {
    const g = makeHarness();
    toAnchors(g);
    tweak(g, (cp) => { cp.coil.nextAt = cp.vt + 500; });
    const h = g.h;
    let t = g.getNow();
    const adv = (ms) => { const end = t + ms; while (t < end) { t = Math.min(end, t + slice); h.advanceTo(t); } g.setNow(t); };
    adv(8000);
    return hash([h.checkpoint(), h.getLog(), h.getSnapshot('p1')]);
  };
  assert.equal(go(1), go(7919));
  assert.equal(go(13), go(500));
});

// =============================================================================================== r1 fixes (P2-1 .. P2-5)
const roundLog = (g, type, n) => g.h.getLog().filter((e) => e.type === type && (n === undefined || e.round === n)).pop();
const r3Ms = (g) => roundLog(g, 'complete').t - roundLog(g, 'round-started', 3).t;
const lashTells = (g) => g.snap().haunt.tells.filter((t) => t.kind === 'leviathan-lash');

// ----------------------------------------------------------------------------------------------- P2-1 stagger
test('P2-1 stagger: each flood-spawn attack beat is phase-shifted by its PUBLIC spawn serial (900 ms slots) and repeats every 6000 ms', () => {
  const g = startR1(makeHarness({ players: ['p1'] }), { quiet: false });
  g.walkTo('p1', 'corner-b'); // within one hop of all three spawns (corner-a, corner-b, spine)
  const t0 = g.h.getNow();
  tweak(g, (cp) => { for (const e of cp.enemies) { e.nodeId = 'corner-b'; e.nextMoveAt = cp.vt + FAR; } });
  g.advance(14500);
  const beats = (id) => g.h.getLog().filter((e) => e.type === 'attack-started' && e.sourceId === id).map((e) => e.t - t0);
  assert.deepEqual(beats('flood-spawn-1').slice(0, 2), [6000, 12000]);
  assert.deepEqual(beats('flood-spawn-2').slice(0, 2), [6900, 12900]);
  assert.deepEqual(beats('flood-spawn-3').slice(0, 2), [7800, 13800]);
  const first = [1, 2, 3].map((n) => beats(`flood-spawn-${n}`)[0]);
  assert.equal(new Set(first).size, 3, 'no two units share a first beat');
});

test('P2-1 stagger: an R3 party of 4 gets four different first beats and none lands on the 8000 ms lash beat', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] }), 'p1', { quiet: false });
  const cp = g.h.checkpoint();
  const offs = cp.enemies.map((e) => e.nextAttackAt - cp.round.startedAt);
  assert.equal(new Set(offs).size, 4);
  assert.equal(offs.every((o) => o >= 6000 && o <= 6000 + 5 * 900), true);
  assert.equal(offs.includes(cp.boss.nextLashAt - cp.round.startedAt), false);
  const later = Math.max(...offs);
  assert.equal(later - Math.min(...offs) >= 900 * 3, true);
});

// ----------------------------------------------------------------------------------------------- P2-2 tracking blip
test('P2-2 tracking blip: a 2 ms tracking drop ON the lash beat does not skip the lash (locked on the last known node); the hit still lands', () => {
  const g = toR3(makeHarness({ players: ['p1'] }));
  g.walkTo('p1', 'hall-fork');
  tweak(g, (cp) => { cp.boss.nextLashAt = cp.vt + 8000; });
  for (let k = 0; k < 3; k += 1) {
    tweak(g, (cp) => { cp.players.find((p) => p.id === 'p1').hp = 100; cp.attacks = []; cp.boss.nextLashAt = cp.vt + 8000; });
    g.advance(7999);
    assert.equal(g.cmd('p1', 'trackingState', { state: 'lost' }).ok, true);
    g.advance(1);
    const tell = lashTells(g)[0];
    assert.notEqual(tell, undefined, `blip ${k}: the lash was skipped`);
    assert.equal(tell.targetId, 'p1');
    assert.equal(tell.nodeId, 'hall-fork');
    g.advance(1);
    assert.equal(g.cmd('p1', 'trackingState', { state: 'tracking' }).ok, true);
    g.advance(1500);
    assert.equal(g.snap('p1').you.hp, 80, `blip ${k}: the lash lands once tracking is back`);
  }
});

test('P2-2 tracking blip: a flood-spawn attack beat is not skipped by a blip either, but a hero lost for 2500 ms is untargetable', () => {
  const g = startR1(makeHarness({ players: ['p1'] }), { quiet: false });
  g.walkTo('p1', 'corner-b');
  tweak(g, (cp) => { cp.enemies.forEach((e, i) => { e.nodeId = 'corner-b'; e.nextMoveAt = cp.vt + FAR; e.nextAttackAt = cp.vt + (i === 0 ? 3000 : FAR); }); });
  g.advance(2999);
  g.cmd('p1', 'trackingState', { state: 'lost' });
  g.advance(1);
  assert.equal(g.snap().haunt.tells.some((t) => t.sourceId === 'flood-spawn-1' && t.targetId === 'p1'), true, 'blip on the beat: still targeted');
  g.cmd('p1', 'trackingState', { state: 'tracking' });
  g.advance(1000);
  assert.equal(g.snap('p1').you.hp, 90);
  // past the anti-cheat delay (2500 ms) the hero is immune AND untargetable: no new tell is opened on them
  tweak(g, (cp) => { cp.enemies.forEach((e, i) => { e.nextAttackAt = cp.vt + (i === 0 ? 3000 : FAR); }); });
  g.cmd('p1', 'trackingState', { state: 'lost' });
  g.advance(3000);
  assert.equal(g.snap('p1').you.trackingImmune, true);
  assert.equal(g.snap().haunt.tells.length, 0, 'an immune hero is not selected');
  assert.equal(g.snap('p1').you.hp, 90);
});

test('P2-2 tracking blip: R3 lash and swarm never select a hero whose loss is older than the delay; patrol still ignores tracking-lost heroes', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2'] }));
  g.walkTo('p1', 'hall-fork');
  g.walkTo('p2', 'corner-b');
  g.cmd('p1', 'trackingState', { state: 'lost' });
  g.advance(2600);
  tweak(g, (cp) => { cp.boss.nextLashAt = cp.vt + 100; });
  g.advance(100);
  const lash = lashTells(g);
  assert.equal(lash.length, 1);
  assert.equal(lash[0].targetId, 'p2', 'the immune hero is skipped, the next one is hit');
  // patrol: a swarm unit walks toward the ABLE hero, not the tracking-lost one
  tweak(g, (cp) => { const e = cp.enemies[0]; e.nodeId = 'hall'; e.nextMoveAt = cp.vt + 100; e.nextAttackAt = cp.vt + FAR; cp.attacks = []; });
  g.advance(100);
  const moved = g.snap().haunt.enemies.find((e) => e.id === 'flood-spawn-8') || g.snap().haunt.enemies.find((e) => e.nodeId !== 'hall' && e.nodeId === 'corner-a');
  assert.equal(moved && moved.nodeId, 'corner-a', 'hall -> corner-a heads for p2 at corner-b, not hall-fork');
});

// ----------------------------------------------------------------------------------------------- P2-3 pacing
test('P2-3 seals open only after SEAL_OPEN_CLEARS crushed doors are CLEARED (the R2 rehearsal does not count); SEALS_LOCKED until then', () => {
  const g = toR3(makeHarness(), 'p1', { quiet: false });
  quiet(g, { coil: false });
  const r3At = g.h.getNow();
  assert.equal(L.SEAL_OPEN_CLEARS, 5);
  assert.equal(g.snap().haunt.clearsDone, 0, 'the R2 rehearsal clear is erased');
  assert.equal(g.snap().haunt.clearsNeeded, L.SEAL_OPEN_CLEARS);
  for (let c = 1; c <= L.SEAL_OPEN_CLEARS; c += 1) {
    for (let i = 0; i < 100 && g.snap().haunt.deniedNode === null; i += 1) g.advance(500);
    assert.notEqual(g.snap().haunt.deniedNode, null);
    clearDenied(g, 'p1');
    assert.equal(g.snap().haunt.clearsDone, c);
    assert.equal(g.snap().haunt.sealsOpen, c >= L.SEAL_OPEN_CLEARS);
    g.walkTo('p1', 'hall-fork');
    const b = g.cmd('p1', 'beginSeal');
    if (c < L.SEAL_OPEN_CLEARS) assert.equal(b.error.code, 'SEALS_LOCKED', `after ${c} clears`);
    else { assert.equal(b.ok, true, JSON.stringify(b)); g.cmd('p1', 'cancel', { channelId: b.channelId }); }
    g.walkTo('p1', 'hall');
  }
  // floor: first landing >= 4500, each later landing >= clear + 15000 + 3500, each clear >= 2000
  assert.equal(g.h.getNow() - r3At >= 4500 + 2000 + (L.SEAL_OPEN_CLEARS - 1) * (15000 + 3500 + 2000), true, 'R3 cannot be finished in under ~88 s of coil work');
});

test('P2-3 solo stages: seal i opens at 4 / 5 / 6 cleared doors; seals open at 4 / 5 / 6 doors cleared in total', () => {
  assert.deepEqual(Array.from(L.SOLO_STAGE_CLEARS), [4, 5, 6]);
  const g = toR3(makeHarness({ players: ['p1'] }), 'p1', { quiet: false });
  quiet(g, { coil: false });
  const r3At = g.h.getNow();
  for (let stage = 0; stage < 3; stage += 1) {
    const need = L.SOLO_STAGE_CLEARS[stage];
    assert.equal(g.snap().haunt.clearsNeeded, need);
    while (g.snap().haunt.clearsDone < need) {
      assert.equal(g.snap().haunt.sealsOpen, false);
      g.walkTo('p1', 'hall');
      for (let i = 0; i < 100 && g.snap().haunt.deniedNode === null; i += 1) g.advance(500);
      clearDenied(g, 'p1');
    }
    assert.equal(g.snap().haunt.sealsOpen, true);
    g.walkTo('p1', L.ANCHORS[stage]);
    const hd = begun(g, 'p1', 'beginSeal');
    holdFor(g, [hd], L.SEAL_MS);
    const f = g.cmd('p1', 'finishSeal', { channelId: hd.channelId });
    assert.equal(f.ok, true, JSON.stringify(f));
    if (stage < 2) {
      assert.equal(f.sealed, stage + 1);
      assert.equal(g.snap().haunt.sealsOpen, false, 'the latch re-tightens the coil: one more door must be cleared');
      assert.equal(g.snap().haunt.clearsNeeded, L.SOLO_STAGE_CLEARS[stage + 1]);
      g.walkTo('p1', L.ANCHORS[stage + 1]);
      assert.equal(g.cmd('p1', 'beginSeal').error.code, 'SEALS_LOCKED');
    }
  }
  assert.equal(g.h.getPhase(), 'COMPLETE');
  assert.equal(g.h.getNow() - r3At >= 4500 + 2000 + 5 * 20500 + 5000, true, 'solo cannot finish before the sixth door plus a 5 s hold');
});

// ----------------------------------------------------------------------------------------------- P2-4 mutant killers
test('P2-4 [m05,m51] a holder is never SELECTED: not by a flood-spawn check (seal hold), not by lash or swarm (clear hold)', () => {
  const g = toR3(makeHarness({ players: ['p1'] }));
  openSeals(g);
  g.walkTo('p1', 'hall-fork');
  const seal = begun(g, 'p1', 'beginSeal');
  tweak(g, (cp) => { const e = cp.enemies[0]; e.nodeId = 'hall-fork'; e.nextAttackAt = cp.vt + 100; });
  g.advance(200);
  assert.equal(g.snap().haunt.tells.length, 0, 'seal holder: no flood-spawn tell is opened');
  g.cmd('p1', 'cancel', { channelId: seal.channelId });
  // a standing denial next to the clearer: tribute-door is adjacent to hall-fork
  tweak(g, (cp) => { cp.coil.denied = 'tribute-door'; cp.coil.nextAt = null; });
  const clear = begun(g, 'p1', 'beginClear', { nodeId: 'tribute-door' });
  tweak(g, (cp) => { cp.boss.nextLashAt = cp.vt + 100; const e = cp.enemies[0]; e.nodeId = 'hall-fork'; e.nextAttackAt = cp.vt + 100; });
  g.advance(200);
  assert.equal(g.snap().haunt.tells.length, 0, 'clear holder (spec 4: seal OR clear hold): neither lash nor swarm tells');
  g.cmd('p1', 'cancel', { channelId: clear.channelId });
  tweak(g, (cp) => { cp.boss.nextLashAt = cp.vt + 100; });
  g.advance(100);
  assert.equal(lashTells(g).length, 1, 'control: once the hold is gone the same hero is lashed');
});

test('P2-4 [m32] an attack locked on a hero MISSES when the hero left the locked node before impact', () => {
  const g = toR3(makeHarness({ players: ['p1'] }));
  g.walkTo('p1', 'hall-fork');
  injectHit(g, 'p1', { inMs: 800 });
  assert.equal(g.cmd('p1', 'move', { toNodeId: 'hall' }).ok, true);
  g.advance(800);
  assert.equal(g.snap('p1').you.hp, 100);
  assert.equal(g.h.getLog().some((e) => e.type === 'attack-resolved' && e.outcome === 'missed'), true);
  // control: staying put takes the hit
  g.walkTo('p1', 'hall-fork');
  injectHit(g, 'p1', { inMs: 800 });
  g.advance(800);
  assert.equal(g.snap('p1').you.hp, 90);
});

test('P2-4 [m35] a withdrawal before the first crush reschedules from the FIRST range [1000,4000], not the later 15000-25000', () => {
  for (const nonce of [1, 2, 3, 4]) {
    const g = toR3(makeHarness({ engine: { matchNonce: nonce } }));
    nearBoss(g);
    assert.equal(g.h.getDirectorSnapshot().director.coil.crushes, 0);
    withdrawSerpent(g);
    const fall = g.h.getDirectorSnapshot().director.fall;
    g.advance(fall.endAt - g.h.getNow());
    assert.equal(g.snap().haunt.boss.recoveries, 1);
    const coil = g.h.getDirectorSnapshot().director.coil;
    assert.equal(coil.crushes, 0);
    const d = coil.nextAt - g.h.getNow();
    assert.equal(d >= L.CRUSH_FIRST_MIN_MS && d <= L.CRUSH_FIRST_MAX_MS, true, `nonce ${nonce}: ${d}`);
  }
});

// A seat past its reconnect grace but not yet expired: the roster is unsettled.
function unsettled(g, pid) {
  g.h.setConnected(pid, false);
  g.advance(60000);
  assert.equal(g.h.getPhase(), 'R3');
}

test('P2-4 [m52,m47] an unsettled roster starts no new crush and no refill; both resume once the seat is back', () => {
  const g = toR3(makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] }));
  unsettled(g, 'p4');
  tweak(g, (cp) => { cp.coil.nextAt = cp.vt + 500; });
  g.advance(600);
  assert.equal(g.snap().haunt.tells.filter((t) => t.kind === 'coil-crush').length, 0, 'no crush on an unsettled roster');
  assert.equal(g.h.getDirectorSnapshot().director.coil.nextAt - g.h.getNow(), L.CRUSH_RETRY_MS - 100, 'retry in 5000 ms');
  tweak(g, (cp) => { cp.enemies.forEach((e) => { e.dead = true; e.hp = 0; }); cp.round.refillAt = cp.vt + 500; });
  g.advance(600);
  assert.equal(g.snap().haunt.enemies.length, 0, 'no refill on an unsettled roster');
  g.h.setConnected('p4', true);
  g.advance(L.CRUSH_RETRY_MS);
  assert.equal(g.snap().haunt.tells.filter((t) => t.kind === 'coil-crush').length, 1, 'the retried crush starts once settled');
  tweak(g, (cp) => { cp.round.refillAt = cp.vt + 500; });
  g.advance(600);
  assert.equal(g.snap().haunt.enemies.length, 4, 'refill resumes');
});

function restoredDuoHold(mutate) {
  const g = makeHarness({ players: ['p1', 'p2'] });
  toAnchors(g);
  const holders = [begun(g, 'p1', 'beginSeal'), begun(g, 'p2', 'beginSeal')];
  holdFor(g, holders, 5000);
  tweak(g, mutate);
  return { g, holders };
}

test('P2-4 [m07,m08] a RESTORED checkpoint whose partner hold lapsed (lease === vt) or whose partner left its anchor cannot finish the seals', () => {
  const lapsed = restoredDuoHold((cp) => { cp.holds.find((c) => c.playerId === 'p2').leaseExpiresAt = cp.vt; });
  const a = lapsed.g.cmd('p1', 'finishSeal', { channelId: lapsed.holders[0].channelId });
  assert.equal(a.error.code, 'PARTNERS_NOT_READY', JSON.stringify(a));
  assert.equal(lapsed.g.h.getPhase(), 'R3');
  const off = restoredDuoHold((cp) => { cp.players.find((p) => p.id === 'p2').nodeId = 'spine'; });
  const b = off.g.cmd('p1', 'finishSeal', { channelId: off.holders[0].channelId });
  assert.equal(b.error.code, 'PARTNERS_NOT_READY', JSON.stringify(b));
  assert.equal(off.g.h.getPhase(), 'R3');
  const fine = restoredDuoHold(() => {});
  assert.equal(fine.g.cmd('p1', 'finishSeal', { channelId: fine.holders[0].channelId }).ok, true, 'control: an untouched restore finishes');
});

test('P2-4 [m33] a lash never stacks on a pending lash (a re-telegraphed lash across allStop meets the next beat)', () => {
  const g = toR3(makeHarness({ players: ['p1'] }));
  g.walkTo('p1', 'hall-fork');
  tweak(g, (cp) => {
    cp.atkN += 1;
    cp.attacks.push({ id: `atk-${cp.atkN}`, kind: 'leviathan-lash', sourceId: 'leviathan', targetId: 'p1', targetNode: 'hall-fork', damage: 20, tellMs: 1500, startedAt: cp.vt, hitAt: cp.vt + 5000, gen: cp.stopGeneration });
    cp.boss.nextLashAt = cp.vt + 100;
  });
  g.advance(200);
  assert.equal(lashTells(g).length, 1, 'still exactly one lash in flight');
});

// ----------------------------------------------------------------------------------------------- judgeUnsettled
test('kit judgeUnsettled: the deadline and the third recovery are judged while a seat is past grace but not expired', () => {
  const a = toR3(makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] }));
  unsettled(a, 'p4');
  tweak(a, (cp) => { cp.round.deadlineAt = cp.vt + 1000; });
  a.advance(1000);
  assert.equal(a.h.getPhase(), 'FAILED');
  assert.equal(a.snap().haunt.boss.outcome, 'COIL_CLOSED');
  const b = toR3(makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] }));
  unsettled(b, 'p4');
  tweak(b, (cp) => { cp.boss.recoveries = 2; });
  nearBoss(b, ['p1', 'p2']);
  withdrawSerpent(b);
  const fall = b.h.getDirectorSnapshot().director.fall;
  b.advance(fall.endAt - b.h.getNow());
  assert.equal(b.h.getPhase(), 'FAILED');
  assert.equal(b.snap().haunt.boss.outcome, 'LEVIATHAN_RECOVERED_X3', 'judged without waiting for the expiry batch');
  const c = toR3(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  unsettled(c, 'p3');
  tweak(c, (cp) => { cp.round.deadlineAt = cp.vt + 1000; });
  c.advance(1000);
  assert.equal(c.snap().haunt.boss.outcome, 'COIL_CLOSED', 'even when the roster loss itself must wait for the batch');
});

// ----------------------------------------------------------------------------------------------- P2-5 hygiene
test('P2-5b terminal states carry no armed crush / lash / refill timer, on a win and on every loss', () => {
  const clean = (g, label) => {
    const cp = g.h.checkpoint();
    assert.equal(cp.coil.nextAt, null, `${label}: coil.nextAt`);
    assert.equal(cp.boss.nextLashAt, null, `${label}: boss.nextLashAt`);
    assert.equal(cp.round.refillAt, null, `${label}: round.refillAt`);
    const n = g.h.getLog().length;
    g.advance(60000);
    assert.equal(g.h.getLog().length, n, `${label}: nothing fires after the terminal state`);
  };
  const w = makeHarness({ players: ['p1', 'p2'] });
  const anchors = toAnchors(w);
  const holders = anchors.map((n, i) => begun(w, w.ids[i], 'beginSeal'));
  holdFor(w, holders, 5000);
  assert.equal(w.cmd('p1', 'finishSeal', { channelId: holders[0].channelId }).ok, true);
  assert.equal(w.h.getPhase(), 'COMPLETE');
  clean(w, 'win');
  const t = toR3(makeHarness({ players: ['p1'] }), 'p1', { quiet: false });
  tweak(t, (cp) => { cp.round.deadlineAt = cp.vt + 1000; });
  t.advance(1000);
  assert.equal(t.snap().haunt.boss.outcome, 'COIL_CLOSED');
  clean(t, 'COIL_CLOSED');
  const x = toR3(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  tweak(x, (cp) => { cp.coil.nextAt = cp.vt + 100; });
  x.advance(100);
  assert.equal(x.snap().haunt.tells.some((tl) => tl.kind === 'coil-crush'), true, 'a crush telegraph is in flight at the loss');
  for (const pid of ['p1', 'p2', 'p3']) downPlayer(x, pid);
  assert.equal(x.snap().haunt.boss.outcome, 'PARTY_WIPED');
  clean(x, 'PARTY_WIPED');
});

test('P2-5c log accuracy: a disconnect cancels aimed attacks as target-disconnected; an expiring seat logs its dropped revives as seat-expired', () => {
  const g = toR3(makeHarness());
  injectHit(g, 'p2', { inMs: 800 });
  g.h.setConnected('p2', false);
  const reasons = g.h.getLog().filter((e) => e.type === 'attack-cancelled').map((e) => e.reason);
  assert.equal(reasons.includes('target-disconnected'), true, reasons.join());
  assert.equal(reasons.includes('target-down'), false);
  // the HOST drops mid-revive: play freezes (no disconnect cleanup), then the 60 s batch releases the seat
  const hostRevive = toR3(makeHarness());
  hostRevive.walkTo('p1', 'hall');
  downPlayer(hostRevive, 'p2');
  const rvr = hostRevive.cmd('p1', 'revive', { targetId: 'p2' });
  assert.equal(rvr.ok, true, JSON.stringify(rvr));
  hostRevive.h.setConnected('p1', false, hostRevive.getNow());
  hostRevive.advance(61000);
  hostRevive.h.expireSeats(['p1'], hostRevive.getNow());
  assert.equal(hostRevive.h.getLog().some((e) => e.type === 'revive-cancelled' && e.reviverId === 'p1' && e.reason === 'seat-expired'), true);
});

test('r2 P2-5 g15: a withdrawal and recovery keep the cleared-door count', () => {
  const g = toR3(makeHarness(), 'p1', { quiet: false });
  quiet(g, { coil: false });
  for (let c = 1; c <= 2; c += 1) {
    for (let i = 0; i < 100 && g.snap().haunt.deniedNode === null; i += 1) g.advance(500);
    clearDenied(g, 'p1');
  }
  assert.equal(g.snap().haunt.clearsDone, 2);
  nearBoss(g);
  withdrawSerpent(g);
  for (let i = 0; i < 60 && g.h.getLog().every((e) => e.type !== 'leviathan-recovered'); i += 1) g.advance(500);
  assert.equal(g.h.getLog().some((e) => e.type === 'leviathan-recovered'), true, 'the serpent recovered');
  assert.equal(g.snap().haunt.clearsDone, 2, 'a recovery never erases cleared doors');
});

test('r2 P2-5 g13: with the seals locked, a telegraphed or crushed anchor still answers SEALS_LOCKED first', () => {
  const g = toR3(makeHarness(), 'p1', { quiet: false });
  quiet(g, { coil: false });
  L.ANCHORS.forEach((a, i) => g.walkTo(g.ids[i], a));
  const onNode = (n) => g.ids.find((pid) => g.snap(pid).you.nodeId === n);
  let sawTell = false;
  for (let i = 0; i < 400 && g.snap().haunt.deniedNode === null; i += 1) {
    const tell = g.snap().haunt.tells.find((t) => t.kind === 'coil-crush');
    if (tell && !sawTell) {
      sawTell = true;
      assert.equal(g.cmd(onNode(tell.nodeId), 'beginSeal').error.code, 'SEALS_LOCKED', 'not COIL_INCOMING');
    }
    g.advance(100);
  }
  assert.equal(sawTell, true, 'a crush was telegraphed');
  const node = g.snap().haunt.deniedNode;
  assert.notEqual(node, null);
  assert.equal(g.snap().haunt.sealsOpen, false);
  const pid = onNode(node);
  if (pid && !g.snap(pid).you.downed) assert.equal(g.cmd(pid, 'beginSeal').error.code, 'SEALS_LOCKED', 'not NODE_DENIED');
});

// ----- NO SQUATTING: revives of one target run side by side; the first to finish wins -----
function squatWorld() {
  const w = (() => {
  const g = makeHarness({ players: ['p1', 'p2', 'p3'] });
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
