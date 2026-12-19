'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {ContentRuntime}=require('./runtime.cjs'),C=require('./catalog.cjs'),S=require('./storage.cjs'),Checkpoint=require('./session-checkpoints.cjs');
const Spatial=require('./spatial-items.cjs'),World=require('./world-runtime.cjs'),Actions=require('./profession-action-runtime.cjs');
const {layouts}=require('../contract.cjs'),{createSceneServer}=require('../../server.cjs');
function rig(room,profession='profession-26',tier=1){let time=1000,seq=0;const rt=new ContentRuntime({room,layout:S.fixture(room),now:()=>time});rt.join('a');rt.join('b');rt.choose('a',profession);rt.choose('b','profession-26');const command=(type,payload,actor='a',commandId=`spatial-${++seq}`)=>rt.command({actor,commandId,generation:rt.state.generation,type,payload});if(tier>1){command('profile-level',{level:tier===2?5:10});command('unlock-tier',{tier:2});if(tier===3)command('unlock-tier',{tier:3});}rt.start('a','H1-01.burn-the-darkness');return{rt,command,advance(ms){time+=ms;rt.tick();},setTime(n){time=n;}};}
function move(r,to,id='a'){const queue=[[r.rt.state.players[id].nodeRole,[]]],seen=new Set();while(queue.length){const [at,steps]=queue.shift();if(seen.has(at))continue;seen.add(at);if(at===to){for(const nodeRole of steps)r.command('move',{nodeRole},id);return;}for(const [a,b]of r.rt.room.graph.edges){const next=a===at?b:b===at?a:null;if(next)queue.push([next,[...steps,next]]);}}throw Error('No path');}
function acquire(r,type){const item=Object.values(r.rt.state.items).find(x=>x.typeId===type);assert.ok(item,type);move(r,item.nodeRole);r.command('acquire',{itemId:item.id});return item;}
function fixture(r,nodeRole='mouth',nextNode='spine',previousNode='spine',kind='normal'){r.command('world',{action:'monster-fixture',data:{monsterId:'dev-haunt',nodeRole,nextNode,previousNode,kind}});}
function view(rt,id='a'){return rt.snapshot(id).players[id].spatialReveal;}
function resources(rt,item){return JSON.stringify({sanity:rt.state.players.a.sanity,uses:item.uses,spent:item.spent,readyAt:item.readyAt});}
function checkpoint(rt){return Checkpoint.pack({runtime:rt,tokens:new Map([['a'.repeat(48),{actor:'a',epoch:1,lastSeen:1000}],['b'.repeat(48),{actor:'b',epoch:1,lastSeen:1000}]]),opened:1000});}

