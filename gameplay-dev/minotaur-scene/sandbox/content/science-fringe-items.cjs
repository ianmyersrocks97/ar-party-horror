'use strict';

// Content Lab Wave 5B: 26 source-grounded fringe, science & conspiracist items (isolated module).
// Private intel (readings, timed reveals, Director truth) never enters the event log: it lives in
// the store and reaches only its owner through publicSummary(rt, viewerId).
// The Director ledger is server-fed (recordDirector) and is never shown to a player directly;
// items are the only way its truth reaches anyone.

const { createHash } = require('node:crypto');
const { currentPhaseId } = require('./phase-identity.cjs');

const VERSION = 'haunt-science-fringe-items/1';
const STORE_KEY = 'scienceFringeItems';
const SOURCE_FILE = 'gameplay-dev/full-roster-20261121/Item Buff Table and Profession Passives.md';
const EVENT_USED = 'science-fringe-item-used';
const DIRECTOR_FED = 'Director truth is server-fed through recordDirector(rt, record); with no matching record the use is refused before any charge.';

// id, name, belief, uses, sanityCost, source line, source status, source effect text, primary haunt, counter target.
// Copied verbatim from full-roster.json (rules.*); the test suite re-checks every field against it.
const SOURCE = [
  ["D125","Mercury Retrograde Charm","Astrology",2,10,182,"DRAFT proposal","The monster's whispers and fake-teammate messages come out garbled and unreadable for one phase.","Ghost Curse, A4 Possessor","Fake-teammate taunt / whisper"],
  ["D126","Tarot Card Token","Astrology",3,10,183,"DRAFT proposal","Reveal spell: draw a card to predict the monster's next node — the prediction is true OR false, and the player must judge which. **Preserved from C4 §2.1 starter table (D138* corrected to D126).**","Lovecraft / Ghost Curse, A4 Possessor","Hidden monster / fake view"],
  ["D127","Star Map","Astrology",2,10,184,"DRAFT proposal","Reveal spell: the map shows which rooms the monster has already visited, drawn as a constellation path.","Lovecraft, A11 Living House","Living house / hidden monster"],
  ["D130","Comet Token","Astrology",1,15,187,"DRAFT proposal","Omen: show the comet and the Director must announce the haunt's next event one round early.","Lovecraft, A6 Ritual/Banish/Proof","Hidden event / omen"],
  ["D131","Telescope","Atheism / Science",2,10,188,"DRAFT proposal","Reveal spell: from the Starting Hall, see a distant anchor's hidden item or monster without going there. **Preserved from C4 §2.2 defining item (D141* corrected to D131).**","Alien, A12 Hive Mind","Hidden monster / hidden item"],
  ["D132","Periodic Table Card","Atheism / Science",2,10,189,"DRAFT proposal","Test one thing: hold the card up and the Director must answer true or false whether an object or claim in the room is real.","Lovecraft, A6 Ritual/Banish/Proof","Fake view / false claim"],
  ["D133","Lab Coat Token","Atheism / Science",2,0,190,"DRAFT proposal","Worn protection: the coat blocks one spray or splash attack (spit, acid, spray) completely.","Zombies / Alien, A3 Swarm","Spitter / ranged spray monster"],
  ["D134","Fossil Token","Atheism / Science",2,10,191,"DRAFT proposal","Hold the fossil up and prove one Director claim in the room false — the lie is exposed to the whole group.","Lovecraft / Ghost Curse, A4 Possessor","Lying spirit / fake view"],
  ["D137","DNA Helix","Atheism / Science",1,15,194,"DRAFT proposal","Reveal spell: the helix shows one player's true identity, exposing a traitor or a copy.","Any, A7 Hidden Traitor","Traitor / mimic"],
  ["D138","Rocket Token","Atheism / Science",1,15,195,"USER-LOCKED effect; remaining fields DRAFT","Escape: break a grab or hold and move to a neighbouring node in one burst — the monster cannot follow that move. Also a weapon (weapons master): 30 damage on a direct hit, knockback one node, splash 10 to supporting monsters at the same node; 10 rockets, one rocket spent either way. **USER-LOCKED 2026-11-10 (§3E).**","Slasher Killer, A1 Powerful Roamer","Grab / chase"],
  ["D139","Skeptic's Magnifier","Atheism / Science",3,10,196,"DRAFT proposal","Demand evidence: cancel one taunt or whisper outright — the monster's taunt fails and deals no sanity damage.","Ghost Curse, A4 Possessor","Taunt / whisper"],
  ["D141","E-Meter Cans","Scientology",2,15,198,"DRAFT proposal","Hold both cans and the Director must answer one question truthfully — but the holder cannot move while holding them. **Preserved from C4 §2.2 defining item (D151* corrected to D141).**","Lovecraft, A6 Ritual/Banish/Proof","Hidden truth"],
  ["D142","Auditing Notebook","Scientology",2,10,199,"DRAFT proposal","Replay: force the Director to repeat its last statement word for word, revealing whether it changed — a lie detector for one statement.","Any, A7 Hidden Traitor","Lying spirit / traitor"],
  ["D146","Sea Org Uniform Token","Scientology",2,10,203,"DRAFT proposal","Wear the uniform and hold formation: the wearer cannot be panicked for one phase.","Zombies, A3 Swarm","Panic / sanity drain"],
  ["D151","Tinfoil Hat","Conspiracy Theorist",2,10,208,"DRAFT proposal","The hat blocks one mind-read or whisper — but the wearer is louder and easier for the monster to spot while wearing it.","Alien / Ghost Curse, A12 Hive Mind","Mind-read / whisper"],
  ["D152","Red String Board","Conspiracy Theorist",2,10,209,"DRAFT proposal","Pin the board at a table anchor and it shows which rooms the monster has already visited.","Lovecraft, A11 Living House","Hidden monster path"],
  ["D154","Hidden Camera Token","Conspiracy Theorist",2,10,211,"DRAFT proposal","Place the camera at an anchor: if the monster passes it, the whole group sees its true form and gets a ping.","Slasher Killer, A2 Returning Killer","Returning killer"],
  ["D155","Coded Message Decoder","Conspiracy Theorist",3,10,212,"DRAFT proposal","Decode one Director message: reveal whether a clue or taunt is true or a plant.","Any, A7 Hidden Traitor","False clue"],
  ["D157","Whistleblower File","Conspiracy Theorist",1,15,214,"DRAFT proposal","Show the leaked file and the Director must answer one question truthfully — and the holder can keep moving.","Lovecraft, A6 Ritual/Banish/Proof","Hidden truth"],
  ["D158","Chemtrail Sample","Conspiracy Theorist",1,10,215,"DRAFT proposal","Throw the sample at a monster to reveal whether it is real or a Director fake, once per haunt. **Preserved from C4 §2.2 defining item (D168* corrected to D158).**","Alien, A12 Hive Mind","Fake / hive mimic"],
  ["D159","Deep State Badge","Conspiracy Theorist",2,15,216,"DRAFT proposal","Flash the badge: one supporting monster or servant stands down and does nothing for 10s.","Any, A7 Hidden Traitor","Supporting monster / traitor's servant"],
  ["D160","Truth Frequency Radio","Conspiracy Theorist",2,15,217,"DRAFT proposal","Broadcast: every player hears the same true clue at once, defeating asymmetric fake views for that one clue.","Lovecraft / Ghost Curse, A4 Possessor","Fake views / asymmetric lies"],
  ["D162","Golden Calf Token","BAAL-lance",2,20,219,"DRAFT proposal","Bargain (Greed): hold the calf up and take one extra item from the room, but the monster gets +1 speed tier for 1 phase — wealth at a price.","Demon / A8 Race/Treasure","Any monster, while looting"],
  ["D167","Profit Scale","BAAL-lance",2,10,224,"DRAFT proposal","Reveal (Truth test): weigh the monster in view — the scale tips to show whether it is real or a Director fake.","Ghost Curse / A4 Possessor","Fake monster / fake view"],
  ["D168","Quarterly Earnings Report","BAAL-lance",2,10,225,"DRAFT proposal","Reveal (Forecast): read the report to predict the monster's next node, shown in AR for 10s.","Ghost Curse / A4 Possessor","Hidden monster"],
  ["D178","Fake News Stamp","MAGA",2,10,235,"DRAFT proposal","Reveal: stamp one AR view as fake — the true view shows for 10s, countering a fake monster or fake wall.","Lovecraft / A4 Possessor","Fake view / fake wall"]
];

