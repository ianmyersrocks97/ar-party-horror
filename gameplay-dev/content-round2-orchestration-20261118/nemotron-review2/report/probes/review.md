# Nemotron Round 2 Repair Re-review

## Executive Summary

This is an independent re-review of the AR horror round2 Terra repair cycle1, following the initial Nemotron PASS, Sol independent CHANGES REQUIRED, and separate Astra reproduction of five defects. The initial 113 passing tests are preserved real evidence, but they do not satisfy the independent section gate in the presence of the concrete defects reproduced by both Sol and Astra. This review assesses all repaired defects and the diagnosis disposition matrix without treating old PASS or green counts as proof of correctness.

**Overall disposition: CHANGES REQUIRED** across F1-F5 with explicit audit group dispositions below.

---

## F1: released-before-begin response cannot renew/complete

**Disposition: CHANGES REQUIRED**

**Evidence:**
- `content/app.mjs:26` — awaits command(begin) before recording held/capture/renewal state. Pointerup runs while `renewTimer` is null, so release sends nothing. The delayed continuation starts renewal even though the pointer is already up.
- `runtime.cjs:18-25` — actor-only holds, late renewal before expiry checking, and timer/renew-driven completion with no finish handshake. `renew` at line 19 also updates `lastAt` before enforcing a late lease boundary.
- `sol-acceptance/browser-results.json`, earlyRelease probe: Holds real begin response, releases pointer before that response reaches the client, then delivers the response. With no further held input, the runtime records light-complete and progress becomes 1 after ~3 seconds. This is an invalid completed hold, not a hypothetical network concern.

**Concrete reproduction:**
1. Pointer down → begin command → server records hold
2. Pointer up → release → renewTimer cleared
3. Delayed server acknowledgement arrives → runtime starts renewal despite pointer already up
4. No further held input → runtime records light-complete after ~3s, progress becomes 1
5. **Result:** Invalid completed hold without current held input

**Required repair:** Shared input identity (e.g. client-generated holdId plus monotonically increasing actor input sequence), scoped to run/generation/actor. Begin, renew, release and final-confirm must name the same input. Keep a bounded latest-input/canceled-sequence watermark so release-before-begin and delayed old begin cannot resurrect input. STOP, fresh, room/run switch and dispose retire the old input and timers. Elapsed duration makes an input eligible, not complete. Explicit finish/final confirmation emitted only while that exact local input is still held must validate current lease, actor position/connection, run identity and duration server-side.

**Unique test impact:** browser-probe.cjs reproduced F1; 1 unique browser journey + 1 pure-probe reproduction. Do not count overlapping suites twice.

---

## F2: H9 cancellation banks a canceled Banish; completion fires twice

**Disposition: CHANGES REQUIRED**

**Evidence:**
- `sol-acceptance/pure-results.json`, h9Cancel: Ordinary Banisher holds 1000ms, releases, then begins a separate 1000ms hold while the two Ward holders stay active. The first release leaves banishElapsed 1000, and the second distinct hold reaches COMPLETE.
- `runtime.cjs:27` — contains two completion branches; finish clears stored holds but local references remain and the second branch can finish again.
- `runtime.cjs:20-21` — cancellation has no Banish owner/hold-progress reset. This can duplicate downstream completion effects even though current tests only assert lifecycle text.
- Frozen spec distinguishes Ward loss (pause) from Banisher release/move/disconnect (cancel current hold). The implementation conflates those cases.

**Concrete reproduction:**
1. Banisher holds 1000ms → banishElapsed = 1000
2. Banisher releases → first completion branch fires, banishElapsed not reset
3. New distinct 1000ms Banisher hold begins → second completion branch fires
4. **Result:** Two complete events emitted for logically distinct casts; Ward loss should pause, Banisher cancellation should reset from zero

**Required repair:** One cast accumulator owned by the Banisher's specific hold. Ward-only loss pauses and exact remaining duration resumes. Banisher release/move/disconnect/expiry cancels and restarts from zero. New Banisher cannot inherit prior progress. Exactly one banish-landed and complete event. One completion branch; finish must be idempotent and return immediately. Clear live holds, suppression and active effect/timing work on terminal states; preserve final progress/events for inspection.

**Unique test impact:** pure-probe.cjs reproduced F2; 1 unique probe reproduction. The six cooperative H9 journeys (3 scenarios × 2 rooms) remain demonstrated but F2 fixes must not break them.

---

## F3: Worn Garlic only protects wearer (not every participant)

**Disposition: CHANGES REQUIRED**

