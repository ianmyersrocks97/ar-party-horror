'use strict';

const fs = require('node:fs');
const path = require('node:path');
const Professions = require('./professions.cjs');
const { currentPhaseId } = require('./phase-identity.cjs');
const DATA = JSON.parse(fs.readFileSync(path.join(__dirname, 'status-cleanse-items.json'), 'utf8').replace(/^\uFEFF/, ''));
const ITEMS = new Map(DATA.items.map(row => [row.id, Object.freeze(row)]));
const IMPLEMENTED = new Set(DATA.items.filter(row => row.implemented).map(row => row.id));
const STATUS_TYPES = new Set(['curse','fear','panic','fake-noise','fire','fog','fake-view','garbled-director-message','poison','infection','rot','possession','whisper','taunt']);
const MIND_TYPES = new Set(['possession','whisper','taunt']);
const plans = new WeakMap();
const versions = new WeakMap();
const clone = value => JSON.parse(JSON.stringify(value));
const fail = message => { throw new Error(message); };
const phaseId = rt => currentPhaseId(rt.state);
const roomId = rt => rt.state.roomId || rt.state.physicalRoomId || rt.state.id;

function validateDefinition(row) {
  if (!row || typeof row !== 'object' || typeof row.id !== 'string' || !ITEMS.has(row.id)) fail('Unknown status-cleanse item');
  const source = ITEMS.get(row.id);
  if (row.operation !== source.operation || row.status !== source.status) fail('Item does not match its source definition');
  if (!Number.isSafeInteger(row.uses) || row.uses < 1 || !Number.isFinite(row.sanityCost) || row.sanityCost < 0) fail('Invalid source item cost or uses');
  if (source.implemented && row.cooldownMs !== null && (!Number.isFinite(row.cooldownMs) || row.cooldownMs < 0)) fail('Invalid source cooldown');
  return true;
}
for (const row of DATA.items) validateDefinition(row);

