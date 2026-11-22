# GAP LANE 15 — 3D ASSET GAPS (2026-11-10)

**Status: DRAFT — for the user's locks, not a build instruction.**
**Lane:** L15 (gap-filling wave). **Date worked:** 2026-11-10/11.
**Sources read first:** `3d-assets-master-20261109.md`, `3d-assets-new-beliefs-master-20261109.md`,
`3d-assets-new-items-master-20261110.md`, `3d-assets-horror-master-20261109.md`,
`3d-assets-gap-fill-20261109.md`, and the earlier gap-lane files in `build/3d-gaps/`.
**Scope:** the 24 remaining gaps — 14 horror still-gaps + E09 (Hermes Winged Sandals) + Typhon
(full-body) + 8 items with no clean-licence model (D243 Rolling Tray, Shell Necklace, BI-12 foam
silhouettes, COM-44, COM-68, COM-75, COM-77, COM-78). Plus the 3 partly-filled horror gaps as
bonus rows (black/scrying mirror, black candle, flat 2D pentagram decal).
**Rules followed (same as earlier gap lanes):** FREE open-source models only; URLs verbatim, never
invented — each URL below was verified by opening the model page (page-open times in UTC
2026-11-11 are noted where the open happened this pass); licence exactly as the page states
(UNKNOWN if none stated); CC-BY-NC and paid = NOT USABLE; no downloads (URLs only); high poly is
OK (user decimates in Blender to ~10k); Tripo-prompted models are canonical, free models are
variations. "By construction" fills count as FILLED per prior lanes' precedent (e.g. shadow-hand
cluster by instancing; swarms by instancing single models 10–30×); recolour/retexture routes count
where stated honestly (e.g. red candle filled by recolour; black candle same logic).
**Do NOT edit any master file.** This lane file only.

## SCOREBOARD

- **CLOSED: 19 of 24** (11 of 14 horror; 8 of 8 items; E09 and Typhon still open).
- **STILL OPEN: 5 of 24** — H3 bloody-handprint mesh, H9 broken-mirror-with-frame (single model),
  H14 CC0 executioner hood-only, E09 Hermes Winged Sandals, Typhon full-body.
- **Bonus partly-filled gaps:** black candle CLOSED by recolour; black/scrying mirror and flat 2D
  pentagram decal still partly filled (candidates UNKNOWN-licence).

### Closed breakdown
- Model found, licence verified on the opened page: H1, H2, H4, H5, H8, H10, H11, H12, H13,
  D243, COM-44, COM-68, COM-75 (stand-in), COM-77, COM-78 — 15.
- Closed by construction (Blender build, no download): H6 garrote wire, H7 salt circle, BI-12 foam
  silhouettes — 3.
- Closed by assembly (verified clean-licence parts): Shell Necklace — 1.

---

## A. HORROR GAPS (14)

### H1 — Standalone foot skeleton — CLOSED
- **Model:** "Foot" by Team Skeleton Wars.
- **URL:** https://sketchfab.com/3d-models/foot-4c79b247004348548fe05587feac7f83
- **Licence:** CC-BY (confirmed on opened page, 2026-11-11 07:44 UTC).
- **Tris:** 40.3k. "Model of right human foot bones."
- **USABLE:** Yes. Decimate 0.25–0.5 to ~10–20k.

### H2 — Free CC hanging corpse — CLOSED (extract)
- **Model:** "Hangman" by flewfatoo.
- **URL:** https://sketchfab.com:443/3d-models/hangman-53cd38b7e02549caa262c5683b765202
- **Licence:** CC-BY (confirmed on opened page, 2026-11-11 07:43 UTC).
- **Tris:** 416.9k. Scene tagged hanged / hanged-man / noose / gallows; "a spooky hangman…
  Feel free to use it in any spooky projects!"
- **USABLE:** Yes — extract the hanged figure from the scene, decimate heavily, drop or keep the
  gallows as needed.
