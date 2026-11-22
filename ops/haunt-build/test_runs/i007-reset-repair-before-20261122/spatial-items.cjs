'use strict';

// I-007 contains three live reveal reads and two definitions for the existing
// timed-door-ward engine. Other rows stay visible as source records only.
const fs = require('node:fs');
const path = require('node:path');
const C = require('./catalog.cjs');
const Room = require('../contract.cjs');
const APPROVED = new Map(Room.layouts.map(room => [room.roomId, {schemaVersion: room.schemaVersion, frameId: room.frameId, graph: JSON.stringify(room.graph)}]));
const raw = fs.readFileSync(path.join(__dirname, 'spatial-items.json'), 'utf8').replace(/^\uFEFF/, '');
const DATA = JSON.parse(raw);
const LIVE = new Set(['D136', 'D153', 'D170']);
const WARDS = new Set(['D208', 'D212']);
const BY_ID = new Map(DATA.items.map(row => [row.id, freeze(row)]));
const PLANS = new WeakMap();
const CLOCKS = new WeakMap();
const RESET = new WeakMap();
const fail = message => { throw new Error(message); };
const pending = message => { const e = new Error(`PENDING_DEPENDENCY: ${message}`); e.code = 'PENDING_DEPENDENCY'; throw e; };
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const text = x => typeof x === 'string' && x.length > 0 && x.length <= 120;
const clone = x => JSON.parse(JSON.stringify(x));
const keysAre = (x, keys) => !!x && typeof x === 'object' && !Array.isArray(x) && Object.keys(x).sort().join(',') === keys.split(',').sort().join(',');

function freeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
  return value;
}

function sourceDefinition(row) {
  if (!row || !/^D\d+$/.test(row.id || '') || !text(row.name)
    || !Number.isSafeInteger(row.uses) || row.uses < 1
    || !Number.isSafeInteger(row.cooldownMs) || row.cooldownMs < 0
    || !Number.isSafeInteger(row.sanityCost) || row.sanityCost < 0
    || !row.source || !Number.isSafeInteger(row.source.line)
    || !/^[a-f0-9]{64}$/.test(row.source.rowSha256 || '')) fail('Invalid spatial item source record');
  return true;
}
for (const row of DATA.items) sourceDefinition(row);

function currentIdentity(state) {
  const hasCampaign = state.extensions && own(state.extensions, 'campaign')
    || own(state, 'campaign');
  let campaign = null;
  if (state.extensions && own(state.extensions, 'campaign')) campaign = state.extensions.campaign;
  else if (own(state, 'campaign')) campaign = state.campaign;
  if (hasCampaign) {
    if (!campaign || typeof campaign !== 'object' || Array.isArray(campaign)
      || !text(campaign.runId) || !text(campaign.phaseId)) return null;
    return { runId: campaign.runId, phaseId: campaign.phaseId, hauntId: campaign.runId };
  }
  if (!text(state.id)) return null;
  const phaseId = own(state, 'phaseId') ? state.phaseId : state.id;
  if (!text(phaseId)) return null;
  return { runId: state.id, phaseId, hauntId: state.id };
}

function context(rt, running = false) {
  const s = rt?.state, roomId = s?.roomId || rt?.room?.roomId;
  if (!s || running && s.lifecycle !== 'RUNNING' || !text(roomId)
    || s.roomId && rt?.room?.roomId && s.roomId !== rt.room.roomId
    || s.physicalRoomId !== undefined && s.physicalRoomId !== roomId
    || !text(s.id) || !text(s.scenarioId) || !Number.isSafeInteger(s.generation) || s.generation < 1) return null;
  const room = rt?.room, approved = APPROVED.get(roomId);
  let graph;
  try { graph = JSON.stringify(room?.graph); } catch { return null; }
  if (!room || !approved || s.roomId !== room.roomId || room.schemaVersion !== approved.schemaVersion || room.frameId !== approved.frameId
    || s.frameId !== room.frameId || !Number.isSafeInteger(room.revision) || room.revision < 0
    || s.roomRevision !== room.revision || graph !== approved.graph) return null;
  const identity = currentIdentity(s);
  if (!identity) return null;
  return { state: s, stateId: s.id, scenarioId: s.scenarioId, roomId, ...identity, generation: s.generation };
}

