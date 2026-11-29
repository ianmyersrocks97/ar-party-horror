'use strict';

// I011 isolated source mechanics; root owns World/runtime and consumer wiring.
const fs = require('node:fs');
const path = require('node:path');
const C = require('./catalog.cjs');
const Room = require('../contract.cjs');
const Web = require('./web-haunts.cjs');
const deepFreeze = value => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) deepFreeze(child);
    Object.freeze(value);
  }
  return value;
};
const DATA = deepFreeze(JSON.parse(fs.readFileSync(path.join(__dirname, 'monster-control-items.json'), 'utf8').replace(/^\uFEFF/, '')));
const ITEMS = new Map(DATA.source.items.map(x => [x.id, Object.freeze(x)]));
const PLANS = new WeakMap();
const CLOCK = new WeakMap();
const RESET = new WeakMap();
const MONSTER_INSTANCES = new WeakMap();
const LIVE_INSTANCES = new WeakMap();
const STORE_KEY = 'monsterControlItemsI011';
const EFFECT_MS = 10000;
const SOURCE_SHA256 = '57b6e81f25e720a9e7d17fe9c9fca53da9d2324a989ae861e4236188fec7184b';
const fail = message => { throw new Error(message); };
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const record = x => !!x && typeof x === 'object' && !Array.isArray(x);
const text = x => typeof x === 'string' && x.length > 0 && x.length <= 160;
const safe = x => Number.isSafeInteger(x) && x >= 0;
const clone = x => JSON.parse(JSON.stringify(x));
const keysAre = (x, keys) => record(x) && Object.keys(x).sort().join(',') === keys.split(',').sort().join(',');
const escapeRe = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function validateDefinition(row) {
  if (!record(row) || !['D213', 'D227'].includes(row.id) || row.status !== 'DRAFT'
    || !text(row.name) || !['lose-user-node', 'bind-monster-node'].includes(row.operation)
    || !Number.isSafeInteger(row.uses) || row.uses < 1 || row.sanityCost !== 10
    || row.durationMs !== EFFECT_MS || !Number.isSafeInteger(row.cooldownMs)
    || !row.source || !Number.isSafeInteger(row.source.line) || !/^[a-f0-9]{64}$/.test(row.source.rowSha256 || '')
    || typeof row.source.text !== 'string' || !row.source.text) fail('Invalid monster-control source definition');
  const expected = row.id === 'D213'
    ? ['Flashlight with Dying Batteries', 'lose-user-node', 3, 20000, 81, 'b797ba46664c1f884a8186ea837b05bb322388a65cec5a4b9d1f91c3b31ef3e8']
    : ['Flaxseed Egg', 'bind-monster-node', 2, 30000, 108, '99278d2f8c019b111ab90fdea015139fa5333a3a8a0287650054d617ce4fbf38'];
  if (row.name !== expected[0] || row.operation !== expected[1] || row.uses !== expected[2]
    || row.cooldownMs !== expected[3] || row.source.line !== expected[4] || row.source.rowSha256 !== expected[5]) fail('Monster-control definition differs from its source row');
  return true;
}
if (DATA.schema !== 'haunt-items/monster-control/1' || DATA.sourceStatus !== 'DRAFT' || DATA.available !== false
  || DATA.source.sha256 !== SOURCE_SHA256
  || DATA.source.items.length !== 2) fail('Invalid I011 data source manifest');
for (const item of DATA.source.items) validateDefinition(item);

function phaseIdentity(state) {
  const extPresent = record(state.extensions) && own(state.extensions, 'campaign');
  const legacyPresent = own(state, 'campaign');
  if (extPresent) {
    const campaign = state.extensions.campaign;
    if (!record(campaign) || !text(campaign.runId) || !text(campaign.phaseId)) return null;
    return { runId: campaign.runId, phaseId: campaign.phaseId };
  }
  if (!text(state.id)) return null;
  const legacy = legacyPresent ? state.campaign : null;
  if (legacyPresent && (!record(legacy) || !text(legacy.runId))) return null;
  const phaseId = state.phaseId !== undefined ? state.phaseId : (legacyPresent ? legacy.phaseId : state.id);
  if (!text(phaseId)) return null;
  return { runId: legacyPresent ? legacy.runId : (text(state.hauntId) ? state.hauntId : state.id), phaseId };
}

function context(rt, requireRunning = false) {
  const state = rt?.state, room = rt?.room;
  if (!record(state) || requireRunning && state.lifecycle !== 'RUNNING' || !text(state.id) || !text(state.scenarioId)
    || !Number.isSafeInteger(state.generation) || state.generation < 1 || !record(room)
    || !text(room.roomId) || state.roomId !== room.roomId || state.physicalRoomId !== undefined && state.physicalRoomId !== room.roomId
    || state.frameId !== room.frameId || state.roomRevision !== undefined && state.roomRevision !== room.revision
    || !Number.isSafeInteger(room.revision) || room.revision < 0) return null;
  const layout = Room.layouts.find(x => x.roomId === room.roomId);
  if (!layout) return null;
  try { Room.validateRoom(room, layout); } catch { return null; }
  const phase = phaseIdentity(state);
  if (!phase) return null;
  return { state, room, stateId: state.id, scenarioId: state.scenarioId, generation: state.generation,
    lifecycle: state.lifecycle, roomId: room.roomId, frameId: room.frameId, roomRevision: room.revision,
    runId: phase.runId, phaseId: phase.phaseId };
}

