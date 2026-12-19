'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { ContentRuntime } = require('./runtime.cjs');
const C = require('./catalog.cjs');
const S = require('./storage.cjs');
const Checkpoints = require('./session-checkpoints.cjs');
const Arsenal = require('./arsenal-items.cjs');
const { layouts } = require('../contract.cjs');

function rig(scenarioId = 'H6-02.light-ritual', count = 2, room = layouts[0]) {
  let now = 1000, serial = 0;
  const rt = new ContentRuntime({ room: structuredClone(room), layout: S.fixture(room), now: () => now, id: () => `ars-${++serial}` });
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

test('D13 Arrow of Rama keeps unlimited ammo, reloads in 10s, deals 20 dmg and pins monster for 10s', () => {
  const r = rig();
  const id = r.give('p1', 'D13');
  r.cmd('p1', 'use', { itemId: id, target: 'monster:dev-haunt' });
  assert.equal(r.rt.state.items[id].uses, 1);
  assert.equal(r.rt.state.items[id].spent, false);
  assert.throws(() => r.cmd('p1', 'use', { itemId: id, target: 'monster:dev-haunt' }), /cooling down/);
  assert.equal(Arsenal.canCross(r.rt, 'dev-haunt', 'mouth'), false);
  const hit = r.rt.state.events.find(e => e.type === 'item-creature-hit' && e.itemId === id);
  assert.equal(hit.damage, 20);
  r.advance(10000);
  assert.equal(Arsenal.canCross(r.rt, 'dev-haunt', 'mouth'), true);
  r.cmd('p1', 'use', { itemId: id, target: 'monster:dev-haunt' });
  assert.equal(r.rt.state.items[id].spent, false);
});

test('D135 Microscope Slide doubles the next creature hit and D63/D222 mark monster nodes', () => {
  const r = rig();
  const scope = r.give('p1', 'D135');
  const dreidel = r.give('p1', 'D63');
  r.cmd('p1', 'use', { itemId: scope, target: 'monster:dev-haunt' });
  assert.equal(r.rt.snapshot('p1').players.p1.world.arsenal.weakPointActive, true);
  r.cmd('p1', 'use', { itemId: dreidel, target: 'monster:dev-haunt' });
  const hit = r.rt.state.events.find(e => e.type === 'item-creature-hit' && e.itemId === dreidel);
  assert.equal(hit.damage, 20, '10 base doubled by D135 weak point');
  assert.equal(hit.multiplier, 2);
  assert.equal(r.rt.snapshot('p1').players.p1.world.arsenal.weakPointActive, false);
  assert.equal(r.rt.snapshot('p1').players.p1.world.arsenal.marks.length, 1);

  const tofu = r.give('p1', 'D222');
  r.cmd('p1', 'use', { itemId: tofu, target: 'monster:dev-haunt' });
  r.advance(10000);
  assert.equal(r.rt.snapshot('p1').players.p1.world.arsenal.marks.filter(m => m.sourceId === 'D222').length, 1);
  r.advance(20000);
  assert.equal(r.rt.snapshot('p1').players.p1.world.arsenal.marks.length, 0);
});

test('D164, D176, D196 and D252 apply boss 1s break-free vs normal duration, silence, noise and blind targeting', () => {
  const norm = rig();
  const spray = norm.give('p1', 'D252');
  norm.cmd('p1', 'use', { itemId: spray, target: 'monster:dev-haunt' });
  assert.equal(Arsenal.canTarget(norm.rt, 'dev-haunt'), false);
  assert.equal(Arsenal.canCross(norm.rt, 'dev-haunt', 'mouth'), false);
  norm.advance(9999);
  assert.equal(Arsenal.canTarget(norm.rt, 'dev-haunt'), false);
  norm.advance(1);
  assert.equal(Arsenal.canTarget(norm.rt, 'dev-haunt'), true);

  const boss = rig();
  boss.rt.state.monsters['dev-haunt'].kind = 'boss';
  const bolt = boss.give('p1', 'D164');
  boss.cmd('p1', 'use', { itemId: bolt, target: 'monster:dev-haunt' });
  assert.equal(Arsenal.isSilenced(boss.rt, 'dev-haunt'), true);
  assert.equal(Arsenal.canCross(boss.rt, 'dev-haunt', 'mouth'), false);
  boss.advance(1000);
  assert.equal(Arsenal.canCross(boss.rt, 'dev-haunt', 'mouth'), true);
  assert.equal(Arsenal.isSilenced(boss.rt, 'dev-haunt'), true);
  boss.advance(5000);
  assert.equal(Arsenal.isSilenced(boss.rt, 'dev-haunt'), false);

  const eagle = boss.give('p1', 'D176');
  const plate = boss.give('p1', 'D196');
  boss.cmd('p1', 'use', { itemId: eagle, target: 'monster:dev-haunt' });
  assert.ok(boss.rt.state.events.some(e => e.type === 'eagle-rally'));
  boss.advance(2500);
  boss.cmd('p1', 'use', { itemId: plate, target: 'monster:dev-haunt' });
  assert.ok(boss.rt.state.events.some(e => e.type === 'whole-house-noise' && e.sourceId === 'D196'));
});

test('D229 and D236 deal 10 damage and knock monster back one node', () => {
  const r = rig();
  const m = r.rt.state.monsters['dev-haunt'];
  assert.equal(m.nodeRole, 'mouth');
  const pit = r.give('p1', 'D229');
  r.cmd('p1', 'use', { itemId: pit, target: 'monster:dev-haunt' });
  assert.equal(m.nodeRole, 'spine');
  const sigh = r.give('p1', 'D236');
  r.cmd('p1', 'use', { itemId: sigh, target: 'monster:dev-haunt' });
  assert.equal(m.nodeRole, 'mouth');
});

test('D229 knockback skips non-anchor neighbors and does not consume one-entry D238 wards', () => {
  for (const node of ['mouth', 'spine', 'corner-b']) {
    const r = rig();
    const m = r.rt.state.monsters['dev-haunt'];
    m.nodeRole = node;
    m.previousNode = node === 'mouth' ? 'cellar-mouth' : node === 'spine' ? 'stairwell' : 'yard';
    const pit = r.give('p1', 'D229');
    r.cmd('p1', 'use', { itemId: pit, target: 'monster:dev-haunt' });
    assert.ok(C.roles.includes(m.nodeRole), `${node}: knocked onto non-anchor ${m.nodeRole}`);
  }

  const w = rig();
  const m = w.rt.state.monsters['dev-haunt'];
  m.nodeRole = 'spine';
  m.previousNode = 'tribute-door';
  w.rt.state.worldEffects.wards.push({ sourceId: 'D238', anchorId: 'tribute-door', entriesRemaining: 1, expiresAt: w.now + 30000 });
  const pit = w.give('p1', 'D229');
  w.cmd('p1', 'use', { itemId: pit, target: 'monster:dev-haunt' });
  assert.notEqual(m.nodeRole, 'tribute-door', 'knockback must not enter warded tribute-door');
  assert.equal(w.rt.state.worldEffects.wards.length, 1, 'D238 ward must remain unconsumed');
  assert.equal(w.rt.state.events.some(e => e.type === 'monster-ward-blocked'), false);
});

test('D262 deals 40 vs Talos scenarios (20 normal), D263 pins 10s, D278 reveals changeling, D282 cuts bindings', () => {
  const talos = rig('H7-03.guardian-wakes', 2);
  const hammer = talos.give('p1', 'D262');
  talos.cmd('p1', 'use', { itemId: hammer, target: 'monster:dev-haunt' });
  const th = talos.rt.state.events.find(e => e.type === 'item-creature-hit' && e.itemId === hammer);
  assert.equal(th.damage, 40);

  const normal = rig('H6-02.light-ritual', 2);
  const h2 = normal.give('p1', 'D262');
  normal.cmd('p1', 'use', { itemId: h2, target: 'monster:dev-haunt' });
  const nh = normal.rt.state.events.find(e => e.type === 'item-creature-hit' && e.itemId === h2);
  assert.equal(nh.damage, 20);
  const nail = normal.give('p1', 'D263');
  normal.cmd('p1', 'use', { itemId: nail, target: 'monster:dev-haunt' });
  assert.equal(Arsenal.canCross(normal.rt, 'dev-haunt', 'mouth'), false);

  const fairy = rig('H9-02.fairy-vote', 2);
  const cold = fairy.give('p1', 'D278');
  fairy.cmd('p1', 'use', { itemId: cold, target: 'monster:dev-haunt' });
  assert.equal(fairy.rt.state.objective.changelingRevealed, true);

  const troll = rig('H9-03.troll-toll', 2);
  troll.rt.state.objective.petrified.push('p2');
  const exc = troll.give('p1', 'D282');
  troll.cmd('p1', 'use', { itemId: exc, target: 'player:p2' });
  assert.deepEqual(troll.rt.state.objective.petrified, []);
  troll.advance(20000);
  troll.cmd('p1', 'use', { itemId: exc, target: 'boss' });
  assert.equal(troll.rt.state.events.find(e => e.type === 'item-creature-hit' && e.itemId === exc).damage, 20);

  const saved = Checkpoints.pack({ runtime: fairy.rt, tokens: new Map([['a'.repeat(48), { actor: 'p1', epoch: 1 }], ['b'.repeat(48), { actor: 'p2', epoch: 1 }]]), opened: fairy.now });
  assert.doesNotThrow(() => Checkpoints.validate(saved));
  assert.equal(C.itemTypes.length, 242);
  assert.equal(C.instanceIds.length, 269);
});
