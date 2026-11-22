'use strict';

// L-Formation TV-room layout constants (B2-16, USER-LOCKED)
const layout = {
  // Anchors around the TV: mystery box, shop, crafting table in L-formation
  anchors: {
    mysteryBox: 'left',
    shop: 'corner',
    craftingTable: 'right',
    formation: 'L',
    layoutLocked: true,
  },

  // Shop configuration (USER-LOCKED structure + prices)
  tableNextToShop: true,
  hauntFilesPlaceTable: false,
  tvInOneOfThreeRoomsOrStartingHall: true,
  tvRoomSafeByDefault: false,
  shopSlots: 5,
  shopPrices: {
    necklace: 50,
    blessingWater: 30,
    sound: 40,
    weapon: 60,
    healing: 20,
    pricesLocked: true,
  },
  shopWindowMinSec: 120,
  shopWindowMaxSec: 180,
  shopWindowStatus: 'PROPOSED',

  // Second box in TV room
  secondBoxInTvRoom: false,
  secondBoxConfirm: null,

  // Table channels configuration
  tableChannelsSec: [2, 1, 10, 3],
  tableChannelTotalSec: 19,
  tableChannelsLocked: true,

  // Table usability and interrupt
  tableUsableAnyPhase: true,
  tableInterrupt: 'moveAwayOrTakeAHit',

  // Spacing
  anchorSpacingNumber: null,
  spacingIsScanMeasurement: true,

  // Altar in TV room
  altarInTvRoomByDefault: null,

  // Follows shop access
  tableFollowsShopAccess: null,
  boxFollowsShopAccess: null,

  // Animated hands
  animatedHands: false,

  // Pass claimed flags
  simPassClaimed: false,
  livePassClaimed: false,
};

module.exports = layout;