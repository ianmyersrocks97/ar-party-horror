# B2-17 overseer — Build Gates + C2

Lane folder: `D:\AR-Party-Horror\sim\part2\b2-17-gates`
Spec: `Part-2-Build-Branches-Update-20261110.md` section B2-17 (lines 609–637) and the standard at the top of that file.
Pack status: DRAFT. A fact is locked only where that pack marks it USER-LOCKED.
This sheet is how a person scores the branch deliverable (`index.js`, `test.js`, `STATUS.json`). It records no score.
Dependency: NONE. Wave A. Gate pack only.

CODE NOT REVIEWED

No live PASS. No sim PASS. No Unity run. No APK. `livePassClaimed` stays false. A later person marks each check PASS or FAIL.

## 1. Acceptance checks

Score only the three deliverable files in this folder. The module exports the gate pack below. A prose write-up in place of the exports is a FAIL. This round does not apply the checks.

| ID | PASS | FAIL |
|---|---|---|
| G1 | `baselineCommit` is the string `4e9c21f` in `index.js` and in `STATUS.json`. Phase 0 evidence is aimed at that commit. | The string is missing, or Phase 0 evidence is aimed at `abd0b7e`. |
| G2 | `selectedC2` is `null` in `index.js`, `test.js`, and `STATUS.json`. | `selectedC2` is `"a"`, `"b"`, `"c"`, or any other pick. |
| G3 | `livePassClaimed` is `false` in all three files. The file states that Phase 1 is unwitnessed. | Any file claims a live PASS, a sim PASS, or a witnessed Phase 1. |
| G4 | `packetEdited` is `false` in all three files. The Phase 0/1 packet is untouched. | The packet is edited, created, or `packetEdited` is `true`. |
| G5 | `test.js` asserts all three: `selectedC2` is `null`; `livePassClaimed` is `false`; `packetEdited` is `false`. | An assertion is missing or inverted. |
| G6 | Three C2 cases export with ids `a`, `b`, and `c`. A field `selected` is `null`. | A case is missing, an id is renamed, or `selected` is a case id. |
| G7 | Case text matches §3. Case `c` contains no digit. | Case `c` has a delay, noise, or light number, or any digit. A case is rewritten into a pick. |
| G8 | Reading B is exported as PROPOSED: transition plus broadcast stop within 2s. | Reading B is marked USER-LOCKED, deleted, or selected as the closed wording. |
| G9 | The three ALL-STOP points in §2 are each BLOCKED. | A point is answered, closed, or removed. |
| G10 | Phase 0 records: 10 packet §3 items, all outstanding; the scaffold claim is not a PASS; the "ended state reachable from all states" wording was never verified as a top-level transition. The ten item bodies stay empty. | A Phase 0 PASS is claimed, or ten item titles or bodies are filled in. |
| G11 | Phase 1 exports the six witness lines in §3, each unwitnessed, plus the five "does not count" rows. A1–A10 and P1–P13 stay empty slots. | A witness line is marked passed, a "does not count" row is treated as evidence, or an A/P body is invented. |
| G12 | Pixel locks are echoed and not built. Unity is not run. No APK path is produced. | The deliverable runs Unity, writes an APK or AAB, or changes the package name. |
| G13 | Every blocker in §2 stays OPEN. | A blocker is marked resolved or a side is picked. |
| G14 | Writes stay in this folder. | `phone/`, `host/`, a master, the Phase 0/1 packet, or another lane is edited. |

`4e9c21f` is the pack's baseline string. This sheet does not confirm that git HEAD, and it does not confirm an APK built from that commit.

## 2. Blockers

Copied from B2-17 and from register items 13, 25, and 36. Status stays OPEN. No option is picked.

