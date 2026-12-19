'use strict';

const DATA = require('./tactical-ward-items.json');
const Professions = require('./professions.cjs');
const { currentPhaseId } = require('./phase-identity.cjs');
const STORE_KEY = 'tacticalWardItems';
const ITEMS = new Map(DATA.items.map(row => [row.id, Object.freeze(row)]));
const clone = x => JSON.parse(JSON.stringify(x));
const fail = msg => { throw Error(msg); };
const safe = n => Number.isSafeInteger(n) && n >= 0;

function ensure(rt) {
  if (!rt.state[STORE_KEY] || typeof rt.state[STORE_KEY] !== 'object' || Array.isArray(rt.state[STORE_KEY])) {
    rt.state[STORE_KEY] = { channelBoosts: [], safeNodes: [], karaShields: [], doorWards: [], frozenMonsters: [], sleepingBags: [] };
  }
  const s = rt.state[STORE_KEY];
  for (const k of ['channelBoosts', 'safeNodes', 'karaShields', 'doorWards', 'frozenMonsters', 'sleepingBags']) {
    if (!Array.isArray(s[k])) s[k] = [];
  }
  return s;
}

function reset(rt) {
  if (!rt?.state) return;
  rt.state[STORE_KEY] = { channelBoosts: [], safeNodes: [], karaShields: [], doorWards: [], frozenMonsters: [], sleepingBags: [] };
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
  for (const k of ['channelBoosts', 'frozenMonsters', 'sleepingBags']) {
    const before = Array.isArray(s[k]) ? s[k].length : 0;
    s[k] = activeTime(s[k], now);
    removed += before - s[k].length;
  }
  s.safeNodes = activePhase(s.safeNodes, rt);
  s.doorWards = activePhase(s.doorWards, rt);
  for (const node of s.safeNodes) {
    while (now >= node.nextPulseAt) {
      for (const p of Object.values(rt.state.players || {})) {
        if (p.connected && p.health > 0 && p.nodeRole === node.anchorId) {
          const bonus = Professions.healingBonuses(p, p, { id: node.sourceId }, 0, node.sanityPerPulse);
          p.sanity = Math.min(100, p.sanity + node.sanityPerPulse + bonus.sanity);
        }
      }
      node.nextPulseAt += node.pulseMs;
    }
  }
  return removed;
}

function durationMultiplier(rt, actorId) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || rt.state.lifecycle !== 'RUNNING') return 1;
  const now = rt.now();
  const boost = activeTime(s.channelBoosts, now).find(x => x.actorId === actorId);
  return boost ? boost.multiplier : 1;
}

function isMovementBlocked(rt, actorId) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || rt.state.lifecycle !== 'RUNNING') return false;
  return activeTime(s.sleepingBags, rt.now()).some(x => x.actorId === actorId);
}

function isHidden(rt, actorId) {
  return isMovementBlocked(rt, actorId);
}

function canTarget(rt, monsterId, actorId) {
  return !isHidden(rt, actorId);
}

function speciesBlocked(blockedSpecies, species) {
  if (blockedSpecies === 'all') return true;
  return Array.isArray(blockedSpecies) && blockedSpecies.includes(species);
}

function canCross(rt, monsterId, fromNode, toNode) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || rt.state.lifecycle !== 'RUNNING') return true;
  const now = rt.now();
  if (activeTime(s.frozenMonsters, now).some(x => x.monsterId === monsterId && x.pinnedNode === fromNode)) return false;
  const species = rt.state.monsters?.[monsterId]?.species;
  for (const node of activePhase(s.safeNodes, rt)) {
    if ((node.anchorId === toNode || node.anchorId === fromNode) && speciesBlocked(node.blockedSpecies, species)) return false;
  }
  for (const ward of activePhase(s.doorWards, rt)) {
    if ((ward.anchorId === toNode || ward.anchorId === fromNode) && speciesBlocked(ward.blockedSpecies, species)) return false;
  }
  return true;
}

function lightAt(rt, anchorId) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || rt.state.lifecycle !== 'RUNNING') return false;
  return activePhase(s.safeNodes, rt).some(x => x.anchorId === anchorId);
}

