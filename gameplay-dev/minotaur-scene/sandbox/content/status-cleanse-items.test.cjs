'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const I = require('./status-cleanse-items.cjs');

function fixture() {
  let now=1000;
  const state={id:'session-1',generation:3,lifecycle:'RUNNING',roomId:'lab',anchorIds:['hall','corner-a'],phaseId:'phase-a',players:{
    a:{id:'a',connected:true,health:70,sanity:60,nodeRole:'hall',classId:'profession-21',professionTier:1},
    b:{id:'b',connected:true,health:80,sanity:40,nodeRole:'corner-a',classId:'profession-21',professionTier:1},
    c:{id:'c',connected:true,health:100,sanity:100,nodeRole:'hall',classId:'profession-21',professionTier:1},
    d:{id:'d',connected:false,health:90,sanity:80,nodeRole:'hall',classId:'profession-21',professionTier:1}
  },items:{},worldEffects:{statuses:[]},overlayTruth:{},events:[]};
  const rt={state,now:()=>now,event:(type,actorId,data)=>state.events.push({type,actorId,data})};
  I.setup(rt);
  function item(id,owner='a',extra={}) {
    const row=I.ITEMS.get(id),itemId=`item-${id}`;
    state.items[itemId]={id:itemId,typeId:id,owner,uses:row.uses,spent:false,readyAt:0,...extra};
    return itemId;
  }
  function status(subjectType,subjectId,type,extra={}) { return I.recordStatus(rt,{subjectType,subjectId,type,sourceId:'DEV-STIMULUS',...extra}); }
  return {rt,state,item,status,setNow:value=>{now=value;}};
}

test('D08 clears exactly one teammate curse and commits cost/stock only on success',()=>{
  const f=fixture(),id=f.item('D08'); f.status('player','b','curse'); f.status('player','b','fear');
  const result=I.use(f.rt,'a',id,'player:b');
  assert.equal(result.cleared,'curse'); assert.equal(f.state.players.a.sanity,50); assert.equal(f.state.items[id].uses,1);
  assert.equal(f.state.worldEffects.statuses.length,0); assert.equal(f.state.statusCleanseItems.statuses.length,1);
  f.setNow(21000);
  const before=JSON.stringify(f.state);
  assert.throws(()=>I.use(f.rt,'a',id,'player:c'),/active curse/);
  assert.equal(JSON.stringify(f.state),before);
});

test('D33 installs only a timed garbled-message guard and leaves ordinary or historical messages alone',()=>{
  const f=fixture(),id=f.item('D33'); f.status('player','a','curse');
  I.use(f.rt,'a',id,'self');
  assert.deepEqual(I.interceptMessage(f.rt,{recipientId:'a',kind:'garbled-director-message'}),{cleared:true,sourceId:'D33'});
  assert.equal(I.interceptMessage(f.rt,{recipientId:'a',kind:'ordinary'}).cleared,false);
  f.setNow(31000); I.tick(f.rt); assert.equal(I.interceptMessage(f.rt,{recipientId:'a',kind:'garbled-director-message'}).cleared,false);
});

test('D72 clears room fake noise, calms one same-room panicked player and caps Sanity',()=>{
  const f=fixture(),id=f.item('D72'); f.state.players.a.classId='profession-47'; f.state.players.b.sanity=20;
  f.status('room','lab','fake-noise'); f.status('anchor','corner-a','fake-noise',{roomId:'lab'}); f.status('player','b','panic'); f.status('anchor','corner-a','fog');
  const result=I.use(f.rt,'a',id,'player:b');
  assert.equal(result.noiseCleared,2); assert.equal(f.state.players.b.sanity,50); assert.equal(f.state.players.a.sanity,50);
  assert.deepEqual(f.state.statusCleanseItems.statuses.map(x=>x.type),['fog']);
  f.setNow(21000);
  const before=JSON.stringify(f.state);
  assert.throws(()=>I.use(f.rt,'a',id,'player:d'),/connected panicked/);
  assert.equal(JSON.stringify(f.state),before);
});

test('D86 cleanses the cursed current anchor and its typed fire only',()=>{
  const f=fixture(),id=f.item('D86'); f.status('anchor','hall','curse'); f.status('anchor','hall','fire'); f.status('anchor','corner-a','fire');
  const result=I.use(f.rt,'a',id,'anchor:hall');
  assert.equal(result.fireCleared,1); assert.deepEqual(f.state.statusCleanseItems.statuses.map(x=>x.subjectId),['corner-a']);
  f.setNow(21000);
  const before=JSON.stringify(f.state);
  assert.throws(()=>I.use(f.rt,'a',id,'anchor:corner-a'),/current named anchor/);
  assert.equal(JSON.stringify(f.state),before);
});

