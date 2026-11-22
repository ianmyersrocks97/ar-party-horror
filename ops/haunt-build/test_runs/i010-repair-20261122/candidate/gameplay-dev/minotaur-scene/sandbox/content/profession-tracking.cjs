'use strict';

const C = require('./catalog.cjs');
const Room = require('../contract.cjs');
const Data = require('./profession-tracking.json');

const PROFILE = 'profession-39';
const STATE_KEY = 'professionTracking';
const STATE_SCHEMA = 'profession-tracking-state/1';
const durations = Object.freeze({ 1: 10000, 2: 20000 });
const roles = new Set(C.roles);
const approvedRooms = new Map(Room.layouts.map(layout => [layout.roomId, {
  schemaVersion: layout.schemaVersion,
  frameId: layout.frameId,
  graph: JSON.stringify(layout.graph)
}]));
const planAuthority = new WeakMap();
const clockAuthority = new WeakMap();
const departureAuthority = new WeakMap();
function departureState(rt) {
  let value = departureAuthority.get(rt);
  if (!value) { value = { epoch: 0, revisions: new Map() }; departureAuthority.set(rt, value); }
  return value;
}

const own = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
const fail = message => { throw new Error(message); };
const validId = value => typeof value === 'string' && value.length > 0 && value.length <= 120;
const finiteNow = rt => {
  const now = rt?.now?.();
  return Number.isSafeInteger(now) && now >= 0 ? now : null;
};
const edge = (graph, a, b) => a !== b && graph.edges.some(pair =>
  Array.isArray(pair) && pair.length === 2 && (pair[0] === a && pair[1] === b || pair[0] === b && pair[1] === a));
const sameJson = (a, b) => {
  try { return JSON.stringify(a) === JSON.stringify(b); } catch { return false; }
};

function resolveRunPhase(rt) {
  const state = rt?.state;
  const extensions = state?.extensions;
  if (extensions && own(extensions, 'campaign')) {
    const campaign = extensions.campaign;
    if (!campaign || typeof campaign !== 'object' || Array.isArray(campaign)
      || !validId(campaign.runId) || !validId(campaign.phaseId)) return null;
    return { runId: campaign.runId, phaseId: campaign.phaseId };
  }
  if (state && own(state, 'campaign')) {
    const campaign = state.campaign;
    if (!campaign || typeof campaign !== 'object' || Array.isArray(campaign)
      || !validId(campaign.runId) || !validId(campaign.phaseId)) return null;
    return { runId: campaign.runId, phaseId: campaign.phaseId };
  }
  if (state && own(state, 'phaseId')) {
    if (!validId(state.phaseId)) return null;
    return { runId: state.id, phaseId: state.phaseId };
  }
  if (!validId(state?.id) || !validId(state?.scenarioId)) return null;
  return { runId: state.id, phaseId: state.scenarioId };
}

function roomContext(rt) {
  const state = rt?.state, room = rt?.room;
  const approved = approvedRooms.get(room?.roomId);
  if (!state || !room || !approved || room.schemaVersion !== approved.schemaVersion
    || room.frameId !== approved.frameId || !sameJson(room.graph, JSON.parse(approved.graph))) return null;
  if (state.roomId !== room.roomId || state.frameId !== room.frameId
    || !Number.isSafeInteger(room.revision) || room.revision < 0
    || state.roomRevision !== room.revision) return null;
  if (own(state, 'physicalRoomId') && state.physicalRoomId !== room.roomId) return null;
  const graph = room.graph;
  if (!Array.isArray(graph.nodes) || !Array.isArray(graph.edges)) return null;
  const graphNodes = new Set(graph.nodes.map(node => node?.id));
  if (C.roles.some(role => !graphNodes.has(role))) return null;
  const fingerprint = JSON.stringify([room.schemaVersion, room.roomId, room.frameId, graph]);
  return { room, graph, roomId: room.roomId, frameId: room.frameId, roomRevision: room.revision, fingerprint };
}

function monotonicClock(rt, state, now, update = true) {
  const previous = clockAuthority.get(rt);
  if (previous?.state === state && now < previous.highWater) return false;
  if (update) clockAuthority.set(rt, { state, highWater: previous?.state === state ? Math.max(previous.highWater, now) : now });
  return true;
}

function baseContext(rt) {
  const state = rt?.state, room = roomContext(rt), phase = resolveRunPhase(rt), now = finiteNow(rt);
  if (!state || state.lifecycle !== 'RUNNING' || !room || !phase || now === null
    || !validId(state.id) || !Number.isSafeInteger(state.generation) || state.generation < 1
    || !validId(state.scenarioId) || !monotonicClock(rt, state, now)) return null;
  return {
    state, stateId: state.id, generation: state.generation, scenarioId: state.scenarioId,
    runId: phase.runId, phaseId: phase.phaseId, ...room, preparedAt: now
  };
}

