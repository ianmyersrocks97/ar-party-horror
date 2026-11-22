'use strict';

// Typed source-backed truth/reveal items. Provider callbacks are server-owned
// and bound out-of-band; client targets and checkpoint JSON never certify truth.
const fs = require('node:fs');
const path = require('node:path');
const C = require('./catalog.cjs');
const Professions = require('./professions.cjs');
const { currentPhaseId } = require('./phase-identity.cjs');

const DATA = JSON.parse(fs.readFileSync(path.join(__dirname, 'truth-reveal-items.json'), 'utf8').replace(/^\uFEFF/, ''));
const BY_ID = new Map(DATA.items.map(row => [row.id, freezeDeep(row)]));
const OPERATIONS = new Set([
  'reveal_true_evidence', 'reveal_next_node', 'reveal_objective_hint_and_sanity',
  'reveal_monster_history_and_dead_clue', 'truth_test_monster_once_haunt',
  'truth_test_visible_monster', 'reveal_true_view', 'truth_test_visible_target',
  'reveal_true_reflection'
]);
const PLAN_AUTHORITY = new WeakMap();
const RESET_VERSION = new WeakMap();
const PROVIDER_AUTHORITY = new WeakMap();
const PROVIDER_KEYS = new Set(['evidence', 'monsterHistory', 'truthTest', 'trueView', 'trueReflection']);
const clone = value => JSON.parse(JSON.stringify(value));
const fail = message => { throw new Error(message); };

function freezeDeep(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(freezeDeep);
    Object.freeze(value);
  }
  return value;
}

function pending(message) {
  const error = new Error(`PENDING_DEPENDENCY: ${message}`);
  error.code = 'PENDING_DEPENDENCY';
  throw error;
}

function validateDefinition(row) {
  if (!row || typeof row !== 'object' || !/^D\d+$/.test(row.id || '') || !OPERATIONS.has(row.operation)) fail('Invalid truth/reveal item definition');
  if (row.status !== 'DRAFT proposal' || typeof row.name !== 'string' || !row.name) fail('Invalid truth/reveal source status');
  if (!Number.isSafeInteger(row.uses) || row.uses < 1 || !Number.isFinite(row.cooldownMs) || row.cooldownMs < 0 || !Number.isFinite(row.sanityCost) || row.sanityCost < 0) fail('Invalid item stock, cost, or cooldown');
  if (!row.source || !Number.isSafeInteger(row.source.line) || row.source.line < 1 || !/^[A-F0-9]{64}$/.test(row.source.rowSha256 || '') || row.source.file !== 'gameplay-dev/full-roster-20261121/Item Buff Table and Profession Passives.md') fail('Missing canonical source provenance');
  if (row.durationMs !== undefined && (!Number.isFinite(row.durationMs) || row.durationMs <= 0)) fail('Invalid source duration');
  return true;
}
for (const row of DATA.items) validateDefinition(row);

