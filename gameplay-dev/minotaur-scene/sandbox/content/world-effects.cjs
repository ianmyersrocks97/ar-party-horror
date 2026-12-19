'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { currentPhaseId } = require('./phase-identity.cjs');
const raw = fs.readFileSync(path.join(__dirname, 'item-effects-batch2.json'), 'utf8').replace(/^\uFEFF/, '');
const DATA = JSON.parse(raw);
// I007 door rows reuse this engine; catalog appends them after the legacy roster.
const SpatialData = require('./spatial-items.json');
for (const row of SpatialData.items.filter(row => ['D208','D212'].includes(row.id))) {
  DATA.items.push({ ...row, status: row.sourceStatus, target: 'anchor:<id>',
    source: { file: row.source.file, line: row.source.line, sourceHash: SpatialData.sources.l14.sha256.toUpperCase(), rowHash: row.source.rowSha256 } });
}
const byId = new Map(DATA.items.map(row => [row.id, Object.freeze(row)]));
const OPERATIONS = new Set([
  'rosary_decade','calm_walk_sanity','first_dread_hit_half','cleanse_one_status_and_sanity','phase_dread_half',
  'reveal_next_node','clean_anchor','unnoticed','tripwire_reveal','mute_audio','one_entry_ward',
  'sanity_and_end_fear','quiet_movement_and_last_known','heal_and_panic_guard','timed_door_ward','light_and_sanity_half'
]);
const STATUS_TYPES = new Set([
  'fear','curse','whisper','fog','fake-view','confusion','panic','panic-guard','dread-sanity-half',
  'unnoticed','audio-muted-whisper','audio-muted-taunt','movement-quiet','light','sanity-drain-half','anchor-clean'
]);
const CLEAN_TYPES = new Set(['curse','fog','whisper']);
const planAuthority = new WeakMap();
const clone = value => JSON.parse(JSON.stringify(value));
const fail = message => { throw new Error(message); };
const emptyWorld = () => ({ statuses: [], reveals: [], alarms: [], wards: [], lastKnownNodes: {} });
function validateWorldEffectDefinition(definition) {
  if (!definition || typeof definition !== 'object' || typeof definition.id !== 'string') fail('Invalid world effect definition');
  if (!OPERATIONS.has(definition.operation)) fail(`Unknown world effect operation: ${definition.operation}`);
  if (!Number.isSafeInteger(definition.uses) || definition.uses < 1) fail('Invalid source uses');
  if (definition.cooldownMs !== null && (!Number.isFinite(definition.cooldownMs) || definition.cooldownMs < 0)) fail('Invalid source cooldown');
  if (!Number.isFinite(definition.sanityCost) || definition.sanityCost < 0) fail('Invalid source Sanity cost');
  if (!definition.source || !/^[A-F0-9]{64}$/.test(definition.source.sourceHash) || !Number.isSafeInteger(definition.source.line) || definition.source.line < 1) fail('Missing source hash or line');
  const positive = key => Number.isFinite(definition[key]) && definition[key] > 0;
  switch (definition.operation) {
    case 'rosary_decade': if (!positive('sanityDelta') || definition.fullUseCount !== null && (!Number.isSafeInteger(definition.fullUseCount) || definition.fullUseCount < 1)) fail('Invalid Rosary parameters'); break;
    case 'calm_walk_sanity': if (!positive('sanityDelta') || definition.requiredMovementMode !== 'calm-walking') fail('Invalid calm-walk parameters'); break;
    case 'first_dread_hit_half': case 'phase_dread_half': if (definition.cause !== 'dread' || definition.multiplier !== 0.5) fail('Invalid dread reduction parameters'); break;
    case 'cleanse_one_status_and_sanity': if (!Array.isArray(definition.allowedStatuses) || !definition.allowedStatuses.length || !positive('sanityDelta')) fail('Invalid cleanse parameters'); break;
    case 'reveal_next_node': case 'clean_anchor': case 'unnoticed': case 'mute_audio': case 'one_entry_ward': case 'quiet_movement_and_last_known': case 'heal_and_panic_guard': case 'timed_door_ward': case 'light_and_sanity_half': if (!positive('durationMs')) fail('Invalid sourced effect duration'); break;
    case 'tripwire_reveal': if (!positive('revealDurationMs')) fail('Invalid alarm reveal duration'); break;
    case 'sanity_and_end_fear': if (!positive('sanityDelta') || !Array.isArray(definition.endsStatuses) || !definition.endsStatuses.includes('fear')) fail('Invalid fear-clear parameters'); break;
  }
  return true;
}
for (const row of DATA.items) validateWorldEffectDefinition(row);

