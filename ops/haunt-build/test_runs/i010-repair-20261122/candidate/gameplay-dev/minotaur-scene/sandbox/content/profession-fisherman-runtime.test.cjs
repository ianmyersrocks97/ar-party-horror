'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {ContentRuntime}=require('./runtime.cjs'),C=require('./catalog.cjs'),Storage=require('./storage.cjs'),Checkpoint=require('./session-checkpoints.cjs'),Actions=require('./profession-action-runtime.cjs'),Web=require('./web-haunts.cjs');
const {layouts}=require('../contract.cjs'),{createSceneServer}=require('../../server.cjs');
function rig(room,tier=1){
 let now=1000,serial=0;const rt=new ContentRuntime({room,layout:Storage.fixture(room),now:()=>now});rt.join('p0');rt.join('p1');
 const command=(type,payload={},actor='p0',commandId=`fisherman-${++serial}`)=>rt.command({actor,commandId,generation:rt.state.generation,type,payload});
 command('class',{classId:'profession-38'});command('profile-level',{level:10});if(tier===2)command('unlock-tier',{tier:2});command('start',{scenarioId:'H1-01.burn-the-darkness'});rt.state.players.p0.sanity=50;
 return {rt,command,setTime:n=>{now=n;},get now(){return now;}};
}
const own=rt=>rt.snapshot('p0').players.p0.fisherman;
const begin=r=>r.command('ability',{target:'self'});
function moveTo(r,id,to){const queue=[[r.rt.state.players[id].nodeRole,[]]],seen=new Set();while(queue.length){const[node,steps]=queue.shift();if(seen.has(node))continue;seen.add(node);if(node===to){for(const nodeRole of steps)r.command('move',{nodeRole},id);return;}for(const[a,b]of r.rt.room.graph.edges){const next=a===node?b:b===node?a:null;if(next)queue.push([next,[...steps,next]]);}}throw Error('No route');}
function entry(rt){return{runtime:rt,opened:1000,tokens:new Map([['a'.repeat(48),{actor:'p0',epoch:1,lastSeen:1000}],['b'.repeat(48),{actor:'p1',epoch:1,lastSeen:1000}]])};}
function webRig(room){const r=rig(room),rt=r.rt;rt.state.scenarioId='H3-01.the-queen';rt.state.extensions={webHauntFixtureId:Web.data.devFixtures.find(f=>f.roomId===room.roomId).fixtureId};Web.start(rt);rt.state.extensions.webHaunts.phase=2;return r;}

