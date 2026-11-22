'use strict';

const scenarios = require('./haunt-definitions.json');
const byId = new Map(scenarios.map(s => [s.id, s]));
const owns = id => byId.has(id);
const current = rt => byId.get(rt.state.scenarioId);
const objective = rt => rt.state.extensions?.haunts || rt.state.objective;
const living = rt => Object.values(rt.state.players).filter(p => p.health > 0);
const held = (rt, role) => Object.values(objective(rt).holds || {}).filter(h => h.role === role);
const event = (rt, type, actor, data) => rt.event(type, actor, data);

function start(rt) {
  const s = current(rt);
  if (!s) return;
  const o = objective(rt);
  o.roles = { ...s.roles };
  if (s.id === 'H3-03.the-moult') Object.assign(o, { evidence: [], takenNamed: false });
  else if (s.id === 'H4-01.seance-banish') Object.assign(o, { stage: 'stage-3', keepsakePresented: false, trueNameSpoken: false, validSince: null, validHolds: null, attempt: 0 });
  else Object.assign(o, { attempt: 0, tier: 0, cutComplete: false, lightComplete: false, attemptActors: null, attemptHolds: null, cutOverlapSince: null });
  event(rt, 'haunt-objective-started', null, { scenarioId: s.id, simulated: true });
}

function resetCutAttempt(rt, reason) {
  const o = objective(rt);
  if (!o.attemptActors && !o.cutComplete && !o.lightComplete) return;
  for (const [id, h] of Object.entries(o.holds || {})) if (['noose-light', 'noose-cut'].includes(h.role)) rt.cancel(id);
  o.attempt++;
  o.tier++;
  o.cutComplete = false;
  o.lightComplete = false;
  o.attemptActors = null;
  o.attemptHolds = null;
  o.cutOverlapSince = null;
  event(rt, 'noose-attempt-reset', null, { attempt: o.attempt, tier: o.tier, reason, simulated: true });
}

function tick(rt, now) {
  const s = current(rt);
  if (!s || rt.state.lifecycle !== 'RUNNING') return;
  const o = objective(rt);
  if (s.id === 'H3-03.the-moult') return;
  if (s.id === 'H4-01.seance-banish') {
    const caller = held(rt, 'mirror-caller')[0];
    const circles = held(rt, 'circle');
    const players = living(rt);
    const rolesCoverParty = caller && circles.length === players.length - 1 &&
      new Set([...circles.map(h => h.actor), caller.actor]).size === players.length &&
      players.every(p => p.connected) && circles.every(h => h.actor !== caller.actor);
    const holdKey = rolesCoverParty ? JSON.stringify([caller, ...circles].map(h => [h.actor, h.holdId, h.seq]).sort((a, b) => a[0].localeCompare(b[0]))) : null;
    if (!rolesCoverParty || !o.keepsakePresented || !o.trueNameSpoken || o.carrierId !== caller?.actor || (o.validSince != null && o.validHolds !== holdKey)) {
      if (o.validSince !== null && o.validSince !== undefined) {
        o.stage = 'stage-2';
        o.attempt++;
        o.keepsakePresented = false;
        o.trueNameSpoken = false;
        o.carrierId = null;
        event(rt, 'seance-stage-reset', null, { stage: 2, attempt: o.attempt, intensified: true, simulated: true });
      }
      o.validSince = null;
      o.validHolds = null;
      return;
    }
    if (o.validSince == null) { o.validSince = now; o.validHolds = holdKey; }
    if (now - o.validSince >= s.durationMs) {
      o.stage = 'banished';
      event(rt, 'seance-banished', caller.actor, { durationMs: s.durationMs, simulated: true });
      rt.finish();
    }
    return;
  }
  const light = held(rt, 'noose-light')[0];
  const cut = held(rt, 'noose-cut')[0];
  if (!o.attemptActors && light && cut && light.actor !== cut.actor) {
    o.attemptActors = { light: light.actor, cut: cut.actor };
    o.attemptHolds = { light: { actor: light.actor, holdId: light.holdId, seq: light.seq }, cut: { actor: cut.actor, holdId: cut.holdId, seq: cut.seq } };
    o.cutOverlapSince = now;
    event(rt, 'noose-attempt-started', null, { attempt: o.attempt, simulated: true });
  }
  if (o.attemptActors) {
    const sameHold = (hold, identity) => hold && identity && hold.actor === identity.actor && hold.holdId === identity.holdId && hold.seq === identity.seq;
    const lightStillHeld = sameHold(light, o.attemptHolds?.light);
    const cutStillHeld = o.cutComplete || sameHold(cut, o.attemptHolds?.cut);
    if (!lightStillHeld || !cutStillHeld) resetCutAttempt(rt, 'required hold interrupted');
  }
}

