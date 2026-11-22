'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),Q=require('./queen-vent-ward.cjs'),{layouts}=require('../contract.cjs'),W=require('./web-haunt-definitions.json');
function rig(room=layouts[0],type='D02'){
 let now=1000;const fixture=W.devFixtures.find(f=>f.roomId===room.roomId),state={id:'queen-run',generation:1,scenarioId:'H3-01.the-queen',lifecycle:'RUNNING',roomId:room.roomId,frameId:room.frameId,roomRevision:room.revision,players:{a:{id:'a',connected:true,health:100,sanity:100,nodeRole:'mouth',inventory:['water']},b:{id:'b',connected:true,health:100,sanity:100,nodeRole:'tribute-door',inventory:[]}},items:{water:{id:'water',typeId:type,owner:'a',uses:2,spent:false,readyAt:0}},objective:{holds:{}},extensions:{webHauntFixtureId:fixture.fixtureId,webHaunts:{fixtureId:fixture.fixtureId,roomId:room.roomId,status:'ACTIVE',phase:1,participants:{a:{status:'FREE'},b:{status:'FREE'}}}}};const rt={state,room,now:()=>now,tick(){}};return {rt,state,set(v){now=v},time:()=>now,hold(id,role,node,start=now){const h={actor:id,role,nodeRole:node,holdId:`hold-${id}`,seq:1,startedAt:start,lastAt:now};state.objective.holds[id]=h;return h;},renew(){for(const h of Object.values(state.objective.holds))h.lastAt=now;}};
}
const arm=x=>Q.applyWard(x.rt,{actorId:'a',doorActorId:'b',itemId:'water'});
for(const room of layouts)for(const type of ['D02','D23'])test(`${type} paid ward and five-second overlap in ${room.roomId}`,()=>{
 const x=rig(structuredClone(room),type),token=arm(x);assert.equal(x.state.players.a.sanity,90);assert.equal(x.state.items.water.uses,1);assert.equal(x.state.items.water.readyAt,21000);assert.equal(Q.observe(x.rt,token),true,'arming before holds remains valid');
 x.hold('a','vent-seal','mouth');assert.equal(Q.observe(x.rt,token),true);x.set(1500);x.renew();x.hold('b','queen-door','tribute-door');assert.equal(Q.observe(x.rt,token),true);
 for(const t of [2500,3500,4500,5500]){x.set(t);x.renew();assert.equal(Q.observe(x.rt,token),true);}
 x.set(6499);x.renew();assert.equal(Q.confirm(x.rt,token),false);x.set(6500);x.renew();assert.equal(Q.confirm(x.rt,token),true);assert.equal(Q.confirm(x.rt,token),false);
});

test('lease exactly 1500 expires; 1499 remains live and final clock is after tick',()=>{
 let x=rig(),token=arm(x);x.hold('a','vent-seal','mouth');x.hold('b','queen-door','tribute-door');Q.observe(x.rt,token);x.set(2499);assert.equal(Q.observe(x.rt,token),true);x.set(2500);assert.equal(Q.observe(x.rt,token),false);
 x=rig();token=arm(x);x.hold('a','vent-seal','mouth');x.hold('b','queen-door','tribute-door');Q.observe(x.rt,token);for(const t of [2000,3000,4000,5000]){x.set(t);x.renew();Q.observe(x.rt,token);}x.set(5999);x.renew();x.set(7498);x.rt.tick=()=>x.set(7499);assert.equal(Q.confirm(x.rt,token),false);assert.equal(Q.observe(x.rt,token),false);
});

test('bound hold removal, replacement, movement, freeze, disconnect and STOP revoke without refund',()=>{
 for(const mutate of [x=>delete x.state.objective.holds.b,x=>{x.state.objective.holds.b={...x.state.objective.holds.b};},x=>{x.state.players.b.nodeRole='hall';},x=>{x.state.extensions.webHaunts.participants.a.status='FROZEN';},x=>{x.state.extensions.webHaunts.participants.b.status='WEB_REELED';},x=>{x.state.players.b.connected=false;},x=>{x.state.players.a.health=0;},x=>{x.state.lifecycle='STOPPED';},x=>{x.state.generation++;}]){
  const x=rig(),token=arm(x);x.hold('a','vent-seal','mouth');x.hold('b','queen-door','tribute-door');Q.observe(x.rt,token);mutate(x);assert.equal(Q.observe(x.rt,token),false);assert.equal(x.state.players.a.sanity,90);assert.equal(x.state.items.water.uses,1);assert.equal(Q.confirm(x.rt,token),false);
 }
});

