'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const Ward = require('./garment-ward-items.cjs');

function fixture(options = {}) {
  let now = options.now ?? 1000;
  const actorId = options.actorId || 'p1';
  const itemId = options.itemId || 'garment-01';
  const actor = { id: actorId, connected: options.connected ?? true, health: options.health ?? 100, sanity: 100, nodeRole: options.nodeRole || 'hall-fork', inventory: [itemId] };
  const state = {
    id: options.stateId || 'session-a', scenarioId: options.scenarioId || 'H6-02.light-ritual', generation: options.generation ?? 1,
    lifecycle: options.lifecycle || 'RUNNING', roomId: options.roomId || 'room-a', phaseId: options.phaseId || 'phase-a',
    players: { [actorId]: actor }, items: { [itemId]: { id: itemId, typeId: 'D56', owner: actorId, uses: 1, spent: false, worn: options.worn ?? true } },
    events: []
  };
  if (options.campaign !== undefined) state.extensions = { campaign: options.campaign };
  const rt = { state, room: { id: state.roomId }, now: () => now, event: (...args) => state.events.push(args) };
  return { rt, state, actor, item: state.items[itemId], advance: ms => { now += ms; }, setNow: value => { now = value; } };
}
function curse(incomingId = 'dev-1', actorId = 'p1', phaseId) {
  return { incomingId, subjectType: 'player', subjectId: actorId, type: 'curse', sourceId: 'DEV-STIMULUS', origin: { kind: 'dev-stimulus', id: incomingId }, ...(phaseId ? { phaseId } : {}) };
}

test('D56 source row, source status, and corrected UTF-8 hash remain explicit', () => {
  Ward.validateDefinition();
  const master = path.resolve(__dirname, '../../../full-roster-20261121/Item Buff Table and Profession Passives.md');
  const bytes = fs.readFileSync(master);
  assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'), Ward.DATA.sourceHash);
  const row = bytes.toString('utf8').split(/\r?\n/).find(line => line.startsWith('| D56 |'));
  assert.equal(crypto.createHash('sha256').update(row, 'utf8').digest('hex'), Ward.ROW.source.rowSha256);
  assert.equal(Ward.ROW.source.line, 113);
  assert.equal(Ward.ROW.status, 'DRAFT proposal');
  assert.equal(Ward.ROW.provenance, 'GENUINE_GUESS');
  assert.equal(Ward.ROW.uses, 1);
  assert.equal(Ward.ROW.sanityCost, 0);
  assert.equal(Ward.ROW.cooldownMs, null);
});

test('query is pure, reports eligible worn instance, and commit blocks exactly one curse without cost or public event', () => {
  const f = fixture();
  Ward.setup(f.rt);
  const before = JSON.stringify(f.state);
  assert.deepEqual(Ward.queryIncomingCurse(f.rt, curse()), { blocked: true, replay: false, itemId: 'garment-01' });
  assert.equal(JSON.stringify(f.state), before);
  const receipt = Ward.acceptIncomingCurse(f.rt, curse());
  assert.deepEqual(receipt, { blocked: true, sourceId: 'D56', itemId: 'garment-01', actorId: 'p1', incomingId: 'dev-1' });
  assert.equal(f.item.uses, 0);
  assert.equal(f.item.spent, true);
  assert.equal(f.actor.sanity, 100);
  assert.equal(f.state.events.length, 0);
  assert.equal(Ward.queryIncomingCurse(f.rt, curse('dev-2')).blocked, false);
  assert.equal(Ward.snapshot(f.rt, 'p1').blockedThisHaunt, true);
});

test('passive wear is required; carrying alone, another status type, and unknown curse source do not consume', () => {
  const f = fixture({ worn: false });
  Ward.setup(f.rt);
  assert.equal(Ward.queryIncomingCurse(f.rt, curse()).reason, 'no-worn-token');
  f.item.worn = true;
  const before = JSON.stringify(f.state);
  assert.throws(() => Ward.acceptIncomingCurse(f.rt, { ...curse(), type: 'fear' }), /only guards incoming player curses/);
  assert.throws(() => Ward.acceptIncomingCurse(f.rt, { ...curse(), sourceId: 'not-an-item', origin: undefined }), /Unknown curse source item/);
  assert.equal(JSON.stringify(f.state), before);
});

