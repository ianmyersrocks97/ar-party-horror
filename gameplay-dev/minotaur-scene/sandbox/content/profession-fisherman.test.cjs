'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const crypto = require('node:crypto');
const Fisherman = require('./profession-fisherman.cjs');

const SOURCE = '../../../full-roster-20261121/Item Buff Table and Profession Passives.md';
const EXPECTED = [
  ['| T1 | Patience | Stand still and quiet for 10s: restore 10 Sanity. (Once per round.) |', 'b9f406a12a05ec7ca8bc83316408095c8bf3576eca0ec88bf9b6cd6485b66315'],
  ['| T2 | Patience | Stand still and quiet for 10s: restore 20 Sanity. (Once per round.) |', '76cea7960c8d58c33254fcfcf1442000c6320db60858d45d28a43da444bed904'],
  ['| T3 | Patience | Stand still and quiet for 10s: restore 30 Sanity, and the monster cannot hear your heartbeat while you wait. (Once per round.) |', '2de86222f877fe88fa2f76d9748bda74278881dd558c0bacb19aecb2b068e9bf']
];

function fixture({tier=1,roundKey='run:R1',roundMode='PROGRESSIVE',nowMs=1000}={}) {
  const state = {
    id: 'session-fixed', scenarioId: 'haunt-test', lifecycle: 'RUNNING', roomId: 'shared-room',
    roundMode, extensions: { campaign: { mode: roundMode, roundKey } },
    players: {
      fisher: { id: 'fisher', classId: 'profession-38', professionTier: tier, connected: true, health: 100, sanity: 40, nodeRole: 'hall' },
      other: { id: 'other', classId: 'profession-2', professionTier: 1, connected: true, health: 100, sanity: 30, nodeRole: 'corner-a' }
    }
  };
  return { state, nowMs, emit(e) { (this.events ||= []).push(e); } };
}

function begin(ctx) { return Fisherman.begin(ctx, 'fisher'); }

test('source rows, locators, and draft tiers match the sealed master', () => {
  const lines = fs.readFileSync(require('node:path').resolve(__dirname, SOURCE), 'utf8').split(/\r?\n/);
  for (let i=0;i<3;i++) {
    const row = Fisherman.definition.source.tiers[i];
    assert.equal(row.rowText, EXPECTED[i][0]);
    assert.equal(row.rowSha256, EXPECTED[i][1]);
    assert.equal(lines[row.line-1].trim(), EXPECTED[i][0]);
    assert.equal(crypto.createHash('sha256').update(row.rowText).digest('hex'), row.rowSha256);
  }
  assert.equal(Fisherman.definition.status, 'DRAFT');
  assert.deepEqual(Fisherman.definition.candidateTiers, [1,2]);
  assert.deepEqual(Fisherman.definition.availableTiers, []);
  assert.equal(Fisherman.definition.tiers[2].status, 'PENDING_DEPENDENCY');
});

test('T1 and T2 complete only at ten seconds and grant their exact capped Sanity', () => {
  for (const [tier, amount] of [[1,10],[2,20]]) {
    const ctx=fixture({tier}); begin(ctx);
    assert.equal(ctx.state.players.fisher.sanity,40);
    assert.deepEqual(Fisherman.tick(ctx, ctx.nowMs+9_999), []);
    assert.equal(ctx.state.players.fisher.sanity,40);
    const events=Fisherman.tick(ctx, ctx.nowMs+10_000);
    assert.equal(ctx.state.players.fisher.sanity,40+amount);
    assert.equal(events[0].amount,amount);
    assert.equal(Fisherman.snapshot({...ctx,nowMs:ctx.nowMs+10_000},'fisher').completedThisRound,true);
    assert.throws(()=>Fisherman.begin({...ctx,nowMs:ctx.nowMs+10_000},'fisher'),/already used/);
  }
  const capped=fixture({tier:2});capped.state.players.fisher.sanity=95;begin(capped);Fisherman.tick(capped,11_000);
  assert.equal(capped.state.players.fisher.sanity,100);
});