// Runtime mechanics per item. cooldownMs/durationMs come from the source "Duration / Cooldown" column.
const MECH = {
  D125: { operation: 'garble_monster_messages', target: 'room', cooldownMs: 15000, lifetime: 'phase', blockedClauses: [
    'No whisper or fake-teammate message producer exists in the lab; the garble is exposed to those consumers through garblesMonsterMessage(rt, kind).',
    'Source does not say whether a garbled taunt still deals Sanity damage; no damage change is applied.'] },
  D126: { operation: 'gamble_next_node', target: 'monster:<id>', cooldownMs: 15000, lifetime: 'phase', blockedClauses: [
    'Source names no odds or decider for the true-or-false draw; a deterministic seeded even coin decides, and the truth flag is never stored or shown.'] },
  D127: { operation: 'reveal_visited_path', target: 'self', cooldownMs: 15000, lifetime: 'phase', blockedClauses: [
    'Visit history is what onMonsterCross recorded (fallback: previous and current node); no physical room mapping exists, so the path is drawn in catalog anchors.'] },
  D130: { operation: 'announce_next_event', target: 'room', cooldownMs: 0, lifetime: 'phase', blockedClauses: [
    "The haunt's event schedule is Director-owned: the next event must be fed through recordDirector({ kind: 'event' }); the 'one round early' timing is the Director scheduler's to honour.", DIRECTOR_FED] },
  D131: { operation: 'telescope_distant_anchor', target: 'anchor:<id>', cooldownMs: 15000, durationMs: 8000, privateTarget: true, blockedClauses: [
    'Source gives an 8–10s reveal range without selecting a value; the 8s lower bound is used.'] },
  D132: { operation: 'test_object_or_claim', target: 'claim:<id>', cooldownMs: 15000, lifetime: 'phase', blockedClauses: [DIRECTOR_FED] },
  D133: { operation: 'wear_spray_shield', target: 'self', cooldownMs: 0, lifetime: 'until-used', blockedClauses: [
    "No spray, spit or acid attack producer exists in the lab; the block fires only through consumeHealthBlock(rt, actorId, amount, cause) with cause 'spray', 'splash', 'spit' or 'acid'."] },
  D134: { operation: 'prove_claim_false', target: 'claim:<id>', cooldownMs: 15000, lifetime: 'phase', blockedClauses: [
    'Source does not say what happens when the challenged claim is true; the use is spent and nothing is exposed, so the fossil is never a free truth oracle.', DIRECTOR_FED] },
  D137: { operation: 'reveal_true_identity', target: 'player:<id>', cooldownMs: 0, lifetime: 'phase', blockedClauses: [
    'Source does not say whether the exposure is shown to the whole group; the identity is shown only to the holder.', DIRECTOR_FED] },
  D138: { operation: 'rocket_escape', target: 'anchor:<id>', cooldownMs: 0, lifetime: 'phase',
    pendingWeaponMode: { damage: 30, knockbackNodes: 1, splashDamage: 10, rockets: 10 }, blockedClauses: [
      'Weapon use (30 damage, knockback one node, splash 10, 10 rockets) belongs to the weapons-master creature-damage pipeline and is not implemented here; only the Escape use is. Its numbers are carried as pendingWeaponMode.',
      "The lab has no grab state; a monster lock-on (targetId) on the holder is treated as the grab and is broken. A holder mid objective hold must let go first.",
      "'The monster cannot follow that move' blocks every monster on that same edge until the holder next moves (onMove) or the phase ends."] },
  D139: { operation: 'cancel_taunt_or_whisper', target: 'self', cooldownMs: 15000, blockedClauses: [
    'No pre-damage pending taunt/whisper producer exists; the magnifier cancels one active taunt or whisper status on the holder (or a whisper on the holder’s anchor) and is refused without charge when none is active.'] },
  D141: { operation: 'still_truth_ask', target: 'question:<id>', cooldownMs: 20000, lifetime: 'phase', blockedClauses: [
    "Source sets no duration for the stillness; the holder stays rooted (isMovementBlocked) until they lower the cans (target 'release', free) or the phase ends.", DIRECTOR_FED] },
  D142: { operation: 'replay_last_statement', target: 'room', cooldownMs: 15000, lifetime: 'phase', blockedClauses: [DIRECTOR_FED] },
  D146: { operation: 'phase_panic_guard', target: 'self', cooldownMs: 15000, lifetime: 'phase', blockedClauses: [
    "'Hold formation' has no source-defined geometry or predicate; the guard covers the wearer for the phase with no formation check."] },
  D151: { operation: 'wear_mind_shield', target: 'self', cooldownMs: 0, lifetime: 'until-used', blockedClauses: [
    "'Louder and easier to spot' has no source magnitude; it is exposed as the boolean isLoud(rt, actorId) for the noise and vision consumers.",
    'No mind-read producer exists in the lab; the block fires only through interceptMindEvent(rt, { recipientId, kind }).'] },
  D152: { operation: 'reveal_visited_path_at_anchor', target: 'anchor:self', cooldownMs: 15000, lifetime: 'phase', blockedClauses: [
    'No table-anchor mapping exists; any catalog anchor the holder stands at is accepted.',
    'Source does not say whether teammates can read the pinned board; the path is shown only to the holder.'] },
  D154: { operation: 'place_hidden_camera', target: 'anchor:self', cooldownMs: 15000, lifetime: 'phase', blockedClauses: [
    "The lab has no round identity separate from the phase; 'round ends' is the phase change.",
    'The camera triggers only through onMonsterCross(rt, { monsterId, fromNode, toNode }); true form is the monster’s species and kind.'] },
  D155: { operation: 'decode_message', target: 'message:<id>', cooldownMs: 15000, lifetime: 'phase', blockedClauses: [DIRECTOR_FED] },
  D157: { operation: 'mobile_truth_ask', target: 'question:<id>', cooldownMs: 0, lifetime: 'phase', blockedClauses: [DIRECTOR_FED] },
  D158: { operation: 'truth_test_monster_once_haunt', target: 'monster:<id>', cooldownMs: 0, lifetime: 'haunt', blockedClauses: [
    "A state.monsters entity is real unless the Director marks it a fake (recordDirector({ kind: 'decoy' })); no throw range is defined, so none is enforced."] },
  D159: { operation: 'supporting_monster_stand_down', target: 'monster:<id>', cooldownMs: 20000, durationMs: 10000, blockedClauses: [
    "The lab classifies supporting monsters only as kind 'swarm-weakling' (plus 'support' or 'servant' if a producer adds them); normal and boss monsters ignore the badge."] },
  D160: { operation: 'broadcast_true_clue', target: 'room', cooldownMs: 20000, lifetime: 'phase', blockedClauses: [
    "The true clue is Director-owned and must be fed through recordDirector({ kind: 'clue' }).", DIRECTOR_FED] },
  D162: { operation: 'greed_bargain', target: 'self', cooldownMs: 30000, lifetime: 'phase', blockedClauses: [
    'Item pickup stays in runtime.acquire: the calf grants one extra item through capacityBonus / consumeExtraItemGrant instead of moving an item itself.',
    'No monster speed-tier consumer exists in the lab; the +1 tier is exposed through monsterSpeedTierBonus(rt).'] },
  D167: { operation: 'truth_test_visible_monster', target: 'monster:<id>', cooldownMs: 15000, lifetime: 'phase', blockedClauses: [
    "'In view' has no camera authority in the lab; it is approximated as the holder's own or an adjacent anchor.",
    "A state.monsters entity is real unless the Director marks it a fake (recordDirector({ kind: 'decoy' }))."] },
  D168: { operation: 'forecast_next_node', target: 'self', cooldownMs: 15000, durationMs: 10000, blockedClauses: [
    "The reskin column says 'same job as Tarot D138' (a stale number: Tarot is D126), but this row's own effect states no true-or-false clause; it is implemented as a truthful 10s forecast."] },
  D178: { operation: 'stamp_fake_view', target: 'self', cooldownMs: 15000, durationMs: 10000, blockedClauses: [
    'The lab has no per-view ids; the stamp shows the holder the true view (blocksFakeView) for 10s whether or not a fake was up, so a refusal can never be used as a free truth test.'] }
};

const freezeDeep = x => { if (x && typeof x === 'object' && !Object.isFrozen(x)) { Object.values(x).forEach(freezeDeep); Object.freeze(x); } return x; };
const DATA = freezeDeep({
  version: VERSION, status: 'DRAFT', sourceDocument: SOURCE_FILE,
  items: SOURCE.map(([id, name, belief, uses, sanityCost, line, status, sourceText, primaryHaunt, counterTarget]) => ({
    id, name, belief, status, uses, sanityCost, source: { file: SOURCE_FILE, line }, sourceText, effectText: sourceText, primaryHaunt, counterTarget, ...MECH[id]
  }))
});
const ITEMS = new Map(DATA.items.map(row => [row.id, row]));

