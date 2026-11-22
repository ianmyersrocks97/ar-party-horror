'use strict';

const C = require('./robot-haunt-definitions.json');
const entries = new Map(C.scenarios.map(x => [x.id, x]));
const fixtureById = new Map(C.devFixtures.map(x => [x.fixtureId, x]));
// Phase boundary is object identity, not an index into the capped event log or a timestamp.
const phaseProvenance = new WeakMap();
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
  if (id === 'finale:H10-02') {
    // Preserve the playable shell and exact blockers; no inferred call, timer, or overlap is accepted.
    rt.state.extensions ||= {};
    rt.state.extensions.robotHaunts = {
      schema: 'robot-haunt-state/1', id, status: 'BLOCKED_SOURCE_PARAMETERS', fixtureId: fixture.fixtureId,
      roomId: fixture.roomId, seed: options.seed ?? 0, startedAt: rt.now(), participants: participants.map(p => p.id),
      evidence: [], shutdownWindowId: null, blockers: [
        'Third-call lore and authenticated call sequence are unspecified.',
        'Vent-cut duration and required overlap with Android arrival are unspecified.',
        'Proof capture and core-pull overlap duration is unspecified.',
        'Segment schedule is draft only (45 seconds is not accepted as a runtime parameter).'
      ]
    };
    rt.state.objective.roles = { ...d.roles };
    log(rt, 'source-blocked', null, { scenarioId: id });
    return true;
  }
  const state = {
    schema: 'robot-haunt-state/1', id, status: 'AWAIT_STUN',
    fixtureId: fixture.fixtureId, roomId: fixture.roomId, seed: options.seed ?? 0, startedAt: rt.now(),
    participants: participants.map(p => p.id), mode: participants.length === 1 ? 'SOLO_DECLARED' : 'PARTY',
    bossHpSourceValue: participants.length === 1 ? d.bossHp.solo : d.bossHp.party, evidence: [], stunActors: [], fellAt: null, coreWordId: null,
    coreHold: null, coreHoldMs: 0, coreRemoved: false, defuseMs: 0, lastTickAt: rt.now(),
    finishReceipt: null, blockers: id === 'finale:H10-03' ? ['The source requires a 3-second core hold while down, but the shared locked stun lasts 2 seconds; cross-fall carry/extension is unspecified.'] : []
  };
  phaseProvenance.set(state, { eventsBefore: new WeakSet(rt.state.events || []), damageBefore: new WeakSet(rt.state.effects.damageWindow || []) });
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

function reportStun(rt, sourceEventIds) {
  if (rt.state.lifecycle !== 'RUNNING') fail('H10 stun evidence is accepted only while the runtime is RUNNING');
  const s = laneState(rt);
  if (!s || !['finale:H10-01', 'finale:H10-03'].includes(s.id) || s.status !== 'AWAIT_STUN') fail('H10 stun phase is not active');
  if (!Array.isArray(sourceEventIds) || !sourceEventIds.length || sourceEventIds.some(x => typeof x !== 'string')) fail('Stun requires actual runtime event IDs');
  const now = rt.now(), e = damageEvidence(rt, now, s);
  // Runtime events do not currently carry event IDs; authenticate by exact actor/time/damage tuple
  // and current runtime rolling damage evidence, preserving the event objects in the receipt.
  const selected = e.events.filter(x => sourceEventIds.includes(`${x.type}:${x.actor}:${x.at}:${x.damage ?? ''}`));
  const selectedDamage = selected.reduce((n, x) => n + x.damage, 0);
  if (e.total < 50 || selectedDamage < 50 || rt.state.effects.suppressionUntil <= now) fail('Source-defined 50 damage in five seconds and active runtime suppression are required');
  if (!selected.length || selected.length !== sourceEventIds.length) fail('Stun evidence must name existing runtime hit events');
  if (s.id === 'finale:H10-03' && new Set(selected.map(x => x.actor)).size < 2) fail('H10-03 requires at least two distinct stunners');
  s.stunActors = [...new Set(selected.map(x => x.actor))];
  s.evidence.push({ kind: 'runtime-stun', at: now, eventKeys: selected.map(x => `${x.type}:${x.actor}:${x.at}:${x.damage ?? ''}`), damage: e.total, actors: s.stunActors });
  s.fellAt = now;
  s.status = s.id === 'finale:H10-01' ? 'READY_TO_DEFUSE' : 'CORE_PENDING';
  rt.state.objective.robotHaunt.status = s.status;
  log(rt, 'boss-fell', null, { actors: s.stunActors, damage: e.total, suppressionUntil: rt.state.effects.suppressionUntil });
  return { ok: true, status: s.status };
}

