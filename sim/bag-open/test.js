'use strict';

const { tryOpenBag, CHANNEL_DURATION } = require('./index');

let passed = 0;
let failed = 0;

function assert(condition, message) {
  if (condition) {
    passed++;
    console.log(`  PASS: ${message}`);
  } else {
    failed++;
    console.log(`  FAIL: ${message}`);
  }
}

// --- CHANNEL_DURATION ---
console.log('--- CHANNEL_DURATION ---');
assert(CHANNEL_DURATION === 3000, 'channel duration should be 3000 ms');

// --- tryOpenBag ---
console.log('--- tryOpenBag ---');

// Neither gesture alone should never open the bag
console.log('--- Neither gesture alone ---');
const result1 = tryOpenBag({ isPhoneLandscape: true, isHandleDraggedUp: false, elapsedMs: 3000, didHit: false, didAllStop: false });
assert(result1.canOpen === false, 'phone landscape alone should not open bag');
const result2 = tryOpenBag({ isPhoneLandscape: false, isHandleDraggedUp: true, elapsedMs: 3000, didHit: false, didAllStop: false });
assert(result2.canOpen === false, 'handle dragged up alone should not open bag');

// Both gestures together for full duration should open the bag
console.log('--- Both gestures full duration ---');
const result3 = tryOpenBag({ isPhoneLandscape: true, isHandleDraggedUp: true, elapsedMs: 3000, didHit: false, didAllStop: false });
assert(result3.canOpen === true, 'both gestures 3000ms should open bag');
assert(result3.cancelled === false, 'both gestures 3000ms should not be cancelled');
assert(result3.progress === 100, 'both gestures 3000ms progress should be 100%');

// Both gestures but hit cancels instantly
console.log('--- Hit cancels ---');
const result4 = tryOpenBag({ isPhoneLandscape: true, isHandleDraggedUp: true, elapsedMs: 100, didHit: true, didAllStop: false });
assert(result4.cancelled === true, 'hit should cancel instantly');
assert(result4.canOpen === false, 'hit should not open bag');
assert(result4.progress === 0, 'hit progress should be 0%');

// Both gestures but ALL-STOP cancels instantly
console.log('--- ALL-STOP cancels ---');
const result5 = tryOpenBag({ isPhoneLandscape: true, isHandleDraggedUp: true, elapsedMs: 100, didHit: false, didAllStop: true });
assert(result5.cancelled === true, 'ALL-STOP should cancel instantly');
assert(result5.canOpen === false, 'ALL-STOP should not open bag');
assert(result5.progress === 0, 'ALL-STOP progress should be 0%');

// Rotating back to portrait (or releasing handle) before 3000 ms cancels with no cost and no effect.
// Test by calling tryOpenBag with one gesture stopped.
console.log('--- Portrait rotation / handle release cancels ---');
const result6 = tryOpenBag({ isPhoneLandscape: false, isHandleDraggedUp: true, elapsedMs: 500, didHit: false, didAllStop: false });
assert(result6.cancelled === true, 'rotating to portrait before 3000ms should cancel');
assert(result6.canOpen === false, 'rotating to portrait before 3000ms should not open bag');
assert(result6.progress === 0, 'rotating to portrait before 3000ms progress should be 0%');

const result7 = tryOpenBag({ isPhoneLandscape: true, isHandleDraggedUp: false, elapsedMs: 500, didHit: false, didAllStop: false });
assert(result7.cancelled === true, 'releasing handle before 3000ms should cancel');
assert(result7.canOpen === false, 'releasing handle before 3000ms should not open bag');
assert(result7.progress === 0, 'releasing handle before 3000ms progress should be 0%');

// Both gestures active but not yet 3000ms should not be cancelled, just progressing
console.log('--- Progress during channel ---');
const result8 = tryOpenBag({ isPhoneLandscape: true, isHandleDraggedUp: true, elapsedMs: 1500, didHit: false, didAllStop: false });
assert(result8.cancelled === false, '1500ms both active should not be cancelled');
assert(result8.progress === 50, '1500ms both active progress should be 50%');

const result9 = tryOpenBag({ isPhoneLandscape: true, isHandleDraggedUp: true, elapsedMs: 300, didHit: false, didAllStop: false });
assert(result9.cancelled === false, '300ms both active should not be cancelled');
assert(result9.progress === 10, '300ms both active progress should be 10%');

// Both gestures together for less than 3000ms should not open, but show progress
console.log('--- Both gestures incomplete duration ---');
const result10 = tryOpenBag({ isPhoneLandscape: true, isHandleDraggedUp: true, elapsedMs: 2000, didHit: false, didAllStop: false });
assert(result10.canOpen === false, '2000ms both active should not open bag yet');
assert(result10.progress === (2000 / 3000) * 100, '2000ms progress should be ~66.7%');
assert(result10.cancelled === false, '2000ms both active should not be cancelled');

console.log(`\nResults: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);