for(const room of layouts){
 test(`Fisherman T1/T2 actual ability uses exactly ten seconds once per round: ${room.roomId}`,()=>{
  for(const tier of [1,2]){const r=rig(room,tier);assert.equal(r.rt.state.roundMode,'DEV_FINALE');assert.ok(r.rt.state.roundKey.includes(r.rt.state.id));begin(r);assert.equal(own(r.rt).active,true);assert.throws(()=>begin(r),/already active/);
   r.setTime(10999);assert.equal(own(r.rt).remainingMs,1);assert.equal(r.rt.state.players.p0.sanity,50);r.setTime(11000);assert.equal(own(r.rt).active,false);assert.equal(r.rt.state.players.p0.sanity,tier===1?60:70);assert.equal(own(r.rt).completedThisRound,true);assert.throws(()=>begin(r),/already used this round/);
   r.rt.clearTemporaryEffects();assert.equal(own(r.rt).completedThisRound,true);r.rt.state.extensions={campaign:{roundKey:'next-round'}};r.rt.state.players.p0.sanity=95;begin(r);r.setTime(21000);assert.equal(own(r.rt).completedThisRound,true);assert.equal(r.rt.state.players.p0.sanity,100);assert.equal(r.rt.state.professionFisherman.completed.length,2);
  }
 });
 test(`Fisherman movement, scream, damage and STOP interrupt before boundary credit: ${room.roomId}`,()=>{
  for(const kind of ['movement','scream','damage','death','disconnect','stop'])for(const at of [10999,11000]){const r=rig(room);begin(r);r.setTime(at);
   if(kind==='movement')r.command('move',{nodeRole:'hall-fork'});
   if(kind==='scream')r.command('scream');
   if(kind==='damage')r.command('damage',{kind:'health',amount:20});
   if(kind==='death')r.rt.damage('p0','health',100);
   if(kind==='disconnect')r.rt.disconnect('p0');
   if(kind==='stop')r.command('stop');
   assert.equal(r.rt.state.players.p0.sanity,50,`${kind}@${at}`);assert.equal(r.rt.state.professionFisherman.rests.p0,undefined);assert.equal(r.rt.state.professionFisherman.completed.length,0);
   if(['movement','scream','damage','disconnect'].includes(kind)){if(kind==='disconnect')r.rt.join('p0');begin(r);r.setTime(at+9999);assert.equal(own(r.rt).active,true);r.setTime(at+10000);assert.equal(own(r.rt).completedThisRound,true);assert.equal(r.rt.state.players.p0.sanity,60);}
  }
 });
 test(`Fisherman actual attack interrupts while rejected and unrelated actions preserve rest: ${room.roomId}`,()=>{
  const r=rig(room),item=Object.values(r.rt.state.items).find(x=>x.typeId==='D209');moveTo(r,'p0',item.nodeRole);r.command('acquire',{itemId:item.id});begin(r);r.setTime(11000);r.command('use',{itemId:item.id,target:'boss'});assert.equal(r.rt.state.players.p0.sanity,50);assert.equal(own(r.rt).completedThisRound,false);
  begin(r);r.setTime(12000);assert.throws(()=>r.command('move',{nodeRole:'not-a-node'}),/Forbidden/);assert.throws(()=>r.command('use',{itemId:item.id,target:'bad-target'}),/Item cooling down/);r.command('world',{action:'movement-mode',data:{mode:'running'}});r.command('world',{action:'apply-status',data:{subjectType:'player',subjectId:'p0',type:'panic',durationMs:10000}});r.command('move',{nodeRole:r.rt.state.players.p0.nodeRole});r.command('damage',{kind:'health',amount:20},'p1');
  assert.equal(own(r.rt).active,true);assert.equal(own(r.rt).remainingMs,9000);r.setTime(21000);assert.equal(own(r.rt).completedThisRound,true);assert.equal(r.rt.state.players.p0.sanity,60);
 });
 test(`Fisherman same-tick freeze and same-node reel cannot preserve an attempt: ${room.roomId}`,()=>{
  const r=webRig(room),rt=r.rt,w=rt.state.extensions.webHaunts;moveTo(r,'p0','spine');w.currentMonsterNodeRole='spine';begin(r);w.freezeAttempt={targetId:'p0',targetNodeRole:'spine',startedAt:1000,durationMs:10000};r.setTime(11000);rt.tick();assert.equal(w.participants.p0.status,'FROZEN');assert.equal(rt.state.players.p0.sanity,50);assert.equal(own(rt).active,false);assert.throws(()=>begin(r),/must be free/);
  w.participants.p0.status='FREE';begin(r);r.setTime(12000);r.command('action',{action:'h3-web-reel:p0'},'p1');assert.equal(rt.state.players.p0.nodeRole,'spine');assert.equal(w.participants.p0.status,'WEB_REELED');moveTo(r,'p1','spine');r.command('action',{action:'h3-tap-free:p0'},'p1');r.setTime(22000);assert.equal(own(rt).completedThisRound,false);assert.equal(rt.state.players.p0.sanity,50);begin(r);r.setTime(32000);assert.equal(own(rt).completedThisRound,true);
 });
 test(`Fisherman checkpoint cancels active rest, preserves completed budget and validates bindings: ${room.roomId}`,()=>{
  const r=rig(room,2);begin(r);r.setTime(5000);const record=Checkpoint.pack(entry(r.rt)),before=JSON.stringify(record);assert.equal(Checkpoint.validate(record),record);assert.equal(JSON.stringify(record),before,'validation is pure');
  for(const change of [x=>x.state.professionFisherman.rests.p0.startedAt=x.savedAt+1,x=>x.state.professionFisherman.rests.p0.nodeRole='mouth',x=>x.state.professionFisherman.rests.p0.roundKey='fake',x=>x.state.professionFisherman.completed.push({actorId:'missing',roundKey:'round'})]){const bad=structuredClone(record);change(bad);assert.throws(()=>Checkpoint.validate(bad),/Fisherman/);}
  let now=30000;const restored=Checkpoint.unpack(record,{now:()=>now}).runtime;assert.equal(restored.state.players.p0.sanity,50);assert.deepEqual(restored.state.professionFisherman.rests,{});restored.join('p0');restored.ability('p0','self');now=40000;restored.tick();assert.equal(restored.state.players.p0.sanity,70);
  const spent=Checkpoint.pack(entry(restored)),again=Checkpoint.unpack(spent,{now:()=>50000}).runtime;again.join('p0');assert.equal(own(again).completedThisRound,true);assert.throws(()=>again.ability('p0','self'),/already used/);again.newSession();assert.equal(again.state.professionFisherman,undefined);assert.notEqual(again.state.roundKey,spent.state.roundKey);
 });
 test(`Fisherman private snapshots and round authority fail closed: ${room.roomId}`,()=>{
  const r=rig(room);begin(r);r.rt.state.players.p0.fisherman={active:true,secret:'forged'};
  for(const view of [r.rt.snapshot(),r.rt.snapshot('p1')]){assert.equal(view.professionFisherman,undefined);assert.equal(view.players.p0.fisherman,undefined);assert.equal(view.events.some(e=>e.type.startsWith('profession-fisherman-')),false);}
  assert.equal(own(r.rt).secret,undefined);assert.equal(own(r.rt).active,true);
  for(const authority of [null,{}, {roundKey:''}]){r.rt.state.extensions={campaign:authority};assert.equal(own(r.rt).roundAvailable,false);assert.equal(own(r.rt).active,false);assert.throws(()=>begin(r),/campaign round/);}
  r.rt.state.extensions={campaign:{roundKey:'r1'}};begin(r);r.rt.state.extensions.campaign.roundKey='r2';r.setTime(11000);assert.equal(own(r.rt).completedThisRound,false);assert.equal(r.rt.state.players.p0.sanity,50);
 });
}

