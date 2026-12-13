'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const path = require('node:path');
const base = path.resolve(__dirname, '../../../../gameplay-dev/minotaur-scene/sandbox');
const { ContentRuntime } = require(path.join(base, 'content/runtime.cjs'));
const Native = require(path.join(base, 'content/monster-control-runtime.cjs'));
const Control = require(path.join(base, 'content/monster-control-items.cjs'));
const Storage = require(path.join(base, 'content/storage.cjs'));
const { layouts } = require(path.join(base, 'contract.cjs'));
const hash = s => crypto.createHash('sha256').update(s).digest('hex');
// Fresh independent harness, real runtime; fixture rows deliberately never enter catalog.
function rig(source = 'D227', room = layouts[0]) {
  let t = 1000;
  const rt = new ContentRuntime({room: structuredClone(room), layout: Storage.fixture(room), now: () => t});
  rt.join('owner'); rt.join('peer'); rt.start('owner', 'H6-02.light-ritual');
  const item = {id:'review-item', typeId:source, owner:'owner', uses:source === 'D213' ? 3 : 2, spent:false, readyAt:0};
  rt.state.items[item.id] = item; rt.state.players.owner.inventory.push(item.id);
  rt.state.monsters.review = {id:'review', nodeRole:'hall', previousNode:'spine', nextNode:'mouth', targetId:'owner', chasingActorId:'owner', roomId:room.roomId};
  const cmd = {actor:'owner', commandId:'review-command', generation:rt.state.generation, type:'use', payload:{itemId:item.id,target:'monster:review'}};
  return {rt, cmd, item, set: value => {t=value;}};
}
const stock = r => [r.rt.state.players.owner.sanity, r.item.uses];
const key = r => r.cmd.actor+':'+r.cmd.commandId;
const saved = r => ({state:structuredClone(r.rt.state), room:structuredClone(r.rt.room), ledger:new Map(Map.prototype.entries.call(r.rt.seen))});
const validate = (s, at=1000) => Native.validateCheckpoint(s.state,s.room,s.ledger,at);
function restored(r, at=5000) {
  const rt=new ContentRuntime({room:structuredClone(r.rt.room),layout:Storage.fixture(r.rt.room),now:()=>at});
  rt.state=structuredClone(r.rt.state); rt.seen=new Map(r.rt.seen); return rt;
}

test('exact envelope hashes correspond to one native JSON entry and detached frozen receipt', () => {
  for (const room of layouts) for (const source of ['D213','D227']) {
    const r=rig(source,room); let called=0;
    const paid=Native.apply(r.rt,r.cmd,result=>{
      called++; assert.equal(Map.prototype.get.call(r.rt.seen,key(r)),JSON.stringify(r.cmd));
      assert.equal(result.receipt.commandId,'native:'+hash(key(r)));
      assert.equal(result.receipt.signature,hash(JSON.stringify(r.cmd)));
      assert.equal(Native.validateCheckpoint(r.rt.state,r.rt.room,r.rt.seen,1000),true);
      assert.equal(Object.isFrozen(result.receipt),true);
      assert.notEqual(result.receipt,r.rt.state[Control.STORE_KEY].receipts[0]);
    });
    assert.equal(called,1); assert.equal(paid.committed,true);
    assert.deepEqual(stock(r),[90,source==='D213'?2:1]);
  }
});

test('envelope extra/accessor/symbol/invalid actor/generation/target never pays', () => {
  const mutations=[r=>r.cmd.extra=1,r=>Object.defineProperty(r.cmd,'actor',{get:()=> 'owner',enumerable:true}),
    r=>r.cmd[Symbol('extra')]=1,r=>r.cmd.actor='outside',r=>r.cmd.commandId='',r=>r.cmd.commandId='x'.repeat(121),
    r=>r.cmd.generation++,r=>r.cmd.payload.extra=1,r=>r.cmd.payload.target='monster:',r=>r.cmd.payload.target='boss'];
  for(const change of mutations){const r=rig();change(r);assert.throws(()=>Native.apply(r.rt,r.cmd));assert.deepEqual(stock(r),[100,2]);assert.equal(r.rt.seen.size,0);}
});

