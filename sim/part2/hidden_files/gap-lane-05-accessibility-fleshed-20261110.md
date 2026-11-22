# Accessibility — Fleshed (Lane L05 / B2-07)

**Date:** 2026-11-10. **Status:** DESIGN DRAFT only — NOT Phase 2 code, NOT user-locked.
**File:** `hidden_files/gap-lane-05-accessibility-fleshed-20261110.md`
**Base file fleshed:** `hidden_files/accessibility-20261110.md` (read in full; this file fleshes it, does not replace it).
**Do NOT edit any master file from this file.**

## How to read this file

- **LOCKED** = a user lock, quoted with its source file + section. Do not break it. Where the task brief for this lane supplied the lock, the source is cited as "Lane task brief 2026-11-10" and the file source is flagged for verification in the OPEN QUESTIONS section.
- **PROPOSED** = this lane's recommendation, with reasoning. The user locks it, changes it, or cuts it. No PROPOSED value is presented as locked.
- **DRAFT (carried)** = a value already marked DRAFT in the base file `accessibility-20261110.md`, carried forward unchanged. Its section in the base file is cited.
- **×10 rule — LOCKED** (`decisions-20261110-user-locks.md`; base file §0): base magnitudes are multiples of 10. Affinity/tier true percentages may produce non-×10 results. This file follows it: counts of 10, durations of 10s, scales of 50%/100% are used as the round steps; no new base magnitude breaks the rule.
- No prayer texts are written in this file. No URLs, no prices beyond the LOCKED shop prices quoted from the task brief, no downloads.

## Sources grounded in

- `accessibility-20261110.md` §§0–5 — the base accessibility layer: one lobby screen, per-player settings, colorblind rules §§1.1–1.7, Sound pictures §§2.1–2.6, motion toggles §§3.1–3.10, kid tier §§4.1–4.5, OPEN QUESTIONS OQ-01–OQ-20.
- `ambient-horror-always-on-20261108.md` — lanes 1–12: grain, fog, flicker, spatial audio, whispers, low rumble/heartbeat, silence, mirrors, house sounds, haptics, TV ambient, front-camera scream meter; cross-cutting safety limits (no real fog, no infrasound, no rapid strobe, no live GPS, no secret recording).
- `haunts-combat-stats-rules-20261109.md` — §§5–6.5 (stats, gestures, channels, movement-speed ban, revive 3s, bag AND-rule 3s), §7 (downed/panicked), §9 (rules of the game, incl. ALL-STOP within 2s, no-go, no running).
- `decisions-20261110-user-locks.md` — V2 haunt math, tier-by-weapon-level, ×10 rule, movement-speed ban, no animated/CG hands, visual framing (equipped item bottom 25% cut, max 50% of screen height; bottle top 75% visible), Volume UP = battery swap / Volume DOWN = capture, shop 5 slots, multi-use formula.
- `ghost-hunter-mom-waller-persona.md` (via base file §§4.1, 4.5) — Mom-only kid tier, tier ladder Kid/Family → Teen → Standard → Intense → No Holds Barred, debrief mandatory at max tier.
- `design-styles-low-frame-high-horror-20261110.md` (via base file §1) — 11 visual styles, ALL PROPOSED, none locked; palette rules here must hold under ANY of them.
- `animation-authoring-20261110.md` — grip vocabulary (7 shapes only: fist, palm-up, open palm, point, pinch, cupped, two-hands), fist USER-LOCKED grip for held weapons, use poses incl. CAST-PALM-PUSH (ward/freeze), CAST-FIST-UP (banish), WARD-PLACE, item-only motion, no drawn hand.
- `item-combining-crafting-20261110.md` §10 (via task brief) — all 25 crafting questions RESOLVED; table channels shake 2s / pick up 1s / hold together 10s / dust 3s; table next to the shop, L-formation.
- `tv-app-postgame-20261110.md` — TV shop (5 slots, tap-to-buy on phone, two-tap confirm PROPOSED, "SOLD" state), TV as Director hub, phone-list fallback when TV AR fails.
- `host-tools-lobby-20261110.md` (via base file §0, §4.4) — lobby checklist, host responsibilities, ALL-STOP test-press in lobby.
- `mom-inc-pre-haunt-tutorial-jumpscares-20261109.md` (via base file §2.6) — tutorial T-01–T-12, 10-step fade S-01–S-10.

## Locked rules this file obeys (do not break)

1. **Health / Sanity 100 — LOCKED** (task brief). Sanity/Health feedback must always be readable from the HUD number/bar/text, never from grain/colour alone (base file §1.7).
2. **Damage tiers C-14 — LOCKED** (task brief): Basic 100% / Mythology 130% / Religious 150% / 180% on a religious match; tier follows weapon level.
3. **Combos Reading A — LOCKED** (task brief): same-sect 200%, other-sect 170%, myth/crime 150%.
4. **Uses ≠ durability — LOCKED** (task brief): buff-table uses = base 1–3 +1/level (uses 3 +1/level standard); weapons-master durability = 10/20/30 swings/throws.
5. **Sound stun 3s — LOCKED; Freeze spell 3s — LOCKED** (task brief). Timings that accessibility alternatives must match, not shorten.
6. **NO animated/CG hands ever — LOCKED** (`decisions-20261110-user-locks.md`; base file §0). The fist is the player's real hand. All cues in this file are HUD/AR overlays, never a drawn hand.
7. **NO move-speed change ever (C-13) — LOCKED** (task brief; `haunts-combat-stats-rules-20261109.md` §6.5). Accessibility changes channel/item-use speed, information, and sensory load — never how fast a player's legs move. "Sluggish hands" (channels 50% longer) is the only slow that exists, and it is a channel effect, not a leg effect.
8. **NO physical items — LOCKED** (`haunts-combat-stats-rules-20261109.md` §9 rule 3). Everything AR/digital.
9. **NO prayer texts — LOCKED** (task brief): the 208 prayers are [USER TO RECORD] via KIRIKO. This file writes no prayer, no sacred-text quotation, no paraphrase.
10. **Reading-only sacred texts never weapons; satire rule — LOCKED** (base file §0): satirize the institution/stereotype, never punish a player for their real belief. Accessibility features never single out a belief.
11. **Shop prices 50/30/40/60/20 LOCKED, off-class 3× single LOCKED, pawn formula 50% rounded down to nearest 10 + spent 10 flat + gold +10 LOCKED** (task brief). Shop text must show the price the player actually pays, including the 3× off-class multiplier, before the confirm tap — a price a player cannot read is a price they cannot consent to.
12. **XP scale C6 / roguelite with gates Level 5/10 LOCKED; gun/boss damage 20 LOCKED; boss HP 200 / solo 100 LOCKED; stun 50 dmg in 5s = 2s LOCKED; tier × affinity tier-first then affinity multiplicative exact LOCKED; L2/L3 affinity +20%/+30% LOCKED** (task brief). None of these change under any accessibility setting.
13. **ALL-STOP — LOCKED** (`haunts-combat-stats-rules-20261109.md` §§7, 9 rule 1; base file §§0, 3.10): top-level transition from every state, stops outbound broadcasts, within 2s, from host or phone. No setting changes it, delays it, hides it, or PIN-locks it.
14. **Volume UP = battery swap / Volume DOWN = capture — LOCKED** (`decisions-20261110-user-locks.md`; `haunts-combat-stats-rules-20261109.md` §6). One button = one job, always. The mapping is shown on the lobby screen and does not change mid-haunt.
15. **Bag AND-rule — LOCKED** (`haunts-combat-stats-rules-20261109.md` §6.5, user 2026-11-10): inventory opens ONLY by rotating the phone to horizontal AND dragging the bag handle up together, 3s channel, no quick-draw, use-speed does NOT shorten it. Revive 3s is likewise fixed (base file §6.5 table; haunts §6.5).
16. **Mystery box cost 40 PROPOSED (not locked), pool excludes L3 belief weapons and Block Glock PROPOSED, flat 40 no 3× rule PROPOSED** (task brief). This file treats all three as PROPOSED, not locked.

---

## 1. Colorblind palette rules — fleshed

### 1.1 The rule, restated with its test

**LOCKED principle (base file §1.1): no game-critical meaning is carried by color alone. Ever.** This file adds the test that makes the rule checkable: **the greyscale test.** If a screenshot of any cue, taken through the game's own grain + vignette + desaturation grade, is converted to greyscale and the two meanings it separates can no longer be told apart, the cue FAILS — even if it passes in full colour on a bright screen. Reason: the game is played in a dark house, on a vertical phone, under grain and fog; even a player with typical colour vision is effectively colour-degraded there (base file §1.1). The greyscale test is the same test for every player, not a special test for colourblind players.

**PROPOSED — when the test is run:** at every style-lock review (when one of the 11 styles is picked), and at the Pixel test (base file §1.6: default text readability "to be verified at the Pixel test, not assumed"). The test is a design check, not a runtime feature — the game does not ship a greyscale mode. Whether the greyscale test itself should be a locked acceptance gate is OPEN (OQ-L05-01).

### 1.2 Which palettes — the three presentation palettes (PROPOSED)

The game does not ship one palette and hope. It ships **three presentation palettes**, selectable per player in the lobby accessibility screen (base file §0: one screen, per-player). The palettes change HUD/AR cue colours only — never the camera feed, never the house, never a monster's model, never a belief item's own colours. Reason: the camera feed is the real world; recolouring it would lie about the room. The palettes recolour the *information layer* (markers, bars, icons, text accents).

| Palette | Who it is for (plain lobby name) | What changes |
|---|---|---|
| **Standard** (default) | "Standard colours" | The style's own palette as designed, subject to §1.1 double-encoding. Default OFF for every other palette (base file §0: defaults are the standard game). |
| **Red–green safe** | "No red–green" | Every red-vs-green meaning pair is replaced: danger/threat moves to **orange + triangle + pulse**; safe/friendly moves to **blue + circle + steady**. No red-vs-green contrast carries any meaning anywhere in the HUD. Reason: red–green is the most common colour-vision deficiency and the single most important pair in the game ("monster near" vs "room safe", base file §1.2 pair 1). |
| **Blue–purple / low-saturation safe** | "High contrast" | Every blue-vs-purple pair and every pale-red-vs-grey pair is replaced: the two meanings are separated by **lightness + pattern** instead — one is bright + solid, the other is dark + striped (base file §1.3 pattern channel). Belief colours in the Stained-Glass style are flattened to this lightness+pattern separation. Reason: blue-vs-purple (base file §1.2 pair 3) and light-red/pink-vs-grey (pair 4) are the pairs that collapse under grain and fog even for typical vision. |

**PROPOSED — what is NOT a palette:** there is no per-deficiency palette menu (no "protanopia / deuteranopia / tritanopia" picker). Reason: clinical labels violate the base file §0 naming rule (plain words a first-time player understands on sight, not clinical labels, not abbreviations). Three plain names are the ceiling. A player who needs a different separation uses "High contrast", which separates by lightness + pattern — the channel that survives every deficiency and the monochrome grade alike. Whether three palettes are enough, or whether a fourth "monochrome only" palette is needed, is OPEN (OQ-L05-02).

**PROPOSED — palette scope:** a palette choice changes only that player's phone. It never changes another player's phone, the TV, or the host screen (base file §0: per-player, not per-party). The TV keeps the standard palette, because the TV is a shared screen — one player's palette cannot recolour a screen everyone watches. The TV therefore must pass §1.1 under the standard palette alone, with no palette to save it. That is a stricter bar for the TV, stated here deliberately.

### 1.3 What changes, meaning by meaning (PROPOSED — each row is a recommendation)

Every game-critical meaning from base file §1.1 gets its double-encoding restated as a concrete pair: the colour channel AND the non-colour channel that must survive the greyscale test. Colour may reinforce; it may never be the difference.