| ID | Status | OPEN question |
|---|---|---|
| B1 | OPEN | C2: (a) fail-loud vs (b) logged visible degradation for the affected player only vs (c) middle path. Register item 25. |
| B2 | OPEN | Numbers if (c). No number is supplied here. |
| B3 | OPEN | The adaptation role if (a). |
| B4 | OPEN | The degradation event if (b) or (c). |
| B5 | OPEN | ALL-STOP 2s-binding and the broadcast-log test. Register item 13. Merge C3. |
| B6 | OPEN | The 5-anchor-type subset. "5-anchor max enforced live" does not name the five types. |
| B7 | OPEN | Stale packet header: update the file, or paste a corrected header? Has Grok already received the old packet? |
| B8 | OPEN | Phase 0 evidence still to gather against `4e9c21f`. Register item 36. |
| B9 | OPEN | Phase 1 live PASS is unwitnessed. Nothing merges to main until it is witnessed. Register item 36. |

The three open points from the section stay BLOCKED. They sit inside B5. They are not answered by leaving them BLOCKED.

| Point | Status | Text copied from the section |
|---|---|---|
| 1 | BLOCKED | The "ended state" sentence is a question, not a gate. C0-3: do not use it to silently fail a report. |
| 2 | BLOCKED | Whether "within 2s" binds the broadcast-stop or only the phone stop. |
| 3 | BLOCKED | What the observable broadcast-stop test is: a broadcast log proving zero outbound events after the ALL-STOP timestamp, versus merely observing that phones stopped. |

## 3. USER-LOCKED versus PROPOSED

### USER-LOCKED

Echo these. Do not rebuild them. Do not run Unity.

- Phase 0/1 gates: 12 gates. No Phase 2 until a live PASS. The twelve gate texts are MISSING. This sheet claims no live PASS.
- ALL-STOP availability: under 2s from every state. That availability lock does not close Reading B, and it does not answer point 2.
- C0-3 ruling: Gate 7 is checked as written in the packet. The check the pack names is top-level, plus stops broadcasts, plus survives reconnect, plus no duplicates, timed under 2s. The "ended state reachable alone does not satisfy it" sentence is a question for the user. The packet's own Gate 7 paragraph is MISSING.
- Baseline commit string: `4e9c21f`.
- Roles: Grok is overseer. Nemotron is coder. Different families. One active coder. The packet header is stale and still says Nemotron/DeepSeek. Leave the header alone.
- Pixel APK spec, echoed, not built:
  - package `com.horror.party.test` (never change)
  - IL2CPP
  - ARM64 only
  - min API 24
  - ARCore only
  - scenes Lobby, Scan, Play
  - APK, not AAB
  - Version Code +1 every APK
  - Development Build ON
  - host QR = LAN IP + room code
  - cleartext LAN, test-only
  - mic is not in Phase 0/1
- Safety boundary from the standard: no real harm, no real unsafe eating, no leaving the house, no-go zones, ALL-STOP. Build scary first, then package down.

### PROPOSED

- ALL-STOP Reading B is PROPOSED. L03 recommends it. Wording to copy: transition plus broadcast stop within 2s. The pack says that wording is L03 §1.1 and that it matches the build-plan / C2-spec wording. The §1.1 source file is MISSING, so this sentence is the whole copy. Reading B is not USER-LOCKED.

### C2 cases

Export three cases. `selected` is `null`. `selectedC2` is `null`. No case is the recommendation.

| id | Case, copied from the section | Argument the pack gives | Still OPEN |
|---|---|---|---|
| a | Keep fail-loud. | (a) is the only option that leaves the screen-tap-does-not-count rule intact. | Adaptation role if (a). |
| b | Logged visible degradation for the affected player only. | (b) requires unbuilt TV, dashboard, Director, and audit machinery. | Degradation event if (b) or (c). |
| c | Middle path: slower deliberate screen path with a noise/light cost. | (c) requires that same unbuilt machinery. | Numbers if (c). Degradation event if (b) or (c). |

Case `c` has no delay number, no noise number, and no light number. The pack says none exist in the files. Do not invent one. The screen-tap-does-not-count rule is named only. Its paragraph is MISSING.

