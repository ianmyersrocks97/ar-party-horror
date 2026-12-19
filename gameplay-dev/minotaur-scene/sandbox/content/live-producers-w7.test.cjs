'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const S = require('./storage.cjs');
const { layouts } = require('../contract.cjs');
const { ContentRuntime } = require('./runtime.cjs');
const World = require('./world-runtime.cjs');
const Checkpoints = require('./session-checkpoints.cjs');
const LiveProducers = require('./live-producers.cjs');
const OccultAstral = require('./occult-astral-items.cjs');
const ScienceFringe = require('./science-fringe-items.cjs');
const CommunityEveryday = require('./community-everyday-items.cjs');
const ProfessionWave6a = require('./profession-wave6a.cjs');
const ProfessionWave6b = require('./profession-wave6b.cjs');

function rig({ scenarioId = 'H6-02.light-ritual', classes = {}, tiers = {} } = {}) {
  let now = 50000;
  const room = layouts[0];
  const layout = S.fixture(room);
  const rt = new ContentRuntime({ room, layout, now: () => now });
  rt.join('p1', 'Alice');
  rt.join('p2', 'Bob');
  rt.join('p3', 'Cara');
  for (const [id, classId] of Object.entries(classes)) {
    rt.choose(id, classId);
  }
  let seq = 0;
  const cmd = (actor, type, payload = {}, commandId = `w7-${++seq}`) => rt.command({
    actor,
    commandId,
    generation: rt.state.generation,
    type,
    payload
  });
  for (const [id, tier] of Object.entries(tiers)) {
    if (tier >= 2) {
      cmd(id, 'profile-level', { level: 10 });
      cmd(id, 'unlock-tier', { tier: 2 });
    }
    if (tier >= 3) {
      cmd(id, 'unlock-tier', { tier: 3 });
    }
  }
  const tokens = new Map([
    ['a'.repeat(48), { actor: 'p1', epoch: 1, lastSeen: now }],
    ['b'.repeat(48), { actor: 'p2', epoch: 1, lastSeen: now }],
    ['c'.repeat(48), { actor: 'p3', epoch: 1, lastSeen: now }]
  ]);
  const start = () => rt.start('p1', scenarioId);
  const advance = ms => { now += ms; };
  const grantItem = (actorId, typeId) => {
    const it = Object.values(rt.state.items).find(x => x.typeId === typeId && !x.owner);
    assert.ok(it, `Expected unowned item instance for ${typeId}`);
    it.nodeRole = rt.state.players[actorId].nodeRole;
    rt.acquire(actorId, it.id);
    return it.id;
  };
  return { rt, room, layout, tokens, start, advance, grantItem, cmd, getNow: () => now };
}