function rawNow(rt) {
  try { const now = rt?.now?.(); return safe(now) ? now : null; }
  catch (error) { throw error; }
}

function clockAccept(rt, state, now, observe = false) {
  if (!safe(now)) return false;
  const prior = CLOCK.get(rt);
  if (prior?.state === state && now < prior.now) return false;
  if (observe) CLOCK.set(rt, { state, now });
  return true;
}

function contextSignature(ctx) {
  return JSON.stringify({ stateId: ctx.stateId, scenarioId: ctx.scenarioId, generation: ctx.generation,
    lifecycle: ctx.lifecycle, roomId: ctx.roomId, frameId: ctx.frameId, roomRevision: ctx.roomRevision,
    runId: ctx.runId, phaseId: ctx.phaseId });
}

function actorAllowed(state, actorId) {
  const actor = state.players?.[actorId];
  if (!actor || actor.id !== actorId || actor.connected !== true || !Number.isFinite(actor.health) || actor.health <= 0
    || !Number.isFinite(actor.sanity) || actor.sanity < 10 || actor.sanity > 100) return null;
  const web = state.extensions?.webHaunts;
  if (Web.owns(state.scenarioId) && (!record(web) || web.scenarioId !== state.scenarioId || web.status !== 'ACTIVE'
    || web.participants?.[actorId]?.status !== 'FREE')) return null;
  if (actor.roomId !== undefined && actor.roomId !== state.roomId || actor.physicalRoomId !== undefined && actor.physicalRoomId !== state.roomId) return null;
  if (actor.nodeRole !== undefined && !C.roles.includes(actor.nodeRole)) return null;
  return actor;
}

function monsterAllowed(ctx, monsterId) {
  if (!text(monsterId)) return null;
  const monster = ctx.state.monsters?.[monsterId];
  if (!record(monster) || monster.id !== monsterId || !C.roles.includes(monster.nodeRole)
    || monster.roomId !== undefined && monster.roomId !== ctx.roomId
    || monster.physicalRoomId !== undefined && monster.physicalRoomId !== ctx.roomId) return null;
  return monster;
}

function parseTarget(target) {
  if (typeof target !== 'string' || !target.startsWith('monster:') || target.length <= 8) fail('Choose a current named monster');
  return target.slice(8);
}

function empty(ctx) {
  return { version: 1, stateId: ctx.stateId, scenarioId: ctx.scenarioId, generation: ctx.generation,
    roomId: ctx.roomId, frameId: ctx.frameId, roomRevision: ctx.roomRevision, runId: ctx.runId,
    phaseId: ctx.phaseId, phaseClosed: false, nextId: 1, effects: [], receipts: [], archivedPhases: [], identities: [] };
}

const STORE_KEYS = 'archivedPhases,effects,frameId,generation,identities,nextId,phaseClosed,phaseId,receipts,roomId,roomRevision,runId,scenarioId,stateId,version';
const EFFECT_KEYS = 'actorId,effectId,expiresAt,frameId,generation,itemId,mode,monsterId,monsterInstanceId,monsterProvider,phaseId,pinnedNode,roomId,roomRevision,runId,scenarioId,sourceId,sourceRowSha256,sourceSha256,startedAt,stateId';
const RECEIPT_KEYS = 'actorId,commandId,effectId,expiresAt,frameId,generation,itemId,monsterId,monsterInstanceId,monsterProvider,phaseId,readyAt,roomId,roomRevision,runId,sanityAfter,sanityBefore,scenarioId,signature,sourceId,sourceRowSha256,sourceSha256,startedAt,stateId,usesAfter';