function observeClock(rt, state, update = true) {
  const now = rt?.now?.(), prior = CLOCKS.get(rt);
  if (!Number.isSafeInteger(now) || now < 0 || prior?.state === state && now < prior.now) return null;
  if (update) CLOCKS.set(rt, { state, now: prior?.state === state ? Math.max(prior.now, now) : now });
  return now;
}

function emptyState(ctx) {
  return { version: 1, stateId: ctx.stateId, scenarioId: ctx.scenarioId, runId: ctx.runId, phaseId: ctx.phaseId, hauntId: ctx.hauntId,
    roomId: ctx.roomId, generation: ctx.generation, oncePerHaunt: {}, privateResults: {}, partyResult: null };
}

function validateValue(value, ctx, now) {
  if (!Number.isSafeInteger(now) || now < 0) return false;
  if (!keysAre(value, 'generation,hauntId,oncePerHaunt,partyResult,phaseId,privateResults,roomId,runId,scenarioId,stateId,version')
    || value.version !== 1 || value.runId !== ctx.runId || value.phaseId !== ctx.phaseId
    || value.stateId !== ctx.stateId || value.scenarioId !== ctx.scenarioId
    || value.hauntId !== ctx.hauntId || value.roomId !== ctx.roomId || value.generation !== ctx.generation
    || !value.oncePerHaunt || typeof value.oncePerHaunt !== 'object' || Array.isArray(value.oncePerHaunt)
    || !value.privateResults || typeof value.privateResults !== 'object' || Array.isArray(value.privateResults)) return false;
  for (const [key, used] of Object.entries(value.oncePerHaunt)) {
    const prefix = `D136:${ctx.hauntId}:`;
    if (!key.startsWith(prefix) || !/^[A-Za-z0-9_-]{1,40}$/.test(key.slice(prefix.length)) || used !== true) return false;
  }
  for (const [actorId, result] of Object.entries(value.privateResults)) {
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(actorId) || !result || typeof result !== 'object' || Array.isArray(result)) return false;
    if (result.sourceId === 'D136') {
      if (!keysAre(result, 'at,hauntId,kind,monsterId,nodeRole,phaseId,sourceId,nextNode')
        || result.kind !== 'certain_next_node_once_per_haunt' || result.hauntId !== ctx.hauntId
        || result.phaseId !== ctx.phaseId || !Number.isSafeInteger(result.at) || result.at < 0 || result.at > now
        || value.oncePerHaunt[`D136:${ctx.hauntId}:${actorId}`] !== true
        || !text(result.monsterId) || !C.roles.includes(result.nodeRole) || !C.roles.includes(result.nextNode)) return false;
    } else if (result.sourceId === 'D153') {
      if (!keysAre(result, 'at,expiresAt,hauntId,kind,monsterId,phaseId,sourceId')
        || result.kind !== 'reveal_current_node' || result.hauntId !== ctx.hauntId
        || result.phaseId !== ctx.phaseId || !Number.isSafeInteger(result.at) || result.at < 0 || result.at > now || !Number.isSafeInteger(result.expiresAt) || result.expiresAt < 0
        || result.expiresAt - result.at !== 8000 || !text(result.monsterId)) return false;
    } else return false;
  }
  const party = value.partyResult;
  if (party !== null && (!keysAre(party, 'at,expiresAt,hauntId,kind,monsterId,phaseId,sourceId')
    || party.sourceId !== 'D170' || party.kind !== 'reveal_current_hunted_player'
    || party.hauntId !== ctx.hauntId || party.phaseId !== ctx.phaseId
    || !Number.isSafeInteger(party.at) || party.at < 0 || party.at > now || !Number.isSafeInteger(party.expiresAt) || party.expiresAt < 0 || party.expiresAt - party.at !== 10000
    || !text(party.monsterId))) return false;
  try { return JSON.stringify(value) !== undefined; } catch { return false; }
}

