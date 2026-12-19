'use strict';

// Content Lab Wave 5A: 24 source-grounded occult & astral items (isolated module, no JSON sidecar).
// Every row is copied from full-roster.json / "Item Buff Table and Profession Passives.md".
// Anything the source leaves undefined is listed in the row's blockedClauses and NOT invented.
// Private intel (readings, reveals, Director answers) never enters the event log: it lives in the
// store and reaches only its owner through publicSummary(rt, viewerId). Director-answered clauses
// ("the Director answers truthfully") are modelled as slots the Director fills via answerSlot().

// Lazy catalog lookup avoids circular require when catalog.cjs loads this module.
const { currentPhaseId } = require('./phase-identity.cjs');

const STORE_KEY = 'occultAstralItems';
const VERSION = 'haunt-occult-astral-items/1';
const SRC = 'gameplay-dev/full-roster-20261121/Item Buff Table and Profession Passives.md';
const MAX_ENTRIES = 64;
const MAX_ANSWER = 200;
const BEADS_WINDOW_MS = 10000;
const BEADS_GAIN = 10;
const BEADS_MAX_CATCHUP = 10;
const REVEAL_MS = 8000; // source: "8–10s"; the lower bound is used (see blockedClauses)
const RULER_GROUP_MS = 10000; // source D109: "shows the monster's next node to the whole group for 10s"
const RULER_DAMAGE = 30; // source D109: "a hit on a fake/decoy deals 30"
const MOON_PHASES = Object.freeze(['new', 'waxing', 'full', 'waning']);
const LIE_TYPES = new Set(['fake-view', 'fake-noise', 'garbled-director-message']);
const SMOKE_TYPES = ['fog', 'fake-view'];
const STEADY_TYPES = new Set(['fear', 'panic']);
const FORBIDDEN_KEYS = new Set(['__proto__', 'prototype', 'constructor']);

const row = (id, name, line, sourceStatus, uses, cooldownMs, sanityCost, operation, targets, effectText, blockedClauses, extra = {}) =>
  Object.freeze({ id, name, status: 'DRAFT', sourceStatus, source: Object.freeze({ file: SRC, line }), uses, cooldownMs, sanityCost, operation, targets: Object.freeze(targets), target: targets[0], effectText, blockedClauses: Object.freeze(blockedClauses), ...extra });

const DATA = Object.freeze({
  version: VERSION,
  items: Object.freeze([
    row('D44', 'Testimony Mic', 101, 'DRAFT proposal', 2, 20000, 15, 'testimony_expose_lie', ['room'],
      'Speak one true statement into the mic: reveal one lie, fake noise, or false Director message.',
      ['"Fake teammate" (counter target) has no entity in the baseline runtime; only fake-view / fake-noise / garbled-director-message statuses can be exposed.']),
    row('D54', 'Family History Chart', 111, 'DRAFT proposal', 1, 15000, 10, 'chart_visited_rooms', ['room'],
      'Unroll the chart over a table: show which rooms the monster visited and one clue left by the dead.',
      ['"One clue left by the dead" is built from fallen players and tracked trails only; no other dead-clue source exists in state.']),
    row('D69', 'Torah Pointer (Yad)', 126, 'DRAFT proposal', 1, 0, 10, 'pointer_true_door', ['doors:<anchor>:<anchor>'],
      'Point at two clues or two doors: reveal which one is true, once per haunt — reading only, never a weapon.',
      ['Two-clue form has no clue entity in state; only door pairs are supported.', '"True door" is derived from active fake-view anchor statuses; an indeterminate verdict is returned when both or neither are false.']),
    row('D71', 'Mala Prayer Beads', 128, 'KEPT; SPECIFIC HAUNT ASSIGNMENT OPEN', 1, 0, 0, 'beads_calm_counting', ['self'],
      'Count the beads while walking calmly: restore +10 Sanity per 10s while walking (stops if you run or are chased); also the Buddhist necklace (standardized +20 max Sanity, first scare −50% sanity).',
      ['Source lists uses as "Passive while counting"; one activation use starts the passive count.', 'Running is not observable in state: only a walk (onMove) inside the window and not being targeted count as calm.', '+20 max Sanity needs a max-sanity consumer: exposed through maxSanityBonus(), never written onto player.sanity.', 'Specific haunt assignment is OPEN in source.'],
      { durationMs: BEADS_WINDOW_MS }),
    row('D85', 'I Ching Coins', 142, 'DRAFT proposal', 1, 0, 10, 'ask_director_yes_no', ['self'],
      'Cast the coins and ask the Director one yes/no question — answered truthfully, once per haunt.',
      ['Truthfulness is Director policy; the module only enforces a yes/no answer shape.', 'Question wording is delivered to the Director out-of-band; the module stores the pending slot.'],
      { slotKind: 'yes-no', audience: 'actor' }),
    row('D97', 'Mask Token', 154, 'DRAFT proposal', 1, 0, 15, 'ask_director_question', ['self'],
      'Wear the mask and speak as an ancestor, once per haunt — the Director must answer one question truthfully.',
      ['Truthfulness is Director policy; question wording is delivered out-of-band.'],
      { slotKind: 'question', audience: 'actor' }),
    row('D98', 'Smoke Bundle', 155, 'DRAFT proposal', 2, 15000, 10, 'smoke_sweep_overlay', ['anchor:self'],
      'Burn the herbs and sweep the smoke over one anchor — fog and false overlays are swept off it, showing the true overlay.',
      ['Sweeping is a per-viewer reading (exposedOverlayTypes); the shared fog/fake-view statuses are never mutated.']),
    row('D99', 'Root Charm', 156, 'DRAFT proposal', 2, 20000, 10, 'root_strength_burst', ['self', 'anchor:<id>'],
      'The root gives one burst of strength — break a grapple, or push through one blocked anchor.',
      ['No grapple or blocked-anchor state exists in the baseline runtime: the item arms a one-shot token consumed by the grapple/move owner (consumeGrappleBreak / consumePushThrough).']),
    row('D101', 'Flat Map', 158, 'DRAFT proposal', 1, 30000, 10, 'flat_map_dead_zone', ['anchor:self'],
      'Unroll the flat disc map — it shows the house as a disc, and the map\'s edge is a dead zone the monster cannot cross for one phase.',
      ['Which anchor is the map\'s edge is undefined in source: the caster\'s own anchor is used.', 'D101+D102+D105 set note is an open lock in source.', 'Monster cannot cross = cannot enter the dead-zone anchor; leaving stays legal.']),
    row('D104', 'Level Water Bottle', 161, 'DRAFT proposal', 2, 15000, 10, 'level_water_pour', ['anchor:self'],
      'Pour level water on an anchor — if the surface stays level the room is real; if it ripples, a fake overlay is exposed.',
      ['Liquid form (C4 §4 blessing liquid: +30 Health / +20 Sanity / clear one curse) is an open lock in source and is not implemented.']),
    row('D108', 'NASA Photo Doubt Stamp', 165, 'DRAFT proposal', 2, 15000, 10, 'stamp_check_proof', ['evidence:<id>'],
      'Stamp one captured photo or proof piece — the stamp proves whether it is real or a fake overlay.',
      ['No photo/proof entity exists in the baseline runtime: the piece is a caller-supplied evidence id and the real/fake verdict is supplied by the Director.'],
      { slotKind: 'stamp', audience: 'actor' }),
    row('D109', 'Horizon Ruler', 166, 'USER-LOCKED effect; remaining fields DRAFT', 2, 15000, 10, 'ruler_straight_edge', ['anchor:self', 'monster:<id>'],
      'Hold up the ruler — a straight horizon line exposes a fake wall or false room shape in front of you. Swung melee use: every hit measures the monster — the Director shows the monster\'s next node to the whole group for 10s; a hit on a fake/decoy deals 30 and the fake dissolves.',
      ['Hold-up reveal is flagged in source as a genuine guess (no rated-v2 row).', 'No decoy entity exists in the baseline runtime: monsters with kind "decoy"/"fake" (or fake:true) are treated as fakes and removed.', 'The module does not deal damage to real monsters (no monster health in state); "every hit" measures at the actor\'s own anchor.'],
      { durationMs: RULER_GROUP_MS }),
    row('D111', 'Baphomet Sigil', 168, 'DRAFT proposal', 2, 10000, 15, 'sigil_claim_room', ['anchor:self'],
      'Mark one room as claimed — monsters outside cannot enter it for one phase, but a monster already inside it gains +1 tier while the sigil holds (double-edged).',
      ['Monster tier is not modelled in the baseline runtime: the +1 tier is exposed through monsterTierBonus() for the consumer.', 'Pentagram / Baphomet / Leviathan Cross ward-family note is an open lock in source.']),
    row('D112', 'Inverted Cross Token', 169, 'DRAFT proposal', 2, 30000, 20, 'inverted_cross_banish', ['monster:<id>'],
      'Turn the symbol upside down to push a spirit out of a room — banishes weak spirits, pushes a stronger monster back one node.',
      ['"Weak spirit" is not defined in source: monsters with kind "spirit" are banished (removed), every other monster is pushed back one node.']),
    row('D113', 'Black Candle', 170, 'DRAFT proposal', 2, 15000, 10, 'candle_flame_reveal', ['self'],
      'Light the candle — its flame bends toward the real monster\'s room and burns down over one phase.',
      ['Audience is not stated in source: the flame is private to the caster.', 'Burn-down is presentational; the reveal simply ends with the phase.']),
    row('D115', 'Book of Rebellion', 172, 'DRAFT proposal', 1, 0, 10, 'book_reveal_genre', ['self'],
      'Read the book — it reveals the haunt\'s true genre, once per haunt.',
      ['The haunt genre is not a field in state (scenarios carry only an id and title): the Director supplies it through the slot.'],
      { slotKind: 'genre', audience: 'actor' }),
    row('D117', 'Pentagram Pendant', 174, 'DRAFT proposal', 2, 10000, 10, 'pendant_curse_block', ['self'],
      'The pendant blocks one curse grab, then burns out and is spent.',
      ['Source lists 2 uses yet burns out when it triggers: each use arms one block, the item is spent on trigger.', 'Necklace form (C4 §3 standard necklace effect) is an open lock in source and is not implemented.']),
    row('D118', 'Altar Chalice', 175, 'DRAFT proposal', 2, 30000, 20, 'chalice_bargain', ['monster:<id>'],
      'Offer the chalice to a monster or trickster — safe passage or one clue, but the Director may twist the bargain and you pay the cost either way.',
      ['The Director chooses safe passage or clue (and any twist) through answerSlot(); the cost is paid at offer time regardless.', 'Safe passage = the offered monster cannot target the offerer for the phase.', 'Liquid form (Altar Chalice Wine / Black Water, C4 §4 standard effect) is an open lock in source and is not implemented.'],
      { slotKind: 'bargain', audience: 'actor' }),
    row('D119', 'Serpent Token', 176, 'DRAFT proposal', 1, 0, 20, 'serpent_priced_question', ['self'],
      'Ask the serpent one question — the Director answers truthfully, but the knowledge costs 20 Sanity and the question is spent for the haunt.',
      ['Truthfulness is Director policy; question wording is delivered out-of-band.'],
      { slotKind: 'question', audience: 'actor' }),
    row('D120', 'Individualist Creed Card', 177, 'DRAFT proposal', 2, 15000, 10, 'creed_steady_self', ['self'],
      'Stand on your own — clear one fear/panic effect on yourself and gain +1 Knowledge for one phase.',
      ['The Knowledge stat has no consumer in the baseline runtime: the +1 is exposed through knowledgeBonus().', 'Clearing is optional: the Knowledge buff applies even when no fear/panic effect is active.'],
      { knowledgeBonus: 1 }),
    row('D121', 'Zodiac Wheel', 178, 'DRAFT proposal', 2, 15000, 10, 'zodiac_hunt_target', ['self'],
      'Spin the wheel and the Director names which player the monster will hunt next.',
      ['Reveal duration is "8–10s" in source: 8s (lower bound) is used.', 'No "hunt next" field exists: the monster\'s current targetId is reported (null when none).', 'Audience is not stated in source: the reveal is private to the caster.'],
      { durationMs: REVEAL_MS }),
    row('D122', 'Birth Chart', 179, 'DRAFT proposal', 2, 15000, 10, 'birth_chart_trait', ['player:<id>'],
      'The chart shows one player\'s hidden trait to the whole group — true or false, as the Director chooses.',
      ['Player traits are not a field in state: the Director supplies the (true or false) trait text through the slot; the module never marks it true or false.'],
      { slotKind: 'trait', audience: 'group' }),
    row('D123', 'Crystal Ball', 180, 'DRAFT proposal', 2, 15000, 10, 'crystal_ball_node', ['self'],
      'Gaze into the ball and see the monster\'s current node on the map for 8–10s.',
      ['Reveal duration is "8–10s" in source: 8s (lower bound) is used.', 'Audience is not stated in source: the reveal is private to the caster.'],
      { durationMs: REVEAL_MS }),
    row('D124', 'Moon Phase Token', 181, 'DRAFT proposal', 1, 0, 15, 'moon_phase_set', ['moon:<phase>'],
      'Set the haunt\'s moon phase for one round, changing which monster powers are strong that round.',
      ['Source says the power shift is undefined (open lock): the module only records the phase for the round (moonPhase()) — the monster-power table belongs to the consumer.', 'The phase vocabulary is not listed in source: the four conventional phases new/waxing/full/waning are accepted.'])
  ])
});

