# Gap Lane 09 — Multi-Use Follow-Ups Fleshed (B2-11)

**Date:** 2026-11-10. **Status:** DRAFT — for the user to lock. **Lane:** L09, gap-filling wave.
**Sources read in full:** `multi-use-items-combos-20261110.md` (OQ-01–OQ-18), `multi-use-followups-20261110.md` (§1–§11, incl. the 435-item tag assignment and NQ-01–NQ-15), `decisions-20261110-user-locks.md`, `numbers-economy-fleshed-20261110.md` (§2, §2.4), `mystery-box-20261110.md`, `crafting-open-questions-resolved-20261110.md`, `item-buff-table-full-200-20261109.md` (D32, D43, D61, D149 rows), `common-items-catalogue-20261109.md` (COM-07, COM-67, COM-68, COM-76, E36 rows), `weapons-master-20261109.md` (04M Kirpan), `haunts-combat-stats-rules-20261109.md` (§6, §6.5, §8, §12), `class-system-beliefs-professions-haunt-math.md` (Karen, Kirpan), `noise-detection-monster-ai-spec-20261106.md` (decoy rule), `player-card-landscape.md` (Karen purse).
**No master file edited.** No new items, no new effects outside the definitions in §5, no locked values invented, no prayer texts, no downloads. Every number below is **LOCKED** (with file + section citation) or **PROPOSED** (with reasoning). Nothing here is locked by this file — the user locks it.

## 0. What this file does — and what it does NOT redo

The prior follow-ups file (`multi-use-followups-20261110.md`) already delivered, as DRAFT: the full 435-item material-tag assignment (301 tagged / 134 untagged), chest placement/count (§8), and the chest loot table (§9). This file does **not** re-list those tables. It fleshes what that file explicitly left open:

1. **§1** — the HOLD-OUT rename (OQ-11): the recommendation plus the exact edit list, file by file.
2. **§2** — "one-time clothes" (OQ-08): both readings, full case for each, mechanics of each, and the sub-questions the phrase hides. A recommendation is given, clearly labeled — nothing is picked silently.
3. **§3** — the Kirpan D32 dagger-class question (OQ-05): ruled with the gesture test, the equity audit, and the respect check.
4. **§4** — thrown item lost vs retrievable (OQ-12) plus the use-cost question: a complete retrieval procedure with exceptions.
5. **§5** — medicine combos (OQ-09): DEFINED — one contextual use each for COM-67, COM-68, COM-07, and E36, plus the shared field-medicine rule they hang on.
6. **§6–§7** — chest placement and loot (OQ-17, OQ-07): the prior file's counts/bands carried forward by reference, plus the build-ready procedures that were missing (anchor reservation, overflow, key guarantee, roll procedure, trap numbers, economy interaction, L3 exclusion).
7. **§8** — the 134 untagged items (OQ-16 follow-up): the closest-tag test applied to every one; 1 item gains a tag, 133 stay untagged with reasons; the FOOD / LEATHER / PLASTIC questions answered as recommendations; NQ-01–NQ-06 answered.
8. **§9** — what changes in existing files (list only). **§10** — open questions.

## 1. The HOLD-OUT rename (OQ-11) — RECOMMEND: lock HOLD-OUT

### 1.1 The collision, stated once more

The combat file uses **Hold** to mean "hold down on the screen" — a timed channel (combat file §6: "Holding down on the screen does DIFFERENT things depending on what you are holding / looking at"; §6.5 table lists reload 2s, door 5s, barricade 10s, revive 3s, ritual 10s, heal/calm 3s, "Hold a crucifix / candle up to use it" 2s). The multi-use spec §3f uses **HOLD** to mean "the item is held in front of you and can be used as a PROJECTILE" — an equip mode, the ready state for a throw. Same word, two different things, in the same game, in the same sentence: "Hold the crucifix to HOLD it" is unusable. The combat file itself promises the player a label: "The phone shows a small label for what a hold will do, BEFORE you hold" (§6). One word cannot label two different actions.

### 1.2 Recommendation

**Rename the new mode HOLD-OUT.** The existing screen Hold does not change at all — not one of its 19 occurrences in the combat file is touched. That is the whole point of the rename: the old word keeps its old meaning everywhere, and the new mode gets a new word. The alternative (keep the shared word and let context separate them) is rejected: the two meanings collide exactly where the player reads a label, and context cannot separate a label from the action it labels.

**De facto adoption already exists** — three other lanes already use HOLD-OUT for the ready state and never use bare "Hold" for it: `animation-authoring-20261110.md` §8.5/OQ-A15 ("Proposed rename HOLD-OUT stands"), `weapon-gap-items-20261110.md` ("hold the plate out (HOLD-OUT)"), `host-tools-lobby-20261110.md` ("HOLD-OUT for the projectile-ready state and 'hold-down channel' for the [screen hold]"). Locking the rename ratifies what the design already does; it does not invent a term.

### 1.3 Exact changes, file by file (list only — no file edited here)

| File | Change |
|---|---|
| `multi-use-items-combos-20261110.md` §3f | HOLD (ready) → **HOLD-OUT** throughout; the DRAFT timing stays: HOLD-OUT is an equip mode, same 1s equip channel; switching EQUIP ↔ HOLD-OUT is a 1s channel (DRAFT); an item cannot be both EQUIPPED and in HOLD-OUT at once. |
| `multi-use-items-combos-20261110.md` §3g | "An item must be HELD before it can be thrown" → "An item must be in **HOLD-OUT** before it can be thrown." The throw chain becomes: equip (1s, LOCKED, combat §6.5) → switch to HOLD-OUT (1s, DRAFT) → throwing motion → stun 2s (LOCKED, §3g). |
| `multi-use-items-combos-20261110.md` §2.1, §4 OQ-11 | Slot (d) THROW references HOLD-OUT; OQ-11 marked "rename recommended, user to lock." |
| `haunts-combat-stats-rules-20261109.md` §6 / §12 (gesture section) | ADD one definition line: "HOLD-OUT: an equip mode — the item is held out in front of the player, projectile-ready (see multi-use spec §3f). HOLD-OUT is not a Hold (screen hold-down channel)." No existing "Hold" text changes. |
| `haunts-combat-stats-rules-20261109.md` §6.5 table | ADD one row: "Switch EQUIP ↔ HOLD-OUT | 1s | DRAFT (multi-use §3f)." |
| `player-card-landscape.md` + C7 card spec §1 | EQUIP vs HOLD modes → EQUIP vs **HOLD-OUT** modes. |
| `animation-authoring-20261110.md`, `weapon-gap-items-20261110.md`, `host-tools-lobby-20261110.md` | No change — they already use HOLD-OUT. |

### 1.4 What is NOT a Hold and does not change

- **Crafting "hold together 10s"** (crafting OQ-C22, LOCKED channels 2s/1s/10s/3s) is a screen Hold — unchanged.
- **"Hold a crucifix / candle up to use it" 2s** (combat §6.5) is a screen Hold — unchanged.
- **Sigil tracing** (multi-use §3h) is real-hand motion tracing, not a Hold — unchanged.
- **"Hold still"** (noise spec: no step noise at all) is a player instruction, not a channel — unchanged.

## 2. "One-time clothes" (OQ-08) — both readings, full cases

The user's phrase, verbatim from the multi-use spec §3e: **"one-time clothes."** Two readings exist. This section presents both, with the mechanics of each spelled out, and gives a labeled recommendation. Nothing is picked silently.

### 2.1 Reading (a): the clothing is CONSUMED after one use

**Mechanics.** A worn garment that holds a hidden item is spent — it stops being a hidden slot — after one use. But the phrase does not say *which* use consumes it, and the three possible triggers are three different games:

