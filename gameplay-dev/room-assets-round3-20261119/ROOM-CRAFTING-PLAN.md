# Room crafting plan: Ash Hall and Ritual Reversal

2026-11-19. **Design preparation only.** Two bounded, numerically checked dressing arrangements are ready to author after the frozen implementation clears its existing review gates. This document is not Sol acceptance, a source change, a saved room or a new haunt definition.

Target: `D:/AR-Party-Horror`, existing dirty `master` base `4e9c21f`, no remote. Both plans use the immutable authored 12m × 12m rooms and their original revision-0 anchors. They retain the original eight model instances, identities and transforms exactly, then add four Downloads models per room: **12 objects each**, below the existing 32-object limit. No wall, furniture, collision, occlusion, graph, gameplay item, phone or mapping data changes.

The useful distinction is spatial: Ash Hall has a tall eastern silhouette with a low creature in the southwest pocket; Ritual Reversal reverses the visual weight, using a tall western silhouette and a broad, low eastern form. The middle routes and objective nodes remain readable. All actor-shaped objects in this proposal are **static decorative scene studies**, not spawned enemies, interaction targets or a claim to match a sourced boss identity.

## Evidence and limits

Read `CONTRACT.md`, `SOL-SPEC.md`, `library-preflight.json`, `inventory/curation/CURATION.md`, the earlier `inventory/visual-review/` original-material sheet, the actual original room contract and current frozen dressing storage/registry. The two original-material sheets were visually inspected. Downloads intent is now explicitly confirmed in `USER-CONFIRMATION.md`; earlier pending-folder notes are historical.

Executed plan-only checks are recorded in [ROOM-CRAFTING-PLAN.validation.json](ROOM-CRAFTING-PLAN.validation.json). For each complete 12-object arrangement, the existing `D.validate` passed against the corresponding original room; original `validateRoom` passed; all eight fixture objects compare unchanged; the actual source hash/byte size of all 14 distinct selected GLBs matched the registry; and the seven input source/evidence hashes remained unchanged during validation. This validates proposed numbers against the current frozen spatial validator, not the implementation's complete acceptance gates.

The existing actual Chromium preflight records successful GLTFLoader parse, bounds and WebGL draw for all selected source models. The assembled proposed rooms were **not newly rendered** during this plan check. Exact source bounds, full sidecar payloads, per-object world boxes, input hashes, asset IDs and the two rejected earlier candidates are in the JSON. The model normalization, grounding/blobs and Author/Active display still need their existing reviewed implementation and later visual acceptance.

Use these placements against base anchors only. If Ian has moved named anchors, load the current room and use the approved recovery/revalidation workflow; these numbers do not authorize overwriting his saved room or assuming its revision is zero.

## Model palette

All six additions are locally available Downloads GLBs already in the catalog. Their source bounds below are measured Three.js rest-pose W/H/D in source units, **not real measured object dimensions**. Author size then uniformly scales their longest dimension to the stated meter size. All six are static, have zero source materials/images and zero animations; current appearance is the loader's plain fallback under the harness lights. Their source minimum Y is zero. The source GLBs are not repainted, rigged, re-exported or copied by this proposal.

| Key | Exact Downloads file | Stable model ID | Measured source W/H/D |
| --- | --- | --- | --- |
| C | `vampire count 3d model.glb` | `sha256:7c404a746cee6aa5b2065271e3e4fbb0dcf3844eb295c3568a64637e35199ddd` | 0.307816 / 0.980377 / 0.453766 |
| S | `giant spider monster 3d model.glb` | `sha256:82191e55c49f24f4ab210296435ac0e0fed6bf12961857f0a91009e5afefd690` | 0.849731 / 0.448746 / 0.980499 |
| W | `fantasy wizard 3d model.glb` | `sha256:772f9fa0696a90761528f0bf731e0573cf920e0d66ba62cad5fe8a026a17ba74` | 0.459335 / 0.977905 / 0.899719 |
| K | `kraken monster 3d model.glb` | `sha256:29ef95f8fc80dd5fa113519de4c3b9520e9c9f0a60c65e4d8e91182b99df53da` | 0.897369 / 0.661743 / 0.982544 |
| G | `burning sage bundle 3d model.glb` | `sha256:bb5f9166132653ac4c24e272f10cb595a43e0f3858a3f8e65edadb7678027dab` | 0.367767 / 0.979126 / 0.342697 |
| M | `bagua mirror 3d model.glb` | `sha256:81e7fc098f3c4dfe83a252b2d784daab636ddda1f784d24f1fb80537c4eb18f3` | 0.230354 / 0.977844 / 0.978821 |

Curation supports a cloaked humanoid, a clearly organic spider, a tall robed/staff silhouette, and a low tentacled creature. It does not establish Dracula, Camazotz, a playable Kraken, Typhon, a dark-wizard boss, a named belief item or any corresponding runtime identity. The sage's modeled smoke/flame shape is static geometry: it emits no light or particles. The Bagua form is a floor-standing decorative study here; it does not become a reflective or ward-enabled gameplay mirror. Its thin width explains the substantial footprint change when rotated 90°.

