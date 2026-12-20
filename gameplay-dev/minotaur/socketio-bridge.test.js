'use strict';

// P2D: native transport bridge. A Socket.IO client (the Unity contract, A2) and a ws browser client
// play the SAME authoritative haunt. Raw Engine.IO v4 framing so no extra dependency is needed.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const WebSocket = require('../../host/node_modules/ws');
const { createDevServer } = require('./server.js');
const { ATTACK_CONFIG, BREATHER_MS } = require('./haunt.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const hauntServer = () => createDevServer({ port: 0, tickMs: 50, haunt: { roomId: 'minotaur-room-a', seed: 1 } });

function helpers(c) {
  c.last = (type) => [...c.msgs].reverse().find((m) => m.type === type);
  c.until = async (pred, label) => { for (let i = 0; i < 150; i += 1) { const m = c.msgs.find(pred); if (m) return m; await sleep(20); } throw new Error(`timeout: ${label}`); };
  c.snap = async (pred, label) => { for (let i = 0; i < 150; i += 1) { const m = c.last('snapshot'); if (m && (!pred || pred(m))) return m; await sleep(20); } throw new Error(`timeout: ${label}`); };
  c.cmd = (type, extra, commandId) => c.frame(Object.assign({ type, commandId: commandId || `${type}-${Math.random()}`, stopGeneration: 0 }, extra));
  return c;
}

function browserClient(port, first) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}`);
    const c = helpers({ ws, msgs: [], frame: (o) => ws.send(JSON.stringify(o)), close: () => ws.close() });
    ws.on('message', (d) => c.msgs.push(JSON.parse(String(d))));
    ws.once('error', reject);
    ws.once('open', () => { c.frame(first); resolve(c); });
  });
}

// Minimal Socket.IO v4 client: EIO open "0", connect "40", event "42[...]", ping "2" -> pong "3".
function nativeClient(port, first) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/socket.io/?EIO=4&transport=websocket`);
    const c = helpers({ ws, msgs: [], closed: false, frame: (o) => ws.send('42' + JSON.stringify(['frame', JSON.stringify(o)])), close: () => ws.close() });
    ws.on('message', (d) => {
      const s = String(d);
      if (s === '2') return ws.send('3');
      if (s.startsWith('0')) return ws.send('40');
      if (s.startsWith('40')) { c.frame(first); return resolve(c); }
      if (s.startsWith('42')) { const [event, payload] = JSON.parse(s.slice(2)); if (event === 'frame') c.msgs.push(JSON.parse(payload)); }
    });
    ws.on('close', () => { c.closed = true; });
    ws.once('error', reject);
  });
}

const joined = async (c) => { c.joined = await c.until((m) => m.type === 'joined', 'joined'); return c; };

test('bridge: native Socket.IO and browser ws players share one authoritative haunt', async (t) => {
  const dev = hauntServer(); t.after(() => dev.close());
  const port = (await dev.whenReady).port;
  const web = await joined(await browserClient(port, { type: 'join', name: 'Web' }));
  const nat = await joined(await nativeClient(port, { type: 'join', name: 'Pixel' }));
  assert.ok(/^[0-9a-f]{48}$/.test(nat.joined.secret), 'native gets a rejoin secret');
  web.cmd('begin');
  await nat.snap((s) => s.haunt.phase === 'PREP', 'native sees PREP started by browser host');
  nat.cmd('move', { toNodeId: 'hall-fork' });
  const seen = await web.snap((s) => s.players.find((p) => p.id === nat.joined.playerId).nodeId === 'hall-fork', 'browser sees native move');
  assert.equal(JSON.stringify(seen).includes(nat.joined.secret), false, 'native secret never reaches other players');
  assert.equal(JSON.stringify(await nat.snap()).includes(web.joined.secret), false, 'browser secret never reaches native');
  web.close(); nat.close();
});

test('bridge: server validates native commands; duplicates replay instead of applying twice', async (t) => {
  const dev = hauntServer(); t.after(() => dev.close());
  const port = (await dev.whenReady).port;
  const nat = await joined(await nativeClient(port, { type: 'join', name: 'Pixel' }));
  nat.frame({ type: 'move', toNodeId: 'hall-fork' }); // missing commandId/stopGeneration
  assert.equal((await nat.until((m) => m.type === 'error', 'schema')).code, 'BAD_COMMAND');
  nat.cmd('begin');
  await nat.snap((s) => s.haunt.phase === 'PREP', 'PREP');
  nat.cmd('move', { toNodeId: 'hall-fork' }, 'dup-1');
  await nat.snap((s) => s.you.nodeId === 'hall-fork', 'moved');
  nat.cmd('move', { toNodeId: 'hall-fork' }, 'dup-1');
  assert.equal((await nat.until((m) => m.type === 'command-replayed', 'replayed')).commandId, 'dup-1');
  nat.cmd('pickup', { offeringId: 'no-such-offering' });
  const err = await nat.until((m) => m.type === 'error' && m.code !== 'BAD_COMMAND', 'pickup refused');
  assert.ok(err.code, 'invalid pickup refused by server');
  nat.close();
});

