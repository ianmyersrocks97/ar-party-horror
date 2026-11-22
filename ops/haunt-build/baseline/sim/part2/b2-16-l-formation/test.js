import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import layout from './index.js';

describe('B2-16 L-Formation Layout', () => {
  describe('anchors', () => {
    it('mysteryBox should be "left"', () => {
      assert.strictEqual(layout.anchors.mysteryBox, 'left');
    });

    it('shop should be "corner"', () => {
      assert.strictEqual(layout.anchors.shop, 'corner');
    });

    it('craftingTable should be "right"', () => {
      assert.strictEqual(layout.anchors.craftingTable, 'right');
    });

    it('formation should be "L"', () => {
      assert.strictEqual(layout.anchors.formation, 'L');
    });

    it('layoutLocked should be true', () => {
      assert.strictEqual(layout.anchors.layoutLocked, true);
    });
  });

  describe('table next to shop', () => {
    it('tableNextToShop should be true', () => {
      assert.strictEqual(layout.tableNextToShop, true);
    });
  });

  describe('haunt files place table', () => {
    it('hauntFilesPlaceTable should be false', () => {
      assert.strictEqual(layout.hauntFilesPlaceTable, false);
    });
  });

  describe('TV room', () => {
    it('tvInOneOfThreeRoomsOrStartingHall should be true', () => {
      assert.strictEqual(layout.tvInOneOfThreeRoomsOrStartingHall, true);
    });

    it('tvRoomSafeByDefault should be false', () => {
      assert.strictEqual(layout.tvRoomSafeByDefault, false);
    });
  });

  describe('shop configuration', () => {
    it('shopSlots should be 5', () => {
      assert.strictEqual(layout.shopSlots, 5);
    });

    it('shopPrices should have correct values', () => {
      assert.strictEqual(layout.shopPrices.necklace, 50);
      assert.strictEqual(layout.shopPrices.blessingWater, 30);
      assert.strictEqual(layout.shopPrices.sound, 40);
      assert.strictEqual(layout.shopPrices.weapon, 60);
      assert.strictEqual(layout.shopPrices.healing, 20);
    });

    it('shopPricesLocked should be true', () => {
      assert.strictEqual(layout.shopPrices.pricesLocked, true);
    });
  });

  describe('shop window', () => {
    it('shopWindowMinSec should be 120', () => {
      assert.strictEqual(layout.shopWindowMinSec, 120);
    });

    it('shopWindowMaxSec should be 180', () => {
      assert.strictEqual(layout.shopWindowMaxSec, 180);
    });

    it('shopWindowStatus should be "PROPOSED"', () => {
      assert.strictEqual(layout.shopWindowStatus, 'PROPOSED');
    });
  });

  describe('second box in TV room', () => {
    it('secondBoxInTvRoom should be false', () => {
      assert.strictEqual(layout.secondBoxInTvRoom, false);
    });

    it('secondBoxConfirm should be null', () => {
      assert.strictEqual(layout.secondBoxConfirm, null);
    });
  });

  describe('table channels', () => {
    it('tableChannelsSec should be [2, 1, 10, 3]', () => {
      assert.deepStrictEqual(layout.tableChannelsSec, [2, 1, 10, 3]);
    });

    it('tableChannelTotalSec should be 19', () => {
      assert.strictEqual(layout.tableChannelTotalSec, 19);
    });

    it('tableChannelsLocked should be true', () => {
      assert.strictEqual(layout.tableChannelsLocked, true);
    });
  });

  describe('table usability', () => {
    it('tableUsableAnyPhase should be true', () => {
      assert.strictEqual(layout.tableUsableAnyPhase, true);
    });

    it('tableInterrupt should be "moveAwayOrTakeAHit"', () => {
      assert.strictEqual(layout.tableInterrupt, 'moveAwayOrTakeAHit');
    });
  });

  describe('spacing', () => {
    it('anchorSpacingNumber should be null', () => {
      assert.strictEqual(layout.anchorSpacingNumber, null);
    });

    it('spacingIsScanMeasurement should be true', () => {
      assert.strictEqual(layout.spacingIsScanMeasurement, true);
    });
  });

  describe('altar in TV room', () => {
    it('altarInTvRoomByDefault should be null', () => {
      assert.strictEqual(layout.altarInTvRoomByDefault, null);
    });
  });

  describe('follows shop access', () => {
    it('tableFollowsShopAccess should be null', () => {
      assert.strictEqual(layout.tableFollowsShopAccess, null);
    });

    it('boxFollowsShopAccess should be null', () => {
      assert.strictEqual(layout.boxFollowsShopAccess, null);
    });
  });

  describe('animated hands', () => {
    it('animatedHands should be false', () => {
      assert.strictEqual(layout.animatedHands, false);
    });
  });

  describe('STATUS.json flags', () => {
    it('simPassClaimed should be false', () => {
      assert.strictEqual(layout.simPassClaimed, false);
    });

    it('livePassClaimed should be false', () => {
      assert.strictEqual(layout.livePassClaimed, false);
    });
  });
});