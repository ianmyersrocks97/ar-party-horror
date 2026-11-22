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
const D261SOURCE = path.resolve(__dirname, '../../../../sim/part2/hidden_files/gap-lane-14-buff-table-additions-20261110.md');
const ITEMSOURCE = path.resolve(__dirname, '../../../../sim/part2/hidden_files/gap-lane-10-weapon-gap-items-fleshed-20261110.md');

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
  assert.equal(Defs.sourceRefs.find(x => x.path.includes('gap-lane-14')).sha256, crypto.createHash('sha256').update(fs.readFileSync(D261SOURCE)).digest('hex').toUpperCase());
  assert.equal(Defs.sourceRefs.find(x => x.path.includes('gap-lane-10')).sha256, crypto.createHash('sha256').update(fs.readFileSync(ITEMSOURCE)).digest('hex').toUpperCase());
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
  assert.equal(R.action(rt, 'core', 'remove-core-word', { coreWordId: 'untrusted-client-claim' }).status, 'CORE_HOLD');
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

test('H10-02 records trusted third-call copy, arrival/live vent, Volume DOWN proof and core pull without public win', () => {
  for (const roomIndex of [0, 1]) {
    const { rt, now } = makeRt(roomIndex, ['a', 'b', 'c']);
    start(rt, 'finale:H10-02', roomIndex);
    const P = R.createTrustedProducer(rt, { isAndroidDown: () => true,
      getCaptureReceipt: (actor,ctx) => ({ captureContext:ctx, actorId: actor, targetId: 'android-proof', captureType: roomIndex ? 'SOUND' : 'PHOTO', volumeDown: true, capturedAt: now(), receiptId: `capture-${actor}` }) });
    assert.throws(() => R.action(rt, 'a', 'report-evidence', { ordinal: 3, mimicCopyConfirmed: true }), /trusted producer capability/);
    beginHold(rt, 'a', 'call-bait', 1, 'spine');
    const c1 = P.recordPlayerCall('a'), c2 = P.recordPlayerCall('a'), c3 = P.recordPlayerCall('a');
    assert.notEqual(c1, c2); assert.notEqual(c2, c3);
    assert.throws(() => P.recordMimicCopy(c2), /third call/);
    const copy = P.recordMimicCopy(c3); assert.throws(() => P.recordMimicCopy(c3), /exactly once/);
    const arrival = P.recordAndroidArrival();
    beginHold(rt, 'b', 'vent-cut', 1, 'corner-a'); P.recordVentCut('b', arrival);
    beginHold(rt, 'c', 'proof-capture', 1, 'hall-fork'); P.recordProofCapture('c', arrival); P.recordCorePull('c', arrival);
    const committed = R.commitH1002Shutdown(rt);
    assert.equal(committed.status, 'SHUTDOWN_STEP_RECORDED');
    assert.equal(rt.state.lifecycle, 'RUNNING');
    assert.equal(rt.state.extensions.robotHaunts.finishReceipt, null);
    assert.match(rt.state.extensions.robotHaunts.blockers.join(' '), /later H10-02 haunt progression/);
    assert.deepEqual(committed.receipt.eventIds.slice(0, 3), [c3, copy, arrival]);
  }
});

test('H10-02 requires same arrival instant, current hold identity and trusted capture data', () => {
  const r = makeRt(0, ['a','b','c']); start(r.rt, 'finale:H10-02', 0);
  const P = R.createTrustedProducer(r.rt, { isAndroidDown: () => true,
    getCaptureReceipt: (actor,ctx) => ({ captureContext:ctx, actorId: actor, targetId: 'android-proof', captureType:'SOUND', volumeDown:true, capturedAt:r.now(), receiptId:`receipt-${actor}` }) });
  beginHold(r.rt,'a','call-bait',1,'spine'); const c1=P.recordPlayerCall('a'),c2=P.recordPlayerCall('a'),c3=P.recordPlayerCall('a'); P.recordMimicCopy(c3);
  const arrival=P.recordAndroidArrival(); beginHold(r.rt,'b','vent-cut',1,'corner-a'); P.recordVentCut('b',arrival);
  beginHold(r.rt,'c','proof-capture',1,'hall-fork'); P.recordProofCapture('c',arrival); P.recordCorePull('c',arrival);
  beginHold(r.rt,'b','vent-cut',2,'corner-a');
  assert.throws(()=>R.commitH1002Shutdown(r.rt),/hold identity/);
  assert.equal(r.rt.state.extensions.robotHaunts.status,'AWAIT_CALLS'); assert.equal(r.rt.state.lifecycle,'RUNNING');
});

