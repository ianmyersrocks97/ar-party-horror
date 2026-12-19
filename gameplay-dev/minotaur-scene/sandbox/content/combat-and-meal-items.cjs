'use strict';

const DATA = require('./combat-and-meal-items.json');
const Professions = require('./professions.cjs');
const C = require('./catalog.cjs');
const Extra = require('./extra-haunts.cjs');
const STORE_KEY = 'combatMealItems';
const ITEMS = new Map(DATA.items.map(row => [row.id, Object.freeze(row)]));
const clone = x => JSON.parse(JSON.stringify(x));
const fail = msg => { throw Error(msg); };
const safe = n => Number.isSafeInteger(n) && n >= 0;

function ensure(rt) {
  if (!rt.state[STORE_KEY] || typeof rt.state[STORE_KEY] !== 'object' || Array.isArray(rt.state[STORE_KEY])) {
    rt.state[STORE_KEY] = { pauses: [], pins: [], bunkers: [], lights: [] };
  }
  const s = rt.state[STORE_KEY];
  for (const k of ['pauses', 'pins', 'bunkers', 'lights']) if (!Array.isArray(s[k])) s[k] = [];
  return s;
}

function activeList(list, now) {
  return Array.isArray(list) ? list.filter(e => e && Number.isFinite(e.expiresAt) && now < e.expiresAt) : [];
}

function tick(rt) {
  const s = rt?.state?.[STORE_KEY];
  if (!s) return 0;
  const now = rt.now();
  let removed = 0;
  for (const k of ['pauses', 'pins', 'bunkers', 'lights']) {
    const before = Array.isArray(s[k]) ? s[k].length : 0;
    s[k] = activeList(s[k], now);
    removed += before - s[k].length;
  }
  return removed;
}

function reset(rt) {
  if (!rt?.state) return;
  rt.state[STORE_KEY] = { pauses: [], pins: [], bunkers: [], lights: [] };
}

function bunkerActive(rt, roomId = rt.state.roomId) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || rt.state.lifecycle !== 'RUNNING') return false;
  const now = rt.now();
  return activeList(s.bunkers, now).some(b => b.roomId === roomId);
}

function pausedInRoom(rt, roomId = rt.state.roomId) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || rt.state.lifecycle !== 'RUNNING') return false;
  const now = rt.now();
  return activeList(s.pauses, now).some(p => p.roomId === roomId);
}

function canTarget(rt, monsterId, actorId) {
  if (!rt?.state?.[STORE_KEY] || rt.state.lifecycle !== 'RUNNING') return true;
  const actor = rt.state.players?.[actorId];
  const roomId = actor?.roomId || rt.state.roomId;
  return !bunkerActive(rt, roomId) && !pausedInRoom(rt, roomId);
}

function canCross(rt, monsterId, fromNode) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || rt.state.lifecycle !== 'RUNNING') return true;
  const now = rt.now();
  const roomId = rt.state.roomId;
  if (activeList(s.bunkers, now).some(b => b.roomId === roomId)) return false;
  if (activeList(s.pauses, now).some(p => p.roomId === roomId)) return false;
  if (activeList(s.pins, now).some(p => p.monsterId === monsterId && p.pinnedNode === fromNode)) return false;
  return true;
}

function lightAt(rt, anchorId) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || rt.state.lifecycle !== 'RUNNING') return false;
  const now = rt.now();
  return activeList(s.lights, now).some(l => l.anchorId === anchorId);
}

function distancesFrom(room, origin) {
  const dist = new Map([[origin, 0]]), queue = [origin];
  for (let i = 0; i < queue.length; i++) {
    const at = queue[i];
    for (const [a, b] of room.graph.edges || []) {
      const next = a === at ? b : b === at ? a : null;
      if (next && C.roles.includes(next) && !dist.has(next)) {
        dist.set(next, dist.get(at) + 1);
        queue.push(next);
      }
    }
  }
  return dist;
}

function repelMonster(rt, monster, actorNode) {
  const World = require('./world-runtime.cjs');
  const from = monster.nodeRole;
  const adj = (rt.room?.graph?.edges || [])
    .map(([a, b]) => (a === from ? b : b === from ? a : null))
    .filter(n => n && C.roles.includes(n) && World.canMonsterStep(rt, monster.id, from, n));
  if (!adj.length) return from;
  const dist = distancesFrom(rt.room, actorNode);
  adj.sort((a, b) => (dist.get(b) ?? -1) - (dist.get(a) ?? -1) || a.localeCompare(b));
  monster.previousNode = from;
  monster.nodeRole = adj[0];
  monster.targetId = null;
  return monster.nodeRole;
}