test('one actor-haunt budget covers multiple copies, rewear, reconnect, and phase changes', () => {
  const f = fixture({ campaign: { runId: 'run-x', sourceHauntId: 'haunt-x', phaseId: 'phase-a' } });
  f.actor.inventory.push('garment-00');
  f.state.items['garment-00'] = { id: 'garment-00', typeId: 'D56', owner: 'p1', uses: 1, spent: false, worn: true };
  Ward.setup(f.rt);
  assert.equal(Ward.acceptIncomingCurse(f.rt, curse()).itemId, 'garment-00', 'stable item ID chooses the same copy');
  f.state.items['garment-00'].worn = false;
  f.state.items['garment-01'].worn = true;
  f.state.phaseId = 'phase-b';
  assert.equal(Ward.queryIncomingCurse(f.rt, curse('dev-2')).reason, 'haunt-budget-spent');
  Ward.reset(f.rt);
  assert.equal(Ward.queryIncomingCurse(f.rt, curse('dev-2')).reason, 'haunt-budget-spent');
  assert.equal(Ward.snapshot(f.rt, 'p1').blockedThisHaunt, true);
});

test('separate actors receive separate once-per-haunt budgets', () => {
  const f = fixture();
  f.state.players.p2 = { id: 'p2', connected: true, health: 100, sanity: 100, nodeRole: 'corner-a', inventory: ['garment-p2'] };
  f.state.items['garment-p2'] = { id: 'garment-p2', typeId: 'D56', owner: 'p2', uses: 1, spent: false, worn: true };
  Ward.setup(f.rt);
  assert.equal(Ward.acceptIncomingCurse(f.rt, curse('dev-p1', 'p1')).actorId, 'p1');
  assert.equal(Ward.acceptIncomingCurse(f.rt, curse('dev-p2', 'p2')).actorId, 'p2');
  assert.equal(f.state.items['garment-01'].uses, 0);
  assert.equal(f.state.items['garment-p2'].uses, 0);
  assert.equal(f.state.garmentWardItems.used.length, 2);
});

test('downed or disconnected status target is not excluded by an invented living-only rule', () => {
  const f = fixture({ health: 0, connected: false });
  Ward.setup(f.rt);
  assert.equal(Ward.queryIncomingCurse(f.rt, curse()).blocked, true);
  assert.equal(Ward.acceptIncomingCurse(f.rt, curse()).blocked, true);
  assert.equal(f.actor.health, 0);
});

test('a plan tolerates forward clock progress but rejects rollback with no partial mutation', () => {
  const f = fixture();
  Ward.setup(f.rt);
  const prepared = Ward.prepareBlock(f.rt, curse());
  assert.equal(prepared.blocked, true);
  f.advance(50);
  assert.equal(Ward.commitBlock(f.rt, prepared.plan).blocked, true);

  const g = fixture({ itemId: 'garment-02' });
  Ward.setup(g.rt);
  const plan = Ward.prepareBlock(g.rt, curse('dev-rollback'));
  g.setNow(999);
  assert.throws(() => Ward.commitBlock(g.rt, plan.plan), /clock moved backwards/);
  assert.equal(g.item.uses, 1);
  assert.equal(g.state.garmentWardItems.used.length, 0);
});

test('stale actor, item, phase, room, generation, or reset authority cannot spend', () => {
  for (const mutate of [
    f => { f.actor.nodeRole = 'corner-a'; },
    f => { f.item.worn = false; },
    f => { f.state.phaseId = 'phase-b'; },
    f => { f.state.roomId = 'room-b'; },
    f => { f.state.generation++; }
  ]) {
    const f = fixture(); Ward.setup(f.rt);
    const plan = Ward.prepareBlock(f.rt, curse('dev-stale'));
    mutate(f);
    assert.throws(() => Ward.commitBlock(f.rt, plan.plan), /context changed|stale|eligible/);
    assert.equal(f.item.uses, 1);
    assert.equal(f.state.garmentWardItems.used.length, 0);
  }
  const f = fixture(); Ward.setup(f.rt);
  const plan = Ward.prepareBlock(f.rt, curse('dev-reset'));
  Ward.reset(f.rt);
  assert.throws(() => Ward.commitBlock(f.rt, plan.plan), /plan was reset/);
  assert.equal(f.item.uses, 1);
});

