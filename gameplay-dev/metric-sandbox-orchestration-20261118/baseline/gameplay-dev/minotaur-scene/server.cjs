'use strict';
// Parent-prepared bridge. Gameplay and controls are reused byte-for-byte.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const WebSocket = require('../../host/node_modules/ws');
const { createDevServer } = require('../minotaur/server');
const lab = path.resolve(__dirname, '../asset-lab');
const preparation = JSON.parse(fs.readFileSync(path.join(lab, 'preparation.json'), 'utf8').replace(/^\uFEFF/, ''));
const controls = fs.readFileSync(path.resolve(__dirname, '../minotaur/public/index.html'));
const mime = { '.html': 'text/html', '.mjs': 'text/javascript', '.js': 'text/javascript', '.glb': 'model/gltf-binary', '.txt': 'text/plain' };

function createSceneServer({ port = 3222 } = {}) {
  const backend = createDevServer({ port: 0, tickMs: 50 });
  const upstreams = new Set();
  let closed = false, closing, backendPort;
  const routes = new Map([
    ['/', path.join(__dirname, 'index.html')],
    ['/scene.mjs', path.join(__dirname, 'scene.mjs')],
    ['/lab/motion.mjs', path.join(lab, 'motion.mjs')],
    ...preparation.files.map(file => ['/lab/' + file.path, path.join(lab, file.path)]),
  ]);
  const server = http.createServer((req, res) => {
    if (!['GET', 'HEAD'].includes(req.method)) { res.writeHead(405, { allow: 'GET, HEAD' }).end(); return; }
    let url;
    try { url = decodeURIComponent((req.url || '/').split('?')[0]); }
    catch { res.writeHead(400).end(); return; }
    if (url.includes('..') || url.includes('\\')) { res.writeHead(403).end(); return; }
    if (url === '/favicon.ico') { res.writeHead(204).end(); return; }
    res.setHeader('cache-control', 'no-store');
    if (url === '/controls') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(req.method === 'HEAD' ? undefined : controls); return;
    }
    const file = routes.get(url);
    if (!file) { res.writeHead(404).end(); return; }
    fs.readFile(file, (error, bytes) => {
      if (error) { res.writeHead(404).end(); return; }
      res.writeHead(200, { 'content-type': (mime[path.extname(file)] || 'text/plain') + (path.extname(file) === '.glb' ? '' : '; charset=utf-8') });
      res.end(req.method === 'HEAD' ? undefined : bytes);
    });
  });
  const wss = new WebSocket.WebSocketServer({ server, path: '/', maxPayload: 4096 });
  wss.on('connection', downstream => {
    if (closed || wss.clients.size > 8) { downstream.close(1013, 'development session full'); return; }
    const upstream = new WebSocket(`ws://127.0.0.1:${backendPort}`, { maxPayload: 65536 });
    upstreams.add(upstream);
    let queue = [], queuedBytes = 0;
    downstream.on('message', (data, binary) => {
      if (upstream.readyState === WebSocket.OPEN) upstream.send(data, { binary });
      else if (upstream.readyState === WebSocket.CONNECTING) {
        queuedBytes += data.length;
        if (queuedBytes > 8192 || queue.length >= 16) { downstream.close(1009, 'startup queue full'); return; }
        queue.push({ data, binary });
      }
    });
    upstream.on('open', () => {
      for (const entry of queue) upstream.send(entry.data, { binary: entry.binary });
      queue = []; queuedBytes = 0;
    });
    upstream.on('message', (data, binary) => {
      if (downstream.readyState === WebSocket.OPEN) downstream.send(data, { binary });
    });
    downstream.on('close', () => { queue = []; upstream.terminate(); });
    downstream.on('error', () => { upstream.terminate(); downstream.terminate(); });
    upstream.on('error', () => downstream.close(1011, 'backend unavailable'));
    upstream.on('close', () => { upstreams.delete(upstream); queue = []; downstream.close(); });
  });
  const whenReady = backend.whenReady.then(address => {
    backendPort = address.port;
    if (closed) throw new Error('scene server already closed');
    return new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, '127.0.0.1', () => {
        server.removeListener('error', reject); resolve(server.address());
      });
    });
  });
  function close() {
    if (closing) return closing;
    closed = true;
    closing = (async () => {
      await whenReady.catch(() => {});
      const socketClosures = [...upstreams].map(socket => new Promise(resolve => {
        if (socket.readyState === WebSocket.CLOSED) { resolve(); return; }
        socket.once('close', resolve); socket.terminate();
      }));
      for (const socket of wss.clients) socket.terminate();
      await new Promise(resolve => wss.close(resolve));
      if (server.listening) await new Promise(resolve => server.close(resolve));
      await backend.close();
      await Promise.all(socketClosures);
    })();
    return closing;
  }
  return { server, backend, whenReady, close, get upstreamCount() { return upstreams.size; } };
}
module.exports = { createSceneServer };
if (require.main === module) {
  const instance = createSceneServer();
  instance.whenReady.then(address => console.log(`Minotaur visual DEV: http://127.0.0.1:${address.port}`)).catch(async error => {
    console.error(error.message); await instance.close(); process.exitCode = 1;
  });
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => instance.close());
}
