# Sol round 2 section acceptance — CHANGES REQUIRED

2026-11-19. Target: D:/AR-Party-Horror, dirty master baseline 4e9c21f6b79b7dc20f7c2d662908941a8d9cbf76, no remote. Interface horror-content/1 consumes haunt-metric-sandbox/1. Nemotron review1 PASS and the 113 passing checks are preserved evidence, but they do not satisfy the independent section gate in the presence of the concrete failures below. Do not integrate/activate this delivery yet.

Sol read the frozen specification/contract, actual runtime/client/router/catalog/storage/test sources and reviewed diff, original-source boundaries, source manifest and Luna resolution/logs. Sol recalculated all14 reviewed file hashes:14 matched,0 differences. Source manifest records98 protected files unchanged. Parent independently reran113/113 while this review ran. Sol did not rerun the whole suite, alter implementation, restart a live process or launch a service. Two narrow probes under sol-acceptance/ ran with actual code and private ephemeral test resources; successful reruns exited0 and wrote the JSON evidence below.

## Verified blockers

### R2-F1 — released input can complete a light hold

Evidence: sol-acceptance/browser-results.json, earlyRelease; actual Chromium plus real ephemeral HTTP server. Probe holds the real begin response, releases the pointer before that response reaches the client, then delivers the response. With no further held input, the runtime records light-complete and progress becomes1 about3seconds later. This is an invalid completed hold, not a hypothetical network concern.

Source: sandbox/content/app.mjs:26 awaits command(begin) before recording a held/capture/renewal state. Pointerup runs while renewTimer is null, so release sends nothing. The delayed continuation starts renewal even though the pointer is already up. Runtime tick at runtime.cjs:25 accepts lease-driven deadline without the contract's separate still-held final confirmation. renew at line19 also updates lastAt before enforcing a late lease boundary; diagnosis must assess that path against the same hold-identity requirement.

Violates frozen spec H6 row and Hold lifecycle: actual down/live renewal/release/final confirmation, no timer-only completion after release. Required repair evidence: deterministic real-browser deferred begin then pointerup/cancel/blur/hidden/STOP/fresh/dispose cases; old hold identity cannot renew/cancel/finish a retry, and release before begin acknowledgement never gains progress. Keep continuous valid H6/H7/H9 journeys working.

### R2-F2 — H9 cancellation banks a canceled Banish; completion fires twice

Evidence: sol-acceptance/pure-results.json, h9Cancel. An ordinary Banisher holds1000ms, releases, then begins a separate1000ms hold while the two Ward holders stay active. The first release leaves banishElapsed1000, and the second distinct hold reaches COMPLETE. Frozen spec distinguishes Ward loss (pause) from Banisher release/movement/disconnect (cancel current hold). The implementation conflates those cases.

The same probe's h9ContinuousCompleteEvents is2 for one continuous valid cast. runtime.cjs:27 contains two completion branches; finish clears stored holds but local references remain and the second branch can finish again. runtime.cjs:20-21 cancellation has no Banish owner/hold-progress reset. This can duplicate downstream completion effects even though current tests only assert lifecycle text.

Required evidence: Ward-only drop pauses and resumes exactly the accrued valid time; Banisher release/move/disconnect/lease expiry cancels and restarts from zero; new Banisher cannot inherit prior progress; one cast emits exactly one banish-landed/complete event; exact normal/Locksmith boundaries and simultaneous distinct-player requirements remain valid in both room frames.

### R2-F3 — one worn Garlic protects every participant

Evidence: sol-acceptance/pure-results.json, garlic: wearer=true AND nonWearer=true for blocked vampire bite after only wearer equips r2-d270-01.

Source: runtime.cjs:35 scans all active item effects globally, without matching the worn effect to its wearer/target actor. This violates D270's source distinction: wearing protects the wearer; hanging at a door protects the doorway. The current test checks a wearer and other damage but never an unprotected teammate.

Required evidence: two-player worn protection only on the actual wearer; independent door protection at its bound door; correct expiry/STOP/replay and drop/ownership behavior; no protection against unrelated damage/scenarios; no uses/cost spent for unsupported target. Route through actual UI item acquisition/use/contact in both rooms, not only direct reducer tests.

