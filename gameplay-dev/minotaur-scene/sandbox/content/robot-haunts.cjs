'use strict';

const C = require('./robot-haunt-definitions.json');
const { randomUUID } = require('node:crypto');
const entries = new Map(C.scenarios.map(x => [x.id, x]));
const fixtureById = new Map(C.devFixtures.map(x => [x.fixtureId, x]));
// Phase boundary is object identity, not an index into the capped event log or a timestamp.
const phaseProvenance = new WeakMap();
// Trusted producer/opaque-token authority is intentionally process-local and never serializes.
const producerAuth = new WeakMap();
const viewTokens = new WeakMap();
const d261Plans = new WeakMap();
const alive = p => !!p && p.health > 0;
const connected = p => !!p && p.connected === true;
const holdsFor = (rt, role) => Object.values(rt.state.objective.holds || {}).filter(h => h.role === role);
const holdValid = (rt, h, role, now = rt.now()) => {
  const p = rt.state.players[h.actor];
  return !!p && p.connected && p.health > 0 && p.nodeRole === rt.state.objective.roles[role] &&
    h.nodeRole === p.nodeRole && typeof h.holdId === 'string' && Number.isSafeInteger(h.seq) && h.seq > 0 &&
    now < h.lastAt + 1500;
};
function laneState(rt) {
  return rt.state.extensions?.robotHaunts;
}
function log(rt, type, actor = null, data = {}) {
  rt.state.events.push({ at: rt.now(), type: `robot-haunt:${type}`, actor, ...data });
  if (rt.state.events.length > 500) rt.state.events.shift();
}
function fail(message) { throw new Error(message); }

function owns(id) { return entries.has(id); }

/**
 * Called by the scenario adapter after the standard runtime has entered RUNNING.
 * options is supplied by the trusted DEV scenario setup, never by a public win action.
 */
function start(rt, id = rt.state.scenarioId, options = {}) {
  const d = entries.get(id);
  if (!d) return false;
  if (!options || typeof options !== 'object' || Array.isArray(options) || Object.keys(options).some(k => !['fixtureId', 'seed', 'soloDeclared', 'impossibleSoloDeclared'].includes(k))) fail('Invalid H10 start options');
  const fixture = fixtureById.get(options.fixtureId);
  if (!fixture || fixture.roomId !== rt.state.roomId) fail('An authoritative named-room DEV fixture is required');
  if (options.seed !== undefined && (!Number.isSafeInteger(options.seed) || options.seed < 0)) fail('Seed must be a nonnegative safe integer');
  if (rt.state.lifecycle !== 'RUNNING') fail('H10 adapter starts only after the runtime is RUNNING');
  if (laneState(rt)) fail('Robot finale state already exists');
  const players = Object.values(rt.state.players || {});
  const participants = players.filter(alive);
  const connectedParticipants = participants.filter(connected);
  if (connectedParticipants.length < d.minimumPlayers) fail(`This H10 objective needs ${d.minimumPlayers} connected participants`);
  if (participants.length !== 1 && options.soloDeclared === true) fail('Solo mode requires exactly one living participant');
  if (participants.length === 1 && options.soloDeclared !== true) fail('Solo mode must be declared before start');
  if (id === 'finale:H10-03' && (participants.length < 4 || options.soloDeclared === true || options.impossibleSoloDeclared !== true)) fail('H10-03 requires 4+ players and an explicit impossible-solo declaration before start');
  const state = {
    schema: 'robot-haunt-state/1', id, status: id === 'finale:H10-02' ? 'AWAIT_CALLS' : 'AWAIT_STUN',
    fixtureId: fixture.fixtureId, roomId: fixture.roomId, seed: options.seed ?? 0, startedAt: rt.now(),
    participants: participants.map(p => p.id), mode: participants.length === 1 ? 'SOLO_DECLARED' : 'PARTY',
    bossHpSourceValue: participants.length === 1 ? d.bossHp.solo : d.bossHp.party, evidence: [], stunActors: [], fellAt: null, coreWordId: null,
    coreHold: null, coreHoldMs: 0, coreRemoved: false, defuseMs: 0, lastTickAt: rt.now(),
    finishReceipt: null, producerEvents: [], nextProducerSeq: 1, attemptId: `${id}:attempt-1`, phaseId: `${id}:run-1`,
    blockers: id === 'finale:H10-02' ? [
      'Third-call phrase/lore is unspecified; trusted call ordinal is derived but does not decide which phrase qualifies.',
      'Vent-cut and proof/core-pull overlap durations are unspecified; the event-gated step has no invented timer.',
      'The 45-second segment schedule is draft only and is not used as a runtime parameter.',
      'This module records the shutdown step only; later H10-02 haunt progression/final defuse is not specified here.'
    ] : id === 'finale:H10-03' ? ['The source requires a 3-second generic core hold while down, but the shared locked stun lasts 2 seconds; cross-fall carry/extension is unspecified. D261 is an optional shortcut, not a required gate.'] : []
  };
  if (id === 'finale:H10-02' && participants.length < 3) state.status = participants.length === 1 ? 'SOLO_PARTIAL_NOT_IMPLEMENTED' : 'COOP_WAITING_FOR_THREE';
  phaseProvenance.set(state, { eventsBefore: new WeakSet(rt.state.events || []), damageBefore: new WeakSet(rt.state.effects.damageWindow || []), trustedEvents: new WeakSet(), trustedById: new Map(), nextProducerSeq: 1, operationNamespace: randomUUID() });
  rt.state.extensions ||= {};
  rt.state.extensions.robotHaunts = state;
  rt.state.objective.roles = { ...d.roles };
  rt.state.objective.robotHaunt = { sourceHauntId: d.sourceHauntId, phaseId: `${id}:run-1`, progress: 0, status: state.status };
  log(rt, 'start', null, { scenarioId: id, fixtureId: fixture.fixtureId, seed: state.seed, simulatedFixture: fixture.simulated });
  return true;
}

