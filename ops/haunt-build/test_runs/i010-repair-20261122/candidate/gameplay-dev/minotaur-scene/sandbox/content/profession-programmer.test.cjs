'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const Programmer = require('./profession-programmer.cjs');
const ExistingActions = require('./profession-actions.cjs');

const root = path.resolve(__dirname, '../../../..');
const sourcePath = 'gameplay-dev/full-roster-20261121/Item Buff Table and Profession Passives.md';
const masterHash = 'ad0e29d731ca8b7eadb8a050351fac6bfb5cf0ad81a107a8741e22d8085de779';
const rowHash = '6a023b6cf9e9c94e4f990b1409e8adb5530ff7245a72fb5b3b563fea6fddc58d';

test('P56 keeps exact source provenance, draft status, and the flashlight-blocked T3', () => {
  const master = fs.readFileSync(path.join(root, sourcePath));
  const row = master.toString('utf8').split(/\r?\n/)[830];
  assert.equal(crypto.createHash('sha256').update(master).digest('hex'), masterHash);
  assert.equal(crypto.createHash('sha256').update(row).digest('hex'), rowHash);
  assert.equal(Programmer.DATA.source.line, 831);
  assert.equal(Programmer.DATA.source.rowSha256, rowHash);
  assert.equal(Programmer.DATA.status, 'DRAFT');
  assert.deepEqual(Programmer.DATA.availableTiers, [1, 2]);
  assert.equal(Programmer.DATA.tiers[2].status, 'PENDING_DEPENDENCY');
  assert.equal(Programmer.DATA.tiers[2].available, false);
  assert.equal(Programmer.DATA.tiers[2].flashlightBatteryBonusSeconds, 10);
});

test('P56 T1/T2 reduce only DARKNESS Sanity drain with direct fractional multiplication', () => {
  const actor = tier => ({ id: 'p56', classId: 'profession-56', professionTier: tier });
  assert.equal(Programmer.modifySanityDamage({ actor: actor(1), amount: 20, cause: 'darkness' }), 18);
  assert.equal(Programmer.modifySanityDamage({ actor: actor(2), amount: 20, cause: 'darkness' }), 16);
  assert.equal(Programmer.modifySanityDamage({ actor: actor(1), amount: 17.5, cause: 'darkness' }), 15.75);
  assert.equal(Programmer.modifySanityDamage({ actor: actor(2), amount: 0, cause: 'darkness' }), 0);
  assert.equal(Programmer.modifySanityDamage({ actor: actor(1), kind: 'sanity', amount: 20, cause: 'darkness' }), 18);
});

test('other damage kinds, causes, and classes pass through unchanged', () => {
  const programmer = { id: 'p56', classId: 'profession-56', professionTier: 2 };
  for (const cause of ['dread', 'curse', 'monster', 'other', 'DARKNESS', undefined]) {
    assert.equal(Programmer.modifySanityDamage({ actor: programmer, kind: 'sanity', amount: 17.5, cause }), 17.5, cause);
  }
  assert.equal(Programmer.modifySanityDamage({ actor: programmer, kind: 'health', amount: 20, cause: 'darkness' }), 20);
  assert.equal(Programmer.modifySanityDamage({ actor: { classId: 'profession-2', professionTier: 1 }, amount: 20, cause: 'darkness' }), 20);
  assert.equal(Programmer.modifySanityDamage({ actor: { classId: 'profession-77', professionTier: 999 }, amount: 20, cause: 'darkness' }), 20);
});

test('unsupported P56 tiers and invalid damage inputs fail closed without mutating state', () => {
  const actor = { id: 'p56', classId: 'profession-56', professionTier: 3 };
  const before = structuredClone(actor);
  assert.throws(() => Programmer.modifySanityDamage({ actor, amount: 20, cause: 'darkness' }), /unsupported.*T3 remains pending/i);
  for (const tier of [0, 1.5, '1', null, undefined]) {
    assert.throws(() => Programmer.modifySanityDamage({ actor: { classId: 'profession-56', professionTier: tier }, amount: 20, cause: 'darkness' }), /unsupported/i);
  }
  for (const amount of [-1, NaN, Infinity, -Infinity, '20']) {
    assert.throws(() => Programmer.modifySanityDamage({ actor: { classId: 'profession-56', professionTier: 1 }, amount, cause: 'darkness' }), /finite nonnegative/i);
  }
  assert.throws(() => Programmer.modifySanityDamage({ actor, kind: 'food', amount: 20, cause: 'darkness' }), /kind must be/i);
  assert.throws(() => Programmer.modifySanityDamage({ amount: 20, cause: 'darkness' }), /actor profile/i);
  assert.deepEqual(actor, before);
});

test('P2 Night Owl multiplier policy stays unchanged', () => {
  assert.equal(ExistingActions.darknessSanityMultiplier('profession-2', 1, 'darkness'), 0.9);
  assert.equal(ExistingActions.darknessSanityMultiplier('profession-2', 2, 'darkness'), 0.8);
  assert.equal(ExistingActions.darknessSanityMultiplier('profession-2', 3, 'darkness'), 0.7);
  assert.equal(ExistingActions.darknessSanityMultiplier('profession-2', 2, 'dread'), 1);
});