The eight retained assets keep their original Polyfork attribution and CC BY 4.0 records. Downloads retain `User-local source; commercial clearance not established`. This plan uses the authorized local workflow and grants no new model distribution, commit or production-rights claim.

## Coordinate and size rules

Right-handed meters: +X right, +Y up, -Z forward; authored floor top Y=0. Every offset is `[X,0,Z]` from the named role, with X/Z within ±3m. Every new model's measured minimum Y is grounded to floor Y=0 after uniform scaling. `sizeMeters` is the longest dimension **before yaw**, not height or the final rotated AABB width. Yaw values below are degrees around +Y; store radians: 90° = `1.5707963267948966`, 180° = `3.141592653589793`, 0° = `0`.

Reported W/H/D are the conservative world AABB sizes used by the current validator. Exact unrounded values are in the JSON. A 1m spider is only about 0.458m tall, while the 1.8m count and wizard are 1.8m tall. None uses arbitrary floating height or furniture support.

## Ash Hall A: eastern silhouette, low southwest detail

Use `minotaur-room-a`, frame `a` repeated 64 times, base room revision 0. The main allowed graph crosses the northern and middle room, with the table at X3–4.5 / Z3.4–4.8 and cabinet at X7.8–9.3 / Z6.4–7.4. Keep those fixed objects and their sightline effects intact.

| New object ID | Model | Named role | Offset X/Y/Z (m) | Size (m) | Yaw | Resolved floor X/Z (m) | World W/H/D (m) |
| --- | --- | --- | --- | ---: | ---: | --- | --- |
| `dress-plan-count` | C | `tribute-door` | `[2.2,0,1.3]` | 1.80 | 180° | 10.20 / 3.30 | 0.565 / 1.800 / 0.833 |
| `dress-plan-spider` | S | `corner-b` | `[2.1,0,0.5]` | 1.00 | 0° | 4.10 / 8.50 | 0.867 / 0.458 / 1.000 |
| `dress-plan-sage` | G | `mouth` | `[2,0,3]` | 0.45 | 0° | 10.00 / 8.00 | 0.169 / 0.450 / 0.158 |
| `dress-plan-mirror` | M | `corner-b` | `[1.25,0,1.4]` | 0.65 | 0° | 3.25 / 9.40 | 0.153 / 0.649 / 0.650 |

The count's tall narrow form occupies the east-side open pocket, away from the actual tribute-door role and the forbidden cellar-mouth point. It gives the right edge a readable vertical mass without putting a fake antagonist on the objective marker. The spider stays low in the southwest pocket beyond the diagonal corner-b → spine route, rather than spreading legs into that route. The narrow mirror sits farther south/west of it, giving this pair a staggered depth instead of a wall of props. The small sage study sits east of the cabinet and away from the sealed anchor; it is a background accent, not a collectible or ritual trigger.

These placements preserve open space around the northern role chain and the central spine/mouth junction. The original small perimeter props remain the common scale/readability scaffold. The scene does not need new fog, darkening, torch logic or animated threats to demonstrate the difference between its tall and low silhouettes. The white untextured additions will presently read like sculpture/maquette studies; a finished decayed or bloody surface is not supplied by these files.

## Ritual Reversal B: western height, broad eastern form

Use `minotaur-room-b`, frame `b` repeated 64 times, base room revision 0. Its role chain reverses toward Z10, the existing altar box is X9–10.5 / Z2.5–3.8, and the bench is X8.5–10.2 / Z8.5–9.3. Those boxes retain their current meanings and geometry; this plan does not assign a ritual, shop or crafting mechanic to either.

| New object ID | Model | Named role | Offset X/Y/Z (m) | Size (m) | Yaw | Resolved floor X/Z (m) | World W/H/D (m) |
| --- | --- | --- | --- | ---: | ---: | --- | --- |
| `dress-plan-wizard` | W | `corner-a` | `[1.6,0,1.4]` | 1.80 | 90° | 3.60 / 8.40 | 1.656 / 1.800 / 0.845 |
| `dress-plan-kraken` | K | `mouth` | `[0.6,0,-1.7]` | 1.80 | 0° | 8.60 / 5.30 | 1.644 / 1.212 / 1.800 |
| `dress-plan-sage` | G | `corner-b` | `[2,0,1.1]` | 0.45 | 90° | 4.00 / 5.10 | 0.158 / 0.450 / 0.169 |
| `dress-plan-mirror` | M | `mouth` | `[-0.8,0,0.7]` | 0.65 | 90° | 7.20 / 7.70 | 0.650 / 0.649 / 0.153 |

The tall robed form moves the room's visual weight to the west, inside a gap between routes rather than on the corner-a interaction point. Its 90° turn exposes a wider, shallower silhouette in the plan. The tentacled form occupies the eastern open pocket between the altar and the middle role chain; it remains well clear of the existing headstone, lantern and bench. This makes the room distinct from A through composition and silhouette, without substituting the source monster for H7 or H9.

