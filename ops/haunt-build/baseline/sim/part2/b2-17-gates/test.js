// Tests for B2-17 gate pack — Build Gates + C2
// Use: node --test test.js from D:\AR-Party-Horror\sim\part2\b2-17-gates

'use strict';

const assert = require('node:assert/strict');
const pack = require('./index.js');

assert.strictEqual(pack.baselineCommit, '4e9c21f', 'baselineCommit must be 4e9c21f');
assert.strictEqual(pack.selectedC2, null, 'selectedC2 must be null');
assert.strictEqual(pack.livePassClaimed, false, 'livePassClaimed must be false');
assert.strictEqual(pack.packetEdited, false, 'packetEdited must be false');

// Additional per-case assertions from G6/G7
const cases = pack.C2_CASES;
assert.strictEqual(cases.length, 3, 'Must have exactly 3 C2 cases');

assert.strictEqual(cases[0].id, 'a', 'First case id must be a');
assert.strictEqual(cases[0].selected, null, 'First case selected must be null');

assert.strictEqual(cases[1].id, 'b', 'Second case id must be b');
assert.strictEqual(cases[1].selected, null, 'Second case selected must be null');

assert.strictEqual(cases[2].id, 'c', 'Third case id must be c');
assert.strictEqual(cases[2].selected, null, 'Third case selected must be null');

// G7: Case c contains no digit
const caseCText = cases[2].text;
for (let i = 0; i < caseCText.length; i += 1) {
  const code = caseCText.charCodeAt(i);
  assert.ok(
    code < 0x30 || code > 0x39,
    `Case c text must not contain digit at index ${i}: char="${caseCText[i]}" code=${code}`
  );
}