'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('./progression.cjs');

const owned = id => P.createProfileProgression({ playerLevel: 1, ownedProfessionIds: [id] });

test('source roster tiers keep exact values for implemented gameplay hooks', () => {
  assert.equal(P.capacity('profession-1', 3), 6);
  assert.equal(P.capacity('profession-100', 2), 4);
  assert.deepEqual(P.healingBonuses('profession-21', 3, { self: true, type: { tags: ['food'] }, health: 20 }), { health: 30, sanity: 0 });
  assert.equal(P.meleeDamage('profession-23', 2, 20), 40);
  assert.equal(P.meleeDamage('profession-21', 3, 20), 30);
  assert.equal(P.sanityDamage('profession-6', 3, 40), 10);
  assert.equal(P.sanityDamage('profession-6', 1, 40, { roomHasBudTender: true, budTenderTier: 2 }), 24);
  assert.deepEqual(P.healingBonuses('profession-62', 3, { self: false, type: { tags: ['food'] }, health: 20, sanity: 10 }), { health: 20, sanity: 10 });
  assert.equal(P.discoveryCoins('profession-69', 3), 30);
  assert.equal(P.sourceEffect('profession-4', 1, 'holdDurationMultiplier'), 0.9);
});

test('P62 T3 gift adds sanity to positive Health-only food or medicine, without self or non-healing bonuses', () => {
  const gift = (tier, input) => P.healingBonuses('profession-62', tier, input);
  const item = { self: false, type: { tags: ['food'] }, health: 30, sanity: 0 };
  assert.deepEqual(gift(1, item), { health: 10, sanity: 0 });
  assert.deepEqual(gift(2, item), { health: 20, sanity: 0 });
  assert.deepEqual(gift(3, item), { health: 20, sanity: 10 });
  assert.deepEqual(gift(3, { ...item, type: { tags: ['medicine'] } }), { health: 20, sanity: 10 });
  assert.deepEqual(gift(3, { ...item, self: true }), { health: 0, sanity: 0 });
  assert.deepEqual(gift(3, { ...item, type: { tags: [] } }), { health: 0, sanity: 0 });
  assert.deepEqual(gift(3, { ...item, health: 0 }), { health: 0, sanity: 0 });
});

test('zero unrelated round reward does not consume later positive reward', () => {
  const state = P.resetRunState('profession-75', 3);
  assert.equal(P.roundStartCoins('profession-75', 3, state, 'r1'), 0);
  assert.equal(P.sanityDamageCoins('profession-75', 3, state, 'r1', 5), 30);
  assert.equal(P.sanityDamageCoins('profession-75', 3, state, 'r1', 5), 0);
});

test('damage, lethal saves, and ability uses consume bounded per-run state', () => {
  const tattoo = P.resetRunState('profession-5', 2);
  assert.deepEqual(P.absorbHealthDamage('profession-5', 2, tattoo, 15), { reduced: 0, absorbed: 15, remaining: 5 });
  assert.deepEqual(P.absorbHealthDamage('profession-5', 2, tattoo, 10), { reduced: 5, absorbed: 5, remaining: 0 });
  const insurance = P.resetRunState('profession-67', 2);
  assert.equal(P.consumeLethalSave('profession-67', 2, insurance, 10, 20).healthAfter, 10);
  assert.equal(P.consumeLethalSave('profession-67', 2, insurance, 10, 20).remaining, 0);
  assert.equal(P.consumeLethalSave('profession-67', 2, insurance, 10, 20), null);
  const ability = P.resetRunState('profession-22', 2);
  assert.equal(P.consumeAbility('profession-22', 2, ability, { target: 'player-b' }).health, 20);
  assert.equal(P.consumeAbility('profession-22', 2, ability).usesRemaining, 0);
  assert.throws(() => P.consumeAbility('profession-22', 2, ability), /exhausted/);
});

test('Grandfather rests stay repeatable through the canonical registry and progression consumer', () => {
  for (const tier of [1, 2, 3]) {
    const effects = P.DATA.professions.find(p => p.id === 'profession-8').tiers[tier - 1].effects;
    assert.equal(effects.repeatable, true);
    assert.equal(Object.hasOwn(effects, 'abilityUses'), false);
    const state = P.resetRunState('profession-8', tier);
    for (let count = 1; count <= 4; count++) {
      const use = P.consumeAbility('profession-8', tier, state);
      assert.equal(use.kind, 'warStoryRest');
      assert.equal(use.repeatable, true);
      assert.equal(use.usesThisWindow, count);
      assert.equal(use.usesRemaining, null);
    }
  }
});

