'use strict';

const C = require('./catalog.cjs');
const DATA = require('./profession-wave4.json');

const STORE_KEY = 'professionWave4';
const MAX_ARRAY_LEN = 64;
const MAX_RADIO_LOGS = 128;
const MAX_USE_COUNT = 100;
const MAX_DEPTH = 20;
const FORBIDDEN_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const STORE_KEYS = Object.freeze([
  'version',
  'usesByHaunt',
  'usesByRound',
  'visitedNodes',
  'searchedRooms',
  'doorSeals',
  'downImmunities',
  'monsterStuns',
  'actorIgnores',
  'nodeReveals',
  'barricadeWards',
  'disarmedTraps',
  'spawnedItems',
  'radioLogs'
]);

function freezeDeep(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(freezeDeep);
    Object.freeze(value);
  }
  return value;
}

freezeDeep(DATA);

const PROFESSIONS = new Map(DATA.professions.map(p => [p.id, p]));

const fail = msg => { throw new Error(msg); };
const clone = x => JSON.parse(JSON.stringify(x));

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function assertSafeTree(value, depth = 0) {
  if (depth > MAX_DEPTH) fail('Checkpoint nesting limit exceeded');
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) fail('Non-finite number in checkpoint');
    return;
  }
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return;
  if (Array.isArray(value)) {
    for (const item of value) assertSafeTree(item, depth + 1);
    return;
  }
  if (!isPlainObject(value)) fail('Non-plain object in checkpoint');
  for (const key of Object.getOwnPropertyNames(value)) {
    if (FORBIDDEN_KEYS.has(key)) fail(`Forbidden key in checkpoint: ${key}`);
    assertSafeTree(value[key], depth + 1);
  }
}

function assertExactKeys(obj, expected, label) {
  if (!isPlainObject(obj)) fail(`Invalid ${label}: plain object required`);
  const keys = Object.keys(obj);
  if (keys.length !== expected.length || expected.some(k => !Object.hasOwn(obj, k))) {
    fail(`Invalid ${label}: unexpected or missing keys`);
  }
}

function assertId(value, label, maxLen = 80) {
  if (typeof value !== 'string' || value.length < 1 || value.length > maxLen) {
    fail(`Invalid ${label}: non-empty string required`);
  }
}

function assertRole(value, label) {
  if (typeof value !== 'string' || !C.roles.includes(value)) {
    fail(`Invalid ${label}: unknown spatial role`);
  }
}

function assertSafeInt(value, min, max, label) {
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    fail(`Invalid ${label}: integer in [${min}, ${max}] required`);
  }
}

function assertTier(value, label) {
  if (value !== 1 && value !== 2 && value !== 3) {
    fail(`Invalid ${label}: tier must be 1, 2, or 3`);
  }
}

function createEmptyStore() {
  return {
    version: 1,
    usesByHaunt: {},
    usesByRound: {},
    visitedNodes: {},
    searchedRooms: {},
    doorSeals: [],
    downImmunities: [],
    monsterStuns: [],
    actorIgnores: [],
    nodeReveals: [],
    barricadeWards: [],
    disarmedTraps: [],
    spawnedItems: [],
    radioLogs: []
  };
}

function requireRuntime(rt) {
  if (!rt || !rt.state || typeof rt.now !== 'function') {
    fail('Runtime with state and clock required');
  }
  const now = rt.now();
  if (!Number.isFinite(now) || now < 0) fail('Runtime clock must be a finite non-negative number');
  return now;
}

function emitEvent(rt, type, actorId, payload = {}) {
  if (typeof rt.event === 'function') {
    rt.event(type, actorId, payload);
  }
}

function resolveRoundKey(rt) {
  if (typeof rt?.state?.roundKey === 'string' && rt.state.roundKey.length > 0) {
    return rt.state.roundKey;
  }
  const id = typeof rt?.state?.id === 'string' && rt.state.id.length > 0 ? rt.state.id : 'session';
  const round = Number.isSafeInteger(rt?.state?.round) && rt.state.round > 0 ? rt.state.round : 1;
  return `${id}:round-${round}`;
}

function getTierSpec(actor) {
  if (!actor) return null;
  const prof = PROFESSIONS.get(actor.classId);
  if (!prof) return null;
  const tier = actor.professionTier ?? 1;
  if (tier !== 1 && tier !== 2 && tier !== 3) return null;
  const tierSpec = prof.tiers.find(t => t.tier === tier);
  return tierSpec ? { prof, tier, effects: tierSpec.effects } : null;
}

function isAdjacent(rt, from, to) {
  if (from === to) return false;
  const edges = rt?.room?.graph?.edges;
  return Array.isArray(edges) && edges.some(e => (e[0] === from && e[1] === to) || (e[0] === to && e[1] === from));
}

function pickDisplaceNode(rt, monsterId, fromNode, avoidNode) {
  const edges = rt?.room?.graph?.edges;
  if (!Array.isArray(edges)) return null;
  const World = require('./world-runtime.cjs');
  const neighbors = [];
  for (const edge of edges) {
    if (!Array.isArray(edge) || edge.length < 2) continue;
    const [a, b] = edge;
    if (a === fromNode && b !== fromNode && C.roles.includes(b) && !neighbors.includes(b)) neighbors.push(b);
    else if (b === fromNode && a !== fromNode && C.roles.includes(a) && !neighbors.includes(a)) neighbors.push(a);
  }
  const hasRealWorld = Array.isArray(rt?.state?.anchorIds) && Boolean(rt?.state?.monsters?.[monsterId]);
  const allowed = hasRealWorld
    ? neighbors.filter(n => World.canMonsterStep(rt, monsterId, fromNode, n))
    : neighbors;
  if (!allowed.length) return null;
  return allowed.find(n => n !== avoidNode) || allowed[0];
}

function catalogEntries() {
  return DATA.professions.map(p => ({
    id: p.id,
    sourceId: p.sourceId,
    name: p.name,
    status: p.status,
    effect: p.effect,
    source: `${p.source.file}:${p.tiers[0].sourceLine}`,
    availableTiers: [1, 2, 3],
    tiers: p.tiers.map(t => clone(t)),
    ...(p.ability ? { ability: clone(p.ability) } : {}),
    wave4: true
  }));
}

function ensure(rt) {
  if (!rt?.state) fail('Runtime state required');
  if (!isPlainObject(rt.state[STORE_KEY])) {
    rt.state[STORE_KEY] = createEmptyStore();
    return rt.state[STORE_KEY];
  }
  const s = rt.state[STORE_KEY];
  if (s.version !== 1) s.version = 1;
  for (const mapKey of ['usesByHaunt', 'usesByRound', 'visitedNodes', 'searchedRooms']) {
    if (!isPlainObject(s[mapKey])) s[mapKey] = {};
  }
  for (const listKey of ['doorSeals', 'downImmunities', 'monsterStuns', 'actorIgnores', 'nodeReveals', 'barricadeWards', 'disarmedTraps', 'spawnedItems', 'radioLogs']) {
    if (!Array.isArray(s[listKey])) s[listKey] = [];
  }
  return s;
}