| Trigger | What happens | Consequence |
|---|---|---|
| (a1) On stash | The garment is consumed the moment an item is hidden in it. | Every hide costs a garment. Hiding becomes a consumable action; a player who hides three items in a night burns three garments. |
| (a2) On retrieve | The garment lasts until the hidden item is taken out, then it is spent. | The garment is a one-trip container: hide once, retrieve once, garment gone. |
| (a3) On a blocked steal | The garment is spent only when it defeats a theft attempt (traitor 5s steal, goblin snatch). | The garment is a one-shot shield. In a haunt with no thief, it lasts all night — in practice identical to reading (b) there. |

Under any (a) trigger, the hidden item itself is **not** lost when the garment is consumed — it drops to the player's inventory (PROPOSED if (a) is chosen; the item was never the thing being spent). If the player's inventory is full when the garment burns, the item drops to the floor at the player's node and must be picked up (3s pickup channel, LOCKED, combat §6.5) — PROPOSED, consistent with the drop rules.

**Case for (a).**
- It is the user's exact words: "one-time" most plainly means "used once, then gone."
- It prices a strong protection. A permanent un-stealable slot is powerful against the traitor (whose win needs 3 stolen items, DRAFT, multi-use §3e) and goblins; a consumable garment makes the protection a decision, not a default.
- It matches the incentive principle (multi-use §2.4, USER-LOCKED): players are rewarded for using items down to their state change. A garment that is spent is a garment that was used.

**Case against (a).**
- The trigger is unspecified, and the three triggers play differently — (a) cannot be built until the trigger is also locked.
- It punishes players for using the feature at all: every hide costs a garment, and garments are belief items (a veil, a turban). Burning your own veil to hide something feels bad, and in a game that asks players to feel represented by their belief items, a belief garment that vanishes on use is a sour note.
- It complicates the teach: "your clothes hide one thing" is one sentence; "your clothes hide one thing once, then vanish, depending on when" is a rules paragraph.

### 2.2 Reading (b): the hidden slot holds ONE item

**Mechanics.** A worn garment holds exactly one extra item, hidden from other players' inventory view, for as long as the player wears it. The garment is not consumed. The item can be stashed and retrieved; retrieving it from the hidden slot is a **1s channel (PROPOSED, DRAFT — equip class, same as the 1s equip channel, combat §6.5)**. The hidden item cannot be stolen by the traitor's 5s steal or by a goblin (LOCKED protection, multi-use §3e). It is NOT protected from the Director, the monster, or a haunt rule that takes an item by design (DRAFT, multi-use §3e). One garment = one hidden item; wearing two garments does not give two hidden slots (PROPOSED — the hidden slot is one slot per player, not one per garment; otherwise a player in a veil, gloves, and a turban would hold three hidden items).

**Case for (b).**
- It matches the spec's own §3e language, written from the same dictation: "holds one extra item," "holds ONE item," "one extra item and to HIDE an inventory item." The spec's author heard the same words and wrote "one item."
- It passes the learning-curve rule (multi-use §2.3): "your clothes hide one thing" is instantly relatable — a pocket, a sleeve, a veil fold. No rules paragraph needed.
- The protection is the point, not the cost. The hidden slot exists so a player can keep one thing safe from thieves; making the garment vanish turns a defensive feature into a consumable tax.
- It is simpler to build: no consumption trigger, no drop-to-inventory edge case, no garment-economy to balance.

**Case against (b).**
- It reads "one-time" as "one item at a time," which is a paraphrase, not the plain words.
- A permanent un-stealable slot is strong against the traitor win condition — but the traitor still has every visible slot to steal from, and the hidden slot holds one item only. The strength is bounded by design.

### 2.3 Recommendation — (b), PROPOSED, user to lock

**Recommend reading (b): the hidden slot holds ONE item; the garment is not consumed.** Reasons: the learning-curve rule favors it, the spec's own §3e language already says it, and (a) cannot be built without a second lock (the trigger) that the user has not given. If the user picks (a) instead, recommend trigger **(a3) on a blocked steal** — it is the only trigger where the garment is spent doing its job (defeating a theft) rather than spent on bookkeeping (stash/retrieve) — and the hidden item drops to inventory, not lost.

### 2.4 Sub-questions the phrase hides

- **Which garments count?** The multi-use spec §1.2 says CLOTH is the hidden-slot class (LOCKED: "cloth = hidden-slot class, via §3e"). But the user's examples are "a veil, rings, gloves, a turban" — and rings (e.g. D186 Equality Ring, METAL) and gloves (COM-77 Work Gloves, untagged — leather gap, §8) are NOT cloth. And not all CLOTH is worn: D22 Prayer Rug is CLOTH and is not worn. So the tag alone cannot be the gate. **Recommend (PROPOSED): the hidden-slot class is any one worn item** — a card accessory or a worn CLOTH item; rings and gloves count because they are worn on the body. The CLOTH tag is the common case, not the gate. The user's examples outrank the spec's gloss. User to lock. A full worn-vs-not-worn audit of CLOTH items (D22 is the known counterexample) is follow-up for the inventory/card file, not done here.
- **Karen (OQ-18).** Karen's passive is USER-LOCKED (class file L254, L364): 2 inventory slots → 4, hoarder — "cannot put items down once picked up." **Recommend (PROPOSED, carried from multi-use §3e): the hidden slot is separate from the slot count for everyone — Karen has 4 inventory slots + 1 hidden slot.** Under reading (a) the purse is a profession passive, not a worn item — it is never consumed. Under either reading, the hoarder rule blocks *dropping/discarding*, not stashing or using: Karen may stash an item in the hidden slot and retrieve it to use, throw, or pawn it — she may not drop it on the floor. PROPOSED; user to lock (see §10 NQ-20).
- **Card rule.** A turban as a hidden-slot item is an INVENTORY item, not a card appearance change (multi-use §3e, PROPOSED). Belief = shirt/jacket only, no headwear — the card rule stands; the hidden slot does not touch the card.

## 3. The Kirpan D32 dagger-class question (OQ-05) — RECOMMEND: YES

### 3.1 The facts

- **What it is:** "A ceremonial small sword, one of the Five Ks, symbolizes defending the oppressed and justice" (class file L47). **D32 is the Sikh shop weapon** — weapons master 04M, KEPT (weapons-master L63, L240).
- **What it does:** buff table D32 — "Cut one web / bargain / binding / blocked path; defend a teammate being dragged or tagged, once" (2 uses, Instant / 15s). Weapons master 04M — Melee, **20 damage, 10 swings**, arm's reach (~1m), **fist grip, straight cut**; secondary: one cut severs a web, bargain, binding, or blocked path, and a cut that frees a dragged/tagged teammate breaks the grab instantly.
- **The class test:** multi-use §3d defines dagger-class "by what the item IS, not by a new list" — items whose gesture is the vertical thrust / stab. The precedents in the same section show the test is really **"held like a knife"**: COM-39 Screwdriver ("hold it like a knife and it is a knife"), COM-53 Shears (blades shut, hold them shut and they are a knife), COM-63 Glass Bottle (broken — smash it, hold the neck, and it is a knife). A straight cut vs a thrust is a strike direction, not a grip: the kirpan is held in a **fist grip** (weapons master 04M), the same grip as every dagger in the game.
- **The lockpick gesture** (multi-use §3c): line the dagger up with the lock, turn it lockpick-style — a twist gesture with the real hand holding the dagger. A small sword inserts and twists exactly as a dagger does.

### 3.2 Ruling — YES, dagger-class for chest keys AND dagger lockpick

**The Kirpan D32 counts as dagger-class.** It opens dagger-keyed chests (the chest "recognises its owner" — multi-use §3d) and it picks locks under the dagger-lockpick rule (10s channel DRAFT, no use cost DRAFT per OQ-03, immediately re-pickable on interrupt DRAFT per OQ-04). PROPOSED — user to lock.

**Why, in three parts.**

