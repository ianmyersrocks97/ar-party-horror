'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {ContentRuntime}=require('./runtime.cjs'),S=require('./storage.cjs'),C=require('./catalog.cjs'),Checkpoint=require('./session-checkpoints.cjs'),Cross=require('./crossing-ward-items.cjs'),{layouts}=require('../contract.cjs');
function rig(room){let now=1000,seq=0;const rt=new ContentRuntime({room:structuredClone(room),layout:S.fixture(room),now:()=>now});rt.join('a');rt.join('b');rt.choose('a','profession-26');rt.choose('b','profession-39');rt.start('a','H1-01.burn-the-darkness');const r={rt,get now(){return now},set now(n){now=n},command(actor,type,payload={},id){return rt.command({actor,type,payload,commandId:id||'cross-'+(++seq),generation:rt.state.generation});}};return r;}
function move(r,to,id='a'){const rt=r.rt,q=[[rt.state.players[id].nodeRole,[]]],seen=new Set();while(q.length){const [at,steps]=q.shift();if(seen.has(at))continue;seen.add(at);if(at===to){for(const nodeRole of steps)r.command(id,'move',{nodeRole});return;}for(const [a,b]of rt.room.graph.edges){const n=a===at?b:b===at?a:null;if(n)q.push([n,[...steps,n]]);}}throw Error('No graph path');}
function acquire(r,type){const item=Object.values(r.rt.state.items).find(x=>x.typeId===type);move(r,item.nodeRole);r.command('a','acquire',{itemId:item.id});return item;}
function fixture(r,nodeRole,species='ghost',nextNode='tribute-door'){r.command('a','world',{action:'monster-fixture',data:{monsterId:'dev-haunt',kind:'normal',species,nodeRole,previousNode:nodeRole==='hall-fork'?'hall':'hall-fork',nextNode}});}
function cross(r,to,nextNode){return r.command('a','world',{action:'monster-cross',data:{monsterId:'dev-haunt',anchorId:to,nodeRole:to,nextNode}});}
function use(r,item,target='anchor:tribute-door',id){return r.command('a','use',{itemId:item.id,target},id);}
function entry(r){return {runtime:r.rt,opened:1000,tokens:new Map(['a','b'].map((actor,i)=>[(i+1).toString(16).repeat(48),{actor,epoch:1,lastSeen:r.now}]))};}
for(const room of layouts){
 test('D203 real crossing, light and exact expiry preserve movement trail: '+room.roomId,()=>{
  const r=rig(room),rt=r.rt,item=acquire(r,'D203');move(r,'tribute-door');fixture(r,'hall-fork');use(r,item);assert.equal(item.uses,1);assert.equal(item.readyAt,31000);assert.equal(rt.state.players.a.sanity,90);
  const before=structuredClone(rt.state.monsters['dev-haunt']);const trail=JSON.stringify(rt.state.professionTracking);const alarms=JSON.stringify(rt.state.worldEffects.alarms);cross(r,'tribute-door','spine');assert.deepEqual(rt.state.monsters['dev-haunt'],before);assert.equal(JSON.stringify(rt.state.professionTracking),trail);assert.equal(JSON.stringify(rt.state.worldEffects.alarms),alarms);assert.ok(rt.snapshot('a').players.a.world.litAnchors.includes('tribute-door'));
  fixture(r,'tribute-door','ghost','hall-fork');cross(r,'hall-fork','hall');assert.equal(rt.state.monsters['dev-haunt'].nodeRole,'tribute-door');
  fixture(r,'hall-fork','demon');cross(r,'tribute-door','spine');assert.equal(rt.state.monsters['dev-haunt'].nodeRole,'tribute-door');
  fixture(r,'hall-fork');r.now=30999;cross(r,'tribute-door','spine');assert.equal(rt.state.monsters['dev-haunt'].nodeRole,'hall-fork');r.now=31000;cross(r,'tribute-door','spine');assert.equal(rt.state.monsters['dev-haunt'].nodeRole,'tribute-door');assert.equal(rt.snapshot('a').players.a.world.litAnchors.includes('tribute-door'),false);
 });
 test('D259 actual door placement rejects other anchors and blocks every DEV species: '+room.roomId,()=>{
  const r=rig(room),it=acquire(r,'D259');move(r,'hall');assert.throws(()=>use(r,it,'anchor:hall'));assert.equal(it.uses,2);assert.equal(r.rt.state.players.a.sanity,100);move(r,'tribute-door');use(r,it);assert.equal(it.uses,1);assert.equal(it.readyAt,21000);assert.equal(r.rt.state.players.a.sanity,100);
  for(const species of ['ghost','demon','minotaur','spirit']){fixture(r,'hall-fork',species);cross(r,'tribute-door','spine');assert.equal(r.rt.state.monsters['dev-haunt'].nodeRole,'hall-fork',species);}
  assert.equal(r.rt.snapshot('a').players.a.world.litAnchors.includes('tribute-door'),false);assert.ok(r.rt.snapshot('a').players.a.world.crossingWards.some(x=>x.sourceId==='D259'));
  r.now=31000;cross(r,'tribute-door','spine');assert.equal(r.rt.state.monsters['dev-haunt'].nodeRole,'tribute-door');
 });
 test('paid placements survive drop, transfer, cold restore and exact command retry: '+room.roomId,()=>{
  const r=rig(room),it=acquire(r,'D203');move(r,'tribute-door');use(r,it,'anchor:tribute-door','paid');r.command('a','drop',{itemId:it.id});move(r,'tribute-door','b');r.command('b','acquire',{itemId:it.id});fixture(r,'hall-fork');
  const record=Checkpoint.pack(entry(r));assert.doesNotThrow(()=>Checkpoint.validate(record));const restored=Checkpoint.unpack(record,{now:()=>r.now});r.rt=restored.runtime;const rt=restored.runtime;rt.join('a');rt.join('b');
  assert.deepEqual(rt.state.objective.holds,{});assert.equal(rt.state.items[it.id].owner,'b');assert.equal(rt.state.items[it.id].uses,1);assert.equal(Cross.canCross(rt,{monsterId:'dev-haunt',fromAnchorId:'hall-fork',toAnchorId:'tribute-door'}),false);
  rt.command({actor:'a',type:'use',payload:{itemId:it.id,target:'anchor:tribute-door'},commandId:'paid',generation:rt.state.generation});assert.equal(rt.state.items[it.id].uses,1);assert.equal(rt.state.players.a.sanity,90);
  for(const mutate of [s=>s.crossingWardItemsI010.placements[0].phaseId='foreign',s=>s.crossingWardItemsI010.placements[0].actorId='foreign',s=>s.crossingWardItemsI010.nextPlacement=0]){const bad=structuredClone(record);mutate(bad.state);assert.throws(()=>Checkpoint.validate(bad));}
 });
 test('ledger records paid use before observer failure or state replacement: '+room.roomId,()=>{
  for(const mode of ['event','snapshot','replacement']){const r=rig(room),rt=r.rt,it=acquire(r,'D203');move(r,'tribute-door');const original=rt.event,shot=rt.snapshot,oldState=rt.state;
   if(mode==='snapshot')rt.snapshot=function(){throw Error('snapshot observer');};else rt.event=function(type,...args){if(type==='crossing-ward-placed'){if(mode==='replacement')this.newSession();throw Error('event observer');}return original.call(this,type,...args);};
   assert.throws(()=>use(r,it,'anchor:tribute-door','observer'));assert.equal(it.uses,1);assert.equal(oldState.players.a.sanity,90);rt.event=original;rt.snapshot=shot;
   if(mode==='replacement'){assert.equal(rt.state.items[it.id].uses,2);assert.notEqual(rt.state.generation,oldState.generation);}else{assert.ok(rt.seen.has('a:observer'));use(r,it,'anchor:tribute-door','observer');assert.equal(it.uses,1);assert.equal(rt.state.crossingWardItemsI010.placements.length,1);}
  }
 });
 test('pre-tick clock replacements cannot debit a different use context: '+room.roomId,()=>{
  for(const mode of ['state','room','actor','item','phase','position','resource','clock'])for(const boundary of [1,4,8]){
   const r=rig(room),rt=r.rt,it=acquire(r,'D203');move(r,'tribute-door');const actor=rt.state.players.a,clock=rt.now;let calls=0;
   rt.now=()=>{if(++calls===boundary){if(mode==='state')rt.state=structuredClone(rt.state);if(mode==='room')rt.room=structuredClone(rt.room);if(mode==='actor')rt.state.players.a={...actor};if(mode==='item')rt.state.items[it.id]={...it};if(mode==='phase')rt.state.phaseId='different';if(mode==='position')actor.nodeRole='hall';if(mode==='resource')actor.sanity=80;if(mode==='clock')rt.now=()=>r.now;}return r.now;};
   assert.throws(()=>use(r,it));assert.equal(it.uses,2,mode+boundary);assert.equal(rt.state.items[it.id].uses,2);assert.equal(actor.sanity,mode==='resource'?80:100);if(mode!=='clock')rt.now=clock;
  }
 });
 test('public views hide raw provenance and STOP/replay remove placements: '+room.roomId,()=>{
  const r=rig(room),rt=r.rt,it=acquire(r,'D203');move(r,'tribute-door');use(r,it);for(const viewer of [null,'a','b']){const s=rt.snapshot(viewer);assert.equal(s.crossingWardItemsI010,undefined);assert.deepEqual(Object.keys(s.players.a.world.crossingWards[0]).sort(),['anchorId','doorOnly','emitsAnchorLight','expiresAt','sourceId']);}
  r.command('a','stop');assert.equal(rt.state.crossingWardItemsI010,undefined);assert.deepEqual(rt.snapshot('a').players.a.world.crossingWards,[]);rt.newSession();assert.equal(rt.state.crossingWardItemsI010,undefined);assert.equal(rt.state.items[it.id].uses,2);
 });
 test('105 saved placements append two crossing items only on explicit save: '+room.roomId,()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cross-layout-'));try{const old=S.fixture(room);old.instances=old.instances.slice(0,105);old.revision=7;old.instances[0].offsetMeters=[.02,.15,.25];fs.mkdirSync(path.join(dir,'content'));const file=path.join(dir,'content',room.roomId+'.json'),bytes=JSON.stringify(old);fs.writeFileSync(file,bytes);const next=S.readLayout(dir,room.roomId,room);assert.equal(next.instances.length,200);assert.deepEqual(next.instances.slice(0,105),old.instances);assert.deepEqual(next.instances.slice(105,107).map(x=>x.typeId),['D203','D259']);assert.equal(fs.readFileSync(file,'utf8'),bytes);assert.equal(S.saveLayout(dir,room.roomId,next,room).revision,8);assert.equal(JSON.parse(fs.readFileSync(file,'utf8')).instances.length,200);}finally{fs.rmSync(dir,{recursive:true,force:true});}
 });
}
test('crossing catalog appends exactly two source rows to the105 prefix',()=>{assert.equal(C.itemTypes.length,173);assert.equal(C.instanceIds.length,200);assert.equal(C.TENTH_ROSTER_INSTANCE_IDS.length,105);assert.deepEqual(C.instanceIds.slice(0,105),C.TENTH_ROSTER_INSTANCE_IDS);assert.deepEqual(C.itemTypes.filter(x=>x.crossingWardEffect).map(x=>[x.id,x.cost,x.uses,x.cooldownMs]),[['D203',10,2,30000],['D259',0,2,20000]]);});
for(const room of layouts){
 test('crossing rejects changed authority before moving or recording effects: '+room.roomId,()=>{
  for(const mode of ['state','room','monster','map','position','phase','generation','revision','ward-delete','ward-clone','placements-clone','placement-clone','placement-change','world-ward','clock']){
   const r=rig(room),rt=r.rt,it=acquire(r,'D203');move(r,'tribute-door');use(r,it);fixture(r,'hall-fork');
   const s=rt.state,m=s.monsters['dev-haunt'],trail=JSON.stringify(s.professionTracking),alarms=JSON.stringify(s.worldEffects.alarms),clock=()=>31000;
   rt.now=()=>{if(mode==='state')rt.state=structuredClone(s);if(mode==='room')rt.room=structuredClone(rt.room);if(mode==='monster')s.monsters['dev-haunt']={...m};if(mode==='map')s.monsters={...s.monsters};if(mode==='position')m.nodeRole='hall';if(mode==='phase')s.phaseId='changed';if(mode==='generation')s.generation++;if(mode==='revision'){s.roomRevision++;rt.room.revision++;}if(mode==='ward-delete')delete s.crossingWardItemsI010;if(mode==='ward-clone')s.crossingWardItemsI010=structuredClone(s.crossingWardItemsI010);if(mode==='placements-clone')s.crossingWardItemsI010.placements=[...s.crossingWardItemsI010.placements];if(mode==='placement-clone')s.crossingWardItemsI010.placements[0]={...s.crossingWardItemsI010.placements[0]};if(mode==='placement-change')s.crossingWardItemsI010.placements[0].expiresAt=99999;if(mode==='world-ward')s.worldEffects.wards.push({anchorId:'tribute-door',sourceId:'D208'});if(mode==='clock')rt.now=clock;return 31000;};
   assert.throws(()=>require('./world-runtime.cjs').crossMonster(rt,'dev-haunt','tribute-door','tribute-door','spine'),/crossing/i,mode);
   assert.equal(m.nodeRole,mode==='position'?'hall':'hall-fork',mode);assert.equal(rt.state.monsters['dev-haunt'].nodeRole,mode==='position'?'hall':'hall-fork',mode);assert.equal(JSON.stringify(s.professionTracking),trail,mode);assert.equal(JSON.stringify(s.worldEffects.alarms),alarms,mode);if(mode==='clock')assert.equal(rt.now,clock);
  }
 });
 test('crossing uses one clock and finishes trail and alarms before observers: '+room.roomId,()=>{
  const r=rig(room),rt=r.rt,it=acquire(r,'D203');move(r,'tribute-door');use(r,it);fixture(r,'hall-fork');
  const s=rt.state,m=s.monsters['dev-haunt'];s.worldEffects.alarms.push({sourceId:'D216',anchorId:'tribute-door',armed:true,revealDurationMs:5000});
  let reads=0,observed=0;rt.now=()=>{reads++;return 31000;};const event=rt.event;
  rt.event=function(type,...args){if(type==='world-alarm-triggered'){observed++;assert.equal(m.nodeRole,'tribute-door');assert.equal(s.professionTracking.entries['dev-haunt'].departedNode,'hall-fork');assert.equal(s.worldEffects.alarms[0].armed,false);assert.equal(s.worldEffects.reveals.at(-1).expiresAt,36000);}return event.call(this,type,...args);};
  assert.equal(require('./world-runtime.cjs').crossMonster(rt,'dev-haunt','tribute-door','tribute-door','spine').crossed,true);assert.equal(reads,1);assert.equal(observed,1);
 });
 test('crossing observer replacement preserves callback state and complete old effects: '+room.roomId,()=>{
  const r=rig(room),rt=r.rt;fixture(r,'hall-fork');const s=rt.state,m=s.monsters['dev-haunt'];s.worldEffects.alarms.push({sourceId:'D216',anchorId:'tribute-door',armed:true,revealDurationMs:5000});
  let replacement;rt.event=function(type){if(type==='world-alarm-triggered'){replacement=structuredClone(this.state);replacement.phaseId='callback-phase';this.state=replacement;}};
  assert.throws(()=>require('./world-runtime.cjs').crossMonster(rt,'dev-haunt','tribute-door','tribute-door','spine'),/context changed/);assert.equal(rt.state,replacement);assert.equal(rt.state.phaseId,'callback-phase');assert.equal(m.nodeRole,'tribute-door');assert.equal(s.professionTracking.entries['dev-haunt'].departedNode,'hall-fork');assert.equal(s.worldEffects.alarms[0].armed,false);
 });
}
