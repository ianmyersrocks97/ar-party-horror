"use strict";
const test=require('node:test'),assert=require('node:assert/strict');
const base='../../../gameplay-dev/minotaur-scene/sandbox/content/';
const F=require(base+'queen-vent-context.cjs'),Q=require(base+'queen-vent-ward.cjs'),A=require(base+'queen-vent-runtime.cjs');
const {layouts}=require('../../../gameplay-dev/minotaur-scene/sandbox/contract.cjs');
function minimal(room){let time=1000;const fixture=F.fixtureForRoom(room),s={id:'independent-queen',generation:1,scenarioId:'H3-01.the-queen',lifecycle:'RUNNING',roomId:room.roomId,frameId:room.frameId,roomRevision:room.revision,players:{a:{id:'a',connected:true,health:100,sanity:100,nodeRole:'mouth',inventory:['water']},b:{id:'b',connected:true,health:100,sanity:100,nodeRole:'tribute-door',inventory:[]}},items:{water:{id:'water',typeId:'D02',owner:'a',uses:2,spent:false,readyAt:0}},objective:{holds:{}},extensions:{webHauntFixtureId:fixture.fixtureId,webHaunts:{fixtureId:fixture.fixtureId,roomId:room.roomId,status:'ACTIVE',phase:1,participants:{a:{status:'FREE'},b:{status:'FREE'}}}}};return {s,rt:{state:s,room,now:()=>time,tick(){}},set:t=>time=t};}
for(const room of layouts){
 test('shared fixture predicate is pure, stable, and agrees with adapter: '+room.roomId,()=>{
  const copy=structuredClone(room),before=JSON.stringify(copy),fixture=F.fixtureForRoom(copy);
  assert.ok(fixture);assert.equal(F.fixtureForRoom(copy),fixture);assert.equal(F.fixtureForRoom(structuredClone(copy)),fixture);assert.equal(A.fixtureForRoom(copy),fixture.fixtureId);assert.equal(JSON.stringify(copy),before);
  for(const mutate of [r=>r.anchors.find(a=>a.id==='corner-b').position[0]+=0.25,r=>r.anchors=r.anchors.filter(a=>a.id!=='hall-fork'),r=>r.graph.edges.pop(),r=>r.placements.hall='mouth',r=>r.schemaVersion='foreign',r=>r.frameId='foreign',r=>r.revision=-1]){const changed=structuredClone(copy),saved=JSON.stringify(changed);mutate(changed);const input=JSON.stringify(changed);assert.equal(F.fixtureForRoom(changed),null);assert.equal(A.fixtureForRoom(changed),null);assert.equal(JSON.stringify(changed),input);assert.notEqual(saved,input);}
 });
 test('minimal standalone remains valid while production adapter denies it before debit: '+room.roomId,()=>{
  const x=minimal(structuredClone(room));assert.equal(x.s.extensions.webHaunts.schema,undefined);assert.equal(x.s.objective.roles,undefined);
  assert.throws(()=>A.apply(x.rt,{actorId:'a',itemId:'water',target:'queen-vent:b'}),/unavailable/);assert.equal(x.s.players.a.sanity,100);assert.equal(x.s.items.water.uses,2);
  const token=Q.applyWard(x.rt,{actorId:'a',doorActorId:'b',itemId:'water'});assert.equal(x.s.players.a.sanity,90);assert.equal(x.s.items.water.uses,1);assert.equal(x.s.items.water.readyAt,21000);
  for(const [id,role,node]of[['a','vent-seal','mouth'],['b','queen-door','tribute-door']])x.s.objective.holds[id]={actor:id,role,nodeRole:node,holdId:'minimal-'+id,seq:1,startedAt:1000,lastAt:1000};
  assert.equal(Q.observe(x.rt,token),true);for(const t of[2000,3000,4000,5000,5999]){x.set(t);for(const h of Object.values(x.s.objective.holds))h.lastAt=t;assert.equal(Q.observe(x.rt,token),true);}
  assert.equal(Q.confirm(x.rt,token),false);x.set(6000);assert.equal(Q.confirm(x.rt,token),true);assert.equal(Q.confirm(x.rt,token),false);assert.equal(x.s.extensions.webHaunts.ventSealCompleted,undefined,'pure module emits boolean, adapter owns persisted outcome');
 });
}
