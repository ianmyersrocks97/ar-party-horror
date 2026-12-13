'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('D:/coach-live/node_modules/playwright');
const { createSceneServer } = require('../../server.cjs');

const SCENARIO = 'H1-01.burn-the-darkness';
const ROOMS = ['minotaur-room-a', 'minotaur-room-b'];
const ANCHORS = ['burn-1', 'burn-2', 'burn-3', 'burn-4', 'burn-5'];

async function harness(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'burn-haunt-browser-'));
  const server = createSceneServer({ port: 0, sandboxDataRoot: root });
  const browser = await chromium.launch({ headless: true });
  t.after(async () => {
    await browser.close();
    await server.close();
    fs.rmSync(root, { recursive: true, force: true });
  });
  const address = await server.whenReady;
  return { browser, base: `http://127.0.0.1:${address.port}` };
}

async function open(browser, base, room) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(`${base}/sandbox/content?room=${room}`);
  await page.waitForFunction(() => document.querySelector('#status')?.textContent.includes('READY'));
  return { context, page, errors };
}

async function join(page) {
  await page.locator('#name').fill('SoloBurner');
  await page.getByRole('button', { name: 'Join / refresh identity' }).click();
  await page.waitForFunction(() => JSON.parse(document.querySelector('#state').textContent).players.some(p => p.name === 'SoloBurner'));
}

async function start(page) {
  await page.locator('#scenario').selectOption(SCENARIO);
  assert.match(await page.locator('#objectiveProgress').textContent(), /Mode set at start/i, 'READY does not guess solo or multiplayer mode');
  await page.getByRole('button', { name: 'Start objective' }).click();
  await page.waitForFunction(() => JSON.parse(document.querySelector('#state').textContent).lifecycle === 'RUNNING');
}

async function snapshot(page) {
  return JSON.parse(await page.locator('#state').textContent());
}

async function moveTo(page, destination) {
  const info = await page.evaluate(() => {
    const state = JSON.parse(document.querySelector('#state').textContent);
    const room = window.__contentDebug.getRoom();
    return { start: state.players.find(p => p.name === 'SoloBurner').node, edges: room.graph.edges };
  });
  const queue = [[info.start, []]], seen = new Set([info.start]);
  let route;
  while (queue.length) {
    const [node, steps] = queue.shift();
    if (node === destination) { route = steps; break; }
    for (const [a, b] of info.edges) {
      const next = a === node ? b : b === node ? a : null;
      if (next && !seen.has(next)) { seen.add(next); queue.push([next, [...steps, next]]); }
    }
  }
  assert.ok(route, `No route from ${info.start} to ${destination}`);
  for (const node of route) {
    await page.locator('#movement').selectOption(node);
    await page.getByRole('button', { name: 'Move one graph edge' }).click();
    await page.waitForFunction(node => JSON.parse(document.querySelector('#state').textContent).players.find(p => p.name === 'SoloBurner')?.node === node, node);
  }
}

async function holdRole(page, role, interrupt = false) {
  await page.locator('#holdRole').selectOption(role);
  const hold = page.locator('#hold');
  await hold.scrollIntoViewIfNeeded();
  if (interrupt) {
    await hold.focus();
    await page.keyboard.down('Enter');
    await page.waitForFunction(() => JSON.parse(document.querySelector('#state').textContent).holds.some(x => x.includes('burn-')));
    await page.keyboard.up('Enter');
    await page.waitForFunction(() => JSON.parse(document.querySelector('#state').textContent).holds.length === 0);
    return;
  }
  const box = await hold.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForFunction(() => JSON.parse(document.querySelector('#state').textContent).holds.some(x => x.includes('burn-')));
  await page.waitForFunction(role => JSON.parse(document.querySelector('#state').textContent).burned.includes(role), role, { timeout: 8000 });
  await page.mouse.up();
}

async function interruptPointer(page, role) {
  await page.locator('#holdRole').selectOption(role);
  const hold = page.locator('#hold');
  await hold.scrollIntoViewIfNeeded();
  const box = await hold.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForFunction(() => JSON.parse(document.querySelector('#state').textContent).holds.some(x => x.includes('burn-')));
  await page.mouse.up();
  await page.waitForFunction(() => JSON.parse(document.querySelector('#state').textContent).holds.length === 0);
}

