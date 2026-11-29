'use strict';
const {test}=require('node:test'), A=require('node:assert/strict'),path=require('node:path');
const content=path.resolve(__dirname,'../../../../gameplay-dev/minotaur-scene/sandbox/content');
const M=require(path.join(content,'monster-control-items.cjs')),Room=require(path.join(content,'../contract.cjs'));
const K=M.STORE_KEY,copy=structuredClone;
function rig(source='D227'){
 let time=0,callback;
 const room=copy(Room.layouts[0]);
 const state={id:'fresh-residual',scenarioId:'isolated-contract',generation:1,lifecycle:'RUNNING',roomId:room.roomId,frameId:room.frameId,roomRevision:room.revision,
 extensions:{campaign:{runId:'fresh-review',phaseId:'one'}},
 players:{a:{id:'a',connected:true,health:100,sanity:100,nodeRole:'hall',inventory:['i']}},
 items:{i:{id:'i',typeId:source,owner:'a',uses:source==='D213'?3:2}},
 monsters:{x:{id:'x',nodeRole:'hall',targetId:'a',chasingActorId:'a'}}};
 const rt={state,room,now(){const fn=callback;callback=undefined;if(fn)fn();return time;}};
 const req={actorId:'a',itemId:'i',target:'monster:x',commandId:'one',signature:'signed-one'};
 return {rt,state,req,time:n=>{time=n},callback:fn=>{callback=fn}};
}
function paid(source){const r=rig(source);r.first=M.use(r.rt,r.req);return r;}
function staged(){const r=paid();A.equal(M.reset(r.rt),true);r.state.extensions.campaign.phaseId='two';r.time(30000);return r;}
function unchanged(r){const store=r.state[K],wire=JSON.stringify(r.state),arrays=[store.effects,store.receipts,store.archivedPhases,store.identities];return ()=>{A.equal(r.state[K],store);A.equal(JSON.stringify(r.state),wire);for(const [i,k]of ['effects','receipts','archivedPhases','identities'].entries())A.equal(store[k],arrays[i]);};}
function freshReq(r){return {...r.req,commandId:'two',signature:'signed-two'};}
function move(r,at){return M.canMoveNode(r.rt,{monsterId:'x',fromNode:'hall',toNode:'mouth',at});}

