'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {ContentRuntime}=require('./runtime.cjs'),Storage=require('./storage.cjs'),Checkpoint=require('./session-checkpoints.cjs'),Web=require('./web-haunts.cjs'),Queen=require('./queen-vent-runtime.cjs'),{layouts}=require('../contract.cjs'),{createSceneServer}=require('../../server.cjs');
function rig(room=layouts[0]){
 let now=1000,serial=0;const rt=new ContentRuntime({room,layout:Storage.fixture(room),now:()=>now});for(const id of ['p0','p1','p2'])rt.join(id);rt.choose('p0','profession-4');
 const cmd=(type,payload={},actor='p0',commandId=`queen-${++serial}`)=>rt.command({actor,commandId,generation:rt.state.generation,type,payload});
 cmd('start',{scenarioId:'H3-01.the-queen'});return{rt,cmd,set:n=>{now=n;},get now(){return now;},vent:{holdId:'vent-input',seq:1},door:{holdId:'door-input',seq:1}};
}
function moveTo(r,id,to){const queue=[[r.rt.state.players[id].nodeRole,[]]],seen=new Set();while(queue.length){const[at,steps]=queue.shift();if(seen.has(at))continue;seen.add(at);if(at===to){for(const nodeRole of steps)r.cmd('move',{nodeRole},id);return;}for(const[a,b]of r.rt.room.graph.edges){const next=a===at?b:b===at?a:null;if(next)queue.push([next,[...steps,next]]);}}throw Error('No route');}
function prepare(r,type='D02'){const item=Object.values(r.rt.state.items).find(i=>i.typeId===type);moveTo(r,'p0',item.nodeRole);r.cmd('acquire',{itemId:item.id});moveTo(r,'p0','mouth');moveTo(r,'p1','tribute-door');return item;}
function arm(r,type='D02'){const item=prepare(r,type);r.cmd('use',{itemId:item.id,target:'queen-vent:p1'},'p0','paid-ward');return item;}
function holds(r){r.cmd('begin',{role:'vent-seal',...r.vent});r.cmd('begin',{role:'queen-door',...r.door},'p1');}
function through(r,to){while(r.now<to){r.set(Math.min(to,r.now+1000));r.cmd('renew',r.vent);r.cmd('renew',r.door,'p1');}}
const active=r=>Queen.snapshot(r.rt,'p0').active;
const sealed=r=>r.rt.state.extensions.webHaunts.ventSealCompleted;
function entry(rt){return{runtime:rt,opened:1000,tokens:new Map(Object.keys(rt.state.players).map((id,i)=>[(i+10).toString(16).repeat(48).slice(0,48),{actor:id,epoch:1,lastSeen:1000}]))};}

