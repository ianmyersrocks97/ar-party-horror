'use strict';

// P2D: native transport bridge. A Socket.IO client (the Unity contract, A2) and a ws browser client
// play the SAME authoritative haunt. Raw Engine.IO v4 framing so no extra dependency is needed.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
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

// Advance only the reservation clock. Keep real loopback sockets and their transport timers.
// A long tick interval lets join, rejoin and command tests exercise those paths independently.
async function expiryRoom(t, options = {}) {
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const dev = createDevServer({
    port: 0, tickMs: 3_600_000, haunt: { roomId: 'minotaur-room-a', seed: 1 }, ...options,
  });
  t.after(() => dev.close());
  const { port } = await dev.whenReady;
  return {
    dev,
    advance(ms) { now += ms; },
    join: async (name, connect = browserClient) => joined(await connect(port, { type: 'join', name })),
    rejoin: ({ joined: { playerId, secret } }) => nativeClient(port, { type: 'rejoin', playerId, secret }),
    tryJoin: (name) => browserClient(port, { type: 'join', name }),
  };
}

test('bridge: a tick retires the dropped host and guest together and the new host plays on', async (t) => {
  const room = await expiryRoom(t, { tickMs: 20 });
  const host = await room.join('Web');
  const guest = await room.join('Guest', nativeClient);
  const survivor = await room.join('Phone', nativeClient);
  host.cmd('begin');
  await survivor.snap((s) => s.haunt.phase === 'PREP', 'PREP');
  host.cmd('pickup', { offeringId: 'off-01' });
  guest.cmd('pickup', { offeringId: 'off-02' });
  survivor.cmd('move', { toNodeId: 'hall-fork' });
  survivor.cmd('pickup', { offeringId: 'off-03' });
  await host.snap((s) => s.haunt.prep.found === 3, 'ready to start');
  host.cmd('start');
  await survivor.snap((s) => s.haunt.phase === 'R1', 'R1');
  host.close();
  guest.close();
  const paused = await survivor.snap((s) => s.haunt.hostPaused && s.players.filter((p) => p.connected).length === 1, 'frozen');
  room.advance(600_001);
  const resumed = await survivor.snap((s) => s.players.length === 1 && !s.haunt.hostPaused, 'tick promotes survivor');
  assert.equal(resumed.haunt.host, survivor.joined.playerId);
  assert.equal(resumed.haunt.phase, 'R1');
  assert.equal(resumed.at, paused.at, 'the pause consumes no play time');
  assert.deepEqual(room.dev.haunt.getLog().filter((e) => e.type === 'host-promoted').map((e) => e.newHost), [survivor.joined.playerId]);
  room.advance(250);
  survivor.cmd('move', { toNodeId: 'tribute-door' });
  const played = await survivor.snap((s) => s.you.nodeId === 'tribute-door', 'continued play');
  assert.equal(played.at, resumed.at + 250);
  assert.equal(played.you.carryingOfferingId, 'off-03');
});

test('bridge: rejoin at the exact deadline keeps the host and evicts an older reservation', async (t) => {
  const room = await expiryRoom(t);
  const host = await room.join('Host');
  const guest = await room.join('Guest');
  const other = await room.join('Other');
  host.cmd('begin');
  await other.snap((s) => s.haunt.phase === 'PREP', 'PREP');
  guest.close();
  await other.snap((s) => s.players.some((p) => p.id === guest.joined.playerId && !p.connected), 'guest dropped');
  room.advance(1);
  host.close();
  await other.snap((s) => s.haunt.hostPaused, 'host dropped');
  room.advance(600_000);
  const back = await joined(await room.rejoin(host));
  assert.equal(back.joined.rejoined, true);
  const snap = await back.snap();
  assert.equal(snap.haunt.host, host.joined.playerId);
  assert.equal(snap.haunt.hostPaused, false);
  assert.deepEqual(snap.players.map((p) => p.id), [host.joined.playerId, other.joined.playerId]);
  const late = await room.rejoin(guest);
  assert.equal((await late.until((m) => m.type === 'error', 'expired')).code, 'REJOIN_DENIED');
});

test('bridge: denying a late host rejoin immediately refreshes the surviving phone', async (t) => {
  const room = await expiryRoom(t, { rejoinTtlMs: 125 });
  const host = await room.join('Web');
  const next = await room.join('Phone', nativeClient);
  host.cmd('begin');
  await next.snap((s) => s.haunt.phase === 'PREP', 'PREP');
  host.close();
  await next.snap((s) => s.haunt.hostPaused, 'paused');
  room.advance(126);
  const denied = await room.rejoin(host);
  assert.equal((await denied.until((m) => m.type === 'error', 'too late')).code, 'REJOIN_DENIED');
  const live = await next.snap((s) => s.haunt.host === next.joined.playerId, 'host change before the next tick');
  assert.equal(live.haunt.hostPaused, false);
  assert.equal(live.players.length, 1);
  assert.equal(denied.msgs.some((m) => m.type === 'snapshot' || m.type === 'joined'), false);
  assert.equal(JSON.stringify(live).includes(host.joined.secret), false);
});

test('bridge: the next command can exercise newly acquired host authority before a timer tick', async (t) => {
  const room = await expiryRoom(t, { rejoinTtlMs: 10 });
  const host = await room.join('Host');
  const next = await room.join('Next');
  host.close();
  await next.snap((s) => s.players.some((p) => !p.connected), 'lobby host dropped');
  room.advance(11);
  next.cmd('begin');
  const reply = await next.until((m) => m.type === 'error' || m.haunt?.phase === 'PREP', 'host command');
  assert.equal(reply.type, 'snapshot', reply.code);
  assert.equal(reply.haunt.host, next.joined.playerId);
  assert.equal(reply.players.length, 1);
});

test('bridge: a new party can join a clean lobby only after the last stopped seat expires', async (t) => {
  const room = await expiryRoom(t, { rejoinTtlMs: 100 });
  const host = await room.join('First');
  host.cmd('begin');
  await host.snap((s) => s.haunt.phase === 'PREP', 'PREP');
  host.cmd('pickup', { offeringId: 'off-01' });
  host.cmd('allStop');
  await host.snap((s) => s.stop.stopped && s.haunt.prep.found === 1, 'stopped with progress');
  // No observer remains, so wait for the server's close event before moving the clock.
  const closed = once([...room.dev.wss.clients][0], 'close');
  host.close();
  await closed;
  room.advance(100);
  const early = await room.tryJoin('TooSoon');
  assert.equal((await early.until((m) => m.type === 'error', 'reserved')).code, 'HAUNT_STARTED');
  room.advance(1);
  const fresh = await room.join('Second', nativeClient);
  const lobby = await fresh.snap();
  assert.notEqual(fresh.joined.playerId, host.joined.playerId);
  assert.equal(lobby.haunt.phase, 'LOBBY');
  assert.equal(lobby.haunt.host, fresh.joined.playerId);
  assert.equal(lobby.haunt.prep.found, 0);
  assert.equal(lobby.stop.generation, 0);
  assert.equal(lobby.players.length, 1);
  const stale = await room.rejoin(host);
  assert.equal((await stale.until((m) => m.type === 'error', 'old host denied')).code, 'REJOIN_DENIED');
  fresh.cmd('begin');
  await fresh.snap((s) => s.haunt.phase === 'PREP', 'next party can begin');
});
