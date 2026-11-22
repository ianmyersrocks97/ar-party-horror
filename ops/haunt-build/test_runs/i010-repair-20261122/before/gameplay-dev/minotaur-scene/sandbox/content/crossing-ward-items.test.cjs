'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { layouts } = require('../contract.cjs');
const C = require('./catalog.cjs');
const Wards = require('./crossing-ward-items.cjs');

const root = path.resolve(__dirname, '../../../..');
const sourceFile = 'sim/part2/hidden_files/gap-lane-14-buff-table-additions-20261110.md';
const sourceHash = '57b6e81f25e720a9e7d17fe9c9fca53da9d2324a989ae861e4236188fec7184b';
const rowHashes = { D203: ['62', '5e29ec82c9e9a8ee80699573cf9e1cad639fee617c8963236e3efae059b23d28'], D259: ['187', '3d4233ebe3b5a666918eda045bb62ef06e64ac244e0a0213f7c030f4ea396b47'] };

function rig(room = layouts[0]) {
  let time = 1000;
  const state = {
    id: 'i010-run', scenarioId: 'H6-02.light-ritual', generation: 1,
    lifecycle: 'RUNNING', roomId: room.roomId, frameId: room.frameId, roomRevision: room.revision,
    extensions: { campaign: { runId: 'i010-haunt', phaseId: 'i010-phase-1' } },
    anchorIds: C.roles.slice(),
    players: { a: { id: 'a', connected: true, health: 100, sanity: 100, nodeRole: 'hall', inventory: ['candle'] } },
    items: { candle: { id: 'candle', typeId: 'D203', owner: 'a', uses: 2, spent: false, readyAt: 0 } },
    monsters: { ghost: { id: 'ghost', species: 'ghost', nodeRole: 'hall-fork' }, demon: { id: 'demon', species: 'demon', nodeRole: 'hall-fork' }, spirit: { id: 'spirit', species: 'spirit', nodeRole: 'hall-fork' }, minotaur: { id: 'minotaur', species: 'minotaur', nodeRole: 'hall-fork' }, zombie: { id: 'zombie', species: 'zombie', nodeRole: 'hall-fork' } },
    events: []
  };
  const rt = { state, room, now: () => time, event(type, actor, data = {}) { state.events.push({ type, actor, at: time, ...data }); } };
  assert.equal(Wards.setup(rt), true);
  return { rt, state, now: () => time, setTime: value => { time = value; }, advance: value => { time += value; } };
}
function addItem(state, itemId, typeId, actorId = 'a') {
  const definition = Wards.definition(typeId);
  state.players[actorId].inventory.push(itemId);
  state.items[itemId] = { id: itemId, typeId, owner: actorId, uses: definition.uses, spent: false, readyAt: 0 };
}

test('D203/D259 source rows, exact values, status, and UTF-8 hashes are preserved', () => {
  const bytes = fs.readFileSync(path.join(root, sourceFile));
  assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'), sourceHash);
  for (const [id, [line, hash]] of Object.entries(rowHashes)) {
    const row = Wards.definition(id);
    assert.equal(row.source.line, Number(line));
    const sourceText = bytes.toString('utf8').split(/\r?\n/)[Number(line) - 1];
    assert.equal(crypto.createHash('sha256').update(sourceText).digest('hex'), hash);
    assert.equal(row.source.rowSha256, hash);
    assert.equal(row.status, 'DRAFT');
  }
  assert.deepEqual([Wards.definition('D203').uses, Wards.definition('D203').sanityCost, Wards.definition('D203').cooldownMs, Wards.definition('D203').durationMs], [2, 10, 30000, 30000]);
  assert.deepEqual([Wards.definition('D259').uses, Wards.definition('D259').sanityCost, Wards.definition('D259').cooldownMs, Wards.definition('D259').durationMs], [2, 0, 20000, 30000]);
});

