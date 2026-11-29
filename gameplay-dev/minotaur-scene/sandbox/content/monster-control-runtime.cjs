'use strict';

// Server-only native command/checkpoint bridge. Shared runtime/World consumers
// and public catalog remain unwired; authentication belongs to the HTTP route.
const crypto = require('node:crypto');
const { isMap } = require('node:util').types;
const Control = require('./monster-control-items.cjs');
const get = Function.call.bind(Map.prototype.get);
const set = Function.call.bind(Map.prototype.set);
const entries = Function.call.bind(Map.prototype.entries);
const size = Function.call.bind(Object.getOwnPropertyDescriptor(Map.prototype, 'size').get);
const active = new WeakMap();
const clocks = new WeakMap();
const own = id => id === 'D213' || id === 'D227';
const safe = n => Number.isSafeInteger(n) && n >= 0;
const hash = text => crypto.createHash('sha256').update(text).digest('hex');
const fail = message => { throw Error(`Monster control: ${message}`); };
const stamp = s => JSON.stringify([s.id, s.generation, s.lifecycle, s.scenarioId, s.roomId,
  s.frameId, s.roomRevision, s.physicalRoomId, s.phaseId, s.extensions?.campaign, s.campaign]);

function fields(object, expected) {
  return object && typeof object === 'object' && !Array.isArray(object)
    && Object.keys(object).sort().join(',') === expected
    && Reflect.ownKeys(object).length === expected.split(',').length
    && Object.keys(object).every(key => Object.hasOwn(Object.getOwnPropertyDescriptor(object, key), 'value'));
}

function envelope(state, command) {
  if (!fields(command, 'actor,commandId,generation,payload,type') || command.type !== 'use'
    || typeof command.actor !== 'string' || !/^[A-Za-z0-9_-]{1,40}$/.test(command.actor)
    || typeof command.commandId !== 'string' || !command.commandId.length || command.commandId.length > 120
    || !Number.isSafeInteger(command.generation) || command.generation !== state.generation
    || !fields(command.payload, 'itemId,target')
    || !['itemId', 'target'].every(key => typeof command.payload[key] === 'string'
      && command.payload[key].length > 0 && command.payload[key].length <= 100)
    || !command.payload.target.startsWith('monster:') || command.payload.target.length <= 8
    || state.players?.[command.actor]?.id !== command.actor
    || !own(state.items?.[command.payload.itemId]?.typeId)) fail('invalid native use envelope');
  const key = `${command.actor}:${command.commandId}`, signature = JSON.stringify(command);
  return { key, signature, request: { actorId: command.actor, itemId: command.payload.itemId,
    target: command.payload.target, commandId: `native:${hash(key)}`, signature: hash(signature) } };
}

function ledgerWire(ledger) {
  if (!isMap(ledger)) fail('native retry ledger unavailable');
  const rows = [...entries(ledger)];
  if (rows.some(row => row.some(value => typeof value !== 'string'))) fail('invalid native retry ledger');
  return JSON.stringify(rows);
}

// Payment is committed to the actual native Map before the optional downstream
// hook. A hook failure never permits a second charge or replays its side effects.
function apply(rt, command, afterCommit) {
  const outer = active.get(rt);
  if (outer) { outer.invalid = true; fail('reentrant native use'); }
  if (afterCommit !== undefined && typeof afterCommit !== 'function') fail('invalid downstream hook');
  const s = rt?.state, room = rt?.room;
  if (!s || !room) fail('runtime unavailable');
  const parsed = envelope(s, command), ledger = rt.seen, beforeLedger = ledgerWire(ledger);
  const prior = get(ledger, parsed.key);
  if (prior !== undefined && prior !== parsed.signature) fail('duplicate command mismatch');
  if (prior === undefined && size(ledger) >= 4096) fail('native retry capacity reached');
  const descriptor = Object.getOwnPropertyDescriptor(rt, 'now'), clock = rt.now;
  if (!descriptor || !Object.hasOwn(descriptor, 'value') || !descriptor.writable || typeof clock !== 'function') fail('clock unavailable');
  const players = s.players, items = s.items, monsters = s.monsters;
  const actor = players?.[command.actor], item = items?.[command.payload.itemId];
  const monsterId = command.payload.target.slice(8), monster = monsters?.[monsterId];
  const namespace = stamp(s), roomWire = JSON.stringify(room), commandWire = parsed.signature;
  const guard = { invalid: false };
  let expectedLedger = beforeLedger, paidStore, paidWire, paid = false;
  const check = () => {
    if (guard.invalid || rt.now !== checkedClock || rt.state !== s || rt.room !== room
      || stamp(s) !== namespace || JSON.stringify(room) !== roomWire
      || s.players !== players || s.items !== items || s.monsters !== monsters
      || players?.[command.actor] !== actor || items?.[command.payload.itemId] !== item
      || monsters?.[monsterId] !== monster || JSON.stringify(command) !== commandWire
      || rt.seen !== ledger || ledgerWire(ledger) !== expectedLedger
      || paid && (s[Control.STORE_KEY] !== paidStore || JSON.stringify(paidStore) !== paidWire)) {
      guard.invalid = true;
      fail('native use context changed');
    }
  };
  function checkedClock(...args) {
    check();
    let at;
    try { at = clock.apply(this, args); } finally { check(); }
    const priorTime = clocks.get(rt);
    if (!safe(at) || priorTime?.state === s && at < priorTime.at) fail('invalid or backward clock');
    clocks.set(rt, { state: s, at });
    return at;
  }
  rt.now = checkedClock;
  active.set(rt, guard);
  try {
    check();
    const priorReceipt = s[Control.STORE_KEY]?.receipts?.find(row => row.commandId === parsed.request.commandId);
    let result;
    if (prior !== undefined || priorReceipt) {
      if (prior === undefined || !priorReceipt) fail('native ledger and paid receipt disagree');
      result = Control.retryPaid(rt, parsed.request, { at: rt.now() });
    } else {
      result = Control.use(rt, parsed.request);
      // No callback or overridable Map method between payment and this write.
      set(ledger, parsed.key, parsed.signature);
      expectedLedger = ledgerWire(ledger);
    }
    paidStore = s[Control.STORE_KEY]; paidWire = JSON.stringify(paidStore); paid = true;
    check();
    if (result.committed) { afterCommit?.(result); check(); }
    return result;
  } finally {
    active.delete(rt);
    if (rt.now === checkedClock) Object.defineProperty(rt, 'now', descriptor);
  }
}

