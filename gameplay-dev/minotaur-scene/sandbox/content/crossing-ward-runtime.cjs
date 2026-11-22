'use strict';
// Bind an incoming use before the first tick/clock; the isolated module retains
// the actual runtime identity. Observers run only after payment is in the ledger.
const contexts=new WeakMap(),active=new WeakMap(),serial=JSON.stringify;
function capture(rt,actorId,itemId,target){
 if(!['D203','D259'].includes(rt?.state?.items?.[itemId]?.typeId))return null;
 const prior=active.get(rt);if(prior){contexts.get(prior).check();return prior;}
 const state=rt.state,room=rt.room,players=state.players,items=state.items,actor=players?.[actorId],item=items?.[itemId];
 const authority=()=>serial({id:state.id,generation:state.generation,lifecycle:state.lifecycle,scenarioId:state.scenarioId,roomId:state.roomId,physicalRoomId:state.physicalRoomId,frameId:state.frameId,roomRevision:state.roomRevision,phaseId:state.phaseId,campaign:state.extensions?.campaign??state.campaign,room});
 const eligibility=()=>serial({id:actor?.id,connected:actor?.connected,health:actor?.health,nodeRole:actor?.nodeRole,roomId:actor?.roomId,physicalRoomId:actor?.physicalRoomId,inventory:actor?.inventory,web:state.extensions?.webHaunts&&{scenarioId:state.extensions.webHaunts.scenarioId,status:state.extensions.webHaunts.status,actor:state.extensions.webHaunts.participants?.[actorId]?.status},item:{id:item?.id,typeId:item?.typeId,owner:item?.owner}});
 const resources=()=>serial([actor?.sanity,item?.uses,item?.spent,item?.readyAt]);
 const bound=authority(),eligible=eligibility(),before=resources(),token=Object.freeze({});let paid=false,invalid=false;
 const ctx={rt,actorId,itemId,target,clock:rt.now,markPaid(){paid=true;},check(){
  if(invalid||rt.now!==this.clock||rt.state!==state||rt.room!==room||state.players!==players||state.items!==items||players?.[actorId]!==actor||items?.[itemId]!==item||authority()!==bound||eligibility()!==eligible||!paid&&resources()!==before){invalid=true;throw Error('Crossing ward use context changed');}
 }};contexts.set(token,ctx);return token;
}
function run(rt,token,operation){
 if(!token)return operation();const ctx=contexts.get(token);if(!ctx||ctx.rt!==rt)throw Error('Invalid crossing ward context');ctx.check();
 if(active.get(rt)===token)return operation();
 const clock=rt.now,previous=active.get(rt),guard=function(...args){ctx.check();const value=clock.apply(this,args);ctx.check();return value;};
 rt.now=guard;ctx.clock=guard;active.set(rt,token);
 try{const out=operation();ctx.check();return out;}finally{if(rt.now===guard)rt.now=clock;ctx.clock=clock;if(previous)active.set(rt,previous);else active.delete(rt);}
}
function apply(rt,request,onCommitted){
 const token=active.get(rt)||capture(rt,request.actorId,request.itemId,request.target);
 return run(rt,token,()=>{const ctx=contexts.get(token);if(!ctx||ctx.actorId!==request.actorId||ctx.itemId!==request.itemId||ctx.target!==request.target)throw Error('Crossing ward request changed');ctx.check();
  const result=require('./crossing-ward-items.cjs').use(rt,request);ctx.markPaid();ctx.check();onCommitted?.();ctx.check();
  const e=result.event;rt.event(e.type,e.actorId,e.data);ctx.check();return result;
 });
}
module.exports={capture,run,apply};
