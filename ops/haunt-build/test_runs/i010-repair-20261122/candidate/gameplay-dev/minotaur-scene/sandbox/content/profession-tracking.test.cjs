'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const Tracking = require('./profession-tracking.cjs');
const C = require('./catalog.cjs');
const World = require('./world-runtime.cjs');
const { layouts } = require('../contract.cjs');

const sourcePath = path.resolve(__dirname, '../../../..', 'gameplay-dev/full-roster-20261121/Item Buff Table and Profession Passives.md');
function rig(room = layouts[0], tier = 2) {
  let time = 1000;
  const state = {
    id: 'hunt-1', generation: 4, scenarioId: 'H6-02.light-ritual', lifecycle: 'RUNNING',
    roomId: room.roomId, physicalRoomId: room.roomId, frameId: room.frameId, roomRevision: room.revision,
    events: [],
    players: { hunter: { id: 'hunter', connected: true, health: 100, classId: 'profession-39', professionTier: tier, nodeRole: 'hall', roomId: room.roomId } },
    anchorIds: C.roles.slice(),
    monsters: { minotaur: { id: 'minotaur', nodeRole: 'mouth', previousNode: 'spine', nextNode: 'spine', roomId: room.roomId } }
  };
  const rt = { state, room, now: () => time, event(type, actor, data = {}) { state.events.push({ at: time, type, actor, ...data }); } };
  return { rt, state, setTime(value) { time = value; }, advance(ms) { time += ms; } };
}
function depart(rt, from, to, previous = 'spine') {
  const m = rt.state.monsters.minotaur;
  m.nodeRole = from; m.previousNode = previous;
  const plan = Tracking.prepareDeparture(rt, m.id, to);
  assert.ok(plan);
  m.nodeRole = to; m.previousNode = from;
  return { plan, accepted: Tracking.commitDeparture(rt, plan) };
}
const clone = value => JSON.parse(JSON.stringify(value));

test('source rows and module data preserve exact Hunter clauses and row hashes', () => {
  const text = fs.readFileSync(sourcePath, 'utf8');
  const start = text.indexOf('## 39. Hunter');
  const next = text.indexOf('\n## 40.', start);
  const section = text.slice(start, next);
  assert.equal(crypto.createHash('sha256').update(section).digest('hex'), Tracking.data.professions[0].source.sha256);
  assert.deepEqual(Tracking.data.professions[0].tiers.map(x => x.rowSha256), [
    'bf846d1f177ad86c819665054c8bd19ee006d2172eeb7ac462c07e0b1eaf9b18',
    '22865b9efd86e6a66c350cb81c2e27dba9692ef9881a9c60bd346b940b6b8941',
    'ea2463dde5333bf3064c2953d8ad70220eda88069f4eed18b5fe6f8db253d422'
  ]);
  assert.equal(Tracking.data.professions[0].id, 'profession-39');
});

for (const room of layouts) {
  test(`accepted server departure creates private tier marks with exact expiry in ${room.roomId}`, () => {
    const { rt, state } = rig(structuredClone(room));
    World.setup(rt);
    assert.equal(Tracking.setup(rt), true);
    const beforeCross = Tracking.prepareDeparture(rt, 'minotaur', 'spine');
    assert.ok(beforeCross);
    const crossed = World.crossMonster(rt, 'minotaur', 'spine', 'spine', 'hall-fork');
    assert.equal(crossed.crossed, true);
    assert.equal(Tracking.commitDeparture(rt, beforeCross), false, 'core crossing already committed; outer duplicate plan is revoked');
    assert.deepEqual(Tracking.snapshot(rt, 'hunter').marks, [{
      monsterId: 'minotaur', nodeRole: 'mouth', cameFrom: 'spine', expiresAt: 21000, remainingMs: 20000
    }]);
    const saved = clone(state.professionTracking);
    assert.equal(Tracking.validateState(rt, saved), true);
    assert.deepEqual(state.professionTracking, saved, 'validation is read-only');
    rt.state.players.hunter.professionTier = 1;
    assert.deepEqual(Tracking.snapshot(rt, 'hunter').marks, [{
      monsterId: 'minotaur', nodeRole: 'mouth', expiresAt: 11000, remainingMs: 10000
    }]);
    assert.equal(JSON.stringify(Tracking.snapshot(rt, 'hunter')).includes('nextNode'), false);
    assert.equal(JSON.stringify(Tracking.snapshot(rt, 'hunter')).includes('roomId'), false);
  });
}

