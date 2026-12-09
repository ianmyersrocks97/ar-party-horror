Placement API HTTP test evidence

Command: node --test gameplay-dev/minotaur-scene/sandbox/content/dressing/catalog-api.test.cjs gameplay-dev/minotaur-scene/sandbox/content/dressing/placement-api.test.cjs
Result: 10 tests passed, 0 failed (Node v24.19.0).
Placement test source SHA-256: 67ed23d3b021cecfdd111a37f0087ed94423bfaa61cd154112b1b8fa672c4b54

Coverage includes both rooms' eight-object canonical fixtures and validation, empty sidecar save, two-room isolation, exact schema/identity/field/revision/count rejection, horizontal wall footprint and fixed furniture/route/forbidden-anchor/no-go/overlap/rotated-AABB/north+south doorway diagnostics, invalid-save byte preservation, request size/method enforcement, stale-but-structurally-valid author intake, explicit room revision acknowledgement without transform loss, stale competing save conflicts, subsequent room edit conflicts, strict rejection of stale saves/new runs, old-run dressing remaining pinned, and invalid missing-sidecar fixture inspection without disk creation or run creation. Tests use temporary data roots and ephemeral servers only.

Ceiling/outside-room-boundary failure is not independently triggerable through the permitted validated inputs: world height is capped at 2.4 m by sizeMeters while room ceiling is 2.8 m, and horizontal room boundaries coincide with fixed collision walls that are reported first. The maximum size bound itself is tested; fixed wall full-footprint checks are exercised. No runtime modules, protected item layout files, manifests, or original assets are modified.
