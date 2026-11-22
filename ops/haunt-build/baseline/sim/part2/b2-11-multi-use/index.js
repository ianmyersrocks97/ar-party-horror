module.exports = {
  // tag table state (not on disk - 435-row table absent)
  tagTableListed: false,
  tagRows: [],
  retagD229: { id: "D229", tag: "HERB", status: "PROPOSED" },

  // stated counts (not a reconstructed table)
  statedItemCount: 435,
  statedTagged: 301,
  statedUntagged: 134,
  statedRemainUntagged: 133,
  statedCount: 435,
  taggedCount: 301,
  untaggedCount: 134,
  remainingUntagged: 133,

  // proposed (not locked) flags
  holdOutRename: true,
  oneTimeClothesReading: "b",
  hiddenSlotIsWornItem: true,
  garmentConsumed: false,
  kirpanDaggerClass: "PROPOSED",
  kirpanDaggerClassYes: true,
  karaMedallionClass: false,
  thrownRetrievable: "PROPOSED",
  thrownRetrievableYes: true,
  paperWaxMetalStatus: "PROPOSED",
  holdOutRenameStatus: "PROPOSED",
  oneTimeClothesReadingStatus: "PROPOSED",
  hiddenSlotIsWornItemStatus: "PROPOSED",
  garmentConsumedStatus: "PROPOSED",
  kirpanDaggerClassStatus: "PROPOSED",
  karaMedallionClassStatus: "PROPOSED",
  thrownRetrievableStatus: "PROPOSED",
  chestCountPerHauntStatus: "PROPOSED",
  chestCountCapStatus: "PROPOSED",
  chestCountPerHaunt: 10,
  chestCountCap: 20,

  // locked facts
  throwStunSec: 2,
  pickupChannelMs: 3000,
  reviveChannelMs: 3000,
  reviveHealth: 50,
  reviveSanity: 0,
  moonMedicineReviveSanity: null,
  animatedHands: false,
  combatHoldTextUntouched: true,

  // these stay null - do not pick them
  foodTag: null,
  moonMedicineException: null,
  chestCoinsVsAnchor: null,
  chestCoinsVersusAnchor: null,
  gleipnirMaterial: null,
  chalkMaterial: null,
  electronicsSplit: null,
  chestKeyGuarantee: null,
  daggerPickCost: null,
  // new proposed flags
  d229ToHerb: "PROPOSED",
  holdOut: "PROPOSED",
  clothesReadingB: "PROPOSED",
  karaNotMedallionClass: "PROPOSED"
};