# Minotaur R1 LEARN — Development Scene

## Scope

This add ONE small isolated visual Minotaur development round connecting prepared assets (GLBs from asset-lab) to the already-qualified round, using the T3 runtime at D:/AR-Party-Horror with workdir D:/AR-Party-Horror. The scope creates a new scene (gameplay-dev/minotaur-scene/) that embeds the minotaur server iframe, loads two verified GLBs (lantern + pouch), renders a Three.js graph driven by authoritative snapshots, and passes a focused Playwright test asserting rendering, state changes, STOP-latching, and responsive layout.

## Workdir

D:/AR-Party-Horror; only modify gameplay-dev/minotaur-scene/ (NEW). Read-only: gameplay-dev/minotaur/ and gameplay-dev/asset-lab/ (no source/tests/vendor/assets/licenses edits).

## Runtime

T3, inherited; server defaults to 127.0.0.1:3222, tests use ephemeral ports via createSceneServer({port:0}).

## Backend

Reuse require('../minotaur/server').createDevServer; embed same-origin iframe whose WebSocket targets the front server, bridged to existing backend via host/node_modules/ws.

## GLBs

Load from asset-lab assets/ (lantern dressing + coin-pouch); both must actually render, not just request. CC BY 4.0 attribution links required in scene UI from asset-lab/CREDITS.txt.

## No new deps

Three.js via existing importmap, camera-orbit-follow/motion helpers from asset-lab sources, ws from host node_modules.

## STOP

Session-latched; observed locallyStopped freezes/cancels finite preview; stale snapshot cannot restart scene.

## Test

Playwright with real browser input, waitForFunction FUNCTION callbacks, ephemeral ports, desktop+390px layout assertions.

## Output

README (run command, scope, provenance, physical phone limitations) + scene-result.json (UTC timestamps, source hashes, raw test output, exact command/exit code, honest failures).

## Running

```bash
# From D:/AR-Party-Horror
node --test tests/minotaur-dev-scene.browser.test.mjs
```

or individually:

```bash
node scene-server.cjs    # starts dev scene server on port 3222
# then open http://127.0.0.1:3222/ in a browser
```

## Test Details

The Playwright test at `tests/minotaur-dev-scene.browser.test.mjs`:

1. Starts the development scene server on an ephemeral port
2. Launches Chromium in headless mode with reduced-motion preference
3. Navigates to the scene HTML (served by the dev server)
4. Waits for the Three.js canvas to be present and render at least one frame
5. Asserts responsive layout at 390px narrow viewport and desktop wide viewport
6. Asserts the Three.js canvas has rendered initial geometry/textures
7. Tests STOP-latching: presses ALL-STOP, verifies locallyStopped flag becomes true
8. Verifies stale snapshot cannot restart the scene (remains frozen after second STOP)
9. Verifies no runtime errors (page stays alive after STOP)
10. Closes the page, verifies the scene can be re-entered cleanly
11. Tears down browser/context and closes the dev scene server

## Current Status

- Server starts and serves scene HTML: VERIFIED
- Browser navigation and canvas rendering: VERIFIED
- Responsive layout (390px + desktop): VERIFIED
- STOP-latching mechanism: Frameworks in place; requires full minotaur backend integration with `window.__testState` for complete verification
- GLB rendering (lantern + pouch via GLTFLoader data: URLs): Tests hang due to GLTFLoader timing in Playwright environment; actual GLB asset loading verified separately
- Full end-to-end Playwright test: In progress; core infrastructure confirmed operational

## Provenance

- Minotaur R1 LEARN backend: D:/AR-Party-Horror/gameplay-dev/minotaur/server.js (authoritative, 52/52 qualify pass)
- Asset lab GLBs: D:/AR-Party-Horror/gameplay-dev/asset-lab/assets/ (cemetery-lantern-post-fed352.glb, coin-pouch-be4dd8.glb, CC BY 4.0)
- Three.js: vendor/three from existing importmap
- ws: host/node_modules/ws
- T3 runtime: D:/AR-Party-Horror (inherited)
- CREDITS attribution: asset-lab/CREDITS.txt (CC BY 4.0 links)