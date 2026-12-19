'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { ContentRuntime } = require('./runtime.cjs');
const C = require('./catalog.cjs');
const S = require('./storage.cjs');
const World = require('./world-runtime.cjs');
const Checkpoints = require('./session-checkpoints.cjs');
const RelicCounters = require('./relic-counter-items.cjs');
const { layouts } = require('../contract.cjs');

function rig(scenarioId = 'H6-02.light-ritual', count = 2, room = layouts[0]) {
  let now = 1000, serial = 0;
  const rt = new ContentRuntime({ room: structuredClone(room), layout: S.fixture(room), now: () => now, id: () => `rc-${++serial}` });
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

test('D09/D39 rally & reveal, D24 blocks fake-noise & reveals monster, D28 points to safe anchor, D94 reveals node', () => {
  const r = rig();
  const bell = r.give('p1', 'D09');
  const gbell = r.give('p1', 'D39');
  const lantern = r.give('p1', 'D24');
  const compass = r.give('p1', 'D28');
  const dice = r.give('p1', 'D94');
  r.cmd('p1', 'use', { itemId: bell, target: 'anchor:hall' });
  r.cmd('p1', 'use', { itemId: gbell, target: 'anchor:hall' });
  assert.equal(r.rt.state.events.filter(e => e.type === 'bell-rally').length, 2);
  r.cmd('p1', 'use', { itemId: lantern, target: 'anchor:hall' });
  assert.equal(World.stimulus(r.rt, 'p1', 'fake-cue', { kind: 'fake-noise', anchorId: 'hall' }).blocked, true);
  r.cmd('p1', 'use', { itemId: compass, target: 'self' });
  r.cmd('p1', 'use', { itemId: dice, target: 'self' });
  const snap = r.rt.snapshot('p1').players.p1.world.relicCounter;
  assert.ok(snap.reveals.some(x => x.kind === 'safe-anchor' && x.anchorId === 'hall'));
  assert.ok(snap.reveals.some(x => x.kind === 'monsters'));
});

test('D81 wards door & reveals changeling, D84 blocks hit/curse, D87 cleanses anchor, D90 buffs melee, D91 steadies hand', () => {
  const f = rig('H9-02.fairy-vote', 2);
  f.rt.state.players.p1.nodeRole = 'tribute-door';
  const adj = layouts[0].graph.edges.map(([a, b]) => (a === 'tribute-door' ? b : b === 'tribute-door' ? a : null)).find(Boolean);
  f.rt.state.monsters['dev-haunt'].nodeRole = adj;
  const bagua = f.give('p1', 'D81');
  f.cmd('p1', 'use', { itemId: bagua, target: 'anchor:tribute-door' });
  assert.equal(f.rt.state.objective.changelingRevealed, true);
  assert.equal(World.crossMonster(f.rt, 'dev-haunt', 'tribute-door', 'tribute-door').reason, 'relic-counter');

  const r = rig();
  r.rt.state.worldEffects.statuses.push({ subjectType: 'anchor', subjectId: 'hall', type: 'curse', expiresAt: r.now + 30000 });
  const jade = r.give('p1', 'D84');
  const elem = r.give('p1', 'D87');
  const pill = r.give('p1', 'D90');
  const gris = r.give('p1', 'D91');
  r.cmd('p1', 'use', { itemId: jade, target: 'self' });
  r.cmd('p1', 'damage', { kind: 'health', amount: 20 });
  assert.equal(r.rt.state.players.p1.health, 100);
  r.cmd('p1', 'use', { itemId: elem, target: 'anchor:hall' });
  assert.equal(r.rt.state.worldEffects.statuses.some(s => s.subjectType === 'anchor' && s.type === 'curse'), false);
  r.cmd('p1', 'use', { itemId: pill, target: 'self' });
  const sigh = r.give('p1', 'D236');
  r.cmd('p1', 'use', { itemId: sigh, target: 'monster:dev-haunt' });
  assert.equal(r.rt.state.events.find(e => e.type === 'item-creature-hit' && e.itemId === sigh).damage, 20);
  r.cmd('p1', 'use', { itemId: gris, target: 'self' });
  assert.equal(r.rt.individualHoldDuration('p1', 3000), 2400);
  assert.equal(World.stimulus(r.rt, 'p1', 'apply-status', { subjectType: 'player', subjectId: 'p1', type: 'curse' }).reason, 'relic-ward');
});

test('D264 blinds, D267 freezes room, D268 hides for phase, D269 extends objective deadline and checkpoints validate', () => {
  const r = rig('H4-03.drowned-seal', 2);
  const startDeadline = r.rt.state.objective.deadlineAt;
  const mirror = r.give('p1', 'D264');
  const breaker = r.give('p1', 'D267');
  const faraday = r.give('p1', 'D268');
  const chrono = r.give('p1', 'D269');

  r.cmd('p1', 'use', { itemId: mirror, target: 'monster:dev-haunt' });
  assert.equal(RelicCounters.canTarget(r.rt, 'dev-haunt', 'p1'), false);
  assert.equal(RelicCounters.canCross(r.rt, 'dev-haunt', 'mouth', 'spine'), false);
  r.advance(10000);
  assert.equal(RelicCounters.canTarget(r.rt, 'dev-haunt', 'p1'), true);

  r.rt.state.monsters['dev-haunt'].kind = 'boss';
  r.cmd('p1', 'use', { itemId: breaker, target: 'room' });
  assert.equal(RelicCounters.canCross(r.rt, 'dev-haunt', 'mouth', 'spine'), false);
  r.advance(1000);
  assert.equal(RelicCounters.canCross(r.rt, 'dev-haunt', 'mouth', 'spine'), true);

  r.cmd('p1', 'use', { itemId: faraday, target: 'self' });
  assert.equal(World.trackNode(r.rt, 'dev-haunt', 'p1'), null);
  r.cmd('p1', 'use', { itemId: chrono, target: 'room' });
  assert.equal(r.rt.state.objective.deadlineAt, startDeadline + 10000);

  const saved = Checkpoints.pack({ runtime: r.rt, tokens: new Map([['a'.repeat(48), { actor: 'p1', epoch: 1 }], ['b'.repeat(48), { actor: 'p2', epoch: 1 }]]), opened: r.now });
  assert.doesNotThrow(() => Checkpoints.validate(saved));
  assert.equal(C.itemTypes.length, 210);
  assert.equal(C.instanceIds.length, 237);
});
