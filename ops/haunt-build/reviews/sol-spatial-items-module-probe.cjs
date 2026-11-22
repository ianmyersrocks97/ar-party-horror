'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const C = require('../../../gameplay-dev/minotaur-scene/sandbox/content/catalog.cjs');
const Spatial = require('../../../gameplay-dev/minotaur-scene/sandbox/content/spatial-items.cjs');
const World = require('../../../gameplay-dev/minotaur-scene/sandbox/content/world-runtime.cjs');
const WorldEffects = require('../../../gameplay-dev/minotaur-scene/sandbox/content/world-effects.cjs');
const { layouts } = require('../../../gameplay-dev/minotaur-scene/sandbox/contract.cjs');

const root = path.resolve(__dirname, '../../../..');
const masters = {
  'gameplay-dev/full-roster-20261121/Item Buff Table and Profession Passives.md': 'ad0e29d731ca8b7eadb8a050351fac6bfb5cf0ad81a107a8741e22d8085de779',
  'sim/part2/hidden_files/gap-lane-14-buff-table-additions-20261110.md': '57b6e81f25e720a9e7d17fe9c9fca53da9d2324a989ae861e4236188fec7184b'
};
const rows = { D113:170,D123:180,D126:183,D127:184,D131:188,D136:193,D152:209,D153:210,D159:216,D168:225,D170:227,D208:67,D212:80 };
function rig(room = layouts[0]) {
  let time = 1000;
  const state = {
    id: 'spatial-run', generation: 2, scenarioId: 'H6-02.light-ritual', lifecycle: 'RUNNING',
    roomId: room.roomId, frameId: room.frameId, roomRevision: room.revision,
    extensions: { campaign: { runId: 'spatial-haunt', phaseId: 'spatial-haunt:phase-1' } },
    players: {
      a: { id: 'a', connected: true, health: 100, sanity: 100, nodeRole: 'hall', inventory: ['notebook','heli','ticker'] },
      b: { id: 'b', connected: true, health: 100, sanity: 100, nodeRole: 'hall', inventory: [] },
      c: { id: 'c', connected: true, health: 100, sanity: 100, nodeRole: 'hall', inventory: [] }
    },
    items: {
      notebook: { id: 'notebook', typeId: 'D136', owner: 'a', uses: 1, spent: false, readyAt: 0 },
      heli: { id: 'heli', typeId: 'D153', owner: 'a', uses: 2, spent: false, readyAt: 0 },
      ticker: { id: 'ticker', typeId: 'D170', owner: 'a', uses: 2, spent: false, readyAt: 0 }
    },
    events: [], monsters: {}
  };
  const rt = { state, room, now: () => time, event(type, actor, data = {}) { state.events.push({ at: time, type, actor, ...data }); } };
  World.setup(rt);
  Spatial.setup(rt);
  return { rt, state, now: () => time, setTime(value) { time = value; }, advance(ms) { time += ms; } };
}
function row(id) { return Spatial.definition(id); }
function addCopy(state, id, typeId, owner='a') {
  state.items[id] = { id, typeId, owner, uses: row(typeId).uses, spent: false, readyAt: 0 };
  state.players[owner].inventory.push(id);
}


