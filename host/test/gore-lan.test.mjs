import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter, once } from 'node:events';
import WebSocket from 'ws';
import { openRoom } from './support/wave13-room.mjs';
import { aim, AWAY } from './support/wave15d-room.mjs';

const code = 'fixture-local-only-1234';
const timeout = () => ({ signal: AbortSignal.timeout(5000) });

async function setup(t, enabled = true) {
  const env = { HAUNT_GORE: enabled ? '1' : '0', HAUNT_GORE_PAIR: code };
  for (const [k, v] of Object.entries(env)) {
    const old = process.env[k];
    process.env[k] = v;
    t.after(() => { if (old === undefined) delete process.env[k]; else process.env[k] = old; });
  }
  const room = await openRoom(t, 'scarecrow', { investigation: true });
  const lead = await room.join('Lead'), guest = await room.join('Guest');
  const start = async () => {
    await lead.phase('begin', 'PREP');
    await guest.wait('PREP', () => guest.last.haunt.phase === 'PREP');
    for (const p of [lead, guest]) await aim(room, p, AWAY);
    assert.equal(lead.last.goreWindow, undefined);
    await lead.phase('start', 'R1');
    await guest.wait('R1', () => guest.last.haunt.phase === 'R1');
  };
  return { room, lead, guest, start };
}

// A second Engine.IO connection, restricted to the /gore namespace, never a seat.
async function desktop(t, room, key = code, origin = 'http://127.0.0.1:4310') {
  const ws = new WebSocket('ws://127.0.0.1:' + room.port + '/socket.io/?EIO=4&transport=websocket', { origin });
  t.after(() => ws.terminate());
  const signal = new EventEmitter(), events = [];
  const desk = { ws, events, prefix: '42/gore,', async wait(label, predicate) {
    while (!predicate()) {
      assert.notEqual(ws.readyState, WebSocket.CLOSED, 'desktop closed awaiting ' + label);
      await once(signal, 'update', timeout());
    }
  } };
  ws.on('message', bytes => {
    const packet = bytes.toString();
    if (packet.startsWith('0')) ws.send('40/gore,' + JSON.stringify({ code: key }));
    else if (packet === '2') ws.send('3');
    else if (packet.startsWith('44/gore,')) desk.denied = JSON.parse(packet.slice(8)).message;
    else if (packet.startsWith('40/gore,')) desk.sid = JSON.parse(packet.slice(8)).sid;
    else if (packet.startsWith('42/gore,')) {
      const [event, body] = JSON.parse(packet.slice(8));
      events.push({ event, body });
    }
    signal.emit('update');
  });
  ws.on('close', () => signal.emit('update'));
  await desk.wait('pairing', () => desk.denied || events.some(e => e.event === 'gore_window'));
  return desk;
}

const payload = (window, source, extra = {}) => ({
  window, trigger: { event: 'gore_trigger', type: 'slice', position: [1, 2, -3], normal: [0, 1, 0], force: 12.5, source, ...extra },
});
const latest = d => d.events.findLast(e => e.event === 'gore_window')?.body;
const hits = peer => peer.events.filter(e => e.event === 'gore_trigger').map(e => e.body);
const serverSocket = (room, peer) => room.server.io.of(peer.prefix ? '/gore' : '/').sockets.get(peer.sid);

// Flush recipients after the server receives each event. No sleeps or guessed
// network latency in negative assertions about filtered or stale events.
async function send(room, from, data, ...recipients) {
  const ack = once(serverSocket(room, from), 'gore_trigger', timeout());
  from.ws.send((from.prefix || '42') + JSON.stringify(['gore_trigger', data]));
  await ack;
  await Promise.all(recipients.map(async p => {
    const n = p.events.length;
    serverSocket(room, p).emit('testFence', n);
    await p.wait('event fence', () => p.events.slice(n).some(e => e.event === 'testFence' && e.body === n));
  }));
}

test('disabled gore bridge registers no desktop namespace and adds no phone fields', async t => {
  const { room, lead, guest, start } = await setup(t, false);
  await start();
  for (const p of [lead, guest]) {
    assert.equal(p.last.goreLead, undefined);
    assert.equal(p.last.goreWindow, undefined);
  }
  assert.match((await desktop(t, room)).denied, /Invalid namespace/i);
});

test('bad pairing code, foreign origin and a second desktop cannot subscribe', async t => {
  const { room, lead, guest } = await setup(t);
  assert.equal((await desktop(t, room, 'incorrect-123456')).denied, 'Pairing refused');
  assert.equal((await desktop(t, room, code, 'https://example.com')).denied, 'Pairing refused');
  const desk = await desktop(t, room);
  assert.equal(latest(desk), null);
  assert.equal((await desktop(t, room)).denied, 'Pairing refused');
  assert.equal(lead.last.goreWindow, undefined);
  assert.equal(guest.last.goreWindow, undefined);
  assert.equal(room.server.io.sockets.sockets.size, 2);
});

