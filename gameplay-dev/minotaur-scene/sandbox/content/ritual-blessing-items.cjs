'use strict';

const DATA = require('./ritual-blessing-items.json');
const C = require('./catalog.cjs');
const Professions = require('./professions.cjs');
const { currentPhaseId } = require('./phase-identity.cjs');

const STORE_KEY = 'ritualBlessingItems';
const ITEMS = new Map(DATA.items.map(row => [row.id, Object.freeze(row)]));
const STORE_LISTS = Object.freeze([
  'noiseMasks',
  'lures',
  'safeThresholds',
  'truthWards',
  'reveals',
  'serviceAssists',
  'wakeBuffs',
  'capacityBuffs',
  'doorUnlocks',
  'identityGuards',
  'offerRefusals',
  'healthShields'
]);

const FORBIDDEN_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const REVEAL_KINDS = new Set(['truth-cut', 'testimony', 'house-clue', 'monster-history']);
const SANITY_REFUSAL_CAUSES = new Set(['bargain', 'offer', 'curse', 'dread']);
const SLUGGISH_TYPES = new Set(['sluggish-hands', 'confusion', 'fear']);
const LIE_STATUS_TYPES = new Set(['fake-view', 'fake-noise', 'garbled-director-message']);
const THRESHOLD_FAKE_TYPES = new Set(['fake-view', 'fake-noise']);
const SERVICE_CLEAR_TYPES = new Set(['panic', 'fear']);
const MAX_LIST_LEN = 256;
const MAX_DURATION_MS = 600000;

const clone = x => JSON.parse(JSON.stringify(x));
const fail = msg => { throw new Error(msg); };
const isPlainObject = v => Boolean(v) && typeof v === 'object' && !Array.isArray(v) && (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);
const nonEmptyStr = (v, max = 120) => typeof v === 'string' && v.length > 0 && v.length <= max;
const safeNonNegInt = n => Number.isSafeInteger(n) && n >= 0;
const safeBoundedInt = (n, min, max) => Number.isSafeInteger(n) && n >= min && n <= max;

function assertFiniteTree(value, depth = 0) {
  if (depth > 12) fail('Ritual blessing checkpoint nesting limit exceeded');
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) fail('Non-finite number in ritual blessing checkpoint');
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) assertFiniteTree(item, depth + 1);
    return;
  }
  if (value && typeof value === 'object') {
    if (!isPlainObject(value)) fail('Non-plain object in ritual blessing checkpoint');
    for (const key of Object.keys(value)) {
      if (FORBIDDEN_KEYS.has(key)) fail(`Forbidden key in ritual blessing checkpoint: ${key}`);
      assertFiniteTree(value[key], depth + 1);
    }
  }
}

function emptyStore() {
  return Object.fromEntries(STORE_LISTS.map(k => [k, []]));
}

function itemDefinitions() {
  return DATA.items.map(row => ({
    id: row.id,
    name: row.name,
    status: row.status,
    sourceStatus: row.sourceStatus,
    uses: row.uses,
    cooldownMs: row.cooldownMs ?? 0,
    cost: row.sanityCost,
    targets: Array.isArray(row.targets) ? row.targets.slice() : [row.target],
    eligibleScenarios: 'any',
    source: `${row.source.file}:${row.source.line}`,
    effect: row.effectText,
    effectKey: row.operation,
    ...(row.durationMs !== undefined ? { durationMs: row.durationMs } : {}),
    ...(row.healthDelta !== undefined ? { healthDelta: row.healthDelta } : {}),
    ...(row.sanityDelta !== undefined ? { sanityDelta: row.sanityDelta } : {}),
    ...(Array.isArray(row.tags) ? { tags: row.tags.slice() } : {}),
    ritualBlessingEffect: true,
    blockedClauses: []
  }));
}

function instanceIds() {
  return DATA.items.map(row => ({
    id: `r2-${row.id.toLowerCase()}-01`,
    typeId: row.id
  }));
}

function ensure(rt) {
  if (!rt?.state) fail('Runtime state is unavailable');
  if (!isPlainObject(rt.state[STORE_KEY])) {
    rt.state[STORE_KEY] = emptyStore();
  }
  const s = rt.state[STORE_KEY];
  for (const k of STORE_LISTS) {
    if (!Array.isArray(s[k])) s[k] = [];
  }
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
  const phase = currentPhaseId(rt.state);
  const roomId = rt.state.roomId;
  return Array.isArray(list) ? list.filter(x => x && x.roomId === roomId && x.phaseId === phase) : [];
}

function activePhaseAndTime(list, rt, now) {
  const phase = currentPhaseId(rt.state);
  const roomId = rt.state.roomId;
  return Array.isArray(list)
    ? list.filter(x => x && x.roomId === roomId && x.phaseId === phase && Number.isFinite(x.expiresAt) && now < x.expiresAt)
    : [];
}

function pruneStore(rt, s) {
  const now = rt.now();
  let removed = 0;
  for (const k of ['noiseMasks', 'truthWards', 'reveals', 'wakeBuffs']) {
    const before = Array.isArray(s[k]) ? s[k].length : 0;
    s[k] = activeTime(s[k], now);
    removed += before - s[k].length;
  }
  for (const k of ['lures', 'safeThresholds']) {
    const before = Array.isArray(s[k]) ? s[k].length : 0;
    s[k] = activePhaseAndTime(s[k], rt, now);
    removed += before - s[k].length;
  }
  for (const k of ['serviceAssists', 'capacityBuffs', 'doorUnlocks', 'identityGuards', 'offerRefusals']) {
    const before = Array.isArray(s[k]) ? s[k].length : 0;
    s[k] = activePhase(s[k], rt);
    removed += before - s[k].length;
  }
  return removed;
}

function tick(rt) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || rt.state.lifecycle !== 'RUNNING') return 0;
  return pruneStore(rt, s);
}

function canCross(rt, monsterId, fromNode, toNode) {
  // None of D26..D68 creates a hard monster crossing barrier; exported for uniform World hook wiring.
  void rt; void monsterId; void fromNode; void toNode;
  return true;
}

function canTarget(rt, monsterId, actorId) {
  void rt; void monsterId; void actorId;
  return true;
}

function activeLureAnchor(rt) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || rt.state.lifecycle !== 'RUNNING') return null;
  const active = activePhaseAndTime(s.lures, rt, rt.now());
  return active.length ? active[active.length - 1].anchorId : null;
}