test('D203 is a paid ghost-only light ward in both approved room layouts, inclusive at expiry', () => {
  for (const room of layouts) {
    const { rt, state, setTime } = rig(room);
    const result = Wards.use(rt, { actorId: 'a', itemId: 'candle', target: 'anchor:hall' });
    assert.equal(result.sourceId, 'D203');
    assert.equal(state.players.a.sanity, 90);
    assert.equal(state.items.candle.uses, 1);
    assert.equal(state.items.candle.readyAt, 31000);
    assert.equal(Wards.lightAt(rt, 'hall'), true);
    assert.deepEqual(Wards.snapshot(rt).litAnchors, ['hall']);
    const before = JSON.stringify(state.monsters);
    assert.equal(Wards.canCross(rt, { monsterId: 'ghost', fromAnchorId: 'hall-fork', toAnchorId: 'hall' }), false);
    for (const id of ['demon', 'spirit', 'minotaur', 'zombie']) assert.equal(Wards.canCross(rt, { monsterId: id, fromAnchorId: 'hall-fork', toAnchorId: 'hall' }), true, id);
    assert.equal(Wards.canCross(rt, { monsterId: 'ghost', fromAnchorId: 'corner-a', toAnchorId: 'corner-b' }), true, 'unrelated crossing passes');
    assert.equal(JSON.stringify(state.monsters), before, 'pure crossing query does not move monsters');
    setTime(30999);
    assert.equal(Wards.canCross(rt, { monsterId: 'ghost', fromAnchorId: 'hall', toAnchorId: 'hall-fork' }), false, 'either endpoint is protected');
    assert.equal(Wards.lightAt(rt, 'hall'), true);
    setTime(31000);
    assert.equal(Wards.canCross(rt, { monsterId: 'ghost', fromAnchorId: 'hall-fork', toAnchorId: 'hall' }), true);
    assert.equal(Wards.lightAt(rt, 'hall'), false);
    assert.equal(Wards.tick(rt), 1);
  }
});

test('D259 is a zero-cost, door-only all-monster seal in both layouts', () => {
  for (const room of layouts) {
    const { rt, state, setTime } = rig(room);
    addItem(state, 'tape', 'D259');
    state.players.a.nodeRole = 'tribute-door';
    const result = Wards.use(rt, { actorId: 'a', itemId: 'tape', target: 'anchor:tribute-door' });
    assert.equal(result.sourceId, 'D259');
    assert.equal(state.players.a.sanity, 100);
    assert.equal(state.items.tape.uses, 1);
    assert.equal(state.items.tape.readyAt, 21000);
    assert.equal(Wards.lightAt(rt, 'tribute-door'), false);
    for (const id of ['ghost', 'demon', 'spirit', 'minotaur', 'zombie']) {
      assert.equal(Wards.canCross(rt, { monsterId: id, fromAnchorId: 'hall-fork', toAnchorId: 'tribute-door' }), false, id);
    }
    assert.equal(Wards.canCross(rt, { monsterId: 'ghost', fromAnchorId: 'tribute-door', toAnchorId: 'hall-fork' }), false, 'documented either-endpoint mapping');
    assert.equal(Wards.canCross(rt, { monsterId: 'ghost', fromAnchorId: 'hall', toAnchorId: 'hall-fork' }), true, 'other anchors are not sealed');
    setTime(31000);
    assert.equal(Wards.canCross(rt, { monsterId: 'ghost', fromAnchorId: 'hall-fork', toAnchorId: 'tribute-door' }), true);
  }
});

test('invalid target, actor, ownership, stock, cost, and cooldown reject before charge', () => {
  const { rt, state, setTime } = rig();
  const before = () => ({ sanity: state.players.a.sanity, uses: state.items.candle.uses, readyAt: state.items.candle.readyAt, placements: JSON.stringify(state.crossingWardItemsI010.placements) });
  for (const badTarget of ['anchor:tribute-door', 'anchor:hall-fork', 'room']) {
    const old = before();
    assert.throws(() => Wards.use(rt, { actorId: 'a', itemId: 'candle', target: badTarget }));
    assert.deepEqual(before(), old);
  }
  const old = before();
  state.players.a.sanity = 9;
  assert.throws(() => Wards.use(rt, { actorId: 'a', itemId: 'candle', target: 'anchor:hall' }), /insufficient/i);
  state.players.a.sanity = 100;
  state.players.a.connected = false;
  assert.throws(() => Wards.use(rt, { actorId: 'a', itemId: 'candle', target: 'anchor:hall' }), /connected/i);
  state.players.a.connected = true;
  addItem(state, 'tape', 'D259');
  const tapeBefore = { sanity: state.players.a.sanity, uses: state.items.tape.uses, events: state.events.length };
  assert.throws(() => Wards.use(rt, { actorId: 'a', itemId: 'tape', target: 'anchor:hall' }), /door/i);
  assert.deepEqual({ sanity: state.players.a.sanity, uses: state.items.tape.uses, events: state.events.length }, tapeBefore);
  Wards.use(rt, { actorId: 'a', itemId: 'candle', target: 'anchor:hall' });
  setTime(10000);
  assert.throws(() => Wards.use(rt, { actorId: 'a', itemId: 'candle', target: 'anchor:hall' }), /cooling/i);
  assert.equal(state.items.candle.uses, 1);
});

