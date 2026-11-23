'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const B = require('./brain.js');
const fixture = require('./fixture.js');
const contract = require('../minotaur-scene/sandbox/contract.cjs');

const GRAPH = fixture.config().graph;
const FORBIDDEN = new Set(GRAPH.filter((n) => n.tags.some((t) => ['no-go', 'stairs', 'outside', 'locked'].includes(t))).map((n) => n.id));
const ROOMS = contract.layouts.map((l) => ({ id: l.roomId, positions: B.positionsFromLayout(l) }));

function mk(room, seed, extra) {
  return B.createBrain(Object.assign({
    graph: fixture.config().graph, positions: room.positions, seed, startNodeId: 'mouth', startAt: 0,
  }, extra || {}));
}

// Advance in fixed slices so state changes are seen at their exact wake times.
function run(brain, from, to, slice = 100, onTick) {
  const out = [];
  for (let t = from + slice; t <= to; t += slice) {
    out.push(...brain.advanceTo(t));
    if (onTick) onTick(t);
  }
  return out;
}

const P = (id, nodeId, extra) => Object.assign({ id, nodeId, connected: true, downed: false }, extra);

for (const room of ROOMS) {
  const tag = (s) => `${room.id}: ${s}`;

  test(tag('same seed gives identical trace, different seed differs'), () => {
    const trace = (seed) => {
      const b = mk(room, seed);
      const ev = run(b, 0, 90000, 250);
      return JSON.stringify([ev, b.toJSON()]);
    };
    assert.equal(trace(7), trace(7));
    const path = (seed) => run(mk(room, seed), 0, 60000, 250).filter((e) => e.type === 'moved').map((e) => e.nodeId).join('>');
    assert.notEqual(path(1), path(2));
  });

  test(tag('advanceTo granularity does not change the trace'), () => {
    const a = mk(room, 5);
    const b = mk(room, 5);
    const ea = run(a, 0, 60000, 50);
    const eb = run(b, 0, 60000, 6000);
    assert.deepEqual(ea, eb);
    assert.deepEqual(a.toJSON().nodeId, b.toJSON().nodeId);
  });

  test(tag('noise inside radius -> Investigate, outside -> ignored'), () => {
    const inside = mk(room, 1);
    const r1 = inside.noise('spine', undefined, { realOrFake: 'real' });
    assert.equal(r1.heard, true);
    assert.equal(inside.getCreatureState(), 'Investigate');
    const outside = mk(room, 1);
    const r2 = outside.noise('hall', undefined, { realOrFake: 'real' });
    assert.equal(r2.heard, false);
    assert.equal(outside.getCreatureState(), 'Patrol');
    assert.equal(outside.getState().lastKnown, null);
    // explicit radius and whole-house
    assert.equal(mk(room, 1).noise('hall', 2, {}).heard, false);
    assert.equal(mk(room, 1).noise('hall', null, {}).heard, true);
  });

  test(tag('fake noise investigates but never chases; real noise on his node chases'), () => {
    const b = mk(room, 1);
    b.setPlayers([P('p1', 'mouth')]);
    // fake at his own node with a player standing there: stays out of Chase until a step
    const r = b.noise('mouth', undefined, { realOrFake: 'fake', sourcePlayerId: 'p1' });
    assert.equal(r.heard, true);
    assert.equal(b.getCreatureState(), 'Investigate');
    const solo = mk(room, 1);
    solo.noise('spine', undefined, { realOrFake: 'fake' });
    const ev = run(solo, 0, 60000);
    assert.equal(ev.some((e) => e.type === 'chase-start' || e.type === 'attack'), false);
    const real = mk(room, 1);
    real.setPlayers([P('p1', 'mouth')]);
    assert.equal(real.noise('mouth', undefined, { realOrFake: 'real', sourcePlayerId: 'p1' }).chase, true);
    assert.equal(real.getCreatureState(), 'Chase');
  });

  test(tag('Investigate -> Search (<= 2 nodes / 15 s) -> Lose 5 s exactly -> Patrol'), () => {
    const b = mk(room, 3);
    b.noise('corner-a', null, { realOrFake: 'real' });
    const first = {};
    let maxVisits = 0;
    let last = null;
    run(b, 0, 60000, 100, (t) => {
      const st = b.getCreatureState();
      if (st !== last) { (first[st] = first[st] || []).push(t); last = st; }
      maxVisits = Math.max(maxVisits, b.getState().searchVisits);
    });
    assert.ok(first.Search && first.Lose && first.Patrol, JSON.stringify(first));
    assert.ok(maxVisits <= 2);
    assert.ok(first.Lose[0] - first.Search[0] <= 15000);
    assert.equal(first.Patrol[0] - first.Lose[0], 5000);
  });

  test(tag('forbidden nodes are never entered or heard'), () => {
    const b = mk(room, 11);
    for (const id of FORBIDDEN) assert.equal(b.noise(id, null, {}).heard, false);
    const nodeIds = GRAPH.map((n) => n.id).filter((id) => !FORBIDDEN.has(id));
    let ev = [];
    for (let i = 0; i < 40; i += 1) {
      b.noise(nodeIds[i % nodeIds.length], null, { realOrFake: i % 3 ? 'real' : 'fake' });
      ev = ev.concat(run(b, i * 3000, (i + 1) * 3000, 300));
    }
    const moves = ev.filter((e) => e.type === 'moved');
    assert.ok(moves.length > 10);
    for (const m of moves) assert.equal(FORBIDDEN.has(m.nodeId), false, m.nodeId);
  });

  test(tag('chase attacks only on the player node, at telegraph + cooldown cadence'), () => {
    const b = mk(room, 2);
    b.setPlayers([P('p1', 'spine')]);
    const ev = run(b, 0, 30000, 100);
    const attacks = ev.filter((e) => e.type === 'attack');
    const tele = ev.filter((e) => e.type === 'attack-telegraph');
    assert.ok(attacks.length >= 3);
    for (const a of attacks) {
      assert.equal(a.nodeId, 'spine');
      assert.equal(a.targetId, 'p1');
      assert.equal(a.damage, B.MINOTAUR_DAMAGE);
    }
    attacks.forEach((a, i) => {
      assert.equal(a.at - tele[i].at, B.ATTACK_TELEGRAPH_MS);
      if (i) assert.ok(a.at - attacks[i - 1].at >= B.ATTACK_TELEGRAPH_MS + B.ATTACK_COOLDOWN_MS);
    });
    // never attacks before he has reached the player's node
    const firstMove = ev.find((e) => e.type === 'moved' && e.nodeId === 'spine');
    assert.ok(firstMove.at <= tele[0].at);
  });

  test(tag('target leaving the node during telegraph = miss, no damage'), () => {
    const b = mk(room, 2);
    b.setPlayers([P('p1', 'spine')]);
    let ev = run(b, 0, 3000, 100);
    assert.equal(b.getCreatureState(), 'Attack');
    b.setPlayers([P('p1', 'hall-fork')]);
    ev = ev.concat(run(b, 3000, 4000, 100));
    assert.equal(ev.some((e) => e.type === 'attack'), false);
    assert.equal(ev.some((e) => e.type === 'attack-miss'), true);
  });

  test(tag('stun stops attacks for exactly its duration; longest wins'), () => {
    const b = mk(room, 2);
    b.setPlayers([P('p1', 'spine')]);
    run(b, 0, 3000, 100);
    assert.equal(b.getCreatureState(), 'Attack');
    assert.equal(b.stun(2000), true); // 3000..5000
    assert.equal(b.stun(500), true);  // does not shorten
    assert.equal(b.getState().stunUntil, 5000);
    const during = run(b, 3000, 4999, 1);
    assert.equal(during.some((e) => e.type === 'attack' || e.type === 'attack-telegraph'), false);
    assert.equal(b.getCreatureState(), 'Stunned');
    const after = run(b, 4999, 5000, 1);
    assert.equal(after.find((e) => e.type === 'stun-end').at, 5000);
    assert.equal(b.getCreatureState(), 'Chase');
    const later = run(b, 5000, 12000, 100);
    const hit = later.find((e) => e.type === 'attack');
    assert.ok(hit && hit.at >= 5000 + B.ATTACK_TELEGRAPH_MS);
  });

  test(tag('serialize mid-chase, restore, identical continuation'), () => {
    const opts = { graph: fixture.config().graph, positions: room.positions };
    const live = mk(room, 4);
    live.setPlayers([P('p1', 'spine'), P('p2', 'hall')]);
    run(live, 0, 3000, 100);
    assert.equal(live.getCreatureState(), 'Attack');
    const snap = JSON.stringify(live.toJSON());
    const restored = B.restoreBrain(snap, opts);
    assert.deepEqual(restored.toJSON(), live.toJSON());
    const cont = (b) => {
      const ev = run(b, 3000, 5000, 100);
      b.setPlayers([P('p1', 'hall-fork'), P('p2', 'hall')]);
      return ev.concat(run(b, 5000, 40000, 100));
    };
    const evLive = cont(live);
    assert.deepEqual(cont(restored), evLive);
    assert.deepEqual(restored.toJSON(), live.toJSON());
    assert.ok(evLive.some((e) => e.type === 'attack'));
  });

  test(tag('no state leaks between brain instances'), () => {
    const a = mk(room, 9);
    const b = mk(room, 9);
    a.setPlayers([P('p1', 'spine')]);
    a.ignorePlayer('p9');
    a.noise('spine', null, { realOrFake: 'real', sourcePlayerId: 'p1' });
    a.stun(1000);
    run(a, 0, 20000, 100);
    assert.deepEqual(b.toJSON(), mk(room, 9).toJSON());
    assert.deepEqual(run(b, 0, 30000, 250), run(mk(room, 9), 0, 30000, 250));
  });
}

