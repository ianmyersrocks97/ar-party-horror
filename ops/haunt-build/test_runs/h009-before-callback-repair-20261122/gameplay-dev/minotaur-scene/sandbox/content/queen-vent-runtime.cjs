'use strict';
// Trusted runtime adapter. No client receives the opaque Q receipt.
// apply is the entire paid transaction; caller records command signature before
// events, snapshots or responses. observe brackets all trusted mutations/ticks.
// confirm persists only Queen seal outcome and returns an event descriptor.
const Q=require('./queen-vent-ward.cjs');
const {layouts}=require('../contract.cjs');
const {devFixtures}=require('./web-haunt-definitions.json');
const pending=new WeakMap();
const roles=Object.freeze({'vent-seal':'mouth','queen-door':'tribute-door'});
const roomById=new Map(layouts.map(r=>[r.roomId,{schemaVersion:r.schemaVersion,frameId:r.frameId,graph:JSON.stringify(r.graph),placements:JSON.stringify(r.placements)}]));
const fail=s=>{throw Error(s);};
function fixtureForRoom(room){const a=roomById.get(room?.roomId),f=devFixtures.find(x=>x.roomId===room?.roomId&&x.fixtureOnly===true&&x.simulated===true);let graph,placements;try{graph=JSON.stringify(room?.graph);placements=JSON.stringify(room?.placements);}catch{return null;}if(!a||!f||room.schemaVersion!==a.schemaVersion||room.frameId!==a.frameId||!Number.isSafeInteger(room.revision)||room.revision<0||graph!==a.graph||placements!==a.placements)return null;for(const node of ['hall','hall-fork','tribute-door','spine','corner-a','corner-b','mouth']){const found=room.anchors?.find(x=>x.id===node);if(!found||JSON.stringify(found.position)!==JSON.stringify(f.nodes[node])||room.placements?.[node]!==node)return null;}return f.fixtureId;}
function queen(rt){const s=rt?.state,w=s?.extensions?.webHaunts,fixture=fixtureForRoom(rt?.room);return typeof fixture==='string'&& s?.lifecycle==='RUNNING'&&s.scenarioId==='H3-01.the-queen'&&w?.schema==='web-haunt-state/1'&&w.scenarioId===s.scenarioId&&w.branch==='MULTIPLAYER_QUEEN'&&w.status==='ACTIVE'&&w.phase===1&&w.ventSealCompleted===false&&s.extensions.webHauntFixtureId===fixture&&w.fixtureId===s.extensions.webHauntFixtureId&&s.objective?.roles?.['vent-seal']===roles['vent-seal']&&s.objective.roles['queen-door']===roles['queen-door']?w:null;}
function writableOutcome(w){const d=Object.getOwnPropertyDescriptor(w,'ventSealCompleted');return !!d&&'value'in d&&d.writable&&d.value===false;}
function apply(rt,{actorId,itemId,target}={}){const match=typeof target==='string'&&/^queen-vent:([A-Za-z0-9_-]{1,40})$/.exec(target),w=queen(rt);if(!match||!w||!writableOutcome(w)||pending.has(rt))fail('Queen vent transaction unavailable');const item=rt.state.items?.[itemId];if(!item||!['D02','D23'].includes(item.typeId))fail('Queen requires Holy Water or Zamzam Water');const token=Q.applyWard(rt,{actorId,doorActorId:match[1],itemId});pending.set(rt,{token,actorId,doorActorId:match[1],itemId,sourceId:item.typeId,w});return {sourceId:item.typeId,itemId,usesRemaining:item.uses,readyAt:item.readyAt};}
function observe(rt){const a=pending.get(rt);if(!a)return false;if(!queen(rt)||!Q.observe(rt,a.token)){Q.reset(rt);pending.delete(rt);return false;}return true;}
function snapshot(rt,viewerId){const a=pending.get(rt),p=rt?.state?.players?.[viewerId];if(!a||!p||p.id!==viewerId||p.connected!==true||![a.actorId,a.doorActorId].includes(viewerId))return {active:false};return {active:observe(rt)};}
function confirm(rt,{actorId,holdId,seq}={}){const a=pending.get(rt),w=queen(rt),h=rt?.state?.objective?.holds?.[actorId];if(!a||!w||w!==a.w||actorId!==a.actorId||!writableOutcome(w)||!h||h.actor!==actorId||h.role!=='vent-seal'||h.holdId!==holdId||h.seq!==seq)return false;if(!Q.confirm(rt,a.token))return false;pending.delete(rt);if(queen(rt)!==w||!writableOutcome(w)||!Reflect.set(w,'ventSealCompleted',true))return false;return {completed:true,event:{type:'web-vent-sealed',actor:actorId,data:{durationMs:5000,roomId:rt.state.roomId,nodeRole:'mouth',simulated:true}}};}
function reset(rt){pending.delete(rt);Q.reset(rt);return true;}
module.exports={roles,fixtureForRoom,apply,observe,snapshot,confirm,reset};