test('retry bypasses current life/stock/ownership/lock eligibility but preserves exact history', () => {
  for(const source of ['D213','D227']){
    const r=rig(source),paid=Native.apply(r.rt,r.cmd);r.set(5000);
    r.rt.state.players.owner.connected=false;r.rt.state.players.owner.health=0;r.rt.state.players.owner.sanity=0;
    r.rt.state.players.owner.inventory=[];r.item.owner='peer';r.rt.state.players.peer.inventory.push(r.item.id);
    r.rt.state.monsters.review.targetId='peer';let hooks=0;
    const result=Native.apply(r.rt,r.cmd,()=>hooks++);
    assert.equal(result.duplicate,true);assert.deepEqual(result.receipt,paid.receipt);assert.equal(hooks,0);
    assert.deepEqual(stock(r),[0,source==='D213'?2:1]);
    const changed=structuredClone(r.cmd);changed.payload.target='monster:elsewhere';assert.throws(()=>Native.apply(r.rt,changed),/mismatch/);
  }
});

test('all overridden Map instance methods remain uncalled across apply retry validate restore', () => {
  const r=rig();const deny=()=>{throw Error('overridden method called');};
  for(const name of ['get','set','entries','values','keys','has','forEach'])r.rt.seen[name]=deny;
  r.rt.seen[Symbol.iterator]=deny;Object.defineProperty(r.rt.seen,'size',{get:deny});
  Native.apply(r.rt,r.cmd);assert.equal(Native.apply(r.rt,r.cmd).duplicate,true);
  assert.equal(Native.validateCheckpoint(r.rt.state,r.rt.room,r.rt.seen,1000),true);
  assert.equal(Native.restoreCheckpoint(r.rt,1000),true);
});

const changes={state:r=>r.rt.state=structuredClone(r.rt.state),players:r=>r.rt.state.players={...r.rt.state.players},
  actor:r=>r.rt.state.players.owner={...r.rt.state.players.owner},items:r=>r.rt.state.items={...r.rt.state.items},
  item:r=>r.rt.state.items[r.item.id]={...r.item},monster:r=>r.rt.state.monsters.review={...r.rt.state.monsters.review},
  roomContents:r=>r.rt.room.revision++,ledgerContents:r=>Map.prototype.set.call(r.rt.seen,'foreign','{}'),
  roomId:r=>r.rt.state.roomId='other',frame:r=>r.rt.state.frameId='other',phase:r=>r.rt.state.phaseId='other',
  reentry:r=>{try{Native.apply(r.rt,r.cmd);}catch{}}};
for(const [name,change] of Object.entries(changes))test('clock identity guard '+name+' rejects at prepare and commit without new debit',()=>{
  for(const sample of [1,2]){const r=rig();let reads=0;r.rt.now=()=>{if(++reads===sample)change(r);return 1000;};
    assert.throws(()=>Native.apply(r.rt,r.cmd));assert.equal(r.item.uses,2);
    assert.equal(r.rt.state.players.owner.sanity,100);assert.equal(r.rt.state[Control.STORE_KEY],undefined);
    assert.equal(Map.prototype.has.call(r.rt.seen,key(r)),false);
  }
});

test('clock callback field mutation and throws reject before debit, preserving callback mutations',()=>{
  for(const sample of [1,2])for(const field of ['sanity','owner','nodeRole']){
    const r=rig();let n=0;r.rt.now=()=>{if(++n===sample){if(field==='sanity')r.rt.state.players.owner.sanity=77;else if(field==='owner')r.item.owner='peer';else r.rt.state.monsters.review.nodeRole='mouth';}return 1000;};
    assert.throws(()=>Native.apply(r.rt,r.cmd));assert.equal(r.item.uses,2);assert.equal(r.rt.seen.size,0);
    assert.equal(r.rt.state.players.owner.sanity,field==='sanity'?77:100);
  }
  for(const sample of [1,2]){const r=rig();let n=0;r.rt.now=()=>{if(++n===sample)throw Error('probe clock');return 1000;};
    assert.throws(()=>Native.apply(r.rt,r.cmd),/probe clock/);assert.deepEqual(stock(r),[100,2]);assert.equal(r.rt.seen.size,0);}
});

