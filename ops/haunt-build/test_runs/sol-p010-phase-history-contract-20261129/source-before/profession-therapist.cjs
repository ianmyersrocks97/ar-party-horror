'use strict';

const fs = require('node:fs');
const path = require('node:path');
const Campaign = require('./campaign-lifecycle.cjs');

const DATA = JSON.parse(fs.readFileSync(path.join(__dirname, 'profession-therapist.json'), 'utf8').replace(/^\uFEFF/, ''));
const SOURCE_HASH = DATA.source.rowSha256;
const plans = new WeakMap();
const consumed = new WeakSet();
const epochs = new WeakMap();
const fail = message => { throw new Error(message); };
const own = (value, key) => Object.prototype.hasOwnProperty.call(value, key);
const plain = value => Boolean(value && typeof value === 'object' && !Array.isArray(value) && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null));
const clone = value => JSON.parse(JSON.stringify(value));
const keys = value => Object.keys(value).sort().join(',');

function identifier(value, label) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_.:-]{1,160}$/.test(value)) fail(`Invalid ${label}`);
  return value;
}
function now(rt) {
  if (typeof rt?.now !== 'function') fail('Runtime clock is required');
  const value = rt.now();
  if (!Number.isSafeInteger(value) || value < 0) fail('Invalid runtime clock');
  return value;
}
function campaignRef(rt) {
  const state = rt?.state;
  if (!plain(state)) fail('Runtime state must be a plain serializable object');
  let extension = null, direct = null;
  if (state.extensions !== undefined) {
    if (!plain(state.extensions)) fail('Malformed runtime extensions');
    if (own(state.extensions, 'campaign')) {
      if (!plain(state.extensions.campaign)) fail('Malformed attached campaign');
      extension = { parent: state.extensions, key: 'campaign', campaign: state.extensions.campaign, path: 'extensions.campaign' };
    }
  }
  if (own(state, 'campaign')) {
    if (!plain(state.campaign)) fail('Malformed attached campaign');
    direct = { parent: state, key: 'campaign', campaign: state.campaign, path: 'campaign' };
  }
  if (extension && direct) fail('Campaign must have one authoritative attachment');
  const ref = extension || direct;
  if (!ref) fail('An attached authoritative campaign is required');
  Campaign.validateCampaign(ref.campaign);
  return ref;
}
function stateRoom(rt) {
  const s = rt.state;
  const aliases = [s.roomId, s.physicalRoomId, rt.room?.roomId, rt.room?.id].filter(value => value !== undefined);
  if (aliases.some(value => typeof value !== 'string' || !value)) fail('Invalid runtime room alias');
  if (aliases.some(value => value !== aliases[0])) fail('Conflicting runtime room aliases');
  const value = aliases[0];
  if (typeof value !== 'string' || !value) fail('Physical room identity is required');
  return value;
}
function readLedger(rt, campaign) {
  const value = rt.state.professionTherapist;
  if (value === undefined) {
    const empty = { schema: DATA.schema, sourceHash: SOURCE_HASH, runId: campaign.runId, sourceHauntId: campaign.sourceHauntId, definitionId: campaign.definitionId, processed: [], entries: [] };
    validateLedger(empty, campaign);
    return empty;
  }
  validateLedger(value, campaign);
  return value;
}
function phaseBreatherRound(phaseId, runId) {
  if (phaseId === `${runId}:BREATHER_1`) return 1;
  if (phaseId === `${runId}:BREATHER_2`) return 2;
  return 0;
}
function receiptKey(runId, phaseId, sourceActorId) { return JSON.stringify([runId, phaseId, sourceActorId, 'profession-51']); }
function breatherPhase(runId, round) { return `${runId}:BREATHER_${round}`; }
function validateLedger(value, campaign) {
  if (!plain(value) || value.schema !== DATA.schema || value.sourceHash !== SOURCE_HASH || value.runId !== campaign.runId || value.sourceHauntId !== campaign.sourceHauntId || value.definitionId !== campaign.definitionId || !Array.isArray(value.processed) || !Array.isArray(value.entries) || keys(value) !== 'definitionId,entries,processed,runId,schema,sourceHash,sourceHauntId') fail('Invalid Therapist checkpoint ledger');
  const party = new Set(campaign.partyAtStart), processed = new Map(), seen = new Set();
  for (const marker of value.processed) {
    if (!plain(marker) || keys(marker) !== 'phaseId,roomId,sourceActorIds' || typeof marker.phaseId !== 'string' || typeof marker.roomId !== 'string' || !marker.roomId || !Array.isArray(marker.sourceActorIds)) fail('Invalid Therapist processed-entry marker');
    const round = phaseBreatherRound(marker.phaseId, campaign.runId);
    if (!round || round > 2 || (campaign.completedRounds?.length || 0) < round || new Set(marker.sourceActorIds).size !== marker.sourceActorIds.length) fail('Therapist processed marker is not a completed breather');
    for (const actorId of marker.sourceActorIds) { identifier(actorId, 'processed source id'); if (!party.has(actorId)) fail('Therapist processed source is outside campaign party'); }
    if (processed.has(marker.phaseId)) fail('Duplicate Therapist processed-entry marker');
    processed.set(marker.phaseId, marker);
  }
  const processedRounds = Math.min(2, campaign.completedRounds?.length || 0);
  for (let round = 1; round <= processedRounds; round++) if (!processed.has(breatherPhase(campaign.runId, round))) fail('Accepted breather is missing its processed-entry marker');
  const phaseReceipts = new Map();
  for (const entry of value.entries) {
    if (!plain(entry) || keys(entry) !== 'entryKey,phaseId,recipients,roomId,sanity,sourceActorId,tier') fail('Invalid Therapist entry receipt');
    identifier(entry.sourceActorId, 'Therapist actor id'); identifier(entry.roomId, 'receipt room id');
    const round = phaseBreatherRound(entry.phaseId, campaign.runId);
    if (!round || round > 2 || (campaign.completedRounds?.length || 0) < round) fail('Therapist receipt is ahead of campaign phase');
    if (![1, 2].includes(entry.tier) || entry.sanity !== (entry.tier === 1 ? 10 : 20) || entry.entryKey !== receiptKey(campaign.runId, entry.phaseId, entry.sourceActorId)) fail('Therapist receipt does not match its source tier');
    if (!party.has(entry.sourceActorId)) fail('Therapist source is outside campaign party');
    const marker = processed.get(entry.phaseId);
    if (!marker?.sourceActorIds.includes(entry.sourceActorId)) fail('Therapist receipt has no matching processed-entry marker');
    if (marker.roomId !== entry.roomId) fail('Therapist receipt room disagrees with its processed-entry marker');
    if (!Array.isArray(entry.recipients) || !entry.recipients.length) fail('Invalid Therapist receipt recipients');
    const recipientIds = new Set();
    for (const recipient of entry.recipients) {
      if (!plain(recipient) || keys(recipient) !== 'after,before,id') fail('Invalid Therapist recipient receipt');
      identifier(recipient.id, 'recipient id');
      if (!party.has(recipient.id)) fail('Therapist recipient is outside campaign party');
      if (recipientIds.has(recipient.id) || !Number.isFinite(recipient.before) || recipient.before < 0 || recipient.before > 100 || !Number.isFinite(recipient.after) || recipient.after !== Math.min(100, recipient.before + entry.sanity)) fail('Invalid Therapist Sanity result');
      recipientIds.add(recipient.id);
    }
    if (!recipientIds.has(entry.sourceActorId)) fail('Therapist source actor is not in the room receipt');
    const recipientOrder = entry.recipients.map(recipient => recipient.id);
    if (recipientOrder.some((id, index) => index > 0 && recipientOrder[index - 1].localeCompare(id) >= 0)) fail('Therapist receipt recipients are not in canonical order');
    let phase = phaseReceipts.get(entry.phaseId);
    if (!phase) {
      phase = { roomId: entry.roomId, recipientIds: recipientOrder, lastSanity: new Map(), lastSourceActorId: null };
      phaseReceipts.set(entry.phaseId, phase);
    } else {
      if (phase.roomId !== entry.roomId) fail('Therapist source receipts disagree on their accepted room');
      if (phase.recipientIds.length !== recipientOrder.length || phase.recipientIds.some((id, index) => id !== recipientOrder[index])) fail('Therapist source receipts disagree on their accepted recipient set');
      if (phase.lastSourceActorId.localeCompare(entry.sourceActorId) >= 0) fail('Therapist source receipts are not in canonical order');
    }
    for (const recipient of entry.recipients) {
      if (phase.lastSanity.has(recipient.id) && recipient.before !== phase.lastSanity.get(recipient.id)) fail('Therapist source pulse Sanity sequence is incoherent');
      phase.lastSanity.set(recipient.id, recipient.after);
    }
    phase.lastSourceActorId = entry.sourceActorId;
    if (seen.has(entry.entryKey)) fail('Duplicate Therapist breather receipt');
    seen.add(entry.entryKey);
  }
  for (const marker of value.processed) {
    const markedSources = new Set(marker.sourceActorIds), entrySources = new Set(value.entries.filter(entry => entry.phaseId === marker.phaseId).map(entry => entry.sourceActorId));
    if (markedSources.size !== entrySources.size || [...markedSources].some(actorId => !entrySources.has(actorId))) fail('Therapist processed marker does not match its source receipts');
  }
  if (campaign.mode === 'DEV_FINALE' && (value.entries.length || value.processed.length)) fail('DEV finale cannot contain campaign breather receipts');
  return true;
}
function captureRefs(rt, ref) {
  const state = rt.state, players = state.players;
  if (!plain(players)) fail('Runtime player map is required');
  return {
    state, room: rt.room, players, playerRefs: new Map(Object.entries(players)),
    campaignParent: ref.parent, campaignKey: ref.key, campaignPath: ref.path, campaign: ref.campaign,
    ledger: state.professionTherapist, ledgerJson: state.professionTherapist === undefined ? null : JSON.stringify(state.professionTherapist),
    stateJson: JSON.stringify(state), roomJson: rt.room === undefined ? null : JSON.stringify(rt.room),
    epoch: epochs.get(rt) || 0
  };
}
function assertCaptured(rt, captured) {
  if (rt.state !== captured.state || rt.room !== captured.room || rt.state?.players !== captured.players) fail('Therapist runtime identity changed during callback');
  const players = Object.entries(captured.players);
  if (players.length !== captured.playerRefs.size || players.some(([id, player]) => captured.playerRefs.get(id) !== player)) fail('Therapist participant identity changed during callback');
  const current = campaignRef(rt);
  if (current.parent !== captured.campaignParent || current.key !== captured.campaignKey || current.path !== captured.campaignPath || current.campaign !== captured.campaign) fail('Therapist campaign identity changed during callback');
  if (rt.state.professionTherapist !== captured.ledger || (captured.ledger === undefined ? null : JSON.stringify(captured.ledger)) !== captured.ledgerJson) fail('Therapist ledger changed during callback');
  if (JSON.stringify(rt.state) !== captured.stateJson || (rt.room === undefined ? null : JSON.stringify(rt.room)) !== captured.roomJson) fail('Therapist runtime values changed during callback');
  if ((epochs.get(rt) || 0) !== captured.epoch) fail('Therapist plan was reset during callback');
}
function validateState(rt, candidate = rt?.state?.professionTherapist) {
  const ref = campaignRef(rt);
  if (candidate === undefined) {
    if (ref.campaign.mode !== 'DEV_FINALE' && (ref.campaign.completedRounds?.length || 0) > 0) fail('Accepted breather is missing its processed-entry marker');
    return true;
  }
  return validateLedger(candidate, ref.campaign);
}
function setup(rt) {
  const ref = campaignRef(rt), state = rt.state;
  if (state.professionTherapist === undefined) {
    if (!Object.isExtensible(state)) fail('Runtime state cannot initialize Therapist ledger');
    const initial = { schema: DATA.schema, sourceHash: SOURCE_HASH, runId: ref.campaign.runId, sourceHauntId: ref.campaign.sourceHauntId, definitionId: ref.campaign.definitionId, processed: [], entries: [] };
    validateLedger(initial, ref.campaign);
    state.professionTherapist = initial;
  } else validateLedger(state.professionTherapist, ref.campaign);
  epochs.set(rt, (epochs.get(rt) || 0) + 1);
  return true;
}
function reset(rt) {
  if (!rt?.state) return false;
  const existing = rt.state.professionTherapist;
  if (existing !== undefined) {
    const ref = campaignRef(rt);
    if (existing.runId === ref.campaign.runId) {
      validateLedger(existing, ref.campaign);
    } else {
      if (ref.campaign.phase !== 'PREP' || ref.campaign.completedRounds.length !== 0) fail('Therapist budget can reset only at a genuinely new PREP run');
      const descriptor = Object.getOwnPropertyDescriptor(rt.state, 'professionTherapist');
      if (!descriptor?.writable) fail('Therapist ledger cannot be reset in this runtime state');
      rt.state.professionTherapist = { schema: DATA.schema, sourceHash: SOURCE_HASH, runId: ref.campaign.runId, sourceHauntId: ref.campaign.sourceHauntId, definitionId: ref.campaign.definitionId, processed: [], entries: [] };
    }
  }
  epochs.set(rt, (epochs.get(rt) || 0) + 1);
  return true;
}
function physicalRoster(rt, campaign, roomId) {
  if (!Array.isArray(campaign.partyAtStart) || campaign.partyAtStart.some(id => typeof id !== 'string')) fail('Invalid campaign party roster');
  const party = new Set(campaign.partyAtStart), players = rt.state.players;
  if (!plain(players)) fail('Runtime player map is required');
  const present = [];
  for (const actorId of [...party].sort()) {
    const player = players[actorId];
    if (!player) continue;
    if (player.id !== actorId || typeof player.connected !== 'boolean') fail('Malformed campaign participant presence');
    if (!player.connected) continue;
    if (player.roomId !== undefined && (typeof player.roomId !== 'string' || !player.roomId) || player.physicalRoomId !== undefined && (typeof player.physicalRoomId !== 'string' || !player.physicalRoomId)) fail('Invalid participant room alias');
    if (player.roomId !== undefined && player.physicalRoomId !== undefined && player.roomId !== player.physicalRoomId) fail('Conflicting participant room aliases');
    const playerRoom = player.roomId ?? player.physicalRoomId ?? stateRoom(rt);
    if (typeof playerRoom !== 'string' || !playerRoom) fail('Invalid participant room alias');
    if (playerRoom !== roomId) continue;
    if (!Number.isFinite(player.health) || player.health < 0 || !Number.isFinite(player.sanity) || player.sanity < 0 || player.sanity > 100) fail('Invalid participant Health or Sanity');
    present.push({ id: actorId, roomId: playerRoom, health: player.health, sanity: player.sanity, connected: player.connected, classId: player.classId ?? null, professionTier: player.professionTier ?? null });
  }
  return present;
}
function runtimeFingerprint(rt, ref, present) {
  let stateJson;
  try { stateJson = JSON.stringify(rt.state); } catch { fail('Runtime state must be serializable'); }
  if (stateJson === undefined) fail('Runtime state must be serializable');
  return JSON.stringify({ stateJson, room: stateRoom(rt), refPath: ref.path, runId: ref.campaign.runId, present });
}
function pulseEntries(rt, campaign, phaseId, roomId, present, ledger) {
  const therapists = present.filter(player => player.classId === 'profession-51' && [1, 2].includes(player.professionTier)).sort((a, b) => a.id.localeCompare(b.id));
  const existing = new Set(ledger.entries.map(entry => entry.entryKey));
  const sanity = new Map(present.map(player => [player.id, player.sanity]));
  const recipients = present.map(player => player.id).sort((a, b) => a.localeCompare(b));
  const entries = [];
  for (const source of therapists) {
    const entryKey = receiptKey(campaign.runId, phaseId, source.id);
    if (existing.has(entryKey)) fail('Therapist entry was already processed');
    const delta = source.professionTier === 1 ? 10 : 20;
    const recipientRows = recipients.map(id => {
      const before = sanity.get(id), after = Math.min(100, before + delta);
      sanity.set(id, after);
      return { id, before, after };
    });
    entries.push({ entryKey, phaseId, sourceActorId: source.id, tier: source.professionTier, sanity: delta, roomId, recipients: recipientRows });
  }
  return entries;
}
function prepareBreatherEntry(rt, { reporter, evidence, at } = {}) {
  const ref = campaignRef(rt), campaign = ref.campaign, state = rt.state;
  const captured = captureRefs(rt, ref);
  if (state.lifecycle !== 'RUNNING') fail('Therapist breather entry requires a running campaign runtime');
  if (!['R1', 'R2'].includes(campaign.phase) || campaign.mode === 'DEV_FINALE') fail('Only an accepted R1/R2 completion can enter a breather');
  const sampledAt = now(rt);
  assertCaptured(rt, captured);
  if (at !== undefined && at !== sampledAt) fail('Therapist transition time must come from the runtime clock');
  const roomId = stateRoom(rt), priorLedger = readLedger(rt, campaign);
  const present = physicalRoster(rt, campaign, roomId);
  const phase = campaign.phase === 'R1' ? 'BREATHER_1' : 'BREATHER_2';
  const expectedRounds = campaign.completedRounds.length + 1;
  const before = runtimeFingerprint(rt, ref, present);
  // This calls Campaign's opaque WeakMap-backed reporter authority and predicate.
  const nextCampaign = Campaign.reportPhaseOutcome(campaign, reporter, evidence, sampledAt);
  assertCaptured(rt, captured);
  Campaign.validateCampaign(nextCampaign);
  if (runtimeFingerprint(rt, ref, physicalRoster(rt, campaign, roomId)) !== before) fail('Therapist reporter changed live runtime state');
  if (nextCampaign.runId !== campaign.runId || nextCampaign.definitionId !== campaign.definitionId || nextCampaign.sourceHauntId !== campaign.sourceHauntId || nextCampaign.hostActorId !== campaign.hostActorId || JSON.stringify(nextCampaign.partyAtStart) !== JSON.stringify(campaign.partyAtStart) || nextCampaign.phase !== phase || nextCampaign.phaseId !== `${campaign.runId}:${phase}` || nextCampaign.completedRounds.length !== expectedRounds || nextCampaign.completedRounds.at(-1)?.round !== expectedRounds) fail('Trusted reporter did not produce the matching breather entry');
  const entries = pulseEntries(rt, campaign, nextCampaign.phaseId, roomId, present, priorLedger);
  const marker = { phaseId: nextCampaign.phaseId, roomId, sourceActorIds: entries.map(entry => entry.sourceActorId).sort((a, b) => a.localeCompare(b)) };
  const token = Object.freeze(Object.create(null));
  plans.set(token, {
    rt, state, ref, campaign, campaignJson: JSON.stringify(campaign), nextCampaign: clone(nextCampaign),
    roomId, present: clone(present), beforeFingerprint: before, entries: clone(entries), priorLedger: clone(priorLedger),
    expectedStateLedger: state.professionTherapist === undefined ? null : JSON.stringify(state.professionTherapist),
    marker, captured, preparedAt: sampledAt, epoch: captured.epoch
  });
  return Object.freeze({ ready: true, phaseId: nextCampaign.phaseId, therapistSources: entries.length, plan: token });
}
function writableDataProperty(object, key) {
  const descriptor = Object.getOwnPropertyDescriptor(object, key);
  return Boolean(descriptor && Object.prototype.hasOwnProperty.call(descriptor, 'value') && descriptor.writable === true);
}
function commitBreatherEntry(rt, token) {
  const auth = plans.get(token);
  if (!auth || auth.rt !== rt || auth.state !== rt.state || consumed.has(token)) fail('Invalid, foreign, or consumed Therapist plan');
  if ((epochs.get(rt) || 0) !== auth.epoch) fail('Therapist plan was reset');
  assertCaptured(rt, auth.captured);
  const ref = campaignRef(rt);
  if (ref.path !== auth.ref.path || ref.parent !== auth.ref.parent || ref.key !== auth.ref.key || ref.campaign !== auth.campaign || JSON.stringify(ref.campaign) !== auth.campaignJson) fail('Live campaign changed after Therapist planning');
  const sampledAt = now(rt);
  assertCaptured(rt, auth.captured);
  if (sampledAt < auth.preparedAt) fail('Runtime clock moved backwards after Therapist planning');
  if (rt.state.lifecycle !== 'RUNNING' || stateRoom(rt) !== auth.roomId) fail('Therapist runtime or room changed after planning');
  const present = physicalRoster(rt, ref.campaign, auth.roomId);
  if (runtimeFingerprint(rt, ref, present) !== auth.beforeFingerprint) fail('Therapist participants or runtime state changed after planning');
  const ledgerNow = rt.state.professionTherapist;
  if ((ledgerNow === undefined ? null : JSON.stringify(ledgerNow)) !== auth.expectedStateLedger) fail('Therapist ledger changed after planning');
  Campaign.validateCampaign(auth.nextCampaign);
  const holder = auth.ref.parent;
  if (!writableDataProperty(holder, auth.ref.key)) fail('Attached campaign field is not writable');
  const hasLedger = own(rt.state, 'professionTherapist');
  if (hasLedger ? !writableDataProperty(rt.state, 'professionTherapist') : !Object.isExtensible(rt.state)) fail('Therapist ledger field is not writable');
  const playerStates = new Map();
  const initialSanity = new Map(auth.present.map(player => [player.id, player.sanity]));
  for (const entry of auth.entries) for (const recipient of entry.recipients) {
    const player = rt.state.players[recipient.id];
    if (!plain(player) || !writableDataProperty(player, 'sanity') || player.sanity !== initialSanity.get(recipient.id)) fail('Therapist recipient Sanity is no longer writable/current');
    playerStates.set(recipient.id, player.sanity);
  }
  const ledger = clone(ledgerNow ?? { schema: DATA.schema, sourceHash: SOURCE_HASH, runId: auth.campaign.runId, sourceHauntId: auth.campaign.sourceHauntId, definitionId: auth.campaign.definitionId, processed: [], entries: [] });
  if (ledger.processed.some(marker => marker.phaseId === auth.marker.phaseId)) fail('Therapist breather entry was already processed');
  ledger.processed.push(clone(auth.marker));
  ledger.entries.push(...clone(auth.entries));
  validateLedger(ledger, auth.nextCampaign);
  const oldCampaign = auth.ref.campaign, oldLedger = ledgerNow;
  assertCaptured(rt, auth.captured);
  try {
    holder[auth.ref.key] = clone(auth.nextCampaign);
    for (const entry of auth.entries) for (const recipient of entry.recipients) rt.state.players[recipient.id].sanity = recipient.after;
    rt.state.professionTherapist = ledger;
    consumed.add(token);
  } catch (error) {
    try { holder[auth.ref.key] = oldCampaign; } catch {}
    for (const [recipientId, sanity] of playerStates) { try { rt.state.players[recipientId].sanity = sanity; } catch {} }
    try { if (hasLedger) rt.state.professionTherapist = oldLedger; else delete rt.state.professionTherapist; } catch {}
    throw error;
  }
  return { accepted: true, phaseId: auth.nextCampaign.phaseId, sourceCount: auth.entries.length, entryKeys: auth.entries.map(entry => entry.entryKey), changedPlayers: [...new Set(auth.entries.flatMap(entry => entry.recipients.map(recipient => recipient.id)))].length };
}
function applyBreatherEntry(rt, input) {
  return commitBreatherEntry(rt, prepareBreatherEntry(rt, input).plan);
}
function snapshot(rt, actorId) {
  identifier(actorId, 'snapshot actor id');
  if (!rt?.state?.players?.[actorId]) fail('Unknown snapshot player');
  const ref = campaignRef(rt), ledger = readLedger(rt, ref.campaign);
  const ownEntries = ledger.entries.filter(entry => entry.sourceActorId === actorId).map(entry => ({ phaseId: entry.phaseId, tier: entry.tier, sanity: entry.sanity, recipients: entry.recipients.length }));
  return { professionId: 'profession-51', availableTiers: [], sourceId: DATA.source.rowSha256, ownBreatherEntries: ownEntries };
}
function validateDefinition(data = DATA) {
  if (!plain(data) || data.professionId !== 'profession-51' || data.source?.rowSha256 !== SOURCE_HASH || data.availableTiers?.length !== 0 || data.tiers?.find(t => t.tier === 1)?.sanity !== 10 || data.tiers?.find(t => t.tier === 2)?.sanity !== 20 || data.tiers?.find(t => t.tier === 3)?.status !== 'PENDING_CALM_CONSUMER_AND_COMPOSITION_REVIEW') fail('Therapist definition does not match the bounded source contract');
  return true;
}

module.exports = {
  DATA, validateDefinition, setup, reset, validateState,
  prepareBreatherEntry, commitBreatherEntry, applyBreatherEntry, snapshot
};
