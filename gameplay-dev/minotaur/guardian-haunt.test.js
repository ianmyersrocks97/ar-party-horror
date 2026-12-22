'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const G = require('./guardian-haunt.js');
const { mixSeed32 } = require('./haunt-kit.js');

const hash = (x) => crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const EQUIV_N = Math.max(50, Number(process.env.GUARDIAN_EQUIV_N) || 50);

// ----------------------------------------------------------------------------------------------- harness
function makeHarness(opts = {}) {
  const startAt = opts.startAt ?? 1000;
  const h = G.createGuardianHaunt(Object.assign({ roomId: 'minotaur-room-a', seed: 42, startAt, matchNonce: 11 }, opts.engine || {}));
  const ids = opts.players || ['p1', 'p2'];
  for (const id of ids) h.addPlayer({ id, name: id.toUpperCase() });
  let now = startAt;
  let seq = 0;
  const cmd = (pid, type, fields = {}) => h.dispatch(pid, Object.assign({ type, commandId: `cmd-${++seq}`, stopGeneration: h.getStopGeneration() }, fields), now);
  const advance = (ms) => { now += ms; h.advanceTo(now); };
  const snap = (pid = null) => h.getSnapshot(pid);
  const g = { h, cmd, advance, snap, getNow: () => now, setNow: (t) => { now = t; }, nextId: () => `cmd-${++seq}` };

  // Path over non-forbidden nodes that never STEPS ONTO an intact web (except as the destination).
  g.route = (from, to) => {
    if (from === to) return [];
    const graph = h.getGraph();
    const webbed = new Set(snap().haunt.webs.filter((w) => w.state === 'intact').map((w) => w.nodeId));
    const prev = new Map([[from, null]]);
    const q = [from];
    while (q.length) {
      const c = q.shift();
      for (const n of graph.get(c).connections) {
        if (graph.get(n).forbidden || prev.has(n)) continue;
        if (webbed.has(n) && n !== to) continue;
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
  g.cutWeb = (pid, webId) => {
    const b = cmd(pid, 'beginCutWeb', { webId });
    assert.equal(b.ok, true, `beginCutWeb ${webId}: ${JSON.stringify(b)}`);
    advance(1000);
    assert.equal(cmd(pid, 'holdAck', { channelId: b.channelId }).ok, true);
    advance(1000);
    const f = cmd(pid, 'finishCutWeb', { channelId: b.channelId });
    assert.equal(f.ok, true, `finishCutWeb ${webId}: ${JSON.stringify(f)}`);
    return f;
  };
  return g;
}

function tweak(g, fn) {
  const cp = g.h.checkpoint();
  fn(cp);
  g.h.restore(cp);
}
// Freeze aggression so a scripted scenario is deterministic (enemy moves/attacks, Talos cadence, refills pushed far away).
function quiet(g, o = {}) {
  tweak(g, (cp) => {
    const far = cp.vt + 1e9;
    for (const e of cp.enemies) { e.nextMoveAt = far; e.nextAttackAt = far; }
    cp.attacks = [];
    if (o.boss !== false) { cp.boss.cycleAt = far; cp.boss.pending = null; cp.boss.announced = false; }
    if (o.refill !== false && cp.round.refillAt !== null) cp.round.refillAt = far;
  });
}
const killAll = (g) => tweak(g, (cp) => { for (const e of cp.enemies) { e.dead = true; e.hp = 0; } });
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

// Kill every live enemy with REAL strikes (frozen enemies stay put): walk to an unwebbed node within one hop, strike until dead.
function strikeDown(g, pid, stop = () => false) {
  for (let guard = 0; guard < 80; guard += 1) {
    const live = aliveEnemies(g);
    if (!live.length || stop()) return;
    const e = live[0];
    const graph = g.h.getGraph();
    const here = g.snap(pid).you.nodeId;
    const webbed = new Set(g.snap().haunt.webs.filter((w) => w.state === 'intact').map((w) => w.nodeId));
    const near = (n) => n === e.nodeId || graph.get(n).connections.includes(e.nodeId);
    if (!near(here)) {
      const goal = Array.from(graph.values()).filter((n) => !n.forbidden && !webbed.has(n.id) && near(n.id))
        .sort((a, b) => g.route(here, a.id).length - g.route(here, b.id).length)[0];
      g.walkTo(pid, goal.id);
    }
    const r = g.cmd(pid, 'strike', { targetId: e.id });
    if (!r.ok) {
      assert.equal(r.error.code, 'COOLDOWN', JSON.stringify(r));
    }
    g.advance(1000);
  }
  assert.fail('could not clear enemies');
}

function toBreather1(g, pid = 'p1') {
  g.cutWeb(pid, 'web-1');
  strikeDown(g, pid);
  g.advance(1);
  assert.equal(g.h.getPhase(), 'BREATHER_1');
}
function toR2(g, pid = 'p1') {
  toBreather1(g, pid);
  assert.equal(g.cmd(hostOf(g), 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R2');
  quiet(g);
}
// Clear wave one with real strikes; the engine spawns wave two (web-2, spider, Talos) the moment wave one is down.
function toWaveTwo(g, pid = 'p1', o = {}) {
  strikeDown(g, pid, () => g.snap().haunt.webs[1].state === 'intact');
  assert.equal(g.snap().haunt.webs.find((w) => w.id === 'web-2').state, 'intact');
  quiet(g, o);
}
function toBreather2(g, pid = 'p1') {
  toWaveTwo(g, pid);
  g.walkTo(pid, 'hall');
  g.cutWeb(pid, 'web-2');
  strikeDown(g, pid);
  g.advance(1);
  assert.equal(g.h.getPhase(), 'BREATHER_2');
}
function toR3(g, pid = 'p1', o = {}) {
  toR2(g, pid);
  toBreather2(g, pid);
  assert.equal(g.cmd(hostOf(g), 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R3');
  if (o.quiet !== false) quiet(g, o.quietOpts || {});
  return g;
}
// R3 with every cut made and the name spoken (still at hall for everyone not moved).
function toNameSpoken(g, o = {}) {
  toR3(g, 'p1', o);
  g.walkTo('p1', 'corner-a');
  g.cutWeb('p1', 'web-3');
  g.walkTo('p1', 'spine');
  const r = g.cmd('p1', 'speakTrueName');
  assert.equal(r.ok, true, JSON.stringify(r));
  return g;
}
// Dodge draws are a counter-based server stream: pin the NEXT draw to a hit (>= .5) or a dodge (< .05) so timing tests never flake.
const drawAt = (cp, n) => mixSeed32(mixSeed32(cp.opts.seed, cp.opts.matchNonce), n) / 4294967296;
function pinDraw(g, dodge) {
  tweak(g, (cp) => {
    let n = cp.dodgeN;
    while (dodge ? drawAt(cp, n + 1) >= 0.05 : drawAt(cp, n + 1) < 0.5) n += 1;
    cp.dodgeN = n;
  });
}
const sure = (g, pid, target = 'talos') => { pinDraw(g, false); return g.cmd(pid, 'strike', { targetId: target }); };
// A scripted enemy attack on pid (the enemy is moved onto that node so the hit is in range).
function injectHit(g, pid, o = {}) {
  tweak(g, (cp) => {
    const e = cp.enemies.find((x) => !x.dead);
    const p = cp.players.find((x) => x.id === pid);
    e.nodeId = p.nodeId;
    cp.atkN += 1;
    cp.attacks.push({ id: `atk-${cp.atkN}`, kind: 'spiderling-bite', sourceId: e.id, targetId: pid, targetNode: p.nodeId, damage: o.damage ?? 10, tellMs: 1000, startedAt: cp.vt, hitAt: cp.vt + (o.inMs ?? 10), gen: cp.stopGeneration });
  });
}
// Strike Talos until it falls (retrying dodges); returns the pid that crossed the threshold.
function strikeUntilFall(g, pid) {
  for (let guard = 0; guard < 30; guard += 1) {
    const r = g.cmd(pid, 'strike', { targetId: 'talos' });
    if (r.ok && r.fell) return pid;
    if (!r.ok && r.error.code === 'GUARDIAN_DOWN') return pid;
    g.advance(1000);
  }
  assert.fail('guardian never fell');
}
// One successful (non-dodged) Talos strike by pid.
function landStrike(g, pid) {
  for (let guard = 0; guard < 30; guard += 1) {
    const r = g.cmd(pid, 'strike', { targetId: 'talos' });
    if (r.ok && !r.dodged) return r;
    g.advance(1000);
  }
  assert.fail('no strike landed');
}
// Multiplayer R3 up to a fall: p1 contributes, p2 crosses the threshold (so p2 is the Striker and p1 may wipe).
function toFall(g) {
  toNameSpoken(g);
  g.walkTo('p2', 'spine');
  assert.equal(sure(g, 'p1').damage, 20);
  g.advance(1000);
  assert.equal(sure(g, 'p1').damage, 20);
  g.advance(1000);
  const r = sure(g, 'p2');
  assert.equal(r.fell, true, JSON.stringify(r));
  g.walkTo('p1', 'mouth');
  return g;
}
const fallLeft = (g) => g.snap().haunt.boss.suppressionRemainingMs;

// ----------------------------------------------------------------------------------------------- 1. exports, locks, lobby, begin, PREP
test('exports: engine surface, owner locks and slice ids', () => {
  assert.equal(G.SCENARIO_ID, 'H7-03.guardian-wakes');
  assert.equal(typeof G.createGuardianHaunt, 'function');
  assert.equal(G.createHaunt, G.createGuardianHaunt);
  assert.equal(G.MIN_PLAYERS, 1);
  assert.equal(G.SANDBOX_MIN_PLAYERS, 2);
  assert.equal(G.BOSS_HP_PARTY, 200);
  assert.equal(G.BOSS_HP_SOLO, 100);
  assert.equal(G.BOSS_DAMAGE, 20);
  assert.equal(G.SUPPRESS_DAMAGE, 50);
  assert.equal(G.SUPPRESS_WINDOW_MS, 5000);
  assert.equal(G.SUPPRESSED_DURATION_MS, 12000);
  assert.equal(G.WEB_CUT_MS, 2000);
  assert.equal(G.WIPE_MS, 3000);
  assert.equal(G.HOLD_LEASE_MS, 1500);
  assert.equal(G.BREATHER_MS, 45000);
  assert.deepEqual(G.WEB_NODES, { 'web-1': 'hall-fork', 'web-2': 'corner-a', 'web-3': 'corner-b' });
  assert.equal(G.WIPE_NODE, 'mouth');
  assert.equal(G.NAME_NODE, 'spine');
  for (const k of ['join', 'leave', 'setConnected', 'advanceTo', 'command', 'snapshot', 'checkpoint', 'restore', 'expireSeat', 'expireSeats', 'phase']) {
    assert.equal(typeof makeHarness().h[k], 'function', k);
  }
});

test('lobby: solo notice before begin, boss HP 100 solo / 200 party', () => {
  const solo = makeHarness({ players: ['p1'] });
  assert.equal(solo.snap('p1').haunt.soloNotice, 'solo: hard');
  assert.equal(solo.snap('p1').haunt.soloHard, true);
  const b = solo.cmd('p1', 'begin');
  assert.equal(b.ok, true);
  assert.equal(b.bossHpMax, 100);
  assert.equal(b.soloNotice, 'solo: hard');
  assert.equal(solo.h.getPhase(), 'PREP');
  const party = makeHarness();
  assert.equal(party.snap('p1').haunt.soloNotice, null);
  const pb = party.cmd('p1', 'begin');
  assert.equal(pb.bossHpMax, 200);
  assert.equal(pb.soloNotice, null);
  assert.equal(party.snap('p1').haunt.boss.maxHp, 200);
});

test('begin / start error codes and host-only gates', () => {
  const g = makeHarness();
  assert.equal(g.cmd('p2', 'begin').error.code, 'NOT_HOST');
  assert.equal(g.cmd('p1', 'start').error.code, 'NOT_HOST' === 'x' ? '' : 'WRONG_PHASE');
  g.h.setConnected('p2', false, g.getNow());
  assert.equal(g.cmd('p1', 'begin').error.code, 'SEATS_NOT_CONNECTED');
  g.h.setConnected('p2', true, g.getNow());
  assert.equal(g.cmd('p1', 'begin').ok, true);
  assert.equal(g.cmd('p1', 'begin').error.code, 'WRONG_PHASE');
  assert.equal(g.cmd('p2', 'start').error.code, 'NOT_HOST');
  g.h.setConnected('p2', false, g.getNow());
  assert.equal(g.cmd('p1', 'start').error.code, 'SEATS_NOT_CONNECTED');
  g.h.setConnected('p2', true, g.getNow());
  assert.equal(g.cmd('p1', 'start').ok, true);
  assert.equal(g.h.addPlayer({ id: 'p9' }).error.code, 'HAUNT_STARTED');
});

test('begin with no seats cannot happen and a ninth seat is refused', () => {
  const g = makeHarness({ players: [] });
  assert.equal(g.h.addPlayer({ id: '' }).error.code, 'INVALID_PLAYER');
  const full = makeHarness({ players: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] });
  assert.equal(full.h.addPlayer({ id: 'i' }).error.code, 'FULL');
  assert.equal(makeHarness({ players: ['a'] }).h.addPlayer({ id: 'a' }).error.code, 'DUPLICATE_PLAYER');
});

test('PREP: movement and the portable D286, with every item error code', () => {
  const g = makeHarness();
  assert.equal(g.cmd('p1', 'move', { toNodeId: 'hall-fork' }).error.code, 'NOT_STARTED');
  assert.equal(g.cmd('p1', 'pickupItem', { itemId: G.ITEM_ID }).error.code, 'NOT_STARTED');
  g.cmd('p1', 'begin');
  assert.deepEqual(g.snap().haunt.items, [{ typeId: 'D286', label: "Athena's Shuttle", nodeId: 'hall', carried: false }]);
  assert.equal(g.cmd('p1', 'pickupItem', { itemId: 'nope' }).error.code, 'UNKNOWN_ITEM');
  assert.equal(g.cmd('p1', 'pickupItem', {}).error.code, 'INVALID_COMMAND');
  g.walkTo('p1', 'hall-fork');
  assert.equal(g.cmd('p1', 'pickupItem', { itemId: G.ITEM_ID }).error.code, 'WRONG_NODE');
  g.walkTo('p1', 'hall');
  assert.equal(g.cmd('p1', 'pickupItem', { itemId: G.ITEM_ID }).ok, true);
  assert.equal(g.cmd('p2', 'pickupItem', { itemId: G.ITEM_ID }).error.code, 'ITEM_NOT_STAGED');
  assert.equal(g.cmd('p2', 'dropItem', { itemId: G.ITEM_ID }).error.code, 'ITEM_NOT_CARRIED');
  assert.equal(g.cmd('p1', 'dropItem', {}).error.code, 'INVALID_COMMAND');
  assert.equal(g.cmd('p1', 'dropItem', { itemId: G.ITEM_ID }).ok, true);
  assert.equal(g.cmd('p2', 'pickupItem', { itemId: G.ITEM_ID }).ok, true);
  assert.equal(g.cmd('p1', 'move', { toNodeId: 'tribute-door' }).error.code, 'NOT_ADJACENT');
  assert.equal(g.cmd('p1', 'move', { toNodeId: 'nowhere' }).error.code, 'UNKNOWN_NODE');
  assert.equal(g.cmd('p1', 'move', {}).error.code, 'INVALID_COMMAND');
  g.walkTo('p1', 'spine');
  assert.equal(g.cmd('p1', 'move', { toNodeId: 'stairwell' }).error.code, 'FORBIDDEN_NODE');
  assert.equal(g.cmd('p1', 'move', { toNodeId: 'sealed' }).error.code, 'FORBIDDEN_NODE');
});

test('PREP: a seat that expires rebuilds a fresh lobby (fresh nonce, no replay cache, stop generation bumped)', () => {
  const g = makeHarness({ players: ['p1', 'p2', 'p3'] });
  g.cmd('p1', 'begin');
  const before = g.h.checkpoint();
  const gen = g.h.getStopGeneration();
  const fixed = { type: 'move', commandId: 'dup-1', stopGeneration: gen, toNodeId: 'hall-fork' };
  assert.equal(g.h.dispatch('p2', fixed, g.getNow()).ok, true);
  g.h.setConnected('p3', false, g.getNow());
  const out = g.h.expireSeats(['p3'], g.getNow());
  assert.equal(out.expired, true);
  assert.equal(g.h.getPhase(), 'LOBBY');
  const after = g.h.checkpoint();
  assert.notEqual(after.opts.matchNonce, before.opts.matchNonce);
  assert.equal(after.seen.length, 0);
  assert.equal(after.players.length, 2);
  assert.deepEqual(after.players.map((p) => [p.id, p.nodeId]), [['p1', 'hall'], ['p2', 'hall-fork']]);
  assert.equal(g.h.getStopGeneration(), gen + 1);
  assert.equal(g.h.dispatch('p2', fixed, g.getNow()).error.code, 'STALE_GENERATION');
  assert.equal(g.h.getHost(), 'p1');
  assert.equal(g.cmd('p1', 'begin').ok, true);
  // everyone gone: an empty lobby
  const e = makeHarness({ players: ['p1'] });
  e.cmd('p1', 'begin');
  e.h.setConnected('p1', false, e.getNow());
  e.h.expireSeats(['p1'], e.getNow());
  assert.equal(e.h.getPhase(), 'LOBBY');
  assert.equal(e.snap().players.length, 0);
  assert.equal(e.h.getHost(), null);
});

// ----------------------------------------------------------------------------------------------- 2. R1
test('R1: three spiderlings spawn in the repeating corner-a, corner-b, spine order with public serials; web-1 spun', () => {
  const g = makeHarness();
  startR1(g, { quiet: false });
  const s = g.snap('p1');
  assert.deepEqual(s.haunt.enemies.map((e) => [e.id, e.kind, e.nodeId, e.health]), [
    ['spiderling-1', 'spiderling', 'corner-a', 20], ['spiderling-2', 'spiderling', 'corner-b', 20], ['spiderling-3', 'spiderling', 'spine', 20],
  ]);
  assert.equal(s.haunt.webs.find((w) => w.id === 'web-1').state, 'intact');
  assert.equal(s.haunt.webs.find((w) => w.id === 'web-2').state, 'absent');
  assert.equal(s.you.nodeId, 'hall');
  assert.equal(s.you.hp, 100);
  assert.equal(s.you.sanity, 100);
  assert.equal(s.haunt.boss.present, false);
});

test('R1: clear needs all spiderlings dead AND web-1 cut (neither alone, and a bypass route does not count)', () => {
  const g = makeHarness();
  startR1(g);
  strikeDown(g, 'p1'); // bypass: walks hall -> corner-a -> corner-b -> spine without ever cutting web-1
  g.advance(1);
  assert.equal(g.h.getPhase(), 'R1');
  assert.equal(g.snap().haunt.webs[0].state, 'intact');
  g.walkTo('p1', 'hall');
  g.cutWeb('p1', 'web-1');
  g.advance(1);
  assert.equal(g.h.getPhase(), 'BREATHER_1');
  const g2 = makeHarness();
  startR1(g2);
  g2.cutWeb('p1', 'web-1');
  g2.advance(1);
  assert.equal(g2.h.getPhase(), 'R1', 'web alone does not clear');
});

test('webs: step one edge onto a web, retreat only to the entry, cut from the near side, NODE_WEBBED on through travel', () => {
  const g = makeHarness();
  startR1(g);
  assert.equal(g.cmd('p1', 'move', { toNodeId: 'hall-fork' }).ok, true); // enter the web node (one edge from an open node)
  assert.equal(g.snap('p1').you.webEntry, 'hall');
  assert.equal(g.cmd('p1', 'move', { toNodeId: 'spine' }).error.code, 'NODE_WEBBED');
  assert.equal(g.cmd('p1', 'move', { toNodeId: 'tribute-door' }).error.code, 'NODE_WEBBED');
  assert.equal(g.cmd('p1', 'strike', { targetId: 'spiderling-3' }).error.code, 'NODE_WEBBED');
  assert.equal(g.cmd('p1', 'move', { toNodeId: 'hall' }).ok, true);
  assert.equal(g.snap('p1').you.webEntry, null);
  // hall -> corner-a -> hall-fork is not adjacent: hand cutting works from hall (near side) without standing on the web
  assert.equal(g.cmd('p2', 'beginCutWeb', { webId: 'web-1' }).ok, true);
  g.walkTo('p1', 'corner-a');
  assert.equal(g.cmd('p1', 'beginCutWeb', { webId: 'web-1' }).error.code, 'NOT_NEAR_WEB');
  assert.equal(g.cmd('p1', 'beginCutWeb', { webId: 'web-2' }).error.code, 'WEB_NOT_INTACT');
  assert.equal(g.cmd('p1', 'beginCutWeb', { webId: 'web-9' }).error.code, 'INVALID_COMMAND');
  assert.equal(g.cmd('p1', 'beginCutWeb', {}).error.code, 'INVALID_COMMAND');
});

test('webs: a web may be cut while standing ON it and from either neighbour; the actor keeps their original node', () => {
  const g = makeHarness({ players: ['p1'] });
  startR1(g);
  g.cmd('p1', 'move', { toNodeId: 'hall-fork' });
  const r = g.cmd('p1', 'beginCutWeb', { webId: 'web-1' });
  assert.equal(r.ok, true);
  assert.equal(r.nodeId, 'hall-fork');
  g.advance(1000);
  g.cmd('p1', 'holdAck', { channelId: r.channelId });
  g.advance(1000);
  assert.equal(g.cmd('p1', 'finishCutWeb', { channelId: r.channelId }).ok, true);
  assert.equal(g.snap('p1').you.nodeId, 'hall-fork');
  assert.equal(g.snap('p1').you.webEntry, null);
  assert.equal(g.cmd('p1', 'move', { toNodeId: 'spine' }).ok, true);
});

test('webs: an occupant present when a web spawns may retreat to any open neighbour', () => {
  const g = makeHarness({ players: ['p1'] });
  startR1(g);
  killAll(g);
  g.cutWeb('p1', 'web-1');
  g.advance(1);
  g.cmd('p1', 'skipBreather');
  quiet(g);
  g.walkTo('p1', 'corner-a');
  killAll(g); // wave one down -> wave two spins web-2 at corner-a under the player's feet
  g.advance(1);
  assert.equal(g.snap().haunt.webs[1].state, 'intact');
  assert.equal(g.snap('p1').you.webEntry, null);
  assert.equal(g.cmd('p1', 'move', { toNodeId: 'corner-b' }).ok, true); // any open neighbour
});

test('webs: ONE cutter per web, an exclusive reservation; reserved shows publicly; a hold abandoned banks nothing', () => {
  const g = makeHarness();
  startR1(g);
  const a = g.cmd('p1', 'beginCutWeb', { webId: 'web-1' });
  assert.equal(a.ok, true);
  assert.equal(g.snap().haunt.webs[0].reserved, true);
  assert.equal(g.cmd('p2', 'beginCutWeb', { webId: 'web-1' }).error.code, 'WEB_RESERVED');
  g.advance(1000);
  g.cmd('p1', 'holdAck', { channelId: a.channelId });
  g.advance(900);
  assert.equal(g.cmd('p1', 'cancel', { channelId: a.channelId }).ok, true); // abandon 1.9 s in
  const b = g.cmd('p1', 'beginCutWeb', { webId: 'web-1' });
  assert.equal(b.ok, true);
  g.advance(1000);
  g.cmd('p1', 'holdAck', { channelId: b.channelId });
  assert.equal(g.cmd('p1', 'finishCutWeb', { channelId: b.channelId }).error.code, 'HOLD_TOO_SHORT', 'progress is not banked');
  g.advance(1000);
  assert.equal(g.cmd('p1', 'finishCutWeb', { channelId: b.channelId }).ok, true);
});

test('finishCutWeb / holdAck / cancel error codes (channelId required, stale, no hold, interrupted, wrong web state)', () => {
  const g = makeHarness();
  startR1(g);
  assert.equal(g.cmd('p1', 'finishCutWeb', { channelId: 'hold-1' }).error.code, 'NO_ACTIVE_HOLD');
  assert.equal(g.cmd('p1', 'holdAck', { channelId: 'hold-1' }).error.code, 'NO_ACTIVE_HOLD');
  assert.equal(g.cmd('p1', 'cancel', { channelId: 'hold-1' }).cancelled, false);
  const a = g.cmd('p1', 'beginCutWeb', { webId: 'web-1' });
  assert.equal(g.cmd('p1', 'finishCutWeb', {}).error.code, 'INVALID_COMMAND');
  assert.equal(g.cmd('p1', 'holdAck', {}).error.code, 'INVALID_COMMAND');
  assert.equal(g.cmd('p1', 'cancel', {}).error.code, 'INVALID_COMMAND');
  assert.equal(g.cmd('p1', 'finishCutWeb', { channelId: 'hold-99' }).error.code, 'STALE_CHANNEL');
  assert.equal(g.cmd('p1', 'holdAck', { channelId: 'hold-99' }).error.code, 'STALE_CHANNEL');
  assert.equal(g.cmd('p1', 'cancel', { channelId: 'hold-99' }).error.code, 'STALE_CHANNEL');
  assert.equal(g.cmd('p1', 'finishCutWeb', { channelId: a.channelId }).error.code, 'HOLD_TOO_SHORT');
  assert.equal(g.cmd('p1', 'cancel', { channelId: a.channelId }).ok, true);
  assert.equal(g.cmd('p1', 'finishWipe', { channelId: a.channelId }).error.code, 'WRONG_PHASE');
});

test('web cut is interrupted by moving away, by damage, and by a lapsed lease; an interrupted cut never completes', () => {
  const g = makeHarness();
  startR1(g);
  const a = g.cmd('p1', 'beginCutWeb', { webId: 'web-1' });
  g.cmd('p1', 'move', { toNodeId: 'corner-a' });
  assert.equal(g.snap('p1').you.hold, null);
  assert.equal(g.cmd('p1', 'finishCutWeb', { channelId: a.channelId }).error.code, 'NO_ACTIVE_HOLD');
  g.walkTo('p1', 'hall');
  const b = g.cmd('p1', 'beginCutWeb', { webId: 'web-1' });
  g.advance(1500); // no heartbeat: the lease lapses
  assert.equal(g.snap('p1').you.hold, null);
  assert.equal(g.cmd('p1', 'finishCutWeb', { channelId: b.channelId }).error.code, 'NO_ACTIVE_HOLD');
  assert.equal(g.snap().haunt.webs[0].state, 'intact');
  tweak(g, (cp) => { cp.attacks = [{ id: 'atk-90', kind: 'spiderling-bite', sourceId: 'spiderling-1', targetId: 'p1', targetNode: 'hall', damage: 10, tellMs: 1000, hitAt: cp.vt + 100, startedAt: cp.vt, gen: cp.stopGeneration }]; cp.enemies[0].nodeId = 'hall'; });
  const c = g.cmd('p1', 'beginCutWeb', { webId: 'web-1' });
  g.advance(100);
  assert.equal(g.snap('p1').you.hold, null, 'damage interrupts');
  assert.equal(g.cmd('p1', 'finishCutWeb', { channelId: c.channelId }).error.code, 'NO_ACTIVE_HOLD');
});

test('breather: full heal, positions, cuts and spent charges retained', () => {
  const g = makeHarness({ players: ['p1'] });
  g.cmd('p1', 'begin');
  g.cmd('p1', 'pickupItem', { itemId: G.ITEM_ID });
  g.cmd('p1', 'start');
  quiet(g);
  g.cmd('p1', 'move', { toNodeId: 'hall-fork' });
  assert.equal(g.cmd('p1', 'useItem', { itemId: G.ITEM_ID }).ok, true);
  assert.equal(g.snap('p1').you.sanity, 90);
  strikeDown(g, 'p1');
  g.advance(1);
  assert.equal(g.h.getPhase(), 'BREATHER_1');
  const s = g.snap('p1');
  assert.equal(s.you.nodeId, 'corner-b');
  assert.equal(s.you.sanity, 100);
  assert.equal(s.you.hp, 100);
  assert.equal(s.haunt.webs[0].state, 'cut');
  assert.equal(s.you.items[0].usesLeft, 2);
  assert.equal(s.you.items[0].readyInMs > 0, true);
  assert.equal(s.haunt.breather.remainingMs > 0 && s.haunt.breather.remainingMs <= G.BREATHER_MS, true);
  assert.deepEqual(s.haunt.enemies, []);
  assert.equal(g.cmd('p1', 'strike', { targetId: 'spiderling-1' }).error.code, 'WRONG_PHASE');
  g.advance(G.BREATHER_MS);
  assert.equal(g.h.getPhase(), 'R2');
  assert.equal(g.snap('p1').you.nodeId, 'corner-b');
});

// ----------------------------------------------------------------------------------------------- 3. R2
test('R2: wave one is two spiderlings; wave two (the moment wave one clears) adds two more, web-2, a spider at corner-b and Talos at tribute-door', () => {
  const g = makeHarness();
  startR1(g);
  toR2(g);
  assert.deepEqual(aliveEnemies(g).map((e) => [e.kind, e.nodeId]), [['spiderling', 'corner-a'], ['spiderling', 'corner-b']]);
  const s0 = g.snap();
  assert.equal(s0.haunt.boss.present, false);
  assert.equal(s0.haunt.webs.find((w) => w.id === 'web-2').state, 'absent');
  assert.equal(s0.haunt.wave.index, 1);
  toWaveTwo(g);
  const s = g.snap();
  assert.equal(s.haunt.wave.index, 2);
  assert.deepEqual(aliveEnemies(g).map((e) => [e.kind, e.nodeId]), [['spiderling', 'spine'], ['spiderling', 'corner-a'], ['spider', 'corner-b']]);
  assert.equal(s.haunt.webs.find((w) => w.id === 'web-2').state, 'intact');
  assert.equal(s.haunt.webs.find((w) => w.id === 'web-3').state, 'absent', 'the delayed third web is omitted in R2');
  assert.equal(s.haunt.boss.present, true);
  assert.equal(s.haunt.boss.nodeId, 'tribute-door');
  assert.equal(s.haunt.boss.invulnerable, true);
  assert.equal(s.haunt.spawnSerial, 8);
});

test('R2: clear needs four spiderlings + the spider dead AND web-2 cut; Talos is invulnerable', () => {
  const g = makeHarness();
  startR1(g);
  toR2(g);
  toWaveTwo(g);
  strikeDown(g, 'p1');
  g.advance(1);
  assert.equal(g.h.getPhase(), 'R2', 'all dead but web-2 uncut');
  g.walkTo('p1', 'hall');
  g.cutWeb('p1', 'web-2');
  g.advance(1);
  assert.equal(g.h.getPhase(), 'BREATHER_2');
  const h = makeHarness();
  startR1(h);
  toR2(h);
  toWaveTwo(h);
  h.walkTo('p1', 'hall');
  h.cutWeb('p1', 'web-2');
  h.advance(1);
  assert.equal(h.h.getPhase(), 'R2', 'web cut but enemies alive');
  h.walkTo('p1', 'hall-fork');
  assert.equal(h.cmd('p1', 'strike', { targetId: 'talos' }).error.code, 'TALOS_INVULNERABLE');
  assert.equal(h.cmd('p1', 'speakTrueName').error.code, 'WRONG_PHASE');
});

test('R2 can clear in under 30 s of play with live enemies (solo)', () => {
  const g = makeHarness({ players: ['p1'] });
  startR1(g);
  g.cutWeb('p1', 'web-1');
  strikeDown(g, 'p1'); // R1 quiet
  g.advance(1);
  g.cmd('p1', 'skipBreather');
  assert.equal(g.h.getPhase(), 'R2');
  const t0 = g.h.getNow();
  for (let guard = 0; guard < 12 && g.h.getPhase() === 'R2'; guard += 1) {
    strikeDown(g, 'p1'); // wave one, then wave two (live enemies move and bite)
    if (g.h.getPhase() !== 'R2') break;
    if (g.snap().haunt.webs[1].state === 'intact' && !aliveEnemies(g).length) {
      g.walkTo('p1', 'hall');
      const b = g.cmd('p1', 'beginCutWeb', { webId: 'web-2' });
      if (b.ok) {
        g.advance(1000);
        g.cmd('p1', 'holdAck', { channelId: b.channelId });
        g.advance(1000);
        g.cmd('p1', 'finishCutWeb', { channelId: b.channelId });
      }
    }
  }
  assert.equal(g.h.getPhase(), 'BREATHER_2');
  assert.equal(g.h.getNow() - t0 < 30000, true, `took ${g.h.getNow() - t0} ms`);
});

test('Talos blocks entry to tribute-door only while upright there; never blocks the exit', () => {
  const g = makeHarness({ players: ['p1'] });
  startR1(g);
  toR2(g);
  toWaveTwo(g);
  g.walkTo('p1', 'hall-fork');
  assert.equal(g.cmd('p1', 'move', { toNodeId: 'tribute-door' }).error.code, 'NODE_BLOCKED');
  tweak(g, (cp) => { cp.boss.nodeId = 'spine'; });
  assert.equal(g.cmd('p1', 'move', { toNodeId: 'tribute-door' }).ok, true);
  tweak(g, (cp) => { cp.boss.nodeId = 'tribute-door'; });
  assert.equal(g.cmd('p1', 'move', { toNodeId: 'hall-fork' }).ok, true, 'exit is never denied');
  tweak(g, (cp) => { cp.boss.state = 'FALLEN'; cp.boss.fall = { id: 'fall-1', startAt: cp.vt, endAt: cp.vt + 12000, strikerId: 'p1', wipePid: null, resolved: false }; });
  assert.equal(g.cmd('p1', 'move', { toNodeId: 'tribute-door' }).ok, true, 'a fallen Talos blocks nothing');
});

test('Talos cadence: GUARDIAN_STEP at 6500 locks a target, steps one hop at 8000 and deals no damage; the next cycle STONE_GRIND is a dodgeable 20 hit', () => {
  const g = makeHarness({ players: ['p1'] });
  startR1(g);
  toR2(g);
  toWaveTwo(g, 'p1', { boss: false });
  const t0 = g.h.getNow();
  g.walkTo('p1', 'hall');
  assert.equal(g.snap().haunt.boss.present, true);
  const cycle0 = g.snap().haunt.boss;
  assert.equal(cycle0.tell, null);
  const spawnAt = g.h.checkpoint().boss.cycleAt;
  g.advance(spawnAt + 6500 - g.h.getNow() - 1);
  assert.equal(g.snap().haunt.boss.tell, null);
  g.advance(1);
  let tell = g.snap().haunt.boss.tell;
  assert.equal(tell.code, 'GUARDIAN_STEP');
  assert.equal(tell.targetId, 'p1');
  assert.equal(tell.targetNodeId, 'hall');
  assert.equal(tell.hitInMs, 1500);
  assert.equal(g.snap().haunt.tells.length, 0, 'a step is not an attack');
  g.advance(1500);
  assert.equal(g.snap().haunt.boss.nodeId, 'hall-fork');
  assert.equal(g.snap('p1').you.hp, 100, 'a step deals no damage');
  g.advance(6500);
  tell = g.snap().haunt.boss.tell;
  assert.equal(tell.code, 'STONE_GRIND');
  assert.equal(g.snap().haunt.tells.length, 1);
  assert.equal(g.snap().haunt.tells[0].hitInMs, 1500);
  g.advance(1499);
  assert.equal(g.snap('p1').you.hp, 100);
  g.advance(1);
  assert.equal(g.snap('p1').you.hp, 80, 'grind hits for 20');
  assert.equal(g.snap().haunt.boss.nodeId, 'hall-fork', 'step and swing are mutually exclusive');
  assert.equal(t0 < g.h.getNow(), true);
});

test('STONE_GRIND: sidestep in the last 500 ms evades it; too early is refused; moving off the locked node also evades', () => {
  const mk = () => {
    const g = makeHarness({ players: ['p1'] });
    startR1(g);
    toR2(g);
    toWaveTwo(g, 'p1', { boss: false });
    g.walkTo('p1', 'hall');
    tweak(g, (cp) => { cp.boss.nodeId = 'hall-fork'; cp.boss.cycleAt = cp.vt - 6500; });
    return g;
  };
  const a = mk();
  assert.equal(a.cmd('p1', 'sidestep').error.code, 'NO_CHARGE');
  a.advance(0);
  a.advance(1); // announce due now (cycleAt+6500 == vt)
  assert.equal(a.snap().haunt.boss.tell.code, 'STONE_GRIND');
  assert.equal(a.cmd('p1', 'sidestep').error.code, 'SIDESTEP_TOO_EARLY');
  a.advance(999);
  assert.equal(a.cmd('p1', 'sidestep').ok, true);
  assert.equal(a.snap().haunt.boss.tell, null);
  const cycleAt = a.h.checkpoint().boss.cycleAt;
  assert.equal(a.cmd('p1', 'allStop').ok, true);
  assert.equal(a.cmd('p1', 'resume').ok, true);
  assert.equal(a.snap().haunt.boss.tell, null);
  assert.equal(a.snap().haunt.tells.some((tell) => tell.kind === 'stone-grind'), false);
  assert.equal(a.h.checkpoint().boss.cycleAt, cycleAt);
  a.advance(600);
  assert.equal(a.h.checkpoint().boss.cycleAt, cycleAt + G.TALOS_CYCLE_MS);
  assert.equal(a.snap('p1').you.hp, 100);
  const b = mk();
  b.advance(1);
  b.cmd('p1', 'move', { toNodeId: 'corner-a' });
  b.advance(1500);
  assert.equal(b.snap('p1').you.hp, 100, 'target left the locked node');
});

test('Talos skips its announcement when no able target exists but the 8000 ms cycle keeps rolling', () => {
  const g = makeHarness();
  startR1(g);
  toR2(g);
  toWaveTwo(g, 'p1', { boss: false });
  g.cmd('p1', 'trackingState', { state: 'lost' });
  g.cmd('p2', 'trackingState', { state: 'lost' });
  const spawnAt = g.h.checkpoint().boss.cycleAt;
  g.advance(spawnAt + 6500 - g.h.getNow() + 1000);
  assert.equal(g.snap().haunt.boss.tell, null);
  assert.equal(g.h.checkpoint().boss.announced, true);
  g.advance(spawnAt + 8000 - g.h.getNow());
  assert.equal(g.h.checkpoint().boss.cycleAt, spawnAt + 8000);
  assert.equal(g.snap().haunt.boss.nodeId, 'tribute-door');
});

test('spider: patrol step every 2000 ms toward the nearest able hero; strikes draw a dodge (25%), spiderlings never do', () => {
  const g = makeHarness({ players: ['p1'] });
  startR1(g);
  toR3(g, 'p1', { quiet: false });
  assert.equal(g.snap().haunt.enemies.find((e) => e.kind === 'spider').nodeId, 'corner-b');
  g.advance(1999);
  assert.equal(g.snap().haunt.enemies.find((e) => e.kind === 'spider').nodeId, 'corner-b');
  g.advance(1);
  assert.equal(g.snap().haunt.enemies.find((e) => e.kind === 'spider').nodeId, 'corner-a');
  quiet(g);
  const spider = g.snap().haunt.enemies.find((e) => e.kind === 'spider');
  const ling = g.snap().haunt.enemies.find((e) => e.kind === 'spiderling');
  g.walkTo('p1', 'corner-a');
  const d0 = g.h.getDirectorSnapshot().director.dodgeDraws;
  tweak(g, (cp) => { cp.enemies.find((e) => e.id === ling.id).nodeId = 'corner-a'; });
  assert.equal(g.cmd('p1', 'strike', { targetId: ling.id }).dead, true);
  assert.equal(g.h.getDirectorSnapshot().director.dodgeDraws, d0, 'no draw for a spiderling');
  g.advance(1000);
  pinDraw(g, true);
  const r = g.cmd('p1', 'strike', { targetId: spider.id });
  assert.equal(r.dodged, true);
  assert.equal(r.damage, 0);
  assert.equal(g.cmd('p1', 'strike', { targetId: spider.id }).error.code, 'COOLDOWN', 'a dodge still consumes the cooldown');
  g.advance(1000);
  assert.equal(sure(g, 'p1', spider.id).damage, 20);
  assert.equal(g.snap().haunt.enemies.find((e) => e.id === spider.id).health, 80);
});

test('enemy attack: first check at spawn+6000, locks pid and node, 1000 ms tell, then hits for 10 only if still there', () => {
  const g = makeHarness({ players: ['p1'] });
  startR1(g, { quiet: false });
  tweak(g, (cp) => {
    cp.enemies[0].nodeId = 'hall';
    for (const e of cp.enemies) e.nextMoveAt = 1e9;
    for (const e of cp.enemies.slice(1)) e.nextAttackAt = 1e9;
  });
  g.advance(5999);
  assert.equal(g.snap().haunt.tells.length, 0);
  g.advance(1);
  const t = g.snap().haunt.tells;
  assert.equal(t.length, 1);
  assert.equal(t[0].targetId, 'p1');
  assert.equal(t[0].hitInMs, 1000);
  assert.equal(t[0].kind, 'spiderling-bite');
  g.advance(1000);
  assert.equal(g.snap('p1').you.hp, 90);
  assert.equal(g.snap().haunt.tells.length, 0);
});

test('enemy hit rules: dead enemy, disconnected / downed target and a walked-away target take no damage (phantom hits)', () => {
  const g = makeHarness();
  startR1(g);
  injectHit(g, 'p1', { inMs: 500 });
  const id = g.h.checkpoint().attacks[0].sourceId;
  tweak(g, (cp) => { const e = cp.enemies.find((x) => x.id === id); e.dead = true; e.hp = 0; });
  g.advance(600);
  assert.equal(g.snap('p1').you.hp, 100, 'dead source: nothing lands');
  const h = makeHarness();
  startR1(h);
  injectHit(h, 'p2', { inMs: 500 });
  h.h.setConnected('p2', false, h.getNow());
  h.advance(600);
  h.h.setConnected('p2', true, h.getNow());
  assert.equal(h.snap('p2').you.hp, 100, 'a disconnect drops the outstanding attack');
  const k = makeHarness();
  startR1(k);
  injectHit(k, 'p1', { inMs: 500 });
  k.cmd('p1', 'move', { toNodeId: 'corner-a' });
  k.advance(600);
  assert.equal(k.snap('p1').you.hp, 100);
});

test('damage: 0 HP downs a hero; a downed hero cannot act; revive restores 50 HP and 0 Sanity after 3000 ms', () => {
  const g = makeHarness();
  startR1(g);
  tweak(g, (cp) => { cp.players[1].hp = 10; });
  injectHit(g, 'p2', { inMs: 100 });
  g.advance(100);
  assert.equal(g.snap().players.find((p) => p.id === 'p2').downed, true);
  assert.equal(g.cmd('p2', 'move', { toNodeId: 'hall-fork' }).error.code, 'PLAYER_DOWNED');
  assert.equal(g.cmd('p2', 'strike', { targetId: 'spiderling-1' }).error.code, 'PLAYER_DOWNED');
  assert.equal(g.cmd('p1', 'revive', { targetId: 'p1' }).error.code, 'NOT_DOWNED');
  assert.equal(g.cmd('p1', 'revive', { targetId: 'p2' }).ok, true);
  assert.equal(g.cmd('p1', 'revive', { targetId: 'p2' }).error.code, 'ALREADY_CHANNELLING');
  g.advance(2999);
  assert.equal(g.snap().players.find((p) => p.id === 'p2').downed, true);
  g.advance(1);
  assert.equal(g.snap().players.find((p) => p.id === 'p2').downed, false);
  assert.equal(g.snap('p2').you.hp, 50);
  assert.equal(g.snap('p2').you.sanity, 0);
});

test('revive: contention, range, cancelRevive, interruption by moving / damage, target disconnect', () => {
  const g = makeHarness({ players: ['p1', 'p2', 'p3'] });
  startR1(g);
  tweak(g, (cp) => { cp.players[2].hp = 10; });
  injectHit(g, 'p3', { inMs: 10 });
  g.advance(10);
  assert.equal(g.cmd('p1', 'revive', { targetId: 'p3' }).ok, true);
  assert.equal(g.cmd('p2', 'revive', { targetId: 'p3' }).ok, true); // revives are concurrent: a second reviver may join
  assert.equal(g.cmd('p2', 'cancelRevive').ok, true);
  assert.equal(g.cmd('p2', 'cancelRevive').error.code, 'NO_ACTIVE_REVIVE');
  assert.equal(g.cmd('p1', 'cancelRevive').ok, true);
  assert.equal(g.cmd('p1', 'revive', { targetId: 'p3' }).ok, true);
  g.cmd('p1', 'move', { toNodeId: 'corner-a' }); // one hop away is still in range ...
  assert.equal(g.snap('p1').you.revive, null, '... but moving interrupts the channel');
  g.cmd('p1', 'move', { toNodeId: 'hall' });
  assert.equal(g.cmd('p1', 'revive', { targetId: 'p3' }).ok, true);
  g.h.setConnected('p3', false, g.getNow());
  assert.equal(g.snap('p1').you.revive, null);
  g.h.setConnected('p3', true, g.getNow());
  g.walkTo('p2', 'hall-fork');
  g.cmd('p2', 'beginCutWeb', { webId: 'web-1' });
  assert.equal(g.cmd('p2', 'revive', { targetId: 'p3' }).error.code, 'ALREADY_CHANNELLING');
});

test('every channel starter reports ALREADY_CHANNELLING while the actor is busy (kit.isBusy is the single test)', () => {
  const g = makeHarness();
  startR1(g);
  g.cmd('p1', 'pickupItem', { itemId: G.ITEM_ID });
  tweak(g, (cp) => { cp.players[1].hp = 10; });
  injectHit(g, 'p2', { inMs: 10 });
  g.advance(10);
  const cut = g.cmd('p1', 'beginCutWeb', { webId: 'web-1' });
  assert.equal(cut.ok, true);
  assert.equal(g.cmd('p1', 'beginCutWeb', { webId: 'web-1' }).error.code, 'ALREADY_CHANNELLING');
  assert.equal(g.cmd('p1', 'revive', { targetId: 'p2' }).error.code, 'ALREADY_CHANNELLING');
  assert.equal(g.cmd('p1', 'strike', { targetId: 'spiderling-1' }).error.code, 'ALREADY_CHANNELLING');
  assert.equal(g.cmd('p1', 'sidestep').error.code, 'ALREADY_CHANNELLING');
  assert.equal(g.cmd('p1', 'useItem', { itemId: G.ITEM_ID }).error.code, 'ALREADY_CHANNELLING');
  assert.equal(g.cmd('p1', 'dropItem', { itemId: G.ITEM_ID }).error.code, 'ALREADY_CHANNELLING');
  assert.equal(g.cmd('p1', 'pickupItem', { itemId: 'x' }).error.code, 'ALREADY_CHANNELLING');
  g.cmd('p1', 'cancel', { channelId: cut.channelId });
  assert.equal(g.cmd('p1', 'revive', { targetId: 'p2' }).ok, true);
  assert.equal(g.cmd('p1', 'beginCutWeb', { webId: 'web-1' }).error.code, 'ALREADY_CHANNELLING', 'a revive is a channel too');
  assert.equal(g.cmd('p1', 'beginWipe').error.code, 'WRONG_PHASE');
});

// ----------------------------------------------------------------------------------------------- 4. D286
test('D286: current-node unweave, 10 Sanity, 20000 ms instance cooldown, 3 uses; adjacent use rejected; no separate unweaveWeb command', () => {
  const g = makeHarness();
  g.cmd('p1', 'begin');
  g.cmd('p1', 'pickupItem', { itemId: G.ITEM_ID });
  g.cmd('p1', 'start');
  quiet(g);
  assert.equal(g.cmd('p1', 'useItem', { itemId: G.ITEM_ID }).error.code, 'NOT_ON_WEB', 'at hall, adjacent to the web: rejected');
  assert.equal(g.cmd('p1', 'unweaveWeb', { itemId: G.ITEM_ID }).error.code, 'UNKNOWN_COMMAND');
  g.cmd('p1', 'move', { toNodeId: 'hall-fork' });
  assert.equal(g.cmd('p1', 'useItem', {}).error.code, 'INVALID_COMMAND');
  assert.equal(g.cmd('p1', 'useItem', { itemId: G.ITEM_ID, targetId: 'p2' }).error.code, 'INVALID_TARGET');
  assert.equal(g.cmd('p2', 'useItem', { itemId: G.ITEM_ID }).error.code, 'ITEM_NOT_OWNED');
  tweak(g, (cp) => { cp.players[0].sanity = 9; });
  assert.equal(g.cmd('p1', 'useItem', { itemId: G.ITEM_ID }).error.code, 'INSUFFICIENT_SANITY');
  tweak(g, (cp) => { cp.players[0].sanity = 10; });
  const r = g.cmd('p1', 'useItem', { itemId: G.ITEM_ID, targetId: 'p1' });
  assert.equal(r.ok, true);
  assert.equal(r.usesLeft, 2);
  assert.equal(g.snap('p1').you.sanity, 0);
  assert.equal(g.snap().haunt.webs[0].state, 'cut');
  assert.equal(g.cmd('p1', 'useItem', { itemId: G.ITEM_ID }).error.code, 'NOT_ON_WEB');
});

test('D286: cooldown survives a transfer and a round clear; spent charges are retained; ITEM_COOLDOWN then ITEM_SPENT', () => {
  const g = makeHarness();
  g.cmd('p1', 'begin');
  g.cmd('p1', 'pickupItem', { itemId: G.ITEM_ID });
  g.cmd('p1', 'start');
  quiet(g);
  g.cmd('p1', 'move', { toNodeId: 'hall-fork' });
  g.cmd('p1', 'useItem', { itemId: G.ITEM_ID });
  g.cmd('p1', 'move', { toNodeId: 'hall' });
  g.cmd('p1', 'dropItem', { itemId: G.ITEM_ID });
  assert.equal(g.cmd('p2', 'pickupItem', { itemId: G.ITEM_ID }).ok, true);
  const mine = g.snap('p2').you.items[0];
  assert.equal(mine.usesLeft, 2);
  assert.equal(mine.readyInMs > 0, true, 'the cooldown travels with the instance');
  strikeDown(g, 'p1');
  g.advance(1);
  g.cmd('p1', 'skipBreather');
  quiet(g);
  assert.equal(g.h.getPhase(), 'R2');
  toWaveTwo(g);
  g.walkTo('p2', 'corner-a');
  assert.equal(g.cmd('p2', 'move', { toNodeId: 'corner-a' }).error.code, 'NOT_ADJACENT');
  assert.equal(g.snap().haunt.webs[1].state, 'intact');
  const ready = g.snap('p2').you.items[0].readyInMs;
  assert.equal(ready > 0, true, 'cooldown deadline retained across the round clear');
  assert.equal(g.cmd('p2', 'useItem', { itemId: G.ITEM_ID }).error.code, 'ITEM_COOLDOWN');
  g.advance(ready);
  tweak(g, (cp) => { cp.items[0].usesLeft = 0; });
  assert.equal(g.cmd('p2', 'useItem', { itemId: G.ITEM_ID }).error.code, 'ITEM_SPENT');
  tweak(g, (cp) => { cp.items[0].usesLeft = 1; });
  assert.equal(g.cmd('p2', 'useItem', { itemId: G.ITEM_ID }).ok, true);
});

test('D286 contention: a web with a cutter is reserved for the shuttle; a shuttle cut leaves nothing for a late cutter', () => {
  const g = makeHarness();
  g.cmd('p1', 'begin');
  g.cmd('p1', 'pickupItem', { itemId: G.ITEM_ID });
  g.cmd('p1', 'start');
  quiet(g);
  g.cmd('p1', 'move', { toNodeId: 'hall-fork' });
  const b = g.cmd('p2', 'beginCutWeb', { webId: 'web-1' });
  assert.equal(b.ok, true);
  assert.equal(g.cmd('p1', 'useItem', { itemId: G.ITEM_ID }).error.code, 'WEB_RESERVED');
  g.cmd('p2', 'cancel', { channelId: b.channelId });
  assert.equal(g.cmd('p1', 'useItem', { itemId: G.ITEM_ID }).ok, true);
  assert.equal(g.cmd('p2', 'beginCutWeb', { webId: 'web-1' }).error.code, 'WEB_NOT_INTACT');
});

test('D286 is rejected in a breather and before the round; the dropped item is returned at the node when its seat expires', () => {
  const g = makeHarness({ players: ['p1', 'p2', 'p3'] });
  g.cmd('p1', 'begin');
  g.cmd('p3', 'pickupItem', { itemId: G.ITEM_ID });
  assert.equal(g.cmd('p3', 'useItem', { itemId: G.ITEM_ID }).error.code, 'WRONG_PHASE');
  g.cmd('p1', 'start');
  quiet(g);
  g.walkTo('p3', 'corner-a');
  g.h.setConnected('p3', false, g.getNow());
  g.h.expireSeats(['p3'], g.getNow());
  assert.deepEqual(g.snap().haunt.items, [{ typeId: 'D286', label: "Athena's Shuttle", nodeId: 'corner-a', carried: false }]);
});

// ----------------------------------------------------------------------------------------------- 5. R3 setup, support refill, name
test('R3 entry: web-3 at corner-b, a fresh spider, N spiderlings (N = party), Talos upright at tribute-door; earlier cuts retained', () => {
  const g = makeHarness();
  startR1(g);
  toR3(g, 'p1', { quiet: false });
  const s = g.snap();
  assert.deepEqual(s.haunt.webs.map((w) => w.state), ['cut', 'cut', 'intact']);
  assert.deepEqual(s.haunt.enemies.map((e) => e.kind), ['spider', 'spiderling', 'spiderling']);
  assert.equal(s.haunt.enemies[0].nodeId, 'corner-b');
  assert.equal(s.haunt.boss.present, true);
  assert.equal(s.haunt.boss.nodeId, 'tribute-door');
  assert.equal(s.haunt.boss.state, 'UP');
  assert.equal(s.haunt.boss.invulnerable, false);
  assert.equal(s.haunt.boss.maxHp, 200);
  assert.equal(s.haunt.nameSpoken, false);
  const solo = makeHarness({ players: ['p1'] });
  startR1(solo);
  toR3(solo, 'p1', { quiet: false });
  assert.deepEqual(solo.snap().haunt.enemies.map((e) => e.kind), ['spider', 'spiderling']);
  assert.equal(solo.snap().haunt.boss.maxHp, 100);
});

test('R3 support: refill to N every 30000 ms (never accumulates), skipped while Talos is down, never banked', () => {
  const g = makeHarness();
  startR1(g);
  toR3(g, 'p1', { quiet: false });
  quiet(g, { refill: false });
  const start = g.h.checkpoint().round.refillAt - 30000;
  const lings = () => g.snap().haunt.enemies.filter((e) => e.kind === 'spiderling').length;
  tweak(g, (cp) => { for (const e of cp.enemies) if (e.kind === 'spiderling') { e.dead = true; e.hp = 0; } });
  g.advance(start + 29999 - g.h.getNow());
  assert.equal(lings(), 0);
  g.advance(1);
  assert.equal(lings(), 2, 'refilled to N');
  quiet(g, { refill: false });
  g.advance(95000); // three more ticks with the live count already at N
  assert.equal(lings(), 2, 'no accumulation of missed waves');
  tweak(g, (cp) => {
    for (const e of cp.enemies) if (e.kind === 'spiderling') { e.dead = true; e.hp = 0; }
    cp.boss.state = 'FALLEN';
    cp.boss.fall = { id: 'fall-1', startAt: cp.vt, endAt: cp.vt + 1e9, strikerId: 'p1', wipePid: null, resolved: false };
  });
  const nextTick = g.h.checkpoint().round.refillAt;
  g.advance(nextTick - g.h.getNow());
  assert.equal(lings(), 0, 'a suppressed refill tick is skipped');
  tweak(g, (cp) => { cp.boss.state = 'UP'; cp.boss.fall = null; });
  g.advance(1);
  assert.equal(lings(), 0, 'the skipped tick is not banked');
  g.advance(30000);
  assert.equal(lings(), 2);
});

test('speakTrueName: node-bound tap with no argument and no text; every error code; a repeat is a no-op', () => {
  const g = makeHarness();
  startR1(g);
  assert.equal(g.cmd('p1', 'speakTrueName').error.code, 'WRONG_PHASE');
  toR3(g);
  assert.equal(g.cmd('p1', 'speakTrueName').error.code, 'WRONG_NODE');
  g.walkTo('p1', 'spine');
  assert.equal(g.cmd('p1', 'speakTrueName').error.code, 'WEBS_NOT_CUT');
  g.walkTo('p2', 'corner-a');
  g.cutWeb('p2', 'web-3');
  assert.equal(g.snap().haunt.nameSpoken, false);
  const r = g.cmd('p1', 'speakTrueName', { name: 'IGNORED-TEXT' });
  assert.equal(r.ok, true);
  assert.equal(r.nameSpoken, true);
  assert.equal(r.alreadySpoken, false);
  assert.equal(g.snap().haunt.nameSpoken, true);
  const again = g.cmd('p2', 'speakTrueName');
  assert.equal(again.error.code, 'WRONG_NODE');
  g.walkTo('p2', 'spine');
  const rep = g.cmd('p2', 'speakTrueName');
  assert.deepEqual([rep.ok, rep.alreadySpoken], [true, true]);
  assert.equal(g.h.getRecentLog(200).filter((e) => e.code === 'NAME_SPOKEN').length, 1, 'a repeat emits nothing');
  assert.equal(/IGNORED-TEXT/.test(JSON.stringify([g.snap('p1'), g.h.getLog(), g.h.checkpoint()])), false, 'no name text is ever stored');
});

test('speakTrueName needs an idle actor (busy -> ALREADY_CHANNELLING) and is rejected for a downed one', () => {
  const g = makeHarness();
  startR1(g);
  toR3(g);
  g.walkTo('p2', 'corner-a');
  g.cutWeb('p2', 'web-3');
  g.walkTo('p1', 'spine');
  g.walkTo('p2', 'spine');
  tweak(g, (cp) => { cp.players[1].hp = 10; });
  injectHit(g, 'p2', { inMs: 10 });
  g.advance(10);
  assert.equal(g.cmd('p2', 'speakTrueName').error.code, 'PLAYER_DOWNED');
  assert.equal(g.cmd('p1', 'revive', { targetId: 'p2' }).ok, true);
  assert.equal(g.cmd('p1', 'speakTrueName').error.code, 'ALREADY_CHANNELLING');
});

// ----------------------------------------------------------------------------------------------- 6. strikes, threshold, fall
test('Talos strikes: rejected before the name (no cooldown spent), counted after; range and dodge', () => {
  const g = makeHarness();
  startR1(g);
  toR3(g);
  g.walkTo('p1', 'hall-fork');
  assert.equal(g.cmd('p1', 'strike', { targetId: 'talos' }).error.code, 'NAME_NOT_SPOKEN');
  assert.equal(g.cmd('p1', 'strike', { targetId: 'talos' }).error.code, 'NAME_NOT_SPOKEN', 'a rejected strike spends no cooldown');
  const fresh = makeHarness();
  startR1(fresh);
  toNameSpoken(fresh);
  assert.equal(fresh.cmd('p1', 'strike', { targetId: 'talos' }).ok, true);
  fresh.walkTo('p2', 'hall');
  assert.equal(fresh.cmd('p2', 'strike', { targetId: 'talos' }).error.code, 'OUT_OF_RANGE');
  pinDraw(fresh, true);
  fresh.advance(1000);
  const d = fresh.cmd('p1', 'strike', { targetId: 'talos' });
  assert.equal(d.dodged, true);
  assert.equal(d.damage, 0);
  assert.equal(fresh.h.checkpoint().boss.hitWindow.length, 1, 'a dodged strike adds nothing to the window');
});

test('threshold: 50 damage in (now-5000, now]; the hit crossing 50 owns the stun; A 40 + B 20 -> B is the Striker', () => {
  const g = makeHarness();
  startR1(g);
  toNameSpoken(g);
  g.walkTo('p2', 'spine');
  assert.equal(sure(g, 'p1').fell, false);
  g.advance(1000);
  assert.equal(sure(g, 'p1').fell, false);
  g.advance(1000);
  const r = sure(g, 'p2');
  assert.equal(r.fell, true);
  assert.equal(g.snap().haunt.boss.strikerId, 'p2');
  assert.equal(g.snap().haunt.boss.state, 'FALLEN');
  assert.equal(g.snap().haunt.boss.fallen, true);
});

test('threshold window is exclusive at 5000 ms and inclusive at 4999; damage past zero HP counts in full; HP floors at 1', () => {
  const run = (ageMs) => {
    const g = makeHarness();
    startR1(g);
    toNameSpoken(g);
    tweak(g, (cp) => { cp.boss.hitWindow = [{ at: cp.vt - ageMs, pid: 'p2', amount: 30 }]; });
    return { g, r: sure(g, 'p1') };
  };
  const edge = run(5000);
  assert.equal(edge.r.fell, false, 'a hit exactly 5000 ms old is outside the window');
  assert.equal(edge.r.windowDamage, 20);
  const inside = run(4999);
  assert.equal(inside.r.fell, true);
  assert.equal(inside.g.snap().haunt.boss.strikerId, 'p1');
  const g = makeHarness();
  startR1(g);
  toNameSpoken(g);
  tweak(g, (cp) => { cp.boss.hp = 5; });
  const r = sure(g, 'p1');
  assert.equal(r.damage, 20);
  assert.equal(g.snap().haunt.boss.hp, 1);
  assert.equal(g.h.checkpoint().boss.hitWindow[0].amount, 20, 'the full 20 counts although HP could only drop 5');
  for (let i = 0; i < 4; i += 1) { g.advance(5001); assert.equal(sure(g, 'p1').fell, false); }
  assert.equal(g.snap().haunt.boss.hp, 1, 'no HP-only fall or win');
});

test('a fall: freezes position, cancels the tell and swing, rejects further boss damage, clears history, ends at trigger+12000 exclusive', () => {
  const g = makeHarness({ players: ['p1'] });
  startR1(g);
  toNameSpoken(g, { quietOpts: { boss: false } });
  tweak(g, (cp) => { cp.boss.nodeId = 'tribute-door'; });
  // park a Talos tell and grind attack, then drop him
  tweak(g, (cp) => {
    cp.atkN += 1;
    cp.attacks.push({ id: `atk-${cp.atkN}`, kind: 'stone-grind', sourceId: 'talos', targetId: 'p1', targetNode: 'spine', damage: 20, tellMs: 1500, startedAt: cp.vt, hitAt: cp.vt + 1400, gen: cp.stopGeneration });
    cp.boss.pending = { kind: 'grind', code: 'STONE_GRIND', targetId: 'p1', targetNode: 'spine', resolveAt: cp.vt + 1400, tellMs: 1500, atkId: `atk-${cp.atkN}` };
    cp.boss.cycleAt = cp.vt - 6600; cp.boss.announced = true;
  });
  const nodeBefore = g.snap().haunt.boss.nodeId;
  strikeUntilFall(g, 'p1');
  const fallAt = g.h.getNow();
  const s = g.snap();
  assert.equal(s.haunt.boss.tell, null);
  assert.equal(s.haunt.tells.filter((t) => t.sourceId === 'talos').length, 0);
  assert.equal(s.haunt.boss.nodeId, nodeBefore, 'position frozen');
  assert.equal(g.h.checkpoint().boss.hitWindow.length, 0, 'history cleared on trigger');
  assert.equal(g.cmd('p1', 'strike', { targetId: 'talos' }).error.code, 'GUARDIAN_DOWN');
  g.advance(1000);
  assert.equal(g.cmd('p1', 'strike', { targetId: 'talos' }).error.code, 'GUARDIAN_DOWN', 'boss damage while suppressed is rejected');
  assert.equal(g.snap().haunt.boss.suppressionRemainingMs, 11000, 'further damage never extends the deadline');
  g.advance(fallAt + 11999 - g.h.getNow());
  assert.equal(g.snap().haunt.boss.fallen, true);
  g.advance(1);
  assert.equal(g.snap().haunt.boss.state, 'UP');
  assert.equal(g.snap().haunt.boss.recoveries, 1);
});

test('hits during a fall do not pile on: a second threshold cannot stack; no 14000 ms suppression exists', () => {
  const g = makeHarness();
  startR1(g);
  toFall(g);
  assert.equal(G.SUPPRESSED_DURATION_MS, 12000);
  assert.equal(fallLeft(g), 12000);
  assert.equal(g.cmd('p2', 'strike', { targetId: 'talos' }).error.code, 'GUARDIAN_DOWN');
  assert.equal(fallLeft(g), 12000);
});

// ----------------------------------------------------------------------------------------------- 7. wipe, win, recovery
test('beginWipe prerequisites, in order: WRONG_PHASE, WRONG_NODE, WEBS_NOT_CUT, NAME_NOT_SPOKEN, GUARDIAN_NOT_DOWN', () => {
  const g = makeHarness();
  startR1(g);
  assert.equal(g.cmd('p1', 'beginWipe').error.code, 'WRONG_PHASE');
  toR3(g);
  assert.equal(g.cmd('p1', 'beginWipe').error.code, 'WRONG_NODE');
  g.walkTo('p1', 'mouth');
  assert.equal(g.cmd('p1', 'beginWipe').error.code, 'WEBS_NOT_CUT');
  g.walkTo('p2', 'corner-a');
  g.cutWeb('p2', 'web-3');
  assert.equal(g.cmd('p1', 'beginWipe').error.code, 'NAME_NOT_SPOKEN');
  g.walkTo('p2', 'spine');
  g.cmd('p2', 'speakTrueName');
  assert.equal(g.cmd('p1', 'beginWipe').error.code, 'GUARDIAN_NOT_DOWN');
  assert.equal(g.h.checkpoint().boss.recoveries, 0, 'an idle failed begin never increments');
});

test('beginWipe: WIPER_SAME_AS_STUNNER in multiplayer, window must be strictly > 3000 ms, one wipe claim, striker must be able and idle', () => {
  const g = makeHarness({ players: ['p1', 'p2', 'p3'] });
  startR1(g);
  toFall(g);
  g.walkTo('p2', 'mouth');
  assert.equal(g.cmd('p2', 'beginWipe').error.code, 'WIPER_SAME_AS_STUNNER');
  g.walkTo('p2', 'spine');
  // striker busy: p3 is down at spine and p2 starts reviving them
  tweak(g, (cp) => { const p3 = cp.players[2]; p3.downed = true; p3.hp = 0; p3.nodeId = 'spine'; });
  assert.equal(g.cmd('p2', 'revive', { targetId: 'p3' }).ok, true);
  assert.equal(g.cmd('p1', 'beginWipe').error.code, 'STRIKER_BUSY');
  g.cmd('p2', 'cancelRevive');
  g.advance(fallLeft(g) - 3000);
  assert.equal(fallLeft(g), 3000);
  assert.equal(g.cmd('p1', 'beginWipe').error.code, 'WINDOW_TOO_SHORT', 'exactly 3000 ms left is not enough');
  const h = makeHarness({ players: ['p1', 'p2', 'p3'] });
  startR1(h);
  toFall(h);
  h.advance(fallLeft(h) - 3001);
  const ok1 = h.cmd('p1', 'beginWipe');
  assert.equal(ok1.ok, true, '3001 ms left is enough');
  h.walkTo('p3', 'mouth');
  assert.equal(h.cmd('p3', 'beginWipe').error.code, 'WIPE_IN_PROGRESS');
  assert.equal(h.cmd('p1', 'beginWipe').error.code, 'ALREADY_CHANNELLING');
  h.advance(1000);
  assert.equal(h.cmd('p1', 'holdAck', { channelId: ok1.channelId }).ok, true);
  h.advance(1000);
  assert.equal(h.cmd('p1', 'holdAck', { channelId: ok1.channelId }).ok, true);
  h.advance(1000);
  assert.equal(h.cmd('p1', 'finishWipe', { channelId: ok1.channelId }).ok, true, 'finishes with 1 ms to spare, strictly before the end');
  assert.equal(h.h.getPhase(), 'COMPLETE');
});

test('beginWipe: an unable Striker blocks the wipe (no reassignment) and the timer keeps running into a recovery', () => {
  for (const mode of ['disconnect', 'tracking', 'down']) {
    const g = makeHarness({ players: ['p1', 'p2', 'p3'] });
    startR1(g);
    toFall(g);
    if (mode === 'disconnect') g.h.setConnected('p2', false, g.getNow());
    if (mode === 'tracking') g.cmd('p2', 'trackingState', { state: 'lost' });
    if (mode === 'down') { tweak(g, (cp) => { cp.players[1].hp = 5; }); injectHit(g, 'p2', { inMs: 10 }); g.advance(10); }
    assert.equal(g.cmd('p1', 'beginWipe').error.code, 'STRIKER_UNAVAILABLE', mode);
    g.walkTo('p3', 'mouth');
    assert.equal(g.cmd('p3', 'beginWipe').error.code, 'STRIKER_UNAVAILABLE', `${mode}: no reassignment`);
    assert.equal(g.snap().haunt.boss.strikerId, 'p2');
    g.advance(fallLeft(g));
    assert.equal(g.snap().haunt.boss.recoveries, 1, mode);
    assert.equal(g.snap().haunt.boss.state, 'UP');
  }
});

test('win: GUARDIAN_UNMADE after a continuous 3000 ms wipe by a different player; HOLD_TOO_SHORT before; resolved outcome is final', () => {
  const g = makeHarness();
  startR1(g);
  toFall(g);
  const b = g.cmd('p1', 'beginWipe');
  assert.equal(b.ok, true);
  assert.equal(g.snap().haunt.wipe.active, true);
  assert.equal(g.snap().haunt.wipe.wiperId, 'p1');
  g.advance(1000);
  g.cmd('p1', 'holdAck', { channelId: b.channelId });
  assert.equal(g.snap().haunt.wipe.progressMs, 1000);
  g.advance(1000);
  g.cmd('p1', 'holdAck', { channelId: b.channelId });
  g.advance(999);
  assert.equal(g.cmd('p1', 'finishWipe', { channelId: b.channelId }).error.code, 'HOLD_TOO_SHORT');
  assert.equal(g.h.getPhase(), 'R3');
  g.advance(1);
  const finish = { type: 'finishWipe', channelId: b.channelId, commandId: g.nextId(), stopGeneration: g.h.getStopGeneration() };
  const f = g.h.dispatch('p1', finish, g.getNow());
  assert.equal(f.ok, true);
  assert.equal(f.outcome, 'GUARDIAN_UNMADE');
  assert.equal(g.h.getPhase(), 'COMPLETE');
  assert.equal(g.snap().haunt.boss.outcome, 'GUARDIAN_UNMADE');
  assert.equal(g.snap().round.complete, true);
  assert.equal(g.h.getCampaign().phase, 'COMPLETE');
  const completed = g.h.getCampaign();
  assert.equal(g.cmd('p1', 'allStop').error.code, 'HAUNT_OVER');
  assert.deepEqual(g.h.getCampaign(), completed);
  const replay = g.h.dispatch('p1', { type: 'finishWipe', commandId: 'cmd-late', stopGeneration: 0, channelId: b.channelId }, g.getNow());
  assert.equal(replay.error.code, 'WRONG_PHASE', 'a delayed duplicate cannot undo or redo a resolved outcome');
  assert.equal(g.cmd('p2', 'strike', { targetId: 'talos' }).error.code, 'WRONG_PHASE');
  assert.equal(g.cmd('p1', 'move', { toNodeId: 'spine' }).error.code, 'HAUNT_OVER');
  g.advance(500000);
  assert.equal(g.h.getPhase(), 'COMPLETE');
  assert.equal(g.h.dispatch('p1', finish, g.getNow()).replayed, true);
  assert.equal(g.h.getLog().filter((e) => e.type === 'guardian-unmade').length, 1);
  assert.equal(g.h.getLog().filter((e) => e.type === 'complete').length, 1);
});

test('the wipe never auto-completes: heartbeats alone run out the window into a recovery', () => {
  const g = makeHarness();
  startR1(g);
  toFall(g);
  const b = g.cmd('p1', 'beginWipe');
  for (let i = 0; i < 24; i += 1) { g.advance(500); g.cmd('p1', 'holdAck', { channelId: b.channelId }); }
  assert.equal(g.h.getPhase(), 'R3');
  assert.equal(g.snap().haunt.boss.recoveries, 1);
  assert.equal(g.cmd('p1', 'finishWipe', { channelId: b.channelId }).error.code, 'NO_ACTIVE_HOLD');
});

const INTERRUPTERS = {
  'voluntary cancel': (g, b) => g.cmd('p1', 'cancel', { channelId: b.channelId }),
  'node departure': (g) => g.cmd('p1', 'move', { toNodeId: 'spine' }),
  'a hit on the wiper': (g) => { injectHit(g, 'p1', { inMs: 10 }); g.advance(10); },
  'missed heartbeat': (g) => g.advance(1500),
  'wiper disconnect': (g) => g.h.setConnected('p1', false, g.getNow()),
  'wiper tracking lost': (g) => g.cmd('p1', 'trackingState', { state: 'lost' }),
  'striker disconnect': (g) => g.h.setConnected('p2', false, g.getNow()),
  'striker tracking lost': (g) => g.cmd('p2', 'trackingState', { state: 'lost' }),
  'striker downed': (g) => { tweak(g, (cp) => { cp.players.find((p) => p.id === 'p2').hp = 5; }); injectHit(g, 'p2', { inMs: 10 }); g.advance(10); },
  'wiper downed': (g) => { tweak(g, (cp) => { cp.players.find((p) => p.id === 'p1').hp = 5; }); injectHit(g, 'p1', { inMs: 10 }); g.advance(10); },
};
for (const [name, interrupt] of Object.entries(INTERRUPTERS)) {
  test(`recovery: ${name} during a wipe is exactly one recovery that closes the window and restores 50% HP`, () => {
    const g = makeHarness({ players: ['p0', 'p1', 'p2'] }); // p0 is the (uninvolved) host: a host drop freezes instead
    startR1(g, { host: 'p0' });
    toFall(g);
    const b = g.cmd('p1', 'beginWipe');
    assert.equal(b.ok, true);
    g.advance(500);
    interrupt(g, b);
    const cp = g.h.checkpoint();
    assert.equal(cp.boss.recoveries, 1);
    assert.equal(cp.boss.state, 'UP');
    assert.equal(cp.boss.fall, null);
    assert.equal(cp.boss.hp, 100, '50% of 200');
    assert.deepEqual(cp.boss.hitWindow, []);
    const rec = g.h.getLog().filter((e) => e.type === 'guardian-recovered');
    assert.equal(rec.length, 1);
    assert.equal(cp.boss.cycleAt, rec[0].t, 'cadence restarts at the recovery instant');
    assert.equal(cp.boss.nameSpoken, true, 'name persists through recovery');
    assert.equal(WEBS_ALL_CUT(g), true, 'cuts persist through recovery');
    assert.equal(g.snap().haunt.wipe.active, false);
    g.advance(30000); // the closed window can never be counted a second time
    assert.equal(g.h.checkpoint().boss.recoveries, 1);
  });
}
const WEBS_ALL_CUT = (g) => g.snap().haunt.webs.every((w) => w.state === 'cut');

test('after a recovery a second fall and wipe still wins (recovery then victory)', () => {
  const g = makeHarness();
  startR1(g);
  toFall(g);
  const b = g.cmd('p1', 'beginWipe');
  g.cmd('p1', 'cancel', { channelId: b.channelId });
  assert.equal(g.h.checkpoint().boss.recoveries, 1);
  quiet(g);
  g.advance(1000);
  g.walkTo('p1', 'spine');
  assert.equal(sure(g, 'p1').fell, false);
  g.advance(1000);
  assert.equal(sure(g, 'p1').fell, false);
  g.advance(1000);
  assert.equal(sure(g, 'p2').fell, true);
  g.walkTo('p1', 'mouth');
  const w = g.cmd('p1', 'beginWipe');
  assert.equal(w.ok, true);
  g.advance(1000);
  g.cmd('p1', 'holdAck', { channelId: w.channelId });
  g.advance(1000);
  g.cmd('p1', 'holdAck', { channelId: w.channelId });
  g.advance(1000);
  assert.equal(g.cmd('p1', 'finishWipe', { channelId: w.channelId }).ok, true);
  assert.equal(g.h.getPhase(), 'COMPLETE');
});

test('GUARDIAN_RECOVERED_X3: three falls that expire unused fail the haunt; the third unused window is the last', () => {
  const g = makeHarness();
  startR1(g);
  toNameSpoken(g);
  g.walkTo('p2', 'spine');
  for (let round = 1; round <= 3; round += 1) {
    assert.equal(g.h.getPhase(), 'R3', `fall ${round}`);
    quiet(g);
    assert.equal(sure(g, 'p1').fell, false);
    g.advance(1000);
    assert.equal(sure(g, 'p1').fell, false);
    g.advance(1000);
    assert.equal(sure(g, 'p2').fell, true);
    g.advance(11999);
    assert.equal(g.h.getPhase(), 'R3');
    g.advance(1);
    assert.equal(g.h.getPhase() === 'R3' || round === 3, true);
    g.advance(1000);
  }
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.equal(g.snap().haunt.boss.outcome, 'GUARDIAN_RECOVERED_X3');
  assert.equal(g.snap().haunt.boss.recoveries, 3);
  assert.equal(g.cmd('p1', 'move', { toNodeId: 'hall-fork' }).error.code, 'HAUNT_OVER');
});

test('striker commitment: during a wipe the Striker may defend but cannot start another channel', () => {
  const g = makeHarness({ players: ['p1', 'p2', 'p3'] });
  startR1(g);
  toFall(g);
  tweak(g, (cp) => { const p3 = cp.players[2]; p3.downed = true; p3.hp = 0; p3.nodeId = 'spine'; });
  g.cmd('p1', 'beginWipe');
  assert.equal(g.cmd('p2', 'revive', { targetId: 'p3' }).error.code, 'STRIKER_COMMITTED');
  assert.equal(g.cmd('p2', 'beginCutWeb', { webId: 'web-1' }).error.code, 'STRIKER_COMMITTED');
  const e = aliveEnemies(g)[0];
  tweak(g, (cp) => { cp.enemies.find((x) => x.id === e.id).nodeId = 'spine'; });
  g.advance(1000);
  assert.equal(g.cmd('p2', 'strike', { targetId: e.id }).ok, true, 'defending is allowed');
  assert.equal(g.h.checkpoint().boss.recoveries, 0);
});

test('ALL-STOP during a wipe: no recovery, the window keeps its remaining time, a fresh wipe may start only in what is left', () => {
  const g = makeHarness();
  startR1(g);
  toFall(g);
  g.advance(5000);
  const b = g.cmd('p1', 'beginWipe');
  g.advance(1000);
  assert.equal(g.cmd('p2', 'allStop').ok, true);
  assert.equal(g.h.getPhase(), 'STOPPED');
  assert.equal(g.snap('p1').you.hold, null);
  assert.equal(g.h.checkpoint().boss.recoveries, 0, 'stop cleanup is not an attempt penalty');
  g.advance(500000);
  assert.equal(g.cmd(hostOf(g), 'resume').ok, true);
  assert.equal(g.h.getPhase(), 'R3');
  assert.equal(g.snap().haunt.boss.suppressionRemainingMs, 6000);
  assert.equal(g.cmd('p1', 'finishWipe', { channelId: b.channelId }).error.code, 'NO_ACTIVE_HOLD');
  assert.equal(g.cmd('p1', 'beginWipe').ok, true, 'fresh wipe in the remaining window');
  const late = makeHarness();
  startR1(late);
  toFall(late);
  late.advance(10000);
  late.cmd('p2', 'allStop');
  late.cmd(hostOf(late), 'resume');
  assert.equal(late.cmd('p1', 'beginWipe').error.code, 'WINDOW_TOO_SHORT');
});

// ----------------------------------------------------------------------------------------------- 8. solo
test('solo: same player may Strike and Wipe; boss HP 100; one spiderling; no D286 needed; cut from hall; full path to GUARDIAN_UNMADE', () => {
  const g = makeHarness({ players: ['p1'] });
  assert.equal(g.snap('p1').haunt.soloNotice, 'solo: hard');
  startR1(g);
  assert.equal(g.snap().haunt.items[0].carried, false, 'the shuttle was never picked up');
  toNameSpoken(g);
  assert.equal(g.snap().haunt.boss.maxHp, 100);
  assert.equal(strikeUntilFall(g, 'p1'), 'p1');
  assert.equal(g.snap().haunt.boss.strikerId, 'p1');
  g.walkTo('p1', 'mouth');
  const w = g.cmd('p1', 'beginWipe');
  assert.equal(w.ok, true, JSON.stringify(w));
  g.advance(1000);
  g.cmd('p1', 'holdAck', { channelId: w.channelId });
  g.advance(1000);
  g.cmd('p1', 'holdAck', { channelId: w.channelId });
  g.advance(1000);
  const f = g.cmd('p1', 'finishWipe', { channelId: w.channelId });
  assert.equal(f.ok, true);
  assert.equal(g.h.getPhase(), 'COMPLETE');
  assert.equal(g.snap().haunt.soloHard, true);
});

test('solo wipe is not waived of its timing: a lapsed lease resets the attempt and the solo host-drop freeze never auto-completes', () => {
  const g = makeHarness({ players: ['p1'] });
  startR1(g);
  toNameSpoken(g);
  strikeUntilFall(g, 'p1');
  g.walkTo('p1', 'mouth');
  const w = g.cmd('p1', 'beginWipe');
  g.advance(1000);
  g.cmd('p1', 'holdAck', { channelId: w.channelId });
  g.h.setConnected('p1', false, g.getNow()); // the lone seat is the host: play freezes
  assert.equal(g.h.isHostPaused(), true);
  g.advance(100000);
  assert.equal(g.h.getPhase(), 'R3');
  assert.equal(g.h.checkpoint().boss.recoveries, 0);
  g.h.setConnected('p1', true, g.getNow());
  assert.equal(g.h.isHostPaused(), false);
  g.advance(1000);
  g.cmd('p1', 'holdAck', { channelId: w.channelId });
  assert.equal(g.h.getPhase(), 'R3', 'no auto-completion');
  g.advance(1000);
  assert.equal(g.cmd('p1', 'finishWipe', { channelId: w.channelId }).ok, true, 'the frozen hold survived: still valid on thaw');
});

// ----------------------------------------------------------------------------------------------- 9. loss codes
test('loss PARTY_WIPED: every hero downed', () => {
  const g = makeHarness();
  startR1(g);
  tweak(g, (cp) => { for (const p of cp.players) p.hp = 10; });
  injectHit(g, 'p1', { inMs: 10 });
  injectHit(g, 'p2', { inMs: 10 });
  g.advance(10);
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.equal(g.snap().haunt.boss.outcome, 'PARTY_WIPED');
});

test('loss INSUFFICIENT_ROSTER: multiplayer retained seats below two after expiry; solo and three-to-two do not trip it', () => {
  const g = makeHarness();
  startR1(g);
  g.h.setConnected('p2', false, g.getNow());
  g.h.expireSeats(['p2'], g.getNow());
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.equal(g.snap().haunt.boss.outcome, 'INSUFFICIENT_ROSTER');
  const t = makeHarness({ players: ['p1', 'p2', 'p3'] });
  startR1(t);
  t.h.setConnected('p3', false, t.getNow());
  t.h.expireSeats(['p3'], t.getNow());
  assert.equal(t.h.getPhase(), 'R1');
  const w = makeHarness({ players: ['p1', 'p2'] });
  startR1(w);
  tweak(w, (cp) => { cp.players[0].downed = true; cp.players[0].hp = 0; });
  w.h.setConnected('p2', false, w.getNow());
  w.h.expireSeats(['p2'], w.getNow());
  assert.equal(w.snap().haunt.boss.outcome, 'PARTY_WIPED', 'PARTY_WIPED outranks INSUFFICIENT_ROSTER');
});

test('loss ROUND_TIME_UP: 300000 ms per active round, announced, and a timeout beats a clear at the same instant', () => {
  const g = makeHarness({ players: ['p1'] });
  startR1(g);
  assert.equal(g.snap().haunt.roundRemainingMs, G.ROUND_LIMIT_MS);
  g.advance(G.ROUND_LIMIT_MS - 1);
  assert.equal(g.h.getPhase(), 'R1');
  g.advance(1);
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.equal(g.snap().haunt.boss.outcome, 'ROUND_TIME_UP');
  const h = makeHarness({ players: ['p1'] });
  startR1(h);
  h.advance(G.ROUND_LIMIT_MS - 1);
  killAll(h);
  tweak(h, (cp) => { cp.webs['web-1'].state = 'cut'; });
  h.advance(1);
  assert.equal(h.h.getPhase(), 'FAILED', 'the phase timeout is processed first');
});

test('a breather does not run the round clock', () => {
  const g = makeHarness({ players: ['p1'] });
  startR1(g);
  g.cutWeb('p1', 'web-1');
  strikeDown(g, 'p1');
  g.advance(1);
  g.cmd('p1', 'skipBreather');
  assert.equal(g.snap().haunt.roundRemainingMs, G.ROUND_LIMIT_MS);
});

// ----------------------------------------------------------------------------------------------- 10. tracking, sidestep, movement rules
test('tracking: bad state rejected; lost tracking blocks actions; immunity only after the (floored) delay; recovery restores', () => {
  const g = makeHarness({ engine: { trackingImmunityDelayMs: 2500.9 } });
  startR1(g);
  assert.equal(g.cmd('p1', 'trackingState', { state: 'bogus' }).error.code, 'INVALID_TRACKING_STATE');
  assert.equal(g.cmd('p1', 'trackingState', { state: 'lost' }).ok, true);
  assert.equal(g.cmd('p1', 'move', { toNodeId: 'corner-a' }).error.code, 'TRACKING_LOST');
  injectHit(g, 'p1', { inMs: 2000 });
  g.advance(2000);
  assert.equal(g.snap('p1').you.hp, 90, 'before the immunity delay a hit still lands');
  g.advance(499);
  assert.equal(g.snap('p1').you.trackingImmune, false, '2500.9 floors to 2500: not yet at 2499');
  g.advance(1);
  assert.equal(g.snap('p1').you.trackingImmune, true);
  injectHit(g, 'p1', { inMs: 100 });
  g.advance(100);
  assert.equal(g.snap('p1').you.hp, 90, 'immune: no damage');
  assert.equal(g.cmd('p1', 'trackingState', { state: 'tracking' }).ok, true);
  assert.equal(g.snap('p1').you.trackingImmune, false);
  assert.equal(g.cmd('p1', 'move', { toNodeId: 'hall-fork' }).ok, true);
});

test('sidestep: one command evades every targeted attack resolving within the last 500 ms and no others', () => {
  const g = makeHarness();
  startR1(g);
  injectHit(g, 'p1', { inMs: 400 });
  injectHit(g, 'p1', { inMs: 450 });
  injectHit(g, 'p1', { inMs: 1500 });
  const r = g.cmd('p1', 'sidestep');
  assert.equal(r.ok, true);
  assert.equal(r.dodged, 2);
  g.advance(1000);
  assert.equal(g.snap('p1').you.hp, 100);
  g.advance(600);
  assert.equal(g.snap('p1').you.hp, 90, 'the far attack still lands');
});

test('web nodes deny pickup / drop; retreat and cutting still work', () => {
  const g = makeHarness();
  startR1(g);
  g.cmd('p2', 'move', { toNodeId: 'hall-fork' });
  assert.equal(g.cmd('p2', 'pickupItem', { itemId: G.ITEM_ID }).error.code, 'NODE_WEBBED');
  assert.equal(g.cmd('p2', 'dropItem', { itemId: G.ITEM_ID }).error.code, 'NODE_WEBBED');
  assert.equal(g.cmd('p2', 'beginCutWeb', { webId: 'web-1' }).ok, true);
});

// ----------------------------------------------------------------------------------------------- 11. privacy
test('privacy: exact hp / sanity / inventory / hold ids live only in the owner `you`; every other view and log lacks them (non-vacuous)', () => {
  const g = makeHarness();
  g.cmd('p1', 'begin');
  g.cmd('p1', 'pickupItem', { itemId: G.ITEM_ID });
  g.cmd('p1', 'start');
  quiet(g);
  injectHit(g, 'p1', { inMs: 10, damage: 7 });
  g.advance(10);
  const cut = g.cmd('p2', 'beginCutWeb', { webId: 'web-1' });
  assert.equal(cut.ok, true);
  const mine = g.snap('p1');
  assert.equal(mine.you.hp, 93);
  assert.equal(mine.you.inventory.length, 1);
  assert.equal(g.snap('p2').you.hold.id, cut.channelId);
  const pub = JSON.stringify([g.snap('p2').players, g.snap('p2').haunt, g.snap(null), mine.players, mine.haunt, g.h.getLog()]);
  for (const secret of ['"hp":93', G.ITEM_ID, cut.channelId, 'leaseExpiresAt', 'matchNonce', 'dodgeN', 'holdId']) {
    assert.equal(pub.includes(secret), false, `public output must not contain ${secret}`);
  }
  assert.equal(JSON.stringify(g.h.checkpoint()).includes('matchNonce'), true, 'the server-private checkpoint does hold the nonce');
  assert.equal(g.snap(null).you, null);
  assert.equal(g.snap('p2').you.hp, 100);
  for (const p of g.snap('p2').players) {
    assert.deepEqual(Object.keys(p).sort(), ['connected', 'downed', 'id', 'name', 'nodeId', 'stone']);
  }
  assert.equal('hp' in g.snap('p2').players[0], false);
  assert.equal(g.snap(null).director, undefined);
  assert.equal(g.h.getDirectorSnapshot().director.dodgeDraws, 0);
});

test('Guardian privacy: limited and lost tracking stay with the owner and Director, including cancelled holds', () => {
  for (const state of ['limited', 'lost']) {
    const g = startR1(makeHarness());
    injectHit(g, 'p2', { inMs: G.TRACKING_IMMUNITY_DELAY_MS + 1 });
    assert.equal(g.snap().haunt.tells.length, 1);
    assert.equal(g.cmd('p2', 'beginCutWeb', { webId: 'web-1' }).ok, true);
    assert.equal(g.cmd('p2', 'trackingState', { state }).ok, true);
    g.advance(G.TRACKING_IMMUNITY_DELAY_MS);
    const mine = g.snap('p2');
    assert.equal(mine.you.trackingState, state);
    assert.equal(mine.you.trackingImmune, true);
    assert.equal(mine.you.hold, null);
    assert.deepEqual(mine.haunt.tells, [], 'tracking immunity cancelled the pending attack');
    const director = g.h.getDirectorSnapshot();
    assert.equal(director.players.find((p) => p.id === 'p2').trackingState, state);
    assert.ok(director.director.privateLog.some((e) => e.type === 'tracking-lost' && e.state === state));
    assert.ok(director.director.privateLog.some((e) => e.type === 'tracking-immunity-active' && e.state === state));
    const publicTracking = () => /tracking|"limited"|"lost"/i.test(JSON.stringify([
      g.snap('p1').players, g.snap('p1').haunt, g.snap(null), g.h.getLog(), g.h.getRecentLog(),
    ]));
    assert.equal(publicTracking(), false, 'teammate tracking is private after an interrupted cut');
    assert.equal(g.cmd('p2', 'trackingState', { state: 'tracking' }).ok, true);
    assert.ok(g.h.getPrivateLog().some((e) => e.type === 'tracking-recovered' && e.playerId === 'p2'));
    // Older checkpoints recorded tracking in the public log.
    tweak(g, (cp) => cp.log.push({ t: cp.vt, phase: 'R1', type: 'tracking-lost', playerId: 'p2', state }));
    assert.equal(publicTracking(), false, 'legacy tracking events must stay private on restore');
  }
});

test('Guardian privacy: a real wipe interruption is public while its tracking cause stays private', () => {
  const g = startR1(makeHarness());
  toFall(g);
  assert.equal(g.cmd('p1', 'beginWipe').ok, true);
  assert.equal(g.cmd('p1', 'trackingState', { state: 'limited' }).ok, true);
  assert.equal(g.snap('p2').haunt.boss.recoveries, 1);
  const events = g.snap('p2').haunt.recentEvents;
  assert.ok(events.some((e) => e.type === 'guardian-recovered'));
  assert.ok(g.h.getPrivateLog().some((e) => e.type === 'tracking-lost' && e.playerId === 'p1'));
  assert.doesNotMatch(JSON.stringify(events), /tracking|"limited"/i);
});

test('privacy: the kit logs hold identifiers only in its Director log', () => {
  const g = makeHarness();
  startR1(g);
  g.cmd('p2', 'move', { toNodeId: 'hall-fork' });
  const b = g.cmd('p2', 'beginCutWeb', { webId: 'web-1' });
  g.cmd('p2', 'cancel', { channelId: b.channelId });
  assert.equal(JSON.stringify(g.h.getPrivateLog()).includes(b.channelId), true, 'non-vacuous: the private log has it');
  assert.equal(JSON.stringify(g.h.getLog()).includes(b.channelId), false);
  assert.equal(JSON.stringify(g.snap('p1').haunt.recentEvents).includes(b.channelId), false);
  const cancelled = g.h.getLog().find((e) => e.type === 'hold-cancelled');
  assert.equal(cancelled.playerId, 'p2');
  assert.deepEqual(Object.keys(cancelled).sort(), ['kind', 'nodeId', 'phase', 'playerId', 'reason', 't', 'type']);
  assert.equal(g.h.getRecentLog(1).length, 1);
  assert.equal(g.h.getRecentLog(0).length, 0);
  assert.equal(g.h.getRecentLog(-5).length, 0);
});

test('privacy: the Striker, web states, name flag, suppression and wipe progress ARE public; no true-name text exists anywhere', () => {
  const g = makeHarness();
  startR1(g);
  toFall(g);
  const w = g.cmd('p1', 'beginWipe');
  assert.equal(w.ok, true);
  g.advance(1000);
  const other = g.snap('p2');
  assert.equal(other.haunt.boss.strikerId, 'p2');
  assert.equal(other.haunt.nameSpoken, true);
  assert.equal(other.haunt.wipe.progressMs, 1000);
  assert.equal(other.haunt.wipe.wiperId, 'p1');
  assert.equal(other.haunt.webs.every((x) => x.state === 'cut'), true);
  assert.equal(other.haunt.boss.suppressionRemainingMs > 0, true);
  const everything = JSON.stringify([other, g.snap('p1'), g.h.getLog(), g.h.checkpoint(), g.h.getDirectorSnapshot()]);
  assert.equal(/trueName|true-name|spokenName|nameText/i.test(everything), false);
});

test('public schedule does not depend on the private seed / nonce: identical public history under different secrets', () => {
  const run = (nonce, seed) => {
    const g = makeHarness({ engine: { matchNonce: nonce, seed } });
    startR1(g, { quiet: false });
    const frames = [];
    for (let i = 0; i < 40; i += 1) { g.advance(700); frames.push(JSON.stringify(g.snap(null).haunt)); }
    return frames;
  };
  const a = run(1, 5);
  const b = run(987654, 77);
  assert.deepEqual(a, b, 'no hidden schedule steered by the secret');
  assert.equal(new Set(a).size > 5, true, 'non-vacuous: the public state really changes');
});

// ----------------------------------------------------------------------------------------------- 12. kit invariants through this engine
test('lease: ONLY holdAck renews it; other commands never extend; 1499 ms ack lives, 1500 ms has lapsed', () => {
  const g = makeHarness();
  startR1(g);
  g.cmd('p2', 'move', { toNodeId: 'hall-fork' });
  const t0 = g.h.getNow();
  const b = g.cmd('p2', 'beginCutWeb', { webId: 'web-1' });
  const lease0 = g.snap('p2').you.hold.leaseExpiresAt;
  assert.equal(lease0, t0 + 1500);
  g.advance(1000);
  assert.equal(g.cmd('p2', 'beginCutWeb', { webId: 'web-1' }).error.code, 'ALREADY_CHANNELLING');
  assert.equal(g.cmd('p2', 'trackingState', { state: 'tracking' }).ok, true);
  assert.equal(g.cmd('p2', 'cancelRevive').error.code, 'NO_ACTIVE_REVIVE');
  assert.equal(g.snap('p2').you.hold.leaseExpiresAt, lease0, 'nothing but holdAck touches the lease');
  g.advance(499);
  assert.equal(g.cmd('p2', 'holdAck', { channelId: b.channelId }).ok, true);
  assert.equal(g.snap('p2').you.hold.leaseExpiresAt, lease0 + 1499);
  g.advance(1500);
  assert.equal(g.snap('p2').you.hold, null, 'lapsed at exactly lease');
  assert.equal(g.cmd('p2', 'holdAck', { channelId: b.channelId }).ok, false);
});

test('host drop FREEZES play: no clock, spawn, attack, lease or judgement; hold and tell survive the thaw', () => {
  const g = makeHarness();
  startR1(g, { quiet: false });
  tweak(g, (cp) => { for (const e of cp.enemies) { e.nextMoveAt = cp.vt + 1e9; e.nextAttackAt = cp.vt + 1e9; } });
  g.cmd('p2', 'move', { toNodeId: 'hall-fork' });
  const cut = g.cmd('p2', 'beginCutWeb', { webId: 'web-1' });
  g.advance(1000);
  g.cmd('p2', 'holdAck', { channelId: cut.channelId });
  injectHit(g, 'p2', { inMs: 400 });
  g.h.setConnected('p1', false, g.getNow());
  assert.equal(g.h.isHostPaused(), true);
  const vt0 = g.h.getNow();
  g.advance(500000);
  assert.equal(g.h.getNow(), vt0, 'virtual time is frozen');
  assert.equal(g.cmd('p2', 'move', { toNodeId: 'hall' }).error.code, 'HOST_PAUSED');
  assert.equal(g.snap('p2').you.hold.id, cut.channelId, 'the in-flight action survives');
  assert.equal(g.snap('p2').you.hp, 100);
  tweak(g, (cp) => { for (const p of cp.players) { p.downed = true; p.hp = 0; } });
  g.advance(1000);
  assert.equal(g.h.getPhase(), 'R1', 'nothing is judged while frozen');
  tweak(g, (cp) => { for (const p of cp.players) { p.downed = false; p.hp = 100; } });
  g.h.setConnected('p1', true, g.getNow());
  assert.equal(g.h.isHostPaused(), false);
  g.advance(400);
  assert.equal(g.snap('p2').you.hp, 90, 'the tell survived the pause and resolved on resume');
});

test('ALL-STOP: any connected seat stops once; allow-list only while latched; resume is host-only; generation bumps once', () => {
  const g = makeHarness();
  startR1(g);
  const gen = g.h.getStopGeneration();
  const a = g.cmd('p2', 'allStop');
  assert.equal(a.ok, true);
  assert.equal(g.h.getStopGeneration(), gen + 1);
  assert.equal(g.h.getPhase(), 'STOPPED');
  const again = g.h.dispatch('p1', { type: 'allStop', commandId: 'x', stopGeneration: gen + 1 }, g.getNow());
  assert.equal(g.h.getStopGeneration(), gen + 1, 'idempotent: no second bump');
  assert.equal(again.ok, true);
  assert.equal(g.h.dispatch('p1', { type: 'move', commandId: 'y', stopGeneration: gen + 1, toNodeId: 'hall-fork' }, g.getNow()).error.code, 'STOPPED');
  assert.equal(g.h.dispatch('p1', { type: 'move', commandId: 'z', stopGeneration: gen, toNodeId: 'hall-fork' }, g.getNow()).error.code, 'STALE_GENERATION');
  assert.equal(g.cmd('p2', 'resume').ok, false);
  assert.equal(g.cmd('p1', 'resume').ok, true);
  assert.equal(g.h.getPhase(), 'R1');
  assert.equal(g.h.dispatch('p1', { type: 'move', commandId: 'w', stopGeneration: gen, toNodeId: 'hall-fork' }, g.getNow()).error.code, 'STALE_GENERATION');
  assert.equal(g.cmd('p1', 'move', { toNodeId: 'hall-fork' }).ok, true);
});

test('ALL-STOP re-telegraphs an interrupted attack for its FULL tell once, with the same id; lands exactly once', () => {
  const g = makeHarness();
  startR1(g);
  injectHit(g, 'p1', { inMs: 300 });
  const id = g.snap().haunt.tells[0].id;
  g.advance(100);
  g.cmd('p2', 'allStop');
  g.advance(100000);
  g.cmd('p1', 'resume');
  const tells = g.snap().haunt.tells;
  assert.equal(tells.length, 1);
  assert.equal(tells[0].id, id);
  assert.equal(tells[0].hitInMs, 1000, 'full 1000 ms tell again');
  g.advance(999);
  assert.equal(g.snap('p1').you.hp, 100);
  g.advance(1);
  assert.equal(g.snap('p1').you.hp, 90);
  g.advance(5000);
  assert.equal(g.snap('p1').you.hp, 90);
});

test('ALL-STOP keeps Talos\u2019s pending step locked and re-telegraphs it for the full tell; recovery never counted', () => {
  const g = makeHarness();
  startR1(g);
  toNameSpoken(g);
  g.walkTo('p2', 'spine');
  tweak(g, (cp) => { for (const e of cp.enemies) { e.nextMoveAt = cp.vt + 1e9; e.nextAttackAt = cp.vt + 1e9; } cp.boss.cycleAt = cp.vt; cp.boss.pending = null; cp.boss.announced = false; cp.round.refillAt = cp.vt + 1e9; });
  g.advance(6600);
  const before = g.snap().haunt.boss.tell;
  assert.notEqual(before, null);
  g.cmd('p2', 'allStop');
  g.advance(60000);
  g.cmd('p1', 'resume');
  const after = g.snap().haunt.boss.tell;
  assert.equal(after.code, before.code);
  assert.equal(after.targetId, before.targetId);
  assert.equal(after.targetNodeId, before.targetNodeId);
  assert.equal(after.hitInMs > before.hitInMs, true, 'full tell again');
  assert.equal(g.snap().haunt.boss.recoveries, 0);
});

test('batch expireSeats: order- and duplicate-independent; host + wiper expire together; one promotion; one recovery', () => {
  const run = (order) => {
    const g = makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] });
    startR1(g);
    toFall(g);
    assert.equal(g.cmd('p1', 'beginWipe').ok, true);
    g.advance(500);
    g.h.setConnected('p1', false, g.getNow());
    g.h.setConnected('p2', false, g.getNow());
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
  assert.equal(a.g.h.getHost(), 'p3');
  assert.equal(a.g.h.isHostPaused(), false);
  assert.equal(a.cp.players.length, 2);
  assert.equal(a.g.snap('p3').haunt.boss.recoveries <= 1, true, 'the abandoned wipe is at most one recovery');
});

test('replay: same commandId returns the stored result with replayed:true and runs nothing; (pid, commandId) tuples never collide', () => {
  const g = makeHarness();
  startR1(g);
  g.cmd('p2', 'move', { toNodeId: 'hall-fork' });
  const c = { type: 'beginCutWeb', commandId: 'dup', stopGeneration: g.h.getStopGeneration(), webId: 'web-1' };
  const first = g.h.dispatch('p2', c, g.getNow());
  g.advance(100);
  const second = g.h.dispatch('p2', c, g.getNow());
  assert.equal(second.replayed, true);
  assert.equal(second.channelId, first.channelId);
  assert.equal(second.commandId, 'dup');
  const x = makeHarness({ players: ['a:b', 'a'] });
  x.h.dispatch('a', { type: 'begin', commandId: 'b:c', stopGeneration: 0 }, x.getNow());
  const r1 = x.h.dispatch('a:b', { type: 'trackingState', state: 'limited', commandId: 'c', stopGeneration: 0 }, x.getNow());
  const r2 = x.h.dispatch('a', { type: 'trackingState', state: 'limited', commandId: 'b:c', stopGeneration: 0 }, x.getNow());
  assert.equal(r1.replayed, undefined);
  assert.equal(r2.replayed, true, "('a','b:c') was already used by begin: a replay, not confused with ('a:b','c')");
  assert.equal(r2.error.code, 'NOT_HOST');
  assert.equal(g.h.dispatch('p1', null, g.getNow()).error.code, 'INVALID_COMMAND');
  assert.equal(g.h.dispatch('p1', { type: 'move', stopGeneration: 0 }, g.getNow()).error.code, 'INVALID_COMMAND');
  assert.equal(g.h.dispatch('ghost', { type: 'move', commandId: 'q', stopGeneration: 0 }, g.getNow()).error.code, 'UNKNOWN_PLAYER');
  const u = g.cmd('p1', 'wat');
  assert.equal(u.error.code, 'UNKNOWN_COMMAND');
  assert.equal(u.commandId.startsWith('cmd-'), true, 'errors echo the commandId');
});

test('checkpoint / restore mid-R3 with a wipe hold open (plain object, JSON string and options.checkpoint) continues identically', () => {
  const g = makeHarness();
  startR1(g);
  toFall(g);
  const w = g.cmd('p1', 'beginWipe');
  g.advance(1000);
  g.cmd('p1', 'holdAck', { channelId: w.channelId });
  const cp = g.h.checkpoint();
  const twinA = G.createGuardianHaunt({ checkpoint: JSON.parse(JSON.stringify(cp)) });
  const twinB = G.createGuardianHaunt({ roomId: 'minotaur-room-a' }).restore(JSON.stringify(cp));
  assert.equal(hash(twinA.checkpoint()), hash(cp));
  assert.equal(hash(twinB.checkpoint()), hash(cp));
  assert.equal(hash(twinA.getSnapshot('p1')), hash(g.h.getSnapshot('p1')));
  const at = g.getNow();
  for (const e of [twinA, twinB, g.h]) {
    e.advanceTo(at + 1000);
    assert.equal(e.dispatch('p1', { type: 'holdAck', commandId: 'r1', stopGeneration: 0, channelId: w.channelId }, at + 1000).ok, true);
    e.advanceTo(at + 2000);
  }
  const res = [twinA, twinB, g.h].map((e) => e.dispatch('p1', { type: 'finishWipe', commandId: 'r2', stopGeneration: 0, channelId: w.channelId }, at + 2000));
  assert.equal(res[0].ok, true, JSON.stringify(res[0]));
  assert.deepEqual(res[0], res[1]);
  assert.deepEqual(res[0], res[2]);
  assert.equal(twinA.getPhase(), 'COMPLETE');
  assert.equal(hash(twinA.checkpoint()), hash(g.h.checkpoint()));
});

test('hardening 8: a checkpoint is deep-cloned: engine progress never changes it and editing it never changes the engine', () => {
  const g = makeHarness();
  startR1(g, { quiet: false });
  g.cmd('p2', 'move', { toNodeId: 'hall-fork' });
  g.cmd('p2', 'beginCutWeb', { webId: 'web-1' });
  const cp = g.h.checkpoint();
  const frozen = JSON.stringify(cp);
  g.advance(20000);
  g.cmd('p1', 'move', { toNodeId: 'corner-a' });
  assert.equal(JSON.stringify(cp), frozen, 'the checkpoint did not move with the engine');
  cp.players[0].hp = 1;
  cp.enemies[0].hp = 1;
  cp.webs['web-1'].state = 'cut';
  cp.log.length = 0;
  assert.equal(g.snap('p1').you.hp > 1, true);
  assert.equal(g.snap().haunt.webs[0].state, 'intact');
  assert.equal(g.h.checkpoint().log.length > 0, true);
});

test('hardening 1: cancelChannels (ALL-STOP) cancels EVERY hold through the kit; finishing checks generation and lease first', () => {
  const g = makeHarness({ players: ['p1', 'p2', 'p3'] });
  startR1(g);
  g.cmd('p2', 'move', { toNodeId: 'hall-fork' });
  const a = g.cmd('p2', 'beginCutWeb', { webId: 'web-1' });
  assert.equal(a.ok, true);
  tweak(g, (cp) => { // a second concurrent hold (cannot happen by play; injected to prove the sweep is total)
    cp.holds.push(Object.assign({}, cp.holds[0], { id: 'hold-77', playerId: 'p3' }));
  });
  assert.equal(g.h.checkpoint().holds.length, 2);
  g.cmd('p3', 'allStop');
  assert.equal(g.h.checkpoint().holds.length, 0, 'every hold is gone');
  assert.equal(g.h.checkpoint().log.filter((e) => e.type === 'hold-cancelled').length >= 2, true, 'each one cancelled through the kit (logged)');
  g.cmd('p1', 'resume');
  g.cmd('p2', 'move', { toNodeId: 'hall-fork' });
  const b = g.cmd('p2', 'beginCutWeb', { webId: 'web-1' });
  g.advance(1000);
  g.cmd('p2', 'holdAck', { channelId: b.channelId });
  g.advance(1000);
  tweak(g, (cp) => { cp.holds[0].stopGeneration = cp.stopGeneration - 1; });
  assert.equal(g.cmd('p2', 'finishCutWeb', { channelId: b.channelId }).error.code, 'STALE_GENERATION');
  assert.equal(g.snap().haunt.webs[0].state, 'intact');
  assert.equal(g.snap('p2').you.hold, null);
  const c = g.cmd('p2', 'beginCutWeb', { webId: 'web-1' });
  g.advance(1000);
  g.cmd('p2', 'holdAck', { channelId: c.channelId });
  g.advance(1000);
  tweak(g, (cp) => { cp.holds[0].leaseExpiresAt = cp.vt; });
  assert.equal(g.cmd('p2', 'finishCutWeb', { channelId: c.channelId }).error.code, 'NO_ACTIVE_HOLD');
  assert.equal(g.snap('p2').you.hold, null);
  assert.equal(g.h.getLog().at(-1).reason, 'lease-expired');
  assert.equal(g.snap().haunt.webs[0].state, 'intact');
});

test('hardening 7: equal-priority holds expiring together are ordered by playerId, then holdId, never insertion order', () => {
  const g = makeHarness({ players: ['p1', 'p2', 'p3'] });
  startR1(g);
  g.cmd('p2', 'move', { toNodeId: 'hall-fork' });
  g.cmd('p2', 'beginCutWeb', { webId: 'web-1' });
  tweak(g, (cp) => {
    const base = cp.holds[0];
    const mk = (pid, n) => Object.assign({}, base, { id: `hold-${n}`, playerId: pid });
    cp.holds = [mk('p3', 9), mk('p2', 12), mk('p1', 3)];
  });
  g.advance(1500);
  const order = g.h.checkpoint().log.filter((e) => e.type === 'hold-cancelled' && e.reason === 'lease-expired').map((e) => e.playerId);
  assert.deepEqual(order, ['p1', 'p2', 'p3']);
});

test('hardening 3: every seat is built with its own fresh state (even from an old checkpoint missing those fields)', () => {
  const g = makeHarness({ players: ['p1', 'p2'] });
  g.cmd('p1', 'begin');
  const cp = g.h.checkpoint();
  for (const p of cp.players) for (const k of ['connected', 'goneMs', 'downed', 'trackingState', 'trackingLostAtVt', 'trackingImmune']) assert.equal(k in p, true, k);
  const old = JSON.parse(JSON.stringify(cp));
  for (const p of old.players) { delete p.trackingState; delete p.trackingLostAtVt; delete p.trackingImmune; delete p.goneMs; delete p.downed; }
  const twin = G.createGuardianHaunt({ checkpoint: old });
  twin.setConnected('p2', false, 5000);
  const seats = twin.checkpoint().players;
  assert.equal(seats.every((p) => p.trackingState === 'tracking' && p.trackingImmune === false && p.downed === false), true);
  assert.equal(seats.find((p) => p.id === 'p1').connected, true, 'seats do not share one object');
  assert.notEqual(seats[0], seats[1]);
});

test('long sleep: a huge advanceTo is clamped and logged, never looped per ms', () => {
  const g = makeHarness();
  startR1(g, { quiet: false });
  const t = Date.now();
  g.advance(10 * 24 * 3600 * 1000);
  assert.equal(Date.now() - t < 5000, true, 'did not block');
  assert.equal(g.h.getLog().some((e) => e.type === 'clock-jump-clamped'), true);
  assert.equal(g.h.getNow() <= g.h.checkpoint().lastReal, true);
});

test('fractional milliseconds are floored: startAt, clock input, and checkpoint times are integers', () => {
  const h = G.createGuardianHaunt({ roomId: 'minotaur-room-a', seed: 3, startAt: 1000.9, matchNonce: 4 });
  h.addPlayer({ id: 'p1' });
  h.dispatch('p1', { type: 'begin', commandId: 'a', stopGeneration: 0 }, 1500.7);
  h.dispatch('p1', { type: 'start', commandId: 'b', stopGeneration: 0 }, 2000.2);
  h.advanceTo(5000.99);
  const cp = h.checkpoint();
  assert.equal(Number.isInteger(cp.vt), true);
  assert.equal(Number.isInteger(cp.lastReal), true);
  assert.equal(cp.enemies.every((e) => Number.isInteger(e.nextMoveAt) && Number.isInteger(e.nextAttackAt)), true);
});

test('determinism: two engines, same seed and nonce, same script, identical snapshots, logs, checkpoints and director view', () => {
  const run = () => {
    const g = makeHarness({ players: ['p1', 'p2', 'p3'] });
    startR1(g, { quiet: false });
    const nodes = ['hall-fork', 'hall', 'corner-a', 'corner-b', 'spine'];
    for (let i = 0; i < 25; i += 1) {
      g.advance(900);
      g.cmd(['p1', 'p2', 'p3'][i % 3], 'move', { toNodeId: nodes[i % 5] });
      g.cmd('p2', 'strike', { targetId: `spiderling-${(i % 3) + 1}` });
      g.cmd('p3', 'sidestep');
    }
    return { snaps: ['p1', 'p2', null].map((p) => g.snap(p)), log: g.h.getLog(), cp: g.h.checkpoint(), dir: g.h.getDirectorSnapshot() };
  };
  const a = run();
  const b = run();
  assert.equal(hash(a), hash(b));
  assert.equal(a.log.length > 20, true, 'non-vacuous');
});

test('API aliases: command, snapshot, phase, join and leave', () => {
  const h = G.createGuardianHaunt({ roomId: 'minotaur-room-a', seed: 1, startAt: 0, matchNonce: 1 });
  assert.equal(h.join({ id: 'p1' }).ok, true);
  assert.equal(h.command('p1', { type: 'begin', commandId: 'a', stopGeneration: 0 }, 0).ok, true);
  assert.equal(h.phase(), 'PREP');
  assert.equal(h.snapshot('p1').you.id, 'p1');
  h.leave('p1', 10);
  assert.equal(h.snapshot('p1').you.connected, false);
});

// ----------------------------------------------------------------------------------------------- 13. chunked advance == one big advance (seeded property)
let readyBase = null;
function r3Base() {
  if (readyBase) return readyBase;
  const g = makeHarness({ players: ['p1', 'p2', 'p3'] });
  startR1(g);
  toNameSpoken(g);
  g.walkTo('p2', 'spine');
  g.walkTo('p3', 'hall-fork');
  tweak(g, (cp) => {
    for (const e of cp.enemies) { e.nextMoveAt = cp.vt + 4000; e.nextAttackAt = cp.vt + 6000; }
    cp.boss.cycleAt = cp.vt;
    cp.boss.announced = false;
    cp.boss.pending = null;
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
  const A = G.createGuardianHaunt({ checkpoint: cpBase });
  const B = G.createGuardianHaunt({ checkpoint: cpBase });
  const rnd = lcg(seed);
  const pids = ['p1', 'p2', 'p3'];
  const nodes = ['hall', 'hall-fork', 'tribute-door', 'spine', 'corner-a', 'corner-b', 'mouth'];
  let now = base._at;
  let a = now;
  const results = [];
  for (let step = 0; step < 45; step += 1) {
    const target = now + 100 + rnd(2900);
    while (a < target) { a = Math.min(target, a + 1 + rnd(900)); A.advanceTo(a); }
    const pid = pids[rnd(3)];
    const snap = A.getSnapshot(pid);
    const holdId = snap.you && snap.you.hold ? snap.you.hold.id : 'hold-0';
    const t = rnd(16);
    let cmd;
    if (t < 4) cmd = { type: 'move', toNodeId: nodes[rnd(nodes.length)] };
    else if (t < 8) { const ids = snap.haunt.enemies.map((e) => e.id).concat(['talos']); cmd = { type: 'strike', targetId: ids[rnd(ids.length)] }; }
    else if (t === 8) cmd = { type: 'beginWipe' };
    else if (t === 9) cmd = { type: rnd(2) ? 'finishWipe' : 'holdAck', channelId: holdId };
    else if (t === 10) cmd = { type: 'sidestep' };
    else if (t === 11) cmd = { type: 'revive', targetId: pids[rnd(3)] };
    else if (t === 12) cmd = { type: 'speakTrueName' };
    else if (t === 13) cmd = { type: 'cancel', channelId: holdId };
    else if (t === 14) cmd = { type: rnd(4) === 0 ? 'allStop' : 'resume' };
    else cmd = { type: 'trackingState', state: ['tracking', 'lost', 'limited'][rnd(3)] };
    const full = Object.assign({ commandId: `e-${seed}-${step}`, stopGeneration: A.getStopGeneration() }, cmd);
    const ra = A.dispatch(pid, full, target);
    const rb = B.dispatch(pid, full, target);
    assert.deepEqual(ra, rb, `seed ${seed} step ${step} ${JSON.stringify(cmd)}`);
    results.push(ra.ok ? 1 : 0);
    if (rnd(12) === 0) { const flag = rnd(2) === 1; A.setConnected('p3', flag, target); B.setConnected('p3', flag, target); }
    now = target;
  }
  A.advanceTo(now + 7000);
  B.advanceTo(now + 7000);
  assert.equal(hash(A.checkpoint()), hash(B.checkpoint()), `seed ${seed}: chunked advance diverged from one big advance`);
  assert.equal(hash(A.getSnapshot('p1')), hash(B.getSnapshot('p1')));
  assert.equal(hash(A.getLog()), hash(B.getLog()));
  return { phase: A.getPhase(), accepted: results.reduce((x, y) => x + y, 0) };
}

test(`chunked advance equals one big advance (seeded property test, ${EQUIV_N} seeds; GUARDIAN_EQUIV_N raises it)`, () => {
  let accepted = 0;
  for (let seed = 0; seed < EQUIV_N; seed += 1) accepted += equivRun(seed).accepted;
  assert.equal(accepted > EQUIV_N * 5, true, 'non-vacuous: the scripts really get commands accepted');
});

test('the equivalence base is not vacuous: tells, enemy moves and Talos cadence all fire inside the generated window', () => {
  const A = G.createGuardianHaunt({ checkpoint: JSON.parse(JSON.stringify(r3Base())) });
  let t = r3Base()._at;
  for (let i = 0; i < 60; i += 1) { t += 700; A.advanceTo(t); }
  const seen = new Set(A.getLog().map((e) => e.type));
  for (const type of ['attack-started', 'guardian-tell', 'enemy-moved']) assert.equal(seen.has(type), true, type);
});

test('direct tracking loss breaks the Striker commitment at the same instant for any advance size', () => {
  const g = makeHarness({ players: ['p0', 'p1', 'p2'] });
  startR1(g, { host: 'p0' });
  toFall(g);
  const wipe = g.cmd('p1', 'beginWipe');
  assert.equal(wipe.ok, true);
  const cp = g.h.checkpoint();
  for (const chunks of [[1000], [1, 999]]) {
    const h = G.createGuardianHaunt({ checkpoint: cp });
    assert.equal(h.setTrackingState('p2', 'lost', cp.real).ok, true);
    assert.equal(h.getSnapshot().haunt.boss.recoveries, 1);
    assert.equal(h.getSnapshot('p1').you.hold, null);
    h.setTrackingState('p2', 'tracking', cp.real);
    let real = cp.real;
    for (const step of chunks) h.advanceTo(real += step);
    assert.deepEqual(h.getLog().filter((e) => e.type === 'guardian-recovered').map((e) => e.t), [cp.vt]);
  }
  tweak(g, (saved) => { saved.boss.recoveries = 2; });
  g.h.setTrackingState('p1', 'lost', g.getNow());
  assert.equal(g.h.getPhase(), 'FAILED');
  assert.equal(g.snap().haunt.boss.outcome, 'GUARDIAN_RECOVERED_X3');
  const failed = g.h.getCampaign();
  assert.equal(g.cmd('p0', 'allStop').error.code, 'HAUNT_OVER');
  assert.deepEqual(g.h.getCampaign(), failed);
});

test('a host freeze settles a recovered Striker or Wiper interruption once on reconnect or promotion', () => {
  const g = makeHarness({ players: ['p0', 'p1', 'p2', 'p3'] });
  startR1(g, { host: 'p0' });
  toFall(g);
  assert.equal(g.cmd('p1', 'beginWipe').ok, true);
  g.advance(500);
  const cp = g.h.checkpoint();
  for (const actor of ['p1', 'p2']) {
    for (const promote of [false, true]) {
      const h = G.createGuardianHaunt({ checkpoint: cp });
      h.setConnected('p0', false, cp.real);
      h.setConnected(actor, false, cp.real + 1000);
      h.setConnected(actor, true, cp.real + 2000);
      assert.equal(h.getSnapshot().haunt.boss.recoveries, 0);
      assert.equal(h.getNow(), cp.vt);
      const frozen = h.checkpoint();
      const restored = G.createGuardianHaunt({ checkpoint: frozen, startAt: cp.real + 90000 });
      if (promote) assert.equal(restored.expireSeats(['p0']).promotedHost, 'p1');
      else restored.setConnected('p0', true);
      assert.equal(restored.isHostPaused(), false);
      assert.equal(restored.getSnapshot('p1').you.hold, null);
      assert.equal(restored.getSnapshot().haunt.boss.recoveries, 1);
      const recoveries = restored.getLog().filter((e) => e.type === 'guardian-recovered');
      assert.deepEqual(recoveries.map((e) => e.t), [cp.vt]);
      restored.advanceTo(cp.real + 105000);
      assert.equal(restored.getSnapshot().haunt.boss.recoveries, 1);
    }
  }
});

test('a timed breather judges the settled one-seat multiplayer roster on entry, independent of tick size', () => {
  const g = makeHarness();
  startR1(g);
  toBreather1(g);
  g.h.setConnected('p2', false, g.getNow());
  g.h.expireSeats(['p2'], g.getNow());
  assert.equal(g.h.getPhase(), 'BREATHER_1');
  const cp = g.h.checkpoint();
  const edge = cp.real + G.BREATHER_MS - cp.breatherElapsed;
  for (const slices of [[edge + 1000], [edge - 1, edge, edge + 1000]]) {
    const h = G.createGuardianHaunt({ checkpoint: cp });
    for (const time of slices) h.advanceTo(time);
    assert.equal(h.getPhase(), 'FAILED');
    assert.equal(h.getSnapshot().haunt.boss.outcome, 'INSUFFICIENT_ROSTER');
    assert.equal(h.getNow(), cp.vt);
    assert.deepEqual(h.getLog().filter((e) => e.type === 'failed').map((e) => e.t), [cp.vt]);
  }
});

test('rebase an active wipe after downtime through both restore entry points and complete it', () => {
  const g = makeHarness();
  startR1(g);
  toFall(g);
  const wipe = g.cmd('p1', 'beginWipe');
  assert.equal(wipe.ok, true);
  g.advance(500);
  const cp = g.h.checkpoint();
  const realNow = cp.real + 90000;
  for (const h of [G.createGuardianHaunt({ checkpoint: cp, startAt: realNow }), G.createGuardianHaunt().restore(cp, realNow)]) {
    assert.equal(h.checkpoint().lastReal, realNow);
    assert.equal(h.getNow(), cp.vt);
    assert.deepEqual(h.getSnapshot('p1'), g.snap('p1'));
    for (const offset of [500, 1500]) {
      assert.equal(h.command('p1', { type: 'holdAck', channelId: wipe.channelId, commandId: 'ack-' + offset, stopGeneration: 0 }, realNow + offset).ok, true);
    }
    const result = h.command('p1', { type: 'finishWipe', channelId: wipe.channelId, commandId: 'finish-restored', stopGeneration: 0 }, realNow + 2500);
    assert.equal(result.outcome, 'GUARDIAN_UNMADE');
    assert.equal(h.getPhase(), 'COMPLETE');
  }
});

test('an empty R3 roster freezes the clock and cannot refill an eliminated spiderling', () => {
  const g = makeHarness({ players: ['p1'], engine: { pauseOnHostDisconnect: false } });
  startR1(g);
  toR3(g, 'p1', { quietOpts: { refill: false } });
  g.walkTo('p1', 'corner-a');
  g.cutWeb('p1', 'web-3');
  const target = aliveEnemies(g).find((enemy) => enemy.kind === 'spiderling');
  g.walkTo('p1', target.nodeId);
  assert.equal(g.cmd('p1', 'strike', { targetId: target.id }).dead, true);
  g.h.setConnected('p1', false, g.getNow());
  g.h.expireSeats(['p1'], g.getNow());
  const before = g.h.checkpoint();
  assert.equal(before.players.length, 0);
  g.advance(60000);
  const after = g.h.checkpoint();
  assert.equal(after.vt, before.vt);
  assert.equal(after.serialN, before.serialN);
  assert.deepEqual(after.enemies, before.enemies);
});

test('down and revive preserve a web entry edge and an idle webbed player cannot sidestep', () => {
  const g = makeHarness();
  startR1(g);
  g.walkTo('p1', 'hall-fork');
  injectHit(g, 'p1', { inMs: 100, damage: 100 });
  assert.equal(g.cmd('p1', 'sidestep').error.code, 'NODE_WEBBED');
  g.advance(100);
  assert.equal(g.snap('p1').you.downed, true);
  assert.equal(g.cmd('p2', 'revive', { targetId: 'p1' }).ok, true);
  g.advance(3000);
  assert.equal(g.snap('p1').you.downed, false);
  assert.equal(g.snap('p1').you.webEntry, 'hall');
  assert.equal(g.cmd('p1', 'move', { toNodeId: 'spine' }).error.code, 'NODE_WEBBED');
  assert.equal(g.cmd('p1', 'move', { toNodeId: 'hall' }).ok, true);
  assert.equal(g.snap('p1').you.webEntry, null);
});

test('private meter differences never change another phone, host, spectator or promoted host snapshot', () => {
  const g = makeHarness({ players: ['p0', 'p1', 'p2'] });
  startR1(g, { host: 'p0' });
  const a = g.h.checkpoint();
  const b = g.h.checkpoint();
  Object.assign(b.players.find((p) => p.id === 'p2'), { hp: 39, sanity: 31 });
  const left = G.createGuardianHaunt({ checkpoint: a });
  const right = G.createGuardianHaunt({ checkpoint: b });
  assert.equal(left.getSnapshot('p2').you.hp, 100);
  assert.equal(left.getSnapshot('p2').you.sanity, 100);
  assert.equal(right.getSnapshot('p2').you.hp, 39);
  assert.equal(right.getSnapshot('p2').you.sanity, 31);
  for (const viewer of ['p0', 'p1', null, 'unrecognized-viewer']) {
    assert.deepEqual(left.getSnapshot(viewer), right.getSnapshot(viewer));
  }
  for (const h of [left, right]) {
    h.setConnected('p0', false);
    assert.equal(h.expireSeats(['p0']).promotedHost, 'p1');
    h.setConnected('p2', false);
    h.setConnected('p2', true);
  }
  assert.deepEqual(left.getSnapshot('p1'), right.getSnapshot('p1'));
  assert.deepEqual(left.getSnapshot(), right.getSnapshot());
  assert.deepEqual(left.getLog(), right.getLog());
});

test('starting R1 preserves a hero who already walked away from hall in PREP', () => {
  const g = makeHarness();
  assert.equal(g.cmd('p1', 'begin').ok, true);
  g.walkTo('p2', 'corner-a');
  assert.equal(g.cmd('p1', 'start').ok, true);
  assert.equal(g.snap('p2').you.nodeId, 'corner-a');
  assert.equal(g.snap().players.find((p) => p.id === 'p2').nodeId, 'corner-a');
});

test('simultaneous party downs outrank a third recovery at the wipe lease deadline', () => {
  const g = makeHarness();
  startR1(g);
  toFall(g);
  assert.equal(g.cmd('p1', 'beginWipe').ok, true);
  tweak(g, (cp) => { cp.boss.recoveries = 2; });
  injectHit(g, 'p1', { inMs: 1500, damage: 100 });
  injectHit(g, 'p2', { inMs: 1500, damage: 100 });
  g.advance(1500);
  assert.equal(g.snap().haunt.boss.recoveries, 3);
  assert.equal(g.snap().players.every((p) => p.downed), true);
  assert.equal(g.snap().haunt.boss.outcome, 'PARTY_WIPED');
  assert.equal(g.h.getPhase(), 'FAILED');
});

test('begin rejects a layout that exposes a forbidden room', () => {
  const g = makeHarness();
  const node = g.h.getGraph().get('cellar-mouth');
  node.tags = [];
  node.forbidden = false;
  assert.equal(g.cmd('p1', 'begin').error.code, 'INVALID_LAYOUT');
  assert.equal(g.h.getPhase(), 'LOBBY');
});

function toThirdWipe(g) {
  startR1(g, { host: hostOf(g) });
  toFall(g);
  for (let recovery = 1; recovery <= 2; recovery += 1) {
    g.advance(G.SUPPRESSED_DURATION_MS);
    assert.equal(g.snap().haunt.boss.recoveries, recovery);
    quiet(g);
    assert.equal(sure(g, 'p2').fell, false);
    g.advance(1000);
    assert.equal(sure(g, 'p2').fell, false);
    g.advance(1000);
    assert.equal(sure(g, 'p2').fell, true);
  }
  const wipe = g.cmd('p1', 'beginWipe');
  assert.equal(wipe.ok, true);
  return wipe.channelId;
}

test('a frozen Striker interruption survives ALL-STOP and restore and counts as the third recovery on resume', () => {
  const g = makeHarness({ players: ['p0', 'p1', 'p2', 'p3'] });
  toThirdWipe(g);
  g.h.setConnected('p0', false, g.getNow());
  g.h.setConnected('p2', false, g.getNow());
  g.h.setConnected('p2', true, g.getNow());
  assert.equal(g.cmd('p3', 'allStop').ok, true);
  g.h.restore(JSON.stringify(g.h.checkpoint()), g.getNow());
  g.h.setConnected('p0', true, g.getNow());
  assert.equal(g.h.getPhase(), 'STOPPED');
  assert.equal(g.snap().haunt.boss.recoveries, 2);
  assert.equal(g.cmd('p0', 'resume').ok, true);
  g.advance(12000);
  assert.equal(g.snap().haunt.boss.outcome, G.RECOVERED_X3_OUTCOME);
  assert.equal(g.h.getLog().filter((e) => e.type === 'guardian-recovered').length, 3);
});

test('a third wipe cancelled at the disconnect grace boundary loses before seat expiry', () => {
  const g = makeHarness({ players: ['p1', 'p2', 'p3'] });
  startR1(g);
  toNameSpoken(g);
  g.walkTo('p2', 'spine');
  g.walkTo('p1', 'mouth');
  g.h.setConnected('p3', false, g.getNow());
  g.advance(30000);
  quiet(g);
  for (const target of [30000, 44000, 55000]) {
    const elapsed = g.h.checkpoint().players.find((p) => p.id === 'p3').goneMs;
    g.advance(target - elapsed);
    assert.equal(sure(g, 'p2').fell, false);
    g.advance(1000);
    assert.equal(sure(g, 'p2').fell, false);
    g.advance(1000);
    assert.equal(sure(g, 'p2').fell, true);
    if (target !== 55000) {
      const wipe = g.cmd('p1', 'beginWipe');
      assert.equal(g.cmd('p1', 'cancel', { channelId: wipe.channelId }).ok, true);
    }
  }
  const wipe = g.cmd('p1', 'beginWipe');
  assert.equal(wipe.ok, true);
  for (let i = 0; i < 2; i += 1) {
    g.advance(1000);
    assert.equal(g.cmd('p1', 'holdAck', { channelId: wipe.channelId }).ok, true);
  }
  g.advance(1000);
  assert.equal(g.h.checkpoint().players.find((p) => p.id === 'p3').goneMs, 60000);
  assert.equal(g.cmd('p1', 'finishWipe', { channelId: wipe.channelId }).error.code, 'ROSTER_UNSETTLED');
  assert.equal(g.cmd('p1', 'cancel', { channelId: wipe.channelId }).ok, true);
  assert.equal(g.snap().haunt.boss.outcome, G.RECOVERED_X3_OUTCOME);
  assert.equal(g.cmd('p2', 'strike', { targetId: 'talos' }).error.code, 'WRONG_PHASE');
  assert.equal(g.cmd('p1', 'finishWipe', { channelId: wipe.channelId }).error.code, 'WRONG_PHASE');
  g.h.expireSeats(['p3'], g.getNow() + 1);
  assert.equal(g.h.checkpoint().boss.fallN, 3);
  assert.equal(g.h.getLog().filter((e) => e.type === 'guardian-unmade').length, 0);
});

test('Guardian expiry: an unused third fall tied with disconnect grace waits only for higher priority roster losses', () => {
  for (const players of [['p1', 'p2'], ['p1', 'p2', 'p3']]) {
    const g = startR1(makeHarness({ players }));
    toNameSpoken(g);
    g.h.setConnected('p2', false, g.getNow());
    const due = g.getNow() + G.DISCONNECT_GRACE_MS;
    // Three complete 14 s cycles (three strikes, then 12 s fallen) end exactly at 60 s.
    g.advance(18000);
    for (let n = 1; n <= 3; n++) {
      quiet(g);
      assert.equal(sure(g, 'p1').fell, false);
      g.advance(1000);
      assert.equal(sure(g, 'p1').fell, false);
      g.advance(1000);
      assert.equal(sure(g, 'p1').fell, true);
      if (n < 3) g.advance(G.SUPPRESSED_DURATION_MS);
    }
    assert.equal(g.getNow() + G.SUPPRESSED_DURATION_MS, due);
    const cp = g.h.checkpoint();
    const outcome = players.length === 2 ? G.INSUFFICIENT_ROSTER_OUTCOME : G.RECOVERED_X3_OUTCOME;
    for (const split of [false, true]) {
      const h = G.createGuardianHaunt({ checkpoint: cp });
      if (split) {
        h.advanceTo(due);
        assert.equal(h.getPhase(), players.length === 2 ? 'R3' : 'FAILED');
      }
      assert.equal(h.expireSeats(['p2'], due).expired, true);
      assert.equal(h.getSnapshot().haunt.boss.recoveries, 3);
      assert.deepEqual(h.getLog().filter((e) => e.type === 'failed').map((e) => e.outcome), [outcome]);
    }
  }
});

test('Guardian expiry: the solo host leaving mid-wipe neither heals nor recovers Talos', () => {
  const g = startR1(makeHarness({ players: ['p1'] }));
  toNameSpoken(g);
  strikeUntilFall(g, 'p1');
  g.walkTo('p1', 'mouth');
  assert.equal(g.cmd('p1', 'beginWipe').ok, true);
  assert.equal(g.snap().haunt.boss.hp, 40);
  g.h.setConnected('p1', false, g.getNow());
  g.h.expireSeats(['p1'], g.getNow() + G.DISCONNECT_GRACE_MS);
  const cp = g.h.checkpoint();
  assert.equal(cp.players.length, 0);
  assert.equal(cp.boss.hp, 40);
  assert.equal(cp.boss.recoveries, 0);
  assert.equal(cp.boss.fall.wipePid, null);
  assert.equal(g.snap().haunt.wipe.active, false);
  assert.equal(g.h.getLog().some((e) => e.type === 'guardian-recovered'), false);
});

test('Guardian expiry: a pending step clears on failure even when there are no attacks to cancel', () => {
  const g = startR1(makeHarness());
  toR3(g, 'p1', { quietOpts: { boss: false } });
  g.walkTo('p1', 'hall');
  g.advance(7500);
  assert.equal(g.snap().haunt.boss.tell.code, 'GUARDIAN_STEP');
  assert.equal(g.snap().haunt.boss.tell.hitInMs, 500);
  assert.deepEqual(g.snap().haunt.tells, []);
  const pending = g.h.checkpoint().boss.pending;
  g.h.setConnected('p1', false, g.getNow());
  g.h.expireSeats(['p1'], g.getNow() + G.DISCONNECT_GRACE_MS);
  const { boss } = g.snap('p2').haunt;
  assert.equal(boss.outcome, G.INSUFFICIENT_ROSTER_OUTCOME);
  assert.equal(boss.tell, null);

  // Older saves could retain a pending, damage-free step past the loss.
  const failed = g.h.checkpoint();
  failed.boss.pending = pending;
  const loaded = G.createGuardianHaunt({ checkpoint: JSON.stringify(failed) });
  assert.equal(loaded.getPhase(), 'FAILED');
  assert.equal(loaded.getSnapshot('p2').haunt.boss.tell, null);
  assert.equal(loaded.checkpoint().boss.pending, null);
  assert.deepEqual(loaded.getLog(), g.h.getLog());
});

test('Guardian expiry: no new bite on the first attack deadline or a split grace deadline', () => {
  for (const split of [false, true]) {
    const g = startR1(makeHarness(), { quiet: false });
    g.h.setConnected('p2', false, g.getNow());
    if (split) {
      // Make 60 s the first check with an eligible target. This tick precedes the host prune.
      g.cmd('p1', 'trackingState', { state: 'limited' });
      g.advance(G.DISCONNECT_GRACE_MS - 1);
      g.cmd('p1', 'trackingState', { state: 'tracking' });
      g.advance(1);
    }
    g.h.expireSeats(['p2'], g.getNow() + (split ? 0 : G.ENEMY_ATTACK_FIRST_MS));
    assert.equal(g.snap().haunt.boss.outcome, G.INSUFFICIENT_ROSTER_OUTCOME);
    assert.equal(g.h.getLog().some((e) => e.type === 'attack-started'), false);
  }
});

test('Guardian expiry: a viable party skips only the tied announcements and keeps the next ordinary cadence', () => {
  const g = startR1(makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] }), { quiet: false });
  g.h.setConnected('p4', false, g.getNow());
  g.setNow(g.getNow() + G.ENEMY_ATTACK_FIRST_MS);
  g.h.expireSeats(['p4'], g.getNow());
  assert.deepEqual(g.snap().haunt.tells, []);
  g.advance(G.ENEMY_ATTACK_EVERY_MS - 1);
  assert.deepEqual(g.snap().haunt.tells, []);
  g.advance(1);
  assert.ok(g.snap().haunt.tells.length);
  quiet(g);
  toR3(g, 'p1', { quietOpts: { boss: false } });
  g.h.setConnected('p3', false, g.getNow());
  g.setNow(g.getNow() + G.TALOS_ANNOUNCE_AT_MS);
  g.h.expireSeats(['p3'], g.getNow());
  assert.equal(g.snap().haunt.boss.tell, null);
  g.advance(G.TALOS_CYCLE_MS - 1);
  assert.equal(g.snap().haunt.boss.tell, null);
  g.advance(1);
  assert.ok(g.snap().haunt.boss.tell);
});

test('Guardian expiry: a tied reinforcement check is skipped once and never banked', () => {
  const g = startR1(makeHarness({ players: ['p1', 'p2', 'p3'] }));
  toR3(g, 'p1', { quietOpts: { refill: false } });
  g.walkTo('p1', 'corner-a');
  g.cutWeb('p1', 'web-3');
  const target = aliveEnemies(g).find((e) => e.kind === 'spiderling');
  g.walkTo('p1', target.nodeId);
  assert.equal(g.cmd('p1', 'strike', { targetId: target.id }).dead, true);
  const serial = g.snap().haunt.spawnSerial;
  g.h.setConnected('p3', false, g.getNow());
  g.setNow(g.getNow() + g.h.checkpoint().round.refillAt - g.h.getNow());
  g.h.expireSeats(['p3'], g.getNow());
  assert.equal(g.snap().haunt.spawnSerial, serial);
  g.advance(G.R3_REFILL_MS - 1);
  assert.equal(g.snap().haunt.spawnSerial, serial);
  g.advance(1);
  assert.equal(g.snap().haunt.spawnSerial, serial + 1);
});

test('Guardian expiry: already announced damage and a completed revive settle on the departure tick', () => {
  const g = startR1(makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] }));
  injectHit(g, 'p2', { inMs: 1, damage: 100 });
  g.advance(1);
  assert.equal(g.cmd('p1', 'revive', { targetId: 'p2' }).ok, true);
  injectHit(g, 'p3', { inMs: G.REVIVE_MS, damage: 7 });
  g.h.setConnected('p4', false, g.getNow());
  g.h.expireSeats(['p4'], g.getNow() + G.REVIVE_MS);
  assert.equal(g.snap('p2').you.hp, G.REVIVE_HP);
  assert.equal(g.snap('p2').you.downed, false);
  assert.equal(g.snap('p3').you.hp, G.PLAYER_HP - 7);
  assert.deepEqual(g.snap().haunt.revives, []);
});

