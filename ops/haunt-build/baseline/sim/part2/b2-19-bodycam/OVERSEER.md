# B2-19 Bodycam Filter Mechanics — overseer

CODE NOT REVIEWED

No live PASS. No sim PASS. This note records no score.

Lane folder: `D:\AR-Party-Horror\sim\part2\b2-19-bodycam`. This file is the only write. The lane folder was absent before this write. This round does not open `index.js`, `test.js`, or `STATUS.json`, and it does not grade them.

Spec read: `D:\AR-Party-Horror\sim\part2\Build-Plan-Professions-Bodycam-Filter-20261111.md`, section B2-19 (lines 228–318), plus the plan header (lines 1–3) and the standard at lines 10–18. That file is a PROPOSED design. It is not Phase 2 code. It is not downloaded. `phone/` and `host/` stay untouched. This round is a sim contract. It is not a Unity shader and it is not a phone build.

Pipeline name for this contract: Cursed Footage. `stylePick` stays null. `genreTint` stays null.

## 1. Acceptance checks

A later person passes or fails the lane deliverable (`index.js`, `test.js`, `STATUS.json`). These checks do not grade a game, a phone, or a host. A sim result is not a live PASS. This round claims no PASS of any kind. This round does not apply the table.

| Check | PASS | FAIL |
|---|---|---|
| Review line | This note contains the line CODE NOT REVIEWED. `livePassClaimed` is false. `simPassClaimed` is false. | That line is missing, or this round grades coder files, or either claim is true. |
| Plan standing | The module records the plan as PROPOSED, not Phase 2 code, and not downloaded. | The module treats this plan as locked Phase 2 code, or as a downloaded asset pack. |
| Grain | `grainAnimated` is true. `grainTimeSeeded` is true. `grainStillPng` is false. `grainBakedIntoVideo` is false. | Grain is a still PNG, a baked video track, or a non-animated sample. |
| One pass | `fullscreenPassCount` is 1. The degradation stack is one fullscreen pass. | A second fullscreen degradation pass is added, or the stack is split across post passes. |
| REC HUD | `recHudIsUi` is true. `recHudIsPost` is false. Parts are blinking REC, timecode, battery, and the NIGHT label. | The REC HUD is a post-process, or a named part is missing. |
| AR camera | `phoneIsCamera` is true. `fakeShake` is false. `microLagTarget` is `weapon`. | Fake shake is added on top of real hand shake, or micro-lag is applied to anything other than the virtual weapon. |
| Hands | `cgHands` is false. `animatedHandMesh` is false. | A CG hand, a hand mesh, a hand rig, or an animated hand is exported. |
| Audio music | `musicDuringGameplay` is false. | Gameplay music is on. |
| Blur and DoF | `motionBlur` is false. `bokehDof` is false. | Motion blur or Bokeh depth of field is on. |
| Encode | `realVideoEncode` is false. Compression, when present, is data on the one pass. | The deliverable encodes video. |
| Do not chase | `chaseLumen`, `chaseNanite`, `chaseVsm`, `chaseMetaHuman`, and `chaseHardwareRayTracing` are false. | Any of those is enabled or required. |
| Style and tint | `stylePick` is null. `genreTint` is null. | VHS, Found-Footage, or any other style is selected. A genre tint is selected. |
| Week-1 steps | `week1Steps` is the seven data rows in section 3, in that order. Each row has `kind` `data` and `unityFile` null. | A step is missing, reordered, or points at a Unity file. |
| AR shake proof | `arShakeVerified` is false. | This note or the module claims the AR shake check was done. |
| Bounds | Writes from this round stay this `OVERSEER.md`. A later deliverable stays in this folder. | `phone/`, `host/`, a master, CONTROL.md, another lane, or B2-18 is edited. |
| Missing inputs | `missing` names the bodycam research report and the visual-style file. | Either missing input is invented, summarized from memory, or marked present. |

Required later assertions, exact names: `grainAnimated === true`; `grainTimeSeeded === true`; `grainStillPng === false`; `grainBakedIntoVideo === false`; `fullscreenPassCount === 1`; `recHudIsUi === true`; `recHudIsPost === false`; `phoneIsCamera === true`; `fakeShake === false`; `microLagTarget === "weapon"`; `cgHands === false`; `animatedHandMesh === false`; `musicDuringGameplay === false`; `motionBlur === false`; `bokehDof === false`; `realVideoEncode === false`; `stylePick === null`; `genreTint === null`; `arShakeVerified === false`; `livePassClaimed === false`; `simPassClaimed === false`; `week1Steps.length === 7`; every `week1Steps[i].unityFile === null`.

## 2. Week-1 steps (data)

Order is the plan's week-1 order. Each step is data. None of these is a Unity file, a shader, a scene, a clip, or a prefab.

