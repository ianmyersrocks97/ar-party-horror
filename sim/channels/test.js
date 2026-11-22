import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cancel, channelSeconds, effectiveSeconds } from './index.js'

const ROWS = [
  ['pickup', 3, 'DRAFT'],
  ['door', 5, 'DRAFT'],
  ['barricade', 10, 'DRAFT'],
  ['use', 3, 'DRAFT'],
  ['reload', 2, 'DRAFT'],
  ['equip', 1, 'DRAFT'],
  ['unequip', 0, 'DRAFT'],
  ['batterySwap', 2, 'DRAFT'],
  ['heal', 3, 'DRAFT'],
  ['revive', 3, 'LOCKED'],
  ['ritual', 10, 'DRAFT'],
  ['grapple', 1, 'DRAFT'],
  ['pushBlocked', 10, 'DRAFT'],
  ['crucifixHold', 2, 'DRAFT'],
  ['bagOpen', 3, 'LOCKED'],
]

test('base seconds keep the combat outline marks', () => {
  assert.strictEqual(ROWS.length, 15)
  for (const [name, seconds, status] of ROWS) {
    assert.strictEqual(channelSeconds(name), seconds)
    assert.deepStrictEqual(effectiveSeconds({ name, agility: 0, sluggishHands: false }), {
      seconds,
      status,
    })
  }
})

test('unknown channel name throws', () => {
  assert.throws(() => channelSeconds('gesture'), /Unknown channel: gesture/)
  assert.throws(
    () => effectiveSeconds({ name: 'gesture', agility: 0, sluggishHands: false }),
    /Unknown channel: gesture/,
  )
})

test('agility is 2 percent faster, capped at half the base', () => {
  assert.deepStrictEqual(effectiveSeconds({ name: 'pickup', agility: 1, sluggishHands: false }), {
    seconds: 2.94,
    status: 'DRAFT',
  })
  assert.deepStrictEqual(effectiveSeconds({ name: 'door', agility: 10, sluggishHands: false }), {
    seconds: 4,
    status: 'DRAFT',
  })
  assert.deepStrictEqual(effectiveSeconds({ name: 'barricade', agility: 25, sluggishHands: false }), {
    seconds: 5,
    status: 'DRAFT',
  })
  assert.deepStrictEqual(effectiveSeconds({ name: 'barricade', agility: 80, sluggishHands: false }), {
    seconds: 5,
    status: 'DRAFT',
  })
  assert.deepStrictEqual(effectiveSeconds({ name: 'unequip', agility: 40, sluggishHands: false }), {
    seconds: 0,
    status: 'DRAFT',
  })
})

test('sluggish hands alone is base times 1.5', () => {
  assert.deepStrictEqual(effectiveSeconds({ name: 'pickup', agility: 0, sluggishHands: true }), {
    seconds: 4.5,
    status: 'DRAFT',
  })
  assert.deepStrictEqual(effectiveSeconds({ name: 'door', sluggishHands: true }), {
    seconds: 7.5,
    status: 'DRAFT',
  })
  assert.deepStrictEqual(effectiveSeconds({ name: 'unequip', agility: 0, sluggishHands: true }), {
    seconds: 0,
    status: 'DRAFT',
  })
})

test('agility and sluggish hands together stay OPEN', () => {
  const both = effectiveSeconds({ name: 'ritual', agility: 5, sluggishHands: true })
  assert.deepStrictEqual(both, { status: 'OPEN' })
  assert.strictEqual(Object.hasOwn(both, 'seconds'), false)
  const negative = effectiveSeconds({ name: 'use', agility: -2, sluggishHands: true })
  assert.deepStrictEqual(negative, { status: 'OPEN' })
})

test('revive and bagOpen stay at 3', () => {
  for (const name of ['revive', 'bagOpen']) {
    assert.deepStrictEqual(effectiveSeconds({ name, agility: 40, sluggishHands: false }), {
      seconds: 3,
      status: 'LOCKED',
    })
    assert.deepStrictEqual(effectiveSeconds({ name, agility: 0, sluggishHands: true }), {
      seconds: 3,
      status: 'LOCKED',
    })
    assert.deepStrictEqual(effectiveSeconds({ name, agility: 10, sluggishHands: true }), {
      seconds: 3,
      status: 'LOCKED',
    })
  }
})

test('cancel is instant with no cost and no effect', () => {
  assert.deepStrictEqual(cancel({ reason: 'all-stop' }), {
    cancelled: true,
    cost: 0,
    effect: false,
    status: 'LOCKED',
  })
  for (const reason of ['hit', 'left-anchor', 'lost-sight']) {
    assert.deepStrictEqual(cancel({ reason }), {
      cancelled: true,
      cost: 0,
      effect: false,
      status: 'DRAFT',
    })
  }
  assert.throws(() => cancel({ reason: 'bag-gesture' }), /Unknown cancel reason: bag-gesture/)
})
