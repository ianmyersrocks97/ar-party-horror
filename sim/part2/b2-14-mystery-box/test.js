import assert from "node:assert/strict";
import * as box from "./index.js";

// ----- costCoins / costStatus -----
assert.strictEqual(box.costCoins, 40);
assert.strictEqual(box.costStatus, "PROPOSED");

// ----- offClassMultiplierApplies / offClassStatus -----
assert.strictEqual(box.offClassMultiplierApplies, false);
assert.strictEqual(box.offClassStatus, "PROPOSED");

// ----- statedPoolCount / poolListed -----
assert.strictEqual(box.statedPoolCount, 75);
assert.strictEqual(box.poolListed, false);

// ----- weaponsCount / usefulCount -----
assert.strictEqual(box.weaponsCount, 40);
assert.strictEqual(box.usefulCount, 35);

// ----- teddy / dud -----
assert.strictEqual(box.teddy, false);
assert.strictEqual(box.dud, false);

// ----- moneyItemsInPool / l3BeliefWeaponsInPool / blockGlockInPool -----
assert.strictEqual(box.moneyItemsInPool, false);
assert.strictEqual(box.l3BeliefWeaponsInPool, false);
assert.strictEqual(box.blockGlockInPool, false);

// ----- excludedIds -----
assert.strictEqual(box.excludedIds.length, 11);
assert.ok(box.excludedIds.every((id) => typeof id === "string"));
for (const id of box.excludedIds) {
  assert.strictEqual(box.accepts(id), true);
}
assert.strictEqual(box.accepts("COM-01"), false);
assert.strictEqual(box.accepts("COM-99"), false);

// ----- holdSec / holdStatus -----
assert.strictEqual(box.holdSec, 3);
assert.strictEqual(box.holdStatus, "PROPOSED");

// ----- layout / layoutStatus -----
assert.strictEqual(box.layout, "left-of-shop");
assert.strictEqual(box.layoutStatus, "LOCKED");

// ----- tableAccess / level10OwnReligion -----
assert.strictEqual(box.tableAccess, null);
assert.strictEqual(box.level10OwnReligion, null);

// ----- capPerWindow / capStatus -----
assert.strictEqual(box.capPerWindow, 3);
assert.strictEqual(box.capStatus, "PROPOSED");

// ----- ev -----
assert.strictEqual(box.ev.probability, 1 / 75);
assert.strictEqual(box.ev.expectedCostCoins, 3000);
assert.strictEqual(box.ev.expectedRoundsCoOp, 37.5);
// manual closeTo via abs diff
const _closeTo = (actual, expected, tolerance) => {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} not within ${tolerance} of ${expected}`);
};
_closeTo(box.ev.expectedRoundsSolo, 23.1, 0.1);
_closeTo(box.ev.expectedRoundsTraitor, 42.9, 0.1);
assert.strictEqual(box.ev.shopPriceOffClass, 180);
_closeTo(box.ev.boxVsShopRatio, 16.7, 0.1);

// ----- hackerMaxCoins -----
assert.strictEqual(box.hackerMaxCoins, 28);

// ----- Comprehensive accepts -----
for (const id of ["COM-02", "COM-16", "COM-17", "COM-18", "COM-19", "COM-20", "COM-40", "COM-41", "COM-66", "COM-70", "21P"]) {
  assert.strictEqual(box.accepts(id), true);
}
assert.strictEqual(box.accepts("COM-01"), false);
assert.strictEqual(box.accepts("COM-99"), false);

console.log("All assertions passed!");