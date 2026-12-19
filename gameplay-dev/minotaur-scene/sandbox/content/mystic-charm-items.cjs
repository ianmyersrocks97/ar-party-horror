'use strict';

// Content Lab Wave 4B: 15 source-grounded mystic & charm items (isolated module).
// Private intel (readings, timed reveals) never enters the event log: it lives in
// the store and reaches only its owner through publicSummary(rt, viewerId).

const DATA = require('./mystic-charm-items.json');
const C = require('./catalog.cjs');
const { currentPhaseId } = require('./phase-identity.cjs');
const STORE_KEY = 'mysticCharmItems';
const ITEMS = new Map(DATA.items.map(row => [row.id, Object.freeze(row)]));
const TIME_LISTS = ['reveals'];
const PHASE_LISTS = ['readings', 'beacons', 'anchorWards', 'curseWards', 'lures', 'taunts', 'mightBuffs'];
const STORE_LISTS = [...TIME_LISTS, ...PHASE_LISTS, 'silentSteps'];
// Which store list each operation writes (null: no lasting state).
const LIST_OF = {
  reveal_next_node: 'readings', reveal_monster_node: 'reveals', reveal_form_and_next_node: 'reveals',
  room_flash_reveal: 'reveals', threshold_curse_ward: 'curseWards', clear_one_affliction: null,
  phase_anchor_lure: 'lures', phase_taunt: 'taunts', bargain_safe_passage: 'anchorWards',
  phase_rally_ward: 'anchorWards', phase_beacon: 'beacons', ally_might_phase_buff: 'mightBuffs',
  might_phase_buff: 'mightBuffs', silent_next_crossing: 'silentSteps'
};
const REVEAL_KIND = { reveal_monster_node: 'monster-node', reveal_form_and_next_node: 'form-next-node', room_flash_reveal: 'flash' };
const ENTRY_KEYS = {
  readings: ['actorId', 'kind', 'monsters', 'readAt', 'roomId', 'phaseId', 'sourceId'],
  reveals: ['actorId', 'audience', 'kind', 'expiresAt', 'sourceId'],
  beacons: ['actorId', 'roomId', 'phaseId', 'sourceId'],
  anchorWards: ['anchorId', 'rally', 'roomId', 'phaseId', 'sourceId'],
  curseWards: ['anchorId', 'roomId', 'phaseId', 'sourceId'],
  lures: ['anchorId', 'roomId', 'phaseId', 'sourceId'],
  taunts: ['actorId', 'roomId', 'phaseId', 'sourceId'],
  mightBuffs: ['actorId', 'bonus', 'grantedBy', 'roomId', 'phaseId', 'sourceId'],
  silentSteps: ['actorId', 'sourceId']
};
const AFFLICTION_TYPES = new Set(['curse', 'panic', 'fear', 'confusion']);
const MAX_ENTRIES = 64;
const MAX_MONSTERS = 16;

const clone = x => JSON.parse(JSON.stringify(x));
const fail = msg => { throw Error(msg); };
const safe = n => Number.isSafeInteger(n) && n >= 0;
const plain = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const text = x => typeof x === 'string' && x.length > 0 && x.length <= 128;
const role = x => C.roles.includes(x);
const emptyStore = () => Object.fromEntries(STORE_LISTS.map(k => [k, []]));
const monsterList = rt => Object.values(rt.state.monsters || {});
const live = rt => (rt?.state?.[STORE_KEY] && rt.state.lifecycle === 'RUNNING' ? rt.state[STORE_KEY] : null);
const alive = (rt, id) => { const p = rt.state.players?.[id]; return Boolean(p?.connected && p.health > 0); };

function itemDefinitions() {
  return DATA.items.map(row => ({
    id: row.id, name: row.name, status: row.status, uses: row.uses, cooldownMs: row.cooldownMs, cost: row.sanityCost,
    targets: [row.target], eligibleScenarios: 'any', source: `${row.source.file}:${row.source.line}`,
    effect: row.effectText, effectKey: row.operation, durationMs: row.durationMs, mysticCharmEffect: true, blockedClauses: []
  }));
}

function instanceIds() {
  return DATA.items.map(row => ({ id: `r2-${row.id.toLowerCase()}-01`, typeId: row.id }));
}

