'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('D:/coach-live/node_modules/playwright');
const { createSceneServer } = require('../../server.cjs');

const rooms = ['minotaur-room-a', 'minotaur-room-b'];
const HUNTER = 'H3-02.no-more-hiding';
const FLOOD = 'H8-03.high-water';

async function openHarness(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'extra-haunts-browser-'));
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

async function openPage(context, url, viewport) {
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  if (viewport) await page.setViewportSize(viewport);
  await page.goto(url);
  await page.waitForFunction(() => document.querySelector('#status')?.textContent.includes('READY'));
  return { page, errors };
}

async function join(page, name) {
  await page.locator('#name').fill(name);
  await page.getByRole('button', { name: 'Join / refresh identity' }).click();
  await page.waitForFunction(name => {
    try { return JSON.parse(document.querySelector('#state').textContent).players.some(player => player.name === name); }
    catch { return false; }
  }, name);
}

async function snapshot(page) {
  return JSON.parse(await page.locator('#state').textContent());
}

async function moveTo(page, name, destination) {
  const start = await page.evaluate(name => {
    const state = JSON.parse(document.querySelector('#state').textContent);
    const room = window.__contentDebug.getRoom();
    return { node: state.players.find(player => player.name === name).node, edges: room.graph.edges };
  }, name);
  const queue = [[start.node, []]], seen = new Set([start.node]);
  let route;
  while (queue.length) {
    const [node, steps] = queue.shift();
    if (node === destination) { route = steps; break; }
    for (const [a, b] of start.edges) {
      const next = a === node ? b : b === node ? a : null;
      if (next && !seen.has(next)) { seen.add(next); queue.push([next, [...steps, next]]); }
    }
  }
  assert.ok(route, `No graph route from ${start.node} to ${destination}`);
  for (const nodeRole of route) {
    await page.locator('#movement').selectOption(nodeRole);
    await page.getByRole('button', { name: 'Move one graph edge' }).click();
    await page.waitForFunction(({ name, nodeRole }) => {
      try { return JSON.parse(document.querySelector('#state').textContent).players.find(player => player.name === name)?.node === nodeRole; }
      catch { return false; }
    }, { name, nodeRole });
  }
}

async function startTwoPlayerRun(browser, base, room, scenario, secondViewport) {
  const firstContext = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const secondContext = await browser.newContext({ viewport: secondViewport || { width: 1280, height: 900 } });
  const firstOpened = await openPage(firstContext, `${base}/sandbox/content?room=${room}`);
  const first = firstOpened.page;
  await join(first, 'PlayerOne');
  const run = new URL(first.url()).searchParams.get('run');
  const secondOpened = await openPage(secondContext, `${base}/sandbox/content?room=${room}&run=${run}`);
  const second = secondOpened.page;
  await join(second, 'PlayerTwo');
  await first.locator('#scenario').selectOption(scenario);
  await first.getByRole('button', { name: 'Start objective' }).click();
  await first.waitForFunction(() => JSON.parse(document.querySelector('#state').textContent).lifecycle === 'RUNNING');
  return { firstContext, secondContext, first, second, errors: [firstOpened.errors, secondOpened.errors], run };
}

async function stopAndReplay(ctx, base, scenario) {
  await ctx.first.getByRole('button', { name: 'STOP' }).click();
  await ctx.first.waitForFunction(() => JSON.parse(document.querySelector('#state').textContent).lifecycle === 'STOPPED');
  await ctx.second.waitForFunction(() => JSON.parse(document.querySelector('#state').textContent).lifecycle === 'STOPPED');
  const oldRun = ctx.run;
  await ctx.first.getByRole('button', { name: 'Fresh isolated replay' }).click();
  await ctx.first.waitForFunction(() => document.querySelector('#status').textContent.includes('READY'));
  const freshRun = new URL(ctx.first.url()).searchParams.get('run');
  assert.notEqual(freshRun, oldRun, 'Replay must create a fresh run');
  assert.equal((await snapshot(ctx.second)).lifecycle, 'STOPPED', 'Other context retains the old terminal run');
  await ctx.second.goto(`${base}/sandbox/content?run=${freshRun}`);
  await ctx.second.waitForFunction(() => document.querySelector('#status').textContent.includes('READY'));
  await join(ctx.first, 'PlayerOne');
  await join(ctx.second, 'PlayerTwo');
  await ctx.first.locator('#scenario').selectOption(scenario);
  await ctx.first.getByRole('button', { name: 'Start objective' }).click();
  await ctx.first.waitForFunction(() => JSON.parse(document.querySelector('#state').textContent).lifecycle === 'RUNNING');
  ctx.run = freshRun;
}