### R2-F4 — valid role rebinding breaks legal movement

Evidence: sol-acceptance/pure-results.json, validReboundHallToCornerA. Probe swaps hall/hall-fork bindings AND corresponding anchor positions, then validates that room using accepted round1 validateRoom. The room remains valid and logical hall->corner-a remains a graph edge, but ContentRuntime.move rejects it as nonadjacent.

Source: runtime.cjs:17 obtains anchor IDs with placements[logicalRole] and compares those anchor IDs against graph.edges, which contain logical graph-role IDs. Coordinates/bindings and graph topology are separate contracts. This can also admit the wrong logical edge after rebinding. Frozen portability requires nonidentity binding support; identity-only A/B fixtures concealed the failure.

Required evidence: unchanged behavior/graph under valid nonidentity bindings in both rooms, allowed and disallowed movement cases, actual scene/item positions and current room frame. Do not resolve this by forbidding previously valid round1 bindings or rewriting room/engine schemas.

### R2-F5 — client rebuild leaks visual geometry; lifecycle/async protections absent

Executed evidence: sol-acceptance/browser-results.json, geometryLeak: world.children39 before Apply and57 after two Applies. app.mjs:10 removes/disposes only meshes from the item map, then appends another complete wall/furniture/floor set. Each rebuild leaves nine old visual meshes/resources behind. This is not a different count of item definitions; duplicated room geometry is accumulating.

Source-backed additional gaps requiring bounded diagnosis/regressions (not claimed as completed probe reproductions):

- app.mjs:6 creates an unowned ResizeObserver; line30 creates an unowned async polling interval. There is no dispose/pagehide cleanup, abort controller, listener teardown or renderer/room resource ownership. Hold renewal also has no document-hidden cancellation. The newly added page does not preserve round1's repaired lifecycle guarantees.
- app.mjs:12,16,29-30 assign awaited load/new-run/save/command/poll results without operation/session/disposal guards. Checking server generation at poll line30 does not establish request identity: every fresh runtime starts generation1, so old/new distinct run responses can have equal generations. There is no request ordering/STOP latch or single-flight fresh action. Nemotron's generation-check citation is therefore not evidence of client async safety.
- Server join endpoint routes.cjs:16 always creates a new actor/token; browser identity is memory-only at app.mjs:22. No route/command invokes runtime.disconnect at line14 on client loss. A running page reload loses its credential and cannot rejoin the existing actor because a new join is rejected after start; closed clients remain connected. Diagnose a bounded authenticated reconnect/disconnect/lease policy rather than claiming native lifecycle support.

Required evidence: actual geometry/resource counts stable across repeated Apply/Save/Reload/room changes; dispose cancels work and late callbacks cannot mutate/recreate state; deterministic deferred old poll/load/save/begin/fresh responses, duplicate fresh action, failure retaining usable session, STOP persistence; authenticated reconnect and disconnected hold cleanup. Client sequence/generation checks must bind run identity, not only a number reused across runs.

## Remaining required-coverage and fidelity audit

These observations are source/test inspection gaps for the separate diagnostic worker, not additional unbounded implementation scope:

- Frozen spec requires real browser collect/use item, visible pickup/effect state, actual class effects in both configurations, and no runtime errors. browser.test.cjs's six scenario journeys never click acquire/use/contact, and its seventh case only cycles profession option text. It has no pageerror collection. The H6 journey tries selecting Locksmith AFTER RUNNING, which choose rejects, so its success does not demonstrate that selected class. Pure runtime coverage is useful but does not fulfill these missing UI obligations. Add targeted meaningful journeys rather than duplicating36 full campaigns.
- Runtime pins room/layout objects on creation (routes.cjs:15), but the client loads mutable current layout separately in loadRoom and redraws unsaved author edits during an existing run. refresh displays layout.revision rather than state.itemLayoutRevision. Joining a B run with only its generated ?run= URL defaults the scene to A, because init chooses the room query/default before reading the run's authoritative room ID. Diagnose explicit running pinned configuration versus author-preview state, and provide a correct share/join URL; do not overwrite saved author data to mask it.
- app.mjs draw/refresh renders room geometry and30 item meshes only; it does not render participant/objective transforms. Dropped items retain their authored marker position even though runtime.drop changes nodeRole. An owned active item is hidden by refresh before its emissive effect can be seen. The intended 3D interaction visibility and actual state-to-mesh assertions need an implementation/coverage disposition. This does not demand new monster AI, imported models or full bosses; simple source-backed markers suffice.
- Frozen typed command requirement is only partially enforced at runtime.cjs:38: extra top-level keys rejected, but payload keys/types are not exact typed schemas. Check malformed/missing/extra payload fields and duplicate/stale command behavior before claiming strict protocol validation. routes.cjs inserts a token before join succeeds, so failed repeated joins can grow token state; keep the bounded manager requirement in view.
- catalog.cjs:16 labels the entire D209 row LOCKED, while the frozen spec states only its kept20-damage concept is locked and timing fields are DRAFT. Preserve per-field provenance or clearly label mixed status; do not invent a new lock. S-BOSS/M33 H9 boss hazard omissions should stay visibly identified as objective-only, without full-haunt completion wording.

## Requirement disposition

| Requirement | Disposition |
|---|---|
| 3 distinct new scenarios / 6 classes /30 instances per room | Definitions and happy-path implementations present; counts verified in source, not rejected as missing catalog work. |
| R2-S1 held-input correctness | CHANGES REQUIRED: R2-F1. |
| R2-S2 three-person common5s interval | Happy-path/sequential tests present; retain them while fixing shared hold/lifecycle handling. |
| R2-S3 ordered name / Ward pause / canceled cast / once-only completion | CHANGES REQUIRED: R2-F2. Wrong-name and happy-path coverage present. |
| R2-C01/04/05/06/69/70 | Pure effects substantially present; UI effect coverage and lifecycle/reset cases need audit as above. No source redesign requested. |
| R2-I30 source item effects and ownership | CHANGES REQUIRED: R2-F3 and actual UI coverage.30 shared IDs and10/10/10 distribution are present. |
| R2-PORT named resolver/config/scene | CHANGES REQUIRED: R2-F4 and pinned scene/authoring audit. |
| R2-AUTH saved authoring/storage | Atomic revision/frame/data checks substantially present; geometry lifecycle and late-save/client state need R2-F5 work. |
| R2-SAFE terminal state/async/reconnect/cleanup | CHANGES REQUIRED: R2-F1/F2/F5. |
| Original work preservation | PASS for reviewed hash scope:14 reviewed hashes unchanged;98 protected changes reported0 and independently checked by parent. |

## Evidence, limits and next gate

Luna raw round2-content.tap has26 passing subtests, exit0; prior evidence52+14+21=87. Parent independently reran all113 and sealed them under luna-frozen/. Sol preserves those successes and makes no claim that the failed cases were in those suites. Nemotron PASS remains the actual reviewer result, but its Ward-drop wording and async/client-generation attribution are inaccurate; no fabricated reviewer CHANGES REQUIRED verdict is substituted for it. This is Sol's independent rejection under the section-fit gate.

Reproduce narrow probes from repository root with C:/Program Files/nodejs/node.exe followed by gameplay-dev/content-round2-orchestration-20261118/sol-acceptance/probe.cjs or browser-probe.cjs. Pure fixtures set roles/fragment discovery directly only to isolate downstream reducer failures; they do not claim full gameplay journeys. Browser probe uses real UI movement, pointer down/up, delayed HTTP acknowledgement and actual mesh counts. Successful browser rerun closed its browser/server and private temp root. An initial probe attempt was interrupted after waiting for an offscreen pointer event; the corrected probe explicitly scrolls the control into view and has a begin timeout. No initial hang is blamed on implementation.

ASTRA ACTION: return this precise finding package to the separate approved diagnostic worker, then Terra targeted repairs/tests, Nemotron independent re-review, and Sol re-verification. No repair cycle has been completed in round2 yet; retain the maximum3-cycle cap. No source implementation edits were made in this acceptance pass. Activation remains separately blocked by automatic approval policy; do not retry or bypass launches. This review does not reopen full bosses, physical AR, catalogs, asset licensing or unrelated original code.