const ITEMS = new Map(DATA.items.map(r => [r.id, r]));

// store lists -> which operations may legitimately own an entry
const STORE_LISTS = Object.freeze(['readings', 'reveals', 'candles', 'blocks', 'shields', 'beads', 'slots', 'passages', 'tokens', 'knowledge', 'moons']);
const LISTS_OF = Object.freeze({
  testimony_expose_lie: ['readings'], chart_visited_rooms: ['readings'], pointer_true_door: ['readings'], smoke_sweep_overlay: ['readings'],
  level_water_pour: ['readings'], ruler_straight_edge: ['readings', 'reveals'], crystal_ball_node: ['reveals'], zodiac_hunt_target: ['reveals'],
  candle_flame_reveal: ['candles'], flat_map_dead_zone: ['blocks'], sigil_claim_room: ['blocks'], pendant_curse_block: ['shields'],
  beads_calm_counting: ['beads'], ask_director_yes_no: ['slots'], ask_director_question: ['slots'], stamp_check_proof: ['slots'],
  book_reveal_genre: ['slots'], birth_chart_trait: ['slots'], chalice_bargain: ['slots', 'passages'], serpent_priced_question: ['slots'],
  root_strength_burst: ['tokens'], creed_steady_self: ['knowledge'], moon_phase_set: ['moons']
});
const READING_SOURCE = Object.freeze({ lie: 'D44', history: 'D54', 'door-pair': 'D69', smoke: 'D98', level: 'D104', ruler: 'D109' });
const REVEAL_SOURCE = Object.freeze({ 'monster-node': 'D123', 'hunt-target': 'D121', 'next-node': 'D109' });
const BLOCK_SOURCE = Object.freeze({ 'dead-zone': 'D101', claimed: 'D111' });
const SECRET_EVENT_KEYS = ['reading', 'reveal', 'answer', 'slot', 'nodes', 'monsters', 'visitedNodes', 'deadClue', 'verdict', 'lieType', 'nextNode', 'targetId', 'types'];

// ---- tiny helpers ----------------------------------------------------------------

