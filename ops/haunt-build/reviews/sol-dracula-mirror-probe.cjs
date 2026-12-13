"use strict";
const test=require('node:test'),assert=require('node:assert/strict');
const R=require('../../../gameplay-dev/minotaur-scene/sandbox/content/dracula-mirror-ritual.cjs'),{layouts}=require('../../../gameplay-dev/minotaur-scene/sandbox/contract.cjs');
function rig(room=layouts[0]){let time=1000;const s={id:'ind-run',generation:1,scenarioId:'H6-01.dracula',phaseId:'phase',lifecycle:'RUNNING',roomId:room.roomId,frameId:room.frameId,roomRevision:room.revision,players:{a:{id:'a',connected:true,health:100,sanity:100,nodeRole:'spine',inventory:['cross','water']},b:{id:'b',connected:true,health:100,sanity:100,nodeRole:'spine',inventory:[]}},items:{cross:{id:'cross',typeId:'D01',owner:'a',uses:2,spent:false,readyAt:0},water:{id:'water',typeId:'D02',owner:'a',uses:2,spent:false,readyAt:0}},monsters:{boss:{id:'boss',species:'dracula',active:true,roomId:room.roomId,nodeRole:'mouth',nextNode:'spine',health:100,targetId:'a'}},objective:{holds:{}}};const rt={state:s,room:structuredClone(room),now:()=>time},spec={ritualId:'ritual',encounterId:'boss',mirrorId:'mirror',kind:'mirror',simulated:true,roomId:room.roomId,anchorRole:'spine'};const fixture=R.createFixture(rt,spec);R.setup(rt,fixture);return {rt,s,spec,fixture,set:t=>time=t,hold(){return s.objective.holds.a={actor:'a',role:'dracula-mirror-vertical',nodeRole:'spine',holdId:'h',seq:1,startedAt:time,lastAt:time};}};}
const waterArgs={actorId:'a',itemId:'water',mirrorId:'mirror',commandId:'w'};
const crossArgs={actorId:'a',itemId:'cross',mirrorId:'mirror',commandId:'c',holdId:'h',seq:1};
const water=x=>R.commitHolyWater(x.rt,R.prepareHolyWater(x.rt,waterArgs));
function cross(x){const h=x.hold(),token=R.beginCrucifix(x.rt,crossArgs);for(const t of[2000,2999]){x.set(t);h.lastAt=t;assert.equal(R.observeCrucifix(x.rt,token),true);}assert.equal(R.confirmCrucifix(x.rt,token),null);x.set(3000);h.lastAt=3000;return {token,receipt:R.confirmCrucifix(x.rt,token)};}
for(const room of layouts){
 test('ordinary exact costs/lease/hold and no active curse, same actor reverse order: '+room.roomId,()=>{
  for(const reverse of[false,true]){const x=rig(room);if(!reverse)water(x);const c=cross(x);if(reverse)water(x);const out=R.finishIfReady(x.rt);assert.equal(out.type,'DRACULA_MIRROR_BANISHED');assert.equal(R.finishIfReady(x.rt),out);assert.equal(R.confirmCrucifix(x.rt,c.token),c.receipt);assert.equal(x.s.players.a.sanity,70);assert.equal(x.s.items.cross.uses,1);assert.equal(x.s.items.water.uses,1);assert.equal(x.s.items.cross.readyAt,33000);assert.equal(x.s.items.water.readyAt,reverse?23000:21000);}
 });
 test('legitimate same-identity Dracula movement and combat metadata preserve ritual: '+room.roomId,()=>{
  const outcomes=[];for(const [label,mutate]of[['movement',m=>m.nodeRole='spine'],['next-intent',m=>m.nextNode='hall-fork'],['hunt-target',m=>m.targetId='b'],['nonlethal-health',m=>m.health=90]]){const x=rig(room);water(x);mutate(x.s.monsters.boss);let error;try{cross(x);R.finishIfReady(x.rt);}catch(e){error=e.message;}outcomes.push({label,completed:x.s.draculaMirrorOutcome?.type,error,waterUses:x.s.items.water.uses,sanity:x.s.players.a.sanity});}assert.ok(outcomes.every(x=>x.completed==='DRACULA_MIRROR_BANISHED'),JSON.stringify(outcomes));
 });
 test('native hold provenance rejects future start, lastAt before start, negative times and nonpositive sequence: '+room.roomId,()=>{
  const outcomes=[];for(const [label,mutate]of[['future-start',h=>h.startedAt=2000],['negative-start',h=>h.startedAt=-1],['negative-seq',h=>h.seq=-1],['zero-seq',h=>h.seq=0]]){const x=rig(room),h=x.hold();mutate(h);let cast,error;try{cast=R.beginCrucifix(x.rt,{...crossArgs,seq:h.seq});}catch(e){error=e.message;}outcomes.push({label,accepted:!!cast,error});}assert.ok(outcomes.every(x=>!x.accepted),JSON.stringify(outcomes));
 });
 test('future native start cannot produce a paid one-second actual hold: '+room.roomId,()=>{
  const x=rig(room),h=x.hold();h.startedAt=2000;let token;try{token=R.beginCrucifix(x.rt,crossArgs);}catch{return;}x.set(2000);h.lastAt=2000;R.observeCrucifix(x.rt,token);x.set(3000);h.lastAt=3000;let out;try{out=R.confirmCrucifix(x.rt,token);}catch{}assert.equal(out,undefined,JSON.stringify({out,sourceElapsed:3000-h.startedAt,uses:x.s.items.cross.uses,sanity:x.s.players.a.sanity}));
 });
 test('current authority and canonical fixture matrix rejects before water payment: '+room.roomId,()=>{
  for(const mutate of[x=>x.s.generation++,x=>x.s.id+='new',x=>x.s.lifecycle='STOPPED',x=>x.s.phaseId='new',x=>x.s.monsters.boss.active=false,x=>x.s.monsters.boss={...x.s.monsters.boss},x=>x.s.players.a={...x.s.players.a},x=>x.s.items.water={...x.s.items.water},x=>x.s.players.a.physicalRoomId='foreign',x=>x.spec.mirrorId='other',x=>x.rt.room.anchors[0].position[0]+=.1,x=>R.reset(x.rt)]){const x=rig(room),p=R.prepareHolyWater(x.rt,waterArgs),a=x.s.players.a,i=x.s.items.water;let once=false;x.rt.now=()=>{if(!once){once=true;mutate(x);}return 1001;};assert.throws(()=>R.commitHolyWater(x.rt,p));assert.equal(a.sanity,100);assert.equal(i.uses,2);}
 });
 test('final current context rejects mutation without stale debit or outcome: '+room.roomId,()=>{
  for(const mutate of[x=>x.s.generation++,x=>x.s.phaseId='other',x=>R.reset(x.rt),x=>x.s.objective.holds.a={...x.s.objective.holds.a},x=>x.s.players.a.connected=false,x=>Object.freeze(x.s.items.cross)]){const x=rig(room);water(x);const h=x.hold(),token=R.beginCrucifix(x.rt,crossArgs);x.set(2000);h.lastAt=2000;assert.equal(R.observeCrucifix(x.rt,token),true);h.lastAt=3000;let once=false;x.rt.now=()=>{if(!once){once=true;mutate(x);}return 3000;};assert.throws(()=>R.confirmCrucifix(x.rt,token));assert.equal(x.s.items.cross.uses,2);assert.equal(x.s.players.a.sanity,90);assert.equal(x.s.draculaMirrorOutcome,undefined);}
 });
 test('ordinary advancing clocks, unsafe/backward clocks, reset/foreign/copy/replay/restore: '+room.roomId,()=>{
  let x=rig(room),time=1000;x.rt.now=()=>time++;const p=R.prepareHolyWater(x.rt,waterArgs),receipt=R.commitHolyWater(x.rt,p);assert.equal(receipt.at,1001);assert.equal(R.commitHolyWater(x.rt,p),receipt);assert.equal(x.s.items.water.uses,1);assert.throws(()=>R.commitHolyWater(x.rt,{...p}));const y=rig(room);assert.throws(()=>R.commitHolyWater(y.rt,p));R.reset(x.rt);assert.throws(()=>R.commitHolyWater(x.rt,p));assert.equal(R.snapshot(x.rt),null);
  for(const bad of[-1,NaN,Infinity,Number.MAX_SAFE_INTEGER]){x=rig(room);x.rt.now=()=>bad;assert.throws(()=>water(x));assert.equal(x.s.items.water.uses,2);}
  x=rig(room);const plan=R.prepareHolyWater(x.rt,waterArgs);x.set(999);assert.throws(()=>R.commitHolyWater(x.rt,plan));assert.equal(x.s.items.water.uses,2);x=rig(room);water(x);x.rt.state=structuredClone(x.s);assert.equal(R.snapshot(x.rt),null);assert.throws(()=>R.finishIfReady(x.rt));
 });
}

