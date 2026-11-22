'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Truth = require('./truth-reveal-items.cjs');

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

test('definitions are nine DRAFT source rows with immutable numeric parameters', () => {
  assert.equal(Truth.DATA.items.length, 9);
  assert.deepEqual(Truth.DATA.items.map(x => x.id), ['D44','D48','D52','D54','D158','D167','D178','D185','D195']);
  for (const row of Truth.DATA.items) {
    assert.equal(Truth.validateDefinition(row), true);
    assert.match(row.source.rowSha256, /^[A-F0-9]{64}$/);
    assert.equal(row.status, 'DRAFT proposal');
  }
  assert.equal(Truth.DATA.items.find(x => x.id === 'D185').damage, 0);
});

test('D48 reveals authoritative next node privately; stale node, bad target, replay, and cooldown do not charge', () => {
  const { rt, state, advance } = fixture();
  const plan = Truth.prepare(rt, { actorId: 'alice', itemId: 'i48', target: 'monster:m1' });
  advance(8); // Ordinary injected-clock movement between prepare and apply is allowed.
  Truth.apply(rt, plan);
  assert.equal(state.players.alice.sanity, 60);
  assert.equal(state.items.i48.uses, 0);
  assert.equal(state.items.i48.readyAt, 16008);
  assert.equal(Truth.snapshot(rt, 'alice').lastResult.value.nodeRole, 'mouth');
  assert.equal(Truth.snapshot(rt, 'bob').lastResult, null);
  assert.equal(JSON.stringify(state.events).includes('mouth'), false);
  assert.throws(() => Truth.apply(rt, plan), /forged, stale, or reused/);
  const invalid = fixture(); invalid.state.items.i48.uses = 2;
  const before = { sanity: invalid.state.players.alice.sanity, uses: invalid.state.items.i48.uses, readyAt: invalid.state.items.i48.readyAt };
  assert.throws(() => Truth.use(invalid.rt, 'alice', 'i48', 'monster:missing'), /Unknown monster/);
  noCharge(invalid.state, 'i48', 'alice', before);
  const cooling = fixture(); cooling.state.items.i48.readyAt = 2000;
  const coolingBefore = { sanity: cooling.state.players.alice.sanity, uses: cooling.state.items.i48.uses, readyAt: 2000 };
  assert.throws(() => Truth.use(cooling.rt, 'alice', 'i48', 'monster:m1'), /cooling down/);
  noCharge(cooling.state, 'i48', 'alice', coolingBefore);

  const other = fixture();
  const stale = Truth.prepare(other.rt, { actorId: 'alice', itemId: 'i48', target: 'monster:m1' });
  other.state.monsters.m1.nextNode = 'spine';
  const stateBefore = { sanity: other.state.players.alice.sanity, uses: other.state.items.i48.uses };
  assert.throws(() => Truth.apply(other.rt, stale), /Monster next node changed|Stale truth\/reveal plan/);
  noCharge(other.state, 'i48', 'alice', stateBefore);
});

test('D52 returns a real objective hint and applies cost before a capped +10 Sanity restoration', () => {
  const { rt, state } = fixture({ sanity: 100 });
  Truth.use(rt, 'alice', 'i52', 'self');
  assert.equal(state.players.alice.sanity, 100); // 100 - 10 cost + 10 sourced restoration.
  const result = Truth.snapshot(rt, 'alice').lastResult;
  assert.match(result.value.hint, /Next objective step: burn-1 at tribute-door/);
  assert.equal(result.value.sanityRestored, 10);
  assert.equal(Truth.snapshot(rt, 'bob').lastResult, null);
  assert.equal(JSON.stringify(state.events).includes('Next objective step'), false);
  const unknown = fixture({ scenarioId: 'unknown-objective' }); unknown.state.objective.roles = {};
  const before = { sanity: unknown.state.players.alice.sanity, uses: unknown.state.items.i52.uses };
  assert.throws(() => Truth.use(unknown.rt, 'alice', 'i52', 'self'), error => error.code === 'PENDING_DEPENDENCY');
  noCharge(unknown.state, 'i52', 'alice', before);
});

