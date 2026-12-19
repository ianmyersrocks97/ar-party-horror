'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { ContentRuntime } = require('./runtime.cjs');
const C = require('./catalog.cjs');
const S = require('./storage.cjs');
const Mystic = require('./mystic-charm-items.cjs');
const Roster = require('./full-roster.json');
const { layouts } = require('../contract.cjs');

const IDS = ['D79', 'D103', 'D106', 'D107', 'D114', 'D140', 'D145', 'D161', 'D171', 'D173', 'D174', 'D182', 'D184', 'D191', 'D200'];
const KEY = Mystic.STORE_KEY;
const curse = (id, type = 'curse') => ({ subjectType: 'player', subjectId: id, type, sourceId: 'DEV-STIMULUS', metadata: {} });

// Clean harness: a real sandbox runtime; the module is not wired into the catalog yet,
// so item instances are injected by hand and the module is driven directly.
function rig(count = 2) {
  let now = 1000, serial = 0;
  const room = layouts[0];
  const rt = new ContentRuntime({ room: structuredClone(room), layout: S.fixture(room), now: () => now, id: () => `mc-${++serial}` });
  const ids = Array.from({ length: count }, (_, i) => `p${i + 1}`);
  for (const id of ids) rt.join(id);
  rt.start(ids[0], 'H6-02.light-ritual');
  const r = {
    rt,
    get now() { return now; },
    give(playerId, typeId, serialNo = '01') {
      const row = Mystic.ITEMS.get(typeId), itemId = `r2-${typeId.toLowerCase()}-${serialNo}`;
      rt.state.items[itemId] = { id: itemId, typeId, owner: playerId, nodeRole: null, uses: row.uses, spent: false, found: true, readyAt: 0, effect: null };
      if (!rt.state.players[playerId].inventory.includes(itemId)) rt.state.players[playerId].inventory.push(itemId);
      return itemId;
    },
    use: (playerId, itemId, target) => Mystic.useItem(rt, { actorId: playerId, itemId, target }),
    advance(ms) { now += ms; return Mystic.tick(rt); },
    nextPhase() { rt.state.phaseId = `phase-${++serial}`; return Mystic.tick(rt); },
    summary: id => Mystic.publicSummary(rt, id),
    monster: () => rt.state.monsters['dev-haunt'],
    usedEvents: () => rt.state.events.filter(e => e.type === 'mystic-charm-item-used')
  };
  return r;
}

// How each item is validly used by p1, and how to make it usable again.
const CASES = {
  D79: { target: 'self' },
  D103: { target: 'self' },
  D106: { target: 'self' },
  D107: { target: 'self' },
  D114: { target: 'anchor:tribute-door', setup: r => { r.rt.state.players.p1.nodeRole = 'tribute-door'; } },
  D140: { target: 'room' },
  D145: { target: 'self', setup: r => { r.rt.state.worldEffects.statuses.push(curse('p1')); } },
  D161: { target: 'anchor:hall' },
  D171: { target: 'self' },
  D173: { target: 'anchor:hall' },
  D174: { target: 'anchor:hall' },
  D182: { target: 'self' },
  D184: { target: 'player:p2', rearm: r => r.nextPhase() },
  D191: { target: 'self', rearm: r => Mystic.consumeSilentStep(r.rt, 'p1') },
  D200: { target: 'self', rearm: r => r.nextPhase() }
};

function armed(id) {
  const r = rig();
  CASES[id].setup?.(r);
  return { r, itemId: r.give('p1', id), row: Mystic.ITEMS.get(id), target: CASES[id].target };
}