const clone = x => JSON.parse(JSON.stringify(x));
const fail = msg => { throw new Error(msg); };
const safe = n => Number.isSafeInteger(n) && n >= 0;
const plain = x => x !== null && typeof x === 'object' && !Array.isArray(x) && (Object.getPrototypeOf(x) === Object.prototype || Object.getPrototypeOf(x) === null);
const text = (x, max = 128) => typeof x === 'string' && x.length > 0 && x.length <= max;
const pid = x => typeof x === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(x);
const mid = x => typeof x === 'string' && /^[A-Za-z0-9_.:-]{1,64}$/.test(x);
const roles = () => require('./catalog.cjs').roles;
const role = x => roles().includes(x);
const nodeList = x => Array.isArray(x) && x.length <= roles().length && x.every(role) && new Set(x).size === x.length;
const emptyStore = () => ({ ...Object.fromEntries(STORE_LISTS.map(k => [k, []])), seq: 0 });
const monsterList = rt => Object.values(rt.state.monsters || {}).filter(m => m && typeof m === 'object');
const isFake = m => m.kind === 'decoy' || m.kind === 'fake' || m.fake === true;
const realMonsters = rt => monsterList(rt).filter(m => !isFake(m));
const live = rt => (rt?.state?.[STORE_KEY] && rt.state.lifecycle === 'RUNNING' ? rt.state[STORE_KEY] : null);
const scopeOf = rt => ({ roomId: rt.state.roomId, phaseId: currentPhaseId(rt.state) });
const roundOf = rt => rt.state.roundKey || rt.state.id;
const statusLists = rt => [rt.state.worldEffects?.statuses, rt.state.statusCleanseItems?.statuses, rt.state.worldEffectsDev?.externalStatuses].filter(Array.isArray);
const activeStatuses = (rt, now) => statusLists(rt).flat().filter(e => e && (!Number.isFinite(e.expiresAt) || now < e.expiresAt));
const activeTime = (list, now) => (Array.isArray(list) ? list.filter(x => x && Number.isFinite(x.expiresAt) && now < x.expiresAt) : []);
const activePhase = (list, rt) => {
  const { roomId, phaseId } = scopeOf(rt);
  return Array.isArray(list) ? list.filter(x => x && x.roomId === roomId && x.phaseId === phaseId) : [];
};
const restoreInPlace = (target, snap) => { for (const k of Object.keys(target)) delete target[k]; Object.assign(target, snap); };
const isAdjacent = (rt, a, b) => a !== b && Array.isArray(rt.room?.graph?.edges) && rt.room.graph.edges.some(e => Array.isArray(e) && ((e[0] === a && e[1] === b) || (e[0] === b && e[1] === a)));

function itemDefinitions() {
  return DATA.items.map(r => ({
    id: r.id, name: r.name, status: r.status, sourceStatus: r.sourceStatus, uses: r.uses, cooldownMs: r.cooldownMs, cost: r.sanityCost,
    targets: r.targets.slice(), eligibleScenarios: 'any', source: `${r.source.file}:${r.source.line}`, effect: r.effectText, effectKey: r.operation,
    ...(r.durationMs !== undefined ? { durationMs: r.durationMs } : {}), occultAstralEffect: true, blockedClauses: r.blockedClauses.slice()
  }));
}

function instanceIds() {
  return DATA.items.map(r => ({ id: `r2-${r.id.toLowerCase()}-01`, typeId: r.id }));
}

function ensure(rt) {
  if (!rt?.state) fail('Runtime state is unavailable');
  if (!plain(rt.state[STORE_KEY])) rt.state[STORE_KEY] = emptyStore();
  const s = rt.state[STORE_KEY];
  for (const k of STORE_LISTS) if (!Array.isArray(s[k])) s[k] = [];
  if (!safe(s.seq)) s.seq = 0;
  return s;
}

function reset(rt) {
  if (!rt?.state) return;
  rt.state[STORE_KEY] = emptyStore();
}

// ---- Pure read-only query hooks (safe to call from any runtime path) --------------

function activeLureAnchor() { return null; }
function consumeHealthBlock() { return null; }

// D101 dead zone and D111 claimed room: nothing may ENTER the anchor this phase (leaving stays legal).
function canCross(rt, monsterId, fromNode, toNode) {
  const s = live(rt);
  return !s || !activePhase(s.blocks, rt).some(x => x.anchorId === toNode && fromNode !== toNode);
}

// D118 safe passage: the offered monster cannot target the offerer this phase.
function canTarget(rt, monsterId, actorId) {
  const s = live(rt);
  return !s || !activePhase(s.passages, rt).some(x => x.monsterId === monsterId && x.actorId === actorId);
}

function shieldFor(rt, s, actorId) {
  const entry = s.shields.find(x => x.actorId === actorId);
  const item = entry && rt.state.items?.[entry.itemId];
  return entry && item && item.owner === actorId ? entry : null;
}

// D117: a curse grab on the wearer is blocked (read-only; consumeCurseBlock spends it).
function blocksCurseGrab(rt, actorId) {
  const s = live(rt);
  return Boolean(s && shieldFor(rt, s, actorId));
}

function canApplyStatus(rt, { subjectType, subjectId, type } = {}) {
  return !(subjectType === 'player' && type === 'curse' && blocksCurseGrab(rt, subjectId));
}

function consumeCurseBlock(rt, actorId) {
  const s = live(rt);
  const entry = s && shieldFor(rt, s, actorId);
  if (!entry) return null;
  s.shields.splice(s.shields.indexOf(entry), 1);
  const item = rt.state.items[entry.itemId];
  item.uses = 0; // "burns out and is spent"
  item.spent = true;
  rt.event('occult-curse-blocked', actorId, { sourceId: entry.sourceId, itemId: entry.itemId });
  return { blocked: true, sourceId: entry.sourceId };
}

function beadsFor(rt, s, actorId) {
  const entry = s.beads.find(x => x.actorId === actorId);
  const item = entry && rt.state.items?.[entry.itemId];
  return entry && item && item.owner === actorId ? entry : null;
}

// D71 necklace: standardized +20 max Sanity (exposed, not applied to player.sanity).
function maxSanityBonus(rt, actorId) {
  const s = live(rt);
  return s && beadsFor(rt, s, actorId) ? 20 : 0;
}

// D71 necklace: the first scare costs 50% less Sanity (once per activation).
function consumeScareMitigation(rt, actorId, amount) {
  const s = live(rt);
  const b = s && beadsFor(rt, s, actorId);
  if (!b || b.scareSpent || !Number.isFinite(amount) || amount <= 0) return null;
  b.scareSpent = true;
  const kept = Math.ceil(amount / 2);
  try {
    rt.event('occult-scare-halved', actorId, { sourceId: b.sourceId });
  } catch (err) {
    b.scareSpent = false;
    throw err;
  }
  return { mitigated: true, amount: kept, reduced: amount - kept, sourceId: b.sourceId };
}

// D71: record a walk so the next calm window can count.
function onMove(rt, actorId) {
  const s = live(rt);
  const b = s && beadsFor(rt, s, actorId);
  if (!b) return null;
  b.walkedAt = rt.now();
  return { walked: true };
}

function monsterTierBonus(rt, monsterId) {
  const s = live(rt);
  const m = rt.state.monsters?.[monsterId];
  return s && m && activePhase(s.blocks, rt).some(x => x.kind === 'claimed' && x.anchorId === m.nodeRole) ? 1 : 0;
}

function knowledgeBonus(rt, actorId) {
  const s = live(rt);
  return s ? activePhase(s.knowledge, rt).filter(x => x.actorId === actorId).reduce((n, x) => n + x.bonus, 0) : 0;
}

function moonPhase(rt) {
  const s = live(rt);
  const m = s && s.moons.filter(x => x.roundKey === roundOf(rt)).pop();
  return m ? m.phase : null;
}

// D98 / D104 / D109: false overlay types this viewer can see through at an anchor.
function exposedOverlayTypes(rt, viewerId, anchorId) {
  const s = live(rt);
  if (!s) return [];
  const out = new Set();
  for (const r of activePhase(s.readings, rt)) {
    if (r.actorId !== viewerId || r.anchorId !== anchorId) continue;
    if (r.kind === 'smoke') r.types.forEach(t => out.add(t));
    else if ((r.kind === 'level' && r.verdict === 'ripples') || (r.kind === 'ruler' && r.verdict === 'fake-exposed')) out.add('fake-view');
  }
  return [...out].sort();
}

