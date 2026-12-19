'use strict';

const DATA = require('./relic-counter-items.json');
const { currentPhaseId } = require('./phase-identity.cjs');
const STORE_KEY = 'relicCounterItems';
const ITEMS = new Map(DATA.items.map(row => [row.id, Object.freeze(row)]));
const STORE_LISTS = ['reveals', 'doorWards', 'shields', 'mightBuffs', 'steadyHands', 'blinds', 'freezes', 'faradayGuards', 'fakeNoiseWards'];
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
  for (const k of ['reveals', 'doorWards', 'blinds', 'freezes']) {
    const before = Array.isArray(s[k]) ? s[k].length : 0;
    s[k] = activeTime(s[k], now);
    removed += before - s[k].length;
  }
  for (const k of ['mightBuffs', 'steadyHands', 'faradayGuards', 'fakeNoiseWards']) {
    const before = Array.isArray(s[k]) ? s[k].length : 0;
    s[k] = activePhase(s[k], rt);
    removed += before - s[k].length;
  }
  return removed;
}

function durationMultiplier(rt, actorId) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || rt.state.lifecycle !== 'RUNNING') return 1;
  const entry = activePhase(s.steadyHands, rt).find(x => x.actorId === actorId);
  return entry ? entry.multiplier : 1;
}

function meleeDamageBonus(rt, actorId) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || rt.state.lifecycle !== 'RUNNING') return 0;
  return activePhase(s.mightBuffs, rt)
    .filter(x => x.actorId === actorId)
    .reduce((sum, x) => sum + (x.bonus || 0), 0);
}

function isHidden(rt, actorId) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || rt.state.lifecycle !== 'RUNNING') return false;
  return activePhase(s.faradayGuards, rt).some(x => x.actorId === actorId);
}

function canTarget(rt, monsterId, actorId) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || rt.state.lifecycle !== 'RUNNING') return true;
  if (isHidden(rt, actorId)) return false;
  if (activeTime(s.blinds, rt.now()).some(x => x.monsterId === monsterId)) return false;
  return true;
}

function canCross(rt, monsterId, fromNode, toNode) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || rt.state.lifecycle !== 'RUNNING') return true;
  const now = rt.now();
  if (activeTime(s.blinds, now).some(x => x.monsterId === monsterId && x.pinnedNode === fromNode)) return false;
  if (activeTime(s.freezes, now).some(x => x.monsterId === monsterId && x.pinnedNode === fromNode)) return false;
  if (activeTime(s.doorWards, now).some(x => x.anchorId === toNode || x.anchorId === fromNode)) return false;
  return true;
}

function blocksFakeNoise(rt, anchorId) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || rt.state.lifecycle !== 'RUNNING') return false;
  return activePhase(s.fakeNoiseWards, rt).some(x => !anchorId || x.anchorId === anchorId);
}

function consumeHealthBlock(rt, actorId, amount) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || rt.state.lifecycle !== 'RUNNING' || !Number.isFinite(amount) || amount <= 0) return null;
  const idx = s.shields.findIndex(x => x.actorId === actorId && x.blocksHealth);
  if (idx < 0) return null;
  const [shield] = s.shields.splice(idx, 1);
  rt.event('relic-hit-blocked', actorId, { sourceId: shield.sourceId, originalDamage: amount });
  return { blocked: true, reduced: 0 };
}

function consumeCurseBlock(rt, actorId) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || rt.state.lifecycle !== 'RUNNING') return null;
  const idx = s.shields.findIndex(x => x.actorId === actorId && x.blocksCurse);
  if (idx < 0) return null;
  const [shield] = s.shields.splice(idx, 1);
  rt.event('relic-curse-blocked', actorId, { sourceId: shield.sourceId });
  return { applied: false, reason: 'relic-ward' };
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

