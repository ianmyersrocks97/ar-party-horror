'use strict';

// Haunt rejoin identity (server.js) + phone haunt block (public/index.html at 390 px).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const WebSocket = require('../../host/node_modules/ws');
const { chromium } = require('D:/coach-live/node_modules/playwright');
const { createDevServer } = require('./server.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const hauntServer = (extra) => createDevServer(Object.assign({ port: 0, tickMs: 50, haunt: { roomId: 'minotaur-room-a', seed: 1 } }, extra));

function client(port, first) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}`);
    const c = { ws, msgs: [], closed: false };
    ws.on('message', (d) => c.msgs.push(JSON.parse(String(d))));
    ws.on('close', () => { c.closed = true; });
    ws.once('error', reject);
    ws.once('open', () => { ws.send(JSON.stringify(first)); resolve(c); });
    c.last = (type) => [...c.msgs].reverse().find((m) => m.type === type);
    c.until = async (pred, label) => { for (let i = 0; i < 150; i += 1) { const m = c.msgs.find(pred); if (m) return m; await sleep(20); } throw new Error(`timeout: ${label}`); };
    c.snap = async (pred, label) => { for (let i = 0; i < 150; i += 1) { const m = c.last('snapshot'); if (m && (!pred || pred(m))) return m; await sleep(20); } throw new Error(`timeout: ${label}`); };
    c.cmd = (type, extra) => ws.send(JSON.stringify(Object.assign({ type, commandId: `${type}-${Math.random()}`, stopGeneration: 0 }, extra)));
  });
}
const join = async (port, name) => { const c = await client(port, { type: 'join', name }); c.joined = await c.until((m) => m.type === 'joined', 'joined'); return c; };
const rejoin = (port, playerId, secret) => client(port, { type: 'rejoin', playerId, secret });

test('rejoin: a dropped phone gets the same player back mid-haunt (hp, position, connected)', async (t) => {
  const dev = hauntServer(); t.after(() => dev.close());
  const port = (await dev.whenReady).port;
  const a = await join(port, 'Ann'); const b = await join(port, 'Bob');
  assert.ok(/^[0-9a-f]{48}$/.test(a.joined.secret), 'secret issued at join');
  assert.notEqual(a.joined.secret, b.joined.secret);
  a.cmd('begin'); await a.snap((s) => s.haunt.phase === 'PREP', 'PREP');
  a.cmd('move', { toNodeId: 'hall-fork' });
  const before = await a.snap((s) => s.you.nodeId === 'hall-fork', 'moved');
  a.ws.terminate();
  const gone = await b.snap((s) => s.players.find((p) => p.id === a.joined.playerId).connected === false, 'a seen disconnected');
  assert.equal(gone.haunt.phase, 'PREP');
  const a2 = await rejoin(port, a.joined.playerId, a.joined.secret);
  const j2 = await a2.until((m) => m.type === 'joined', 'rejoined');
  assert.equal(j2.playerId, a.joined.playerId); assert.equal(j2.rejoined, true);
  const after = await a2.snap((s) => s.you && s.you.connected === true, 'connected again');
  assert.equal(after.you.id, a.joined.playerId);
  assert.equal(after.you.nodeId, before.you.nodeId, 'keeps position');
  assert.equal(after.you.hp, before.you.hp, 'keeps hp');
  assert.equal(after.haunt.host, a.joined.playerId, 'still the host');
  a2.cmd('move', { toNodeId: 'hall' }); // and can still play
  await a2.snap((s) => s.you.nodeId === 'hall', 'plays after rejoin');
  assert.equal(JSON.stringify(after).includes(a.joined.secret), false, 'secret never appears in a snapshot');
  for (const c of [a2, b]) c.ws.close();
});

test('rejoin: wrong, foreign, unknown and malformed secrets are refused and cannot take a player over', async (t) => {
  const dev = hauntServer(); t.after(() => dev.close());
  const port = (await dev.whenReady).port;
  const a = await join(port, 'Ann'); const b = await join(port, 'Bob');
  a.cmd('begin'); await a.snap((s) => s.haunt.phase === 'PREP', 'PREP');
  const tries = [
    [a.joined.playerId, 'f'.repeat(48)],                    // wrong secret
    [a.joined.playerId, b.joined.secret],                   // another player's secret
    ['p99', a.joined.secret],                               // unknown player
    [a.joined.playerId, a.joined.secret.slice(0, -1)],      // truncated
  ];
  for (const [id, secret] of tries) {
    const x = await rejoin(port, id, secret);
    const err = await x.until((m) => m.type === 'error', 'denied');
    assert.equal(err.code, 'REJOIN_DENIED');
    await sleep(50);
    assert.equal(x.msgs.some((m) => m.type === 'joined' || m.type === 'snapshot'), false, 'no identity or state leaked');
  }
  const bad = await client(port, { type: 'rejoin', playerId: a.joined.playerId });
  assert.equal((await bad.until((m) => m.type === 'error', 'schema')).code, 'REJOIN_DENIED');
  // the real owner was never disturbed
  assert.equal((await a.snap((s) => s.players.every((p) => p.connected), 'all connected')).you.id, a.joined.playerId);
  a.ws.close(); b.ws.close();
});

test('rejoin: a secret from another server run is refused; an expired one is refused', async (t) => {
  const d1 = hauntServer(); const p1 = (await d1.whenReady).port;
  const a = await join(p1, 'Ann');
  const d2 = hauntServer({ rejoinTtlMs: 150 }); t.after(() => d2.close());
  const p2 = (await d2.whenReady).port;
  const x = await rejoin(p2, a.joined.playerId, a.joined.secret);
  assert.equal((await x.until((m) => m.type === 'error', 'foreign')).code, 'REJOIN_DENIED');
  a.ws.close(); await d1.close();
  const c = await join(p2, 'Cy'); const c2 = await join(p2, 'Di');
  c.ws.terminate(); await sleep(400);
  const late = await rejoin(p2, c.joined.playerId, c.joined.secret);
  assert.equal((await late.until((m) => m.type === 'error', 'expired')).code, 'REJOIN_DENIED');
  c2.ws.close();
});

test('rejoin: a second live socket for the same player REPLACES the first; the old one is dead', async (t) => {
  const dev = hauntServer(); t.after(() => dev.close());
  const port = (await dev.whenReady).port;
  const a = await join(port, 'Ann'); const b = await join(port, 'Bob');
  const a2 = await rejoin(port, a.joined.playerId, a.joined.secret);
  await a2.until((m) => m.type === 'joined', 'second socket joined');
  await sleep(150);
  assert.equal(a.ws.readyState === WebSocket.CLOSED || a.ws.readyState === WebSocket.CLOSING, true, 'old socket was closed');
  // the old socket's close must not mark the live player disconnected
  const s = await b.snap((x) => x.players.find((p) => p.id === a.joined.playerId), 'players');
  assert.equal(s.players.find((p) => p.id === a.joined.playerId).connected, true);
  a.cmd('begin'); await sleep(100);
  assert.equal((await b.snap()).haunt.phase, 'LOBBY', 'old socket cannot act');
  a2.cmd('begin'); await b.snap((x) => x.haunt.phase === 'PREP', 'new socket acts');
  a2.ws.close(); b.ws.close();
});

test('plain (non-haunt) server issues no secret and refuses rejoin: reconnect stays a new participant', async (t) => {
  const dev = createDevServer({ port: 0, tickMs: 50 }); t.after(() => dev.close());
  const port = (await dev.whenReady).port;
  const a = await join(port, 'Ann');
  assert.equal('secret' in a.joined, false);
  const x = await rejoin(port, a.joined.playerId, 'a'.repeat(48));
  assert.equal((await x.until((m) => m.type === 'error', 'denied')).code, 'REJOIN_DENIED');
  a.ws.close();
});

// ---------------------------------------------------------------- phone page at 390 px (real Chromium)
test('phone page at 390 px: haunt block renders, rejoin survives a reload; plain mode hides it', async (t) => {
  const errors = [];
  const browser = await chromium.launch({ headless: true });
  const dev = hauntServer(); const plain = createDevServer({ port: 0, tickMs: 50 });
  t.after(async () => { await browser.close(); await dev.close(); await plain.close(); assert.deepEqual(errors, []); });
  const port = (await dev.whenReady).port; const plainPort = (await plain.whenReady).port;
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage(); page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`http://127.0.0.1:${port}/`);
  await page.locator('#name').fill('Ann'); await page.locator('#connect').click();
  await page.waitForFunction(() => window.__testState.getSnapshot() && window.__testState.getSnapshot().haunt);
  assert.equal(await page.locator('#h-phase').innerText(), 'Waiting in the lobby');
  await page.locator('#h-begin').click();
  await page.waitForFunction(() => document.getElementById('h-phase').textContent === 'Search the house');
  assert.equal(await page.locator('#h-tributes').innerText(), '10/10');
  assert.equal(await page.locator('#h-hp').innerText(), '100');
  assert.match(await page.locator('#h-thread').innerText(), /waiting at/);
  assert.equal(await page.locator('#h-fell-row').isVisible(), false, 'no fell countdown outside a fell');
  const box = await page.locator('#haunt').boundingBox();
  assert.ok(box.width <= 390 && box.x >= 0, 'haunt block fits 390 px');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= 390), 'no horizontal scroll');
  assert.ok(await page.evaluate(() => parseFloat(getComputedStyle(document.getElementById('h-phase')).fontSize) >= 20), 'large text');
  const id = await page.evaluate(() => window.__testState.getPlayerId());
  await page.reload(); // phone dropped: same browser keeps the secret
  await page.locator('#connect').click();
  await page.waitForFunction((pid) => { const s = window.__testState.getSnapshot(); return s && s.you && s.you.id === pid; }, id);
  assert.equal(await page.evaluate(() => window.__testState.getLocallyStopped()), false);
  // plain mode: block hidden, old behaviour
  const p2 = await ctx.newPage(); p2.on('pageerror', (e) => errors.push(e.message));
  await p2.goto(`http://127.0.0.1:${plainPort}/`);
  await p2.locator('#connect').click();
  await p2.waitForFunction(() => window.__testState.getSnapshot());
  assert.equal(await p2.locator('#haunt').isVisible(), false);
});
