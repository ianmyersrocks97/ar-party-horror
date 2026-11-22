'use strict';

// P-007 source-bound resolver only. Root owns the actual damage-pipeline hook.
const fs = require('node:fs');
const path = require('node:path');
const DATA = deepFreeze(JSON.parse(fs.readFileSync(path.join(__dirname, 'profession-programmer.json'), 'utf8').replace(/^\uFEFF/, '')));
const PROGRAMMER = DATA.professionId;
const TIERS = new Map(DATA.tiers.filter(row => DATA.availableTiers.includes(row.tier)).map(row => [row.tier, deepFreeze({ ...row })]));

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

function fail(message) { throw new Error(message); }

function modifySanityDamage({ actor, kind = 'sanity', amount, cause } = {}) {
  if (!actor || typeof actor !== 'object' || Array.isArray(actor)) fail('Actor profile is required');
  if (kind !== 'sanity' && kind !== 'health') fail('Damage kind must be health or sanity');
  if (!Number.isFinite(amount) || amount < 0) fail('Damage amount must be a finite nonnegative number');
  if (kind !== 'sanity' || actor.classId !== PROGRAMMER || cause !== 'darkness') return amount;
  const tier = actor.professionTier;
  const row = TIERS.get(tier);
  if (!row) fail(`Programmer tier ${String(tier)} is unsupported; T3 remains pending`);
  return amount * row.darknessSanityMultiplier;
}

module.exports = { DATA, modifySanityDamage };
