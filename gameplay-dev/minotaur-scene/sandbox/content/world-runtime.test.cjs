'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('./catalog.cjs');
const W = require('./world-effects.cjs');
const A = require('./world-runtime.cjs');
const P = require('./profession-actions.cjs');
const { ContentRuntime } = require('./runtime.cjs');
const S = require('./storage.cjs');
const { layouts } = require('../contract.cjs');

function rig(room = layouts[0]) {
  let now = 1000, sequence = 0;
  const rt = new ContentRuntime({ room, layout: S.fixture(room), now: () => now, id: () => `world-runtime-${++sequence}` });
  A.setup(rt);
  rt.join('a'); rt.join('b'); rt.start('a', 'H6-02.light-ritual');
  return { rt, advance: ms => { now += ms; } };
}
function addItem(rt, typeId, id = `dev-${typeId}`) {
  const row = W.ITEMS.get(typeId);
  assert.ok(row, `canonical ${typeId} definition exists`);
  rt.state.items[id] = { id, typeId, owner: 'a', uses: row.uses, spent: false, readyAt: 0 };
  rt.state.players.a.inventory.push(id);
  return id;
}
function professionAction(rt, actorId, professionId, tier, action, targetId) {
  const actor = rt.state.players[actorId]; actor.classId = professionId; actor.professionTier = tier;
  return P.activateProfessionAction({
    state: rt.state, nowMs: rt.now(), graph: rt.room.graph,
    emit: event => rt.event(event.type, event.actorId, event)
  }, { actorId, professionId, tier, action, ...(targetId ? { targetId } : {}) });
}

test('advancing clock uses one transaction instant for D216, cooldown and timed effects; retries charge once', () => {
  const { rt } = rig(); let clock = 10000; rt.now = () => clock++;
  const alarm = addItem(rt, 'D216');
  const before = rt.state.players.a.sanity;
  assert.throws(() => A.use(rt, 'a', alarm, 'anchor:corner-a'), /Stand at the selected anchor/);
  assert.equal(rt.state.players.a.sanity, before); assert.equal(rt.state.items[alarm].uses, 2);
  const cmd = { actor:'a', commandId:'clock-alarm', generation:rt.state.generation, type:'use', payload:{itemId:alarm,target:'anchor:hall'} };
  rt.command(cmd); rt.command(cmd);
  const alarmEvent = rt.state.events.find(e => e.type === 'world-item-used' && e.itemId === alarm);
  assert.equal(rt.state.worldEffects.alarms.filter(x => x.sourceId === 'D216').length, 1);
  assert.equal(rt.state.items[alarm].uses, 1);
  assert.equal(rt.state.items[alarm].readyAt, alarmEvent.at + W.ITEMS.get('D216').cooldownMs);
  const light = addItem(rt, 'D250'); A.use(rt, 'a', light, 'self');
  const used = rt.state.events.find(e => e.type === 'world-item-used' && e.itemId === light);
  const effects = rt.state.worldEffects.statuses.filter(e => e.sourceId === 'D250');
  assert.equal(effects.length, 2);
  for (const effect of effects) assert.equal(effect.expiresAt, used.at + W.ITEMS.get('D250').durationMs);
  assert.equal(rt.state.items[light].readyAt, used.at + W.ITEMS.get('D250').cooldownMs);
  assert.equal(rt.now(), clock - 1, 'global clock remains unchanged');
});

test('world opaque plans continue to reject forgery, stale time and reuse', () => {
  const { rt, advance } = rig(), itemId = addItem(rt, 'D216'), definition = W.ITEMS.get('D216');
  const prepare = () => W.prepareWorldItemEffect(rt, { actorId:'a', itemId, target:'anchor:hall', definition });
  const first = prepare(); assert.throws(() => W.applyWorldItemEffect(rt, { ...first }), /forged/);
  advance(1); rt.state.players.a.sanity -= definition.sanityCost;
  assert.throws(() => W.applyWorldItemEffect(rt, first), /changed/);
  rt.state.players.a.sanity += definition.sanityCost;
  const second = prepare(); rt.state.players.a.sanity -= definition.sanityCost; W.applyWorldItemEffect(rt, second);
  assert.throws(() => W.applyWorldItemEffect(rt, second), /reused/);
});

