'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const H = require('./haunt-handlers.cjs');
const { ContentRuntime } = require('./runtime.cjs');
const { layouts } = require('../contract.cjs');
const Storage = require('./storage.cjs');

function rig(room, scenarioId, count = 2) {
  let now = 0, seq = 0;
  const rt = new ContentRuntime({ room, layout: Storage.fixture(room), now: () => now, id: () => 'session' });
  const ids = Array.from({ length: count }, (_, i) => `p${i}`);
  ids.forEach(id => rt.join(id));
  rt.state.scenarioId = scenarioId;
  rt.state.lifecycle = 'RUNNING';
  H.start(rt);
  const move = (id, node) => {
    const q = [[rt.state.players[id].nodeRole, []]], seen = new Set();
    while (q.length) {
      const [at, path] = q.shift();
      if (at === node) { for (const next of path) rt.move(id, next); return; }
      seen.add(at);
      for (const [a, b] of room.graph.edges) {
        const next = a === at ? b : b === at ? a : null;
        if (next && !seen.has(next)) q.push([next, [...path, next]]);
      }
    }
    throw Error(`No route to ${node}`);
  };
  const holds = {};
  const begin = (id, role, input = {}) => {
    const value = { seq: input.seq ?? ++seq, holdId: input.holdId ?? `h${seq}` };
    holds[id] = value;
    rt.begin(id, role, value);
    H.tick(rt, now);
    return value;
  };
  const advance = ms => {
    for (let left = ms; left > 0;) {
      const delta = Math.min(left, 500); now += delta; left -= delta;
      for (const [id, h] of Object.entries(holds)) rt.renew(id, h);
      H.tick(rt, now);
    }
  };
  return { rt, ids, move, begin, advance, holds, jump: ms => { now += ms; rt.tick(); }, get now() { return now; } };
}

test('H4-01 phone order preserves intent until full coverage and counts exactly five seconds', () => {
  const r = rig(layouts[0], 'H4-01.seance-banish');
  r.move('p0', 'spine'); r.move('p1', 'hall');
  H.action(r.rt, 'p0', 'h4-present-keepsake'); H.action(r.rt, 'p0', 'h4-speak-true-name');
  r.advance(2000);
  assert.equal(r.rt.state.objective.validSince, null);
  assert.equal(r.rt.state.objective.trueNameSpoken, true);
  r.begin('p1', 'circle'); r.advance(1000);
  assert.equal(r.rt.state.objective.attempt, 0);
  r.begin('p0', 'mirror-caller');
  assert.equal(r.rt.state.objective.validSince, r.now);
  r.advance(4999); assert.equal(r.rt.state.lifecycle, 'RUNNING');
  r.advance(1); assert.equal(r.rt.state.lifecycle, 'COMPLETE');
});

test('H4-02 pre-light cut earns no overlap; exact boundaries and early cutter release', () => {
  const r = rig(layouts[0], 'H4-02.noose-cut');
  r.ids.forEach(id => r.move(id, 'hall-fork'));
  const cut = r.begin('p1', 'noose-cut'); r.advance(3000);
  const light = r.begin('p0', 'noose-light');
  r.rt.confirm('p1', cut); assert.equal(r.rt.state.objective.cutComplete, false);
  r.advance(2999); r.rt.confirm('p1', cut); assert.equal(r.rt.state.objective.cutComplete, false);
  r.advance(1); r.rt.confirm('p1', cut); assert.equal(r.rt.state.objective.cutComplete, true);
  r.rt.release('p1', cut); r.advance(1999); r.rt.confirm('p0', light);
  assert.equal(r.rt.state.lifecycle, 'RUNNING');
  r.advance(1); r.rt.confirm('p0', light); assert.equal(r.rt.state.lifecycle, 'COMPLETE');
});

test('H4-02 earlier continuous light counts, but cut still needs three lit seconds', () => {
  const r = rig(layouts[0], 'H4-02.noose-cut'); r.ids.forEach(id => r.move(id, 'hall-fork'));
  const light = r.begin('p0', 'noose-light'); r.advance(2000);
  const cut = r.begin('p1', 'noose-cut'); r.advance(3000);
  r.rt.confirm('p1', cut); r.rt.confirm('p0', light);
  assert.equal(r.rt.state.lifecycle, 'COMPLETE');
});