test('wrong item, aliases, graph, fixture, actor, cooldown, and foreign or copied receipts fail closed',()=>{
 for(const mutate of [x=>{x.state.items.water.typeId='D129';},x=>{x.state.players.a.physicalRoomId='foreign';},x=>{x.rt.room.graph.edges.push(['hall','mouth']);},x=>{x.state.frameId='wrong';},x=>{x.state.roomRevision++;},x=>{x.state.extensions.webHaunts.fixtureId='fake';},x=>{x.state.players.b.nodeRole='mouth';},x=>{x.state.items.water.readyAt=2000;}]){const x=rig(structuredClone(layouts[0]));mutate(x);assert.throws(()=>arm(x));assert.equal(x.state.players.a.sanity,100);assert.equal(x.state.items.water.uses,2);}
 const x=rig(),t=arm(x),foreign=rig();assert.equal(Q.observe(x.rt,{}),false);assert.equal(Q.observe(foreign.rt,t),false);assert.equal(Q.observe(x.rt,{...t}),false);Q.reset(x.rt);assert.equal(Q.observe(x.rt,t),false);
});

test('reset, phase/session replacement and process-style restore lose private authority',()=>{
 for(const change of [x=>Q.reset(x.rt),x=>{x.state.extensions.campaign={runId:'r',phaseId:'new'};},x=>{x.state.id='new';},x=>{x.rt.state=structuredClone(x.state);}]){const x=rig(),t=arm(x);change(x);assert.equal(Q.observe(x.rt,t),false);}
 const x=rig(),t=arm(x),other=rig();other.rt.state=structuredClone(x.state);assert.equal(Q.confirm(other.rt,t),false);
});

test('transaction failure has no resource cost; new paid attempt required after interruption',()=>{
 const x=rig();Object.freeze(x.state.items.water);assert.throws(()=>arm(x));assert.equal(x.state.players.a.sanity,100);assert.equal(x.state.items.water.uses,2);
 const y=rig(),t=arm(y);y.hold('a','vent-seal','mouth');Q.observe(y.rt,t);delete y.state.objective.holds.a;assert.equal(Q.observe(y.rt,t),false);assert.equal(y.state.items.water.uses,1);y.set(21000);const next=arm(y);assert.ok(next);assert.equal(y.state.items.water.uses,0);assert.equal(y.state.players.a.sanity,80);
});

test('participant, status, item and fixture object replacement revoke identity even with copied values',()=>{
 for(const mutate of [x=>{x.state.players.b={...x.state.players.b};},x=>{x.state.extensions.webHaunts.participants.a={status:'FREE'};},x=>{x.state.items.water={...x.state.items.water};},x=>{x.state.items={...x.state.items};},x=>{x.state.extensions.webHaunts={...x.state.extensions.webHaunts};}]){const x=rig(),t=arm(x);mutate(x);assert.equal(Q.observe(x.rt,t),false);}
});

test('fresh attempt cannot borrow pre-ward hold time and unsafe clock fails before charge',()=>{
 const x=rig();x.hold('a','vent-seal','mouth',0);x.hold('b','queen-door','tribute-door',0);const t=arm(x);Q.observe(x.rt,t);for(const time of [2000,3000,4000,5000]){x.set(time);x.renew();Q.observe(x.rt,t);}x.set(5999);x.renew();assert.equal(Q.confirm(x.rt,t),false);x.set(6000);x.renew();assert.equal(Q.confirm(x.rt,t),true);
 const y=rig();y.set(Number.MAX_SAFE_INTEGER);assert.throws(()=>arm(y));assert.equal(y.state.players.a.sanity,100);assert.equal(y.state.items.water.uses,2);
});

for(const room of layouts)test(`advancing-clock renewals enforce continuity at 1499/1500 in ${room.roomId}`,()=>{
  for(const gap of [1499,1500]){
    const x=rig(structuredClone(room));let now=1000;x.rt.now=()=>now++;
    const token=arm(x),a=x.hold('a','vent-seal','mouth',1000),b=x.hold('b','queen-door','tribute-door',1000);
    assert.equal(Q.observe(x.rt,token),true);
    now=2000;assert.equal(Q.observe(x.rt,token),true);b.lastAt=x.rt.now();assert.equal(Q.observe(x.rt,token),true);
    now=1000+gap-1;assert.equal(Q.observe(x.rt,token),true);a.lastAt=x.rt.now();
    assert.equal(Q.observe(x.rt,token),gap===1499,`post-renew gap ${gap}`);
    if(gap===1500){assert.equal(Q.confirm(x.rt,token),false);assert.equal(Q.observe(x.rt,token),false);continue;}
    // Unchanged timestamps remain valid; every subsequent actual renewal is within the lease.
    assert.equal(Q.observe(x.rt,token),true);
    for(const tick of [3000,4000,5000,6001]){now=tick;assert.equal(Q.observe(x.rt,token),true);a.lastAt=x.rt.now();b.lastAt=x.rt.now();assert.equal(Q.observe(x.rt,token),true);}
    assert.equal(Q.confirm(x.rt,token),true,'continuous sub-1500 renewals complete after 5000ms');
  }
});