test('profile, actor, lifecycle and missing or null campaign authority fail before rest mutation', () => {
  for (const alter of [
    s=>{s.players.fisher.classId='profession-2';},
    s=>{s.players.fisher.professionTier=3;},
    s=>{s.players.fisher.connected=false;},
    s=>{s.players.fisher.health=0;},
    s=>{s.lifecycle='STOPPED';},
    s=>{s.extensions.campaign.roundKey=null;s.roundKey='old:DEV_FINALE';s.roundMode='DEV_FINALE';},
    s=>{s.extensions.campaign.roundKey=undefined;s.roundKey='old:DEV_FINALE';s.roundMode='DEV_FINALE';}
  ]) {
    const ctx=fixture();alter(ctx.state);
    assert.throws(()=>begin(ctx));
    assert.equal(ctx.state.professionFisherman,undefined);
  }
  const dev={state:{id:'dev',lifecycle:'RUNNING',roundMode:'DEV_FINALE',roundKey:'dev:DEV_FINALE',players:{fisher:{id:'fisher',classId:'profession-38',professionTier:1,connected:true,health:10,sanity:1,nodeRole:'hall'}}},nowMs:10};
  assert.equal(Fisherman.resolveRoundKey(dev.state),'dev:DEV_FINALE');
  const noAuthority=fixture();delete noAuthority.state.extensions;delete noAuthority.state.roundMode;
  assert.throws(()=>Fisherman.resolveRoundKey(noAuthority.state),/DEV_FINALE/);
});

test('quiet interruptions including movement and scream cancel without consuming the round', () => {
  for(const reason of ['movement','scream','attack','damage','action','death','disconnect','stop','reset']) {
    const ctx=fixture();begin(ctx);
    assert.equal(Fisherman.interrupt(ctx,'fisher',reason,ctx.nowMs+100).length,1,reason);
    assert.deepEqual(Fisherman.tick(ctx,ctx.nowMs+10_000),[]);
    assert.equal(ctx.state.players.fisher.sanity,40);
    assert.equal(Fisherman.snapshot({...ctx,nowMs:ctx.nowMs+10_000},'fisher').completedThisRound,false);
    begin({...ctx,nowMs:ctx.nowMs+10_001});
  }
});

test('movement, round change, death and reconnect invalidate an active rest; reconnect does not erase completed round use', () => {
  const moved=fixture();begin(moved);moved.state.players.fisher.nodeRole='corner-b';
  assert.equal(Fisherman.tick(moved,11_000)[0].type,'profession-fisherman-rest-interrupted');
  assert.equal(moved.state.players.fisher.sanity,40);

  const changed=fixture();begin(changed);changed.state.extensions.campaign.roundKey='run:R2';
  assert.equal(Fisherman.tick(changed,11_000)[0].type,'profession-fisherman-rest-interrupted');
  assert.equal(changed.state.players.fisher.sanity,40);

  const dead=fixture();begin(dead);dead.state.players.fisher.health=0;
  assert.equal(Fisherman.tick(dead,11_000)[0].type,'profession-fisherman-rest-interrupted');

  const sameRound=fixture();begin(sameRound);Fisherman.tick(sameRound,11_000);
  sameRound.state.players.fisher.connected=false;
  assert.throws(()=>begin({...sameRound,nowMs:12_000},'fisher'),/connected and living/);
  sameRound.state.players.fisher.connected=true;
  assert.throws(()=>begin({...sameRound,nowMs:12_000},'fisher'),/already used/);
  sameRound.state.extensions.campaign.roundKey='run:R2';
  assert.equal(begin({...sameRound,nowMs:12_000}).event.type,'profession-fisherman-rest-started');
});

test('completed budget is actor-and-round scoped and survives phase reset/checkpoint round trip', () => {
  const ctx=fixture();begin(ctx);Fisherman.tick(ctx,11_000);
  const stored=JSON.parse(JSON.stringify(ctx.state.professionFisherman));
  const restored=fixture();restored.state.professionFisherman=stored;
  assert.equal(Fisherman.validateState(restored.state),true);
  assert.throws(()=>begin({...restored,nowMs:12_000},'fisher'),/already used/);
  restored.state.extensions.campaign.phase='R2';
  assert.throws(()=>begin({...restored,nowMs:12_000},'fisher'),/already used/);
  restored.state.extensions.campaign.roundKey='run:R2';
  begin({...restored,nowMs:12_000});
  Fisherman.interrupt({...restored,nowMs:12_001},'fisher','reset',12_001);
  restored.state.players.fisher.id='fisher';
  restored.state.players.other.classId='profession-38';restored.state.players.other.professionTier=1;
  begin({...restored,nowMs:12_000},'other');
  assert.equal(restored.state.professionFisherman.completed.length,1);
});

