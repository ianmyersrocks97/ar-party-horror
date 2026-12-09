'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const W = require('./flood-rise-warning.cjs');

function rig(layout='minotaur-room-a', now=0) {
  let onNow=null;
  const targetNode={id:'high-node'};
  const room = { id:`room-${layout}`, layoutId:layout, revision:3, node:targetNode };
  const players = { p0:{id:'p0',downed:false,connected:true}, p1:{id:'p1',downed:false,connected:true}, p2:{id:'p2',downed:false,connected:true} };
  const state = { lifecycle:'RUNNING', scenarioId:'H8-03.high-water', sourceId:'H8-03', runId:'run-1', phaseId:'flood-rise', generation:4,
    room, players, objective:{deadlineAt:180000,remainingMs:180000,rises:0,sealHealth:50,progress:1}, events:[] };
  const authority = Object.freeze({});
  const runtime = { state, now:()=>onNow ? onNow(now) : now, epoch:0, serverAuthority:authority };
  const bind = () => W.bindPhase(runtime, {authority,room,targetNode,watchman:players.p0,participants:['p0','p1','p2']});
  const producer = bind();
  const plan = (riseId='rise-1', riseAt=10000) => W.planRise(producer,{authority,riseId,targetNode,riseAt});
  return {room,targetNode,players,state,runtime,authority,producer,bind,plan,setNow:n=>{now=n;},setClockCallback:fn=>{onNow=fn;}};
}
function warning(rig, id='p0') { return W.projectFor(rig.producer,id); }

test('both canonical layouts expose a private warning only at the exact five second boundary', t => {
  for (const layout of ['minotaur-room-a','minotaur-room-b']) {
    const r=rig(layout); t.test(layout,()=>{
  const token=r.plan(); assert.equal(r.plan(),token);
      r.setNow(4999); W.advance(r.producer); assert.deepEqual(warning(r),[]); assert.deepEqual(warning(r,'p1'),[]); assert.deepEqual(warning(r,'outsider'),[]);
      r.setNow(5000); const result=W.advance(r.producer); const own=warning(r); assert.equal(result[0].state,'watchman');
      assert.equal(r.plan(),token);
      assert.equal(own.length,1); assert.equal(own[0].audienceMode,'watchman'); assert.deepEqual(own[0].audienceIds,['p0']);
      assert.deepEqual(warning(r,'p1'),[]); assert.equal(JSON.stringify(own).includes('p0'),true); assert.equal(JSON.stringify(W.advance(r.producer)).includes('watchman'),true);
      r.setNow(9999); assert.equal(warning(r).length,1); r.setNow(10000); W.advance(r.producer); assert.deepEqual(warning(r),[]);
      assert.equal(r.state.objective.deadlineAt,180000); assert.equal(r.state.objective.rises,0); assert.equal(r.state.objective.sealHealth,50);
    });
  }
});

test('downed at the due instant routes the same warning to all participants',()=>{
  const r=rig(); r.plan(); r.players.p0.downed=true; r.setNow(4999); W.advance(r.producer); assert.deepEqual(warning(r,'p1'),[]);
  r.setNow(5000); W.advance(r.producer);
  const p0=warning(r,'p0'),p1=warning(r,'p1'),p2=warning(r,'p2');
  assert.equal(p0[0],p1[0]); assert.equal(p1[0],p2[0]); assert.equal(p0[0].audienceMode,'party');
  assert.deepEqual(p0[0].audienceIds,['p0','p1','p2']); assert.equal(p0[0].lateByMs,0);
});

test('downed after private warning shares that rise without resetting its clock or retracting it',()=>{
  const r=rig(); const token=r.plan(); r.setNow(5000); W.advance(r.producer); const original=warning(r)[0];
  r.setNow(6000); r.players.p0.downed=true; W.advance(r.producer);
  const shared=warning(r,'p1')[0]; assert.equal(shared.dedupeId,original.dedupeId); assert.equal(shared.riseAt,10000);
  assert.equal(shared.actualObservedAt,6000); assert.equal(shared.lateByMs,1000); assert.equal(shared.audienceMode,'party'); assert.equal(r.state.objective.deadlineAt,180000);
  r.players.p0.downed=false; W.advance(r.producer); assert.equal(warning(r,'p1')[0],shared); assert.equal(warning(r,'p0')[0].dedupeId,original.dedupeId);
  assert.equal(W.cancelRise(r.producer,token),true); assert.throws(()=>r.plan(),/cancelled/);
});

test('late observations are honest, and at rise the warning is missed without a fabricated receipt',()=>{
  const r=rig(); r.plan(); r.setNow(7000); W.advance(r.producer); const w=warning(r)[0];
  assert.equal(w.actualObservedAt,7000); assert.equal(w.lateByMs,2000); assert.notEqual(w.lateByMs,0);
  const missed=rig(); missed.plan(); missed.setNow(10000); assert.equal(W.advance(missed.producer)[0].state,'missed'); assert.deepEqual(warning(missed),[]);
});

test('disconnect does not become downed, and an unsupported Watchman state is reported without timer changes',()=>{
  const r=rig(); r.plan(); r.players.p0.connected=false; r.setNow(5000);
  assert.equal(W.advance(r.producer)[0].state,'policy-unset'); assert.deepEqual(warning(r,'p1'),[]);
  assert.equal(r.state.objective.deadlineAt,180000); assert.equal(r.state.objective.remainingMs,180000);
  r.players.p0.connected=true; r.players.p0.downed=true;
  assert.equal(W.advance(r.producer)[0].state,'party'); assert.equal(warning(r,'p1')[0].audienceMode,'party');
});