function validStore(value, ctx, savedAt, { allowUnboundInstance = false, pendingPayment = false } = {}) {
  if (!safe(savedAt) || !keysAre(value, STORE_KEYS) || value.version !== 1 || value.stateId !== ctx.stateId
    || value.scenarioId !== ctx.scenarioId || value.generation !== ctx.generation || value.roomId !== ctx.roomId
    || value.frameId !== ctx.frameId || value.roomRevision !== ctx.roomRevision || value.runId !== ctx.runId
    || value.phaseId !== ctx.phaseId || !Number.isSafeInteger(value.nextId) || value.nextId < 1
    || !Array.isArray(value.effects) || !Array.isArray(value.receipts) || !Array.isArray(value.archivedPhases)
    || !Array.isArray(value.identities) || typeof value.phaseClosed !== 'boolean' || value.phaseClosed && value.effects.length !== 0
    || value.archivedPhases.some(p => !text(p) || p === value.phaseId)
    || new Set(value.archivedPhases).size !== value.archivedPhases.length) return false;
  const identities = new Map();
  for (const identity of value.identities) {
    if (!keysAre(identity, 'monsterId,monsterInstanceId,monsterProvider') || !text(identity.monsterId)
      || !text(identity.monsterInstanceId) || identity.monsterProvider !== 'state.monsters'
      || identities.has(identity.monsterInstanceId)) return false;
    const match = identity.monsterInstanceId.match(new RegExp(`^${escapeRe(ctx.stateId)}:monster:${escapeRe(identity.monsterId)}:(\\d+)$`));
    if (!match || !Number.isSafeInteger(Number(match[1])) || Number(match[1]) < 1 || Number(match[1]) >= value.nextId) return false;
    identities.set(identity.monsterInstanceId, identity.monsterId);
  }
  const effectIds = new Set(), effectsById = new Map(), receiptIds = new Set(), receiptEffectIds = new Set();
  for (const effect of value.effects) {
    const definition = ITEMS.get(effect?.sourceId), monster = ctx.state.monsters?.[effect?.monsterId];
    const latestExpiry = Number.isSafeInteger(effect?.startedAt + EFFECT_MS) ? effect.startedAt + EFFECT_MS : null;
    if (!keysAre(effect, EFFECT_KEYS) || !definition || !text(effect.actorId) || !text(effect.itemId)
      || !text(effect.monsterId) || !text(effect.monsterInstanceId) || !text(effect.effectId)
      || effect.monsterProvider !== 'state.monsters' || effect.mode !== definition.operation
      || effect.phaseId !== ctx.phaseId || effect.roomId !== ctx.roomId
      || effect.stateId !== ctx.stateId || effect.scenarioId !== ctx.scenarioId || effect.generation !== ctx.generation
      || effect.runId !== ctx.runId || effect.frameId !== ctx.frameId || effect.roomRevision !== ctx.roomRevision
      || effect.sourceSha256 !== SOURCE_SHA256 || effect.sourceRowSha256 !== definition.source.rowSha256
      || !safe(effect.startedAt) || effect.startedAt > savedAt || latestExpiry === null
      || !safe(effect.expiresAt) || effect.expiresAt !== latestExpiry
      || effect.sourceId === 'D213' && effect.pinnedNode !== null
      || effect.sourceId === 'D227' && (!C.roles.includes(effect.pinnedNode) || effect.startedAt <= savedAt && savedAt < effect.expiresAt && monster?.nodeRole !== effect.pinnedNode)
      || !monsterAllowed(ctx, effect.monsterId)
      || (monster.controlInstanceId !== effect.monsterInstanceId && !(allowUnboundInstance && monster.controlInstanceId === undefined))
      || !currentActorIdentity(ctx.state, effect.actorId, ctx.roomId)
      || !ctx.state.items?.[effect.itemId] || ctx.state.items[effect.itemId].id !== effect.itemId
      || ctx.state.items[effect.itemId].typeId !== effect.sourceId || effectIds.has(effect.effectId)) return false;
    const match = effect.effectId.match(new RegExp(`^${escapeRe(ctx.stateId)}:mc:([1-9]\\d*)$`));
    if (!match || !Number.isSafeInteger(Number(match[1])) || Number(match[1]) >= value.nextId) return false;
    effectIds.add(effect.effectId);
    effectsById.set(effect.effectId, effect);
  }
  for (const receipt of value.receipts) {
    const definition = ITEMS.get(receipt?.sourceId);
    const latestExpiry = Number.isSafeInteger(receipt?.startedAt + EFFECT_MS) ? receipt.startedAt + EFFECT_MS : null;
    const latestReady = definition && Number.isSafeInteger(receipt?.startedAt + definition.cooldownMs)
      ? receipt.startedAt + definition.cooldownMs : null;
    if (!keysAre(receipt, RECEIPT_KEYS) || !text(receipt.actorId) || !text(receipt.itemId) || !text(receipt.monsterId)
      || !text(receipt.commandId) || !text(receipt.signature) || !text(receipt.effectId) || !definition
      || receipt.stateId !== ctx.stateId || receipt.scenarioId !== ctx.scenarioId || receipt.generation !== ctx.generation
      || receipt.runId !== ctx.runId || receipt.roomId !== ctx.roomId || receipt.frameId !== ctx.frameId
      || receipt.roomRevision !== ctx.roomRevision || (receipt.phaseId !== ctx.phaseId && !value.archivedPhases.includes(receipt.phaseId))
      || !text(receipt.monsterInstanceId) || receipt.monsterProvider !== 'state.monsters'
      || receipt.sourceSha256 !== SOURCE_SHA256 || receipt.sourceRowSha256 !== definition.source.rowSha256
      || !safe(receipt.startedAt) || receipt.startedAt > savedAt || latestExpiry === null || latestReady === null
      || !safe(receipt.expiresAt) || receipt.expiresAt !== latestExpiry
      || !safe(receipt.readyAt) || receipt.readyAt !== latestReady
      || !Number.isFinite(receipt.sanityBefore) || receipt.sanityBefore < 10 || receipt.sanityBefore > 100
      || !Number.isFinite(receipt.sanityAfter) || receipt.sanityAfter !== receipt.sanityBefore - 10
      || !Number.isSafeInteger(receipt.usesAfter) || receipt.usesAfter < 0
      || identities.get(receipt.monsterInstanceId) !== receipt.monsterId
      || !currentActorIdentity(ctx.state, receipt.actorId, ctx.roomId)
      || (ctx.state.monsters?.[receipt.monsterId] && !monsterAllowed(ctx, receipt.monsterId))
      || !ctx.state.items?.[receipt.itemId] || ctx.state.items[receipt.itemId].id !== receipt.itemId
      || ctx.state.items[receipt.itemId].typeId !== receipt.sourceId
      || receiptIds.has(receipt.commandId) || receiptEffectIds.has(receipt.effectId)) return false;
    const match = receipt.effectId.match(new RegExp(`^${escapeRe(ctx.stateId)}:mc:([1-9]\\d*)$`));
    if (!match || !Number.isSafeInteger(Number(match[1])) || Number(match[1]) >= value.nextId) return false;
    const effect = effectsById.get(receipt.effectId);
    if (effect && (effect.sourceId !== receipt.sourceId || effect.sourceSha256 !== receipt.sourceSha256
      || effect.sourceRowSha256 !== receipt.sourceRowSha256 || effect.stateId !== receipt.stateId
      || effect.scenarioId !== receipt.scenarioId || effect.generation !== receipt.generation
      || effect.runId !== receipt.runId || effect.roomId !== receipt.roomId || effect.frameId !== receipt.frameId
      || effect.roomRevision !== receipt.roomRevision || effect.phaseId !== receipt.phaseId
      || effect.actorId !== receipt.actorId || effect.itemId !== receipt.itemId || effect.monsterId !== receipt.monsterId
      || effect.monsterInstanceId !== receipt.monsterInstanceId || effect.monsterProvider !== receipt.monsterProvider
      || effect.startedAt !== receipt.startedAt || effect.expiresAt !== receipt.expiresAt)) return false;
    receiptIds.add(receipt.commandId);
    receiptEffectIds.add(receipt.effectId);
  }
  // Sequence numbers, not receipt array order or wall clock, establish paid stock history.
  const stock = new Map();
  for (const receipt of [...value.receipts].sort((a, b) => Number(a.effectId.slice(a.effectId.lastIndexOf(':') + 1)) - Number(b.effectId.slice(b.effectId.lastIndexOf(':') + 1)))) {
    if (stock.has(receipt.itemId) && receipt.usesAfter >= stock.get(receipt.itemId)) return false;
    stock.set(receipt.itemId, receipt.usesAfter);
  }
  for (const effectId of effectsById.keys()) if (!receiptEffectIds.has(effectId)) return false;
  for (const identity of value.identities) if (!value.receipts.some(r => r.monsterInstanceId === identity.monsterInstanceId && r.monsterId === identity.monsterId)) return false;
  if (!pendingPayment) for (const receipt of value.receipts) {
    const item = ctx.state.items[receipt.itemId];
    if (!safe(item.uses) || typeof item.spent !== 'boolean' || item.spent !== (item.uses === 0)
      || !safe(item.readyAt) || item.uses > receipt.usesAfter || item.readyAt < receipt.readyAt) return false;
  }
  return true;
}