test('missing provider is fail-closed even if client-like state contains forged truth metadata', () => {
  const { rt, state } = fixture();
  state.truthRevealAuthority = { truthTest: { m1: { isFake: true } } };
  const before = { sanity: state.players.alice.sanity, uses: state.items.i167.uses };
  assert.throws(() => Truth.use(rt, 'alice', 'i167', 'monster:m1'), error => error.code === 'PENDING_DEPENDENCY');
  noCharge(state, 'i167', 'alice', before);
});

test('D44 reveals only provider-certified evidence and never publishes the secret in events', () => {
  const { rt, state } = fixture(); bind(rt);
  Truth.use(rt, 'alice', 'i44', 'evidence:e-1');
  const result = Truth.snapshot(rt, 'alice').lastResult;
  assert.deepEqual(result.value, { kind: 'false-director-message', evidenceId: 'e-1', spokenTruth: 'The provider-certified true statement.', text: 'The supplied authority marked this Director message false.' });
  assert.equal(Truth.snapshot(rt, 'bob').lastResult, null);
  assert.equal(JSON.stringify(state.events).includes('supplied authority'), false);
  const invalid = fixture(); bind(invalid.rt, { evidence: ({ targetId }) => ({ evidenceId: targetId, kind: 'false-director-message', truth: false, spokenTruth: 'not certified', text: 'not certified' }) });
  const before = { sanity: invalid.state.players.alice.sanity, uses: invalid.state.items.i44.uses };
  assert.throws(() => Truth.use(invalid.rt, 'alice', 'i44', 'evidence:e-1'), error => error.code === 'PENDING_DEPENDENCY');
  noCharge(invalid.state, 'i44', 'alice', before);
});

test('D54 returns only typed history and a provider-supplied dead clue', () => {
  const { rt } = fixture(); bind(rt);
  Truth.use(rt, 'alice', 'i54', 'room');
  assert.deepEqual(Truth.snapshot(rt, 'alice').lastResult.value, {
    visitedRooms: ['room-west', 'room-1'], deadClue: { id: 'clue-7', text: 'The marked exit was used before dawn.' }
  });
  const missing = fixture();
  const before = { sanity: missing.state.players.alice.sanity, uses: missing.state.items.i54.uses };
  assert.throws(() => Truth.use(missing.rt, 'alice', 'i54', 'room'), error => error.code === 'PENDING_DEPENDENCY');
  noCharge(missing.state, 'i54', 'alice', before);
  const noTable = fixture(); bind(noTable.rt, { monsterHistory: ({ roomId }) => ({ roomId, visitedRooms: ['room-1'], deadClue: { id: 'c', text: 'unplaced clue' } }) });
  const noTableBefore = { sanity: noTable.state.players.alice.sanity, uses: noTable.state.items.i54.uses };
  assert.throws(() => Truth.use(noTable.rt, 'alice', 'i54', 'room'), error => error.code === 'PENDING_DEPENDENCY');
  noCharge(noTable.state, 'i54', 'alice', noTableBefore);
});

test('D158 is once per actor per haunt across copies and does not consume a different owner’s copy', () => {
  const { rt, state } = fixture(); bind(rt);
  Truth.use(rt, 'alice', 'i158', 'monster:m1');
  assert.deepEqual(Truth.snapshot(rt, 'alice').lastResult.value, { targetType: 'monster', targetId: 'm1', isFake: true });
  assert.deepEqual(Truth.snapshot(rt, 'alice').uses.D158, { used: 1, limit: 1, hauntId: 'session-1' });
  state.items.i158copy = { id: 'i158copy', typeId: 'D158', owner: 'alice', uses: 1, spent: false };
  state.players.alice.inventory.push('i158copy');
  const before = { sanity: state.players.alice.sanity, uses: state.items.i158copy.uses };
  assert.throws(() => Truth.use(rt, 'alice', 'i158copy', 'monster:m1'), /already used this haunt/);
  noCharge(state, 'i158copy', 'alice', before);
  state.items.i158bob = { id: 'i158bob', typeId: 'D158', owner: 'bob', uses: 1, spent: false };
  state.players.bob.inventory.push('i158bob');
  Truth.use(rt, 'bob', 'i158bob', 'monster:m1');
  assert.deepEqual(Truth.snapshot(rt, 'bob').uses.D158, { used: 1, limit: 1, hauntId: 'session-1' });

  const campaign = fixture(); campaign.state.extensions = { campaign: { runId: 'haunt-9', phaseId: 'phase-1' } }; bind(campaign.rt);
  Truth.use(campaign.rt, 'alice', 'i158', 'monster:m1');
  campaign.state.extensions.campaign.phaseId = 'phase-2';
  campaign.state.items.i158copy = { id: 'i158copy', typeId: 'D158', owner: 'alice', uses: 1, spent: false };
  campaign.state.players.alice.inventory.push('i158copy');
  assert.throws(() => Truth.use(campaign.rt, 'alice', 'i158copy', 'monster:m1'), /already used this haunt/);
  assert.deepEqual(Truth.snapshot(campaign.rt, 'alice').uses.D158, { used: 1, limit: 1, hauntId: 'haunt-9' });
});

