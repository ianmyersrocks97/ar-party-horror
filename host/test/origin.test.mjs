// H02: the same Origin rule on Socket.IO polling and WebSocket, on a loopback random port.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import WebSocket from 'ws';
import { allowLanOrigin, createUnifiedLanServer } from '../dist/unified-haunt.js';

test('the game namespace takes no Origin and same origin only, on both transports', async (t) => {
  const server = createUnifiedLanServer({ port: 0 });
  t.after(() => server.close());
  const { port } = await server.whenReady;
  const base = `127.0.0.1:${port}/socket.io/?EIO=4&transport=`;
  const headers = (origin) => (origin === undefined ? {} : { origin });
  // "40{..}" is a namespace join, "44{..}" a namespace refusal.
  const websocket = (origin) => new Promise((resolve) => {
    const ws = new WebSocket(`ws://${base}websocket`, headers(origin));
    ws.on('message', (data) => {
      const packet = String(data);
      if (packet.startsWith('0')) return ws.send('40');
      resolve(packet.startsWith('40'));
      ws.close();
    });
    ws.once('error', () => resolve(false));
  });
  const polling = async (origin) => {
    const open = await fetch(`http://${base}polling`, { headers: headers(origin) });
    if (open.status !== 200) return false;
    const url = `http://${base}polling&sid=${JSON.parse((await open.text()).slice(1)).sid}`;
    await (await fetch(url, { method: 'POST', body: '40', headers: headers(origin) })).text();
    return (await (await fetch(url, { headers: headers(origin) })).text()).startsWith('40');
  };

  for (const connect of [websocket, polling]) {
    assert.equal(await connect(undefined), true, connect.name);
    assert.equal(await connect(`http://127.0.0.1:${port}`), true, connect.name);
    for (const origin of ['http://evil.example', 'null', `http://127.0.0.1:${port + 1}`, `http://127.0.0.1.evil.example:${port}`]) {
      assert.equal(await connect(origin), false, `${connect.name} ${origin}`);
    }
  }
  const cross = await fetch(`http://${base}polling`, { headers: { origin: 'http://evil.example' } });
  assert.equal(cross.headers.get('access-control-allow-origin'), null);
});

test('a LAN peer is refused at the handshake unless it sends no Origin or this host and port', () => {
  const ask = (origin, host, remoteAddress = '192.168.0.9') => {
    let allowed;
    allowLanOrigin({ headers: { origin, host }, socket: { remoteAddress } }, (_e, ok) => { allowed = ok; });
    return allowed;
  };
  assert.equal(ask(undefined, '192.168.0.7:3100'), true);
  assert.equal(ask('http://192.168.0.7:3100', '192.168.0.7:3100'), true);
  for (const origin of ['', 'null', 'http://evil.example', 'http://localhost:3100']) assert.equal(ask(origin, '192.168.0.7:3100'), false, origin);
  assert.equal(ask('http://192.168.0.7:3100', '192.168.0.7:3101'), false);
  assert.equal(ask('null', '127.0.0.1:3100', '127.0.0.1'), true);
});
