'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {ContentRuntime}=require('./runtime.cjs'),C=require('./catalog.cjs'),S=require('./storage.cjs'),Checkpoint=require('./session-checkpoints.cjs');
const W=require('./world-effects.cjs'),World=require('./world-runtime.cjs'),Cleanse=require('./status-cleanse-items.cjs');
const {layouts}=require('../contract.cjs'),{createSceneServer}=require('../../server.cjs');
function rig(room,ids=['a','b']){let time=1000,seq=0;const rt=new ContentRuntime({room,layout:S.fixture(room),now:()=>time});for(const id of ids){rt.join(id);rt.choose(id,'profession-26');}rt.start('a','H1-01.burn-the-darkness');return{rt,ids,command(type,payload,actor='a',commandId=`support-${++seq}`){return rt.command({actor,commandId,generation:rt.state.generation,type,payload});},advance(ms){time+=ms;rt.tick();},get time(){return time;}};}
function move(r,to,id='a'){const queue=[[r.rt.state.players[id].nodeRole,[]]],seen=new Set();while(queue.length){const[at,steps]=queue.shift();if(seen.has(at))continue;seen.add(at);if(at===to){for(const nodeRole of steps)r.command('move',{nodeRole},id);return;}for(const[a,b]of r.rt.room.graph.edges){const next=a===at?b:b===at?a:null;if(next)queue.push([next,[...steps,next]]);}}throw Error('No path');}
function acquire(r,type){const item=Object.values(r.rt.state.items).find(x=>x.typeId===type);assert.ok(item,type);move(r,item.nodeRole);r.command('acquire',{itemId:item.id});return item;}
function worldStatus(rt,type,id='a',durationMs=60000){return W.applyStatus(rt,{subjectType:'player',subjectId:id,type,sourceId:'DEV-STIMULUS',durationMs,origin:{kind:'dev-stimulus',id:`${id}-${type}`}});}
function customStatus(rt,type,id='a',durationMs=60000){return Cleanse.recordStatus(rt,{subjectType:'player',subjectId:id,type,sourceId:'TEST',durationMs});}
function resources(rt,item){return JSON.stringify({sanity:rt.state.players.a.sanity,uses:item.uses,spent:item.spent,readyAt:item.readyAt});}
function entry(r){return {runtime:r.rt,opened:1000,tokens:new Map(r.ids.map((actor,i)=>[(i+1).toString(16).repeat(48),{actor,epoch:1,lastSeen:r.time}]))};}
function own(rt,id){return rt.snapshot(id).players[id].playerSupport;}