function damageEvidence(rt, now, s) {
  const provenance = phaseProvenance.get(s);
  if (!provenance) fail('Phase-local damage provenance is unavailable; start a fresh H10 phase');
  const events = (rt.state.events || []).filter(e => ['brick-hit', 'item-creature-hit'].includes(e.type) && e.target === 'boss' &&
    !provenance.eventsBefore.has(e) && s.participants.includes(e.actor) && Number.isFinite(e.damage) && e.damage > 0 && Number.isFinite(e.at) && e.at >= s.startedAt && e.at <= now && now - e.at <= 5000 && alive(rt.state.players[e.actor]));
  const window = (rt.state.effects.damageWindow || []).filter(e => !provenance.damageBefore.has(e) && Number.isFinite(e.damage) && e.damage > 0 && Number.isFinite(e.at) && e.at >= s.startedAt && e.at <= now && now - e.at <= 5000);
  const total = window.reduce((n, e) => n + e.damage, 0);
  return { events, total };
}

function reportStun(rt, sourceEventIds, thresholdAt = null) {
  if (rt.state.lifecycle !== 'RUNNING') fail('H10 stun evidence is accepted only while the runtime is RUNNING');
  const s = laneState(rt);
  if (!s || !['finale:H10-01', 'finale:H10-03'].includes(s.id) || s.status !== 'AWAIT_STUN') fail('H10 stun phase is not active');
  if (!Array.isArray(sourceEventIds) || !sourceEventIds.length || sourceEventIds.some(x => typeof x !== 'string')) fail('Stun requires actual runtime event IDs');
  const now = thresholdAt === null ? rt.now() : thresholdAt;
  if (thresholdAt !== null && (thresholdAt !== rt.state.effects.suppressionUntil - 2000 || rt.now() >= rt.state.effects.suppressionUntil)) return false;
  const e = damageEvidence(rt, now, s);
  // Runtime events do not currently carry event IDs; authenticate by exact actor/time/damage tuple
  // and current runtime rolling damage evidence, preserving the event objects in the receipt.
  const selected = e.events.filter(x => sourceEventIds.includes(`${x.type}:${x.actor}:${x.at}:${x.damage ?? ''}`));
  const selectedDamage = selected.reduce((n, x) => n + x.damage, 0);
  if (e.total < 50 || selectedDamage < 50 || rt.state.effects.suppressionUntil <= now) {
    if (thresholdAt !== null) return false;
    fail('Source-defined 50 damage in five seconds and active runtime suppression are required');
  }
  if (!selected.length || selected.length !== sourceEventIds.length) {
    if (thresholdAt !== null) return false;
    fail('Stun evidence must name existing runtime hit events');
  }
  if (s.id === 'finale:H10-03' && new Set(selected.map(x => x.actor)).size < 2) {
    if (thresholdAt !== null) return false;
    fail('H10-03 requires at least two distinct stunners');
  }
  s.stunActors = [...new Set(selected.map(x => x.actor))];
  s.evidence.push({ kind: 'runtime-stun', at: now, eventKeys: selected.map(x => `${x.type}:${x.actor}:${x.at}:${x.damage ?? ''}`), damage: e.total, actors: s.stunActors });
  s.fellAt = now;
  s.fallSuppressionUntil = rt.state.effects.suppressionUntil;
  s.status = s.id === 'finale:H10-01' ? 'READY_TO_DEFUSE' : 'CORE_PENDING';
  rt.state.objective.robotHaunt.status = s.status;
  log(rt, 'boss-fell', null, { actors: s.stunActors, damage: e.total, suppressionUntil: rt.state.effects.suppressionUntil });
  return { ok: true, status: s.status };
}

