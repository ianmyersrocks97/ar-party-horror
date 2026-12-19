'use strict';

const DATA = require('./sacred-ward-items.json');
const Professions = require('./professions.cjs');
const { currentPhaseId } = require('./phase-identity.cjs');
const STORE_KEY = 'sacredWardItems';
const ITEMS = new Map(DATA.items.map(row => [row.id, Object.freeze(row)]));
const STORE_LISTS = ['candles', 'doorWards', 'safeNodes', 'roomBlessings', 'curseShields', 'identityGuards', 'stealthBursts', 'protectors'];
const AFFLICTION_TYPES = new Set(['curse', 'panic', 'fear', 'confusion']);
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
  for (const k of ['stealthBursts']) {
    const before = Array.isArray(s[k]) ? s[k].length : 0;
    s[k] = activeTime(s[k], now);
    removed += before - s[k].length;
  }
  for (const k of ['doorWards', 'safeNodes', 'roomBlessings', 'identityGuards', 'protectors']) {
    const before = Array.isArray(s[k]) ? s[k].length : 0;
    s[k] = activePhase(s[k], rt);
    removed += before - s[k].length;
  }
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

function onMove(rt, actorId) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || !Array.isArray(s.candles)) return;
  const p = rt.state.players?.[actorId];
  if (p?.movementMode === 'running') {
    const before = s.candles.length;
    s.candles = s.candles.filter(c => c.actorId !== actorId);
    if (s.candles.length !== before) {
      rt.event('candle-flickered-out', actorId, { reason: 'running' });
    }
  }
}

function lightAt(rt, anchorId) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || rt.state.lifecycle !== 'RUNNING') return false;
  return s.candles.some(c => {
    const p = rt.state.players?.[c.actorId];
    return p?.connected && p.health > 0 && p.nodeRole === anchorId;
  });
}

function speciesBlocked(blockedSpecies, species) {
  if (blockedSpecies === 'all') return true;
  return Array.isArray(blockedSpecies) && blockedSpecies.includes(species);
}

function canCross(rt, monsterId, fromNode, toNode) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || rt.state.lifecycle !== 'RUNNING') return true;
  const species = rt.state.monsters?.[monsterId]?.species;
  for (const ward of activePhase(s.doorWards, rt)) {
    if ((ward.anchorId === toNode || ward.anchorId === fromNode) && speciesBlocked(ward.blockedSpecies, species)) {
      return false;
    }
  }
  return true;
}

function isHidden(rt, actorId) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || rt.state.lifecycle !== 'RUNNING') return false;
  return activeTime(s.stealthBursts, rt.now()).some(x => x.kind === 'hide' && x.actorId === actorId);
}

function isNoiseMasked(rt, actorId) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || rt.state.lifecycle !== 'RUNNING') return false;
  return activeTime(s.stealthBursts, rt.now()).some(x => x.kind === 'silent' && x.actorId === actorId);
}

function canTarget(rt, monsterId, actorId) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || rt.state.lifecycle !== 'RUNNING') return true;
  if (isHidden(rt, actorId)) return false;
  const activeProtector = activePhase(s.protectors, rt).find(x => {
    const p = rt.state.players?.[x.actorId];
    return p?.connected && p.health > 0;
  });
  if (activeProtector && activeProtector.actorId !== actorId) return false;
  return true;
}

function blocksFakeView(rt, subjectId) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || rt.state.lifecycle !== 'RUNNING') return false;
  return activePhase(s.identityGuards, rt).some(x => x.actorId === subjectId);
}

function blocksFakeNoise(rt, anchorId) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || rt.state.lifecycle !== 'RUNNING') return false;
  return activePhase(s.roomBlessings, rt).some(x => x.blocksFakeNoise && (!anchorId || x.anchorId === anchorId || x.roomId === rt.state.roomId));
}