test('H4-02 light release after cut resets progress and a retry requires fresh holds', () => {
  const r = rig(layouts[0], 'H4-02.noose-cut'); r.ids.forEach(id => r.move(id, 'hall-fork'));
  const light = r.begin('p0', 'noose-light'), cut = r.begin('p1', 'noose-cut');
  r.advance(3000); r.rt.confirm('p1', cut); r.rt.release('p0', light);
  assert.equal(r.rt.state.objective.cutComplete, false); assert.equal(r.rt.state.objective.tier, 1);
  const light2 = r.begin('p0', 'noose-light'), cut2 = r.begin('p1', 'noose-cut');
  r.rt.confirm('p1', cut); assert.equal(r.rt.state.objective.cutComplete, false);
  r.advance(3000); r.rt.confirm('p1', cut2); r.advance(2000); r.rt.confirm('p0', light2);
  assert.equal(r.rt.state.lifecycle, 'COMPLETE');
});

test('H4-02 identity replacement and disconnect/reconnect cannot inherit progress', () => {
  const r = rig(layouts[0], 'H4-02.noose-cut'); r.ids.forEach(id => r.move(id, 'hall-fork'));
  const light = r.begin('p0', 'noose-light'); r.begin('p1', 'noose-cut'); r.advance(1000);
  r.begin('p1', 'noose-cut', { holdId: 'replacement' });
  assert.equal(r.rt.state.objective.tier, 1);
  r.rt.confirm('p0', light); assert.equal(r.rt.state.objective.cutComplete, false);
  r.begin('p0', 'noose-light'); r.begin('p1', 'noose-cut'); r.advance(1000); r.rt.disconnect('p1');
  assert.equal(r.rt.state.objective.tier, 2); r.rt.join('p1');
  assert.equal(r.rt.state.objective.attemptActors, null);
  r.begin('p0', 'noose-light'); r.begin('p1', 'noose-cut');
  assert.equal(r.rt.state.objective.cutOverlapSince, r.now);
});

test('H4-01 interrupted valid attempt resets on timeout, reconnect requires new intent and STOP is terminal', () => {
  const r = rig(layouts[0], 'H4-01.seance-banish'); r.move('p0', 'spine'); r.move('p1', 'hall');
  H.action(r.rt, 'p0', 'h4-present-keepsake'); H.action(r.rt, 'p0', 'h4-speak-true-name');
  r.begin('p1', 'circle'); r.begin('p0', 'mirror-caller'); r.jump(1500);
  assert.equal(r.rt.state.objective.stage, 'stage-2'); assert.equal(r.rt.state.objective.trueNameSpoken, false);
  r.rt.disconnect('p1'); r.rt.join('p1'); r.begin('p1', 'circle'); r.begin('p0', 'mirror-caller');
  r.advance(5000); assert.equal(r.rt.state.lifecycle, 'RUNNING');
  H.action(r.rt, 'p0', 'h4-present-keepsake'); H.action(r.rt, 'p0', 'h4-speak-true-name');
  r.advance(4999); assert.equal(r.rt.state.lifecycle, 'RUNNING');
  r.rt.stop('p0'); H.tick(r.rt, r.now + 1); assert.equal(r.rt.state.lifecycle, 'STOPPED');
});

test('H4-01 replacing a live circle hold resets the started attempt', () => {
  const r = rig(layouts[0], 'H4-01.seance-banish'); r.move('p0', 'spine'); r.move('p1', 'hall');
  H.action(r.rt, 'p0', 'h4-present-keepsake'); H.action(r.rt, 'p0', 'h4-speak-true-name');
  r.begin('p0', 'mirror-caller'); r.begin('p1', 'circle'); r.advance(1000);
  r.begin('p1', 'circle', { holdId: 'replacement' });
  assert.equal(r.rt.state.objective.stage, 'stage-2');
  assert.equal(r.rt.state.objective.validSince, null); assert.equal(r.rt.state.objective.attempt, 1);
});

test('H4-02 timeout and STOP clear live holds and never complete', () => {
  const r = rig(layouts[0], 'H4-02.noose-cut'); r.ids.forEach(id => r.move(id, 'hall-fork'));
  const light = r.begin('p0', 'noose-light'), cut = r.begin('p1', 'noose-cut');
  r.jump(1500); assert.equal(r.rt.state.objective.tier, 1);
  assert.equal(r.rt.state.objective.cutOverlapSince, null);
  r.rt.confirm('p1', cut); r.rt.confirm('p0', light);
  r.begin('p0', 'noose-light'); r.begin('p1', 'noose-cut'); r.rt.stop('p0');
  H.tick(r.rt, r.now + 10000); H.confirm(r.rt, 'p1', cut);
  assert.equal(r.rt.state.lifecycle, 'STOPPED'); assert.deepEqual(r.rt.state.objective.holds, {});
});

