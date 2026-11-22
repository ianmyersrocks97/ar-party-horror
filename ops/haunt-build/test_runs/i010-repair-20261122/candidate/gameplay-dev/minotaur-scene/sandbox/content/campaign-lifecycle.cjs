'use strict';

const Definitions = require('./campaign-definitions.json');
const byId = new Map(Definitions.definitions.map(d => [d.id, d]));
const phaseIndex = new Map(Definitions.phases.map((p, i) => [p, i]));
const reporterAuth = new WeakMap();
const clone = value => JSON.parse(JSON.stringify(value));
const fail = message => { throw new Error(message); };
const integer = (v, name, min = 0, max = Number.MAX_SAFE_INTEGER) => {
  if (!Number.isSafeInteger(v) || v < min || v > max) fail(`Invalid ${name}`);
  return v;
};
const id = (v, name) => {
  if (typeof v !== 'string' || !/^[A-Za-z0-9_.:-]{1,120}$/.test(v)) fail(`Invalid ${name}`);
  return v;
};
const assertJson = (v, seen = new Set()) => {
  if (v === null || typeof v === 'string' || typeof v === 'boolean') return;
  if (typeof v === 'number') { if (!Number.isFinite(v)) fail('Non-finite value in campaign state'); return; }
  if (typeof v !== 'object' || seen.has(v)) fail('Non-JSON value in campaign state');
  seen.add(v);
  if (Array.isArray(v)) v.forEach(x => assertJson(x, seen));
  else {
    if (Object.getPrototypeOf(v) !== Object.prototype && Object.getPrototypeOf(v) !== null) fail('Non-plain object in campaign state');
    for (const [key, value] of Object.entries(v)) { if (value === undefined) fail(`Undefined campaign field: ${key}`); assertJson(value, seen); }
  }
  seen.delete(v);
};
const jsonCopy = (v, name) => {
  try { assertJson(v); } catch { fail(`Invalid ${name}`); }
  let encoded;
  try { encoded = JSON.stringify(v); } catch { fail(`Invalid ${name}`); }
  if (encoded === undefined) fail(`Invalid ${name}`);
  return JSON.parse(encoded);
};

function definitionFor(definitionId) {
  const definition = byId.get(definitionId);
  if (!definition) fail('Unknown campaign definition');
  return definition;
}

function createCampaign(definitionId, mode, options = {}) {
  const d = definitionFor(definitionId);
  if (!['PROGRESSIVE', 'ONE_SHOT', 'DEV_FINALE'].includes(mode)) fail('Unknown campaign mode');
  const runId = id(options.runId, 'run id');
  const hostActorId = id(options.hostActorId, 'host actor id');
  const layoutId = id(options.layoutId || 'unspecified-layout', 'layout id');
  if (!Array.isArray(options.partyAtStart) || !options.partyAtStart.length) fail('Campaign needs a starting party');
  const partyAtStart = options.partyAtStart.map((x, i) => id(x, `party member ${i + 1}`));
  if (new Set(partyAtStart).size !== partyAtStart.length || !partyAtStart.includes(hostActorId)) fail('Invalid starting party');
  const seed = integer(options.seed, 'seed', 0, 0xffffffff);
  const now = integer(options.now, 'time');
  const dev = mode === 'DEV_FINALE';
  const phase = dev ? 'DEV_FINALE' : 'PREP';
  const round = dev ? 3 : null;
  return {
    schema: 'haunt-campaign/1', runId, definitionId, sourceHauntId: d.sourceHauntId,
    sourceHauntName: d.sourceHauntName, mode, phase, phaseId: `${runId}:${phase}`, round,
    roundKey: dev ? `${runId}:DEV_FINALE` : null,
    hostActorId, layoutId, partyAtStart, createdAt: now, phaseStartedAt: now,
    completedRounds: [], pendingOutcome: null,
    seed, rngState: seed || 0x6d2b79f5,
    perHauntState: jsonCopy(options.initialPerHauntState ?? {}, 'per-haunt state'),
    perRoundState: { roundKey: null, effects: {}, windows: {}, flags: {} },
    temporaryEffects: [], processedReceiptIds: [], debriefReceipt: null,
    completionKind: dev ? 'DEV_FINALE' : null,
    simulated: dev, failure: null
  };
}

function cloneCampaign(state) {
  validateCampaign(state);
  return clone(state);
}

