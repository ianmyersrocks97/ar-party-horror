'use strict';

// Test: B2-12 weapon gap items status
// Checks: folded is false; d287Live is false; d288Live is false; xzAssigned is false

const index = require('./index.js');
const assert = require('node:assert/strict');

// Test 1: folded is false
assert.strictEqual(index.folded, false, 'folded should be false; D294 is already folded, not being folded again');

// Test 2: d287Live is false
assert.strictEqual(index.d287Live, false, 'd287Live should be false; D287 Offering Plate is SUPERSEDED history');

// Test 3: d288Live is false
assert.strictEqual(index.d288Live, false, 'd288Live should be false; D288 Green Jell-O Mold is SUPERSEDED history');

// Test 4: xzAssigned is false
assert.strictEqual(index.xzAssigned, false, 'xzAssigned should be false; x/z values unset for D261–D294');

console.log('All B2-12 weapon gap item tests passed.');