# Grok review takeover diagnosis

2026-11-19. Ian requested takeover of review coordination and investigation of Grok failures.

## Verified target

Existing dirty checkout D:/AR-Party-Horror, master base 4e9c21f6b79b7dc20f7c2d662908941a8d9cbf76, no remote. Frozen submission is room-assets-round3-20261119/luna-sealed, previously recorded 182 passing and five failing checks. This investigation does not count as independent review or acceptance. Persistent scene is http://127.0.0.1:3222/, mapper http://127.0.0.1:61469/map. Public v6 is unchanged; no activation is part of this investigation.

## Observed failure and successful control

- Failed room health-check session: Grok PID 27896, created 2026-11-19T19:34:34.072Z with cwd D:\. Inference completed in 11,579 ms; initial Get-Location tool never returned before cancellation. This was not slow review reasoning.
- Failed multipart review: Grok PID 31748, created 20:44:27.447Z with cwd D:\. Inference completed in 15,813 ms. Read of its offloaded prompt remained pending for approximately 83 minutes. Follow-up packets queued behind it could not advance the review.
- Failed fresh retry: Grok PID 48168, created 22:19:56.648Z with cwd D:\. Tool preparation completed at 22:20:02.523Z; no inference_start or review/tool result was recorded before the 30-minute cancellation. Shortening the prompt did not correct the runtime workspace.
- Successful control: earlier health check and full Round2 diagnosis launched from existing project mcp:a3966f1a-6df5-41ac-86d6-d5d0eebc2071. Actual command output confirmed cwd and git root D:/AR-Party-Horror. Both command and Read completed on their first attempt. Successful diagnosis PID 18892 was created 17:50:26.119Z with cwd D:\AR-Party-Horror and completed substantive review.
- The wrong parent project 3b11b8d1-435f-4a96-a791-355c84f0a75c is bound to D:/. Putting a different path in a child prompt does not change that binding. Local cross-project delegate targets are rejected by T3.
- D:/.git/index.lock still exists (zero bytes, timestamp 2026-10-05T07:02:42Z). Current T3 traces report Git index locked in D:\. Earlier investigation recorded checkpoint capture timeout after 30,000 ms in that same root. No lock was deleted and no unrelated process was killed.

Conclusion: the verified operational defect is repeated dispatch from the wrong drive-root workspace. The tool/checkpoint control path is the likely stall mechanism, supported by prior checkpoint timeouts and current root index-lock errors. These observations do not prove the exact internal deadlock or a Grok-wide outage. Successful same-model work in the proper project gives a tested recovery path without provider substitution.

## Recovery in progress

The existing correctly bound Haunt coordinator was resumed using t3_thread_send (no new top-level thread). It owns launching a new Grok 4.7 delegate, proving actual tool execution, and continuing the original Grok -> Nemotron diagnosis -> Terra repair -> new Grok review -> Sol acceptance -> full integration sequence. Maximum three corrective cycles and the requested 30-minute stall boundary remain. No implementation ownership is taken by this diagnosis thread.

Correct coordinator: mcp:launch:2755c00d8ddf3d73ad4daaa412d47b64ccac27a0560293ed31fbb517eab1b455, run ordinal 4.

Coordinator reported actual cwd and Git top-level both D:/AR-Party-Horror. Overseer independently ran verify-seal.py at 23:27:17Z: all 15 sealed source files, 107 protected files and seven pinned intake inputs match, with no drift.

Recovery proof subsequently relayed by the bound coordinator: new Grok 4.7 high review task bde94ea1-d737-4605-93e0-528461bbdf01 completed its first command with EXIT 0, actual CWD and GIT_ROOT D:/AR-Party-Horror, expected master HEAD, and successfully read CONTRACT.md line 1. Full review continues in grok-review-bound1/; no verdict is claimed here. Its one-time cancellation deadline is 2026-11-19T23:57:15Z. Correct binding has restored actual tool execution; this strengthens the workspace diagnosis without establishing the exact internal lock mechanism.