// Only privately bound in-process instances can be retired this way. Detached
// candidates always go through validStore unmodified.
function liveView(rt, store) {
  const bindings = LIVE_INSTANCES.get(rt);
  if (!bindings || !store || !Array.isArray(store.effects)) return store;
  const effects = store.effects.filter(e => !bindings.has(e.monsterInstanceId)
    || bindings.get(e.monsterInstanceId) === rt.state.monsters?.[e.monsterId]);
  return effects.length === store.effects.length ? store : { ...store, effects };
}

function transition(rt) {
  const ctx = context(rt), store = rt?.state?.[STORE_KEY];
  if (!ctx || !store || store.phaseId === ctx.phaseId) return !!ctx;
  if (!store.phaseClosed || store.effects.length || !writable(rt.state, STORE_KEY)
    || !validStore(store, { ...ctx, phaseId: store.phaseId }, Number.MAX_SAFE_INTEGER)) return false;
  const next = clone(store);
  if (next.archivedPhases.includes(ctx.phaseId)) return false;
  next.archivedPhases.push(next.phaseId);
  next.phaseId = ctx.phaseId;
  next.phaseClosed = false;
  rt.state[STORE_KEY] = next;
  RESET.set(rt, (RESET.get(rt) || 0) + 1);
  return true;
}

function validateState(rt, candidate = rt?.state?.[STORE_KEY], savedAt) {
  const boundState = rt?.state, boundRoom = rt?.room;
  const time = savedAt;
  const ctx = rt?.state === boundState && rt?.room === boundRoom ? context(rt) : null;
  if (!ctx || !safe(time)) return false;
  return candidate === undefined || validStore(candidate, ctx, time);
}

function writable(object, key, allowMissing = false) {
  if (!record(object)) return false;
  const d = Object.getOwnPropertyDescriptor(object, key);
  return d ? own(d, 'value') && d.writable === true : allowMissing && Object.isExtensible(object);
}

function restoreProperty(object, key, descriptor) {
  if (descriptor) Object.defineProperty(object, key, descriptor);
  else delete object[key];
}

function phaseView(rt, store, ctx) {
  if (!store || store.phaseId === ctx.phaseId) return store;
  if (!store.phaseClosed || store.effects.length || store.archivedPhases.includes(ctx.phaseId)
    || !validStore(store, { ...ctx, phaseId: store.phaseId }, Number.MAX_SAFE_INTEGER)) fail('Invalid monster-control phase transition');
  const next = clone(store);
  next.archivedPhases.push(next.phaseId);
  next.phaseId = ctx.phaseId;
  next.phaseClosed = false;
  return next;
}

function collect(rt, actorId, itemId, target) {
  const ctx = context(rt, true);
  if (!ctx || typeof rt.now !== 'function') fail('Monster-control runtime must be running');
  const source = rt.state.items?.[itemId]?.typeId, definition = ITEMS.get(source);
  if (!definition) fail('Item is not an I011 monster-control source');
  const actor = actorAllowed(rt.state, actorId), item = rt.state.items?.[itemId];
  if (!actor || !item || item.id !== itemId || item.owner !== actorId || item.typeId !== source
    || !Array.isArray(actor.inventory) || !actor.inventory.includes(itemId)) fail('Connected living owner in the same room required');
  if (!Number.isSafeInteger(item.uses) || item.uses < 1 || item.spent === true) fail('Item has no remaining uses');
  if (item.readyAt !== undefined && !safe(item.readyAt)) fail('Invalid item cooldown value');
  const monsterId = parseTarget(target), monster = monsterAllowed(ctx, monsterId);
  if (!monster) fail('Choose a current monster in this physical room');
  if (definition.id === 'D213' && monster.targetId !== actorId) fail('The selected monster is not locked on to you');
  const store = phaseView(rt, rt.state[STORE_KEY], ctx);
  if (store !== undefined && !validStore(liveView(rt, store), ctx, Number.MAX_SAFE_INTEGER)) fail('Invalid monster-control state');
  return { ctx, definition, actor, item, monster, monsterId, target, store };
}