for(const room of layouts)test(`payment clock callbacks cannot charge replaced or invalid authority in ${room.roomId}`,()=>{
 for(const mode of ['reset','new-state','actor','door','item','freeze']){const x=rig(structuredClone(room)),old=x.state,actor=old.players.a,item=old.items.water;let changed=false;x.rt.now=()=>{if(!changed){changed=true;if(mode==='reset')Q.reset(x.rt);if(mode==='new-state')x.rt.state=structuredClone(old);if(mode==='actor')old.players.a={...actor};if(mode==='door')old.players.b={...old.players.b};if(mode==='item')old.items.water={...item};if(mode==='freeze')old.extensions.webHaunts.participants.b.status='FROZEN';}return 1000;};assert.throws(()=>arm(x),undefined,mode);assert.equal(actor.sanity,100,mode);assert.equal(item.uses,2,mode);assert.equal(old.items.water.uses,2,mode);if(mode==='freeze')assert.equal(old.extensions.webHaunts.participants.b.status,'FROZEN');}
});
for(const room of layouts)test(`final clock callback invalidates reset and live participant changes in ${room.roomId}`,()=>{
 for(const mode of ['reset','freeze','door','new-state']){const x=rig(structuredClone(room)),token=arm(x);x.hold('a','vent-seal','mouth');x.hold('b','queen-door','tribute-door');assert.equal(Q.observe(x.rt,token),true);for(const n of [2000,3000,4000,5000,6000]){x.set(n);x.renew();assert.equal(Q.observe(x.rt,token),true);}let changed=false;x.rt.now=()=>{if(!changed){changed=true;if(mode==='reset')Q.reset(x.rt);if(mode==='freeze')x.state.extensions.webHaunts.participants.b.status='FROZEN';if(mode==='door')x.state.players.b={...x.state.players.b};if(mode==='new-state')x.rt.state=structuredClone(x.state);}return 6000;};assert.equal(Q.confirm(x.rt,token),false,mode);assert.equal(x.state.items.water.uses,1);assert.equal(Q.observe(x.rt,token),false);}
});

for(const room of layouts)test(`shared canonical fixture covers every anchor and immutable geometry before ward debit: ${room.roomId}`,()=>{
 const roles=['hall','hall-fork','tribute-door','spine','corner-a','corner-b','mouth'];
 const variants=[...roles.flatMap(role=>[`move:${role}`,`remove:${role}`]),'graph','placements','schema','frame','paired-revision'];
 for(const mode of variants){const x=rig(structuredClone(room)),actor=x.state.players.a,item=x.state.items.water;let injected=false;x.rt.now=()=>{if(!injected){injected=true;const [kind,role]=mode.split(':');if(kind==='move')x.rt.room.anchors.find(a=>a.id===role).position[0]+=.125;if(kind==='remove')x.rt.room.anchors=x.rt.room.anchors.filter(a=>a.id!==role);if(mode==='graph')x.rt.room.graph.edges.push(['hall','mouth']);if(mode==='placements')x.rt.room.placements.hall='mouth';if(mode==='schema')x.rt.room.schemaVersion++;if(mode==='frame'){x.rt.room.frameId='changed';x.state.frameId='changed';}if(mode==='paired-revision'){x.rt.room.revision++;x.state.roomRevision++;}}return 1000;};assert.throws(()=>arm(x),undefined,mode);assert.equal(injected,true,mode);assert.equal(item.uses,2,mode);assert.equal(actor.sanity,100,mode);}
});

test('shared fixture helper is pure and returns stable canonical authority in both rooms',()=>{
 const fixture=require('./queen-vent-context.cjs');for(const room of layouts){const copy=structuredClone(room),before=JSON.stringify(copy),first=fixture.fixtureForRoom(copy);assert.ok(first);assert.equal(fixture.fixtureForRoom(copy),first);assert.equal(JSON.stringify(copy),before);assert.equal(first.fixtureId,require('./queen-vent-runtime.cjs').fixtureForRoom(copy));}
});