test('director-record feeds ScienceFringe (D141), CommunityEveryday (D207/D257/D266), Wave6a Scientist, Wave6b Writer, and OccultAstral slots live with strict redaction, prototype-key rejection, and checkpoint round-trip', () => {
  const { rt, tokens, start, grantItem, cmd, getNow } = rig({
    classes: { p1: 'profession-54', p2: 'profession-83', p3: 'profession-4' },
    tiers: { p1: 3, p2: 3 }
  });

  // World.DEV_COMMANDS stays untouched
  assert.deepEqual(World.DEV_COMMANDS, [
    'movement-mode', 'wear-item', 'unwear-item', 'darkness-on', 'darkness-off', 'apply-status',
    'monster-fixture', 'monster-target', 'monster-cross', 'fake-cue', 'capture', 'scare'
  ]);

  // Rejected before RUNNING without mutating seen cache
  const seenBeforeReady = rt.seen.size;
  assert.throws(
    () => cmd('p1', 'director-record', { target: 'scienceFringe', data: { kind: 'answer', recordId: 'q-pre', text: 'nope' } }),
    /not running/i
  );
  assert.equal(rt.seen.size, seenBeforeReady);

  start();

  // 1. ScienceFringe D141 live
  const secretAnswer = 'SILVER-MIRROR-SECRET-991';
  cmd('p1', 'director-record', {
    target: 'scienceFringe',
    data: { kind: 'answer', recordId: 'q-d141', text: secretAnswer }
  });
  const cansId = grantItem('p1', 'D141');
  cmd('p1', 'use', { itemId: cansId, target: 'question:q-d141' });
  const snapP1 = rt.snapshot('p1');
  const snapP3AfterD141 = rt.snapshot('p3');
  assert.equal(snapP1.players.p1.world.scienceFringe.readings.length, 1);
  assert.equal(snapP1.players.p1.world.scienceFringe.readings[0].text, secretAnswer);
  assert.equal(JSON.stringify(snapP3AfterD141).includes(secretAnswer), false);
  // Release cans so p1 can move later if needed
  cmd('p1', 'use', { itemId: cansId, target: 'release' });

  // 2. CommunityEveryday D207 (weakness), D257 (clue), D266 (machine) live
  const secretWeakness = 'WEAKNESS-BELL-CHIME-772';
  const secretClue = 'CLUE-CELLAR-KEY-883';
  cmd('p1', 'director-record', {
    target: 'communityEveryday',
    data: { kind: 'weakness', recordId: 'w-1', text: secretWeakness }
  });
  cmd('p1', 'director-record', {
    target: 'communityEveryday',
    data: { kind: 'clue', recordId: 'c-1', text: secretClue }
  });
  cmd('p1', 'director-record', {
    target: 'communityEveryday',
    data: { kind: 'machine', recordId: 'm-1', real: false, nodeRole: 'hall' }
  });

  const d207 = grantItem('p3', 'D207');
  cmd('p3', 'use', { itemId: d207, target: 'self' });
  const d257 = grantItem('p3', 'D257');
  cmd('p3', 'use', { itemId: d257, target: 'clue' });
  const d266 = grantItem('p2', 'D266');
  cmd('p2', 'use', { itemId: d266, target: 'machine:m-1' });

  const snapP3 = rt.snapshot('p3');
  const snapP2 = rt.snapshot('p2');
  assert.ok(snapP3.players.p3.world.communityEveryday.readings.some(r => r.text === secretWeakness));
  assert.ok(snapP3.players.p3.world.communityEveryday.readings.some(r => r.text === secretClue));
  assert.equal(JSON.stringify(snapP2).includes(secretWeakness), false);
  assert.equal(JSON.stringify(snapP2).includes(secretClue), false);
  // D266 verdict is public to the whole group by design
  assert.ok(snapP3.players.p3.world.communityEveryday.verdicts.some(v => v.recordId === 'm-1' && v.real === false));

  // 3. Wave6a Scientist (profession-54) Control Group live
  cmd('p1', 'director-record', {
    target: 'wave6aSubject',
    data: { subjectId: 'clue-lab-1', kind: 'clue', real: false, nodeRole: 'hall' }
  });
  cmd('p1', 'ability', { target: 'clue:clue-lab-1' });
  const sciSnapP1 = rt.snapshot('p1');
  const sciSnapP2 = rt.snapshot('p2');
  assert.ok(sciSnapP1.players.p1.world.professionWave6a.privateIntel.some(x => x.kind === 'controlGroupTest' && x.data.subjectId === 'clue-lab-1' && x.data.real === false));
  assert.equal(sciSnapP2.events.some(e => e.type === 'wave6a-scientist-test'), false);
  assert.equal(JSON.stringify(sciSnapP2).includes('clue-lab-1 is FAKE'), false);

  // 4. Wave6b Writer (profession-83) Plot Twist live
  const secretCueText = 'WRITER-SECRET-CUE-445';
  cmd('p2', 'director-record', {
    target: 'wave6bCue',
    data: { cueId: 'cue-fake-1', cueKind: 'view', fake: true, nodeRole: 'hall', text: secretCueText }
  });
  cmd('p2', 'ability', { target: 'cue:cue-fake-1' });
  const writerSnapP2 = rt.snapshot('p2');
  const writerSnapP1 = rt.snapshot('p1');
  assert.ok(writerSnapP2.players.p2.world.professionWave6b.privateIntel.some(x => x.kind === 'plotTwistDraft' && x.data.cueId === 'cue-fake-1' && x.data.marked === 'draft'));
  assert.equal(writerSnapP1.events.some(e => e.type === 'wave6b-writer-draft-spotted'), false);
  assert.equal(JSON.stringify(writerSnapP1).includes(secretCueText), false);

  // 5. OccultAstral pending slot answered live via director-record
  const coinsId = grantItem('p2', 'D85');
  cmd('p2', 'use', { itemId: coinsId, target: 'self' });
  const pendingSlot = OccultAstral.directorQueue(rt)[0];
  assert.ok(pendingSlot);
  cmd('p1', 'director-record', {
    target: 'occultAstralSlot',
    data: { slotId: pendingSlot.id, answer: 'yes' }
  });
  const occSnapP2 = rt.snapshot('p2');
  const occSnapP1 = rt.snapshot('p1');
  assert.ok(occSnapP2.players.p2.world.occultAstral.slots.some(s => s.slotId === pendingSlot.id && s.answer === 'yes'));
  assert.equal(occSnapP1.players.p1.world.occultAstral.slots.length, 0);

  // Strict event redaction check: dev-director-recorded never leaks secret text/real/fake/answer/truthful
  const recordedEvents = rt.state.events.filter(e => e.type === 'dev-director-recorded');
  assert.equal(recordedEvents.length, 7);
  for (const ev of recordedEvents) {
    assert.deepEqual(Object.keys(ev).sort(), ['actor', 'at', 'kind', 'recordId', 'simulated', 'target', 'type']);
    assert.equal(ev.simulated, true);
    for (const forbidden of ['text', 'real', 'fake', 'truthful', 'answer', 'identity', 'outcome', 'twisted']) {
      assert.equal(Object.hasOwn(ev, forbidden), false);
    }
  }

  // Prototype-key rejection on payload & nested data, BEFORE idempotency cache write
  const seenBeforePoison = rt.seen.size;
  const protoPayload = JSON.parse('{"__proto__":{"polluted":true},"target":"scienceFringe","data":{"kind":"answer","recordId":"q-bad","text":"x"}}');
  assert.throws(() => cmd('p1', 'director-record', protoPayload, 'poison-1'), /Forbidden payload key/);
  const protoData = JSON.parse('{"target":"scienceFringe","data":{"__proto__":{"polluted":true},"kind":"answer","recordId":"q-bad2","text":"x"}}');
  assert.throws(() => cmd('p1', 'director-record', protoData, 'poison-2'), /Forbidden payload key/);
  const ctorData = JSON.parse('{"target":"scienceFringe","data":{"constructor":{"polluted":true},"kind":"answer","recordId":"q-bad3","text":"x"}}');
  assert.throws(() => cmd('p1', 'director-record', ctorData, 'poison-3'), /Forbidden payload key/);
  assert.equal(rt.seen.size, seenBeforePoison);

  // Rollback on duplicate wave6bCue leaves state and events untouched
  const eventCountBeforeDup = rt.state.events.length;
  assert.throws(
    () => cmd('p2', 'director-record', {
      target: 'wave6bCue',
      data: { cueId: 'cue-fake-1', cueKind: 'view', fake: true, nodeRole: 'hall', text: 'dup' }
    }),
    /Duplicate director cueId/
  );
  assert.equal(rt.state.events.length, eventCountBeforeDup);

  // Checkpoint pack / validate / unpack round-trip succeeds cleanly
  const packed = Checkpoints.pack({ runtime: rt, tokens, opened: getNow() - 1000 });
  assert.doesNotThrow(() => Checkpoints.validate(packed));
  const restored = Checkpoints.unpack(packed, { now: () => getNow() });
  assert.ok(restored.runtime.state[ScienceFringe.STORE_KEY]);
  assert.ok(restored.runtime.state[CommunityEveryday.STORE_KEY]);
  assert.ok(restored.runtime.state[ProfessionWave6a.STORE_KEY]);
  assert.ok(restored.runtime.state[ProfessionWave6b.STORE_KEY]);
  assert.ok(restored.runtime.state[OccultAstral.STORE_KEY]);
});

