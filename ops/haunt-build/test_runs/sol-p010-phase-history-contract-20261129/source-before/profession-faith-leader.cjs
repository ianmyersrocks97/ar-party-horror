'use strict';

// P010: isolated Faith Leader Pastoral Care mechanic. Runtime, registry,
// checkpoint and phone consumers are intentionally owned by the root lane.
const fs = require('node:fs');
const path = require('node:path');
const C = require('./catalog.cjs');
const Room = require('../contract.cjs');
const Web = require('./web-haunts.cjs');
const DATA = JSON.parse(fs.readFileSync(path.join(__dirname, 'profession-faith-leader.json'), 'utf8').replace(/^\uFEFF/, ''));
const TOKENS = new WeakMap();
const RUNTIMES = new WeakMap();
const RESET_EPOCH = new WeakMap();
const epoch = rt => RESET_EPOCH.get(rt) || 0;
const STATE_KEY = 'professionFaithLeader';
const ROLE_PREFIX = 'pastoral-care:';
const HOLD_MS = 3000;
const LEASE_MS = 1500;
const fail = message => { throw new Error(message); };
const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const record = x => !!x && typeof x === 'object' && !Array.isArray(x);
const text = x => typeof x === 'string' && x.length > 0 && x.length <= 160;
const safeTime = x => Number.isSafeInteger(x) && x >= 0;
const clone = x => JSON.parse(JSON.stringify(x));
const tierDelta = Object.freeze({ 1: 10, 2: 20, 3: 30 });
const LEDGER_KEYS = 'generation,phaseId,receipts,roomId,scenarioId,stateId,version';
const RECEIPT_KEYS = 'actorId,clearedType,commandId,completedAt,holdId,sanityAfter,sanityBefore,sanityRestored,seq,sourceDelta,targetId,tier';
const keysAre = (x, expected) => record(x) && Object.keys(x).sort().join(',') === expected.split(',').sort().join(',');

function definitionValid() {
  const source = DATA.source?.rows?.find(row => row.line === 1081);
  const expected = '73bf77df239d2fbfea5aff8e7aacf4df99920006356dd4f676f34efb941bb7ae';
  if (DATA.professionId !== 'profession-91' || DATA.sourceStatus !== 'USER_LOCKED_2026-11-10'
    || !source || source.rowSha256 !== expected || DATA.implementedTierFacts?.length !== 3) fail('Invalid Faith Leader source data');
  for (let i = 0; i < 3; i++) {
    const row = DATA.implementedTierFacts[i];
    if (!row || row.tier !== i + 1 || row.ability !== 'Pastoral Care' || row.holdMs !== HOLD_MS
      || row.sanityDelta !== tierDelta[i + 1] || (i === 2 ? JSON.stringify(row.clearOne) !== '["fear","curse"]' : row.clearOne !== null)) fail('Invalid Faith Leader tier source parameters');
  }
  if (DATA.availableTiers?.length !== 0) fail('P010 tiers must remain gated until consumers are wired');
  return true;
}
definitionValid();

function phaseIdentity(state) {
  const ext = record(state.extensions) && own(state.extensions, 'campaign');
  const legacy = own(state, 'campaign');
  if (ext) {
    const campaign = state.extensions.campaign;
    if (!record(campaign) || !text(campaign.runId) || !text(campaign.phaseId)) return null;
    return { runId: campaign.runId, phaseId: campaign.phaseId };
  }
  if (!text(state.id)) return null;
  if (legacy) {
    const campaign = state.campaign;
    if (!record(campaign) || !text(campaign.runId)) return null;
    const phaseId = state.phaseId === undefined ? campaign.phaseId : state.phaseId;
    return text(phaseId) ? { runId: campaign.runId, phaseId } : null;
  }
  const phaseId = state.phaseId === undefined ? state.id : state.phaseId;
  if (!text(phaseId)) return null;
  return { runId: text(state.hauntId) ? state.hauntId : state.id, phaseId };
}

