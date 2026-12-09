'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('D:/coach-live/node_modules/playwright');
const { createSceneServer } = require('../../../minotaur-scene/server.cjs');

async function ready(page) {
  await page.goto(page.url() === 'about:blank' ? page.__origin + '/sandbox/content' : page.url());
  await page.waitForFunction(() => document.querySelector('#status').textContent.includes('READY'));
}

(async () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'grok-c1-'));
  const server = createSceneServer({ port: 0, sandboxDataRoot: temp });
  const browser = await chromium.launch({ headless: true });
  const result = {};
  try {
    const addr = await server.whenReady;
    const origin = `http://127.0.0.1:${addr.port}`;
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    page.__origin = origin;
    await page.goto(origin + '/sandbox/content');
    await page.waitForFunction(() => document.querySelector('#status').textContent.includes('READY'));
    await page.locator('#editItem').selectOption('r2-d209-01');
    const before = await page.evaluate(() => ({
      marker: window.__contentDebug.getMarkers().find(m => m.id === 'r2-d209-01').position,
      room: window.__contentDebug.getRoom().roomId,
      children: window.__contentDebug.getRenderInfo().children,
      buttons: [...document.querySelectorAll('button,select')].map(el => ({ id: el.id, text: el.textContent.trim().slice(0, 80) })),
      status: document.querySelector('#status').textContent
    }));
    await page.locator('#x').fill('.08');
    await page.locator('#apply').click();
    const applied = await page.evaluate(() => ({
      marker: window.__contentDebug.getMarkers().find(m => m.id === 'r2-d209-01').position,
      offset: window.__contentDebug.getLayout().instances.find(i => i.id === 'r2-d209-01').offsetMeters,
      feedback: document.querySelector('#feedback').textContent,
      room: window.__contentDebug.getRoom().roomId
    }));
    await page.locator('#save').click();
    await page.waitForFunction(() => document.querySelector('#feedback').textContent.includes('Saved revision'));
    await page.locator('#reload').click();
    await page.waitForTimeout(200);
    const saved = await page.evaluate(() => ({
      marker: window.__contentDebug.getMarkers().find(m => m.id === 'r2-d209-01').position,
      offset: window.__contentDebug.getLayout().instances.find(i => i.id === 'r2-d209-01').offsetMeters,
      status: document.querySelector('#status').textContent,
      room: window.__contentDebug.getRoom().roomId
    }));
    const pinnedBeforeRoomChange = saved.marker;
    await page.selectOption('#room', 'minotaur-room-b');
    await page.waitForTimeout(250);
    const authorRoom = await page.evaluate(() => ({
      marker: window.__contentDebug.getMarkers().find(m => m.id === 'r2-d209-01').position,
      authorRoom: window.__contentDebug.getLayout().roomId,
      renderedRoom: window.__contentDebug.getRoom().roomId,
      status: document.querySelector('#status').textContent
    }));
    result.readyAuthoring = { before, applied, saved, pinnedBeforeRoomChange, authorRoom };

    const other = await browser.newPage();
    const run = new URL(page.url()).searchParams.get('run');
    await other.goto(`${origin}/sandbox/content?run=${run}`);
    await other.waitForFunction(() => document.querySelector('#status').textContent.includes('READY'));
    await other.locator('#name').fill('Second');
    await other.locator('#join').click();
    await page.locator('#name').fill('First');
    await page.locator('#join').click();
    await page.locator('#start').click();
    await page.waitForFunction(() => document.querySelector('#status').textContent.includes('RUNNING'));
    await page.selectOption('#room', 'minotaur-room-a');
    await page.waitForTimeout(200);
    await page.locator('#editItem').selectOption('r2-d209-01');
    const runningBefore = await page.evaluate(() => window.__contentDebug.getMarkers().find(m => m.id === 'r2-d209-01').position);
    await page.locator('#x').fill('.08');
    await page.locator('#y').fill('.15');
    await page.locator('#z').fill('.25');
    await page.locator('#apply').click();
    result.runningAuthoring = await page.evaluate(beforePosition => ({
      before: beforePosition,
      after: window.__contentDebug.getMarkers().find(m => m.id === 'r2-d209-01').position,
      offset: window.__contentDebug.getLayout().instances.find(i => i.id === 'r2-d209-01').offsetMeters,
      feedback: document.querySelector('#feedback').textContent,
      status: document.querySelector('#status').textContent,
      renderedRoom: window.__contentDebug.getRoom().roomId,
      lifecycle: JSON.parse(document.querySelector('#state').textContent).lifecycle
    }), runningBefore);

    const late = await browser.newPage();
    await late.goto(origin + '/sandbox/content');
    await late.waitForFunction(() => document.querySelector('#status').textContent.includes('READY'));
    let held;
    await late.route('**/sandbox/content/api/layout?roomId=minotaur-room-b', route => { held = route; });
    await late.selectOption('#room', 'minotaur-room-b');
    const deadline = Date.now() + 5000;
    while (!held) {
      if (Date.now() > deadline) throw Error('No delayed room load');
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    const loadBefore = await late.locator('#status').textContent();
    const loadDom = await late.evaluate(() => ({ status: document.querySelector('#status').textContent, children: window.__contentDebug.getRenderInfo().children }));
    await late.evaluate(() => window.__contentDebug.dispose());
    await late.waitForTimeout(100);
    const loadAfter = await late.evaluate(() => ({ status: document.querySelector('#status').textContent, children: document.getElementById('stage').querySelector('canvas') ? 'canvas-present' : 'canvas-absent' }));
    result.pendingLoadDispose = { before: loadBefore, domBefore: loadDom, after: loadAfter };

    const savePage = await browser.newPage();
    await savePage.goto(origin + '/sandbox/content');
    await savePage.waitForFunction(() => document.querySelector('#status').textContent.includes('READY'));
    await savePage.locator('#editItem').selectOption('r2-d209-01');
    await savePage.locator('#x').fill('.08');
    await savePage.locator('#apply').click();
    let saveHeld;
    await savePage.route('**/sandbox/content/api/layout', route => {
      if (route.request().method() === 'PUT') saveHeld = route;
      else route.continue();
    });
    await savePage.locator('#save').click();
    const saveDeadline = Date.now() + 5000;
    while (!saveHeld) {
      if (Date.now() > saveDeadline) throw Error('No delayed save');
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    const saveBefore = await savePage.evaluate(() => ({ feedback: document.querySelector('#feedback').textContent, status: document.querySelector('#status').textContent }));
    await savePage.evaluate(() => window.__contentDebug.dispose());
    await savePage.waitForTimeout(100);
    result.pendingSaveDispose = { before: saveBefore, after: await savePage.evaluate(() => ({ feedback: document.querySelector('#feedback').textContent, status: document.querySelector('#status').textContent })) };

    const commandPage = await browser.newPage();
    await commandPage.goto(origin + '/sandbox/content');
    await commandPage.waitForFunction(() => document.querySelector('#status').textContent.includes('READY'));
    await commandPage.locator('#join').click();
    await commandPage.waitForTimeout(200);
    let commandHeld;
    await commandPage.route('**/command', route => { commandHeld = route; });
    await commandPage.locator('#damage').click();
    const commandDeadline = Date.now() + 5000;
    while (!commandHeld) {
      if (Date.now() > commandDeadline) throw Error('No delayed command');
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    const commandBefore = await commandPage.locator('#status').textContent();
    await commandPage.evaluate(() => window.__contentDebug.dispose());
    await commandPage.waitForTimeout(100);
    result.pendingCommandDispose = { before: commandBefore, after: await commandPage.locator('#status').textContent() };

    fs.writeFileSync(path.join(__dirname, 'c1-02-03-results.json'), JSON.stringify(result, null, 2));
    console.log(JSON.stringify(result, null, 2));
  } finally {
    await browser.close();
    await server.close();
    fs.rmSync(temp, { recursive: true, force: true });
  }
})().catch(error => {
  console.error(error && error.stack || error);
  process.exitCode = 1;
});
