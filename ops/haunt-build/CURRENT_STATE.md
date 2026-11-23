# HAUNT — current state (Claude takeover, 2026-11-22 PST)

- Repo: `D:/AR-Party-Horror` (local only, no remote push). Branch `build/haunt-full-roster-20261121`. Takeover base HEAD `8226233`.
- Engine under test: Node content runtime `gameplay-dev/minotaur-scene/sandbox/content` (sandbox metric rooms A/B, ephemeral HTTP server). Unity `phone/` + `host/` dirty edits are older and unrelated; left untouched.
- GPT (codex gpt-6-astra, thread 9c74d05e) run #2 failed 2026-11-22T10:04Z; runs #3/#4 queued, never started. Its 20-min T3 scheduler `haunt-full-roster-continuation-20261121` is now **disabled** (not deleted) so there's only one writer.
- GPT work protected: snapshot commit `634fe78` at `refs/takeover/gpt-wip-20261122` (content, ops, host/src, phone scripts incl. untracked). Working tree untouched.

## Commits this campaign
- `c0f88b3` H010 Dracula mirror (H6-01 D01/D02 simulated ritual + saved contributions). GPT's independent Sol review passed 13/13; reviewed file hashes re-checked identical before commit.

## Test evidence (working tree before c0f88b3, same bytes)
- `node --test` over 62 non-browser content suites: 829/829 PASS → `test_runs/takeover-h010-semantic-VDe8TS`
- 11 emulated-phone browser suites: 24/24 PASS → `test_runs/takeover-h010-phone-audMLO`

## Roster denominators (catalog_manifest.json)
haunts 34 · finales 34 · items 574 (564 active, 280 SPEC_BLOCKED: no effect text in masters) · item rules 294 · professions 105 (1–100 passives table + 101–105 Bodycam plan) · tiers 315 · assets 647.
Runtime registry before this campaign: 50 professions / 150 tiers (67 implemented, 20 partial, 15 blocked, 48 pending). 55 professions / 165 tiers were absent.

## Still GPT-open, unwired (untracked, preserved)
- P010 Faith Leader `profession-faith-leader.*`: Sol CHANGES_REQUESTED (native lease renewal continuity P1).
- P009 Therapist `profession-therapist.*`: consumer pending.
- I011 Monster control D213/D227 `monster-control-items.*`: source contract only.

Preview: local only. No persistent restart or public release attempted → `APPROVAL_BLOCKED` for anything beyond local.
