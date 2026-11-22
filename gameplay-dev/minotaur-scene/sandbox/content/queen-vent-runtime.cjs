'use strict';
// Trusted runtime adapter. No client receives the opaque Q receipt.
// apply is the entire paid transaction; caller records command signature before
// events, snapshots or responses. observe brackets all trusted mutations/ticks.
// confirm persists only Queen seal outcome and returns an event descriptor.
const Q=require('./queen-vent-ward.cjs');
const Fixture=require('./queen-vent-context.cjs');
const pending=new WeakMap();
const roles=Object.freeze({'vent-seal':'mouth','queen-door':'tribute-door'});
const fail=s=>{throw Error(s);};
function fixtureForRoom(room){return Fixture.fixtureForRoom(room)?.fixtureId??null;}
function queen(rt){const s=rt?.state,w=s?.extensions?.webHaunts,fixture=fixtureForRoom(rt?.room);return typeof fixture==='string'&& s?.lifecycle==='RUNNING'&&s.scenarioId==='H3-01.the-queen'&&w?.schema==='web-haunt-state/1'&&w.scenarioId===s.scenarioId&&w.branch==='MULTIPLAYER_QUEEN'&&w.status==='ACTIVE'&&w.phase===1&&w.ventSealCompleted===false&&s.extensions.webHauntFixtureId===fixture&&w.fixtureId===s.extensions.webHauntFixtureId&&s.objective?.roles?.['vent-seal']===roles['vent-seal']&&s.objective.roles['queen-door']===roles['queen-door']?w:null;}
function writableOutcome(w){const d=Object.getOwnPropertyDescriptor(w,'ventSealCompleted');return !!d&&'value'in d&&d.writable&&d.value===false;}
function apply(rt,{actorId,itemId,target}={}){const match=typeof target==='string'&&/^queen-vent:([A-Za-z0-9_-]{1,40})$/.exec(target),w=queen(rt);if(!match||!w||!writableOutcome(w)||pending.has(rt))fail('Queen vent transaction unavailable');const state=rt.state,room=rt.room,actor=state.players?.[actorId],door=state.players?.[match[1]],item=state.items?.[itemId];if(!item||!['D02','D23'].includes(item.typeId))fail('Queen requires Holy Water or Zamzam Water');const token=Q.applyWard(rt,{actorId,doorActorId:match[1],itemId});if(rt.state!==state||rt.room!==room||state.players?.[actorId]!==actor||state.players?.[match[1]]!==door||state.items?.[itemId]!==item||queen(rt)!==w){Q.reset(rt);fail('Queen payment context changed');}pending.set(rt,{token,actorId,doorActorId:match[1],itemId,sourceId:item.typeId,w});return {sourceId:item.typeId,itemId,usesRemaining:item.uses,readyAt:item.readyAt};}
function observe(rt){const a=pending.get(rt);if(!a)return false;if(!queen(rt)||!Q.observe(rt,a.token)){Q.reset(rt);pending.delete(rt);return false;}return true;}
function snapshot(rt,viewerId){const a=pending.get(rt),p=rt?.state?.players?.[viewerId];if(!a||!p||p.id!==viewerId||p.connected!==true||![a.actorId,a.doorActorId].includes(viewerId))return {active:false};return {active:observe(rt)};}
function confirm(rt,{actorId,holdId,seq}={}){const a=pending.get(rt),w=queen(rt),h=rt?.state?.objective?.holds?.[actorId];if(!a||!w||w!==a.w||actorId!==a.actorId||!writableOutcome(w)||!h||h.actor!==actorId||h.role!=='vent-seal'||h.holdId!==holdId||h.seq!==seq)return false;if(!Q.confirm(rt,a.token))return false;pending.delete(rt);if(queen(rt)!==w||!writableOutcome(w)||!Reflect.set(w,'ventSealCompleted',true))return false;return {completed:true,event:{type:'web-vent-sealed',actor:actorId,data:{durationMs:5000,roomId:rt.state.roomId,nodeRole:'mouth',simulated:true}}};}
function reset(rt){pending.delete(rt);Q.reset(rt);return true;}
module.exports={roles,fixtureForRoom,apply,observe,snapshot,confirm,reset};