function isNoiseMasked(rt, actorId) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || rt.state.lifecycle !== 'RUNNING') return false;
  return activeTime(s.noiseMasks, rt.now()).some(x => x.actorId === actorId && x.remainingCrossings > 0);
}

function onMove(rt, actorId, fromNode, toNode) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || rt.state.lifecycle !== 'RUNNING' || !Array.isArray(s.noiseMasks)) return null;
  const now = rt.now();
  s.noiseMasks = activeTime(s.noiseMasks, now);
  const idx = s.noiseMasks.findIndex(x => x.actorId === actorId && x.remainingCrossings > 0);
  if (idx < 0) return null;
  const mask = s.noiseMasks[idx];
  const actor = rt.state.players?.[actorId];
  const anchorId = C.roles.includes(toNode) ? toNode : (C.roles.includes(actor?.nodeRole) ? actor.nodeRole : null);
  mask.remainingCrossings--;
  if (mask.remainingCrossings <= 0) {
    s.noiseMasks.splice(idx, 1);
  }
  if (!anchorId) return { masked: true, trailAnchor: null };

  const phaseId = currentPhaseId(rt.state);
  const roomId = rt.state.roomId;
  const expiresAt = now + mask.trailDurationMs;
  s.lures.push({
    anchorId,
    actorId,
    roomId,
    phaseId,
    expiresAt,
    wholeHouse: false,
    sourceId: mask.sourceId
  });
  for (const m of Object.values(rt.state.monsters || {})) {
    if (!m || typeof m !== 'object') continue;
    const allowedByTarget = canTarget(rt, m.id, actorId) && (typeof rt.canTarget !== 'function' || Boolean(rt.canTarget(m.id, actorId)));
    // Redirect patrol path toward scent trail without violating targetability rules.
    if (allowedByTarget && (m.targetId === null || m.targetId === undefined)) {
      m.nextNode = anchorId;
    }
  }
  if (typeof rt.event === 'function') {
    rt.event('ritual-attar-trail-left', actorId, { anchorId, expiresAt, sourceId: mask.sourceId });
  }
  return { masked: true, trailAnchor: anchorId, expiresAt };
}

function blocksFakeView(rt, subjectId, anchorId) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || rt.state.lifecycle !== 'RUNNING') return false;
  const now = rt.now();
  if (activePhase(s.identityGuards, rt).some(x => x.actorId === subjectId)) return true;
  if (activeTime(s.truthWards, now).some(x => x.roomId === rt.state.roomId && x.blocksFakeView)) return true;
  const resolvedAnchor = anchorId || rt.state.players?.[subjectId]?.nodeRole;
  if (resolvedAnchor && activePhaseAndTime(s.safeThresholds, rt, now).some(x => x.anchorId === resolvedAnchor)) return true;
  return false;
}

function blocksFakeNoise(rt, anchorId) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || rt.state.lifecycle !== 'RUNNING') return false;
  const now = rt.now();
  if (activeTime(s.truthWards, now).some(x => x.roomId === rt.state.roomId && x.blocksFakeNoise)) return true;
  if (anchorId && activePhaseAndTime(s.safeThresholds, rt, now).some(x => x.anchorId === anchorId)) return true;
  return false;
}

function blocksGarbledMessage(rt, actorId) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || rt.state.lifecycle !== 'RUNNING') return false;
  void actorId;
  return activeTime(s.truthWards, rt.now()).some(x => x.roomId === rt.state.roomId && x.blocksGarbledMessage);
}

function isIdentityProtected(rt, actorId) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || rt.state.lifecycle !== 'RUNNING') return false;
  return activePhase(s.identityGuards, rt).some(x => x.actorId === actorId);
}

function capacityBonus(rt, actorId) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || rt.state.lifecycle !== 'RUNNING') return 0;
  return activePhase(s.capacityBuffs, rt)
    .filter(x => x.actorId === actorId)
    .reduce((sum, x) => sum + x.bonusSlots, 0);
}

function durationMultiplier(rt, actorId) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || rt.state.lifecycle !== 'RUNNING') return 1;
  const active = activeTime(s.wakeBuffs, rt.now()).filter(x => x.actorId === actorId);
  if (!active.length) return 1;
  return active.reduce((min, x) => Math.min(min, x.durationMultiplier), 1);
}

function isDoorUnlocked(rt, anchorId) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || rt.state.lifecycle !== 'RUNNING') return false;
  return activePhase(s.doorUnlocks, rt).some(x => x.anchorId === anchorId);
}

function consumeServiceHelp(rt, actorId, teammateId) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || rt.state.lifecycle !== 'RUNNING') return null;
  s.serviceAssists = activePhase(s.serviceAssists, rt);
  const idx = s.serviceAssists.findIndex(x => x.helperId === actorId && (!x.teammateId || !teammateId || x.teammateId === teammateId));
  if (idx < 0) return null;
  const [entry] = s.serviceAssists.splice(idx, 1);
  const helper = rt.state.players?.[actorId];
  let sanityGain = entry.sanityReward;
  if (helper && helper.connected && helper.health > 0 && sanityGain > 0) {
    const bonus = safeHealingBonuses(helper, helper, ITEMS.get(entry.sourceId), 0, sanityGain);
    sanityGain += bonus.sanity;
    helper.sanity = Math.min(100, helper.sanity + sanityGain);
  }
  if (typeof rt.event === 'function') {
    rt.event('ritual-service-help-consumed', actorId, { sourceId: entry.sourceId, sanityGain, freeUse: true });
  }
  return { freeUse: true, sanityGain, sourceId: entry.sourceId };
}

function consumeOfferRefusal(rt, actorId) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || rt.state.lifecycle !== 'RUNNING') return null;
  s.offerRefusals = activePhase(s.offerRefusals, rt);
  const idx = s.offerRefusals.findIndex(x => x.actorId === actorId && x.charges > 0);
  if (idx < 0) return null;
  const entry = s.offerRefusals[idx];
  entry.charges--;
  if (entry.charges <= 0) s.offerRefusals.splice(idx, 1);
  if (typeof rt.event === 'function') {
    rt.event('ritual-offer-refused', actorId, { sourceId: entry.sourceId });
  }
  return { refused: true, sourceId: entry.sourceId };
}