test('D88 restores full Health, clears every curse, and expires its glow/scent at 30 seconds',()=>{
  const f=fixture(),id=f.item('D88'); f.status('player','a','curse'); f.status('player','a','curse',{durationMs:50000});
  const before=JSON.stringify({uses:f.state.items[id].uses,sanity:f.state.players.a.sanity,health:f.state.players.a.health}); assert.throws(()=>I.use(f.rt,'a',id,'player:b'),/wearer/); assert.equal(JSON.stringify({uses:f.state.items[id].uses,sanity:f.state.players.a.sanity,health:f.state.players.a.health}),before);
  I.use(f.rt,'a',id,'self');
  assert.equal(f.state.players.a.health,100); assert.equal(f.state.statusCleanseItems.statuses.filter(x=>x.type==='curse').length,0);
  assert.equal(I.snapshot(f.rt,'a').effects[0].kind,'glow-scent');
  f.setNow(31000); I.tick(f.rt); assert.equal(I.snapshot(f.rt,'a').effects.length,0);
});

test('D92 emits a canonical rally cue without moving any player and calms the selected teammate',()=>{
  const f=fixture(),id=f.item('D92'); f.status('player','b','panic'); const before=Object.fromEntries(Object.entries(f.state.players).map(([k,p])=>[k,p.nodeRole]));
  const result=I.use(f.rt,'a',id,'player:b');
  assert.equal(result.anchorId,'hall'); assert.equal(f.state.statusCleanseItems.effects[0].kind,'rally-cue');
  assert.deepEqual(Object.fromEntries(Object.entries(f.state.players).map(([k,p])=>[k,p.nodeRole])),before);
  f.setNow(21000); const spent=JSON.stringify({uses:f.state.items[id].uses,sanity:f.state.players.a.sanity});
  assert.throws(()=>I.use(f.rt,'a',id,'player:c'),/panicked player/); assert.equal(JSON.stringify({uses:f.state.items[id].uses,sanity:f.state.players.a.sanity}),spent);
});

test('D98 requires supplied overlay truth and clears only fog/false view at the current anchor',()=>{
  const f=fixture(),id=f.item('D98'); f.status('anchor','hall','fog'); f.status('anchor','hall','fake-view'); f.status('anchor','hall','curse');
  const before=JSON.stringify(f.state);
  assert.throws(()=>I.use(f.rt,'a',id,'anchor:hall'),/No authoritative true overlay/); assert.equal(JSON.stringify(f.state),before);
  f.state.overlayTruth.hall={overlayId:'true-room'};
  I.use(f.rt,'a',id,'anchor:hall');
  assert.deepEqual(f.state.statusCleanseItems.statuses.map(x=>x.type),['curse']);
  assert.deepEqual(I.snapshot(f.rt,'a').effects[0].overlay,{overlayId:'true-room'});
});

test('D120 clears one selected fear/panic and exposes +1 Knowledge only in its phase',()=>{
  const f=fixture(),id=f.item('D120'); f.status('player','a','fear'); f.status('player','a','panic');
  I.use(f.rt,'a',id,'status:panic'); assert.equal(I.knowledgeBonus(f.rt,'a'),1);
  assert.deepEqual(f.state.statusCleanseItems.statuses.filter(x=>x.subjectId==='a').map(x=>x.type),['fear']);
  f.state.phaseId='phase-b'; assert.equal(I.knowledgeBonus(f.rt,'a'),0);
});