test('exactly 15 items in D69..D200, grounded in full-roster rules and absent from other catalog modules', () => {
  assert.deepEqual([...Mystic.ITEMS.keys()], IDS);
  assert.equal(new Set(IDS).size, 15);
  for (const id of IDS) {
    const row = Mystic.ITEMS.get(id), src = Roster.items.find(x => x.id === id), n = Number(id.slice(1));
    assert.ok(n >= 69 && n <= 200, `${id} in range`);
    assert.ok(src?.rules, `${id} has source rules`);
    assert.notEqual(src.designStatus, 'DROPPED', `${id} not dropped`);
    assert.equal(row.name, src.name);
    assert.equal(row.uses, parseInt(src.rules.uses, 10), `${id} uses`);
    assert.equal(row.sanityCost, parseInt(src.rules.sanityCost, 10), `${id} sanity`);
    assert.equal(row.source.line, src.rules.source.line, `${id} source line`);
    assert.equal(row.source.file, src.rules.source.file);
    assert.ok(typeof Mystic.useItem === 'function' && row.operation.length > 0);
    const wired = C.itemDefinition(id);
    assert.ok(!wired || wired.mysticCharmEffect, `${id} not owned by another module`);
  }
  assert.deepEqual(Mystic.itemDefinitions().map(d => [d.id, d.mysticCharmEffect, d.cost]), IDS.map(id => [id, true, Mystic.ITEMS.get(id).sanityCost]));
  assert.deepEqual(Mystic.instanceIds(), IDS.map(id => ({ id: `r2-${id.toLowerCase()}-01`, typeId: id })));
  for (const name of ['STORE_KEY', 'DATA', 'ITEMS', 'itemDefinitions', 'instanceIds', 'ensure', 'reset', 'tick', 'canCross', 'canTarget',
    'activeLureAnchor', 'consumeHealthBlock', 'useItem', 'pack', 'unpack', 'publicSummary']) assert.ok(name in Mystic, `exports ${name}`);
});

for (const id of IDS) {
  test(`${id}: use, sanity cost, cooldown and exhaustion`, () => {
    const { r, itemId, row, target } = armed(id);
    const item = () => r.rt.state.items[itemId];
    for (let left = row.uses; left > 0; left--) {
      const sanity = r.rt.state.players.p1.sanity;
      const result = r.use('p1', itemId, target);
      assert.equal(result.sourceId, id);
      assert.equal(item().uses, left - 1);
      assert.equal(item().readyAt, r.now + row.cooldownMs);
      assert.equal(r.rt.state.players.p1.sanity, sanity - row.sanityCost);
      assert.equal(r.usedEvents().at(-1).usesRemaining, left - 1);
      if (left > 1) {
        assert.ok(row.cooldownMs > 0, 'multi-use items have a cooldown');
        assert.throws(() => r.use('p1', itemId, target), /cooling down/);
        r.advance(row.cooldownMs);
        CASES[id].rearm?.(r);
      }
    }
    assert.equal(item().spent, true);
    r.advance(60000);
    assert.throws(() => r.use('p1', itemId, target), /exhausted/);
    assert.equal(r.usedEvents().length, row.uses);
  });

  test(`${id}: failed use rolls back state and events`, () => {
    const { r, itemId, target } = armed(id);
    const frozen = () => JSON.stringify(r.rt.state);
    const before = frozen(), events = r.rt.state.events, count = events.length;

    assert.throws(() => r.use('p1', itemId, 'bogus:target'));
    assert.equal(frozen(), before);
    assert.equal(Object.hasOwn(r.rt.state, KEY), false, 'store is not left behind');

    // Fail at the very last step, after every mutation has been made.
    const realEvent = r.rt.event;
    // The event is appended first, so the rollback has a real entry to remove.
    const failAfterLogging = function (type, ...rest) { realEvent.call(this, type, ...rest); if (type === 'mystic-charm-item-used') throw Error('boom'); };
    r.rt.event = failAfterLogging;
    assert.throws(() => r.use('p1', itemId, target), /boom/);
    delete r.rt.event;
    assert.equal(frozen(), before);
    assert.equal(r.rt.state.events, events, 'event log keeps its identity');
    assert.equal(events.length, count);

    // The same failure with a store that already holds other entries keeps them intact.
    const pin = r.give('p2', 'D182', '02');
    r.use('p2', pin, 'self');
    const withStore = frozen();
    r.rt.event = failAfterLogging;
    assert.throws(() => r.use('p1', itemId, target), /boom/);
    delete r.rt.event;
    assert.equal(frozen(), withStore);
    assert.doesNotThrow(() => r.use('p1', itemId, target), 'still usable after rollback');
  });

  test(`${id}: pack/unpack round-trip`, () => {
    const { r, itemId, target } = armed(id);
    r.use('p1', itemId, target);
    const saved = JSON.parse(JSON.stringify(Mystic.pack(r.rt)));
    assert.equal(saved.version, Mystic.DATA.version);
    const store = structuredClone(r.rt.state[KEY]), events = r.rt.state.events.length;
    delete r.rt.state[KEY];
    assert.deepEqual(Mystic.unpack(r.rt, saved, { suppressConsequences: true }), { restored: true, pruned: 0 });
    assert.deepEqual(r.rt.state[KEY], store);
    assert.equal(r.rt.state.events.length, events, 'suppressed restore is silent');
    assert.notEqual(r.rt.state[KEY], saved.store, 'restored store is a copy');
    assert.doesNotThrow(() => Mystic.validateState(r.rt.state[KEY], r.rt));
  });
}