function context(rt, requireRunning = false) {
  const state = rt?.state, room = rt?.room;
  if (!record(state) || requireRunning && state.lifecycle !== 'RUNNING' || !text(state.id)
    || !text(state.scenarioId) || !Number.isSafeInteger(state.generation) || state.generation < 1
    || !record(room) || !text(room.roomId) || room.roomId !== state.roomId
    || state.frameId !== room.frameId
    || state.physicalRoomId !== undefined && state.physicalRoomId !== room.roomId
    || !Number.isSafeInteger(room.revision) || room.revision < 0
    || state.roomRevision !== undefined && state.roomRevision !== room.revision) return null;
  const base = Room.layouts.find(layout => layout.roomId === room.roomId);
  if (!base) return null;
  try { Room.validateRoom(room, base); } catch { return null; }
  const phase = phaseIdentity(state);
  if (!phase) return null;
  return { state, room, stateId: state.id, scenarioId: state.scenarioId, generation: state.generation,
    roomId: room.roomId, frameId: room.frameId, roomRevision: room.revision, ...phase };
}

function finiteNow(rt) {
  const value = rt?.now?.();
  return safeTime(value) ? value : null;
}

function anchorFor(rt, player) {
  if (!text(player?.nodeRole) || !C.roles.includes(player.nodeRole)) return null;
  const resolved = Room.resolvePlacement(rt.room, player.nodeRole);
  if (!resolved?.ok || resolved.roomId !== rt.room.roomId || resolved.frameId !== rt.room.frameId
    || !Array.isArray(resolved.position) || resolved.position.length !== 3 || !resolved.position.every(Number.isFinite)) return null;
  return { role: player.nodeRole, roomId: resolved.roomId, frameId: resolved.frameId, position: resolved.position.slice() };
}

function sameAnchor(a, b) {
  return !!a && !!b && a.roomId === b.roomId && a.frameId === b.frameId
    && a.position.length === b.position.length && a.position.every((x, i) => x === b.position[i]);
}

function eligibleActor(rt, actorId) {
  const actor = rt.state.players?.[actorId];
  if (!actor || actor.id !== actorId || actor.connected !== true || !Number.isFinite(actor.health) || actor.health <= 0
    || actor.classId !== DATA.professionId || !Number.isSafeInteger(actor.professionTier) || !tierDelta[actor.professionTier]) fail('Connected living Faith Leader with selected tier required');
  const web = rt.state.extensions?.webHaunts;
  if (Web.owns(rt.state.scenarioId)) {
    if (!record(web) || web.scenarioId !== rt.state.scenarioId || web.status !== 'ACTIVE'
      || web.participants?.[actorId]?.status !== 'FREE') fail('Faith Leader must be free in the active Web encounter');
  } else if (record(web) && web.status === 'ACTIVE' && web.scenarioId === rt.state.scenarioId) {
    if (web.participants?.[actorId]?.status !== 'FREE') fail('Faith Leader must be free in the active encounter');
  }
  const anchor = anchorFor(rt, actor);
  if (!anchor || actor.roomId !== undefined && actor.roomId !== rt.room.roomId
    || actor.physicalRoomId !== undefined && actor.physicalRoomId !== rt.room.roomId) fail('Faith Leader must be at a valid room anchor');
  return { actor, anchor, tier: actor.professionTier };
}

function eligibleTarget(rt, targetId, actorId) {
  const target = rt.state.players?.[targetId];
  if (!text(targetId) || targetId === actorId || !target || target.id !== targetId || target.connected !== true) fail('Connected teammate required');
  if (target.roomId !== undefined && target.roomId !== rt.room.roomId
    || target.physicalRoomId !== undefined && target.physicalRoomId !== rt.room.roomId) fail('Teammate is outside this physical room');
  const anchor = anchorFor(rt, target);
  if (!anchor) fail('Teammate must resolve to a valid room anchor');
  return { target, anchor };
}

function roleFor(targetId) { return `${ROLE_PREFIX}${targetId}`; }

function holdFor(rt, actorId, targetId, holdId, seq, startAt) {
  const hold = rt.state.objective?.holds?.[actorId];
  if (!hold || hold.actor !== actorId || hold.role !== roleFor(targetId) || hold.holdId !== holdId || hold.seq !== seq
    || !safeTime(hold.startedAt) || hold.startedAt !== startAt || !safeTime(hold.lastAt)
    || hold.lastAt < hold.startedAt) return null;
  return hold;
}

