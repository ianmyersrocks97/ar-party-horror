# Sol independent acceptance — Terra cycle1: CHANGES REQUIRED

Recorded 2026-11-19. Repository D:/AR-Party-Horror, dirty master base4e9c21f6b79b7dc20f7c2d662908941a8d9cbf76; no remote. Interface horror-content/1 consumes unchanged haunt-metric-sandbox/1. Scope remains3new DEV objective slices,6functional T1 classes,30stable placement instances in each of2saved arrangements. No full boss campaign, physical phone or live activation claim.

This evaluates CURRENT sealed cycle1 source, not the historical pre-repair source. Sol read the frozen specification/contract, all15 diagnosis dispositions, Terra report/refrozen evidence, corrected Nemotron review3, current client/runtime/router and repair/test sources. Independently recalculated the15 sealed reviewed file hashes:15matched,0changed. The seal records98protected files unchanged, independently checked by parent. No source/dependency/git/live-process changes by Sol; only this report and private probe artifacts.

Most cycle1 repairs are substantive and working. Nevertheless, two current functional failures and one reproducible disposal continuation remain. They require correction before section acceptance/integration. Nemotron review3 PASS is preserved as its actual verdict; this is Sol's independent section-fit rejection.

## Current reproducible findings

### C1-01 — retry-cap saturation prevents STOP

Priority1; R2-SAFE. Current source: sandbox/content/runtime.cjs:41, with stop implementation at:39.

The bounded retry map intentionally rejects new gameplay commands once4096cached requests have been accepted. That bounded policy is not itself rejected. The defect is that the generic capacity guard runs before STOP dispatch, so it also prevents terminal termination.

Sol's current-source pure probe executes4096legitimate distinct authenticated-runtime contact commands, then submits a correctly shaped current-generation STOP from the connected actor. Result:

```
stopAtRetryCap: "Command retry capacity reached"
retryCap: {commands:4096,lifecycle:"RUNNING"}
```

Evidence sol-acceptance-cycle1/pure-results.json. No malformed request or direct cache insertion is used to create the saturated condition. The runtime remains RUNNING; normal HTTP authenticated command dispatch calls the same method, so no client retry repairs this state. A bounded cache policy must preserve authenticated STOP/cancellation termination. Keep stale/auth/schema validation and dedup limits; do not remove bounds or allow gameplay replay to solve this.

Required regression: fill the supported retry boundary through legitimate commands, verify new gameplay stays bounded/rejected, then authenticated STOP succeeds and clears live input/effects; stale/foreign identities still fail and repeated STOP is harmless. Inspect release/cancel termination paths at saturation too. This is within the existing lifecycle/typed-command disposition, not a new feature request.

### C1-02 — no visible author preview after Apply/Save/Reload

Priority1; R2-AUTH/AUTHOR-01. Current source: content/app.mjs:10 (draw chooses runRoom/runLayout whenever present),:17 (initial page immediately acquires pinned run configuration),:32 (Apply/Save/Reload), content/index.html (no scene/author-preview selector).

Keeping the running scene pinned is correct and must remain. The regression is that the editor never renders its draft/saved preview anywhere: even before joining or starting a scenario, the initial READY run permanently supplies the only canvas's configuration. Authoring succeeds in data but its 3D result stays invisible.

Actual Chromium/private HTTP reproduction on a default READY page:

1. Select r2-d209-01. Its visible marker is[1.9,.53,2.25].
2. Change X offset from-.1m to+.08m; Apply reports "Applied:2.08,0.15,2.25m". Draft offset changes, but marker remains[1.9,.53,2.25].
3. Save revision1 and Reload. Saved offset is[.08,.15,.25], but the visible marker still remains[1.9,.53,2.25]. Status reads pinned item revision0 and "author preview rev1". There is no visible preview mode/button or second preview scene; all actual scene geometry remains pinned revision0.

Evidence sol-acceptance-cycle1/browser-results.json, authoring. A correct preview marker would have X2.08 with the existing visual height offset. Starting a fresh gameplay session should not be required merely to SEE an editor Apply. Add an explicit usable author preview while preserving the pinned active scene and its actors/session/revisions. Keep source/room/frame resolution and independent saved-data validation.

Required regression: on READY and RUNNING sessions, a real author-preview interaction visibly moves the selected actual Three marker after Apply, shows the saved point after Save/Reload, and changing author room displays that room's preview. Toggling back to the active run must retain its original pinned transforms/revisions, terminal STOP and participant state. Test both room configurations, actual marker transforms and frame labels, not only draft JSON or feedback text.

### C1-03 — aborted author load mutates DOM after dispose

Priority2 residual of F5/async lifecycle. Source: app.mjs:22 room-change handler catch writes status unconditionally; similar unguarded user-action error continuations remain at:24-27,30-32. dispose at:34 sets alive=false, increments epoch and aborts the shared request controller, but those catch handlers do not use that guard.

Sol holds the real GET for roomB after the user changes the author room, then invokes __contentDebug.dispose. Before dispose status is the READY pinned-run/author-revision label. After abort, the caught error changes it to "signal is aborted without reason". This is a real late error continuation, not an assertion that the new success-path guards are missing.

Evidence browser-results.json, pendingLoadDispose. Suppress success AND error continuations for disposed/superseded operations. Do not remove user-visible errors on a still-active failed operation. Required regression: deferred load/save/command/join/fresh error or abort after dispose leaves DOM/state/resource observations unchanged; active valid failures still show useful feedback.

## Independent successful retests and corrected scope

Three narrow scripts ran with C:/Program Files/nodejs/node.exe from repository root; all successful executions exited0 and saved their observations under sol-acceptance-cycle1/. These are diagnostic/acceptance probes, not added unique tests to inflate the157total.