function requireRunning(rt, id) {
  if (rt.state.lifecycle !== 'RUNNING') fail('H10 mutations are accepted only while the runtime is RUNNING');
  const s = laneState(rt);
  if (!s || (id && s.id !== id) || ['STOPPED', 'COMPLETE'].includes(s.status)) fail('No active H10 phase');
  if (!phaseProvenance.has(s)) fail('Trusted phase authority is unavailable after restore; start a fresh H10 phase');
  return s;
}
function producerFor(rt, expectedAuth) {
  const s = requireRunning(rt, 'finale:H10-02');
  if (s.status !== 'AWAIT_CALLS') fail('H10-02 cooperative sequence is unstartable until three living connected participants are present');
  const auth = producerAuth.get(rt);
  if (!auth || auth !== expectedAuth || auth.state !== s) fail('Trusted H10-02 producer capability is unavailable; bind the server adapter again');
  return { s, auth };
}
function appendTrusted(rt, s, kind, actor, details = {}) {
  const provenance = phaseProvenance.get(s);
  const seq = provenance.nextProducerSeq++;
  s.nextProducerSeq = provenance.nextProducerSeq;
  const record = Object.freeze({ id: `${s.phaseId}:${s.attemptId}:${seq}`, phaseId: s.phaseId,
    attemptId: s.attemptId, seq, kind, actor, at: rt.now(), ...details });
  phaseProvenance.get(s).trustedEvents.add(record);
  phaseProvenance.get(s).trustedById.set(record.id, record);
  s.producerEvents.push({ ...record });
  s.evidence.push({ kind, actor, eventId: record.id, at: record.at, phaseId: record.phaseId, attemptId: record.attemptId,
    ...(record.captureType ? { captureType: record.captureType } : {}), simulated: details.simulated === true });
  log(rt, `trusted-${kind}`, actor, { eventId: record.id, phaseId: record.phaseId, attemptId: record.attemptId });
  return record;
}
const trustedRecords = s => [...phaseProvenance.get(s).trustedById.values()];
const validActor = (rt, s, actorId) => s.participants.includes(actorId) && connected(rt.state.players[actorId]) && alive(rt.state.players[actorId]);
const currentRoleHold = (rt, actorId, role, now = rt.now()) => {
  const h = rt.state.objective.holds?.[actorId];
  return h && h.role === role && holdValid(rt, h, role, now) ? h : null;
};

