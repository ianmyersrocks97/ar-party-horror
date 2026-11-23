'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const { ContentRuntime } = require('./runtime.cjs'), Storage = require('./storage.cjs');
const { layouts } = require('../contract.cjs');
const DEV = 'dev-haunt';

// Class ids 76/79/86 are not catalog-selectable in this lane, so state is set directly.
function rig(room, classId, tier) {
  let now = 1000, serial = 0;
  const rt = new ContentRuntime({ room, layout: Storage.fixture(room), now: () => now });
  for (const id of ['p0', 'p1', 'p2', 'p3']) rt.join(id);
  rt.command({ actor: 'p0', commandId: 'start', generation: rt.state.generation, type: 'start', payload: { scenarioId: 'H1-01.burn-the-darkness' } });
  const P = rt.state.players;
  P.p0.classId = classId; P.p0.professionTier = tier;
  P.p0.nodeRole = P.p1.nodeRole = P.p3.nodeRole = 'hall'; P.p2.nodeRole = 'mouth';
  for (const id of ['p0', 'p1', 'p2', 'p3']) P[id].sanity = 50;
  P.p3.health = 0; // downed players in the room get nothing (sanity stays 50)
  rt.state.monsters[DEV].nodeRole = 'hall';
  const world = (action, data, actor = 'p0', commandId = `c${++serial}`, generation = rt.state.generation) =>
    rt.command({ actor, commandId, generation, type: 'world', payload: { action, data } });
  return { rt, world, P, set: n => { now = n; }, hooks: id => rt.snapshot(id).players[id].eventHooks };
}
const san = r => ['p0', 'p1', 'p2', 'p3'].map(id => r.P[id].sanity);

for (const room of layouts) {
  const tag = room.roomId;
  for (const [tier, expect] of [[1, [60, 50, 50, 50]], [2, [70, 70, 50, 50]], [3, [80, 80, 50, 50]]]) {
    test(`YouTuber T${tier} capture sanity, room only, downed excluded: ${tag}`, () => {
      const r = rig(room, 'profession-76', tier);
      r.world('capture', { monsterId: DEV });
      assert.deepEqual(san(r), expect);
    });
  }
  test(`YouTuber T3 node mark is private and expires at exactly 10s: ${tag}`, () => {
    const r = rig(room, 'profession-76', 3);
    r.world('capture', { monsterId: DEV });
    assert.deepEqual(r.hooks('p0').marks, [{ monsterId: DEV, nodeRole: 'hall', remainingMs: 10000 }]);
    assert.deepEqual(r.hooks('p1').marks, []);
    r.set(10999); assert.equal(r.hooks('p0').marks[0].remainingMs, 1);
    r.set(11000); assert.deepEqual(r.hooks('p0').marks, []);
    assert.equal(r.rt.snapshot('p1').professionEventHooks, undefined);
  });
  test(`YouTuber T1/T2 leave no node mark: ${tag}`, () => {
    for (const t of [1, 2]) { const r = rig(room, 'profession-76', t); r.world('capture', { monsterId: DEV }); assert.deepEqual(r.hooks('p0').marks, []); }
  });
  test(`YouTuber sanity caps at 100: ${tag}`, () => {
    const r = rig(room, 'profession-76', 3); r.P.p0.sanity = 95; r.P.p1.sanity = 100;
    r.world('capture', { monsterId: DEV }); assert.deepEqual(san(r).slice(0, 2), [100, 100]);
  });
  for (const [tier, secs, roomSan] of [[1, 10, 0], [2, 20, 10], [3, 30, 10]]) {
    test(`Photographer T${tier} real/fake ${secs}s private, room +${roomSan}: ${tag}`, () => {
      const r = rig(room, 'profession-79', tier);
      for (const fake of [false, true]) {
        r.rt.state.monsters[DEV].fake = fake; r.world('capture', { monsterId: DEV });
        assert.equal(r.hooks('p0').revealed.at(-1).real, !fake);
      }
      assert.deepEqual(san(r), [50 + 2 * roomSan, 50 + 2 * roomSan, 50, 50]);
      assert.deepEqual(r.hooks('p1').revealed, []);
      r.set(1000 + secs * 1000 - 1); assert.equal(r.hooks('p0').revealed.length, 2);
      r.set(1000 + secs * 1000); assert.deepEqual(r.hooks('p0').revealed, []);
    });
  }
  test(`Photographer T3 Proof credit is not produced (pending): ${tag}`, () => {
    const r = rig(room, 'profession-79', 3); r.world('capture', { monsterId: DEV });
    assert.equal(JSON.stringify(r.rt.state).includes('proof'), false);
  });
  for (const [tier, n] of [[1, 10], [2, 20], [3, 30]]) {
    test(`Comedian T${tier} scare heals the room +${n}, caps, excludes other room: ${tag}`, () => {
      const r = rig(room, 'profession-86', tier);
      r.world('scare', {}, 'p1');
      assert.deepEqual(san(r), [50 + n, 50 + n, 50, 50]);
      r.P.p0.sanity = 95; r.world('scare', {}, 'p1'); assert.equal(r.P.p0.sanity, 100);
    });
  }
  test(`Comedian does not stack and other-room scare does nothing: ${tag}`, () => {
    const r = rig(room, 'profession-86', 1); r.P.p1.classId = 'profession-86'; r.P.p1.professionTier = 2;
    r.world('scare', {}, 'p0'); assert.deepEqual(san(r).slice(0, 2), [70, 70]);
    r.world('scare', {}, 'p2'); assert.equal(r.P.p0.sanity, 70);
  });
  test(`non-profession gets nothing: ${tag}`, () => {
    const r = rig(room, 'profession-1', 3);
    r.world('capture', { monsterId: DEV }); r.world('scare', {}); assert.deepEqual(san(r), [50, 50, 50, 50]);
    assert.deepEqual(r.hooks('p0'), { revealed: [], marks: [] });
  });
  test(`capture needs a monster in frame: ${tag}`, () => {
    const r = rig(room, 'profession-76', 1);
    assert.throws(() => r.world('capture', { monsterId: 'nope' }));
    r.rt.state.monsters[DEV].nodeRole = 'mouth'; // not same node, not adjacent to hall
    if (!room.graph.edges.some(e => e.includes('hall') && e.includes('mouth'))) assert.throws(() => r.world('capture', { monsterId: DEV }), /in frame/);
    assert.equal(r.P.p0.sanity, 50);
  });
  test(`stale generation and duplicate commandId are rejected: ${tag}`, () => {
    const r = rig(room, 'profession-76', 1);
    assert.throws(() => r.world('capture', { monsterId: DEV }, 'p0', 'x', r.rt.state.generation - 1));
    r.world('capture', { monsterId: DEV }, 'p0', 'dup');
    r.world('capture', { monsterId: DEV }, 'p0', 'dup'); // replay is idempotent, not a second heal
    assert.equal(r.P.p0.sanity, 60);
    assert.throws(() => r.world('capture', { monsterId: DEV, extra: 1 }));
  });
  test(`new session and temporary clear leave no state: ${tag}`, () => {
    const r = rig(room, 'profession-76', 3); r.world('capture', { monsterId: DEV });
    r.rt.clearTemporaryEffects(); assert.deepEqual(r.hooks('p0').marks, []);
    r.world('capture', { monsterId: DEV }); r.rt.newSession();
    assert.equal(r.rt.state.professionEventHooks, undefined);
  });
}