function reset(rt) {
  if (!rt?.state) return null;
  rt.state[STORE_KEY] = createEmptyStore();
  return rt.state[STORE_KEY];
}

function pruneExpired(rt, store, now, suppressConsequences = false) {
  let removed = 0;

  const nextSeals = [];
  for (const seal of store.doorSeals) {
    if (now >= seal.expiresAt) {
      removed++;
      if (!suppressConsequences) {
        emitEvent(rt, 'wave4-door-seal-expired', seal.actorId, {
          doorId: seal.doorId,
          nodeRole: seal.nodeRole,
          lightsRoom: seal.lightsRoom
        });
      }
    } else {
      nextSeals.push(seal);
    }
  }
  store.doorSeals = nextSeals;

  const nextImmunities = store.downImmunities.filter(x => now < x.expiresAt);
  removed += store.downImmunities.length - nextImmunities.length;
  store.downImmunities = nextImmunities;

  const nextIgnores = store.actorIgnores.filter(x => now < x.expiresAt);
  removed += store.actorIgnores.length - nextIgnores.length;
  store.actorIgnores = nextIgnores;

  const nextReveals = store.nodeReveals.filter(x => now < x.expiresAt);
  removed += store.nodeReveals.length - nextReveals.length;
  store.nodeReveals = nextReveals;

  const nextBarricades = store.barricadeWards.filter(x => now < x.expiresAt);
  removed += store.barricadeWards.length - nextBarricades.length;
  store.barricadeWards = nextBarricades;

  const nextStuns = [];
  for (const stun of store.monsterStuns) {
    if (now >= stun.expiresAt) {
      removed++;
      if (!suppressConsequences && stun.displaceNodes > 0) {
        const monster = rt.state.monsters?.[stun.monsterId];
        if (monster) {
          const fromNode = monster.nodeRole;
          const toNode = pickDisplaceNode(rt, stun.monsterId, fromNode, stun.nodeRole);
          if (toNode) {
            monster.previousNode = fromNode;
            monster.nodeRole = toNode;
            emitEvent(rt, 'wave4-judge-stun-displaced', stun.actorId, {
              monsterId: stun.monsterId,
              fromNode,
              toNode
            });
          }
        }
      }
    } else {
      nextStuns.push(stun);
    }
  }
  store.monsterStuns = nextStuns;

  return removed;
}

function tick(rt) {
  const now = requireRuntime(rt);
  const store = rt.state[STORE_KEY];
  if (!store || rt.state.lifecycle !== 'RUNNING') return 0;
  return pruneExpired(rt, store, now, false);
}

function markVisitedNode(rt, actorId, nodeRole) {
  requireRuntime(rt);
  const actor = rt.state.players?.[actorId];
  if (!actor) fail('Unknown participant');
  const role = nodeRole || actor.nodeRole;
  assertRole(role, 'visited nodeRole');
  const store = ensure(rt);
  if (!Array.isArray(store.visitedNodes[actorId])) store.visitedNodes[actorId] = [];
  if (!store.visitedNodes[actorId].includes(role)) {
    store.visitedNodes[actorId].push(role);
    return true;
  }
  return false;
}

function isDoorSealed(rt, nodeRole) {
  const store = rt?.state?.[STORE_KEY];
  if (!store || rt.state.lifecycle !== 'RUNNING') return false;
  const now = rt.now();
  return store.doorSeals.some(s => s.nodeRole === nodeRole && now < s.expiresAt);
}

function isRoomLitByWeld(rt, nodeRole) {
  const store = rt?.state?.[STORE_KEY];
  if (!store || rt.state.lifecycle !== 'RUNNING') return false;
  const now = rt.now();
  return store.doorSeals.some(s => s.nodeRole === nodeRole && s.lightsRoom === true && now < s.expiresAt);
}

function isMonsterStunned(rt, monsterId) {
  const store = rt?.state?.[STORE_KEY];
  if (!store || rt.state.lifecycle !== 'RUNNING') return false;
  const now = rt.now();
  return store.monsterStuns.some(s => s.monsterId === monsterId && now < s.expiresAt);
}

function isActorIgnored(rt, actorId) {
  const store = rt?.state?.[STORE_KEY];
  if (!store || rt.state.lifecycle !== 'RUNNING') return null;
  const now = rt.now();
  return store.actorIgnores.find(x => x.actorId === actorId && now < x.expiresAt) || null;
}

function modifyHoldDurationMs(rt, actorId, baseMs, kind = 'channel') {
  if (!Number.isFinite(baseMs) || baseMs < 0) fail('Hold duration must be a finite non-negative number');
  const now = requireRuntime(rt);
  if (rt.state.lifecycle !== 'RUNNING') return Math.round(baseMs);
  const actor = rt.state.players?.[actorId];
  const spec = getTierSpec(actor);
  if (!spec) return Math.round(baseMs);

  const kindName = typeof kind === 'object' && kind !== null ? (kind.kind || 'channel') : String(kind || 'channel');
  const penaltyFromKind = typeof kind === 'object' && kind !== null && Number.isFinite(kind.houseEventPenaltyMs)
    ? Math.max(0, kind.houseEventPenaltyMs)
    : null;
  const carryingFlag = typeof kind === 'object' && kind !== null && kind.carrying === true;

  let duration = baseMs;
  const store = rt.state[STORE_KEY];

  if (spec.prof.id === 'profession-18') {
    if (spec.effects.ignoresHouseEventChannelPenalty && (kindName === 'house-event' || kindName === 'house-event-channel')) {
      const penaltyMs = penaltyFromKind !== null
        ? penaltyFromKind
        : (Number.isFinite(rt.state.effects?.houseEventChannelPenaltyMs) ? Math.max(0, rt.state.effects.houseEventChannelPenaltyMs) : 0);
      duration = Math.max(0, duration - penaltyMs);
    }
    const visited = store?.visitedNodes?.[actorId];
    if (Array.isArray(visited) && visited.includes(actor.nodeRole)) {
      duration *= spec.effects.visitedRoomChannelDurationMultiplier;
    }
  } else if (spec.prof.id === 'profession-82') {
    if (spec.effects.channelSpeedBonusWhileIgnored && store) {
      const ignore = store.actorIgnores.find(x => x.actorId === actorId && now < x.expiresAt);
      if (ignore) {
        duration *= (1 - spec.effects.channelSpeedBonusWhileIgnored);
      }
    }
  } else if (spec.prof.id === 'profession-12') {
    if (spec.effects.carryChannelPenaltyMultiplier === 1 && (kindName === 'carrying' || kindName === 'carry-channel' || carryingFlag)) {
      duration = duration / 1.5;
    }
  }

  return Math.max(0, Math.round(duration));
}

