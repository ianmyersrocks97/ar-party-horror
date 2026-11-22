# Altars + Intensity Stems — FLESHED (Lane L08, Gap-Filling Wave)

Date: 2026-11-10. Status: **DRAFT ONLY — nothing in this file is locked unless
marked USER-LOCKED with a file + section citation.**
Lane: L08 (altars + intensity stems), B2-10.
Source audit: `hidden_files/altars-intensity-stems-20261110.md` (audit: 0 of 3 fully
specced — Blood Altar, Altar of Sacrifice, Intensity Stems existed as names only).
This file fleshes that audit's DRAFT spec into a build-ready draft. It does NOT
edit any master file. The user folds it in after locking.
Names stay verbatim throughout: **Blood Altar**, **Altar of Sacrifice**,
**Intensity Stems**. No renames, no recasts, no merges without the user's
explicit approval.

## 0. How to read this file

- Every number is labelled **USER-LOCKED** (with file + section citation) or
  **PROPOSED** (with reasoning). Nothing else. No invented URLs, prices, or
  prayer texts. No prayer texts are written anywhere in this file.
- §1 is the locked spine every number below is checked against.
- §2 fleshes the **Blood Altar** (pay-for-power fixture).
- §3 fleshes the **Altar of Sacrifice** (pay-to-stop fixture).
- §4 fleshes the **12 Intensity Stems** (named faders, 1:1 with the 12 ambient lanes).
- §5 is placement: where altars and stems live, and the post-reveal-only /
  never-feed-G boundary.
- §6 is the interaction loop (altars ↔ stems ↔ shop ↔ multi-use formula).
- §7 is the Director's role and event sketch (DRAFT schema, follows the C3 shape).
- §8 is the fold-in list (what changes, in which file, when the user locks this).
- §9 is **OPEN QUESTIONS** (OQ-A01–OQ-A20 carried from the audit file, plus
  OQ-A21–OQ-A28 raised by this fleshing pass). Nothing ships until the user
  locks at least OQ-A01 (one altar or two) and OQ-A05 (Prep or post-reveal only),
  per the audit file §10.

## 1. Locked spine (USER-LOCKED unless noted)

| Rule | Status + citation |
|---|---|
| ×10 rule: base magnitudes are multiples of 10; affinity/tier true percentages may produce non-×10 results | USER-LOCKED — `haunts-combat-stats-rules-20261109.md` §15 / `decisions-20261110-user-locks.md` §I |
| V2 haunt math: G = sum of all players' x+y+z; Genre = G mod 11; Archetype = (G div 11) mod 12; Game = (G div 132) mod 11; V1 superseded | USER-LOCKED 2026-11-10 — `decisions-20261110-user-locks.md` §E (E1) |
| Damage tiers C-14 follow weapon level: L1 Basic 100% / L2 Mythology 130% / L3 Belief 150% / 180% on religious match | USER-LOCKED 2026-11-10 — `decisions-20261110-user-locks.md` §I |
| Tier × affinity: tier-first, then affinity, multiplicative, exact | USER-LOCKED 2026-11-10 — `numbers-economy-fleshed-20261110.md` §6 lock note (16:40 PST) |
| Affinity: L1 +10% LOCKED; L2 +20% / L3 +30% DRAFT (not locked) | `decisions-20261110-user-locks.md` §C11 |
| Uses: 3 normal, +1 per affinity level (L0 3 / L1 4 / L2 5 / L3 6); uses are integers | USER-LOCKED — `decisions-20261110-user-locks.md` §C6 |
| Uses ≠ durability: buff-table uses = base uses; weapons-master durability = 10/20/30 swings/throws | Locked distinction — task brief + `crafting-open-questions-resolved-20261110.md` (uses lock) |
| Health 100 / Sanity 100; sanity rates darkness −10/30s, light +10/30s | USER-LOCKED 2026-11-10 — `numbers-economy-fleshed-20261110.md` §4.1 + §6 lock note |
| Shop prices 50 / 30 / 40 / 60 / 20 (necklace / blessing water / sound / rotating weapon / healing); off-class 3× single; pawn = 50% of shop price rounded DOWN to nearest 10 + spent 10 flat + gold +10 | USER-LOCKED 2026-11-10 — `numbers-economy-fleshed-20261110.md` §6 lock note (16:40 PST) |
| Economy anchor: 80 coins/round, 260 coins/haunt (4-player co-op) | USER-LOCKED — `numbers-economy-fleshed-20261110.md` §6 lock note |
| Gun / boss damage 20; boss HP 200 / solo 100; stun 50 damage in 5s = 2s stun | USER-LOCKED — `numbers-economy-fleshed-20261110.md` §6 lock note |
| Sound stun 3s; Freeze spell 3s (boss breaks free 1s) — both LOCKED ×10 exceptions ("divisible by 3") | USER-LOCKED — `decisions-20261110-user-locks.md` §C10; `numbers-economy-fleshed-20261110.md` §4.7 |
| XP scale C6 / roguelite, gates Level 5 / 10 | USER-LOCKED — `numbers-economy-fleshed-20261110.md` §6 lock note |
| NO animated / CG hands ever; the fist is the player's REAL hand, rear-camera tracked | USER-LOCKED 2026-11-10 — `decisions-20261110-user-locks.md` §J |
| NO move-speed change ever (C-13); speed effects are channel / use speed only | USER-LOCKED — `haunts-combat-stats-rules-20261109.md` §6.5; `decisions-20261110-user-locks.md` §C12 |
| NO physical items; everything AR / digital; real house objects are scanned anchor types, only the AR overlay moves | Locked design intent — audit file §0; `haunts-combat-stats-rules-20261109.md` §6.5 framing |
| NO prayer texts; 208 prayers are [USER TO RECORD] via KIRIKO | Locked — `decisions-20261110-user-locks.md` §L/§M; audit file §0 |
| Reading-only sacred texts (Quran, Torah, Guru Granth / Gutka) never weapons; no sacred text quoted / paraphrased | Locked respect rule — audit file §0 |
| Satire rule: satirize the institution / stereotype, never punish a player for their real belief | Locked — audit file §0 |
| Shop currency persists ONLY within the party night; XP / memories persist across nights | Locked — `haunts-combat-stats-rules-20261109.md` §9 rule 12 |
| TV is in ONE OF THE 3 ROOMS or the STARTING HALL | USER-LOCKED — `decisions-20261110-user-locks.md` §C3 |
| TV-room L-formation: mystery box (left), shop (corner), crafting table (right) | USER-LOCKED 2026-11-10 — `mystery-box-20261110.md` §0; `crafting-open-questions-resolved-20261110.md` §C08 |
| Crafting table: usable in any phase; channels shake 2s / pick up 1s / hold together 10s / dust 3s; 50% fail on unconnected pairs, both destroyed; no un-combining; no second combination; Director decides unlisted pairs | USER-LOCKED 2026-11-10 — `crafting-open-questions-resolved-20261110.md` §§C22–C25 |
| Combos Reading A (final, not multiplicative): same-sect religious 200%, other-sect religious 170%, myth/crime 150% | USER-LOCKED 2026-11-10 — `decisions-20261110-user-locks.md` §N |
| Breather contract: the Director does NOT attack during the breather (30–60s between rounds, DRAFT length) | `haunt-levels-roguelite-three-rounds-20261109.md` §3 (breather paragraph) |
| Universal throw: any item thrown = 2s stun, even spent; universal pawn; hidden slot in worn clothing | USER-LOCKED — `decisions-20261110-user-locks.md` §L |
| Mystery box: cost 40 PROPOSED (not locked); pool excludes L3 belief weapons + Block Glock PROPOSED; flat 40, no 3× rule PROPOSED | `mystery-box-20261110.md` §§1, 5 — all PROPOSED |
| T10 Sacrifice / Tribute thread: "A god / monster demands tribute — food, an item, a player. Pay it, or it hunts." Delivery: "deliver the correct item to a door anchor with a witness, or the monster hunts. Wrong delivery wakes the monster." | `hidden_files/mythology-anchored-haunts-20261109.md:42` (thread text, as written) |

---

## 2. Blood Altar — pay for power (FLESHED DRAFT)

### 2.1 What it is

The **Blood Altar** is a **room fixture, not an item and not a card** — an AR
overlay the Director places on a scanned anchor in a play room. A player pays
a **blood price** at it (Sanity, Health, or an item — see §2.4, user to pick)
and in return one equipped weapon is **empowered for the rest of the round**.
You pay to GET power. That is the whole distinction from the Altar of
Sacrifice (§3), where you pay to STOP something.

- It is NOT the Baal Altar Token D163 (a carried ward item: set at a
  door/mirror/window anchor, no monster passes for 1 phase, 2 uses, 10 Sanity —
  `item-buff-table-full-200-20261109.md:195`). A player who owns D163 can still
  use a Blood Altar; the two stack, they do not replace each other.
- It is NOT Tecpatl (a carried generic-pool knife: "cut own hand in-game,
  sacrifice 1 item, instantly close door / banish minor spirit 1 round" —
  `rated-master-list-v2-20261109.md:454`). Tecpatl pays its blood price
  anywhere, instantly, by itself. The Blood Altar pays its blood price at a
  place, with a channel, and the price is bigger because the payoff is bigger.
- It is NOT a living-faith ritual. Its flavour is ancient-pantheon blood-price
  (Aztec / Mayan precedent, same family as Tecpatl). No living belief's sacred
  object is the altar, no player is punished for their real belief, and no
  reading-only sacred text is involved. The joke, if any, is on the institution
  that demands blood for power — never on the player paying it.