function consumeHealthBlock(rt, actorId, amount) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || rt.state.lifecycle !== 'RUNNING' || !Number.isFinite(amount) || amount <= 0) return null;
  const idx = s.karaShields.findIndex(x => x.actorId === actorId);
  if (idx < 0) return null;
  s.karaShields.splice(idx, 1);
  rt.event('kara-hit-blocked', actorId, { sourceId: 'D31', originalDamage: amount });
  return { blocked: true, reduced: 0 };
}

function consumeCurseBlock(rt, actorId) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || rt.state.lifecycle !== 'RUNNING') return null;
  const idx = s.karaShields.findIndex(x => x.actorId === actorId);
  if (idx < 0) return null;
  s.karaShields.splice(idx, 1);
  rt.event('kara-curse-blocked', actorId, { sourceId: 'D31' });
  return { applied: false, reason: 'kara-bracelet' };
}

function use(rt, { actorId, itemId, target }) {
  if (rt.state.lifecycle !== 'RUNNING') fail('Scenario is not running');
  const actor = rt.state.players?.[actorId], item = rt.state.items?.[itemId];
  if (!actor || !actor.connected) fail('Connected participant required');
  if (actor.health <= 0) fail('Downed participants cannot act');
  if (!item || item.owner !== actorId || !actor.inventory.includes(itemId)) fail('Item not owned');
  const row = ITEMS.get(item.typeId);
  if (!row) fail('Unknown tactical ward item');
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
  const oldEvents = Array.isArray(rt.state.events) ? rt.state.events.slice() : null;

  try {
    const store = ensure(rt);
    const phaseId = currentPhaseId(rt.state);
    const roomId = rt.state.roomId;
    const result = { sourceId: row.id, operation: row.operation };

    if (row.operation === 'channel_speed_boost') {
      if (target !== 'self') fail('Invalid item target');
      actor.sanity -= row.sanityCost;
      store.channelBoosts.push({ actorId, expiresAt: now + row.durationMs, multiplier: row.multiplier, sourceId: row.id });
      result.expiresAt = now + row.durationMs;
    } else if (row.operation === 'consecrate_safe_node') {
      if (target !== `anchor:${actor.nodeRole}`) fail('Stand at your selected anchor to consecrate it');
      actor.sanity -= row.sanityCost;
      store.safeNodes.push({
        anchorId: actor.nodeRole, roomId, phaseId, sourceId: row.id,
        blockedSpecies: row.blockedSpecies.slice(), pulseMs: row.pulseMs, sanityPerPulse: row.sanityPerPulse, nextPulseAt: now + row.pulseMs
      });
      for (const m of Object.values(rt.state.monsters || {})) {
        if (m.targetId && rt.state.players[m.targetId]?.nodeRole === actor.nodeRole && speciesBlocked(row.blockedSpecies, m.species)) m.targetId = null;
      }
      result.anchorId = actor.nodeRole;
    } else if (row.operation === 'kara_block_one') {
      if (target !== 'self') fail('Invalid item target');
      if (store.karaShields.some(x => x.actorId === actorId)) fail('Kara Bracelet protection is already active');
      actor.sanity -= row.sanityCost;
      store.karaShields.push({ actorId, sourceId: row.id });
    } else if (row.operation === 'phase_door_ward') {
      if (actor.nodeRole !== 'tribute-door' || target !== 'anchor:tribute-door') fail('Door wards must be placed at the tribute-door anchor');
      actor.sanity -= row.sanityCost;
      store.doorWards.push({
        anchorId: 'tribute-door', roomId, phaseId, sourceId: row.id,
        blockedSpecies: Array.isArray(row.blockedSpecies) ? row.blockedSpecies.slice() : row.blockedSpecies
      });
      result.anchorId = 'tribute-door';
    } else if (row.operation === 'shofar_rally_stun') {
      if (target !== `anchor:${actor.nodeRole}`) fail('Use Shofar Horn at your current anchor');
      actor.sanity -= row.sanityCost;
      rt.state.effects.suppressionUntil = Math.max(rt.state.effects.suppressionUntil || 0, now + row.durationMs);
      for (const m of Object.values(rt.state.monsters || {})) {
        store.frozenMonsters.push({ monsterId: m.id, pinnedNode: m.nodeRole, expiresAt: now + row.durationMs, sourceId: row.id });
      }
      rt.event('shofar-rally', actorId, { anchorId: actor.nodeRole, durationMs: row.durationMs, simulated: true });
      result.anchorId = actor.nodeRole;
      result.expiresAt = now + row.durationMs;
    } else if (row.operation === 'freeze_monster' || row.operation === 'bind_monster') {
      if (typeof target !== 'string' || !target.startsWith('monster:') || target.length <= 8) fail('Choose a named monster');
      const monsterId = target.slice(8), monster = rt.state.monsters?.[monsterId];
      if (!monster) fail('Unknown monster');
      const duration = row.operation === 'freeze_monster' && monster.kind === 'boss' ? row.bossBreakFreeMs : row.durationMs;
      actor.sanity -= row.sanityCost;
      store.frozenMonsters.push({ monsterId, pinnedNode: monster.nodeRole, expiresAt: now + duration, sourceId: row.id });
      result.monsterId = monsterId;
      result.durationMs = duration;
      result.expiresAt = now + duration;
    } else if (row.operation === 'sleeping_bag_hide') {
      if (target !== 'self') fail('Invalid item target');
      actor.sanity -= row.sanityCost;
      store.sleepingBags.push({ actorId, expiresAt: now + row.durationMs, sourceId: row.id });
      for (const m of Object.values(rt.state.monsters || {})) if (m.targetId === actorId) m.targetId = null;
      result.expiresAt = now + row.durationMs;
    } else {
      fail('Unsupported tactical ward operation');
    }

    item.uses--;
    item.spent = item.uses === 0;
    item.readyAt = now + row.cooldownMs;
    rt.event('tactical-ward-item-used', actorId, { itemId, sourceId: row.id, target, usesRemaining: item.uses, ...result });
    return result;
  } catch (err) {
    if (hadStore) rt.state[STORE_KEY] = oldStore; else delete rt.state[STORE_KEY];
    actor.sanity = oldSanity;
    rt.state.items[itemId] = oldItem;
    rt.state.monsters = oldMonsters;
    rt.state.effects = oldEffects;
    if (oldEvents && Array.isArray(rt.state.events)) rt.state.events.splice(0, rt.state.events.length, ...oldEvents);
    throw err;
  }
}

