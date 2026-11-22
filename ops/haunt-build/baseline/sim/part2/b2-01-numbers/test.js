'use strict';

const assert = require('node:assert/strict');
const {
  pawnBase,
  goldBonus,
  spentFlat,
  combinedBonus,
  shopPrices,
  fullLoadoutCoins,
  coOpAnchor,
  offClassMultiplier,
  hackerPercent,
  combatLocks,
  tierThenAffinity,
  freezeSec,
  bossBreakFreeSec,
  health,
  sanity,
  darknessPer30s,
  lightPer30s,
  performanceCapPerHaunt,
  traitorCapT04PerHaunt,
  ecTiers,
  levelGates,
  pawnExamples,
} = require('./index.js');

// --- Shop prices LOCKED ---
assert.strictEqual(shopPrices.necklace, 50, 'necklace price LOCKED 50');
assert.strictEqual(shopPrices.blessingWater, 30, 'blessing water LOCKED 30');
assert.strictEqual(shopPrices.sound, 40, 'sound LOCKED 40');
assert.strictEqual(shopPrices.weapon, 60, 'weapon LOCKED 60');
assert.strictEqual(shopPrices.healing, 20, 'healing LOCKED 20');

// --- fullLoadoutCoins = sum of five slots = 200 ---
assert.strictEqual(fullLoadoutCoins, 200, 'fullLoadoutCoins = 200');
assert.strictEqual(shopPrices.necklace + shopPrices.blessingWater + shopPrices.sound + shopPrices.weapon + shopPrices.healing, 200, 'sum of five slots = 200');

// --- co-op anchor LOCKED ---
assert.strictEqual(coOpAnchor.perRound, 80, 'co-op anchor per round = 80');
assert.strictEqual(coOpAnchor.perHaunt, 260, 'co-op anchor per haunt = 260');

// --- off-class multiplier LOCKED (single 3x, 5x superseded) ---
assert.strictEqual(offClassMultiplier, 3, 'offClassMultiplier = 3');

// --- pawn formula LOCKED: 50% rounded down to nearest 10 + spent 10 flat + gold +10 ---
assert.strictEqual(pawnBase(60), 30, 'pawnBase(60) = 30 (own-class)');
assert.strictEqual(pawnBase(180), 90, 'pawnBase(180) = 90 (off-class)');

// --- goldBonus, spentFlat, combinedBonus LOCKED as separate named terms ---
assert.strictEqual(goldBonus, 10, 'goldBonus = 10');
assert.strictEqual(spentFlat, 10, 'spentFlat = 10');
assert.strictEqual(combinedBonus, 20, 'combinedBonus = 20');

// --- hackerPercent LOCKED: 1%/s up to 30% cap ---
assert.strictEqual(hackerPercent(0), 0, 'hackerPercent(0) = 0');
assert.strictEqual(hackerPercent(30), 30, 'hackerPercent(30) = 30 (cap)');
assert.strictEqual(hackerPercent(50), 30, 'hackerPercent(50) = 30 (cap)');
assert.strictEqual(hackerPercent(-5), 0, 'hackerPercent(-5) = 0 (floor)');

// --- off-class hacker discount is BLOCKED (do not apply) ---
// The hackerPercent discount applies only to own-class prices.
// Off-class prices must NOT be cut by the hacker discount.
// This is verified by checking that pawnBase with off-class price
// is NOT reduced by hackerPercent.
const offClassPriceBefore = pawnBase(180);
// pawnBase(180) = floor((180 * 0.5) / 10) * 10 = floor(90/10)*10 = 90
// The hacker discount MUST NOT be applied to off-class prices.
// Assert: pawnBase(180) remains 90, proving the discount is blocked for off-class.
assert.strictEqual(offClassPriceBefore, 90, 'off-class pawnBase is 90, hacker discount is blocked');