test('rollback restores the event log even when the 500-entry log rotated during the failed use', () => {
  const r = rig();
  const wheel = r.give('p1', 'D79');
  const events = r.rt.state.events;
  while (events.length < 500) events.push({ at: r.now, type: 'filler', actor: 'p1', n: events.length });
  const before = JSON.stringify(r.rt.state), realEvent = r.rt.event;
  r.rt.event = function (type, ...rest) { realEvent.call(this, type, ...rest); throw Error('boom'); };
  assert.throws(() => r.use('p1', wheel, 'self'), /boom/);
  delete r.rt.event;
  assert.equal(r.rt.state.events, events);
  assert.equal(events.length, 500);
  assert.equal(JSON.stringify(r.rt.state), before);
});

test('common guards: ownership, downed, sanity, lifecycle, unknown item', () => {
  const r = rig();
  const wheel = r.give('p1', 'D79');
  assert.throws(() => r.use('p2', wheel, 'self'), /not owned/);
  r.rt.state.players.p1.sanity = 5;
  assert.throws(() => r.use('p1', wheel, 'self'), /Insufficient Sanity/);
  r.rt.state.players.p1.sanity = 100;
  r.rt.state.players.p1.health = 0;
  assert.throws(() => r.use('p1', wheel, 'self'), /Downed/);
  r.rt.state.players.p1.health = 100;
  r.rt.state.items[wheel].typeId = 'D01';
  assert.throws(() => r.use('p1', wheel, 'self'), /Unknown mystic/);
  r.rt.state.items[wheel].typeId = 'D79';
  r.rt.state.lifecycle = 'ENDED';
  assert.throws(() => r.use('p1', wheel, 'self'), /not running/);
  assert.equal(Object.hasOwn(r.rt.state, KEY), false);
});

test('D79/D107: private one-off reading of the next node, redacted from events and other viewers, gone next phase', () => {
  for (const id of ['D79', 'D107']) {
    const r = rig();
    r.monster().nextNode = 'spine';
    const result = r.use('p1', r.give('p1', id), 'self');
    assert.deepEqual(result.monsters, [{ monsterId: 'dev-haunt', nextNode: 'spine' }]);
    const event = r.usedEvents().at(-1);
    assert.deepEqual(Object.keys(event).sort(), ['actor', 'at', 'itemId', 'operation', 'sourceId', 'target', 'type', 'usesRemaining']);
    assert.equal(JSON.stringify(event).includes('spine'), false);
    assert.deepEqual(r.summary('p1').readings, [{ sourceId: id, kind: 'next-node', monsters: [{ monsterId: 'dev-haunt', nextNode: 'spine' }], readAt: r.now }]);
    assert.deepEqual(r.summary('p2').readings, []);
    // It is a reading taken at one instant, not a live track.
    r.monster().nextNode = 'mouth';
    assert.equal(r.summary('p1').readings[0].monsters[0].nextNode, 'spine');
    assert.equal(r.nextPhase(), 1);
    assert.deepEqual(r.summary('p1').readings, []);
  }
});

test('D103: private live monster node for 8s, then expires', () => {
  const r = rig();
  const result = r.use('p1', r.give('p1', 'D103'), 'self');
  assert.deepEqual(result.monsters, [{ monsterId: 'dev-haunt', nodeRole: 'mouth' }]);
  assert.equal(result.expiresAt, r.now + 8000);
  assert.equal(Object.hasOwn(r.usedEvents().at(-1), 'monsters'), false);
  assert.equal(JSON.stringify(r.usedEvents().at(-1)).includes('mouth'), false);
  assert.deepEqual(r.summary('p2').reveals, []);
  r.monster().nodeRole = 'spine';
  assert.deepEqual(r.summary('p1').reveals[0].monsters, [{ monsterId: 'dev-haunt', nodeRole: 'spine' }], 'the needle follows the monster');
  assert.equal(r.advance(7999), 0);
  assert.equal(r.summary('p1').reveals.length, 1);
  assert.equal(r.advance(1), 1);
  assert.deepEqual(r.summary('p1').reveals, []);
});

