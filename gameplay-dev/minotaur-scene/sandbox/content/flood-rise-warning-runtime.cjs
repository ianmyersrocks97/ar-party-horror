'use strict';

// WeakMap-backed runtime bridge around the audited flood-rise-warning.cjs module.
// Keeps opaque handles off rt.state so session-checkpoints JSON stays finite and clean.
const Warning = require('./flood-rise-warning.cjs');
const sessions = new WeakMap();

function syncActors(entry) {
  for (const [id, mirror] of entry.participants) {
    const live = entry.rt.state.players[id];
    mirror.connected = Boolean(live?.connected);
    mirror.downed = !live || live.health <= 0;
  }
}

function bind(rt) {
  reset(rt);
  if (!rt?.state || rt.state.scenarioId !== 'H8-03.high-water' || rt.state.lifecycle !== 'RUNNING') return null;
  const ids = Object.keys(rt.state.players).filter(id => rt.state.players[id]?.connected && rt.state.players[id].health > 0).sort();
  if (!ids.length) return null;
  const authority = Object.freeze({ kind: 'flood-warning-runtime' });
  const players = {};
  const participants = new Map();
  for (const id of Object.keys(rt.state.players).sort()) {
    const live = rt.state.players[id];
    const mirror = { id, connected: Boolean(live.connected), downed: live.health <= 0 };
    players[id] = mirror;
    participants.set(id, mirror);
  }
  const targetNode = { id: rt.state.objective.highRoom };
  const room = { id: rt.state.roomId, layoutId: rt.room.roomId, revision: rt.room.revision, node: targetNode };
  const state = {
    lifecycle: 'RUNNING',
    scenarioId: 'H8-03.high-water',
    sourceId: 'H8-03',
    runId: rt.state.id,
    phaseId: rt.state.roundKey || rt.state.id,
    generation: rt.state.generation,
    room,
    players,
    objective: rt.state.objective
  };
  const bridge = { state, now: () => rt.now(), epoch: 1, serverAuthority: authority };
  const watchmanId = ids[0];
  const handle = Warning.bindPhase(bridge, {
    authority,
    room,
    targetNode,
    watchman: players[watchmanId],
    participants: [...participants.keys()]
  });
  rt.state.objective.watchmanId = watchmanId;
  const entry = { rt, bridge, state, authority, targetNode, handle, participants, watchmanId, seq: 0 };
  sessions.set(rt, entry);
  return entry;
}

function activeEntry(rt) {
  const entry = sessions.get(rt);
  if (!entry) return null;
  if (rt.state.scenarioId !== 'H8-03.high-water' || rt.state.lifecycle !== 'RUNNING'
      || entry.state.runId !== rt.state.id || entry.state.generation !== rt.state.generation) {
    reset(rt);
    return null;
  }
  return entry;
}

function planRise(rt, leadMs = Warning.LEAD_MS) {
  const entry = activeEntry(rt) || bind(rt);
  if (!entry) throw Error('Flood warning phase is unavailable');
  if (!Number.isSafeInteger(leadMs) || leadMs < Warning.LEAD_MS) throw Error('Flood rise warning requires at least 5000ms lead');
  syncActors(entry);
  const riseId = `rise-${++entry.seq}`;
  const riseAt = rt.now() + leadMs;
  Warning.planRise(entry.handle, { authority: entry.authority, riseId, targetNode: entry.targetNode, riseAt });
  Warning.advance(entry.handle);
  return { riseId, riseAt, warningAt: riseAt - Warning.LEAD_MS, watchmanId: entry.watchmanId };
}

function tick(rt) {
  const entry = activeEntry(rt);
  if (!entry) return [];
  syncActors(entry);
  return Warning.advance(entry.handle);
}

function snapshot(rt, viewerId) {
  const entry = activeEntry(rt);
  if (!entry || !viewerId || !entry.participants.has(viewerId)) return [];
  syncActors(entry);
  Warning.advance(entry.handle);
  return Warning.projectFor(entry.handle, viewerId);
}

function reset(rt) {
  const entry = sessions.get(rt);
  if (!entry) return;
  sessions.delete(rt);
  try { Warning.invalidatePhase(entry.handle); } catch {}
  try { Warning.invalidateRuntime(entry.bridge); } catch {}
}

module.exports = { bind, planRise, tick, snapshot, reset, LEAD_MS: Warning.LEAD_MS };