const results=[];function probe(name,fn){try{results.push({name,passed:true,...fn()});}catch(e){results.push({name,passed:false,error:e.stack});process.exitCode=1;}}
probe('both-room exact live source clauses and private versus party views',()=>{for(const room of layouts){const r=rig(structuredClone(room));const p=Spatial.prepare(r.rt,{actorId:'a',itemId:'notebook',target:'monster:dev-haunt'});r.advance(7);Spatial.apply(r.rt,p);assert.equal(r.state.players.a.sanity,85);assert.equal(Spatial.snapshot(r.rt,'a').lastResult.nextNode,'spine');assert.equal(Spatial.snapshot(r.rt,'b').lastResult,null);Spatial.use(r.rt,{actorId:'a',itemId:'heli',target:'monster:dev-haunt'});World.crossMonster(r.rt,'dev-haunt','spine','spine','hall-fork');assert.equal(Spatial.snapshot(r.rt,'a').lastResult.nodeRole,'spine');assert.equal(Spatial.snapshot(r.rt,'b').lastResult,null);r.setTime(9007);assert.equal(Spatial.snapshot(r.rt,'a').lastResult,null);World.stimulus(r.rt,'a','monster-target',{targetId:'b'});Spatial.use(r.rt,{actorId:'a',itemId:'ticker',target:'current-hunt'});const expires=Spatial.snapshot(r.rt,'c').partyResult.expiresAt;r.state.events=[];World.stimulus(r.rt,'a','monster-target',{targetId:'c'});assert.equal(Spatial.snapshot(r.rt,'b').partyResult.targetId,'c');r.state.monsters['dev-haunt'].targetId=null;assert.equal(Spatial.snapshot(r.rt,'b').partyResult,null);World.stimulus(r.rt,'a','monster-target',{targetId:'b'});assert.equal(Spatial.snapshot(r.rt,'c').partyResult.expiresAt,expires);r.setTime(expires);assert.equal(Spatial.snapshot(r.rt,'c').partyResult,null);assert.equal(Spatial.snapshot(r.rt,'missing').lastResult,null);assert.equal(Spatial.snapshot(r.rt).partyResult,null);}return{bothRooms:true,ordinary7msAdvance:true,D153Exact8s:true,D170Original10s:true,noAnonymous:true};});
probe('plans are opaque, duplicate/reset/stale reject, rollback refunds complete transaction',()=>{for(const kind of ['clone','reset','state','phase','scenario','room','clock']){const r=rig(),p=Spatial.prepare(r.rt,{actorId:'a',itemId:'heli',target:'monster:dev-haunt'});if(kind==='reset')Spatial.reset(r.rt);if(kind==='state')r.rt.state=structuredClone(r.state);if(kind==='phase')r.state.extensions.campaign.phaseId='newphase';if(kind==='scenario')r.state.scenarioId='H3-02.no-more-hiding';if(kind==='room')r.rt.room=structuredClone(r.rt.room);if(kind==='clock')r.setTime(999);assert.throws(()=>Spatial.apply(r.rt,kind==='clone'?{...p}:p));assert.equal(r.rt.state.players.a.sanity,100);assert.equal(r.rt.state.items.heli.uses,2);}const r=rig(),first=Spatial.prepare(r.rt,{actorId:'a',itemId:'heli',target:'monster:dev-haunt'}),second=Spatial.prepare(r.rt,{actorId:'a',itemId:'heli',target:'monster:dev-haunt'});Spatial.apply(r.rt,first);assert.throws(()=>Spatial.apply(r.rt,second));assert.equal(r.state.items.heli.uses,1);const rollback=rig(),prior=JSON.stringify(rollback.state.spatialItemsI007);rollback.rt.event=()=>{throw Error('logger failed')};assert.throws(()=>Spatial.use(rollback.rt,{actorId:'a',itemId:'heli',target:'monster:dev-haunt'}),/logger failed/);assert.equal(rollback.state.players.a.sanity,100);assert.equal(rollback.state.items.heli.uses,2);assert.equal(rollback.state.items.heli.readyAt,0);assert.equal(JSON.stringify(rollback.state.spatialItemsI007),prior);return{rejectedKinds:7,duplicateRejected:true,rollbackComplete:true};});
probe('unapproved graph shortcut can fabricate source certain adjacency',()=>{const r=rig();r.rt.room=structuredClone(r.rt.room);r.rt.room.graph.edges.push(['hall','mouth']);r.state.monsters['dev-haunt'].nodeRole='hall';r.state.monsters['dev-haunt'].nextNode='mouth';Spatial.use(r.rt,{actorId:'a',itemId:'notebook',target:'monster:dev-haunt'});assert.equal(r.state.players.a.sanity,85);assert.equal(Spatial.snapshot(r.rt,'a').lastResult.nextNode,'mouth');return{finding:'I007-GRAPH-CONTEXT',rogueEdgeAccepted:true};});
probe('conflicting actor room aliases accepted before charge',()=>{const r=rig();r.state.players.a.roomId=r.state.roomId;r.state.players.a.physicalRoomId='foreign-room';Spatial.use(r.rt,{actorId:'a',itemId:'heli',target:'monster:dev-haunt'});assert.equal(r.state.players.a.sanity,90);assert.equal(Spatial.snapshot(r.rt,'a').lastResult.nodeRole,'mouth');return{finding:'I007-ACTOR-ROOM-ALIASES',conflictingAliasesChargedAndRevealed:true};});
probe('valid colon-containing run identity causes successful use to commit invalid state',()=>{const r=rig();r.state.extensions.campaign.runId='run:with:colons';Spatial.reset(r.rt);Spatial.use(r.rt,{actorId:'a',itemId:'notebook',target:'monster:dev-haunt'});assert.equal(r.state.players.a.sanity,85);assert.equal(Spatial.validateState(r.rt),false);assert.equal(Spatial.snapshot(r.rt,'a').lastResult,null);return{finding:'I007-ONCE-KEY-IDENTITY',successfulUseMadeInvalidCheckpoint:true};});
probe('future and negative exact-duration restored timestamps accepted',()=>{const r=rig();Spatial.use(r.rt,{actorId:'a',itemId:'heli',target:'monster:dev-haunt'});const stored=structuredClone(r.state.spatialItemsI007);stored.privateResults.a.at=50000;stored.privateResults.a.expiresAt=58000;assert.equal(Spatial.validateState(r.rt,stored),true);r.state.spatialItemsI007=stored;r.setTime(50000);assert.equal(Spatial.snapshot(r.rt,'a').lastResult.expiresAt,58000);const other=rig();World.stimulus(other.rt,'a','monster-target',{targetId:'b'});Spatial.use(other.rt,{actorId:'a',itemId:'ticker',target:'current-hunt'});other.state.spatialItemsI007.partyResult.at=-1000;other.state.spatialItemsI007.partyResult.expiresAt=9000;assert.equal(Spatial.validateState(other.rt),true);assert.equal(Spatial.snapshot(other.rt,'b').partyResult.targetId,'b');return{finding:'I007-CHECKPOINT-TIME',futureRearmedRevealAt50000:true,negativeTimestampAccepted:true};});
probe('D136 restored private result without once counter allows second copy same haunt',()=>{const r=rig();Spatial.use(r.rt,{actorId:'a',itemId:'notebook',target:'monster:dev-haunt'});r.state.spatialItemsI007.oncePerHaunt={};assert.equal(Spatial.validateState(r.rt),true);addCopy(r.state,'copy','D136');Spatial.use(r.rt,{actorId:'a',itemId:'copy',target:'monster:dev-haunt'});assert.equal(r.state.players.a.sanity,70);return{finding:'I007-CHECKPOINT-ONCE-CONSISTENCY',secondUseAccepted:true};});
probe('source counters, STOP and adapter-only wards retain their intended boundaries',()=>{const r=rig();Spatial.use(r.rt,{actorId:'a',itemId:'notebook',target:'monster:dev-haunt'});r.state.extensions.campaign.phaseId='phase2';Spatial.reset(r.rt);addCopy(r.state,'copy','D136');assert.throws(()=>Spatial.prepare(r.rt,{actorId:'a',itemId:'copy',target:'monster:dev-haunt'}),/already used/);r.state.lifecycle='STOPPED';assert.equal(Spatial.snapshot(r.rt,'a').lastResult,null);for(const [id,ms]of [['D208',30000],['D212',20000]]){const w=Spatial.wardDefinition(id);assert.equal(w.durationMs,ms);assert.equal(w.sanityCost,10);assert.equal(w.uses,2);assert.equal(w.cooldownMs,30000);assert.equal(WorldEffects.validateWorldEffectDefinition(w),true);}return{phaseResetKeepsOnce:true,terminalNoRead:true,wardDefinitionsOnly:true};});
probe('D136 origin/intent change through real crossings can resurrect old prediction without cleanup tick',()=>{const r=rig();Spatial.use(r.rt,{actorId:'a',itemId:'notebook',target:'monster:dev-haunt'});World.crossMonster(r.rt,'dev-haunt','spine','spine','hall-fork');assert.equal(Spatial.snapshot(r.rt,'a').lastResult,null);World.crossMonster(r.rt,'dev-haunt','hall-fork','hall-fork','spine');const shown=Spatial.snapshot(r.rt,'a').lastResult;assert.equal(shown.nodeRole,'mouth');assert.equal(r.state.monsters['dev-haunt'].nodeRole,'hall-fork');assert.equal(shown.nextNode,'spine');return{observation:'D136_CURRENTNESS_REQUIRES_CLEANUP_TICK',oldPredictionReappears:true,currentOrigin:'hall-fork',storedOrigin:'mouth',conditionalOnTickNotCalled:true};});
console.log(JSON.stringify(results,null,2));