test('H10-02 rejects producer use after stop, lost phase authority, one/two-player branches, and client-created prior events',()=>{
  const solo=makeRt(0,['solo']); start(solo.rt,'finale:H10-02',0,{soloDeclared:true});
  assert.equal(solo.rt.state.extensions.robotHaunts.status,'SOLO_PARTIAL_NOT_IMPLEMENTED');
  assert.throws(()=>R.createTrustedProducer(solo.rt),/cooperative sequence is unstartable/);
  const two=makeRt(0,['a','b']); start(two.rt,'finale:H10-02',0);
  assert.equal(two.rt.state.extensions.robotHaunts.status,'COOP_WAITING_FOR_THREE');
  assert.throws(()=>R.createTrustedProducer(two.rt),/cooperative sequence is unstartable/);
  const r=makeRt(0,['a','b','c']); r.rt.state.events.push({at:r.now(),type:'android-final-call',actor:'a',ordinal:3,mimicCopyConfirmed:true});
  start(r.rt,'finale:H10-02',0); assert.equal(r.rt.state.extensions.robotHaunts.status,'AWAIT_CALLS');
  const producer=R.createTrustedProducer(r.rt); beginHold(r.rt,'a','call-bait',1,'spine'); producer.recordPlayerCall('a');
  assert.equal(R.stop(r.rt,'a'),true);
  assert.throws(()=>producer.recordPlayerCall('a'),/No active H10 phase/);
  assert.throws(()=>R.commitH1002Shutdown(r.rt),/No active H10 phase/);
});

test('D261 optional shortcut uses opaque server target proof and leaves plan retryable when resource callback throws', () => {
  const r=makeRt(1,['a','b','core','watch']); start(r.rt,'finale:H10-03',1,{impossibleSoloDeclared:true});
  hit(r.rt,'a',30); hit(r.rt,'b',20); R.reportStun(r.rt,eventKeys(r.rt));
  beginHold(r.rt,'core','core-word',1,'mouth'); beginHold(r.rt,'watch','watcher',1,'spine');
  const D=R.createD261Producer(r.rt,(actor,ctx)=>({actorId:actor,targetId:'robot-glowing-core-fixture-b',kind:'glowing-mech-core',visible:true,at:ctx.at}));
  const plan=R.prepareD261Use(r.rt,'core',D.recordTargetView('core'));
  assert.throws(()=>R.commitD261Use(r.rt,plan,{reserve:()=>{throw Error('store unavailable');}}),/store unavailable/);
  const s=r.rt.state.extensions.robotHaunts; assert.equal(s.status,'CORE_PENDING'); assert.equal(s.coreRemoved,false); assert.equal(s.coreRemovedAt,undefined);
  const requests=[]; const done=R.commitD261Use(r.rt,plan,{reserve:request=>{requests.push(request);return{operationId:request.operationId,receiptId:'receipt-1',finalize:()=>true,rollback:()=>{}};}});
  assert.equal(done.status,'READY_TO_DEFUSE'); assert.equal(s.coreRemovalSource,'D261'); assert.equal(s.coreRemovedAt,r.now());
  assert.deepEqual(requests[0].sourceDraft,{sanityCost:10,uses:3,cooldownMs:20000,shutdownMs:10000});
  assert.equal(R.isMachineDisabled(r.rt,'robot-glowing-core-fixture-b',r.now()),true);
  assert.equal(R.isMachineDisabled(r.rt,'robot-glowing-core-fixture-b',r.now()+10000),false);
  assert.throws(()=>R.commitD261Use(r.rt,plan,()=>{}),/unconsumed/);
  assert.equal(r.rt.state.effects.suppressionUntil,r.now()+2000);
});