function validateState(rt, value = rt?.state?.spatialItemsI007) {
  const ctx = context(rt);
  if (!ctx) return false;
  const now = observeClock(rt, rt.state, false);
  return now !== null && (value === undefined || validateValue(value, ctx, now));
}

function setup(rt) {
  const ctx = context(rt);
  if (!ctx) return false;
  const now = observeClock(rt, rt.state, false);
  if (now === null) return false;
  if (rt.state.spatialItemsI007 !== undefined) return validateValue(rt.state.spatialItemsI007, ctx, now);
  rt.state.spatialItemsI007 = emptyState(ctx);
  return true;
}

function reset(rt) {
  const ctx = context(rt);
  if (!ctx) return false;
  const now = observeClock(rt, rt.state, false);
  if (now === null) return false;
  const prior = rt.state.spatialItemsI007;
  const priorContext = prior && { ...ctx, stateId: prior.stateId, scenarioId: prior.scenarioId, runId: prior.runId, hauntId: prior.hauntId, phaseId: prior.phaseId, roomId: prior.roomId, generation: prior.generation };
  const oncePerHaunt = prior && prior.stateId === ctx.stateId && prior.scenarioId === ctx.scenarioId
    && prior.roomId === ctx.roomId && prior.generation === ctx.generation
    && prior.runId === ctx.runId && prior.hauntId === ctx.hauntId
    && validateValue(prior, priorContext, now) ? clone(prior.oncePerHaunt) : {};
  rt.state.spatialItemsI007 = { ...emptyState(ctx), oncePerHaunt };
  RESET.set(rt, (RESET.get(rt) || 0) + 1);
  return true;
}

function actorFor(rt, actorId, row) {
  const actor = rt.state.players?.[actorId];
  if (!actor || actor.id !== actorId || actor.connected !== true || !Number.isFinite(actor.health) || actor.health <= 0) fail('Actor must be connected and living');
  if (!Number.isFinite(actor.sanity) || actor.sanity < row.sanityCost || !C.roles.includes(actor.nodeRole)) fail('Actor cannot pay or has invalid spatial state');
  if ([actor.roomId, actor.physicalRoomId].some(id => id !== undefined && id !== rt.state.roomId)) fail('Actor is outside the current physical room');
  return actor;
}

function itemFor(rt, actorId, itemId, row, now) {
  const actor = rt.state.players?.[actorId], item = rt.state.items?.[itemId];
  if (!text(itemId) || !item || item.id !== itemId || item.typeId !== row.id || item.owner !== actorId
    || !actor?.inventory?.includes(itemId)) fail('Source item must be owned and in the actor inventory');
  if (!Number.isSafeInteger(item.uses) || item.uses < 1 || typeof item.spent !== 'boolean' || item.spent) fail('Item is exhausted or has invalid stock');
  if (!Number.isSafeInteger(item.readyAt ?? 0) || now < (item.readyAt || 0)) fail('Item is cooling down');
  return item;
}

function targetFor(rt, row, target) {
  if (row.id === 'D170') {
    if (target !== 'current-hunt') fail('This reveal uses the current hunted player automatically');
    const matches = [];
    for (const [id, monster] of Object.entries(rt.state.monsters || {})) {
      if (!monster || monster.id !== id || !monster.targetId) continue;
      const player = rt.state.players?.[monster.targetId];
      if (!player || player.id !== monster.targetId || player.connected !== true || player.health <= 0) continue;
      // World owns this live server field. Do not depend on the bounded public
      // event log: it may roll over while this source-backed view is active.
      matches.push({ monsterId: id, targetId: monster.targetId });
    }
    if (matches.length !== 1) pending('one current monster target assignment from the authoritative monster-target producer is required');
    return matches[0];
  }
  if (typeof target !== 'string' || !target.startsWith('monster:') || target.length <= 8) fail('Choose a named monster');
  const monsterId = target.slice(8), monster = rt.state.monsters?.[monsterId];
  if (!monster || monster.id !== monsterId) fail('Unknown monster');
  if (row.id === 'D136') {
    if (!C.roles.includes(monster.nodeRole) || !C.roles.includes(monster.nextNode)
      || !rt.room?.graph?.edges?.some(([a,b]) => a === monster.nodeRole && b === monster.nextNode || a === monster.nextNode && b === monster.nodeRole)) fail('Monster has no valid authoritative next node');
    return { monsterId, nodeRole: monster.nodeRole, nextNode: monster.nextNode };
  }
  if (row.id === 'D153' && !C.roles.includes(monster.nodeRole)) fail('Monster has no valid authoritative current node');
  return { monsterId };
}