test('D106: private true form and next node for 8s, then expires', () => {
  const r = rig();
  Object.assign(r.monster(), { species: 'ghost', kind: 'boss', nextNode: 'spine' });
  const result = r.use('p1', r.give('p1', 'D106'), 'self');
  assert.deepEqual(result.monsters, [{ monsterId: 'dev-haunt', species: 'ghost', kind: 'boss', nextNode: 'spine' }]);
  const event = JSON.stringify(r.usedEvents().at(-1));
  for (const secret of ['ghost', 'boss', 'spine', 'monsters']) assert.equal(event.includes(secret), false, `event hides ${secret}`);
  assert.deepEqual(r.summary('p2').reveals, []);
  assert.deepEqual(r.summary('p1').reveals, [{ sourceId: 'D106', kind: 'form-next-node', expiresAt: r.now + 8000, monsters: result.monsters }]);
  assert.equal(r.advance(8000), 1);
  assert.deepEqual(r.summary('p1').reveals, []);
});

test('D114: holds the tribute-door threshold against curse spread for one phase', () => {
  const r = rig();
  const cross = r.give('p1', 'D114');
  assert.throws(() => r.use('p1', cross, 'anchor:hall'), /tribute-door/);
  r.rt.state.players.p1.nodeRole = 'tribute-door';
  r.use('p1', cross, 'anchor:tribute-door');
  assert.equal(Mystic.canApplyStatus(r.rt, { subjectType: 'anchor', subjectId: 'tribute-door', type: 'curse' }), false);
  assert.equal(Mystic.canApplyStatus(r.rt, { subjectType: 'anchor', subjectId: 'hall', type: 'curse' }), true);
  assert.equal(Mystic.canApplyStatus(r.rt, { subjectType: 'anchor', subjectId: 'tribute-door', type: 'fog' }), true);
  assert.equal(Mystic.canApplyStatus(r.rt, { subjectType: 'player', subjectId: 'p1', type: 'curse' }), true);
  assert.deepEqual(r.summary('p2').curseWardedAnchors, ['tribute-door']);
  assert.equal(r.nextPhase(), 1);
  assert.equal(Mystic.canApplyStatus(r.rt, { subjectType: 'anchor', subjectId: 'tribute-door', type: 'curse' }), true);
});

test('D140: flash shows every monster and player node to the whole group for 10s', () => {
  const r = rig();
  r.rt.state.players.p2.nodeRole = 'spine';
  const bang = r.give('p1', 'D140');
  assert.throws(() => r.use('p1', bang, 'self'), /Invalid item target/);
  r.use('p1', bang, 'room');
  for (const viewer of ['p1', 'p2']) {
    assert.deepEqual(r.summary(viewer).reveals, [{
      sourceId: 'D140', kind: 'flash', expiresAt: r.now + 10000,
      monsters: [{ monsterId: 'dev-haunt', nodeRole: 'mouth' }],
      players: [{ playerId: 'p1', nodeRole: 'hall' }, { playerId: 'p2', nodeRole: 'spine' }]
    }]);
  }
  assert.equal(r.advance(10000), 1);
  assert.deepEqual(r.summary('p2').reveals, []);
});

test('D145: clears exactly one affliction from the holder and refuses when there is none', () => {
  const r = rig();
  const book = r.give('p1', 'D145');
  r.rt.state.worldEffects.statuses.push(curse('p2'), { ...curse('p1', 'fear'), expiresAt: r.now - 1 });
  assert.throws(() => r.use('p1', book, 'self'), /No affliction/);
  assert.equal(r.rt.state.items[book].uses, 1, 'the single use is not wasted');
  r.rt.state.worldEffects.statuses.push(curse('p1', 'panic'), curse('p1'));
  const result = r.use('p1', book, 'self');
  assert.equal(result.clearedType, 'panic');
  const mine = r.rt.state.worldEffects.statuses.filter(s => s.subjectId === 'p1').map(s => s.type);
  assert.deepEqual(mine, ['fear', 'curse'], 'only one active affliction is removed');
  assert.equal(r.rt.state.worldEffects.statuses.some(s => s.subjectId === 'p2'), true);
});

