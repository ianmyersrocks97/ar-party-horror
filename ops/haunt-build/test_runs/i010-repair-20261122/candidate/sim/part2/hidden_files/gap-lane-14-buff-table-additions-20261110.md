# Buff-Table Additions — D201–D293 (Gap Lane L14, DRAFT 2026-11-10)

**Status: DRAFT proposal, NOT user-locked. Ready-to-fold additions file — DO NOT edit any master file from here.**
**Lane:** L14 — buff-table D201–D293 gap. **Built:** 2026-11-10.
**Sources read in full first:** `hidden_files/new-beliefs-master-20261109.md` (Beliefs 21–26, D201–D260 + D292/D293),
`hidden_files/item-buff-table-full-200-20261109.md` (D01–D200 + D294), `hidden_files/thin-genre-new-items-20261110.md` (D261–D286),
`hidden_files/weapon-gap-items-20261110.md` (D287–D289), `hidden_files/item-combining-crafting-20261110.md` §5.1–§5.2 (D290/D291),
`hidden_files/weapons-master-20261109.md` (weapons-row format + cross-references for 21M/21P/25M/25P/26M/26P),
`hidden_files/decisions-20261110-user-locks.md` L202–203 (D290/D291 supersede D287/D288).

## Verification done before writing

- **D294 Spicy Pocket Sand is ALREADY in the buff table** — `item-buff-table-full-200-20261109.md` L233, appended after the D200 row.
  Its weapons-master row 04P also already exists (`weapons-master-20261109.md` L61). **No D294 row is written in this file.**
- **Missing buff-table rows: D201–D293 = 93 rows.** D201–D260 (60, new beliefs) + D261–D286 (26, thin-genre) +
  D287–D289 (3, weapon-gap) + D290/D291 (2, new projectiles) + D292/D293 (2, Belief 22 weapons) = 93.
- **Missing weapons-master table rows: 15.** Beliefs 21–26 pairs (12 rows: 21M/21P, 22M/22P, 23M/23P, 24M/24P, 25M/25P, 26M/26P)
  exist only as cross-references, not table rows — plus the three REMOVED rows 05P/06P/07M, which are replaced here by D290/D291/D289.
  D261–D286 get NO weapons-master rows (found items only — same precedent as Trishul D15 / Durga Sword D20, which are named as found-item
  alternates in the weapons master, not table rows). D287/D288 get NO weapons-master rows (SUPERSEDED).
- **No row below invents an effect the source does not state.** Where the source gives no number, the cell is marked PROPOSED with its
  reasoning. Where the source gives no haunt/archetype, the cell says so instead of guessing one.
- **No prayer texts are written anywhere in this file.** D285 Jonah's Prayer carries its effect only; no prayer text exists in any source.

## Rules this file follows (all LOCKED unless marked DRAFT/PROPOSED)

- **Buff-table column format** is the table's own 11 columns, plus a 12th **Source** column that is audit-only and is NOT folded
  (see Fold Plan). Damage lives inside the effect text, exactly as in the D01–D200 table — there is no separate damage column in the master.
- **Tiers (C-14, USER-LOCKED 2026-11-10 — tier follows WEAPON LEVEL, not D-number):** D201–D260, D287–D293 are belief-owned, therefore
  **L3 Belief / Religious 150%, 180% on religion match**. D261–D286 are MIXED — each row carries its own tier from the thin-genre source
  (L1 Basic 100% folk, L2 Mythology 130% ancient myth, L3 Belief 150% belief-owned). This is the one place the additions break the
  D01–D200 table's header note ("every D-item is L3") — the fold MUST update that header note, not the rows (see Fold Plan, check #1).
- **Uses (USER-LOCKED 2026-11-10 — uses-mismatch lock):** base uses 1–3, pre-affinity, +1 use per affinity level
  (L0 base, L1 base+1, L2 base+2, L3 base+3). "Normal uses = 3" is the standard. **Uses are NOT durability** — durability lives only in
  the weapons-master rows (Part B). The two source conflicts on this point (D251/D252) are flagged in their rows and in Open Questions.
- **×10 rule (USER-LOCKED):** all base magnitudes are multiples of 10. Exceptions already locked in the sources and carried here unchanged:
  D210 sound stun 3s (LOCKED exception, "divisible by 3"); D205 10s hold; D263/D269/D271/D272/D285 base uses 1 (single-use items, not magnitudes).
- **Sound stun 3s LOCKED; Freeze spell 3s LOCKED; NO animated/CG hands ever; NO move-speed change ever (C-13); NO physical items;**
  reading-only sacred texts never weapons; satire rule (satirize the institution/stereotype, never punish a player for their real belief).
- **Affinity ladder:** L1 **+10%** (USER-LOCKED), L2 +20% DRAFT, L3 +30% DRAFT, applying to duration AND damage of affinity items; uses are
  integers (+1 per level), never percentages. Tier × affinity combination order is tier-first then affinity multiplicative exact (LOCKED).
- **Health/Sanity 100 LOCKED; gun/boss damage 20 LOCKED; boss HP 200 / solo 100 LOCKED; stun 50 dmg in 5s = 2s LOCKED.**
- **Combos Reading A (LOCKED):** same-sect 200%, other-sect 170%, myth/crime 150%.
- **ONE THING:** each item defines ONE primary effect, in ONE primary haunt/genre/archetype, against ONE primary counter target.
- **Learning-curve rule:** every buff is instantly relatable from what the player already knows about the item.
- **Labels used in this file:** LOCKED = user-locked, cited to file + section/line. DRAFT = stated in the source as DRAFT. PROPOSED = this lane's
  fill, with reasoning given in the cell or the row note — user to lock. No invented numbers, URLs, or prices anywhere.

---

## Part A — Buff-table rows D201–D293 (93 rows)

### A1. Belief 21 — Cartel / Hood Brotherhood (D201–D210) — all L3 Belief 150% / 180% on match

Source: `new-beliefs-master-20261109.md` Belief 21 buff table, L48–L57. Level order Corner Kid → Big Homie → OG is USER-LOCKED
(order locked; L2 +20% / L3 +30% DRAFT). D210's 3s stun is the LOCKED ×10 exception (USER-LOCKED 2026-11-10).

| D# | Item | Belief | Primary effect (ONE thing, plain words) | Uses (pre-affinity) | Duration / Cooldown (DRAFT) | Sanity cost (DRAFT) | Primary haunt / Genre / Archetype | Counter target | Reskin of / Canonical | Why the player already knows (1 sentence) | Source |
|---|---|---|---|---|---|---|---|---|---|---|---|
| D201 | Heavy Block Chain | Cartel / Hood Brotherhood | Melee weapon — swing the chain for 20 damage, short range, in camera view. | 3 | Instant / 10s | 0 (weapon) | Slasher, Demon / A1, A2 | Roamer, returning killer | Unique (melee weapon) | A chain is swung, not pointed — you already know how it works the first time you hold it. | new-beliefs-master L48 |
| D202 | Loyalty Bandana | Cartel / Hood Brotherhood | Rally — wave the colors: every teammate at your anchor gains +10 Sanity and cannot be panicked for 20s. | 2 | 20s / 30s | 10 | Any / A7, A12 | Panic, traitor doubt, hive fear | Unique (rally) | Colors tell your people where you stand, so waving them to rally your crew is the same gesture as flying them on the block. | new-beliefs-master L49 |
| D203 | Vigil Candle | Cartel / Hood Brotherhood | Place at an anchor: the candlelight holds the spot for 30s — ghosts cannot cross the light. | 2 | 30s / 30s | 10 | Ghost, Demon / A5, A6 | Ghost entry, sanity drain | Light family (shared with D03/D65/D70/D95/D113) | A vigil candle marks a spot somebody is watching, so a light that holds a spot is what the candle already does on the corner. | new-beliefs-master L50 |
| D204 | Burner Phone | Cartel / Hood Brotherhood | One call: reveal the monster's next node to everyone for 10s. | 2 | 10s reveal / 30s | 10 | Any / A1, A4 | Hidden monster, fake view | Reveal family (shared with D81/D126) | A burner is for one message nobody can trace, so one call that tells everyone where the monster is going is exactly what it is for. | new-beliefs-master L51 |
| D205 | The Handshake | Cartel / Hood Brotherhood | Seal a deal — hold a monster still for 10s: your word binds it, it cannot move or attack while the deal holds. | 1 | 10s / — | 20 | Demon, Ghost / A1, A6 | Roamer, possessor | Unique (bind) | A handshake seals a deal and a man's word is his bond, so shaking on it to hold a ghost to one spot is the code itself. | new-beliefs-master L52 |
| D206 | Street Sweeper Broom | Cartel / Hood Brotherhood | Sweep one anchor clean — clear its curse/fog/whispers for 30s. | 2 | 30s / 30s | 10 | Lovecraft, Ghost / A5, A11 | Curse, fog, whisper field | Unique (cleanse) | Sweeping the block is clearing what does not belong, so sweeping a cursed anchor clean is the same job. | new-beliefs-master L53 |
| D207 | Old Head's Word | Cartel / Hood Brotherhood | The elder speaks — the Director tells you one TRUE thing about the haunt (its weakness hint), once. | 1 | Instant / — | 20 | Any / A6 | Unknown weakness, hidden rule | Reveal family (truth-ask, shared with D141/D126) | When the old head talks you listen because he has seen it before, so one true word about the haunt is just him telling you what he already knows. | new-beliefs-master L54 |
| D208 | Tag Spray | Cartel / Hood Brotherhood | Tag a door anchor as YOUR turf — monsters cannot pass it for 30s. | 2 | 30s / 30s | 10 | Any / A5, A9 | Monster entry, roamer path | Ward family (shared with D61/D81) | A tag claims a wall and everybody knows whose it is, so spraying a door to claim it from the dead is the same claim. | new-beliefs-master L55 |
| D209 | The Brick | Cartel / Hood Brotherhood | Throw for 20 damage at range, in camera view — a regular thrown item. KEEPS this effect (USER-LOCKED concept, 2026-11-09: the brick stays a 20-damage throw); it is NO LONGER the weapon-slot projectile — the gun (The Block Glock) is the projectile now. | 3 | Instant / 10s | 0 (weapon) | Any / A1, A2 | Roamer at range, runner | Unique (projectile weapon) | A brick is thrown, not explained — you already know the arc, the weight, and what it is for. | new-beliefs-master L56; weapons-master §21 cross-ref |
| D210 | Lookout Whistle | Cartel / Hood Brotherhood | Sound instrument — blow once to drive a demon one node away, or stun it 3s (same DRAFT effect as the other sound instruments). 3s stun is the LOCKED ×10 exception (USER-LOCKED 2026-11-10; reason: divisible by 3). | 2 | 3s stun / 30s | 10 | Demon, Ghost / A1, A6 | Demon, roamer | Sound family (shared with D09/D39/D68/D72/D92/D116/D177) | The lookout's whistle warns the whole block in one blast, so blowing it to drive a demon off is what the whistle is for. | new-beliefs-master L57 + flag note above L57 |

### A2. Belief 22 — Homeless / Addict (D211–D220) — all L3 Belief 150% / 180% on match

Source: `new-beliefs-master-20261109.md` Belief 22 buff table, L114–L123. Level order New Arrival → Corner Regular → Ghost of the Block is
USER-LOCKED (order locked; L2 +20% / L3 +30% DRAFT). Satire boundary (source, read first): the joke is at the situation and at how the game
treats invisibility, never at the player for being homeless or an addict.

