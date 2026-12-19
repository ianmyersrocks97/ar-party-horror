'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {ContentRuntime}=require('./runtime.cjs'),C=require('./catalog.cjs'),S=require('./storage.cjs');
const Garment=require('./garment-ward-items.cjs'),W=require('./world-effects.cjs'),Cleanse=require('./status-cleanse-items.cjs'),Checkpoint=require('./session-checkpoints.cjs');
const {layouts}=require('../contract.cjs');
function rig(room=layouts[0]){
 let time=1000,seq=0;const rt=new ContentRuntime({room,layout:S.fixture(room),now:()=>time});
 for(const id of ['a','b']){rt.join(id);rt.choose(id,'profession-26');}rt.start('a','H1-01.burn-the-darkness');
 return {rt,command(type,payload,actor='a',commandId='garment-'+(++seq)){return rt.command({actor,commandId,generation:rt.state.generation,type,payload});},get time(){return time;},advance(ms){time+=ms;rt.tick();}};
}
function move(r,to,id='a'){
 const queue=[[r.rt.state.players[id].nodeRole,[]]],seen=new Set();
 while(queue.length){const[at,steps]=queue.shift();if(seen.has(at))continue;seen.add(at);if(at===to){for(const nodeRole of steps)r.command('move',{nodeRole},id);return;}for(const[a,b]of r.rt.room.graph.edges){const next=a===at?b:b===at?a:null;if(next)queue.push([next,[...steps,next]]);}}
 throw Error('No path');
}
function acquire(r,wear=true,id='a'){
 const item=Object.values(r.rt.state.items).find(x=>x.typeId==='D56');assert.ok(item,'D56 must be a canonical runtime item');
 move(r,item.nodeRole,id);r.command('acquire',{itemId:item.id},id);
 if(wear)r.command('world',{action:'wear-item',data:{itemId:item.id}},id);return item;
}
function incoming(id='incoming-1',subjectId='a',extra={}){return {subjectType:'player',subjectId,type:'curse',sourceId:'DEV-STIMULUS',incomingId:id,origin:{kind:'dev-stimulus',id},...extra};}
function curse(r,commandId='curse-1',target='a',extra={}){return r.command('world',{action:'apply-status',data:{subjectType:'player',subjectId:target,type:'curse',durationMs:30000,...extra}},'b',commandId);}
function count(rt,id='a'){return [...(rt.state.worldEffects?.statuses||[]),...(rt.state.statusCleanseItems?.statuses||[])].filter(x=>x.subjectType==='player'&&x.subjectId===id&&x.type==='curse').length;}
function entry(r){return {runtime:r.rt,opened:1000,tokens:new Map(['a','b'].map((actor,i)=>[(i+1).toString(16).repeat(48),{actor,epoch:1,lastSeen:r.time}]))};}

