'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {ContentRuntime}=require('./runtime.cjs'),C=require('./catalog.cjs'),S=require('./storage.cjs'),Checkpoint=require('./session-checkpoints.cjs');
const Cleanse=require('./status-cleanse-items.cjs'),World=require('./world-runtime.cjs'),{layouts}=require('../contract.cjs');
const {createSceneServer}=require('../../server.cjs');
function rig(room){let time=1000,seq=0;const rt=new ContentRuntime({room,layout:S.fixture(room),now:()=>time,id:()=>`cleanse-${++seq}`});rt.join('a');rt.join('b');rt.choose('a','profession-26');rt.choose('b','profession-26');rt.start('a');return{rt,advance(ms){time+=ms;rt.tick();},command(type,payload,actor='a',commandId=`c-${++seq}`){return rt.command({actor,commandId,generation:rt.state.generation,type,payload});}};}
function move(r,to,id='a'){const queue=[[r.rt.state.players[id].nodeRole,[]]],seen=new Set();while(queue.length){const[at,steps]=queue.shift();if(seen.has(at))continue;seen.add(at);if(at===to){for(const nodeRole of steps)r.command('move',{nodeRole},id);return;}for(const[a,b]of r.rt.room.graph.edges){const next=a===at?b:b===at?a:null;if(next)queue.push([next,[...steps,next]]);}}throw Error('No path');}
function acquire(r,type){const item=Object.values(r.rt.state.items).find(x=>x.typeId===type);assert.ok(item,type);move(r,item.nodeRole);r.command('acquire',{itemId:item.id});return item;}
function status(r,type,subjectType='player',subjectId='a',commandId){return r.command('world',{action:'apply-status',data:{subjectType,subjectId,type,durationMs:30000}},'a',commandId);}
function allStatuses(rt){return[...(rt.state.worldEffects?.statuses||[]),...(rt.state.statusCleanseItems?.statuses||[])];}
function entry(rt){return{runtime:rt,tokens:new Map([['a'.repeat(48),{actor:'a',epoch:1,lastSeen:1000}],['b'.repeat(48),{actor:'b',epoch:1,lastSeen:1000}]]),opened:1000};}
for(const room of layouts){
 test(`ten cleanse entries route actual commands with costs and retry identity: ${room.roomId}`,()=>{
  for(const definition of C.itemTypes.filter(x=>x.cleanseEffect)){
   const r=rig(room),rt=r.rt,item=acquire(r,definition.id),p=rt.state.players.a,b=rt.state.players.b;
   let target='self';
   if(definition.id==='D08'){status(r,'curse','player','b');b.health=0;target='player:b';}
   if(definition.id==='D33')status(r,'garbled-director-message');
   if(['D72','D92'].includes(definition.id)){status(r,'panic','player','b');b.sanity=40;target='player:b';}
   if(definition.id==='D86'){status(r,'curse','anchor',p.nodeRole);status(r,'fire','anchor',p.nodeRole);target='anchor:'+p.nodeRole;}
   if(definition.id==='D88'){r.command('damage',{kind:'health',amount:20});status(r,'curse');}
   if(definition.id==='D149'){status(r,'poison');target='status:poison';}
   if(definition.id==='D179'){status(r,'curse','room',room.roomId);target='room';}
   const before=p.sanity;
   if(['D147','D150'].includes(definition.id)){r.command('world',{action:'wear-item',data:{itemId:item.id}});status(r,'possession','player','a','once');status(r,'possession','player','a','once');assert.equal(allStatuses(rt).some(x=>x.type==='possession'),false);}
   else{r.command('use',{itemId:item.id,target},'a','once');r.command('use',{itemId:item.id,target},'a','once');}
   assert.equal(p.sanity,before-definition.cost,definition.id);assert.equal(item.uses,definition.uses-1,definition.id);
   if(definition.id==='D08'){assert.equal(b.health,0);assert.equal(allStatuses(rt).some(x=>x.subjectId==='b'&&x.type==='curse'),false);}
   if(definition.id==='D33')assert.doesNotMatch(rt.snapshot('a').players.a.world.directorMessage,/garbled/);
   if(definition.id==='D72')assert.equal(b.sanity,60);
   if(definition.id==='D86')assert.equal(allStatuses(rt).some(x=>x.subjectType==='anchor'&&['curse','fire'].includes(x.type)),false);
   if(definition.id==='D88'){assert.equal(p.health,100);assert.equal(rt.snapshot('a').players.a.world.glowing,true);}
   if(definition.id==='D92')assert.equal(rt.state.events.filter(x=>x.type==='cleanse-rally').length,1);
   if(definition.id==='D149')assert.equal(allStatuses(rt).some(x=>x.type==='poison'),false);
   if(definition.id==='D179')assert.equal(allStatuses(rt).some(x=>x.subjectType==='room'&&x.type==='curse'),false);
  }
 });
 test(`room cleanup reaches all typed noise and a downed target at a different anchor: ${room.roomId}`,()=>{
  const r=rig(room),rt=r.rt,bowl=acquire(r,'D72');move(r,'mouth');move(r,'hall','b');rt.state.players.b.health=0;rt.state.players.b.sanity=40;
  status(r,'panic','player','b');status(r,'fake-noise','anchor','hall');status(r,'fake-noise','room',room.roomId);status(r,'fake-noise','player','a');status(r,'fake-noise','player','b');
  r.command('use',{itemId:bowl.id,target:'player:b'});assert.equal(allStatuses(rt).some(x=>['panic','fake-noise'].includes(x.type)),false);assert.equal(rt.state.players.b.sanity,60);assert.equal(rt.state.players.b.health,0);
  r.advance(20000);status(r,'panic');rt.state.players.a.sanity=95;r.command('use',{itemId:bowl.id,target:'player:a'});assert.equal(rt.state.players.a.sanity,100);
 });
 test(`message guard, wearable inventory and status scope reject invalid actions without charging: ${room.roomId}`,()=>{
  const r=rig(room),rt=r.rt,comb=acquire(r,'D33');status(r,'garbled-director-message');r.command('use',{itemId:comb.id,target:'self'});
  status(r,'garbled-director-message');assert.equal(allStatuses(rt).some(x=>x.type==='garbled-director-message'),false);r.advance(30000);status(r,'garbled-director-message');assert.equal(allStatuses(rt).some(x=>x.type==='garbled-director-message'),true);
  r.command('drop',{itemId:comb.id});const bracelet=acquire(r,'D147');r.command('world',{action:'wear-item',data:{itemId:bracelet.id}});const sanity=rt.state.players.a.sanity;
  assert.throws(()=>status(r,'possession','anchor',rt.state.players.a.nodeRole),/not valid/);assert.equal(rt.state.players.a.sanity,sanity);assert.equal(bracelet.uses,2);
  r.command('drop',{itemId:bracelet.id});assert.equal(bracelet.worn,false);status(r,'possession');assert.equal(bracelet.uses,2);assert.ok(allStatuses(rt).some(x=>x.type==='possession'));
 });
 test(`peach glow and scent reach tracking for exactly thirty seconds: ${room.roomId}`,()=>{
  const r=rig(room),rt=r.rt,peach=acquire(r,'D88');move(r,'hall');status(r,'movement-quiet');move(r,'hall-fork');assert.equal(World.trackNode(rt,'dev-haunt','a'),'hall');
  r.command('use',{itemId:peach.id,target:'self'});assert.equal(World.trackNode(rt,'dev-haunt','a'),'hall-fork');assert.equal(rt.snapshot('a').players.a.world.glowing,true);
  r.advance(29999);assert.equal(rt.snapshot('a').players.a.world.glowing,true);r.advance(1);assert.equal(rt.snapshot('a').players.a.world.glowing,false);
 });
 test(`cleanse private projection, restore, STOP and new-run stock: ${room.roomId}`,()=>{
  const r=rig(room),rt=r.rt,item=acquire(r,'D149');status(r,'poison');status(r,'infection');r.command('use',{itemId:item.id,target:'status:poison'},'a','purge');
  assert.equal(rt.snapshot().statusCleanseItems,undefined);assert.equal(rt.snapshot().players.a.cleanse,undefined);assert.equal(rt.snapshot('b').players.a.cleanse,undefined);assert.ok(rt.snapshot('a').players.a.cleanse.statuses.some(x=>x.type==='infection'));
  const restored=Checkpoint.unpack(Checkpoint.pack(entry(rt)),{now:()=>1000}).runtime;restored.join('a');assert.equal(restored.state.items[item.id].uses,1);assert.equal(restored.state.players.a.sanity,90);
  restored.command({actor:'a',commandId:'purge',generation:restored.state.generation,type:'use',payload:{itemId:item.id,target:'status:poison'}});assert.equal(restored.state.items[item.id].uses,1);
  restored.stop('a');assert.deepEqual(restored.snapshot('a').players.a.cleanse.statuses,[]);assert.equal(restored.state.items[item.id].uses,1);assert.throws(()=>restored.use('a',item.id,'status:infection'),/running/);
  restored.newSession();assert.equal(restored.state.items[item.id].uses,2);
 });
 test(`exact old85 placement migration preserves saved bytes until save: ${room.roomId}`,t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'cleanse-migrate-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const layout=S.fixture(room);layout.revision=9;layout.instances=layout.instances.filter(x=>C.FIFTH_ROSTER_INSTANCE_IDS.some(old=>old.id===x.id));assert.equal(layout.instances.length,85);
  const dir=path.join(root,'content');fs.mkdirSync(dir);const file=path.join(dir,room.roomId+'.json'),bytes=JSON.stringify(layout);fs.writeFileSync(file,bytes);
  const migrated=S.readLayout(root,room.roomId,room);assert.equal(migrated.instances.length,102);assert.equal(migrated.revision,9);assert.equal(fs.readFileSync(file,'utf8'),bytes);assert.deepEqual(migrated.instances.slice(0,85),layout.instances);
  const saved=S.saveLayout(root,room.roomId,migrated,room);assert.equal(saved.revision,10);assert.equal(S.readLayout(root,room.roomId,room).instances.length,102);
 });
}
test('catalog keeps five source/consumer-blocked entries unavailable',()=>{assert.equal(C.itemTypes.filter(x=>x.cleanseEffect).length,10);for(const id of ['D98','D117','D120','D139','D146'])assert.equal(C.itemDefinition(id),undefined,id);});
test('HTTP cleanup state is visible only to the authenticated current viewer',async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'cleanse-private-')),server=createSceneServer({port:0,sandboxDataRoot:root});t.after(async()=>{await server.close();fs.rmSync(root,{recursive:true,force:true});});
 const base=`http://127.0.0.1:${(await server.whenReady).port}/sandbox/content/api`,post=async(url,body)=>{const r=await fetch(base+url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});assert.equal(r.status,201);return r.json();};
 const run=await post('/run',{roomId:'minotaur-room-a'}),a=await post(`/run/${run.id}/join`,{name:'A'}),b=await post(`/run/${run.id}/join`,{name:'B'}),rt=server.contentManager.runs.get(run.id).runtime;
 rt.start(a.actor);const headers={authorization:`Bearer ${a.token}`,'x-connection-epoch':String(a.epoch)},command={actor:a.actor,generation:rt.state.generation,commandId:'infection',type:'world',payload:{action:'apply-status',data:{subjectType:'player',subjectId:a.actor,type:'infection',durationMs:30000}}};
 const reply=await fetch(base+`/run/${run.id}/command`,{method:'POST',headers:{...headers,'content-type':'application/json'},body:JSON.stringify(command)});assert.equal(reply.status,200);const own=await reply.json();assert.ok(own.players[a.actor].cleanse.statuses.some(x=>x.type==='infection'));
 for(const h of [{},{...headers,'x-connection-epoch':'999'},{authorization:`Bearer ${b.token}`,'x-connection-epoch':String(b.epoch)}]){const result=await(await fetch(base+`/run/${run.id}/state`,{headers:h})).json();assert.equal(result.state.statusCleanseItems,undefined);assert.equal(result.state.players[a.actor].cleanse,undefined);}
});

