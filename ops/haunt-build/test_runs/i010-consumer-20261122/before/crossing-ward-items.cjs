'use strict';

// I-010 isolated timed anchor wards. This module is intentionally not imported
// by World until the owning integration lane wires the real use/cross/light paths.
const fs = require('node:fs');
const path = require('node:path');
const C = require('./catalog.cjs');
const Room = require('../contract.cjs');
const Web = require('./web-haunts.cjs');

const DATA = JSON.parse(fs.readFileSync(path.join(__dirname, 'crossing-ward-items.json'), 'utf8').replace(/^\uFEFF/, ''));
const ITEMS = new Map(DATA.items.map(row => [row.id, deepFreeze(row)]));
const PLANS = new WeakMap();
const CLOCK = new WeakMap();
const RESET = new WeakMap();
const APPROVED = new Map(Room.layouts.map(x => [x.roomId, { schemaVersion: x.schemaVersion, frameId: x.frameId, graph: JSON.stringify(x.graph) }]));
const DOORS = new Set(['tribute-door']);
const fail = message => { throw new Error(message); };
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const clone = x => JSON.parse(JSON.stringify(x));
const isRecord = x => !!x && typeof x === 'object' && !Array.isArray(x);
const safe = x => Number.isSafeInteger(x) && x >= 0;
const text = x => typeof x === 'string' && x.length > 0 && x.length <= 120;
const keysAre = (x, names) => isRecord(x) && Object.keys(x).sort().join(',') === names.split(',').sort().join(',');

function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

function validateDefinition(row) {
  if (!row || !/^D\d+$/.test(row.id || '') || !text(row.name) || row.status !== 'DRAFT'
    || !Number.isSafeInteger(row.uses) || row.uses < 1 || !safe(row.sanityCost)
    || !safe(row.cooldownMs) || !safe(row.durationMs) || row.durationMs < 1
    || row.operation !== 'timed_anchor_crossing_ward' || !row.source
    || !Number.isSafeInteger(row.source.line) || !/^[a-f0-9]{64}$/.test(row.source.rowSha256 || '')
    || typeof row.source.text !== 'string' || !row.source.text.length) fail('Invalid crossing ward source definition');
  if (row.id === 'D203' && (row.doorOnly !== false || row.emitsAnchorLight !== true
    || !Array.isArray(row.blockedSpecies) || row.blockedSpecies.length !== 1 || row.blockedSpecies[0] !== 'ghost'
    || row.uses !== 2 || row.sanityCost !== 10 || row.cooldownMs !== 30000 || row.durationMs !== 30000)) fail('Invalid D203 source parameters');
  if (row.id === 'D259' && (row.doorOnly !== true || row.emitsAnchorLight !== false || row.blockedSpecies !== 'all'
    || row.uses !== 2 || row.sanityCost !== 0 || row.cooldownMs !== 20000 || row.durationMs !== 30000)) fail('Invalid D259 source parameters');
  return true;
}
for (const row of DATA.items) validateDefinition(row);

function identity(state) {
  const hasExt = isRecord(state.extensions) && own(state.extensions, 'campaign');
  const hasLegacy = own(state, 'campaign');
  let campaign;
  if (hasExt) campaign = state.extensions.campaign;
  else if (hasLegacy) campaign = state.campaign;
  if (hasExt || hasLegacy) {
    if (!isRecord(campaign) || !text(campaign.runId) || !text(campaign.phaseId)) return null;
    const phaseId = campaign.phaseId;
    return { runId: campaign.runId, phaseId };
  }
  if (!text(state.id)) return null;
  const phaseId = state.phaseId === undefined ? state.id : state.phaseId;
  if (!text(phaseId)) return null;
  return { runId: text(state.hauntId) ? state.hauntId : state.id, phaseId };
}