function validateState(store) {
  if (store === undefined) return true;
  if (!store || typeof store !== 'object' || Array.isArray(store)) fail('Invalid tactical ward checkpoint store');
  for (const k of ['channelBoosts', 'safeNodes', 'karaShields', 'doorWards', 'frozenMonsters', 'sleepingBags']) {
    if (!Array.isArray(store[k])) fail(`Invalid tactical ward checkpoint ${k}`);
    for (const e of store[k]) if (!e || typeof e !== 'object' || Array.isArray(e)) fail(`Invalid tactical ward entry in ${k}`);
  }
  for (const k of ['channelBoosts', 'frozenMonsters', 'sleepingBags']) {
    for (const e of store[k]) if (!safe(e.expiresAt)) fail(`Invalid tactical ward expiry in ${k}`);
  }
  for (const e of store.karaShields) if (typeof e.actorId !== 'string' || !e.actorId) fail('Invalid tactical ward karaShield actorId');
  for (const e of store.doorWards) if (typeof e.anchorId !== 'string' || !e.anchorId) fail('Invalid tactical ward doorWard anchorId');
  for (const e of store.safeNodes) {
    if (!safe(e.nextPulseAt) || !Number.isSafeInteger(e.pulseMs) || e.pulseMs < 100 || e.pulseMs > 600000) fail('Invalid tactical ward safeNode pulse');
  }
  return true;
}

function snapshot(rt, actorId) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || rt.state.lifecycle !== 'RUNNING') return { channelBoostActive: false, karaActive: false, hidden: false };
  const now = rt.now();
  return {
    channelBoostActive: activeTime(s.channelBoosts, now).some(x => x.actorId === actorId),
    karaActive: s.karaShields.some(x => x.actorId === actorId),
    hidden: activeTime(s.sleepingBags, now).some(x => x.actorId === actorId)
  };
}

module.exports = {
  DATA, ITEMS, STORE_KEY, use, tick, reset, durationMultiplier, isMovementBlocked, isHidden,
  canTarget, canCross, lightAt, consumeHealthBlock, consumeCurseBlock, validateState, snapshot
};