for (const room of rooms) {
  test(`H3-02 hunter finale works in separate desktop/mobile contexts in ${room}`, async t => {
    const { browser, base } = await openHarness(t);
    const ctx = await startTwoPlayerRun(browser, base, room, HUNTER, { width: 390, height: 844 });
    await stopAndReplay(ctx, base, HUNTER);
    await moveTo(ctx.first, 'PlayerOne', 'spine');
    await moveTo(ctx.second, 'PlayerTwo', 'mouth');

    await ctx.first.locator('#holdRole').selectOption('hunter-mirror');
    const mirror = ctx.first.locator('#hold');
    await mirror.scrollIntoViewIfNeeded();
    const box = await mirror.boundingBox();
    await ctx.first.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await ctx.first.mouse.down();
    await ctx.first.waitForFunction(() => JSON.parse(document.querySelector('#state').textContent).extra.visible === true);
    await ctx.second.waitForFunction(() => !document.querySelector('#tagHunter').disabled);

    await ctx.first.evaluate(() => window.dispatchEvent(new Event('blur')));
    await ctx.first.mouse.up();
    await ctx.first.waitForFunction(() => JSON.parse(document.querySelector('#state').textContent).extra.visible === false);
    await ctx.second.waitForFunction(() => document.querySelector('#tagHunter').disabled);
    assert.equal(await ctx.second.locator('#tagHunter').isHidden(), false, 'Tag action remains shown for the selected hunter objective');

    await ctx.first.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await ctx.first.mouse.down();
    await ctx.first.waitForFunction(() => JSON.parse(document.querySelector('#state').textContent).extra.visible === true);
    await ctx.second.waitForFunction(() => !document.querySelector('#tagHunter').disabled);
    for (let count = 1; count <= 3; count++) {
      await ctx.second.locator('#tagHunter').click();
      await ctx.second.waitForFunction(count => JSON.parse(document.querySelector('#state').textContent).progress >= count, count);
    }
    await ctx.first.waitForFunction(() => JSON.parse(document.querySelector('#state').textContent).lifecycle === 'COMPLETE');
    await ctx.first.mouse.up();
    assert.equal((await snapshot(ctx.second)).lifecycle, 'COMPLETE');
    assert.equal((await snapshot(ctx.second)).progress, 3);
    assert.deepEqual(ctx.errors.flat(), []);
    await ctx.firstContext.close();
    await ctx.secondContext.close();
  });

  test(`H8-03 flood finale seals, breaks, reseals and evacuates in ${room}`, async t => {
    const { browser, base } = await openHarness(t);
    const ctx = await startTwoPlayerRun(browser, base, room, FLOOD, { width: 390, height: 844 });
    const initial = await snapshot(ctx.first);
    const highRoom = initial.extra.highRoom;
    assert.ok(highRoom, 'Runtime must mark a high room');
    assert.ok(initial.extra.remainingMs > 170000 && initial.extra.remainingMs <= 180000, 'Two-player draft clock starts near 180 seconds');
    await moveTo(ctx.first, 'PlayerOne', highRoom);
    await ctx.first.locator('#holdRole').selectOption('flood-seal');
    const hold = ctx.first.locator('#hold');
    await hold.focus();
    await ctx.first.keyboard.down('Enter');
    await ctx.first.waitForFunction(() => JSON.parse(document.querySelector('#state').textContent).extra.sealHealth === 50, null, { timeout: 7000 });
    await ctx.first.keyboard.up('Enter');
    await ctx.first.waitForFunction(() => !JSON.parse(document.querySelector('#state').textContent).holds.includes('PlayerOne:flood-seal'));
    assert.equal((await snapshot(ctx.first)).lifecycle, 'RUNNING', 'Seal cannot win before every living player arrives');

    for (let rise = 1; rise <= 5; rise++) {
      await ctx.first.locator('#floodRise').click();
      await ctx.first.waitForFunction(rise => JSON.parse(document.querySelector('#state').textContent).extra.rises === rise, rise);
    }
    const broken = await snapshot(ctx.first);
    assert.equal(broken.extra.sealHealth, 0);
    await ctx.first.locator('#holdRole').selectOption('flood-seal');
    await hold.focus();
    await ctx.first.keyboard.down('Enter');
    await ctx.first.waitForFunction(() => JSON.parse(document.querySelector('#state').textContent).extra.sealHealth === 50, null, { timeout: 7000 });
    await ctx.first.keyboard.up('Enter');
    assert.equal((await snapshot(ctx.first)).lifecycle, 'RUNNING');

    await moveTo(ctx.second, 'PlayerTwo', highRoom);
    await ctx.first.waitForFunction(() => JSON.parse(document.querySelector('#state').textContent).lifecycle === 'COMPLETE');
    const final = await snapshot(ctx.second);
    assert.equal(final.lifecycle, 'COMPLETE');
    assert.equal(final.extra.sealHealth, 50);
    assert.equal(final.extra.arrived, 2);
    assert.equal(final.extra.required, 2);
    assert.deepEqual(ctx.errors.flat(), []);
    await ctx.firstContext.close();
    await ctx.secondContext.close();
  });
}