const TIME_LISTS = ['timed'];
const PHASE_LISTS = ['phaseEffects', 'readings', 'notices', 'cameras', 'escapes'];
const KEPT_LISTS = ['worn', 'onceUsed', 'trails', 'director'];
const STORE_LISTS = [...TIME_LISTS, ...PHASE_LISTS, ...KEPT_LISTS];
const READING_KIND = {
  D126: 'tarot', D127: 'visited-path', D152: 'visited-path', D132: 'claim-test', D155: 'message-test', D137: 'identity',
  D141: 'answer', D157: 'answer', D142: 'replay', D158: 'monster-truth', D167: 'monster-truth'
};
const NOTICE_KIND = { D130: 'announcement', D134: 'exposure', D160: 'broadcast', D154: 'sighting' };
const DIRECTOR_KINDS = ['object', 'claim', 'message', 'clue', 'answer', 'statement', 'event', 'identity', 'decoy'];
const IDENTITIES = ['genuine', 'traitor', 'copy'];
const MIND_STATUS_TYPES = new Set(['taunt', 'whisper']);
const MIND_BLOCK_KINDS = new Set(['mind-read', 'whisper']);
const GARBLED_KINDS = new Set(['whisper', 'fake-teammate-message', 'fake-teammate-taunt']);
const SPRAY_KINDS = new Set(['spray', 'splash', 'spit', 'acid']);
const SUPPORT_KINDS = new Set(['swarm-weakling', 'support', 'servant']);
const FORBIDDEN_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const STARTING_HALL = 'hall';
const MAX_ENTRIES = 64;
const MAX_DIRECTOR = 256;
const MAX_MONSTERS = 16;
const MAX_TRAIL = 64;
const MAX_TEXT = 280;

const clone = x => JSON.parse(JSON.stringify(x));
const fail = msg => { throw Error(msg); };
const time = n => Number.isFinite(n) && n >= 0;
const plain = x => x !== null && typeof x === 'object' && !Array.isArray(x) && [Object.prototype, null].includes(Object.getPrototypeOf(x));
const text = (x, max = 128) => typeof x === 'string' && x.length > 0 && x.length <= max;
// Lazy: catalog.cjs may require this module when the orchestrator wires it, so never read it at load.
const role = x => require('./catalog.cjs').roles.includes(x);
const emptyStore = () => Object.fromEntries(STORE_LISTS.map(k => [k, []]));
const monsterList = rt => Object.values(rt.state.monsters || {});
const live = rt => (rt?.state?.[STORE_KEY] && rt.state.lifecycle === 'RUNNING' ? rt.state[STORE_KEY] : null);
const exactKeys = (e, keys) => Object.keys(e).length === keys.length && keys.every(k => Object.hasOwn(e, k));

function itemDefinitions() {
  return DATA.items.map(row => ({
    id: row.id, name: row.name, status: row.status, uses: row.uses, cooldownMs: row.cooldownMs, cost: row.sanityCost,
    targets: [row.target], eligibleScenarios: 'any', source: `${row.source.file}:${row.source.line}`,
    effect: row.effectText, effectKey: row.operation,
    ...(row.durationMs !== undefined ? { durationMs: row.durationMs } : {}),
    ...(row.lifetime !== undefined ? { lifetime: row.lifetime } : {}),
    ...(row.pendingWeaponMode ? { pendingWeaponMode: { ...row.pendingWeaponMode } } : {}),
    scienceFringeEffect: true, blockedClauses: row.blockedClauses.slice()
  }));
}

function instanceIds() {
  return DATA.items.map(row => ({ id: `r2-${row.id.toLowerCase()}-01`, typeId: row.id }));
}

function ensure(rt) {
  if (!rt?.state) fail('Runtime state required');
  if (!plain(rt.state[STORE_KEY])) rt.state[STORE_KEY] = emptyStore();
  const s = rt.state[STORE_KEY];
  for (const k of STORE_LISTS) if (!Array.isArray(s[k])) s[k] = [];
  return s;
}

// A new round wipes effects but keeps the once-per-haunt ledger (D158), like truth-reveal-items.
function reset(rt) {
  if (!rt?.state) return;
  const kept = Array.isArray(rt.state[STORE_KEY]?.onceUsed) ? clone(rt.state[STORE_KEY].onceUsed) : [];
  rt.state[STORE_KEY] = { ...emptyStore(), onceUsed: kept };
}

function activeTime(list, now) {
  return Array.isArray(list) ? list.filter(x => x && Number.isFinite(x.expiresAt) && now < x.expiresAt) : [];
}

function activePhase(list, rt) {
  const phase = currentPhaseId(rt.state), roomId = rt.state.roomId;
  return Array.isArray(list) ? list.filter(x => x && x.roomId === roomId && x.phaseId === phase) : [];
}

function tick(rt) {
  const s = live(rt);
  if (!s) return 0;
  const now = rt.now();
  let removed = 0;
  for (const k of TIME_LISTS) {
    const before = Array.isArray(s[k]) ? s[k].length : 0;
    s[k] = activeTime(s[k], now);
    removed += before - s[k].length;
  }
  for (const k of PHASE_LISTS) {
    const before = Array.isArray(s[k]) ? s[k].length : 0;
    s[k] = activePhase(s[k], rt);
    removed += before - s[k].length;
  }
  return removed;
}

// ---- Rollback plumbing -----------------------------------------------------------

function restoreInPlace(target, snap) {
  for (const k of Object.keys(target)) delete target[k];
  Object.assign(target, snap);
}

const snapObject = obj => { if (!obj || typeof obj !== 'object') return () => {}; const snap = clone(obj); return () => restoreInPlace(obj, snap); };

function snapStore(rt) {
  const had = Object.hasOwn(rt.state, STORE_KEY), old = had ? clone(rt.state[STORE_KEY]) : undefined;
  return () => { if (had) rt.state[STORE_KEY] = old; else delete rt.state[STORE_KEY]; };
}

function snapEvents(rt) {
  const events = Array.isArray(rt.state.events) ? rt.state.events : null;
  if (!events) return () => {};
  const copy = events.slice();
  // Normal case: drop what was appended. If the 500-event log rotated, restore it whole.
  return () => { if (events[0] === copy[0]) events.splice(copy.length); else events.splice(0, events.length, ...copy); };
}

// Runs fn; on any throw the store and the event log are exactly as before.
function atomic(rt, fn, extraUndo = []) {
  const undo = [snapStore(rt), snapEvents(rt), ...extraUndo];
  try { return fn(); } catch (err) { for (const u of undo) u(); throw err; }
}

// ---- Director ledger (server-only producers; never player-reachable) ------------------

function directorShape(r) {
  if (!plain(r) || !DIRECTOR_KINDS.includes(r.kind) || !text(r.recordId)) return false;
  switch (r.kind) {
    case 'object': case 'claim': case 'message': return exactKeys(r, ['kind', 'recordId', 'text', 'real']) && text(r.text, MAX_TEXT) && typeof r.real === 'boolean';
    case 'clue': case 'event': return exactKeys(r, ['kind', 'recordId', 'text', 'used']) && text(r.text, MAX_TEXT) && typeof r.used === 'boolean';
    case 'answer': return exactKeys(r, ['kind', 'recordId', 'text']) && text(r.text, MAX_TEXT);
    case 'statement': return exactKeys(r, ['kind', 'recordId', 'text', 'originalText']) && text(r.text, MAX_TEXT) && text(r.originalText, MAX_TEXT);
    case 'identity': return exactKeys(r, ['kind', 'recordId', 'identity']) && IDENTITIES.includes(r.identity);
    case 'decoy': return exactKeys(r, ['kind', 'recordId', 'real', 'nodeRole']) && typeof r.real === 'boolean' && (r.nodeRole === null || role(r.nodeRole));
  }
  return false;
}

// Adds or replaces one Director fact. Re-recording a statement keeps its original wording so
// the Auditing Notebook can show whether the Director changed it.
function recordDirector(rt, input) {
  if (!rt?.state) fail('Runtime state required');
  if (!plain(input) || !DIRECTOR_KINDS.includes(input.kind)) fail('Invalid Director record');
  const { kind, recordId } = input;
  const prior = Array.isArray(rt.state[STORE_KEY]?.director) ? rt.state[STORE_KEY].director.find(r => r.kind === kind && r.recordId === recordId) : null;
  const record = {
    object: () => ({ kind, recordId, text: input.text, real: input.real }),
    claim: () => ({ kind, recordId, text: input.text, real: input.real }),
    message: () => ({ kind, recordId, text: input.text, real: input.real }),
    clue: () => ({ kind, recordId, text: input.text, used: false }),
    event: () => ({ kind, recordId, text: input.text, used: false }),
    answer: () => ({ kind, recordId, text: input.text }),
    statement: () => ({ kind, recordId, text: input.text, originalText: prior ? prior.originalText : input.text }),
    identity: () => ({ kind, recordId, identity: input.identity }),
    decoy: () => ({ kind, recordId, real: input.real, nodeRole: input.nodeRole ?? null })
  }[kind]();
  if (!directorShape(record)) fail('Invalid Director record');
  const store = ensure(rt);
  const idx = store.director.findIndex(r => r.kind === kind && r.recordId === recordId);
  if (idx >= 0) store.director[idx] = record;
  else if (store.director.length >= MAX_DIRECTOR) fail('Director ledger is full');
  else store.director.push(record);
  return true;
}

