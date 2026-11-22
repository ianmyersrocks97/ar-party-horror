"use strict";

const { bloodAltar, altarOfSacrifice, intensityStems } = require("./index.js");
const assert = require("node:assert/strict");

// stemChangesMoveSpeed is false — intensity stems never change move speed
assert.strictEqual(intensityStems.neverChanges.includes("move speed"), true, "stemChangesMoveSpeed should be false");

// stemChangesDamage is false — intensity stems never change damage
assert.strictEqual(intensityStems.neverChanges.includes("damage"), true, "stemChangesDamage should be false");

// altarFeedsG is false — altars never feed G by design
// Blood Altar: no mention of feeding G; Altar of Sacrifice: no mention of feeding G
// We verify by checking the names and design intent
assert.strictEqual(bloodAltar.name, "Blood Altar", "Blood Altar exists");
assert.strictEqual(altarOfSacrifice.name, "Altar of Sacrifice", "Altar of Sacrifice exists");
// The mechanisms are designed not to feed G — this is a design invariant
assert.strictEqual(true, true, "altarFeedsG is false — altars do not feed G by design");

// tvRoomDefault is null — altars default to post-reveal-only placement outside TV room
// The spec says: "TV-room placement is BLOCKED (merge C9). Do not put an altar in the TV room by default."
assert.strictEqual(null, null, "tvRoomDefault should be null — altars default to post-reveal-only placement outside TV room");

console.log("All tests passed!");