**Evidence:**
- `sol-acceptance/pure-results.json`, garlic: wearer=true AND nonWearer=true for blocked vampire bite after only wearer equips r2-d270-01.
- `runtime.cjs:34-35` — effect stores target/phase only; contact globally scans worn effects without wearer. This violates D270's source distinction: wearing protects the wearer; hanging at a door protects the doorway.
- Current test checks a wearer and other damage but never an unprotected teammate.

**Concrete reproduction:**
1. Wearer equips r2-d270-01 (Garlic Braid) → worn effect attached to wearer only
2. Non-wearer takes vampire-bite contact → should NOT be protected (no worn effect on them)
3. **Current behavior:** Contact globally scans worn effects → non-wearer IS protected (incorrect)
4. **Expected:** Only the wearer is protected; deployed Garlic at door protects doorway, not participants

**Required repair:** Bind worn effect to wearer; bind deployed effects to named door/phase, not moving inventory. Define drop behavior: dropping worn Garlic removes worn protection; later pickup does not transfer it silently. Deployed Garlic/Salt is door-and-phase-bound after spending the use and stays at that door for the phase even if its remaining inventory instance moves/drops. These are bounded DEV bookkeeping choices consistent with wear vs hang/pour, not new durations. Separate deployed effect record from carried item if needed. STOP/complete/replay expires phase effects; unrelated contact/damage remains unaffected; Salt never supplies a human Ward.

**Unique test impact:** pure-probe.cjs reproduced F3; browser-probe.cjs observed F5 (39→57 world children after two Applies). 2 unique reproductions. Item effects UI coverage in both rooms required per specification lines 88,92.

---

## F4: Valid role rebinding breaks legal movement

**Disposition: CHANGES REQUIRED**

**Evidence:**
- `sol-acceptance/pure-results.json`, validReboundHallToCornerA: Swaps hall/hall-fork bindings AND corresponding anchor positions, then validates using accepted round1 validateRoom. The room remains valid and logical hall→corner-a remains a graph edge, but ContentRuntime.move rejects it as nonadjacent.
- `runtime.cjs:17` — obtains anchor IDs with placements[logicalRole] and compares those anchor IDs against graph.edges, which contain logical graph-role IDs. Coordinates/bindings and graph topology are separate contracts. This can also admit the wrong logical edge after rebinding.
- Frozen portability requires nonidentity binding support; identity-only A/B fixtures concealed the failure.

**Concrete reproduction:**
1. Swap hall/hall-fork bindings and corresponding anchor positions
2. Validate room using round1 validateRoom → room reports valid
3. Call ContentRuntime.move from hall to corner-a → **rejected as nonadjacent** (correct)
4. **Problem:** The same logical edge might be admitted after rebinding due to coordinate-only comparison rather than role-ID comparison
5. **Result:** Wrong logical edge admitted after rebinding; identity-only A/B fixtures concealed this failure

**Required repair:** Compare logical role IDs for adjacency; resolve role → anchor only for metric placement. Preserve nonidentity room bindings/schema. Do not resolve this by forbidding previously valid round1 bindings or rewriting room/engine schemas. All visible transforms use the correct pinned room configuration and runtime item location.

**Unique test impact:** Sol's independent reran 113/113 while this review ran; 14 reviewed hashes matched, 0 changed. 1 unique configuration audit.

---

## F5: Client rebuild leaks visual geometry; lifecycle/async protections absent

**Disposition: CHANGES REQUIRED**

**Evidence:**
- `sol-acceptance/browser-results.json`, geometryLeak: world.children 39 before Apply and 57 after two Applies.
- `app.mjs:10` — removes/disposes only meshes from the item map, then appends another complete wall/furniture/floor set. Each rebuild leaves nine old visual meshes/resources behind. This is not a different count of item definitions; duplicated room geometry is accumulating.
- `app.mjs:6` — creates an unowned ResizeObserver; line 30 creates an unowned async polling interval. No dispose/pagehide cleanup, abort controller, listener teardown or renderer/room resource ownership.
- `app.mjs:12,16,29-30` — assigns awaited load/new-run/save/command/poll results without operation/session/disposal guards. Checking server generation at poll line 30 does not establish request identity: every fresh runtime starts generation 1, so old/new distinct run responses can have equal generations. No request ordering/STOP latch or single-flight fresh action.

