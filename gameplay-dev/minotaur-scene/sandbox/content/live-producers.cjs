'use strict';

// Wave 7 Live Sandbox Producers: clean, typed, rollback-safe server-side producers
// exposed through top-level ContentRuntime.command(cmd) without mutating World.DEV_COMMANDS.

const C = require('./catalog.cjs');
const World = require('./world-runtime.cjs');
const OccultAstral = require('./occult-astral-items.cjs');
const ScienceFringe = require('./science-fringe-items.cjs');
const CommunityEveryday = require('./community-everyday-items.cjs');
const ProfessionWave6a = require('./profession-wave6a.cjs');
const ProfessionWave6b = require('./profession-wave6b.cjs');

const COMMANDS = Object.freeze(['director-record', 'grapple', 'curse-grab', 'shop-tx']);
const DIRECTOR_TARGETS = Object.freeze(['scienceFringe', 'communityEveryday', 'wave6aSubject', 'wave6bCue', 'occultAstralSlot']);
const FORBIDDEN_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const MAX_DEPTH = 8;
const CURSE_GRAB_DURATION_MS = 15000;
const MAX_SHOP_PRICE = 10000;

const SCIENCE_DIRECTOR_KINDS = new Set(['object', 'claim', 'message', 'clue', 'event', 'answer', 'statement', 'identity', 'decoy']);
const SCIENCE_IDENTITIES = new Set(['genuine', 'traitor', 'copy']);
const COMMUNITY_DIRECTOR_KINDS = new Set(['decoy', 'view', 'weakness', 'clue', 'traitor', 'lock', 'mirror', 'core', 'machine']);
const LOCK_KINDS = new Set(['door', 'path']);
const WAVE6A_SUBJECT_KINDS = new Set(['clue', 'item', 'noise']);
const WAVE6B_CUE_KINDS = new Set(['view', 'noise', 'clue']);
const BARGAIN_OUTCOMES = new Set(['safe-passage', 'clue']);

const fail = msg => { throw new Error(msg); };
const clone = value => JSON.parse(JSON.stringify(value));
const isPlainObject = value => value !== null && typeof value === 'object' && !Array.isArray(value)
  && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);

function owns(type) {
  return typeof type === 'string' && COMMANDS.includes(type);
}

function assertSafeTree(value, depth = 0) {
  if (depth > MAX_DEPTH) fail('Payload nesting limit exceeded');
  if (value === null || typeof value === 'boolean' || typeof value === 'string') return;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) fail('Non-finite payload number');
    return;
  }
  if (Array.isArray(value)) {
    if (value.length > 64) fail('Payload list limit exceeded');
    for (const item of value) assertSafeTree(item, depth + 1);
    return;
  }
  if (!isPlainObject(value)) fail('Payload must be a plain object');
  if (Object.getOwnPropertySymbols(value).length > 0) fail('Forbidden payload symbol');
  for (const key of Object.getOwnPropertyNames(value)) {
    if (FORBIDDEN_KEYS.has(key)) fail(`Forbidden payload key: ${key}`);
    assertSafeTree(value[key], depth + 1);
  }
}

function assertExactKeys(obj, required, optional = []) {
  if (!isPlainObject(obj)) fail('Invalid payload shape');
  const allowed = new Set([...required, ...optional]);
  const keys = Object.getOwnPropertyNames(obj);
  for (const key of keys) {
    if (FORBIDDEN_KEYS.has(key)) fail(`Forbidden payload key: ${key}`);
    if (!allowed.has(key)) fail(`Unexpected payload field: ${key}`);
  }
  for (const key of required) {
    if (!Object.prototype.hasOwnProperty.call(obj, key)) fail(`Missing payload field: ${key}`);
  }
}

function assertText(value, label, max = 120) {
  if (typeof value !== 'string' || value.length < 1 || value.length > max) fail(`Invalid ${label}`);
}

function assertRole(value, label) {
  if (typeof value !== 'string' || !C.roles.includes(value)) fail(`Invalid ${label}`);
}