function snapshotCapture(rt, selection) {
  const { ctx, actor, item, monster } = selection;
  const state = ctx.state, room = ctx.room;
  return {
    rt, state, room, players: state.players, items: state.items, monsters: state.monsters,
    actor, item, monster, store: state[STORE_KEY], storeWire: JSON.stringify(state[STORE_KEY] ?? null), context: contextSignature(ctx),
    roomWire: JSON.stringify(room),
    actorWire: JSON.stringify({ id: actor.id, connected: actor.connected, health: actor.health, sanity: actor.sanity,
      nodeRole: actor.nodeRole, roomId: actor.roomId ?? null, physicalRoomId: actor.physicalRoomId ?? null,
      inventory: actor.inventory }),
    itemWire: JSON.stringify({ id: item.id, typeId: item.typeId, owner: item.owner, uses: item.uses,
      spent: item.spent ?? false, readyAt: item.readyAt ?? 0 }),
    monsterWire: JSON.stringify({ id: monster.id, nodeRole: monster.nodeRole, targetId: monster.targetId ?? null,
      chasingActorId: monster.chasingActorId ?? null, kind: monster.kind ?? null, species: monster.species ?? null,
      roomId: monster.roomId ?? null, physicalRoomId: monster.physicalRoomId ?? null,
      controlInstanceId: monster.controlInstanceId ?? null }),
    actorId: actor.id, itemId: item.id, monsterId: monster.id
  };
}

function captureMatches(capture, rt, { requireStore = true } = {}) {
  const ctx = context(rt, true);
  return !!ctx && capture.rt === rt && ctx.state === capture.state && ctx.room === capture.room
    && rt.state.players === capture.players && rt.state.items === capture.items && rt.state.monsters === capture.monsters
    && rt.state.players?.[capture.actorId] === capture.actor && rt.state.items?.[capture.itemId] === capture.item
    && rt.state.monsters?.[capture.monsterId] === capture.monster
    && (!requireStore || rt.state[STORE_KEY] === capture.store)
    && contextSignature(ctx) === capture.context && JSON.stringify(ctx.room) === capture.roomWire
    && JSON.stringify(rt.state[STORE_KEY] ?? null) === capture.storeWire
    && JSON.stringify({ id: capture.actor.id, connected: capture.actor.connected, health: capture.actor.health, sanity: capture.actor.sanity,
      nodeRole: capture.actor.nodeRole, roomId: capture.actor.roomId ?? null, physicalRoomId: capture.actor.physicalRoomId ?? null,
      inventory: capture.actor.inventory }) === capture.actorWire
    && JSON.stringify({ id: capture.item.id, typeId: capture.item.typeId, owner: capture.item.owner, uses: capture.item.uses,
      spent: capture.item.spent ?? false, readyAt: capture.item.readyAt ?? 0 }) === capture.itemWire
    && JSON.stringify({ id: capture.monster.id, nodeRole: capture.monster.nodeRole, targetId: capture.monster.targetId ?? null,
      chasingActorId: capture.monster.chasingActorId ?? null, kind: capture.monster.kind ?? null, species: capture.monster.species ?? null,
      roomId: capture.monster.roomId ?? null, physicalRoomId: capture.monster.physicalRoomId ?? null,
      controlInstanceId: capture.monster.controlInstanceId ?? null }) === capture.monsterWire;
}

function prepare(rt, { actorId, itemId, target } = {}) {
  const selection = collect(rt, actorId, itemId, target);
  const capture = snapshotCapture(rt, selection);
  const resetVersion = RESET.get(rt) || 0;
  let now;
  try { now = rawNow(rt); }
  catch (error) { if ((RESET.get(rt) || 0) !== resetVersion || !captureMatches(capture, rt)) fail('Authority changed during prepare clock callback'); throw error; }
  if ((RESET.get(rt) || 0) !== resetVersion || !captureMatches(capture, rt) || !clockAccept(rt, rt.state, now, true)) fail('Stale or invalid prepare context');
  if (selection.store !== undefined && !validStore(liveView(rt, selection.store), context(rt, true), now)) fail('Invalid active monster-control state');
  if (selection.item.readyAt !== undefined && selection.item.readyAt > now) fail('Item cooling down');
  if (selection.actor.sanity < selection.definition.sanityCost) fail('Insufficient Sanity');
  const token = Object.freeze(Object.create(null));
  PLANS.set(token, { ...selection, capture, runtime: rt, preparedAt: now, resetVersion, used: false });
  return token;
}

function consumePlan(rt, token, request) {
  const auth = token && PLANS.get(token);
  if (!auth || auth.runtime !== rt || !record(request) || !text(request.commandId) || !text(request.signature)) fail('Invalid monster-control plan or command envelope');
  if (auth.completed) {
    if ((RESET.get(rt) || 0) !== auth.resetVersion || auth.commandId !== request.commandId || auth.signature !== request.signature) fail('Paid retry does not match its original command');
    return { auth, duplicate: true };
  }
  if (auth.used) fail('Monster-control plan was already consumed');
  auth.used = true;
  return { auth, duplicate: false };
}

