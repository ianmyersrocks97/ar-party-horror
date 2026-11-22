'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {ContentRuntime}=require('./runtime.cjs'),Storage=require('./storage.cjs'),Tiers=require('./tier-runtime.cjs'),Checkpoint=require('./session-checkpoints.cjs'),World=require('./world-runtime.cjs');
const {layouts}=require('../contract.cjs'),{createSceneServer}=require('../../server.cjs');
function rig(room,tier=2){
 let now=1000,serial=0;const rt=new ContentRuntime({room,layout:Storage.fixture(room),now:()=>now});rt.join('a','Hunter');rt.join('b','Peer');rt.choose('a','profession-39');
 const command=(type,payload,actor='a',commandId=`hunter-${++serial}`)=>rt.command({actor,commandId,generation:rt.state.generation,type,payload});
 command('profile-level',{level:10});if(tier===2)command('unlock-tier',{tier:2});assert.throws(()=>command('unlock-tier',{tier:3}),/pending gameplay dependencies/);command('start',{scenarioId:'H1-01.burn-the-darkness'});
 const fixture=()=>command('world',{action:'monster-fixture',data:{monsterId:'dev-haunt',kind:'normal',species:'minotaur',nodeRole:'hall-fork',previousNode:'hall',nextNode:'spine'}});
 const cross=(nodeRole='spine',nextNode='mouth',id)=>command('world',{action:'monster-cross',data:{monsterId:'dev-haunt',anchorId:nodeRole,nodeRole,nextNode}},'a',id);
 return {rt,command,fixture,cross,setTime:n=>{now=n;}};
}
function own(rt){return rt.snapshot('a').players.a.hunterTrail;}
function entry(rt){return {runtime:rt,opened:1000,tokens:new Map([['a'.repeat(48),{actor:'a',epoch:1,lastSeen:1000}],['b'.repeat(48),{actor:'b',epoch:1,lastSeen:1000}]])};}
for(const room of layouts){
 test(`Hunter actual accepted departures, incoming direction and exact T1/T2 expiry: ${room.roomId}`,()=>{
  assert.deepEqual(Tiers.available('profession-39'),[1,2]);
  for(const tier of [1,2]){
   const r=rig(room,tier),{rt}=r;r.fixture();assert.deepEqual(own(rt).marks,[],'fixture placement is not a departure');r.cross('spine','mouth','departure-once');
   const mark=own(rt).marks[0];assert.equal(mark.nodeRole,'hall-fork');assert.equal(mark.expiresAt,tier===1?11000:21000);assert.equal(mark.cameFrom,tier===1?undefined:'hall');assert.equal(mark.nextNode,undefined);
   r.setTime(5000);r.cross('spine','mouth','departure-once');assert.equal(own(rt).marks[0].expiresAt,mark.expiresAt,'command retry cannot extend expiry');
   r.setTime(mark.expiresAt-1);assert.equal(own(rt).marks.length,1);r.setTime(mark.expiresAt);assert.deepEqual(own(rt).marks,[]);
   const time=mark.expiresAt+1000;r.setTime(time);r.cross('mouth','spine');assert.equal(own(rt).marks[0].nodeRole,'spine');assert.equal(own(rt).marks[0].cameFrom,tier===1?undefined:'hall-fork');assert.equal(own(rt).marks[0].expiresAt,time+(tier===1?10000:20000));
   assert.equal(own(rt).marks.length,1,'only latest accepted departure for a monster');
  }
 });
 test(`Hunter failed/warded crossings and public snapshots preserve private authority: ${room.roomId}`,()=>{
  const r=rig(room),{rt}=r;r.fixture();assert.throws(()=>r.cross('mouth','spine'),/adjacent/);assert.deepEqual(own(rt).marks,[]);
  rt.state.wardItemsI004.effects.push({sourceId:'D78',operation:'threshold_monster_ward',anchorId:'spine',roomId:room.roomId});r.cross();assert.deepEqual(own(rt).marks,[]);assert.equal(rt.state.monsters['dev-haunt'].nodeRole,'hall-fork');
  rt.state.wardItemsI004.effects=[];World.crossMonster(rt,'dev-haunt','spine','spine','mouth');assert.equal(own(rt).marks[0].nodeRole,'hall-fork','core crossing records the departure, including trusted noncommand callers');
  const saved=JSON.stringify(rt.state.professionTracking);rt.state.players.a.hunterTrail={available:true,marks:[{nodeRole:'fake'}]};
  for(const view of [rt.snapshot(),rt.snapshot('b')]){assert.equal(view.professionTracking,undefined);assert.equal(view.players.a.hunterTrail,undefined);assert.equal(JSON.stringify(view.events).includes('hunterTrail'),false);}
  assert.equal(own(rt).marks[0].nodeRole,'hall-fork');assert.equal(JSON.stringify(rt.state.professionTracking),saved);
  rt.disconnect('a');assert.equal(own(rt).available,false);rt.join('a');assert.equal(own(rt).marks[0].expiresAt,21000);rt.state.players.a.health=0;assert.equal(own(rt).available,false);
 });
 test(`Hunter checkpoint restores absolute expiry, rejects altered context and clears STOP: ${room.roomId}`,()=>{
  const r=rig(room),{rt}=r;r.fixture();r.cross();const record=Checkpoint.pack(entry(rt));
  assert.doesNotThrow(()=>Checkpoint.validate(record));
  for(const change of [x=>{x.state.professionTracking.entries['dev-haunt'].expiresAtT2++;},x=>{x.state.professionTracking.stateId='different';},x=>{x.state.professionTracking.scenarioId='different';},x=>{x.state.professionTracking.entries['dev-haunt'].departedAt=x.savedAt+1;}]){const bad=structuredClone(record);change(bad);assert.throws(()=>Checkpoint.validate(bad),/Hunter tracking checkpoint/);}
  let now=5000;const restored=Checkpoint.unpack(record,{now:()=>now}).runtime;assert.equal(restored.snapshot('a').players.a.hunterTrail.available,false);restored.join('a');assert.equal(own(restored).marks[0].expiresAt,21000);assert.equal(own(restored).marks[0].remainingMs,16000);
  now=21000;assert.deepEqual(own(restored).marks,[]);restored.stop('a');assert.equal(own(restored).available,false);assert.deepEqual(restored.state.professionTracking.entries,{});restored.newSession();assert.equal(restored.state.professionTracking,undefined);
 });
}
test('HTTP Hunter trail belongs only to the current authenticated viewer epoch',async t=>{
 const folder=fs.mkdtempSync(path.join(os.tmpdir(),'hunter-http-')),server=createSceneServer({port:0,sandboxDataRoot:folder});t.after(async()=>{await server.close();fs.rmSync(folder,{recursive:true,force:true});});const base=`http://127.0.0.1:${(await server.whenReady).port}/sandbox/content/api`;
 async function post(url,body){const r=await fetch(base+url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});assert.ok(r.ok,await r.clone().text());return r.json();}
 const run=await post('/run',{roomId:layouts[0].roomId}),a=await post(`/run/${run.id}/join`,{name:'Hunter'}),b=await post(`/run/${run.id}/join`,{name:'Peer'}),rt=server.contentManager.runs.get(run.id).runtime;rt.now=()=>1000;rt.choose(a.actor,'profession-39');Tiers.configure(rt,a.actor,10);Tiers.unlock(rt,a.actor,2);rt.start(a.actor,'H1-01.burn-the-darkness');
 rt.command({actor:a.actor,commandId:'cross-http',generation:rt.state.generation,type:'world',payload:{action:'monster-cross',data:{monsterId:'dev-haunt',anchorId:'spine',nodeRole:'spine',nextNode:'mouth'}}});
 async function view(who,epoch){const r=await fetch(base+`/run/${run.id}/state`,{headers:who?{authorization:`Bearer ${who.token}`,'x-connection-epoch':String(epoch??who.epoch)}:{}});assert.equal(r.status,200);return(await r.json()).state;}
 assert.equal((await view(a)).players[a.actor].hunterTrail.marks[0].nodeRole,'mouth');rt.state.players[a.actor].hunterTrail={available:true,marks:[{nodeRole:'forged'}]};
 for(const shown of [await view(),await view(b),await view(a,a.epoch+1)]){assert.equal(shown.players[a.actor].hunterTrail,undefined);assert.equal(shown.professionTracking,undefined);}
 assert.equal((await view(a)).players[a.actor].hunterTrail.marks[0].nodeRole,'mouth');
});