test('D261 rejects client target claims and stale or replaced role leases without charging, in both layouts',()=>{
  for(const roomIndex of [0,1]){
    const r=makeRt(roomIndex,['a','b','core','watch']); start(r.rt,'finale:H10-03',roomIndex,{impossibleSoloDeclared:true});
    hit(r.rt,'a',30); hit(r.rt,'b',20); R.reportStun(r.rt,eventKeys(r.rt));
    beginHold(r.rt,'core','core-word',1,'mouth'); beginHold(r.rt,'watch','watcher',1,'spine');
    const bad=R.createD261Producer(r.rt,actor=>({actorId:actor,targetId:'client-claimed-core',kind:'glowing-mech-core',visible:true,at:r.now()}));
    assert.throws(()=>bad.recordTargetView('core'),/exact glowing mech core/);
    const target=`robot-glowing-core-fixture-${roomIndex?'b':'a'}`;
    const good=R.createD261Producer(r.rt,(actor,ctx)=>({actorId:actor,targetId:target,kind:'glowing-mech-core',visible:true,at:ctx.at}));
    const plan=R.prepareD261Use(r.rt,'core',good.recordTargetView('core')); beginHold(r.rt,'watch','watcher',2,'spine');
    let charges=0; assert.throws(()=>R.commitD261Use(r.rt,plan,{reserve:()=>{charges++;return{};}}),/no longer valid/);
    assert.equal(charges,0); assert.equal(r.rt.state.extensions.robotHaunts.coreRemoved,false);
  }
});

test('D261 rejects a stunner, missing transaction and invalid receipts without changing state or global stun rules',()=>{
  const r=makeRt(0,['a','b','core','watch']); start(r.rt,'finale:H10-03',0,{impossibleSoloDeclared:true});
  hit(r.rt,'a',30);hit(r.rt,'b',20);R.reportStun(r.rt,eventKeys(r.rt));
  beginHold(r.rt,'a','core-word',1,'mouth');beginHold(r.rt,'watch','watcher',1,'spine');
  const D=R.createD261Producer(r.rt,(actor,ctx)=>({actorId:actor,targetId:'robot-glowing-core-fixture-a',kind:'glowing-mech-core',visible:true,at:ctx.at}));
  assert.throws(()=>D.recordTargetView('a'),/non-stunner/);
  beginHold(r.rt,'core','core-word',1,'mouth');
  const plan=R.prepareD261Use(r.rt,'core',D.recordTargetView('core'));
  const before=JSON.stringify({state:r.rt.state.extensions.robotHaunts,effects:r.rt.state.effects});
  assert.throws(()=>R.commitD261Use(r.rt,plan,null),/idempotent D261/);
  assert.throws(()=>R.commitD261Use(r.rt,plan,{reserve:req=>({operationId:'wrong',receiptId:'x',finalize:()=>true,rollback:()=>{}})}),/matching idempotent/);
  assert.equal(JSON.stringify({state:r.rt.state.extensions.robotHaunts,effects:r.rt.state.effects}),before);
  assert.equal(r.rt.state.effects.suppressionUntil,r.now()+2000);
});

test('restored state without process-local phase authority is inert for tick and fails closed for mutation',()=>{
  const r=makeRt(0,['a','b']); start(r.rt,'finale:H10-01',0);
  const restored=R.loadState(JSON.stringify(r.rt.state.extensions.robotHaunts));
  r.rt.state.extensions.robotHaunts=restored;
  const before=JSON.stringify(restored);
  R.tick(r.rt,r.now()+10000); assert.equal(JSON.stringify(restored),before);
  assert.throws(()=>R.action(r.rt,'a','report-stun',{sourceEventIds:[]}),/authority is unavailable after restore/);
  assert.equal(r.rt.state.lifecycle,'RUNNING');
});