Completed outcome: the actual Grok review finished in approximately 12 minutes with CHANGES REQUIRED, recorded in grok-review-bound1/report.md. The bound coordinator reports the cancellation deadline disabled. The reviewer independently verified the unchanged 15/107/7 seal and ran a missing-sidecar HTTP probe. This proves restored substantive review execution, not only startup. The overseer read the full report and retained the required repair/acceptance gates. Three protected loadRoom regressions, validate response semantics, missing-sidecar revision handling, and mandatory RA evidence remain unresolved. Two disputed interpretations (96MiB source bytes versus active resource estimate; fixture spatial expectation) go to Sol before repair. Final PASS must inspect complete changed handwritten source; the present rejection explicitly inspected slices.

Overseer subsequently read SOL-REVIEW1-CLARIFICATIONS.md and ROOT-REVIEW1-CLARIFICATION-APPROVAL.md in full. They preserve source/resource budget amounts, immutable original tests, independent real route rejection, and both separate persistence/reconnect proofs. No additional approval or implementation writer is needed from this thread. Actual Nemotron diagnosis1 is running under the bound coordinator; Terra remains gated on its written diagnosis. No diagnosis or repair completion is inferred from the running state.

Diagnosis1 quality gate: coordinator rejected the completed output after detecting summary overwrite and recovered its detailed earlier write. Overseer inspected recovered-original.txt and agrees it is unusable: it repeats the rejected activeBytes cap, attributes Grok executions to Nemotron, omits required lifecycle/concurrency mappings, and gives contradictory source ownership. Additional corrections sent to coordinator: original170+17new=187 checks, with three protected and two new failures; repaired source needs a NEW Terra seal while preserving luna-sealed, not a zero-drift check against the old source seal. Require final artifact readback/hash to prevent another summary overwrite. Coordinator has started a new actual Nemotron correction; no substitute or implementation writer is introduced here.

Later authorized recovery: after three rejected Nemotron outputs, Ian authorized Sol to correct the diagnosis. Sol completed sol-diagnosis1/report.md; overseer independently verified 35,349 bytes and SHA256 371b8dacbed37f877f344d60a2c3eef32524625a297382e034d9b30a50832d58 and read TERRA-CYCLE1-HANDOFF.md. Its appended source-writer assignment supersedes the earlier awaiting-diagnosis preamble. Cycle1 is assigned to Terra alone across five named runtime files, bounded new helpers/tests, and evidence. All 107 protected files and seven inputs stay immutable; full RA evidence, a new Terra seal, Grok re-review, separate Sol acceptance and final integration remain required. No source or activation edits were made by the overseer.

Final Grok gate: after Terra cycle1 and root's bounded cycle2 copy correction, actual Grok returned PASS for root-cycle2. Overseer verified report 28,951 bytes and SHA256 38eb95e030917e0b8775282dcecc69562be41c10b1049ce0e5b5ddd88d2fc828. The report explicitly records all 15 handwritten files, full 230,470-byte/1,307-line baseline patch, full manifest and original SOL-SPEC RA01–10 obligations. Overseer ran verify-seal.py root-cycle2 at 2026-11-20T02:27:34Z:16 source/107 protected/7 inputs match, no drift. Fresh separate Sol acceptance is underway and exact-seal root integration remains required; no activation or publication is claimed.

Ruflo routing returned no-match default; model routing suggested Opus with 0.576 confidence. Explicit user-selected Grok 4.7 is retained. No fallback provider is used.

## Evidence

Read-only T3 activity from the failed room review, fresh retry, successful bounded workspace check and existing Haunt coordinator; C:/Users/ianmy/.grok/logs/unified.jsonl (selected metadata only); C:/Users/ianmy/.t3/userdata/logs/server.trace.ndjson.1 (index-lock error); previous content-round2-orchestration-20261118/GROK-STALL-INVESTIGATION.md. Credentials and private agent memories were not read or copied.