function mitigateHealthDamage(rt, actorId, amount, context = {}) {
  if (!Number.isFinite(amount) || amount < 0) fail('Health damage must be a finite non-negative number');
  const now = requireRuntime(rt);
  if (rt.state.lifecycle !== 'RUNNING' || amount === 0) {
    return { amount, reduced: amount, mitigated: 0, downPrevented: false, reasons: [] };
  }
  const actor = rt.state.players?.[actorId];
  if (!actor) return { amount, reduced: amount, mitigated: 0, downPrevented: false, reasons: [] };

  let reduced = amount;
  let downPrevented = false;
  const reasons = [];
  const spec = getTierSpec(actor);
  const cause = typeof context === 'string' ? context : context?.cause;
  const isTrapOrCurseGrab = cause === 'trap' || cause === 'curse-grab' || context?.isTrap === true || context?.isCurseGrab === true;

  if (spec?.prof.id === 'profession-58' && isTrapOrCurseGrab && reduced > 0) {
    const cut = spec.effects.trapDamageReduction || 0;
    if (cut > 0) {
      reduced = Math.max(0, reduced - cut);
      reasons.push('lab-tech-protocol');
    }
  }

  const store = rt.state[STORE_KEY];
  if (store && reduced > 0 && actor.health > 0) {
    const immunity = store.downImmunities.find(x => x.targetId === actorId && now < x.expiresAt);
    if (immunity && actor.health - reduced <= 0) {
      reduced = Math.max(0, actor.health - 1);
      downPrevented = true;
      reasons.push('pilot-revive-down-immunity');
      emitEvent(rt, 'wave4-pilot-down-prevented', actorId, {
        grantedBy: immunity.actorId,
        originalDamage: amount,
        reducedDamage: reduced
      });
    }
  }

  return {
    amount: reduced,
    reduced,
    mitigated: amount - reduced,
    downPrevented,
    reasons
  };
}

function mitigateSanityDamage(rt, actorId, amount, context = {}) {
  if (!Number.isFinite(amount) || amount < 0) fail('Sanity damage must be a finite non-negative number');
  const now = requireRuntime(rt);
  if (rt.state.lifecycle !== 'RUNNING') {
    return { amount, reduced: amount, mitigated: 0, sanityRestored: 0, revealedNode: null, reasons: [] };
  }
  const actor = rt.state.players?.[actorId];
  const spec = getTierSpec(actor);
  if (!spec) {
    return { amount, reduced: amount, mitigated: 0, sanityRestored: 0, revealedNode: null, reasons: [] };
  }

  let reduced = amount;
  let sanityRestored = 0;
  let revealedNode = null;
  const reasons = [];
  const cause = typeof context === 'string' ? context : context?.cause;
  const isTrapOrCurseGrab = cause === 'trap' || cause === 'curse-grab' || context?.isTrap === true || context?.isCurseGrab === true;
  const isWhisper = cause === 'whisper' || context?.isWhisper === true;
  const isTaunt = cause === 'taunt' || context?.isTaunt === true;

  if (spec.prof.id === 'profession-58' && isTrapOrCurseGrab && reduced > 0) {
    const cut = spec.effects.trapDamageReduction || 0;
    if (cut > 0) {
      reduced = Math.max(0, reduced - cut);
      reasons.push('lab-tech-protocol');
    }
  }

  if (spec.prof.id === 'profession-77' && (isWhisper || isTaunt)) {
    if (spec.effects.whisperTauntSanityDamage === 0) {
      reduced = 0;
      reasons.push('podcaster-immune');
    } else if (spec.effects.whisperTauntSanityReduction && reduced > 0) {
      reduced = Math.max(0, reduced - spec.effects.whisperTauntSanityReduction);
      reasons.push('podcaster-reduction');
    }

    if (isWhisper && context?.whisperEnded === true && spec.effects.whisperEndSanity) {
      const before = actor.sanity;
      actor.sanity = Math.min(100, actor.sanity + spec.effects.whisperEndSanity);
      sanityRestored = actor.sanity - before;
      reasons.push('podcaster-whisper-end');
      emitEvent(rt, 'wave4-podcaster-whisper-end', actorId, { sanityRestored });
    }

    if (isWhisper && spec.effects.whisperRevealNodeSeconds) {
      const monsterId = context?.monsterId || Object.keys(rt.state.monsters || {})[0];
      const monster = monsterId ? rt.state.monsters?.[monsterId] : null;
      if (monster && C.roles.includes(monster.nodeRole)) {
        const store = ensure(rt);
        const reveal = {
          viewerId: actorId,
          monsterId: monster.id || monsterId,
          nodeRole: monster.nodeRole,
          expiresAt: now + spec.effects.whisperRevealNodeSeconds * 1000,
          source: 'profession-77'
        };
        store.nodeReveals.push(reveal);
        revealedNode = { ...reveal };
        reasons.push('podcaster-node-reveal');
        emitEvent(rt, 'wave4-podcaster-node-reveal', actorId, {
          monsterId: reveal.monsterId,
          nodeRole: reveal.nodeRole,
          expiresAt: reveal.expiresAt
        });
      }
    }
  }

  return {
    amount: reduced,
    reduced,
    mitigated: amount - reduced,
    sanityRestored,
    revealedNode,
    reasons
  };
}

function onItemDiscovered(rt, actorId, itemId) {
  requireRuntime(rt);
  if (rt.state.lifecycle !== 'RUNNING') {
    return { coinsAwarded: 0, nodeRole: null, firstSearchInRoom: false };
  }
  const actor = rt.state.players?.[actorId];
  if (!actor || !actor.connected || actor.health <= 0) {
    return { coinsAwarded: 0, nodeRole: null, firstSearchInRoom: false };
  }
  const item = itemId ? rt.state.items?.[itemId] : null;
  const nodeRole = (item && C.roles.includes(item.nodeRole)) ? item.nodeRole : actor.nodeRole;
  const spec = getTierSpec(actor);
  if (!spec) return { coinsAwarded: 0, nodeRole, firstSearchInRoom: false };

  if (spec.prof.id === 'profession-18') {
    return { coinsAwarded: 0, nodeRole, firstSearchInRoom: false };
  }

  if (spec.prof.id === 'profession-98') {
    assertRole(nodeRole, 'searched room');
    const store = ensure(rt);
    if (!Array.isArray(store.searchedRooms[actorId])) store.searchedRooms[actorId] = [];
    if (store.searchedRooms[actorId].includes(nodeRole)) {
      return { coinsAwarded: 0, nodeRole, firstSearchInRoom: false };
    }
    store.searchedRooms[actorId].push(nodeRole);
    const coins = spec.effects.coinsPerRoomSearched || 0;
    actor.coins = (actor.coins || 0) + coins;
    emitEvent(rt, 'wave4-unemployed-search-coins', actorId, { itemId: itemId || null, nodeRole, coins });
    return { coinsAwarded: coins, nodeRole, firstSearchInRoom: true };
  }

  return { coinsAwarded: 0, nodeRole, firstSearchInRoom: false };
}

function modifyWardDurationMs(rt, actorId, baseMs, kind = 'barricade') {
  if (!Number.isFinite(baseMs) || baseMs < 0) fail('Ward duration must be a finite non-negative number');
  requireRuntime(rt);
  if (rt.state.lifecycle !== 'RUNNING') return Math.round(baseMs);
  const actor = rt.state.players?.[actorId];
  const spec = getTierSpec(actor);
  if (!spec) return Math.round(baseMs);

  if (spec.prof.id === 'profession-93' && ['barricade', 'ward', 'door-ward'].includes(kind)) {
    return Math.round(baseMs + (spec.effects.barricadeExtraSeconds || 0) * 1000);
  }
  return Math.round(baseMs);
}

