'use strict';

const assert = require('node:assert/strict');
const mod = require('./index');

assert.strictEqual(mod.unDropDecision, null, 'unDropDecision should be null');
assert.strictEqual(mod.xenuIsMonster, null, 'xenuIsMonster should be null');
assert.strictEqual(mod.linkRowCount, 0, 'linkRowCount should be 0');
assert.strictEqual(mod.statedCount, '49+1', 'statedCount should be "49+1"');

assert.ok(mod.bridgeRule, 'bridgeRule should exist');
assert.strictEqual(mod.bridgeRule.name, 'Anunnaki Bridge', 'bridgeRule name should be Anunnaki Bridge');

assert.ok(mod.countReconciliation, 'countReconciliation should exist');
assert.strictEqual(mod.countReconciliation.total, '49+1', 'countReconciliation total should be 49+1');

assert.ok(Array.isArray(mod.missingInputs), 'missingInputs should be an array');
assert.ok(mod.missingInputs.includes('gap-lane-06'), 'missingInputs should include gap-lane-06');
assert.ok(mod.missingInputs.includes('space-axis-links'), 'missingInputs should include space-axis-links');

console.log('All tests passed!');