function context(rt, requireRunning = false) {
  const s = rt?.state, room = rt?.room;
  if (!s || requireRunning && s.lifecycle !== 'RUNNING' || !text(s.id) || !text(s.scenarioId)
    || !Number.isSafeInteger(s.generation) || s.generation < 1 || !room) return null;
  const roomId = s.roomId || room.roomId, approved = APPROVED.get(roomId);
  if (!text(roomId) || room.roomId !== roomId || s.roomId !== roomId
    || s.physicalRoomId !== undefined && s.physicalRoomId !== roomId
    || room.schemaVersion !== approved?.schemaVersion || room.frameId !== approved?.frameId
    || s.frameId !== room.frameId || s.roomRevision !== room.revision
    || !Number.isSafeInteger(room.revision) || room.revision < 0) return null;
  let graph;
  try { graph = JSON.stringify(room.graph); } catch { return null; }
  if (graph !== approved.graph) return null;
  try { Room.validateRoom(room, Room.layouts.find(x => x.roomId === roomId)); }
  catch { return null; }
  const campaign = identity(s);
  if (!campaign) return null;
  const anchors = Array.isArray(s.anchorIds) ? s.anchorIds : C.roles;
  if (!Array.isArray(anchors) || anchors.some(x => !C.roles.includes(x)) || new Set(anchors).size !== anchors.length) return null;
  return { state: s, room, stateId: s.id, scenarioId: s.scenarioId, generation: s.generation,
    roomId, frameId: room.frameId, roomRevision: room.revision, graph, anchors: anchors.slice(), ...campaign };
}

function rawNow(rt) {
  const now = rt?.now?.();
  return safe(now) ? now : null;
}
function clockValid(rt, state, now) {
  const prior = CLOCK.get(rt);
  return now !== null && (!prior || prior.state !== state || now >= prior.now);
}
function observedNow(rt, state, now = rawNow(rt)) {
  if (now === null) return null;
  const prior = CLOCK.get(rt);
  if (prior?.state === state && now < prior.now) return null;
  CLOCK.set(rt, { state, now: Math.max(prior?.state === state ? prior.now : 0, now) });
  return now;
}

function empty(ctx) {
  return { version: 1, stateId: ctx.stateId, scenarioId: ctx.scenarioId, generation: ctx.generation,
    roomId: ctx.roomId, frameId: ctx.frameId, roomRevision: ctx.roomRevision, runId: ctx.runId, phaseId: ctx.phaseId,
    nextPlacement: 1, placements: [] };
}

function validateValue(value, ctx, savedAt) {
  if (!safe(savedAt) || !keysAre(value, 'frameId,generation,nextPlacement,phaseId,placements,roomId,roomRevision,runId,scenarioId,stateId,version')
    || value.version !== 1 || value.stateId !== ctx.stateId || value.scenarioId !== ctx.scenarioId
    || value.generation !== ctx.generation || value.roomId !== ctx.roomId || value.frameId !== ctx.frameId
    || value.roomRevision !== ctx.roomRevision || value.runId !== ctx.runId || value.phaseId !== ctx.phaseId
    || !Number.isSafeInteger(value.nextPlacement) || value.nextPlacement < 1 || !Array.isArray(value.placements)) return false;
  const ids = new Set();
  for (const p of value.placements) {
    if (!keysAre(p, 'anchorId,actorId,doorOnly,expiresAt,itemId,phaseId,placedAt,placementId,roomId,sourceId,speciesFilter,emitsAnchorLight')
      || !['D203','D259'].includes(p.sourceId) || !text(p.actorId) || !text(p.itemId) || !text(p.phaseId)
      || p.phaseId !== ctx.phaseId || p.phaseId !== value.phaseId
      || !C.roles.includes(p.anchorId) || p.roomId !== ctx.roomId || !text(p.placementId)
      || ids.has(p.placementId) || !safe(p.placedAt) || p.placedAt > savedAt || !safe(p.expiresAt)
      || !Number.isSafeInteger(p.placedAt + 30000) || p.expiresAt !== p.placedAt + 30000
      || p.doorOnly !== (p.sourceId === 'D259')
      || p.emitsAnchorLight !== (p.sourceId === 'D203')
      || JSON.stringify(p.speciesFilter) !== JSON.stringify(p.sourceId === 'D203' ? ['ghost'] : 'all')
      || p.sourceId === 'D259' && !DOORS.has(p.anchorId)
      || !ctx.state.players?.[p.actorId] || ctx.state.players[p.actorId].id !== p.actorId
      || !ctx.state.items?.[p.itemId] || ctx.state.items[p.itemId].id !== p.itemId || ctx.state.items[p.itemId].typeId !== p.sourceId
      || !Room.resolvePlacement(ctx.room, p.anchorId).ok) return false;
    const suffix = p.placementId.startsWith(`${ctx.stateId}:`) ? p.placementId.slice(ctx.stateId.length + 1) : '';
    if (!/^[1-9]\d*$/.test(suffix) || !Number.isSafeInteger(Number(suffix)) || Number(suffix) >= value.nextPlacement) return false;
    ids.add(p.placementId);
  }
  return value.nextPlacement > 0;
}