function use(rt, { actorId, itemId, target }) {
  if (rt.state.lifecycle !== 'RUNNING') fail('Scenario is not running');
  const actor = rt.state.players?.[actorId], item = rt.state.items?.[itemId];
  if (!actor || !actor.connected) fail('Connected participant required');
  if (actor.health <= 0) fail('Downed participants cannot act');
  if (!item || item.owner !== actorId || !actor.inventory.includes(itemId)) fail('Item not owned');
  const row = ITEMS.get(item.typeId);
  if (!row) fail('Unknown relic/counter item');
  if (item.spent || item.uses <= 0) fail('Item exhausted');
  const now = rt.now();
  if (now < (item.readyAt || 0)) fail('Item cooling down');
  if (actor.sanity < row.sanityCost) fail('Insufficient Sanity');

  const hadStore = Object.hasOwn(rt.state, STORE_KEY);
  const oldStore = hadStore ? clone(rt.state[STORE_KEY]) : undefined;
  const oldSanity = actor.sanity;
  const oldItem = clone(item);
  const oldMonsters = clone(rt.state.monsters);
  const oldObjective = clone(rt.state.objective);
  const oldWorldEffects = rt.state.worldEffects ? clone(rt.state.worldEffects) : undefined;
  const oldCleanse = rt.state.statusCleanseItems ? clone(rt.state.statusCleanseItems) : undefined;
  const oldEvents = Array.isArray(rt.state.events) ? rt.state.events.slice() : null;

  try {
    const store = ensure(rt);
    const phaseId = currentPhaseId(rt.state);
    const roomId = rt.state.roomId;
    const result = { sourceId: row.id, operation: row.operation };

    if (row.operation === 'bell_rally_reveal') {
      if (target !== `anchor:${actor.nodeRole}`) fail('Stand at your selected anchor to ring the bell');
      actor.sanity -= row.sanityCost;
      store.reveals.push({ kind: 'items', anchorId: actor.nodeRole, expiresAt: now + row.durationMs, sourceId: row.id });
      rt.event('bell-rally', actorId, { anchorId: actor.nodeRole, sourceId: row.id, durationMs: row.durationMs, simulated: true });
      result.anchorId = actor.nodeRole;
      result.expiresAt = now + row.durationMs;
    } else if (row.operation === 'lantern_ward_reveal') {
      if (target !== `anchor:${actor.nodeRole}`) fail('Stand at your selected anchor to place the lantern');
      actor.sanity -= row.sanityCost;
      store.fakeNoiseWards.push({ anchorId: actor.nodeRole, roomId, phaseId, sourceId: row.id });
      const monsterNodes = Object.values(rt.state.monsters || {}).map(m => ({ monsterId: m.id, nodeRole: m.nodeRole }));
      store.reveals.push({ kind: 'monsters', anchorId: actor.nodeRole, monsterNodes, expiresAt: now + 60000, sourceId: row.id });
      result.anchorId = actor.nodeRole;
      result.monsterNodes = monsterNodes;
    } else if (row.operation === 'compass_safe_anchor') {
      if (target !== 'self') fail('Invalid item target');
      actor.sanity -= row.sanityCost;
      const safeAnchor = rt.state.objective?.highRoom || 'hall';
      store.reveals.push({ kind: 'safe-anchor', anchorId: safeAnchor, expiresAt: now + 30000, sourceId: row.id });
      result.safeAnchor = safeAnchor;
    } else if (row.operation === 'bagua_ward_reveal') {
      if (actor.nodeRole !== 'tribute-door' || target !== 'anchor:tribute-door') fail('Bagua Mirror must be placed at the tribute-door anchor');
      actor.sanity -= row.sanityCost;
      store.doorWards.push({ anchorId: 'tribute-door', expiresAt: now + row.durationMs, sourceId: row.id });
      const monsterNodes = Object.values(rt.state.monsters || {}).map(m => ({ monsterId: m.id, nodeRole: m.nodeRole }));
      store.reveals.push({ kind: 'monsters', anchorId: 'tribute-door', monsterNodes, expiresAt: now + 8000, sourceId: row.id });
      if (rt.state.scenarioId === 'H9-02.fairy-vote') {
        rt.state.objective.changelingRevealed = true;
        rt.event('fairy-changeling-revealed', actorId, { sourceId: row.id, simulated: true });
      }
      result.anchorId = 'tribute-door';
      result.expiresAt = now + row.durationMs;
    } else if (row.operation === 'jade_block_one') {
      if (target !== 'self') fail('Invalid item target');
      actor.sanity -= row.sanityCost;
      store.shields.push({ actorId, blocksHealth: true, blocksCurse: true, sourceId: row.id });
    } else if (row.operation === 'cleanse_anchor_curse') {
      if (target !== `anchor:${actor.nodeRole}`) fail('Stand at your selected anchor to cleanse it');
      actor.sanity -= row.sanityCost;
      const cleared = clearAnchorCurses(rt, actor.nodeRole);
      result.anchorId = actor.nodeRole;
      result.cleared = cleared;
    } else if (row.operation === 'might_phase_buff') {
      if (target !== 'self') fail('Invalid item target');
      actor.sanity -= row.sanityCost;
      store.mightBuffs.push({ actorId, roomId, phaseId, bonus: row.meleeBonus, sourceId: row.id });
      result.meleeBonus = row.meleeBonus;
    } else if (row.operation === 'gris_gris_ward') {
      if (target !== 'self') fail('Invalid item target');
      actor.sanity -= row.sanityCost;
      store.shields.push({ actorId, blocksHealth: false, blocksCurse: true, sourceId: row.id });
      store.steadyHands.push({ actorId, roomId, phaseId, multiplier: row.multiplier, sourceId: row.id });
      result.multiplier = row.multiplier;
    } else if (row.operation === 'reveal_monster_node') {
      if (target !== 'self') fail('Invalid item target');
      actor.sanity -= row.sanityCost;
      const monsterNodes = Object.values(rt.state.monsters || {}).map(m => ({ monsterId: m.id, nodeRole: m.nodeRole }));
      store.reveals.push({ kind: 'monsters', monsterNodes, expiresAt: now + row.durationMs, sourceId: row.id });
      result.monsterNodes = monsterNodes;
      result.expiresAt = now + row.durationMs;
    } else if (row.operation === 'dazzle_blind') {
      if (typeof target !== 'string' || !target.startsWith('monster:') || target.length <= 8) fail('Choose a named monster');
      const monsterId = target.slice(8), monster = rt.state.monsters?.[monsterId];
      if (!monster) fail('Unknown monster');
      const duration = monster.kind === 'boss' ? row.bossBreakFreeMs : row.durationMs;
      actor.sanity -= row.sanityCost;
      store.blinds.push({ monsterId, pinnedNode: monster.nodeRole, expiresAt: now + duration, sourceId: row.id });
      monster.targetId = null;
      result.monsterId = monsterId;
      result.durationMs = duration;
      result.expiresAt = now + duration;
    } else if (row.operation === 'room_machine_freeze') {
      if (target !== 'room') fail('Invalid item target');
      actor.sanity -= row.sanityCost;
      const frozen = [];
      for (const m of Object.values(rt.state.monsters || {})) {
        const duration = m.kind === 'boss' ? row.bossBreakFreeMs : row.durationMs;
        store.freezes.push({ monsterId: m.id, pinnedNode: m.nodeRole, expiresAt: now + duration, sourceId: row.id });
        frozen.push({ monsterId: m.id, durationMs: duration });
      }
      result.frozen = frozen;
    } else if (row.operation === 'faraday_stealth') {
      if (target !== 'self') fail('Invalid item target');
      actor.sanity -= row.sanityCost;
      store.faradayGuards.push({ actorId, roomId, phaseId, sourceId: row.id });
      for (const m of Object.values(rt.state.monsters || {})) if (m.targetId === actorId) m.targetId = null;
    } else if (row.operation === 'chronos_freeze_timer') {
      if (target !== 'room') fail('Invalid item target');
      actor.sanity -= row.sanityCost;
      let extended = false;
      if (Number.isFinite(rt.state.objective?.deadlineAt)) {
        rt.state.objective.deadlineAt += row.extendMs;
        if (Number.isFinite(rt.state.objective.remainingMs)) {
          rt.state.objective.remainingMs = Math.max(0, rt.state.objective.deadlineAt - now);
        }
        extended = true;
      }
      rt.event('chronos-timer-frozen', actorId, { extendMs: row.extendMs, extended, sourceId: row.id, simulated: true });
      result.extendMs = row.extendMs;
      result.extended = extended;
    } else {
      fail('Unsupported relic/counter operation');
    }

    item.uses--;
    item.spent = item.uses === 0;
    item.readyAt = now + row.cooldownMs;
    rt.event('relic-counter-item-used', actorId, { itemId, sourceId: row.id, target, usesRemaining: item.uses, ...result });
    return result;
  } catch (err) {
    if (hadStore) rt.state[STORE_KEY] = oldStore; else delete rt.state[STORE_KEY];
    actor.sanity = oldSanity;
    rt.state.items[itemId] = oldItem;
    rt.state.monsters = oldMonsters;
    rt.state.objective = oldObjective;
    if (oldWorldEffects !== undefined) rt.state.worldEffects = oldWorldEffects;
    if (oldCleanse !== undefined) rt.state.statusCleanseItems = oldCleanse;
    if (oldEvents && Array.isArray(rt.state.events)) rt.state.events.splice(0, rt.state.events.length, ...oldEvents);
    throw err;
  }
}

