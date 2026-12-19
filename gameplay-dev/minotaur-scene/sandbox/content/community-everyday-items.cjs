'use strict';

// Content Lab Wave 6A: the last 26 source-grounded community, fitness & everyday items (isolated module).
// Every row is copied from full-roster.json (rules.*), which cites the Item Buff Table and the gap-lane-14
// additions file; the test suite re-checks each field. Anything the source leaves undefined is listed in the
// row's blockedClauses and NOT invented.
// Private intel (readings, timed reveals, Director truth) never enters the event log: it lives in the store
// and reaches only its owner through publicSummary(rt, viewerId). Director truth is server-fed through
// recordDirector(rt, record); with no matching record a use is refused before any charge.
// D185 and D195 are implemented here although catalog.cjs keeps them legacy-reserved.

const { currentPhaseId } = require('./phase-identity.cjs');

const VERSION = 'haunt-community-everyday-items/1';
const STORE_KEY = 'communityEverydayItems';
const EVENT_USED = 'community-everyday-item-used';
const DIRECTOR_FED = 'Director truth is server-fed through recordDirector(rt, record); with no matching record the use is refused before any charge.';

// id, name, belief, uses, sanityCost, cooldownMs, durationMs, source file, source line, source status, source effect text,
// primary haunt, counter target. Copied from full-roster.json (rules.*); numbers are parsed from its uses / sanityCost /
// durationCooldown columns (see blockedClauses where the column is not a plain number).
const SOURCE = [
  ["D180","Tax Cut Document","MAGA",2,0,15000,null,"gameplay-dev/full-roster-20261121/Item Buff Table and Profession Passives.md",237,"DRAFT proposal","Bless (Cut): present the document — the next spell cast by a teammate costs 0 Sanity.","Any / A6 Ritual/Banish/Proof","Sanity-drain pressure"],
  ["D185","Stonewall Brick Token","LGBTQ+",2,10,15000,null,"gameplay-dev/full-roster-20261121/Item Buff Table and Profession Passives.md",242,"DRAFT proposal","Reveal (Truth test): throw the brick at a monster or view — it reveals whether it is real or a Director fake.","Lovecraft / A4 Possessor","Fake monster / fake view"],
  ["D188","Drag Crown","LGBTQ+",2,15,20000,null,"gameplay-dev/full-roster-20261121/Item Buff Table and Profession Passives.md",245,"DRAFT proposal","Lure (Disguise): the crown transforms your AR appearance — a sight-hunting monster mistakes you for another player for 1 phase.","Alien / A1 Powerful Roamer","Sight-hunting monster"],
  ["D189","Coming Out Letter","LGBTQ+",1,10,15000,10000,"gameplay-dev/full-roster-20261121/Item Buff Table and Profession Passives.md",246,"DRAFT proposal","Reveal: read the letter aloud — the hidden traitor's mark is shown to you alone for 10s.","Ghost Curse / A7 Hidden Traitor","Hidden traitor"],
  ["D190","Community Center Key","LGBTQ+",2,10,15000,null,"gameplay-dev/full-roster-20261121/Item Buff Table and Profession Passives.md",247,"DRAFT proposal","Tool: unlock one locked door or blocked path free, no key or ritual needed.","Monster/Leviathan / A8 Race/Treasure","Locked door / labyrinth block"],
  ["D192","Pre-Workout Scoop","Gymbro",2,0,20000,null,"gameplay-dev/full-roster-20261121/Item Buff Table and Profession Passives.md",249,"DRAFT proposal","Bless (Burst): take the scoop — your next channel completes instantly, then crash: your channels take 50% longer for the next phase.","Zombies / A3 Swarm","Swarm chase"],
  ["D193","Lifting Belt","Gymbro",2,0,15000,null,"gameplay-dev/full-roster-20261121/Item Buff Table and Profession Passives.md",250,"DRAFT proposal","Support: while worn, carry a downed teammate to the Hall or a safe room with no channel-time penalty — each carry is one use.","Zombies / A3 Swarm","Downed teammate"],
  ["D194","Gym Bag Token","Gymbro",2,0,15000,null,"gameplay-dev/full-roster-20261121/Item Buff Table and Profession Passives.md",251,"DRAFT proposal","Tool: the packed bag holds one extra item — +1 equipment slot for 1 phase.","Any / A8 Race/Treasure","Inventory pressure"],
  ["D195","Mirror Selfie Token","Gymbro",2,10,15000,10000,"gameplay-dev/full-roster-20261121/Item Buff Table and Profession Passives.md",252,"DRAFT proposal","Reveal: take the selfie at a mirror anchor — the true reflection shows for 10s.","Lovecraft / A4 Possessor","Mirror monster"],
  ["D197","Chalk Hands","Gymbro",2,0,15000,null,"gameplay-dev/full-roster-20261121/Item Buff Table and Profession Passives.md",254,"DRAFT proposal","Tool (Grip): chalk your hands — your held item cannot be knocked or stolen from your hand for 1 phase.","Zombies / A3 Swarm","Goblin steal / disarming monster"],
  ["D207","Old Head's Word","Cartel / Hood Brotherhood",1,20,0,null,"sim/part2/hidden_files/gap-lane-14-buff-table-additions-20261110.md",66,"DRAFT","The elder speaks — the Director tells you one TRUE thing about the haunt (its weakness hint), once.","Any / A6","Unknown weakness, hidden rule"],
  ["D214","Backpack of Everything","Homeless / Addict",3,0,30000,null,"sim/part2/hidden_files/gap-lane-14-buff-table-additions-20261110.md",82,"DRAFT","Reach in and scavenge: pull out one useful found item (battery, bandage, or food) per use.","Any / A8 Race-Treasure","Running out of supplies mid-haunt"],
  ["D230","Reusable Tote Bag","Vegan",1,0,0,null,"sim/part2/hidden_files/gap-lane-14-buff-table-additions-20261110.md",111,"DRAFT","Carry (passive while held): +1 equipment slot for the haunt.","Any / A8","Inventory pressure, treasure runs"],
  ["D232","Dead Phone","Emo / Depressed / Apathetic",2,0,20000,null,"sim/part2/hidden_files/gap-lane-14-buff-table-additions-20261110.md",129,"DRAFT","Block one fake-teammate message / Director lure completely (it never arrives).","Ghost Curse, Slasher / A4, A7","Fake-teammate taunts, lures"],
  ["D237","Unfinished Playlist","Emo / Depressed / Apathetic",1,10,0,20000,"sim/part2/hidden_files/gap-lane-14-buff-table-additions-20261110.md",134,"DRAFT","Loop it: the monster cannot enter Chase while the loop plays.","Slasher, Demon / A1, A2","Chase"],
  ["D241","Lucky Dice","Stoner / Philosophy",2,10,30000,null,"sim/part2/hidden_files/gap-lane-14-buff-table-additions-20261110.md",153,"DRAFT","Luck — roll the dice: your next failed hit or dodge is rerolled once.","Any / A1 Powerful Roamer","A monster attack that would have hit you"],
  ["D243","Rolling Tray","Stoner / Philosophy",2,0,30000,null,"sim/part2/hidden_files/gap-lane-14-buff-table-additions-20261110.md",155,"DRAFT","Roll — roll one on the tray: your next item use takes no time (instant use, no hold) and you gain +10 Sanity.","Any / A8 Race-Treasure","Slow item use in a chase, being caught mid-use"],
  ["D247","Cloud Nine Meditation Mat","Stoner / Philosophy",1,0,30000,20000,"sim/part2/hidden_files/gap-lane-14-buff-table-additions-20261110.md",159,"DRAFT","Sit — unroll the mat and sit: +20 Sanity over 20s, and taunts cannot move you while you sit.","Demon / A1, A6","Taunts, sanity drain while hiding"],
  ["D253","The Purse (Bottomless)","Single Parent",1,0,0,null,"sim/part2/hidden_files/gap-lane-14-buff-table-additions-20261110.md",181,"DRAFT","While held: +2 equipment slots, and pull any item you already own out instantly (no search time).","Any haunt / A8","Blocked paths, missing tools"],
  ["D254","Color-Coded Family Calendar","Single Parent",2,0,20000,20000,"sim/part2/hidden_files/gap-lane-14-buff-table-additions-20261110.md",182,"DRAFT","Reveal the monster's next node and patrol path for 20s.","Slasher / A2","Roamer patrol, ambush"],
  ["D256","Key Ring (Every Key You've Ever Owned)","Single Parent",2,0,20000,null,"sim/part2/hidden_files/gap-lane-14-buff-table-additions-20261110.md",184,"DRAFT","Unlock one locked door anchor free, no key item needed.","Any haunt / A8","Locked doors"],
  ["D257","The Group Chat Phone","Single Parent",2,0,20000,null,"sim/part2/hidden_files/gap-lane-14-buff-table-additions-20261110.md",185,"DRAFT","Check the chat: expose one fake view/noise as fake, OR get one true clue from the Director.","Ghost Curse / A4, A7","Fakes, lures, false clues"],
  ["D265","Astrolabe","Muslim",3,10,10000,10000,"sim/part2/hidden_files/gap-lane-14-buff-table-additions-20261110.md",214,"DRAFT","Reveal: the ancient computer points to the machine's heart — show the core's node in AR for 10s. **Tier: L3 Belief 150% / 180% on match.**","Robots Future / H10-3 (finds the core to defuse), H10-1 / Archetype NOT ASSIGNED in source","Hidden machine core"],
  ["D266","Geiger Counter","Atheism / Science",3,10,10000,null,"sim/part2/hidden_files/gap-lane-14-buff-table-additions-20261110.md",215,"DRAFT","Test: hold it up at a machine in view — the clicks tell the whole group whether it is real or a Mimic fake. **Tier: L3 Belief 150% / 180% on match.**","Robots Future / H10-2 (the Mimic haunt — real vs fake) / Archetype NOT ASSIGNED in source","Mimic fake machine"],
  ["D287","Offering Plate","Mega Church",3,0,10000,10000,"sim/part2/hidden_files/gap-lane-14-buff-table-additions-20261110.md",276,"SUPERSEDED","Throw the plate like a frisbee — 10 damage on a hit. The plate spins back to the thrower's hand in 10s (it is passed back down the pew, like every offering plate). Secondary (truth-test): a plate thrown at a fake / decoy monster passes straight through it — a fake has nothing to put in the plate — revealing the fake to the thrower for 10s. A real monster is hit, takes the damage, and the plate returns.","NOT ASSIGNED in source (weapon-gap file gives Strong vs fake/decoy monsters, Lovecraft fakes; Weak vs swarms, armored monsters)","Fake / decoy monster"],
  ["D288","Green Jell-O Mold","Mormon (Latter-day Saints)",3,0,0,10000,"sim/part2/hidden_files/gap-lane-14-buff-table-additions-20261110.md",277,"SUPERSEDED","Lob the wobbly green mold — 10 damage on a hit, and the gelatin SPLATS and sticks: the monster cannot charge for 10s (it is stuck in Jell-O). Secondary: a mold that lands on a teammate instead steadies them, +10 Sanity. (Contextual eat use +10 Sanity and \"Half Mold\" state change are in the source's multi-use block, NOT the primary effect — not rowed here.)","NOT ASSIGNED in source (weapon-gap file gives Strong vs chargers and roamers; Weak vs swarms)","Charging monster / roamer"]
];