test('post-payment hook replacements reject outer response but cannot roll payment into new context',()=>{
  for(const name of ['players','actor','items','item','monster','ledgerContents','phase','reentry']){
    const r=rig();assert.throws(()=>Native.apply(r.rt,r.cmd,()=>changes[name](r)),/context changed/);
    assert.equal(r.item.uses,1);assert.equal(Map.prototype.get.call(r.rt.seen,key(r)),JSON.stringify(r.cmd));
    assert.equal(r.rt.state[Control.STORE_KEY].receipts.length,1);
  }
});

test('hook snapshot/event failure has a committed ledger and never replays downstream side effects',()=>{
  const r=rig('D213');let n=0;
  assert.throws(()=>Native.apply(r.rt,r.cmd,()=>{n++;assert.equal(r.rt.command(r.cmd).generation,r.rt.state.generation);throw Error('event failed');}),/event failed/);
  assert.equal(Native.apply(r.rt,r.cmd,()=>n++).duplicate,true);assert.equal(n,1);assert.deepEqual(stock(r),[90,2]);
});

test('forward final-time expiry and safe clock boundary preserve exact arithmetic',()=>{
  for(const source of ['D213','D227']){
    const r=rig(source);let n=0;r.rt.now=()=>++n===1?1000:1500;
    const p=Native.apply(r.rt,r.cmd);assert.equal(p.receipt.startedAt,1500);assert.equal(p.receipt.expiresAt,11500);
    assert.equal(p.receipt.readyAt,source==='D213'?21500:31500);
    const x=rig(source),max=Number.MAX_SAFE_INTEGER-(source==='D213'?20000:30000);x.set(max);
    assert.equal(Native.apply(x.rt,x.cmd).receipt.readyAt,Number.MAX_SAFE_INTEGER);
    const y=rig(source);y.set(max+1);assert.throws(()=>Native.apply(y.rt,y.cmd));assert.equal(y.rt.seen.size,0);assert.equal(y.item.uses,source==='D213'?3:2);
  }
});

test('native clock high water rejects backward retries; pure future validation/project does not seed it',()=>{
  const r=rig();Native.apply(r.rt,r.cmd);
  validate(saved(r),100000);Native.project(r.rt,structuredClone(r.rt.state),'owner',{at:100000});
  r.set(1001);assert.equal(Native.apply(r.rt,r.cmd).duplicate,true);
  r.set(1000);assert.throws(()=>Native.apply(r.rt,r.cmd),/backward/);assert.deepEqual(stock(r),[90,1]);
});

test('paid missing native/store halves and malformed partial legacy each fail closed without mutation',()=>{
  const r=rig();assert.equal(validate(saved(r)),true);Native.apply(r.rt,r.cmd);
  const mutations=[s=>s.ledger.clear(),s=>delete s.state[Control.STORE_KEY],s=>delete s.state[Control.STORE_KEY].phaseClosed,
    s=>delete s.state[Control.STORE_KEY].identities,s=>s.state[Control.STORE_KEY]=null,
    s=>s.ledger.set(key(r),JSON.stringify({...r.cmd,commandId:'other'})),s=>s.state[Control.STORE_KEY].receipts[0].signature='0'.repeat(64)];
  for(const mutate of mutations){const s=saved(r);mutate(s);const before=JSON.stringify(s.state),rows=JSON.stringify([...s.ledger]);
    assert.throws(()=>validate(s));assert.equal(JSON.stringify(s.state),before);assert.equal(JSON.stringify([...s.ledger]),rows);}
});

test('receipt-stock and phase-history crossvalidation includes two payments after phase transition',()=>{
  const r=rig();Native.apply(r.rt,r.cmd);r.set(31000);assert.equal(Control.reset(r.rt),true);
  r.rt.state.phaseId='review-next';assert.equal(Control.transitionPhase(r.rt),true);
  const next=structuredClone(r.cmd);next.commandId='second';Native.apply(r.rt,next);
  const s=saved(r);assert.equal(validate(s,31000),true);s.state[Control.STORE_KEY].receipts.reverse();assert.equal(validate(s,31000),true);
  for(const change of [s=>s.state[Control.STORE_KEY].archivedPhases=[],s=>s.state[Control.STORE_KEY].receipts.find(x=>x.usesAfter===0).usesAfter=1,
    s=>s.state.items[r.item.id].uses=2,s=>s.state.items[r.item.id].readyAt=31000,s=>s.state[Control.STORE_KEY].receipts.pop()]){
    const v=saved(r);change(v);assert.throws(()=>validate(v,31000));}
  assert.equal(Native.apply(r.rt,r.cmd).duplicate,true);assert.deepEqual(stock(r),[80,0]);
});

