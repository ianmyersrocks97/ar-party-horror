'use strict';

const DATA = require('./bond-utility-items.json');
const Professions = require('./professions.cjs');
const { currentPhaseId } = require('./phase-identity.cjs');
const STORE_KEY = 'bondUtilityItems';
const ITEMS = new Map(DATA.items.map(row => [row.id, Object.freeze(row)]));
const STORE_LISTS = ['bonds', 'partySplits', 'taiji', 'hearingMasks', 'stillHides', 'roomHides', 'blankets'];
const clone = x => JSON.parse(JSON.stringify(x));
const fail = msg => { throw Error(msg); };
const safe = n => Number.isSafeInteger(n) && n >= 0;

function ensure(rt) {
  if (!rt.state[STORE_KEY] || typeof rt.state[STORE_KEY] !== 'object' || Array.isArray(rt.state[STORE_KEY])) {
    rt.state[STORE_KEY] = { bonds: [], partySplits: [], taiji: [], hearingMasks: [], stillHides: [], roomHides: [], blankets: [] };
  }
  const s = rt.state[STORE_KEY];
  for (const k of STORE_LISTS) {
    if (!Array.isArray(s[k])) s[k] = [];
  }
  return s;
}

function reset(rt) {
  if (!rt?.state) return;
  rt.state[STORE_KEY] = { bonds: [], partySplits: [], taiji: [], hearingMasks: [], stillHides: [], roomHides: [], blankets: [] };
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
  for (const k of ['hearingMasks', 'stillHides', 'roomHides', 'blankets']) {
    const before = Array.isArray(s[k]) ? s[k].length : 0;
    s[k] = activeTime(s[k], now);
    removed += before - s[k].length;
  }
  for (const k of ['bonds', 'partySplits', 'taiji']) {
    const before = Array.isArray(s[k]) ? s[k].length : 0;
    s[k] = activePhase(s[k], rt);
    removed += before - s[k].length;
  }
  return removed;
}

function isMovementBlocked(rt, actorId) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || rt.state.lifecycle !== 'RUNNING') return false;
  return activeTime(s.blankets, rt.now()).some(x => x.actorId === actorId);
}

function onMove(rt, actorId) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || !Array.isArray(s.stillHides)) return;
  const before = s.stillHides.length;
  s.stillHides = s.stillHides.filter(x => x.actorId !== actorId);
  if (s.stillHides.length !== before) {
    rt.event('cushion-hide-broken', actorId, { sourceId: 'D42' });
  }
}

function isHidden(rt, actorId) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || rt.state.lifecycle !== 'RUNNING') return false;
  const now = rt.now();
  if (activeTime(s.stillHides, now).some(x => x.actorId === actorId)) return true;
  if (activeTime(s.blankets, now).some(x => x.actorId === actorId)) return true;
  if (activeTime(s.roomHides, now).some(x => x.roomId === rt.state.roomId)) return true;
  return false;
}

function canTarget(rt, monsterId, actorId) {
  return !isHidden(rt, actorId);
}

function isNoiseMasked(rt) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || rt.state.lifecycle !== 'RUNNING') return false;
  return activeTime(s.hearingMasks, rt.now()).some(x => x.roomId === rt.state.roomId);
}