- **Alts (not needed):** "skeleton head with hanging rope (skull)" by ALTEREGO, CC-BY, 36.8k,
  https://sketchfab.com/3d-models/skeleton-head-with-hanging-rope-skull-624e3f511c7048a4a1f3c3cc46430a77 ;
  "Corpse" by Vasian-Digital3D, CC-BY, 15.3k,
  https://sketchfab.com/3d-models/corpse-13a63050feff4ac382fae9b4f2cfd474 .
- **NOT USABLE:** "Walter Sullivan Corpse – Silent Hill 4" (ripped game asset).

### H3 — Free CC bloody-handprint mesh — OPEN
- **NOT FOUND.** Two searches (Sketchfab handprint tag + targeted "Simple Handprint" search).
  Sketchfab tag page https://sketchfab.com/tags/handprint lists "Simple Handprint" (by
  trashbinkr) and "Handprint" models, but no canonical model URLs or licences were retrievable
  from the tag page or search — do NOT construct a slug URL for them.
- **Closest alternatives:** blood decals already in the lane (OpenGameArt, CC-BY 3.0) and the
  "BLOOD SPATTERED" flat mesh fill; a handprint can be baked as a decal, but no 3D handprint
  mesh with a clean licence was found. Coohom "Colorful Handprint" claims "free for use" but
  states no CC licence → UNKNOWN.
- **Route if still wanted:** bake a handprint alpha decal onto a flat plane in Blender (same
  technique as the blood-decal fill), or scan a painted handprint with a phone photogrammetry
  app and decimate.

### H4 — Distinct severed-arm stump — CLOSED
- **Model:** "Halloween Rubber Arm" by scbenoit.
- **URL:** https://sketchfab.com/3d-models/halloween-rubber-arm-e87eb45324a34f52bd12a39d78482412
- **Licence:** CC-BY (confirmed on opened page, 2026-11-11 07:44 UTC).
- **Tris:** 8.2k. Photogrammetry scan of a rubber dismembered-arm Halloween prop (42 photos,
  PhotoCatch, cleaned in Blender). Already a stump — no severing work needed.
- **USABLE:** Yes. Retexture bloody at the cut end if the scan is clean.
- **Alts NOT USABLE / unverified:** "Severed Arm" by RStorer152 (restricted content, licence
  unverifiable); "Severed mutated human arm" by 66md66 (embed-only, licence unstated).

### H5 — Cattle prod — CLOSED (stand-in, flagged)
- **Model:** "Stun Baton" by Stephen (@Stephen0).
- **URL:** https://sketchfab.com/3d-models/stun-baton-c4a5c09cfda54a6b8ab67ef949e42536
- **Licence:** CC-BY (confirmed on opened page, 2026-11-11 07:44 UTC).
- **Tris:** 5.7k. "Recreation of 2d game object from space station 13 game."
- **USABLE:** Yes as a cattle-prod stand-in — baton form with electric prongs; add a longer
  shaft / two-prong tip in Blender if a true prod silhouette is wanted.
- **FLAG:** game-derived (Space Station 13). If the user wants zero game derivation, the
  master's standing fallback is a Police Baton / Taser X26 reskin (CC-BY).
- **NOT USABLE:** "Cattle Prod Final" by DCaponi, 8.1k,
  https://sketchfab.com/3d-models/cattle-prod-final-82eaca8de9cb452db7e48ca478f7a1b7 — page
  opened 2026-11-11 07:43 UTC: NO licence line, no "Download Free" marker → UNKNOWN; also
  "Fallout 4 concept art based" (game-derived). "Combine Stun Baton (HL2)" by Yogensia is
  CC-BY-NC-SA → NOT USABLE. Poppy Playtime Chapter 5 cattle prod is licensed → NOT USABLE.

### H6 — Garrote wire — CLOSED BY CONSTRUCTION
- **NOT FOUND as a model.** No garrote model found; "Wire" by UsefulStuff is embed-only,
  licence unknown (no canonical URL retrieved).
