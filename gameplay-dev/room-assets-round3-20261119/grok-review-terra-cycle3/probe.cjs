'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require('D:/coach-live/node_modules/playwright');
const src = path.resolve(__dirname, '../../minotaur-scene');
const { createSceneServer } = require(path.join(src, 'server.cjs'));
const rooms = require(path.join(src, 'sandbox/storage.cjs'));
const dressing = require(path.join(src, 'sandbox/content/dressing/storage.cjs'));

const outDir = __dirname;
const cat = 'dress-arched-black-cat-407cf6';
const asset = 'sha256:9b0a91b19e00547383701b4ed0ff7c369f39cc71bdfe91518b248383a6f84a39';
const out = { startedAt: new Date().toISOString(), concerns: ['F1-390-credit', 'F2-same-page-recovery', 'header-revision'] };

function plain(rows) {
  return rows.map(row => ({
    id: row.id,
    assetId: row.assetId,
    position: row.position,
    worldBounds: row.worldBounds,
    groundError: row.groundError
  }));
}

async function layout(page) {
  return page.evaluate(() => {
    const rect = element => {
      const box = element.getBoundingClientRect();
      return { left: box.left, right: box.right, top: box.top, bottom: box.bottom, width: box.width, height: box.height };
    };
    const credit = document.querySelector('#dressingCredit');
    const panel = document.querySelector('#dressingPanel');
    const main = document.querySelector('main');
    const controls = {};
    for (const selector of ['#dressingApply', '#dressingDuplicate', '#dressingRemove', '#dressingReview', '#dressingSave', '#dressingReload']) {
      const element = document.querySelector(selector);
      const box = element.getBoundingClientRect();
      const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
      controls[selector] = { ...rect(element), hit: hit === element || element.contains(hit), text: element.textContent };
    }
    const style = getComputedStyle(credit);
    return {
      viewport: document.documentElement.clientWidth,
      doc: document.documentElement.scrollWidth,
      panel: rect(panel),
      main: rect(main),
      mainMin: getComputedStyle(main).minWidth,
      mainCols: getComputedStyle(main).gridTemplateColumns,
      credit: rect(credit),
      wrap: style.overflowWrap,
      wordBreak: style.wordBreak,
      overflow: style.overflow,
      text: credit.textContent,
      controls,
      status: document.querySelector('#status').textContent
    };
  });
}

