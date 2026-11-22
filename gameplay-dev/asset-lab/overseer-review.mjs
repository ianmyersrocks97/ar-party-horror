import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium } = require('D:/coach-live/node_modules/playwright');
const root = path.dirname(fileURLToPath(import.meta.url));
const evidence = path.join(root, 'review-evidence');
await fs.mkdir(evidence, { recursive: true });
const server = http.createServer(async (req, res) => {
  try {
    const relative = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    const target = path.resolve(root, '.' + (relative === '/' ? '/index.html' : relative));
    if (!target.startsWith(root + path.sep)) { res.writeHead(403).end(); return; }
    const body = await fs.readFile(target);
    res.setHeader('content-type', ({ '.mjs': 'text/javascript', '.js': 'text/javascript', '.html': 'text/html', '.glb': 'model/gltf-binary' })[path.extname(target)] || 'application/octet-stream');
    res.end(body);
  } catch { res.writeHead(404).end(); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
let browser;
const report = { timestamp: new Date().toISOString(), checks: [], errors: [] };
const record = (name, passed, details) => report.checks.push({ name, passed, details });
async function load(page, id) {
  await page.evaluate(id => window.__assetViewer.selectAsset(id), id);
  await page.waitForFunction(id => { const s = window.__assetViewer.status(); return s.ready && s.asset === id; }, id, { timeout: 10000 });
}
try {
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await page.addInitScript(() => {
    const listeners = new Set();
    window.__mediaListenerCount = () => listeners.size;
    const add = MediaQueryList.prototype.addEventListener;
    const remove = MediaQueryList.prototype.removeEventListener;
    MediaQueryList.prototype.addEventListener = function(type, listener, ...rest) {
      if (type === 'change') listeners.add(listener);
      return add.call(this, type, listener, ...rest);
    };
    MediaQueryList.prototype.removeEventListener = function(type, listener, ...rest) {
      if (type === 'change') listeners.delete(listener);
      return remove.call(this, type, listener, ...rest);
    };
  });
  page.on('pageerror', err => report.errors.push(err.message));
  page.on('console', msg => { if (msg.type() === 'log') console.log('PAGE LOG:', msg.text()); });
  await page.goto(base);
  await page.waitForFunction(() => window.__assetViewer?.status().ready);
  // Patch the viewer's renderer instance directly
  await page.evaluate(async () => {
    const THREE = await import('./vendor/three/build/three.module.js');
    window.__qa = { model: null, renders: 0, mixerUpdates: 0, readyAfterRender: [], renderedModels: new WeakSet() };
    const viewer = window.__assetViewer;
    const renderer = viewer.getRenderer();
    const originalRender = renderer.render;
    renderer.render = function(scene, camera) {
      window.__qa.renders++;
      window.__qa.camera = camera;
      scene.traverse(obj => window.__qa.renderedModels.add(obj));
      return originalRender.call(this, scene, camera);
    };
    const scene = viewer.getScene();
    const originalUpdate = THREE.AnimationMixer.prototype.update;
    THREE.AnimationMixer.prototype.update = function(dt) {
      window.__qa.mixerUpdates++;
      return originalUpdate.call(this, dt);
    };
    const { GLTFLoader } = await import('./vendor/three/examples/jsm/loaders/GLTFLoader.js');
    const originalLoad = GLTFLoader.prototype.load;
    GLTFLoader.prototype.load = function(url, onLoad, ...rest) {
      return originalLoad.call(this, url, gltf => { window.__qa.model = gltf.scene; onLoad(gltf); }, ...rest);
    };
    let ready = window.__sceneReady;
    Object.defineProperty(window, '__sceneReady', { configurable: true, get: () => ready, set: value => {
      ready = value;
      if (value) {
        const hasModel = window.__qa.model ? window.__qa.renderedModels.has(window.__qa.model) : false;
        console.log('markReady called:', { hasModel, model: window.__qa.model });
        window.__qa.readyAfterRender.push(hasModel);
      }
    }});
  });
  const ids = await page.locator('select option').evaluateAll(options => options.map(o => o.value));
  for (const id of ids) {
    await load(page, id);
    record(`asset identity: ${id}`, true, await page.evaluate(() => window.__assetViewer.status()));
    for (const view of ['Front', 'Side', 'Top', 'Three quarter']) {
      await page.getByRole('button', { name: view, exact: true }).click();
      await page.evaluate(() => new Promise(requestAnimationFrame));
      const projected = await page.evaluate(async () => {
        const THREE = await import('./vendor/three/build/three.module.js');
        const box = new THREE.Box3().setFromObject(window.__qa.model);
        const camera = window.__assetViewer.getCamera();
        camera.updateMatrixWorld();
        const points = [];
        for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) points.push(new THREE.Vector3(x, y, z).project(camera).toArray());
        return { maxX: Math.max(...points.map(p => Math.abs(p[0]))), maxY: Math.max(...points.map(p => Math.abs(p[1]))), depthValid: points.every(p => p[2] >= -1 && p[2] <= 1) };
      });
      record(`model fits ${view}: ${id}`, projected.depthValid && projected.maxX < 0.88 && projected.maxY < 0.88, projected);
    }
  }
  await page.screenshot({ path: path.join(evidence, 'desktop-skeleton.png') });
  record('ready is published only after the loaded model rendered', await page.evaluate(count => window.__qa.readyAfterRender.length >= count && window.__qa.readyAfterRender.every(Boolean), ids.length), await page.evaluate(() => window.__qa.readyAfterRender));

  await load(page, 'copper-coin-b4ebbb');
  await page.clock.install();
  await page.clock.runFor(200);
  const before = await page.evaluate(() => window.__qa.model?.rotation?.y ?? 0);
  await page.getByRole('button', { name: 'Preview Motion', exact: true }).click();
  await page.clock.runFor(600);
  const during = await page.evaluate(() => window.__qa.model?.rotation?.y ?? 0);
  await page.clock.runFor(1500);
  const after = await page.evaluate(() => window.__qa.model?.rotation?.y ?? 0);
  record('preview changes the actual model transform', Math.abs(during - before) > 0.001 && Math.abs(after) < 0.01, { before, during, after });

  await load(page, 'copper-coin-b4ebbb');
  await page.getByRole('button', { name: 'Preview Motion', exact: true }).click();
  await page.clock.runFor(300);
  await page.evaluate(() => window.__assetViewer.setPaused(true));
  const pauseBefore = await page.evaluate(() => window.__qa.model.rotation.y);
  await page.clock.runFor(500);
  const pauseAfter = await page.evaluate(() => window.__qa.model.rotation.y);
  record('pause freezes an active preview transform', Math.abs(pauseAfter - pauseBefore) < 1e-10, { pauseBefore, pauseAfter });
  await page.evaluate(() => window.__assetViewer.setPaused(false));
  await page.clock.runFor(3000);
  const resumed = await page.evaluate(() => window.__qa.model.rotation.y);
  record('resumed preview finishes at its rest pose', Math.abs(resumed) < 0.001, resumed);

  await load(page, 'copper-coin-b4ebbb');
  await page.getByRole('button', { name: 'Preview Motion', exact: true }).click();
  await page.clock.runFor(300);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.clock.runFor(100);
  const reducedBefore = await page.evaluate(() => window.__qa.model.rotation.y);
  await page.clock.runFor(500);
  const reducedAfter = await page.evaluate(() => window.__qa.model.rotation.y);
  record('reduced motion stops an active procedural preview', Math.abs(reducedAfter - reducedBefore) < 1e-10, { reducedBefore, reducedAfter });
  await page.emulateMedia({ reducedMotion: 'no-preference' });

  await load(page, 'arched-black-cat-407cf6');
  const idleBefore = await page.evaluate(() => window.__qa.mixerUpdates);
  await page.clock.runFor(500);
  const idleAfter = await page.evaluate(() => window.__qa.mixerUpdates);
  record('no autonomous clip playback before preview is requested', idleBefore === idleAfter, { idleBefore, idleAfter });

  const errorsBeforeMedia = report.errors.length;
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.clock.runFor(100);
  await page.waitForTimeout(50);
  record('changing reduced motion raises no runtime error', report.errors.length === errorsBeforeMedia, report.errors.slice(errorsBeforeMedia));
  await page.screenshot({ path: path.join(evidence, 'desktop-cat.png') });

  let releaseSlow;
  const slowGate = new Promise(resolve => { releaseSlow = resolve; });
  let slowStarted;
  const startGate = new Promise(resolve => { slowStarted = resolve; });
  await page.route('**/assets/coffin-prop-d62082.glb', async route => { slowStarted(); await slowGate; await route.continue(); });
  await page.evaluate(() => window.__assetViewer.selectAsset('coffin-prop-d62082'));
  await startGate;
  await load(page, 'copper-coin-b4ebbb');
  const oldResponse = page.waitForResponse('**/assets/coffin-prop-d62082.glb');
  releaseSlow();
  await oldResponse;
  await page.clock.runFor(200);
  const afterRace = await page.evaluate(() => window.__assetViewer.status());
  record('a late old load cannot overwrite the newest selection', afterRace.asset === 'copper-coin-b4ebbb', afterRace);
  await page.unroute('**/assets/coffin-prop-d62082.glb');

  let releaseStoppedLoad;
  let stoppedLoadStarted;
  const stoppedLoadGate = new Promise(resolve => { releaseStoppedLoad = resolve; });
  const stoppedStartGate = new Promise(resolve => { stoppedLoadStarted = resolve; });
  await page.route('**/assets/carved-headstone-09d9f8.glb', async route => {
    stoppedLoadStarted(); await stoppedLoadGate; await route.continue();
  });
  await page.evaluate(() => { window.__assetViewer.selectAsset('carved-headstone-09d9f8'); });
  await stoppedStartGate;
  await page.evaluate(() => window.__assetViewer.stop());
  const stoppedResponse = page.waitForResponse('**/assets/carved-headstone-09d9f8.glb');
  releaseStoppedLoad();
  await stoppedResponse;
  await page.clock.runFor(200);
  const afterStop = await page.evaluate(() => window.__assetViewer.status());
  record('STOP remains latched across an in-flight load completion', afterStop.stopped === true, afterStop);
  await page.unroute('**/assets/carved-headstone-09d9f8.glb');

  await page.evaluate(() => window.__assetViewer.dispose());
  await page.waitForTimeout(100);
  record('disposed viewer removes its reduced-motion listener', await page.evaluate(() => window.__mediaListenerCount() === 0), await page.evaluate(() => window.__mediaListenerCount()));
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.clock.runFor(100);

  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 } });
  mobile.on('pageerror', err => report.errors.push(err.message));
  await mobile.goto(base);
  await mobile.waitForFunction(() => window.__assetViewer?.status().ready);
  for (const id of ids) {
    await load(mobile, id);
    for (const view of ['Front', 'Side', 'Top', 'Three quarter']) {
      const button = mobile.getByRole('button', { name: view, exact: true });
      if (view === 'Front') await button.press('Enter'); else await button.click();
      await mobile.evaluate(() => new Promise(requestAnimationFrame));
      const projected = await mobile.evaluate(async () => {
        const THREE = await import('./vendor/three/build/three.module.js');
        const model = window.__assetViewer.getScene().children.find(o => o.isGroup);
        const box = new THREE.Box3().setFromObject(model);
        const camera = window.__assetViewer.getCamera();
        camera.updateMatrixWorld();
        const points = [];
        for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) points.push(new THREE.Vector3(x, y, z).project(camera).toArray());
        return { maxX: Math.max(...points.map(p => Math.abs(p[0]))), maxY: Math.max(...points.map(p => Math.abs(p[1]))), depthValid: points.every(p => p[2] >= -1 && p[2] <= 1) };
      });
      record(`390px model fits ${view}: ${id}`, projected.depthValid && projected.maxX < 0.88 && projected.maxY < 0.88, projected);
    }
  }
  const bounds = await mobile.locator('select').boundingBox();
  record('asset selector fits a 390px viewport', bounds && bounds.x >= 0 && bounds.x + bounds.width <= 390, bounds);
  const clippedControls = await mobile.locator('button, select').evaluateAll(controls => controls.map(c => ({ text: c.textContent, x: c.getBoundingClientRect().x, right: c.getBoundingClientRect().right })).filter(c => c.x < 0 || c.right > innerWidth));
  record('all controls fit a 390px viewport', clippedControls.length === 0, clippedControls);
  await mobile.screenshot({ path: path.join(evidence, 'mobile-layout.png') });
} catch (err) {
  report.fatal = err.stack;
} finally {
  await browser?.close();
  await new Promise(resolve => server.close(resolve));
  report.passed = report.checks.filter(c => c.passed).length;
  report.failed = report.checks.filter(c => !c.passed).length;
  await fs.writeFile(path.join(evidence, 'overseer-review.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  if (report.failed || report.fatal || report.errors.length) process.exitCode = 1;
}