function removeDirector(rt, kind, recordId) {
  const list = rt?.state?.[STORE_KEY]?.director;
  if (!Array.isArray(list)) return false;
  const idx = list.findIndex(r => r.kind === kind && r.recordId === recordId);
  if (idx < 0) return false;
  list.splice(idx, 1);
  return true;
}

// Server-side inspection only: never send this to a client.
function directorRecords(rt) {
  return Array.isArray(rt?.state?.[STORE_KEY]?.director) ? clone(rt.state[STORE_KEY].director) : [];
}

// ---- Read-only hooks for overseer wiring -------------------------------------

function isMonsterStoodDown(rt, monsterId) {
  const s = live(rt);
  return Boolean(s && activeTime(s.timed, rt.now()).some(x => x.sourceId === 'D159' && x.monsterId === monsterId));
}

// D159: a stood-down monster does nothing. D138: no monster may follow the rocket's edge.
function canCross(rt, monsterId, fromNode, toNode) {
  const s = live(rt);
  if (!s) return true;
  if (isMonsterStoodDown(rt, monsterId)) return false;
  return !activePhase(s.escapes, rt).some(x => x.fromNode === fromNode && x.toNode === toNode);
}

function canTarget(rt, monsterId, actorId) {
  void actorId;
  return !isMonsterStoodDown(rt, monsterId);
}

// No item here lures; kept for the standard hook surface.
function activeLureAnchor() {
  return null;
}

// D146: the uniformed wearer cannot be panicked this phase.
function canApplyStatus(rt, { subjectType, subjectId, type } = {}) {
  const s = live(rt);
  if (!s || subjectType !== 'player' || type !== 'panic') return true;
  return !activePhase(s.phaseEffects, rt).some(x => x.sourceId === 'D146' && x.actorId === subjectId);
}

// D178: the stamped holder sees the true view.
function blocksFakeView(rt, subjectId) {
  const s = live(rt);
  return Boolean(s && activeTime(s.timed, rt.now()).some(x => x.sourceId === 'D178' && x.actorId === subjectId));
}

// D141: rooted while holding the cans (only while connected, alive, and still owning a D141 item).
function isMovementBlocked(rt, actorId) {
  const s = live(rt);
  if (!s) return false;
  const held = activePhase(s.phaseEffects, rt).some(x => x.sourceId === 'D141' && x.actorId === actorId);
  if (!held) return false;
  const actor = rt.state.players?.[actorId];
  if (actor && (!actor.connected || actor.health <= 0)) return false;
  if (rt.state.items && typeof rt.state.items === 'object') {
    const ownsCans = Object.values(rt.state.items).some(it => it && it.typeId === 'D141' && it.owner === actorId);
    if (!ownsCans) return false;
  }
  return true;
}

// Clear an actor's active D141 hold (e.g. on drop, down, or disconnect) so they can never soft-lock.
function clearActorHold(rt, actorId) {
  const s = rt?.state?.[STORE_KEY];
  if (!s || !Array.isArray(s.phaseEffects)) return false;
  const before = s.phaseEffects.length;
  s.phaseEffects = s.phaseEffects.filter(x => !(x.sourceId === 'D141' && x.actorId === actorId));
  if (s.phaseEffects.length === before) return false;
  if (typeof rt.event === 'function') rt.event('science-fringe-cans-lowered', actorId, { sourceId: 'D141' });
  return true;
}

// D125: whispers and fake-teammate messages come out unreadable this phase.
function garblesMonsterMessage(rt, kind) {
  const s = live(rt);
  return Boolean(s && GARBLED_KINDS.has(kind) && activePhase(s.phaseEffects, rt).some(x => x.sourceId === 'D125'));
}

const wears = (s, actorId, sourceId) => s.worn.some(x => x.actorId === actorId && x.sourceId === sourceId);

// D151: the foil hat makes its wearer louder and easier to spot.
function isLoud(rt, actorId) {
  const s = live(rt);
  return Boolean(s && wears(s, actorId, 'D151'));
}

// D162: one extra item while the bargain is open.
function capacityBonus(rt, actorId) {
  const s = live(rt);
  return s ? activePhase(s.phaseEffects, rt).filter(x => x.sourceId === 'D162' && x.actorId === actorId && !x.extraItemTaken).length : 0;
}

// D162: every calf raised this phase lifts the monster one speed tier.
function monsterSpeedTierBonus(rt, monsterId) {
  void monsterId;
  const s = live(rt);
  return s ? activePhase(s.phaseEffects, rt).filter(x => x.sourceId === 'D162').length : 0;
}

// ---- Mutating hooks (each is atomic: a throw leaves store and log untouched) ------------

// D133: call with the attack kind; only spray-type attacks are stopped.
function consumeHealthBlock(rt, actorId, amount, cause) {
  const s = live(rt);
  if (!s || !Number.isFinite(amount) || amount <= 0 || !SPRAY_KINDS.has(cause) || !wears(s, actorId, 'D133')) return null;
  return atomic(rt, () => {
    s.worn.splice(s.worn.findIndex(x => x.actorId === actorId && x.sourceId === 'D133'), 1);
    rt.event('science-fringe-spray-blocked', actorId, { sourceId: 'D133', attackKind: cause });
    return { blocked: true, reduced: 0, sourceId: 'D133' };
  });
}

// D151: call before a mind-read or whisper lands on recipientId; a worn hat eats it.
function interceptMindEvent(rt, { recipientId, kind } = {}) {
  const s = live(rt);
  if (!s || !MIND_BLOCK_KINDS.has(kind) || !wears(s, recipientId, 'D151')) return null;
  return atomic(rt, () => {
    s.worn.splice(s.worn.findIndex(x => x.actorId === recipientId && x.sourceId === 'D151'), 1);
    rt.event('science-fringe-mind-blocked', recipientId, { sourceId: 'D151', kind });
    return { blocked: true, sourceId: 'D151' };
  });
}

// D162: call when the holder takes the item that used the extra slot.
function consumeExtraItemGrant(rt, actorId) {
  const s = live(rt);
  const grant = s && activePhase(s.phaseEffects, rt).find(x => x.sourceId === 'D162' && x.actorId === actorId && !x.extraItemTaken);
  if (!grant) return null;
  return atomic(rt, () => {
    grant.extraItemTaken = true;
    rt.event('science-fringe-extra-item-taken', actorId, { sourceId: 'D162' });
    return { consumed: true, sourceId: 'D162' };
  });
}

// D138: the no-follow edge ends when the escaper moves again.
function onMove(rt, actorId) {
  const s = live(rt);
  if (!s) return null;
  const before = s.escapes.length;
  s.escapes = s.escapes.filter(x => x.actorId !== actorId);
  return before === s.escapes.length ? null : { clearedEscape: true };
}

// D127/D152 trail + D154 camera. Call after every real monster crossing.
function onMonsterCross(rt, { monsterId, fromNode, toNode } = {}) {
  if (rt?.state?.lifecycle !== 'RUNNING') return null;
  const monster = rt.state.monsters?.[monsterId];
  if (!monster || !text(monsterId) || !role(toNode)) return null;
  return atomic(rt, () => {
    const s = ensure(rt);
    let trail = s.trails.find(t => t.monsterId === monsterId);
    if (!trail) {
      if (s.trails.length >= MAX_MONSTERS) s.trails.shift();
      trail = { monsterId, nodes: role(fromNode) ? [fromNode] : [] };
      s.trails.push(trail);
    }
    if (trail.nodes[trail.nodes.length - 1] !== toNode) trail.nodes.push(toNode);
    if (trail.nodes.length > MAX_TRAIL) trail.nodes.splice(0, trail.nodes.length - MAX_TRAIL);

    const now = rt.now(), triggered = [];
    const tripped = activePhase(s.cameras, rt).filter(c => c.anchorId === toNode || c.anchorId === fromNode);
    s.cameras = s.cameras.filter(c => !tripped.includes(c));
    for (const cam of tripped) {
      const form = { monsterId, species: text(monster.species, 64) ? monster.species : null, monsterKind: text(monster.kind, 64) ? monster.kind : null, anchorId: cam.anchorId };
      if (s.notices.length >= MAX_ENTRIES) s.notices.shift();
      s.notices.push({ ...form, at: now, actorId: cam.actorId, roomId: cam.roomId, phaseId: cam.phaseId, sourceId: 'D154' });
      // Public by design: the whole group sees the true form and gets the ping.
      rt.event('science-fringe-camera-triggered', cam.actorId, { sourceId: 'D154', ...form });
      triggered.push(form);
    }
    return { triggered };
  });
}

