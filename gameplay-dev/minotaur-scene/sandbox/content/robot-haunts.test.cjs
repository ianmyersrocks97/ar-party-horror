'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { ContentRuntime } = require('./runtime.cjs');
const Storage = require('./storage.cjs');
const { layouts } = require('../contract.cjs');
const R = require('./robot-haunts.cjs');
const Defs = require('./robot-haunt-definitions.json');
const SOURCE = path.resolve(__dirname, '../../../../sim/part2/hidden_files/gap-lane-02-boss-fights-fleshed-20261110.md');

function makeRt(roomIndex = 0, ids = ['a', 'b']) {
  let now = 1000, n = 0;
  const room = layouts[roomIndex], layout = Storage.fixture(room);
  const rt = new ContentRuntime({ room, layout, now: () => now, id: () => `runtime-${++n}` });
  for (const id of ids) rt.join(id);
  rt.state.scenarioId = 'finale:H10-01';
  rt.state.lifecycle = 'RUNNING';
  return { rt, room, setNow: x => { now = x; }, now: () => now };
}
function beginHold(rt, id, role, seq, nodeRole) {
  const p = rt.state.players[id]; p.nodeRole = nodeRole;
  const h = { actor: id, role, nodeRole, holdId: `hold-${id}-${seq}`, seq, startedAt: rt.now(), lastAt: rt.now(), elapsed: 0 };
  rt.state.objective.holds[id] = h;
  return h;
}
function eventKeys(rt) {
  return rt.state.events.filter(e => ['brick-hit', 'item-creature-hit'].includes(e.type)).map(e => `${e.type}:${e.actor}:${e.at}:${e.damage ?? ''}`);
}
function hit(rt, actor, damage) {
  rt.applyCreatureDamage(actor, `dev-${actor}`, { id: 'D209', attackKind: 'ranged', damage }, 'boss');
}
function start(rt, id, roomIndex, options = {}) {
  rt.state.scenarioId = id;
  return R.start(rt, id, { fixtureId: roomIndex ? 'robot-dev-room-b-v1' : 'robot-dev-room-a-v1', ...options });
}

test('definitions are source-hashed and preserve source blockers', () => {
  const hash = crypto.createHash('sha256').update(fs.readFileSync(SOURCE)).digest('hex').toUpperCase();
  assert.equal(hash, Defs.sourceRefs[0].sha256);
  assert.equal(Defs.scenarios.length, 3);
  assert.equal(Defs.scenarios.find(x => x.sourceHauntId === 'H10-02').parameters.callSequence.value, null);
  assert.equal(Defs.scenarios.find(x => x.sourceHauntId === 'H10-03').parameters.coreHoldAcrossFalls.value, null);
  assert.equal(Defs.devFixtures.length, 2);
  for (const f of Defs.devFixtures) {
    const room = layouts.find(x => x.roomId === f.roomId);
    assert.ok(room);
    for (const [role, position] of Object.entries(f.anchors)) assert.deepEqual(room.anchors.find(x => x.id === role)?.position, position);
  }
});

test('H10-01 requires real suppression, then all living participants hold defuse for five seconds in each named layout', () => {
  for (const roomIndex of [0, 1]) {
    const { rt, setNow, now } = makeRt(roomIndex);
    assert.equal(R.owns('finale:H10-01'), true);
    start(rt, 'finale:H10-01', roomIndex);
    hit(rt, 'a', 30); hit(rt, 'b', 20);
    assert.throws(() => R.reportStun(rt, []), /actual runtime event IDs/);
    assert.equal(R.reportStun(rt, eventKeys(rt)).status, 'READY_TO_DEFUSE');
    beginHold(rt, 'a', 'defuse', 1, 'spine'); beginHold(rt, 'b', 'defuse', 1, 'spine');
    const end = now() + 5000;
    for (let t = now() + 1000; t <= end; t += 1000) {
      setNow(t);
      for (const h of Object.values(rt.state.objective.holds)) h.lastAt = t;
      R.tick(rt, t);
    }
    assert.equal(rt.state.lifecycle, 'COMPLETE');
    assert.equal(rt.state.extensions.robotHaunts.status, 'COMPLETE');
    assert.equal(rt.state.extensions.robotHaunts.finishReceipt.sourceHash, Defs.sourceRefs[0].sha256);
  }
});