(async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'grok-cycle3-probe-'));
  let browser;
  let server;
  try {
    server = createSceneServer({ port: 0, sandboxDataRoot: root });
    const address = await server.whenReady;
    const base = `http://127.0.0.1:${address.port}`;
    out.base = base;
    browser = await chromium.launch({ headless: true });
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    page.setDefaultTimeout(20000);
    await page.goto(base + '/sandbox/content?room=minotaur-room-a');
    await page.waitForFunction(() => document.querySelector('#status').textContent.includes('READY'));
    await page.waitForFunction(() => window.__contentDebug.getDressing().length === 8);
    await page.locator('#name').fill('Grok witness');
    await page.locator('#join').click();
    await page.waitForFunction(() => {
      try { return JSON.parse(document.querySelector('#state').textContent).players.some(player => player.name === 'Grok witness'); }
      catch { return false; }
    });
    const run = new URL(page.url()).searchParams.get('run');
    const oldState = await (await page.request.get(`${base}/sandbox/content/api/run/${run}/state`)).json();
    const activeBefore = plain(await page.evaluate(() => window.__contentDebug.getDressing()));
    await page.locator('#sceneView').selectOption('author');
    const saveWait = page.waitForResponse(response => new URL(response.url()).pathname === '/sandbox/content/api/dressing' && response.request().method() === 'PUT');
    await page.locator('#dressingSave').click();
    const save1 = await saveWait;
    assert.equal(save1.status(), 200);
    const saved = await save1.json();
    const file = path.join(root, 'dressing', 'minotaur-room-a.json');
    const bytes = fs.readFileSync(file);
    const current = rooms.readLayout(root, 'minotaur-room-a');
    current.anchors.find(anchor => anchor.id === 'hall').position[0] = 2.2;
    rooms.saveLayout(root, 'minotaur-room-a', current);
    const roomNow = await (await page.request.get(base + '/sandbox/content/api/room?roomId=minotaur-room-a')).json();
    assert.equal(roomNow.room.revision, 1);
    await page.locator('#dressingReload').click();
    await page.waitForFunction(() => document.querySelector('#dressingMessage').textContent.includes('needs review'));
    assert.ok(bytes.equals(fs.readFileSync(file)));
    const expected = dressing.bounds(rooms.readLayout(root, 'minotaur-room-a'), saved.objects.find(object => object.id === cat));
    await page.waitForFunction(x => Math.abs(window.__contentDebug.getDressing().find(object => object.id === 'dress-arched-black-cat-407cf6').position[0] - x) < 1e-8, expected.center[0]);
    const afterReload = await page.evaluate(() => window.__contentDebug.getDressing().find(object => object.id === 'dress-arched-black-cat-407cf6'));
    out.f2 = {
      reloadMessage: await page.locator('#dressingMessage').textContent(),
      reloadStatus: await page.locator('#status').textContent(),
      reloadPosition: afterReload.position,
      reloadMinX: afterReload.worldBounds.min[0],
      expectedCenter: expected.center,
      expectedMin: expected.min
    };
    assert.ok(Math.abs(afterReload.worldBounds.min[0] - expected.min[0]) < 0.001);
    await page.locator('#dressingReview').click();
    await page.waitForFunction(() => document.querySelector('#dressingMessage').textContent.includes('Reviewed against room rev 1. All placements are valid. You can save this dressing.'));
    out.f2.reviewMessage = await page.locator('#dressingMessage').textContent();
    out.f2.reviewStatus = await page.locator('#status').textContent();
    const saveWait2 = page.waitForResponse(response => new URL(response.url()).pathname === '/sandbox/content/api/dressing' && response.request().method() === 'PUT');
    await page.locator('#dressingSave').click();
    const save2 = await saveWait2;
    const saved2 = await save2.json();
    out.f2.saveStatus = save2.status();
    out.f2.savedRoomRevision = saved2.roomRevision;
    out.f2.savedRevision = saved2.revision;
    out.f2.offsetsUnchanged = JSON.stringify(saved2.objects.map(object => object.offsetMeters)) === JSON.stringify(saved.objects.map(object => object.offsetMeters));
    await page.waitForFunction(x => Math.abs(window.__contentDebug.getDressing().find(object => object.id === 'dress-arched-black-cat-407cf6').position[0] - x) < 1e-8, expected.center[0]);
    const authorBefore = plain(await page.evaluate(() => window.__contentDebug.getDressing()));
    await page.locator('#sceneView').selectOption('run');
    await page.waitForFunction(() => Math.abs(window.__contentDebug.getDressing().find(object => object.id === 'dress-arched-black-cat-407cf6').position[0] - 1) < 1e-8);
    const activeAfter = plain(await page.evaluate(() => window.__contentDebug.getDressing()));
    const retained = await (await page.request.get(`${base}/sandbox/content/api/run/${run}/state`)).json();
    out.f2.activeUnchanged = JSON.stringify(activeAfter) === JSON.stringify(activeBefore);
    out.f2.runDressingUnchanged = JSON.stringify(retained.dressing) === JSON.stringify(oldState.dressing);
    out.f2.runCatalogUnchanged = JSON.stringify(retained.dressingCatalog) === JSON.stringify(oldState.dressingCatalog);
    out.f2.runStatus = await page.locator('#status').textContent();
    await page.goto(`${base}/sandbox/content?room=minotaur-room-a&run=${run}`);
    await page.waitForFunction(() => {
      try { return JSON.parse(document.querySelector('#state').textContent).players.some(player => player.name === 'Grok witness'); }
      catch { return false; }
    });
    await page.waitForFunction(() => window.__contentDebug.getDressing().length === 8);
    out.f2.reconnectUnchanged = JSON.stringify(plain(await page.evaluate(() => window.__contentDebug.getDressing()))) === JSON.stringify(activeBefore);
    await page.locator('#sceneView').selectOption('author');
    await page.waitForFunction(x => Math.abs(window.__contentDebug.getDressing().find(object => object.id === 'dress-arched-black-cat-407cf6').position[0] - x) < 1e-8, expected.center[0]);
    const authorAfter = plain(await page.evaluate(() => window.__contentDebug.getDressing()));
    out.f2.pageReloadAgrees = JSON.stringify(authorAfter) === JSON.stringify(authorBefore);
    out.f2.authorStatusAfterReload = await page.locator('#status').textContent();
    out.f2.authorMessageAfterReload = await page.locator('#dressingMessage').textContent();
    await page.screenshot({ path: path.join(outDir, 'probe-f2-author.png'), fullPage: false });

    await page.setViewportSize({ width: 390, height: 844 });
    let arrived;
    let release;
    const entered = new Promise(resolve => { arrived = resolve; });
    const gate = new Promise(resolve => { release = resolve; });
    await page.route(`**/api/dressing/asset/${encodeURIComponent(asset)}`, async route => {
      arrived();
      await gate;
      await route.continue();
    });
    await page.locator('#dressingSearch').fill('clay-style');
    await page.waitForFunction(id => [...document.querySelector('#dressingAsset').options].some(option => option.value === id), asset);
    await page.locator('#dressingAsset').selectOption(asset);
    await page.locator('#dressingRole').selectOption('corner-a');
    await page.locator('#dressingAdd').click();
    await entered;
    release();
    await page.waitForFunction(id => window.__contentDebug.getDressing().some(object => object.assetId === id && object.meshes), asset);
    const instance = (await page.evaluate(id => window.__contentDebug.getDressingDraft().objects.find(object => object.assetId === id), asset)).id;
    await page.locator('#dressingObject').selectOption(instance);
    await page.waitForFunction(id => document.querySelector('#dressingCredit').textContent.includes(id), asset);
    await page.locator('#dressingX').fill('.9');
    await page.locator('#dressingZ').fill('.3');
    await page.locator('#dressingYaw').fill('23');
    await page.locator('#dressingSize').fill('.6');
    await page.locator('#dressingApply').click();
    await page.waitForFunction(id => window.__contentDebug.getDressingDraft().objects.find(object => object.id === id)?.sizeMeters === 0.6, instance);
    const valid = await layout(page);
    out.f1 = { valid };
    await page.screenshot({ path: path.join(outDir, 'probe-f1-valid-390.png') });
    for (const selector of Object.keys(valid.controls)) {
      const control = page.locator(selector);
      await control.scrollIntoViewIfNeeded();
      const box = await control.boundingBox();
      assert.ok(box && box.x >= 0 && box.x + box.width <= 390.01, selector);
      assert.equal(await control.evaluate(element => {
        const box = element.getBoundingClientRect();
        const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
        return hit === element || element.contains(hit);
      }), true, selector);
    }
    await page.locator('#dressingSize').fill('3');
    await page.waitForFunction(() => document.querySelector('#dressingMessage').textContent.includes('Invalid size'));
    await page.locator('#dressingApply').click();
    await page.waitForFunction(() => document.querySelector('#dressingMessage').textContent.includes('Invalid size'));
    out.f1.invalid = await layout(page);
    await page.screenshot({ path: path.join(outDir, 'probe-f1-invalid-390.png') });
    assert.equal(valid.viewport, 390);
    assert.ok(valid.doc <= 390, JSON.stringify(valid));
    assert.equal(valid.wrap, 'anywhere');
    assert.ok(valid.text.includes(asset));
    assert.ok(valid.panel.right <= 390.01 && valid.panel.left >= 0);
    assert.ok(out.f1.invalid.doc <= 390);
    assert.ok(out.f1.invalid.text.includes(asset));
    out.passed = true;
  } catch (error) {
    out.passed = false;
    out.error = { message: error.message, stack: error.stack };
    process.exitCode = 1;
  } finally {
    if (browser) await browser.close();
    if (server) await server.close();
    fs.rmSync(root, { recursive: true, force: true });
    out.finishedAt = new Date().toISOString();
    fs.writeFileSync(path.join(outDir, 'probe-output.json'), JSON.stringify(out, null, 2));
    console.log(out.passed ? 'PROBE PASS' : 'PROBE FAIL');
    if (out.error) console.log(out.error.message);
  }
})();
