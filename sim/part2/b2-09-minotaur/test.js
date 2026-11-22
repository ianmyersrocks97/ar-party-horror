'use strict';

const haunt = require('./index.js');
const assert = require('node:assert/strict');

// Test 1: fellWindowDecision is null
assert.strictEqual(haunt.status.fellingWindowDecision, null, 'fellWindowDecision should be null');

// Test 2: licensedNamesAbsent
// No licensed name as a mechanic name
const mechanicKeys = Object.keys(haunt.mechanics);
const hasLicensedName = mechanicKeys.some(key =>
  key.toLowerCase().includes('licensed') ||
  key.toLowerCase().includes('brand') ||
  key.toLowerCase().includes('copyright')
);
assert.strictEqual(hasLicensedName, false, 'No licensed names in mechanic keys');

// Test 3: win is delivery, not 'kill the boss'
assert.strictEqual(haunt.win.type, 'delivery', 'win type should be delivery');
assert.notStrictEqual(haunt.win.type, 'kill the boss', 'win type should not be "kill the boss"');

console.log('All required tests passed!');