function consumeCurseBlock(rt, actorId) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || rt.state.lifecycle !== 'RUNNING') return null;
  const idx = s.curseShields.findIndex(x => x.actorId === actorId);
  if (idx < 0) return null;
  const [shield] = s.curseShields.splice(idx, 1);
  rt.event('sacred-curse-blocked', actorId, { sourceId: shield.sourceId });
  return { applied: false, reason: 'sacred-ward' };
}

function clearStatuses(rt, subjectType, subjectId, typeSet) {
  let cleared = 0;
  for (const list of [rt.state.worldEffects?.statuses, rt.state.statusCleanseItems?.statuses]) {
    if (!Array.isArray(list)) continue;
    for (let i = list.length - 1; i >= 0; i--) {
      const entry = list[i];
      if (entry && entry.subjectType === subjectType && entry.subjectId === subjectId && typeSet.has(entry.type)) {
        list.splice(i, 1);
        cleared++;
      }
    }
  }
  return cleared;
}

function freeTeammateBinding(rt, targetId) {
  if (rt.state.scenarioId === 'H9-03.troll-toll' && Array.isArray(rt.state.objective?.petrified) && rt.state.objective.petrified.includes(targetId)) {
    rt.state.objective.petrified = rt.state.objective.petrified.filter(id => id !== targetId);
    return 'petrified';
  }
  const webPart = rt.state.extensions?.webHaunts?.participants?.[targetId];
  if (webPart && (webPart.status === 'WEB_REELED' || webPart.status === 'FROZEN')) {
    const freed = webPart.status.toLowerCase();
    webPart.status = 'FREE';
    delete webPart.webReeledAt;
    delete webPart.webReeledFrom;
    delete webPart.frozenAt;
    return freed;
  }
  return null;
}

