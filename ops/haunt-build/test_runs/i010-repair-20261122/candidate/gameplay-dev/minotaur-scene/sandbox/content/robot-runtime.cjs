'use strict';
// Server-owned lab adapter. Client input selects a target; it cannot supply success evidence.
const R = require('./robot-haunts.cjs');
const { scenarios, itemTypes } = require('./robot-catalog.cjs');
const bound = new WeakMap();
const monsterId = 'dev-haunt';
const owns = id => scenarios.some(s => s.id === id);
const fail = message => { throw Error(message); };
function binding(rt) {
  const b = bound.get(rt);
  return b && b.state === rt.state && b.phase === rt.state.extensions?.robotHaunts ? b : null;
}
function validateStart(rt, id) {
  if (!owns(id)) return null;
  const fixture = R.definitions.devFixtures.find(f => f.roomId === rt.state.roomId);
  if (!fixture) fail('Robot finale requires a named DEV room');
  const participants = Object.values(rt.state.players).filter(p => p.health > 0);
  const minimum = scenarios.find(s => s.id === id).minPlayers;
  if (participants.filter(p => p.connected).length < minimum) fail(`This objective needs ${minimum} connected participants before start`);
  return { fixtureId: fixture.fixtureId, soloDeclared: participants.length === 1, ...(id === 'finale:H10-03' ? { impossibleSoloDeclared: true } : {}) };
}
function start(rt, options) {
  if (!owns(rt.state.scenarioId)) return false;
  R.start(rt, rt.state.scenarioId, options);
  const phase = rt.state.extensions.robotHaunts;
  const fixture = R.definitions.devFixtures.find(f => f.fixtureId === phase.fixtureId);
  const b = { state: rt.state, phase, fixture, beforeEvents: new WeakSet(rt.state.events), transactions: new Map(), producer: null };
  bound.set(rt, b);
  rt.state.robotRuntime = { schema: 'robot-runtime/1', authority: 'ACTIVE', simulated: true, monsterId,
    coreTarget: rt.state.scenarioId === 'finale:H10-03' ? fixture.devCoreTargetId : null, transactions: {} };
  Object.assign(rt.state.monsters[monsterId], { kind: 'boss', species: 'mech', nodeRole: 'mouth', previousNode: 'spine', nextNode: 'spine', targetId: null });
  if (rt.state.scenarioId === 'finale:H10-03') b.producer = R.createD261Producer(rt, (actorId, context) => {
    const actor = rt.state.players[actorId], monster = rt.state.monsters[monsterId];
    // This is the explicit lab view: the actor and rendered core occupy the named core node.
    // Real camera/AR observations are a separate producer and are not inferred here.
    const visible = binding(rt) === b && rt.state.lifecycle === 'RUNNING' && actor?.connected && actor.health > 0 &&
      actor.nodeRole === rt.state.objective.roles['core-word'] && monster?.nodeRole === actor.nodeRole && monster.species === 'mech';
    return { actorId, targetId: fixture.devCoreTargetId, kind: 'glowing-mech-core', visible: visible === true, at: context.at };
  });
  return true;
}
function afterCreatureDamage(rt) {
  const b = binding(rt), s = b?.phase;
  if (!b || rt.state.lifecycle !== 'RUNNING' || !['AWAIT_STUN','CORE_PENDING','CORE_PENDING_BLOCKED','CORE_HOLD'].includes(s.status)) return;
  const until = rt.state.effects.suppressionUntil;
  // Runtime records the threshold at suppressionUntil - 2000, using the actual locked stun duration.
  // A new fall invalidates all prior core authorization, even if the new fall has only one contributor.
  if (!until || until === b.lastSuppressionUntil) return;
  b.lastSuppressionUntil = until;
  if (s.id === 'finale:H10-03' && s.status !== 'AWAIT_STUN') {
    s.status = 'AWAIT_STUN'; s.coreHold = null; s.coreHoldMs = 0;
    s.fellAt = null; s.fallSuppressionUntil = null; s.stunActors = [];
    rt.state.objective.robotHaunt.status = s.status;
  }
  if (s.status !== 'AWAIT_STUN') return;
  const thresholdAt = until - 2000;
  const hits = rt.state.events.filter(e => !b.beforeEvents.has(e) && ['brick-hit','item-creature-hit'].includes(e.type) && e.target === 'boss' &&
    s.participants.includes(e.actor) && rt.state.players[e.actor]?.health > 0 && Number.isFinite(e.damage) && e.damage > 0 && thresholdAt - e.at <= 5000 && e.at <= thresholdAt);
  if (hits.reduce((n,e) => n + e.damage, 0) < 50 || s.id === 'finale:H10-03' && new Set(hits.map(e => e.actor)).size < 2) return;
  R.reportStun(rt, hits.map(e => `${e.type}:${e.actor}:${e.at}:${e.damage}`), thresholdAt);
}
function tick(rt, now) {
  if (!owns(rt.state.scenarioId) || !rt.state.robotRuntime) return;
  if (!binding(rt)) { if (rt.state.lifecycle === 'RUNNING') rt.state.robotRuntime.authority = 'RESTORE_REQUIRES_REPLAY'; return; }
  R.tick(rt, now);
}
function confirm(rt, actorId, hold) { return binding(rt) ? R.confirm(rt, actorId, hold) : false; }
function use(rt, actorId, itemId, target) {
  const item = rt.state.items[itemId];
  if (item?.typeId !== 'D261') return false;
  const b = binding(rt), actor = rt.state.players[actorId], row = itemTypes[0];
  if (!b?.producer || rt.state.lifecycle !== 'RUNNING') fail('Scroll needs a fresh active H10-03 phase; replay after a server restore');
  if (target !== `robot-core:${b.fixture.devCoreTargetId}`) fail('Select the exact simulated glowing core');
  if (!actor?.connected || actor.health <= 0 || actor.nodeRole !== rt.state.objective.roles['core-word']) fail('Move to the simulated core at mouth');
  function checkResource() {
    if (binding(rt) !== b || rt.state.lifecycle !== 'RUNNING' || !actor.connected || actor.health <= 0 ||
      item.owner !== actorId || !actor.inventory.includes(itemId) || item.uses <= 0 || item.spent ||
      rt.now() < item.readyAt || actor.sanity < row.cost) fail('Scroll resources or actor changed');
  }
  checkResource();
  const priorHold = rt.state.objective.holds[actorId];
  if (priorHold && priorHold.role !== 'core-word') fail('Release your other role before using the scroll');
  // The instant scroll gesture itself occupies the core role; it has no invented three-second channel.
  const gesture = priorHold || { actor: actorId, role: 'core-word', nodeRole: actor.nodeRole,
    holdId: `scroll-${rt.makeId()}`, seq: 1, startedAt: rt.now(), lastAt: rt.now(), elapsed: 0 };
  if (!priorHold) rt.state.objective.holds[actorId] = gesture;
  try {
    const view = b.producer.recordTargetView(actorId), plan = R.prepareD261Use(rt, actorId, view);
    const adapter = { reserve(request) {
      checkResource();
      if (request.itemId !== 'D261' || request.targetId !== b.fixture.devCoreTargetId) fail('Scroll transaction target mismatch');
      const prior = b.transactions.get(request.operationId);
      if (prior) return prior;
      const before = { sanity: actor.sanity, uses: item.uses, readyAt: item.readyAt, spent: item.spent };
      const receiptId = rt.makeId(); let finalized = false;
      const transaction = { operationId: request.operationId, receiptId,
        finalize() {
          if (finalized) return true;
          checkResource();
          if (actor.sanity !== before.sanity || item.uses !== before.uses || item.readyAt !== before.readyAt || item.spent !== before.spent) fail('Scroll reservation changed');
          actor.sanity -= row.cost; item.uses--; item.readyAt = rt.now() + row.cooldownMs; item.spent = item.uses === 0;
          finalized = true;
          rt.state.robotRuntime.transactions[request.operationId] = { receiptId, actorId, itemId, cost: row.cost, at: rt.now() };
          return true;
        },
        rollback() {
          if (finalized) { actor.sanity = before.sanity; item.uses = before.uses; item.readyAt = before.readyAt; item.spent = before.spent; finalized = false; }
          delete rt.state.robotRuntime.transactions[request.operationId]; b.transactions.delete(request.operationId);
          return true;
        }
      };
      b.transactions.set(request.operationId, transaction);
      return transaction;
    } };
    R.commitD261Use(rt, plan, adapter);
    rt.event('item-used', actorId, { itemId, target, uses: item.uses, simulatedTarget: true });
    return true;
  } finally { if (!priorHold && rt.state.objective.holds[actorId] === gesture) delete rt.state.objective.holds[actorId]; }
}
function machineDisabled(rt, id = monsterId) {
  const b = binding(rt);
  return !!b && id === monsterId && rt.state.lifecycle === 'RUNNING' && R.isMachineDisabled(rt, b.fixture.devCoreTargetId);
}
function stop(rt, actorId) { if (binding(rt)) R.stop(rt, actorId); }
function action() { fail('Robot evidence comes from actual item and hold actions; no public success command'); }
module.exports = { owns, validateStart, start, tick, confirm, use, machineDisabled, stop, action, afterCreatureDamage };
