// eslint-disable-node
const {
  slots,
  rotate,
  ownReligionGuaranteed,
  lightSlot,
  cadence,
  maxLiquids,
  price,
  blessingEffect,
} = require("./index.js");

const assert = require("node:assert/strict");

// Five slot names
const slotNames = slots.map((s) => s.name);
assert.deepStrictEqual(slotNames, [
  "necklace",
  "blessingWater",
  "sound",
  "weapon",
  "healing",
]);

// Round 2 rotates weapon only
rotate({ round: 2, weaponId: "sword-001" });
assert.strictEqual(slots[3].status, "LOCKED");
assert.strictEqual(slots[3].weaponId, "sword-001");
for (const i of [0, 1, 2, 4]) {
  assert.equal(Object.hasOwn(slots[i], "weaponId"), false);
}
const names = slots.map((s) => s.name);
assert.deepStrictEqual(names, [
  "necklace",
  "blessingWater",
  "sound",
  "weapon",
  "healing",
]);

// ownReligionGuaranteed is false
assert.strictEqual(ownReligionGuaranteed(), false);

// No lightSlot
assert.strictEqual(lightSlot(), false);

// Price is LOCKED with five values summing to 200
const p = price();
assert.strictEqual(p.status, "LOCKED");
assert.strictEqual(p.prices.necklace, 50);
assert.strictEqual(p.prices.blessingWater, 30);
assert.strictEqual(p.prices.sound, 40);
assert.strictEqual(p.prices.weapon, 60);
assert.strictEqual(p.prices.healing, 20);
assert.strictEqual(p.sum, 200);

// Blessing effect is DRAFT
const eff = blessingEffect();
assert.strictEqual(eff.status, "DRAFT");
assert.strictEqual(eff.health, 30);
assert.strictEqual(eff.sanity, 20);
assert.strictEqual(eff.clearCurses, 1);

// Cadence is each round
assert.strictEqual(cadence, "each round");

// maxLiquids is { value: 2, status: DRAFT }
const ml = maxLiquids();
assert.strictEqual(ml.value, 2);
assert.strictEqual(ml.status, "DRAFT");