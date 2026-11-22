const { test } = require('node:test');
const assert = require('node:assert/strict');
const { POOL, useCount, isMonsterAllowed } = require('./index.js');

const poolNames = Object.keys(POOL);

test('12 pool names exist', () => {
  assert.deepStrictEqual(poolNames.length, 12);
});

test('pool names in correct order', () => {
  assert.deepStrictEqual(poolNames, [
    'Aztec', 'Mayan', 'Chinese', 'Greek', 'Roman', 'Egyptian',
    'Babylonian/Anunnaki', 'Native American', 'Thai', 'Japanese', 'Norse', 'Old Demons',
  ]);
});

test('all status are LOCKED', () => {
  poolNames.forEach(name => {
    assert.strictEqual(POOL[name].status, 'LOCKED');
  });
});

test('all usableBy are anyone', () => {
  poolNames.forEach(name => {
    assert.strictEqual(POOL[name].usableBy, 'anyone');
  });
});

test('useCount legal for 1, 2, 3', () => {
  assert.strictEqual(useCount(1), true);
  assert.strictEqual(useCount(2), true);
  assert.strictEqual(useCount(3), true);
});

test('useCount illegal for 0 and 4', () => {
  assert.strictEqual(useCount(0), false);
  assert.strictEqual(useCount(4), false);
});

test('isMonsterAllowed Catholic is false', () => {
  assert.strictEqual(isMonsterAllowed('Catholic'), false);
});

test('isMonsterAllowed Greek is true', () => {
  assert.strictEqual(isMonsterAllowed('Greek'), true);
});

test('isMonsterAllowed other living faiths are false', () => {
  assert.strictEqual(isMonsterAllowed('Christian'), false);
  assert.strictEqual(isMonsterAllowed('Islam'), false);
  assert.strictEqual(isMonsterAllowed('Judaism'), false);
});