test('D146 is pending formation authority; D147/D150 spend only on matching worn statuses',()=>{
  const f=fixture(),id= f.item('D146',{worn:true});
  assert.throws(()=>I.use(f.rt,'a',id,'self'),/No playable/);
  f.state.statusCleanseItems.effects.push({sourceId:'D146',kind:'phase-panic-guard',subjectId:'a',phaseId:f.state.phaseId});
  assert.equal(I.canApplyStatus(f.rt,{subjectId:'a',type:'panic'}),true);
  const bracelet=f.item('D147','a',{worn:true});
  assert.equal(I.beforeIncomingStatus(f.rt,{subjectId:'a',type:'fear',sourceId:'DEV-STIMULUS'}).blocked,false);
  assert.equal(f.state.items[bracelet].uses,2); assert.equal(f.state.players.a.sanity,60);
  const blocked=I.beforeIncomingStatus(f.rt,{subjectId:'a',type:'whisper',sourceId:'DEV-STIMULUS'});
  assert.equal(blocked.blocked,true); assert.equal(f.state.items[bracelet].uses,1); assert.equal(f.state.players.a.sanity,50);
  const cross=f.item('D150','b',{worn:true});
  assert.equal(I.beforeIncomingStatus(f.rt,{subjectId:'b',type:'possession',sourceId:'DEV-STIMULUS'}).blocked,true);
  assert.equal(f.state.items[cross].uses,0); assert.equal(f.state.items[cross].spent,true);
  const unused=f.item('D150','c',{worn:true}); assert.equal(I.beforeIncomingStatus(f.rt,{subjectId:'c',type:'whisper',sourceId:'DEV-STIMULUS'}).blocked,false); assert.equal(f.state.items[unused].uses,1); assert.equal(f.state.players.c.sanity,100);
});

test('D149 clears one selected body status and preserves the others',()=>{
  const f=fixture(),id=f.item('D149'); f.status('player','a','poison'); f.status('player','a','rot');
  assert.equal(I.use(f.rt,'a',id,'status:poison').cleared,'poison');
  assert.deepEqual(f.state.statusCleanseItems.statuses.map(x=>x.type),['rot']);
  f.setNow(21000);
  const before=JSON.stringify(f.state); assert.throws(()=>I.use(f.rt,'a',id,'status:bleed'),/poison, infection, or rot/); assert.equal(JSON.stringify(f.state),before);
});

test('D179 clears one curse in the physical room and leaves unrelated curses alone',()=>{
  const f=fixture(),id=f.item('D179'); f.status('room','lab','curse'); f.status('player','b','curse');
  assert.equal(I.use(f.rt,'a',id,'room').cleared,'curse');
  assert.equal(f.state.statusCleanseItems.statuses.length,1); assert.equal(f.state.statusCleanseItems.statuses[0].subjectId,'b');
  f.setNow(21000); const spent=JSON.stringify({uses:f.state.items[id].uses,sanity:f.state.players.a.sanity}); assert.throws(()=>I.use(f.rt,'a',id,'room'),/no active curse/); assert.equal(JSON.stringify({uses:f.state.items[id].uses,sanity:f.state.players.a.sanity}),spent);
});

test('opaque plans tolerate normal clock advance, reject changed phase/replay, and charge once',()=>{
  const f=fixture(),id=f.item('D149'); f.status('player','a','rot');
  const plan=I.prepare(f.rt,{actorId:'a',itemId:id,target:'status:rot'}); f.setNow(1001);
  I.commit(f.rt,plan); assert.equal(f.state.players.a.sanity,50); assert.equal(f.state.items[id].uses,1);
  assert.throws(()=>I.commit(f.rt,plan),/Invalid, stale, forged, or reused/);
  f.setNow(21001); f.status('player','a','rot'); const stale=I.prepare(f.rt,{actorId:'a',itemId:id,target:'status:rot'}); f.state.phaseId='phase-b';
  const before=JSON.stringify(f.state); assert.throws(()=>I.commit(f.rt,stale),/Invalid, stale, forged, or reused/); assert.equal(JSON.stringify(f.state),before);
});

test('STOP is mutation-free for ticks and blocks status callbacks; snapshots do not mutate',()=>{
  const f=fixture(); f.status('player','a','curse',{durationMs:0}); f.state.lifecycle='STOPPED';
  const before=JSON.stringify(f.state); assert.equal(I.tick(f.rt),0); assert.throws(()=>I.beforeIncomingStatus(f.rt,{subjectId:'a',type:'whisper',sourceId:'DEV-STIMULUS'}),/not running/);
  assert.deepEqual(I.snapshot(f.rt,'a').statuses,[]); assert.equal(JSON.stringify(f.state),before);
});

test('blocked D117 is never exposed as executable content',()=>{
  const f=fixture(),id=f.item('D117');
  assert.throws(()=>I.prepare(f.rt,{actorId:'a',itemId:id,target:'self'}),/No playable item effect/);
  assert.equal(I.IMPLEMENTED.has('D117'),false);
});