function validateState(data) {
  const object = value => value && typeof value === 'object' && !Array.isArray(value);
  const keys = (value, expected) => object(value) && Object.keys(value).sort().join(',') === expected.split(',').sort().join(',');
  const text = value => typeof value === 'string' && value.length > 0;
  const jsonObject = value => { if (!object(value)) return false; try { return JSON.stringify(value) !== undefined; } catch { return false; } };
  if (!keys(data, 'oncePerHaunt,privateResults,version') || data.version !== 1 || !object(data.oncePerHaunt) || !object(data.privateResults)) fail('Invalid truth/reveal item state');
  for (const [key, used] of Object.entries(data.oncePerHaunt)) if (!/^D158:.+:.+$/.test(key) || used !== true) fail('Invalid once-per-haunt truth counter');
  for (const [actorId, result] of Object.entries(data.privateResults)) {
    const row = object(result) && BY_ID.get(result.sourceId), v = result?.value;
    if (!text(actorId) || !row || !keys(result, row.durationMs === undefined ? 'at,kind,phaseId,sourceId,value' : 'at,expiresAt,kind,phaseId,sourceId,value') || result.kind !== row.operation || !Number.isFinite(result.at) || result.at < 0 || !text(result.phaseId) || (row.durationMs !== undefined && (!Number.isFinite(result.expiresAt) || result.expiresAt <= result.at || result.expiresAt - result.at !== row.durationMs))) fail('Invalid private truth/reveal result');
    let valid = false;
    switch (row.operation) {
      case 'reveal_true_evidence': valid = keys(v,'kind,evidenceId,spokenTruth,text') && ['lie','fake-noise','false-director-message'].includes(v.kind) && text(v.evidenceId) && text(v.spokenTruth) && text(v.text); break;
      case 'reveal_next_node': valid = keys(v,'monsterId,nodeRole') && text(v.monsterId) && C.roles.includes(v.nodeRole); break;
      case 'reveal_objective_hint_and_sanity': valid = keys(v,'hint,sanityRestored') && text(v.hint) && Number.isFinite(v.sanityRestored) && v.sanityRestored >= 0 && v.sanityRestored <= 100; break;
      case 'reveal_monster_history_and_dead_clue': valid = keys(v,'visitedRooms,deadClue') && Array.isArray(v.visitedRooms) && v.visitedRooms.every(text) && keys(v.deadClue,'id,text') && text(v.deadClue.id) && text(v.deadClue.text); break;
      case 'truth_test_monster_once_haunt': case 'truth_test_visible_monster': case 'truth_test_visible_target':
        valid = keys(v,'targetType,targetId,isFake') && (row.target === 'monster' ? v.targetType === 'monster' : ['monster','view'].includes(v.targetType)) && text(v.targetId) && typeof v.isFake === 'boolean'; break;
      case 'reveal_true_view': valid = keys(v,'viewId,trueView') && text(v.viewId) && jsonObject(v.trueView); break;
      case 'reveal_true_reflection': valid = keys(v,'anchorId,trueReflection') && C.roles.includes(v.anchorId) && jsonObject(v.trueReflection); break;
    }
    if (!valid) fail('Invalid private truth/reveal result value');
    try { clone(result.value); } catch { fail('Invalid private result JSON'); }
  }
  return true;
}

function emptyState() { return { version: 1, oncePerHaunt: {}, privateResults: {} }; }
function readState(rt) {
  if (!rt?.state) fail('Runtime state is required');
  const data = rt.state.truthRevealItems === undefined ? emptyState() : rt.state.truthRevealItems;
  validateState(data);
  return data;
}
function ensureState(rt) {
  if (rt.state.truthRevealItems === undefined) rt.state.truthRevealItems = emptyState();
  return readState(rt);
}

function bindAuthority(rt, providers) {
  if (!rt?.state || !providers || typeof providers !== 'object' || Array.isArray(providers)) fail('Runtime and server authority providers are required');
  if (PROVIDER_AUTHORITY.has(rt)) fail('Truth/reveal providers are already bound for this runtime');
  if (Object.keys(providers).some(key => !PROVIDER_KEYS.has(key))) fail('Unknown truth/reveal authority provider');
  const bound = {};
  for (const key of PROVIDER_KEYS) {
    if (providers[key] !== undefined && typeof providers[key] !== 'function') fail(`Invalid ${key} authority provider`);
    if (providers[key]) bound[key] = providers[key];
  }
  PROVIDER_AUTHORITY.set(rt, Object.freeze(bound));
  return true;
}

