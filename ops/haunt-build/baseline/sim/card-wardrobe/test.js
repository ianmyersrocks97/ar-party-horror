const { test, describe } = require('node:test');
const { strict: assert } = require('assert');
const {
  playOrientation,
  cardOrientation,
  playStatus,
  cardStatus,
  beliefSlot,
  headwear,
  sikh,
  maga,
  professionHat,
  beliefHat,
  headShapeCount,
} = require('./index.js');

describe('card-wardrobe', () => {
  test('play orientation is portrait', () => {
    assert.strictEqual(playOrientation, 'portrait');
  });

  test('card orientation is landscape', () => {
    assert.strictEqual(cardOrientation, 'landscape');
  });

  test('play status is LOCKED', () => {
    assert.strictEqual(playStatus, 'LOCKED');
  });

  test('card status is LOCKED', () => {
    assert.strictEqual(cardStatus, 'LOCKED');
  });

  test('belief slot is shirt', () => {
    assert.strictEqual(beliefSlot, 'shirt');
  });

  test('headwear is false', () => {
    assert.strictEqual(headwear, false);
  });

  test('Sikh without turban', () => {
    assert.strictEqual(sikh.garment, 'kurta');
    assert.strictEqual(sikh.turban, false);
  });

  test('MAGA without red cap', () => {
    assert.strictEqual(maga.garment, 'patriotic-shirt');
    assert.strictEqual(maga.redCap, false);
  });

  test('profession hat allowed', () => {
    assert.strictEqual(professionHat.allowed, true);
  });

  test('belief hat not allowed', () => {
    assert.strictEqual(beliefHat.allowed, false);
  });

  test('head shape count OPEN and no number', () => {
    assert.strictEqual(headShapeCount.status, 'OPEN');
    assert.strictEqual(Object.hasOwn(headShapeCount, 'number'), false);
  });
});