for (const room of layouts) test(`world adapter wires runtime state and effects in ${room.roomId}`, () => {
  const { rt } = rig(room);
  assert.deepEqual(rt.state.anchorIds, C.roles);
  assert.deepEqual(Object.keys(rt.state.monsters), [A.DEV_MONSTER_ID]);
  assert.equal(rt.state.monsters[A.DEV_MONSTER_ID].nextNode, 'spine');
  assert.equal(rt.state.worldEffectsDev.enabled, true);
  assert.equal(rt.state.roomId, room.roomId);

  const revealItem = addItem(rt, 'D204');
  const sanityBeforeReveal = rt.state.players.a.sanity;
  assert.throws(() => A.use(rt, 'a', revealItem, 'monster:not-present'), /no source-defined next node/);
  assert.equal(rt.state.players.a.sanity, sanityBeforeReveal);
  assert.equal(rt.state.items[revealItem].uses, 2);
  assert.equal(A.use(rt, 'a', revealItem, `monster:${A.DEV_MONSTER_ID}`), true);
  assert.equal(rt.state.players.a.sanity, sanityBeforeReveal - 10);
  assert.equal(rt.state.items[revealItem].uses, 1);
  assert.equal(A.snapshot(rt, 'a').revealed[0].nodeRole, 'spine');

  const quiet = addItem(rt, 'D244');
  assert.equal(A.use(rt, 'a', quiet, 'self'), true);
  const from = rt.state.players.a.nodeRole;
  const to = room.graph.edges.find(edge => edge.includes(from)).find(node => node !== from);
  A.beforeMove(rt, 'a', from, to);
  rt.move('a', to);
  const movement = A.afterMove(rt, 'a', from, to);
  assert.deepEqual(movement, { moved: true, noise: false, noiseReason: null, radiusMultiplier: 1, knownNode: from });
  assert.equal(A.snapshot(rt, 'a').knownNode, from);

  const fear = A.stimulus(rt, 'a', 'apply-status', { type: 'fear', durationMs: 5000 });
  assert.equal(fear.effect.sourceId, 'DEV-STIMULUS');
  assert.equal(rt.state.events.at(-1).simulated, true);
  const lights = addItem(rt, 'D250');
  rt.state.items[lights].readyAt = 0;
  assert.equal(A.use(rt, 'a', lights, 'self'), true);
  const view = A.snapshot(rt, rt.state.players.a);
  assert.equal(view.light, true);
  assert.equal(view.targetable, true);
  assert.equal(view.knownNode, from);
  assert.equal(A.modifySanityDamage(rt, 'a', 21, 'other'), 10.5);

  A.stimulus(rt, 'a', 'darkness-on');
  assert.equal(A.snapshot(rt, 'a').darkness, true);
  assert.equal(A.stimulus(rt, 'a', 'darkness-off').darkness, false);
  assert.doesNotThrow(() => JSON.stringify(rt.state));
});

test('DEV command schema is explicit, typed, and validates subjects before mutation', () => {
  const { rt } = rig();
  assert.deepEqual(A.DEV_COMMANDS, ['movement-mode','wear-item','unwear-item','darkness-on','darkness-off','apply-status','monster-fixture','monster-target','monster-cross','fake-cue','capture','scare']);
  assert.deepEqual(A.DEV_MOVEMENT_MODES, ['standing','calm-walking','running']);
  assert.deepEqual(A.DEV_MONSTER_KIND, ['swarm-weakling','normal','boss']);
  assert.deepEqual(A.DEV_MONSTER_SPECIES, ['minotaur','ghost','demon','spirit']);
  assert.throws(() => A.validateCommand('movement-mode', { mode: 'running', extra: true }), /unknown field/);
  assert.equal(A.stimulus(rt, 'a', 'movement-mode', { mode: 'calm-walking' }).mode, 'calm-walking');
  assert.throws(() => A.stimulus(rt, 'a', 'movement-mode', { mode: 'teleporting' }), /Unknown movement mode/);
  assert.throws(() => A.stimulus(rt, 'a', 'apply-status', { type: 'fear', subjectType: 'player', subjectId: 'missing' }), /Unknown DEV status subject/);
  assert.throws(() => A.stimulus(rt, 'a', 'apply-status', { type: 'fear', subjectType: 'monster', subjectId: A.DEV_MONSTER_ID }), /not valid for that subject/);
  assert.throws(() => A.stimulus(rt, 'a', 'apply-status', { type: 'fear', durationMs: 600001 }), /duration/);
  const external = A.stimulus(rt, 'a', 'apply-status', { type: 'hallucination', durationMs: 1000 });
  assert.equal(external.effect.sourceId, 'DEV-STIMULUS');
  assert.deepEqual(A.snapshot(rt, 'a').devStatuses.map(row => row.type), ['hallucination']);
  assert.equal(A.tick(rt), 0);
  assert.equal(A.snapshot(rt, 'a').devStatuses.length, 1);
  const guard = addItem(rt, 'D246');
  assert.equal(A.use(rt, 'a', guard, 'self'), true);
  const priorSequence = rt.state.worldEffectsDev.stimulusSequence;
  assert.deepEqual(A.stimulus(rt, 'a', 'apply-status', { type: 'panic' }), { action: 'apply-status', applied: false, reason: 'protected' });
  assert.equal(rt.state.worldEffectsDev.stimulusSequence, priorSequence);
  assert.throws(() => A.stimulus(rt, 'a', 'monster-fixture', { kind: 'minotaur', species: 'minotaur', nodeRole: 'mouth', previousNode: 'spine', nextNode: 'spine' }), /Invalid DEV monster fixture/);
});