| D# | Item | Belief | Primary effect (ONE thing, plain words) | Uses (pre-affinity) | Duration / Cooldown (DRAFT) | Sanity cost (DRAFT) | Primary haunt / Genre / Archetype | Counter target | Reskin of / Canonical | Why the player already knows (1 sentence) | Source |
|---|---|---|---|---|---|---|---|---|---|---|---|
| D211 | Cardboard Sign | Homeless / Addict | Hold it up: you become unnoticed. Monsters ignore you and patrol past your node. | 2 | 30s / 30s | 10 | Ghost Curse / A4 Possessor | A hunter that tracks by sight | Unique | You hold a sign every day and people look straight through you — here the monster does the same. | new-beliefs-master L114 |
| D212 | Shopping Cart | Homeless / Addict | Push it across a doorway anchor: barricade that anchor for 20s. Monsters cannot pass; players can. | 2 | 20s / 30s | 10 | Zombies / A3 Swarm | Shambler wave at a door | Unique | A cart is your house, your wall, and your getaway — anyone who has pushed one knows it stops a door. | new-beliefs-master L115 |
| D213 | Flashlight with Dying Batteries | Homeless / Addict | Flicker it on purpose: the dying light breaks a monster's lock-on and it loses your node for 10s. | 3 | 10s / 20s | 10 | Lovecraft / A1 Powerful Roamer | A roamer that moves when unlooked-at | Unique | Your light always dies at the worst moment — here you use the dying on purpose. | new-beliefs-master L116 |
| D214 | Backpack of Everything | Homeless / Addict | Reach in and scavenge: pull out one useful found item (battery, bandage, or food) per use. | 3 | Instant / 30s | 0 | Any / A8 Race-Treasure | Running out of supplies mid-haunt | Unique | Everything you own fits in one bag — of course there is something useful at the bottom. | new-beliefs-master L117 |
| D215 | Sleeping Bag | Homeless / Addict | Zip in: you are hidden completely for 30s. No monster can find your node, but you cannot move. | 2 | 30s / 30s | 10 | Slasher Killer / A2 Returning Killer | A returning killer on patrol | Unique | A sleeping bag is the only door you can close — zip it and the world cannot see you. | new-beliefs-master L118 |
| D216 | Tin Can Alarm | Homeless / Addict | String cans across an anchor: when a monster crosses it, the alarm sounds and every player sees that monster's node for 20s. | 2 | 20s reveal / 20s | 10 | Alien / A12 Hive Mind | A cloaked hunter | Unique | Cans on a string is the alarm you build when you have nothing — it still works. | new-beliefs-master L119 |
| D217 | Scavenged Lighter | Homeless / Addict | Flick it: the flame drives one ghost/shadow back one node and gives you 10s of light. | 3 | 10s / 20s | 0 | Ghost Curse / A4 Possessor | A shadow specter closing in | Unique | Every smoker knows a lighter keeps the dark back — it is fire you carry. | new-beliefs-master L120 |
| D218 | The Flask | Homeless / Addict | Take a pull: +20 Sanity now, −10 Health (the cost lands with the calm). | 2 | Instant / 30s | 0 | Any / sanity pressure | Panic, sanity drain | Unique | A drink steadies your hands and costs you tomorrow — the game makes the same trade you already know. | new-beliefs-master L121 |
| D219 | Dumpster Lid Shield | Homeless / Addict | Raise the lid: block one physical hit, then the lid is spent. | 2 | Instant / 30s | 10 | Slasher Killer / A2 Returning Killer | A killer's first strike | Unique | When everything is trash, a lid is armor — you learn that fast on the street. | new-beliefs-master L122 |
| D220 | Cracked Mirror Shard | Homeless / Addict | Hold the shard up: the monster sees itself as the ghost it is and freezes for 10s. | 2 | 10s / 30s | 10 | Demon / A1 Powerful Roamer | A roamer closing for the kill | Unique | A broken mirror shows you what you really look like — the monster cannot stand its own face either. | new-beliefs-master L123 |

Row notes (A2): D214 — the "found item" pool (battery, bandage, or food) is stated in the source but the pool's exact contents / whether the
pull is random or chosen is NOT stated — see Open Question OQ-07. D218 — the +20 Sanity / −10 Health trade is flagged in the source as the
item to cut or rework first if the user wants the addiction side played differently (new-beliefs-master Belief 22 open lock 5). D219 — which
of D219 / D292 / D293 sits in the shop weapon slot is OPEN (same lock as the other beliefs).

### A3. Belief 23 — Vegan (D221–D230) — all L3 Belief 150% / 180% on match

Source: `new-beliefs-master-20261109.md` Belief 23 buff table, L192–L201. Level order Plant Curious → Plant-Based → Ethical Vegan is
USER-LOCKED (order locked; L2 +20% / L3 +30% DRAFT).

| D# | Item | Belief | Primary effect (ONE thing, plain words) | Uses (pre-affinity) | Duration / Cooldown (DRAFT) | Sanity cost (DRAFT) | Primary haunt / Genre / Archetype | Counter target | Reskin of / Canonical | Why the player already knows (1 sentence) | Source |
|---|---|---|---|---|---|---|---|---|---|---|---|
| D221 | Oat Milk Carton | Vegan | Drink: restore +30 Health. | 2 | Instant / 20s | 10 | Ghost Curse / A6 | Low health, sanity drain | Unique | Vegans drink oat milk every morning, so drinking it to heal is the same gesture as breakfast. | new-beliefs-master L192 |
| D222 | Firm Tofu Block | Vegan | Throw: 10 damage, and the block splats — the monster stays marked (visible through walls) for 30s. | 3 | 30s mark / 10s | 10 | Lovecraft, Ghost / A4 | Hidden monster, fake view | Unique | Throwing a block of tofu is throwing the thing vegans press and cube every week — and a white splat you can see through walls is just tofu doing what tofu does. | new-beliefs-master L193 |
| D223 | Nutritional Yeast ("Nooch") | Vegan | Sprinkle a circle: a ghost/demon cannot cross it for 30s. | 2 | 30s / 20s | 10 | Ghost Curse / A5 | Roamer crossing a threshold | Unique | Nooch goes on everything in a vegan kitchen, so sprinkling it in a ring to keep something out is the same hand motion. | new-beliefs-master L194 |
| D224 | Seitan Steak | Vegan | Melee swing: 20 damage. | 3 | Instant / 10s | 10 | Demon / A1 | Demon Lord, roamer | Unique (melee weapon) | Seitan is the heavy vegan cut you slice like a steak, so swinging it like a club needs no explanation. | new-beliefs-master L195 |
| D225 | Cashew Cheese Wheel | Vegan | Place as an offering: the monster walks to that node and investigates it for 20s (lure). | 1 | 20s / 30s | 10 | Slasher Killer / A2 | Returning killer, patrol | Unique | A cheese wheel left out draws everyone to the table — including the monster. Vegans know the board is the lure. | new-beliefs-master L196 |
| D226 | Tempeh Slab | Vegan | Hold up: the fermented smell drives a monster one node away. | 2 | Instant / 20s | 10 | Alien / A12 | Hive, swarm | Unique | Anyone who has opened tempeh knows the smell hits first — holding it up to push something back is the smell doing its job. | new-beliefs-master L197 |
| D227 | Flaxseed Egg | Vegan | Splash: bind a monster in place for 10s (it cannot move nodes). | 2 | 10s / 30s | 10 | Robots Future / A9 | Fast monster, drone | Unique | A flax egg binds a cake so it holds together — splashing it on a monster binds the monster the same way. | new-beliefs-master L198 |
| D228 | Hummus Pot | Vegan | Share: feed a teammate +20 Health and +10 Sanity. | 2 | Instant / 20s | 10 | Zombies / A3 | Downed teammate, swarm pressure | Unique | Hummus is the bowl you share, so feeding a teammate from it is the same sharing a vegan already does at every table. | new-beliefs-master L199 |
| D229 | Avocado Pit | Vegan | Throw: 10 damage and knock the monster back one node. | 3 | Instant / 10s | 10 | Monster / Leviathan / A1 | Big roamer, charge | Unique (projectile weapon) | Every vegan has held an avocado pit and thought about how solid it is — throwing it is throwing the hardest thing in the fruit bowl. | new-beliefs-master L200 |
| D230 | Reusable Tote Bag | Vegan | Carry (passive while held): +1 equipment slot for the haunt. | 1 (lasts the haunt) | Whole haunt / — | 0 | Any / A8 | Inventory pressure, treasure runs | Unique (slot family) | A tote bag holds one more thing — that is literally what it is for, and every vegan carries one. | new-beliefs-master L201 |

Row notes (A3): D222 is a thrown damaging item but is NOT the belief's projectile — 23P is the Avocado Pit D229 (see Part B). D222 stays
buff-table-only, same precedent as the Langar Bowl Toss D37 (found item, thrown bowl). D224 sanity cost 10 is copied verbatim from the source
even though the D01–D200 table's weapon rows usually cost 0 — the source states 10, so it stands; flag at fold if the folder wants to
harmonise it with the weapon-row convention (see Open Question OQ-08). Same note for D229 (sanity 10 in source).

### A4. Belief 24 — Emo / Depressed / Apathetic (D231–D240) — all L3 Belief 150% / 180% on match

Source: `new-beliefs-master-20261109.md` Belief 24 buff table, L255–L264. Level order Bored → Numb → Hollow is USER-LOCKED
(order locked; L2 +20% / L3 +30% DRAFT). Belief passive (DRAFT, source): **Numb** — the Emo starts each haunt at 50 Sanity, not 100;
incoming scare/sanity damage −50%; sanity healing −50%. The passive is belief-level, NOT per-item — the sanity numbers in the rows below are
copied verbatim from the source and are NOT pre-adjusted for Numb (see Open Question OQ-09). Satire boundary (source): nothing in this
belief's items may encourage self-harm, even as a joke.

| D# | Item | Belief | Primary effect (ONE thing, plain words) | Uses (pre-affinity) | Duration / Cooldown (DRAFT) | Sanity cost (DRAFT) | Primary haunt / Genre / Archetype | Counter target | Reskin of / Canonical | Why the player already knows (1 sentence) | Source |
|---|---|---|---|---|---|---|---|---|---|---|---|
| D231 | Black Hoodie | Emo / Depressed / Apathetic | Hood up: scare/sanity damage −50% while the hood is up. | 3 (hood up/down) | 30s / 10s | 0 | Ghost Curse / A4, A6 | Scares, whispers | Unique | Hood up is how you opt out of the world, so a hood that opts you out of scares needs no explanation. | new-beliefs-master L255 |
| D232 | Dead Phone (0%, Cracked Screen) | Emo / Depressed / Apathetic | Block one fake-teammate message / Director lure completely (it never arrives). | 2 | Instant / 20s | 0 | Ghost Curse, Slasher / A4, A7 | Fake-teammate taunts, lures | Unique | A dead phone can't receive the lie, so the fake "it's safe, come out" message simply never shows up. | new-beliefs-master L256 |
| D233 | Flat Energy Drink (Warm, Half-Finished) | Emo / Depressed / Apathetic | Drink: +20 Sanity and ignore the next sanity drain. | 2 | 30s shield / 20s | 10 | Lovecraft, Ghost / A6, A11 | Sanity drain | Unique | A warm energy drink is how you stay awake through the bad hours, so it keeps you awake through the drain. | new-beliefs-master L257 |
| D234 | Earbuds (One Missing, Volume Max) | Emo / Depressed / Apathetic | Mute all whispers and taunt audio. | 2 | 30s / 20s | 0 | Ghost, Lovecraft / A4, A6 | Whispers, taunts | Unique | Earbuds in, volume max, world off — the whispers can't get in if you can't hear them. | new-beliefs-master L258 |
| D235 | Weighted Blanket | Emo / Depressed / Apathetic | Hide under it: the monster cannot target you, but you cannot move or act. | 2 | 20s / 30s | 0 | Slasher, Vampire / A1, A2 | Roamer chase | Unique | A blanket fort is the original safe room, so hiding under one while the monster walks past is the same instinct. | new-beliefs-master L259 |
| D236 | The Long Sigh | Emo / Depressed / Apathetic | Exhale: push one monster back one node, 10 damage. | 3 | Instant / 10s | 0 | Any roamer haunt / A1 | Roamer at your node | Unique (melee weapon — 24M per shop sketch) | The sigh is the only effort you can be bothered to make, and somehow it is enough to shove the thing back. | new-beliefs-master L260 |
| D237 | Unfinished Playlist (Same 10 Songs) | Emo / Depressed / Apathetic | Loop it: the monster cannot enter Chase while the loop plays. | 1 | 20s / — | 10 | Slasher, Demon / A1, A2 | Chase | Unique | The hunt music can't start if your playlist is already playing, so the monster has to wait for the song to end. | new-beliefs-master L261 |
| D238 | Black Eyeliner Pencil | Emo / Depressed / Apathetic | Draw a ward line on a door anchor: blocks one entry. | 2 | 30s / 20s | 0 | Ghost, Demon / A5, A6 | Threshold, door entry | Unique | Eyeliner is for drawing lines that stay put, so a line across a doorway that holds is the same stroke. | new-beliefs-master L262 |
| D239 | Floor Nap | Emo / Depressed / Apathetic | Lie flat 10s: +30 Sanity, but during those 10s you cannot move and a hit on you deals +10 damage. | 2 | 10s / 30s | 0 | Lovecraft, Ghost / A6 | Sanity drain, panic | Unique | Lying on the floor doing nothing is the recovery method, so the nap heals you and leaves you open at the same time. | new-beliefs-master L263 |
| D240 | Torn Journal Page ("Nothing Matters") | Emo / Depressed / Apathetic | Read it: clear one fear/curse and +20 Sanity. | 1 | Instant / — | 0 | Demon, Ghost / A6 | Curse, fear | Unique | You wrote "nothing matters" yourself, so reading it back is the one pep talk you actually believe. | new-beliefs-master L264 |