function modifyHealAmount(rt, actorId, baseAmount, context = {}) {
  if (!Number.isFinite(baseAmount) || baseAmount < 0) fail('Heal amount must be a finite non-negative number');
  requireRuntime(rt);
  if (rt.state.lifecycle !== 'RUNNING') {
    return { health: baseAmount, sanity: 0, healthBonus: 0, sanityBonus: 0, downImmunityMs: 0 };
  }
  const actor = rt.state.players?.[actorId];
  const spec = getTierSpec(actor);
  if (!spec) {
    return { health: baseAmount, sanity: 0, healthBonus: 0, sanityBonus: 0, downImmunityMs: 0 };
  }

  const kind = context?.kind || 'revive';
  if (kind !== 'revive' && kind !== 'heal') {
    return { health: baseAmount, sanity: 0, healthBonus: 0, sanityBonus: 0, downImmunityMs: 0 };
  }

  if (spec.prof.id === 'profession-42') {
    const healthBonus = spec.effects.reviveHealthBonus || 0;
    const downImmunityMs = (spec.effects.reviveDownImmunitySeconds || 0) * 1000;
    return {
      health: baseAmount + healthBonus,
      sanity: 0,
      healthBonus,
      sanityBonus: 0,
      downImmunityMs
    };
  }

  if (spec.prof.id === 'profession-12') {
    const sanityBonus = spec.effects.reviveSanity || 0;
    return {
      health: baseAmount,
      sanity: sanityBonus,
      healthBonus: 0,
      sanityBonus,
      downImmunityMs: 0
    };
  }

  return { health: baseAmount, sanity: 0, healthBonus: 0, sanityBonus: 0, downImmunityMs: 0 };
}

function onBarricadeBroken(rt, wardId, monsterId) {
  const now = requireRuntime(rt);
  if (rt.state.lifecycle !== 'RUNNING') return { retaliationDamage: 0, triggered: false };
  const store = rt.state[STORE_KEY];
  if (!store) return { retaliationDamage: 0, triggered: false };
  const idx = store.barricadeWards.findIndex(w => w.wardId === wardId && now < w.expiresAt);
  if (idx < 0) return { retaliationDamage: 0, triggered: false };
  const ward = store.barricadeWards[idx];
  let retaliationDamage = 0;
  let triggered = false;
  if (ward.retaliationDamage > 0 && !ward.retaliationUsed) {
    retaliationDamage = ward.retaliationDamage;
    ward.retaliationUsed = true;
    triggered = true;
    const monster = rt.state.monsters?.[monsterId];
    if (monster && Number.isFinite(monster.health)) {
      monster.health = Math.max(0, monster.health - retaliationDamage);
    }
    emitEvent(rt, 'wave4-barricade-retaliation', ward.actorId, {
      wardId,
      monsterId: monsterId || null,
      damage: retaliationDamage
    });
  }
  store.barricadeWards.splice(idx, 1);
  return { retaliationDamage, triggered, actorId: ward.actorId };
}