test('H10-01 pauses on disconnect and cancellation, then excludes a dead participant as a survivor', () => {
  const { rt, setNow, now } = makeRt(); start(rt, 'finale:H10-01', 0);
  hit(rt, 'a', 30); hit(rt, 'b', 20); R.reportStun(rt, eventKeys(rt));
  beginHold(rt, 'a', 'defuse', 1, 'spine'); beginHold(rt, 'b', 'defuse', 1, 'spine');
  setNow(now() + 1000); for (const h of Object.values(rt.state.objective.holds)) h.lastAt = now(); R.tick(rt, now());
  assert.equal(rt.state.extensions.robotHaunts.defuseMs, 1000);
  rt.disconnect('b');
  setNow(now() + 1000); rt.state.objective.holds.a.lastAt = now(); R.tick(rt, now());
  assert.equal(rt.state.extensions.robotHaunts.defuseMs, 1000);
  rt.join('b');
  setNow(now() + 1000); rt.state.objective.holds.a.lastAt = now(); R.tick(rt, now());
  assert.equal(rt.state.extensions.robotHaunts.status, 'READY_TO_DEFUSE');
  assert.equal(rt.state.extensions.robotHaunts.defuseMs, 1000);
  beginHold(rt, 'b', 'defuse', 2, 'spine');
  setNow(now() + 1000); for (const h of Object.values(rt.state.objective.holds)) h.lastAt = now(); R.tick(rt, now());
  assert.equal(rt.state.extensions.robotHaunts.defuseMs, 2000);
  rt.move('a', 'hall-fork');
  setNow(now() + 1000); rt.state.objective.holds.b.lastAt = now(); R.tick(rt, now());
  assert.equal(rt.state.extensions.robotHaunts.defuseMs, 2000);
  rt.state.players.b.health = 0; rt.cancel('b');
  rt.move('a', 'spine');
  beginHold(rt, 'a', 'defuse', 2, 'spine');
  const end = now() + 5000;
  for (let t = now() + 1000; t <= end; t += 1000) {
    if (rt.state.lifecycle === 'COMPLETE') break;
    setNow(t); if (rt.state.objective.holds.a) rt.state.objective.holds.a.lastAt = t; R.tick(rt, t);
  }
  assert.equal(rt.state.lifecycle, 'COMPLETE');
});

test('expired hold identity cannot advance the simultaneous defuse', () => {
  const { rt, setNow, now } = makeRt(); start(rt, 'finale:H10-01', 0);
  hit(rt, 'a', 30); hit(rt, 'b', 20); R.reportStun(rt, eventKeys(rt));
  beginHold(rt, 'a', 'defuse', 1, 'spine'); beginHold(rt, 'b', 'defuse', 1, 'spine');
  setNow(now() + 1500); R.tick(rt, now());
  assert.equal(rt.state.extensions.robotHaunts.defuseMs, 0);
  assert.equal(rt.state.lifecycle, 'RUNNING');
});

test('late-created holds do not inherit idle time; progress begins at the latest actual hold start', () => {
  const { rt, setNow } = makeRt(); start(rt, 'finale:H10-01', 0);
  hit(rt, 'a', 30); hit(rt, 'b', 20); R.reportStun(rt, eventKeys(rt));
  setNow(6000);
  beginHold(rt, 'a', 'defuse', 1, 'spine'); beginHold(rt, 'b', 'defuse', 1, 'spine');
  R.tick(rt, 6000);
  assert.equal(rt.state.extensions.robotHaunts.defuseMs, 0);
  setNow(7000); for (const h of Object.values(rt.state.objective.holds)) h.lastAt = 7000; R.tick(rt, 7000);
  assert.equal(rt.state.extensions.robotHaunts.defuseMs, 1000);
});

