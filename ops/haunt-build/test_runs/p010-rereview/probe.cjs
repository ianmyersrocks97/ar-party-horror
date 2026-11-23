"use strict";
const test=require('node:test'),assert=require('node:assert/strict'),F=require('../../../../gameplay-dev/minotaur-scene/sandbox/content/profession-faith-leader.cjs'),Room=require('../../../../gameplay-dev/minotaur-scene/sandbox/contract.cjs');
// rig copied from residual-probe.cjs
function rig(room,tier=3){let clock=1000,hook=null;const s={id:'rr-run',generation:1,scenarioId:'H6-02.light-ritual',lifecycle:'RUNNING',roomId:room.roomId,frameId:room.frameId,roomRevision:room.revision,extensions:{campaign:{runId:'campaign',phaseId:'phase'}},players:{a:{id:'a',connected:true,classId:'profession-91',professionTier:tier,health:100,sanity:100,nodeRole:'hall',inventory:[]},b:{id:'b',connected:true,classId:'profession-1',professionTier:1,health:0,sanity:40,nodeRole:'hall',inventory:[]},c:{id:'c',connected:true,classId:'profession-1',professionTier:1,health:100,sanity:10,nodeRole:'hall',inventory:[]}},objective:{holds:{}},worldEffects:{statuses:[]},statusCleanseItems:{statuses:[]}};const rt={state:s,room:structuredClone(room),now(){if(hook){const f=hook;hook=null;f();}return clock;}};assert.equal(F.setup(rt),true);const x={rt,s,set:n=>clock=n,onNow:f=>hook=f};x.native=(holdId='hold',seq=1)=>s.objective.holds.a=x.hold={actor:'a',role:'pastoral-care:b',nodeRole:'hall',holdId,seq,startedAt:clock,lastAt:clock};x.args=(holdId='hold',seq=1)=>({actorId:'a',targetId:'b',holdId,seq});x.start=(id='hold',seq=1)=>{x.native(id,seq);return x.token=F.begin(rt,x.args(id,seq));};x.renew=n=>{clock=n;x.hold.lastAt=n;return F.observe(rt,x.token);};return x;}
const room=Room.layouts[0];
const st=(type,extra={})=>({subjectType:'player',subjectId:'b',type,sourceId:'X',phaseId:'phase',expiresAt:99999,...extra});
const fin=x=>{x.set(4000);x.hold.lastAt=4000;};