const PASSIVE = new Set(['D230', 'D253']);
const SUPPLIES = ['battery', 'bandage', 'food'];

const MECH = {
  D180: { operation: 'bless_teammate_free_cast', target: 'player:<id>', lifetime: 'until-used', blockedClauses: [
    "The lab has no spell registry: any paid item use with a Sanity cost counts as a spell; the item-use owner calls consumeSpellDiscount(rt, actorId, cost) before it charges.",
    "Source does not say whether the discount lapses; it stays armed until the teammate's next cast or the round ends."] },
  D185: { operation: 'truth_test_monster_or_view', target: 'monster:<id>|view:<id>', blockedClauses: [
    "Source names no throw range; none is enforced. The result is shown only to the thrower, never to the log.",
    "A state.monsters entity is real unless the Director marks it a fake (recordDirector({ kind: 'decoy' })); a view is judged against a recordDirector({ kind: 'view' }) record.", DIRECTOR_FED] },
  D188: { operation: 'drag_disguise', target: 'player:<id>', lifetime: 'phase', privateTarget: true, blockedClauses: [
    "The lab has no sight-hunting monster flag: the disguise is exposed through disguiseAs(rt, actorId) for the vision consumer to apply to whichever monsters hunt by sight.",
    'Source does not say who the monster mistakes you for; the holder names a different connected player, and that choice stays out of the event log.'] },
  D189: { operation: 'reveal_traitor_mark', target: 'self', blockedClauses: [
    "'The hidden traitor's mark' is Director-owned: it is fed through recordDirector({ kind: 'traitor' }) and shown only to the holder while the 10s reveal lasts.", DIRECTOR_FED] },
  D190: { operation: 'unlock_door_or_path', target: 'anchor:<id>', blockedClauses: [
    'The lab has no door or path lock state: locks are fed through recordDirector({ kind: "lock" }) and the movement owner honours isAnchorUnlocked(rt, anchorId).',
    "Source overlaps Ganesh Statue D11 ('clears a locked door free'); this item is implemented independently.",
    'Source gives no range; the holder must stand at the locked anchor or at a neighbouring anchor.'] },
  D192: { operation: 'preworkout_burst', target: 'self', lifetime: 'until-used', blockedClauses: [
    'The lab has no timed channel pipeline: the burst is exposed through consumeInstantChannel(rt, actorId) and the crash through channelTimeMultiplier(rt, actorId) (1.5x while it lasts).',
    "'The next phase' has no ordering in the lab; the crash starts at the first phase change after the burst is spent and lasts exactly that one phase."] },
  D193: { operation: 'carry_downed_to_hall', target: 'carry:<id>', blockedClauses: [
    "The lab has no safe-room or carry-channel model: a carry moves the carrier and one downed (zero Health) teammate at the same anchor into a neighbouring Starting Hall in one step with a zero channel-time penalty.",
    'Source says the belt is worn; owning it in the inventory counts as wearing it.'] },
  D194: { operation: 'gym_bag_extra_slot', target: 'self', lifetime: 'phase', blockedClauses: [
    'Item pickup stays in runtime.acquire: the bag adds one slot through capacityBonus(rt, actorId) for the phase.'] },
  D195: { operation: 'mirror_selfie', target: 'anchor:self', blockedClauses: [
    "The lab has no mirror state beyond the Director: a mirror anchor is fed through recordDirector({ kind: 'mirror' }) and the holder must stand at it.",
    "Source notes a partial overlap with Bagua Mirror D81 (true reflection, no deflect); this item only reveals.", DIRECTOR_FED] },
  D197: { operation: 'chalk_grip', target: 'self', lifetime: 'phase', blockedClauses: [
    'No knock or steal producer exists in the lab: the grip is exposed through blocksDisarm(rt, actorId) for the goblin or disarming-monster consumer.'] },
  D207: { operation: 'old_head_weakness', target: 'self', blockedClauses: [
    "The haunt's weakness hint is Director-owned and fed through recordDirector({ kind: 'weakness' }); the hint is shown only to the holder.", DIRECTOR_FED] },
  D214: { operation: 'scavenge_supply', target: 'supply:<battery|bandage|food>', blockedClauses: [
    'The lab has no battery, bandage or food item entities: the scavenged supply is recorded as a pending grant the inventory owner redeems through claimSupply(rt, actorId, supply).',
    'Source says one useful item per use without picking it; the holder names which of the three they pull out, and the choice is returned only to the holder.'] },
  D230: { operation: 'passive_equipment_slot', target: 'passive', lifetime: 'haunt', passive: true, blockedClauses: [
    "Passive: owning the tote adds one slot through capacityBonus(rt, actorId); dropping it takes the slot away. It has no activation.",
    "Source says 'slot family' with no cap; every distinct slot-bag type held adds its own bonus once."] },
  D232: { operation: 'block_fake_message', target: 'self', lifetime: 'until-used', blockedClauses: [
    "No fake-teammate message or Director lure producer exists in the lab: the block fires only through interceptMessage(rt, { recipientId, kind }) with kind 'fake-teammate-message' or 'director-lure'."] },
  D237: { operation: 'loop_playlist_no_chase', target: 'self', blockedClauses: [
    "No Chase state exists in the lab: while the loop plays, canEnterChase(rt, monsterId, targetId) and canTarget refuse every monster.",
    'Source does not say whether the effect covers only the holder; it covers the whole room for the 20s.'] },
  D241: { operation: 'lucky_dice_reroll', target: 'self', lifetime: 'until-used', blockedClauses: [
    "No hit or dodge pipeline exists in the lab: the reroll is granted through consumeReroll(rt, actorId, kind) with kind 'hit' or 'dodge'; the consumer rerolls once, so the module never invents odds."] },
  D243: { operation: 'rolling_tray_instant', target: 'self', lifetime: 'until-used', blockedClauses: [
    "The +10 Sanity is paid at once (capped at 100); the next item use is made instant through consumeInstantUse(rt, actorId), because the lab has no hold or use-time pipeline."] },
  D247: { operation: 'meditation_sit', target: 'self|release', blockedClauses: [
    "'+20 Sanity over 20s' is paid as 1 Sanity per second through tick(rt); the sitter is rooted (isMovementBlocked) until they stand up (target 'release', free), the 20s ends, they are downed or disconnected, or they drop the mat.",
    "'Taunts cannot move you' is exposed as canApplyStatus refusing a taunt status on the sitter."] },
  D253: { operation: 'passive_bottomless_purse', target: 'passive', lifetime: 'until-dropped', passive: true, blockedClauses: [
    "Source gives no use count ('Held (passive)'): uses is recorded as 1 and never spent. Owning the purse adds two slots through capacityBonus; dropping it takes them away.",
    "'Pull any item you already own out instantly' has no search-time pipeline in the lab: it is exposed as instantRetrieval(rt, actorId) for the inventory consumer."] },
  D254: { operation: 'calendar_reveal', target: 'self', blockedClauses: [
    "'Patrol path' is what onMonsterCross recorded (fallback: previous and current node); the next node is read from the monster state at view time.",
    'The reveal is shown only to the holder, resolved live at view time, and never enters the event log.'] },
  D256: { operation: 'unlock_door_anchor', target: 'anchor:<id>', blockedClauses: [
    'The lab has no door lock state: locks are fed through recordDirector({ kind: "lock", lockKind: "door" }); a path block is not a door and is refused.',
    'Source gives no range; the holder must stand at the locked anchor or at a neighbouring anchor.'] },
  D257: { operation: 'group_chat_check', target: 'fake:<id>|clue', blockedClauses: [
    "Source does not say who learns the result: it is shown only to the holder. If the named view is real, nothing is exposed and the use is still spent, so the phone is never a free truth oracle.",
    "The true clue is Director-owned and fed through recordDirector({ kind: 'clue' }).", DIRECTOR_FED] },
  D265: { operation: 'astrolabe_core', target: 'self', blockedClauses: [
    "The machine core's node is Director-owned and fed through recordDirector({ kind: 'core' }); it is shown only to the holder.",
    'Source gives the archetype as NOT ASSIGNED; the item is not restricted to a scenario.', DIRECTOR_FED] },
  D266: { operation: 'geiger_test', target: 'machine:<id>', blockedClauses: [
    "'In view' has no camera authority in the lab: the holder must stand at the machine's anchor or a neighbouring one.",
    "Machines are fed through recordDirector({ kind: 'machine' }); the verdict is public to the whole group for the phase.", DIRECTOR_FED] },
  D287: { operation: 'offering_plate_throw', target: 'monster:<id>', pendingWeaponMode: { damage: 10, returnMs: 10000 }, blockedClauses: [
    "Weapon damage (10 on a hit) belongs to the creature-damage pipeline and is not applied here; it is carried as pendingWeaponMode and returned privately to the thrower on a real hit.",
    "Source states no cooldown; the plate's 10s return is used as the cooldown. The row is SUPERSEDED by D290 in source but kept as named.",
    "A state.monsters entity is real unless the Director marks it a fake (recordDirector({ kind: 'decoy' })); a fake is revealed to the thrower alone for 10s, and the event log shows the same thing either way."] },
  D288: { operation: 'jello_mold_lob', target: 'monster:<id>|player:<id>', pendingWeaponMode: { damage: 10, stickMs: 10000, teammateSanity: 10 }, blockedClauses: [
    'Weapon damage (10 on a hit) belongs to the creature-damage pipeline and is not applied here; it is carried as pendingWeaponMode. The monster cannot charge for 10s through canCharge(rt, monsterId).',
    "Source states no cooldown or Sanity cost (PROPOSED 0); none is added. The 'Half Mold' eat use is outside the primary effect and is not implemented. The row is SUPERSEDED by D291 in source but kept as named.",
    'A teammate must be a different connected living player at the thrower\'s anchor to be steadied (+10 Sanity, capped at 100).'] }
};