function activateAbility(rt, actorId, opts = {}) {
  const now = requireRuntime(rt);
  if (rt.state.lifecycle !== 'RUNNING') fail('Scenario is not running');
  if (opts !== undefined && !isPlainObject(opts)) fail('Ability options must be a plain object');
  const actor = rt.state.players?.[actorId];
  if (!actor || !actor.connected) fail('Connected participant required');
  if (actor.health <= 0) fail('Downed participants cannot act');
  const spec = getTierSpec(actor);
  if (!spec) fail('Participant does not hold a Wave 4C profession');

  const hadStore = Object.hasOwn(rt.state, STORE_KEY);
  const oldStore = hadStore ? clone(rt.state[STORE_KEY]) : undefined;
  const oldPlayers = clone(rt.state.players);
  const oldMonsters = rt.state.monsters !== undefined ? clone(rt.state.monsters) : undefined;
  const oldItems = rt.state.items !== undefined ? clone(rt.state.items) : undefined;
  const oldEffects = rt.state.effects !== undefined ? clone(rt.state.effects) : undefined;
  const oldEvents = Array.isArray(rt.state.events) ? rt.state.events.slice() : null;

  try {
    const store = ensure(rt);
    const roundKey = resolveRoundKey(rt);
    const id = spec.prof.id;
    const tier = spec.tier;
    const e = spec.effects;
    let result;

    const consumeHauntUse = (actionKey, maxUses) => {
      const k = `${actorId}:${actionKey}`;
      const used = store.usesByHaunt[k] || 0;
      if (used >= maxUses) fail('Profession ability uses exhausted for this haunt');
      store.usesByHaunt[k] = used + 1;
      return store.usesByHaunt[k];
    };

    const consumeRoundUse = (actionKey, maxUses) => {
      const k = `${roundKey}:${actorId}:${actionKey}`;
      const used = store.usesByRound[k] || 0;
      if (used >= maxUses) fail('Profession ability uses exhausted for this round');
      store.usesByRound[k] = used + 1;
      return store.usesByRound[k];
    };

    if (id === 'profession-12') {
      if (opts.action === 'revive') {
        const target = rt.state.players?.[opts.targetId];
        if (!target || target.id === actorId || !target.connected || target.health > 0) {
          fail('Target must be a different connected downed teammate');
        }
        if (target.nodeRole !== actor.nodeRole) fail('Target must be at your node to revive');
        const heal = modifyHealAmount(rt, actorId, e.reviveHealth, { kind: 'revive' });
        target.health = Math.min(100, heal.health);
        target.sanity = Math.min(100, target.sanity + heal.sanity);
        emitEvent(rt, 'wave4-foster-revive', actorId, {
          targetId: target.id,
          health: target.health,
          sanityBonus: heal.sanity
        });
        result = { action: 'revive', targetId: target.id, health: target.health, sanityBonus: heal.sanity };
      } else {
        if (tier < 3) fail('Remote stand-up requires Tier 3');
        const target = rt.state.players?.[opts.targetId];
        if (!target || target.id === actorId || !target.connected || target.health > 0) {
          fail('Target must be a different connected downed teammate');
        }
        const inRange = opts.distanceMeters !== undefined
          ? (Number.isFinite(opts.distanceMeters) && opts.distanceMeters >= 0 && opts.distanceMeters <= e.targetRangeMeters)
          : (target.nodeRole === actor.nodeRole || isAdjacent(rt, actor.nodeRole, target.nodeRole));
        if (!inRange) fail('Downed teammate is out of 10m range');
        const uses = consumeHauntUse('remoteStandUp', e.abilityUses);
        target.health = e.standUpHealth;
        emitEvent(rt, 'wave4-foster-stand-up', actorId, {
          targetId: target.id,
          health: target.health,
          uses
        });
        result = { action: 'remoteStandUp', targetId: target.id, health: target.health, uses };
      }
    } else if (id === 'profession-35') {
      const doorId = opts.doorId;
      assertId(doorId, 'doorId');
      const nodeRole = opts.nodeRole || actor.nodeRole;
      assertRole(nodeRole, 'door nodeRole');
      if (nodeRole !== actor.nodeRole) fail('Must stand at the door node to weld it shut');
      if (store.doorSeals.some(s => (s.doorId === doorId || s.nodeRole === nodeRole) && now < s.expiresAt)) {
        fail('Door is already sealed');
      }
      const uses = consumeHauntUse('sealDoor', e.abilityUses);
      const durationMs = e.sealSeconds * 1000;
      const seal = {
        actorId,
        doorId,
        nodeRole,
        expiresAt: now + durationMs,
        lightsRoom: e.sealLightsRoom === true,
        tier
      };
      store.doorSeals.push(seal);
      emitEvent(rt, 'wave4-welder-door-sealed', actorId, {
        doorId,
        nodeRole,
        expiresAt: seal.expiresAt,
        lightsRoom: seal.lightsRoom,
        uses
      });
      result = { action: 'sealDoor', ...seal, durationMs, uses };
    } else if (id === 'profession-40') {
      if (typeof opts.message !== 'string' || opts.message.trim().length < 1 || opts.message.length > 200) {
        fail('Radio call requires a non-empty message');
      }
      const uses = consumeRoundUse('silentRadio', e.abilityUses);
      const listeners = Object.values(rt.state.players).filter(p => p.id !== actorId && p.connected && p.health > 0);
      let sanityGranted = 0;
      if (e.listenerSanity) {
        sanityGranted = e.listenerSanity;
        for (const p of listeners) {
          p.sanity = Math.min(100, p.sanity + sanityGranted);
        }
      }
      if (store.radioLogs.length >= MAX_RADIO_LOGS) store.radioLogs.shift();
      store.radioLogs.push({
        actorId,
        roundKey,
        at: now,
        recipientsCount: listeners.length,
        sanityGranted
      });
      emitEvent(rt, 'wave4-truck-driver-radio', actorId, {
        roundKey,
        noisePing: false,
        recipients: listeners.map(p => p.id),
        sanityGranted,
        uses
      });
      result = {
        action: 'silentRadio',
        noisePing: false,
        recipients: listeners.map(p => p.id),
        sanityGranted,
        uses
      };
    } else if (id === 'profession-42') {
      const target = rt.state.players?.[opts.targetId];
      if (!target || target.id === actorId || !target.connected || target.health > 0) {
        fail('Target must be a different connected downed teammate');
      }
      if (target.nodeRole !== actor.nodeRole) fail('Target must be at your node to revive');
      const heal = modifyHealAmount(rt, actorId, 50, { kind: 'revive' });
      target.health = Math.min(100, heal.health);
      let downImmunityUntil = null;
      if (heal.downImmunityMs > 0) {
        downImmunityUntil = now + heal.downImmunityMs;
        store.downImmunities.push({
          actorId,
          targetId: target.id,
          expiresAt: downImmunityUntil,
          tier
        });
      }
      emitEvent(rt, 'wave4-pilot-revive', actorId, {
        targetId: target.id,
        health: target.health,
        downImmunityUntil
      });
      result = {
        action: 'calmRevive',
        targetId: target.id,
        health: target.health,
        downImmunityUntil
      };
    } else if (id === 'profession-51') {
      const uses = consumeRoundUse('breatherCounsel', 1);
      const roomPlayers = Object.values(rt.state.players).filter(
        p => p.connected && p.health > 0 && p.nodeRole === actor.nodeRole
      );
      let calmedPlayerId = null;
      if (e.calmPanickedPlayers && e.calmPanickedSetSanity) {
        const panicked = (opts.panickedTargetId
          ? roomPlayers.find(p => p.id === opts.panickedTargetId && (p.sanity === 0 || p.effects?.panicked === true))
          : roomPlayers.find(p => p.sanity === 0 || p.effects?.panicked === true)) || null;
        if (panicked) {
          panicked.sanity = Math.max(panicked.sanity, e.calmPanickedSetSanity);
          if (panicked.effects?.panicked) delete panicked.effects.panicked;
          calmedPlayerId = panicked.id;
        }
      }
      const healedIds = [];
      for (const p of roomPlayers) {
        if (p.id === calmedPlayerId) continue;
        p.sanity = Math.min(100, p.sanity + e.breatherRoomSanity);
        healedIds.push(p.id);
      }
      emitEvent(rt, 'wave4-therapist-breather', actorId, {
        roundKey,
        nodeRole: actor.nodeRole,
        sanityDelta: e.breatherRoomSanity,
        healedIds,
        calmedPlayerId,
        uses
      });
      result = {
        action: 'breatherCounsel',
        nodeRole: actor.nodeRole,
        sanityDelta: e.breatherRoomSanity,
        healedIds,
        calmedPlayerId,
        uses
      };
    } else if (id === 'profession-58') {
      if (tier < 3) fail('Trap disarm requires Tier 3');
      const trapId = opts.trapId;
      assertId(trapId, 'trapId');
      const requiredMs = e.trapDisarmHoldSeconds * 1000;
      if (!Number.isFinite(opts.heldMs) || opts.heldMs < requiredMs) {
        fail(`Trap disarm requires holding for ${e.trapDisarmHoldSeconds}s`);
      }
      if (store.disarmedTraps.some(t => t.trapId === trapId)) fail('Trap is already disarmed');
      const uses = consumeHauntUse('disarmTrap', e.trapDisarmsPerHaunt);
      const record = { actorId, trapId, nodeRole: actor.nodeRole, disarmedAt: now };
      store.disarmedTraps.push(record);
      emitEvent(rt, 'wave4-labtech-trap-disarmed', actorId, { ...record, uses });
      result = { action: 'disarmTrap', ...record, uses };
    } else if (id === 'profession-60') {
      const monsterId = opts.monsterId;
      assertId(monsterId, 'monsterId');
      const monster = rt.state.monsters?.[monsterId];
      if (!monster) fail('Unknown monster');
      if (monster.nodeRole !== actor.nodeRole) fail('Monster must be in your room for gavel stun');
      const requiredMs = e.gavelHoldSeconds * 1000;
      if (opts.heldMs !== undefined && (!Number.isFinite(opts.heldMs) || opts.heldMs < requiredMs)) {
        fail(`Gavel stun requires holding for ${e.gavelHoldSeconds}s`);
      }
      const uses = consumeHauntUse('gavelStun', e.gavelStunsPerHaunt);
      const stun = {
        actorId,
        monsterId,
        nodeRole: actor.nodeRole,
        expiresAt: now + e.gavelStunSeconds * 1000,
        displaceNodes: e.stunEndDisplaceNodes || 0,
        tier
      };
      store.monsterStuns.push(stun);
      monster.targetId = null;
      emitEvent(rt, 'wave4-judge-gavel-stun', actorId, { ...stun, uses });
      result = { action: 'gavelStun', ...stun, uses };
    } else if (id === 'profession-82') {
      const uses = consumeHauntUse('methodActing', e.usesPerHaunt);
      const ignore = {
        actorId,
        expiresAt: now + e.ignoreSeconds * 1000,
        uninterruptible: e.channelUninterruptibleWhileIgnored === true,
        holdMultiplier: e.channelSpeedBonusWhileIgnored ? Number((1 - e.channelSpeedBonusWhileIgnored).toFixed(4)) : 1,
        tier
      };
      store.actorIgnores.push(ignore);
      let redirectedToNode = null;
      let redirectedMonsterId = null;
      const monsters = Object.values(rt.state.monsters || {});
      for (const m of monsters) {
        if (m.targetId === actorId) m.targetId = null;
      }
      if (e.redirectMonsterToOtherPlayerNode) {
        const targetMonster = (opts.monsterId && rt.state.monsters?.[opts.monsterId])
          || monsters.find(m => m.nodeRole === actor.nodeRole)
          || monsters[0];
        const otherPlayers = Object.values(rt.state.players).filter(
          p => p.id !== actorId && p.connected && p.health > 0
        );
        const redirectTarget = (opts.redirectPlayerId
          ? otherPlayers.find(p => p.id === opts.redirectPlayerId)
          : (otherPlayers.find(p => p.nodeRole !== actor.nodeRole) || otherPlayers[0])) || null;
        if (targetMonster && redirectTarget) {
          targetMonster.nextNode = redirectTarget.nodeRole;
          redirectedToNode = redirectTarget.nodeRole;
          redirectedMonsterId = targetMonster.id;
        }
      }
      emitEvent(rt, 'wave4-actor-method-acting', actorId, {
        ...ignore,
        redirectedMonsterId,
        redirectedToNode,
        uses
      });
      result = {
        action: 'methodActing',
        ...ignore,
        redirectedMonsterId,
        redirectedToNode,
        uses
      };
    } else if (id === 'profession-93') {
      const wardId = opts.wardId;
      assertId(wardId, 'wardId');
      const baseDurationMs = opts.baseDurationMs !== undefined ? opts.baseDurationMs : 20000;
      if (!Number.isFinite(baseDurationMs) || baseDurationMs <= 0) {
        fail('Barricade baseDurationMs must be a positive number');
      }
      if (store.barricadeWards.some(w => w.wardId === wardId && now < w.expiresAt)) {
        fail('Barricade ward is already active');
      }
      const durationMs = modifyWardDurationMs(rt, actorId, baseDurationMs, 'barricade');
      const ward = {
        actorId,
        wardId,
        nodeRole: actor.nodeRole,
        expiresAt: now + durationMs,
        retaliationDamage: e.firstBreakerDamage || 0,
        retaliationUsed: false,
        tier
      };
      store.barricadeWards.push(ward);
      emitEvent(rt, 'wave4-soldier-barricade', actorId, { ...ward, durationMs });
      result = { action: 'holdBarricade', ...ward, durationMs };
    } else if (id === 'profession-98') {
      if (tier < 3) fail('Extra item spawn requires Tier 3');
      const uses = consumeHauntUse('scavengeExtraItem', e.extraItemSpawnsPerHaunt);
      const itemId = opts.itemId !== undefined ? opts.itemId : `wave4-scavenge-${actorId}-${uses}`;
      assertId(itemId, 'itemId');
      if (store.spawnedItems.some(x => x.itemId === itemId)) fail('Spawned item ID already exists');
      const spawned = { actorId, itemId, nodeRole: actor.nodeRole, spawnedAt: now };
      store.spawnedItems.push(spawned);
      emitEvent(rt, 'wave4-unemployed-extra-item', actorId, { ...spawned, uses });
      result = { action: 'scavengeExtraItem', ...spawned, uses };
    } else {
      fail('This profession has no active ability');
    }

    if (typeof opts.onCommitted === 'function') opts.onCommitted(result);
    return result;
  } catch (err) {
    if (hadStore) rt.state[STORE_KEY] = oldStore;
    else delete rt.state[STORE_KEY];
    rt.state.players = oldPlayers;
    if (oldMonsters !== undefined) rt.state.monsters = oldMonsters;
    if (oldItems !== undefined) rt.state.items = oldItems;
    if (oldEffects !== undefined) rt.state.effects = oldEffects;
    if (oldEvents && Array.isArray(rt.state.events)) {
      rt.state.events.splice(0, rt.state.events.length, ...oldEvents);
    }
    throw err;
  }
}