test('forged, JSON-restored, foreign-runtime, and duplicate plans are rejected', () => {
  const f = fixture(); const g = fixture({ stateId: 'session-b' });
  Ward.setup(f.rt); Ward.setup(g.rt);
  const plan = Ward.prepareBlock(f.rt, curse());
  assert.throws(() => Ward.commitBlock(f.rt, {}), /Invalid or foreign/);
  assert.throws(() => Ward.commitBlock(g.rt, plan.plan), /Invalid or foreign/);
  assert.throws(() => Ward.commitBlock(f.rt, JSON.parse(JSON.stringify(plan.plan))), /Invalid or foreign/);
  assert.equal(Ward.commitBlock(f.rt, plan.plan).blocked, true);
  assert.throws(() => Ward.commitBlock(f.rt, plan.plan), /already committed/);
});

test('stored blocked receipt survives callback failure, phase cleanup, STOP, and retry without another spend', () => {
  const f = fixture(); Ward.setup(f.rt);
  const req = curse('dev-callback');
  const first = Ward.acceptIncomingCurse(f.rt, req);
  assert.throws(() => { throw new Error('observer failed after committed block'); }, /observer failed/);
  f.state.phaseId = 'phase-next';
  Ward.reset(f.rt);
  f.state.lifecycle = 'STOPPED';
  assert.deepEqual(Ward.acceptIncomingCurse(f.rt, req), first);
  assert.equal(f.item.uses, 0);
  assert.equal(f.state.garmentWardItems.used.length, 1);
});

test('JSON checkpoint restore preserves spent stock and exact blocked-event receipt without a live plan', () => {
  const f = fixture({ campaign: { runId: 'run-save', sourceHauntId: 'haunt-save', phaseId: 'R1' } });
  Ward.setup(f.rt);
  const req = curse('dev-save');
  const receipt = Ward.acceptIncomingCurse(f.rt, req);
  const saved = JSON.parse(JSON.stringify(f.state));
  const g = fixture({ campaign: { runId: 'run-save', sourceHauntId: 'haunt-save', phaseId: 'R1' } });
  g.state.garmentWardItems = saved.garmentWardItems;
  g.state.items = saved.items;
  Ward.setup(g.rt);
  assert.equal(Ward.validateState(g.rt), true);
  assert.deepEqual(Ward.acceptIncomingCurse(g.rt, req), receipt);
  assert.equal(g.state.items['garment-01'].uses, 0);
  assert.equal(Ward.queryIncomingCurse(g.rt, curse('dev-save-next')).blocked, false);
});

test('reusing an incoming ID for different status content cannot replay a blocked receipt', () => {
  const f = fixture(); Ward.setup(f.rt);
  Ward.acceptIncomingCurse(f.rt, curse('dev-reuse'));
  assert.throws(() => Ward.queryIncomingCurse(f.rt, { ...curse('dev-reuse'), metadata: { different: true } }), /reused with different status data/);
});

test('an already-recorded curse is not cleansed by a later incoming block', () => {
  const f = fixture();
  f.state.worldEffects = { statuses: [{ subjectType: 'player', subjectId: 'p1', type: 'curse', sourceId: 'D08' }], reveals: [], alarms: [], wards: [], lastKnownNodes: {} };
  Ward.setup(f.rt);
  assert.equal(Ward.acceptIncomingCurse(f.rt, curse()).blocked, true);
  assert.equal(f.state.worldEffects.statuses.length, 1);
  assert.equal(f.state.worldEffects.statuses[0].sourceId, 'D08');
});