function captureAuthority(rt, actorId, targetId, hold = null) {
  const state = rt?.state, room = rt?.room;
  if (!record(state) || !record(room)) return null;
  const phase = phaseIdentity(state);
  if (!phase) return null;
  const players = state.players, objective = state.objective, holds = objective?.holds;
  return { rt, state, room, players, objective, holds,
    actor: players?.[actorId], target: players?.[targetId], hold,
    actorId, targetId, stateId: state.id, scenarioId: state.scenarioId, generation: state.generation,
    lifecycle: state.lifecycle, roomId: state.roomId, physicalRoomId: state.physicalRoomId,
    stateFrameId: state.frameId, roomFrameId: room.frameId, roomRevision: room.revision,
    stateRoomRevision: state.roomRevision, runId: phase.runId, phaseId: phase.phaseId };
}

function authorityMatches(saved, rt, { requireHold = false } = {}) {
  if (!saved || saved.rt !== rt || rt?.state !== saved.state || rt?.room !== saved.room) return false;
  const state = rt.state, room = rt.room;
  const phase = phaseIdentity(state);
  return state.players === saved.players && state.objective === saved.objective
    && state.objective?.holds === saved.holds
    && state.id === saved.stateId && state.scenarioId === saved.scenarioId && state.generation === saved.generation
    && state.lifecycle === saved.lifecycle && state.roomId === saved.roomId
    && state.physicalRoomId === saved.physicalRoomId && state.frameId === saved.stateFrameId
    && room.frameId === saved.roomFrameId && room.revision === saved.roomRevision
    && state.roomRevision === saved.stateRoomRevision && room.roomId === saved.roomId
    && phase?.runId === saved.runId && phase?.phaseId === saved.phaseId
    && state.players?.[saved.actorId] === saved.actor && state.players?.[saved.targetId] === saved.target
    && (!requireHold || state.objective?.holds?.[saved.actorId] === saved.hold);
}

function leaseFresh(auth, now, hold) {
  if (!safeTime(now) || now < auth.lastObservedAt || now - auth.lastObservedAt >= LEASE_MS
    || !safeTime(hold.lastAt) || hold.lastAt > now || hold.lastAt < auth.lastAt
    || hold.lastAt - auth.lastAt >= LEASE_MS || now - hold.lastAt >= LEASE_MS) return false;
  return true;
}

function commandId(ctx, actorId, targetId, holdId, seq) {
  return JSON.stringify([ctx.stateId, ctx.generation, actorId, targetId, holdId, seq]);
}

function emptyLedger(ctx) {
  return { version: 1, stateId: ctx.stateId, scenarioId: ctx.scenarioId, generation: ctx.generation,
    roomId: ctx.roomId, phaseId: ctx.phaseId, receipts: [] };
}

function validateLedger(value, ctx, savedAt) {
  if (!safeTime(savedAt) || !keysAre(value, LEDGER_KEYS) || value.version !== 1 || value.stateId !== ctx.stateId
    || value.scenarioId !== ctx.scenarioId || value.generation !== ctx.generation || value.roomId !== ctx.roomId
    || value.phaseId !== ctx.phaseId || !Array.isArray(value.receipts)) return false;
  const ids = new Set();
  for (const receipt of value.receipts) {
    if (!keysAre(receipt, RECEIPT_KEYS) || !text(receipt.actorId) || !text(receipt.targetId) || receipt.actorId === receipt.targetId
      || !text(receipt.holdId) || !Number.isSafeInteger(receipt.seq) || receipt.seq < 1
      || !Number.isSafeInteger(receipt.tier) || !tierDelta[receipt.tier] || receipt.sourceDelta !== tierDelta[receipt.tier]
      || !safeTime(receipt.completedAt) || receipt.completedAt > savedAt
      || !Number.isFinite(receipt.sanityBefore) || receipt.sanityBefore < 0 || receipt.sanityBefore > 100
      || !Number.isFinite(receipt.sanityAfter) || receipt.sanityAfter !== Math.min(100, receipt.sanityBefore + receipt.sourceDelta)
      || !Number.isFinite(receipt.sanityRestored) || receipt.sanityRestored !== receipt.sanityAfter - receipt.sanityBefore
      || ![null, 'fear', 'curse'].includes(receipt.clearedType) || receipt.tier !== 3 && receipt.clearedType !== null
      // This composite contains several individually bounded IDs; real UUIDs
      // already produce 161 characters. Validate its exact canonical value.
      || receipt.commandId !== commandId(ctx, receipt.actorId, receipt.targetId, receipt.holdId, receipt.seq)
      || ids.has(receipt.commandId) || !ctx.state.players?.[receipt.actorId] || !ctx.state.players?.[receipt.targetId]) return false;
    ids.add(receipt.commandId);
  }
  return true;
}

