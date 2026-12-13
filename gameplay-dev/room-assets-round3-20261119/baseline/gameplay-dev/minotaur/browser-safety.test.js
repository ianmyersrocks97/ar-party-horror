'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('D:/coach-live/node_modules/playwright');
const { createDevServer } = require('./server');

// Fault injection routes real WebSocket frames in the test harness.
async function routedPage(context, url, errors) {
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  const gate = { sent: [], dropped: [], incoming: [], dropOut: () => false, dropIn: false };
  await page.routeWebSocket('**', ws => {
    const server = ws.connectToServer();
    gate.client = ws; gate.server = server;
    ws.onMessage(raw => {
      const msg = JSON.parse(String(raw)); gate.sent.push(msg);
      if (gate.dropOut(msg)) gate.dropped.push(msg); else server.send(raw);
    });
    server.onMessage(raw => {
      gate.incoming.push(JSON.parse(String(raw)));
      if (!gate.dropIn) ws.send(raw);
    });
  });
  await page.goto(url);
  return { page, gate };
}

async function setup(t, viewport = { width: 1000, height: 800 }) {
  const errors = [];
  const dev = createDevServer({ port: 0, tickMs: 50 });
  const browser = await chromium.launch({ headless: true });
  t.after(async () => {
    await browser.close(); await dev.close();
    assert.deepEqual(errors, [], 'browser runtime errors');
  });
  const url = `http://127.0.0.1:${(await dev.whenReady).port}/`;
  const a = await routedPage(await browser.newContext({ viewport }), url, errors);
  const b = await routedPage(await browser.newContext({ viewport }), url, errors);
  await join(a.page, 'Alice'); await join(b.page, 'Bob');
  return { dev, a, b };
}

async function snap(page) { return page.evaluate(() => window.__testState.getSnapshot()); }
async function waitSnap(page, predicate, arg) {
  const handle = await page.waitForFunction(({ source, arg }) => {
    const s = window.__testState.getSnapshot();
    return s && (0, eval)('(' + source + ')')(s, arg) ? s : false;
  }, { source: predicate.toString(), arg }, { timeout: 8000 });
  const value = await handle.jsonValue(); await handle.dispose(); return value;
}
async function join(page, name) {
  await page.locator('#name').fill(name); await page.locator('#connect').click();
  // STOP immediately replaces the transient 'connected' status after join.
  return waitSnap(page, s => !!s.you && s.you.nodeId === 'hall');
}
async function move(page, nodeId) {
  await page.locator(`[data-node-id="${nodeId}"]`).click();
  return waitSnap(page, (s, id) => s.you.nodeId === id, nodeId);
}
async function pickup(page, id) {
  await page.locator(`[data-offering-id="${id}"]`).click();
  return waitSnap(page, (s, id) => s.you.carryingOfferingId === id, id);
}
async function arm(a, b) {
  await pickup(a.page, 'off-01');
  for (const p of [a.page, b.page]) { await move(p, 'hall-fork'); await move(p, 'tribute-door'); }
}
async function press(page, input = 'pointer') {
  if (input === 'pointer') { await page.locator('#deliver').hover(); await page.mouse.down(); }
  else { await page.locator('#deliver').focus(); await page.keyboard.down(input); }
  return waitSnap(page, s => !!s.you.channel);
}
async function release(page, input = 'pointer') {
  if (input === 'pointer') await page.mouse.up(); else await page.keyboard.up(input);
  return waitSnap(page, s => !s.you.channel);
}
async function assertRetained(page) {
  const s = await waitSnap(page, s => !s.you.channel);
  assert.equal(s.round.deliveries, 0);
  assert.equal(s.offerings.find(o => o.id === 'off-01').state, 'CARRIED');
  assert.equal(await page.evaluate(() => window.__testState.getIsHolding()), false);
}
async function assertDisabled(page) {
  assert.equal(await page.evaluate(() => window.__testState.getLocallyStopped()), true);
  assert.equal(await page.locator('#deliver').isDisabled(), true);
  assert.equal(await page.locator('#all-stop').isDisabled(), true);
  assert.equal(await page.locator('#nodes button:enabled, #pickups button:enabled').count(), 0);
}

