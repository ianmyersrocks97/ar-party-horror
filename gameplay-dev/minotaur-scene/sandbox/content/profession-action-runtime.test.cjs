'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const R=require('./profession-action-runtime.cjs');
const A=require('./profession-actions.cjs');
const C=require('../contract.cjs');
function runtime(classId='profession-3',professionTier=1){
  let clock=100;
  const rt={room:C.layouts[0],events:[],now:()=>clock,setNow:n=>clock=n,event(type,actor,data={}){this.events.push({type,actor,...data});},actionPlayer(id){const p=this.state.players[id];if(!p)throw Error('missing player');return p;},player(id){return this.actionPlayer(id);},snapshot(){return structuredClone(this.state);}};
  rt.state={id:'phase-1',lifecycle:'RUNNING',roomId:rt.room.roomId,players:{p1:{id:'p1',classId,professionTier,connected:true,health:100,sanity:30,nodeRole:'hall',roomId:rt.room.roomId},p2:{id:'p2',classId:'profession-1',professionTier:1,connected:true,health:100,sanity:25,nodeRole:'hall',roomId:rt.room.roomId}},monsters:{m1:{id:'m1',kind:'swarm-weakling',nodeRole:'hall-fork',previousNode:'hall',nextNode:'tribute-door',chasingActorId:'p1'}},worldEffects:{lastKnownNodes:{p1:'hall-fork'}}};
  return rt;
}

test('adapter only advertises mapped active abilities and enforces canonical actor profile',()=>{
  assert.equal(R.abilitySpec({classId:'profession-2',professionTier:3}),null);
  assert.equal(R.abilitySpec({classId:'profession-10',professionTier:2}),null);
  assert.deepEqual(R.abilitySpec({classId:'profession-7',professionTier:2}),{action:'scold',uses:2,targets:['monster'],tier:2});
  const rt=runtime('profession-3',1);R.setup(rt);
  assert.throws(()=>R.ability(rt,'p1','monster:m1'),/Invalid profession action target/);
  assert.throws(()=>A.activateProfessionAction({state:rt.state,nowMs:rt.now()}, {actorId:'p1',professionId:'profession-7',tier:1,action:'scold',targetId:'m1'}),/must match/);
});

test('anchor vision resolves exact positions in both approved room layouts',()=>{
  const rt=runtime('profession-2',1);R.setup(rt);
  const out=[];
  for(const room of C.layouts){
    const h=C.resolvePlacement(room,'hall').position,y=C.resolvePlacement(room,'yard').position;
    const d=Math.hypot(h[0]-y[0],h[1]-y[1],h[2]-y[2]);
    out.push(A.isDarkAnchorVisible({professionId:'profession-2',tier:1,room,viewerRole:'hall',anchorRole:'yard',inDarkness:true}));
    assert.equal(out.at(-1),d<=10);
  }
  assert.deepEqual(out,[true,true]);
});

test('adapter abilities consume source uses, emit events, and temporary clearing retains per-haunt use',()=>{
  const rt=runtime('profession-3',1);R.setup(rt);
  R.ability(rt,'p1','self');assert.equal(rt.state.professionActions.effects[0].kind,'vanish');
  assert.equal(rt.events[0].type,'profession-vanished');
  R.temporaryClear(rt);assert.equal(rt.state.professionActions.effects.length,0);
  assert.equal(rt.state.professionActions.uses['phase-1:p1:profession-3:vanish'],1);
  assert.throws(()=>R.ability(rt,'p1','self'),/use limit/);
  rt.state.id='phase-2';R.setup(rt);R.ability(rt,'p1','self');
  assert.equal(rt.state.professionActions.uses['phase-2:p1:profession-3:vanish'],1);
});

test('scold uses the room graph and supplied adjacent previous node',()=>{
  const rt=runtime('profession-7',1);R.setup(rt);
  assert.equal(rt.room.graph.edges.some(([a,b])=>(a==='hall-fork'&&b==='hall')||(b==='hall-fork'&&a==='hall')),true);
  R.ability(rt,'p1','monster:m1');
  assert.equal(rt.state.monsters.m1.nodeRole,'hall');
  assert.equal(rt.events[0].type,'profession-scold-pushback');
});

test('item adapters preserve food, drink and battery source behavior',()=>{
  let rt=runtime('profession-10',2);R.setup(rt);
  const type={id:'D228',tags:['food'],healthDelta:20,sanityDelta:10};
  assert.deepEqual(R.modifyItemRestoration(rt,rt.state.players.p1,rt.state.players.p2,type,{healthDelta:20,sanityDelta:10}),{healthDelta:40,sanityDelta:30});
  const battery={id:'battery-fixture',tags:['battery']};
  assert.deepEqual(R.modifyItemRestoration(rt,rt.state.players.p1,rt.state.players.p2,battery,{batteryDelta:15}),{batteryDelta:35});
  rt=runtime('profession-7',2);R.setup(rt);
  assert.deepEqual(R.modifyItemRestoration(rt,rt.state.players.p1,rt.state.players.p2,type,{healthDelta:20,sanityDelta:10}),{healthDelta:40,sanityDelta:10});
  rt=runtime('profession-13',3);R.setup(rt);rt.state.players.p1.sanity=40;
  R.afterItemUse(rt,rt.state.players.p1,{id:'D221',tags:['food','drink']});
  assert.equal(rt.state.players.p1.sanity,50);
  assert.equal(R.duration(rt,rt.state.players.p1,3000,'objective-hold'),2100);
  assert.equal(R.duration(rt,rt.state.players.p1,3000,'bag-open'),3000);
  assert.equal(R.duration(rt,rt.state.players.p1,3000,'revive'),3000);
});

test('terminal ticks cannot complete rests and temporary clear leaves spent uses intact',()=>{
  const rt=runtime('profession-8',3);R.setup(rt);R.ability(rt,'p1','self');
  const key='phase-1:p1:profession-8:rest';assert.equal(rt.state.professionActions.uses[key],1);
  rt.setNow(10100);rt.state.lifecycle='STOPPED';R.tick(rt);
  assert.equal(rt.state.players.p1.sanity,30);assert.equal(rt.state.professionActions.rests.p1,undefined);
  assert.equal(rt.state.professionActions.uses[key],1);
});

test('vanish hooks affect targetability and T3 movement noise radius only while active',()=>{
  const rt=runtime('profession-3',3);R.setup(rt);R.ability(rt,'p1','self');
  assert.equal(R.targetable(rt,'p1'),false);assert.equal(R.movementNoiseMultiplier(rt,'p1'),.5);
  rt.setNow(30100);assert.equal(R.targetable(rt,'p1'),true);assert.equal(R.movementNoiseMultiplier(rt,'p1'),1);
});