// Trusted loader supplies the detached saved state and native retry ledger.
// Old checkpoints with no I011 usage need no migration. Incomplete old I011
// stores fail closed; dropping their history would refund paid authority.
function validateCheckpoint(state, room, ledger, savedAt) {
  if (!safe(savedAt) || !state || !room) fail('invalid checkpoint time/context');
  ledgerWire(ledger);
  const store = state[Control.STORE_KEY];
  if (store !== undefined && (!Object.hasOwn(store, 'phaseClosed')
    || !Object.hasOwn(store, 'archivedPhases') || !Object.hasOwn(store, 'identities'))) fail('unsupported legacy I011 checkpoint');
  if (!Control.validateState({ state, room }, store, savedAt)
    || store && state.lifecycle !== 'RUNNING' && store.effects.length) fail('invalid control checkpoint');
  const native = new Map();
  for (const [key, signature] of entries(ledger)) {
    let cmd;
    try { cmd = JSON.parse(signature); } catch { fail('invalid native checkpoint command'); }
    if (cmd?.type !== 'use' || !own(state.items?.[cmd.payload?.itemId]?.typeId)) continue;
    const parsed = envelope(state, cmd);
    if (parsed.key !== key || parsed.signature !== signature) fail('native checkpoint envelope mismatch');
    native.set(parsed.request.commandId, parsed.request);
  }
  if (native.size !== (store?.receipts.length || 0)) fail('native checkpoint payment count mismatch');
  for (const receipt of store?.receipts || []) {
    const request = native.get(receipt.commandId);
    if (!request || request.signature !== receipt.signature || request.actorId !== receipt.actorId
      || request.itemId !== receipt.itemId || request.target !== `monster:${receipt.monsterId}`) fail('native checkpoint paid command mismatch');
  }
  return true;
}

function restoreCheckpoint(rt, savedAt) {
  validateCheckpoint(rt.state, rt.room, rt.seen, savedAt);
  if (rt.state[Control.STORE_KEY] && rt.state.lifecycle === 'RUNNING'
    && !Control.bindRestored(rt, savedAt)) fail('restored entity binding rejected');
  clocks.set(rt, { state: rt.state, at: savedAt });
  return true;
}

// This is a clone-only, clock-free projection helper. HTTP epoch verification
// must choose viewerId; passing an arbitrary ID is not authentication.
function project(rt, state, viewerId, { at } = {}) {
  if (state === rt.state) fail('projection requires a detached public clone');
  delete state[Control.STORE_KEY];
  for (const player of Object.values(state.players || {})) delete player.monsterControl;
  for (const monster of Object.values(state.monsters || {})) delete monster.controlInstanceId;
  if (Array.isArray(state.events)) state.events = state.events.filter(event => event.type !== 'monster-control-item-committed');
  if (safe(at) && viewerId && rt.state.players?.[viewerId]?.id === viewerId && state.players?.[viewerId]) {
    state.players[viewerId].monsterControl = Control.snapshot(rt, viewerId, { at });
  }
  return state;
}

module.exports = { own, apply, validateCheckpoint, restoreCheckpoint, project };
