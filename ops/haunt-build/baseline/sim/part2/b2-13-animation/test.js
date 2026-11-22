'use strict';

const assert = require('node:assert/strict');
const index = require('./index');

assert.strictEqual(index.animatedHands, false, 'animatedHands must be false');
assert.strictEqual(index.poseRows.length, 0, 'poseRows length must be 0');
assert.strictEqual(index.d13ReturnSec, 10, 'd13ReturnSec must be 10');