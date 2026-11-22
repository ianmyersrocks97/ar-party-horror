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
probe('ordinary provider clock advance, private results and unchanged source hashes',()=>{const fs=require('node:fs'),crypto=require('node:crypto'),lines=fs.readFileSync('gameplay-dev/full-roster-20261121/Item Buff Table and Profession Passives.md','utf8').split(/\r?\n/);for(const row of Truth.DATA.items)assert.equal(crypto.createHash('sha256').update(lines[row.source.line-1]).digest('hex').toUpperCase(),row.source.rowSha256);const f=fixture();let calls=0;bind(f.rt,{truthTest:req=>{calls++;f.advance(1);return{targetType:req.targetType,targetId:req.targetId,isFake:false,visible:true};}});Truth.use(f.rt,'alice','i167','monster:m1');assert.equal(calls,2);assert.equal(f.state.players.alice.sanity,60);assert.equal(f.state.items.i167.uses,1);assert.equal(Truth.snapshot(f.rt,'alice').lastResult.at,1002);assert.equal(Truth.snapshot(f.rt,'bob').lastResult,null);assert.equal(JSON.stringify(f.state.events).includes('isFake'),false);return {passed:true,rows:9,resultAt:1002};});
probe('apply provider phase STOP actor item and runtime identity changes reject without payment',()=>{const rows=[];for(const change of ['phase','STOP','disconnect','item-owner','state-object','actor-object','item-object','reset']){const f=fixture();let calls=0;bind(f.rt,{truthTest:req=>{if(++calls===2){if(change==='phase')f.state.phaseId='changed';if(change==='STOP')f.state.lifecycle='STOPPED';if(change==='disconnect')f.state.players.alice.connected=false;if(change==='item-owner')f.state.items.i167.owner='bob';if(change==='state-object')f.rt.state={...f.state};if(change==='actor-object')f.state.players.alice={...f.state.players.alice};if(change==='item-object')f.state.items.i167={...f.state.items.i167};if(change==='reset')Truth.reset(f.rt);}return{targetType:req.targetType,targetId:req.targetId,isFake:true,visible:true};}});assert.throws(()=>Truth.use(f.rt,'alice','i167','monster:m1'),/Stale|eligible|running/);assert.equal(f.state.players.alice.sanity,70);assert.equal(f.state.items.i167.uses,2);assert.equal(f.state.events.length,0);rows.push({change,unpaid:true,noItemUseEvent:true});}return {passed:true,resolved:'I006-SOL-01',rows};});
probe('prepare provider changes authority before plan creation also reject',()=>{for(const change of ['phase','STOP','reset']){const f=fixture();bind(f.rt,{truthTest:req=>{if(change==='phase')f.state.phaseId='changed';if(change==='STOP')f.state.lifecycle='STOPPED';if(change==='reset')Truth.reset(f.rt);return{targetType:req.targetType,targetId:req.targetId,isFake:true,visible:true};}});assert.throws(()=>Truth.prepare(f.rt,{actorId:'alice',itemId:'i167',target:'monster:m1'}),/Stale|running/);assert.equal(f.state.players.alice.sanity,70);assert.equal(f.state.items.i167.uses,2);}return {passed:true};});
probe('reset invalidates old plan while preserving per-owner per-haunt resources and counters',()=>{const f=fixture();bind(f.rt);Truth.use(f.rt,'alice','i158','monster:m1');const plan=Truth.prepare(f.rt,{actorId:'alice',itemId:'i48',target:'monster:m1'});Truth.reset(f.rt);assert.throws(()=>Truth.apply(f.rt,plan),/stale|forged|reused/i);assert.equal(f.state.items.i48.uses,1);assert.equal(f.state.items.i158.uses,0);assert.equal(f.state.players.alice.sanity,60);assert.equal(Truth.snapshot(f.rt,'alice').uses.D158.used,1);f.state.items.copy={id:'copy',typeId:'D158',owner:'alice',uses:1,spent:false};f.state.players.alice.inventory.push('copy');assert.throws(()=>Truth.use(f.rt,'alice','copy','monster:m1'),/already used/);f.state.items.bcopy={id:'bcopy',typeId:'D158',owner:'bob',uses:1,spent:false};f.state.players.bob.inventory.push('bcopy');Truth.use(f.rt,'bob','bcopy','monster:m1');assert.equal(f.state.players.bob.sanity,60);return {passed:true,resolved:'I006-SOL-02',ownerBudgetPreserved:true,otherOwnerIndependent:true};});
probe('malformed source-operation value and source10s lifetime rejected',()=>{const bad=[{sourceId:'D48',kind:'truth_test_visible_target',value:{},at:1000,phaseId:'phase-a'},{sourceId:'D48',kind:'reveal_next_node',value:{monsterId:'m1',nodeRole:'invented'},at:1000,phaseId:'phase-a'},{sourceId:'D178',kind:'reveal_true_view',value:{viewId:'v1',trueView:{}},at:1000,expiresAt:61000,phaseId:'phase-a'},{sourceId:'D178',kind:'reveal_true_view',value:{viewId:'v1',trueView:{}},at:1000,expiresAt:1000,phaseId:'phase-a'},{sourceId:'D195',kind:'reveal_true_reflection',value:{anchorId:'spine',trueReflection:{}},at:1000,phaseId:'phase-a'},{sourceId:'D167',kind:'truth_test_visible_monster',value:{targetType:'monster',targetId:'m1',isFake:'yes'},at:1000,phaseId:'phase-a'},{sourceId:'D52',kind:'reveal_objective_hint_and_sanity',value:{hint:'x',sanityRestored:10,extra:'secret'},at:1000,phaseId:'phase-a'}];for(const row of bad){const f=fixture();f.state.truthRevealItems={version:1,oncePerHaunt:{},privateResults:{alice:row}};assert.throws(()=>Truth.validateState(f.state.truthRevealItems),/Invalid/);assert.throws(()=>Truth.snapshot(f.rt,'alice'),/Invalid/);}return {passed:true,resolved:'I006-SOL-03',rejectedCases:bad.length};});
probe('every valid source result JSON restores with exact10s projection bounds and private event',()=>{for(const[item,target]of [['i44','evidence:e1'],['i48','monster:m1'],['i52','self'],['i54','room'],['i158','monster:m1'],['i167','monster:m1'],['i178','view:v1'],['i185','view:v1'],['i195','anchor:spine']]){const f=fixture();bind(f.rt);Truth.use(f.rt,'alice',item,target);const saved=JSON.parse(JSON.stringify(f.state.truthRevealItems));assert.equal(Truth.validateState(saved),true);const restored={state:{...f.state,truthRevealItems:saved},room:f.rt.room,now:f.rt.now,event:f.rt.event};assert.ok(Truth.snapshot(restored,'alice').lastResult);assert.equal(Truth.snapshot(restored,'bob').lastResult,null);if(['i178','i195'].includes(item)){f.advance(9999);assert.ok(Truth.snapshot(restored,'alice').lastResult);f.advance(1);assert.equal(Truth.snapshot(restored,'alice').lastResult,null);}assert.equal(f.state.events.length,1);assert.equal(Object.hasOwn(f.state.events[0].data,'value'),false);}return {passed:true,validSourceShapes:9};});
probe('hint and healing callbacks cannot invalidate final transaction eligibility',()=>{const P=require('../../../gameplay-dev/minotaur-scene/sandbox/content/professions.cjs');for(const hook of ['objectiveHint','healingBonuses']){const f=fixture(),original=P[hook];const plan=Truth.prepare(f.rt,{actorId:'alice',itemId:'i52',target:'self'});try{P[hook]=(...args)=>{f.state.phaseId='changed';return original(...args);};assert.throws(()=>Truth.apply(f.rt,plan),/Stale/);}finally{P[hook]=original;}assert.equal(f.state.players.alice.sanity,70);assert.equal(f.state.items.i52.uses,2);assert.equal(f.state.phaseId,'changed');assert.equal(f.state.truthRevealItems,undefined);}return {passed:true};});
probe('D48 and D52 ready clauses do not invent damage or source hint',()=>{const f=fixture();Truth.use(f.rt,'alice','i48','monster:m1');assert.equal(Truth.snapshot(f.rt,'alice').lastResult.value.nodeRole,'mouth');f.state.monsters.m1.nextNode='spine';assert.equal(Truth.snapshot(f.rt,'alice').lastResult,null);const g=fixture({sanity:100});Truth.use(g.rt,'alice','i52','self');assert.equal(g.state.players.alice.sanity,100);assert.equal(g.state.monsters.m1.health,40);assert.match(Truth.snapshot(g.rt,'alice').lastResult.value.hint,/burn-1 at tribute-door/);return {passed:true};});
probe('D54 table D167 visibility and missing provider are fail closed',()=>{for(const[id,target,override]of [['i54','room',{monsterHistory:({roomId})=>({roomId,actorAtTable:false,tableId:'t',visitedRooms:['r'],deadClue:{id:'c',text:'given'}})}],['i167','monster:m1',{truthTest:({targetType,targetId})=>({targetType,targetId,isFake:true,visible:false})}]]){const f=fixture();bind(f.rt,override);const before=JSON.stringify(f.state);assert.throws(()=>Truth.use(f.rt,'alice',id,target));assert.equal(JSON.stringify(f.state),before);}const f=fixture();assert.throws(()=>Truth.use(f.rt,'alice','i44','evidence:e1'),e=>e.code==='PENDING_DEPENDENCY');assert.equal(f.state.items.i44.uses,2);return {passed:true};});
probe('provider-free restore JSON cannot certify new use, STOP inert and event failure rolls back',()=>{const f=fixture();bind(f.rt);Truth.use(f.rt,'alice','i167','monster:m1');const restored={state:JSON.parse(JSON.stringify(f.state)),room:f.rt.room,now:f.rt.now,event:f.rt.event};f.advance(16000);assert.throws(()=>Truth.use(restored,'alice','i167','monster:m1'),e=>e.code==='PENDING_DEPENDENCY');restored.state.lifecycle='STOPPED';const stopped=JSON.stringify(restored.state);assert.equal(Truth.tick(restored),0);assert.equal(Truth.snapshot(restored,'alice').lastResult,null);assert.equal(JSON.stringify(restored.state),stopped);const g=fixture(),plan=Truth.prepare(g.rt,{actorId:'alice',itemId:'i48',target:'monster:m1'});assert.throws(()=>Truth.apply(g.rt,{...plan}),/forged/);const before=JSON.stringify(g.state);g.rt.event=()=>{throw Error('event unavailable');};assert.throws(()=>Truth.apply(g.rt,plan),/event unavailable/);assert.equal(JSON.stringify(g.state),before);return {passed:true};});
console.log(JSON.stringify(results,null,2));