function validateCampaign(s) {
  if (!s || typeof s !== 'object' || Array.isArray(s) || s.schema !== 'haunt-campaign/1') fail('Invalid campaign snapshot schema');
  const definition = definitionFor(s.definitionId);
  const expectedKeys = ['schema','runId','definitionId','sourceHauntId','sourceHauntName','mode','phase','phaseId','round','roundKey','hostActorId','layoutId','partyAtStart','createdAt','phaseStartedAt','completedRounds','pendingOutcome','seed','rngState','perHauntState','perRoundState','temporaryEffects','processedReceiptIds','debriefReceipt','completionKind','simulated','failure'].sort();
  if (Object.keys(s).sort().join('|') !== expectedKeys.join('|')) fail('Campaign snapshot has unknown or missing fields');
  if (s.sourceHauntId !== definition.sourceHauntId || s.sourceHauntName !== definition.sourceHauntName) fail('Campaign source identity mismatch');
  id(s.runId, 'run id'); id(s.hostActorId, 'host actor id'); id(s.layoutId, 'layout id');
  if (!['PROGRESSIVE', 'ONE_SHOT', 'DEV_FINALE'].includes(s.mode)) fail('Invalid campaign mode');
  if (!phaseIndex.has(s.phase)) fail('Invalid campaign phase');
  id(s.phaseId, 'phase id');
  if (s.phaseId !== `${s.runId}:${s.phase}`) fail('Campaign phase id does not match run and phase');
  integer(s.createdAt, 'created time'); integer(s.phaseStartedAt, 'phase start time');
  integer(s.seed, 'seed', 0, 0xffffffff); integer(s.rngState, 'random state', 0, 0xffffffff);
  if (!Array.isArray(s.partyAtStart) || !s.partyAtStart.length || s.partyAtStart.some(x => typeof x !== 'string') || new Set(s.partyAtStart).size !== s.partyAtStart.length || !s.partyAtStart.includes(s.hostActorId)) fail('Invalid campaign party');
  if (!Array.isArray(s.completedRounds) || !Array.isArray(s.processedReceiptIds) || !Array.isArray(s.temporaryEffects)) fail('Invalid campaign lists');
  if (!s.perHauntState || typeof s.perHauntState !== 'object' || Array.isArray(s.perHauntState) || !s.perRoundState || typeof s.perRoundState !== 'object') fail('Invalid campaign counters');
  if (s.pendingOutcome !== null && (typeof s.pendingOutcome !== 'object' || Array.isArray(s.pendingOutcome))) fail('Invalid pending outcome');
  if (s.debriefReceipt !== null && (typeof s.debriefReceipt !== 'object' || Array.isArray(s.debriefReceipt))) fail('Invalid Debrief receipt');
  if (s.mode === 'DEV_FINALE' && (s.phase !== 'DEV_FINALE' && s.phase !== 'COMPLETE' || s.completedRounds.length || s.debriefReceipt)) fail('DEV finale cannot become a full campaign');
  const rounds = s.completedRounds.map(r => r?.round);
  if (rounds.some((r, i) => r !== i + 1) || rounds.length > 3) fail('Invalid completed-round order');
  for (let i = 0; i < rounds.length; i++) {
    const row = s.completedRounds[i], round = i + 1, key = `R${round}`;
    if (!row || Object.keys(row).sort().join('|') !== ['round','roundKey','completedAt','sourceHashes'].sort().join('|')) fail('Invalid completed-round record');
    if (row.roundKey !== `${s.runId}:${key}`) fail('Completed-round identity mismatch');
    integer(row.completedAt, 'round completion time');
    if (!Array.isArray(row.sourceHashes) || JSON.stringify(row.sourceHashes) !== JSON.stringify(definition.roundSourceRefs[key])) fail('Completed-round source hashes do not match definition');
  }
  if (s.mode !== 'DEV_FINALE') {
    const countAtPhase = { PREP: 0, R1: 0, BREATHER_1: 1, R2: 1, BREATHER_2: 2, R3: 2, DEBRIEF: 3, COMPLETE: 3 };
    if (Object.hasOwn(countAtPhase, s.phase) && rounds.length !== countAtPhase[s.phase]) fail('Campaign phase does not match completed rounds');
    if (s.phase === 'PREP' && s.round !== null || ['R1','BREATHER_1'].includes(s.phase) && s.round !== 1 || ['R2','BREATHER_2'].includes(s.phase) && s.round !== 2 || ['R3','DEBRIEF','COMPLETE'].includes(s.phase) && s.round !== 3) fail('Campaign round does not match phase');
    const activeRound = ['R1','BREATHER_1'].includes(s.phase) ? 1 : ['R2','BREATHER_2'].includes(s.phase) ? 2 : ['R3','DEBRIEF','COMPLETE'].includes(s.phase) ? 3 : null;
    if (activeRound !== null && s.roundKey !== `${s.runId}:R${activeRound}`) fail('Active round key does not match campaign phase');
    if (s.phase === 'PREP' && s.roundKey !== null) fail('Prep cannot have a round key');
  }
  if (s.debriefReceipt && (s.mode !== 'PROGRESSIVE' || s.phase !== 'COMPLETE' || s.completionKind === 'DEV_FINALE' || s.processedReceiptIds.filter(x => x === s.debriefReceipt.receiptId).length !== 1 || s.debriefReceipt.receiptId !== `${s.runId}:debrief` || JSON.stringify(s.debriefReceipt.completedRounds) !== JSON.stringify(s.completedRounds) || s.completedRounds.length !== 3)) fail('Invalid Debrief receipt');
  jsonCopy(s, 'campaign snapshot');
  return true;
}

