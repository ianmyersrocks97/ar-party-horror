'use strict';

// Authenticated server adapter. Registry tiers remain gated until the UI and
// independent consumer acceptance are complete. No gesture survives restore.
const F = require('./profession-faith-leader.cjs');
const C = require('./catalog.cjs');
const P = require('./progression.cjs');
const PREFIX = 'pastoral-care:';
const sessions = new WeakMap();
const guards = new WeakMap();
const epochs = new WeakMap();
const epoch = rt => epochs.get(rt) || 0;
const clone = x => JSON.parse(JSON.stringify(x));
const fail = () => { throw Error('Pastoral Care command context changed or unavailable'); };
const targetId = role => typeof role === 'string' && role.startsWith(PREFIX) ? role.slice(PREFIX.length) : null;
const own = role => targetId(role) !== null;
const stamp = s => JSON.stringify([s.id, s.generation, s.scenarioId, s.phaseId, s.roomId,
  s.frameId, s.roomRevision, s.physicalRoomId, s.extensions?.campaign, s.campaign]);

function store(rt) {
  let value = sessions.get(rt);
  if (!value || value.state !== rt.state) {
    value = { state: rt.state, pending: new Map(), completed: new Map() };
    sessions.set(rt, value);
  }
  return value;
}

function allowed(rt, id) {
  const p = rt.state.players?.[id];
  if (!p || p.classId !== 'profession-91' || !C.professions.find(x => x.id === p.classId)?.availableTiers.includes(p.professionTier)
    || !p.progression || P.effectTier(p.progression, p.classId) < p.professionTier) fail();
  return p;
}

function roleNode(rt, role) {
  const id = targetId(role), p = id && rt.state.players?.[id];
  return p?.connected === true && C.roles.includes(p.nodeRole) ? p.nodeRole : undefined;
}

function stats(p) { return [p.health, p.sanity]; }
function damaged(before, p) { return !p || p.health < before[0] || p.sanity < before[1]; }

function observe(rt) {
  const s = sessions.get(rt);
  if (!s || s.state !== rt.state) return;
  for (const [id, attempt] of [...s.pending]) {
    const actor = rt.state.players?.[id], target = rt.state.players?.[attempt.targetId];
    if (damaged(attempt.actorStats, actor) || damaged(attempt.targetStats, target)) {
      interrupt(rt, damaged(attempt.actorStats, actor) ? id : attempt.targetId);
      continue;
    }
    if (!F.observe(rt, attempt.token) || damaged(attempt.actorStats, actor) || damaged(attempt.targetStats, target)) {
      s.pending.delete(id);
      continue;
    }
    attempt.actorStats = stats(actor);
    attempt.targetStats = stats(target);
  }
}

// Cancelling an actor's own hold must not interrupt another leader caring for
// that actor. Removing the native hold invalidates the module token on observe.
function cancel(rt, id) {
  const a = sessions.get(rt)?.pending.get(id);
  if (a) F.observe(rt, a.token);
  sessions.get(rt)?.pending.delete(id);
}
function interrupt(rt, id) {
  F.interrupt(rt, id);
  const s = sessions.get(rt);
  if (s) for (const [actorId, a] of s.pending) if (actorId === id || a.targetId === id) s.pending.delete(actorId);
}
function reset(rt) { epochs.set(rt, epoch(rt) + 1); F.reset(rt); sessions.delete(rt); }
function clearPending(rt) { epochs.set(rt, epoch(rt) + 1); F.reset(rt); sessions.get(rt)?.pending.clear(); }

function begin(rt, cmd) {
  const id = targetId(cmd.payload.role), p = allowed(rt, cmd.actor);
  if (!id || cmd.type !== 'begin' || cmd.generation !== rt.state.generation || !rt.seen || rt.state.lifecycle !== 'RUNNING') fail();
  if (!F.setup(rt)) fail();
  const token = F.begin(rt, { actorId: cmd.actor, targetId: id, holdId: cmd.payload.holdId, seq: cmd.payload.seq });
  store(rt).pending.set(cmd.actor, { token, targetId: id, begin: clone(cmd), actorStats: stats(p), targetStats: stats(rt.state.players[id]) });
  // This precedes event/snapshot/observer callbacks so a lost response cannot
  // replay an already accepted begin into a new gesture.
  rt.seen.set(`${cmd.actor}:${cmd.commandId}`, JSON.stringify(cmd));
}

function confirm(rt, cmd) {
  const s = store(rt), a = s.pending.get(cmd.actor);
  if (!a) return null;
  allowed(rt, cmd.actor);
  if (cmd.type !== 'confirm' || cmd.generation !== rt.state.generation || cmd.payload.seq !== a.begin.payload.seq
    || cmd.payload.holdId !== a.begin.payload.holdId) fail();
  observe(rt);
  if (s.pending.get(cmd.actor) !== a) return null;
  const result = F.confirm(rt, a.token);
  if (!result) return null;
  guards.get(rt)?.();
  // No externally supplied callback between the heal and authenticated retry
  // provenance. The module's synthetic receipt id is not an inbound command id.
  const receipts = rt.state.professionFaithLeader.receipts;
  const receipt = receipts.find(x => x.actorId === cmd.actor && x.holdId === cmd.payload.holdId && x.seq === cmd.payload.seq);
  if (!receipt) fail();
  s.completed.set(receipt.commandId, { receiptId: receipt.commandId, begin: a.begin, confirm: clone(cmd) });
  rt.seen.set(`${cmd.actor}:${cmd.commandId}`, JSON.stringify(cmd));
  s.pending.delete(cmd.actor);
  return result;
}

