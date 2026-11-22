'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { LESSONS, schedule, preHauntScream } = require('./index.js');

test('LESSONS deep-equals those 12 objects in that order each with only id and teaches', () => {
  assert.deepStrictEqual(LESSONS, [
    { id: 'T-01', teaches: 'look-at-anchor' },
    { id: 'T-02', teaches: 'check-vents' },
    { id: 'T-03', teaches: 'door-choke' },
    { id: 'T-04', teaches: 'noise-radii' },
    { id: 'T-05', teaches: 'freeze' },
    { id: 'T-06', teaches: 'walk-dont-run' },
    { id: 'T-07', teaches: 'fake-footsteps' },
    { id: 'T-08', teaches: 'card-opt-in' },
    { id: 'T-09', teaches: 'search-anchor' },
    { id: 'T-10', teaches: 'hide-corner' },
    { id: 'T-11', teaches: 'all-stop-tv' },
    { id: 'T-12', teaches: 'badge' }
  ]);
});

test('schedule gap 29 is illegal', () => {
  assert.strictEqual(schedule({ gapSeconds: 29, previousMaxVolume: false, thisMaxVolume: false }).legal, false);
});

test('schedule gap 30 is legal', () => {
  assert.strictEqual(schedule({ gapSeconds: 30, previousMaxVolume: false, thisMaxVolume: false }).legal, true);
});

test('schedule gap 46 is illegal', () => {
  assert.strictEqual(schedule({ gapSeconds: 46, previousMaxVolume: false, thisMaxVolume: false }).legal, false);
});

test('schedule with both max volumes is illegal', () => {
  assert.strictEqual(schedule({ gapSeconds: 30, previousMaxVolume: true, thisMaxVolume: true }).legal, false);
});

test('preHauntScream should not attract', () => {
  assert.strictEqual(preHauntScream().attracts, false);
})
