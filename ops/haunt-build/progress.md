# HAUNT full-roster build — checkpoint

**Resume 2026-11-28, roster authorization:** use `C:/AR-Party-Horror`, branch `build/haunt-full-roster-20261121`. Ian explicitly resumed independent H/I/P work. Current worker identities, exclusive paths, source bindings and next tasks are in `continuation.json`. D213/D227 isolated candidate committed `d9e3bb53a808a27c9b6a1ee9d55f6d2c44502ddf` after 11/11 tests; Sol review pending. Root P010 gated server consumer committed `320478e0d10ce9cbab12f8ebd6e2e3d5a62a9ec2` with 37 focused tests and 976/976 stable-source server checks; H011 Pharaoh fire-contact authoring uses the new Sol source contract. Native P2 remains at its physical-phone gate. No preview restart, public deployment, formal Grok acceptance or whole-roster completion. The entries below are historical checkpoints, not current worker/next-task instructions.

Updated 2026-11-22 ~19:30 PST by Claude (takeover lead). GPT history: `git log`, `refs/takeover/gpt-wip-20261122`, reviews/.

- Branch `build/haunt-full-roster-20261121`, local only. GPT scheduler disabled (single writer).
- Commits this campaign: `c0f88b3` H010 Dracula mirror; `f3f2133` registry = manifest 105/315; `15923ef` P010 Faith Leader module accepted (RR-1 lapse fix, independent retest ACCEPT; not wired yet); `bb8eda7` C-006 capture/scare DEV producers → 7 new playable tiers (76 T1-3, 79 T1-2, 86 T1-2).
- Last regression at bb8eda7 tree: 904/904 non-browser (`test_runs/c006-semantic-HOvvmA`), 24/24 emulated phone (`test_runs/c006-phone-CUhHh8`). Browser runs overwrite historical artifacts in test_runs: back them up before a run and restore after (101 restored this session).
- Registry tier status: 74 implemented, 20 partial, 15 blocked, 202 PENDING_DEPENDENCY (each lists the missing hook), 4 SPEC_BLOCKED (CEO scaling OPEN; Contractor 36 T3 "first hit" scope).
- Missing-hook families (tier counts, overlapping): door/barricade/vent 71, reveal/marker 40, monster behavior 39, noise 28, Director Q&A 24, dodge/hit 22, coins/shop 19, revive 18, battery 10, capture 7, round charges 7, scare 4.

## Minotaur full haunt (priority since Ian 22 Nov: one haunt playable end to end)
- `40ea143` brain v1, `152bfea` haunt loop, `ff8db0c` rejoin/grace/phone UI. 92/92 minotaur tests, 56/56 qualify, 18/18 scene; seeded replays in test_runs/minotaur-full-haunt.
- LAN smoke OK (page 200, join+secret, LOBBY snapshot). Start: `D:/AR-Party-Horror/Start Minotaur Haunt.cmd` → phones open http://192.168.0.7:3220/. NOT yet played on real phones.
- Still simulated: R2 strikeWave button; calves/support creatures/50-dmg charge don't attack; WIN/LOSE overlay not browser-exercised. OPEN defaults: fell 10s, R1 2 deliveries, R2 3 waves, breather 45s, 2 false offerings, disconnect grace 60s, rejoin TTL 10 min.
- Item roles (Ian): usable/ambiance/hazard-cover; 280 S/E/COM unclassified awaiting Ian.

## In flight
- None.

## Next queue (queue.sqlite3; `python ops/haunt-build/campaign.py status`)
1. P010 runtime consumer: wire `profession-faith-leader.cjs` begin/observe/confirm into runtime hold commands (pattern: dracula-mirror-runtime.cjs).
2. Extend `profession-event-hooks.cjs` with more DEV producers in the same style: noise ping (28 tiers), Director Q&A (24), monster ignore/decoy (39). P009 Therapist consumer. I011 D213/D227 author (Luna claim stale since GPT stopped; reclaim).
3. Reveal and monster-behavior hook contracts (~79 tiers): needs a C-lane design of monster attention/ignore/decoy state first.
4. Items: 280 S/E/COM IDs SPEC_BLOCKED (no effect text in masters); that needs Ian or the source author.

Gates: 0 SYSTEM_VERIFIED. Preview `APPROVAL_BLOCKED` (no persistent restart or public release). Grok reviewer ENV_BLOCKED; Claude Sonnet subagents are used for independent review instead.

Resume: `cd D:/AR-Party-Horror && python ops/haunt-build/campaign.py status`, then read this file and CURRENT_STATE.md.

## 23 Nov — external audit received (HAUNT_Current_Build_Audit…2026-11-23)
- P0 done read-only: ops/haunt-build/p0/P0-BRANCH-MAP-20261123.md. master still 4e9c21f (no Phase 2 merge). Dirty native host/phone edits (14–17 Nov) backed up to refs/backup/p0-dirty-20261123 (5e8e67b) + p0/native-dirty-20261123.patch. asmdef deleted in worktree.
- Ian 23 Nov: A1+A2+A3 YES (p0/OWNER-DECISIONS-A1-A3-20261123.md). Now P1 (finish browser Minotaur: attack consumers, win/lose browser tests, real-phone LAN = BROWSER_DEVICE_PASS only).
- P1 committed a038dce: attacks (calf/R2 wave/charge w/ sidestep, lane hops), strike {targetId} boundary, R3 series cooldown, server dispatch try/catch, S.seen in checkpoints. 138/138 minotaur, qualify 56/56. Opus review REVISE → all 7 fixed. OPEN values in haunt.js ATTACK_CONFIG. Still open: R3 supporting creatures (TR has no R3 round), sidestep door/corner anchors, too-early cost, phone reset command. Next: Ian real-phone LAN run = BROWSER_DEVICE_PASS; then P2 native Phase 0/1 recovery from 4e9c21f.

## 24 Nov — P2 native recovery (stopped at phone gate)
- See docs/build/HAUNT_CHECKPOINT.md. Native branch native/p2-recovery (worktree C:/haunt-work/native-p2). APK builds/android/haunt-p2-v8-32e0a10.apk (sha256 f9b8137b…ac01). Minotaur Socket.IO bridge 4430a57 (141/141, qualify 56/56). Next: Ian runs the phone checklist, then native MinotaurClient.cs.