for(const room of layouts){
 test(`Queen two paid sources and staggered holds require five seconds of overlap: ${room.roomId}`,()=>{
  for(const type of ['D02','D23']){const r=rig(room),item=arm(r,type);assert.equal(item.uses,1);assert.equal(item.readyAt,21000);assert.equal(r.rt.state.players.p0.sanity,90);assert.equal(active(r),true);
   r.cmd('use',{itemId:item.id,target:'queen-vent:p1'},'p0','paid-ward');assert.equal(item.uses,1);assert.throws(()=>r.cmd('use',{itemId:item.id,target:'queen-vent:p2'},'p0','paid-ward'),/Duplicate command mismatch/);
   r.cmd('begin',{role:'vent-seal',...r.vent});r.set(1500);r.cmd('renew',r.vent);r.cmd('begin',{role:'queen-door',...r.door},'p1');through(r,6499);r.cmd('confirm',r.vent);assert.equal(sealed(r),false);r.set(6500);r.cmd('confirm',r.door,'p1');assert.equal(sealed(r),false);r.cmd('confirm',r.vent);assert.equal(sealed(r),true);assert.deepEqual(r.rt.state.objective.holds,{});assert.equal(active(r),false);assert.equal(r.rt.state.lifecycle,'RUNNING');assert.equal(r.rt.state.extensions.webHaunts.phase,1);assert.equal(r.rt.state.events.filter(e=>e.type==='web-vent-sealed').length,1);
   assert.throws(()=>Web.enterHunter(r.rt,Web.createPhaseReporter(1,2,()=>true),{}),/vent-only/);assert.throws(()=>r.cmd('action',{action:'h3-collect:fake'}),/vent-only/);assert.equal(r.rt.state.events.some(e=>e.type==='complete'),false);
  }
 });
 test(`Queen unpaid, wrong source and invalid role cannot create authority: ${room.roomId}`,()=>{
  const r=rig(room);moveTo(r,'p0','mouth');moveTo(r,'p1','tribute-door');r.rt.hasWard=()=>true;holds(r);through(r,6000);r.cmd('confirm',r.vent);assert.equal(sealed(r),false);r.cmd('release',r.vent);r.cmd('release',r.door,'p1');
  const item=prepare(r,'D129'),before=r.rt.state.players.p0.sanity;assert.throws(()=>r.cmd('use',{itemId:item.id,target:'queen-vent:p1'}),/Holy Water|Zamzam/);assert.equal(item.uses,2);assert.equal(r.rt.state.players.p0.sanity,before);
  const fresh=rig(room),water=prepare(fresh);moveTo(fresh,'p1','hall');assert.throws(()=>fresh.cmd('use',{itemId:water.id,target:'queen-vent:p1'}),/Two distinct/);assert.equal(water.uses,2);assert.equal(fresh.rt.state.players.p0.sanity,100);
 });
 test(`Queen interruptions cannot be repaired by returning to the same node or hold: ${room.roomId}`,()=>{
  for(const change of ['move-return','same-node','release','damage','death','disconnect','freeze','stop','cancel-callback']){const r=rig(room),item=arm(r);holds(r);through(r,2000);
   if(change==='move-return'){moveTo(r,'p1','hall');moveTo(r,'p1','tribute-door');}
   if(change==='same-node')r.cmd('move',{nodeRole:'tribute-door'},'p1');
   if(change==='release')r.cmd('release',r.door,'p1');
   if(change==='damage')r.cmd('damage',{kind:'health',amount:20},'p1');
   if(change==='death')r.rt.damage('p1','health',100);
   if(change==='disconnect'){r.rt.disconnect('p1');r.rt.join('p1');}
   if(change==='freeze'){r.rt.state.extensions.webHaunts.participants.p1.status='FROZEN';r.rt.tick();r.rt.state.extensions.webHaunts.participants.p1.status='FREE';}
   if(change==='stop')r.cmd('stop');
   if(change==='cancel-callback'){const h=r.rt.state.objective.holds.p1,emit=r.rt.event;r.rt.event=function(type,...args){emit.call(this,type,...args);if(type==='hold-cancel')this.state.objective.holds.p1=h;};r.rt.cancel('p1');r.rt.event=emit;}
   assert.equal(active(r),false,change);assert.equal(sealed(r),false,change);assert.equal(item.uses,1,change);if(r.rt.state.lifecycle==='RUNNING'){r.set(6000);r.rt.confirm('p0',r.vent);assert.equal(sealed(r),false,change);}
  }
 });
 test(`Queen old lease is checked before renewal at1499/1500ms: ${room.roomId}`,()=>{
  for(const gap of [1499,1500]){const r=rig(room);arm(r);holds(r);r.set(1000+gap);r.cmd('renew',r.vent);r.cmd('renew',r.door,'p1');assert.equal(active(r),gap===1499);if(gap===1499){through(r,6000);r.cmd('confirm',r.vent);assert.equal(sealed(r),true);}}
 });
 test(`Queen private projection and checkpoint retain payment but revoke live holds: ${room.roomId}`,()=>{
  const r=rig(room),item=arm(r);holds(r);r.rt.state.queenVent={token:'forged'};r.rt.state.players.p2.queenVent={active:true};const anonymous=r.rt.snapshot(),owner=r.rt.snapshot('p0'),door=r.rt.snapshot('p1'),peer=r.rt.snapshot('p2');assert.equal(anonymous.queenVent,undefined);for(const p of Object.values(anonymous.players))assert.equal(p.queenVent,undefined);assert.equal(owner.players.p0.queenVent.active,true);assert.equal(owner.players.p1.queenVent,undefined);assert.equal(door.players.p1.queenVent.active,true);assert.deepEqual(peer.players.p2.queenVent,{active:false});assert.equal(peer.events.some(e=>e.type==='queen-vent-ward-used'),false);delete r.rt.state.queenVent;delete r.rt.state.players.p2.queenVent;
  const packed=Checkpoint.pack(entry(r.rt));assert.equal(Checkpoint.validate(packed),packed);const restored=Checkpoint.unpack(packed,{now:()=>2000}).runtime;for(const id of ['p0','p1','p2'])restored.join(id);assert.equal(Queen.snapshot(restored,'p0').active,false);assert.deepEqual(restored.state.objective.holds,{});assert.equal(restored.state.items[item.id].uses,1);assert.equal(restored.state.items[item.id].readyAt,21000);assert.equal(restored.state.players.p0.sanity,90);
  restored.command({actor:'p0',commandId:'paid-ward',generation:restored.state.generation,type:'use',payload:{itemId:item.id,target:'queen-vent:p1'}});assert.equal(restored.state.items[item.id].uses,1);assert.equal(Queen.snapshot(restored,'p0').active,false);
  for(const mutate of [x=>x.state.extensions.webHaunts.phase=2,x=>x.state.objective.roles['queen-door']='hall',x=>x.state.extensions.webHaunts.fixtureId='wrong',x=>x.state.extensions.webHaunts.token={},x=>x.state.extensions.webHaunts.nameCorrect=true]){const bad=structuredClone(packed);mutate(bad);assert.throws(()=>Checkpoint.validate(bad));}
 });
}

