'use strict';

// Source-backed action adapters for P-002 professions. These mutate only the
// caller's runtime state and intentionally make no claim about production AI.
const SPECS = Object.freeze({
  'profession-2': {1:{darkness:0.9,radius:10},2:{darkness:0.8,radius:20},3:{darkness:0.7,radius:30,reveal:true}},
  'profession-3': {1:{uses:1,seconds:10},2:{uses:2,seconds:20},3:{uses:3,seconds:30,noise:0.5}},
  'profession-7': {1:{uses:1,food:10,kind:'swarm-weakling'},2:{uses:2,food:20,kind:'normal'},3:{uses:3,food:30,kind:'any',sanity:10}},
  'profession-8': {1:{seconds:10,self:10,room:0},2:{seconds:10,self:20,room:10},3:{seconds:10,self:30,room:20}},
  'profession-9': {1:{uses:1,seconds:10},2:{uses:2,seconds:20},3:{uses:3,seconds:30,investigate:true}},
  'profession-10': {1:{bonus:10},2:{bonus:20},3:{bonus:30,uses:1,ramen:30}},
  'profession-13': {1:{multiplier:0.9,seconds:10,sanity:0},2:{multiplier:0.8,seconds:20,sanity:0},3:{multiplier:0.7,seconds:30,sanity:10}},
  'profession-25': {1:{uses:1,seconds:10},2:{uses:2,seconds:20},3:{uses:3,seconds:30,hintUses:1}}
});
const ACTIONS = new Set(['vanish','scold','rest','distract','eatRamen','silence']);
const clamp = n => Math.max(0,Math.min(100,n));
function ensure(state) {
  if (!state || typeof state !== 'object') throw Error('Runtime state required');
  state.professionActions ||= {version:1,uses:{},effects:[],rests:{},hints:{}};
  const a=state.professionActions;
  if (a.version!==1 || !a.uses || !Array.isArray(a.effects) || !a.rests || !a.hints) throw Error('Invalid profession action state');
  return a;
}
function tierSpec(professionId,tier) {
  const row=SPECS[professionId]?.[tier];
  if (!row) throw Error('Unknown or unsupported profession tier');
  return row;
}
function phaseKey(state,actorId,professionId,action) { return `${state.id||'phase'}:${actorId}:${professionId}:${action}`; }
function playerOf(state,id) { const p=state.players?.[id]; if(!p||p.id!==id||p.connected===false||p.health<=0) throw Error('Actor must be connected and living'); return p; }
function roomParticipants(state,roomId) { return Object.values(state.players||{}).filter(p=>p.connected!==false&&(p.roomId||state.roomId)===roomId); }
function emit(ctx,type,actorId,data={}) { const e={type,actorId,...data}; if(typeof ctx.emit==='function')ctx.emit(e); return e; }
function addUses(state,key,count) { const a=ensure(state); const used=a.uses[key]||0; if(used>=count)throw Error('Profession action use limit reached'); a.uses[key]=used+1; }
function monsterAt(state,id) { const m=state.monsters?.[id]; if(!m||m.id!==id||typeof m.nodeRole!=='string')throw Error('Unknown simulated monster'); return m; }
function adjacent(ctx,a,b) {
  if(typeof ctx.areAdjacent==='function')return ctx.areAdjacent(a,b)===true;
  const edges=ctx.graph?.edges||ctx.state.graph?.edges;
  return Array.isArray(edges)&&edges.some(e=>Array.isArray(e)&&((e[0]===a&&e[1]===b)||(e[0]===b&&e[1]===a)));
}
function activateProfessionAction(ctx,{actorId,professionId,tier,action,targetId}={}) {
  if(!ctx||!ctx.state)throw Error('Action context required');
  const {state}=ctx, s=tierSpec(professionId,tier), p=playerOf(state,actorId);
  if(p.classId!==professionId||(p.professionTier||1)!==tier)throw Error('Action profession and tier must match the actor profile');
  if(state.lifecycle!=='RUNNING')throw Error('Profession actions require a running phase');
  if(!ACTIONS.has(action))throw Error('Unknown profession action');
  const now=ctx.nowMs; if(!Number.isFinite(now))throw Error('Finite action clock required');
  const a=ensure(state), events=[];
  if(action==='vanish'&&professionId==='profession-3'){
    const key=phaseKey(state,actorId,professionId,action); if((a.uses[key]||0)>=s.uses)throw Error('Profession action use limit reached');
    const roomId=state.roomId; if(typeof roomId!=='string'||!roomId)throw Error('Physical room is required');
    addUses(state,key,s.uses);
    a.effects.push({kind:'vanish',actorId,roomId,startedAt:now,expiresAt:now+s.seconds*1000,noiseMultiplier:s.noise||1});
    state.worldEffects ||= {statuses:[],reveals:[],alarms:[],wards:[],lastKnownNodes:{}};
    state.worldEffects.lastKnownNodes ||= {};
    delete state.worldEffects.lastKnownNodes[actorId];
    for(const monster of Object.values(state.monsters||{})){if(monster.targetId===actorId)monster.targetId=null;if(monster.chasingActorId===actorId)monster.chasingActorId=null;}
    events.push(emit(ctx,'profession-vanished',actorId,{durationMs:s.seconds*1000}));
  } else if(action==='scold'&&professionId==='profession-7'){
    const key=phaseKey(state,actorId,professionId,action); if((a.uses[key]||0)>=s.uses)throw Error('Profession action use limit reached');
    const m=monsterAt(state,targetId), allowed=s.kind==='any'||m.kind===s.kind;
    if(!allowed)throw Error('Monster class is not eligible for this tier');
    if(typeof m.previousNode!=='string'||!adjacent(ctx,m.nodeRole,m.previousNode))throw Error('Monster previous node must be supplied and adjacent');
    const roomId=state.roomId; if(s.sanity&& (typeof roomId!=='string'||!roomId))throw Error('Physical room is required');
    addUses(state,key,s.uses); const from=m.nodeRole; m.nodeRole=m.previousNode;
    events.push(emit(ctx,'profession-scold-pushback',actorId,{monsterId:m.id,fromNode:from,toNode:m.nodeRole}));
    if(s.sanity){for(const to of roomParticipants(state,roomId))to.sanity=clamp(to.sanity+s.sanity); events.push(emit(ctx,'profession-scold-room-sanity',actorId,{roomId,amount:s.sanity}));}
  } else if(action==='rest'&&professionId==='profession-8'){
    const key=phaseKey(state,actorId,professionId,action);
    if(a.rests[actorId])throw Error('Profession rest is already active');
    const roomId=state.roomId; if(typeof roomId!=='string'||!roomId)throw Error('Physical room is required');
    a.uses[key]=(a.uses[key]||0)+1; a.rests[actorId]={actorId,roomId,startedAt:now,completeAt:now+s.seconds*1000,selfSanity:s.self,roomSanity:s.room};
    events.push(emit(ctx,'profession-rest-started',actorId,{durationMs:s.seconds*1000}));
  } else if(action==='distract'&&professionId==='profession-9'){
    const key=phaseKey(state,actorId,professionId,action); if((a.uses[key]||0)>=s.uses)throw Error('Profession action use limit reached');
    const m=monsterAt(state,targetId);
    const nodeRole=p.nodeRole; if(typeof nodeRole!=='string'||!nodeRole)throw Error('Actor phone node is required');
    addUses(state,key,s.uses); m.chasingActorId=null; m.targetId=null;
    a.effects=a.effects.filter(e=>!(e.kind==='distraction'&&e.monsterId===m.id));
    a.effects.push({kind:'distraction',actorId,monsterId:m.id,phoneNode:nodeRole,startedAt:now,expiresAt:now+s.seconds*1000,investigate:s.investigate===true});
    events.push(emit(ctx,'profession-monster-distracted',actorId,{monsterId:m.id,durationMs:s.seconds*1000}));
  } else if(action==='eatRamen'&&professionId==='profession-10'&&tier===3){
    const key=phaseKey(state,actorId,professionId,action); if((a.uses[key]||0)>=1)throw Error('Ramen ability already used this phase');
    addUses(state,key,1); p.sanity=clamp(p.sanity+s.ramen); events.push(emit(ctx,'profession-ramen-sanity',actorId,{amount:s.ramen}));
  } else if(action==='silence'&&professionId==='profession-25'){
    const key=phaseKey(state,actorId,professionId,action); if((a.uses[key]||0)>=s.uses)throw Error('Profession action use limit reached');
    const roomId=state.roomId; if(typeof roomId!=='string'||!roomId)throw Error('Physical room is required');
    addUses(state,key,s.uses); a.effects.push({kind:'silence',actorId,roomId,startedAt:now,expiresAt:now+s.seconds*1000});
    events.push(emit(ctx,'profession-room-silenced',actorId,{roomId,durationMs:s.seconds*1000}));
  } else throw Error('Action is not supported by this profession tier');
  return {events};
}
function tickProfessionActions(ctx,nowMs) {
  if(!ctx?.state||!Number.isFinite(nowMs))throw Error('Runtime state and finite clock required');
  const {state}=ctx,a=ensure(state),events=[];
  if(state.lifecycle!=='RUNNING'){clearTemporaryProfessionActions(state);return events;}
  for(const e of a.effects)if(e.expiresAt<=nowMs&&e.kind==='distraction'&&e.investigate){const m=state.monsters?.[e.monsterId];if(m)m.nextNode=e.phoneNode;events.push(emit(ctx,'profession-monster-investigates-phone',e.actorId,{monsterId:e.monsterId,nodeRole:e.phoneNode}));}
  a.effects=a.effects.filter(e=>e.expiresAt>nowMs);
  for(const [id,r] of Object.entries(a.rests)) if(r.completeAt<=nowMs){
    const p=state.players?.[id]; delete a.rests[id];
    if(!p||p.connected===false||p.health<=0||(p.roomId||state.roomId)!==r.roomId) {events.push(emit(ctx,'profession-rest-interrupted',id,{reason:'invalidated'}));continue;}
    p.sanity=clamp(p.sanity+r.selfSanity);
    // The source says "everyone", including the narrator and downed recipients.
    // Connected-only participation is the lab's explicit room-membership policy.
    for(const to of roomParticipants(state,r.roomId))to.sanity=clamp(to.sanity+r.roomSanity);
    events.push(emit(ctx,'profession-rest-completed',id,{selfSanity:r.selfSanity,roomSanity:r.roomSanity,roomId:r.roomId}));
  }
  return events;
}
function interruptProfessionActions(ctx,{actorId,reason,nowMs}={}) {
  if(!ctx?.state||typeof actorId!=='string'||!['movement','attack','damage','death','stop','reset'].includes(reason))throw Error('Invalid profession interruption');
  const a=ensure(ctx.state),r=a.rests[actorId]; if(!r)return [];
  delete a.rests[actorId]; return [emit(ctx,'profession-rest-interrupted',actorId,{reason,at:Number.isFinite(nowMs)?nowMs:null})];
}
function clearTemporaryProfessionActions(state) { const a=ensure(state); a.effects=[]; a.rests={}; }
function clearProfessionActions(state) { if(!state||typeof state!=='object')throw Error('Runtime state required'); state.professionActions={version:1,uses:{},effects:[],rests:{},hints:{}}; }
function monsterDistraction(state,monsterId,nowMs) {
  const a=ensure(state); if(!Number.isFinite(nowMs))throw Error('Finite clock required');
  return a.effects.find(e=>e.kind==='distraction'&&e.monsterId===monsterId&&e.expiresAt>nowMs)||null;
}
function roomNoiseSilenced(ctx,roomId,nowMs) {
  if(!ctx?.state||typeof roomId!=='string'||!Number.isFinite(nowMs))throw Error('Invalid room silence query');
  return ensure(ctx.state).effects.some(e=>e.kind==='silence'&&e.roomId===roomId&&e.expiresAt>nowMs);
}
function darknessSanityMultiplier(professionId,tier,cause) { const s=tierSpec(professionId,tier); return professionId==='profession-2'&&cause==='darkness'?s.darkness:1; }
function isDarkAnchorVisible({professionId,tier,room,viewerRole,anchorRole,viewerPosition,anchorPosition,inDarkness,hasFlashlight}={}) {
  const s=tierSpec(professionId,tier); if(professionId!=='profession-2')return false;
  if(inDarkness!==true||hasFlashlight===true)return false;
  if(!room||typeof viewerRole!=='string'||typeof anchorRole!=='string')return false;
  let v=viewerPosition,a=anchorPosition;
  if(!v||!a){try{const {resolvePlacement}=require('../contract.cjs');const vr=resolvePlacement(room,viewerRole),ar=resolvePlacement(room,anchorRole);if(!vr.ok||!ar.ok)return false;v=vr.position;a=ar.position;}catch{return false;}}
  if(!Array.isArray(v)||v.length!==3||!Array.isArray(a)||a.length!==3||![...v,...a].every(Number.isFinite))return false;
  return Math.hypot(v[0]-a[0],v[1]-a[1],v[2]-a[2])<=s.radius;
}
function modifyGenericItemRestoration({professionId,tier,itemTags,base}={}) {
  const s=tierSpec(professionId,tier); if(!Array.isArray(itemTags)||!base||typeof base!=='object')throw Error('Item restoration input required');
  if(professionId!=='profession-10'||!itemTags.some(x=>['food','medicine','battery'].includes(x)))return {...base};
  const out={...base}; for(const k of ['health','healthDelta','sanity','sanityDelta','battery','batteryDelta'])if(Number.isFinite(out[k])&&out[k]>0)out[k]+=s.bonus; return out;
}
function foodGiftHealthBonus({professionId,tier,itemTags,recipientId,actorId}={}) {
  const s=tierSpec(professionId,tier); if(professionId!=='profession-7'||recipientId===actorId||!Array.isArray(itemTags)||!itemTags.includes('food'))return 0; return s.food;
}
function onConsumableUsed(ctx,{actorId,professionId,tier,itemTags,nowMs}={}) {
  const s=tierSpec(professionId,tier),p=playerOf(ctx.state,actorId); if(professionId!=='profession-13'||!Array.isArray(itemTags)||!itemTags.some(x=>['food','drink'].includes(x)))return {sanity:0};
  if(p.classId!==professionId||(p.professionTier||1)!==tier)throw Error('Action profession and tier must match the actor profile');
  if(!Number.isFinite(nowMs))throw Error('Finite action clock required');
  const action=ensure(ctx.state);
  action.effects=action.effects.filter(e=>!(e.kind==='channel-duration'&&e.actorId===actorId));
  action.effects.push({kind:'channel-duration',actorId,multiplier:s.multiplier,startedAt:nowMs,expiresAt:nowMs+s.seconds*1000});
  if(s.sanity)p.sanity=clamp(p.sanity+s.sanity); return {sanity:s.sanity};
}
function channelDurationMultiplier(ctx,{actorId,nowMs,actionKind}={}) {
  if(['bag-open','revive'].includes(actionKind))return 1;
  if(!ctx?.state||!Number.isFinite(nowMs))throw Error('Invalid channel duration query');
  const e=ensure(ctx.state).effects.find(x=>x.kind==='channel-duration'&&x.actorId===actorId&&x.expiresAt>nowMs); return e?.multiplier||1;
}
function isProfessionVanished(ctx,{actorId,nowMs}={}) {
  if(!ctx?.state||typeof actorId!=='string'||!Number.isFinite(nowMs))throw Error('Invalid vanish query');
  return ensure(ctx.state).effects.some(e=>e.kind==='vanish'&&e.actorId===actorId&&e.expiresAt>nowMs);
}
function vanishedNoiseRadiusMultiplier(ctx,{actorId,nowMs}={}) {
  if(!isProfessionVanished(ctx,{actorId,nowMs}))return 1;
  return ensure(ctx.state).effects.find(e=>e.kind==='vanish'&&e.actorId===actorId&&e.expiresAt>nowMs)?.noiseMultiplier||1;
}
function revealsAllAnchorLocations(professionId,tier) { const s=tierSpec(professionId,tier); return professionId==='profession-2'&&s.reveal===true; }
function clearHintUse(state,actorId) { ensure(state).hints[actorId]=true; }
module.exports={createProfessionActionState:state=>{ensure(state);return state.professionActions;},activateProfessionAction,tickProfessionActions,interruptProfessionActions,clearTemporaryProfessionActions,clearProfessionActions,monsterDistraction,roomNoiseSilenced,darknessSanityMultiplier,isDarkAnchorVisible,revealsAllAnchorLocations,modifyGenericItemRestoration,foodGiftHealthBonus,onConsumableUsed,channelDurationMultiplier,isProfessionVanished,vanishedNoiseRadiusMultiplier,clearHintUse};
