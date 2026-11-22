'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { once } = require('node:events');
const WebSocket = require('../../host/node_modules/ws');
const { createSceneServer } = require('./server.cjs');

async function fixture(t) {
  const dev = createSceneServer({ port: 0 }); t.after(() => dev.close());
  const address = await dev.whenReady;
  assert.equal(address.address, '127.0.0.1'); assert.ok(address.port > 0);
  return { dev, port: address.port };
}
function get(port, target, method = 'GET') {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: target, method }, res => {
      const chunks = []; res.on('data', c => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks) }));
    }); req.on('error', reject); req.end();
  });
}
async function client(port, name) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}`), messages = [];
  ws.on('message', data => messages.push(JSON.parse(String(data))));
  await once(ws, 'open');
  const send = payload => ws.send(JSON.stringify(payload));
  send({ type: 'join', name });
  async function wait(predicate, from = 0) {
    const previous = messages.slice(from).find(predicate); if (previous) return previous;
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => { ws.off('message', listener); reject(new Error('bridge state timeout')); }, 6000);
      function listener(data) {
        const msg = JSON.parse(String(data));
        if (predicate(msg)) { clearTimeout(timeout); ws.off('message', listener); resolve(msg); }
      }
      ws.on('message', listener);
    });
  }
  await wait(m => m.type === 'joined');
  return { ws, send, wait, mark: () => messages.length };
}

test('controls are byte-identical and prepared GLB/license routes serve actual files', async t => {
  const { port } = await fixture(t);
  const control = await get(port, '/controls'); assert.equal(control.status, 200);
  assert.deepEqual(control.body, fs.readFileSync(path.resolve(__dirname, '../minotaur/public/index.html')));
  for (const file of ['assets/coin-pouch-be4dd8.glb', 'assets/cemetery-lantern-post-fed352.glb', 'vendor/three/build/three.module.js', 'licenses/line-art-MIT.txt']) {
    const response = await get(port, '/lab/' + file); assert.equal(response.status, 200);
    assert.deepEqual(response.body, fs.readFileSync(path.resolve(__dirname, '../asset-lab', file)));
  }
});

test('static allowlist rejects traversal, source disclosure and mutation methods', async t => {
  const { port } = await fixture(t);
  for (const target of ['/lab/%2e%2e/minotaur/engine.js', '/lab/%5c../engine.js']) assert.equal((await get(port, target)).status, 403);
  for (const target of ['/engine.js', '/server.cjs', '/lab/README.md', '/lab/%zz']) assert.ok([400, 404].includes((await get(port, target)).status));
  assert.equal((await get(port, '/', 'POST')).status, 405);
  assert.equal((await get(port, '/', 'HEAD')).body.length, 0);
});

test('bridge preserves authoritative held delivery and STOP with exactly two participants', async t => {
  const { dev, port } = await fixture(t);
  const a = await client(port, 'A'), b = await client(port, 'B');
  t.after(() => { a.ws.terminate(); b.ws.terminate(); });
  const send = (c, type, extra = {}) => c.send({ type, stopGeneration: 0, commandId: 'bridge-' + (++seq), ...extra });
  let seq = 0;
  let mark = a.mark(); send(a, 'pickup', { offeringId: 'off-01' });
  await a.wait(m => m.type === 'snapshot' && m.you.carryingOfferingId === 'off-01', mark);
  for (const c of [a, b]) for (const toNodeId of ['hall-fork', 'tribute-door']) {
    mark = c.mark(); send(c, 'move', { toNodeId });
    await c.wait(m => m.type === 'snapshot' && m.you.nodeId === toNodeId, mark);
  }
  assert.equal([...dev.backend.engine._state.players.values()].filter(p => p.connected).length, 2);
  mark = a.mark(); send(a, 'deliver', { offeringId: 'off-01', commandId: 'bridge-hold' });
  await a.wait(m => m.type === 'snapshot' && m.you.channel?.id === 'bridge-hold', mark);
  const heartbeat = setInterval(() => send(a, 'holdAck', { channelId: 'bridge-hold' }), 250);
  try {
    await a.wait(m => m.type === 'snapshot' && m.you.channel?.progress >= 1, mark);
    send(a, 'finishDelivery', { channelId: 'bridge-hold' });
    const done = await a.wait(m => m.type === 'snapshot' && m.round.deliveries === 1, mark);
    assert.equal(done.offerings.find(o => o.id === 'off-01').state, 'DELIVERED');
  } finally { clearInterval(heartbeat); }
  mark = a.mark(); send(b, 'allStop');
  const stopped = await a.wait(m => m.type === 'snapshot' && m.stop.stopped, mark);
  assert.equal(stopped.stop.generation, 1); assert.equal(stopped.creature.frozen, true);
  mark = a.mark(); a.ws.send('{bad');
  assert.equal((await a.wait(m => m.type === 'error', mark)).code, 'BAD_MESSAGE');
});

test('close terminates bridge sockets and both listeners and is idempotent', async t => {
  const { dev, port } = await fixture(t); const c = await client(port, 'cleanup');
  const closing = once(c.ws, 'close'); await dev.close(); await closing; await dev.close();
  assert.equal(dev.upstreamCount, 0); assert.equal(dev.server.listening, false);
  assert.equal(dev.backend.server.listening, false);
});
