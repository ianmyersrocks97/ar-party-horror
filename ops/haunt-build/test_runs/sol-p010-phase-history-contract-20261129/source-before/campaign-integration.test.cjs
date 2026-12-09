'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {ContentRuntime}=require('./runtime.cjs'),C=require('./catalog.cjs'),S=require('./storage.cjs'),{layouts}=require('../contract.cjs'),T=require('./tier-runtime.cjs');
function rig(room=layouts[0],classes=['profession-1','profession-1','profession-1']){let now=0,serial=0;const rt=new ContentRuntime({room,layout:S.fixture(room),now:()=>now,id:()=>`campaign-${++serial}`});classes.forEach((c,i)=>{rt.join(String(i));rt.choose(String(i),c)});return {rt,time:n=>now=n,advance:n=>now+=n,cmd:(actor,type,payload)=>rt.command({actor,commandId:`c${++serial}`,generation:rt.state.generation,type,payload})}}
function pickup(rt,id,type){const item=Object.values(rt.state.items).find(i=>i.typeId===type&&!i.owner);rt.state.players[id].nodeRole=item.nodeRole;rt.acquire(id,item.id);return item.id}
function upgrade(r,id,tier){r.cmd(id,'profile-level',{level:tier===3?10:5});for(let n=2;n<=tier;n++)r.cmd(id,'unlock-tier',{tier:n});}
for(const room of layouts){
  test(`D100 room scope, D169 exact party mean, retries and costs on runtime: ${room.roomId}`,()=>{
    const r=rig(room),rt=r.rt;rt.start('0');const song=pickup(rt,'0','D100');rt.state.players['1'].nodeRole='mouth';for(const p of Object.values(rt.state.players))p.sanity=30;
    const command={actor:'0',commandId:'song-once',generation:rt.state.generation,type:'use',payload:{itemId:song,target:'room-group'}};
    rt.command(command);assert.deepEqual(Object.values(rt.state.players).map(p=>p.sanity),[40,50,50]);rt.command(command);assert.equal(rt.state.items[song].uses,1);assert.equal(rt.state.players['0'].sanity,40);
    const sheet=pickup(rt,'0','D169');rt.state.players['1'].sanity=21;rt.state.players['2'].sanity=14;rt.state.players['2'].health=0;rt.disconnect('2');
    rt.use('0',sheet,'party');assert.deepEqual(Object.values(rt.state.players).map(p=>p.sanity),[65/3,65/3,65/3]);assert.equal(rt.state.items[sheet].uses,1);
    assert.throws(()=>rt.use('0',sheet,'self'),/cooling/);assert.equal(rt.state.players['1'].sanity,65/3);
  });
  test(`D239 exact nap boundary, increased damage, STOP and fresh reset: ${room.roomId}`,()=>{
    const r=rig(room),rt=r.rt;rt.start('0');rt.state.players['0'].sanity=30;const nap=pickup(rt,'0','D239');rt.use('0',nap,'self');assert.throws(()=>rt.move('0','hall'),/Floor Nap/);
    rt.damage('0','health',20);assert.equal(rt.state.players['0'].health,70);r.time(9999);rt.snapshot();assert.equal(rt.state.players['0'].sanity,30);r.time(10000);rt.snapshot();assert.equal(rt.state.players['0'].sanity,60);rt.snapshot();assert.equal(rt.state.players['0'].sanity,60);rt.damage('0','health',20);assert.equal(rt.state.players['0'].health,50);
    r.time(30000);rt.use('0',nap,'self');rt.stop('0');r.time(50000);rt.snapshot();assert.equal(rt.state.players['0'].sanity,60);assert.equal(rt.state.players['0'].effects.floorNap,undefined);
    rt.newSession();rt.join('0');assert.equal(rt.state.players['0'].sanity,100);assert.equal(rt.state.items[nap].uses,2);
  });
  test(`tiers unlock through commands, affect real item healing and retain use counts on reconnect: ${room.roomId}`,()=>{
    const r=rig(room,['profession-21','profession-67','profession-90']),rt=r.rt;
    assert.throws(()=>r.cmd('0','unlock-tier',{tier:2}),/player-level/);assert.throws(()=>r.cmd('0','unlock-tier',{tier:3}),/tier-order|player-level/);
    upgrade(r,'0',3);upgrade(r,'1',3);upgrade(r,'2',3);rt.start('0');assert.equal(rt.state.players['0'].professionTier,3);
    rt.state.players['0'].health=30;rt.use('0',pickup(rt,'0','D198'),'self');assert.equal(rt.state.players['0'].health,90);
    for(let n=0;n<3;n++){rt.damage('1','health',100);assert.equal(rt.state.players['1'].health,10)}rt.disconnect('1');rt.join('1');rt.damage('1','health',100);assert.equal(rt.state.players['1'].health,0);
    for(let n=0;n<3;n++)rt.ability('2','objective');assert.throws(()=>rt.ability('2','objective'),/already used/);assert.throws(()=>r.cmd('0','profile-level',{level:10}),/before start/);
  });
  test(`43-instance saves migrate exactly without modifying old bytes: ${room.roomId}`,()=>{
    const temp=fs.mkdtempSync(path.join(os.tmpdir(),'haunt-layout-migrate-'));try{const old=S.fixture(room);old.instances=old.instances.filter(i=>C.FIRST_ROSTER_INSTANCE_IDS.some(p=>p.id===i.id));old.instances[0].offsetMeters[0]=-.2;assert.equal(old.instances.length,43);const file=path.join(temp,'content',room.roomId+'.json');fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,JSON.stringify(old));const bytes=fs.readFileSync(file);const migrated=S.readLayout(temp,room.roomId,room);assert.equal(migrated.instances.length,C.instanceIds.length);assert.deepEqual(migrated.instances.slice(0,43),old.instances);assert.deepEqual(fs.readFileSync(file),bytes);const invalid={...old,instances:old.instances.slice(1)};fs.writeFileSync(file,JSON.stringify(invalid));assert.throws(()=>S.readLayout(temp,room.roomId,room),/Exactly/);}finally{fs.rmSync(temp,{recursive:true,force:true})}
  });
}
test('invalid lab level never mutates profile, partial expansion tiers never become selectable',()=>{
  const r=rig(),before=JSON.stringify(r.rt.state.players['0'].progression);assert.throws(()=>T.configure(r.rt,'0',2),/level/);assert.equal(JSON.stringify(r.rt.state.players['0'].progression),before);assert.deepEqual(T.available('profession-101'),[]);
});
