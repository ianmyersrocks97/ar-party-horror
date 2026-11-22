'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {ContentRuntime}=require('./runtime.cjs'),S=require('./storage.cjs'),C=require('./catalog.cjs'),Checkpoints=require('./session-checkpoints.cjs'),World=require('./world-runtime.cjs');
const {layouts}=require('../contract.cjs');
function rig(room,id='finale:H10-03',count=4,profession=null){
 let time=1000,n=0;const rt=new ContentRuntime({room,layout:S.fixture(room),now:()=>time,id:()=>`robot-run-${++n}`});
 const actors='abcd'.slice(0,count).split('');for(const a of actors){rt.join(a);if(profession)rt.choose(a,profession);}
 const command=(type,payload,actor='a',commandId=`cmd-${++n}`)=>rt.command({type,payload,actor,commandId,generation:rt.state.generation});
 command('start',{scenarioId:id});return{rt,actors,command,now:()=>time,advance(ms){time+=ms;rt.tick();},hold(a,role){const input={holdId:`hold-${a}-${++n}`,seq:n};command('begin',{role,...input},a);return input;}};
}
function move(r,to,actor='a'){
 const queue=[[r.rt.state.players[actor].nodeRole,[]]],seen=new Set();while(queue.length){const[at,route]=queue.shift();if(seen.has(at))continue;seen.add(at);if(at===to){for(const nodeRole of route)r.command('move',{nodeRole},actor);return;}for(const[a,b]of r.rt.room.graph.edges){const next=a===at?b:b===at?a:null;if(next)queue.push([next,[...route,next]]);}}throw Error('No path');
}
function acquire(r,id,actor){move(r,r.rt.state.items[id].nodeRole,actor);r.command('acquire',{itemId:id},actor);}
function equipBricks(r){const ids=C.instanceIds.filter(i=>i.typeId==='D209').slice(0,3).map(i=>i.id);for(let i=0;i<3;i++)acquire(r,ids[i],i===2&&r.actors.length>1?'b':'a');return ids;}
function fell(r,ids){for(let i=0;i<3;i++)r.command('use',{itemId:ids[i],target:'boss'},i===2&&r.actors.length>1?'b':'a');}
function prepareCore(r){const bricks=equipBricks(r);acquire(r,'r2-d261-01','c');move(r,'mouth','c');move(r,'spine','d');const watcher=r.hold('d','watcher');fell(r,bricks);return{watcher,bricks,target:`robot-core:${r.rt.state.robotRuntime.coreTarget}`};}
function defuse(r){const holds={};for(const a of r.actors){move(r,'spine',a);holds[a]=r.hold(a,'defuse');}return holds;}
function sample(r,holds,ms){r.advance(ms);if(r.rt.state.lifecycle==='RUNNING')for(const[a,h]of Object.entries(holds))r.command('renew',h,a);}
for(const room of layouts){
 test(`actual Talos commands use damage evidence and pause all-survivor defuse: ${room.roomId}`,()=>{
  const r=rig(room,'finale:H10-01',2),bricks=equipBricks(r);assert.equal(r.rt.state.extensions.robotHaunts.status,'AWAIT_STUN');
  assert.throws(()=>r.command('action',{action:'report-stun'}),/no public success/);fell(r,bricks);
  assert.equal(r.rt.state.extensions.robotHaunts.status,'READY_TO_DEFUSE');const holds=defuse(r);sample(r,holds,1000);
  r.command('release',holds.b,'b');sample(r,{a:holds.a},1000);assert.equal(r.rt.state.extensions.robotHaunts.defuseMs,1000);
  holds.b=r.hold('b','defuse');for(let i=0;i<3;i++)sample(r,holds,1000);sample(r,holds,999);assert.equal(r.rt.state.lifecycle,'RUNNING');sample(r,holds,1);assert.equal(r.rt.state.lifecycle,'COMPLETE');
 });
 test(`D261 command charges once, requires live distinct roles and completes only after defuse: ${room.roomId}`,()=>{
  const r=rig(room),{target,watcher}=prepareCore(r),item=r.rt.state.items['r2-d261-01'],p=r.rt.state.players.c;
  assert.equal(r.rt.state.extensions.robotHaunts.status,'CORE_PENDING');const before=JSON.stringify([p.sanity,item.uses,item.readyAt,item.spent]);
  assert.throws(()=>r.command('use',{itemId:item.id,target:'robot-core:fake'},'c'),/exact simulated/);assert.equal(JSON.stringify([p.sanity,item.uses,item.readyAt,item.spent]),before);
  r.command('release',watcher,'d');assert.throws(()=>r.command('use',{itemId:item.id,target},'c'),/watcher/);assert.equal(JSON.stringify([p.sanity,item.uses,item.readyAt,item.spent]),before);assert.equal(r.rt.state.objective.holds.c,undefined);
  r.hold('d','watcher');r.command('use',{itemId:item.id,target},'c','scroll-once');r.command('use',{itemId:item.id,target},'c','scroll-once');
  assert.equal(p.sanity,90);assert.equal(item.uses,2);assert.equal(item.readyAt,r.now()+20000);assert.equal(r.rt.state.events.filter(e=>e.type==='item-used'&&e.itemId===item.id).length,1);assert.equal(r.rt.state.objective.holds.c,undefined);
  assert.equal(r.rt.state.extensions.robotHaunts.coreRemovalSource,'D261');assert.equal(r.rt.state.lifecycle,'RUNNING');assert.equal(r.rt.state.effects.suppressionUntil,3000);
  const holds=defuse(r);for(let i=0;i<4;i++)sample(r,holds,1000);sample(r,holds,999);assert.equal(r.rt.state.lifecycle,'RUNNING');sample(r,holds,1);assert.equal(r.rt.state.lifecycle,'COMPLETE');assert.deepEqual(r.rt.state.effects.robotDisabledUntilByTarget,undefined);
 });
 test(`ten-second shutdown reaches real contact, target and crossing consumers: ${room.roomId}`,()=>{
  const r=rig(room),{target}=prepareCore(r);r.command('use',{itemId:'r2-d261-01',target},'c');
  r.advance(2000);assert.equal(r.rt.contact('a','boss-contact').blocked,true);assert.equal(World.canTarget(r.rt,'dev-haunt','a'),false);
  assert.equal(World.crossMonster(r.rt,'dev-haunt','spine','spine','hall-fork').reason,'machine-disabled');assert.equal(r.rt.state.monsters['dev-haunt'].nodeRole,'mouth');
  r.advance(7999);assert.equal(r.rt.contact('a','boss-contact').blocked,true);r.advance(1);assert.equal(r.rt.contact('a','boss-contact').blocked,false);assert.equal(World.canTarget(r.rt,'dev-haunt','a'),true);
  assert.equal(World.crossMonster(r.rt,'dev-haunt','spine','spine','hall-fork').crossed,true);
  r.command('stop',{});assert.equal(r.rt.state.effects.robotDisabledUntilByTarget,undefined);
 });
}
test('robot start guards, partial catalog scope, old placement migration and restore fail closed',()=>{
 const room=layouts[0],rt=new ContentRuntime({room,layout:S.fixture(room)});rt.join('solo');assert.throws(()=>rt.start('solo','finale:H10-03'),/four|4/);assert.equal(rt.state.lifecycle,'READY');
 assert.equal(C.scenarios.some(s=>s.id==='finale:H10-02'),false);assert.equal(C.itemDefinition('D261').uses,3);
 const folder=fs.mkdtempSync(path.join(os.tmpdir(),'robot-layout-'));try{const prior=S.fixture(room);prior.instances=prior.instances.filter(i=>C.FOURTH_ROSTER_INSTANCE_IDS.some(prior=>prior.id===i.id));assert.equal(prior.instances.length,84);prior.instances[0].offsetMeters[0]=-.2;fs.mkdirSync(path.join(folder,'content'));fs.writeFileSync(path.join(folder,'content',room.roomId+'.json'),JSON.stringify(prior));const migrated=S.readLayout(folder,room.roomId,room);assert.equal(migrated.instances.length,C.instanceIds.length);assert.deepEqual(migrated.instances[0],prior.instances[0]);assert.equal(migrated.revision,prior.revision);}finally{fs.rmSync(folder,{recursive:true,force:true});}
 const r=rig(room),{target}=prepareCore(r);r.command('use',{itemId:'r2-d261-01',target},'c');const tokens=new Map(r.actors.map((a,i)=>[String(i+1).repeat(48),{actor:a,epoch:1,lastSeen:1000}]));
 const restored=Checkpoints.unpack(Checkpoints.pack({runtime:r.rt,tokens,opened:1000}),{now:r.now}).runtime;
 for(const a of r.actors)restored.join(a);assert.equal(restored.state.robotRuntime.authority,'RESTORE_REQUIRES_REPLAY');assert.equal(restored.state.items['r2-d261-01'].uses,2);assert.equal(restored.state.players.c.sanity,90);assert.equal(World.canTarget(restored,'dev-haunt','a'),true);
 restored.state.items['r2-d261-01'].readyAt=0;assert.throws(()=>restored.use('c','r2-d261-01',target),/fresh active/);restored.stop('a');assert.equal(restored.state.lifecycle,'STOPPED');
});

