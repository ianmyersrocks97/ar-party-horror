import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import index from './index.js';

const profData = {
  professions: index.professions,
  binocularsOwners: index.binocularsOwners,
  folded: index.folded,
  assetsDownloaded: index.assetsDownloaded,
  openLocks: index.openLocks,
  pawnShopMerchantDuringRound: index.pawnShopMerchantDuringRound,
  excludedAssets: index.excludedAssets
};

describe('B2-18 Professions - index.js', () => {
  describe('professions array', () => {
    it('should have exactly 5 professions', () => {
      assert.strictEqual(profData.professions.length, 5);
    });

    it('each profession should have status PROPOSED', () => {
      const profs = profData.professions;
      for (const p of profs) {
        assert.strictEqual(p.status, 'PROPOSED', `Profession ${p.id} should have status PROPOSED`);
      }
    });

    it('no profession should have status LOCKED', () => {
      const profs = profData.professions;
      for (const p of profs) {
        assert.notStrictEqual(p.status, 'LOCKED', `Profession ${p.id} should not be LOCKED`);
      }
    });

    it('each profession should have id 101-105', () => {
      const profs = profData.professions;
      const ids = profs.map(p => p.id);
      const expected = [101, 102, 103, 104, 105];
      for (let i = 0; i < 5; i++) {
        assert.strictEqual(ids[i], expected[i], `Profession ${i+1} should have id ${expected[i]}`);
      }
    });

    it('each profession should have newGesture false', () => {
      const profs = profData.professions;
      for (const p of profs) {
        assert.strictEqual(p.newGesture, false, `Profession ${p.id} should have newGesture false`);
      }
    });

    it('each profession should have movementBuff false', () => {
      const profs = profData.professions;
      for (const p of profs) {
        assert.strictEqual(p.movementBuff, false, `Profession ${p.id} should have movementBuff false`);
      }
    });

    it('each profession should have secondHeldProp null', () => {
      const profs = profData.professions;
      for (const p of profs) {
        assert.strictEqual(p.secondHeldProp, null, `Profession ${p.id} should have secondHeldProp null`);
      }
    });

    it('each profession should have cgHands false', () => {
      const profs = profData.professions;
      for (const p of profs) {
        assert.strictEqual(p.cgHands, false, `Profession ${p.id} should have cgHands false`);
      }
    });

    it('each profession should have correct slot C103-C107', () => {
      const profs = profData.professions;
      const expectedSlots = ['C103', 'C104', 'C105', 'C106', 'C107'];
      for (let i = 0; i < 5; i++) {
        assert.strictEqual(profs[i].slot, expectedSlots[i], `Profession should have slot ${expectedSlots[i]}`);
      }
    });
  });

  describe('profession-specific data', () => {
    it('101 Exterminator (C103) should have correct passive', () => {
      const p = profData.professions.find(p => p.id === 101);
      assert.strictEqual(p.passive, 'Bug Spray — spray your room, swarm leaves 10s (T1, 1×/haunt) / 20s (T2, 2×) / 30s + one nest destroyed (T3, 3×)');
    });

    it('102 Lifeguard (C104) should have correct passive', () => {
      const p = profData.professions.find(p => p.id === 102);
      assert.strictEqual(p.passive, 'Whistle Stop — blow the whistle while the monster chases a teammate, it chases YOU for 10s (T1, 1×/haunt) / 20s (T2, 2×) / 30s + rescued teammate +10 Sanity (T3, 3×)');
    });

    it('103 Zookeeper (C105) should have correct passive', () => {
      const p = profData.professions.find(p => p.id === 103);
      assert.strictEqual(p.passive, 'Enclosure — shut a supporting monster in the room it is in, it cannot leave for 10s (T1, 1×/haunt) / 20s (T2, 2×) / 30s + it cannot make noise (T3, 3×)');
    });

    it('104 Park Ranger (C106) should have correct passive', () => {
      const p = profData.professions.find(p => p.id === 104);
      assert.strictEqual(p.passive, 'Trail Signs — ask the Director which room the monster will enter next (T1, 1×/round) / + pace (T2, 2×) / + pace + 10s early warning (T3, 3×)');
    });

    it('105 Pawn Shop Owner (C107) should have correct passive', () => {
      const p = profData.professions.find(p => p.id === 105);
      assert.strictEqual(p.passive, 'We Buy Anything — pawned items sell for +10 coins (T1) / +20 (T2) / +30 + one spent item pawned for 10 coins (T3), on top of the locked pawn formula (50% ↓10 + spent 10 flat + gold +10)');
    });
  });

  describe('AR held props', () => {
    it('101 Exterminator should have spray bottle as AR held prop', () => {
      const p = profData.professions.find(p => p.id === 101);
      assert.strictEqual(p.arHeldProp, 'spray bottle');
    });

    it('102 Lifeguard should have whistle on lanyard as AR held prop', () => {
      const p = profData.professions.find(p => p.id === 102);
      assert.strictEqual(p.arHeldProp, 'whistle on lanyard');
    });

    it('103 Zookeeper should have key ring as AR held prop', () => {
      const p = profData.professions.find(p => p.id === 103);
      assert.strictEqual(p.arHeldProp, 'key ring');
    });

    it('104 Park Ranger should have compass as AR held prop', () => {
      const p = profData.professions.find(p => p.id === 104);
      assert.strictEqual(p.arHeldProp, 'compass');
    });

    it('105 Pawn Shop Owner should have jeweller\'s loupe as AR held prop', () => {
      const p = profData.professions.find(p => p.id === 105);
      assert.strictEqual(p.arHeldProp, "jeweller's loupe");
    });
  });

  describe('top-level constants', () => {
    it('binocularsOwners should have correct values', () => {
      const owners = profData.binocularsOwners;
      assert.strictEqual(owners.zookeeper, 'national-park');
      assert.strictEqual(owners.ranger, 'german-6x30');
      assert.strictEqual(owners.status, 'PROPOSED');
    });

    it('folded should be false', () => {
      assert.strictEqual(profData.folded, false);
    });

    it('assetsDownloaded should be 0', () => {
      assert.strictEqual(profData.assetsDownloaded, 0);
    });

    it('openLocks should be array of 6 with selected null', () => {
      const locks = profData.openLocks;
      assert.strictEqual(locks.length, 6);
      for (const lock of locks) {
        assert.strictEqual(lock.selected, null, `Lock ${lock.id} should have selected null`);
      }
    });

    it('pawnShopMerchantDuringRound should be false', () => {
      assert.strictEqual(profData.pawnShopMerchantDuringRound, false);
    });

    it('excludedAssets should include Tropical Pith Helmet and Suushimi binoculars', () => {
      const excluded = profData.excludedAssets;
      assert.strictEqual(excluded.includes('Tropical Pith Helmet'), true);
      assert.strictEqual(excluded.includes('Suushimi binoculars'), true);
    });
  });
});