function ensure(rt) {
  if (!plain(rt.state[STORE_KEY])) rt.state[STORE_KEY] = emptyStore();
  const s = rt.state[STORE_KEY];
  for (const k of STORE_LISTS) if (!Array.isArray(s[k])) s[k] = [];
  return s;
}

function reset(rt) {
  if (!rt?.state) return;
  rt.state[STORE_KEY] = emptyStore();
}

function activeTime(list, now) {
  return Array.isArray(list) ? list.filter(x => x && Number.isFinite(x.expiresAt) && now < x.expiresAt) : [];
}

function activePhase(list, rt) {
  const phase = currentPhaseId(rt.state), roomId = rt.state.roomId;
  return Array.isArray(list) ? list.filter(x => x && x.roomId === roomId && x.phaseId === phase) : [];
}

function tick(rt) {
  const s = live(rt);
  if (!s) return 0;
  const now = rt.now();
  let removed = 0;
  for (const k of TIME_LISTS) {
    const before = Array.isArray(s[k]) ? s[k].length : 0;
    s[k] = activeTime(s[k], now);
    removed += before - s[k].length;
  }
  for (const k of PHASE_LISTS) {
    const before = Array.isArray(s[k]) ? s[k].length : 0;
    s[k] = activePhase(s[k], rt);
    removed += before - s[k].length;
  }
  return removed;
}

// ---- Read-only hooks for overseer wiring -------------------------------------

function activeLureAnchor(rt) {
  const s = live(rt);
  if (!s) return null;
  const active = activePhase(s.lures, rt);
  return active.length ? active[active.length - 1].anchorId : null;
}

// D173/D174: no monster may enter a warded anchor (leaving it stays legal).
function canCross(rt, monsterId, fromNode, toNode) {
  const s = live(rt);
  return !s || !activePhase(s.anchorWards, rt).some(x => x.anchorId === toNode);
}

// D171: while a living cap wearer taunts, nobody else is targetable.
function canTarget(rt, monsterId, actorId) {
  const s = live(rt);
  if (!s) return true;
  const taunters = activePhase(s.taunts, rt).filter(x => alive(rt, x.actorId));
  return !taunters.length || taunters.some(x => x.actorId === actorId);
}

// D114: a curse cannot spread through the held threshold anchor.
function canApplyStatus(rt, { subjectType, subjectId, type }) {
  const s = live(rt);
  if (!s || subjectType !== 'anchor' || type !== 'curse') return true;
  return !activePhase(s.curseWards, rt).some(x => x.anchorId === subjectId);
}

function meleeDamageBonus(rt, actorId) {
  const s = live(rt);
  if (!s) return 0;
  return activePhase(s.mightBuffs, rt).filter(x => x.actorId === actorId).reduce((sum, x) => sum + x.bonus, 0);
}

function isNoiseMasked(rt, actorId) {
  const s = live(rt);
  return Boolean(s && s.silentSteps.some(x => x.actorId === actorId));
}

// D191: call once when the primed actor actually crosses; spends the silent step.
function consumeSilentStep(rt, actorId) {
  const s = live(rt);
  if (!s) return false;
  const idx = s.silentSteps.findIndex(x => x.actorId === actorId);
  if (idx < 0) return false;
  const [step] = s.silentSteps.splice(idx, 1);
  rt.event('mystic-silent-step-used', actorId, { sourceId: step.sourceId });
  return true;
}

// No item in this module blocks a health hit; kept for the standard hook surface.
function consumeHealthBlock() {
  return null;
}

// ---- Item use ------------------------------------------------------------------

function isAdjacent(rt, from, to) {
  return from !== to && Array.isArray(rt.room?.graph?.edges) && rt.room.graph.edges.some(e => (e[0] === from && e[1] === to) || (e[0] === to && e[1] === from));
}

// Destinations are limited to catalog roles the monster may legally step to.
function repelMonster(rt, monster, actorNode) {
  const World = require('./world-runtime.cjs');
  const from = monster.nodeRole;
  const legal = n => role(n) && isAdjacent(rt, from, n) && World.canMonsterStep(rt, monster.id, from, n);
  let to = null;
  if (monster.previousNode && legal(monster.previousNode)) {
    to = monster.previousNode;
  } else if (Array.isArray(rt.room?.graph?.edges)) {
    const neighbors = [];
    for (const [a, b] of rt.room.graph.edges) {
      if (a === from) neighbors.push(b); else if (b === from) neighbors.push(a);
    }
    const allowed = neighbors.filter(legal);
    to = allowed.find(n => n !== actorNode) || allowed[0] || null;
  }
  if (!to) return null;
  monster.previousNode = from;
  monster.nodeRole = to;
  return { from, to };
}