function validateState(rt, value = rt?.state?.crossingWardItemsI010) {
  const boundState = rt?.state, boundRoom = rt?.room, now = rawNow(rt);
  const ctx = rt?.state === boundState && rt?.room === boundRoom ? context(rt) : null;
  if (!ctx || !clockValid(rt, boundState, now)) return false;
  return value === undefined || validateValue(value, ctx, now);
}

function setup(rt) {
  const boundState = rt?.state, boundRoom = rt?.room, now = observedNow(rt, boundState);
  const ctx = rt?.state === boundState && rt?.room === boundRoom ? context(rt, true) : null;
  if (!ctx || now === null) return false;
  if (rt.state.crossingWardItemsI010 === undefined) rt.state.crossingWardItemsI010 = empty(ctx);
  return validateValue(rt.state.crossingWardItemsI010, ctx, now);
}

function reset(rt) {
  if (!rt?.state) return false;
  RESET.set(rt, (RESET.get(rt) || 0) + 1);
  delete rt.state.crossingWardItemsI010;
  return true;
}

function activeWebState(state) {
  const web = state?.extensions?.webHaunts;
  return Web.owns(state?.scenarioId) && isRecord(web) && web.schema === 'web-haunt-state/1'
    && web.scenarioId === state.scenarioId && web.status === 'ACTIVE' ? web : null;
}

function requireWebFree(state, actorId) {
  const web = activeWebState(state);
  if (!web) return;
  if (!isRecord(web.participants) || web.participants[actorId]?.status !== 'FREE') fail('Participant must be free');
}

function writableData(object, key, allowMissing = false) {
  if (!object || typeof object !== 'object') return false;
  const descriptor = Object.getOwnPropertyDescriptor(object, key);
  if (!descriptor) return allowMissing && Object.isExtensible(object);
  return own(descriptor, 'value') && descriptor.writable === true;
}

function actorItem(rt, actorId, itemId, row, now) {
  const actor = rt.state.players?.[actorId], item = rt.state.items?.[itemId];
  if (!actor || actor.id !== actorId || actor.connected !== true || !Number.isFinite(actor.health) || actor.health <= 0) fail('Actor must be connected and living');
  if (!C.roles.includes(actor.nodeRole) || (actor.roomId !== undefined && actor.roomId !== rt.state.roomId)
    || (actor.physicalRoomId !== undefined && actor.physicalRoomId !== rt.state.roomId)) fail('Actor is outside the authorized room');
  if (!Number.isFinite(actor.sanity) || actor.sanity < row.sanityCost) fail('Insufficient Sanity');
  requireWebFree(rt.state, actorId);
  if (!item || item.id !== itemId || item.typeId !== row.id || item.owner !== actorId
    || !Array.isArray(actor.inventory) || !actor.inventory.includes(itemId)) fail('Source item must be owned and carried');
  if (!Number.isSafeInteger(item.uses) || item.uses < 1 || item.uses > row.uses || item.spent !== false) fail('Item stock is malformed or exhausted');
  if (!own(item, 'readyAt') || !safe(item.readyAt) || now < item.readyAt) fail('Item is cooling down or has malformed clock state');
  return { actor, item };
}

