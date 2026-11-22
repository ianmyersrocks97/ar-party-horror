'use strict';

const fs = require('node:fs');
const path = require('node:path');
const C = require('./catalog.cjs');
const Professions = require('./professions.cjs');
const { currentPhaseId } = require('./phase-identity.cjs');

const DATA = JSON.parse(fs.readFileSync(path.join(__dirname, 'ward-items.json'), 'utf8').replace(/^\uFEFF/, ''));
const ITEMS = new Map(DATA.items.map(row => [row.id, Object.freeze(row)]));
const OPS = new Set([
  'cleanse_anchor_curse','cleanse_one_curse','cleanse_self_curse','silence_fake_whispers',
  'ward_demon_entry_for_phase','anchor_sanity_circle','room_calm_ghost_ward',
  'anchor_fake_noise_ward','anchor_truth_ward','threshold_monster_ward',
  'anchor_monster_ward','room_untargetable_for_phase','room_sanity_regen','first_dread_or_curse_half'
]);
const DOOR_ANCHORS = new Set(['tribute-door']);
const PLAN_AUTHORITY = new WeakMap();
const clone = value => JSON.parse(JSON.stringify(value));
const fail = message => { throw new Error(message); };

function validateDefinition(row) {
  if (!row || typeof row !== 'object' || !/^D\d+$/.test(row.id || '') || !OPS.has(row.operation)) fail('Invalid ward item definition');
  if (typeof row.name !== 'string' || row.status !== 'DRAFT') fail('Invalid ward item source identity');
  if (!Number.isSafeInteger(row.uses) || row.uses < 1 || !Number.isFinite(row.sanityCost) || row.sanityCost < 0) fail('Invalid ward item cost or uses');
  if (row.cooldownMs !== null && (!Number.isFinite(row.cooldownMs) || row.cooldownMs < 0)) fail('Invalid ward item cooldown');
  if (!Number.isSafeInteger(row.sourceLine) || row.sourceLine < 1 || typeof row.sourceText !== 'string' || !row.sourceText.length) fail('Missing source row provenance');
  if (row.durationMs !== undefined && (!Number.isFinite(row.durationMs) || row.durationMs <= 0)) fail('Invalid source duration');
  if (row.pulseMs !== undefined && (!Number.isFinite(row.pulseMs) || row.pulseMs <= 0 || !Number.isFinite(row.sanityPerPulse) || row.sanityPerPulse <= 0)) fail('Invalid source pulse');
  if (row.operation === 'first_dread_or_curse_half' && (row.lifetime !== 'haunt' || row.multiplier !== 0.5)) fail('Invalid Scapular parameters');
  if (row.lifetime !== undefined && !['phase','haunt'].includes(row.lifetime)) fail('Unknown ward lifetime');
  return true;
}
for (const row of DATA.items) validateDefinition(row);