// D44: this viewer has exposed that lie.
function isLieExposed(rt, viewerId, type, subjectType, subjectId) {
  const s = live(rt);
  return Boolean(s && activePhase(s.readings, rt).some(r => r.kind === 'lie' && r.actorId === viewerId && r.lieType === type && r.subjectType === subjectType && r.subjectId === subjectId));
}

function hasPushThrough(rt, actorId, anchorId) {
  const s = live(rt);
  return Boolean(s && activePhase(s.tokens, rt).some(x => x.actorId === actorId && x.mode === 'push-through' && x.anchorId === anchorId));
}

function hasGrappleBreak(rt, actorId) {
  const s = live(rt);
  return Boolean(s && activePhase(s.tokens, rt).some(x => x.actorId === actorId && x.mode === 'grapple-break'));
}

function spendToken(rt, actorId, mode, anchorId) {
  const s = live(rt);
  if (!s) return false;
  s.tokens = activePhase(s.tokens, rt);
  const idx = s.tokens.findIndex(x => x.actorId === actorId && x.mode === mode && (mode !== 'push-through' || x.anchorId === anchorId));
  if (idx < 0) return false;
  const [t] = s.tokens.splice(idx, 1);
  rt.event('occult-strength-spent', actorId, { sourceId: t.sourceId, mode });
  return true;
}
const consumeGrappleBreak = (rt, actorId) => spendToken(rt, actorId, 'grapple-break');
const consumePushThrough = (rt, actorId, anchorId) => spendToken(rt, actorId, 'push-through', anchorId);

// Director-side queue: pending slots, unredacted (the Director is the only caller).
function directorQueue(rt) {
  const s = live(rt);
  return s ? s.slots.filter(x => x.status === 'pending' && x.roomId === rt.state.roomId).map(clone) : [];
}

// ---- Tick ----------------------------------------------------------------------------

function tickBeads(rt, s, now) {
  let gained = 0;
  for (const b of s.beads) {
    const p = rt.state.players?.[b.actorId];
    const item = rt.state.items?.[b.itemId];
    if (!p || !p.connected || p.health <= 0 || !item || item.owner !== b.actorId) { b.lastTickAt = now; continue; }
    const chased = monsterList(rt).some(m => m.targetId === b.actorId);
    let loops = 0;
    while (now - b.lastTickAt >= BEADS_WINDOW_MS && loops++ < BEADS_MAX_CATCHUP) {
      const calm = b.walkedAt !== null && b.walkedAt > b.lastTickAt && !chased;
      b.lastTickAt += BEADS_WINDOW_MS;
      if (!calm) continue;
      const gain = Math.min(BEADS_GAIN, Math.max(0, 100 - p.sanity));
      if (gain > 0) {
        p.sanity += gain;
        gained += gain;
        rt.event('occult-beads-calm', b.actorId, { sourceId: b.sourceId, gain });
      }
    }
    if (now - b.lastTickAt >= BEADS_WINDOW_MS) b.lastTickAt = now - ((now - b.lastTickAt) % BEADS_WINDOW_MS);
  }
  return gained;
}

function tick(rt) {
  const s = live(rt);
  if (!s) return 0;
  const now = rt.now();
  let removed = 0;
  const prune = (k, keep) => { const before = s[k].length; s[k] = s[k].filter(keep); removed += before - s[k].length; };
  const { roomId, phaseId } = scopeOf(rt);
  prune('reveals', x => Number.isFinite(x.expiresAt) && now < x.expiresAt);
  for (const k of ['readings', 'candles', 'blocks', 'passages', 'tokens', 'knowledge']) prune(k, x => x.roomId === roomId && x.phaseId === phaseId);
  prune('slots', x => x.roomId === roomId);
  prune('moons', x => x.roundKey === roundOf(rt));
  prune('shields', x => Boolean(shieldFor(rt, { shields: [x] }, x.actorId)));
  prune('beads', x => Boolean(beadsFor(rt, { beads: [x] }, x.actorId)));
  tickBeads(rt, s, now);
  return removed;
}

// ---- Item use --------------------------------------------------------------------------

const needSelf = target => { if (target !== 'self') fail('Invalid item target'); };
const needOwnAnchor = (actor, target, msg) => {
  if (!role(actor.nodeRole) || (target !== 'anchor:self' && target !== `anchor:${actor.nodeRole}`)) fail(msg);
  return actor.nodeRole;
};
const needMonsterHere = (rt, actor, target, msg) => {
  if (typeof target !== 'string' || !target.startsWith('monster:') || !mid(target.slice(8))) fail(msg);
  const m = rt.state.monsters?.[target.slice(8)];
  if (!m || typeof m !== 'object' || m.nodeRole !== actor.nodeRole) fail('Target monster must be at your anchor');
  return m;
};

function put(store, list, entry) {
  if (store[list].length >= MAX_ENTRIES) fail('Too many active effects');
  store[list].push(entry);
  return entry;
}

function resolveReveal(rt, e) {
  const players = rt.state.players || {};
  if (e.kind === 'monster-node') return { monsters: realMonsters(rt).map(m => ({ monsterId: m.id, nodeRole: role(m.nodeRole) ? m.nodeRole : null })) };
  if (e.kind === 'hunt-target') return { monsters: realMonsters(rt).map(m => ({ monsterId: m.id, targetId: typeof m.targetId === 'string' && players[m.targetId] ? m.targetId : null })) };
  const m = rt.state.monsters?.[e.monsterId];
  return { monsters: m ? [{ monsterId: m.id, nextNode: role(m.nextNode) ? m.nextNode : null }] : [] };
}

function repelMonster(rt, monster) {
  const World = require('./world-runtime.cjs');
  const from = monster.nodeRole;
  const legal = n => role(n) && isAdjacent(rt, from, n) && World.canMonsterStep(rt, monster.id, from, n);
  let to = null;
  if (monster.previousNode && legal(monster.previousNode)) to = monster.previousNode;
  else if (Array.isArray(rt.room?.graph?.edges)) {
    const neighbors = [];
    for (const [a, b] of rt.room.graph.edges) { if (a === from) neighbors.push(b); else if (b === from) neighbors.push(a); }
    to = neighbors.find(legal) || null;
  }
  if (!to) return null;
  monster.previousNode = from;
  monster.nodeRole = to;
  monster.targetId = null;
  return { from, to };
}

function openSlot(ctx, extra = {}) {
  const { rt, row: r, store, actorId, now } = ctx;
  if (store.slots.some(x => x.actorId === actorId && x.sourceId === r.id && x.status === 'pending')) fail('That question is already pending');
  const id = `occ-${++store.seq}`;
  put(store, 'slots', { id, actorId, kind: r.slotKind, audience: r.audience, ...extra, status: 'pending', askedAt: now, roomId: rt.state.roomId, sourceId: r.id });
  return { pub: { slotId: id } };
}

function timedReveal(ctx, kind) {
  const { rt, row: r, store, actorId, now, target } = ctx;
  needSelf(target);
  if (!realMonsters(rt).length) fail('No monster to reveal');
  const entry = { actorId, audience: 'actor', kind, expiresAt: now + r.durationMs, sourceId: r.id };
  store.reveals = store.reveals.filter(x => !(x.actorId === actorId && x.sourceId === r.id));
  put(store, 'reveals', entry);
  return { pub: { expiresAt: entry.expiresAt }, secret: resolveReveal(rt, entry) };
}

function reading(ctx, fields) {
  const { rt, row: r, store, actorId } = ctx;
  const entry = { actorId, ...fields, ...scopeOf(rt), sourceId: r.id };
  store.readings = store.readings.filter(x => !(x.actorId === actorId && x.sourceId === r.id && x.kind === entry.kind && x.anchorId === entry.anchorId));
  put(store, 'readings', entry);
  return entry;
}