// ---- Item use ------------------------------------------------------------------

function isAdjacent(rt, from, to) {
  return from !== to && Array.isArray(rt.room?.graph?.edges) && rt.room.graph.edges.some(e => Array.isArray(e) && ((e[0] === from && e[1] === to) || (e[0] === to && e[1] === from)));
}

function statusLists(rt) {
  return [rt.state.worldEffects?.statuses, rt.state.statusCleanseItems?.statuses, rt.state.worldEffectsDev?.externalStatuses].filter(Array.isArray);
}

function hauntKey(state) {
  const id = state.extensions?.campaign?.runId || state.campaign?.runId || state.id;
  return text(id) ? id : null;
}

function visitedPaths(rt, store) {
  return monsterList(rt).slice(0, MAX_MONSTERS).map(m => {
    const recorded = store.trails.find(t => t.monsterId === m.id)?.nodes;
    const nodes = (recorded && recorded.length ? recorded : [m.previousNode]).filter(role);
    if (role(m.nodeRole) && nodes[nodes.length - 1] !== m.nodeRole) nodes.push(m.nodeRole);
    return { monsterId: m.id, nodes };
  }).filter(p => p.nodes.length);
}

// Whether a named monster is a Director fake. A state.monsters entity is real unless marked.
function classify(rt, store, monsterId) {
  const decoy = store.director.find(r => r.kind === 'decoy' && r.recordId === monsterId), monster = rt.state.monsters?.[monsterId];
  if (!decoy && !monster) fail('Unknown monster');
  return { isFake: decoy ? !decoy.real : false, nodeRole: monster ? monster.nodeRole : decoy.nodeRole };
}

// ponytail: seeded even coin, guessable by anyone who knows the session id, item id and server
// clock; swap for a Director call or a server secret if the gamble ever needs to resist cheats.
function tarotDraw(rt, item, monster, now) {
  const digest = createHash('sha256').update(`${rt.state.id}|${item.id}|${item.uses}|${now}`).digest();
  if (digest[0] & 1) return monster.nextNode;
  const roles = require('./catalog.cjs').roles.filter(n => n !== monster.nextNode);
  const near = roles.filter(n => isAdjacent(rt, monster.nodeRole, n));
  const pool = near.length ? near : roles.filter(n => n !== monster.nodeRole);
  // With nowhere else to point, even a lying card has to show the true node.
  return pool.length ? pool[digest[1] % pool.length] : monster.nextNode;
}

function resolveReveal(rt, entry) {
  if (entry.sourceId === 'D168') {
    return { monsters: monsterList(rt).slice(0, MAX_MONSTERS).map(m => ({ monsterId: m.id, nextNode: role(m.nextNode) ? m.nextNode : null })) };
  }
  return {
    anchorId: entry.anchorId,
    monsters: monsterList(rt).filter(m => m.nodeRole === entry.anchorId).slice(0, MAX_MONSTERS).map(m => ({ monsterId: m.id, species: m.species ?? null, kind: m.kind ?? null })),
    hiddenItems: Object.values(rt.state.items || {}).filter(it => it && it.owner === null && !it.found && it.nodeRole === entry.anchorId)
      .slice(0, MAX_ENTRIES).map(it => ({ itemId: it.id, typeId: it.typeId }))
  };
}

const idAfter = (target, prefix, msg) => {
  if (typeof target !== 'string' || !target.startsWith(prefix) || target.length <= prefix.length || target.length > prefix.length + 128) fail(msg);
  return target.slice(prefix.length);
};
const needTarget = (target, want) => { if (target !== want) fail('Invalid item target'); };
const needOwnAnchor = (actor, target, msg) => { if (!role(actor.nodeRole) || target !== `anchor:${actor.nodeRole}`) fail(msg); };
const add = (list, entry) => { if (list.length >= MAX_ENTRIES) fail('Science/fringe effect limit reached'); list.push(entry); };
const addNotice = (store, entry) => { if (store.notices.length >= MAX_ENTRIES) store.notices.shift(); store.notices.push(entry); };

// Readings are private one-off results; a new one from the same item replaces the holder's last.
function read(ctx, fields) {
  const { store, actorId, row, now, scope } = ctx;
  store.readings = store.readings.filter(x => x.actorId !== actorId || x.sourceId !== row.id);
  add(store.readings, { actorId, ...fields, readAt: now, ...scope, sourceId: row.id });
  return { secret: clone(fields) };
}

function phaseEffect(ctx, extra, already) {
  const { rt, store, actorId, row, scope } = ctx;
  if (already(activePhase(store.phaseEffects, rt).filter(x => x.sourceId === row.id))) fail(`${row.name} is already active this phase`);
  add(store.phaseEffects, { actorId, ...extra, ...scope, sourceId: row.id });
}

function wear(ctx) {
  const { store, actorId, row, target } = ctx;
  needTarget(target, 'self');
  if (wears(store, actorId, row.id)) fail(`${row.name} is already worn`);
  add(store.worn, { actorId, sourceId: row.id });
  return {};
}

function directorTest(ctx, prefix, kinds) {
  const recordId = idAfter(ctx.target, prefix, 'Choose something the Director has put in the room');
  const rec = ctx.store.director.find(r => kinds.includes(r.kind) && r.recordId === recordId);
  if (!rec) fail('The Director has made no such claim');
  return read(ctx, { recordId, real: rec.real });
}

function truthAsk(ctx) {
  const recordId = idAfter(ctx.target, 'question:', 'Choose a question the Director can answer');
  const rec = ctx.store.director.find(r => r.kind === 'answer' && r.recordId === recordId);
  if (!rec) fail('The Director has no truthful answer recorded for that question');
  return { pub: { questionId: recordId }, ...read(ctx, { recordId, text: rec.text }) };
}

function truthTest(ctx, mustSee) {
  const { rt, store, actor, target } = ctx;
  const monsterId = idAfter(target, 'monster:', 'Choose a named monster');
  const { isFake, nodeRole } = classify(rt, store, monsterId);
  if (mustSee && nodeRole !== actor.nodeRole && !isAdjacent(rt, actor.nodeRole, nodeRole)) fail('The monster must be in view');
  return { pub: { monsterId }, ...read(ctx, { monsterId, isFake }) };
}

function visitedPath(ctx, extra = {}) {
  const paths = visitedPaths(ctx.rt, ctx.store);
  if (!paths.length) fail('No monster path to chart');
  return read(ctx, { ...extra, paths });
}

// Uses the oldest unused Director record of one kind and tells the whole group.
function publish(ctx, kind, none) {
  const { store, actorId, row, target, now, scope } = ctx;
  needTarget(target, 'room');
  const rec = store.director.find(r => r.kind === kind && !r.used);
  if (!rec) fail(none);
  rec.used = true;
  addNotice(store, { recordId: rec.recordId, text: rec.text, at: now, actorId, ...scope, sourceId: row.id });
  return { pub: { recordId: rec.recordId, text: rec.text } };
}

function timedReveal(ctx, extra = {}) {
  const { rt, store, actorId, row, now } = ctx;
  const entry = { actorId, ...extra, expiresAt: now + row.durationMs, sourceId: row.id };
  add(store.timed, entry);
  // Actor-only: what is seen stays out of the event log.
  return { pub: { expiresAt: entry.expiresAt }, secret: resolveReveal(rt, entry) };
}