test('round timeout lands at 300000 while a disconnected seat awaits expiry', () => {
  const g = startR1(makeHarness());
  g.advance(240000);
  g.h.setConnected('p2', false, g.getNow());
  g.advance(59999);
  assert.equal(g.h.getPhase(), 'R1');
  g.advance(1);
  assert.equal(g.snap().haunt.boss.outcome, G.ROUND_TIME_UP_OUTCOME);
  g.h.expireSeats(['p2'], g.getNow() + 1);
  assert.deepEqual(g.h.getLog().filter((e) => e.type === 'failed').map((e) => e.t), [300000]);
});

test('web 2 cancels a revive at spawn regardless of clock slicing or an immediate shuttle cut', () => {
  for (const slices of [[1500], [1499, 1]]) {
    const g = startR1(makeHarness({ players: ['p1', 'p2', 'p3'] }));
    toR2(g);
    g.walkTo('p1', 'hall');
    assert.equal(g.cmd('p1', 'pickupItem', { itemId: G.ITEM_ID }).ok, true);
    g.walkTo('p1', 'corner-a');
    const [last, other] = aliveEnemies(g);
    g.walkTo('p3', last.nodeId);
    g.advance(34500 - g.h.getNow());
    tweak(g, (cp) => {
      Object.assign(cp.players.find((p) => p.id === 'p2'), { nodeId: 'corner-a', downed: true, hp: 0 });
      Object.assign(cp.enemies.find((e) => e.id === other.id), { dead: true, hp: 0 });
    });
    assert.equal(g.cmd('p1', 'revive', { targetId: 'p2' }).ok, true);
    for (const ms of slices) g.advance(ms);
    assert.equal(g.cmd('p3', 'strike', { targetId: last.id }).dead, true);
    const spun = g.h.getLog().find((e) => e.type === 'web-spun' && e.webId === 'web-2');
    assert.equal(spun.t, 36000);
    assert.equal(g.snap('p1').you.revive, null);
    assert.equal(g.cmd('p1', 'useItem', { itemId: G.ITEM_ID }).ok, true);
    g.advance(1500);
    assert.equal(g.snap('p2').you.downed, true);
    assert.deepEqual(g.h.getLog().filter((e) => e.type === 'revive-cancelled').map((e) => e.t), [spun.t]);
  }
});

