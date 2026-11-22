'use strict';

const fs = require('node:fs');
const path = require('node:path');
const ProfessionRuntime = require('./professions.cjs');
const rawData = fs.readFileSync(path.join(__dirname, 'item-effects-data.json'), 'utf8').replace(/^\uFEFF/, '');
const DATA = JSON.parse(rawData);
const clone = value => JSON.parse(JSON.stringify(value));
const freezeDeep = value => { if (value && typeof value === 'object' && !Object.isFrozen(value)) { Object.values(value).forEach(freezeDeep); Object.freeze(value); } return value; };
freezeDeep(DATA);
const authoritativeEffects = new Map(DATA.items.filter(x => !x.dependency).map(x => [x.id, x]));
const EFFECTS = new Map(authoritativeEffects);
const byId = id => authoritativeEffects.get(id);
const plans = new WeakMap();
const commitVersions = new WeakMap();
const supportedOperations = new Set(['sanity_delta_group', 'sanity_set_average', 'sanity_delta_target', 'health_delta_self', 'stat_delta_self', 'stat_delta_target', 'spotter_save', 'sanity_damage_multiplier', 'sanity_shield_and_heal', 'floor_nap']);

function fail(message) { throw new Error(message); }
function resolveDefinition(definition) {
  if (!definition || typeof definition !== 'object') fail('Item effect definition required');
  const row = byId(definition.id || definition.sourceId);
  if (!row) fail('No playable item effect is registered for this source ID');
  if (definition.effectKey && definition.effectKey !== row.operation) fail('Item effect key does not match its source definition');
  return row;
}
function participantsAt(rt, actor) {
  return Object.values(rt.state.players).filter(p => p.connected && p.nodeRole === actor.nodeRole);
}
function roomParticipants(rt) {
  return Object.values(rt.state.players).filter(p => p.connected);
}
function partyParticipants(rt) {
  return Object.values(rt.state.players);
}
function validateCore(rt, actorId, itemId, target, row) {
  if (!rt?.state || typeof rt.now !== 'function' || typeof rt.event !== 'function') fail('Runtime effect hooks are incomplete');
  if (rt.state.lifecycle !== 'RUNNING') fail('Scenario is not running');
  if (!supportedOperations.has(row.operation)) fail('Unsupported item effect operation');
  const actor = rt.state.players?.[actorId], item = rt.state.items?.[itemId];
  if (!actor || !actor.connected) fail('Connected participant required');
  if (actor.health <= 0) fail('Downed participants cannot act');
  if (!item || item.owner !== actorId) fail('Item not owned');
  if (item.typeId !== row.id) fail('Item type does not match effect');
  if (item.uses <= 0 || item.spent) fail('Item exhausted');
  if (rt.now() < (item.readyAt || 0)) fail('Item cooling down');
  if (actor.sanity < row.sanityCost) fail('Insufficient Sanity');
  if (target !== row.target && !(['teammate','self_or_teammate'].includes(row.target) && typeof target === 'string' && target.startsWith('player:')) && !(row.target === 'self_or_teammate' && target === 'self')) fail('Invalid item target');
  return {actor, item};
}
function stateFingerprint(rt, actorId) {
  const players = clone(rt.state.players);
  delete players[actorId].sanity; // The core hook charges this once between prepare and apply.
  return JSON.stringify({ players, items: rt.state.items });
}
function prepareItemEffect(rt, { actorId, itemId, target, definition }) {
  const row = resolveDefinition(definition);
  const { actor, item } = validateCore(rt, actorId, itemId, target, row);
  let recipients = [actor];
  if (row.operation === 'sanity_delta_group') {
    recipients = row.id === 'D100' ? roomParticipants(rt) : participantsAt(rt, actor);
  } else if (row.operation === 'sanity_set_average') {
    recipients = partyParticipants(rt);
    if (!recipients.length) fail('No connected party participants');
  } else if (target.startsWith('player:')) {
    const id = target.slice('player:'.length), recipient = rt.state.players[id];
    if (!recipient || id === actorId || !recipient.connected || recipient.health <= 0 || recipient.nodeRole !== actor.nodeRole) fail('Target must be a different connected living teammate at your node');
    recipients = [recipient];
  }
  if (row.id === 'D199' && recipients[0].effects?.spotterPhase === rt.state.id) fail('Target already has Spotter protection');
  if (row.id === 'D231' && actor.effects?.hoodieUntil > rt.now()) fail('Black Hoodie is already active');
  if (['sanity_delta_group', 'sanity_delta_target', 'health_delta_self', 'stat_delta_self', 'stat_delta_target', 'sanity_shield_and_heal', 'floor_nap'].includes(row.operation)) {
    for (const recipient of recipients) ProfessionRuntime.healingBonuses(actor, recipient, row, row.healthDelta || 0, row.sanityDelta || 0);
  }
  const average = row.operation === 'sanity_set_average' ? (recipients.reduce((n, p) => n + p.sanity, 0) - row.sanityCost) / recipients.length : null;
  const plan = freezeDeep({
    sourceId: row.id,
    source: clone(row.source),
    operation: row.operation,
    actorId,
    itemId,
    target,
    recipients: recipients.map(p => p.id),
    data: clone(row),
    average,
    generation: rt.state.generation,
    phaseId: rt.state.id
  });
  const authority = { rt, fingerprint: stateFingerprint(rt, actorId), now: rt.now(), sanity: actor.sanity, cost: row.sanityCost, row, version: commitVersions.get(rt) || 0 };
  plans.set(plan, authority);
  // The runtime commits synchronously; a plan must never survive an async turn.
  queueMicrotask(() => plans.delete(plan));
  return plan;
}
function applyItemEffect(rt, plan) {
  const authority = plan && plans.get(plan);
  if (!authority || authority.rt !== rt) fail('Invalid item effect plan');
  plans.delete(plan);
  if (rt.state.lifecycle !== 'RUNNING' || rt.state.generation !== plan.generation || rt.state.id !== plan.phaseId || rt.now() < authority.now || rt.now() - authority.now > 1000 || (commitVersions.get(rt) || 0) !== authority.version) fail('Stale item effect plan');
  const row = authority.row, actor = rt.state.players[plan.actorId];
  if (!actor || !rt.state.items[plan.itemId] || stateFingerprint(rt, plan.actorId) !== authority.fingerprint || ![authority.sanity, authority.sanity - authority.cost].includes(actor.sanity)) fail('Stale item effect plan');
  commitVersions.set(rt, authority.version + 1);
  const recipients = plan.recipients.map(id => rt.state.players[id]);
  const heal = (recipient, health, sanity) => {
    const bonus = ProfessionRuntime.healingBonuses(actor, recipient, row, health, sanity);
    if (health > 0) recipient.health = Math.min(100, recipient.health + health + bonus.health);
    if (sanity > 0 || bonus.sanity > 0) recipient.sanity = Math.min(100, recipient.sanity + sanity + bonus.sanity);
    if (health < 0) actor.health = Math.max(0, actor.health + health);
  };
  switch (row.operation) {
    case 'sanity_delta_group': for (const p of recipients) heal(p, 0, row.sanityDelta); break;
    case 'sanity_set_average': for (const p of recipients) p.sanity = plan.average; break;
    case 'sanity_delta_target': heal(recipients[0], 0, row.sanityDelta); break;
    case 'health_delta_self': heal(actor, row.healthDelta, 0); break;
    case 'stat_delta_self': heal(actor, row.healthDelta || 0, row.sanityDelta || 0); break;
    case 'stat_delta_target': for (const p of recipients) heal(p, row.healthDelta || 0, row.sanityDelta || 0); break;
    case 'spotter_save': recipients[0].effects ??= {}; recipients[0].effects.spotterPhase = rt.state.id; break;
    case 'sanity_damage_multiplier':
      actor.effects ??= {};
      actor.effects[row.id === 'D231' ? 'hoodieUntil' : 'lanternUntil'] = rt.now() + row.durationMs;
      if (row.id === 'D231') actor.effects.hoodieMultiplier = row.multiplier;
      break;
    case 'sanity_shield_and_heal':
      heal(actor, 0, row.sanityDelta);
      actor.effects ??= {};
      actor.effects.sanityShieldUntil = rt.now() + row.durationMs;
      break;
    case 'floor_nap':
      actor.effects ??= {};
      actor.effects.floorNap = { startedAt: rt.now(), completeAt: rt.now() + row.durationMs, damageBonus: row.incomingHealthDamageBonus, sanityDelta: row.sanityDelta, completed: false };
      break;
    default: fail(`Unsupported item effect operation: ${row.operation}`);
  }
  rt.event('item-effect-applied', plan.actorId, { itemId: plan.itemId, sourceId: row.id, recipients: plan.recipients });
  return { sourceId: row.id, recipients: plan.recipients.slice() };
}
function modifyIncomingSanityDamage(rt, actorId, amount) {
  if (!Number.isFinite(amount) || amount < 0) fail('Invalid incoming Sanity damage');
  const actor = rt.state.players?.[actorId];
  if (!actor) fail('Unknown participant');
  let reduced = amount, shieldConsumed = false;
  if (reduced > 0 && actor.effects?.sanityShieldUntil > rt.now()) {
    delete actor.effects.sanityShieldUntil;
    reduced = 0;
    shieldConsumed = true;
  } else if (reduced > 0 && actor.effects?.hoodieUntil > rt.now()) {
    reduced = Math.floor(reduced * (actor.effects.hoodieMultiplier ?? 0.5));
  }
  return { amount: reduced, shieldConsumed };
}
function modifyIncomingHealthDamage(rt, actorId, amount) {
  if (!Number.isFinite(amount) || amount < 0) fail('Invalid incoming Health damage');
  const actor = rt.state.players?.[actorId];
  if (!actor) fail('Unknown participant');
  const nap = actor.effects?.floorNap;
  return amount + (amount > 0 && nap && !nap.completed && rt.now() < nap.completeAt ? nap.damageBonus : 0);
}
function isItemMovementBlocked(rt, actorId) {
  const nap = rt.state.players?.[actorId]?.effects?.floorNap;
  return Boolean(nap && !nap.completed && rt.now() < nap.completeAt);
}
function tickItemEffects(rt) {
  const completed = [];
  for (const p of Object.values(rt.state.players || {})) {
    const nap = p.effects?.floorNap;
    if (!nap || nap.completed || rt.now() < nap.completeAt) continue;
    if (rt.state.lifecycle !== 'RUNNING' || p.health <= 0) { delete p.effects.floorNap; continue; }
    const bonus = ProfessionRuntime.healingBonuses(p, p, byId('D239'), 0, nap.sanityDelta);
    p.sanity = Math.min(100, p.sanity + nap.sanityDelta + bonus.sanity);
    nap.completed = true;
    delete p.effects.floorNap;
    completed.push(p.id);
    rt.event('item-effect-complete', p.id, { sourceId: 'D239', sanity: nap.sanityDelta });
  }
  return completed;
}
function clearItemEffects(rt) {
  for (const p of Object.values(rt.state.players || {})) {
    if (!p.effects) continue;
    delete p.effects.floorNap;
    delete p.effects.spotterPhase;
    delete p.effects.hoodieUntil;
    delete p.effects.sanityShieldUntil;
    delete p.effects.lanternUntil;
    delete p.effects.hoodieMultiplier;
  }
}
module.exports = { DATA, EFFECTS, prepareItemEffect, applyItemEffect, modifyIncomingSanityDamage, modifyIncomingHealthDamage, isItemMovementBlocked, tickItemEffects, clearItemEffects };