function response(receipt, duplicate = false) {
  const freeze = value => {
    if (record(value)) for (const child of Object.values(value)) freeze(child);
    return Object.freeze(value);
  };
  return freeze({ committed: !duplicate, duplicate, receipt: clone(receipt),
    event: { type: 'monster-control-item-committed', actorId: receipt.actorId,
      data: { sourceId: receipt.sourceId, itemId: receipt.itemId, monsterId: receipt.monsterId,
        effectId: receipt.effectId, expiresAt: receipt.expiresAt } } });
}

function commit(rt, token, request = {}) {
  const consumed = consumePlan(rt, token, request), auth = consumed.auth;
  if (consumed.duplicate) return response(auth.completed, true);
  const { actor, item, monster, definition } = auth, state = auth.capture.state;
  if (state.lifecycle !== 'RUNNING' || rt.state !== auth.capture.state || (RESET.get(rt) || 0) !== auth.resetVersion) fail('Stale monster-control context');
  const beforeClock = snapshotCapture(rt, collect(rt, auth.actor.id, auth.item.id, auth.target));
  let now;
  try { now = rawNow(rt); }
  catch (error) { if (!captureMatches(auth.capture, rt)) fail('Authority changed during commit clock callback'); throw error; }
  if (!captureMatches(auth.capture, rt) || !captureMatches(beforeClock, rt) || !clockAccept(rt, state, now, true)
    || now < auth.preparedAt || (RESET.get(rt) || 0) !== auth.resetVersion) fail('Stale or non-monotonic monster-control commit');
  const stored = state[STORE_KEY];
  const store = phaseView(rt, stored, context(rt, true));
  if (store !== undefined && !validStore(liveView(rt, store), context(rt, true), now)) fail('Invalid monster-control ledger at commit');
  const priorReceipt = store?.receipts.find(x => x.commandId === request.commandId);
  if (priorReceipt) {
    if (priorReceipt.signature !== request.signature || priorReceipt.sourceId !== definition.id
      || priorReceipt.actorId !== actor.id || priorReceipt.itemId !== item.id || priorReceipt.monsterId !== monster.id) fail('Paid command ID conflicts with an existing receipt');
    auth.completed = priorReceipt;
    auth.commandId = request.commandId;
    auth.signature = request.signature;
    return response(priorReceipt, true);
  }
  if (now < (item.readyAt || 0) || !actorAllowed(state, actor.id) || actor.sanity < definition.sanityCost
    || !Number.isSafeInteger(item.uses) || item.uses < 1 || item.spent === true
    || !Array.isArray(actor.inventory) || !actor.inventory.includes(item.id)
    || !monsterAllowed(context(rt, true), monster.id)) fail('Source eligibility changed before payment');
  if (definition.id === 'D213' && monster.targetId !== actor.id) fail('Selected lock-on ended before payment');
  if (!Number.isSafeInteger(now + EFFECT_MS) || !Number.isSafeInteger(now + definition.cooldownMs)) fail('Clock exceeds safe effect range');
  const current = store === undefined ? empty(context(rt, true)) : clone(liveView(rt, store));
  if (!Number.isSafeInteger(current.nextId + 1)) fail('Monster-control sequence exhausted');
  const effectId = `${state.id}:mc:${current.nextId}`;
  const instanceId = MONSTER_INSTANCES.get(monster) || `${state.id}:monster:${monster.id}:${current.nextId}`;
  if (!text(instanceId)) fail('Invalid monster instance identity');
  const effect = { effectId, sourceId: definition.id, sourceSha256: SOURCE_SHA256, sourceRowSha256: definition.source.rowSha256,
    stateId: auth.ctx.stateId, scenarioId: auth.ctx.scenarioId, generation: auth.ctx.generation, runId: auth.ctx.runId,
    actorId: actor.id, itemId: item.id, monsterId: monster.id, monsterProvider: 'state.monsters',
    monsterInstanceId: instanceId, mode: definition.operation, roomId: auth.ctx.roomId, frameId: auth.ctx.frameId,
    roomRevision: auth.ctx.roomRevision, phaseId: auth.ctx.phaseId, startedAt: now, expiresAt: now + EFFECT_MS,
    pinnedNode: definition.id === 'D227' ? monster.nodeRole : null };
  const usesAfter = item.uses - 1, sanityBefore = actor.sanity, sanityAfter = sanityBefore - definition.sanityCost;
  const receipt = { commandId: request.commandId, signature: request.signature, sourceId: definition.id,
    sourceSha256: SOURCE_SHA256, sourceRowSha256: definition.source.rowSha256,
    stateId: auth.ctx.stateId, scenarioId: auth.ctx.scenarioId, generation: auth.ctx.generation, runId: auth.ctx.runId,
    roomId: auth.ctx.roomId, frameId: auth.ctx.frameId, roomRevision: auth.ctx.roomRevision,
    actorId: actor.id, itemId: item.id, monsterId: monster.id, monsterInstanceId: instanceId,
    monsterProvider: 'state.monsters', effectId, phaseId: auth.ctx.phaseId,
    startedAt: now, expiresAt: now + EFFECT_MS, readyAt: now + definition.cooldownMs,
    sanityBefore, sanityAfter, usesAfter };
  current.nextId += 1;
  current.phaseClosed = false;
  current.effects.push(effect);
  current.receipts.push(receipt);
  if (!current.identities.some(x => x.monsterInstanceId === instanceId)) current.identities.push({ monsterId: monster.id, monsterInstanceId: instanceId, monsterProvider: 'state.monsters' });
  const validatedContext = context(rt, true);
  // Validate the prospective marker without granting the old marker any authority.
  const stagedMonster = { ...monster, controlInstanceId: instanceId };
  const stagedContext = { ...validatedContext, state: { ...state, monsters: { ...state.monsters, [monster.id]: stagedMonster } } };
  if (!validStore(current, stagedContext, now, { pendingPayment: true }) || !writable(actor, 'sanity') || !writable(item, 'uses')
    || !writable(item, 'spent', true) || !writable(item, 'readyAt', true)
    || !writable(monster, 'controlInstanceId', true)
    || definition.id === 'D213' && (!writable(monster, 'targetId')
      || monster.chasingActorId === actor.id && !writable(monster, 'chasingActorId'))
    || !writable(state, STORE_KEY, true)) fail('Monster-control transaction destination is not writable');

  const descriptors = [
    [actor, 'sanity', Object.getOwnPropertyDescriptor(actor, 'sanity')],
    [item, 'uses', Object.getOwnPropertyDescriptor(item, 'uses')],
    [item, 'spent', Object.getOwnPropertyDescriptor(item, 'spent')],
    [item, 'readyAt', Object.getOwnPropertyDescriptor(item, 'readyAt')],
    [monster, 'controlInstanceId', Object.getOwnPropertyDescriptor(monster, 'controlInstanceId')],
    [state, STORE_KEY, Object.getOwnPropertyDescriptor(state, STORE_KEY)]
  ];
  if (definition.id === 'D213') {
    descriptors.push([monster, 'targetId', Object.getOwnPropertyDescriptor(monster, 'targetId')]);
    if (monster.chasingActorId === actor.id) descriptors.push([monster, 'chasingActorId', Object.getOwnPropertyDescriptor(monster, 'chasingActorId')]);
  }
  try {
    actor.sanity = sanityAfter;
    item.uses = usesAfter;
    item.spent = usesAfter === 0;
    item.readyAt = receipt.readyAt;
    monster.controlInstanceId = instanceId;
    if (definition.id === 'D213') {
      monster.targetId = null;
      if (monster.chasingActorId === actor.id) monster.chasingActorId = null;
    }
    state[STORE_KEY] = current;
  } catch (error) {
    for (const [object, key, descriptor] of descriptors.reverse()) {
      try { restoreProperty(object, key, descriptor); } catch { /* Best-effort rollback; prevalidated data objects are expected. */ }
    }
    throw error;
  }
  if (stored && stored.phaseId !== current.phaseId) {
    RESET.set(rt, (RESET.get(rt) || 0) + 1);
    auth.resetVersion = RESET.get(rt);
  }
  MONSTER_INSTANCES.set(monster, instanceId);
  if (!LIVE_INSTANCES.has(rt)) LIVE_INSTANCES.set(rt, new Map());
  LIVE_INSTANCES.get(rt).set(instanceId, monster);
  auth.completed = receipt;
  auth.commandId = request.commandId;
  auth.signature = request.signature;
  return response(receipt, false);
}