test('D67 wear, monster targeting and crossing events consume only their typed hooks', () => {
  const { rt, advance } = rig();
  const kippah = addItem(rt, 'D67');
  assert.equal(A.stimulus(rt, 'a', 'wear-item', { itemId: kippah }).worn, true);
  assert.equal(A.modifySanityDamage(rt, 'a', 21, 'dread'), 10.5);
  assert.equal(rt.state.items[kippah].uses, 0);
  assert.equal(rt.state.items[kippah].spent, true);
  assert.equal(A.stimulus(rt, 'a', 'unwear-item', { itemId: kippah }).worn, false);
  assert.throws(() => A.use(rt, 'a', kippah, 'passive'), /must be worn/);

  const unnoticed = addItem(rt, 'D211');
  assert.equal(A.use(rt, 'a', unnoticed, 'self'), true);
  assert.equal(A.stimulus(rt, 'b', 'monster-target', { targetId: 'a' }).allowed, false);
  advance(30000); A.tick(rt);
  assert.equal(A.stimulus(rt, 'b', 'monster-target', { targetId: 'a' }).allowed, true);

  const oneWard = addItem(rt, 'D238');
  const healthBeforeBadAnchor = rt.state.players.a.sanity;
  assert.throws(() => A.use(rt, 'a', oneWard, 'anchor:hall-fork'), /Stand at the selected anchor/);
  assert.equal(rt.state.players.a.sanity, healthBeforeBadAnchor);
  assert.equal(rt.state.items[oneWard].uses, 2);
  rt.move('a', 'hall-fork'); rt.move('a', 'tribute-door');
  assert.throws(() => A.use(rt, 'a', oneWard, 'anchor:hall-fork'), /Stand at the selected anchor/);
  assert.equal(A.use(rt, 'a', oneWard, 'anchor:tribute-door'), true);
  A.stimulus(rt, 'b', 'monster-fixture', { nodeRole: 'hall-fork', previousNode: 'spine', nextNode: 'tribute-door' });
  const first = A.stimulus(rt, 'b', 'monster-cross', { anchorId: 'tribute-door', nodeRole: 'tribute-door' });
  assert.equal(first.crossed, false);
  const second = A.stimulus(rt, 'b', 'monster-cross', { anchorId: 'tribute-door', nodeRole: 'tribute-door' });
  assert.equal(second.crossed, true);
  assert.equal(rt.state.monsters[A.DEV_MONSTER_ID].previousNode, 'hall-fork');
  assert.equal(rt.state.monsters[A.DEV_MONSTER_ID].nodeRole, 'tribute-door');

  const tripwire = addItem(rt, 'D216');
  assert.equal(A.use(rt, 'a', tripwire, 'anchor:tribute-door'), true);
  A.stimulus(rt, 'b', 'monster-fixture', { nodeRole: 'hall-fork', previousNode: 'spine', nextNode: 'tribute-door' });
  const alarm = A.stimulus(rt, 'b', 'monster-cross', { anchorId: 'tribute-door', nodeRole: 'tribute-door' });
  assert.equal(alarm.crossed, true);
  assert.deepEqual(alarm.alarms, ['D216']);
  assert.equal(A.snapshot(rt, 'a').revealed[0].kind, 'alarm-node');
});

