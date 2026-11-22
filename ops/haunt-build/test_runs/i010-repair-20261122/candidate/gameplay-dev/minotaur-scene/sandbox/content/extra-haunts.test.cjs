'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {ContentRuntime}=require('./runtime.cjs'),X=require('./extra-haunts.cjs');
const {layouts}=require('../contract.cjs'),S=require('./storage.cjs');
function rig(room,scenario,count=2){
  let now=0,serial=0;const rt=new ContentRuntime({room,layout:S.fixture(room),now:()=>now});
  const ids=Array.from({length:count},(_,i)=>'p'+i);ids.forEach(id=>rt.join(id));
  rt.start(ids[0],scenario);
  function cmd(id,type,payload={},commandId='cmd'+(++serial)){return rt.command({actor:id,generation:rt.state.generation,commandId,type,payload});}
  function move(id,to){const q=[[rt.state.players[id].nodeRole,[]]],seen=new Set();while(q.length){const [at,steps]=q.shift();if(at===to){steps.forEach(nodeRole=>cmd(id,'move',{nodeRole}));return;}seen.add(at);for(const [a,b] of room.graph.edges){const next=a===at?b:b===at?a:null;if(next&&!seen.has(next))q.push([next,[...steps,next]]);}}throw Error('No route');}
  const holds={};function begin(id,role){const input={seq:++serial,holdId:'hold'+serial};holds[id]=input;cmd(id,'begin',{role,...input});return input;}
  function advance(ms,renew=[]){while(ms){const delta=Math.min(ms,500);now+=delta;ms-=delta;renew.forEach(id=>cmd(id,'renew',holds[id]));}rt.tick();}
  return {rt,cmd,move,begin,advance,holds,ids};
}
for(const room of layouts){
  test(`Hunter needs a separate live mirror holder; retries, release and STOP cannot tag ${room.roomId}`,()=>{
    const r=rig(room,X.HUNTER),{rt,cmd,move,begin,advance,holds}=r;
    move('p1','mouth');assert.throws(()=>cmd('p1','action',{action:'tag-hunter'}),/different living/);
    move('p0','spine');begin('p0','hunter-mirror');
    cmd('p1','action',{action:'tag-hunter'},'tag-1');cmd('p1','action',{action:'tag-hunter'},'tag-1');
    assert.equal(rt.state.objective.progress,1);cmd('p0','release',holds.p0);
    assert.throws(()=>cmd('p1','action',{action:'tag-hunter'}),/different living/);
    begin('p0','hunter-mirror');advance(1500);
    assert.throws(()=>cmd('p1','action',{action:'tag-hunter'}),/different living/);
    begin('p0','hunter-mirror');rt.disconnect('p0');
    assert.throws(()=>cmd('p1','action',{action:'tag-hunter'}),/different living/);
    rt.join('p0');begin('p0','hunter-mirror');cmd('p1','action',{action:'tag-hunter'});
    cmd('p1','action',{action:'tag-hunter'});assert.equal(rt.state.lifecycle,'COMPLETE');
    assert.throws(()=>cmd('p1','action',{action:'tag-hunter'}),/not running/);
    rt.newSession(X.HUNTER);rt.join('p0');rt.join('p1');rt.start('p0',X.HUNTER);rt.stop('p0');
    assert.throws(()=>cmd('p1','action',{action:'tag-hunter'}),/not running/);
    assert.equal(rt.state.objective.progress,0);
  });
  test(`Flood requires a full live seal, every living participant, and survives reconnect ${room.roomId}`,()=>{
    const {rt,cmd,move,begin,advance,holds}=rig(room,X.FLOOD),high=rt.state.objective.highRoom;
    assert.equal(high,X.highRoom(room));assert.equal(rt.state.objective.remainingMs,180000);
    move('p0',high);begin('p0','flood-seal');advance(1999,['p0']);cmd('p0','confirm',holds.p0);assert.equal(rt.state.objective.sealHealth,0);
    advance(1,['p0']);cmd('p0','confirm',holds.p0);assert.equal(rt.state.objective.sealHealth,50);assert.equal(rt.state.lifecycle,'RUNNING');
    for(let i=0;i<5;i++)cmd('p0','action',{action:'flood-rise'});
    assert.equal(rt.state.objective.sealHealth,0);assert.equal(rt.state.objective.rises,5);
    begin('p0','flood-seal');advance(2000,['p0']);cmd('p0','confirm',holds.p0);
    rt.disconnect('p1');assert.equal(rt.state.lifecycle,'RUNNING');assert.equal(rt.state.objective.required,2);
    rt.join('p1');move('p1',high);assert.equal(rt.state.lifecycle,'COMPLETE');
    assert.throws(()=>cmd('p0','action',{action:'flood-rise'}),/not running/);
  });
  test(`Flood release, expiry and STOP invalidate unfinished seals ${room.roomId}`,()=>{
    const {rt,cmd,move,begin,advance,holds}=rig(room,X.FLOOD,1);
    assert.equal(rt.state.objective.remainingMs,240000);move('p0',rt.state.objective.highRoom);
    begin('p0','flood-seal');advance(1000,['p0']);cmd('p0','release',holds.p0);advance(1000);cmd('p0','confirm',holds.p0);
    assert.equal(rt.state.objective.sealHealth,0);begin('p0','flood-seal');advance(2000);cmd('p0','confirm',holds.p0);
    assert.equal(rt.state.objective.sealHealth,0);begin('p0','flood-seal');cmd('p0','stop');advance(240000);
    assert.equal(rt.state.lifecycle,'STOPPED');assert.equal(rt.state.objective.sealHealth,0);
  });
  test(`Flood deadline wins over a late seal confirmation and replay clears failure ${room.roomId}`,()=>{
    const {rt,cmd,move,begin,advance,holds}=rig(room,X.FLOOD,1);
    move('p0',rt.state.objective.highRoom);advance(238000);begin('p0','flood-seal');advance(2000,['p0']);cmd('p0','confirm',holds.p0);
    assert.equal(rt.state.lifecycle,'FAILED');assert.equal(rt.state.objective.remainingMs,0);
    assert.equal(rt.state.objective.sealHealth,0);assert.throws(()=>cmd('p0','action',{action:'flood-rise'}),/not running/);
    rt.newSession(X.FLOOD);assert.equal(rt.state.lifecycle,'READY');assert.equal(rt.state.objective.failure,undefined);
  });
}
test('new scenario commands reject invalid payloads and actions outside their objective',()=>{
  const {cmd}=rig(layouts[0],X.HUNTER);
  assert.throws(()=>cmd('p0','action',{action:'flood-rise'}),/unavailable/);
  assert.throws(()=>cmd('p0','action',{action:'tag-hunter',count:3}),/payload shape/);
  assert.throws(()=>cmd('p0','action',{action:0}),/payload value/);
  const rt=new ContentRuntime({room:layouts[0],layout:S.fixture(layouts[0])});rt.join('only');
  assert.throws(()=>rt.start('only',X.HUNTER),/2 connected/);assert.equal(rt.state.lifecycle,'READY');
});
test('high room comes from graph distances and disconnected room graphs reject before start',()=>{
  const room=structuredClone(layouts[0]);room.graph.edges=[['hall','mouth'],['mouth','spine'],['spine','tribute-door'],['tribute-door','hall-fork'],['hall-fork','corner-a'],['corner-a','corner-b']];
  assert.equal(X.highRoom(room),'corner-b');const r=rig(room,X.FLOOD,1);assert.equal(r.rt.roleNode('flood-seal'),'corner-b');
  room.graph.edges=[];const rt=new ContentRuntime({room,layout:S.fixture(room)});rt.join('p');
  assert.throws(()=>rt.start('p',X.FLOOD),/connected room graph/);assert.equal(rt.state.lifecycle,'READY');
});
test('downed players cannot reveal or tag; damage interrupts the new finale holds',()=>{
  const {rt,cmd,move,begin}=rig(layouts[0],X.HUNTER);
  move('p0','spine');move('p1','mouth');begin('p0','hunter-mirror');
  cmd('p0','damage',{kind:'health',amount:20});assert.equal(rt.state.objective.visible,false);
  for(let i=0;i<4;i++)cmd('p0','damage',{kind:'health',amount:20});
  assert.throws(()=>begin('p0','hunter-mirror'),/Downed/);
  assert.throws(()=>cmd('p0','move',{nodeRole:'mouth'}),/Downed/);
  assert.throws(()=>cmd('p1','action',{action:'tag-hunter'}),/different living/);
});
test('Flood has no damageable boss and downed quorum never becomes an empty victory',()=>{
  const {rt,cmd}=rig(layouts[0],X.FLOOD,1);cmd('p0','acquire',{itemId:'r2-d209-01'});
  assert.throws(()=>cmd('p0','use',{itemId:'r2-d209-01',target:'boss'}),/no creature/);
  assert.equal(rt.state.items['r2-d209-01'].uses,3);
  for(let i=0;i<5;i++)cmd('p0','damage',{kind:'health',amount:20});
  assert.equal(rt.state.lifecycle,'RUNNING');assert.equal(rt.state.objective.required,0);
});