test('clock rollback cancels, unsafe expiry is rejected, and terminal tick clears active state', () => {
  const rollback=fixture({nowMs:50_000});begin(rollback);
  assert.equal(Fisherman.tick(rollback,49_999)[0].type,'profession-fisherman-rest-interrupted');
  assert.equal(rollback.state.players.fisher.sanity,40);
  const overflow=fixture({nowMs:Number.MAX_SAFE_INTEGER-5});
  assert.throws(()=>begin(overflow),/safe clock range/);
  assert.equal(overflow.state.professionFisherman,undefined);
  const stopped=fixture();begin(stopped);stopped.state.lifecycle='STOPPED';
  assert.equal(Fisherman.snapshot(stopped,'fisher').active,false);
  assert.equal(Fisherman.tick(stopped,11_000)[0].type,'profession-fisherman-rest-interrupted');
  assert.deepEqual(stopped.state.professionFisherman.rests,{});
  assert.equal(stopped.state.players.fisher.sanity,40);
  const reset=fixture();begin(reset);Fisherman.tick(reset,11_000);Fisherman.reset(reset.state);
  assert.deepEqual(reset.state.professionFisherman,{version:1,rests:{},completed:[]});
  assert.equal(Fisherman.snapshot({...reset,nowMs:12_000},'fisher').completedThisRound,false);
});

test('state validation rejects malformed checkpoints and snapshots do not mutate state', () => {
  const ctx=fixture();
  const before=JSON.stringify(ctx.state);
  assert.equal(Fisherman.snapshot(ctx,'fisher').available,true);
  assert.equal(JSON.stringify(ctx.state),before);
  const bad=fixture();bad.state.professionFisherman={version:1,rests:{fisher:{actorId:'fisher',tier:1,roundKey:'r',startedAt:10,completeAt:10,nodeRole:'hall'}},completed:[]};
  assert.throws(()=>Fisherman.validateState(bad.state),/Invalid Fisherman rest/);
  const dup=fixture();dup.state.professionFisherman={version:1,rests:{},completed:[{actorId:'fisher',roundKey:'r'},{actorId:'fisher',roundKey:'r'}]};
  assert.throws(()=>Fisherman.validateState(dup.state),/Duplicate/);
});

test('checkpoint rejects negative/future starts and needs trusted savedAt for active rest',()=>{
 const x=fixture();begin(x);const saved=JSON.parse(JSON.stringify(x.state));
 assert.throws(()=>Fisherman.validateState(saved),/Saved-at/);assert.throws(()=>Fisherman.validateState(saved,999),/after checkpoint/);assert.equal(Fisherman.validateState(saved,1000),true);
 saved.professionFisherman.rests.fisher.startedAt=-9999;saved.professionFisherman.rests.fisher.completeAt=1;assert.throws(()=>Fisherman.validateState(saved,1000),/Invalid Fisherman rest/);
 assert.equal(Fisherman.validateState(x.state,9000),true);assert.deepEqual(Fisherman.tick(x,5000),[],'pure validation does not advance clock');
});
test('observed rollback after a later tick cancels rest and cannot award credit later',()=>{
 const x=fixture();begin(x);assert.deepEqual(Fisherman.tick(x,9000),[]);assert.equal(Fisherman.tick(x,5000)[0].type,'profession-fisherman-rest-interrupted');assert.deepEqual(Fisherman.tick(x,11000),[]);assert.equal(x.state.players.fisher.sanity,40);assert.equal(x.state.professionFisherman.completed.length,0);
});
test('missing connected flag cannot begin, complete or display active status',()=>{
 const x=fixture();delete x.state.players.fisher.connected;assert.throws(()=>begin(x),/connected/);assert.equal(Fisherman.snapshot(x,'fisher').available,false);
 const y=fixture();begin(y);delete y.state.players.fisher.connected;assert.equal(Fisherman.snapshot(y,'fisher').active,false);assert.equal(Fisherman.snapshot(y,'fisher').remainingMs,null);assert.equal(Fisherman.tick(y,11000)[0].type,'profession-fisherman-rest-interrupted');assert.equal(y.state.players.fisher.sanity,40);
});
test('trusted checkpoint setup binds restored active rest and never extends absolute deadline',()=>{
 const x=fixture();begin(x);Fisherman.tick(x,5000);const saved=JSON.parse(JSON.stringify(x.state));assert.equal(Fisherman.validateState(saved,5000),true);const y={state:saved,nowMs:5000};assert.throws(()=>Fisherman.setup(saved),/Saved-at/);Fisherman.setup(saved,5000);assert.throws(()=>Fisherman.setup(saved,4999),/backwards/);assert.equal(Fisherman.snapshot(y,'fisher').remainingMs,6000);assert.deepEqual(Fisherman.tick(y,10999),[]);assert.equal(Fisherman.tick(y,11000)[0].amount,10);assert.deepEqual(Fisherman.tick(y,11001),[]);assert.equal(saved.players.fisher.sanity,50);
});
test('actor and session context replacement cancel without using round budget',()=>{
 for(const mutate of [x=>{x.state.players.fisher={...x.state.players.fisher};},x=>{x.state.id='other';},x=>{x.state.scenarioId='other';},x=>{x.state.roomId='other';},x=>{x.state.generation=2;}]){const x=fixture();begin(x);mutate(x);assert.equal(Fisherman.tick(x,11000)[0].type,'profession-fisherman-rest-interrupted');assert.equal(x.state.players.fisher.sanity,40);assert.equal(x.state.professionFisherman.completed.length,0);}
});

