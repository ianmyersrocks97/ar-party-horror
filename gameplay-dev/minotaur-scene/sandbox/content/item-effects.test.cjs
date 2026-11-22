'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('./item-effects.cjs');
function rig() {
  let time = 100;
  const events = [];
  const players = {
    a: { id: 'a', connected: true, nodeRole: 'hall', health: 100, sanity: 60, effects: {}, classId: 'profession-1' },
    b: { id: 'b', connected: true, nodeRole: 'corner-a', health: 80, sanity: 90, effects: {}, classId: 'profession-1' },
    c: { id: 'c', connected: true, nodeRole: 'hall', health: 0, sanity: 30, effects: {}, classId: 'profession-1' },
    d: { id: 'd', connected: false, nodeRole: 'hall', health: 100, sanity: 20, effects: {}, classId: 'profession-1' }
  };
  const types = Object.fromEntries(E.DATA.items.map(x => [x.id, x]));
  const items = {};
  for (const [n, row] of E.DATA.items.entries()) items[`i${n}`] = { id: `i${n}`, typeId: row.id, owner: 'a', uses: row.uses, spent: false, readyAt: 0 };
  const rt = { state: { id: 'phase-1', generation: 1, lifecycle: 'RUNNING', players, items, events }, now: () => time, event: (type, actor, data) => events.push({ type, actor, ...data }) };
  return { rt, types, setTime: n => time = n };
}
function prep(rt, types, sourceId, target, itemId) { return E.prepareItemEffect(rt, { actorId: 'a', itemId: itemId || Object.values(rt.state.items).find(x => x.typeId === sourceId).id, target, definition: types[sourceId] }); }
function use(rt, types, sourceId, target, itemId) {
  const id = itemId || Object.values(rt.state.items).find(x => x.typeId === sourceId).id;
  const row = types[sourceId], plan = prep(rt, types, sourceId, target, id);
  const player = rt.state.players.a, item = rt.state.items[id];
  player.sanity -= row.sanityCost;
  const result = E.applyItemEffect(rt, plan);
  item.uses--;
  item.readyAt = rt.now() + row.cooldownMs;
  item.spent = item.uses === 0;
  return result;
}
test('D100 restores the whole connected room group and caps every recipient at 100', () => {
  const { rt, types } = rig();
  use(rt, types, 'D100', 'room-group');
  assert.equal(rt.state.players.a.sanity, 70);
  assert.equal(rt.state.players.b.sanity, 100);
  assert.equal(rt.state.players.c.sanity, 50, 'connected downed players still count as players in the room');
  assert.equal(rt.state.players.d.sanity, 20, 'disconnected roster entries are not in the room');
  assert.equal(rt.state.items.i0.uses, 1);
  assert.equal(rt.state.players.a.sanity, 70, 'Sanity cost is charged before the +20 effect');
});
test('D169 sets every session player to its exact mean, including disconnected and downed players', () => {
  const { rt, types } = rig();
  use(rt, types, 'D169', 'party');
  assert.deepEqual(['a', 'b', 'c', 'd'].map(id => rt.state.players[id].sanity), [47.5, 47.5, 47.5, 47.5]);
  rt.state.players.a.sanity = 62;
  rt.state.players.b.sanity = 90;
  rt.state.players.c.sanity = 30;
  rt.state.players.d.sanity = 20;
  rt.state.items.i1.readyAt = 0;
  const plan = prep(rt, types, 'D169', 'party');
  E.applyItemEffect(rt, plan);
  assert.deepEqual(['a', 'b', 'c', 'd'].map(id => rt.state.players[id].sanity), [48, 48, 48, 48]);
});
test('item use validation rejects insufficient Sanity, cooldown, exhausted stock, or wrong owner before effects', () => {
  const { rt, types, setTime } = rig(), id = 'i4';
  rt.state.players.a.sanity = 9;
  assert.throws(() => prep(rt, types, 'D221', 'self', 'i7'), /Insufficient Sanity/);
  assert.equal(rt.state.players.a.health, 100);
  rt.state.players.a.sanity = 100;
  rt.state.items.i7.readyAt = 200;
  assert.throws(() => prep(rt, types, 'D221', 'self', 'i7'), /cooling down/);
  setTime(200);
  rt.state.items.i7.owner = 'b';
  assert.throws(() => prep(rt, types, 'D221', 'self', 'i7'), /Item not owned/);
  rt.state.items.i7.owner = 'a';
  rt.state.items.i7.uses = 0;
  assert.throws(() => prep(rt, types, 'D221', 'self', 'i7'), /exhausted/);
});
test('D218 applies its negative Health and positive Sanity effect with caps; generic use commits cost separately', () => {
  const { rt, types } = rig();
  rt.state.players.a.health = 8;
  rt.state.players.a.sanity = 90;
  const before = rt.state.items.i6.uses;
  const plan = prep(rt, types, 'D218', 'self', 'i6');
  E.applyItemEffect(rt, plan);
  assert.equal(rt.state.players.a.health, 0);
  assert.equal(rt.state.players.a.sanity, 100);
  assert.equal(rt.state.items.i6.uses, before, 'effect callback does not own generic stock commits');
});
test('D228 requires a connected living teammate at the same node and heals the actual target', () => {
  const { rt, types } = rig();
  rt.state.players.b.nodeRole = 'hall';
  use(rt, types, 'D228', 'player:b');
  assert.equal(rt.state.players.b.health, 100);
  assert.equal(rt.state.players.b.sanity, 100);
  const id = 'i8';
  rt.state.players.b.nodeRole = 'corner-a';
  rt.state.items[id].readyAt = 0;
  const uses = rt.state.items[id].uses;
  assert.throws(() => prep(rt, types, 'D228', 'player:b', id), /different connected living teammate at your node/);
  assert.equal(rt.state.items[id].uses, uses);
});
test('D231 shield and Hoodie damage layers expire exactly and the shield is consumed once', () => {
  const { rt, types, setTime } = rig();
  use(rt, types, 'D233', 'self');
  use(rt, types, 'D231', 'self');
  assert.deepEqual(E.modifyIncomingSanityDamage(rt, 'a', 21), { amount: 0, shieldConsumed: true });
  assert.deepEqual(E.modifyIncomingSanityDamage(rt, 'a', 21), { amount: 10, shieldConsumed: false });
  setTime(30100);
  assert.deepEqual(E.modifyIncomingSanityDamage(rt, 'a', 21), { amount: 21, shieldConsumed: false });
});
test('D239 blocks movement, raises incoming damage, resolves +30 Sanity at 10s, and resets cleanly', () => {
  const { rt, types, setTime } = rig();
  rt.state.players.a.sanity = 80;
  use(rt, types, 'D239', 'self');
  assert.equal(E.isItemMovementBlocked(rt, 'a'), true);
  assert.equal(E.modifyIncomingHealthDamage(rt, 'a', 20), 30);
  setTime(10099);
  assert.deepEqual(E.tickItemEffects(rt), []);
  assert.equal(rt.state.players.a.sanity, 80);
  setTime(10100);
  assert.deepEqual(E.tickItemEffects(rt), ['a']);
  assert.equal(rt.state.players.a.sanity, 100);
  assert.equal(E.isItemMovementBlocked(rt, 'a'), false);
  assert.equal(E.modifyIncomingHealthDamage(rt, 'a', 20), 20);
  E.clearItemEffects(rt);
  assert.equal(rt.state.players.a.effects.floorNap, undefined);
});
test('temporary modifiers clear without deleting unrelated player state', () => {
  const { rt } = rig();
  Object.assign(rt.state.players.a.effects, { floorNap: {}, lanternUntil: 999, hoodieMultiplier: 0.5, custom: 'keep' });
  E.clearItemEffects(rt);
  assert.deepEqual(rt.state.players.a.effects, { custom: 'keep' });
});

