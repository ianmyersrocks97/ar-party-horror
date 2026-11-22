'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Truth = require('../../../gameplay-dev/minotaur-scene/sandbox/content/truth-reveal-items.cjs');

function fixture({ lifecycle = 'RUNNING', sanity = 70, scenarioId = 'H1-01.burn-the-darkness' } = {}) {
  let clock = 1000;
  const state = {
    id: 'session-1', lifecycle, generation: 4, phaseId: 'phase-a', scenarioId, roomId: 'room-1',
    anchorIds: ['spine', 'mouth', 'tribute-door'],
    players: {
      alice: { id: 'alice', connected: true, health: 100, sanity, nodeRole: 'spine', inventory: ['i48', 'i52', 'i44', 'i54', 'i158', 'i167', 'i178', 'i185', 'i195'], classId: 'profession-2', professionTier: 1 },
      bob: { id: 'bob', connected: true, health: 100, sanity: 70, nodeRole: 'mouth', inventory: [], classId: 'profession-3', professionTier: 1 }
    },
    items: {
      i48: { id: 'i48', typeId: 'D48', owner: 'alice', uses: 1, spent: false },
      i52: { id: 'i52', typeId: 'D52', owner: 'alice', uses: 2, spent: false },
      i44: { id: 'i44', typeId: 'D44', owner: 'alice', uses: 2, spent: false },
      i54: { id: 'i54', typeId: 'D54', owner: 'alice', uses: 1, spent: false },
      i158: { id: 'i158', typeId: 'D158', owner: 'alice', uses: 1, spent: false },
      i167: { id: 'i167', typeId: 'D167', owner: 'alice', uses: 2, spent: false },
      i178: { id: 'i178', typeId: 'D178', owner: 'alice', uses: 2, spent: false },
      i185: { id: 'i185', typeId: 'D185', owner: 'alice', uses: 2, spent: false },
      i195: { id: 'i195', typeId: 'D195', owner: 'alice', uses: 2, spent: false }
    },
    monsters: { m1: { id: 'm1', nextNode: 'mouth', nodeRole: 'spine', health: 40 } },
    objective: { burned: [], required: 5, roles: { 'burn-1': 'tribute-door', 'burn-2': 'spine' } },
    events: []
  };
  const rt = {
    state,
    room: { id: 'room-1' },
    now: () => clock,
    event: (type, actor, data) => state.events.push({ type, actor, data })
  };
  return { rt, state, advance: ms => { clock += ms; }, setTime: value => { clock = value; } };
}

function providers(overrides = {}) {
  return {
    evidence: ({ targetId }) => ({ evidenceId: targetId, kind: 'false-director-message', truth: true, spokenTruth: 'The provider-certified true statement.', text: 'The supplied authority marked this Director message false.' }),
    monsterHistory: ({ roomId }) => ({ roomId, tableId: 'table-3', actorAtTable: true, visitedRooms: ['room-west', 'room-1'], deadClue: { id: 'clue-7', text: 'The marked exit was used before dawn.' } }),
    truthTest: ({ targetType, targetId }) => ({ targetType, targetId, isFake: true, visible: true }),
    trueView: ({ targetId }) => ({ viewId: targetId, isFake: true, trueView: { projectionId: 'real-wall-4' } }),
    trueReflection: ({ targetId }) => ({ anchorId: targetId, isMirrorAnchor: true, trueReflection: { projectionId: 'reflection-2' } }),
    ...overrides
  };
}
function bind(rt, overrides) { Truth.bindAuthority(rt, providers(overrides)); }
function noCharge(state, itemId, actorId = 'alice', before = {}) {
  assert.equal(state.players[actorId].sanity, before.sanity ?? 70);
  assert.equal(state.items[itemId].uses, before.uses ?? 1);
  assert.equal(state.items[itemId].readyAt, before.readyAt);
}