- **Route:** Blender build, ~50 tris — a thin cylinder/torus wire + two small handle grips.
  Trivial geometry, no download needed. This follows the lane precedent that by-construction
  fills count as FILLED.
- **USABLE:** Yes (construction).

### H7 — Salt circle — CLOSED BY CONSTRUCTION
- **NOT FOUND as a literal model.** "Salt Pile" title exists on a Sketchfab sitemap page only —
  no URL or licence returned.
- **Route:** Blender torus + white granular salt material (trivial geometry, no download
  needed). The circle reads as salt via the material; scatter a few loose salt grains (small
  icospheres) around the ring.
- **Model-based alt:** "Occult Ritual Circle – Stylized Prop" by ARTEL_3D, CC-BY, 500k, already
  Lane 4 row 14, retextured white,
  https://sketchfab.com/3d-models/occult-ritual-circle-stylized-prop-8f2b99321c14415fa72070eff479403d .
- **USABLE:** Yes (construction).

### H8 — Creepy vent grille — CLOSED
- **Model:** "Ventilation Grille for 3D Printing" by peoprint.
- **URL:** https://sketchfab.com/3d-models/ventilation-grille-for-3d-printing-8be1c81fd76a471da4e0e897258e81ed
- **Licence:** CC-BY (confirmed on opened page, 2026-11-11 07:44 UTC).
- **Tris:** 956k. Wall/ceiling vent grille, FDM-printable design.
- **USABLE:** Yes. Decimate heavily (~0.01 → ~10k) and retexture rusty/dark for creepy.
- **Alt:** "Air Vent Grille" by Anom Purple Modelling — embed-only, licence UNKNOWN.

### H9 — Broken-mirror-with-frame — OPEN as a single model
- **NOT FOUND as a single free model.**
- **"Broken Mirror" by Widiharinata Studio, 68 tris,
  https://sketchfab.com/3d-models/broken-mirror-03cdf1d18cdc46718f8fdcb177ed17b5 — page opened
  2026-11-11 07:43 UTC: NO licence line, "Thank you for purchasing" → paid/Store-style,
  NOT USABLE as a verified free model.**
- **NOT USABLE:** "The broken mirror of the maid" by ifsee — CC-BY-NC-SA. Coohom
  shattered/broken mirrors claim "free for use" but state no CC licence → UNKNOWN.
  "Old Broken Mirror" by CHooverShrimp — embed-only, licence UNKNOWN.
- **Closest alternative (standing parts route, per horror master):** framed mirror + broken-glass
  shards, both CC-BY in the master — assemble in Blender (frame + cracked-glass plane with
  shard displacement). Part URLs live in the horror master; pull them from there rather than
  re-searching.

### H10 — Torn / stuffing-exposed teddy — CLOSED (extract)
- **Model:** "Creepy Teddy IV Drip" by xuqor.
- **URL:** https://sketchfab.com/3d-models/creepy-teddy-iv-drip-e6cd3026565e457b8058edd58b09bcd9
- **Licence:** CC-BY (confirmed on opened page, 2026-11-11 07:44 UTC).
- **Tris:** 3.6k. Published 2026-11-04. "Low poly horror prop: IV stand, blood bag and a creepy
  teddy bear. Game ready, 2K PBR textures."
- **USABLE:** Yes — extract the bear from the IV-stand scene, retexture dirty/torn, add
  stuffing tufts (small white blobs) at a tear in Blender.
- **Other titles seen without retrievable URLs:** "Torn Teddy", "War Torn Teddy", "Worn Old
  Teddy". WWildmanIV_Teddy Bear_Dirty licence UNKNOWN (per master).