function requireRunning(rt) {
  if (!rt?.state || rt.state.lifecycle !== 'RUNNING') fail('Scenario is not running');
  if (typeof rt.now !== 'function' || typeof rt.event !== 'function') fail('Truth/reveal runtime hooks are incomplete');
  if (!Number.isFinite(rt.now())) fail('Finite runtime clock is required');
}
function actorFor(rt, actorId) {
  const actor = rt.state.players?.[actorId];
  if (!actor || actor.id !== actorId || actor.connected !== true || !Number.isFinite(actor.health) || actor.health <= 0) fail('Actor must be connected and living');
  if (!Number.isFinite(actor.sanity) || !C.roles.includes(actor.nodeRole)) fail('Actor state is incomplete');
  return actor;
}
function currentHauntKey(state) {
  const has = (value, key) => value && typeof value === 'object' && Object.prototype.hasOwnProperty.call(value, key);
  if (has(state.extensions, 'campaign')) {
    const value = state.extensions.campaign?.runId;
    return typeof value === 'string' && value ? value : null;
  }
  if (has(state, 'campaign')) {
    const value = state.campaign?.runId;
    return typeof value === 'string' && value ? value : null;
  }
  const value = state.id;
  return typeof value === 'string' && value ? value : null;
}
function parseTarget(row, target) {
  if (row.target === 'self') {
    if (target !== 'self') fail('This item is read by the actor');
    return { type: 'self', id: 'self' };
  }
  if (row.target === 'room') {
    if (target !== 'room') fail('This item targets the current room');
    return { type: 'room', id: 'room' };
  }
  if (row.target === 'monster') {
    if (typeof target !== 'string' || !target.startsWith('monster:') || target.length <= 8) fail('Choose a named monster');
    return { type: 'monster', id: target.slice(8) };
  }
  if (row.target === 'view') {
    if (typeof target !== 'string' || !target.startsWith('view:') || target.length <= 5) fail('Choose a named AR view');
    return { type: 'view', id: target.slice(5) };
  }
  if (row.target === 'monster-or-view') {
    if (typeof target === 'string' && target.startsWith('monster:') && target.length > 8) return { type: 'monster', id: target.slice(8) };
    if (typeof target === 'string' && target.startsWith('view:') && target.length > 5) return { type: 'view', id: target.slice(5) };
    fail('Choose a named monster or AR view');
  }
  if (row.target === 'mirror-anchor') {
    if (typeof target !== 'string' || !target.startsWith('anchor:') || target.length <= 7) fail('Choose a named mirror anchor');
    return { type: 'anchor', id: target.slice(7) };
  }
  if (row.target === 'evidence') {
    if (typeof target !== 'string' || !target.startsWith('evidence:') || target.length <= 9) fail('Choose a server-registered evidence record');
    return { type: 'evidence', id: target.slice(9) };
  }
  fail('Unsupported source target');
}
function roomId(rt) { return rt.state.roomId || rt.room?.roomId || rt.room?.id || null; }

