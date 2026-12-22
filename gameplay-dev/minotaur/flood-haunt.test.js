'use strict';

const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const F = require('./flood-haunt.js');
const fixture = require('./fixture.js');

const hash = (x) => crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const EQUIV_N = Math.max(50, Number(process.env.FLOOD_EQUIV_N) || 50);

// ------------------------------------------------------------------ harness
function makeHarness(opts = {}) {
  const { players = ['p1', 'p2'], startAt = 1000, ...engine } = opts;
  const h = F.createFloodHaunt(Object.assign({ roomId: 'minotaur-room-a', seed: 42, startAt, matchNonce: 11 }, engine));
  for (const id of players) h.addPlayer({ id, name: id.toUpperCase() });
  let now = startAt;
  let seq = 0;
  const g = { h, players };
  g.cmd = (pid, type, fields = {}) => h.dispatch(pid, Object.assign({ type, commandId: `cmd-${++seq}`, stopGeneration: h.getStopGeneration() }, fields), now);
  g.advance = (ms) => { now += ms; h.advanceTo(now); };
  g.advanceToVt = (vt) => g.advance(vt - h.getNow()); // play phases only: vt == real while nothing is frozen
  g.now = () => now;
  g.setNow = (t) => { now = t; };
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
  g.walkTo = (pid, to) => {
    for (const step of g.path(h.snapshot(pid).you.nodeId, to)) {
      const r = g.cmd(pid, 'move', { toNodeId: step });
      assert.equal(r.ok, true, `move ${pid} -> ${step}: ${JSON.stringify(r)}`);
    }
  };
  g.tweak = (fn) => { const cp = h.checkpoint(); fn(cp); h.restore(cp); };
  g.seat = (cp, pid) => cp.players.find((p) => p.id === pid);
  return g;
}

function begin(g) {
  assert.equal(g.cmd('p1', 'begin').ok, true);
  assert.equal(g.cmd('p1', 'start').ok, true);
  assert.equal(g.h.getPhase(), 'R1');
}

// Kill every live enemy (p1 does the walking) until the phase is `target`; idles in 1 s steps while only a rise is pending.
function killAll(g, target, pid = 'p1') {
  for (let guard = 0; guard < 500 && g.h.getPhase() !== target; guard += 1) {
    const al = g.h.snapshot(pid).haunt.enemies.find((e) => e.alive);
    if (!al) { g.advance(1000); continue; }
    g.walkTo(pid, al.nodeId);
    const r = g.cmd(pid, 'strike', { targetId: al.id });
    if (!r.ok && r.error.code === 'COOLDOWN') g.advance(1000);
  }
  assert.equal(g.h.getPhase(), target);
}

function toR2(g) {
  begin(g);
  killAll(g, 'BREATHER_1');
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R2');
}

function strikeNext(g) {
  const target = g.h.snapshot('p1').haunt.enemies.find((e) => e.alive);
  g.walkTo('p1', target.nodeId);
  assert.equal(g.cmd('p1', 'strike', { targetId: target.id }).dead, true);
}

function toR3(g) {
  toR2(g);
  killAll(g, 'BREATHER_2');
  // Most R3 tests use a known starting point. Move there with real commands, never an automatic teleport.
  g.walkTo('p1', 'hall');
  assert.equal(g.cmd('p1', 'skipBreather').ok, true);
  assert.equal(g.h.getPhase(), 'R3');
}

const dir = (g) => g.h.getDirectorSnapshot().director;
const sched = (g) => dir(g).schedule;
const you = (g, pid) => g.h.snapshot(pid).you;
const flood = (g, pid = 'p1') => g.h.snapshot(pid).haunt.flood;
const warn = (g, pid) => you(g, pid).warning;
const others = (g, pid) => g.players.filter((x) => x !== pid);
const watchman = (g) => dir(g).watchman;

function seal(g, pid) {
  const b = g.cmd(pid, 'beginSeal');
  assert.equal(b.ok, true, JSON.stringify(b));
  g.advance(1000);
  assert.equal(g.cmd(pid, 'holdAck', { channelId: b.channelId }).ok, true);
  g.advance(1000);
  return g.cmd(pid, 'finishSeal', { channelId: b.channelId });
}

// Advance to `vt` in 8 s steps, topping up `pid`'s HP each step so a stranded actor survives the water.
function surviveTo(g, pid, vt) {
  while (g.h.getNow() < vt) {
    g.tweak((cp) => { const p = g.seat(cp, pid); p.hp = 100; p.sanity = 100; });
    g.advanceToVt(Math.min(vt, g.h.getNow() + 8000));
  }
}

// R3 with `pids` gathered at the high room and time advanced to just after rise 1.
function gatheredAfterRise1(g, pids = g.players) {
  toR3(g);
  for (const p of pids) g.walkTo(p, 'mouth');
  g.advanceToVt(sched(g)[0].impactAt);
  assert.equal(flood(g).risesResolved, 1);
}

const errCode = (r) => (r && r.error ? r.error.code : null);

// ------------------------------------------------------------------ section 1/2: setup, lobby, PREP, layout
describe('§1-2 setup, lobby, layout and PREP', () => {
  test('exports match the demon shape and the scenario ids', () => {
    for (const k of ['createFloodHaunt', 'createHaunt', 'SCENARIO_ID', 'DEFINITION_ID', 'MIN_PLAYERS']) assert.ok(F[k] !== undefined, k);
    assert.equal(F.SCENARIO_ID, 'H8-03.high-water');
    assert.equal(F.createHaunt, F.createFloodHaunt);
    assert.equal(F.MIN_PLAYERS, 1);
    const h = F.createFloodHaunt({ seed: 1 });
    for (const m of ['addPlayer', 'join', 'setConnected', 'advanceTo', 'dispatch', 'command', 'getSnapshot', 'snapshot', 'checkpoint',
      'restore', 'expireSeat', 'expireSeats', 'getPhase', 'phase', 'getDirectorSnapshot', 'getRecentLog', 'forceAllStop', 'setTrackingState']) {
      assert.equal(typeof h[m], 'function', m);
    }
  });

  test('the high room is computed by BFS from hall (max depth, ordinal tie-break), never hard-coded', () => {
    const g = makeHarness();
    assert.equal(g.h.getHighRoom(), 'mouth');
    assert.equal(g.cmd('p1', 'begin').highRoom, 'mouth');
    const node = (id, connections, tags = ['standard']) => ({ id, label: id, tags, connections });
    // Depth 2 tie between corner-b and tribute-door. The non-playable far node at depth 3 cannot win.
    const graph = [
      node('hall', ['hall-fork', 'corner-a', 'spine', 'mouth']),
      node('hall-fork', ['tribute-door']), node('tribute-door', []), node('spine', []), node('mouth', []),
      node('corner-a', ['corner-b']), node('corner-b', ['far']), node('far', [], ['outside']),
    ];
    const custom = makeHarness({ seed: 3, graph });
    assert.equal(custom.h.getHighRoom(), 'corner-b');
    toR3(custom);
    assert.equal(flood(custom).highRoom, 'corner-b');
    assert.deepEqual(new Set(dir(custom).expansion), new Set(['hall', 'hall-fork', 'tribute-door', 'spine', 'corner-a', 'mouth']));
    for (const pid of custom.players) custom.walkTo(pid, 'corner-b');
    custom.advanceToVt(sched(custom)[0].impactAt);
    assert.equal(seal(custom, 'p1').ok, true);
    assert.equal(custom.h.getPhase(), 'COMPLETE');
  });

  test('begin rejects an extra playable room, forbidden or missing roles and disconnected playable graphs', () => {
    const badLayout = (edit) => {
      const graph = structuredClone(fixture.config().graph);
      edit(graph, (id) => graph.find((n) => n.id === id));
      const g = makeHarness({ graph });
      assert.equal(g.h.getHighRoom(), null);
      assert.equal(errCode(g.cmd('p1', 'begin')), 'INVALID_LAYOUT');
      assert.equal(g.h.getPhase(), 'LOBBY');
      assert.equal(errCode(g.cmd('p1', 'move', { toNodeId: 'cellar-mouth' })), 'NOT_STARTED');
    };
    badLayout((nodes, get) => { get('cellar-mouth').tags = []; });
    for (const tag of ['no-go', 'stairs', 'outside', 'locked']) {
      badLayout((nodes, get) => { get('mouth').tags = [tag]; });
    }
    badLayout((nodes, get) => { get('hall-fork').forbidden = true; });
    badLayout((nodes, get) => {
      get('mouth').connections = ['cellar-mouth'];
      get('spine').connections = get('spine').connections.filter((id) => id !== 'mouth');
    });
    const pair = makeHarness({ graph: [{ id: 'hall', connections: ['mouth'] }, { id: 'mouth' }] });
    assert.equal(errCode(pair.cmd('p1', 'begin')), 'INVALID_LAYOUT');
  });

  test('playable nodes only: no no-go, stairs, outside or locked node is ever enterable', () => {
    const g = makeHarness();
    assert.equal(g.cmd('p1', 'begin').ok, true);
    g.walkTo('p1', 'spine');
    for (const n of ['stairwell', 'sealed']) assert.equal(errCode(g.cmd('p1', 'move', { toNodeId: n })), 'FORBIDDEN_NODE');
    g.walkTo('p1', 'mouth');
    assert.equal(errCode(g.cmd('p1', 'move', { toNodeId: 'cellar-mouth' })), 'FORBIDDEN_NODE');
    g.walkTo('p1', 'corner-b');
    assert.equal(errCode(g.cmd('p1', 'move', { toNodeId: 'yard' })), 'FORBIDDEN_NODE');
    assert.equal(errCode(g.cmd('p1', 'move', { toNodeId: 'nowhere' })), 'UNKNOWN_NODE');
  });

  test('begin: host only, LOBBY only, every seat connected, supported layout; solo is declared before the haunt starts', () => {
    const g = makeHarness({ players: ['p1', 'p2', 'p3'] });
    assert.equal(errCode(g.cmd('p2', 'begin')), 'NOT_HOST');
    g.h.setConnected('p3', false, g.now());
    assert.equal(errCode(g.cmd('p1', 'begin')), 'NOT_ALL_CONNECTED');
    g.h.setConnected('p3', true, g.now());
    const b = g.cmd('p1', 'begin');
    assert.equal(b.ok, true);
    assert.equal(b.soloHard, false);
    assert.equal(b.soloNotice, null);
    assert.equal(errCode(g.cmd('p1', 'begin')), 'WRONG_PHASE');
    assert.equal(errCode(g.h.addPlayer({ id: 'late' })), 'HAUNT_STARTED');
    const bad = F.createFloodHaunt({ seed: 1, graph: [{ id: 'hall', label: 'hall', tags: ['standard'], connections: [] }, { id: 'x', label: 'x', tags: ['standard'], connections: [] }] });
    bad.addPlayer({ id: 'p1' });
    assert.equal(errCode(bad.dispatch('p1', { type: 'begin', commandId: 'b', stopGeneration: 0 }, 0)), 'INVALID_LAYOUT');
    assert.equal(bad.getPhase(), 'LOBBY');
  });

  test('lobby shows solo: hard and the adaptations before begin; party of 9 is refused', () => {
    const solo = makeHarness({ players: ['p1'] });
    const s = solo.h.snapshot('p1').haunt;
    assert.equal(s.soloNotice, 'solo: hard');
    assert.deepEqual(s.adaptations, { deadlineMs: 240000, requiredLiving: 1, rises: 12 });
    const party = makeHarness({ players: ['p1', 'p2'] });
    assert.deepEqual(party.h.snapshot('p1').haunt.adaptations, { deadlineMs: 180000, requiredLiving: 2, rises: 9 });
    assert.equal(party.h.snapshot('p1').haunt.soloNotice, null);
    const eight = makeHarness({ players: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] });
    assert.equal(errCode(eight.h.addPlayer({ id: 'i' })), 'FULL');
  });

  test('PREP has no find quota, allows movement, needs the host and every connected seat to start', () => {
    const g = makeHarness();
    assert.equal(g.cmd('p1', 'begin').ok, true);
    assert.equal(errCode(g.cmd('p2', 'start')), 'NOT_HOST');
    g.walkTo('p2', 'spine');
    g.h.setConnected('p2', false, g.now());
    assert.equal(errCode(g.cmd('p1', 'start')), 'NOT_ALL_CONNECTED');
    g.h.setConnected('p2', true, g.now());
    g.advance(500000); // PREP has no time limit
    assert.equal(g.h.getPhase(), 'PREP');
    assert.equal(g.cmd('p1', 'start').ok, true);
    assert.equal(g.h.getPhase(), 'R1');
    assert.equal(you(g, 'p1').nodeId, 'hall');
    assert.equal(you(g, 'p2').nodeId, 'spine', 'PREP movement carries into play');
  });

  test('a seat expiring in PREP rebuilds a fresh lobby (fresh nonce, empty replay cache, new generation)', () => {
    const g = makeHarness({ players: ['p1', 'p2', 'p3'] });
    const first = g.h.dispatch('p1', { type: 'begin', commandId: 'same', stopGeneration: 0 }, g.now());
    assert.equal(first.ok, true);
    const nonce0 = g.h.checkpoint().opts.matchNonce;
    g.h.setConnected('p3', false, g.now());
    const res = g.h.expireSeat('p3', g.now());
    assert.equal(res.expired, true);
    assert.equal(g.h.getPhase(), 'LOBBY');
    const cp = g.h.checkpoint();
    assert.deepEqual(cp.players.map((p) => p.id), ['p1', 'p2']);
    assert.notEqual(cp.opts.matchNonce, nonce0);
    assert.equal(cp.lobbyResets, 1);
    assert.equal(cp.stopGeneration, 1);
    assert.equal(cp.seen.length, 0);
    assert.equal(errCode(g.cmd('p1', 'begin', { commandId: 'same', stopGeneration: 0 })), 'STALE_GENERATION');
    const again = g.cmd('p1', 'begin', { commandId: 'same' });
    assert.equal(again.ok, true);
    assert.equal(again.replayed, undefined, 'old replay cache is gone');
    // everyone gone: an empty fresh lobby that can be joined again
    const g2 = makeHarness();
    g2.cmd('p1', 'begin');
    for (const p of g2.players) g2.h.setConnected(p, false, g2.now());
    g2.h.expireSeats(['p2', 'p1'], g2.now());
    assert.equal(g2.h.getPhase(), 'LOBBY');
    assert.equal(g2.h.checkpoint().players.length, 0);
    assert.equal(g2.h.addPlayer({ id: 'n1' }).ok, true);
  });

  test('PREP expiry under ALL-STOP releases the latch for a survivor, a promoted host or a fresh party', () => {
    for (const removed of [['p2'], ['p1'], ['p1', 'p2']]) {
      const g = makeHarness();
      assert.equal(g.cmd('p1', 'begin', { commandId: 'first' }).ok, true);
      assert.equal(g.cmd('p1', 'pickupItem', { itemId: 'sandbag-1' }).ok, true);
      assert.equal(g.cmd('p1', 'allStop').ok, true);
      const before = g.h.checkpoint();
      assert.equal(g.h.getPhase(), 'STOPPED');
      for (const id of removed) g.h.setConnected(id, false, g.now());
      g.h.restore(g.h.checkpoint());
      const result = g.h.expireSeats(removed, g.now());
      assert.equal(result.lobbyReset, true);
      const cp = g.h.checkpoint();
      assert.equal(g.h.getPhase(), 'LOBBY');
      assert.equal(cp.stopGeneration, before.stopGeneration + 1);
      assert.notEqual(cp.opts.matchNonce, before.opts.matchNonce);
      assert.deepEqual(cp.seen, []);
      assert.equal(cp.stopped, false);
      assert.equal(cp.hostPaused, false);
      assert.ok(cp.items.every((it) => it.state === 'STAGED' && it.carriedBy === null));
      const survivor = g.players.find((id) => !removed.includes(id));
      assert.equal(g.h.getHost(), survivor || null);
      if (!survivor) assert.equal(g.h.join({ id: 'new' }).ok, true);
      const host = survivor || 'new';
      assert.equal(errCode(g.cmd(host, 'resume')), 'NOT_STOPPED');
      const again = g.cmd(host, 'begin', { commandId: 'first' });
      assert.equal(again.replayed, undefined);
      assert.equal(again.soloHard, true);
      assert.equal(g.cmd(host, 'start').phase, 'R1');
    }
  });
});

