const test = require('node:test');
const assert = require('node:assert/strict');
const { LANES, SAFETY, KID } = require('./index.js');

test('LANES has length 12 and correct ids', () => {
  assert.strictEqual(LANES.length, 12);
  assert.deepStrictEqual(LANES.map(l => l.id), ['grain', 'fog', 'light', 'footsteps', 'whispers', 'rumble', 'silence', 'mirrors', 'house', 'haptics', 'tv', 'front-camera']);
});

test('only tv is genre-dependent', () => {
  LANES.forEach((lane) => {
    if (lane.id === 'tv') {
      assert.strictEqual(lane.genreIndependent, false);
    } else {
      assert.strictEqual(lane.genreIndependent, true);
    }
  });
});

test('all five safety flags are false', () => {
  assert.strictEqual(SAFETY.realFog, false);
  assert.strictEqual(SAFETY.infrasound, false);
  assert.strictEqual(SAFETY.rapidStrobe, false);
  assert.strictEqual(SAFETY.liveGps, false);
  assert.strictEqual(SAFETY.secretRecording, false);
});

test('kid scream punishment is false', () => {
  assert.strictEqual(KID.screamPunishment, false);
});

test('KID grain is light', () => {
  assert.strictEqual(KID.grain, 'light');
});

test('KID dimming is slow-soft', () => {
  assert.strictEqual(KID.dimming, 'slow-soft');
});

test('KID haptics is gentle', () => {
  assert.strictEqual(KID.haptics, 'gentle');
});

test('KID nameCalling is false', () => {
  assert.strictEqual(KID.nameCalling, false);
});
