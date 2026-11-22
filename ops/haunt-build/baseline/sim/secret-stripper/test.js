'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { strip } = require('./index.js');

test('viewer p1 must not see p2 sanity or heldMoney, but sees own sanity, both ids and downed remain', () => {
  const players = [
    {
      id: 'p1',
      downed: false,
      sanity: 100,
      inventory: [],
      belief: 'human',
      profession: 'survivor',
      card: 'clubs',
      heldMoney: 50,
    },
    {
      id: 'p2',
      downed: true,
      sanity: 80,
      inventory: ['key'],
      belief: 'human',
      profession: 'survivor',
      card: 'spades',
      heldMoney: 30,
    },
  ];

  const view = strip(players, 'p1');

  // p1 should see their own private fields
  assert.strictEqual(view[0].sanity, 100);
  assert.strictEqual(view[0].heldMoney, 50);

  // p1 should NOT see p2's private fields
  assert.strictEqual(view[1].sanity, undefined);
  assert.strictEqual(view[1].heldMoney, undefined);

  // public fields remain on everyone
  assert.strictEqual(view[0].id, 'p1');
  assert.strictEqual(view[0].downed, false);
  assert.strictEqual(view[1].id, 'p2');
  assert.strictEqual(view[1].downed, true);
});

test('viewer keeps their own private fields', () => {
  const players = [
    {
      id: 'p1',
      downed: false,
      sanity: 100,
      inventory: [],
      belief: 'human',
      profession: 'survivor',
      card: 'clubs',
      heldMoney: 50,
    },
  ];

  const view = strip(players, 'p1');

  // viewer sees all their own fields
  assert.strictEqual(view[0].sanity, 100);
  assert.strictEqual(view[0].heldMoney, 50);
  assert.strictEqual(view[0].id, 'p1');
  assert.strictEqual(view[0].downed, false);
});