# Prepared scene contract

## Additive metric sandbox assignment — 2026-11-18

The original scene contract below remains the historical baseline. Astra and
Sol authorized a new sequential assignment, defined in
`../metric-sandbox-orchestration-20261118/CONTRACT.md`: Luna may add `sandbox/**`
and additive routes in `server.cjs`, navigation in `index.html`, and this
ownership note. Those three files may therefore differ from the old prepared
hashes. Do not replace the historical hash baseline or suppress its checks.
Original `scene.mjs`, gameplay engine/fixture/server/controls and vendored
assets remain protected. Grok reviews the exact diff and executed tests;
substantive repairs follow Nemotron diagnosis and Terra implementation.
Sol acceptance and Astra integration remain required. The sandbox is a
simulated development space, not a physical AR or public APK release.

The parent owns `server.cjs`, `index.html`, `bridge.test.cjs` and this file. Luna also owns additive `sandbox/content/**` for round 2; all prior protected originals remain byte-identical.
The worker owns ONLY `scene.mjs`, `scene.browser.test.cjs`, and its own
`implementation-result.json` / `implementation.md` / `scene-browser.tap`.
Do not write anywhere else. All paths are under this existing directory:
`D:/AR-Party-Horror/gameplay-dev/minotaur-scene/`.

The prior worker's misplaced code/mock test is quarantined under
`../scene-recovery-20261115/rejected/`; do not reuse it.

`node --test bridge.test.cjs` exercises the actual bridge. It exports
`require('./server.cjs').createSceneServer({port:0})` returning `whenReady`
(real address with assigned port), `close()` (idempotent, awaits both servers
and sockets), and `backend` (existing qualified server for test assertions).

Browser test require:
`const { chromium } = require('D:/coach-live/node_modules/playwright')`.
No browser test files belong in that dependency's directory.

Routes: `/` prepared page, `/controls` byte-identical qualified gameplay
HTML, `/scene.mjs` the worker's module, and `/lab/` existing prepared files
named by `../asset-lab/preparation.json`, plus `/lab/motion.mjs`.
Importmap defines `three` and `three/addons/`. The camera helper is
`/lab/sources/camera-orbit-follow.js`. Real GLBs are
`/lab/assets/cemetery-lantern-post-fed352.glb` and
`/lab/assets/coin-pouch-be4dd8.glb`. No base64/placeholders or outside URLs.

The prepared page has `#stage` containing `#labels`, `#reset`, `#stop`,
`#status`, and an iframe `#controls` loading `/controls`. Append your canvas
to `#stage`. Attribution/license links are already present. Keep the iframe
visible and interactive; its existing Connect/move/pickup/hold controls are
the ONLY gameplay implementation. Its WebSocket is bridged to one existing
authoritative backend; no extra joined spectators or scene-generated commands.

Read iframe.contentWindow.__testState.getSnapshot() / getLocallyStopped().
Snapshots supply actual node IDs (hyphenated), graph, player identities,
offerings, round and creature. No copied fixture. Outer STOP must invoke the
iframe's existing ALL-STOP button, latch the scene immediately and preserve
the latch across stale snapshots. No new WebSocket in scene.mjs.

Expose `window.__scene` for independent QA: getScene(), getCamera(),
getRenderer(), getState(), dispose(). State is observations, never a fake
source of gameplay. Include actual applied snapshot/player/node/creature
positions, stopped/disposed state and GLB identities that really rendered.
Make these observations refer to actual scene objects and renders.

Render the actual graph, player and DEV creature markers, lantern and generic
offering pouch. Fit desktop and390px views; reuse the prepared camera helper.
No autonomous clip playback/spin; honor reduced motion. STOP freezes entity
transforms and cancels optional finite motion; late loads/stale snapshots
cannot resume them. Dispose resources, controls, callbacks/listeners/RAF,
including late load resources. Parent will independently review/test.