// ------------------------------------------------------------------ section 5: R1 water in the walls
describe('§5 R1 water in the walls', () => {
  test('three swarm spawn in repeating corner-a, corner-b, spine order with public serial ids', () => {
    const g = makeHarness();
    begin(g);
    const e = g.h.snapshot('p2').haunt.enemies;
    assert.deepEqual(e.map((x) => x.id), ['swarm-01', 'swarm-02', 'swarm-03']);
    assert.deepEqual(e.map((x) => x.nodeId), F.SPAWN_ORDER);
    assert.ok(e.every((x) => x.health === F.SWARM_HEALTH && x.alive));
    const log = g.h.getRecentLog(50).map((x) => x.type);
    assert.ok(log.includes('ambient-water'));
    assert.ok(log.includes('round-started'));
    assert.equal(g.h.snapshot('p1').haunt.flood.floodedNodes.length, 0, 'no water damage in R1');
  });

  test('strike: server damage only, cooldown 1000 ms, range 1 hop, every error code', () => {
    const g = makeHarness();
    begin(g);
    assert.equal(errCode(g.cmd('p1', 'strike')), 'INVALID_COMMAND');
    assert.equal(errCode(g.cmd('p1', 'strike', { targetId: 'swarm-02' })), 'OUT_OF_RANGE'); // corner-b is 2 hops from hall
    assert.equal(errCode(g.cmd('p1', 'strike', { targetId: 'ghost' })), 'NOT_IN_WAVE');
    const hit = g.cmd('p1', 'strike', { targetId: 'swarm-01', amount: 9999 }); // a client amount is ignored
    assert.equal(hit.ok, true);
    assert.equal(hit.damage, F.STRIKE_DAMAGE);
    assert.equal(hit.dead, true);
    assert.equal(errCode(g.cmd('p1', 'strike', { targetId: 'swarm-01' })), 'COOLDOWN');
    g.advance(F.STRIKE_COOLDOWN_MS - 1);
    assert.equal(errCode(g.cmd('p1', 'strike', { targetId: 'swarm-01' })), 'COOLDOWN');
    g.advance(1);
    assert.equal(errCode(g.cmd('p1', 'strike', { targetId: 'swarm-01' })), 'TARGET_DEAD');
    assert.equal(errCode(g.cmd('p2', 'strike', { targetId: 'swarm-01' })), 'TARGET_DEAD'); // the cooldown is per actor
  });

  test('round clears heal and remove enemies while skipped and timed breathers preserve physical positions', () => {
    const g = makeHarness();
    begin(g);
    g.walkTo('p2', 'spine');
    g.tweak((cp) => { g.seat(cp, 'p2').hp = 13; g.seat(cp, 'p2').sanity = 4; });
    killAll(g, 'BREATHER_1');
    for (const p of g.players) {
      const y = you(g, p);
      assert.equal(y.nodeId, 'spine');
      assert.equal(y.hp, 100);
      assert.equal(y.sanity, 100);
    }
    const sn = g.h.snapshot('p1');
    assert.equal(sn.haunt.enemies.length, 0);
    assert.equal(sn.haunt.breather.remainingMs, 45000);
    g.walkTo('p2', 'corner-b');
    assert.equal(g.cmd('p1', 'skipBreather').ok, true);
    assert.equal(you(g, 'p2').nodeId, 'corner-b');
    killAll(g, 'BREATHER_2');
    assert.equal(you(g, 'p2').nodeId, 'corner-b');
    g.walkTo('p2', 'mouth');
    g.advance(g.h.snapshot('p1').haunt.breather.remainingMs);
    assert.equal(g.h.getPhase(), 'R3');
    assert.equal(you(g, 'p2').nodeId, 'mouth');
    assert.equal(flood(g).arrivals.inside, 1);
    assert.equal(errCode(g.cmd('p2', 'beginSeal')), 'SEAL_NOT_OPEN');
  });

  test('swarm move every 4000 ms toward the nearest hero, check attacks at 6000 ms with a public 1000 ms tell', () => {
    const g = makeHarness();
    begin(g);
    g.advance(3999);
    assert.deepEqual(g.h.snapshot('p1').haunt.enemies.map((x) => x.nodeId), ['corner-a', 'corner-b', 'spine']);
    g.advance(1);
    assert.deepEqual(g.h.snapshot('p1').haunt.enemies.map((x) => x.nodeId), ['hall', 'corner-a', 'hall-fork']);
    g.advance(1999);
    assert.equal(g.h.snapshot('p1').haunt.attacks.length, 0);
    g.advance(1);
    const tells = g.h.snapshot('p2').haunt.attacks;
    assert.equal(tells.length, 3, 'a public tell for every enemy within one hop');
    assert.ok(tells.every((t) => t.hitInMs === F.TELEGRAPH_MS && t.targetId === 'p1' && t.nodeId === 'hall'));
    g.advance(F.TELEGRAPH_MS);
    assert.equal(you(g, 'p1').hp, 100 - 3 * F.SWARM_DAMAGE);
    assert.equal(you(g, 'p2').hp, 100);
    assert.equal(you(g, 'p1').sanity, 100, 'swarm hits cost no sanity');
  });

  test('a target that left its locked node is missed; sidestep only in the last 500 ms and evades every aimed attack', () => {
    const miss = makeHarness();
    begin(miss);
    miss.advance(6500);
    miss.walkTo('p1', 'corner-a');
    miss.advance(500);
    assert.equal(you(miss, 'p1').hp, 100, 'locked node left: the attacks miss');
    assert.ok(miss.h.getRecentLog(30).some((e) => e.type === 'attack-resolved' && e.outcome === 'missed'));

    const g = makeHarness();
    begin(g);
    assert.equal(errCode(g.cmd('p1', 'sidestep')), 'NO_CHARGE');
    g.advance(6000);
    g.advance(499);
    assert.equal(errCode(g.cmd('p1', 'sidestep')), 'TOO_EARLY');
    g.advance(1);
    assert.equal(g.h.snapshot('p1').haunt.attacks.length, 3, 'a rejected sidestep changes nothing');
    const r = g.cmd('p1', 'sidestep');
    assert.equal(r.ok, true);
    assert.equal(r.evaded, 3);
    g.advance(500);
    assert.equal(you(g, 'p1').hp, 100);
  });

  test('R1 anti-stall: ROUND_TIME_UP after 300000 ms', () => {
    const g = makeHarness();
    begin(g);
    assert.equal(g.h.snapshot('p1').haunt.roundDeadlineMs, F.ROUND_TIME_LIMIT_MS);
    g.tweak((cp) => { cp.enemies = []; });
    g.advance(F.ROUND_TIME_LIMIT_MS - 1);
    assert.equal(g.h.getPhase(), 'R1');
    g.advance(1);
    assert.equal(g.h.getPhase(), 'FAILED');
    assert.equal(g.h.snapshot('p1').haunt.outcome, F.ROUND_TIME_UP_OUTCOME);
  });

  test('R1 loss: PARTY_WIPED when every hero is down', () => {
    const g = makeHarness();
    begin(g);
    g.tweak((cp) => { for (const p of cp.players) p.hp = 10; });
    g.advance(7000); // three hits on p1 at 7000
    g.tweak((cp) => { g.seat(cp, 'p2').hp = 1; });
    assert.equal(you(g, 'p1').downed, true);
    assert.equal(g.h.getPhase(), 'R1', 'p2 still lives');
    g.tweak((cp) => { g.seat(cp, 'p2').downed = true; g.seat(cp, 'p2').hp = 0; });
    g.advance(1);
    assert.equal(g.h.getPhase(), 'FAILED');
    assert.equal(g.h.snapshot('p1').haunt.outcome, F.PARTY_WIPED_OUTCOME);
  });
});

// ------------------------------------------------------------------ section 5: R2 the first rooms go
describe('§5 R2 the first rooms go (Watchman, two waves, rehearsal rise)', () => {
  test('the Watchman is announced publicly at R2 entry and is a seeded pick over the sorted living seats', () => {
    const g = makeHarness({ players: ['p1', 'p2', 'p3'] });
    begin(g);
    assert.equal(g.h.snapshot('p1').haunt.flood.watchman, null, 'not chosen before R2');
    killAll(g, 'BREATHER_1');
    g.cmd('p1', 'skipBreather');
    const sn = g.h.snapshot('p3');
    const w = sn.haunt.flood.watchman;
    assert.ok(['p1', 'p2', 'p3'].includes(w));
    assert.equal(sn.players.filter((p) => p.role === 'watchman').length, 1);
    assert.equal(sn.players.find((p) => p.id === w).role, 'watchman');
    assert.ok(g.h.getRecentLog(40).some((e) => e.type === 'watchman-announced' && e.playerId === w));
    // same seed + nonce -> same pick; the pick varies with the nonce
    const picks = new Set();
    for (let n = 0; n < 24; n += 1) {
      const g2 = makeHarness({ players: ['p1', 'p2', 'p3'], matchNonce: 100 + n });
      toR2(g2);
      picks.add(g2.h.snapshot('p1').haunt.flood.watchman);
      if (n === 0) { const g3 = makeHarness({ players: ['p1', 'p2', 'p3'], matchNonce: 100 }); toR2(g3); assert.equal(g3.h.snapshot('p1').haunt.flood.watchman, g2.h.snapshot('p1').haunt.flood.watchman); }
    }
    assert.ok(picks.size >= 2, 'the nonce steers the pick');
  });

  test('wave one is two swarm; wave two (+ the secret rehearsal) starts when wave one clears', () => {
    const g = makeHarness();
    toR2(g);
    let sn = g.h.snapshot('p1');
    assert.equal(sn.haunt.enemies.length, 2);
    assert.deepEqual(sn.haunt.wave, { index: 1, total: 2, remainingAlive: 2 });
    assert.equal(dir(g).rehearsal, null);
    for (let i = 0; i < 80 && g.h.snapshot('p1').haunt.wave.index === 1; i += 1) {
      const al = g.h.snapshot('p1').haunt.enemies.find((e) => e.alive);
      g.walkTo('p1', al.nodeId);
      if (!g.cmd('p1', 'strike', { targetId: al.id }).ok) g.advance(1000);
    }
    sn = g.h.snapshot('p1');
    assert.equal(sn.haunt.wave.index, 2);
    assert.equal(sn.haunt.enemies.filter((e) => e.alive).length, 2);
    const r = dir(g).rehearsal;
    assert.ok(['hall-fork', 'corner-a'].includes(r.node), 'a neighbour of hall');
    const delay = r.impactAt - g.h.getNow();
    assert.ok(delay >= F.REHEARSAL_MIN_MS && delay <= F.REHEARSAL_MAX_MS && Number.isInteger(delay));
    assert.equal(r.openAt, r.impactAt - F.WARNING_LEAD_MS);
  });

  test('a star layout keeps the high room dry even when every playable room borders hall', () => {
    const leaves = ['corner-a', 'corner-b', 'hall-fork', 'mouth', 'spine', 'tribute-door'];
    const graph = ['hall', ...leaves].map((id) => ({
      id, label: id, tags: ['standard'], connections: id === 'hall' ? leaves : ['hall'],
    }));
    const g = makeHarness({ graph, seed: 42, matchNonce: 5 });
    toR2(g);
    assert.equal(g.h.getHighRoom(), 'corner-a');
    strikeNext(g);
    g.advance(1000);
    strikeNext(g);
    g.walkTo('p2', 'corner-a');
    const r = dir(g).rehearsal;
    assert.equal(r.impactAt, 14165);
    g.advanceToVt(r.openAt);
    assert.equal(warn(g, watchman(g)).rise.target, r.node);
    g.advanceToVt(r.impactAt);
    assert.ok(leaves.includes(r.node));
    assert.notEqual(r.node, 'corner-a');
    assert.deepEqual(flood(g).floodedNodes, [{ nodeId: r.node, floodedAt: 14165 }]);
    g.walkTo('p1', r.node);
    g.advanceToVt(17165);
    assert.equal(you(g, 'p1').sanity, F.PLAYER_SANITY - F.WATER_SANITY);
    assert.equal(you(g, 'p2').sanity, F.PLAYER_SANITY);
    assert.ok(!g.h.getLog().some((e) => e.type === 'damage' && e.playerId === 'p2' && e.source === 'water'));
  });

  test('the Watchman gets a private 5 s warning, the rise floods the neighbour, nodes tick 8 HP + 6 Sanity every 3 s', () => {
    const g = makeHarness();
    toR2(g);
    for (let i = 0; i < 80 && g.h.snapshot('p1').haunt.wave.index === 1; i += 1) {
      const al = g.h.snapshot('p1').haunt.enemies.find((e) => e.alive);
      g.walkTo('p1', al.nodeId);
      if (!g.cmd('p1', 'strike', { targetId: al.id }).ok) g.advance(1000);
    }
    const r = dir(g).rehearsal;
    const W = watchman(g);
    const O = others(g, W)[0];
    g.advanceToVt(r.openAt - 1);
    assert.equal(warn(g, W).rise, null);
    g.advance(1);
    const wv = warn(g, W).rise;
    assert.deepEqual([wv.phase, wv.ordinal, wv.target, wv.remainingMs, wv.shared], ['R2', 1, r.node, F.WARNING_LEAD_MS, false]);
    assert.equal(warn(g, O).rise, null);
    g.advance(1500);
    assert.equal(warn(g, W).rise.remainingMs, F.WARNING_LEAD_MS - 1500);
    g.advanceToVt(r.impactAt - 1);
    assert.equal(warn(g, W).rise.remainingMs, 1);
    assert.deepEqual(g.h.snapshot(O).haunt.flood.floodedNodes, []);
    g.advance(1);
    assert.equal(warn(g, W).rise, null, 'the warning ends strictly at impact');
    assert.deepEqual(g.h.snapshot(O).haunt.flood.floodedNodes.map((n) => n.nodeId), [r.node]);
    assert.equal(you(g, 'p2').sanity, 100, 'no hit for the flood itself');
    // entering a flooded node is free; the node clock is per node and started at the flood
    g.walkTo('p2', r.node);
    g.advance(2999);
    assert.equal(you(g, 'p2').sanity, 100);
    g.advance(1);
    assert.equal(you(g, 'p2').sanity, 100 - F.WATER_SANITY);
    g.walkTo('p2', 'hall');
    g.walkTo('p2', r.node); // changing nodes does not restart the clock
    g.advance(2999);
    assert.equal(you(g, 'p2').sanity, 100 - F.WATER_SANITY);
    g.advance(1);
    assert.equal(you(g, 'p2').sanity, 100 - 2 * F.WATER_SANITY);
    assert.ok(you(g, 'p2').hp <= 100 - 2 * F.WATER_HP);
  });

  test('R2 needs all four kills AND the rehearsal rise; BREATHER_2 drains the water and erases the rehearsal', () => {
    const g = makeHarness();
    toR2(g);
    // kill everything as fast as possible: the round must still wait for the rise
    for (let i = 0; i < 120 && g.h.getPhase() === 'R2' && g.h.snapshot('p1').haunt.enemies.some((e) => e.alive); i += 1) {
      const al = g.h.snapshot('p1').haunt.enemies.find((e) => e.alive);
      g.walkTo('p1', al.nodeId);
      if (!g.cmd('p1', 'strike', { targetId: al.id }).ok) g.advance(1000);
    }
    const r = dir(g).rehearsal;
    if (g.h.getNow() < r.impactAt) {
      assert.equal(g.h.getPhase(), 'R2', 'all four dead but the rise has not landed');
      g.advanceToVt(r.impactAt - 1);
      assert.equal(g.h.getPhase(), 'R2');
      g.advance(1);
    }
    assert.equal(g.h.getPhase(), 'BREATHER_2');
    const sn = g.h.snapshot('p1');
    assert.deepEqual(sn.haunt.flood.floodedNodes, []);
    assert.equal(dir(g).rehearsal, null);
    assert.equal(dir(g).warning, null);
    g.cmd('p1', 'skipBreather');
    const f = flood(g);
    assert.deepEqual([f.floodedNodes.length, f.sealHp, f.risesResolved], [0, 0, 0], 'no rehearsal or seal carry into R3');
  });

  for (const split of [false, true]) {
    test('R2 impact on duo expiry fails before round clear (' + (split ? 'separate clock tick' : 'one host call') + ')', () => {
      const g = makeHarness({ seed: 42, matchNonce: 11 });
      toR2(g);
      assert.equal(g.h.getNow(), 2000);
      assert.equal(g.h.setConnected('p2', false, g.now()).ok, true);
      strikeNext(g);
      // This seed draws an 11,518 ms rehearsal. Time the final wave to the 60 s cutoff.
      g.advanceToVt(50482);
      strikeNext(g);
      assert.equal(dir(g).rehearsal.impactAt, 62000);
      for (let i = 0; i < 2; i += 1) { g.advance(1000); strikeNext(g); }
      g.advanceToVt(61999);
      assert.equal(g.h.getPhase(), 'R2');
      assert.equal(g.h.snapshot('p1').haunt.wave.remainingAlive, 0);
      if (split) {
        g.advance(1);
        assert.equal(g.h.getPhase(), 'R2');
        g.walkTo('p1', 'hall');
        assert.equal(g.h.getPhase(), 'R2', 'a command between the impact and host expiry cannot clear the round');
      }
      assert.equal(g.h.expireSeats(['p2'], g.now() + (split ? 0 : 1)).expired, true);
      assert.equal(g.h.getNow(), 62000);
      assert.equal(g.h.getPhase(), 'FAILED');
      assert.equal(g.h.snapshot('p1').haunt.outcome, F.INSUFFICIENT_ROSTER_OUTCOME);
      assert.ok(!g.h.getLog().some((e) => e.type === 'round-cleared' && e.round === 2));
    });
  }

  test('solo: the only player is the Watchman and gets the tutorial warning', () => {
    const g = makeHarness({ players: ['p1'] });
    toR2(g);
    assert.equal(g.h.snapshot('p1').haunt.flood.watchman, 'p1');
    for (let i = 0; i < 80 && g.h.snapshot('p1').haunt.wave.index === 1; i += 1) {
      const al = g.h.snapshot('p1').haunt.enemies.find((e) => e.alive);
      g.walkTo('p1', al.nodeId);
      if (!g.cmd('p1', 'strike', { targetId: al.id }).ok) g.advance(1000);
    }
    g.advanceToVt(dir(g).rehearsal.openAt);
    assert.equal(warn(g, 'p1').rise.phase, 'R2');
  });
});

