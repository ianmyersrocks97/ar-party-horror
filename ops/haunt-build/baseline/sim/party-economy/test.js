const { test } = require('node:test')
const { deepStrictEqual } = require('node:assert/strict')

test('same night keeps currency xp memories and stats', () => {
  const { carry } = require('./index.js')
  const result = carry({ currency: 40, xp: 5, memories: 'memories', stats: { atk: 10 }, samePartyNight: true })
  deepStrictEqual(result, { currency: 40, xp: 5, memories: 'memories', stats: { atk: 10 } })
})

test('new party zeroes currency keeps xp memories and nulls stats', () => {
  const { carry } = require('./index.js')
  const result = carry({ currency: 40, xp: 5, memories: 'memories', stats: { atk: 10 }, samePartyNight: false })
  deepStrictEqual(result, { currency: 0, xp: 5, memories: 'memories', stats: null })
})

test('price returns LOCKED with five locked prices', () => {
  const { price } = require('./index.js')
  const result = price()
  deepStrictEqual(result, { status: 'LOCKED', necklace: 50, blessingWater: 30, sound: 40, weapon: 60, healing: 20 })
})