function safeProviderResult(provider, request, name) {
  if (typeof provider !== 'function') pending(`trusted ${name} producer is not integrated`);
  let result;
  try { result = provider(Object.freeze(clone(request))); } catch { pending(`trusted ${name} producer could not resolve this target`); }
  if (!result || typeof result !== 'object' || Array.isArray(result)) pending(`trusted ${name} producer returned no authoritative result`);
  try { return clone(result); } catch { pending(`trusted ${name} result is not JSON serializable`); }
}
function trustedResult(rt, row, actorId, target) {
  const providers = PROVIDER_AUTHORITY.get(rt) || {};
  const request = { sourceId: row.id, actorId, targetType: target.type, targetId: target.id, phaseId: currentPhaseId(rt.state), roomId: roomId(rt) };
  if (row.operation === 'reveal_true_evidence') {
    const evidence = safeProviderResult(providers.evidence, request, 'evidence');
    if (evidence.evidenceId !== target.id || !['lie','fake-noise','false-director-message'].includes(evidence.kind) || evidence.truth !== true || typeof evidence.text !== 'string' || !evidence.text) pending('matching authoritative false evidence is unavailable');
    if (typeof evidence.spokenTruth !== 'string' || !evidence.spokenTruth) pending('an authoritative true statement paired with that evidence is unavailable');
    return { kind: evidence.kind, evidenceId: evidence.evidenceId, spokenTruth: evidence.spokenTruth, text: evidence.text };
  }
  if (row.operation === 'reveal_monster_history_and_dead_clue') {
    const history = safeProviderResult(providers.monsterHistory, request, 'monster-history/clue');
    if (history.roomId !== request.roomId || history.actorAtTable !== true || typeof history.tableId !== 'string' || !history.tableId || !Array.isArray(history.visitedRooms) || history.visitedRooms.some(x => typeof x !== 'string' || !x) || !history.deadClue || typeof history.deadClue.id !== 'string' || !history.deadClue.id || typeof history.deadClue.text !== 'string' || !history.deadClue.text) pending('authoritative table placement, visit history, and dead clue are unavailable');
    return { visitedRooms: history.visitedRooms.slice(), deadClue: { id: history.deadClue.id, text: history.deadClue.text } };
  }
  if (row.operation.startsWith('truth_test_')) {
    const truth = safeProviderResult(providers.truthTest, request, 'real/fake classification');
    if (truth.targetType !== target.type || truth.targetId !== target.id || typeof truth.isFake !== 'boolean') pending('authoritative real/fake classification is unavailable');
    if (row.requiresVisible && truth.visible !== true) fail('Target must be in the actor’s authoritative view');
    return { targetType: target.type, targetId: target.id, isFake: truth.isFake };
  }
  if (row.operation === 'reveal_true_view') {
    const view = safeProviderResult(providers.trueView, request, 'true-view projection');
    if (view.viewId !== target.id || view.isFake !== true || !view.trueView || typeof view.trueView !== 'object' || Array.isArray(view.trueView)) pending('authoritative fake-view classification and true projection are unavailable');
    return { viewId: view.viewId, trueView: view.trueView };
  }
  if (row.operation === 'reveal_true_reflection') {
    const reflection = safeProviderResult(providers.trueReflection, request, 'true-reflection projection');
    if (reflection.anchorId !== target.id || reflection.isMirrorAnchor !== true || !reflection.trueReflection || typeof reflection.trueReflection !== 'object' || Array.isArray(reflection.trueReflection)) pending('authoritative mirror mapping and true reflection are unavailable');
    return { anchorId: reflection.anchorId, trueReflection: reflection.trueReflection };
  }
  return null;
}
function validateTarget(rt, row, actor, target) {
  if (target.type === 'monster' && !rt.state.monsters?.[target.id]) fail('Unknown monster');
  if (target.type === 'anchor') {
    const anchors = Array.isArray(rt.state.anchorIds) ? rt.state.anchorIds : [];
    if (!anchors.includes(target.id) || actor.nodeRole !== target.id) fail('Stand at the selected allowed anchor');
  }
  if (row.id === 'D48') {
    const monster = rt.state.monsters?.[target.id];
    if (!monster || typeof monster.nextNode !== 'string' || !C.roles.includes(monster.nextNode)) fail('Monster has no authoritative source-defined next node');
  }
  if (row.id === 'D195' && actor.nodeRole !== target.id) fail('Use this item at the current mirror anchor');
  if (row.id === 'D54' && !roomId(rt)) pending('authoritative current room identity is unavailable');
}
function onceHauntKey(rt, row, actorId) {
  if (row.lifetime !== 'haunt') return null;
  const haunt = currentHauntKey(rt.state);
  if (!haunt) pending('authoritative current haunt identity is unavailable');
  return `${row.id}:${haunt}:${actorId}`;
}
function signature(rt, actorId, itemId) {
  const actor = rt.state.players?.[actorId], item = rt.state.items?.[itemId];
  return JSON.stringify({
    lifecycle: rt.state.lifecycle,
    id: rt.state.id,
    generation: rt.state.generation ?? null,
    phaseId: currentPhaseId(rt.state),
    hauntId: currentHauntKey(rt.state),
    scenarioId: rt.state.scenarioId || null,
    objective: rt.state.objective || null,
    monsters: rt.state.monsters || null, anchorIds: rt.state.anchorIds || null,
    roomId: roomId(rt),
    actor: actor && { id: actor.id, connected: actor.connected, health: actor.health, sanity: actor.sanity, nodeRole: actor.nodeRole, inventory: actor.inventory },
    item: item && { id: item.id, typeId: item.typeId, owner: item.owner, uses: item.uses, spent: item.spent, readyAt: item.readyAt },
    truthRevealItems: rt.state.truthRevealItems || null
  });
}

