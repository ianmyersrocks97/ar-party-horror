'use strict';

const DATA = require('./profession-registry.cjs');
const professions = new Map(DATA.professions.map(p => [p.id, p]));
const tierKey = (id, tier) => `${id}:T${tier}`;
const tierRow = (id, tier) => {
  const p = professions.get(id);
  if (!p) throw new Error(`Unknown profession: ${id}`);
  const row = p.tiers.find(x => x.tier === tier);
  if (!row) throw new Error(`Unknown tier ${tier} for ${id}`);
  return row;
};

function createProfileProgression(input = {}) {
  if (!Array.isArray(input.ownedProfessionIds || []) || !Array.isArray(input.playedProfessionIds || [])) throw new Error('Profession progression lists must be arrays');
  const profile = {
    schema: 'profession-progression/1',
    playerLevel: Number.isSafeInteger(input.playerLevel) && input.playerLevel >= 1 ? input.playerLevel : 1,
    ownedProfessionIds: [...new Set(input.ownedProfessionIds || [])],
    playedProfessionIds: [...new Set(input.playedProfessionIds || [])],
    unlockedTiers: { ...(input.unlockedTiers || {}) }
  };
  for (const id of [...profile.ownedProfessionIds, ...profile.playedProfessionIds]) if (!professions.has(id)) throw new Error(`Unknown profession: ${id}`);
  for (const [key, value] of Object.entries(profile.unlockedTiers)) {
    const match = /^(profession-\d+):T([123])$/.exec(key);
    if (!match || !professions.has(match[1]) || !Number.isInteger(value) || value !== Number(match[2])) throw new Error(`Invalid unlocked profession tier: ${key}`);
    const id = match[1], tier = Number(match[2]);
    if (!profile.ownedProfessionIds.includes(id) || !profile.playedProfessionIds.includes(id)) throw new Error(`Unlocked tier lacks owned and played profession: ${key}`);
    if (tier > 1 && profile.unlockedTiers[tierKey(id, tier - 1)] !== tier - 1) throw new Error(`Unlocked tier is missing its prerequisite: ${key}`);
    if (profile.playerLevel < DATA.gates[`T${tier}`].playerLevel) throw new Error(`Unlocked tier is above the player level gate: ${key}`);
  }
  for (const id of profile.playedProfessionIds) if (profile.unlockedTiers[tierKey(id, 1)] !== 1) throw new Error(`Played profession is missing earned T1: ${id}`);
  return profile;
}

function canUnlock(profile, id, tier) {
  const p = createProfileProgression(profile);
  const row = tierRow(id, tier);
  if (!p.ownedProfessionIds.includes(id)) return { allowed: false, reason: 'profession-not-owned' };
  if (tier === 1) return { allowed: false, reason: 'tier-1-is-earned-by-first-haunt' };
  if (!p.playedProfessionIds.includes(id)) return { allowed: false, reason: 'profession-not-played' };
  if (p.unlockedTiers[tierKey(id, tier)] === tier) return { allowed: false, reason: 'already-unlocked' };
  const previous = p.unlockedTiers[tierKey(id, tier - 1)] || 0;
  if (previous !== tier - 1) return { allowed: false, reason: 'tier-order' };
  const gate = DATA.gates[`T${tier}`];
  if (p.playerLevel < gate.playerLevel) return { allowed: false, reason: 'player-level', requiredLevel: gate.playerLevel };
  if (!row) return { allowed: false, reason: 'unknown-tier' };
  return { allowed: true, ecCost: 0 };
}

function markProfessionPlayed(profile, id) {
  const p = createProfileProgression(profile);
  if (!p.ownedProfessionIds.includes(id)) throw new Error('Profession must be owned before play');
  if (!p.playedProfessionIds.includes(id)) p.playedProfessionIds.push(id);
  p.unlockedTiers[tierKey(id, 1)] = 1;
  return p;
}

function unlockTier(profile, id, tier) {
  const p = createProfileProgression(profile);
  const gate = canUnlock(p, id, tier);
  if (!gate.allowed) throw new Error(`Cannot unlock ${id} T${tier}: ${gate.reason}`);
  p.unlockedTiers[tierKey(id, tier)] = tier;
  return p;
}

function effectTier(profile, id) {
  const p = createProfileProgression(profile);
  if (!p.ownedProfessionIds.includes(id) || !p.playedProfessionIds.includes(id)) return 0;
  let tier = p.unlockedTiers[tierKey(id, 1)] === 1 ? 1 : 0;
  for (const n of [2, 3]) {
    if (p.playerLevel >= DATA.gates[`T${n}`].playerLevel && p.unlockedTiers[tierKey(id, n)] === n) tier = n;
    else break;
  }
  return tier;
}

