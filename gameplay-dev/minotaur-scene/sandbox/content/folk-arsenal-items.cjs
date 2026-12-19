'use strict';

const DATA = require('./folk-arsenal-items.json');
const C = require('./catalog.cjs');
const { currentPhaseId } = require('./phase-identity.cjs');
const STORE_KEY = 'folkArsenalItems';
const ITEMS = new Map(DATA.items.map(row => [row.id, Object.freeze(row)]));
const STORE_LISTS = ['lures', 'repelNodes', 'binds', 'dots', 'blinds', 'shields', 'circleWards'];
const clone = x => JSON.parse(JSON.stringify(x));
const fail = msg => { throw Error(msg); };
const safe = n => Number.isSafeInteger(n) && n >= 0;

function ensure(rt) {
  if (!rt.state[STORE_KEY] || typeof rt.state[STORE_KEY] !== 'object' || Array.isArray(rt.state[STORE_KEY])) {
    rt.state[STORE_KEY] = Object.fromEntries(STORE_LISTS.map(k => [k, []]));
  }
  const s = rt.state[STORE_KEY];
  for (const k of STORE_LISTS) {
    if (!Array.isArray(s[k])) s[k] = [];
  }
  return s;
}

function reset(rt) {
  if (!rt?.state) return;
  rt.state[STORE_KEY] = Object.fromEntries(STORE_LISTS.map(k => [k, []]));
}

function activeTime(list, now) {
  return Array.isArray(list) ? list.filter(x => x && Number.isFinite(x.expiresAt) && now < x.expiresAt) : [];
}

function activePhase(list, rt) {
  const phase = currentPhaseId(rt.state), roomId = rt.state.roomId;
  return Array.isArray(list) ? list.filter(x => x && x.roomId === roomId && x.phaseId === phase) : [];
}

function tick(rt) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || rt.state.lifecycle !== 'RUNNING') return 0;
  const now = rt.now();
  let removed = 0;
  for (const k of ['binds', 'dots', 'blinds', 'circleWards']) {
    const before = Array.isArray(s[k]) ? s[k].length : 0;
    s[k] = activeTime(s[k], now);
    removed += before - s[k].length;
  }
  for (const k of ['lures', 'repelNodes']) {
    const before = Array.isArray(s[k]) ? s[k].length : 0;
    s[k] = activePhase(s[k], rt);
    removed += before - s[k].length;
  }
  return removed;
}

function activeLureAnchor(rt) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || rt.state.lifecycle !== 'RUNNING') return null;
  const active = activePhase(s.lures, rt);
  return active.length ? active[active.length - 1].anchorId : null;
}

function canTarget(rt, monsterId) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || rt.state.lifecycle !== 'RUNNING') return true;
  const now = rt.now();
  if (activeTime(s.blinds, now).some(x => x.monsterId === monsterId)) return false;
  if (activeTime(s.binds, now).some(x => x.monsterId === monsterId && x.blocksTargeting)) return false;
  return true;
}

function speciesBlocked(blockedSpecies, species) {
  if (blockedSpecies === 'all') return true;
  return Array.isArray(blockedSpecies) && blockedSpecies.includes(species);
}

function canCross(rt, monsterId, fromNode, toNode) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || rt.state.lifecycle !== 'RUNNING') return true;
  const now = rt.now();
  if (activeTime(s.blinds, now).some(x => x.monsterId === monsterId && x.pinnedNode === fromNode)) return false;
  if (activeTime(s.binds, now).some(x => x.monsterId === monsterId && x.pinnedNode === fromNode)) return false;
  if (activePhase(s.repelNodes, rt).some(x => x.anchorId === toNode)) return false;
  const species = rt.state.monsters?.[monsterId]?.species;
  if (activeTime(s.circleWards, now).some(x => (x.anchorId === toNode || x.anchorId === fromNode) && speciesBlocked(x.blockedSpecies, species))) {
    return false;
  }
  return true;
}

