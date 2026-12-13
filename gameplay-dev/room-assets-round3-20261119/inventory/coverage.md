# Round 3 asset inventory coverage - 2026-11-19

Target verified: `D:/AR-Party-Horror`. Sources: the 758-page design PDF, Appendix A pages 491-683 (193 pages inclusive), Appendix B starts at page 684, the Lane 15 gap note, the local asset-lab manifest and credits, and the asset-lab README.

## Coverage and confidence

- `local-library.json` fingerprints all **639 immediate files** in Downloads using GLB/GLTF/FBX/OBJ extensions: 638 GLBs plus one OBJ, 2,911,859,415 bytes total. Each row has full path, bytes, SHA-256 stable ID, parser fields, generator, extensions, URIs, mesh/primitive/skin/animation/image counts and texture dimensions where decoded. All 638 GLBs parsed without error and carry `asset.generator=Tripo`, `asset.version=2.0`; this metadata proves the exporter label only, not who authored them, which prompt/model they represent, or the license. There are no identical SHA-256 duplicates and no declared external buffer/image URIs in the GLBs. Fifty-three GLBs contain 145 embedded image records; decoded images total 480,247,808 pixels.
- Parser-valid is not render-qualified: 0 models were visually inspected or runtime-qualified in this inventory. Every model remains blocked from admission until visual fit, supported GLTF handling/performance, and rights are reviewed. No commercial-use license is inferred. OBJ has a text count only and is not loader-qualified.
- `local-candidates.json` contains 23 filename-hit rows prioritized around H6/H7/H9 and D209/D270/D279. These are discovery leads only: the role is a search term, not an item/haunt assignment. Tripo node UUID names are exporter internals, not semantic labels. Garlic Braid and Salt Circle have no exact local filename; braided bread and salt bag are explicitly false-positive possibilities.
- `D:/Bestiary-Studio/assets/bestiary` contains 0 GLB/GLTF/FBX/OBJ files in the bounded scan. Bestiary README/docs describe its independent 2D PNG art/catalog system. It is not an eligible 3D asset source here.
- `D:/Tripo Pilot` contains one `attempt1.glb`; project README/log/evaluation identify this as a MYR5 figure experiment copied from `MYR5-launch/creature/models/pearl.glb`. That is separate pilot provenance and does not establish provenance for the 638 Downloads-root GLBs. The attempt's evaluation says to keep the modular baseline; it is not a haunt candidate.
- Existing gameplay asset lab also has 8 Polyfork starter GLBs, separately retained in `asset-inventory.json`; the README records 84/84 viewer checks on 2026-11-15. This round did not rerun or device-check that integration. Their local credits state CC BY 4.0. No pouch-to-D-item mapping is made.
- The original PDF Appendix A pages 491-683 (193 pages inclusive) remain in `asset-inventory.json` as source text. Printed PDF links have 0 annotations and are extracted from text; same-page item IDs and URLs are not paired. The source's 497 rows / 629 URLs / 188 UNKNOWN / 108 NOT USABLE values are merely source-reported totals, not a parsed or verified table catalog. Appendix B starts page 684 and is the Tripo prompt index.

## Acquisition queue status

See `acquisition-candidates.json` for individually sourced candidates and gaps, including the current H6, H7 and H9 haunt monsters/props and D209, D270 and D279. Printed PDF source license and match claims are kept as claims from the 2026-11-10 draft research, not current page verification. Verify the license and model identity before downloading.

- H6: Dracula (M25) and werewolf (M27) have exact-match candidates in Appendix A; Camazotz (M26) remains an explicit monster gap.
- H7: Leviathan (M29) and Kraken (M30) have candidates; H7-2 calls for M30 Kraken. H7-3 title mentions Arachne but its Monster field is ?, so M31 is only a thematic candidate, not a confirmed mapping.
- H9: dark wizard (M33) has a source candidate; Sidhe (M34) is an explicit gap; Bridge Troll (H9-3) can be compared with M35, but the haunt summary does not specify M35.
- Related horror house props, not assigned to H9-1/2/3: the source still calls broken-mirror-with-frame open; broken-glass shards are a CC-BY part candidate, but this is only a parts route and still needs a framed-mirror part/source. Black/scrying mirror candidate remains UNKNOWN and blocked.
- D209 The Brick: a CC-BY cinderblock/concrete-brick reuse candidate is printed on page 577; source says retexture red. This is a candidate, not a local GLB.
- D270 Garlic Braid and D279 Salt Circle are draft additions outside the asset table's D201-D260 new-items coverage. No item-specific asset URL is identified for either. D279 can use the separately documented Lane 15 construction route (torus/material), but do not call it a sourced model.
- Lane 15 DRAFT scoreboard: 19/24 closed, 5/24 open (H3, H9 single-model mirror, H14 standalone CC0 hood, E09, Typhon). Bonus: black candle closed by recolour; black/scrying mirror and flat pentagram decal partly filled with UNKNOWN candidates. These are reported outcomes, not revalidated.

## What to acquire next

1. First visually inspect only the filename candidates selected for the current H6/H7/H9 slice; local Tripo output names are not proof of a match. Use `acquisition-candidates.json` for source-page comparisons. Keep M26 and M34 open if those haunts need them.
2. For H9 broken mirror, verify/obtain a framed mirror part and use the printed CC-BY broken-glass part only after checking current page terms. Do not use the UNKNOWN black-mirror candidate without a clear license.
3. Decide if D270 Garlic Braid or D279 Salt Circle is in the current playable content, then search only the needed asset; D279's documented procedural construction may avoid a model download.
4. For D209, compare the local brick filename candidates against the PDF cinderblock reuse model, then verify provenance/license before reuse/retexture.

No models were downloaded. No item-to-model mapping was invented. The JSON retains the source pages for audit and the queue records the page snippets, printed source status, and exact URLs where the source provides them.