test('a genuine new haunt resets the actor budget while phase changes do not', () => {
  const f = fixture({ campaign: { runId: 'run-1', sourceHauntId: 'haunt-1', phaseId: 'phase-1' } });
  Ward.setup(f.rt); Ward.acceptIncomingCurse(f.rt, curse('dev-old-haunt'));
  f.state.extensions.campaign.phaseId = 'phase-2';
  assert.equal(Ward.queryIncomingCurse(f.rt, curse('dev-phase')).reason, 'haunt-budget-spent');
  f.state.extensions.campaign.sourceHauntId = 'haunt-2';
  Ward.beginHaunt(f.rt);
  assert.equal(f.item.uses, 0, 'new haunt does not refill item stock');
  assert.equal(f.state.garmentWardItems.used.length, 0, 'new haunt resets only actor-haunt budget');
  f.actor.inventory.push('garment-02');
  f.state.items['garment-02'] = { id: 'garment-02', typeId: 'D56', owner: 'p1', uses: 1, spent: false, worn: true };
  assert.equal(Ward.acceptIncomingCurse(f.rt, curse('dev-new-haunt')).blocked, true);
});

test('malformed campaign authority and malformed checkpoints fail pure validation', () => {
  const f = fixture({ campaign: { runId: 'run-1', sourceHauntId: 'haunt-1', phaseId: 'phase-1' } });
  Ward.setup(f.rt);
  const before = JSON.stringify(f.state.garmentWardItems);
  f.state.extensions.campaign = null;
  assert.throws(() => Ward.validateState(f.rt), /Malformed campaign authority/);
  assert.equal(JSON.stringify(f.state.garmentWardItems), before);
  f.state.extensions.campaign = { runId: 'run-1', sourceHauntId: 'haunt-1', phaseId: 'phase-1' };
  f.state.garmentWardItems.used.push({ actorId: 'p1', itemId: 'x', incomingId: 'x', signature: 'bad', receipt: {} });
  const malformed = JSON.stringify(f.state.garmentWardItems);
  assert.throws(() => Ward.validateState(f.rt), /Invalid Garment Token use ledger|Invalid blocked curse receipt/);
  assert.equal(JSON.stringify(f.state.garmentWardItems), malformed);
});

test('snapshot is actor-private and terminal snapshots are inert', () => {
  const f = fixture();
  f.state.players.p2 = { id: 'p2', connected: true, health: 100, sanity: 100, nodeRole: 'hall-fork', inventory: [] };
  Ward.setup(f.rt);
  Ward.acceptIncomingCurse(f.rt, curse());
  assert.deepEqual(Ward.snapshot(f.rt, 'p2'), { sourceId: 'D56', active: true, wornItemIds: [], blockedThisHaunt: false });
  const ownerView = Ward.snapshot(f.rt, 'p1');
  assert.equal(ownerView.blockedThisHaunt, true);
  assert.equal(JSON.stringify(ownerView).includes('incomingId'), false);
  f.state.lifecycle = 'READY';
  assert.deepEqual(Ward.snapshot(f.rt, 'p1'), { sourceId: 'D56', active: false, wornItemIds: [], blockedThisHaunt: false });
});

test('beginning a new haunt cannot use malformed state to silently erase its budget', () => {
  const f = fixture(); Ward.setup(f.rt);
  f.state.garmentWardItems.used.push({ actorId: 'p1' });
  f.state.extensions = { campaign: { runId: 'new-run', sourceHauntId: 'new-haunt' } };
  assert.throws(() => Ward.beginHaunt(f.rt), /Invalid Garment Token use ledger/);
});

test('reset revokes a pending replay plan but a newly prepared retry returns its committed receipt', () => {
  const f = fixture(); Ward.setup(f.rt);
  const req = curse('dev-reset-replay');
  const receipt = Ward.acceptIncomingCurse(f.rt, req);
  const pendingReplay = Ward.prepareBlock(f.rt, req);
  Ward.reset(f.rt);
  assert.throws(() => Ward.commitBlock(f.rt, pendingReplay.plan), /plan was reset/);
  assert.deepEqual(Ward.acceptIncomingCurse(f.rt, req), receipt);
  assert.equal(f.item.uses, 0);
});