function validateState(data) {
  assertSafeTree(data);
  assertExactKeys(data, STORE_KEYS, 'professionWave4 store');
  if (data.version !== 1) fail('Unsupported professionWave4 store version');

  for (const mapKey of ['usesByHaunt', 'usesByRound']) {
    const map = data[mapKey];
    if (!isPlainObject(map)) fail(`Invalid ${mapKey}`);
    const entries = Object.entries(map);
    if (entries.length > MAX_RADIO_LOGS) fail(`${mapKey} exceeds entry limit`);
    for (const [k, v] of entries) {
      assertId(k, `${mapKey} key`, 160);
      assertSafeInt(v, 0, MAX_USE_COUNT, `${mapKey}[${k}]`);
    }
  }

  for (const mapKey of ['visitedNodes', 'searchedRooms']) {
    const map = data[mapKey];
    if (!isPlainObject(map)) fail(`Invalid ${mapKey}`);
    const entries = Object.entries(map);
    if (entries.length > 32) fail(`${mapKey} exceeds participant limit`);
    for (const [actorId, list] of entries) {
      assertId(actorId, `${mapKey} actorId`, 40);
      if (!Array.isArray(list) || list.length > C.roles.length) fail(`Invalid ${mapKey}[${actorId}]`);
      const seen = new Set();
      for (const role of list) {
        assertRole(role, `${mapKey}[${actorId}] role`);
        if (seen.has(role)) fail(`Duplicate role in ${mapKey}[${actorId}]`);
        seen.add(role);
      }
    }
  }

  const checkArray = (arr, label, maxLen, itemFn) => {
    if (!Array.isArray(arr) || arr.length > maxLen) fail(`Invalid ${label} list`);
    for (const entry of arr) itemFn(entry);
  };

  checkArray(data.doorSeals, 'doorSeals', MAX_ARRAY_LEN, x => {
    assertExactKeys(x, ['actorId', 'doorId', 'nodeRole', 'expiresAt', 'lightsRoom', 'tier'], 'doorSeal');
    assertId(x.actorId, 'doorSeal.actorId', 40);
    assertId(x.doorId, 'doorSeal.doorId');
    assertRole(x.nodeRole, 'doorSeal.nodeRole');
    assertSafeInt(x.expiresAt, 0, Number.MAX_SAFE_INTEGER, 'doorSeal.expiresAt');
    if (typeof x.lightsRoom !== 'boolean') fail('Invalid doorSeal.lightsRoom');
    assertTier(x.tier, 'doorSeal.tier');
  });

  checkArray(data.downImmunities, 'downImmunities', MAX_ARRAY_LEN, x => {
    assertExactKeys(x, ['actorId', 'targetId', 'expiresAt', 'tier'], 'downImmunity');
    assertId(x.actorId, 'downImmunity.actorId', 40);
    assertId(x.targetId, 'downImmunity.targetId', 40);
    assertSafeInt(x.expiresAt, 0, Number.MAX_SAFE_INTEGER, 'downImmunity.expiresAt');
    if (x.tier !== 3) fail('Invalid downImmunity.tier: must be 3');
  });

  checkArray(data.monsterStuns, 'monsterStuns', MAX_ARRAY_LEN, x => {
    assertExactKeys(x, ['actorId', 'monsterId', 'nodeRole', 'expiresAt', 'displaceNodes', 'tier'], 'monsterStun');
    assertId(x.actorId, 'monsterStun.actorId', 40);
    assertId(x.monsterId, 'monsterStun.monsterId');
    assertRole(x.nodeRole, 'monsterStun.nodeRole');
    assertSafeInt(x.expiresAt, 0, Number.MAX_SAFE_INTEGER, 'monsterStun.expiresAt');
    assertSafeInt(x.displaceNodes, 0, 1, 'monsterStun.displaceNodes');
    assertTier(x.tier, 'monsterStun.tier');
  });

  checkArray(data.actorIgnores, 'actorIgnores', MAX_ARRAY_LEN, x => {
    assertExactKeys(x, ['actorId', 'expiresAt', 'uninterruptible', 'holdMultiplier', 'tier'], 'actorIgnore');
    assertId(x.actorId, 'actorIgnore.actorId', 40);
    assertSafeInt(x.expiresAt, 0, Number.MAX_SAFE_INTEGER, 'actorIgnore.expiresAt');
    if (typeof x.uninterruptible !== 'boolean') fail('Invalid actorIgnore.uninterruptible');
    if (typeof x.holdMultiplier !== 'number' || !Number.isFinite(x.holdMultiplier) || x.holdMultiplier < 0.5 || x.holdMultiplier > 1) {
      fail('Invalid actorIgnore.holdMultiplier');
    }
    assertTier(x.tier, 'actorIgnore.tier');
  });

  checkArray(data.nodeReveals, 'nodeReveals', MAX_ARRAY_LEN, x => {
    assertExactKeys(x, ['viewerId', 'monsterId', 'nodeRole', 'expiresAt', 'source'], 'nodeReveal');
    assertId(x.viewerId, 'nodeReveal.viewerId', 40);
    assertId(x.monsterId, 'nodeReveal.monsterId');
    assertRole(x.nodeRole, 'nodeReveal.nodeRole');
    assertSafeInt(x.expiresAt, 0, Number.MAX_SAFE_INTEGER, 'nodeReveal.expiresAt');
    assertId(x.source, 'nodeReveal.source', 40);
  });

  checkArray(data.barricadeWards, 'barricadeWards', MAX_ARRAY_LEN, x => {
    assertExactKeys(x, ['actorId', 'wardId', 'nodeRole', 'expiresAt', 'retaliationDamage', 'retaliationUsed', 'tier'], 'barricadeWard');
    assertId(x.actorId, 'barricadeWard.actorId', 40);
    assertId(x.wardId, 'barricadeWard.wardId');
    assertRole(x.nodeRole, 'barricadeWard.nodeRole');
    assertSafeInt(x.expiresAt, 0, Number.MAX_SAFE_INTEGER, 'barricadeWard.expiresAt');
    assertSafeInt(x.retaliationDamage, 0, 100, 'barricadeWard.retaliationDamage');
    if (typeof x.retaliationUsed !== 'boolean') fail('Invalid barricadeWard.retaliationUsed');
    assertTier(x.tier, 'barricadeWard.tier');
  });

  checkArray(data.disarmedTraps, 'disarmedTraps', MAX_ARRAY_LEN, x => {
    assertExactKeys(x, ['actorId', 'trapId', 'nodeRole', 'disarmedAt'], 'disarmedTrap');
    assertId(x.actorId, 'disarmedTrap.actorId', 40);
    assertId(x.trapId, 'disarmedTrap.trapId');
    assertRole(x.nodeRole, 'disarmedTrap.nodeRole');
    assertSafeInt(x.disarmedAt, 0, Number.MAX_SAFE_INTEGER, 'disarmedTrap.disarmedAt');
  });

  checkArray(data.spawnedItems, 'spawnedItems', MAX_ARRAY_LEN, x => {
    assertExactKeys(x, ['actorId', 'itemId', 'nodeRole', 'spawnedAt'], 'spawnedItem');
    assertId(x.actorId, 'spawnedItem.actorId', 40);
    assertId(x.itemId, 'spawnedItem.itemId');
    assertRole(x.nodeRole, 'spawnedItem.nodeRole');
    assertSafeInt(x.spawnedAt, 0, Number.MAX_SAFE_INTEGER, 'spawnedItem.spawnedAt');
  });

  checkArray(data.radioLogs, 'radioLogs', MAX_RADIO_LOGS, x => {
    assertExactKeys(x, ['actorId', 'roundKey', 'at', 'recipientsCount', 'sanityGranted'], 'radioLog');
    assertId(x.actorId, 'radioLog.actorId', 40);
    assertId(x.roundKey, 'radioLog.roundKey', 120);
    assertSafeInt(x.at, 0, Number.MAX_SAFE_INTEGER, 'radioLog.at');
    assertSafeInt(x.recipientsCount, 0, 8, 'radioLog.recipientsCount');
    assertSafeInt(x.sanityGranted, 0, 100, 'radioLog.sanityGranted');
  });

  return true;
}

