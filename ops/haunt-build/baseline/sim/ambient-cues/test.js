const test = require('node:test');
const assert = require('node:assert/strict');
const { cueAllowed, skinChangeAllowed, mechanicChangeAllowed, allStopStillWorks } = require('./index.js');

test('cueAllowed returns false for "run to the door"', () => {
  assert.strictEqual(cueAllowed('run to the door'), false);
});

test('cueAllowed returns false for "use the stairs"', () => {
  assert.strictEqual(cueAllowed('use the stairs'), false);
});

test('cueAllowed returns true for "a door creaks"', () => {
  assert.strictEqual(cueAllowed('a door creaks'), true);
});

test('cueAllowed returns false when text contains "run"', () => {
  assert.strictEqual(cueAllowed('something run related'), false);
});

test('cueAllowed returns false when text contains "stairs"', () => {
  assert.strictEqual(cueAllowed('use the stairs'), false);
});

test('cueAllowed returns false when text contains "no-go"', () => {
  assert.strictEqual(cueAllowed('no-go zone'), false);
});

test('cueAllowed returns false when text contains "outside"', () => {
  assert.strictEqual(cueAllowed('outside the house'), false);
});

test('cueAllowed returns false when text contains "leave the house"', () => {
  assert.strictEqual(cueAllowed('leave the house'), false);
});

test('skinChangeAllowed is true', () => {
  assert.strictEqual(skinChangeAllowed, true);
});

test('mechanicChangeAllowed is false', () => {
  assert.strictEqual(mechanicChangeAllowed, false);
});

test('allStopStillWorks is true', () => {
  assert.strictEqual(allStopStillWorks, true);
});