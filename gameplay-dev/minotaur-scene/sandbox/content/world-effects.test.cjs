'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const W = require('./world-effects.cjs');
function rig() {
  let now = 1000;
  const events = [];
  const players = {
    a: { id:'a', connected:true, health:80, sanity:60, nodeRole:'hall', movementMode:'standing' },
    b: { id:'b', connected:true, health:100, sanity:90, nodeRole:'corner-a', movementMode:'standing' }
  };
  const items = Object.fromEntries(W.DATA.items.map((row,i)=>[`i${i}`,{id:`i${i}`,typeId:row.id,owner:row.id==='D67'?null:'a',uses:row.uses,spent:false,readyAt:0}]));
  const bySource = Object.fromEntries(W.DATA.items.map((row,i)=>[row.id,`i${i}`]));
  players.a.inventory=Object.values(items).filter(item=>item.owner==='a').map(item=>item.id);players.b.inventory=[];
  const rt={state:{id:'phase-1',generation:1,lifecycle:'RUNNING',players,items,monsters:{m1:{id:'m1',nodeRole:'hall-fork',nextNode:'mouth'}},anchorIds:['hall','hall-fork','tribute-door','corner-a'],worldEffects:{statuses:[],reveals:[],alarms:[],wards:[],lastKnownNodes:{}}},now:()=>now,event:(type,actor,data)=>events.push({type,actor,...data})};
  return {rt,bySource,events,setTime:n=>now=n};
}
function use(rt,bySource,id,target){
  const definition=W.ITEMS.get(id),itemId=bySource[id],item=rt.state.items[itemId],actor=rt.state.players.a;
  const plan=W.prepareWorldItemEffect(rt,{actorId:'a',itemId,target,definition});
  actor.sanity-=definition.sanityCost;
  W.applyWorldItemEffect(rt,plan);
  if(id!=='D67'){item.uses--;item.spent=item.uses===0;item.readyAt=rt.now()+(definition.cooldownMs||0);}
  return item;
}
function status(rt,subjectType,subjectId,type,sourceId='D242',extra={}){return W.applyStatus(rt,{subjectType,subjectId,type,sourceId,...extra});}
test('all 22 definitions have verified source hashes/lines and unknown operations are rejected',()=>{
  assert.equal(W.DATA.items.length,22);assert.equal(W.OPERATIONS.size,16);
  const root=path.resolve(__dirname,'../../../..');
  for(const row of W.DATA.items){
    assert.equal(W.validateWorldEffectDefinition(row),true);
    const bytes=fs.readFileSync(path.join(root,row.source.file));
    assert.equal(crypto.createHash('sha256').update(bytes).digest('hex').toUpperCase(),row.source.sourceHash);
    assert.ok(bytes.toString('utf8').split(/\r?\n/)[row.source.line-1].includes(`| ${row.id} |`),`${row.id} source line`);
  }
  assert.throws(()=>W.validateWorldEffectDefinition({...W.ITEMS.get('D250'),operation:'match-description-text'}),/Unknown world effect operation/);
  assert.throws(()=>W.validateWorldEffectDefinition({...W.ITEMS.get('D250'),durationMs:undefined}),/Invalid sourced effect duration/);
  assert.throws(()=>W.applyStatus(rig().rt,{subjectType:'player',subjectId:'a',type:'invented',sourceId:'D242'}),/Unknown world status/);
});
test('D04 grants one decade per use and keeps an unspecified full-rosary cleanse blocked',()=>{
  const {rt,bySource}=rig();status(rt,'player','a','fear');status(rt,'player','a','whisper');
  for(let n=0;n<3;n++){use(rt,bySource,'D04','self');if(n<2)rt.state.items[bySource.D04].readyAt=0;}
  assert.equal(rt.state.players.a.sanity,90);assert.equal(rt.state.items[bySource.D04].worldEffectState.decades,3);
  assert.equal(rt.state.worldEffects.statuses.some(x=>x.type==='fear'||x.type==='whisper'),true);
  assert.equal(W.ITEMS.get('D04').fullUseCount,null);assert.equal(W.ITEMS.get('D04').blockedClauses.length,1);
});
test('D14 and D21 require calm walking before charge and heal',()=>{
  const {rt,bySource}=rig();const before=rt.state.items[bySource.D14].uses;
  assert.throws(()=>W.prepareWorldItemEffect(rt,{actorId:'a',itemId:bySource.D14,target:'self',definition:W.ITEMS.get('D14')}),/requires calm walking/);
  assert.equal(rt.state.items[bySource.D14].uses,before);rt.state.players.a.movementMode='calm-walking';use(rt,bySource,'D14','self');assert.equal(rt.state.players.a.sanity,70);
  rt.state.items[bySource.D21].readyAt=0;use(rt,bySource,'D21','self');assert.equal(rt.state.players.a.sanity,80);
});
test('D67 halves only the first positive dread hit and consumes its one worn use',()=>{
  const {rt,bySource}=rig();rt.state.items[bySource.D67].owner='a';
  assert.deepEqual(W.modifyIncomingSanityDamage(rt,'a',21,'dread'),{amount:21,applied:[]});rt.state.items[bySource.D67].worn=true;
  assert.deepEqual(W.modifyIncomingSanityDamage(rt,'a',21,'dread'),{amount:10.5,applied:['D67']});
  assert.equal(rt.state.items[bySource.D67].uses,0);assert.equal(rt.state.items[bySource.D67].spent,true);
  assert.deepEqual(W.modifyIncomingSanityDamage(rt,'a',21,'dread'),{amount:21,applied:[]});
  assert.deepEqual(W.modifyIncomingSanityDamage(rt,'a',21,'panic'),{amount:21,applied:[]});
});
test('D96 and D128 reduce only dread during the current phase',()=>{
  const {rt,bySource}=rig();use(rt,bySource,'D96','self');
  assert.deepEqual(W.modifyIncomingSanityDamage(rt,'a',21,'dread'),{amount:10.5,applied:['dread-sanity-half']});
  assert.deepEqual(W.modifyIncomingSanityDamage(rt,'a',21,'other'),{amount:21,applied:[]});
  rt.state.id='phase-2';W.tickWorldEffects(rt);assert.deepEqual(W.modifyIncomingSanityDamage(rt,'a',21,'dread'),{amount:21,applied:[]});
  rt.state.items[bySource.D128].readyAt=0;use(rt,bySource,'D128','self');
  assert.deepEqual(W.modifyIncomingSanityDamage(rt,'a',20,'dread'),{amount:10,applied:['dread-sanity-half']});
});
test('D74 and D240 clear only the selected active status and apply source Sanity',()=>{
  const {rt,bySource}=rig();status(rt,'player','a','fake-view','D74');status(rt,'player','a','confusion','D74');
  use(rt,bySource,'D74','status:fake-view');assert.equal(rt.state.players.a.sanity,60);
  assert.equal(rt.state.worldEffects.statuses.some(x=>x.type==='fake-view'),false);assert.equal(rt.state.worldEffects.statuses.some(x=>x.type==='confusion'),true);
  status(rt,'player','a','fear','D240');status(rt,'player','a','curse','D240');use(rt,bySource,'D240','status:curse');
  assert.equal(rt.state.players.a.sanity,80);assert.equal(rt.state.worldEffects.statuses.some(x=>x.type==='curse'),false);assert.equal(rt.state.worldEffects.statuses.some(x=>x.type==='fear'),true);
});
test('D242 and D248 end fear status; D246 heals and blocks panic for exactly 10 seconds',()=>{
  const {rt,bySource,setTime}=rig();status(rt,'player','a','fear');use(rt,bySource,'D242','self');assert.equal(rt.state.players.a.sanity,80);
  status(rt,'player','a','fear');use(rt,bySource,'D248','self');assert.equal(rt.state.players.a.sanity,100);
  rt.state.players.a.health=50;use(rt,bySource,'D246','self');assert.equal(rt.state.players.a.health,80);
  assert.equal(W.canApplyStatus(rt,{subjectType:'player',subjectId:'a',type:'panic'}),false);
  setTime(11000);W.tickWorldEffects(rt);assert.equal(W.canApplyStatus(rt,{subjectType:'player',subjectId:'a',type:'panic'}),true);
});
test('D204 reveals a snapshot of the monster next node globally for 10 seconds',()=>{
  const {rt,bySource,setTime}=rig();use(rt,bySource,'D204','monster:m1');rt.state.monsters.m1.nextNode='corner-a';
  assert.deepEqual(W.vision(rt,{viewerId:'b',monsterId:'m1'}).map(x=>x.nodeRole),['mouth']);
  setTime(11000);W.tickWorldEffects(rt);assert.deepEqual(W.vision(rt,{viewerId:'b',monsterId:'m1'}),[]);
});
test('D206 cleans and protects one anchor for 30 seconds, then status application resumes',()=>{
  const {rt,bySource,setTime}=rig();status(rt,'anchor','hall-fork','curse','D206');status(rt,'anchor','hall-fork','fog','D206');
  use(rt,bySource,'D206','anchor:hall-fork');assert.equal(rt.state.worldEffects.statuses.some(x=>x.subjectType==='anchor'&&['curse','fog'].includes(x.type)),false);assert.equal(W.anchorIsClean(rt,'hall-fork'),true);
  assert.deepEqual(W.applyStatus(rt,{subjectType:'anchor',subjectId:'hall-fork',type:'whisper',sourceId:'D204'}),{applied:false,reason:'protected'});
  setTime(31000);W.tickWorldEffects(rt);assert.equal(W.canApplyStatus(rt,{subjectType:'anchor',subjectId:'hall-fork',type:'curse'}),true);
});
test('D211 makes the participant untargetable until 30 seconds expire',()=>{
  const {rt,bySource,setTime}=rig();assert.equal(W.monsterCanTarget(rt,'a'),true);use(rt,bySource,'D211','self');
  assert.equal(W.monsterCanTarget(rt,'a'),false);setTime(31000);W.tickWorldEffects(rt);assert.equal(W.monsterCanTarget(rt,'a'),true);
});
test('D216 alarm reveals a crossing monster to every player for 20 seconds',()=>{
  const {rt,bySource,setTime}=rig();use(rt,bySource,'D216','anchor:hall-fork');
  assert.deepEqual(W.onMonsterCross(rt,{monsterId:'m1',anchorId:'hall-fork',nodeRole:'hall-fork'}),['D216']);
  assert.deepEqual(W.vision(rt,{viewerId:'b',monsterId:'m1'}).map(x=>x.nodeRole),['hall-fork']);
  setTime(21000);W.tickWorldEffects(rt);assert.deepEqual(W.vision(rt,{viewerId:'b',monsterId:'m1'}),[]);
});
test('D234 mutes whisper and taunt audio for 30 seconds',()=>{
  const {rt,bySource,setTime}=rig();use(rt,bySource,'D234','self');
  assert.ok(rt.state.worldEffects.statuses.some(x=>x.type==='audio-muted-whisper'&&x.expiresAt===31000));assert.ok(rt.state.worldEffects.statuses.some(x=>x.type==='audio-muted-taunt'&&x.expiresAt===31000));
  assert.equal(W.audioIsMuted(rt,'a','whisper'),true);assert.equal(W.audioIsMuted(rt,'a','taunt'),true);
  setTime(31000);W.tickWorldEffects(rt);assert.equal(rt.state.worldEffects.statuses.length,0);
});
test('D238 blocks one monster entry; D249 blocks the named door for 30 seconds',()=>{
  const {rt,bySource,setTime}=rig();use(rt,bySource,'D238','anchor:tribute-door');
  assert.equal(W.monsterCanCross(rt,'tribute-door'),false);assert.equal(W.monsterCanCross(rt,'tribute-door'),true);
  rt.state.items[bySource.D249].readyAt=0;use(rt,bySource,'D249','anchor:tribute-door');assert.equal(W.monsterCanCross(rt,'tribute-door'),false);
  setTime(31000);W.tickWorldEffects(rt);assert.equal(W.monsterCanCross(rt,'tribute-door'),true);
});
test('D244 suppresses movement noise and leaves monster tracking at activation position for 30 seconds',()=>{
  const {rt,bySource,setTime,events}=rig();use(rt,bySource,'D244','self');
  assert.deepEqual(W.emitMovementNoise(rt,{actorId:'a',nodeRole:'corner-a'}),{emitted:false,actorId:'a',nodeRole:'corner-a'});
  assert.equal(W.recordPlayerMovement(rt,{actorId:'a',fromNodeRole:'hall',toNodeRole:'corner-a'}),'hall');rt.state.players.a.nodeRole='corner-a';
  assert.equal(W.recordPlayerMovement(rt,{actorId:'a',fromNodeRole:'corner-a',toNodeRole:'tribute-door'}),'hall');rt.state.players.a.nodeRole='tribute-door';assert.equal(W.monsterTrackNode(rt,'a'),'hall');
  assert.equal(events.some(x=>x.type==='movement-noise'),false);setTime(31000);W.tickWorldEffects(rt);
  assert.equal(W.emitMovementNoise(rt,{actorId:'a',nodeRole:'tribute-door'}).emitted,true);assert.equal(W.monsterTrackNode(rt,'a'),'tribute-door');
});
test('D250 creates light and halves Sanity drain until the 30-second effect expires',()=>{
  const {rt,bySource,setTime}=rig();use(rt,bySource,'D250','self');assert.equal(W.hasLight(rt,'a'),true);
  assert.deepEqual(W.modifyIncomingSanityDamage(rt,'a',21,'other'),{amount:10.5,applied:['sanity-drain-half']});
  setTime(31000);W.tickWorldEffects(rt);assert.equal(W.hasLight(rt,'a'),false);assert.deepEqual(W.modifyIncomingSanityDamage(rt,'a',21,'other'),{amount:21,applied:[]});
});
test('reset removes statuses, reveals, alarms, wards, and item progress while remaining serializable',()=>{
  const {rt,bySource}=rig();use(rt,bySource,'D04','self');use(rt,bySource,'D216','anchor:hall-fork');W.resetWorldEffects(rt);
  assert.deepEqual(rt.state.worldEffects,{statuses:[],reveals:[],alarms:[],wards:[],lastKnownNodes:{}});assert.equal(rt.state.items[bySource.D04].worldEffectState,undefined);assert.doesNotThrow(()=>JSON.stringify(rt.state));
});
test('world item preparation rejects insufficient Sanity, cooldown, invalid targets, and exhausted stock without committing',()=>{
  const {rt,bySource}=rig(),id=bySource.D204,item=rt.state.items[id],definition=W.ITEMS.get('D204');rt.state.players.a.sanity=0;
  assert.throws(()=>W.prepareWorldItemEffect(rt,{actorId:'a',itemId:id,target:'monster:m1',definition}),/Insufficient Sanity/);
  rt.state.players.a.sanity=100;item.readyAt=2000;assert.throws(()=>W.prepareWorldItemEffect(rt,{actorId:'a',itemId:id,target:'monster:m1',definition}),/cooling down/);
  item.readyAt=0;assert.throws(()=>W.prepareWorldItemEffect(rt,{actorId:'a',itemId:id,target:'monster:missing',definition}),/no source-defined next node/);
  item.uses=0;assert.throws(()=>W.prepareWorldItemEffect(rt,{actorId:'a',itemId:id,target:'monster:m1',definition}),/exhausted/);
  assert.equal(rt.state.players.a.sanity,100);assert.equal(item.uses,0);
});
test('typed status stimuli require explicit dev provenance and real existing subjects',()=>{
  const {rt,events}=rig();
  assert.throws(()=>W.applyStatus(rt,{subjectType:'player',subjectId:'a',type:'fear',sourceId:'D999'}),/Unknown source item/);
  assert.throws(()=>W.applyStatus(rt,{subjectType:'player',subjectId:'a',type:'fear',sourceId:'DEV-STIMULUS'}),/Dev stimulus origin/);
  assert.throws(()=>W.applyStatus(rt,{subjectType:'player',subjectId:'ghost',type:'fear',origin:{kind:'dev-stimulus',id:'scenario-hit-1'}}),/Unknown participant/);
  assert.throws(()=>W.applyStatus(rt,{subjectType:'anchor',subjectId:'unknown-anchor',type:'curse',origin:{kind:'dev-stimulus',id:'curse-1'}}),/Unknown anchor/);
  const result=W.applyStatus(rt,{subjectType:'player',subjectId:'a',type:'fear',origin:{kind:'dev-stimulus',id:'scenario-hit-1'},durationMs:5000});
  assert.equal(result.effect.sourceId,'DEV-STIMULUS');
  assert.equal(events.at(-1).simulated,true);
  assert.equal(events.at(-1).sourceId,'DEV-STIMULUS');
  assert.equal(events.at(-1).stimulusId,'scenario-hit-1');
});
test('preparation is read-only and all mutations require a running lifecycle',()=>{
  const {rt,bySource}=rig(),worldBefore=JSON.stringify(rt.state.worldEffects),itemId=bySource.D204;
  assert.doesNotThrow(()=>W.prepareWorldItemEffect(rt,{actorId:'a',itemId,target:'monster:m1',definition:W.ITEMS.get('D204')}));
  assert.equal(JSON.stringify(rt.state.worldEffects),worldBefore);
  assert.throws(()=>W.prepareWorldItemEffect(rt,{actorId:'a',itemId:bySource.D238,target:'anchor:missing',definition:W.ITEMS.get('D238')}),/Unknown anchor/);
  rt.state.lifecycle='COMPLETE';
  assert.throws(()=>W.prepareWorldItemEffect(rt,{actorId:'a',itemId,target:'monster:m1',definition:W.ITEMS.get('D204')}),/Scenario is not running/);
  assert.throws(()=>W.applyStatus(rt,{subjectType:'player',subjectId:'a',type:'fear',sourceId:'D242'}),/Scenario is not running/);
});
test('world item plans are opaque, single-use, and bound to unchanged prepared state',()=>{
  const {rt,bySource,setTime}=rig(),itemId=bySource.D204,definition=W.ITEMS.get('D204'),item=rt.state.items[itemId],actor=rt.state.players.a;
  const before={sanity:actor.sanity,uses:item.uses,statuses:JSON.stringify(rt.state.worldEffects.statuses),reveals:rt.state.worldEffects.reveals.length};
  const forged=W.prepareWorldItemEffect(rt,{actorId:'a',itemId,target:'monster:m1',definition});
  const copy={...forged};
  assert.throws(()=>W.applyWorldItemEffect(rt,copy),/Invalid, forged, stale, or reused/);
  assert.equal(actor.sanity,before.sanity);assert.equal(item.uses,before.uses);assert.equal(rt.state.worldEffects.reveals.length,before.reveals);
  const valid=W.prepareWorldItemEffect(rt,{actorId:'a',itemId,target:'monster:m1',definition});
  actor.sanity-=definition.sanityCost;
  assert.equal(W.applyWorldItemEffect(rt,valid).sourceId,'D204');
  const afterApply={sanity:actor.sanity,reveals:rt.state.worldEffects.reveals.length};
  assert.throws(()=>W.applyWorldItemEffect(rt,valid),/Invalid, forged, stale, or reused/);
  assert.equal(actor.sanity,afterApply.sanity);assert.equal(rt.state.worldEffects.reveals.length,afterApply.reveals);
  item.uses--;item.readyAt=rt.now();
  const stale=W.prepareWorldItemEffect(rt,{actorId:'a',itemId,target:'monster:m1',definition});
  actor.sanity-=definition.sanityCost;
  setTime(1001);
  assert.throws(()=>W.applyWorldItemEffect(rt,stale),/Invalid, forged, stale, or reused|state changed after preparation/);
  assert.equal(actor.sanity,before.sanity-2*definition.sanityCost);
  assert.equal(item.uses,before.uses-1);
  assert.equal(rt.state.worldEffects.reveals.length,afterApply.reveals);
});
test('world item plan rejects altered target state and non-exact cost before any effect commits',()=>{
  for (const mutate of [
    ({rt})=>{rt.state.monsters.m1.nextNode='corner-a';},
    ({rt,itemId})=>{rt.state.items[itemId].uses--;},
    ({rt})=>{rt.state.players.a.nodeRole='corner-a';}
  ]) {
    const {rt,bySource}=rig(),itemId=bySource.D204,definition=W.ITEMS.get('D204'),actor=rt.state.players.a;
    const plan=W.prepareWorldItemEffect(rt,{actorId:'a',itemId,target:'monster:m1',definition});
    actor.sanity-=definition.sanityCost;
    mutate({rt,itemId});
    assert.throws(()=>W.applyWorldItemEffect(rt,plan),/state changed after preparation/);
    assert.equal(rt.state.worldEffects.reveals.length,0);
  }
  const {rt,bySource}=rig(),itemId=bySource.D204,definition=W.ITEMS.get('D204'),actor=rt.state.players.a;
  const plan=W.prepareWorldItemEffect(rt,{actorId:'a',itemId,target:'monster:m1',definition});
  actor.sanity-=definition.sanityCost-1;
  assert.throws(()=>W.applyWorldItemEffect(rt,plan),/state changed after preparation/);
  assert.equal(rt.state.worldEffects.reveals.length,0);
});