function use(rt, { actorId, itemId, target }) {
  if (rt.state.lifecycle !== 'RUNNING') fail('Scenario is not running');
  const actor = rt.state.players?.[actorId], item = rt.state.items?.[itemId];
  if (!actor || !actor.connected) fail('Connected participant required');
  if (actor.health <= 0) fail('Downed participants cannot act');
  if (!item || item.owner !== actorId || !actor.inventory.includes(itemId)) fail('Item not owned');
  const row = ITEMS.get(item.typeId);
  if (!row) fail('Unknown combat/meal item');
  if (item.spent || item.uses <= 0) fail('Item exhausted');
  const now = rt.now();
  if (now < (item.readyAt || 0)) fail('Item cooling down');
  if (actor.sanity < row.sanityCost) fail('Insufficient Sanity');

  const hadStore = Object.hasOwn(rt.state, STORE_KEY);
  const oldStore = hadStore ? clone(rt.state[STORE_KEY]) : undefined;
  const oldPlayers = clone(rt.state.players);
  const oldMonsters = clone(rt.state.monsters);
  const oldItem = clone(item);
  const oldEffects = clone(rt.state.effects);
  const oldObj = clone(rt.state.objective);
  const oldWeb = rt.state.extensions?.webHaunts ? clone(rt.state.extensions.webHaunts) : undefined;
  const oldEvents = Array.isArray(rt.state.events) ? rt.state.events.slice() : null;

  try {
    let result = { sourceId: row.id, operation: row.operation };
    const livingAtNode = Object.values(rt.state.players).filter(p => p.connected && p.health > 0 && p.nodeRole === actor.nodeRole);
    const livingAll = Object.values(rt.state.players).filter(p => p.connected && p.health > 0);

    if (row.operation === 'shared_group_meal') {
      if (target !== 'anchor-group') fail('Invalid item target');
      if (row.requireAllLiving) {
        if (livingAtNode.length !== livingAll.length) fail('Gather all living connected players at this anchor to share');
        if (row.forbidRunning && livingAtNode.some(p => p.movementMode === 'running')) fail('Participants must sit calmly (not running) to share');
      } else if (livingAtNode.length < (row.minGathered || 2)) {
        fail('Gather at least two living players at this anchor to share');
      }
      actor.sanity -= row.sanityCost;
      for (const recipient of livingAtNode) {
        const bonus = Professions.healingBonuses(actor, recipient, row, row.healthDelta, row.sanityDelta);
        recipient.health = Math.min(100, recipient.health + row.healthDelta + bonus.health);
        recipient.sanity = Math.min(100, recipient.sanity + row.sanityDelta + bonus.sanity);
      }
      result.recipients = livingAtNode.map(p => p.id);
    } else if (row.operation === 'room_bunker_lock') {
      if (target !== 'room') fail('Invalid item target');
      actor.sanity -= row.sanityCost;
      const store = ensure(rt);
      store.bunkers.push({ roomId: rt.state.roomId, expiresAt: now + row.durationMs, sourceId: row.id });
      for (const m of Object.values(rt.state.monsters || {})) m.targetId = null;
      for (const recipient of livingAll) {
        const bonus = Professions.healingBonuses(actor, recipient, row, 0, row.sanityDelta);
        recipient.sanity = Math.min(100, recipient.sanity + row.sanityDelta + bonus.sanity);
      }
      result.expiresAt = now + row.durationMs;
    } else if (row.operation === 'lullaby_pause_and_calm') {
      if (target !== 'room') fail('Invalid item target');
      actor.sanity -= row.sanityCost;
      const store = ensure(rt);
      store.pauses.push({ roomId: rt.state.roomId, expiresAt: now + row.durationMs, sourceId: row.id });
      for (const m of Object.values(rt.state.monsters || {})) m.targetId = null;
      for (const recipient of livingAll) {
        const bonus = Professions.healingBonuses(actor, recipient, row, 0, row.sanityDelta);
        recipient.sanity = Math.min(100, recipient.sanity + row.sanityDelta + bonus.sanity);
      }
      result.expiresAt = now + row.durationMs;
    } else if (row.operation === 'weapon_strike' || row.operation === 'stun_weapon_strike' || row.operation === 'silver_stun_strike') {
      if (target !== 'boss') fail('Weapon target must be the named creature');
      if (rt.state.scenarioId === Extra.FLOOD) fail('The Flood has no creature to damage or stun');
      actor.sanity -= row.sanityCost;
      rt.applyCreatureDamage(actorId, itemId, row, 'boss');
      if (row.operation === 'stun_weapon_strike') {
        rt.state.effects.suppressionUntil = Math.max(rt.state.effects.suppressionUntil || 0, now + row.durationMs);
      } else if (row.operation === 'silver_stun_strike') {
        const stunMs = rt.state.scenarioId === 'H6-03.werewolf-restraint' ? row.durationMs : 2000;
        rt.state.effects.suppressionUntil = Math.max(rt.state.effects.suppressionUntil || 0, now + stunMs);
      }
    } else if (row.operation === 'pin_and_strike' || row.operation === 'strike_and_repel' || row.operation === 'sunlight_strike_repel') {
      if (rt.state.scenarioId === Extra.FLOOD) fail('The Flood has no creature to damage or stun');
      if (typeof target !== 'string' || !target.startsWith('monster:') || target.length <= 8) fail('Choose a named monster');
      const monsterId = target.slice(8), monster = rt.state.monsters?.[monsterId];
      if (!monster) fail('Unknown monster');
      actor.sanity -= row.sanityCost;
      rt.applyCreatureDamage(actorId, itemId, row, target);
      if (row.operation === 'pin_and_strike') {
        const store = ensure(rt);
        store.pins.push({ monsterId, pinnedNode: monster.nodeRole, expiresAt: now + row.durationMs, sourceId: row.id });
        result.pinnedNode = monster.nodeRole;
      } else {
        result.repelledTo = repelMonster(rt, monster, actor.nodeRole);
        if (row.operation === 'sunlight_strike_repel') {
          const store = ensure(rt);
          store.lights.push({ anchorId: actor.nodeRole, expiresAt: now + row.durationMs, sourceId: row.id });
          result.litAnchor = actor.nodeRole;
        }
      }
    } else if (row.operation === 'unweave_web') {
      if (target !== `anchor:${actor.nodeRole}`) fail('Use Athena\'s Shuttle at your current anchor');
      const webMap = { 'hall-fork': 'web-1', 'corner-a': 'web-2', 'corner-b': 'web-3' };
      if (rt.state.scenarioId === 'H7-03.guardian-wakes') {
        const webRole = webMap[actor.nodeRole];
        if (!webRole || (rt.state.objective.websCut || []).includes(webRole)) fail('No uncut anchor-web at this anchor');
        actor.sanity -= row.sanityCost;
        rt.state.objective.websCut.push(webRole);
        rt.state.objective.websCut.sort();
        result.web = webRole;
        rt.event('guardian-web-cut', actorId, { web: webRole, sourceId: row.id, count: rt.state.objective.websCut.length, simulated: true });
      } else if (rt.webActive && rt.webActive()) {
        const webState = rt.state.extensions.webHaunts;
        const trapped = Object.values(rt.state.players).find(p => p.connected && p.nodeRole === actor.nodeRole && ['FROZEN', 'WEB_REELED'].includes(webState.participants?.[p.id]?.status));
        if (!trapped) fail('No trapped teammate at this anchor');
        actor.sanity -= row.sanityCost;
        const part = webState.participants[trapped.id];
        part.status = 'FREE';
        delete part.webReeledAt;
        delete part.webReeledFrom;
        delete part.frozenAt;
        result.freed = trapped.id;
      } else {
        fail('No anchor-web or trapped teammate at this anchor');
      }
    } else {
      fail('Unsupported combat/meal operation');
    }

    item.uses--;
    item.spent = item.uses === 0;
    item.readyAt = now + row.cooldownMs;
    rt.event('combat-meal-item-used', actorId, { itemId, sourceId: row.id, target, usesRemaining: item.uses, ...result });
    return result;
  } catch (err) {
    if (hadStore) rt.state[STORE_KEY] = oldStore; else delete rt.state[STORE_KEY];
    rt.state.players = oldPlayers;
    rt.state.monsters = oldMonsters;
    rt.state.items[itemId] = oldItem;
    rt.state.effects = oldEffects;
    rt.state.objective = oldObj;
    if (oldWeb !== undefined && rt.state.extensions) rt.state.extensions.webHaunts = oldWeb;
    if (oldEvents && Array.isArray(rt.state.events)) rt.state.events.splice(0, rt.state.events.length, ...oldEvents);
    throw err;
  }
}