const freezeDeep = x => { if (x && typeof x === 'object' && !Object.isFrozen(x)) { Object.values(x).forEach(freezeDeep); Object.freeze(x); } return x; };
const DATA = freezeDeep({
  version: VERSION, status: 'DRAFT', sourceDocument: 'gameplay-dev/full-roster-20261121/Item Buff Table and Profession Passives.md',
  items: SOURCE.map(([id, name, belief, uses, sanityCost, cooldownMs, durationMs, file, line, status, sourceText, primaryHaunt, counterTarget]) => ({
    id, name, belief, status, uses, sanityCost, cooldownMs, ...(durationMs !== null ? { durationMs } : {}), source: { file, line },
    sourceText, effectText: sourceText, primaryHaunt, counterTarget, ...MECH[id]
  }))
});
const ITEMS = new Map(DATA.items.map(row => [row.id, row]));

const TIME_LISTS = ['timed'];
const PHASE_LISTS = ['phaseEffects', 'readings', 'notices'];
const KEPT_LISTS = ['armed', 'crashes', 'supplies', 'unlocks', 'trails', 'director'];
const STORE_LISTS = [...TIME_LISTS, ...PHASE_LISTS, ...KEPT_LISTS];
const DIRECTOR_KINDS = ['decoy', 'view', 'weakness', 'clue', 'traitor', 'lock', 'mirror', 'core', 'machine'];
const LOCK_KINDS = ['door', 'path'];
const MESSAGE_KINDS = new Set(['fake-teammate-message', 'director-lure']);
const REROLL_KINDS = new Set(['hit', 'dodge']);
const FORBIDDEN_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const STARTING_HALL = 'hall';
const SIT_GAIN = 20;
const SIT_MS = 20000;
const TRAY_GAIN = 10;
const STEADY_GAIN = 10;
const CRASH_MULTIPLIER = 1.5;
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
const alive = actor => Boolean(actor && actor.connected && actor.health > 0);