function assertBool(value, label) {
  if (typeof value !== 'boolean') fail(`Invalid ${label}`);
}

function validateScienceFringeRecord(data) {
  if (!isPlainObject(data) || !SCIENCE_DIRECTOR_KINDS.has(data.kind)) fail('Invalid scienceFringe Director record kind');
  switch (data.kind) {
    case 'object':
    case 'claim':
    case 'message':
      assertExactKeys(data, ['kind', 'recordId', 'text', 'real']);
      assertText(data.recordId, 'recordId', 128);
      assertText(data.text, 'text', 280);
      assertBool(data.real, 'real');
      return;
    case 'clue':
    case 'event':
    case 'answer':
    case 'statement':
      assertExactKeys(data, ['kind', 'recordId', 'text']);
      assertText(data.recordId, 'recordId', 128);
      assertText(data.text, 'text', 280);
      return;
    case 'identity':
      assertExactKeys(data, ['kind', 'recordId', 'identity']);
      assertText(data.recordId, 'recordId', 128);
      if (!SCIENCE_IDENTITIES.has(data.identity)) fail('Invalid identity');
      return;
    case 'decoy':
      assertExactKeys(data, ['kind', 'recordId', 'real'], ['nodeRole']);
      assertText(data.recordId, 'recordId', 128);
      assertBool(data.real, 'real');
      if (data.nodeRole !== undefined && data.nodeRole !== null) assertRole(data.nodeRole, 'nodeRole');
      return;
  }
}

function validateCommunityEverydayRecord(data) {
  if (!isPlainObject(data) || !COMMUNITY_DIRECTOR_KINDS.has(data.kind)) fail('Invalid communityEveryday Director record kind');
  switch (data.kind) {
    case 'decoy':
      assertExactKeys(data, ['kind', 'recordId', 'real', 'nodeRole']);
      assertText(data.recordId, 'recordId', 128);
      assertBool(data.real, 'real');
      if (data.nodeRole !== null) assertRole(data.nodeRole, 'nodeRole');
      return;
    case 'view':
      assertExactKeys(data, ['kind', 'recordId', 'text', 'real']);
      assertText(data.recordId, 'recordId', 128);
      assertText(data.text, 'text', 280);
      assertBool(data.real, 'real');
      return;
    case 'weakness':
    case 'clue':
      assertExactKeys(data, ['kind', 'recordId', 'text']);
      assertText(data.recordId, 'recordId', 128);
      assertText(data.text, 'text', 280);
      return;
    case 'traitor':
      assertExactKeys(data, ['kind', 'recordId']);
      assertText(data.recordId, 'recordId', 128);
      return;
    case 'lock':
      assertExactKeys(data, ['kind', 'recordId', 'lockKind']);
      assertRole(data.recordId, 'recordId');
      if (!LOCK_KINDS.has(data.lockKind)) fail('Invalid lockKind');
      return;
    case 'mirror':
      assertExactKeys(data, ['kind', 'recordId', 'text']);
      assertRole(data.recordId, 'recordId');
      assertText(data.text, 'text', 280);
      return;
    case 'core':
      assertExactKeys(data, ['kind', 'recordId', 'nodeRole']);
      assertText(data.recordId, 'recordId', 128);
      assertRole(data.nodeRole, 'nodeRole');
      return;
    case 'machine':
      assertExactKeys(data, ['kind', 'recordId', 'real', 'nodeRole']);
      assertText(data.recordId, 'recordId', 128);
      assertBool(data.real, 'real');
      assertRole(data.nodeRole, 'nodeRole');
      return;
  }
}

function validateWave6aSubjectRecord(data) {
  assertExactKeys(data, ['subjectId', 'kind', 'real'], ['nodeRole']);
  assertText(data.subjectId, 'subjectId', 120);
  if (!WAVE6A_SUBJECT_KINDS.has(data.kind)) fail('Invalid test subject kind');
  assertBool(data.real, 'real');
  if (data.nodeRole !== undefined && data.nodeRole !== null) assertRole(data.nodeRole, 'nodeRole');
}

