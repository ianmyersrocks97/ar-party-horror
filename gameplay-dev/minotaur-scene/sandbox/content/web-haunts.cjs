'use strict';

const Data = require('./web-haunt-definitions.json');
const Catalog = require('./catalog.cjs');
const Spatial = require('../contract.cjs');
const Queen = require('./queen-vent-runtime.cjs');
const scenarios = Data.scenarios;
const byId = new Map(scenarios.map(x => [x.id, x]));
const fixtures = new Map(Data.devFixtures.map(x => [x.fixtureId, x]));
const phaseReporterAuth = new WeakMap();
const owns = scenarioId => byId.has(scenarioId);
const scenarioFor = rt => byId.get(rt?.state?.scenarioId);
const webState = rt => rt?.state?.extensions?.webHaunts;
const failure = message => { throw new Error(message); };
const emit = (rt, type, actor, data = {}) => rt.event(type, actor, { ...data, simulated: true });
const finiteNow = now => { if (!Number.isSafeInteger(now) || now < 0) failure('Invalid simulation time'); return now; };
const player = (rt, actorId) => {
  const p = rt.state.players?.[actorId];
  if (!p || !p.connected) failure('Connected participant required');
  if (p.health <= 0) failure('Living participant required');
  return p;
};
const freePlayer = (rt, actorId) => {
  const p = player(rt, actorId);
  if (webState(rt).participants[actorId]?.status !== 'FREE') failure('Participant must be free');
  return p;
};
const sameHold = (a, b) => Boolean(a && b && a.actor === b.actor && a.holdId === b.holdId && a.seq === b.seq);
const held = (rt, role) => Object.values(rt.state.objective?.holds || {}).filter(h => h.role === role);

function fixtureFor(rt) {
  const o = webState(rt), f = fixtures.get(o?.fixtureId);
  if (!f || f.roomId !== rt.state.roomId) failure('No authoritative DEV H3 fixture matches this physical room');
  return f;
}

function validateFixture(rt, f, scenario) {
  const room = rt.room;
  if (f.fixtureOnly !== true || f.simulated !== true || typeof f.fixtureId !== 'string') failure('H3 source evidence and identities must come from an explicit simulated DEV fixture');
  if (!room || room.roomId !== f.roomId || rt.state.roomId !== f.roomId) failure('H3 fixture room does not match the active room');
  const graph = new Set((room.graph?.nodes || []).filter(n => !n.forbidden).map(n => n.id));
  const anchorByRole = new Map((room.anchors || []).map(a => [a.id, a]));
  for (const role of Object.values(scenario.roles)) {
    if (!Catalog.roles.includes(role) || !graph.has(role) || room.placements?.[role] !== role) failure(`H3 role is not a named usable graph anchor: ${role}`);
  }
  for (const role of Catalog.roles) {
    const expected = f.nodes?.[role], actual = anchorByRole.get(role)?.position;
    if (!Array.isArray(expected) || expected.length !== 3 || !Array.isArray(actual) || expected.some((v, i) => !Number.isFinite(v) || actual[i] !== v)) failure(`H3 fixture geometry does not match named anchor ${role}`);
  }
  if (!Array.isArray(f.evidenceInstances) || f.evidenceInstances.length !== scenario.evidenceCount) failure('H3 fixture must define exactly three evidence instances');
  for (const role of [f.initialMonsterNodeRole, f.nextMonsterNodeRole]) if (role != null && (!Catalog.roles.includes(role) || !graph.has(role) || !Array.isArray(f.nodes[role]))) failure(`H3 monster node is not a named usable graph anchor: ${role}`);
  const seen = new Set();
  for (const item of f.evidenceInstances) {
    if (!item || typeof item.id !== 'string' || seen.has(item.id) || item.roomId !== f.roomId || typeof item.evidenceKey !== 'string' || !Catalog.roles.includes(item.nodeRole)) failure('Invalid authoritative H3 evidence instance');
    seen.add(item.id);
    if (JSON.stringify(item.position) !== JSON.stringify(f.nodes[item.nodeRole]) || JSON.stringify(anchorByRole.get(item.nodeRole)?.position) !== JSON.stringify(item.position)) failure('Evidence instance is not at its authoritative named room anchor');
  }
  if (typeof f.takenActorId !== 'string' || !f.takenActorId || typeof f.trueName !== 'string' || !f.trueName || typeof f.initialMonsterNodeRole !== 'string' || !Catalog.roles.includes(f.initialMonsterNodeRole)) failure('H3 fixture is missing the authoritative identity or named monster node');
}