function validateState(rt, value = rt?.state?.[STATE_KEY], savedAt) {
  const ctx = context(rt, false);
  if (!ctx) return false;
  if (value === undefined) return true;
  const time = savedAt === undefined ? finiteNow(rt) : savedAt;
  return validateLedger(value, ctx, time);
}

function setup(rt) {
  const stateRef = rt?.state, roomRef = rt?.room;
  if (!stateRef || !record(stateRef.players)) return false;
  if (Object.values(stateRef.players || {}).every(p => p?.classId !== DATA.professionId)) return true;
  const ctx = context(rt, true);
  if (!ctx || rt.state !== stateRef || rt.room !== roomRef) return false;
  if (stateRef[STATE_KEY] === undefined) stateRef[STATE_KEY] = emptyLedger(ctx);
  return validateLedger(stateRef[STATE_KEY], ctx, Number.MAX_SAFE_INTEGER);
}

function attempts(rt) {
  let current = RUNTIMES.get(rt);
  if (!current) { current = { byActor: new Map(), byCommand: new Map(), all: new Set(), lapsed: new Set() }; RUNTIMES.set(rt, current); }
  return current;
}

// A lapsed gesture identity stays dead until reset: begin() cannot resume it.
function invalidate(auth) { if (!auth) return; auth.invalidated = true; if (!auth.completed) RUNTIMES.get(auth.rt)?.lapsed.add(auth.commandId); }

function clearAttempt(auth) {
  if (!auth) return;
  const current = RUNTIMES.get(auth.rt);
  if (!current) return;
  current.all.delete(auth);
  if (current.byActor.get(auth.actorId) === auth) current.byActor.delete(auth.actorId);
  if (current.byCommand.get(auth.commandId) === auth) current.byCommand.delete(auth.commandId);
}

function matches(auth, rt, now = null, recordObservation = true) {
  if (!auth || auth.invalidated || auth.rt !== rt
    || epoch(rt) !== auth.resetVersion
    || !authorityMatches(auth.authority, rt, { requireHold: !auth.completed })) return false;
  const ctx = context(rt, true);
  if (!ctx || ctx.stateId !== auth.ctx.stateId || ctx.scenarioId !== auth.ctx.scenarioId
    || ctx.generation !== auth.ctx.generation || ctx.roomId !== auth.ctx.roomId || ctx.frameId !== auth.ctx.frameId
    || ctx.roomRevision !== auth.ctx.roomRevision || ctx.runId !== auth.ctx.runId || ctx.phaseId !== auth.ctx.phaseId) return false;
  let actor, target;
  try { actor = eligibleActor(rt, auth.actorId); target = eligibleTarget(rt, auth.targetId, auth.actorId); } catch { return false; }
  if (rt.state.players?.[auth.actorId] !== auth.actor || rt.state.players?.[auth.targetId] !== auth.target
    || actor.tier !== auth.tier || auth.actor.nodeRole !== auth.actorNodeRole || auth.target.nodeRole !== auth.targetNodeRole
    || !sameAnchor(actor.anchor, auth.anchor) || !sameAnchor(target.anchor, auth.anchor)) return false;
  const hold = holdFor(rt, auth.actorId, auth.targetId, auth.holdId, auth.seq, auth.startedAt);
  if (hold !== auth.hold || hold.nodeRole !== auth.holdNodeRole || hold.lastAt < auth.lastAt
    || hold.lastAt - auth.lastAt >= LEASE_MS) return false;
  if (now !== null) {
    if (!leaseFresh(auth, now, hold) || !Number.isSafeInteger(hold.lastAt + LEASE_MS)) return false;
    if (recordObservation) auth.lastObservedAt = now;
  }
  if (recordObservation) auth.lastAt = hold.lastAt;
  return true;
}

function revokeInvalidAttempts(rt) {
  for (const auth of [...(RUNTIMES.get(rt)?.all || [])]) {
    if (!matches(auth, rt, null, false)) { invalidate(auth); clearAttempt(auth); }
  }
}

