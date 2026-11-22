'use strict';

const { test } = require('node:test');
const assert = require('node:assert');
const { catchphrase, rejected, soundStunSeconds, APPROVED } = require('./index');

test('Q26 has text, action, and status', () => {
  const result = catchphrase('Q26');
  assert.strictEqual(result.text, 'Go to your room!');
  assert.strictEqual(result.action, 'SEND');
  assert.strictEqual(result.status, 'LOCKED');
});

test('rejected line', () => {
  assert.strictEqual(rejected('Because I said so'), true);
  assert.strictEqual(rejected('Different string'), false);
});

test('soundStunSeconds has value and status', () => {
  assert.strictEqual(soundStunSeconds.value, 3);
  assert.strictEqual(soundStunSeconds.status, 'LOCKED');
});

test('APPROVED has three approved names', () => {
  assert.strictEqual(APPROVED.length, 3);
  assert.strictEqual(APPROVED[0].name, 'Hindu Aegis');
  assert.strictEqual(APPROVED[0].status, 'APPROVED');
  assert.strictEqual(APPROVED[1].name, 'Witch Doctor Mend');
  assert.strictEqual(APPROVED[1].status, 'APPROVED');
  assert.strictEqual(APPROVED[2].name, 'Jewish Unmask');
  assert.strictEqual(APPROVED[2].status, 'APPROVED');
});

test('Q21 has status OPEN and no text', () => {
  const result = catchphrase('Q21');
  assert.strictEqual(result.status, 'OPEN');
  assert(!result.text);
});