// Each operation returns { pub, secret }: pub goes to the event log, secret only to the caller.
const OPS = {
  garble_monster_messages(ctx) {
    needTarget(ctx.target, 'room');
    phaseEffect(ctx, {}, active => active.length > 0);
    return {};
  },
  gamble_next_node(ctx) {
    const { rt, item, target, now } = ctx;
    const monster = rt.state.monsters?.[idAfter(target, 'monster:', 'Choose a named monster')];
    if (!monster) fail('Unknown monster');
    if (!role(monster.nextNode)) fail('That monster has no next node to predict');
    return { pub: { monsterId: monster.id }, ...read(ctx, { monsterId: monster.id, predictedNode: tarotDraw(rt, item, monster, now) }) };
  },
  reveal_visited_path(ctx) {
    needTarget(ctx.target, 'self');
    return visitedPath(ctx);
  },
  reveal_visited_path_at_anchor(ctx) {
    needOwnAnchor(ctx.actor, ctx.target, 'Stand at your selected anchor to pin the board');
    return visitedPath(ctx, { anchorId: ctx.actor.nodeRole });
  },
  announce_next_event: ctx => publish(ctx, 'event', 'The Director has no upcoming event to announce'),
  broadcast_true_clue: ctx => publish(ctx, 'clue', 'The Director has no true clue to broadcast'),
  telescope_distant_anchor(ctx) {
    if (ctx.actor.nodeRole !== STARTING_HALL) fail('The Telescope only works from the Starting Hall');
    const anchorId = idAfter(ctx.target, 'anchor:', 'Point the Telescope at a distant anchor');
    if (!role(anchorId) || anchorId === STARTING_HALL) fail('Point the Telescope at a distant anchor');
    return timedReveal(ctx, { anchorId });
  },
  forecast_next_node(ctx) {
    needTarget(ctx.target, 'self');
    if (!monsterList(ctx.rt).length) fail('No monster to forecast');
    ctx.store.timed = ctx.store.timed.filter(x => x.sourceId !== ctx.row.id || x.actorId !== ctx.actorId);
    return timedReveal(ctx);
  },
  test_object_or_claim: ctx => directorTest(ctx, 'claim:', ['object', 'claim']),
  decode_message: ctx => directorTest(ctx, 'message:', ['message']),
  wear_spray_shield: wear,
  wear_mind_shield: wear,
  prove_claim_false(ctx) {
    const { rt, store, actorId, row, target, now, scope } = ctx;
    const recordId = idAfter(target, 'claim:', 'Choose a Director claim in the room');
    const rec = store.director.find(r => r.kind === 'claim' && r.recordId === recordId);
    if (!rec) fail('The Director has made no such claim');
    if (activePhase(store.notices, rt).some(x => x.sourceId === row.id && x.recordId === recordId)) fail('That lie is already exposed');
    if (rec.real) return { pub: { recordId, exposed: false } };
    addNotice(store, { recordId, text: rec.text, at: now, actorId, ...scope, sourceId: row.id });
    return { pub: { recordId, exposed: true } };
  },
  reveal_true_identity(ctx) {
    const playerId = idAfter(ctx.target, 'player:', 'Choose a player to test');
    if (!ctx.rt.state.players?.[playerId]) fail('Unknown player');
    const rec = ctx.store.director.find(r => r.kind === 'identity' && r.recordId === playerId);
    if (!rec) fail('The Director holds no identity record for that player');
    return { pub: { targetId: playerId }, ...read(ctx, { playerId, identity: rec.identity }) };
  },
  rocket_escape(ctx) {
    const { rt, store, actor, actorId, row, target, scope } = ctx;
    const fromNode = actor.nodeRole, toNode = idAfter(target, 'anchor:', 'Choose a neighbouring anchor to escape to');
    if (!role(toNode) || !isAdjacent(rt, fromNode, toNode)) fail('Rocket Token needs a neighbouring anchor');
    if (rt.state.objective?.holds?.[actorId]) fail('Let go of your objective hold before launching the rocket');
    const brokenGrabs = [];
    for (const m of monsterList(rt)) if (m.targetId === actorId) { m.targetId = null; brokenGrabs.push(m.id); }
    actor.nodeRole = toNode;
    store.escapes = store.escapes.filter(x => x.actorId !== actorId);
    add(store.escapes, { actorId, fromNode, toNode, ...scope, sourceId: row.id });
    return { pub: { fromNode, toNode, brokenGrabs } };
  },
  cancel_taunt_or_whisper({ rt, actor, actorId, target, now }) {
    needTarget(target, 'self');
    const mine = e => e && MIND_STATUS_TYPES.has(e.type) && (!Number.isFinite(e.expiresAt) || now < e.expiresAt)
      && ((e.subjectType === 'player' && e.subjectId === actorId) || (e.subjectType === 'anchor' && e.type === 'whisper' && e.subjectId === actor.nodeRole));
    for (const list of statusLists(rt)) {
      const idx = list.findIndex(mine);
      if (idx >= 0) return { pub: { cancelledType: list.splice(idx, 1)[0].type } };
    }
    return fail('No taunt or whisper to cancel');
  },
  still_truth_ask(ctx) {
    const result = truthAsk(ctx);
    phaseEffect(ctx, {}, active => active.some(x => x.actorId === ctx.actorId));
    return result;
  },
  mobile_truth_ask: truthAsk,
  replay_last_statement(ctx) {
    needTarget(ctx.target, 'room');
    const rec = ctx.store.director.filter(r => r.kind === 'statement').pop();
    if (!rec) fail('The Director has made no statement to replay');
    return read(ctx, { recordId: rec.recordId, originalText: rec.originalText, currentText: rec.text, changed: rec.originalText !== rec.text });
  },
  phase_panic_guard(ctx) {
    needTarget(ctx.target, 'self');
    phaseEffect(ctx, {}, active => active.some(x => x.actorId === ctx.actorId));
    return {};
  },
  place_hidden_camera({ rt, store, actor, actorId, row, target, scope }) {
    needOwnAnchor(actor, target, 'Stand at your selected anchor to place the camera');
    if (activePhase(store.cameras, rt).some(x => x.anchorId === actor.nodeRole)) fail('A camera already watches that anchor');
    add(store.cameras, { anchorId: actor.nodeRole, actorId, ...scope, sourceId: row.id });
    return { pub: { anchorId: actor.nodeRole } };
  },
  truth_test_monster_once_haunt(ctx) {
    const { rt, store, actorId, row } = ctx, hauntId = hauntKey(rt.state);
    if (!hauntId) fail('Current haunt identity is unavailable');
    if (store.onceUsed.some(x => x.actorId === actorId && x.hauntId === hauntId && x.sourceId === row.id)) fail('Chemtrail Sample was already thrown this haunt');
    const result = truthTest(ctx, false);
    add(store.onceUsed, { actorId, hauntId, sourceId: row.id });
    return result;
  },
  truth_test_visible_monster: ctx => truthTest(ctx, true),
  supporting_monster_stand_down({ rt, store, actorId, row, target, now }) {
    const monster = rt.state.monsters?.[idAfter(target, 'monster:', 'Choose a named monster')];
    if (!monster) fail('Unknown monster');
    if (!SUPPORT_KINDS.has(monster.kind)) fail('Only a supporting monster or servant obeys the badge');
    if (isMonsterStoodDown(rt, monster.id)) fail('That monster is already standing down');
    monster.targetId = null;
    const expiresAt = now + row.durationMs;
    add(store.timed, { actorId, monsterId: monster.id, expiresAt, sourceId: row.id });
    return { pub: { monsterId: monster.id, expiresAt } };
  },
  greed_bargain(ctx) {
    needTarget(ctx.target, 'self');
    phaseEffect(ctx, { extraItemTaken: false }, active => active.some(x => x.actorId === ctx.actorId && !x.extraItemTaken));
    return { pub: { extraItems: 1, speedTierBonus: 1 } };
  },
  stamp_fake_view({ store, actorId, row, target, now }) {
    needTarget(target, 'self');
    store.timed = store.timed.filter(x => x.sourceId !== row.id || x.actorId !== actorId);
    const expiresAt = now + row.durationMs;
    add(store.timed, { actorId, expiresAt, sourceId: row.id });
    return { pub: { expiresAt } };
  }
};

// D141: lowering the cans is free and works even when the item is spent or cooling down.
function lowerCans(rt, actorId) {
  const s = live(rt), held = s && activePhase(s.phaseEffects, rt).find(x => x.sourceId === 'D141' && x.actorId === actorId);
  if (!held) fail('You are not holding the E-Meter Cans');
  return atomic(rt, () => {
    s.phaseEffects.splice(s.phaseEffects.indexOf(held), 1);
    rt.event('science-fringe-cans-lowered', actorId, { sourceId: 'D141' });
    return { sourceId: 'D141', operation: 'still_truth_ask', released: true };
  });
}

