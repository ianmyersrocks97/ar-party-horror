'use strict';
// Central inbound-status adapter. Only trusted producers supply incoming IDs;
// the public DEV command derives its ID from its authenticated retry signature.
const Garment = require('./garment-ward-items.cjs');

function block(rt, request, { onCommitted } = {}) {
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
  const result = Garment.acceptIncomingCurse(rt, normalized);
  if (!result.blocked) return null;
  if (rt.state !== state || state.id !== stateId || state.generation !== generation || rt.room !== room) throw Error('Garment Token committed context changed');
  onCommitted?.();
  if (rt.state !== state || state.id !== stateId || state.generation !== generation || rt.room !== room) throw Error('Garment Token committed context changed');
  return { applied: false, protectedBy: Garment.ROW.id, reason: 'first-curse-blocked' };
}

module.exports = { block };
