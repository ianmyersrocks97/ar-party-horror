'use strict';

// Authenticated server adapter. Registry tiers remain gated until the UI and
// independent consumer acceptance are complete. No gesture survives restore.
const F = require('./profession-faith-leader.cjs');
const C = require('./catalog.cjs');
const P = require('./progression.cjs');
const Room = require('../contract.cjs');
const { isMap } = require('node:util').types;
const mapGet = Function.call.bind(Map.prototype.get);
const mapSet = Function.call.bind(Map.prototype.set);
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
    value = { state: rt.state, pending: new Map(), completed: new Map(), watermarks: new Map() };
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

function validateBegin(rt, actorId, role) {
  const actor = allowed(rt, actorId), id = targetId(role), target = rt.state.players?.[id];
  const room = rt.room, base = Room.layouts.find(x => x.roomId === room?.roomId);
  if (!base || !actor.connected || actor.health <= 0 || !id || id === actorId || !target
    || target.id !== id || target.connected !== true) fail();
  Room.validateRoom(room, base);
  for (const p of [actor, target]) if (p.roomId !== undefined && p.roomId !== room.roomId
    || p.physicalRoomId !== undefined && p.physicalRoomId !== room.roomId) fail();
  const a = Room.resolvePlacement(room, actor.nodeRole), b = Room.resolvePlacement(room, target.nodeRole);
  if (!a?.ok || !b?.ok || a.roomId !== b.roomId || a.frameId !== b.frameId
    || !a.position.every((n, i) => n === b.position[i])) fail();
}

// Called immediately after the native input boundary deliberately advances it.
// A private floor also prevents a later rollback from reusing a past gesture.
function inputCommitted(rt, actorId, seq) {
  const s = store(rt);
  mapSet(s.watermarks, actorId, Math.max(mapGet(s.watermarks, actorId) || 0, seq));
  guards.get(rt)?.input(actorId, seq);
}

// The authenticated resume route starts a new connection, not a new gesture
// history. Restore this floor before accepting any fresh native input.
function inputFloor(rt, actorId) {
  const s = sessions.get(rt);
  return s?.state === rt.state ? mapGet(s.watermarks, actorId) || 0 : 0;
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
  mapSet(rt.seen, `${cmd.actor}:${cmd.commandId}`, JSON.stringify(cmd));
  guards.get(rt)?.begun(cmd);
}

function confirm(rt, cmd) {
  const s = store(rt), a = s.pending.get(cmd.actor);
  if (!a) return null;
  allowed(rt, cmd.actor);
  if (cmd.type !== 'confirm' || cmd.generation !== rt.state.generation || cmd.payload.seq !== a.begin.payload.seq
    || cmd.payload.holdId !== a.begin.payload.holdId) fail();
  observe(rt);
  if (s.pending.get(cmd.actor) !== a) return null;
  guards.get(rt)?.check();
  const result = F.confirm(rt, a.token);
  if (!result) return null;
  guards.get(rt)?.paid();
  // No externally supplied callback between the heal and authenticated retry
  // provenance. The module's synthetic receipt id is not an inbound command id.
  const receipts = rt.state.professionFaithLeader.receipts;
  const receipt = receipts.find(x => x.actorId === cmd.actor && x.holdId === cmd.payload.holdId && x.seq === cmd.payload.seq);
  if (!receipt) fail();
  mapSet(s.completed, receipt.commandId, { receiptId: receipt.commandId, begin: a.begin, confirm: clone(cmd) });
  mapSet(rt.seen, `${cmd.actor}:${cmd.commandId}`, JSON.stringify(cmd));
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
  const ledger = rt.seen, watermarks = rt.inputWatermarks, floor = mapGet(store(rt).watermarks, cmd.actor) || 0;
  if (!isMap(ledger) || !watermarks || typeof watermarks !== 'object' || Array.isArray(watermarks)) fail();
  let watermark = watermarks[cmd.actor];
  if (cmd.type === 'begin' && cmd.payload.seq <= floor) throw Error('Stale input');
  if ((watermark || 0) < floor) { interrupt(rt, cmd.actor); fail(); }
  mapSet(store(rt).watermarks, cmd.actor, Math.max(floor, watermark || 0));
  let beginKey = existing && `${existing.begin.actor}:${existing.begin.commandId}`;
  let beginSignature = existing && JSON.stringify(existing.begin);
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
      || JSON.stringify([actor?.sanity, target?.sanity]) !== sanity
      || rt.seen !== ledger || rt.inputWatermarks !== watermarks || watermarks[cmd.actor] !== watermark
      || beginKey && mapGet(ledger, beginKey) !== beginSignature) {
      interrupt(rt, cmd.actor);
      fail();
    }
  };
  expected = function (...args) { check(); const at = clock.apply(this, args); check(); return at; };
  rt.now = expected;
  guards.set(rt, {
    check,
    paid: () => { sanity = JSON.stringify([actor?.sanity, target?.sanity]); },
    input: (actorId, seq) => { if (actorId !== cmd.actor || seq !== cmd.payload.seq) fail(); watermark = seq; },
    begun: begin => { beginKey = `${begin.actor}:${begin.commandId}`; beginSignature = JSON.stringify(begin); }
  });
  try { const result = operation(); check(); return result; }
  finally { guards.delete(rt); if (rt.now === expected) rt.now = clock; }
}