const OPS = {
  testimony_expose_lie(ctx) {
    const { rt, actor, actorId, target, now } = ctx;
    if (target !== 'room') fail('Invalid item target');
    const lies = activeStatuses(rt, now).filter(e => LIE_TYPES.has(e.type) && text(e.subjectId));
    const hit = lies.find(e => e.subjectType === 'player' && e.subjectId === actorId)
      || lies.find(e => e.subjectType === 'anchor' && e.subjectId === actor.nodeRole)
      || lies.find(e => e.subjectType === 'room');
    if (!hit) fail('No lie to expose');
    const r = reading(ctx, { kind: 'lie', lieType: hit.type, subjectType: hit.subjectType, subjectId: hit.subjectId });
    return { pub: { exposed: true }, secret: { reading: clone(r) } };
  },
  chart_visited_rooms(ctx) {
    const { rt, target } = ctx;
    if (target !== 'room') fail('Invalid item target');
    const seen = new Set();
    for (const m of monsterList(rt)) {
      if (isFake(m)) continue;
      if (role(m.previousNode)) seen.add(m.previousNode);
      if (role(m.nodeRole)) seen.add(m.nodeRole);
    }
    const trails = rt.state.professionTracking?.trails;
    if (Array.isArray(trails)) for (const t of trails) if (role(t?.nodeRole)) seen.add(t.nodeRole);
    const visitedNodes = [...seen];
    const fallen = Object.values(rt.state.players || {}).find(p => p && p.health <= 0 && role(p.nodeRole));
    const deadClue = fallen ? `fallen-at:${fallen.nodeRole}` : (visitedNodes[0] ? `cold-trail:${visitedNodes[0]}` : 'no-fallen-trail');
    const r = reading(ctx, { kind: 'history', visitedNodes, deadClue });
    return { pub: { chartUnrolled: true }, secret: { reading: clone(r) } };
  },
  pointer_true_door(ctx) {
    const { rt, target, now } = ctx;
    const m = typeof target === 'string' ? /^doors:([a-z-]+):([a-z-]+)$/.exec(target) : null;
    if (!m || !role(m[1]) || !role(m[2]) || m[1] === m[2]) fail('Point at two different door anchors');
    const falseAt = id => activeStatuses(rt, now).some(e => e.type === 'fake-view' && e.subjectType === 'anchor' && e.subjectId === id);
    const fa = falseAt(m[1]), fb = falseAt(m[2]);
    const verdict = fa && !fb ? 'second' : fb && !fa ? 'first' : 'indeterminate';
    const r = reading(ctx, { kind: 'door-pair', pair: [m[1], m[2]], verdict });
    return { pub: { pointed: true }, secret: { reading: clone(r) } };
  },
  beads_calm_counting(ctx) {
    const { row: r, store, item, actorId, now, target } = ctx;
    needSelf(target);
    if (store.beads.some(x => x.actorId === actorId)) fail('Already counting the beads');
    put(store, 'beads', { actorId, itemId: item.id, startedAt: now, lastTickAt: now, walkedAt: null, scareSpent: false, sourceId: r.id });
    item.worn = true;
    return { pub: { counting: true } };
  },
  ask_director_yes_no(ctx) { needSelf(ctx.target); return openSlot(ctx); },
  ask_director_question(ctx) { needSelf(ctx.target); return openSlot(ctx); },
  serpent_priced_question(ctx) { needSelf(ctx.target); return openSlot(ctx); },
  book_reveal_genre(ctx) { needSelf(ctx.target); return openSlot(ctx); },
  stamp_check_proof(ctx) {
    const { target } = ctx;
    if (typeof target !== 'string' || !target.startsWith('evidence:') || !mid(target.slice(9))) fail('Choose one photo or proof piece to stamp');
    return openSlot(ctx, { evidenceId: target.slice(9) });
  },
  birth_chart_trait(ctx) {
    const { rt, target } = ctx;
    if (typeof target !== 'string' || !target.startsWith('player:') || !pid(target.slice(7))) fail('Choose a player to read');
    const subject = rt.state.players?.[target.slice(7)];
    if (!subject || !subject.connected) fail('Target must be a connected player');
    return openSlot(ctx, { targetId: subject.id });
  },
  chalice_bargain(ctx) {
    const { rt, actor, target } = ctx;
    const m = needMonsterHere(rt, actor, target, 'Offer the chalice to a monster at your anchor');
    return openSlot(ctx, { targetId: m.id });
  },
  smoke_sweep_overlay(ctx) {
    const { rt, actor, target, now } = ctx;
    const anchorId = needOwnAnchor(actor, target, 'Stand at your anchor to sweep the smoke');
    const present = new Set(activeStatuses(rt, now).filter(e => e.subjectType === 'anchor' && e.subjectId === anchorId && SMOKE_TYPES.includes(e.type)).map(e => e.type));
    const types = SMOKE_TYPES.filter(t => present.has(t));
    const r = reading(ctx, { kind: 'smoke', anchorId, types });
    return { pub: { anchorId, swept: true }, secret: { reading: clone(r) } };
  },
  level_water_pour(ctx) {
    const { rt, actor, target, now } = ctx;
    const anchorId = needOwnAnchor(actor, target, 'Stand at your anchor to pour the water');
    const rippled = activeStatuses(rt, now).some(e => e.type === 'fake-view' && e.subjectType === 'anchor' && e.subjectId === anchorId);
    const r = reading(ctx, { kind: 'level', anchorId, verdict: rippled ? 'ripples' : 'level' });
    return { pub: { anchorId, poured: true }, secret: { reading: clone(r) } };
  },
  ruler_straight_edge(ctx) {
    const { rt, actor, actorId, store, row: r, target, now } = ctx;
    if (typeof target === 'string' && target.startsWith('monster:')) {
      const m = needMonsterHere(rt, actor, target, 'Swing at a monster at your anchor');
      if (isFake(m)) {
        delete rt.state.monsters[m.id];
        return { pub: { monsterId: m.id, damage: RULER_DAMAGE, dissolved: true } };
      }
      const entry = { actorId, audience: 'group', kind: 'next-node', monsterId: m.id, expiresAt: now + r.durationMs, sourceId: r.id };
      put(store, 'reveals', entry);
      return { pub: { monsterId: m.id, measured: true, expiresAt: entry.expiresAt }, secret: resolveReveal(rt, entry) };
    }
    const anchorId = needOwnAnchor(actor, target, 'Hold the ruler up at your anchor');
    const exposed = activeStatuses(rt, now).some(e => e.type === 'fake-view' && e.subjectType === 'anchor' && e.subjectId === anchorId);
    const rd = reading(ctx, { kind: 'ruler', anchorId, verdict: exposed ? 'fake-exposed' : 'straight' });
    return { pub: { anchorId, heldUp: true }, secret: { reading: clone(rd) } };
  },
  flat_map_dead_zone: ctx => claimAnchor(ctx, 'dead-zone', 'Stand at your anchor to unroll the map'),
  sigil_claim_room: ctx => claimAnchor(ctx, 'claimed', 'Stand at your anchor to mark the room'),
  inverted_cross_banish(ctx) {
    const { rt, actor, target } = ctx;
    const m = needMonsterHere(rt, actor, target, 'Turn the cross on a monster at your anchor');
    if (m.kind === 'spirit') {
      delete rt.state.monsters[m.id];
      return { pub: { monsterId: m.id, banished: true } };
    }
    const moved = repelMonster(rt, m);
    if (!moved) fail('The monster cannot be pushed back');
    return { pub: { monsterId: m.id, pushedFrom: moved.from, pushedTo: moved.to } };
  },
  candle_flame_reveal(ctx) {
    const { rt, store, actorId, row: r, target } = ctx;
    needSelf(target);
    if (!realMonsters(rt).length) fail('No monster to reveal');
    store.candles = store.candles.filter(x => x.actorId !== actorId);
    put(store, 'candles', { actorId, ...scopeOf(rt), sourceId: r.id });
    return { pub: { lit: true }, secret: { nodes: candleNodes(rt) } };
  },
  pendant_curse_block(ctx) {
    const { store, item, actorId, row: r, target } = ctx;
    needSelf(target);
    if (store.shields.some(x => x.actorId === actorId)) fail('The pendant is already armed');
    put(store, 'shields', { actorId, itemId: item.id, sourceId: r.id });
    return { pub: { armed: true } };
  },
  creed_steady_self(ctx) {
    const { rt, store, actorId, row: r, target, now } = ctx;
    needSelf(target);
    if (activePhase(store.knowledge, rt).some(x => x.actorId === actorId && x.sourceId === r.id)) fail('The creed already holds this phase');
    let clearedType = null;
    for (const list of statusLists(rt)) {
      const idx = list.findIndex(e => e && e.subjectType === 'player' && e.subjectId === actorId && STEADY_TYPES.has(e.type) && (!Number.isFinite(e.expiresAt) || now < e.expiresAt));
      if (idx >= 0) { clearedType = list.splice(idx, 1)[0].type; break; }
    }
    put(store, 'knowledge', { actorId, bonus: r.knowledgeBonus, ...scopeOf(rt), sourceId: r.id });
    return { pub: { clearedType, knowledgeBonus: r.knowledgeBonus } };
  },
  zodiac_hunt_target: ctx => timedReveal(ctx, 'hunt-target'),
  crystal_ball_node: ctx => timedReveal(ctx, 'monster-node'),
  root_strength_burst(ctx) {
    const { rt, store, actor, actorId, row: r, target } = ctx;
    let entry;
    if (target === 'self') entry = { actorId, mode: 'grapple-break' };
    else {
      const dest = typeof target === 'string' && target.startsWith('anchor:') ? target.slice(7) : null;
      if (!role(dest) || !isAdjacent(rt, actor.nodeRole, dest)) fail('Choose a grapple (self) or an adjacent anchor to push through');
      entry = { actorId, mode: 'push-through', anchorId: dest };
    }
    if (activePhase(store.tokens, rt).some(x => x.actorId === actorId && x.mode === entry.mode && x.anchorId === entry.anchorId)) fail('That burst of strength is already primed');
    put(store, 'tokens', { ...entry, ...scopeOf(rt), sourceId: r.id });
    return { pub: { mode: entry.mode, ...(entry.anchorId ? { anchorId: entry.anchorId } : {}) } };
  },
  moon_phase_set(ctx) {
    const { rt, store, actorId, row: r, target } = ctx;
    const phase = typeof target === 'string' && target.startsWith('moon:') ? target.slice(5) : null;
    if (!MOON_PHASES.includes(phase)) fail(`Choose a moon phase: ${MOON_PHASES.join(', ')}`);
    store.moons = store.moons.filter(x => x.roundKey !== roundOf(rt));
    put(store, 'moons', { actorId, phase, roundKey: roundOf(rt), sourceId: r.id });
    return { pub: { phase } };
  }
};

