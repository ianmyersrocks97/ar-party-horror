'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createGraph, createMonster } = require('./index.js');

function graph() {
  return createGraph([
    { id: 'n1', position: [0, 0, 0], tags: ['standard'], type: 'patrol', connections: ['n2', 'n3', 'n4', 'n5', 'n6'] },
    { id: 'n2', position: [1, 0, 0], tags: ['no-go'], type: 'patrol', connections: ['n1'] },
    { id: 'n3', position: [2, 0, 0], tags: ['stairs'], type: 'patrol', connections: ['n1'] },
    { id: 'n4', position: [3, 0, 0], tags: ['outside'], type: 'patrol', connections: ['n1'] },
    { id: 'n5', position: [0, 0, -1], tags: ['standard'], type: 'patrol', connections: ['n1'] },
    { id: 'n6', position: [0, 0, 1], tags: ['locked'], type: 'patrol', connections: ['n1'] },
  ]);
}

test('moveTo refuses no-go, stairs, outside, and locked', () => {
  const monster = createMonster(graph(), 'n1');
  assert.equal(monster.moveTo('n2'), false);
  assert.equal(monster.currentNodeId(), 'n1');
  assert.equal(monster.moveTo('n3'), false);
  assert.equal(monster.currentNodeId(), 'n1');
  assert.equal(monster.moveTo('n4'), false);
  assert.equal(monster.currentNodeId(), 'n1');
  assert.equal(monster.moveTo('n6'), false);
  assert.equal(monster.currentNodeId(), 'n1');
});

test('a successful step does not drop the monster back to Patrol', () => {
  const monster = createMonster(graph(), 'n1');
  monster.processNoiseEvent({
    sourcePlayer: 'player-1',
    sourceNode: 'n2',
    radius: 5,
    decay: 0.5,
    timestamp: 1,
    realOrFake: 'fake',
  });
  assert.equal(monster.getState(), 'Investigate');
  assert.equal(monster.moveTo('n5'), true);
  assert.equal(monster.currentNodeId(), 'n5');
  assert.equal(monster.getState(), 'Investigate');
});