test('Queen paid command commits retry ledger before event or snapshot failure',()=>{
 for(const failure of ['event','snapshot']){const r=rig(),item=prepare(r),cmd={actor:'p0',commandId:'response-failed',generation:r.rt.state.generation,type:'use',payload:{itemId:item.id,target:'queen-vent:p1'}},original=r.rt[failure];
  r.rt[failure]=function(...args){if(failure==='snapshot'||args[0]==='queen-vent-ward-used')throw Error('response-failure');return original.apply(this,args);};assert.throws(()=>r.rt.command(cmd),/response-failure/);r.rt[failure]=original;assert.equal(item.uses,1);assert.equal(r.rt.state.players.p0.sanity,90);r.rt.command(cmd);assert.equal(item.uses,1);assert.equal(r.rt.state.players.p0.sanity,90);
 }
});
test('Queen completion clears both inputs before an event failure and fresh replay clears authority',()=>{
 const r=rig();arm(r);holds(r);through(r,6000);const original=r.rt.event;r.rt.event=function(type,...args){if(type==='web-vent-sealed')throw Error('outcome-response');return original.call(this,type,...args);};assert.throws(()=>r.cmd('confirm',r.vent),/outcome-response/);r.rt.event=original;assert.equal(sealed(r),true);assert.deepEqual(r.rt.state.objective.holds,{});r.cmd('confirm',r.vent);assert.equal(active(r),false);r.rt.newSession('H3-01.the-queen');assert.equal(Queen.snapshot(r.rt,'p0').active,false);assert.equal(r.rt.state.lifecycle,'READY');
});