test('D72 clears local implicit-anchor noise, preserves explicitly foreign noise and pays before self cap',()=>{
  const f=fixture(),id=f.item('D72'); f.state.players.a.sanity=95;
  f.status('anchor','corner-a','fake-noise');f.status('anchor','hall','fake-noise',{roomId:'elsewhere'});f.status('anchor','hall','fake-noise',{roomId:'lab',metadata:{roomId:'elsewhere'}});f.status('player','a','panic');
  assert.equal(I.use(f.rt,'a',id,'player:a').noiseCleared,1);assert.equal(f.state.players.a.sanity,100);
  assert.equal(f.state.statusCleanseItems.statuses.length,2);assert.equal(f.state.statusCleanseItems.statuses[0].roomId,'elsewhere');
});

test('D33 can clear current garbled status without curse and does not rewrite message history',()=>{
  const f=fixture(),id=f.item('D33');f.state.events.push({type:'message',text:'historic'});
  f.status('player','a','garbled-director-message');const result=I.use(f.rt,'a',id,'self');
  assert.equal(result.garbledCleared,1);assert.equal(result.cleared,null);assert.equal(f.state.events[0].text,'historic');
  assert.equal(I.interceptMessage(f.rt,{recipientId:'a',kind:'garbled-director-message'}).cleared,true);
});

test('live STOP helpers are inert and reset removes temporary effects and invalidates plans',()=>{
  const f=fixture(),comb=f.item('D33'),card=f.item('D120'),soap=f.item('D149');
  f.status('player','a','curse');I.use(f.rt,'a',comb,'self');f.status('player','a','fear');I.use(f.rt,'a',card,'status:fear');
  f.status('player','a','rot');const plan=I.prepare(f.rt,{actorId:'a',itemId:soap,target:'status:rot'});
  f.state.lifecycle='STOPPED';assert.equal(I.interceptMessage(f.rt,{recipientId:'a',kind:'garbled-director-message'}).cleared,false);assert.equal(I.knowledgeBonus(f.rt,'a'),0);
  assert.deepEqual(I.snapshot(f.rt,'a'),{statuses:[],effects:[],knowledge:{}});assert.equal(I.reset(f.rt),true);
  f.state.lifecycle='RUNNING';assert.throws(()=>I.commit(f.rt,plan),/stale/);assert.deepEqual(I.snapshot(f.rt,'a'),{statuses:[],effects:[],knowledge:{}});
});

test('connected downed recipients can be cleansed or calmed without revival; actor must remain alive',()=>{
  for(const [id,type] of [['D08','curse'],['D72','panic'],['D92','panic']]){
    const f=fixture(),item=f.item(id);f.state.players.b.health=0;f.status('player','b',type);
    I.use(f.rt,'a',item,'player:b');assert.equal(f.state.players.b.health,0);assert.equal(f.state.statusCleanseItems.statuses.length,0);
    const g=fixture(),other=g.item(id);g.status('player','b',type);g.state.players.a.health=0;assert.throws(()=>I.use(g.rt,'a',other,'player:b'),/living participant/);
  }
});

test('snapshot hides other participants private statuses and subject effects',()=>{
  const f=fixture();f.status('player','a','curse');f.status('player','b','panic');
  f.state.statusCleanseItems.effects.push({kind:'garbled-message-guard',subjectId:'b',expiresAt:5000});
  assert.deepEqual(I.snapshot(f.rt,'a').statuses.map(x=>x.subjectId),['a']);assert.equal(I.snapshot(f.rt,'a').effects.length,0);
});

test('D72 clears known local player noise, preserving foreign and unknown subjects',()=>{
  const f=fixture(),id=f.item('D72');
  f.state.players.b.health=0; f.state.players.d.connected=false;
  f.state.players.c.roomId='elsewhere';
  f.status('player','a','fake-noise');f.status('player','b','fake-noise');f.status('player','d','fake-noise');
  f.status('player','c','fake-noise'); f.status('player','c','fake-noise',{roomId:'lab'});
  f.status('player','a','fake-noise',{roomId:'elsewhere'});
  f.state.worldEffects.statuses.push({subjectType:'player',subjectId:'unknown',type:'fake-noise',roomId:'lab',sourceId:'unknown'});
  f.status('player','b','panic');
  const result=I.use(f.rt,'a',id,'player:b');
  assert.equal(result.noiseCleared,3);assert.equal(f.state.players.b.health,0);
  assert.equal(f.state.statusCleanseItems.statuses.filter(x=>x.type==='fake-noise').length,3);
  assert.equal(f.state.worldEffects.statuses.length,1);
});