function ensure(rt) {
  if (!rt?.state || typeof rt.now !== 'function' || typeof rt.event !== 'function') fail('Runtime hooks are incomplete');
  if (!rt.state.statusCleanseItems) rt.state.statusCleanseItems = { statuses: [], effects: [], knowledge: {} };
  const out = rt.state.statusCleanseItems;
  for (const key of ['statuses','effects']) if (!Array.isArray(out[key])) out[key] = [];
  if (!out.knowledge || typeof out.knowledge !== 'object' || Array.isArray(out.knowledge)) out.knowledge = {};
  return out;
}
function requireRunning(rt) {
  if (!rt?.state || rt.state.lifecycle !== 'RUNNING') fail('Scenario is not running');
  if (typeof rt.now !== 'function' || typeof rt.event !== 'function') fail('Runtime hooks are incomplete');
}
function active(rt, effect, now=rt.now()) {
  if (effect.phaseId && effect.phaseId !== phaseId(rt)) return false;
  return !Number.isFinite(effect.expiresAt) || now < effect.expiresAt;
}
function livingActor(rt, actorId) {
  const actor = rt.state.players?.[actorId];
  if (!actor || !actor.connected || actor.health <= 0) fail('Connected living participant required');
  return actor;
}
function anchors(rt) {
  const ids = rt.state.anchorIds || rt.state.nodeRoles || rt.state.roles || [];
  return new Set(Array.isArray(ids) ? ids : []);
}
function sourceStatuses(rt) {
  const custom = rt.state.statusCleanseItems?.statuses || [];
  const world = rt.state.worldEffects?.statuses || [];
  return [...world, ...custom];
}
function isStatusActive(rt, status, now=rt.now()) {
  if (status.phaseId && status.phaseId !== phaseId(rt)) return false;
  return !Number.isFinite(status.expiresAt) || now < status.expiresAt;
}
function matches(status, { subjectType, subjectId, type, roomId: room }) {
  return status.subjectType === subjectType && status.subjectId === subjectId && status.type === type && (room === undefined || status.roomId === room || status.metadata?.roomId === room);
}
function activeStatuses(rt, query, now=rt.now()) {
  return sourceStatuses(rt).filter(status => matches(status, query) && isStatusActive(rt, status, now));
}
function fingerprint(rt, actorId, itemId, target, row) {
  const p = rt.state.players?.[actorId], item = rt.state.items?.[itemId];
  const overlay = rt.state.overlayTruth?.[target] ?? rt.state.worldEffects?.overlayTruth?.[target] ?? null;
  return JSON.stringify({ lifecycle: rt.state.lifecycle, generation: rt.state.generation, phaseId: phaseId(rt), roomId: roomId(rt),
    actor: p && { id:p.id, connected:p.connected, health:p.health, sanity:p.sanity, nodeRole:p.nodeRole },
    item: item && { id:item.id, owner:item.owner, typeId:item.typeId, uses:item.uses, spent:item.spent, readyAt:item.readyAt, worn:item.worn },
    statuses: sourceStatuses(rt), overlay, effects: rt.state.statusCleanseItems?.effects, knowledge: rt.state.statusCleanseItems?.knowledge,
    pendingMindEvents: row.id === 'D139' ? rt.state.pendingMindEvents : undefined });
}
function definitionFor(rt, itemId) {
  const item = rt.state.items?.[itemId], row = ITEMS.get(item?.typeId);
  if (!row || !IMPLEMENTED.has(row.id)) fail('No playable item effect is registered for this source ID');
  return { item, row };
}
function validateItem(rt, actorId, itemId, row, now=rt.now()) {
  const actor = livingActor(rt, actorId), item = rt.state.items?.[itemId];
  if (!item || item.owner !== actorId || item.typeId !== row.id) fail('Item not owned');
  if (item.spent || item.uses <= 0) fail('Item exhausted');
  if (now < (item.readyAt || 0)) fail('Item cooling down');
  if (actor.sanity < row.sanityCost) fail('Insufficient Sanity');
  return { actor, item };
}
function parseTarget(target) {
  if (typeof target !== 'string' || target.length > 150) fail('Invalid item target');
  const i = target.indexOf(':');
  return i < 0 ? { type: target, id: target } : { type: target.slice(0, i), id: target.slice(i + 1) };
}
function validateTarget(rt, actorId, row, target, now=rt.now()) {
  const actor = rt.state.players[actorId], parsed = parseTarget(target), phase = phaseId(rt);
  const ownAnchor = actor.nodeRole;
  if (row.id === 'D08') {
    const p = rt.state.players?.[parsed.id];
    if (parsed.type !== 'player' || !p || p.id === actorId || !p.connected || (p.roomId || roomId(rt)) !== (actor.roomId || roomId(rt)) || !activeStatuses(rt,{subjectType:'player',subjectId:p.id,type:'curse'},now).length) fail('Choose a connected teammate in your room with an active curse');
    return { type:'player', id:p.id };
  }
  if (row.id === 'D33') {
    if (target !== 'self' || !['curse','garbled-director-message'].some(type=>activeStatuses(rt,{subjectType:'player',subjectId:actorId,type},now).length)) fail('Choose yourself while you have an active curse or garbled Director message');
    return { type:'player', id:actorId };
  }
  if (row.id === 'D72' || row.id === 'D92') {
    const p = rt.state.players?.[parsed.id];
    if (parsed.type !== 'player' || !p || !p.connected || (p.roomId || roomId(rt)) !== (actor.roomId || roomId(rt)) || !activeStatuses(rt,{subjectType:'player',subjectId:p.id,type:'panic'},now).length) fail('Choose a connected panicked player in your room');
    return { type:'player', id:p.id, roomId:roomId(rt) };
  }
  if (row.id === 'D86' || row.id === 'D98') {
    if (parsed.type !== 'anchor' || !anchors(rt).has(parsed.id) || parsed.id !== ownAnchor) fail('Choose your current named anchor');
    if (row.id === 'D86' && !activeStatuses(rt,{subjectType:'anchor',subjectId:parsed.id,type:'curse'},now).length) fail('The current anchor has no active curse');
    if (row.id === 'D98') {
      const truth = rt.state.overlayTruth?.[parsed.id] ?? rt.state.worldEffects?.overlayTruth?.[parsed.id];
      if (truth === undefined || truth === null) fail('No authoritative true overlay is available for this anchor');
      if (![...activeStatuses(rt,{subjectType:'anchor',subjectId:parsed.id,type:'fog'},now),...activeStatuses(rt,{subjectType:'anchor',subjectId:parsed.id,type:'fake-view'},now)].length) fail('The anchor has no active fog or false view');
      return { type:'anchor', id:parsed.id, truth:clone(truth) };
    }
    return { type:'anchor', id:parsed.id };
  }
  if (row.id === 'D120') {
    if (parsed.type!=='status'||!['fear','panic'].includes(parsed.id)||!activeStatuses(rt,{subjectType:'player',subjectId:actorId,type:parsed.id},now).length) fail('Select one active fear or panic effect on yourself');
    return {type:'player',id:actorId,statusType:parsed.id,phaseId:phase};
  }
  if (row.id === 'D88' || row.id === 'D146') {
    if (target !== 'self') fail('This item targets its wearer');
    return { type:'player', id:actorId, phaseId:phase };
  }
  if (row.id === 'D149') {
    if (parsed.type !== 'status' || !row.allowedStatuses.includes(parsed.id) || !activeStatuses(rt,{subjectType:'player',subjectId:actorId,type:parsed.id},now).length) fail('Choose one active poison, infection, or rot on yourself');
    return { type:'player', id:actorId, statusType:parsed.id };
  }
  if (row.id === 'D179') {
    if (target !== 'room' || !activeStatuses(rt,{subjectType:'room',subjectId:roomId(rt),type:'curse'},now).length) fail('Your room has no active curse');
    return { type:'room', id:roomId(rt) };
  }
  fail('This source row has no active-use target');
}
function setup(rt) { return ensure(rt); }
function prepare(rt, { actorId, itemId, target }) {
  requireRunning(rt);
  const now=rt.now();
  const { row } = definitionFor(rt, itemId);
  const { actor } = validateItem(rt, actorId, itemId, row,now);
  const selected = validateTarget(rt, actorId, row, target,now);
  const plan = Object.freeze({ sourceId:row.id, actorId, itemId, target, selectedId:selected.id, generation:rt.state.generation, phaseId:phaseId(rt) });
  plans.set(plan,{ rt, row, selected, signature:fingerprint(rt,actorId,itemId,target,row), version:versions.get(rt)||0 });
  return plan;
}
function removeStatus(rt, status) {
  const own = rt.state.statusCleanseItems.statuses;
  const i = own.indexOf(status);
  if (i >= 0) own.splice(i,1);
  else {
    const world = rt.state.worldEffects?.statuses;
    const j = world?.indexOf(status) ?? -1;
    if (j >= 0) world.splice(j,1);
  }
}
function removeOne(rt, query, now) {
  const status = activeStatuses(rt,query,now)[0];
  if (!status) fail('Selected active status expired or changed');
  removeStatus(rt,status);
  return status.type;
}
function removeAll(rt, query, now) { const list = activeStatuses(rt,query,now); for (const item of list) removeStatus(rt,item); return list.length; }
function addEffect(rt, effect) { ensure(rt).effects.push(effect); }
function apply(rt, plan, auth, now) {
  const { row, selected } = auth, actor = rt.state.players[plan.actorId], item = rt.state.items[plan.itemId], out = ensure(rt);
  let result = { sourceId:row.id, operation:row.operation, target:plan.target };
  actor.sanity -= row.sanityCost;
  switch (row.id) {
    case 'D08': result.cleared = removeOne(rt,{subjectType:'player',subjectId:selected.id,type:'curse'},now); break;
    case 'D33': {
      const curse = activeStatuses(rt,{subjectType:'player',subjectId:actor.id,type:'curse'},now);
      result.cleared = curse.length ? removeOne(rt,{subjectType:'player',subjectId:actor.id,type:'curse'},now) : null;
      result.garbledCleared = removeAll(rt,{subjectType:'player',subjectId:actor.id,type:'garbled-director-message'},now);
      addEffect(rt,{sourceId:'D33',kind:'garbled-message-guard',subjectId:actor.id,expiresAt:now+row.durationMs}); break;
    }
    case 'D72': {
      const s = sourceStatuses(rt).filter(x=>{
        const rooms = [x.roomId, x.metadata?.roomId].filter(value=>value !== undefined);
        const explicitLocal = rooms.every(value=>value === selected.roomId);
        const player = x.subjectType === 'player' ? rt.state.players?.[x.subjectId] : null;
        const local = x.subjectType === 'player' ? !!player && (player.roomId || roomId(rt)) === selected.roomId && explicitLocal :
          rooms.length ? explicitLocal : x.subjectType === 'room' ? x.subjectId === selected.roomId :
          x.subjectType === 'anchor' && anchors(rt).has(x.subjectId);
        return x.type === 'fake-noise' && local && isStatusActive(rt,x,now);
      });
      for (const status of s) removeStatus(rt,status);
      removeOne(rt,{subjectType:'player',subjectId:selected.id,type:'panic'},now);
      const recipient = rt.state.players[selected.id]; recipient.sanity = Math.min(100,recipient.sanity+20+(auth.bonus?.sanity||0));
      result.noiseCleared=s.length; result.recipientId=recipient.id; break;
    }
    case 'D86': removeOne(rt,{subjectType:'anchor',subjectId:selected.id,type:'curse'},now); result.fireCleared=removeAll(rt,{subjectType:'anchor',subjectId:selected.id,type:'fire'},now); addEffect(rt,{sourceId:'D86',kind:'anchor-clean',anchorId:selected.id}); break;
    case 'D88': actor.health=100; result.cursesCleared=removeAll(rt,{subjectType:'player',subjectId:actor.id,type:'curse'},now); addEffect(rt,{sourceId:'D88',kind:'glow-scent',subjectId:actor.id,expiresAt:now+row.durationMs}); break;
    case 'D92': removeOne(rt,{subjectType:'player',subjectId:selected.id,type:'panic'},now); addEffect(rt,{sourceId:'D92',kind:'rally-cue',actorId:actor.id,anchorId:actor.nodeRole,roomId:roomId(rt),calledPlayerIds:Object.values(rt.state.players).filter(p=>p.connected).map(p=>p.id)}); result.calmPlayerId=selected.id; result.anchorId=actor.nodeRole; break;
    case 'D98': {
      const fog=removeAll(rt,{subjectType:'anchor',subjectId:selected.id,type:'fog'},now), falseViews=removeAll(rt,{subjectType:'anchor',subjectId:selected.id,type:'fake-view'},now);
      addEffect(rt,{sourceId:'D98',kind:'true-overlay-reveal',anchorId:selected.id,overlay:clone(selected.truth)});
      result.cleared=fog+falseViews; result.anchorId=selected.id; break;
    }
    case 'D120': {
      result.cleared=removeOne(rt,{subjectType:'player',subjectId:actor.id,type:selected.statusType},now);
      out.knowledge[actor.id] ??= {}; out.knowledge[actor.id][phaseId(rt)]=(out.knowledge[actor.id][phaseId(rt)]||0)+1; result.knowledgeDelta=1; break;
    }
    case 'D149': result.cleared=removeOne(rt,{subjectType:'player',subjectId:actor.id,type:selected.statusType},now); break;
    case 'D179': result.cleared=removeOne(rt,{subjectType:'room',subjectId:roomId(rt),type:'curse'},now); break;
    default: fail(`Unimplemented source effect: ${row.id}`);
  }
  item.uses--; item.spent=item.uses===0; item.readyAt=now+row.cooldownMs;
  rt.event('status-cleanse-item-used',actor.id,{sourceId:row.id,itemId:plan.itemId,operation:row.operation,uses:item.uses});
  return result;
}
function commit(rt, plan) {
  requireRunning(rt);
  const now=rt.now();
  const auth=plan && plans.get(plan);
  if (!auth || auth.rt!==rt || plan.generation!==rt.state.generation || plan.phaseId!==phaseId(rt) || plan.sourceId!==auth.row.id || (versions.get(rt)||0)!==auth.version) fail('Invalid, stale, forged, or reused status-cleanse plan');
  const actor=rt.state.players?.[plan.actorId], item=rt.state.items?.[plan.itemId];
  if (!actor || !item || fingerprint(rt,plan.actorId,plan.itemId,plan.target,auth.row)!==auth.signature) fail('Status-cleanse state changed after preparation');
  validateItem(rt,plan.actorId,plan.itemId,auth.row,now);
  const selected=validateTarget(rt,plan.actorId,auth.row,plan.target,now);
  if (selected.type!==auth.selected.type || selected.id!==auth.selected.id || (auth.row.id==='D98' && JSON.stringify(selected.truth)!==JSON.stringify(auth.selected.truth))) fail('Target changed after preparation');
  if(auth.row.id==='D72')auth.bonus=Professions.healingBonuses(actor,rt.state.players[selected.id],auth.row,0,auth.row.sanityDelta||20);
  plans.delete(plan); versions.set(rt,auth.version+1);
  return apply(rt,plan,auth,now);
}
function use(rt,actorId,itemId,target) { return commit(rt,prepare(rt,{actorId,itemId,target})); }