test('grapple is broken by D99 OccultAstral first, then Physical Therapist (profession-53) T3, and otherwise cancels active hold', () => {
  const { rt, start, grantItem, cmd } = rig({
    classes: { p1: 'profession-53', p2: 'profession-4' },
    tiers: { p1: 3 }
  });
  assert.throws(() => cmd('p1', 'grapple', { monsterId: World.DEV_MONSTER_ID }), /not running/i);
  start();

  // Unknown monster rejected cleanly without polluting seen cache
  const seenBeforeBad = rt.seen.size;
  assert.throws(() => cmd('p1', 'grapple', { monsterId: 'missing-monster' }), /Unknown monster/);
  assert.equal(rt.seen.size, seenBeforeBad);

  // Move p1 to mouth and begin a vent hold
  cmd('p1', 'move', { nodeRole: 'hall-fork' });
  cmd('p1', 'move', { nodeRole: 'spine' });
  cmd('p1', 'move', { nodeRole: 'mouth' });
  cmd('p1', 'begin', { role: 'vent', seq: 1, holdId: 'h-1' });
  assert.ok(rt.state.objective.holds.p1);

  // Arm D99 Root Charm grapple-break on p1 (who is ALSO Physical Therapist T3) -> D99 triggers first
  const d99 = grantItem('p1', 'D99');
  cmd('p1', 'use', { itemId: d99, target: 'self' });
  cmd('p1', 'grapple', { monsterId: World.DEV_MONSTER_ID });
  const firstBreak = rt.state.events.findLast(e => e.type === 'dev-grapple-broken');
  assert.ok(firstBreak);
  assert.equal(firstBreak.source, 'occult-astral');
  assert.equal(firstBreak.monsterId, World.DEV_MONSTER_ID);
  assert.equal(firstBreak.simulated, true);
  assert.ok(rt.state.objective.holds.p1, 'Hold should survive when grapple is broken by D99');

  // Second grapple on p1 -> Physical Therapist T3 automatic break fires once per haunt
  cmd('p1', 'grapple', { monsterId: World.DEV_MONSTER_ID });
  const secondBreak = rt.state.events.findLast(e => e.type === 'dev-grapple-broken');
  assert.ok(secondBreak);
  assert.equal(secondBreak.source, 'profession-wave6a');
  assert.equal(secondBreak.simulated, true);
  assert.ok(rt.state.objective.holds.p1, 'Hold should survive when grapple is broken by Physical Therapist');

  // Third grapple on p1 -> PT break is spent -> grapple lands and cancels active hold
  cmd('p1', 'grapple', { monsterId: World.DEV_MONSTER_ID });
  const landed = rt.state.events.findLast(e => e.type === 'dev-grapple');
  assert.ok(landed);
  assert.equal(landed.broken, false);
  assert.equal(landed.monsterId, World.DEV_MONSTER_ID);
  assert.equal(landed.simulated, true);
  assert.equal(rt.state.objective.holds.p1, undefined, 'Unblocked grapple must cancel active hold');

  // Downed actor cannot be grappled
  rt.state.players.p2.health = 0;
  assert.throws(() => cmd('p2', 'grapple', { monsterId: World.DEV_MONSTER_ID }), /Downed/);
});