function select(rt, request) {
  if (!isRecord(request)) fail('Invalid crossing ward request');
  const boundState = rt?.state, boundRoom = rt?.room;
  const item = boundState?.items?.[request.itemId], row = ITEMS.get(item?.typeId);
  if (!row) fail('Item is not a source-defined crossing ward');
  const now = observedNow(rt, boundState);
  const ctx = rt?.state === boundState && rt?.room === boundRoom ? context(rt, true) : null;
  if (!ctx || now === null) fail('Crossing ward runtime is not valid and running');
  const { actor, item: owned } = actorItem(rt, request.actorId, request.itemId, row, now);
  if (typeof request.target !== 'string' || !request.target.startsWith('anchor:')) fail('Choose an anchor target');
  const anchorId = request.target.slice(7);
  const resolved = Room.resolvePlacement(rt.room, anchorId);
  if (!ctx.anchors.includes(anchorId) || actor.nodeRole !== anchorId || !resolved.ok || resolved.roomId !== ctx.roomId) fail('Place at your current canonical anchor');
  if (row.doorOnly && !DOORS.has(anchorId)) fail('D259 can only seal the mapped door anchor');
  const prior = rt.state.crossingWardItemsI010;
  if (prior !== undefined && !validateValue(prior, ctx, now)) fail('Invalid crossing ward checkpoint state');
  if (!Number.isSafeInteger(now + row.durationMs) || !Number.isSafeInteger(now + row.cooldownMs)) fail('Clock exceeds safe expiry range');
  return { ctx, now, row, actor, item: owned, anchorId, prior };
}

function fingerprint(rt, auth) {
  const actor = rt.state.players?.[auth.actorId], item = rt.state.items?.[auth.itemId];
  return JSON.stringify({
    lifecycle: rt.state.lifecycle, id: rt.state.id, scenarioId: rt.state.scenarioId, generation: rt.state.generation,
    roomId: rt.state.roomId, physicalRoomId: rt.state.physicalRoomId, room: rt.room,
    campaign: identity(rt.state), anchorIds: rt.state.anchorIds || null,
    actor: actor && { id: actor.id, connected: actor.connected, health: actor.health, sanity: actor.sanity,
      nodeRole: actor.nodeRole, roomId: actor.roomId, physicalRoomId: actor.physicalRoomId, inventory: actor.inventory },
    item: item && { id: item.id, typeId: item.typeId, owner: item.owner, uses: item.uses, spent: item.spent, readyAt: item.readyAt },
    webHaunts: rt.state.extensions?.webHaunts || null,
    crossingWardItemsI010: rt.state.crossingWardItemsI010 || null
  });
}

function prepare(rt, request) {
  const found = select(rt, request);
  const auth = { ...found, rt, state: rt.state, room: rt.room, actorId: request.actorId, itemId: request.itemId,
    target: request.target, resetVersion: RESET.get(rt) || 0,
    storeRef: found.prior, storeSignature: found.prior === undefined ? null : JSON.stringify(found.prior) };
  auth.signature = fingerprint(rt, auth);
  const plan = Object.freeze({ sourceId: found.row.id, actorId: request.actorId, itemId: request.itemId, target: request.target });
  PLANS.set(plan, { ...auth, used: false });
  return plan;
}