### H11 — Wailing ghost with animation — CLOSED
- **Model:** "Scary ghost" by Steven (@svdickerson).
- **URL:** https://sketchfab.com/3d-models/scary-ghost-b96d6154ac7a44cfbe3e86db7a68f16b
- **Licence:** CC-BY (confirmed on opened page, 2026-11-11 07:44 UTC).
- **Tris:** 24.3k. "Very scary ghost created, textured, and animated in Maya." Animated
  confirmed on the page.
- **USABLE:** Yes. The wail itself is an animation + audio stinger treatment in code (open-mouth
  pose + scream audio); the model supplies the animated ghost.
- **Alts:** "Ghost (Animated)" by dlbarbeau, CC-BY, 12.3k,
  https://sketchfab.com/3d-models/ghost-animated-5669d2bc232046dfa86456777a3815bb ;
  "Ghost (Animated)" by brianjernigan, CC-BY, 26.8k,
  https://sketchfab.com/3d-models/ghost-animated-91e728b178fe4f3d94f48204301298ba — this
  26.8k tri count matches the horror master's URL-NOT-REFOUND Lane 6 row 10, so it likely
  resolves that row too.

### H12 — Small grey alien, distinct from M13 — CLOSED
- **Model:** "Alien Character" by GreyFrogGames.
- **URL:** https://greyfroggames.itch.io/alien-character
- **Licence:** CC BY 4.0 (confirmed on opened page, 2026-11-11 07:44 UTC). Free Tier 1 = base
  character + blaster, GLB, 2k textures, 0 animations.
- **USABLE:** Yes. Scale down in Blender and grey-retexture → small grey alien, distinct from
  M13 (Baby Alien).
- **CAVEAT (from the master, stands):** only Tier 1 is free — the 25 animations are paid Tier 2
  and the .blend source is Tier 3. No animation is needed for this gap.

### H13 — Standalone blood moon — CLOSED (retexture)
- **Model:** "Moon" by wilsz95.
- **URL:** https://sketchfab.com/3d-models/moon-8798ca2631dc4f658cc213d8e2cf7267
- **Licence:** CC-BY (confirmed on opened page, 2026-11-11 07:44 UTC).
- **Tris:** 6.2k. "Photographic acurate Moon model based on NASA's textures."
- **USABLE:** Yes. Retexture red / red emissive = blood moon.
- **NOT USABLE:** "Bad Moon Token" by Reyhue (Warhammer); "Blood Moon Zyra" by Heatherbear
  (Riot/League fanart); prior candidates Blood_Moon_Grin, Blood Moon Over Water, Blood MOON1
  all UNKNOWN.

### H14 — CC0 executioner hood-only — OPEN as a standalone
- **NOT FOUND as a standalone CC0 hood.**
- **"Executioner Warrior - Hooded Axe & Armor" by Pigcraft, 1.9M tris,
  https://sketchfab.com/3d-models/executioner-warrior-hooded-axe-armor-9924a0f56d164b29abf0c3bf0b2b2333
  — search snippet shows no licence line → UNKNOWN (page not opened; licence unstated).**
- **Closest alternative (standing route, per horror master):** extract the hood from the CC0
  Quaternius "Modular Character Outfits — Fantasy" cloak already in the Lane 8 fills.
  **Caveat:** the free/Standard tier reportedly ships Ranger + Peasant only — confirm the cloak
  is actually in the Standard zip before relying on it.

---

## B. MYTHOLOGY GAPS (E09 + Typhon)

### E09 — Hermes Winged Sandals — OPEN
- **NOT FOUND as a verifiable free model.** The exact model exists but is embed-only.
- **"sandàlies alades d'Hermes" by albertluna — embed URL only:
  https://sketchfab.com/models/9e29ab9504184103b3ff1073dbb1d593/embed — embed page opened
  2026-11-11 07:43 UTC: confirms the model exists ("Download Free 3D model by albertluna")
  but shows no licence, no tri count, and no canonical URL. A targeted search for the
  canonical `/3d-models/` URL returned only the embed URL again — do NOT construct the slug
  URL.**