function consumeHealthBlock(rt, actorId, amount) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || rt.state.lifecycle !== 'RUNNING' || !Number.isFinite(amount) || amount <= 0) return null;
  const idx = s.shields.findIndex(x => x.actorId === actorId);
  if (idx < 0) return null;
  const [shield] = s.shields.splice(idx, 1);
  rt.event('folk-hit-blocked', actorId, { sourceId: shield.sourceId, originalDamage: amount });
  return { blocked: true, reduced: 0 };
}

function isAdjacent(rt, from, to) {
  return from !== to && Array.isArray(rt.room?.graph?.edges) && rt.room.graph.edges.some(e => (e[0] === from && e[1] === to) || (e[0] === to && e[1] === from));
}

function repelMonster(rt, monster, actorNode) {
  const World = require('./world-runtime.cjs');
  const from = monster.nodeRole;
  let to = null;
  if (monster.previousNode && monster.previousNode !== from && C.roles.includes(monster.previousNode) && isAdjacent(rt, from, monster.previousNode) && World.canMonsterStep(rt, monster.id, from, monster.previousNode)) {
    to = monster.previousNode;
  } else if (Array.isArray(rt.room?.graph?.edges)) {
    const neighbors = [];
    for (const [a, b] of rt.room.graph.edges) {
      if (a === from && b !== from && C.roles.includes(b)) neighbors.push(b);
      else if (b === from && a !== from && C.roles.includes(a)) neighbors.push(a);
    }
    const allowed = neighbors.filter(n => World.canMonsterStep(rt, monster.id, from, n));
    to = allowed.find(n => n !== actorNode) || allowed[0] || null;
  }
  if (!to) return null;
  monster.previousNode = from;
  monster.nodeRole = to;
  return { from, to };
}

