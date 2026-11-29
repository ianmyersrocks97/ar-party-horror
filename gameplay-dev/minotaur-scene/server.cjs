'use strict';
// Parent-prepared bridge. Gameplay and controls are reused byte-for-byte.
const http = require('node:http');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const WebSocket = require('../../host/node_modules/ws');
const { createDevServer } = require('../minotaur/server');
const lab = path.resolve(__dirname, '../asset-lab');
const preparation = JSON.parse(fs.readFileSync(path.join(lab, 'preparation.json'), 'utf8').replace(/^\uFEFF/, ''));
const controls = fs.readFileSync(path.resolve(__dirname, '../minotaur/public/index.html'));
const mime = { '.html': 'text/html', '.mjs': 'text/javascript', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.glb': 'model/gltf-binary', '.txt': 'text/plain' };

function createSceneServer({ port = 3222, sandboxDataRoot = path.join(__dirname, 'sandbox', 'data') } = {}) {
  const backend = createDevServer({ port: 0, tickMs: 50 });
  const upstreams = new Set();
  const sandboxSessions = new Map();
  const pendingSandbox = new Set();
  let closed = false, closing, backendPort;
  const routes = new Map([
    ['/', path.join(__dirname, 'index.html')],
    ['/scene.mjs', path.join(__dirname, 'scene.mjs')],
    ['/sandbox', path.join(__dirname, 'sandbox', 'index.html')],
    ['/sandbox/', path.join(__dirname, 'sandbox', 'index.html')],
    ['/sandbox/app.mjs', path.join(__dirname, 'sandbox', 'app.mjs')],
    ['/sandbox/contract.mjs', path.join(__dirname, 'sandbox', 'contract.mjs')],
    ['/sandbox/style.css', path.join(__dirname, 'sandbox', 'style.css')],
    ['/sandbox/content', path.join(__dirname, 'sandbox', 'content', 'index.html')],
    ['/sandbox/content/', path.join(__dirname, 'sandbox', 'content', 'index.html')],
    ['/sandbox/content/app.mjs', path.join(__dirname, 'sandbox', 'content', 'app.mjs')],
    ['/sandbox/content/campaign-controls.mjs', path.join(__dirname, 'sandbox', 'content', 'campaign-controls.mjs')],
    ['/sandbox/content/world-controls.mjs', path.join(__dirname, 'sandbox', 'content', 'world-controls.mjs')],
    ['/sandbox/content/profession-faith-leader-controls.mjs', path.join(__dirname, 'sandbox', 'content', 'profession-faith-leader-controls.mjs')],
    ['/sandbox/content/style.css', path.join(__dirname, 'sandbox', 'content', 'style.css')],
    ['/sandbox/content/dressing/client.mjs', path.join(__dirname, 'sandbox', 'content', 'dressing', 'client.mjs')],
    ['/sandbox/content/dressing/budget.mjs', path.join(__dirname, 'sandbox', 'content', 'dressing', 'budget.mjs')],
    ['/sandbox/content/dressing/manifest.json', path.join(__dirname, 'sandbox', 'content', 'dressing', 'manifest.json')],
    ['/lab/motion.mjs', path.join(lab, 'motion.mjs')],
    ...preparation.files.map(file => ['/lab/' + file.path, path.join(lab, file.path)]),
  ]);
  let contentManager;
  const server = http.createServer(async (req, res) => {
    if (!['GET', 'HEAD', 'PUT', 'POST', 'DELETE'].includes(req.method)) { res.writeHead(405, { allow: 'GET, HEAD, PUT, POST, DELETE' }).end(); return; }
    let url;
    try { url = decodeURIComponent((req.url || '/').split('?')[0]); }
    catch { res.writeHead(400).end(); return; }
    if (url.includes('..') || url.includes('\\')) { res.writeHead(403).end(); return; }
    if (url === '/favicon.ico') { res.writeHead(204).end(); return; }
    res.setHeader('cache-control', 'no-store');
    if (url.startsWith('/sandbox/content/api/')) {
      if (closed) { res.writeHead(503).end(JSON.stringify({error:'Server closing'})); return; }
      const contentRoutes = require('./sandbox/content/routes.cjs');
      contentManager ||= contentRoutes.createManager();
      const handled = await contentRoutes.handle(req, res, sandboxDataRoot, contentManager);
      if (handled) return;
    }
    if (url === '/sandbox/api/session' && req.method === 'POST') {
      for (const [id, session] of sandboxSessions) if (Date.now() - session.createdAt > 3600000) { sandboxSessions.delete(id); session.backend.close().catch(()=>{}); }
      if (closed || sandboxSessions.size + pendingSandbox.size >= 8) { res.writeHead(503).end(JSON.stringify({error:'Sandbox session limit reached or server closing'})); return; }
      const id = crypto.randomUUID();
      const reservation = {backend:null, done:null, closing:null, close(){return this.closing ||= this.backend.close().catch(()=>{});}}; pendingSandbox.add(reservation);
      try {
        const sessionBackend = reservation.backend = createDevServer({port:0,tickMs:50});
        reservation.done = (async()=>{try {const address=await sessionBackend.whenReady;if(closed){await reservation.close();if(!res.writableEnded)res.writeHead(503).end(JSON.stringify({error:'Server closing'}));return;}sandboxSessions.set(id,{backend:sessionBackend,port:address.port,createdAt:Date.now()});res.writeHead(201,{'content-type':'application/json; charset=utf-8'}).end(JSON.stringify({id,controlsUrl:`http://127.0.0.1:${address.port}/`}));}catch(error){await reservation.close();if(!res.writableEnded)res.writeHead(503).end(JSON.stringify({error:error.message}));}finally{pendingSandbox.delete(reservation);}})();
      } catch(error) { pendingSandbox.delete(reservation); res.writeHead(503).end(JSON.stringify({error:error.message})); }
      return;
    }
    const sessionSnapshot=/^\/sandbox\/api\/session\/([a-f0-9-]{36})\/snapshot$/.exec(url);
    if(sessionSnapshot&&req.method==='GET'){const session=sandboxSessions.get(sessionSnapshot[1]);if(!session){res.writeHead(404).end(JSON.stringify({error:'Session expired'}));return;}const players=[...session.backend.engine._state.players.keys()];res.writeHead(200,{'content-type':'application/json; charset=utf-8'}).end(JSON.stringify(players.map(id=>session.backend.engine.getSnapshot(id))));return;}
    const sessionDelete=/^\/sandbox\/api\/session\/([a-f0-9-]{36})$/.exec(url);
    if(sessionDelete&&req.method==='DELETE'){const session=sandboxSessions.get(sessionDelete[1]);if(session){sandboxSessions.delete(sessionDelete[1]);session.backend.close().catch(()=>{});}res.writeHead(204).end();return;}
    if (url === '/sandbox/api/layouts' && req.method === 'GET') {
      const { layouts } = require('./sandbox/contract.cjs');
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(layouts)); return;
    }
    const layoutMatch = /^\/sandbox\/api\/layout\/([a-z0-9-]+)$/.exec(url);
    if (layoutMatch) {
      if (req.method === 'GET') {
        try {
          const { readLayout } = require('./sandbox/storage.cjs');
          const result = readLayout(sandboxDataRoot, layoutMatch[1]);
          res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', etag: `\"${result.revision}\"` });
          res.end(JSON.stringify(result));
        } catch (error) { res.writeHead(error.status || 404, { 'content-type': 'application/json; charset=utf-8' }).end(JSON.stringify({ error: error.message })); }
        return;
      }
      if (req.method === 'PUT') {
        let body = '', bytes = 0, oversized = false;
        req.on('data', chunk => { bytes += chunk.length; if (bytes > 32768) oversized = true; else if (!oversized) body += chunk; });
        req.on('end', () => {
          if (res.writableEnded) return;
          if (oversized) { res.writeHead(413).end(JSON.stringify({error:'Payload too large'})); return; }
          try {
            const { saveLayout } = require('./sandbox/storage.cjs');
            const result = saveLayout(sandboxDataRoot, layoutMatch[1], JSON.parse(body));
            res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', etag: `\"${result.revision}\"` }); res.end(JSON.stringify(result));
          } catch (error) { res.writeHead(error.status || (error.code === 'CONFLICT' ? 409 : error.code === 'NOT_FOUND' ? 404 : 400), { 'content-type': 'application/json; charset=utf-8' }).end(JSON.stringify({ error: error.message, code: error.code || 'INVALID' })); }
        });
        return;
      }
      res.writeHead(405, { allow: 'GET, PUT' }).end(); return;
    }
    if (!['GET', 'HEAD'].includes(req.method)) { res.writeHead(405, { allow: 'GET, HEAD' }).end(); return; }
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
    contentManager?.close();
    closing = (async () => {
      await whenReady.catch(() => {});
      const socketClosures = [...upstreams].map(socket => new Promise(resolve => {
        if (socket.readyState === WebSocket.CLOSED) { resolve(); return; }
        socket.once('close', resolve); socket.terminate();
      }));
      for (const socket of wss.clients) socket.terminate();
      const pending = [...pendingSandbox];
      await Promise.all(pending.map(p => p.backend ? p.close() : Promise.resolve()));
      await Promise.all(pending.map(p => p.done?.catch(()=>{})));
      for (const session of sandboxSessions.values()) await session.backend.close().catch(()=>{}); sandboxSessions.clear();
      await new Promise(resolve => wss.close(resolve));
      if (server.listening) await new Promise(resolve => server.close(resolve));
      await backend.close();
      await Promise.all(socketClosures);
    })();
    return closing;
  }
  return { server, backend, whenReady, close, sandboxDataRoot, get contentManager() { return contentManager; }, get upstreamCount() { return upstreams.size; } };
}
module.exports = { createSceneServer };
if (require.main === module) {
  const instance = createSceneServer();
  instance.whenReady.then(address => console.log(`Minotaur visual DEV: http://127.0.0.1:${address.port}`)).catch(async error => {
    console.error(error.message); await instance.close(); process.exitCode = 1;
  });
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => instance.close());
}