test('D161: idol lures the monster to its anchor for one phase', () => {
  const r = rig();
  const idol = r.give('p1', 'D161');
  assert.throws(() => r.use('p1', idol, 'anchor:spine'), /Stand at your selected anchor/);
  Object.assign(r.monster(), { nodeRole: 'hall-fork', previousNode: 'spine', nextNode: 'spine', targetId: 'p2' });
  r.use('p1', idol, 'anchor:hall');
  assert.equal(Mystic.activeLureAnchor(r.rt), 'hall');
  assert.equal(r.monster().targetId, null);
  assert.equal(r.monster().nextNode, 'hall', 'an adjacent monster heads for the idol');
  assert.equal(r.summary('p2').lureAnchor, 'hall');
  assert.equal(r.nextPhase(), 1);
  assert.equal(Mystic.activeLureAnchor(r.rt), null);

  const far = rig();
  far.use('p1', far.give('p1', 'D161'), 'anchor:hall');
  assert.equal(far.monster().nextNode, 'spine', 'a distant monster keeps a legal adjacent next node');
});

test('D171: the cap wearer is the only target for one phase', () => {
  const r = rig();
  const cap = r.give('p1', 'D171');
  const result = r.use('p1', cap, 'self');
  assert.deepEqual(result.tauntedMonsterIds, ['dev-haunt']);
  assert.equal(r.monster().targetId, 'p1');
  assert.equal(Mystic.canTarget(r.rt, 'dev-haunt', 'p1'), true);
  assert.equal(Mystic.canTarget(r.rt, 'dev-haunt', 'p2'), false);
  assert.deepEqual(r.summary('p2').tauntActorIds, ['p1']);
  r.rt.state.players.p1.health = 0;
  assert.equal(Mystic.canTarget(r.rt, 'dev-haunt', 'p2'), true, 'a downed wearer no longer shields the team');
  r.rt.state.players.p1.health = 100;
  assert.equal(r.nextPhase(), 1);
  assert.equal(Mystic.canTarget(r.rt, 'dev-haunt', 'p2'), true);
});

test('D173: buys safe passage — the monster leaves by a legal catalog step and may not re-enter this phase', () => {
  const World = require('./world-runtime.cjs');
  const r = rig();
  const token = r.give('p1', 'D173');
  r.rt.state.players.p1.nodeRole = 'mouth';
  // previousNode is a forbidden non-catalog node: it must never be chosen.
  Object.assign(r.monster(), { nodeRole: 'mouth', previousNode: 'cellar-mouth', nextNode: 'spine', targetId: 'p1' });
  const result = r.use('p1', token, 'anchor:mouth');
  assert.deepEqual(result.repelled, [{ monsterId: 'dev-haunt', from: 'mouth', to: 'spine' }]);
  assert.ok(C.roles.includes(r.monster().nodeRole));
  assert.equal(r.monster().previousNode, 'mouth');
  assert.equal(r.monster().targetId, null);
  assert.equal(Mystic.canCross(r.rt, 'dev-haunt', 'spine', 'mouth'), false);
  assert.equal(Mystic.canCross(r.rt, 'dev-haunt', 'mouth', 'spine'), true);
  assert.equal(World.canMonsterStep(r.rt, 'dev-haunt', 'spine', 'hall-fork'), true);
  assert.deepEqual(r.summary('p2').wardedAnchors, ['mouth']);
  assert.deepEqual(r.summary('p2').rallyAnchors, []);
  assert.equal(r.nextPhase(), 1);
  assert.equal(Mystic.canCross(r.rt, 'dev-haunt', 'spine', 'mouth'), true);

  // No legal step (the only neighbour is not a live anchor): the monster stays put, the ward still holds.
  const stuck = rig();
  stuck.rt.state.players.p1.nodeRole = 'mouth';
  Object.assign(stuck.monster(), { nodeRole: 'mouth', previousNode: 'spine', nextNode: 'spine' });
  stuck.rt.state.anchorIds = stuck.rt.state.anchorIds.filter(a => a !== 'spine');
  const held = stuck.use('p1', stuck.give('p1', 'D173'), 'anchor:mouth');
  assert.deepEqual(held.repelled, []);
  assert.equal(stuck.monster().nodeRole, 'mouth');
  assert.equal(Mystic.canCross(stuck.rt, 'dev-haunt', 'spine', 'mouth'), false);
});