function resolveReveal(rt, kind) {
  if (kind === 'form-next-node') {
    return { monsters: monsterList(rt).map(m => ({ monsterId: m.id, species: m.species, kind: m.kind, nextNode: role(m.nextNode) ? m.nextNode : null })) };
  }
  const monsters = monsterList(rt).map(m => ({ monsterId: m.id, nodeRole: m.nodeRole }));
  if (kind !== 'flash') return { monsters };
  return { monsters, players: Object.values(rt.state.players || {}).filter(p => p.connected).map(p => ({ playerId: p.id, nodeRole: p.nodeRole })) };
}

function grantMight(ctx, beneficiaryId, extra = {}) {
  const { rt, row, store, scope } = ctx;
  if (activePhase(store.mightBuffs, rt).some(x => x.actorId === beneficiaryId && x.sourceId === row.id)) fail('That blessing is already active this phase');
  store.mightBuffs.push({ actorId: beneficiaryId, bonus: row.meleeBonus, ...extra, ...scope, sourceId: row.id });
}

const needSelf = target => { if (target !== 'self') fail('Invalid item target'); };
const needOwnAnchor = (actor, target, msg) => { if (!role(actor.nodeRole) || target !== `anchor:${actor.nodeRole}`) fail(msg); };

// Each operation returns { pub, secret }: pub goes to the event log, secret only to the caller.
const OPS = {
  reveal_next_node({ rt, row, store, actorId, target, now, scope }) {
    needSelf(target);
    const monsters = monsterList(rt).map(m => ({ monsterId: m.id, nextNode: role(m.nextNode) ? m.nextNode : null }));
    if (!monsters.length) fail('No monster path to read');
    store.readings = store.readings.filter(x => x.actorId !== actorId || x.sourceId !== row.id);
    store.readings.push({ actorId, kind: 'next-node', monsters, readAt: now, ...scope, sourceId: row.id });
    return { secret: { monsters } };
  },
  reveal_monster_node: ctx => timedReveal(ctx, 'self', 'actor'),
  reveal_form_and_next_node: ctx => timedReveal(ctx, 'self', 'actor'),
  room_flash_reveal: ctx => timedReveal(ctx, 'room', 'all'),
  threshold_curse_ward({ row, store, actor, target, scope }) {
    if (actor.nodeRole !== 'tribute-door' || target !== 'anchor:tribute-door') fail('Leviathan Cross must be held at the tribute-door anchor');
    store.curseWards.push({ anchorId: 'tribute-door', ...scope, sourceId: row.id });
    return { pub: { anchorId: 'tribute-door' } };
  },
  clear_one_affliction({ rt, actorId, target, now }) {
    needSelf(target);
    for (const list of [rt.state.worldEffects?.statuses, rt.state.statusCleanseItems?.statuses]) {
      if (!Array.isArray(list)) continue;
      const idx = list.findIndex(e => e && e.subjectType === 'player' && e.subjectId === actorId && AFFLICTION_TYPES.has(e.type) && (!Number.isFinite(e.expiresAt) || now < e.expiresAt));
      if (idx >= 0) return { pub: { clearedType: list.splice(idx, 1)[0].type } };
    }
    return fail('No affliction to clear');
  },
  phase_anchor_lure({ rt, row, store, actor, target, scope }) {
    needOwnAnchor(actor, target, 'Stand at your selected anchor to place the idol');
    store.lures.push({ anchorId: actor.nodeRole, ...scope, sourceId: row.id });
    for (const m of monsterList(rt)) {
      m.targetId = null;
      if (isAdjacent(rt, m.nodeRole, actor.nodeRole)) m.nextNode = actor.nodeRole;
    }
    return { pub: { anchorId: actor.nodeRole } };
  },
  phase_taunt({ rt, row, store, actorId, target, scope }) {
    needSelf(target);
    store.taunts = store.taunts.filter(x => x.actorId !== actorId);
    store.taunts.push({ actorId, ...scope, sourceId: row.id });
    const World = require('./world-runtime.cjs');
    const tauntedMonsterIds = [];
    for (const m of monsterList(rt)) {
      if (World.canTarget(rt, m.id, actorId)) { m.targetId = actorId; tauntedMonsterIds.push(m.id); }
    }
    return { pub: { tauntedMonsterIds } };
  },
  bargain_safe_passage({ rt, row, store, actor, target, scope }) {
    needOwnAnchor(actor, target, 'Stand at your selected anchor to offer the tower token');
    store.anchorWards.push({ anchorId: actor.nodeRole, rally: false, ...scope, sourceId: row.id });
    const repelled = [];
    for (const m of monsterList(rt)) {
      if (m.nodeRole !== actor.nodeRole) continue;
      const moved = repelMonster(rt, m, actor.nodeRole);
      if (moved) { m.targetId = null; repelled.push({ monsterId: m.id, ...moved }); }
    }
    return { pub: { anchorId: actor.nodeRole, repelled } };
  },
  phase_rally_ward({ row, store, actor, target, scope }) {
    needOwnAnchor(actor, target, 'Stand at your selected anchor to hang the banner');
    store.anchorWards.push({ anchorId: actor.nodeRole, rally: true, ...scope, sourceId: row.id });
    return { pub: { anchorId: actor.nodeRole } };
  },
  phase_beacon({ row, store, actorId, target, scope }) {
    needSelf(target);
    store.beacons = store.beacons.filter(x => x.actorId !== actorId);
    store.beacons.push({ actorId, ...scope, sourceId: row.id });
    return {};
  },
  ally_might_phase_buff(ctx) {
    const { rt, row, actor, actorId, target } = ctx;
    if (typeof target !== 'string' || !target.startsWith('player:') || target.length <= 7) fail('Choose a teammate at your anchor');
    const targetId = target.slice(7), teammate = rt.state.players?.[targetId];
    if (!teammate || targetId === actorId || !alive(rt, targetId) || teammate.nodeRole !== actor.nodeRole) {
      fail('Target must be a different living teammate at your anchor');
    }
    grantMight(ctx, targetId, { grantedBy: actorId });
    return { pub: { targetId, meleeBonus: row.meleeBonus } };
  },
  might_phase_buff(ctx) {
    needSelf(ctx.target);
    grantMight(ctx, ctx.actorId);
    return { pub: { meleeBonus: ctx.row.meleeBonus } };
  },
  silent_next_crossing({ row, store, actorId, target }) {
    needSelf(target);
    if (store.silentSteps.some(x => x.actorId === actorId)) fail('Silent step already primed');
    store.silentSteps.push({ actorId, sourceId: row.id });
    return {};
  }
};

