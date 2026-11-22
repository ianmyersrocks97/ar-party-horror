'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {ContentRuntime}=require('./runtime.cjs'),C=require('./catalog.cjs'),S=require('./storage.cjs'),Tiers=require('./tier-runtime.cjs'),Checkpoint=require('./session-checkpoints.cjs');
const {layouts}=require('../contract.cjs'),{createSceneServer}=require('../../server.cjs');
function rig(room,tier=1){let serial=0,time=1000;const rt=new ContentRuntime({room,layout:S.fixture(room),now:()=>time});rt.join('a');rt.join('b');const command=(type,payload,actor='a',commandId=`programmer-${++serial}`)=>rt.command({actor,commandId,generation:rt.state.generation,type,payload});command('class',{classId:'profession-56'});command('class',{classId:'profession-2'},'b');command('profile-level',{level:10});if(tier===2)command('unlock-tier',{tier:2});assert.throws(()=>command('unlock-tier',{tier:3}),/pending gameplay/);command('start',{scenarioId:'H1-01.burn-the-darkness'});return{rt,command,advance(ms){time+=ms;rt.tick();}};}
function move(r,to,id='a'){const q=[[r.rt.state.players[id].nodeRole,[]]],seen=new Set();while(q.length){const[at,steps]=q.shift();if(seen.has(at))continue;seen.add(at);if(at===to){for(const nodeRole of steps)r.command('move',{nodeRole},id);return;}for(const[a,b]of r.rt.room.graph.edges){const next=a===at?b:b===at?a:null;if(next)q.push([next,[...steps,next]]);}}throw Error('No path');}
function acquire(r,type){const item=Object.values(r.rt.state.items).find(x=>x.typeId===type);assert.ok(item,type);move(r,item.nodeRole);r.command('acquire',{itemId:item.id});return item;}
function pack(rt){return Checkpoint.pack({runtime:rt,tokens:new Map([['a'.repeat(48),{actor:'a',epoch:1,lastSeen:1000}],['b'.repeat(48),{actor:'b',epoch:1,lastSeen:1000}]]),opened:1000});}
for(const room of layouts){
 test(`Programmer actual T1/T2 cause and retry behavior: ${room.roomId}`,()=>{
  for(const tier of [1,2]){const r=rig(room,tier),p=r.rt.state.players.a,expected=tier===1?18:16;
   r.command('damage-cause',{amount:20,cause:'darkness'},'a','one-drain');r.command('damage-cause',{amount:20,cause:'darkness'},'a','one-drain');assert.equal(p.sanity,100-expected);assert.equal(p.health,100);assert.equal(r.rt.state.players.b.sanity,100);
   assert.equal(r.rt.state.events.filter(e=>e.type==='damage'&&e.actor==='a').length,1);
   for(const cause of ['dread','curse']){p.sanity=100;r.command('damage-cause',{amount:20,cause});assert.equal(p.sanity,80);}
   p.sanity=100;r.command('world',{action:'darkness-on',data:{}});r.command('damage',{kind:'sanity',amount:20});assert.equal(p.sanity,80,'ordinary damage while dark is not darkness drain');
   r.command('damage',{kind:'health',amount:20});assert.equal(p.health,80);r.command('damage-cause',{amount:20,cause:'darkness'},'b');assert.equal(r.rt.state.players.b.sanity,82,'Night Owl T1 remains unchanged');
  }
 });
 test(`Programmer source reduction composes with actual Hoodie and fractional drain: ${room.roomId}`,()=>{
  for(const tier of [1,2]){const r=rig(room,tier),p=r.rt.state.players.a,item=acquire(r,'D231');r.command('use',{itemId:item.id,target:'self'});r.command('damage-cause',{amount:20,cause:'darkness'});assert.equal(p.sanity,tier===1?91:92);
   r.advance(30000);p.sanity=100;r.rt.damage('a','sanity',.125,'darkness');assert.ok(Math.abs(p.sanity-(100-.125*(tier===1?.9:.8)))<1e-12);const before=p.sanity;r.rt.damage('a','sanity',0,'darkness');assert.equal(p.sanity,before);
  }
 });
 test(`Programmer checkpoint keeps earned tier and retry; pending T3 rejects: ${room.roomId}`,()=>{
  const r=rig(room,2);r.command('damage-cause',{amount:20,cause:'darkness'},'a','saved-drain');const record=pack(r.rt),restored=Checkpoint.unpack(record,{now:()=>1000}).runtime;restored.join('a');assert.equal(restored.state.players.a.professionTier,2);assert.equal(restored.state.players.a.sanity,84);
  restored.command(JSON.parse(restored.seen.get('a:saved-drain')));assert.equal(restored.state.players.a.sanity,84);restored.damage('a','sanity',20,'darkness');assert.equal(restored.state.players.a.sanity,68);
  const forged=JSON.parse(JSON.stringify(record));forged.state.players.a.professionTier=3;forged.state.players.a.progression.unlockedTiers['profession-56:T3']=3;assert.throws(()=>Checkpoint.validate(forged),/checkpoint tier/);
  restored.stop('a');assert.throws(()=>restored.damage('a','sanity',20,'darkness'),/Terminal/);restored.newSession();assert.deepEqual(restored.state.players,{});
 });
}
test('Programmer registry has exact source tiers and preserves other pending classes',()=>{
 const p=C.professions.find(x=>x.id==='profession-56');assert.deepEqual(p.availableTiers,[1,2]);assert.deepEqual(Tiers.available(p.id),[1,2]);assert.match(p.tiers[0].sourceText,/10%/);assert.match(p.tiers[1].sourceText,/20%/);assert.match(p.tiers[2].sourceText,/10s longer/);assert.equal(p.tiers[2].status,'PENDING_DEPENDENCY');assert.deepEqual(Tiers.available('profession-39'),[1,2]);
});
test('Programmer current-epoch HTTP command uses actor profile and rejects stale/spoofed requests',async t=>{
 const folder=fs.mkdtempSync(path.join(os.tmpdir(),'programmer-http-')),server=createSceneServer({port:0,sandboxDataRoot:folder});t.after(async()=>{await server.close();fs.rmSync(folder,{recursive:true,force:true});});const base=`http://127.0.0.1:${(await server.whenReady).port}/sandbox/content/api`;
 async function post(url,body,who){const response=await fetch(base+url,{method:'POST',headers:{'content-type':'application/json',...(who?{authorization:`Bearer ${who.token}`,'x-connection-epoch':String(who.epoch)}:{})},body:JSON.stringify(body)});return{status:response.status,body:await response.json()};}
 const run=(await post('/run',{roomId:layouts[1].roomId})).body,a=(await post(`/run/${run.id}/join`,{name:'Night shift'})).body,b=(await post(`/run/${run.id}/join`,{name:'Peer'})).body;let serial=0;
 const input=(type,payload,actor=a.actor)=>({actor,commandId:`http-${++serial}`,generation:a.state.generation,type,payload});
 for(const [type,payload]of [['class',{classId:'profession-56'}],['profile-level',{level:10}],['unlock-tier',{tier:2}],['start',{scenarioId:'H1-01.burn-the-darkness'}]]){const result=await post(`/run/${run.id}/command`,input(type,payload),a);assert.equal(result.status,200,JSON.stringify(result.body));}
 const command=input('damage-cause',{amount:20,cause:'darkness'});assert.equal((await post(`/run/${run.id}/command`,command,a)).status,200);assert.equal((await post(`/run/${run.id}/command`,command,a)).status,200);const rt=server.contentManager.runs.get(run.id).runtime;assert.equal(rt.state.players[a.actor].sanity,84);
 for(const [who,cmd]of [[null,input('damage-cause',{amount:20,cause:'darkness'})],[{...a,epoch:a.epoch+1},input('damage-cause',{amount:20,cause:'darkness'})],[b,input('damage-cause',{amount:20,cause:'darkness'})]])assert.ok((await post(`/run/${run.id}/command`,cmd,who)).status>=400);
 assert.equal(rt.state.players[a.actor].sanity,84);assert.equal(rt.state.players[b.actor].sanity,100);
});