test('source-backed scalar and Spotter entries mutate recipient stats or protection state', () => {
  const P = require('./professions.cjs');
  { const {rt,types}=rig(); use(rt,types,'D172','anchor-group'); assert.equal(rt.state.players.a.sanity,70); assert.equal(rt.state.players.c.sanity,50, 'connected downed participant at anchor is included'); assert.equal(rt.state.players.b.sanity,90); assert.equal(rt.state.players.d.sanity,20); }
  { const {rt,types}=rig(); rt.state.players.b.nodeRole='hall'; use(rt,types,'D183','player:b'); assert.equal(rt.state.players.b.sanity,100); }
  { const {rt,types}=rig(); rt.state.players.a.health=50; use(rt,types,'D198','self'); assert.equal(rt.state.players.a.health,80); }
  { const {rt,types}=rig(); rt.state.players.b.nodeRole='hall'; use(rt,types,'D199','player:b'); const saved=P.healthDamage(rt,rt.state.players.b,100); assert.equal(saved.spotter,true); assert.equal(rt.state.players.b.health,10); assert.equal(rt.state.players.b.effects.spotterPhase,undefined); }
  { const {rt,types}=rig(); rt.state.players.a.health=50; use(rt,types,'D221','self'); assert.equal(rt.state.players.a.health,80); }
  { const {rt,types}=rig(); rt.state.players.b.nodeRole='hall'; rt.state.players.b.health=60; rt.state.players.b.sanity=60; use(rt,types,'D255','player:b'); assert.equal(rt.state.players.b.health,80); assert.equal(rt.state.players.b.sanity,70); }
  { const {rt,types}=rig(); rt.state.players.a.sanity=50; use(rt,types,'D258','self'); assert.equal(rt.state.players.a.sanity,60); assert.ok(rt.state.players.a.effects.sanityShieldUntil>rt.now()); }
});