- There is no physical altar. Nothing is built, bought, or placed in the real
  house. "Blood" on screen is a red AR shimmer on the offered item + a sound
  cue only. No real blood, no real cutting, no real eating.

### 2.2 Placement (PROPOSED)

| Rule | Value | Reasoning / source |
|---|---|---|
| How many per haunt | **1 Blood Altar per haunt** (PROPOSED) | One is learnable (learning-curve rule). Two altars would need the player to learn which is which mid-haunt. |
| Where | At a **door, mirror, or window anchor**, in a play room (PROPOSED) | Same anchor set as D163, so players already know what those anchors do. |
| TV room? | **NOT in the TV room by default** (PROPOSED — see OQ-A06) | The TV room already holds three AR anchors in its locked L-formation (mystery box left, shop corner, crafting table right). A fourth anchor dilutes the room's identity and crowds the between-rounds flow. The audit file DRAFTED "TV room allowed"; this file proposes the opposite default and flags the conflict in OQ-A06 rather than silently picking it. |
| Starting Hall? | **Never** (PROPOSED) | Starting Hall is safe / lobby / shop / playback — no monster, no haunt, no death there, so no blood-price there either. |
| No-go zones? | **Never** (PROPOSED) | Hard boundary: no mechanic ever lures a player to a no-go zone. |
| Same room as the Altar of Sacrifice? | **No** (PROPOSED) | If both altars are in one room, the player learns one room instead of two and the choice between power and appeasement disappears. Separate rooms, separate trips, separate risks. |
| When it appears | **After the haunt reveal (quiet genre reveal), before Round 1 starts** (PROPOSED) | So it cannot be used in Prep to game the V2 math (§5.1). It is part of the haunt, not part of Prep. |
| How the player finds it | **TV announcement + AR marker** visible on the anchor when the player is in that room. No house-wide beacon (PROPOSED) | Going there is the risk. A blood-price you can pay from the safe hall is not a price. The TV names the room; the player must walk to it. |

### 2.3 Trigger + gesture (PROPOSED — channel classes grounded in the combat file)

The interaction is built entirely from existing channel classes in
`haunts-combat-stats-rules-20261109.md` §6.5 (base channel table, all DRAFT
except revive) and the hand rules in §12.1–§12.2. No new gesture class is
invented.

| Step | Gesture / channel | Class it reuses |
|---|---|---|
| 1. Go to the altar's room, stand at its anchor | Walk (no speed change — ban holds) | — |
| 2. Equip the weapon to empower | Tap inventory slot to equip | **Equip 1s** (combat §6.5, DRAFT) |
| 3. Offer the weapon | **Hold the real fist out, weapon in view, in light, HOLD 10s.** Real hand only; the weapon emerges from the top of the real fist; equipped-item framing applies (bottom 25% cut, max 50% of screen height — `decisions-20261110-user-locks.md` §D1–D3). No animated hand is ever rendered. | **Ritual / banish 10s** class (combat §6.5: ritual 10s default, scry 10s default, barricade 10s). The 10s is the ×10 value; it is deliberately longer than the 2s board-up-adjacent holds because a ritual takes longer than boarding a door — and the length IS the risk: 10s standing still at a known anchor while the monster patrols. Same 10s as the crafting table's hold-together channel (USER-LOCKED, C22). |
| 4. Price is paid, empowerment lands | Red AR shimmer on the weapon + sound cue; TV faders show one stem rise (§4.5) | — |

**Interrupt rule (PROPOSED, follows combat §6.5 interrupt rules, DRAFT):**
if the player leaves the anchor, breaks line-of-sight to the anchor, drops
the hold, or takes a hit mid-channel, the channel breaks and **the price is
NOT paid — no partial payment** (a half-paid blood price that still empowers
the weapon would be a free lunch; a half-paid price that still costs Sanity
with no payoff would feel like a bug). ALL-STOP cancels every channel
instantly, from every state (combat §6.5). A channel is NOT interrupted just
because the monster looks at the player — only a hit, or leaving the anchor,
breaks it.

**Use-speed (PROPOSED):** the 10s hold is a ritual-class channel, so use-speed
shortening applies under the combat file's rules (Agility × 2% use speed;
Knowledge speeds ritual channels; stacking adds once, total reduction capped
at 50% — combat §6.5, DRAFT). Only bag-open and revive are exempt from
use-speed shortening (USER-LOCKED); the altar hold is neither, so it is not
exempt. See OQ-A22.