Row notes (A4): D231 stacks with the Numb passive on its face (−50% hood + −50% Numb) — whether they stack, overlap, or the hood IS the
passive expressed as an item is NOT stated in the source — see Open Question OQ-09. D237 has no cooldown stated in the source; "—" is copied,
not filled. D240 has no cooldown stated in the source; "—" is copied, not filled.

### A5. Belief 25 — Stoner / Philosophy (D241–D250) — all L3 Belief 150% / 180% on match

Source: `new-beliefs-master-20261109.md` Belief 25 buff table, L336–L345. Level order Couch Philosopher → Wandering Seeker → Enlightened Sage
is USER-LOCKED (order locked; L2 +20% / L3 +30% DRAFT). Replacements (USER-LOCKED direction 2026-11-09): D243 Rolling Tray replaces the
Drunken Fist Stance Token, D245 Grinder replaces the Third Eye Token, D248 Bong replaces the Four-Leaf Clover Token — the old effects do not
exist in play and are NOT rowed here. The Wandering Sage's Staff D249 KEEPS its ward effect as a regular item; it is no longer the weapon —
the Skateboard is 25M (see Part B).

| D# | Item | Belief | Primary effect (ONE thing, plain words) | Uses (pre-affinity) | Duration / Cooldown (DRAFT) | Sanity cost (DRAFT) | Primary haunt / Genre / Archetype | Counter target | Reskin of / Canonical | Why the player already knows (1 sentence) | Source |
|---|---|---|---|---|---|---|---|---|---|---|---|
| D241 | Lucky Dice | Stoner / Philosophy | Luck — roll the dice: your next failed hit or dodge is rerolled once. | 2 | Instant / 30s | 10 | Any / A1 Powerful Roamer | A monster attack that would have hit you | Canonical Luck | Every laid-back gambler knows the dice turn when you stop gripping them. | new-beliefs-master L336 |
| D242 | Om Bead Bracelet | Stoner / Philosophy | Calm — chant om: +20 Sanity to yourself, fear effects end early. | 2 | Instant / 30s | 0 | Ghost Curse / A4 Possessor, A6 Ritual | Sanity drain, panic, possession whispers | Canonical Calm | Counting beads on an om is how you slow your own breathing down, so of course it steadies your mind. | new-beliefs-master L337 |
| D243 | Rolling Tray | Stoner / Philosophy | Roll — roll one on the tray: your next item use takes no time (instant use, no hold) and you gain +10 Sanity. | 2 | Instant / 30s | 0 | Any / A8 Race-Treasure | Slow item use in a chase, being caught mid-use | Canonical Prep | A tray is where the session gets rolled, so rolling on it to make your next use instant is the same preparation. | new-beliefs-master L338 |
| D244 | Flow State Incense | Stoner / Philosophy | Flow — light it: your movement makes no noise for 30s, the monster tracks your last-known position only. | 2 | 30s / 30s | 10 | Alien, Ghost Curse / A12 Hive Mind, A4 | Noise-hunting monster, hive sweep | Canonical Quiet | Smoke drifts and does not fight the air; going with the flow means not making a sound worth chasing. | new-beliefs-master L339 |
| D245 | Grinder | Stoner / Philosophy | Grind — grind it down: break one curse/affliction into dust, clear one curse from yourself. | 2 | Instant / 30s | 10 | Demon, Ghost / A6 Ritual | Curse, affliction | Canonical Cleanse | A grinder turns buds to dust, so grinding a curse down to dust is the same motion. | new-beliefs-master L340 |
| D246 | Munchies Snack Pack | Stoner / Philosophy | Feed — eat the snacks: +30 Health, and you cannot be panicked while eating (10s). | 2 | Instant / 20s | 0 | Zombies / A3 Swarm | Being worn down, panic in a wave | Canonical Heal | A fed seeker is a calm seeker — snacks are how you sit through a long night. | new-beliefs-master L341 |
| D247 | Cloud Nine Meditation Mat | Stoner / Philosophy | Sit — unroll the mat and sit: +20 Sanity over 20s, and taunts cannot move you while you sit. | 1 | 20s / 30s | 0 | Demon / A1, A6 | Taunts, sanity drain while hiding | Canonical Sit | Sitting down in the middle of everything and refusing to be rushed is the whole practice. | new-beliefs-master L342 |
| D248 | Bong | Stoner / Philosophy | Rip — take a hit: +30 Sanity, fear effects end. | 2 | Instant / 20s | 0 | Ghost Curse / A4 Possessor, A6 Ritual | Panic, sanity drain, fear | Canonical Calm | One hit and the smoke clears your head — the fear goes with it, and the room gets quiet again. | new-beliefs-master L343 |
| D249 | Wandering Sage's Staff | Stoner / Philosophy | Ward the path — plant the staff at a door anchor: the monster cannot pass that door for 30s. | 2 | 30s / 30s | 10 | Historical, Monster / A5 Curse, A8 Race | Roamer at a door, golem charge lane | Canonical Ward | A sage's staff marks where he stands, and the road respects the mark. | new-beliefs-master L344 |
| D250 | Chill Vibes Lantern | Stoner / Philosophy | Calm light — hold it up: endless light for 30s that also slows sanity drain by half while lit. | 2 | 30s / 20s | 10 | Ghost Curse, Lovecraft / A6, A11 | Darkness, sanity drain in the dark | Canonical Light | Warm light does not fight the dark, it makes the dark feel less scary — that is the point. | new-beliefs-master L345 |

Row notes (A5): D241 is ALSO the proposed 25P thrown-dice projectile (PROPOSED, user to lock — see Part B, 25P). Its buff-table row above is the
luck/reroll item effect from the source; the thrown-weapon use is a second use, same pattern as D24 Crescent Lantern / D75 Prayer Flag
(both uses USER-LOCKED §3E in the D01–D200 table). D242 "fear effects end early" has no duration stated in the source — copied as-is, do not
fill. D250 "endless light for 30s" is the source's own wording (endless within the 30s window) — copied verbatim, not harmonised with the
D03/D65 endless-light rows.

### A6. Belief 26 — Single Parent (D251–D260) — all L3 Belief 150% / 180% on match

Source: `new-beliefs-master-20261109.md` Belief 26 buff table, L416–L425. Level order New Solo Parent → Holding It Together → Unstoppable is
USER-LOCKED (order locked; L2 +20% / L3 +30% DRAFT). Belief passive (DRAFT, source): **Doing the Job of Two** — +1 equipment slot always,
and once per haunt use any consumable item a second time for free. The passive is belief-level, NOT per-item — the rows below are copied
verbatim and are NOT adjusted for it. Q26 phrase "Go to your room!" and effect SEND are USER-LOCKED 2026-11-10 (catchphrases master).

| D# | Item | Belief | Primary effect (ONE thing, plain words) | Uses (pre-affinity) | Duration / Cooldown (DRAFT) | Sanity cost (DRAFT) | Primary haunt / Genre / Archetype | Counter target | Reskin of / Canonical | Why the player already knows (1 sentence) | Source |
|---|---|---|---|---|---|---|---|---|---|---|---|
| D251 | Diaper Bag | Single Parent | Melee weapon (26M) — swing the bag, 20 damage. | 3 (+1/level) — PROPOSED, see row note | Instant / — | 0 (weapon) | Any roamer haunt / A1 | Roamers at your node | Unique (melee weapon) | A diaper bag is the heaviest thing a parent carries, so swinging it is the first weapon a solo parent reaches for. | new-beliefs-master L416 |
| D252 | Pepper Spray | Single Parent | Projectile weapon (26P) — spray, 10 damage + blind/stun 10s. | 3 (+1/level) — PROPOSED, see row note | 10s stun / 20s | 0 (weapon) | Any roamer haunt / A1, A2 | Roamers, chargers | Unique (projectile weapon) | Pepper spray is what you carry when you walk alone at night, so spraying the thing that follows you needs no explanation. | new-beliefs-master L417 |
| D253 | The Purse (Bottomless) | Single Parent | While held: +2 equipment slots, and pull any item you already own out instantly (no search time). | Held (passive) | While held / — | 0 | Any haunt / A8 | Blocked paths, missing tools | Slot family (Karen purse passive, scaled) | Every mom has produced the impossible thing from the purse, so a purse that makes room for two more impossible things is the same magic. | new-beliefs-master L418 |
| D254 | Color-Coded Family Calendar | Single Parent | Reveal the monster's next node and patrol path for 20s. | 2 | 20s reveal / 20s | 0 | Slasher / A2 | Roamer patrol, ambush | Reveal family (shared with D81/D126) | A parent knows everyone's schedule, so a calendar that tells you the monster's schedule is the same skill. | new-beliefs-master L419 |
| D255 | Snack Pack (Goldfish & Granola Bars) | Single Parent | Feed yourself or a teammate: +20 Health +10 Sanity. | 2 | Instant / 20s | 0 | Any haunt / A8 | Panic, low Health | Heal family | A snack pack is how a parent fixes a bad afternoon, so a snack that fixes a bad haunt is the same fix. | new-beliefs-master L420 |
| D256 | Key Ring (Every Key You've Ever Owned) | Single Parent | Unlock one locked door anchor free, no key item needed. | 2 | Instant / 20s | 0 | Any haunt / A8 | Locked doors | Unlock family (shared with D58/D29) | A parent's key ring has the key to everything, so a ring that opens a locked haunted door is the same ring. | new-beliefs-master L421 |
| D257 | The Group Chat Phone | Single Parent | Check the chat: expose one fake view/noise as fake, OR get one true clue from the Director. | 2 | Instant / 20s | 0 | Ghost Curse / A4, A7 | Fakes, lures, false clues | Reveal family (truth-ask, shared with D141/D126) | A parent checks the group chat before believing anything, so a phone that checks the ghost's lies is the same habit. | new-beliefs-master L422 |
| D258 | The Thermos (Coffee, Still Warm) | Single Parent | Drink: +20 Sanity and ignore the next sanity drain. | 2 | 30s shield / 20s | 10 | Lovecraft, Ghost / A6 | Sanity drain | Calm family | Coffee is how a parent survives the night shift of parenting, so a thermos that survives a sanity drain is the same fuel. | new-beliefs-master L423 |
| D259 | Duct Tape Roll | Single Parent | Seal one door anchor shut for 30s (barricade-lite, monster cannot enter through it). | 2 | 30s / 20s | 0 | Zombies / A3 | Roamer entry, thresholds | Ward family (shared with D61/D81) | Duct tape fixes everything in a parent's house, so tape that holds a haunted door shut is the same fix. | new-beliefs-master L424 |
| D260 | The Lullaby (Sung Off-Key) | Single Parent | Sing: the monster pauses 10s and the room gains +10 Sanity. | 2 | 10s pause / 30s | 10 | Ghost Curse / A4, A6 | Chase, roamers | Calm family | A lullaby is how a parent stops the crying at 2am, so a lullaby that stops the monster is the same song. | new-beliefs-master L425 |

Row notes (A6 — CHECK FIRST AT FOLD): D251/D252 — the source's Uses column states **"20 swings"** (D251) and **"10 sprays"** (D252).
Under the USER-LOCKED uses-mismatch lock those are DURABILITY values, not buff-table uses. This file proposes buff-table uses **3 (+1/level)**
(the locked standard for items without a stated uses value) and carries 20 swings / 10 sprays as durability in the Part B weapons rows.
If the folder prefers the source's literal values in the buff table, the uses-mismatch lock itself must be re-opened — do not silently fold
"20 swings" into the Uses column. D253 (+2 slots while held) stacks on its face with the belief passive (+1 slot always) and with D230's
+1 slot — whether slot bonuses stack is NOT stated in any source — see Open Question OQ-10.

### A7. Thin-genre items (D261–D286) — MIXED tiers, per item (C-14 level rule, RESOLVED 2026-11-10)

Source: `thin-genre-new-items-20261110.md` §1 (L41–L49), §2 (L57–L64), §3 (L72–L76), §4 (L84–L87). Status in source: DRAFT, NOT folded into
any master. Tiers are copied verbatim from the source's Tier column — L1 Basic 100% (folk, no belief/myth owner), L2 Mythology 130%
(ancient myth, no living-belief owner), L3 Belief 150% / 180% on match (belief-owned). The source's "Haunt(s) it serves" column uses
haunt IDs (H6-A … H10-3); the buff table's haunt column uses genre + archetype, so each row below gives **genre / haunt ID(s)** and the
archetype is marked NOT ASSIGNED where the source assigns none — do not invent archetypes at fold. "Belief" copies the source's Belief column
verbatim, including "— (folk)" / "— (Greek myth)" entries.

#### A7a. Robots Future — D261–D269

| D# | Item | Belief | Primary effect (ONE thing, plain words) | Uses (pre-affinity) | Duration / Cooldown (DRAFT) | Sanity cost (DRAFT) | Primary haunt / Genre / Archetype | Counter target | Reskin of / Canonical | Why the player already knows (1 sentence) | Source |
|---|---|---|---|---|---|---|---|---|---|---|---|
| D261 | Golem Emet Scroll | Jewish | Command-word shutdown: hold the scroll up and wipe the word off a machine's forehead / core — one drone or mech shuts down for 10s. In H10-3, used on the stunned mech's glowing core, it counts as the win step of removing the core word. NOT a spirit banish (banish does not work on machines — H10-1 rule). **Tier: L3 Belief 150% / 180% on match.** | 3 | 10s shutdown / 20s | 10 | Robots Future / H10-1, H10-3; also H7-3 (Talos guardian) / Archetype NOT ASSIGNED in source | Drone or mech in view; Talos guardian (H7-3) | Unique | Everyone knows the golem wakes when EMET (truth) is written on its forehead and stops when the word is wiped away — so wiping the word off a machine stops the machine. | thin-genre L41 |
| D262 | Hephaestus Hammer | — (Greek myth) | Smash: swing the smith-god's hammer at one drone or mech in view — 20 damage. A hit on Talos's ankle pin deals double (40) under the haunt's weak-point rule. **Tier: L2 Mythology 130%.** | 3 | Instant / 20s | 0 (weapon) | Robots Future / H10-1, H10-3 / Archetype NOT ASSIGNED in source | Drone or mech in view; Talos ankle pin (double) | Unique — rated v2 sketched a REPAIR effect for this name (source Open Lock 5); this file uses the 20-damage smash — pick one at lock | Hephaestus forged the gods' machines and weapons, so his hammer is the tool that breaks a machine. | thin-genre L42 |
| D263 | Talos Bronze Nail | — (Greek myth) | Pull the pin: the Talos android's single ankle vein opens — Talos cannot charge for 10s and takes 10 damage as ichor leaks. **Tier: L2 Mythology 130%.** | 1 — one nail, one Talos | 10s slow / — | 10 | Robots Future / H10-1 (the ankle pin IS the haunt's weak point), H7-3 (Talos guardian) / Archetype NOT ASSIGNED in source | Talos android / Talos guardian | Unique — the item IS the monster's weak point, not the monster as a pocket item (source Open Lock 4, user to confirm) | Talos had one vein sealed by a single bronze nail, so pulling the nail is how you stop the bronze giant. | thin-genre L43 |
| D264 | Archimedes Mirror | — (Greek myth) | Dazzle: focus the sun into a drone's camera eye — the drone is blinded, cannot move or target for 10s. Light, NOT fire: fire-based counters do not work on metal (H10-1 rule). **Tier: L2 Mythology 130%.** | 3 | 10s blind / 20s | 10 | Robots Future / H10-1, H10-3 / Archetype NOT ASSIGNED in source | Drone camera eye | Unique | Everyone knows the story of Archimedes burning ships with mirrors — here the mirror dazzles the machine's eye instead of burning it, because metal does not burn. | thin-genre L44 |
| D265 | Astrolabe | Muslim | Reveal: the ancient computer points to the machine's heart — show the core's node in AR for 10s. **Tier: L3 Belief 150% / 180% on match.** | 3 | 10s reveal / 10s | 10 | Robots Future / H10-3 (finds the core to defuse), H10-1 / Archetype NOT ASSIGNED in source | Hidden machine core | Unique | The astrolabe is the famous medieval computer that finds stars and directions, so it finds the one thing you need: the core. | thin-genre L45 |
| D266 | Geiger Counter | Atheism / Science | Test: hold it up at a machine in view — the clicks tell the whole group whether it is real or a Mimic fake. **Tier: L3 Belief 150% / 180% on match.** | 3 | Instant / 10s | 10 | Robots Future / H10-2 (the Mimic haunt — real vs fake) / Archetype NOT ASSIGNED in source | Mimic fake machine | Unique | Everyone knows a Geiger counter clicks near radiation, so a counter that clicks differently at a fake machine is the same test. | thin-genre L46 |
| D267 | Circuit Breaker | Atheism / Science | Cut power to one room: every drone in that room freezes for 10s. **Tier: L3 Belief 150% / 180% on match.** | 3 | 10s freeze / 20s | 10 | Robots Future / H10-1, H10-3 / Archetype NOT ASSIGNED in source | Drones in one room | Unique | Everyone has flipped a breaker and watched a whole room go dead, so flipping one freezes every machine in the room. | thin-genre L47 |
| D268 | Faraday Cage Token | Atheism / Science | Ward: stand inside the cage for one phase — drones cannot sense you. **Tier: L3 Belief 150% / 180% on match.** | 3 | 1 phase / 10s | 0 (worn gear) | Robots Future / H10-1, H10-2, H10-3 / Archetype NOT ASSIGNED in source | Signal-hunting drones | Unique | A Faraday cage blocks signals — everyone knows a metal cage stops radios and phones — so standing in one makes you invisible to machines that hunt by signal. | thin-genre L48 |
| D269 | Hourglass of Chronos | — (Greek myth) | Freeze the countdown: the haunt's timer stops for 10s. **Tier: L2 Mythology 130%.** | 1 — stopping time once per haunt is the whole point | 10s / once per haunt | 20 | Robots Future / H10-3 (the Countdown haunt), H10-1 / Archetype NOT ASSIGNED in source | The haunt countdown timer | Unique | Chronos is time itself and the hourglass is time running out, so turning it over buys the group ten more seconds. | thin-genre L49 |