function prepare(rt, { actorId, itemId, target } = {}) {
  requireRunning(rt);
  const item = rt.state.items?.[itemId], sourceId = item?.typeId, row = BY_ID.get(sourceId);
  if (!row) fail('No truth/reveal item is registered for this source ID');
  const actor = actorFor(rt, actorId);
  if (!item || item.id !== itemId || item.owner !== actorId || !Array.isArray(actor.inventory) || !actor.inventory.includes(itemId)) fail('Item must be owned and in the actor’s inventory');
  if (!Number.isSafeInteger(item.uses) || item.uses <= 0 || item.spent === true) fail('Item exhausted');
  if (item.readyAt !== undefined && (!Number.isFinite(item.readyAt) || rt.now() < item.readyAt)) fail('Item cooling down');
  if (actor.sanity < row.sanityCost) fail('Insufficient Sanity');
  const selected = parseTarget(row, target);
  validateTarget(rt, row, actor, selected);
  const hauntUseKey = onceHauntKey(rt, row, actorId), prior = readState(rt);
  if (hauntUseKey && prior.oncePerHaunt[hauntUseKey]) fail('This source item was already used this haunt');
  const captured = { state:rt.state, actor, item, signature:signature(rt,actorId,itemId), resetVersion:RESET_VERSION.get(rt)||0 };
  let value = null;
  if (row.operation === 'reveal_next_node') {
    value = { monsterId: selected.id, nodeRole: rt.state.monsters[selected.id].nextNode };
  } else if (row.operation === 'reveal_objective_hint_and_sanity') {
    value = Professions.objectiveHint(rt);
    if (typeof value !== 'string' || !value || value.includes('not exposed by this DEV slice')) pending('an authoritative true objective hint is unavailable for this scenario');
    value = { hint: value };
  } else {
    value = trustedResult(rt, row, actorId, selected);
  }
  if (rt.state !== captured.state || rt.state.players?.[actorId] !== actor || rt.state.items?.[itemId] !== item || (RESET_VERSION.get(rt)||0) !== captured.resetVersion || signature(rt,actorId,itemId) !== captured.signature) fail('Stale truth/reveal plan after authority callback');
  requireRunning(rt); actorFor(rt,actorId); validateTarget(rt,row,actor,selected);
  if (rt.now() < (item.readyAt || 0)) fail('Item cooling down');
  const plan = Object.freeze({ sourceId, actorId, itemId, target, targetId: selected.id, targetType: selected.type });
  PLAN_AUTHORITY.set(plan, {
    runtime: rt, sourceId, actorId, itemId, target, targetId: selected.id, targetType: selected.type,
    phaseId: currentPhaseId(rt.state), generation: rt.state.generation ?? null,
    signature: captured.signature, state:captured.state, actor, item, resetVersion:captured.resetVersion, value: clone(value), hauntUseKey,
    authoritySignature: row.provider ? JSON.stringify(value) : null, consumed: false
  });
  return plan;
}