function confirm(rt, actorId, hold) {
  const s = current(rt);
  if (!s || rt.state.lifecycle !== 'RUNNING') return;
  const o = objective(rt), now = rt.now();
  tick(rt, now);
  if (rt.state.lifecycle !== 'RUNNING') return;
  if (s.id === 'H4-01.seance-banish') {
    if (hold.role !== 'mirror-caller') return;
    const caller = held(rt, 'mirror-caller')[0];
    if (!caller || caller.actor !== actorId || now - hold.startedAt < s.durationMs) return;
    tick(rt, now);
    return;
  }
  const live = o.holds?.[actorId];
  const sameHold = (a, b) => a && b && a.actor === b.actor && a.holdId === b.holdId && a.seq === b.seq;
  if (!sameHold(live, hold)) return;
  if (hold.role === 'noose-cut' && sameHold(live, o.attemptHolds?.cut)) {
    if (o.cutOverlapSince == null || now - o.cutOverlapSince < s.cutDurationMs) return;
    o.cutComplete = true;
    rt.cancel(actorId);
    event(rt, 'noose-cut-complete', actorId, { attempt: o.attempt, durationMs: s.cutDurationMs, simulated: true });
  } else if (hold.role === 'noose-light' && sameHold(live, o.attemptHolds?.light)) {
    if (now - hold.startedAt < s.lightDurationMs || !o.cutComplete) return;
    o.lightComplete = true;
    rt.cancel(actorId);
    event(rt, 'noose-light-complete', actorId, { attempt: o.attempt, durationMs: s.lightDurationMs, simulated: true });
    event(rt, 'hanged-ghost-banished', null, { attempt: o.attempt, simulated: true });
    rt.finish();
  }
}

function action(rt, actorId, actionName) {
  const s = current(rt);
  if (!s || rt.state.lifecycle !== 'RUNNING') throw Error('Haunt action is unavailable');
  const p = rt.actionPlayer(actorId), o = objective(rt);
  if (s.id === 'H3-03.the-moult') {
    const evidence = /^h3-collect-evidence-([1-3])$/.exec(actionName);
    if (evidence) {
      const index = Number(evidence[1]);
      if (!o.evidence.includes(index)) {
        o.evidence.push(index); o.evidence.sort((a, b) => a - b);
        event(rt, 'queen-evidence-collected', actorId, { piece: index, count: o.evidence.length, simulated: true });
      }
      return rt.snapshot();
    }
    if (p.nodeRole !== s.roles['mirror-caller']) throw Error('Reach the mirror anchor');
    if (actionName === 'h3-name-taken') {
      if (o.evidence.length !== s.evidenceCount) throw Error('All three evidence pieces are required');
      o.takenNamed = true;
      event(rt, 'taken-named', actorId, { evidenceCount: o.evidence.length, simulated: true });
      return rt.snapshot();
    }
    if (actionName === 'h3-speak-true-name') {
      if (!o.takenNamed) throw Error('Name the Taken after collecting all evidence');
      const party = living(rt);
      if (!party.length || party.some(x => !x.connected || x.nodeRole !== s.roles['mirror-caller'])) throw Error('Every living connected participant must be at the mirror');
      if (rt.state.effects.suppressionUntil <= rt.now()) throw Error('The beast must be held off by active suppression');
      event(rt, 'moult-true-name-spoken', actorId, { suppressionUntil: rt.state.effects.suppressionUntil, simulated: true });
      event(rt, 'moult-banished', null, { simulated: true });
      rt.finish();
      return rt.snapshot();
    }
    throw Error('Haunt action is unavailable');
  }
  if (s.id === 'H4-01.seance-banish' && ['h4-present-keepsake', 'h4-speak-true-name'].includes(actionName)) {
    if (p.nodeRole !== s.roles['mirror-caller']) throw Error('Reach the mirror anchor');
    if (actionName === 'h4-present-keepsake') {
      if (o.stage === 'stage-2') o.stage = 'stage-3';
      o.keepsakePresented = true;
      o.carrierId = actorId;
      event(rt, 'keepsake-presented', actorId, { simulated: true });
    } else {
      if (!o.keepsakePresented || o.carrierId !== actorId) throw Error('The keepsake carrier must speak the true name at the mirror');
      o.trueNameSpoken = true;
      event(rt, 'true-name-spoken', actorId, { simulated: true });
    }
    return rt.snapshot();
  }
  throw Error('Haunt action is unavailable');
}

module.exports = { scenarios, owns, start, tick, confirm, action };
