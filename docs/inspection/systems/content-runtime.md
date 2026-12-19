---
visibility: public
title: Content runtime
system_id: content-runtime
---
# Content runtime

**Purpose:** the shared deterministic game runtime for rooms and sessions: room layouts, join/resume/disconnect, checkpoints, per-viewer snapshot redaction, campaign lifecycle, and tribute rounds. Hosts the Content Lab roster of 242 playable item types (269 instances), 70 playable professions, and 27 source-grounded finale scenarios.

**Interfaces**
- HTTP routes for roster discovery, run creation, join, resume, disconnect, commands, and checkpoints on an ephemeral or local port.
- Per-viewer `publicSnapshot` redaction: private item and profession intel (including ritual, mystic, relic, and targeted reveal events) is stripped from other players' views.
- Campaign lifecycle: phase list, breather advance (host only), terminal phases, and all-stop.
- Session checkpoints: deterministic plain JSON save/restore preserving Wave 4 and Wave 5 item, profession, and finale state, with actor/monster cross-checks, in-place rollback guards, and stale-save rejection.
- Pure read-only world-effect queries (such as ward repel checks) prevent unintended state mutation during probe evaluations.

**Dependencies:** Node.js; scene server; item, profession, and haunt-finale modules.

**Evidence:** non-browser content suites (including Wave 4 integration, redaction, checkpoints, and roster HTTP checks) map to suite `content-runtime` in `TEST_RESULTS.json` (re-recording pending after Wave 2 integration). Browser and emulated-phone suites run separately.

**Limitations:** the persistent local preview can be stale and is not automatically restarted; non-Minotaur scenarios run as simulated Content Lab finale slices rather than full multi-round AR loops.

**Next:** keep the runtime stable and re-record evidence as Wave 2 lands alongside native Minotaur playtesting.