function start(rt) { return startForScope(rt, false); }
function startQueenVent(rt) {
  if (rt.state.scenarioId !== 'H3-01.the-queen') failure('Queen vent scope requires the Queen scenario');
  const fixtureId = Queen.fixtureForRoom(rt.room);
  if (!fixtureId) failure('No approved Queen vent fixture matches this room');
  rt.state.extensions ||= {}; rt.state.extensions.webHauntFixtureId = fixtureId;
  return startForScope(rt, true);
}
function startForScope(rt, ventOnly) {
  const scenario = scenarioFor(rt);
  if (!scenario) return false;
  if (rt.state.lifecycle !== 'RUNNING') failure('H3 objective can start only in a running scenario');
  const fixtureId = rt.state.extensions?.webHauntFixtureId;
  const fixture = fixtures.get(fixtureId);
  if (!fixture) failure('Select an explicit authoritative DEV H3 fixture before start');
  validateFixture(rt, fixture, scenario);
  if (scenario.branch === 'MULTIPLAYER_MOULT') failure('Multiplayer H3-03 requires a handler-authenticated H3-01 vent seal and phase transition; start the queen route first');
  const participants = Object.values(rt.state.players || {}).filter(p => p.connected && p.health > 0);
  if (participants.length < scenario.minPlayers) failure(`This H3 branch needs ${scenario.minPlayers} connected living participant(s)`);
  if (!ventOnly && !participants.some(p => p.id === fixture.takenActorId)) failure('Authoritative Taken candidate is not a participant in this fixture');
  if (scenario.branch === 'SOLO_NO_TRAITOR' && (participants.length !== 1 || fixture.takenActorId !== participants[0].id || !fixture.directorId)) failure('Solo No Traitor requires its pre-start single-player, source-candidate and Director fixture');
  const initialSeal = false;
  const roles = ventOnly ? { ...Queen.roles } : { ...scenario.roles, ...(scenario.branch === 'MULTIPLAYER_QUEEN' ? Queen.roles : {}) };
  if (!ventOnly) roles['webreel-free'] = fixture.initialMonsterNodeRole;
  rt.state.objective.roles = { ...(rt.state.objective.roles || {}), ...roles };
  rt.state.extensions ||= {};
  rt.state.extensions.webHaunts = {
    schema: 'web-haunt-state/1', scenarioId: scenario.id, branch: scenario.branch,
    ...(ventOnly ? { scope: 'QUEEN_VENT_ONLY' } : {}),
    fixtureId: fixture.fixtureId, roomId: fixture.roomId, phase: scenario.phase,
    status: 'ACTIVE', currentMonsterNodeRole: fixture.initialMonsterNodeRole,
    nextMonsterNodeRole: fixture.nextMonsterNodeRole, participants: Object.fromEntries(participants.map(p => [p.id, { status: 'FREE' }])),
    evidence: [], nameCandidateId: null, nameCorrect: false, beastTier: 0,
    ventSealCompleted: initialSeal, ventSealAttempt: null, freezeAttempt: null,
    directorId: scenario.branch === 'SOLO_NO_TRAITOR' ? fixture.directorId : null
  };
  emit(rt, 'web-haunt-started', null, { scenarioId: scenario.id, branch: scenario.branch, fixtureId: fixture.fixtureId, roomId: fixture.roomId, phase: scenario.phase });
  if (scenario.branch === 'SOLO_NO_TRAITOR') emit(rt, 'h3-solo-no-traitor-declared', null, { directorId: fixture.directorId, noHiddenTraitorVote: true });
  return true;
}