function use(rt, request) {
  const token = prepare(rt, request);
  return commit(rt, token, request.command || { commandId: request.commandId, signature: request.signature });
}

// Exact historical retries do not require a fresh eligible item or actor. The
// caller still authenticates the envelope and supplies the trusted save time.
function retryPaid(rt, request, { at } = {}) {
  const ctx = context(rt), store = rt?.state?.[STORE_KEY];
  if (!ctx || !safe(at) || !record(request) || !text(request.commandId) || !text(request.signature)
    || !store || !validStore(liveView(rt, store), ctx, at)) fail('Invalid paid retry context');
  const receipt = store.receipts.find(r => r.commandId === request.commandId);
  if (!receipt || receipt.signature !== request.signature || receipt.actorId !== request.actorId
    || receipt.itemId !== request.itemId || `monster:${receipt.monsterId}` !== request.target) fail('Paid retry does not match its original command');
  return response(receipt, true);
}

function liveEffects(rt, at) {
  const ctx = context(rt, true), store = rt?.state?.[STORE_KEY];
  if (!ctx || !safe(at)) return null;
  if (store === undefined) return [];
  const view = liveView(rt, store);
  if (!validStore(view, ctx, at)) return null;
  return view.effects.filter(effect => effect.phaseId === ctx.phaseId && effect.roomId === ctx.roomId
    && at < effect.expiresAt && rt.state.monsters?.[effect.monsterId]?.controlInstanceId === effect.monsterInstanceId
    && MONSTER_INSTANCES.get(rt.state.monsters[effect.monsterId]) === effect.monsterInstanceId);
}

// Called only by the trusted checkpoint loader after validateState succeeds;
// JSON alone cannot mint the private in-process entity binding.
function bindRestored(rt, savedAt) {
  const ctx = context(rt, true), store = rt?.state?.[STORE_KEY];
  if (!ctx || !store || !safe(savedAt) || !validStore(store, ctx, savedAt)) return false;
  const bindings = [];
  for (const effect of store.effects) {
    const monster = rt.state.monsters?.[effect.monsterId];
    if (!monster || monster.id !== effect.monsterId || monster.controlInstanceId !== effect.monsterInstanceId) return false;
    bindings.push([monster, effect.monsterInstanceId]);
  }
  if (!LIVE_INSTANCES.has(rt)) LIVE_INSTANCES.set(rt, new Map());
  for (const [monster, instanceId] of bindings) { MONSTER_INSTANCES.set(monster, instanceId); LIVE_INSTANCES.get(rt).set(instanceId, monster); }
  return true;
}

