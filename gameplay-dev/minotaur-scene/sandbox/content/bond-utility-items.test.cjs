'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { ContentRuntime } = require('./runtime.cjs');
const C = require('./catalog.cjs');
const S = require('./storage.cjs');
const Checkpoints = require('./session-checkpoints.cjs');
const BondUtility = require('./bond-utility-items.cjs');
const { layouts } = require('../contract.cjs');

function rig(scenarioId = 'H6-02.light-ritual', count = 3, room = layouts[0]) {
  let now = 1000, serial = 0;
  const rt = new ContentRuntime({ room: structuredClone(room), layout: S.fixture(room), now: () => now, id: () => `bu-${++serial}` });
  const ids = Array.from({ length: count }, (_, i) => `p${i + 1}`);
  for (const id of ids) rt.join(id);
  rt.start(ids[0], scenarioId);
  const cmd = (id, type, payload = {}, commandId = `c-${++serial}`) =>
    rt.command({ actor: id, generation: rt.state.generation, commandId, type, payload });
  const give = (id, typeId) => {
    const itemId = `r2-${typeId.toLowerCase()}-01`;
    const it = rt.state.items[itemId];
    assert.ok(it, `Missing instance for ${typeId}`);
    if (it.owner && it.owner !== id) {
      rt.state.players[it.owner].inventory = rt.state.players[it.owner].inventory.filter(x => x !== itemId);
    }
    it.owner = id;
    if (!rt.state.players[id].inventory.includes(itemId)) rt.state.players[id].inventory.push(itemId);
    return itemId;
  };
  return { rt, ids, cmd, give, get now() { return now; }, advance: ms => { now += ms; rt.tick(); } };
}

test('D58 and D186 pair-bond split health and sanity hits without recursion', () => {
  for (const typeId of ['D58', 'D186']) {
    const r = rig('H6-02.light-ritual', 2);
    const id = r.give('p1', typeId);
    r.cmd('p1', 'use', { itemId: id, target: 'player:p2' });
    assert.equal(r.rt.snapshot('p1').players.p1.world.bondUtility.bonded, true);
    r.cmd('p1', 'damage', { kind: 'health', amount: 20 });
    assert.equal(r.rt.state.players.p1.health, 90, typeId);
    assert.equal(r.rt.state.players.p2.health, 90, typeId);
    const sBefore1 = r.rt.state.players.p1.sanity;
    const sBefore2 = r.rt.state.players.p2.sanity;
    r.cmd('p1', 'damage', { kind: 'sanity', amount: 20 });
    assert.equal(r.rt.state.players.p1.sanity, sBefore1 - 10, typeId);
    assert.equal(r.rt.state.players.p2.sanity, sBefore2 - 10, typeId);
  }
});

test('D143 ARC Triangle splits across trio and D166 Balanced Ledger splits next hit across whole party then consumes', () => {
  const trio = rig('H6-02.light-ritual', 3);
  const tri = trio.give('p1', 'D143');
  trio.cmd('p1', 'use', { itemId: tri, target: 'anchor-group' });
  trio.cmd('p1', 'damage', { kind: 'health', amount: 20 });
  assert.equal(trio.rt.state.players.p1.health, 92);
  assert.equal(trio.rt.state.players.p2.health, 94);
  assert.equal(trio.rt.state.players.p3.health, 94);

  const party = rig('H6-02.light-ritual', 3);
  const ledger = party.give('p1', 'D166');
  party.cmd('p1', 'use', { itemId: ledger, target: 'room' });
  assert.equal(party.rt.snapshot('p2').players.p2.world.bondUtility.partySplitActive, true);
  party.cmd('p2', 'damage', { kind: 'health', amount: 20 });
  assert.equal(party.rt.state.players.p2.health, 92);
  assert.equal(party.rt.state.players.p1.health, 94);
  assert.equal(party.rt.state.players.p3.health, 94);
  assert.equal(party.rt.snapshot('p2').players.p2.world.bondUtility.partySplitActive, false);
  party.cmd('p2', 'damage', { kind: 'health', amount: 20 });
  assert.equal(party.rt.state.players.p2.health, 72);
});

test('D83 Taiji Pendant splits next health or sanity hit 50/50 between Health and Sanity then consumes', () => {
  const r = rig('H6-02.light-ritual', 2);
  const p = r.give('p1', 'D83');
  r.cmd('p1', 'use', { itemId: p, target: 'self' });
  assert.equal(r.rt.state.players.p1.sanity, 90);
  r.cmd('p1', 'damage', { kind: 'health', amount: 20 });
  assert.equal(r.rt.state.players.p1.health, 90);
  assert.equal(r.rt.state.players.p1.sanity, 80);
  assert.equal(r.rt.snapshot('p1').players.p1.world.bondUtility.taijiActive, false);
  r.advance(15000);
  r.cmd('p1', 'use', { itemId: p, target: 'self' });
  assert.equal(r.rt.state.players.p1.sanity, 70);
  r.cmd('p1', 'damage', { kind: 'sanity', amount: 20 });
  assert.equal(r.rt.state.players.p1.health, 80);
  assert.equal(r.rt.state.players.p1.sanity, 60);
});