test('pure staging preserves all ledger references and peer pending authority; paid commit publishes one transition',()=>{
 const r=staged(),check=unchanged(r),one=M.prepare(r.rt,r.req),two=M.prepare(r.rt,r.req);check();
 A.equal(M.use===undefined,false);A.deepEqual(M.retryPaid({...r.rt,state:{...r.state,extensions:{campaign:{runId:'fresh-review',phaseId:'one'}}}},r.req,{at:30000}).receipt,r.first.receipt);check();
 const result=M.commit(r.rt,one,freshReq(r));A.equal(result.committed,true);A.deepEqual(r.state[K].archivedPhases,['one']);A.equal(r.state[K].phaseId,'two');A.equal(r.state.items.i.uses,0);
 for(let n=0;n<3;n++)A.deepEqual(M.commit(r.rt,one,freshReq(r)).receipt,result.receipt);
 A.throws(()=>M.commit(r.rt,two,{commandId:'peer',signature:'peer'}));A.deepEqual(M.retryPaid(r.rt,r.req,{at:30000}).receipt,r.first.receipt);
});
for(const invalid of ['actor','target','cooldown','clock','lifecycle','throwing-clock'])test(`pure rejected ${invalid} leaves ledger references and pending epoch intact`,()=>{
 const r=staged(),token=M.prepare(r.rt,r.req),req={...r.req};
 if(invalid==='actor')req.actorId='missing';if(invalid==='target')req.target='monster:missing';if(invalid==='cooldown')r.time(1);if(invalid==='clock')r.time(-1);if(invalid==='lifecycle')r.state.lifecycle='ENDED';if(invalid==='throwing-clock')r.callback(()=>{throw Error('external-clock')});
 const check=unchanged(r);A.throws(()=>M.prepare(r.rt,req));check();r.state.lifecycle='RUNNING';r.time(30000);
 A.equal(M.commit(r.rt,token,freshReq(r)).committed,true);
});
for(const dest of ['actor.sanity','item.uses','item.spent','item.readyAt','monster.controlInstanceId','state.store','throwing-clock'])test(`failed staged commit ${dest} publishes no phase, marker or payment and preserves peer token`,()=>{
 const r=staged(),one=M.prepare(r.rt,r.req),peer=M.prepare(r.rt,r.req);
 let object,key,descriptor;
 if(dest==='throwing-clock')r.callback(()=>{throw Error('external-clock')});
 else{
 const parts=dest.split('.');object={actor:r.state.players.a,item:r.state.items.i,monster:r.state.monsters.x,state:r.state}[parts[0]];key=parts[1]==='store'?K:parts[1];descriptor=Object.getOwnPropertyDescriptor(object,key);
 Object.defineProperty(object,key,{value:object[key],configurable:true,writable:false,enumerable:descriptor?.enumerable??true});
 }
 const check=unchanged(r);A.throws(()=>M.commit(r.rt,one,freshReq(r)));check();
 if(object){if(descriptor)Object.defineProperty(object,key,descriptor);else delete object[key];}
 A.equal(M.commit(r.rt,peer,freshReq(r)).committed,true);A.deepEqual(r.state[K].archivedPhases,['one']);
});
for(const throwing of [false,true])test(`phase mutation in staged commit callback ${throwing?'throwing':'returning'} rejects outer write`,()=>{
 const r=staged(),token=M.prepare(r.rt,r.req),store=r.state[K],wire=JSON.stringify(store),marker=r.state.monsters.x.controlInstanceId;
 r.callback(()=>{r.state.extensions.campaign.phaseId='three';if(throwing)throw Error('external')});
 A.throws(()=>M.commit(r.rt,token,freshReq(r)));A.equal(r.state[K],store);A.equal(JSON.stringify(store),wire);A.equal(r.state.items.i.uses,1);A.equal(r.state.players.a.sanity,90);A.equal(r.state.monsters.x.controlInstanceId,marker);A.equal(r.state.extensions.campaign.phaseId,'three');
});
for(const source of ['D213','D227'])for(const cleanup of ['expiry','reset','reset-transition'])test(`${source} restored ${cleanup} effects empty gets fresh identity and preserves old receipt`,()=>{
 const r=paid(source);r.time(30000);if(cleanup==='expiry')M.tick(r.rt);else M.reset(r.rt);
 if(cleanup==='reset-transition'){r.state.extensions.campaign.phaseId='two';A.equal(M.transitionPhase(r.rt),true)}
 const rt={state:copy(r.state),room:copy(r.rt.room),now:()=>30000};A.equal(rt.state[K].effects.length,0);A.equal(M.validateState(rt,rt.state[K],30000),true);A.equal(M.bindRestored(rt,30000),true);
 rt.state.monsters.x.targetId='a';const old=copy(rt.state[K].receipts[0]),oldId=rt.state.monsters.x.controlInstanceId,result=M.use(rt,freshReq(r));
 A.notEqual(result.receipt.monsterInstanceId,oldId);A.equal(rt.state.monsters.x.controlInstanceId,result.receipt.monsterInstanceId);A.deepEqual(rt.state[K].receipts[0],old);A.equal(M.validateState(rt,rt.state[K],30000),true);
});
for(const source of ['D213','D227'])test(`${source} copied replacement during old active interval cannot inherit old authority and pays fresh instance`,()=>{
 const r=paid(source),old=r.first.receipt,oldEntity=r.state.monsters.x;r.state.monsters.x=copy(oldEntity);r.state.monsters.x.targetId='a';r.time(1);
 A.equal(move(r,1),true);A.equal(M.canTarget(r.rt,'x','a',{at:1}),true);A.equal(M.losesNode(r.rt,'x','a',{at:1}),false);
 const detached={state:copy(r.state),room:copy(r.rt.room)};detached.state.monsters.x.controlInstanceId='forged';A.equal(M.validateState(detached,detached.state[K],1),false);A.equal(M.bindRestored(detached,1),false);
 r.state.items.j={id:'j',typeId:source,owner:'a',uses:2};r.state.players.a.inventory.push('j');
 const result=M.use(r.rt,{...r.req,itemId:'j',commandId:'new-instance',signature:'new-instance-signed'});
 A.notEqual(result.receipt.monsterInstanceId,old.monsterInstanceId);A.deepEqual(r.state[K].receipts[0],old);A.equal(oldEntity.controlInstanceId,old.monsterInstanceId);A.equal(r.state[K].effects.length,1);A.equal(r.state[K].effects[0].effectId,result.receipt.effectId);A.equal(M.validateState(r.rt,r.state[K],1),true);
});
test('failed replacement marker write grants no old or new authority; later writable source use succeeds',()=>{
 const r=paid();r.state.monsters.x=copy(r.state.monsters.x);r.time(30000);const marker=r.state.monsters.x.controlInstanceId;
 Object.defineProperty(r.state.monsters.x,'controlInstanceId',{value:marker,writable:false,configurable:true,enumerable:true});const check=unchanged(r);A.throws(()=>M.use(r.rt,freshReq(r)));check();A.equal(move(r,30000),true);
 Object.defineProperty(r.state.monsters.x,'controlInstanceId',{writable:true});A.notEqual(M.use(r.rt,freshReq(r)).receipt.monsterInstanceId,marker);
});
function history(){const r=paid('D213');r.state.items.i.uses=1;r.time(20000);r.state.monsters.x.targetId='a';M.use(r.rt,freshReq(r));M.reset(r.rt);return r;}
test('stock gaps, reordered receipt arrays and canonical sequence gaps remain valid without mutation',()=>{
 const r=history(),s=copy(r.state[K]);s.nextId=11;s.receipts[1].effectId=r.state.id+':mc:10';s.receipts.reverse();const wire=JSON.stringify(s);A.equal(M.validateState(r.rt,s,20000),true);A.equal(JSON.stringify(s),wire);
 for(const stock of [2,3]){const bad=copy(s);bad.receipts[0].usesAfter=stock;A.equal(M.validateState(r.rt,bad,20000),false)}
});
for(const suffix of ['0','00','01','-1','1.0','1e0','9007199254740992'])test(`canonical effect sequence rejects ${suffix} in effects and historical receipts`,()=>{
 const r=paid(),s=copy(r.state[K]);s.effects[0].effectId=s.receipts[0].effectId=r.state.id+':mc:'+suffix;const before=JSON.stringify(s);A.equal(M.validateState(r.rt,s,0),false);A.equal(JSON.stringify(s),before);
});
test('stock order follows effect sequence without inventing receipt time or Sanity continuity constraints',()=>{
 const r=history(),s=copy(r.state[K]);s.receipts[0].startedAt=40000;s.receipts[0].expiresAt=50000;s.receipts[0].readyAt=60000;s.receipts[1].sanityBefore=100;s.receipts[1].sanityAfter=90;r.state.items.i.readyAt=60000;r.state.players.a.sanity=47;
 A.equal(M.validateState(r.rt,s,40000),true);s.receipts.reverse();A.equal(M.validateState(r.rt,s,40000),true);
});