1. **The gesture test passes.** Fist grip, small blade, held like a knife. The kirpan is the same size class as a dagger and the same grip class as a dagger. Nothing in the test excludes a straight-cut blade; the test excludes large weapons (swords, axes, hammers), not small ones.
2. **The equity audit demands it.** Sikh has **no other key-class item**. D31 Kara is a wrist bracelet — medallion-class is necklace-form only (multi-use §3d), so the Kara is not a medallion key. D33 Kanga Comb clears afflictions; D37 Langar Bowl is a thrown offering; D38 Khanda Emblem is a truth-cut reveal. If the Kirpan is excluded, a Sikh player can never open a chest with their own belief items — they would need a COM dagger (COM-34 etc.) while other beliefs open chests with theirs. That punishes a player for their real belief, which the satire rule forbids (satirize the institution/stereotype, never punish a player for their real belief).
3. **The respect check passes.** The kirpan is already the Sikh shop weapon (04M, KEPT) — players already wield it in combat, cutting bindings and breaking grabs. Using it as a key (an honor framing: the chest recognises its owner) and as a lockpick (the same twist gesture as any dagger, the same respectful fist-grip handling as combat) adds no new disrespect. The kirpan is never a joke item and never a "jimmy" — the handling is identical to its combat handling. What would be disrespectful is the alternative: telling Sikh players their sacred blade is not good enough to open a chest while a kitchen knife is.

### 3.3 What this does NOT decide

- **The Kara D31 as medallion-class:** medallion-class is necklace-form (D04 Rosary, D71 Mala, D83 Taiji Pendant, D117 Pentagram Pendant). The Kara is a wrist bracelet. **Recommend NO (PROPOSED)** — necklace-form only, as written. Flagged for the user (see §10 NQ-21): if bracelets counted, Sikh would have a medallion path as well.
- **The full D-item dagger-class enumeration** stays with the mapping (multi-use §3d: "the full dagger-class enumeration (which D-items qualify) is follow-up work for the mapping, not asserted here"). This file rules only on D32. The mapping applies the same "held like a knife" test to the other blades (D12 Blade of Kali, D20 Durga Sword, D271 Wooden Stake, D282 Excalibur Token, D283 Harpoon) — it does not re-litigate D32.
- **OQ-03 / OQ-04 ride along:** the kirpan as a lockpick inherits the dagger-lockpick proposals (no use cost; immediately re-pickable). If the user locks a use cost or a jam rule for daggers, it applies to the kirpan too — no special case.

## 4. Thrown item: lost vs retrievable (OQ-12) — RECOMMEND: RETRIEVABLE, with exceptions

### 4.1 Locked ground

Throw to stun is USER-LOCKED (multi-use §3g): any item in inventory can be thrown at a monster as a generic stun, **even if it has run out of uses**; stun = **2s**; the stun applies at the throw; range = the monster must be in camera view in the same room. The user's reasoning is recorded: it should not be a net loss, since you have to take the item out to throw it.

### 4.2 Recommendation — retrievable at the landing node

**A thrown item lands at the target's node (the monster's node) and can be picked back up.** Retrieval = walk to that node + **pickup 3s channel (LOCKED, combat §6.5)**. The item keeps its remaining uses on retrieval. PROPOSED — user to lock.

**Why retrievable, not lost.**
- The user's own reasoning ("it should not be a net loss") points this way: a lost item is a net loss, and the spec already prices the throw as a trade (the item, for 2s of safety). If the item is gone forever, the trade is the item's whole remaining value for 2s — too expensive for anything but a spent item, and the throw would become a spent-item-only move. Retrievable keeps the throw live for unspent items.
- The retrieval itself is the cost: you must walk to the monster's node and stand there for a 3s pickup while the stun lasts only 2s. The monster is awake for at least 1s of your pickup, at arm's reach. That is a real risk, priced in time and position, not in the item.
- It matches the incentive principle (multi-use §2.4): a thrown item that comes back is an item you keep using; a thrown item that vanishes teaches players never to throw anything they care about.

### 4.3 Exceptions — when a thrown item IS lost

| Case | Lost? | Why |
|---|---|---|
| **GLASS-tagged items** (e.g. a blessing-water bottle, COM-63 is already broken) | **YES — lost (shatters on impact).** | Consistent with the GLASS rule (multi-use §1.2, DRAFT): glass shatters when it takes a hit. Throwing a full water bottle for a stun loses the water — that is the trade, and it is the player's call. |
| **Powder / dispersing primaries thrown as their primary use** (D294 Spicy Pocket Sand) | **YES — spent, not retrievable.** | The powder disperses on impact; there is nothing to pick up. Its uses ARE the throw. |
| **Everything else, spent or unspent** | **NO — retrievable at the landing node.** | The item is an object on the floor. |
| **Thrown item taken by a goblin** | **YES — gone with the goblin (until recovered by play).** | Existing mechanic (multi-use §3e): goblins steal items and run when hit. A floor item is stealable. The Director may take it; the haunt file decides recovery. This is a risk of throwing, not a rule of throwing. |

### 4.4 The spent-item loop is self-limiting (not an exploit)

A spent item (0 uses) can be thrown, retrieved, and thrown again — the throw is USER-LOCKED even for spent items. The loop: throw (2s stun) → walk to the node → pickup 3s → throw again. The stun (2s) is shorter than the pickup (3s), so the monster is awake for at least 1s of every pickup, and the player must stand at the monster's node to retrieve. The loop costs position and exposure every cycle; it is a risk loop, not free stun. No additional cooldown is proposed. (If playtesting shows the loop is too strong, the fix belongs to the throw rule — e.g. a spent item shatters on its second throw — not to this file. Flagged, §10 NQ-22.)

### 4.5 Use cost — RECOMMEND: no use cost (confirm the spec's DRAFT)

Throwing an unspent item **costs no use**. The risk is the item itself (on the floor next to the monster), not its uses. A thrown unspent item keeps its remaining uses on retrieval (e.g. a 2-use bandage roll thrown and retrieved is still a 2-use bandage roll). PROPOSED — user to lock. This confirms multi-use §3g's DRAFT proposal; it does not change it.

### 4.6 What the generic stun does NOT cover — primary-throw items

Items whose **primary use IS a throw** use their primary effect when thrown, **not** the generic 2s stun (PROPOSED clarification — the spec does not state it; it follows from multi-use §2.1: "the primary effect is the item's job"):

| Item | Primary throw | Generic stun? |
|---|---|---|
| D229 Avocado Pit | 10 damage + knock the monster back one node (new-beliefs master; 3 uses) | No — the primary replaces it. One throw, one effect. |
| D37 Langar Bowl Toss | 10 damage, monster pauses 10s to eat the offering (weapons master note) | No. |
| D294 Spicy Pocket Sand | Spread up to 3 + DoT 10/tick × 3 over 30s (numbers DRAFT, crafting resolution) | No — and not retrievable (§4.3). |
| Everything else | — | Yes — the improvised throw is the 2s stun. |

PROPOSED — user to lock (see §10 NQ-23). A primary-throw item thrown for its primary effect costs a use (it is the primary use); an improvised throw costs no use (§4.5). The distinction is the item's job, not the gesture.

### 4.7 Procedure and interactions