// Bind before the first tick/clock. Do not fingerprint cached snapshot fields.
function guard(rt, cmd, operation) {
  const existing = sessions.get(rt)?.pending.get(cmd.actor);
  const role = cmd.type === 'begin' ? cmd.payload.role : existing?.begin.payload.role;
  if (!own(role) || !['begin', 'renew', 'release', 'confirm'].includes(cmd.type)) return operation();
  const s = rt.state, room = rt.room, players = s.players, objective = s.objective, holds = objective.holds;
  const id = targetId(role), actor = players[cmd.actor], target = players[id], generation = stamp(s);
  const signature = JSON.stringify(cmd), clock = rt.now, version = epoch(rt);
  if (cmd.type === 'begin') allowed(rt, cmd.actor);
  const values = () => JSON.stringify([s.lifecycle, room, actor?.id, actor?.connected, actor?.health,
    actor?.nodeRole, actor?.classId, actor?.professionTier, actor?.progression, target?.id,
    target?.connected, target?.health, target?.nodeRole, s.extensions?.webHaunts?.status,
    s.extensions?.webHaunts?.participants?.[cmd.actor]?.status]);
  const initial = values();
  let sanity = JSON.stringify([actor?.sanity, target?.sanity]);
  let expected;
  const check = () => {
    if (rt.now !== expected || epoch(rt) !== version || rt.state !== s || rt.room !== room || s.players !== players
      || s.objective !== objective || objective.holds !== holds || players[cmd.actor] !== actor || players[id] !== target
      || stamp(s) !== generation || values() !== initial || JSON.stringify(cmd) !== signature
      || JSON.stringify([actor?.sanity, target?.sanity]) !== sanity) {
      interrupt(rt, cmd.actor);
      fail();
    }
  };
  expected = function (...args) { check(); const at = clock.apply(this, args); check(); return at; };
  rt.now = expected;
  guards.set(rt, () => { sanity = JSON.stringify([actor?.sanity, target?.sanity]); });
  try { const result = operation(); check(); return result; }
  finally { guards.delete(rt); if (rt.now === expected) rt.now = clock; }
}

function snapshot(rt, viewerId) {
  const view = F.snapshot(rt, viewerId);
  // Explicitly unavailable until roster activation; results are participant-only.
  return { available: false, availableTiers: [], results: view.results };
}

function validateCheckpoint(state, room, record, ledger, savedAt) {
  if (state.professionFaithLeader === undefined) {
    if (record !== undefined) fail();
    return true;
  }
  const rt = { state, room };
  if (!Number.isSafeInteger(savedAt) || savedAt < 0 || !F.validateState(rt, state.professionFaithLeader, savedAt)) fail();
  const receipts = state.professionFaithLeader?.receipts || [];
  if (record === undefined) { if (receipts.length) fail(); return true; }
  if (!record || Object.keys(record).sort().join(',') !== 'completed,version,watermarks' || record.version !== 1
    || !Array.isArray(record.completed) || record.completed.length !== receipts.length
    || !record.watermarks || typeof record.watermarks !== 'object' || Array.isArray(record.watermarks)) fail();
  for (const [id, seq] of Object.entries(record.watermarks)) if (!state.players[id] || !Number.isSafeInteger(seq) || seq < 1) fail();
  const seen = new Set();
  for (const row of record.completed) {
    if (!row || Object.keys(row).sort().join(',') !== 'begin,confirm,receiptId' || seen.has(row.receiptId)) fail();
    seen.add(row.receiptId);
    const receipt = receipts.find(x => x.commandId === row.receiptId), b = row.begin, c = row.confirm;
    if (!receipt) fail();
    for (const [cmd, type, keys] of [[b, 'begin', 'holdId,role,seq'], [c, 'confirm', 'holdId,seq']]) {
      if (!cmd || Object.keys(cmd).sort().join(',') !== 'actor,commandId,generation,payload,type'
        || cmd.type !== type || cmd.actor !== receipt.actorId || cmd.generation !== state.generation
        || typeof cmd.commandId !== 'string' || cmd.commandId.length < 1 || cmd.commandId.length > 120
        || !cmd.payload || Object.keys(cmd.payload).sort().join(',') !== keys
        || cmd.payload.holdId !== receipt.holdId || cmd.payload.seq !== receipt.seq
        || ledger.get(`${cmd.actor}:${cmd.commandId}`) !== JSON.stringify(cmd)) fail();
    }
    if (b.commandId === c.commandId || b.payload.role !== `${PREFIX}${receipt.targetId}`
      || (record.watermarks[receipt.actorId] || 0) < receipt.seq) fail();
  }
  return true;
}

function exportCheckpoint(rt, savedAt) {
  if (rt.state.professionFaithLeader === undefined) return undefined;
  const record = { version: 1, completed: [...store(rt).completed.values()].map(clone), watermarks: { ...rt.inputWatermarks } };
  validateCheckpoint(rt.state, rt.room, record, rt.seen, savedAt);
  return record;
}
function restoreCheckpoint(rt, record, savedAt) {
  validateCheckpoint(rt.state, rt.room, record, rt.seen, savedAt);
  reset(rt);
  const s = store(rt);
  for (const row of record?.completed || []) s.completed.set(row.receiptId, clone(row));
  for (const [id, seq] of Object.entries(record?.watermarks || {})) rt.inputWatermarks[id] = Math.max(rt.inputWatermarks[id] || 0, seq);
}

module.exports = { own, roleNode, begin, confirm, observe, cancel, interrupt, reset, clearPending, guard,
  snapshot, exportCheckpoint, validateCheckpoint, restoreCheckpoint };