test('private status projections follow subject, retain legacy receipts and shared effects',()=>{
 const r=rig(layouts[0]),rt=r.rt,item=acquire(r,'D147');r.command('world',{action:'wear-item',data:{itemId:item.id}});
 status(r,'garbled-director-message','player','a');status(r,'infection','player','b');status(r,'panic','player','b');status(r,'possession','player','a');
 status(r,'fake-noise','room',rt.state.roomId);status(r,'curse','anchor',rt.state.players.a.nodeRole);
 rt.state.events.push({at:1000,type:'infection',actor:'a',action:'apply-status',subjectType:'player',subjectId:'b',applied:true});
 rt.state.events.push({at:1000,type:'panic',actor:'b',sourceId:'DEV-STIMULUS',simulated:true});
 rt.state.events.push({at:1000,type:'cleanse-rally',actor:'a',anchorId:'hall'});
 const internal=JSON.stringify(rt.state.events);
 const own=rt.snapshot('a'),other=rt.snapshot('b'),anon=rt.snapshot();
 assert.match(own.players.a.world.directorMessage,/garbled/);assert.equal(other.players.a.world.directorMessage,undefined);assert.equal(anon.players.a.world.directorMessage,undefined);
 assert.ok(own.events.some(e=>e.type==='status-cleanse-passive-consumed'&&e.actor==='a'));assert.ok(!other.events.some(e=>e.type==='status-cleanse-passive-consumed'&&e.actor==='a'));assert.ok(!anon.events.some(e=>e.type==='status-cleanse-passive-consumed'));
 for(const state of [own,anon]){assert.ok(!state.events.some(e=>e.subjectType==='player'&&e.subjectId==='b'));assert.ok(!state.events.some(e=>e.type==='panic'&&e.actor==='b'));assert.ok(state.worldEffects.statuses.some(e=>e.subjectType==='player'&&e.subjectId==='b'&&e.type==='panic')); }
 assert.ok(other.events.some(e=>e.type==='dev-world-stimulus'&&e.statusType==='infection'&&e.subjectId==='b'));assert.ok(other.events.some(e=>e.type==='infection'&&e.subjectId==='b'));
 assert.ok(other.events.some(e=>e.type==='world-status-applied'&&e.statusType==='panic'&&e.actor==='b'));assert.ok(other.worldEffects.statuses.some(e=>e.subjectId==='b'&&e.type==='panic'));
 for(const state of [own,other,anon]){assert.ok(state.events.some(e=>e.type==='cleanse-rally'));assert.ok(state.worldEffects.statuses.some(e=>e.subjectType==='anchor'&&e.type==='curse'));}
 assert.equal(JSON.stringify(rt.state.events),internal);
});