function itemDefinitions() {
  return DATA.items.map(row => ({
    id: row.id, name: row.name, status: row.status, uses: row.uses, cooldownMs: row.cooldownMs, cost: row.sanityCost,
    targets: [row.target], eligibleScenarios: 'any', source: `${row.source.file}:${row.source.line}`,
    effect: row.effectText, effectKey: row.operation,
    ...(row.durationMs !== undefined ? { durationMs: row.durationMs } : {}),
    ...(row.lifetime !== undefined ? { lifetime: row.lifetime } : {}),
    ...(row.passive ? { passive: true } : {}),
    ...(row.pendingWeaponMode ? { pendingWeaponMode: { ...row.pendingWeaponMode } } : {}),
    communityEverydayEffect: true, blockedClauses: row.blockedClauses.slice()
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

// A new round wipes every effect and the server-fed Director ledger.
function reset(rt) {
  if (!rt?.state) return;
  rt.state[STORE_KEY] = emptyStore();
}

function activeTime(list, now) {
  return Array.isArray(list) ? list.filter(x => x && Number.isFinite(x.expiresAt) && now < x.expiresAt) : [];
}

function activePhase(list, rt) {
  const phase = currentPhaseId(rt.state), roomId = rt.state.roomId;
  return Array.isArray(list) ? list.filter(x => x && x.roomId === roomId && x.phaseId === phase) : [];
}

function crashActive(rt, e) {
  if (!e || e.roomId !== rt.state.roomId) return false;
  const phase = currentPhaseId(rt.state);
  return e.startedPhaseId === null ? phase !== e.fromPhaseId : phase === e.startedPhaseId;
}

const holds = (rt, actorId, typeId) => {
  const inv = rt?.state?.players?.[actorId]?.inventory;
  return Array.isArray(inv) && Object.values(rt.state.items || {}).some(it => it && it.typeId === typeId && it.owner === actorId && inv.includes(it.id));
};

const sitEntry = (s, now, actorId) => activeTime(s.timed, now).find(x => x.sourceId === 'D247' && x.actorId === actorId);

function removeSit(rt, s, entry, reason) {
  const idx = s.timed.indexOf(entry);
  if (idx < 0) return false;
  s.timed.splice(idx, 1);
  rt.event('community-everyday-hold-released', entry.actorId, { sourceId: 'D247', reason });
  return true;
}

// D247: pays 1 Sanity per second of the sit; ends it when the sitter is downed, disconnected, drops the mat, or the 20s is up.
function accrueSit(rt, s) {
  const now = rt.now();
  for (const e of s.timed.filter(x => x.sourceId === 'D247')) {
    const actor = rt.state.players?.[e.actorId];
    if (!alive(actor) || (rt.state.items && typeof rt.state.items === 'object' && !holds(rt, e.actorId, 'D247'))) { removeSit(rt, s, e, 'lost'); continue; }
    const due = Math.min(SIT_GAIN, Math.floor((Math.min(now, e.expiresAt) - e.startedAt) / 1000));
    if (due > e.granted) { actor.sanity = Math.min(100, actor.sanity + due - e.granted); e.granted = due; }
    if (now >= e.expiresAt) {
      s.timed.splice(s.timed.indexOf(e), 1);
      rt.event('community-everyday-sit-finished', e.actorId, { sourceId: 'D247', gained: e.granted });
    }
  }
}

// Removes what is no longer live. Never pays anything out (restore uses this directly).
function prune(rt) {
  const s = live(rt);
  if (!s) return 0;
  const now = rt.now();
  let removed = 0;
  const phase = currentPhaseId(rt.state), roomId = rt.state.roomId;
  const drop = (list, keep) => { const before = list.length; retain(list, keep); removed += before - list.length; };
  for (const k of TIME_LISTS) drop(s[k], x => x && Number.isFinite(x.expiresAt) && now < x.expiresAt);
  for (const k of PHASE_LISTS) drop(s[k], x => x && x.roomId === roomId && x.phaseId === phase);
  drop(s.crashes, e => {
    if (e.roomId !== roomId) return false;
    if (e.startedPhaseId === null) { if (phase !== e.fromPhaseId) e.startedPhaseId = phase; return true; }
    return phase === e.startedPhaseId;
  });
  return removed;
}

function tick(rt) {
  const s = live(rt);
  if (!s) return 0;
  accrueSit(rt, s);
  return prune(rt);
}

// ---- Rollback plumbing (everything restores in place: no identity swaps) ---------------

function restoreInto(target, snap) {
  if (Array.isArray(target)) {
    target.length = snap.length;
    snap.forEach((v, i) => { target[i] = mergeValue(target[i], v); });
    return;
  }
  for (const k of Object.keys(target)) if (!Object.hasOwn(snap, k)) delete target[k];
  for (const k of Object.keys(snap)) if (!FORBIDDEN_KEYS.has(k)) target[k] = mergeValue(target[k], snap[k]);
}

function mergeValue(cur, v) {
  if (v && typeof v === 'object' && cur && typeof cur === 'object' && Array.isArray(cur) === Array.isArray(v)) { restoreInto(cur, v); return cur; }
  return v;
}

const snapObject = obj => { if (!obj || typeof obj !== 'object') return () => {}; const snap = clone(obj); return () => restoreInto(obj, snap); };

function snapStore(rt) {
  const had = Object.hasOwn(rt.state, STORE_KEY), store = had ? rt.state[STORE_KEY] : null, snap = had && store && typeof store === 'object' ? clone(store) : null;
  return () => {
    if (!had) { delete rt.state[STORE_KEY]; return; }
    rt.state[STORE_KEY] = store;
    if (snap) restoreInto(store, snap);
  };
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
  try { return fn(); } catch (err) { for (const u of undo.reverse()) u(); throw err; }
}

// Everything a hook may touch besides the store: players and monsters.
const worldUndo = rt => [...Object.values(rt.state.players || {}).map(snapObject), ...monsterList(rt).map(snapObject)];

// ---- Director ledger (server-only producers; never player-reachable) ------------------

const DIRECTOR_KEYS = {
  decoy: ['kind', 'recordId', 'real', 'nodeRole'], view: ['kind', 'recordId', 'text', 'real'], weakness: ['kind', 'recordId', 'text', 'used'],
  clue: ['kind', 'recordId', 'text', 'used'], traitor: ['kind', 'recordId'], lock: ['kind', 'recordId', 'lockKind'], mirror: ['kind', 'recordId', 'text'],
  core: ['kind', 'recordId', 'nodeRole'], machine: ['kind', 'recordId', 'real', 'nodeRole']
};

function directorShape(r) {
  if (!plain(r) || !DIRECTOR_KINDS.includes(r.kind) || !text(r.recordId) || !exactKeys(r, DIRECTOR_KEYS[r.kind])) return false;
  switch (r.kind) {
    case 'decoy': return typeof r.real === 'boolean' && (r.nodeRole === null || role(r.nodeRole));
    case 'view': return text(r.text, MAX_TEXT) && typeof r.real === 'boolean';
    case 'weakness': case 'clue': return text(r.text, MAX_TEXT) && typeof r.used === 'boolean';
    case 'traitor': return true;
    case 'lock': return role(r.recordId) && LOCK_KINDS.includes(r.lockKind);
    case 'mirror': return role(r.recordId) && text(r.text, MAX_TEXT);
    case 'core': return role(r.nodeRole);
    case 'machine': return typeof r.real === 'boolean' && role(r.nodeRole);
  }
  return false;
}

// Adds or replaces one Director fact. Clue and weakness records are born unused.
function recordDirector(rt, input) {
  if (!rt?.state) fail('Runtime state required');
  if (!plain(input) || !DIRECTOR_KINDS.includes(input.kind)) fail('Invalid Director record');
  const inKeys = DIRECTOR_KEYS[input.kind].filter(k => k !== 'used');
  if (!exactKeys(input, inKeys)) fail('Invalid Director record');
  const record = { ...input, ...(['clue', 'weakness'].includes(input.kind) ? { used: false } : {}) };
  if (!directorShape(record)) fail('Invalid Director record');
  if (record.kind === 'traitor' && rt.state.players && !Object.hasOwn(rt.state.players, record.recordId)) fail('Invalid Director record');
  const store = ensure(rt);
  const idx = store.director.findIndex(r => r.kind === record.kind && r.recordId === record.recordId);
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

const dir = (s, kind, recordId) => (Array.isArray(s?.director) ? s.director.find(r => r.kind === kind && (recordId === undefined || r.recordId === recordId)) : undefined);

// ---- Read-only hooks for overseer wiring ------------------------------------------

// No item here restricts a crossing; kept for the standard hook surface.
function canCross() {
  return true;
}

// D237: while the playlist loops no monster can enter Chase (acquire a target).
function canEnterChase(rt, monsterId, targetId) {
  void monsterId; void targetId;
  const s = live(rt);
  return !(s && activeTime(s.timed, rt.now()).some(x => x.sourceId === 'D237'));
}

function canTarget(rt, monsterId, actorId) {
  return canEnterChase(rt, monsterId, actorId);
}

// D288: a monster stuck in Jell-O cannot charge.
function canCharge(rt, monsterId) {
  const s = live(rt);
  return !(s && activeTime(s.timed, rt.now()).some(x => x.sourceId === 'D288' && x.monsterId === monsterId));
}

// No item here lures to an anchor; kept for the standard hook surface.
function activeLureAnchor() {
  return null;
}

// D247: a sitting player cannot have a taunt applied.
function canApplyStatus(rt, { subjectType, subjectId, type } = {}) {
  const s = live(rt);
  if (!s || subjectType !== 'player' || type !== 'taunt') return true;
  return !sitEntry(s, rt.now(), subjectId);
}

// D247: rooted while sitting (only while connected, alive, and still owning the mat).
function isMovementBlocked(rt, actorId) {
  const s = live(rt);
  if (!s || !sitEntry(s, rt.now(), actorId)) return false;
  if (!alive(rt.state.players?.[actorId])) return false;
  if (rt.state.items && typeof rt.state.items === 'object' && !holds(rt, actorId, 'D247')) return false;
  return true;
}

// D194 + D230 + D253: every extra equipment slot the holder currently has.
function capacityBonus(rt, actorId) {
  if (rt?.state?.lifecycle !== 'RUNNING') return 0;
  const s = rt.state[STORE_KEY];
  const bag = s ? activePhase(s.phaseEffects, rt).filter(x => x.sourceId === 'D194' && x.actorId === actorId).length : 0;
  return bag + (holds(rt, actorId, 'D230') ? 1 : 0) + (holds(rt, actorId, 'D253') ? 2 : 0);
}

// No item here adds melee damage; kept for the standard hook surface.
function meleeDamageBonus() {
  return 0;
}

// D253: the purse brings out any item you already own with no search time.
function instantRetrieval(rt, actorId) {
  return rt?.state?.lifecycle === 'RUNNING' && alive(rt.state.players?.[actorId]) && holds(rt, actorId, 'D253');
}

// D192: channels take 50% longer through the crash phase.
function channelTimeMultiplier(rt, actorId) {
  const s = live(rt);
  return s && s.crashes.some(e => e.actorId === actorId && crashActive(rt, e)) ? CRASH_MULTIPLIER : 1;
}

// D197: chalked hands cannot be knocked or stolen from this phase.
function blocksDisarm(rt, actorId) {
  const s = live(rt);
  return Boolean(s && activePhase(s.phaseEffects, rt).some(x => x.sourceId === 'D197' && x.actorId === actorId));
}

// D188: the player a sight-hunting monster mistakes the holder for, or null.
function disguiseAs(rt, actorId) {
  const s = live(rt);
  const e = s && activePhase(s.phaseEffects, rt).find(x => x.sourceId === 'D188' && x.actorId === actorId);
  return e && alive(rt.state.players?.[e.asPlayerId]) ? e.asPlayerId : null;
}

// Lock state: fed by the Director, freed by D190 / D256.
function isAnchorUnlocked(rt, anchorId) {
  const s = live(rt);
  return Boolean(s && s.unlocks.some(x => x.anchorId === anchorId));
}

function isAnchorLocked(rt, anchorId) {
  const s = live(rt);
  return Boolean(s && dir(s, 'lock', anchorId) && !isAnchorUnlocked(rt, anchorId));
}

// ---- Mutating hooks (each is atomic: a throw leaves store and log untouched) ------------

// No item here blocks health damage; kept for the standard hook surface.
function consumeHealthBlock() {
  return null;
}

const retain = (list, keep) => { for (let i = list.length - 1; i >= 0; i--) if (!keep(list[i])) list.splice(i, 1); return list; };
const dropFirst = (list, pred) => { const i = list.findIndex(pred); return i < 0 ? null : list.splice(i, 1)[0]; };

// D180: call before charging a teammate's spell; a pending Tax Cut makes it cost 0.
function consumeSpellDiscount(rt, actorId, cost) {
  const s = live(rt);
  if (!s || !Number.isFinite(cost) || cost <= 0 || !s.armed.some(x => x.sourceId === 'D180' && x.teammateId === actorId)) return null;
  return atomic(rt, () => {
    dropFirst(s.armed, x => x.sourceId === 'D180' && x.teammateId === actorId);
    rt.event('community-everyday-discount-spent', actorId, { sourceId: 'D180', saved: cost });
    return { free: true, saved: cost, sourceId: 'D180' };
  });
}

// D232: call before a fake-teammate message or Director lure reaches recipientId; a dead phone eats it.
function interceptMessage(rt, { recipientId, kind } = {}) {
  const s = live(rt);
  if (!s || !MESSAGE_KINDS.has(kind) || !s.armed.some(x => x.sourceId === 'D232' && x.actorId === recipientId)) return null;
  return atomic(rt, () => {
    dropFirst(s.armed, x => x.sourceId === 'D232' && x.actorId === recipientId);
    rt.event('community-everyday-message-blocked', recipientId, { sourceId: 'D232', kind });
    return { blocked: true, sourceId: 'D232' };
  });
}

// D241: call when the holder's hit or dodge failed; the consumer rerolls it once.
function consumeReroll(rt, actorId, kind) {
  const s = live(rt);
  if (!s || !REROLL_KINDS.has(kind) || !s.armed.some(x => x.sourceId === 'D241' && x.actorId === actorId)) return null;
  return atomic(rt, () => {
    dropFirst(s.armed, x => x.sourceId === 'D241' && x.actorId === actorId);
    rt.event('community-everyday-reroll-granted', actorId, { sourceId: 'D241', kind });
    return { rerolled: true, kind, sourceId: 'D241' };
  });
}

// D243: call when the holder starts an item use; the armed tray makes it instant.
function consumeInstantUse(rt, actorId) {
  const s = live(rt);
  if (!s || !s.armed.some(x => x.sourceId === 'D243' && x.actorId === actorId)) return null;
  return atomic(rt, () => {
    dropFirst(s.armed, x => x.sourceId === 'D243' && x.actorId === actorId);
    rt.event('community-everyday-instant-use', actorId, { sourceId: 'D243' });
    return { instant: true, sourceId: 'D243' };
  });
}

// D192: call when the holder starts a channel; it completes instantly, then the crash begins.
function consumeInstantChannel(rt, actorId) {
  const s = live(rt);
  if (!s || !s.armed.some(x => x.sourceId === 'D192' && x.actorId === actorId)) return null;
  return atomic(rt, () => {
    dropFirst(s.armed, x => x.sourceId === 'D192' && x.actorId === actorId);
    retain(s.crashes, e => e.actorId !== actorId);
    if (s.crashes.length >= MAX_ENTRIES) fail('Community effect limit reached');
    s.crashes.push({ actorId, roomId: rt.state.roomId, fromPhaseId: currentPhaseId(rt.state), startedPhaseId: null, sourceId: 'D192' });
    rt.event('community-everyday-instant-channel', actorId, { sourceId: 'D192' });
    return { instant: true, crashMultiplier: CRASH_MULTIPLIER, sourceId: 'D192' };
  });
}

// D214: redeem one scavenged supply; the inventory consumer then creates the item.
function claimSupply(rt, actorId, supply) {
  const s = live(rt);
  if (!s || !SUPPLIES.includes(supply) || !s.supplies.some(x => x.actorId === actorId && x.supply === supply)) return null;
  return atomic(rt, () => {
    dropFirst(s.supplies, x => x.actorId === actorId && x.supply === supply);
    rt.event('community-everyday-supply-claimed', actorId, { sourceId: 'D214', supply });
    return { granted: true, supply, sourceId: 'D214' };
  });
}

// D247: stand up early, or let go when the sitter is downed, disconnected or drops the mat.
function clearActorHold(rt, actorId, reason = 'cleared') {
  const s = rt?.state?.[STORE_KEY];
  if (!s || !Array.isArray(s.timed)) return false;
  const entry = s.timed.find(x => x.sourceId === 'D247' && x.actorId === actorId);
  return entry ? removeSit(rt, s, entry, reason) : false;
}

// A forced move stands the sitter up.
function onMove(rt, actorId) {
  return clearActorHold(rt, actorId, 'moved') ? { stoodUp: true } : null;
}

// D254 patrol trail. Call after every real monster crossing.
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
    return { recorded: true };
  });
}

// ---- Item use ------------------------------------------------------------------

function isAdjacent(rt, from, to) {
  return from !== to && Array.isArray(rt.room?.graph?.edges) && rt.room.graph.edges.some(e => Array.isArray(e) && ((e[0] === from && e[1] === to) || (e[0] === to && e[1] === from)));
}

const nearOrAt = (rt, actor, node) => role(node) && (actor.nodeRole === node || isAdjacent(rt, actor.nodeRole, node));

function patrolPaths(rt, store) {
  return monsterList(rt).slice(0, MAX_MONSTERS).map(m => {
    const recorded = store.trails.find(t => t.monsterId === m.id)?.nodes;
    const nodes = (recorded && recorded.length ? recorded : [m.previousNode]).filter(role);
    if (role(m.nodeRole) && nodes[nodes.length - 1] !== m.nodeRole) nodes.push(m.nodeRole);
    return { monsterId: m.id, nextNode: role(m.nextNode) ? m.nextNode : null, patrolPath: nodes };
  });
}

// Whether a named monster is a Director fake. A state.monsters entity is real unless marked.
function classify(rt, store, monsterId) {
  const decoy = dir(store, 'decoy', monsterId), monster = rt.state.monsters?.[monsterId];
  if (!decoy && !monster) fail('Unknown monster');
  return { isFake: decoy ? !decoy.real : false, nodeRole: monster ? monster.nodeRole : decoy.nodeRole };
}

const idAfter = (target, prefix, msg) => {
  if (typeof target !== 'string' || !target.startsWith(prefix) || target.length <= prefix.length || target.length > prefix.length + 128) fail(msg);
  return target.slice(prefix.length);
};
const needTarget = (target, want) => { if (target !== want) fail('Invalid item target'); };
const needOwnAnchor = (actor, target, msg) => { if (!role(actor.nodeRole) || target !== `anchor:${actor.nodeRole}`) fail(msg); };
const add = (list, entry) => { if (list.length >= MAX_ENTRIES) fail('Community effect limit reached'); list.push(entry); };
const addNotice = (store, entry) => { if (store.notices.length >= MAX_ENTRIES) store.notices.shift(); store.notices.push(entry); };

// Readings are private one-off results; a new one from the same item replaces the holder's last.
function read(ctx, fields) {
  const { store, actorId, row, now, scope } = ctx;
  retain(store.readings, x => x.actorId !== actorId || x.sourceId !== row.id);
  add(store.readings, { actorId, ...fields, readAt: now, ...scope, sourceId: row.id });
  return { secret: clone(fields) };
}

function phaseEffect(ctx, extra) {
  const { rt, store, actorId, row, scope } = ctx;
  if (activePhase(store.phaseEffects, rt).some(x => x.sourceId === row.id && x.actorId === actorId)) fail(`${row.name} is already active this phase`);
  add(store.phaseEffects, { actorId, ...extra, ...scope, sourceId: row.id });
}

function armToken(ctx, extra = {}) {
  const { store, actorId, row } = ctx;
  needTarget(ctx.target, 'self');
  if (store.armed.some(x => x.sourceId === row.id && x.actorId === actorId)) fail(`${row.name} is already armed`);
  add(store.armed, { actorId, ...extra, sourceId: row.id });
}

// Replaces the holder's last reveal from this item; resolved live at view time, so no truth is stored.
function timedReveal(ctx, extra = {}) {
  const { store, actorId, row, now } = ctx;
  retain(store.timed, x => x.sourceId !== row.id || x.actorId !== actorId);
  const entry = { actorId, ...extra, expiresAt: now + row.durationMs, sourceId: row.id };
  add(store.timed, entry);
  return { pub: { expiresAt: entry.expiresAt } };
}

function unlock(ctx, kinds) {
  const { rt, store, actor, actorId, row, target } = ctx;
  const anchorId = idAfter(target, 'anchor:', 'Choose a locked anchor');
  const lock = role(anchorId) ? dir(store, 'lock', anchorId) : null;
  if (!lock || !kinds.includes(lock.lockKind)) fail('No locked door or blocked path of that kind at that anchor');
  if (store.unlocks.some(x => x.anchorId === anchorId)) fail('That anchor is already unlocked');
  if (!nearOrAt(rt, actor, anchorId)) fail('Stand at or beside the locked anchor');
  add(store.unlocks, { anchorId, lockKind: lock.lockKind, actorId, sourceId: row.id });
  return { pub: { anchorId } };
}

function nextUnused(ctx, kind, none) {
  const rec = ctx.store.director.find(r => r.kind === kind && !r.used);
  if (!rec) fail(none);
  rec.used = true;
  return rec;
}

function monsterOrDecoyTarget(ctx) {
  return idAfter(ctx.target, 'monster:', 'Choose a named monster');
}

// Each operation returns { pub, secret }: pub goes to the event log, secret only to the caller.
const OPS = {
  bless_teammate_free_cast(ctx) {
    const { rt, actorId } = ctx;
    const teammateId = idAfter(ctx.target, 'player:', 'Choose a teammate');
    const mate = rt.state.players?.[teammateId];
    if (!mate || teammateId === actorId || !alive(mate)) fail('Target must be a different connected living teammate');
    if (ctx.store.armed.some(x => x.sourceId === ctx.row.id && x.teammateId === teammateId)) fail('That teammate already has a free cast waiting');
    add(ctx.store.armed, { actorId, teammateId, sourceId: ctx.row.id });
    return { pub: { teammateId } };
  },
  truth_test_monster_or_view(ctx) {
    const { rt, store, target } = ctx;
    if (typeof target === 'string' && target.startsWith('view:')) {
      const recordId = idAfter(target, 'view:', 'Choose a view');
      const rec = dir(store, 'view', recordId);
      if (!rec) fail('The Director has shown no such view');
      return { pub: { recordId }, ...read(ctx, { targetKind: 'view', targetId: recordId, isFake: !rec.real }) };
    }
    const monsterId = monsterOrDecoyTarget(ctx);
    const { isFake } = classify(rt, store, monsterId);
    return { pub: { monsterId }, ...read(ctx, { targetKind: 'monster', targetId: monsterId, isFake }) };
  },
  drag_disguise(ctx) {
    const { rt, actorId } = ctx;
    const asPlayerId = idAfter(ctx.target, 'player:', 'Choose a player to pass for');
    if (asPlayerId === actorId || !alive(rt.state.players?.[asPlayerId])) fail('Target must be a different connected living player');
    phaseEffect(ctx, { asPlayerId });
    return {};
  },
  reveal_traitor_mark(ctx) {
    needTarget(ctx.target, 'self');
    if (!ctx.store.director.some(r => r.kind === 'traitor')) fail('The Director has marked no traitor');
    return timedReveal(ctx);
  },
  unlock_door_or_path: ctx => unlock(ctx, LOCK_KINDS),
  unlock_door_anchor: ctx => unlock(ctx, ['door']),
  preworkout_burst: ctx => { armToken(ctx); return {}; },
  carry_downed_to_hall(ctx) {
    const { rt, actor, actorId } = ctx;
    const downedId = idAfter(ctx.target, 'carry:', 'Choose a downed teammate to carry');
    const downed = rt.state.players?.[downedId];
    if (!downed || downedId === actorId) fail('Unknown teammate');
    if (!(downed.health <= 0)) fail('That teammate is not downed');
    if (downed.nodeRole !== actor.nodeRole) fail('Stand with the downed teammate to carry them');
    if (!isAdjacent(rt, actor.nodeRole, STARTING_HALL)) fail('The Starting Hall must be a neighbouring anchor');
    if (rt.state.objective?.holds?.[actorId]) fail('Let go of your objective hold before carrying');
    if (isMovementBlocked(rt, actorId) || require('./item-effects.cjs').isItemMovementBlocked(rt, actorId) || require('./tactical-ward-items.cjs').isMovementBlocked(rt, actorId) || require('./bond-utility-items.cjs').isMovementBlocked(rt, actorId) || require('./science-fringe-items.cjs').isMovementBlocked(rt, actorId)) fail('Cannot carry while movement is blocked');
    const fromNode = actor.nodeRole;
    actor.nodeRole = STARTING_HALL;
    downed.nodeRole = STARTING_HALL;
    return { pub: { downedId, fromNode, toNode: STARTING_HALL, channelPenaltyMs: 0 } };
  },
  gym_bag_extra_slot(ctx) {
    needTarget(ctx.target, 'self');
    phaseEffect(ctx, {});
    return { pub: { extraItems: 1 } };
  },
  mirror_selfie(ctx) {
    const { store, actor } = ctx;
    needOwnAnchor(actor, ctx.target, 'Stand at your mirror anchor to take the selfie');
    if (!dir(store, 'mirror', actor.nodeRole)) fail('There is no mirror at this anchor');
    return timedReveal(ctx, { anchorId: actor.nodeRole });
  },
  chalk_grip(ctx) {
    needTarget(ctx.target, 'self');
    phaseEffect(ctx, {});
    return {};
  },
  old_head_weakness(ctx) {
    needTarget(ctx.target, 'self');
    const rec = nextUnused(ctx, 'weakness', 'The Director has no weakness hint to give');
    return read(ctx, { recordId: rec.recordId, text: rec.text });
  },
  scavenge_supply(ctx) {
    const supply = idAfter(ctx.target, 'supply:', 'Choose battery, bandage or food');
    if (!SUPPLIES.includes(supply)) fail('Choose battery, bandage or food');
    add(ctx.store.supplies, { actorId: ctx.actorId, supply, sourceId: ctx.row.id });
    return { secret: { supply } };
  },
  passive_equipment_slot: () => fail('The Reusable Tote Bag is passive and has no activation'),
  passive_bottomless_purse: () => fail('The Bottomless Purse is passive and has no activation'),
  block_fake_message: ctx => { armToken(ctx); return {}; },
  loop_playlist_no_chase(ctx) {
    needTarget(ctx.target, 'self');
    if (activeTime(ctx.store.timed, ctx.now).some(x => x.sourceId === ctx.row.id)) fail('The playlist is already looping');
    return timedReveal(ctx);
  },
  lucky_dice_reroll: ctx => { armToken(ctx); return {}; },
  rolling_tray_instant(ctx) {
    armToken(ctx);
    ctx.actor.sanity = Math.min(100, ctx.actor.sanity + TRAY_GAIN);
    return { pub: { sanityGained: TRAY_GAIN } };
  },
  meditation_sit(ctx) {
    const { store, actorId, row, now } = ctx;
    needTarget(ctx.target, 'self');
    if (sitEntry(store, now, actorId)) fail('You are already sitting');
    add(store.timed, { actorId, startedAt: now, granted: 0, expiresAt: now + row.durationMs, sourceId: row.id });
    return { pub: { expiresAt: now + row.durationMs } };
  },
  calendar_reveal(ctx) {
    needTarget(ctx.target, 'self');
    if (!monsterList(ctx.rt).length) fail('No monster to chart');
    return timedReveal(ctx);
  },
  group_chat_check(ctx) {
    const { store, target } = ctx;
    if (target === 'clue') {
      const rec = nextUnused(ctx, 'clue', 'The Director has no true clue to give');
      return read(ctx, { mode: 'clue', recordId: rec.recordId, text: rec.text, exposed: null });
    }
    const recordId = idAfter(target, 'fake:', 'Choose a view or noise, or ask for the clue');
    const rec = dir(store, 'view', recordId);
    if (!rec) fail('The Director has shown no such view');
    return read(ctx, { mode: 'expose', recordId, text: rec.real ? null : rec.text, exposed: !rec.real });
  },
  astrolabe_core(ctx) {
    needTarget(ctx.target, 'self');
    if (!dir(ctx.store, 'core')) fail('The Director has hidden no machine core');
    return timedReveal(ctx);
  },
  geiger_test(ctx) {
    const { rt, store, actor, actorId, now, scope } = ctx;
    const recordId = idAfter(ctx.target, 'machine:', 'Choose a machine');
    const rec = dir(store, 'machine', recordId);
    if (!rec) fail('The Director has placed no such machine');
    if (!nearOrAt(rt, actor, rec.nodeRole)) fail('The machine must be in view');
    if (activePhase(store.notices, rt).some(x => x.recordId === recordId)) fail('That machine has already been tested this phase');
    addNotice(store, { recordId, real: rec.real, at: now, actorId, ...scope, sourceId: ctx.row.id });
    return { pub: { recordId, real: rec.real } };
  },
  offering_plate_throw(ctx) {
    const { rt, store } = ctx;
    const monsterId = monsterOrDecoyTarget(ctx);
    const { isFake } = classify(rt, store, monsterId);
    // The event log looks identical for a pass-through and a hit; only the thrower learns which.
    if (isFake) { timedReveal(ctx, { monsterId }); return { pub: { monsterId }, secret: { hit: false, isFake: true, pendingDamage: 0 } }; }
    return { pub: { monsterId }, secret: { hit: true, isFake: false, pendingDamage: ctx.row.pendingWeaponMode.damage } };
  },
  jello_mold_lob(ctx) {
    const { rt, store, actor, actorId, row, target, now } = ctx;
    if (typeof target === 'string' && target.startsWith('player:')) {
      const id = target.slice('player:'.length), mate = rt.state.players?.[id];
      if (!mate || id === actorId || !alive(mate) || mate.nodeRole !== actor.nodeRole) fail('Target must be a different connected living teammate at your anchor');
      mate.sanity = Math.min(100, mate.sanity + STEADY_GAIN);
      return { pub: { steadiedId: id } };
    }
    const monsterId = idAfter(target, 'monster:', 'Choose a named monster or a teammate');
    if (!rt.state.monsters?.[monsterId]) fail('Unknown monster');
    if (activeTime(store.timed, now).some(x => x.sourceId === row.id && x.monsterId === monsterId)) fail('That monster is already stuck');
    add(store.timed, { actorId, monsterId, expiresAt: now + row.durationMs, sourceId: row.id });
    return { pub: { monsterId, expiresAt: now + row.durationMs }, secret: { pendingDamage: row.pendingWeaponMode.damage } };
  }
};

// D247: standing up is free and works even when the item is spent or cooling down.
function standUp(rt, actorId) {
  const s = live(rt);
  if (!s || !sitEntry(s, rt.now(), actorId)) fail('You are not sitting');
  return atomic(rt, () => {
    accrueSit(rt, s);
    clearActorHold(rt, actorId, 'released');
    return { sourceId: 'D247', operation: 'meditation_sit', released: true };
  }, worldUndo(rt));
}

function useItem(rt, { actorId, itemId, target } = {}) {
  if (rt?.state?.lifecycle !== 'RUNNING') fail('Scenario is not running');
  const actor = rt.state.players?.[actorId], item = rt.state.items?.[itemId];
  if (!actor || !actor.connected) fail('Connected participant required');
  if (actor.health <= 0) fail('Downed participants cannot act');
  if (!item || item.owner !== actorId || !Array.isArray(actor.inventory) || !actor.inventory.includes(itemId)) fail('Item not owned');
  const row = ITEMS.get(item.typeId);
  if (!row) fail('Unknown community/everyday item');
  if (target !== undefined && (typeof target !== 'string' || target.length > 200)) fail('Invalid item target');
  const now = rt.now();
  if (!time(now)) fail('Invalid runtime clock');
  if (row.passive) fail(`${row.name} is passive and has no activation`);
  if (row.id === 'D247' && target === 'release') return standUp(rt, actorId);
  if (item.spent || item.uses <= 0) fail('Item exhausted');
  if (now < (item.readyAt || 0)) fail('Item cooling down');
  if (actor.sanity < row.sanityCost) fail('Insufficient Sanity');

  // Snapshot everything an operation may touch; a failed use leaves no trace.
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
  }, [snapObject(item), ...worldUndo(rt)]);
}

