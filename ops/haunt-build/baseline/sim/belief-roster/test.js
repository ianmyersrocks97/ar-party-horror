const { test, describe } = require('node:test');
const assert = require('assert/strict');
const { BELIEFS, levelOrder } = require('./index.js');

describe('belief-roster', () => {
  test('length', () => {
    assert.strictEqual(BELIEFS.length, 20);
  });

  test('first name', () => {
    assert.strictEqual(BELIEFS[0], 'Catholic');
  });

  test('last name', () => {
    assert.strictEqual(BELIEFS[19], 'Gymbro');
  });

  test('Catholic order', () => {
    const result = levelOrder('Catholic');
    assert.strictEqual(result.status, 'LOCKED');
    assert.deepStrictEqual(result.levels, ['Altar Boy', 'Priest', 'Bishop']);
  });

  test('belief 22 is OPEN', () => {
    const result = levelOrder(22);
    assert.strictEqual(result.status, 'OPEN');
  });

  test('belief 22 string is OPEN', () => {
    const result = levelOrder('22');
    assert.strictEqual(result.status, 'OPEN');
  });

  test('belief 21 is LOCKED', () => {
    const result = levelOrder(21);
    assert.strictEqual(result.status, 'LOCKED');
    assert.deepStrictEqual(result.levels, ['Corner Kid', 'Big Homie', 'OG']);
  });

  test('belief 21 string is LOCKED', () => {
    const result = levelOrder('21');
    assert.strictEqual(result.status, 'LOCKED');
    assert.deepStrictEqual(result.levels, ['Corner Kid', 'Big Homie', 'OG']);
  });

  test('belief 23 is LOCKED', () => {
    const result = levelOrder(23);
    assert.strictEqual(result.status, 'LOCKED');
    assert.deepStrictEqual(result.levels, ['Plant Curious', 'Plant-Based', 'Ethical Vegan']);
  });

  test('belief 23 string is LOCKED', () => {
    const result = levelOrder('23');
    assert.strictEqual(result.status, 'LOCKED');
    assert.deepStrictEqual(result.levels, ['Plant Curious', 'Plant-Based', 'Ethical Vegan']);
  });

  test('belief 26 is LOCKED', () => {
    const result = levelOrder(26);
    assert.strictEqual(result.status, 'LOCKED');
    assert.deepStrictEqual(result.levels, ['New Solo Parent', 'Holding It Together', 'Unstoppable']);
  });

  test('belief 26 string is LOCKED', () => {
    const result = levelOrder('26');
    assert.strictEqual(result.status, 'LOCKED');
    assert.deepStrictEqual(result.levels, ['New Solo Parent', 'Holding It Together', 'Unstoppable']);
  });

  test('belief 24 and 25 are OPEN', () => {
    for (const id of [24, '24', 25, '25']) {
      const result = levelOrder(id);
      assert.strictEqual(result.status, 'OPEN');
      assert.equal(Object.hasOwn(result, 'levels'), false);
    }
  });

  test('Hindu order is OPEN', () => {
    const result = levelOrder('Hindu');
    assert.strictEqual(result.status, 'OPEN');
  });

  test('Catholic LOCKED', () => {
    const result = levelOrder('Catholic');
    assert.strictEqual(result.status, 'LOCKED');
    assert.deepStrictEqual(result.levels, ['Altar Boy', 'Priest', 'Bishop']);
  });
});