for(const room of layouts)test(`Queen actual authenticated UUID HTTP path and restart: ${room.roomId}`,async t=>{
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'queen-consumer-'));let server,base;async function open(){server=createSceneServer({port:0,sandboxDataRoot:temp});base=`http://127.0.0.1:${(await server.whenReady).port}/sandbox/content/api`;}
 t.after(async()=>{await server?.close();fs.rmSync(temp,{recursive:true,force:true});});await open();
 async function post(url,body,cred){const response=await fetch(base+url,{method:'POST',headers:{'content-type':'application/json',...(cred?{authorization:`Bearer ${cred.token}`,'x-connection-epoch':String(cred.epoch)}:{})},body:JSON.stringify(body)});const value=await response.json();assert.ok(response.ok,JSON.stringify(value));return value;}
 const run=await post('/run',{roomId:room.roomId}),url=`/run/${run.id}`,a=await post(url+'/join',{name:'Sealer'}),b=await post(url+'/join',{name:'Door'});for(const p of [a,b])assert.match(p.actor,/^[0-9a-f-]{36}$/);let serial=0,now=1000;const rt=server.contentManager.runs.get(run.id).runtime;rt.now=()=>now;
 const command=(type,payload,cred=a,id=`http-${++serial}`)=>post(url+'/command',{actor:cred.actor,commandId:id,generation:a.state.generation,type,payload},cred);await command('start',{scenarioId:'H3-01.the-queen'});assert.equal(rt.state.extensions.webHaunts.scope,'QUEEN_VENT_ONLY');assert.deepEqual(Object.keys(rt.state.extensions.webHaunts.participants).sort(),[a.actor,b.actor].sort());assert.throws(()=>Web.start(rt),/Taken candidate/);
 async function move(cred,to){const q=[[rt.state.players[cred.actor].nodeRole,[]]],seen=new Set();while(q.length){const[at,steps]=q.shift();if(seen.has(at))continue;seen.add(at);if(at===to){for(const nodeRole of steps)await command('move',{nodeRole},cred);return;}for(const[x,y]of room.graph.edges){const n=x===at?y:y===at?x:null;if(n)q.push([n,[...steps,n]]);}}throw Error('No HTTP route');}
 const item=Object.values(rt.state.items).find(i=>i.typeId==='D02');await move(a,item.nodeRole);await command('acquire',{itemId:item.id});await move(a,'mouth');await move(b,'tribute-door');await command('use',{itemId:item.id,target:`queen-vent:${b.actor}`},a,'http-paid');assert.equal(item.uses,1);
 const vent={holdId:'http-vent',seq:1},door={holdId:'http-door',seq:1};await command('begin',{role:'vent-seal',...vent});await command('begin',{role:'queen-door',...door},b);for(now=2000;now<=6000;now+=1000){await command('renew',vent);await command('renew',door,b);}now=6000;const result=await command('confirm',vent);assert.equal(result.extensions.webHaunts.ventSealCompleted,true);assert.equal(result.lifecycle,'RUNNING');assert.equal(result.players[a.actor].queenVent.active,false);
 await post(url+'/checkpoint',{epoch:a.epoch},a);await server.close();await open();const resumed=await post(url+'/resume',{},a);a.epoch=resumed.epoch;assert.equal(resumed.state.extensions.webHaunts.ventSealCompleted,true);assert.deepEqual(resumed.state.objective.holds,{});assert.equal(resumed.state.items[item.id].uses,1);const retried=await command('use',{itemId:item.id,target:`queen-vent:${b.actor}`},a,'http-paid');assert.equal(retried.items[item.id].uses,1);assert.equal(retried.players[a.actor].sanity,90);
});

for(const room of layouts)test(`paid continuation cannot emit into a replacement session from observer clock: ${room.roomId}`,()=>{
 const r=rig(room),item=prepare(r),old=r.rt.state,actor=old.players.p0;let injected=false;r.rt.now=()=>{const stack=new Error().stack;if(!injected&&item.uses===1&&stack.includes('at inspect ')&&stack.includes('at Object.observe ')){injected=true;r.rt.newSession('H3-01.the-queen');}return 1000;};let error;try{r.cmd('use',{itemId:item.id,target:'queen-vent:p1'},'p0','paid-before-replace');}catch(e){error=e;}assert.equal(injected,true);assert.ok(error);assert.equal(item.uses,1);assert.equal(actor.sanity,90);assert.equal(r.rt.state.lifecycle,'READY');assert.equal(r.rt.state.events.some(e=>e.type==='queen-vent-ward-used'),false);
});

