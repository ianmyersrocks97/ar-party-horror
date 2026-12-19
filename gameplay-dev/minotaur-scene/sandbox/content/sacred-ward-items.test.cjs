'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { ContentRuntime } = require('./runtime.cjs');
const C = require('./catalog.cjs');
const S = require('./storage.cjs');
const World = require('./world-runtime.cjs');
const Checkpoints = require('./session-checkpoints.cjs');
const SacredWards = require('./sacred-ward-items.cjs');
const { layouts } = require('../contract.cjs');

function rig(scenarioId = 'H6-02.light-ritual', count = 2, room = layouts[0]) {
  let now = 1000, serial = 0;
  const rt = new ContentRuntime({ room: structuredClone(room), layout: S.fixture(room), now: () => now, id: () => `sw-${++serial}` });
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

test('D03 and D65 candles stay unlimited, light current anchor, and flicker out when running', () => {
  for (const typeId of ['D03', 'D65']) {
    const r = rig();
    const id = r.give('p1', typeId);
    r.cmd('p1', 'use', { itemId: id, target: 'self' });
    assert.equal(r.rt.state.items[id].uses, 1);
    assert.equal(r.rt.state.items[id].spent, false);
    assert.ok(r.rt.snapshot('p1').players.p1.world.litAnchors.includes('hall'), typeId);
    r.cmd('p1', 'world', { action: 'movement-mode', data: { mode: 'running' } });
    r.cmd('p1', 'move', { nodeRole: 'hall-fork' });
    assert.equal(SacredWards.lightAt(r.rt, 'hall-fork'), false, typeId);
    r.cmd('p1', 'use', { itemId: id, target: 'self' });
    assert.equal(SacredWards.lightAt(r.rt, 'hall-fork'), true, typeId);
  }
});

test('D07 blocks demons, D62 and D66 block all species + one curse grab', () => {
  const adj = layouts[0].graph.edges.map(([a, b]) => (a === 'tribute-door' ? b : b === 'tribute-door' ? a : null)).find(Boolean);
  const r = rig();
  r.rt.state.players.p1.nodeRole = 'tribute-door';
  const d07 = r.give('p1', 'D07');
  r.cmd('p1', 'use', { itemId: d07, target: 'anchor:tribute-door' });
  r.rt.state.monsters['dev-haunt'].nodeRole = adj;
  r.rt.state.monsters['dev-haunt'].species = 'demon';
  assert.equal(World.crossMonster(r.rt, 'dev-haunt', 'tribute-door', 'tribute-door').reason, 'sacred-ward');
  r.rt.state.monsters['dev-haunt'].species = 'ghost';
  assert.equal(World.crossMonster(r.rt, 'dev-haunt', 'tribute-door', 'tribute-door').crossed, true);

  for (const typeId of ['D62', 'D66']) {
    const rr = rig();
    rr.rt.state.players.p1.nodeRole = 'tribute-door';
    const itemId = rr.give('p1', typeId);
    rr.cmd('p1', 'use', { itemId, target: 'anchor:tribute-door' });
    rr.rt.state.monsters['dev-haunt'].nodeRole = adj;
    rr.rt.state.monsters['dev-haunt'].species = 'ghost';
    assert.equal(World.crossMonster(rr.rt, 'dev-haunt', 'tribute-door', 'tribute-door').reason, 'sacred-ward', typeId);
    const curse = World.stimulus(rr.rt, 'p1', 'apply-status', { subjectType: 'player', subjectId: 'p1', type: 'curse' });
    assert.equal(curse.applied, false, typeId);
    assert.equal(curse.reason, 'sacred-ward', typeId);
  }
});

test('D11 clears afflictions & H7-02 denial; D16 heals/frees teammate; D32 cuts web, bargain, and petrify', () => {
  const k = rig('H7-02.kraken-head', 3);
  k.rt.state.worldEffects.statuses.push({ subjectType: 'player', subjectId: 'p1', type: 'panic', expiresAt: k.now + 30000 });
  const ganesh = k.give('p1', 'D11');
  k.cmd('p1', 'use', { itemId: ganesh, target: 'self' });
  assert.equal(k.rt.state.objective.nodeDenied, false);
  assert.equal(k.rt.state.worldEffects.statuses.some(s => s.subjectId === 'p1'), false);

  const h = rig('H6-02.light-ritual', 2);
  h.rt.state.players.p2.health = 60;
  const hanuman = h.give('p1', 'D16');
  h.cmd('p1', 'use', { itemId: hanuman, target: 'player:p2' });
  assert.equal(h.rt.state.players.p2.health, 80);

  const g = rig('H7-03.guardian-wakes', 2);
  g.rt.state.players.p1.nodeRole = 'hall-fork';
  const kirpan = g.give('p1', 'D32');
  g.cmd('p1', 'use', { itemId: kirpan, target: 'self' });
  assert.deepEqual(g.rt.state.objective.websCut, ['web-1']);

  const d = rig('H5-01.demon-banish', 2);
  d.rt.state.objective.signedBy.push('p1');
  const k2 = d.give('p1', 'D32');
  d.cmd('p1', 'use', { itemId: k2, target: 'self' });
  assert.deepEqual(d.rt.state.objective.signedBy, []);
  assert.equal(d.rt.state.objective.loopholeBroken, true);

  const t = rig('H9-03.troll-toll', 2);
  t.rt.state.objective.petrified.push('p2');
  const k3 = t.give('p1', 'D32');
  t.cmd('p1', 'use', { itemId: k3, target: 'player:p2' });
  assert.deepEqual(t.rt.state.objective.petrified, []);
});

test('D29 hides, D34 blocks fake-view, D35 silences, D36 protects, D73/D75 bless and checkpoint cleanly', () => {
  const r = rig('H6-02.light-ritual', 2);
  const veil = r.give('p1', 'D29');
  const kesh = r.give('p1', 'D34');
  const kachera = r.give('p1', 'D35');
  const turban = r.give('p1', 'D36');
  r.cmd('p1', 'use', { itemId: veil, target: 'self' });
  assert.equal(SacredWards.isHidden(r.rt, 'p1'), true);
  assert.equal(World.trackNode(r.rt, 'dev-haunt', 'p1'), null);
  r.cmd('p1', 'use', { itemId: kesh, target: 'self' });
  assert.equal(World.stimulus(r.rt, 'p1', 'apply-status', { subjectType: 'player', subjectId: 'p1', type: 'fake-view' }).reason, 'identity-guard');
  r.cmd('p1', 'use', { itemId: kachera, target: 'self' });
  assert.equal(SacredWards.isNoiseMasked(r.rt, 'p1'), true);
  r.cmd('p1', 'use', { itemId: turban, target: 'self' });
  assert.equal(SacredWards.canTarget(r.rt, 'dev-haunt', 'p2'), false);
  r.advance(15000);
  assert.equal(SacredWards.isHidden(r.rt, 'p1'), false);
  assert.equal(SacredWards.canTarget(r.rt, 'dev-haunt', 'p1'), true);

  const l = rig('H6-02.light-ritual', 2);
  l.rt.state.worldEffects.statuses.push({ subjectType: 'anchor', subjectId: 'hall', type: 'curse', expiresAt: l.now + 30000 });
  l.rt.state.players.p2.sanity = 60;
  const lotus = l.give('p1', 'D73');
  const flag = l.give('p1', 'D75');
  l.cmd('p1', 'use', { itemId: lotus, target: 'anchor:hall' });
  assert.equal(l.rt.state.worldEffects.statuses.some(s => s.subjectType === 'anchor' && s.subjectId === 'hall' && s.type === 'curse'), false);
  l.advance(10000);
  assert.equal(l.rt.state.players.p2.sanity, 70);
  l.cmd('p1', 'use', { itemId: flag, target: 'anchor:hall' });
  assert.equal(l.rt.state.players.p2.sanity, 80);
  assert.equal(World.stimulus(l.rt, 'p1', 'fake-cue', { kind: 'fake-noise', anchorId: 'hall' }).blocked, true);

  const saved = Checkpoints.pack({ runtime: l.rt, tokens: new Map([['a'.repeat(48), { actor: 'p1', epoch: 1 }], ['b'.repeat(48), { actor: 'p2', epoch: 1 }]]), opened: l.now });
  assert.doesNotThrow(() => Checkpoints.validate(saved));
  assert.equal(C.itemTypes.length, 187);
  assert.equal(C.instanceIds.length, 214);
});

test('D32 Kirpan emits guardian-web-cut and D36 protector taunt respects ceasefire canTarget', () => {
  const g = rig('H7-03.guardian-wakes', 2);
  g.rt.state.players.p1.nodeRole = 'hall-fork';
  const kirpan = g.give('p1', 'D32');
  g.cmd('p1', 'use', { itemId: kirpan, target: 'self' });
  assert.ok(g.rt.state.events.some(e => e.type === 'guardian-web-cut' && e.web === 'web-1' && e.sourceId === 'D32'));

  const c = rig('H6-02.light-ritual', 2);
  c.rt.state.monsters['dev-haunt'].targetId = null;
  const ceasefire = c.give('p1', 'D17');
  const turban = c.give('p1', 'D36');
  c.cmd('p1', 'use', { itemId: ceasefire, target: 'room' });
  c.cmd('p1', 'use', { itemId: turban, target: 'self' });
  assert.equal(c.rt.state.monsters['dev-haunt'].targetId, null, 'taunt must respect active ceasefire');
});