function reportH1002Evidence(rt, actorId, input) {
  if (rt.state.lifecycle !== 'RUNNING') fail('H10-02 evidence is accepted only while the runtime is RUNNING');
  const s = laneState(rt);
  if (!s || s.id !== 'finale:H10-02' || s.status !== 'BLOCKED_SOURCE_PARAMETERS') fail('H10-02 evidence phase is not active');
  if (!input || typeof input.eventId !== 'string' || !input.eventId) fail('H10-02 requires a runtime evidence event ID');
  const event = (rt.state.events || []).find(e => e.eventId === input.eventId && e.actor === actorId &&
    ['android-final-call', 'robot-vent-power-cut', 'robot-proof-core-pull'].includes(e.type));
  if (!event) fail('No authenticated runtime H10-02 evidence event matches this actor and event ID');
  const actor = rt.state.players[actorId];
  if (!connected(actor) || !alive(actor) || !Number.isFinite(event.at) || event.at < s.startedAt || event.at > rt.now()) fail('Evidence actor must be living, connected, and event time must be within this phase');
  const kind = ({ 'android-final-call': 'call', 'robot-vent-power-cut': 'vent', 'robot-proof-core-pull': 'proof' })[event.type];
  const roleKey = ({ call: 'call-bait', vent: 'vent-cut', proof: 'proof-capture' })[kind];
  const roleNode = rt.state.objective.roles[roleKey];
  if (event.nodeRole !== roleNode || actor.nodeRole !== roleNode) fail(`H10-02 ${kind} evidence must be produced at its named role`);
  if (kind === 'call' && (event.ordinal !== 3 || typeof event.callId !== 'string' || !event.callId || event.mimicCopyConfirmed !== true)) fail('Third-call evidence must include ordinal, call ID, and confirmed mimic copy');
  if (kind === 'vent' && (event.powerCut !== true || event.androidArrived !== true)) fail('Vent evidence must confirm power cut as the Android arrives');
  if (kind === 'proof' && (!['PHOTO', 'SOUND'].includes(event.captureType) || event.volumeDown !== true || event.proofCaptured !== true || event.corePulled !== true || event.androidDown !== true)) fail('Proof evidence must confirm Volume DOWN photo/sound capture and core pull while the Android is down');
  if (typeof event.shutdownWindowId !== 'string' || !event.shutdownWindowId) fail('Evidence requires a shared source-handler shutdown window ID');
  const prior = s.evidence.find(x => x.kind === kind);
  if (prior) fail(`H10-02 ${kind} evidence was already recorded`);
  if (s.shutdownWindowId && s.shutdownWindowId !== event.shutdownWindowId) fail('Call, vent, and proof evidence must share one shutdown window');
  if (s.evidence.some(x => x.actor === actorId)) fail('Call, vent, and proof roles require distinct actors');
  s.shutdownWindowId = event.shutdownWindowId;
  s.evidence.push({ kind, actor: actorId, eventId: event.eventId, at: event.at, shutdownWindowId: event.shutdownWindowId, simulated: event.simulated === true });
  log(rt, 'h10-02-evidence', actorId, { kind, eventId: event.eventId, shutdownWindowId: event.shutdownWindowId, simulated: event.simulated === true });
  // Facts are consumed and preserved, but missing call lore/overlap duration means they cannot
  // authorize shutdown, core removal, defuse, or a win.
  return { ok: true, status: s.status, recorded: kind, blockers: s.blockers.slice() };
}