function begin(rt, { actorId, targetId, holdId, seq } = {}) {
  try {
    const resetVersion = epoch(rt);
    const stateRef = rt?.state, roomRef = rt?.room;
    if (!record(stateRef) || stateRef.lifecycle !== 'RUNNING' || typeof rt.now !== 'function') fail('Pastoral Care requires a running session and clock');
    const beforeClock = captureAuthority(rt, actorId, targetId);
    if (!beforeClock) fail('Invalid Pastoral Care start context');
    let startedNow;
    startedNow = finiteNow(rt);
    if (startedNow === null || epoch(rt) !== resetVersion || !authorityMatches(beforeClock, rt)) fail('Invalid Pastoral Care start clock/context');
    const ctx = context(rt, true);
    if (!ctx || rt.state !== stateRef || rt.room !== roomRef) fail('Invalid Pastoral Care context');
    const { actor, anchor, tier } = eligibleActor(rt, actorId);
    const { target, anchor: targetAnchor } = eligibleTarget(rt, targetId, actorId);
    if (!sameAnchor(anchor, targetAnchor)) fail('Pastoral Care target must share the Faith Leader current anchor');
    if (!text(holdId) || !Number.isSafeInteger(seq) || seq < 1) fail('Native hold identity is required');
    const hold = rt.state.objective?.holds?.[actorId];
    if (!hold || hold.actor !== actorId || hold.role !== roleFor(targetId) || hold.holdId !== holdId || hold.seq !== seq
      || hold.nodeRole !== actor.nodeRole
      || !safeTime(hold.startedAt) || !safeTime(hold.lastAt) || hold.startedAt > hold.lastAt || hold.lastAt > startedNow
      || startedNow - hold.lastAt >= LEASE_MS
      || !Number.isSafeInteger(hold.startedAt + HOLD_MS) || !Number.isSafeInteger(hold.lastAt + LEASE_MS)) fail('Matching live teammate hold required');
    const id = commandId(ctx, actorId, targetId, holdId, seq);
    const ledger = rt.state[STATE_KEY];
    if (ledger !== undefined && (!validateLedger(ledger, ctx, startedNow) || ledger.receipts.some(x => x.commandId === id))) fail('Invalid state or already completed Pastoral Care hold');
    const store = attempts(rt), existing = store.byCommand.get(id);
    if (store.lapsed.has(id)) fail('Pastoral Care hold lapsed; start a new hold');
    if (existing && matches(existing, rt, startedNow)) return existing.token;
    if (existing) { invalidate(existing); clearAttempt(existing); fail('Pastoral Care hold lapsed; start a new hold'); }
    const prior = store.byActor.get(actorId);
    if (prior) { invalidate(prior); clearAttempt(prior); }
    const token = Object.freeze(Object.create(null));
    const authority = captureAuthority(rt, actorId, targetId, hold);
    if (!authority) fail('Invalid Pastoral Care authority');
    const auth = { rt, state: stateRef, room: roomRef, ctx, authority, actorId, targetId, actor, target, tier, anchor,
      hold, holdId, seq, holdNodeRole: hold.nodeRole, actorNodeRole: actor.nodeRole, targetNodeRole: target.nodeRole,
      startedAt: hold.startedAt, lastAt: hold.lastAt, lastObservedAt: startedNow,
      commandId: id, resetVersion, invalidated: false, token, completed: null };
    TOKENS.set(token, auth);
    store.byActor.set(actorId, auth);
    store.byCommand.set(id, auth);
    store.all.add(auth);
    return token;
  } catch (error) {
    // A rejected call cannot revive a gesture that crossed an invalid boundary.
    // Check the whole pending predicate without consuming an observation.
    revokeInvalidAttempts(rt);
    throw error;
  }
}

function observe(rt, token) {
  const auth = token && TOKENS.get(token);
  if (!auth || auth.completed || !authorityMatches(auth.authority, rt, { requireHold: true })) { invalidate(auth); clearAttempt(auth); return false; }
  let now;
  try { now = finiteNow(rt); }
  catch (error) {
    if (!matches(auth, rt, null, false)) { invalidate(auth); clearAttempt(auth); }
    throw error;
  }
  if (now === null || !authorityMatches(auth.authority, rt, { requireHold: true }) || !matches(auth, rt, now)) {
    invalidate(auth); clearAttempt(auth); return false;
  }
  return true;
}