function freshThrows(r, actors) {
 const bricks=Object.values(r.rt.state.items).filter(i=>i.typeId==='D209'&&i.owner===null&&!i.spent&&i.readyAt<=r.now()).slice(0,3);
 assert.equal(bricks.length,3);
 for(let i=0;i<3;i++){acquire(r,bricks[i].id,actors[i]);r.command('use',{itemId:bricks[i].id,target:'boss'},actors[i]);if(i<2)r.command('drop',{itemId:bricks[i].id},actors[i]);}
 return bricks;
}
for(const room of layouts){
 test(`current fall must have two stunners and a fresh qualifying fall can rearm: ${room.roomId}`,()=>{
  const r=rig(room,'finale:H10-03',4,'profession-26'),{target}=prepareCore(r);
  r.advance(6001);
  for(const item of Object.values(r.rt.state.items))if(item.owner==='a'&&item.typeId==='D209')r.command('drop',{itemId:item.id},'a');
  move(r,'spine','d');r.hold('d','watcher');freshThrows(r,['a','a','a']);
  const s=r.rt.state.extensions.robotHaunts,before=JSON.stringify([r.rt.state.players.c.sanity,r.rt.state.items['r2-d261-01'].uses]);
  assert.equal(s.status,'AWAIT_STUN');assert.throws(()=>r.command('use',{itemId:'r2-d261-01',target},'c'),/stun/);
  assert.equal(JSON.stringify([r.rt.state.players.c.sanity,r.rt.state.items['r2-d261-01'].uses]),before);
  r.advance(6001);for(const item of Object.values(r.rt.state.items))if(item.owner==='a'&&item.typeId==='D209')r.command('drop',{itemId:item.id},'a');
  move(r,'spine','d');r.hold('d','watcher');freshThrows(r,['a','a','b']);
  assert.equal(s.status,'CORE_PENDING');assert.deepEqual(s.stunActors.sort(),['a','b']);
  r.command('use',{itemId:'r2-d261-01',target},'c');assert.equal(s.coreRemoved,true);
 });
 test(`eligible watcher is selected despite another stunner holding role: ${room.roomId}`,()=>{
  const r=rig(room),{target,watcher}=prepareCore(r);r.command('release',watcher,'d');move(r,'spine','b');r.hold('b','watcher');r.hold('d','watcher');
  r.command('use',{itemId:'r2-d261-01',target},'c');assert.equal(r.rt.state.extensions.robotHaunts.coreRemoved,true);
 });
 test(`five-second threshold remains atomic when clock advances after damage: ${room.roomId}`,()=>{
  const r=rig(room,'finale:H10-03',4,'profession-26'),bricks=equipBricks(r);
  r.command('use',{itemId:bricks[0],target:'boss'},'a');r.command('use',{itemId:bricks[1],target:'boss'},'a');
  const item=r.rt.state.items[bricks[2]],before=item.uses;let reads=0;
  r.rt.now=()=>r.rt.state.events.filter(e=>e.type==='brick-hit').length<3?6000:(++reads<=3?6000:6001);
  r.command('use',{itemId:bricks[2],target:'boss'},'b');
  assert.equal(item.uses,before-1);assert.equal(r.rt.state.extensions.robotHaunts.status,'CORE_PENDING');
  assert.equal(r.rt.state.extensions.robotHaunts.fellAt,6000);assert.equal(r.rt.state.effects.suppressionUntil,8000);
 });
}
