'use strict';

const pawnBase = (shopPrice) => Math.floor((shopPrice * 0.5) / 10) * 10;

const goldBonus = 10;
const spentFlat = 10;
const combinedBonus = 20;

const shopPrices = {
  necklace: 50,
  blessingWater: 30,
  sound: 40,
  weapon: 60,
  healing: 20,
};

const fullLoadoutCoins = 200;

const coOpAnchor = {
  perRound: 80,
  perHaunt: 260,
};

const offClassMultiplier = 3;

const hackerPercent = (seconds) => Math.min(30, Math.max(0, seconds));

const combatLocks = {
  gun: 20,
  bossDamage: 20,
  punch: 10,
  spear: 20,
  trident: 20,
  cattleProd: 10,
  bowShort: 10,
  sword: 20,
  axe: 20,
  bossHp: 200,
  bossHpSolo: 100,
  stunDamage: 50,
  stunWindowSec: 5,
  stunSec: 2,
};

const tierMatch = {
  L1: 1,
  L2: 1.3,
  L3: 1.5,
  L3Match: 1.8,
};

const tierAffinity = {
  1: 1.1,
  2: 1.2,
  3: 1.3,
};

const tierThenAffinity = (base, tier, affinityLevel, religiousMatch) => {
  let tierMult;
  if (religiousMatch && tier === 'L3') {
    tierMult = tierMatch.L3Match;
  } else {
    tierMult = tierMatch[tier] || 1;
  }
  const affMult = religiousMatch ? 1 : (tierAffinity[affinityLevel] || 1);
  return Math.round(base * tierMult * affMult);
};

const freezeSec = 3;
const bossBreakFreeSec = 1;
const health = 100;
const sanity = 100;
const darknessPer30s = -10;
const lightPer30s = 10;

const performanceCapPerHaunt = 200;
const traitorCapT04PerHaunt = 50;

const ecTiers = {
  1: 500,
  5: 1500,
  10: 3000,
};

const levelGates = [5, 10];

const pawnExamples = {
  ownClass: pawnBase(60),
  offClass: pawnBase(180),
};

module.exports = {
  pawnBase,
  goldBonus,
  spentFlat,
  combinedBonus,
  shopPrices,
  fullLoadoutCoins,
  coOpAnchor: coOpAnchor,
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
};