test('gap sweep: only gap<1500 survives',()=>{
  const out={};
  for(const gap of [1,1000,1499,1500,1501,10000]){
    const x=rig(room);x.start();
    let t=1000+gap;const first=x.renew(t);
    while(t<4000){t=Math.min(t+1000,4000);x.renew(t);}
    x.set(t);x.hold.lastAt=t;
    const c=F.confirm(x.rt,x.token);
    out[gap]={first,committed:!!c&&c.committed};
  }
  assert.deepEqual(Object.entries(out).map(([g,v])=>[g,v.first]),[['1',true],['1000',true],['1499',true],['1500',false],['1501',false],['10000',false]]);
  for(const g of [1500,1501,10000])assert.equal(out[g].committed,false);
  for(const g of [1,1000,1499])assert.equal(out[g].committed,true);
});
test('multiple observes without renewal never extend lease',()=>{
  const x=rig(room);x.start();
  for(const t of [1200,2000,2499]){x.set(t);assert.equal(F.observe(x.rt,x.token),true);}
  x.set(2500);assert.equal(F.observe(x.rt,x.token),false);
  x.hold.lastAt=2500;assert.equal(F.observe(x.rt,x.token),false);
  fin(x);assert.equal(F.confirm(x.rt,x.token),false);assert.equal(x.s.players.b.sanity,40);
});
test('F1: re-begin of SAME native hold after observed lease gap must not mint fresh continuity (renewal 1600 gap)',()=>{
  const x=rig(room);x.start();
  x.set(2600);x.hold.lastAt=2600;
  let reborn=null;try{reborn=F.begin(x.rt,x.args());}catch{}
  let out=false;
  if(reborn){x.token=reborn;x.renew(3600);fin(x);out=F.confirm(x.rt,reborn);}
  assert.deepEqual({reborn:!!reborn,committed:!!out,sanity:x.s.players.b.sanity},{reborn:false,committed:false,sanity:40});
});
test('F1b: same after explicit observe revoke',()=>{
  const x=rig(room);x.start();x.set(2500);assert.equal(F.observe(x.rt,x.token),false);
  x.hold.lastAt=2500;let t2=null;try{t2=F.begin(x.rt,x.args());}catch{}
  let out=false;if(t2){x.token=t2;x.renew(3500);fin(x);out=F.confirm(x.rt,t2);}
  assert.deepEqual({reborn:!!t2,committed:!!out,sanity:x.s.players.b.sanity},{reborn:false,committed:false,sanity:40});
});
test('reset at each callback point cannot commit',()=>{
  const res=[];
  for(const stage of['begin-first','begin-dup','observe','confirm']){
    const x=rig(room);
    if(stage==='begin-first')x.native();else{x.start();x.renew(2000);x.renew(3000);fin(x);}
    x.onNow(()=>F.reset(x.rt));
    let tok=x.token;
    try{
      if(stage.startsWith('begin'))tok=F.begin(x.rt,x.args());
      else if(stage==='observe')F.observe(x.rt,x.token);
      else F.confirm(x.rt,x.token);
    }catch{}
    if(stage==='begin-first'&&tok){x.token=tok;x.renew(2000);x.renew(3000);fin(x);}
    const c=tok&&F.confirm(x.rt,tok);
    if(c)res.push({stage,sanity:x.s.players.b.sanity});
  }
  assert.deepEqual(res,[]);
});
test('thrown clock revokes on mutated eligibility, restoring cannot revive',()=>{
  const bad=[];
  const muts={
    targetDisc:x=>{const o=x.s.players.b;o.connected=false;return()=>{o.connected=true;};},
    targetRole:x=>{const o=x.s.players.b;o.nodeRole='hall-fork';return()=>{o.nodeRole='hall';};},
    actorRoom:x=>{const o=x.s.players.a;o.roomId='zz';return()=>{delete o.roomId;};},
    lifecycle:x=>{x.s.lifecycle='PAUSED';return()=>{x.s.lifecycle='RUNNING';};},
    holdDelete:x=>{const h=x.s.objective.holds.a;delete x.s.objective.holds.a;return()=>{x.s.objective.holds.a=h;};},
  };
  for(const name of Object.keys(muts)){
    const x=rig(room);x.start();x.renew(2000);x.renew(3000);fin(x);
    let undo;x.onNow(()=>{undo=muts[name](x);throw Error('clk');});
    assert.throws(()=>F.confirm(x.rt,x.token),/clk/);undo();fin(x);
    if(F.confirm(x.rt,x.token))bad.push(name);
  }
  assert.deepEqual(bad,[]);
});
test('source fidelity: exact 3000ms, amounts, cap, one clear',()=>{
  for(const [tier,d] of [[1,10],[2,20],[3,30]]){
    const x=rig(room,tier);x.start();x.renew(2000);x.renew(3000);x.set(3999);x.hold.lastAt=3999;
    assert.equal(F.confirm(x.rt,x.token),false);fin(x);
    const o=F.confirm(x.rt,x.token);assert.equal(o.receipt.sanityRestored,d);assert.equal(x.s.players.b.sanity,40+d);
    assert.equal(o.receipt.clearedType,null);assert.equal(x.s.players.a.sanity,100);
    assert.equal(F.confirm(x.rt,x.token).duplicate,true);assert.equal(x.s.players.b.sanity,40+d);
  }
  {const x=rig(room,1);x.s.players.b.sanity=95;x.start();x.renew(2000);x.renew(3000);x.renew(4000);const o=F.confirm(x.rt,x.token);assert.equal(x.s.players.b.sanity,100);assert.equal(o.receipt.sanityRestored,5);}
  {const x=rig(room,3);x.s.players.b.sanity=100;x.s.worldEffects.statuses=[st('fear'),st('curse')];x.start();x.renew(2000);x.renew(3000);fin(x);const o=F.confirm(x.rt,x.token);assert.equal(o.receipt.sanityRestored,0);assert.equal(x.s.worldEffects.statuses.length,1);}
  {const x=rig(room,2);x.s.worldEffects.statuses=[st('fear')];x.start();x.renew(2000);x.renew(3000);fin(x);F.confirm(x.rt,x.token);assert.equal(x.s.worldEffects.statuses.length,1);}
  {const x=rig(room,3);x.s.worldEffects.statuses=[st('fear',{subjectId:'c'})];x.start();x.renew(2000);x.renew(3000);fin(x);assert.equal(F.confirm(x.rt,x.token).receipt.clearedType,null);assert.equal(x.s.worldEffects.statuses.length,1);}
});
test('rejections at begin: self/disc/down/diff-node/class/tier/unknown/target mismatch',()=>{
  const cases={
    targetDisc:x=>{x.s.players.b.connected=false;},actorDown:x=>{x.s.players.a.health=0;},actorDisc:x=>{x.s.players.a.connected=false;},
    diffNode:x=>{x.s.players.b.nodeRole='hall-fork';},notFL:x=>{x.s.players.a.classId='profession-1';},tier4:x=>{x.s.players.a.professionTier=4;},
    targetRoom:x=>{x.s.players.b.roomId='zz';}
  };
  for(const [n,f] of Object.entries(cases)){const x=rig(room);f(x);x.native();assert.throws(()=>F.begin(x.rt,x.args()),undefined,n);}
  {const x=rig(room);x.s.objective.holds.a={actor:'a',role:'pastoral-care:a',nodeRole:'hall',holdId:'h',seq:1,startedAt:1000,lastAt:1000};assert.throws(()=>F.begin(x.rt,{actorId:'a',targetId:'a',holdId:'h',seq:1}),undefined,'self');}
  {const x=rig(room);x.native();assert.throws(()=>F.begin(x.rt,{actorId:'a',targetId:'c',holdId:'hold',seq:1}),undefined,'hold-target-mismatch');}
  {const x=rig(room);x.native();assert.throws(()=>F.begin(x.rt,{actorId:'a',targetId:'zz',holdId:'hold',seq:1}),undefined,'unknown');}
});