test('opaque plans allow ordinary clock advance but reject forgery, state mutation, replay, and reset', () => {
  const a = rig(), plan = Wards.prepare(a.rt, { actorId: 'a', itemId: 'candle', target: 'anchor:hall' });
  a.advance(7);
  assert.equal(Wards.commit(a.rt, plan).sourceId, 'D203', 'separate now reads may advance');
  assert.throws(() => Wards.commit(a.rt, plan), /invalid|reused/i);

  const b = rig(), real = Wards.prepare(b.rt, { actorId: 'a', itemId: 'candle', target: 'anchor:hall' });
  assert.throws(() => Wards.commit(b.rt, Object.freeze({ ...real })), /invalid/i);
  assert.equal(b.state.players.a.sanity, 100);
  assert.equal(Wards.commit(b.rt, real).sourceId, 'D203');

  const c = rig(), stale = Wards.prepare(c.rt, { actorId: 'a', itemId: 'candle', target: 'anchor:hall' });
  c.state.players.a.nodeRole = 'corner-a';
  assert.throws(() => Wards.commit(c.rt, stale), /anchor|stale/i);
  assert.equal(c.state.players.a.sanity, 100);

  const d = rig(), resetPlan = Wards.prepare(d.rt, { actorId: 'a', itemId: 'candle', target: 'anchor:hall' });
  Wards.reset(d.rt);
  assert.throws(() => Wards.commit(d.rt, resetPlan), /stale|invalid/i);
  assert.equal(d.state.players.a.sanity, 100);

  const e = rig(), callbackPlan = Wards.prepare(e.rt, { actorId: 'a', itemId: 'candle', target: 'anchor:hall' });
  const originalNow = e.rt.now;
  e.rt.now = () => { e.state.players.a.sanity = 80; return originalNow(); };
  assert.throws(() => Wards.commit(e.rt, callbackPlan), /stale|state|sanity/i);
  assert.equal(e.state.items.candle.uses, 2, 'tampering clock callback cannot charge stock');
});

test('deployed ward survives item transfer and checkpoint validation is pure and strict', () => {
  const { rt, state, now } = rig();
  Wards.use(rt, { actorId: 'a', itemId: 'candle', target: 'anchor:hall' });
  state.items.candle.owner = 'other';
  assert.equal(Wards.canCross(rt, { monsterId: 'ghost', fromAnchorId: 'hall-fork', toAnchorId: 'hall' }), false);
  const clone = JSON.parse(JSON.stringify(state.crossingWardItemsI010));
  assert.equal(Wards.validateState(rt, clone), true);
  assert.equal(state.crossingWardItemsI010.placements[0].expiresAt, now() + 30000);
  const missing = rig();
  delete missing.state.crossingWardItemsI010;
  assert.equal(Wards.validateState(missing.rt), true, 'absent checkpoint is valid without setup');
  assert.equal(Object.hasOwn(missing.state, 'crossingWardItemsI010'), false, 'validation does not initialize state');
  const future = JSON.parse(JSON.stringify(clone));
  future.placements[0].placedAt = now() + 1;
  future.placements[0].expiresAt = future.placements[0].placedAt + 30000;
  assert.equal(Wards.validateState(rt, future), false);
  const wrongDoor = JSON.parse(JSON.stringify(clone));
  wrongDoor.placements[0].sourceId = 'D259';
  wrongDoor.placements[0].doorOnly = true;
  wrongDoor.placements[0].emitsAnchorLight = false;
  wrongDoor.placements[0].speciesFilter = 'all';
  assert.equal(Wards.validateState(rt, wrongDoor), false);
});

test('STOP and backward clock do not expose active wards or permit placements', () => {
  const { rt, state, setTime } = rig();
  Wards.use(rt, { actorId: 'a', itemId: 'candle', target: 'anchor:hall' });
  state.lifecycle = 'STOPPED';
  assert.equal(Wards.lightAt(rt, 'hall'), false);
  assert.equal(Wards.canCross(rt, { monsterId: 'ghost', fromAnchorId: 'hall-fork', toAnchorId: 'hall' }), false);
  assert.throws(() => Wards.use(rt, { actorId: 'a', itemId: 'candle', target: 'anchor:hall' }));
  state.lifecycle = 'RUNNING';
  setTime(500);
  assert.equal(Wards.tick(rt), 0);
  assert.throws(() => Wards.prepare(rt, { actorId: 'a', itemId: 'candle', target: 'anchor:hall' }), /clock|valid|running/i);

  const live = rig();
  Wards.use(live.rt, { actorId: 'a', itemId: 'candle', target: 'anchor:hall' });
  live.setTime(500);
  assert.equal(Wards.validateState(live.rt), false, 'pure restore validation rejects backwards time');
  assert.equal(Wards.lightAt(live.rt, 'hall'), false, 'backwards time cannot reactivate deployed light');
  assert.equal(Wards.canCross(live.rt, { monsterId: 'ghost', fromAnchorId: 'hall-fork', toAnchorId: 'hall' }), false, 'unknown clock order fails closed for crossing');
});