/** Bind only inside trusted server adapter code. Never expose this capability to client RPC. */
function createTrustedProducer(rt, adapters = {}) {
  const s = requireRunning(rt, 'finale:H10-02');
  if (s.status !== 'AWAIT_CALLS') fail('H10-02 cooperative sequence is unstartable until three living connected participants are present');
  if (producerAuth.get(rt)?.state === s) fail('A trusted producer is already bound for this H10-02 phase');
  const capabilityAuth = { state: s, getCaptureReceipt: adapters.getCaptureReceipt, isAndroidDown: adapters.isAndroidDown };
  producerAuth.set(rt, capabilityAuth);
  const capability = Object.freeze({
    recordPlayerCall(actorId) {
      const { s, auth } = producerFor(rt, capabilityAuth);
      const hold = currentRoleHold(rt, actorId, 'call-bait');
      if (!validActor(rt, s, actorId) || !hold) fail('Caller must be a living connected participant holding the call-bait role');
      const ordinal = trustedRecords(s).filter(e => e.kind === 'player-call').length + 1;
      if (ordinal > 3 || trustedRecords(s).some(e => e.kind === 'mimic-copy' || e.kind === 'android-arrival')) fail('The trusted third call is the final call in this shutdown attempt');
      return appendTrusted(rt, s, 'player-call', actorId, { ordinal, holdId: hold.holdId, holdSeq: hold.seq }).id;
    },
    recordMimicCopy(callId) {
      const { s } = producerFor(rt, capabilityAuth);
      const call = trustedRecords(s).find(e => e.id === callId && e.kind === 'player-call' && e.ordinal === 3);
      if (!call || trustedRecords(s).some(e => e.kind === 'mimic-copy' && e.callId === callId)) fail('Mimic copy must reference the unique trusted third call exactly once');
      return appendTrusted(rt, s, 'mimic-copy', null, { callId }).id;
    },
    recordAndroidArrival() {
      const { s } = producerFor(rt, capabilityAuth);
      if (!trustedRecords(s).some(e => e.kind === 'mimic-copy' && trustedRecords(s).find(c => c.id === e.callId)?.ordinal === 3)) fail('Android arrival requires the trusted third-call mimic copy');
      if (trustedRecords(s).some(e => e.kind === 'android-arrival')) fail('Android arrival already recorded for this attempt');
      return appendTrusted(rt, s, 'android-arrival').id;
    },
    recordAndroidArrivalAndVentCut(actorId) {
      const { s } = producerFor(rt, capabilityAuth);
      const hold = currentRoleHold(rt, actorId, 'vent-cut');
      if (!validActor(rt, s, actorId) || !hold) fail('Vent cut requires the named vent role');
      if (!trustedRecords(s).some(e => e.kind === 'mimic-copy' && trustedRecords(s).find(c => c.id === e.callId)?.ordinal === 3) || trustedRecords(s).some(e => e.kind === 'android-arrival' || e.kind === 'vent-cut')) fail('Android arrival requires the unique trusted third-call mimic copy');
      const at = rt.now();
      const arrival = appendTrusted(rt, s, 'android-arrival', null, { at });
      const vent = appendTrusted(rt, s, 'vent-cut', actorId, { at, arrivalId: arrival.id, holdId: hold.holdId, holdSeq: hold.seq });
      return { arrivalId: arrival.id, ventId: vent.id };
    },
    recordVentCut(actorId, arrivalId) {
      const { s } = producerFor(rt, capabilityAuth);
      const arrival = trustedRecords(s).find(e => e.id === arrivalId && e.kind === 'android-arrival');
      const hold = currentRoleHold(rt, actorId, 'vent-cut');
      if (!validActor(rt, s, actorId) || !hold || !arrival) fail('Vent cut requires the named vent role and trusted Android arrival');
      if (trustedRecords(s).some(e => e.kind === 'vent-cut')) fail('Vent cut already recorded for this attempt');
      return appendTrusted(rt, s, 'vent-cut', actorId, { arrivalId, holdId: hold.holdId, holdSeq: hold.seq }).id;
    },
    recordProofCapture(actorId, arrivalId) {
      const { s, auth } = producerFor(rt, capabilityAuth);
      const arrival = trustedRecords(s).find(e => e.id === arrivalId && e.kind === 'android-arrival');
      const hold = currentRoleHold(rt, actorId, 'proof-capture');
      if (!validActor(rt, s, actorId) || !hold || !arrival || typeof auth.getCaptureReceipt !== 'function' || typeof auth.isAndroidDown !== 'function' || auth.isAndroidDown() !== true) fail('Proof capture requires trusted live Android-down and capture adapters, named proof role, and Android arrival');
      const captureStartedAt = rt.now();
      const captureContext = Object.freeze({ arrivalId, at: captureStartedAt });
      const receipt = auth.getCaptureReceipt(actorId, captureContext);
      if (!receipt || receipt.captureContext !== captureContext || receipt.actorId !== actorId || !['PHOTO', 'SOUND'].includes(receipt.captureType) || receipt.volumeDown !== true || receipt.targetId !== 'android-proof' ||
          !Number.isFinite(receipt.capturedAt) || receipt.capturedAt < arrival.at || receipt.capturedAt < captureStartedAt || receipt.capturedAt > rt.now() || typeof receipt.receiptId !== 'string' || !receipt.receiptId) fail('Trusted Volume DOWN PHOTO/SOUND receipt for the Android is required');
      if (requireRunning(rt, 'finale:H10-02') !== s || auth.isAndroidDown() !== true || currentRoleHold(rt, actorId, 'proof-capture') !== hold) fail('Capture authority or hold changed during observation');
      if (trustedRecords(s).some(e => e.kind === 'proof-capture')) fail('Proof capture already recorded for this attempt');
      return appendTrusted(rt, s, 'proof-capture', actorId, { arrivalId, captureType: receipt.captureType, receiptId: receipt.receiptId, holdId: hold.holdId, holdSeq: hold.seq }).id;
    },
    recordCorePull(actorId, arrivalId) {
      const { s } = producerFor(rt, capabilityAuth);
      const arrival = trustedRecords(s).find(e => e.id === arrivalId && e.kind === 'android-arrival');
      const hold = currentRoleHold(rt, actorId, 'proof-capture');
      if (!validActor(rt, s, actorId) || !hold || !arrival || typeof capabilityAuth.isAndroidDown !== 'function' || capabilityAuth.isAndroidDown() !== true) fail('Core pull requires trusted live Android-down evidence and the named proof role');
      if (trustedRecords(s).some(e => e.kind === 'core-pull')) fail('Core pull already recorded for this attempt');
      return appendTrusted(rt, s, 'core-pull', actorId, { arrivalId, holdId: hold.holdId, holdSeq: hold.seq }).id;
    }
  });
  capabilityAuth.capability = capability;
  return capability;
}

