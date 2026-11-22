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

const root = path.resolve(__dirname, '../../..');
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
probe('canonical graph/frame/revision and conflicting actor aliases reject without charge',()=>{for(const kind of ['graph','frame','revision','alias']){const r=rig();if(kind==='graph'){r.rt.room=structuredClone(r.rt.room);r.rt.room.graph.edges.push(['hall','mouth']);r.state.monsters['dev-haunt'].nodeRole='hall';r.state.monsters['dev-haunt'].nextNode='mouth';}if(kind==='frame')r.state.frameId='wrong';if(kind==='revision')r.state.roomRevision++;if(kind==='alias'){r.state.players.a.roomId=r.state.roomId;r.state.players.a.physicalRoomId='foreign';}assert.throws(()=>Spatial.use(r.rt,{actorId:'a',itemId:'notebook',target:'monster:dev-haunt'}));assert.equal(r.state.players.a.sanity,100);assert.equal(r.state.items.notebook.uses,1);assert.equal(Spatial.snapshot(r.rt,'a').lastResult,null);}return{resolved:['I007-GRAPH-CONTEXT','I007-ACTOR-ROOM-ALIASES'],cases:4};});
probe('colon run identity commits valid once-per-haunt state',()=>{const r=rig();r.state.extensions.campaign.runId='run:with:colons';assert.equal(Spatial.reset(r.rt),true);Spatial.use(r.rt,{actorId:'a',itemId:'notebook',target:'monster:dev-haunt'});assert.equal(r.state.players.a.sanity,85);assert.equal(Spatial.validateState(r.rt),true);assert.equal(Spatial.snapshot(r.rt,'a').lastResult.nextNode,'spine');addCopy(r.state,'copy','D136');assert.throws(()=>Spatial.use(r.rt,{actorId:'a',itemId:'copy',target:'monster:dev-haunt'}),/already used/);return{resolved:'I007-ONCE-KEY-IDENTITY',onceEnforced:true};});
probe('all future result timestamps and negative timed timestamps reject pure validation',()=>{for(const sourceId of ['D136','D153','D170'])for(const change of ['future','negative']){const r=rig(),id=sourceId==='D136'?'notebook':sourceId==='D153'?'heli':'ticker';if(sourceId==='D170')World.stimulus(r.rt,'a','monster-target',{targetId:'b'});Spatial.use(r.rt,{actorId:'a',itemId:id,target:sourceId==='D170'?'current-hunt':'monster:dev-haunt'});const data=structuredClone(r.state.spatialItemsI007),result=sourceId==='D170'?data.partyResult:data.privateResults.a;result.at=change==='future'?50000:-1000;if(sourceId!=='D136')result.expiresAt=result.at+(sourceId==='D153'?8000:10000);const before=JSON.stringify(r.state);assert.equal(Spatial.validateState(r.rt,data),false);assert.equal(JSON.stringify(r.state),before);}return{resolved:'I007-CHECKPOINT-TIME',cases:6,noMutation:true};});
probe('D136 result without consumed counter rejects second copy instead of charging',()=>{const r=rig();Spatial.use(r.rt,{actorId:'a',itemId:'notebook',target:'monster:dev-haunt'});r.state.spatialItemsI007.oncePerHaunt={};assert.equal(Spatial.validateState(r.rt),false);addCopy(r.state,'copy','D136');assert.throws(()=>Spatial.use(r.rt,{actorId:'a',itemId:'copy',target:'monster:dev-haunt'}),/Invalid spatial item/);assert.equal(r.state.players.a.sanity,85);assert.equal(r.state.items.copy.uses,1);return{resolved:'I007-CHECKPOINT-ONCE-CONSISTENCY',noSecondCharge:true};});
probe('source counters, STOP and adapter-only wards retain their intended boundaries',()=>{const r=rig();Spatial.use(r.rt,{actorId:'a',itemId:'notebook',target:'monster:dev-haunt'});r.state.extensions.campaign.phaseId='phase2';Spatial.reset(r.rt);addCopy(r.state,'copy','D136');assert.throws(()=>Spatial.prepare(r.rt,{actorId:'a',itemId:'copy',target:'monster:dev-haunt'}),/already used/);r.state.lifecycle='STOPPED';assert.equal(Spatial.snapshot(r.rt,'a').lastResult,null);for(const [id,ms]of [['D208',30000],['D212',20000]]){const w=Spatial.wardDefinition(id);assert.equal(w.durationMs,ms);assert.equal(w.sanityCost,10);assert.equal(w.uses,2);assert.equal(w.cooldownMs,30000);assert.equal(WorldEffects.validateWorldEffectDefinition(w),true);}return{phaseResetKeepsOnce:true,terminalNoRead:true,wardDefinitionsOnly:true};});
probe('required immediate cleanup after every accepted crossing permanently invalidates old D136 result',()=>{for(const room of layouts){const r=rig(structuredClone(room));Spatial.use(r.rt,{actorId:'a',itemId:'notebook',target:'monster:dev-haunt'});const route=[['spine','hall-fork'],['hall-fork','spine'],['spine','mouth'],['mouth','spine']];for(const [node,next]of route){World.crossMonster(r.rt,'dev-haunt',node,node,next);Spatial.tick(r.rt);assert.equal(Spatial.snapshot(r.rt,'a').lastResult,null);}assert.equal(r.state.monsters['dev-haunt'].nodeRole,'mouth');assert.equal(r.state.monsters['dev-haunt'].nextNode,'spine');assert.equal(Spatial.snapshot(r.rt,'a').uses.D136.used,1);}return{bothRooms:true,sourceOriginIntentReturnDoesNotResurrect:true,requiresRootMutationTickWiring:true};});
probe('pure valid/invalid validation never contaminates operational clock; absolute clone expiry preserved',()=>{for(const valid of [true,false]){const r=rig();Spatial.use(r.rt,{actorId:'a',itemId:'notebook',target:'monster:dev-haunt'});const saved=structuredClone(r.state.spatialItemsI007);if(!valid)saved.version=999;r.setTime(12000);const before=JSON.stringify(r.state);assert.equal(Spatial.validateState(r.rt,saved),valid);assert.equal(JSON.stringify(r.state),before);r.setTime(11000);assert.equal(Spatial.snapshot(r.rt,'a').lastResult.nextNode,'spine');}for(const room of layouts){const original=rig(structuredClone(room));Spatial.use(original.rt,{actorId:'a',itemId:'heli',target:'monster:dev-haunt'});const restored=rig(structuredClone(room));restored.rt.state=structuredClone(original.state);restored.setTime(5000);assert.equal(Spatial.validateState(restored.rt),true);assert.equal(Spatial.setup(restored.rt),true);assert.equal(Spatial.snapshot(restored.rt,'a').lastResult.expiresAt,9000);restored.setTime(9000);assert.equal(Spatial.snapshot(restored.rt,'a').lastResult,null);}return{pureValidInvalid:true,absoluteExpiry9000:true,bothRoomClones:true};});

