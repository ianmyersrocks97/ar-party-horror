// H07: what a browser on the Wi-Fi gets at "/". The LAN address is faked on the socket; everything stays loopback.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import express from 'express';
import { registerDesktopRoutes } from '../dist/desktop-routes.js';

async function open(t, { apk = true, activeRoom } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'haunt-lan-'));
  if (apk) {
    mkdirSync(join(root, 'builds', 'android'), { recursive: true });
    writeFileSync(join(root, 'builds', 'android', 'haunt-p3-v52.apk'), 'x');
  }
  const app = express();
  app.use((req, _res, next) => {
    if (req.headers['x-test-lan']) Object.defineProperty(req.socket, 'remoteAddress', { value: '192.168.0.9', configurable: true });
    next();
  });
  registerDesktopRoutes(app, {}, {}, () => '', undefined, root, undefined, activeRoom);
  const server = createServer(app).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.closeAllConnections(); server.close(); rmSync(root, { recursive: true, force: true }); });
  return (path, lan) => fetch(`http://127.0.0.1:${server.address().port}${path}`, {
    redirect: 'manual', headers: { connection: 'close', ...(lan ? { 'x-test-lan': '1' } : {}) },
  });
}

test('lobby endpoint gives the phase and the count, and no other field', async (t) => {
  let players = 0;
  const get = await open(t, { activeRoom: () => ({ phase: 'R1', players, roomPackage: { roomId: 'private-room', names: ['Private Name'] } }) });
  assert.deepEqual(await (await get('/api/unified/lobby', true)).json(), { phase: 'R1', players: 0 });
  players = 3;
  const body = await (await get('/api/unified/lobby', true)).text();
  assert.deepEqual(JSON.parse(body), { phase: 'R1', players: 3 });
  assert.doesNotMatch(body, /private/i);
});

test('a LAN visitor gets the landing page; this PC still goes to /host', async (t) => {
  const get = await open(t);
  const local = await get('/', false);
  assert.equal(local.status, 302);
  assert.equal(local.headers.get('location'), '/host');
  const lan = await get('/', true);
  assert.equal(lan.status, 200);
  assert.match(lan.headers.get('cache-control'), /no-store/);
  const html = await lan.text();
  assert.match(html, /href="\/downloads\/haunt-p3-v52\.apk"/);
  assert.doesNotMatch(html, /player\/|autoplay|https?:\/\//);
  assert.match(html, /prefers-reduced-motion/);
});

test('without an approved build on disk there is no download button', async (t) => {
  const get = await open(t, { apk: false });
  const html = await (await get('/', true)).text();
  assert.doesNotMatch(html, /href="\/downloads/);
});
