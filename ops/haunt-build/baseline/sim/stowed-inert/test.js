import { test, assert } from "node:test";
import { strict as assertStrict } from "node:assert/strict";
import index from "./index.js";
test("bag weapon", () => { const result = index.holdState({ location: "bag", kind: "weapon", equipElapsed: 1 }); assertStrict.equal(result.protects, false); assertStrict.equal(result.blocks, false); assertStrict.equal(result.canAttack, false); });
test("bag shield", () => { const result = index.holdState({ location: "bag", kind: "shield" }); assertStrict.equal(result.blocks, false); assertStrict.equal(result.protects, false); });
test("hand weapon before 1 second", () => { const result = index.holdState({ location: "hand", kind: "weapon", equipElapsed: 0 }); assertStrict.equal(result.canAttack, false); });
test("hand weapon at 1 second", () => { const result = index.holdState({ location: "hand", kind: "weapon", equipElapsed: 1 }); assertStrict.equal(result.canAttack, true); });
test("hand shield", () => { const result = index.holdState({ location: "hand", kind: "shield" }); assertStrict.equal(result.blocks, true); });
test("equip time DRAFT", () => { const result = index.holdState({ location: "hand", kind: "weapon", equipElapsed: 1 }); assertStrict.deepEqual(result.equipSeconds, { value: 1, status: "DRAFT" }); });
