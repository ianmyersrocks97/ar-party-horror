'use strict';

const DATA = require('./arsenal-items.json');
const C = require('./catalog.cjs');
const STORE_KEY = 'arsenalItems';
const ITEMS = new Map(DATA.items.map(row => [row.id, Object.freeze(row)]));
const TALOS_SCENARIOS = new Set(['finale:H10-01', 'finale:H10-03', 'H7-03.guardian-wakes']);
const clone = x => JSON.parse(JSON.stringify(x));
const fail = msg => { throw Error(msg); };
const safe = n => Number.isSafeInteger(n) && n >= 0;

function ensure(rt) {
  if (!rt.state[STORE_KEY] || typeof rt.state[STORE_KEY] !== 'object' || Array.isArray(rt.state[STORE_KEY])) {
    rt.state[STORE_KEY] = { marks: [], stuns: [], silences: [], weakPoints: [] };
  }
  const s = rt.state[STORE_KEY];
  for (const k of ['marks', 'stuns', 'silences', 'weakPoints']) {
    if (!Array.isArray(s[k])) s[k] = [];
  }
  return s;
}

function reset(rt) {
  if (!rt?.state) return;
  rt.state[STORE_KEY] = { marks: [], stuns: [], silences: [], weakPoints: [] };
}

function activeTime(list, now) {
  return Array.isArray(list) ? list.filter(x => x && Number.isFinite(x.expiresAt) && now < x.expiresAt) : [];
}

function tick(rt) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || rt.state.lifecycle !== 'RUNNING') return 0;
  const now = rt.now();
  let removed = 0;
  for (const k of ['marks', 'stuns', 'silences', 'weakPoints']) {
    const before = Array.isArray(s[k]) ? s[k].length : 0;
    s[k] = activeTime(s[k], now);
    removed += before - s[k].length;
  }
  return removed;
}

function consumeWeakPointMultiplier(rt) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || rt.state.lifecycle !== 'RUNNING') return 1;
  s.weakPoints = activeTime(s.weakPoints, rt.now());
  if (!s.weakPoints.length) return 1;
  const entry = s.weakPoints.shift();
  rt.event('weak-point-consumed', null, { monsterId: entry.monsterId, multiplier: entry.multiplier || 2, sourceId: entry.sourceId });
  return entry.multiplier || 2;
}

function canTarget(rt, monsterId) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || rt.state.lifecycle !== 'RUNNING') return true;
  return !activeTime(s.stuns, rt.now()).some(x => x.monsterId === monsterId && x.blocksTargeting);
}

function canCross(rt, monsterId, fromNode) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || rt.state.lifecycle !== 'RUNNING') return true;
  return !activeTime(s.stuns, rt.now()).some(x => x.monsterId === monsterId && x.pinnedNode === fromNode);
}

function isSilenced(rt, monsterId) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || rt.state.lifecycle !== 'RUNNING') return false;
  return activeTime(s.silences, rt.now()).some(x => !monsterId || x.monsterId === monsterId);
}

function isAdjacent(rt, from, to) {
  return from !== to && Array.isArray(rt.room?.graph?.edges) && rt.room.graph.edges.some(e => (e[0] === from && e[1] === to) || (e[0] === to && e[1] === from));
}

