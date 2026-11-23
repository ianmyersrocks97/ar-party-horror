# HAUNT full-roster build — checkpoint

Updated 2026-11-22 ~19:30 PST by Claude (takeover lead). GPT history: `git log`, `refs/takeover/gpt-wip-20261122`, reviews/.

- Branch `build/haunt-full-roster-20261121`, local only. GPT scheduler disabled (single writer).
- Commits this campaign: `c0f88b3` H010 Dracula mirror (H6-01 D01/D02); `f3f2133` registry = manifest 105 professions / 315 tiers.
- Last regression: 845/845 non-browser (`test_runs/preg-semantic-PqyA9A`); 24/24 emulated phone at the H010 tree (`test_runs/takeover-h010-phone-audMLO`). Browser runs overwrite historical artifacts in test_runs: back them up before a run and restore after (101 restored this session).
- Registry tier status: 67 implemented, 20 partial, 15 blocked, 209 PENDING_DEPENDENCY (each lists the missing hook), 4 SPEC_BLOCKED (CEO scaling OPEN; Contractor 36 T3 "first hit" scope).
- Missing-hook families (tier counts, overlapping): door/barricade/vent 71, reveal/marker 40, monster behavior 39, noise 28, Director Q&A 24, dodge/hit 22, coins/shop 19, revive 18, battery 10, capture 7, round charges 7, scare 4.

## In flight
- P010 Faith Leader: repaired module passes 73/73 incl. Sol residual probes; fresh independent re-review running → `test_runs/p010-rereview/result.json`. Then runtime consumer.

## Next queue (queue.sqlite3; `python ops/haunt-build/campaign.py status`)
1. `C-006-capture-scare-hooks` (READY): YouTuber 76, Photographer 79, Comedian 86. Shared `profession-event-hooks.cjs`; capture/scare producers in runtime.cjs owned by root.
2. P010 consumer (after ACCEPT). P009 Therapist consumer. I011 D213/D227 author (Luna claim stale since GPT stopped; reclaim).
3. Reveal and monster-behavior hook contracts (~79 tiers): needs a C-lane design of monster attention/ignore/decoy state first.
4. Items: 280 S/E/COM IDs SPEC_BLOCKED (no effect text in masters); that needs Ian or the source author.

Gates: 0 SYSTEM_VERIFIED. Preview `APPROVAL_BLOCKED` (no persistent restart or public release). Grok reviewer ENV_BLOCKED; Claude Sonnet subagents are used for independent review instead.

Resume: `cd D:/AR-Party-Horror && python ops/haunt-build/campaign.py status`, then read this file and CURRENT_STATE.md.