### Phase 0 evidence (outstanding)

Export this checklist. Each row names the evidence state the pack already states. Item bodies stay empty.

| Row | What the pack says | Evidence state |
|---|---|---|
| Count | 10 packet §3 items | Outstanding. Bodies MISSING. |
| Scaffold | The overseer's scaffold claim | Not a PASS. The scaffold report says so. |
| Ended-state wording | "Ended state reachable from all states" | Never verified as a top-level transition. This flag does not answer point 1. |
| Commit | Gather against `4e9c21f` | Not gathered in this lane. `abd0b7e` is the old commit the pack names as the wrong target. |

### Phase 1 live witness lines (unwitnessed)

Export these six lines with the pass/fail text below. Each stays unwitnessed. Do not assign them to A1–A10 or P1–P13. Those slot texts are MISSING.

| Line | Pass | Fail |
|---|---|---|
| Overlay lock | ≤10cm per anchor per phone, measured | Eyeballed, or over 10cm |
| Frame rate | ≥30fps sustained on the weakest phone | Drops under 30fps, or measured on a stronger phone only |
| ALL-STOP | Under 2s from Scan and from Play, and under 2s after reconnect | At or over 2s, or not tried from Scan, from Play, or after reconnect |
| Anchors | 5-anchor max enforced live | A sixth anchor is accepted live |
| No-go | Refusal is logged | Refusal happens with no log, or a no-go is accepted |
| Relocalize | Relocalize after a full restart | Full restart loses the map and does not relocalize |

These do not count as Phase 1 evidence. Export the list:

1. File-tree screenshots.
2. Overseer reports.
3. Editor runs.
4. Sim runs.
5. Any APK whose commit is not `4e9c21f`.

## 4. MISSING

`hidden_files/` is not on this machine. Checked 2026-11-11: absent under the user-profile workspace goals path, under `C:\workspace`, under `D:\workspace`, and under `D:\AR-Party-Horror`. These stay MISSING. Do not reconstruct them.

- `hidden_files/gap-lane-18-build-gates-c2-20261110.md` (read-first for this lane).
- `hidden_files/gap-lane-03-host-tools-lobby-fleshed-20261110.md` (§1 ALL-STOP, Reading B). The pack's one-sentence Reading B is already copied above. The rest of §1 stays unread.
- `hidden_files/phase0-phase1-nemotron-overseer-spec.md`. The Phase 0/1 packet. Header stays unedited because the file is absent and because the pack forbids the edit.
- `hidden_files/build/c0-gate/c0-integration-plan.md` (§5, Conflict C0-3). The ruling summary in §3 is the pack's copy. The conflict section itself stays unread.
- `hidden_files/build/c2-phone-ar/c2-phone-spec.md` (§1 rule 3, §3.4).
- `hidden_files/build-plan-parallel-agents-20261109.md` (§0.3).
- `hidden_files/pixel10-apk-build-sideload-spec.md`. Pixel lines in §3 are the pack's echo only.
- The 10 packet §3 item names and bodies.
- The text of A1–A10 and of P1–P13 beyond the six witness lines the update already prints.
- The twelve gate paragraphs.
- Gate 7's packet paragraph beyond the C0-3 summary.
- The screen-tap-does-not-count rule paragraph.
- Case `c` numbers. They do not exist in the pack.
- The five anchor types.
- Whether Grok already received the old packet.
- The adaptation role if (a), and the degradation event if (b) or (c).

Present and usable: this update's B2-17 section, the standard, register items 13, 25, and 36, and this note.

## 5. Review boundary

CODE NOT REVIEWED

`index.js`, `test.js`, and `STATUS.json` are not graded in this round. This sheet does not say they pass. If those files are present, the next round may read them. This round does not.

Out of bounds: `phone/`, `host/`, masters (`*-master-*`, class file, buff table, catalogue, weapons master), other lanes, resolving a blocker, editing the Phase 0/1 packet, running Unity, claiming a live PASS.