| Meaning | Colour channel (Standard palette) | Non-colour channel that MUST also carry it (all palettes) |
|---|---|---|
| Safe vs dangerous | Safe = cool/steady tone; danger = warm tone | Safe = **circle** at the **bottom edge**; danger = **triangle point-up** at the **top edge** + text "SAFE" / "DANGER" (base file §§1.3, 1.4). Position is fixed: top = threat, bottom = safety, never swapped. |
| Friendly player vs monster vs traitor | Teammate = circle marker; monster = triangle; traitor (once revealed) = triangle + spiral | Shape + text label with the player name. The traitor is never identified by colour before the reveal — the reveal is a shape+text event, not a colour change. |
| Belief item vs cursed item vs basic item | Belief = gold accent; cursed = red accent; basic = white/neutral | Belief = **diamond** marker + smooth rim; cursed = **triangle** marker + jagged/spiked rim; basic = **square** + thin rim (base file §1.5 Silhouette row, fleshed: rim *shape*, not rim colour). In the Fog-and-Lantern style, belief = steady glow, cursed = flickering/broken glow (pattern, not temperature — base file §1.5). In Monochrome/Noir, holy = diamond, cursed = triangle, always (base file §1.5). |
| Usable vs spent vs broken item | Usable = full-bright; spent = dimmed; broken = greyed | Usable = full icon + uses number; spent = icon + **X** + text "SPENT"; broken = icon + **X** + text "BROKEN" + cracked-icon overlay. Uses numbers are the buff-table uses (base 1–3 +1/level, LOCKED uses rule) — the number is shown, not implied by colour. |
| Locked vs unlocked | Locked = dimmed; unlocked = bright | Locked = **padlock icon** + text "LOCKED" (base file §1.4: X alone never means locked); unlocked = open-padlock icon or no icon + text "OPEN". |
| Hidden vs revealed | Hidden = faint; revealed = bright | Hidden = hollow/outline-only shape; revealed = solid shape + text "FOUND" / "REVEALED". (Infrared style rule, base file §1.5: cold = hollow/outline-only.) |
| Downed vs panicked vs healthy teammate | Downed = dimmed; panicked = pulsing; healthy = steady | Downed = **triangle point-down** + text "DOWN"; panicked = **spiral** + text "PANICKED"; healthy = **circle** + player name (base file §1.4). |
| Noise ping vs real monster vs fake noise | Ping = amber; monster = red; fake = grey | Ping = **wavy line** + label; monster = **triangle** + label "MONSTER"; fake = **spiral** + label "FAKE" (base file §§1.4, 2.3.1). The fake is marked fake at the same time as the sound (base file OQ-01; this file keeps the base file's assumption — immediately — as PROPOSED, see OQ-L05-03). |
| Ritual-ready vs ritual-not-ready | Ready = bright; not-ready = dimmed | Ready = **star (4-point)** + text "READY"; not-ready = star outline + text listing what is missing in plain words (e.g. "NEED: HOLY WATER"). A player must never have to guess what "not ready" is missing. |
| ALL-STOP state | ALL-STOP = high-contrast banner | ALL-STOP = full-screen banner + text "STOPPED" + the word in the largest HUD text size (see §6). Colour is irrelevant — the banner is the message. |
| Shop slot identity (necklace / blessing water / sound / weapon / healing) | Each slot has a style accent | Each slot has a **distinct icon + text label + position** (left-to-right order fixed: necklace, blessing water, sound, weapon, healing — `tv-app-postgame-20261110.md` §3). Position never changes between rounds. Price is text, never colour (see §6.4). |

### 1.4 What must never rely on colour alone — the expanded never-list (PROPOSED)

In addition to base file §1.2's six forbidden pairs, this file adds four never-rules, each PROPOSED with reasoning:

1. **Never use colour to show a number going up or down.** Health, Sanity, coins, uses, and the scream-meter tier are shown as a number and/or a bar with segment counts (10 segments, ×10 rule — base file §2.2). A bar that only changes colour as it empties fails the greyscale test. Reason: a number is the same in every palette; a colour gradient is not.
2. **Never use colour to show whose turn / whose item it is.** Ownership is shown by player name text. Reason: in a dark house, two players' phones show the same AR room; colour-coding "yours vs theirs" across phones is unreadable and, in the kid tier, invites a child to grab another player's phone.
3. **Never use the brand palette (purple/gold) as a meaning colour — LOCKED-adjacent.** Base file §1.5 (Paper-Craft/Claymation row) states this as DRAFT; this file carries it as PROPOSED-to-lock: purple/gold are brand decoration only. They never mean safe/danger, holy/cursed, or friend/foe. Reason: the brand palette appears on the TV, the shop, and the alien merchant; if it also meant something in play, every shop visit would read as a gameplay signal.
4. **Never use a colour change as the only signal that a channel has finished.** A completed channel (pick up 3s, revive 3s, ritual 10s, bag 3s — `haunts-combat-stats-rules-20261109.md` §6.5) is shown by the channel ring filling AND a text change ("DONE" / the item appearing in hand). Reason: a player watching their real hand, not the screen, hears the completion chime or feels the haptic; a player watching the screen needs the text, not a colour flip they may be looking away from.

### 1.5 Style-by-style re-check (PROPOSED procedure, not a style pick)

No style is picked in this file (all 11 styles PROPOSED, none locked — base file §1). The procedure when a style IS picked is PROPOSED as follows, so the pick does not silently break §1.1:

1. Run the greyscale test (§1.1) on every meaning in §1.3 under that style's grade.
2. Any meaning that fails moves to a different channel (base file §1.2 "move, don't drop" rule, DRAFT — carried as PROPOSED-to-lock, see OQ-L05-04). It is never dropped.
3. The Stained-Glass style gets an extra check: "colour drained out = cursed" must also drain the *pattern* — cursed glass is cracked/broken leading, not just grey (base file §1.5, DRAFT carried). Belief identity is shape + name, never colour alone (base file §1.4).
4. The Woodcut style gets an extra check: the monster is the densest hatching in the room, not just the reddest ink (base file §1.5, DRAFT carried).
5. The Cel-Shaded style gets an extra check: outline *weight* is the channel — the monster outline is thicker/rougher than everything else (base file §1.5, DRAFT carried). Outline colour never carries meaning alone.

### 1.6 Sanity / damage feedback without colour alone (fleshed)

Base file §1.7 states the rule; this file fleshes the exact HUD elements (all PROPOSED):

- **Sanity:** a number (0–100, LOCKED Health/Sanity 100) + a 10-segment bar (×10 rule) + a text state. Text states PROPOSED: 70–100 "CALM", 40–69 "SHAKEN", 20–39 "RATTLED", 1–19 "PANICKED" (the panicked state itself is Sanity 0 in `haunts-combat-stats-rules-20261109.md` §7 — the 1–19 label reads "PANICKED" as a warning, the 0 state is the panicked *condition*; the distinction is flagged in OQ-L05-05). The heartbeat icon changes from a steady heart to a cracked heart at the highest tier (base file §1.7, DRAFT carried).
- **Health:** a number (0–100) + a 10-segment bar + text "DOWN" at 0. No colour-only health state.
- **Monster proximity:** the danger triangle at the top edge (§1.3) + the distance bar in the sound band (§2) + a text distance word ("FAR" / "NEAR" / "HERE" — PROPOSED words). Grain coarsening and fog thickening are atmosphere only; they are never the proximity signal (base file §1.7).
- **Grain-off players:** a player with grain Off (§3.6) loses no Sanity information, because Sanity lives on the HUD (base file §1.7, §3.6). This is the load-bearing consequence of the rule: if any Sanity information existed only in the grain, turning grain off would be a gameplay penalty for a comfort choice, and this file forbids that.

---

## 2. "Sound pictures" mode — fleshed

### 2.1 Principle and scope (carried + fleshed)

**LOCKED-adjacent principle (base file §2.1): every sound that carries gameplay information gets a visual equivalent.** Atmosphere-only sounds may stay audio-only, but must be labelled atmosphere-only in the design. This file fleshes the labelling into a concrete deliverable: **every haunt spec must carry a sound-cue table** listing each sound in the haunt as CUE (gets a visual row) or ATMOSPHERE (gets none), before the haunt is approved for play. Reason: base file OQ-08 notes the marking "does not exist yet" for house sounds; the same gap exists for every sound class. Without the table, Sound pictures cannot be built — the builder would have to guess which sounds matter. The table is a design deliverable, not a runtime feature. Who writes it (haunt author vs a shared house-sound list) is OPEN (base file OQ-08, carried in OQ-L05-06).

**Information parity — LOCKED principle (base file §2.5): the visual cue gives the same facts as the audio cue, no more.** This file adds the parity test: **if the hearing player cannot tell X from the sound, the visual player must not be told X either.** The three applications:

- Whisper content is never transcribed (§2.3.2 of the base file, carried). The visual label gives the *kind* (NAME / LURE / BARGAIN — base file §2.3.2, DRAFT classes carried), never the words.
- Monster identity is never labelled until revealed. The row says "FOOTSTEPS", not whose (base file §2.5, DRAFT carried).
- A traitor's secret action is never labelled as the traitor's (base file §2.5, DRAFT carried).

### 2.2 The sound-picture HUD — fleshed layout

Base file §2.2 fixes the layout: one fixed band along the **bottom edge**, above the bag handle, at most **3 rows** (DRAFT carried), older events fade after **10 seconds** (DRAFT carried). This file fleshes the details the base file left open:

- **Row order, fixed (PROPOSED):** newest event at the top of the band, oldest at the bottom, so the most urgent event is always in the same place. Reason: a player glancing down in the dark must not have to scan the band to find the newest event.
- **Row structure, fixed (PROPOSED):** icon + direction arrow + distance bar (10 segments, ×10 rule) + label, always in that order (base file §2.2 table, carried). The label is one plain word plus a qualifier where the base file requires one ("FOOTSTEPS — REAL", "WHISPER — FAKE").
- **Direction (PROPOSED):** the arrow is relative to the player and rotates as the player turns (base file §2.2, DRAFT carried). The arrow has 4 positions only — ahead (up), behind (down), left, right — not a continuous compass. Reason: a continuous compass is precise but unreadable at a glance in the dark; 4 positions are instantly relatable (learning-curve rule). A sound from "ahead-left" snaps to the nearer of the two. Whether 4 positions are enough, or 8 are needed, is OPEN (OQ-L05-07).
- **Distance (PROPOSED):** the 10-segment bar maps to the noise radii in the noise spec (whisper ~3m, talk ~6m, scream whole house — all DRAFT radii, base file §2.2). The bar's full scale is the whole-house radius, so a scream fills the bar from anywhere. The bar fills in 10% steps, never a precise metre reading (base file §2.5: the bar is approximate, same uncertainty as the audio).
- **Behind-you emphasis (PROPOSED):** a sound from behind gets the thicker border (base file §2.3.1, DRAFT carried) AND the row is pinned to the top of the band until it fades, regardless of newer events. Reason: behind is the most dangerous direction; a newer, less dangerous event must not push it off the band. This is the one exception to newest-first ordering.
- **Collision with the equipped item (PROPOSED):** the equipped item framing is LOCKED (bottom 25% cut, max 50% of screen height — `decisions-20261110-user-locks.md`). If a sound row and the item overlap, the sound band slides up by one row (base file §2.2, DRAFT carried). The item never yields — the item is what the player is holding.
- **Bag view (LOCKED-adjacent, base file §2.4):** in the bag/inventory view the sound band is hidden — the player is deliberately vulnerable while opening the bag (USER-LOCKED design). The scream-meter gauge stays visible in the bag view (base file §2.4, DRAFT carried). This file adds: the hidden band is disclosed in the lobby ("Opening your bag hides sound pictures. You are not safe while you look in your bag." — PROPOSED lobby wording). A player who does not know the band hides has been ambushed by the interface, not by the monster.

### 2.3 Per-mechanic visual equivalents — fleshed

#### 2.3.1 Footsteps (PROPOSED additions to base file §2.3.1)

- **Gait from pulse rate (PROPOSED):** the distance bar pulses in rhythm with the steps (base file §2.3.1, DRAFT carried). Slow shambling = slow pulse; fast running = fast pulse. Heavy Steps (A1 roamer, werewolf, Minotaur) get a larger icon and thicker bar (base file §2.3.1, DRAFT carried). The pulse rate is the gait — a player reads "fast" from the pulse, not from a label.
- **Fake footsteps (PROPOSED — resolution of base file OQ-01):** marked "FAKE" with the spiral icon **immediately**, at the same time as the sound. Reason (base file §2.3.1): a hearing-impaired player has no other way to distinguish it, and a fake revealed only after the fact is a lie, not a cue. This file recommends immediate marking as PROPOSED-to-lock. The counter-argument — that immediate marking removes the scare of a fake — is answered by parity: the hearing player is *also* told the fake is fake in the design (fake noise is pre-briefed, logged, on cooldown — `haunts-combat-stats-rules-20261109.md` §9 rule 6), so the visual player is not being given extra information. Whether the user confirms immediate marking is OPEN (OQ-L05-03).
- **Own footsteps (PROPOSED — resolution of base file OQ-02):** not shown. Reason (base file §2.3.1): your own steps are information you already have from moving; showing them crowds the band. Default: not shown.
- **Traitor footsteps:** shown exactly like any other player's footsteps. No traitor marker (base file §2.5, carried).

#### 2.3.2 Whispers and voices (PROPOSED additions to base file §2.3.2)

- **Content classes (PROPOSED — resolution of base file OQ-03):** keep the three classes NAME / LURE / BARGAIN, and add a fourth, **"VOICE"**, for any whisper that fits none of the three. Reason: a whisper that fits no class still needs a label; "WHISPER" alone with no class leaves the player guessing whether the game failed to classify it. The four classes are the ceiling — no fifth class without a user lock.
- **Lure direction (PROPOSED):** the direction arrow points to the lure's anchor, so the player can see *where* the lure points and judge it — including judging that it points at a no-go zone and refusing it (base file §2.3.2, DRAFT carried). This file adds: if the lure points at a no-go zone, the row also shows the no-go marker (X + "NO-GO"). Reason: a lure to a no-go zone is the one lure a player must never follow; the interface must not present it as a neutral direction.
- **Name-calling whispers (LOCKED-adjacent):** never in the kid tier (base file §4.2; `ambient-horror-always-on-20261108.md` lane 5). The label "WHISPER — YOUR NAME" never appears in the kid tier.
- **Safety rule (LOCKED, `ambient-horror-always-on-20261108.md` lane 5):** no voice ever instructs self-harm, harm to others, going to stairs/outside/no-go. The visual cue inherits it — a visual whisper label never contains an instruction to do something unsafe.

#### 2.3.3 Scream meter (PROPOSED additions to base file §2.3.3)

- **Gauge (PROPOSED):** vertical bar on the right edge, 10 segments (×10 rule), always visible during a haunt, tier boundary line marking the "SCREAM" threshold (base file §2.3.3, DRAFT carried). Tier labels PROPOSED (carried from base file, unchanged): 0–3 "QUIET", 4–6 "LOUD", 7–9 "SCREAM", 10 "MAX".
- **Kid tier (PROPOSED):** the gauge still shows, the label reads "LOUD — FUN" instead of "SCREAM", and no monster redirect fires (base file §2.3.3, DRAFT carried). Reason: the child sees their own loudness without being punished for it (`ambient-horror-always-on-20261108.md` lane 12: do not punish kid-tier players for screaming).
- **Mic-off (PROPOSED — resolution of base file OQ-07):** the meter shows "MIC OFF" and no loudness is measured; mic-off is **neutral** — the monster gets no compensating information about a mic-off player, and the player gets no free pass either. Reason: penalising mic-off would punish a player for an accessibility choice (opting out of the mic), and compensating the monster would leak the fact that the player opted out. Neutral is the only rule that does not punish the choice. Whether the user confirms neutral is OPEN (OQ-L05-08).
- **Camera-off / blurred-or-audio-only (PROPOSED):** the same neutral rule. A player who opts out of the front camera (`ambient-horror-always-on-20261108.md` lane 12: allow mic-off / camera-off / blurred-or-audio-only) is not penalised, and the monster is not compensated.

#### 2.3.4 Spatial audio, heartbeat, rumble, Shepard tone (carried + fleshed)

- **Spatial audio (PROPOSED):** direction = the direction arrow; distance = the distance bar; louder/faster as it closes = fuller bar + faster pulse (base file §2.3.4, DRAFT carried). No separate spatial-audio visual exists — the sound band IS the spatial-audio visual.
- **Heartbeat (PROPOSED):** heart icon in the band pulsing in time with the heartbeat audio; the heart cracks (visible crack line) at the highest threat tier (base file §2.3.5, DRAFT carried). The crack is a shape change, not a colour change.
- **Low rumble / drone (PROPOSED):** a low steady bar labelled "RUMBLE" that thickens as the drone rises; no direction arrow, no distance bar — it is a *level*, not an event (base file §2.3.5, DRAFT carried).
- **Shepard tone (PROPOSED):** a small rising arrow next to the rumble bar, labelled "RISING" (base file §2.3.5, DRAFT carried). The arrow climbs and resets — the player sees the same "never resolves" pattern the hearing player hears.
- **Volume cap + opt-out (LOCKED, `ambient-horror-always-on-20261108.md` lane 6):** the visual equivalents inherit the same cap and opt-out. PROPOSED default: visual indicators stay on when audio is off, because they are the replacement channel (base file §2.3.5, DRAFT carried as the default). The player may turn them off separately — turning off audio never silently turns off the visual replacement.

#### 2.3.5 House sounds, silence, false alarms, haptics (carried + fleshed)

- **House sounds (PROPOSED):** a house sound that IS a cue gets the standard row ("CREAK" / "DRIP" — base file §2.3.6, DRAFT carried). A house sound that is atmosphere-only gets none. The cue/atmosphere marking comes from the sound-cue table in §2.1 — no table, no row.
- **Silence (PROPOSED):** when the Director cuts music/TV ambience to faint room tone, the band shows one row: flat-line icon + label "QUIET" (base file §2.3.7, DRAFT carried). Total digital silence is never used (LOCKED, `ambient-horror-always-on-20261108.md` lane 7: keep one room-tone layer). The "QUIET" row never disappears entirely during a haunt.
- **False alarms (PROPOSED — resolution of base file OQ-05):** show, don't label. The row fades out (shrinks and greys) with no monster appearing; no "FALSE ALARM" text label (base file §2.3.7, DRAFT carried as the recommendation). Reason: a text label teaches the player to ignore cues; the fade teaches them to wait. Whether the user confirms show-don't-label is OPEN (OQ-L05-09).
- **Haptics visual twin (PROPOSED):** every haptic event gets a visual row (vibration icon + "TAP" / "HEARTBEAT" / "TREMOR" — base file §2.3.8, DRAFT carried). Haptics are never the only cue for a critical event (LOCKED, `ambient-horror-always-on-20261108.md` lane 10), and the visual twin is never the only cue either — a critical event gets at least two channels (base file §2.3.8, DRAFT carried).

#### 2.3.6 TV, host screen, and Director voice (fleshed)

- **TV (PROPOSED):** the TV's audio is atmosphere-only and carries no per-player information, so it needs no per-player visual cue (base file §2.3.9, DRAFT carried). A TV event that IS a cue (the TV flashing a Director message in sync with an event) is shown on the player's phone as a sound-band row if the player is in the TV room, otherwise as a text banner "TV: [message]" (base file §2.3.9, DRAFT carried). See §6.5 for the TV's own subtitle rules.
- **Director / Mom / Handler voice lines (PROPOSED):** every Director voice line is also shown as text on the phone, at the same moment (base file §2.3.10, DRAFT carried). Text is not a subtitle option; it is the default. The text appears in the same place every time (centre-top, above the AR view — base file §2.3.10, DRAFT carried) and stays for **10 seconds** (DRAFT carried). Voice tone is not transcribed; the phase marker question (base file OQ-04) is carried as OPEN (OQ-L05-10): this file recommends the phase BE shown explicitly (a small "MOM" / "HANDLER" tag), because a player who cannot hear tone has no other way to know the phase changed — inferring it from the words alone is a hearing-player privilege. Whether the user confirms the explicit tag is OPEN.
- **What is NOT shown (PROPOSED):** the visual channel never shows a transcript of a whisper, a monster's identity before reveal, a traitor's secret action, or a precise distance in metres. See §2.1 parity test.

### 2.4 Graceful degradation (fleshed)

- **Sound band turned off (PROPOSED):** turning it off shows a lobby warning once, in plain words: "You will not see sound cues. Footsteps, whispers, and the scream meter will be audio-only." (base file §2.4, DRAFT carried). The warning is dismissible. It is shown in the lobby, not mid-haunt — a mid-haunt warning would itself be a scare.
- **Low-power / low frame rate (PROPOSED):** the band degrades in the fixed order in base file §2.4 (DRAFT carried): (1) distance bars update in 10% steps instead of smoothly; (2) pulse animations stop, pulse rate becomes a number of filled segments; (3) the band drops from 3 rows to 1 row (most recent only). The *information* (what/where/how close) is never dropped — only animation smoothness and history depth.
- **Downed (PROPOSED):** the sound band stays visible; a downed player can still see sound cues and tap SOS (base file §2.4, DRAFT carried). SOS is a tap on the screen (`haunts-combat-stats-rules-20261109.md` §7: "you can only tap SOS on the screen"). The SOS tap target is large (see §5.4) and does not require a hold — a downed player is already at their most vulnerable, and a hold-to-SOS would be a second penalty.
- **Panicked (PROPOSED):** the sound band shows false rows (Director-chosen false views, per the panicked rules in `haunts-combat-stats-rules-20261109.md` §7), and those false rows are marked with the spiral icon (base file §2.4, DRAFT carried). The spiral is the "not real" marker everywhere — fake noise, false views, panicked false rows. One symbol, one meaning, taught once (base file §1.4).

### 2.5 Teaching the sound-picture language (fleshed)

- **Tutorial beat (PROPOSED):** the pre-haunt tutorial (T-01–T-12) teaches the vocabulary for players who have Sound pictures on (base file §2.6, DRAFT carried). One tutorial jumpscare is dedicated to it: Mom makes a loud fake footstep, the band shows the row, Mom's text says "Sound you see." (base file §2.6, DRAFT line carried — 3 words, within the Phase 1 message-length rule of max 4 words). The spiral = "not real" symbol is taught explicitly in the same beat: Mom shows a fake footstep row with the spiral, then a real one without it (base file §2.6, DRAFT carried).
- **Mid-haunt switch-on (PROPOSED):** a player who turns Sound pictures on mid-haunt (from the pause/ALL-STOP screen, DRAFT — base file §2.6) gets a one-line reminder of the vocabulary on their phone, not a full tutorial. The full tutorial only runs in the pre-haunt (base file §2.6, DRAFT carried). Reason: a mid-haunt tutorial would itself be a haunt interruption, and a player switching on mid-haunt is already under stress.

---

## 3. Motion-sensitivity toggles — fleshed

### 3.1 The rule (carried)

Every motion effect is separately switchable (base file §3.1). Turning an effect off never removes information — the information moves to a different channel ("move, don't drop", base file §§1.2, 3.1). Turning an effect off never changes the haunt math, a monster's stats, or a win/lose condition (base file §0). All toggles live in the lobby accessibility screen, each showing its play cost in plain words before the player turns it on (base file §3.1, DRAFT carried).

### 3.2 Camera sway / bob — fleshed

- **Options (PROPOSED, carrying base file §3.2):** Full (default) / Reduced (bob and sway cut to **50%** amplitude — DRAFT carried) / Off (no procedural bob or sway; the AR view is locked to the camera feed; the equipped item is steady in frame).
- **Play cost: none.** Camera sway is presentation, not information (base file §3.2, DRAFT carried).
- **Not covered (LOCKED-adjacent):** the player's own real walking (the camera feed moves because the player moves — real, not procedural, cannot be turned off) and the monster's movement (base file §3.2, carried).

### 3.3 Flashing / flicker / strobe — fleshed

- **Hard limit (LOCKED, `ambient-horror-always-on-20261108.md` lane 3; base file §3.3): NEVER rapid strobe / fast on/off. No strobe in any tier, under any setting.** This is a ban, not a toggle. This file does not re-open it.
- **Flicker rate cap (PROPOSED):** even in Full, no flicker exceeds **3 flashes per second** (base file §3.3, DRAFT carried). Any flicker faster than the cap is a bug, not a design choice.
- **Options (PROPOSED, carrying base file §3.3):** Full (default — irregular dimming when the monster/haunt is close, brief cut to near-dark for a scare beat, never total blackout, never a flicker that never stops) / Slow-only (flicker replaced by slow dimming over **3 seconds** — DRAFT carried; the light dims smoothly and brightens smoothly when the threat passes) / Off (no flicker and no dimming; the threat information moves to the sound band "MONSTER NEAR" row and the danger triangle at the top edge).
- **Play cost (PROPOSED):** none in Slow-only for power — same information, slower delivery (the player gets the warning up to 3 seconds later in the worst case, base file §3.3 DRAFT carried). In Off, the cost is attention: the player must look at the HUD instead of feeling the light change.
- **Kid tier (LOCKED, `ambient-horror-always-on-20261108.md` lane 3):** slow soft dimming only, or off. Full flicker is not offered in the kid tier (base file §3.3, carried).
- **VHS / grain interaction (PROPOSED):** VHS tracking glitches and grain coarsening as Sanity drops are grade changes, not flicker — covered by §3.6 (grain) and §3.7 (grade shifts), not by this toggle (base file §3.3, DRAFT carried).

### 3.4 Screen shake — fleshed

- **Options (PROPOSED, carrying base file §3.4):** Full (default) / Reduced (amplitude cut to **50%**, duration unchanged — DRAFT carried) / Off (no shake; a monster hit becomes a text banner "HIT — 20 DAMAGE" — damage number shown, ×10 rule — plus a sound-band row; a Leviathan footstep becomes a sound-band row "HEAVY STEPS" plus a distance-bar pulse; a door slam becomes a sound-band row).
- **Play cost: none.** Shake is feedback, not information (base file §3.4, DRAFT carried).
- **Shake is never the only cue for a hit (PROPOSED):** even in Full, a hit also shows a damage number / Health change on the HUD (base file §3.4, DRAFT carried). A player with shake off who is not looking at the HUD still gets the sound-band row.

### 3.5 Text size and HUD scale — fleshed (see also §6)

- **Options (PROPOSED, carrying base file §3.5):** Normal (default) / Large (+**50%** text size — DRAFT carried) / Extra-large (+**100%** text size — DRAFT carried; the HUD reflows, the sound band drops from 3 rows to 2 rows to make room — DRAFT carried).
- **Play cost (PROPOSED):** in Extra-large, the sound band shows fewer rows (2 instead of 3) and the AR view centre is unchanged — the text grows into the HUD margins, not into the AR view (base file §3.5, DRAFT carried). The player loses sound-history depth, not current information.
- Full text/contrast/subtitle rules are in §6, not here — this section is the toggle; §6 is the standard the toggle must meet.

### 3.6 Grain / visual filter intensity — fleshed

- **Options (PROPOSED, carrying base file §3.6):** Full (default — grain as designed; grain coarsens as Sanity drops) / Light (grain at **50%** intensity, vignette at **50%**, no chromatic aberration — DRAFT carried; Sanity shown by the HUD number/bar/text in §1.6) / Off (no grain, no vignette, no chromatic aberration; the camera feed is clean; Sanity shown by the HUD only).
- **Play cost (PROPOSED):** none for *information* (Sanity is on the HUD). The cost is *atmosphere* — the game looks cleaner and less frightening, which is the point of the option (base file §3.6, DRAFT carried).
- **Kid tier (LOCKED, `ambient-horror-always-on-20261108.md` lane 1):** clean / very light grade, off/low toggle. Default is Light (base file §3.6, carried).
- **Safety floor (LOCKED, `ambient-horror-always-on-20261108.md` lane 1):** grain is never used to hide poor tracking or floor hazards. Turning grain off must never reveal a hazard that grain was hiding — if it does, that is a tracking/anchor bug, not an accessibility trade-off (base file §3.6, DRAFT carried).

### 3.7 Fog / haze density — THE ONE OPTION THAT MAY CONFER A GAMEPLAY ADVANTAGE

This is the one accessibility option in the base file ( §3.7) and in this lane that changes what a player can see in a way that could help them. This section says exactly how, exactly why, exactly how it is disclosed, and what is NOT affected — because the advantage must be bounded and visible, not vague.

- **Options (PROPOSED, carrying base file §3.7):** Full (default — fog as designed, host-set density/tint per room) / Light (fog density cut to **50%** — DRAFT carried; sightlines longer; the flashlight cone clearer) / Off (no fog; the room is fully visible as far as the camera and the flashlight allow).
- **How it confers an advantage — exactly (PROPOSED):**
  1. **Longer sightlines.** Fog shortens sightlines and softens edges (`ambient-horror-always-on-20261108.md` lane 2). With fog Light/Off, a player sees the far side of a room, a doorway, and a monster's silhouette earlier than a player on Full — earlier monster spotting, earlier warning, more time to hide or move.
  2. **Clearer flashlight cone.** The flashlight cone is visible through haze (lane 2); with less haze, the cone reads further and the room reads clearer, so the player navigates with less uncertainty about where the walls and anchors are.
  3. **Earlier threat recognition.** The monster is visible in AR sooner, so the "monster shown as late as possible" rule (visual style) is weakened for that player — not broken, but softened: the monster is still shown late by design, but fog-off lets the player see it at the edge of the design's late window rather than inside it.
- **Why it is an advantage and the others are not (PROPOSED):** sway, shake, flicker, grain, and haptics are presentation or feedback — turning them off moves the same information to another channel. Fog is different because fog *is* the information limiter: it is the sightline limiter by design (lane 2: "fog as sightline limiter"). Removing the limiter does not move information to another channel; it removes the limit. That is why fog is the one option that may confer an advantage, and why it is disclosed rather than silently offered.
- **What fog-off does NOT confer (LOCKED bounds — these cap the advantage):**
  1. **No item radar.** An item is NOT visible until the player is within **2m** of its anchor and the camera is on it (`haunts-combat-stats-rules-20261109.md` §8). Fog-off does not change that rule. A fog-off player sees the *room* further, not the *items* further. Fog-off is not a wallhack and not an item radar.
  2. **No monster tracking.** Monsters move node-to-node only, get a fading last-known-position ping from noise, NOT live GPS, and do NOT know where a player is unless the player makes noise, is in light, or is panicked (`haunts-combat-stats-rules-20261109.md` §9 rule 5). Fog-off does not give the player the monster's position — it only lets the player see the monster sooner *when the monster is already visible in AR*.
  3. **No safety-warning removal.** Fog never hides no-go/stair warnings, never hides floors/steps/each other, and auto-thins near stairs/exits/ALL-STOP (LOCKED, `ambient-horror-always-on-20261108.md` lane 2; base file §3.7). Turning fog off does not remove those warnings either.
  4. **No Sanity or Health effect.** Sanity drains in darkness and recovers in light (`haunts-combat-stats-rules-20261109.md` §9 rule 7); fog density does not change the light rule. Fog-off does not make a dark room light.
- **How it is disclosed (PROPOSED):** three disclosures, all required, none optional:
  1. **Lobby checklist (host-facing):** the host sees, in the lobby checklist, which players have fog Light/Off (base file §3.7, DRAFT carried; base file §0: the host sees a lobby checklist of which players have which access modes on). The checklist names the player and the setting in plain words: e.g. "Alex — fog off (can see further)".
  2. **Lobby screen (player-facing):** the fog toggle itself shows its cost in plain words before the player turns it on (base file §3.1): "Fog off: you will see further than other players. The host will know." (PROPOSED wording.)
  3. **In-game (PROPOSED):** no in-game badge. Reason: an in-game badge marking a player as "fog off" would single that player out to the other players mid-haunt and invite comment or blame. The disclosure is to the host in the lobby, not to the party mid-haunt. Whether an in-game marker is needed is OPEN (OQ-L05-11).
- **Compensation — PROPOSED recommendation (not a lock):** **accept the advantage as the cost of access; do not compensate.** Reason: compensating (e.g. faster monster patrol, reduced item-spawn visibility for the fog-off player — the two mitigations sketched in base file §3.7) would punish a player for a comfort/access choice by making the game harder for them in a way other players do not face. The advantage is bounded (§3.7 bounds above: no item radar, no monster tracking, no safety removal, no Sanity effect), small (earlier spotting within a room the player is already in), and visible to the host. The cost of access is the right frame: the game is already asymmetric (the Director gives different AR views to different players — alignment synthesis), and a bounded sightline difference is within that asymmetry. Whether the user accepts no-compensation, or picks a compensation, is OPEN (base file OQ-09, carried in OQ-L05-12). This file does not silently pick compensation.
- **Safety floor (LOCKED, `ambient-horror-always-on-20261108.md` lane 2):** fog never hides no-go/stair warnings, never hides floors/steps/each other, auto-thins near stairs/exits/ALL-STOP — under every setting, including Full.

### 3.8 Haptics (vibration) intensity — fleshed

- **Options (PROPOSED, carrying base file §3.8):** Full (default) / Light (haptic strength cut to **50%** where the phone's API allows strength control; on phones that do not allow strength control, Light means shorter pulses — DRAFT carried; heartbeat pulses only, no tremors) / Off (no vibration; every haptic event gets its visual twin in the sound band, §2.3.5).
- **Play cost: none.** Haptics are never the only cue for a critical event (LOCKED, `ambient-horror-always-on-20261108.md` lane 10), so turning them off loses no information (base file §3.8, DRAFT carried).
- **Kid tier (LOCKED, `ambient-horror-always-on-20261108.md` lane 10):** gentle taps + slow heartbeat only, default off/low, easy opt-out. Default is Off (base file §3.8, carried).
- **Hardware note (PROPOSED):** haptic strength varies by phone (LRA vs ERM — lane 10). Light/Full is a *request* to the phone's haptics API, not a guarantee of a specific strength. The lobby shows "Haptics: your phone's vibration" in plain words, not a force number (base file §3.8, DRAFT carried).

### 3.9 "Steady view" preset — fleshed

- **What it is (PROPOSED, carrying base file §3.9):** a one-tap preset that turns on, together: camera sway Off (§3.2), screen shake Off (§3.4), grain Light (§3.6), fog Light (§3.7), flicker Slow-only (§3.3). The player can then turn any one back up individually — the preset is a starting point, not a lock.
- **What the preset does NOT do (PROPOSED):** it does not add haptics Off and does not add Bigger text (base file OQ-18 asks whether to add them; this file recommends NOT adding them to the preset, with reasoning). Reason: haptics Off is a different sense (touch, not motion) and Bigger text is a different need (vision, not vestibular); bundling them into a motion preset would turn off things a motion-sensitive player may want to keep. A player who wants haptics Off or Bigger text flips those two toggles separately — two taps, same lobby screen. Whether the user confirms the five-item preset is OPEN (base file OQ-18, carried in OQ-L05-13).
- **Play cost (PROPOSED):** the combined cost of the five individual options (§§3.2–3.7). No additional cost (base file §3.9, DRAFT carried). The fog-Light component carries the fog disclosure in §3.7 — the preset's lobby description must say so in plain words: "Steady view: less shaking, less flicker, lighter fog (you will see a bit further — the host will know)." (PROPOSED wording.)
- **What the preset does NOT do, restated (LOCKED bounds):** it does not change the haunt, the monster, the math, or the player's speed (movement-speed ban); it does not turn off Sound pictures, text, or the scream meter; it does not make the game easier — it makes the *presentation* steadier (base file §3.9, DRAFT carried).

### 3.10 What cannot be turned off (carried, with the fog note)

- **ALL-STOP (LOCKED):** no setting changes it, delays it, or hides it (base file §3.10).
- **No-go / stair / exit warnings (PROPOSED as a locked-grade rule):** no setting hides them. They are shown in at least two channels (visual marker + text) under every setting (base file §3.10, DRAFT carried — the exact two channels are the marker + text; the rule that they are always shown is not DRAFT, it is the safety floor).
- **The monster's existence (PROPOSED):** no setting makes the monster invisible, silent, *and* unfelt all at once. A player may turn off shake, haptics, and flicker — but the monster is still visible in AR, still shown in the sound band if Sound pictures are on, and still announced by a Director text line when it enters a hunt (base file §3.10, DRAFT carried — the "monster announce" line is DRAFT; the rule that at least one channel always carries the monster's presence is the point).
- **Director text (PROPOSED):** no setting hides Director/Mom/Handler text lines (base file §3.10, DRAFT carried). A player who finds them frightening is in the wrong tier, not the wrong settings screen — the fix is a lower intensity tier (§4), not hiding the Director.
- **Fog (PROPOSED clarification):** fog Light/Off is the one exception to "turning an effect off never confers an advantage" — see §3.7 for the bounded advantage and its disclosure. No other toggle in this section confers an advantage.

---

## 4. Kid-tier safeguards + parent PIN — fleshed

### 4.1 What the kid tier is (carried)

- **Mom only, never Waller — LOCKED for the kid tier** (base file §4.1, persona file tier mapping). No Phase 2 (Mom cracks), no Phase 3 (Handler slips), no Phase 4 (Waller full). No reveal. No "It was never Mom." No bomb threat, no expendable language, no "You're a tool", no "Or you die".
- **Mom's voice stays warm and slow** (base file §4.1). No cold delivery, no flat/fast delivery, no timer pressure in Mom's lines. If a timer exists in a kid-tier haunt, Mom announces it warmly and the timer is generous (base file OQ-10 — timer generosity is OPEN, OQ-L05-14).
- **Debrief is Mom, not Waller** (base file §4.1). The post-haunt debrief says plainly that the scary parts were pretend, the monster was a phone picture, and nobody was in danger (DRAFT script, base file §4.1). The kid-tier debrief is not skippable by another player on the child's behalf (base file §4.5, DRAFT carried).
- **The Mom-to-Waller arc is not foreshadowed** in the kid tier (base file §4.1, DRAFT carried). No hints, no "Mom is acting strange" beats. The arc does not exist in the kid tier; it is not a secret the child is kept from, it is a story that is not told.

### 4.2 What never appears in the kid tier (carried, with the two open picks named)

The full never-list is base file §4.2 (gore, traumatic imagery, graphic death; name-calling whispers; whispering voices except friendly nonsense syllables; punishment for screaming; shaming clips; fake footsteps that sound like a real person behind a player; sudden loud behind-head whispers; voices instructing self-harm/harm to others/going to stairs/outside/no-go; mimicking a real family member/dead relative; infrasound/loud sustained sub-bass; rapid strobe; real fog/smoke machines; secret/default recording; face/emotion recognition scoring; bomb threat/expendable language; possession/body-swap haunts where a child is the possessed player; monster lunging at close range/face-morphing/long staring into a dark mirror; sounds implying an intruder/missing parent/child in danger; fake gas leak/smoke alarm/break-in sounds; a monster that knows the child's real name, school, or home). This file carries that list unchanged and adds two fleshed rules:

- **Traitor in the kid tier (PROPOSED — resolution of base file OQ-11):** **No Traitor structure only.** Reason: the Hidden-Traitor-with-a-game-framing option ("the fox was hiding!") still requires a child to discover a friend was secretly working against them, and the reframe does not remove the betrayal — it renames it. A child who cannot yet separate "the game lied to me" from "my friend lied to me" is the player this safeguard exists for. No Traitor is the only option that removes the betrayal rather than renaming it. Whether the user confirms No Traitor only is OPEN (OQ-L05-15).
- **Player name vs real name (PROPOSED — resolution of base file OQ-12):** the game may use the child's *player name* (set at sign-in) in friendly contexts only (Mom greeting the player by name, a teammate's name on a marker), and **never as scare material** — no voice, whisper, or monster uses the player name to frighten, lure, or name-call in the kid tier. Reason: the boundary in base file §4.2 is "the game knows the player's name and may use that; it never uses anything else" — this file narrows the "may use" to friendly use only, because a name used as scare material in the kid tier is a name-calling whisper by another name. Whether the user confirms friendly-use-only is OPEN (OQ-L05-16).
- **Kid-tier fade (PROPOSED — partial resolution of base file OQ-13):** the 10-step fade (S-01–S-10) is shortened and softened in the kid tier (base file §4.3, DRAFT carried). This file recommends the fade **stop before the whispers replace Mom** — Mom stays, the laugh stays, the colours stay bright — and states the stopping point as PROPOSED, not locked, because the exact step number is a haunt-author decision the user has not made. The stopping step is OPEN (OQ-L05-17).
- **Win condition (PROPOSED):** a kid-tier haunt is won by helping, finding, or surviving together — not by sacrificing a player, voting a friend out, or letting someone be taken (base file §4.3, DRAFT carried). The haunt's one-sentence win/lose (`haunts-combat-stats-rules-20261109.md` §9 rule 10) in the kid tier must not contain a loss that is a friend being harmed.

### 4.3 Kid-tier defaults (fleshed — the settings a child gets without asking)

When the kid tier is set, these defaults apply automatically and cannot be switched off by a child player (base file §0). The table states each default, its source, and whether a child can change it:

| Setting | Kid-tier default | Child can change it? |
|---|---|---|
| Grain | Light (§3.6) | Can turn Off; cannot turn to Full |
| Flicker | Slow-only (§3.3) | Can turn Off; cannot turn to Full |
| Haptics | Off (§3.8) | Can turn to Light; cannot turn to Full |
| Footsteps | Soft, clearly fictional, slower, lower volume cap (`ambient-horror-always-on-20261108.md` lane 4) | No — fixed by the tier |
| Whispers | Friendly nonsense syllables only; no name-calling, no luring voices (lane 5) | No — fixed by the tier |
| Scream meter | Shows loudness; no monster redirect; label "LOUD — FUN" (§2.3.3) | No — fixed by the tier |
| Front-camera recording | OFF; requires parent opt-in (§4.4) | No |
| TV ambient | Gentle cartoon loop, soft glow, no voice commands (lane 11) | No — fixed by the tier |
| House anomalies | Benign, explainable only (lane 9) | No — fixed by the tier |
| Quiet stretches | Shorter, clear comic/safe payoff (lane 7) | No — fixed by the tier |
| Sanity Fear term | 0% in Kid tier (`haunts-combat-stats-rules-20261109.md` §5, via base file §4.3) | No — fixed by the tier |
| Mirror anomalies | Silly wrong reflections only (swapped hat, cartoon face, wrong room — lane 8) | No — fixed by the tier |

### 4.4 Parent PIN — fleshed: what is PIN-locked, what is NEVER PIN-locked

**PIN (PROPOSED, carrying base file §4.4):** a **4-digit** numeric PIN set by the parent/guardian in the lobby (DRAFT length carried — 4 digits is a round, familiar length). The PIN is set once per party night, in the lobby, before Scan. It is entered on the host phone. It is never shown on the TV and never spoken aloud by the Director.

#### 4.4.1 PIN-locked — intensity increases only (PROPOSED list, each item with its reason)

| PIN-locked control | What it does | Reason it needs the PIN |
|---|---|---|
| Raise the tier (kid → any higher tier) | Changes the night's intensity tier upward | The tier IS the safeguard. Raising it removes safeguards. A child cannot remove their own safeguards. |
| Front-camera recording opt-in | Turns recording on in the kid tier (defaults OFF) | Recording is a consent decision, not a comfort choice. The consent belongs to the parent, not the child (base file §4.4). Separate from the tier PIN as a consent — see §4.4.3. |
| Scream-meter monster redirect (turn on) | Lets screaming redirect the monster toward the child | In the kid tier the redirect is off by design (no punishment for screaming). Turning it on introduces a punishment for a child's natural reaction. |
| "Show monster early" / intensity settings | Shows the monster earlier or raises scare intensity within the tier | Early monster reveal is an intensity increase, not a comfort choice. |
| Enable Waller content / handler arc in a kid-tier night | Lets the host override the Mom-only rule | The host-tools file flags this as an open lock (OQ-18 in `haunts-combat-stats-rules-20261109.md` §9 / host-tools file: "can the host enable Waller content in Kid tier from the override panel, or does the tier lock the panel?"). This file recommends the tier LOCKS the panel — the PIN does not unlock Waller in a kid-tier night at all. The PIN raises the tier; the tier change is what unlocks the arc. Whether the user confirms tier-locks-panel is OPEN (OQ-L05-18). |
| Change the PIN itself | Sets a new PIN | Otherwise a child who learns the old PIN could set their own. |

#### 4.4.2 NEVER PIN-locked — safety and comfort controls (PROPOSED as a locked-grade rule)

**Rule: safety controls are NEVER PIN-locked. Comfort controls are NEVER PIN-locked. Only intensity increases are PIN-locked.** The list below is exhaustive for this file — anything not on the PIN-locked list in §4.4.1 is NOT PIN-locked:

| Never PIN-locked | Why |
|---|---|
| **ALL-STOP** (LOCKED) | A child can stop the game at any time, from any state, within 2s. ALL-STOP does not ask for a PIN, does not ask "are you sure?", does not require the parent (base file §4.4, DRAFT carried as a locked-grade rule). |
| **Lower the tier** (go to an easier tier, or stop) | A child who is scared can always go easier. Lowering never needs the PIN (base file §4.4, DRAFT carried). |
| **Turn on Sound pictures** (§2) | Information access, not intensity. A child who cannot hear must not need a parent's PIN to see sound cues. |
| **Turn on Bigger text / Extra-large text** (§§3.5, 6) | Readability, not intensity. |
| **Turn down or off any motion effect** (§3: sway, shake, grain, fog, flicker, haptics) | Comfort, not intensity. Turning fog off is disclosed to the host (§3.7) but never PIN-locked — a child must not need a PIN to stop feeling sick. |
| **Turn haptics off** (§3.8) | Comfort, not intensity. |
| **Tap SOS when downed** (`haunts-combat-stats-rules-20261109.md` §7) | Safety. A downed player taps SOS; no PIN, no hold, no gate. |
| **Turn the mic off / camera off / blurred-or-audio-only** | Opt-out, not intensity. A child who does not want to be recorded or heard must not need a PIN to opt out. (The reverse — turning recording ON — is PIN-locked; turning it OFF never is.) |
| **Ask for the debrief** | A child who wants the debrief gets it, even if the rest of the party wants to skip to the shop (base file §4.5, DRAFT carried). |
| **Reset accessibility settings to defaults** | A child who is lost in settings can always get back to the defaults with one tap (base file §0, DRAFT carried). |

**PROPOSED — the PIN test:** if a control, when used, makes the game scarier, harder, louder, or more exposing, it is PIN-locked. If it makes the game gentler, quieter, clearer, or safer, it is never PIN-locked. Any control that fails the test in either direction — a control that is both gentler AND more exposing, or both scarier AND safer — goes in the OPEN QUESTIONS section, not silently assigned. No such control is identified in this file.

#### 4.4.3 Two separate consents (PROPOSED)

Base file §4.4 states the tier PIN and the recording opt-in as two separate consents. This file fleshes the separation:

1. **Tier consent:** the PIN. Set by the parent in the lobby. Guards intensity.
2. **Recording consent:** a separate tap by the parent in the lobby, not the child, stating in plain words: "Recording is local-only, deleted after the party night, never uploaded." (base file §4.4, DRAFT carried). The recording opt-in is NOT the PIN — entering the PIN does not turn recording on, and turning recording on does not require the PIN if the parent taps it directly in the lobby. Reason: a PIN is a secret a child might learn or guess; a separate parental tap is a present-tense consent, not a secret. Whether the recording opt-in should ALSO require the PIN (two-factor parental consent) is OPEN (OQ-L05-19).
3. **No secret recording, no upload, no keeping footage after the night — LOCKED** (`ambient-horror-always-on-20261108.md` lane 12). Applies at every tier; the kid tier states it in the lobby (base file §4.4, DRAFT carried).

#### 4.4.4 PIN failure and recovery (PROPOSED)

- **Wrong PIN:** the tier does not change, no lockout message names the correct tier, and the game continues at the current tier. Reason: a wrong-PIN message that says "the tier is Kid, try again" tells a guessing child what they are trying to escape.
- **Attempts (PROPOSED):** **10** attempts per night (×10 rule), then the PIN entry locks for the rest of the night and the tier can only be raised by the host restarting the lobby with a fresh PIN set by the parent. Reason: 10 is the ×10-rule round number; a lockout that ends the night's tier-raising is safer than a timed lockout a child can wait out. Whether 10 attempts is the right number is OPEN (OQ-L05-20).
- **Forgotten PIN (PROPOSED):** the parent resets it in the lobby by re-setting it — no recovery question, no email, no host-PC file. Reason: local-only, zero-knowledge architecture (task brief) — there is no account to recover a PIN from, and no PIN is stored anywhere except the host phone for the night. Whether a forgotten PIN ends tier-raising for the night or is resettable in-lobby is OPEN (OQ-L05-20, same question).

### 4.5 Tier ladder and movement (carried + fleshed)

- **Tiers (DRAFT names, base file §4.5):** Kid/Family → Teen → Standard → Intense → No Holds Barred. The persona file's tier mapping (Kid/Family: Mom only; Teen: Mom cracks slightly, no bomb threat; Standard: Mom cracks, Handler slips once, reveal is quick; Intense: full arc, bomb threat in-game, reveal at end; No Holds Barred: full arc, longest Mom phase, sharpest Waller turn, mandatory debrief) is the ladder (base file §4.5, carried).
- **Moving up from the kid tier mid-night:** requires the lobby PIN (§4.4.1). Moving up from Teen to Standard (or higher) mid-night requires a lobby confirmation, not a PIN (base file §4.5, DRAFT carried — a "this will get scarier, are you sure?" tap, in plain words).
- **Moving down (PROPOSED):** always free, always immediate, never asks why (base file §4.5, DRAFT carried). Whether a mid-haunt tier drop softens the current haunt immediately or only the next haunt is OPEN (base file OQ-14, carried in OQ-L05-21).
- **Host for a kid-tier night (PROPOSED — resolution of base file OQ-19):** the host of a kid-tier night **must be an adult**. Reason: the host sets the tier, holds the PIN, gives the recording consent, runs the ALL-STOP test-press, and reads the lobby checklist — every one of those is a parental responsibility, not a sibling responsibility. An older sibling may play; they may not host a kid-tier night. Whether the user confirms adult-host-only is OPEN (OQ-L05-22).
- **Lobby plain-words screen (PROPOSED):** one screen, before Scan, stating the kid-tier safeguards in plain words (base file §4.4, DRAFT carried). PROPOSED wording (user to approve or replace): "Mom stays nice the whole time. No scary voices. No one gets voted out. You can stop anytime." (base file §4.4, DRAFT wording carried verbatim).

---

## 5. Hearing / vision / motor accommodations — gesture remapping

### 5.1 The principle

**PROPOSED:** an accommodation changes the *input* that produces an action, never the action's cost, timing, or effect. A remapped attack still has the same cooldown, the same damage (LOCKED gun/boss damage 20; damage tiers C-14), the same noise radius, and the same channel time. A remapped channel still takes its base time (revive 3s and bag 3s are fixed and LOCKED — see §5.3). If a remap would make an action faster, quieter, or cheaper, it is not a remap — it is a buff, and this file rejects it.

### 5.2 Locked gestures — what CANNOT be remapped (LOCKED, with sources)

These gestures are the game's identity and its safety design. They stay exactly as specified. An accommodation that needs a different input uses the alternative in §5.3, which produces the *same* action through a different input — it does not change the gesture's meaning.

| Locked gesture | Source | What it is | Why it stays |
|---|---|---|---|
| Overhead strike (melee) — fast deliberate downward strike, arc > 60° in the vertical plane, speed > threshold; slow wave = no swing; shake = no swing | `haunts-combat-stats-rules-20261109.md` §6 (katana) | The katana/sword/axe/dagger attack. Swing 0.5s, recovery 1.0s, cooldown 1.5s total (DRAFT timings, carried). | The phone is a camera you look through, not a controller you look down at (haunts §6, user direction). The strike IS the attack — a tap-to-swing would turn a physical game into a button game. |
| Thrust (staff/trident) — push the phone forward, then pull back | `haunts-combat-stats-rules-20261109.md` §6 | Staff/trident attack, cooldown 1.5s, damage 20, range 3m (DRAFT, carried). | Same reason as the strike: the motion is the attack. |
| Tap to fire (gun) — tap the screen, tap point = aim point | `haunts-combat-stats-rules-20261109.md` §6 | Gun attack, one tap = one bullet, cooldown 0.8s, damage 25 (DRAFT timings, carried; gun damage 20 LOCKED per task brief — see conflict note in §8). | "You do NOT swipe a gun — you tap it." The tap point is the aim. |
| Pull-down to draw (bow) — pull down, hold, release to fire; draw tiers 0–0.5s / 0.5–1.5s / 1.5–2s | `haunts-combat-stats-rules-20261109.md` §6 | Bow attack; longer draw (up to 2s) = more damage/accuracy; hold longer than 2s and the arm shakes, hit % drops 10% per second (DRAFT, carried). | "You do NOT tap a bow — you draw it." The draw duration is the mechanic. |
| Hold channels — hold on screen, context-sensitive (reload 2s, door 5s, barricade 10s, revive 3s, ritual 10s, scry 10s, heal 3s, grapple 1s) | `haunts-combat-stats-rules-20261109.md` §6, §6.5 | Hold is interact/reload/revive/ritual, never attack. Lift early = cancel, no cost. | Hold is the game's "I mean this" input. Its durations are the balance. |
| Volume UP = battery swap / Volume DOWN = capture — LOCKED | `decisions-20261110-user-locks.md`; haunts §6 | Battery swap 2s; capture makes shutter noise ~5m + flash (DRAFT radii, carried). | Hardware buttons work when the screen is wet or hands are shaking. One button = one job, always. |
| Bag AND-rule — rotate to horizontal AND drag the bag handle up together, 3s channel | `haunts-combat-stats-rules-20261109.md` §6.5 (USER-LOCKED 2026-11-10) | Inventory opens only with both gestures together; either alone does NOT open it; use-speed does NOT shorten it; no quick-draw. | Opening the bag is deliberately a chore during high stress. The awkwardness IS the design. |
| Shake the phone screen-down over the crafting table (crafting) | `item-combining-crafting-20261110.md` §10 (via task brief: table channels shake 2s / pick up 1s / hold together 10s / dust 3s) | Crafting table access gesture; table next to the shop, L-formation. | The shake is the table's channel input; the 2s shake channel is one of the four locked table channels. |
| Right-palm-up shield | Lane task brief 2026-11-10 (supplied as a locked gesture for this lane) | Palm-up ward/shield gesture. | Supplied as locked by the task brief. **Verification flag:** no verbatim "right-palm-up shield" line was found in `accessibility-20261110.md`, `haunts-combat-stats-rules-20261109.md`, or `animation-authoring-20261110.md` during this lane's read. The closest grounded gestures are CAST-PALM-PUSH (ward/freeze — `animation-authoring-20261110.md` §3: Rainbow Flag D181 ward, Fu Talisman D82 freeze) and the palm-up / open-palm grips in the 7-shape grip vocabulary (`animation-authoring-20261110.md` §2), plus "Hold a crucifix / candle up to use it" 2s (`haunts-combat-stats-rules-20261109.md` §6.5). This file treats right-palm-up shield as LOCKED per the task brief and flags the file source for confirmation in OQ-L05-23. If the user confirms a different gesture name or a different hand, this row is corrected — the row is not silently redefined. |
| Fist grip for held weapons — LOCKED | `animation-authoring-20261110.md` §2 | The real hand makes a fist; knuckles toward camera. | The fist is the player's real hand (no CG hands, LOCKED). The grip is the tracking contract. |

### 5.3 What CAN be remapped or adjusted (PROPOSED — each with its same-cost rule)

| Need | Remap / adjustment (PROPOSED) | Same-cost rule |
|---|---|---|
| Cannot make the overhead strike motion (shoulder, arm, or grip limitation) | **Tap-to-swing button:** a large on-screen button that, when tapped, performs the same swing with the same 0.5s swing / 1.0s recovery / 1.5s cooldown (DRAFT timings) and the same damage and noise. The button is available only when the player enables "Tap to swing" in the lobby. | Same cooldown, same damage, same noise, same range (~2m in AR, in camera view). The button does not swing faster than the gesture. It is slower to reach (the player must look down at the button) — that is the honest cost, and it is a cost, not a benefit. |
| Cannot hold the phone up for a long channel (arm fatigue) | **Hold-to-toggle:** a hold channel (reload, revive, ritual) can be started with a tap and then runs without the finger held down, cancelling if the player moves away from the anchor or takes a hit — the same interrupt rules (`haunts-combat-stats-rules-20261109.md` §6.5). The channel time is unchanged. | Same channel time, same interrupt rules. The player still must stay at the anchor for the whole channel. The only change is the finger does not have to stay down. |
| Cannot do the pull-down bow draw (fine-motor or grip) | **Hold-to-draw button:** press and hold an on-screen button for the draw duration (same 0–2s tiers, same damage/accuracy tiers, same >2s shake penalty). Release the button to fire. | Same draw tiers, same damage, same >2s penalty. The button hold is the draw; the release is the shot. |
| Cannot shake the phone screen-down over the crafting table (wrist, grip, or phone-mount limitation) | **Tap-to-shake:** a 2s hold on the crafting-table prompt performs the shake channel (same 2s as the shake channel, `item-combining-crafting-20261110.md` §10). The phone does not need to be turned screen-down. | Same 2s channel, same table position (next to the shop, L-formation). The shake is replaced by a hold of the same duration — the channel time is the cost, not the motion. |
| Cannot rotate the phone + drag the handle together (bag AND-rule) | **No remap.** The bag AND-rule is USER-LOCKED (see §5.2). The accommodation is **time, not input:** the bag-open channel is 3s for every player, and a player who finds the two-gesture combination hard may open the bag **between rounds / in the lobby / at the shop** instead of mid-haunt — the same items, the same 3s channel, no mid-haunt pressure. Whether a lobby/between-rounds bag fallback exists is an open lock in the card spec (C7 §11 lock 5; `haunts-combat-stats-rules-20261109.md` OQ-34: "does the USER-LOCKED 3s bag channel extend to the lobby / between rounds, or is there a simpler lobby fallback?"). This file does not invent a lobby fallback; it flags the question in OQ-L05-24. | The 3s channel and the AND-rule stand. The accommodation is *when* the player opens the bag, not *how*. |
| Cannot use the volume buttons (phone in a case, broken button, mounted phone) | **On-screen battery / capture buttons:** large on-screen buttons for battery swap (Volume UP job) and capture (Volume DOWN job), same 2s swap time, same shutter noise/flash for capture. The buttons are shown only when the player enables "On-screen battery/capture" in the lobby. | Same swap time, same noise, same flash. The hardware-button advantage (works with wet/shaking hands) is lost — that is the honest cost, stated in the lobby. |
| One-handed play | **Hand choice:** left-hand / right-hand layout flip for all on-screen buttons (tap-to-swing, SOS, hold-to-toggle, battery/capture). The phone is still held vertical; the buttons move to the player's thumb side. | No timing or cost change. Layout only. |
| Cannot tap small targets in the dark | **Large tap targets (PROPOSED):** every gameplay tap target (SOS, equip, buy confirm, hold-to-toggle) is at least **10% of screen height** tall (×10 rule — 10% is the round step). Reason: a target smaller than a thumb in the dark is a miss, and a miss mid-haunt is a punishment for a motor difference. Whether 10% is the right floor is OPEN (OQ-L05-25). | No timing change. A larger target does not make the action faster — the channel time still governs. |
| Cannot see the bag handle to drag it | **Handle highlight:** the bag handle is always visible with a high-contrast outline + the text "BAG" (see §6). The handle does not hide under grain or fog. | No timing change. Visibility only. |

### 5.4 Motor accommodations that are NOT remaps (PROPOSED)

- **Channel-time modifiers are NOT remapped.** Carrying a downed teammate (+50% channel time), floor hazards (+5s), house events (+5s), sluggish hands (+50%) — all from `haunts-combat-stats-rules-20261109.md` §6.5 — apply to every player equally, including players using remapped inputs. A remap never removes a channel penalty. Reason: the penalties are the game's difficulty, not its input method.
- **Use-speed bonuses are NOT remapped.** Agility adds +2% use speed per Agility point, capped at 50% total reduction; revive and bag-open are exempt (LOCKED, haunts §6.5). A player using tap-to-swing gets the same Agility use-speed bonus on their channels as a player using the gesture. The bonus is a stat, not an input.
- **Noise is NOT remapped.** Running is loud (whole-house noise ping); crouch/walk-slow is quiet (~1m) — `haunts-combat-stats-rules-20261109.md` §9 rule 6. Those are player *choices* about noise, not speed stats, and they apply to every player. A remapped input does not make a player quieter.
- **Downed SOS (PROPOSED):** tap only, no hold, large target (see §5.3). A downed player is already at their most vulnerable; SOS must not require a second effort.

### 5.5 Hearing accommodations beyond Sound pictures (PROPOSED)

- **Sound pictures (§2) is the hearing accommodation.** There is no separate "hearing mode" — Sound pictures IS the mode, and it is available from the first lobby, at every tier, free (base file §0).
- **Mono-speaker players (PROPOSED):** a player whose phone speaker is mono (or who plays without earbuds) gets the same direction information through the sound band — the band does not depend on stereo. Reason (base file §2, intro): a player who plays without earbuds or whose phone speaker is mono must get the same information through sight. The game never relies on phone speakers for direction (`ambient-horror-always-on-20261108.md` lane 4: "do not rely on phone speakers for direction (mono)").
- **Volume cap (LOCKED, `ambient-horror-always-on-20261108.md` lane 6):** the game has a volume cap and an opt-out. The cap is a safety rule, not a setting a player can raise to hear better. A player who cannot hear the audio at the capped volume uses Sound pictures — the cap is not lifted for them, because the cap protects everyone in the house.

### 5.6 Vision accommodations beyond palettes and text (PROPOSED)

- **Palettes (§1) and text size (§§3.5, 6) are the vision accommodations.** There is no separate "low-vision mode" — the three palettes plus Normal/Large/Extra-large text plus the double-encoding rule ARE the mode.
- **Flashlight brightness fallback (PROPOSED):** tap-to-toggle torch + brightness fallback (`ambient-horror-always-on-20261108.md` lane 3). A player who cannot see in the dark gets a brighter torch, not a brighter monster. The torch is the main light source (`haunts-combat-stats-rules-20261109.md` §9 rule 7: Sanity drains in darkness, recovers in light). Whether a brighter torch costs more battery is OPEN (OQ-L05-26) — this file does not invent a battery cost.
- **No zoom mode (PROPOSED):** the game does not offer a magnifier/zoom on the AR view. Reason: zooming the AR view would change what the player can see (a zoomed view is a narrower view with larger items — a gameplay change, not a readability change). Bigger text (§6) is the readability fix; the AR view stays at the same field of view for every player. Whether a zoom is wanted is OPEN (OQ-L05-27).

---

## 6. Text size, contrast, and subtitle rules — TV and phones

### 6.1 The standard every text must meet (PROPOSED, carrying base file §1.6)

- **Minimum contrast: 4.5:1 — DRAFT carried** (base file §1.6). All HUD text and all cue labels meet 4.5:1 against their background **under the game's grade** (grain + vignette + desaturation applied) — not against a clean background. The ratio is borrowed from the standard web contrast floor; whether 4.5:1 is the right floor for a dark phone screen, or whether a higher floor is wanted, is OPEN (base file OQ-15, carried in OQ-L05-28).
- **Font: one sans-serif font for all HUD text, across all styles — DRAFT carried** (base file §1.6). Decorative fonts (woodcut lettering, VHS timestamp font) are decoration for non-critical text only; game-critical text never uses a decorative font.
- **No meaning in text colour alone — DRAFT carried** (base file §1.6). A red word and a green word must not be the only difference between two messages. If a message is urgent, it is also larger, or bold, or prefixed with the triangle icon, or all three.
- **Default text size (PROPOSED):** the default is set so the shortest Director message ("Stay put now.") is readable at arm's length in the dark (base file §1.6, DRAFT carried). Whether it passes is verified at the Pixel test, not assumed (base file §1.6).

### 6.2 Text size — phones (PROPOSED, carrying base file §3.5)

| Size | Scale | What it covers | Cost |
|---|---|---|---|
| Normal (default) | 100% | All HUD text, prompts, Director messages, sound-band labels, scream-meter labels | None |
| Large | +50% (DRAFT carried) | Same coverage as Normal | None |
| Extra-large | +100% (DRAFT carried) | Same coverage; the HUD reflows; the sound band drops from 3 rows to 2 rows to make room (DRAFT carried) | Sound-history depth (2 rows instead of 3), not current information |

**PROPOSED — what "covers" means:** the scale applies to *every* text element on the phone — HUD, prompts, Director messages, sound-band labels, scream-meter labels, shop prices, channel labels ("HOLD TO REVIVE — 3s"), and the bag/inventory text. A text element that does not scale is a bug: a player who needs Large text and gets Normal text on the shop price has been given a readability option that does not cover the one place where misreading costs coins. Shop prices are LOCKED (50/30/40/60/20); the *size* of the price text is not locked — it scales.

### 6.3 Text size and contrast — TV (PROPOSED)

The TV is a shared screen at room distance, not a phone at arm's length. Its text rules are therefore different from the phone's, and this file states them separately rather than copying the phone rules onto the TV:

- **TV text is always Large-equivalent (PROPOSED):** Director text on the TV, shop slot labels, "SOLD" states, and reel titles are set at the phone's Large (+50%) scale as their *minimum*, because the TV is watched from across a room. Reason: a TV label readable only at arm's length is unreadable from the couch. The TV has no text-size toggle — the TV is shared, so one player's Large setting cannot resize a screen everyone watches. The TV's size is fixed at Large-equivalent for everyone.
- **TV contrast (PROPOSED):** TV text meets the same 4.5:1 floor as the phone (§6.1, DRAFT carried), measured against the TV's own grade (static/grain/flicker glow — `ambient-horror-always-on-20261108.md` lane 11). The TV's flicker glow is the hardest background in the game for text; a TV label that passes 4.5:1 on a still frame but fails during a flicker beat fails the rule. Whether the TV contrast floor should be higher than the phone's (because the TV is further away and flickers) is OPEN (OQ-L05-28, same question as the phone floor).
- **TV shop text (PROPOSED):** each shop slot on the TV shows the slot name and the "SOLD" state in text (the price lives on the phone — `tv-app-postgame-20261110.md` §3.3: the phone shows name, price, effect, uses left in plain language). The TV never shows a price in colour alone, and never shows a price at all without the slot name next to it. Reason: the TV is the room's shared view of the shop; a price without a slot name is a number without a meaning.
- **TV reel / playback text (PROPOSED):** playback between rounds (Content Warning style — `ambient-horror-always-on-20261108.md` lane 12) shows player names and event labels ("DEATH", "SCREAM", "REVEAL") as text on the TV, in the same Large-equivalent size, with the same contrast floor. No shaming clips at any tier; in the kid tier the reel is a funny reel, not a scare reel (base file §4.2, DRAFT carried).

### 6.4 Subtitle rules — phones (PROPOSED)

- **Director text is always on (PROPOSED — base file §2.3.10, DRAFT carried as a rule):** every Director voice line is also shown as text on the phone, at the same moment. Text is not a subtitle *option*; it is the default. There is no "subtitles off" toggle for Director lines — turning them off would remove the game's instructions, not its atmosphere.
- **Subtitle placement (PROPOSED):** centre-top, above the AR view, in the plain sans-serif font (§6.1), same place every time (base file §2.3.10, DRAFT carried). The subtitle never covers the AR view centre, the equipped-item framing (bottom 25% cut, max 50% — LOCKED), or the bag handle.
- **Subtitle duration (PROPOSED):** stays on screen for **10 seconds** (base file §2.3.10, DRAFT carried). Long enough to read in the dark, short enough not to clutter. The 10 seconds is a DRAFT duration, not a LOCKED one.
- **Subtitle content (PROPOSED):** the Director's words, verbatim, in the message-length rule (2–4 words at Phase 1–2, max 3 words at Phase 3–4 — persona file, via base file §2.3.10). Voice tone is not transcribed. The phase marker question (MOM vs HANDLER tag) is OPEN (OQ-L05-10).
- **Whisper subtitles (PROPOSED):** whispers are never transcribed (see §2.1 parity test). The subtitle for a whisper is the *kind* label ("WHISPER — LURE"), never the words. A transcript would give the visual player more information than the hearing player gets.
- **TV-voice subtitles (PROPOSED):** the TV never gives real instructions by voice (`ambient-horror-always-on-20261108.md` lane 11: "no TV voice giving real instructions"). A TV voice line, if any, is atmosphere — and atmosphere needs no subtitle. A Director message flashed on the TV in sync with an event is shown as a text banner on the phone ("TV: [message]") if the player is not in the TV room (base file §2.3.9, DRAFT carried).

### 6.5 Subtitle rules — TV (PROPOSED)

- **TV Director text is already visual (PROPOSED):** Director text on the TV needs no sound equivalent (base file §2.3.9, DRAFT carried). The TV's Director messages are text on the TV screen — they ARE the subtitle.
- **TV subtitles for the reel (PROPOSED):** the between-rounds playback reel on the TV carries text labels for each clip (player name, event type — see §6.3). The reel's audio (screams, reactions) is not subtitled word-for-word; the label is the subtitle. Reason: the reel is a party moment, not a Director instruction — the label tells the room what they are watching, and the audio is the reaction, not information.
- **TV broadcast / cartoon loop (PROPOSED):** the TV's idle loop (genre-skinned static/grain/faint broadcast audio — lane 11) is atmosphere-only and carries no per-player information, so it needs no subtitles. In the kid tier the loop is a gentle cartoon loop with no voice commands (lane 11, LOCKED-adjacent); a cartoon loop with dialogue would need subtitles for a deaf child in the room — the kid-tier loop is therefore **dialogue-free by design** (PROPOSED). Reason: subtitling a cartoon loop would turn the TV into a reading task for a child who should be playing, not reading. A dialogue-free loop needs no subtitles and excludes no one.
- **TV speaker labels (PROPOSED):** when the TV shows a Director message, it is labelled with the speaker in small text ("MOM" / "DIRECTOR") — the same phase-marker question as the phone (§6.4, OQ-L05-10), applied to the TV. Whether the TV labels the speaker is OPEN (same question).

### 6.6 Contrast and text in the shop and at the crafting table (PROPOSED)

- **Shop prices (PROPOSED):** the price is text, in the player's text size (§6.2), with the off-class 3× multiplier shown as text before the confirm tap ("60 coins — 180 for your class" — the 3× is shown, not implied). The confirm button is large and says "BUY" with the price (tv-app-postgame §3.3, DRAFT carried: two taps, no accidental purchases in the dark). The price text meets the 4.5:1 floor (§6.1).
- **Pawn values (PROPOSED):** the pawn value is shown as text before the player pawns ("Pawn: 40 coins" — the pawn formula is LOCKED: 50% rounded down to nearest 10 + spent 10 flat + gold +10). The formula is not shown as a calculation the player must do — the *result* is shown. Reason: a player should not have to do arithmetic in the dark to know what they will get.
- **Crafting table (PROPOSED):** the table's channel labels ("SHAKE — 2s", "PICK UP — 1s", "HOLD TOGETHER — 10s", "DUST — 3s" — `item-combining-crafting-20261110.md` §10) are text, in the player's text size, with the same contrast floor. The table is next to the shop in the L-formation (mystery box left, shop corner, crafting table right — task brief, LOCKED layout), so the table's labels and the shop's labels share the same TV-room lighting and the same readability bar — a label readable at the shop but not at the table fails the rule.
- **Mystery box (PROPOSED):** the box cost (40, PROPOSED not locked) is shown as text on the phone before the 3s hold, in the player's text size. The box's result (the weapon/item drawn) is shown as text + icon + shape, never colour alone (see §1.3).

---

## 7. How it all fits together — lobby, persistence, host checklist

### 7.1 The lobby accessibility screen (PROPOSED, carrying base file §0)

- **One screen, before Scan (LOCKED-adjacent, base file §0):** every option in this file lives on one accessibility screen in the lobby, before Scan, plus a one-line plain-language description of what each option does and what it costs in play (if anything). No option is buried in a haunt, in the bag, or on the TV.
- **Plain names (PROPOSED):** option names are plain words — "Sound pictures", "Less shaking", "Bigger text", "Steady view", "No red–green", "High contrast", "Fog off" — not clinical labels, not jargon, not abbreviations (base file §0, DRAFT carried). A technical term may appear in small text underneath.
- **Per-player, persists across party nights (PROPOSED, carrying base file §0 and OQ-20):** settings persist across party nights on that phone (like roguelite XP/memories, not like shop currency, which resets each night — `haunts-combat-stats-rules-20261109.md` §9 rule 12). A player sets them once; they do not re-set them every round. If the phone is a shared/borrowed phone, the lobby offers a "reset to defaults" one-tap button (base file §0, DRAFT carried). Whether persistence is confirmed or settings reset each night is OPEN (base file OQ-20, carried in OQ-L05-29).
- **No option locked behind a haunt, a level, or a purchase (PROPOSED):** accessibility is available from the first lobby, at every tier, free (base file §0, carried). This includes the remapped inputs in §5.3 — a player does not earn the right to tap-to-swing by levelling up.
- **Defaults are the standard game (PROPOSED):** every accessibility option defaults to OFF (standard presentation) unless this file says otherwise — except the kid tier, where the kid-tier defaults in §4.3 apply automatically (base file §0, carried).

### 7.2 Host checklist — accessibility disclosures (PROPOSED)

The host sees a lobby checklist (base file §0: the host sees which players have which access modes on, so the Director can plan). This file fleshes the checklist entries that relate to access:

| Checklist entry | What the host sees | Why the host needs to know |
|---|---|---|
| Sound pictures on | Player name + "sees sound cues" | The Director knows that player still gets the information, just through a different channel (base file §0). |
| Fog Light/Off | Player name + "fog off (can see further)" | The one option with a gameplay advantage (§3.7). The host knows, the party is not told mid-haunt. |
| Steady view preset on | Player name + "steady view" | The Director knows the player's presentation is steadier — no haunt change, but the host knows not to expect a reaction to shake/flicker. |
| Kid tier + PIN set | "Kid tier — PIN set" | The host (who must be an adult, §4.5) knows the safeguards are locked. |
| Recording opt-in | "Recording: on/off" + "parent consent: yes/no" | The host knows whether front-camera recording is running, and that the consent is parental (kid tier) or the player's own (adult tiers). |
| Mic-off / camera-off | Player name + "mic off" / "camera off" | The host knows the scream meter does not apply to that player (neutral rule, §2.3.3) and does not expect a reaction clip from them. |
| Remapped inputs | Player name + "tap to swing" / "hold-to-toggle" (whichever applies) | The host knows the player's input is different, so a slow swing or a long hold is not read as hesitation or confusion. |

### 7.3 What accessibility must never do (carried, base file §0)

No accessibility option may: change the haunt math (V2: G = sum of all players' x+y+z; Genre = G mod 11; Archetype = (G div 11) mod 12; Game = (G div 132) mod 11); change a monster's stats or a haunt's win/lose condition; give information other players do not also get through some channel (see §2.1 parity test); or touch ALL-STOP. The fog option (§3.7) is the single stated exception to "never give an advantage" — and it is bounded, disclosed, and flagged as an open question (OQ-L05-12), not silently accepted.

---

## 8. Conflicts and non-changes (what this file does NOT do)

1. **Gun damage conflict — flagged, not resolved.** The task brief states gun/boss damage 20 LOCKED. `haunts-combat-stats-rules-20261109.md` §6 states gun bullet damage 25 (DRAFT) and §6.5-adjacent tables state 20 in other places. This file uses 20 where it cites the LOCKED value and cites the haunts file's 25 as DRAFT where it quotes that file. The conflict is a numbers-lane matter, not an accessibility matter — this file does not pick a winner. Flagged here so the accessibility text ("HIT — 20 DAMAGE" in §3.4) is not mistaken for a lock on the gun number.
2. **Right-palm-up shield — flagged, not silently defined.** See §5.2: the task brief supplies it as locked; no verbatim file source was found in this lane's read. OQ-L05-23 asks for the file source.
3. **No style pick.** All 11 visual styles remain PROPOSED, none locked. This file's palette rules hold under any of them (§1.5 procedure).
4. **No haunt-math change.** V2 math, damage tiers, combos, uses/durability, XP gates, boss HP, stun thresholds — all LOCKED, all unchanged by any setting in this file.
5. **No Phase 0/1 change.** Phase 0/1 is 1 room, 5 anchors, no monsters, no Director, no shop, no TV (`haunts-combat-stats-rules-20261109.md` §9 rule 13). Accessibility settings are lobby settings for the full game; they do not add features to Phase 0/1.
6. **AI horror assets PARKED (task brief).** Nothing in this file generates, buys, or bundles AI horror assets. Belief 22 art is user-made. The 504 Tripo prompts are canonical for 3D; free models are variations. This file needs no new art — its cues are HUD/AR overlays (shapes, icons, text, bars), not models.

---

## OPEN QUESTIONS

Carried questions keep their base-file numbers (OQ-01–OQ-20, `accessibility-20261110.md` §5) and are listed here only where this file adds to them or recommends a resolution. New questions are numbered OQ-L05-01 onward.

### Carried from the base file (with this file's recommendation where one is made)

- **OQ-01 (fake-noise reveal timing, base §2.3.1) — this file recommends IMMEDIATELY.** See §2.3.1. Confirm or correct.
- **OQ-02 (own footsteps, base §2.3.1) — this file recommends NOT SHOWN.** See §2.3.1. Confirm.
- **OQ-03 (whisper content classes, base §2.3.2) — this file recommends NAME / LURE / BARGAIN + "VOICE".** See §2.3.2. Confirm the classes, or cut them.
- **OQ-04 (Director phase marker, base §2.3.10) — this file recommends EXPLICIT tag ("MOM" / "HANDLER").** See §2.3.6. Confirm, or keep inference-from-words.
- **OQ-05 (false-alarm presentation, base §2.3.7) — this file recommends SHOW, DON'T LABEL (fade-out).** See §2.3.5. Confirm, or label false alarms explicitly.
- **OQ-06 (sound-band rows and fade, base §2.2) — carried, no recommendation.** 3 rows max, fading after 10 seconds — both DRAFT. Confirm the row count and the fade time, or set different numbers.
- **OQ-07 (mic-off and the scream meter, base §2.3.3) — this file recommends NEUTRAL.** See §2.3.3. Confirm, or state a compensation.
- **OQ-08 (house-sound cue marking, base §2.3.6) — carried, fleshed as a deliverable.** See §2.1: every haunt spec must carry a sound-cue table (CUE vs ATMOSPHERE). Who writes it — haunt author, or a shared house-sound list — and where does it live?
- **OQ-09 (fog-off advantage, base §3.7) — this file recommends ACCEPT, DO NOT COMPENSATE.** See §3.7. Pick accept or compensate.
- **OQ-10 (kid-tier timer generosity, base §4.1) — carried, no recommendation.** If a kid-tier haunt has a timer, how generous is it — and is it shown as a countdown (pressure) or as a "take your time" message with no visible countdown?
- **OQ-11 (kid-tier traitor, base §4.2) — this file recommends NO TRAITOR ONLY.** See §4.2. Pick one.
- **OQ-12 (player name vs real name, base §4.2) — this file recommends FRIENDLY USE ONLY, never as scare material.** See §4.2. Confirm the boundary.
- **OQ-13 (kid-tier fade stopping point, base §4.3) — this file recommends STOP BEFORE WHISPERS REPLACE MOM.** See §4.2. Name the stopping step.
- **OQ-14 (mid-haunt tier drop, base §4.5) — carried, no recommendation.** Does the current haunt soften immediately, or does the gentler tier apply only from the next haunt?
- **OQ-15 (contrast floor, base §1.6) — carried.** Is 4.5:1 the right floor for a dark phone screen, or should it be higher?
- **OQ-16 (shape vocabulary count, base §1.4) — carried, no recommendation.** 10 shapes, spiral as the one new symbol. Confirm the count and the spiral, or cut/add a shape.
- **OQ-17 ("move, don't drop" rule, base §§1.2, 3.1) — this file recommends LOCK IT.** See §1.5. Confirm as a locked rule, or allow meanings to be dropped when a style cannot carry them.
- **OQ-18 ("Steady view" preset contents, base §3.9) — this file recommends FIVE ITEMS ONLY (no haptics Off, no Bigger text).** See §3.9. Confirm the five, or add/remove one.
- **OQ-19 (kid-tier host, base §4.4) — this file recommends ADULT HOST ONLY.** See §4.5. Confirm, or allow an older sibling to host.
- **OQ-20 (settings persistence, base §0) — carried, no recommendation.** Settings persist across party nights, or reset each night?

### New questions from this lane

- **OQ-L05-01 — Greyscale test as a locked gate?** §1.1 proposes the greyscale test (if a cue cannot be told apart in greyscale under the game's grade, it fails). Should the test be a locked acceptance gate at every style-lock review and at the Pixel test, or a guideline?
- **OQ-L05-02 — Fourth palette?** §1.2 proposes three palettes (Standard / No red–green / High contrast) and no per-deficiency picker. Is three enough, or is a fourth "monochrome only" palette needed?
- **OQ-L05-03 — Fake-noise marking (same as OQ-01, restated for the lock).** §2.3.1 recommends immediate "FAKE" marking. Confirm immediate, or delay the reveal by design?
- **OQ-L05-04 — "Move, don't drop" as a locked rule (same as OQ-17, restated).** §1.5 proposes the procedure. Confirm as locked?
- **OQ-L05-05 — Sanity text states.** §1.6 proposes "CALM" (70–100) / "SHAKEN" (40–69) / "RATTLED" (20–39) / "PANICKED" (1–19), with Sanity 0 as the panicked *condition* (`haunts-combat-stats-rules-20261109.md` §7). Confirm the four labels and the four bands, or set different labels/bands? Note the overlap: the 1–19 label reads "PANICKED" while the 0 state is the panicked condition — is that overlap acceptable, or should 1–19 read differently (e.g. "BREAKING")?
- **OQ-L05-06 — Sound-cue table ownership (same as OQ-08, fleshed).** §2.1 requires every haunt spec to carry a CUE/ATMOSPHERE table. Who writes it and where does it live — in each haunt spec, or in a shared house-sound list?
- **OQ-L05-07 — Direction arrow granularity.** §2.2 proposes 4 positions only (ahead/behind/left/right), snapping diagonals to the nearer. Is 4 enough, or are 8 positions needed?
- **OQ-L05-08 — Mic-off neutral (same as OQ-07, restated for the lock).** §2.3.3 recommends neutral (no monster compensation, no player penalty). Confirm neutral?
- **OQ-L05-09 — False-alarm presentation (same as OQ-05, restated).** §2.3.5 recommends show-don't-label (fade-out). Confirm?
- **OQ-L05-10 — Phase marker (same as OQ-04, restated for TV too).** §2.3.6 and §6.5 recommend an explicit "MOM" / "HANDLER" tag on phone subtitles and TV Director messages. Confirm the explicit tag on both, on one, or on neither?
- **OQ-L05-11 — Fog-off in-game badge?** §3.7 discloses fog Light/Off to the host in the lobby and on the toggle itself, with no in-game badge. Is no in-game badge right, or does the party need an in-game marker?
- **OQ-L05-12 — Fog compensation (same as OQ-09, restated for the lock).** §3.7 recommends accept-as-cost-of-access, no compensation. Confirm accept, or pick a compensation (e.g. faster patrol, reduced item visibility)?
- **OQ-L05-13 — "Steady view" preset contents (same as OQ-18, restated).** §3.9 recommends five items only. Confirm?
- **OQ-L05-14 — Kid-tier timer (same as OQ-10, restated).** §4.1 carries the question. How generous is a kid-tier timer, and countdown or "take your time" message?
- **OQ-L05-15 — Kid-tier traitor (same as OQ-11, restated).** §4.2 recommends No Traitor only. Confirm?
- **OQ-L05-16 — Player-name boundary (same as OQ-12, restated).** §4.2 recommends friendly use only, never as scare material in the kid tier. Confirm?
- **OQ-L05-17 — Kid-tier fade stopping step (same as OQ-13, restated).** §4.2 recommends stopping before whispers replace Mom. Name the stopping step in S-01–S-10.
- **OQ-L05-18 — Tier locks the Waller override panel?** §4.4.1 recommends the kid tier LOCKS the host override panel — the PIN raises the tier; the PIN does not unlock Waller inside a kid-tier night. Confirm, or can the host enable Waller content in Kid tier from the override panel (the open lock in `haunts-combat-stats-rules-20261109.md` OQ-18)?
- **OQ-L05-19 — Recording opt-in: PIN as well?** §4.4.3 keeps tier consent (PIN) and recording consent (parental tap) separate. Should the recording opt-in ALSO require the PIN?
- **OQ-L05-20 — PIN attempts and forgotten PIN.** §4.4.4 proposes 10 attempts per night (×10 rule), then tier-raising locks for the night; forgotten PIN reset in the lobby by re-setting. Confirm 10 attempts, and confirm the forgotten-PIN handling (resettable in-lobby, or tier-raising ends for the night)?
- **OQ-L05-21 — Mid-haunt tier drop (same as OQ-14, restated).** §4.5 carries the question. Immediate softening of the current haunt, or next haunt only?
- **OQ-L05-22 — Adult host for kid-tier nights (same as OQ-19, restated).** §4.5 recommends adult host only. Confirm, or can an older sibling host?
- **OQ-L05-23 — Right-palm-up shield: file source?** §5.2 treats right-palm-up shield as LOCKED per the lane task brief, but no verbatim line was found in `accessibility-20261110.md`, `haunts-combat-stats-rules-20261109.md`, or `animation-authoring-20261110.md` in this lane's read. The closest grounded gestures are CAST-PALM-PUSH (ward/freeze) and the palm-up/open-palm grips (`animation-authoring-20261110.md` §2). Confirm the gesture name, the hand (right palm up), and the file it is locked in — or correct this row.
- **OQ-L05-24 — Bag fallback between rounds / in the lobby?** §5.3 notes the open lock (C7 card spec §11 lock 5; `haunts-combat-stats-rules-20261109.md` OQ-34): does the USER-LOCKED 3s bag channel extend to the lobby/between rounds, or is there a simpler lobby fallback? This matters for motor accommodations, because the bag AND-rule itself cannot be remapped. Confirm or reject a lobby fallback.
- **OQ-L05-25 — Large tap-target floor.** §5.3 proposes every gameplay tap target at least 10% of screen height tall (×10 rule). Confirm 10%, or set a different floor?
- **OQ-L05-26 — Brighter torch cost?** §5.6 proposes a tap-to-toggle torch + brightness fallback for low-vision players. Does a brighter torch cost more battery, or is brightness free? (Battery drain is by time in darkness + flashlight use — `haunts-combat-stats-rules-20261109.md` §5 — but no brightness-cost rule exists.)
- **OQ-L05-27 — AR zoom?** §5.6 proposes no zoom mode (Bigger text is the readability fix; the AR view stays at the same field of view). Confirm no zoom, or is a magnifier/zoom wanted?
- **OQ-L05-28 — Contrast floor, phone vs TV (same as OQ-15, split).** §6.1/§6.3 carry 4.5:1 (DRAFT) for both. Is 4.5:1 right for the phone, and should the TV floor be higher (further away, flickering background)?
- **OQ-L05-29 — Settings persistence (same as OQ-20, restated).** §7.1 carries the question. Persist across party nights, or reset each night?
- **OQ-L05-30 — Gun damage 20 vs 25.** §8 flags the conflict: task brief says gun/boss damage 20 LOCKED; `haunts-combat-stats-rules-20261109.md` §6 says gun bullet 25 (DRAFT). Which number is locked? (Numbers-lane matter; flagged here because this file's §3.4 example text "HIT — 20 DAMAGE" cites the LOCKED value.)