for(const room of layouts){
 test('unavailable garment binding is a pure private view and cannot spend or save: '+room.roomId,()=>{
  for(const campaign of [null,{}, {roundKey:'another-round'}, {runId:'another-run',sourceHauntId:'H1-02'}]){
   const r=rig(structuredClone(room)),it=acquire(r),rt=r.rt;
   rt.state.extensions={campaign};const before=JSON.stringify(rt.state.garmentWardItems),resources=[it.uses,it.spent,rt.state.players.a.sanity];
   const view=rt.snapshot('a');assert.equal(view.players.a.garmentWard.active,false);assert.equal(view.players.a.garmentWard.unavailable,true);
   assert.deepEqual(view.players.a.garmentWard.wornItemIds,[]);assert.equal(view.garmentWardItems,undefined);
   assert.equal(JSON.stringify(rt.state.garmentWardItems),before);assert.deepEqual([it.uses,it.spent,rt.state.players.a.sanity],resources);
   assert.throws(()=>W.applyStatus(rt,incoming('unavailable')));assert.deepEqual([it.uses,it.spent,rt.state.players.a.sanity],resources);
   assert.throws(()=>Checkpoint.validate(Checkpoint.pack(entry(r))));delete rt.state.extensions;
   assert.equal(rt.snapshot('a').players.a.garmentWard.active,true,'a pure read never resets or revokes valid original authority');
   curse(r);assert.equal(it.uses,0);
  }
 });
 test('every incoming producer binds authority before callbacks: '+room.roomId,()=>{
  const modes=['session','actor','item','player-map','item-map','store','room','revision','geometry','phase','generation','lifecycle','inventory','wear','clock'];
  for(const producer of ['command','cleanse','world','stimulus'])for(const mode of modes){
   const r=rig(structuredClone(room)),it=acquire(r),rt=r.rt,old=rt.state,clock=rt.now;let called=false;
   const replacementClock=()=>1000;
   rt.now=()=>{
    if(!called){called=true;
     if(mode==='session')rt.state=structuredClone(old);
     if(mode==='actor')old.players.a={...old.players.a};
     if(mode==='item')old.items[it.id]={...it};
     if(mode==='player-map')old.players={...old.players};
     if(mode==='item-map')old.items={...old.items};
     if(mode==='store')old.garmentWardItems=structuredClone(old.garmentWardItems);
     if(mode==='room')rt.room=structuredClone(rt.room);
     if(mode==='revision'){old.roomRevision++;rt.room.revision++;}
     if(mode==='geometry')rt.room.graph.edges=rt.room.graph.edges.slice(1);
     if(mode==='phase')old.phaseId='callback-phase';
     if(mode==='generation')old.generation++;
     if(mode==='lifecycle')old.lifecycle='STOPPED';
     if(mode==='inventory')old.players.a.inventory=[];
     if(mode==='wear')it.worn=false;
     if(mode==='clock')rt.now=replacementClock;
    }
    return 1000;
   };
   let error;
   try{
    if(producer==='command')curse(r,'boundary');
    if(producer==='cleanse')Cleanse.recordStatus(rt,incoming('boundary','a',{durationMs:30000}));
    if(producer==='world')W.applyStatus(rt,incoming('boundary','a',{durationMs:30000}));
    if(producer==='stimulus')require('./world-runtime.cjs').stimulus(rt,'b','apply-status',{subjectType:'player',subjectId:'a',type:'curse',durationMs:30000});
   }catch(e){error=e;}
   assert.equal(called,true,producer+':'+mode+' must exercise callback');
   assert.ok(error,producer+':'+mode+' rejects changed authority');
   assert.equal(it.uses,1,producer+':'+mode+' original token');
   assert.equal(rt.state.items[it.id].uses,1,producer+':'+mode+' current token');
   assert.equal(rt.seen.has('b:boundary'),false,producer+':'+mode+' no unpaid retry receipt');
   if(mode==='session')assert.notEqual(rt.state,old,'external replacement is preserved');
   if(mode==='clock')assert.equal(rt.now,replacementClock,'external clock replacement is preserved');
   rt.now=clock;
  }
 });
 test('paid receipt is recorded before a later event changes context: '+room.roomId,()=>{
  const r=rig(structuredClone(room)),it=acquire(r),event=r.rt.event,old=r.rt.state;
  r.rt.event=function(type,...rest){if(type==='dev-world-stimulus'){this.state=structuredClone(this.state);throw Error('event replaced session');}return event.call(this,type,...rest);};
  assert.throws(()=>curse(r,'paid-replacement'),/event replaced session/);
  assert.equal(it.uses,0);assert.equal(r.rt.state.items[it.id].uses,0);assert.notEqual(r.rt.state,old);
  assert.equal(r.rt.seen.has('b:paid-replacement'),true);assert.equal(r.rt.state.garmentWardItems.used.length,1);
  r.rt.event=event;curse(r,'paid-replacement');assert.equal(count(r.rt),0);
 });
 test('ordinary effect expiry during the pre-command tick remains valid: '+room.roomId,()=>{
  const r=rig(structuredClone(room)),it=acquire(r);
  r.rt.state.worldEffects.statuses.push({subjectType:'player',subjectId:'a',type:'light',sourceId:'D08',expiresAt:999});
  curse(r);assert.equal(it.uses,0);assert.equal(count(r.rt),0);
  assert.equal(r.rt.state.worldEffects.statuses.some(x=>x.type==='light'),false);
 });
}

