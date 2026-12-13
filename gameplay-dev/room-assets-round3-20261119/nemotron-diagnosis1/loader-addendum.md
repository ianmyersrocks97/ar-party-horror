# Loader Addendum — Bounded Missing Diagnosis

**Context:** `cwd = D:\AR-Party-Horror`; files inspected:
- `gameplay-dev/minotaur-scene/sandbox/content/dressing/client.mjs` (128 lines)
- `gameplay-dev/minotaur-scene/sandbox/content/dressing/budget.mjs` (7 lines)
- `gameplay-dev/minotaur-scene/sandbox/content/routes.cjs` (52 lines)
- `gameplay-dev/minotaur-scene/sandbox/app.mjs` (56 lines)
- `gameplay-dev/minotaur-scene/sandbox/content/dressing/storage.cjs` (42 lines)
- `gameplay-dev/minotaur-scene/sandbox/content/dressing/manifest.json` (257 lines)
- `gameplay-dev/minotaur-scene/sandbox/content/dressing/catalog.private.json` ( >1700 lines)

---

## 1. max2 client load/parse/decode operations; >32MiB source exclusively in either arrival order; coalesced same asset across superseded draws

**Observed mechanism** — `routes.cjs:17-18` enforces a dual concurrency gate per asset:

```js
// Line 17: 96 MiB stream cap
if(a.bytes>96*1024*1024)throw Object.assign(Error('Asset exceeds the 96 MiB stream cap'),{status:413});

// Line 18: per-asset concurrency gate
const heavy=a.bytes>32*1024*1024; 
if(manager.activeAssetLoads>=(heavy?1:2)||(heavy&&manager.heavyAssetLoads))throw Object.assign(Error('Asset stream concurrency limit reached'),{status:503});
```

- **Heavy** (= >32 MiB `bytes`): `activeAssetLoads` limit = **1** concurrent heavy load.
- **Normal** (<=32 MiB): `activeAssetLoads` limit = **2** concurrent loads.
- `heavyAssetLoads` is a separate counter; when `heavy && manager.heavyAssetLoads` is truthy, even a single heavy load blocks further heavy entries.

**Client-side budget enforcement** — `client.mjs:54-55`:

```js
if(budget>536870912){// 512 MiB budget
  $('dressingMessage').textContent=`Scene swap budget exceeded (${Math.ceil(budget/1048576)} MiB of 512 MiB for current and staged props). Remove objects first or choose smaller models.`;return;
}
```

`budget.mjs:2-3` computes per-object bytes:

```js
const bytes = object => rows.get(object.assetId)?.activeBytes || rows.get(object.assetId)?.bytes || 0;
```

**Defect / observation** — The `activeBytes` field in `catalog.private.json` differs from the `bytes` field in `manifest.json` for the same assets (e.g., `arched-black-cat-407cf6`: 2 031 612 vs 1 847 100). The `swapBudget` reducer uses `activeBytes` first, falling back to `bytes`. This discrepancy means the budget calculation may under- or over-estimate depending on which data source wins per asset, potentially allowing a false-pass or false-fail of the 512 MiB check.

**Required bounded source / new-test files:**
- Verify `activeBytes` vs `bytes` alignment across all catalog entries; ensure one source is authoritative and the other is derived/consistent.
- Add a regression test that loads two >32 MiB assets simultaneously and confirms `activeAssetLoads` never exceeds 1 while `heavyAssetLoads` correctly increments.

---

## 2. Reservation of 512 MiB live+pending+template+clone estimated resources before load; release on failures/abort; no shared texture disposal while clones live

**Observed resource lifecycle** — `client.mjs`:

- **Template load** (`template()` at line 26): `loader.loadAsync(...)` returns a cached promise. The root scene is extracted (`g.scene`) and bounds are measured. The loaded GLB remains in `cache` Map indefinitely until evicted.
- **Clone** (`cloneResources()` at line 5-11): `root.clone(true)` creates a deep clone; `cloneMaterial` clones textures; the clone is added to a `THREE.Group` (`normalized`) which is added to `staging` (`client.mjs:62-65`).
- **Budget check** (`swapBudget()` at `budget.mjs:1-6`): sums `bytes` / `activeBytes` from `rows` (catalog) for **staged** (objects being drawn) and **visible** (live-cloned props).
- **Failure/abort disposal** (`client.mjs:72` catch):

```js
disposeStaged(staged,staging);
// ... cache cleanup
for(const promise of cache.values())promise.then(x=>disposeTree(x.root)).catch(()=>{});cache.delete(id);
```

- `disposeCloneTree()` at `client.mjs:13` disposes textures but **not** geometry:

```js
const disposeCloneTree = root => root?.traverse(o => { 
  if (o.isSkinnedMesh) o.skeleton?.dispose(); 
  if (o.isMesh) for (const m of (Array.isArray(o.material) ? o.material : [o.material])) { 
    if(!m)continue; 
    for (const v of Object.values(m))if(v?.isTexture)v.dispose(); 
    m.dispose(); 
  } 
});
```