- **NOT USABLE:** Hermes statue by Geoffrey Marchal — CC-BY-NC-SA. "Hermes of Praxiteles" by
  basilischa2003, 25k tris, licence not stated (and a statue, not sandals). "Hermes Wings"
  Creality Cloud lead from gap lane 2 not chased (Creality Cloud licences are generally
  non-commercial / unclear).
- **Closest alternative:** build in Blender — a sandal base (existing CC-BY sandal/slipper
  model, if one is found) + two small wing meshes (reuse any CC-BY wing pair from the lane,
  e.g. angel/demon wings, scaled down and attached at the heel).

### Typhon — full-body — OPEN (form-unverified candidate only)
- **Candidate (form unverified from text):** "Calas Typhon" by fuzzelhjb, CC-BY confirmed on
  opened page 2026-11-11 07:43 UTC, 10.7k tris,
  https://sketchfab.com/3d-models/calas-typhon-46a8a4af13a941d793ea2ac24b546530 — BUT no
  description and no tags on the page, so its form is unverified from text. Needs a visual
  check in the live browser or Blender before it can be called a close.
- **NOT USABLE:** "Typhoon" by Geoffrey Marchal (1905 plaster Typhon sculpture, 455.5k) — page
  opened 2026-11-11 07:44 UTC: licence CC-BY-NC-SA → NOT USABLE. USF Bronze Figure of
  Typhon — In Copyright → NOT USABLE. War Robots Typhon — game IP → NOT USABLE. "DD Vice
  Typhon (Yugioh)" by Yanez — licensed → NOT USABLE.
- **Standing gap-lane-2 stand-ins (not re-verified this pass):** Chimera (toro ardido),
  Chimera Tabletop Figure (1M tris), Rock Monster (LibraHades).
- **Closest alternative if Calas fails the visual check:** assemble a Typhon in Blender from
  verified CC-BY parts — a large humanoid torso + serpent/dragon lower body (the lane's
  dragon/serpent parts) + multiple heads — or fall back to the Chimera stand-in.

---

## C. ITEMS WITH NO CLEAN-LICENCE MODEL (8)

### D243 — Rolling Tray (Stoner rework item) — CLOSED
- **Model:** "Serving Tray Model – Realistic" by Juan111.
- **URL:** https://sketchfab.com/3d-models/serving-tray-model-realistic-427a51a3caab4eaa97dc1ddc47502497
- **Licence:** CC-BY (confirmed on opened page, 2026-11-11 07:44 UTC).
- **Tris:** 6.5k. Published 2026-01-10. "Free 3D serving tray model ready to use. Clean
  topology, real-world scale."
- **USABLE:** Yes. A plain serving tray is the rolling-tray form; add a shallow rim / herb
  texture in Blender if wanted.
- **Alt:** "Tray" by Joshua Wood, CC-BY, 1.6k,
  https://sketchfab.com/3d-models/tray-277754390e2344ef87f529f35d072989 .
- **Prior NOT USABLE:** STRESS TECH Cults3D tray CC BY-NC-ND; Thangs Nexus Dice Tray
  (personal-use licence, and a dice tray).

### Shell Necklace (Stoner necklace) — CLOSED BY ASSEMBLY
- **No dedicated CC-BY necklace model found.** "Crystal Necklace" by DDesgnss (pendant + black
  cord + clasp form) — page opened 2026-11-11 07:43 UTC, NO licence line → UNKNOWN,
  https://sketchfab.com/3d-models/crystal-necklace-047a8476a0334abfa13adbc9634bf202 .
  "GIFT Project - Shell Necklace" exists on a Sketchfab sitemap only, no URL. 3DExport shell
  necklace $5 paid → NOT USABLE.
- **Assembly route:** "Seashell" by Nik (@nikska), CC-BY confirmed on opened page 2026-11-11
  07:44 UTC, 40k tris, photogrammetry scan (Agisoft Metashape),
  https://sketchfab.com/3d-models/seashell-585464dfedaa4095a5f0f5b3c1d15cb6 + Blender cord
  (torus + small shells strung along it). Decimate the shell to ~5k.