async function replay(page) {
  const previous = new URL(page.url()).searchParams.get('run');
  await page.getByRole('button', { name: 'Fresh isolated replay' }).click();
  await page.waitForFunction(() => document.querySelector('#status').textContent.includes('READY'));
  const fresh = new URL(page.url()).searchParams.get('run');
  assert.notEqual(fresh, previous, 'Replay creates an isolated fresh run');
  return fresh;
}

for (const room of ROOMS) {
  test(`H1-01 Burn the Darkness browser flow in phone viewport, ${room}`, async t => {
    const { browser, base } = await harness(t);
    const { context, page, errors } = await open(browser, base, room);
    assert.equal(await page.locator('#scenario').locator(`option[value="${SCENARIO}"]`).count(), 1, 'Dynamic catalog includes the darkness finale');
    await join(page);
    await start(page);

    assert.match(await page.locator('#objectiveProgress').textContent(), /0\/5 distinct anchor burns/);
    assert.match(await page.locator('#objectiveProgress').textContent(), /solo-hard/i);
    assert.equal(await page.locator('#objectiveAnchors li').count(), 5);
    assert.match(await page.locator('#objectiveAnchors').textContent(), /1.*Hall \(hall\)/);
    assert.match(await page.locator('#objectiveAnchors').textContent(), /5.*Tribute door \(tribute-door\)/);
    assert.equal(await page.locator('#darknessTag').isVisible(), true, 'Explicit DEV self-tag control is visible');
    await holdRole(page, 'burn-1', true);
    assert.deepEqual((await snapshot(page)).burned, [], 'Releasing before the draft hold duration does not burn the anchor');
    await interruptPointer(page, 'burn-1');
    assert.deepEqual((await snapshot(page)).burned, [], 'Pointer release also interrupts the burn');

    for (let i = 1; i <= 3; i++) {
      await page.getByRole('button', { name: /DEV: Darkness tags me/ }).click();
      await page.waitForFunction(i => document.querySelector('#objectiveProgress').textContent.includes(`Your darkness tags: ${i}`), i, { timeout: 5000 }).catch(async error => {
        throw new Error(`Tag ${i} did not update UI. State: ${JSON.stringify(await snapshot(page))}; objective: ${await page.locator('#objectiveProgress').textContent()}; status: ${await page.locator('#status').textContent()}; button: ${await page.locator('#darknessTag').textContent()}; ${error.message}`);
      });
    }
    let current = await snapshot(page);
    assert.equal(current.lifecycle, 'FAILED', 'Third solo tag fails before all five anchors burn');
    assert.match(current.extra.failure, /three times/i);

    await replay(page);
    await join(page);
    await start(page);
    for (let i = 0; i < ANCHORS.length; i++) {
      const role = ANCHORS[i];
      const node = ['hall', 'hall-fork', 'corner-a', 'corner-b', 'tribute-door'][i];
      await moveTo(page, node);
      await holdRole(page, role);
      current = await snapshot(page);
      assert.equal(current.progress, i + 1);
      assert.equal(current.burned.length, i + 1);
      assert.equal(await page.locator('#objectiveAnchors li.burned').count(), i + 1, 'Burned target remains visible and marked complete');
      const marker = await page.evaluate(role => window.__contentDebug.getObjects().find(x => x.role === role)?.burned, role);
      assert.equal(marker, true, `3D target ${role} has a distinct completed marker`);
    }
    assert.equal(current.lifecycle, 'COMPLETE');
    await replay(page);
    await join(page);
    await start(page);
    await page.getByRole('button', { name: 'STOP' }).click();
    await page.waitForFunction(() => JSON.parse(document.querySelector('#state').textContent).lifecycle === 'STOPPED');
    await replay(page);
    assert.equal((await snapshot(page)).lifecycle, 'READY', 'STOP then replay returns to a fresh ready run');
    assert.equal(await page.evaluate(() => ({ width: innerWidth, doc: document.documentElement.scrollWidth } )).then(x => x.doc <= x.width), true, 'Phone viewport has no horizontal page overflow');
    assert.deepEqual(errors, [], 'Page has no errors through STOP and replay');
    await context.close();
  });
}
