'use strict';

const DATA = require('./lure-ceasefire-items.json');
const C_ROLES = ['hall', 'hall-fork', 'tribute-door', 'spine', 'corner-a', 'corner-b', 'mouth'];
const STORE_KEY = 'lureCeasefireItems';
const ITEMS = new Map(DATA.items.map(row => [row.id, Object.freeze(row)]));
const STORE_LISTS = ['ceasefires', 'lures', 'backoffs', 'freezes', 'lights'];
const clone = x => JSON.parse(JSON.stringify(x));
const fail = msg => { throw Error(msg); };
const safe = n => Number.isSafeInteger(n) && n >= 0;

function ensure(rt) {
  if (!rt.state[STORE_KEY] || typeof rt.state[STORE_KEY] !== 'object' || Array.isArray(rt.state[STORE_KEY])) {
    rt.state[STORE_KEY] = { ceasefires: [], lures: [], backoffs: [], freezes: [], lights: [] };
  }
  const s = rt.state[STORE_KEY];
  for (const k of STORE_LISTS) {
    if (!Array.isArray(s[k])) s[k] = [];
  }
  return s;
}

function reset(rt) {
  if (!rt?.state) return;
  rt.state[STORE_KEY] = { ceasefires: [], lures: [], backoffs: [], freezes: [], lights: [] };
}

function activeTime(list, now) {
  return Array.isArray(list) ? list.filter(x => x && Number.isFinite(x.expiresAt) && now < x.expiresAt) : [];
}

function tick(rt) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || rt.state.lifecycle !== 'RUNNING') return 0;
  const now = rt.now();
  let removed = 0;
  for (const k of STORE_LISTS) {
    const before = Array.isArray(s[k]) ? s[k].length : 0;
    s[k] = activeTime(s[k], now);
    removed += before - s[k].length;
  }
  return removed;
}

function ceasefireActive(rt) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || rt.state.lifecycle !== 'RUNNING') return false;
  return activeTime(s.ceasefires, rt.now()).some(x => x.roomId === rt.state.roomId);
}

function activeLureAnchor(rt) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || rt.state.lifecycle !== 'RUNNING') return null;
  const active = activeTime(s.lures, rt.now());
  return active.length ? active[active.length - 1].anchorId : null;
}

function lightAt(rt, anchorId) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || rt.state.lifecycle !== 'RUNNING') return false;
  return activeTime(s.lights, rt.now()).some(x => x.anchorId === anchorId);
}

function canTarget(rt, monsterId) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || rt.state.lifecycle !== 'RUNNING') return true;
  const now = rt.now();
  if (activeTime(s.ceasefires, now).some(x => x.roomId === rt.state.roomId)) return false;
  if (activeTime(s.backoffs, now).some(x => !monsterId || x.monsterId === monsterId)) return false;
  return true;
}

function canCross(rt, monsterId, fromNode, toNode) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || rt.state.lifecycle !== 'RUNNING') return true;
  const now = rt.now();
  if (activeTime(s.ceasefires, now).some(x => x.roomId === rt.state.roomId)) return false;
  if (activeTime(s.freezes, now).some(x => x.monsterId === monsterId && x.pinnedNode === fromNode)) return false;
  if (activeTime(s.backoffs, now).some(x => x.monsterId === monsterId && x.blockedNode === toNode)) return false;
  return true;
}

function isAdjacent(rt, from, to) {
  return from !== to && Array.isArray(rt.room?.graph?.edges) && rt.room.graph.edges.some(e => (e[0] === from && e[1] === to) || (e[0] === to && e[1] === from));
}

