'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {ContentRuntime}=require('./runtime.cjs'),C=require('./catalog.cjs'),S=require('./storage.cjs'),Checkpoint=require('./session-checkpoints.cjs');
const Professions=require('./professions.cjs'),{layouts}=require('../contract.cjs'),{createSceneServer}=require('../../server.cjs');
function rig(room){let time=1000,seq=0;const rt=new ContentRuntime({room,layout:S.fixture(room),now:()=>time});rt.join('a');rt.join('b');rt.choose('a','profession-26');rt.choose('b','profession-26');rt.start('a','H1-01.burn-the-darkness');return{rt,advance(ms){time+=ms;rt.tick();},command(type,payload,actor='a',commandId=`truth-${++seq}`){return rt.command({actor,commandId,generation:rt.state.generation,type,payload});}};}
function move(r,to,id='a'){const queue=[[r.rt.state.players[id].nodeRole,[]]],seen=new Set();while(queue.length){const [at,steps]=queue.shift();if(seen.has(at))continue;seen.add(at);if(at===to){for(const nodeRole of steps)r.command('move',{nodeRole},id);return;}for(const [a,b] of r.rt.room.graph.edges){const next=a===at?b:b===at?a:null;if(next)queue.push([next,[...steps,next]]);}}throw Error('No path');}
function acquire(r,type){const item=Object.values(r.rt.state.items).find(x=>x.typeId===type);assert.ok(item,type);move(r,item.nodeRole);r.command('acquire',{itemId:item.id});return item;}
function checkpoint(rt){return Checkpoint.pack({runtime:rt,tokens:new Map([['a'.repeat(48),{actor:'a',epoch:1,lastSeen:1000}],['b'.repeat(48),{actor:'b',epoch:1,lastSeen:1000}]]),opened:1000});}
function resources(rt,item){return JSON.stringify({sanity:rt.state.players.a.sanity,uses:item.uses,spent:item.spent,readyAt:item.readyAt});}
for(const room of layouts){
 test(`D48 actual command pays once, projects privately and invalidates changed movement: ${room.roomId}`,()=>{
  const r=rig(room),rt=r.rt,item=acquire(r,'D48'),p=rt.state.players.a;
  const before=resources(rt,item);assert.throws(()=>r.command('use',{itemId:item.id,target:'monster:missing'}),/Unknown monster/);assert.equal(resources(rt,item),before);
  r.command('use',{itemId:item.id,target:'monster:dev-haunt'},'a','read-once');r.command('use',{itemId:item.id,target:'monster:dev-haunt'},'a','read-once');
  assert.equal(p.sanity,90);assert.equal(item.uses,0);assert.equal(item.readyAt,16000);
  const own=rt.snapshot('a');assert.deepEqual(own.players.a.truthReveal.lastResult.value,{monsterId:'dev-haunt',nodeRole:'spine'});assert.equal(own.truthRevealItems,undefined);
  for(const view of [rt.snapshot('b'),rt.snapshot()])assert.equal(view.players.a.truthReveal,undefined);
  const events=rt.state.events.filter(x=>x.type==='truth-reveal-item-used');assert.equal(events.length,1);assert.equal(events[0].value,undefined);assert.equal(events[0].nodeRole,undefined);
  r.command('world',{action:'monster-cross',data:{monsterId:'dev-haunt',anchorId:'spine',nodeRole:'spine',nextNode:'mouth'}});
  assert.equal(rt.snapshot('a').players.a.truthReveal.lastResult,null);assert.equal(p.sanity,90);
 });
 test(`D52 reads current objective, restores after cost and never damages: ${room.roomId}`,()=>{
  const r=rig(room),rt=r.rt,item=acquire(r,'D52'),p=rt.state.players.a;p.sanity=55;
  const hint=Professions.objectiveHint(rt),damage=JSON.stringify(rt.state.effects.damageWindow);
  r.command('use',{itemId:item.id,target:'self'},'a','read-once');r.command('use',{itemId:item.id,target:'self'},'a','read-once');
  assert.equal(p.sanity,55);assert.equal(item.uses,1);assert.equal(item.readyAt,16000);
  assert.deepEqual(rt.snapshot('a').players.a.truthReveal.lastResult.value,{hint,sanityRestored:10});assert.equal(JSON.stringify(rt.state.effects.damageWindow),damage);
  const before=resources(rt,item);assert.throws(()=>r.command('use',{itemId:item.id,target:'self'}),/cooling/);assert.equal(resources(rt,item),before);
  r.advance(15000);p.sanity=100;r.command('use',{itemId:item.id,target:'self'});assert.equal(p.sanity,100);assert.equal(item.uses,0);
 });
 test(`truth results survive validated checkpoint, STOP clears without refund, replay resets: ${room.roomId}`,()=>{
  const r=rig(room),rt=r.rt,item=acquire(r,'D52');r.command('use',{itemId:item.id,target:'self'},'a','saved-use');
  const record=checkpoint(rt),malformed=JSON.parse(JSON.stringify(record));malformed.state.truthRevealItems.privateResults.a.kind='truth_test_visible_target';assert.throws(()=>Checkpoint.validate(malformed),/truth\/reveal result/);
  const restored=Checkpoint.unpack(record,{now:()=>1000}).runtime;restored.join('a');assert.ok(restored.snapshot('a').players.a.truthReveal.lastResult.value.hint);assert.equal(restored.state.items[item.id].uses,1);
  restored.command(JSON.parse(restored.seen.get('a:saved-use')));assert.equal(restored.state.items[item.id].uses,1);
  restored.stop('a');assert.equal(restored.snapshot('a').players.a.truthReveal.lastResult,null);assert.equal(restored.state.items[item.id].uses,1);assert.throws(()=>restored.use('a',item.id,'self'),/running/);
  restored.newSession();assert.equal(restored.state.items[item.id].uses,2);assert.equal(restored.state.truthRevealItems,undefined);
 });
 test(`exact95 layout migration preserves saved bytes and existing positions: ${room.roomId}`,t=>{
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'truth-layout-'));t.after(()=>fs.rmSync(folder,{recursive:true,force:true}));const layout=S.fixture(room);layout.revision=6;layout.instances=layout.instances.filter(x=>C.SIXTH_ROSTER_INSTANCE_IDS.some(old=>old.id===x.id));assert.equal(layout.instances.length,95);
  fs.mkdirSync(path.join(folder,'content'));const file=path.join(folder,'content',room.roomId+'.json'),bytes=JSON.stringify(layout);fs.writeFileSync(file,bytes);const migrated=S.readLayout(folder,room.roomId,room);assert.equal(migrated.instances.length,293);assert.deepEqual(migrated.instances.slice(0,95),layout.instances);assert.equal(migrated.revision,6);assert.equal(fs.readFileSync(file,'utf8'),bytes);
  assert.equal(S.saveLayout(folder,room.roomId,migrated,room).revision,7);assert.equal(S.readLayout(folder,room.roomId,room).instances.length,293);
 });
}
test('only two source-ready truth items register; invalid actor/target and advancing clock are handled',()=>{
 assert.deepEqual(C.itemTypes.filter(x=>x.truthRevealEffect).map(x=>x.id),['D48','D52']);for(const id of ['D44','D54','D158','D167','D178','D185','D195'])assert.equal(C.itemDefinition(id),undefined);
 const r=rig(layouts[0]),rt=r.rt,item=acquire(r,'D52');const before=resources(rt,item);assert.throws(()=>r.command('use',{itemId:item.id,target:'boss'}),/read by the actor/);assert.equal(resources(rt,item),before);
 rt.state.players.a.sanity=9;const low=resources(rt,item);assert.throws(()=>r.command('use',{itemId:item.id,target:'self'}),/Sanity/);assert.equal(resources(rt,item),low);
 rt.state.players.a.sanity=50;rt.state.players.a.health=0;assert.throws(()=>r.command('use',{itemId:item.id,target:'self'}),/Downed/);rt.state.players.a.health=100;
 let clock=1000;rt.now=()=>++clock;r.command('use',{itemId:item.id,target:'self'});assert.equal(item.uses,1);assert.equal(rt.state.players.a.sanity,50);assert.ok(item.readyAt>16000);
});
test('HTTP truth result requires current viewer epoch and does not leak through events',async t=>{
 const folder=fs.mkdtempSync(path.join(os.tmpdir(),'truth-http-')),server=createSceneServer({port:0,sandboxDataRoot:folder});t.after(async()=>{await server.close();fs.rmSync(folder,{recursive:true,force:true});});
 const base=`http://127.0.0.1:${(await server.whenReady).port}/sandbox/content/api`;
 async function post(url,body){const r=await fetch(base+url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});assert.ok(r.ok,await r.clone().text());return r.json();}
 const run=await post('/run',{roomId:layouts[0].roomId}),a=await post(`/run/${run.id}/join`,{name:'Reader'}),b=await post(`/run/${run.id}/join`,{name:'Other'}),rt=server.contentManager.runs.get(run.id).runtime;
 rt.choose(a.actor,'profession-26');rt.start(a.actor,'H1-01.burn-the-darkness');let serial=0;const r={rt,command(type,payload){return rt.command({actor:a.actor,generation:rt.state.generation,commandId:`http-${++serial}`,type,payload});}};
 const item=Object.values(rt.state.items).find(x=>x.typeId==='D52');move(r,item.nodeRole,a.actor);r.command('acquire',{itemId:item.id});r.command('use',{itemId:item.id,target:'self'});
 async function view(who,epoch){const headers=who?{authorization:`Bearer ${who.token}`,'x-connection-epoch':String(epoch??who.epoch)}:{};const result=await fetch(base+`/run/${run.id}/state`,{headers});assert.equal(result.status,200);return (await result.json()).state;}
 const own=await view(a);assert.ok(own.players[a.actor].truthReveal.lastResult.value.hint);assert.equal(own.truthRevealItems,undefined);
 for(const shown of [await view(),await view(b),await view(a,a.epoch+1)]){assert.equal(shown.players[a.actor].truthReveal,undefined);assert.equal(shown.truthRevealItems,undefined);assert.ok(shown.events.filter(e=>e.type==='truth-reveal-item-used').every(e=>!e.value&&!e.hint&&!e.result));}
});