test('curse-grab is blocked by OccultAstral D117, blocked by worn Garment Ward D56 (with replay & checkpoint safety), and lands curse when unprotected', () => {
  // 1. OccultAstral D117 Pentagram Pendant blocks curse-grab first (D117 is legacy-reserved in catalog, armed via OccultAstral.useItem on a fixture item)
  const occRig = rig();
  assert.throws(() => occRig.cmd('p1', 'curse-grab', { monsterId: World.DEV_MONSTER_ID }), /not running/i);
  occRig.start();
  assert.throws(() => occRig.cmd('p1', 'curse-grab', { monsterId: 'nope' }), /Unknown monster/);

  const d117 = 'r2-d117-01';
  occRig.rt.state.items[d117] = {
    id: d117, typeId: 'D117', owner: 'p1', nodeRole: 'hall', uses: 2, spent: false, found: true, readyAt: 0, effect: null
  };
  occRig.rt.state.players.p1.inventory.push(d117);
  OccultAstral.useItem(occRig.rt, { actorId: 'p1', itemId: d117, target: 'self' });
  occRig.cmd('p1', 'curse-grab', { monsterId: World.DEV_MONSTER_ID });
  assert.equal(occRig.rt.state.items[d117].spent, true);
  assert.equal(occRig.rt.state.items[d117].uses, 0);
  const occultBlock = occRig.rt.state.events.findLast(e => e.type === 'dev-curse-grab-blocked');
  assert.ok(occultBlock);
  assert.equal(occultBlock.source, 'occult-astral');
  assert.equal(occRig.rt.state.worldEffects.statuses.some(s => s.subjectId === 'p1' && s.type === 'curse'), false);

  // 2. Worn Garment Ward D56 blocks curse-grab through World.stimulus -> GarmentRuntime on a standard catalog rig
  const { rt, tokens, start, grantItem, cmd, getNow } = rig();
  start();
  const d56 = grantItem('p2', 'D56');
  cmd('p2', 'world', { action: 'wear-item', data: { itemId: d56 } });
  assert.equal(rt.state.items[d56].worn, true);
  cmd('p2', 'curse-grab', { monsterId: World.DEV_MONSTER_ID }, 'cg-d56-once');
  assert.equal(rt.state.items[d56].spent, true);
  assert.equal(rt.state.items[d56].uses, 0);
  const d56Block = rt.state.events.findLast(e => e.type === 'dev-curse-grab-blocked');
  assert.ok(d56Block);
  assert.equal(d56Block.source, 'D56');
  assert.equal(rt.state.worldEffects.statuses.some(s => s.subjectId === 'p2' && s.type === 'curse'), false);

  // Idempotent replay of the exact same commandId returns snapshot without landing curse
  cmd('p2', 'curse-grab', { monsterId: World.DEV_MONSTER_ID }, 'cg-d56-once');
  assert.equal(rt.state.worldEffects.statuses.some(s => s.subjectId === 'p2' && s.type === 'curse'), false);

  // Checkpoint validation passes with D56 receipt created by curse-grab
  const packed = Checkpoints.pack({ runtime: rt, tokens, opened: getNow() - 1000 });
  assert.doesNotThrow(() => Checkpoints.validate(packed));

  // 3. Unprotected curse-grab (D56 already spent) lands curse status for 15000ms
  cmd('p2', 'curse-grab', { monsterId: World.DEV_MONSTER_ID }, 'cg-d56-second');
  const curse = rt.state.worldEffects.statuses.find(s => s.subjectType === 'player' && s.subjectId === 'p2' && s.type === 'curse');
  assert.ok(curse, 'Expected curse status to land when unprotected');
  assert.equal(curse.expiresAt, getNow() + 15000);
  const curseEv = rt.state.events.findLast(e => e.type === 'dev-curse-grab');
  assert.ok(curseEv);
  assert.equal(curseEv.applied, true);
  assert.equal(curseEv.simulated, true);
});