**Fail states (PROPOSED, from combat §12.1 fist fail states):** fist out of
view = weapon not held, channel cannot start; fist open / wrong shape = not
held; fist in darkness = tracking fails, channel cannot start reliably. The
phone shows the "hold" label BEFORE the hold starts (combat §6: "The phone
shows a small label for what a hold will do, BEFORE you hold") — the label
names the price (e.g. "Hold 10s — pay 10 Sanity") so the price is never hidden.

### 2.4 Cost — the blood price (PROPOSED — user to pick one)

The user has not named the price. The task brief lists three candidate prices
(10 Sanity / 10 Health / 1 item); **none is LOCKED**. Three labelled options;
the recommendation is Option A.

| Option | Cost (PROPOSED) | Reasoning |
|---|---|---|
| **A — Sanity (recommended)** | **10 Sanity per use** | ×10. Sanity is the horror dial and the existing blood-price currency in spirit (seance costs Sanity per question; D163 costs 10 Sanity; D118 costs 20 Sanity). "Blood" = sanity, not health, so the price never brings a player closer to being downed. 10 Sanity is exactly 30s of darkness at the locked sanity rate (darkness −10/30s — numbers file §4.1), so the price is legible in a unit players already feel. |
| B — Health | **10 Health per use** | ×10. Closer to the word "blood". Tradeoff: a low-Health player cannot afford it — which punishes the players who need power most. A monster hit is 10 (small) / 20 (normal / boss) (numbers file §4.1), so 10 Health is half a normal hit. |
| C — Item | **Sacrifice 1 item** (any item, even spent — 0 uses left) | Directly follows the Tecpatl precedent ("sacrifice 1 item"). The item is gone for the night. Strongest price, and the only one that interacts with inventory. Could be combined with A as "10 Sanity AND 1 item" only if the user wants a heavy price — NOT proposed as default. |

- The price is paid once per use, up front, before the empowerment lands.
- The price is shown on the TV and on the anchor overlay before the channel
  starts. A hidden blood price would be a gotcha, not a choice.
- Affinity applies to the empowerment, not to the price (the price is never
  discounted — no Hacker discount, no affinity discount on a blood price).

### 2.5 Effect — what the blood buys (PROPOSED)

| Effect | Value (PROPOSED) | Reasoning |
|---|---|---|
| Empowerment | The equipped weapon deals **+10 damage per hit, for its next 3 hits** (or until the round ends, whichever comes first) | ×10 base (+10); 3-hit window mirrors item uses (3 normal, USER-LOCKED C6). |
| Stacking order | **+10 is added AFTER the tier × affinity product** — i.e. hit damage = (base × tier × affinity) + 10 | The locked tier × affinity rule (tier-first, then affinity, multiplicative, exact) governs the weapon's own damage; the altar bonus sits on top as a flat ×10 step so its value does not depend on which weapon you hold. A +10 that was itself multiplied by tier/affinity would make the altar worth 10 on a Basic weapon and 18 on a matched Belief weapon, which hides the price's value. See OQ-A21 (the audit file's §4.5 worked example mixed the two orders — its arithmetic is flagged there, not carried here). |
| Duration | **Rest of the current round only.** Does not carry into the next round or the next haunt. | Rounds are the escalation unit; a permanent empowerment would break R2/R3 tuning. |
| Charges | **3 charges per haunt**, shared across the party, first-come-first-served (PROPOSED) | Mirrors the normal 3 uses of an item (USER-LOCKED C6). When the 3rd charge is spent the altar goes dark for the rest of the haunt (AR overlay greys out). One player may use all 3 charges, or three players may use one each. See OQ-A04. |
| Solo | Identical. One player can pay and empower their own weapon. | No group-gating on power. |
| Alternative (NOT recommended, listed so the user can pick) | +1 weapon tier for 1 round (L1 → L2 = 130%, L2 → L3 = 150%) | Cleaner, but it collides with the tier ladder's meaning (tiers are weapon levels, not buffs) and makes the altar's value depend on which weapon you hold. Listed only as the alternative. See OQ-A03. |

**Worked examples (PROPOSED numbers; base damage 20 is the LOCKED gun/boss
damage — numbers file §6 lock note; other base damages are DRAFT in the combat
file, so these examples use 20 as the base):**

- L1 Basic weapon, base 20: 20 × 100% = 20, +10 = **30 per hit × 3 hits**.
- L3 Belief weapon, base 20, no religious match: 20 × 150% = 30, +10 = **40 per hit × 3 hits**.
- L3 Belief weapon, base 20, religious match (180%): 20 × 180% = 36, +10 = **46 per hit × 3 hits**.
- Same weapon at affinity L1 (+10%): (20 × 180% × 1.10) = 39.6, +10 = **49.6 per hit × 3 hits** — a non-×10 result, allowed because affinity applies true percentages (×10 rule).
- A gun (Block Glock, L3, never crime-tied — USER-LOCKED A1) empowers the same
  way: each empowered bullet carries the +10. The empowerment is per HIT, not
  per weapon — a missed shot does not consume one of the 3 hits (PROPOSED;
  only hits count, same principle as the baseball bat's "only swings that HIT
  count" — USER-LOCKED, decisions §L).

### 2.6 Cost to the house — the house notices (PROPOSED)

Power has a price beyond the price. When the Blood Altar is used:

- **Noise: LOUD, 10m radius (PROPOSED).** Grounded in the noise spec's
  event shape (`noise-detection-monster-ai-spec-20261106.md` §2b: a noise event
  = {source player, source node, radius, decay, timestamp, real-or-fake flag})
  and its state machine (§3: PATROL → INVESTIGATE on a noise ping; the monster
  moves to the ping node and looks around 3–5s, DRAFT). The monster
  investigates the altar's node. This is the core risk: 10s standing still +
  a 10m dinner bell. A loud noise also breaks the post-chase grace window
  (noise spec §2b: "Loud noises (scream, running) still break grace" — grace
  window 10s, DRAFT). 10m sits between a melee swing (~5m, combat §6) and a
  gunshot (whole-house, combat §6) — loud enough to matter, not whole-house.
- **Intensity Stems: the Director raises ONE stem by 1 level** (PROPOSED —
  which stem is the Director's choice, §4.5; the house notices blood). The
  empowerment is strong because the haunt gets scarier in return. The rise is
  visible on the TV faders, so the cost is legible.
- **No move-speed change.** Nothing about the altar touches player move speed
  (ban holds). The empowered weapon's channel / use speed is unchanged; only
  its damage changes.

### 2.7 Director use (PROPOSED)

- The Director PLACES the altar (chooses the room/anchor from the scanned
  graph, after the reveal) and ANNOUNCES it on the TV. The Director does not
  choose who uses it.
- The Director may use the altar as bait: place it in a room the monster is
  already patrolling, or raise the Whispers stem toward it. That is a Director
  choice, not a rule — the Director never forces a player to the altar, and
  never places it in a no-go zone or in a room with no exit.
- The Director never hides the altar's price (§2.3–§2.4).

---

## 3. Altar of Sacrifice — pay to stop something (FLESHED DRAFT)

### 3.1 What it is

The **Altar of Sacrifice** is a **room fixture, not an item and not a card** —
same kind of object as the Blood Altar (§2), a different fixture with the
opposite job. A god / monster **demands tribute**, and the tribute is paid at
this altar. You pay to STOP something: to unseal a door, to call off a hunt,
to calm the house. That is the whole distinction from the Blood Altar, where
you pay to GET power.

- It is the mechanical body for the **T10 Sacrifice / Tribute** story thread
  (`mythology-anchored-haunts-20261109.md:42`): "A god / monster demands
  tribute — food, an item, a player. Pay it, or it hunts." The Altar of
  Sacrifice is WHERE a T10 tribute is paid. Delivery rule carried verbatim in
  shape: "deliver the correct item to a door anchor with a witness, or the
  monster hunts. Wrong delivery wakes the monster."
- It is NOT Moloch (a monster who demands sacrifice at a door anchor —
  `rated-master-list-v2-20261109.md:347`: "Hungry god demands sacrifice at
  door anchor, refuse [and the] door stays sealed"). Moloch can BE the
  demander; the altar is where his demand is answered. The monster stays a
  monster; the altar stays a place.
- It is NOT the Baal Altar Token D163 (a ward that blocks a threshold) and NOT
  the Altar Chalice D118 (a bargain you negotiate — offer the chalice, safe
  passage or one clue, but the Director may twist the bargain and you pay the
  cost either way, 2 uses, 20 Sanity). A sacrifice is not a ward and not a
  negotiation: the demand is made, the price is named, you pay it or you do
  not. The Director does not twist a sacrifice the way it twists a D118
  bargain — that twist belongs to the chalice, not to the altar.
- It is NOT a living-faith ritual. Its flavour is ancient-pantheon tribute
  (Greek Minotaur tribute, Aztec offering, Norse / Celtic offering — the T10
  examples). Living faiths are player identity and counters, never monsters
  and never the thing being sacrificed to. No player is punished for their
  real belief. The satire, if any, is on the hungry god / the institution that
  takes tribute — never on the player paying it.
- No physical altar, no real food, no real anything is offered. The tribute is
  an in-game item (digital) or in-game coins (digital). Nothing is eaten,
  nothing is burned in the real house, no real harm.

### 3.2 Placement (PROPOSED)

| Rule | Value | Reasoning / source |
|---|---|---|
| How many per haunt | **1 Altar of Sacrifice per haunt** (PROPOSED) | Same as §2.2: one is learnable. A haunt has at most one Blood Altar AND at most one Altar of Sacrifice — two fixtures, each one of a kind. See OQ-A01 (if the user merges them, this becomes one fixture). |
| Where | At a **door anchor** in a play room (PROPOSED) | T10 / Moloch both put the demand AT A DOOR ("demands sacrifice at door anchor, refuse door stays sealed"). The door is the point: the sacrifice buys passage. |
| TV room? | **NOT in the TV room by default** (PROPOSED — same reasoning as §2.2; see OQ-A06) | The TV room's three anchors are locked in the L-formation. |
| Starting Hall / no-go? | **Never** (PROPOSED) | Same as §2.2. |
| Same room as the Blood Altar? | **No** (PROPOSED) | Same as §2.2. |
| When it appears | **After the haunt reveal, before Round 1 starts** — same timing as the Blood Altar (PROPOSED) | Same reason as §2.2: it must not be usable in Prep to game the V2 math (§5.1). Announced on the TV with its room. |

### 3.3 Trigger — the demand (PROPOSED)

The Altar of Sacrifice does nothing until a demand is made. There are two
kinds of demand; the DRAFT uses both, at most one Director demand per round:

1. **Standing demand (always on).** The altar's door is sealed. Any player
   may pay the standing tribute at any time to open that door for **1 phase /
   30s** (PROPOSED — 30s is the ×10 duration used by the D161 lure's 1-phase
   window and the D165 ceasefire family in the audit file §5.3). This is the
   player's choice, not the Director's: pay to pass.
2. **Director demand (event).** The Director (or a Moloch-type monster) names
   a tribute and a deadline: e.g. "Bring an item to the Altar of Sacrifice
   before Round 2 ends, or the monster hunts." Frequency cap: **1 Director
   demand per round** (PROPOSED), **never in Round 1** (R1 is LEARN — no
   tribute demand while players are still learning the haunt;
   `haunt-levels-roguelite-three-rounds-20261109.md` §3: "Round 1 teaches you
   the rule"), **never during the breather** (the breather contract: the
   Director does not attack during the breather). Demands land in **R2–R3
   only**. See OQ-A18.

**Demand shape (PROPOSED):** the Director names EITHER a specific item
("bring a blessing water") OR any item ("bring any item"). Specific-item
demands are rarer and harder; any-item demands are the default. The demand is
shown on the TV and on the altar overlay, with the deadline, before the clock
starts. A demand the players cannot see is not a demand, it is an ambush.

**Deadline clock (PROPOSED):** a Director demand's deadline is the **end of
the current round** (the round in which it was issued). A demand issued in R2
must be paid before R2 ends; a demand issued in R3 must be paid before the
boss falls or the haunt ends. Rounds are the escalation unit, so the deadline
is a round, not a stopwatch — no new timer is invented. See OQ-A23.

### 3.4 Gesture + channel (PROPOSED — grounded in the combat file)

| Step | Gesture / channel | Class it reuses |
|---|---|---|
| 1. Go to the altar's room, stand at its door anchor | Walk (no speed change) | — |
| 2. Choose the tribute in the bag | Bag open: rotate to landscape AND drag the handle up together, **3s** | **Bag-open 3s, USER-LOCKED** (decisions §B1; combat §6.5 — fixed, use-speed does NOT shorten it, no quick-draw) |
| 3. Offer the tribute | **Cupped hand, item / coins held gently in the open palm, in camera view, HOLD 3s.** The cupped hand is the combat file's offering shape (combat §12.2: "CUPPED HAND (palm up, fingers curled): offering / holding… Cupped hand = you are holding something gently, not gripping it"). The tribute appears in AR in the cupped palm; the hand is the player's REAL hand — no animated hand. | **Use / activate an item, 3s default** (combat §6.5, DRAFT). A tribute is a handover, not a ritual: 3s, not the Blood Altar's 10s. The contrast is the point — blood is a long, loud ritual; tribute is a short, quiet offering. See OQ-A24. |
| 4. Tribute is accepted (or refused, §3.6) | AR shimmer on the altar + sound cue (quiet); all stems drop 1 (§4.5) | — |

**Interrupt rule (PROPOSED, follows combat §6.5 interrupt rules, DRAFT):**
same as §2.3 — leaving the anchor, breaking line-of-sight, or taking a hit
breaks the channel; **the tribute is NOT consumed** (nothing is handed over
until the channel completes). ALL-STOP cancels instantly. Use-speed applies
to the 3s offering channel under the combat file's rules (bag-open is the
exempt one here, not the offering). The witness must be present for the whole
3s channel (see §3.5) — if the witness leaves mid-channel, the channel breaks
with no consumption (PROPOSED).

### 3.5 Cost — the tribute (PROPOSED)

| Option | Cost (PROPOSED) | Reasoning |
|---|---|---|
| **A — 1 item (recommended)** | **Sacrifice 1 item** (any item in the player's inventory, including a spent item at 0 uses) | Follows Tecpatl ("sacrifice 1 item") and T10 ("deliver the correct item"). The item is **gone for the night** — not pawned (no coins), not stored, not retrievable. Sacrifice is not a sale. A spent item still counts: a spent item is worthless to throw for damage but still counts as a tribute, which gives spent items a second life (audit §8.2). |
| B — Coins | **30 coins** (PROPOSED, ×10) | The coins are burned — they go nowhere, no merchant cut, no refund. Only available if the party has the coins (in-night currency only — locked). 30 sits between the locked shop prices 20 (healing item) and 40 (sound item), and is 0.375 of one round's locked 80-coin anchor — a real roguelite decision, not free, not a round's pay. Listed as the alternative for groups that are item-poor but coin-rich. See OQ-A19. |
| Not a cost | Sanity / Health | The tribute is an object, not a piece of the player. That is what separates sacrifice (give a thing) from blood-price (give of yourself). If the user wants Sanity as a tribute option, that collapses the §2/§3 distinction — see OQ-A01. |

- **Witness rule (from T10, carried in verbatim in shape):** the tribute must
  be delivered **with a witness** — another player in the same room, OR the TV
  watching (the Director as witness). Solo haunts: the TV is the witness
  (PROPOSED — otherwise a solo player could never satisfy T10). If no witness
  is present, the altar does not accept the tribute — the channel cannot start,
  and the phone shows "needs a witness" before the hold (same pre-labelling
  rule as §2.3). See OQ-A07.
- **Hidden-slot rule (PROPOSED):** an item in a hidden slot (worn clothing,
  multi-use formula — decisions §L: clothes as hidden storage, protects vs
  VERIFIED steal mechanics) **cannot be demanded** — the Director cannot see
  it, so it cannot name it in a specific-item demand, and it cannot be taken
  as an any-item tribute unless the player offers it voluntarily. This follows
  the hidden slot's existing job. See OQ-A09.
- **Director feasibility check (PROPOSED):** before issuing a specific-item
  demand, the Director checks the party's inventories + the current shop
  rotation; if the item is absent, it issues an any-item demand instead. A
  demand that cannot be met is not a choice.
- **Last-weapon guard (PROPOSED):** the Director never demands a player's last
  item if that item is the player's only weapon. A defenceless player is not a
  tradeoff, it is a soft-lock. See OQ-A07.
- **Hacker discount does NOT apply** to a tribute — a tribute is not a
  purchase, and there is no merchant to hack at the altar (audit §8.3). The
  BAAL-lance merchant-in-round access is unchanged and does not extend to
  altars.

### 3.6 Effect — what the sacrifice buys (PROPOSED)

| Effect | Value (PROPOSED) | Reasoning |
|---|---|---|
| Standing tribute paid | The altar's sealed door **opens for 1 phase / 30s** | Same duration family as D161 (1 phase) and the D165 ceasefire (30s). The door is the point — sacrifice buys passage. |
| Director demand paid | The demanding monster **does not hunt for 1 round** — or, if the demand was "pay or the door stays sealed", the door opens as above | 1 round is the haunt's escalation unit; a longer ceasefire would delete R3. "Does not hunt" means it does not enter the players' room / does not target the party — it may still patrol elsewhere (it is not frozen, it is appeased). |
| Refused / unpaid | The door **stays sealed** (Moloch's price, verbatim in shape) and / or the monster **hunts** (T10's price) | The refusal price must be real or the tribute is meaningless. Sealed door = the room beyond is unreachable until the tribute is paid or the round ends (PROPOSED — the seal lifts at the round's end so a refusal can never soft-lock a haunt). |
| Solo | Identical, with the TV as witness (§3.5). A solo player pays their own item. | No group-gating on appeasement. |

**Wrong tribute (PROPOSED, from T10 "wrong delivery wakes the monster"):**
if a specific item was demanded and a different item is offered, the altar
**refuses it** — the item is NOT consumed (refusing to eat the wrong tribute
is kinder than eating it and still hunting) — and the monster **hunts the
sacrificer first for 10s** (PROPOSED, ×10). The 10s hunt is the price of
getting it wrong, and it is visible and learnable: the monster targets the
sacrificer's node first (CHASE state, noise spec §3) for 10s, then resumes its
normal behaviour. If the sacrificer is already the monster's target, the 10s
is the hunt continuing — no extra penalty is stacked on top. See OQ-A08.

- **No move-speed change.** Nothing about the altar touches player move speed.
- **Noise: SILENT, 0m (PROPOSED).** No noise event is emitted on payment
  (noise spec §2b event shape carries radius 0). This is the deliberate
  contrast with the Blood Altar (§2.6, loud, 10m): blood is loud, tribute is
  quiet. The wrong-tribute hunt (§3.6) is the monster's response, not a noise
  event. See OQ-A20.

### 3.7 Director use (PROPOSED)

- The Director PLACES the altar and ANNOUNCES it, same as §2.7. The Director
  ISSUES demands (max 1 per round, R2–R3 only, never in the breather, §3.3).
- The Director never names a tribute the party cannot possibly have (§3.5
  feasibility check).
- The Director never demands a tribute during the pre-haunt tutorial or the
  fade (no genre, no death, no demands yet — the fade teaches, it does not tax).
- The Director never demands a player's last weapon (§3.5 guard).

---

## 4. Intensity Stems — the Director's scare mix (FLESHED DRAFT)

### 4.1 What it is

**Intensity Stems** are the Director's scare mix, split into named channels —
like audio stems, where each stem is one layer of the mix that can be raised
or lowered on its own, instead of one global "intensity" knob. The Director
does not turn "the horror" up or down; it turns the **grain** up, the
**whispers** up, the **heartbeat** down, the **mirrors** up — one stem at a
time — and the players can read the mix and react to it.

- This is NOT the existing Director `intensity` 0–1 event param (C3 Director
  spec: events name a pre-built local asset by ID with parameters including
  `intensity: z.number().min(0).max(1).optional()` — audit §3). That is one
  knob on one event. Stems are the desk the knob used to pretend to be. §7
  proposes the schema change (DRAFT).
- This is NOT tier intensity (audit §3). Tiers are the packaging (Kid /
  Standard / Max). Stems are the live levels inside a tier — the mechanism
  that DOES the packaging, by capping how high each stem may go (§4.3).
- This is NOT the seance Stage 1/2/3 intensity (audit §3:
  `haunt-escalation-taunts-seance-packs-20261109.md:34-36,42` — Stage 1 low,
  Sanity −5 per question; Stage 2 medium, −10; Stage 3 high, −20 per minute,
  all DRAFT). That is one haunt's script. Stems are house-wide and live in
  every haunt.
- The stems' content is the **12 ambient lanes**
  (`ambient-horror-always-on-20261108.md` — "Research: 12/12 lanes completed,
  0 failures. Genre changes characters + story; the ambient layer below does
  NOT change — only its tint / skin changes"). Stems do not invent new scare
  content; they mix content that already exists. That is why the stem count is
  12, not 10: the lanes are 12, and a 1:1 map means no lane is left without a
  fader and no stem controls nothing. The ×10 rule governs magnitudes (stem
  levels are 0–10, each step = 10 points on a 0–100 scale), not counts. See
  OQ-A10.

### 4.2 The 12 stems (PROPOSED — 1:1 with the ambient lanes)

Each stem has a level **0–10** (PROPOSED). Level 0 = off. Level 10 = maximum
for that stem in the current tier. Each step is 10 points on a 0–100 scale, so
the ×10 rule holds at the magnitude level. Levels are integers; the Director
moves a stem by **1 level at a time** (PROPOSED — no jumps from 2 to 9; the
ramp must be readable).

| # | Stem | Lane it mixes (ambient file §) | What level 10 looks like (Max tier, PROPOSED) | What level 0 looks like |
|---|---|---|---|---|
| S1 | Grain | 1. Film grain + visual filter | Heavy grain, muted grade, dark vignette — the filter itself is the warning | Clean image, no grain |
| S2 | Fog | 2. Fog / haze / smoke in AR (digital only) | Thick AR haze, sightlines short, monster hidden until close | Clear air |
| S3 | Flicker | 3. Lighting / flashlight / flicker | Lights failing whenever the threat is near | Steady light |
| S4 | Footsteps | 4. Spatial audio + footsteps | Heavy sub-bass footsteps, a second set echoing the player | Room tone only |
| S5 | Whispers | 5. Whispers + voices | Layered, per-player, barely intelligible voices naming and luring | Silence |
| S6 | Heartbeat | 6. Low rumble / heartbeat / Shepard tone | Heartbeat + rising Shepard under everything, threat-closing | Soft drone or nothing |
| S7 | Silence | 7. Silence / false alarms / dread pacing | Weaponized silence, radio static, long gaps before the scare | Normal pacing, no false alarms |
| S8 | Mirrors | 8. Mirrors / reflections / anomalies | Reflections change, anomalies on every mirror surface | Mirrors behave |
| S9 | House Sounds | 9. House sounds / creaks / mundane anomaly | Muffled thumps, house-wide creaks, wrong sounds from right rooms | Quiet house |
| S10 | Haptics | 10. Haptics / phone vibration | Motion-tracker pulses, heartbeat-synced vibration | No vibration cues |
| S11 | TV Static | 11. TV + host-screen ambient (the ONE genre-skinned stem) | Genre-skinned broadcast/static loop, CRT glow, flicker | Calm TV, playback only |
| S12 | Scream Meter | 12. Front-camera reactions + scream meter | Scream meter live and attracting the monster — loud = found | Scream meter off / safe (pre-haunt state) |

**Safety limits (from the ambient file, restated because stems must never
override them):** no real fog (digital AR haze only, never so thick players
cannot see floors / steps / each other, never hiding no-go or stair warnings);
no true infrasound / loud sustained sub-bass (especially Kid tier); no rapid
strobe; no secret recording (front-camera capture is opt-in at lobby only,
local-only on host, deleted after the party night); no fake gas leak / smoke
alarm / break-in; never fully intelligible whispers, never mimic a real family
member or dead relative, never instruct harm. A stem at level 10 is still
inside those limits — the limits cap the stems, the stems never lift the limits.

**Kid-tier safety notes, per lane (ambient file):** S1 clean / very light
grade, off/low toggle; S2 never hides floors; S3 slow soft dimming only, no
total blackout; S4 soft, clearly fictional, slower footsteps, lower volume cap;
S5 friendly, clearly fictional voices, nonsense syllables, no name-calling;
S6 no infrasound / loud sustained sub-bass; S7 shorter quiet stretches, clear
comic / safe payoff; S8 silly wrong reflection; S9 benign, explainable
anomalies only; S10 gentle taps + slow heartbeat only, default off/low, easy
opt-out; S11 gentle cartoon loop, soft glow, no voice commands; S12 do not
punish kid-tier players for screaming, no shaming clips.

### 4.3 Levels by round and by tier (PROPOSED)

Stems ramp with the haunt's escalation (the seance low → medium → high shape,
applied house-wide) and are capped by tier (the packaging rule, build Max
first, package down).

| Phase | Typical stem levels (PROPOSED) | Notes |
|---|---|---|
| Pre-haunt tutorial (T-01–T-12) | All stems **0–2** | Cheesy and loud is the TUTORIAL's job (Mom Inc jumpscares), not the stems'. Stems stay low while Mom teaches. |
| Fade (S-01–S-10) | Stems rise **2 → 4, one step per fade step** | The fade IS the stems' first scripted move: Mom's laugh stops (S5 Whispers rises as Mom's voice is replaced), colours desaturate (S1 Grain rises), stingers stop (S6 Heartbeat replaces them), scream meter flips safe → attracting (S12 rises — see §4.4). The fade script and the stem levels are the same ramp, written twice — the fade is the story, the stems are the numbers. |
| Round 1 — LEARN | Most stems **2–4; no stem above 5** | R1 teaches the rule (`haunt-levels-roguelite-three-rounds-20261109.md` §3: "Round 1 teaches you the rule"). High stems in R1 would hide the lesson. |
| Round 2 — WAVES / PRESSURE | Most stems **4–7** | Waves + pressure. Stems rise with the wave count. |
| Round 3 — BOSS / TEAMWORK | Most stems **6–10** | Teamwork round, maximum dread. Boss HP 200 / solo 100 (USER-LOCKED). |
| Breather (between rounds) | All stems drop to **1–2** | The breather contract: the Director does not attack during the breather, and the stems show it — the house visibly calms. If the stems do not drop, the breather is a lie. |

**Tier caps (DRAFT — per the task brief; the packaging mechanism):**

| Tier | Stem cap | Notes |
|---|---|---|
| Kid / family | Every stem capped at **3** | Mom only, never shifts to Handler (locked pre-haunt rule, audit §3). S12 Scream Meter never attracts the monster in Kid tier (ambient file lane 12: "do not punish kid-tier players for screaming"). S2 Fog capped lower still if it would hide floors — safety first. |
| Standard | Every stem capped at **7** | The middle package. |
| Max | Every stem capped at **10** | No holds barred at max, inside the §4.2 safety limits only. |

### 4.4 The scream-meter stem (S12) — the one stem with a flip (PROPOSED)

S12 is the only stem whose MEANING flips, and the flip is already locked in
the pre-haunt file (`mom-inc-pre-haunt-tutorial-jumpscares-20261109.md`, via
audit §3): during the tutorial the scream meter is safe (screaming is funny,
Mom laughs), and during the fade it flips to attracting the monster. The stem
formalises that flip:

- S12 at levels 0–2 (tutorial / Kid tier): screaming is safe, meter is a toy.
- S12 at levels 3+: screaming adds noise the monster hears (existing noise
  rule — mic noise attracts the ghost/alien, Phasmophobia / Alien precedent,
  ambient lane 12: "crossing loud/scream tier during a hunt sends a noise
  event to Director, redirecting monster toward that player's anchor").
- The flip is announced: the TV shows the meter change from green ("safe") to
  red ("it hears you") at the fade step where it flips. A silent flip would be
  a gotcha.
- Kid tier: S12 never flips — it stays safe at every level up to the cap of 3
  (ambient lane 12: "do not punish kid-tier players for screaming").

### 4.5 Director use — how stems move (PROPOSED)

- **Automatic ramp:** the Director raises stems as threat closes (ambient
  lane 6: "Director raises loop + heartbeat as threat closes, drops to soft
  drone on release / safe rooms") and as rounds escalate (§4.3). This is the
  default — most stem movement is the ramp, not a decision. Ramp moves are
  **at most +1 level per stem per round** (PROPOSED — the ramp must stay
  readable; a stem that jumps 2 → 7 in one round is a jump scare in the mix
  itself).
- **Event-driven moves:** a Director event may raise or lower named stems by
  1 level (e.g. a fake-noise event raises S4 Footsteps by 1; a safe-room event
  drops S6 Heartbeat to 1). Events name their stems in the event payload (§7).
- **Altars move stems:** Blood Altar use raises **one stem by 1 level**
  (Director's choice which stem — §2.6); Altar of Sacrifice payment lowers
  **ALL stems by 1 level** (floor 0 — §3.6 / §6). See OQ-A13 / OQ-A14.
- **Player-readable:** stem levels are shown on the **TV / host screen as
  faders** (PROPOSED). This is the existing "read the filter as a warning
  system" rule (`visual-style-recording-tv-vending.md:20` — "Director
  intensity drives grain strength, vignette darkness, and haze density —
  players learn to read the filter as a warning system"), made legible:
  instead of guessing from the grain, the party can see on the TV that Grain
  is at 8 and Whispers at 3. Individual phones do NOT show the full desk
  (asymmetric info holds — the Director may show different stems to different
  players as a fake view, per the existing fake-noise / false-view rules). See
  OQ-A12.
- **Event frequency (PROPOSED):** a stem's level also gates how often the
  Director may fire that lane's events — at most **1 lane-event per round per
  stem at levels 1–3, 2 per round at levels 4–7, 3 per round at levels 8–10**
  (level 0 = no lane events). Reasoning: frequency is the only other thing a
  stem is allowed to touch besides presentation (§4.6), and the bands keep R1
  quiet (levels 2–4 → at most 1–2 events per lane per round) while R3 at
  levels 6–10 can sustain pressure without spamming. The automatic ramp (§4.5)
  does not count against this budget — only discrete lane events do. See
  OQ-A25.

### 4.6 What stems do NOT do (hard boundary, PROPOSED for lock)

Stems change **presentation and Director-event frequency only** — how thick
the grain is, how often whispers fire, how loud the heartbeat is. They do
**NOT** change:

- monster damage, monster Health, or boss HP (boss HP 200 / solo 100 is
  USER-LOCKED);
- player damage (tiers C-14 + combos Reading A are USER-LOCKED);
- player Health or Sanity directly — stems make the house scarier, and the
  scarier house costs Sanity through the existing rules (full reveal −20 / −5,
  DRAFT — numbers file §4.3; darkness −10/30s, light +10/30s, USER-LOCKED),
  not through a stem tax;
- player move speed (ban holds — combat §6.5, USER-LOCKED);
- Genre / Archetype / Game (V2 math is inventory-only, §5.1);
- altar prices or effects — a Blood Altar costs the same at stem level 1 and
  at stem level 10 (if high stems made altars more expensive, the pressure
  valve would jam exactly when it is needed most).

Whether stems may touch monster aggression / patrol speed is OPEN (OQ-A12) —
the existing design already has monster speed tiers (D162 gives the monster
"+1 speed tier for 1 phase", per audit §6.4), so a stem-to-aggression link is
not unprecedented, but it is NOT proposed here until the user says so.

---

## 5. Placement — altars and stems in the house (FLESHED DRAFT)

### 5.1 Post-reveal-only, never feed G (hard boundary, PROPOSED for lock)

- G = sum of all players' x+y+z is computed **once, from the inventory
  snapshot at Haunt start** (class file pipeline; V2 math USER-LOCKED, §1).
  Genre = G mod 11, Archetype = (G div 11) mod 12, Game = (G div 132) mod 11.
  Nothing in this file changes that.
- **Altars appear only after the haunt reveal** (§2.2, §3.2), so no altar use
  can happen before the snapshot. An altar use therefore cannot change G,
  Genre, Archetype, or Game. This is deliberate: the math is inventory-only
  (locked), and altars are post-reveal fixtures.
- **The one real interaction:** if the user later decides altars ARE available
  in Prep, then sacrificing a Slot 1 / Slot 2 item in Prep WOULD change that
  player's x or z and therefore G. That is not a bug — it is loadout
  manipulation through sacrifice, and it would need its own rule (snapshot
  taken after Prep ends, so the sacrifice counts). This file RECOMMENDS
  post-reveal-only altars precisely to avoid needing that rule. See OQ-A05.
- **Stems never feed G.** Stems are Director-side presentation / pressure.
  They do not change any player's x, y, or z, so they cannot change the math.
  A stem level is not an item, not a profession, not a slot.
- **Stems are placed, not spawned:** stems have no anchor and no room. They
  are house-wide faders on the host PC, set at Haunt start (tutorial levels
  0–2, §4.3) and moved by the Director thereafter. There is no stem to walk
  to, pick up, or pawn.

### 5.2 Placement summary (PROPOSED)

| Fixture | Count / haunt | Anchor | Room | When |
|---|---|---|---|---|
| Blood Altar | 1 | Door / mirror / window | A play room, NOT the TV room by default, NOT the Starting Hall, NOT the same room as the Altar of Sacrifice | After reveal, before R1 |
| Altar of Sacrifice | 1 | Door | A play room, NOT the TV room by default, NOT the Starting Hall, NOT the same room as the Blood Altar | After reveal, before R1 |
| Mystery box | 1 (TV room) | Left of shop | TV room | Locked L-formation (USER-LOCKED) |
| Shop (5 slots) | 1 (TV room) | Corner | TV room | Locked L-formation (USER-LOCKED) |
| Crafting table | 1 (TV room) | Right of shop | TV room | Locked L-formation (USER-LOCKED); usable in any phase (USER-LOCKED, C23) |
| Intensity Stems (12) | 12 faders, house-wide | None (host-side) | Everywhere / nowhere | Set at Haunt start; ramp R1 → R3; drop in breather |

- Both altars are announced on the TV with their room named (§2.2, §3.2).
  The TV room's three anchors are the shop window between rounds; the altars
  are the in-round fixtures in other rooms. That split is the point: the TV
  room is where you recover and re-arm between rounds; the altar rooms are
  where you take risks during rounds.
- **Conflict flagged, not silently picked:** the audit file DRAFTED "TV room
  allowed" for both altars; this file proposes the opposite default (NOT in
  the TV room) because the L-formation was locked after the audit file was
  written (mystery-box lock 21:54 PST, 2026-11-10). See OQ-A06.
- Altar visuals are genre-skinned by the haunt's genre (the same way the TV
  stem S11 is genre-skinned): a Demon-genre Blood Altar looks different from
  a Lovecraft-genre one, but the mechanism is identical (PROPOSED — the skin
  must never change the price or the effect).
- Altar overlay: AR stone / dark-red overlay on the anchor. The overlay is
  the only thing that "moves" — the real anchor does not move, nothing is
  attached to the real house.

---

## 6. How the three mechanisms interact (FLESHED DRAFT)

| Interaction | Rule (PROPOSED unless noted) | Why |
|---|---|---|
| Blood Altar → Stems | Using the Blood Altar raises **one stem by 1 level** (Director's choice which stem) | Power has a price beyond the price. The house notices blood. The rise is visible on the TV faders, so the cost is legible. |
| Altar of Sacrifice → Stems | Paying a tribute lowers **ALL stems by 1 level** (floor 0) | Appeasement calms the house. This is the only player action that lowers stems — it makes sacrifice a pressure valve, not just a door key. |
| Altars → each other | Independent fixtures in different rooms. Using one does not charge / discharge the other. | If using the Blood Altar also fed the Altar of Sacrifice, the choice between them would disappear. |
| Blood Altar → Altar of Sacrifice (item flow) | An item empowered at the Blood Altar CAN later be sacrificed at the Altar of Sacrifice — but the empowerment is lost with the item, and the sacrifice counts as an any-item tribute only (an empowered weapon is not a "correct" specific-item tribute unless the demand named it) | Items move through the game; empowerment is a state change on the item (multi-use formula §6, below), and sacrificing the item ends that state. |
| Stems → Altars | Stem levels do NOT change altar prices or effects. | If high stems made altars more expensive, the pressure valve would jam exactly when it is needed most (§4.6). |
| Combined loop (the intended play pattern) | R2 pressure rises (stems 4–7) → party pays a tribute at the Altar of Sacrifice (stems drop 1, door opens) → a player uses the Blood Altar to empower a weapon for R3 (one stem rises 1, 10m noise) → R3 boss with an empowered weapon and a slightly hotter house | The three mechanisms form one loop: pressure → appease → empower → boss. Each step is a visible choice with a visible cost. |
| Altar of Sacrifice → Shop | A sacrificed item is NOT pawned — sacrifice pays no coins, by design (§3.5). The pawn formula (50% rounded down to nearest 10 + spent 10 flat + gold +10, USER-LOCKED) never applies to a tribute. Gold-tagged items pawn at a premium (+10, USER-LOCKED); that premium does NOT apply to sacrifice — a gold item sacrificed as tribute is worth exactly one tribute, not a premium tribute. Otherwise gold would be the only rational tribute and the choice would die. | The two exits for an unwanted item (pawn for coins vs sacrifice for appeasement) are the choice. |
| Blood Altar → Shop | The Blood Altar's price (Option A, 10 Sanity PROPOSED) is not a shop price and is not discounted by anything. The 30-coin tribute option (§3.5 B) uses in-night currency only (persists ONLY within that party night, USER-LOCKED). | A blood price is not a purchase. |
| Mystery box ↔ Altars | No interaction. The box (flat 40, PROPOSED) is a gamble in the TV room between rounds; the altars are fixtures in play rooms during rounds. A weapon won from the box CAN be empowered at the Blood Altar or sacrificed at the Altar of Sacrifice afterwards — it is a normal weapon once won. | The box's pool excludes L3 belief weapons and Block Glock (PROPOSED, mystery-box file) — that exclusion is about the box, not about altars: a Block Glock already owned CAN be empowered at the Blood Altar (§2.5). See OQ-A26. |

### Multi-use formula — how it applies (and where it does not)

The multi-use formula governs **items** (decisions §L). Altars are
**fixtures**, not items, so the formula applies to the things that go INTO
altars, not to the altars:

| Formula slot | Applies to altars? | How (PROPOSED) |
|---|---|---|
| (a) Primary use | No — altars have no "primary use" in the item sense | The altar's job IS its mechanism (§2.5 / §3.6). |
| (b) Contextual uses (item × context) | Yes — to the OFFERED item | The altar IS a context: "weapon × Blood Altar" = empowered weapon; "item × Altar of Sacrifice" = tribute paid. A combo is item × context, not item-item crafting — the altar is the context. (Item-item combining is the separate crafting system, USER-LOCKED C01–C25, at the crafting table next to the shop.) |
| (c) State changes | Yes — to the OFFERED item | Empowerment is a state change on the weapon (empowered, 3 hits, this round only). Sacrifice is a state change on the item (gone for the night). The altar's own state changes too: charges 3 → 0, overlay lit → dark. |
| (d) Universal THROW (2s stun, even spent) | No — to the altar itself; YES — to the offered item before it is offered | You cannot throw an altar (it is a room fixture). You CAN throw the weapon instead of empowering it — that is the player's choice, and it is a real one: throw for a 2s stun now (USER-LOCKED, decisions §L), or pay blood for +10 × 3 hits. |
| (e) Universal PAWN | No — to the altar; YES — contrast | You cannot pawn an altar. And a sacrificed item is NOT pawned (§3.5). |
| (f) HIDDEN SLOT | Yes — interacts directly | §3.5 PROPOSED: a hidden-slot item cannot be demanded as tribute. A hidden-slot weapon CAN be empowered at the Blood Altar (the player offers it voluntarily — the altar does not need to see it first). The hidden slot stays hidden from other players' inventory view throughout. |

### Bag, equipment slots, and the player card (PROPOSED)

- Altars do not use equipment slots (they are fixtures, not carried items).
  An empowered weapon still occupies its normal equipment slot.
- A sacrificed item leaves its equipment slot empty. Re-equipping takes 1s
  (combat §6.5 equip, DRAFT). The V2 math snapshot is already taken by then,
  so the empty slot does not change G.
- The bag (VISUAL ONLY, opens by BOTH rotate to landscape AND drag the handle
  up, 3s channel, USER-LOCKED — decisions §B1) is how a player finds the item
  to sacrifice — the sacrifice itself happens at the altar, not in the bag. No
  altar interaction happens inside the bag UI.
- Player card: no new card field is proposed. If the user wants the card to
  show "tributes paid" or "blood prices paid" as a stat, that is a card-file
  decision (OQ-A15).

---

## 7. Director's role + event sketch (DRAFT schema — follows the existing C3 shape)

### 7.1 Director's role (PROPOSED)

| Director job | Rule |
|---|---|
| Place the altars | After the reveal, before R1: choose one door/mirror/window anchor for the Blood Altar and one door anchor for the Altar of Sacrifice, in different play rooms, never the TV room (default, §5.2), never the Starting Hall, never a no-go zone, never a room with no exit. |
| Announce the altars | TV names each altar's room. Price shown on TV + anchor overlay before any channel starts. |
| Run the stem ramp | Automatic: raise stems as threat closes (ambient lane 6) and as rounds escalate (§4.3); at most +1 per stem per round (§4.5). Drop all stems to 1–2 in the breather. |
| Fire lane events | Within the §4.5 frequency budget (1/2/3 per round per stem by level band). Name stems in the event payload. |
| Issue tribute demands | Max 1 per round, R2–R3 only, never the breather, never the tutorial/fade (§3.3). Feasibility-check specific-item demands first (§3.5). |
| Move stems on altar use | Blood Altar: +1 to one stem, Director's choice. Sacrifice: ALL stems −1 (floor 0). |
| Bait (optional) | Place the Blood Altar in a room the monster already patrols, or raise Whispers toward it. Never force a player to an altar. |
| Never | Hide a price; demand an impossible tribute; demand a last weapon; demand during the breather; place an altar in a no-go zone; use stems to change damage, Health, Sanity, move speed, or V2 math (§4.6). |

### 7.2 Event sketch (DRAFT — proposal for the C3 file, not a change to it)

The existing C3 Director spec sends small JSON: an event names a pre-built
local asset by ID and gives parameters (anchor, direction, `intensity` 0–1,
duration, target players). This sketch extends that shape with stems and
altars. All altar/stem events are host-side, LAN-only, same as every other
Director event. Nothing about altars or stems needs the internet. All assets
are offline and bundled; nothing is fetched at runtime.

```jsonc
// DRAFT — new event kinds. intensity 0-1 is kept for backwards
// compatibility; stems are the new per-channel levels (0-10 each).
{
  "kind": "altar_place",
  "altar": "blood" | "sacrifice",     // which fixture — names verbatim
  "anchor": "door" | "mirror" | "window",
  "room": "Room B",                   // scanned room id, never invented
  "announce_tv": true                 // TV names the room
}
{
  "kind": "altar_use",
  "altar": "blood" | "sacrifice",
  "player": "<player id>",
  "price": { "sanity": 10 } | { "item": "<item id>" } | { "coins": 30 },
  "noise_m": 10,                      // blood altar only; sacrifice = 0
  "stem_delta": { "<stem>": +1 }      // blood: one stem +1 (Director picks);
                                      // sacrifice: all stems -1 (see stem_set)
}
{
  "kind": "tribute_demand",
  "altar": "sacrifice",
  "demand": { "any_item": true } | { "item": "<item id>" },
  "deadline": "end_of_round_2",
  "refusal": "door_sealed" | "monster_hunts",
  "witness": "room_player" | "tv"
}
{
  "kind": "stem_set",
  "stems": { "grain": 6, "whispers": 4, "heartbeat": 7 },
  // each 0-10, moved by 1 level at a time (PROPOSED); omitted stems unchanged.
  // Replaces the single intensity 0-1 for ambient control; intensity kept
  // on other event kinds where it already exists.
  "tier_cap": 10                      // 3 kid / 7 standard / 10 max (DRAFT)
}
```

Notes (PROPOSED):

- `stem_set` is the only event that moves stems, plus the two altar events'
  `stem_delta`. No other event touches stems — otherwise the desk would be
  un-auditable.
- The TV faders (§4.5) read `stem_set` state. Phones do not get the full desk.
- A wrong tribute is a `tribute_demand` refusal, not a noise event: the
  monster's 10s hunt (§3.6) is issued as a monster-target event, with the
  sacrificer as the target for 10s.

---

## 8. Fold-in list (what changes, in which file, when the user locks this)

No master was edited by this file. When the user locks the open questions in
§9, the fold-in is:

- **Combat file** (`haunts-combat-stats-rules-20261109.md`): add the two altar
  interactions to §6 (Blood Altar 10s ritual-class hold; Altar of Sacrifice 3s
  use/activate cupped-hand offering) and the §6.5 channel table (two new rows),
  the 10m / 0m noise entries, and the stem boundary (§4.6) to §15.
- **Haunt files** (all 34 haunts, when written): one Blood Altar placement line
  + one Altar of Sacrifice placement line each (door/mirror/window + door
  anchors, different rooms, never TV room by default — §5.2). No placement is
  invented here.
- **Shop file** (`religion-levels-affinity-shop-20261109.md`): note that the
  30-coin tribute is not a purchase (no Hacker discount, no off-class 3×) and
  that sacrifice is not pawn.
- **Mythology file** (`mythology-anchored-haunts-20261109.md`): T10 gains its
  mechanical body — a pointer to this file's §3 (the altar is where a T10
  tribute is paid).
- **Noise spec** (`noise-detection-monster-ai-spec-20261106.md`): add the
  Blood Altar 10m noise event and the Altar of Sacrifice 0m (silent) entry to
  the §2a noise table; add the wrong-tribute 10s hunt as a monster-target
  event (not a noise event).
- **Ambient file** (`ambient-horror-always-on-20261108.md`): add the stem
  faders as the control layer over the 12 lanes (1:1 map, §4.2) — content
  unchanged, only the control layer is new.
- **C3 Director spec** (`hidden_files/build/c3-director/c3-director-spec.md`):
  add the §7.2 event kinds (`altar_place`, `altar_use`, `tribute_demand`,
  `stem_set`); keep `intensity` 0–1 for backwards compatibility.
- **TV app file** (`tv-app-postgame-20261110.md`): add the altar announcements
  (room named), the TV stem faders (§4.5), and the S12 green→red flip
  announcement (§4.4). B2-06 follow-up, not edited here.
- **Numbers file** (`numbers-economy-fleshed-20261110.md`): add the Blood
  Altar price row (10 Sanity / 10 Health / 1 item — whichever the user locks),
  the +10 × 3 empowerment row, the 30-coin tribute row, and the stem
  frequency bands (§4.5) when locked.
- **Decisions log** (`decisions-20261110-user-locks.md`): addendum for the
  locks the user makes from §9.
- **PDF: DO NOT regenerate.** This spec is design-only, like the rest of the
  2026-11-10 design wave. The PDF regenerates when the user says so.

---

## Sources consulted (audit trail)

- `hidden_files/altars-intensity-stems-20261110.md` — the audit + DRAFT spec
  this file fleshes (0 of 3 specced; OQ-A01–A20 carried from its §10).
- `hidden_files/haunts-combat-stats-rules-20261109.md` §6 (holds), §6.5
  (channel table: pickup 3s, door 5s, barricade 10s, use/activate 3s, reload
  2s, equip 1s, battery 2s, heal 3s, revive 3s LOCKED, ritual 10s, scry 10s,
  grapple 1s, bag-open 3s USER-LOCKED; interrupt rules; use-speed), §9
  (session order, currency persists only within the party night), §12.1–§12.2
  (fist = real hand; cupped hand = offering; pinch/tap/point), §15 (C-14 tiers).
- `hidden_files/numbers-economy-fleshed-20261110.md` §4.1 (Health/Sanity 100,
  sanity rates), §4.3 (reveal −20/−5), §4.7 (Freeze 3s), §6 lock note 16:40 PST
  (shop prices, off-class 3×, pawn formula, 80/round, 260/haunt, gun/boss 20,
  boss HP 200/100, stun 50 in 5s = 2s, tier × affinity, L2/L3 +20%/+30%).
- `hidden_files/decisions-20261110-user-locks.md` §§C6, C10–C12, E1, I, J, L,
  M, N (uses, sound stun, affinity, V2 math, tier level-rule, no CG hands,
  multi-use formula, crafting, Reading A).
- `hidden_files/crafting-open-questions-resolved-20261110.md` §§C08, C17,
  C22–C25 (table next to the shop, L-formation, combined pawn, channels,
  any-phase, no second combination, Director decides).
- `hidden_files/mystery-box-20261110.md` §§0–1, 5 (L-formation; 40 coins
  PROPOSED; flat 40 no 3× PROPOSED; pool excludes L3 + Block Glock PROPOSED).
- `hidden_files/ambient-horror-always-on-20261108.md` (12 lanes, 12/12 High,
  11/12 genre-independent; safety limits per lane; Kid-tier notes).
- `hidden_files/noise-detection-monster-ai-spec-20261106.md` §2b (noise event
  shape, grace window 10s DRAFT, loud noises break grace), §3 (PATROL →
  INVESTIGATE → CHASE → SEARCH → LOSE; investigate look 3–5s DRAFT).
- `hidden_files/haunt-levels-roguelite-three-rounds-20261109.md` §3 (R1 LEARN /
  R2 WAVES / R3 BOSS; breather 30–60s DRAFT; Director does not attack during
  the breather; R1 count / R2 count / boss HP 200, solo 100 DRAFT).
- `hidden_files/mythology-anchored-haunts-20261109.md:42` (T10 Sacrifice /
  Tribute thread text); `hidden_files/rated-master-list-v2-20261109.md:347,454`
  (Moloch, Tecpatl); `hidden_files/item-buff-table-full-200-20261109.md:150,193,195`
  (D118, D161, D163); `hidden_files/haunt-escalation-taunts-seance-packs-20261109.md:34-36,42`
  (seance Stage intensity, Sanity −5/−10/−20 DRAFT).
- `hidden_files/visual-style-recording-tv-vending.md:20` ("read the filter as
  a warning system"); `hidden_files/build/c3-director/c3-director-spec.md`
  (Director event shape, `intensity` 0–1 param); `hidden_files/tv-app-postgame-20261110.md`
  (TV app, fold-in target for faders + announcements).

## 9. OPEN QUESTIONS

Numbering: OQ-A01–OQ-A20 are carried verbatim from the audit file
(`altars-intensity-stems-20261110.md` §10), with this file's fleshed
recommendation added under each. OQ-A17 stays reserved (audit file's numbering
note). OQ-A21–OQ-A28 are new questions raised by this fleshing pass.

- **OQ-A01 — One altar or two?** Audit DRAFT: two distinct fixtures (pay for
  power vs pay to stop something). This file fleshes both as two fixtures
  (§2, §3). Is that the right split, or are they one fixture with two uses?
  If one, which name survives — or do both names stay as two modes of one
  fixture? The names stay verbatim either way; the question is the object
  count. Also: if the tribute price becomes Sanity (OQ-A02), the §2/§3
  distinction collapses — that is part of this question.
- **OQ-A02 — Blood price: Sanity, Health, or item?** §2.4 offers A (10 Sanity,
  recommended), B (10 Health), C (1 item). Pick one, or allow the player to
  choose at the altar. If the player chooses, does the choice change the
  effect? The task brief lists all three as candidates; none is locked.
- **OQ-A03 — Empowerment shape?** +10 damage × 3 hits (recommended, §2.5) or
  +1 weapon tier for 1 round? And if +10 × 3 hits: does the +10 apply before
  or after the tier multiplier (this file PROPOSES after — §2.5, OQ-A21)?
- **OQ-A04 — Altar charges?** 3 charges per haunt per altar (PROPOSED, §2.5),
  shared across the party first-come-first-served? Or per player (3 each)? Or
  unlimited with a cooldown? The Altar of Sacrifice's charge count is not
  specced in this file at all — a standing tribute is unlimited by default
  (each payment costs an item or 30 coins, which is its own throttle). Does
  the sacrifice altar need a charge cap too?
- **OQ-A05 — Prep or post-reveal only?** This file PROPOSES post-reveal only
  (§5.1), so altar use cannot change G. If altars are available in Prep, the
  snapshot rule needs a decision (snapshot after Prep ends, so a Prep
  sacrifice counts toward G — yes or no?).
- **OQ-A06 — Placement?** Door/mirror/window anchors only (PROPOSED, from
  D163)? TV room allowed for either altar? **Conflict:** the audit file
  DRAFTED "TV room allowed"; this file PROPOSES "NOT in the TV room by
  default" (§2.2, §3.2, §5.2) because the TV room's L-formation (mystery box
  left, shop corner, crafting table right) was USER-LOCKED after the audit
  file was written. Starting Hall stays excluded — confirm. Can both altars be
  in the same house but never the same room (PROPOSED)?
- **OQ-A07 — Tribute demands: what can be demanded?** Specific item vs any
  item — is the mix right (any-item default, specific-item rare)? Is the
  "never demand a player's only weapon" guard wanted (§3.5)? Is the witness
  rule (another player in the room, or the TV) right — and is the TV an
  acceptable witness for solo haunts?
- **OQ-A08 — Wrong tribute?** Refuse without consuming the item + monster
  hunts the sacrificer first for 10s (PROPOSED, §3.6, from T10 "wrong
  delivery wakes the monster"). Or consume the wrong item anyway? Or no hunt,
  just refusal?
- **OQ-A09 — Hidden slot vs tribute?** PROPOSED (§3.5): a hidden-slot item
  cannot be demanded and cannot be taken unless offered voluntarily. Confirm —
  or should a specific-item demand be allowed to name a hidden item (which
  would tell the party the item exists, breaking the hidden slot's point)?
- **OQ-A10 — Stem count?** 12 stems, 1:1 with the ambient lanes (PROPOSED,
  §4.2). Or fewer (which lanes merge)? Or more (is there a scare channel with
  no lane)?
- **OQ-A11 — Interrupted Blood Altar channel?** PROPOSED (§2.3): a broken 10s
  channel costs nothing (no partial payment), following the combat file's
  interrupt rules (cancelled, no cost, no effect). Or does a broken channel
  still cost the price? Or cost half (5 Sanity — breaks ×10, so unlikely)?
- **OQ-A12 — What may stems touch?** PROPOSED (§4.6): presentation +
  Director-event frequency only — never damage, Health, move speed, or V2
  math. May stems touch monster aggression / patrol speed (the D162 "+1 speed
  tier" precedent exists)? And are TV faders (§4.5) wanted — full desk on TV,
  or should the players only infer stems from the filter?
- **OQ-A13 — Sacrifice lowers stems by how much?** PROPOSED (§3.6, §6): ALL
  stems −1. Or one stem of the party's choice −1? Or all stems −1 but only
  once per round? Floor 0 — confirm.
- **OQ-A14 — Blood Altar raises which stem?** PROPOSED (§2.6): one stem +1,
  Director's choice. Or the player's choice (they pick which part of the house
  notices)? Or a fixed stem (e.g. always Whispers)?
- **OQ-A15 — Card / record?** Should the player card (or the debrief reel)
  show tributes paid / blood prices paid / stems weathered? Or are altars
  invisible in the record?
- **OQ-A16 — Kid / family tier: are altars present at all?** The names stay
  verbatim at Max. In the kid/family package, do the altars appear with the
  same names and gentler effects (tribute = give a toy, blood price = 10
  Sanity reframed?), or are they absent from the kid tier entirely? This needs
  the user's call — do NOT reskin the names without approval. Note: the stem
  caps for Kid tier (3) are DRAFT in §4.3 regardless of this answer.
- **OQ-A18 — Director demand frequency?** Max 1 demand per round, R2–R3 only,
  never the breather (PROPOSED, §3.3). Or more frequent? Or demands only when
  a Moloch-type monster is in the haunt?
- **OQ-A19 — Coins tribute?** 30 coins as an alternative to 1 item (PROPOSED
  option B, §3.5). Or item-only? If coins, is 30 the right number (×10,
  between the locked 20 healing item and the locked 40 sound item; 0.375 of a
  round's 80-coin anchor)?
- **OQ-A20 — Noise split?** Blood Altar loud (10m) vs Altar of Sacrifice
  silent (0m) (PROPOSED, §2.6 / §3.6). Or both loud, both quiet, or swapped?
  The split is the audible signature of the two altars — confirm it is wanted.
- **OQ-A21 — Empowerment stacking order (NEW).** This file PROPOSES +10 added
  AFTER the tier × affinity product (§2.5). The audit file's §4.5 worked
  example mixed the two orders (its "30 × 1.8 = 54, +10 = 64" line contradicts
  its own earlier "30 damage deals 40 per hit" line) — the audit arithmetic is
  flagged here, not carried. Confirm after-tier, or before-tier (in which case
  the +10 is itself multiplied: a matched L3 weapon would gain 18, not 10)?
- **OQ-A22 — Use-speed on altar channels (NEW).** This file PROPOSES the 10s
  Blood Altar hold and the 3s sacrifice offering both shorten under the
  combat file's use-speed rules (Agility × 2%, Knowledge on rituals, 50% cap
  — combat §6.5, DRAFT), because only bag-open and revive are exempt
  (USER-LOCKED). Or should altar channels be exempt too, so the ritual always
  takes the full 10s / 3s under pressure?
- **OQ-A23 — Demand deadline clock (NEW).** This file PROPOSES the deadline
  is the end of the current round (§3.3) — no new timer invented. Or should a
  Director demand carry a stopwatch deadline (e.g. 60s, 2 minutes)? A
  stopwatch deadline would need a number and a UI element; a round deadline
  uses the existing escalation unit.
- **OQ-A24 — Sacrifice channel length (NEW).** This file PROPOSES 3s
  (use/activate class, §3.4) — a handover, not a ritual. Or should the
  offering also be a 10s ritual-class channel, matching the Blood Altar's 10s
  and the crafting table's 10s hold-together? The 3s/10s split is the audible
  and temporal signature of the two altars (quiet + short vs loud + long) —
  confirm the split is wanted.
- **OQ-A25 — Stem event-frequency bands (NEW).** This file PROPOSES at most
  1 lane-event per round per stem at levels 1–3, 2 at 4–7, 3 at 8–10 (§4.5).
  Or should frequency be uncapped (the Director fires lane events whenever it
  wants, and stems only change presentation)? The bands are the only
  frequency rule in this file; without them, "event-frequency only" in §4.6
  has no number attached.
- **OQ-A26 — Can a Block Glock / L3 belief weapon be empowered (NEW)?**
  This file PROPOSES yes (§2.5, §6): any equipped weapon, including guns and
  L3 belief weapons, takes the +10 × 3. The mystery box's pool exclusion of
  L3 belief weapons and Block Glock (PROPOSED, mystery-box file) is about the
  box, not about altars. Or should the Blood Altar exclude guns / L3 weapons
  (e.g. empowerment only for melee / Basic / Mythology weapons)?
- **OQ-A27 — Blood Altar price: one price for the whole party night, or per
  use (NEW)?** This file PROPOSES the price is paid once per use, up front
  (§2.4). Or should the first use each haunt be free (a "taste"), with the
  price applying from the second use? No free use is proposed — the price IS
  the choice — but the question is asked because the audit file left the
  price's repetition unstated.
- **OQ-A28 — Altar of Sacrifice charge cap (NEW).** This file leaves the
  standing tribute unlimited (§3.6, OQ-A04 note) — each payment costs an item
  or 30 coins, which is its own throttle. Or should the sacrifice altar also
  have 3 charges per haunt like the Blood Altar, so a rich party cannot buy
  the house calm all night? Note the interaction with OQ-A13: unlimited
  tributes + ALL-stems −1 each could pin every stem at 0 in R3.

No other file was edited. No master was touched. All numbers above are DRAFT
(PROPOSED) except where marked USER-LOCKED with a file + section citation.