probe('same-haunt scenario/phase resets retain once stock, clear private displays and revoke plans',()=>{
 for(const room of layouts){const r=rig(structuredClone(room));Spatial.use(r.rt,{actorId:'a',itemId:'notebook',target:'monster:dev-haunt'});const oldPlan=Spatial.prepare(r.rt,{actorId:'a',itemId:'heli',target:'monster:dev-haunt'});addCopy(r.state,'copy','D136');
 for(const [scenario,phase] of [['H3-03.the-moult','second'],['H3-02.no-more-hiding','third'],['H6-02.light-ritual','fourth']]){r.state.scenarioId=scenario;r.state.extensions.campaign.phaseId=phase;assert.equal(Spatial.reset(r.rt),true);assert.equal(Spatial.snapshot(r.rt,'a').uses.D136.used,1);assert.equal(Spatial.snapshot(r.rt,'a').lastResult,null);assert.equal(Spatial.snapshot(r.rt,'a').partyResult,null);assert.equal(Spatial.validateState(r.rt),true);assert.throws(()=>Spatial.use(r.rt,{actorId:'a',itemId:'copy',target:'monster:dev-haunt'}),/already used/);assert.equal(r.state.players.a.sanity,85);assert.equal(r.state.items.copy.uses,1);}
 assert.throws(()=>Spatial.apply(r.rt,oldPlan));assert.equal(r.state.items.heli.uses,2);
 const saved=structuredClone(r.rt.state);const restored=rig(structuredClone(room));restored.rt.state=saved;assert.equal(Spatial.validateState(restored.rt),true);assert.equal(Spatial.setup(restored.rt),true);assert.equal(Spatial.reset(restored.rt),true);assert.equal(Spatial.snapshot(restored.rt,'a').uses.D136.used,1);assert.throws(()=>Spatial.use(restored.rt,{actorId:'a',itemId:'copy',target:'monster:dev-haunt'}),/already used/);assert.equal(restored.rt.state.players.a.sanity,85);
 }
 return{resolved:'I007-ONCE-RESET-SCENARIO',bothRooms:true,scenarioTransitions:6,privateCleared:true,oldPlanRevoked:true,restoredBudgetPreserved:true,noSecondCharge:true};
});
probe('fresh haunt/session/room/generation clear old stock and independent actors keep their own budget',()=>{
 for(const room of layouts)for(const fresh of ['haunt','session','room','generation']){const r=rig(structuredClone(room));Spatial.use(r.rt,{actorId:'a',itemId:'notebook',target:'monster:dev-haunt'});const plan=Spatial.prepare(r.rt,{actorId:'a',itemId:'heli',target:'monster:dev-haunt'});addCopy(r.state,'copy','D136');
 if(fresh==='haunt'){r.state.extensions.campaign.runId='fresh-haunt';r.state.extensions.campaign.phaseId='fresh-phase';}
 if(fresh==='session')r.state.id='new-session';if(fresh==='generation')r.state.generation++;
 if(fresh==='room'){const next=structuredClone(layouts.find(x=>x.roomId!==room.roomId));r.rt.room=next;r.state.roomId=next.roomId;r.state.frameId=next.frameId;r.state.roomRevision=next.revision;}
 assert.equal(Spatial.reset(r.rt),true);assert.equal(Spatial.snapshot(r.rt,'a').uses.D136.used,0);assert.equal(Spatial.snapshot(r.rt,'a').lastResult,null);assert.throws(()=>Spatial.apply(r.rt,plan));Spatial.use(r.rt,{actorId:'a',itemId:'copy',target:'monster:dev-haunt'});assert.equal(r.state.players.a.sanity,70);assert.equal(Spatial.snapshot(r.rt,'a').uses.D136.used,1);
 }
 const r=rig();Spatial.use(r.rt,{actorId:'a',itemId:'notebook',target:'monster:dev-haunt'});addCopy(r.state,'b-copy','D136','b');Spatial.use(r.rt,{actorId:'b',itemId:'b-copy',target:'monster:dev-haunt'});assert.equal(r.state.players.a.sanity,85);assert.equal(r.state.players.b.sanity,85);return{freshContexts:8,perActor:true};
});
probe('source UTF8 file and all13 row hashes remain exact; inaccessible viewers receive no result',()=>{
 const repo=path.resolve(__dirname,'../../..'),sha=x=>crypto.createHash('sha256').update(x).digest('hex');
 for(const src of Object.values(Spatial.DATA.sources))assert.equal(sha(fs.readFileSync(path.join(repo,src.path))),src.sha256);
 for(const row of Spatial.DATA.items){const line=fs.readFileSync(path.join(repo,row.source.file),'utf8').split(/\r?\n/)[row.source.line-1];assert.equal(sha(Buffer.from(line)),row.source.rowSha256);}
 const r=rig();Spatial.use(r.rt,{actorId:'a',itemId:'heli',target:'monster:dev-haunt'});World.stimulus(r.rt,'a','monster-target',{targetId:'b'});Spatial.use(r.rt,{actorId:'a',itemId:'ticker',target:'current-hunt'});
 for(const who of [null,undefined,'missing']){const view=Spatial.snapshot(r.rt,who);assert.equal(view.lastResult,null);assert.equal(view.partyResult,null)}
 r.state.players.a.connected=false;assert.equal(Spatial.snapshot(r.rt,'a').lastResult,null);assert.equal(Spatial.snapshot(r.rt,'a').partyResult,null);r.state.players.a.connected=true;r.state.players.a.physicalRoomId='foreign';assert.equal(Spatial.snapshot(r.rt,'a').lastResult,null);return{rowHashes:13,anonymousDisconnectedForeignHidden:true};
});
console.log(JSON.stringify(results,null,2));