- **Throw chain:** equip (1s, LOCKED) → switch to **HOLD-OUT** (1s, DRAFT, §1) → throwing motion, phone forward → stun applies at the throw; the player sees the result when they look back (multi-use §3g, LOCKED).
- **Noise:** throw makes ~5m noise (DRAFT, multi-use §3g proposal — consistent with drop/use noise and with the noise spec's throw/drop decoy rule: "throw/drop an item" pulls the killer to the node).
- **Miss:** no miss mechanic is specced — the stun applies at the throw if the monster is in camera view in the same room; a throw at a monster in another room does nothing (multi-use §3g, LOCKED). The item still lands at the target node and is retrievable.
- **Keys thrown:** a dagger/medallion key thrown is retrievable under the same rules. A key lost to a goblin (§4.3) is covered by the key-guarantee rule (§6.4) — the haunt guarantees a findable key.
- **Hidden-slot items:** must be retrieved from the hidden slot first (1s, DRAFT, §2.2) before they can be thrown — you cannot throw what you are wearing.
- **Monster movement:** if the monster moves nodes while the player retrieves, the item stays at the landing node, not on the monster.

## 5. Medicine combos (OQ-09) — DEFINED

### 5.1 Primary effects (existing — LOCKED sources, not changed here)

| Item | Primary effect | Uses | Timing |
|---|---|---|---|
| COM-67 Painkillers | Swallow: clear one pain or sluggish-hands affliction from yourself and +10 Health (catalogue L217) | 2 | Instant / 20s |
| COM-68 Bandage Roll | Wrap yourself: +20 Health to yourself (catalogue L218) | 2 | Instant / 20s |
| COM-07 First Aid Kit | Bandage a teammate: +30 Health to one other player. Cannot use on yourself (catalogue L94) | 1 | Instant / 30s |
| E36 Ix Chel — Moon Medicine | Drink it: +20 Health and +10 Sanity (catalogue L35) | 2 | Instant / 20s |

Sluggish hands (combat file L185): the affliction — "your channels take 50% longer until cleared — by medicine, by Coffee Cup Blessing D43, or by a ritual step." D43 is DROPPED (2026-11-10, history only). Downed (combat L188): Health 0 = DOWNED — "You cannot move, attack, or use items." Revive (combat L119, L188): Hold 3s (LOCKED) — "Revive restores 50 Health, 0 Sanity (they wake up scared)."

### 5.2 The shared rule — field medicine (PROPOSED)

**During a revive Hold (3s, LOCKED), the reviver may spend medicine uses to modify the revive outcome.** This is the medicine combo system: medicine × the revive context. The channel time does not change (still 3s, stretched to 4.5s if the reviver has sluggish hands, per the existing rule — the medicine does not shorten it). Each medicine below has exactly one contextual use under this rule, plus COM-67's preventive dose (§5.3). All numbers are ×10. All are PROPOSED — user to lock.

### 5.3 Per-item contextual uses

**COM-67 Painkillers — preventive dose (contextual).** Swallow painkillers while NOT afflicted: **ignore the next pain or sluggish-hands affliction until the end of the current round.** Costs 1 use (of 2). Grounding: COM-76 Takeaway Coffee does exactly this pattern — "Drink it: +10 Sanity and ignore the next sleep/drowsy affliction" (catalogue L226). The mechanic ("ignore the next affliction") already exists; this applies it to pain/sluggish-hands. Design test: everyone knows "take painkillers before it hurts." Play value: a 10s channel (dagger lockpick, chest-open, sigil trace, ritual) stretches to 15s under sluggish hands — the preventive dose protects the channel you are about to start. Duration cap "end of the current round" is DRAFT (COM-76 states no expiry — that is a pre-existing gap in COM-76, not fixed here; see §10 NQ-25). The reactive use (clear an affliction you already have, +10 Health) is the primary and is unchanged.

**COM-68 Bandage Roll — revive boost (contextual).** Spend 1 use during a revive Hold: the revived player wakes at **70 Health (50 + 20)** instead of 50. Grounding: 50 is the LOCKED revive number; 20 is the bandage's own primary number. 70 is ×10. Design test: bandaging the person you are picking up is the first thing anyone does. The bandage's self-use (+20 to yourself) is the primary and is unchanged.

**COM-07 First Aid Kit — kit-revive (contextual).** Spend the kit's 1 use on a downed teammate, **instant** (the kit's listed timing is Instant / 30s), no Hold: the teammate wakes at **+30 Health**. Trade vs the Hold-revive: faster (instant vs 3s) but weaker (30 vs 50), and it consumes the kit's only use. Design test: a first aid kit is for helping someone else — that is the whole point of carrying one (catalogue L94). Alternative considered and rejected: kit as a Hold-boost (50 + 30 = 80) — it wastes the kit's instant advantage, since the reviver is tied up for 3s anyway; recorded here, not proposed.

**E36 Ix Chel Moon Medicine — revive-administered (contextual).** Spend 1 use during a revive Hold: the revived player wakes at **50 Health + 10 Sanity**. The reviver administers the drink to the downed player as part of the Hold (the downed player cannot drink it themselves — downed players cannot use items, combat L188). **CONFLICT FLAGGED:** the combat file locks "Revive restores 50 Health, 0 Sanity (they wake up scared)." This is a defined, costed exception to that lock — it spends a 2-use item to buy the Sanity back. It is PROPOSED, and it needs the user to lock the exception explicitly, not silently. **Stacks with the bandage boost** (different stats, different items, both spent): a full field-hospital revive = 3s Hold + 1 bandage use + 1 moon-medicine use → **70 Health + 10 Sanity**. DRAFT.

**What painkillers do NOT do at a revive:** a downed player cannot swallow (downed = cannot use items), so painkillers cannot revive and cannot be given to a downed player. Recorded, not a gap.

### 5.4 What is NOT defined (deliberately)

- **No medicine × poison/infection/rot use.** D149 Purification Sauna Token owns that job ("clear one poison, infection, or rot from the holder," buff table D149). No poison mechanic is specced in the combat file, so there is nothing for a medicine to clear. Overlap recorded, not defined.
- **No medicine × curse use.** Blessing water owns curse-clearing. Overlap recorded, not defined.
- **No medicine × fire/burn use.** The multi-use spec §3b proposes water does NOT work on a burning player; no burn affliction on players is specced. Nothing to define.

### 5.5 Medicine × the universal slots (throw / pawn)

- **Throw:** all four medicines can be thrown for the generic 2s stun (LOCKED, multi-use §3g) under the §4 rules — retrievable at the landing node, no use cost. Throwing your only bandage for a stun is the trade.
- **Pawn:** healing items have a LOCKED shop price of 20 (numbers file §2), so COM-67 / COM-68 / COM-07 pawn for **10** (50% of 20, LOCKED formula); spent medicines pawn for **10 flat** (LOCKED). E36's shop price is undefined — it is a pantheon item, not a shop-slot item — so its pawn value cannot be computed from the formula. See §10 NQ-29.

## 6. Chest placement — build-ready spec (OQ-17)

### 6.1 Carried forward (source: multi-use-followups-20261110.md §8 — DRAFT, user to lock)

- **10 chests per haunt.** All placed at haunt start (Round 1). Opened chests stay open/empty; unopened chests persist across rounds. No chest respawns mid-haunt.
- **Starting Hall: 0 chests.** "No monster in the Starting Hall. Ever." (combat L18) and weapons never spawn there (combat §8) — chests follow the same rule: play rooms only.
- **Split by distance from the Starting Hall: farthest room 4, middle room 3, nearest room 3** (4 + 3 + 3 = 10).
- **20 chests for Archetype A8 Race / Treasure or Free-for-All; 20 is the cap; modifiers do not stack.** Split 7 / 7 / 6.
- **Anchors:** a chest sits at a door, table, corner, or mirror anchor. **No chest at a vent anchor** (vents are monster entries; weapons never spawn at a vent either — combat §8).
- **Key split per 10-chest haunt: 5 dagger-keyed, 4 medallion-keyed, 1 sigil-locked** (20-chest: 10 / 8 / 2). The specific key per chest is set in the haunt file.
- **Per-genre table** (haunt IDs and genre loot weightings): carried from the prior file §8.3 / §9.3, not re-listed here.

### 6.2 NEW — anchor reservation (TV room)

The TV room's three anchors are **RESERVED** and take no chest: mystery box (left), shop (corner), crafting table (right) — the L-formation, USER-LOCKED (crafting resolution OQ-C08; mystery-box file). TV-room chests use the room's **other** anchors. If the TV is in the Starting Hall (allowed — combat L15: the TV is in one of the 3 rooms or the Hall), the Hall still takes 0 chests and the shop/table/box anchors sit in the Hall instead; the three play rooms keep their 4/3/3 shares. PROPOSED.

### 6.3 NEW — one chest per anchor, and overflow

