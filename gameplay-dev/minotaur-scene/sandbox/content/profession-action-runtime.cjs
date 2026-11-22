'use strict';

// Runtime-facing adapter. Root owns the call sites; every effect here remains
// gated by the actor's canonical professionId and selected tier.
const A=require('./profession-actions.cjs');
const C=require('./catalog.cjs');
const Programmer=require('./profession-programmer.cjs');
const Fisherman=require('./profession-fisherman.cjs');
const Spatial=require('./spatial-items.cjs');
const ACTIONS={
  'profession-3':{action:'vanish',uses:[1,2,3],targets:['self']},
  'profession-7':{action:'scold',uses:[1,2,3],targets:['monster']},
  'profession-8':{action:'rest',uses:[null,null,null],repeatable:true,targets:['self']},
  'profession-9':{action:'distract',uses:[1,2,3],targets:['monster']},
  'profession-10':{action:'eatRamen',uses:[0,0,1],targets:['self'],minTier:3},
  'profession-25':{action:'silence',uses:[1,2,3],targets:['self']}
};
function profile(p){return {id:p?.classId,tier:p?.professionTier||1};}
function tagsFor(type){return Array.isArray(type?.tags)?type.tags:(C.itemDefinition(type?.id||type?.typeId)?.tags||[]);}
function emit(rt,events){for(const e of events||[])rt.event(e.type,e.actorId,Object.fromEntries(Object.entries(e).filter(([k])=>!['type','actorId'].includes(k))));}
function context(rt){
  if(!rt?.state||typeof rt.now!=='function')throw Error('Runtime with state and injected clock required');
  const nowMs=rt.now(); if(!Number.isFinite(nowMs))throw Error('Runtime clock must be finite');
  return {state:rt.state,room:rt.room,graph:rt.room?.graph,nowMs,areAdjacent:(a,b)=>rt.room?.graph?.edges?.some(e=>(e[0]===a&&e[1]===b)||(e[0]===b&&e[1]===a))===true};
}
function setup(rt){A.clearProfessionActions(rt.state);if(Object.values(rt.state.players).some(p=>p.classId==='profession-38'))Fisherman.reset(rt.state);return rt.state.professionActions;}
function tick(rt){const ctx=context(rt),events=A.tickProfessionActions(ctx,ctx.nowMs);Spatial.tick(rt);emit(rt,events);}
function temporaryClear(rt){A.clearTemporaryProfessionActions(rt.state);if(rt.state.professionFisherman)Fisherman.temporaryClear(rt.state);}
function fishermanContext(rt,nowMs=rt.now(),publish=false){const state=rt.state,data=state.professionFisherman;return {get state(){return rt.state;},nowMs,...(publish?{emit:event=>{if(rt.state===state&&state.professionFisherman===data)emit(rt,[event]);}}:{})};}
function interruptFisherman(rt,id,reason,nowMs){if(rt.state.professionFisherman)emit(rt,Fisherman.interrupt(fishermanContext(rt,nowMs),id,reason));}
function tickFisherman(rt,nowMs=rt.now()){
  const state=rt.state,data=state.professionFisherman;if(!data)return;
  for(const id of Object.keys(data.rests)){
    if(rt.state!==state||state.professionFisherman!==data)return;
    if(rt.webActive()&&state.extensions.webHaunts.participants?.[id]?.status!=='FREE')interruptFisherman(rt,id,'action',nowMs);
  }
  if(rt.state!==state||state.professionFisherman!==data)return;
  // Stream events while the module can still revalidate after each callback.
  Fisherman.tick(fishermanContext(rt,nowMs,true),nowMs);
}
function fishermanSnapshot(rt,id){const result=Fisherman.snapshot(fishermanContext(rt),id);if(rt.webActive()&&rt.state.extensions.webHaunts.participants?.[id]?.status!=='FREE'){result.available=false;result.active=false;result.remainingMs=null;}return result;}
function interrupt(rt,id,reason){const ctx=context(rt);interruptFisherman(rt,id,reason,ctx.nowMs);emit(rt,A.interruptProfessionActions(ctx,{actorId:id,reason,nowMs:ctx.nowMs}));}
function abilitySpec(p){
  const {id,tier}=profile(p);if(id==='profession-38'&&[1,2].includes(tier))return {action:'fisherman-rest',uses:1,targets:['self'],tier,effect:`Stand still and quiet for 10s to restore ${tier===1?10:20} Sanity, once per round. In-app actions simulate stillness and quiet.`};const d=ACTIONS[id]; if(!d||tier<1||tier>3||(d.minTier&&tier<d.minTier))return null;
  return {action:d.action,uses:d.uses[tier-1],...(d.repeatable?{repeatable:true}:{}),targets:[...d.targets],tier};
}
function ability(rt,id,target,onCommitted){
  const p=rt.actionPlayer(id),{id:professionId,tier}=profile(p),spec=abilitySpec(p);
  if(!spec)throw Error('Profession action is not implemented');
  const targetText=typeof target==='string'?target:'';
  let targetId;
  if(spec.targets.includes('self')){if(targetText!=='self')throw Error('Invalid profession action target');}
  else if(spec.targets.includes('monster')){if(!targetText.startsWith('monster:')||targetText.length<=8)throw Error('Target must be monster:<id>');targetId=targetText.slice(8);}
  if(spec.action==='fisherman-rest'){const result=Fisherman.begin(fishermanContext(rt),id);onCommitted?.();emit(rt,[result.event]);return rt.snapshot();}
  const ctx=context(rt),result=A.activateProfessionAction(ctx,{actorId:id,professionId,tier,action:spec.action,targetId}); Spatial.tick(rt);emit(rt,result.events); return rt.snapshot();
}
function modifySanityDamage(rt,p,amount,cause){
  if(!Number.isFinite(amount)||amount<0)throw Error('Sanity damage must be a nonnegative number');
  const {id,tier}=profile(p);if(id==='profession-56')return Programmer.modifySanityDamage({actor:p,amount,cause});return id==='profession-2'?amount*A.darknessSanityMultiplier(id,tier,cause):amount;
}
function modifyItemRestoration(rt,actor,recipient,type,base){
  const {id,tier}=profile(actor),tags=tagsFor(type);let out={...base};
  if(id==='profession-10')out=A.modifyGenericItemRestoration({professionId:id,tier,itemTags:tags,base:out});
  if(id==='profession-7'&&actor?.id!==recipient?.id&&tags.includes('food')){
    const bonus=A.foodGiftHealthBonus({professionId:id,tier,itemTags:tags,actorId:actor?.id,recipientId:recipient?.id});
    const key=Number.isFinite(out.healthDelta)?'healthDelta':Number.isFinite(out.health)?'health':null;
    if(key&&out[key]>0)out[key]+=bonus;
  }
  return out;
}
function afterItemUse(rt,actor,type){
  const {id,tier}=profile(actor);if(id!=='profession-13')return;
  const ctx=context(rt),result=A.onConsumableUsed(ctx,{actorId:actor.id,professionId:id,tier,itemTags:tagsFor(type),nowMs:ctx.nowMs});
  if(result.sanity)rt.event('profession-barista-sanity',actor.id,{amount:result.sanity});
}
function duration(rt,p,base,actionKind){
  if(!Number.isFinite(base)||base<0)throw Error('Duration must be a nonnegative number');
  const ctx=context(rt),multiplier=A.channelDurationMultiplier(ctx,{actorId:p.id,nowMs:ctx.nowMs,actionKind});
  return base*multiplier;
}
function movementNoiseMultiplier(rt,id){const p=rt.player(id),{id:professionId,tier}=profile(p),ctx=context(rt);return A.vanishedNoiseRadiusMultiplier(ctx,{actorId:id,nowMs:ctx.nowMs});}
function targetable(rt,id){const ctx=context(rt);return !A.isProfessionVanished(ctx,{actorId:id,nowMs:ctx.nowMs});}
function snapshot(rt,p){
  const a=A.createProfessionActionState(rt.state),id=p.id,nowMs=rt.now();
  const nightOwl=p.classId==='profession-2',tier=p.professionTier||1;
  const visibleDarkAnchors=nightOwl?C.roles.filter(anchorRole=>A.isDarkAnchorVisible({professionId:p.classId,tier,room:rt.room,viewerRole:p.nodeRole,anchorRole,inDarkness:rt.state.worldEffectsDev?.darkness,hasFlashlight:require('./world-effects.cjs').hasLight(rt,id)})):[];
  return {vanished:A.isProfessionVanished({state:rt.state},{actorId:id,nowMs}),resting:Boolean(a.rests[id]),roomSilenced:A.roomNoiseSilenced({state:rt.state},rt.state.roomId,nowMs),visibleDarkAnchors,mapAnchorRoles:nightOwl&&A.revealsAllAnchorLocations(p.classId,tier)?[...C.roles]:[],abilityUses:Object.fromEntries(Object.entries(a.uses).filter(([k])=>k.includes(`:${id}:`)))};
}
module.exports={setup,tick,tickFisherman,interruptFisherman,fishermanSnapshot,temporaryClear,interrupt,abilitySpec,ability,modifySanityDamage,modifyItemRestoration,afterItemUse,duration,movementNoiseMultiplier,targetable,snapshot};