| Order | id | Label | Data held on the step |
|---|---|---|---|
| 1 | `camera-rig` | camera rig | `phoneIsCamera` true. `fakeShake` false. `microLagTarget` `weapon`. |
| 2 | `one-pass` | one pass | `fullscreenPassCount` 1. Grain animated and time-seeded. `grainStillPng` false. `grainBakedIntoVideo` false. `realVideoEncode` false. |
| 3 | `rec-hud` | REC HUD | UI overlay. Parts: blinking REC, timecode, battery, NIGHT label. `recHudIsPost` false. |
| 4 | `baked-light-flashlight` | baked light + one flashlight | Baked light plus one flashlight, as fields. No scene file. |
| 5 | `audio` | audio | `musicDuringGameplay` false. No mixer asset. |
| 6 | `lite-hands` | lite hands | `cgHands` false. `animatedHandMesh` false. No hand mesh. |
| 7 | `performance-guardrails` | performance guardrails | `motionBlur` false. `bokehDof` false. The do-not-chase flags in section 1 stay false. |

`week1Steps` is that table. `kind` on every row is `data`. `unityFile` on every row is null.

## 3. Locked contract fields

| Field | Value |
|---|---|
| `pipelineName` | `Cursed Footage` |
| `planStatus` | `PROPOSED` |
| `phase2Code` | false |
| `downloaded` | false |
| `grainAnimated` | true |
| `grainTimeSeeded` | true |
| `grainStillPng` | false |
| `grainBakedIntoVideo` | false |
| `fullscreenPassCount` | 1 |
| `recHudIsUi` | true |
| `recHudIsPost` | false |
| `recHudParts` | blinking REC, timecode, battery, NIGHT label |
| `phoneIsCamera` | true |
| `fakeShake` | false |
| `microLagTarget` | `weapon` |
| `cgHands` | false |
| `animatedHandMesh` | false |
| `musicDuringGameplay` | false |
| `motionBlur` | false |
| `bokehDof` | false |
| `realVideoEncode` | false |
| `chaseLumen` | false |
| `chaseNanite` | false |
| `chaseVsm` | false |
| `chaseMetaHuman` | false |
| `chaseHardwareRayTracing` | false |
| `stylePick` | null |
| `genreTint` | null |
| `arShakeVerified` | false |
| `livePassClaimed` | false |
| `simPassClaimed` | false |

`stylePick` null means VHS / Found-Footage is not chosen, and none of the other styles is chosen. `genreTint` null means no per-genre grade tint is chosen. The pipeline name stays Cursed Footage while both of those stay null.

The plan section says the REC / timestamp HUD is a recommendation for this game. This contract does not state that the game Bodycam has a timestamp overlay. The report that would source Bodycam feature claims is MISSING. This note does not invent a Bodycam feature list.

## 4. MISSING

Checked 2026-11-11 under `D:\AR-Party-Horror` by filename. No `research_notes` directory. No directory named `bodycam-visuals-realism-research-20261112-0030`.

| Input the plan names | Status |
|---|---|
| `research_notes/bodycam-visuals-realism-research-20261112-0030/report.md` | MISSING |
| `visual-style-recording-tv-vending.md` | MISSING |

The plan says the report is the authority if the plan and the report disagree. The report is not on disk, so this note does not apply a report, does not summarize one, and does not invent sections, a ranked list, a steal-first list, or confidence labels.

`design-styles-low-frame-high-horror-20261110.md` was also absent on that search. It is not invented here. Its absence is why `stylePick` stays null rather than a quoted ranking.

The plan names a "Bodycam Visuals & Realism" page and a Degradation Lab. No such page file was in the filename search. Presets from that page are not invented here.

## 5. Hands wording in the plan

The plan standard (line 13) says no CG hands: the player's real hand holds the item, with no hand model, no hand rig, and no first-person arms mesh.

B2-19 line 248 says no CG hands, and the same paragraph describes hands and a camcorder in the virtual layer. Lines 271–272 describe lite hands in frame with keyed variants and procedural motion.

This sim contract follows the task lock: no CG hands, and no animated hand mesh. The week-1 `lite-hands` row is data. It does not authorize a mesh, a rig, or an animation clip. This note does not pick a hand-authoring method.

## 6. Blockers

Status stays OPEN. This note picks no option and claims no device check.

| ID | Status | OPEN question |
|---|---|---|
| B1 | OPEN | AR shake. The phone's real hand shake is the baseline. Verification is on a real phone later. `arShakeVerified` stays false. This note does not claim that verification. |
| B2 | OPEN | Style pick. VHS / Found-Footage versus the other styles. `stylePick` stays null. |
| B3 | OPEN | Genre tint. `genreTint` stays null until a style pick exists. |
| B4 | OPEN | Bodycam research report. MISSING. |
| B5 | OPEN | Visual-style file. MISSING. |
| B6 | OPEN | Plan header remains PROPOSED. This round does not lock the plan file. |

## 7. Bounds

This round writes only `D:\AR-Party-Horror\sim\part2\b2-19-bodycam\OVERSEER.md`. No commit. No downloads. `phone/` and `host/` stay untouched. Masters, CONTROL.md, other lanes, and B2-18 stay untouched.

CODE NOT REVIEWED

Round 2: a coder is aligning index.js, test.js, and STATUS.json to this sheet. Still CODE NOT REVIEWED. No sim PASS. No live PASS.