function splitIncomingDamage(rt, actorId, kind, amount) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || rt.state.lifecycle !== 'RUNNING' || !Number.isFinite(amount) || amount <= 0) return amount;
  const primary = rt.state.players?.[actorId];
  if (!primary) return amount;
  const phase = currentPhaseId(rt.state), roomId = rt.state.roomId;
  let remaining = amount;

  s.taiji = activePhase(s.taiji, rt);
  const taijiIdx = s.taiji.findIndex(x => x.actorId === actorId);
  if (taijiIdx >= 0) {
    s.taiji.splice(taijiIdx, 1);
    const otherHalf = Math.floor(remaining / 2);
    remaining = remaining - otherHalf;
    if (otherHalf > 0) {
      rt.applyShareDamage(actorId, kind === 'health' ? 'sanity' : 'health', otherHalf, 'taiji-balance');
    }
    rt.event('taiji-damage-balanced', actorId, { kind, primaryAmount: remaining, otherAmount: otherHalf, sourceId: 'D83' });
  }

  s.partySplits = activePhase(s.partySplits, rt);
  if (s.partySplits.length > 0 && remaining > 0) {
    const peers = Object.values(rt.state.players || {}).filter(x => x.id !== actorId && x.connected && x.health > 0);
    if (peers.length > 0) {
      const entry = s.partySplits.shift();
      const totalCount = peers.length + 1;
      const share = Math.floor(remaining / totalCount);
      const actorShare = remaining - share * peers.length;
      if (share > 0) {
        for (const member of peers) {
          rt.applyShareDamage(member.id, kind, share, 'party-damage-split');
        }
      }
      remaining = actorShare;
      rt.event('party-damage-split', actorId, { kind, actorShare, peerShare: share, memberCount: totalCount, sourceId: entry.sourceId });
    }
  }

  s.bonds = activePhase(s.bonds, rt);
  const bond = s.bonds.find(x => x.roomId === roomId && x.phaseId === phase && Array.isArray(x.memberIds) && x.memberIds.includes(actorId));
  if (bond && remaining > 0) {
    const peers = bond.memberIds.filter(id => id !== actorId).map(id => rt.state.players?.[id]).filter(x => x && x.connected && x.health > 0);
    if (peers.length > 0) {
      const totalCount = peers.length + 1;
      const share = Math.floor(remaining / totalCount);
      const actorShare = remaining - share * peers.length;
      if (share > 0) {
        for (const member of peers) {
          rt.applyShareDamage(member.id, kind, share, 'bond-damage-split');
        }
      }
      remaining = actorShare;
      rt.event('bond-damage-split', actorId, { kind, actorShare, peerShare: share, memberIds: [actorId, ...peers.map(x => x.id)], sourceId: bond.sourceId });
    }
  }

  return remaining;
}

function clearPanicStatuses(rt, targetId) {
  let cleared = 0;
  if (Array.isArray(rt.state.worldEffects?.statuses)) {
    const before = rt.state.worldEffects.statuses.length;
    rt.state.worldEffects.statuses = rt.state.worldEffects.statuses.filter(s => !(s.subjectType === 'player' && s.subjectId === targetId && s.type === 'panic'));
    cleared += before - rt.state.worldEffects.statuses.length;
  }
  if (Array.isArray(rt.state.statusCleanseItems?.statuses)) {
    const before = rt.state.statusCleanseItems.statuses.length;
    rt.state.statusCleanseItems.statuses = rt.state.statusCleanseItems.statuses.filter(s => !(s.subjectType === 'player' && s.subjectId === targetId && s.type === 'panic'));
    cleared += before - rt.state.statusCleanseItems.statuses.length;
  }
  return cleared;
}