for (const input of ['pointer', 'Enter', 'Space']) {
  test(`${input}: real press, early release, immediate retry and held completion`, async t => {
    const { a, b, dev } = await setup(t); await arm(a, b);
    const first = await press(a.page, input);
    assert.equal(await a.page.locator('#deliver').isEnabled(), true);
    if (input !== 'pointer') {
      await a.page.keyboard.down(input);
      assert.equal(await a.page.locator('#deliver').evaluate(el => el === document.activeElement), true);
    }
    await waitSnap(a.page, s => s.you.channel?.leaseExpiresAt > s.you.channel?.startedAt + 1000);
    await release(a.page, input); await assertRetained(a.page);
    const retry = await press(a.page, input);
    assert.notEqual(retry.you.channel.id, first.you.channel.id);
    const done = await waitSnap(a.page, s => s.round.deliveries === 1);
    assert.equal(done.offerings.find(o => o.id === 'off-01').state, 'DELIVERED');
    await release(a.page, input);
    assert.equal(dev.engine.getEvents(0).filter(e => e.type === 'channel-started').length, 2);
  });
}

for (const event of ['button-blur', 'window-blur', 'hidden', 'pointercancel', 'lostpointercapture']) {
  test(`${event}: cancels the actual held channel without consumption`, async t => {
    const { a, b } = await setup(t); await arm(a, b); await press(a.page);
    if (event === 'button-blur') await a.page.locator('#name').focus();
    // Playwright cannot originate OS focus loss, hidden, or pointercancel.
    if (event === 'window-blur') await a.page.evaluate(() => window.dispatchEvent(new Event('blur')));
    if (event === 'hidden') await a.page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, value: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    if (event === 'pointercancel') await a.page.locator('#deliver').dispatchEvent('pointercancel');
    if (event === 'lostpointercapture') await a.page.locator('#deliver').evaluate(el => el.releasePointerCapture(1));
    await assertRetained(a.page); await a.page.mouse.up();
  });
}

test('local STOP during a hold disables before its command and responses arrive', async t => {
  const { a, b } = await setup(t); await arm(a, b); const active = await press(a.page);
  a.gate.dropIn = true; a.gate.dropOut = () => true;
  // One DOM turn proves the latch precedes acknowledgement. The mouse hold
  // was real; DOM STOP avoids a mouse-up cancelling the hold before STOP.
  await a.page.locator('#all-stop').evaluate(el => el.click());
  await assertDisabled(a.page);
  assert.equal(await a.page.evaluate(() => window.__testState.getIsHolding()), false);
  const later = await waitSnap(b.page, (s, at) => s.at > at + 3100, active.at);
  assert.equal(later.round.deliveries, 0);
  assert.ok(a.gate.dropped.some(m => m.type === 'allStop'));
  a.gate.server.send(JSON.stringify(a.gate.dropped.find(m => m.type === 'allStop')));
  await waitSnap(b.page, s => s.stop.stopped);
  a.gate.dropIn = false;
  await waitSnap(a.page, s => s.stop.stopped); await assertDisabled(a.page);
});

test('peer STOP freezes the hold; injected stale running snapshot cannot unlatch either client', async t => {
  const { a, b } = await setup(t); await arm(a, b); const running = await press(a.page);
  await b.page.locator('#all-stop').click();
  const stopped = await waitSnap(a.page, s => s.stop.stopped);
  await assertDisabled(a.page); await assertDisabled(b.page);
  a.gate.dropIn = true; a.gate.client.send(JSON.stringify(running));
  await waitSnap(a.page, s => !s.stop.stopped);
  await assertDisabled(a.page);
  const later = await waitSnap(b.page, (s, at) => s.at >= at + 3100, stopped.at);
  assert.equal(later.round.deliveries, 0); assert.deepEqual(later.creature, stopped.creature);
});