function enterRound(s, round, now) {
  s.phase = `R${round}`; s.phaseId = `${s.runId}:R${round}`; s.round = round; s.roundKey = `${s.runId}:R${round}`; s.phaseStartedAt = now;
  s.pendingOutcome = null;
  s.perRoundState = { roundKey: s.roundKey, effects: {}, windows: {}, flags: {} };
}

function createPhaseReporter(definitionId, phase, predicate) {
  definitionFor(definitionId);
  if (!['PREP', 'R1', 'R2', 'R3', 'DEV_FINALE'].includes(phase) || typeof predicate !== 'function') fail('Invalid phase reporter');
  const capability = Object.freeze({});
  reporterAuth.set(capability, { definitionId, phase, predicate });
  return capability;
}

function reportPhaseOutcome(campaign, reporter, evidence, now) {
  const auth = reporterAuth.get(reporter);
  if (!auth) fail('A registered content-handler reporter is required');
  const s = cloneCampaign(campaign), d = definitionFor(s.definitionId);
  integer(now, 'time');
  if (auth.definitionId !== s.definitionId || auth.phase !== s.phase) fail('Handler does not own the active phase');
  if (s.mode === 'DEV_FINALE' && auth.phase !== 'DEV_FINALE') fail('DEV finale has no campaign rounds');
  if (s.mode !== 'DEV_FINALE' && auth.phase === 'DEV_FINALE') fail('Campaign is not a DEV finale');
  const safeEvidence = jsonCopy(evidence, 'handler evidence');
  if (auth.predicate(safeEvidence, clone(s)) !== true) fail('Source completion predicate was not satisfied');
  if (auth.phase === 'PREP') {
    enterRound(s, 1, now);
  } else if (auth.phase === 'DEV_FINALE') {
    s.phase = 'COMPLETE'; s.phaseId = `${s.runId}:COMPLETE`; s.round = 3; s.roundKey = null; s.phaseStartedAt = now;
    s.completionKind = 'DEV_FINALE'; s.simulated = true;
  } else {
    const round = Number(auth.phase.slice(1));
    const refs = d.roundSourceRefs[auth.phase];
    s.pendingOutcome = { round, outcome: 'COMPLETED', reportedAt: now };
    s.completedRounds.push({ round, roundKey: s.roundKey, completedAt: now, sourceHashes: clone(refs) });
    s.pendingOutcome = null;
    if (round < 3) { s.phase = `BREATHER_${round}`; s.phaseId = `${s.runId}:${s.phase}`; s.phaseStartedAt = now; }
    else { s.phase = 'DEBRIEF'; s.phaseId = `${s.runId}:DEBRIEF`; s.phaseStartedAt = now; }
  }
  validateCampaign(s);
  return s;
}

function advanceBreather(campaign, { actorId, now } = {}) {
  const s = cloneCampaign(campaign);
  integer(now, 'time');
  if (id(actorId, 'actor id') !== s.hostActorId) fail('Only the host can advance a breather');
  if (!['BREATHER_1', 'BREATHER_2'].includes(s.phase)) fail('No breather is active');
  const round = s.phase === 'BREATHER_1' ? 2 : 3;
  enterRound(s, round, now);
  validateCampaign(s);
  return s;
}