Row notes (A7a): D266 — H10-2 is PROVISIONAL (premise unverified, source Open Lock 6); if H10-2 is rewritten, D266 needs a new home
(nearest fit in source: testing any Director fake, same job as Chemtrail Sample D158). D263/D269/D271/D272/D285 base uses 1 — whether the
+1/level affinity ladder applies to single-use items is OPEN in the source (thin-genre Open Lock 7); this file copies base uses 1 and does
NOT apply the ladder in the row — see Open Question OQ-11.

#### A7b. Vampire / Werewolves — D270–D277

| D# | Item | Belief | Primary effect (ONE thing, plain words) | Uses (pre-affinity) | Duration / Cooldown (DRAFT) | Sanity cost (DRAFT) | Primary haunt / Genre / Archetype | Counter target | Reskin of / Canonical | Why the player already knows (1 sentence) | Source |
|---|---|---|---|---|---|---|---|---|---|---|---|
| D270 | Garlic Braid | — (folk) | Ward: hang the braid on a door or wear it — a vampire cannot enter that room, or bite the wearer, for one phase. **Tier: L1 Basic 100%.** | 3 | 1 phase / 10s | 10 | Vampire / Werewolves / H6-A, H6-B / Archetype NOT ASSIGNED in source | Vampire at a door / biting the wearer | Unique | Garlic keeps vampires away — the oldest vampire rule there is, in every Dracula film. | thin-genre L57 |
| D271 | Wooden Stake | — (folk) | Weapon: drive the stake into a vampire in view — 30 damage. **Tier: L1 Basic 100%.** | 1 — one stake, consumed on use | Instant / — | 0 (weapon) | Vampire / Werewolves / H6-A, H6-B / Archetype NOT ASSIGNED in source | Vampire in view | Unique | A stake through the heart is how you kill a vampire — no explanation has ever been needed. | thin-genre L58 |
| D272 | Silver Bullet | — (folk) | Silver-stun: hit the werewolf — it is stunned for 10s and takes 10 damage. Feeds the H6-C restraint win directly (silver-stun, then hold). **Tier: L1 Basic 100%.** | 1 — one bullet, consumed on use | 10s stun / — | 0 (weapon) | Vampire / Werewolves / H6-C (the win names silver-stun) / Archetype NOT ASSIGNED in source | Werewolf (Lycaon / Fenrir) | Unique | Silver kills werewolves — the Lone Ranger's silver bullet is the version everyone knows. | thin-genre L59 |
| D273 | Wolfsbane Sprig | — (folk) | Throw at a werewolf: 20 damage and it flees one node. **Tier: L1 Basic 100%.** | 3 | Instant / 20s | 10 | Vampire / Werewolves / H6-C / Archetype NOT ASSIGNED in source | Werewolf | Unique | Wolfsbane is the poisonous flower of werewolf films — throw it and the wolf runs. | thin-genre L60 |
| D274 | Helios Sun Disk | — (Greek myth) | Flash of sunlight: a vampire in view takes 20 damage and flees one node. Dawn in your hand — feeds "survive to dawn" (H6-A) and the light win (H6-B). **Tier: L2 Mythology 130%.** | 3 | Instant / 20s | 10 | Vampire / Werewolves / H6-A, H6-B / Archetype NOT ASSIGNED in source | Vampire in view | Unique | Helios drives the sun across the sky and sunlight kills vampires, so a disk of sunlight is dawn you can hold. | thin-genre L61 |
| D275 | Gleipnir Chain | — (Norse myth) | Bind: the chain that held Fenrir — bind the werewolf still for 10s so teammates can hold / restrain it (feeds the H6-C restraint win). **Tier: L2 Mythology 130%.** | 3 | 10s bind / 20s | 10 | Vampire / Werewolves / H6-C (Fenrir IS the H6-C monster) / Archetype NOT ASSIGNED in source | Werewolf (Fenrir) | Unique — same chain as the rated-v2 Fenrir mechanic where a teammate cuts it to free a dragged player (source Open Lock 5); both can coexist, user to confirm | Gleipnir is the impossible chain that bound the great wolf Fenrir, so it is the chain that holds a werewolf. | thin-genre L62 |
| D276 | Rooster Crow Token | — (folk) | Crow: the dawn call — the bat-vampire flees one node and all vampires back off for 10s. **Tier: L1 Basic 100%.** | 3 | 10s / 20s | 10 | Vampire / Werewolves / H6-B (Camazotz flees the dawn), H6-A / Archetype NOT ASSIGNED in source | Bat-vampire (Camazotz); all vampires | Unique | A rooster crows at dawn and vampires flee the dawn — the oldest "morning is coming" signal there is. | thin-genre L63 |
| D277 | Spilled Seeds Pouch | — (folk) | Scatter: a vampire must stop and count every seed — frozen for 10s. **Tier: L1 Basic 100%.** | 3 | 10s freeze / 20s | 10 | Vampire / Werewolves / H6-A (Dracula's counting compulsion) / Archetype NOT ASSIGNED in source | Vampire (Dracula) | Unique | Vampires are cursed to count spilled grain — the folklore behind the Count counting everything — so scattering seeds stops one cold. | thin-genre L64 |

#### A7c. Fantasy Magic — D278–D282

| D# | Item | Belief | Primary effect (ONE thing, plain words) | Uses (pre-affinity) | Duration / Cooldown (DRAFT) | Sanity cost (DRAFT) | Primary haunt / Genre / Archetype | Counter target | Reskin of / Canonical | Why the player already knows (1 sentence) | Source |
|---|---|---|---|---|---|---|---|---|---|---|---|
| D278 | Cold Iron Nail | — (folk) | Touch a fairy or changeling with cold iron: 20 damage and its true form shows for 10s. **Tier: L1 Basic 100%.** | 3 | Instant + 10s reveal / 20s | 10 | Fantasy Magic / H9-2 (the Sidhe), H9-3 / Archetype NOT ASSIGNED in source | Fairy / changeling | Unique — the haunt file already names cold iron as the counter via Kara D31 / Kirpan D32; this is the dedicated cold-iron item | Cold iron burns fairies — the rule every fairy tale runs on. | thin-genre L72 |
| D279 | Salt Circle | — (folk) | Ward: pour a salt circle at a door — a fairy or wizard cannot cross it for one phase. **Tier: L1 Basic 100%.** | 3 | 1 phase / 10s | 10 | Fantasy Magic / H9-2 (holds the fairy queen out), H9-1 / Archetype NOT ASSIGNED in source | Fairy / wizard at a door | Unique — NOT the M-01 salt rule: the source does not state a salt-rule interaction; see Open Question OQ-12 | A ring of salt keeps evil out — the protection circle in every ghost and witch story. | thin-genre L73 |
| D280 | Glass Slipper | — (folk) | Reveal: the slipper only fits the true player — try it on a suspected changeling; if it does not fit, the changeling is exposed to the whole group for 10s. A second, independent changeling test beside Bagua Mirror D81 (the mirror test). **Tier: L1 Basic 100%.** | 3 | 10s reveal / 20s | 10 | Fantasy Magic / H9-2 (Hidden Traitor changeling) / Archetype NOT ASSIGNED in source | Suspected changeling | Unique — second changeling test beside D81, not a reskin of it | The glass slipper only fits Cinderella — so a slipper that only fits the real player is the test for a fake one. | thin-genre L74 |
| D281 | Goat Bell | — (folk) | Lure: ring the bell — the bridge troll comes looking for goats and leaves your node for one phase. **Tier: L1 Basic 100%.** | 3 | 1 phase / 20s | 10 | Fantasy Magic / H9-3 (the bridge troll) / Archetype NOT ASSIGNED in source | Bridge troll (Jotunn) | Unique — distinct from Goat Horn D116 (horn blast that pulls any roamer); different sound, different fiction (source Open Lock 8, user to confirm both are needed) | The Three Billy Goats Gruff trip-trap over the troll's bridge — ring the goats' bell and the troll looks for goats, not you. | thin-genre L75 |
| D282 | Excalibur Token | — (Arthurian myth) | Cut: the sword that cuts any enchantment — 20 damage to a magical monster, or cut one spell / binding off a teammate. **Tier: L2 Mythology 130%.** | 3 | Instant / 20s | 0 (weapon) | Fantasy Magic / H9-1 (the dark wizard), H9-2 / Archetype NOT ASSIGNED in source | Magical monster; spell/binding on a teammate | Unique | Excalibur is the sword no enchantment can stand against, so it cuts spells as well as monsters. | thin-genre L76 |

#### A7d. Monster / Leviathan — D283–D286

| D# | Item | Belief | Primary effect (ONE thing, plain words) | Uses (pre-affinity) | Duration / Cooldown (DRAFT) | Sanity cost (DRAFT) | Primary haunt / Genre / Archetype | Counter target | Reskin of / Canonical | Why the player already knows (1 sentence) | Source |
|---|---|---|---|---|---|---|---|---|---|---|---|
| D283 | Harpoon | — (folk) | Weapon: throw the harpoon at a sea monster in view — 30 damage. Strike at the BASE of a tentacle (H7-2 rule — a tip cut regrows in 10s). **Tier: L1 Basic 100%.** | 2 — two harpoons, thrown weapon, limited stock | Instant / 20s | 0 (weapon) | Monster / Leviathan / H7-1, H7-2 / Archetype NOT ASSIGNED in source | Sea monster; Kraken tentacle base | Unique | A harpoon is what you throw at a sea monster — Moby Dick made it the image everyone has. | thin-genre L84 |
| D284 | Thor's Ox-Head Bait | — (Norse myth) | Lure: Thor fished for the World Serpent with an ox head — hang the bait at your anchor; the Leviathan comes to your node for one phase and leaves the floodgates alone. **Tier: L2 Mythology 130%.** | 3 | 1 phase / 20s | 10 | Monster / Leviathan / H7-1 (Jormungandr IS the World Serpent Thor fished for) / Archetype NOT ASSIGNED in source | Leviathan (Jormungandr) | Unique | Thor's fishing trip for the giant serpent is the most famous sea-monster story in Norse myth — bait it and it comes to you. | thin-genre L85 |
| D285 | Jonah's Prayer | Catholic / Jewish (shared scripture) | Survive: if the Leviathan grabs or swallows you, you are spat out unharmed once — no damage, no drag. **Tier: L3 Belief 150% / 180% on match.** No prayer text is written here or in any source — effect only. | 1 — one deliverance per haunt | Instant / once per haunt | 10 | Monster / Leviathan / H7-1 (swallowed by the great fish) / Archetype NOT ASSIGNED in source | Leviathan grab / swallow | Unique | Jonah spent three days in the whale and came out alive, so his prayer is the way out of being swallowed. | thin-genre L86 |
| D286 | Athena's Shuttle | — (Greek myth) | Unweave: the shuttle that beats Arachne's loom — cut one anchor-web free, or unweave one trap off a teammate. Serves the H7-3 win step (cut 3 anchor-webs) directly. **Tier: L2 Mythology 130%.** | 3 | Instant / 20s | 10 | Monster / Leviathan / H7-3 (Arachne's webs) / Archetype NOT ASSIGNED in source | Anchor-web; trap on a teammate | Unique | Athena beat Arachne at the loom, so her shuttle unweaves anything the spider wove. | thin-genre L87 |

Row notes (A7): whether the nine myth-anchored items (D262, D263, D264, D269, D274, D275, D282, D284, D286) stay D-numbers or move to
the E-lane (E31+) is OPEN in the source (thin-genre Open Lock 2) — the rows above keep their D-numbers as drafted; a move would renumber
the rows, not change the effects. D285's "180% on match" applies on a religion match per the source (Catholic/Jewish shared scripture) — which
side of the match counts is NOT stated; see Open Question OQ-13.

### A8. Weapon-gap items (D287–D289) + new projectiles (D290/D291) + Belief 22 weapons (D292/D293) — all L3 Belief 150% / 180% on match

- D287/D288 source: `weapon-gap-items-20261110.md` summary table + §§05P/06P/07M. **D287 and D288 are SUPERSEDED** (decisions log L202–L203;
  crafting spec §5.4) — their rows are kept here as history, the same way the D01–D200 table keeps DROPPED rows (D43, D49, D59, D60, D64,
  D80, D144, D148). Do NOT fold them as active items.
- D289 source: weapon-gap file §07M — **STANDS** unless the user says otherwise (decisions log L204; crafting spec §5.3).
- D290/D291 source: `item-combining-crafting-20261110.md` §5.1/§5.2 + §3A rows 05P/06P; decisions log L202–L203 (USER-LOCKED supersede).
  Only base damage 10 (DRAFT) and the combo are stated in the source — uses, cooldown, sanity, haunt, and counter below are PROPOSED
  from the matching pattern and marked as such.
- D292/D293 source: `new-beliefs-master-20261109.md` Belief 22 Weapons subsection, L127–L138 (USER-LOCKED 2026-11-10: user named both items;
  damage/uses DRAFT). Tiered values 10 → 15 / 18 are source-stated.

| D# | Item | Belief | Primary effect (ONE thing, plain words) | Uses (pre-affinity) | Duration / Cooldown (DRAFT) | Sanity cost (DRAFT) | Primary haunt / Genre / Archetype | Counter target | Reskin of / Canonical | Why the player already knows (1 sentence) | Source |
|---|---|---|---|---|---|---|---|---|---|---|---|
| D287 | Offering Plate — **SUPERSEDED by D290 Communion Wafers** | Mega Church | Throw the plate like a frisbee — 10 damage on a hit. The plate spins back to the thrower's hand in 10s (it is passed back down the pew, like every offering plate). Secondary (truth-test): a plate thrown at a fake / decoy monster passes straight through it — a fake has nothing to put in the plate — revealing the fake to the thrower for 10s. A real monster is hit, takes the damage, and the plate returns. | 3 | Return 10s / — (cooldown NOT stated in source) | NOT stated in source — PROPOSED 0 (weapon), following the D01–D200 weapon-row pattern | NOT ASSIGNED in source (weapon-gap file gives Strong vs fake/decoy monsters, Lovecraft fakes; Weak vs swarms, armored monsters) | Fake / decoy monster | Unique | Every service ends with the plate passed hand to hand down the pew — throwing the plate that always comes back is the collection itself. | weapon-gap §05P + summary table; SUPERSEDED per decisions L202, crafting §5.4 |
| D288 | Green Jell-O Mold — **SUPERSEDED by D291 Golden Tablets** | Mormon (Latter-day Saints) | Lob the wobbly green mold — 10 damage on a hit, and the gelatin SPLATS and sticks: the monster cannot charge for 10s (it is stuck in Jell-O). Secondary: a mold that lands on a teammate instead steadies them, +10 Sanity. (Contextual eat use +10 Sanity and "Half Mold" state change are in the source's multi-use block, NOT the primary effect — not rowed here.) | 3 | 10s no-charge / — (cooldown NOT stated in source) | NOT stated in source — PROPOSED 0 (weapon), following the D01–D200 weapon-row pattern | NOT ASSIGNED in source (weapon-gap file gives Strong vs chargers and roamers; Weak vs swarms) | Charging monster / roamer | Unique | Green Jell-O at every Mormon potluck and funeral — everyone knows it wobbles, sticks to the plate, and shows up wherever Mormons gather. | weapon-gap §06P + summary table; SUPERSEDED per decisions L203, crafting §5.4 |
| D289 | Maccabee Hammer | Jewish | Swing the hammer overhead — 20 damage in melee range (~1m). Secondary (rededication): a hit on a cursed anchor purifies it — clears the curse (the Maccabees cleansed and rededicated the Temple). Unlike Holy Water's splash, the hammer must strike the anchor in melee range. | 3 | Instant / — (cooldown NOT stated in source) | NOT stated in source — PROPOSED 0 (weapon), following the D01–D200 weapon-row pattern | NOT ASSIGNED in source (weapon-gap file gives Strong vs curse / desecration monsters — Demon, Ghost Curse — and cursed anchors; Weak vs fast / flying monsters) | Cursed anchor; Demon, Ghost Curse | Unique — near-miss, NOT a collision: Hephaestus Hammer D262 (thin-genre draft, Greek myth) is a different named hammer | Maccabee means "hammer" — Judah the Hammer retook the Temple at Hanukkah, so the hammer that takes a cursed room back is the Hanukkah story itself. | weapon-gap §07M + summary table; STANDS per decisions L204, crafting §5.3 |
| D290 | Communion Wafers | Mega Church | Throw communion wafers as projectiles — 10 damage (DRAFT, source). Combo (crafting §3A row 05P): + Offering Envelope D47 → Tithe Wafers, 200% same-sect — a wafer that hits a monster also buys a 20s ceasefire. | 3 (+1/level) — PROPOSED: the locked standard uses value; the source states no uses. Matches D287's 3 and every other belief projectile. | Instant / 10s — PROPOSED: matches the D209 Brick / D229 Avocado Pit thrown-item pattern (Instant / 10s). The source states no cooldown. | 0 (weapon) — PROPOSED: the D01–D200 weapon-row pattern (D12, D13, D20). The source states no sanity cost. | Any / A1 — PROPOSED: the D209 thrown-item pattern. The source assigns no haunt/archetype. | Roamer at range — PROPOSED, following the projectile pattern. | Unique — supersedes D287 Offering Plate (the wafer IS the disc the church hands out) | Everyone knows a communion wafer is a small flat disc you receive — throwing the disc is the obvious projectile. | crafting §5.1 + §3A row 05P; decisions L202 |
| D291 | Golden Tablets | Mormon (Latter-day Saints) | Throw the golden tablets as projectiles — 10 damage (DRAFT, source). The tablets are "really not gold and they're hollow" (user-locked satire, verbatim concept) — the player just throws them as projectiles. Combo (crafting §3A row 06P): + Family History Chart D54 → Tablets of the Record, 200% same-sect — a tablet that hits also reveals which rooms the monster has already visited. | 3 (+1/level) — PROPOSED: the locked standard uses value; the source states no uses. Matches D288's 3 and every other belief projectile. | Instant / 10s — PROPOSED: matches the D209 Brick / D229 Avocado Pit thrown-item pattern. The source states no cooldown. | 0 (weapon) — PROPOSED: the D01–D200 weapon-row pattern. The source states no sanity cost. | Any / A1 — PROPOSED: the D209 thrown-item pattern. The source assigns no haunt/archetype. | Roamer at range — PROPOSED, following the projectile pattern. | Unique — supersedes D288 Green Jell-O Mold | The joke is the claim (golden plates) against the object (hollow, not gold) — recorded as the user gave it. | crafting §5.2 + §3A row 06P; decisions L203 |
| D292 | Pocket Fentanyl | Homeless / Addict | Projectile — throw a pocketful of powder: shotgun spread across up to 3 monsters in the room in camera view (10 damage on the hit) + damage over time: 10 damage per tick, 3 ticks over 30s (10s per tick, ×10 rule). Total per target if all ticks land: 10 hit + 30 DoT = 40. Tiered (source-stated): 15 at L3, 18 on religious match. Spread and DoT mechanics USER-LOCKED; numbers DRAFT. Name reading: dictation said "Pocket Fent (nyal)" — read as Pocket Fentanyl; user can correct the name. | 3 (+1/level) | DoT 30s / 15s cooldown — DRAFT (source states DoT 30s; cooldown 15s mirrors D294's row, PROPOSED — see row note) | 10 — DRAFT (source: the D294 row carries 10; the Belief 22 weapons subsection states no sanity cost for D292 — this 10 mirrors D294, PROPOSED) | Any / A1 Powerful Roamer — PROPOSED haunt/archetype: the source assigns none; mirrors the D294 buff-table row (Any / A1 Powerful Roamer), which the source calls the same mechanics | Grouped monsters (up to 3 in camera view) | Unique — Pocket Fent mechanics; D294 Spicy Pocket Sand is the Sikh reskin of this item, not the other way round | You throw a pocketful of powder and it spreads like shot — and the dose keeps working after the hit. | new-beliefs-master L127–L136 |
| D293 | Used Needle | Homeless / Addict | Melee — stab forward, needle held like a knife (phone-forward punching motion; the knife rule: super small weapons follow the real hand). 10 damage, 10 stabs (the COM-34 Kitchen Knife dagger pattern). Special ability (DRAFT, proposed — the user named the item, not the ability): armor-piercing — the needle is so small and sharp it slips past armor and plate (the bat "bounces off plate"; the needle does not). Dagger-class YES per the multi-use spec's gesture test — chest key and lockpick uses; the lockpick use means inserting a used needle into a lock, which the user can cut. Tiered (source-stated): 15 at L3, 18 on religious match. | 3 (+1/level) | Instant / 10s — DRAFT (source states 10 stabs; cooldown 10s mirrors the D201/D209 melee pattern, PROPOSED) | 0 (weapon) — DRAFT (source states no sanity cost; 0 follows the weapon pattern) | Any / A1 Powerful Roamer — PROPOSED haunt/archetype: the source assigns none; mirrors the D294 buff-table row pattern for a Belief 22 weapon | Armored / plated monster (armor-piercing); grapple / lock / chest (dagger-class) | Unique — dagger-class (chest key + lockpick) | A needle is the sharpest thing you own and the smallest — it finds the gap in anything, even plate. | new-beliefs-master L127–L134 |

Row notes (A8): D292 — the source's Belief 22 weapons subsection states spread + DoT + damage + uses, but NO cooldown and NO sanity cost and NO
haunt/archetype. The 15s cooldown and 10 sanity in this row are PROPOSED by mirroring the D294 buff-table row (DoT 30s / 15s cooldown, sanity 10),
which the source itself describes as "acting like the Pocket Fent (D292)" — the mirror runs D292 → D294, so mirroring back is the source's own
logic, but the user still has to lock the two numbers. D293 — cooldown 10s and sanity 0 are PROPOSED the same way (D201/D209 melee pattern).
D287/D288 — the weapon-gap file states no cooldown and no sanity cost for any of the three gap items; D289's row carries the same two PROPOSED
fills. D290/D291 — five cells each are PROPOSED (uses, cooldown, sanity, haunt, counter); only damage 10 + the combo are source-stated.

---

## Part B — Weapons-master rows (15 rows: 12 new pairs + 3 replacements)

Format is the weapons master's own 11 columns (ID | Weapon | Type | Damage | Durability / Ammo | Range | Gesture | Effect + secondary |
Strong vs / Weak vs | Why a believer gets it instantly | Solo), plus a 12th **Source** column that is audit-only and NOT folded.
All rows are L3 Belief / Religious 150%, 180% on religion match (belief-owned weapons — no crime tie, per the USER-LOCKED level rule).
Tiered values shown where the source states them (10 → 15 / 18; 20 → 30 / 36; 30 → 45 / 54). No prayer texts. No prices (prices DEFERRED
in every source).

### B1. Belief 21 — Cartel / Hood Brotherhood (new section, after Belief 20)

| ID | Weapon | Type | Damage | Durability / Ammo | Range | Gesture | Effect + secondary | Strong vs / Weak vs | Why a believer gets it instantly | Solo | Source |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 21M | Heavy Block Chain (D201) | Melee | 20 | 20 swings — PROPOSED: the heavy-swung-melee pattern (Handcart Wheel D57, Singing Bowl D72, Lifting Belt D193 all 20 swings). The source states only "20 damage, 3 uses" (uses, not durability). | Arm's reach (~1m) | Fist grip, swing the chain in an arc | Strike deals 20. Secondary: the chain's weight holds a door — swung at a door anchor instead of a monster, it bars that door for 10s — PROPOSED, following the Border Wall Brick D175 two-job pattern (aim at monster = damage, aim at door = bar). The source states no secondary; user to lock or cut it. | Strong vs Roamer, returning killer (a chain stops what charges through a doorway). Weak vs swarms — one chain, one target; and vs armored monsters (a chain wraps, it does not cut plate) — PROPOSED, following the melee pattern. | A chain is swung, not pointed — you already know how it works the first time you hold it. | Yes — the swing works alone, and a barred door protects one player as well as five. | new-beliefs-master L48 + Belief 21 shop sketch; weapons-master §21 cross-ref ("20 damage, 3 uses") |
| 21P | The Block Glock (no D-number) | Projectile | 30 — DRAFT, user to lock (source) | 10 rounds — DRAFT, user to lock (source: automatic clip, 10 rounds) | Same room, in camera view, line of sight | Hold VERTICAL, aim through the camera, fire | Fire for 30 damage base. Tiered (source-stated): Religious 150% for a non-Hood player, 180% for a Hood player — the Hood's 180% gun. Automatic clip. A special silver-engraved Desert Eagle, shoots huge crazy bullets, affinity for the Hood religion. **USER-LOCKED concept 2026-11-10 (the gun itself); damage 30 and 10 rounds DRAFT. Level 3 belief gun, never crime-tied (USER-LOCKED 2026-11-10, confirmed).** No real brands, no real gang names. SUPERSEDED name: "Corner Piece" (20 damage, 10 shots) — replaced by The Block Glock. | Strong vs roamers/runners at range. Weak vs swarms and armored monsters (source-stated). | The block's gun is the block's argument at distance — hold it vertical, aim through the camera, fire. | Yes — the shot is your distance: fire, make space, move. | new-beliefs-master Belief 21 shop sketch + open lock 2; weapons-master §21 cross-ref; decisions log (Block Glock locked) |

### B2. Belief 22 — Homeless / Addict (new section)

| ID | Weapon | Type | Damage | Durability / Ammo | Range | Gesture | Effect + secondary | Strong vs / Weak vs | Why a believer gets it instantly | Solo | Source |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 22M | Used Needle (D293) | Melee | 10 (tiered 15 / 18 — source-stated) | 10 stabs — DRAFT (source: "10 damage, 10 stabs (the COM-34 Kitchen Knife dagger pattern)") | Arm's reach (~1m) — PROPOSED: the melee pattern; the source states only the stab gesture | Stab forward — phone-forward punching motion, needle held like a knife | Stab deals 10. Special ability (DRAFT, proposed — the user named the item, not the ability): armor-piercing — slips past armor and plate. Dagger-class YES: chest key + lockpick (the lockpick use means inserting a used needle into a lock, which the user can cut). Universal throw (2s stun, even spent) + pawn per the multi-use formula (source-stated). | Strong vs armored / plated monsters (the needle finds the gap). Weak vs swarms — one needle, one target — PROPOSED, following the melee pattern. | A needle is the sharpest thing you own and the smallest — it finds the gap in anything, even plate. | Yes — the stab and the armor-piercing work alone. | new-beliefs-master L127–L134 |
| 22P | Pocket Fentanyl (D292) | Projectile | 10 (tiered 15 / 18 — source-stated) | 3 uses +1/level — DRAFT (source: uses only; no durability stated). Follows the D294 04P precedent, where the Durability column carries "3 uses +1/level" for a powder throw. Whether uses or durability governs is the weapons-master open lock 2 / weapon-gap OQ-01 — see Open Question OQ-01. | Same room, in camera view | Throw — fist forward, phone-forward throwing motion | Throw a pocketful of powder: shotgun spread across up to 3 monsters in the room in camera view (10 damage on the hit) + DoT 10/tick, 3 ticks over 30s (40 total per target). Spread and DoT mechanics USER-LOCKED; numbers DRAFT. Universal throw (2s stun, even spent) + pawn per the multi-use formula (source-stated). No state change defined (source). | Strong vs grouped monsters (spread hits up to 3) and anything that keeps fighting after the hit (DoT). Weak vs single armored monsters — powder does not crack plate — PROPOSED, following the D294 04P row. | You throw a pocketful of powder and it spreads like shot — and the dose keeps working after the hit. | Yes — the spread and the DoT work solo. | new-beliefs-master L127–L136 |

### B3. Belief 23 — Vegan (new section)

| ID | Weapon | Type | Damage | Durability / Ammo | Range | Gesture | Effect + secondary | Strong vs / Weak vs | Why a believer gets it instantly | Solo | Source |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 23M | Seitan Steak (D224) | Melee | 20 | 20 swings — PROPOSED: the heavy-swung-melee pattern (Handcart Wheel, Singing Bowl, Lifting Belt all 20). The source states only "20 damage" + uses 3. | Arm's reach (~1m) | Fist grip, swing the steak like a club | Swing deals 20. Secondary: none stated in the source — no secondary is invented here. | Strong vs Demon, roamer — PROPOSED, following the buff row (Demon / A1; Demon Lord, roamer). Weak vs armored monsters — PROPOSED, following the melee pattern (a steak does not cut plate). | Seitan is the heavy vegan cut you slice like a steak, so swinging it like a club needs no explanation. | Yes — the swing works alone. | new-beliefs-master L195 + Belief 23 shop sketch |
| 23P | Avocado Pit (D229) | Projectile | 10 | 10 throws — PROPOSED: the non-returning projectile pattern (Sadaqah Coin 10 tosses, Storm Lightning 10 bolts, PR Plate 10 throws). The source states only "10 damage" + uses 3. The pit does not return in any source — return is OPEN, not assumed. | 2 nodes | Fist forward, throw | Throw deals 10 and knocks the monster back one node. | Strong vs big roamer, charge (knockback breaks a charge) — PROPOSED, following the buff row (Monster / Leviathan / A1; big roamer, charge). Weak vs swarms — one pit, one target — PROPOSED, following the projectile pattern. | Every vegan has held an avocado pit and thought about how solid it is — throwing it is throwing the hardest thing in the fruit bowl. | Yes — knockback is your escape alone. | new-beliefs-master L200 + Belief 23 shop sketch |

### B4. Belief 24 — Emo / Depressed / Apathetic (new section)

| ID | Weapon | Type | Damage | Durability / Ammo | Range | Gesture | Effect + secondary | Strong vs / Weak vs | Why a believer gets it instantly | Solo | Source |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 24M | The Long Sigh (D236) | Melee | 10 | 3 uses +1/level — PROPOSED: follows the D294 04P precedent (Durability column carries uses for a non-physical weapon). A sigh has no swing count in any source; inventing "10 exhales" would be a new number with no pattern behind it, so the uses value is carried instead. Whether uses or durability governs is open lock 2 — see Open Question OQ-01. | Same room, in camera view — PROPOSED: the sigh pushes a monster at your node; no range is stated in the source | Exhale — long sigh, phone held forward — PROPOSED gesture: the source states no gesture; the phone-forward exhale follows the D236 "push one monster back" effect, not a swing | Exhale: push one monster back one node, 10 damage. Secondary: none stated in the source — no secondary is invented here. | Strong vs roamer at your node — PROPOSED, following the buff row (Any roamer haunt / A1). Weak vs swarms — one sigh, one target — PROPOSED, following the pattern. | The sigh is the only effort you can be bothered to make, and somehow it is enough to shove the thing back. | Yes — the push-back is the solo player's space. | new-beliefs-master L260 + Belief 24 shop sketch (Weapon, melee) |
| 24P | Thrown Dead Phone (PROPOSED item — no D-number) | Projectile | 10 — PROPOSED: the belief-projectile pattern (all belief projectiles are 10 except Rama 20 / Rocket 30 / Serpent 20). The source states "10 damage" for the Thrown Dead Phone in the Belief 24 shop sketch — this 10 IS source-stated; only the weapons-row framing is proposed. | Returns to your hand after 10s (2 uses base) — source-stated: "10 damage, 2 uses, returns to your hand after 10s (it was dead anyway, so the throw is free)". Follows the Arrow of Rama 02P precedent (returns; uses carried alongside). | 2 nodes — PROPOSED: the projectile pattern; the source states no range | Fist forward, throw the dead phone | Throw deals 10; the phone returns to your hand after 10s. Secondary: none stated in the source. Alternative sound instrument flagged in source (Flat Kazoo vs Detuned Guitar) does not affect this row. | Strong vs roamer at range — PROPOSED, following the projectile pattern. Weak vs swarms — PROPOSED, following the pattern. | It is already broken, so you lose nothing — throwing your dead phone costs you nothing and buys you distance. | Yes — the throw and the return work alone. | new-beliefs-master Belief 24 shop sketch (Weapon, projectile) |

### B5. Belief 25 — Stoner / Philosophy (new section)

| ID | Weapon | Type | Damage | Durability / Ammo | Range | Gesture | Effect + secondary | Strong vs / Weak vs | Why a believer gets it instantly | Solo | Source |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 25M | Skateboard (no D-number) | Melee | 20 | 20 swings — DRAFT (source-stated) | Arm's reach (~1m) — PROPOSED: the melee pattern; the source states only the vertical swing | Swing the board VERTICAL | Swing deals 20. Secondary (source-stated): knockback one node on a crit (board to the shins). **USER-LOCKED 2026-11-09 (the skateboard as melee).** The Wandering Sage's Staff D249 KEEPS its buff-table ward effect as a regular item — it is no longer the weapon. | Strong vs roamers (board to the shins, knockback one node on a crit). Weak vs armored / big monsters (source-stated). | A skateboard is the thing under your feet — swing it vertical and it is a board to the shins. | Yes — the knockback is your escape: swing, shove it back a node, walk away. | new-beliefs-master Belief 25 shop sketch; weapons-master §25 cross-ref |
| 25P | Lucky Dice, thrown (D241) — PROPOSED, user to lock | Projectile | 10 — PROPOSED: the belief-projectile pattern. The source states NO thrown-dice damage; the dice's stated effect is the luck reroll (Part A, D241). Do not fold the 10 without the user's lock on dice-as-projectile. | 10 throws — PROPOSED: the non-returning projectile pattern. Whether the dice return to the hand is NOT stated in any source — OPEN, not assumed. | 2 nodes — PROPOSED: the projectile pattern; the source states no range | Fist forward, throw the dice | Thrown dice deal 10 — PROPOSED. The luck/reroll effect (Part A, D241) is the item's primary use; the throw is the proposed projectile use. A separate thrown item may be proposed instead — the source leaves this open. | Strong vs roamer at range — PROPOSED, following the projectile pattern. Weak vs swarms — PROPOSED, following the pattern. | The dice turn when you stop gripping them — throw them and let luck decide where they land. | Yes — the throw works alone. | new-beliefs-master Belief 25 shop sketch ("Lucky Dice D241 (thrown) — PROPOSED, user to lock"); weapons-master §25 cross-ref |

### B6. Belief 26 — Single Parent (new section)

| ID | Weapon | Type | Damage | Durability / Ammo | Range | Gesture | Effect + secondary | Strong vs / Weak vs | Why a believer gets it instantly | Solo | Source |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 26M | Diaper Bag (D251) | Melee | 20 | 20 swings — source-stated (new-beliefs-master L416 "20 swings"; Belief 26 shop sketch "20 damage, 20 swings") | Arm's reach (~1m) — PROPOSED: the melee pattern; the source states only the swing | Fist grip, swing the bag | Swing the bag: 20 damage. Secondary: none stated in the source — no secondary is invented here. | Strong vs roamers at your node — PROPOSED, following the buff row (Any roamer haunt / A1). Weak vs armored monsters — PROPOSED, following the melee pattern. | A diaper bag is the heaviest thing a parent carries, so swinging it is the first weapon a solo parent reaches for. | Yes — the swing works alone. | new-beliefs-master L416 + L443; weapons-master §26 cross-ref |
| 26P | Pepper Spray (D252) | Projectile | 10 | 10 sprays — source-stated (new-beliefs-master L417 "10 sprays"; Belief 26 shop sketch "10 damage + blind/stun 10s, 10 sprays") | Same room, in camera view — PROPOSED: the projectile pattern; the source states no range | Fist forward, spray | Spray: 10 damage + blind/stun 10s. Moved here from the old Mom profession pair (was MOM-P, SUPERSEDED 2026-11-09): the pepper spray belongs to the Single Parent sect now, not to the Karen profession. Karen does NOT get a weapon set. | Strong vs roamers, chargers (blind stops a charge) — PROPOSED, following the buff row (Any roamer haunt / A1, A2). Weak vs swarms — one spray, one target — PROPOSED, following the projectile pattern. | Pepper spray is what you carry when you walk alone at night, so spraying the thing that follows you needs no explanation. | Yes — the blind is your escape alone. | new-beliefs-master L417 + L444; weapons-master §26 cross-ref |

### B7. Replacements for the REMOVED rows 05P / 06P / 07M (beliefs 05–07 — REPLACE in place, do not append)

| ID | Weapon | Type | Damage | Durability / Ammo | Range | Gesture | Effect + secondary | Strong vs / Weak vs | Why a believer gets it instantly | Solo | Source |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 05P | Communion Wafers (D290) — REPLACES the REMOVED Coffee Cup Throw row | Projectile | 10 — DRAFT (source) | 10 throws — PROPOSED: the non-returning projectile pattern (Sadaqah Coin 10 tosses, PR Plate 10 throws). The source states no durability; the weapons-master open lock 2 (uses vs durability) governs — see Open Question OQ-01. Buff-table uses proposed as 3 (+1/level) in Part A. | 2 nodes — PROPOSED: the projectile pattern; the source states no range | Fist forward, throw the wafers (flat discus throw — the D287 plate gesture, kept: the wafer IS the disc the church hands out) | Throw the wafers: 10 damage. Combo (crafting §3A row 05P): + Offering Envelope D47 → Tithe Wafers, 200% same-sect — a wafer that hits a monster also buys a 20s ceasefire. **SUPERSEDES D287 Offering Plate (decisions log L202).** | Strong vs roamer at range — PROPOSED, following the projectile pattern. Weak vs swarms — PROPOSED, following the pattern. | Everyone knows a communion wafer is a small flat disc you receive — throwing the disc is the obvious projectile. | Yes — the throw works alone. | crafting §5.1 + §3A row 05P; decisions L202 |
| 06P | Golden Tablets (D291) — REPLACES the REMOVED Deseret Honey Jar row | Projectile | 10 — DRAFT (source) | 10 throws — PROPOSED: the non-returning projectile pattern. The source states no durability; open lock 2 governs — see Open Question OQ-01. Buff-table uses proposed as 3 (+1/level) in Part A. | 2 nodes — PROPOSED: the projectile pattern; the source states no range | Fist forward, throw the tablets (underhand toss — the D288 mold gesture, kept) | Throw the tablets: 10 damage. The tablets are "really not gold and they're hollow" (user-locked satire, verbatim concept). Combo (crafting §3A row 06P): + Family History Chart D54 → Tablets of the Record, 200% same-sect — a tablet that hits also reveals which rooms the monster has already visited. **SUPERSEDES D288 Green Jell-O Mold (decisions log L203).** The Jell-O vs Missionary Pamphlet question is MOOT for the Mormon projectile. | Strong vs roamer at range — PROPOSED, following the projectile pattern. Weak vs swarms — PROPOSED, following the pattern. | The joke is the claim (golden plates) against the object (hollow, not gold) — recorded as the user gave it. | Yes — the throw works alone. | crafting §5.2 + §3A row 06P; decisions L203 |
| 07M | Maccabee Hammer (D289) — REPLACES the REMOVED Stale Challah Loaf row | Melee | 20 | 20 swings — PROPOSED: the heavy-swung-melee pattern (Handcart Wheel, Singing Bowl, Lifting Belt all 20). The source states no durability; open lock 2 governs — see Open Question OQ-01. Buff-table uses are 3 (+1/level) in Part A. | Arm's reach (~1m) | Fist grip, overhead swing (hammer strike) | Swing the hammer overhead: 20 damage. Secondary (rededication): a hit on a cursed anchor purifies it — clears the curse (the Maccabees cleansed and rededicated the Temple). Unlike Holy Water's splash, the hammer must strike the anchor in melee range. State change (source, multi-use block): after purifying an anchor, the hammerhead glows with oil-light for 10s (cosmetic). **STANDS unless the user says otherwise (decisions log L204).** | Strong vs curse / desecration monsters (Demon, Ghost Curse) and cursed anchors (source-stated). Weak vs fast / flying monsters — a heavy, slow overhead swing misses what will not hold still (source-stated). | Maccabee means "hammer" — Judah the Hammer retook the Temple at Hanukkah, so the hammer that takes a cursed room back is the Hanukkah story itself. | Yes — the swing and the purify work alone. | weapon-gap §07M + summary table; crafting §5.3; decisions L204 |

Row notes (Part B): B1 21M's door-bar secondary is the ONLY invented effect in Part B and is marked PROPOSED with its pattern cited —
if the user cuts it, the row is still complete (20 damage swing, 20 swings). Every other secondary is source-stated. B4 24M's gesture and range
are PROPOSED (the source states no gesture for a sigh); B5 25P is entirely PROPOSED pending the user's lock on dice-as-projectile. The
Block Glock (21P) has no D-number in any source — do NOT assign one at fold. The Thrown Dead Phone (24P) and the Skateboard (25M) likewise
have no D-numbers in any source — do NOT assign one at fold. The weapons-master "Shop-slot replacement summary" table needs three new
entries at fold: 05 Mega Church → Communion Wafers D290 (05P); 06 Mormon → Golden Tablets D291 (06P); 07 Jewish → Maccabee Hammer D289 (07M).

---

## Fold Plan

Do NOT edit either master from this file. The fold below is a proposal for the folder (human or agent) to execute, in this exact order.
Each step names what to check first. The **Source column is audit-only and is NEVER folded** — fold the 11 buff-table columns
(Part A) and the 11 weapons-master columns (Part B); keep this file as the audit trail.

### Check first (before any row moves)

1. **D294 mapping rows (the task's named check).** Verify D294 exists in BOTH masters before folding anything: buff table L233
   (Spicy Pocket Sand row, appended after D200) and weapons master L61 (04P row). Both verified present by this lane on 2026-11-10.
   If either is missing in the copy being folded into, STOP — the file being folded into is not the version this lane read.
2. **D201–D260 x/z values.** The haunt-math x/z values for D201–D260 are NOT SET in any source (new-beliefs-master consolidated open lock 1).
   Folding the buff rows does NOT set them — the rows fold without x/z, and the haunt-math lane still has to assign values before any of
   Beliefs 21–26 can roll a haunt. Same for D261–D286 (thin-genre Open Lock 3) and D287–D293 (weapon-gap OQ-10). Do NOT invent x/z at fold.
3. **D251/D252 uses-vs-durability conflict.** The source's Uses column says "20 swings" / "10 sprays". This file proposes buff-table uses
   3 (+1/level) and carries 20 swings / 10 sprays as durability in Part B. Confirm the folder applies the uses-mismatch lock the same way;
   if not, the lock itself must be re-opened — do not silently fold "20 swings" into the buff table's Uses column.
4. **Buff-table header note (C-14 application).** The D01–D200 header says every D-item is L3 Religious 150% / 180% on match. That is
   FALSE for D261–D286 (mixed L1/L2/L3 — see Part A §A7). Update the header note at fold to the level rule: "a D-item's tier follows its
   weapon level — L1 Basic 100% / L2 Mythology 130% / L3 Belief 150% (180% on match) — NOT 'every D-item is 150%'", and keep the per-row
   tier notes in §A7. Do NOT re-tier the §A7 rows to L3.
5. **D287/D288 status.** They fold as SUPERSEDED history rows (Part A §A8), NOT as active items. If the folder's buff-table copy has no
   precedent section for superseded rows, place them directly after D289 with the SUPERSEDED flag in the Item cell, the same way DROPPED
   rows are kept in place in the D01–D200 table.
6. **No D-numbers to assign at fold.** The Block Glock (21P), Skateboard (25M), Thrown Dead Phone (24P) have no D-numbers in any source.
   Do NOT assign one. The Worship Guitar (05M, PROPOSED, no D-number) is untouched by this lane.
7. **Sarcastic items S101–S130 are NOT in this file.** They live in `sarcastic-items-master-20261109.md` and the buff table covers D-items
   only. Do NOT fold them into the buff table from here.

### Fold order — buff table (`item-buff-table-full-200-20261109.md`)

1. Append Part A §A1 (D201–D210) after the D200 row, in D-number order.
2. Append Part A §A2 (D211–D220), then §A3 (D221–D230), §A4 (D231–D240), §A5 (D241–D250), §A6 (D251–D260) — all in D-number order.
   After this step the table runs D01–D260 with D294 already sitting after D200 — see step 5.
3. Append Part A §A7a–A7d (D261–D286) in D-number order.
4. Append Part A §A8 (D287–D293) in D-number order: D287 SUPERSEDED, D288 SUPERSEDED, D289, D290, D291, D292, D293.
5. **D294 placement.** D294 already sits after D200 (L233). After steps 1–4 the table will read D01–D200, D294, D201–D293 — out of order.
   At fold, MOVE the D294 row to its numeric position (after D293, at the end). Do not duplicate it — verify the count after the move:
   200 (D01–D200) + 93 (this file) + 1 (D294) = **294 rows**.
6. Update the buff table's header: title "Full 200 Belief Items (D01–D200)" → "Full 294 Belief Items (D01–D294)"; the C-14 application note
   per check #4; the "Part files" line (add: "Part 6 (this file): D201–D293 additions + D294 already present"); the counts line.
7. Add the D261–D286 tier split and the D287/D288 supersede to the buff table's Open locks section (copy from this file's Open Questions).

### Fold order — weapons master (`weapons-master-20261109.md`)

1. REPLACE the three REMOVED rows in place (Part B §B7): 05P → Communion Wafers D290; 06P → Golden Tablets D291; 07M → Maccabee Hammer D289.
   Keep the "REMOVED 2026-11-10" history note on each replaced row (one line: what the row was, what replaced it, when).
2. Append new sections after Belief 20 (Part B §§B1–B6), in belief order: 21 (21M/21P), 22 (22M/22P), 23 (23M/23P), 24 (24M/24P), 25 (25M/25P), 26 (26M/26P).
3. DELETE the three cross-reference-only sections ("Belief 26 — Single Parent weapons", "Belief 21 & Belief 25 — new-belief weapons") OR
   replace each with a one-line pointer to the new table section — do NOT leave both the cross-ref and the table row, or the file will
   contradict itself on where the pair lives. (The "Stale 3D rows" note and the Real-case ties section are untouched.)
4. Update the weapons-master header counts: 40 belief weapons (01M/01P–20M/20P) + 12 new (21–26) + 3 replacements (05P/06P/07M now filled)
   = 52 active belief-weapon rows; removed rows remaining: none in the 01–26 range (05P/06P/07M are now filled — the REMOVED history
   lives in the row notes, not as empty rows). The SUPERSEDED MOM-P row stays as history.
5. Add three entries to the "Shop-slot replacement summary" table: 05 Mega Church → Communion Wafers D290 (05P); 06 Mormon →
   Golden Tablets D291 (06P); 07 Jewish → Maccabee Hammer D289 (07M). Add six entries for Beliefs 21–26 (shop slot: see Open Question OQ-02 —
   the shop weapon-slot structure is still open, so mark each 21–26 entry "slot structure OPEN, see OQ-02").
6. Do NOT add weapons-master rows for D261–D286 (found items only — see Part B intro) or for D287/D288 (superseded) or for D209 Brick
   (regular thrown item, not 21P — the gun is the projectile now).

### After the fold (verification checklist for the folder)

- [ ] Buff table row count = 294 (D01–D294, each D-number exactly once; D294 in numeric position, not duplicated).
- [ ] Weapons-master active belief-weapon rows = 52 (01–26 pairs, with 05P/06P/07M filled by D290/D291/D289).
- [ ] No D-number appears twice; no S-number was folded; no prayer text was added; no price was added.
- [ ] Buff-table header note carries the level rule (check #4), not "every D-item is 150%".
- [ ] D251/D252 buff-table Uses cells read 3 (+1/level) PROPOSED, not "20 swings" / "10 sprays".
- [ ] D287/D288 rows carry the SUPERSEDED flag in the Item cell; D289 carries no flag.
- [ ] The three cross-ref sections in the weapons master are pointers, not duplicate specs (fold step 3).
- [ ] Haunt-math x/z values are still unset for D201–D293 (expected — NOT a fold failure; see check #2).

---

## Open Questions

- **OQ-01 — Uses vs durability for the new weapons (governing lock).** The weapons master gives weapons durability (10/20/30) while the
  USER-LOCKED uses rule gives items 3 uses +1/level. This file follows the D294 04P precedent for non-physical weapons (22P, 24M: Durability
  column carries "3 uses +1/level") and proposes ×10 durability for physical ones (21M 20 swings, 23M 20, 23P 10 throws, 25M 20, 26M 20,
  26P 10 sprays, 05P/06P 10 throws, 07M 20 swings). Which governs D287–D293 when folded — uses, durability, or both? (Same question as
  weapons-master open lock 2 and weapon-gap OQ-01.) User to lock.
- **OQ-02 — Shop weapon-slot structure for Beliefs 21–26.** The 4-slot shop shows one weapon slot, but the user wants a melee AND a
  projectile per class. Belief 21 (chain + Block Glock), 22 (needle + fentanyl), 23 (seitan + pit), 24 (sigh + dead phone), 25 (skateboard +
  dice), 26 (diaper bag + pepper spray) each now have a pair in Part B — but whether the shop gets two weapon slots, one weapon-choice
  slot, or a rotating slot is still open (same lock as the weapons master). Also open per belief: which of D219 / D292 / D293 sits in the
  Belief 22 shop slot. User to lock.
- **OQ-03 — D201–D293 haunt-math x/z values.** NOT SET for any of D201–D293 (new-beliefs consolidated lock 1; thin-genre Open Lock 3;
  weapon-gap OQ-10). No new item can roll a haunt until values are assigned. Same range as D01–D200, or a new range? Math owner to set.
- **OQ-04 — D290/D291's five PROPOSED cells each.** Only damage 10 (DRAFT) + the combo are source-stated. Uses 3 (+1/level), cooldown
  Instant/10s, sanity 0 (weapon), haunt Any/A1, counter "roamer at range" are all PROPOSED from the D209/D229 thrown-item pattern.
  User to lock or replace.
- **OQ-05 — D292's cooldown + sanity, D293's cooldown + sanity.** The Belief 22 weapons subsection states no cooldown/sanity for either.
  This file proposes D292 DoT 30s / 15s cooldown + sanity 10 (mirroring D294) and D293 Instant / 10s + sanity 0 (mirroring D201/D209).
  User to lock.
- **OQ-06 — D289's cooldown + sanity; D287/D288's cooldown + sanity.** The weapon-gap file states no cooldown/sanity for any of the three.
  This file proposes 0 (weapon) sanity for all three and leaves cooldown "—" (not stated). User to lock.
- **OQ-07 — D214 Backpack's found-item pool.** "Pull out one useful found item (battery, bandage, or food) per use" — is the pull random,
  chosen, or Director's pick? And are battery/bandage/food existing items or generic pickups? Not stated in any source. User / systems lane
  to lock.
- **OQ-08 — D224/D229 sanity cost 10.** The source states sanity 10 for both Seitan Steak and Avocado Pit, while the D01–D200 table's
  weapon rows usually cost 0. Copied verbatim here. Harmonise to 0 at fold, or keep 10 as the source's deliberate cost? User to lock.
- **OQ-09 — Belief 24 Numb passive vs item sanity numbers.** Numb (DRAFT: 50 Sanity start, −50% incoming, −50% healing) is belief-level.
  D231 Black Hoodie (−50% scare/sanity damage while hood up) stacks on its face with Numb's −50% incoming. Do they stack, overlap, or is
  the hood the passive expressed as an item? And do D233 (+20 Sanity), D239 (+30 Sanity), D240 (+20 Sanity) heal at half value under Numb?
  The rows in this file are NOT pre-adjusted. User to lock; also whether the passive deepens by level, and the Kid-tier content toggle.
- **OQ-10 — Equipment-slot stacking (Belief 23 + Belief 26).** D230 Tote (+1 slot for the haunt) + D253 Purse (+2 slots while held) +
  Belief 26 passive (+1 slot always) + Karen profession purse passive — do slot bonuses stack, cap, or overlap? Not stated in any source.
  User to lock.
- **OQ-11 — Affinity ladder on 1-use / 2-use items.** The locked uses rule (+1/level) is written for normal 3-use items. Six items here
  have base uses 1 (D263, D269, D271, D272, D285) or 2 (D283), plus D205/D207/D225/D237/D240/D247 (base 1) and D230 (1, lasts the haunt).
  Does the ladder apply (1 → 2 at L1, etc.) or do single-use items stay single-use at every level? (Thin-genre Open Lock 7.) User to lock.
- **OQ-12 — D279 Salt Circle vs the M-01 salt rule.** D294 Spicy Pocket Sand contains salt, and whether the powder triggers the M-01 salt
  rule is undecided (crafting spec, 2026-11-10 20:50 lock). D279 Salt Circle is a salt ward — does it trigger, satisfy, or interact with
  M-01? Not stated in any source. User to lock; fold together with the D294 salt question.
- **OQ-13 — D285 Jonah's Prayer "180% on match".** The source tiers D285 L3 Belief 150% (180% on match) with Belief "Catholic / Jewish
  (shared scripture)". Which side counts as the match — Catholic player, Jewish player, or either? And is a prayer a weapon for tier purposes
  at all (its effect deals no damage)? Not stated. User to lock.
- **OQ-14 — D261–D286 archetypes.** The thin-genre source assigns haunt IDs (H6-A … H10-3) but NO archetype (A1–A12) to any of D261–D286.
  This file marks every §A7 haunt cell "Archetype NOT ASSIGNED in source". The item→haunt mapping lane needs archetypes before these items
  can enter the mapping. Mapping owner to assign (or confirm haunt-ID-only mapping is sufficient).
- **OQ-15 — D262 Hephaestus Hammer: smash vs repair.** Rated v2 sketches this name as "repairs broken door/anchor, restoring 1 phase";
  the thin-genre source uses it as 20 damage (with double 40 on Talos's ankle pin). Pick one effect at lock (thin-genre Open Lock 5a).
- **OQ-16 — D275 Gleipnir Chain: bind vs cut.** Rated v2's Fenrir mechanic has a teammate CUTTING the Gleipnir chain to free a dragged
  player, while D275 has the player USING the chain to bind the werewolf. The source says both can coexist — user to confirm the shared
  fiction (thin-genre Open Lock 5b).
- **OQ-17 — D281 Goat Bell vs Goat Horn D116.** Different items (dinner bell vs horn blast), different fiction — but both are "make a loud
  goat sound that pulls a monster." Confirm the game needs both, or cut D281 and keep the Horn (thin-genre Open Lock 8).
- **OQ-18 — D266 Geiger Counter's home if H10-2 is rewritten.** H10-2 is PROVISIONAL (premise unverified). If verification fails, H10-2 is
  rewritten, not patched — D266 needs a new home (nearest fit in source: testing any Director fake, same job as Chemtrail Sample D158).
  User / haunt lane to lock (thin-genre Open Lock 6).
- **OQ-19 — Myth items: D-numbers or E-lane?** Nine items here are myth-anchored but carry D-numbers (D262, D263, D264, D269, D274, D275,
  D282, D284, D286). Pantheon items normally live in the E01–E30 lane. Do they stay D261+ or move to E31+ when that lane opens?
  (Thin-genre Open Lock 2.) User to lock — a move renumbers the rows, not the effects.
- **OQ-20 — Monster-named items vs the "no god as both monster and pocket item" principle.** D263 Talos Bronze Nail (Talos is M37/M32),
  D275 Gleipnir Chain (Fenrir is M27/M28), D261 Golem Emet Scroll (Golem is the H8 monster). Draft position in the source: these are the
  monster's COUNTER / weak point, not the monster as a pocket item, so the principle is not broken — user to confirm (thin-genre Open Lock 4).
- **OQ-21 — 25P Lucky Dice as projectile.** The dice-throw projectile is PROPOSED, user to lock (new-beliefs-master Belief 25 open lock 2).
  If the user rejects dice-as-projectile, 25P needs a separate thrown item — this file proposes no replacement. Also open: whether the dice
  return to the hand when thrown.
- **OQ-22 — 21M Heavy Block Chain secondary.** The door-bar secondary in Part B §B1 is the only invented effect in this file (PROPOSED,
  following the D175 two-job pattern). User to lock or cut — the row is complete without it.
- **OQ-23 — D218 The Flask (keep / rework / cut).** Carried from the source (new-beliefs-master Belief 22 open lock 5): the +20 Sanity /
  −10 Health trade is the honest version of self-medication. If the user wants the addiction side played differently (or not as a consumable
  at all), this is the item to cut or rework first.
- **OQ-24 — D292 name reading.** The dictation said "Pocket Fent (nyal)" — read as Pocket Fentanyl in the source. User to correct the name
  if they meant something else. (Same for D294's "acting like the Pocket Fent" note — it follows D292's name.)
- **OQ-25 — Belief 26 passive depth.** Doing the Job of Two (+1 slot always + one free consumable reuse per haunt, DRAFT): does the passive
  deepen by level, or stay flat while affinity grows? (New-beliefs-master Belief 26 open lock 2.) Same question stands for Belief 24's Numb
  passive (OQ-09 above).