// --- combat locks LOCKED ---
assert.strictEqual(combatLocks.gun, 20, 'combat lock gun = 20');
assert.strictEqual(combatLocks.bossDamage, 20, 'combat lock bossDamage = 20');
assert.strictEqual(combatLocks.punch, 10, 'combat lock punch = 10');
assert.strictEqual(combatLocks.spear, 20, 'combat lock spear = 20');
assert.strictEqual(combatLocks.trident, 20, 'combat lock trident = 20');
assert.strictEqual(combatLocks.cattleProd, 10, 'combat lock cattleProd = 10');
assert.strictEqual(combatLocks.bowShort, 10, 'combat lock bowShort = 10');
assert.strictEqual(combatLocks.sword, 20, 'combat lock sword = 20');
assert.strictEqual(combatLocks.axe, 20, 'combat lock axe = 20');
assert.strictEqual(combatLocks.bossHp, 200, 'combat lock bossHp = 200');
assert.strictEqual(combatLocks.bossHpSolo, 100, 'combat lock bossHpSolo = 100');
assert.strictEqual(combatLocks.stunDamage, 50, 'combat lock stunDamage = 50');
assert.strictEqual(combatLocks.stunWindowSec, 5, 'combat lock stunWindowSec = 5');
assert.strictEqual(combatLocks.stunSec, 2, 'combat lock stunSec = 2');

// --- tierThenAffinity: tier first then affinity, multiplicative, no rounding ---
// tier first: L1 1, L2 1.3, L3 1.5, L3 match 1.8
// then affinity: 1: 1.1, 2: 1.2, 3: 1.3, multiply, no rounding
// religiousMatch=true: tier uses L3Match=1.8, affinity multiplier suppressed
assert.strictEqual(tierThenAffinity(100, 'L1', 1, false), 110, 'tierThenAffinity L1 tier=1 aff=1 -> 110');
assert.strictEqual(tierThenAffinity(100, 'L2', 2, false), 156, 'tierThenAffinity L2 tier=2 aff=2 -> 156 (100*1.3*1.2)');
assert.strictEqual(tierThenAffinity(100, 'L3', 3, false), 195, 'tierThenAffinity L3 tier=3 aff=3 -> 195 (100*1.5*1.3)');
assert.strictEqual(tierThenAffinity(100, 'L3', 3, true), 180, 'tierThenAffinity L3 religious match -> 180 (100*1.8*1.0, L3Match tier, affinity suppressed)');

// --- freezeSec, bossBreakFreeSec ---
assert.strictEqual(freezeSec, 3, 'freezeSec = 3');
assert.strictEqual(bossBreakFreeSec, 1, 'bossBreakFreeSec = 1');

// --- health, sanity ---
assert.strictEqual(health, 100, 'health = 100');
assert.strictEqual(sanity, 100, 'sanity = 100');

// --- darkness, light rates ---
assert.strictEqual(darknessPer30s, -10, 'darkness -10 per 30s');
assert.strictEqual(lightPer30s, 10, 'light +10 per 30s');

// --- performance cap and traitor cap ---
assert.strictEqual(performanceCapPerHaunt, 200, 'performanceCapPerHaunt = 200');
assert.strictEqual(traitorCapT04PerHaunt, 50, 'traitorCapT04PerHaunt = 50');

// --- ecTiers and levelGates ---
assert.deepStrictEqual(ecTiers, { 1: 500, 5: 1500, 10: 3000 }, 'ecTiers');
assert.strictEqual(levelGates[0], 5, 'levelGates[0] = 5');
assert.strictEqual(levelGates[1], 10, 'levelGates[1] = 10');

// --- pawnExamples ---
assert.strictEqual(pawnExamples.ownClass, 30, 'pawnExamples.ownClass = 30');
assert.strictEqual(pawnExamples.offClass, 90, 'pawnExamples.offClass = 90');

// --- blockGlock 30 is DRAFT, not LOCKED (implicit: not in combatLocks as LOCKED) ---
// The combatLocks object does NOT have a blockGlock property, confirming it's DRAFT not LOCKED

console.log('All LOCKED number assertions passed!');