function createPhaseReporter(fromPhase, toPhase, predicate) {
  if (![[1, 2], [2, 3]].some(([from, to]) => from === fromPhase && to === toPhase) || typeof predicate !== 'function') failure('Invalid H3 phase reporter');
  const token = Object.freeze({}); phaseReporterAuth.set(token, { fromPhase, toPhase, predicate }); return token;
}

function checkPhaseReporter(rt, reporter, evidence, fromPhase, toPhase) {
  const auth = phaseReporterAuth.get(reporter);
  if (!auth || auth.fromPhase !== fromPhase || auth.toPhase !== toPhase) failure('A registered source-handler phase reporter is required');
  if (auth.predicate(evidence, JSON.parse(JSON.stringify(webState(rt)))) !== true) failure('H3 source phase-transition predicate was not satisfied');
}

function enterMoult(rt, reporter, evidence) {
  const scenario = scenarioFor(rt), o = webState(rt);
  if (!scenario || scenario.branch !== 'MULTIPLAYER_QUEEN' || !o || o.status !== 'ACTIVE' || o.phase !== 2 || !o.ventSealCompleted) failure('H3-03 requires the live H3-01 run, phase-2 transition and real vent seal');
  if (o.scope === 'QUEEN_VENT_ONLY') failure('Queen vent-only scope has no later phase');
  checkPhaseReporter(rt, reporter, evidence, 2, 3);
  Queen.observe(rt);
  const next = byId.get('H3-03.the-moult');
  rt.state.scenarioId = next.id;
  o.scenarioId = next.id; o.branch = next.branch; o.phase = next.phase;
  Queen.observe(rt);
  emit(rt, 'h3-moult-phase-entered', null, { fromScenarioId: scenario.id, scenarioId: next.id, phase: next.phase, ventSealCompleted: true });
  return rt.snapshot();
}

function enterHunter(rt, reporter, evidence) {
  const scenario = scenarioFor(rt), o = webState(rt);
  if (!scenario || scenario.branch !== 'MULTIPLAYER_QUEEN' || !o || o.status !== 'ACTIVE' || o.phase !== 1 || !o.ventSealCompleted) failure('H3 hunter phase requires the H3-01 queen run and completed ward seal');
  if (o.scope === 'QUEEN_VENT_ONLY') failure('Queen vent-only scope has no later phase');
  checkPhaseReporter(rt, reporter, evidence, 1, 2);
  Queen.observe(rt); o.phase = 2; Queen.observe(rt);
  emit(rt, 'h3-hunter-phase-entered', null, { phase: 2, ventSealCompleted: true, transitionStatus: 'ROOT_HANDLER_PREDICATE_REQUIRED' });
  return rt.snapshot();
}

function tick(rt, now = rt.now()) {
  const scenario = scenarioFor(rt), o = webState(rt);
  if (!scenario || !o || o.status !== 'ACTIVE' || rt.state.lifecycle !== 'RUNNING') return;
  finiteNow(now);
  const fixture = fixtureFor(rt);
  Queen.observe(rt);
  const attempt = o.freezeAttempt;
  if (attempt) {
    const target = rt.state.players[attempt.targetId], record = o.participants[attempt.targetId];
    const monsterPos = fixture.nodes[o.currentMonsterNodeRole], targetAnchor = fixture.nodes[target?.nodeRole];
    const los = target && targetAnchor && monsterPos && Spatial.lineOfSight(rt.room, monsterPos, targetAnchor).visible;
    if (!target?.connected || target.health <= 0 || target.nodeRole !== attempt.targetNodeRole || record?.status !== 'FREE' || !los) {
      o.freezeAttempt = null;
      emit(rt, 'h3-freeze-beam-cancelled', attempt.targetId, { reason: !los ? 'line of sight broken' : 'target moved, disconnected, downed, or changed state' });
    } else if (now - attempt.startedAt >= attempt.durationMs) {
      record.status = 'FROZEN'; record.frozenAt = now; o.freezeAttempt = null;
      Queen.observe(rt);
      require('./profession-action-runtime.cjs').interruptFisherman(rt, attempt.targetId, 'action', now);
      rt.cancel(attempt.targetId);
      emit(rt, 'h3-player-frozen', attempt.targetId, { durationMs: attempt.durationMs, phase: o.phase });
    }
  }
}

