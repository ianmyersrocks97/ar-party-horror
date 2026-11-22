const { test } = require('node:test');
const { equal } = require('node:assert/strict');
const { placeTv, tvRoom } = require('./index.js');

test('placeTv("room").satisfies is strictly true', () => {
  equal(placeTv('room').satisfies, true);
});

test('placeTv("starting-hall").satisfies is strictly true', () => {
  equal(placeTv('starting-hall').satisfies, true);
});

test('placeTv("nowhere").satisfies is strictly false', () => {
  equal(placeTv('nowhere').satisfies, false);
});

test('tvRoom.safe is strictly false', () => {
  equal(tvRoom.safe, false);
});

test('tvRoom.monstersCanEnter is strictly true', () => {
  equal(tvRoom.monstersCanEnter, true);
});