test('D174: banner makes the anchor a public rally point no monster may enter for one phase', () => {
  const r = rig();
  const banner = r.give('p1', 'D174');
  assert.throws(() => r.use('p1', banner, 'anchor:spine'), /Stand at your selected anchor/);
  r.use('p1', banner, 'anchor:hall');
  assert.equal(Mystic.canCross(r.rt, 'dev-haunt', 'hall-fork', 'hall'), false);
  assert.equal(Mystic.canCross(r.rt, 'dev-haunt', 'hall', 'hall-fork'), true);
  assert.deepEqual(r.summary('p2').rallyAnchors, ['hall']);
  assert.equal(r.monster().nodeRole, 'mouth', 'a banner does not move monsters');
  assert.equal(r.nextPhase(), 1);
  assert.equal(Mystic.canCross(r.rt, 'dev-haunt', 'hall-fork', 'hall'), true);
  assert.deepEqual(r.summary('p2').rallyAnchors, []);
});

test('D182: pin shows the wearer to every teammate, live, for one phase', () => {
  const r = rig();
  r.use('p1', r.give('p1', 'D182'), 'self');
  assert.deepEqual(r.summary('p2').beacons, [{ actorId: 'p1', nodeRole: 'hall' }]);
  r.rt.state.players.p1.nodeRole = 'spine';
  assert.deepEqual(r.summary('p2').beacons, [{ actorId: 'p1', nodeRole: 'spine' }]);
  assert.equal(r.nextPhase(), 1);
  assert.deepEqual(r.summary('p2').beacons, []);
});

test('D184/D200: +1 Might (+10 melee) for one phase — ribbon on a teammate, pump on yourself', () => {
  const r = rig();
  const ribbon = r.give('p1', 'D184'), pump = r.give('p2', 'D200');
  assert.throws(() => r.use('p1', ribbon, 'player:p1'), /different living teammate/);
  assert.throws(() => r.use('p1', ribbon, 'player:ghost'), /different living teammate/);
  assert.throws(() => r.use('p1', ribbon, 'self'), /Choose a teammate/);
  r.rt.state.players.p2.nodeRole = 'spine';
  assert.throws(() => r.use('p1', ribbon, 'player:p2'), /at your anchor/);
  r.rt.state.players.p2.nodeRole = 'hall';
  r.rt.state.players.p2.health = 0;
  assert.throws(() => r.use('p1', ribbon, 'player:p2'), /living teammate/);
  r.rt.state.players.p2.health = 100;

  assert.equal(r.use('p1', ribbon, 'player:p2').targetId, 'p2');
  assert.equal(Mystic.meleeDamageBonus(r.rt, 'p2'), 10);
  assert.equal(Mystic.meleeDamageBonus(r.rt, 'p1'), 0);
  assert.throws(() => r.use('p2', pump, 'player:p1'), /Invalid item target/);
  r.use('p2', pump, 'self');
  assert.equal(Mystic.meleeDamageBonus(r.rt, 'p2'), 20, 'two different blessings stack');
  assert.equal(r.summary('p2').meleeBonus, 20);
  r.advance(15000);
  assert.throws(() => r.use('p2', pump, 'self'), /already active/);
  assert.throws(() => r.use('p1', ribbon, 'player:p2'), /already active/);
  assert.equal(r.rt.state.items[pump].uses, 1, 'a refused repeat does not spend a use');
  assert.equal(r.nextPhase(), 2);
  assert.equal(Mystic.meleeDamageBonus(r.rt, 'p2'), 0);
});

test('D191: primes exactly one silent crossing', () => {
  const r = rig();
  const shaker = r.give('p1', 'D191');
  assert.equal(Mystic.isNoiseMasked(r.rt, 'p1'), false);
  r.use('p1', shaker, 'self');
  assert.equal(r.rt.state.players.p1.sanity, 100, 'a drink, not a spell');
  assert.equal(Mystic.isNoiseMasked(r.rt, 'p1'), true);
  assert.equal(Mystic.isNoiseMasked(r.rt, 'p2'), false);
  assert.equal(r.summary('p1').silentStepPrimed, true);
  r.advance(15000);
  assert.throws(() => r.use('p1', shaker, 'self'), /already primed/);
  assert.equal(r.nextPhase(), 0, 'the drink lasts until the next crossing, not the phase');
  assert.equal(Mystic.consumeSilentStep(r.rt, 'p2'), false);
  assert.equal(Mystic.consumeSilentStep(r.rt, 'p1'), true);
  assert.equal(Mystic.consumeSilentStep(r.rt, 'p1'), false);
  assert.equal(Mystic.isNoiseMasked(r.rt, 'p1'), false);
  assert.equal(r.rt.state.events.filter(e => e.type === 'mystic-silent-step-used').length, 1);
});