function commit(rt, plan) {
  const auth = plan && typeof plan === 'object' ? PLANS.get(plan) : null;
  if (!auth || auth.rt !== rt || auth.used || plan.sourceId !== auth.row.id || plan.actorId !== auth.actorId
    || plan.itemId !== auth.itemId || plan.target !== auth.target) fail('Invalid, forged, or reused crossing ward plan');
  const now = observedNow(rt, rt?.state);
  // now() can be an integration callback. Rebuild context and revalidate all bound values afterward.
  const current = select(rt, { actorId: auth.actorId, itemId: auth.itemId, target: auth.target });
  if (now === null || current.now < auth.now || current.now < now || rt.state !== auth.state || rt.room !== auth.room
    || (RESET.get(rt) || 0) !== auth.resetVersion || current.row !== auth.row || current.actor !== auth.actor || current.item !== auth.item
    || current.ctx.stateId !== auth.ctx.stateId || current.ctx.scenarioId !== auth.ctx.scenarioId
    || current.ctx.generation !== auth.ctx.generation || current.ctx.roomId !== auth.ctx.roomId
    || current.ctx.runId !== auth.ctx.runId || current.ctx.phaseId !== auth.ctx.phaseId
    || current.anchorId !== auth.anchorId || fingerprint(rt, auth) !== auth.signature) fail('Stale crossing ward plan');
  auth.used = true;
  PLANS.delete(plan);
  const { state } = rt, actor = auth.actor, item = auth.item;
  const liveStore = state.crossingWardItemsI010;
  if (auth.storeRef !== undefined && JSON.stringify(auth.storeRef) !== auth.storeSignature) fail('Detached crossing ward store was modified');
  const data = liveStore === undefined ? empty(current.ctx) : clone(liveStore);
  if (!Number.isSafeInteger(data.nextPlacement) || data.nextPlacement < 1
    || !Number.isSafeInteger(data.nextPlacement + 1)) fail('Crossing ward placement counter is exhausted');
  const placementId = `${current.ctx.stateId}:${data.nextPlacement}`;
  const placement = { sourceId: auth.row.id, placementId, itemId: item.id, actorId: actor.id,
    roomId: current.ctx.roomId, phaseId: current.ctx.phaseId, anchorId: auth.anchorId, speciesFilter: auth.row.blockedSpecies,
    doorOnly: auth.row.doorOnly, emitsAnchorLight: auth.row.emitsAnchorLight,
    placedAt: current.now, expiresAt: current.now + auth.row.durationMs };
  // Validate every write destination before consuming the capability or charging.
  if (!writableData(actor, 'sanity') || !writableData(item, 'uses') || !writableData(item, 'spent')
    || !writableData(item, 'readyAt') || !writableData(state, 'crossingWardItemsI010', true)) fail('Crossing ward commit destination is not writable');
  data.nextPlacement += 1;
  data.placements.push(placement);
  if (!validateValue(data, current.ctx, current.now)) fail('Staged crossing ward state is invalid');
  const oldSanity = actor.sanity, oldUses = item.uses, oldSpent = item.spent, oldReadyAt = item.readyAt;
  const oldStoreDescriptor = Object.getOwnPropertyDescriptor(state, 'crossingWardItemsI010');
  auth.used = true;
  PLANS.delete(plan);
  try {
    actor.sanity = oldSanity - auth.row.sanityCost;
    item.uses = oldUses - 1;
    item.spent = item.uses === 0;
    item.readyAt = current.now + auth.row.cooldownMs;
    state.crossingWardItemsI010 = data;
  } catch (error) {
    actor.sanity = oldSanity;
    item.uses = oldUses;
    item.spent = oldSpent;
    item.readyAt = oldReadyAt;
    if (oldStoreDescriptor) Object.defineProperty(state, 'crossingWardItemsI010', oldStoreDescriptor);
    else delete state.crossingWardItemsI010;
    throw error;
  }
  return { sourceId: auth.row.id, placementId, anchorId: auth.anchorId, expiresAt: placement.expiresAt,
    event: { type: 'crossing-ward-placed', actorId: actor.id, data: { sourceId: auth.row.id, itemId: item.id, anchorId: auth.anchorId, expiresAt: placement.expiresAt } } };
}

