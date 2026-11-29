'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const path = require('node:path');
const base = path.resolve(__dirname, '../../../../gameplay-dev/minotaur-scene/sandbox/content');
const { ContentRuntime } = require(path.join(base, 'runtime.cjs'));
const Storage = require(path.join(base, 'storage.cjs'));
const { layouts } = require(path.join(base, '../contract.cjs'));

for (const room of layouts) test(`private status provenance and shared target markers: ${room.roomId}`, () => {
  const rt = new ContentRuntime({ room, layout: Storage.fixture(room), now: () => 1000, id: () => 'privacy-markers' });
  for (const actor of ['a', 'b', 'c']) rt.join(actor);
  rt.choose('a', 'profession-26'); rt.start('a');
  for (const type of ['fear', 'curse', 'panic']) rt.command({
    actor: 'a', commandId: `status-${type}`, generation: rt.state.generation, type: 'world',
    payload: { action: 'apply-status', data: { subjectType: 'player', subjectId: 'b', type, durationMs: 10000 } }
  });
  const original = JSON.stringify(rt.state.worldEffects.statuses);
  const own = rt.snapshot('b').worldEffects.statuses;
  assert.deepEqual(own, JSON.parse(original));
  for (const viewer of [null, 'a', 'c']) {
    const state = rt.snapshot(viewer), projected = state.worldEffects.statuses;
    assert.deepEqual(projected, ['curse', 'panic'].map(type => ({ subjectType: 'player', subjectId: 'b', type })));
    assert.equal(state.events.some(e => e.subjectId === 'b' && e.action === 'apply-status'), false);
  }
  assert.equal(JSON.stringify(rt.state.worldEffects.statuses), original);
});