// ---- Checkpoints ---------------------------------------------------------------

// Rejects anything JSON could smuggle in: odd prototypes, poisoned keys, non-finite numbers, deep or huge trees.
function assertSafeTree(value, depth = 0) {
  if (depth > 6) fail('Invalid community/everyday checkpoint: nesting too deep');
  if (typeof value === 'number') { if (!Number.isFinite(value)) fail('Invalid community/everyday checkpoint: non-finite number'); return; }
  if (typeof value === 'string') { if (value.length > 512) fail('Invalid community/everyday checkpoint: oversized text'); return; }
  if (value === null || typeof value === 'boolean') return;
  if (Array.isArray(value)) {
    if (value.length > MAX_DIRECTOR) fail('Invalid community/everyday checkpoint: oversized list');
    for (const x of value) assertSafeTree(x, depth + 1);
    return;
  }
  if (!plain(value)) fail('Invalid community/everyday checkpoint: unsupported value');
  for (const key of Object.keys(value)) {
    if (FORBIDDEN_KEYS.has(key)) fail(`Invalid community/everyday checkpoint: forbidden key ${key}`);
    assertSafeTree(value[key], depth + 1);
  }
}

const SCOPE_KEYS = ['roomId', 'phaseId'];
const timedFor = id => ITEMS.get(id).durationMs;