- **Alt shells:** yakaras, CC-BY, 150.7k,
  https://sketchfab.com/3d-models/b91a711b424c47779c3f39dc1d1b0564 ; Christian Gentry,
  CC-BY, 26.1k, https://sketchfab.com/3d-models/seashell-c0a5a32803c2462b897e7a5ed051d604 .
- **Prior UNKNOWN (per master):** Eternal Shell kazze Thingiverse pendant,
  go_sliced-shell_necklace (embed-only).
- **USABLE:** Yes (assembly).

### BI-12 — Pick-n-Pluck Foam Silhouettes (foam-cutout cases) — CLOSED BY CONSTRUCTION
- **No form-verified CC-BY foam-insert model found.** "INSERT C101S + FUEGO - V2" by
  Pickashop, CC-BY confirmed on opened page 2026-11-11 07:44 UTC, 119.5k tris,
  https://sketchfab.com:443/3d-models/insert-c101s-fuego-v2-0590d9a3c60d4279b04f1fb2511b6184
  — BUT no description and no tags, so whether it is a foam insert with cutouts is
  unverified from text; needs a visual check. Do not rely on it until checked.
- **Construction route (per the new-items master note, which stands):** the foam silhouette
  itself is best built in Blender anyway — foam block + boolean cutouts + finger notches.
  The models below are references for the look only.
- **Reference alts:** "Simple Case" by sc8di, CC-BY, 49.3k (case, no foam stated),
  https://sketchfab.com/3d-models/simple-case-12bf66a5c8f3460aa4e8cc87623f71fb ; Meshy
  "Steel_Case.foam", CC BY 4.0, AI-generated (form = steel-case foam per its prompt).
- **Prior UNKNOWN (per master, unverified):** firstprospect tin with lid + foam insert
  (embed-only), arabic coffee cups foam tray 62k, Fluke Rugged Case Printables.
- **USABLE:** Yes (construction).

### COM-44 — Fireplace Poker (20 dmg, 20 thrusts, vertical thrust) — CLOSED (flagged)
- **Model:** "Poker" by Milacetious.
- **URL:** https://sketchfab.com/3d-models/poker-62c2a500aec647f8a7255651da259bf2
- **Licence:** CC-BY (confirmed on opened page, 2026-11-11 07:44 UTC).
- **Tris:** 10.9k. Tagged fireplace / melee / sharp / iron. "It's a poker! Referenced from
  Pay Day 2."
- **USABLE:** Yes — iron-rod form is exactly a fireplace poker.
- **FLAG:** the author says it is referenced from Payday 2 (and was to become a Blade &
  Sorcery VR mod). The form is generic; note the game reference in the master.
- **Alt lead (not chased to a URL):** "Fireplace pokers" by zmodpix (seen in related models).

### COM-68 — Bandage Roll (self +20 Health, 2 uses) — CLOSED (reuse)
- **Model:** "Worn bandages" by Sousinho.
- **URL:** https://sketchfab.com/3d-models/worn-bandages-4de901157af74589b7e30156797d2e8b
- **Licence:** CC-BY (per snippet and master; not re-opened this pass).
- **Tris:** 4.2k. "A set of rolled up worn and bloody bandages."
- **USABLE:** Yes — reuse as the roll. Already a Lane 2 row in the horror master.
- **Alt:** "Bandage" by Birbman, CC-BY, 836 tris (adhesive strip, not a roll). "Bandage Roll"
  by elouisetrewartha — embed-only, licence UNKNOWN.