test('damage dealt before the H10 phase cannot satisfy the phase stun gate', () => {
  const { rt, setNow } = makeRt();
  hit(rt, 'a', 30); hit(rt, 'b', 20);
  setNow(1001); start(rt, 'finale:H10-01', 0);
  assert.throws(() => R.reportStun(rt, eventKeys(rt)), /50 damage in five seconds/);
  assert.equal(rt.state.extensions.robotHaunts.status, 'AWAIT_STUN');
  assert.equal(rt.state.lifecycle, 'RUNNING');
});

test('same-millisecond pre-start hits stay excluded even when the 500-event log rotates', () => {
  const { rt, setNow } = makeRt();
  for (let i = 0; i < 500; i++) rt.event('filler', 'a');
  hit(rt, 'a', 30); hit(rt, 'b', 20); start(rt, 'finale:H10-01', 0);
  assert.throws(() => R.reportStun(rt, eventKeys(rt)), /50 damage/);
  setNow(3000); hit(rt, 'a', 10);
  assert.throws(() => R.reportStun(rt, eventKeys(rt)), /50 damage/);
  setNow(8001); hit(rt, 'a', 30); hit(rt, 'b', 20);
  const fresh = eventKeys(rt).filter(k => k.includes(':8001:'));
  assert.equal(R.reportStun(rt, fresh).status, 'READY_TO_DEFUSE');
});

test('a disconnected living party member blocks solo declaration and blocks party defuse until reconnect', () => {
  const r = makeRt(); r.rt.disconnect('b');
  assert.throws(() => start(r.rt, 'finale:H10-01', 0, { soloDeclared: true }), /exactly one living/);
  start(r.rt, 'finale:H10-01', 0); assert.deepEqual(r.rt.state.extensions.robotHaunts.participants, ['a', 'b']);
  hit(r.rt, 'a', 50); R.reportStun(r.rt, eventKeys(r.rt));
  r.rt.state.players.a.nodeRole = 'spine'; r.rt.begin('a', 'defuse', { holdId:'a1', seq:1 });
  for (let t = 1500; t <= 6500; t += 500) { r.setNow(t); r.rt.renew('a', { holdId:'a1', seq:1 }); R.tick(r.rt, t); }
  assert.equal(r.rt.state.extensions.robotHaunts.defuseMs, 0); assert.equal(r.rt.state.lifecycle, 'RUNNING');
  r.rt.join('b'); r.rt.state.players.b.nodeRole = 'spine'; r.rt.begin('b', 'defuse', { holdId:'b1', seq:1 });
  for (let t = 7000; t <= 11500; t += 500) { r.setNow(t); for (const [id, holdId] of [['a','a1'],['b','b1']]) r.rt.renew(id, { holdId, seq:1 }); R.tick(r.rt, t); }
  assert.equal(r.rt.state.lifecycle, 'COMPLETE');
});

test('defuse holds renewed before the fall gain zero credit until fellAt, then exactly five seconds', () => {
  const r = makeRt(); start(r.rt, 'finale:H10-01', 0);
  for (const id of ['a','b']) { r.rt.state.players[id].nodeRole = 'spine'; r.rt.begin(id, 'defuse', { holdId:`early-${id}`, seq:1 }); }
  const step = t => { r.setNow(t); for (const id of ['a','b']) r.rt.renew(id, { holdId:`early-${id}`, seq:1 }); R.tick(r.rt, t); };
  for (let t = 1500; t <= 5500; t += 500) step(t);
  r.setNow(6000); for (const id of ['a','b']) r.rt.renew(id, { holdId:`early-${id}`, seq:1 });
  hit(r.rt, 'a', 30); hit(r.rt, 'b', 20); R.reportStun(r.rt, eventKeys(r.rt)); R.tick(r.rt, 6000);
  assert.equal(r.rt.state.extensions.robotHaunts.defuseMs, 0);
  for (let t = 6500; t <= 10500; t += 500) step(t);
  r.setNow(10999); for (const id of ['a','b']) r.rt.renew(id, { holdId:`early-${id}`, seq:1 }); R.tick(r.rt, 10999);
  assert.equal(r.rt.state.extensions.robotHaunts.defuseMs, 4999); assert.equal(r.rt.state.lifecycle, 'RUNNING');
  step(11000); assert.equal(r.rt.state.lifecycle, 'COMPLETE');
});