// [extra keys, check] per list and source item. Every entry also carries sourceId, and phase lists carry roomId + phaseId.
const SHAPES = {
  timed: {
    D189: [['actorId', 'expiresAt'], (e, v) => v.player(e.actorId) && v.expiry(e)],
    D195: [['actorId', 'anchorId', 'expiresAt'], (e, v) => v.player(e.actorId) && role(e.anchorId) && v.expiry(e)],
    D254: [['actorId', 'expiresAt'], (e, v) => v.player(e.actorId) && v.expiry(e)],
    D265: [['actorId', 'expiresAt'], (e, v) => v.player(e.actorId) && v.expiry(e)],
    D287: [['actorId', 'monsterId', 'expiresAt'], (e, v) => v.player(e.actorId) && v.target(e.monsterId) && v.expiry(e)],
    D237: [['actorId', 'expiresAt'], (e, v) => v.player(e.actorId) && v.expiry(e)],
    D288: [['actorId', 'monsterId', 'expiresAt'], (e, v) => v.player(e.actorId) && v.monster(e.monsterId) && v.expiry(e)],
    D247: [['actorId', 'startedAt', 'granted', 'expiresAt'], (e, v) => v.player(e.actorId) && v.past(e.startedAt) && Number.isInteger(e.granted) && e.granted >= 0 && e.granted <= SIT_GAIN
      && e.expiresAt === e.startedAt + timedFor('D247')]
  },
  phaseEffects: {
    D188: [['actorId', 'asPlayerId'], (e, v) => v.player(e.actorId) && v.player(e.asPlayerId) && e.actorId !== e.asPlayerId],
    D194: [['actorId'], (e, v) => v.player(e.actorId)],
    D197: [['actorId'], (e, v) => v.player(e.actorId)]
  },
  readings: {
    D185: [['actorId', 'targetKind', 'targetId', 'isFake', 'readAt'], (e, v) => ['monster', 'view'].includes(e.targetKind) && text(e.targetId) && typeof e.isFake === 'boolean'
      && (e.targetKind === 'view' || v.target(e.targetId))],
    D207: [['actorId', 'recordId', 'text', 'readAt'], e => text(e.recordId) && text(e.text, MAX_TEXT)],
    D257: [['actorId', 'mode', 'recordId', 'text', 'exposed', 'readAt'], e => text(e.recordId) && (e.mode === 'clue'
      ? text(e.text, MAX_TEXT) && e.exposed === null
      : e.mode === 'expose' && typeof e.exposed === 'boolean' && (e.exposed ? text(e.text, MAX_TEXT) : e.text === null))]
  },
  notices: {
    D266: [['recordId', 'real', 'at', 'actorId'], (e, v) => text(e.recordId) && typeof e.real === 'boolean' && v.past(e.at) && v.player(e.actorId)]
  },
  armed: {
    D180: [['actorId', 'teammateId'], (e, v) => v.player(e.actorId) && v.player(e.teammateId) && e.actorId !== e.teammateId],
    D192: [['actorId'], (e, v) => v.player(e.actorId)],
    D232: [['actorId'], (e, v) => v.player(e.actorId)],
    D241: [['actorId'], (e, v) => v.player(e.actorId)],
    D243: [['actorId'], (e, v) => v.player(e.actorId)]
  },
  crashes: { D192: [['actorId', 'roomId', 'fromPhaseId', 'startedPhaseId'], (e, v) => v.player(e.actorId) && text(e.roomId) && text(e.fromPhaseId) && (e.startedPhaseId === null || text(e.startedPhaseId))] },
  supplies: { D214: [['actorId', 'supply'], (e, v) => v.player(e.actorId) && SUPPLIES.includes(e.supply)] },
  unlocks: {
    D190: [['anchorId', 'lockKind', 'actorId'], (e, v) => role(e.anchorId) && LOCK_KINDS.includes(e.lockKind) && v.player(e.actorId)],
    D256: [['anchorId', 'lockKind', 'actorId'], (e, v) => role(e.anchorId) && e.lockKind === 'door' && v.player(e.actorId)]
  }
};
// Every reading also needs a known holder and a reading time that is not in the future.
for (const shape of Object.values(SHAPES.readings)) {
  const check = shape[1];
  shape[1] = (e, v) => v.player(e.actorId) && v.past(e.readAt) && check(e, v);
}