function validateWave6bCueRecord(data) {
  assertExactKeys(data, ['cueId', 'cueKind', 'fake', 'nodeRole'], ['text']);
  assertText(data.cueId, 'cueId', 120);
  if (!WAVE6B_CUE_KINDS.has(data.cueKind)) fail('Invalid director cueKind');
  assertBool(data.fake, 'fake');
  assertRole(data.nodeRole, 'nodeRole');
  if (data.text !== undefined) {
    assertText(data.text, 'text', 160);
    if (!data.text.trim().length) fail('Invalid text');
  }
}

function validateOccultAstralSlotRecord(data) {
  assertExactKeys(data, ['slotId'], ['answer', 'outcome', 'twisted']);
  assertText(data.slotId, 'slotId', 120);
  if (data.answer !== undefined) assertText(data.answer, 'answer', 200);
  if (data.outcome !== undefined && !BARGAIN_OUTCOMES.has(data.outcome)) fail('Invalid slot outcome');
  if (data.twisted !== undefined) assertBool(data.twisted, 'twisted');
}

function validatePayload(type, payload) {
  if (!owns(type)) fail('Unknown live producer command');
  assertSafeTree(payload);
  if (!isPlainObject(payload)) fail('Invalid payload shape');

  switch (type) {
    case 'director-record': {
      assertExactKeys(payload, ['target', 'data']);
      if (!DIRECTOR_TARGETS.includes(payload.target)) fail('Invalid Director target');
      if (!isPlainObject(payload.data)) fail('Invalid Director record data');
      switch (payload.target) {
        case 'scienceFringe': validateScienceFringeRecord(payload.data); break;
        case 'communityEveryday': validateCommunityEverydayRecord(payload.data); break;
        case 'wave6aSubject': validateWave6aSubjectRecord(payload.data); break;
        case 'wave6bCue': validateWave6bCueRecord(payload.data); break;
        case 'occultAstralSlot': validateOccultAstralSlotRecord(payload.data); break;
      }
      return true;
    }
    case 'grapple':
    case 'curse-grab':
      assertExactKeys(payload, ['monsterId']);
      assertText(payload.monsterId, 'monsterId', 100);
      return true;
    case 'shop-tx': {
      if (payload.action === 'buy') {
        assertExactKeys(payload, ['action', 'price'], ['itemId']);
        if (!Number.isSafeInteger(payload.price) || payload.price < 1 || payload.price > MAX_SHOP_PRICE) fail('Invalid shop price');
        if (payload.itemId !== undefined) assertText(payload.itemId, 'itemId', 100);
        return true;
      }
      if (payload.action === 'pawn') {
        assertExactKeys(payload, ['action', 'itemId']);
        assertText(payload.itemId, 'itemId', 100);
        return true;
      }
      fail('Invalid shop transaction action');
    }
  }
}

// ---- Rollback helpers ---------------------------------------------------------------

function restoreInPlace(target, snap) {
  for (const key of Object.keys(target)) {
    if (!Object.prototype.hasOwnProperty.call(snap, key)) delete target[key];
  }
  for (const [key, value] of Object.entries(snap)) {
    if (FORBIDDEN_KEYS.has(key)) continue;
    if (isPlainObject(target[key]) && isPlainObject(value)) {
      restoreInPlace(target[key], value);
    } else {
      target[key] = value;
    }
  }
}

function snapEvents(rt) {
  const events = Array.isArray(rt.state.events) ? rt.state.events : null;
  if (!events) return () => {};
  const copy = events.slice();
  return () => {
    if (events[0] === copy[0]) events.splice(copy.length);
    else events.splice(0, events.length, ...copy);
  };
}

function snapStoreKey(rt, key) {
  const had = Object.prototype.hasOwnProperty.call(rt.state, key);
  const old = had ? clone(rt.state[key]) : undefined;
  return () => {
    if (had) rt.state[key] = old;
    else delete rt.state[key];
  };
}

