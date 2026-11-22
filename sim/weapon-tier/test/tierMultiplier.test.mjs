import { tierMultiplier } from '../tierMultiplier.js';
import { strict as assert } from 'node:assert';
import { test } from 'node:test';

test('L2 Mythology base 20 * 1.3 = 26', () => {
  const result = 20 * tierMultiplier(2, false);
  assert.strictEqual(result, 26);
});

test('L3 Belief base 10 with religious match * 1.8 = 18', () => {
  const result = 10 * tierMultiplier(3, true);
  assert.strictEqual(result, 18);
});

test('L3 Belief base 10 without religious match * 1.5 = 15', () => {
  const result = 10 * tierMultiplier(3, false);
  assert.strictEqual(result, 15);
});

test('L1 Basic base 20 * 1 = 20', () => {
  const result = 20 * tierMultiplier(1, false);
  assert.strictEqual(result, 20);
});