test('D167 and D185 require visible, classified targets and add no damage', () => {
  const { rt, state } = fixture(); bind(rt);
  Truth.use(rt, 'alice', 'i167', 'monster:m1');
  assert.equal(Truth.snapshot(rt, 'alice').lastResult.value.isFake, true);
  const invalid = fixture(); bind(invalid.rt, { truthTest: ({ targetType, targetId }) => ({ targetType, targetId, isFake: true, visible: false }) });
  const before = { sanity: invalid.state.players.alice.sanity, uses: invalid.state.items.i185.uses };
  assert.throws(() => Truth.use(invalid.rt, 'alice', 'i185', 'view:wall-1'), /authoritative view/);
  noCharge(invalid.state, 'i185', 'alice', before);
  assert.equal(state.monsters.m1.health, 40);
});

test('D178 true view is source-timed for 10 seconds; false target or expiry cannot leak stale projection', () => {
  const { rt, state, advance } = fixture(); bind(rt);
  Truth.use(rt, 'alice', 'i178', 'view:wall-1');
  assert.deepEqual(Truth.snapshot(rt, 'alice').lastResult.value, { viewId: 'wall-1', trueView: { projectionId: 'real-wall-4' } });
  advance(9999); assert.ok(Truth.snapshot(rt, 'alice').lastResult);
  advance(1); assert.equal(Truth.snapshot(rt, 'alice').lastResult, null);
  const nonFake = fixture(); bind(nonFake.rt, { trueView: ({ targetId }) => ({ viewId: targetId, isFake: false, trueView: { projectionId: 'same' } }) });
  const before = { sanity: nonFake.state.players.alice.sanity, uses: nonFake.state.items.i178.uses };
  assert.throws(() => Truth.use(nonFake.rt, 'alice', 'i178', 'view:wall-1'), error => error.code === 'PENDING_DEPENDENCY');
  noCharge(nonFake.state, 'i178', 'alice', before);
});

test('D195 needs a server-mapped mirror anchor and expires its true reflection at 10 seconds', () => {
  const { rt, state, advance } = fixture();
  state.players.alice.nodeRole = 'tribute-door'; bind(rt);
  Truth.use(rt, 'alice', 'i195', 'anchor:tribute-door');
  assert.deepEqual(Truth.snapshot(rt, 'alice').lastResult.value, { anchorId: 'tribute-door', trueReflection: { projectionId: 'reflection-2' } });
  advance(10000); assert.equal(Truth.snapshot(rt, 'alice').lastResult, null);
  const unmapped = fixture(); bind(unmapped.rt, { trueReflection: ({ targetId }) => ({ anchorId: targetId, isMirrorAnchor: false, trueReflection: { projectionId: 'fake' } }) });
  const before = { sanity: unmapped.state.players.alice.sanity, uses: unmapped.state.items.i195.uses };
  assert.throws(() => Truth.use(unmapped.rt, 'alice', 'i195', 'anchor:spine'), error => error.code === 'PENDING_DEPENDENCY');
  noCharge(unmapped.state, 'i195', 'alice', before);
});