for(const room of layouts)test(`paid receipt remains retry-safe when observer resets same session: ${room.roomId}`,()=>{
 const r=rig(room),item=prepare(r),actor=r.rt.state.players.p0,oldState=r.rt.state;let injected=false;r.rt.now=()=>{const stack=new Error().stack;if(!injected&&item.uses===1&&stack.includes('at inspect ')&&stack.includes('at Object.observe ')){injected=true;Queen.reset(r.rt);}return 1000;};assert.throws(()=>r.cmd('use',{itemId:item.id,target:'queen-vent:p1'},'p0','paid-reset'),/context changed or interrupted/);assert.equal(injected,true);assert.equal(r.rt.state,oldState);assert.equal(item.uses,1);assert.equal(actor.sanity,90);assert.equal(r.rt.seen.has('p0:paid-reset'),true);assert.equal(r.rt.state.events.some(e=>e.type==='queen-vent-ward-used'),false);r.cmd('use',{itemId:item.id,target:'queen-vent:p1'},'p0','paid-reset');assert.equal(item.uses,1);assert.equal(actor.sanity,90);
});

for(const room of layouts)test(`payment snapshots identity and adapter eligibility before clock: ${room.roomId}`,()=>{
 for(const mode of ['generation','state-id','role','sealed','schema','branch','web-scenario','paired-revision','readonly','item-stock','actor-sanity']){const r=rig(structuredClone(room));if(mode==='state-id')r.rt.state.phaseId='fixed-phase';const item=prepare(r),state=r.rt.state,actor=state.players.p0,original=actor.sanity;let injected=false;r.rt.now=()=>{if(!injected&&new Error().stack.includes('at Object.applyWard ')){injected=true;if(mode==='generation')state.generation++;if(mode==='state-id')state.id='new-session-id';if(mode==='role')state.objective.roles['queen-door']='hall';if(mode==='sealed')state.extensions.webHaunts.ventSealCompleted=true;if(mode==='schema')state.extensions.webHaunts.schema='other';if(mode==='branch')state.extensions.webHaunts.branch='other';if(mode==='web-scenario')state.extensions.webHaunts.scenarioId='other';if(mode==='paired-revision'){state.roomRevision++;r.rt.room.revision++;}if(mode==='readonly')Object.defineProperty(state.extensions.webHaunts,'ventSealCompleted',{writable:false});if(mode==='item-stock')item.uses=1;if(mode==='actor-sanity')actor.sanity=70;}return 1000;};assert.throws(()=>r.cmd('use',{itemId:item.id,target:'queen-vent:p1'},'p0',`prepay-${mode}`),undefined,mode);assert.equal(injected,true,mode);assert.equal(item.uses,mode==='item-stock'?1:2,mode);assert.equal(actor.sanity,mode==='actor-sanity'?70:original,mode);assert.equal(r.rt.seen.has(`p0:prepay-${mode}`),false,mode);assert.equal(state.events.some(e=>e.type==='queen-vent-ward-used'),false,mode);}
});

for(const room of layouts)test(`postpayment ledger callback context mutation cannot emit a stale event: ${room.roomId}`,()=>{
 for(const mode of ['id','role','readonly']){const r=rig(structuredClone(room)),item=prepare(r),state=r.rt.state,put=r.rt.seen.set;let injected=false;r.rt.seen.set=function(...args){const result=put.apply(this,args);if(!injected){injected=true;if(mode==='id')state.id='changed-session';if(mode==='role')state.objective.roles['queen-door']='hall';if(mode==='readonly')Object.defineProperty(state.extensions.webHaunts,'ventSealCompleted',{writable:false});}return result;};assert.throws(()=>r.cmd('use',{itemId:item.id,target:'queen-vent:p1'},'p0',`committed-${mode}`),/context/);r.rt.seen.set=put;assert.equal(injected,true);assert.equal(item.uses,1);assert.equal(state.players.p0.sanity,90);assert.equal(r.rt.seen.has(`p0:committed-${mode}`),true);assert.equal(state.events.some(e=>e.type==='queen-vent-ward-used'),false);}
});