test('D41 heals teammates +20 sanity and masks noise; D89 calms teammate and clears panic', () => {
  const r = rig('H6-02.light-ritual', 2);
  r.rt.state.players.p2.sanity = 50;
  const pick = r.give('p1', 'D41');
  r.cmd('p1', 'use', { itemId: pick, target: 'anchor:hall' });
  assert.equal(r.rt.state.players.p2.sanity, 70);
  assert.equal(BondUtility.isNoiseMasked(r.rt), true);
  r.advance(20000);
  assert.equal(BondUtility.isNoiseMasked(r.rt), false);

  r.rt.state.worldEffects.statuses.push({ subjectType: 'player', subjectId: 'p2', type: 'panic', expiresAt: r.now + 30000 });
  const feather = r.give('p1', 'D89');
  r.cmd('p1', 'use', { itemId: feather, target: 'player:p2' });
  assert.equal(r.rt.state.players.p2.sanity, 90);
  assert.equal(r.rt.state.worldEffects.statuses.some(s => s.subjectId === 'p2' && s.type === 'panic'), false);
});

test('D42 cushion breaks on move; D50/D76/D105 hide room; D235 blocks move and hides; checkpoint validates', () => {
  const r = rig('H6-02.light-ritual', 2);
  const cushion = r.give('p1', 'D42');
  r.cmd('p1', 'use', { itemId: cushion, target: 'self' });
  assert.equal(BondUtility.isHidden(r.rt, 'p1'), true);
  assert.equal(BondUtility.canTarget(r.rt, 'dev-haunt', 'p1'), false);
  r.cmd('p1', 'move', { nodeRole: 'hall-fork' });
  assert.equal(BondUtility.isHidden(r.rt, 'p1'), false);

  for (const [id, ms] of [['D50', 20000], ['D76', 20000], ['D105', 10000]]) {
    const rr = rig('H6-02.light-ritual', 2);
    const itemId = rr.give('p1', id);
    rr.cmd('p1', 'use', { itemId, target: 'room' });
    assert.equal(BondUtility.isHidden(rr.rt, 'p2'), true, id);
    rr.advance(ms);
    assert.equal(BondUtility.isHidden(rr.rt, 'p2'), false, id);
  }

  const b = rig('H6-02.light-ritual', 2);
  const blanket = b.give('p1', 'D235');
  b.cmd('p1', 'use', { itemId: blanket, target: 'self' });
  assert.equal(BondUtility.isHidden(b.rt, 'p1'), true);
  assert.equal(BondUtility.isMovementBlocked(b.rt, 'p1'), true);
  assert.throws(() => b.cmd('p1', 'move', { nodeRole: 'hall-fork' }), /Weighted Blanket/);
  const saved = Checkpoints.pack({ runtime: b.rt, tokens: new Map([['a'.repeat(48), { actor: 'p1', epoch: 1 }], ['b'.repeat(48), { actor: 'p2', epoch: 1 }]]), opened: b.now });
  assert.doesNotThrow(() => Checkpoints.validate(saved));
  b.advance(20000);
  assert.equal(BondUtility.isMovementBlocked(b.rt, 'p1'), false);
  assert.equal(C.itemTypes.length, 242);
  assert.equal(C.instanceIds.length, 269);
});

test('splitIncomingDamage routes peer shares through Spotter save and interrupts, and solo hit preserves party split', () => {
  const r = rig('H6-02.light-ritual', 2);
  const ledger = r.give('p1', 'D166');
  r.cmd('p1', 'use', { itemId: ledger, target: 'room' });
  r.rt.state.players.p2.health = 10;
  r.rt.state.players.p2.effects.spotterPhase = r.rt.state.id;
  r.rt.state.objective.holds.p2 = { actor: 'p2', role: 'vent', nodeRole: 'hall', holdId: 'h1', seq: 1, startedAt: r.now, lastAt: r.now };
  r.cmd('p1', 'damage', { kind: 'health', amount: 20 });
  assert.equal(r.rt.state.players.p2.health, 10, 'Spotter save must rescue peer at 10 HP instead of downing');
  assert.equal(r.rt.state.players.p2.effects.spotterPhase, undefined);
  assert.equal(r.rt.state.objective.holds.p2, undefined, 'shared damage must interrupt peer hold');
  assert.ok(r.rt.state.events.some(e => e.type === 'damage' && e.actor === 'p2' && e.spotterSaved === true));

  // Solo player hit does not waste an active party split
  const solo = rig('H6-02.light-ritual', 2);
  const soloLedger = solo.give('p1', 'D166');
  solo.cmd('p1', 'use', { itemId: soloLedger, target: 'room' });
  solo.rt.state.players.p2.health = 0;
  solo.cmd('p1', 'damage', { kind: 'health', amount: 20 });
  assert.equal(solo.rt.state.players.p1.health, 80);
  assert.equal(solo.rt.snapshot('p1').players.p1.world.bondUtility.partySplitActive, true, 'solo hit keeps partySplit armed');

  // Taiji routes cross-stat health hit through Spotter save
  const tj = rig('H6-02.light-ritual', 2);
  const pend = tj.give('p1', 'D83');
  tj.cmd('p1', 'use', { itemId: pend, target: 'self' });
  tj.rt.state.players.p1.health = 10;
  tj.rt.state.players.p1.effects.spotterPhase = tj.rt.state.id;
  tj.cmd('p1', 'damage', { kind: 'sanity', amount: 20 });
  assert.equal(tj.rt.state.players.p1.health, 10, 'Taiji cross-stat health share respects Spotter save');
});