function knockbackMonster(rt, monster, actorNode) {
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
  if (!row) fail('Unknown arsenal item');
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
  const oldExtensions = rt.state.extensions ? clone(rt.state.extensions) : undefined;
  const hadExtensions = Object.hasOwn(rt.state, 'extensions');
  const oldWorldEffects = rt.state.worldEffects ? clone(rt.state.worldEffects) : undefined;
  const oldEvents = Array.isArray(rt.state.events) ? rt.state.events.slice() : null;

  try {
    const store = ensure(rt);
    const result = { sourceId: row.id, operation: row.operation };

    if (row.operation === 'excalibur_cut') {
      if (target === 'boss') {
        actor.sanity -= row.sanityCost;
        rt.applyCreatureDamage(actorId, itemId, { id: row.id, damage: row.damage, attackKind: row.attackKind }, 'boss');
        result.damage = row.damage;
      } else if (typeof target === 'string' && target.startsWith('player:') && target.length > 7) {
        const targetId = target.slice(7);
        const teammate = rt.state.players?.[targetId];
        if (!teammate || !teammate.connected || targetId === actorId) fail('Choose a different connected teammate');
        let freed = null;
        if (rt.state.scenarioId === 'H9-03.troll-toll' && Array.isArray(rt.state.objective.petrified) && rt.state.objective.petrified.includes(targetId)) {
          rt.state.objective.petrified = rt.state.objective.petrified.filter(id => id !== targetId);
          freed = 'petrified';
        } else {
          const webPart = rt.state.extensions?.webHaunts?.participants?.[targetId];
          if (webPart && (webPart.status === 'WEB_REELED' || webPart.status === 'FROZEN')) {
            freed = webPart.status.toLowerCase();
            webPart.status = 'FREE';
            delete webPart.webReeledAt;
            delete webPart.webReeledFrom;
            delete webPart.frozenAt;
          }
        }
        if (!freed) fail('Teammate has no petrification, web, or freeze binding to cut');
        actor.sanity -= row.sanityCost;
        result.freedTargetId = targetId;
        result.freedStatus = freed;
        rt.event('excalibur-binding-cut', actorId, { targetId, freed, sourceId: row.id });
      } else {
        fail('Invalid Excalibur target');
      }
    } else {
      const { monsterId, monster } = requireMonster(rt, target);
      actor.sanity -= row.sanityCost;
      result.monsterId = monsterId;

      if (row.operation === 'weak_point_reveal') {
        store.weakPoints.push({ monsterId, expiresAt: now + row.durationMs, multiplier: row.multiplier || 2, sourceId: row.id });
        result.expiresAt = now + row.durationMs;
      } else {
        const dmg = row.operation === 'hephaestus_smash' && TALOS_SCENARIOS.has(rt.state.scenarioId)
          ? row.talosDamage
          : row.damage;
        rt.applyCreatureDamage(actorId, itemId, { id: row.id, damage: dmg, attackKind: row.attackKind }, target);
        result.damage = dmg;

        if (row.operation === 'arrow_rama_pin' || row.operation === 'talos_nail_pin') {
          store.stuns.push({ monsterId, pinnedNode: monster.nodeRole, expiresAt: now + row.durationMs, blocksTargeting: false, sourceId: row.id });
          result.expiresAt = now + row.durationMs;
        } else if (row.operation === 'dreidel_mark' || row.operation === 'tofu_mark') {
          store.marks.push({ monsterId, nodeRole: monster.nodeRole, expiresAt: now + row.durationMs, sourceId: row.id });
          result.expiresAt = now + row.durationMs;
        } else if (row.operation === 'storm_lightning_strike') {
          const duration = monster.kind === 'boss' ? row.bossBreakFreeMs : row.durationMs;
          store.stuns.push({ monsterId, pinnedNode: monster.nodeRole, expiresAt: now + duration, blocksTargeting: false, sourceId: row.id });
          store.silences.push({ monsterId, expiresAt: now + row.durationMs, sourceId: row.id });
          result.durationMs = duration;
          result.expiresAt = now + duration;
        } else if (row.operation === 'eagle_rally_stun') {
          const duration = monster.kind === 'boss' ? row.bossBreakFreeMs : row.durationMs;
          store.stuns.push({ monsterId, pinnedNode: monster.nodeRole, expiresAt: now + duration, blocksTargeting: false, sourceId: row.id });
          rt.event('eagle-rally', actorId, { anchorId: actor.nodeRole, monsterId, durationMs: duration, simulated: true });
          result.anchorId = actor.nodeRole;
          result.durationMs = duration;
          result.expiresAt = now + duration;
        } else if (row.operation === 'pr_plate_stagger') {
          store.stuns.push({ monsterId, pinnedNode: monster.nodeRole, expiresAt: now + row.durationMs, blocksTargeting: false, sourceId: row.id });
          rt.event('whole-house-noise', actorId, { sourceId: row.id, anchorId: actor.nodeRole, simulated: true });
          result.expiresAt = now + row.durationMs;
        } else if (row.operation === 'knockback_strike') {
          const moved = knockbackMonster(rt, monster, actor.nodeRole);
          if (moved) {
            result.knockbackFrom = moved.from;
            result.knockbackTo = moved.to;
            rt.event('monster-knocked-back', actorId, { monsterId, from: moved.from, to: moved.to, sourceId: row.id });
          }
        } else if (row.operation === 'pepper_blind_stun') {
          const duration = monster.kind === 'boss' ? row.bossBreakFreeMs : row.durationMs;
          store.stuns.push({ monsterId, pinnedNode: monster.nodeRole, expiresAt: now + duration, blocksTargeting: true, sourceId: row.id });
          monster.targetId = null;
          result.durationMs = duration;
          result.expiresAt = now + duration;
        } else if (row.operation === 'cold_iron_reveal') {
          store.marks.push({ monsterId, nodeRole: monster.nodeRole, expiresAt: now + row.durationMs, sourceId: row.id });
          if (rt.state.scenarioId === 'H9-02.fairy-vote') {
            rt.state.objective.changelingRevealed = true;
            rt.event('fairy-changeling-revealed', actorId, { sourceId: row.id, simulated: true });
          }
          result.expiresAt = now + row.durationMs;
        }
      }
    }

    if (row.unlimitedAmmo) {
      item.uses = row.uses;
      item.spent = false;
    } else {
      item.uses--;
      item.spent = item.uses === 0;
    }
    item.readyAt = now + row.cooldownMs;
    rt.event('arsenal-item-used', actorId, { itemId, sourceId: row.id, target, usesRemaining: item.uses, ...result });
    return result;
  } catch (err) {
    if (hadStore) rt.state[STORE_KEY] = oldStore; else delete rt.state[STORE_KEY];
    actor.sanity = oldSanity;
    rt.state.items[itemId] = oldItem;
    rt.state.monsters = oldMonsters;
    rt.state.effects = oldEffects;
    rt.state.objective = oldObjective;
    if (hadExtensions) rt.state.extensions = oldExtensions; else delete rt.state.extensions;
    if (oldWorldEffects !== undefined) rt.state.worldEffects = oldWorldEffects;
    if (oldEvents && Array.isArray(rt.state.events)) rt.state.events.splice(0, rt.state.events.length, ...oldEvents);
    throw err;
  }
}