test('H10-03 requires distinct stunners, core remover and watcher on start and replacement', () => {
  const r = makeRt(0, ['a','b','c','d']); start(r.rt, 'finale:H10-03', 0, { impossibleSoloDeclared:true });
  hit(r.rt, 'a', 30); hit(r.rt, 'b', 20); R.reportStun(r.rt, eventKeys(r.rt));
  beginHold(r.rt, 'a', 'core-word', 1, 'mouth'); beginHold(r.rt, 'c', 'watcher', 1, 'spine');
  assert.throws(() => R.action(r.rt, 'a', 'remove-core-word', { coreWordId:'robot-core-word-fixture-a' }), /distinct from both stunners/);
  delete r.rt.state.objective.holds.a; delete r.rt.state.objective.holds.c;
  beginHold(r.rt, 'c', 'core-word', 2, 'mouth'); beginHold(r.rt, 'a', 'watcher', 2, 'spine');
  assert.throws(() => R.action(r.rt, 'c', 'remove-core-word', { coreWordId:'robot-core-word-fixture-a' }), /distinct from stunners/);
  delete r.rt.state.objective.holds.a; beginHold(r.rt, 'd', 'watcher', 1, 'spine');
  R.action(r.rt, 'c', 'remove-core-word', { coreWordId:'robot-core-word-fixture-a' });
  delete r.rt.state.objective.holds.c; beginHold(r.rt, 'a', 'core-word', 3, 'mouth');
  r.setNow(1500); R.tick(r.rt, 1500);
  assert.equal(r.rt.state.extensions.robotHaunts.status, 'CORE_PENDING');
  assert.throws(() => R.action(r.rt, 'a', 'remove-core-word', { coreWordId:'robot-core-word-fixture-a' }), /distinct from both stunners/);
});

test('solo declaration and H10-03 four-player guard are checked before module mutation', () => {
  const solo = makeRt(0, ['solo']);
  assert.throws(() => start(solo.rt, 'finale:H10-01', 0), /Solo mode must be declared/);
  assert.equal(solo.rt.state.extensions?.robotHaunts, undefined);
  start(solo.rt, 'finale:H10-01', 0, { soloDeclared: true });
  assert.equal(solo.rt.state.extensions.robotHaunts.mode, 'SOLO_DECLARED');
  const three = makeRt(0, ['a', 'b', 'c']);
  assert.throws(() => start(three.rt, 'finale:H10-03', 0), /needs 4 connected/);
  assert.equal(three.rt.state.extensions?.robotHaunts, undefined);
  const four = makeRt(0, ['a', 'b', 'c', 'd']);
  assert.throws(() => start(four.rt, 'finale:H10-03', 0), /explicit impossible-solo declaration/);
  assert.equal(four.rt.state.extensions?.robotHaunts, undefined);
  start(four.rt, 'finale:H10-03', 0, { impossibleSoloDeclared: true });
  assert.equal(four.rt.state.extensions.robotHaunts.status, 'AWAIT_STUN');
});