function commitH1002Shutdown(rt) {
  const s = requireRunning(rt, 'finale:H10-02');
  const auth = producerAuth.get(rt);
  if (!auth || auth.state !== s) fail('Trusted H10-02 producer capability is unavailable');
  if (s.status === 'SHUTDOWN_STEP_RECORDED') return { ok: true, status: s.status, receipt: structuredClone(s.shutdownReceipt), blockers: s.blockers.slice() };
  const byKind = kind => trustedRecords(s).filter(e => e.kind === kind);
  const calls = byKind('player-call'), third = calls.find(e => e.ordinal === 3);
  const copy = byKind('mimic-copy').find(e => e.callId === third?.id), arrival = byKind('android-arrival')[0];
  const vent = byKind('vent-cut')[0], proof = byKind('proof-capture')[0], pull = byKind('core-pull')[0];
  if (!third || !copy || !arrival || !vent || !proof || !pull || vent.arrivalId !== arrival.id || proof.arrivalId !== arrival.id || pull.arrivalId !== arrival.id) fail('Third call/copy, arrival, vent cut, Volume DOWN proof, and core pull are all required');
  const records = [third, copy, arrival, vent, proof, pull];
  if (vent.at !== arrival.at) fail('Vent cut must be recorded as the Android arrives; no timing window is inferred');
  if (typeof auth.isAndroidDown !== 'function' || auth.isAndroidDown() !== true) fail('Android must still be down at the shutdown commit');
  const trusted = phaseProvenance.get(s).trustedById;
  if (records.some(e => !trusted.get(e.id) || JSON.stringify(e) !== JSON.stringify(trusted.get(e.id)) || e.phaseId !== s.phaseId || e.at < s.startedAt || e.at > rt.now())) fail('H10-02 producer evidence is stale or outside this phase');
  const actors = [third.actor, vent.actor, proof.actor];
  if (new Set(actors).size !== 3 || !validActor(rt, s, actors[0]) || !validActor(rt, s, actors[1]) || !validActor(rt, s, actors[2])) fail('Call, vent, and proof require three distinct living connected participants');
  for (const [event, role] of [[third, 'call-bait'], [vent, 'vent-cut'], [proof, 'proof-capture'], [pull, 'proof-capture']]) {
    const h = currentRoleHold(rt, event.actor, role);
    if (!h || (event.holdId && h.holdId !== event.holdId) || (event.holdSeq && h.seq !== event.holdSeq)) fail(`Current ${role} hold identity must still match trusted event`);
  }
  if (pull.actor !== proof.actor) fail('Core pull must be by the proof actor while the Android is still down');
  s.status = 'SHUTDOWN_STEP_RECORDED';
  s.shutdownReceipt = { kind: 'h10-02-shutdown-step', completedAt: rt.now(), phaseId: s.phaseId, attemptId: s.attemptId,
    sourceHash: C.sourceRefs[0].sha256, eventIds: [third.id, copy.id, arrival.id, vent.id, proof.id, pull.id], actors: [...new Set(actors)].sort(), simulatedFixture: true };
  log(rt, 'h10-02-shutdown-step', null, s.shutdownReceipt);
  if (rt.state.objective.robotHaunt) rt.state.objective.robotHaunt.status = s.status;
  return { ok: true, status: s.status, receipt: structuredClone(s.shutdownReceipt), blockers: s.blockers.slice() };
}