// ------------------------------------------------------------------ section 5: R3 the rise and the seal
describe('§5 R3 the rise and the seal', () => {
  test('R3 starts clean after walking home: no water, no warning, seal HP 0, clock 180 s', () => {
    const g = makeHarness();
    toR3(g);
    const f = flood(g);
    assert.equal(f.highRoom, 'mouth');
    assert.deepEqual([f.floodedNodes.length, f.sealHp, f.risesResolved, f.risesTotal, f.sealOpen], [0, 0, 0, 9, false]);
    assert.equal(f.deadlineRemainingMs, F.R3_TIMER_MULTI_MS);
    assert.deepEqual(f.arrivals, { inside: 0, living: 2, required: 2 });
    for (const p of g.players) { assert.equal(you(g, p).nodeId, 'hall'); assert.equal(warn(g, p).rise, null); }
    assert.equal(g.h.snapshot('p1').haunt.enemies.length, 0, 'no R3 swarm');
    assert.equal(errCode(g.cmd('p1', 'strike', { targetId: 'swarm-01' })), 'WRONG_PHASE');
  });

  test('private schedule shape over 50 seeds: slots, strict order, last rise before the deadline, expansion by BFS depth', () => {
    const firstOfRing1 = new Set();
    const surgeSeen = new Set();
    for (let s = 0; s < 50; s += 1) {
      const g = makeHarness({ seed: s, matchNonce: s * 31 + 7, players: s % 5 === 0 ? ['p1'] : ['p1', 'p2'] });
      toR3(g);
      const T = g.h.getNow();
      const total = s % 5 === 0 ? F.RISES_SOLO : F.RISES_MULTI;
      const D = T + (s % 5 === 0 ? F.R3_TIMER_SOLO_MS : F.R3_TIMER_MULTI_MS);
      const sc = sched(g);
      assert.equal(sc.length, total);
      sc.forEach((r, i) => {
        assert.ok(Number.isInteger(r.impactAt));
        const lo = T + i * F.RISE_SLOT_MS + F.RISE_MIN_OFFSET_MS;
        assert.ok(r.impactAt >= lo && r.impactAt <= lo + (F.RISE_MAX_OFFSET_MS - F.RISE_MIN_OFFSET_MS), `rise ${i + 1} in its slot`);
        if (i > 0) assert.ok(r.impactAt > sc[i - 1].impactAt);
        assert.notEqual(r.surge, 'mouth', 'the surge never targets the high room');
        assert.ok(['hall', 'hall-fork', 'corner-a', 'tribute-door', 'spine', 'corner-b'].includes(r.surge));
        surgeSeen.add(r.surge);
      });
      assert.ok(sc[total - 1].impactAt < D, 'the last impact strictly precedes the deadline');
      const ex = dir(g).expansion;
      assert.equal(ex.length, 6);
      assert.equal(ex[0], 'hall');
      assert.deepEqual(new Set(ex.slice(1, 3)), new Set(['hall-fork', 'corner-a']));
      assert.deepEqual(new Set(ex.slice(3)), new Set(['tribute-door', 'spine', 'corner-b']));
      firstOfRing1.add(ex[1]);
    }
    assert.equal(firstOfRing1.size, 2, 'the shuffle inside a depth is real');
    assert.equal(surgeSeen.size, 6, 'every non-high node can be a surge target');
  });

  test('the schedule is steered only by seed, nonce and the roster, never by what players did', () => {
    const a = makeHarness({ seed: 9, matchNonce: 5 });
    toR3(a);
    const b = makeHarness({ seed: 9, matchNonce: 5 });
    begin(b);
    b.walkTo('p2', 'spine'); // different PREP-less play: different movement and kill order
    killAll(b, 'BREATHER_1', 'p2');
    b.cmd('p1', 'skipBreather');
    killAll(b, 'BREATHER_2', 'p2');
    b.cmd('p1', 'skipBreather');
    const rel = (g) => sched(g).map((r) => [r.impactAt - g.h.getNow(), r.surge]);
    assert.deepEqual(rel(a), rel(b));
    assert.deepEqual(dir(a).expansion, dir(b).expansion);
    const c = makeHarness({ seed: 9, matchNonce: 6 });
    toR3(c);
    assert.notDeepEqual(rel(a), rel(c));
  });

  test('a rise: private warning 5 s early, then flood the next expansion node, damage the seal, one surge hit', () => {
    const g = makeHarness();
    toR3(g);
    const W = watchman(g);
    const O = others(g, W)[0];
    const r1 = sched(g)[0];
    g.walkTo(O, r1.surge === 'hall' ? 'hall' : r1.surge); // stand on the surge node
    g.advanceToVt(r1.impactAt - F.WARNING_LEAD_MS - 1);
    assert.equal(warn(g, W).rise, null);
    g.advance(1);
    const wv = warn(g, W).rise;
    assert.deepEqual([wv.phase, wv.ordinal, wv.target, wv.remainingMs], ['R3', 1, r1.surge, 5000]);
    assert.equal(wv.haptic, true);
    assert.equal(wv.audible, false, 'no audible private cue');
    g.advanceToVt(r1.impactAt - 1);
    assert.equal(you(g, O).sanity, 100);
    assert.equal(g.h.snapshot(O).haunt.flood.floodedNodes.length, 0);
    g.advance(1);
    assert.equal(warn(g, W).rise, null);
    const f = flood(g, O);
    assert.deepEqual(f.floodedNodes.map((n) => n.nodeId), ['hall'], 'rise 1 floods the first expansion node (hall)');
    assert.equal(f.risesResolved, 1);
    assert.equal(f.sealOpen, true);
    const ev = g.h.getRecentLog(40).filter((e) => e.type === 'rise' && e.phase === 'R3');
    assert.deepEqual([ev[0].ordinal, ev[0].flooded, ev[0].surge, ev[0].sound], [1, 'hall', r1.surge, 'water-rise']);
    assert.equal(you(g, O).sanity, 100 - F.WATER_SANITY, 'the surge hit lands on the target occupant even if dry');
    assert.equal(you(g, O).hp, 100 - F.WATER_HP);
    assert.equal(you(g, W).hp, 100 - (r1.surge === 'hall' ? F.WATER_HP : 0), 'the Watchman waits at hall: hit only if hall is the surge');
  });

  test('water hits coalesce per actor per timestamp (a node tick and a surge at the same instant cost one hit)', () => {
    const g = makeHarness();
    toR3(g);
    g.tweak((cp) => {
      const r = cp.r3.rises[0];
      r.impactAt = cp.vt + 10000; r.openAt = r.impactAt - 5000; r.surge = 'hall';
      cp.flood.nodes = [{ nodeId: 'hall', floodedAt: cp.vt, nextTickAt: cp.vt + 10000 }];
    });
    g.advance(10000);
    for (const p of g.players) {
      assert.equal(you(g, p).hp, 100 - F.WATER_HP, p);
      assert.equal(you(g, p).sanity, 100 - F.WATER_SANITY, p);
    }
  });

  test('the high room is always dry: nothing floods it, nothing surges it, nothing there ever takes a hit', () => {
    const g = makeHarness();
    toR3(g);
    for (const p of g.players) g.walkTo(p, 'mouth');
    g.advanceToVt(dir(g).schedule[8].impactAt + 20000);
    const f = flood(g);
    assert.equal(f.risesResolved, 9);
    assert.equal(f.floodedNodes.length, 6, 'all six non-high nodes eventually flood');
    assert.ok(!f.floodedNodes.some((n) => n.nodeId === 'mouth'));
    for (const p of g.players) { assert.equal(you(g, p).hp, 100); assert.equal(you(g, p).sanity, 100); }
  });

  test('solo: 240 s clock and 12 rises fit; the lone player is the Watchman', () => {
    const g = makeHarness({ players: ['p1'] });
    toR3(g);
    assert.equal(g.h.snapshot('p1').haunt.soloNotice, 'solo: hard');
    assert.equal(flood(g).deadlineRemainingMs, F.R3_TIMER_SOLO_MS);
    assert.equal(sched(g).length, 12);
    assert.equal(watchman(g), 'p1');
    g.walkTo('p1', 'mouth');
    g.advanceToVt(sched(g)[11].impactAt);
    assert.equal(flood(g).risesResolved, 12);
    assert.equal(g.h.getPhase(), 'R3');
  });

  test('seal: not open before rise one, only at the high room, 2 s hold, exclusive, SEAL_FULL when whole', () => {
    const g = makeHarness({ players: ['p1', 'p2', 'p3'] });
    toR3(g);
    for (const p of ['p1', 'p2']) g.walkTo(p, 'mouth');
    g.walkTo('p3', 'spine');
    assert.equal(errCode(g.cmd('p1', 'beginSeal')), 'SEAL_NOT_OPEN');
    g.advanceToVt(sched(g)[0].impactAt);
    assert.equal(errCode(g.cmd('p3', 'beginSeal')), 'NOT_AT_SEAL');
    const b = g.cmd('p1', 'beginSeal');
    assert.equal(b.ok, true);
    assert.equal(b.completeAt - g.h.getNow(), F.SEAL_HOLD_MS);
    assert.equal(errCode(g.cmd('p2', 'beginSeal')), 'SEAL_BUSY');
    assert.equal(g.h.snapshot('p2').haunt.flood.repair.holderId, 'p1');
    g.advance(1000);
    g.cmd('p1', 'holdAck', { channelId: b.channelId });
    g.advance(1000);
    const f = g.cmd('p1', 'finishSeal', { channelId: b.channelId });
    assert.equal(f.ok, true);
    assert.equal(f.sealHp, F.SEAL_MAX_HP);
    assert.equal(g.h.getPhase(), 'R3', 'p3 is still outside');
    assert.equal(errCode(g.cmd('p1', 'beginSeal')), 'SEAL_FULL');
  });

  test('WIN FLOOD_HIGH_ROOM_SEALED: everyone inside with the seal up, before the clock ends', () => {
    const g = makeHarness();
    gatheredAfterRise1(g);
    assert.equal(seal(g, 'p1').ok, true);
    assert.equal(g.h.getPhase(), 'COMPLETE');
    assert.equal(g.h.snapshot('p1').haunt.outcome, F.SEALED_OUTCOME);
    assert.equal(g.h.getRecentLog(5).pop().outcome, F.SEALED_OUTCOME);
  });

  test('seal on arrival: sealing early then the last arrival wins immediately (no endurance phase)', () => {
    const g = makeHarness();
    toR3(g);
    g.walkTo('p1', 'mouth');
    g.advanceToVt(sched(g)[0].impactAt);
    seal(g, 'p1');
    assert.equal(g.h.getPhase(), 'R3', 'p2 is still outside');
    g.walkTo('p2', 'spine');
    assert.equal(g.h.getPhase(), 'R3');
    g.walkTo('p2', 'mouth');
    assert.equal(g.h.getPhase(), 'COMPLETE');
  });

  test('early seal with an outside survivor: five impacts break it, re-seal, then gather and win', () => {
    const g = makeHarness();
    toR3(g);
    g.walkTo('p1', 'mouth');
    g.walkTo('p2', 'spine');
    const keepAlive = () => g.tweak((cp) => { g.seat(cp, 'p2').hp = 100; g.seat(cp, 'p2').sanity = 100; });
    g.advanceToVt(sched(g)[0].impactAt);
    assert.equal(seal(g, 'p1').ok, true);
    assert.equal(flood(g).sealHp, 50);
    for (let i = 1; i <= 5; i += 1) {
      keepAlive();
      g.advanceToVt(sched(g)[i].impactAt);
      assert.equal(flood(g).sealHp, 50 - 10 * i);
      assert.equal(g.h.getPhase(), 'R3', 'a broken or damaged seal never ends the haunt');
    }
    assert.equal(flood(g).sealHp, 0, 'five subsequent impacts break it');
    assert.equal(errCode(g.cmd('p2', 'move', { toNodeId: 'mouth' })), null);
    g.walkTo('p2', 'spine');
    keepAlive();
    assert.equal(seal(g, 'p1').ok, true);
    assert.equal(flood(g).sealHp, 50);
    assert.equal(g.h.getPhase(), 'R3', 'p2 is outside again');
    g.walkTo('p2', 'mouth');
    assert.equal(g.h.getPhase(), 'COMPLETE');
  });

  test('a rise during a repair still damages the seal and does not interrupt the sealer', () => {
    const g = makeHarness();
    gatheredAfterRise1(g, ['p1']);
    g.walkTo('p2', 'spine');
    seal(g, 'p1');
    const hp0 = flood(g).sealHp;
    g.tweak((cp) => { g.seat(cp, 'p2').hp = 100; });
    g.advanceToVt(sched(g)[1].impactAt - 1500);
    const b = g.cmd('p1', 'beginSeal');
    assert.equal(errCode(b), 'SEAL_FULL', 'whole seal cannot be re-sealed');
    g.advanceToVt(sched(g)[1].impactAt);
    assert.equal(flood(g).sealHp, hp0 - 10);
    // Start with 40 HP and hold *across* the third rise. The outside survivor stays in a dry room.
    g.advanceToVt(sched(g)[2].impactAt - 1000);
    const b2 = g.cmd('p1', 'beginSeal');
    assert.equal(b2.ok, true);
    g.advance(999);
    assert.equal(flood(g).sealHp, 40);
    assert.equal(flood(g).repair.remainingMs, 1001);
    g.advance(1);
    assert.equal(flood(g).sealHp, 30);
    assert.equal(flood(g).repair.remainingMs, 1000);
    assert.equal(you(g, 'p1').hold.id, b2.channelId);
    assert.equal(g.cmd('p1', 'holdAck', { channelId: b2.channelId }).ok, true);
    g.advance(1000);
    assert.equal(g.cmd('p1', 'finishSeal', { channelId: b2.channelId }).sealHp, 50);
    assert.equal(g.h.getPhase(), 'R3');
    g.walkTo('p2', 'mouth');
    assert.equal(g.h.getPhase(), 'COMPLETE');
  });

  test('LOSS FLOOD_TIME_UP: a surviving outside actor at the deadline; finish at D-1 wins, at D loses', () => {
    const g = makeHarness();
    toR3(g);
    const D = g.h.getNow() + F.R3_TIMER_MULTI_MS;
    g.walkTo('p1', 'mouth');
    g.walkTo('p2', 'spine');
    surviveTo(g, 'p2', D - 2001);
    assert.equal(g.h.getPhase(), 'R3');
    assert.equal(flood(g).risesResolved, 9);
    g.walkTo('p2', 'mouth');
    assert.equal(g.h.getPhase(), 'R3', 'seal is down: everyone inside is not enough');
    const b = g.cmd('p1', 'beginSeal'); // completes at D-1
    assert.equal(b.ok, true);
    g.advance(1000);
    g.cmd('p1', 'holdAck', { channelId: b.channelId });
    const cp = g.h.checkpoint();
    const at = g.now();
    const early = F.createFloodHaunt({ checkpoint: cp });
    const okRes = early.dispatch('p1', { type: 'finishSeal', commandId: 'f1', channelId: b.channelId, stopGeneration: 0 }, at + 1000);
    assert.equal(okRes.ok, true, JSON.stringify(okRes));
    assert.equal(early.getPhase(), 'COMPLETE', 'finish at D-1 wins');
    const late = F.createFloodHaunt({ checkpoint: cp });
    const lateRes = late.dispatch('p1', { type: 'finishSeal', commandId: 'f2', channelId: b.channelId, stopGeneration: 0 }, at + 1001);
    assert.equal(late.getPhase(), 'FAILED', 'at D the clock wins the tie');
    assert.equal(late.getSnapshot('p1').haunt.outcome, F.TIME_UP_OUTCOME);
    assert.equal(lateRes.ok, false);
  });

  test('LOSS FLOOD_TIME_UP: a stranded survivor at the deadline fails the run', () => {
    const g = makeHarness();
    toR3(g);
    const D = g.h.getNow() + F.R3_TIMER_MULTI_MS;
    g.walkTo('p1', 'mouth');
    g.walkTo('p2', 'spine');
    surviveTo(g, 'p2', D - 1);
    assert.equal(g.h.getPhase(), 'R3');
    g.advance(1);
    assert.equal(g.h.getPhase(), 'FAILED');
    assert.equal(g.h.snapshot('p1').haunt.outcome, F.TIME_UP_OUTCOME);
  });

  test('LOSS PARTY_WIPED: everyone drowns together (zero living beats everything)', () => {
    const g = makeHarness();
    toR3(g);
    g.advanceToVt(sched(g)[8].impactAt);
    assert.equal(g.h.getPhase(), 'FAILED');
    assert.equal(g.h.snapshot('p1').haunt.outcome, F.PARTY_WIPED_OUTCOME);
    assert.ok(!['COMPLETE'].includes(g.h.getPhase()));
  });

  test('a downed hero cannot gather; the minimum of two living is never waived; a revive restores quorum', () => {
    const g = makeHarness();
    gatheredAfterRise1(g, ['p1']);
    g.tweak((cp) => { const p = g.seat(cp, 'p2'); p.downed = true; p.hp = 0; p.nodeId = 'spine'; });
    seal(g, 'p1');
    assert.equal(g.h.getPhase(), 'R3', 'one living hero inside is below the multiplayer minimum');
    const r = g.cmd('p1', 'revive', { targetId: 'p2' });
    assert.equal(r.ok, true);
    g.advance(F.REVIVE_MS);
    assert.equal(you(g, 'p2').downed, false);
    assert.equal(you(g, 'p2').hp, F.REVIVE_HP);
    assert.equal(you(g, 'p2').sanity, F.REVIVE_SANITY);
    assert.equal(g.h.getPhase(), 'R3', 'the revived hero is not inside yet');
    g.walkTo('p2', 'mouth');
    assert.equal(g.h.getPhase(), 'COMPLETE');
  });

  test('a drowning and a successful revive at the same instant cannot award a transient seal win', () => {
    const g = makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] });
    gatheredAfterRise1(g, ['p1', 'p2']);
    g.walkTo('p3', 'spine');
    g.walkTo('p4', 'spine');
    assert.equal(seal(g, 'p1').ok, true);
    g.tweak((cp) => {
      g.seat(cp, 'p3').hp = F.WATER_HP;
      Object.assign(g.seat(cp, 'p4'), { hp: 0, downed: true });
      cp.flood.nodes.push({ nodeId: 'spine', floodedAt: cp.vt, nextTickAt: cp.vt + F.REVIVE_MS });
    });
    assert.equal(g.cmd('p1', 'revive', { targetId: 'p4' }).ok, true);
    g.advance(F.REVIVE_MS);
    assert.equal(you(g, 'p3').downed, true);
    assert.equal(you(g, 'p4').hp, F.REVIVE_HP);
    assert.equal(g.h.getPhase(), 'R3');
    assert.deepEqual(flood(g).arrivals, { inside: 2, living: 3, required: 2 });
    assert.ok(!g.h.getLog().some((e) => e.type === 'complete'));
    g.walkTo('p4', 'mouth');
    assert.equal(g.h.getPhase(), 'COMPLETE');
  });

  test('water damage at the revive deadline interrupts the reviver before completion and loss judgement', () => {
    const g = makeHarness();
    toR3(g);
    g.tweak((cp) => {
      g.seat(cp, 'p1').hp = F.WATER_HP;
      Object.assign(g.seat(cp, 'p2'), { downed: true, hp: 0 });
      cp.flood.nodes.push({ nodeId: 'hall', floodedAt: cp.vt, nextTickAt: cp.vt + F.REVIVE_MS });
    });
    assert.equal(g.cmd('p1', 'revive', { targetId: 'p2' }).ok, true);
    g.advance(F.REVIVE_MS);
    assert.equal(g.h.getPhase(), 'FAILED');
    assert.equal(g.h.snapshot(null).haunt.outcome, F.PARTY_WIPED_OUTCOME);
    assert.equal(you(g, 'p2').downed, true);
    assert.ok(!g.h.getLog().some((e) => e.type === 'revived'));
  });

  test('a disconnected living seat blocks completion until it returns; arrival of the last seat wins at once', () => {
    const g = makeHarness();
    gatheredAfterRise1(g);
    assert.deepEqual(flood(g).arrivals, { inside: 2, living: 2, required: 2 });
    g.h.setConnected('p2', false, g.now());
    assert.equal(seal(g, 'p1').ok, true);
    assert.deepEqual(flood(g).arrivals, { inside: 1, living: 2, required: 2 });
    assert.equal(g.h.getPhase(), 'R3', 'p2 is living but disconnected');
    g.h.setConnected('p2', true, g.now());
    assert.equal(g.h.getPhase(), 'COMPLETE');
  });

  test('past the 60 s cutoff but not yet expired: roster-driven verdicts wait for the host batch, then judge once', () => {
    const g = makeHarness({ players: ['p1', 'p2', 'p3'] });
    gatheredAfterRise1(g);
    g.h.setConnected('p3', false, g.now());
    assert.equal(seal(g, 'p1').ok, true);
    assert.equal(g.h.getPhase(), 'R3', 'p3 is living (grace) but disconnected');
    g.advance(60000);
    assert.equal(g.h.getPhase(), 'R3', 'cutoff reached, batch not yet applied: the win waits');
    assert.ok(flood(g).sealHp > 0);
    assert.equal(g.h.expireSeat('p3', g.now()).expired, true);
    assert.equal(g.h.getPhase(), 'COMPLETE', 'the final roster is judged once');
  });

  test('LOSS INSUFFICIENT_ROSTER: multiplayer never converts to solo after an expiry', () => {
    const g = makeHarness();
    gatheredAfterRise1(g);
    g.h.setConnected('p2', false, g.now());
    seal(g, 'p1');
    g.advance(60000);
    assert.equal(g.h.getPhase(), 'R3');
    g.h.expireSeat('p2', g.now());
    assert.equal(g.h.getPhase(), 'FAILED');
    assert.equal(g.h.snapshot('p1').haunt.outcome, F.INSUFFICIENT_ROSTER_OUTCOME);
  });

  test('timeout order: the clock fails the run before a same-instant arrival', () => {
    const g = makeHarness({ players: ['p1'] });
    toR3(g);
    const D = g.h.getNow() + F.R3_TIMER_SOLO_MS;
    g.walkTo('p1', 'spine');
    surviveTo(g, 'p1', D - 2);
    g.tweak((cp) => { cp.r3.sealHp = 50; }); // the seal is up; only the arrival is missing
    const cp = g.h.checkpoint();
    const at = g.now();
    const a = F.createFloodHaunt({ checkpoint: cp });
    assert.equal(a.dispatch('p1', { type: 'move', toNodeId: 'mouth', commandId: 'm1', stopGeneration: 0 }, at + 1).ok, true);
    assert.equal(a.getPhase(), 'COMPLETE', 'arrival at D-1 wins');
    const b = F.createFloodHaunt({ checkpoint: cp });
    const r = b.dispatch('p1', { type: 'move', toNodeId: 'mouth', commandId: 'm2', stopGeneration: 0 }, at + 2);
    assert.equal(b.getPhase(), 'FAILED', 'arrival at D loses to the clock');
    assert.equal(errCode(r), 'HAUNT_OVER');
    assert.equal(b.getSnapshot('p1').haunt.outcome, F.TIME_UP_OUTCOME);
  });
});