function atomic(rt, storeKeys, fn, { players = false, items = false, objective = false } = {}) {
  const undo = [snapEvents(rt), ...storeKeys.map(k => snapStoreKey(rt, k))];
  if (players && rt.state.players) {
    const oldPlayers = clone(rt.state.players);
    undo.push(() => restoreInPlace(rt.state.players, oldPlayers));
  }
  if (items && rt.state.items) {
    const oldItems = clone(rt.state.items);
    undo.push(() => restoreInPlace(rt.state.items, oldItems));
  }
  if (objective && rt.state.objective) {
    const oldObjective = clone(rt.state.objective);
    undo.push(() => restoreInPlace(rt.state.objective, oldObjective));
  }
  try {
    return fn();
  } catch (err) {
    for (let i = undo.length - 1; i >= 0; i--) undo[i]();
    throw err;
  }
}

function requireRunning(rt) {
  if (!rt?.state || rt.state.lifecycle !== 'RUNNING') fail('Scenario is not running');
}

// ---- Live producers -----------------------------------------------------------------

function directorRecord(rt, actorId, payload) {
  validatePayload('director-record', payload);
  requireRunning(rt);
  rt.player(actorId);
  const data = clone(payload.data);
  const storeKeyByTarget = {
    scienceFringe: ScienceFringe.STORE_KEY,
    communityEveryday: CommunityEveryday.STORE_KEY,
    wave6aSubject: ProfessionWave6a.STORE_KEY,
    wave6bCue: ProfessionWave6b.STORE_KEY,
    occultAstralSlot: OccultAstral.STORE_KEY
  };
  return atomic(rt, [storeKeyByTarget[payload.target]], () => {
    let kind;
    let recordId;
    switch (payload.target) {
      case 'scienceFringe':
        ScienceFringe.recordDirector(rt, data);
        kind = data.kind;
        recordId = data.recordId;
        break;
      case 'communityEveryday':
        CommunityEveryday.recordDirector(rt, data);
        kind = data.kind;
        recordId = data.recordId;
        break;
      case 'wave6aSubject':
        ProfessionWave6a.recordTestSubject(rt, data);
        kind = data.kind;
        recordId = data.subjectId;
        break;
      case 'wave6bCue':
        ProfessionWave6b.recordDirectorCue(rt, data);
        kind = data.cueKind;
        recordId = data.cueId;
        break;
      case 'occultAstralSlot':
        OccultAstral.answerSlot(rt, data);
        kind = 'slot-answer';
        recordId = data.slotId;
        break;
    }
    // Public event intentionally omits all secret fields (text, real, fake, truthful, identity, answer, outcome, twisted).
    rt.event('dev-director-recorded', actorId, { target: payload.target, kind, recordId, simulated: true });
    return { target: payload.target, kind, recordId };
  });
}

function grapple(rt, actorId, payload) {
  validatePayload('grapple', payload);
  requireRunning(rt);
  rt.actionPlayer(actorId);
  const { monsterId } = payload;
  if (!Object.prototype.hasOwnProperty.call(rt.state.monsters || {}, monsterId)) fail('Unknown monster');

  return atomic(rt, [OccultAstral.STORE_KEY, ProfessionWave6a.STORE_KEY], () => {
    if (OccultAstral.consumeGrappleBreak(rt, actorId)) {
      rt.event('dev-grapple-broken', actorId, { monsterId, source: 'occult-astral', simulated: true });
      return { monsterId, broken: true, source: 'occult-astral' };
    }
    const pt = ProfessionWave6a.onMonsterGrapple(rt, actorId, monsterId);
    if (pt?.broken) {
      rt.event('dev-grapple-broken', actorId, { monsterId, source: 'profession-wave6a', simulated: true });
      return { monsterId, broken: true, source: 'profession-wave6a' };
    }
    rt.cancel(actorId);
    rt.event('dev-grapple', actorId, { monsterId, broken: false, simulated: true });
    return { monsterId, broken: false, source: null };
  }, { objective: true });
}