function pack(rt) {
  requireRuntime(rt);
  const raw = Object.hasOwn(rt.state, STORE_KEY) ? rt.state[STORE_KEY] : createEmptyStore();
  validateState(raw);
  return clone(raw);
}

function unpack(rt, data, opts = {}) {
  const now = requireRuntime(rt);
  if (opts !== undefined && !isPlainObject(opts)) fail('Unpack options must be a plain object');
  validateState(data);
  const restored = clone(data);
  rt.state[STORE_KEY] = restored;
  const suppressConsequences = opts.suppressConsequences === true;
  if (suppressConsequences) {
    pruneExpired(rt, restored, now, true);
  } else {
    emitEvent(rt, 'wave4-state-unpacked', null, { version: restored.version });
    if (rt.state.lifecycle === 'RUNNING') {
      pruneExpired(rt, restored, now, false);
    }
  }
  return rt.state[STORE_KEY];
}

function isChannelUninterruptible(rt, actorId) {
  const store = rt?.state?.[STORE_KEY];
  if (!store || rt.state.lifecycle !== 'RUNNING') return false;
  const now = rt.now();
  return store.actorIgnores.some(x => x.actorId === actorId && x.uninterruptible === true && now < x.expiresAt);
}

function isBarricadeBlocking(rt, nodeRole) {
  const store = rt?.state?.[STORE_KEY];
  if (!store || rt.state.lifecycle !== 'RUNNING') return false;
  const now = rt.now();
  return store.barricadeWards.some(w => w.nodeRole === nodeRole && now < w.expiresAt);
}