function validateState(store) {
  if (store === undefined) return true;
  if (!store || typeof store !== 'object' || Array.isArray(store)) fail('Invalid combat/meal checkpoint store');
  for (const key of ['pauses', 'pins', 'bunkers', 'lights']) {
    if (!Array.isArray(store[key])) fail(`Invalid combat/meal checkpoint ${key}`);
    for (const entry of store[key]) {
      if (!entry || typeof entry !== 'object' || !safe(entry.expiresAt)) fail(`Invalid combat/meal checkpoint entry in ${key}`);
    }
  }
  return true;
}

function snapshot(rt) {
  const s = rt?.state?.[STORE_KEY];
  if (!s) return { bunkerActive: false, roomPaused: false, pinnedMonsters: [], litAnchors: [] };
  const now = rt.now();
  return {
    bunkerActive: activeList(s.bunkers, now).some(b => b.roomId === rt.state.roomId),
    roomPaused: activeList(s.pauses, now).some(p => p.roomId === rt.state.roomId),
    pinnedMonsters: activeList(s.pins, now).map(p => ({ monsterId: p.monsterId, nodeRole: p.pinnedNode, expiresAt: p.expiresAt })),
    litAnchors: activeList(s.lights, now).map(l => l.anchorId)
  };
}

module.exports = { DATA, ITEMS, STORE_KEY, use, tick, reset, canTarget, canCross, lightAt, bunkerActive, validateState, snapshot };