test('D56 appends one source-linked passive after the exact prior104 placements',()=>{
 assert.equal(C.itemTypes.length,210);assert.equal(C.instanceIds.length,237);
 assert.equal(C.NINTH_ROSTER_INSTANCE_IDS.length,104);assert.deepEqual(C.instanceIds.slice(0,104),C.NINTH_ROSTER_INSTANCE_IDS);
 assert.deepEqual(C.instanceIds.slice(104,105).map(x=>x.typeId),['D56']);
 const row=C.itemDefinition('D56');assert.equal(row.uses,1);assert.equal(row.cost,0);assert.equal(row.garmentWardEffect,true);assert.match(row.status,/DRAFT/);
 assert.match(row.provenance,/GENUINE_GUESS/);assert.equal(row.sourceText,Garment.ROW.source.text);
});
for(const room of layouts){
 test('worn D56 blocks one real DEV curse at zero cost and exact command replay stays blocked: '+room.roomId,()=>{
  const r=rig(room),it=acquire(r),p=r.rt.state.players.a,stats=[p.health,p.sanity,it.readyAt];
  const request=incoming();assert.equal(Garment.queryIncomingCurse(r.rt,request).blocked,true);assert.equal(Garment.queryIncomingCurse(r.rt,request).blocked,true);assert.equal(it.uses,1);
  curse(r);assert.equal(it.uses,0);assert.equal(it.spent,true);assert.equal(count(r.rt),0);assert.deepEqual([p.health,p.sanity,it.readyAt],stats);
  assert.equal(r.rt.state.garmentWardItems.used.length,1);curse(r);assert.equal(count(r.rt),0);assert.equal(r.rt.state.garmentWardItems.used.length,1);
  assert.throws(()=>curse(r,'curse-1','b'),/Duplicate command mismatch/);curse(r,'curse-2');assert.equal(count(r.rt),1);
 });
 test('unworn token permits curses, and panic or anchor curse never consumes D56: '+room.roomId,()=>{
  const r=rig(room),it=acquire(r,false);curse(r);assert.equal(it.uses,1);assert.equal(count(r.rt),1);
  r.command('world',{action:'wear-item',data:{itemId:it.id}});
  r.command('world',{action:'apply-status',data:{subjectType:'player',subjectId:'a',type:'panic',durationMs:30000}},'b');assert.equal(it.uses,1);
  W.applyStatus(r.rt,{subjectType:'anchor',subjectId:'mouth',type:'curse',sourceId:'DEV-STIMULUS',origin:{kind:'dev-stimulus',id:'anchor-curse'}});assert.equal(it.uses,1);
  curse(r,'curse-2');assert.equal(it.uses,0);assert.equal(count(r.rt),1,'Existing curse stays; only new incoming curse blocked');
 });
 test('both central typed status producers consume the same D56 guard and exact ID receipt: '+room.roomId,()=>{
  for(const first of [W.applyStatus,Cleanse.recordStatus]){const r=rig(room),it=acquire(r),req=incoming('shared-id');const result=first(r.rt,req);assert.equal(result.applied,false);assert.equal(it.uses,0);assert.equal(count(r.rt),0);const next=first===W.applyStatus?Cleanse.recordStatus:W.applyStatus;assert.equal(next(r.rt,req).applied,false);assert.equal(count(r.rt),0);assert.throws(()=>next(r.rt,{...req,subjectId:'b'}),/reused|different|mismatch/i);assert.equal(count(r.rt,'b'),0);}
 });
 test('invalid or already-expired status does not spend the passive: '+room.roomId,()=>{
  const r=rig(room),it=acquire(r);
  for(const req of [incoming('bad',{bad:true}),incoming('bad','missing'),incoming('bad','a',{sourceId:'missing-item',origin:undefined}),incoming('bad','a',{durationMs:-1})])assert.throws(()=>W.applyStatus(r.rt,req));
  for(const writer of [W.applyStatus,Cleanse.recordStatus]){const req=incoming('expired','a',{durationMs:0});try{writer(r.rt,req);}catch{}assert.equal(it.uses,1);assert.equal(r.rt.state.garmentWardItems.used.length,0);}
 });
 test('downed and disconnected targets remain eligible; active actor supplies DEV stimulus: '+room.roomId,()=>{
  const r=rig(room),it=acquire(r);r.rt.state.players.a.health=0;r.rt.disconnect('a');curse(r);assert.equal(it.uses,0);assert.equal(r.rt.state.players.a.health,0);assert.equal(count(r.rt),0);
 });
 test('receipt survives event or snapshot failure and command retry without another status: '+room.roomId,()=>{
  for(const mode of ['event','snapshot']){const r=rig(room),it=acquire(r),original=r.rt[mode];r.rt[mode]=function(...args){if(mode==='snapshot'||args[0]==='dev-world-stimulus')throw Error('lost response');return original.apply(this,args);};assert.throws(()=>curse(r,'lost'),/lost response/);assert.equal(it.uses,0);assert.equal(r.rt.seen.has('b:lost'),true);r.rt[mode]=original;curse(r,'lost');assert.equal(count(r.rt),0);assert.equal(r.rt.state.garmentWardItems.used.length,1);}
 });
 test('checkpoint and reconnect retain paid receipt and strip internal data from all phone viewers: '+room.roomId,()=>{
  const r=rig(room),it=acquire(r);curse(r);const record=Checkpoint.pack(entry(r)),before=JSON.stringify(record);Checkpoint.validate(record);assert.equal(JSON.stringify(record),before);
  const restored=Checkpoint.unpack(record,{now:()=>2000}).runtime;restored.join('a');restored.join('b');restored.command({actor:'b',commandId:'curse-1',generation:restored.state.generation,type:'world',payload:{action:'apply-status',data:{subjectType:'player',subjectId:'a',type:'curse',durationMs:30000}}});assert.equal(restored.state.items[it.id].uses,0);assert.equal(count(restored),0);
  const bad=structuredClone(record);bad.state.garmentWardItems.used[0].receipt.actorId='b';assert.throws(()=>Checkpoint.validate(bad));
  restored.state.players.b.garmentWard={secret:'forged'};
  for(const viewer of [null,'a','b']){const snap=restored.snapshot(viewer);assert.equal(snap.garmentWardItems,undefined);for(const p of Object.values(snap.players))if(p.id!==viewer)assert.equal(p.garmentWard,undefined);if(viewer==='a'){assert.equal(snap.players.a.garmentWard.blockedThisHaunt,true);assert.equal(JSON.stringify(snap.players.a.garmentWard).includes('incomingId'),false);}}
 });
}
for(const room of layouts){
 test('prior104 layout migrates without writing until explicit save: '+room.roomId,()=>{
  const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),folder=fs.mkdtempSync(path.join(os.tmpdir(),'garment-layout-'));
  try{const layout=S.fixture(room);layout.instances=layout.instances.slice(0,104);layout.revision=6;layout.instances[0].offsetMeters=[.02,.15,.25];fs.mkdirSync(path.join(folder,'content'));const file=path.join(folder,'content',room.roomId+'.json'),bytes=JSON.stringify(layout);fs.writeFileSync(file,bytes);const next=S.readLayout(folder,room.roomId,room);assert.equal(next.instances.length,237);assert.deepEqual(next.instances.slice(0,104),layout.instances);assert.equal(next.instances[104].typeId,'D56');assert.equal(next.revision,6);assert.equal(fs.readFileSync(file,'utf8'),bytes);assert.equal(S.saveLayout(folder,room.roomId,next,room).revision,7);assert.equal(JSON.parse(fs.readFileSync(file,'utf8')).instances.length,237);}
  finally{assert.ok(path.resolve(folder).startsWith(path.resolve(os.tmpdir())+path.sep));fs.rmSync(folder,{recursive:true,force:true});}
 });
 test('manual use and missing replay identity cannot spend a worn passive: '+room.roomId,()=>{
  const r=rig(room),it=acquire(r),p=r.rt.state.players.a,before=[it.uses,it.readyAt,p.sanity];
  assert.throws(()=>r.command('use',{itemId:it.id,target:'player:a'}),/passive|worn|target/i);assert.deepEqual([it.uses,it.readyAt,p.sanity],before);
  for(const writer of [W.applyStatus,Cleanse.recordStatus]){assert.throws(()=>writer(r.rt,{subjectType:'player',subjectId:'a',type:'curse',sourceId:[...W.ITEMS.keys()][0]}),/stable incoming ID/i);assert.equal(it.uses,1);assert.equal(count(r.rt),0);}
 });
 test('blocked ID stays blocked after phase changes while fresh stale-phase curse costs nothing: '+room.roomId,()=>{
  const r=rig(room),it=acquire(r),req=incoming('phase-replay');req.phaseId=require('./phase-identity.cjs').currentPhaseId(r.rt.state);assert.equal(W.applyStatus(r.rt,req).applied,false);r.rt.state.phaseId='next-phase';assert.equal(Cleanse.recordStatus(r.rt,req).applied,false);assert.equal(count(r.rt),0);assert.equal(it.uses,0);
  const fresh=rig(room),token=acquire(fresh),stale=incoming('fresh-stale','a',{phaseId:require('./phase-identity.cjs').currentPhaseId(fresh.rt.state)});fresh.rt.state.phaseId='next-phase';W.applyStatus(fresh.rt,stale);assert.equal(token.uses,1);assert.equal(fresh.rt.state.garmentWardItems.used.length,0);W.tickWorldEffects(fresh.rt);assert.equal(count(fresh.rt),0);
 });
}
