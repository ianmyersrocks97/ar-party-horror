'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { ContentRuntime } = require('./runtime.cjs');
const C = require('./catalog.cjs');
const S = require('./storage.cjs');
const World = require('./world-runtime.cjs');
const Checkpoints = require('./session-checkpoints.cjs');
const FolkArsenal = require('./folk-arsenal-items.cjs');
const { layouts } = require('../contract.cjs');

function rig(scenarioId = 'H6-02.light-ritual', count = 2, room = layouts[0]) {
  let now = 1000, serial = 0;
  const rt = new ContentRuntime({ room: structuredClone(room), layout: S.fixture(room), now: () => now, id: () => `fa-${++serial}` });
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

test('D280 reveals changeling, D281 repels & blocks node, D284 sets phase lure, D285 and D219 block one hit', () => {
  const f = rig('H9-02.fairy-vote', 2);
  const slipper = f.give('p1', 'D280');
  f.cmd('p1', 'use', { itemId: slipper, target: 'monster:dev-haunt' });
  assert.equal(f.rt.state.objective.changelingRevealed, true);

  const r = rig();
  r.rt.state.monsters['dev-haunt'].nodeRole = 'hall';
  r.rt.state.monsters['dev-haunt'].previousNode = 'hall-fork';
  const bell = r.give('p1', 'D281');
  r.cmd('p1', 'use', { itemId: bell, target: 'anchor:hall' });
  assert.equal(r.rt.state.monsters['dev-haunt'].nodeRole, 'hall-fork');
  assert.equal(World.crossMonster(r.rt, 'dev-haunt', 'hall', 'hall').reason, 'folk-arsenal');

  const bait = r.give('p1', 'D284');
  r.cmd('p1', 'use', { itemId: bait, target: 'anchor:hall' });
  assert.equal(FolkArsenal.activeLureAnchor(r.rt), 'hall');
  assert.equal(World.trackNode(r.rt, 'dev-haunt', 'p1'), 'hall');

  const jonah = r.give('p1', 'D285');
  const lid = r.give('p1', 'D219');
  r.cmd('p1', 'use', { itemId: jonah, target: 'self' });
  r.cmd('p1', 'damage', { kind: 'health', amount: 20 });
  assert.equal(r.rt.state.players.p1.health, 100);
  r.cmd('p1', 'use', { itemId: lid, target: 'self' });
  r.cmd('p1', 'damage', { kind: 'health', amount: 20 });
  assert.equal(r.rt.state.players.p1.health, 100);
  r.cmd('p1', 'damage', { kind: 'health', amount: 20 });
  assert.equal(r.rt.state.players.p1.health, 80);
});

test('D289 smashes + purifies anchor curse; D290/D291/D293 strike cleanly; D292 adds DoT + slow; D294 blinds 5s', () => {
  const r = rig();
  r.rt.state.worldEffects.statuses.push({ subjectType: 'anchor', subjectId: 'hall', type: 'curse', expiresAt: r.now + 30000 });
  const maccabee = r.give('p1', 'D289');
  r.cmd('p1', 'use', { itemId: maccabee, target: 'monster:dev-haunt' });
  assert.equal(r.rt.state.events.find(e => e.type === 'item-creature-hit' && e.itemId === maccabee).damage, 20);
  assert.equal(r.rt.state.worldEffects.statuses.some(s => s.subjectType === 'anchor' && s.type === 'curse'), false);

  const wafers = r.give('p1', 'D290');
  const tablets = r.give('p1', 'D291');
  const needle = r.give('p1', 'D293');
  r.cmd('p1', 'use', { itemId: wafers, target: 'monster:dev-haunt' });
  r.cmd('p1', 'use', { itemId: tablets, target: 'monster:dev-haunt' });
  r.advance(2500);
  r.cmd('p1', 'use', { itemId: needle, target: 'monster:dev-haunt' });
  assert.equal(r.rt.state.events.filter(e => e.type === 'item-creature-hit').length, 4);

  const powder = r.give('p1', 'D292');
  r.advance(6000);
  r.cmd('p1', 'use', { itemId: powder, target: 'monster:dev-haunt' });
  assert.equal(r.rt.snapshot('p1').players.p1.world.folkArsenal.activeDots.some(d => d.sourceId === 'D292'), true);
  assert.equal(FolkArsenal.canCross(r.rt, 'dev-haunt', 'mouth', 'spine'), false);
  r.advance(3000);
  assert.equal(FolkArsenal.canCross(r.rt, 'dev-haunt', 'mouth', 'spine'), true);

  const sand = r.give('p1', 'D294');
  r.cmd('p1', 'use', { itemId: sand, target: 'monster:dev-haunt' });
  assert.equal(FolkArsenal.canTarget(r.rt, 'dev-haunt'), false);
  r.advance(5000);
  assert.equal(FolkArsenal.canTarget(r.rt, 'dev-haunt'), true);
});

test('D205 binds 10s, D210 repels + pins 3s, D223 blocks ghost/demon for 30s, and checkpoints validate', () => {
  const r = rig();
  const shake = r.give('p1', 'D205');
  r.cmd('p1', 'use', { itemId: shake, target: 'monster:dev-haunt' });
  assert.equal(FolkArsenal.canTarget(r.rt, 'dev-haunt'), false);
  assert.equal(FolkArsenal.canCross(r.rt, 'dev-haunt', 'mouth', 'spine'), false);
  r.advance(10000);
  assert.equal(FolkArsenal.canTarget(r.rt, 'dev-haunt'), true);

  const whistle = r.give('p1', 'D210');
  r.cmd('p1', 'use', { itemId: whistle, target: 'monster:dev-haunt' });
  assert.equal(r.rt.state.monsters['dev-haunt'].nodeRole, 'spine');
  assert.equal(FolkArsenal.canCross(r.rt, 'dev-haunt', 'spine', 'mouth'), false);
  r.advance(3000);
  assert.equal(FolkArsenal.canCross(r.rt, 'dev-haunt', 'spine', 'mouth'), true);

  const nooch = r.give('p1', 'D223');
  r.cmd('p1', 'use', { itemId: nooch, target: 'anchor:hall' });
  r.rt.state.monsters['dev-haunt'].nodeRole = 'hall-fork';
  r.rt.state.monsters['dev-haunt'].species = 'ghost';
  assert.equal(World.crossMonster(r.rt, 'dev-haunt', 'hall', 'hall').reason, 'folk-arsenal');
  r.rt.state.monsters['dev-haunt'].species = 'minotaur';
  assert.equal(World.crossMonster(r.rt, 'dev-haunt', 'hall', 'hall').crossed, true);

  const saved = Checkpoints.pack({ runtime: r.rt, tokens: new Map([['a'.repeat(48), { actor: 'p1', epoch: 1 }], ['b'.repeat(48), { actor: 'p2', epoch: 1 }]]), opened: r.now });
  assert.doesNotThrow(() => Checkpoints.validate(saved));
  assert.equal(C.itemTypes.length, 266);
  assert.equal(C.instanceIds.length, 293);
});

test('D285 Jonah Prayer frees a WEB_REELED actor in H3-01 while FROZEN remains blocked', () => {
  const q = rig('H3-01.the-queen', 3);
  const jonah = q.give('p1', 'D285');
  const part = q.rt.state.extensions.webHaunts.participants.p1;
  part.status = 'WEB_REELED';
  part.webReeledAt = q.now;
  part.webReeledFrom = 'hall';
  q.cmd('p1', 'use', { itemId: jonah, target: 'self' });
  assert.equal(part.status, 'FREE');
  assert.equal(part.webReeledAt, undefined);
  assert.equal(part.webReeledFrom, undefined);

  part.status = 'FROZEN';
  part.frozenAt = q.now;
  q.advance(30000);
  assert.throws(() => q.cmd('p1', 'use', { itemId: jonah, target: 'self' }), /Participant must be free/);
});

test('H8-03 Flood rejects D282, D13, and D289 weapons', () => {
  for (const [typeId, target] of [['D282', 'boss'], ['D13', 'monster:dev-haunt'], ['D289', 'monster:dev-haunt']]) {
    const f = rig('H8-03.high-water', 2);
    const id = f.give('p1', typeId);
    assert.throws(() => f.cmd('p1', 'use', { itemId: id, target }), /Flood has no creature/, typeId);
  }
});

test('D210 repel skips non-anchor neighbors and does not consume one-entry D238 wards', () => {
  for (const node of ['mouth', 'spine', 'corner-b']) {
    const r = rig();
    const m = r.rt.state.monsters['dev-haunt'];
    m.nodeRole = node;
    m.previousNode = node === 'mouth' ? 'cellar-mouth' : node === 'spine' ? 'sealed' : 'yard';
    const whistle = r.give('p1', 'D210');
    r.cmd('p1', 'use', { itemId: whistle, target: 'monster:dev-haunt' });
    assert.ok(C.roles.includes(m.nodeRole), `${node}: repelled onto non-anchor ${m.nodeRole}`);
  }

  const w = rig();
  const m = w.rt.state.monsters['dev-haunt'];
  m.nodeRole = 'spine';
  m.previousNode = 'tribute-door';
  w.rt.state.worldEffects.wards.push({ sourceId: 'D238', anchorId: 'tribute-door', entriesRemaining: 1, expiresAt: w.now + 30000 });
  const whistle = w.give('p1', 'D210');
  w.cmd('p1', 'use', { itemId: whistle, target: 'monster:dev-haunt' });
  assert.notEqual(m.nodeRole, 'tribute-door', 'repel must not enter warded tribute-door');
  assert.equal(w.rt.state.worldEffects.wards.length, 1, 'D238 ward must remain unconsumed');
  assert.equal(w.rt.state.events.some(e => e.type === 'monster-ward-blocked'), false);
});
