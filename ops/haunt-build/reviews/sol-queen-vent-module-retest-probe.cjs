'use strict';
const test=require('node:test'),A=require('node:assert/strict');
const Q=require('../../../gameplay-dev/minotaur-scene/sandbox/content/queen-vent-ward.cjs');
const {layouts}=require('../../../gameplay-dev/minotaur-scene/sandbox/contract.cjs');
const W=require('../../../gameplay-dev/minotaur-scene/sandbox/content/web-haunt-definitions.json');
const clone=structuredClone;
function rig(room=layouts[0],type='D02'){
 let now=1000;room=clone(room); const f=W.devFixtures.find(f=>f.roomId===room.roomId);
 const state={id:'q:run',generation:1,scenarioId:Q.DATA.scenario,lifecycle:'RUNNING',roomId:room.roomId,frameId:room.frameId,roomRevision:room.revision,
 players:{a:{id:'a',connected:true,health:100,sanity:100,nodeRole:'mouth',inventory:['water']},b:{id:'b',connected:true,health:100,sanity:100,nodeRole:'tribute-door',inventory:[]}},items:{water:{id:'water',typeId:type,owner:'a',uses:2,spent:false,readyAt:0}},objective:{holds:{}},extensions:{webHauntFixtureId:f.fixtureId,webHaunts:{fixtureId:f.fixtureId,roomId:room.roomId,status:'ACTIVE',phase:1,participants:{a:{status:'FREE'},b:{status:'FREE'}}}}};
 const rt={state,room,now:()=>now,tick(){}};
 return {rt,state,set(t){now=t},now:()=>now,arm(){return Q.applyWard(rt,{actorId:'a',doorActorId:'b',itemId:'water'})},hold(id,start=now){state.objective.holds[id]={actor:id,role:id==='a'?'vent-seal':'queen-door',nodeRole:id==='a'?'mouth':'tribute-door',holdId:id+':hold',seq:1,startedAt:start,lastAt:now}},renew(){for(const h of Object.values(state.objective.holds))h.lastAt=now}};
}
function observe(x,t){return Q.observe(x.rt,t)}
function mutation(x,t,fn){A.equal(observe(x,t),true,'pre-mutation');fn();return observe(x,t)}
function both(x,t,start=x.now()){A.equal(mutation(x,t,()=>x.hold('a',start)),true);A.equal(mutation(x,t,()=>x.hold('b',start)),true)}
function advance(x,t,to){x.set(to);A.equal(observe(x,t),true,'before renewal at '+to);x.renew();A.equal(observe(x,t),true,'after renewal at '+to)}
function ready(x,t){both(x,t);for(const n of [2000,3000,4000,5000,6000])advance(x,t,n)}
for(const room of layouts)for(const type of ['D02','D23'])test(`source transaction, late partner and 4999/5000 continuous overlap ${room.roomId}/${type}`,()=>{
 const x=rig(room,type),t=x.arm();A.deepEqual(Object.keys(t),[]);A.equal(Object.isFrozen(t),true);A.equal(x.state.players.a.sanity,90);A.deepEqual([x.state.items.water.uses,x.state.items.water.readyAt],[1,21000]);
 A.throws(()=>x.arm());A.equal(x.state.players.a.sanity,90);
 A.equal(mutation(x,t,()=>x.hold('a')),true);x.set(1800);A.equal(mutation(x,t,()=>x.hold('b')),true);A.equal(mutation(x,t,()=>x.renew()),true);
 for(const n of [2800,3800,4800,5800,6799])advance(x,t,n);
 A.equal(Q.confirm(x.rt,t),false);advance(x,t,6800);A.equal(Q.confirm(x.rt,t),true);A.equal(Q.confirm(x.rt,t),false);A.equal(x.state.players.a.sanity,90);
});
test('late partners and old pre-application holds cannot precharge',()=>{
 for(const start of [0,1000]){const x=rig();x.hold('a',start);x.hold('b',start);const t=x.arm();A.equal(observe(x,t),true);for(const n of [2000,3000,4000,5000,5999])advance(x,t,n);A.equal(Q.confirm(x.rt,t),false);advance(x,t,6000);A.equal(Q.confirm(x.rt,t),true)}
});
test('exact 1499 live / 1500 revoked, and observed expired lease cannot be renewed back',()=>{
 for(const room of layouts){let x=rig(room),t=x.arm();both(x,t);x.set(2499);A.equal(observe(x,t),true);x.set(2500);A.equal(observe(x,t),false);x.renew();A.equal(observe(x,t),false);A.equal(Q.confirm(x.rt,t),false);A.deepEqual([x.state.players.a.sanity,x.state.items.water.uses],[90,1]);}
});
test('current pair identity, missing holds, and interruption remain revoked after restoration',()=>{
 const mutations=[x=>delete x.state.objective.holds.b,x=>x.state.objective.holds.b={...x.state.objective.holds.b},x=>x.state.objective.holds.b.holdId='other',x=>x.state.objective.holds.b.seq++,x=>x.state.objective.holds.b.startedAt++,x=>x.state.players.b.nodeRole='mouth',x=>x.state.players.a.connected=false,x=>x.state.players.b.health=0,x=>x.state.extensions.webHaunts.participants.b.status='FROZEN',x=>x.state.extensions.webHaunts.participants.a.status='WEB_REELED',x=>x.state.lifecycle='STOPPED'];
 for(const fn of mutations){const x=rig(),t=x.arm();both(x,t);A.equal(observe(x,t),true);const old=clone(x.state);fn(x);A.equal(observe(x,t),false);Object.assign(x.state,old);x.set(7000);A.equal(Q.confirm(x.rt,t),false);A.deepEqual([x.state.players.a.sanity,x.state.items.water.uses],[90,1]);}
});
test('stale runtime/state/room/phase/generation/graph and actor/item identities fail closed',()=>{
 const mutations=[x=>x.rt.state=clone(x.state),x=>x.rt.room=clone(x.rt.room),x=>x.state.id='replacement',x=>x.state.generation++,x=>x.state.phaseId='new',x=>x.state.scenarioId='H3-02.no-more-hiding',x=>x.state.extensions.campaign={runId:'q:run',phaseId:'new'},x=>x.state.extensions.campaign=null,x=>x.state.roomRevision++,x=>x.rt.room.graph.edges.push(['mouth','tribute-door']),x=>x.state.players.a={...x.state.players.a},x=>x.state.extensions.webHaunts.participants.b={status:'FREE'},x=>x.state.items.water={...x.state.items.water},x=>x.state.items={...x.state.items},x=>x.state.items.water.typeId='D129',x=>x.state.players.a.physicalRoomId='elsewhere',x=>x.state.physicalRoomId='elsewhere'];
 for(const fn of mutations){const x=rig(),t=x.arm();both(x,t);fn(x);A.equal(observe(x,t),false);A.equal(Q.confirm(x.rt,t),false)}
});
test('forged/cloned/serialized/foreign receipt and process restore cannot authorize; reset revokes',()=>{
 const x=rig(),t=x.arm(),y=rig();ready(x,t);
 for(const bad of [{},clone(t),JSON.parse(JSON.stringify(t)),null]){A.equal(Q.confirm(x.rt,bad),false);A.equal(observe(x,bad),false)}
 A.equal(Q.confirm(y.rt,t),false);const saved=clone(x.state);y.rt.state=saved;A.equal(Q.confirm(y.rt,t),false);Q.reset(x.rt);A.equal(Q.confirm(x.rt,t),false);A.throws(()=>x.arm());x.set(21000);const fresh=x.arm();A.notEqual(fresh,t);A.equal(x.state.items.water.uses,0);A.equal(x.state.players.a.sanity,80);
});
test('invalid eligibility and all ordinary frozen resource fields reject without any partial cost',()=>{
 const mutations=[x=>x.state.items.water.typeId='D129',x=>x.state.items.water.owner='b',x=>x.state.players.a.inventory=[],x=>x.state.items.water.uses=0,x=>x.state.items.water.uses=1.5,x=>x.state.items.water.spent=true,x=>x.state.items.water.readyAt=1001,x=>x.state.players.a.sanity=9,x=>x.state.players.a.nodeRole='tribute-door',x=>x.state.players.b.connected=false,x=>x.state.players.a.roomId='foreign',x=>x.state.extensions.webHaunts.phase=2,x=>x.state.extensions.webHaunts.participants.b.status='WEB_REELED'];
 for(const fn of mutations){const x=rig();fn(x);const before=clone(x.state);A.throws(()=>x.arm());A.deepEqual(x.state,before)}
 for(const [which,key] of [['actor','sanity'],['item','uses'],['item','spent'],['item','readyAt']]){const x=rig(),o=which==='actor'?x.state.players.a:x.state.items.water;Object.defineProperty(o,key,{value:o[key],writable:false});const before=clone(x.state);A.throws(()=>x.arm());A.deepEqual(x.state,before)}
});
test('hold malformed/future/backward fields and unsafe/backward clocks revoke before confirm',()=>{
 const muts=[h=>h.actor='b',h=>h.role='not-vent',h=>h.nodeRole='hall',h=>h.holdId='',h=>h.seq=0,h=>h.startedAt=-1,h=>h.startedAt=1001,h=>h.lastAt=1001,h=>h.lastAt=999];
 for(const fn of muts){const x=rig(),t=x.arm();both(x,t);fn(x.state.objective.holds.a);A.equal(observe(x,t),false)}
 for(const n of [-1,NaN,Infinity,Number.MAX_SAFE_INTEGER,0.5]){const x=rig();x.set(n);A.throws(()=>x.arm());A.equal(x.state.players.a.sanity,100)}
 const x=rig(),t=x.arm();both(x,t);x.set(999);A.equal(observe(x,t),false);x.set(6000);x.renew();A.equal(Q.confirm(x.rt,t),false);
});
for(const room of layouts)test(`advancing clock final commit bounds and tick mutation ${room.roomId}`,()=>{
 for(const offset of [1498,1499,1500]){const x=rig(room),t=x.arm();ready(x,t);x.set(6000+offset);let clock=x.now();x.rt.now=()=>clock++;A.equal(Q.confirm(x.rt,t),offset<1500);A.equal(Q.confirm(x.rt,t),false)}
 for(const mutate of [x=>x.state.players.b.nodeRole='hall',x=>x.state.extensions.webHaunts.participants.a.status='FROZEN',x=>x.set(7500)]){const x=rig(room),t=x.arm();ready(x,t);x.rt.tick=()=>mutate(x);A.equal(Q.confirm(x.rt,t),false)}
});
test('opaque receipt and state contain no public success, stored receipt, or automatic phase advance',()=>{
 const x=rig(),t=x.arm();ready(x,t);A.equal(Q.confirm(x.rt,t),true);A.equal(x.state.extensions.webHaunts.phase,1);A.equal(x.state.lifecycle,'RUNNING');A.equal(JSON.stringify(t),'{}');A.equal(JSON.stringify(x.state).includes('completed'),false);
});
test('large renewal gaps revoke even if before-renew observation is accidentally omitted; unreported change-return remains a caller responsibility',()=>{
 const x=rig(),t=x.arm();both(x,t);x.set(3000);x.renew();A.equal(observe(x,t),false);A.equal(Q.confirm(x.rt,t),false);
 const y=rig(),u=y.arm();ready(y,u);y.state.players.a.nodeRole='hall';y.state.players.a.nodeRole='mouth';A.equal(Q.confirm(y.rt,u),true,'deliberate missing transition observations cannot reconstruct movement history');
 const z=rig(),v=z.arm();ready(z,v);A.equal(observe(z,v),true);z.state.players.a.nodeRole='hall';A.equal(observe(z,v),false);z.state.players.a.nodeRole='mouth';A.equal(Q.confirm(z.rt,v),false);
});
test('canonical UTF8 source digests and exact source-row provenance match frozen data',()=>{
 const fs=require('node:fs'),crypto=require('node:crypto'),path=require('node:path');
 const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
 const root=path.resolve(__dirname,'../../..');
 for(const src of Q.DATA.sources)A.equal(sha(fs.readFileSync(path.join(root,src.file))),src.sha256);
 const rows=fs.readFileSync(path.join(root,'gameplay-dev/full-roster-20261121/Item Buff Table and Profession Passives.md'),'utf8').split(/\r?\n/);
 for(const [id,d] of Object.entries(Q.DATA.items)){A.equal(sha(Buffer.from(rows[d.row-1],'utf8')),d.sha256);A.match(rows[d.row-1],new RegExp('\\| '+id+' \\|'));A.deepEqual([d.baseUses,d.sanityCost,d.cooldownMs],[2,10,20000])}
 const l6=fs.readFileSync(path.join(root,'sim/part2/hidden_files/gap-lane-06-space-axis-fleshed-20261110.md'),'utf8').split(/\r?\n/);
 A.match(l6[59],/ward \+ hold still 5s while another holds the door/);A.match(l6[104],/Holy Water \/ Zamzam sealing the vent \(H3-1 HS\)/);
});
test('ordinary inherited nonwritable cooldown forces mid-transaction rollback and grants no receipt',()=>{
 const x=rig(),item=x.state.items.water;delete item.readyAt;const proto={};Object.defineProperty(proto,'readyAt',{value:0,writable:false});Object.setPrototypeOf(item,proto);
 A.throws(()=>x.arm());A.deepEqual([x.state.players.a.sanity,item.uses,item.spent],[100,2,false]);A.equal(Object.hasOwn(item,'readyAt'),false);A.equal(Q.confirm(x.rt,{}),false);
 Object.setPrototypeOf(item,Object.prototype);const t=x.arm();A.ok(t);A.deepEqual([x.state.players.a.sanity,item.uses,item.readyAt],[90,1,21000]);
});
test('arming has no invented ward expiry while both participants remain current and no hold has begun',()=>{
 const x=rig(),t=x.arm();x.set(100000);A.equal(observe(x,t),true);both(x,t);for(const n of [101000,102000,103000,104000,105000])advance(x,t,n);A.equal(Q.confirm(x.rt,t),true);A.equal(x.state.items.water.uses,1);
});