function use(rt, { actorId, itemId, target }) {
  if (rt.state.lifecycle !== 'RUNNING') fail('Scenario is not running');
  const actor = rt.state.players?.[actorId], item = rt.state.items?.[itemId];
  if (!actor || !actor.connected) fail('Connected participant required');
  if (actor.health <= 0) fail('Downed participants cannot act');
  if (!item || item.owner !== actorId || !actor.inventory.includes(itemId)) fail('Item not owned');
  const row = ITEMS.get(item.typeId);
  if (!row) fail('Unknown sacred ward item');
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

    if (row.operation === 'endless_candle_light') {
      if (target !== 'self') fail('Invalid item target');
      actor.sanity -= row.sanityCost;
      store.candles = store.candles.filter(c => c.actorId !== actorId || c.sourceId !== row.id);
      store.candles.push({ actorId, sourceId: row.id });
      result.anchorId = actor.nodeRole;
    } else if (row.operation === 'phase_demon_door_ward' || row.operation === 'phase_door_and_curse_ward') {
      if (actor.nodeRole !== 'tribute-door' || target !== 'anchor:tribute-door') fail('Door wards must be placed at the tribute-door anchor');
      actor.sanity -= row.sanityCost;
      store.doorWards.push({
        anchorId: 'tribute-door', roomId, phaseId, sourceId: row.id,
        blockedSpecies: Array.isArray(row.blockedSpecies) ? row.blockedSpecies.slice() : row.blockedSpecies
      });
      if (row.operation === 'phase_door_and_curse_ward') {
        store.curseShields.push({ actorId, sourceId: row.id });
      }
      result.anchorId = 'tribute-door';
    } else if (row.operation === 'clear_affliction_or_denial') {
      if (target !== 'self') fail('Invalid item target');
      actor.sanity -= row.sanityCost;
      const cleared = clearStatuses(rt, 'player', actorId, AFFLICTION_TYPES);
      let denialCleared = false;
      if (rt.state.scenarioId === 'H7-02.kraken-head' && rt.state.objective?.nodeDenied) {
        rt.state.objective.nodeDenied = false;
        denialCleared = true;
      }
      result.cleared = cleared;
      result.denialCleared = denialCleared;
    } else if (row.operation === 'free_grapple_or_revive') {
      if (typeof target !== 'string' || !target.startsWith('player:') || target.length <= 7) fail('Choose a teammate at your anchor');
      const targetId = target.slice(7), teammate = rt.state.players?.[targetId];
      if (!teammate || targetId === actorId || !teammate.connected || teammate.nodeRole !== actor.nodeRole) {
        fail('Target must be a different connected teammate at your anchor');
      }
      actor.sanity -= row.sanityCost;
      const freed = freeTeammateBinding(rt, targetId);
      if (freed) {
        result.freedTargetId = targetId;
        result.freedStatus = freed;
      } else {
        const bonus = Professions.healingBonuses(actor, teammate, { id: row.id }, row.healthDelta, 0);
        teammate.health = Math.min(100, teammate.health + row.healthDelta + bonus.health);
        result.healedTargetId = targetId;
        result.health = teammate.health;
      }
    } else if (row.operation === 'veil_crossing_hide') {
      if (target !== 'self') fail('Invalid item target');
      actor.sanity -= row.sanityCost;
      store.stealthBursts.push({ actorId, kind: 'hide', expiresAt: now + row.durationMs, sourceId: row.id });
      for (const m of Object.values(rt.state.monsters || {})) if (m.targetId === actorId) m.targetId = null;
      result.expiresAt = now + row.durationMs;
    } else if (row.operation === 'kirpan_cut_binding') {
      if (target === 'self') {
        let cut = null;
        if (rt.state.scenarioId === 'H7-03.guardian-wakes') {
          const map = { 'hall-fork': 'web-1', 'corner-a': 'web-2', 'corner-b': 'web-3' };
          const web = map[actor.nodeRole];
          if (web && Array.isArray(rt.state.objective.websCut) && !rt.state.objective.websCut.includes(web)) {
            rt.state.objective.websCut.push(web);
            rt.state.objective.websCut.sort();
            cut = web;
            rt.event('guardian-web-cut', actorId, { web, sourceId: row.id, count: rt.state.objective.websCut.length, simulated: true });
          }
        } else if (rt.state.scenarioId === 'H5-01.demon-banish' && Array.isArray(rt.state.objective.signedBy) && rt.state.objective.signedBy.length > 0) {
          rt.state.objective.signedBy = [];
          rt.state.objective.loopholeBroken = true;
          cut = 'bargain';
        }
        if (!cut) fail('No web at your node or signed bargain to cut');
        actor.sanity -= row.sanityCost;
        result.cut = cut;
      } else if (typeof target === 'string' && target.startsWith('player:') && target.length > 7) {
        const targetId = target.slice(7), teammate = rt.state.players?.[targetId];
        if (!teammate || targetId === actorId || !teammate.connected) fail('Choose a different connected teammate');
        const freed = freeTeammateBinding(rt, targetId);
        if (!freed) fail('Teammate has no binding to cut');
        actor.sanity -= row.sanityCost;
        result.freedTargetId = targetId;
        result.freedStatus = freed;
      } else {
        fail('Invalid Kirpan target');
      }
    } else if (row.operation === 'identity_guard') {
      if (target !== 'self') fail('Invalid item target');
      actor.sanity -= row.sanityCost;
      store.identityGuards.push({ actorId, roomId, phaseId, sourceId: row.id });
    } else if (row.operation === 'silent_burst') {
      if (target !== 'self') fail('Invalid item target');
      actor.sanity -= row.sanityCost;
      store.stealthBursts.push({ actorId, kind: 'silent', expiresAt: now + row.durationMs, sourceId: row.id });
      result.expiresAt = now + row.durationMs;
    } else if (row.operation === 'protector_taunt') {
      if (target !== 'self') fail('Invalid item target');
      actor.sanity -= row.sanityCost;
      store.protectors.push({ actorId, roomId, phaseId, sourceId: row.id });
      const World = require('./world-runtime.cjs');
      for (const m of Object.values(rt.state.monsters || {})) {
        if (World.canTarget(rt, m.id, actorId)) m.targetId = actorId;
      }
    } else if (row.operation === 'lotus_safe_node') {
      if (target !== `anchor:${actor.nodeRole}`) fail('Stand at your selected anchor to place the Lotus');
      actor.sanity -= row.sanityCost;
      const cleared = clearStatuses(rt, 'anchor', actor.nodeRole, new Set(['curse']));
      store.safeNodes.push({
        anchorId: actor.nodeRole, roomId, phaseId, sourceId: row.id,
        pulseMs: row.pulseMs, sanityPerPulse: row.sanityPerPulse, nextPulseAt: now + row.pulseMs
      });
      result.anchorId = actor.nodeRole;
      result.cleared = cleared;
    } else if (row.operation === 'prayer_flag_blessing') {
      if (target !== `anchor:${actor.nodeRole}`) fail('Stand at your selected anchor to hang the Prayer Flag');
      actor.sanity -= row.sanityCost;
      const healedIds = [];
      for (const p of Object.values(rt.state.players || {})) {
        if (p.connected && p.health > 0) {
          const bonus = Professions.healingBonuses(actor, p, { id: row.id }, 0, row.sanityDelta);
          p.sanity = Math.min(100, p.sanity + row.sanityDelta + bonus.sanity);
          healedIds.push(p.id);
        }
      }
      store.roomBlessings.push({ anchorId: actor.nodeRole, roomId, phaseId, blocksFakeNoise: true, sourceId: row.id });
      result.anchorId = actor.nodeRole;
      result.healedIds = healedIds;
    } else {
      fail('Unsupported sacred ward operation');
    }

    if (row.unlimitedAmmo) {
      item.uses = row.uses;
      item.spent = false;
    } else {
      item.uses--;
      item.spent = item.uses === 0;
    }
    item.readyAt = now + row.cooldownMs;
    rt.event('sacred-ward-item-used', actorId, { itemId, sourceId: row.id, target, usesRemaining: item.uses, ...result });
    return result;
  } catch (err) {
    if (hadStore) rt.state[STORE_KEY] = oldStore; else delete rt.state[STORE_KEY];
    actor.sanity = oldSanity;
    rt.state.players = oldPlayers;
    rt.state.items[itemId] = oldItem;
    rt.state.monsters = oldMonsters;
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
  if (!store || typeof store !== 'object' || Array.isArray(store)) fail('Invalid sacred ward checkpoint store');
  for (const k of STORE_LISTS) {
    if (!Array.isArray(store[k])) fail(`Invalid sacred ward checkpoint ${k}`);
    for (const e of store[k]) if (!e || typeof e !== 'object' || Array.isArray(e)) fail(`Invalid sacred ward entry in ${k}`);
  }
  for (const e of store.stealthBursts) {
    if (!safe(e.expiresAt) || !['hide', 'silent'].includes(e.kind)) fail('Invalid sacred ward stealthBurst');
  }
  for (const e of store.safeNodes) {
    if (!safe(e.nextPulseAt) || !Number.isSafeInteger(e.pulseMs) || e.pulseMs < 100 || e.pulseMs > 600000) fail('Invalid sacred ward safeNode pulse');
  }
  return true;
}

function snapshot(rt, actorId) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || rt.state.lifecycle !== 'RUNNING') {
    return { candleLit: false, curseShieldActive: false, identityGuardActive: false, hidden: false, silent: false, protector: false };
  }
  return {
    candleLit: s.candles.some(c => c.actorId === actorId),
    curseShieldActive: s.curseShields.some(x => x.actorId === actorId),
    identityGuardActive: blocksFakeView(rt, actorId),
    hidden: isHidden(rt, actorId),
    silent: isNoiseMasked(rt, actorId),
    protector: activePhase(s.protectors, rt).some(x => x.actorId === actorId)
  };
}

module.exports = {
  DATA, ITEMS, STORE_KEY, use, tick, reset, onMove, lightAt, canCross,
  isHidden, isNoiseMasked, canTarget, blocksFakeView, blocksFakeNoise,
  consumeCurseBlock, validateState, snapshot
};