test('no event ever carries private reveal intel, and summaries stay empty off-lifecycle', () => {
  const r = rig();
  Object.assign(r.monster(), { species: 'demon', nodeRole: 'corner-b', previousNode: 'spine', nextNode: 'corner-a' });
  for (const id of ['D79', 'D103', 'D106', 'D107']) r.use('p1', r.give('p1', id), 'self');
  for (const event of r.rt.state.events.filter(e => e.type.startsWith('mystic-'))) {
    const body = JSON.stringify(event);
    for (const secret of ['corner-a', 'corner-b', 'demon', 'monsters', 'nextNode', 'nodeRole']) assert.equal(body.includes(secret), false, `${event.sourceId} leaks ${secret}`);
  }
  assert.equal(r.summary('p1').readings.length + r.summary('p1').reveals.length, 4);
  assert.deepEqual([r.summary('p2').readings, r.summary('p2').reveals], [[], []]);
  assert.equal(Mystic.consumeHealthBlock(r.rt, 'p1', 20), null);

  r.rt.state.lifecycle = 'ENDED';
  assert.deepEqual(r.summary('p1'), { readings: [], reveals: [], beacons: [], rallyAnchors: [], wardedAnchors: [], curseWardedAnchors: [], lureAnchor: null, tauntActorIds: [], meleeBonus: 0, silentStepPrimed: false });
  assert.equal(Mystic.canCross(r.rt, 'dev-haunt', 'spine', 'hall'), true);
  assert.equal(Mystic.canTarget(r.rt, 'dev-haunt', 'p2'), true);
  assert.equal(Mystic.tick(r.rt), 0);
});

test('unpack: consequences by default, verbatim when suppressed, and reset/empty handling', () => {
  const r = rig();
  r.use('p1', r.give('p1', 'D103'), 'self');
  r.use('p1', r.give('p1', 'D182'), 'self');
  const saved = Mystic.pack(r.rt);
  r.advance(0);
  r.rt.state.phaseId = 'later-phase';
  const clockJump = 9000;
  const jumped = { ...r.rt, now: () => r.now + clockJump };
  Object.setPrototypeOf(jumped, Object.getPrototypeOf(r.rt));

  const quiet = Mystic.unpack(jumped, saved, { suppressConsequences: true });
  assert.deepEqual(quiet, { restored: true, pruned: 0 });
  assert.deepEqual(r.rt.state[KEY], saved.store, 'expired and stale entries are kept verbatim');
  assert.equal(r.rt.state.events.some(e => e.type === 'mystic-charm-items-restored'), false);

  const loud = Mystic.unpack(jumped, saved);
  assert.deepEqual(loud, { restored: true, pruned: 2 });
  assert.deepEqual([r.rt.state[KEY].reveals, r.rt.state[KEY].beacons], [[], []]);
  assert.equal(r.rt.state.events.filter(e => e.type === 'mystic-charm-items-restored').length, 1);

  assert.deepEqual(Mystic.unpack(r.rt, null), { restored: false, pruned: 0 });
  assert.equal(Object.hasOwn(r.rt.state, KEY), false);
  assert.equal(Mystic.pack(r.rt), null);
  Mystic.reset(r.rt);
  assert.deepEqual(Object.keys(Mystic.ensure(r.rt)), ['reveals', 'readings', 'beacons', 'anchorWards', 'curseWards', 'lures', 'taunts', 'mightBuffs', 'silentSteps']);
  assert.deepEqual(Mystic.pack(r.rt).store, r.rt.state[KEY]);
});