function consumeHealthBlock(rt, actorId, amount) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || rt.state.lifecycle !== 'RUNNING' || !Number.isFinite(amount) || amount <= 0) return null;
  const idx = s.healthShields.findIndex(x => x.actorId === actorId);
  if (idx < 0) return null;
  const [shield] = s.healthShields.splice(idx, 1);
  if (typeof rt.event === 'function') {
    rt.event('ritual-hit-blocked', actorId, { sourceId: shield.sourceId, originalDamage: amount });
  }
  return { blocked: true, reduced: 0, sourceId: shield.sourceId };
}

function consumeSanityMitigation(rt, actorId, amount, cause = 'offer') {
  const s = rt?.state?.[STORE_KEY];
  if (!s || rt.state.lifecycle !== 'RUNNING' || !Number.isFinite(amount) || amount <= 0) return null;
  if (!SANITY_REFUSAL_CAUSES.has(cause)) return null;
  const refused = consumeOfferRefusal(rt, actorId);
  if (!refused) return null;
  return { mitigated: true, reduced: 0, sourceId: refused.sourceId, reason: 'offer-refused' };
}

function safeHealingBonuses(actor, recipient, row, healthDelta, sanityDelta) {
  try {
    if (actor && recipient && typeof Professions.healingBonuses === 'function') {
      const b = Professions.healingBonuses(actor, recipient, row || {}, healthDelta, sanityDelta);
      return {
        health: Number.isFinite(b?.health) ? b.health : 0,
        sanity: Number.isFinite(b?.sanity) ? b.sanity : 0
      };
    }
  } catch (_) {
    // Fallback cleanly in minimal mock runtimes.
  }
  return { health: 0, sanity: 0 };
}

function isAdjacent(rt, from, to) {
  return from !== to && Array.isArray(rt.room?.graph?.edges) && rt.room.graph.edges.some(
    e => Array.isArray(e) && ((e[0] === from && e[1] === to) || (e[0] === to && e[1] === from))
  );
}

function checkMonsterStepReadOnly(rt, monsterId, from, to) {
  if (!C.roles.includes(to)) return false;
  if (typeof rt.canMonsterStep === 'function') {
    return Boolean(rt.canMonsterStep(monsterId, from, to));
  }
  const World = require('./world-runtime.cjs');
  return World.canMonsterStep(rt, monsterId, from, to);
}

function repelMonster(rt, monster, avoidNode) {
  const from = monster.nodeRole;
  let to = null;
  if (
    monster.previousNode &&
    monster.previousNode !== from &&
    monster.previousNode !== avoidNode &&
    C.roles.includes(monster.previousNode) &&
    isAdjacent(rt, from, monster.previousNode) &&
    checkMonsterStepReadOnly(rt, monster.id, from, monster.previousNode)
  ) {
    to = monster.previousNode;
  } else if (Array.isArray(rt.room?.graph?.edges)) {
    const neighbors = [];
    for (const edge of rt.room.graph.edges) {
      if (!Array.isArray(edge) || edge.length < 2) continue;
      const [a, b] = edge;
      if (a === from && b !== from && C.roles.includes(b) && !neighbors.includes(b)) neighbors.push(b);
      else if (b === from && a !== from && C.roles.includes(a) && !neighbors.includes(a)) neighbors.push(a);
    }
    const allowed = neighbors.filter(n => checkMonsterStepReadOnly(rt, monster.id, from, n));
    to = allowed.find(n => n !== avoidNode) || allowed[0] || null;
  }
  if (!to) return null;
  monster.previousNode = from;
  monster.nodeRole = to;
  monster.targetId = null;
  return { from, to };
}

function clearStatuses(rt, filterFn, maxCount = Infinity) {
  let cleared = 0;
  const lists = [
    rt.state.worldEffects?.statuses,
    rt.state.statusCleanseItems?.statuses,
    rt.state.worldEffectsDev?.externalStatuses
  ];
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (let i = list.length - 1; i >= 0 && cleared < maxCount; i--) {
      const entry = list[i];
      if (entry && filterFn(entry)) {
        list.splice(i, 1);
        cleared++;
      }
    }
  }
  return cleared;
}

function hasStatus(rt, filterFn) {
  const lists = [
    rt.state.worldEffects?.statuses,
    rt.state.statusCleanseItems?.statuses,
    rt.state.worldEffectsDev?.externalStatuses
  ];
  for (const list of lists) {
    if (Array.isArray(list) && list.some(e => e && filterFn(e))) return true;
  }
  return false;
}

function parseBasketTarget(target) {
  if (typeof target !== 'string' || !target.startsWith('player:') || target.length <= 7) {
    fail('Choose a teammate at your anchor');
  }
  const rest = target.slice(7);
  const parts = rest.split(':');
  if (parts.length === 1) return { targetId: parts[0], mode: null };
  if (parts.length === 2 && (parts[1] === 'health' || parts[1] === 'sanity')) {
    return { targetId: parts[0], mode: parts[1] };
  }
  fail('Invalid Relief Society Basket target mode');
}