for (const room of layouts.slice(0, 2)) {
  test(`H3-03 requires proof, correct naming, the whole party at the mirror and active beast suppression ${room.roomId}`, () => {
    const r = rig(room, 'H3-03.the-moult');
    r.move('p0', 'spine');
    assert.throws(() => H.action(r.rt, 'p0', 'h3-name-taken'), /evidence/);
    for (const action of ['h3-collect-evidence-1', 'h3-collect-evidence-2', 'h3-collect-evidence-3']) H.action(r.rt, 'p0', action);
    H.action(r.rt, 'p0', 'h3-name-taken');
    assert.throws(() => H.action(r.rt, 'p0', 'h3-speak-true-name'), /Every living/);
    r.move('p1', 'spine');
    assert.throws(() => H.action(r.rt, 'p0', 'h3-speak-true-name'), /active suppression/);
    for (let i = 0; i < 3; i++) r.rt.applyCreatureDamage('p0', 'stimulus', { id: 'D209', damage: 20, attackKind: 'ranged' }, 'boss');
    assert.ok(r.rt.state.effects.suppressionUntil > r.now);
    r.advance(2000);
    assert.throws(() => H.action(r.rt, 'p0', 'h3-speak-true-name'), /active suppression/);
    r.rt.applyCreatureDamage('p0', 'stimulus', { id: 'D209', damage: 20, attackKind: 'ranged' }, 'boss');
    H.action(r.rt, 'p0', 'h3-speak-true-name');
    assert.equal(r.rt.state.lifecycle, 'COMPLETE');
    assert.ok(r.rt.state.events.some(e => e.type === 'moult-banished'));
    H.start(r.rt);
    assert.deepEqual(r.rt.state.objective.evidence, []);
    assert.equal(r.rt.state.objective.takenNamed, false);
  });

  test(`H4-01 reaches banish only after carrier, true name, circle and mirror light ${room.roomId}`, () => {
    const r = rig(room, 'H4-01.seance-banish');
    r.move('p0', 'spine'); r.move('p1', 'hall');
    assert.throws(() => H.action(r.rt, 'p0', 'h4-speak-true-name'), /keepsake carrier/);
    H.action(r.rt, 'p0', 'h4-present-keepsake');
    r.begin('p0', 'mirror-caller'); r.begin('p1', 'circle');
    r.advance(4999);
    assert.equal(r.rt.state.lifecycle, 'RUNNING');
    H.action(r.rt, 'p0', 'h4-speak-true-name');
    r.advance(5000);
    assert.equal(r.rt.state.lifecycle, 'COMPLETE');
    assert.ok(r.rt.state.events.some(e => e.type === 'seance-banished'));
  });

  test(`H4-01 circle interruption returns to Stage 2 and requires a fresh attempt ${room.roomId}`, () => {
    const r = rig(room, 'H4-01.seance-banish');
    r.move('p0', 'spine'); r.move('p1', 'hall');
    H.action(r.rt, 'p0', 'h4-present-keepsake'); r.begin('p0', 'mirror-caller'); r.begin('p1', 'circle');
    H.action(r.rt, 'p0', 'h4-speak-true-name'); r.advance(1000);
    r.rt.release('p1', r.holds.p1); H.tick(r.rt, r.now);
    assert.equal(r.rt.state.objective.stage, 'stage-2');
    assert.equal(r.rt.state.objective.keepsakePresented, false);
    assert.ok(r.rt.state.events.some(e => e.type === 'seance-stage-reset'));
    H.action(r.rt, 'p0', 'h4-present-keepsake');
    assert.equal(r.rt.state.objective.stage, 'stage-3');
  });

  test(`H4-02 completes only the concurrent 3s cut and 5s light route ${room.roomId}`, () => {
    const r = rig(room, 'H4-02.noose-cut');
    r.move('p0', 'hall-fork'); r.move('p1', 'hall-fork');
    const light = r.begin('p0', 'noose-light');
    const cut = r.begin('p1', 'noose-cut');
    r.advance(2999);
    H.confirm(r.rt, 'p1', { ...r.rt.state.objective.holds.p1 });
    assert.equal(r.rt.state.objective.cutComplete, false);
    assert.equal(r.rt.state.lifecycle, 'RUNNING');
    r.advance(1);
    H.confirm(r.rt, 'p1', r.rt.state.objective.holds.p1);
    assert.equal(r.rt.state.objective.cutComplete, true);
    r.advance(2000);
    H.confirm(r.rt, 'p0', r.rt.state.objective.holds.p0);
    assert.equal(r.rt.state.lifecycle, 'COMPLETE');
    assert.ok(r.rt.state.events.some(e => e.type === 'hanged-ghost-banished'));
    assert.equal(light.seq > 0 && cut.seq > 0, true);
  });

  test(`H4-02 interruption, stale input and disconnect reset the active attempt ${room.roomId}`, () => {
    const r = rig(room, 'H4-02.noose-cut');
    for (const id of r.ids) r.move(id, 'hall-fork');
    const first = r.begin('p0', 'noose-light'); r.begin('p1', 'noose-cut');
    r.advance(1000);
    r.rt.release('p1', r.holds.p1); H.tick(r.rt, r.now);
    assert.equal(r.rt.state.objective.tier, 1);
    assert.equal(r.rt.state.objective.attemptActors, null);
    assert.throws(() => r.rt.begin('p0', 'noose-light', { ...first, seq: first.seq }), /Stale input/);
    r.begin('p0', 'noose-light'); r.begin('p1', 'noose-cut');
    r.rt.disconnect('p1'); H.tick(r.rt, r.now);
    assert.equal(r.rt.state.objective.tier, 2);
    assert.equal(r.rt.state.lifecycle, 'RUNNING');
    assert.equal(r.rt.state.objective.holds.p0, undefined);
  });
}