function useItem(rt, { actorId, itemId, target } = {}) {
  if (rt?.state?.lifecycle !== 'RUNNING') fail('Scenario is not running');
  const actor = rt.state.players?.[actorId], item = rt.state.items?.[itemId];
  if (!actor || !actor.connected) fail('Connected participant required');
  if (actor.health <= 0) fail('Downed participants cannot act');
  if (!item || item.owner !== actorId || !Array.isArray(actor.inventory) || !actor.inventory.includes(itemId)) fail('Item not owned');
  const row = ITEMS.get(item.typeId);
  if (!row) fail('Unknown science/fringe item');
  const now = rt.now();
  if (!time(now)) fail('Invalid runtime clock');
  if (row.id === 'D141' && target === 'release') return lowerCans(rt, actorId);
  if (item.spent || item.uses <= 0) fail('Item exhausted');
  if (now < (item.readyAt || 0)) fail('Item cooling down');
  if (actor.sanity < row.sanityCost) fail('Insufficient Sanity');

  // Snapshot everything an operation may touch; a failed use leaves no trace.
  const oldSanity = actor.sanity, oldNode = actor.nodeRole;
  const undo = [
    () => { actor.sanity = oldSanity; actor.nodeRole = oldNode; }, snapObject(item),
    ...monsterList(rt).map(snapObject),
    snapObject(rt.state.worldEffects), snapObject(rt.state.statusCleanseItems), snapObject(rt.state.worldEffectsDev)
  ];
  return atomic(rt, () => {
    const store = ensure(rt);
    const scope = { roomId: rt.state.roomId, phaseId: currentPhaseId(rt.state) };
    if (!text(scope.roomId) || !text(scope.phaseId)) fail('Room and phase identity are unavailable');
    const { pub = {}, secret = null } = OPS[row.operation]({ rt, row, store, actor, actorId, item, target, now, scope });
    const result = { sourceId: row.id, operation: row.operation, ...pub };

    actor.sanity -= row.sanityCost;
    item.uses--;
    item.spent = item.uses === 0;
    item.readyAt = now + row.cooldownMs;
    rt.event(EVENT_USED, actorId, { itemId, ...(row.privateTarget ? {} : { target }), usesRemaining: item.uses, ...result });
    return secret ? { ...result, ...secret } : result;
  }, undo);
}

// ---- Checkpoints ---------------------------------------------------------------

// Rejects anything JSON could smuggle in: odd prototypes, poisoned keys, non-finite numbers, deep or huge trees.
function assertSafeTree(value, depth = 0) {
  if (depth > 6) fail('Invalid science/fringe checkpoint: nesting too deep');
  if (typeof value === 'number') { if (!Number.isFinite(value)) fail('Invalid science/fringe checkpoint: non-finite number'); return; }
  if (typeof value === 'string') { if (value.length > 512) fail('Invalid science/fringe checkpoint: oversized text'); return; }
  if (value === null || typeof value === 'boolean') return;
  if (Array.isArray(value)) {
    if (value.length > MAX_DIRECTOR) fail('Invalid science/fringe checkpoint: oversized list');
    for (const x of value) assertSafeTree(x, depth + 1);
    return;
  }
  if (!plain(value)) fail('Invalid science/fringe checkpoint: unsupported value');
  for (const key of Object.keys(value)) {
    if (FORBIDDEN_KEYS.has(key)) fail(`Invalid science/fringe checkpoint: forbidden key ${key}`);
    assertSafeTree(value[key], depth + 1);
  }
}

const SCOPE_KEYS = ['roomId', 'phaseId'];
const NOTICE_KEYS = ['recordId', 'text', 'at', 'actorId'];
const pathsOk = (paths, v) => Array.isArray(paths) && paths.length > 0 && paths.length <= MAX_MONSTERS && paths.every(p =>
  plain(p) && exactKeys(p, ['monsterId', 'nodes']) && v.monster(p.monsterId) && Array.isArray(p.nodes) && p.nodes.length > 0 && p.nodes.length <= MAX_TRAIL + 1 && p.nodes.every(role));

// [extra keys, check] per list and source item. Every entry also carries sourceId, and phase lists carry roomId + phaseId.
const SHAPES = {
  timed: {
    D131: [['actorId', 'anchorId', 'expiresAt'], (e, v) => v.player(e.actorId) && role(e.anchorId) && e.anchorId !== STARTING_HALL && v.expiry(e)],
    D168: [['actorId', 'expiresAt'], (e, v) => v.player(e.actorId) && v.expiry(e)],
    D159: [['actorId', 'monsterId', 'expiresAt'], (e, v) => v.player(e.actorId) && v.monster(e.monsterId) && v.expiry(e)],
    D178: [['actorId', 'expiresAt'], (e, v) => v.player(e.actorId) && v.expiry(e)]
  },
  phaseEffects: {
    D125: [['actorId'], (e, v) => v.player(e.actorId)],
    D146: [['actorId'], (e, v) => v.player(e.actorId)],
    D141: [['actorId'], (e, v) => v.player(e.actorId)],
    D162: [['actorId', 'extraItemTaken'], (e, v) => v.player(e.actorId) && typeof e.extraItemTaken === 'boolean']
  },
  readings: {
    D126: [['actorId', 'monsterId', 'predictedNode', 'readAt'], (e, v) => v.monster(e.monsterId) && role(e.predictedNode)],
    D127: [['actorId', 'paths', 'readAt'], (e, v) => pathsOk(e.paths, v)],
    D152: [['actorId', 'anchorId', 'paths', 'readAt'], (e, v) => role(e.anchorId) && pathsOk(e.paths, v)],
    D132: [['actorId', 'recordId', 'real', 'readAt'], e => text(e.recordId) && typeof e.real === 'boolean'],
    D155: [['actorId', 'recordId', 'real', 'readAt'], e => text(e.recordId) && typeof e.real === 'boolean'],
    D137: [['actorId', 'playerId', 'identity', 'readAt'], (e, v) => v.player(e.playerId) && IDENTITIES.includes(e.identity)],
    D141: [['actorId', 'recordId', 'text', 'readAt'], e => text(e.recordId) && text(e.text, MAX_TEXT)],
    D157: [['actorId', 'recordId', 'text', 'readAt'], e => text(e.recordId) && text(e.text, MAX_TEXT)],
    D142: [['actorId', 'recordId', 'originalText', 'currentText', 'changed', 'readAt'],
      e => text(e.recordId) && text(e.originalText, MAX_TEXT) && text(e.currentText, MAX_TEXT) && e.changed === (e.originalText !== e.currentText)],
    D158: [['actorId', 'monsterId', 'isFake', 'readAt'], e => text(e.monsterId) && typeof e.isFake === 'boolean'],
    D167: [['actorId', 'monsterId', 'isFake', 'readAt'], e => text(e.monsterId) && typeof e.isFake === 'boolean']
  },
  notices: {
    D130: [NOTICE_KEYS, (e, v) => text(e.recordId) && text(e.text, MAX_TEXT) && v.past(e.at) && v.player(e.actorId)],
    D134: [NOTICE_KEYS, (e, v) => text(e.recordId) && text(e.text, MAX_TEXT) && v.past(e.at) && v.player(e.actorId)],
    D160: [NOTICE_KEYS, (e, v) => text(e.recordId) && text(e.text, MAX_TEXT) && v.past(e.at) && v.player(e.actorId)],
    D154: [['monsterId', 'species', 'monsterKind', 'anchorId', 'at', 'actorId'], (e, v) => v.monster(e.monsterId) && (e.species === null || text(e.species, 64))
      && (e.monsterKind === null || text(e.monsterKind, 64)) && role(e.anchorId) && v.past(e.at) && v.player(e.actorId)]
  },
  cameras: { D154: [['anchorId', 'actorId'], (e, v) => role(e.anchorId) && v.player(e.actorId)] },
  escapes: { D138: [['actorId', 'fromNode', 'toNode'], (e, v) => v.player(e.actorId) && role(e.fromNode) && role(e.toNode) && e.fromNode !== e.toNode] },
  worn: { D133: [['actorId'], (e, v) => v.player(e.actorId)], D151: [['actorId'], (e, v) => v.player(e.actorId)] },
  onceUsed: { D158: [['actorId', 'hauntId'], e => text(e.actorId) && text(e.hauntId)] }
};
// Every reading also needs a known holder and a reading time that is not in the future.
for (const shape of Object.values(SHAPES.readings)) {
  const check = shape[1];
  shape[1] = (e, v) => v.player(e.actorId) && v.past(e.readAt) && check(e, v);
}