test('anchor items validate the actor position and door wards before charging', () => {
  const { rt } = rig();
  const broom = addItem(rt, 'D206'), alarm = addItem(rt, 'D216'), ward = addItem(rt, 'D249');
  const before = rt.state.players.a.sanity;
  assert.throws(() => A.use(rt, 'a', broom, 'anchor:corner-a'), /Stand at the selected anchor/);
  assert.throws(() => A.use(rt, 'a', alarm, 'anchor:corner-a'), /Stand at the selected anchor/);
  assert.throws(() => A.use(rt, 'a', ward, 'anchor:hall'), /Door wards must be placed at the tribute-door/);
  rt.move('a', 'hall-fork');
  assert.throws(() => A.use(rt, 'a', ward, 'anchor:hall-fork'), /Door wards must be placed at the tribute-door/);
  assert.equal(rt.state.players.a.sanity, before);
  assert.deepEqual([broom,alarm,ward].map(id=>rt.state.items[id].uses),[2,2,2]);
  rt.move('a', 'tribute-door');
  assert.equal(A.use(rt, 'a', broom, 'anchor:tribute-door'), true);
  assert.equal(A.use(rt, 'a', alarm, 'anchor:tribute-door'), true);
  assert.equal(A.use(rt, 'a', ward, 'anchor:tribute-door'), true);
});

test('profession vanish, room silence, and monster distraction are honored through expiry', () => {
  const { rt, advance } = rig();
  professionAction(rt, 'a', 'profession-3', 3, 'vanish');
  const from = rt.state.players.a.nodeRole, to = 'hall-fork';
  assert.equal(A.trackNode(rt, A.DEV_MONSTER_ID, 'a'), null);
  assert.equal(rt.state.worldEffects.lastKnownNodes.a, undefined);
  A.beforeMove(rt, 'a', from, to); rt.move('a', to);
  const vanishedMove = A.afterMove(rt, 'a', from, to);
  assert.deepEqual(vanishedMove, { moved: true, noise: true, noiseReason: null, radiusMultiplier: 0.5, knownNode: null });
  assert.equal(rt.state.worldEffects.lastKnownNodes.a, undefined);
  const noise = rt.state.events.slice().reverse().find(event => event.type === 'movement-noise' && event.actor === 'a');
  assert.equal(noise.radiusMultiplier, 0.5);
  assert.equal(A.canTarget(rt, A.DEV_MONSTER_ID, 'a'), false);

  professionAction(rt, 'b', 'profession-25', 1, 'silence');
  const bFrom = rt.state.players.b.nodeRole; A.beforeMove(rt, 'b', bFrom, 'hall-fork'); rt.move('b', 'hall-fork');
  assert.equal(A.afterMove(rt, 'b', bFrom, 'hall-fork').noiseReason, 'room-silenced');
  advance(10000);
  A.beforeMove(rt, 'b', 'hall-fork', 'tribute-door'); rt.move('b', 'tribute-door');
  assert.equal(A.afterMove(rt, 'b', 'hall-fork', 'tribute-door').noise, true);

  professionAction(rt, 'b', 'profession-9', 3, 'distract', A.DEV_MONSTER_ID);
  assert.equal(A.trackNode(rt, A.DEV_MONSTER_ID, 'a'), 'tribute-door');
  assert.deepEqual(A.stimulus(rt, 'b', 'monster-target', { targetId: 'a' }).reason, 'distracted');
  const blocked = A.crossMonster(rt, A.DEV_MONSTER_ID, 'spine', 'spine', 'mouth');
  assert.deepEqual(blocked, { crossed: false, reason: 'distracted', monsterId: A.DEV_MONSTER_ID, anchorId: 'spine', nextNode: 'tribute-door' });
  advance(29999);
  assert.equal(A.canTarget(rt, A.DEV_MONSTER_ID, 'a'), false);
  advance(1);
  assert.equal(A.canTarget(rt, A.DEV_MONSTER_ID, 'a'), true);
  assert.equal(A.trackNode(rt, A.DEV_MONSTER_ID, 'a'), 'hall-fork');
  assert.equal(A.crossMonster(rt, A.DEV_MONSTER_ID, 'spine', 'spine', 'mouth').crossed, true);
});