function snapshot(rt, viewerId) {
  const view = F.snapshot(rt, viewerId);
  const prior = sessions.get(rt), s = prior?.state === rt.state ? prior : null;
  const floor = Math.max(rt.inputWatermarks?.[viewerId] || 0, inputFloor(rt, viewerId));
  const result = { available: false, availableTiers: [], targets: [], active: null,
    inputSeq: Number.isSafeInteger(floor) && floor >= 0 ? floor : 0, results: view.results };
  if (rt.state.lifecycle !== 'RUNNING') return result;
  let actor;
  try {
    actor = allowed(rt, viewerId);
    if (!actor.connected || actor.health <= 0) return result;
    rt.requireWebFree(viewerId);
  } catch { return result; }
  // Only actual catalog/progression availability opens this presentation gate.
  // Production P91 remains absent; tests inject a scoped catalog fixture.
  result.available = true;
  result.availableTiers = C.professions.find(x => x.id === actor.classId).availableTiers
    .filter(tier => [1, 2, 3].includes(tier) && tier <= P.effectTier(actor.progression, actor.classId));
  for (const target of Object.values(rt.state.players)) {
    try { validateBegin(rt, viewerId, `${PREFIX}${target.id}`); }
    catch { continue; }
    result.targets.push({ id: target.id, name: target.name || target.id });
  }
  const attempt = s && mapGet(s.pending, viewerId), hold = rt.state.objective?.holds?.[viewerId];
  if (attempt && hold && hold.holdId === attempt.begin.payload.holdId && hold.seq === attempt.begin.payload.seq
    && result.targets.some(target => target.id === attempt.targetId)
    && Number.isSafeInteger(hold.lastAt) && Number.isSafeInteger(hold.startedAt) && hold.lastAt >= hold.startedAt) {
    result.active = { targetId: attempt.targetId, elapsedMs: Math.min(3000, hold.lastAt - hold.startedAt), durationMs: 3000 };
  }
  return result;
}

function validateCheckpoint(state, room, record, ledger, savedAt) {
  if (state.professionFaithLeader === undefined && record === undefined) return true;
  const rt = { state, room };
  if (!Number.isSafeInteger(savedAt) || savedAt < 0
    || state.professionFaithLeader !== undefined && !F.validateState(rt, state.professionFaithLeader, savedAt)) fail();
  const receipts = state.professionFaithLeader?.receipts || [];
  if (record === undefined) { if (receipts.length) fail(); return true; }
  if (!record || Object.keys(record).sort().join(',') !== 'completed,version,watermarks' || record.version !== 1
    || !Array.isArray(record.completed) || record.completed.length !== receipts.length
    || !record.watermarks || typeof record.watermarks !== 'object' || Array.isArray(record.watermarks)) fail();
  if (state.professionFaithLeader === undefined && Object.keys(record.watermarks).length === 0) fail();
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
  const prior = sessions.get(rt);
  // A rejected first begin may consume input before source setup succeeds.
  // Preserve that authority without inventing a source ledger or a receipt.
  if (rt.state.professionFaithLeader === undefined
    && (!prior || prior.state !== rt.state || ![...prior.watermarks.values()].some(seq => seq > 0))) return undefined;
  const s = store(rt), watermarks = { ...rt.inputWatermarks };
  for (const [id, seq] of s.watermarks) if (seq > 0) watermarks[id] = Math.max(watermarks[id] || 0, seq);
  const record = { version: 1, completed: [...s.completed.values()].map(clone), watermarks };
  validateCheckpoint(rt.state, rt.room, record, rt.seen, savedAt);
  return record;
}
function restoreCheckpoint(rt, record, savedAt) {
  validateCheckpoint(rt.state, rt.room, record, rt.seen, savedAt);
  reset(rt);
  const s = store(rt);
  for (const row of record?.completed || []) s.completed.set(row.receiptId, clone(row));
  for (const [id, seq] of Object.entries(record?.watermarks || {})) {
    rt.inputWatermarks[id] = Math.max(rt.inputWatermarks[id] || 0, seq);
    mapSet(s.watermarks, id, rt.inputWatermarks[id]);
  }
}

module.exports = { own, roleNode, validateBegin, inputCommitted, inputFloor, begin, confirm, observe, cancel, interrupt, reset, clearPending, guard,
  snapshot, exportCheckpoint, validateCheckpoint, restoreCheckpoint };