test('bridge: legacy Minotaur hits use server damage on both transports and retain range and phase gates', async (t) => {
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  // Disable periodic snapshots so each valid command produces exactly one refresh per seat.
  const dev = createDevServer({ port: 0, tickMs: 3_600_000, haunt: { roomId: 'minotaur-room-a', seed: 11 } });
  t.after(() => dev.close());
  const { port } = await dev.whenReady;
  const host = await joined(await nativeClient(port, { type: 'join', name: 'Phone' }));
  const web = await joined(await browserClient(port, { type: 'join', name: 'Browser' }));
  const scout = await joined(await browserClient(port, { type: 'join', name: 'Scout' }));
  const party = [host, web, scout];
  await Promise.all(party.map((p) => p.snap((s) => s.players.length === 3, 'party joined')));
  let seq = 0;
  async function command(actor, type, fields = {}, expected = 'snapshot') {
    const starts = party.map((p) => p.msgs.length);
    const index = party.indexOf(actor);
    actor.cmd(type, fields, 'test-' + (++seq));
    const reply = await actor.until((_, i) => i >= starts[index], type);
    assert.equal(reply.code ?? reply.type, expected, type + ' ' + JSON.stringify(reply.code ?? reply.type));
    if (expected === 'BAD_COMMAND') return;
    await Promise.all(party.map((p, i) => p.until((m, j) => j >= starts[i] && m.type === 'snapshot', type)));
    return actor.last('snapshot');
  }
  const move = (actor, toNodeId) => command(actor, 'move', { toNodeId });
  const hit = (actor, amount, expected) => command(actor, 'hitMinotaur', { amount }, expected);
  await command(host, 'begin');
  await command(host, 'pickup', { offeringId: 'off-01' });
  await command(web, 'pickup', { offeringId: 'off-02' });
  await move(scout, 'hall-fork');
  await command(scout, 'pickup', { offeringId: 'off-03' });
  await command(host, 'start');
  await hit(host, 200, 'WRONG_PHASE');

  // Deliver the two true offerings with each carrier witnessing the other.
  for (const actor of [host, web]) {
    await move(actor, 'hall-fork');
    await move(actor, 'tribute-door');
  }
  for (const actor of [host, web]) {
    await command(actor, 'deliver', { offeringId: actor.last('snapshot').you.carryingOfferingId });
  }
  for (let elapsed = 500; elapsed <= 3_000; elapsed += 500) {
    now += 500;
    for (const actor of [host, web]) {
      const channelId = actor.last('snapshot').you.channel.id;
      await command(actor, elapsed === 3_000 ? 'finishDelivery' : 'holdAck', { channelId });
    }
  }
  assert.equal(host.last('snapshot').haunt.phase, 'BREATHER_1');
  await move(scout, 'hall');
  now += BREATHER_MS;
  const active = await move(scout, 'corner-a');
  assert.equal(active.haunt.phase, 'R2');
  await hit(scout, 200, 'OUT_OF_RANGE');
  for (const invalid of [undefined, null, '20', 0, 201, 1.5]) await hit(host, invalid, 'BAD_COMMAND');
  await command(web, 'hitMinotaur', { amount: 20, targetId: 'other' }, 'BAD_COMMAND');
  await command(host, 'hitMinotaur', { amount: 200, stopGeneration: 1 }, 'STALE_GENERATION');
  await command(host, 'trackingState', { state: 'lost' });
  await hit(host, 200, 'TRACKING_LOST');
  await command(host, 'trackingState', { state: 'tracking' });
  const damage = () => dev.haunt.getLog().filter((e) => e.type === 'minotaur-hit').map((e) => e.amount);
  assert.deepEqual(damage(), []);
  await command(host, 'hitMinotaur', { amount: 200, commandId: 'native-hit' });
  await command(host, 'hitMinotaur', { amount: 1, commandId: 'native-hit' }, 'command-replayed');
  assert.deepEqual(damage(), [20]);
  await hit(web, 1);
  assert.deepEqual(damage(), [20, 20]);
  assert.ok(!(dev.haunt.getTribute().minotaurStunnedUntil > active.at));
  await hit(host, 20);
  assert.deepEqual(damage(), Array(3).fill(ATTACK_CONFIG.STRIKE_DAMAGE));
  assert.ok(dev.haunt.getTribute().minotaurStunnedUntil > active.at);
});

test('bridge: native drop + Socket.IO rejoin keeps identity and position', async (t) => {
  const dev = hauntServer(); t.after(() => dev.close());
  const port = (await dev.whenReady).port;
  const web = await joined(await browserClient(port, { type: 'join', name: 'Web' }));
  const nat = await joined(await nativeClient(port, { type: 'join', name: 'Pixel' }));
  web.cmd('begin'); await nat.snap((s) => s.haunt.phase === 'PREP', 'PREP');
  nat.cmd('move', { toNodeId: 'hall-fork' }); await nat.snap((s) => s.you.nodeId === 'hall-fork', 'moved');
  nat.ws.terminate();
  await web.snap((s) => s.players.find((p) => p.id === nat.joined.playerId).connected === false, 'drop seen');
  const back = await nativeClient(port, { type: 'rejoin', playerId: nat.joined.playerId, secret: nat.joined.secret });
  const j = await back.until((m) => m.type === 'joined', 'rejoined');
  assert.equal(j.playerId, nat.joined.playerId); assert.equal(j.rejoined, true);
  const s = await back.snap((x) => x.you && x.you.connected, 'connected');
  assert.equal(s.you.nodeId, 'hall-fork');
  const bad = await nativeClient(port, { type: 'rejoin', playerId: nat.joined.playerId, secret: 'f'.repeat(48) });
  assert.equal((await bad.until((m) => m.type === 'error', 'denied')).code, 'REJOIN_DENIED');
  web.close(); back.close();
});