test('invalid checkpoints are rejected without touching live state', () => {
  const r = rig();
  r.use('p1', r.give('p1', 'D103'), 'self');
  r.use('p1', r.give('p1', 'D79'), 'self');
  r.use('p1', r.give('p1', 'D173'), 'anchor:hall');
  r.use('p1', r.give('p1', 'D184'), 'player:p2');
  r.use('p1', r.give('p1', 'D191'), 'self');
  const good = Mystic.pack(r.rt);
  assert.doesNotThrow(() => Mystic.validateState(good.store));
  const bad = edit => { const data = structuredClone(good); edit(data.store, data); return data; };
  const cases = {
    'wrong version': bad((s, d) => { d.version = 'haunt-mystic-charm-items/0'; }),
    'missing store': bad((s, d) => { delete d.store; }),
    'null store': bad((s, d) => { d.store = null; }),
    'array store': bad((s, d) => { d.store = []; }),
    'missing list': bad(s => { delete s.lures; }),
    'non-array list': bad(s => { s.taunts = {}; }),
    'unknown list': bad(s => { s.extras = []; }),
    'oversized list': bad(s => { s.silentSteps = Array.from({ length: 65 }, () => ({ actorId: 'p1', sourceId: 'D191' })); }),
    'null entry': bad(s => { s.reveals.push(null); }),
    'array entry': bad(s => { s.reveals.push([]); }),
    'unknown entry key': bad(s => { s.reveals[0].monsters = [{ monsterId: 'dev-haunt', nodeRole: 'mouth' }]; }),
    'NaN expiry': bad(s => { s.reveals[0].expiresAt = NaN; }),
    'infinite expiry': bad(s => { s.reveals[0].expiresAt = Infinity; }),
    'negative expiry': bad(s => { s.reveals[0].expiresAt = -1; }),
    'expiry beyond source duration': bad(s => { s.reveals[0].expiresAt = r.now + 8001; }),
    'reveal kind mismatch': bad(s => { s.reveals[0].kind = 'flash'; }),
    'private reveal widened to all': bad(s => { s.reveals[0].audience = 'all'; }),
    'unknown source': bad(s => { s.reveals[0].sourceId = 'D94'; }),
    'source from another list': bad(s => { s.reveals[0].sourceId = 'D182'; }),
    'unknown actor': bad(s => { s.reveals[0].actorId = 'intruder'; }),
    'reading from the future': bad(s => { s.readings[0].readAt = r.now + 1; }),
    'reading with unknown monster': bad(s => { s.readings[0].monsters[0].monsterId = 'ghost-99'; }),
    'reading with non-catalog node': bad(s => { s.readings[0].monsters[0].nextNode = 'cellar-mouth'; }),
    'reading with empty monsters': bad(s => { s.readings[0].monsters = []; }),
    'reading monster not an object': bad(s => { s.readings[0].monsters = [null]; }),
    'ward on non-catalog anchor': bad(s => { s.anchorWards[0].anchorId = 'yard'; }),
    'ward rally flag forged': bad(s => { s.anchorWards[0].rally = true; }),
    'ward without phase': bad(s => { delete s.anchorWards[0].phaseId; }),
    'might bonus inflated': bad(s => { s.mightBuffs[0].bonus = 1000; }),
    'might bonus not finite': bad(s => { s.mightBuffs[0].bonus = Infinity; }),
    'ribbon without giver': bad(s => { delete s.mightBuffs[0].grantedBy; }),
    'ribbon tied on self': bad(s => { s.mightBuffs[0].grantedBy = 'p2'; }),
    'silent step for unknown actor': bad(s => { s.silentSteps[0].actorId = ''; })
  };
  const live = JSON.stringify(r.rt.state);
  for (const [name, data] of Object.entries(cases)) {
    assert.throws(() => Mystic.unpack(r.rt, data), /Invalid mystic|Unknown mystic/, name);
    assert.throws(() => Mystic.unpack(r.rt, data, { suppressConsequences: true }), /Invalid mystic|Unknown mystic/, `${name} (suppressed)`);
    assert.equal(JSON.stringify(r.rt.state), live, `${name} left state untouched`);
  }
  for (const data of ['store', 7, [], true]) assert.throws(() => Mystic.unpack(r.rt, data), /Invalid mystic/);
  assert.throws(() => Mystic.unpack(null, good), /Runtime state required/);
  r.rt.state[KEY].reveals.push({ junk: true });
  assert.throws(() => Mystic.pack(r.rt), /Invalid mystic/, 'pack refuses a corrupted live store');
});