function apply(rt, plan) {
  requireRunning(rt);
  const auth = plan && typeof plan === 'object' ? PLAN_AUTHORITY.get(plan) : null;
  if (!auth || auth.runtime !== rt || auth.consumed || plan.sourceId !== auth.sourceId || plan.actorId !== auth.actorId || plan.itemId !== auth.itemId || plan.target !== auth.target || plan.targetId !== auth.targetId || plan.targetType !== auth.targetType) fail('Invalid, forged, stale, or reused truth/reveal plan');
  auth.consumed = true;
  PLAN_AUTHORITY.delete(plan);
  const row = BY_ID.get(auth.sourceId), actor = rt.state.players?.[auth.actorId], item = rt.state.items?.[auth.itemId];
  if (rt.state !== auth.state || rt.state.players?.[auth.actorId] !== auth.actor || rt.state.items?.[auth.itemId] !== auth.item || (RESET_VERSION.get(rt)||0) !== auth.resetVersion || rt.state.lifecycle !== 'RUNNING' || currentPhaseId(rt.state) !== auth.phaseId || (rt.state.generation ?? null) !== auth.generation || signature(rt, auth.actorId, auth.itemId) !== auth.signature) fail('Stale truth/reveal plan');
  if (!actor || actor.connected !== true || actor.health <= 0 || actor.sanity < row.sanityCost || !item || item.owner !== auth.actorId || item.typeId !== row.id || item.spent === true || item.uses <= 0 || !Array.isArray(actor.inventory) || !actor.inventory.includes(item.id) || rt.now() < (item.readyAt || 0)) fail('Truth/reveal actor or item is no longer eligible');
  if (auth.hauntUseKey && readState(rt).oncePerHaunt[auth.hauntUseKey]) fail('This source item was already used this haunt');
  if (row.operation === 'reveal_next_node' && rt.state.monsters?.[auth.targetId]?.nextNode !== auth.value.nodeRole) fail('Monster next node changed after preparation');
  if (row.provider) {
    const selected = { type: auth.targetType, id: auth.targetId };
    const fresh = trustedResult(rt, row, auth.actorId, selected);
    if (JSON.stringify(fresh) !== auth.authoritySignature) fail('Authoritative source evidence changed after preparation');
  }
  if (row.operation === 'reveal_objective_hint_and_sanity') {
    const freshHint = Professions.objectiveHint(rt);
    if (freshHint !== auth.value.hint) fail('Objective hint changed after preparation');
  }

  const healing = row.operation === 'reveal_objective_hint_and_sanity' ? Professions.healingBonuses(actor, actor, row, 0, row.sanityDelta) : null;
  if (rt.state !== auth.state || rt.state.players?.[auth.actorId] !== actor || rt.state.items?.[auth.itemId] !== item || (RESET_VERSION.get(rt)||0) !== auth.resetVersion || rt.state.lifecycle !== 'RUNNING' || signature(rt,auth.actorId,auth.itemId) !== auth.signature) fail('Stale truth/reveal plan after authority callback');
  requireRunning(rt); actorFor(rt,auth.actorId); validateTarget(rt,row,actor,{type:auth.targetType,id:auth.targetId});
  if (!item || item.owner !== auth.actorId || item.typeId !== row.id || item.spent === true || item.uses <= 0 || !actor.inventory?.includes(item.id) || actor.sanity < row.sanityCost || rt.now() < (item.readyAt || 0)) fail('Truth/reveal actor or item is no longer eligible');
  const now = rt.now(), oldSanity = actor.sanity, oldUses = item.uses, oldSpent = item.spent, oldReadyAt = item.readyAt;
  const hadTruthState = Object.hasOwn(rt.state, 'truthRevealItems'), oldTruthState = hadTruthState ? clone(rt.state.truthRevealItems) : null;
  const oldEventCount = Array.isArray(rt.state.events) ? rt.state.events.length : null;
  try {
    const data = ensureState(rt);
    actor.sanity -= row.sanityCost;
    let value = clone(auth.value);
    if (row.operation === 'reveal_objective_hint_and_sanity') {
      const beforeHeal = actor.sanity;
      actor.sanity = Math.min(100, actor.sanity + row.sanityDelta + healing.sanity);
      value = { hint: auth.value.hint, sanityRestored: actor.sanity - beforeHeal };
    }
    item.uses--;
    item.spent = item.uses === 0;
    item.readyAt = now + row.cooldownMs;
    if (auth.hauntUseKey) data.oncePerHaunt[auth.hauntUseKey] = true;
    const result = { sourceId: row.id, kind: row.operation, value, at: now, phaseId: auth.phaseId };
    if (row.durationMs !== undefined) result.expiresAt = now + row.durationMs;
    data.privateResults[auth.actorId] = result;
    rt.event('truth-reveal-item-used', auth.actorId, { itemId: item.id, sourceId: row.id, operation: row.operation, usesRemaining: item.uses });
    return { sourceId: row.id, operation: row.operation };
  } catch (error) {
    actor.sanity = oldSanity;
    item.uses = oldUses;
    item.spent = oldSpent;
    if (oldReadyAt === undefined) delete item.readyAt; else item.readyAt = oldReadyAt;
    if (hadTruthState) rt.state.truthRevealItems = oldTruthState; else delete rt.state.truthRevealItems;
    if (oldEventCount !== null) rt.state.events.length = oldEventCount;
    throw error;
  }
}