function timedReveal({ rt, row, store, actorId, target, now }, wantTarget, audience) {
  if (target !== wantTarget) fail('Invalid item target');
  if (!monsterList(rt).length) fail('No monster to reveal');
  const kind = REVEAL_KIND[row.operation], expiresAt = now + row.durationMs;
  store.reveals.push({ actorId, audience, kind, expiresAt, sourceId: row.id });
  // A flash is shown to everyone anyway; actor-only reveals stay out of the event log.
  return audience === 'all' ? { pub: { expiresAt } } : { pub: { expiresAt }, secret: resolveReveal(rt, kind) };
}

function restoreInPlace(target, snap) {
  for (const k of Object.keys(target)) delete target[k];
  Object.assign(target, snap);
}

function useItem(rt, { actorId, itemId, target }) {
  if (rt.state.lifecycle !== 'RUNNING') fail('Scenario is not running');
  const actor = rt.state.players?.[actorId], item = rt.state.items?.[itemId];
  if (!actor || !actor.connected) fail('Connected participant required');
  if (actor.health <= 0) fail('Downed participants cannot act');
  if (!item || item.owner !== actorId || !Array.isArray(actor.inventory) || !actor.inventory.includes(itemId)) fail('Item not owned');
  const row = ITEMS.get(item.typeId);
  if (!row) fail('Unknown mystic/charm item');
  if (item.spent || item.uses <= 0) fail('Item exhausted');
  const now = rt.now();
  if (now < (item.readyAt || 0)) fail('Item cooling down');
  if (actor.sanity < row.sanityCost) fail('Insufficient Sanity');

  // Snapshot everything an operation may touch; a failed use leaves no trace.
  const hadStore = Object.hasOwn(rt.state, STORE_KEY);
  const oldStore = hadStore ? clone(rt.state[STORE_KEY]) : undefined;
  const oldSanity = actor.sanity;
  const oldItem = clone(item);
  const oldMonsters = clone(rt.state.monsters || {});
  const oldWorldEffects = rt.state.worldEffects ? clone(rt.state.worldEffects) : undefined;
  const oldCleanse = rt.state.statusCleanseItems ? clone(rt.state.statusCleanseItems) : undefined;
  const events = Array.isArray(rt.state.events) ? rt.state.events : null;
  const oldEvents = events ? events.length : 0, eventList = events ? events.slice() : null;

  try {
    const store = ensure(rt);
    const scope = { roomId: rt.state.roomId, phaseId: currentPhaseId(rt.state) };
    const op = OPS[row.operation];
    if (!op) fail('Unsupported mystic/charm operation');
    const { pub = {}, secret = null } = op({ rt, row, store, actor, actorId, target, now, scope });
    const result = { sourceId: row.id, operation: row.operation, ...pub };

    actor.sanity -= row.sanityCost;
    item.uses--;
    item.spent = item.uses === 0;
    item.readyAt = now + row.cooldownMs;
    rt.event('mystic-charm-item-used', actorId, { itemId, target, usesRemaining: item.uses, ...result });
    return secret ? { ...result, ...secret } : result;
  } catch (err) {
    if (hadStore) rt.state[STORE_KEY] = oldStore; else delete rt.state[STORE_KEY];
    actor.sanity = oldSanity;
    restoreInPlace(item, oldItem);
    for (const [id, snap] of Object.entries(oldMonsters)) if (rt.state.monsters?.[id]) restoreInPlace(rt.state.monsters[id], snap);
    if (oldWorldEffects !== undefined) restoreInPlace(rt.state.worldEffects, oldWorldEffects);
    if (oldCleanse !== undefined) restoreInPlace(rt.state.statusCleanseItems, oldCleanse);
    if (events) {
      // Normal case: drop what this use appended. If the 500-event log rotated, restore it whole.
      if (events[0] === eventList[0]) events.splice(oldEvents); else events.splice(0, events.length, ...eventList);
    }
    throw err;
  }
}