test('Fisherman source registration leaves tier3 unavailable and preserves existing Grandfather behavior',()=>{
 const p=C.professions.find(x=>x.id==='profession-38');assert.deepEqual(p.availableTiers,[1,2]);assert.match(p.tiers[0].sourceText,/10 Sanity/);assert.match(p.tiers[1].sourceText,/20 Sanity/);assert.equal(p.tiers[2].status,'PENDING_DEPENDENCY');
 const r=rig(layouts[0]);assert.throws(()=>r.command('unlock-tier',{tier:3}),/before start/);assert.equal(Actions.abilitySpec({classId:'profession-38',professionTier:3}),null);assert.equal(Actions.abilitySpec({classId:'profession-8',professionTier:1}).repeatable,true);
});
test('Fisherman accepted start ledger precedes fallible event or snapshot and retry never restarts',()=>{
 for(const failAt of ['event','snapshot']){const r=rig(layouts[0]),rt=r.rt,original=rt[failAt];let fail=true;rt[failAt]=function(...args){if(fail&&(failAt!=='event'||args[0]==='profession-fisherman-rest-started')){fail=false;throw Error('response failed');}return original.apply(this,args);};
  const cmd={actor:'p0',commandId:`accepted-${failAt}`,generation:rt.state.generation,type:'ability',payload:{target:'self'}};assert.throws(()=>rt.command(cmd),/response failed/);assert.ok(rt.seen.has(`p0:${cmd.commandId}`));assert.equal(rt.state.professionFisherman.rests.p0.startedAt,1000);rt[failAt]=original;r.setTime(4000);rt.command(cmd);assert.equal(own(rt).remainingMs,7000);r.setTime(11000);rt.command(cmd);assert.equal(rt.state.players.p0.sanity,60);assert.equal(rt.state.professionFisherman.completed.length,1);
 }
});
test('Fisherman new session cannot finish abandoned state and backward time cancels rest',()=>{
 const r=rig(layouts[0]);begin(r);r.setTime(500);assert.equal(own(r.rt).active,false);assert.equal(r.rt.state.players.p0.sanity,50);r.setTime(1000);begin(r);const abandoned=r.rt.state;r.rt.newSession();r.setTime(20000);r.rt.tick();assert.equal(abandoned.players.p0.sanity,50);
});
test('Fisherman callback interrupts, stops or replaces the state before another rest completes',()=>{
 for(const room of layouts)for(const action of ['interrupt','stop','reset','new-session']){
  const r=rig(room),rt=r.rt;rt.state.players.p1.classId='profession-38';rt.state.players.p1.professionTier=1;rt.state.players.p1.sanity=50;begin(r);r.command('ability',{target:'self'},'p1');const state=rt.state,original=rt.event;let acted=false;
  rt.event=function(type,actor,data){original.call(this,type,actor,data);if(!acted&&type==='profession-fisherman-rest-completed'&&actor==='p0'){acted=true;if(action==='interrupt')this.move('p1','hall-fork');if(action==='stop')this.stop('p0');if(action==='reset')require('./profession-fisherman.cjs').reset(this.state);if(action==='new-session')this.newSession('H1-01.burn-the-darkness');}};
  r.setTime(11000);rt.tick();assert.equal(acted,true);assert.equal(state.players.p0.sanity,60);assert.equal(state.players.p1.sanity,50,`${room.roomId}/${action}: second actor must still be validated after callback`);
  assert.equal(rt.state.events.some(e=>e.type==='profession-fisherman-rest-completed'&&e.actor==='p1'),false);if(action==='new-session'){assert.equal(rt.state.lifecycle,'READY');assert.equal(rt.state.professionFisherman,undefined);assert.equal(rt.state.events.some(e=>e.type.startsWith('profession-fisherman-')),false);}
 }
});
test('Fisherman callback during capture interruption cannot populate a replacement READY session',()=>{
 for(const room of layouts){const r=webRig(room),rt=r.rt;begin(r);rt.state.extensions.webHaunts.participants.p0.status='FROZEN';const original=rt.event;let replaced=false;rt.event=function(type,actor,data){original.call(this,type,actor,data);if(type==='profession-fisherman-rest-interrupted'&&!replaced){replaced=true;this.newSession('H1-01.burn-the-darkness');}};rt.tick();assert.equal(replaced,true);assert.equal(rt.state.lifecycle,'READY');assert.equal(rt.state.professionFisherman,undefined);assert.deepEqual(rt.state.players,{});assert.equal(rt.state.events.some(e=>e.type.startsWith('profession-fisherman-')),false);}
});
test('Fisherman callback failure keeps exactly-once completions and lets the remaining rest finish later',()=>{
 const r=rig(layouts[0]),rt=r.rt;rt.state.players.p1.classId='profession-38';rt.state.players.p1.professionTier=1;rt.state.players.p1.sanity=50;begin(r);r.command('ability',{target:'self'},'p1');const original=rt.event;let failed=false;rt.event=function(type,...args){if(!failed&&type==='profession-fisherman-rest-completed'){failed=true;throw Error('observer failure');}return original.call(this,type,...args);};r.setTime(11000);assert.throws(()=>rt.tick(),/observer failure/);assert.equal(rt.state.players.p0.sanity,60);assert.equal(rt.state.players.p1.sanity,50);rt.event=original;rt.tick();assert.equal(rt.state.players.p0.sanity,60);assert.equal(rt.state.players.p1.sanity,60);assert.equal(rt.state.professionFisherman.completed.length,2);
});
test('Fisherman actual HTTP only reveals current authenticated viewer and rejects spoofed rest',async t=>{
 const folder=fs.mkdtempSync(path.join(os.tmpdir(),'fisherman-http-')),server=createSceneServer({port:0,sandboxDataRoot:folder});t.after(async()=>{await server.close();fs.rmSync(folder,{recursive:true,force:true});});const base=`http://127.0.0.1:${(await server.whenReady).port}/sandbox/content/api`;
 async function post(url,body,who){const response=await fetch(base+url,{method:'POST',headers:{'content-type':'application/json',...(who?{authorization:`Bearer ${who.token}`,'x-connection-epoch':String(who.epoch)}:{})},body:JSON.stringify(body)});return{status:response.status,body:await response.json()};}
 const run=(await post('/run',{roomId:layouts[0].roomId})).body,a=(await post(`/run/${run.id}/join`,{name:'Patient'})).body,b=(await post(`/run/${run.id}/join`,{name:'Peer'})).body,rt=server.contentManager.runs.get(run.id).runtime;let now=1000;rt.now=()=>now;let serial=0;
 const input=(type,payload,actor=a.actor)=>({actor,commandId:`http-${++serial}`,generation:a.state.generation,type,payload});
 for(const[type,payload]of [['class',{classId:'profession-38'}],['profile-level',{level:10}],['unlock-tier',{tier:2}],['start',{scenarioId:'H1-01.burn-the-darkness'}],['damage',{kind:'sanity',amount:20}],['ability',{target:'self'}]]){const result=await post(`/run/${run.id}/command`,input(type,payload),a);assert.equal(result.status,200,JSON.stringify(result.body));}
 async function view(who,epoch){const response=await fetch(base+`/run/${run.id}/state`,{headers:who?{authorization:`Bearer ${who.token}`,'x-connection-epoch':String(epoch??who.epoch)}:{}});assert.equal(response.status,200);return(await response.json()).state;}
 assert.equal((await view(a)).players[a.actor].fisherman.active,true);for(const state of [await view(),await view(b),await view(a,a.epoch+1)]){assert.equal(state.players[a.actor].fisherman,undefined);assert.equal(state.professionFisherman,undefined);assert.equal(state.events.some(e=>e.type.startsWith('profession-fisherman-')),false);}
 assert.ok((await post(`/run/${run.id}/command`,input('ability',{target:'self'}),b)).status>=400);now=11000;assert.equal((await view(a)).players[a.actor].fisherman.completedThisRound,true);assert.equal(rt.state.players[a.actor].sanity,100);
});