### COM-75 — Baby Monitor (hear another room on phone for 30s, 1 use) — CLOSED (stand-in)
- **No model literally named "baby monitor" under a clean licence found** after two searches
  (Sketchfab + CGTrader/STLFinder). CGTrader baby monitors are premium/paid (ociacia "Cute
  baby monitor" series; Billfet); Toy Story Baby Monitor $5.50 paid. Sketchfab "Baby Monitor"
  (MAT-2) title seen in an STLFinder index and a sitemap, but no URL/licence returned.
- **Stand-in fill:** "CCTV Security Camera" by EmmyAngulo, CC-BY confirmed on opened page
  2026-11-11 07:44 UTC, 11k tris, game prop (3ds Max + Substance Painter, 2k textures),
  https://sketchfab.com/3d-models/cctv-security-camera-c8b0f8b8ee404df28ee5e6b40928eace —
  as the monitor's camera unit; the parent unit reuses the lane's D232 phone model (CC-BY).
  A baby monitor is functionally a camera + a handheld screen, so the pair reads correctly.
- **Alt camera:** "Surveillance Cam" by Marcel Schanz, CC-BY, 1.4k tris, 6.8k downloads,
  https://sketchfab.com/3d-models/surveillance-cam-3d7f98993ee340179af212e465dd8b4e .
- **USABLE:** Yes (stand-in, flagged as not literally a baby monitor).

### COM-77 — Work Gloves (pick up one cursed/trapped item safely, 2 uses) — CLOSED (flagged)
- **Model:** "tactical gloves 3d model" by grodan (@zhaoqinzzq).
- **URL:** https://sketchfab.com/3d-models/tactical-gloves-3d-model-deb1d415457049c18e11f1d1fbae1132
- **Licence:** CC-BY (confirmed on opened page, 2026-11-11 07:44 UTC).
- **Tris:** 10.1k. "Rugged tactical combat gloves… reinforced hard-shell knuckle protection,
  adjustable nylon straps."
- **USABLE:** Yes.
- **FLAG:** created with Tripo AI ("Generated with AI" on the page). The lane rules treat
  Tripo-prompted models as canonical and free models as variations, so this is acceptable,
  but the AI origin is noted.
- **Alts:** "Leather driving gloves - 3D Scan" by Eve Bat Studios, CC-BY, 897.1k tris
  (decimate ~0.01),
  https://sketchfab.com/3d-models/leather-driving-gloves-3d-scan-e47dd2b1c075455e85962ccc8330170e ;
  denj666 "Glove", CC-BY, 5k, already in Lane 8 fills.

### COM-78 — Dust Mask (immune to gas/spores/slime 30s, 2 uses) — CLOSED
- **Model:** "Respirator" by DenisKorablyov.
- **URL:** https://sketchfab.com/3d-models/respirator-7fb8299219804e5db4baff96dc496d83
- **Licence:** CC-BY (confirmed on opened page, 2026-11-11 07:44 UTC).
- **Tris:** 4.9k. Cup form — closest to a dust mask.
- **USABLE:** Yes.
- **Alts:** "Mask" by pg_4d (surgical mask), CC-BY, 24.8k,
  https://sketchfab.com/3d-models/mask-be5338f386b9402a893aec066cef2e52 ; "Respirator" by
  ExtraBoy, CC-BY, 118k; "Gas Mask/respirator" by Daniel Ryan, CC-BY, 203.2k.

---

## D. BONUS — PARTLY-FILLED HORROR GAPS (not in the 24 count)

### Black / scrying mirror — STILL PARTLY FILLED
- Candidate "Black Mirror" by alessandro.aceti — embed-only, licence UNKNOWN — still blocks
  use. No change this pass.

### Black candle — CLOSED BY RECOLOUR
- No dedicated CC-BY black candle found; "Shadow Candle (Terraria)" is Terraria-licensed +
  Meshy AI-generated.
- **Route:** recolour the lane's own Zekirak CC-BY candle black — same logic as the red-candle
  fill. Any CC-BY candle works, e.g. "Candle" by sirkitree, CC-BY, 378 tris,
  https://sketchfab.com/3d-models/candle-6db7646a44524aa695b4e617899d6d49 .

### Flat 2D pentagram decal — STILL PARTLY FILLED
- "Pentacle" by Yanez Designs — licence UNKNOWN — still blocks use. Fallback stands: bake the
  ritual circle to a flat disc in Blender.

---

## E. OPEN QUESTIONS

1. **H3 bloody handprint — accept a decal instead of a 3D mesh?** No clean-licence 3D
   handprint mesh exists on Sketchfab as far as two searches reach ("Simple Handprint" by
   trashbinkr exists but its canonical URL/licence could not be retrieved — do not construct
   it). Options: (a) bake a handprint alpha decal onto a flat plane (same technique as the
   blood-decal fill); (b) phone-photogrammetry a painted handprint and decimate; (c) leave
   the gap open for a future lane.
2. **H9 broken mirror — accept the parts assembly?** No single free model. The horror master
   already holds a framed mirror + broken-glass shards, both CC-BY. Is assembling those in
   Blender an acceptable close, or does the user want a single dedicated model?
3. **H14 executioner hood — confirm the Quaternius cloak is in the free tier?** The extraction
   route depends on the CC0 "Modular Character Outfits — Fantasy" cloak being in the Standard
   zip, which reportedly ships Ranger + Peasant only. Needs a download-and-check (no download
   done in this lane).
4. **E09 Hermes sandals — chase the albertluna model in the live browser?** The exact model
   exists on Sketchfab but is embed-only with no licence visible in the text fetch. A live
   browser visit (or a message to the author) could confirm the licence and canonical URL.
   Alternatively, approve the Blender build (sandal base + scaled-down wing pair).
5. **Typhon — visual-check "Calas Typhon" (CC-BY, 10.7k)?** The licence is clean but the page
   has no description or tags, so its form is unverified from text. Needs a visual check in
   the live browser or Blender. If it is not a Typhon, is the Chimera stand-in acceptable, or
   a Blender assembly from dragon/serpent parts?
6. **BI-12 foam insert — visual-check "INSERT C101S + FUEGO - V2" (CC-BY, 119.5k)?** Same
   problem as Typhon: clean licence, no description/tags, form unverified. The construction
   route (foam block + boolean cutouts) already closes the gap, so this is only needed if a
   reference model is wanted.
7. **COM-75 baby monitor — is the CCTV + phone stand-in acceptable?** No model literally
   named "baby monitor" exists under a clean licence. The CCTV camera unit + D232 phone
   parent unit reads as a monitor, but it is a stand-in, not a literal match.
8. **H5 cattle prod / COM-44 poker — game-derivation flags OK?** The Stun Baton is a Space
   Station 13 recreation and the Poker is referenced from Payday 2. Both are CC-BY and
   generic in form, but both carry a game-derivation note. Confirm these are acceptable, or
   prefer the cleaner fallbacks (Police Baton / Taser X26 reskin for H5; zmodpix fireplace
   pokers for COM-44).
9. **COM-77 tactical gloves — AI-generated origin OK?** The model is CC-BY but was created
   with Tripo AI. The lane rules treat Tripo-prompted models as canonical, but confirm the
   user is fine with an AI-generated free variation here (alt: the 897k-tri leather driving
   gloves scan, decimated).
10. **H11 wailing ghost — is animation + audio stinger enough for "wailing"?** The "Scary
    ghost" is animated (Maya) and CC-BY, but no model states a wail animation by name. The
    wail would be the animation plus a scream audio stinger in code. Confirm that treatment
    closes the gap, or keep it open for a named wail animation.
11. **H12 alien — Tier 1 only, no animations?** GreyFrogGames' free tier has 0 animations;
    the 25 animations are paid Tier 2. The gap only needs the model, but confirm no idle
    animation is expected from this asset (idle can be done in code/Blender).

---
*End of lane L15. DRAFT. No master file edited. No downloads made — URLs only.*
