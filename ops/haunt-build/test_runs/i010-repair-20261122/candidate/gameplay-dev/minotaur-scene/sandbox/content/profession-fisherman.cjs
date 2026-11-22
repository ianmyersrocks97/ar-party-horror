'use strict';

const DEFINITION = require('./profession-fisherman.json');
const DURATION_MS = 10_000;
const MAX_SANITY = 100;
// Runtime-only observed clock; validation never updates this authority.
const CLOCKS = new WeakMap();
const REST_AUTH = new WeakMap();
function bindRest(state, rest) { REST_AUTH.set(rest, {state, actor: state.players?.[rest.actorId], stateId: state.id, scenarioId: state.scenarioId, roomId: state.roomId, generation: state.generation}); }
function sameRestContext(state, rest, actor) { const a = REST_AUTH.get(rest); return !!a && a.state === state && a.actor === actor && a.stateId === state.id && a.scenarioId === state.scenarioId && a.roomId === state.roomId && a.generation === state.generation; }
const REASONS = new Set(['movement', 'scream', 'attack', 'damage', 'death', 'disconnect', 'stop', 'reset', 'action']);

function fail(message) { throw new Error(message); }
function safeId(value) { return typeof value === 'string' && value.length > 0 && value.length <= 120; }
function plain(value) { return Boolean(value) && typeof value === 'object' && !Array.isArray(value); }
function own(obj, key) { return Object.prototype.hasOwnProperty.call(obj, key); }
function newState() { return { version: 1, rests: {}, completed: [] }; }
function validateStateValue(value) {
  if (!plain(value) || value.version !== 1 || !plain(value.rests) || !Array.isArray(value.completed)) fail('Invalid Fisherman state');
  for (const [actorId, rest] of Object.entries(value.rests)) {
    if (!safeId(actorId) || !plain(rest) || rest.actorId !== actorId || ![1, 2].includes(rest.tier) ||
        typeof rest.roundKey !== 'string' || !rest.roundKey || !Number.isSafeInteger(rest.startedAt) ||
        !Number.isSafeInteger(rest.completeAt) || rest.startedAt < 0 || rest.completeAt < 0 || rest.completeAt !== rest.startedAt + DURATION_MS ||
        !Number.isSafeInteger(rest.startedAt + DURATION_MS) || !safeId(rest.nodeRole)) fail('Invalid Fisherman rest record');
  }
  const seen = new Set();
  for (const row of value.completed) {
    if (!plain(row) || !safeId(row.actorId) || typeof row.roundKey !== 'string' || !row.roundKey) fail('Invalid Fisherman completion record');
    const key = pairKey(row.actorId, row.roundKey);
    if (seen.has(key)) fail('Duplicate Fisherman round completion');
    seen.add(key);
  }
  return true;
}
function ensure(state) {
  if (!plain(state)) fail('Runtime state required');
  if (!own(state, 'professionFisherman')) state.professionFisherman = newState();
  validateStateValue(state.professionFisherman);
  return state.professionFisherman;
}
function pairKey(actorId, roundKey) { return JSON.stringify([actorId, roundKey]); }
function hasCampaignAuthority(state) {
  const extensions = state.extensions;
  if (plain(extensions) && own(extensions, 'campaign')) return { present: true, value: extensions.campaign };
  if (own(state, 'campaign')) return { present: true, value: state.campaign };
  return { present: false, value: undefined };
}
function resolveRoundKey(state) {
  if (!plain(state)) fail('Runtime state required');
  const authority = hasCampaignAuthority(state);
  if (authority.present) {
    if (!plain(authority.value) || !own(authority.value, 'roundKey') || typeof authority.value.roundKey !== 'string' || !authority.value.roundKey) fail('Authoritative campaign round is unavailable');
    return authority.value.roundKey;
  }
  if ((state.roundMode !== 'DEV_FINALE' && state.mode !== 'DEV_FINALE') || typeof state.roundKey !== 'string' || !state.roundKey) fail('Explicit DEV_FINALE round key is required without campaign authority');
  return state.roundKey;
}
function actorFor(state, actorId) {
  if (!safeId(actorId)) fail('Valid actor ID required');
  const actor = state.players?.[actorId];
  if (!actor || actor.id !== actorId || actor.connected !== true || !(actor.health > 0)) fail('Actor must be connected and living');
  if (actor.classId !== 'profession-38' || ![1, 2].includes(actor.professionTier)) fail('Fisherman tier 1 or 2 must match the actor profile');
  if (!Number.isFinite(actor.sanity) || actor.sanity < 0 || actor.sanity > MAX_SANITY) fail('Actor Sanity must be finite and within range');
  if (!safeId(actor.nodeRole)) fail('Actor node is unavailable');
  return actor;
}
function contextNow(ctx) {
  if (!plain(ctx) || !plain(ctx.state) || !Number.isSafeInteger(ctx.nowMs) || ctx.nowMs < 0) fail('Runtime state and safe finite clock required');
  return ctx.nowMs;
}
function event(ctx, type, actorId, fields = {}) {
  const result = { type, actorId, ...fields };
  if (typeof ctx.emit === 'function') ctx.emit(result);
  return result;
}
function completed(data, actorId, roundKey) {
  const key = pairKey(actorId, roundKey);
  return data.completed.some(row => pairKey(row.actorId, row.roundKey) === key);
}
function setup(state, savedAtMs) {
  const data = ensure(state);
  if (Object.keys(data.rests).length) {
    validateState(state, savedAtMs);
    const prior = CLOCKS.get(state);
    if (prior !== undefined && savedAtMs < prior) fail('Fisherman clock moved backwards');
    for (const rest of Object.values(data.rests)) {
      if (REST_AUTH.has(rest) && !sameRestContext(state, rest, state.players?.[rest.actorId])) fail('Fisherman rest context changed');
      bindRest(state, rest);
    }
    CLOCKS.set(state, savedAtMs);
  }
  return data;
}
function validateState(state, savedAtMs) {
  if (!plain(state)) fail('Runtime state required');
  if (!own(state, 'professionFisherman')) return true;
  validateStateValue(state.professionFisherman);
  const rests = Object.values(state.professionFisherman.rests);
  if (rests.length && (!Number.isSafeInteger(savedAtMs) || savedAtMs < 0)) fail('Saved-at clock required for active Fisherman rest');
  if (rests.some(rest => rest.startedAt > savedAtMs)) fail('Fisherman rest begins after checkpoint time');
  return true;
}
function begin(ctx, actorId) {
  const nowMs = contextNow(ctx), state = ctx.state;
  if (state.lifecycle !== 'RUNNING') fail('Fisherman rest requires RUNNING lifecycle');
  const prior = CLOCKS.get(state);
  if (prior !== undefined && nowMs < prior) fail('Fisherman clock moved backwards');
  const actor = actorFor(state, actorId), roundKey = resolveRoundKey(state);
  if (!Number.isSafeInteger(nowMs + DURATION_MS)) fail('Fisherman rest expiry exceeds safe clock range');
  const data = ensure(state);
  if (data.rests[actorId]) fail('Fisherman rest is already active');
  if (completed(data, actorId, roundKey)) fail('Fisherman rest already used this round');
  const rest = { actorId, tier: actor.professionTier, roundKey, startedAt: nowMs, completeAt: nowMs + DURATION_MS, nodeRole: actor.nodeRole };
  data.rests[actorId] = rest;
  bindRest(state, rest);
  CLOCKS.set(state, nowMs);
  return { event: event(ctx, 'profession-fisherman-rest-started', actorId, { durationMs: DURATION_MS, tier: actor.professionTier }) };
}
function tick(ctx, nowMs = ctx?.nowMs) {
  if (!plain(ctx) || !plain(ctx.state) || !Number.isSafeInteger(nowMs) || nowMs < 0) fail('Runtime state and safe finite clock required');
  const state = ctx.state, data = ensure(state), events = [], prior = CLOCKS.get(state);
  if (prior !== undefined && nowMs < prior) return temporaryClear(state).map(r => event(ctx, 'profession-fisherman-rest-interrupted', r.actorId, { reason: 'invalidated' }));
  CLOCKS.set(state, nowMs);
  if (state.lifecycle !== 'RUNNING') return temporaryClear(state).map(r => event(ctx, 'profession-fisherman-rest-interrupted', r.actorId, { reason: 'stop' }));
  for (const [actorId, rest] of Object.entries(data.rests)) {
    // Earlier event callbacks can replace the state, stop the session, or advance time.
    if (ctx.state !== state || state.professionFisherman !== data ||
        state.lifecycle !== 'RUNNING' || CLOCKS.get(state) !== nowMs) break;
    if (data.rests[actorId] !== rest) continue;
    const actor = state.players?.[actorId];
    let roundKey;
    try { roundKey = resolveRoundKey(state); } catch { roundKey = null; }
    const valid = actor && actor.id === actorId && actor.connected === true && actor.health > 0 &&
      actor.classId === 'profession-38' && actor.professionTier === rest.tier && Number.isFinite(actor.sanity) &&
      actor.sanity >= 0 && actor.sanity <= MAX_SANITY && actor.nodeRole === rest.nodeRole && roundKey === rest.roundKey &&
      nowMs >= rest.startedAt && sameRestContext(state, rest, actor);
    if (!valid) {
      delete data.rests[actorId];
      events.push(event(ctx, 'profession-fisherman-rest-interrupted', actorId, { reason: 'invalidated' }));
      continue;
    }
    if (nowMs < rest.completeAt) continue;
    if (completed(data, actorId, rest.roundKey)) {
      delete data.rests[actorId];
      events.push(event(ctx, 'profession-fisherman-rest-interrupted', actorId, { reason: 'already-used' }));
      continue;
    }
    const amount = rest.tier === 1 ? 10 : 20;
    actor.sanity = Math.min(MAX_SANITY, actor.sanity + amount);
    data.completed.push({ actorId, roundKey: rest.roundKey });
    delete data.rests[actorId];
    events.push(event(ctx, 'profession-fisherman-rest-completed', actorId, { amount, tier: rest.tier }));
  }
  return events;
}
function interrupt(ctx, actorId, reason, nowMs = ctx?.nowMs) {
  if (!plain(ctx) || !plain(ctx.state) || !safeId(actorId) || !REASONS.has(reason)) fail('Invalid Fisherman interruption');
  if (nowMs !== undefined && (!Number.isSafeInteger(nowMs) || nowMs < 0)) fail('Invalid interruption clock');
  const data = ensure(ctx.state), rest = data.rests[actorId];
  if (!rest) return [];
  delete data.rests[actorId];
  return [event(ctx, 'profession-fisherman-rest-interrupted', actorId, { reason })];
}
function temporaryClear(state) {
  const data = ensure(state), rests = Object.values(data.rests);
  data.rests = {};
  return rests;
}
function reset(state) { if (!plain(state)) fail('Runtime state required'); CLOCKS.delete(state); state.professionFisherman = newState(); return state.professionFisherman; }
function snapshot(ctx, actorId) {
  if (!plain(ctx) || !plain(ctx.state)) fail('Runtime context required');
  const state = ctx.state;
  const data = own(state, 'professionFisherman') ? (validateStateValue(state.professionFisherman), state.professionFisherman) : newState();
  const rest = data.rests[actorId] || null;
  let roundKey = null, roundAvailable = false;
  try { roundKey = resolveRoundKey(state); roundAvailable = true; } catch { /* fail-closed snapshot */ }
  const actor = state.players?.[actorId];
  const profileValid = actor?.id === actorId && actor.connected === true && actor.health > 0 && actor.classId === 'profession-38' && [1, 2].includes(actor.professionTier);
  const active = state.lifecycle === 'RUNNING' && profileValid && roundAvailable && Boolean(rest) && rest.roundKey === roundKey && actor.nodeRole === rest.nodeRole && actor.professionTier === rest.tier && sameRestContext(state, rest, actor) && Number.isSafeInteger(ctx.nowMs) && ctx.nowMs >= rest.startedAt && (CLOCKS.get(state) === undefined || ctx.nowMs >= CLOCKS.get(state));
  return {
    available: state.lifecycle === 'RUNNING' && profileValid && roundAvailable && !completed(data, actorId, roundKey),
    active,
    tier: profileValid ? actor.professionTier : null,
    remainingMs: active && ctx.nowMs < rest.completeAt ? rest.completeAt - ctx.nowMs : (active ? 0 : null),
    completedThisRound: roundAvailable && completed(data, actorId, roundKey),
    roundAvailable
  };
}

module.exports = { setup, validateState, resolveRoundKey, begin, tick, interrupt, temporaryClear, reset, snapshot, definition: DEFINITION };
