const { strict: assert } = require("node:assert/strict");
const { gesture, ids } = require("./index.js");

const rows = ids.map((id) => gesture(id));

// 1. count 26 and ids are exactly G01 through G26 with those names.
assert.strictEqual(ids.length, 26);
assert.deepStrictEqual(ids, [
  "G01", "G02", "G03", "G04", "G05", "G06", "G07", "G08",
  "G09", "G10", "G11", "G12", "G13", "G14", "G15", "G16",
  "G17", "G18", "G19", "G20", "G21", "G22", "G23", "G24",
  "G25", "G26"
]);

// 2. G02 shakeIsAttack is false.
assert.strictEqual(rows[1].shakeIsAttack, false);

// 3. G15 ritualSeconds deepEquals { status: "OPEN" }. barricadeSeconds deepEquals { status: "OPEN" }.
// Neither has value 5 or 10. reviveSeconds and bagOpenSeconds are { value: 3, status: "LOCKED" }.
assert.deepStrictEqual(rows[14].ritualSeconds, { status: "OPEN" });
assert.deepStrictEqual(rows[14].barricadeSeconds, { status: "OPEN" });
assert.deepStrictEqual(rows[14].reviveSeconds, { value: 3, status: "LOCKED" });
assert.deepStrictEqual(rows[14].bagOpenSeconds, { value: 3, status: "LOCKED" });

// 4. G16 palm deepEquals { value: "right-palm-up", status: "LOCKED" }.
assert.deepStrictEqual(rows[15].palm, { value: "right-palm-up", status: "LOCKED" });

// 5. G23 button deepEquals { value: "volume-down", status: "LOCKED" }. G24 button deepEquals { value: "volume-up", status: "LOCKED" }.
assert.deepStrictEqual(rows[22].button, { value: "volume-down", status: "LOCKED" });
assert.deepStrictEqual(rows[23].button, { value: "volume-up", status: "LOCKED" });

// 6. G25 clips is 0, renderHands is false, quickDraw is false.
assert.strictEqual(rows[24].clips, 0);
assert.strictEqual(rows[24].renderHands, false);
assert.strictEqual(rows[24].quickDraw, false);

// 7. gesture("G99") and gesture("nope") deepEqual { status: "OPEN" }.
assert.deepStrictEqual(gesture("G99"), { status: "OPEN" });
assert.deepStrictEqual(gesture("nope"), { status: "OPEN" });

// 8. G05 seconds { value: 2, status: "DRAFT" }. G06 seconds { value: 1, status: "DRAFT" }.
// G13 screenTapCounts false. G18 seconds { value: 3, status: "DRAFT" }.
// G20 spells deepEquals { status: "OPEN" }. G22 reviveSeconds { value: 3, status: "LOCKED" }.
assert.deepStrictEqual(rows[4].seconds, { value: 2, status: "DRAFT" });
assert.deepStrictEqual(rows[5].seconds, { value: 1, status: "DRAFT" });
assert.strictEqual(rows[12].screenTapCounts, false);
assert.deepStrictEqual(rows[17].seconds, { value: 3, status: "DRAFT" });
assert.deepStrictEqual(rows[19].spells, { status: "OPEN" });
assert.deepStrictEqual(rows[21].reviveSeconds, { value: 3, status: "LOCKED" });