/** Internal observer path; public API is a capability with a server-owned observation callback. */
function recordD261TargetViewInternal(rt, actorId, observation, context) {
  const s = requireRunning(rt, 'finale:H10-03');
  if (s.status !== 'CORE_PENDING' || s.fallSuppressionUntil !== rt.state.effects.suppressionUntil || rt.state.effects.suppressionUntil <= rt.now()) fail('D261 target view requires the current qualifying H10-03 stun');
  if (!observation || observation.targetId !== fixtureById.get(s.fixtureId).devCoreTargetId || observation.kind !== 'glowing-mech-core' ||
      observation.visible !== true || observation.actorId !== actorId || observation.at !== context.at || context.at > rt.now() || context.at < s.fellAt) fail('Server-observed exact glowing mech core is required');
  if (!validActor(rt, s, actorId) || s.stunActors.includes(actorId)) fail('D261 user must be a living connected non-stunner');
  const h = currentRoleHold(rt, actorId, 'core-word');
  const watcher = holdsFor(rt, 'watcher').find(x => x.actor !== actorId && !s.stunActors.includes(x.actor) && holdValid(rt, x, 'watcher'));
  if (!h || !watcher || s.stunActors.includes(watcher.actor)) fail('Distinct non-stunner core holder and watcher are required');
  const token = Object.freeze({});
  viewTokens.set(token, { rt, state: s, actorId, targetId: observation.targetId, holdId: h.holdId, holdSeq: h.seq,
    watcherActor: watcher.actor, watcherHoldId: watcher.holdId, watcherSeq: watcher.seq, at: rt.now(), phaseId: s.phaseId,
    attemptId: s.attemptId, fellAt: s.fellAt, suppressionUntil: rt.state.effects.suppressionUntil });
  return token;
}
function createD261Producer(rt, getTargetObservation) {
  const boundState = requireRunning(rt, 'finale:H10-03');
  if (typeof getTargetObservation !== 'function') fail('Trusted server target-observation adapter is required');
  const capability = Object.freeze({
    recordTargetView(actorId) {
      const s = requireRunning(rt, 'finale:H10-03');
      if (s !== boundState) fail('D261 producer belongs to a different phase');
      const context = Object.freeze({ phaseId: s.phaseId, attemptId: s.attemptId, at: rt.now() });
      const observation = getTargetObservation(actorId, context);
      if (laneState(rt) !== s || s.phaseId !== context.phaseId || s.attemptId !== context.attemptId) fail('D261 observation phase changed');
      return recordD261TargetViewInternal(rt, actorId, observation, context);
    }
  });
  return capability;
}
function prepareD261Use(rt, actorId, targetView) {
  const s = requireRunning(rt, 'finale:H10-03');
  const view = viewTokens.get(targetView);
  if (!view || view.rt !== rt || view.state !== s || view.actorId !== actorId || view.phaseId !== s.phaseId || view.at > rt.now() ||
      view.fellAt !== s.fellAt || view.suppressionUntil !== rt.state.effects.suppressionUntil || rt.now() >= rt.state.effects.suppressionUntil) fail('A current opaque trusted D261 target-view capability is required');
  const h = currentRoleHold(rt, actorId, 'core-word');
  const watcher = rt.state.objective.holds?.[view.watcherActor];
  if (s.status !== 'CORE_PENDING' || s.fallSuppressionUntil !== rt.state.effects.suppressionUntil || s.stunActors.includes(actorId) || !h || h.holdId !== view.holdId || h.seq !== view.holdSeq ||
      !watcher || watcher.holdId !== view.watcherHoldId || watcher.seq !== view.watcherSeq || !holdValid(rt, watcher, 'watcher') || s.stunActors.includes(watcher.actor)) fail('D261 roles or active stun changed after preparation');
  const plan = Object.freeze({});
  d261Plans.set(plan, { rt, state: s, actorId, targetId: view.targetId, phaseId: s.phaseId, attemptId: s.attemptId,
    holdId: view.holdId, holdSeq: view.holdSeq, watcherActor: view.watcherActor, watcherHoldId: view.watcherHoldId, watcherSeq: view.watcherSeq,
    fellAt: view.fellAt, suppressionUntil: view.suppressionUntil, preparedAt: rt.now(), consumed: false });
  return plan;
}
function commitD261Use(rt, plan, resourceAdapter) {
  const s = requireRunning(rt, 'finale:H10-03');
  const p = d261Plans.get(plan);
  const validate = (now = rt.now()) => {
    if (requireRunning(rt, 'finale:H10-03') !== s || !p || p.rt !== rt || p.state !== s || p.consumed || p.phaseId !== s.phaseId || p.attemptId !== s.attemptId) fail('Current unconsumed D261 plan is required');
    const h = currentRoleHold(rt, p.actorId, 'core-word', now), w = rt.state.objective.holds?.[p.watcherActor];
    if (s.status !== 'CORE_PENDING' || s.fallSuppressionUntil !== rt.state.effects.suppressionUntil || p.fellAt !== s.fellAt || p.suppressionUntil !== rt.state.effects.suppressionUntil ||
        now >= rt.state.effects.suppressionUntil || !h || h.holdId !== p.holdId || h.seq !== p.holdSeq ||
        !w || w.holdId !== p.watcherHoldId || w.seq !== p.watcherSeq || !holdValid(rt, w, 'watcher', now) || s.stunActors.includes(p.actorId) || s.stunActors.includes(p.watcherActor)) fail('D261 plan roles, leases, or current stun are no longer valid');
  };
  validate();
  if (p.busy) fail('D261 transaction is already in progress');
  if (!resourceAdapter || typeof resourceAdapter.reserve !== 'function') fail('Caller-owned idempotent D261 resource transaction is required');
  const operationId = `${phaseProvenance.get(s).operationNamespace}:${s.phaseId}:${s.attemptId}:D261:${p.actorId}:${p.targetId}`;
  let reservation, now;
  p.busy = true;
  try {
    reservation = resourceAdapter.reserve({ operationId, itemId: 'D261', targetId: p.targetId,
      sourceDraft: { sanityCost: 10, uses: 3, cooldownMs: 20000, shutdownMs: 10000 } });
    if (!reservation || reservation.operationId !== operationId || typeof reservation.receiptId !== 'string' || !reservation.receiptId || typeof reservation.finalize !== 'function' || typeof reservation.rollback !== 'function') fail('D261 resource adapter returned no matching idempotent transaction receipt');
    validate();
    if (reservation.finalize() !== true) fail('D261 transaction finalization failed');
    now = rt.now();
    validate(now);
  } catch (error) {
    if (reservation && typeof reservation.rollback === 'function') reservation.rollback();
    throw error;
  } finally {
    p.busy = false;
  }
  const receipt = reservation;
  p.consumed = true;
  s.coreRemoved = true; s.coreRemovedAt = now; s.coreWordId = fixtureById.get(s.fixtureId).devCoreWordId;
  s.coreRemovalSource = 'D261'; s.status = 'READY_TO_DEFUSE'; s.defuseMs = 0; s.defuseLastTickAt = now;
  rt.state.effects.robotDisabledUntilByTarget ||= {};
  rt.state.effects.robotDisabledUntilByTarget[p.targetId] = now + 10000;
  s.evidence.push({ kind: 'd261-core-word-removed', actor: p.actorId, targetId: p.targetId, at: now, receiptId: receipt.receiptId });
  log(rt, 'd261-core-removed', p.actorId, { targetId: p.targetId, until: now + 10000, receiptId: receipt.receiptId });
  if (rt.state.objective.robotHaunt) rt.state.objective.robotHaunt.status = s.status;
  return { ok: true, status: s.status, disabledUntil: now + 10000, receiptId: receipt.receiptId };
}
function isMachineDisabled(rt, targetId, now = rt.now()) {
  if (rt.state.lifecycle !== 'RUNNING' || !laneState(rt) || ['STOPPED', 'COMPLETE'].includes(laneState(rt).status)) return false;
  const until = rt.state.effects.robotDisabledUntilByTarget?.[targetId];
  return Number.isFinite(until) && now < until;
}

