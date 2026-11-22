# Asset Lab — Development Viewer

Three.js r0.169.0 via importmap. Polyfork CC BY 4.0 assets.

## Quick Start

```bash
# Serve the local viewer, then open http://127.0.0.1:3221
C:/Users/ianmy/AppData/Local/Programs/Python/Python311/python.exe -m http.server 3221 --bind 127.0.0.1 --directory D:/AR-Party-Horror/gameplay-dev/asset-lab
```

## Test Commands

```bash
# Full regression suite (overseer review)
node overseer-review.mjs

```

## Test Results (2026-11-15)

**Independent final run of overseer-review.mjs**: 84/84 checks passed, exit 0,
with zero browser runtime errors. The test owns an ephemeral loopback server
and closes its browser/server on completion.
- Asset identity (8/8): all assets load correctly with proper animation counts
- Ready published after model rendered: ✓
- Preview changes model transform: ✓ (finite spring-driven motion, returns to rest)
- No autonomous clip playback: ✓ (animations only play during explicit preview)
- Reduced motion change: ✓ (no runtime errors)
- Late load race: ✓ (generation token prevents stale overwrites)
- STOP latched across in-flight load: ✓ (isStopped flag persists)
- Disposed removes reduced-motion listener: ✓
- Mobile 390px viewport: ✓ (toolbar wraps, all controls accessible)
- All controls fit 390px: ✓
- Every model's projected bounds fit all four named views at 1280px and
  390px widths (64 framing checks).
- Pause freezes an active preview; resume finishes at the rest pose.
- Enabling reduced motion stops an already running procedural preview.

The earlier 17 checks omitted active-preview pause and camera projection
coverage. The final suite includes those cases. `simple-test.mjs` is a
diagnostic script; its output is excluded from acceptance evidence.

## Fixed Defects (from Ultra viewer implementation)

1. **Ready signal precedes first render** — Fixed: `modelRendered` flag set only after actual `renderer.render()` call; `markReady()` called in render loop after first render of current model.

2. **Preview doesn't move** — A finite spring/minJerk preview changes the actual model transform and returns to its original pose. Pausing freezes elapsed preview time; reduced motion cancels it. Clips play only within the explicit preview window.

3. **Reduced-motion SyntaxError** — Fixed: Stored `previewBtn` reference instead of invalid `:contains` selector; handler added/removed properly in `dispose()`.

4. **Async selection race** — Fixed: `loadGeneration` token captures load at start; stale loads abort and dispose their results; no stale ready/credit/model updates.

5. **STOP not latched** — Fixed: `isStopped` flag set permanently until new viewer instance; invalidates in-flight loads; prevents `setPaused(false)` and UI clearing.

6. **Camera fit/views** — A bounding-sphere fit uses the tighter horizontal or vertical FOV, with UI margins and a grounded center. Named views and zoom limits update per model and resize. The original 3DViz helper stays byte-identical; the viewer updates the shared view definitions. Mobile controls wrap.

7. **Resource cleanup** — Shared materials, textures and geometries are deduplicated during cleanup, including stale loads. Disposal also stops the mixer, disposes shadow maps and removes the media listener, RAF, ResizeObserver, capture hooks, UI and canvas.

## Assets

| ID | Name | Animations |
|---|---|---|
| arched-black-cat-407cf6 | Arched Black Cat | 4 |
| bubbling-tripod-cauldron-124e15 | Bubbling Tripod Cauldron | 1 |
| carved-headstone-09d9f8 | Carved Headstone | 0 |
| cemetery-lantern-post-fed352 | Cemetery Lantern Post | 0 |
| coffin-prop-d62082 | Coffin Prop | 0 |
| coin-pouch-be4dd8 | Coin Pouch | 0 |
| copper-coin-b4ebbb | Copper Coin | 0 |
| giant-yard-skeleton-770f04 | Giant Yard Skeleton | 0 |

## Credits

All assets by Polyfork, CC BY 4.0. See individual asset pages and [CC BY 4.0 license](https://creativecommons.org/licenses/by/4.0/).

## Limitations / Pending

- This is an isolated lab, not the phone game. Unity integration pending.
- Mobile view tested at 390px width; real device testing needed.
- Shadow map resolution fixed at 2048²; may need adjustment for larger scenes.