// Static deep validation; with rt it also checks players, monsters and clock bounds.
function validateState(store, rt) {
  if (store === undefined) return true;
  if (!plain(store)) fail('Invalid community/everyday checkpoint store');
  assertSafeTree(store);
  for (const k of Object.keys(store)) if (!STORE_LISTS.includes(k)) fail(`Unknown community/everyday checkpoint list ${k}`);
  const players = rt?.state?.players, monsters = rt?.state?.monsters;
  const now = rt && typeof rt.now === 'function' ? rt.now() : null;
  const decoys = new Set((Array.isArray(store.director) ? store.director : []).filter(r => plain(r) && r.kind === 'decoy').map(r => r.recordId));
  const v = {
    player: id => text(id) && (!players || Object.hasOwn(players, id)),
    monster: id => text(id) && (!monsters || Object.hasOwn(monsters, id)),
    target: id => text(id) && (!monsters || Object.hasOwn(monsters, id) || decoys.has(id)),
    past: at => time(at) && (now === null || at <= now),
    expiry: e => time(e.expiresAt) && (now === null || e.expiresAt <= now + timedFor(e.sourceId))
  };
  const unique = (list, keyOf, label) => { if (new Set(list.map(keyOf)).size !== list.length) fail(`Invalid community/everyday checkpoint: duplicate ${label}`); };
  for (const k of STORE_LISTS) {
    const list = store[k];
    if (!Array.isArray(list) || list.length > (k === 'director' ? MAX_DIRECTOR : MAX_ENTRIES)) fail(`Invalid community/everyday checkpoint ${k}`);
    if (list.some(e => !plain(e))) fail(`Invalid community/everyday entry in ${k}`);
    if (k === 'director') {
      if (!list.every(directorShape)) fail('Invalid community/everyday entry in director');
      if (players && !list.every(r => r.kind !== 'traitor' || Object.hasOwn(players, r.recordId))) fail('Invalid community/everyday entry in director');
    } else if (k === 'trails') {
      if (!list.every(e => exactKeys(e, ['monsterId', 'nodes']) && v.monster(e.monsterId) && Array.isArray(e.nodes) && e.nodes.length <= MAX_TRAIL && e.nodes.every(role))) fail('Invalid community/everyday entry in trails');
    } else {
      for (const e of list) {
        const shape = Object.hasOwn(SHAPES[k], e.sourceId) ? SHAPES[k][e.sourceId] : null;
        const keys = shape && [...shape[0], ...(PHASE_LISTS.includes(k) ? SCOPE_KEYS : []), 'sourceId'];
        if (!shape || !exactKeys(e, keys) || (PHASE_LISTS.includes(k) && !(text(e.roomId) && text(e.phaseId))) || !shape[1](e, v)) fail(`Invalid community/everyday entry in ${k}`);
      }
    }
  }
  unique(store.director, r => `${r.kind}\n${r.recordId}`, 'Director record');
  unique(store.trails, t => t.monsterId, 'trail');
  unique(store.armed, a => `${a.sourceId}\n${a.actorId}\n${a.teammateId || ''}`, 'armed token');
  unique(store.crashes, c => c.actorId, 'crash');
  unique(store.unlocks, u => u.anchorId, 'unlock');
  unique(store.timed.filter(t => t.sourceId === 'D247'), t => t.actorId, 'sit');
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
  if (!plain(data) || !exactKeys(data, ['version', 'store']) || data.version !== VERSION || data.store === undefined) fail('Invalid community/everyday checkpoint');
  validateState(data.store, rt);
  const restored = clone(data.store);
  if (suppressConsequences) {
    rt.state[STORE_KEY] = restored;
    return { restored: true, pruned: 0 };
  }
  return atomic(rt, () => {
    rt.state[STORE_KEY] = restored;
    const pruned = prune(rt);
    rt.event('community-everyday-items-restored', null, { pruned });
    return { restored: true, pruned };
  });
}

