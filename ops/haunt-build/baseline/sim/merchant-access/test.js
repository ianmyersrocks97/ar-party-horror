'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { access, HACK_TIME_S, PRICES } = require('./index.js');

test('baal-lance during round is full price', () => {
  const r = access({ belief: 'baal-lance', seconds: 10, duringRound: true });
  assert.strictEqual(r.allowed, true);
  assert.strictEqual(r.price, 'full');
  assert.strictEqual(r.discount, 0);
});

test('hacker at 10 seconds discounts 0.10 and cannot move', () => {
  const r = access({ belief: 'hacker', seconds: 10, duringRound: true });
  assert.strictEqual(r.allowed, true);
  assert.strictEqual(r.discount, 0.10);
  assert.strictEqual(r.canMove, false);
  assert.strictEqual(r.canHide, false);
  assert.strictEqual(r.canDefend, false);
});

test('hacker at 40 seconds discounts 0.30', () => {
  const r = access({ belief: 'hacker', seconds: 40, duringRound: true });
  assert.strictEqual(r.discount, 0.30);
});

test('computer-scientist at 10 seconds during a round has allowed true, discount 0.10, and canMove false', () => {
  const r = access({ belief: 'computer-scientist', seconds: 10, duringRound: true });
  assert.strictEqual(r.allowed, true);
  assert.strictEqual(r.discount, 0.10);
  assert.strictEqual(r.canMove, false);
});

test('other during round is refused', () => {
  const r = access({ belief: 'other', seconds: 10, duringRound: true });
  assert.strictEqual(r.allowed, false);
});

test('between rounds other is allowed', () => {
  const r = access({ belief: 'other', seconds: 40, duringRound: false });
  assert.strictEqual(r.allowed, true);
  assert.strictEqual(r.discount, 0);
});

test('between rounds hacker is allowed with discount 0', () => {
  const r = access({ belief: 'hacker', seconds: 1, duringRound: false });
  assert.strictEqual(r.allowed, true);
  assert.strictEqual(r.discount, 0);
});

test('price status LOCKED and typeof price is not number', () => {
  const r1 = access({ belief: 'baal-lance', seconds: 10, duringRound: true });
  assert.strictEqual(r1.priceStatus, 'LOCKED');
  assert.strictEqual(typeof r1.price, 'string');

  const r2 = access({ belief: 'hacker', seconds: 10, duringRound: true });
  assert.strictEqual(r2.priceStatus, 'LOCKED');
  assert.strictEqual(typeof r2.price, 'undefined');

  const r3 = access({ belief: 'other', seconds: 10, duringRound: true });
  assert.strictEqual(r3.priceStatus, 'LOCKED');
  assert.strictEqual(typeof r3.price, 'undefined');

  const r4 = access({ belief: 'other', seconds: 40, duringRound: false });
  assert.strictEqual(r4.priceStatus, 'LOCKED');
  assert.strictEqual(typeof r4.price, 'undefined');
});

test('off-class cut is OPEN', () => {
  const r = access({ belief: 'hacker', seconds: 10, duringRound: true });
  assert.deepStrictEqual(r.offClassCut, { status: 'OPEN' });
});

test('HACK_TIME_S deeply equals { status: OPEN }', () => {
  assert.deepStrictEqual(HACK_TIME_S, { status: 'OPEN' });
});

test('between rounds an unlisted belief is allowed', () => {
  const r = access({ belief: 'unlisted', seconds: 1, duringRound: false });
  assert.strictEqual(r.allowed, true);
  assert.strictEqual(r.discount, 0);
});

test('shelf prices are correct', () => {
  assert.strictEqual(PRICES.necklace, 50);
  assert.strictEqual(PRICES.blessingWater, 30);
  assert.strictEqual(PRICES.sound, 40);
  assert.strictEqual(PRICES.weapon, 60);
  assert.strictEqual(PRICES.healing, 20);
});