test('trusted provider changes, phase changes, forged plans, and invalid actors reject before charge', () => {
  const changed = fixture(); let fake = true;
  bind(changed.rt, { truthTest: ({ targetType, targetId }) => ({ targetType, targetId, isFake: fake, visible: true }) });
  const plan = Truth.prepare(changed.rt, { actorId: 'alice', itemId: 'i167', target: 'monster:m1' });
  fake = false;
  const before = { sanity: changed.state.players.alice.sanity, uses: changed.state.items.i167.uses };
  assert.throws(() => Truth.apply(changed.rt, plan), /Authoritative source evidence changed/);
  noCharge(changed.state, 'i167', 'alice', before);
  assert.throws(() => Truth.apply(changed.rt, { ...plan }), /forged, stale, or reused/);
  const phase = fixture(); const stale = Truth.prepare(phase.rt, { actorId: 'alice', itemId: 'i48', target: 'monster:m1' }); phase.state.phaseId = 'phase-b';
  const phaseBefore = { sanity: phase.state.players.alice.sanity, uses: phase.state.items.i48.uses };
  assert.throws(() => Truth.apply(phase.rt, stale), /Stale truth\/reveal plan/);
  noCharge(phase.state, 'i48', 'alice', phaseBefore);
  const dead = fixture(); dead.state.players.alice.health = 0;
  assert.throws(() => Truth.use(dead.rt, 'alice', 'i48', 'monster:m1'), /connected and living/);
  assert.equal(dead.state.items.i48.uses, 1);
});

test('READY and STOP are inert; checkpoint JSON round-trips private results and reset clears them', () => {
  const ready = fixture({ lifecycle: 'READY' }); const before = JSON.stringify(ready.state);
  assert.throws(() => Truth.use(ready.rt, 'alice', 'i48', 'monster:m1'), /Scenario is not running/);
  assert.equal(JSON.stringify(ready.state), before);
  const live = fixture(); Truth.use(live.rt, 'alice', 'i48', 'monster:m1');
  const checkpoint = JSON.parse(JSON.stringify(live.state.truthRevealItems));
  assert.equal(Truth.validateState(checkpoint), true);
  live.state.truthRevealItems = checkpoint;
  assert.equal(Truth.snapshot(live.rt, 'alice').lastResult.value.nodeRole, 'mouth');
  live.state.lifecycle = 'STOPPED'; const stopped = JSON.stringify(live.state.truthRevealItems);
  Truth.tick(live.rt); assert.equal(JSON.stringify(live.state.truthRevealItems), stopped);
  Truth.reset(live.rt); assert.deepEqual(live.state.truthRevealItems, { version: 1, oncePerHaunt: {}, privateResults: {} });
});

test('provider revalidation rejects changed runtime authority without undoing external changes',()=>{
 for(const change of ['phase','stop','actor','item','replace']){
  const f=fixture();let calls=0;bind(f.rt,{truthTest:({targetType,targetId})=>{if(++calls===2){if(change==='phase')f.state.phaseId='phase-b';if(change==='stop')f.state.lifecycle='STOPPED';if(change==='actor')f.state.players.alice.connected=false;if(change==='item')f.state.items.i167.owner='bob';if(change==='replace')f.rt.state={...f.state};}return {targetType,targetId,isFake:true,visible:true};}});
  const plan=Truth.prepare(f.rt,{actorId:'alice',itemId:'i167',target:'monster:m1'});assert.throws(()=>Truth.apply(f.rt,plan),/Stale|eligible|running/);
  assert.equal(f.state.players.alice.sanity,70);assert.equal(f.state.items.i167.uses,2);assert.equal(f.state.truthRevealItems,undefined);
 }
});

test('reset invalidates prepared plans and retains once-per-haunt budget',()=>{
 const f=fixture();bind(f.rt);Truth.use(f.rt,'alice','i158','monster:m1');const p=Truth.prepare(f.rt,{actorId:'alice',itemId:'i48',target:'monster:m1'});Truth.reset(f.rt);
 assert.throws(()=>Truth.apply(f.rt,p),/stale|forged|reused/i);assert.equal(f.state.items.i48.uses,1);assert.equal(Truth.snapshot(f.rt,'alice').uses.D158.used,1);
});

