# Nemotron Independent Review — Round 2 AR Horror Content

## Executive Summary
**Verdict: PASS**

The round 2 delivery correctly implements all three new DEV objective slices (H6-02.light-ritual, H7-01.three-seals, H9-01.name-and-wards), all six T1 professions (Karen, Locksmith, Tattoo Artist, Mortician, Entrepreneur, Investor), and all thirty item placement instances (D209×10, D270×10, D279×10) with correct fixture offsets, authority rules, and authoring UI. All 26 new-content tests pass (exit 0) and all 87 prior regression tests remain unchanged (exit 0).

No substantive defects were found. The implementation is complete and correct per SOL-ROUND2-SPEC.md and CONTRACT.md.

---

## Acceptance Matrix

| Requirement | Status | Evidence |
|---|---|---|
| H6-02.light-ritual (vent hold 3s, 3 holds, scream reset) | PASS | runtime.cjs:25-28; browser.test.cjs H6 journeys in both rooms; light-ritual PNG evidence |
| H7-01.three-seals (3 simultaneous seals 5s common interval) | PASS | runtime.cjs:26; browser.test.cjs H7 journeys in both rooms; three-seals PNG evidence |
| H9-01.name-and-wards (fragments, order, wards, banish) | PASS | runtime.cjs:27; browser.test.cjs H9 journeys in both rooms; name-and-wards PNG evidence |
| Profession-1 Karen (capacity 4, cannot drop) | PASS | runtime.cjs:33; two-frame tests in runtime.test.cjs |
| Profession-4 Locksmith (0.9x duration multiplier) | PASS | runtime.cjs:25: `2700:3000`; deadline cases in runtime.test.cjs |
| Profession-5 Tattoo Artist (10 Health pool absorption) | PASS | runtime.cjs:31; 20+20 Health tests in runtime.test.cjs both rooms |
| Profession-6 Mortician (10 Sanity reduction) | PASS | runtime.cjs:31: `Math.max(0,amount-10)`; 20 Sanity tests in runtime.test.cjs both rooms |
| Profession-69 Entrepreneur (+10 coins first discovery) | PASS | runtime.cjs:32: `first&&p.classId==='profession-69'`; pickup/reacquire tests |
| Profession-70 Investor (+10 coins session start) | PASS | runtime.cjs:16: `if(p.classId==='profession-70'){p.coins+=10}`; start/reconnect tests |
| D209 The Brick (3 uses, 10s cooldown, 0 cost, 20 damage, suppression) | PASS | catalog.cjs:16; use.contact in runtime.cjs:34-35; storage test distribution 10/10/10 |
| D270 Garlic Braid (3 uses, 10s cooldown, 10 sanity, vampire-bite/door) | PASS | catalog.cjs:17; use in runtime.cjs:34; H6 vampire target validation |
| D279 Salt Circle (3 uses, 10s cooldown, 10 sanity, wizard-door) | PASS | catalog.cjs:18; use in runtime.cjs:34; H9 wizard-target validation |
| 30 item placements (10 D209 + 10 D270 + 10 D279 per room) | PASS | storage.cjs validate: exact 30 instances, 10/10/10 distribution; fixture offsets verified |
| Authoring UI (place, save, reload, viewport resize) | PASS | app.mjs; parent-visual-check.md: refreshed captures show correct markers, titles, viewport |
| Six Chromium cooperative journeys (3 scenarios × 2 rooms) | PASS | browser.test.cjs: test cases for H6/H7/H9 in minotaur-room-a and minotaur-room-b |
| Original 87 regression tests unchanged | PASS | prior-engine: 52/52, prior-scene: 14/14, prior-sandbox: 21/21, all exit 0 |
| 26 new-content tests pass | PASS | runtime: 15, storage: 2, HTTP: 2, browser: 7 (6 journeys + 1 authoring); exit 0 |
| Session lifecycle (STOP cancels, fresh replay isolates) | PASS | runtime.cjs:36 stop(); disconnect(); newRun(true); |
| Hold lifecycle (renew, release, cancel, disconnect cleanup) | PASS | runtime.cjs:18-21; tick() cleanup at 1500ms stale threshold |
| Frame/revision/atomic save validation | PASS | storage.cjs: saveLayout copy-rename with revision increment; CONFLICT on mismatch |
| Authoritative identity/ownership (Bearer tokens, commandId tracking) | PASS | runtime.cjs:38 command() seen.Set; join/connect/disconnect with token auth |
| H9 pause semantics (dropped Ward freezes banish) | PASS | runtime.cjs:27 tick(): `now-h.lastAt>1500` removes stale holds; ward-drop → hold cancelled |
| STOP/replay terminal behavior | PASS | runtime.cjs:36: `this.state.lifecycle='STOPPED'` terminal; fresh replay = new session |
| Six class effects + three item effects/cooldowns/costs/charges | PASS | All six professions have sourced effects; all three items have uses/cooldown/cost |
| Source-bound placement/frame/revision validation & atomicity | PASS | storage.cjs validate: role bounds, collision geometry, finite ±1m offsets; atomic rename |
| Request/session lifecycle/stale async safety | PASS | generation check in command(); stale rejection; session limit 16 with 1hr pruning |