- probe.cjs / pure-results.json: canceled1000ms H9 cast followed by a distinct1000ms input remains RUNNING with only1000ms in the new cast; worn Garlic protects wearer=true/nonwearer=false; valid accepted nonidentity room allows logical hall->corner-a. The same probe demonstrates C1-01.
- f1-browser-probe.cjs / f1-browser-results.json: real pointer release before deferred begin acknowledgement now yields progress0 and hold-cancel, fixing initial F1. Two actual Apply rebuilds keep world.children42->42, fixing the original9meshes-per-rebuild leak.
- browser-probe.cjs / browser-results.json: real author Apply/Save/Reload and pending-load/dispose observations demonstrate C1-02/C1-03. Browser/server/temp data were closed/cleaned in finally. No live listening process was changed.

The pure fixtures directly set objective discovery/actor positions only to isolate reducer timing, as in the existing focused tests; they do not claim full scenario journeys. The browser probes use actual rendered meshes and UI/HTTP interactions, without injected completion snapshots. Existing complete cooperative journeys remain separate mandatory evidence.

## All15 diagnosis dispositions against current source

| Diagnosis disposition | Current assessment |
|---|---|
| F1 pending begin / held identity | RESOLVED in exercised case: intent recorded before await, matching IDs/watermarks, explicit current confirm; actual released input stays at0. Keep repaired cancellation matrix. |
| F2 H9 cancellation / double completion | RESOLVED in exercised cancellation; accrued time lives on Banisher hold and guarded confirm/finish path replaces old duplicate branches. Repair tests cover Ward pause and exactly-once events. H9 individual durations remain2000/1800ms; H7 collective duration is5000ms. |
| F3 wearer/deployed Garlic/Salt | RESOLVED in exercised wearer test; current reducer matches wearer+owner, drop clears wear and separate deployed records remain door-bound. Existing two-frame effect regressions remain required. |
| F4 logical role/anchor topology | RESOLVED in exercised valid rebound movement. Adjacency now uses logical roles; resolver supplies metric positions. |
| F5 scene/resource ownership | Original mesh accumulation RESOLVED42->42; observer/poll/request/renderer cleanup now exists. Residual C1-03 disposal/error continuation requires repair. |
| Typed commands/dedup/admission/layout root | Exact envelope/payload validation and bounded successful-request cache now present; failed joins allocate credentials after admission. Residual C1-01 blocks STOP at the intentionally bounded capacity. |
| Live hold expiry/final confirmation | Current tick expires at boundary before renew, confirm is separate, current-input confirmations required. New timing/identity tests exercise this; old2699ms lease-jump fixture is not treated as valid input. |
| Async run/STOP/fresh/disposal | Run/actor/epoch/monotonic revision guard and per-run terminal latch, single-flight fresh now present. This is different from the old numeric-generation-only check. Residual unguarded error continuation C1-03, not a claim those guards do not exist. |
| Manager ownership | Current per-server manager/close fencing replaces old module-global run map. HTTP tests cover separate managers/cap/close. No backend/process manager expansion demanded. |
| Authenticated resume/disconnect | Current sessionStorage token, resume connection epoch, state heartbeat and request-observed5sDEV lease exist. Tests cover actual reload and old-epoch rejection. Native background delivery remains unqualified as documented. |
| Pinned configuration / run-onlyB link | Pinned state endpoint/run rendering now present and correct in design; preserve it. Author preview is still absent visually: C1-02. |
| Actor/objective/item/effect transforms | Primitive actor/objective/deployed markers and runtime owner/drop role resolution now exist; old static30-only criticism is withdrawn. Author preview distinction remains C1-02. |
| Six class / three item UI effects in both rooms | Expanded current browser tests now exercise effects and pickup/use/contact; parent refrozen70content log includes those tests. Do not repeat the initial selector-only/missing-item claims about old tests. |
| Provenance / DEV omissions | Terra report/current catalog/help explicitly separate D209 locked damage concept from draft surrounding fields, and identify H6/H7/H9 omitted full-haunt systems. Preserve that boundary; no new user locks demanded. |
| Atomic candidate Apply / exact layout roots | Candidate bounds/collision checks precede draft mutation and use room clearance; storage root checks and rejected-save behavior are covered. C1-02 is display feedback, not a claim the data save failed. |

## Evidence accounting and next gate

Current refrozen receipts:70content +52original engine +14original scene +21original sandbox =157passing, with corresponding exit0logs. Sol read Terra's refrozen content summary and current test/source paths; parent is rerunning integration separately. Do not cite Nemotron's56subtotal or mix98protected files with157tests. Its matrix/citations and H7/H9 timing wording contain clerical inaccuracies; source and executed probes take precedence. Nemotron review3 PASS is genuine but is not independent Sol acceptance.

Source seal: terra-cycle1-sealed/source-manifest.json,15reviewed files unchanged during this check;98protected changes recorded0. Initial sol-acceptance.md remains historical and untouched. This report does not assert old defects remain after repair; only C1-01..03 are current return findings. The fixed cases and expanded coverage are explicitly credited above.

ASTRA ACTION: return the three bounded findings for the next authorized diagnostic/repair/re-review sequence, then Sol acceptance again. Parent may recheck Grok availability under Ian's temporary diagnostic substitution instruction; Sol does not dispatch or silently substitute providers. One round2 corrective cycle has completed; maximum3still applies. Preserve active scene pinning, repaired holds, original157regressions and all original work while fixing these. No integration/local activation yet; automatic launch-policy block remains separate and must not be bypassed.
