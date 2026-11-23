'use strict';
// Server-only bridge: selection/casts are transient, completed uses belong to R.
const R=require('./dracula-mirror-ritual.cjs');
const pending=new WeakMap(),guards=new WeakMap();
const fail=()=>{throw Error('Dracula mirror interaction unavailable');};
const own=rt=>rt?.state?.scenarioId==='H6-01.dracula'&&rt.state.lifecycle==='RUNNING';
const spec=rt=>({ritualId:`${rt.state.id}:mirror`,encounterId:'dracula',mirrorId:'mirror',kind:'mirror',simulated:true,roomId:rt.state.roomId,anchorRole:'spine'});
function start(rt){if(!own(rt))fail();const s=rt.state;s.monsters.dracula={id:'dracula',species:'dracula',kind:'boss',active:true,roomId:s.roomId,nodeRole:'spine',previousNode:'hall-fork',nextNode:'corner-a',targetId:null};R.setup(rt,R.createFixture(rt,spec(rt)));pending.set(rt,new Map());}
function reset(rt){R.reset(rt);pending.delete(rt);}
function observe(rt){if(!own(rt)||!pending.has(rt))return false;if(!R.observe(rt)){pending.delete(rt);return false;}for(const [id,p] of pending.get(rt)){if(p.cast&&!R.observeCrucifix(rt,p.cast))pending.get(rt).delete(id);}const view=R.snapshot(rt);if(view?.water&&view?.crucifix&&!view.completed)R.finishIfReady(rt);return true;}
function cancel(rt,id){pending.get(rt)?.delete(id);}
function selection(rt,id){return pending.get(rt)?.get(id)||null;}
function select(rt,{actorId,itemId,target}){if(!observe(rt)||target!=='dracula-mirror:mirror')fail();const s=rt.state,a=s.players[actorId],i=s.items[itemId];if(!a||a.connected!==true||a.health<=0||a.nodeRole!=='spine'||!i||i.id!==itemId||i.typeId!=='D01'||i.owner!==actorId||!a.inventory.includes(itemId)||i.uses<1||i.spent||a.sanity<20||rt.now()<i.readyAt)fail();pending.get(rt).set(actorId,{itemId});return true;}
function begin(rt,id,cmd){const p=selection(rt,id);if(!p||!observe(rt))fail();p.cast=R.beginCrucifix(rt,{actorId:id,itemId:p.itemId,mirrorId:'mirror',commandId:cmd.commandId,holdId:cmd.payload.holdId,seq:cmd.payload.seq});}
function water(rt,cmd){if(!observe(rt))fail();const p=R.prepareHolyWater(rt,{actorId:cmd.actor,itemId:cmd.payload.itemId,mirrorId:'mirror',commandId:cmd.commandId});return R.commitHolyWater(rt,p,{commandId:cmd.commandId,signature:JSON.stringify(cmd)});}
function confirm(rt,cmd){const p=selection(rt,cmd.actor);if(!p?.cast||!observe(rt))return null;const receipt=R.confirmCrucifix(rt,p.cast,{commandId:cmd.commandId,signature:JSON.stringify(cmd)});if(receipt)pending.get(rt).delete(cmd.actor);return receipt;}
function finish(rt){return R.finishIfReady(rt);}
function snapshot(rt,id){if(!own(rt)||!rt.state.players?.[id])return null;const result=R.snapshot(rt);if(!result)return null;return {...result,selected:!!selection(rt,id)};}
function exportCheckpoint(rt,savedAt){if(!own(rt))return undefined;return R.exportCheckpoint(rt,{ledger:rt.seen,savedAt});}
function validateCheckpoint(state,room,record,ledger,savedAt){const rt={state,room},f=R.createFixture(rt,spec(rt));return R.validateCheckpoint(rt,f,record,{ledger,savedAt});}
function restoreCheckpoint(rt,record,savedAt){const f=R.createFixture(rt,spec(rt));R.restoreCheckpoint(rt,f,record,{ledger:rt.seen,savedAt});pending.set(rt,new Map());}
function guard(rt,cmd,operation){const relevant=own(rt)&&(cmd.type==='use'&&cmd.payload.target==='dracula-mirror:mirror'||cmd.type==='begin'&&cmd.payload.role==='dracula-mirror-vertical'||['renew','release','confirm'].includes(cmd.type)&&selection(rt,cmd.actor));if(!relevant)return operation();const s=rt.state,room=rt.room,players=s.players,items=s.items,a=players[cmd.actor],id=cmd.type==='use'?cmd.payload.itemId:selection(rt,cmd.actor)?.itemId,i=items[id],clock=rt.now;let paid=false;const value=()=>JSON.stringify([s.id,s.generation,s.scenarioId,s.phaseId,s.lifecycle,s.roomId,s.frameId,s.roomRevision,room,a?.id,a?.connected,a?.health,a?.nodeRole,a?.inventory,i?.id,i?.typeId,i?.owner]);const resources=()=>JSON.stringify([a?.sanity,i?.uses,i?.spent,i?.readyAt]);const before=value(),stock=resources();let expected=clock;const check=()=>{if(rt.now!==expected||rt.state!==s||rt.room!==room||s.players!==players||s.items!==items||players[cmd.actor]!==a||items[id]!==i||value()!==before||!paid&&resources()!==stock)throw Error('Dracula command context changed');};const wrapped=function(...args){check();const n=clock.apply(this,args);check();return n;};rt.now=expected=wrapped;guards.set(rt,()=>{paid=true;});try{const out=operation();check();return out;}finally{guards.delete(rt);if(rt.now===wrapped)rt.now=clock;}}
function paid(rt){guards.get(rt)?.();}
module.exports={own,spec,start,reset,observe,cancel,select,selection,begin,water,confirm,finish,snapshot,exportCheckpoint,validateCheckpoint,restoreCheckpoint,guard,paid};