function repelMonster(rt, monster, actorNode) {
  const World = require('./world-runtime.cjs');
  const from = monster.nodeRole;
  let to = null;
  if (monster.previousNode && monster.previousNode !== from && C_ROLES.includes(monster.previousNode) && isAdjacent(rt, from, monster.previousNode) && World.canMonsterStep(rt, monster.id, from, monster.previousNode)) {
    to = monster.previousNode;
  } else if (Array.isArray(rt.room?.graph?.edges)) {
    const neighbors = [];
    for (const [a, b] of rt.room.graph.edges) {
      if (a === from && b !== from && C_ROLES.includes(b)) neighbors.push(b);
      else if (b === from && a !== from && C_ROLES.includes(a)) neighbors.push(a);
    }
    const allowed = neighbors.filter(n => World.canMonsterStep(rt, monster.id, from, n));
    to = allowed.find(n => n !== actorNode) || allowed[0] || null;
  }
  if (!to) return null;
  monster.previousNode = from;
  monster.nodeRole = to;
  return { from, to };
}

function requireMonster(rt, target) {
  if (typeof target !== 'string' || !target.startsWith('monster:') || target.length <= 8) fail('Choose a named monster');
  const monsterId = target.slice(8), monster = rt.state.monsters?.[monsterId];
  if (!monster) fail('Unknown monster');
  return { monsterId, monster };
}

function use(rt, { actorId, itemId, target }) {
  if (rt.state.lifecycle !== 'RUNNING') fail('Scenario is not running');
  const actor = rt.state.players?.[actorId], item = rt.state.items?.[itemId];
  if (!actor || !actor.connected) fail('Connected participant required');
  if (actor.health <= 0) fail('Downed participants cannot act');
  if (!item || item.owner !== actorId || !actor.inventory.includes(itemId)) fail('Item not owned');
  const row = ITEMS.get(item.typeId);
  if (!row) fail('Unknown lure/ceasefire item');
  if (item.spent || item.uses <= 0) fail('Item exhausted');
  const now = rt.now();
  if (now < (item.readyAt || 0)) fail('Item cooling down');
  if (actor.sanity < row.sanityCost) fail('Insufficient Sanity');

  const hadStore = Object.hasOwn(rt.state, STORE_KEY);
  const oldStore = hadStore ? clone(rt.state[STORE_KEY]) : undefined;
  const oldSanity = actor.sanity;
  const oldItem = clone(item);
  const oldMonsters = clone(rt.state.monsters);
  const oldEvents = Array.isArray(rt.state.events) ? rt.state.events.slice() : null;

  try {
    const store = ensure(rt);
    const result = { sourceId: row.id, operation: row.operation };

    if (row.operation === 'room_ceasefire') {
      if (target !== 'room') fail('Invalid item target');
      actor.sanity -= row.sanityCost;
      store.ceasefires.push({ roomId: rt.state.roomId, expiresAt: now + row.durationMs, sourceId: row.id });
      for (const m of Object.values(rt.state.monsters || {})) m.targetId = null;
      result.roomId = rt.state.roomId;
      result.expiresAt = now + row.durationMs;
    } else if (row.operation === 'anchor_lure') {
      let anchorId = null;
      if (row.target === 'anchor:self') {
        if (target !== `anchor:${actor.nodeRole}`) fail('Stand at your selected anchor to place this lure');
        anchorId = actor.nodeRole;
      } else {
        if (typeof target !== 'string' || !target.startsWith('anchor:')) fail('Choose a valid room anchor');
        anchorId = target.slice(7);
        if (!C_ROLES.includes(anchorId)) fail('Unknown anchor');
      }
      actor.sanity -= row.sanityCost;
      store.lures.push({ anchorId, expiresAt: now + row.durationMs, sourceId: row.id });
      for (const m of Object.values(rt.state.monsters || {})) {
        m.targetId = null;
        m.nextNode = anchorId;
      }
      if (row.wholeHouseNoise) {
        rt.event('whole-house-noise', actorId, { sourceId: row.id, anchorId, simulated: true });
      }
      result.anchorId = anchorId;
      result.expiresAt = now + row.durationMs;
    } else if (row.operation === 'repel_and_light') {
      const { monsterId, monster } = requireMonster(rt, target);
      actor.sanity -= row.sanityCost;
      const moved = repelMonster(rt, monster, actor.nodeRole);
      store.lights.push({ anchorId: actor.nodeRole, expiresAt: now + row.durationMs, sourceId: row.id });
      result.monsterId = monsterId;
      result.anchorId = actor.nodeRole;
      result.expiresAt = now + row.durationMs;
      if (moved) { result.repelFrom = moved.from; result.repelTo = moved.to; }
    } else if (row.operation === 'repel_monster') {
      const { monsterId, monster } = requireMonster(rt, target);
      actor.sanity -= row.sanityCost;
      const moved = repelMonster(rt, monster, actor.nodeRole);
      result.monsterId = monsterId;
      if (moved) { result.repelFrom = moved.from; result.repelTo = moved.to; }
    } else if (row.operation === 'repel_and_backoff') {
      const { monsterId, monster } = requireMonster(rt, target);
      actor.sanity -= row.sanityCost;
      const moved = repelMonster(rt, monster, actor.nodeRole);
      monster.targetId = null;
      store.backoffs.push({ monsterId, blockedNode: actor.nodeRole, expiresAt: now + row.durationMs, sourceId: row.id });
      result.monsterId = monsterId;
      result.blockedNode = actor.nodeRole;
      result.expiresAt = now + row.durationMs;
      if (moved) { result.repelFrom = moved.from; result.repelTo = moved.to; }
    } else if (row.operation === 'freeze_monster') {
      const { monsterId, monster } = requireMonster(rt, target);
      const duration = monster.kind === 'boss' ? row.bossBreakFreeMs : row.durationMs;
      actor.sanity -= row.sanityCost;
      store.freezes.push({ monsterId, pinnedNode: monster.nodeRole, expiresAt: now + duration, sourceId: row.id });
      result.monsterId = monsterId;
      result.durationMs = duration;
      result.expiresAt = now + duration;
    } else {
      fail('Unsupported lure/ceasefire operation');
    }

    item.uses--;
    item.spent = item.uses === 0;
    item.readyAt = now + row.cooldownMs;
    rt.event('lure-ceasefire-item-used', actorId, { itemId, sourceId: row.id, target, usesRemaining: item.uses, ...result });
    return result;
  } catch (err) {
    if (hadStore) rt.state[STORE_KEY] = oldStore; else delete rt.state[STORE_KEY];
    actor.sanity = oldSanity;
    rt.state.items[itemId] = oldItem;
    rt.state.monsters = oldMonsters;
    if (oldEvents && Array.isArray(rt.state.events)) rt.state.events.splice(0, rt.state.events.length, ...oldEvents);
    throw err;
  }
}

