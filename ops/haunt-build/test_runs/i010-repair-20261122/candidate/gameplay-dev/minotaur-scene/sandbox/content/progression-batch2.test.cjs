'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const crypto = require('node:crypto');
const path = require('node:path');
const batch = require('./profession-tiers-batch2.json');

const expected = {
  2: ['Basement Boy', [[0.9,10],[0.8,20],[0.7,30]]],
  3: ['Absent Father', [[1,10],[2,20],[3,30]]],
  7: ['Grandmother', [[10,1],[20,2],[30,3]]],
  8: ['Grandfather', [[10,0,10],[20,10,10],[30,20,10]]],
  9: ['Teenager', [[1,10],[2,20],[3,30]]],
  10: ['College Student', [[10,0],[20,0],[30,30]]],
  12: ['Foster Parent', [[50,10],[50,20],[50,30]]],
  13: ['Barista', [[0.9,10,0],[0.8,20,0],[0.7,30,10]]],
  15: ['Bar Tender', [[1,0],[2,0],[3,10]]],
  16: ['Waiter / Waitress', [[1,0,0],[1,1,0],[1,1,30]]],
  17: ['Cashier', [[10,0],[20,0],[30,1]]],
  18: ['Mailman', [[0.9,0],[0.8,0],[0.7,1]]],
  19: ['Delivery Driver', [[1,0],[2,0],[3,1]]],
  20: ['Hairdresser', [[0.1,0],[0.2,0],[0.3,1]]],
  25: ['Librarian', [[1,10],[2,20],[3,30]]]
};

function sourceSection(heading) {
  const sourcePath = path.resolve(__dirname, '../../../full-roster-20261121/Item Buff Table and Profession Passives.md');
  const text = fs.readFileSync(sourcePath, 'utf8');
  const start = text.indexOf(heading);
  assert.notEqual(start, -1, `source heading missing: ${heading}`);
  const next = text.slice(start + heading.length).search(/^## \d+\./m);
  return next < 0 ? text.slice(start) : text.slice(start, start + heading.length + next);
}

test('all P-002 records match independent source-defined tier values', () => {
  assert.equal(batch.professions.length, 15);
  assert.equal(batch.professions.reduce((n, p) => n + p.tiers.length, 0), 45);
  for (const p of batch.professions) {
    const id = Number(p.id.slice('profession-'.length));
    const [name, rows] = expected[id];
    assert.equal(p.name, name);
    assert.equal(p.tiers.length, 3);
    for (const [index, tier] of p.tiers.entries()) {
      assert.equal(tier.tier, index + 1);
      assert.equal(tier.status, 'PENDING_DEPENDENCY');
      assert.ok(tier.requires.length > 0);
      let actual;
      switch (id) {
        case 2: actual = [tier.effects.darknessSanityDamageMultiplier, tier.effects.darkAnchorVisibilityMeters]; break;
        case 3: actual = [tier.effects.abilityUses, tier.effects.vanishSeconds]; break;
        case 7: actual = [tier.effects.otherFoodHealthBonus, tier.effects.abilityUses]; break;
        case 8: actual = [tier.effects.selfSanity, tier.effects.roomSanity || 0, tier.effects.holdStillSeconds]; break;
        case 9: actual = [tier.effects.abilityUses, tier.effects.stareSeconds]; break;
        case 10: actual = [tier.effects.genericItemRestoreBonus, tier.effects.abilitySanity || 0]; break;
        case 12: actual = [tier.effects.reviveHealth, tier.effects.reviveSanity]; break;
        case 13: actual = [tier.effects.channelDurationMultiplier, tier.effects.durationSeconds, tier.effects.sanityOnTrigger || 0]; break;
        case 15: actual = [tier.effects.abilityUses, tier.effects.drinkHealingBonus || 0]; break;
        case 16: actual = [Number(tier.effects.marksSearchedRooms), Number(tier.effects.marksSearchedItemAnchors || false), tier.effects.monsterPingVisibilitySeconds || 0]; break;
        case 17: actual = [tier.effects.itemSaleBonusCoins, tier.effects.abilityUses || 0]; break;
        case 18: actual = [tier.effects.visitedRoomChannelDurationMultiplier, Number(tier.effects.ignoresHouseEventChannelPenalty || false)]; break;
        case 19: actual = [tier.effects.abilityUses, Number(tier.effects.showsFastestObjectiveRoute || false)]; break;
        case 20: actual = [tier.effects.attackHitChanceBonus, tier.effects.abilityUses || 0]; break;
        case 25: actual = [tier.effects.abilityUses, tier.effects.durationSeconds]; break;
      }
      assert.deepEqual(actual, rows[index], `${p.id} T${tier.tier}`);
    }
  }
});

test('section hashes and effect excerpts are tied to the authoritative Markdown', () => {
  for (const p of batch.professions) {
    const section = sourceSection(p.source.heading);
    const hash = crypto.createHash('sha256').update(section, 'utf8').digest('hex');
    assert.equal(hash, p.source.sha256, p.id);
    for (const tier of p.tiers) {
      assert.ok(section.includes(tier.sourceText), `${p.id} T${tier.tier} excerpt absent from hashed section`);
      if (tier.sourceTextSecondary) assert.ok(section.includes(tier.sourceTextSecondary), `${p.id} T${tier.tier} second excerpt absent from hashed section`);
    }
  }
});

test('unsupported mechanics remain pending with named dependencies, never playable', () => {
  assert.ok(batch.professions.every(p => p.tiers.every(t => t.status !== 'IMPLEMENTED' && t.status === 'PENDING_DEPENDENCY')));
  const required = [
    [2, 'darkness-specific sanity-damage hook'], [3, 'monster target tracking/last-known-position state'],
    [7, 'scold ability target and monster pushback event'], [8, 'interruptible 10-second rest action'],
    [9, 'monster chase/attention state'], [10, 'generic item restoration hook covering food, medicine, and battery effects'],
    [12, 'revive-completion modifier hook'], [13, 'timed channel-duration modifier'], [15, 'authoritative player-truth query'],
    [16, 'per-player search history'], [17, 'TV item-sale transaction hook'], [18, 'visited-room channel-duration hook'],
    [19, 'special move action and movement noise suppression'], [20, 'attack hit-resolution modifier'],
    [25, 'room noise event and monster ping filter']
  ];
  for (const [id, dependency] of required) {
    const p = batch.professions.find(x => x.id === `profession-${id}`);
    assert.ok(p.tiers.some(t => t.requires.includes(dependency)), `missing dependency for profession-${id}`);
  }
});