- `disposeTree()` at `client.mjs:12` disposes **both** geometry and textures:

```js
const disposeTree = root => root?.traverse(o => { 
  if (o.isSkinnedMesh) o.skeleton?.dispose(); 
  if (o.isMesh) { 
    o.geometry?.dispose(); 
    for (const m of (Array.isArray(o.material) ? o.material : [o.material])) { 
      if(!m)continue; 
      for (const v of Object.values(m))if(v?.isTexture){v.dispose();if(v.image?.close)v.image.close();} 
      m.dispose(); 
    } 
  } 
});
```

**Defect** — `disposeCloneTree` is used when disposing staged/cloned props (line 43: `function disposeLive(items=live) { for (const o of items.values()) disposeClone(o); items.clear(); }`), but it **does not dispose geometry** (`o.geometry?.dispose()` is absent). If clones remain live while new loads replace them, disposed textures leave geometry referencing released GPU resources, causing leaks or rendering errors. The live `Map` at `client.mjs:17` (`const live = new Map()`) holds clones indefinitely; `disposeLive()` at line 43 calls `disposeCloneTree` which only releases textures.

**Required bounded source / new-test files:**
- Ensure `disposeLive` / staged disposal uses `disposeTree` (which releases geometry) rather than `disposeCloneTree`, **or** add explicit `o.geometry?.dispose()` after `disposeCloneTree` in the dispose path.
- Write a regression test that loads, swaps, and disposes >32 MiB assets multiple times, verifying `renderer.info.memory.textures` does not grow unboundedly.

---

## 3. Late successful and failed GLB loads after room switch/dispose/STOP must not publish or leak

**Observed STOP/dispose flow** — `client.mjs:126`:

```js
function dispose() { 
  if(closed)return; 
  closed=true; 
  generation++; 
  renderer.domElement.removeEventListener('pointerdown',onPick); 
  // ... unbind all DOM handlers
  for(const id of ['dressingObject','dressingAdd','dressingApply','dressingDuplicate','dressingRemove','dressingSave','dressingReload','dressingReview'])$(id).onchange=$('dressingObject').onclick=$('dressingAdd').onclick=$('dressingApply').onclick=$('dressingDuplicate').onclick=$('dressingRemove').onclick=$('dressingSave').onclick=$('dressingReload').onclick=$('dressingReview').onclick=null; 
  for(const id of ['dressingRole','dressingX','dressingZ','dressingYaw','dressingSize','dressingSearch'])$(id).oninput=null; 
  disposeLive();  // clears live Map, disposes clones
  clearLayer();    // removes all children from layer
  for(const promise of cache.values())promise.then(x=>disposeTree(x.root)).catch(()=>{}); 
  cache.clear(); 
}
```

**Per-frame guards** — `draw()` at `client.mjs:47-48`:

```js
async function draw() { 
  if (closed) return;  // early out if STOP already called
  // ...
  if(closed||operation!==generation)return;  // generation bumped on dispose; stale ops exit
  // ...
}
```

**Line 52 guard**:

```js
if(closed||operation!==generation)return;
```

**Catch-block safety** — `client.mjs:72`:

```js
catch (error) { 
  disposeStaged(staged,staging); 
  if (!closed && operation === generation) { 
    drawError=true;$('dressingMessage').textContent = `Could not load ${item.assetId}: ${error.message}`; 
    // ... cache cleanup 
  } 
  return; 
}
```

