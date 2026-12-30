// H02: the same Origin rule on Socket.IO polling and WebSocket, on a loopback random port.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import WebSocket from 'ws';
import { allowLanOrigin, createUnifiedLanServer } from '../dist/unified-haunt.js';

test('no Origin and same origin connect; other websites and "null" do not', async (t) => {
  const server = createUnifiedLanServer({ port: 0 });
  t.after(() => server.close());
  const { port } = await server.whenReady;
  const base = `127.0.0.1:${port}/socket.io/?EIO=4&transport=`;
  const websocket = (origin) => new Promise((resolve) => {
    const ws = new WebSocket(`ws://${base}websocket`, origin === undefined ? {} : { origin });
    ws.once('message', (data) => { resolve(String(data).startsWith('0')); ws.close(); });
    ws.once('error', () => resolve(false));
  });
  const polling = async (origin) => (await fetch(`http://${base}polling`, { headers: origin === undefined ? {} : { origin } })).status === 200;

  for (const connect of [websocket, polling]) {
    assert.equal(await connect(undefined), true);
    assert.equal(await connect(`http://127.0.0.1:${port}`), true);
    for (const origin of ['http://evil.example', 'null', `http://127.0.0.1:${port + 1}`, `http://127.0.0.1.evil.example:${port}`]) {
      assert.equal(await connect(origin), false, `${connect.name} ${origin}`);
    }
  }
  const cross = await fetch(`http://${base}polling`, { headers: { origin: 'http://evil.example' } });
  assert.equal(cross.headers.get('access-control-allow-origin'), null);
});

test('the rule compares the whole host and port', () => {
  const ask = (origin, host) => { let allowed; allowLanOrigin({ headers: { origin, host } }, (_e, ok) => { allowed = ok; }); return allowed; };
  assert.equal(ask('http://192.168.0.7:3100', '192.168.0.7:3100'), true);
  assert.equal(ask('', '192.168.0.7:3100'), false);
  assert.equal(ask('http://192.168.0.7:3100', '192.168.0.7:3101'), false);
});