function validateState(store) {
  if (store === undefined) return true;
  if (!store || typeof store !== 'object' || Array.isArray(store)) fail('Invalid lure/ceasefire checkpoint store');
  for (const k of STORE_LISTS) {
    if (!Array.isArray(store[k])) fail(`Invalid lure/ceasefire checkpoint ${k}`);
    for (const e of store[k]) if (!e || typeof e !== 'object' || Array.isArray(e) || !safe(e.expiresAt)) fail(`Invalid lure/ceasefire expiry in ${k}`);
  }
  return true;
}

function snapshot(rt) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || rt.state.lifecycle !== 'RUNNING') return { ceasefireActive: false, lureAnchor: null, backedOffMonsterIds: [], frozenMonsterIds: [] };
  const now = rt.now();
  return {
    ceasefireActive: activeTime(s.ceasefires, now).some(x => x.roomId === rt.state.roomId),
    lureAnchor: activeLureAnchor(rt),
    backedOffMonsterIds: [...new Set(activeTime(s.backoffs, now).map(x => x.monsterId))],
    frozenMonsterIds: [...new Set(activeTime(s.freezes, now).map(x => x.monsterId))]
  };
}

module.exports = {
  DATA, ITEMS, STORE_KEY, use, tick, reset, ceasefireActive, activeLureAnchor,
  lightAt, canTarget, canCross, validateState, snapshot
};