**One chest per anchor (PROPOSED).** If a room's distance share exceeds its free anchors, the excess moves to the nearest room with a free anchor (outward first — farthest room overflows into the middle, middle into nearest, nearest into middle), and the Director logs the move. **Minimum (PROPOSED):** a haunt needs ≥10 free play-room anchors for the full 10 chests; if the scanned house has fewer, chests = free anchors available. (Phase 0/1 is 1 room / 5 anchors — chests are a later phase; the minimum is flagged for the user, §10 NQ-31.) The haunt file names the anchor per chest; the Director logs any overflow move.

### 6.4 NEW — key assignment and the key guarantee (answers prior file NQ-08)

- The haunt file names each chest's key (one specific dagger or medallion — multi-use §3d, USER-LOCKED: daggers and medallions are UNIQUE KEYS).
- **Key-guarantee rule (PROPOSED):** every haunt guarantees **≥1 dagger-keyed and ≥1 medallion-keyed chest whose key is held by the party at haunt start OR findable in the haunt** — in the shop rotation, in another chest's loot (band 61–80, §7.2), or as a key spawn. A key that is findable spawns at a **door anchor in the chest's room**, reusing the combat §8 key-spawn rule ("a key spawns at the door it opens, never in another room"). Without the guarantee, a haunt can roll all-unusable keys and its chests are decoration. User to lock.
- **Key chains (PROPOSED):** a chest's loot may include a dagger/medallion that is another chest's key — Blue Prince-style chaining. The haunt file may designate chains; a chain is never required to finish the haunt.
- **Key consumption (RECOMMEND KEPT, carried from multi-use §3d OQ-06 proposal):** the key is kept when the chest opens — it is a key, and a key that vanishes after one chest makes the unique-key rule punishing. User to lock.
- **Chest access vs shop access (PROPOSED):** chest access does NOT follow shop access rules. The shop-access rule (BAAL-lance merchant access during a round; Hacker hack) governs buying and pawning at the merchant. Chests are haunt objects in play rooms: any player may open one in any phase, subject only to the key/channel. The table-access flag (crafting OQ-C08) and the box-access flag (mystery-box OQ-MB-02) are separate questions for the TV-room anchors — chests are not TV-room anchors.

### 6.5 Opening channels (carried, restated in one place)

| Action | Channel | Status |
|---|---|---|
| Chest-open (key equipped, 1s equip) | 10s | DRAFT (multi-use §3d) |
| Chest-open, Locksmith T1 / T2 / T3 | 10% / 20% / 30% faster (9s / 8s / 7s) | USER-LOCKED amendment (multi-use §3d); profession itself PROPOSED |
| Locksmith T3 pick a locked chest without a key item | Same Hold, no key needed | USER-LOCKED amendment; profession PROPOSED |
| Dagger lockpick (any dagger-class item, no key item) | 10s | DRAFT (multi-use §3c) |
| Sigil trace (hand-motion, 10s cap) | 10s cap | DRAFT (multi-use §3h); failure = reset + ~3m noise (DRAFT) |

Interrupt for all of the above = move away or take a hit (combat §6.5). **Chest visibility (PROPOSED):** a chest is not visible until the player is within 2m of its anchor with the camera on it — the combat §8 item-visibility rule ("an item is NOT visible until you are within 2m of its anchor and your camera is on it"). A rare chest's gold trim is visible under the same rule: you must get close to see it is rare, before opening.

### 6.6 Chest vs the spawn budget

Chests are containers, not items — they sit **outside** the combat §8 spawn count (total items per haunt = players × 3 + 2 for the TV merchant). Chest loot adds items beyond that budget; the haunt file logs it. Flagged for the numbers lane, not re-priced here (§7.4).

## 7. Chest loot — build-ready spec (OQ-07)

### 7.1 Carried forward (source: multi-use-followups-20261110.md §9 — DRAFT, user to lock)

Roll 1–100 per chest opened:

| Band | Chance | Loot |
|---|---|---|
| 01–10 | 10% | **TRAP** — one existing trap effect (§7.3). No damage. |
| 11–40 | 30% | **COINS** — 10 coins (11–20), 20 coins (21–30), or 30 coins (31–40), 10% each. Coins persist only within that party night (same rule as merchant currency). |
| 41–60 | 20% | **COMMON ITEM** — one item from the COM consumable/useful pool: COM-01–COM-20, COM-40–COM-43, COM-64–COM-83. No COM weapons in this band. |
| 61–80 | 20% | **BELIEF / PANTHEON ITEM** — one D-item or E-item from the haunt's genre pool. DRAFT weighting: items belonging to a belief present in the party roll first; generic-pool E-items fill the rest. |
| 81–90 | 10% | **WEAPON** — one COM weapon (COM-21–COM-39, COM-44–COM-63) or one belief weapon (D-weapon row) the party does not already hold. |
| 91–100 | 10% | **CLUE** — one true clue about the haunt, delivered by the Director per the haunt file (e.g. the monster's next node, which room is safe, what the win step needs). No item. |

**Rare chest (DRAFT):** 1 chest in 10 is RARE (gold-trimmed AR overlay, visible before opening under the §6.5 visibility rule). In a 20-chest haunt, 2 are rare. Rare-chest loot: no trap band, no clue band. Roll: 50% weapon or belief/pantheon item (bands 61–90), 30% coins **50**, 20% common item. A rare chest still needs its key (or a Locksmith T3 pick, or a dagger lockpick at 10s DRAFT).
**Genre weighting** (which existing counter-items weight up ×2 in band 61–80): carried from the prior file §9.3, not re-listed here.
**What chest loot does NOT do** (carried, prior file §9.4): no item that does not already exist in D01–D286, E01–E66, or COM-01–COM-84; no sarcastic S-item (S101–S130 are a separate program); no shop-slot items that are not also in the item pools.

### 7.2 NEW — roll procedure

**Loot is rolled WHEN the chest opens, by the Director (host-authoritative), using the party's current inventory.** The roll result is logged in the haunt log (auditable). Reason: band 81–90 excludes weapons the party already holds, so the roll must see live inventory — a roll fixed at placement cannot know what the party holds at open time. PROPOSED.

**No-duplicate fallback (PROPOSED):** if the party already holds every weapon in the band 81–90 pool (edge case, late in a long night), the Director re-rolls into band 61–80 instead of handing out a duplicate. No second re-roll; the 61–80 result stands.

### 7.3 NEW — trap band fleshed (all three effects are existing mechanics)

The haunt file names which trap effect a chest carries, or the Director picks one at open (PROPOSED — Director picks, logged). No damage, ever (carried).

| Trap | What happens | Grounding (existing mechanic) |
|---|---|---|
| Noise ping | A whole-house noise ping fires from the chest's node; the monster investigates the chest's node. | Noise spec: "the killer investigates the decoy node first if it is the loudest/most recent ping" — a decoy noise (throw/drop an item, trigger a door) pulls the killer to the node. |
| Monster closes | The nearest monster moves one node closer to the chest. | Existing monster movement; no new mechanic. |
| Fake-noise burst | A fake-noise burst fires in the room, **~5m** (DRAFT — matches drop/use noise, multi-use §3g). | Fake noise is pre-briefed, logged, on cooldown, never lures to no-go (combat file). |

### 7.4 NEW — economy interaction (flagged, NOT re-priced)

Expected chest coins per chest: 30% coins × 20 average = **6 coins**. Per 10-chest haunt: 9 normal chests × 6 = 54, plus 1 rare chest (30% × 50 = 15 expected) = **69 coins/haunt expected if all 10 are opened**. Per 20-chest haunt: 18 × 6 + 2 × 15 = **138 coins/haunt expected**. The co-op earnings anchor is **260/haunt (LOCKED, numbers file §6)** — chest coins are **additive on top of the anchor**, roughly +27% if every chest is opened. This file does not re-price anything: the anchor is the numbers lane's (B2-01). Flagged for that lane to confirm — the anchor was locked before chests existed, so either the anchor absorbs chest coins or chests are a bonus on top. See §10 NQ-28. (For scale: a 10-chest haunt's expected 69 coins is 0.86 co-op rounds at the 80/round anchor, and buys 1 shop weapon at 60 with 9 left over.)

