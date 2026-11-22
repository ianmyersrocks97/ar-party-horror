'use strict';
// Central inbound-status adapter. Only trusted producers supply incoming IDs;
// the public DEV command derives its ID from its authenticated retry signature.
const Garment = require('./garment-ward-items.cjs');
const { currentPhaseId } = require('./phase-identity.cjs');
const contexts = new WeakMap();

// A producer binds authority before its first clock/guard, not just at debit.
// Keep the actual runtime identity: the item module keys its plans by runtime.
function capture(rt, request, actorId) {
  if (!rt?.state?.garmentWardItems || request?.subjectType !== 'player' || request.type !== 'curse') return null;
  const state = rt.state, room = rt.room, players = state.players, items = state.items;
  const store = state.garmentWardItems, used = store.used;
  const ids = [...new Set([actorId, request.subjectId].filter(x => typeof x === 'string'))];
  const actors = ids.map(id => players?.[id]);
  const tokens = () => Object.values(items || {}).filter(item => item?.typeId === Garment.ROW.id &&
    (item.owner === request.subjectId || players?.[request.subjectId]?.inventory?.includes(item.id)));
  const selected = tokens();
  const authority = () => JSON.stringify({
    id: state.id, generation: state.generation, scenarioId: state.scenarioId, lifecycle: state.lifecycle,
    phaseId: currentPhaseId(state), roomId: state.roomId, physicalRoomId: state.physicalRoomId,
    frameId: state.frameId, roomRevision: state.roomRevision, itemLayoutRevision: state.itemLayoutRevision,
    campaign: [state.extensions?.campaign, state.campaign].map(campaign => campaign &&
      ({runId:campaign.runId,sourceHauntId:campaign.sourceHauntId,phaseId:campaign.phaseId})), room
  });
  const resources = () => JSON.stringify({
    actors: actors.map(actor => actor && {id:actor.id, connected:actor.connected, health:actor.health,
      nodeRole:actor.nodeRole, roomId:actor.roomId, physicalRoomId:actor.physicalRoomId, inventory:actor.inventory}),
    items: selected.map(item => ({id:item.id,typeId:item.typeId,owner:item.owner,worn:item.worn,
      uses:item.uses,spent:item.spent,readyAt:item.readyAt})), used
  });
  const bound = authority(), before = resources();
  let committed = false, invalid = false;
  const token = Object.freeze(Object.create(null));
  contexts.set(token, {rt, clock:rt.now, commit: () => { committed = true; }, check() {
    const current = tokens();
    if (invalid || rt.now !== this.clock || rt.state !== state || rt.room !== room || state.players !== players || state.items !== items ||
      state.garmentWardItems !== store || store.used !== used || ids.some((id,i) => players?.[id] !== actors[i]) ||
      current.length !== selected.length || current.some((item,i) => item !== selected[i]) || authority() !== bound ||
      !committed && resources() !== before) {
      invalid = true;
      throw Error('Incoming curse context changed before completion');
    }
  }});
  return token;
}
function authority(rt, token) {
  const context = contexts.get(token);
  if (!context || context.rt !== rt) throw Error('Invalid incoming curse context');
  return context;
}
function run(rt, token, operation) {
  if (!token) return operation();
  const context = authority(rt, token), clock = rt.now, priorClock = context.clock;
  context.check();
  const guardedClock = function(...args) {
    context.check();
    const value = clock.apply(this, args);
    context.check();
    return value;
  };
  rt.now = guardedClock;
  context.clock = guardedClock;
  try { const result = operation(); context.check(); return result; }
  finally { if (rt.now === guardedClock) rt.now = clock; context.clock = priorClock; }
}
function incoming(rt, request, options, operation) {
  const context = options?.context ?? capture(rt, request);
  return run(rt, context, () => operation({...options, context}));
}

function block(rt, request, { onCommitted, context } = {}) {
  if (!rt?.state?.garmentWardItems || request.subjectType !== 'player' || request.type !== 'curse' || request.durationMs === 0) return null;
  const incomingId = request.incomingId ?? request.origin?.id;
  if (incomingId === undefined) {
    // A producer without replay identity cannot spend a passive. Preserve
    // existing non-guarded synthetic status fixtures when no token is eligible.
    if (Garment.snapshot(rt, request.subjectId).wornItemIds.length) throw Error('Incoming curse requires a stable incoming ID');
    return null;
  }
  const state = rt.state, stateId = state.id, generation = state.generation, room = rt.room;
  const normalized = { incomingId, subjectType: request.subjectType, subjectId: request.subjectId, type: request.type, sourceId: request.sourceId, metadata: request.metadata ?? {} };
  for (const key of ['origin', 'durationMs', 'phaseId', 'roomId']) if (request[key] !== undefined) normalized[key] = request[key];
  if (context) authority(rt, context).check();
  const result = Garment.acceptIncomingCurse(rt, normalized);
  if (!result.blocked) return null;
  if (context) authority(rt, context).commit();
  if (rt.state !== state || state.id !== stateId || state.generation !== generation || rt.room !== room) throw Error('Garment Token committed context changed');
  onCommitted?.();
  if (rt.state !== state || state.id !== stateId || state.generation !== generation || rt.room !== room) throw Error('Garment Token committed context changed');
  return { applied: false, protectedBy: Garment.ROW.id, reason: 'first-curse-blocked' };
}

// A bad or stale passive binding must not break another profession's view.
// This projection never repairs authority; spending and checkpoint validation
// still use the strict module API and refuse unavailable state.
function snapshot(rt, actorId) {
  const unavailable = {sourceId:Garment.ROW.id,active:false,wornItemIds:[],blockedThisHaunt:false,unavailable:true};
  if (!rt?.state?.garmentWardItems) return unavailable;
  try { return Garment.snapshot(rt, actorId); }
  catch { return unavailable; }
}

module.exports = { capture, run, incoming, block, snapshot };