function useItem(rt, { actorId, itemId, target }) {
  if (!rt?.state || rt.state.lifecycle !== 'RUNNING') fail('Scenario is not running');
  const actor = rt.state.players?.[actorId];
  const item = rt.state.items?.[itemId];
  if (!actor || !actor.connected) fail('Connected participant required');
  if (actor.health <= 0) fail('Downed participants cannot act');
  if (!item || item.owner !== actorId || !Array.isArray(actor.inventory) || !actor.inventory.includes(itemId)) {
    fail('Item not owned');
  }
  const row = ITEMS.get(item.typeId);
  if (!row) fail('Unknown ritual/blessing item');
  if (item.spent || item.uses <= 0) fail('Item exhausted');
  const now = rt.now();
  if (!Number.isFinite(now) || now < 0) fail('Invalid runtime clock');
  if (now < (item.readyAt || 0)) fail('Item cooling down');
  if (actor.sanity < row.sanityCost) fail('Insufficient Sanity');

  const hadStore = Object.hasOwn(rt.state, STORE_KEY);
  const oldStore = hadStore ? clone(rt.state[STORE_KEY]) : undefined;
  const oldPlayers = clone(rt.state.players);
  const oldItem = clone(item);
  const oldMonsters = rt.state.monsters !== undefined ? clone(rt.state.monsters) : undefined;
  const oldEffects = rt.state.effects !== undefined ? clone(rt.state.effects) : undefined;
  const oldObjective = rt.state.objective !== undefined ? clone(rt.state.objective) : undefined;
  const oldWorldEffects = rt.state.worldEffects !== undefined ? clone(rt.state.worldEffects) : undefined;
  const oldCleanse = rt.state.statusCleanseItems !== undefined ? clone(rt.state.statusCleanseItems) : undefined;
  const oldDev = rt.state.worldEffectsDev !== undefined ? clone(rt.state.worldEffectsDev) : undefined;
  const hadExtensions = Object.hasOwn(rt.state, 'extensions');
  const oldExtensions = hadExtensions ? clone(rt.state.extensions) : undefined;
  const oldEventsLen = Array.isArray(rt.state.events) ? rt.state.events.length : null;

  try {
    const store = ensure(rt);
    const phaseId = currentPhaseId(rt.state);
    const roomId = rt.state.roomId;
    const publicPayload = { sourceId: row.id, operation: row.operation };
    const privateResult = {};

    if (row.operation === 'attar_scent_mask') {
      if (target !== 'self') fail('Invalid item target');
      actor.sanity -= row.sanityCost;
      store.noiseMasks = store.noiseMasks.filter(x => x.actorId !== actorId);
      store.noiseMasks.push({
        actorId,
        remainingCrossings: 1,
        expiresAt: now + row.durationMs,
        trailDurationMs: row.trailDurationMs,
        sourceId: row.id
      });
      publicPayload.expiresAt = now + row.durationMs;
      publicPayload.remainingCrossings = 1;
    } else if (row.operation === 'khanda_truth_cut') {
      if (target !== `anchor:${actor.nodeRole}`) fail('Stand at your selected anchor to use Khanda Emblem');
      actor.sanity -= row.sanityCost;
      const falsehoodsCut = clearStatuses(
        rt,
        e => THRESHOLD_FAKE_TYPES.has(e.type) && (
          (e.subjectType === 'anchor' && e.subjectId === actor.nodeRole) ||
          (e.subjectType === 'player' && e.subjectId === actorId)
        )
      );
      const expiresAt = now + row.durationMs;
      store.safeThresholds.push({
        anchorId: actor.nodeRole,
        roomId,
        phaseId,
        expiresAt,
        sourceId: row.id
      });
      let changelingRevealed = false;
      if (rt.state.scenarioId === 'H9-02.fairy-vote' && rt.state.objective) {
        rt.state.objective.changelingRevealed = true;
        changelingRevealed = true;
      }
      const monsterAtAnchor = Object.values(rt.state.monsters || {}).some(m => m && m.nodeRole === actor.nodeRole);
      const revealRecord = {
        viewerId: actorId,
        kind: 'truth-cut',
        anchorId: actor.nodeRole,
        thresholdSafe: !monsterAtAnchor,
        falsehoodsCut,
        changelingRevealed,
        expiresAt,
        sourceId: row.id
      };
      store.reveals.push(revealRecord);
      publicPayload.anchorId = actor.nodeRole;
      publicPayload.safeThresholdMarked = true;
      publicPayload.falsehoodsCut = falsehoodsCut;
      publicPayload.expiresAt = expiresAt;
      privateResult.reveal = clone(revealRecord);
    } else if (row.operation === 'seva_service_aid') {
      if (target === 'self') {
        actor.sanity -= row.sanityCost;
        store.serviceAssists.push({
          helperId: actorId,
          roomId,
          phaseId,
          sanityReward: row.sanityDelta,
          sourceId: row.id
        });
        publicPayload.armedService = true;
      } else if (typeof target === 'string' && target.startsWith('player:') && target.length > 7) {
        const teammateId = target.slice(7);
        const teammate = rt.state.players?.[teammateId];
        if (!teammate || teammateId === actorId || !teammate.connected || teammate.health <= 0 || teammate.nodeRole !== actor.nodeRole) {
          fail('Target must be a different connected living teammate at your anchor');
        }
        actor.sanity -= row.sanityCost;
        const cleared = clearStatuses(
          rt,
          e => e.subjectType === 'player' && e.subjectId === teammateId && SERVICE_CLEAR_TYPES.has(e.type),
          1
        );
        store.serviceAssists.push({
          helperId: actorId,
          teammateId,
          roomId,
          phaseId,
          sanityReward: 0,
          sourceId: row.id
        });
        const bonus = safeHealingBonuses(actor, actor, row, 0, row.sanityDelta);
        actor.sanity = Math.min(100, actor.sanity + row.sanityDelta + bonus.sanity);
        publicPayload.teammateId = teammateId;
        publicPayload.cleared = cleared;
        publicPayload.helperSanity = actor.sanity;
      } else {
        fail('Choose self or a connected living teammate at your anchor');
      }
    } else if (row.operation === 'coffee_wake_clear_sluggish') {
      if (target !== 'self') fail('Invalid item target');
      actor.sanity -= row.sanityCost;
      const cleared = clearStatuses(
        rt,
        e => e.subjectType === 'player' && e.subjectId === actorId && SLUGGISH_TYPES.has(e.type),
        1
      );
      const bonus = safeHealingBonuses(actor, actor, row, 0, row.sanityDelta);
      actor.sanity = Math.min(100, actor.sanity + row.sanityDelta + bonus.sanity);
      const expiresAt = now + row.durationMs;
      store.wakeBuffs = store.wakeBuffs.filter(x => x.actorId !== actorId);
      store.wakeBuffs.push({
        actorId,
        expiresAt,
        durationMultiplier: row.durationMultiplier,
        blocksSluggish: true,
        sourceId: row.id
      });
      publicPayload.cleared = cleared;
      publicPayload.sanity = actor.sanity;
      publicPayload.expiresAt = expiresAt;
    } else if (row.operation === 'testimony_expose_lie') {
      if (target !== 'room') fail('Invalid item target');
      actor.sanity -= row.sanityCost;
      const exposed = clearStatuses(
        rt,
        e => LIE_STATUS_TYPES.has(e.type) && (
          e.subjectType === 'room' ||
          e.subjectType === 'anchor' ||
          (e.subjectType === 'player' && e.subjectId === actorId)
        )
      );
      const expiresAt = now + row.durationMs;
      store.truthWards.push({
        roomId,
        anchorId: actor.nodeRole,
        actorId,
        blocksFakeNoise: true,
        blocksFakeView: true,
        blocksGarbledMessage: true,
        expiresAt,
        sourceId: row.id
      });
      const revealRecord = {
        viewerId: actorId,
        kind: 'testimony',
        liesCleared: exposed,
        roomId,
        expiresAt,
        sourceId: row.id
      };
      store.reveals.push(revealRecord);
      publicPayload.liesCleared = exposed;
      publicPayload.expiresAt = expiresAt;
      privateResult.reveal = clone(revealRecord);
    } else if (row.operation === 'notebook_safe_clue') {
      if (target !== 'self') fail('Invalid item target');
      actor.sanity -= row.sanityCost;
      const occupied = new Set(Object.values(rt.state.monsters || {}).map(m => m?.nodeRole).filter(Boolean));
      const cursedAnchors = new Set();
      for (const list of [rt.state.worldEffects?.statuses, rt.state.statusCleanseItems?.statuses]) {
        if (!Array.isArray(list)) continue;
        for (const entry of list) {
          if (entry && entry.subjectType === 'anchor' && entry.type === 'curse') cursedAnchors.add(entry.subjectId);
        }
      }
      const safeAnchor = C.roles.find(r => !occupied.has(r) && !cursedAnchors.has(r))
        || C.roles.find(r => !occupied.has(r))
        || 'hall';
      const hiddenItem = Object.values(rt.state.items || {}).find(it => it && it.owner === null && !it.found && C.roles.includes(it.nodeRole));
      const hiddenItemAnchor = hiddenItem ? hiddenItem.nodeRole : null;
      const expiresAt = now + row.durationMs;
      const revealRecord = {
        viewerId: actorId,
        kind: 'house-clue',
        safeAnchor,
        ...(hiddenItemAnchor ? { hiddenItemAnchor } : {}),
        expiresAt,
        sourceId: row.id
      };
      store.reveals.push(revealRecord);
      // Zero secret leak: public event omits safeAnchor and hiddenItemAnchor.
      publicPayload.revealed = true;
      publicPayload.expiresAt = expiresAt;
      privateResult.reveal = clone(revealRecord);
    } else if (row.operation === 'lanyard_capacity_slot') {
      if (target !== 'self') fail('Invalid item target');
      if (activePhase(store.capacityBuffs, rt).some(x => x.actorId === actorId && x.sourceId === row.id)) {
        fail('Volunteer Lanyard is already active');
      }
      actor.sanity -= row.sanityCost;
      item.worn = true;
      store.capacityBuffs.push({
        actorId,
        bonusSlots: row.bonusSlots,
        roomId,
        phaseId,
        sourceId: row.id
      });
      publicPayload.bonusSlots = row.bonusSlots;
    } else if (row.operation === 'recommend_unlock_door') {
      if (target !== `anchor:${actor.nodeRole}`) fail('Stand at your selected anchor to show Temple Recommend Card');
      actor.sanity -= row.sanityCost;
      let denialCleared = false;
      if (rt.state.objective?.nodeDenied) {
        rt.state.objective.nodeDenied = false;
        denialCleared = true;
      }
      if (rt.state.objective?.doorLocked) {
        rt.state.objective.doorLocked = false;
        denialCleared = true;
      }
      store.doorUnlocks.push({
        anchorId: actor.nodeRole,
        actorId,
        roomId,
        phaseId,
        sourceId: row.id
      });
      publicPayload.anchorId = actor.nodeRole;
      publicPayload.unlocked = true;
      publicPayload.denialCleared = denialCleared;
    } else if (row.operation === 'nametag_identity_guard') {
      if (target !== 'self') fail('Invalid item target');
      if (activePhase(store.identityGuards, rt).some(x => x.actorId === actorId && x.sourceId === row.id)) {
        fail('Missionary Name Tag is already worn');
      }
      actor.sanity -= row.sanityCost;
      item.worn = true;
      clearStatuses(rt, e => e.subjectType === 'player' && e.subjectId === actorId && e.type === 'fake-view');
      store.identityGuards.push({
        actorId,
        roomId,
        phaseId,
        sourceId: row.id
      });
      publicPayload.identityProtected = true;
    } else if (row.operation === 'chart_monster_history') {
      if (target !== 'room') fail('Invalid item target');
      actor.sanity -= row.sanityCost;
      const visitedSet = new Set();
      for (const m of Object.values(rt.state.monsters || {})) {
        if (!m) continue;
        if (C.roles.includes(m.previousNode)) visitedSet.add(m.previousNode);
        if (C.roles.includes(m.nodeRole)) visitedSet.add(m.nodeRole);
      }
      const trail = rt.state.professionTracking?.trails;
      if (Array.isArray(trail)) {
        for (const t of trail) {
          if (C.roles.includes(t?.nodeRole)) visitedSet.add(t.nodeRole);
        }
      }
      const visitedNodes = [...visitedSet];
      const fallen = Object.values(rt.state.players || {}).find(p => p && p.health <= 0 && C.roles.includes(p.nodeRole));
      const deadClue = fallen
        ? `fallen-at:${fallen.nodeRole}`
        : (visitedNodes[0] ? `cold-trail:${visitedNodes[0]}` : 'no-fallen-trail');
      const expiresAt = now + row.durationMs;
      const revealRecord = {
        viewerId: actorId,
        kind: 'monster-history',
        visitedNodes,
        deadClue,
        expiresAt,
        sourceId: row.id
      };
      store.reveals.push(revealRecord);
      // Zero secret leak: public event omits visitedNodes and deadClue.
      publicPayload.chartUnrolled = true;
      publicPayload.expiresAt = expiresAt;
      privateResult.reveal = clone(revealRecord);
    } else if (row.operation === 'wisdom_refuse_bargain') {
      if (target !== 'self') fail('Invalid item target');
      actor.sanity -= row.sanityCost;
      let refusedImmediate = false;
      if (Array.isArray(rt.state.objective?.signedBy) && rt.state.objective.signedBy.includes(actorId)) {
        rt.state.objective.signedBy = rt.state.objective.signedBy.filter(id => id !== actorId);
        refusedImmediate = true;
      } else {
        store.offerRefusals.push({
          actorId,
          roomId,
          phaseId,
          charges: 1,
          sourceId: row.id
        });
      }
      publicPayload.refusedImmediate = refusedImmediate;
      publicPayload.refusalArmed = !refusedImmediate;
    } else if (row.operation === 'handcart_push_group') {
      if (typeof target !== 'string' || !target.startsWith('anchor:') || target.length <= 7) {
        fail('Choose an adjacent anchor to push through');
      }
      const dest = target.slice(7);
      if (!C.roles.includes(dest) || dest === actor.nodeRole || !isAdjacent(rt, actor.nodeRole, dest)) {
        fail('Pioneer Handcart Wheel requires a different adjacent anchor');
      }
      const from = actor.nodeRole;
      const ItemsMod = require('./item-effects.cjs');
      const TacticalMod = require('./tactical-ward-items.cjs');
      const BondMod = require('./bond-utility-items.cjs');
      const isMoveBlocked = pid => (
        ItemsMod.isItemMovementBlocked(rt, pid)
        || TacticalMod.isMovementBlocked(rt, pid)
        || BondMod.isMovementBlocked(rt, pid)
      );
      if (isMoveBlocked(actorId)) {
        fail('Cannot push Pioneer Handcart Wheel while movement is blocked');
      }
      actor.sanity -= row.sanityCost;
      const draggedIds = [];
      for (const p of Object.values(rt.state.players || {})) {
        if (p && p.connected && p.health > 0 && p.nodeRole === from && !isMoveBlocked(p.id)) {
          if (typeof rt.cancel === 'function') rt.cancel(p.id);
          p.nodeRole = dest;
          draggedIds.push(p.id);
        }
      }
      if (rt.state.objective?.nodeDenied) {
        rt.state.objective.nodeDenied = false;
      }
      const repelled = [];
      for (const m of Object.values(rt.state.monsters || {})) {
        if (m && m.nodeRole === dest) {
          const moved = repelMonster(rt, m, dest);
          if (moved) repelled.push({ monsterId: m.id, ...moved });
        }
      }
      const expiresAt = now + row.durationMs;
      store.lures.push({
        anchorId: dest,
        actorId,
        roomId,
        phaseId,
        expiresAt,
        wholeHouse: true,
        sourceId: row.id
      });
      publicPayload.fromAnchor = from;
      publicPayload.toAnchor = dest;
      publicPayload.draggedIds = draggedIds;
      publicPayload.repelled = repelled;
      publicPayload.wholeHouseNoise = true;
      publicPayload.expiresAt = expiresAt;
    } else if (row.operation === 'basket_aid_teammate') {
      const { targetId, mode: requestedMode } = parseBasketTarget(target);
      const teammate = rt.state.players?.[targetId];
      if (!teammate || targetId === actorId || !teammate.connected || teammate.nodeRole !== actor.nodeRole) {
        fail('Target must be a different connected teammate at your anchor');
      }
      const isPanicked = hasStatus(rt, e => e.subjectType === 'player' && e.subjectId === targetId && e.type === 'panic');
      let chosenMode = requestedMode;
      if (!chosenMode) {
        if (teammate.health <= 0) chosenMode = 'health';
        else if (isPanicked || (teammate.health >= 100 && teammate.sanity < 100)) chosenMode = 'sanity';
        else chosenMode = 'health';
      }
      if (chosenMode === 'sanity' && teammate.health <= 0) {
        fail('Cannot restore Sanity to a downed teammate; choose :health to revive');
      }
      actor.sanity -= row.sanityCost;
      if (chosenMode === 'health') {
        const bonus = safeHealingBonuses(actor, teammate, row, row.healthDelta, 0);
        teammate.health = Math.min(100, teammate.health + row.healthDelta + bonus.health);
        publicPayload.mode = 'health';
        publicPayload.health = teammate.health;
      } else {
        const bonus = safeHealingBonuses(actor, teammate, row, 0, row.sanityDelta);
        teammate.sanity = Math.min(100, teammate.sanity + row.sanityDelta + bonus.sanity);
        const panicCleared = clearStatuses(rt, e => e.subjectType === 'player' && e.subjectId === targetId && e.type === 'panic');
        publicPayload.mode = 'sanity';
        publicPayload.sanity = teammate.sanity;
        publicPayload.panicCleared = panicCleared;
      }
      publicPayload.targetId = targetId;
    } else if (row.operation === 'honey_self_heal') {
      if (target !== 'self') fail('Invalid item target');
      actor.sanity -= row.sanityCost;
      const bonus = safeHealingBonuses(actor, actor, row, row.healthDelta, row.sanityDelta);
      actor.health = Math.min(100, actor.health + row.healthDelta + bonus.health);
      actor.sanity = Math.min(100, actor.sanity + row.sanityDelta + bonus.sanity);
      publicPayload.health = actor.health;
      publicPayload.sanity = actor.sanity;
    } else if (row.operation === 'challah_room_meal') {
      if (target !== 'anchor-group' && target !== 'room') fail('Invalid item target');
      const livingInRoom = Object.values(rt.state.players || {}).filter(
        p => p && p.connected && p.health > 0 && (p.roomId === undefined || p.roomId === roomId)
      );
      if (livingInRoom.length < (row.minGathered || 2)) {
        fail('Gather at least two living players in the room to share Challah Bread');
      }
      actor.sanity -= row.sanityCost;
      for (const recipient of livingInRoom) {
        const bonus = safeHealingBonuses(actor, recipient, row, row.healthDelta, row.sanityDelta);
        recipient.health = Math.min(100, recipient.health + row.healthDelta + bonus.health);
        recipient.sanity = Math.min(100, recipient.sanity + row.sanityDelta + bonus.sanity);
      }
      publicPayload.recipients = livingInRoom.map(p => p.id);
    } else {
      fail('Unsupported ritual/blessing operation');
    }

    item.uses--;
    item.spent = item.uses === 0;
    item.readyAt = now + (row.cooldownMs ?? 0);
    if (typeof rt.event === 'function') {
      rt.event('ritual-blessing-item-used', actorId, {
        itemId,
        target,
        usesRemaining: item.uses,
        ...publicPayload
      });
    }
    return { ...publicPayload, ...privateResult };
  } catch (err) {
    if (hadStore) rt.state[STORE_KEY] = oldStore; else delete rt.state[STORE_KEY];
    rt.state.players = oldPlayers;
    rt.state.items[itemId] = oldItem;
    if (oldMonsters !== undefined) rt.state.monsters = oldMonsters;
    if (oldEffects !== undefined) rt.state.effects = oldEffects;
    if (oldObjective !== undefined) rt.state.objective = oldObjective;
    if (oldWorldEffects !== undefined) rt.state.worldEffects = oldWorldEffects;
    if (oldCleanse !== undefined) rt.state.statusCleanseItems = oldCleanse;
    if (oldDev !== undefined) rt.state.worldEffectsDev = oldDev;
    if (hadExtensions) rt.state.extensions = oldExtensions; else delete rt.state.extensions;
    if (oldEventsLen !== null && Array.isArray(rt.state.events)) {
      rt.state.events.splice(oldEventsLen);
    }
    throw err;
  }
}

