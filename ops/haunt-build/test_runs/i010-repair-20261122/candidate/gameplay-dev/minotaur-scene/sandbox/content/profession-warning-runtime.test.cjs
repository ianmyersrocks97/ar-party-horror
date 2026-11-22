'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {ContentRuntime}=require('./runtime.cjs'),S=require('./storage.cjs'),Tiers=require('./tier-runtime.cjs'),Checkpoint=require('./session-checkpoints.cjs');
const {layouts}=require('../contract.cjs'),{createSceneServer}=require('../../server.cjs');
function rig(room,tier=3){let serial=0;const rt=new ContentRuntime({room,layout:S.fixture(room),now:()=>1000});rt.join('a');rt.join('b');rt.choose('a','profession-5');rt.choose('b','profession-26');const command=(type,payload,actor='a')=>rt.command({actor,commandId:`tattoo-${++serial}`,generation:rt.state.generation,type,payload});command('profile-level',{level:10});for(let n=2;n<=tier;n++)command('unlock-tier',{tier:n});command('start',{scenarioId:'H1-01.burn-the-darkness'});return{rt,command};}
function monster(r,nodeRole,previousNode,nextNode){r.command('world',{action:'monster-fixture',data:{monsterId:'dev-haunt',kind:'normal',species:'minotaur',nodeRole,previousNode,nextNode}});}
function move(r,to){const q=[[r.rt.state.players.a.nodeRole,[]]],seen=new Set();while(q.length){const[at,steps]=q.shift();if(seen.has(at))continue;seen.add(at);if(at===to){for(const nodeRole of steps)r.command('move',{nodeRole});return;}for(const[a,b]of r.rt.room.graph.edges){const n=a===at?b:b===at?a:null;if(n)q.push([n,[...steps,n]]);}}throw Error('No path');}
for(const room of layouts){
 test(`Tattoo T3 real unlock, thirty damage pool and live private proximity: ${room.roomId}`,()=>{
  assert.deepEqual(Tiers.available('profession-5'),[1,2,3]);const r=rig(room),{rt}=r,p=rt.state.players.a;assert.equal(p.professionTier,3);assert.equal(p.tattooPool,30);
  r.command('damage',{kind:'health',amount:20});assert.equal(p.health,100);assert.equal(p.tattooPool,10);
  r.command('damage',{kind:'health',amount:20});assert.equal(p.health,90);assert.equal(p.tattooPool,0);
  r.command('damage',{kind:'health',amount:20});assert.equal(p.health,70);assert.equal(p.tattooPool,0);
  monster(r,'hall','corner-a','hall-fork');assert.deepEqual(rt.snapshot('a').players.a.tattooWarning,{available:true,warning:true});
  r.command('world',{action:'monster-cross',data:{monsterId:'dev-haunt',anchorId:'hall-fork',nodeRole:'hall-fork',nextNode:'spine'}});assert.equal(rt.snapshot('a').players.a.tattooWarning.warning,true);
  r.command('world',{action:'monster-cross',data:{monsterId:'dev-haunt',anchorId:'spine',nodeRole:'spine',nextNode:'mouth'}});assert.equal(rt.snapshot('a').players.a.tattooWarning.warning,false);
  const worldBefore=JSON.stringify(rt.state.worldEffects);rt.snapshot('a');assert.equal(JSON.stringify(rt.state.worldEffects),worldBefore,'warning does not create scent or change tracking');
  r.command('move',{nodeRole:'hall-fork'});assert.equal(rt.snapshot('a').players.a.tattooWarning.warning,true);
  for(const view of [rt.snapshot('b'),rt.snapshot()])assert.equal(view.players.a.tattooWarning,undefined);
  assert.equal(rt.state.players.a.tattooWarning,undefined,'projection is not stored as authority');
  const peach=Object.values(rt.state.items).find(x=>x.typeId==='D88');move(r,peach.nodeRole);r.command('acquire',{itemId:peach.id});r.command('use',{itemId:peach.id,target:'self'});assert.equal(rt.snapshot('a').players.a.world.glowing,true,'existing peach glow remains its own effect');assert.equal(p.tattooPool,0,'healing never refills first-damage pool');
 });
 test(`Tattoo warning follows restored position, reconnect and STOP without renewing ink: ${room.roomId}`,()=>{
  const r=rig(room),{rt}=r;r.command('damage',{kind:'health',amount:20});monster(r,'hall-fork','hall','spine');
  const record=Checkpoint.pack({runtime:rt,tokens:new Map([['a'.repeat(48),{actor:'a',epoch:1,lastSeen:1000}],['b'.repeat(48),{actor:'b',epoch:1,lastSeen:1000}]]),opened:1000}),restored=Checkpoint.unpack(record,{now:()=>1000}).runtime;
  restored.join('a');assert.equal(restored.state.players.a.tattooPool,10);assert.equal(restored.snapshot('a').players.a.tattooWarning.warning,true);
  restored.disconnect('a');assert.deepEqual(restored.snapshot('a').players.a.tattooWarning,{available:false,warning:false});restored.join('a');assert.equal(restored.snapshot('a').players.a.tattooWarning.warning,true);assert.equal(restored.state.players.a.tattooPool,10);
  restored.stop('a');assert.deepEqual(restored.snapshot('a').players.a.tattooWarning,{available:false,warning:false});assert.equal(restored.state.players.a.tattooPool,10);
  restored.newSession();assert.deepEqual(restored.state.players,{});const fresh=rig(room);assert.equal(fresh.rt.state.players.a.tattooPool,30);
 });
}
test('Tattoo lower tiers keep their prior pools and no monster warning',()=>{
 for(const tier of [1,2]){const{rt,command}=rig(layouts[0],tier);assert.equal(rt.state.players.a.tattooPool,tier*10);assert.deepEqual(rt.snapshot('a').players.a.tattooWarning,{available:false,warning:false});command('damage',{kind:'health',amount:20});assert.equal(rt.state.players.a.health,tier===1?90:100);}
});
test('HTTP tattoo projection is limited to the current authenticated viewer epoch',async t=>{
 const folder=fs.mkdtempSync(path.join(os.tmpdir(),'tattoo-http-')),server=createSceneServer({port:0,sandboxDataRoot:folder});t.after(async()=>{await server.close();fs.rmSync(folder,{recursive:true,force:true});});const base=`http://127.0.0.1:${(await server.whenReady).port}/sandbox/content/api`;
 async function post(url,body){const r=await fetch(base+url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});assert.ok(r.ok,await r.clone().text());return r.json();}
 const run=await post('/run',{roomId:layouts[0].roomId}),a=await post(`/run/${run.id}/join`,{name:'Ink'}),b=await post(`/run/${run.id}/join`,{name:'Peer'}),rt=server.contentManager.runs.get(run.id).runtime;
 rt.choose(a.actor,'profession-5');Tiers.configure(rt,a.actor,10);Tiers.unlock(rt,a.actor,2);Tiers.unlock(rt,a.actor,3);rt.start(a.actor,'H1-01.burn-the-darkness');
 async function view(who,epoch){const r=await fetch(base+`/run/${run.id}/state`,{headers:who?{authorization:`Bearer ${who.token}`,'x-connection-epoch':String(epoch??who.epoch)}:{}});assert.equal(r.status,200);return(await r.json()).state;}
 assert.deepEqual((await view(a)).players[a.actor].tattooWarning,{available:true,warning:false});
 rt.state.players[a.actor].tattooWarning={available:true,warning:true,monsterId:'forged'};
 for(const shown of [await view(),await view(b),await view(a,a.epoch+1)])assert.equal(shown.players[a.actor].tattooWarning,undefined);
 assert.deepEqual((await view(a)).players[a.actor].tattooWarning,{available:true,warning:false});assert.ok(rt.state.events.every(e=>e.tattooWarning===undefined));
});
