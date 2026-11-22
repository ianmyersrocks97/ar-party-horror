'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('D:/coach-live/node_modules/playwright');
const { createSceneServer } = require('./server.cjs');
const evidence = path.join(__dirname, 'review-evidence');
fs.mkdirSync(evidence, { recursive: true });

async function fixture(t, { width = 1280, reduce = false, delayAssets = false } = {}) {
  const dev = createSceneServer({ port: 0 });
  const browser = await chromium.launch({ headless: true });
  const errors = [], assetRoutes = [];
  const url = `http://127.0.0.1:${(await dev.whenReady).port}/`;
  t.after(async () => { await browser.close(); await dev.close(); assert.deepEqual(errors, []); });
  async function open(name) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: reduce ? 'reduce' : 'no-preference' });
    await context.addInitScript(() => {
      const request = window.requestAnimationFrame.bind(window), cancel = window.cancelAnimationFrame.bind(window);
      const active = new Set(); window.__qaRAF = active;
      window.requestAnimationFrame = cb => { let id; id = request(time => { active.delete(id); cb(time); }); active.add(id); return id; };
      window.cancelAnimationFrame = id => { active.delete(id); cancel(id); };
    });
    const page = await context.newPage();
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
    if (delayAssets) await page.route('**/lab/assets/*.glb', route => assetRoutes.push(route));
    const gate = { dropIn: false, dropOut: () => false, dropped: [], outgoing: [] };
    await page.routeWebSocket('**', ws => {
      const server = ws.connectToServer(); gate.client = ws; gate.server = server;
      ws.onMessage(raw => {
        const m = JSON.parse(String(raw)); gate.outgoing.push(m);
        if (gate.dropOut(m)) gate.dropped.push(m); else server.send(raw);
      });
      server.onMessage(raw => { if (!gate.dropIn) ws.send(raw); });
    });
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!window.__scene);
    await page.frameLocator('#controls').locator('#connect').waitFor();
    const frame = await (await page.locator('#controls').elementHandle()).contentFrame();
    if (name) { await frame.locator('#name').fill(name); await frame.locator('#connect').click(); await waitSnapshot(frame, s => !!s.you); }
    return { page, frame, gate };
  }
  return { dev, open, assetRoutes };
}
async function waitSnapshot(frame, predicate, arg) {
  const handle = await frame.waitForFunction(({ source, arg }) => {
    const s = window.__testState?.getSnapshot();
    return s && (0, eval)('(' + source + ')')(s, arg) ? s : false;
  }, { source: predicate.toString(), arg }, { timeout: 8000 });
  const value = await handle.jsonValue(); await handle.dispose(); return value;
}
async function waitScene(page, predicate, arg) {
  const handle = await page.waitForFunction(({ source, arg }) => {
    const s = window.__scene?.getState();
    return s && (0, eval)('(' + source + ')')(s, arg) ? s : false;
  }, { source: predicate.toString(), arg }, { timeout: 8000 });
  const value = await handle.jsonValue(); await handle.dispose(); return value;
}
async function move(c, id) { await c.frame.locator(`[data-node-id="${id}"]`).click(); return waitSnapshot(c.frame, (s, id) => s.you.nodeId === id, id); }
async function pickup(c, id) { await c.frame.locator(`[data-offering-id="${id}"]`).click(); return waitSnapshot(c.frame, (s, id) => s.you.carryingOfferingId === id, id); }
async function arm(a, b) {
  await pickup(a, 'off-01');
  for (const c of [a, b]) { await move(c, 'hall-fork'); await move(c, 'tribute-door'); }
}
async function hold(c) { await c.frame.locator('#deliver').hover(); await c.page.mouse.down(); return waitSnapshot(c.frame, s => !!s.you.channel); }
async function released(c) { await c.page.mouse.up(); return waitSnapshot(c.frame, s => !s.you.channel); }
async function entityPositions(page) {
  return page.evaluate(() => {
    const s = window.__scene.getState();
    return { participants: s.participants, creature: s.creaturePosition, offerings: s.offerings };
  });
}

