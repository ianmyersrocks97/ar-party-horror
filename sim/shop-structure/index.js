const slots = ["necklace", "blessingWater", "sound", "weapon", "healing"].map((name) => ({
  name,
  status: "LOCKED",
}));

const state = {
  slots,
  ownReligionGuaranteed: false,
  lightSlot: false,
  maxLiquids: { value: 2, status: "DRAFT" },
};

module.exports = {
  slots,
  rotate({ round, weaponId }) {
    state.slots[3].weaponId = weaponId;
    return state;
  },
  price() {
    return {
      status: "LOCKED",
      prices: {
        necklace: 50,
        blessingWater: 30,
        sound: 40,
        weapon: 60,
        healing: 20,
      },
      sum: 200,
    };
  },
  blessingEffect() {
    return { health: 30, sanity: 20, clearCurses: 1, status: "DRAFT" };
  },
  ownReligionGuaranteed: () => state.ownReligionGuaranteed,
  lightSlot: () => state.lightSlot,
  cadence: "each round",
  maxLiquids: () => ({ value: 2, status: "DRAFT" }),
};