// ---- Checkpoints ---------------------------------------------------------------

// Static deep validation; with rt it also checks players, monsters and clock bounds.
function validateState(store, rt) {
  if (store === undefined) return true;
  if (!plain(store)) fail('Invalid mystic/charm checkpoint store');
  for (const k of Object.keys(store)) if (!STORE_LISTS.includes(k)) fail(`Unknown mystic/charm checkpoint list ${k}`);
  const players = rt?.state?.players, monsters = rt?.state?.monsters;
  const now = rt && typeof rt.now === 'function' ? rt.now() : null;
  const knownPlayer = id => text(id) && (!players || Object.hasOwn(players, id));
  const scoped = e => text(e.roomId) && text(e.phaseId);
  const shapes = {
    readings: e => knownPlayer(e.actorId) && e.kind === 'next-node' && scoped(e) && safe(e.readAt) && (now === null || e.readAt <= now)
      && Array.isArray(e.monsters) && e.monsters.length > 0 && e.monsters.length <= MAX_MONSTERS
      && e.monsters.every(m => plain(m) && Object.keys(m).every(key => key === 'monsterId' || key === 'nextNode')
        && text(m.monsterId) && (!monsters || Object.hasOwn(monsters, m.monsterId)) && (m.nextNode === null || role(m.nextNode))),
    reveals: (e, row) => knownPlayer(e.actorId) && e.kind === REVEAL_KIND[row.operation] && e.audience === (e.kind === 'flash' ? 'all' : 'actor')
      && safe(e.expiresAt) && (now === null || e.expiresAt <= now + row.durationMs),
    beacons: e => knownPlayer(e.actorId) && scoped(e),
    anchorWards: (e, row) => role(e.anchorId) && scoped(e) && e.rally === (row.operation === 'phase_rally_ward'),
    curseWards: e => role(e.anchorId) && scoped(e),
    lures: e => role(e.anchorId) && scoped(e),
    taunts: e => knownPlayer(e.actorId) && scoped(e),
    mightBuffs: (e, row) => knownPlayer(e.actorId) && scoped(e) && e.bonus === row.meleeBonus
      && (row.operation === 'ally_might_phase_buff' ? knownPlayer(e.grantedBy) && e.grantedBy !== e.actorId : e.grantedBy === undefined),
    silentSteps: e => knownPlayer(e.actorId)
  };
  for (const k of STORE_LISTS) {
    const list = store[k];
    if (!Array.isArray(list) || list.length > MAX_ENTRIES) fail(`Invalid mystic/charm checkpoint ${k}`);
    for (const e of list) {
      if (!plain(e) || !Object.keys(e).every(key => ENTRY_KEYS[k].includes(key))) fail(`Invalid mystic/charm entry in ${k}`);
      const row = ITEMS.get(e.sourceId);
      if (!row || LIST_OF[row.operation] !== k || !shapes[k](e, row)) fail(`Invalid mystic/charm entry in ${k}`);
    }
  }
  return true;
}