function serializeProgression(profile) {
  const p = createProfileProgression(profile);
  return JSON.stringify(p);
}

function deserializeProgression(raw) {
  const value = typeof raw === 'string' ? JSON.parse(raw) : raw;
  if (!value || value.schema !== 'profession-progression/1') throw new Error('Unsupported profession progression save');
  return createProfileProgression(value);
}

function resetRunState(classId, tier = 1) {
  const effects = tierRow(classId, tier).effects;
  return {
    abilityUses: 0,
    healthDamagePoolRemaining: effects.healthDamagePool || 0,
    lethalHitSavesRemaining: effects.lethalHitSaveUses || 0,
    coinsAwardedThisRun: 0,
    abilityUsesByRound: {},
    roundRewardsClaimed: {},
    lowHealthRecoveryUsed: false,
    lastAbilityResult: ''
  };
}

function capacity(classId, tier = 1, base = 2) {
  const e = tierRow(classId, tier).effects;
  if (e.inventoryCapacity !== undefined) return e.inventoryCapacity;
  return base + (e.inventoryCapacityBonus || 0);
}

function healingBonuses(classId, tier, { self = false, type = {}, health = 0, sanity = 0 } = {}) {
  const e = tierRow(classId, tier).effects;
  const food = type.tags?.includes('food');
  const medicine = type.tags?.includes('medicine');
  const foodMedicine = food || medicine;
  const healthBonus = (self && food ? e.selfFoodHealthBonus || 0 : 0)
    + (!self && food ? e.otherFoodHealthBonus || 0 : 0)
    + (!self ? e.otherHealingHealthBonus || 0 : 0)
    + (foodMedicine ? e.foodMedicineHealthBonus || 0 : 0)
    + (!self && foodMedicine ? e.otherFoodMedicineHealthBonus || 0 : 0);
  const sanityBonus = (sanity > 0 && foodMedicine ? e.foodMedicineSanityBonus || 0 : 0)
    + (sanity > 0 ? e.sanityHealingBonus || 0 : 0)
    + (!self && (health > 0 || sanity > 0) && foodMedicine ? e.otherFoodMedicineSanityBonus || 0 : 0);
  return { health: health > 0 ? healthBonus : 0, sanity: sanityBonus };
}

function sanityDamage(classId, tier, amount, { roomHasBudTender = false, budTenderTier = 1 } = {}) {
  let result = amount;
  const e = tierRow(classId, tier).effects;
  result = Math.max(0, result - (e.sanityDamageFlatReduction || 0));
  if (roomHasBudTender) {
    const roomEffect = tierRow('profession-14', budTenderTier).effects.roomSanityDamageMultiplier;
    result = Math.floor(result * roomEffect);
  } else if (e.roomSanityDamageMultiplier) result = Math.floor(result * e.roomSanityDamageMultiplier);
  return result;
}

function meleeDamage(classId, tier, baseDamage) {
  return baseDamage + (tierRow(classId, tier).effects.meleeDamageBonus || 0);
}

function absorbHealthDamage(classId, tier, runState, amount) {
  const poolMax = tierRow(classId, tier).effects.healthDamagePool || 0;
  const available = Number.isFinite(runState.healthDamagePoolRemaining) ? runState.healthDamagePoolRemaining : poolMax;
  const absorbed = Math.min(Math.max(0, amount), Math.max(0, available));
  runState.healthDamagePoolRemaining = Math.max(0, available - absorbed);
  return { reduced: amount - absorbed, absorbed, remaining: runState.healthDamagePoolRemaining };
}

function consumeLethalSave(classId, tier, runState, currentHealth, damage) {
  const e = tierRow(classId, tier).effects;
  if (damage <= 0 || currentHealth <= 0 || currentHealth - damage > 0) return null;
  const maximum = e.lethalHitSaveUses || 0;
  const remaining = Number.isFinite(runState.lethalHitSavesRemaining) ? runState.lethalHitSavesRemaining : maximum;
  if (remaining <= 0) return null;
  runState.lethalHitSavesRemaining = remaining - 1;
  return { healthAfter: e.lethalHitHealth, remaining: runState.lethalHitSavesRemaining };
}

