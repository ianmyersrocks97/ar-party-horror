'use strict';
// Chromium journeys for the haunt phone page (WIN overlay, LOSE overlay, reset, STOP mid-hold, STOP after reconnect).
// Browser results are simulator evidence only: ws transport is prototype-only and never a native Phase 1 pass.
// Each journey joins as the host (p1), then restores a haunt checkpoint built in-process with the scripted party,
// so the page renders a real mid-game state without playing the whole haunt in real time.

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('../test-playwright.cjs');
const { createDevServer } = require('./server');
const { H, makeGame, tick, walk, runUntil } = require('./haunt-harness.js');

const ROOM = 'minotaur-room-a';

// ---- checkpoints (clock-injected game, then moved onto the server's wall clock)
function quiet(cp) { // keep the Minotaur out of the journey: it is not what is under test
  for (const p of cp.players) cp.brain.ignored[p.id] = null;
  cp.real = cp.lastReal = Date.now();
  return cp;
}
function winCheckpoint() { // thread lay in progress: the server finishes it and the phones see COMPLETE
  const g = makeGame(ROOM, 11);
  runUntil(g, () => g.h.getSnapshot('p1').haunt.thread.layingMs > 0, 900000);
  assert.equal(g.h.getPhase(), 'R3');
  return quiet(g.h.checkpoint());
}
function loseCheckpoint() { // R1 with the whole party already down: the first server tick fails the haunt
  const g = makeGame(ROOM, 5);
  runUntil(g, () => g.h.getPhase() === 'R1', 60000);
  const cp = g.h.checkpoint();
  for (const id of g.ids) {
    const p = cp.players.find((x) => x.id === id); p.downed = true; p.hp = 0;
    cp.engine.players.find((x) => x.id === id).connected = false;
  }
  return quiet(cp);
}
function holdCheckpoint() { // R1, p1 carries off-01 at the tribute door, p2 and p3 witness there
  const g = makeGame(ROOM, 4);
  runUntil(g, () => g.h.getPhase() === 'R1', 60000);
  runUntil(g, () => g.h.engine._state.players.get('p1').carryingOfferingId === 'off-01', 1000);
  const graph = g.h.engine.getGraph();
  for (const id of g.ids) g.moveAt[id] = 0;
  for (let i = 0; i < 80; i += 1) { tick(g); for (const id of g.ids) walk(g, id, 'tribute-door', graph); }
  assert.ok(g.ids.every((id) => g.h.engine._state.players.get(id).nodeId === 'tribute-door'));
  return quiet(g.h.checkpoint());
}

// ---- page helpers (same style as browser-safety.test.js)
async function setup(t, makeCp) {
  const errors = [];
  const dev = createDevServer({ port: 0, tickMs: 50, haunt: { roomId: ROOM, seed: 1 } });
  const browser = await chromium.launch({ headless: true });
  t.after(async () => {
    await browser.close(); await dev.close();
    assert.deepEqual(errors, [], 'browser runtime errors');
  });
  const url = `http://127.0.0.1:${(await dev.whenReady).port}/`;
  const context = await browser.newContext({ viewport: { width: 400, height: 800 } });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(url);
  await page.locator('#name').fill('Host'); await page.locator('#connect').click();
  await waitSnap(page, (s) => !!s.you && s.you.id === 'p1');
  if (makeCp) dev.haunt.restore(makeCp());
  return { dev, browser, page, url, context };
}
async function waitSnap(page, predicate, arg) {
  const handle = await page.waitForFunction(({ source, arg }) => {
    const s = window.__testState.getSnapshot();
    return s && (0, eval)('(' + source + ')')(s, arg) ? s : false;
  }, { source: predicate.toString(), arg }, { timeout: 15000 });
  const value = await handle.jsonValue(); await handle.dispose(); return value;
}
const shown = (page, sel) => page.locator(sel).evaluate((el) => getComputedStyle(el).display !== 'none');

test('browser WIN: the COMPLETE overlay shows YOU WIN, then reset returns the page to a clean lobby', async (t) => {
  const { page, dev, browser, url } = await setup(t, winCheckpoint);
  await waitSnap(page, (s) => s.haunt && s.haunt.phase === 'COMPLETE');
  assert.equal(await shown(page, '#haunt-end'), true);
  assert.equal(await page.locator('#haunt-end').getAttribute('class'), 'win');
  assert.equal(await page.locator('#haunt-end-title').textContent(), 'YOU WIN');
  assert.match(await page.locator('#haunt-end-sub').textContent(), /tributes paid/);
  assert.equal(await page.locator('#h-tributes').textContent(), '0/10');

  // reset (Director side): the finished run is discarded; the overlay must not linger
  dev.haunt.reset();
  const s = await waitSnap(page, (x) => x.haunt && x.haunt.phase === 'LOBBY');
  assert.equal(s.haunt.tributesRemaining, 10);
  assert.equal(await shown(page, '#haunt-end'), false, 'overlay gone after reset');
  assert.equal(await page.locator('#haunt-end-title').textContent(), '');

  // a fresh phone can join the reset haunt and begin again
  const fresh = await (await browser.newContext({ viewport: { width: 400, height: 800 } })).newPage();
  await fresh.goto(url);
  await fresh.locator('#name').fill('Again'); await fresh.locator('#connect').click();
  await waitSnap(fresh, (x) => !!x.you && x.haunt.phase === 'LOBBY');
  await fresh.locator('#h-begin').click();
  await waitSnap(fresh, (x) => x.haunt.phase === 'PREP');
  assert.equal(await shown(fresh, '#haunt-end'), false);
});

