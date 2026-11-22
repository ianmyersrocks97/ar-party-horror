'use strict';

const {
  USE_LEVELS,
  AFFINITY,
  KAREN,
  isMovementSpeedBuff,
  getLockLevel,
  checkKarenFeature,
  getReviveChannelDuration,
} = require('./index');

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

// --- USE_LEVELS ---
console.log('--- USE_LEVELS ---');
assert(USE_LEVELS.L0 === 3, 'L0 should be 3');
assert(USE_LEVELS.L1 === 4, 'L1 should be 4');
assert(USE_LEVELS.L2 === 5, 'L2 should be 5');
assert(USE_LEVELS.L3 === 6, 'L3 should be 6');

// --- AFFINITY ---
console.log('--- AFFINITY ---');
assert(AFFINITY.L0.percent === 0 && AFFINITY.L0.status === 'OPEN', 'L0 stays OPEN at 0');
assert(AFFINITY.L1.percent === 10, 'L1 affinity should be +10 percent');
assert(AFFINITY.L1.status === 'LOCKED', 'L1 should be LOCKED');
assert(AFFINITY.L2.percent === 20, 'L2 affinity should be +20 percent');
assert(AFFINITY.L2.status === 'LOCKED', 'L2 should be LOCKED');
assert(AFFINITY.L3.percent === 30, 'L3 affinity should be +30 percent');
assert(AFFINITY.L3.status === 'LOCKED', 'L3 should be LOCKED');

// --- isMovementSpeedBuff ---
console.log('--- isMovementSpeedBuff ---');
assert(isMovementSpeedBuff({ type: 'speed' }) === true, 'speed buff should be rejected');
assert(isMovementSpeedBuff({ type: 'haste' }) === true, 'haste buff should be rejected');
assert(isMovementSpeedBuff({ type: 'quickness' }) === true, 'quickness buff should be rejected');
assert(isMovementSpeedBuff({ type: 'swiftness' }) === true, 'swiftness buff should be rejected');
assert(isMovementSpeedBuff({ type: 'defense' }) === false, 'defense buff should not be rejected');
assert(isMovementSpeedBuff({ type: 'health' }) === false, 'health buff should not be rejected');
assert(isMovementSpeedBuff({}) === false, 'empty buff should not be rejected');
assert(isMovementSpeedBuff(null) === false, 'null buff should not be rejected');
assert(isMovementSpeedBuff({ type: 'attack' }) === false, 'attack buff should not be rejected');

// --- getLockLevel ---
console.log('--- getLockLevel ---');
assert(getLockLevel('L1').level === 4 && getLockLevel('L1').status === 'LOCKED', 'L1 should be level 4, LOCKED');
assert(getLockLevel('L2').level === 5 && getLockLevel('L2').status === 'LOCKED', 'L2 should be level 5, LOCKED');
assert(getLockLevel('L3').level === 6 && getLockLevel('L3').status === 'LOCKED', 'L3 should be level 6, LOCKED');
assert(getLockLevel('L0').level === 3 && getLockLevel('L0').status === 'OPEN', 'L0 should be level 3, OPEN');

// --- checkKarenFeature ---
console.log('--- checkKarenFeature ---');
const purse = checkKarenFeature('purse');
assert(purse.inventorySlots === 2, 'purse starting inventory slots should be 2');
assert(purse.upgradeTo === 4, 'purse upgraded inventory slots should be 4');

const hoarder = checkKarenFeature('hoarder');
assert(hoarder.cannotDrop === true, 'hoarder should not be able to drop picked up item');

// --- getReviveChannelDuration ---
console.log('--- getReviveChannelDuration ---');
assert(getReviveChannelDuration() === 3, 'revive channel duration should be 3 seconds');

console.log(`\nResults: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);