// ------------------------------------------------------------------ section 7: commands
describe('§7 commands: happy path and every error code', () => {
  test('envelope: invalid / stale / unknown / disconnected are rejected; commandId is echoed on success and error', () => {
    const g = makeHarness();
    const h = g.h;
    assert.equal(errCode(h.dispatch('p1', null, g.now())), 'INVALID_COMMAND');
    assert.equal(errCode(h.dispatch('p1', { type: 'begin' }, g.now())), 'INVALID_COMMAND');
    assert.equal(errCode(h.dispatch('p1', { type: 'begin', commandId: 'x' }, g.now())), 'INVALID_COMMAND');
    assert.equal(errCode(h.dispatch('ghost', { type: 'begin', commandId: 'x', stopGeneration: 0 }, g.now())), 'UNKNOWN_PLAYER');
    assert.equal(errCode(h.dispatch('p1', { type: 'begin', commandId: 'x', stopGeneration: 7 }, g.now())), 'STALE_GENERATION');
    h.setConnected('p2', false, g.now());
    assert.equal(errCode(h.dispatch('p2', { type: 'begin', commandId: 'x', stopGeneration: 0 }, g.now())), 'NOT_CONNECTED');
    const bad = h.dispatch('p1', { type: 'nonsense', commandId: 'echo-1', stopGeneration: 0 }, g.now());
    assert.deepEqual([bad.ok, bad.error.code, bad.commandId], [false, 'UNKNOWN_COMMAND', 'echo-1']);
    const stale = h.dispatch('p1', { type: 'begin', commandId: 'echo-3', stopGeneration: 9 }, g.now());
    assert.equal(stale.commandId, 'echo-3');
    h.setConnected('p2', true, g.now());
    const good = h.dispatch('p1', { type: 'begin', commandId: 'echo-2', stopGeneration: 0 }, g.now());
    assert.deepEqual([good.ok, good.commandId], [true, 'echo-2']);
  });

  test('replay: [pid, commandId] replays the stored result and runs nothing; ids with colons cannot collide', () => {
    const g = makeHarness({ players: ['x', 'x:y'] });
    const h = g.h;
    h.dispatch('x', { type: 'begin', commandId: 'b', stopGeneration: 0 }, g.now());
    const a = h.dispatch('x', { type: 'move', toNodeId: 'hall-fork', commandId: 'y:z', stopGeneration: 0 }, g.now());
    const b = h.dispatch('x', { type: 'move', toNodeId: 'hall-fork', commandId: 'y:z', stopGeneration: 0 }, g.now());
    assert.equal(a.ok, true);
    assert.deepEqual([b.ok, b.replayed], [true, true]);
    // naive concat would give 'x:y:z' for both; the tuple key keeps them apart
    const c = h.dispatch('x:y', { type: 'move', toNodeId: 'hall-fork', commandId: 'z', stopGeneration: 0 }, g.now());
    assert.equal(c.ok, true);
    assert.equal(c.replayed, undefined);
    assert.equal(h.getSnapshot('x').you.nodeId, 'hall-fork');
  });

  test('move: every error code and the happy path', () => {
    const g = makeHarness();
    assert.equal(errCode(g.cmd('p1', 'move', { toNodeId: 'hall-fork' })), 'NOT_STARTED');
    g.cmd('p1', 'begin');
    assert.equal(errCode(g.cmd('p1', 'move', {})), 'INVALID_COMMAND');
    assert.equal(errCode(g.cmd('p1', 'move', { toNodeId: 'spine' })), 'NOT_ADJACENT');
    const okMove = g.cmd('p1', 'move', { toNodeId: ' hall-fork ' });
    assert.deepEqual([okMove.ok, okMove.nodeId], [true, 'hall-fork']);
    g.cmd('p1', 'start');
    g.tweak((cp) => { g.seat(cp, 'p1').downed = true; g.seat(cp, 'p1').hp = 0; });
    assert.equal(errCode(g.cmd('p1', 'move', { toNodeId: 'hall' })), 'PLAYER_DOWNED');
  });

  test('portable supplies obey capacity, ownership, replay and node constraints in PREP, combat and breathers', () => {
    const g = makeHarness({ players: ['p1', 'p2', 'p3'] });
    const pickup = (pid, itemId, commandId) => g.cmd(pid, 'pickupItem', commandId ? { itemId, commandId } : { itemId });
    assert.equal(errCode(pickup('p1', 'sandbag-1')), 'NOT_STARTED');
    assert.equal(g.cmd('p1', 'begin').ok, true);
    const [one, two] = you(g, 'p1').nearbyItems;
    assert.deepEqual([one, two], ['sandbag-1', 'sandbag-2']);
    assert.equal(errCode(pickup('p1', ' ')), 'INVALID_COMMAND');
    assert.equal(errCode(pickup('p1', 'sandbag-3')), 'ITEM_UNAVAILABLE');
    assert.equal(pickup('p1', one, 'take').ok, true);
    assert.equal(pickup('p1', one, 'take').replayed, true);
    assert.equal(errCode(g.cmd('p2', 'dropItem', { itemId: one })), 'ITEM_NOT_CARRIED');
    assert.equal(errCode(pickup('p2', one)), 'ITEM_UNAVAILABLE');
    assert.equal(pickup('p1', two).ok, true);
    assert.deepEqual(you(g, 'p1').inventory, [one, two]);
    g.walkTo('p1', 'hall-fork');
    const third = you(g, 'p1').nearbyItems[0];
    assert.equal(third, 'sandbag-3');
    assert.equal(errCode(pickup('p1', third)), 'BAG_FULL');
    assert.equal(g.cmd('p1', 'start').ok, true);
    assert.equal(g.cmd('p1', 'dropItem', { itemId: one }).nodeId, 'hall-fork');
    assert.equal(pickup('p1', third).ok, true);
    g.walkTo('p2', 'hall-fork');
    assert.equal(pickup('p2', one).ok, true);
    const cp = g.h.checkpoint();
    g.h.restore(cp);
    assert.deepEqual(g.h.checkpoint(), cp);
    assert.deepEqual(you(g, 'p2').inventory, [one]);
    killAll(g, 'BREATHER_1');
    assert.equal(g.cmd('p2', 'dropItem', { itemId: one }).ok, true);
    g.walkTo('p3', 'hall-fork');
    assert.equal(pickup('p3', one).ok, true);
    g.walkTo('p3', 'tribute-door');
    g.walkTo('p2', 'tribute-door');
    g.h.setConnected('p3', false, g.now());
    assert.deepEqual(you(g, 'p2').nearbyItems, [], 'the disconnected seat retains its supplies during grace');
    assert.equal(g.h.expireSeat('p3', g.now()).expired, true);
    assert.deepEqual(you(g, 'p2').nearbyItems, [one]);
    assert.equal(pickup('p2', one).ok, true);
    assert.equal(g.h.getLog().some((e) => 'itemId' in e), false);
  });

  test('only the holder knows who picked up which supply and a busy actor cannot manipulate it', () => {
    const play = (owner) => {
      const g = makeHarness({ players: ['p1', 'p2', 'p3'] });
      assert.equal(g.cmd('p1', 'begin').ok, true);
      g.walkTo('p3', 'spine');
      assert.equal(g.cmd(owner, 'pickupItem', { itemId: 'sandbag-1' }).ok, true);
      assert.deepEqual(you(g, owner).inventory, ['sandbag-1']);
      const probe = g.cmd('p3', 'pickupItem', { itemId: 'sandbag-1' });
      assert.equal(errCode(probe), 'ITEM_UNAVAILABLE');
      return JSON.stringify([g.h.snapshot(null), g.h.snapshot('p3'), g.h.snapshot('ghost'), g.h.getLog(), probe]);
    };
    const unauthorized = play('p1');
    assert.equal(unauthorized, play('p2'));
    assert.equal(unauthorized.includes('sandbag-1'), false);
    const g = makeHarness();
    toR3(g);
    assert.equal(g.cmd('p1', 'pickupItem', { itemId: 'sandbag-1' }).ok, true);
    assert.equal(g.cmd('p1', 'pickupItem', { itemId: 'sandbag-2' }).ok, true);
    g.walkTo('p1', 'mouth');
    assert.equal(g.cmd('p1', 'dropItem', { itemId: 'sandbag-2' }).ok, true);
    g.advanceToVt(sched(g)[0].impactAt);
    const hold = g.cmd('p1', 'beginSeal');
    assert.equal(hold.ok, true);
    assert.equal(errCode(g.cmd('p1', 'dropItem', { itemId: 'sandbag-1' })), 'ALREADY_CHANNELLING');
    assert.equal(errCode(g.cmd('p1', 'pickupItem', { itemId: 'sandbag-2' })), 'ALREADY_CHANNELLING');
    assert.equal(you(g, 'p1').hold.id, hold.channelId);
    assert.deepEqual(you(g, 'p1').inventory, ['sandbag-1']);
  });

  test('beginSeal: WRONG_PHASE outside R3, PLAYER_DOWNED, ALREADY_CHANNELLING on a repeat', () => {
    const g = makeHarness();
    begin(g);
    assert.equal(errCode(g.cmd('p1', 'beginSeal')), 'WRONG_PHASE');
    assert.equal(errCode(g.cmd('p1', 'finishSeal', { channelId: 'hold-1' })), 'WRONG_PHASE');
    const g2 = makeHarness();
    gatheredAfterRise1(g2, ['p1']);
    g2.walkTo('p2', 'spine');
    assert.equal(g2.cmd('p1', 'beginSeal').ok, true);
    assert.equal(errCode(g2.cmd('p1', 'beginSeal')), 'ALREADY_CHANNELLING');
    g2.tweak((cp) => { g2.seat(cp, 'p2').downed = true; g2.seat(cp, 'p2').hp = 0; });
    assert.equal(errCode(g2.cmd('p2', 'beginSeal')), 'PLAYER_DOWNED');
  });

  test('finishSeal / holdAck / cancel: channelId is required, stale ids are refused, a short finish mutates nothing', () => {
    const g = makeHarness();
    gatheredAfterRise1(g, ['p1']);
    g.walkTo('p2', 'spine');
    assert.equal(errCode(g.cmd('p1', 'finishSeal', { channelId: 'x' })), 'NO_ACTIVE_HOLD');
    assert.equal(errCode(g.cmd('p1', 'holdAck', { channelId: 'x' })), 'NO_ACTIVE_HOLD');
    assert.equal(g.cmd('p1', 'cancel').cancelled, false);
    const b = g.cmd('p1', 'beginSeal');
    assert.equal(errCode(g.cmd('p1', 'finishSeal')), 'INVALID_COMMAND');
    assert.equal(errCode(g.cmd('p1', 'holdAck')), 'INVALID_COMMAND');
    assert.equal(errCode(g.cmd('p1', 'cancel')), 'INVALID_COMMAND');
    assert.equal(errCode(g.cmd('p1', 'finishSeal', { channelId: 'hold-99' })), 'STALE_CHANNEL');
    assert.equal(errCode(g.cmd('p1', 'holdAck', { channelId: 'hold-99' })), 'STALE_CHANNEL');
    assert.equal(errCode(g.cmd('p1', 'cancel', { channelId: 'hold-99' })), 'STALE_CHANNEL');
    g.advance(1000);
    const before = g.h.snapshot('p1').you.hold;
    assert.equal(errCode(g.cmd('p1', 'finishSeal', { channelId: b.channelId })), 'HOLD_TOO_SHORT');
    assert.deepEqual(g.h.snapshot('p1').you.hold, before, 'a short finish leaves the hold and its lease untouched');
    assert.equal(errCode(g.cmd('p2', 'holdAck', { channelId: b.channelId })), 'NO_ACTIVE_HOLD', 'only the holder can ack');
    const c = g.cmd('p1', 'cancel', { channelId: b.channelId });
    assert.deepEqual([c.ok, c.cancelled], [true, true]);
    assert.equal(g.h.snapshot('p1').you.hold, null);
  });

  test('revive: every error code, 3000 ms, 50 HP and 0 Sanity, interrupted when the reviver leaves range', () => {
    const g = makeHarness({ players: ['p1', 'p2', 'p3'] });
    begin(g);
    assert.equal(errCode(g.cmd('p1', 'revive', { targetId: 'p2' })), 'NOT_DOWNED');
    assert.equal(errCode(g.cmd('p1', 'revive', { targetId: 'p1' })), 'NOT_DOWNED');
    assert.equal(errCode(g.cmd('p1', 'revive')), 'NOT_DOWNED');
    assert.equal(errCode(g.cmd('p1', 'cancelRevive')), 'NO_ACTIVE_REVIVE');
    g.tweak((cp) => { const p = g.seat(cp, 'p2'); p.downed = true; p.hp = 0; p.nodeId = 'spine'; p.connected = false; });
    assert.equal(errCode(g.cmd('p1', 'revive', { targetId: 'p2' })), 'NOT_CONNECTED');
    g.tweak((cp) => { g.seat(cp, 'p2').connected = true; });
    assert.equal(errCode(g.cmd('p1', 'revive', { targetId: 'p2' })), 'OUT_OF_RANGE');
    g.walkTo('p1', 'hall-fork');
    assert.equal(g.cmd('p1', 'revive', { targetId: 'p2' }).ok, true);
    assert.equal(errCode(g.cmd('p3', 'revive', { targetId: 'p2' })), 'OUT_OF_RANGE', 'p3 is still at hall, two hops away');
    g.walkTo('p3', 'hall-fork');
    assert.equal(g.cmd('p3', 'revive', { targetId: 'p2' }).ok, true); // revives are concurrent: a second reviver may join
    assert.equal(g.cmd('p3', 'cancelRevive').ok, true);
    assert.equal(errCode(g.cmd('p1', 'revive', { targetId: 'p2' })), 'ALREADY_CHANNELLING');
    assert.equal(g.h.snapshot('p3').haunt.revives[0].remainingMs, F.REVIVE_MS);
    g.advance(F.REVIVE_MS - 1);
    assert.equal(you(g, 'p2').downed, true);
    g.advance(1);
    const y = you(g, 'p2');
    assert.deepEqual([y.downed, y.hp, y.sanity], [false, F.REVIVE_HP, F.REVIVE_SANITY]);
    // out-of-range interrupts a running revive; cancelRevive ends one cleanly
    g.tweak((cp) => { const p = g.seat(cp, 'p2'); p.downed = true; p.hp = 0; p.nodeId = 'hall-fork'; });
    assert.equal(g.cmd('p1', 'revive', { targetId: 'p2' }).ok, true);
    g.walkTo('p1', 'hall');
    g.walkTo('p1', 'corner-a');
    g.advance(F.REVIVE_MS);
    assert.equal(you(g, 'p2').downed, true, 'the reviver walked out of range');
    g.walkTo('p1', 'hall');
    g.walkTo('p1', 'hall-fork');
    assert.equal(g.cmd('p1', 'revive', { targetId: 'p2' }).ok, true);
    const cr = g.cmd('p1', 'cancelRevive');
    assert.deepEqual([cr.ok, cr.targetId], [true, 'p2']);
    g.advance(F.REVIVE_MS);
    assert.equal(you(g, 'p2').downed, true);
  });

  test('skipBreather: host only, breathers only; a breather ends on its own after 45000 ms', () => {
    const g = makeHarness();
    begin(g);
    assert.equal(errCode(g.cmd('p1', 'skipBreather')), 'WRONG_PHASE');
    killAll(g, 'BREATHER_1');
    assert.equal(errCode(g.cmd('p2', 'skipBreather')), 'NOT_HOST');
    g.advance(44999);
    assert.equal(g.h.getPhase(), 'BREATHER_1');
    g.advance(1);
    assert.equal(g.h.getPhase(), 'R2');
  });

  test('trackingState: invalid values refused; tracking loss cancels the hold, blocks commands, and protects after 2500 ms', () => {
    const g = makeHarness();
    gatheredAfterRise1(g, ['p1']);
    g.walkTo('p2', 'spine');
    assert.equal(errCode(g.cmd('p1', 'trackingState', { state: 'bogus' })), 'INVALID_TRACKING_STATE');
    assert.equal(g.cmd('p1', 'beginSeal').ok, true);
    assert.equal(g.cmd('p1', 'trackingState', { state: 'lost' }).ok, true);
    assert.equal(g.h.snapshot('p1').you.hold, null, 'tracking loss interrupts the channel');
    assert.equal(errCode(g.cmd('p1', 'move', { toNodeId: 'spine' })), 'TRACKING_LOST');
    g.advance(2499);
    assert.equal(you(g, 'p1').trackingImmune, false);
    g.advance(1);
    assert.equal(you(g, 'p1').trackingImmune, true);
    assert.equal(g.cmd('p1', 'trackingState', { state: 'tracking' }).ok, true);
    assert.equal(you(g, 'p1').trackingImmune, false);
  });

  test('a seat without tracking blocks the win; regaining it completes the win at once', () => {
    const g = makeHarness();
    gatheredAfterRise1(g);
    g.h.setTrackingState('p2', 'limited', g.now());
    assert.deepEqual(flood(g).arrivals, { inside: 1, living: 2, required: 2 });
    assert.equal(seal(g, 'p1').ok, true);
    assert.equal(g.h.getPhase(), 'R3');
    g.h.setTrackingState('p2', 'tracking', g.now());
    assert.equal(g.h.getPhase(), 'COMPLETE');
  });

  test('tracking-immune heroes take no water hit; others at the same node do', () => {
    const g = makeHarness();
    toR3(g);
    g.tweak((cp) => { cp.flood.nodes = [{ nodeId: 'hall', floodedAt: cp.vt, nextTickAt: cp.vt + 3000 }]; });
    g.h.setTrackingState('p1', 'lost', g.now());
    g.advance(3000);
    assert.equal(you(g, 'p1').hp, 100, 'immune after 2500 ms of lost tracking');
    assert.equal(you(g, 'p2').hp, 100 - F.WATER_HP);
  });

  test('an unknown command type is refused', () => {
    const g = makeHarness();
    assert.equal(errCode(g.cmd('p1', 'summonFlood')), 'UNKNOWN_COMMAND');
  });
});

