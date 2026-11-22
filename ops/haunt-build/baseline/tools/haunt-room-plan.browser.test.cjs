'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { chromium } = require('D:/coach-live/node_modules/playwright');
const { run } = require('./haunt-room-plan.cjs');
const { createSceneServer } = require('../gameplay-dev/minotaur-scene/server.cjs');
const roomStore = require('../gameplay-dev/minotaur-scene/sandbox/storage.cjs');
const dressing = require('../gameplay-dev/minotaur-scene/sandbox/content/dressing/storage.cjs');

test('both planned rooms render, save, keep old runs pinned, and survive an isolated restart', { timeout: 150000 }, async t => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'haunt-plan-browser-'));
  const data = path.join(temp, 'data'), candidate = run(data);
  const parent = path.resolve(__dirname, '../gameplay-dev/overseer-20261120/room-plan');
  fs.mkdirSync(parent, { recursive: true });
  const evidence = fs.mkdtempSync(path.join(parent, 'browser-'));
  let server, browser;
  t.after(async () => {
    try { await browser?.close(); } finally { try { await server?.close(); } finally { fs.rmSync(temp, { recursive: true, force: true }); } }
  });
  server = createSceneServer({ port: 0, sandboxDataRoot: data });
  let address = await server.whenReady, base = `http://127.0.0.1:${address.port}`;
  browser = await chromium.launch({ headless: true });
  const results = [];
  const ready = async (page, roomId) => {
    await page.goto(`${base}/sandbox/content?room=${roomId}`);
    await page.waitForFunction(() => document.querySelector('#status').textContent.includes('READY'));
    await page.waitForFunction(() => window.__contentDebug.getDressing().length === 12 && window.__contentDebug.getDressing().every(p => p.meshes > 0));
  };
  for (const record of candidate.rooms) {
    const roomId = record.roomId, page = await browser.newPage({ viewport: { width: 1280, height: 900 } }), errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    await ready(page, roomId);
    const oldRun = new URL(page.url()).searchParams.get('run');
    const oldState = await (await page.request.get(`${base}/sandbox/content/api/run/${oldRun}/state`)).json();
    const room = roomStore.readLayout(data, roomId), expected = dressing.read(data, roomId, room);
    assert.equal(oldState.dressing.revision, 1);
    await page.locator('#sceneView').selectOption('author');
    const props = await page.evaluate(() => window.__contentDebug.getDressing());
    assert.equal(new Set(props.map(p => p.id)).size, 12);
    for (const prop of props) {
      const object = expected.objects.find(o => o.id === prop.id), box = dressing.bounds(room, object);
      assert.ok(prop.meshes > 0 && prop.groundError < .001, prop.id + ' must render on the floor');
      for (const key of ['min', 'max']) assert.ok(prop.worldBounds[key].every((n, i) => Math.abs(n - box[key][i]) < .002), prop.id + ' measured ' + key);
    }
    await page.locator('#stage').screenshot({ path: path.join(evidence, `${roomId}-1280.png`) });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForFunction(() => document.documentElement.clientWidth === 390);
    const dimensions = await page.evaluate(() => ({ width: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth }));
    assert.ok(dimensions.scroll <= dimensions.width, JSON.stringify(dimensions));
    await page.locator('#stage').screenshot({ path: path.join(evidence, `${roomId}-390.png`) });
    const [savedResponse] = await Promise.all([
      page.waitForResponse(r => new URL(r.url()).pathname === '/sandbox/content/api/dressing' && r.request().method() === 'PUT'),
      page.locator('#dressingSave').click()
    ]);
    assert.equal(savedResponse.status(), 200, await savedResponse.text());
    const saved = await savedResponse.json();
    assert.equal(saved.revision, 2); assert.deepEqual(saved.objects, expected.objects);
    await page.locator('#dressingReload').click();
    await page.waitForFunction(() => window.__contentDebug.getDressingDraft()?.revision === 2);
    await page.locator('#sceneView').selectOption('run');
    const retained = await (await page.request.get(`${base}/sandbox/content/api/run/${oldRun}/state`)).json();
    assert.deepEqual(retained.dressing, oldState.dressing);
    await page.getByRole('button', { name: 'Fresh isolated replay' }).click();
    await page.waitForFunction(previous => new URL(location.href).searchParams.get('run') !== previous, oldRun);
    await page.waitForFunction(() => window.__contentDebug.getDressing().length === 12);
    const freshId = new URL(page.url()).searchParams.get('run');
    const fresh = await (await page.request.get(`${base}/sandbox/content/api/run/${freshId}/state`)).json();
    assert.equal(fresh.dressing.revision, 2); assert.deepEqual(fresh.dressing.objects, saved.objects);
    assert.deepEqual(errors, []);
    results.push({ roomId, objects: 12, measuredBounds: true, grounded: true, desktopWidth: 1280, emulatedWidth: 390, savedRevision: 2, oldRunRevision: 1, freshRunRevision: 2, browserErrors: errors });
    await page.close();
  }
  await browser.close(); browser = undefined;
  await server.close(); server = undefined;
  server = createSceneServer({ port: 0, sandboxDataRoot: data });
  address = await server.whenReady; base = `http://127.0.0.1:${address.port}`;
  browser = await chromium.launch({ headless: true });
  for (const result of results) {
    const page = await browser.newPage(); await ready(page, result.roomId);
    const actual = await page.evaluate(() => window.__contentDebug.getDressingDraft());
    assert.equal(actual.revision, 2); assert.equal(actual.objects.length, 12);
    result.survivedRestart = true; await page.close();
  }
  fs.writeFileSync(path.join(evidence, 'result.json'), JSON.stringify({ at: new Date().toISOString(), passed: true, results, scope: 'Temporary server and room data; Chromium desktop/mobile emulation. No persistent activation or physical phone qualification.' }, null, 2) + '\n');
  console.log(JSON.stringify({ evidence, rooms: results.length, passed: true }));
});