test('untrusted, incomplete, reused, cloned, or mismatched plans and tokens reject',()=>{
  const r=rig();
  assert.deepEqual(W.advance(r.producer),[]);
  assert.throws(()=>W.bindPhase(r.runtime,{authority:'server',room:r.room,targetNode:r.targetNode,watchman:r.players.p0,participants:['p0']}),/server-owned/);
  const token=r.plan(); assert.throws(()=>r.plan('rise-1',11000),/reused/);
  assert.throws(()=>W.planRise(r.producer,{authority:r.authority,riseId:'late',targetNode:r.targetNode,riseAt:4999}),/5000ms/);
  assert.throws(()=>W.cancelRise(r.producer,JSON.parse(JSON.stringify(token))),/opaque/);
  const other=rig(); assert.throws(()=>W.cancelRise(other.producer,token),/opaque/);
  assert.throws(()=>W.planRise(r.producer,{authority:{},riseId:'client',targetNode:r.targetNode,riseAt:10000}),/authoritative/);
  assert.throws(()=>W.planRise(r.producer,{authority:r.authority,riseId:'wrong-target',targetNode:{id:'other'},riseAt:10000}),/authoritative/);
  assert.deepEqual(W.projectFor(r.producer,'spectator'),[]);
  const second=r.plan('rise-2',20000); assert.notEqual(second,token); r.setNow(5000); W.advance(r.producer);
  assert.equal(warning(r)[0].riseId,'rise-1'); assert.deepEqual(W.projectFor(r.producer,'p0').map(x=>x.riseId),['rise-1']);
});

test('binding refuses missing Watchman/participants and exact identity replacement invalidates',()=>{
  const r=rig();
  assert.throws(()=>W.bindPhase(r.runtime,{authority:r.authority,room:r.room,targetNode:r.targetNode,watchman:r.players.p0,participants:['p1']}),/Watchman/);
  assert.throws(()=>W.bindPhase(r.runtime,{authority:r.authority,room:r.room,targetNode:r.targetNode,watchman:null,participants:['p0']}),/Watchman/);
  const token=r.plan(); r.state.room={...r.room}; assert.throws(()=>W.advance(r.producer),/identity changed/);
  assert.throws(()=>W.cancelRise(r.producer,token),/identity changed/);
  const clock=rig(); clock.plan(); clock.runtime.now=()=>0; assert.throws(()=>W.advance(clock.producer),/identity changed/);
  const objective=rig(); objective.plan(); objective.state.objective={...objective.state.objective}; assert.throws(()=>W.advance(objective.producer),/identity changed/);
  const actor=rig(); actor.plan(); actor.state.players.p1={...actor.players.p1}; assert.throws(()=>W.advance(actor.producer),/participant identity changed/);
});

test('context changes, reset, STOP, serialization and process restore cannot preserve schedule authority',()=>{
  for(const change of [s=>{s.phaseId='next';},s=>{s.generation++;},s=>{s.lifecycle='STOPPED';},s=>{s.runId='new';}]) {
    const r=rig(); const token=r.plan(); change(r.state); assert.throws(()=>W.advance(r.producer),/identity changed/); assert.throws(()=>W.cancelRise(r.producer,token),/identity changed/);
  }
  const r=rig(); const token=r.plan(); const serialized=JSON.parse(JSON.stringify({token,riseAt:10000,riseId:'rise-1'}));
  assert.throws(()=>W.cancelRise(r.producer,serialized.token),/opaque/); W.invalidateRuntime(r.runtime); assert.throws(()=>W.advance(r.producer),/identity changed/);
  const fresh=rig(); assert.throws(()=>W.bindPhase(fresh.runtime,JSON.parse(JSON.stringify({authority:'server',room:{...fresh.room,node:{}},targetNode:fresh.targetNode,watchman:{...fresh.players.p0},participants:['p0']}))),/server-owned/);
});

test('invalid and backward clocks and callback reentry do not stage partial warnings',()=>{
  const r=rig(); r.plan(); r.setNow(4999); W.advance(r.producer); r.setNow(4998); assert.throws(()=>W.advance(r.producer),/monotonic/); r.setNow(4999); assert.deepEqual(warning(r),[]);
  const bad=rig(); bad.runtime.now=()=>NaN; assert.throws(()=>bad.bind(),/clock/);
  const mut=rig(); mut.plan(); mut.setClockCallback(()=>{mut.state.phaseId='changed';return 5000;}); assert.throws(()=>W.advance(mut.producer),/identity changed/);
  const nested=rig(); nested.plan(); nested.setClockCallback(()=>{W.advance(nested.producer);return 5000;}); assert.throws(()=>W.advance(nested.producer),/re-entry/);
  assert.equal(nested.runtime.state.objective.rises,0);
});

test('warning projections are immutable, identity-bound, and have no event or gameplay side effects',()=>{
  const r=rig(); r.plan(); const before=JSON.stringify(r.state); r.setNow(5000); W.advance(r.producer); const result=warning(r);
  assert(Object.isFrozen(result)); assert(Object.isFrozen(result[0])); assert(Object.isFrozen(result[0].audienceIds));
  assert.throws(()=>{result[0].riseAt=1;},TypeError); assert.equal(r.state.events.length,0);
  const after=JSON.parse(JSON.stringify(r.state)); const snapshot=JSON.parse(before); snapshot.events=[];
  assert.equal(after.objective.deadlineAt,snapshot.objective.deadlineAt); assert.equal(after.objective.remainingMs,snapshot.objective.remainingMs);
  assert.equal(after.objective.rises,snapshot.objective.rises); assert.equal(after.objective.sealHealth,snapshot.objective.sealHealth);
  assert.deepEqual(after,snapshot);
  assert.equal(W.SOURCE.consumerAvailability.includes('No runtime'),true);
});
