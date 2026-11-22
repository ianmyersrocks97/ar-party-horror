'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const R = require('./tribute-rounds.cjs');

const players = n => Array.from({ length: n }, (_, i) => ({ id: `p${i + 1}`, health: 100 }));
function r1(n, layoutId = 'room-a') { return R.createRound(1, players(n), { seed: 7, now: 0, layoutId }); }
function r2(n, layoutId = 'room-a') { return R.createRound(2, players(n), { seed: 7, now: 0, layoutId }); }
const geometry = R.createLaneValidator(({ layoutId, laneRoles }) => laneRoles.length === 2 && (layoutId === 'room-a' ? laneRoles[0] === 'hall' : laneRoles[0] === 'foyer'));
const clearWave = R.createWaveReporter((evidence, s) => {
  const wave = s.waves[s.currentWaveIndex];
  return evidence?.allSourceEnemiesCleared === true && wave.creatureIds.every(id => s.creatures.find(c => c.id === id)?.status === 'DEAD');
});

test('R1 source counts, locked creature values, and 2-second last-moment stumble work', () => {
  const solo = r1(1), coop = r1(5);
  assert.equal(solo.count, 5); assert.equal(coop.count, 10);
  assert.ok(coop.creatures.every(c => c.health === 20 && c.damage === 10));
  assert.equal(coop.sourceStatus.enemyCount, 'DRAFT');
  assert.equal(coop.sourceStatus.smallCreatureHealth, 'LOCKED');

  const calf = solo.creatures[0];
  assert.throws(() => R.beginCalfCharge(solo, calf.id, { targetId: 'p1', laneRoles: ['hall', 'corner-a'], now: 0 }), /geometry-validated/);
  R.beginCalfCharge(solo, calf.id, { targetId: 'p1', laneRoles: ['hall', 'corner-a'], geometryValidator: geometry, now: 0 });
  R.resolveCalfSidestep(solo, calf.id, 'p1', 'LAST_MOMENT', 100);
  assert.equal(R.calfCanAttack(solo, calf.id, 2099), false);
  assert.equal(R.calfCanAttack(solo, calf.id, 2100), true);
  assert.equal(calf.status, 'READY');
});

test('R1 timing classifications avoid inventing a millisecond sidestep window', () => {
  const s = r1(1), calf = s.creatures[0];
  assert.equal(s.parameters.sidestepClassification.value, null);
  assert.equal(s.parameters.sidestepClassification.windowDurationMs, null);
  R.beginCalfCharge(s, calf.id, { targetId: 'p1', laneRoles: ['hall', 'spine'], geometryValidator: geometry, now: 1 });
  R.resolveCalfSidestep(s, calf.id, 'p1', 'TOO_EARLY', 2);
  assert.equal(calf.status, 'TURNED');
  assert.equal(s.players[0].health, 100);
  R.beginCalfCharge(s, calf.id, { targetId: 'p1', laneRoles: ['hall', 'spine'], geometryValidator: geometry, now: 3 });
  R.resolveCalfSidestep(s, calf.id, 'p1', 'TOO_LATE', 4);
  assert.equal(s.players[0].health, 90);
  assert.equal(calf.status, 'PASSED');
  assert.throws(() => R.resolveCalfSidestep(s, calf.id, 'p1', 'MIDDLE', 5), /classification is required/);
});

test('R1 creature damage changes health and terminal state', () => {
  const s = r1(2), calf = s.creatures[0];
  R.damageCreature(s, calf.id, 10, 5); assert.equal(calf.health, 10);
  R.damageCreature(s, calf.id, 10, 6); assert.equal(calf.status, 'DEAD');
  assert.throws(() => R.damageCreature(s, calf.id, 1, 7), /already dead/);
});

test('R2 counts and wave partition preserve 10-enemy waves for solo and multiplayer', () => {
  const solo = r2(1), five = r2(5), four = r2(4);
  assert.equal(solo.count, 15); assert.deepEqual(solo.waves.map(w => w.creatureIds.length), [10, 5]);
  assert.equal(five.count, 30); assert.deepEqual(five.waves.map(w => w.creatureIds.length), [10, 10, 10]);
  assert.equal(four.count, 24); assert.deepEqual(four.waves.map(w => w.creatureIds.length), [10, 10, 4]);
  assert.ok(five.creatures.every(c => c.health === 20 && c.damage === 10));
});

test('R2 has exactly one Minotaur pass per wave; 50/5s stun lasts 2s and has no fell state', () => {
  const s = r2(1), wave = s.waves[0];
  R.markMinotaurPass(s, wave.id, 10);
  assert.throws(() => R.markMinotaurPass(s, wave.id, 11), /already has/);
  R.recordR2MinotaurHit(s, 20, 100); R.recordR2MinotaurHit(s, 20, 200); R.recordR2MinotaurHit(s, 10, 300);
  assert.equal(R.minotaurCanCharge(s, 2299), false);
  assert.equal(R.minotaurCanCharge(s, 2300), true);
  assert.equal(s.minotaurHealth, undefined);
  assert.equal(s.fells, undefined);
  assert.equal(s.parameters.r2StunAccumulation.status, 'SPEC_BLOCKED_PROPOSED_RULE');
});

test('R2 wave advancement needs a handler predicate, each wave pass, and cleared source enemy instances', () => {
  const s = r2(1);
  assert.throws(() => R.advanceWave(s, {}, { allSourceEnemiesCleared: true }, 100), /registered wave-handler/);
  for (const wave of s.waves) {
    R.markMinotaurPass(s, wave.id, 100);
    for (const id of wave.creatureIds) R.damageCreature(s, id, 20, 101);
    const currentId = wave.id;
    R.advanceWave(s, clearWave, { allSourceEnemiesCleared: true }, 102);
    assert.equal(wave.status, 'COMPLETED');
    assert.ok(currentId);
  }
  assert.equal(s.status, 'WAVES_COMPLETE');
  assert.equal(s.parameters.waveClearPredicate.status, 'PENDING_DEPENDENCY');
});

test('R1 charge behavior is portable across named room layouts with external geometry validation', () => {
  function route(layoutId, roles) {
    const s = r1(1, layoutId), calf = s.creatures[0];
    R.beginCalfCharge(s, calf.id, { targetId: 'p1', laneRoles: roles, geometryValidator: geometry, now: 0 });
    R.resolveCalfSidestep(s, calf.id, 'p1', 'LAST_MOMENT', 5);
    return { status: calf.status, stunnedUntil: calf.stunnedUntil, effectActive: !R.calfCanAttack(s, calf.id, 1000) };
  }
  assert.deepEqual(route('room-a', ['hall', 'corner-a']), route('room-b', ['foyer', 'mirror']));
});

test('seeded round state replays deterministically', () => {
  const a = r2(5), b = r2(5);
  assert.equal(R.nextRandom(a), R.nextRandom(b));
  assert.equal(a.rngState, b.rngState);
  assert.deepEqual(a.waves, b.waves);
});