function clearAnchorCurses(rt, anchorId) {
  let cleared = 0;
  for (const list of [rt.state.worldEffects?.statuses, rt.state.statusCleanseItems?.statuses]) {
    if (!Array.isArray(list)) continue;
    for (let i = list.length - 1; i >= 0; i--) {
      const entry = list[i];
      if (entry && entry.subjectType === 'anchor' && entry.subjectId === anchorId && entry.type === 'curse') {
        list.splice(i, 1);
        cleared++;
      }
    }
  }
  return cleared;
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
  if (!row) fail('Unknown folk arsenal item');
  if (item.spent || item.uses <= 0) fail('Item exhausted');
  const now = rt.now();
  if (now < (item.readyAt || 0)) fail('Item cooling down');
  if (actor.sanity < row.sanityCost) fail('Insufficient Sanity');

  const hadStore = Object.hasOwn(rt.state, STORE_KEY);
  const oldStore = hadStore ? clone(rt.state[STORE_KEY]) : undefined;
  const oldSanity = actor.sanity;
  const oldItem = clone(item);
  const oldMonsters = clone(rt.state.monsters);
  const oldEffects = clone(rt.state.effects);
  const oldObjective = clone(rt.state.objective);
  const oldWorldEffects = rt.state.worldEffects ? clone(rt.state.worldEffects) : undefined;
  const oldCleanse = rt.state.statusCleanseItems ? clone(rt.state.statusCleanseItems) : undefined;
  const hadExtensions = Object.hasOwn(rt.state, 'extensions');
  const oldExtensions = hadExtensions ? clone(rt.state.extensions) : undefined;
  const oldEvents = Array.isArray(rt.state.events) ? rt.state.events.slice() : null;

  try {
    const store = ensure(rt);
    const phaseId = currentPhaseId(rt.state);
    const roomId = rt.state.roomId;
    const result = { sourceId: row.id, operation: row.operation };

    if (row.operation === 'slipper_expose') {
      const { monsterId, monster } = requireMonster(rt, target);
      actor.sanity -= row.sanityCost;
      store.dots.push({ kind: 'expose', monsterId, nodeRole: monster.nodeRole, expiresAt: now + row.durationMs, sourceId: row.id });
      if (rt.state.scenarioId === 'H9-02.fairy-vote') {
        rt.state.objective.changelingRevealed = true;
        rt.event('fairy-changeling-revealed', actorId, { sourceId: row.id, simulated: true });
      }
      result.monsterId = monsterId;
      result.expiresAt = now + row.durationMs;
    } else if (row.operation === 'repel_node_lure') {
      if (target !== `anchor:${actor.nodeRole}`) fail('Stand at your selected anchor to ring Goat Bell');
      actor.sanity -= row.sanityCost;
      store.repelNodes.push({ anchorId: actor.nodeRole, roomId, phaseId, sourceId: row.id });
      const repelled = [];
      for (const m of Object.values(rt.state.monsters || {})) {
        if (m.nodeRole === actor.nodeRole) {
          const moved = repelMonster(rt, m, actor.nodeRole);
          if (moved) repelled.push({ monsterId: m.id, ...moved });
        }
      }
      result.anchorId = actor.nodeRole;
      result.repelled = repelled;
    } else if (row.operation === 'phase_anchor_lure') {
      if (target !== `anchor:${actor.nodeRole}`) fail('Stand at your selected anchor to hang the bait');
      actor.sanity -= row.sanityCost;
      store.lures.push({ anchorId: actor.nodeRole, roomId, phaseId, sourceId: row.id });
      for (const m of Object.values(rt.state.monsters || {})) {
        m.targetId = null;
        m.nextNode = actor.nodeRole;
      }
      result.anchorId = actor.nodeRole;
    } else if (row.operation === 'deliverance_shield' || row.operation === 'lid_block_one') {
      if (target !== 'self') fail('Invalid item target');
      actor.sanity -= row.sanityCost;
      store.shields.push({ actorId, sourceId: row.id });
      if (row.operation === 'deliverance_shield') {
        const webPart = rt.state.extensions?.webHaunts?.participants?.[actorId];
        if (webPart && webPart.status === 'WEB_REELED') {
          webPart.status = 'FREE';
          delete webPart.webReeledAt;
          delete webPart.webReeledFrom;
          result.clearedWebReel = true;
        }
      }
    } else if (row.operation === 'maccabee_smash_purify') {
      const { monsterId } = requireMonster(rt, target);
      actor.sanity -= row.sanityCost;
      rt.applyCreatureDamage(actorId, itemId, { id: row.id, damage: row.damage, attackKind: row.attackKind }, target);
      const cleared = clearAnchorCurses(rt, actor.nodeRole);
      result.monsterId = monsterId;
      result.damage = row.damage;
      result.cursesCleared = cleared;
    } else if (row.operation === 'projectile_strike' || row.operation === 'melee_strike') {
      const { monsterId } = requireMonster(rt, target);
      actor.sanity -= row.sanityCost;
      rt.applyCreatureDamage(actorId, itemId, { id: row.id, damage: row.damage, attackKind: row.attackKind }, target);
      result.monsterId = monsterId;
      result.damage = row.damage;
    } else if (row.operation === 'powder_dot_spread') {
      const { monsterId, monster } = requireMonster(rt, target);
      actor.sanity -= row.sanityCost;
      rt.applyCreatureDamage(actorId, itemId, { id: row.id, damage: row.damage, attackKind: row.attackKind }, target);
      store.dots.push({ kind: 'dot', monsterId, expiresAt: now + row.durationMs, sourceId: row.id });
      store.binds.push({ monsterId, pinnedNode: monster.nodeRole, expiresAt: now + row.slowMs, blocksTargeting: false, sourceId: row.id });
      result.monsterId = monsterId;
      result.damage = row.damage;
      result.expiresAt = now + row.durationMs;
    } else if (row.operation === 'sand_blind_spread') {
      const { monsterId, monster } = requireMonster(rt, target);
      actor.sanity -= row.sanityCost;
      rt.applyCreatureDamage(actorId, itemId, { id: row.id, damage: row.damage, attackKind: row.attackKind }, target);
      store.blinds.push({ monsterId, pinnedNode: monster.nodeRole, expiresAt: now + row.durationMs, sourceId: row.id });
      monster.targetId = null;
      result.monsterId = monsterId;
      result.damage = row.damage;
      result.expiresAt = now + row.durationMs;
    } else if (row.operation === 'handshake_bind') {
      const { monsterId, monster } = requireMonster(rt, target);
      actor.sanity -= row.sanityCost;
      store.binds.push({ monsterId, pinnedNode: monster.nodeRole, expiresAt: now + row.durationMs, blocksTargeting: true, sourceId: row.id });
      monster.targetId = null;
      result.monsterId = monsterId;
      result.expiresAt = now + row.durationMs;
    } else if (row.operation === 'whistle_repel_stun') {
      const { monsterId, monster } = requireMonster(rt, target);
      actor.sanity -= row.sanityCost;
      const moved = repelMonster(rt, monster, actor.nodeRole);
      store.binds.push({ monsterId, pinnedNode: monster.nodeRole, expiresAt: now + row.durationMs, blocksTargeting: false, sourceId: row.id });
      result.monsterId = monsterId;
      result.expiresAt = now + row.durationMs;
      if (moved) { result.repelFrom = moved.from; result.repelTo = moved.to; }
    } else if (row.operation === 'nooch_circle_ward') {
      if (target !== `anchor:${actor.nodeRole}`) fail('Stand at your selected anchor to sprinkle the circle');
      actor.sanity -= row.sanityCost;
      store.circleWards.push({
        anchorId: actor.nodeRole, expiresAt: now + row.durationMs,
        blockedSpecies: row.blockedSpecies.slice(), sourceId: row.id
      });
      result.anchorId = actor.nodeRole;
      result.expiresAt = now + row.durationMs;
    } else {
      fail('Unsupported folk arsenal operation');
    }

    item.uses--;
    item.spent = item.uses === 0;
    item.readyAt = now + row.cooldownMs;
    rt.event('folk-arsenal-item-used', actorId, { itemId, sourceId: row.id, target, usesRemaining: item.uses, ...result });
    return result;
  } catch (err) {
    if (hadStore) rt.state[STORE_KEY] = oldStore; else delete rt.state[STORE_KEY];
    actor.sanity = oldSanity;
    rt.state.items[itemId] = oldItem;
    rt.state.monsters = oldMonsters;
    rt.state.effects = oldEffects;
    rt.state.objective = oldObjective;
    if (oldWorldEffects !== undefined) rt.state.worldEffects = oldWorldEffects;
    if (oldCleanse !== undefined) rt.state.statusCleanseItems = oldCleanse;
    if (hadExtensions) rt.state.extensions = oldExtensions; else delete rt.state.extensions;
    if (oldEvents && Array.isArray(rt.state.events)) rt.state.events.splice(0, rt.state.events.length, ...oldEvents);
    throw err;
  }
}