for (const width of [1280, 390]) test(`${width}px: both actual GLBs draw and graph bounds fit`, async t => {
  const { open } = await fixture(t, { width }); const a = await open('Render');
  await waitScene(a.page, s => s.lanternLoaded && s.pouchLoaded && s.participantCount === 1);
  await a.page.evaluate(() => {
    window.__qaDrawn = new Set();
    window.__scene.getScene().traverse(o => {
      if (!o.isMesh || !o.userData.gltfUrl) return;
      const previous = o.onAfterRender;
      o.onAfterRender = function(...args) { previous.apply(this, args); window.__qaDrawn.add(this.userData.gltfUrl); };
    });
  });
  await a.page.locator('#reset').click();
  await a.page.waitForFunction(() => window.__qaDrawn.size === 2);
  const bounds = await a.page.evaluate(async () => {
    const { Box3, Vector3 } = await import('three');
    const api = window.__scene, camera = api.getCamera(), checks = [];
    api.getScene().updateMatrixWorld(true); camera.updateMatrixWorld(true);
    for (const obj of api.getScene().children) {
      if (!(obj.type === 'Group' || obj.userData.kind || obj.userData.offeringId) || obj.visible === false) continue;
      const box = new Box3().setFromObject(obj); if (box.isEmpty()) continue;
      for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
        const p = new Vector3(x, y, z).project(camera);
        checks.push(Number.isFinite(p.x) && Math.abs(p.x) < 0.98 && Math.abs(p.y) < 0.98 && p.z > -1 && p.z < 1);
      }
    }
    return { checks, overflow: document.documentElement.scrollWidth > innerWidth, status: document.getElementById('status').textContent,
      grounded: api.getScene().children.filter(o => o.userData.gltfUrl).map(o => new Box3().setFromObject(o).min.y) };
  });
  assert.ok(bounds.checks.length >= 88); assert.ok(bounds.checks.every(Boolean), 'all graph and model corners visible');
  assert.equal(bounds.overflow, false); assert.match(bounds.status, /R1_LEARN/);
  assert.ok(bounds.grounded.every(y => Math.abs(y) < 0.001));
  await a.page.evaluate(() => window.scrollTo(0, 0));
  await a.page.waitForFunction(() => window.scrollY === 0);
  await a.page.screenshot({ path: path.join(evidence, `scene-${width}.png`), fullPage: true });
});

test('real iframe movement updates marker and offering; exactly two participants, no camera drift', async t => {
  const { dev, open } = await fixture(t); const a = await open('Alice'), b = await open('Bob');
  await pickup(a, 'off-01'); await move(a, 'hall-fork');
  const applied = await waitScene(a.page, s => s.snapshot?.you.nodeId === 'hall-fork' && s.participantCount === 2);
  assert.deepEqual(applied.participants[applied.playerId], [6, 1, 0]);
  assert.equal(applied.offerings['off-01'].state, 'CARRIED'); assert.equal(applied.offerings['off-01'].nodeId, 'hall-fork');
  assert.equal([...dev.backend.engine._state.players.values()].filter(p => p.connected).length, 2);
  const camera = await a.page.evaluate(() => window.__scene.getCamera().position.toArray());
  await waitScene(a.page, (s, at) => s.snapshot.at > at + 600, applied.snapshot.at);
  assert.deepEqual(await a.page.evaluate(() => window.__scene.getCamera().position.toArray()), camera);
  assert.equal(b.gate.outgoing.filter(m => m.type === 'join').length, 1);
});

test('two distinct real held deliveries drive both scenes to R1_COMPLETE', async t => {
  const { open } = await fixture(t); const a = await open('Alice'), b = await open('Witness'); await arm(a, b);
  await hold(a); await waitSnapshot(a.frame, s => s.round.deliveries === 1); await released(a);
  await move(a, 'hall-fork'); await move(a, 'hall'); await pickup(a, 'off-02');
  await move(a, 'hall-fork'); await move(a, 'tribute-door'); await hold(a);
  for (const c of [a, b]) {
    const done = await waitScene(c.page, s => s.snapshot?.round.state === 'R1_COMPLETE');
    assert.equal(done.snapshot.round.deliveries, 2);
    for (const id of ['off-01', 'off-02']) { assert.equal(done.offerings[id].visible, false); assert.equal(done.offerings[id].state, 'DELIVERED'); }
  }
  await released(a);
});

test('outer STOP freezes an active hold before acknowledgement and ignores injected stale movement', async t => {
  const { open } = await fixture(t); const a = await open('Alice'), b = await open('Witness'); await arm(a, b);
  const running = await hold(a); await waitScene(a.page, s => s.snapshot?.you.channel);
  const before = await entityPositions(a.page); a.gate.dropIn = true; a.gate.dropOut = () => true;
  // DOM button activation preserves the real held pointer; moving focus to
  // click outside the iframe would first trigger the qualified blur cancel.
  await a.page.locator('#stop').evaluate(el => { if (el.disabled) throw new Error('outer STOP disabled'); el.click(); });
  const state = await waitScene(a.page, s => s.stopLatched);
  assert.equal(state.rafPending, false); assert.equal(await a.frame.evaluate(() => window.__testState.getLocallyStopped()), true);
  const stale = structuredClone(running); stale.you.nodeId = 'hall'; stale.players.find(p => p.id === stale.you.id).nodeId = 'hall'; stale.creature.nodeId = 'hall';
  a.gate.client.send(JSON.stringify(stale)); await waitSnapshot(a.frame, s => s.you.nodeId === 'hall');
  assert.deepEqual(await entityPositions(a.page), before);
  const later = await waitSnapshot(b.frame, (s, at) => s.at > at + 3100, running.at);
  assert.equal(later.round.deliveries, 0); assert.ok(a.gate.dropped.some(m => m.type === 'allStop'));
  a.gate.server.send(JSON.stringify(a.gate.dropped.find(m => m.type === 'allStop')));
  await waitSnapshot(b.frame, s => s.stop.stopped); a.gate.dropIn = false;
  await waitSnapshot(a.frame, s => s.stop.stopped); assert.deepEqual(await entityPositions(a.page), before);
});