// Checkpoint setup/validation must also work for a restored READY or terminal
// run. It never refreshes an existing absolute expiry.
function storageContext(rt, updateClock = true) {
  const state = rt?.state, room = roomContext(rt), phase = resolveRunPhase(rt), now = finiteNow(rt);
  if (!state || !room || !phase || now === null || !validId(state.id)
    || !Number.isSafeInteger(state.generation) || state.generation < 1
    || !validId(state.scenarioId) || !monotonicClock(rt, state, now, updateClock)) return null;
  return {
    state, stateId: state.id, generation: state.generation, scenarioId: state.scenarioId,
    runId: phase.runId, phaseId: phase.phaseId, ...room, preparedAt: now
  };
}

function aliasesMatch(value, roomId) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const aliases = [value.roomId, value.physicalRoomId].filter(x => x !== undefined);
  if (aliases.some(x => !validId(x)) || aliases.length === 2 && aliases[0] !== aliases[1]) return false;
  return aliases.length === 0 || aliases[0] === roomId;
}

function initializeTracking(context) {
  return {
    schema: STATE_SCHEMA,
    generation: context.generation,
    stateId: context.stateId,
    scenarioId: context.scenarioId,
    runId: context.runId,
    phaseId: context.phaseId,
    roomId: context.roomId,
    roomFingerprint: context.fingerprint,
    entries: {}
  };
}

function validTrackingValue(stored, context, { allowAbsent = true } = {}) {
  if (stored === undefined && allowAbsent) return { ok: true, value: null };
  if (!stored || typeof stored !== 'object' || Array.isArray(stored)
    || stored.schema !== STATE_SCHEMA || stored.generation !== context.generation
    || stored.stateId !== context.stateId || stored.scenarioId !== context.scenarioId
    || stored.runId !== context.runId || stored.phaseId !== context.phaseId
    || stored.roomId !== context.roomId || stored.roomFingerprint !== context.fingerprint
    || !stored.entries || typeof stored.entries !== 'object' || Array.isArray(stored.entries)) return { ok: false, value: null };

  for (const [id, record] of Object.entries(stored.entries)) {
    if (!validId(id) || !record || typeof record !== 'object' || Array.isArray(record)
      || record.monsterId !== id || record.runId !== stored.runId || record.phaseId !== stored.phaseId
      || record.generation !== stored.generation || record.roomId !== stored.roomId
      || !roles.has(record.departedNode) || !Number.isSafeInteger(record.departedAt) || record.departedAt < 0
      || record.departedAt > context.preparedAt
      || !Number.isSafeInteger(record.departedAt + durations[1])
      || !Number.isSafeInteger(record.departedAt + durations[2])
      || record.expiresAtT1 !== record.departedAt + durations[1]
      || record.expiresAtT2 !== record.departedAt + durations[2]
      || !(record.cameFrom === null || roles.has(record.cameFrom) && edge(context.graph, record.cameFrom, record.departedNode))) return { ok: false, value: null };
  }
  return { ok: true, value: stored };
}

function validTrackingState(rt, context, options) {
  return validTrackingValue(rt.state[STATE_KEY], context, options);
}

function validateState(rt, value = rt?.state?.[STATE_KEY]) {
  const context = storageContext(rt, false);
  if (!context) return false;
  if (value === undefined) return true;
  return validTrackingValue(value, context, { allowAbsent: false }).ok;
}

function setup(rt) {
  const context = baseContext(rt);
  if (!context) return false;
  const current = rt.state[STATE_KEY];
  if (current !== undefined) return validTrackingState(rt, context, { allowAbsent: false }).ok;
  rt.state[STATE_KEY] = initializeTracking(context);
  return true;
}

// Explicit phase/run reset. This is the only API that discards unexpired marks.
function reset(rt) {
  const context = storageContext(rt);
  if (!context) return false;
  rt.state[STATE_KEY] = initializeTracking(context);
  const authority = departureState(rt);
  authority.epoch++;
  authority.revisions.clear();
  return true;
}

function prepareDeparture(rt, monsterId, destinationNode) {
  const context = baseContext(rt), state = rt?.state;
  if (!context || !Number.isSafeInteger(context.preparedAt + durations[2])
    || !validId(monsterId) || !roles.has(destinationNode)
    || !Array.isArray(state.anchorIds) || !state.anchorIds.includes(destinationNode)) return null;
  const monster = state.monsters?.[monsterId];
  if (!monster || typeof monster !== 'object' || Array.isArray(monster)
    || monster.id !== undefined && monster.id !== monsterId || !aliasesMatch(monster, context.roomId)
    || !roles.has(monster.nodeRole) || !state.anchorIds.includes(monster.nodeRole)
    || !edge(context.graph, monster.nodeRole, destinationNode)) return null;
  const cameFrom = monster.previousNode == null ? null : monster.previousNode;
  if (cameFrom !== null && (!roles.has(cameFrom) || !edge(context.graph, cameFrom, monster.nodeRole))) return null;
  const authority = Object.freeze({}), revisionState = departureState(rt);
  planAuthority.set(authority, {
    epoch: revisionState.epoch, revision: revisionState.revisions.get(monsterId) || 0,
    context, rt, state, room: rt.room, monsters: state.monsters, monster,
    monsterId, fromNode: monster.nodeRole, cameFrom, destinationNode, consumed: false
  });
  return authority;
}