function validateEntryKeys(entry, allowedKeys, label) {
  if (!isPlainObject(entry)) fail(`Invalid ritual blessing entry in ${label}`);
  for (const key of Object.keys(entry)) {
    if (FORBIDDEN_KEYS.has(key) || !allowedKeys.has(key)) {
      fail(`Unexpected key ${key} in ritual blessing ${label}`);
    }
  }
}

function validateState(store) {
  if (store === undefined) return true;
  if (!isPlainObject(store)) fail('Invalid ritual blessing checkpoint store');
  assertFiniteTree(store);
  const storeKeys = Object.keys(store);
  const allowedStoreKeys = new Set(STORE_LISTS);
  for (const k of storeKeys) {
    if (!allowedStoreKeys.has(k)) fail(`Unknown ritual blessing checkpoint store key: ${k}`);
  }
  for (const k of STORE_LISTS) {
    if (!Array.isArray(store[k])) fail(`Invalid ritual blessing checkpoint list: ${k}`);
    if (store[k].length > MAX_LIST_LEN) fail(`Ritual blessing checkpoint list too large: ${k}`);
  }

  for (const e of store.noiseMasks) {
    validateEntryKeys(e, new Set(['actorId', 'remainingCrossings', 'expiresAt', 'trailDurationMs', 'sourceId']), 'noiseMasks');
    if (!nonEmptyStr(e.actorId) || !safeBoundedInt(e.remainingCrossings, 1, 10) || !safeNonNegInt(e.expiresAt)
      || !safeBoundedInt(e.trailDurationMs, 1, MAX_DURATION_MS) || !ITEMS.has(e.sourceId)) {
      fail('Invalid ritual blessing noiseMask entry');
    }
  }
  for (const e of store.lures) {
    validateEntryKeys(e, new Set(['anchorId', 'actorId', 'roomId', 'phaseId', 'expiresAt', 'wholeHouse', 'sourceId']), 'lures');
    if (!C.roles.includes(e.anchorId) || !nonEmptyStr(e.roomId) || !nonEmptyStr(e.phaseId)
      || !safeNonNegInt(e.expiresAt) || !ITEMS.has(e.sourceId)
      || (e.actorId !== undefined && !nonEmptyStr(e.actorId))
      || (e.wholeHouse !== undefined && typeof e.wholeHouse !== 'boolean')) {
      fail('Invalid ritual blessing lure entry');
    }
  }
  for (const e of store.safeThresholds) {
    validateEntryKeys(e, new Set(['anchorId', 'roomId', 'phaseId', 'expiresAt', 'sourceId']), 'safeThresholds');
    if (!C.roles.includes(e.anchorId) || !nonEmptyStr(e.roomId) || !nonEmptyStr(e.phaseId)
      || !safeNonNegInt(e.expiresAt) || !ITEMS.has(e.sourceId)) {
      fail('Invalid ritual blessing safeThreshold entry');
    }
  }
  for (const e of store.truthWards) {
    validateEntryKeys(e, new Set(['roomId', 'anchorId', 'actorId', 'blocksFakeNoise', 'blocksFakeView', 'blocksGarbledMessage', 'expiresAt', 'sourceId']), 'truthWards');
    if (!nonEmptyStr(e.roomId) || !C.roles.includes(e.anchorId) || !nonEmptyStr(e.actorId)
      || typeof e.blocksFakeNoise !== 'boolean' || typeof e.blocksFakeView !== 'boolean' || typeof e.blocksGarbledMessage !== 'boolean'
      || !safeNonNegInt(e.expiresAt) || !ITEMS.has(e.sourceId)) {
      fail('Invalid ritual blessing truthWard entry');
    }
  }
  for (const e of store.reveals) {
    validateEntryKeys(e, new Set([
      'viewerId', 'kind', 'expiresAt', 'sourceId', 'anchorId', 'thresholdSafe', 'falsehoodsCut',
      'changelingRevealed', 'liesCleared', 'roomId', 'safeAnchor', 'hiddenItemAnchor', 'visitedNodes', 'deadClue'
    ]), 'reveals');
    if (!nonEmptyStr(e.viewerId) || !REVEAL_KINDS.has(e.kind) || !safeNonNegInt(e.expiresAt) || !ITEMS.has(e.sourceId)) {
      fail('Invalid ritual blessing reveal entry');
    }
    if (e.anchorId !== undefined && !C.roles.includes(e.anchorId)) fail('Invalid reveal anchorId');
    if (e.safeAnchor !== undefined && !C.roles.includes(e.safeAnchor)) fail('Invalid reveal safeAnchor');
    if (e.hiddenItemAnchor !== undefined && !C.roles.includes(e.hiddenItemAnchor)) fail('Invalid reveal hiddenItemAnchor');
    if (e.visitedNodes !== undefined && (!Array.isArray(e.visitedNodes) || e.visitedNodes.length > C.roles.length || !e.visitedNodes.every(n => C.roles.includes(n)))) {
      fail('Invalid reveal visitedNodes');
    }
    if (e.deadClue !== undefined && !nonEmptyStr(e.deadClue, 160)) fail('Invalid reveal deadClue');
    if (e.thresholdSafe !== undefined && typeof e.thresholdSafe !== 'boolean') fail('Invalid reveal thresholdSafe');
    if (e.changelingRevealed !== undefined && typeof e.changelingRevealed !== 'boolean') fail('Invalid reveal changelingRevealed');
    if (e.falsehoodsCut !== undefined && !safeBoundedInt(e.falsehoodsCut, 0, 1000)) fail('Invalid reveal falsehoodsCut');
    if (e.liesCleared !== undefined && !safeBoundedInt(e.liesCleared, 0, 1000)) fail('Invalid reveal liesCleared');
    if (e.roomId !== undefined && !nonEmptyStr(e.roomId)) fail('Invalid reveal roomId');
  }
  for (const e of store.serviceAssists) {
    validateEntryKeys(e, new Set(['helperId', 'teammateId', 'roomId', 'phaseId', 'sanityReward', 'sourceId']), 'serviceAssists');
    if (!nonEmptyStr(e.helperId) || !nonEmptyStr(e.roomId) || !nonEmptyStr(e.phaseId)
      || !safeBoundedInt(e.sanityReward, 0, 100) || !ITEMS.has(e.sourceId)
      || (e.teammateId !== undefined && !nonEmptyStr(e.teammateId))) {
      fail('Invalid ritual blessing serviceAssist entry');
    }
  }
  for (const e of store.wakeBuffs) {
    validateEntryKeys(e, new Set(['actorId', 'expiresAt', 'durationMultiplier', 'blocksSluggish', 'sourceId']), 'wakeBuffs');
    if (!nonEmptyStr(e.actorId) || !safeNonNegInt(e.expiresAt)
      || typeof e.durationMultiplier !== 'number' || !Number.isFinite(e.durationMultiplier) || e.durationMultiplier <= 0 || e.durationMultiplier > 1
      || typeof e.blocksSluggish !== 'boolean' || !ITEMS.has(e.sourceId)) {
      fail('Invalid ritual blessing wakeBuff entry');
    }
  }
  for (const e of store.capacityBuffs) {
    validateEntryKeys(e, new Set(['actorId', 'bonusSlots', 'roomId', 'phaseId', 'sourceId']), 'capacityBuffs');
    if (!nonEmptyStr(e.actorId) || !safeBoundedInt(e.bonusSlots, 1, 4)
      || !nonEmptyStr(e.roomId) || !nonEmptyStr(e.phaseId) || !ITEMS.has(e.sourceId)) {
      fail('Invalid ritual blessing capacityBuff entry');
    }
  }
  for (const e of store.doorUnlocks) {
    validateEntryKeys(e, new Set(['anchorId', 'actorId', 'roomId', 'phaseId', 'sourceId']), 'doorUnlocks');
    if (!C.roles.includes(e.anchorId) || !nonEmptyStr(e.actorId)
      || !nonEmptyStr(e.roomId) || !nonEmptyStr(e.phaseId) || !ITEMS.has(e.sourceId)) {
      fail('Invalid ritual blessing doorUnlock entry');
    }
  }
  for (const e of store.identityGuards) {
    validateEntryKeys(e, new Set(['actorId', 'roomId', 'phaseId', 'sourceId']), 'identityGuards');
    if (!nonEmptyStr(e.actorId) || !nonEmptyStr(e.roomId) || !nonEmptyStr(e.phaseId) || !ITEMS.has(e.sourceId)) {
      fail('Invalid ritual blessing identityGuard entry');
    }
  }
  for (const e of store.offerRefusals) {
    validateEntryKeys(e, new Set(['actorId', 'roomId', 'phaseId', 'charges', 'sourceId']), 'offerRefusals');
    if (!nonEmptyStr(e.actorId) || !nonEmptyStr(e.roomId) || !nonEmptyStr(e.phaseId)
      || !safeBoundedInt(e.charges, 1, 10) || !ITEMS.has(e.sourceId)) {
      fail('Invalid ritual blessing offerRefusal entry');
    }
  }
  for (const e of store.healthShields) {
    validateEntryKeys(e, new Set(['actorId', 'sourceId']), 'healthShields');
    if (!nonEmptyStr(e.actorId) || !ITEMS.has(e.sourceId)) {
      fail('Invalid ritual blessing healthShield entry');
    }
  }

  return true;
}