test('shop-tx buy applies Accountant (profession-64) discount atomically and refuses insufficient coins without mutation; pawn lets Pawn Shop Owner (profession-105) T3 pawn spent items and round-trips checkpoints', () => {
  const { rt, tokens, start, grantItem, cmd, getNow } = rig({
    classes: { p1: 'profession-64', p2: 'profession-105', p3: 'profession-4' },
    tiers: { p1: 2, p2: 3 }
  });
  assert.throws(() => cmd('p1', 'shop-tx', { action: 'buy', itemId: 'shop-lantern', price: 30 }), /not running/i);
  start();

  // Accountant T2 gets 20-coin discount on one item per round.
  // Price 30 -> discounted price 10. With only 5 coins, must refuse atomically without consuming discount!
  rt.state.players.p1.coins = 5;
  const seenBeforeFail = rt.seen.size;
  assert.throws(
    () => cmd('p1', 'shop-tx', { action: 'buy', itemId: 'shop-lantern', price: 30 }, 'buy-fail-1'),
    /Insufficient coins/
  );
  assert.equal(rt.state.players.p1.coins, 5);
  assert.equal(rt.seen.size, seenBeforeFail);
  assert.equal(ProfessionWave6a.modifyShopPrice(rt, 'p1', 30).discountAvailable, true);

  // Give p1 50 coins -> first buy costs 30 - 20 = 10 -> 40 coins left
  rt.state.players.p1.coins = 50;
  cmd('p1', 'shop-tx', { action: 'buy', itemId: 'shop-lantern', price: 30 });
  assert.equal(rt.state.players.p1.coins, 40);
  const purchaseEv = rt.state.events.findLast(e => e.type === 'dev-shop-purchase');
  assert.ok(purchaseEv);
  assert.equal(purchaseEv.basePrice, 30);
  assert.equal(purchaseEv.discount, 20);
  assert.equal(purchaseEv.price, 10);
  assert.equal(purchaseEv.discountApplied, true);
  assert.equal(purchaseEv.simulated, true);

  // Second buy in same round pays full price (30) -> 10 coins left
  cmd('p1', 'shop-tx', { action: 'buy', itemId: 'shop-battery', price: 30 });
  assert.equal(rt.state.players.p1.coins, 10);
  const secondPurchaseEv = rt.state.events.findLast(e => e.type === 'dev-shop-purchase');
  assert.equal(secondPurchaseEv.discount, 0);
  assert.equal(secondPurchaseEv.price, 30);
  assert.equal(secondPurchaseEv.discountApplied, false);

  // Pawn Shop Owner T3 (p2) pawns an owned spent item
  const spentItemId = grantItem('p2', 'D247');
  // Unspent item is refused without mutating coins
  assert.throws(() => cmd('p2', 'shop-tx', { action: 'pawn', itemId: spentItemId }), /spent/i);
  assert.equal(rt.state.players.p2.coins, 0);

  // Spend D247 (1 use) and release hold
  cmd('p2', 'use', { itemId: spentItemId, target: 'self' });
  cmd('p2', 'use', { itemId: spentItemId, target: 'release' });
  assert.equal(rt.state.items[spentItemId].spent, true);

  cmd('p2', 'shop-tx', { action: 'pawn', itemId: spentItemId });
  assert.equal(rt.state.players.p2.coins, 10);
  const pawnEv = rt.state.events.findLast(e => e.type === 'dev-shop-pawn');
  assert.ok(pawnEv);
  assert.equal(pawnEv.itemId, spentItemId);
  assert.equal(pawnEv.coins, 10);
  assert.equal(pawnEv.totalCoins, 10);
  assert.equal(pawnEv.simulated, true);

  // Second pawn in same intermission is refused without adding coins
  assert.throws(() => cmd('p2', 'shop-tx', { action: 'pawn', itemId: spentItemId }), /already used/i);
  assert.equal(rt.state.players.p2.coins, 10);

  // Non-Pawn-Shop-Owner cannot pawn
  const p3Item = grantItem('p3', 'D237');
  cmd('p3', 'use', { itemId: p3Item, target: 'self' });
  assert.throws(() => cmd('p3', 'shop-tx', { action: 'pawn', itemId: p3Item }), /Pawn Shop Owner/);

  // Validation rejects invalid action / bad price / extra fields
  assert.throws(() => cmd('p1', 'shop-tx', { action: 'steal', itemId: 'x' }), /Invalid shop transaction action/);
  assert.throws(() => cmd('p1', 'shop-tx', { action: 'buy', price: 0 }), /Invalid shop price/);
  assert.throws(() => cmd('p1', 'shop-tx', { action: 'pawn', itemId: spentItemId, price: 10 }), /Unexpected payload field/);

  // Checkpoint pack / validate / unpack round-trips Accountant + Pawn Shop Owner shop state
  const packed = Checkpoints.pack({ runtime: rt, tokens, opened: getNow() - 1000 });
  assert.doesNotThrow(() => Checkpoints.validate(packed));
  const restored = Checkpoints.unpack(packed, { now: () => getNow() });
  assert.equal(restored.runtime.state.players.p1.coins, 10);
  assert.equal(restored.runtime.state.players.p2.coins, 10);
  assert.equal(ProfessionWave6a.modifyShopPrice(restored.runtime, 'p1', 30).discountAvailable, false);
});