test('passive tier unlocks use player levels, sequential order, and zero EC', () => {
  const id = 'profession-21';
  let profile = owned(id);
  assert.equal(P.canUnlock(profile, id, 2).reason, 'profession-not-played');
  profile = P.markProfessionPlayed(profile, id);
  assert.equal(P.effectTier(profile, id), 1);
  assert.equal(P.canUnlock(profile, id, 2).reason, 'player-level');
  profile.playerLevel = 5;
  assert.deepEqual(P.canUnlock(profile, id, 2), { allowed: true, ecCost: 0 });
  assert.equal(P.effectTier(profile, id), 1);
  assert.throws(() => P.unlockTier(profile, id, 3), /tier-order/);
  profile = P.unlockTier(profile, id, 2);
  assert.equal(P.effectTier(profile, id), 2);
  profile.playerLevel = 10;
  profile = P.unlockTier(profile, id, 3);
  assert.equal(P.effectTier(profile, id), 3);
  assert.throws(() => P.unlockTier(profile, id, 3), /already-unlocked/);
});

test('serialization preserves permanent progression and run resets cannot farm tiers', () => {
  const id = 'profession-69';
  let profile = P.markProfessionPlayed(owned(id), id);
  profile.playerLevel = 5;
  profile = P.unlockTier(profile, id, 2);
  const restored = P.deserializeProgression(P.serializeProgression(profile));
  assert.equal(P.effectTier(restored, id), 2);
  const runA = P.resetRunState(id, 2);
  runA.coinsAwardedThisRun += P.discoveryCoins(id, 2);
  const runB = P.resetRunState(id, 2);
  assert.equal(runB.coinsAwardedThisRun, 0);
  assert.equal(P.effectTier(restored, id), 2);
  assert.equal(P.DATA.professions.length, 105);
  assert.equal(P.DATA.professions.reduce((n, p) => n + p.tiers.length, 0), 315);
});

test('round-limited rewards and abilities grant once per distinct round', () => {
  const investor = P.resetRunState('profession-70', 2);
  assert.equal(P.roundStartCoins('profession-70', 2, investor, 'r1'), 20);
  assert.equal(P.roundStartCoins('profession-70', 2, investor, 'r1'), 0);
  assert.equal(P.roundStartCoins('profession-70', 2, investor, 'r2'), 20);
  const streamer = P.resetRunState('profession-75', 3);
  assert.equal(P.sanityDamageCoins('profession-75', 3, streamer, 'r1', 0), 0);
  assert.equal(P.sanityDamageCoins('profession-75', 3, streamer, 'r1', 5), 30);
  assert.equal(P.sanityDamageCoins('profession-75', 3, streamer, 'r1', 5), 0);
  assert.equal(P.sanityDamageCoins('profession-75', 3, streamer, 'r2', 5), 30);
  const coach = P.resetRunState('profession-94', 3);
  assert.equal(P.consumeAbility('profession-94', 3, coach, { roundKey: 'r1' }).health, 30);
  assert.throws(() => P.consumeAbility('profession-94', 3, coach, { roundKey: 'r1' }), /this round/);
  assert.equal(P.consumeAbility('profession-94', 3, coach, { roundKey: 'r2' }).sanity, 10);
  const athlete = P.resetRunState('profession-97', 3);
  assert.deepEqual(P.lowHealthRecovery('profession-97', 3, athlete, 29), { health: 30, sanity: 10 });
  assert.equal(P.lowHealthRecovery('profession-97', 3, athlete, 20), null);
});

test('expansion specs remain represented as blocked until consuming gameplay exists', () => {
  for (const id of ['profession-101', 'profession-102', 'profession-103', 'profession-104', 'profession-105']) {
    const record = P.DATA.professions.find(p => p.id === id);
    assert.equal(record.tiers.length, 3);
    assert.ok(record.tiers.every(t => t.status === 'blocked' && t.blocked?.length));
  }
  assert.equal(P.sourceEffect('profession-101', 3, 'swarmFleeSeconds'), 30);
  assert.equal(P.sourceEffect('profession-102', 2, 'retargetSeconds'), 20);
  assert.equal(P.sourceEffect('profession-103', 1, 'containSeconds'), 10);
  assert.equal(P.sourceEffect('profession-104', 3, 'warningSeconds'), 10);
  assert.equal(P.sourceEffect('profession-105', 3, 'pawnBonusCoins'), 30);
  assert.deepEqual(P.tierSupport('profession-101', 3).status, 'blocked');
  assert.throws(() => P.modifier('profession-101', 3, 'swarmFleeSeconds'), /not available as a gameplay hook/);
});

test('tampered saves cannot skip prerequisites, ownership, play, or level gates', () => {
  const bad = [
    { playerLevel: 10, ownedProfessionIds: ['profession-21'], playedProfessionIds: ['profession-21'], unlockedTiers: { 'profession-21:T3': 3 } },
    { playerLevel: 4, ownedProfessionIds: ['profession-21'], playedProfessionIds: ['profession-21'], unlockedTiers: { 'profession-21:T1': 1, 'profession-21:T2': 2 } },
    { playerLevel: 1, ownedProfessionIds: [], playedProfessionIds: [], unlockedTiers: { 'profession-21:T1': 1 } }
  ];
  for (const value of bad) assert.throws(() => P.deserializeProgression(JSON.stringify({ schema: 'profession-progression/1', ...value })));
});