function validateState(store) {
  if (store === undefined) return true;
  if (!store || typeof store !== 'object' || Array.isArray(store)) fail('Invalid folk arsenal checkpoint store');
  for (const k of STORE_LISTS) {
    if (!Array.isArray(store[k])) fail(`Invalid folk arsenal checkpoint ${k}`);
    for (const e of store[k]) if (!e || typeof e !== 'object' || Array.isArray(e)) fail(`Invalid folk arsenal entry in ${k}`);
  }
  for (const k of ['binds', 'dots', 'blinds', 'circleWards']) {
    for (const e of store[k]) if (!safe(e.expiresAt)) fail(`Invalid folk arsenal expiry in ${k}`);
  }
  return true;
}

function snapshot(rt, actorId) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || rt.state.lifecycle !== 'RUNNING') {
    return { lureAnchor: null, shieldActive: false, boundMonsterIds: [], blindedMonsterIds: [], activeDots: [] };
  }
  const now = rt.now();
  return {
    lureAnchor: activeLureAnchor(rt),
    shieldActive: s.shields.some(x => x.actorId === actorId),
    boundMonsterIds: [...new Set(activeTime(s.binds, now).map(x => x.monsterId))],
    blindedMonsterIds: [...new Set(activeTime(s.blinds, now).map(x => x.monsterId))],
    activeDots: activeTime(s.dots, now).map(x => ({ monsterId: x.monsterId, kind: x.kind, sourceId: x.sourceId, expiresAt: x.expiresAt }))
  };
}

module.exports = {
  DATA, ITEMS, STORE_KEY, use, tick, reset, activeLureAnchor,
  canTarget, canCross, consumeHealthBlock, validateState, snapshot
};