test('peer STOP and iframe reconnect never restart the latched scene', async t => {
  const { open } = await fixture(t); const a = await open('Alice'), b = await open('Bob');
  await waitScene(a.page, s => s.participantCount === 2);
  await b.frame.locator('#all-stop').click(); await waitScene(a.page, s => s.stopLatched);
  const before = await entityPositions(a.page); const id = await a.frame.evaluate(() => window.__testState.getPlayerId());
  await a.frame.goto(a.frame.url()); await a.frame.locator('#connect').click();
  const joined = await waitSnapshot(a.frame, (s, id) => s.you.id !== id && s.stop.stopped, id);
  assert.equal(joined.round.state, 'STOPPED'); assert.deepEqual(await entityPositions(a.page), before);
  assert.equal((await a.page.evaluate(() => window.__scene.getState())).rafPending, false);
});

test('reduced motion keeps the camera still across authoritative ticks', async t => {
  const { open } = await fixture(t, { reduce: true }); const a = await open('Reduced');
  const state = await waitScene(a.page, s => s.snapshot && s.reducedMotion);
  const before = await a.page.evaluate(() => window.__scene.getCamera().position.toArray());
  await waitScene(a.page, (s, at) => s.snapshot.at > at + 600, state.snapshot.at);
  assert.deepEqual(await a.page.evaluate(() => window.__scene.getCamera().position.toArray()), before);
  await a.page.emulateMedia({ reducedMotion: 'no-preference' }); await waitScene(a.page, s => !s.reducedMotion);
});

test('dispose releases actual resources, removes callbacks and leaves no RAF', async t => {
  const { open } = await fixture(t); const a = await open('Cleanup');
  await waitScene(a.page, s => s.renderedAssets.length === 2 && s.snapshot);
  const result = await a.page.evaluate(() => {
    const api = window.__scene, resources = new Set(), calls = new Map();
    api.getScene().traverse(o => {
      if (o.geometry) resources.add(o.geometry);
      for (const mat of (Array.isArray(o.material) ? o.material : [o.material])) if (mat) {
        resources.add(mat); for (const value of Object.values(mat)) if (value?.isTexture) resources.add(value);
      }
    });
    for (const resource of resources) { calls.set(resource, 0); resource.addEventListener('dispose', () => calls.set(resource, calls.get(resource) + 1)); }
    api.dispose(); document.getElementById('reset').click(); api.dispose();
    return { counts: [...calls.values()], state: api.getState(), children: api.getScene().children.length, labels: document.querySelectorAll('.node-label').length, raf: window.__qaRAF.size };
  });
  assert.ok(result.counts.length > 20); assert.ok(result.counts.every(n => n === 1));
  assert.equal(result.state.disposed, true); assert.equal(result.children, 0); assert.equal(result.labels, 0); assert.equal(result.raf, 0);
});

for (const action of ['stop', 'dispose']) test(`late GLB loads after ${action} are released without restarting`, async t => {
  const { open, assetRoutes } = await fixture(t, { delayAssets: true }); const a = await open('Late');
  await a.page.waitForFunction(() => !!window.__scene.getState().snapshot);
  assert.equal(assetRoutes.length, 2);
  await a.page.evaluate(async action => {
    const { BufferGeometry } = await import('three'); const original = BufferGeometry.prototype.dispose;
    window.__lateDisposals = 0;
    BufferGeometry.prototype.dispose = function(...args) { window.__lateDisposals++; return original.apply(this, args); };
    if (action === 'dispose') window.__scene.dispose(); else document.getElementById('stop').click();
    window.__disposalsBeforeLate = window.__lateDisposals;
  }, action);
  for (const route of assetRoutes) await route.continue();
  await a.page.waitForFunction(() => window.__lateDisposals > window.__disposalsBeforeLate);
  const state = await a.page.evaluate(() => window.__scene.getState());
  assert.equal(state.renderedAssets.length, 0); assert.equal(state.rafPending, false);
  assert.equal(await a.page.evaluate(() => window.__qaRAF.size), 0);
});