function ensureWorldEffects(rt) {
  if (!rt?.state || typeof rt.now !== 'function' || typeof rt.event !== 'function') fail('Runtime world effect hooks are incomplete');
  const current = rt.state.worldEffects;
  if (!current || typeof current !== 'object' || Array.isArray(current)) rt.state.worldEffects = emptyWorld();
  for (const key of ['statuses','reveals','alarms','wards']) if (!Array.isArray(rt.state.worldEffects[key])) rt.state.worldEffects[key] = [];
  if (!rt.state.worldEffects.lastKnownNodes || typeof rt.state.worldEffects.lastKnownNodes !== 'object') rt.state.worldEffects.lastKnownNodes = {};
  return rt.state.worldEffects;
}
function active(rt, effect) {
  if (effect.phaseId && effect.phaseId !== currentPhaseId(rt.state)) return false;
  if(['D96','D128','D250','D211'].includes(effect.sourceId)){
    const item=rt.state.items?.[effect.metadata?.itemId],player=rt.state.players?.[effect.subjectId];
    if(!item||item.owner!==effect.subjectId||!player?.inventory?.includes(item.id))return false;
  }
  return !Number.isFinite(effect.expiresAt) || rt.now() < effect.expiresAt;
}
function statusList(rt) { return Array.isArray(rt?.state?.worldEffects?.statuses) ? rt.state.worldEffects.statuses : []; }
function requireRunning(rt) {
  if (rt?.state?.lifecycle !== 'RUNNING') fail('Scenario is not running');
}
function validateSubject(rt, subjectType, subjectId) {
  if (!['player','anchor','monster'].includes(subjectType) || typeof subjectId !== 'string' || !subjectId) fail('Invalid world status subject');
  if (subjectType === 'player' && !rt.state.players?.[subjectId]) fail('Unknown participant status subject');
  if (subjectType === 'monster' && !rt.state.monsters?.[subjectId]) fail('Unknown monster status subject');
  if (subjectType === 'anchor') {
    const anchors = Array.isArray(rt.state.anchorIds) ? rt.state.anchorIds : Array.isArray(rt.state.nodeRoles) ? rt.state.nodeRoles : [];
    if (!anchors.includes(subjectId)) fail('Unknown anchor status subject');
  }
}
function isAnchorClean(rt, anchorId) {
  return statusList(rt).some(x => x.subjectType === 'anchor' && x.subjectId === anchorId && x.type === 'anchor-clean' && active(rt, x));
}
function canApplyStatus(rt, { subjectType, subjectId, type }) {
  if (!STATUS_TYPES.has(type)) fail(`Unknown world status type: ${type}`);
  validateSubject(rt, subjectType, subjectId);
  if (subjectType === 'player' && type === 'panic' && !require('./player-support-items.cjs').canApplyStatus(rt, { subjectType, subjectId, type })) return false;
  if (!require('./mystic-charm-items.cjs').canApplyStatus(rt, { subjectType, subjectId, type })) return false;
  if (subjectType === 'player' && type === 'panic' && statusList(rt).some(x => x.subjectType === 'player' && x.subjectId === subjectId && x.type === 'panic-guard' && active(rt, x))) return false;
  if (subjectType === 'anchor' && CLEAN_TYPES.has(type) && isAnchorClean(rt, subjectId)) return false;
  return true;
}
function applyStatus(rt, { subjectType, subjectId, type, sourceId, durationMs, phaseId, roomId, metadata = {}, origin, incomingId }, options = {}) {
  const Inbound=require('./garment-ward-runtime.cjs');
  return Inbound.incoming(rt,{subjectType,subjectId,type},options,options=>{
  requireRunning(rt);
  const world = ensureWorldEffects(rt);
  if (!canApplyStatus(rt, { subjectType, subjectId, type })) return { applied: false, reason: 'protected' };
  const devStimulus = origin?.kind === 'dev-stimulus' && typeof origin.id === 'string' && origin.id.length > 0;
  if (origin !== undefined && !devStimulus) fail('Invalid world status origin');
  if (devStimulus) sourceId = 'DEV-STIMULUS';
  if (typeof sourceId !== 'string' || (sourceId !== 'DEV-STIMULUS' && !byId.has(sourceId))) fail('Unknown source item for world status');
  if (sourceId === 'DEV-STIMULUS' && !devStimulus) fail('Dev stimulus origin is required');
  if (durationMs !== undefined && (!Number.isFinite(durationMs) || durationMs < 0)) fail('Invalid status duration');
  if (phaseId !== undefined && typeof phaseId !== 'string') fail('Invalid phase status lifetime');
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) fail('Invalid status metadata');
  const garment = require('./garment-ward-runtime.cjs').block(rt, {subjectType,subjectId,type,sourceId,durationMs,phaseId,roomId,metadata,origin,incomingId}, options);
  if (garment) return garment;
  if (subjectType === 'player' && type === 'curse') {
    const kara = require('./tactical-ward-items.cjs').consumeCurseBlock(rt, subjectId);
    if (kara) return kara;
    const sacred = require('./sacred-ward-items.cjs').consumeCurseBlock(rt, subjectId);
    if (sacred) return sacred;
    const relic = require('./relic-counter-items.cjs').consumeCurseBlock(rt, subjectId);
    if (relic) return relic;
  }
  const effect = { subjectType, subjectId, type, sourceId, metadata: clone(metadata) };
  if (durationMs !== undefined) effect.expiresAt = rt.now() + durationMs;
  if (phaseId !== undefined) effect.phaseId = phaseId;
  world.statuses.push(effect);
  rt.event('world-status-applied', subjectId, { statusType: type, sourceId, ...(devStimulus ? { simulated: true, stimulusId: origin.id } : {}), ...(effect.expiresAt !== undefined ? { expiresAt: effect.expiresAt } : {}), ...(phaseId ? { phaseId } : {}) });
  return { applied: true, effect };
  });
}
function endStatus(rt, { subjectType, subjectId, type, sourceId }) {
  requireRunning(rt);
  if (!['player','anchor','monster'].includes(subjectType) || typeof subjectId !== 'string' || !subjectId || !STATUS_TYPES.has(type)) fail('Invalid status selection');
  validateSubject(rt, subjectType, subjectId);
  const world = ensureWorldEffects(rt), prior = world.statuses.length;
  world.statuses = world.statuses.filter(x => !(x.subjectType === subjectType && x.subjectId === subjectId && x.type === type && (!sourceId || x.sourceId === sourceId)));
  return prior - world.statuses.length;
}
function activeStatus(rt, subjectType, subjectId, type) {
  return statusList(rt).find(x => x.subjectType === subjectType && x.subjectId === subjectId && x.type === type && active(rt, x)) || null;
}
function parseAnchorTarget(target) {
  if (typeof target !== 'string' || !target.startsWith('anchor:') || target.length <= 7) fail('Choose a named anchor');
  return target.slice(7);
}
function parseMonsterTarget(target) {
  if (typeof target !== 'string' || !target.startsWith('monster:') || target.length <= 8) fail('Choose a named monster');
  return target.slice(8);
}
function planStateSignature(rt, actorId, itemId, targetId, row, sanityValue) {
  const actor = rt.state.players?.[actorId], item = rt.state.items?.[itemId];
  return JSON.stringify({
    state: { id: rt.state.id, phaseId: currentPhaseId(rt.state), generation: rt.state.generation, lifecycle: rt.state.lifecycle, anchorIds: rt.state.anchorIds || rt.state.nodeRoles || [] },
    actor: actor && { id: actor.id, connected: actor.connected, health: actor.health, sanity: sanityValue, nodeRole: actor.nodeRole, movementMode: actor.movementMode },
    item: item && { id: item.id, owner: item.owner, typeId: item.typeId, uses: item.uses, spent: item.spent, readyAt: item.readyAt, worn: item.worn, worldEffectState: item.worldEffectState || null },
    worldEffects: rt.state.worldEffects || null,
    targetMonster: row.target.startsWith('monster:') ? rt.state.monsters?.[targetId] || null : null,
    targetStatus: row.operation === 'cleanse_one_status_and_sanity' ? (rt.state.worldEffects?.statuses || []).filter(x => x.subjectType === 'player' && x.subjectId === actorId && x.type === targetId) : null
  });
}
function prepareWorldItemEffect(rt, { actorId, itemId, target, definition }) {
  requireRunning(rt);
  const sourceId = definition?.id;
  const row = byId.get(sourceId);
  if (!row || definition.operation !== row.operation) fail('World item effect is not registered or definition mismatched');
  const actor = rt.state.players?.[actorId], item = rt.state.items?.[itemId];
  if (!actor || !actor.connected) fail('Connected participant required');
  if (actor.health <= 0) fail('Downed participants cannot act');
  if (!item || item.owner !== actorId || item.typeId !== sourceId) fail('Item not owned');
  if (item.spent || item.uses <= 0) fail('Item exhausted');
  if (rt.now() < (item.readyAt || 0)) fail('Item cooling down');
  if (actor.sanity < row.sanityCost) fail('Insufficient Sanity');
  let targetId = null;
  const statusChoice = row.operation === 'cleanse_one_status_and_sanity' && typeof target === 'string' && target.startsWith('status:');
  if (row.target === 'self' && target !== 'self' && !statusChoice) fail('Invalid item target');
  if (row.target === 'passive' && target !== 'passive') fail('Passive item cannot be manually targeted');
  if (row.target.startsWith('anchor:')) targetId = parseAnchorTarget(target);
  if (row.target.startsWith('monster:')) {
    targetId = parseMonsterTarget(target);
    const monster = rt.state.monsters?.[targetId];
    if (!monster || typeof monster.nextNode !== 'string' || !monster.nextNode) fail('Monster has no source-defined next node to reveal');
  }
  if (row.operation === 'calm_walk_sanity' && actor.movementMode !== row.requiredMovementMode) fail('Item requires calm walking, not running or standing');
  if (row.operation === 'cleanse_one_status_and_sanity') {
    if (typeof target !== 'string' || !target.startsWith('status:')) fail('Choose one status to clear');
    const chosen = target.slice(7);
    if (!row.allowedStatuses.includes(chosen) || !activeStatus(rt, 'player', actorId, chosen)) fail('Chosen status is not active on you');
    targetId = chosen;
  }
  if (row.operation === 'rosary_decade' && Number.isSafeInteger(row.fullUseCount) && (item.worldEffectState?.decades || 0) >= row.fullUseCount) fail('Rosary decades are exhausted');
  if (targetId && row.target.startsWith('anchor:')) {
    const anchorIds = new Set(Array.isArray(rt.state.anchorIds) ? rt.state.anchorIds : Array.isArray(rt.state.nodeRoles) ? rt.state.nodeRoles : []);
    if (!anchorIds.has(targetId)) fail('Unknown anchor');
  }
  const plan = Object.freeze({ sourceId, actorId, itemId, target, targetId, phaseId: rt.state.id, generation: rt.state.generation, source: clone(row.source) });
  planAuthority.set(plan, {
    runtime: rt, sourceId, actorId, itemId, target, targetId,
    phaseId: rt.state.id, generation: rt.state.generation, preparedAt: rt.now(), sanityBefore: actor.sanity,
    signature: planStateSignature(rt, actorId, itemId, targetId, row, actor.sanity), consumed: false
  });
  return plan;
}
function clearStatuses(rt, subjectType, subjectId, types) {
  for (const type of types) endStatus(rt, { subjectType, subjectId, type });
}
function applyWorldItemEffect(rt, plan) {
  requireRunning(rt);
  const row = byId.get(plan?.sourceId);
  const authority = plan && typeof plan === 'object' ? planAuthority.get(plan) : null;
  if (!row || !authority || authority.runtime !== rt || authority.sourceId !== plan.sourceId || authority.actorId !== plan.actorId || authority.itemId !== plan.itemId || authority.target !== plan.target || authority.targetId !== plan.targetId || authority.generation !== rt.state.generation || authority.phaseId !== rt.state.id || plan.generation !== rt.state.generation || plan.phaseId !== rt.state.id || authority.consumed) fail('Invalid, forged, stale, or reused world item plan');
  const actor = rt.state.players?.[plan.actorId], item = rt.state.items?.[plan.itemId];
  if (!actor || !item || item.owner !== plan.actorId || item.typeId !== row.id) fail('Item ownership changed before effect commit');
  if (rt.now() !== authority.preparedAt || actor.sanity !== authority.sanityBefore - row.sanityCost || planStateSignature(rt, plan.actorId, plan.itemId, plan.targetId, row, authority.sanityBefore) !== authority.signature) fail('World item state changed after preparation');
  authority.consumed = true;
  const world = ensureWorldEffects(rt), now = rt.now();
  const addSanity = delta => { actor.sanity = Math.min(100, actor.sanity + delta); };
  const status = (type, options = {}) => applyStatus(rt, { subjectType: options.subjectType || 'player', subjectId: options.subjectId || actor.id, type, sourceId: row.id, ...(options.durationMs !== undefined ? { durationMs: options.durationMs } : {}), ...(options.phaseId ? { phaseId: options.phaseId } : {}), metadata:{...(['D96','D128','D250','D211'].includes(row.id)?{itemId:item.id}:{}),...options.metadata} });
  switch (row.operation) {
    case 'rosary_decade': {
      item.worldEffectState ??= {};
      item.worldEffectState.decades = (item.worldEffectState.decades || 0) + 1;
      addSanity(row.sanityDelta);
      if (item.worldEffectState.decades === row.fullUseCount) clearStatuses(rt, 'player', actor.id, row.clears);
      break;
    }
    case 'calm_walk_sanity': addSanity(row.sanityDelta); break;
    case 'first_dread_hit_half': break;
    case 'cleanse_one_status_and_sanity':
      endStatus(rt, { subjectType: 'player', subjectId: actor.id, type: plan.targetId });
      addSanity(row.sanityDelta);
      break;
    case 'phase_dread_half': status('dread-sanity-half', { phaseId: currentPhaseId(rt.state), metadata: { itemId:item.id, multiplier: row.multiplier, cause: row.cause } }); break;
    case 'reveal_next_node': {
      const monster = rt.state.monsters[plan.targetId];
      world.reveals.push({ sourceId: row.id, monsterId: plan.targetId, nodeRole: monster.nextNode, viewerId: null, expiresAt: now + row.durationMs, kind: 'next-node' });
      break;
    }
    case 'clean_anchor': {
      clearStatuses(rt, 'anchor', plan.targetId, row.clears);
      status('anchor-clean', { subjectType: 'anchor', subjectId: plan.targetId, durationMs: row.durationMs, metadata: { blocks: row.clears.slice() } });
      break;
    }
    case 'unnoticed': status('unnoticed', { durationMs: row.durationMs }); break;
    case 'tripwire_reveal': world.alarms.push({ sourceId: row.id, anchorId: plan.targetId, armed: true, revealDurationMs: row.revealDurationMs }); break;
    case 'mute_audio': for (const kind of row.audioKinds) status(`audio-muted-${kind}`, { durationMs: row.durationMs }); break;
    case 'one_entry_ward': world.wards.push({ sourceId: row.id, anchorId: plan.targetId, entriesRemaining: 1, expiresAt: now + row.durationMs }); break;
    case 'sanity_and_end_fear': addSanity(row.sanityDelta); clearStatuses(rt, 'player', actor.id, row.endsStatuses); break;
    case 'quiet_movement_and_last_known':
      world.lastKnownNodes[actor.id] = actor.nodeRole;
      status('movement-quiet', { durationMs: row.durationMs });
      break;
    case 'heal_and_panic_guard':
      actor.health = Math.min(100, actor.health + row.healthDelta);
      status('panic-guard', { durationMs: row.durationMs });
      break;
    case 'timed_door_ward': world.wards.push({ sourceId: row.id, anchorId: plan.targetId, entriesRemaining: null, expiresAt: now + row.durationMs }); break;
    case 'light_and_sanity_half':
      status('light', { durationMs: row.durationMs });
      status('sanity-drain-half', { durationMs: row.durationMs, metadata: { multiplier: row.multiplier } });
      break;
    default: fail(`Unknown world effect operation: ${row.operation}`);
  }
  rt.event('world-item-effect-applied', plan.actorId, { itemId: plan.itemId, sourceId: row.id, operation: row.operation, target: plan.target });
  return { sourceId: row.id, operation: row.operation };
}
function vision(rt, { viewerId, monsterId }) {
  const now = rt.now(), world = ensureWorldEffects(rt);
  const rows = world.reveals.filter(x => active(rt, x) && (x.viewerId === null || x.viewerId === viewerId) && (!monsterId || x.monsterId === monsterId));
  return rows.map(x => ({ monsterId: x.monsterId, nodeRole: x.nodeRole, sourceId: x.sourceId, expiresAt: x.expiresAt, kind: x.kind }));
}
function hasLight(rt, actorId) { return Boolean(activeStatus(rt, 'player', actorId, 'light')); }
function audioIsMuted(rt, actorId, kind) {
  if (!['whisper','taunt'].includes(kind)) fail('Unknown audio kind');
  return Boolean(activeStatus(rt, 'player', actorId, `audio-muted-${kind}`));
}
function anchorIsClean(rt, anchorId) { return isAnchorClean(rt, anchorId); }
function statusActive(rt, subjectType, subjectId, type) { return Boolean(activeStatus(rt, subjectType, subjectId, type)); }
function emitMovementNoise(rt, { actorId, nodeRole }) {
  const player = rt.state.players?.[actorId];
  if (!player) fail('Unknown participant');
  if (activeStatus(rt, 'player', actorId, 'movement-quiet')) return { emitted: false, actorId, nodeRole };
  const event = { actorId, nodeRole, at: rt.now(), kind: 'movement' };
  ensureWorldEffects(rt);
  rt.event('movement-noise', actorId, { nodeRole });
  return { emitted: true, ...event };
}
function recordPlayerMovement(rt, { actorId, fromNodeRole, toNodeRole }) {
  if (!rt.state.players?.[actorId]) fail('Unknown participant');
  const world = ensureWorldEffects(rt);
  if (activeStatus(rt, 'player', actorId, 'movement-quiet')) {
    if (!world.lastKnownNodes[actorId]) world.lastKnownNodes[actorId] = fromNodeRole;
  } else {
    world.lastKnownNodes[actorId] = toNodeRole;
  }
  return world.lastKnownNodes[actorId];
}
function monsterTrackNode(rt, actorId) {
  const player = rt.state.players?.[actorId];
  if (!player) fail('Unknown participant');
  const world = ensureWorldEffects(rt);
  if (activeStatus(rt, 'player', actorId, 'movement-quiet') && world.lastKnownNodes[actorId]) return world.lastKnownNodes[actorId];
  return player.nodeRole;
}
function monsterCanTarget(rt, actorId) {
  return !activeStatus(rt, 'player', actorId, 'unnoticed');
}
function canMonsterCrossReadOnly(rt, anchorId, fromAnchorId) {
  const wards = rt?.state?.worldEffects?.wards;
  if (!Array.isArray(wards) || wards.length === 0) return true;
  const now = rt.now();
  for (const ward of wards) {
    if ((ward.anchorId !== anchorId && !(['D208','D212'].includes(ward.sourceId) && ward.anchorId === fromAnchorId)) || (Number.isFinite(ward.expiresAt) && now >= ward.expiresAt)) continue;
    return false;
  }
  return true;
}
function monsterCanCross(rt, anchorId, fromAnchorId) {
  const world = ensureWorldEffects(rt);
  for (const ward of world.wards) {
    if ((ward.anchorId !== anchorId && !(['D208','D212'].includes(ward.sourceId) && ward.anchorId === fromAnchorId)) || (Number.isFinite(ward.expiresAt) && rt.now() >= ward.expiresAt)) continue;
    if (ward.entriesRemaining === 1) world.wards.splice(world.wards.indexOf(ward), 1);
    rt.event('monster-ward-blocked', null, { sourceId: ward.sourceId, anchorId });
    return false;
  }
  return true;
}
function onMonsterCross(rt, { monsterId, anchorId, nodeRole }) {
  const world = ensureWorldEffects(rt), monster = rt.state.monsters?.[monsterId];
  if (!monster) fail('Unknown monster');
  const triggered = [];
  for (const alarm of world.alarms) {
    if (!alarm.armed || alarm.anchorId !== anchorId) continue;
    alarm.armed = false;
    world.reveals.push({ sourceId: alarm.sourceId, monsterId, nodeRole, viewerId: null, expiresAt: rt.now() + alarm.revealDurationMs, kind: 'alarm-node' });
    triggered.push(alarm.sourceId);
    rt.event('world-alarm-triggered', null, { monsterId, anchorId, nodeRole, sourceId: alarm.sourceId });
  }
  return triggered;
}
function modifyIncomingSanityDamage(rt, actorId, amount, cause) {
  if (!Number.isFinite(amount) || amount < 0) fail('Invalid incoming Sanity damage');
  const actor = rt.state.players?.[actorId];
  if (!actor) fail('Unknown participant');
  let reduced = amount, applied = [];
  if (cause === 'dread') {
    const item = Object.values(rt.state.items || {}).find(x => x.owner === actorId && x.typeId === 'D67' && x.worn === true && !x.spent && x.uses > 0);
    if (item && reduced > 0) {
      reduced *= 0.5;
      item.uses--;
      item.spent = item.uses === 0;
      item.worldEffectState ??= {};
      item.worldEffectState.firstDreadConsumed = true;
      applied.push('D67');
      rt.event('world-passive-consumed', actorId, { sourceId: 'D67', cause });
    }
    if (activeStatus(rt, 'player', actorId, 'dread-sanity-half') && reduced > 0) {
      reduced *= 0.5;
      applied.push('dread-sanity-half');
    }
  }
  if (activeStatus(rt, 'player', actorId, 'sanity-drain-half') && reduced > 0) {
    reduced *= 0.5;
    applied.push('sanity-drain-half');
  }
  return { amount: reduced, applied };
}
function tickWorldEffects(rt) {
  const world = ensureWorldEffects(rt), before = world.statuses.length + world.reveals.length + world.wards.length;
  world.statuses = world.statuses.filter(x => active(rt, x));
  world.reveals = world.reveals.filter(x => active(rt, x));
  world.wards = world.wards.filter(x => !Number.isFinite(x.expiresAt) || rt.now() < x.expiresAt);
  for (const [actorId] of Object.entries(world.lastKnownNodes)) if (!activeStatus(rt, 'player', actorId, 'movement-quiet')) delete world.lastKnownNodes[actorId];
  for (const alarm of world.alarms) {
    // Alarm lifetime is intentionally source-unbounded: it ends on its one crossing or session reset.
    if (alarm.armed !== true) continue;
  }
  return before - (world.statuses.length + world.reveals.length + world.wards.length);
}
function resetWorldEffects(rt) {
  rt.state.worldEffects = emptyWorld();
  for (const item of Object.values(rt.state.items || {})) if (item.worldEffectState) delete item.worldEffectState;
}
module.exports = {
  DATA, ITEMS: byId, STATUS_TYPES, OPERATIONS, validateWorldEffectDefinition, ensureWorldEffects,
  prepareWorldItemEffect, applyWorldItemEffect, applyStatus, canApplyStatus, endStatus, vision, hasLight, audioIsMuted, anchorIsClean, statusActive,
  emitMovementNoise, recordPlayerMovement, monsterTrackNode, monsterCanTarget, canMonsterCrossReadOnly, monsterCanCross,
  onMonsterCross, modifyIncomingSanityDamage, tickWorldEffects, resetWorldEffects
};