test('hooks: ignore, decoy, dropTarget, fell, stop', () => {
  const room = ROOMS[0];
  const ig = mk(room, 1);
  ig.setPlayers([P('p1', 'spine')]);
  ig.ignorePlayer('p1');
  assert.equal(run(ig, 0, 20000, 200).some((e) => e.type === 'chase-start'), false);
  ig.unignorePlayer('p1');
  assert.equal(run(ig, 20000, 30000, 200).some((e) => e.type === 'chase-start'), true);

  const d = mk(room, 1);
  d.setPlayers([P('p1', 'spine')]);
  run(d, 0, 2000, 100);
  assert.equal(d.getCreatureState(), 'Chase');
  assert.equal(d.decoy('hall'), true);
  assert.equal(d.getCreatureState(), 'Investigate');
  assert.equal(d.getState().lastKnown.nodeId, 'hall');

  const t = mk(room, 1);
  t.setPlayers([P('p1', 'spine')]);
  run(t, 0, 2000, 100);
  assert.equal(t.dropTarget(), true);
  assert.equal(t.getCreatureState(), 'Search');

  const f = mk(room, 1);
  f.setPlayers([P('p1', 'spine')]);
  run(f, 0, 2000, 100);
  f.fell();
  const ev = run(f, 2000, 2000 + B.FELL_DOWN_MS, 100);
  assert.equal(f.getCreatureState(), 'Lose');
  assert.equal(ev.find((e) => e.type === 'down-end').at, 2000 + B.FELL_DOWN_MS);
  assert.equal(ev.some((e) => e.type === 'attack'), false);

  const s = mk(room, 1);
  s.stop();
  assert.equal(s.getCreatureState(), 'Stopped');
  assert.equal(s.noise('spine', null, {}).heard, false);
  assert.deepEqual(run(s, 0, 20000, 1000).filter((e) => e.type === 'moved'), []);
});