function pack(rt) {
  const store = rt?.state?.[STORE_KEY];
  if (store === undefined) return null;
  validateState(store, rt);
  return { version: DATA.version, store: clone(store) };
}

// Validates fully before touching state. By default it prunes dead entries and logs the
// restore; suppressConsequences installs the checkpoint verbatim with no event.
function unpack(rt, data, { suppressConsequences = false } = {}) {
  if (!rt?.state) fail('Runtime state required');
  if (data === null || data === undefined) {
    delete rt.state[STORE_KEY];
    return { restored: false, pruned: 0 };
  }
  if (!plain(data) || data.version !== DATA.version || data.store === undefined) fail('Invalid mystic/charm checkpoint');
  validateState(data.store, rt);
  rt.state[STORE_KEY] = clone(data.store);
  if (suppressConsequences) return { restored: true, pruned: 0 };
  const pruned = tick(rt);
  rt.event('mystic-charm-items-restored', null, { pruned });
  return { restored: true, pruned };
}

// ---- Per-viewer view -----------------------------------------------------------

function publicSummary(rt, viewerId) {
  const s = live(rt);
  if (!s) {
    return { readings: [], reveals: [], beacons: [], rallyAnchors: [], wardedAnchors: [], curseWardedAnchors: [], lureAnchor: null, tauntActorIds: [], meleeBonus: 0, silentStepPrimed: false };
  }
  const wards = activePhase(s.anchorWards, rt);
  return {
    // Private: only the reader/caster sees these (a flash is for everyone).
    readings: activePhase(s.readings, rt).filter(x => x.actorId === viewerId)
      .map(x => ({ sourceId: x.sourceId, kind: x.kind, monsters: clone(x.monsters), readAt: x.readAt })),
    reveals: activeTime(s.reveals, rt.now()).filter(x => x.audience === 'all' || x.actorId === viewerId)
      .map(x => ({ sourceId: x.sourceId, kind: x.kind, expiresAt: x.expiresAt, ...resolveReveal(rt, x.kind) })),
    // Public by design.
    beacons: activePhase(s.beacons, rt).filter(x => rt.state.players?.[x.actorId]?.connected)
      .map(x => ({ actorId: x.actorId, nodeRole: rt.state.players[x.actorId].nodeRole })),
    rallyAnchors: [...new Set(wards.filter(x => x.rally).map(x => x.anchorId))],
    wardedAnchors: [...new Set(wards.map(x => x.anchorId))],
    curseWardedAnchors: [...new Set(activePhase(s.curseWards, rt).map(x => x.anchorId))],
    lureAnchor: activeLureAnchor(rt),
    tauntActorIds: [...new Set(activePhase(s.taunts, rt).filter(x => alive(rt, x.actorId)).map(x => x.actorId))],
    meleeBonus: meleeDamageBonus(rt, viewerId),
    silentStepPrimed: isNoiseMasked(rt, viewerId)
  };
}

module.exports = {
  STORE_KEY, DATA, ITEMS, itemDefinitions, instanceIds, ensure, reset, tick,
  canCross, canTarget, activeLureAnchor, consumeHealthBlock, useItem, pack, unpack, publicSummary,
  // Extra hooks this module's items need, plus the names the sibling modules use.
  canApplyStatus, meleeDamageBonus, isNoiseMasked, consumeSilentStep,
  use: useItem, validateState, snapshot: publicSummary
};
