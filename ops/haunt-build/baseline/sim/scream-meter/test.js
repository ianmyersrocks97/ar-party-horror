import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { preHaunt, record, log, reset, preHauntLength, fadeMinutes } from "./index.js";

const SAFE = ["S-01", "S-02", "S-03", "S-04", "S-05", "S-06", "S-07", "S-08"];

describe("scream-meter", () => {
  beforeEach(() => {
    reset();
  });

  describe("preHaunt()", () => {
    it("returns { attracts: false, ping: false, announced: false }", () => {
      const result = preHaunt();
      assert.deepStrictEqual(result, { attracts: false, ping: false, announced: false });
    });
  });

  describe("record()", () => {
    it("kid tier any step returns no attract, announced, momOnly, waller, fadeApplied", () => {
      const result = record({ step: "S-05", tier: "kid" });
      assert.deepStrictEqual(result, {
        attracts: false,
        announced: false,
        momOnly: true,
        waller: false,
        fadeApplied: false,
      });
    });

    it("S-01 through S-08: attracts false, announced false, no log row", () => {
      for (const step of SAFE) {
        const result = record({ step, tier: "adult" });
        assert.deepStrictEqual(result, { attracts: false, announced: false });
      }
      assert.deepStrictEqual(log(), []);
    });

    it("a near name such as S-011 stays OPEN and does not log", () => {
      const result = record({ step: "S-011", tier: "adult" });
      assert.deepStrictEqual(result, { status: "OPEN" });
      assert.deepStrictEqual(log(), []);
    });

    it("S-09: attracts true, announced false, appends one log row", () => {
      reset();
      const result = record({ step: "S-09", tier: "adult" });
      assert.deepStrictEqual(result, { attracts: true, announced: false });
      assert.deepStrictEqual(log(), [{ step: "S-09", attracts: true, announced: false }]);
    });

    it("S-10: attracts true, announced false, appends one log row", () => {
      reset();
      const result = record({ step: "S-10", tier: "adult" });
      assert.deepStrictEqual(result, { attracts: true, announced: false });
      assert.deepStrictEqual(log(), [{ step: "S-10", attracts: true, announced: false }]);
    });

    it("second S-09 appends a second row", () => {
      reset();
      record({ step: "S-09", tier: "adult" });
      record({ step: "S-09", tier: "adult" });
      assert.deepStrictEqual(log(), [
        { step: "S-09", attracts: true, announced: false },
        { step: "S-09", attracts: true, announced: false },
      ]);
    });

    it("kid never attracts and never logs", () => {
      const onFlip = record({ step: "S-09", tier: "kid" });
      assert.deepStrictEqual(onFlip, {
        attracts: false,
        announced: false,
        momOnly: true,
        waller: false,
        fadeApplied: false,
      });
      record({ step: "S-10", tier: "kid" });
      assert.deepStrictEqual(log(), []);
    });

    it("any other step returns { status: 'OPEN' }", () => {
      reset();
      const result = record({ step: "S-15", tier: "adult" });
      assert.deepStrictEqual(result, { status: "OPEN" });
    });
  });

  describe("no announcement string", () => {
    it("no announcement string is returned or logged", () => {
      const flip = record({ step: "S-09", tier: "adult" });
      const safe = record({ step: "S-05", tier: "adult" });
      const early = preHaunt();
      for (const row of [flip, safe, early, ...log()]) {
        assert.equal(row.announcement, undefined);
        assert.notEqual(typeof row.announced, "string");
      }
      assert.equal(flip.announced, false);
      assert.equal(safe.announced, false);
      assert.equal(preHauntLength, null);
      assert.equal(fadeMinutes, null);
    });
  });
});