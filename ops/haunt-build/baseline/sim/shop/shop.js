'use strict'

const slots = ['necklace', 'blessingWater', 'sound', 'weapon', 'healing']

function computeHackerDiscount(seconds) {
  return Math.min(seconds * 1, 30) / 100
}

function getPrice(item, religion, secondsSinceRoundStarted, isRoundActive, isCorporateCapitalist, religionTag) {
  if (!isRoundActive) {
    return { status: 'DEFERRED', reason: 'between rounds only' }
  }

  if (item === 'weapon' && isCorporateCapitalist && religionTag === 'BAAL-lance') {
    return { status: 'DEFERRED', price: 'full' }
  }

  if ((religionTag === 'Hacker' || religionTag === 'Computer Scientist') && item === 'weapon') {
    const discount = computeHackerDiscount(secondsSinceRoundStarted)
    return { status: 'DEFERRED', discount }
  }

  return { status: 'DEFERRED', reason: 'between rounds only' }
}

module.exports = { slots, computeHackerDiscount, getPrice }