function claimAnchor(ctx, kind, msg) {
  const { rt, actor, actorId, store, row: r, target } = ctx;
  const anchorId = needOwnAnchor(actor, target, msg);
  if (activePhase(store.blocks, rt).some(x => x.kind === kind && x.anchorId === anchorId)) fail('That anchor is already claimed this phase');
  put(store, 'blocks', { anchorId, kind, actorId, ...scopeOf(rt), sourceId: r.id });
  return { pub: { anchorId } };
}

function candleNodes(rt) {
  return [...new Set(realMonsters(rt).map(m => m.nodeRole).filter(role))];
}

// Everything an operation may touch is snapshotted: a failed use leaves no trace and no event.
function useItem(rt, { actorId, itemId, target } = {}) {
  if (!rt?.state || rt.state.lifecycle !== 'RUNNING') fail('Scenario is not running');
  const actor = rt.state.players?.[actorId], item = rt.state.items?.[itemId];
  if (!actor || !actor.connected) fail('Connected participant required');
  if (actor.health <= 0) fail('Downed participants cannot act');
  if (!item || item.owner !== actorId || !Array.isArray(actor.inventory) || !actor.inventory.includes(itemId)) fail('Item not owned');
  const r = ITEMS.get(item.typeId);
  if (!r) fail('Unknown occult/astral item');
  if (item.spent || item.uses <= 0) fail('Item exhausted');
  const now = rt.now();
  if (!safe(now)) fail('Invalid runtime clock');
  if (now < (item.readyAt || 0)) fail('Item cooling down');
  if (actor.sanity < r.sanityCost) fail('Insufficient Sanity');

  const hadStore = Object.hasOwn(rt.state, STORE_KEY);
  const oldStore = hadStore ? clone(rt.state[STORE_KEY]) : undefined;
  const oldSanity = actor.sanity;
  const oldItem = clone(item);
  const hadMonsters = Object.hasOwn(rt.state, 'monsters');
  const oldMonsters = clone(rt.state.monsters || {});
  const lists = statusLists(rt);
  const oldLists = lists.map(clone);
  const events = Array.isArray(rt.state.events) ? rt.state.events : null;
  const oldEvents = events ? events.length : 0, eventList = events ? events.slice() : null;

  try {
    const store = ensure(rt);
    const op = OPS[r.operation];
    if (!op) fail('Unsupported occult/astral operation');
    const { pub = {}, secret = null } = op({ rt, row: r, store, actor, actorId, item, target, now });
    const result = { sourceId: r.id, operation: r.operation, ...pub };
    actor.sanity -= r.sanityCost;
    item.uses--;
    item.spent = item.uses === 0;
    item.readyAt = now + r.cooldownMs;
    rt.event('occult-astral-item-used', actorId, { itemId, target, usesRemaining: item.uses, ...result });
    return secret ? { ...result, ...secret } : result;
  } catch (err) {
    if (hadStore) rt.state[STORE_KEY] = oldStore; else delete rt.state[STORE_KEY];
    actor.sanity = oldSanity;
    restoreInPlace(item, oldItem);
    if (hadMonsters) {
      const monsters = rt.state.monsters;
      for (const id of Object.keys(monsters)) if (!Object.hasOwn(oldMonsters, id)) delete monsters[id];
      for (const [id, snap] of Object.entries(oldMonsters)) { if (monsters[id]) restoreInPlace(monsters[id], snap); else monsters[id] = snap; }
    }
    lists.forEach((list, i) => list.splice(0, list.length, ...oldLists[i]));
    if (events) {
      if (events[0] === eventList[0]) events.splice(oldEvents); else events.splice(0, events.length, ...eventList);
    }
    throw err;
  }
}

// ---- Director answers ----------------------------------------------------------------------

// Called only by the Director side. Validates fully, then mutates, then logs a secret-free event.
function answerSlot(rt, { slotId, answer, outcome, twisted = false } = {}) {
  const s = live(rt);
  if (!s) fail('Scenario is not running');
  const slot = s.slots.find(x => x.id === slotId);
  if (!slot || slot.roomId !== rt.state.roomId) fail('Unknown question');
  if (slot.status !== 'pending') fail('Question already answered');
  if (typeof twisted !== 'boolean' || (twisted && slot.kind !== 'bargain')) fail('Invalid twist');
  const textOk = x => typeof x === 'string' && x.length > 0 && x.length <= MAX_ANSWER;
  const patch = {};
  if (slot.kind === 'yes-no') { if (answer !== 'yes' && answer !== 'no') fail('Answer must be yes or no'); patch.answer = answer; }
  else if (slot.kind === 'stamp') { if (answer !== 'real' && answer !== 'fake') fail('Answer must be real or fake'); patch.answer = answer; }
  else if (slot.kind === 'bargain') {
    if (outcome !== 'safe-passage' && outcome !== 'clue') fail('Outcome must be safe-passage or clue');
    if (outcome === 'clue' ? !textOk(answer) : (answer !== undefined && !textOk(answer))) fail('Invalid bargain answer');
    patch.outcome = outcome;
    if (answer !== undefined) patch.answer = answer;
    if (twisted) patch.twisted = true;
  } else { if (!textOk(answer)) fail('Invalid answer'); patch.answer = answer; }

  const oldStore = clone(s);
  const events = rt.state.events, oldEvents = events.length, eventList = events.slice();
  try {
    Object.assign(slot, patch, { status: 'answered', answeredAt: rt.now() });
    if (slot.kind === 'bargain' && patch.outcome === 'safe-passage') {
      put(s, 'passages', { actorId: slot.actorId, monsterId: slot.targetId, ...scopeOf(rt), sourceId: slot.sourceId });
    }
    rt.event('occult-astral-slot-answered', slot.actorId, { slotId: slot.id, kind: slot.kind, sourceId: slot.sourceId });
    return { slotId: slot.id, kind: slot.kind };
  } catch (err) {
    rt.state[STORE_KEY] = oldStore;
    if (events[0] === eventList[0]) events.splice(oldEvents); else events.splice(0, events.length, ...eventList);
    throw err;
  }
}