function inspect(rt, { actorId, itemId, target }) {
  const row = BY_ID.get(rt?.state?.items?.[itemId]?.typeId);
  if (!row || !LIVE.has(row.id)) fail(WARDS.has(row?.id) ? 'Door rows are adapter-only; root must route them through timed_door_ward' : 'Item operation is not source-complete');
  const ctx = context(rt, true), now = observeClock(rt, rt.state);
  if (!ctx || now === null || typeof rt.event !== 'function') fail('Spatial item runtime is not RUNNING with valid clock/event hooks');
  const actor = actorFor(rt, actorId, row), item = itemFor(rt, actorId, itemId, row, now), selected = targetFor(rt, row, target);
  const data = rt.state.spatialItemsI007;
  if (data !== undefined && !validateValue(data, ctx, now)) fail('Invalid spatial item checkpoint state');
  const onceKey = row.id === 'D136' ? `D136:${ctx.hauntId}:${actorId}` : null;
  if (onceKey && data?.oncePerHaunt?.[onceKey]) fail('D136 was already used by this actor this haunt');
  return { ctx, now, row, actor, item, selected, onceKey };
}

function fingerprint(rt, auth) {
  const { ctx, actorId, itemId, row, selected } = auth;
  const actor = rt.state.players?.[actorId], item = rt.state.items?.[itemId];
  const monster = rt.state.monsters?.[selected.monsterId];
  const partyTarget = row.id === 'D170' ? targetFor(rt, row, 'current-hunt') : null;
  return JSON.stringify({
    lifecycle: rt.state.lifecycle, stateId: rt.state.id, scenarioId: rt.state.scenarioId, generation: rt.state.generation,
    phaseId: currentIdentity(rt.state)?.phaseId, runId: currentIdentity(rt.state)?.runId,
    roomId: rt.state.roomId || rt.room?.roomId, frameId: rt.state.frameId || rt.room?.frameId,
    actor: actor && { id: actor.id, connected: actor.connected, health: actor.health, sanity: actor.sanity, nodeRole: actor.nodeRole, roomId: actor.roomId, physicalRoomId: actor.physicalRoomId, inventory: actor.inventory },
    item: item && { id: item.id, typeId: item.typeId, owner: item.owner, uses: item.uses, spent: item.spent, readyAt: item.readyAt },
    monster: monster && { id: monster.id, nodeRole: monster.nodeRole, nextNode: monster.nextNode },
    selected, partyTarget,
    spatialItemsI007: rt.state.spatialItemsI007 || null
  });
}

function prepare(rt, request = {}) {
  const found = inspect(rt, request);
  const auth = { ...found, rt, actorId: request.actorId, itemId: request.itemId, target: request.target,
    state: rt.state, room: rt.room, resetVersion: RESET.get(rt) || 0 };
  auth.signature = fingerprint(rt, auth);
  const plan = Object.freeze({ sourceId: found.row.id, actorId: request.actorId, itemId: request.itemId, target: request.target });
  PLANS.set(plan, { ...auth, used: false });
  return plan;
}

function d170WindowActive(rt, result, now) {
  if (!result || now >= result.expiresAt || currentIdentity(rt.state)?.phaseId !== result.phaseId
    || currentIdentity(rt.state)?.hauntId !== result.hauntId) return false;
  return true;
}

function activeD170(rt, result, now) {
  if (!d170WindowActive(rt, result, now) || now < result.at) return false;
  const monster = rt.state.monsters?.[result.monsterId];
  if (!monster || monster.id !== result.monsterId || !monster.targetId) return false;
  const player = rt.state.players?.[monster.targetId];
  if (!player || player.id !== monster.targetId || player.connected !== true || !Number.isFinite(player.health) || player.health <= 0) return false;
  return true;
}