function currentActorIdentity(state, actorId, roomId) {
  const actor = state.players?.[actorId];
  return actor && actor.id === actorId
    && (actor.roomId === undefined || actor.roomId === roomId)
    && (actor.physicalRoomId === undefined || actor.physicalRoomId === roomId)
    && (actor.nodeRole === undefined || C.roles.includes(actor.nodeRole)) ? actor : null;
}

function losesNode(rt, monsterId, actorId, { at } = {}) {
  if (!safe(at)) return false;
  const ctx = context(rt, true), monster = ctx && monsterAllowed(ctx, monsterId), actor = ctx && currentActorIdentity(ctx.state, actorId, ctx.roomId);
  if (!ctx || !monster || !actor) return false;
  const effects = liveEffects(rt, at);
  return effects === null || effects.some(x => x.sourceId === 'D213' && x.monsterId === monsterId
    && x.monsterInstanceId === monster.controlInstanceId && x.actorId === actorId);
}

function canTarget(rt, monsterId, actorId, { at } = {}) {
  if (!safe(at)) return false;
  const ctx = context(rt, true), monster = ctx && monsterAllowed(ctx, monsterId), actor = ctx && currentActorIdentity(ctx.state, actorId, ctx.roomId);
  if (!ctx || !monster || !actor) return false;
  const effects = liveEffects(rt, at);
  return effects !== null && !effects.some(x => x.sourceId === 'D213' && x.monsterId === monsterId
    && x.monsterInstanceId === monster.controlInstanceId && x.actorId === actorId);
}

function canMoveNode(rt, { monsterId, fromNode, toNode, at } = {}) {
  if (!safe(at) || !C.roles.includes(fromNode) || !C.roles.includes(toNode)) return false;
  const ctx = context(rt, true), monster = ctx && monsterAllowed(ctx, monsterId);
  if (!ctx || !monster || monster.nodeRole !== fromNode) return false;
  if (fromNode === toNode) return true;
  const effects = liveEffects(rt, at);
  return effects !== null && !effects.some(x => x.sourceId === 'D227' && x.monsterId === monsterId
    && x.monsterInstanceId === monster.controlInstanceId && x.pinnedNode === fromNode);
}

function tick(rt) {
  const boundState = rt?.state, boundRoom = rt?.room, ctx = context(rt, true);
  if (!ctx || typeof rt.now !== 'function' || rt.state !== boundState || rt.room !== boundRoom) return 0;
  const boundPlayers = boundState.players, boundItems = boundState.items, boundMonsters = boundState.monsters;
  const boundStore = boundState[STORE_KEY], boundContext = contextSignature(ctx), boundRoomWire = JSON.stringify(boundRoom);
  let now;
  try { now = rawNow(rt); } catch (error) {
    if (!context(rt, true) || rt.state !== boundState || rt.room !== boundRoom || boundState.players !== boundPlayers
      || boundState.items !== boundItems || boundState.monsters !== boundMonsters || boundState[STORE_KEY] !== boundStore) fail('Context changed during tick clock callback');
    throw error;
  }
  const post = context(rt, true);
  if (!post || rt.state !== boundState || rt.room !== boundRoom || boundState.players !== boundPlayers
    || boundState.items !== boundItems || boundState.monsters !== boundMonsters || boundState[STORE_KEY] !== boundStore
    || contextSignature(post) !== boundContext || JSON.stringify(boundRoom) !== boundRoomWire
    || !clockAccept(rt, boundState, now, true)) return 0;
  const store = rt.state[STORE_KEY];
  if (!store) return 0;
  const view = liveView(rt, store);
  if (!validStore(view, ctx, now) || !writable(store, 'effects')) return 0;
  const prior = store.effects.length;
  store.effects = view.effects.filter(x => now < x.expiresAt);
  return prior - store.effects.length;
}

function reset(rt) {
  if (!rt?.state) return false;
  RESET.set(rt, (RESET.get(rt) || 0) + 1);
  const current = rt.state[STORE_KEY];
  if (current === undefined) return true;
  const ctx = context(rt);
  if (!ctx || !record(current) || !Array.isArray(current.effects) || !Array.isArray(current.receipts) || !writable(rt.state, STORE_KEY)
    || !validStore(liveView(rt, current), { ...ctx, phaseId: current.phaseId }, Number.MAX_SAFE_INTEGER)) return false;
  const next = clone(liveView(rt, current));
  next.effects = [];
  next.phaseClosed = true;
  rt.state[STORE_KEY] = next;
  return next.phaseId === ctx.phaseId || transition(rt);
}

function snapshot(rt, viewerId, { at } = {}) {
  const actor = rt?.state?.players?.[viewerId];
  if (!actor || actor.id !== viewerId) return { available: false, activeEffects: [] };
  const ctx = context(rt, false), effects = liveEffects(rt, at);
  if (!ctx || effects === null) return { available: false, activeEffects: [] };
  return { available: false, activeEffects: effects.filter(x => x.actorId === viewerId).map(x => ({
    sourceId: x.sourceId, monsterId: x.monsterId, expiresAt: x.expiresAt
  })) };
}

module.exports = { DATA, STORE_KEY, validateDefinition, prepare, commit, use, retryPaid, transitionPhase: transition,
  validateState, canTarget, losesNode, canMoveNode, tick, reset, snapshot, bindRestored };