function action(rt, actorId, actionName, payload) {
  if (rt.state.lifecycle !== 'RUNNING') fail('H10 actions are accepted only while the runtime is RUNNING');
  const s = laneState(rt);
  if (!s || s.status === 'STOPPED' || s.status === 'COMPLETE') fail('No active H10 action phase');
  const actor = rt.state.players[actorId];
  if (!connected(actor) || !alive(actor)) fail('A connected living actor is required');
  if (s.id === 'finale:H10-02' && actionName === 'report-evidence') return reportH1002Evidence(rt, actorId, payload);
  if (s.id === 'finale:H10-02') fail('Unsupported H10-02 action; only authenticated runtime evidence can be recorded');
  if (s.id === 'finale:H10-03' && actionName === 'report-stun') return reportStun(rt, payload?.sourceEventIds);
  if (s.id === 'finale:H10-01' && actionName === 'report-stun') return reportStun(rt, payload?.sourceEventIds);
  if (s.id === 'finale:H10-03' && actionName === 'remove-core-word') {
    if (s.status !== 'CORE_PENDING') fail('The mech must first be stunned by qualifying runtime damage');
    if (s.stunActors.includes(actorId)) fail('Core remover must be distinct from both stunners');
    const fixture = fixtureById.get(s.fixtureId);
    if (!payload || payload.coreWordId !== fixture.devCoreWordId) fail('Use the explicit simulated DEV fixture core-word evidence');
    const h = rt.state.objective.holds?.[actorId];
    if (!h || h.role !== 'core-word' || !holdValid(rt, h, 'core-word')) fail('A current core-word hold is required at the named node');
    const watcher = holdsFor(rt, 'watcher').find(x => x.actor !== actorId && holdValid(rt, x, 'watcher'));
    if (!watcher) fail('A distinct watcher must hold the named anchor during core removal');
    if ([...s.stunActors, actorId].includes(watcher.actor)) fail('Watcher must be distinct from stunners and core remover');
    s.coreWordId = fixture.devCoreWordId;
    s.coreHold = {
      actor: actorId, holdId: h.holdId, seq: h.seq, startedAt: rt.now(), lastSampleAt: rt.now(), elapsed: 0,
      watcherActor: watcher.actor, watcherHoldId: watcher.holdId, watcherSeq: watcher.seq
    };
    s.lastTickAt = rt.now();
    s.status = 'CORE_HOLD';
    log(rt, 'core-hold-start', actorId, { fixtureEvidence: fixture.devCoreWordId, holdId: h.holdId, seq: h.seq, watcher: watcher.actor });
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
  if (!s || !Number.isFinite(now) || now < s.lastTickAt) return;
  if (s.status === 'STOPPED' || s.status === 'COMPLETE' || s.status === 'BLOCKED_SOURCE_PARAMETERS') return;
  if (s.status === 'CORE_HOLD' && s.coreHold) {
    const h = rt.state.objective.holds?.[s.coreHold.actor];
    const watcher = rt.state.objective.holds?.[s.coreHold.watcherActor];
    const held = h && h.role === 'core-word' && h.holdId === s.coreHold.holdId && h.seq === s.coreHold.seq && holdValid(rt, h, 'core-word', now) &&
      watcher && watcher.actor === s.coreHold.watcherActor && watcher.holdId === s.coreHold.watcherHoldId && watcher.seq === s.coreHold.watcherSeq &&
      watcher.role === 'watcher' && holdValid(rt, watcher, 'watcher', now) && watcher.actor !== s.coreHold.actor &&
      !s.stunActors.includes(s.coreHold.actor) && !s.stunActors.includes(watcher.actor) && now < rt.state.effects.suppressionUntil;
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
      const sampleStart = Math.max(previous, s.fellAt, ...holds.map(h => h.startedAt));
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
  const s = laneState(rt);
  if (!s || !hold || typeof hold.holdId !== 'string' || !Number.isSafeInteger(hold.seq)) return false;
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
  rt.state.objective.holds = {};
  log(rt, 'stop', actorId);
  return true;
}

function reset(rt) {
  if (rt.state.lifecycle !== 'RUNNING') return false;
  if (!rt.state.extensions) return false;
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

module.exports = { owns, start, tick, confirm, action, reportStun, reportH1002Evidence, stop, reset, loadState, replay, definitions: C };