test('H10-03 authenticates pooled hits from two actors but blocks the 3s core hold at the real 2s suppression boundary', () => {
  const { rt, setNow, now } = makeRt(1, ['a', 'b', 'core', 'watch']);
  start(rt, 'finale:H10-03', 1, { impossibleSoloDeclared: true });
  hit(rt, 'a', 30); hit(rt, 'b', 20);
  assert.equal(R.reportStun(rt, eventKeys(rt)).status, 'CORE_PENDING');
  beginHold(rt, 'core', 'core-word', 1, 'mouth'); beginHold(rt, 'watch', 'watcher', 1, 'spine');
  assert.throws(() => R.action(rt, 'core', 'remove-core-word', { coreWordId: 'wrong' }), /fixture core-word/);
  assert.equal(R.action(rt, 'core', 'remove-core-word', { coreWordId: 'robot-core-word-fixture-b' }).status, 'CORE_HOLD');
  setNow(now() + 2000); R.tick(rt, now());
  assert.equal(rt.state.extensions.robotHaunts.status, 'CORE_PENDING_BLOCKED');
  assert.equal(rt.state.extensions.robotHaunts.coreRemoved, false);
  assert.notEqual(rt.state.lifecycle, 'COMPLETE');
  assert.match(rt.state.extensions.robotHaunts.blockers.at(-1), /2-second runtime suppression ended/);
});

test('H10-03 replacement watcher cannot continue a continuous core hold', () => {
  const { rt, setNow } = makeRt(0, ['a', 'b', 'core', 'watch']);
  start(rt, 'finale:H10-03', 0, { impossibleSoloDeclared: true });
  hit(rt, 'a', 30); hit(rt, 'b', 20); R.reportStun(rt, eventKeys(rt));
  beginHold(rt, 'core', 'core-word', 1, 'mouth'); beginHold(rt, 'watch', 'watcher', 1, 'spine');
  R.action(rt, 'core', 'remove-core-word', { coreWordId: 'robot-core-word-fixture-a' });
  delete rt.state.objective.holds.watch;
  beginHold(rt, 'a', 'watcher', 1, 'spine');
  setNow(1500); R.tick(rt, 1500);
  assert.equal(rt.state.extensions.robotHaunts.status, 'CORE_PENDING');
  assert.equal(rt.state.extensions.robotHaunts.coreHold, null);
  assert.equal(rt.state.lifecycle, 'RUNNING');
});

test('H10-02 consumes typed runtime call/vent/proof events but remains blocked without source parameters', () => {
  const { rt } = makeRt(0, ['a', 'b', 'c']);
  start(rt, 'finale:H10-02', 0);
  assert.equal(rt.state.extensions.robotHaunts.status, 'BLOCKED_SOURCE_PARAMETERS');
  assert.equal(rt.state.lifecycle, 'RUNNING');
  assert.throws(() => R.action(rt, 'a', 'report-evidence', { eventId: 'invented' }), /No authenticated runtime/);
  const addEvent = (actor, role, type, fields) => {
    rt.state.players[actor].nodeRole = role;
    rt.state.events.push({ at: rt.now(), actor, nodeRole: role, type, simulated: true, ...fields });
  };
  addEvent('a', 'spine', 'android-final-call', { eventId: 'call-1', ordinal: 3, callId: 'typed-call-evidence', mimicCopyConfirmed: true, shutdownWindowId: 'window-1' });
  assert.equal(R.action(rt, 'a', 'report-evidence', { eventId: 'call-1' }).recorded, 'call');
  addEvent('b', 'corner-a', 'robot-vent-power-cut', { eventId: 'vent-wrong-window', powerCut: true, androidArrived: true, shutdownWindowId: 'window-2' });
  assert.throws(() => R.action(rt, 'b', 'report-evidence', { eventId: 'vent-wrong-window' }), /share one shutdown window/);
  addEvent('b', 'corner-a', 'robot-vent-power-cut', { eventId: 'vent-1', powerCut: true, androidArrived: true, shutdownWindowId: 'window-1' });
  assert.equal(R.action(rt, 'b', 'report-evidence', { eventId: 'vent-1' }).recorded, 'vent');
  addEvent('c', 'hall-fork', 'robot-proof-core-pull', { eventId: 'proof-1', captureType: 'PHOTO', volumeDown: true, proofCaptured: true, corePulled: true, androidDown: true, shutdownWindowId: 'window-1' });
  assert.equal(R.action(rt, 'c', 'report-evidence', { eventId: 'proof-1' }).recorded, 'proof');
  assert.deepEqual(rt.state.extensions.robotHaunts.evidence.map(x => x.kind), ['call', 'vent', 'proof']);
  assert.equal(rt.state.extensions.robotHaunts.status, 'BLOCKED_SOURCE_PARAMETERS');
  assert.equal(rt.state.extensions.robotHaunts.finishReceipt, undefined);
  assert.equal(rt.state.lifecycle, 'RUNNING');
});