function action(rt, actorId, actionName, payload) {
  const s = requireRunning(rt);
  const actor = rt.state.players[actorId];
  if (!connected(actor) || !alive(actor)) fail('A connected living actor is required');
  if (s.id === 'finale:H10-02') fail('H10-02 evidence is accepted only through the server-bound trusted producer capability');
  if (s.id === 'finale:H10-03' && actionName === 'report-stun') return reportStun(rt, payload?.sourceEventIds);
  if (s.id === 'finale:H10-01' && actionName === 'report-stun') return reportStun(rt, payload?.sourceEventIds);
  if (s.id === 'finale:H10-03' && actionName === 'remove-core-word') {
    if (s.status !== 'CORE_PENDING' || s.fallSuppressionUntil !== rt.state.effects.suppressionUntil) fail('The mech must first be stunned by qualifying runtime damage');
    if (s.stunActors.includes(actorId)) fail('Core remover must be distinct from both stunners');
    const h = rt.state.objective.holds?.[actorId];
    if (!h || h.role !== 'core-word' || !holdValid(rt, h, 'core-word')) fail('A current core-word hold is required at the named node');
    const watcher = holdsFor(rt, 'watcher').find(x => x.actor !== actorId && !s.stunActors.includes(x.actor) && holdValid(rt, x, 'watcher'));
    if (!watcher) fail('A watcher distinct from stunners and core remover must hold the named anchor during core removal');
    if ([...s.stunActors, actorId].includes(watcher.actor)) fail('Watcher must be distinct from stunners and core remover');
    s.coreWordId = null;
    s.coreHold = {
      actor: actorId, holdId: h.holdId, seq: h.seq, startedAt: rt.now(), lastSampleAt: rt.now(), elapsed: 0,
      watcherActor: watcher.actor, watcherHoldId: watcher.holdId, watcherSeq: watcher.seq
    };
    s.lastTickAt = rt.now();
    s.status = 'CORE_HOLD';
    log(rt, 'core-hold-start', actorId, { holdId: h.holdId, seq: h.seq, watcher: watcher.actor });
    return { ok: true, status: s.status, blocker: s.blockers[0] };
  }
  fail('Unsupported H10 action');
}

function validDefuseGroup(rt, s, now) {
  const survivors = s.participants.map(id => rt.state.players[id]).filter(alive);
  if (!survivors.length) return null;
  // A disconnected living participant remains a survivor and blocks simultaneous defuse.
  if (survivors.some(p => !p.connected)) return null;
  const holds = survivors.map(p => rt.state.objective.holds?.[p.id]);
  if (holds.some(h => !h || h.role !== 'defuse' || !holdValid(rt, h, 'defuse', now))) return null;
  if (new Set(holds.map(h => h.actor)).size !== survivors.length) return null;
  return holds;
}

