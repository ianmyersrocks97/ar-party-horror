'use strict';

// Solo practice mode (solo.js): real loopback WebSocket, public commands only.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const WebSocket = require('../../host/node_modules/ws');
const { createSoloServer } = require('./solo.js');
const { createDevServer } = require('./server.js');
const { createBot } = require('./solo-bot.js');

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function solo(t, options) {
  const server = createSoloServer({ port: 0, tickMs: 50, seed: 11, roomId: 'minotaur-room-a', ...options });
  await server.whenReady;
  t.after(() => server.close());
  return server;
}

function connect(port, options = {}) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}`, options);
  const client = { ws, snap: null, errors: [], n: 0, closed: null };
  ws.on('message', (data) => {
    const m = JSON.parse(data);
    if (m.type === 'snapshot') client.snap = m;
    if (m.type === 'error') client.errors.push(m.code);
  });
  ws.on('close', (code) => { client.closed = code; });
  client.send = (type, extra) => {
    client.n += 1;
    const commandId = `t-${client.n}`;
    ws.send(JSON.stringify({ type, commandId, stopGeneration: client.snap.stop.generation, ...extra }));
    return commandId;
  };
  return new Promise((resolve, reject) => {
    ws.on('open', () => { ws.send(JSON.stringify({ type: 'join', name: 'You' })); resolve(client); });
    ws.on('error', reject);
    ws.on('unexpected-response', (_req, res) => reject(new Error(`HTTP ${res.statusCode}`)));
  });
}
const until = async (pred, ms = 3000) => {
  const end = Date.now() + ms;
  while (!pred()) { assert.ok(Date.now() < end, 'timed out'); await wait(20); }
};

// play until COMPLETE or FAILED; a hold is acknowledged and finished the way the page does it
async function play(client, options, ms) {
  const decide = createBot(options);
  let hold = null;
  const end = Date.now() + ms;
  await until(() => client.snap);
  client.send('begin');
  for (;;) {
    await wait(60);
    const snap = client.snap;
    const phase = snap.haunt.phase;
    if (phase === 'COMPLETE' || phase === 'FAILED') return phase;
    assert.ok(Date.now() < end, `still ${phase} after ${ms} ms, delivered ${snap.haunt.tributesDelivered}`);
    const channel = snap.you.channel;
    if (hold && channel && channel.id === hold.id) {
      hold.seen = true;
      if (channel.progress >= 1) { client.send('finishDelivery', { channelId: hold.id }); hold = null; }
      else if (Date.now() - hold.ack > 400) { hold.ack = Date.now(); client.send('holdAck', { channelId: hold.id }); }
    } else if (hold && (hold.seen || Date.now() - hold.ack > 1000)) hold = null;
    if (hold) {
      const action = decide(snap, Date.now());
      if (action && action.type === 'sidestep') client.send('sidestep');
      continue;
    }
    const action = decide(snap, Date.now());
    if (!action) continue;
    const { type, ...extra } = action;
    const id = client.send(type, extra);
    if (type === 'deliver') hold = { id, ack: Date.now(), seen: false };
  }
}

test('drop: only in PREP while carrying, releases the offering where the player stands', async (t) => {
  const server = await solo(t);
  const c = await connect(server.port);
  await until(() => c.snap);
  c.send('drop');
  await until(() => c.errors.includes('CANNOT_DROP'));
  c.send('begin');
  await until(() => c.snap.haunt.phase === 'PREP');
  c.send('drop');
  await until(() => c.errors.length === 2);
  c.send('pickup', { offeringId: 'off-01' });
  await until(() => c.snap.you.carryingOfferingId === 'off-01');
  c.send('drop', { extra: 1 });
  await until(() => c.errors.includes('BAD_COMMAND'));
  c.send('drop');
  await until(() => c.snap.you.carryingOfferingId === null);
  assert.equal(c.snap.offerings.find((o) => o.id === 'off-01').nodeId, 'hall');
  assert.equal(c.snap.you.connected, true);
  assert.equal(c.snap.haunt.prep.found, 1);
  assert.ok(!JSON.stringify(c.snap).includes('falseIds'));
});

test('drop does not exist outside solo mode', async (t) => {
  const dev = createDevServer({ port: 0, tickMs: 50, haunt: { roomId: 'minotaur-room-a', seed: 1 } });
  await dev.whenReady;
  t.after(() => dev.close());
  const c = await connect(dev.port);
  await until(() => c.snap);
  c.send('drop');
  await until(() => c.errors.includes('BAD_COMMAND'));
});

test('one seat, this PC only: second player, foreign Origin and foreign Host are refused', async (t) => {
  const server = await solo(t);
  assert.equal(server.server.address().address, '127.0.0.1');
  const first = await connect(server.port, { origin: `http://127.0.0.1:${server.port}` });
  await until(() => first.snap);
  const second = await connect(server.port);
  await until(() => second.closed === 1013);
  assert.equal(second.snap, null);
  await assert.rejects(connect(server.port, { origin: 'http://evil.example' }));
  await assert.rejects(connect(server.port, { origin: 'null' }));
  await assert.rejects(connect(server.port, { headers: { host: 'evil.example' } }));
  const poll = `http://127.0.0.1:${server.port}/socket.io/?EIO=4&transport=polling`;
  assert.equal((await fetch(poll)).status, 200);
  assert.equal((await fetch(poll, { headers: { origin: 'http://evil.example' } })).status, 403);
  const page = await fetch(`http://localhost:${server.port}/`);
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-security-policy'), /default-src 'none'/);
});

test('HOST=0.0.0.0 in the environment still binds loopback', async () => {
  const { spawn } = require('node:child_process');
  const child = spawn(process.execPath, ['-e', `const s=require('./solo.js').createSoloServer({port:0});s.whenReady.then(async(a)=>{console.log(a.address);await s.close();process.exit(0)})`],
    { cwd: __dirname, env: { ...process.env, HOST: '0.0.0.0' } });
  let out = '';
  child.stdout.on('data', (d) => { out += d; });
  await new Promise((resolve) => child.on('exit', resolve));
  assert.equal(out.trim(), '127.0.0.1');
});

test('the page needs nothing from the network', () => {
  assert.doesNotMatch(fs.readFileSync(path.join(__dirname, 'public', 'solo.html'), 'utf8'), /https?:\/\/|<script src|<link /);
});

test('lose by standing still, then replay from a clean lobby', { timeout: 120_000 }, async (t) => {
  const server = await solo(t);
  const first = await connect(server.port);
  assert.equal(await play(first, { fight: false }, 90_000), 'FAILED');
  first.ws.close();
  await wait(300);
  const again = await connect(server.port);
  await until(() => again.snap);
  assert.equal(again.snap.haunt.phase, 'LOBBY');
  assert.equal(again.snap.you.hp, 100);
  assert.equal(again.snap.you.carryingOfferingId, null);
});

test('one player can win with commands alone', { timeout: 600_000 }, async (t) => {
  const server = await solo(t);
  const c = await connect(server.port);
  const started = Date.now();
  const end = await play(c, {}, 560_000);
  assert.equal(end, 'COMPLETE', server.haunt.getLog().filter((e) => /damage|failed|fell|delivered|wave|phase|breather|thread/.test(e.type)).map((e) => [Math.round(e.t / 1000), e.phase, e.type, e.hp, e.source].join(':')).join(' '));
  assert.equal(c.snap.haunt.tributesDelivered, 10);
  t.diagnostic(`won in ${Math.round((Date.now() - started) / 1000)} s`);
});