function sameContext(rt, saved) {
  const current = baseContext(rt);
  if (!current) return null;
  if (current.state !== saved.state || current.stateId !== saved.stateId
    || current.generation !== saved.generation || current.scenarioId !== saved.scenarioId
    || current.runId !== saved.runId || current.phaseId !== saved.phaseId
    || current.room !== saved.room || current.roomId !== saved.roomId
    || current.frameId !== saved.frameId || current.roomRevision !== saved.roomRevision
    || current.fingerprint !== saved.fingerprint || current.preparedAt < saved.preparedAt) return null;
  return current;
}

function commitDeparture(rt, plan) {
  const auth = plan && typeof plan === 'object' ? planAuthority.get(plan) : null;
  if (!auth || auth.consumed) return false;
  auth.consumed = true;
  const revisionState = departureState(rt);
  if (auth.epoch !== revisionState.epoch || auth.revision !== (revisionState.revisions.get(auth.monsterId) || 0)) return false;
  const context = sameContext(rt, auth.context), state = rt?.state;
  if (!context || rt !== auth.rt || state !== auth.state || state.monsters !== auth.monsters
    || state.monsters?.[auth.monsterId] !== auth.monster) return false;
  const monster = auth.monster;
  if (!aliasesMatch(monster, context.roomId) || monster.nodeRole !== auth.destinationNode
    || monster.previousNode !== auth.fromNode) return false;
  const existing = validTrackingState(rt, context);
  if (!existing.ok) return false;
  const departedAt = context.preparedAt;
  if (!Number.isSafeInteger(departedAt + durations[1]) || !Number.isSafeInteger(departedAt + durations[2])) return false;
  const tracking = existing.value || initializeTracking(context);
  tracking.entries[auth.monsterId] = {
    monsterId: auth.monsterId,
    departedNode: auth.fromNode,
    cameFrom: auth.cameFrom,
    departedAt,
    expiresAtT1: departedAt + durations[1],
    expiresAtT2: departedAt + durations[2],
    generation: context.generation,
    runId: context.runId,
    phaseId: context.phaseId,
    roomId: context.roomId
  };
  state[STATE_KEY] = tracking;
  revisionState.revisions.set(auth.monsterId, auth.revision + 1);
  return true;
}

function actorContext(rt, actorId) {
  const context = baseContext(rt), actor = rt?.state?.players?.[actorId];
  if (!context || !validId(actorId) || !actor || actor.id !== actorId || actor.connected !== true
    || !Number.isFinite(actor.health) || actor.health <= 0 || actor.classId !== PROFILE
    || ![1, 2, 3].includes(actor.professionTier) || !roles.has(actor.nodeRole)
    || !aliasesMatch(actor, context.roomId)) return null;
  return { context, actor, tier: actor.professionTier };
}

function snapshot(rt, actorId) {
  const view = actorContext(rt, actorId);
  if (!view) return { available: false, sourceId: PROFILE, tier: null, marks: [], reason: 'INELIGIBLE_OR_INVALID_CONTEXT' };
  if (view.tier === 3) return { available: false, sourceId: PROFILE, tier: 3, marks: [], reason: 'TIER3_GAIT_PRODUCER_PENDING' };
  const { context, tier } = view, now = context.preparedAt;
  const checked = validTrackingState(rt, context);
  if (!checked.ok) return { available: false, sourceId: PROFILE, tier, marks: [], reason: 'INVALID_CHECKPOINT_STATE' };
  const marks = Object.values(checked.value?.entries || {})
    .filter(record => now < record[tier === 1 ? 'expiresAtT1' : 'expiresAtT2'])
    .filter(record => tier !== 2 || record.cameFrom !== null)
    .sort((a, b) => a.monsterId.localeCompare(b.monsterId))
    .map(record => ({
      monsterId: record.monsterId,
      nodeRole: record.departedNode,
      ...(tier === 2 ? { cameFrom: record.cameFrom } : {}),
      expiresAt: record[tier === 1 ? 'expiresAtT1' : 'expiresAtT2'],
      remainingMs: record[tier === 1 ? 'expiresAtT1' : 'expiresAtT2'] - now
    }));
  return { available: true, sourceId: PROFILE, tier, marks };
}

module.exports = { data: Data, SOURCE: Data.source, setup, reset, validateState, prepareDeparture, commitDeparture, snapshot };