test('restored result must match source operation, value shape and exact projection lifetime',()=>{
 const valid={version:1,oncePerHaunt:{},privateResults:{alice:{sourceId:'D48',kind:'reveal_next_node',value:{monsterId:'m1',nodeRole:'mouth'},at:1000,phaseId:'phase-a'}}};assert.equal(Truth.validateState(valid),true);
 for(const row of [
  {sourceId:'D48',kind:'truth_test_visible_target',value:{},at:1000,phaseId:'phase-a'},
  {sourceId:'D48',kind:'reveal_next_node',value:{monsterId:'m1',nodeRole:'invented'},at:1000,phaseId:'phase-a'},
  {sourceId:'D167',kind:'truth_test_visible_monster',value:{targetType:'monster',targetId:'m1',isFake:'yes'},at:1000,phaseId:'phase-a'},
  {sourceId:'D178',kind:'reveal_true_view',value:{viewId:'v1',trueView:{}},at:1000,expiresAt:999999,phaseId:'phase-a'},
  {sourceId:'D195',kind:'reveal_true_reflection',value:{anchorId:'mouth',trueReflection:{}},at:1000,phaseId:'phase-a'},
  {sourceId:'D52',kind:'reveal_objective_hint_and_sanity',value:{hint:'x',sanityRestored:10,extra:true},at:1000,phaseId:'phase-a'}
 ])assert.throws(()=>Truth.validateState({version:1,oncePerHaunt:{},privateResults:{alice:row}}),/Invalid/);
});


test('prepare fails closed when provider changes phase, state or resets; ordinary clock advances work',()=>{
 for(const change of ['phase','state','reset']){
  const f=fixture();bind(f.rt,{truthTest:({targetType,targetId})=>{if(change==='phase')f.state.phaseId='phase-b';else if(change==='state')f.rt.state={...f.state};else Truth.reset(f.rt);return {targetType,targetId,isFake:true,visible:true};}});
  assert.throws(()=>Truth.prepare(f.rt,{actorId:'alice',itemId:'i167',target:'monster:m1'}),/Stale/);assert.equal(f.state.players.alice.sanity,70);assert.equal(f.state.items.i167.uses,2);
 }
 const f=fixture();bind(f.rt,{truthTest:({targetType,targetId})=>{f.advance(1);return {targetType,targetId,isFake:false,visible:true};}});
 Truth.use(f.rt,'alice','i167','monster:m1');assert.equal(f.state.players.alice.sanity,60);assert.equal(Truth.snapshot(f.rt,'alice').lastResult.value.isFake,false);
});

test('every valid typed result restores and 10-second projections expire at exact boundary',()=>{
 for(const [item,target] of [['i44','evidence:e1'],['i48','monster:m1'],['i52','self'],['i54','room'],['i158','monster:m1'],['i167','monster:m1'],['i178','view:v1'],['i185','view:v1'],['i195','anchor:spine']]){
  const f=fixture();bind(f.rt);Truth.use(f.rt,'alice',item,target);const saved=JSON.parse(JSON.stringify(f.state.truthRevealItems));assert.equal(Truth.validateState(saved),true,item);f.state.truthRevealItems=saved;
  assert.ok(Truth.snapshot(f.rt,'alice').lastResult,item);if(['i178','i195'].includes(item)){f.advance(9999);assert.ok(Truth.snapshot(f.rt,'alice').lastResult);f.advance(1);assert.equal(Truth.snapshot(f.rt,'alice').lastResult,null);}
 }
});


test('healing callback invalidation rejects before payment and preserves external phase change',()=>{
 const f=fixture(),P=require('./professions.cjs'),original=P.healingBonuses;
 const plan=Truth.prepare(f.rt,{actorId:'alice',itemId:'i52',target:'self'});
 try { P.healingBonuses=()=>{f.state.phaseId='phase-b';return {health:0,sanity:0};};assert.throws(()=>Truth.apply(f.rt,plan),/Stale/); }
 finally {P.healingBonuses=original;}
 assert.equal(f.state.phaseId,'phase-b');assert.equal(f.state.players.alice.sanity,70);assert.equal(f.state.items.i52.uses,2);assert.equal(f.state.truthRevealItems,undefined);
});
