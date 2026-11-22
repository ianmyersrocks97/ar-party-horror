# Build Plan — New Professions C103–C107 + Bodycam Filter (2026-11-11)

**Status: PROPOSED — user to lock. Design only, NOT Phase 2 code, NOT downloaded.**
**Purpose:** a self-contained build plan the user can download and pass off. Two branches, in the Part 2 branch format (GOAL / SCOPE / INPUTS / LOCKED RULES / DELIVERABLE + ACCEPTANCE / DEPENDENCIES / BLOCKERS / REFERENCES / DO NOT). Branch numbers B2-18 and B2-19 continue the Part 2 update (B2-01–B2-17).

**Branches:** B2-18 New Professions C103–C107 (fit + assets + passives, PROPOSED) and B2-19 Bodycam Filter Mechanics (the degradation pipeline, from the Bodycam deep research). Both are Wave A — no Part 2 dependencies, runnable in parallel. B2-18 waits on the user's locks before its fold; B2-19 can build now (its inputs are locked research + locked visual direction).

---

## The standard (binds both branches)

- **PROPOSED means not locked.** Nothing in this plan is locked until the user locks it. A coder builds to the spec as written and flags every PROPOSED item; the user locks or changes it.
- **No CG hands ever.** Items are held in the player's REAL hand (rear-camera tracked, fist grip). No hand model, no hand rig, no FP arms mesh.
- **No movement / player-speed buffs ever** (contract C-13). No new gestures — every passive maps to a locked gesture/channel (see B2-18).
- **×10 rule.** Base magnitudes multiples of 10 (10/20/30, 10s/20s/30s, 1/2/3 uses). Affinity/tier true percentages may produce non-×10 results.
- **Asset rules (from `3d-assets-master-20261109.md`).** No model is shipped until its page is opened and its licence confirmed there. CC0 = no attribution, commercial OK. CC-BY = attribution required, record author + licence + date in credits. CC-BY-NC / paid / store-only = NOT USABLE. Pack-level sources (Kenney, Quaternius): extract ONLY the named model, re-check the licence file inside the download — a pack being CC0 does not prove every file inside is the model you think it is. High-poly is OK — user decimates in Blender. Export GLB → Unity glTFast, keep source URL + licence in the asset notes field. A found model is a VARIATION / first visual, never a replacement for a Tripo canonical unless the user says so.
- **Do not invent.** URLs verbatim, never invented; licence exactly as the page states (UNKNOWN if none). A name found in search with no URL claimed is TO-VERIFY — open the page, confirm licence, THEN download. Do not ship from a name alone.

---

## B2-18 — New Professions C103–C107 (PROPOSED)

### GOAL
Add five professions to the class system — 101 Exterminator, 102 Lifeguard, 103 Zookeeper, 104 Park Ranger, 105 Pawn Shop Owner — with passives, card fit, AR held props, and open-source assets, in the same format as the passives master.

### SCOPE
The five professions only: passives (PROPOSED), card fit tables, AR held props, asset collect lists, TV/shop notes, open locks. No changes to beliefs, haunt math, or existing professions. IDs: these five take the next C-slots, **C103–C107**, after C01–C102 in the master. Haunt-math y-values follow profession ID (**101–105**) unless the user shuffles the table.

### INPUTS
- `profession-fit-assets-5-20261111.md` (the source file — fit + assets, PROPOSED). This branch reproduces it in full below so the plan is self-contained.
- `profession-expansions-5-20261111.md` (101–105, passives PROPOSED).
- `profession-passives-master-20261109.md` (format to match; 300 passives approved 2026-11-10, no movement-speed buffs).
- `class-system-beliefs-professions-haunt-math.md` (y-values, card rules).
- `3d-assets-master-20261109.md` (asset rules, §12 Quaternius clothing-parts source, §1 row 9 Gold Coin Blank).

