const assert = require("node:assert/strict");
const { hitChance, critChance, critMultiplier } = require("./index.js");

const { describe, it } = require("node:test");

describe("hitChance", () => {
  it("melee slow normal 0 might", () => {
    assert.deepStrictEqual(
      hitChance({ style: "melee", might: 0, agility: 0, knowledge: 0, monsterClass: "slow", weaponKind: "normal" }),
      { value: 60, status: "DRAFT" }
    );
  });

  it("ranged fast normal 0 agility", () => {
    assert.deepStrictEqual(
      hitChance({ style: "ranged", might: 0, agility: 0, knowledge: 0, monsterClass: "fast", weaponKind: "normal" }),
      { value: 45, status: "DRAFT" }
    );
  });

  it("melee might 20 slow normal clamp", () => {
    assert.deepStrictEqual(
      hitChance({ style: "melee", might: 20, agility: 0, knowledge: 0, monsterClass: "slow", weaponKind: "normal" }),
      { value: 95, status: "DRAFT" }
    );
  });

  it("phase normal returns 5", () => {
    assert.deepStrictEqual(
      hitChance({ style: "melee", might: 0, agility: 0, knowledge: 0, monsterClass: "phase", weaponKind: "normal" }),
      { value: 5, status: "DRAFT" }
    );
  });

  it("phase belief formula then clamp", () => {
    assert.deepStrictEqual(
      hitChance({ style: "melee", might: 0, agility: 0, knowledge: 0, monsterClass: "phase", weaponKind: "belief" }),
      { value: 30, status: "DRAFT" }
    );
  });
});

describe("critChance", () => {
  it("critChance 0", () => {
    assert.deepStrictEqual(critChance(0), { value: 10, status: "DRAFT" });
  });
});

describe("critMultiplier", () => {
  it("critMultiplier value", () => {
    assert.deepStrictEqual(critMultiplier, { value: 2, status: "DRAFT" });
  });
});

describe("weaponTier OPEN", () => {
  it("weaponTier 1 returns OPEN", () => {
    assert.deepStrictEqual(
      hitChance({ style: "melee", might: 0, agility: 0, knowledge: 0, monsterClass: "slow", weaponKind: "normal", weaponTier: 1 }),
      { status: "OPEN" }
    );
  });
});
