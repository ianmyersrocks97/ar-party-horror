'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {ContentRuntime}=require('./runtime.cjs'),X=require('./extra-haunts.cjs');
const {layouts}=require('../contract.cjs'),S=require('./storage.cjs');
const roles=['burn-1','burn-2','burn-3','burn-4','burn-5'];
function rig(room,count=1,classId=null){
  let now=0,serial=0;const rt=new ContentRuntime({room,layout:S.fixture(room),now:()=>now});
  const ids=Array.from({length:count},(_,i)=>'p'+i);ids.forEach(id=>rt.join(id));if(classId)rt.choose(ids[0],classId);rt.start(ids[0],X.DARKNESS);
  function cmd(id,type,payload={},commandId='burn-'+(++serial)){return rt.command({actor:id,generation:rt.state.generation,commandId,type,payload});}
  function move(id,to){const q=[[rt.state.players[id].nodeRole,[]]],seen=new Set();while(q.length){const [at,steps]=q.shift();if(at===to){steps.forEach(nodeRole=>cmd(id,'move',{nodeRole}));return;}seen.add(at);for(const [a,b] of room.graph.edges){const next=a===at?b:b===at?a:null;if(next&&!seen.has(next))q.push([next,[...steps,next]]);}}throw Error('No route');}
  const holds={};function begin(id,role){const input={seq:++serial,holdId:'burn-hold-'+serial};holds[id]=input;cmd(id,'begin',{role,...input});return input;}
  function advance(ms,renew=[]){while(ms){const delta=Math.min(ms,500);now+=delta;ms-=delta;renew.forEach(id=>cmd(id,'renew',holds[id]));}rt.tick();}
  function burn(id,role){move(id,rt.roleNode(role));const h=begin(id,role);advance(5000,[id]);cmd(id,'confirm',h);return h;}
  return {rt,cmd,move,begin,advance,burn,holds,ids};
}
for(const room of layouts){
  test(`Darkness burns five distinct objective roles to win ${room.roomId}`,()=>{
    const {rt,cmd,move,begin,advance,holds}=rig(room);
    assert.equal(rt.state.objective.required,5);assert.deepEqual(rt.state.objective.burned,[]);assert.deepEqual(rt.state.objective.tags,{});
    assert.deepEqual(roles.map(role=>rt.roleNode(role)),['hall','hall-fork','corner-a','corner-b','tribute-door']);
    for(const [i,role] of roles.entries()){
      move('p0',rt.roleNode(role));const h=begin('p0',role);advance(5000,['p0']);
      const commandId=`confirm-${role}`,payload={holdId:h.holdId,seq:h.seq};cmd('p0','confirm',payload,commandId);
      assert.equal(rt.state.objective.progress,i+1);assert.deepEqual(rt.state.objective.burned,roles.slice(0,i+1));
      cmd('p0','confirm',payload,commandId);cmd('p0','confirm',payload,`${commandId}-retry`);
      assert.equal(rt.state.objective.progress,i+1,'same-node confirmation/retry cannot double count');
      if(i===0){const repeat=begin('p0',role);advance(5000,['p0']);cmd('p0','confirm',repeat);assert.equal(rt.state.objective.progress,1,'a fresh hold cannot reburn a completed node');}
    }
    assert.equal(rt.state.lifecycle,'COMPLETE');assert.deepEqual(rt.state.objective.holds,{});
    assert.equal(Object.keys(holds).length,1);
  });

  test(`Darkness short, moved, released, damaged, disconnected, downed, and expired holds never burn ${room.roomId}`,()=>{
    const {rt,cmd,move,begin,advance,holds}=rig(room);
    function at(role){move('p0',rt.roleNode(role));return begin('p0',role);}
    let h=at('burn-1');advance(4999,['p0']);cmd('p0','confirm',h);assert.deepEqual(rt.state.objective.burned,[]);
    cmd('p0','release',h);cmd('p0','confirm',h);assert.deepEqual(rt.state.objective.burned,[]);
    h=at('burn-1');move('p0',rt.roleNode('burn-2'));advance(5000);cmd('p0','confirm',h);assert.deepEqual(rt.state.objective.burned,[]);
    h=at('burn-1');cmd('p0','damage',{kind:'health',amount:20});advance(5000);cmd('p0','confirm',h);assert.deepEqual(rt.state.objective.burned,[]);
    h=at('burn-1');rt.disconnect('p0');advance(5000);rt.join('p0');cmd('p0','confirm',h);assert.deepEqual(rt.state.objective.burned,[]);
    h=at('burn-1');rt.state.players.p0.health=20;cmd('p0','damage',{kind:'health',amount:20});advance(5000);cmd('p0','confirm',h);assert.deepEqual(rt.state.objective.burned,[]);rt.state.players.p0.health=100;
    h=at('burn-1');advance(1500);cmd('p0','confirm',h);assert.deepEqual(rt.state.objective.burned,[]);
    assert.equal(rt.state.lifecycle,'RUNNING');assert.equal(rt.state.objective.progress,0);assert.equal(rt.state.objective.holds.p0,undefined);
    assert.ok(holds.p0);
  });

  test(`Darkness solo third tag fails terminally; multiplayer tags remain tracked without invented loss ${room.roomId}`,()=>{
    const solo=rig(room),{rt,cmd}=solo;
    cmd('p0','action',{action:'darkness-tag'});cmd('p0','action',{action:'darkness-tag'});
    assert.equal(rt.state.lifecycle,'RUNNING');cmd('p0','action',{action:'darkness-tag'});
    assert.equal(rt.state.lifecycle,'FAILED');assert.equal(rt.state.objective.tags.p0,3);assert.deepEqual(rt.state.objective.holds,{});
    assert.throws(()=>cmd('p0','action',{action:'darkness-tag'}),/not running/);

    const multi=rig(room,2);multi.cmd('p0','action',{action:'darkness-tag'});multi.cmd('p0','action',{action:'darkness-tag'});multi.cmd('p0','action',{action:'darkness-tag'});
    assert.deepEqual(multi.rt.state.objective.tags,{p0:3});assert.equal(multi.rt.state.lifecycle,'RUNNING');
    multi.cmd('p1','action',{action:'darkness-tag'});assert.deepEqual(multi.rt.state.objective.tags,{p0:3,p1:1});
  });

  test(`Darkness mode uses connected starters and stays fixed on reconnect ${room.roomId}`,()=>{
    const rt=new ContentRuntime({room,layout:S.fixture(room),now:()=>0});
    rt.join('solo');rt.join('stale');rt.disconnect('stale');rt.start('solo',X.DARKNESS);
    assert.equal(rt.state.objective.solo,true);
    rt.join('stale');assert.equal(rt.state.objective.solo,true);
    assert.throws(()=>rt.join('newcomer'),/Join before/);
    for(let i=0;i<3;i++)X.action(rt,'solo','darkness-tag');
    assert.equal(rt.state.lifecycle,'FAILED');
    const multi=rig(room,2);multi.rt.disconnect('p1');
    for(let i=0;i<3;i++)multi.cmd('p0','action',{action:'darkness-tag'});
    assert.equal(multi.rt.state.objective.solo,false);assert.equal(multi.rt.state.lifecycle,'RUNNING');
  });

  test(`Darkness tag revokes a mature hold and retry does not tag twice ${room.roomId}`,()=>{
    const {rt,cmd,begin,advance}=rig(room),h=begin('p0','burn-1');
    advance(5000,['p0']);cmd('p0','action',{action:'darkness-tag'},'tag-once');
    cmd('p0','action',{action:'darkness-tag'},'tag-once');
    assert.equal(rt.state.objective.tags.p0,1);assert.equal(rt.state.objective.holds.p0,undefined);
    cmd('p0','confirm',h);assert.deepEqual(rt.state.objective.burned,[]);
    const fresh=begin('p0','burn-1');advance(4999,['p0']);cmd('p0','confirm',fresh);
    assert.deepEqual(rt.state.objective.burned,[]);
    advance(1,['p0']);cmd('p0','confirm',fresh);assert.deepEqual(rt.state.objective.burned,['burn-1']);
  });

  test(`Darkness STOP rejects progress and replay resets the objective ${room.roomId}`,()=>{
    const {rt,cmd,move,begin,advance}=rig(room);move('p0','hall');const h=begin('p0','burn-1');advance(2500,['p0']);cmd('p0','stop');
    advance(5000);cmd('p0','confirm',h);assert.equal(rt.state.lifecycle,'STOPPED');assert.deepEqual(rt.state.objective.burned,[]);
    rt.newSession(X.DARKNESS);rt.join('p0');rt.start('p0',X.DARKNESS);
    assert.equal(rt.state.lifecycle,'RUNNING');assert.deepEqual(rt.state.objective.burned,[]);assert.equal(rt.state.objective.progress,0);assert.deepEqual(rt.state.objective.tags,{});
  });
}

test('Darkness Locksmith bonus applies only to an eligible individual hold',()=>{
  const {rt,cmd,move,begin,advance}=rig(layouts[0],1,'profession-4');
  move('p0','hall');const h=begin('p0','burn-1');advance(4499,['p0']);cmd('p0','confirm',h);assert.deepEqual(rt.state.objective.burned,[]);
  advance(1,['p0']);cmd('p0','confirm',h);assert.deepEqual(rt.state.objective.burned,['burn-1']);
});