function state(rt) {
  if (!rt?.state || typeof rt.now !== 'function' || typeof rt.event !== 'function') fail('Ward item runtime hooks are incomplete');
  if (!rt.state.wardItemsI004 || typeof rt.state.wardItemsI004 !== 'object' || Array.isArray(rt.state.wardItemsI004)) {
    rt.state.wardItemsI004 = { effects: [], hauntId: String(rt.state.hauntId || rt.state.scenarioId || rt.state.id || 'haunt'), d05Used: [] };
  }
  const out = rt.state.wardItemsI004;
  if (!Array.isArray(out.effects)) out.effects = [];
  if (!Array.isArray(out.d05Used)) out.d05Used = [];
  if (typeof out.hauntId !== 'string') out.hauntId = String(rt.state.hauntId || rt.state.scenarioId || rt.state.id || 'haunt');
  return out;
}
function requireRunning(rt) {
  if (rt?.state?.lifecycle !== 'RUNNING') fail('Scenario is not running');
  if (typeof rt.now !== 'function' || typeof rt.event !== 'function') fail('Ward item runtime hooks are incomplete');
}
function anchorIds(rt) {
  const ids = Array.isArray(rt.state.anchorIds) ? rt.state.anchorIds : C.roles;
  return new Set(ids.filter(id => C.roles.includes(id)));
}
function roomId(rt) { return rt.state.roomId || rt.room?.roomId || rt.room?.id || rt.state.id; }
function phaseId(rt) { return currentPhaseId(rt.state); }
function isActive(rt, effect) {
  if (rt.state.lifecycle !== 'RUNNING' || effect.roomId !== roomId(rt)) return false;
  if (effect.phaseId && effect.phaseId !== phaseId(rt)) return false;
  return !Number.isFinite(effect.expiresAt) || rt.now() < effect.expiresAt;
}
function currentActor(rt, actorId) {
  const actor = rt.state.players?.[actorId];
  if (!actor || !actor.connected) fail('Connected participant required');
  if (actor.health <= 0) fail('Downed participants cannot act');
  if (!anchorIds(rt).has(actor.nodeRole)) fail('Participant must be at an allowed anchor');
  return actor;
}
function parseTarget(target) {
  if (typeof target !== 'string') fail('Invalid ward item target');
  if (target.startsWith('anchor:')) return { type: 'anchor', id: target.slice(7) };
  if (target.startsWith('player:')) return { type: 'player', id: target.slice(7) };
  if (['self','room'].includes(target)) return { type: target, id: target };
  fail('Invalid ward item target');
}
function hasCurse(rt, subjectType, subjectId) {
  return (rt.state.worldEffects?.statuses || []).some(status => status.subjectType === subjectType && status.subjectId === subjectId && status.type === 'curse' && (!Number.isFinite(status.expiresAt) || rt.now() < status.expiresAt) && (!status.phaseId || status.phaseId === phaseId(rt)));
}
function eligibleTarget(rt, actorId, row, target) {
  const actor = rt.state.players[actorId], parsed = parseTarget(target);
  if (row.target === 'passive') fail('Passive Scapular is not manually used');
  if (row.target === 'room') {
    if (parsed.type !== 'room') fail('This item targets the physical room');
    return { type: 'room', id: roomId(rt) };
  }
  if (row.target === 'self') {
    if (parsed.type !== 'self') fail('This item targets yourself');
    if (row.operation === 'cleanse_self_curse' && !hasCurse(rt, 'player', actorId)) fail('You have no active curse');
    return { type: 'player', id: actorId };
  }
  if (row.target === 'curse:anchor-or-player-at-self') {
    if (parsed.type === 'anchor') {
      if (!anchorIds(rt).has(parsed.id) || parsed.id !== actor.nodeRole) fail('Cleanse the anchor where you are standing');
      if (!hasCurse(rt, 'anchor', parsed.id)) fail('The selected anchor has no active curse');
      return parsed;
    }
    if (parsed.type === 'player') {
      const targetPlayer = rt.state.players?.[parsed.id];
      if (!targetPlayer || !targetPlayer.connected || targetPlayer.nodeRole !== actor.nodeRole) fail('Wrap a connected cursed player standing at your anchor');
      if (!hasCurse(rt, 'player', parsed.id)) fail('The selected player has no active curse');
      return parsed;
    }
    fail('Choose a cursed anchor or player at your anchor');
  }
  if (row.target === 'door:self') {
    if (parsed.type !== 'anchor' || !DOOR_ANCHORS.has(parsed.id) || actor.nodeRole !== parsed.id) fail('Use this ward at the tribute-door anchor');
    return parsed;
  }
  if (row.target === 'threshold:self') {
    // This room layout maps only the door role. Mirror/window placement has no verified role mapping.
    if (parsed.type !== 'anchor' || !DOOR_ANCHORS.has(parsed.id) || actor.nodeRole !== parsed.id) fail('Use the altar at the mapped tribute-door anchor');
    return parsed;
  }
  if (row.target === 'anchor:self') {
    if (parsed.type !== 'anchor' || !anchorIds(rt).has(parsed.id) || parsed.id !== actor.nodeRole) fail('Use this item at your current allowed anchor');
    if (row.operation === 'cleanse_anchor_curse' && !hasCurse(rt, 'anchor', parsed.id)) fail('The selected anchor has no active curse');
    if (row.operation === 'cleanse_self_curse' && !hasCurse(rt, 'player', actorId)) fail('You have no active curse');
    return parsed;
  }
  fail('Unsupported source target');
}
function itemFor(rt, actorId, itemId, row) {
  const item = rt.state.items?.[itemId];
  if (!item || item.owner !== actorId || item.typeId !== row.id) fail('Item not owned');
  if (item.spent || item.uses <= 0) fail('Item exhausted');
  if (rt.now() < (item.readyAt || 0)) fail('Item cooling down');
  return item;
}
function relevantStatuses(rt, actorId, target) {
  if (!Array.isArray(rt.state.worldEffects?.statuses)) return [];
  return rt.state.worldEffects.statuses.filter(s => s.type === 'curse' && ((s.subjectType === 'anchor' && s.subjectId === target.id) || (s.subjectType === 'player' && s.subjectId === target.id) || (s.subjectType === 'player' && s.subjectId === actorId)));
}
function clearOneCurse(rt, subjectType, subjectId) {
  const statuses = rt.state.worldEffects?.statuses;
  if (!Array.isArray(statuses)) fail('No active curse was selected');
  const index = statuses.findIndex(s => s.subjectType === subjectType && s.subjectId === subjectId && s.type === 'curse' && (!Number.isFinite(s.expiresAt) || rt.now() < s.expiresAt) && (!s.phaseId || s.phaseId === phaseId(rt)));
  if (index < 0) fail('No active curse was selected');
  statuses.splice(index, 1);
}
function planFingerprint(rt, actorId, itemId, row, target) {
  const actor = rt.state.players?.[actorId], item = rt.state.items?.[itemId];
  return JSON.stringify({
    lifecycle: rt.state.lifecycle, generation: rt.state.generation, phaseId: phaseId(rt), hauntId: state(rt).hauntId, roomId: roomId(rt), anchorIds: [...anchorIds(rt)],
    actor: actor && { id: actor.id, connected: actor.connected, health: actor.health, sanity: actor.sanity, nodeRole: actor.nodeRole },
    item: item && { id: item.id, typeId: item.typeId, owner: item.owner, uses: item.uses, spent: item.spent, readyAt: item.readyAt },
    target, statuses: relevantStatuses(rt, actorId, target)
  });
}
function setup(rt) {
  if (!rt?.state) fail('Ward item setup requires state');
  return state(rt);
}
function prepare(rt, { actorId, itemId, target }) {
  requireRunning(rt);
  const actor = currentActor(rt, actorId), row = ITEMS.get(rt.state.items?.[itemId]?.typeId);
  if (!row || row.operation === 'first_dread_or_curse_half') fail('Not an active-use ward item');
  const item = itemFor(rt, actorId, itemId, row);
  if (actor.sanity < row.sanityCost) fail('Insufficient Sanity');
  const selected = eligibleTarget(rt, actorId, row, target);
  const plan = Object.freeze({ sourceId: row.id, actorId, itemId, target, targetId: selected.id, phaseId: phaseId(rt), generation: rt.state.generation, preparedAt: rt.now() });
  PLAN_AUTHORITY.set(plan, { runtime: rt, row, target: selected, fingerprint: planFingerprint(rt, actorId, itemId, row, selected), consumed: false });
  return plan;
}
function addEffect(rt, row, actorId, target) {
  const out = state(rt), now = rt.now(), effect = { sourceId: row.id, actorId, roomId: roomId(rt), operation: row.operation };
  if (target.type === 'anchor') effect.anchorId = target.id;
  if (row.lifetime === 'phase' || row.operation === 'ward_demon_entry_for_phase') effect.phaseId = phaseId(rt);
  if (row.durationMs) effect.expiresAt = now + row.durationMs;
  if (row.pulseMs) effect.nextPulseAt = now + row.pulseMs;
  out.effects.push(effect);
  return effect;
}
function commit(rt, plan) {
  requireRunning(rt);
  const authority = plan && typeof plan === 'object' ? PLAN_AUTHORITY.get(plan) : null;
  const row = authority?.row;
  if (!row || authority.runtime !== rt || authority.consumed || plan.sourceId !== row.id || plan.generation !== rt.state.generation || plan.phaseId !== phaseId(rt) || !Number.isFinite(plan.preparedAt) || plan.preparedAt > rt.now()) fail('Invalid, forged, stale, or reused ward item plan');
  const actor = rt.state.players?.[plan.actorId], item = rt.state.items?.[plan.itemId];
  if (!actor || !item || item.owner !== plan.actorId || item.typeId !== row.id || item.spent || item.uses <= 0) fail('Ward item ownership or stock changed');
  const currentTarget = eligibleTarget(rt, plan.actorId, row, plan.target);
  if (currentTarget.type !== authority.target.type || currentTarget.id !== authority.target.id || actor.sanity !== JSON.parse(authority.fingerprint).actor.sanity || actor.sanity < row.sanityCost || planFingerprint(rt, plan.actorId, plan.itemId, row, authority.target) !== authority.fingerprint) fail('Ward item state changed after preparation');
  // Mark the opaque plan consumed before effects mutate any state. No effect path below can fail validation.
  authority.consumed = true;
  const target = authority.target;
  switch (row.operation) {
    case 'cleanse_anchor_curse':
    case 'cleanse_one_curse':
    case 'cleanse_self_curse':
      clearOneCurse(rt, target.type === 'anchor' ? 'anchor' : 'player', target.type === 'self' ? plan.actorId : target.id);
      break;
    case 'silence_fake_whispers': case 'ward_demon_entry_for_phase': case 'anchor_sanity_circle': case 'room_calm_ghost_ward':
    case 'anchor_fake_noise_ward': case 'anchor_truth_ward': case 'threshold_monster_ward': case 'anchor_monster_ward':
    case 'room_untargetable_for_phase': case 'room_sanity_regen':
      addEffect(rt, row, plan.actorId, target);
      break;
    default: fail(`Unknown ward item operation: ${row.operation}`);
  }
  actor.sanity -= row.sanityCost;
  item.uses--;
  item.spent = item.uses === 0;
  item.readyAt = rt.now() + (row.cooldownMs || 0);
  rt.event('ward-item-used', plan.actorId, { itemId: plan.itemId, sourceId: row.id, target: plan.target, uses: item.uses });
  return { sourceId: row.id, operation: row.operation, target: plan.target };
}
function use(rt, actorId, itemId, target) { return commit(rt, prepare(rt, { actorId, itemId, target })); }
function tick(rt) {
  if (!rt?.state || rt.state.lifecycle !== 'RUNNING') return 0;
  const out = state(rt), now = rt.now();
  const kept = [];
  let removed = 0, pulses = 0;
  for (const effect of out.effects) {
    if (!isActive(rt, effect)) { removed++; continue; }
    const row = ITEMS.get(effect.sourceId);
    if (!row?.pulseMs || !Number.isFinite(effect.nextPulseAt)) { kept.push(effect); continue; }
    while (effect.nextPulseAt <= now && (!Number.isFinite(effect.expiresAt) || effect.nextPulseAt <= effect.expiresAt) && isActive(rt, effect)) {
      const recipients = Object.values(rt.state.players || {}).filter(player => player.connected && (player.roomId || roomId(rt)) === effect.roomId && (effect.operation !== 'anchor_sanity_circle' || player.nodeRole === effect.anchorId));
      for (const recipient of recipients) {
        const giver = rt.state.players?.[effect.actorId];
        const bonus = giver ? Professions.healingBonuses(giver, recipient, row, 0, row.sanityPerPulse).sanity : 0;
        recipient.sanity = Math.min(100, recipient.sanity + row.sanityPerPulse + bonus);
        rt.event('ward-room-sanity-recovered', recipient.id, { sourceId: row.id, amount: row.sanityPerPulse + bonus, anchorId: effect.anchorId || null });
      }
      effect.nextPulseAt += row.pulseMs;
      pulses++;
    }
    if (isActive(rt, effect)) kept.push(effect); else removed++;
  }
  out.effects = kept;
  return removed + pulses;
}
function hasEffect(rt, operation, anchorId) {
  return (rt.state.wardItemsI004?.effects || []).some(effect => effect.operation === operation && (anchorId === undefined || effect.anchorId === anchorId) && isActive(rt, effect));
}
function blocksFakeNoise(rt, { anchorId, kind = 'fake-noise' } = {}) {
  if (!anchorIds(rt).has(anchorId)) fail('Unknown anchor');
  const d18 = kind === 'fake-whisper' && hasEffect(rt, 'silence_fake_whispers');
  return Boolean(d18 || hasEffect(rt, 'anchor_fake_noise_ward', anchorId) || hasEffect(rt, 'anchor_truth_ward', anchorId));
}
function blocksFakeView(rt, anchorId) {
  if (!anchorIds(rt).has(anchorId)) fail('Unknown anchor');
  return hasEffect(rt, 'anchor_truth_ward', anchorId);
}
function anchorChecked(rt, anchorId) {
  if (!anchorIds(rt).has(anchorId)) fail('Unknown anchor');
  return hasEffect(rt, 'anchor_truth_ward', anchorId);
}
function canCross(rt, monsterId, anchorId, context = {}) {
  requireRunning(rt);
  const monster = rt.state.monsters?.[monsterId];
  if (!monster || !anchorIds(rt).has(anchorId)) fail('Unknown monster or anchor');
  const effects = rt.state.wardItemsI004?.effects || [];
  for (const effect of effects) {
    if (!isActive(rt, effect) || effect.anchorId !== anchorId) continue;
    if (effect.operation === 'ward_demon_entry_for_phase' && monster.species === 'demon') return false;
    if (['threshold_monster_ward','anchor_monster_ward'].includes(effect.operation)) return false;
  }
  // D78 protects an actual room boundary. The seven anchors are all inside one room,
  // so an internal anchor-to-anchor crossing is not an entry and remains allowed.
  if (monster.species === 'ghost' && context.toRoomId && context.toRoomId !== context.fromRoomId && (rt.state.wardItemsI004?.effects || []).some(effect => effect.operation === 'room_calm_ghost_ward' && effect.roomId === context.toRoomId && isActive(rt, effect))) return false;
  return true;
}
function canTarget(rt, actorId) {
  requireRunning(rt);
  const actor = rt.state.players?.[actorId];
  if (!actor) fail('Unknown participant');
  return !(rt.state.wardItemsI004?.effects || []).some(effect => effect.operation === 'room_untargetable_for_phase' && effect.roomId === (actor.roomId || roomId(rt)) && isActive(rt, effect));
}
function lightAt(rt, anchorId) {
  if (!anchorIds(rt).has(anchorId)) fail('Unknown anchor');
  return hasEffect(rt, 'anchor_sanity_circle', anchorId);
}
function startHaunt(rt, hauntId) {
  if (!rt?.state || typeof hauntId !== 'string' || !hauntId) fail('Invalid haunt identity');
  const out = state(rt);
  if (out.hauntId === hauntId) return false;
  out.hauntId = hauntId;
  out.d05Used = [];
  for (const item of Object.values(rt.state.items || {})) if (item.typeId === 'D05' && item.spent) { item.uses = 1; item.spent = false; item.worldEffectState = {}; }
  return true;
}
function modifySanityDamage(rt, actorId, amount, cause, hauntId) {
  requireRunning(rt);
  if (!Number.isFinite(amount) || amount < 0) fail('Invalid incoming Sanity damage');
  const actor = rt.state.players?.[actorId];
  if (!actor) fail('Unknown participant');
  if (!['dread','curse'].includes(cause) || amount <= 0) return { amount, applied: [] };
  const out = state(rt), currentHaunt = String(hauntId || out.hauntId);
  if (out.hauntId !== currentHaunt) startHaunt(rt, currentHaunt);
  const item = Object.values(rt.state.items || {}).find(candidate => candidate.typeId === 'D05' && candidate.owner === actorId && !candidate.spent && candidate.uses > 0);
  if (!item) return { amount, applied: [] };
  if (out.d05Used.includes(`${currentHaunt}:${actorId}`)) return { amount, applied: [] };
  item.uses--;
  item.spent = item.uses === 0;
  out.d05Used.push(`${currentHaunt}:${actorId}`);
  rt.event('ward-passive-consumed', actorId, { itemId: item.id, sourceId: 'D05', cause, hauntId: currentHaunt });
  return { amount: amount * 0.5, applied: ['D05'] };
}
function reset(rt) {
  if (!rt?.state) return;
  rt.state.wardItemsI004 = { effects: [], hauntId: String(rt.state.hauntId || rt.state.scenarioId || rt.state.id || 'haunt'), d05Used: [] };
  for (const item of Object.values(rt.state.items || {})) if (item.typeId === 'D05' && item.worldEffectState?.hauntId) delete item.worldEffectState;
}

module.exports = { DATA, ITEMS, OPS, validateDefinition, setup, prepare, commit, use, tick, blocksFakeNoise, blocksFakeView, anchorChecked, canCross, canTarget, lightAt, startHaunt, modifySanityDamage, reset };