function confirm(rt, actorId, hold) {
  const scenario = scenarioFor(rt), o = webState(rt), phase = o?.phase;
  if (!scenario || !o || o.status !== 'ACTIVE') return false;
  const now = finiteNow(rt.now());
  tick(rt, now);
  const live = rt.state.objective?.holds?.[actorId];
  if (!sameHold(live, hold)) return false;
  freePlayer(rt, actorId);
  if (['vent-seal','queen-door'].includes(live.role) && scenario.branch === 'MULTIPLAYER_QUEEN') {
    const result = Queen.confirm(rt, { actorId, holdId: live.holdId, seq: live.seq });
    if (!result) return false;
    // Clear both held inputs before a fallible observer; sealing is already committed.
    for (const [id, h] of Object.entries(rt.state.objective.holds)) if (['vent-seal','queen-door'].includes(h.role)) delete rt.state.objective.holds[id];
    Queen.observe(rt);
    emit(rt, result.event.type, result.event.actor, result.event.data);
    return true;
  }
  if (live.role === `thaw-touch:${actorId}`) {
    const pending = o.thawTargetByActor?.[actorId], targetId = pending?.targetId;
    const targetState = targetId && o.participants[targetId];
    const target = targetId && rt.state.players[targetId];
    if (!target?.connected || target.health <= 0 || !targetState || targetState.status !== 'FROZEN' || targetId === actorId || target.nodeRole !== pending.nodeRole || rt.state.players[actorId].nodeRole !== pending.nodeRole || live.nodeRole !== pending.nodeRole) return false;
    // The earlier runtime tick may be before lease expiry while this commit is not.
    // Sample once immediately before mutation; this is a lease check, not a thaw duration.
    const commitAt = finiteNow(rt.now());
    const helper = rt.state.players?.[actorId], current = rt.state.objective?.holds?.[actorId];
    if (commitAt < now || !Number.isSafeInteger(live.startedAt) || !Number.isSafeInteger(live.lastAt) || live.startedAt < 0 || live.lastAt < live.startedAt || live.lastAt > commitAt || commitAt >= live.lastAt + 1500 || current !== live || !sameHold(current, hold) || rt.state.lifecycle !== 'RUNNING' || scenarioFor(rt) !== scenario || webState(rt) !== o || o.status !== 'ACTIVE' || o.phase !== phase || rt.state.objective?.roles?.[live.role] !== pending.nodeRole || !helper?.connected || helper.health <= 0 || o.participants[actorId]?.status !== 'FREE' || helper.nodeRole !== pending.nodeRole || o.thawTargetByActor?.[actorId] !== pending || rt.state.players?.[targetId] !== target || o.participants[targetId] !== targetState || !target.connected || target.health <= 0 || target.nodeRole !== pending.nodeRole || targetState.status !== 'FROZEN') return false;
    targetState.status = 'FREE'; delete targetState.frozenAt;
    delete o.thawTargetByActor[actorId];
    delete rt.state.objective.roles[live.role];
    rt.cancel(actorId);
    emit(rt, 'h3-frozen-teammate-thawed', targetId, { helperId: actorId, gesture: 'hold-tap', durationMs: null, durationStatus: 'SOURCE_DRAFT_UNSET' });
    return true;
  }
  return false;
}

function freePlayersAtMirror(rt, o, mirrorRole) {
  const free = Object.values(rt.state.players).filter(p => p.health > 0 && o.participants[p.id]?.status === 'FREE');
  return free.length > 0 && free.every(p => p.connected && p.nodeRole === mirrorRole);
}