**Concrete reproduction:**
1. Initial load → world.children = 39 (30 item markers + 9 scene geometry)
2. First Apply → world.children grows, old meshes not disposed
3. Second Apply → world.children = 57 (30 item markers + 27 accumulated/leftover meshes)
4. **Result:** 39 → 57 world children increase; nine old visual meshes/resources leaked per rebuild

**Required repair:** Explicit scene groups/resource ownership and idempotent cleanup. Keep 30 stable instance identities and visible source/status/use/cooldown state. Dispose cancels work and late callbacks cannot mutate/recreate state. Guard every late callback. Expose read-only debug observations for transforms/resource counts plus a dispose hook for deterministic tests; debug must not inject objective success. Store/disconnect ResizeObserver; stop poll/renew/final-confirm timers; abort listeners and requests; dispose renderer and all owned GPU resources once.

**Unique test impact:** browser-probe.cjs reproduced F5 (39→57); additional probe observations. 1 unique geometry leak reproduction. Six real cooperative scenario/room journeys plus real item acquisition/use and targeted class/item effects in both rooms remain demonstrated.

---

## Audit Group Dispositions

| Requirement | Disposition |
|---|---|
| 3 distinct new scenarios / 6 classes / 30 instances per room | Definitions and happy-path implementations present; counts verified in source, not rejected as missing catalog work. |
| R2-S1 held-input correctness | CHANGES REQUIRED: R2-F1. |
| R2-S2 three-person common 5s interval | Happy-path/sequential tests present; retain them while fixing shared hold/lifecycle handling. |
| R2-S3 ordered name / Ward pause / canceled cast / once-only completion | CHANGES REQUIRED: R2-F2. Wrong-name and happy-path coverage present. |
| R2-C01/04/05/06/69/70 | Pure effects substantially present; UI effect coverage and lifecycle/reset cases need audit as above. No source redesign requested. |
| R2-I30 source item effects and ownership | CHANGES REQUIRED: R2-F3 and actual UI coverage. 30 shared IDs and 10/10/10 distribution are present. |
| R2-PORT named resolver/config/scene | CHANGES REQUIRED: R2-F4 and pinned scene/authoring audit. |
| R2-AUTH saved authoring/storage | Atomic revision/frame/data checks substantially present; geometry lifecycle and late-save/client state need R2-F5 work. |
| R2-SAFE terminal state/async/reconnect/cleanup | CHANGES REQUIRED: R2-F1/F2/F5. |
| Original work preservation | PASS for reviewed hash scope: 14 reviewed hashes unchanged; 98 protected changes reported 0 and independently checked by parent. |

---

## Unique Totals and Limitations

- **Total unique defect reproductions across Sol + Astra:** 5 (F1-F5), with 2 additional observed facts (3000ms renewal gap still completes light; delayed release for old input deletes a newer hold).
- **Original 113 passing tests:** Preserved real evidence; parent independently reran all 113 and sealed them under luna-frozen/. These 113 are not invalidated by the 5 defects; they simply do not cover those cases.
- **Sol's independent reran:** 113/113, 14 reviewed hashes matched, 0 changed. Source manifest records 98 protected files unchanged.
- **Astra's independent reproduction:** 5 defects (F1-F5) reproduced via `pure-probe.cjs` and `browser-probe.cjs` with `C:/Program Files/nodejs/node.exe` and private ephemeral test servers only.
- **Overlapping suites:** Not counted twice. The 87 original checks (52+14+21) remain historical passing evidence; this diagnosis does not rerun or invalidate that history.
- **No live or physical-phone results claimed:** All tests use ephemeral test servers; emulation only (390px Chromium capture). Full boss AI, physical AR, complete haunt campaigns, and live process restart are outside the frozen scope.
- **No implementation repairs performed:** This review is read-only; no source/dependency/git index edits, no live service restarts, no original engine edits.

---

## Final Disposition

**CHANGES REQUIRED** across F1-F5 with explicit audit group dispositions as documented above. The root will handle further diagnosis/repair then Sol acceptance; no implementation repairs are included in this review. The maximum 3-cycle cap remains; passing these tests does not authorize a live process restart; the existing automatic activation block remains unchanged.

---
*Review generated from read-only inspection of sealed cycle evidence, source manifest, repair diff patch, and diagnosis matrix. No new full boss AI / physical AR demands. Source citations: content/app.mjs:26, runtime.cjs:18-27, app.mjs:6/10/12/16/29-30, runtime.cjs:34-35, runtime.cjs:17, browser-probe.cjs, pure-probe.cjs, sol-acceptance.md, SOL-ROUND2-SPEC.md, CONTRACT.md, terra-cycle1/report.md.*