const results=[];function probe(name,fn){try{results.push({name,...fn()});}catch(e){results.push({name,harnessFailure:e.stack});process.exitCode=1;}}
probe('literal source row hashes and numeric parameters',()=>{const fs=require('node:fs'),crypto=require('node:crypto'),source=fs.readFileSync('gameplay-dev/full-roster-20261121/Item Buff Table and Profession Passives.md','utf8'),lines=source.split(/\r?\n/);for(const row of Truth.DATA.items){const literal=lines[row.source.line-1];assert.equal(crypto.createHash('sha256').update(literal).digest('hex').toUpperCase(),row.source.rowSha256);const cells=literal.split('|').map(x=>x.trim());assert.equal(Number(cells[5]),row.uses);assert.equal(Number(cells[7]),row.sanityCost);}return {passed:true,rows:9};});
probe('ordinary provider clock advancement and private results',()=>{const f=fixture();let calls=0;bind(f.rt,{truthTest:req=>{calls++;f.advance(1);return{targetType:req.targetType,targetId:req.targetId,isFake:false,visible:true};}});Truth.use(f.rt,'alice','i167','monster:m1');assert.equal(calls,2);assert.equal(f.state.players.alice.sanity,60);assert.equal(f.state.items.i167.uses,1);assert.equal(Truth.snapshot(f.rt,'alice').lastResult.value.isFake,false);assert.equal(Truth.snapshot(f.rt,'bob').lastResult,null);assert.equal(JSON.stringify(f.state.events).includes('isFake'),false);return {passed:true,calls,resultAt:Truth.snapshot(f.rt,'alice').lastResult.at};});
probe('provider changes phase during apply after prevalidation',()=>{const f=fixture();let calls=0;bind(f.rt,{truthTest:req=>{if(++calls===2)f.state.phaseId='phase-b';return{targetType:req.targetType,targetId:req.targetId,isFake:true,visible:true};}});Truth.use(f.rt,'alice','i167','monster:m1');assert.equal(f.state.players.alice.sanity,60);assert.equal(f.state.items.i167.uses,1);assert.equal(f.state.phaseId,'phase-b');assert.equal(Truth.snapshot(f.rt,'alice').lastResult,null);return {finding:'I006-SOL-01',phase:f.state.phaseId,paidSanity:10,useConsumed:true,resultVisible:false};});
probe('provider STOP during apply still charges and writes result',()=>{const f=fixture();let calls=0;bind(f.rt,{truthTest:req=>{if(++calls===2)f.state.lifecycle='STOPPED';return{targetType:req.targetType,targetId:req.targetId,isFake:true,visible:true};}});Truth.use(f.rt,'alice','i167','monster:m1');assert.equal(f.state.players.alice.sanity,60);assert.equal(f.state.items.i167.uses,1);assert.equal(f.state.lifecycle,'STOPPED');assert.ok(f.state.truthRevealItems.privateResults.alice);return {finding:'I006-SOL-01',lifecycle:f.state.lifecycle,charged:true,resultWritten:true};});
probe('fresh eligibility changes reject before spend; malformed authority fails closed',()=>{const f=fixture();let visible=true;bind(f.rt,{truthTest:req=>({targetType:req.targetType,targetId:req.targetId,isFake:true,visible})});const plan=Truth.prepare(f.rt,{actorId:'alice',itemId:'i167',target:'monster:m1'});visible=false;assert.throws(()=>Truth.apply(f.rt,plan),/authoritative view/);assert.equal(f.state.players.alice.sanity,70);assert.equal(f.state.items.i167.uses,2);for(const provider of [()=>null,()=>[],()=>({targetType:'monster',targetId:'wrong',isFake:true,visible:true}),()=>({targetType:'monster',targetId:'m1',isFake:'yes',visible:true}),()=>{const x={};x.x=x;return x;},()=>{throw Error('not available');}]){const g=fixture();bind(g.rt,{truthTest:provider});const before=JSON.stringify(g.state);assert.throws(()=>Truth.use(g.rt,'alice','i167','monster:m1'));assert.equal(JSON.stringify(g.state),before);}return {passed:true};});
probe('reset leaves prepared capability usable in unchanged runtime identity',()=>{const f=fixture();const plan=Truth.prepare(f.rt,{actorId:'alice',itemId:'i48',target:'monster:m1'});Truth.reset(f.rt);Truth.apply(f.rt,plan);assert.equal(f.state.items.i48.uses,0);return {finding:'I006-SOL-02',oldPlanAcceptedAfterReset:true,sourceId:'D48'};});
probe('malformed private checkpoint result accepts wrong source operation and empty value',()=>{const f=fixture();f.state.truthRevealItems={version:1,oncePerHaunt:{},privateResults:{alice:{sourceId:'D48',kind:'truth_test_visible_target',value:{},at:1000,phaseId:'phase-a'}}};assert.equal(Truth.validateState(f.state.truthRevealItems),true);const result=Truth.snapshot(f.rt,'alice').lastResult;assert.ok(result);assert.deepEqual(result.value,{});return {finding:'I006-SOL-03',acceptedResult:result,providersBound:false};});
probe('D48 next node invalidates and D52 never damages; cost caps',()=>{const f=fixture();Truth.use(f.rt,'alice','i48','monster:m1');assert.equal(Truth.snapshot(f.rt,'alice').lastResult.value.nodeRole,'mouth');f.state.monsters.m1.nextNode='spine';assert.equal(Truth.snapshot(f.rt,'alice').lastResult,null);const g=fixture({sanity:100});Truth.use(g.rt,'alice','i52','self');assert.equal(g.state.players.alice.sanity,100);assert.equal(g.state.monsters.m1.health,40);assert.equal(g.state.items.i52.uses,1);assert.match(Truth.snapshot(g.rt,'alice').lastResult.value.hint,/burn-1 at tribute-door/);return {passed:true};});
probe('provider-free restored JSON cannot authorize provider-backed use; private result remains serialized knowledge',()=>{const f=fixture();bind(f.rt);Truth.use(f.rt,'alice','i167','monster:m1');const restored={state:JSON.parse(JSON.stringify(f.state)),room:f.rt.room,now:f.rt.now,event:f.rt.event};f.advance(16000);assert.throws(()=>Truth.use(restored,'alice','i167','monster:m1'),e=>e.code==='PENDING_DEPENDENCY');assert.equal(Truth.snapshot(restored,'alice').lastResult.value.isFake,true);return {passed:true,limitation:'Previously recorded instant result survives trusted checkpoint JSON; no provider authority recreates. Root must validate checkpoint schema and redact private state. This is recorded knowledge, not a fresh classification.'};});
probe('D158 owner copies/phase/null authority and fresh haunt budget',()=>{const f=fixture();f.state.extensions={campaign:{runId:'haunt-a',phaseId:'round-1'}};bind(f.rt);Truth.use(f.rt,'alice','i158','monster:m1');f.state.items.copy={id:'copy',typeId:'D158',owner:'alice',uses:1,spent:false};f.state.players.alice.inventory.push('copy');f.state.extensions.campaign.phaseId='round-2';assert.throws(()=>Truth.use(f.rt,'alice','copy','monster:m1'),/already used/);f.state.items.bobcopy={id:'bobcopy',typeId:'D158',owner:'bob',uses:1,spent:false};f.state.players.bob.inventory.push('bobcopy');Truth.use(f.rt,'bob','bobcopy','monster:m1');f.state.extensions.campaign.runId=null;assert.throws(()=>Truth.use(f.rt,'alice','copy','monster:m1'),e=>e.code==='PENDING_DEPENDENCY');f.state.extensions.campaign={runId:'haunt-b',phaseId:'round-new'};Truth.use(f.rt,'alice','copy','monster:m1');assert.equal(f.state.items.copy.uses,0);return {passed:true};});
probe('D54 table requirement and D195 mirror eligibility plus10s',()=>{const f=fixture();bind(f.rt,{monsterHistory:({roomId})=>({roomId,actorAtTable:false,tableId:'t1',visitedRooms:['room-1'],deadClue:{id:'c',text:'given clue'}})});assert.throws(()=>Truth.use(f.rt,'alice','i54','room'),e=>e.code==='PENDING_DEPENDENCY');assert.equal(f.state.items.i54.uses,1);const g=fixture();bind(g.rt);Truth.use(g.rt,'alice','i195','anchor:spine');g.advance(9999);assert.ok(Truth.snapshot(g.rt,'alice').lastResult);g.advance(1);assert.equal(Truth.snapshot(g.rt,'alice').lastResult,null);return {passed:true};});
probe('event failure rolls back item state and result; STOP privacy inert; JSON plan forged',()=>{const f=fixture();const plan=Truth.prepare(f.rt,{actorId:'alice',itemId:'i48',target:'monster:m1'});assert.throws(()=>Truth.apply(f.rt,JSON.parse(JSON.stringify(plan))),/forged/);const before=JSON.stringify(f.state);f.rt.event=()=>{throw Error('event unavailable');};assert.throws(()=>Truth.apply(f.rt,plan),/event unavailable/);assert.equal(JSON.stringify(f.state),before);const g=fixture();Truth.use(g.rt,'alice','i48','monster:m1');g.state.lifecycle='STOPPED';const stopped=JSON.stringify(g.state);assert.equal(Truth.tick(g.rt),0);assert.equal(Truth.snapshot(g.rt,'alice').lastResult,null);assert.equal(JSON.stringify(g.state),stopped);return {passed:true};});
probe('checkpoint schema accepts source10s projection extended to60s',()=>{const f=fixture();f.state.truthRevealItems={version:1,oncePerHaunt:{},privateResults:{alice:{sourceId:'D178',kind:'reveal_true_view',value:{viewId:'v1',trueView:{projectionId:'recorded'}},at:1000,expiresAt:61000,phaseId:'phase-a'}}};assert.equal(Truth.validateState(f.state.truthRevealItems),true);f.setTime(11000);assert.ok(Truth.snapshot(f.rt,'alice').lastResult);return {finding:'I006-SOL-03',sourceDurationMs:10000,acceptedDurationMs:60000,visibleAtSourceExpiry:true};});
console.log(JSON.stringify(results,null,2));