test('five sourced spatial items append after the exact prior roster; blocked rows stay absent',()=>{
 assert.equal(C.itemTypes.length,266);assert.equal(C.instanceIds.length,293);assert.equal(C.SEVENTH_ROSTER_INSTANCE_IDS.length,97);
 assert.deepEqual(C.instanceIds.slice(0,97),C.SEVENTH_ROSTER_INSTANCE_IDS);assert.deepEqual(C.instanceIds.slice(97,102).map(x=>x.typeId),['D136','D153','D170','D208','D212']);
 for(const id of ['D113','D123','D126','D127','D131','D152','D159','D168'])assert.equal(C.itemDefinition(id),undefined,id);
 assert.equal(C.itemDefinition('D170').status,'GENUINE_GUESS');
});
for(const room of layouts){
 test(`D136 real command pays once, stays private and never resurrects after crossing: ${room.roomId}`,()=>{
  const r=rig(room),rt=r.rt,item=acquire(r,'D136'),before=resources(rt,item);
  assert.throws(()=>r.command('use',{itemId:item.id,target:'monster:missing'}),/Unknown monster/);assert.equal(resources(rt,item),before);
  r.command('use',{itemId:item.id,target:'monster:dev-haunt'},'a','once');r.command('use',{itemId:item.id,target:'monster:dev-haunt'},'a','once');
  assert.equal(rt.state.players.a.sanity,85);assert.equal(item.uses,0);assert.equal(item.readyAt,1000);assert.equal(view(rt).lastResult.nextNode,'spine');
  assert.equal(view(rt).uses.D136.used,1);assert.equal(view(rt,'b').lastResult,null);
  for(const shown of [rt.snapshot(),rt.snapshot('b')]){assert.equal(shown.players.a.spatialReveal,undefined);assert.equal(shown.spatialItemsI007,undefined);}
  const events=rt.state.events.filter(x=>x.type==='spatial-item-used');assert.equal(events.length,1);for(const key of ['nodeRole','nextNode','targetId','result'])assert.equal(events[0][key],undefined);
  assert.equal(World.crossMonster(rt,'dev-haunt','spine','spine','mouth').crossed,true);assert.equal(rt.state.spatialItemsI007.privateResults.a,undefined,'clear happens inside crossing');
  assert.equal(World.crossMonster(rt,'dev-haunt','mouth','mouth','spine').crossed,true);assert.equal(view(rt).lastResult,null);
 });
 test(`D153 follows live current node for exactly eight seconds without cooldown refresh: ${room.roomId}`,()=>{
  const r=rig(room),rt=r.rt,item=acquire(r,'D153');r.command('use',{itemId:item.id,target:'monster:dev-haunt'},'a','heli');r.command('use',{itemId:item.id,target:'monster:dev-haunt'},'a','heli');
  assert.equal(rt.state.players.a.sanity,90);assert.equal(item.uses,1);assert.equal(item.readyAt,16000);assert.equal(view(rt).lastResult.nodeRole,'mouth');assert.equal(view(rt,'b').lastResult,null);
  World.crossMonster(rt,'dev-haunt','spine','spine','mouth');assert.equal(view(rt).lastResult.nodeRole,'spine');assert.equal(view(rt).lastResult.expiresAt,9000);
  r.advance(7999);assert.equal(view(rt).lastResult.remainingMs,1);r.advance(1);assert.equal(view(rt).lastResult,null);
  const before=resources(rt,item);assert.throws(()=>r.command('use',{itemId:item.id,target:'monster:dev-haunt'}),/cooling/);assert.equal(resources(rt,item),before);
  r.advance(7000);r.command('use',{itemId:item.id,target:'monster:dev-haunt'});assert.equal(item.uses,0);assert.equal(view(rt).lastResult.expiresAt,24000);
  rt.stop('a');assert.equal(view(rt).lastResult,null);assert.equal(item.uses,0);rt.newSession();assert.equal(rt.state.spatialItemsI007,undefined);
 });
 test(`D170 party view follows current target and absence only within its original window: ${room.roomId}`,()=>{
  const r=rig(room),rt=r.rt,item=acquire(r,'D170'),before=resources(rt,item);
  assert.throws(()=>r.command('use',{itemId:item.id,target:'current-hunt'}),/PENDING_DEPENDENCY/);assert.equal(resources(rt,item),before);
  r.command('world',{action:'monster-target',data:{monsterId:'dev-haunt',targetId:'b'}});r.command('use',{itemId:item.id,target:'current-hunt'},'a','ticker');r.command('use',{itemId:item.id,target:'current-hunt'},'a','ticker');
  assert.equal(item.uses,1);assert.equal(rt.state.players.a.sanity,90);assert.equal(item.readyAt,16000);
  for(const id of ['a','b'])assert.equal(view(rt,id).partyResult.targetId,'b');
  r.advance(2000);r.command('world',{action:'monster-target',data:{monsterId:'dev-haunt',targetId:'a'}});for(const id of ['a','b']){assert.equal(view(rt,id).partyResult.targetId,'a');assert.equal(view(rt,id).partyResult.expiresAt,11000);}
  fixture(r);assert.equal(view(rt).partyResult,null);assert.equal(rt.state.spatialItemsI007.partyResult.expiresAt,11000);
  r.command('world',{action:'monster-target',data:{monsterId:'dev-haunt',targetId:'b'}});r.advance(7999);assert.equal(view(rt,'b').partyResult.remainingMs,1);r.advance(1);assert.equal(view(rt).partyResult,null);
  rt.state.players.a.spatialReveal={lastResult:{sourceId:'FORGED'}};assert.equal(rt.snapshot('b').players.a.spatialReveal,undefined);assert.equal(view(rt).lastResult,null);
 });
 for(const [sourceId,duration]of [['D208',30000],['D212',20000]])test(`${sourceId} paid door ward blocks both monster directions but permits players: ${room.roomId}`,()=>{
  const r=rig(room),rt=r.rt,item=acquire(r,sourceId);move(r,'hall');const before=resources(rt,item);
  assert.throws(()=>r.command('use',{itemId:item.id,target:'anchor:hall'}),/Door wards/);assert.equal(resources(rt,item),before);
  move(r,'tribute-door');r.command('use',{itemId:item.id,target:'anchor:tribute-door'},'a','door');r.command('use',{itemId:item.id,target:'anchor:tribute-door'},'a','door');
  assert.equal(rt.state.players.a.sanity,90);assert.equal(item.uses,1);assert.equal(item.readyAt,31000);
  const near=room.graph.edges.flatMap(([a,b])=>a==='tribute-door'?[b]:b==='tribute-door'?[a]:[])[0];
  fixture(r,near,'tribute-door','tribute-door');assert.equal(World.crossMonster(rt,'dev-haunt','tribute-door','tribute-door',near).crossed,false);
  fixture(r,'tribute-door',near,near);assert.equal(World.crossMonster(rt,'dev-haunt',near,near,'tribute-door').crossed,false);
  move(r,near);move(r,'tribute-door');assert.equal(rt.state.players.a.nodeRole,'tribute-door');
  r.advance(duration-1);assert.equal(World.crossMonster(rt,'dev-haunt',near,near,'tribute-door').crossed,false);r.advance(1);assert.equal(World.crossMonster(rt,'dev-haunt',near,near,'tribute-door').crossed,true);
  assert.equal(rt.state.worldEffects.wards.length,0);assert.equal(item.uses,1);
 });
 test(`spatial checkpoint preserves budget, absolute expiry and retry; malformed state rejects: ${room.roomId}`,()=>{
  const r=rig(room),rt=r.rt,notebook=acquire(r,'D136');r.command('use',{itemId:notebook.id,target:'monster:dev-haunt'},'a','notebook');
  const record=checkpoint(rt);for(const mutate of [s=>s.privateResults.a.at=-1,s=>s.privateResults.a.at=1001,s=>s.privateResults.a.nextNode='invented',s=>s.oncePerHaunt={},s=>s.generation++]){const bad=structuredClone(record);mutate(bad.state.spatialItemsI007);assert.throws(()=>Checkpoint.validate(bad),/spatial item checkpoint/);}
  const restored=Checkpoint.unpack(record,{now:()=>1000}).runtime;restored.join('a');assert.equal(view(restored).lastResult.nextNode,'spine');assert.equal(view(restored).uses.D136.used,1);
  restored.command(JSON.parse(restored.seen.get('a:notebook')));assert.equal(restored.state.items[notebook.id].uses,0);assert.equal(restored.state.players.a.sanity,85);
  restored.stop('a');assert.equal(restored.state.spatialItemsI007.oncePerHaunt[`D136:${restored.state.id}:a`],true);assert.equal(view(restored).lastResult,null);
  const heli=acquire(r,'D153');r.command('use',{itemId:heli.id,target:'monster:dev-haunt'});const saved=checkpoint(rt);let at=8999;const later=Checkpoint.unpack(saved,{now:()=>at}).runtime;later.join('a');assert.equal(view(later).lastResult.remainingMs,1);at=9000;assert.equal(view(later).lastResult,null);assert.equal(later.state.items[heli.id].uses,1);
 });
 test(`exact97 saved layout migrates in memory and preserves revision and placements: ${room.roomId}`,t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'spatial-layout-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));const layout=S.fixture(room);layout.instances=layout.instances.slice(0,97);layout.revision=11;layout.instances[0].offsetMeters=[.02,.15,.25];
  fs.mkdirSync(path.join(root,'content'));const file=path.join(root,'content',room.roomId+'.json'),bytes=JSON.stringify(layout);fs.writeFileSync(file,bytes);
  const migrated=S.readLayout(root,room.roomId,room);assert.equal(migrated.instances.length,293);assert.deepEqual(migrated.instances.slice(0,97),layout.instances);assert.equal(migrated.revision,11);assert.equal(fs.readFileSync(file,'utf8'),bytes);
  assert.equal(S.saveLayout(root,room.roomId,migrated,room).revision,12);assert.equal(S.readLayout(root,room.roomId,room).instances.length,293);
  const malformed=structuredClone(layout);malformed.instances[0].id=malformed.instances[1].id;fs.writeFileSync(file,JSON.stringify(malformed));assert.throws(()=>S.readLayout(root,room.roomId,room),/Duplicate|unknown/);
 });
}
test('all trusted monster mutation hooks invalidate a D136 answer before publishing their event',()=>{
 for(const mutation of ['fixture','repel','distracted-crossing','expired-investigation']){
  const r=rig(layouts[0],mutation==='repel'?'profession-7':mutation.includes('distract')||mutation==='expired-investigation'?'profession-9':'profession-26',mutation==='expired-investigation'?3:1),rt=r.rt,item=acquire(r,'D136');
  if(mutation==='repel')fixture(r,'mouth','spine','spine','swarm-weakling');
  if(['distracted-crossing','expired-investigation'].includes(mutation)){move(r,'hall');r.command('ability',{target:'monster:dev-haunt'});}
  r.command('use',{itemId:item.id,target:'monster:dev-haunt'});assert.ok(view(rt).lastResult,mutation);
  const event=rt.event.bind(rt);rt.event=(type,actor,data)=>{if(['profession-scold-pushback','profession-monster-investigates-phone'].includes(type))assert.equal(rt.state.spatialItemsI007.privateResults.a,undefined,mutation+' before event');return event(type,actor,data);};
  if(mutation==='fixture'){World.stimulus(rt,'a','monster-fixture',{nodeRole:'spine',previousNode:'mouth',nextNode:'mouth'});World.stimulus(rt,'a','monster-fixture',{nodeRole:'mouth',previousNode:'spine',nextNode:'spine'});}
  if(mutation==='repel')Actions.ability(rt,'a','monster:dev-haunt');
  if(mutation==='distracted-crossing')assert.equal(World.crossMonster(rt,'dev-haunt','spine','spine','mouth').reason,'distracted');
  if(mutation==='expired-investigation'){r.setTime(31000);Actions.tick(rt);}
  assert.equal(rt.state.spatialItemsI007.privateResults.a,undefined,mutation);assert.equal(view(rt).lastResult,null,mutation);
 }
});
test('terminal cleanup and explicit campaign transition reset preserve the same-haunt budget',()=>{
 const r=rig(layouts[0]),rt=r.rt;rt.state.extensions={campaign:{runId:'campaign:haunt:1',sourceHauntId:'H1-01',phaseId:'phase-1'}};require('./garment-ward-items.cjs').beginHaunt(rt);
 const item=acquire(r,'D136');r.command('use',{itemId:item.id,target:'monster:dev-haunt'});rt.state.extensions.campaign.phaseId='phase-2';World.temporaryClear(rt);
 assert.equal(view(rt).lastResult,null);assert.equal(view(rt).uses.D136.used,1);assert.equal(item.uses,0);
 const saved=checkpoint(rt);assert.ok(Checkpoint.validate(saved));rt.stop('a');assert.equal(item.uses,0);rt.newSession();assert.equal(rt.state.spatialItemsI007,undefined);
});
test('HTTP spatial private and party projections require a current authenticated viewer epoch',async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'spatial-http-')),server=createSceneServer({port:0,sandboxDataRoot:root});t.after(async()=>{await server.close();fs.rmSync(root,{recursive:true,force:true});});const base=`http://127.0.0.1:${(await server.whenReady).port}/sandbox/content/api`;
 const post=async(url,body,who)=>{const res=await fetch(base+url,{method:'POST',headers:{'content-type':'application/json',...(who?{authorization:`Bearer ${who.token}`,'x-connection-epoch':String(who.epoch)}:{})},body:JSON.stringify(body)});assert.ok(res.ok,await res.clone().text());return res.json();};
 const run=await post('/run',{roomId:layouts[0].roomId}),a=await post(`/run/${run.id}/join`,{name:'Reader'}),b=await post(`/run/${run.id}/join`,{name:'Teammate'}),rt=server.contentManager.runs.get(run.id).runtime;
 let seq=0;const r={rt,command(type,payload,actor=a.actor,commandId=`http-${++seq}`){return rt.command({actor,commandId,generation:rt.state.generation,type,payload});}};rt.choose(a.actor,'profession-26');rt.start(a.actor,'H1-01.burn-the-darkness');
 for(const source of ['D153','D170']){const item=Object.values(rt.state.items).find(x=>x.typeId===source);move(r,item.nodeRole,a.actor);r.command('acquire',{itemId:item.id});if(source==='D170')r.command('world',{action:'monster-target',data:{monsterId:'dev-haunt',targetId:b.actor}});r.command('use',{itemId:item.id,target:source==='D170'?'current-hunt':'monster:dev-haunt'});}
 const get=async(who,epoch)=>{const res=await fetch(base+`/run/${run.id}/state`,{headers:who?{authorization:`Bearer ${who.token}`,'x-connection-epoch':String(epoch??who.epoch)}:{}});assert.equal(res.status,200);return (await res.json()).state;};
 const own=await get(a),other=await get(b);assert.equal(own.players[a.actor].spatialReveal.lastResult.sourceId,'D153');assert.equal(other.players[a.actor].spatialReveal,undefined);assert.equal(other.players[b.actor].spatialReveal.partyResult.targetId,b.actor);
 for(const shown of [await get(),await get(a,a.epoch+1)]){assert.equal(shown.spatialItemsI007,undefined);for(const p of Object.values(shown.players))assert.equal(p.spatialReveal,undefined);}
 const resumed=await post(`/run/${run.id}/resume`,{},a);assert.ok(resumed.epoch>a.epoch);assert.equal((await get(a)).players[a.actor].spatialReveal,undefined);assert.equal((await get(a,resumed.epoch)).players[a.actor].spatialReveal.lastResult.sourceId,'D153');
 assert.ok(rt.state.events.filter(e=>e.type==='spatial-item-used').every(e=>!e.targetId&&!e.nextNode&&!e.result));
});