function validateState(store) {
  if (store === undefined) return true;
  if (!store || typeof store !== 'object' || Array.isArray(store)) fail('Invalid relic/counter checkpoint store');
  for (const k of STORE_LISTS) {
    if (!Array.isArray(store[k])) fail(`Invalid relic/counter checkpoint ${k}`);
    for (const e of store[k]) if (!e || typeof e !== 'object' || Array.isArray(e)) fail(`Invalid relic/counter entry in ${k}`);
  }
  for (const k of ['reveals', 'doorWards', 'blinds', 'freezes']) {
    for (const e of store[k]) if (!safe(e.expiresAt)) fail(`Invalid relic/counter expiry in ${k}`);
  }
  return true;
}

function snapshot(rt, actorId) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || rt.state.lifecycle !== 'RUNNING') {
    return { reveals: [], shieldActive: false, meleeBonus: 0, steadyHand: false, faradayHidden: false, blindedMonsterIds: [], frozenMonsterIds: [] };
  }
  const now = rt.now();
  return {
    reveals: activeTime(s.reveals, now).map(r => clone(r)),
    shieldActive: s.shields.some(x => x.actorId === actorId),
    meleeBonus: meleeDamageBonus(rt, actorId),
    steadyHand: activePhase(s.steadyHands, rt).some(x => x.actorId === actorId),
    faradayHidden: isHidden(rt, actorId),
    blindedMonsterIds: [...new Set(activeTime(s.blinds, now).map(x => x.monsterId))],
    frozenMonsterIds: [...new Set(activeTime(s.freezes, now).map(x => x.monsterId))]
  };
}

module.exports = {
  DATA, ITEMS, STORE_KEY, use, tick, reset, durationMultiplier, meleeDamageBonus,
  isHidden, canTarget, canCross, blocksFakeNoise, consumeHealthBlock,
  consumeCurseBlock, validateState, snapshot
};