function validateState(store) {
  if (store === undefined) return true;
  if (!store || typeof store !== 'object' || Array.isArray(store)) fail('Invalid arsenal checkpoint store');
  for (const k of ['marks', 'stuns', 'silences', 'weakPoints']) {
    if (!Array.isArray(store[k])) fail(`Invalid arsenal checkpoint ${k}`);
    for (const e of store[k]) if (!e || typeof e !== 'object' || Array.isArray(e) || !safe(e.expiresAt)) fail(`Invalid arsenal expiry in ${k}`);
  }
  return true;
}

function snapshot(rt) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || rt.state.lifecycle !== 'RUNNING') return { marks: [], stunnedMonsterIds: [], silencedMonsterIds: [], weakPointActive: false };
  const now = rt.now();
  return {
    marks: activeTime(s.marks, now).map(x => ({ monsterId: x.monsterId, nodeRole: x.nodeRole, sourceId: x.sourceId, expiresAt: x.expiresAt })),
    stunnedMonsterIds: [...new Set(activeTime(s.stuns, now).map(x => x.monsterId))],
    silencedMonsterIds: [...new Set(activeTime(s.silences, now).map(x => x.monsterId))],
    weakPointActive: activeTime(s.weakPoints, now).length > 0
  };
}

module.exports = {
  DATA, ITEMS, STORE_KEY, use, tick, reset, consumeWeakPointMultiplier,
  canTarget, canCross, isSilenced, validateState, snapshot
};