function use(rt, { actorId, itemId, target }) {
  if (rt.state.lifecycle !== 'RUNNING') fail('Scenario is not running');
  const actor = rt.state.players?.[actorId], item = rt.state.items?.[itemId];
  if (!actor || !actor.connected) fail('Connected participant required');
  if (actor.health <= 0) fail('Downed participants cannot act');
  if (!item || item.owner !== actorId || !actor.inventory.includes(itemId)) fail('Item not owned');
  const row = ITEMS.get(item.typeId);
  if (!row) fail('Unknown bond/utility item');
  if (item.spent || item.uses <= 0) fail('Item exhausted');
  const now = rt.now();
  if (now < (item.readyAt || 0)) fail('Item cooling down');
  if (actor.sanity < row.sanityCost) fail('Insufficient Sanity');

  const hadStore = Object.hasOwn(rt.state, STORE_KEY);
  const oldStore = hadStore ? clone(rt.state[STORE_KEY]) : undefined;
  const oldSanity = actor.sanity;
  const oldPlayers = clone(rt.state.players);
  const oldItem = clone(item);
  const oldMonsters = clone(rt.state.monsters);
  const oldWorldEffects = rt.state.worldEffects ? clone(rt.state.worldEffects) : undefined;
  const oldCleanse = rt.state.statusCleanseItems ? clone(rt.state.statusCleanseItems) : undefined;
  const oldEvents = Array.isArray(rt.state.events) ? rt.state.events.slice() : null;

  try {
    const store = ensure(rt);
    const phaseId = currentPhaseId(rt.state);
    const roomId = rt.state.roomId;
    const result = { sourceId: row.id, operation: row.operation };

    if (row.operation === 'bond_pair_split') {
      if (typeof target !== 'string' || !target.startsWith('player:') || target.length <= 7) fail('Choose a teammate to bind');
      const partnerId = target.slice(7), partner = rt.state.players?.[partnerId];
      if (!partner || partnerId === actorId || !partner.connected || partner.health <= 0) fail('Choose a different connected living teammate');
      actor.sanity -= row.sanityCost;
      store.bonds.push({ memberIds: [actorId, partnerId], roomId, phaseId, sourceId: row.id });
      result.memberIds = [actorId, partnerId];
    } else if (row.operation === 'bond_trio_split') {
      if (target !== 'anchor-group') fail('Invalid item target');
      const peers = Object.values(rt.state.players || {})
        .filter(p => p.id !== actorId && p.connected && p.health > 0 && p.nodeRole === actor.nodeRole)
        .sort((a, b) => a.id.localeCompare(b.id))
        .slice(0, 2);
      if (peers.length < 1) fail('At least one connected living teammate must be at your anchor');
      const memberIds = [actorId, ...peers.map(p => p.id)];
      actor.sanity -= row.sanityCost;
      store.bonds.push({ memberIds, roomId, phaseId, sourceId: row.id });
      result.memberIds = memberIds;
    } else if (row.operation === 'party_next_hit_split') {
      if (target !== 'room') fail('Invalid item target');
      actor.sanity -= row.sanityCost;
      store.partySplits.push({ roomId, phaseId, sourceId: row.id });
      result.roomId = roomId;
    } else if (row.operation === 'taiji_balance_next') {
      if (target !== 'self') fail('Invalid item target');
      actor.sanity -= row.sanityCost;
      store.taiji.push({ actorId, roomId, phaseId, sourceId: row.id });
    } else if (row.operation === 'worship_calm_mask') {
      if (target !== `anchor:${actor.nodeRole}`) fail('Stand at your selected anchor to play');
      actor.sanity -= row.sanityCost;
      const healedIds = [];
      for (const p of Object.values(rt.state.players || {})) {
        if (p.id !== actorId && p.connected && p.health > 0 && p.nodeRole === actor.nodeRole) {
          const bonus = Professions.healingBonuses(actor, p, { id: row.id }, 0, row.sanityDelta);
          p.sanity = Math.min(100, p.sanity + row.sanityDelta + bonus.sanity);
          healedIds.push(p.id);
        }
      }
      store.hearingMasks.push({ roomId, expiresAt: now + row.durationMs, sourceId: row.id });
      result.healedIds = healedIds;
      result.expiresAt = now + row.durationMs;
    } else if (row.operation === 'still_cushion_hide') {
      if (target !== 'self') fail('Invalid item target');
      actor.sanity -= row.sanityCost;
      store.stillHides.push({ actorId, expiresAt: now + row.durationMs, sourceId: row.id });
      for (const m of Object.values(rt.state.monsters || {})) if (m.targetId === actorId) m.targetId = null;
      result.expiresAt = now + row.durationMs;
    } else if (row.operation === 'room_hide') {
      if (target !== 'room') fail('Invalid item target');
      actor.sanity -= row.sanityCost;
      store.roomHides.push({ roomId, expiresAt: now + row.durationMs, sourceId: row.id });
      for (const m of Object.values(rt.state.monsters || {})) m.targetId = null;
      result.roomId = roomId;
      result.expiresAt = now + row.durationMs;
    } else if (row.operation === 'calm_teammate_panic') {
      if (typeof target !== 'string' || !target.startsWith('player:') || target.length <= 7) fail('Choose a teammate to calm');
      const targetId = target.slice(7), recipient = rt.state.players?.[targetId];
      if (!recipient || targetId === actorId || !recipient.connected || recipient.health <= 0 || recipient.nodeRole !== actor.nodeRole) {
        fail('Target must be a different connected living teammate at your anchor');
      }
      actor.sanity -= row.sanityCost;
      const bonus = Professions.healingBonuses(actor, recipient, { id: row.id }, 0, row.sanityDelta);
      recipient.sanity = Math.min(100, recipient.sanity + row.sanityDelta + bonus.sanity);
      const panicCleared = clearPanicStatuses(rt, targetId);
      result.targetId = targetId;
      result.panicCleared = panicCleared;
    } else if (row.operation === 'weighted_blanket_hide') {
      if (target !== 'self') fail('Invalid item target');
      actor.sanity -= row.sanityCost;
      store.blankets.push({ actorId, expiresAt: now + row.durationMs, sourceId: row.id });
      for (const m of Object.values(rt.state.monsters || {})) if (m.targetId === actorId) m.targetId = null;
      result.expiresAt = now + row.durationMs;
    } else {
      fail('Unsupported bond/utility operation');
    }

    item.uses--;
    item.spent = item.uses === 0;
    item.readyAt = now + row.cooldownMs;
    rt.event('bond-utility-item-used', actorId, { itemId, sourceId: row.id, target, usesRemaining: item.uses, ...result });
    return result;
  } catch (err) {
    if (hadStore) rt.state[STORE_KEY] = oldStore; else delete rt.state[STORE_KEY];
    actor.sanity = oldSanity;
    rt.state.players = oldPlayers;
    rt.state.items[itemId] = oldItem;
    rt.state.monsters = oldMonsters;
    if (oldWorldEffects !== undefined) rt.state.worldEffects = oldWorldEffects;
    if (oldCleanse !== undefined) rt.state.statusCleanseItems = oldCleanse;
    if (oldEvents && Array.isArray(rt.state.events)) rt.state.events.splice(0, rt.state.events.length, ...oldEvents);
    throw err;
  }
}

