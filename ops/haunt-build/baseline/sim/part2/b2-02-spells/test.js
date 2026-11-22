const assert = require("node:assert/strict");
const { spells, usesAtLevel, STATUS } = require("./index.js");

// Test 8 spells exist with correct ids and names
assert.strictEqual(spells.length, 8, "should have exactly 8 spells");

const spellMap = {};
spells.forEach((s) => (spellMap[s.id] = s));

// S-01 Ward
assert.strictEqual(spellMap["S-01"].name, "Ward", "S-01 should be Ward");
// No primaryEffect cost info for Ward (forbidden to fill)

// S-02 Banish
assert.strictEqual(spellMap["S-02"].name, "Banish", "S-02 should be Banish");

// S-03 Reveal
assert.strictEqual(spellMap["S-03"].name, "Reveal", "S-03 should be Reveal");

// S-04 Heal/Cleanse
assert.strictEqual(spellMap["S-04"].name, "Heal/Cleanse", "S-04 should be Heal/Cleanse");
assert.strictEqual(spellMap["S-04"].primaryEffect, "+30 Health / +20 Sanity, clear one curse, 20s cooldown");

// S-05 Lure/Decoy
assert.strictEqual(spellMap["S-05"].name, "Lure/Decoy", "S-05 should be Lure/Decoy");

// S-06 Freeze/Hold
assert.strictEqual(spellMap["S-06"].name, "Freeze/Hold", "S-06 should be Freeze/Hold");
assert.strictEqual(spellMap["S-06"].freezeSec, 3, "S-06 freezeSec should be 3 LOCKED");
assert.strictEqual(spellMap["S-06"].bossBreakFreeSec, 1, "S-06 bossBreakFreeSec should be 1 LOCKED");
assert.strictEqual(spellMap["S-06"].soundStunSec, 3, "S-06 soundStunSec should be 3 LOCKED");
assert.strictEqual(spellMap["S-06"].affinityScalesBossBreak, false, "S-06 affinityScalesBossBreak should be false");
assert.strictEqual(spellMap["S-06"].affinityScalesTwist, false, "S-06 affinityScalesTwist should be false");

// S-07 Bless/Buff
assert.strictEqual(spellMap["S-07"].name, "Bless/Buff", "S-07 should be Bless/Buff");

// S-08 Bargain/Trickster
assert.strictEqual(spellMap["S-08"].name, "Bargain/Trickster", "S-08 should be Bargain/Trickster");
assert.strictEqual(spellMap["S-08"].status, "PROPOSED", "S-08 status should be PROPOSED");
assert.strictEqual(spellMap["S-08"].safePassageSec, 10, "S-08 safePassageSec should be 10");
assert.strictEqual(spellMap["S-08"].twistedSec, 5, "S-08 twistedSec should be 5");

// Test usesAtLevel
assert.strictEqual(usesAtLevel(0), 3, "usesAtLevel(0) should be 3");
assert.strictEqual(usesAtLevel(1), 4, "usesAtLevel(1) should be 4");
assert.strictEqual(usesAtLevel(2), 5, "usesAtLevel(2) should be 5");
assert.strictEqual(usesAtLevel(3), 6, "usesAtLevel(3) should be 6");

// Test STATUS
assert.strictEqual(STATUS.sanityMeter, 100, "sanityMeter should be 100");
assert.strictEqual(STATUS.allEightOnceSanity, 110, "allEightOnceSanity should be 110");

// Test heal
assert.strictEqual(STATUS.heal.status, "PROPOSED", "heal status should be PROPOSED");
assert.strictEqual(STATUS.heal.health, 30, "heal health should be 30");
assert.strictEqual(STATUS.heal.sanityGain, 20, "heal sanityGain should be 20");
assert.strictEqual(STATUS.heal.sanityCost, 10, "heal sanityCost should be 10");
assert.strictEqual(STATUS.heal.cooldownSec, 20, "heal cooldownSec should be 20");
assert.strictEqual(STATUS.heal.clearsOneCurse, true, "heal clearsOneCurse should be true");

// Test dianeticsCasts
assert.strictEqual(STATUS.dianeticsCasts, null, "dianeticsCasts should be null");

// Test roundLengthSec
assert.strictEqual(STATUS.roundLengthSec, null, "roundLengthSec should be null");

// Test prayersWritten
assert.strictEqual(STATUS.prayersWritten, 0, "prayersWritten should be 0");

// Test prayerPlaceholderCount
assert.strictEqual(STATUS.prayerPlaceholderCount, 208, "prayerPlaceholderCount should be 208");

// Test skinsWritten
assert.strictEqual(STATUS.skinsWritten, 0, "skinsWritten should be 0");

// Test bargain
assert.strictEqual(STATUS.bargain.status, "PROPOSED", "bargain status should be PROPOSED");
assert.strictEqual(STATUS.bargain.safePassageSec, 10, "bargain safePassageSec should be 10");
assert.strictEqual(STATUS.bargain.twistedSec, 5, "bargain twistedSec should be 5");

console.log("All tests passed!");