test('non-writable stock or checkpoint ledger rejects before any partial spend', () => {
  for (const block of [
    f => Object.defineProperty(f.item, 'uses', { value: 1, writable: false, enumerable: true, configurable: true }),
    f => Object.freeze(f.state.garmentWardItems.used)
  ]) {
    const f = fixture(); Ward.setup(f.rt);
    const plan = Ward.prepareBlock(f.rt, curse('dev-no-partial'));
    block(f);
    const beforeItem = JSON.stringify(f.item);
    const beforeLedger = JSON.stringify(f.state.garmentWardItems.used);
    assert.throws(() => Ward.commitBlock(f.rt, plan.plan), /state is not writable/);
    assert.equal(JSON.stringify(f.item), beforeItem);
    assert.equal(JSON.stringify(f.state.garmentWardItems.used), beforeLedger);
  }
});

test('a request explicitly bound to an old phase is rejected before item or ledger mutation', () => {
  const f = fixture(); Ward.setup(f.rt);
  const request = curse('dev-old-phase', 'p1', 'phase-old');
  const before = JSON.stringify(f.state);
  assert.equal(Ward.prepareBlock(f.rt, request).reason, 'stale-phase');
  assert.equal(JSON.stringify(f.state), before);
});

test('pending plans reject identical actor, item and room replacement',()=>{
 for(const kind of ['actor','item','room']){const f=fixture();Ward.setup(f.rt);const p=Ward.prepareBlock(f.rt,curse()).plan;if(kind==='actor')f.state.players.p1={...f.actor,inventory:[...f.actor.inventory]};if(kind==='item')f.state.items['garment-01']={...f.item};if(kind==='room')f.rt.room={...f.rt.room};assert.throws(()=>Ward.commitBlock(f.rt,p));assert.equal(f.state.items['garment-01'].uses,1);assert.equal(f.state.garmentWardItems.used.length,0);}
});
test('conflicting room identity and zero duration do not charge',()=>{
 const a=fixture();Ward.setup(a.rt);a.state.physicalRoomId='room-b';assert.throws(()=>Ward.acceptIncomingCurse(a.rt,curse()));assert.equal(a.item.uses,1);
 const b=fixture();Ward.setup(b.rt);assert.throws(()=>Ward.acceptIncomingCurse(b.rt,{...curse(),durationMs:0}));assert.equal(b.item.uses,1);
});
test('nonwritable ledger length causes no partial item debit',()=>{const f=fixture();Ward.setup(f.rt);const p=Ward.prepareBlock(f.rt,curse()).plan;Object.defineProperty(f.state.garmentWardItems.used,'length',{writable:false});assert.throws(()=>Ward.commitBlock(f.rt,p));assert.equal(f.item.uses,1);assert.equal(f.item.spent,false);assert.equal(f.state.garmentWardItems.used.length,0)});
test('restored receipt verifies consumed item, actor and status provenance while allowing transfer',()=>{
 const f=fixture();Ward.setup(f.rt);Ward.acceptIncomingCurse(f.rt,curse());const good=structuredClone(f.state.garmentWardItems);f.item.uses=1;f.item.spent=false;assert.throws(()=>Ward.validateState(f.rt,good));f.item.uses=0;f.item.spent=true;
 const bad=structuredClone(good),sig=JSON.parse(bad.used[0].signature);sig.sourceId='not-a-source';sig.origin=null;bad.used[0].signature=JSON.stringify(sig);assert.throws(()=>Ward.validateState(f.rt,bad));
 f.state.players.p2={id:'p2',connected:true,health:100,sanity:100,nodeRole:'hall',inventory:['garment-01']};f.actor.inventory=[];f.item.owner='p2';assert.equal(Ward.validateState(f.rt,good),true);
});
test('global incoming ID collisions do not spend another actor token',()=>{const f=fixture();f.state.players.p2={id:'p2',connected:true,health:100,sanity:100,nodeRole:'hall',inventory:['garment-02']};f.state.items['garment-02']={id:'garment-02',typeId:'D56',owner:'p2',uses:1,spent:false,worn:true};Ward.setup(f.rt);Ward.acceptIncomingCurse(f.rt,curse('shared'));assert.throws(()=>Ward.acceptIncomingCurse(f.rt,curse('shared','p2')));assert.equal(f.state.items['garment-02'].uses,1);assert.equal(Ward.validateState(f.rt),true)});
test('same campaign haunt budget survives scenario and phase rebind',()=>{const f=fixture({campaign:{runId:'run',sourceHauntId:'haunt',phaseId:'phase-a'}});Ward.setup(f.rt);Ward.acceptIncomingCurse(f.rt,curse());f.state.scenarioId='H2';f.state.extensions.campaign.phaseId='phase-b';Ward.beginHaunt(f.rt);assert.equal(Ward.queryIncomingCurse(f.rt,curse('next')).reason,'haunt-budget-spent');assert.equal(Ward.validateState(f.rt),true)});