function validateState(store) {
  if (store === undefined) return true;
  if (!store || typeof store !== 'object' || Array.isArray(store)) fail('Invalid bond/utility checkpoint store');
  for (const k of STORE_LISTS) {
    if (!Array.isArray(store[k])) fail(`Invalid bond/utility checkpoint ${k}`);
    for (const e of store[k]) if (!e || typeof e !== 'object' || Array.isArray(e)) fail(`Invalid bond/utility entry in ${k}`);
  }
  for (const k of ['hearingMasks', 'stillHides', 'roomHides', 'blankets']) {
    for (const e of store[k]) if (!safe(e.expiresAt)) fail(`Invalid bond/utility expiry in ${k}`);
  }
  for (const b of store.bonds) {
    if (!Array.isArray(b.memberIds) || b.memberIds.length < 2 || !b.memberIds.every(m => typeof m === 'string' && m.length > 0)) fail('Invalid bond entry');
  }
  return true;
}

function snapshot(rt, actorId) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || rt.state.lifecycle !== 'RUNNING') {
    return { bonded: false, partySplitActive: false, taijiActive: false, noiseMasked: false, hidden: false, movementBlocked: false };
  }
  const now = rt.now();
  return {
    bonded: activePhase(s.bonds, rt).some(x => x.memberIds.includes(actorId)),
    partySplitActive: activePhase(s.partySplits, rt).length > 0,
    taijiActive: activePhase(s.taiji, rt).some(x => x.actorId === actorId),
    noiseMasked: activeTime(s.hearingMasks, now).some(x => x.roomId === rt.state.roomId),
    hidden: isHidden(rt, actorId),
    movementBlocked: isMovementBlocked(rt, actorId)
  };
}

module.exports = {
  DATA, ITEMS, STORE_KEY, use, tick, reset, isMovementBlocked, onMove, isHidden,
  canTarget, isNoiseMasked, splitIncomingDamage, validateState, snapshot
};