test('only lead emits to Troll OS, incoming effects reach both seats without echo or game snapshots', async t => {
  const { room, lead, guest, start } = await setup(t);
  const desk = await desktop(t, room);
  await start();
  const window = lead.last.goreWindow;
  assert.match(window, /^[0-9a-f]{24}$/);
  await desk.wait('R1 window', () => latest(desk) === window);
  assert.equal(guest.last.goreWindow, window);
  assert.equal(lead.last.goreLead, true);
  assert.equal(guest.last.goreLead, undefined);
  const outward = payload(window, 'haunt_ar');
  const inward = payload(window, 'troll_os', { type: 'tear' });
  await send(room, guest, outward, desk);
  assert.deepEqual(hits(desk), []);
  await send(room, lead, outward, desk, guest);
  assert.deepEqual(hits(desk), [outward]);
  assert.deepEqual(hits(guest), []);
  await send(room, desk, inward, guest, lead, desk);
  for (const peer of [guest, lead]) assert.deepEqual(hits(peer), [inward]);
  assert.deepEqual(hits(desk), [outward]);
  assert.ok(desk.events.every(e => ['gore_window', 'gore_trigger', 'testFence'].includes(e.event)));
});

test('STOP closes the window and both directions reject pre-STOP packets after resume', async t => {
  const { room, lead, guest, start } = await setup(t);
  await start();
  const desk = await desktop(t, room);
  const old = lead.last.goreWindow;
  assert.equal(latest(desk), old);
  await lead.phase('allStop', 'STOPPED');
  await desk.wait('STOP', () => latest(desk) === null);
  assert.equal(lead.last.goreWindow, undefined);
  await send(room, lead, payload(old, 'haunt_ar'), desk);
  await send(room, desk, payload(old, 'troll_os'), guest);
  await lead.phase('resume', 'R1');
  const fresh = lead.last.goreWindow;
  assert.ok(fresh && fresh !== old);
  await desk.wait('new window', () => latest(desk) === fresh);
  await send(room, lead, payload(old, 'haunt_ar'), desk);
  await send(room, desk, payload(old, 'troll_os'), guest);
  assert.deepEqual(hits(desk), []);
  assert.deepEqual(hits(guest), []);
  await send(room, lead, payload(fresh, 'haunt_ar', { type: 'gib' }), desk);
  await send(room, desk, payload(fresh, 'troll_os', { type: 'splatter' }), guest);
  assert.equal(hits(desk).length, 1);
  assert.equal(hits(guest).length, 1);
});

test('rejects source spoofing, extra fields, malformed vectors and invalid force without breaking pairing', async t => {
  const { room, lead, guest, start } = await setup(t);
  await start();
  const desk = await desktop(t, room);
  const w = lead.last.goreWindow;
  for (const bad of [{source:'troll_os'}, {force:41}, {position:[0,0,33]}, {normal:[0,0,0]}, {type:'kill'}]) {
    await send(room, lead, payload(w, 'haunt_ar', bad), desk);
  }
  for (const bad of [{source:'haunt_ar'}, {force:-1}, {position:[0,0]}, {event:'frame'}, {playerId:'p1'}]) {
    await send(room, desk, payload(w, 'troll_os', bad), guest);
  }
  await send(room, lead, payload(w, 'haunt_ar'), desk);
  await send(room, desk, payload(w, 'troll_os'), guest);
  assert.deepEqual(hits(desk), [payload(w, 'haunt_ar')]);
  assert.deepEqual(hits(guest), [payload(w, 'troll_os')]);
});

test('lead rejoin after a host pause replaces the desktop window before accepting hits', async t => {
  const { room, lead, guest, start } = await setup(t);
  await start();
  const desk = await desktop(t, room);
  const old = lead.last.goreWindow;
  await lead.disconnect();
  await desk.wait('paused', () => latest(desk) === null);
  await send(room, desk, payload(old, 'troll_os'), guest);
  const current = await room.join('Lead', { previous: lead });
  assert.ok(current.last.goreLead);
  const fresh = current.last.goreWindow;
  assert.ok(fresh && fresh !== old);
  await desk.wait('rejoin', () => latest(desk) === fresh);
  await send(room, current, payload(old, 'haunt_ar'), desk);
  await send(room, current, payload(fresh, 'haunt_ar'), desk);
  await send(room, desk, payload(fresh, 'troll_os'), guest, current);
  assert.deepEqual(hits(desk), [payload(fresh, 'haunt_ar')]);
  for (const p of [guest, current]) assert.deepEqual(hits(p), [payload(fresh, 'troll_os')]);
});

test('Kid Mode retires an active desktop window and suppresses effects', async t => {
  const { room, lead, guest, start } = await setup(t);
  await start();
  const desk = await desktop(t, room);
  const old = lead.last.goreWindow;
  const response = await fetch('http://127.0.0.1:' + room.port + '/api/unified/night', {
    method:'POST', headers:{'Content-Type':'application/json','X-Haunt-Host-Secret':lead.secret},
    body:JSON.stringify({action:'kid',on:true}),
  });
  assert.equal(response.status, 200);
  await desk.wait('Kid Mode', () => latest(desk) === null);
  await guest.wait('Kid Mode', () => guest.last.night.kid);
  assert.equal(guest.last.goreWindow, undefined);
  await send(room, lead, payload(old, 'haunt_ar'), desk);
  await send(room, desk, payload(old, 'troll_os'), guest);
  assert.deepEqual(hits(desk), []);
  assert.deepEqual(hits(guest), []);
});