test('D202/D245 append after exact102 prior placements with source costs and targets',()=>{
 assert.equal(C.itemTypes.length,121);assert.equal(C.instanceIds.length,148);assert.equal(C.EIGHTH_ROSTER_INSTANCE_IDS.length,102);assert.deepEqual(C.instanceIds.slice(0,102),C.EIGHTH_ROSTER_INSTANCE_IDS);
 assert.deepEqual(C.instanceIds.slice(102,104).map(x=>x.typeId),['D202','D245']);
 for(const id of ['D202','D245']){const row=C.itemDefinition(id);assert.equal(row.cost,10);assert.equal(row.uses,2);assert.equal(row.cooldownMs,30000);assert.equal(row.playerSupportEffect,true);assert.equal(row.status,'DRAFT');}
});
for(const room of layouts){
 test(`existing rally guard rejects panic if its authority context becomes invalid: ${room.roomId}`,()=>{
  const r=rig(room),rt=r.rt,item=acquire(r,'D202');move(r,'mouth');move(r,'mouth','b');r.command('use',{itemId:item.id,target:'anchor-group'});rt.state.physicalRoomId='different-room';
  const world=worldStatus(rt,'panic','b'),custom=customStatus(rt,'panic','b');assert.deepEqual([world.applied,custom.applied],[false,false]);
 });
 test(`D202 real command heals only connected teammates here, including downed, and pays once: ${room.roomId}`,()=>{
  const r=rig(room,['a','b','c','d']),rt=r.rt,item=acquire(r,'D202');move(r,'mouth');move(r,'mouth','b');move(r,'hall','c');move(r,'mouth','d');rt.disconnect('d');
  for(const id of ['b','c','d'])rt.state.players[id].sanity=40;rt.state.players.b.health=0;
  r.command('use',{itemId:item.id,target:'anchor-group'},'a','rally');r.command('use',{itemId:item.id,target:'anchor-group'},'a','rally');
  assert.equal(rt.state.players.a.sanity,90);assert.equal(rt.state.players.b.sanity,50);assert.equal(rt.state.players.b.health,0);assert.equal(rt.state.players.c.sanity,40);assert.equal(rt.state.players.d.sanity,40);
  assert.equal(item.uses,1);assert.equal(item.readyAt,31000);assert.deepEqual(rt.state.playerSupportI008.guards.map(g=>g.subjectId),['b']);assert.equal(own(rt,'b').panicGuard.remainingMs,20000);assert.equal(own(rt,'a').panicGuard,null);
  assert.equal(rt.state.events.filter(x=>x.type==='player-support-item-used').length,1);assert.throws(()=>r.command('use',{itemId:item.id,target:'self'},'a','rally'),/Duplicate command mismatch/);
  const before=resources(rt,item);assert.throws(()=>r.command('use',{itemId:item.id,target:'anchor-group'}),/cooling/);assert.equal(resources(rt,item),before);
 });
 test(`D202 blocks every current panic producer through exact20s and does not clear existing panic: ${room.roomId}`,()=>{
  const r=rig(room),rt=r.rt,item=acquire(r,'D202');move(r,'mouth');move(r,'mouth','b');worldStatus(rt,'panic','b');r.command('use',{itemId:item.id,target:'anchor-group'});
  assert.equal(rt.state.worldEffects.statuses.filter(s=>s.type==='panic').length,1,'existing panic remains');
  assert.equal(worldStatus(rt,'panic','b').applied,false);assert.equal(customStatus(rt,'panic','b').applied,false);assert.equal(Cleanse.canApplyStatus(rt,{subjectId:'b',type:'panic'}),false);
  r.command('world',{action:'apply-status',data:{subjectType:'player',subjectId:'b',type:'panic',durationMs:30000}});assert.equal(rt.state.worldEffects.statuses.filter(s=>s.type==='panic').length,1);assert.equal(rt.state.statusCleanseItems.statuses.some(s=>s.type==='panic'),false);
  assert.equal(worldStatus(rt,'fear','b').applied,true);assert.equal(worldStatus(rt,'panic','a').applied,true,'actor is excluded');
  r.advance(19999);assert.equal(worldStatus(rt,'panic','b').applied,false);assert.equal(own(rt,'b').panicGuard.remainingMs,1);
  r.advance(1);assert.equal(own(rt,'b').panicGuard,null);assert.equal(worldStatus(rt,'panic','b').applied,true);assert.equal(customStatus(rt,'panic','b').type,'panic');
  r.advance(10000);r.command('use',{itemId:item.id,target:'anchor-group'});assert.equal(item.uses,0);assert.equal(own(rt,'b').panicGuard.remainingMs,20000);
 });
 test(`D245 clears exactlyone current self curse across stores and leaves unrelated statuses: ${room.roomId}`,()=>{
  const r=rig(room),rt=r.rt,item=acquire(r,'D245'),before=resources(rt,item);assert.throws(()=>r.command('use',{itemId:item.id,target:'self'}),/No active self curse/);assert.equal(resources(rt,item),before);
  assert.equal(own(rt,'a').selfCurseAvailable,false);
  worldStatus(rt,'curse');customStatus(rt,'curse');customStatus(rt,'panic');worldStatus(rt,'curse','b');
  assert.equal(own(rt,'a').selfCurseAvailable,true);
  r.command('use',{itemId:item.id,target:'self'},'a','grind');r.command('use',{itemId:item.id,target:'self'},'a','grind');
  assert.equal(item.uses,1);assert.equal(rt.state.players.a.sanity,90);assert.equal(rt.state.worldEffects.statuses.some(s=>s.type==='curse'&&s.subjectId==='a'),false);assert.equal(rt.state.statusCleanseItems.statuses.filter(s=>s.type==='curse').length,1);
  assert.ok(rt.state.worldEffects.statuses.some(s=>s.subjectId==='b'&&s.type==='curse'));assert.ok(rt.state.statusCleanseItems.statuses.some(s=>s.type==='panic'));
  r.advance(30000);r.command('use',{itemId:item.id,target:'self'});assert.equal(item.uses,0);assert.equal(rt.state.players.a.sanity,80);assert.equal(rt.state.statusCleanseItems.statuses.some(s=>s.type==='curse'),false);
  assert.equal(own(rt,'a').selfCurseAvailable,false);
 });
 test(`Grinder phone eligibility excludes expired and phase-stale curses: ${room.roomId}`,()=>{
  const r=rig(room),rt=r.rt;acquire(r,'D245');Cleanse.recordStatus(rt,{subjectType:'player',subjectId:'a',type:'curse',sourceId:'TEST',phaseId:'old-phase'});worldStatus(rt,'curse','a',0);assert.equal(own(rt,'a').selfCurseAvailable,false);
  customStatus(rt,'curse','a',1);assert.equal(own(rt,'a').selfCurseAvailable,true);r.advance(1);assert.equal(own(rt,'a').selfCurseAvailable,false);
 });
 test(`paid support command retains retry identity when the response snapshot throws: ${room.roomId}`,()=>{
  for(const sourceId of ['D202','D245']){const r=rig(room),rt=r.rt,item=acquire(r,sourceId);if(sourceId==='D245')worldStatus(rt,'curse');const snapshot=rt.snapshot,body={itemId:item.id,target:sourceId==='D202'?'anchor-group':'self'};rt.snapshot=()=>{throw Error('response interrupted');};
   assert.throws(()=>r.command('use',body,'a','paid-response'),/response interrupted/);rt.snapshot=snapshot;const paid=resources(rt,item);r.advance(30000);r.command('use',body,'a','paid-response');assert.equal(resources(rt,item),paid);assert.equal(item.uses,1);assert.equal(rt.state.events.filter(x=>x.type==='player-support-item-used').length,1);
  }
 });
 test(`support guard checkpoint keeps absolute expiry and payment, rejects forged data and clears on STOP: ${room.roomId}`,()=>{
  const r=rig(room),rt=r.rt,item=acquire(r,'D202');move(r,'mouth');move(r,'mouth','b');r.command('use',{itemId:item.id,target:'anchor-group'});const saved=Checkpoint.pack(entry(r));assert.ok(Checkpoint.validate(saved));
  for(const mutate of [s=>s.playerSupportI008.guards[0].at=-1,s=>s.playerSupportI008.guards[0].expiresAt++,s=>s.playerSupportI008.guards[0].subjectId='missing',s=>s.playerSupportI008.phaseId='forged']){const bad=structuredClone(saved);mutate(bad.state);assert.throws(()=>Checkpoint.validate(bad),/player support/);}
  const restored=Checkpoint.unpack(saved,{now:()=>20000}).runtime;restored.join('a');restored.join('b');assert.equal(own(restored,'b').panicGuard.remainingMs,1000);assert.equal(restored.state.items[item.id].uses,1);assert.equal(restored.state.players.a.sanity,90);
  const expired=Checkpoint.unpack(saved,{now:()=>21000}).runtime;expired.join('a');expired.join('b');assert.equal(own(expired,'b').panicGuard,null);assert.equal(expired.state.items[item.id].uses,1);
  rt.stop('a');assert.equal(own(rt,'b').panicGuard,null);assert.equal(item.uses,1);rt.newSession();assert.equal(rt.state.playerSupportI008,undefined);
 });
 test(`private guard projection rejects peer, anonymous and forged actor fields: ${room.roomId}`,()=>{
  const r=rig(room),rt=r.rt,item=acquire(r,'D202');move(r,'mouth');move(r,'mouth','b');r.command('use',{itemId:item.id,target:'anchor-group'});rt.state.players.a.playerSupport={panicGuard:{sourceId:'FORGED'}};
  for(const viewer of [null,'a','b']){const shown=rt.snapshot(viewer);assert.equal(shown.playerSupportI008,undefined);for(const[id,p]of Object.entries(shown.players))if(id!==viewer)assert.equal(p.playerSupport,undefined);}
  assert.equal(own(rt,'a').panicGuard,null);assert.equal(own(rt,'b').panicGuard.sourceId,'D202');
 });
 test(`exact102 old layout migrates without changing saved bytes or old placements: ${room.roomId}`,t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'support-migrate-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));const old=S.fixture(room);old.instances=old.instances.slice(0,102);old.revision=9;old.instances[0].offsetMeters=[.12,.15,.25];fs.mkdirSync(path.join(root,'content'));const file=path.join(root,'content',room.roomId+'.json'),bytes=JSON.stringify(old);fs.writeFileSync(file,bytes);
  const next=S.readLayout(root,room.roomId,room);assert.equal(next.instances.length,148);assert.deepEqual(next.instances.slice(0,102),old.instances);assert.equal(next.revision,9);assert.equal(fs.readFileSync(file,'utf8'),bytes);assert.equal(S.saveLayout(root,room.roomId,next,room).revision,10);
  const bad=structuredClone(old);bad.instances[1].id=bad.instances[0].id;fs.writeFileSync(file,JSON.stringify(bad));assert.throws(()=>S.readLayout(root,room.roomId,room),/Duplicate|unknown/);
 });
}
test('HTTP paid support command and private guard require authenticated current epoch',async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'support-http-')),server=createSceneServer({port:0,sandboxDataRoot:root});t.after(async()=>{await server.close();fs.rmSync(root,{recursive:true,force:true});});const base=`http://127.0.0.1:${(await server.whenReady).port}/sandbox/content/api`;
 const post=async(url,body,who)=>{const res=await fetch(base+url,{method:'POST',headers:{'content-type':'application/json',...(who?{authorization:`Bearer ${who.token}`,'x-connection-epoch':String(who.epoch)}:{})},body:JSON.stringify(body)});assert.ok(res.ok,await res.clone().text());return res.json();};
 const run=await post('/run',{roomId:layouts[0].roomId}),a=await post(`/run/${run.id}/join`,{name:'Rallier'}),b=await post(`/run/${run.id}/join`,{name:'Teammate'}),rt=server.contentManager.runs.get(run.id).runtime;let seq=0;const r={rt,command(type,payload,actor=a.actor,commandId=`http-${++seq}`){return rt.command({actor,commandId,generation:rt.state.generation,type,payload});}};rt.choose(a.actor,'profession-26');rt.start(a.actor,'H1-01.burn-the-darkness');const item=Object.values(rt.state.items).find(x=>x.typeId==='D202');move(r,item.nodeRole,a.actor);r.command('acquire',{itemId:item.id});move(r,item.nodeRole,b.actor);
 const cmd={actor:a.actor,commandId:'rally-http',generation:rt.state.generation,type:'use',payload:{itemId:item.id,target:'anchor-group'}};await post(`/run/${run.id}/command`,cmd,a);await post(`/run/${run.id}/command`,cmd,a);assert.equal(item.uses,1);assert.equal(rt.state.players[a.actor].sanity,90);
 const get=async(who,epoch)=>{const res=await fetch(base+`/run/${run.id}/state`,{headers:who?{authorization:`Bearer ${who.token}`,'x-connection-epoch':String(epoch??who.epoch)}:{}});assert.equal(res.status,200);return(await res.json()).state;};
 assert.equal((await get(b)).players[b.actor].playerSupport.panicGuard.sourceId,'D202');assert.equal((await get(a)).players[b.actor].playerSupport,undefined);
 for(const shown of [await get(),await get(b,b.epoch+1)]){assert.equal(shown.playerSupportI008,undefined);for(const p of Object.values(shown.players))assert.equal(p.playerSupport,undefined);}
 const resumed=await post(`/run/${run.id}/resume`,{},b);assert.equal((await get(b)).players[b.actor].playerSupport,undefined);assert.equal((await get(b,resumed.epoch)).players[b.actor].playerSupport.panicGuard.sourceId,'D202');
});