// ------------------------------------------------------------------ section 9: warning contract
describe('§9 warning contract: routing, promotion, reconnect, expiry', () => {
  const atOpen = (g, plus = 0, idx = 0) => g.advanceToVt(sched(g)[idx].impactAt - F.WARNING_LEAD_MS + plus);

  test('Watchman downed BEFORE the warning opens: every seated phone gets it at once; the timer is not paused', () => {
    const g = makeHarness({ players: ['p1', 'p2', 'p3'] });
    toR3(g);
    const W = watchman(g);
    const before = Object.fromEntries(g.players.map((p) => [p, warn(g, p).seq]));
    g.tweak((cp) => { const p = g.seat(cp, W); p.downed = true; p.hp = 0; });
    atOpen(g);
    for (const p of g.players) {
      const w = warn(g, p);
      assert.equal(w.seq, before[p] + 1, `${p} got one delivery`);
      assert.deepEqual([w.rise.shared, w.rise.remainingMs, w.rise.ordinal], [true, F.WARNING_LEAD_MS, 1]);
    }
    g.advanceToVt(sched(g)[0].impactAt);
    assert.equal(flood(g).risesResolved, 1, 'the clock never paused');
    for (const p of g.players) assert.equal(warn(g, p).rise, null);
  });

  test('Watchman downed DURING the warning: the existing warning is promoted at once with remaining time only, through impact', () => {
    const g = makeHarness({ players: ['p1', 'p2', 'p3'] });
    toR3(g);
    const W = watchman(g);
    const O = others(g, W);
    const r = sched(g)[0];
    g.tweak((cp) => {
      g.seat(cp, W).hp = F.WATER_HP; // one water tick downs the Watchman 2 s into the warning
      cp.flood.nodes = [{ nodeId: 'hall', floodedAt: cp.vt, nextTickAt: r.impactAt - F.WARNING_LEAD_MS + 2000 }];
    });
    atOpen(g, 1999);
    assert.equal(warn(g, O[0]).rise, null);
    assert.equal(you(g, W).downed, false);
    const seqBefore = O.map((p) => warn(g, p).seq);
    g.advance(1);
    assert.equal(you(g, W).downed, true);
    O.forEach((p, i) => {
      const w = warn(g, p);
      assert.equal(w.seq, seqBefore[i] + 1);
      assert.deepEqual([w.rise.shared, w.rise.remainingMs], [true, F.WARNING_LEAD_MS - 2000]);
    });
    g.advanceToVt(r.impactAt - 1);
    assert.equal(warn(g, O[0]).rise.remainingMs, 1);
    g.advance(1);
    assert.equal(warn(g, O[0]).rise, null);
  });

  test('a revived Watchman regains exclusivity on the NEXT warning', () => {
    const g = makeHarness({ players: ['p1', 'p2', 'p3'] });
    toR3(g);
    const W = watchman(g);
    const [A, B] = others(g, W);
    g.tweak((cp) => { const p = g.seat(cp, W); p.downed = true; p.hp = 0; });
    atOpen(g, 100);
    assert.equal(warn(g, A).rise.shared, true);
    g.advanceToVt(sched(g)[0].impactAt);
    g.tweak((cp) => { cp.flood.nodes = []; }); // keep the reviver out of the 3 s water tick
    assert.equal(g.cmd(A, 'revive', { targetId: W }).ok, true);
    g.advance(F.REVIVE_MS);
    assert.equal(you(g, W).downed, false);
    atOpen(g, 100, 1);
    assert.equal(warn(g, W).rise.shared, false);
    assert.equal(warn(g, A).rise, null);
    assert.equal(warn(g, B).rise, null);
  });

  test('Watchman seat expires BEFORE a warning: that warning and every later one is shared at open for the run', () => {
    const g = makeHarness({ players: ['p1', 'p2', 'p3'] });
    toR3(g);
    const W = watchman(g);
    const O = others(g, W);
    g.tweak((cp) => { g.seat(cp, W).connected = false; g.seat(cp, W).goneMs = 60000; });
    g.h.expireSeats([W], g.now());
    assert.equal(g.h.getPhase(), 'R3');
    for (const idx of [0, 1]) {
      atOpen(g, 100, idx);
      for (const p of O) assert.deepEqual([warn(g, p).rise.shared, warn(g, p).rise.ordinal], [true, idx + 1], `${p} rise ${idx + 1}`);
    }
  });

  test('Watchman expiry batch while the warning is open promotes it with the remaining time', () => {
    const g = makeHarness({ players: ['p1', 'p2', 'p3'] });
    toR3(g);
    const W = watchman(g);
    const O = others(g, W);
    atOpen(g, 1000);
    assert.equal(warn(g, O[0]).rise, null);
    g.tweak((cp) => { g.seat(cp, W).connected = false; g.seat(cp, W).goneMs = 60000; });
    g.h.expireSeats([W], g.now());
    const w = warn(g, O[0]);
    assert.deepEqual([w.rise.shared, w.rise.remainingMs], [true, F.WARNING_LEAD_MS - 1000]);
  });

  test('disconnect preserves exclusivity; reconnect returns only an unexpired warning; none after impact', () => {
    const g = makeHarness({ players: ['p1', 'p2', 'p3'] });
    toR3(g);
    const W = watchman(g);
    const [A] = others(g, W);
    atOpen(g, 500);
    const seq = warn(g, W).seq;
    g.h.setConnected(W, false, g.now());
    g.advance(1500);
    assert.equal(warn(g, A).rise, null, 'a plain disconnect grants no shared preview');
    g.h.setConnected(W, true, g.now());
    const w = warn(g, W);
    assert.deepEqual([w.seq, w.rise.remainingMs], [seq, F.WARNING_LEAD_MS - 2000], 'same sequence, remaining time recomputed');
    g.h.setConnected(W, false, g.now());
    g.advanceToVt(sched(g)[0].impactAt + 1);
    g.h.setConnected(W, true, g.now());
    assert.equal(warn(g, W).rise, null, 'nothing is delivered retrospectively');
    assert.equal(warn(g, W).seq, seq);
  });

  test('host pause freezes an open warning; a promoted host inherits no former host private data', () => {
    const g = makeHarness({ players: ['p1', 'p2', 'p3'] });
    toR3(g);
    const W = watchman(g);
    const host = g.h.getHost();
    atOpen(g, 1000);
    g.h.setConnected(host, false, g.now());
    assert.equal(g.h.isHostPaused(), true);
    g.advance(100000);
    assert.equal(warn(g, W).rise.remainingMs, F.WARNING_LEAD_MS - 1000, 'frozen with the clock');
    g.tweak((cp) => { g.seat(cp, host).goneMs = 60000; });
    g.h.expireSeat(host, g.now());
    const newHost = g.h.getHost();
    assert.notEqual(newHost, host);
    assert.equal(g.h.isHostPaused(), false);
    const w = warn(g, newHost);
    if (host === W) assert.equal(w.rise.shared, true, 'the former host was the expired Watchman: shared');
    else if (newHost === W) assert.equal(w.rise.shared, false);
    else assert.equal(w.rise, null, 'being promoted to host grants no warning');
  });

  test('the per-viewer sequence is stable through reconnect, checkpoint and restore', () => {
    const g = makeHarness();
    toR3(g);
    const W = watchman(g);
    const O = others(g, W)[0];
    atOpen(g, 100);
    const seq = warn(g, W).seq;
    g.h.setConnected(W, false, g.now());
    g.h.setConnected(W, true, g.now());
    assert.equal(warn(g, W).seq, seq);
    g.h.restore(g.h.checkpoint());
    assert.equal(warn(g, W).seq, seq);
    assert.equal(warn(g, W).rise.remainingMs, F.WARNING_LEAD_MS - 100);
    assert.equal(warn(g, O).seq, 0, 'exclusive routing: other phones never see a delivery');
  });
});

// ------------------------------------------------------------------ section 9: privacy
describe('§9 privacy', () => {
  const secretKeys = ['impactAt', 'warning-opened', 'matchNonce', 'privateLog', '"director"', 'expansion', 'schedule', 'rehearsal'];

  test('the warning is present in the Watchman view and absent from every other view, log and error', () => {
    const g = makeHarness();
    toR3(g);
    const W = watchman(g);
    const O = others(g, W)[0];
    const r = sched(g)[0];
    g.advanceToVt(r.impactAt - F.WARNING_LEAD_MS + 1000);
    const wv = warn(g, W).rise;
    assert.equal(wv.target, r.surge, 'vacuity guard: the secret really is in the private view');
    assert.equal(wv.remainingMs, 4000);
    assert.ok(JSON.stringify(g.h.getDirectorSnapshot()).includes(String(r.impactAt)), 'vacuity guard: the director view has the schedule');
    const pub = [JSON.stringify(g.h.snapshot(O)), JSON.stringify(g.h.snapshot(null)), JSON.stringify(g.h.snapshot('ghost')),
      JSON.stringify(g.h.getRecentLog(500)), JSON.stringify(g.h.getLog())];
    for (const text of pub) for (const k of secretKeys) assert.ok(!text.includes(k), `${k} leaked`);
    assert.equal(warn(g, O).rise, null);
    assert.equal(warn(g, O).seq, 0);
    const err = g.cmd(O, 'beginSeal');
    assert.equal(errCode(err), 'SEAL_NOT_OPEN');
    assert.ok(!JSON.stringify(err).includes(String(r.impactAt)));
    assert.ok(!JSON.stringify(err).toLowerCase().includes('surge'));
  });

  test('no public change at warning open: the public view is identical except time-derived fields', () => {
    const g = makeHarness();
    toR3(g);
    const O = others(g, watchman(g))[0];
    const r = sched(g)[0];
    const norm = (s) => { const c = JSON.parse(JSON.stringify(s)); delete c.at; delete c.haunt.flood.deadlineRemainingMs; return c; };
    g.advanceToVt(r.impactAt - F.WARNING_LEAD_MS - 1);
    const a = [norm(g.h.snapshot(O)), norm(g.h.snapshot(null)), g.h.getRecentLog(500)];
    g.advance(1);
    const b = [norm(g.h.snapshot(O)), norm(g.h.snapshot(null)), g.h.getRecentLog(500)];
    assert.deepEqual(a, b);
  });

  test('two different private schedules give byte-identical public traces until authorised disclosure', () => {
    const build = (variant) => {
      const g = makeHarness({ players: ['p1', 'p2', 'p3'] });
      toR3(g);
      if (variant === 'B') {
        g.tweak((cp) => {
          cp.r3.rises.forEach((r, i) => { r.impactAt += 3000; r.openAt = r.impactAt - 5000; r.surge = ['spine', 'corner-b', 'hall', 'tribute-door', 'hall-fork', 'corner-a'][i % 6]; });
          cp.r3.expansion = [cp.r3.expansion[0], cp.r3.expansion[2], cp.r3.expansion[1], cp.r3.expansion[3], cp.r3.expansion[5], cp.r3.expansion[4]];
        });
      }
      return g;
    };
    const a = build('A');
    const b = build('B');
    const W = watchman(a);
    assert.notDeepEqual(sched(a).map((r) => r.impactAt), sched(b).map((r) => r.impactAt), 'vacuity guard: the secrets differ');
    const stop = sched(a)[0].impactAt - 1;
    let differedForWatchman = false;
    while (a.h.getNow() < stop) {
      const step = Math.min(500, stop - a.h.getNow());
      a.advance(step); b.advance(step);
      for (const viewer of others(a, W).concat([null, 'ghost'])) {
        assert.equal(JSON.stringify(a.h.snapshot(viewer)), JSON.stringify(b.h.snapshot(viewer)), `viewer ${viewer} at ${a.h.getNow()}`);
      }
      assert.equal(JSON.stringify(a.h.getRecentLog(500)), JSON.stringify(b.h.getRecentLog(500)));
      assert.equal(errCode(a.cmd('p1', 'beginSeal')), errCode(b.cmd('p1', 'beginSeal')));
      if (JSON.stringify(a.h.snapshot(W)) !== JSON.stringify(b.h.snapshot(W))) differedForWatchman = true;
    }
    assert.equal(differedForWatchman, true, 'vacuity guard: the authorised view does see the difference');
  });

  test('the last BFS expansion and every later rise keep the new surge and time private until impact', () => {
    const g = makeHarness({ players: ['p1', 'p2', 'p3'] });
    toR3(g);
    for (const id of g.players) g.walkTo(id, g.h.getHighRoom()); // stay dry, deliberately leave the seal open
    const W = watchman(g);
    const viewers = others(g, W).concat([null, 'ghost']);
    const sample = (h) => JSON.stringify([viewers.map((id) => h.snapshot(id)), h.getLog(), h.getRecentLog(12)]);
    for (let i = 0; i < F.RISES_MULTI; i += 1) {
      // Branch from the actual public history after each disclosure, changing ONLY the next private draw.
      const cp = g.h.checkpoint();
      const rise = cp.r3.rises[i];
      const impact = rise.impactAt;
      const slotStart = cp.r3.startedAt + i * F.RISE_SLOT_MS;
      rise.impactAt += impact - slotStart < F.RISE_MAX_OFFSET_MS - 1000 ? 1000 : -1000;
      rise.openAt = rise.impactAt - F.WARNING_LEAD_MS;
      rise.surge = rise.surge === 'hall' ? 'corner-a' : 'hall';
      const alternate = F.createFloodHaunt({ checkpoint: cp });
      const earlier = Math.min(impact, rise.impactAt);
      const later = Math.max(impact, rise.impactAt);
      assert.equal(sample(g.h), sample(alternate));
      for (const t of [earlier - F.WARNING_LEAD_MS, later - F.WARNING_LEAD_MS, earlier - 1]) {
        g.advanceToVt(t);
        alternate.advanceTo(g.now());
        assert.equal(sample(g.h), sample(alternate), `public trace before rise ${i + 1} at ${t}`);
        const a = warn(g, W).rise;
        const b = alternate.snapshot(W).you.warning.rise;
        assert.notDeepEqual(a, b, 'the Watchman sees different warnings');
        if (t === earlier - 1) {
          assert.notEqual(a.target, b.target);
          assert.notEqual(a.remainingMs, b.remainingMs);
        }
      }
      g.advanceToVt(impact);
      assert.equal(warn(g, W).rise, null);
      assert.equal(flood(g).risesResolved, i + 1);
      assert.equal(flood(g).floodedNodes.length, Math.min(i + 1, 6));
      assert.equal(g.h.getPhase(), 'R3');
    }
    assert.deepEqual(flood(g).floodedNodes.map((n) => n.nodeId), dir(g).expansion);
  });

  test('public views use an allowlist: no meters, tracking state, hold ids, lease times, nonce or rng', () => {
    const g = makeHarness();
    gatheredAfterRise1(g, ['p1']);
    g.walkTo('p2', 'spine');
    const b = g.cmd('p1', 'beginSeal');
    const sn = g.h.snapshot(null);
    assert.deepEqual(Object.keys(sn.players[0]).sort(), ['connected', 'downed', 'id', 'name', 'nodeId', 'role']);
    const text = JSON.stringify(sn);
    for (const k of ['channelId', 'leaseExpiresAt', 'holdAcknowledgedAt', 'hold-1', 'matchNonce', 'rng', '"hp"', '"sanity"', 'trackingState']) assert.ok(!text.includes(k), k);
    assert.deepEqual(Object.keys(sn.haunt.flood.repair).sort(), ['durationMs', 'holderId', 'remainingMs']);
    assert.ok(JSON.stringify(g.h.snapshot('p1')).includes(b.channelId), 'vacuity guard: the holder sees their own channel');
    g.cmd('p1', 'cancel', { channelId: b.channelId });
    const rows = g.h.getRecentLog(500).filter((e) => e.type === 'hold-cancelled');
    assert.ok(rows.length >= 1);
    for (const e of rows) for (const k of ['channelId', 'itemId', 'commandId']) assert.ok(!(k in e), `public log leaks ${k}`);
    assert.equal(g.h.getRecentLog(2).length, 2, 'projection happens before slicing');
    assert.ok(g.h.getPrivateLog().some((e) => e.type === 'warning-opened'), 'vacuity guard: the director log has it');
  });

  test('the checkpoint is server-private and carries the schedule; it round-trips as JSON text', () => {
    const g = makeHarness();
    toR3(g);
    const cp = g.h.checkpoint();
    assert.ok(cp.r3 && cp.r3.rises.length === 9 && cp.r3.expansion.length === 6);
    assert.equal(typeof cp.opts.matchNonce, 'number');
    const again = F.createFloodHaunt({ checkpoint: JSON.stringify(cp) });
    assert.equal(hash(again.checkpoint()), hash(cp));
  });

  test('the Watchman identity is public from R2; only the next rise (time + surge) is private; shape is identical for every viewer', () => {
    const g = makeHarness();
    toR3(g);
    const W = watchman(g);
    const pub = g.h.snapshot(null);
    assert.equal(pub.haunt.flood.watchman, W);
    assert.equal(pub.players.find((p) => p.id === W).role, 'watchman');
    assert.deepEqual(Object.keys(warn(g, W)).sort(), Object.keys(warn(g, others(g, W)[0])).sort());
  });
});