test('plans reject forgery, mutation, replay, stale recipients, STOP and wrong instance before effects', () => {
  const { rt, types } = rig(); rt.state.players.b.nodeRole = 'hall';
  assert.throws(() => prep(rt, types, 'D228', 'player:b', 'i7'), /type does not match/);
  const plan = prep(rt, types, 'D228', 'player:b');
  assert.throws(() => { plan.recipients[0] = 'c'; }, TypeError);
  assert.throws(() => E.applyItemEffect(rt, { ...plan, recipients: ['c'] }), /Invalid item effect plan/);
  rt.state.players.b.nodeRole = 'corner-a';
  assert.throws(() => E.applyItemEffect(rt, plan), /Stale/);
  assert.equal(rt.state.players.b.health, 80);
  rt.state.players.b.nodeRole = 'hall';
  const once = prep(rt, types, 'D228', 'player:b'); E.applyItemEffect(rt, once);
  assert.throws(() => E.applyItemEffect(rt, once), /Invalid/);
  const stopped = prep(rt, types, 'D228', 'player:b'); rt.state.lifecycle = 'STOPPED';
  assert.throws(() => E.applyItemEffect(rt, stopped), /Stale/);
  assert.throws(() => prep(rt, types, 'D228', 'player:b'), /not running/);
});

test('plans are runtime bound, expire with time and another committed plan', () => {
  const a = rig(), b = rig();
  let plan = prep(a.rt, a.types, 'D172', 'anchor-group');
  assert.throws(() => E.applyItemEffect(b.rt, plan), /Invalid/);
  a.setTime(1101); assert.throws(() => E.applyItemEffect(a.rt, plan), /Stale/);
  plan = prep(a.rt, a.types, 'D172', 'anchor-group');
  const other = prep(a.rt, a.types, 'D172', 'anchor-group');
  E.applyItemEffect(a.rt, other); assert.throws(() => E.applyItemEffect(a.rt, plan), /Stale/);
});

test('plans allow a synchronous clock tick but expire at the next async turn', async () => {
  const { rt, types, setTime } = rig();
  const immediate = prep(rt, types, 'D172', 'anchor-group'); setTime(101);
  E.applyItemEffect(rt, immediate);
  const delayed = prep(rt, types, 'D172', 'anchor-group'); await Promise.resolve();
  assert.throws(() => E.applyItemEffect(rt, delayed), /Invalid/);
});

test('Floor Nap adds no damage to a zero hit and gives no timeout recovery to a downed actor', () => {
  const { rt, types, setTime } = rig(); rt.state.players.a.sanity = 30;
  use(rt, types, 'D239', 'self');
  assert.equal(E.modifyIncomingHealthDamage(rt, 'a', 0), 0);
  assert.equal(E.modifyIncomingHealthDamage(rt, 'a', 1), 11);
  rt.state.players.a.health = 0; setTime(10100);
  assert.deepEqual(E.tickItemEffects(rt), []);
  assert.equal(rt.state.players.a.health, 0); assert.equal(rt.state.players.a.sanity, 30);
  assert.equal(rt.state.players.a.effects.floorNap, undefined);
});