test('HTTP state scopes derived messages and status receipts to current subject epoch',async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'cleanse-private-http-')),server=createSceneServer({port:0,sandboxDataRoot:root});t.after(async()=>{await server.close();fs.rmSync(root,{recursive:true,force:true});});
 const base=`http://127.0.0.1:${(await server.whenReady).port}/sandbox/content/api`;
 async function post(url,body,headers={}){const response=await fetch(base+url,{method:'POST',headers:{'content-type':'application/json',...headers},body:JSON.stringify(body)});assert.ok([200,201].includes(response.status),await response.clone().text());return response.json();}
 const run=await post('/run',{roomId:'minotaur-room-a'}),a=await post(`/run/${run.id}/join`,{name:'A'}),b=await post(`/run/${run.id}/join`,{name:'B'}),rt=server.contentManager.runs.get(run.id).runtime;
 rt.choose(a.actor,'profession-26');rt.start(a.actor);
 const headers=x=>({authorization:`Bearer ${x.token}`,'x-connection-epoch':String(x.epoch)});
 async function command(type,payload,id){return post(`/run/${run.id}/command`,{actor:a.actor,generation:rt.state.generation,commandId:id,type,payload},headers(a));}
 const x={rt,command:(type,payload,actor=a.actor,commandId='setup-'+Math.random())=>rt.command({actor,generation:rt.state.generation,commandId,type,payload})};
 const bracelet=Object.values(rt.state.items).find(i=>i.typeId==='D147');move(x,bracelet.nodeRole,a.actor);x.command('acquire',{itemId:bracelet.id});await command('world',{action:'wear-item',data:{itemId:bracelet.id}},'wear');
 for(const [type,subject] of [['garbled-director-message',a.actor],['infection',b.actor],['panic',b.actor],['possession',a.actor]])await command('world',{action:'apply-status',data:{subjectType:'player',subjectId:subject,type,durationMs:30000}},type);
 const states={};for(const [name,h] of [['a',headers(a)],['b',headers(b)],['anon',{}],['stale',{...headers(a),'x-connection-epoch':'999'}]]){const res=await fetch(base+`/run/${run.id}/state`,{headers:h});assert.equal(res.status,200);states[name]=(await res.json()).state;}
 assert.match(states.a.players[a.actor].world.directorMessage,/garbled/);
 for(const name of ['b','anon','stale']){const v=states[name];assert.equal(v.players[a.actor].world.directorMessage,undefined);assert.ok(!v.events.some(e=>e.type==='status-cleanse-passive-consumed'&&e.actor===a.actor));assert.ok(!v.events.some(e=>e.action==='apply-status'&&e.subjectId===a.actor));}
 for(const name of ['a','anon','stale'])assert.ok(!states[name].events.some(e=>e.action==='apply-status'&&e.subjectId===b.actor));
 assert.ok(states.b.events.some(e=>e.action==='apply-status'&&e.subjectId===b.actor&&e.statusType==='infection'));assert.ok(states.a.events.some(e=>e.type==='status-cleanse-passive-consumed'));
 assert.ok(states.a.worldEffects.statuses.some(e=>e.subjectId===b.actor&&e.type==='panic'),'shared panic remains available for teammate targeting');
});

test('shared curse and panic retain teammate target eligibility on the actual client rule',()=>{
 const vm=require('node:vm'),r=rig(layouts[0]);status(r,'curse','player','b');status(r,'panic','player','b');
 const state=r.rt.snapshot('a'),src=fs.readFileSync(path.join(__dirname,'app.mjs'),'utf8');
 const context={state,actor:'a'};vm.createContext(context);vm.runInContext(src.slice(src.indexOf('function cleanseItemRule'),src.indexOf('function itemRule')),context);
 for(const id of ['D08','D72','D92'])assert.ok(context.cleanseItemRule(C.itemDefinition(id),state.players.a).targets.some(row=>row[0]==='player:b'),id);
});