test('temporary clear resets active world fixtures but preserves per-haunt item use progress', () => {
  const { rt } = rig();
  const rosary = addItem(rt, 'D04');
  assert.equal(A.use(rt, 'a', rosary, 'self'), true);
  assert.equal(rt.state.items[rosary].worldEffectState.decades, 1);
  const uses = rt.state.items[rosary].uses;
  A.stimulus(rt, 'a', 'darkness-on');
  A.stimulus(rt, 'a', 'apply-status', { type: 'bleed', durationMs: 10000 });
  A.temporaryClear(rt);
  assert.equal(rt.state.items[rosary].uses, uses);
  assert.equal(rt.state.items[rosary].worldEffectState.decades, 1);
  assert.equal(rt.state.worldEffects.statuses.length, 0);
  assert.equal(rt.state.worldEffectsDev.darkness, false);
  assert.equal(rt.state.worldEffectsDev.externalStatuses.length, 0);
  assert.doesNotThrow(() => JSON.stringify(rt.state));
});

test('world restoration shares profession healing bonuses and leaves Barista trigger to runtime once', () => {
  assert.deepEqual(W.ITEMS.get('D246').tags, ['food']);
  const chef = rig().rt;
  chef.state.players.a.classId = 'profession-21'; chef.state.players.a.professionTier = 1; chef.state.players.a.health = 50;
  const food = addItem(chef, 'D246');
  chef.use('a', food, 'self');
  assert.equal(chef.state.players.a.health, 90);

  const nurse = rig().rt;
  nurse.state.players.a.classId = 'profession-47'; nurse.state.players.a.professionTier = 1; nurse.state.players.a.sanity = 40;
  const rosary = addItem(nurse, 'D04');
  nurse.use('a', rosary, 'self');
  assert.equal(nurse.state.players.a.sanity, 60);

  const barista = rig().rt;
  barista.state.players.a.classId = 'profession-13'; barista.state.players.a.professionTier = 3;
  barista.state.players.a.health = 50; barista.state.players.a.sanity = 50;
  const snack = addItem(barista, 'D246');
  barista.use('a', snack, 'self');
  assert.equal(barista.state.players.a.health, 80);
  assert.equal(barista.state.players.a.sanity, 60);
  assert.equal(barista.state.professionActions.effects.filter(effect=>effect.kind==='channel-duration'&&effect.actorId==='a').length, 1);
});

test('all world mutations reject terminal lifecycle and monster fixtures reject unknown nodes', () => {
  const { rt } = rig();
  const itemId = addItem(rt, 'D204');
  assert.throws(() => A.stimulus(rt, 'a', 'monster-fixture', { nodeRole: 'hall', previousNode: 'unknown', nextNode: 'mouth' }), /Invalid DEV monster fixture/);
  rt.state.lifecycle = 'COMPLETE';
  assert.throws(() => A.use(rt, 'a', itemId, `monster:${A.DEV_MONSTER_ID}`), /Scenario is not running/);
  assert.throws(() => A.beforeMove(rt, 'a', 'hall', 'mouth'), /Scenario is not running/);
  assert.throws(() => A.stimulus(rt, 'a', 'darkness-on'), /Scenario is not running/);
});

test('crossMonster short-circuits on wardItemsI004 without consuming a one-entry D238 world ward', () => {
  const { rt } = rig();
  rt.state.monsters[A.DEV_MONSTER_ID].nodeRole = 'mouth';
  rt.state.wardItemsI004 = {
    effects: [{ operation: 'anchor_monster_ward', anchorId: 'spine', roomId: rt.state.roomId, expiresAt: rt.now() + 30000 }],
    hauntId: rt.state.scenarioId,
    d05Used: [],
  };
  rt.state.worldEffects.wards.push({ sourceId: 'D238', anchorId: 'spine', entriesRemaining: 1, expiresAt: rt.now() + 30000 });
  const result = A.crossMonster(rt, A.DEV_MONSTER_ID, 'spine', 'spine');
  assert.equal(result.crossed, false);
  assert.equal(result.reason, 'warded');
  assert.equal(rt.state.worldEffects.wards.length, 1);
  assert.equal(rt.state.events.some(e => e.type === 'monster-ward-blocked'), false);
});