function use(rt, actorId, itemId, target) {
  const plan = prepare(rt, { actorId, itemId, target });
  return apply(rt, plan);
}

function activeResult(rt, result, now) {
  if (result.phaseId !== currentPhaseId(rt.state)) return false;
  if (Number.isFinite(result.expiresAt) && now >= result.expiresAt) return false;
  if (result.sourceId === 'D48' && rt.state.monsters?.[result.value.monsterId]?.nextNode !== result.value.nodeRole) return false;
  return true;
}
function snapshot(rt, viewerId) {
  if (!rt?.state?.players) fail('Runtime state is required');
  const viewer = rt.state.players[viewerId];
  if (!viewer || viewer.id !== viewerId) fail('Authenticated viewer is required');
  if (rt.state.lifecycle !== 'RUNNING') return { lastResult: null, uses: { D158: { used: 0, limit: 0, hauntId: null } } };
  if (typeof rt.now !== 'function' || !Number.isFinite(rt.now())) fail('Finite runtime clock is required');
  const data = readState(rt), result = data.privateResults[viewerId];
  const hauntId = currentHauntKey(rt.state), useKey = hauntId ? `D158:${hauntId}:${viewerId}` : null;
  return {
    lastResult: result && activeResult(rt, result, rt.now()) ? clone(result) : null,
    uses: { D158: { used: useKey && data.oncePerHaunt[useKey] ? 1 : 0, limit: useKey ? 1 : 0, hauntId } }
  };
}
function tick(rt) {
  if (!rt?.state || rt.state.lifecycle !== 'RUNNING') return 0;
  requireRunning(rt);
  const data = readState(rt), now = rt.now();
  let removed = 0;
  for (const [actorId, result] of Object.entries(data.privateResults)) {
    if (!activeResult(rt, result, now)) { delete data.privateResults[actorId]; removed++; }
  }
  if (rt.state.truthRevealItems === undefined && removed === 0) return 0;
  return removed;
}
function reset(rt) {
  if (rt?.state) {
    const prior = readState(rt);
    rt.state.truthRevealItems = { version:1, oncePerHaunt:clone(prior.oncePerHaunt), privateResults:{} };
    RESET_VERSION.set(rt,(RESET_VERSION.get(rt)||0)+1);
  }
}

function hasItem(id) { return BY_ID.has(id); }
function itemDefinition(id) { return BY_ID.get(id) || null; }

module.exports = { DATA, OPERATIONS, validateDefinition, validateState, hasItem, itemDefinition, bindAuthority, prepare, apply, use, snapshot, tick, reset };