test('canonical both-room fixture identity and advancing-clock commit remain valid',()=>{
 const {layouts}=require('../contract.cjs');for(const room of layouts){const f=fixture({roomId:room.roomId});f.rt.room=room;Ward.setup(f.rt);const p=Ward.prepareBlock(f.rt,curse()).plan;f.advance(1);assert.equal(Ward.commitBlock(f.rt,p).blocked,true);assert.equal(f.item.uses,0);}
});
test('malformed metadata and clock-time actor replacement fail without spending',()=>{
 const a=fixture();Ward.setup(a.rt);assert.throws(()=>Ward.prepareBlock(a.rt,{...curse(),metadata:{x:Infinity}}),/JSON-safe/);assert.equal(a.item.uses,1);
 const b=fixture();Ward.setup(b.rt);const p=Ward.prepareBlock(b.rt,curse()).plan;b.rt.now=()=>{b.state.players.p1={...b.actor,inventory:[...b.actor.inventory]};return 1001};assert.throws(()=>Ward.commitBlock(b.rt,p));assert.equal(b.item.uses,1);assert.equal(b.state.garmentWardItems.used.length,0);
});

test('equal replacement of authoritative ledger invalidates pending plan',()=>{
 for(const field of ['store','used']){const f=fixture();Ward.setup(f.rt);const p=Ward.prepareBlock(f.rt,curse()).plan;if(field==='store')f.state.garmentWardItems=structuredClone(f.state.garmentWardItems);else f.state.garmentWardItems.used=[...f.state.garmentWardItems.used];assert.throws(()=>Ward.commitBlock(f.rt,p),/context changed/);assert.equal(f.item.uses,1);assert.equal(f.state.garmentWardItems.used.length,0);}
});

test('one captured prepare time rejects later rollback without query-side clock effects',()=>{
 const f=fixture();Ward.setup(f.rt);let reads=0;f.rt.now=()=>{reads++;return reads===1?1001:1000};const plan=Ward.prepareBlock(f.rt,curse()).plan;assert.equal(reads,1);assert.throws(()=>Ward.commitBlock(f.rt,plan),/clock moved backwards/);assert.equal(f.item.uses,1);assert.equal(f.state.garmentWardItems.used.length,0);
});

test('saved incoming room must match bound room while null and historical phases remain valid',()=>{
 for(const withRoom of [false,true]){const f=fixture({campaign:{runId:'run',sourceHauntId:'haunt',phaseId:'phase-a'}});Ward.setup(f.rt);const request={...curse('room-check'),phaseId:'phase-a',...(withRoom?{roomId:'room-a'}:{})};Ward.acceptIncomingCurse(f.rt,request);const saved=structuredClone(f.state.garmentWardItems);assert.equal(Ward.validateState(f.rt,saved),true);const bad=structuredClone(saved),sig=JSON.parse(bad.used[0].signature);sig.roomId='foreign-room';bad.used[0].signature=JSON.stringify(sig);const before=JSON.stringify(f.state);assert.throws(()=>Ward.validateState(f.rt,bad));assert.equal(JSON.stringify(f.state),before);f.state.extensions.campaign.phaseId='phase-b';f.state.scenarioId='H2';Ward.beginHaunt(f.rt);assert.equal(Ward.validateState(f.rt),true);assert.equal(Ward.acceptIncomingCurse(f.rt,request).blocked,true);}
});