test('D261 final defuse excludes pre-core time and completes only at five seconds of simultaneous survivor holds',()=>{
  const r=makeRt(0,['a','b','core','watch']); start(r.rt,'finale:H10-03',0,{impossibleSoloDeclared:true});
  hit(r.rt,'a',30);hit(r.rt,'b',20);R.reportStun(r.rt,eventKeys(r.rt));
  beginHold(r.rt,'a','defuse',1,'spine');beginHold(r.rt,'b','defuse',1,'spine');beginHold(r.rt,'core','defuse',1,'spine');beginHold(r.rt,'watch','defuse',1,'spine');
  beginHold(r.rt,'core','core-word',2,'mouth');beginHold(r.rt,'watch','watcher',2,'spine');
  const D=R.createD261Producer(r.rt,(actor,ctx)=>({actorId:actor,targetId:'robot-glowing-core-fixture-a',kind:'glowing-mech-core',visible:true,at:ctx.at}));
  const plan=R.prepareD261Use(r.rt,'core',D.recordTargetView('core'));
  R.commitD261Use(r.rt,plan,{reserve:req=>({operationId:req.operationId,receiptId:'ok',finalize:()=>true,rollback:()=>{}})});
  for(const id of ['a','b','core','watch']) beginHold(r.rt,id,'defuse',2,'spine');
  const step=t=>{r.setNow(t);for(const id of ['a','b','core','watch'])r.rt.state.objective.holds[id].lastAt=t;R.tick(r.rt,t);};
  step(5999);assert.equal(r.rt.state.extensions.robotHaunts.defuseMs,4999);assert.equal(r.rt.state.lifecycle,'RUNNING');
  step(6000);assert.equal(r.rt.state.extensions.robotHaunts.defuseMs,5000);assert.equal(r.rt.state.lifecycle,'COMPLETE');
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

test('H10-02 private sequence, atomic arrival, fresh capture, idempotent commit and reset',()=>{
  const r=makeRt(0,['a','b','c']); start(r.rt,'finale:H10-02',0);
  let capturedAt=999, cachedContext={};
  const adapters={isAndroidDown:()=>true,getCaptureReceipt:(actor,ctx)=>({captureContext:cachedContext || ctx,actorId:actor,targetId:'android-proof',captureType:'PHOTO',volumeDown:true,capturedAt,receiptId:'capture'})};
  const P=R.createTrustedProducer(r.rt,adapters); beginHold(r.rt,'a','call-bait',1,'spine');
  r.rt.state.extensions.robotHaunts.producerEvents.push({kind:'player-call',ordinal:1},{kind:'player-call',ordinal:2});
  const c1=P.recordPlayerCall('a'); assert.throws(()=>P.recordMimicCopy(c1),/third call/);
  P.recordPlayerCall('a'); const c3=P.recordPlayerCall('a'); P.recordMimicCopy(c3);
  beginHold(r.rt,'b','vent-cut',1,'corner-a'); r.setNow(1001);
  const fixedNow=r.rt.now; let advancing=r.now(); r.rt.now=()=>advancing++;
  const {arrivalId}=P.recordAndroidArrivalAndVentCut('b'); r.rt.now=fixedNow; r.setNow(advancing); beginHold(r.rt,'c','proof-capture',1,'hall-fork');
  assert.throws(()=>P.recordProofCapture('c',arrivalId),/receipt/);
  capturedAt=r.now(); assert.throws(()=>P.recordProofCapture('c',arrivalId),/receipt/);
  cachedContext=null; P.recordProofCapture('c',arrivalId); P.recordCorePull('c',arrivalId);
  const first=R.commitH1002Shutdown(r.rt), count=r.rt.state.events.length;
  r.setNow(1002); assert.deepEqual(R.commitH1002Shutdown(r.rt),first); assert.equal(r.rt.state.events.length,count);
  R.reset(r.rt); start(r.rt,'finale:H10-02',0); assert.doesNotThrow(()=>R.createTrustedProducer(r.rt,adapters));
  assert.throws(()=>P.recordPlayerCall('a'),/capability is unavailable/);
});

test('D261 observer clock advance and staged transaction revalidation roll back costs',()=>{
  for(const invalidation of ['expiry','stop','lease']) {
    const r=makeRt(0,['a','b','core','watch']); start(r.rt,'finale:H10-03',0,{impossibleSoloDeclared:true});
    hit(r.rt,'a',30);hit(r.rt,'b',20);R.reportStun(r.rt,eventKeys(r.rt));
    beginHold(r.rt,'core','core-word',1,'mouth');beginHold(r.rt,'watch','watcher',1,'spine');
    const D=R.createD261Producer(r.rt,(actor,ctx)=>{r.setNow(ctx.at+1);return {actorId:actor,targetId:'robot-glowing-core-fixture-a',kind:'glowing-mech-core',visible:true,at:ctx.at};});
    const plan=R.prepareD261Use(r.rt,'core',D.recordTargetView('core'));
    let cost=0, rolls=0;
    const adapter={reserve:req=>({operationId:req.operationId,receiptId:'reserved',finalize(){cost++;if(invalidation==='expiry')r.setNow(3001);else if(invalidation==='stop')R.stop(r.rt,'core');else beginHold(r.rt,'watch','watcher',2,'spine');return true;},rollback(){cost=0;rolls++;}})};
    assert.throws(()=>R.commitD261Use(r.rt,plan,adapter)); assert.equal(cost,0);assert.equal(rolls,1);
    assert.equal(r.rt.state.extensions.robotHaunts.coreRemoved,false);
    assert.equal(R.isMachineDisabled(r.rt,'robot-glowing-core-fixture-a'),false);
  }
});

test('D261 operation namespace is unique per phase and STOP gates active effect',()=>{
  const operations=[];
  for(let i=0;i<2;i++) {
    const r=makeRt(0,['a','b','core','watch']);start(r.rt,'finale:H10-03',0,{impossibleSoloDeclared:true});
    hit(r.rt,'a',30);hit(r.rt,'b',20);R.reportStun(r.rt,eventKeys(r.rt));
    beginHold(r.rt,'core','core-word',1,'mouth');beginHold(r.rt,'watch','watcher',1,'spine');
    const D=R.createD261Producer(r.rt,(actor,ctx)=>({actorId:actor,targetId:'robot-glowing-core-fixture-a',kind:'glowing-mech-core',visible:true,at:ctx.at}));
    const plan=R.prepareD261Use(r.rt,'core',D.recordTargetView('core'));
    R.commitD261Use(r.rt,plan,{reserve:req=>{operations.push(req.operationId);return {operationId:req.operationId,receiptId:'ok',finalize:()=>true,rollback:()=>{}};}});
    assert.equal(R.isMachineDisabled(r.rt,'robot-glowing-core-fixture-a'),true);R.stop(r.rt,'core');assert.equal(R.isMachineDisabled(r.rt,'robot-glowing-core-fixture-a'),false);
  }
  assert.notEqual(operations[0],operations[1]);
});

test('D261 advancing clock cannot charge and apply at or after stun expiry',()=>{
  const r=makeRt(0,['a','b','core','watch']); start(r.rt,'finale:H10-03',0,{impossibleSoloDeclared:true});
  hit(r.rt,'a',30);hit(r.rt,'b',20);R.reportStun(r.rt,eventKeys(r.rt));
  beginHold(r.rt,'core','core-word',1,'mouth');beginHold(r.rt,'watch','watcher',1,'spine');
  const D=R.createD261Producer(r.rt,(actor,ctx)=>({actorId:actor,targetId:'robot-glowing-core-fixture-a',kind:'glowing-mech-core',visible:true,at:ctx.at}));
  const plan=R.prepareD261Use(r.rt,'core',D.recordTargetView('core'));
  r.rt.state.objective.holds.core.lastAt=2900; r.rt.state.objective.holds.watch.lastAt=2900;
  let t=2991, cost=0; r.rt.now=()=>t++;
  const adapter={reserve:req=>({operationId:req.operationId,receiptId:'boundary',finalize(){cost++;return true;},rollback(){cost--;}})};
  try { R.commitD261Use(r.rt,plan,adapter); } catch(e) { assert.match(e.message,/no longer valid/); }
  const s=r.rt.state.extensions.robotHaunts;
  if(s.coreRemoved) { assert.equal(cost,1); assert.ok(s.coreRemovedAt < r.rt.state.effects.suppressionUntil); }
  else assert.equal(cost,0);
});

test('D261 finalization at exact exclusive stun boundary rolls back reservation',()=>{
  const r=makeRt(0,['a','b','core','watch']); start(r.rt,'finale:H10-03',0,{impossibleSoloDeclared:true});
  hit(r.rt,'a',30);hit(r.rt,'b',20);R.reportStun(r.rt,eventKeys(r.rt));
  beginHold(r.rt,'core','core-word',1,'mouth');beginHold(r.rt,'watch','watcher',1,'spine');
  const D=R.createD261Producer(r.rt,(actor,ctx)=>({actorId:actor,targetId:'robot-glowing-core-fixture-a',kind:'glowing-mech-core',visible:true,at:ctx.at}));
  const plan=R.prepareD261Use(r.rt,'core',D.recordTargetView('core')); let cost=0;
  const adapter={reserve:req=>({operationId:req.operationId,receiptId:'boundary',finalize(){cost++;r.setNow(3000);return true;},rollback(){cost--;}})};
  assert.throws(()=>R.commitD261Use(r.rt,plan,adapter),/no longer valid/);
  assert.equal(cost,0);assert.equal(r.rt.state.extensions.robotHaunts.coreRemoved,false);
});

test('generic core hold chooses an eligible watcher when a stunner also holds watcher',()=>{
  const r=makeRt(0,['a','b','core','watch']);start(r.rt,'finale:H10-03',0,{impossibleSoloDeclared:true});
  hit(r.rt,'a',30);hit(r.rt,'b',20);R.reportStun(r.rt,eventKeys(r.rt));
  beginHold(r.rt,'core','core-word',1,'mouth');beginHold(r.rt,'b','watcher',1,'spine');beginHold(r.rt,'watch','watcher',1,'spine');
  R.action(r.rt,'core','remove-core-word',{coreWordId:'robot-core-word-fixture-a'});
  assert.equal(r.rt.state.extensions.robotHaunts.coreHold.watcherActor,'watch');
});