function commitDebrief(campaign, now) {
  const s = cloneCampaign(campaign);
  integer(now, 'time');
  if (s.phase === 'COMPLETE') return clone(s.debriefReceipt);
  if (s.phase !== 'DEBRIEF' || s.completedRounds.map(r => r.round).join(',') !== '1,2,3') fail('Only an ordered three-round campaign can reach Debrief');
  s.phase = 'COMPLETE'; s.phaseId = `${s.runId}:COMPLETE`; s.phaseStartedAt = now;
  const d = definitionFor(s.definitionId);
  if (s.mode === 'PROGRESSIVE' && d.progressionReceiptEligible) {
    const receiptId = `${s.runId}:debrief`;
    if (!s.processedReceiptIds.includes(receiptId)) s.processedReceiptIds.push(receiptId);
    s.debriefReceipt = {
      receiptId, runId: s.runId, definitionId: s.definitionId,
      sourceHauntId: s.sourceHauntId, sourceHauntName: s.sourceHauntName,
      eligibleProgressive: true, completedAt: now,
      completedRounds: clone(s.completedRounds),
      sourceHashes: [...new Map(s.completedRounds.flatMap(r => r.sourceHashes).map(x => [x.path, x])).values()],
      awards: { xp: null, earnedCurrency: null }, status: 'READY_FOR_PROFILE_ADAPTER'
    };
  }
  validateCampaign(s);
  return clone(s.debriefReceipt);
}

function finishDebrief(campaign, now) {
  const receipt = commitDebrief(campaign, now);
  const s = cloneCampaign(campaign);
  if (s.phase === 'DEBRIEF') {
    s.phase = 'COMPLETE'; s.phaseId = `${s.runId}:COMPLETE`; s.phaseStartedAt = now; s.debriefReceipt = receipt;
    if (receipt && !s.processedReceiptIds.includes(receipt.receiptId)) s.processedReceiptIds.push(receipt.receiptId);
  }
  validateCampaign(s);
  return s;
}

function allStop(campaign, actorId, now) {
  const s = cloneCampaign(campaign);
  integer(now, 'time');
  if (!s.partyAtStart.includes(id(actorId, 'actor id'))) fail('Only a campaign participant can stop the run');
  if (['COMPLETE', 'FAILED', 'STOPPED'].includes(s.phase)) fail('Campaign is already terminal');
  s.phase = 'STOPPED'; s.phaseId = `${s.runId}:STOPPED`; s.phaseStartedAt = now; s.pendingOutcome = null;
  s.temporaryEffects = []; s.perRoundState = { roundKey: null, effects: {}, windows: {}, flags: {} };
  s.completionKind = 'ALL_STOP'; s.debriefReceipt = null;
  validateCampaign(s);
  return s;
}

function failCampaign(campaign, reporter, evidence, now) {
  const auth = reporterAuth.get(reporter);
  if (!auth) fail('A registered content-handler reporter is required');
  const s = cloneCampaign(campaign);
  integer(now, 'time');
  if (auth.definitionId !== s.definitionId || auth.phase !== s.phase) fail('Handler does not own the active phase');
  const safe = jsonCopy(evidence, 'failure evidence');
  if (auth.predicate(safe, clone(s)) !== true) fail('Handler failure predicate was not satisfied');
  s.phase = 'FAILED'; s.phaseId = `${s.runId}:FAILED`; s.phaseStartedAt = now; s.pendingOutcome = null; s.failure = safe;
  s.temporaryEffects = []; s.perRoundState = { roundKey: null, effects: {}, windows: {}, flags: {} };
  s.completionKind = 'HANDLER_FAILURE'; s.debriefReceipt = null;
  validateCampaign(s);
  return s;
}

function nextRandom(campaign) {
  validateCampaign(campaign);
  campaign.rngState = (Math.imul(campaign.rngState, 1664525) + 1013904223) >>> 0;
  return campaign.rngState / 0x100000000;
}

function serializeCampaign(campaign) {
  validateCampaign(campaign);
  return JSON.stringify(campaign);
}

function restoreCampaign(raw) {
  const parsed = typeof raw === 'string' ? JSON.parse(raw) : jsonCopy(raw, 'campaign snapshot');
  validateCampaign(parsed);
  return clone(parsed);
}

function replayCampaign(initial, trace, reporters) {
  if (!Array.isArray(trace)) fail('Replay trace must be an array');
  let s = restoreCampaign(initial);
  for (const step of trace) {
    if (step.type === 'phase') s = reportPhaseOutcome(s, reporters?.[step.reporter], step.evidence, step.now);
    else if (step.type === 'breather') s = advanceBreather(s, { actorId: step.actorId, now: step.now });
    else if (step.type === 'debrief') s = finishDebrief(s, step.now);
    else if (step.type === 'stop') s = allStop(s, step.actorId, step.now);
    else fail('Unknown replay step');
  }
  return s;
}

module.exports = {
  definitions: Definitions.definitions, createCampaign, createPhaseReporter,
  reportPhaseOutcome, advanceBreather, commitDebrief, finishDebrief,
  allStop, failCampaign, nextRandom, serializeCampaign, restoreCampaign,
  replayCampaign, validateCampaign
};
