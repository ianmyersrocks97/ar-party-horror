'use strict';

const fs = require('node:fs');
const path = require('node:path');
const C = require('./catalog.cjs');
const { currentPhaseId } = require('./phase-identity.cjs');

const DATA = JSON.parse(fs.readFileSync(path.join(__dirname, 'garment-ward-items.json'), 'utf8').replace(/^\uFEFF/, ''));
const ROW = DATA.items.find(item => item.id === 'D56');
const plans = new WeakMap();
const usedPlans = new WeakSet();
const epochs = new WeakMap();
const fail = message => { throw new Error(message); };
const clone = value => JSON.parse(JSON.stringify(value));
const plain = value => Boolean(value && typeof value === 'object' && !Array.isArray(value) && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null));
const own = (value, key) => Object.prototype.hasOwnProperty.call(value, key);
function jsonSafe(value, seen = new Set()) {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return true;
  if (typeof value === 'number') return Number.isFinite(value);
  if (typeof value !== 'object' || seen.has(value) || !(Array.isArray(value) || plain(value))) return false;
  seen.add(value); const ok = Object.values(value).every(child => jsonSafe(child, seen)); seen.delete(value); return ok;
}

function id(value, label) {
  if (typeof value !== 'string' || !value.length || value.length > 160 || !/^[A-Za-z0-9][A-Za-z0-9._:-]*$/.test(value)) fail(`Invalid ${label}`);
  return value;
}
function clock(rt) {
  if (typeof rt?.now !== 'function') fail('Runtime clock is required');
  const now = rt.now();
  if (!Number.isSafeInteger(now) || now < 0) fail('Invalid runtime clock');
  return now;
}
function campaignAuthority(state) {
  const extensions = state.extensions;
  if (extensions !== undefined && extensions !== null) {
    if (!plain(extensions)) fail('Malformed campaign extensions');
    if (own(extensions, 'campaign')) {
      const campaign = extensions.campaign;
      if (!plain(campaign)) fail('Malformed campaign authority');
      return { kind: 'campaign', runId: id(campaign.runId, 'campaign run id'), sourceHauntId: id(campaign.sourceHauntId, 'source haunt id') };
    }
  }
  if (own(state, 'campaign')) {
    const campaign = state.campaign;
    if (!plain(campaign)) fail('Malformed campaign authority');
    return { kind: 'campaign', runId: id(campaign.runId, 'campaign run id'), sourceHauntId: id(campaign.sourceHauntId, 'source haunt id') };
  }
  if (!Number.isSafeInteger(state.generation) || state.generation < 0) fail('Invalid standalone generation');
  return { kind: 'session', stateId: id(state.id, 'state id'), generation: state.generation };
}
function bindingFor(rt) {
  const state = rt?.state;
  if (!state || typeof state !== 'object') fail('Runtime state is required');
  const aliases = [state.roomId, state.physicalRoomId, rt.room?.roomId, rt.room?.id].filter(x => x !== undefined && x !== null);
  if (aliases.some(x => typeof x !== 'string' || !x || x !== aliases[0])) fail('Garment Token context changed: conflicting room identity');
  const roomId = aliases[0] ?? state.id;
  return {
    stateId: id(state.id, 'state id'),
    scenarioId: id(state.scenarioId, 'scenario id'),
    roomId: id(roomId, 'room id'),
    haunt: campaignAuthority(state)
  };
}
function bindingKey(binding) { return JSON.stringify(binding); }
function phase(rt) {
  const value = currentPhaseId(rt.state);
  return id(value, 'phase id');
}
function itemCandidates(rt, actorId) {
  const actor = rt.state.players?.[actorId];
  if (!actor || actor.id !== actorId || typeof actor.connected !== 'boolean' || !Number.isFinite(actor.health) || actor.health < 0 || !C.roles.includes(actor.nodeRole) || !Array.isArray(actor.inventory)) return [];
  const items = rt.state.items;
  if (!items || typeof items !== 'object' || Array.isArray(items)) return [];
  return actor.inventory.map(itemId => items[itemId]).filter(item => item && item.id && item.typeId === ROW.id && item.owner === actorId && item.worn === true && item.uses === ROW.uses && item.spent === false && actor.inventory.includes(item.id))
    .sort((a, b) => a.id.localeCompare(b.id));
}
function sourceValid(request) {
  if (request.sourceId === 'DEV-STIMULUS') {
    const origin = request.origin;
    if (!plain(origin) || Object.keys(origin).sort().join(',') !== 'id,kind' || origin.kind !== 'dev-stimulus') fail('DEV curse origin must be explicit');
    id(origin.id, 'DEV stimulus id');
    if (request.incomingId !== origin.id) fail('DEV incoming id must match its source stimulus');
    return;
  }
  id(request.sourceId, 'curse source id');
  if (!C.itemDefinition(request.sourceId)) fail('Unknown curse source item');
  if (request.origin !== undefined) fail('Item curse cannot claim DEV origin');
}
function validateIncoming(rt, request, { allowStalePhase = false } = {}) {
  if (!plain(request)) fail('Incoming status must be an object');
  const allowed = new Set(['incomingId','subjectType','subjectId','type','sourceId','origin','durationMs','phaseId','roomId','metadata']);
  if (Object.keys(request).some(key => !allowed.has(key))) fail('Incoming status has unsupported fields');
  if (request.subjectType !== 'player' || request.type !== 'curse') fail('Garment Token only guards incoming player curses');
  id(request.subjectId, 'curse target id');
  id(request.incomingId, 'incoming status id');
  sourceValid(request);
  if (request.durationMs !== undefined && (!Number.isSafeInteger(request.durationMs) || request.durationMs <= 0)) fail('Invalid incoming curse duration');
  if (request.phaseId !== undefined && (typeof request.phaseId !== 'string' || !request.phaseId)) fail('Invalid incoming curse phase');
  if (request.roomId !== undefined && (typeof request.roomId !== 'string' || !request.roomId)) fail('Invalid incoming curse room');
  if (request.metadata !== undefined) {
    if (!plain(request.metadata)) fail('Invalid incoming curse metadata');
    if (!jsonSafe(request.metadata)) fail('Incoming curse metadata must be JSON-safe');
  }
  const actor = rt.state.players?.[request.subjectId];
  if (!actor || actor.id !== request.subjectId || typeof actor.connected !== 'boolean' || !Number.isFinite(actor.health) || actor.health < 0 || !C.roles.includes(actor.nodeRole) || !Array.isArray(actor.inventory)) fail('Unknown or malformed curse target');
  if (actor.roomId !== undefined && actor.roomId !== bindingFor(rt).roomId || actor.physicalRoomId !== undefined && actor.physicalRoomId !== bindingFor(rt).roomId) fail('Conflicting actor room identity');
  if (request.phaseId !== undefined && !allowStalePhase && request.phaseId !== phase(rt)) fail('Incoming curse belongs to a stale phase');
  const binding = bindingFor(rt);
  if (request.roomId !== undefined && request.roomId !== binding.roomId) fail('Incoming curse belongs to a different room');
  const now = clock(rt);
  if (request.durationMs !== undefined && !Number.isSafeInteger(now + request.durationMs)) fail('Incoming curse expiry exceeds safe clock range');
  return { binding, now, signature: JSON.stringify({
    incomingId: request.incomingId,
    subjectType: request.subjectType,
    subjectId: request.subjectId,
    type: request.type,
    sourceId: request.sourceId,
    origin: request.origin ?? null,
    durationMs: request.durationMs ?? null,
    phaseId: request.phaseId ?? null,
    roomId: request.roomId ?? null,
    metadata: request.metadata ?? null
  }) };
}
function newStore(binding) {
  return { schema: DATA.schema, sourceHash: DATA.sourceHash, binding: clone(binding), used: [] };
}
function validateStored(rt, value, expectedBinding = bindingFor(rt)) {
  if (!plain(value) || value.schema !== DATA.schema || value.sourceHash !== DATA.sourceHash || !plain(value.binding) || !Array.isArray(value.used)) fail('Invalid Garment Token checkpoint state');
  if (Object.keys(value).sort().join(',') !== 'binding,schema,sourceHash,used' || Object.keys(value.binding).sort().join(',') !== 'haunt,roomId,scenarioId,stateId') fail('Garment Token checkpoint has unsupported fields');
  if (!id(value.binding.stateId, 'saved state id') || !id(value.binding.scenarioId, 'saved scenario id') || !id(value.binding.roomId, 'saved room id') || !plain(value.binding.haunt)) fail('Invalid Garment Token checkpoint binding');
  if (value.binding.haunt.kind === 'campaign') {
    id(value.binding.haunt.runId, 'saved campaign run id');
    id(value.binding.haunt.sourceHauntId, 'saved source haunt id');
    if (Object.keys(value.binding.haunt).sort().join(',') !== 'kind,runId,sourceHauntId') fail('Invalid saved campaign identity');
  } else if (value.binding.haunt.kind === 'session') {
    id(value.binding.haunt.stateId, 'saved session id');
    if (!Number.isSafeInteger(value.binding.haunt.generation) || value.binding.haunt.generation < 0 || Object.keys(value.binding.haunt).sort().join(',') !== 'generation,kind,stateId') fail('Invalid saved session identity');
  } else fail('Invalid saved haunt identity');
  if (bindingKey(value.binding) !== bindingKey(expectedBinding)) fail('Garment Token state belongs to a different session, room, or haunt');
  const actors = new Set(), incomingIds = new Set(), items = new Set();
  for (const entry of value.used) {
    if (!plain(entry) || Object.keys(entry).sort().join(',') !== 'actorId,incomingId,itemId,receipt,signature' || typeof entry.signature !== 'string' || !entry.signature.length || entry.signature.length > 4096) fail('Invalid Garment Token use ledger');
    id(entry.actorId, 'ledger actor id'); id(entry.itemId, 'ledger item id'); id(entry.incomingId, 'ledger incoming id');
    if (actors.has(entry.actorId) || incomingIds.has(entry.incomingId) || items.has(entry.itemId)) fail('Duplicate Garment Token use ledger entry');
    actors.add(entry.actorId); incomingIds.add(entry.incomingId); items.add(entry.itemId);
    if (!plain(entry.receipt) || Object.keys(entry.receipt).sort().join(',') !== 'actorId,blocked,incomingId,itemId,sourceId' || entry.receipt.blocked !== true || entry.receipt.sourceId !== ROW.id || entry.receipt.itemId !== entry.itemId || entry.receipt.actorId !== entry.actorId || entry.receipt.incomingId !== entry.incomingId) fail('Invalid blocked curse receipt');
    let signed;
    try { signed = JSON.parse(entry.signature); } catch { fail('Invalid incoming status receipt signature'); }
    if (!plain(signed) || Object.keys(signed).sort().join(',') !== 'durationMs,incomingId,metadata,origin,phaseId,roomId,sourceId,subjectId,subjectType,type' || signed.incomingId !== entry.incomingId || signed.subjectId !== entry.actorId || signed.type !== 'curse' || signed.subjectType !== 'player') fail('Receipt does not describe its blocked curse');
    sourceValid({...signed, ...(signed.origin === null ? {origin: undefined} : {})});
    if (signed.durationMs !== null && (!Number.isSafeInteger(signed.durationMs) || signed.durationMs <= 0) || signed.phaseId !== null && (typeof signed.phaseId !== 'string' || !signed.phaseId) || signed.roomId !== null && (typeof signed.roomId !== 'string' || !signed.roomId) || signed.metadata !== null && (!plain(signed.metadata) || !jsonSafe(signed.metadata))) fail('Invalid incoming status receipt');
    if (signed.roomId !== null && signed.roomId !== value.binding.roomId) fail('Saved curse room does not match Garment Token binding');
    const actor = rt.state.players?.[entry.actorId], item = rt.state.items?.[entry.itemId];
    if (!actor || actor.id !== entry.actorId || !item || item.id !== entry.itemId || item.typeId !== ROW.id || item.uses !== 0 || item.spent !== true) fail('Invalid Garment Token receipt resources');
  }
  try { JSON.stringify(value); } catch { fail('Garment Token checkpoint must be JSON-safe'); }
  return true;
}
function ensureSetup(rt) {
  if (!rt?.state) fail('Runtime state is required');
  const binding = bindingFor(rt), existing = rt.state.garmentWardItems;
  if (existing === undefined) return null;
  validateStored(rt, existing, binding);
  return existing;
}
function setup(rt) {
  const binding = bindingFor(rt), existing = rt.state?.garmentWardItems;
  if (existing === undefined) rt.state.garmentWardItems = newStore(binding);
  else validateStored(rt, existing, binding);
  epochs.set(rt, (epochs.get(rt) || 0) + 1);
  return true;
}
function beginHaunt(rt) {
  if (!rt?.state || rt.state.lifecycle !== 'RUNNING') fail('A running haunt is required');
  const binding = bindingFor(rt), old = rt.state.garmentWardItems;
  if (old === undefined) rt.state.garmentWardItems = newStore(binding);
  else {
    validateStored(rt, old, old.binding);
    const sameSession = old.binding.stateId === binding.stateId && old.binding.roomId === binding.roomId;
    if (!sameSession) fail('Cannot reset Garment Token state across a different session or room');
    const sameHaunt = JSON.stringify(old.binding.haunt) === JSON.stringify(binding.haunt);
    if (!sameHaunt) rt.state.garmentWardItems = newStore(binding);
    else if (bindingKey(old.binding) !== bindingKey(binding)) rt.state.garmentWardItems = {...old, binding: clone(binding)};
    else validateStored(rt, old, binding);
  }
  epochs.set(rt, (epochs.get(rt) || 0) + 1);
  return true;
}
function validateState(rt, candidate = rt?.state?.garmentWardItems) {
  if (candidate === undefined) return true;
  return validateStored(rt, candidate, bindingFor(rt));
}
function reset(rt) {
  if (!rt?.state) return false;
  if (rt.state.garmentWardItems !== undefined) validateStored(rt, rt.state.garmentWardItems, bindingFor(rt));
  epochs.set(rt, (epochs.get(rt) || 0) + 1);
  return true;
}
function usedEntry(store, actorId) { return store.used.find(entry => entry.actorId === actorId) || null; }
function queryValidated(rt, request, parsed) {
  const store = ensureSetup(rt);
  if (!store) return { blocked: false, reason: 'not-initialized' };
  const collision = store.used.find(entry => entry.incomingId === request.incomingId);
  if (collision && (collision.actorId !== request.subjectId || collision.signature !== parsed.signature)) fail('Incoming curse ID was reused with different status data');
  const prior = usedEntry(store, request.subjectId);
  if (prior) {
    if (prior.incomingId === request.incomingId) {
      if (prior.signature !== parsed.signature) fail('Incoming curse ID was reused with different status data');
      return { blocked: true, replay: true, receipt: clone(prior.receipt) };
    }
    return { blocked: false, reason: 'haunt-budget-spent' };
  }
  if (rt.state.lifecycle !== 'RUNNING') return { blocked: false, reason: 'terminal' };
  if (request.phaseId !== undefined && request.phaseId !== phase(rt)) return { blocked: false, reason: 'stale-phase' };
  const item = itemCandidates(rt, request.subjectId)[0];
  if (!item) return { blocked: false, reason: 'no-worn-token' };
  return { blocked: true, replay: false, itemId: item.id };
}
function queryIncomingCurse(rt, request) {
  return queryValidated(rt, request, validateIncoming(rt, request, { allowStalePhase: true }));
}
function stateFingerprint(rt, request, itemId, parsed) {
  const actor = rt.state.players[request.subjectId], item = rt.state.items[itemId];
  return JSON.stringify({
    lifecycle: rt.state.lifecycle,
    binding: parsed.binding,
    phaseId: phase(rt),
    generation: rt.state.generation,
    roomId: rt.state.roomId ?? rt.state.physicalRoomId ?? rt.room?.id ?? rt.state.id,
    actor: { id: actor.id, connected: actor.connected, health: actor.health, nodeRole: actor.nodeRole, inventory: actor.inventory.slice().sort() },
    item: { id: item.id, owner: item.owner, typeId: item.typeId, uses: item.uses, spent: item.spent, worn: item.worn },
    used: rt.state.garmentWardItems?.used ?? null
  });
}
function prepareBlock(rt, request) {
  const capturedState = rt?.state, capturedRoom = rt?.room, capturedActor = capturedState?.players?.[request?.subjectId];
  const parsed = validateIncoming(rt, request, { allowStalePhase: true });
  const check = queryValidated(rt, request, parsed);
  if (!check.blocked) return { blocked: false, reason: check.reason };
  if (rt.state !== capturedState || rt.room !== capturedRoom || rt.state?.players?.[request.subjectId] !== capturedActor) fail('Garment Token plan context changed');
  const isReplay = check.replay === true;
  if (!isReplay && rt.state.lifecycle !== 'RUNNING') return { blocked: false, reason: 'terminal' };
  const itemId = isReplay ? check.receipt.itemId : check.itemId;
  const authority = {
    rt,
    state: rt.state,
    room: rt.room,
    store: rt.state.garmentWardItems,
    used: rt.state.garmentWardItems?.used,
    actor: rt.state.players[request.subjectId],
    item: rt.state.items?.[itemId],
    epoch: epochs.get(rt) || 0,
    bindingKey: bindingKey(parsed.binding),
    request: clone(request),
    signature: parsed.signature,
    itemId,
    incomingId: request.incomingId,
    actorId: request.subjectId,
    preparedAt: parsed.now,
    fingerprint: isReplay ? null : stateFingerprint(rt, request, itemId, parsed),
    replay: isReplay
  };
  const token = Object.freeze(Object.create(null));
  plans.set(token, authority);
  return Object.freeze({ blocked: true, replay: isReplay, plan: token });
}
function receiptFor(store, actorId, incomingId, signature) {
  const entry = usedEntry(store, actorId);
  if (!entry || entry.incomingId !== incomingId) return null;
  if (entry.signature !== signature) fail('Incoming curse ID was reused with different status data');
  return entry.receipt;
}
function commitBlock(rt, token) {
  const auth = plans.get(token);
  if (!auth || auth.rt !== rt || auth.state !== rt.state) fail('Invalid or foreign Garment Token plan');
  if (usedPlans.has(token)) fail('Garment Token plan was already committed');
  if (rt.room !== auth.room || rt.state.garmentWardItems !== auth.store || rt.state.garmentWardItems?.used !== auth.used || rt.state.players?.[auth.actorId] !== auth.actor || rt.state.items?.[auth.itemId] !== auth.item) fail('Garment Token plan context changed');
  const parsed = validateIncoming(rt, auth.request, { allowStalePhase: auth.replay });
  if (parsed.signature !== auth.signature || bindingKey(parsed.binding) !== auth.bindingKey) fail('Garment Token plan context changed');
  if ((epochs.get(rt) || 0) !== auth.epoch) fail('Garment Token plan was reset');
  const store = ensureSetup(rt);
  if (!store) fail('Garment Token state is not initialized');
  if (rt.state !== auth.state || rt.room !== auth.room || rt.state.garmentWardItems !== auth.store || rt.state.garmentWardItems?.used !== auth.used || rt.state.players?.[auth.actorId] !== auth.actor || rt.state.items?.[auth.itemId] !== auth.item) fail('Garment Token plan context changed');
  const collision = store.used.find(entry => entry.incomingId === auth.incomingId);
  if (collision && (collision.actorId !== auth.actorId || collision.signature !== auth.signature)) fail('Incoming curse ID was reused with different status data');
  const replay = receiptFor(store, auth.actorId, auth.incomingId, auth.signature);
  if (replay) {
    usedPlans.add(token);
    return clone(replay);
  }
  if (auth.replay) fail('Garment Token replay receipt no longer exists');
  if (auth.request.phaseId !== undefined && auth.request.phaseId !== phase(rt)) fail('Garment Token incoming curse belongs to a stale phase');
  if (rt.state.lifecycle !== 'RUNNING') fail('Scenario is not running');
  const now = parsed.now;
  if (now < auth.preparedAt) fail('Runtime clock moved backwards after Garment Token planning');
  if (stateFingerprint(rt, auth.request, auth.itemId, parsed) !== auth.fingerprint) fail('Garment Token plan became stale');
  if (usedEntry(store, auth.actorId)) fail('Garment Token haunt budget was spent');
  const item = rt.state.items?.[auth.itemId];
  if (!item || item.id !== auth.itemId || item.owner !== auth.actorId || item.typeId !== ROW.id || item.worn !== true || item.uses !== ROW.uses || item.spent !== false || !rt.state.players[auth.actorId].inventory.includes(auth.itemId)) fail('Worn Garment Token is no longer eligible');
  const writableDataProperty = (object, key) => {
    const descriptor = Object.getOwnPropertyDescriptor(object, key);
    return Boolean(descriptor && own(descriptor, 'value') && descriptor.writable === true);
  };
  if (!plain(item) || !writableDataProperty(item, 'uses') || !writableDataProperty(item, 'spent') || !Array.isArray(store.used) || Object.getPrototypeOf(store.used) !== Array.prototype || !Object.isExtensible(store.used) || !writableDataProperty(store.used, 'length') || store.used.length >= 0xffffffff || Object.keys(store.used).some(key => !/^\d+$/.test(key) && key !== 'length')) fail('Garment Token state is not writable');

  const receipt = { blocked: true, sourceId: ROW.id, itemId: item.id, actorId: auth.actorId, incomingId: auth.incomingId };
  // No user callback runs between these synchronous state writes. The private
  // receipt makes a failed downstream observer retry the same blocked event.
  item.uses = 0;
  item.spent = true;
  store.used.push({ actorId: auth.actorId, itemId: item.id, incomingId: auth.incomingId, signature: auth.signature, receipt: clone(receipt) });
  usedPlans.add(token);
  return receipt;
}
function acceptIncomingCurse(rt, request) {
  const prepared = prepareBlock(rt, request);
  return prepared.blocked ? commitBlock(rt, prepared.plan) : prepared;
}
function snapshot(rt, actorId) {
  if (typeof actorId !== 'string' || !rt?.state?.players?.[actorId]) fail('Unknown snapshot participant');
  const player = rt.state.players[actorId];
  if (rt.state.lifecycle !== 'RUNNING') return { sourceId: ROW.id, active: false, wornItemIds: [], blockedThisHaunt: false };
  const store = rt.state.garmentWardItems;
  if (store !== undefined) validateStored(rt, store, bindingFor(rt));
  const worn = itemCandidates(rt, actorId).map(item => item.id);
  return { sourceId: ROW.id, active: true, wornItemIds: worn, blockedThisHaunt: Boolean(store && usedEntry(store, actorId)) };
}

function validateDefinition(definition = ROW) {
  if (!definition || definition.id !== ROW.id || definition.operation !== ROW.operation || definition.uses !== ROW.uses || definition.sanityCost !== ROW.sanityCost || definition.cooldownMs !== ROW.cooldownMs || definition.source?.rowSha256 !== ROW.source.rowSha256) fail('Garment Token definition does not match its source row');
  return true;
}

module.exports = {
  DATA, ROW, validateDefinition, setup, beginHaunt, reset, validateState,
  snapshot, queryIncomingCurse, prepareBlock, commitBlock, acceptIncomingCurse
};