test('only a completed adjacent crossing commits; blocked, no-move, and malformed departures do not', () => {
  const { rt, state } = rig();
  World.setup(rt);
  const blocked = Tracking.prepareDeparture(rt, 'minotaur', 'spine');
  assert.ok(blocked);
  state.wardItemsI004.effects.push({ sourceId: 'D78', operation: 'threshold_monster_ward', anchorId: 'spine', roomId: rt.room.roomId });
  const cross = World.crossMonster(rt, 'minotaur', 'spine', 'spine', 'hall-fork');
  assert.equal(cross.crossed, false, 'active ward blocks the actual server crossing');
  assert.equal(Tracking.commitDeparture(rt, blocked), false, 'blocked movement cannot create a mark');
  assert.equal(state.professionTracking, undefined);
  assert.equal(Tracking.prepareDeparture(rt, 'minotaur', 'mouth'), null, 'same-node or invalid destination is rejected');
  assert.equal(Tracking.prepareDeparture(rt, 'missing-monster', 'spine'), null);
  state.anchorIds = ['mouth'];
  assert.equal(Tracking.prepareDeparture(rt, 'minotaur', 'spine'), null, 'destination must be an authoritative anchor');
});

test('plan authority is one-shot, bound to runtime/room/phase/identity, and tolerates advancing time', () => {
  const { rt, state, advance } = rig();
  let plan = Tracking.prepareDeparture(rt, 'minotaur', 'spine');
  advance(7);
  state.monsters.minotaur.nodeRole = 'spine'; state.monsters.minotaur.previousNode = 'mouth';
  assert.equal(Tracking.commitDeparture(rt, plan), true, 'ordinary clock progression is allowed');
  assert.equal(state.professionTracking.entries.minotaur.expiresAtT2, 21007, 'duration begins at accepted crossing time');
  assert.equal(Tracking.commitDeparture(rt, plan), false, 'replay rejected');

  plan = Tracking.prepareDeparture(rt, 'minotaur', 'mouth');
  assert.equal(Tracking.commitDeparture(rt, Object.freeze({ ...plan })), false, 'a copied/forged plan has no authority');
  const other = rig();
  other.state.monsters.minotaur.nodeRole = 'mouth'; other.state.monsters.minotaur.previousNode = 'spine';
  assert.equal(Tracking.commitDeparture(other.rt, plan), false, 'foreign runtime rejected');

  plan = Tracking.prepareDeparture(rt, 'minotaur', 'mouth');
  state.extensions = { campaign: { runId: 'hunt-1', phaseId: 'hunt-1:phase-2' } };
  assert.equal(Tracking.commitDeparture(rt, plan), false, 'phase change invalidates in-flight authority');
  assert.equal(state.professionTracking.entries.minotaur.departedNode, 'mouth', 'stale plan does not overwrite previous mark');

  state.extensions.campaign.phaseId = 'hunt-1:phase-3';
  plan = Tracking.prepareDeparture(rt, 'minotaur', 'mouth');
  rt.room = structuredClone(rt.room);
  assert.equal(Tracking.commitDeparture(rt, plan), false, 'room object replacement invalidates an in-flight crossing');

  plan = Tracking.prepareDeparture(rt, 'minotaur', 'mouth');
  state.generation++;
  assert.equal(Tracking.commitDeparture(rt, plan), false, 'generation change invalidates in-flight authority');
});

test('tier, lifecycle, participant, room and graph eligibility fail closed without state changes', () => {
  for (const change of [
    state => { state.players.hunter.professionTier = 3; },
    state => { state.players.hunter.classId = 'profession-5'; },
    state => { state.players.hunter.connected = false; },
    state => { state.players.hunter.health = 0; },
    state => { state.lifecycle = 'STOPPED'; },
    state => { state.physicalRoomId = 'another-room'; }
  ]) {
    const { rt, state } = rig();
    Tracking.setup(rt); change(state);
    const before = clone(state);
    assert.deepEqual(Tracking.snapshot(rt, 'hunter').marks, []);
    if (state.lifecycle !== 'RUNNING' || state.physicalRoomId !== rt.room.roomId) {
      assert.equal(Tracking.prepareDeparture(rt, 'minotaur', 'spine'), null);
    }
    assert.deepEqual(state, before);
  }
  const { rt } = rig();
  rt.room = { ...rt.room, graph: { ...rt.room.graph, edges: [...rt.room.graph.edges, ['hall', 'mouth']] } };
  assert.equal(Tracking.prepareDeparture(rt, 'minotaur', 'spine'), null, 'unapproved graph change rejected');
});

