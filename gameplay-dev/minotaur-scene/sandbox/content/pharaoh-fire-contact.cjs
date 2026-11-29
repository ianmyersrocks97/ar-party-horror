'use strict';

const { isProxy } = require('node:util').types;
function deepFreeze(value) {
  if (value && typeof value === 'object') { for (const child of Object.values(value)) deepFreeze(child); Object.freeze(value); }
  return value;
}
const C = deepFreeze(JSON.parse(JSON.stringify(require('./pharaoh-fire-contact.json'))));
if (C.canonicalEntryId !== 'finale:H8-02' || C.status !== 'DRAFT' || !Array.isArray(C.sourceHashes)
  || C.sourceHashes.length !== 4 || C.sourceHashes[0] !== C.canonicalSourceHash
  || C.sourceHashes.some(hash => !/^[a-f0-9]{64}$/.test(hash))) throw Error('Invalid H8-02 source definition');

const fixtures = new WeakMap();
const producers = new WeakMap();
const contexts = new WeakMap();
const contacts = new WeakMap();
const runtimeEpochs = new WeakMap();
const runtimeBusy = new WeakSet();
const LAYOUTS = new Set(C.simulatedLayouts);

function fail(message) { throw new Error(message); }
function record(value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(`${label} must be an object`);
  return value;
}
function key(value, label) {
  if (typeof value !== 'string' || !value.trim()) fail(`${label} must be a nonempty string`);
  return value;
}
// Authority records are ordinary own data fields. Validation must not execute
// accessors after the final observer/provider callback.
function dataOnly(value, fields) {
  if (!value || typeof value !== 'object' || isProxy(value)) return false;
  return fields.every(field => {
    const descriptor = Object.getOwnPropertyDescriptor(value, field);
    return descriptor && Object.hasOwn(descriptor, 'value');
  });
}
function stateOf(rt) {
  if (!dataOnly(rt, ['state', 'now']) || !rt.state || typeof rt.now !== 'function') fail('Runtime state and monotonic clock are required');
  return rt.state;
}
function eligible(actor) { return !!actor && actor.connected === true && actor.alive === true; }
function makeContext(rt, f, now) {
  const s = stateOf(rt);
  if (!dataOnly(s, ['lifecycle', 'scenarioId', 'runId', 'phaseId', 'generation', 'room', 'pharaoh', 'players'])
    || !dataOnly(f.room, ['id', 'kind', 'frameId', 'revision', 'layoutId', 'physicalRoomId'])
    || !dataOnly(f.target, ['id', 'species', 'room', 'active'])) fail('H8-02 context authority must use data records');
  if (f.epoch !== (runtimeEpochs.get(rt) || 0) || s !== f.state || s.lifecycle !== 'RUNNING' ||
      s.scenarioId !== 'finale:H8-02' || s.runId !== f.runId || s.phaseId !== f.phaseId || s.generation !== f.generation ||
      s.room !== f.room || s.pharaoh !== f.target || f.room.id !== f.roomId || f.room.kind !== 'pharaoh-chamber' ||
      f.room.frameId !== f.frameId || f.room.revision !== f.revision || f.room.layoutId !== f.layoutId ||
      f.room.physicalRoomId !== f.physicalRoomId || f.target.id !== f.targetId || f.target.species !== 'pharaoh' ||
      f.target.room !== f.room || f.target.active !== true || s.players !== f.players) fail('H8-02 fixture context changed or is no longer current');
  for (const [id, actor] of f.actors) {
    if (!dataOnly(s.players, [id]) || !dataOnly(actor, ['id', 'connected', 'alive', 'room', 'physicalRoomId'])
      || s.players[id] !== actor || actor.id !== id) fail('H8-02 actor identity changed');
  }
  return Object.freeze({ runId: f.runId, phaseId: f.phaseId, generation: f.generation, at: now });
}
function validateBoundFixture(rt, f) {
  if (!f || f.rt !== rt || f.epoch !== (runtimeEpochs.get(rt) || 0) || !f.bound) fail('Current process-local H8-02 fixture capability is required');
  makeContext(rt, f, null);
  return f;
}
function validateFixture(rt, fixture, requireBound = true) {
  const f = fixtures.get(fixture);
  if (!f || f.rt !== rt || f.epoch !== (runtimeEpochs.get(rt) || 0) || (requireBound && !f.bound)) fail('Current process-local H8-02 fixture capability is required');
  makeContext(rt, f, null);
  return f;
}
function resourceRecord(f, reg, context) {
  const { actor, source, action, resourceAuthority } = reg;
  if (!dataOnly(actor, ['id', 'connected', 'alive', 'room', 'physicalRoomId'])
    || !dataOnly(source, ['itemId', 'ownerActorId', 'id', 'resourceAuthority'])
    || !dataOnly(action, ['id', 'actorId', 'sourceId', 'active', 'target', 'room', 'phaseId', 'generation'])
    || !dataOnly(resourceAuthority, ['isCurrent', 'current'])) return null;
  const current = resourceAuthority.current;
  if (!dataOnly(current, ['version', 'revision', 'actionId', 'authorized', 'startsAt', 'expiresAt']) || !Object.isFrozen(current)
    || current.version !== 1 || !Number.isSafeInteger(current.revision) || current.revision < 0
    || current.actionId !== reg.actionId || current.authorized !== true
    || !Number.isSafeInteger(current.startsAt) || current.startsAt < 0 || current.startsAt > context.at
    || current.expiresAt !== null && (!Number.isSafeInteger(current.expiresAt) || current.expiresAt <= current.startsAt || context.at >= current.expiresAt)) return null;
  if (f.actors.get(reg.actorId) !== actor || actor.id !== reg.actorId || !eligible(actor) || actor.room !== f.room || actor.physicalRoomId !== f.physicalRoomId ||
      source.itemId !== 'COM-84' || source.ownerActorId !== reg.actorId || source.id !== reg.sourceId ||
      source.resourceAuthority !== resourceAuthority || action.id !== reg.actionId || action.actorId !== reg.actorId ||
      action.sourceId !== reg.sourceId || action.active !== true || action.target !== f.target || action.room !== f.room ||
      action.phaseId !== f.phaseId || action.generation !== f.generation ||
      typeof resourceAuthority.isCurrent !== 'function' || resourceAuthority.isCurrent !== reg.isCurrent) return null;
  return current;
}
function sourceIsCurrent(rt, f, reg, context) {
  const before = resourceRecord(f, reg, context);
  if (!before) return false;
  const { action, resourceAuthority } = reg;
  const current = resourceAuthority.isCurrent(action, context) === true;
  makeContext(rt, f, context.at);
  return current && rt.now === f.clockFn && resourceRecord(f, reg, context) === before;
}
function createFixture(rt, spec) {
  const s = stateOf(rt);
  record(spec, 'Fixture spec');
  if (spec.simulated !== true) fail('An explicit simulated fire-contact fixture is required');
  if (s.lifecycle !== 'RUNNING' || s.scenarioId !== 'finale:H8-02') fail('Fixture binds only to a RUNNING finale:H8-02 phase');
  const room = record(spec.room, 'Room');
  const target = record(spec.target, 'Pharaoh');
  if (room !== s.room || target !== s.pharaoh || target.species !== 'pharaoh' || target.active !== true || target.room !== room) fail('Exact current Pharaoh and chamber objects are required');
  for (const field of ['id', 'frameId', 'revision', 'layoutId', 'physicalRoomId']) key(room[field], `Room ${field}`);
  if (room.kind !== 'pharaoh-chamber' || !LAYOUTS.has(room.layoutId)) fail('Unsupported canonical Pharaoh chamber fixture layout');
  if (target.id !== spec.targetId || room.id !== spec.roomId || room.frameId !== spec.frameId || room.revision !== spec.revision || room.layoutId !== spec.layoutId) fail('Fixture fingerprints must match the current server objects');
  const runId = key(s.runId, 'Run ID'), phaseId = key(s.phaseId, 'Phase ID');
  if (!Number.isSafeInteger(s.generation) || s.generation < 0) fail('A nonnegative phase generation is required');
  if (!Array.isArray(spec.actors) || spec.actors.length < 3) fail('At least three distinct eligible actors are required; solo/two-player adaptation is unavailable');
  const actors = new Map();
  for (const actor of spec.actors) {
    record(actor, 'Actor');
    key(actor.id, 'Actor ID');
    if (s.players[actor.id] !== actor || !eligible(actor) || actors.has(actor.id) || actor.room !== room
      || actor.physicalRoomId !== room.physicalRoomId) fail('Fixture actors must be distinct current living connected runtime actors placed in the chamber');
    actors.set(actor.id, actor);
  }
  if (!Array.isArray(spec.sources) || spec.sources.length < 3) fail('At least three provider-owned COM-84 source authorities are required');
  const sources = new Map();
  for (const row of spec.sources) {
    record(row, 'Fire source registration');
    const actor = actors.get(key(row.actorId, 'Source actor ID'));
    const source = record(row.source, 'Fire source');
    const action = record(row.action, 'Fire action');
    const resourceAuthority = record(row.resourceAuthority, 'Resource authority');
    const sourceId = key(source.id, 'Source ID'), actionId = key(action.id, 'Action ID');
    if (!actor || source.itemId !== 'COM-84' || source.ownerActorId !== actor.id || source.resourceAuthority !== resourceAuthority ||
        action.actorId !== actor.id || action.sourceId !== sourceId || typeof resourceAuthority.isCurrent !== 'function' || sources.has(sourceId)
        || !dataOnly(resourceAuthority, ['current']) || !Object.isFrozen(resourceAuthority.current)
        || !dataOnly(resourceAuthority.current, ['version', 'revision', 'actionId', 'authorized', 'startsAt', 'expiresAt'])) fail('Each simulated source needs a unique owned COM-84 instance, current action, and frozen provider-owned resource record');
    sources.set(sourceId, { actorId: actor.id, actor, sourceId, actionId, source, action, resourceAuthority, isCurrent: resourceAuthority.isCurrent });
  }
  if (new Set([...sources.values()].map(x => x.actorId)).size < 3) fail('Three distinct actors must have separate source registrations');
  if (fixturesByRuntime.has(rt)) fail('A fixture is already bound for this runtime epoch');
  const f = { rt, state: s, players: s.players, room, target, targetId: target.id, runId, phaseId, generation: s.generation, roomId: room.id, frameId: room.frameId,
    revision: room.revision, layoutId: room.layoutId, physicalRoomId: room.physicalRoomId, actors, sources,
    epoch: runtimeEpochs.get(rt) || 0, bound: false, lastAt: -1, receipt: null, commandId: null, lastActorCount: 0 };
  const capability = Object.freeze({
    contact(context, actorId, sourceId) {
      if (contexts.get(context) !== f) fail('Contact can be minted only during this fixture’s current observer callback');
      const reg = f.sources.get(sourceId);
      if (!reg || reg.actorId !== actorId || !sourceIsCurrent(rt, f, reg, context)) fail('Current owned COM-84 contact is not authorized');
      const token = Object.freeze(Object.create(null));
      contacts.set(token, { fixture: f, context, reg, resource: resourceRecord(f, reg, context) });
      return token;
    }
  });
  fixtures.set(capability, f);
  if (!fixturesByRuntime.has(rt)) fixturesByRuntime.set(rt, capability);
  return capability;
}
const fixturesByRuntime = new WeakMap();
function setup(rt, fixture) {
  const f = validateFixture(rt, fixture, false);
  if (f.bound) fail('H8-02 fixture is already set up');
  f.bound = true;
  return true;
}
function createFireProducer(rt, fixture, observeCurrentFire) {
  const f = validateFixture(rt, fixture);
  if (typeof observeCurrentFire !== 'function') fail('A server-bound current-fire observer is required');
  if (f.producer) fail('A current-fire producer is already bound for this H8-02 fixture');
  f.clockFn = rt.now;
  f.observer = observeCurrentFire;
  const auth = { rt, f, observeCurrentFire, epoch: f.epoch, busy: false };
  const capability = Object.freeze({ observe(commandId) { return commitBurn(rt, capability, commandId); } });
  auth.capability = capability;
  producers.set(capability, auth);
  f.producer = capability;
  return capability;
}
function assertProducer(rt, producer) {
  const auth = producers.get(producer);
  if (!auth || auth.rt !== rt || auth.epoch !== (runtimeEpochs.get(rt) || 0)) fail('Current process-local H8-02 fire producer is required');
  validateBoundFixture(rt, auth.f);
  if (auth.busy || runtimeBusy.has(rt)) fail('H8-02 fire observation is already in progress');
  return auth;
}
function sample(rt, auth) {
  const { f } = auth;
  if (rt.now !== f.clockFn) fail('Runtime clock identity changed');
  const now = rt.now();
  if (!Number.isSafeInteger(now) || now < 0 || now < f.lastAt) fail('Current contact sample requires a finite safe nonnegative monotonic instant');
  const context = makeContext(rt, f, now);
  contexts.set(context, f);
  let values;
  try { values = auth.observeCurrentFire(context); }
  finally { contexts.delete(context); }
  if (auth.observeCurrentFire !== f.observer || rt.now !== f.clockFn) fail('H8-02 observer or context authority changed during sampling');
  if (!Array.isArray(values)) fail('Current-fire observer must return one complete contact sample');
  const actors = new Map();
  for (const token of values) {
    const proof = contacts.get(token);
    if (!proof || proof.fixture !== f || proof.context !== context || !sourceIsCurrent(rt, f, proof.reg, context)
      || resourceRecord(f, proof.reg, context) !== proof.resource) fail('A cloned, historic, or invalid current-contact proof was supplied');
    actors.set(proof.reg.actorId, proof);
  }
  // Revalidate all captured state and provider authorities after every observation callback.
  makeContext(rt, f, now);
  if (auth.observeCurrentFire !== f.observer || rt.now !== f.clockFn) fail('H8-02 producer identity changed during sampling');
  for (const proof of actors.values()) if (!sourceIsCurrent(rt, f, proof.reg, context)) fail('H8-02 contact/resource authority changed during sampling');
  // No mutable callbacks after this global fence and before private staging.
  makeContext(rt, f, now);
  if (rt.now !== f.clockFn || auth.observeCurrentFire !== f.observer) fail('H8-02 producer identity changed during sampling');
  for (const proof of actors.values()) if (resourceRecord(f, proof.reg, context) !== proof.resource) fail('H8-02 contact/resource authority changed during sampling');
  f.lastAt = now;
  f.lastActorCount = actors.size;
  return { now, context, actors: [...actors.values()].map(x => x.reg).sort((a, b) => a.actorId.localeCompare(b.actorId)) };
}
function commitBurn(rt, producer, commandId) {
  const auth = assertProducer(rt, producer), f = auth.f;
  key(commandId, 'Command ID');
  if (f.receipt) {
    if (commandId !== f.commandId) fail('A completed H8-02 burn accepts only the original command retry');
    return f.receipt;
  }
  auth.busy = true;
  runtimeBusy.add(rt);
  try {
  const observed = sample(rt, auth);
  if (observed.actors.length < 3) return null;
  const receipt = Object.freeze({ type: 'PHARAOH_BURN_RECORDED', canonicalEntryId: 'finale:H8-02', sourceHashes: Object.freeze(C.sourceHashes.slice()),
    runId: f.runId, phaseId: f.phaseId, generation: f.generation, roomId: f.roomId, physicalRoomId: f.physicalRoomId,
    targetId: f.target.id, actorIds: Object.freeze(observed.actors.map(x => x.actorId)),
    sourceIds: Object.freeze(observed.actors.map(x => x.sourceId)), actionIds: Object.freeze(observed.actors.map(x => x.actionId)), observedAt: observed.now,
    simulatedFixture: true });
  // Stage the only outcome in private process-local authority. No stock debit, event, or global COMPLETE mutation occurs here.
  f.commandId = commandId;
  f.receipt = receipt;
  return receipt;
  } finally { auth.busy = false; runtimeBusy.delete(rt); }
}
function snapshot(rt, producer, viewerId) {
  const auth = assertProducer(rt, producer), f = auth.f;
  const viewer = f.actors.get(viewerId);
  if (!viewer || f.state.players[viewerId] !== viewer || !eligible(viewer)) fail('Only an eligible living connected fixture actor can view H8-02 progress');
  auth.busy = true;
  runtimeBusy.add(rt);
  try {
  const current = f.receipt ? f.lastActorCount : sample(rt, auth).actors.length;
  if (!eligible(viewer)) fail('Only an eligible living connected fixture actor can view H8-02 progress');
  return Object.freeze({ canonicalEntryId: 'finale:H8-02', phaseId: f.phaseId, actorCount: current, complete: !!f.receipt });
  } finally { auth.busy = false; runtimeBusy.delete(rt); }
}
function reset(rt) {
  if (!rt || typeof rt !== 'object') return false;
  runtimeEpochs.set(rt, (runtimeEpochs.get(rt) || 0) + 1);
  fixturesByRuntime.delete(rt);
  return true;
}

module.exports = { createFixture, setup, createFireProducer, commitBurn, snapshot, reset, definition: C };