test('reload joins with a new identity and cannot escape authoritative STOP', async t => {
  const { a, b } = await setup(t); const oldId = (await snap(a.page)).you.id;
  await b.page.locator('#all-stop').click(); await waitSnap(a.page, s => s.stop.stopped);
  await a.page.reload(); const joined = await join(a.page, 'Alice-again');
  assert.notEqual(joined.you.id, oldId); assert.equal(joined.stop.stopped, true);
  await assertDisabled(a.page);
  const before = a.gate.incoming.length;
  a.gate.server.send(JSON.stringify({ type: 'move', commandId: 'fresh-after-stop', stopGeneration: joined.stop.generation, toNodeId: 'hall-fork' }));
  await waitSnap(a.page, (s, at) => s.at > at + 100, joined.at);
  assert.ok(a.gate.incoming.slice(before).some(m => m.type === 'error' && m.code === 'STOPPED'));
  assert.equal((await snap(a.page)).you.nodeId, 'hall');
});

test('same-page disconnect/reconnect preserves local STOP latch', async t => {
  const { a } = await setup(t); const old = (await snap(a.page)).you.id;
  await a.gate.client.close();
  await a.page.waitForFunction(() => document.getElementById('status').textContent === 'disconnected');
  await assertDisabled(a.page); await a.page.locator('#connect').click();
  await waitSnap(a.page, (s, id) => s.you.id !== id, old); await assertDisabled(a.page);
});

for (const fault of ['no-heartbeats', 'withheld-final']) {
  test(`${fault}: dropped frames cannot consume and late final cannot revive`, async t => {
    const { a, b } = await setup(t); await arm(a, b);
    a.gate.dropOut = fault === 'no-heartbeats'
      ? m => m.type === 'holdAck' || m.type === 'finishDelivery' : m => m.type === 'finishDelivery';
    const active = await press(a.page);
    const end = fault === 'no-heartbeats' ? active.at + 1200 : active.you.channel.completeAt + 1100;
    await waitSnap(b.page, (s, at) => s.at > at, end); await assertRetained(a.page);
    assert.ok(a.gate.dropped.some(m => m.type === (fault === 'no-heartbeats' ? 'holdAck' : 'finishDelivery')));
    const old = a.gate.dropped.find(m => m.type === 'finishDelivery') || {
      type: 'finishDelivery', commandId: 'late-final', channelId: active.you.channel.id, stopGeneration: 0,
    };
    a.gate.server.send(JSON.stringify(old));
    await waitSnap(b.page, (s, at) => s.at > at + 100, end);
    assert.equal((await snap(b.page)).round.deliveries, 0);
  });
}

test('stale channel traffic cannot cancel or renew the retry', async t => {
  const { a, b, dev } = await setup(t); await arm(a, b); const old = await press(a.page);
  await release(a.page); const current = await press(a.page);
  for (const type of ['holdAck', 'cancel', 'finishDelivery']) a.gate.server.send(JSON.stringify({
    type, commandId: `stale-${type}`, channelId: old.you.channel.id, stopGeneration: 0,
  }));
  await waitSnap(b.page, (s, at) => s.at > at + 100, current.at);
  assert.equal(a.gate.incoming.filter(m => m.type === 'error' && m.code === 'STALE_CHANNEL').length, 3);
  assert.equal(dev.engine._state.channels.get(current.you.id).id, current.you.channel.id);
  await a.page.mouse.up();
});

test('two distinct real held deliveries reach R1_COMPLETE on both clients', async t => {
  const { a, b } = await setup(t); await arm(a, b); await press(a.page);
  await waitSnap(a.page, s => s.round.deliveries === 1); await release(a.page);
  await move(a.page, 'hall-fork'); await move(a.page, 'hall'); await pickup(a.page, 'off-02');
  await move(a.page, 'hall-fork'); await move(a.page, 'tribute-door'); await press(a.page);
  for (const p of [a.page, b.page]) {
    const done = await waitSnap(p, s => s.round.state === 'R1_COMPLETE');
    assert.equal(done.round.deliveries, 2);
    for (const id of ['off-01', 'off-02']) assert.equal(done.offerings.find(o => o.id === id).state, 'DELIVERED');
  }
  await a.page.mouse.up();
});

test('390px emulated viewport operates STOP and keyboard hold controls', async t => {
  const { a, b } = await setup(t, { width: 390, height: 844 }); await arm(a, b);
  await press(a.page, 'Space'); await release(a.page, 'Space'); await assertRetained(a.page);
  await a.page.locator('#all-stop').click(); await waitSnap(a.page, s => s.stop.stopped); await assertDisabled(a.page);
});