### 7.5 NEW — clue band: hint, not proof (PROPOSED)

**Recommend as a standing rule: a chest clue is a hint, never a proof piece.** Proof pieces are defined per haunt file; letting a 10% chest roll mint proof would let a party skip the haunt's proof chain by looting instead of playing. The haunt file may designate **one** named chest whose clue IS a proof piece (named in the haunt file, not rolled) — the exception is explicit, not random. PROPOSED — user to lock (answers prior file NQ-12 with a recommendation instead of a per-haunt shrug).

### 7.6 NEW — L3 exclusion for the chest weapon band (PROPOSED)

**Recommend: band 81–90 (WEAPON) excludes Level 3 belief weapons and the Block Glock** — the same exclusion the mystery box proposes (mystery-box file §2, PROPOSED: "L3 weapons are earned by leveling, not gambled"). Reasoning: L3 is earned through the XP gates (player-Level 5/10, LOCKED, numbers file). A chest handing out an L3 weapon bypasses those gates for free. Non-weapon belief items in band 61–80 are unaffected (they are consumables/utilities, not leveled weapons). PROPOSED — user to lock (see §10 NQ-27).

### 7.7 Pawn interaction (LOCKED formula, open application)

Chest loot can be pawned at the merchant under the **LOCKED** pawn formula (numbers file §2.4): 50% of shop price rounded DOWN to nearest 10; spent items 10 flat; gold-tagged +10. Computable pawn values for chest loot: own-class weapon 60 → **30**; off-class weapon 180 → **90**; healing items 20 → **10** (numbers file §2.4 table, LOCKED). Chest coins are already coins — no pawn needed. Items with no shop price (most D/E items) have no computable pawn value — see §10 NQ-29.

## 8. Material-tag assignment — the 134 untagged items (OQ-16 follow-up)

### 8.1 Method — the closest-tag test

A tag is assigned only if **one** of these holds: (a) the source states the material; (b) the object class definitionally has that material (a seed is plant matter); or (c) an identical filing already exists in the assignment (D277 Spilled Seeds Pouch = HERB, so seeds are HERB). Anything else stays UNTAGGED with its reason. **No material is invented.** Where the prior file's reason was wrong, the correction is recorded (D61, §8.3).

### 8.2 Result

**1 item gains a tag; 133 stay untagged.** New totals if the change locks: **302 tagged / 133 untagged of 435** (was 301 / 134). The change is DRAFT.

**The one change — D229 Avocado Pit → HERB (DRAFT).** A pit is a seed, and seeds are plant matter: D277 Spilled Seeds Pouch is already filed HERB + CLOTH in the prior file §6. Same filing, same material class, no invention. (D229 is also a primary-throw item — 10 damage + knockback one node, new-beliefs master — so the HERB tag now also marks a thrown plant projectile; the tag does not change its effect, per multi-use §1.4.)

### 8.3 The borderline call that does NOT change — D61 Mezuzah stays UNTAGGED

The prior file §2 noted D61 as "Case material not stated; holds a paper scroll." Two corrections: (1) the buff-table source row (D61) says "Mark a doorpost" — it does not mention a scroll at all; the scroll is real-world knowledge, not a source statement. (2) A real mezuzah scroll (klaf) is **parchment** — animal skin — not paper. Parchment has no tag in the taxonomy, and the case material is not stated. So D61 stays UNTAGGED: case unstated, content is parchment (no tag). The prior file's "paper scroll" wording is corrected here, not carried forward.

### 8.4 Full disposition of the 134 (grouped — every ID listed)

Reason codes: **MS** = material not stated (object class named, material not named — guessing would invent it). **ABS** = abstract (blessing, prayer, song, action, sound, digital effect — no physical object). **FOOD** = food/drink — no FOOD tag in the material taxonomy. **ANIM** = animal part (feather, horn, scale, tail, hair, pearl, seed/pit) — no tag fits. **ELEC** = electronic / plastic / mixed-material device — no single material tag. **LEATH?** = leather-shaped but material not stated (see §8.5). **AMB** = ambiguous between two stated possibilities.

