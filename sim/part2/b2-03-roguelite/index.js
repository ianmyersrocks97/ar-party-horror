'use strict';

/**
 * Roguelite Layer Module (b2-03)
 * CommonJS — no ESM, no transpilation.
 * 
 * This module carries the §R lock as the source of truth and exports
 * the roguelite layer configuration: XP pacing, currency, memories,
 * scares, profile schema, and mode comparison.
 * 
 * Forbidden: npm, commits, phone/, host/, other folders.
 */

const roguelite = {
  /**
   * Modes: Jackbox one-shot vs progressive roguelite.
   * Jackbox one-shot: zero persistence — nothing carries across nights.
   * Roguelite: persists XP, level, earned currency, unlocks,
   * belief levels, profession tiers. Coins persist only within the night.
   */
  modes: {
    oneShot: 'jackbox',
    roguelite: 'progressive'
  },

  /**
   * XP at debrief — always awarded at Debrief, never at round end,
   * never before the Haunt begins, never for a run ended by ALL-STOP.
   */
  xpAtDebrief: true,

  /**
   * Performance cap per haunt — LOCKED (§R). Performance lines P-01–P-10
   * pay at most this many XP per haunt per player, on top of the C6 lines.
   */
  performanceCapPerHaunt: 200,

  /**
   * Traitor cap per haunt — LOCKED (§R). The only per-haunt traitor cap;
   * 200 is the performance cap (P-01–P-10 only), not a traitor cap.
   */
  traitorCapT04PerHaunt: 50,

  /**
   * Hero max XP per haunt — LOCKED. A perfect hero earns this much.
   */
  heroMaxPerHaunt: 525,

  /**
   * Traitor max XP per haunt — LOCKED. A perfect traitor earns 50 XP less
   * than a perfect hero despite the same-band win rule.
   */
  traitorMaxPerHaunt: 475,

  /**
   * Level gates — belief L2/profession T2 at Level 5; belief L3/profession T3
   * at Level 10. L1 at Level 1 (no gate).
   */
  levelGates: [5, 10],

  /**
   * Pacing — approximate. L5 about 6 haunts / 2 nights, L10 about 24 haunts
   * / 7 nights on the locked C6 scale.
   */
  pacing: 'L5 about 6 haunts / 2 nights, L10 about 24 haunts / 7 nights, labeled approximate',

  /**
   * EC unlock costs — LOCKED (§R). Tier 1 = 500 at Level 1, Tier 2 = 1,500
   * at Level 5, Tier 3 = 3,000 at Level 10.
   */
  ecUnlocks: {
    1: 500,
    5: 1500,
    10: 3000
  },

  /**
   * Currency name — not locked. The working name `EC` / `earnedCurrency`
   * is already in C6 §7. No player-facing name is locked; the user may
   * choose from the 8 options. N-01 Scares is rejected (collides with
   * §4.2 scare mechanic). Default is null (unspecified).
   */
  currencyName: null,

  /**
   * Currency recommendation — PROPOSED, not locked. N-02 Nightmares is the
   * cleanest choice: horror-flavoured, unused elsewhere, short, instantly
   * understood, no collision. N-01 Scares is explicitly rejected.
   */
  currencyRecommendation: {
    name: 'Nightmares',
    status: 'PROPOSED'
  },

  /**
   * Memories change stats — false. Memories and scares are hints/taunts
   * only, NEVER stats. They never change Health, damage, move speed,
   * Sanity maximum, hit chance, dodge chance, or crit chance.
   */
  memoriesChangeStats: false,

  /**
   * Scares change stats — false. Scares are hints/taunts only, NEVER stats.
   * They never change Health, damage, move speed, Sanity maximum, hit
   * chance, dodge chance, or crit chance. Move speed is doubly barred
   * (C-13): no move-speed change ever.
   */
  scaresChangeStats: false,

  /**
   * Stockpile across runs — false. Items, in-night currency, equipment-slot
   * contents, reshuffle tokens, boss state, traitor assignment, pawned value,
   * hidden-slot contents do NOT persist across runs. Only XP, level, earned
   * currency, unlocks, belief levels, profession tiers, memories, and scares
   * persist.
   */
  stockpileAcrossRuns: false,

  /**
   * Equipment slots — start at 2, cap at 5. Slot growth is DRAFT. Starting
   * at 2 is shared between one-shot and progressive; progressive gains +1
   * per haunt completion + level-up, cap 5.
   */
  equipmentSlotsStart: 2,
  equipmentSlotsCap: 5,
  slotsStatus: 'DRAFT',

  /**
   * Dracula starter genre exception — null. Not applied in this module.
   * The exception (Option A vs Option B) is a user decision (merge C8).
   */
  draculaStarterException: null,

  /**
   * Memory kinds — 5 kinds, hints/taunts only, never stats, never items,
   * never slots. Earned by doing inside a completed haunt at Debrief.
   * Each kind is one short plain line. Caps: one per haunt per player;
   * max 40 memories total (DRAFT UI cap, not power cap).
   * 
   * When the cap is hit, the oldest memory of that kind is replaced
   * (PROPOSED — the newest lesson is the one worth keeping).
   */
  memories: {
    kinds: [
      { id: 'M-01', name: 'Weakness memory', earnedBy: 'Land the haunt\'s weakness by doing in R1 (P-01)', effect: 'Shown as a hint on the card before the haunt ("Fire kills mummy rats in 1 hit"). Reminder, not a spoiler.', cap: 'One per haunt per player. Max 40 memories total (DRAFT — 11 genres × ~3 haunts + a few extra).' },
      { id: 'M-02', name: 'Counter memory', earnedBy: 'Use a belief item as a counter successfully (e.g. Ganesh clears a labyrinth block)', effect: 'Listed on the card as a known counter for that haunt. Does NOT give you the item — you still have to find it in the run. It tells you what to look for.', cap: 'One per haunt per player.' },
      { id: 'M-03', name: 'Room memory', earnedBy: 'Draft a room and find a weakness counter in it (P-08)', effect: 'The Lobby shows "last time, the [room type] had a [counter]" as a draft hint. The room is NOT guaranteed to have it again — the draft re-rolls. The hint is a nudge, not a promise.', cap: 'One per haunt per player.' },
      { id: 'M-04', name: 'Boss memory', earnedBy: 'Perform the R3 finishing move (P-03) or fell the boss', effect: 'The boss\'s finishing move is listed on the card ("Wipe the forehead while he is down"). Same rule as M-01: a reminder for you, not a spoiler for others.', cap: 'One per haunt per player.' },
      { id: 'M-05', name: 'Traitor memory', earnedBy: 'Be the traitor and survive to Debrief without being exposed before R3 (T-06)', effect: 'The card notes "You have played traitor in [haunt] and stayed hidden." It is private — only you see your traitor memories.', cap: 'One per haunt per player. Private by default.' }
    ],

    /**
     * Hard line: memories never grant items, never change stats, never
     * unlock haunts, never fill equipment slots.
     */
    hardLine: 'if a cross-run effect would still work when read aloud as a sentence on the back of the player card, it is a memory. If it needs a number, an item, or a slot to work, it is a stockpile and it is banned.'
  },

  /**
   * Scare kinds — 5 kinds, hints/taunts only, never stats, never items,
   * never slots. Per-player, not per-party. The house remembers YOU.
   * Earned by doing inside a completed haunt at Debrief. Caps: one per
   * haunt per player. Max 10 death scares (DRAFT — one per genre + spare).
   * When the cap is hit, the oldest scare of that kind is replaced
   * (PROPOSED — the newest lesson is the one worth keeping).
   * 
   * Clearing: a scare is cleared when the player WINS the haunt it belongs
   * to. Win the mummy haunt, and the mummy death scare is gone — you beat
   * the thing that killed you, and the house forgets. The memory stays;
   * the scare goes. This is the roguelite\'s redemption loop.
   */
  scares: {
    kinds: [
      { id: 'S-01', name: 'Death scare', earnedBy: 'Downed / killed by a specific monster in a haunt', effect: 'That monster\'s taunts in the next run of that haunt name the death ("I got you last time" — per haunt file, taunt lines are DRAFT). The monster does NOT get stronger from a death scare alone — the scare is a taunt, not a stat buff.', cap: 'One per haunt per player. Max 10 death scares (DRAFT — one per genre + spare).' },
      { id: 'S-02', name: 'Down scare', earnedBy: 'Downed (not killed) in a round', effect: 'The Director\'s fake footsteps in the next run of that haunt are more likely to target the room where you were downed (fake-noise targeting, logged, pre-briefed).', cap: 'One per haunt per player.' },
      { id: 'S-03', name: 'Panic scare', earnedBy: 'Panic (Sanity broken / panic state, per C4) in a haunt', effect: 'The next run of that haunt starts with one extra ambient scare in R1 (a whisper, a flicker — ambient lanes from the ambient file, genre-independent). DRAFT: one extra ambient event, not a stat change.', cap: 'One per haunt per player.' },
      { id: 'S-04', name: 'Possession scare', earnedBy: 'Possessed by a demon / trickster in a haunt (H5 possession, or equivalent)', effect: 'The next run of that haunt, the possession prompt comes earlier (R1 instead of R2, DRAFT) — the demon remembers you were easy to possess. Kid tier: no possession, so no possession scare in Kid tier.', cap: 'One per haunt per player.' },
      { id: 'S-05', name: 'Betrayal scare', earnedBy: 'Betrayed by a traitor (the traitor\'s action downed you or cost the haunt)', effect: 'The next run, the Director\'s asymmetric prompts are more suspicious toward you (a private prompt that says "someone is lying" — DRAFT, per haunt file). It does NOT name the traitor. It makes you paranoid, which is the point.', cap: 'One per haunt per player.' }
    ],

    /**
     * Hard line: scares never grant items, never change stats, never
     * unlock haunts, never fill equipment slots.
     */
    hardLine: 'if a cross-run effect would still work when read aloud as a sentence on the back of the player card, it is a scare. If it needs a number, an item, or a slot to work, it is a stockpile and it is banned.'
  },

  /**
   * Hard line for both memories and scares: the one-line test. If a
   * cross-run effect would still work when read aloud as a sentence on the
   * back of the player card, it is a memory or a scare. If it needs a
   * number, an item, or a slot to work, it is a stockpile and it is banned.
   */
  oneLineTest: 'if a cross-run effect would still work when read aloud as a sentence on the back of the player card, it is a memory or a scare. If it needs a number, an item, or a slot to work, it is a stockpile and it is banned.',

  /**
   * How they persist (mechanics). Store: per-player profile fields
   * `memories: Memory[]` and `scares: Scare[]` (DRAFT schema — `id`, `kind`,
   * `hauntId`, `genre`, `text`, `earnedAt`). The profile lives on the player's
   * phone (cache) with the host's hash-chained SQLite as authority for the
   * party (C6 §7 — final store is a C1 lock, OPEN). Written at Debrief, always
   * alongside XP/EC — never mid-haunt, never before the Haunt begins, never
   * for a run ended by ALL-STOP.
   */
  persist: {
    store: 'per-player profile fields memories and scares; profile lives on player\'s phone (cache) with host\'s hash-chained SQLite as authority',
    text: 'each memory/scare is one short plain line, no numbers (e.g. "Fire kills mummy rats in 1 hit"; "Died to the Minotaur charge in R3")',
    earning: 'by doing only: every M-01–M-05 and S-01–S-05 is earned by an action inside a completed haunt (landing the weakness, using a counter, drafting well, performing the finishing move, staying hidden as traitor, being downed, panicking, being possessed, being betrayed). Nothing is earned in the Lobby, in the shop, or by idling.',
    caps: 'one memory of each kind per haunt per player; one scare of each kind per haunt per player. Max 40 memories total and max 10 death scares (both DRAFT, UI caps, not power caps). When the cap is hit, the oldest memory/scare of that kind is replaced (PROPOSED — the newest lesson is the one worth keeping).',
    clearing: 'a scare is cleared when the player WINS the haunt it belongs to. Memories are never cleared by winning — knowledge is not punished. Kid tier: scares shown as "the house remembers" in Mom\'s voice, without gore or personal taunts. No possession scare exists in Kid tier (no possession in Kid tier).'
  },

  /**
   * What does NOT persist (the stockpile ban). Items (weapons, tools,
   * necklaces, liquids, light, keys); in-night currency (resets at Lobby);
   * Reshuffle Door Tokens found in a run; equipment-slot contents (slots
   * persist but what fills them is found fresh each run); board-ups /
   * barricades / room drafts; traitor assignment (fresh every haunt); boss
   * Health / position / in-run state (rebuilt every run; only buildup §5
   * persists); pawned-item value / merchant credit (pawn pays in-night
   * currency, which resets); hidden-slot contents (starts empty every run).
   */
  stockpileBan: [
    'items (weapons, tools, necklaces, liquids, light, keys)',
    'in-night currency (resets at Lobby)',
    'Reshuffle Door Tokens found in a run',
    'equipment-slot contents (slots persist; what fills them is found fresh)',
    'board-ups / barricades / room drafts',
    'traitor assignment (fresh every haunt)',
    'boss Health / position / in-run state (rebuilt every run; only buildup §5 persists)',
    'pawned-item value / merchant credit (pawn pays in-night currency, which resets)',
    'hidden-slot contents (starts empty every run — PROPOSED, roguelite OQ-11)'
  ],

  /**
   * Boss buildup — 4 tiers, behaviour only, never stats. Buildup is per
   * haunt, per player. Moves by OUTCOME, not time: win → tier up; lose →
   * tier down (never below 0). Never increases Health, damage, or move
   * speed (all LOCKED). Never changes win condition, finishing move, or
   * weakness (weakness learned in R1 still works in R3 at every tier).
   * 
   * The two numeric changes are ×10-compliant: tier-2 supporting-count
   * change is +10 (flat add, multiple of 10); tier-3 stun-threshold change
   * is +10 (50 → 60, both multiples of 10).
   */
  bossBuildup: {
    tiers: [
      { id: '0', name: 'Stranger', outcome: 'Default, no wins yet', changes: 'Base boss. No buildup changes.' },
      { id: '1', name: 'Recognised', outcome: '1 win against this boss', changes: 'Boss\'s taunts name the player. Boss checks the player\'s last hiding spot first. No stat change.' },
      { id: '2', name: 'Hunted', outcome: '2 wins in a row (consecutive; loss resets streak)', changes: 'Boss gains ONE counter to the player\'s favourite tactic. Supporting count goes up by 10 (flat add, ×10-compliant). No Health / damage change.' },
      { id: '3', name: 'Nemesis', outcome: '3 wins in a row (max tier)', changes: 'Boss gains a second counter AND a visible variation (different skin/tint/ambient, visual/story only). Stun threshold goes UP by 10 (50 → 60, both ×10-compliant). Taunts are personal (name, belief, item). No Health / damage change.' }
    ],

    /** Never does: never increases Health, damage, or move speed. */
    never: 'never increases the boss\'s Health, damage, or move speed. Health 200 / damage 20 are locked. Never changes the win condition, the finishing move, or the weakness.',

    /** Party tier rule: highest tier among players. */
    partyTier: 'The boss that spawns in a party uses the HIGHEST buildup tier among the players in the party. Announced at Haunt Roll before R1 starts.'
  },

  /**
   * EC pacing alongside XP. Two economies share the same nights. EC is
   * paid only on the C6 lines: complete a haunt 100, survive all 3 rounds 50,
   * win 50, first time in a new genre 100, full night (3 haunts) 100.
   * Performance lines and traitor lines pay XP only, not EC — EC is steady
   * and predictable, not spiky with performance.
   * 
   * Pacing table: win every haunt = 700 EC/night; complete but do not win =
   * ~400 EC/night.
   */
  ecPacing: {
    winEveryHaunt: 700,
    completeButNotWin: ~400,
    nightsToTier1: '~1 (win rate) / ~1.3 (complete rate)',
    nightsToTier2: '~2.1 (win rate) / ~3.8 (complete rate)',
    nightsToTier3: '~4.3 (win rate, L10 gate binds) / ~7.5 (complete rate, L10 gate binds)'
  },

  /**
   * The currency-name decision path (PROPOSED — what would decide it).
   * The name is player-facing in the Lobby store, on every price, and in
   * C6 §7 (`earnedCurrency`, `ecCost`). Picking it renames the display name,
   * not the code — the code fields can stay `earnedCurrency`/`ecCost`
   * whatever the player-facing name is.
   * 
   * The decision path, in order:
   * 1. Collision check: eliminates N-01 (Scares collides with §4.2) and
   *    N-05 (Hauntings collides with "haunt" the verb/noun).
   * 2. Say-it-in-a-sentence test: N-02 Nightmares and N-04 Soul Coins pass
   *    cleanly. N-03 Ectoplasm is long on a price tag. N-07 Courage fails the
   *    third sentence in spirit.
   */
  currencyDecisionPath: {
    step1: 'Collision check: eliminates N-01 (Scares collides with §4.2 mechanic) and N-05 (Hauntings collides with "haunt" the verb/noun). A name that fails this check is out unless the collided mechanic is renamed first — and renaming the scare mechanic to save a currency name is backwards.',
    step2: 'Say-it-in-a-sentence test: N-02 Nightmares and N-04 Soul Coins pass cleanly. N-03 Ectoplasm is long on a price tag. N-07 Courage fails the third sentence in spirit ("You have 700 Courage" reads as a stat, not a wallet — and Courage-as-spendable confuses "spend the thing you need to play").'
  },

  /**
   * Dracula starter genre exception — null. Not applied in this module.
   * The exception (Option A vs Option B) is a user decision (merge C8).
   * Whether Dracula under Option A pays the first-time genre bonus; whether
   * the exception covers Golem/Mummy too.
   */
  draculaStarterException: null,

  /**
   * Persistence across runs.
   */
  oneShotPersistsNothing: true,
  roguelitePersistsXp: true,
  roguelitePersistsUnlocks: true,
  coinStockpilePersists: false,

  /**
   * T04 traitor XP pacing.
   */
  t04PayPerAction: 10,
  t04MaxActions: 5,

  /**
   * T04 XP function: pay 10 per qualifying action, at most 5 actions,
   * so the return is never above 50. A sixth action does not add XP.
   */
  t04Xp: function(actionCount) {
    return Math.min(actionCount, 5) * 10;
  },

  /**
   * Unresolved design questions (all null until player decision).
   */
  ecVsLevelBinding: null,
  permadeath: null,
  scareClearCount: null,
  xpPools: null,
  prayersWritten: 0,

  /**
   * Open questions for the currency/EC decision path.
   * Each has selected: null until a choice is recorded.
   */
  openQuestions: [
    { q: 'currency name', selected: null },
    { q: 'EC versus level binding', selected: null },
    { q: 'Dracula starter exception', selected: null },
    { q: 'permadeath', selected: null },
    { q: 'scare-clear count', selected: null },
    { q: 'one versus separate XP pools', selected: null }
  ]
};

module.exports = roguelite;