function action(rt, actorId, actionName) {
  const scenario = scenarioFor(rt), o = webState(rt);
  if (!scenario || !o || o.status !== 'ACTIVE' || rt.state.lifecycle !== 'RUNNING') failure('H3 action is unavailable');
  if (o.scope === 'QUEEN_VENT_ONLY') failure('Queen vent-only scope supports the paid seal and two holds');
  const now = finiteNow(rt.now()), fixture = fixtureFor(rt);
  if (typeof actionName !== 'string' || actionName.length > 120) failure('Invalid H3 action');
  tick(rt, now);
  const p = freePlayer(rt, actorId);

  let match = /^h3-collect:([A-Za-z0-9_.-]{1,100})$/.exec(actionName);
  if (match) {
    const instance = fixture.evidenceInstances.find(x => x.id === match[1]);
    if (!instance) failure('Evidence instance does not exist in the authoritative room fixture');
    if (p.nodeRole !== instance.nodeRole || JSON.stringify(fixture.nodes[p.nodeRole]) !== JSON.stringify(instance.position)) failure('Reach the evidence instance’s named physical anchor');
    if (!o.evidence.some(x => x.instanceId === instance.id)) {
      o.evidence.push({ instanceId: instance.id, evidenceKey: instance.evidenceKey, collectedBy: actorId, roomId: fixture.roomId, nodeRole: instance.nodeRole, collectedAt: now });
      emit(rt, 'h3-evidence-collected', actorId, { instanceId: instance.id, evidenceKey: instance.evidenceKey, count: o.evidence.length, sourceFixtureId: fixture.fixtureId });
    }
    return rt.snapshot();
  }

  match = /^h3-web-reel:([A-Za-z0-9_-]{1,40})$/.exec(actionName);
  if (match) {
    if (![2, 3].includes(o.phase)) failure('Web Reel is only available in the source hunter/moult phases');
    const targetId = match[1], target = player(rt, targetId), status = o.participants[targetId], fromNodeRole = target.nodeRole;
    if (actorId === targetId || target.health <= 0 || !status || status.status !== 'FREE') failure('Web Reel requires a different living free target');
    const monsterNode = o.currentMonsterNodeRole;
    if (!Catalog.roles.includes(monsterNode) || !fixture.nodes[monsterNode]) failure('Monster has no valid named node');
    require('./profession-action-runtime.cjs').interruptFisherman(rt, targetId, 'action', now);
    rt.cancel(targetId); target.nodeRole = monsterNode; status.status = 'WEB_REELED'; status.webReeledAt = now; status.webReeledFrom = fromNodeRole;
    Queen.observe(rt);
    emit(rt, 'h3-web-reel-captured', targetId, { by: actorId, currentMonsterNodeRole: monsterNode, fromNodeRole: status.webReeledFrom });
    return rt.snapshot();
  }

  match = /^h3-tap-free:([A-Za-z0-9_-]{1,40})$/.exec(actionName);
  if (match) {
    const targetId = match[1], target = player(rt, targetId), status = o.participants[targetId];
    if (targetId === actorId || !status || status.status !== 'WEB_REELED') failure('A different free teammate must tap a Web-Reel target');
    if (p.nodeRole !== target.nodeRole) failure('The free teammate must reach the Web-Reel target at its actual node');
    status.status = 'FREE'; delete status.webReeledAt; delete status.webReeledFrom;
    Queen.observe(rt);
    emit(rt, 'h3-web-reel-freed', targetId, { helperId: actorId, atNodeRole: p.nodeRole });
    return rt.snapshot();
  }

  match = /^h3-freeze-beam:([A-Za-z0-9_-]{1,40})$/.exec(actionName);
  if (match) {
    if (![2, 3].includes(o.phase)) failure('Freeze beam is only available in the source hunter/moult phases');
    const targetId = match[1], target = player(rt, targetId), targetState = o.participants[targetId];
    if (targetId === actorId || !targetState || targetState.status !== 'FREE') failure('Freeze beam requires a different living free target');
    const a = fixture.nodes[o.currentMonsterNodeRole], b = fixture.nodes[target.nodeRole];
    if (!a || !b || !Spatial.lineOfSight(rt.room, a, b).visible) failure('Freeze beam requires line of sight');
    o.freezeAttempt = { targetId, targetNodeRole: target.nodeRole, startedAt: now, durationMs: scenario.parameters.freezeLockMs.value };
    emit(rt, 'h3-freeze-beam-started', actorId, { targetId, targetNodeRole: target.nodeRole, durationMs: o.freezeAttempt.durationMs, requiresStillness: true });
    return rt.snapshot();
  }

  match = /^h3-thaw-begin:([A-Za-z0-9_-]{1,40})$/.exec(actionName);
  if (match) {
    const targetId = match[1], target = player(rt, targetId), status = o.participants[targetId];
    if (targetId === actorId || !status || status.status !== 'FROZEN' || target.nodeRole !== p.nodeRole) failure('Thaw touch requires a different frozen teammate at their actual anchor');
    o.thawTargetByActor ||= {};
    const role = `thaw-touch:${actorId}`;
    if (rt.state.objective.holds?.[actorId]?.role === role) rt.cancel(actorId);
    o.thawTargetByActor[actorId] = { targetId, nodeRole: target.nodeRole };
    rt.state.objective.roles[role] = target.nodeRole;
    emit(rt, 'h3-thaw-touch-pending', actorId, { targetId, role, nodeRole: target.nodeRole, durationMs: null, durationStatus: 'SOURCE_DRAFT_UNSET' });
    return rt.snapshot();
  }

  match = /^h3-name-taken:([A-Za-z0-9_-]{1,40})$/.exec(actionName);
  if (match) {
    if (scenario.branch === 'SOLO_NO_TRAITOR') failure('Solo No Traitor branch has no Hidden Traitor vote or Taken nomination');
    if (p.nodeRole !== scenario.roles['mirror-caller']) failure('Reach the named mirror anchor to name the Taken');
    if (o.evidence.length !== scenario.evidenceCount) failure('All three authoritative evidence instances are required');
    if (!rt.state.players[match[1]]) failure('Taken candidate must identify a participant in this run');
    o.nameCandidateId = match[1];
    o.nameCorrect = o.nameCandidateId === fixture.takenActorId;
    if (!o.nameCorrect) o.beastTier++;
    emit(rt, 'h3-taken-named', actorId, { candidateId: o.nameCandidateId, correct: o.nameCorrect, beastTier: o.beastTier, tierGainStatus: 'DRAFT' });
    return rt.snapshot();
  }

  match = /^h3-speak-true-name:(.{1,80})$/.exec(actionName);
  if (match) {
    if (o.phase !== 3 || !['MULTIPLAYER_MOULT', 'SOLO_NO_TRAITOR'].includes(scenario.branch)) failure('The true-name banish requires the authenticated moult phase');
    if (p.nodeRole !== scenario.roles['mirror-caller']) failure('Reach the named mirror anchor');
    if (o.evidence.length !== scenario.evidenceCount) failure('All three authoritative evidence instances are required');
    if (scenario.branch !== 'SOLO_NO_TRAITOR' && (!o.nameCorrect || o.nameCandidateId !== fixture.takenActorId)) failure('Correctly name the Taken before speaking the true name');
    if (scenario.branch === 'SOLO_NO_TRAITOR' && !o.directorId) failure('Solo No Traitor Director fixture is incomplete');
    if (match[1] !== fixture.trueName) {
      o.beastTier++;
      emit(rt, 'h3-true-name-incorrect', actorId, { beastTier: o.beastTier, tierGainStatus: 'DRAFT' });
      return rt.snapshot();
    }
    if (scenario.branch !== 'SOLO_NO_TRAITOR' && !o.ventSealCompleted) failure('The required vent seal is not complete');
    if (!freePlayersAtMirror(rt, o, scenario.roles['mirror-caller'])) failure('Every living free participant must be connected at the mirror');
    if (!(rt.state.effects?.suppressionUntil > now)) failure('Active beast suppression is required while the Caller speaks');
    o.status = 'BANISHED'; o.trueNameSpoken = true; o.completedAt = now;
    emit(rt, 'h3-moult-banished', scenario.branch === 'SOLO_NO_TRAITOR' ? o.directorId : actorId, { callerActorId: actorId, evidenceCount: o.evidence.length, takenCandidateId: o.nameCandidateId, suppressionUntil: rt.state.effects.suppressionUntil, ventSealCompleted: o.ventSealCompleted, soloNoTraitor: scenario.branch === 'SOLO_NO_TRAITOR' });
    rt.finish();
    return rt.snapshot();
  }

  match = /^h3-monster-move:([A-Za-z0-9_-]{1,40})$/.exec(actionName);
  if (match) {
    const nextRole = match[1], edges = rt.room.graph.edges || [];
    if (nextRole !== o.nextMonsterNodeRole || !edges.some(e => e[0] === o.currentMonsterNodeRole && e[1] === nextRole || e[1] === o.currentMonsterNodeRole && e[0] === nextRole)) failure('Monster movement must follow the fixture’s adjacent next named node');
    const from = o.currentMonsterNodeRole; o.currentMonsterNodeRole = nextRole; o.nextMonsterNodeRole = null;
    rt.state.objective.roles['webreel-free'] = nextRole;
    emit(rt, 'h3-monster-node-changed', actorId, { fromNodeRole: from, currentNodeRole: nextRole, nextNodeRole: null });
    return rt.snapshot();
  }

  if (actionName === 'h3-board-vent') failure('The vent cannot be boarded by hand; use the ward seal hold');
  if (actionName === 'h3-thaw') failure('Thaw duration/gesture is source-draft; use a typed thaw touch and do not assume a timer');
  failure('Unknown H3 action');
}