function consumeBarricadeOnStep(rt, nodeRole, monsterId) {
  const store = rt?.state?.[STORE_KEY];
  if (!store || rt.state.lifecycle !== 'RUNNING') return null;
  const now = rt.now();
  const ward = store.barricadeWards.find(w => w.nodeRole === nodeRole && now < w.expiresAt);
  if (!ward) return null;
  return onBarricadeBroken(rt, ward.wardId, monsterId);
}

function abilitySpec(player) {
  const spec = getTierSpec(player);
  if (!spec) return null;
  const { prof, tier, effects: e } = spec;
  const base = prof.ability;
  if (!base) return null;
  if (typeof base.minTier === 'number' && tier < base.minTier) return null;
  const targetsByProf = {
    'profession-12': ['teammate'],
    'profession-35': ['anchor:self'],
    'profession-40': ['room'],
    'profession-42': ['teammate'],
    'profession-51': ['room'],
    'profession-58': ['self'],
    'profession-60': ['monster'],
    'profession-82': ['self'],
    'profession-93': ['anchor:self'],
    'profession-98': ['self']
  };
  const uses = e.abilityUses ?? e.gavelStunsPerHaunt ?? e.trapDisarmsPerHaunt ?? e.usesPerHaunt ?? e.extraItemSpawnsPerHaunt ?? 1;
  return {
    id: base.id || base.action,
    action: base.action || base.id,
    targets: targetsByProf[prof.id] || ['self'],
    uses,
    cadence: base.cadence || 'haunt',
    repeatable: base.cadence === 'repeatable',
    effect: prof.tiers[tier - 1]?.sourceText || prof.effect
  };
}

function abilityFromCommand(rt, actorId, target, onCommitted) {
  const actor = rt?.state?.players?.[actorId];
  const spec = getTierSpec(actor);
  if (!spec) fail('Participant does not hold a Wave 4C profession');
  const id = spec.prof.id;
  const tier = spec.tier;
  const e = spec.effects;
  const opts = { onCommitted };
  if (id === 'profession-12') {
    if (typeof target !== 'string' || !target.startsWith('player:')) fail('Foster Parent ability requires player:<id>');
    opts.targetId = target.slice(7);
    const targetPlayer = rt.state.players?.[opts.targetId];
    opts.action = (targetPlayer && targetPlayer.nodeRole === actor.nodeRole) ? 'revive' : 'remoteStandUp';
  } else if (id === 'profession-35') {
    const nodeRole = typeof target === 'string' && target.startsWith('door:')
      ? target.slice(5)
      : (typeof target === 'string' && target.startsWith('anchor:') ? target.slice(7) : actor.nodeRole);
    opts.doorId = `door-${nodeRole}`;
    opts.nodeRole = nodeRole;
  } else if (id === 'profession-40') {
    opts.message = typeof target === 'string' && target.startsWith('radio:') ? target.slice(6) : 'Quiet radio check-in';
  } else if (id === 'profession-42') {
    if (typeof target !== 'string' || !target.startsWith('player:')) fail('Pilot revive requires player:<id>');
    opts.targetId = target.slice(7);
  } else if (id === 'profession-51') {
    if (typeof target === 'string' && target.startsWith('player:')) opts.panickedTargetId = target.slice(7);
  } else if (id === 'profession-58') {
    if (typeof target === 'string' && target.startsWith('trap:')) {
      const parts = target.split(':');
      opts.trapId = parts[1] || `trap-${actor.nodeRole}`;
      opts.heldMs = parts[2] ? Number(parts[2]) : (e.trapDisarmHoldSeconds || 10) * 1000;
    } else {
      opts.trapId = `trap-${actor.nodeRole}`;
      opts.heldMs = (e.trapDisarmHoldSeconds || 10) * 1000;
    }
  } else if (id === 'profession-60') {
    if (typeof target !== 'string' || !target.startsWith('monster:')) fail('Judge gavel stun requires monster:<id>');
    opts.monsterId = target.slice(8);
  } else if (id === 'profession-82') {
    if (typeof target === 'string' && target.startsWith('player:')) opts.redirectPlayerId = target.slice(7);
    if (typeof target === 'string' && target.startsWith('monster:')) opts.monsterId = target.slice(8);
  } else if (id === 'profession-93') {
    const wardSuffix = typeof target === 'string' && target.startsWith('ward:') ? target.slice(5) : actor.nodeRole;
    opts.wardId = `barricade-${wardSuffix}`;
  } else if (id === 'profession-98') {
    // defaults handle itemId
  } else {
    fail('This profession has no active ability');
  }
  return activateAbility(rt, actorId, opts);
}

function snapshot(rt, viewerId) {
  const store = rt?.state?.[STORE_KEY];
  if (!store || rt.state.lifecycle !== 'RUNNING') {
    return {
      activeDoorSeals: [],
      litRooms: [],
      stunnedMonsterIds: [],
      ignored: false,
      uninterruptible: false,
      downImmune: false,
      revealedMonsters: [],
      activeBarricades: [],
      visitedNodes: [],
      searchedRooms: []
    };
  }
  const now = rt.now();
  const ignore = store.actorIgnores.find(x => x.actorId === viewerId && now < x.expiresAt) || null;
  return {
    activeDoorSeals: store.doorSeals.filter(x => now < x.expiresAt).map(x => ({ doorId: x.doorId, nodeRole: x.nodeRole, lightsRoom: x.lightsRoom, expiresAt: x.expiresAt })),
    litRooms: [...new Set(store.doorSeals.filter(x => x.lightsRoom && now < x.expiresAt).map(x => x.nodeRole))],
    stunnedMonsterIds: [...new Set(store.monsterStuns.filter(x => now < x.expiresAt).map(x => x.monsterId))],
    ignored: Boolean(ignore),
    uninterruptible: Boolean(ignore?.uninterruptible),
    downImmune: store.downImmunities.some(x => x.targetId === viewerId && now < x.expiresAt),
    revealedMonsters: store.nodeReveals.filter(x => x.viewerId === viewerId && now < x.expiresAt).map(x => ({ monsterId: x.monsterId, nodeRole: x.nodeRole, expiresAt: x.expiresAt })),
    activeBarricades: store.barricadeWards.filter(x => now < x.expiresAt).map(x => ({ wardId: x.wardId, nodeRole: x.nodeRole, expiresAt: x.expiresAt, retaliationReady: x.retaliationDamage > 0 && !x.retaliationUsed })),
    visitedNodes: [...(store.visitedNodes[viewerId] || [])],
    searchedRooms: [...(store.searchedRooms[viewerId] || [])]
  };
}

module.exports = {
  STORE_KEY,
  DATA,
  PROFESSIONS,
  catalogEntries,
  ensure,
  reset,
  tick,
  modifyHoldDurationMs,
  mitigateHealthDamage,
  mitigateSanityDamage,
  onItemDiscovered,
  modifyWardDurationMs,
  modifyHealAmount,
  activateAbility,
  pack,
  unpack,
  validateState,
  markVisitedNode,
  isDoorSealed,
  isRoomLitByWeld,
  isMonsterStunned,
  isActorIgnored,
  isChannelUninterruptible,
  isBarricadeBlocking,
  consumeBarricadeOnStep,
  abilitySpec,
  abilityFromCommand,
  onBarricadeBroken,
  snapshot
};
