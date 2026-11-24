# P0: Branch and dirty-worktree report (2026-11-23)

Responds to the audit `HAUNT_Current_Build_Audit_and_Next_Build_Path_2026-11-23.md` §6 P0. Read-only, apart from the additive backup refs and files below.

## Branch map
| Ref | Commit | Role |
|---|---|---|
| `master` | `4e9c21f` (3 Nov) "Phase 1 security fixes" | Protected native baseline (Unity + TS host, Socket.IO/XState). **Unchanged.** No Phase 2 code merged into it. |
| `build/haunt-full-roster-20261121` (HEAD) | `640a44a` | Active browser runtime plus the integration branch. 32 commits on top of master (merge-base = `4e9c21f`). Local only, no remote. |
| `refs/takeover/gpt-wip-20261122` | `634fe78` | GPT's uncommitted snapshot from 22 Nov. Not an ancestor of HEAD. It holds the native location/room/Phase1 files (host/src/location-*, room-*, phone Runtime/Phase1Flow, RoomTrackedScan, RoomMapper*). Those files are still on disk, untracked. |
| `refs/backup/p0-dirty-20261123` | `5e8e67b` | NEW: stash-style snapshot of every tracked dirty file at the P0 snapshot. Nothing in the worktree was changed. |

Answer to the audit's open question: the main-merge rule was **not violated**, because master is still `4e9c21f`.

## Dirty native work (protected, not reviewed or merged)
- 17 tracked native files modified, dated 14–17 Nov (before the takeover): host/src {audit, database, events, machine, rooms, server, socket, views}.ts, package(-lock).json, tsconfig; phone QRJoin.cs, SocketClient.cs, Lobby/Play/ScanController.cs. 1447 lines added, 1257 deleted.
- `phone/Assets/Scripts/Runtime/ARPartyHorror.Runtime.asmdef` is **deleted** in the worktree. It still exists in master and in the backup ref.
- The worktree edits differ from the GPT snapshot, so the backup ref is the only copy of them.
- Patch: `ops/haunt-build/p0/native-dirty-20261123.patch` (sha256 `a4853bbf…4a2f`).
- About 328 untracked paths in total (evidence, builds/android, gameplay-dev runs, start scripts). Nothing was deleted.

## Not done (needs Ian or a later task)
- A diff review of the native edits against `4e9c21f`: does the host still typecheck, and does Unity compile without the asmdef?
- Committing the native work to its own branch: an owner call.
- Inspection portal panels (§10) and separating browser and phone test evidence: still queued.