function use(rt, request) { return commit(rt, prepare(rt, request)); }

function livePlacements(rt, now) {
  const ctx = context(rt, true);
  if (!ctx || !safe(now)) return [];
  const value = rt.state.crossingWardItemsI010;
  if (value === undefined || !validateValue(value, ctx, now)) return [];
  return value.placements.filter(p => now < p.expiresAt && p.roomId === ctx.roomId);
}

function canCross(rt, { monsterId, fromAnchorId, toAnchorId } = {}) {
  const boundState = rt?.state, boundRoom = rt?.room, now = rawNow(rt);
  const ctx = rt?.state === boundState && rt?.room === boundRoom ? context(rt, true) : null;
  if (!ctx || !clockValid(rt, boundState, now) || !text(monsterId) || !ctx.anchors.includes(fromAnchorId) || !ctx.anchors.includes(toAnchorId)
    || fromAnchorId === toAnchorId || !rt.room.graph.edges.some(([a, b]) => a === fromAnchorId && b === toAnchorId || a === toAnchorId && b === fromAnchorId)) return false;
  const stored = rt.state.crossingWardItemsI010;
  if (stored !== undefined && !validateValue(stored, ctx, now)) return false;
  const monster = rt.state.monsters?.[monsterId];
  if (!monster || monster.id !== monsterId || !text(monster.species) || monster.nodeRole !== fromAnchorId
    || monster.roomId !== undefined && monster.roomId !== ctx.roomId
    || monster.physicalRoomId !== undefined && monster.physicalRoomId !== ctx.roomId) return false;
  for (const p of livePlacements(rt, now)) {
    if (p.doorOnly && !DOORS.has(p.anchorId)) continue;
    if (p.anchorId !== fromAnchorId && p.anchorId !== toAnchorId) continue;
    if (p.speciesFilter === 'all' || Array.isArray(p.speciesFilter) && p.speciesFilter.includes(monster.species)) return false;
  }
  return true;
}

function lightAt(rt, anchorId) {
  const boundState = rt?.state, boundRoom = rt?.room, now = rawNow(rt);
  const ctx = rt?.state === boundState && rt?.room === boundRoom ? context(rt, true) : null;
  if (!ctx || !ctx.anchors.includes(anchorId) || !clockValid(rt, boundState, now)) return false;
  return livePlacements(rt, now).some(p => p.sourceId === 'D203' && p.emitsAnchorLight && p.anchorId === anchorId);
}

function snapshot(rt) {
  const boundState = rt?.state, boundRoom = rt?.room, now = rawNow(rt);
  const ctx = rt?.state === boundState && rt?.room === boundRoom ? context(rt, true) : null;
  if (!ctx || !clockValid(rt, boundState, now)) return { placements: [], litAnchors: [] };
  const placements = livePlacements(rt, now).map(p => ({ sourceId: p.sourceId, anchorId: p.anchorId,
    doorOnly: p.doorOnly, emitsAnchorLight: p.emitsAnchorLight, expiresAt: p.expiresAt }));
  return { placements, litAnchors: [...new Set(placements.filter(p => p.emitsAnchorLight).map(p => p.anchorId))] };
}

function tick(rt) {
  const boundState = rt?.state, boundRoom = rt?.room, now = observedNow(rt, boundState);
  const ctx = rt?.state === boundState && rt?.room === boundRoom ? context(rt, true) : null;
  if (!ctx || now === null || rt.state.crossingWardItemsI010 === undefined) return 0;
  const current = rt.state.crossingWardItemsI010;
  if (!validateValue(current, ctx, now)) fail('Invalid crossing ward checkpoint state');
  const before = current.placements.length;
  current.placements = current.placements.filter(p => now < p.expiresAt);
  return before - current.placements.length;
}

module.exports = { DATA, ITEMS, validateDefinition, definition: id => ITEMS.get(id) || null,
  setup, reset, validateState, prepare, commit, use, canCross, lightAt, snapshot, tick };