test('host drop after ALL-STOP preserves all three attacks for their full retell', () => {
  for (const dropFirst of [false, true]) {
    const g = startR1(makeHarness(), { quiet: false });
    g.advance(6500);
    const original = g.snap().haunt.tells;
    assert.equal(original.length, 3);
    assert.ok(original.every((a) => a.targetId === 'p1' && a.hitInMs === 500));
    if (dropFirst) g.h.setConnected('p1', false, g.getNow());
    assert.equal(g.cmd('p2', 'allStop').ok, true);
    if (!dropFirst) g.h.setConnected('p1', false, g.getNow());
    g.h.setConnected('p1', true, g.getNow());
    assert.equal(g.cmd('p1', 'resume').ok, true);
    assert.deepEqual(g.snap().haunt.tells, original.map((a) => ({ ...a, hitInMs: 1000 })));
    g.advance(999);
    assert.equal(g.snap('p1').you.hp, 100);
    g.advance(1);
    assert.equal(g.snap('p1').you.hp, 70);
  }
});

test('expiry of the last seat cannot spawn wave two even when wave one is clear', () => {
  const g = startR1(makeHarness({ players: ['p1'], engine: { pauseOnHostDisconnect: false } }));
  toR2(g);
  g.h.setConnected('p1', false, g.getNow());
  killAll(g);
  const serial = g.snap().haunt.spawnSerial;
  g.h.expireSeats(['p1'], g.getNow());
  assert.equal(g.snap().haunt.spawnSerial, serial);
  assert.equal(g.snap().haunt.webs[1].state, 'absent');
});

test('replaying a wipe heartbeat does not extend its lease', () => {
  const g = startR1(makeHarness());
  toFall(g);
  const { channelId } = g.cmd('p1', 'beginWipe');
  const heartbeat = { type: 'holdAck', channelId, commandId: g.nextId(), stopGeneration: g.h.getStopGeneration() };
  g.advance(1000);
  assert.equal(g.h.dispatch('p1', heartbeat, g.getNow()).ok, true);
  g.advance(1000);
  assert.equal(g.h.dispatch('p1', heartbeat, g.getNow()).replayed, true);
  g.advance(499);
  assert.equal(g.snap().haunt.wipe.active, true);
  g.advance(1);
  assert.equal(g.snap().haunt.wipe.active, false);
  assert.equal(g.snap().haunt.boss.recoveries, 1);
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