function apply(rt, plan) {
  const auth = plan && typeof plan === 'object' ? PLANS.get(plan) : null;
  if (!auth || auth.rt !== rt || auth.used || plan.sourceId !== auth.row.id || plan.actorId !== auth.actorId
    || plan.itemId !== auth.itemId || plan.target !== auth.target) fail('Invalid, forged, stale, or reused spatial item plan');
  auth.used = true; PLANS.delete(plan);
  const current = inspect(rt, { actorId: auth.actorId, itemId: auth.itemId, target: auth.target });
  if (rt.state !== auth.state || rt.room !== auth.room || (RESET.get(rt) || 0) !== auth.resetVersion
    || current.ctx.runId !== auth.ctx.runId || current.ctx.phaseId !== auth.ctx.phaseId
    || current.ctx.hauntId !== auth.ctx.hauntId || current.ctx.generation !== auth.ctx.generation
    || current.now < auth.now || current.row !== auth.row || current.actor !== auth.actor || current.item !== auth.item
    || JSON.stringify(current.selected) !== JSON.stringify(auth.selected) || fingerprint(rt, auth) !== auth.signature) fail('Stale spatial item plan');
  if (!Number.isSafeInteger(current.now + auth.row.cooldownMs)
    || auth.row.durationMs !== undefined && !Number.isSafeInteger(current.now + auth.row.durationMs)) fail('Spatial item expiry exceeds safe clock range');
  const { state } = rt, actor = auth.actor, item = auth.item, prior = state.spatialItemsI007;
  if (prior !== undefined && !validateValue(prior, current.ctx, current.now)) fail('Invalid spatial item state');
  const old = { sanity: actor.sanity, uses: item.uses, spent: item.spent, readyAt: item.readyAt,
    data: prior === undefined ? undefined : clone(prior), events: Array.isArray(state.events) ? state.events.length : null };
  try {
    const data = prior || emptyState(current.ctx), now = current.now;
    actor.sanity -= auth.row.sanityCost;
    item.uses--;
    item.spent = item.uses === 0;
    item.readyAt = now + auth.row.cooldownMs;
    if (auth.row.id === 'D136') {
      data.oncePerHaunt[auth.onceKey] = true;
      data.privateResults[auth.actorId] = { sourceId: 'D136', kind: auth.row.operation, monsterId: auth.selected.monsterId,
        nodeRole: auth.selected.nodeRole, nextNode: auth.selected.nextNode, at: now, hauntId: current.ctx.hauntId, phaseId: current.ctx.phaseId };
    } else if (auth.row.id === 'D153') {
      data.privateResults[auth.actorId] = { sourceId: 'D153', kind: auth.row.operation, monsterId: auth.selected.monsterId,
        at: now, expiresAt: now + auth.row.durationMs, hauntId: current.ctx.hauntId, phaseId: current.ctx.phaseId };
    } else {
      data.partyResult = { sourceId: 'D170', kind: auth.row.operation, monsterId: auth.selected.monsterId,
        at: now, expiresAt: now + auth.row.durationMs, hauntId: current.ctx.hauntId, phaseId: current.ctx.phaseId };
    }
    state.spatialItemsI007 = data;
    rt.event('spatial-item-used', auth.actorId, { itemId: item.id, sourceId: auth.row.id, operation: auth.row.operation, usesRemaining: item.uses });
    return { sourceId: auth.row.id, operation: auth.row.operation };
  } catch (error) {
    actor.sanity = old.sanity; item.uses = old.uses; item.spent = old.spent;
    if (old.readyAt === undefined) delete item.readyAt; else item.readyAt = old.readyAt;
    if (old.data === undefined) delete state.spatialItemsI007; else state.spatialItemsI007 = old.data;
    if (old.events !== null) state.events.length = old.events;
    throw error;
  }
}

function use(rt, request) { return apply(rt, prepare(rt, request)); }