function curseGrab(rt, actorId, payload, { incomingId, onCommitted } = {}) {
  validatePayload('curse-grab', payload);
  requireRunning(rt);
  rt.actionPlayer(actorId);
  const { monsterId } = payload;
  if (!Object.prototype.hasOwnProperty.call(rt.state.monsters || {}, monsterId)) fail('Unknown monster');

  const occultResult = atomic(rt, [OccultAstral.STORE_KEY], () => {
    const blocked = OccultAstral.consumeCurseBlock(rt, actorId);
    if (!blocked) return null;
    rt.event('dev-curse-grab-blocked', actorId, { monsterId, source: 'occult-astral', simulated: true });
    return { monsterId, blocked: true, source: 'occult-astral' };
  }, { items: true });
  if (occultResult) {
    onCommitted?.();
    return occultResult;
  }

  const stimulus = World.stimulus(
    rt,
    actorId,
    'apply-status',
    { subjectType: 'player', subjectId: actorId, type: 'curse', durationMs: CURSE_GRAB_DURATION_MS },
    { incomingId, onCommitted }
  );
  if (stimulus.applied === false) {
    const source = stimulus.protectedBy || stimulus.reason || 'world';
    rt.event('dev-curse-grab-blocked', actorId, { monsterId, source, simulated: true });
    return { monsterId, blocked: true, source, stimulus };
  }
  rt.event('dev-curse-grab', actorId, { monsterId, applied: true, durationMs: CURSE_GRAB_DURATION_MS, simulated: true });
  return { monsterId, blocked: false, applied: true, stimulus };
}

function shopTx(rt, actorId, payload) {
  validatePayload('shop-tx', payload);
  requireRunning(rt);
  const actor = rt.actionPlayer(actorId);

  if (payload.action === 'buy') {
    const quote = ProfessionWave6a.modifyShopPrice(rt, actorId, payload.price);
    const currentCoins = Number.isFinite(actor.coins) ? actor.coins : 0;
    if (currentCoins < quote.price) fail('Insufficient coins for shop purchase');
    return atomic(rt, [ProfessionWave6a.STORE_KEY], () => {
      const purchase = ProfessionWave6a.onShopPurchase(rt, actorId, payload.price);
      actor.coins = currentCoins - purchase.price;
      const itemId = payload.itemId ?? null;
      rt.event('dev-shop-purchase', actorId, {
        itemId,
        basePrice: payload.price,
        discount: purchase.discount,
        price: purchase.price,
        coins: actor.coins,
        discountApplied: purchase.discountApplied,
        simulated: true
      });
      return { action: 'buy', itemId, ...purchase, coins: actor.coins };
    }, { players: true });
  }

  return atomic(rt, [ProfessionWave6b.STORE_KEY], () => {
    const pawned = ProfessionWave6b.pawnSpentItem(rt, actorId, payload.itemId);
    const currentCoins = Number.isFinite(actor.coins) ? actor.coins : 0;
    actor.coins = currentCoins + pawned.coins;
    rt.event('dev-shop-pawn', actorId, {
      itemId: payload.itemId,
      coins: pawned.coins,
      totalCoins: actor.coins,
      simulated: true
    });
    return { action: 'pawn', itemId: payload.itemId, coinsEarned: pawned.coins, coins: actor.coins };
  }, { players: true });
}

function execute(rt, actorId, type, payload, options = {}) {
  switch (type) {
    case 'director-record': return directorRecord(rt, actorId, payload);
    case 'grapple': return grapple(rt, actorId, payload);
    case 'curse-grab': return curseGrab(rt, actorId, payload, options);
    case 'shop-tx': return shopTx(rt, actorId, payload);
    default: fail('Unknown live producer command');
  }
}

module.exports = {
  COMMANDS,
  DIRECTOR_TARGETS,
  owns,
  validatePayload,
  directorRecord,
  grapple,
  curseGrab,
  shopTx,
  execute
};
