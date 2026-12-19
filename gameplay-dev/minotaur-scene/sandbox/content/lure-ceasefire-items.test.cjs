'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { ContentRuntime } = require('./runtime.cjs');
const C = require('./catalog.cjs');
const S = require('./storage.cjs');
const Checkpoints = require('./session-checkpoints.cjs');
const LureCeasefire = require('./lure-ceasefire-items.cjs');
const { layouts } = require('../contract.cjs');

function rig(scenarioId = 'H6-02.light-ritual', count = 2, room = layouts[0]) {
  let now = 1000, serial = 0;
  const rt = new ContentRuntime({ room: structuredClone(room), layout: S.fixture(room), now: () => now, id: () => `lc-${++serial}` });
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

test('D17, D30, D47 and D165 activate room ceasefire blocking targeting and crossing until expiry', () => {
  for (const [id, ms] of [['D17', 30000], ['D30', 30000], ['D47', 20000], ['D165', 30000]]) {
    const r = rig();
    const itemId = r.give('p1', id);
    r.cmd('p1', 'use', { itemId, target: 'room' });
    assert.equal(LureCeasefire.ceasefireActive(r.rt), true, id);
    assert.equal(LureCeasefire.canTarget(r.rt, 'dev-haunt'), false, id);
    assert.equal(LureCeasefire.canCross(r.rt, 'dev-haunt', 'mouth', 'spine'), false, id);
    assert.equal(r.rt.snapshot('p1').players.p1.world.ceasefireActive, true, id);
    r.advance(ms - 1);
    assert.equal(LureCeasefire.ceasefireActive(r.rt), true, id);
    r.advance(1);
    assert.equal(LureCeasefire.ceasefireActive(r.rt), false, id);
  }
});

test('D116, D177 and D225 set activeLureAnchor and D177 emits whole-house-noise for any anchor', () => {
  const r = rig();
  const horn = r.give('p1', 'D116');
  const air = r.give('p1', 'D177');
  const cheese = r.give('p1', 'D225');
  r.cmd('p1', 'use', { itemId: horn, target: 'anchor:hall' });
  assert.equal(LureCeasefire.activeLureAnchor(r.rt), 'hall');
  assert.equal(r.rt.snapshot('p1').players.p1.world.monsters[0].knownNode, 'hall');
  r.cmd('p1', 'use', { itemId: air, target: 'anchor:corner-b' });
  assert.equal(LureCeasefire.activeLureAnchor(r.rt), 'corner-b');
  assert.ok(r.rt.state.events.some(e => e.type === 'whole-house-noise' && e.sourceId === 'D177' && e.anchorId === 'corner-b'));
  r.cmd('p1', 'use', { itemId: cheese, target: 'anchor:hall' });
  assert.equal(LureCeasefire.activeLureAnchor(r.rt), 'hall');
  r.advance(20000);
  assert.equal(LureCeasefire.activeLureAnchor(r.rt), null);
});

test('D217 repels + lights anchor, D226 repels monster, D276 repels + blocks targeting/crossing toward actor node', () => {
  const r = rig();
  const m = r.rt.state.monsters['dev-haunt'];
  assert.equal(m.nodeRole, 'mouth');
  const lighter = r.give('p1', 'D217');
  r.cmd('p1', 'use', { itemId: lighter, target: 'monster:dev-haunt' });
  assert.equal(m.nodeRole, 'spine');
  assert.ok(r.rt.snapshot('p1').players.p1.world.litAnchors.includes('hall'));
  const tempeh = r.give('p1', 'D226');
  r.cmd('p1', 'use', { itemId: tempeh, target: 'monster:dev-haunt' });
  assert.equal(m.nodeRole, 'mouth');
  const rooster = r.give('p1', 'D276');
  r.cmd('p1', 'use', { itemId: rooster, target: 'monster:dev-haunt' });
  assert.equal(m.nodeRole, 'spine');
  assert.equal(LureCeasefire.canTarget(r.rt, 'dev-haunt'), false);
  assert.equal(LureCeasefire.canCross(r.rt, 'dev-haunt', 'spine', 'hall'), false);
  r.advance(10000);
  assert.equal(LureCeasefire.lightAt(r.rt, 'hall'), false);
  assert.equal(LureCeasefire.canTarget(r.rt, 'dev-haunt'), true);
});

test('D277 and D220 enforce 10s freeze on normal monsters and 1s break-free on bosses; checkpoint validates', () => {
  const norm = rig();
  const seeds = norm.give('p1', 'D277');
  norm.cmd('p1', 'use', { itemId: seeds, target: 'monster:dev-haunt' });
  assert.equal(LureCeasefire.canCross(norm.rt, 'dev-haunt', 'mouth', 'spine'), false);
  norm.advance(9999);
  assert.equal(LureCeasefire.canCross(norm.rt, 'dev-haunt', 'mouth', 'spine'), false);
  norm.advance(1);
  assert.equal(LureCeasefire.canCross(norm.rt, 'dev-haunt', 'mouth', 'spine'), true);

  const boss = rig();
  boss.rt.state.monsters['dev-haunt'].kind = 'boss';
  const shard = boss.give('p1', 'D220');
  boss.cmd('p1', 'use', { itemId: shard, target: 'monster:dev-haunt' });
  assert.equal(LureCeasefire.canCross(boss.rt, 'dev-haunt', 'mouth', 'spine'), false);
  const saved = Checkpoints.pack({ runtime: boss.rt, tokens: new Map([['a'.repeat(48), { actor: 'p1', epoch: 1 }], ['b'.repeat(48), { actor: 'p2', epoch: 1 }]]), opened: boss.now });
  assert.doesNotThrow(() => Checkpoints.validate(saved));
  boss.advance(1000);
  assert.equal(LureCeasefire.canCross(boss.rt, 'dev-haunt', 'mouth', 'spine'), true);
  assert.equal(C.itemTypes.length, 187);
  assert.equal(C.instanceIds.length, 214);
});

test('D226 repel skips non-anchor neighbors and does not consume one-entry D238 wards', () => {
  for (const node of ['mouth', 'spine', 'corner-b']) {
    const r = rig();
    const m = r.rt.state.monsters['dev-haunt'];
    m.nodeRole = node;
    m.previousNode = node === 'mouth' ? 'cellar-mouth' : node === 'spine' ? 'stairwell' : 'yard';
    const tempeh = r.give('p1', 'D226');
    r.cmd('p1', 'use', { itemId: tempeh, target: 'monster:dev-haunt' });
    assert.ok(C.roles.includes(m.nodeRole), `${node}: repelled onto non-anchor ${m.nodeRole}`);
  }

  const w = rig();
  const m = w.rt.state.monsters['dev-haunt'];
  m.nodeRole = 'spine';
  m.previousNode = 'tribute-door';
  w.rt.state.worldEffects.wards.push({ sourceId: 'D238', anchorId: 'tribute-door', entriesRemaining: 1, expiresAt: w.now + 30000 });
  const tempeh = w.give('p1', 'D226');
  w.cmd('p1', 'use', { itemId: tempeh, target: 'monster:dev-haunt' });
  assert.notEqual(m.nodeRole, 'tribute-door', 'repel must not enter warded tribute-door');
  assert.equal(w.rt.state.worldEffects.wards.length, 1, 'D238 ward must remain unconsumed');
  assert.equal(w.rt.state.events.some(e => e.type === 'monster-ward-blocked'), false);
});
