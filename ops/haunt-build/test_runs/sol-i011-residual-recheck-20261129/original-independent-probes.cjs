'use strict';
const {test,after}=require('node:test'), A=require('node:assert/strict'), fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'../../../..'), content=path.join(root,'gameplay-dev/minotaur-scene/sandbox/content');
const M=require(path.join(content,'monster-control-items.cjs')), Room=require(path.join(content,'../contract.cjs'));
const copy=structuredClone, K=M.STORE_KEY, observations={};
after(()=>fs.writeFileSync(path.join(__dirname,'independent-observations.json'),JSON.stringify(observations,null,2)+'\n'));
function rig(source='D227'){
 let now=0,callback;
 const room=copy(Room.layouts[0]);
 const state={id:'recheck-i011',scenarioId:'isolated-contract',generation:1,lifecycle:'RUNNING',roomId:room.roomId,frameId:room.frameId,roomRevision:room.revision,
  extensions:{campaign:{runId:'review-run',phaseId:'one'}},
  players:{a:{id:'a',connected:true,health:100,sanity:100,nodeRole:'hall',inventory:['i']},b:{id:'b',connected:true,health:100,sanity:100,nodeRole:'spine',inventory:[]}},
  items:{i:{id:'i',typeId:source,owner:'a',uses:source==='D213'?3:2}},
  monsters:{x:{id:'x',nodeRole:'hall',targetId:'a',chasingActorId:'a'},y:{id:'y',nodeRole:'spine',targetId:'b'}}};
 const rt={state,room,now(){const cb=callback;callback=undefined;if(cb)cb();return now;}};
 const req={actorId:'a',itemId:'i',target:'monster:x',commandId:'paid-one',signature:'authenticated-one'};
 return {rt,state,req,time:n=>{now=n},callback:fn=>{callback=fn}};
}
function paid(source){const r=rig(source);r.result=M.use(r.rt,r.req);return r;}
function restored(r,now=30000){return {state:copy(r.state),room:copy(r.rt.room),now:()=>now};}
function move(rt,id='x',at=1){return M.canMoveNode(rt,{monsterId:id,fromNode:rt.state.monsters[id].nodeRole,toNode:'mouth',at});}
function wire(r){return JSON.stringify(r.state);}
function attempt(fn){try{return {result:fn()}}catch(e){return {error:e.message}}}
for(const source of ['D213','D227']) for(const marker of ['absent','copied']) test(`${source} live ${marker} marker replacement isolates unrelated entities through expiry`,()=>{
 const r=paid(source),old=r.state.monsters.x,receipt=copy(r.result.receipt);
 r.state.monsters.x=marker==='copied'?copy(old):{id:'x',nodeRole:'hall',targetId:'a'};
 for(const at of [1,9999,10000,40000]){
  A.equal(move(r.rt,'x',at),true);A.equal(move(r.rt,'y',at),true);
  A.equal(M.canTarget(r.rt,'x','a',{at}),true);A.equal(M.canTarget(r.rt,'y','b',{at}),true);A.equal(M.losesNode(r.rt,'y','b',{at}),false);
 }
 r.time(40000);A.equal(M.tick(r.rt),1);A.deepEqual(r.state[K].receipts[0],receipt);A.equal(M.validateState(r.rt,r.state[K],40000),true);
 A.equal(r.state.players.a.sanity,90);A.equal(r.state.items.i.uses,source==='D213'?2:1);
});
test('detached malicious replacement mismatches remain strict and binding is atomic',()=>{
 const r=paid();
 for(const mutate of [s=>{delete s.monsters.x.controlInstanceId},s=>{s.monsters.x.controlInstanceId='invented'},s=>{s.monsters.x.nodeRole='mouth'},s=>{s.monsters.x.physicalRoomId='elsewhere'},s=>{s.players.a.nodeRole='invalid'},s=>{s[K].effects[0].monsterId='y'}]){
  const rt=restored(r,1);mutate(rt.state);const before=JSON.stringify(rt.state);
  A.equal(M.validateState(rt,rt.state[K],1),false);A.equal(M.bindRestored(rt,1),false);A.equal(JSON.stringify(rt.state),before);
 }
});
for(const advanceFirst of [false,true]) test(`phase cleanup ${advanceFirst?'after':'before'} advancement retains exact paid history and revokes plans`,()=>{
 const r=paid(),receipt=r.result.receipt;r.time(30000);const token=M.prepare(r.rt,r.req);
 if(advanceFirst)r.state.extensions.campaign.phaseId='two';
 A.equal(M.reset(r.rt),true);
 if(!advanceFirst){A.equal(r.state[K].phaseClosed,true);A.equal(M.validateState(r.rt,r.state[K],30000),true);r.state.extensions.campaign.phaseId='two';}
 A.equal(M.transitionPhase(r.rt),true);A.throws(()=>M.commit(r.rt,token,r.req));
 A.equal(r.state.items.i.readyAt,30000);A.equal(r.state.items.i.uses,1);A.deepEqual(r.state[K].archivedPhases,['one']);
 const before=wire(r);A.deepEqual(M.retryPaid(r.rt,r.req,{at:30000}).receipt,receipt);A.equal(wire(r),before);
 M.use(r.rt,{...r.req,commandId:'two',signature:'signed-two'});A.equal(r.state.items.i.uses,0);A.equal(r.state.players.a.sanity,80);
 r.state.items.i.owner='b';r.state.players.a.inventory=[];r.state.players.b.inventory=['i'];r.state.players.a.sanity=37;r.state.players.a.connected=false;r.state.players.a.health=0;
 A.deepEqual(M.retryPaid(r.rt,r.req,{at:30000}).receipt,receipt);
 A.equal(Object.isFrozen(M.retryPaid(r.rt,r.req,{at:30000}).receipt),true);
 A.equal(M.validateState(r.rt,r.state[K],30000),true);
});
test('multiple archived phases are unique, reject return to old namespace without mutation',()=>{
 const r=paid();M.reset(r.rt);r.state.extensions.campaign.phaseId='two';A.equal(M.transitionPhase(r.rt),true);
 M.reset(r.rt);r.state.extensions.campaign.phaseId='three';A.equal(M.transitionPhase(r.rt),true);
 A.deepEqual(r.state[K].archivedPhases,['one','two']);A.equal(M.transitionPhase(r.rt),true);
 r.state.extensions.campaign.phaseId='one';const before=wire(r);A.equal(M.transitionPhase(r.rt),false);A.equal(wire(r),before);
});
test('older schema fails closed without mutation or implicit promotion',()=>{
 for(const field of ['phaseClosed','archivedPhases','identities']){
  const r=paid();delete r.state[K][field];const before=wire(r);
  A.equal(M.validateState(r.rt,r.state[K],1),false);A.equal(M.bindRestored(r.rt,1),false);A.equal(M.reset(r.rt),false);A.throws(()=>M.prepare(r.rt,r.req));A.equal(wire(r),before);
 }
});
test('resource and entity tamper matrix rejects atomically; historical retired identity remains valid',()=>{
 const r=paid();M.reset(r.rt);
 for(const mutate of [s=>{s.items.i.uses=2},s=>{s.items.i.readyAt=0},s=>{s.items.i.uses=0;s.items.i.spent=false},s=>{s[K].receipts[0].monsterId='unknown'},s=>{s[K].identities=[]},s=>{s[K].identities.push(copy(s[K].identities[0]))},s=>{s[K].identities[0].monsterId='y'},s=>{s.monsters.x.nodeRole='invalid'},s=>{s.players.a.physicalRoomId='wrong'},s=>{s.monsters.x.roomId='wrong'},s=>{s[K].archivedPhases=['old','old']},s=>{s[K].archivedPhases=['one']},s=>{s[K].receipts[0].startedAt=2;s[K].receipts[0].expiresAt=10002;s[K].receipts[0].readyAt=30002;s.items.i.readyAt=30002}]){
  const rt=restored(r,1);mutate(rt.state);const before=JSON.stringify(rt.state);A.equal(M.validateState(rt,rt.state[K],1),false);A.equal(JSON.stringify(rt.state),before);
 }
 const rt=restored(r,1);delete rt.state.monsters.x;rt.state.players.a.sanity=100;rt.state.items.i.owner='b';rt.state.items.i.uses=0;rt.state.items.i.spent=true;
 A.equal(M.validateState(rt,rt.state[K],1),true);A.deepEqual(M.retryPaid(rt,r.req,{at:1}).receipt,r.result.receipt);
});
for(const throwing of [false,true]) test(`reset callback epoch rejects prepare ${throwing?'throwing':'returning'} without debit`,()=>{
 const r=rig();r.callback(()=>{M.reset(r.rt);if(throwing)throw Error('external')});A.throws(()=>M.prepare(r.rt,r.req));A.equal(r.state.players.a.sanity,100);A.equal(r.state[K],undefined);
});
test('duplicate recognized plan remains immutable and exact-retryable then revoked by reset',()=>{
 const r=paid();r.time(30000);const token=M.prepare(r.rt,r.req),before=wire(r);
 for(let i=0;i<4;i++){const v=M.commit(r.rt,token,r.req);A.equal(v.duplicate,true);A.deepEqual(v.receipt,r.result.receipt);A.equal(Object.isFrozen(v.receipt),true)}
 A.equal(wire(r),before);A.throws(()=>M.commit(r.rt,token,{...r.req,signature:'conflict'}));M.reset(r.rt);A.throws(()=>M.commit(r.rt,token,r.req));
});
test('reentrant phase cleanup during clock rejects outer debit while retaining nested lifecycle',()=>{
 const r=paid();r.time(30000);const token=M.prepare(r.rt,r.req);
 r.callback(()=>{M.reset(r.rt);r.state.extensions.campaign.phaseId='two';A.equal(M.transitionPhase(r.rt),true)});
 A.throws(()=>M.commit(r.rt,token,{...r.req,commandId:'outer'}));A.equal(r.state.items.i.uses,1);A.equal(r.state.players.a.sanity,90);A.deepEqual(r.state[K].archivedPhases,['one']);
});
test('reentrant different token valid payment is retained and outer stale transaction does not debit',()=>{
 const r=rig(),one=M.prepare(r.rt,r.req),two=M.prepare(r.rt,r.req);
 r.callback(()=>{M.commit(r.rt,two,{...r.req,commandId:'nested'});});A.throws(()=>M.commit(r.rt,one,r.req));A.equal(r.state[K].receipts.length,1);A.equal(r.state.players.a.sanity,90);
});
for(const invalid of ['actor','target','cooldown','clock','lifecycle']) test(`rejected ${invalid} operation must not perform implicit phase transition`,()=>{
 const r=paid();M.reset(r.rt);r.state.extensions.campaign.phaseId='two';r.time(30000);
 const req={...r.req,commandId:'invalid'};
 if(invalid==='actor')req.actorId='unknown';if(invalid==='target')req.target='monster:unknown';if(invalid==='cooldown')r.time(1);if(invalid==='clock')r.time(-1);if(invalid==='lifecycle')r.state.lifecycle='ENDED';
 const before=wire(r);const result=attempt(()=>M.prepare(r.rt,req));observations[`invalid-${invalid}-phase-mutation`]={result,before:JSON.parse(before)[K],after:copy(r.state[K])};
 A.ok(result.error);A.equal(wire(r),before,'invalid operation must not mutate namespace or archive history');
});
for(const cleanup of ['expiry-tick','reset-same-phase','reset-transition']) test(`fresh payment after restored ${cleanup} can assign current instance identity`,()=>{
 const r=paid();r.time(30000);
 if(cleanup==='expiry-tick')M.tick(r.rt);else M.reset(r.rt);
 if(cleanup==='reset-transition'){r.state.extensions.campaign.phaseId='two';A.equal(M.transitionPhase(r.rt),true)}
 const rt=restored(r);A.equal(M.validateState(rt,rt.state[K],30000),true);A.equal(M.bindRestored(rt,30000),true);
 const result=attempt(()=>M.use(rt,{...r.req,commandId:'new-paid',signature:'new-signed'}));observations[`restored-${cleanup}-new-payment`]=result;
 A.equal(result.result?.committed,true,'validated restored current entity with remaining stock must allow a new paid use');A.equal(rt.state.items.i.uses,0);
});
test('live copied-marker replacement can receive a new paid effect with fresh instance identity',()=>{
 const r=paid();r.state.monsters.x=copy(r.state.monsters.x);r.time(30000);
 const result=attempt(()=>M.use(r.rt,{...r.req,commandId:'new-entity',signature:'new-entity-signature'}));observations['copied-marker-new-payment']=result;
 A.equal(result.result?.committed,true);A.notEqual(result.result.receipt.monsterInstanceId,r.result.receipt.monsterInstanceId);
});
test('history rejects a later paid receipt increasing stock for the same item',()=>{
 const r=paid();r.time(30000);M.use(r.rt,{...r.req,commandId:'second',signature:'second-signed'});M.reset(r.rt);
 const candidate=copy(r.state[K]);candidate.receipts[1].usesAfter=2;
 const accepted=M.validateState(r.rt,candidate,30000);observations['increasing-paid-stock-history']={accepted,receipts:candidate.receipts.map(x=>({startedAt:x.startedAt,usesAfter:x.usesAfter}))};A.equal(accepted,false);
});
test('malformed transition is rejected atomically including returning to archived phase',()=>{
 const r=paid();M.reset(r.rt);r.state.extensions.campaign.phaseId='two';r.state[K].identities[0].monsterId='unknown';const before=wire(r);
 A.equal(M.transitionPhase(r.rt),false);A.equal(wire(r),before);
});
test('diagnostic: live binding or absent retired marker permits the identical eligible payment',()=>{
 const r=paid();r.time(30000);M.tick(r.rt);
 const rt=restored(r),req={...r.req,commandId:'new-paid',signature:'new-signed'};
 A.equal(M.validateState(rt,rt.state[K],30000),true);A.equal(M.bindRestored(rt,30000),true);
 const before=JSON.stringify(rt.state),rejected=attempt(()=>M.use(rt,req));A.ok(rejected.error);A.equal(JSON.stringify(rt.state),before);
 A.equal(M.use(r.rt,req).committed,true,'live private binding survives cleanup');
 // Diagnostic only: do not apply this mutation to gameplay or recommend bypassing validation.
 delete rt.state.monsters.x.controlInstanceId;
 const accepted=attempt(()=>M.use(rt,req));A.equal(accepted.result?.committed,true);
 observations['restore-marker-cause-control']={rejected,acceptedReceipt:accepted.result.receipt,liveCommitted:true};
});
test('diagnostic: no-marker live replacement accepts a new payment and records distinct history',()=>{
 const r=paid();r.state.monsters.x={id:'x',nodeRole:'hall',targetId:'a'};r.time(30000);
 const result=M.use(r.rt,{...r.req,commandId:'new-instance',signature:'new-instance-signature'});
 A.notEqual(result.receipt.monsterInstanceId,r.result.receipt.monsterInstanceId);A.equal(r.state[K].identities.length,2);A.equal(M.validateState(r.rt,r.state[K],30000),true);
});
test('diagnostic: altered historical stock passes while increased present stock remains rejected',()=>{
 const r=paid();r.time(30000);M.use(r.rt,{...r.req,commandId:'second',signature:'second-signed'});M.reset(r.rt);
 const candidate=copy(r.state[K]);candidate.receipts[1].usesAfter=2;A.equal(M.validateState(r.rt,candidate,30000),true);
 r.state.items.i.uses=2;r.state.items.i.spent=false;A.equal(M.validateState(r.rt,candidate,30000),false);
 observations['history-boundary-control']={historicalContradictionAccepted:true,currentRefillRejected:true,note:'structural consistency only; no authentication or refund exploit claimed'};
});