function pack(rt) {
  if (!rt?.state) fail('Runtime state is unavailable');
  const current = rt.state[STORE_KEY];
  if (current === undefined) return emptyStore();
  validateState(current);
  return clone(current);
}

function unpack(rt, data, opts = {}) {
  if (!rt?.state) fail('Runtime state is unavailable');
  const suppressConsequences = Boolean(opts?.suppressConsequences);
  if (data === undefined) {
    rt.state[STORE_KEY] = emptyStore();
    return rt.state[STORE_KEY];
  }
  validateState(data);
  const restored = clone(data);
  rt.state[STORE_KEY] = restored;
  if (rt.state.lifecycle === 'RUNNING') {
    if (suppressConsequences) {
      pruneStore(rt, restored);
    } else {
      tick(rt);
    }
  }
  return rt.state[STORE_KEY];
}

function redactEvent(event, viewerId) {
  if (!event || event.type !== 'ritual-blessing-item-used') return event;
  if (event.actor === viewerId) return event;
  const copy = { ...event };
  for (const secretKey of ['safeAnchor', 'hiddenItemAnchor', 'visitedNodes', 'monsterNodes', 'deadClue', 'watchmanId', 'reveal']) {
    delete copy[secretKey];
  }
  return copy;
}

function publicSummary(rt, viewerId = null) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || rt.state.lifecycle !== 'RUNNING') {
    return {
      lureAnchor: null,
      noiseMasked: false,
      identityProtected: false,
      capacityBonus: 0,
      durationMultiplier: 1,
      offerRefusalArmed: false,
      serviceAssistArmed: false,
      safeThresholds: [],
      unlockedDoors: [],
      truthWardActive: false,
      reveals: []
    };
  }
  const now = rt.now();
  const safeThresholds = [...new Set(activePhaseAndTime(s.safeThresholds, rt, now).map(x => x.anchorId))];
  const unlockedDoors = [...new Set(activePhase(s.doorUnlocks, rt).map(x => x.anchorId))];
  const truthWardActive = activeTime(s.truthWards, now).some(x => x.roomId === rt.state.roomId);
  const reveals = viewerId
    ? activeTime(s.reveals, now).filter(x => x.viewerId === viewerId).map(x => clone(x))
    : [];

  return {
    lureAnchor: activeLureAnchor(rt),
    noiseMasked: viewerId ? isNoiseMasked(rt, viewerId) : false,
    identityProtected: viewerId ? isIdentityProtected(rt, viewerId) : false,
    capacityBonus: viewerId ? capacityBonus(rt, viewerId) : 0,
    durationMultiplier: viewerId ? durationMultiplier(rt, viewerId) : 1,
    offerRefusalArmed: viewerId ? activePhase(s.offerRefusals, rt).some(x => x.actorId === viewerId && x.charges > 0) : false,
    serviceAssistArmed: viewerId ? activePhase(s.serviceAssists, rt).some(x => x.helperId === viewerId) : false,
    safeThresholds,
    unlockedDoors,
    truthWardActive,
    reveals
  };
}

module.exports = {
  STORE_KEY,
  DATA,
  ITEMS,
  itemDefinitions,
  instanceIds,
  ensure,
  reset,
  tick,
  canCross,
  canTarget,
  activeLureAnchor,
  consumeHealthBlock,
  consumeSanityMitigation,
  useItem,
  use: useItem,
  pack,
  unpack,
  publicSummary,
  snapshot: publicSummary,
  validateState,
  onMove,
  isNoiseMasked,
  blocksFakeView,
  blocksFakeNoise,
  blocksGarbledMessage,
  capacityBonus,
  durationMultiplier,
  isDoorUnlocked,
  isIdentityProtected,
  consumeServiceHelp,
  consumeOfferRefusal,
  redactEvent
};
