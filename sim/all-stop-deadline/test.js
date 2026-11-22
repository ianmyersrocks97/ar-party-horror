'use strict'

const { test } = require('node:test')
const assert = require('node:assert/strict')
const { within } = require('./index.js')

test('play at exactly 2 seconds is legal', () => {
  assert.strictEqual(within({ phase: 'play', start: 0, done: 2 }), true)
})

test('play at 2.01 is illegal', () => {
  assert.strictEqual(within({ phase: 'play', start: 0, done: 2.01 }), false)
})

test('ended at 1 second is legal', () => {
  assert.strictEqual(within({ phase: 'ended', start: 0, done: 1 }), true)
})

test('lobby at 0 duration is legal', () => {
  assert.strictEqual(within({ phase: 'lobby', start: 5, done: 5 }), true)
})

test('lobby at 2 seconds is legal', () => {
  assert.strictEqual(within({ phase: 'lobby', start: 0, done: 2 }), true)
})

test('scan at 1.5 seconds is legal', () => {
  assert.strictEqual(within({ phase: 'scan', start: 10, done: 11.5 }), true)
})

test('scan at 2.01 seconds is illegal', () => {
  assert.strictEqual(within({ phase: 'scan', start: 0, done: 2.01 }), false)
})

test('done before start is illegal', () => {
  assert.strictEqual(within({ phase: 'play', start: 5, done: 3 }), false)
})

test('phase can be any string', () => {
  assert.strictEqual(within({ phase: 'custom', start: 0, done: 2 }), true)
  assert.strictEqual(within({ phase: 'custom', start: 0, done: 2.01 }), false)
})

test('duration exactly 2 is legal for all phases', () => {
  const phases = ['lobby', 'scan', 'play', 'ended']
  for (const phase of phases) {
    assert.strictEqual(within({ phase, start: 0, done: 2 }), true, `${phase} at exactly 2s`)
  }
})