function resultForReplay(room) {
  const r = rig(room, 'H4-02.noose-cut');
  r.ids.forEach(id => r.move(id, 'hall-fork'));
  r.begin('p0', 'noose-light'); r.begin('p1', 'noose-cut'); r.advance(3000);
  H.confirm(r.rt, 'p1', r.rt.state.objective.holds.p1);
  r.advance(2000); H.confirm(r.rt, 'p0', r.rt.state.objective.holds.p0);
  return { lifecycle: r.rt.state.lifecycle, events: r.rt.state.events.map(({ at, type, actor, ...data }) => ({ at, type, actor, ...data })) };
}
test('H4-02 deterministic replay produces the same terminal events', () => {
  assert.deepEqual(resultForReplay(layouts[0]), resultForReplay(layouts[0]));
});

function seanceReplay(room) {
  const r = rig(room, 'H4-01.seance-banish');
  r.move('p0', 'spine'); r.move('p1', 'hall');
  H.action(r.rt, 'p0', 'h4-present-keepsake'); H.action(r.rt, 'p0', 'h4-speak-true-name');
  r.begin('p0', 'mirror-caller'); r.begin('p1', 'circle'); r.advance(5000);
  return { lifecycle: r.rt.state.lifecycle, events: r.rt.state.events.map(({ at, type, actor, ...data }) => ({ at, type, actor, ...data })) };
}
test('H4-01 deterministic replay produces the same terminal events', () => {
  assert.deepEqual(seanceReplay(layouts[0]), seanceReplay(layouts[0]));
});

function moultReplay(room) {
  const r = rig(room, 'H3-03.the-moult');
  r.move('p0', 'spine'); r.move('p1', 'spine');
  for (const action of ['h3-collect-evidence-1', 'h3-collect-evidence-2', 'h3-collect-evidence-3', 'h3-name-taken']) H.action(r.rt, 'p0', action);
  for (let i = 0; i < 3; i++) r.rt.applyCreatureDamage('p0', 'stimulus', { id: 'D209', damage: 20, attackKind: 'ranged' }, 'boss');
  H.action(r.rt, 'p0', 'h3-speak-true-name');
  return { lifecycle: r.rt.state.lifecycle, events: r.rt.state.events.map(({ at, type, actor, ...data }) => ({ at, type, actor, ...data })) };
}
test('H3-03 deterministic replay produces the same terminal events', () => {
  assert.deepEqual(moultReplay(layouts[0]), moultReplay(layouts[0]));
});
