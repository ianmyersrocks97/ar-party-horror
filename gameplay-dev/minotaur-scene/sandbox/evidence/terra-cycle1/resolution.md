# Terra cycle 1 resolution and evidence

Target: dirty master 4e9c21f6b79b7dc20f7c2d662908941a8d9cbf76, D:/AR-Party-Horror. Browser and HTTP tests use ephemeral ports and private data. No live process or live saved data was touched. No packages or assets were added.

| Finding | Change | Evidence |
|---|---|---|
| D1 | Render original AABB descriptors without changing immutable layout metadata. | Chromium checks every visual's actual THREE mesh ID, size and position in both layouts and loads old-format saved descriptors. |
| D2 | Browser resolver maps roles to anchors and preserves XYZ for editing, actors, routes, labels and LOS. | Chromium checks rebound elevated placements, route/LOS geometry and bound-anchor save/reload in both layouts, actor meshes in A, and a separate identity-bound elevated player mesh and pose. |
| D3 | Rebuild clears dynamic references and reconstructs from the current snapshot; obsolete offerings and LOS are removed. | Chromium checks player/creature/offering attachment and route counts after repeated toggles; existing browser test covers layout switches, edits, save and reload. |
| D4 | Validate exact placement keys and known anchors before graph routes; reject malformed/nonfinite vectors and invalid boxes in both query modules. | CJS/ESM pure tests and HTTP invalid mapping cases check structured errors and unchanged saved bytes/revision. Existing HTTP and storage checks cover conflict, size and traversal. |
| D5 | Generations invalidate stale layout/session work, polling is serialized, STOP is latched, fresh session is single-flight, and disposal aborts requests. Input edits prevent late save overwriting the form while retaining its committed revision. | Deterministic browser tests hold poll, layout, save and init responses, verify STOP and session replacement, changed layout, edits, failure and duplicate fresh creation, and no DOM/state mutation after disposal. |
| D6 | Pending reservations count toward cap, are owned and closed on shutdown, and cannot register after shutdown. | Controlled server-source scheduling checks cap, failure release, close during pending, and post-close rejection. Existing browser test retains old stopped-session readability. This is controlled scheduling rather than a real-socket load test. |

Raw TAP and exit codes are in this directory. Original engine qualify: 52/52; original scene bridge and browser: 14/14; full sandbox suite: see all-sandbox-final.tap. Original scene historical prepared hashes were not overwritten. Screenshots show both layouts and 390px. This is an implementer handoff, not review or acceptance. Roll back only these sandbox changes and bounded sandbox session additions to server.cjs using the parent-preserved baseline; do not reset the dirty repository.