function tick(rt, now = rt.now()) {
  if (rt.state.lifecycle !== 'RUNNING') return;
  const s = laneState(rt);
  if (!s || !phaseProvenance.has(s) || !Number.isFinite(now) || now < s.lastTickAt) return;
  if (s.status === 'STOPPED' || s.status === 'COMPLETE' || s.status === 'BLOCKED_SOURCE_PARAMETERS') return;
  if (s.status === 'CORE_HOLD' && s.coreHold) {
    const h = rt.state.objective.holds?.[s.coreHold.actor];
    const watcher = rt.state.objective.holds?.[s.coreHold.watcherActor];
    const held = h && h.role === 'core-word' && h.holdId === s.coreHold.holdId && h.seq === s.coreHold.seq && holdValid(rt, h, 'core-word', now) &&
      watcher && watcher.actor === s.coreHold.watcherActor && watcher.holdId === s.coreHold.watcherHoldId && watcher.seq === s.coreHold.watcherSeq &&
      watcher.role === 'watcher' && holdValid(rt, watcher, 'watcher', now) && watcher.actor !== s.coreHold.actor &&
      !s.stunActors.includes(s.coreHold.actor) && !s.stunActors.includes(watcher.actor) && s.fallSuppressionUntil === rt.state.effects.suppressionUntil && now < rt.state.effects.suppressionUntil;
    if (held) {
      const sampleStart = Math.max(s.coreHold.lastSampleAt, s.coreHold.startedAt, h.startedAt, watcher.startedAt);
      const sampleEnd = Math.min(now, h.lastAt + 1500, watcher.lastAt + 1500, rt.state.effects.suppressionUntil);
      s.coreHold.elapsed += Math.max(0, sampleEnd - sampleStart);
      s.coreHold.lastSampleAt = now;
      if (s.coreHold.elapsed >= 3000) {
        // This path is unreachable with the current 2s suppression; if a future source-authorized
        // runtime supplies >=3s, preserve the measured continuous hold. Do not extend suppression.
        s.coreRemoved = true;
        s.status = 'READY_TO_DEFUSE';
        s.evidence.push({ kind: 'core-word-removed', actor: s.coreHold.actor, wordId: s.coreWordId, at: now, holdId: s.coreHold.holdId, seq: s.coreHold.seq });
        log(rt, 'core-word-removed', s.coreHold.actor, { elapsed: s.coreHold.elapsed });
      }
    } else if (now >= rt.state.effects.suppressionUntil) {
      s.status = 'CORE_PENDING_BLOCKED';
      s.coreHold = null;
      s.blockers.push('The 2-second runtime suppression ended before the source-required 3-second core hold; no cross-fall rule is implemented.');
      log(rt, 'core-hold-blocked', null, { reason: '2s suppression < 3s hold' });
    } else {
      // Core removal is a continuous real-space hold. Lost/replaced holder identity starts over.
      s.coreHold = null;
      s.status = 'CORE_PENDING';
      log(rt, 'core-hold-interrupted', null, { reason: 'holder-or-watcher-identity-changed' });
    }
  }
  if (s.status === 'READY_TO_DEFUSE') {
    const holds = validDefuseGroup(rt, s, now);
    if (holds) {
      const key = holds.map(h => `${h.actor}:${h.holdId}:${h.seq}`).sort().join('|');
      s.defuseKey = key;
      const previous = Number.isFinite(s.defuseLastTickAt) ? s.defuseLastTickAt : s.startedAt;
      const sampleStart = Math.max(previous, s.fellAt, s.coreRemovedAt || s.fellAt, ...holds.map(h => h.startedAt));
      const sampleEnd = Math.min(now, ...holds.map(h => h.lastAt + 1500));
      s.defuseMs += Math.max(0, sampleEnd - sampleStart);
      if (s.defuseMs >= 5000) {
        s.status = 'COMPLETE';
        const receipt = { kind: 'robot-finale-defused', scenarioId: s.id, completedAt: now,
          sourceHash: C.sourceRefs[0].sha256, actors: holds.map(h => h.actor).sort(), evidenceKinds: s.evidence.map(x => x.kind) };
        s.finishReceipt = receipt;
        log(rt, 'defuse-complete', null, receipt);
        rt.finish();
      }
    } else {
      s.defuseKey = null;
      // The source explicitly says defuse pauses when any survivor drops a hold.
    }
  }
  s.lastTickAt = Math.max(s.lastTickAt || now, now);
  s.defuseLastTickAt = Math.max(s.defuseLastTickAt || s.startedAt, now);
  if (rt.state.objective.robotHaunt) {
    rt.state.objective.robotHaunt.status = s.status;
    rt.state.objective.robotHaunt.progress = s.defuseMs || s.coreHold?.elapsed || 0;
  }
}

function confirm(rt, actorId, hold) {
  if (rt.state.lifecycle !== 'RUNNING') return false;
  let s;
  try { s = requireRunning(rt); } catch { return false; }
  if (!hold || typeof hold.holdId !== 'string' || !Number.isSafeInteger(hold.seq)) return false;
  const active = rt.state.objective.holds?.[actorId];
  if (!active || active.actor !== actorId || active.holdId !== hold.holdId || active.seq !== hold.seq) return false;
  tick(rt, rt.now());
  return true;
}

function stop(rt, actorId) {
  if (rt.state.lifecycle !== 'RUNNING') return false;
  const s = laneState(rt);
  if (!s) return false;
  s.status = 'STOPPED'; s.stoppedAt = rt.now();
  delete rt.state.effects.robotDisabledUntilByTarget;
  rt.state.objective.holds = {};
  log(rt, 'stop', actorId);
  return true;
}

function reset(rt) {
  if (rt.state.lifecycle !== 'RUNNING') return false;
  if (!rt.state.extensions) return false;
  producerAuth.delete(rt);
  delete rt.state.effects.robotDisabledUntilByTarget;
  delete rt.state.extensions.robotHaunts;
  if (rt.state.objective.robotHaunt) delete rt.state.objective.robotHaunt;
  return true;
}

function loadState(serialized) {
  const s = typeof serialized === 'string' ? JSON.parse(serialized) : structuredClone(serialized);
  if (!s || s.schema !== 'robot-haunt-state/1' || !entries.has(s.id) || !Array.isArray(s.participants) || !Array.isArray(s.evidence)) fail('Invalid serialized robot-haunt state');
  return s;
}
function replay(rt, records) {
  if (!Array.isArray(records)) fail('Replay records must be an array');
  for (const rec of records) {
    if (!rec || !Number.isFinite(rec.at) || rec.at < rt.now() || typeof rec.type !== 'string') fail('Invalid or stale replay record');
    if (rec.type === 'tick') tick(rt, rec.at);
    else if (rec.type === 'stun') reportStun(rt, rec.eventKeys);
    else fail(`Unsupported replay record: ${rec.type}`);
  }
  return structuredClone(laneState(rt));
}

module.exports = { owns, start, tick, confirm, action, reportStun, createTrustedProducer, commitH1002Shutdown,
  createD261Producer, prepareD261Use, commitD261Use, isMachineDisabled, stop, reset, loadState, replay, definitions: C };
