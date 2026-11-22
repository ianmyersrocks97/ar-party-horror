import { progress, lockedDuration } from './index.js';

import assert from 'node:assert/strict';

const { test, describe } = await import('node:test');

describe('channel-progress', () => {
  describe('progress()', () => {
    test('returns empty cues when cancelled', () => {
      const result = progress({ name: 'test', elapsedMs: 500, durationMs: 1000, tier: 'standard', cancelled: true });
      assert.deepStrictEqual(result, { cues: [], quickDraw: false, screenTapFallback: false });
    });

    test('returns empty cues when durationMs <= 0', () => {
      const result = progress({ name: 'test', elapsedMs: 500, durationMs: 0, tier: 'standard', cancelled: false });
      assert.deepStrictEqual(result, { cues: [], quickDraw: false, screenTapFallback: false });
    });

    test('returns empty cues when elapsed before 50%', () => {
      const result = progress({ name: 'test', elapsedMs: 100, durationMs: 500, tier: 'standard', cancelled: false });
      assert.strictEqual(result.cues.length, 0);
    });

    test('returns one cue at 50% when elapsed at or past 50% and before 100%', () => {
      const result = progress({ name: 'test', elapsedMs: 500, durationMs: 1000, tier: 'standard', cancelled: false });
      assert.strictEqual(result.cues.length, 1);
      assert.strictEqual(result.cues[0].at, 0.5);
      assert.strictEqual(result.cues[0].haptic, true);
      assert.strictEqual(result.cues[0].sound, true);
      assert.strictEqual(result.cues[0].light, true);
    });

    test('returns two cues when elapsed is exactly the duration', () => {
      const result = progress({ name: 'revive', elapsedMs: 3000, durationMs: 3000, tier: 'adult', cancelled: false });
      assert.deepStrictEqual(result.cues.map((cue) => cue.at), [0.5, 1]);
    });

    test('returns two cues at 50% and 100% when elapsed at or past 100%', () => {
      const result = progress({ name: 'test', elapsedMs: 1500, durationMs: 1000, tier: 'standard', cancelled: false });
      assert.strictEqual(result.cues.length, 2);
      assert.strictEqual(result.cues[0].at, 0.5);
      assert.strictEqual(result.cues[0].haptic, true);
      assert.strictEqual(result.cues[0].sound, true);
      assert.strictEqual(result.cues[0].light, true);
      assert.strictEqual(result.cues[1].at, 1);
      assert.strictEqual(result.cues[1].haptic, true);
      assert.strictEqual(result.cues[1].sound, true);
      assert.strictEqual(result.cues[1].light, true);
    });

    test('quickDraw is always false', () => {
      const result = progress({ name: 'test', elapsedMs: 800, durationMs: 1000, tier: 'standard', cancelled: false });
      assert.strictEqual(result.quickDraw, false);
    });

    test('screenTapFallback is always false', () => {
      const result = progress({ name: 'test', elapsedMs: 800, durationMs: 1000, tier: 'standard', cancelled: false });
      assert.strictEqual(result.screenTapFallback, false);
    });

    test('tier kid returns hapticStrength gentle', () => {
      const result = progress({ name: 'test', elapsedMs: 800, durationMs: 1000, tier: 'kid', cancelled: false });
      assert.strictEqual(result.hapticStrength, 'gentle');
    });

    test('other tier returns hapticStrength standard', () => {
      const result = progress({ name: 'test', elapsedMs: 800, durationMs: 1000, tier: 'adult', cancelled: false });
      assert.strictEqual(result.hapticStrength, 'standard');
    });

    test('kid tier still has sound and light true on each cue', () => {
      const result = progress({ name: 'test', elapsedMs: 1500, durationMs: 1000, tier: 'kid', cancelled: false });
      assert.strictEqual(result.cues.length, 2);
      for (const cue of result.cues) {
        assert.strictEqual(cue.sound, true);
        assert.strictEqual(cue.light, true);
      }
    });
  });

  describe('lockedDuration()', () => {
    test('revive returns LOCKED', () => {
      const result = lockedDuration('revive');
      assert.strictEqual(result.ms, 3000);
      assert.strictEqual(result.status, 'LOCKED');
    });

    test('bagOpen returns LOCKED', () => {
      const result = lockedDuration('bagOpen');
      assert.strictEqual(result.ms, 3000);
      assert.strictEqual(result.status, 'LOCKED');
    });

    test('other name returns DRAFT without seconds', () => {
      const result = lockedDuration('someOtherName');
      assert.strictEqual(result.status, 'DRAFT');
      // Must not include a number of seconds
      assert.strictEqual(Object.keys(result).length, 1); // only 'status'
    });
  });
});