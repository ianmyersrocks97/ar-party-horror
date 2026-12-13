'use strict';

// Isolated server-side warning outbox for explicitly scheduled H8-03 rises.
// This module does not own rise cadence, transport, or the Flood objective.
const { isProxy } = require('node:util').types;
const C = require('./flood-rise-warning.json');
const bindings = new WeakMap();
const tokens = new WeakMap();
const sampling = new WeakSet();
const LEAD = 5000;
const LAYOUTS = new Set(C.simulatedLayouts);

function fail(message) { throw new Error(`Flood warning: ${message}`); }
function data(value, fields) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || isProxy(value)) return false;
  return fields.every(name => {
    const d = Object.getOwnPropertyDescriptor(value, name);
    return d && Object.hasOwn(d, 'value');
  });
}
function safeTime(n) { return Number.isSafeInteger(n) && n >= 0; }
function get(binding) {
  const b = bindings.get(binding);
  if (!b || b.handle !== binding || b.invalid) fail('current server binding required');
  return b;
}
function context(b) {
  if (!data(b.runtime, ['state','now','epoch','serverAuthority'])) fail('runtime authority identity changed');
  const s = b.runtime.state;
  if (!data(s, ['lifecycle','scenarioId','sourceId','runId','phaseId','generation','room','players','objective']) ||
      !data(b.room, ['id','layoutId','revision','node']) || !data(b.targetNode, ['id']) ||
      !data(b.objective, ['deadlineAt','remainingMs','rises','sealHealth']) || !data(b.players, [...b.participants.keys()]) ||
      b.epoch !== b.runtime.epoch || b.runtime.now !== b.nowFn || b.runtime.serverAuthority !== b.authority || s !== b.state || s.lifecycle !== 'RUNNING' ||
      s.scenarioId !== 'H8-03.high-water' || s.sourceId !== 'H8-03' ||
      s.runId !== b.runId || s.phaseId !== b.phaseId || s.generation !== b.generation ||
      s.room !== b.room || s.players !== b.players || s.objective !== b.objective || b.room.id !== b.roomId ||
      b.room.layoutId !== b.layoutId || b.room.revision !== b.roomRevision ||
      b.room.node !== b.targetNode || b.watchman !== b.players[b.watchmanId]) fail('phase, room, run, or role identity changed');
  for (const [id, actor] of b.participants) {
    if (!data(actor, ['id','downed','connected']) || b.players[id] !== actor || actor.id !== id) fail('participant identity changed');
  }
  if (!b.participants.has(b.watchmanId)) fail('Watchman must be a bound participant');
  return s;
}
function sample(b) {
  const before = context(b);
  if (sampling.has(b.handle)) fail('clock callback re-entry rejected');
  sampling.add(b.handle);
  try {
    const now = b.runtime.now();
    if (!safeTime(now) || (b.lastNow !== null && now < b.lastNow)) fail('clock must be monotonic safe milliseconds');
    if (context(b) !== before) fail('clock callback changed context');
    b.lastNow = now;
    return now;
  } finally { sampling.delete(b.handle); }
}
function bindPhase(runtime, serverSpec) {
  if (!data(runtime, ['state', 'now', 'epoch', 'serverAuthority']) || typeof runtime.now !== 'function' || !data(runtime.state,
      ['lifecycle', 'scenarioId', 'sourceId', 'runId', 'phaseId', 'generation', 'room', 'players', 'objective'])) fail('server runtime mapping required');
  if (!data(serverSpec, ['authority', 'room', 'targetNode', 'watchman', 'participants']) ||
      !runtime.serverAuthority || serverSpec.authority !== runtime.serverAuthority) fail('server-owned binding required');
  const s = runtime.state, room = serverSpec.room, players = s.players;
  if (s.lifecycle !== 'RUNNING' || s.scenarioId !== 'H8-03.high-water' || s.sourceId !== 'H8-03' ||
      !data(room, ['id', 'layoutId', 'revision', 'node']) || room !== s.room || !LAYOUTS.has(room.layoutId) ||
      !data(players, Object.keys(players)) || !Array.isArray(serverSpec.participants) || serverSpec.participants.length === 0) fail('explicit current H8-03 phase and canonical room required');
  const participants = new Map();
  for (const id of serverSpec.participants) {
    if (typeof id !== 'string' || !data(players[id], ['id', 'downed', 'connected']) || players[id].id !== id || participants.has(id)) fail('explicit participant identity mapping required');
    participants.set(id, players[id]);
  }
  const watchman = serverSpec.watchman;
  if (!data(watchman, ['id', 'downed', 'connected']) || players[watchman.id] !== watchman || !participants.has(watchman.id) || watchman.downed !== false || watchman.connected !== true) fail('one connected living server-designated Watchman required');
  const initialNow = runtime.now();
  if (!safeTime(initialNow)) fail('clock must return safe nonnegative milliseconds');
  const handle = Object.freeze(Object.create(null));
  const b = { handle, runtime, state:s, room, players, roomId:room.id, layoutId:room.layoutId, roomRevision:room.revision,
    authority:serverSpec.authority, nowFn:runtime.now, objective:s.objective, targetNode:serverSpec.targetNode, watchman, watchmanId:watchman.id, participants, runId:s.runId,
    phaseId:s.phaseId, generation:s.generation, epoch:runtime.epoch, lastNow:initialNow, rises:new Map(), invalid:false };
  if (typeof b.runId !== 'string' || !b.runId || typeof b.phaseId !== 'string' || !b.phaseId ||
      !Number.isSafeInteger(b.generation) || b.generation < 0 || typeof b.roomId !== 'string' || !b.roomId ||
      !data(b.targetNode, ['id']) || typeof b.targetNode.id !== 'string' || !b.targetNode.id || b.room.node !== b.targetNode) fail('explicit phase and target identity required');
  context(b);
  bindings.set(handle, b);
  return handle;
}
function planRise(handle, spec) {
  const b = get(handle);
  if (!data(spec, ['authority', 'riseId', 'targetNode', 'riseAt']) || spec.authority !== b.authority ||
      typeof spec.riseId !== 'string' || !spec.riseId || spec.targetNode !== b.targetNode || !safeTime(spec.riseAt)) fail('authoritative rise plan required');
  context(b);
  const previous = b.rises.get(spec.riseId);
  if (previous) {
    if (previous.riseAt !== spec.riseAt || previous.targetNode !== spec.targetNode) fail('rise identity cannot be reused with changed plan');
    if (previous.state === 'cancelled') fail('cancelled rise identity cannot be reused');
    return previous.token;
  }
  const now = sample(b), warningAt = spec.riseAt - LEAD;
  if (!safeTime(warningAt) || warningAt < now) fail('initial rise must have at least 5000ms warning lead');
  const token = Object.freeze(Object.create(null));
  tokens.set(token, { binding:handle, riseId:spec.riseId });
  b.rises.set(spec.riseId, { riseAt:spec.riseAt, warningAt, targetNode:spec.targetNode, token, outbox:null, state:'pending' });
  return token;
}
function recordFor(b, rise, now, mode) {
  const audienceIds = mode === 'party' ? [...b.participants.keys()] : [b.watchmanId];
  return Object.freeze({
    sourceId:'H8-03', sourceHash:C.canonicalSourceHash, runId:b.runId, phaseId:b.phaseId,
    generation:b.generation, roomId:b.roomId, layoutId:b.layoutId, roomRevision:b.roomRevision,
    riseId:[...b.rises].find(([, value]) => value === rise)[0], targetNode:rise.targetNode.id,
    scheduledWarningAt:rise.warningAt, riseAt:rise.riseAt, actualObservedAt:now,
    audienceMode:mode, audienceIds:Object.freeze(audienceIds),
    dedupeId:`H8-03:${b.runId}:${b.phaseId}:${b.generation}:${[...b.rises].find(([, value]) => value === rise)[0]}`,
    lateByMs:Math.max(0, now-rise.warningAt), simulated:true
  });
}
function advance(handle) {
  const b = get(handle), now = sample(b);
  for (const rise of b.rises.values()) {
    if (rise.state === 'missed' || rise.state === 'expired' || rise.state === 'party' || rise.state === 'cancelled') continue;
    if (now >= rise.riseAt) { rise.state=rise.outbox ? 'expired' : 'missed'; rise.outbox=null; continue; }
    const downed = b.watchman.downed === true;
    if ((b.watchman.downed !== true && b.watchman.downed !== false) || (b.watchman.connected !== true && b.watchman.connected !== false) || b.watchman.connected === false) { rise.status='policy-unset'; continue; }
    delete rise.status;
    if ((rise.state === 'pending' && now >= rise.warningAt) || (rise.state === 'watchman' && downed)) {
      const mode = downed ? 'party' : 'watchman';
      const next = recordFor(b, rise, now, mode);
      rise.outbox = rise.outbox ? Object.freeze({ ...next, dedupeId:rise.outbox.dedupeId }) : next;
      rise.state = mode;
    }
  }
  return Object.freeze([...b.rises].map(([riseId, rise]) => Object.freeze({ riseId, state:rise.status || rise.state, warning:rise.outbox })));
}
function projectFor(handle, viewerId) {
  const b = get(handle);
  if (typeof viewerId !== 'string' || !b.participants.has(viewerId)) return Object.freeze([]);
  const now = sample(b);
  return Object.freeze([...b.rises].filter(([, r]) => r.outbox && r.outbox.audienceIds.includes(viewerId) && now < r.riseAt)
    .map(([, r]) => r.outbox));
}
function cancelRise(handle, token) {
  const b = get(handle), t = tokens.get(token); context(b);
  if (!t || t.binding !== handle) fail('opaque current rise token required');
  const r = b.rises.get(t.riseId);
  if (!r || r.token !== token) fail('rise token is no longer current');
  r.state='cancelled'; r.outbox=null; tokens.delete(token); return true;
}
function invalidatePhase(handle) {
  const b = get(handle); b.invalid=true;
  for (const rise of b.rises.values()) tokens.delete(rise.token);
  b.rises.clear(); return true;
}
function invalidateRuntime(runtime) {
  if (!runtime || typeof runtime !== 'object') fail('runtime identity required');
  runtime.epoch = (Number.isSafeInteger(runtime.epoch) ? runtime.epoch : 0) + 1;
  return runtime.epoch;
}
module.exports = Object.freeze({ bindPhase, planRise, advance, projectFor, cancelRise, invalidatePhase, invalidateRuntime, LEAD_MS:LEAD, SOURCE:C });