test('T1/T2 exact expiration boundary and monotonic clock validation', () => {
  const one = rig(layouts[0], 1);
  Tracking.setup(one.rt); depart(one.rt, 'mouth', 'spine');
  one.setTime(11000);
  assert.deepEqual(Tracking.snapshot(one.rt, 'hunter').marks, [], 'expires when now equals expiry');

  const two = rig(layouts[0], 2);
  Tracking.setup(two.rt); depart(two.rt, 'mouth', 'spine');
  two.setTime(21000);
  assert.deepEqual(Tracking.snapshot(two.rt, 'hunter').marks, []);
});

test('rollback never extends expiry; future-dated and overflowing records fail closed', () => {
  const rollback = rig(layouts[0], 2);
  Tracking.setup(rollback.rt); depart(rollback.rt, 'mouth', 'spine');
  rollback.setTime(7000);
  assert.equal(Tracking.snapshot(rollback.rt, 'hunter').marks[0].remainingMs, 14000);
  rollback.setTime(6000);
  assert.equal(Tracking.snapshot(rollback.rt, 'hunter').available, false, 'observed clock rollback disables marks');

  const future = rig(layouts[0], 2);
  Tracking.setup(future.rt); depart(future.rt, 'mouth', 'spine');
  const entry = future.state.professionTracking.entries.minotaur;
  entry.departedAt = 5000; entry.expiresAtT1 = 15000; entry.expiresAtT2 = 25000;
  future.setTime(2000);
  assert.equal(Tracking.validateState(future.rt), false, 'future timestamp cannot create extra lifetime');

  const overflow = rig(layouts[0], 2);
  overflow.setTime(Number.MAX_SAFE_INTEGER);
  assert.equal(Tracking.prepareDeparture(overflow.rt, 'minotaur', 'spine'), null, 'expiry arithmetic must remain safe');
});

test('checkpoint clone preserves absolute expiry and setup does not refresh; explicit reset clears marks', () => {
  const original = rig(layouts[0], 2);
  Tracking.setup(original.rt); depart(original.rt, 'mouth', 'spine');
  original.advance(5000);
  const savedState = clone(original.state);
  const restored = rig(structuredClone(layouts[0]), 2);
  restored.rt.state = savedState;
  restored.setTime(6000);
  assert.equal(Tracking.validateState(restored.rt), true);
  assert.equal(Tracking.setup(restored.rt), true);
  assert.equal(Tracking.snapshot(restored.rt, 'hunter').marks[0].expiresAt, 21000);
  assert.equal(Tracking.snapshot(restored.rt, 'hunter').marks[0].remainingMs, 15000);
  assert.equal(Tracking.reset(restored.rt), true);
  assert.deepEqual(Tracking.snapshot(restored.rt, 'hunter').marks, []);
  Tracking.setup(restored.rt);
  depart(restored.rt, 'mouth', 'spine');
  restored.rt.state.lifecycle = 'STOPPED';
  assert.equal(Tracking.reset(restored.rt), true, 'terminal cleanup can discard stored marks');
  assert.equal(restored.rt.state.professionTracking.entries.minotaur, undefined);
});

test('malformed and cross-phase checkpoint state is rejected without healing or mutation', () => {
  const { rt, state } = rig();
  Tracking.setup(rt); depart(rt, 'mouth', 'spine');
  const malformed = clone(state.professionTracking);
  malformed.entries.minotaur.expiresAtT1 += 1;
  const before = clone(state);
  assert.equal(Tracking.validateState(rt, malformed), false);
  assert.deepEqual(state, before);
  state.extensions = { campaign: { runId: 'hunt-1', phaseId: 'hunt-1:later' } };
  assert.equal(Tracking.validateState(rt), false);
  assert.equal(Tracking.snapshot(rt, 'hunter').available, false);
});