test('callbacks cannot complete stale rests after interruption, stop, reset, replacement, or state swap',()=>{
 for (const mode of ['interrupt','stop','reset','restart','state']) {
  const x=fixture(); x.state.players.other.classId='profession-38'; begin(x); Fisherman.begin(x,'other');
  const old=x.state; let called=false;
  x.emit=e=>{if(called || e.actorId!=='fisher' || e.type!=='profession-fisherman-rest-completed') return; called=true;
   if(mode==='interrupt'||mode==='restart') Fisherman.interrupt({...x,nowMs:11000},'other','reset');
   if(mode==='stop') old.lifecycle='STOPPED';
   if(mode==='reset') Fisherman.reset(old);
   if(mode==='restart') Fisherman.begin({...x,nowMs:11000},'other');
   if(mode==='state') x.state=structuredClone(old);
  };
  Fisherman.tick(x,11000); assert.equal(called,true,mode); assert.equal(old.players.other.sanity,30,mode);
  if(mode==='restart') { assert.equal(old.professionFisherman.rests.other.completeAt,21000); assert.deepEqual(Fisherman.tick(x,20999),[]); Fisherman.tick(x,21000); assert.equal(old.players.other.sanity,40); }
  if(mode==='state') assert.equal(x.state.players.other.sanity,30);
 }
});

test('interruption callback and reentrant later tick cannot apply stale iterations',()=>{
 const x=fixture();x.state.players.other.classId='profession-38';begin(x);Fisherman.begin(x,'other');x.state.players.fisher.connected=false;let called=false;
 x.emit=e=>{if(!called && e.actorId==='fisher'){called=true;Fisherman.interrupt({...x,nowMs:11000},'other','reset');Fisherman.begin({...x,nowMs:11000},'other');}};
 Fisherman.tick(x,11000);assert.equal(x.state.players.other.sanity,30);assert.equal(x.state.professionFisherman.rests.other.completeAt,21000);
 const y=fixture();y.state.players.other.classId='profession-38';begin(y);Fisherman.begin(y,'other');let nested=false;
 y.emit=e=>{if(!nested && e.actorId==='fisher' && e.type==='profession-fisherman-rest-completed'){nested=true;Fisherman.tick(y,12000);}};
 Fisherman.tick(y,11000);assert.equal(y.state.players.fisher.sanity,50);assert.equal(y.state.players.other.sanity,40);assert.equal(y.state.professionFisherman.completed.length,2);assert.deepEqual(Fisherman.tick(y,12001),[]);
});

test('simultaneous rests normally complete once each',()=>{
 const x=fixture();x.state.players.other.classId='profession-38';begin(x);Fisherman.begin(x,'other');assert.equal(Fisherman.tick(x,11000).length,2);assert.equal(x.state.players.fisher.sanity,50);assert.equal(x.state.players.other.sanity,40);assert.deepEqual(Fisherman.tick(x,11001),[]);
});