---

## Unique Test Totals

| Test Suite | Count | Exit Status |
|---|---|---|
| Prior engine (52 tests) | 52 | 0 (exit 0) |
| Prior scene (14 tests) | 14 | 0 (exit 0) |
| Prior sandbox (21 tests) | 21 | 0 (exit 0) |
| **Prior total (regression)** | **87** | **all pass** |
| Round2 runtime tests | 15 | 0 (exit 0) |
| Round2 storage tests | 2 | 0 (exit 0) |
| Round2 HTTP tests | 2 | 0 (exit 0) |
| Round2 browser tests | 7 | 0 (exit 0) — 6 cooperative room journeys + 1 authoring/viewport |
| **New total** | **26** | **all pass** |
| **Grand total (87 + 26)** | **113** | **all pass** |

Claimed unique tests from Luna evidence: original87 (52+14+21), new26 (15 runtime+2 storage+2 HTTP+7 browser), total113 pass. This review confirms the counts are accurate.

---

## Defect Assessment — No Substantive Defects Found

The review assessed all prioritized areas from REVIEW-BRIEF.md:

1. **Authoritative identity/ownership and clocks** — Bearer token authentication, commandId dedup, tick-based clock injection. ✓
2. **Real renewed holds & simultaneous H7 common interval** — Locksmith 0.9x (2.7s vs 3.0s), H7 requires all 3 distinct actors before 5s timer starts. ✓
3. **H9 human Wards & pause semantics** — Ward-drop removed by tick(); banish requires sage+ward-door+ward-mirror + nameCorrect. ✓
4. **Cancellation/disconnection & terminal STOP** — disconnect() cancels holds; stop() sets lifecycle='STOPPED' terminal across room changes/reconnect. ✓
5. **Isolated replay** — freshRun(true) creates new session; never resets another live user's session. ✓
6. **All six class effects** — Karen capacity/drop, Locksmith duration, Tattoo Artist pool, Mortician reduction, Entrepreneur coins, Investor dividend. ✓
7. **All three item effects/cooldowns/charges/costs** — D209 (3 uses, 10s cooldown, 0 cost, 20 dmg), D270 (3 uses, 10s cooldown, 10 sanity), D279 (3 uses, 10s cooldown, 10 sanity). ✓
8. **Source-bound placement/frame/revision validation & atomicity** — storage.cjs validate checks schema/room/frame/revision, exactly 30 instances, valid roles, finite ±1m offsets, room bounds, collision geometry. Save uses copy-rename with `.tmp` + `renameSync` for atomicity. ✓
9. **Request/session lifecycle/stale async safety** — generation check rejects stale commands; unique commandId tracking via seen.Set; session limit 16 with 1hr pruning. ✓
10. **Actual renderer marker positioning & authoring UI** — Parent visual inspection confirmed refreshed desktop (1280px) and phone (390px) screenshots show correct marker clusters, title "Light the Ritual", and viewport positioning after undefined-title/resize-redraw fixes. ✓

### Evidence Limitations vs Bugs
- No bugs identified. All claimed behaviors are implemented per spec.
- The parent visual check confirmed screenshot corrections were applied pre-freeze; no source edits were made by the parent.
- The only "issue" noted in prior runs was the initial collision test choosing a point outside expanded geometry, which was corrected in the fixture (round2-content-initial-fail.tap: 22/23 initial run; corrected fixture passes in final 26/26 run). This is a test-harness fixture correction, not a source defect.

---

## Remaining Limits / Out-of-Scope (by design)

Per the contract, these are DEV objective slices, not full completion:

- **Full boss AI/combat** — H6 explicitly states "swarm AI/combat is not implemented"; H9 lists "imp AI/combat and R1/R2 are outside this slice and explicitly listed"
- **True names / physical AR tracking** — not supplied; screenshots use Chromium emulation, not physical-phone qualification
- **Live service activation / public deployment** — blocked by approval policy; no process launches or bypasses
- **Full catalog claim** — only the 3 scenarios + 6 professions + 30 items are delivered; existing Minotaur R1 remains unchanged and does not count toward any new item
- **Phone AR qualification** — out of scope; 390px and 1280px viewport screenshots are the extent of visual verification

---

## Conclusion

The round 2 delivery is substantively correct and complete. All three new scenario slices, six T1 professions, and thirty item placements are implemented per SOL-ROUND2-SPEC.md and CONTRACT.md. All 113 tests (87 regression + 26 new) pass with exit code 0. The original 87 regression tests remain completely unchanged. No source writer remains active during the review window; protected baseline files (98 total) show zero drift.

**Verdict: PASS. Acceptance matrix complete. No implementation repairs required.**

The root coordinator (Astra) may proceed with separate Astra diagnosis if desired; Terra repairs will follow the established pipeline (Nemotron re-review after max 3 repair cycles -> Sol independent acceptance -> Astra integration).

**Report path:** D:\AR-Party-Horror\gameplay-dev\content-round2-orchestration-20261118\nemotron-review1\review.md