function interrupt(rt, participantId, reason = 'interrupted') {
  if (!text(participantId)) return 0;
  const store = RUNTIMES.get(rt);
  if (!store) return 0;
  let count = 0;
  for (const auth of [...store.all]) if (auth.actorId === participantId || auth.targetId === participantId) {
    invalidate(auth); clearAttempt(auth); auth.interruptReason = String(reason).slice(0, 80); count++;
  }
  return count;
}

function explicitRoomMatches(status, ctx) {
  const values = [];
  if (status.roomId !== undefined && status.roomId !== null) values.push(status.roomId);
  if (status.physicalRoomId !== undefined && status.physicalRoomId !== null) values.push(status.physicalRoomId);
  if (status.metadata && status.metadata.roomId !== undefined && status.metadata.roomId !== null) values.push(status.metadata.roomId);
  if (!values.length) return true;
  return values.every(value => typeof value === 'string' && value === ctx.roomId
    && (ctx.state.physicalRoomId === undefined || ctx.state.physicalRoomId === value));
}

function currentClearCandidate(ctx, targetId, now) {
  const stores = [ctx.state.worldEffects, ctx.state.statusCleanseItems];
  for (const container of stores) {
    const statuses = container?.statuses;
    if (!Array.isArray(statuses)) continue;
    for (let index = 0; index < statuses.length; index++) {
      const status = statuses[index];
      if (!record(status) || status.subjectType !== 'player' || status.subjectId !== targetId
        || !['fear', 'curse'].includes(status.type) || status.phaseId !== undefined && status.phaseId !== ctx.phaseId
        || status.expiresAt !== undefined && (!safeTime(status.expiresAt) || now >= status.expiresAt)
        || !explicitRoomMatches(status, ctx)) continue;
      return { container, statuses, index, status, store: container === ctx.state.worldEffects ? 'worldEffects' : 'statusCleanseItems' };
    }
  }
  return null;
}

function writableData(object, key, allowMissing = false) {
  if (!record(object)) return false;
  const d = Object.getOwnPropertyDescriptor(object, key);
  if (!d) return allowMissing && Object.isExtensible(object);
  return own(d, 'value') && d.writable === true;
}

function response(receipt, duplicate = false) {
  return { committed: !duplicate, duplicate, receipt: clone(receipt),
    event: { type: 'pastoral-care-completed', actorId: receipt.actorId, targetId: receipt.targetId,
      data: { commandId: receipt.commandId, tier: receipt.tier, sourceDelta: receipt.sourceDelta,
        sanityRestored: receipt.sanityRestored, clearedType: receipt.clearedType } } };
}