// ------------------------------------------------------------------ solo
describe('§3 solo rules', () => {
  test('solo: hard is declared at begin; one living hero inside with the seal wins; never a multiplayer win', () => {
    const g = makeHarness({ players: ['p1'] });
    const b = g.cmd('p1', 'begin');
    assert.deepEqual([b.soloHard, b.soloNotice, b.bossHpMax], [true, 'solo: hard', F.BOSS_HP_SOLO]);
    g.cmd('p1', 'start');
    killAll(g, 'BREATHER_1');
    g.cmd('p1', 'skipBreather');
    killAll(g, 'BREATHER_2');
    g.cmd('p1', 'skipBreather');
    assert.equal(you(g, 'p1').hp, 100);
    assert.equal(flood(g).arrivals.required, 1);
    g.walkTo('p1', 'mouth');
    g.advanceToVt(sched(g)[0].impactAt);
    assert.equal(seal(g, 'p1').ok, true);
    assert.equal(g.h.getPhase(), 'COMPLETE');
    assert.equal(g.h.snapshot('p1').haunt.outcome, F.SEALED_OUTCOME);
  });

  test('solo: the lone Watchman receives their own private warning', () => {
    const g = makeHarness({ players: ['p1'] });
    toR3(g);
    g.advanceToVt(sched(g)[0].impactAt - F.WARNING_LEAD_MS);
    assert.equal(warn(g, 'p1').rise.remainingMs, F.WARNING_LEAD_MS);
    assert.equal(warn(g, 'p1').rise.shared, false);
  });

  test('no solo carry: a multiplayer party never wins on one living hero, and never converts to solo', () => {
    const g = makeHarness({ players: ['p1', 'p2', 'p3'] });
    gatheredAfterRise1(g);
    g.tweak((cp) => { for (const id of ['p2', 'p3']) { const p = g.seat(cp, id); p.downed = true; p.hp = 0; } });
    assert.equal(seal(g, 'p1').ok, true);
    assert.equal(g.h.getPhase(), 'R3', 'one survivor of three cannot finish alone');
    assert.equal(g.h.snapshot('p1').haunt.adaptations.requiredLiving, 2);
  });
});

