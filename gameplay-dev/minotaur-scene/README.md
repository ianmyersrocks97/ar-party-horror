# Minotaur visual development round

An isolated Three.js view of the qualified Minotaur R1 LEARN prototype. The
scene reads authoritative snapshots from the unchanged gameplay controls in
a visible iframe. Graph coordinates are simulated, not AR or a floor plan.
Unity and physical phone integration remain pending.

From this directory:

```powershell
node server.cjs
# Open http://127.0.0.1:3222 in two tabs for bearer and witness
node qualify.cjs
```

Connect both participants. Pick up an offering, move both to Tribute Door,
and hold Deliver for three seconds. Release cancels. Deliver two distinct
offerings to reach `R1_COMPLETE`. This is not a full-haunt win. Outer ALL-STOP
invokes the original controls, latches the visual scene immediately, and
cannot resume. A broken connection may delay remote STOP receipt.

Reset view and orbit/zoom inspect the graph. Both desktop and390px emulated
viewports fit the graph and GLB bounds. The renderer has no autonomous
camera follow, idle spin or clip playback. Offering markers follow actual
staged/carried/delivered states; participant/creature markers follow actual
graph nodes. Forbidden nodes have no allowed travel edges.

## Reused sources

- `../minotaur/server.js` and byte-identical `public/index.html`: existing
  authoritative engine, schemas, hold/lease/final confirmation and STOP.
  Exactly one joined participant per iframe; the scene opens no extra socket.
- `../asset-lab/vendor/three`: existing Three.js0.169.0, GLTFLoader and controls.
- `../asset-lab/sources/camera-orbit-follow.js`: original3DViz camera rig.
- Polyfork Lantern and Coin Pouch GLBs: original verified files, served
  locally with attribution and CC BY4.0 links. The pouch is a generic DEV
  offering prop; no economy or new gameplay rules are added.

The loopback bridge uses existing host `ws`; tests use existing
`D:/coach-live/node_modules/playwright`. No installation, CDN, accounts or
production-host changes are required. Static routes use a fixed allowlist.

## Verification and limits

`node qualify.cjs` requires14/14 checks:4 HTTP/WebSocket bridge checks and
10 real Chromium scene journeys. It saves raw `scene-browser.tap`, actual
UTC timestamps, exit codes and SHA256 source hashes in
`implementation-result.json`. Protected gameplay/asset and parent-prepared
hashes must still match `../scene-recovery-20261115/baseline.json`.

Tests instrument actual mesh draws and project bounds at1280px/390px,
operate real iframe controls for movement and two held deliveries, assert
exactly two joined participants, withhold real WebSocket frames and inject
stale movement after STOP, reconnect the iframe, verify reduced-motion camera
stability, count actual resource disposal, and release delayed GLB loads
after STOP/dispose. Browser errors fail the suite. Screenshot evidence is in
`review-evidence/scene-1280.png` and `scene-390.png`.

The NVIDIA renderer contribution was independently reviewed and corrected:
camera framing/follow, model grounding, offering updates, outer STOP wiring,
duplicate loops, late-load cleanup and test evidence. Earlier incomplete
worker results are preserved in `../scene-recovery-20261115/ultra-high-review`.

This does not qualify physical touch/OS lifecycle, two-phone AR/common
coordinates, Unity import or real-device performance. Shadow maps remain
fixed at2048px. No combat, boss model/rig, economy or full-haunt finishing
rules are implemented. Nothing here is a production release.