test('stale confirmations, stop, reset, serialization and replay never create a public win', () => {
  const { rt } = makeRt(); start(rt, 'finale:H10-01', 0);
  const hold = beginHold(rt, 'a', 'defuse', 1, 'spine');
  assert.equal(R.confirm(rt, 'a', { holdId: hold.holdId, seq: 0 }), false);
  const loaded = R.loadState(JSON.stringify(rt.state.extensions.robotHaunts));
  assert.equal(loaded.id, 'finale:H10-01');
  assert.throws(() => R.replay(rt, [{ type: 'win', at: rt.now() }]), /Unsupported replay record/);
  assert.equal(R.stop(rt, 'a'), true);
  assert.equal(rt.state.extensions.robotHaunts.status, 'STOPPED');
  assert.equal(rt.state.lifecycle, 'RUNNING');
  assert.equal(R.reset(rt), true);
  assert.equal(rt.state.extensions.robotHaunts, undefined);
});

test('terminal runtime lifecycle makes robot tick and mutation adapters inert', () => {
  const { rt } = makeRt(); start(rt, 'finale:H10-01', 0);
  rt.state.lifecycle = 'STOPPED';
  const before = JSON.stringify(rt.state);
  R.tick(rt, rt.now() + 5000);
  assert.equal(R.confirm(rt, 'a', { holdId: 'x', seq: 1 }), false);
  assert.throws(() => R.action(rt, 'a', 'report-stun', { sourceEventIds: [] }), /only while the runtime is RUNNING/);
  assert.throws(() => R.reportStun(rt, []), /only while the runtime is RUNNING/);
  assert.equal(R.stop(rt, 'a'), false);
  assert.equal(R.reset(rt), false);
  assert.equal(JSON.stringify(rt.state), before);
});

test('same source events and clock produce an identical serialized H10-01 receipt', () => {
  function trace() {
    const { rt, setNow, now } = makeRt(1); start(rt, 'finale:H10-01', 1, { seed: 42 });
    hit(rt, 'a', 30); hit(rt, 'b', 20); R.reportStun(rt, eventKeys(rt));
    beginHold(rt, 'a', 'defuse', 1, 'spine'); beginHold(rt, 'b', 'defuse', 1, 'spine');
    const end = now() + 5000;
    for (let t = now() + 1000; t <= end && rt.state.lifecycle !== 'COMPLETE'; t += 1000) {
      setNow(t); for (const h of Object.values(rt.state.objective.holds)) h.lastAt = t; R.tick(rt, t);
    }
    return JSON.stringify(R.loadState(JSON.stringify(rt.state.extensions.robotHaunts)));
  }
  assert.equal(trace(), trace());
});

test('declared solo and party expose their exact source boss Health',()=>{for(const [ids,expected]of [[['a'],100],[['a','b'],200]]){const {rt}=makeRt(0,ids);start(rt,'finale:H10-01',0,{soloDeclared:ids.length===1});assert.equal(rt.state.extensions.robotHaunts.bossHpSourceValue,expected);}});