// ------------------------------------------------------------------ kit invariants through this engine
describe('kit invariants through the Flood engine', () => {
  test('R1 expiry suppresses new movement and tells but cannot erase an earlier tell or its due damage', () => {
    for (const cutoff of [4000, 6000, 7000]) {
      const g = makeHarness();
      begin(g);
      g.h.setConnected('p2', false, g.now());
      assert.equal(g.h.expireSeat('p2', g.now() + cutoff).expired, true);
      assert.equal(g.h.snapshot(null).haunt.outcome, F.INSUFFICIENT_ROSTER_OUTCOME);
      const log = g.h.getLog();
      assert.equal(log.filter((e) => e.type === 'enemy-moved').length, cutoff > 4000 ? 3 : 0);
      assert.equal(log.filter((e) => e.type === 'attack-started').length, cutoff > 6000 ? 3 : 0);
      assert.equal(log.filter((e) => e.type === 'attack-resolved').length, cutoff === 7000 ? 3 : 0);
      assert.equal(you(g, 'p1').hp, cutoff === 7000 ? 70 : 100);
    }
  });

  test('R1 expiry defers tells until the retained roster is known and then grants the full tell once', () => {
    const g = makeHarness({ players: ['p1', 'p2', 'p3'] });
    begin(g);
    g.h.setConnected('p2', false, g.now());
    const cutoff = F.DISCONNECT_GRACE_MS;
    for (let time = F.ENEMY_ATTACK_EVERY_MS; time < cutoff; time += F.ENEMY_ATTACK_EVERY_MS) {
      g.advanceToVt(time + 500);
      assert.equal(g.cmd('p1', 'sidestep').evaded, 3);
    }
    g.advanceToVt(cutoff + 250);
    assert.deepEqual(g.h.snapshot(null).haunt.attacks, []);
    assert.equal(g.h.expireSeat('p2', g.now()).expired, true);
    const tells = g.h.snapshot('p3').haunt.attacks;
    assert.equal(tells.length, 3);
    assert.ok(tells.every((t) => t.targetId === 'p1' && t.hitInMs === F.TELEGRAPH_MS));
    g.advance(F.TELEGRAPH_MS - 1);
    assert.equal(you(g, 'p1').hp, 100);
    g.advance(1);
    assert.equal(you(g, 'p1').hp, 70);
    assert.equal(g.h.getLog().filter((e) => e.type === 'attack-started' && e.t >= cutoff).length, 3);
  });

  test('empty R3 expiry keeps an open solo warning frozen without promoting it', () => {
    const g = makeHarness({ players: ['p1'] });
    toR3(g);
    g.advanceToVt(sched(g)[0].impactAt - 3000);
    const before = dir(g);
    assert.equal(before.warning.shared, false);
    g.h.setConnected('p1', false, g.now());
    g.advance(F.DISCONNECT_GRACE_MS);
    assert.equal(g.h.expireSeat('p1', g.now()).expired, true);
    g.advance(F.R3_TIMER_SOLO_MS);
    assert.equal(g.h.snapshot(null).players.length, 0);
    assert.deepEqual(dir(g).warning, before.warning);
    assert.deepEqual(dir(g).warnSeq, []);
    assert.deepEqual(g.h.getPrivateLog(), before.privateLog);
    assert.equal(flood(g).risesResolved, 0);
  });

  test('R3 expiry on warning open never delivers a warning for a losing roster', () => {
    const g = makeHarness();
    toR3(g);
    g.h.setConnected('p2', false, g.now());
    const lead = sched(g)[0].impactAt - F.WARNING_LEAD_MS - g.h.getNow();
    assert.equal(g.h.expireSeat('p2', g.now() + lead).expired, true);
    assert.equal(g.h.snapshot(null).haunt.outcome, F.INSUFFICIENT_ROSTER_OUTCOME);
    assert.ok(!g.h.getPrivateLog().some((e) => e.phase === 'R3' && e.type === 'warning-opened'));
  });

  test('R3 expiry defers an incoming warning, then sends only the remaining time to the final audience', () => {
    const g = makeHarness({ players: ['p1', 'p2', 'p3'], pauseOnHostDisconnect: false });
    toR3(g);
    for (const p of g.players) g.walkTo(p, 'mouth');
    const W = watchman(g);
    const open = sched(g)[3].impactAt - F.WARNING_LEAD_MS;
    g.advanceToVt(open - F.DISCONNECT_GRACE_MS);
    g.h.setConnected(W, false, g.now());
    g.advanceToVt(open + 250);
    assert.equal(dir(g).warning, null);
    const before = others(g, W).map((p) => warn(g, p).seq);
    assert.equal(g.h.expireSeat(W, g.now()).expired, true);
    others(g, W).forEach((p, i) => {
      const w = warn(g, p);
      assert.equal(w.seq, before[i] + 1);
      assert.deepEqual([w.rise.ordinal, w.rise.shared, w.rise.remainingMs], [4, true, F.WARNING_LEAD_MS - 250]);
    });
    const events = g.h.getPrivateLog().filter((e) => e.phase === 'R3' && e.ordinal === 4);
    assert.deepEqual(events.map((e) => e.type), ['warning-opened']);
  });

  test('losing quorum in BREATHER_2 fails at R3 entry, independently of private deadlines and tick slicing', () => {
    const run = (matchNonce, split) => {
      const g = makeHarness({ seed: 42, matchNonce });
      toR2(g);
      killAll(g, 'BREATHER_2');
      const vt = g.h.getNow();
      g.h.setConnected('p1', false, g.now());
      assert.equal(g.h.expireSeat('p1', g.now()).promotedHost, 'p2');
      const remaining = g.h.snapshot('p2').haunt.breather.remainingMs;
      assert.ok(remaining > 0);
      if (split) {
        g.advance(remaining - 1);
        assert.equal(g.h.getPhase(), 'BREATHER_2');
        g.advance(1);
        assert.equal(g.h.getPhase(), 'FAILED');
        g.advance(F.R3_TIMER_MULTI_MS);
      } else g.advance(remaining + F.R3_TIMER_MULTI_MS);
      assert.equal(g.h.getPhase(), 'FAILED');
      assert.equal(g.h.getNow(), vt);
      assert.equal(g.h.snapshot('p2').haunt.outcome, F.INSUFFICIENT_ROSTER_OUTCOME);
      assert.equal(g.h.getLog().filter((e) => e.type === 'failed').length, 1);
      assert.equal(g.h.getPrivateLog().some((e) => e.phase === 'R3' && e.type === 'warning-opened'), false);
      return {
        secret: sched(g)[0].impactAt,
        trace: JSON.stringify([g.h.snapshot(null), g.h.snapshot('p2'), g.h.getLog()]),
      };
    };
    const a = run(14, false);
    const b = run(122, false);
    assert.notEqual(a.secret, b.secret, 'the undisclosed timers genuinely differ');
    assert.equal(a.trace, b.trace);
    assert.deepEqual(a, run(14, true));
    assert.deepEqual(b, run(122, true));
  });

  test('empty R3 freezes all water, warning, loss and clock activity after batch expiry', () => {
    const g = makeHarness();
    toR3(g);
    for (const pid of g.players) g.h.setConnected(pid, false, g.now());
    assert.equal(g.h.expireSeats(g.players, g.now()).expired, true);
    const before = [g.h.snapshot(null), g.h.getLog(), g.h.getPrivateLog(), sched(g)];
    g.advance(200000);
    assert.deepEqual([g.h.snapshot(null), g.h.getLog(), g.h.getPrivateLog(), sched(g)], before);
    assert.equal(g.h.getPhase(), 'R3');
    assert.equal(flood(g).risesResolved, 0);
    assert.equal(g.h.snapshot(null).haunt.outcome, null);
  });

  test('ALL-STOP and forced stops leave a win or loss final', () => {
    for (const win of [true, false]) {
      const g = makeHarness();
      if (win) {
        gatheredAfterRise1(g);
        assert.equal(seal(g, 'p1').ok, true);
      } else {
        begin(g);
        g.advance(F.ROUND_TIME_LIMIT_MS);
      }
      assert.equal(g.h.getPhase(), win ? 'COMPLETE' : 'FAILED');
      const terminal = g.h.snapshot(null);
      assert.equal(terminal.round.complete, true);
      assert.equal(errCode(g.cmd('p1', 'allStop')), 'HAUNT_OVER');
      assert.equal(errCode(g.h.forceAllStop('server', g.now())), 'HAUNT_OVER');
      assert.deepEqual(g.h.snapshot(null), terminal);
      assert.equal(g.h.getLog().filter((e) => ['complete', 'failed'].includes(e.type)).length, 1);
    }
  });

  test('duplicate host disconnects preserve frozen swarm tells and a host-held seal', () => {
    const swarm = makeHarness();
    begin(swarm);
    swarm.advance(6500);
    const attacks = swarm.h.snapshot('p2').haunt.attacks;
    assert.equal(attacks.length, 3);
    assert.ok(attacks.every((a) => a.targetId === 'p1' && a.hitInMs === 500));
    swarm.h.setConnected('p1', false, swarm.now());
    swarm.h.setConnected('p1', false, swarm.now());
    swarm.advance(90000);
    swarm.h.setConnected('p1', true, swarm.now());
    assert.deepEqual(swarm.h.snapshot('p2').haunt.attacks, attacks);
    swarm.advance(500);
    assert.equal(you(swarm, 'p1').hp, 100 - 3 * F.SWARM_DAMAGE);

    const g = makeHarness();
    gatheredAfterRise1(g);
    const b = g.cmd('p1', 'beginSeal');
    assert.equal(b.ok, true);
    g.advance(1000);
    const frozen = you(g, 'p1').hold;
    g.h.setConnected('p1', false, g.now());
    g.h.setConnected('p1', false, g.now());
    g.advance(90000);
    g.h.setConnected('p1', true, g.now());
    assert.deepEqual(you(g, 'p1').hold, frozen);
    assert.equal(g.cmd('p1', 'holdAck', { channelId: b.channelId }).ok, true);
    g.advance(1000);
    assert.equal(g.cmd('p1', 'finishSeal', { channelId: b.channelId }).ok, true);
    assert.equal(g.h.getPhase(), 'COMPLETE');
  });

  test('a lease is extended ONLY by holdAck: begin, move, other commands and other players never extend it', () => {
    const g = makeHarness();
    gatheredAfterRise1(g, ['p1']);
    g.walkTo('p2', 'spine');
    const b = g.cmd('p1', 'beginSeal');
    const lease0 = b.leaseExpiresAt;
    assert.equal(lease0 - g.h.getNow(), F.HOLD_LEASE_MS);
    g.advance(1000);
    assert.equal(errCode(g.cmd('p1', 'beginSeal')), 'ALREADY_CHANNELLING');
    g.cmd('p1', 'trackingState', { state: 'tracking' });
    g.cmd('p2', 'move', { toNodeId: 'tribute-door' });
    g.cmd('p1', 'sidestep');
    assert.equal(g.h.snapshot('p1').you.hold.leaseExpiresAt, lease0);
    g.advance(500);
    assert.equal(g.h.snapshot('p1').you.hold, null, 'the lease lapsed at 1500 ms');
    assert.ok(g.h.getRecentLog(20).some((e) => e.type === 'hold-cancelled' && e.reason === 'lease-expired'));
    // a fresh hold: holdAck at 1400 extends to 2900 exactly
    const c = g.cmd('p1', 'beginSeal');
    g.advance(1400);
    const ack = g.cmd('p1', 'holdAck', { channelId: c.channelId });
    assert.equal(ack.leaseExpiresAt - g.h.getNow(), F.HOLD_LEASE_MS);
    g.advance(1499);
    assert.ok(g.h.snapshot('p1').you.hold);
    g.advance(1);
    assert.equal(g.h.snapshot('p1').you.hold, null);
  });

  for (const restored of [false, true]) {
    test('replaying the +500 ms heartbeat at +1400 cannot extend the +2000 deadline' + (restored ? ' after restore' : ''), () => {
      const g = makeHarness();
      gatheredAfterRise1(g);
      const b = g.cmd('p1', 'beginSeal');
      const pulse = { channelId: b.channelId, commandId: 'first-heartbeat' };
      g.advance(500);
      assert.equal(g.cmd('p1', 'holdAck', pulse).leaseExpiresAt, b.completeAt);
      if (restored) {
        g.setNow(g.now() + 3600000);
        g.h.restore(JSON.stringify(g.h.checkpoint()), g.now());
      }
      g.advance(900);
      const duplicate = g.cmd('p1', 'holdAck', pulse);
      assert.equal(duplicate.replayed, true);
      assert.equal(duplicate.leaseExpiresAt, b.completeAt);
      assert.equal(you(g, 'p1').hold.leaseExpiresAt, b.completeAt);
      assert.ok(!JSON.stringify([g.h.snapshot('p1'), g.h.snapshot(null), g.h.getLog()]).includes(pulse.commandId));
      g.advance(600);
      assert.equal(errCode(g.cmd('p1', 'finishSeal', { channelId: b.channelId })), 'NO_ACTIVE_HOLD');
      assert.equal(flood(g).sealHp, 0);
      assert.equal(g.h.getPhase(), 'R3');
    });
  }

  test('abandoning a hold banks nothing: cancel, moving off and a lapsed lease all restart at 2000 ms', () => {
    const g = makeHarness();
    gatheredAfterRise1(g, ['p1']);
    g.walkTo('p2', 'spine');
    const b = g.cmd('p1', 'beginSeal');
    g.advance(1400);
    g.cmd('p1', 'holdAck', { channelId: b.channelId });
    g.advance(500);
    g.cmd('p1', 'cancel', { channelId: b.channelId });
    const c = g.cmd('p1', 'beginSeal');
    assert.equal(c.completeAt - g.h.getNow(), F.SEAL_HOLD_MS);
    g.advance(1000);
    g.cmd('p1', 'holdAck', { channelId: c.channelId });
    g.walkTo('p1', 'spine');
    g.walkTo('p1', 'mouth');
    assert.equal(errCode(g.cmd('p1', 'finishSeal', { channelId: c.channelId })), 'NO_ACTIVE_HOLD', 'leaving the anchor ended the hold');
    const d = g.cmd('p1', 'beginSeal');
    assert.equal(d.completeAt - g.h.getNow(), F.SEAL_HOLD_MS);
    g.advance(1000);
    assert.equal(errCode(g.cmd('p1', 'finishSeal', { channelId: d.channelId })), 'HOLD_TOO_SHORT');
  });

  test('ALREADY_CHANNELLING is one rule for holds and revives (kit isBusy), and never creates a second channel', () => {
    const g = makeHarness();
    gatheredAfterRise1(g, ['p1']);
    g.walkTo('p2', 'spine');
    g.tweak((cp) => { const p = g.seat(cp, 'p2'); p.downed = true; p.hp = 0; });
    assert.equal(g.cmd('p1', 'revive', { targetId: 'p2' }).ok, true);
    assert.equal(errCode(g.cmd('p1', 'beginSeal')), 'ALREADY_CHANNELLING');
    assert.equal(g.h.checkpoint().holds.length, 0, 'no hold was created while busy');
    g.cmd('p1', 'cancelRevive');
    assert.equal(g.cmd('p1', 'beginSeal').ok, true);
    assert.equal(errCode(g.cmd('p1', 'revive', { targetId: 'p2' })), 'ALREADY_CHANNELLING');
    assert.equal(g.h.checkpoint().holds.length, 1);
    assert.equal(g.h.checkpoint().revives.length, 0);
  });

  test('host pause freezes the clock, hold leases and the deadline; frozen holds survive if valid on thaw', () => {
    const g = makeHarness({ players: ['p1', 'p2', 'p3'] });
    gatheredAfterRise1(g, ['p2']);
    g.walkTo('p3', 'spine');
    const b = g.cmd('p2', 'beginSeal');
    const vt = g.h.getNow();
    const deadline = flood(g).deadlineRemainingMs;
    g.h.setConnected('p1', false, g.now());
    assert.equal(g.h.isHostPaused(), true);
    g.advance(500000);
    assert.equal(g.h.getNow(), vt, 'virtual time did not move');
    assert.equal(flood(g, 'p2').deadlineRemainingMs, deadline);
    assert.equal(errCode(g.cmd('p2', 'move', { toNodeId: 'spine' })), 'HOST_PAUSED');
    assert.equal(errCode(g.cmd('p3', 'beginSeal')), 'HOST_PAUSED');
    assert.equal(g.h.getPhase(), 'R3');
    g.h.setConnected('p1', true, g.now());
    assert.equal(g.h.isHostPaused(), false);
    assert.equal(g.cmd('p2', 'holdAck', { channelId: b.channelId }).ok, true, 'the hold survived the host drop');
    g.advance(1000);
    assert.equal(g.cmd('p2', 'holdAck', { channelId: b.channelId }).ok, true);
    g.advance(999);
    assert.equal(errCode(g.cmd('p2', 'finishSeal', { channelId: b.channelId })), 'HOLD_TOO_SHORT');
    g.advance(1);
    assert.equal(g.cmd('p2', 'finishSeal', { channelId: b.channelId }).ok, true);
  });

  test('expiring a frozen host releases their seal and the promoted player must start a fresh one', () => {
    const g = makeHarness({ players: ['p1', 'p2', 'p3'] });
    gatheredAfterRise1(g);
    const hold = g.cmd('p1', 'beginSeal');
    assert.equal(hold.ok, true);
    g.advance(1000);
    g.h.setConnected('p1', false, g.now());
    g.advance(F.DISCONNECT_GRACE_MS);
    assert.equal(g.h.expireSeat('p1', g.now()).promotedHost, 'p2');
    assert.equal(g.h.isHostPaused(), false);
    assert.equal(flood(g, 'p2').repair, null);
    assert.equal(errCode(g.cmd('p2', 'finishSeal', { channelId: hold.channelId })), 'NO_ACTIVE_HOLD');
    assert.equal(seal(g, 'p2').ok, true);
    assert.equal(g.h.getPhase(), 'COMPLETE');
  });

  test('ALL-STOP: any seat (even downed) latches it, one generation bump, idempotent; stale commands die; resume is host-only', () => {
    const g = makeHarness();
    gatheredAfterRise1(g, ['p1']);
    g.walkTo('p2', 'spine');
    const b = g.cmd('p1', 'beginSeal');
    g.tweak((cp) => { const p = g.seat(cp, 'p2'); p.downed = true; p.hp = 0; });
    const gen = g.h.getStopGeneration();
    assert.equal(g.cmd('p2', 'allStop').ok, true);
    assert.equal(g.h.getStopGeneration(), gen + 1);
    const second = g.h.dispatch('p2', { type: 'allStop', commandId: 'again', stopGeneration: gen + 1 }, g.now());
    assert.equal(second.alreadyStopped, true);
    assert.equal(g.h.getStopGeneration(), gen + 1, 'no second bump');
    assert.equal(g.h.getPhase(), 'STOPPED');
    assert.equal(g.h.snapshot('p1').you.hold, null, 'every hold was cancelled');
    assert.equal(g.h.dispatch('p1', { type: 'holdAck', channelId: b.channelId, commandId: 'old', stopGeneration: gen }, g.now()).error.code, 'STALE_GENERATION');
    assert.equal(errCode(g.cmd('p1', 'move', { toNodeId: 'spine' })), 'STOPPED');
    const vt = g.h.getNow();
    g.advance(100000);
    assert.equal(g.h.getNow(), vt);
    assert.equal(errCode(g.cmd('p2', 'resume')), 'NOT_HOST');
    assert.equal(g.cmd('p1', 'resume').ok, true);
    assert.equal(g.h.getPhase(), 'R3');
    assert.equal(g.h.getStopGeneration(), gen + 1, 'resume keeps the generation');
    assert.equal(errCode(g.cmd('p1', 'resume')), 'NOT_STOPPED');
  });

  test('ALL-STOP never rerolls an announced rise and freezes an open warning', () => {
    const g = makeHarness();
    toR3(g);
    const W = watchman(g);
    const r = sched(g)[0];
    g.advanceToVt(r.impactAt - 3000);
    const before = JSON.stringify(warn(g, W));
    g.cmd(W, 'allStop');
    g.advance(500000);
    assert.equal(JSON.stringify(warn(g, W)), before);
    g.cmd('p1', 'resume');
    assert.deepEqual(sched(g)[0], r, 'same time, same target');
    assert.equal(warn(g, W).rise.target, r.surge);
    g.advance(2999);
    assert.equal(flood(g).risesResolved, 0);
    g.advance(1);
    assert.equal(flood(g).risesResolved, 1);
  });

  test('ALL-STOP re-telegraphs a pending swarm attack for its full tell, without duplicating it', () => {
    const g = makeHarness();
    begin(g);
    g.advance(6500); // three tells outstanding, 500 ms left
    assert.equal(g.h.snapshot('p1').haunt.attacks.length, 3);
    g.cmd('p2', 'allStop');
    g.advance(60000);
    assert.equal(you(g, 'p1').hp, 100, 'nothing lands while stopped');
    g.cmd('p1', 'resume');
    const tells = g.h.snapshot('p1').haunt.attacks;
    assert.equal(tells.length, 3, 'not duplicated');
    assert.ok(tells.every((t) => t.hitInMs === F.TELEGRAPH_MS), 're-telegraphed for the full tell');
    g.advance(F.TELEGRAPH_MS - 1);
    assert.equal(you(g, 'p1').hp, 100);
    g.advance(1);
    assert.equal(you(g, 'p1').hp, 100 - 3 * F.SWARM_DAMAGE);
  });

  test('expireSeats is a batch: order, duplicates and re-batching never change the outcome', () => {
    const mk = () => {
      const g = makeHarness({ players: ['p1', 'p2', 'p3', 'p4'] });
      gatheredAfterRise1(g);
      for (const p of ['p2', 'p3']) g.h.setConnected(p, false, g.now());
      g.advance(60000);
      return g;
    };
    const run = (ids) => { const g = mk(); const res = g.h.expireSeats(ids, g.now()); return { res, cp: hash(g.h.checkpoint()), phase: g.h.getPhase() }; };
    const a = run(['p2', 'p3']);
    assert.deepEqual(a, run(['p3', 'p2']));
    assert.deepEqual(a, run(['p3', 'p2', 'p3', 'p2', 'nobody']));
    // host + role-holder in one batch: promote once, judge once
    const g = mk();
    g.tweak((cp) => { g.seat(cp, 'p1').connected = false; g.seat(cp, 'p1').goneMs = 60000; });
    const res = g.h.expireSeats(['p1', 'p3', 'p2'], g.now());
    assert.equal(res.expired, true);
    assert.equal(res.previousHost, 'p1');
    assert.equal(g.h.getHost(), 'p4');
    assert.equal(g.h.expireSeats(['p1'], g.now()).expired, false);
  });

  test('checkpoint -> restore mid-R3 round-trips and continues identically', () => {
    const g = makeHarness({ players: ['p1', 'p2', 'p3'] });
    gatheredAfterRise1(g, ['p1', 'p2']);
    g.walkTo('p3', 'spine');
    g.tweak((cp) => { g.seat(cp, 'p3').hp = 100; });
    const b = g.cmd('p1', 'beginSeal');
    g.advance(700);
    const cp = g.h.checkpoint();
    const copy = F.createFloodHaunt({ checkpoint: cp });
    assert.equal(hash(copy.checkpoint()), hash(cp));
    assert.equal(JSON.stringify(copy.getSnapshot('p1')), JSON.stringify(g.h.snapshot('p1')));
    const base = g.now();
    const step = (e) => {
      e.dispatch('p1', { type: 'holdAck', channelId: b.channelId, commandId: 'k1', stopGeneration: 0 }, base);
      e.advanceTo(base + 1000);
      e.dispatch('p1', { type: 'holdAck', channelId: b.channelId, commandId: 'k2', stopGeneration: 0 }, base + 1000);
      e.advanceTo(base + 30000);
      return hash(e.checkpoint());
    };
    assert.equal(step(g.h), step(copy));
    assert.deepEqual(sched(g).map((r) => r.impactAt), copy.getDirectorSnapshot().director.schedule.map((r) => r.impactAt));
  });

  test('restore takes an optional fresh real-time baseline: the downtime is not simulated', () => {
    const g = makeHarness();
    toR3(g);
    const cp = g.h.checkpoint();
    const later = g.now() + 10 * 60 * 1000;
    const e = F.createFloodHaunt({ seed: 42 });
    e.restore(cp, later);
    e.advanceTo(later + 1000);
    assert.equal(e.getNow(), cp.vt + 1000);
    assert.equal(e.getPhase(), 'R3');
  });

  test('restoring a live seal with a fresh startAt preserves its 1499/1500 ms heartbeat boundary', () => {
    const g = makeHarness();
    gatheredAfterRise1(g);
    const b = g.cmd('p1', 'beginSeal');
    const cp = g.h.checkpoint();
    const startAt = g.now() + 3600000;
    for (const elapsed of [1499, 1500]) {
      const copy = F.createFloodHaunt({ checkpoint: cp, startAt });
      const heartbeat = copy.dispatch('p1', { type: 'holdAck', channelId: b.channelId, commandId: 'after-restore', stopGeneration: 0 }, startAt + elapsed);
      assert.equal(copy.getNow(), cp.vt + elapsed);
      if (elapsed === 1499) {
        assert.equal(heartbeat.ok, true);
        assert.equal(heartbeat.leaseExpiresAt, cp.vt + elapsed + F.HOLD_LEASE_MS);
      } else {
        assert.equal(errCode(heartbeat), 'NO_ACTIVE_HOLD');
        assert.equal(copy.snapshot('p1').you.hold, null);
      }
    }
  });

  test('restored expired or stale seals are invisible and allow immediate replacement without a clock step', () => {
    const g = makeHarness();
    gatheredAfterRise1(g);
    const b = g.cmd('p1', 'beginSeal');
    assert.equal(b.ok, true);
    for (const fault of ['expired', 'old generation']) {
      const cp = g.h.checkpoint();
      if (fault === 'expired') cp.holds[0].leaseExpiresAt = cp.vt;
      else cp.stopGeneration++;
      const startAt = g.now() + 3600000;
      const copy = F.createFloodHaunt({ checkpoint: cp, startAt });
      assert.equal(copy.getSnapshot(null).haunt.flood.repair, null);
      assert.equal(copy.getSnapshot('p1').you.hold, null);
      const replacement = copy.dispatch('p2', {
        type: 'beginSeal', commandId: 'replacement', stopGeneration: cp.stopGeneration,
      }, startAt);
      assert.equal(replacement.ok, true, JSON.stringify(replacement));
      assert.notEqual(replacement.channelId, b.channelId);
      assert.equal(replacement.completeAt, cp.vt + F.SEAL_HOLD_MS);
      assert.equal(copy.getSnapshot(null).haunt.flood.repair.holderId, 'p2');
      assert.equal(copy.getNow(), cp.vt);
    }
  });

  test('a huge sleep is clamped by the kit and cannot block the host', () => {
    const g = makeHarness();
    toR3(g);
    const t0 = Date.now();
    g.h.advanceTo(g.now() + 3.6e12);
    assert.ok(Date.now() - t0 < 2000, 'returned promptly');
    assert.ok(g.h.getRecentLog(500).some((e) => e.type === 'clock-jump-clamped'));
    assert.equal(g.h.getPhase(), 'FAILED');
  });

  test('fractional milliseconds are floored everywhere', () => {
    const h = F.createFloodHaunt({ seed: 1, startAt: 1000.9, trackingImmunityDelayMs: 2500.9 });
    const cp = h.checkpoint();
    assert.equal(cp.opts.startAt, 1000);
    assert.equal(cp.opts.trackingImmunityDelayMs, 2500);
    const g = makeHarness();
    toR3(g);
    const vt = g.h.getNow();
    g.h.advanceTo(g.now() + 1500.9);
    assert.ok(Number.isInteger(g.h.getNow()));
    assert.equal(g.h.getNow(), vt + 1500);
    for (const r of sched(g)) assert.ok(Number.isInteger(r.impactAt));
  });
});

