import { describe, it } from "node:test";
import { strict as assert } from "node:assert";
import bosses from "./index.js";

const m = bosses;

describe("B2-04 Boss House Rules", () => {
  describe("Locked numbers", () => {
    it("bossHp should be 200", () => {
      assert.strictEqual(m.bossHp, 200);
    });

    it("bossHpSolo should be 100", () => {
      assert.strictEqual(m.bossHpSolo, 100);
    });

    it("bossDamage should be 20", () => {
      assert.strictEqual(m.bossDamage, 20);
    });

    it("gunDamage should be 20", () => {
      assert.strictEqual(m.gunDamage, 20);
    });

    it("stunDamage should be 50", () => {
      assert.strictEqual(m.stunDamage, 50);
    });

    it("stunWindowSec should be 5", () => {
      assert.strictEqual(m.stunWindowSec, 5);
    });

    it("stunDurationSec should be 2", () => {
      assert.strictEqual(m.stunDurationSec, 2);
    });

    it("bossBreakFreeSec should be 1", () => {
      assert.strictEqual(m.bossBreakFreeSec, 1);
    });

    it("animatedHands should be false", () => {
      assert.strictEqual(m.animatedHands, false);
    });

    it("reviveChannelMs should be 3000", () => {
      assert.strictEqual(m.reviveChannelMs, 3000);
    });

    it("bagChannelMs should be 3000", () => {
      assert.strictEqual(m.bagChannelMs, 3000);
    });

    it("killedByDamageAlone should be false", () => {
      assert.strictEqual(m.killedByDamageAlone, false);
    });

    it("winSlotCanOverride should be true", () => {
      assert.strictEqual(m.winSlotCanOverride, true);
    });

    it("minSimultaneousRoles should be 2", () => {
      assert.strictEqual(m.minSimultaneousRoles, 2);
    });
  });

  describe("Proposed HP scaling", () => {
    it("hpScalingStatus should be PROPOSED", () => {
      assert.strictEqual(m.hpScalingStatus, "PROPOSED");
    });

    it("hpByCount should have correct values", () => {
      assert.deepStrictEqual(m.hpByCount, { "2": 140, "3": 170, "5": 200 });
    });
  });

  describe("Null values", () => {
    it("supportingCount should be null", () => {
      assert.strictEqual(m.supportingCount, null);
    });

    it("golemTrigger should be null", () => {
      assert.strictEqual(m.golemTrigger, null);
    });

    it("fellWindowDecision should be null", () => {
      assert.strictEqual(m.fellWindowDecision, null);
    });

    it("stunCountsTierOrder should be null", () => {
      assert.strictEqual(m.stunCountsTierOrder, null);
    });

    it("silverStake should be null", () => {
      assert.strictEqual(m.silverStake, null);
    });

    it("circleBreakPenalty should be null", () => {
      assert.strictEqual(m.circleBreakPenalty, null);
    });

    it("babaYagaRole should be null", () => {
      assert.strictEqual(m.babaYagaRole, null);
    });

    it("h902Outcome should be null", () => {
      assert.strictEqual(m.h902Outcome, null);
    });

    it("r3ShopBreaksHold should be null", () => {
      assert.strictEqual(m.r3ShopBreaksHold, null);
    });

    it("r3TimerSec should be null", () => {
      assert.strictEqual(m.r3TimerSec, null);
    });
  });

  describe("Genre sheets", () => {
    it("genres should have length 11", () => {
      assert.strictEqual(m.genres.length, 11);
    });

    it("each genre should have phases as empty array", () => {
      for (const genre of m.genres) {
        assert.strictEqual(genre.phases.length, 0);
      }
    });

    it("each genre should have id H0 through H10", () => {
      const expectedIds = ["H0", "H1", "H2", "H3", "H4", "H5", "H6", "H7", "H8", "H9", "H10"];
      for (let i = 0; i < m.genres.length; i++) {
        assert.strictEqual(m.genres[i].id, expectedIds[i]);
      }
    });

    it("each genre should have canonicalBoss set to the exact canonical phrase", () => {
      const expected = {
        H0: "Minotaur (M01, re-anchored), H0-01",
        H1: "Hulking Brute, Golem-form (M07), H1-02 \"Lay them to rest\"",
        H2: "Shoggoth (M11, shapeless chaos beast anchored in Sumerian chaos / Tiamat), H2-02 \"It comes through\"",
        H3: "M14 insectoid hive queen, H3-01 \"The queen\"",
        H4: "La Llorona / Yūrei weeping woman (M17), H4-01, seance Stage 3 Banish",
        H5: "Demon Lord (M21, Asura / Mara), H5-01, banish ritual at the mirror",
        H6: "M27 hulking werewolf (Lycaon / Fenrir) as the boss form, with M28 mid-transformation werewolf as the traitor player's transforming form, H6-03",
        H7: "Leviathan serpent (M29, Jörmungandr), H7-01 \"The coil closes\"",
        H8: "Golem (H8-01, one big guy) / Pharaoh Mummy (H8-02, boss-sends-waves) / the Flood itself (H8-03, boss-is-a-timer)",
        H9: "Dark sage / god in disguise (M33), H9-01 \"Speak the name\"",
        H10: "Talos, the bronze automaton (M37), H10-01",
      };
      for (const genre of m.genres) {
        assert.strictEqual(genre.canonicalBoss, expected[genre.id], `canonicalBoss mismatch for ${genre.id}`);
      }
    });
  });

  describe("STATUS flags", () => {
    it("simPassClaimed should be false", () => {
      assert.strictEqual(m.simPassClaimed, false);
    });

    it("livePassClaimed should be false", () => {
      assert.strictEqual(m.livePassClaimed, false);
    });
  });
});