test('browser LOSE: the FAILED overlay shows YOU LOSE and the downed notice; reset clears it', async (t) => {
  const { page, dev } = await setup(t, loseCheckpoint);
  await waitSnap(page, (s) => s.haunt && s.haunt.phase === 'FAILED');
  assert.equal(await shown(page, '#haunt-end'), true);
  assert.equal(await page.locator('#haunt-end').getAttribute('class'), 'lose');
  assert.equal(await page.locator('#haunt-end-title').textContent(), 'YOU LOSE');
  assert.match(await page.locator('#haunt-end-sub').textContent(), /The house kept you\. 0\/10 tributes paid\./);
  assert.match(await page.locator('#h-down').textContent(), /DOWN/);
  dev.haunt.reset();
  await waitSnap(page, (x) => x.haunt && x.haunt.phase === 'LOBBY');
  assert.equal(await shown(page, '#haunt-end'), false, 'overlay gone after reset');
});

test('browser STOP mid-hold cancels the real held delivery and stays latched, also after the page reconnects', async (t) => {
  const { page, dev } = await setup(t, holdCheckpoint);
  await waitSnap(page, (s) => s.haunt.phase === 'R1' && s.you.nodeId === 'tribute-door' && s.you.carryingOfferingId === 'off-01');
  await page.locator('#deliver').hover(); await page.mouse.down(); // a real, held press
  const held = await waitSnap(page, (s) => !!s.you.channel);
  assert.equal(await page.evaluate(() => window.__testState.getIsHolding()), true);
  // DOM STOP: a mouse-up would cancel the hold before STOP does
  await page.locator('#all-stop').evaluate((el) => el.click());
  const stopped = await waitSnap(page, (s) => s.stop.stopped && s.haunt.phase === 'STOPPED');
  assert.equal(stopped.you.channel, null, 'hold cancelled');
  assert.equal(stopped.stop.generation, held.stop.generation + 1);
  assert.equal(await page.evaluate(() => window.__testState.getIsHolding()), false);
  assert.equal(await page.locator('#deliver').isDisabled(), true);
  assert.equal(dev.engine._state.channels.size, 0);
  await page.mouse.up();
  // wall time passes: the 3 s hold must not complete behind the latch
  await page.waitForTimeout(3500); // snapshot time is frozen while stopped, so wait on the wall clock
  const later = await waitSnap(page, (s) => !!s.you);
  assert.equal(later.haunt.tributesDelivered, 0);
  assert.equal(later.haunt.phase, 'STOPPED');

  // reconnect: the page rejoins as the same player and the server re-latches STOP
  await page.reload();
  await page.locator('#connect').click(); // the stored rejoin secret wins the same player back
  const back = await waitSnap(page, (s) => !!s.you && s.you.id === 'p1' && s.stop.stopped);
  assert.equal(back.haunt.phase, 'STOPPED');
  assert.equal(await page.evaluate(() => window.__testState.getLocallyStopped()), true);
  assert.equal(await page.locator('#deliver').isDisabled(), true);
  assert.equal(await page.locator('#all-stop').isDisabled(), true);
  assert.equal(dev.engine._state.channels.size, 0);
});

test('browser debug strike button sends the validated strike command and the server applies 20', async (t) => {
  const { page, dev } = await setup(t, () => {
    const g = makeGame(ROOM, 11);
    // The script drives the same tick that enters R2. Leave the first strike to the phone.
    runUntil(g, () => g.h.getPhase() === 'R2', 900000, { noStrike: true });
    const cp = g.h.checkpoint();
    const here = cp.engine.players.find((p) => p.id === 'p1').nodeId;
    for (const id of Object.keys(cp.cnodes)) cp.cnodes[id] = here; // everything in reach
    return quiet(cp);
  });
  const initial = await waitSnap(page, (s) => s.haunt.phase === 'R2' && s.haunt.strikeTargets.length > 0);
  assert.ok(initial.haunt.creatures.every((c) => c.alive), 'no scripted kills before the click');
  const hits = () => dev.haunt.getTribute().events.filter((e) => e.type === 'tribute-creature-damaged');
  assert.equal(hits().length, 0);
  assert.match(await page.locator('#h-strike').textContent(), /browser debug adapter/);
  await page.locator('#h-strike').click();
  const s = await waitSnap(page, (x) => x.haunt.creatures.some((c) => !c.alive));
  const killed = s.haunt.creatures.filter((c) => !c.alive);
  assert.equal(killed.length, 1);
  assert.equal(hits().length, 1);
  assert.equal(hits()[0].creatureId, killed[0].id);
  assert.equal(hits()[0].amount, H.ATTACK_CONFIG.STRIKE_DAMAGE);
});
