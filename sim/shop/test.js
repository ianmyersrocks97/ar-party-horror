'use strict'
import { test, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert'
import { slots, computeHackerDiscount, getPrice } from './shop.js'

let originalSlots

beforeEach(() => {
  originalSlots = [...slots]
})

afterEach(() => {
  // slots are immutable in configuration
})

test('shop has exactly 5 slots in correct order', () => {
  assert.strictEqual(slots.length, 5)
  assert.strictEqual(slots[0], 'necklace')
  assert.strictEqual(slots[1], 'blessingWater')
  assert.strictEqual(slots[2], 'sound')
  assert.strictEqual(slots[3], 'weapon')
  assert.strictEqual(slots[4], 'healing')
})

test('first three slots never randomize: necklace, blessingWater, sound', () => {
  assert.strictEqual(slots[0], 'necklace')
  assert.strictEqual(slots[1], 'blessingWater')
  assert.strictEqual(slots[2], 'sound')
})

test('healing slot never randomizes', () => {
  assert.strictEqual(slots[4], 'healing')
})

test('weapon slot is the only one that changes per round', () => {
  assert.strictEqual(slots[3], 'weapon')
})

test('hacker discount: 1 percent per second, cap 30 percent', () => {
  assert.strictEqual(computeHackerDiscount(0), 0)
  assert.strictEqual(computeHackerDiscount(30), 0.3)
  assert.strictEqual(computeHackerDiscount(31), 0.3)
  assert.strictEqual(computeHackerDiscount(1), 0.01)
})

test('getPrice returns DEFERRED status between rounds', () => {
  const result = getPrice('weapon', 'Hacker', 5, false, false, 'Hacker')
  assert.strictEqual(result.status, 'DEFERRED')
  assert.strictEqual(result.reason, 'between rounds only')
})

test('getPrice returns full price for Corporate Capitalist BAAL-lance worshiper', () => {
  const result = getPrice('weapon', 'BAAL-lance', 5, true, true, 'BAAL-lance')
  assert.strictEqual(result.status, 'DEFERRED')
  assert.strictEqual(result.price, 'full')
})

test('getPrice returns discount for Hacker at 5 seconds', () => {
  const result = getPrice('weapon', 'Hacker', 5, true, false, 'Hacker')
  assert.strictEqual(result.status, 'DEFERRED')
  assert.strictEqual(result.discount, 0.05)
})

test('getPrice returns 30% cap for Hacker at 31 seconds', () => {
  const result = getPrice('weapon', 'Hacker', 31, true, false, 'Hacker')
  assert.strictEqual(result.status, 'DEFERRED')
  assert.strictEqual(result.discount, 0.3)
})

test('getPrice returns discount for Computer Scientist at 10 seconds', () => {
  const result = getPrice('weapon', 'Computer Scientist', 10, true, false, 'Computer Scientist')
  assert.strictEqual(result.status, 'DEFERRED')
  assert.strictEqual(result.discount, 0.1)
})

test('everyone else cannot buy between rounds', () => {
  const result = getPrice('necklace', 'Anything', 5, true, false, 'Something')
  assert.strictEqual(result.status, 'DEFERRED')
  assert.strictEqual(result.reason, 'between rounds only')
})

test('getPrice DEFERRED price is not made up', () => {
  const result = getPrice('weapon', 'Hacker', 5, true, false, 'Hacker')
  assert.strictEqual(result.status, 'DEFERRED')
  assert.ok(!Number.isNaN(result.discount))
  assert.ok(result.discount >= 0 && result.discount <= 0.3)
})