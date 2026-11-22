'use strict';

// I-010 isolated timed anchor wards. This module is intentionally not imported
// by World until the owning integration lane wires the real use/cross/light paths.
const fs = require('node:fs');
const path = require('node:path');
const C = require('./catalog.cjs');
const Room = require('../contract.cjs');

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
    if (!isRecord(campaign) || !text(campaign.runId)) return null;
    const phaseId = campaign.phaseId === undefined ? null : campaign.phaseId;
    if (phaseId !== null && !text(phaseId)) return null;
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
    roomId: ctx.roomId, frameId: ctx.frameId, roomRevision: ctx.roomRevision, runId: ctx.runId,
    nextPlacement: 1, placements: [] };
}

function validateValue(value, ctx, savedAt) {
  if (!safe(savedAt) || !keysAre(value, 'frameId,generation,nextPlacement,placements,roomId,roomRevision,runId,scenarioId,stateId,version')
    || value.version !== 1 || value.stateId !== ctx.stateId || value.scenarioId !== ctx.scenarioId
    || value.generation !== ctx.generation || value.roomId !== ctx.roomId || value.frameId !== ctx.frameId
    || value.roomRevision !== ctx.roomRevision || value.runId !== ctx.runId
    || !Number.isSafeInteger(value.nextPlacement) || value.nextPlacement < 1 || !Array.isArray(value.placements)) return false;
  const ids = new Set();
  for (const p of value.placements) {
    if (!keysAre(p, 'anchorId,actorId,doorOnly,expiresAt,itemId,placedAt,placementId,roomId,sourceId,speciesFilter,emitsAnchorLight')
      || !['D203','D259'].includes(p.sourceId) || !text(p.actorId) || !text(p.itemId)
      || !C.roles.includes(p.anchorId) || p.roomId !== ctx.roomId || !text(p.placementId)
      || ids.has(p.placementId) || !safe(p.placedAt) || p.placedAt > savedAt || !safe(p.expiresAt)
      || !Number.isSafeInteger(p.placedAt + 30000) || p.expiresAt !== p.placedAt + 30000
      || p.doorOnly !== (p.sourceId === 'D259')
      || p.emitsAnchorLight !== (p.sourceId === 'D203')
      || JSON.stringify(p.speciesFilter) !== JSON.stringify(p.sourceId === 'D203' ? ['ghost'] : 'all')
      || p.sourceId === 'D259' && !DOORS.has(p.anchorId)) return false;
    ids.add(p.placementId);
  }
  return value.nextPlacement > 0 && value.placements.every(p => Number(p.placementId.split(':').at(-1)) < value.nextPlacement);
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

function actorItem(rt, actorId, itemId, row, now) {
  const actor = rt.state.players?.[actorId], item = rt.state.items?.[itemId];
  if (!actor || actor.id !== actorId || actor.connected !== true || !Number.isFinite(actor.health) || actor.health <= 0) fail('Actor must be connected and living');
  if (!C.roles.includes(actor.nodeRole) || (actor.roomId !== undefined && actor.roomId !== rt.state.roomId)
    || (actor.physicalRoomId !== undefined && actor.physicalRoomId !== rt.state.roomId)) fail('Actor is outside the authorized room');
  if (!Number.isFinite(actor.sanity) || actor.sanity < row.sanityCost) fail('Insufficient Sanity');
  if (!item || item.id !== itemId || item.typeId !== row.id || item.owner !== actorId
    || !Array.isArray(actor.inventory) || !actor.inventory.includes(itemId)) fail('Source item must be owned and carried');
  if (!Number.isSafeInteger(item.uses) || item.uses < 1 || item.spent === true) fail('Item is exhausted');
  if (!safe(item.readyAt || 0) || now < (item.readyAt || 0)) fail('Item is cooling down');
  return { actor, item };
}

function select(rt, request) {
  if (!isRecord(request)) fail('Invalid crossing ward request');
  const boundState = rt?.state, boundRoom = rt?.room;
  const item = boundState?.items?.[request.itemId], row = ITEMS.get(item?.typeId);
  if (!row) fail('Item is not a source-defined crossing ward');
  const now = observedNow(rt, boundState);
  const ctx = rt?.state === boundState && rt?.room === boundRoom ? context(rt, true) : null;
  if (!ctx || now === null || typeof rt.event !== 'function') fail('Crossing ward runtime is not valid and running');
  const { actor, item: owned } = actorItem(rt, request.actorId, request.itemId, row, now);
  if (typeof request.target !== 'string' || !request.target.startsWith('anchor:')) fail('Choose an anchor target');
  const anchorId = request.target.slice(7);
  if (!ctx.anchors.includes(anchorId) || actor.nodeRole !== anchorId) fail('Place at your current canonical anchor');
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
    crossingWardItemsI010: rt.state.crossingWardItemsI010 || null
  });
}

function prepare(rt, request) {
  const found = select(rt, request);
  const auth = { ...found, rt, state: rt.state, room: rt.room, actorId: request.actorId, itemId: request.itemId,
    target: request.target, resetVersion: RESET.get(rt) || 0 };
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
  const data = auth.prior ? clone(auth.prior) : empty(current.ctx);
  const placementId = `${current.ctx.stateId}:${data.nextPlacement}`;
  const placement = { sourceId: auth.row.id, placementId, itemId: item.id, actorId: actor.id,
    roomId: current.ctx.roomId, anchorId: auth.anchorId, speciesFilter: auth.row.blockedSpecies,
    doorOnly: auth.row.doorOnly, emitsAnchorLight: auth.row.emitsAnchorLight,
    placedAt: current.now, expiresAt: current.now + auth.row.durationMs };
  // No external callbacks occur in the debit/effect transaction. Event failure after
  // this point is a paid commit; callers must retry through their idempotent receipt.
  actor.sanity -= auth.row.sanityCost;
  item.uses--;
  item.spent = item.uses === 0;
  item.readyAt = current.now + auth.row.cooldownMs;
  data.nextPlacement++;
  data.placements.push(placement);
  state.crossingWardItemsI010 = data;
  try { rt.event('crossing-ward-placed', actor.id, { sourceId: auth.row.id, itemId: item.id, anchorId: auth.anchorId, expiresAt: placement.expiresAt }); } catch { /* already committed */ }
  return { sourceId: auth.row.id, placementId, anchorId: auth.anchorId, expiresAt: placement.expiresAt };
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
  if (!monster || monster.id !== monsterId || !text(monster.species)) return false;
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
