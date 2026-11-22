const { test } = require('node:test');
const assert = require('node:assert/strict');
const { noteStun, canKill, STATES, TIMERS } = require('./index.js');

test('six states exist', () => {
  assert.deepStrictEqual(STATES, ['patrol', 'investigate', 'chase', 'search', 'lose', 'ambush']);
});

test('timer numbers', () => {
  assert.deepStrictEqual(TIMERS, { investigateMin: 3, investigateMax: 5, loseTimer: 5, searchNodes: 2, searchSeconds: 15, status: 'DRAFT' });
});

test('events stun inside five seconds', () => {
  assert.deepStrictEqual(noteStun([{ t: 0, amount: 30 }, { t: 4, amount: 20 }]), { stunSeconds: 2, status: 'DRAFT' });
});

test('events outside five seconds do not stun', () => {
  assert.deepStrictEqual(noteStun([{ t: 0, amount: 30 }, { t: 6, amount: 20 }]), { stunSeconds: 0 });
});

test('49 in one instant does not stun', () => {
  assert.deepStrictEqual(noteStun([{ t: 0, amount: 49 }]), { stunSeconds: 0 });
});

test('canKill true', () => {
  assert.strictEqual(canKill({ winSaysKillable: true }), true);
});

test('canKill false', () => {
  assert.strictEqual(canKill({ winSaysKillable: false }), false);
});