test('original exact1500 advancing-clock trace now permanently rejects in both rooms without refund',()=>{
 for(const room of layouts){const x=rig(room),t=x.arm();A.equal(mutation(x,t,()=>x.hold('a')),true);x.set(1100);A.equal(mutation(x,t,()=>x.hold('b')),true);const trace=[];let i=0;
 for(const [pre,id]of [[2499,'a'],[2599,'b'],[3999,'a'],[4099,'b'],[5499,'a'],[5599,'b']]){let now=pre;x.rt.now=()=>now++;const old=x.state.objective.holds[id].lastAt;A.equal(observe(x,t),i===0);const write=x.rt.now();x.state.objective.holds[id].lastAt=write;if(i===0)A.equal(write-old,1500,'first actual expiry write');A.equal(observe(x,t),false);trace.push({id,old,pre,write,post:now-1});i++;}
 let now=6100;x.rt.now=()=>now++;A.equal(Q.confirm(x.rt,t),false);A.deepEqual([x.state.players.a.sanity,x.state.items.water.uses],[90,1]);console.log('FIXED_ORIGINAL_TRACE',JSON.stringify({room:room.roomId,trace,completed:false}));}
});
test('1499 actual renewal writes with advancing clock remain continuously legitimate and complete after5s in both rooms',()=>{
 for(const room of layouts){const x=rig(room),t=x.arm();A.equal(mutation(x,t,()=>x.hold('a')),true);x.set(1100);A.equal(mutation(x,t,()=>x.hold('b')),true);const trace=[];
 for(const [pre,id]of [[2498,'a'],[2598,'b'],[3997,'a'],[4097,'b'],[5496,'a'],[5596,'b']]){let now=pre;x.rt.now=()=>now++;const old=x.state.objective.holds[id].lastAt;A.equal(observe(x,t),true);const write=x.rt.now();x.state.objective.holds[id].lastAt=write;A.equal(write-old,1499);A.equal(observe(x,t),true);trace.push({id,old,pre,write,post:now-1});}
 let now=6099;x.rt.now=()=>now++;A.equal(Q.confirm(x.rt,t),false,'4999ms overlap');A.equal(Q.confirm(x.rt,t),true,'5000ms overlap');A.equal(Q.confirm(x.rt,t),false);A.deepEqual([x.state.players.a.sanity,x.state.items.water.uses],[90,1]);console.log('VALID_1499_TRACE',JSON.stringify({room:room.roomId,trace,completed:true}));}
});