The sage is small and separated from the corner-b → spine path. The mirror is turned across the east-middle pocket, outside the spine → mouth route and the diagonal spine → tribute-door route. Its shallow depth makes this placement possible; it must not be enlarged or rotated casually, since its clearance margin is modest. Keep objective markers, actors and actual hold controls visually stronger than this decorative study. No mirror surface effect, ward mechanic, reflective shader or new light is implied.

Yaw values are reproducible starting orientations, not a verified facing/eye-line specification. The actual Author preview should confirm their silhouette from its current camera before the arrangement is saved.

## Retained original eight: exact common scaffold

These are the existing fixture objects, not replacements. All have yaw 0°. Their stable IDs are `dress-` plus the asset ID shown. The full sidecars in the validation JSON contain their exact roles, offsets and unchanged object fields.

| Original asset ID | Size (m) | A: role / offset X,Y,Z | B: role / offset X,Y,Z |
| --- | ---: | --- | --- |
| `arched-black-cat-407cf6` | 0.55 | hall / `[-1,0,-1]` | corner-b / `[-1,0,-3]` |
| `bubbling-tripod-cauldron-124e15` | 0.55 | hall-fork / `[-1,0,-1]` | corner-b / `[2,0,-3]` |
| `carved-headstone-09d9f8` | 0.55 | tribute-door / `[-1,0,-1]` | mouth / `[-1,0,-3]` |
| `cemetery-lantern-post-fed352` | 0.55 | tribute-door / `[2,0,-1]` | mouth / `[2.5,0,-2.4]` |
| `coffin-prop-d62082` | 0.60 | corner-b / `[-1,0,2.4]` | corner-b / `[-1,0,-2]` |
| `coin-pouch-be4dd8` | 0.16 | corner-b / `[2,0,2.4]` | corner-b / `[2,0,-2]` |
| `copper-coin-b4ebbb` | 0.12 | mouth / `[-1,0,1]` | mouth / `[2.6,0,-0.8]` |
| `giant-yard-skeleton-770f04` | 0.85 | mouth / `[2,0,1]` | tribute-door / `[2.7,0,-0.2]` |

The decorative coin/pouch still have no pickup/economy meaning, lantern no additional gameplay light, cauldron no crafting meaning, and skeleton no boss binding. None of the models supplies D209 Brick, D270 Garlic Braid or D279 Salt Circle art. The reviewed brick wall and braided bread candidates were deliberately excluded because their actual forms do not match those items; the robotic spider and playful octopus were also excluded in favor of the screened organic silhouettes.

## Placement validation and resource result

| Check | Ash Hall A | Ritual Reversal B |
| --- | --- | --- |
| Current complete dressing validator | PASS, 12 objects | PASS, 12 objects |
| Original immutable room contract | PASS | PASS |
| Original eight objects retained exactly | Yes | Yes |
| Selected source bytes | 3,124,812 | 3,128,352 |
| Registry estimated active resources | 4,393,772 bytes / 4.190 MiB | 4,400,928 bytes / 4.197 MiB |
| Existing DEV estimate budget | Below 512 MiB | Below 512 MiB |

Each complete layout was checked for full transformed bounds, fixed geometry, allowed-route clearance, every anchor including forbidden/no-go points, doorway strips, other dressing footprints, finite limits and current room/frame/revisions. No object was automatically clamped, relocated or removed by the validator. The estimated resource totals include the registry's source/geometry/texture estimate; they are not measured GPU residency or sustained weakest-phone frame-rate evidence.

Two rejected candidates were useful composition constraints and remain in the JSON: rotating A's 1m spider to -45° enlarges its conservative footprint enough to violate the stairwell anchor clearance; placing B's wizard at X3.8 instead of X3.6 violates the conservative hall-fork → spine route clearance. The final values above use spider yaw 0° and wizard X3.6. This is why the plan specifies actual yaw and measured footprints rather than merely center points.

To repeat the numeric check without writing room data, from `D:/AR-Party-Horror` load the validation JSON, original contract and dressing storage; for each recorded room call `D.validate(record.sidecar, record.roomId, matchingBaseRoom)`. First compare the recorded source input hashes to current files. Changing the frozen implementation, catalog bounds or room anchors requires a fresh check; this artifact must not be used to assert compatibility with different inputs.

## Authoring handoff after review

Use the existing Author preview to add only the four listed instances to the corresponding room's existing eight-object fixture. Use the exact catalog IDs and the table's role/offset/size/yaw values, inspect floor contact/blob and footprint, then visibly Apply. Confirm all 12 are still distinct and the actual objective markers/routes remain readable at desktop and 390px width. Save through the normal optimistic-revision flow only after the user-visible composition is checked. Do not import the plan's revision-0 JSON over a customized saved sidecar.

If current anchors or dressing differ, retain them and use the approved explicit revalidation workflow; show diagnostics and resolve the proposed additions without clearing other work. A freshly created run should show the saved arrangement and frozen revisions, while an older run keeps its previous dressing. Those are required later implementation checks, not outcomes established by this plan.

The source remains frozen for Grok review. No persistent server was launched/restarted, no runtime source or saved room was edited, and no acceptance or live activation is claimed here. The only outputs are this plan and its uniquely named plan-validation JSON.