// ---- Checkpoints -----------------------------------------------------------------------------

const keysIn = (e, required, optional = []) => Object.keys(e).every(k => required.includes(k) || optional.includes(k)) && required.every(k => Object.hasOwn(e, k));

function validateState(store, rt) {
  if (store === undefined) return true;
  if (!plain(store)) fail('Invalid occult/astral checkpoint store');
  for (const k of Object.keys(store)) {
    if (FORBIDDEN_KEYS.has(k) || (k !== 'seq' && !STORE_LISTS.includes(k))) fail(`Unknown occult/astral checkpoint list ${k}`);
  }
  if (!safe(store.seq) || store.seq > 1e9) fail('Invalid occult/astral checkpoint seq');
  const players = rt?.state?.players;
  const now = rt && typeof rt.now === 'function' ? rt.now() : null;
  const known = id => pid(id) && (!players || Object.hasOwn(players, id));
  const scoped = e => text(e.roomId, 200) && text(e.phaseId, 200);
  const past = t => safe(t) && (now === null || t <= now);
  const reading = e => {
    const base = ['actorId', 'kind', 'roomId', 'phaseId', 'sourceId'];
    if (!known(e.actorId) || !scoped(e) || READING_SOURCE[e.kind] !== e.sourceId) return false;
    if (e.kind === 'lie') return keysIn(e, [...base, 'lieType', 'subjectType', 'subjectId']) && LIE_TYPES.has(e.lieType) && ['player', 'anchor', 'room'].includes(e.subjectType) && text(e.subjectId);
    if (e.kind === 'history') return keysIn(e, [...base, 'visitedNodes', 'deadClue']) && nodeList(e.visitedNodes) && text(e.deadClue, 160);
    if (e.kind === 'door-pair') return keysIn(e, [...base, 'pair', 'verdict']) && nodeList(e.pair) && e.pair.length === 2 && ['first', 'second', 'indeterminate'].includes(e.verdict);
    if (e.kind === 'smoke') return keysIn(e, [...base, 'anchorId', 'types']) && role(e.anchorId) && Array.isArray(e.types) && e.types.every((t, i) => SMOKE_TYPES.includes(t) && e.types.indexOf(t) === i);
    if (e.kind === 'level') return keysIn(e, [...base, 'anchorId', 'verdict']) && role(e.anchorId) && ['level', 'ripples'].includes(e.verdict);
    return e.kind === 'ruler' && keysIn(e, [...base, 'anchorId', 'verdict']) && role(e.anchorId) && ['straight', 'fake-exposed'].includes(e.verdict);
  };
  const shapes = {
    readings: reading,
    reveals: e => keysIn(e, ['actorId', 'audience', 'kind', 'expiresAt', 'sourceId'], ['monsterId']) && known(e.actorId) && REVEAL_SOURCE[e.kind] === e.sourceId
      && e.audience === (e.kind === 'next-node' ? 'group' : 'actor') && (e.kind === 'next-node') === Object.hasOwn(e, 'monsterId') && (e.monsterId === undefined || mid(e.monsterId))
      && safe(e.expiresAt) && (now === null || e.expiresAt <= now + ITEMS.get(e.sourceId).durationMs),
    candles: e => keysIn(e, ['actorId', 'roomId', 'phaseId', 'sourceId']) && known(e.actorId) && scoped(e) && e.sourceId === 'D113',
    blocks: e => keysIn(e, ['anchorId', 'kind', 'actorId', 'roomId', 'phaseId', 'sourceId']) && role(e.anchorId) && known(e.actorId) && scoped(e) && BLOCK_SOURCE[e.kind] === e.sourceId,
    shields: e => keysIn(e, ['actorId', 'itemId', 'sourceId']) && known(e.actorId) && mid(e.itemId) && e.sourceId === 'D117',
    beads: e => keysIn(e, ['actorId', 'itemId', 'startedAt', 'lastTickAt', 'walkedAt', 'scareSpent', 'sourceId']) && known(e.actorId) && mid(e.itemId) && e.sourceId === 'D71'
      && past(e.startedAt) && past(e.lastTickAt) && e.lastTickAt >= e.startedAt && (e.walkedAt === null || past(e.walkedAt)) && typeof e.scareSpent === 'boolean',
    slots: (e, row) => {
      if (!row.slotKind || !keysIn(e, ['id', 'actorId', 'kind', 'audience', 'status', 'askedAt', 'roomId', 'sourceId'], ['targetId', 'evidenceId', 'answeredAt', 'answer', 'outcome', 'twisted'])) return false;
      if (!/^occ-\d{1,9}$/.test(e.id) || Number(e.id.slice(4)) > store.seq || !known(e.actorId) || e.kind !== row.slotKind || e.audience !== row.audience || !past(e.askedAt) || !text(e.roomId, 200)) return false;
      if ((e.kind === 'trait') !== Object.hasOwn(e, 'targetId') && e.kind !== 'bargain') return false;
      if (e.kind === 'trait' && !known(e.targetId)) return false;
      if (e.kind === 'bargain' && !mid(e.targetId)) return false;
      if ((e.kind === 'stamp') !== Object.hasOwn(e, 'evidenceId') || (e.evidenceId !== undefined && !mid(e.evidenceId))) return false;
      if (e.status === 'pending') return !['answeredAt', 'answer', 'outcome', 'twisted'].some(k => Object.hasOwn(e, k));
      if (e.status !== 'answered' || !past(e.answeredAt) || e.answeredAt < e.askedAt) return false;
      const bargain = e.kind === 'bargain';
      if (bargain ? !['safe-passage', 'clue'].includes(e.outcome) : Object.hasOwn(e, 'outcome')) return false;
      if (e.twisted !== undefined && (!bargain || e.twisted !== true)) return false;
      if (e.answer === undefined) return bargain && e.outcome === 'safe-passage';
      if (!text(e.answer, MAX_ANSWER)) return false;
      return e.kind === 'yes-no' ? ['yes', 'no'].includes(e.answer) : e.kind === 'stamp' ? ['real', 'fake'].includes(e.answer) : true;
    },
    passages: e => keysIn(e, ['actorId', 'monsterId', 'roomId', 'phaseId', 'sourceId']) && known(e.actorId) && mid(e.monsterId) && scoped(e) && e.sourceId === 'D118',
    tokens: e => keysIn(e, ['actorId', 'mode', 'roomId', 'phaseId', 'sourceId'], ['anchorId']) && known(e.actorId) && scoped(e) && e.sourceId === 'D99'
      && (e.mode === 'grapple-break' ? e.anchorId === undefined : e.mode === 'push-through' && role(e.anchorId)),
    knowledge: e => keysIn(e, ['actorId', 'bonus', 'roomId', 'phaseId', 'sourceId']) && known(e.actorId) && scoped(e) && e.sourceId === 'D120' && e.bonus === ITEMS.get('D120').knowledgeBonus,
    moons: e => keysIn(e, ['actorId', 'phase', 'roundKey', 'sourceId']) && known(e.actorId) && MOON_PHASES.includes(e.phase) && text(e.roundKey, 200) && e.sourceId === 'D124'
  };
  const ids = new Set();
  for (const k of STORE_LISTS) {
    const list = store[k];
    if (!Array.isArray(list) || list.length > MAX_ENTRIES) fail(`Invalid occult/astral checkpoint ${k}`);
    for (const e of list) {
      const row = plain(e) ? ITEMS.get(e.sourceId) : null;
      if (!row || !LISTS_OF[row.operation].includes(k) || !shapes[k](e, row)) fail(`Invalid occult/astral entry in ${k}`);
      if (k === 'slots') { if (ids.has(e.id)) fail('Duplicate occult/astral slot id'); ids.add(e.id); }
    }
  }
  return true;
}