### LOCKED RULES (fit — all locked, from the source file)
- **Card:** belief = shirt/jacket area ONLY, never headwear. Profession = hat/hair in the hat zone + below-neck accessory over the belief shirt. Layer order: profession hat → profession hair → head + selfie → glasses/makeup → belief shirt → below-neck profession accessory. Bust framing, head + neck + shoulders + chest, space above head for hat/haunt tag.
- **No CG hands ever.** Items are held in the player's REAL hand (rear-camera tracked, fist grip). Item max 50% of screen phone height, bottom 25% cut off under phone framing. No quick-draw; bag-open is visual-only, 3s channel, AND-rule.
- **No new gestures.** Every passive maps to an existing locked gesture/channel: fist grip, poke/thrust, tap-to-fire, tap-in-real-space, Hold channel (revive 3s / ritual / barricade), RIGHT PALM UP shield, or a Director question (like Police Officer #45 real/fake check). No movement / player-speed buffs.
- **×10 rule:** 10/20/30, 10s/20s/30s, 1/2/3 uses.
- **Passive FX are particles / 2D overlays, NOT new 3D models.** Spray cloud, whistle ring, cage bars, trail arrow, coin tag — build them in Unity, do not model them. Grain / vignette overlay: card + AR passive FX sit under the same Cursed Footage grain/filter as the game, lower grain on the card for readability.

### THE FIVE PROFESSIONS

#### 101. Exterminator — C103 — "Knows What's In The Walls"
**Passive (PROPOSED):** Bug Spray — spray your room, swarm leaves 10s (T1, 1×/haunt) / 20s (T2, 2×) / 30s + one nest destroyed (T3, 3×).
**How it plays:** tap-to-fire (existing gesture) with the spray bottle in the real fist. Spray is a Hold-free tap: one tap = one spray, swarm in the current room flees. T3 nest-kill needs the nest anchor in the room — if no nest anchor is present, T3 is just the 30s clear. No new gesture, no movement buff. The spray cloud is a green particle puff + hiss SFX, not a model.
**Where it lives:** in-haunt, room-scoped. Counterpart to Veterinarian #50 (swarm ignores him) and Pet Sitter #30 (one decoy) — his is room-wide and team-wide, so he is the one you call when the swarm has the whole room.

| Card zone | L1 | L2 | L3 |
|---|---|---|---|
| Hat zone (profession only) | Plain work cap, dark | Work cap + respirator mask strap over ears | Work cap + full respirator mask (face accessory, over selfie, under hat) |
| Below neck | Spray-tank strap diagonally over chest | Tank strap + belt of trap boxes | Tank strap + belt + bug-spray can clipped to belt |
| Tier read | Cap + strap | Mask + belt | Full mask + can |

**AR held prop:** spray bottle / pump sprayer, held vertical out of the fist, nozzle forward. Bottom 25% cut off under framing, so the bottle shows top 75% only — same framing rule as the locked bottle rule.
**TV / shop:** none. No shop interaction. Nest anchor is a house anchor (H-series), not a shop anchor.

**Collect — open source:**

| Asset to collect | Source / licence | Format / poly | Blender note | Match |
|---|---|---|---|---|
| Spray bottle (held prop) | Sketchfab search: "CC0 - Spray Cleaner (Siffie)" — CC0 per search result, in the idarjinvidia spray-bottle collection | GLB (verify on page) | Recolour bottle green / hazard yellow, add trigger. **URL NOT claimed here — open the Sketchfab page and confirm licence + URL before download.** | close — cleaner bottle, retexture as bug spray |
| Mousetrap (trap prop / T3 nest visual) | Sketchfab — Low-Poly Mousetrap, TepidGames, CC-BY — https://sketchfab.com/3d-models/low-poly-mousetrap-94f16aabecc74f90a06ed19a0b460f8f | GLB, 6.7k tris | No decimate, game-ready. Attribution: TepidGames. | exact — low-poly mousetrap, "perfect for horror games" per author |
| Mousetrap (alt) | Sketchfab — Mousetrap, SergeiKritzien, CC-BY — https://sketchfab.com/3d-models/mousetrap-8023f1c5a0604d899dbccac163b2192a | GLB, 8.8k tris | No decimate. Attribution: SergeiKritzien. | exact |
| Traps (pack alt) | Quaternius Survival Pack, CC0 — https://quaternius.com/packs/survival.html — pack described as including traps | FBX/OBJ/Blend, low | Extract only the trap file, verify inside download. | generic-stand-in |
| Spray cloud / nest | NO 3D MODEL — Unity particles + hiss SFX (Kenney CC0 audio, verify file) | — | Green puff, 10/20/30s fade. Nest = dark hole decal on wall anchor, not a model. | — |

**Gaps / do-not-collect:** no verified CC0/CC-BY respirator-mask-only model found this pass — use the mask as a 2D card overlay / recolour of a generic mask part from the Quaternius outfits pack, or Tripo it. Do NOT use a CC-BY-NC spray/mask model if one turns up in search.

#### 102. Lifeguard — C104 — "On Duty"
**Passive (PROPOSED):** Whistle Stop — blow the whistle while the monster chases a teammate, it chases YOU for 10s (T1, 1×/haunt) / 20s (T2, 2×) / 30s + rescued teammate +10 Sanity (T3, 3×).
**How it plays:** tap-to-fire (existing gesture) — one tap = one whistle blow. The monster retargets to the Lifeguard (last-known-position ping moves to him), the chased teammate's ping clears. This is a taunt, not a stun: the monster keeps moving, it just changes target. No new gesture, no speed buff — he is slower in the sense that he chose to be chased, and that is the cost. Whistle FX is a red ring pulse from his phone + sharp whistle SFX.
**Where it lives:** in-haunt, chase-only. Counterpart to Teenager #9 (monster stares at a phone) and Salesperson #68 (roamer back to Patrol) — his does not stop the monster, it moves the danger onto him.

| Card zone | L1 | L2 | L3 |
|---|---|---|---|
| Hat zone (profession only) | Red lifeguard cap / visor | Red cap + sunglasses | Red cap + sunglasses + sunburn / zinc nose stripe (makeup) |
| Below neck | Whistle on a lanyard over the belief shirt | Whistle lanyard + red-cross pin on chest | Whistle lanyard + red-cross pin + rescue-buoy strap over shoulder |
| Tier read | Whistle | Whistle + pin | Whistle + pin + buoy strap |

**AR held prop:** whistle on its lanyard, held in the fist and raised to the mouth line — OR the rescue buoy (life ring) held as a shield-like disc in front of the body. Pick ONE held prop for the passive: whistle (recommended — the passive is the whistle). The buoy is the T3 card strap only, not a second held prop, so the fist still holds one thing.
**TV / shop:** none.

**Collect — open source:**

| Asset to collect | Source / licence | Format / poly | Blender note | Match |
|---|---|---|---|---|
| Whistle (held prop + card lanyard) | Sketchfab — Whistle, KnowledgeMediaSys, CC-BY — https://sketchfab.com/3d-models/whistle-11d930bdbc514626a08258e95af04d59 | GLB, 1.9k tris | No decimate, game-ready, tiny. Attribution: KnowledgeMediaSys. Recolour red. | exact — sport whistle, 1.9k tris |
| Whistle (alt, museum scan — do NOT use as held prop) | Sketchfab — Whistle, The Hunt Museum, CC-BY — https://sketchfab.com/3d-models/whistle-18cfd5efb0234838b8d1c7c9eac9ee71 | GLB, 100k tris | Decimate 0.1–0.2 if used at all. Bone whistle, wrong read — listed only as the alt found. Prefer KnowledgeMediaSys. | generic-stand-in, wrong material |
| Life ring / lifebuoy (T3 strap visual + TV reel prop) | Kenney Watercraft Kit, CC0 — https://kenney.nl/assets/watercraft-kit — pack includes buoys (per pack credits) | GLB/FBX/OBJ, low | Extract only the buoy file, verify inside download. Recolour red/white. | generic-stand-in — pack-level, verify exact file |
| Life vest (alt card layer) | Sketchfab search: "Life Vest / Life Jacket (low poly)" + "Lifebuoy (low poly)" — names found in search, NO URL claimed here | GLB (verify on page) | Open the page, confirm licence before download. Do NOT ship from a name alone. | to-verify |
| Whistle SFX | Kenney CC0 audio packs — verify exact file inside download | .ogg/.mp3 | One sharp blow, no music. | — |

**Gaps / do-not-collect:** no verified CC0/CC-BY red lifeguard cap-only model found this pass — cap is a 2D card hat-zone overlay / recolour of a generic cap from the Quaternius outfits pack, or Tripo it. The bone / Maya whistles above are CC-BY but are the wrong object — do not use them as the sport whistle.

#### 103. Zookeeper — C105 — "Enclosure"
**Passive (PROPOSED):** Enclosure — shut a supporting monster in the room it is in, it cannot leave for 10s (T1, 1×/haunt) / 20s (T2, 2×) / 30s + it cannot make noise (T3, 3×).
**How it plays:** tap-in-real-space (existing gesture) on the room's door anchor — one tap shuts the door, cage bars overlay the doorway for the duration. The locked-in monster's pings stop (T3). No new gesture, no movement buff. The cage is a door overlay + clang SFX, not a 3D cage model in the room.
**Where it lives:** in-haunt, room-scoped, door-anchor-scoped. Counterpart to Veterinarian #50 (ignored by animals) and Pet Sitter #30 (one decoy) — his is containment, not friendship.

| Card zone | L1 | L2 | L3 |
|---|---|---|---|
| Hat zone (profession only) | Safari / pith helmet, khaki | Pith helmet + binoculars strap over hat | Pith helmet + binoculars around neck + khaki vest collar |
| Below neck | Key ring on a belt loop over the belief shirt | Key ring + feed-bucket strap | Key ring + feed-bucket strap + animal-tag lanyard |
| Tier read | Helmet + keys | Helmet + keys + bucket | Helmet + binoculars + tags |

**AR held prop:** feed bucket / scoop, held in the fist — OR the key ring, held up to the door anchor on the tap. Pick ONE: key ring (recommended — the passive is shutting a door, the key is the read). The bucket is the card strap only.
**TV / shop:** none.

**Collect — open source:**

| Asset to collect | Source / licence | Format / poly | Blender note | Match |
|---|---|---|---|---|
| Pith helmet / safari hat (card hat) | Sketchfab — Safari Hat / Pith Helmet, Karolina Renkiewicz — https://sketchfab.com/3d-models/safari-hat-pith-helmet-8039df7192814bf9b32875a530cd13cc | GLB, 2.3k tris | No decimate, low-poly. Licence: verify on page before download (search did not show the licence line — treat as UNKNOWN until opened). | exact — pith helmet, 2.3k tris |
| Binoculars (card strap + held alt) | Sketchfab — National Park Binoculars, Adam Tabone, CC-BY — https://sketchfab.com/3d-models/national-park-binoculars-hand-painted-37075392da5c410ab6944dcd42359a3d | GLB, 8k tris | No decimate. Attribution: Adam Tabone. "National Park" read fits Ranger too — see below, do not double-count the same file as two different items without a recolour. | exact — hand-painted binoculars |
| Binoculars (alt, low-poly) | Sketchfab — Low-Poly Binoculars, J.P Studios, CC-BY — https://sketchfab.com/3d-models/low-poly-binoculars-823ac0252502408f8edf40551f8fe705 | GLB, 8.4k tris | No decimate. Attribution: J.P Studios. | exact |
| Binoculars (alt, smallest) | Sketchfab — German binocular 6x30, MatthiasH, CC-BY — https://sketchfab.com/3d-models/german-binocular-6x30-44f9fc5ee4b04d878e5004ba1ffbb09a | GLB, 4.8k tris | No decimate. Attribution: MatthiasH. | exact — 4.8k, best poly count |
| Cage bars / enclosure | NO 3D MODEL — Unity door overlay (bars texture) + clang SFX | — | Bars appear on the door anchor for 10/20/30s, then fade. | — |
| Keys (held prop) | Quaternius Survival Pack / Kenney packs, CC0, pack-level — verify exact key file inside download | low | Recolour brass. | generic-stand-in |

**Gaps / do-not-collect:** the "Tropical Pith Helmet (White/Grey)" models found in search are marked for purchase / royalty-free paid — NOT USABLE, do not collect. The Suushimi binoculars are CC-BY-NC — NOT USABLE, excluded. Do NOT use the same National Park Binoculars file for both Zookeeper and Ranger without a recolour / different strap — pick one owner per file, or use the German 6x30 for one and the National Park pair for the other.

#### 104. Park Ranger — C106 — "Trail Signs"
**Passive (PROPOSED):** Trail Signs — ask the Director which room the monster will enter next (T1, 1×/round) / + pace (T2, 2×) / + pace + 10s early warning (T3, 3×).
**How it plays:** Director question, no gesture — same input shape as Police Officer #45 (real-or-fake noise check). The answer appears as a trail arrow on the phone + a room name, not as a new UI screen. No new gesture, no movement buff. The trail itself is a footprint / arrow particle path on the floor, not a model.
**Where it lives:** in-haunt, prediction-only. Counterpart to Hunter #39 (last node, backwards) and Bus Driver #41 (monster-free path to a room you pick) — his is forward prediction, so you can leave the room before the monster arrives, or wait in it on purpose.

| Card zone | L1 | L2 | L3 |
|---|---|---|---|
| Hat zone (profession only) | Flat-brim ranger hat, green | Ranger hat + sunglasses | Ranger hat + sunglasses + pine-tree pin on hat band |
| Below neck | Ranger badge pin on chest over belief shirt | Badge pin + binoculars strap | Badge pin + binoculars + compass on a lanyard |
| Tier read | Hat + badge | Hat + badge + binoculars | Hat + badge + binoculars + compass |

**AR held prop:** compass, held flat in the palm / fist, needle pointing to the predicted room — OR a trail signpost, planted at a room anchor. Pick ONE: compass (recommended — the passive is direction, the compass is the read). The signpost is a house anchor visual, not a held prop.
**TV / shop:** none. The predicted room is named on the phone, not on the TV.

**Collect — open source:**

| Asset to collect | Source / licence | Format / poly | Blender note | Match |
|---|---|---|---|---|
| Compass (held prop + card lanyard) | Quaternius Survival Pack, CC0 — https://quaternius.com/packs/survival.html — pack described as including a compass | FBX/OBJ/Blend, low | Extract only the compass file, verify inside download. Needle must be a separate mesh to animate it pointing. | exact (pack-level) |
| Compass (alt, museum — wrong type) | Sketchfab — Proportional compass, Virtual Museums of Małopolska, CC0 — https://sketchfab.com/3d-models/proportional-compass-4c5a3594dcd64828aa0e031d46d94bdc | GLB, 10k tris | No decimate. This is a *proportional / military* compass (rulers), not a pocket compass — listed only as the CC0 compass found. Prefer the Quaternius pocket compass. | generic-stand-in, wrong type |
| Binoculars (card strap) | Sketchfab — German binocular 6x30, MatthiasH, CC-BY — https://sketchfab.com/3d-models/german-binocular-6x30-44f9fc5ee4b04d878e5004ba1ffbb09a | GLB, 4.8k tris | No decimate. Attribution: MatthiasH. Use this one for Ranger if Zookeeper takes the National Park pair — one file, one owner. | exact |
| Trail signpost / sign | Kenney Survival Kit, CC0 — https://kenney.nl/assets/survival-kit — pack includes a signpost | GLB/FBX/OBJ, low | Extract only the signpost file, verify inside download. Blank sign, add arrow texture in Blender. | exact (pack-level) |
| Tent / campfire (room-camp visual, optional) | Kenney Survival Kit, CC0 — same pack | low | Only if a camp visual is ever added — NOT needed for Trail Signs itself. Do not collect it as a passive asset. | optional |
| Trail arrow / footprints | NO 3D MODEL — Unity particle path + arrow decal on floor | — | Arrow points to the predicted room for 10s (T3) / until entry. | — |

**Gaps / do-not-collect:** no verified CC0/CC-BY flat-brim ranger-hat-only model found this pass — hat is a 2D card hat-zone overlay / recolour of a generic hat from the Quaternius outfits pack, or Tripo it. Do NOT use the proportional compass as the pocket compass without rework — it reads as rulers, not direction.

#### 105. Pawn Shop Owner — C107 — "We Buy Anything"
**Passive (PROPOSED):** We Buy Anything — pawned items sell for +10 coins (T1) / +20 (T2) / +30 + one spent item pawned for 10 coins (T3), on top of the locked pawn formula (50% ↓10 + spent 10 flat + gold +10).
**How it plays:** TV shop only, between rounds — no in-haunt gesture at all. At the TV merchant, his pawn screen shows the bonus in the price tag (+10/+20/+30 in green) before he confirms the sale. No new gesture, no movement buff, no shop-access change: he does NOT get merchant access during a round (that stays BAAL-lance / Hacker only). His power is sell-side only.
**Where it lives:** TV room, L-formation (mystery box left, shop corner, crafting table right). Counterpart to Accountant #64 (cheaper *buying*) and Banker #65 (borrowing) — his is better *selling*, so the three money professions stack without duplicating each other: buy cheaper, borrow now, sell dearer.

| Card zone | L1 | L2 | L3 |
|---|---|---|---|
| Hat zone (profession only) | Flat cap, grey | Flat cap + jeweller's loupe over one eye | Flat cap + loupe + grey moustache / sideburns (makeup/hair) |
| Below neck | Gold chain over the belief shirt | Gold chain + pawn-ticket pin on chest | Gold chain + pawn-ticket pin + magnifier on a cord |
| Tier read | Chain | Chain + ticket | Chain + ticket + loupe |

**AR held prop:** jeweller's loupe / magnifying glass, held up to the eye — the appraisal read. In-haunt it does nothing (his passive is shop-only); between rounds at the TV it is the "appraise" tap on an item before pawning it. Do NOT give him a second held weapon — the loupe is the prop, and it is not a weapon.
**TV / shop:** his whole passive lives here. The TV shop UI needs one line per pawned item: base pawn value → +bonus → total. That line is UI text, not a model.

**Collect — open source:**

| Asset to collect | Source / licence | Format / poly | Blender note | Match |
|---|---|---|---|---|
| Gold coin (pawn value visual + coin stack) | Sketchfab — CC0 Gold Coin Blank, plaggy, CC0 — https://sketchfab.com/3d-models/cc0-gold-coin-blank-79453f714c0e46ce98fdb4f145e06462 | glTF, 624 polys | No decimate. Already in master §1 row 9 (Lakshmi Coin stand-in) — reuse the same file, retexture gold, do NOT collect a second coin. | generic-stand-in — blank coin, add motif in Blender |
| Magnifying glass / loupe (held prop + card cord) | Sketchfab search: "Realistic Magnifying Glass" in the georgina1505 collection, "Sheerluck Holmes's Magnifying Glass" — names found, NO URL / licence claimed here | GLB (verify on page) | Open the page, confirm licence before download. Do NOT ship from a name alone. If no CC0/CC-BY loupe verifies, build the loupe in Blender (torus + glass disc) — it is two primitives. | to-verify |
| Scales / balance (shop counter prop) | Kenney / Quaternius packs, CC0, pack-level — verify exact file inside download | low | Shop counter dressing only, not a passive asset. Optional. | optional |
| Price tag / pawn ticket | NO 3D MODEL — UI text + 2D ticket card on the TV shop screen | — | Ticket shows item name, base pawn, +bonus, total. | — |
| Coin clink SFX | Kenney CC0 audio packs — verify exact file inside download | .ogg/.mp3 | Play on pawn confirm. | — |

**Gaps / do-not-collect:** no verified CC0/CC-BY jeweller's loupe-only model found this pass — the loupe is the top gap for this profession. Build it in Blender (torus + transparent disc) before spending a search quota on it again. No verified flat-cap-only model found — cap is a 2D card hat-zone overlay / Quaternius outfits part, or Tripo it.

### SHARED COLLECT LIST (all five — collect once)

| Asset | Use | Source / licence | Blender / Unity note |
|---|---|---|---|
| Quaternius Universal Base Characters + Modular Outfits | Bust base under every profession accessory; hairstyles, vest/strap parts | Quaternius, CC0, pack-level — https://quaternius.com/packs/universalbasecharacters.html | Crop to bust, swap hair/vest parts per profession, recolour. Already in master §12 as the CC0 clothing-parts source. |
| Kenney Survival Kit | Compass, traps, torch, tent, campfire, signpost — shared outdoor/survival props | Kenney, CC0 — https://kenney.nl/assets/survival-kit (80 files, v2.0) | Extract only the named file, low-poly, no decimate. Pack-level, verify exact file inside download. |
| Quaternius Survival Pack | Medical kits, flashlights, axes, tents, compass, knife, traps, torch, matches — 53 props | Quaternius, CC0 — https://quaternius.com/packs/survival.html | Pack-level, verify exact file inside download. Compass + traps in this pack cover Ranger + Exterminator. |
| Kenney audio packs (SFX) | Whistle blow, spray hiss, cage clang, coin clink, paper/map rustle | Kenney, CC0 — kenney.nl/assets (Interface / Impact / RPG Audio) | Verify exact .ogg/.mp3 file inside the pack; do not ship a file you have not listened to. SFX are 2D audio, not 3D models. |
| Grain / vignette overlay | Card + AR passive FX sit under the same Cursed Footage grain/filter as the game, lower grain on the card for readability | In-game, already locked | Passive FX (spray cloud, whistle ring, cage bars, trail arrow, coin tag) are particles / 2D overlays, NOT new 3D models. Build them in Unity, do not model them. |

### COLLECT CHECKLIST (in order — highest return first)
1. **Pack pulls (do these first, they cover 4 of 5):** Kenney Survival Kit + Quaternius Survival Pack + Kenney Watercraft Kit. Extract ONLY: compass, traps, signpost, buoy, tent (optional). Re-check each pack's licence file inside the download.
2. **Sketchfab singles (verified above):** Low-Poly Mousetrap (TepidGames, CC-BY), Whistle (KnowledgeMediaSys, CC-BY, 1.9k), German binocular 6x30 (MatthiasH, CC-BY, 4.8k), National Park Binoculars (Adam Tabone, CC-BY, 8k) — pick ONE binoculars owner per profession, do not double-count. Gold Coin Blank (plaggy, CC0) — reuse the master file, do not re-collect.
3. **To-verify before download (no URL claimed):** Spray Cleaner (Siffie, CC0 per search), pith helmet licence (Karolina Renkiewicz — open the page, licence line not shown in search), magnifying glass / loupe, lifebuoy / life vest names. Open each page, confirm licence, record author + licence + date in credits, THEN download.
4. **Build in Blender, do not search again:** respirator mask, red lifeguard cap, flat-brim ranger hat, flat cap, jeweller's loupe (torus + glass disc), spray cloud / cage bars / trail arrow / coin tag (Unity particles + 2D overlays, not models).
5. **NOT USABLE — do not collect:** Tropical Pith Helmet White/Grey (paid), Suushimi binoculars (CC-BY-NC), any CC-BY-NC spray/mask/hat that turns up in search. List by name in credits as excluded, no URL treated as usable.

### DELIVERABLE + ACCEPTANCE
- The five professions in the passives master (rows 101–105, C103–C107) and the class file (y-values 101–105), in the master's format, with the passives as written above (PROPOSED until the user locks them).
- Card fit per the tables above (hat zone + below-neck accessory, tier reads at a glance).
- Assets collected per the checklist, with source URL + licence + date in the credits for every CC-BY file; no model shipped without licence verification.
- **Acceptance:** each profession's passive maps to a locked gesture (tap-to-fire / tap-in-real-space / Director question / TV shop UI); no new gesture; no movement-speed buff; no second held prop; the Pawn Shop Owner gets no round merchant access; the binoculars file has exactly one owner.

### DEPENDENCIES
- User locks the five (open locks 1–6 below). The branch can be prepared (collect list, card tables) before the lock, but nothing folds into the masters until the user locks.
- None on the Part 2 branches (reads the masters only).

### BLOCKERS / OPEN LOCKS (user to lock)
1. All five fit + asset lists above — PROPOSED, none locked.
2. Held-prop picks: Exterminator spray bottle, Lifeguard whistle, Zookeeper key ring, Ranger compass, Pawn loupe. Each profession holds ONE prop — confirm, or swap (e.g. Zookeeper feed bucket instead of keys, Lifeguard buoy instead of whistle).
3. Binoculars ownership: Zookeeper = National Park pair, Ranger = German 6x30 — proposed split, confirm.
4. Pith helmet licence: UNKNOWN until the Sketchfab page is opened — do not ship it as CC-BY/CC0 until verified.
5. Loupe / spray bottle / lifebuoy: no verified URL claimed — confirm on page, or build the loupe in Blender.
6. C-slots C103–C107 and y-values 101–105 — confirm, or re-slot.

### REFERENCES
- `profession-fit-assets-5-20261111.md` (source file — this branch reproduces it; the file is the authority if the two disagree).
- `profession-expansions-5-20261111.md` (101–105, passives PROPOSED).
- `profession-passives-master-20261109.md`, `class-system-beliefs-professions-haunt-math.md`, `3d-assets-master-20261109.md`.

### DO NOT
- Do not lock the professions — the user locks them (open locks 1–6).
- Do not ship a model from a name alone, or from an unverified licence (pith helmet, loupe, spray bottle, lifebuoy).
- Do not double-count the binoculars file — one file, one owner, unless recoloured / different strap.
- Do not use CC-BY-NC / paid models (Tropical Pith Helmet, Suushimi binoculars, any CC-BY-NC spray/mask/hat).
- Do not give the Pawn Shop Owner merchant access during a round (BAAL-lance / Hacker only).
- Do not give any of the five a second held weapon or prop.
- Do not invent a new gesture for any passive.

---

## B2-19 — Bodycam Filter Mechanics

### GOAL
Build the "Cursed Footage" / bodycam filter pipeline — the degradation stack that makes the game read as real bodycam footage — as a single URP post-processing pass + a REC/timestamp HUD overlay + the camera-rig behaviour, on the phone.

### SCOPE
The filter pipeline only: URP Volume overrides, the one-pass custom Render Feature, the REC HUD (UI overlay), the camera rig (non-AR scenes + AR adaptation), the audio layer that carries the horror, and the performance guardrails. No engine change, no new monsters, no new haunts.

### INPUTS
- Bodycam deep-research report: `research_notes/bodycam-visuals-realism-research-20261112-0030/report.md` (10 sections + ranked list + steal-first list, sources throughout). This branch condenses it; the report is the authority if the two disagree.
- "Bodycam Visuals & Realism" page (the research dossier, with the interactive Degradation Lab).
- `visual-style-recording-tv-vending.md` (locked visual pick: "Cursed Footage" — Sinister 8mm + Outlast camcorder, one URP grain/vignette/haze pipeline for all genres, tinted per genre; late reveal sound → shadow → silhouette → partial → full for 2–3s).
- `design-styles-low-frame-high-horror-20261110.md` (VHS / Found-Footage ranked #1 — PROPOSED, decision DEFERRED until visuals are built/tweaked; the filter below is built as the locked "Cursed Footage" pipeline, not as a style pick).

### LOCKED RULES
- **Visual direction (locked 2026-11-02):** consistent, accurate film grain/filter across all genres; relatively realistic but not perfectly HD — grain, lighting, smoke/haze, visual imperfections carry the look and keep frames high. Refs: Sinister film grain, Outlast film grain. Show the monster / scary bit as late as possible.
- **Grain must be animated** (time-seeded), never a still PNG, and NEVER baked into video.
- **One pass.** The degradation stack is combined into ONE fullscreen pass (UberPost-style: Distortion + Chromatic Aberration + Bloom + Color Grading + Vignette in a single pass) to minimise texture bandwidth on mobile.
- **REC HUD is UI, not post-processing.** Blinking REC dot, running timecode, battery, "NIGHT" label — a Canvas / transparent overlay, not a shader.
- **AR adaptation (locked behaviour):** in AR the phone IS the camera — do NOT add fake shake on top of real hand shake. Add micro-lag to the virtual weapon/hands and let the real phone provide the shake. This is the single most important AR-specific adaptation.
- **No CG hands ever.** The virtual layer shows hands + phone/camcorder in frame (low-poly, well-lit), with procedural sway — no full-body IK on a phone.
- **No music during gameplay** (Bodycam lesson). Sound is the monster before the reveal.

### THE PIPELINE (what to build, in order)

**1. Camera rig (free — code, not GPU).**
- Non-AR scenes: chest-height virtual camera (not eye level); lagged rotation (arms/weapon follow touch with delay); gait bob tied to steps; shake scaled by speed/stress; stumble on scare. No crosshair, no ammo counter — the weapon/sights are the aim reference.
- AR: phone-as-camera; micro-lag on the virtual weapon/hands only; no fake shake.

**2. One-pass degradation shader (the core of the look).**
- URP Volume overrides, all mobile-friendly per Unity docs: Lens Distortion (barrel, subtle in AR — strong distortion + phone movement = nausea; stronger in non-AR cutscenes), Chromatic Aberration (keep low, 0.2–0.4, except on scares/impacts), Film Grain (procedural/texture-based, animated, stronger in shadows / low light — that is where real sensor noise lives), Vignette, Color Adjustments / Tonemapping (ACES) / White Balance / Lift-Gamma-Gain (desaturate slightly, lift blacks, crush highlights for the "blown-out" bodycam grade; animate exposure — slow auto-exposure hunting — when entering dark rooms / flashlight on).
- Custom Render Feature (one pass) adding: scanlines + block/compression noise + tracking band + chroma bleed + occasional dropout frames, at low intensity. Do NOT actually encode video — fake the compression in the shader. Existing URP-ready packs do exactly this in one pass (Fronkon Retro VHS for URP/Unity 6, "Performant mode disables noise texture sampling… suitable for mobile VR"; REEBOO Retro PSX/CRT/VHS, ~0.18–0.31 ms GPU at 1080p on RTX 3060 Ti — desktop measurement, not a phone guarantee). Or build your own 1-pass shader: grain + vignette + CA + scanlines + block noise = O(1) per pixel.

**3. REC HUD (UI overlay, nearly free).**
- Blinking REC dot, running timestamp, battery, "NIGHT" mode label. Cheapest realism cue in the list — a blinking REC dot + running timecode makes any image read as "recording". Keep the HUD minimal in AR so it does not fight the real world. Asset packs exist (VHS & Camcorder Overlays: 61 transparent overlays, REC HUD, timestamps, tracking, snow — https://lowbitlab.itch.io/vhs-camcorder-overlays).

**4. One baked-lit mundane interior + one flashlight (the hero light).**
- Baked lightmaps + Adaptive Probe Volumes (APV) for indirect light on dynamic objects (Unity 6 URP: APV "supports mobile with dynamic object GI"); or legacy Light Probe Groups. Bake once, keep ONE real-time light (the phone/flashlight) dynamic. One real-time Spot Light + baked ambient; volumetric-ish cone via a cheap transparent cone mesh / light-cookie, not real volumetrics. Muzzle/flashlight flare via bloom with High Quality Filtering OFF on mobile.
- The room: a hallway/apartment — peeling paint, debris, boxes, flickering light. Mundane clutter is what the eye checks for "real place". The monster is HEARD long before it is SEEN; reveal late, in darkness + grain + flashlight sweep.

**5. Audio first (half the horror).**
- Breathing loop (close-mic), surface-dependent footsteps, reverb zones, occlusion low-pass (raycast by wall), no music, headphone mix, muffle/deafen on scare (low-pass + volume duck). Phone speakers are thin — design for headphones, and mix the monster's sound BEFORE you show it.

**6. Hands + camcorder in frame (lite True Body).**
- Hands + phone/camcorder in frame with 2–3 stressed/calm interact variants and procedural fumble (copy Bodycam's calm/stressed variants, but with 2–3 variants, not dozens). No full-body IK, no mocap — hand-keyed + procedural IK jitter + randomised variants. The variation matters more than the source.

**7. Performance guardrails from day one.**
- Render scale ~0.7–0.85 + FXAA (rendering soft reads as cheap-camera footage, not as a bug, and saves battery). 1 cascade / short shadow distance. Bloom HQ filtering off. No motion blur / Bokeh DoF. Quality tiers + runtime toggle for grain/distortion (accessibility + battery).

### RANKED TECHNIQUES (by perceived "real footage" per unit cost — the build priority)

| Rank | Technique | Cost on mobile |
|---|---|---|
| 1 | Chest-mounted, inertial, lagging camera + fisheye/wide lens — camera is a body, not a head; weapon is the aim reference; no crosshair/HUD | Free (code) |
| 2 | Deliberate degradation stack in ONE pass: grain + vignette + CA + lens distortion + blown exposure + fake compression/macroblocking | 1 fullscreen pass, cheap |
| 3 | REC / timestamp / camcorder HUD overlay (UI, not 3D) | ~Free (UI) |
| 4 | Baked lighting + one dynamic flashlight + dark, mundane, cluttered spaces; monster kept in darkness/grain until late | Bake once; 1 light |
| 5 | Spatial audio: breathing, surface footsteps, reverb/occlusion, no music, deafening/muffling on scares | Low GPU; design time |
| 6 | True Body (lite): visible hands + device, procedural sway, calm/stressed interaction variants, stumble | Animation time, not GPU |
| 7 | Photo-textured PBR materials on simple geometry (scanned surfaces, not scanned meshes) | Texture memory — keep 1K/2K max |
| 8 | Pixelated / obscured faces + silhouettes (redaction cue) | Free |
| 9 | Render-scale down + FXAA (softness as a feature) | *Saves* performance |
| 10 | Nanite / Lumen / MetaHuman / VSM (desktop stack) | Do not chase |

### DELIVERABLE + ACCEPTANCE
- **Week-1 prototype, in the order above (1–7).** Each step is independently testable; the Degradation Lab presets on the "Bodycam Visuals & Realism" page (Clean vs Full bodycam vs Mobile horror recipe) are the visual reference for the filter's target.
- **Acceptance:** the filter reads as footage (the Mobile horror recipe preset is the bar); frames hold on the weakest phone; the grain/distortion toggle works (accessibility + battery); no motion blur / Bokeh DoF in the build; the AR build adds no fake shake on top of real hand shake (verify on device).

### DEPENDENCIES
- None on the Part 2 branches (reads the research report + the locked visual-style spec). The design-style decision is deferred — the filter is built as the locked "Cursed Footage" pipeline, and the VHS/Found-Footage style pick (ranked #1, PROPOSED) can land on top of it later without rebuilding the pipeline.

### BLOCKERS
- The AR shake adaptation must be verified on a real phone (the phone's real hand shake is the baseline — do not tune it on a desktop preview).
- The design-style pick (VHS/Found-Footage vs the other 10 styles) is deferred until visuals are built/tweaked — the pipeline is style-agnostic by design, but the final grade tint per genre waits on that pick.

### REFERENCES
- `research_notes/bodycam-visuals-realism-research-20261112-0030/report.md` — the full report (10 sections, sources, confidence labels: Verified / Reported / Speculation / Not verified).
- "Bodycam Visuals & Realism" page — the research dossier + Degradation Lab.
- `visual-style-recording-tv-vending.md` — the locked "Cursed Footage" pick.
- `design-styles-low-frame-high-horror-20261110.md` — the 11 styles (decision deferred).
- Unity URP mobile post-processing docs (verified live): https://docs.unity.com/en-us/engine/6000.6/manual/post-processing-and-full-screen-effects/urp/integration-with-post-processing — most mobile-friendly by default: Bloom (HQ filtering disabled), Chromatic Aberration, Color Grading, Lens Distortion, Vignette; FXAA for mobile AA.

### DO NOT
- Do NOT chase on a phone: Lumen, Nanite, Virtual Shadow Maps, MetaHuman, hardware ray tracing / MegaLights, multi-light real-time shadows, Bokeh DoF, high-quality motion blur, 8K scanned meshes, DLSS. The grain will hide the difference — spend that budget on sound and camera feel instead.
- Do NOT claim MetaHuman, TSR, rolling shutter, or motion capture are used in Bodycam — all unverified (no source found; the v0.8 reloads are authored variants + procedural IK, not mocap).
- Do NOT put a timestamp overlay in Bodycam's name — Bodycam has NO timestamp overlay; it borrows the redaction cue (pixelated faces), not timecode. The REC/timestamp HUD is a design recommendation for this game, not a Bodycam feature.
- Do NOT actually encode video for the compression look — fake it in the shader.
- Do NOT bake grain into video, and do NOT use a still PNG for grain — animated, time-seeded, stronger in shadows.
- Do NOT add fake shake on top of real hand shake in AR.
- Do NOT use motion blur or Bokeh DoF on mobile.

---

## How the two branches sit in the plan

| Branch | Name | Depends on | Parallel group |
|---|---|---|---|
| B2-18 | New Professions C103–C107 (NEW) | User locks (open locks 1–6); reads the masters only | Wave A — run first, in parallel with the other Wave A branches |
| B2-19 | Bodycam Filter Mechanics (NEW) | NONE (reads the research report + the locked visual-style spec) | Wave A — run first, in parallel with the other Wave A branches |

Both branches continue the Part 2 update's branch map (B2-01–B2-17) and the Top Returns plan's build model: Phase 0 DECISIONS (the user locks B2-18's open locks 1–6; B2-19 needs no user decision to build), Phase 1 FOLDS (B2-18 folds into the passives master + class file once locked; B2-19 has no master fold — it is a build branch), Phase 2 BUILD BRANCHES (Waves A/B/C; Grok overseer / Nemotron coder, one active coder at a time, same 12 gates), Phase 3 GATES (nothing merges to main until the live Phase 1 PASS is witnessed).

---

## What stays PROPOSED / open

- B2-18: all five fit + asset lists (open locks 1–6 above) — PROPOSED, user to lock.
- B2-19: the design-style pick (VHS/Found-Footage ranked #1, PROPOSED, decision deferred) — the pipeline is built style-agnostic and the final grade tint waits on that pick.
- The AI-generated horror assets wave stays PARKED (Belief 22 art excepted: user-made). Nothing in B2-19 generates, buys, or bundles AI assets.

---

## Source files index (this plan's inputs)

- `profession-fit-assets-5-20261111.md` — B2-18 source (reproduced in full above; the file is the authority if the two disagree). Original upload: `workspace/user/files/profession-fit-assets-5-20261111_0_0er2.md`.
- `profession-expansions-5-20261111.md` — 101–105, passives PROPOSED.
- `research_notes/bodycam-visuals-realism-research-20261112-0030/report.md` — B2-19 source (the full report; this branch condenses it).
- "Bodycam Visuals & Realism" page — the research dossier + Degradation Lab.
- `visual-style-recording-tv-vending.md`, `design-styles-low-frame-high-horror-20261110.md` — locked visual pick + styles (decision deferred).
- `top-returns-plan-build-model-20261111.md` (§10 addendum — B2-18/B2-19 added) + `part-2-update-20261110.md` (B2-01–B2-17 branch map).
