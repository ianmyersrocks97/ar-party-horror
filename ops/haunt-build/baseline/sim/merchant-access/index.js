'use strict';

const HACK_TIME_S = { status: 'OPEN' };

const PRICES = {
  necklace: 50,
  blessingWater: 30,
  sound: 40,
  weapon: 60,
  healing: 20
};

function access({ belief, seconds, duringRound }) {
  const result = {
    priceStatus: 'LOCKED',
    hackTimeS: { status: 'OPEN' },
    offClassCut: { status: 'OPEN' }
  };

  if (!duringRound) {
    result.allowed = true;
    result.discount = 0;
    return result;
  }

  if (belief === 'baal-lance') {
    result.allowed = true;
    result.price = 'full';
    result.discount = 0;
    return result;
  }

  if (belief === 'hacker' || belief === 'computer-scientist') {
    result.allowed = true;
    result.discount = Math.min(seconds, 30) / 100;
    result.canHide = false;
    result.canMove = false;
    result.canDefend = false;
    return result;
  }

  if (belief === 'other') {
    result.allowed = false;
    result.discount = 0;
    return result;
  }
}

module.exports = { access, HACK_TIME_S, PRICES };