function pack(rt) {
  const store = rt?.state?.[STORE_KEY];
  if (store === undefined) return null;
  validateState(store, rt);
  return { version: VERSION, store: clone(store) };
}

// Validates fully before touching state. By default it prunes dead entries and logs the restore;
// suppressConsequences installs the checkpoint verbatim with no event. Beads never catch up offline time.
function unpack(rt, data, { suppressConsequences = false } = {}) {
  if (!rt?.state) fail('Runtime state required');
  if (data === null || data === undefined) {
    delete rt.state[STORE_KEY];
    return { restored: false, pruned: 0 };
  }
  if (!plain(data) || data.version !== VERSION || data.store === undefined) fail('Invalid occult/astral checkpoint');
  validateState(data.store, rt);
  const next = clone(data.store);
  if (typeof rt.now === 'function') for (const b of next.beads) b.lastTickAt = rt.now();
  rt.state[STORE_KEY] = next;
  if (suppressConsequences) return { restored: true, pruned: 0 };
  const pruned = tick(rt);
  rt.event('occult-astral-items-restored', null, { pruned });
  return { restored: true, pruned };
}

// ---- Per-viewer view ------------------------------------------------------------------------------

const slotView = x => ({
  slotId: x.id, sourceId: x.sourceId, kind: x.kind, status: x.status, askedAt: x.askedAt,
  ...(x.targetId !== undefined ? { targetId: x.targetId } : {}), ...(x.evidenceId !== undefined ? { evidenceId: x.evidenceId } : {}),
  ...(x.answeredAt !== undefined ? { answeredAt: x.answeredAt } : {}), ...(x.answer !== undefined ? { answer: x.answer } : {}),
  ...(x.outcome !== undefined ? { outcome: x.outcome } : {}), ...(x.twisted ? { twisted: true } : {})
});

function emptySummary() {
  return {
    readings: [], reveals: [], candles: [], deadZones: [], claimedAnchors: [], curseShieldArmed: false,
    beads: { counting: false, maxSanityBonus: 0, scareMitigationReady: false }, slots: [], passages: [], tokens: [], knowledgeBonus: 0, moonPhase: null
  };
}

// Private data reaches only its owner; group reveals / group answers reach connected players only.
function publicSummary(rt, viewerId = null) {
  const s = live(rt);
  if (!s) return emptySummary();
  const now = rt.now();
  const isPlayer = typeof viewerId === 'string' && Boolean(rt.state.players?.[viewerId]);
  const mine = x => isPlayer && x.actorId === viewerId;
  const b = isPlayer ? beadsFor(rt, s, viewerId) : null;
  const blocks = activePhase(s.blocks, rt);
  return {
    readings: activePhase(s.readings, rt).filter(mine).map(x => { const { actorId, roomId, phaseId, ...rest } = x; return clone(rest); }),
    reveals: activeTime(s.reveals, now).filter(x => mine(x) || (x.audience === 'group' && isPlayer))
      .map(x => ({ sourceId: x.sourceId, kind: x.kind, expiresAt: x.expiresAt, ...resolveReveal(rt, x) })),
    candles: activePhase(s.candles, rt).filter(mine).map(x => ({ sourceId: x.sourceId, nodes: candleNodes(rt) })),
    deadZones: [...new Set(blocks.filter(x => x.kind === 'dead-zone').map(x => x.anchorId))],
    claimedAnchors: [...new Set(blocks.filter(x => x.kind === 'claimed').map(x => x.anchorId))],
    curseShieldArmed: isPlayer && Boolean(shieldFor(rt, s, viewerId)),
    beads: { counting: Boolean(b), maxSanityBonus: b ? 20 : 0, scareMitigationReady: Boolean(b && !b.scareSpent) },
    slots: s.slots.filter(x => x.roomId === rt.state.roomId && (mine(x) || (isPlayer && x.audience === 'group' && x.status === 'answered'))).map(slotView),
    passages: activePhase(s.passages, rt).filter(mine).map(x => ({ monsterId: x.monsterId })),
    tokens: activePhase(s.tokens, rt).filter(mine).map(x => ({ mode: x.mode, ...(x.anchorId ? { anchorId: x.anchorId } : {}) })),
    knowledgeBonus: isPlayer ? knowledgeBonus(rt, viewerId) : 0,
    moonPhase: moonPhase(rt)
  };
}

// Redacted copy of the raw store for a viewer (checkpoints use pack(), never this).
function redactStore(store, viewerId) {
  if (!plain(store)) return null;
  const own = x => x.actorId === viewerId;
  const out = { seq: safe(store.seq) ? store.seq : 0 };
  for (const k of STORE_LISTS) {
    const list = Array.isArray(store[k]) ? store[k] : [];
    out[k] = clone(list.filter(x => {
      if (k === 'blocks' || k === 'moons') return true;
      if (k === 'reveals') return own(x) || x.audience === 'group';
      if (k === 'slots') return own(x) || (x.audience === 'group' && x.status === 'answered');
      return own(x);
    }));
  }
  return out;
}

const SAFE_PUBLIC_EVENT_KEYS = new Set([
  'at', 'type', 'actor', 'sourceId', 'itemId', 'operation', 'uses', 'usesRemaining', 'target',
  'expiresAt', 'phaseId', 'anchorId', 'phase', 'roundKey', 'slotId', 'kind', 'audience', 'pruned',
  'mode', 'gain', 'exposed', 'chartUnrolled', 'pointed', 'counting', 'swept', 'poured',
  'monsterId', 'damage', 'dissolved', 'measured', 'heldUp', 'banished', 'pushedFrom', 'pushedTo',
  'lit', 'armed', 'clearedType', 'knowledgeBonus'
]);

function redactEvent(event, viewerId) {
  if (!event || typeof event.type !== 'string' || !event.type.startsWith('occult-') || event.actor === viewerId) return event;
  const out = {};
  for (const [k, v] of Object.entries(event)) {
    if (SAFE_PUBLIC_EVENT_KEYS.has(k)) out[k] = v;
  }
  return out;
}

const ITEM_TYPES = Object.freeze(itemDefinitions());
const INSTANCE_IDS = Object.freeze(instanceIds());

module.exports = {
  STORE_KEY, VERSION, DATA, ITEMS, ITEM_TYPES, INSTANCE_IDS, MOON_PHASES,
  itemDefinitions, instanceIds, ensure, reset, initialState: emptyStore, tick,
  canCross, canTarget, canApplyStatus, activeLureAnchor, consumeHealthBlock,
  blocksCurseGrab, consumeCurseBlock, maxSanityBonus, consumeScareMitigation, onMove, monsterTierBonus, knowledgeBonus, moonPhase,
  exposedOverlayTypes, isLieExposed, hasPushThrough, hasGrappleBreak, consumeGrappleBreak, consumePushThrough, directorQueue,
  useItem, use: useItem, applyItem: useItem, answerSlot,
  pack, unpack, serialize: pack, restore: unpack, validateState,
  publicSummary, snapshot: publicSummary, redactStore, redactEvent
};
