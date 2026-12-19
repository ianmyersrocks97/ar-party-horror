---
visibility: public
title: Content runtime
system_id: content-runtime
---
# Content runtime

**Purpose:** the shared deterministic game runtime for rooms and sessions: room layouts, join/resume/disconnect, checkpoints, per-viewer snapshot redaction, campaign lifecycle, and tribute rounds. Hosts the Content Lab roster of 266 playable item types (293 instances), 103 selectable professions (+ Faith Leader in its dedicated authenticated runtime + CEO kept SPEC_BLOCKED), live Wave 7 sandbox producers (`damage-cause` spray/acid, `mind-event`, `director-record`, `grapple`, `curse-grab`, `shop-tx`), and 27 source-grounded finale scenarios.

**Interfaces**
- HTTP routes for roster discovery, run creation, join, resume, disconnect, commands, and checkpoints on an ephemeral or local port.
- Per-viewer `publicSnapshot` redaction: private item and profession intel (including ritual, mystic, relic, and targeted reveal events) is stripped from other players' views.
- Campaign lifecycle: phase list, breather advance (host only), terminal phases, and all-stop.
- Session checkpoints: deterministic plain JSON save/restore preserving Wave 4, Wave 5, and Wave 6 item, profession, and finale state, with actor/monster cross-checks, excluded-item rejection, in-place rollback guards, and stale-save rejection.
- Pure read-only world-effect queries (such as ward repel checks) prevent unintended state mutation during probe evaluations.

**Dependencies:** Node.js; scene server; item, profession, and haunt-finale modules.

**Evidence:** non-browser content suites (including Wave 4, Wave 5, and Wave 6 integration, redaction, checkpoints, and roster HTTP checks) map to suite `content-runtime` in `TEST_RESULTS.json`. Browser and emulated-phone suites run separately.

**Limitations:** the persistent local preview can be stale and is not automatically restarted; non-Minotaur scenarios run as simulated Content Lab finale slices rather than full multi-round AR loops.

**Next:** keep the runtime stable alongside native Unity `BuildP3` compilation and physical Minotaur playtesting.