test('trusted restore binds both effect modes to current entity with absolute remaining interval',()=>{
  for(const room of layouts)for(const source of ['D213','D227']){
    const r=rig(source,room);Native.apply(r.rt,r.cmd);const rt=restored(r);
    assert.equal(Native.restoreCheckpoint(rt,2000),true);
    const permits=at=>source==='D213'?Control.canTarget(rt,'review','owner',{at}):Control.canMoveNode(rt,{monsterId:'review',fromNode:'hall',toNode:'mouth',at});
    assert.equal(permits(10999),false);assert.equal(permits(11000),true);
    const clone={...rt.state.monsters.review};rt.state.monsters.review=clone;assert.equal(permits(5000),true,'copied instance marker cannot inherit effect');
    assert.equal(Native.apply(rt,r.cmd).duplicate,true);assert.equal(rt.state.items[r.item.id].uses,source==='D213'?2:1);
  }
});

test('restore rejects future receipt, wrong pin, room and source resource without partial binding',()=>{
  const r=rig();Native.apply(r.rt,r.cmd);
  for(const change of [rt=>rt.state.monsters.review.nodeRole='mouth',rt=>rt.state.items[r.item.id].uses=2,
    rt=>rt.state.frameId='other',rt=>rt.state[Control.STORE_KEY].receipts[0].startedAt=2000]){
    const rt=restored(r);change(rt);const before=JSON.stringify(rt.state);assert.throws(()=>Native.restoreCheckpoint(rt,1500));assert.equal(JSON.stringify(rt.state),before);
  }
});

test('projection owner/peer/anonymous/unknown has no clock read or authoritative mutation',()=>{
  const r=rig('D213');Native.apply(r.rt,r.cmd);r.rt.now=()=>{throw Error('projection clock read');};
  r.rt.state.players.peer.monsterControl={forged:structuredClone(r.rt.state[Control.STORE_KEY])};
  r.rt.state.events.push({type:'monster-control-item-committed',raw:r.rt.state[Control.STORE_KEY]});
  const before=JSON.stringify(r.rt.state);
  for(const viewer of [null,'unknown','peer','owner']){
    const view=Native.project(r.rt,structuredClone(r.rt.state),viewer,{at:2000});assert.equal(view[Control.STORE_KEY],undefined);
    assert.equal(view.monsters.review.controlInstanceId,undefined);assert.equal(view.events.some(e=>e.type==='monster-control-item-committed'),false);
    for(const [id,p]of Object.entries(view.players))if(id!==viewer)assert.equal(p.monsterControl,undefined);
    if(viewer==='owner')assert.deepEqual(view.players.owner.monsterControl.activeEffects,[{sourceId:'D213',monsterId:'review',expiresAt:11000}]);
    if(viewer==='peer')assert.deepEqual(view.players.peer.monsterControl.activeEffects,[]);
    assert.equal(JSON.stringify(r.rt.state),before);
  }
});

test('structural hashes are not authentication: coherently relabeled trusted JSON can still validate',()=>{
  const r=rig();Native.apply(r.rt,r.cmd);const s=saved(r),fake=structuredClone(r.cmd);fake.commandId='rewritten-trusted-history';
  s.ledger.clear();s.ledger.set(fake.actor+':'+fake.commandId,JSON.stringify(fake));
  const rec=s.state[Control.STORE_KEY].receipts[0];rec.commandId='native:'+hash(fake.actor+':'+fake.commandId);rec.signature=hash(JSON.stringify(fake));
  assert.equal(validate(s),true,'expected: trusted checkpoint provenance must be enforced outside structural validator');
});

test('documented detached-clone precondition: shallow clone aliases authoritative nested objects',()=>{
  const r=rig();Native.apply(r.rt,r.cmd);const shallow={...r.rt.state};
  Native.project(r.rt,shallow,'owner',{at:2000});
  assert.equal(r.rt.state.monsters.review.controlInstanceId,undefined,'diagnostic observation, not safe-input acceptance');
  assert.equal(r.rt.state.players.owner.monsterControl.activeEffects.length,0);
});