for(const room of layouts){
 test('complete fixture target predicate and safe resource matrix: '+room.roomId,()=>{
  for(const mutate of[x=>x.s.monsters.boss.species='demon',x=>x.s.monsters.boss.active=false,x=>x.s.monsters.boss.roomId='foreign',x=>x.s.monsters.boss.physicalRoomId='foreign',x=>x.spec.kind='door',x=>x.spec.simulated=false,x=>x.spec.anchorRole='missing',x=>x.rt.room.placements.spine='mouth',x=>x.s.roomRevision++,x=>x.s.scenarioId='other']){const x=rig(room);mutate(x);assert.throws(()=>water(x));assert.equal(x.s.items.water.uses,2);assert.equal(x.s.players.a.sanity,100);}
  for(const mutate of[x=>x.s.items.water.uses=0,x=>x.s.items.water.spent=true,x=>x.s.items.water.readyAt=1001,x=>x.s.items.water.owner='b',x=>x.s.players.a.inventory=[],x=>x.s.players.a.sanity=9,x=>Object.freeze(x.s.items.water),x=>Object.defineProperty(x.s.players.a,'sanity',{value:100,writable:false})]){const x=rig(room);mutate(x);const uses=x.s.items.water.uses,sanity=x.s.players.a.sanity;assert.throws(()=>water(x));assert.equal(x.s.items.water.uses,uses);assert.equal(x.s.players.a.sanity,sanity);}
 });
 test('reentrant reset/nested operation clock and exact lease boundaries remain safe: '+room.roomId,()=>{
  for(const action of['reset','nested-water']){const x=rig(room),p=R.prepareHolyWater(x.rt,waterArgs);let once=false;x.rt.now=()=>{if(!once){once=true;if(action==='reset')R.reset(x.rt);else R.commitHolyWater(x.rt,p);}return 1001;};assert.throws(()=>R.commitHolyWater(x.rt,p));assert.equal(x.s.items.water.uses,action==='reset'?2:1);assert.equal(x.s.players.a.sanity,action==='reset'?100:90);}
  for(const gap of[1499,1500]){const x=rig(room),h=x.hold(),token=R.beginCrucifix(x.rt,crossArgs);x.set(1000+gap);assert.equal(R.observeCrucifix(x.rt,token),gap===1499);if(gap===1500){h.lastAt=2500;assert.equal(R.observeCrucifix(x.rt,token),false);assert.throws(()=>R.confirmCrucifix(x.rt,token));assert.equal(x.s.items.cross.uses,2);}}
  const x=rig(room);water(x);cross(x);const state=x.s;let once=false;x.rt.now=()=>{if(!once){once=true;R.reset(x.rt);}return 3001;};assert.throws(()=>R.finishIfReady(x.rt));assert.equal(state.draculaMirrorOutcome,undefined);assert.equal(state.items.water.uses,1);assert.equal(state.items.cross.uses,1);
 });
}