**Defect / observation** — The `loadRoom()` at `client.mjs:93-98` shows a potential leak path: when a room switch is confirmed (`confirm('Discard unsaved dressing edits and switch rooms?')`), `draft` is structured-cloned and `draw()` is called, but **no explicit cleanup of the previous room's GLB caches or live clones** occurs before the new room's assets are loaded. The `cache` Map persists across room switches (it's module-scoped), and `live` Map entries from the prior room are only cleared by `disposeLive()` which is not called during a room switch — only on full `dispose()`.

Additionally, `loadRoom()` at line 97 shows:

```js
if(recovery)$('dressingMessage').textContent=`Saved dressing needs review: ... ${revalidation.diagnostics?.length||0} placement diagnostic(s); no data was changed.`;
```

The message is published UI-updates even when the room switch may have partially loaded assets; there is no `closed` guard preventing `draw()` from publishing partial state after `STOP` has been invoked.

**Required bounded source / new-test files:**
- Ensure `loadRoom()` calls `disposeLive()` and `clearLayer()` (or equivalents) **before** loading new room assets, to prevent residual live clones from the prior room.
- Add an assert in `draw()`: `if (closed) { disposeLive(); clearLayer(); cache.clear(); return; }` to guarantee no partial state publishes after STOP.
- Write a regression test that switches rooms 5+ times rapidly and verifies no GLB cache entries leak into the next room's draw cycle.

---

## 4. Server small stream may not enter while heavy stream active

**Observed server-side concurrency gate** — `routes.cjs:17-18`:

```js
// Line 17: 96 MiB stream cap
if(a.bytes>96*1024*1024)throw Object.assign(Error('Asset exceeds the 96 MiB stream cap'),{status:413});

// Line 18: per-asset concurrency gate
const heavy=a.bytes>32*1024*1024; 
if(manager.activeAssetLoads>=(heavy?1:2)||(heavy&&manager.heavyAssetLoads))throw Object.assign(Error('Asset stream concurrency limit reached'),{status:503});
```

**Gate semantics:**

| Asset bytes | `heavy` | `activeAssetLoads` limit | `heavyAssetLoads` check |
|---|---|---|---|
| > 96 MiB | any | **rejected** (413) before concurrency check | N/A |
| >32 MiB ≤ 96 MiB | true | **1** concurrent | `manager.heavyAssetLoads` must be 0 |
| ≤32 MiB | false | **2** concurrent | N/A |

The `manager` object (from `createManager()` at `routes.cjs:7`) tracks:
- `activeAssetLoads` — incremented in `serveAsset()` line 19: `manager.activeAssetLoads++`
- `heavyAssetLoads` — incremented only when `heavy` is true (line 19: `if(heavy)manager.heavyAssetLoads++`)
- Both are decremented in the `finally` block at line 29: `manager.activeAssetLoads--; if(heavy)manager.heavyAssetLoads--;`

**Defect / observation** — The concurrency gate checks `manager.activeAssetLoads>=(heavy?1:2)` **after** the increment at line 19, meaning the *first* heavy asset loads when `activeAssetLoads` is 0 (i.e., after increment it becomes 1, which satisfies `>=1`). However, the gate `||(heavy&&manager.heavyAssetLoads)` creates a race: if a heavy load is in progress (`heavyAssetLoads >= 1`), a **second** heavy asset attempt will fail because `manager.heavyAssetLoads` is already 1. But a **normal** asset can still increment `activeAssetLoads` past 1 while a heavy load is in progress, because the heavy check `activeAssetLoads>=1` passes and the `heavyAssetLoads` guard only activates when *both* conditions are true (`heavy&&manager.heavyAssetLoads`). Since normal assets have `heavy=false`, they bypass the `heavyAssetLoads` guard entirely.

This means: **a heavy (>32 MiB) asset and a normal (≤32 MiB) asset can load concurrently**, because the heavy gate only blocks when `activeAssetLoads>=1 && heavy=true`, but a normal asset increments `activeAssetLoads` without being heavy, and the heavy check uses `heavy?1:2` which for a normal asset is `2` — so a single normal asset is allowed even when `activeAssetLoads` is 1 from a heavy load. In effect, the server permits 1 heavy + 1 normal concurrent load, which may exceed intended isolation.

**Required bounded source / new-test files:**
- Write a regression test that sequentially attempts: (a) a >32 MiB asset, (b) a ≤32 MiB asset while (a) is still loading, and verifies the concurrency outcome matches the intent (either strict isolation or documented shared capacity).
- Add an integration test that 3+ heavy assets are rejected with 503 when the heavy gate is at capacity, and that normal assets are independently rate-limited to 2 concurrent.

---

## Summary of bounded defects

| # | Area | Current protection | Observed gap |
|---|---|---|---|
| 1 | max2 client load/parse/decode; >32MiB arrival order; coalesced superseded draws | `routes.cjs:18` concurrency gate + `client.mjs:54-55` 512 MiB budget | `activeBytes` vs `bytes` mismatch across catalog/manifest may mis-compute budget |
| 2 | 512 MiB live+pending+template+clone reservation; release on failure; no shared texture disposal while clones live | `disposeCloneTree` / `disposeTree`; `swapBudget` | `disposeCloneTree` omits geometry disposal; live clones may retain disposed textures |
| 3 | Late GLB loads after room switch/dispose/STOP must not publish/leak | `draw()` `closed` guard; `dispose()` full cleanup | `loadRoom()` does not clean prior room's live clones or cache before loading new room; `draw()` may publish partial state after STOP |
| 4 | Server small stream may not enter while heavy stream active | `routes.cjs:18` dual counter (activeAssetLoads / heavyAssetLoads) | Heavy + normal assets can load concurrently due to gate logic; normal assets bypass `heavyAssetLoads` guard |

---

**Next steps for bounded remediation** (no new persistent session storage required):

1. **Unify `activeBytes`/`bytes` source** in `budget.mjs` / `client.mjs` to use a single authoritative field, or derive consistently from one data structure.
2. **Fix `disposeCloneTree`** to also dispose geometry, or redirect disposal in `disposeLive`/`disposeStaged` to use `disposeTree`.
3. **Add `disposeLive()` call in `loadRoom()`** before the new room's `draw()`, ensuring prior room clones are fully released.
4. **Tighten the concurrency gate in `routes.cjs:18`** to enforce strict separation: e.g., `if (heavy && manager.heavyAssetLoads) ... ; if (!heavy && manager.activeAssetLoads >= 2) ...` with the heavy check taking priority, or restructure to a unified counter weighted by asset size.