function consumeAbility(classId, tier, runState, payload = {}) {
  const e = tierRow(classId, tier).effects;
  const repeatable = e.repeatable === true;
  const uses = repeatable ? null : e.abilityUses || 0;
  if ((!repeatable && !uses) || !e.ability) throw new Error('This profession tier has no active ability');
  let used;
  if (e.cadence === 'round') {
    if (typeof payload.roundKey !== 'string' || !payload.roundKey) throw new Error('This ability requires a round key');
    runState.abilityUsesByRound ||= {};
    used = runState.abilityUsesByRound[payload.roundKey] || 0;
    if (!repeatable && used >= uses) throw new Error('Profession ability exhausted for this round');
    runState.abilityUsesByRound[payload.roundKey] = ++used;
  } else {
    used = runState.abilityUses || 0;
    if (!repeatable && used >= uses) throw new Error('Profession ability exhausted for this run');
    runState.abilityUses = ++used;
  }
  return {
    kind: e.ability,
    uses,
    usesThisWindow: used,
    usesRemaining: repeatable ? null : uses - used,
    ...(repeatable ? { repeatable: true } : {}),
    health: e.abilityHealth || 0,
    sanity: e.abilitySanity || 0,
    damageBonus: e.bossDamageBonus || 0,
    target: payload.target
  };
}

function discoveryCoins(classId, tier) {
  return tierRow(classId, tier).effects.coinsPerDiscovery || 0;
}

function awardDiscoveryCoins(classId, tier, runState) {
  const coins = discoveryCoins(classId, tier);
  runState.coinsAwardedThisRun = (runState.coinsAwardedThisRun || 0) + coins;
  return coins;
}

function claimRoundReward(runState, roundKey, coins) {
  if (typeof roundKey !== 'string' || !roundKey) throw new Error('This reward requires a round key');
  if (coins <= 0) return 0;
  runState.roundRewardsClaimed ||= {};
  if (runState.roundRewardsClaimed[roundKey]) return 0;
  runState.roundRewardsClaimed[roundKey] = true;
  runState.coinsAwardedThisRun = (runState.coinsAwardedThisRun || 0) + coins;
  return coins;
}

function roundStartCoins(classId, tier, runState, roundKey) {
  return claimRoundReward(runState, roundKey, tierRow(classId, tier).effects.coinsPerRound || 0);
}

function sanityDamageCoins(classId, tier, runState, roundKey, amount) {
  if (amount <= 0) return 0;
  const e = tierRow(classId, tier).effects;
  return claimRoundReward(runState, roundKey, e.coinsOnFirstSanityDamagePerRound || 0);
}

function lowHealthRecovery(classId, tier, runState, health) {
  const e = tierRow(classId, tier).effects;
  if (runState.lowHealthRecoveryUsed || health <= 0 || health >= (e.lowHealthThreshold || Infinity)) return null;
  runState.lowHealthRecoveryUsed = true;
  return { health: e.lowHealthHeal || 0, sanity: e.lowHealthSanity || 0 };
}

function startSanityBonus(classId, tier) {
  return tierRow(classId, tier).effects.startSanityBonus || 0;
}

function modifier(classId, tier, name) {
  const row = tierRow(classId, tier);
  if (row.status !== 'implemented') throw new Error(`Tier effect is ${row.status}; not available as a gameplay hook`);
  const effects = row.effects;
  if (!(name in effects)) throw new Error(`Unsupported profession hook: ${name}`);
  return effects[name];
}

function sourceEffect(classId, tier, name) {
  const effects = tierRow(classId, tier).effects;
  if (!(name in effects)) throw new Error(`Unknown source effect: ${name}`);
  return effects[name];
}

function tierSupport(classId, tier) {
  const row = tierRow(classId, tier);
  return { status: row.status, blockers: [...(row.blocked || [])] };
}

const HOOKS = Object.freeze(['capacity', 'healingBonuses', 'sanityDamage', 'meleeDamage', 'absorbHealthDamage', 'consumeLethalSave', 'consumeAbility', 'awardDiscoveryCoins', 'roundStartCoins', 'sanityDamageCoins', 'lowHealthRecovery', 'startSanityBonus', 'modifier']);

module.exports = {
  DATA, HOOKS, createProfileProgression, canUnlock, markProfessionPlayed, unlockTier,
  effectTier, serializeProgression, deserializeProgression, resetRunState, capacity,
  healingBonuses, sanityDamage, meleeDamage, absorbHealthDamage, consumeLethalSave,
  consumeAbility, discoveryCoins, awardDiscoveryCoins, roundStartCoins, sanityDamageCoins,
  lowHealthRecovery, startSanityBonus, modifier, sourceEffect, tierSupport
};
