---
visibility: public
title: Content runtime
system_id: content-runtime
---
# Content runtime

**Purpose:** the shared game runtime for rooms and sessions: room layouts, session join/resume/disconnect, checkpoints, the campaign lifecycle and tribute rounds. Haunts, items and professions plug into it.

**Interfaces**
- HTTP routes for join, resume, disconnect and checkpoint on an ephemeral or local port.
- Campaign lifecycle: phase list, breather advance (host only), terminal phases, all-stop.
- Session checkpoints as plain JSON with a maximum age.
- Room storage with stale-save rejection.

**Dependencies:** Node; scene server; item, profession and haunt modules.

**Evidence:** non-browser content suites are in `ops/inspection/evidence/tests.json` as suite `content-runtime`. Browser and emulated-phone suites run separately and are not recorded here yet.

**Limitations:** the persistent local preview can be stale; a page answering at `/` does not prove the current source is loaded.

**Next:** keep the runtime stable while the Minotaur haunt is playtested.