function confirm(rt, token) {
  const auth = token && TOKENS.get(token);
  if (!auth || auth.rt !== rt || auth.invalidated) return false;
  if (auth.completed) {
    if (epoch(rt) !== auth.resetVersion || !authorityMatches(auth.authority, rt)) {
      invalidate(auth);
      return false;
    }
    return response(auth.completed.receipt, true);
  }
  if (!authorityMatches(auth.authority, rt, { requireHold: true })) { invalidate(auth); clearAttempt(auth); return false; }
  let commitAt;
  try { commitAt = finiteNow(rt); }
  catch (error) {
    if (!matches(auth, rt, null, false)) { invalidate(auth); clearAttempt(auth); }
    throw error;
  }
  if (commitAt === null || !authorityMatches(auth.authority, rt, { requireHold: true }) || !matches(auth, rt, commitAt)) { invalidate(auth); clearAttempt(auth); return false; }
  if (commitAt < auth.startedAt + HOLD_MS) return false;
  const hold = auth.hold;
  if (commitAt >= hold.lastAt + LEASE_MS) { invalidate(auth); clearAttempt(auth); return false; }

  // No callback is invoked from here through the atomic writes. Status selection
  // is intentionally live at completion, so arrivals/expiry during the hold
  // do not bind a stale status snapshot from begin().
  const ctx = context(rt, true);
  if (!ctx || !matches(auth, rt, commitAt)) { invalidate(auth); clearAttempt(auth); return false; }
  const ledgerCurrent = rt.state[STATE_KEY];
  if (ledgerCurrent !== undefined && !validateLedger(ledgerCurrent, ctx, commitAt)) { invalidate(auth); clearAttempt(auth); return false; }
  const priorReceipt = ledgerCurrent?.receipts.find(x => x.commandId === auth.commandId);
  if (priorReceipt) {
    auth.completed = response(priorReceipt, true);
    clearAttempt(auth);
    return clone(auth.completed);
  }

  const recipient = auth.target;
  if (!Number.isFinite(recipient.sanity) || recipient.sanity < 0 || recipient.sanity > 100
    || !writableData(recipient, 'sanity')) { invalidate(auth); clearAttempt(auth); return false; }
  const sourceDelta = tierDelta[auth.tier], sanityBefore = recipient.sanity;
  const sanityAfter = Math.min(100, sanityBefore + sourceDelta);
  const candidate = auth.tier === 3 ? currentClearCandidate(ctx, auth.targetId, commitAt) : null;
  let nextStatuses = null;
  if (candidate) {
    if (!writableData(candidate.container, 'statuses') || candidate.container.statuses !== candidate.statuses
      || candidate.statuses[candidate.index] !== candidate.status) { invalidate(auth); clearAttempt(auth); return false; }
    nextStatuses = candidate.statuses.filter((_, index) => index !== candidate.index);
  }
  const currentLedger = ledgerCurrent === undefined ? emptyLedger(ctx) : clone(ledgerCurrent);
  const receipt = {
    commandId: auth.commandId, actorId: auth.actorId, targetId: auth.targetId, holdId: auth.holdId, seq: auth.seq,
    tier: auth.tier, sourceDelta, sanityBefore, sanityAfter, sanityRestored: sanityAfter - sanityBefore,
    clearedType: candidate?.status.type || null, completedAt: commitAt
  };
  currentLedger.receipts.push(receipt);
  if (!validateLedger(currentLedger, ctx, commitAt) || !writableData(rt.state, STATE_KEY, true)) { invalidate(auth); clearAttempt(auth); return false; }
  if (candidate && !writableData(candidate.container, 'statuses')) { invalidate(auth); clearAttempt(auth); return false; }

  const oldSanity = recipient.sanity;
  const oldLedger = Object.getOwnPropertyDescriptor(rt.state, STATE_KEY);
  const oldStatuses = candidate ? Object.getOwnPropertyDescriptor(candidate.container, 'statuses') : null;
  try {
    recipient.sanity = sanityAfter;
    if (candidate) candidate.container.statuses = nextStatuses;
    rt.state[STATE_KEY] = currentLedger;
  } catch {
    recipient.sanity = oldSanity;
    if (candidate && oldStatuses) Object.defineProperty(candidate.container, 'statuses', oldStatuses);
    if (oldLedger) Object.defineProperty(rt.state, STATE_KEY, oldLedger);
    else delete rt.state[STATE_KEY];
    invalidate(auth); clearAttempt(auth); return false;
  }
  auth.completed = response(receipt, false);
  clearAttempt(auth);
  return clone(auth.completed);
}

function snapshot(rt, viewerId) {
  const empty = { available: false, availableTiers: [], results: [] };
  const ctx = context(rt, false), viewer = rt?.state?.players?.[viewerId];
  if (!ctx || !viewer || viewer.id !== viewerId) return empty;
  const ledger = rt.state[STATE_KEY];
  if (!ledger || !validateLedger(ledger, ctx, Number.MAX_SAFE_INTEGER)) return empty;
  const results = ledger.receipts.filter(x => x.actorId === viewerId || x.targetId === viewerId).map(x => ({
    commandId: x.commandId, actorId: x.actorId, targetId: x.targetId, tier: x.tier,
    sanityRestored: x.sanityRestored, clearedType: x.clearedType, completedAt: x.completedAt
  }));
  return { available: false, availableTiers: [], results };
}

function reset(rt) {
  // Even the first begin must notice a reset during its external clock call.
  RESET_EPOCH.set(rt, epoch(rt) + 1);
  const store = RUNTIMES.get(rt);
  if (store) {
    for (const auth of store.all) invalidate(auth);
    store.all.clear(); store.byActor.clear(); store.byCommand.clear(); store.lapsed.clear();
  }
  return true;
}

module.exports = { DATA, definitionValid, setup, begin, observe, interrupt, confirm, snapshot, validateState, reset };