// Static deep validation; with rt it also checks players, monsters and clock bounds.
function validateState(store, rt) {
  if (store === undefined) return true;
  if (!plain(store)) fail('Invalid science/fringe checkpoint store');
  assertSafeTree(store);
  for (const k of Object.keys(store)) if (!STORE_LISTS.includes(k)) fail(`Unknown science/fringe checkpoint list ${k}`);
  const players = rt?.state?.players, monsters = rt?.state?.monsters;
  const now = rt && typeof rt.now === 'function' ? rt.now() : null;
  const v = {
    player: id => text(id) && (!players || Object.hasOwn(players, id)),
    monster: id => text(id) && (!monsters || Object.hasOwn(monsters, id)),
    past: at => time(at) && (now === null || at <= now),
    expiry: e => time(e.expiresAt) && (now === null || e.expiresAt <= now + ITEMS.get(e.sourceId).durationMs)
  };
  const unique = (list, keyOf, label) => { if (new Set(list.map(keyOf)).size !== list.length) fail(`Invalid science/fringe checkpoint: duplicate ${label}`); };
  for (const k of STORE_LISTS) {
    const list = store[k];
    if (!Array.isArray(list) || list.length > (k === 'director' ? MAX_DIRECTOR : MAX_ENTRIES)) fail(`Invalid science/fringe checkpoint ${k}`);
    if (list.some(e => !plain(e))) fail(`Invalid science/fringe entry in ${k}`);
    if (k === 'director') {
      if (!list.every(directorShape)) fail('Invalid science/fringe entry in director');
    } else if (k === 'trails') {
      if (!list.every(e => exactKeys(e, ['monsterId', 'nodes']) && v.monster(e.monsterId) && Array.isArray(e.nodes) && e.nodes.length <= MAX_TRAIL && e.nodes.every(role))) fail('Invalid science/fringe entry in trails');
    } else {
      for (const e of list) {
        const shape = Object.hasOwn(SHAPES[k], e.sourceId) ? SHAPES[k][e.sourceId] : null;
        const keys = shape && [...shape[0], ...(PHASE_LISTS.includes(k) ? SCOPE_KEYS : []), 'sourceId'];
        if (!shape || !exactKeys(e, keys) || (PHASE_LISTS.includes(k) && !(text(e.roomId) && text(e.phaseId))) || !shape[1](e, v)) fail(`Invalid science/fringe entry in ${k}`);
      }
    }
  }
  unique(store.director, r => `${r.kind}\n${r.recordId}`, 'Director record');
  unique(store.trails, t => t.monsterId, 'trail');
  unique(store.worn, w => `${w.sourceId}\n${w.actorId}`, 'worn item');
  unique(store.onceUsed, u => `${u.sourceId}\n${u.hauntId}\n${u.actorId}`, 'once-per-haunt use');
  return true;
}

function pack(rt) {
  const store = rt?.state?.[STORE_KEY];
  if (store === undefined) return null;
  validateState(store, rt);
  return { version: VERSION, store: clone(store) };
}

// Validates fully before touching state. By default it prunes dead entries and logs the
// restore; suppressConsequences installs the checkpoint verbatim with no event.
function unpack(rt, data, { suppressConsequences = false } = {}) {
  if (!rt?.state) fail('Runtime state required');
  if (data === null || data === undefined) {
    delete rt.state[STORE_KEY];
    return { restored: false, pruned: 0 };
  }
  if (!plain(data) || !exactKeys(data, ['version', 'store']) || data.version !== VERSION || data.store === undefined) fail('Invalid science/fringe checkpoint');
  validateState(data.store, rt);
  const restored = clone(data.store);
  if (suppressConsequences) {
    rt.state[STORE_KEY] = restored;
    return { restored: true, pruned: 0 };
  }
  return atomic(rt, () => {
    rt.state[STORE_KEY] = restored;
    const pruned = tick(rt);
    rt.event('science-fringe-items-restored', null, { pruned });
    return { restored: true, pruned };
  });
}

// ---- Per-viewer view -----------------------------------------------------------

const PRIVATE_KEYS = ['actorId', 'roomId', 'phaseId'];
const strip = entry => Object.fromEntries(Object.entries(clone(entry)).filter(([k]) => !PRIVATE_KEYS.includes(k)));

function publicSummary(rt, viewerId = null) {
  const s = live(rt);
  if (!s) {
    return {
      readings: [], reveals: [], sprayShieldWorn: false, foilHatWorn: false, loud: false, panicGuarded: false, trueViewActive: false,
      movementBlocked: false, extraItemSlots: 0, messagesGarbled: false, announcements: [], exposures: [], broadcasts: [], sightings: [],
      cameraAnchors: [], stoodDownMonsterIds: [], monsterSpeedTierBonus: 0,
      availableDirectorTargets: { claimIds: [], questionIds: [], messageIds: [] }
    };
  }
  const now = rt.now(), timed = activeTime(s.timed, now), notices = activePhase(s.notices, rt);
  const noticesOf = kind => notices.filter(x => NOTICE_KIND[x.sourceId] === kind).map(x => ({ kind, ...strip(x) }));
  const directorIdsOf = kind => [...new Set((s.director || []).filter(r => r.kind === kind).map(r => r.recordId))];
  return {
    // Private: only the holder sees these.
    readings: activePhase(s.readings, rt).filter(x => x.actorId === viewerId).map(x => ({ kind: READING_KIND[x.sourceId], ...strip(x) })),
    reveals: timed.filter(x => x.actorId === viewerId && ['D131', 'D168'].includes(x.sourceId))
      .map(x => ({ sourceId: x.sourceId, kind: x.sourceId === 'D131' ? 'telescope' : 'forecast', expiresAt: x.expiresAt, ...resolveReveal(rt, x) })),
    sprayShieldWorn: wears(s, viewerId, 'D133'),
    foilHatWorn: wears(s, viewerId, 'D151'),
    loud: isLoud(rt, viewerId),
    panicGuarded: !canApplyStatus(rt, { subjectType: 'player', subjectId: viewerId, type: 'panic' }),
    trueViewActive: blocksFakeView(rt, viewerId),
    movementBlocked: isMovementBlocked(rt, viewerId),
    extraItemSlots: capacityBonus(rt, viewerId),
    // Public by design.
    messagesGarbled: garblesMonsterMessage(rt, 'whisper'),
    announcements: noticesOf('announcement'),
    exposures: noticesOf('exposure'),
    broadcasts: noticesOf('broadcast'),
    sightings: noticesOf('sighting'),
    cameraAnchors: [...new Set(activePhase(s.cameras, rt).map(x => x.anchorId))],
    stoodDownMonsterIds: [...new Set(timed.filter(x => x.sourceId === 'D159').map(x => x.monsterId))],
    monsterSpeedTierBonus: monsterSpeedTierBonus(rt),
    // Public IDs only (never truth flags or secret text) so UI target pickers can populate claim/question/message targets.
    availableDirectorTargets: {
      claimIds: directorIdsOf('claim'),
      questionIds: directorIdsOf('answer'),
      messageIds: directorIdsOf('message')
    }
  };
}

// Strict allow-list: whatever a caller bolts onto one of this module's events, a viewer only ever
// receives the public fields. The holder additionally keeps the target they chose.
const EVENT_KEYS = {
  [EVENT_USED]: ['itemId', 'usesRemaining', 'sourceId', 'operation', 'expiresAt', 'anchorId', 'recordId', 'text', 'exposed', 'targetId', 'questionId',
    'monsterId', 'fromNode', 'toNode', 'brokenGrabs', 'cancelledType', 'extraItems', 'speedTierBonus'],
  'science-fringe-camera-triggered': ['sourceId', 'monsterId', 'species', 'monsterKind', 'anchorId'],
  'science-fringe-spray-blocked': ['sourceId', 'attackKind'],
  'science-fringe-mind-blocked': ['sourceId', 'kind'],
  'science-fringe-extra-item-taken': ['sourceId'],
  'science-fringe-cans-lowered': ['sourceId'],
  'science-fringe-items-restored': ['pruned']
};

function redactEvent(event, viewerId) {
  if (!plain(event) || !Object.hasOwn(EVENT_KEYS, event.type)) return event;
  const keep = ['at', 'type', 'actor', ...EVENT_KEYS[event.type]];
  if (event.type === EVENT_USED && (event.actor === viewerId || !ITEMS.get(event.sourceId)?.privateTarget)) keep.push('target');
  return Object.fromEntries(Object.entries(event).filter(([k]) => keep.includes(k)));
}

module.exports = {
  VERSION, STORE_KEY, DATA, ITEMS, itemDefinitions, instanceIds, ensure, reset, tick,
  canCross, canTarget, activeLureAnchor, consumeHealthBlock, useItem, pack, unpack, publicSummary,
  // Extra read-only hooks this module's items need.
  canApplyStatus, blocksFakeView, isMovementBlocked, garblesMonsterMessage, isLoud, capacityBonus, monsterSpeedTierBonus, isMonsterStoodDown,
  // Mutating hooks.
  onMonsterCross, onMove, interceptMindEvent, consumeExtraItemGrant, clearActorHold,
  // Server-only Director producers.
  recordDirector, removeDirector, directorRecords,
  redactEvent, validateState,
  // Aliases: the names the sibling modules and the lane brief use.
  use: useItem, applyItem: useItem, snapshot: publicSummary, initialState: emptyStore,
  ITEM_TYPES: Object.freeze(itemDefinitions()), INSTANCE_IDS: Object.freeze(instanceIds())
};