for(const room of layouts)test('observed authority transition permanently revokes old plans and paid contribution: '+room.roomId,()=>{
 const results=[];
 for(const kind of['phase','generation','state-id','target-replacement']){const x=rig(room),p=R.prepareHolyWater(x.rt,waterArgs),oldBoss=x.s.monsters.boss,oldPhase=x.s.phaseId,oldGeneration=x.s.generation,oldId=x.s.id;
  if(kind==='phase')x.s.phaseId='other';if(kind==='generation')x.s.generation++;if(kind==='state-id')x.s.id='other';if(kind==='target-replacement')x.s.monsters.boss={...oldBoss};
  assert.throws(()=>R.commitHolyWater(x.rt,p));x.s.phaseId=oldPhase;x.s.generation=oldGeneration;x.s.id=oldId;x.s.monsters.boss=oldBoss;
  let rejected=false;try{R.commitHolyWater(x.rt,p);}catch{rejected=true;}results.push({kind,rejected,uses:x.s.items.water.uses});
 }
 const y=rig(room);water(y);y.s.phaseId='other';assert.throws(()=>R.finishIfReady(y.rt));y.s.phaseId='phase';let oldWaterCombined=false;try{cross(y);oldWaterCombined=!!R.finishIfReady(y.rt);}catch{}results.push({kind:'paid-water-crosses-observed-phase',rejected:!oldWaterCombined,uses:y.s.items.water.uses});
 assert.ok(results.every(x=>x.rejected),JSON.stringify(results));
});
