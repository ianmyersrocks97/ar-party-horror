const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const config = require("./index.js");

describe("AR-Party-Horror config", () => {
  // tag table
  it("tagTableListed should be false", () => {
    assert.strictEqual(config.tagTableListed, false);
  });
  it("tagRows should be empty", () => {
    assert.strictEqual(config.tagRows.length, 0);
  });

  // stated counts
  it("statedItemCount should be 435", () => {
    assert.strictEqual(config.statedItemCount, 435);
  });
  it("statedTagged should be 301", () => {
    assert.strictEqual(config.statedTagged, 301);
  });
  it("statedUntagged should be 134", () => {
    assert.strictEqual(config.statedUntagged, 134);
  });
  it("statedRemainUntagged should be 133", () => {
    assert.strictEqual(config.statedRemainUntagged, 133);
  });
  it("statedCount should be 435", () => {
    assert.strictEqual(config.statedCount, 435);
  });
  it("taggedCount should be 301", () => {
    assert.strictEqual(config.taggedCount, 301);
  });
  it("untaggedCount should be 134", () => {
    assert.strictEqual(config.untaggedCount, 134);
  });
  it("remainingUntagged should be 133", () => {
    assert.strictEqual(config.remainingUntagged, 133);
  });

  // proposed flags (not locked)
  it("kirpanDaggerClass should be PROPOSED", () => {
    assert.strictEqual(config.kirpanDaggerClass, "PROPOSED");
  });
  it("kirpanDaggerClassYes should be true", () => {
    assert.strictEqual(config.kirpanDaggerClassYes, true);
  });
  it("thrownRetrievable should be PROPOSED", () => {
    assert.strictEqual(config.thrownRetrievable, "PROPOSED");
  });
  it("thrownRetrievableYes should be true", () => {
    assert.strictEqual(config.thrownRetrievableYes, true);
  });
  it("holdOutRename should be true", () => {
    assert.strictEqual(config.holdOutRename, true);
  });
  it("oneTimeClothesReading should be 'b'", () => {
    assert.strictEqual(config.oneTimeClothesReading, "b");
  });
  it("clothesReadingB should be PROPOSED", () => {
    assert.strictEqual(config.clothesReadingB, "PROPOSED");
  });
  it("hiddenSlotIsWornItem should be true", () => {
    assert.strictEqual(config.hiddenSlotIsWornItem, true);
  });
  it("garmentConsumed should be false", () => {
    assert.strictEqual(config.garmentConsumed, false);
  });
  it("karaMedallionClass should be false", () => {
    assert.strictEqual(config.karaMedallionClass, false);
  });
  it("karaNotMedallionClass should be PROPOSED", () => {
    assert.strictEqual(config.karaNotMedallionClass, "PROPOSED");
  });
  it("paperWaxMetalStatus should be PROPOSED", () => {
    assert.strictEqual(config.paperWaxMetalStatus, "PROPOSED");
  });
  it("chestCountPerHaunt should be 10", () => {
    assert.strictEqual(config.chestCountPerHaunt, 10);
  });
  it("chestCountCap should be 20", () => {
    assert.strictEqual(config.chestCountCap, 20);
  });

  // locked facts
  it("throwStunSec should be 2", () => {
    assert.strictEqual(config.throwStunSec, 2);
  });
  it("pickupChannelMs should be 3000", () => {
    assert.strictEqual(config.pickupChannelMs, 3000);
  });
  it("reviveChannelMs should be 3000", () => {
    assert.strictEqual(config.reviveChannelMs, 3000);
  });
  it("reviveHealth should be 50", () => {
    assert.strictEqual(config.reviveHealth, 50);
  });
  it("reviveSanity should be 0", () => {
    assert.strictEqual(config.reviveSanity, 0);
  });
  it("animatedHands should be false", () => {
    assert.strictEqual(config.animatedHands, false);
  });
  it("combatHoldTextUntouched should be true", () => {
    assert.strictEqual(config.combatHoldTextUntouched, true);
  });

  // null values should be null
  it("foodTag should be null", () => {
    assert.strictEqual(config.foodTag, null);
  });
  it("moonMedicineException should be null", () => {
    assert.strictEqual(config.moonMedicineException, null);
  });
  it("chestCoinsVsAnchor should be null", () => {
    assert.strictEqual(config.chestCoinsVsAnchor, null);
  });
  it("chestCoinsVersusAnchor should be null", () => {
    assert.strictEqual(config.chestCoinsVersusAnchor, null);
  });
  it("gleipnirMaterial should be null", () => {
    assert.strictEqual(config.gleipnirMaterial, null);
  });
  it("chalkMaterial should be null", () => {
    assert.strictEqual(config.chalkMaterial, null);
  });
  it("electronicsSplit should be null", () => {
    assert.strictEqual(config.electronicsSplit, null);
  });
  it("chestKeyGuarantee should be null", () => {
    assert.strictEqual(config.chestKeyGuarantee, null);
  });
  it("daggerPickCost should be null", () => {
    assert.strictEqual(config.daggerPickCost, null);
  });

  // retagD229
  it("retagD229 id should be D229", () => {
    assert.strictEqual(config.retagD229.id, "D229");
  });
  it("retagD229 tag should be HERB", () => {
    assert.strictEqual(config.retagD229.tag, "HERB");
  });
  it("retagD229 status should be PROPOSED", () => {
    assert.strictEqual(config.retagD229.status, "PROPOSED");
  });

  // new status strings
  it("holdOutRenameStatus should be PROPOSED", () => {
    assert.strictEqual(config.holdOutRenameStatus, "PROPOSED");
  });
  it("holdOut should be PROPOSED", () => {
    assert.strictEqual(config.holdOut, "PROPOSED");
  });
  it("oneTimeClothesReadingStatus should be PROPOSED", () => {
    assert.strictEqual(config.oneTimeClothesReadingStatus, "PROPOSED");
  });
  it("hiddenSlotIsWornItemStatus should be PROPOSED", () => {
    assert.strictEqual(config.hiddenSlotIsWornItemStatus, "PROPOSED");
  });
  it("garmentConsumedStatus should be PROPOSED", () => {
    assert.strictEqual(config.garmentConsumedStatus, "PROPOSED");
  });
  it("kirpanDaggerClassStatus should be PROPOSED", () => {
    assert.strictEqual(config.kirpanDaggerClassStatus, "PROPOSED");
  });
  it("karaMedallionClassStatus should be PROPOSED", () => {
    assert.strictEqual(config.karaMedallionClassStatus, "PROPOSED");
  });
  it("thrownRetrievableStatus should be PROPOSED", () => {
    assert.strictEqual(config.thrownRetrievableStatus, "PROPOSED");
  });
  it("chestCountPerHauntStatus should be PROPOSED", () => {
    assert.strictEqual(config.chestCountPerHauntStatus, "PROPOSED");
  });
  it("chestCountCapStatus should be PROPOSED", () => {
    assert.strictEqual(config.chestCountCapStatus, "PROPOSED");
  });
  it("d229ToHerb should be PROPOSED", () => {
    assert.strictEqual(config.d229ToHerb, "PROPOSED");
  });
});