for (const [tier, reason] of [[3, 'TIER3_GAIT_PRODUCER_PENDING']]) {
  test(`tier ${tier} remains explicitly gated on the authoritative gait producer`, () => {
    const { rt } = rig(layouts[0], tier);
    assert.deepEqual(Tracking.snapshot(rt, 'hunter'), { available: false, sourceId: 'profession-39', tier, marks: [], reason });
  });
}

test('duplicate prepared plans cannot refresh one accepted crossing, but a later crossing can', () => {
  const {rt,state,setTime}=rig(); World.setup(rt);
  const first=Tracking.prepareDeparture(rt,'minotaur','spine'), duplicate=Tracking.prepareDeparture(rt,'minotaur','spine');
  // Isolate the module capability: the core consumer is covered by the runtime tests.
  rt.state.monsters.minotaur.previousNode='mouth'; rt.state.monsters.minotaur.nodeRole='spine';
  assert.equal(Tracking.commitDeparture(rt,first),true); setTime(10000);
  assert.equal(Tracking.commitDeparture(rt,duplicate),false);
  assert.equal(state.professionTracking.entries.minotaur.expiresAtT2,21000);
  const next=Tracking.prepareDeparture(rt,'minotaur','mouth');
  rt.state.monsters.minotaur.previousNode='spine'; rt.state.monsters.minotaur.nodeRole='mouth';
  assert.equal(Tracking.commitDeparture(rt,next),true);
  assert.equal(state.professionTracking.entries.minotaur.expiresAtT2,30000);
});

test('reset revokes outstanding crossing capabilities in the same phase', () => {
  const {rt}=rig(); World.setup(rt); const old=Tracking.prepareDeparture(rt,'minotaur','spine');
  assert.equal(Tracking.reset(rt),true);
  // Isolate the module capability: the core consumer is covered by the runtime tests.
  rt.state.monsters.minotaur.previousNode='mouth'; rt.state.monsters.minotaur.nodeRole='spine';
  assert.equal(Tracking.commitDeparture(rt,old),false); assert.deepEqual(Tracking.snapshot(rt,'hunter').marks,[]);
  const fresh=Tracking.prepareDeparture(rt,'minotaur','mouth');
  rt.state.monsters.minotaur.previousNode='spine'; rt.state.monsters.minotaur.nodeRole='mouth';
  assert.equal(Tracking.commitDeparture(rt,fresh),true);
});

test('stored marks are bound to both session and scenario even with identical campaign identity', () => {
  for (const key of ['id','scenarioId']) {
    const {rt,state}=rig(); state.extensions={campaign:{runId:'campaign',phaseId:'phase'}};
    Tracking.setup(rt); assert.equal(depart(rt,'mouth','spine').accepted,true);
    const saved=clone(state.professionTracking); state[key]+='-other';
    assert.equal(Tracking.validateState(rt,saved),false); assert.equal(Tracking.snapshot(rt,'hunter').available,false);
    state[key]=state[key].slice(0,-6); assert.equal(Tracking.validateState(rt,saved),true);
  }
});

test('commit rejects unsafe expiry arithmetic without altering an existing mark', () => {
  const {rt,state,setTime}=rig(); assert.equal(depart(rt,'mouth','spine').accepted,true);
  const saved=clone(state.professionTracking); setTime(Number.MAX_SAFE_INTEGER-20000);
  const plan=Tracking.prepareDeparture(rt,'minotaur','mouth'); assert.ok(plan);
  state.monsters.minotaur.nodeRole='mouth'; state.monsters.minotaur.previousNode='spine';
  setTime(Number.MAX_SAFE_INTEGER-1); assert.equal(Tracking.commitDeparture(rt,plan),false);
  assert.deepEqual(state.professionTracking,saved);
});

test('detached validation does not advance operational clock, whether valid or invalid', () => {
  for (const invalid of [false,true]) {
    const {rt,state,setTime}=rig(); Tracking.setup(rt); depart(rt,'mouth','spine');
    const detached=clone(state.professionTracking); if(invalid) detached.entries.minotaur.expiresAtT1++;
    const before=clone(state); setTime(12000); assert.equal(Tracking.validateState(rt,detached),!invalid);
    assert.deepEqual(state,before); setTime(11000); assert.equal(Tracking.snapshot(rt,'hunter').available,true);
  }
});
