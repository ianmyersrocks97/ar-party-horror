'use strict'

const { test } = require('node:test')
const assert = require('node:assert/strict')
const { makeNoise, allowLure } = require('./index.js')

const INPUT = {
  sourcePlayer: 'p1',
  sourceNode: 'hall',
  timestamp: 1700000000000,
  realOrFake: 'real',
}

function expected(kind, radius, decay, attracts, glow) {
  const noise = {
    sourcePlayer: INPUT.sourcePlayer,
    sourceNode: INPUT.sourceNode,
    radius,
    decay,
    timestamp: INPUT.timestamp,
    realOrFake: INPUT.realOrFake,
    attracts,
    status: 'DRAFT',
  }
  if (glow) noise.glow = true
  return noise
}

test('exports makeNoise and allowLure', () => {
  assert.deepEqual(Object.keys(require('./index.js')).sort(), ['allowLure', 'makeNoise'])
})

test('draft radius and decay, and only scream attracts after pre-haunt', () => {
  const rows = [
    ['whisper', 3, 3, false],
    ['talk', 6, 5, false],
    ['scream', 'whole-house', 10, true],
    ['walk-slow', 1, 1, false],
    ['walk-normal', 4, 3, false],
    ['run', 10, 6, false],
    ['drop', 5, 4, false],
    ['door', 5, 4, false],
    ['hack', 6, null, false, true],
    ['melee-swing', 5, null, false],
    ['gunshot', 'whole-house', null, false],
    ['bow', 3, null, false],
  ]
  for (const [kind, radius, decay, attracts, glow] of rows) {
    const noise = makeNoise({ ...INPUT, kind, preHaunt: false })
    assert.deepEqual(noise, expected(kind, radius, decay, attracts, glow))
    if (kind === 'scream' || kind === 'gunshot') {
      assert.equal(typeof noise.radius, 'string')
    }
  }
})

test('scream during pre-haunt does not attract', () => {
  const noise = makeNoise({ ...INPUT, kind: 'scream', preHaunt: true })
  assert.equal(noise.attracts, false)
  assert.equal(noise.radius, 'whole-house')
  assert.equal(noise.decay, 10)
})

test('other kinds do not set the scream attract flag', () => {
  const kinds = ['whisper', 'talk', 'walk-slow', 'walk-normal', 'run', 'drop', 'door', 'hack', 'melee-swing', 'gunshot', 'bow']
  for (const kind of kinds) {
    assert.equal(makeNoise({ ...INPUT, kind, preHaunt: false }).attracts, false, kind)
    assert.equal(makeNoise({ ...INPUT, kind, preHaunt: true }).attracts, false, kind)
  }
})

test('realOrFake is passed through', () => {
  const noise = makeNoise({ ...INPUT, kind: 'talk', realOrFake: 'fake', preHaunt: true })
  assert.equal(noise.realOrFake, 'fake')
  assert.equal(noise.attracts, false)
})

test('unknown kind throws', () => {
  assert.throws(
    () => makeNoise({ ...INPUT, kind: 'yell', preHaunt: false }),
    { name: 'Error' }
  )
})

test('fake lure is rejected at no-go, stairs, outside, and locked', () => {
  for (const destination of ['no-go', 'stairs', 'outside', 'locked']) {
    assert.deepEqual(allowLure({ realOrFake: 'fake', destination }), { allowed: false })
  }
})

test('fake lure to kitchen is allowed', () => {
  assert.deepEqual(allowLure({ realOrFake: 'fake', destination: 'kitchen' }), { allowed: true })
})

test('real noise is not a lure filter', () => {
  for (const destination of ['no-go', 'stairs', 'outside', 'locked', 'kitchen']) {
    assert.deepEqual(allowLure({ realOrFake: 'real', destination }), { allowed: true })
  }
})