// ------------------------------------------------------------------ hardening items from the overseer + Wave 12 classes
describe('hardening: overseer items and Wave 12 bug classes', () => {
  test('[overseer 1] ALL-STOP cancels every hold via the kit; a hold from an older generation or with a lapsed lease is never confirmed', () => {
    const g = makeHarness();
    gatheredAfterRise1(g, ['p1']);
    g.walkTo('p2', 'spine');
    const b = g.cmd('p1', 'beginSeal');
    g.advance(2000 - 600);
    g.cmd('p1', 'holdAck', { channelId: b.channelId });
    g.advance(600);
    const cp = g.h.checkpoint();
    // stale generation: the engine was stopped and resumed, but this hold is from generation 0
    const stale = JSON.parse(JSON.stringify(cp));
    stale.stopGeneration = 1;
    const e1 = F.createFloodHaunt({ checkpoint: stale });
    const r1 = e1.dispatch('p1', { type: 'finishSeal', channelId: b.channelId, commandId: 'f', stopGeneration: 1 }, g.now());
    assert.equal(errCode(r1), 'STALE_GENERATION');
    assert.equal(e1.getSnapshot('p1').you.hold, null);
    assert.equal(e1.getSnapshot('p1').haunt.flood.sealHp, 0, 'nothing was sealed');
    // lapsed lease: the checkpoint says the lease ended at this very instant
    const lapsed = JSON.parse(JSON.stringify(cp));
    lapsed.holds[0].leaseExpiresAt = lapsed.vt;
    const e2 = F.createFloodHaunt({ checkpoint: lapsed });
    const r2 = e2.dispatch('p1', { type: 'finishSeal', channelId: b.channelId, commandId: 'f', stopGeneration: 0 }, g.now());
    assert.equal(errCode(r2), 'NO_ACTIVE_HOLD');
    assert.equal(e2.getSnapshot('p1').haunt.flood.sealHp, 0);
    for (const [saved, expected] of [[lapsed, 'NO_ACTIVE_HOLD'], [stale, 'STALE_GENERATION']]) {
      const copy = F.createFloodHaunt({ checkpoint: saved });
      const send = (type) => copy.dispatch('p1', { type, channelId: b.channelId, commandId: type, stopGeneration: saved.stopGeneration }, g.now());
      assert.equal(errCode(send('holdAck')), expected);
      assert.equal(copy.getSnapshot('p1').you.hold, null);
      assert.equal(errCode(send('finishSeal')), 'NO_ACTIVE_HOLD');
      assert.equal(copy.getSnapshot(null).haunt.flood.sealHp, 0);
    }
    // ALL-STOP cancels every hold through the kit (public log carries the reason, never the channel id)
    assert.equal(g.cmd('p2', 'allStop').ok, true);
    assert.equal(g.h.checkpoint().holds.length, 0);
    assert.ok(g.h.getRecentLog(10).some((e) => e.type === 'hold-cancelled' && e.reason === 'all-stop'));
  });

  test('[overseer 4] a busy actor is refused with ALREADY_CHANNELLING before any hold is created', () => {
    const g = makeHarness();
    gatheredAfterRise1(g, ['p1']);
    g.walkTo('p2', 'spine');
    g.tweak((cp) => { const p = g.seat(cp, 'p2'); p.downed = true; p.hp = 0; });
    assert.equal(g.cmd('p1', 'revive', { targetId: 'p2' }).ok, true);
    const holdN = g.h.checkpoint().holdN;
    assert.equal(errCode(g.cmd('p1', 'beginSeal')), 'ALREADY_CHANNELLING');
    assert.equal(g.h.checkpoint().holdN, holdN, 'no hold id was even allocated');
  });

  test('[overseer 8] a checkpoint is a deep clone: it never changes while the engine keeps running or after a restore', () => {
    const g = makeHarness();
    toR3(g);
    const cp = g.h.checkpoint();
    const frozen = JSON.stringify(cp);
    g.walkTo('p1', 'mouth');
    g.advanceToVt(sched(g)[0].impactAt + 5000);
    g.cmd('p1', 'beginSeal');
    assert.equal(JSON.stringify(cp), frozen);
    const e = F.createFloodHaunt({ checkpoint: cp });
    e.advanceTo(g.now() + 30000);
    assert.equal(JSON.stringify(cp), frozen, 'restoring and running a copy leaves the original checkpoint alone');
    cp.r3.rises[0].impactAt = 1;
    assert.notEqual(g.h.getDirectorSnapshot().director.schedule[0].impactAt, 1, 'mutating a checkpoint never reaches the live engine');
  });

  test('[restore] seats are independent objects: no default object is shared between seats', () => {
    const g = makeHarness({ players: ['p1', 'p2', 'p3'] });
    toR3(g);
    const e = F.createFloodHaunt({ checkpoint: g.h.checkpoint() });
    e.setTrackingState('p1', 'limited', g.now());
    assert.equal(e.getSnapshot('p1').you.trackingState, 'limited');
    assert.equal(e.getSnapshot('p2').you.trackingState, 'tracking');
    assert.equal(e.getSnapshot('p3').you.trackingState, 'tracking');
  });

  test('[class 4] phantom hits: killing the attacker during its tell cancels that attack only', () => {
    const g = makeHarness({ players: ['p1', 'p2', 'p3'] });
    begin(g);
    g.advance(6000);
    const tells = g.h.snapshot('p1').haunt.attacks;
    assert.equal(tells.length, 3);
    const victim = tells[0];
    assert.equal(g.cmd('p2', 'strike', { targetId: victim.enemyId }).ok, true);
    assert.equal(g.h.snapshot('p1').haunt.attacks.length, 2, 'its tell was dropped at once');
    g.advance(F.TELEGRAPH_MS);
    const log = g.h.getRecentLog(500);
    assert.ok(!log.some((e) => e.type === 'attack-resolved' && e.id === victim.id), 'the dead enemy never resolves an attack');
    assert.equal(log.filter((e) => e.type === 'attack-resolved').length, 2);
  });

  test('[class 4] a target that is disconnected, or has walked off its node, takes no phantom hit', () => {
    const g = makeHarness({ players: ['p1', 'p2', 'p3'] });
    begin(g);
    g.advance(6000);
    const tells = g.h.snapshot('p1').haunt.attacks;
    assert.equal(tells.length, 3);
    const gone = tells[0].targetId; // the swarm locks the first able hero
    g.tweak((cp) => { cp.host = gone === 'p2' ? 'p3' : 'p2'; }); // a host drop would freeze the clock; the point here is a plain disconnect
    const hpBefore = you(g, gone).hp;
    g.h.setConnected(gone, false, g.now());
    assert.equal(g.h.isHostPaused(), false);
    g.advance(F.TELEGRAPH_MS);
    g.h.setConnected(gone, true, g.now());
    assert.equal(you(g, gone).hp, hpBefore, 'no hit landed on a disconnected seat');
    assert.ok(g.h.getRecentLog(500).some((e) => e.type === 'attack-cancelled' && e.reason === 'target-unavailable'));
    assert.equal(g.h.snapshot('p1').haunt.attacks.length, 0);
  });

  test('[class 9] nothing spawns, moves, hits or is judged while the host is dropped', () => {
    const g = makeHarness();
    begin(g);
    g.advance(5500);
    const before = JSON.stringify([g.h.snapshot('p2').haunt.enemies, g.h.snapshot('p2').haunt.attacks, g.h.getNow()]);
    g.h.setConnected('p1', false, g.now());
    g.advance(200000);
    assert.equal(JSON.stringify([g.h.snapshot('p2').haunt.enemies, g.h.snapshot('p2').haunt.attacks, g.h.getNow()]), before);
    assert.equal(g.h.getPhase(), 'R1');
    assert.equal(errCode(g.cmd('p2', 'strike', { targetId: 'swarm-01' })), 'HOST_PAUSED');
  });

  test('[class 14] no gameplay action is accepted while STOPPED or host-paused', () => {
    const g = makeHarness();
    gatheredAfterRise1(g, ['p1']);
    g.cmd('p1', 'allStop');
    for (const [t, f] of [['move', { toNodeId: 'spine' }], ['beginSeal', {}], ['strike', { targetId: 'x' }], ['revive', { targetId: 'p2' }], ['sidestep', {}]]) {
      assert.equal(errCode(g.cmd('p1', t, f)), 'STOPPED', t);
    }
  });

  test('[class 15] a host drop erases no in-flight action: a revive and a swarm tell survive the freeze', () => {
    const g = makeHarness({ players: ['p1', 'p2', 'p3'] });
    begin(g);
    g.advance(6500);
    g.tweak((cp) => { const p = g.seat(cp, 'p3'); p.downed = true; p.hp = 0; p.nodeId = 'hall'; });
    assert.equal(g.cmd('p1', 'revive', { targetId: 'p3' }).ok, true);
    g.h.setConnected('p1', false, g.now()); // p1 is the host AND the reviver AND the tell target
    assert.equal(g.h.snapshot('p2').haunt.revives.length, 1);
    assert.equal(g.h.snapshot('p2').haunt.attacks.length, 3);
    g.advance(100000);
    assert.equal(g.h.snapshot('p2').haunt.revives[0].remainingMs, F.REVIVE_MS, 'the freeze did not run the revive down');
    g.h.setConnected('p1', true, g.now());
    assert.equal(g.h.snapshot('p2').haunt.revives.length, 1, 'still in flight after the thaw');
    assert.ok(g.h.snapshot('p2').haunt.attacks.every((t) => t.hitInMs === 500), 'tells kept their frozen 500 ms, not erased');
    g.advance(500); // the three swarm hits land on the reviver and interrupt it: a real interruption, not a lost action
    assert.equal(you(g, 'p3').downed, true);
    assert.ok(g.h.getRecentLog(500).some((e) => e.type === 'revive-cancelled' && e.reason === 'damaged'));
  });

  test('[class 16] a delayed duplicate finish never undoes or repeats a resolved seal', () => {
    const g = makeHarness();
    gatheredAfterRise1(g, ['p1']);
    g.walkTo('p2', 'spine');
    const b = g.cmd('p1', 'beginSeal');
    g.advance(1000);
    g.cmd('p1', 'holdAck', { channelId: b.channelId });
    g.advance(1000);
    assert.equal(g.cmd('p1', 'finishSeal', { channelId: b.channelId }).ok, true);
    assert.equal(errCode(g.cmd('p1', 'finishSeal', { channelId: b.channelId })), 'NO_ACTIVE_HOLD');
    const c = g.cmd('p1', 'beginSeal');
    assert.equal(errCode(c), 'SEAL_FULL');
    g.tweak((cp) => { cp.r3.sealHp = 10; });
    const d = g.cmd('p1', 'beginSeal');
    assert.equal(d.ok, true);
    assert.equal(errCode(g.cmd('p1', 'finishSeal', { channelId: b.channelId })), 'STALE_CHANNEL', 'an old channel id cannot affect the replacement');
  });

  test('[class 13] hidden schedules are never steered by player action or roster order', () => {
    const a = makeHarness({ players: ['p1', 'p2', 'p3'], seed: 4, matchNonce: 9 });
    toR3(a);
    const b = makeHarness({ players: ['p1', 'p2', 'p3'], seed: 4, matchNonce: 9 });
    begin(b);
    b.advance(30000); // idle a long time: different damage, different kill times
    killAll(b, 'BREATHER_1', 'p3');
    b.cmd('p1', 'skipBreather');
    killAll(b, 'BREATHER_2', 'p2');
    b.cmd('p1', 'skipBreather');
    assert.deepEqual(sched(a).map((r) => [r.impactAt - a.h.getNow(), r.surge]), sched(b).map((r) => [r.impactAt - b.h.getNow(), r.surge]));
    assert.deepEqual(dir(a).expansion, dir(b).expansion);
  });
});

// ------------------------------------------------------------------ determinism and slicing
describe('determinism and clock slicing', () => {
  // A tiny LCG so the chunk sizes are themselves reproducible per seed.
  const lcg = (seed) => { let s = (seed * 2654435761 + 12345) >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; };
  const chunks = (total, seed) => {
    const r = lcg(seed);
    const out = [];
    let left = total;
    while (left > 0) { const c = Math.min(left, 1 + Math.floor(r() * 3500)); out.push(c); left -= c; }
    return out;
  };

  // The same command script at the same absolute times; only the way the clock is advanced between them differs.
  function policyRun(seed, split) {
    const g = makeHarness({ players: ['p1', 'p2', 'p3'], seed, matchNonce: (seed * 7 + 1) | 0 });
    toR3(g);
    const t0 = g.now();
    const stops = [25000, 45000, 70000, 100000, 140000, 200000];
    let prev = 0;
    stops.forEach((at, i) => {
      const gap = at - prev;
      prev = at;
      if (split) for (const c of chunks(gap, seed + i)) g.advance(c);
      else g.advance(gap);
      assert.equal(g.now(), t0 + at);
      // identical scripted behaviour at each stop
      if (g.h.getPhase() === 'R3') {
        for (const p of g.players) {
          if (g.h.snapshot(p).you.downed) continue;
          const here = g.h.snapshot(p).you.nodeId;
          if (here !== 'mouth') { const step = g.path(here, 'mouth')[0]; g.cmd(p, 'move', { toNodeId: step }); }
        }
        const b = g.cmd('p1', 'beginSeal');
        if (b.ok) g.cmd('p1', 'holdAck', { channelId: b.channelId });
      }
    });
    return { cp: hash(g.h.checkpoint()), phase: g.h.getPhase(), log: JSON.stringify(g.h.getLog()), priv: JSON.stringify(g.h.getPrivateLog()), snaps: g.players.map((p) => JSON.stringify(g.h.snapshot(p))) };
  }

  test('same seed + same commands -> byte-identical checkpoint, logs and snapshots', () => {
    const a = policyRun(5, false);
    const b = policyRun(5, false);
    assert.deepEqual(a, b);
    assert.notEqual(policyRun(6, false).cp, a.cp, 'vacuity guard: a different seed really is a different run');
  });

  test(`chunked advance == one big advance, ${EQUIV_N} seeds (FLOOD_EQUIV_N raises it)`, () => {
    let sawWin = false, sawLoss = false, sawLive = false;
    for (let seed = 1; seed <= EQUIV_N; seed += 1) {
      const one = policyRun(seed, false);
      const many = policyRun(seed, true);
      assert.deepEqual(many, one, `seed ${seed}`);
      if (one.phase === 'COMPLETE') sawWin = true; else if (one.phase === 'FAILED') sawLoss = true; else sawLive = true;
    }
    assert.ok(sawWin || sawLoss || sawLive, 'ran');
  });

  test('chunked == single through a mid-run ALL-STOP and a host pause (frozen time is not slicing-sensitive)', () => {
    const run = (split) => {
      const g = makeHarness({ players: ['p1', 'p2', 'p3'], seed: 9, matchNonce: 63 });
      toR3(g);
      const adv = (ms, s) => { if (split) for (const c of chunks(ms, s)) g.advance(c); else g.advance(ms); };
      adv(31000, 1);
      g.cmd('p2', 'allStop');
      adv(90000, 2);
      g.cmd('p1', 'resume');
      adv(14000, 3);
      g.h.setConnected('p1', false, g.now());
      adv(70000, 4);
      g.h.setConnected('p1', true, g.now());
      adv(50000, 5);
      return [hash(g.h.checkpoint()), g.h.getPhase(), JSON.stringify(g.h.getLog())];
    };
    assert.deepEqual(run(true), run(false));
  });

  test('chunked == single across both timed breathers, two expiries, host promotion and a live seal win', () => {
    const run = (split) => {
      const g = makeHarness({ players: ['p1', 'p2', 'p3', 'p4'], seed: 21, matchNonce: 8 });
      const adv = (ms, s) => { if (split) for (const c of chunks(ms, s)) g.advance(c); else g.advance(ms); };
      begin(g);
      adv(4500, 1);
      killAll(g, 'BREATHER_1');
      g.h.setConnected('p4', false, g.now());
      assert.equal(g.h.expireSeat('p4', g.now()).expired, true);
      adv(g.h.snapshot('p1').haunt.breather.remainingMs + 5000, 2);
      assert.equal(g.h.getPhase(), 'R2');
      killAll(g, 'BREATHER_2');
      g.h.setConnected('p1', false, g.now());
      assert.equal(g.h.expireSeat('p1', g.now()).promotedHost, 'p2');
      for (const id of ['p2', 'p3']) g.walkTo(id, 'mouth');
      adv(g.h.snapshot('p2').haunt.breather.remainingMs + 20000, 3);
      assert.equal(g.h.getPhase(), 'R3');
      assert.deepEqual(flood(g, 'p2').arrivals, { inside: 2, living: 2, required: 2 });
      assert.equal(flood(g, 'p2').risesResolved, 1);
      const hold = g.cmd('p2', 'beginSeal');
      assert.equal(hold.ok, true);
      adv(1000, 4);
      assert.equal(g.cmd('p2', 'holdAck', { channelId: hold.channelId }).ok, true);
      adv(1000, 5);
      assert.equal(g.cmd('p2', 'finishSeal', { channelId: hold.channelId }).ok, true);
      assert.equal(g.h.getPhase(), 'COMPLETE');
      assert.equal(g.h.getLog().filter((e) => e.type === 'breather-ended' && e.reason === 'timer').length, 2);
      return [hash(g.h.checkpoint()), g.h.snapshot('p2'), g.h.getLog(), g.h.getPrivateLog()];
    };
    assert.deepEqual(run(true), run(false));
  });

  test('a restore mid-run is invisible: checkpoint -> restore -> continue == continue', () => {
    const mk = () => { const g = makeHarness({ players: ['p1', 'p2', 'p3'], seed: 33, matchNonce: 5 }); toR3(g); g.advance(37000); return g; };
    const a = mk();
    a.advance(60000);
    const b = mk();
    b.h.restore(b.h.checkpoint());
    b.advance(60000);
    assert.equal(hash(a.h.checkpoint()), hash(b.h.checkpoint()));
    assert.equal(JSON.stringify(a.h.getLog()), JSON.stringify(b.h.getLog()));
  });

  test('independent private RNG streams: spending the swarm RNG never moves the rise schedule', () => {
    const a = makeHarness({ players: ['p1', 'p2', 'p3'], seed: 77, matchNonce: 4 });
    toR3(a);
    const b = makeHarness({ players: ['p1', 'p2', 'p3'], seed: 77, matchNonce: 4 });
    begin(b);
    b.advance(1000); // different R1 history
    killAll(b, 'BREATHER_1');
    b.cmd('p1', 'skipBreather');
    killAll(b, 'BREATHER_2');
    b.cmd('p1', 'skipBreather');
    assert.equal(b.h.getPhase(), 'R3');
    assert.deepEqual(sched(a).map((r) => [r.impactAt - a.h.getNow(), r.surge]), sched(b).map((r) => [r.impactAt - b.h.getNow(), r.surge]));
  });
});

// ----- NO SQUATTING: revives of one target run side by side; the first to finish wins -----
function squatWorld() {
  const w = (() => {
  const g = makeHarness({ players: ['p1', 'p2', 'p3'] });
  begin(g);
  g.tweak((cp) => { for (const e of cp.enemies) { e.nextMoveAt = 1e12; e.nextAttackAt = 1e12; } cp.attacks = []; }); // the swarm stays put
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
