'use strict'

const assert = require('node:assert/strict')
const data = require('./index.js')

// Verify all locked rules are exported correctly
assert.strictEqual(data.health, 100, 'health must be 100')
assert.strictEqual(data.sanity, 100, 'sanity must be 100')
assert.strictEqual(data.colorAloneCanCarryCriticalMeaning, false, 'colorAloneCanCarryCriticalMeaning must be false')
assert.strictEqual(data.greyscaleTestRequired, true, 'greyscaleTestRequired must be true')
assert.strictEqual(data.animatedHands, false, 'animatedHands must be false')
assert.strictEqual(data.accessibilityChangesMoveSpeed, false, 'accessibilityChangesMoveSpeed must be false')
assert.strictEqual(data.physicalItems, false, 'physicalItems must be false')
assert.strictEqual(Array.isArray(data.prayerTexts), true, 'prayerTexts must be an array')
assert.strictEqual(data.prayerTexts.length, 0, 'prayerTexts must be empty')
assert.strictEqual(data.allStopDelayable, false, 'allStopDelayable must be false')
assert.strictEqual(data.allStopPinLocked, false, 'allStopPinLocked must be false')
assert.strictEqual(data.volumeUp, 'batterySwap', 'volumeUp must be batterySwap')
assert.strictEqual(data.volumeDown, 'capture', 'volumeDown must be capture')
assert.strictEqual(data.bagChannelMs, 3000, 'bagChannelMs must be 3000')
assert.strictEqual(data.useSpeedShortensBag, false, 'useSpeedShortensBag must be false')
assert.strictEqual(data.reviveChannelMs, 3000, 'reviveChannelMs must be 3000')

// Verify shop prices
const expectedPrices = {
  necklace: 50,
  blessingWater: 30,
  sound: 40,
  weapon: 60,
  healing: 20
}
assert.deepStrictEqual(data.shopPrices, expectedPrices, 'shopPrices must match expected values')

assert.strictEqual(data.offClassMultiplier, 3, 'offClassMultiplier must be 3')
assert.strictEqual(data.freezeSec, 3, 'freezeSec must be 3')
assert.strictEqual(data.soundStunSec, 3, 'soundStunSec must be 3')
assert.strictEqual(data.rightPalmUpShieldLocked, false, 'rightPalmUpShieldLocked must be false')

console.log('All assertions passed!')