function validateCheckpoint(state, room) {
  const o = state.extensions?.webHaunts;
  if (!o) { if (state.scenarioId === 'H3-01.the-queen' && state.lifecycle !== 'READY') failure('Missing Queen checkpoint state'); return true; }
  const scenario = byId.get(state.scenarioId), fixture = fixtures.get(o.fixtureId);
  if (!scenario || o.schema !== 'web-haunt-state/1' || o.scenarioId !== state.scenarioId || o.branch !== scenario.branch || !fixture || state.extensions.webHauntFixtureId !== fixture.fixtureId || o.roomId !== state.roomId || state.physicalRoomId !== undefined && state.physicalRoomId !== state.roomId || typeof o.ventSealCompleted !== 'boolean' || o.ventSealAttempt !== null || !['ACTIVE','BANISHED'].includes(o.status) || !Array.isArray(o.evidence)) failure('Invalid H3 checkpoint state');
  validateFixture({ state, room }, fixture, scenario);
  if (!o.participants || Array.isArray(o.participants) || Object.entries(o.participants).some(([id,p]) => !state.players[id] || !p || !['FREE','FROZEN','WEB_REELED'].includes(p.status)) || Object.keys(o.participants).length < scenario.minPlayers) failure('Invalid H3 checkpoint participants');
  if (o.scope !== undefined && o.scope !== 'QUEEN_VENT_ONLY') failure('Invalid H3 checkpoint scope');
  if (o.scope === 'QUEEN_VENT_ONLY') {
    if (state.scenarioId !== 'H3-01.the-queen' || o.phase !== 1 || o.status !== 'ACTIVE' || Queen.fixtureForRoom(room) !== fixture.fixtureId || JSON.stringify(state.objective.roles) !== JSON.stringify(Queen.roles) || o.evidence.length || o.nameCandidateId !== null || o.nameCorrect !== false || o.beastTier !== 0 || o.directorId !== null) failure('Invalid Queen vent-only checkpoint');
  } else if (!o.participants[fixture.takenActorId] || !(scenario.branch === 'MULTIPLAYER_QUEEN' ? [1,2] : [3]).includes(o.phase)) failure('Invalid full H3 checkpoint identity or phase');
  if (Object.hasOwn(state, 'queenVent') || ['receipt','token','pending','queenVent'].some(key => Object.hasOwn(o,key)) || Object.values(state.players).some(p => Object.hasOwn(p,'queenVent'))) failure('Queen checkpoint cannot contain private attempt authority');
  return true;
}

module.exports = { data: Data, scenarios, owns, start, startQueenVent, validateCheckpoint, createPhaseReporter, enterHunter, enterMoult, tick, confirm, action, validateFixture };
