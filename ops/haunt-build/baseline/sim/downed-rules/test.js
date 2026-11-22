import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { evaluateParty, revive } from './index.js';

describe('evaluateParty', () => {
  describe('downed during haunt', () => {
    it('one of two players downed during haunt, hauntLose false, is not a dead party', () => {
      const { dead, players } = evaluateParty(
        [{ id: 1, health: 0, sanity: 1 }, { id: 2, health: 20, sanity: 1 }],
        { phase: 'haunt', hauntLose: false }
      );
      assert.strictEqual(dead, false);
      assert.strictEqual(players[0].downed, true);
      assert.strictEqual(players[0].canMove, false);
      assert.strictEqual(players[0].canAttack, false);
      assert.strictEqual(players[0].canUseItems, false);
      assert.strictEqual(players[1].downed, false);
      assert.strictEqual(players[1].canMove, true);
      assert.strictEqual(players[1].canAttack, true);
      assert.strictEqual(players[1].canUseItems, true);
      assert.strictEqual(players[0].side, 'player');
      assert.strictEqual(players[1].side, 'player');
    });
  });

  describe('both at health 0 during pre-haunt', () => {
    it('is not dead, even if hauntLose is true', () => {
      const { dead, players } = evaluateParty(
        [{ id: 1, health: 0, sanity: 1 }, { id: 2, health: 0, sanity: 1 }],
        { phase: 'pre-haunt', hauntLose: true }
      );
      assert.strictEqual(dead, false);
      assert.strictEqual(players[0].side, 'player');
      assert.strictEqual(players[1].side, 'player');
    });
  });

  describe('both at health 0 during haunt', () => {
    it('is dead. Each side is haunt.', () => {
      const { dead, players } = evaluateParty(
        [{ id: 1, health: 0, sanity: 1 }, { id: 2, health: 0, sanity: 1 }],
        { phase: 'haunt', hauntLose: false }
      );
      assert.strictEqual(dead, true);
      assert.strictEqual(players[0].side, 'haunt');
      assert.strictEqual(players[1].side, 'haunt');
    });
  });

  describe('hauntLose true with a healthy player during haunt', () => {
    it('is dead. That player\'s side is haunt. A healthy player can still move, attack, and use items.', () => {
      const { dead, players } = evaluateParty(
        [{ id: 1, health: 20, sanity: 1 }, { id: 2, health: 0, sanity: 1 }],
        { phase: 'haunt', hauntLose: true }
      );
      assert.strictEqual(dead, true);
      assert.strictEqual(players[0].side, 'haunt');
      assert.strictEqual(players[0].canMove, true);
      assert.strictEqual(players[0].canAttack, true);
      assert.strictEqual(players[0].canUseItems, true);
      assert.strictEqual(players[1].side, 'haunt');
    });
  });
});

describe('revive', () => {
  describe('revive of a downed player', () => {
    it('with sanity 0 returns changed true, health 50, sanity 0, and status DRAFT', () => {
      const result = revive({ id: 1, health: 0, sanity: 0 });
      assert.strictEqual(result.changed, true);
      assert.strictEqual(result.id, 1);
      assert.strictEqual(result.health, 50);
      assert.strictEqual(result.sanity, 0);
      assert.strictEqual(result.status, 'DRAFT');
    });
  });

  describe('revive of a healthy player', () => {
    it('returns changed false and does not change that player\'s health or sanity. No DRAFT status on that result.', () => {
      const result = revive({ id: 1, health: 20, sanity: 1 });
      assert.strictEqual(result.changed, false);
    });
  });
});

describe('evaluateParty hitPenalty', () => {
  it('panicked player hitPenalty deep-equals { value: 20, status: DRAFT }', () => {
    const { players } = evaluateParty(
      [{ id: 1, health: 20, sanity: 0 }],
      { phase: 'player', hauntLose: false }
    );
    assert.deepStrictEqual(players[0].hitPenalty, { value: 20, status: 'DRAFT' });
  });

  it('calm player hitPenalty is null', () => {
    const { players } = evaluateParty(
      [{ id: 1, health: 20, sanity: 1 }],
      { phase: 'player', hauntLose: false }
    );
    assert.strictEqual(players[0].hitPenalty, null);
  });
});