// ---- Per-viewer view -----------------------------------------------------------

const PRIVATE_KEYS = ['actorId', 'roomId', 'phaseId'];
const strip = entry => Object.fromEntries(Object.entries(clone(entry)).filter(([k]) => !PRIVATE_KEYS.includes(k)));
const READING_KIND = { D185: 'truth-test', D207: 'weakness', D257: 'group-chat' };

// Resolved live from the Director and the monster state, so nothing secret sits in the timed entry.
function resolveReveal(rt, s, e) {
  const base = { sourceId: e.sourceId, expiresAt: e.expiresAt };
  switch (e.sourceId) {
    case 'D189': return { ...base, kind: 'traitor-mark', traitorIds: s.director.filter(r => r.kind === 'traitor').map(r => r.recordId) };
    case 'D195': return { ...base, kind: 'mirror', anchorId: e.anchorId, trueReflection: dir(s, 'mirror', e.anchorId)?.text ?? null };
    case 'D254': return { ...base, kind: 'calendar', monsters: patrolPaths(rt, s) };
    case 'D265': return { ...base, kind: 'astrolabe', coreNodes: s.director.filter(r => r.kind === 'core').map(r => r.nodeRole) };
    case 'D287': return { ...base, kind: 'plate-truth', monsterId: e.monsterId, isFake: true };
  }
  return null;
}

function publicSummary(rt, viewerId = null) {
  const s = live(rt);
  if (!s) {
    return {
      readings: [], reveals: [], sitting: false, movementBlocked: false, extraItemSlots: 0, instantRetrieval: false, supplies: [],
      freeCastWaiting: false, instantChannelArmed: false, channelTimeMultiplier: 1, messageBlockArmed: false, rerollArmed: false, instantUseArmed: false,
      disguised: false, chalkGrip: false, playlistLooping: false, stuckMonsterIds: [], verdicts: [], unlockedAnchors: [], lockedAnchors: [],
      availableDirectorTargets: { viewIds: [], machineIds: [], mirrorAnchors: [] }
    };
  }
  const now = rt.now(), timed = activeTime(s.timed, now), armed = id => s.armed.some(x => x.sourceId === id && x.actorId === viewerId);
  const ids = kind => [...new Set(s.director.filter(r => r.kind === kind).map(r => r.recordId))];
  return {
    // Private: only the holder sees these.
    readings: activePhase(s.readings, rt).filter(x => x.actorId === viewerId).map(x => ({ kind: READING_KIND[x.sourceId], ...strip(x) })),
    reveals: timed.filter(x => x.actorId === viewerId && x.sourceId !== 'D247' && x.sourceId !== 'D237' && x.sourceId !== 'D288').map(x => resolveReveal(rt, s, x)).filter(Boolean),
    sitting: Boolean(sitEntry(s, now, viewerId)),
    movementBlocked: isMovementBlocked(rt, viewerId),
    extraItemSlots: capacityBonus(rt, viewerId),
    instantRetrieval: instantRetrieval(rt, viewerId),
    supplies: s.supplies.filter(x => x.actorId === viewerId).map(x => x.supply),
    freeCastWaiting: s.armed.some(x => x.sourceId === 'D180' && x.teammateId === viewerId),
    instantChannelArmed: armed('D192'),
    channelTimeMultiplier: channelTimeMultiplier(rt, viewerId),
    messageBlockArmed: armed('D232'),
    rerollArmed: armed('D241'),
    instantUseArmed: armed('D243'),
    disguised: disguiseAs(rt, viewerId) !== null,
    chalkGrip: blocksDisarm(rt, viewerId),
    // Public by design.
    playlistLooping: !canEnterChase(rt),
    stuckMonsterIds: [...new Set(timed.filter(x => x.sourceId === 'D288').map(x => x.monsterId))],
    verdicts: activePhase(s.notices, rt).map(x => ({ kind: 'machine-verdict', ...strip(x) })),
    unlockedAnchors: s.unlocks.map(x => x.anchorId),
    lockedAnchors: s.director.filter(r => r.kind === 'lock' && !s.unlocks.some(u => u.anchorId === r.recordId)).map(r => r.recordId),
    // Public IDs only (never truth flags or secret text) so UI target pickers can populate targets.
    availableDirectorTargets: { viewIds: ids('view'), machineIds: ids('machine'), mirrorAnchors: ids('mirror') }
  };
}

// Strict allow-list: whatever a caller bolts onto one of this module's events, a viewer only ever
// receives the public fields. The holder additionally keeps the target they chose.
const EVENT_KEYS = {
  [EVENT_USED]: ['itemId', 'usesRemaining', 'sourceId', 'operation', 'expiresAt', 'anchorId', 'recordId', 'real', 'monsterId', 'teammateId', 'steadiedId',
    'downedId', 'fromNode', 'toNode', 'channelPenaltyMs', 'extraItems', 'sanityGained'],
  'community-everyday-discount-spent': ['sourceId', 'saved'],
  'community-everyday-message-blocked': ['sourceId', 'kind'],
  'community-everyday-reroll-granted': ['sourceId', 'kind'],
  'community-everyday-instant-use': ['sourceId'],
  'community-everyday-instant-channel': ['sourceId'],
  'community-everyday-supply-claimed': ['sourceId', 'supply'],
  'community-everyday-hold-released': ['sourceId', 'reason'],
  'community-everyday-sit-finished': ['sourceId', 'gained'],
  'community-everyday-items-restored': ['pruned']
};

function redactEvent(event, viewerId) {
  if (!plain(event) || !Object.hasOwn(EVENT_KEYS, event.type)) return event;
  const keep = ['at', 'type', 'actor', ...EVENT_KEYS[event.type]];
  if (event.type === EVENT_USED && (event.actor === viewerId || !ITEMS.get(event.sourceId)?.privateTarget)) keep.push('target');
  // The supply a holder claims stays theirs.
  if (event.type === 'community-everyday-supply-claimed' && event.actor !== viewerId) return Object.fromEntries(Object.entries(event).filter(([k]) => keep.includes(k) && k !== 'supply'));
  return Object.fromEntries(Object.entries(event).filter(([k]) => keep.includes(k)));
}

module.exports = {
  VERSION, STORE_KEY, DATA, ITEMS, itemDefinitions, instanceIds, initialState: emptyStore, ensure, reset, tick,
  useItem, use: useItem, applyItem: useItem,
  canCross, canTarget, canApplyStatus, activeLureAnchor, consumeHealthBlock, capacityBonus, meleeDamageBonus, isMovementBlocked, onMove, clearActorHold,
  pack, serialize: pack, unpack, restore: unpack, validateState, publicSummary, snapshot: publicSummary, redactEvent,
  // Extra read-only hooks this module's items need.
  canEnterChase, canCharge, channelTimeMultiplier, blocksDisarm, disguiseAs, instantRetrieval, isAnchorUnlocked, isAnchorLocked,
  // Mutating hooks.
  consumeSpellDiscount, interceptMessage, consumeReroll, consumeInstantUse, consumeInstantChannel, claimSupply, onMonsterCross,
  // Server-only Director producers.
  recordDirector, removeDirector, directorRecords,
  ITEM_TYPES: Object.freeze(itemDefinitions()), INSTANCE_IDS: Object.freeze(instanceIds())
};
