---
visibility: internal
title: Source pointers (private)
---
# Source pointers (private)

Repo-relative. Read only the pointers for the system you are working on.

## Source pointers

- haunt-runtime: `gameplay-dev/minotaur/engine.js` (`doAllStop`, `setConnected`), `brain.js`, `haunt.js`, `server.js`; spec `ops/haunt-build/minotaur-full-haunt-spec.md`; tests `gameplay-dev/minotaur/*.test.js`; launcher `Start Minotaur Haunt.cmd`.
- content-runtime: `gameplay-dev/minotaur-scene/sandbox/content/runtime.cjs`, `routes.cjs`, `campaign-lifecycle.cjs`, `tribute-rounds.cjs`, `session-checkpoints.cjs`, `storage.cjs`; `campaign-definitions.json`.
- professions: `.../content/professions.cjs`, `profession-registry.cjs`, `profession-actions.cjs`, `profession-action-runtime.cjs`, `profession-event-hooks.cjs`, `tier-runtime.cjs`, `progression.cjs`; per-profession `profession-*.cjs`.
- items-effects: `.../content/item-effects.cjs`, `ward-items.cjs`, `spatial-items.cjs`, `player-support-items.cjs`, `status-cleanse-items.cjs`, `truth-reveal-items.cjs`, `garment-ward-*.cjs`, `world-effects.cjs`, `world-runtime.cjs`.
- haunts-finales: `.../content/haunt-handlers.cjs`, `extra-haunts.cjs`, `robot-haunts.cjs`, `web-haunts.cjs`, `catalog.cjs`; `ops/haunt-build/catalog_manifest.json`.
- phone-host: native branch `native/p2-recovery` in `C:/haunt-work/native-p2`; `phone/Assets/Scripts/`, `host/src/`. The simulator checkout is `C:/AR-Party-Horror`; its older dirty native files are not the recovered P2 baseline. See `docs/build/HAUNT_CHECKPOINT.md`.
- build-ops: `ops/haunt-build/campaign.py`, `progress.md`, `CURRENT_STATE.md`; `tools/haunt-dev.cjs`, `tools/haunt-regression.cjs`; `tools/inspection/`.