function snapshot(rt, viewerId) {
  const state = rt?.state, viewer = state?.players?.[viewerId], ctx = context(rt, true);
  if (!viewer || viewer.id !== viewerId || viewer.connected !== true || !ctx || [viewer.roomId, viewer.physicalRoomId].some(id => id !== undefined && id !== ctx.roomId)) return { lastResult: null, partyResult: null, uses: { D136: { used: 0, limit: 0, hauntId: null } } };
  const now = observeClock(rt, state);
  if (now === null) return { lastResult: null, partyResult: null, uses: { D136: { used: 0, limit: 0, hauntId: ctx.hauntId } } };
  const data = state.spatialItemsI007;
  if (data !== undefined && !validateValue(data, ctx, now)) return { lastResult: null, partyResult: null, uses: { D136: { used: 0, limit: 0, hauntId: ctx.hauntId } } };
  const privateResult = data?.privateResults?.[viewerId];
  let lastResult = null;
  if (privateResult?.sourceId === 'D136' && now >= privateResult.at && state.monsters?.[privateResult.monsterId]?.nextNode === privateResult.nextNode && state.monsters?.[privateResult.monsterId]?.nodeRole === privateResult.nodeRole
    && currentIdentity(state)?.phaseId === privateResult.phaseId && currentIdentity(state)?.hauntId === privateResult.hauntId) {
    lastResult = clone(privateResult);
  } else if (privateResult?.sourceId === 'D153' && now >= privateResult.at && now < privateResult.expiresAt
    && currentIdentity(state)?.phaseId === privateResult.phaseId && currentIdentity(state)?.hauntId === privateResult.hauntId) {
    const monster = state.monsters?.[privateResult.monsterId];
    if (monster && C.roles.includes(monster.nodeRole)) lastResult = { ...clone(privateResult), nodeRole: monster.nodeRole, remainingMs: privateResult.expiresAt - now };
  }
  const onceKey = `D136:${ctx.hauntId}:${viewerId}`;
  let partyResult = null;
  if (activeD170(rt, data?.partyResult, now)) {
    const monster = state.monsters[data.partyResult.monsterId];
    partyResult = { sourceId: 'D170', kind: 'reveal_current_hunted_player', monsterId: monster.id,
      targetId: monster.targetId, at: data.partyResult.at, expiresAt: data.partyResult.expiresAt,
      remainingMs: data.partyResult.expiresAt - now };
  }
  return { lastResult, partyResult, uses: { D136: { used: data?.oncePerHaunt?.[onceKey] ? 1 : 0, limit: 1, hauntId: ctx.hauntId } } };
}

function tick(rt) {
  const ctx = context(rt, true), now = ctx && observeClock(rt, rt.state);
  if (!ctx || now === null) return 0;
  const data = rt.state.spatialItemsI007;
  if (data === undefined) return 0;
  if (!validateValue(data, ctx, now)) fail('Invalid spatial item checkpoint state');
  let removed = 0;
  for (const [actorId, result] of Object.entries(data.privateResults)) {
    if (result.sourceId === 'D136' && (rt.state.monsters?.[result.monsterId]?.nextNode !== result.nextNode || rt.state.monsters?.[result.monsterId]?.nodeRole !== result.nodeRole)
      || result.sourceId === 'D153' && now >= result.expiresAt) { delete data.privateResults[actorId]; removed++; }
  }
  if (data.partyResult && !d170WindowActive(rt, data.partyResult, now)) { data.partyResult = null; removed++; }
  return removed;
}

function wardDefinition(id) {
  if (!WARDS.has(id)) return null;
  const row = BY_ID.get(id);
  return freeze({ id: row.id, name: row.name, operation: 'timed_door_ward', uses: row.uses,
    cooldownMs: row.cooldownMs, sanityCost: row.sanityCost, durationMs: row.durationMs,
    target: 'authoritative-door-anchor', blocks: ['monster-crossing'], playerPassage: true,
    source: { sourceHash: row.source.rowSha256.toUpperCase(), line: row.source.line } });
}

function definition(id) { return BY_ID.get(id) || null; }

module.exports = { DATA, LIVE, WARDS, definition, wardDefinition, setup, reset, validateState, prepare, apply, use, snapshot, tick };