| Group | Items | Disposition |
|---|---|---|
| MS — token / figure / statue / amulet / charm / cross / mask / emblem / board / stamp / ruler / bucket (58) | D01 Crucifix, D04 Rosary, D11 Ganesh Statue, D14 Lotus Mala, D21 Misbaha Prayer Beads, D25 Calligraphy Plaque, D33 Kanga Comb, D61 Mezuzah (see §8.3), D63 Dreidel, D71 Mala Prayer Beads, D78 Buddha Statue Token, D79 Dharma Wheel, D97 Mask Token, D102 Ice Wall Token, D105 Dome Sky Token, D108 NASA Photo Doubt Stamp, D109 Horizon Ruler, D111 Baphomet Sigil, D112 Inverted Cross Token, D114 Leviathan Cross, D119 Serpent Token, D124 Moon Phase Token, D125 Mercury Retrograde Charm, D129 House Token, D130 Comet Token, D137 DNA Helix, D138 Rocket Token, D140 Big Bang Token, D143 ARC Triangle, D147 Clear Bracelet, D150 Scientology Cross, D153 Black Helicopter Token, D155 Coded Message Decoder, D161 Baal Idol Statue, D163 Baal Altar Token, D164 Storm Lightning Token, D169 Spreadsheet Token, D176 Patriot Eagle Token, D177 Rally Air Horn, D178 Fake News Stamp, D179 Drain the Swamp Bucket, D188 Drag Crown, D195 Mirror Selfie Token, D242 Om Bead Bracelet, E08 Athena Owl, E10 Jupiter Eagle, E13 Eye of Horus, E14 Scarab, E16 Ishtar Star, E22 Kitsune Mask, E33 Tlaloc Rain Jar, E39 Celestial Hound Token, E48 Bastet Cat Charm, E56 Rahu Eclipse Mask, E57 Phra Phrom Four-Faced Token, E64 Lilith Night Owl Token, E66 Beelzebub Fly Token, D276 Rooster Crow Token | **All 58 STAY UNTAGGED (MS).** A default (e.g. "tokens = METAL") would tag 58 items on a guess — recommended against, §8.5. |
| ABS — abstract (18) | D16 Hanuman Blessing, D55 Word of Wisdom Tea Token, D100 Community Song Token, D148 Thetan Token, D149 Purification Sauna Token, D199 Spotter Handshake, D200 Pump Token, D205 The Handshake, D207 Old Head's Word, D236 The Long Sigh, D237 Unfinished Playlist, D239 Floor Nap, D260 The Lullaby, D285 Jonah's Prayer, E07 Zeus Lightning Token, E15 Enlil Wind, E24 Odin Eye, E27 Hellfire Ember | **All 18 STAY UNTAGGED (ABS).** No object exists to tag. No closest tag exists. |
| FOOD — food / drink (18) | D10 Communion Wafer Token, D27 Date of Breaking Fast, D64 Challah Bread †, D88 Peach of Immortality, D198 Meal Prep Box, D222 Firm Tofu Block, D223 Nutritional Yeast, D224 Seitan Steak, D225 Cashew Cheese Wheel, D226 Tempeh Slab, D227 Flaxseed Egg, D228 Hummus Pot, D246 Munchies Snack Pack, D255 Snack Pack, D284 Thor's Ox-Head Bait, COM-04 Rice Bowl with Random Meat, COM-05 Egg, COM-69 Energy Bar | **All 18 STAY UNTAGGED (FOOD).** No FOOD tag in the taxonomy; food's game role is per-item effects (e.g. D37's offering pause), not material. FOOD-tag proposal answered in §8.5. |
| ANIM — animal part (17) | D34 Kesh Hair Token, D68 Shofar Horn, D86 Dragon Scale, D89 Crane Feather, D116 Goat Horn, **D229 Avocado Pit → HERB (§8.2)**, E06 Dragon Pearl, E17 Eagle Feather, E19 Garuda Feather, E20 Naga Scale, E25 Valkyrie Wing, E26 Demon Horn, E31 Quetzalcoatl Plume, E34 Kukulkan Scale, E52 Coyote Trickster Tail, E53 Raven Feather, E62 Heimdall Gjallarhorn | **16 STAY UNTAGGED; 1 changes (D229 → HERB).** Horns stay untagged: horn is keratin, not bone — BONE would invent a material. Feathers, scales, tails, hair, pearl: no tag fits. |
| ELEC — electronic / plastic / mixed (14) | COM-02 Battery, COM-13 Walkie Talkie, COM-19 Credit Card, COM-41 Glow Stick, COM-43 Earplugs, COM-66 Plug-in Nightlight, COM-75 Baby Monitor, D41 Worship Band Guitar Pick, D160 Truth Frequency Radio, D191 Protein Shaker, D192 Pre-Workout Scoop, D234 Earbuds, D266 Geiger Counter, D267 Circuit Breaker | **All 14 STAY UNTAGGED (ELEC).** Mixed materials, no single tag. Phones stay METAL + GLASS under the optical-instrument rule — see §8.5 (prior file NQ-04). |
| LEATH? — leather-shaped, not stated (4) | D193 Lifting Belt, D253 The Purse (Bottomless), E09 Hermes Winged Sandal, COM-77 Work Gloves | **All 4 STAY UNTAGGED.** Each is "probably leather, not stated" (belt: leather/nylon; purse: leather assumed; sandal: leather assumed; gloves: leather or cloth). See §8.5. |
| AMB — ambiguous between two stated possibilities (5) | D43 Coffee Cup Blessing † (cup: ceramic or paper), D50 Fog Machine Puff (machine + fog), D87 Five Elements Charm (cycles five elements), D219 Dumpster Lid Shield (plastic or metal), COM-79 Measuring Tape (cloth or steel) | **All 5 STAY UNTAGGED (AMB).** Picking one of the two stated materials would be a guess. |

**Recount:** 58 + 18 + 18 + 16 + 14 + 4 + 5 = 133 untagged, + 1 changed (D229) = 134. † = DROPPED items (D43, D64) — tagged here for history only, per prior file NQ-14; they keep their dispositions.

### 8.5 Tag proposals and answers to prior file NQ-01–NQ-06

| Prior question | Recommendation (PROPOSED — user to lock) |
|---|---|
| **NQ-01 — Approve PAPER, WAX, METAL?** | **LOCK all three.** They meet the ≥3 rule (PAPER 41, WAX 7, METAL 73 items) and each is a real material with a real filing rule (paper = books/cards/charts; wax = candles; metal = general metal, vs IRON/STEEL for steel/iron weapons and tools only). Nothing in this file depends on them staying provisional. |
| **NQ-02 — Token default (tokens = METAL)?** | **NO default.** It would tag 58 items on a single guess and erase the distinction the assignment exists to preserve. The 58 stay untagged until a source states a material. |
| **NQ-03 — FOOD tag (18 items, 19 counting D43's drink)?** | **NO — recommend against.** The taxonomy is materials; FOOD is a category, not a material. Food's game role is already per-item effects (D37 Langar Bowl's offering pause, D27's breaking-fast effect). A FOOD tag would add a tag with no material rule behind it. Recorded as the user's call if they want it. |
| **NQ-04 — Electronics split (phones METAL + GLASS, other electronics untagged)?** | **KEEP the split.** A phone's defining interactable parts are a glass screen in a metal frame — definitional for the object class, not a guess about a specific item. The player holds the phone and looks at its screen; the glass is the part the game touches. Other electronics (radios, monitors, walkie-talkies) have plastic bodies and mixed materials — untagged. |
| **NQ-05 — Chalk = STONE (D197, COM-09, COM-72)?** | **KEEP STONE.** Chalk is limestone — a true material fact, not a guess. The learning-curve reading ("chalk is a rock you write with") is close enough, and the tag puts chalk in the salt-line family with D279 Salt Circle. DRAFT, user to confirm. |
| **NQ-06 — Gleipnir Chain D275 (IRON/STEEL vs the myth's silken ribbon)?** | **RE-FILE as CLOTH (DRAFT).** The myth is the authority for what the thing IS: a silken ribbon that looks soft and holds a wolf. The thin-genre draft's "Chain" is a name, not a material. Still tagged (count unchanged: 302 stays 302), tag changes IRON/STEEL → CLOTH. User to lock. |
| **LEATHER tag (4 items)?** | **CONDITIONAL — do not add yet.** All four candidates are "probably leather, not stated." The tag follows only if the user confirms the four are leather. If confirmed, LEATHER carries 4 items (≥3 rule met) and the four move from §8.4 LEATH? to tagged. Until then, untagged. |
| **PLASTIC tag (observed, NOT proposed)?** | Would carry ~9 items (D41, COM-19, COM-41, COM-43, D191, D192, D234, COM-66, COM-75). Not proposed — outside the task's tag set (15 + PAPER/WAX/METAL). Recorded as an observation for the user; if they want it, it meets the ≥3 rule. |

## 9. What this changes in existing files (list only — no file edited here)

- **multi-use spec** (`multi-use-items-combos-20261110.md`): §3f HOLD → HOLD-OUT (§1.3); §3g "must be HELD" → "must be in HOLD-OUT"; §2.1 slot (d); §4 OQ-05 (Kirpan YES — §3), OQ-08 (readings + recommendation (b) — §2), OQ-09 (medicine combos defined — §5), OQ-11 (rename recommended — §1), OQ-12 (retrievable + exceptions — §4); OQ-06 (key KEPT — §6.4), OQ-07 / OQ-17 (fleshed — §6/§7).
- **combat file** (`haunts-combat-stats-rules-20261109.md`): §6/§12 + one HOLD-OUT definition line; §6.5 + one row (EQUIP ↔ HOLD-OUT, 1s, DRAFT); revive + field-medicine rule (§5.2) joins the revive section; chest-open / dagger-lockpick / sigil-trace channels already listed in multi-use §5 — the fold-in adds them to §6.5 when the combat file is next edited. No existing "Hold" text changes.
- **buff table** (`item-buff-table-full-200-20261109.md`): medicine contextual uses as a column/section (§5.3); D229 HERB tag (§8.2); D275 CLOTH re-file if locked (§8.5); Kirpan dagger-class note (§3).
- **weapons master** (`weapons-master-20261109.md`): Kirpan 04M dagger-class flag (§3); D229 primary-throw note (§4.6).
- **shop file** (`religion-levels-affinity-shop-20261109.md` + C4 spells/shop §5.1): pawn of non-shop items is OPEN (§10 NQ-29) — no change until locked.
- **haunt files** (build/h0–h10 + s0): chest instances (which chest, which anchor, which key, what loot, which trap), key-guarantee compliance (§6.4), key chains, sigil-lock instances. Per-haunt, not in this spec.
- **class file** (`class-system-beliefs-professions-haunt-math.md`): hidden-slot class = any worn item, not CLOTH-tag-only (§2.4); Karen hoarder interaction (§2.4).
- **player-card file** (`player-card-landscape.md` + C7 card spec §1): EQUIP vs HOLD-OUT modes (§1.3).
- **numbers file** (`numbers-economy-fleshed-20261110.md`): chest-coin additive yield flagged (§7.4) — no re-price; pawn of non-shop items flagged (§10 NQ-29).
- **item-haunt mapping** (`item-haunt-mapping-20261110.md`): re-run after these land — the Kirpan's dagger-class, the medicines' revive uses, and the chest key/ loot rules change which haunts each item counters. Do NOT hand-edit the mapping; regenerate it from the generator.
- **animation / host-tools / weapon-gap files**: no change — they already use HOLD-OUT (§1.2).

## 10. OPEN QUESTIONS

### 10.1 Status of the multi-use spec's OQ-01–OQ-18 after this file

| # | Question | Status after this file |
|---|---|---|
| OQ-01 | Bat break vs armored monster | Unchanged — still open. |
| OQ-02 | Holy water fire-out identical vs belief-stronger | Unchanged — still open. |
| OQ-03 | Dagger lockpick: use cost / breakage risk | Unchanged — proposal stands (no cost). Kirpan inherits it (§3.3). |
| OQ-04 | Interrupted pick: re-pickable vs jammed | Unchanged — proposal stands (re-pickable). Kirpan inherits it (§3.3). |
| OQ-05 | Kirpan D32 dagger-class? | **RULED: YES (§3) — user to lock.** |
| OQ-06 | Chest key consumed vs kept? | **Recommendation carried: KEPT (§6.4) — user to lock.** |
| OQ-07 | Chest loot? | **FLESHED into a build-ready spec (§7) — user to lock.** |
| OQ-08 | "One-time clothes": consumed vs holds one item? | **Both readings presented; recommendation (b) (§2) — user to lock.** |
| OQ-09 | Medicine combos? | **DEFINED (§5) — user to lock.** |
| OQ-10 | Item-item combining? | Closed by the crafting lane (crafting spec §10, all 25 resolved) — not this file. |
| OQ-11 | HOLD terminology collision? | **Rename recommended: HOLD-OUT (§1) — user to lock.** |
| OQ-12 | Thrown item lost vs retrievable? | **RULED: retrievable with exceptions (§4) — user to lock.** |
| OQ-13 | Sigil failure consequence? | Unchanged — proposal stands (reset + ~3m noise). |
| OQ-14 | Pawn details (spent items, refusals, instant vs channel)? | Formula LOCKED (numbers file §2.4); policy details still open; non-shop-item pawn added as NQ-29. |
| OQ-15 | Shank uses? | Unchanged — proposal stands (10 stabs). |
| OQ-16 | Full material-tag assignment? | **Follow-up done (§8): 302 tagged / 133 untagged (DRAFT) — user to lock the delta (D229 HERB, D275 CLOTH, PAPER/WAX/METAL).** |
| OQ-17 | Chest placement/count? | **FLESHED into a build-ready spec (§6) — user to lock.** |
| OQ-18 | Hidden slot vs Karen's 2→4? | **Recommendation carried: separate (§2.4) — user to lock.** |

### 10.2 Status of the prior file's NQ-01–NQ-15 after this file

NQ-01 (PAPER/WAX/METAL — recommend LOCK), NQ-02 (no token default), NQ-03 (no FOOD tag), NQ-04 (keep phone split), NQ-05 (keep chalk = STONE), NQ-06 (re-file D275 as CLOTH) — all answered as recommendations in §8.5, user to lock. NQ-07 (chest totals — §6.1 carried, user to lock), NQ-08 (key guarantee — answered with the guarantee rule, §6.4), NQ-09 (sigil-locked 1-in-10 — carried, §6.1), NQ-10 (rare chest 1-in-10 — carried, §7.1), NQ-11 (trap rate/effects — fleshed, §7.3), NQ-12 (chest clue proof? — answered: hint, not proof, §7.5), NQ-13 (Block Glock numbering — untouched, not this lane), NQ-14 (DROPPED items keep tags for history — carried, §8.4), NQ-15 (S-items not in chests — carried, §7.1).

### 10.3 New questions raised by this lane (NQ-16–NQ-33)

| # | Question | Why it is open |
|---|---|---|
| NQ-16 | Lock the HOLD-OUT rename (§1)? | Three lanes already use it; the combat file's 19 "Hold" occurrences are untouched either way. Needs the user's word. |
| NQ-17 | "One-time clothes": (a) consumed or (b) holds one item (§2)? If (a), which trigger — on stash, on retrieve, or on a blocked steal? | Both readings are live; (a) cannot be built without the trigger. Recommendation (b) is labeled, not locked. |
| NQ-18 | Hidden-slot class: CLOTH-tag only, or any worn item (§2.4)? | The user's examples (rings, gloves) are not cloth; D22 Prayer Rug is cloth but not worn. The tag alone cannot be the gate. |
| NQ-19 | Hidden-slot retrieval channel: 1s (PROPOSED, §2.2)? | No channel exists for taking an item out of clothing. 1s (equip class) is the proposal. |
| NQ-20 | Karen's hoarder rule vs the hidden slot (§2.4)? | Proposed: hoarder blocks dropping/discarding, not stashing/using. Karen's retrieve-to-throw/pawn path needs the user's word. |
| NQ-21 | Kirpan YES (§3) — lock? And is the Kara D31 medallion-class (necklace-form only — recommend NO)? | The ruling is proposed; the Kara sub-question is separate. |
| NQ-22 | Throw retrievable (§4) — lock? And the spent-item loop: is 2s stun vs 3s pickup self-limiting enough, or does a spent item need a second-throw limit? | The loop analysis is in §4.4; playtesting may want a cap. |
| NQ-23 | Primary-throw items use their primary effect, not the generic 2s stun (§4.6)? | A clarification, not in the spec — the spec never says whether D229's throw also stuns. |
| NQ-24 | Moon-medicine revive exception (§5.3)? | It is a defined, costed exception to the LOCKED "Revive = 50 Health, 0 Sanity" line. The user must lock the exception explicitly. |
| NQ-25 | Painkiller preventive-dose duration: end of current round (PROPOSED) vs until the affliction lands (COM-76's pattern, no expiry stated)? | COM-76 itself states no expiry — a pre-existing gap, not fixed here. |
| NQ-26 | Chest key-guarantee rule (§6.4) — lock? | Without it a haunt can roll all-unusable keys. The guarantee is the fix; the user locks it. |
| NQ-27 | Chest weapon band excludes L3 belief weapons + Block Glock (§7.6)? | Same logic as the mystery-box exclusion, but the prior chest file did not exclude them. |
| NQ-28 | Chest coins additive on the 260/haunt anchor (§7.4)? | Expected +69 coins/haunt (10-chest) / +138 (20-chest). The anchor was locked before chests existed — numbers lane (B2-01) to confirm. |
| NQ-29 | Pawn value of items with no shop price (most D/E items, incl. E36)? | The LOCKED pawn formula needs a shop price; most D/E items have none. No value is proposed here — inventing one would be inventing a price. |
| NQ-30 | Tag decisions (§8.5): lock PAPER/WAX/METAL? Lock D229 → HERB and D275 → CLOTH? FOOD — no (recommendation)? LEATHER — confirm the four are leather first? PLASTIC — wanted or not? | Each is a separate user call. |
| NQ-31 | Chest minimum anchors (§6.3): if a scanned house has fewer than 10 free play-room anchors, chests = free anchors available? | Phase 0/1 is 1 room / 5 anchors; chests are a later phase. The floor rule is DRAFT. |
| NQ-32 | "One phase" has no defined duration anywhere (26× in the buff table, 3× in spells — carried from decisions log). | Avoided in this file by phrasing durations in rounds, but it bounds any future per-phase medicine or chest rule. |
| NQ-33 | Chest access vs shop access (§6.4)? | Proposed: chests follow haunt access (any player, any phase), NOT shop access (BAAL-lance/Hacker). The table-access (OQ-C08) and box-access (OQ-MB-02) flags are separate and still open. |

## 11. What this file does NOT do

- Does not edit any master, catalogue, buff table, mapping, combat file, or the multi-use spec. It is a new file only; the user folds it in after locking.
- Does not lock any number. Every count, band, split, channel, and total in §1–§8 is DRAFT unless it cites a user lock with file + section.
- Does not resolve OQ-01–OQ-04, OQ-13, OQ-15, or the pawn policy details (OQ-14). Those stay open (§10.1).
- Does not cover the sarcastic S-items, the F-series Tripo props, or The Block Glock's numbering (prior file NQ-13–NQ-15).
- Does not re-price the economy (§7.4 flags the chest-coin yield for the numbers lane; the 260/haunt anchor is untouched).
- The PDF was NOT regenerated.
