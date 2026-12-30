'use strict';

// Solo practice mode in a real browser: every action is an on-screen button press.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('../test-playwright.cjs');
const { createSoloServer } = require('./solo.js');
const { createBot } = require('./solo-bot.js');

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function open(t, viewport) {
  const server = createSoloServer({ port: 0, tickMs: 50, seed: 11, roomId: 'minotaur-room-a' });
  await server.whenReady;
  t.after(() => server.close());
  const browser = await chromium.launch({ headless: true, executablePath: process.env.HAUNT_CHROMIUM_EXECUTABLE });
  t.after(() => browser.close());
  const context = await browser.newContext({ viewport, hasTouch: viewport.width < 500 });
  const outside = [];
  await context.route('**/*', (route) => {
    if (new URL(route.request().url()).hostname === '127.0.0.1') return route.continue();
    outside.push(route.request().url());
    return route.abort();
  });
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) problems.push(m.text()); });
  const seen = { snap: null };
  page.on('websocket', (ws) => ws.on('framereceived', ({ payload }) => {
    const data = JSON.parse(payload);
    if (data.type === 'snapshot') seen.snap = data;
  }));
  await page.goto(`http://127.0.0.1:${server.port}/`);
  return { page, seen, outside, problems, server };
}

// press what the scripted player would press; a button that vanished meanwhile is simply retried next turn
async function play({ page, seen }, options, ms) {
  const decide = createBot(options);
  const press = (selector) => page.click(selector, { timeout: 500 }).catch(() => {});
  let holding = null;
  const release = async () => { if (holding) { await page.mouse.up(); holding = null; } };
  const end = Date.now() + ms;
  while (!(await page.isVisible('#end'))) {
    assert.ok(Date.now() < end, `not finished: ${seen.snap && seen.snap.haunt.phase}, delivered ${seen.snap && seen.snap.haunt.tributesDelivered}`);
    await wait(60);
    const snap = seen.snap;
    if (!snap) continue;
    if (holding) {
      if (snap.you.channel) holding.seen = true;
      else if (holding.seen || Date.now() - holding.at > 1200) await release();
    }
    const action = decide(snap, Date.now());
    if (!action) continue;
    if (holding && action.type !== 'sidestep') continue; // stand your ground until it is laid
    await release(); // one pointer: let go to do anything else
    if (action.type === 'move') await press(`button[data-room="${action.toNodeId}"]`);
    else if (action.type === 'pickup') {
      const label = snap.offerings.find((o) => o.id === action.offeringId).label.replace(/\s*\(DEV[^)]*\)/, '').replace(/^DEV /, '').replace(/^offering/, 'Offering');
      await press(`#here button:text-is("Take ${label}")`);
    } else if (action.type === 'strike') await press(`#here button:text-is("Strike calf ${snap.haunt.strikeTargets.indexOf(action.targetId) + 1}")`);
    else if (action.type === 'deliver') {
      const button = page.locator('#hold');
      if (!(await button.isVisible())) continue;
      await button.scrollIntoViewIfNeeded();
      const box = await button.boundingBox();
      if (!box) continue;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      holding = { at: Date.now(), seen: false };
    } else await press({ drop: '#drop', start: '#start', sidestep: '#dodge', hitMinotaur: '#hit', pickThread: '#pickThread', layThread: '#layThread' }[action.type]);
  }
  await release();
  return page.textContent('#endTitle');
}

for (const [name, viewport] of [['phone width', { width: 390, height: 844 }], ['desktop', { width: 1280, height: 800 }]]) {
  test(`${name}: begin, lose, play again`, { timeout: 180_000 }, async (t) => {
    const game = await open(t, viewport);
    const { page } = game;
    assert.match(await page.textContent('#note'), /No camera, no AR/);
    await page.click('#enter');
    await page.waitForSelector('#game:visible');
    assert.equal(await play(game, { fight: false }, 120_000), 'The house kept you');
    await page.click('#again');
    await page.waitForSelector('#game:visible');
    for (let i = 0; i < 50 && game.seen.snap.haunt.phase !== 'PREP'; i += 1) await wait(100);
    assert.equal(game.seen.snap.haunt.phase, 'PREP');
    assert.equal(game.seen.snap.you.hp, 100);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'no sideways scroll');
    for (const box of await page.$$eval('#game button', (list) => list.filter((b) => b.offsetParent).map((b) => b.getBoundingClientRect().height))) assert.ok(box >= 44);
    await page.click('#stop');
    await page.waitForSelector('#resume:visible');
    await page.click('#resume');
    await page.waitForSelector('#stop:visible');
    assert.deepEqual(game.outside, []);
    assert.deepEqual(game.problems, []);
  });
}

test('phone width: one player wins using only on-screen buttons, then replays', { timeout: 900_000 }, async (t) => {
  const game = await open(t, { width: 390, height: 844 });
  const { page } = game;
  await page.click('#enter');
  await page.waitForSelector('#game:visible');
  const started = Date.now();
  const title = await play(game, {}, 800_000);
  assert.equal(title, 'You made it out', JSON.stringify(game.server.haunt.getLog().slice(-12)));
  t.diagnostic(`won through the page in ${Math.round((Date.now() - started) / 1000)} s: ${await page.textContent('#endText')}`);
  await page.click('#again');
  await page.waitForSelector('#game:visible');
  assert.deepEqual(game.outside, []);
  assert.deepEqual(game.problems, []);
});