// Producers may add only this module's closed status vocabulary; historical events are never rewritten.
function recordStatus(rt,{subjectType,subjectId,type,sourceId,roomId:room,durationMs,phaseId:phase,metadata={},origin,incomingId},options={}) {
  const Inbound=require('./garment-ward-runtime.cjs');
  return Inbound.incoming(rt,{subjectType,subjectId,type},options,options=>{
  requireRunning(rt); ensure(rt);
  if (!STATUS_TYPES.has(type) || !['player','anchor','room'].includes(subjectType) || typeof subjectId!=='string' || !subjectId) fail('Invalid typed status');
  if (subjectType==='player' && !rt.state.players?.[subjectId]) fail('Unknown status participant');
  if (subjectType==='anchor' && !anchors(rt).has(subjectId)) fail('Unknown status anchor');
  if (subjectType==='room' && subjectId!==roomId(rt)) fail('Unknown physical room');
  if (typeof sourceId!=='string' || !sourceId || sourceId.length>80 || durationMs!==undefined&&(!Number.isFinite(durationMs)||durationMs<0) || phase!==undefined&&typeof phase!=='string' || !metadata || typeof metadata!=='object' || Array.isArray(metadata)) fail('Invalid status source or lifetime');
  const entry={subjectType,subjectId,type,sourceId,metadata:clone(metadata),...(room?{roomId:room}:{}),...(durationMs!==undefined?{expiresAt:rt.now()+durationMs}:{}),...(phase?{phaseId:phase}:{})};
  if(subjectType==='player'){
    const guard=beforeIncomingStatus(rt,{subjectId,type,sourceId});
    if(guard.blocked)return {applied:false,protectedBy:guard.sourceId,reason:guard.reason||'ward'};
  }
  const garment=require('./garment-ward-runtime.cjs').block(rt,{subjectType,subjectId,type,sourceId,roomId:room,durationMs,phaseId:phase,metadata,origin,incomingId},options);
  if(garment)return garment;
  ensure(rt).statuses.push(entry); return clone(entry);
  });
}
function canApplyStatus(rt,{subjectId,type}) {
  requireRunning(rt);
  if (!STATUS_TYPES.has(type) || typeof subjectId!=='string') fail('Invalid typed status query');
  if (!rt.state.players?.[subjectId]) fail('Unknown typed status target');
  return require('./player-support-items.cjs').canApplyStatus(rt,{subjectType:'player',subjectId,type});
}
function beforeIncomingStatus(rt,{subjectId,type,sourceId}) {
  requireRunning(rt);
  if (!STATUS_TYPES.has(type) || typeof subjectId!=='string' || typeof sourceId!=='string') fail('Invalid incoming typed status');
  if (!rt.state.players?.[subjectId]) fail('Unknown mind-effect target');
  if (!canApplyStatus(rt,{subjectId,type})) return {blocked:true,sourceId:'D202',reason:'rally-panic-guard'};
  const item=Object.values(rt.state.items||{}).find(x=>x.owner===subjectId&&x.worn===true&&IMPLEMENTED.has(x.typeId)&&['D147','D150'].includes(x.typeId)&&x.uses>0&&!x.spent&&ITEMS.get(x.typeId).allowedStatuses.includes(type));
  if (!item) return {blocked:false};
  const wearer=rt.state.players[subjectId], row=ITEMS.get(item.typeId);
  if (wearer.sanity<row.sanityCost) return {blocked:false,reason:'insufficient-sanity'};
  wearer.sanity-=row.sanityCost; item.uses--; item.spent=item.uses===0;
  rt.event('status-cleanse-passive-consumed',subjectId,{sourceId:row.id,itemId:item.id,statusType:type});
  return {blocked:true,sourceId:row.id,itemId:item.id};
}
function interceptMessage(rt,{recipientId,kind}) {
  if (!rt?.state || typeof rt.now!=='function') fail('Runtime clock required');
  if (rt.state.lifecycle !== 'RUNNING') return {cleared:false,sourceId:null};
  if (kind!=='garbled-director-message' || typeof recipientId!=='string') return {cleared:false};
  const guard=(rt.state.statusCleanseItems?.effects||[]).find(e=>e.kind==='garbled-message-guard'&&e.subjectId===recipientId&&active(rt,e));
  return {cleared:Boolean(guard),sourceId:guard?.sourceId||null};
}
function tick(rt) {
  if (!rt?.state || rt.state.lifecycle!=='RUNNING') return 0;
  const out=ensure(rt), before=out.statuses.length+out.effects.length, now=rt.now();
  out.statuses=out.statuses.filter(x=>isStatusActive(rt,x,now)); out.effects=out.effects.filter(x=>active(rt,x,now));
  return before-out.statuses.length-out.effects.length;
}
function knowledgeBonus(rt,actorId) { return rt?.state?.lifecycle === 'RUNNING' ? (rt.state.statusCleanseItems?.knowledge?.[actorId]?.[phaseId(rt)]||0) : 0; }
function snapshot(rt,actorId) {
  const out=rt?.state?.statusCleanseItems;
  if (!out) return null;
  if (actorId!==undefined && !rt.state.players?.[actorId]) fail('Unknown snapshot participant');
  if (rt.state.lifecycle !== 'RUNNING') return { statuses:[], effects:[], knowledge:{} };
  return { statuses:clone(out.statuses.filter(x=>isStatusActive(rt,x) && (x.subjectType!=='player' || x.subjectId===actorId))), effects:clone(out.effects.filter(x=>active(rt,x) && (!x.subjectId || x.subjectId===actorId))), knowledge:actorId===undefined?{}:clone(out.knowledge[actorId]||{}) };
}
function reset(rt) {
  if (!rt?.state) return false;
  rt.state.statusCleanseItems={statuses:[],effects:[],knowledge:{}}; versions.set(rt,(versions.get(rt)||0)+1); return true;
}

module.exports={DATA,ITEMS,IMPLEMENTED,STATUS_TYPES,validateDefinition,setup,prepare,commit,use,recordStatus,canApplyStatus,beforeIncomingStatus,interceptMessage,tick,knowledgeBonus,snapshot,reset};
