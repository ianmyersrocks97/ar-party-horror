'use strict';

/*
 * Loopback-only development harness for the Minotaur R1 LEARN slice.
 *
 * Uses the host project's installed `ws` and `zod` (no new dependencies, no
 * npm install). Binds 127.0.0.1 only. This is NOT the production host and is
 * never loaded by the shipping APK.
 */

const crypto = require('node:crypto');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { WebSocketServer } = require('../../host/node_modules/ws');
const { z } = require('../../host/node_modules/zod');
const { EventEmitter } = require('node:events');
const { Server: IoServer } = require('../../host/node_modules/socket.io');
const { createEngine } = require('./engine.js');
const { createHaunt, ATTACK_CONFIG } = require('./haunt.js');
const fixture = require('./fixture.js');

const HOST = process.env.HOST || '127.0.0.1'; // loopback unless you pass your Wi-Fi IP (never 0.0.0.0)
const MAX_CLIENTS = 8;
const JOIN_TIMEOUT_MS = 10000;
const MAX_PAYLOAD = 4096;
const REJOIN_TTL_MS = 600000; // OPEN: a dropped phone can reclaim its player for 10 minutes

const commandId = z.string().min(1).max(128);
const stopGeneration = z.number().int().min(0);
const type = (name) => z.literal(name);

const MoveSchema = z.object({
  type: type('move'),
  commandId,
  stopGeneration,
  toNodeId: z.string().min(1).max(64),
}).strict();

const PickupSchema = z.object({
  type: type('pickup'),
  commandId,
  stopGeneration,
  offeringId: z.string().min(1).max(64),
}).strict();

const DeliverSchema = z.object({
  type: type('deliver'),
  commandId,
  stopGeneration,
  offeringId: z.string().min(1).max(64),
}).strict();

const AllStopSchema = z.object({
  type: type('allStop'),
  commandId,
  stopGeneration,
}).strict();

const CancelSchema = z.object({
  type: type('cancel'),
  commandId,
  stopGeneration,
  channelId: commandId,
}).strict();

const HoldAckSchema = z.object({
  type: type('holdAck'),
  commandId,
  stopGeneration,
  channelId: commandId,
}).strict();

const FinishSchema = HoldAckSchema.extend({ type: type('finishDelivery') }).strict();

const CommandSchema = z.discriminatedUnion('type', [
  MoveSchema,
  PickupSchema,
  DeliverSchema,
  CancelSchema,
  AllStopSchema,
  HoldAckSchema,
  FinishSchema,
]);

// Full-haunt commands (only accepted when the server runs with options.haunt).
const HauntSchema = z.discriminatedUnion('type', [
  ...['begin', 'start', 'resume', 'pickThread', 'layThread', 'sidestep'].map((n) => z.object({ type: type(n), commandId, stopGeneration }).strict()),
  // Legacy clients still send a required 1..200 amount. Only the haunt decides damage.
  z.object({
    type: type('hitMinotaur'), commandId, stopGeneration,
    amount: z.number().int().min(1).max(200).transform(() => ATTACK_CONFIG.STRIKE_DAMAGE),
  }).strict(),
  z.object({ type: type('strike'), commandId, stopGeneration, targetId: z.string().min(1).max(64) }).strict(),
  z.object({ type: type('revive'), commandId, stopGeneration, targetId: z.string().min(1).max(64) }).strict(),
  z.object({ type: type('trackingState'), commandId, stopGeneration, state: z.enum(['tracking', 'limited', 'lost']) }).strict(),
]);

// Solo practice only (options.soloDrop): set the carried offering down during PREP.
const DropSchema = z.object({ type: type('drop'), commandId, stopGeneration }).strict();

// A phone that dropped reclaims its player with the secret it was issued at join.
const RejoinSchema = z.object({
  type: type('rejoin'),
  playerId: z.string().min(1).max(64),
  secret: z.string().min(1).max(128),
}).strict();

const JoinSchema = z.object({
  type: type('join'),
  name: z.string().max(24).optional(),
}).strict();

function loadIndexHtml(file) {
  return fs.readFileSync(path.join(__dirname, file || 'public/index.html'), 'utf8');
}

const SOLO_CSP = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'";

// options.localOnly: this PC only. A foreign Host (DNS rebinding) or Origin (another website) is refused.
function localRequest(req) {
  const port = req.socket.localPort;
  const host = req.headers.host;
  if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`) return false;
  const origin = req.headers.origin;
  return !origin || origin === `http://${host}`;
}

function sanitizeName(value) {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 24);
}

function createDevServer(options) {
  const opts = options || {};
  const tickMs = Number.isFinite(opts.tickMs) && opts.tickMs > 0 ? opts.tickMs : 100;
  const port = Number.isInteger(opts.port) ? opts.port : 3220;
  // options.haunt = { roomId, seed } runs the full haunt loop (haunt.js) instead of the R1-only slice.
  const haunt = opts.haunt ? createHaunt(Object.assign({ startAt: Date.now() }, opts.haunt)) : null;
  const engine = haunt ? haunt.engine : createEngine(Object.assign(fixture.config(), {
    startAt: Date.now(),
    players: [],
  }));
  const snapshotFor = (id) => (haunt ? haunt.getSnapshot(id) : engine.getSnapshot(id));

  const indexHtml = loadIndexHtml(opts.indexFile);
  const maxClients = Number.isInteger(opts.maxClients) && opts.maxClients > 0 ? opts.maxClients : MAX_CLIENTS;
  const localOnly = Boolean(opts.localOnly);
  let clientCounter = 0;
  const clients = new Map();
  // haunt mode only. playerId -> { secret, socket (live or null), goneAt }. Secrets are per server run, never in snapshots.
  // A second live socket for the same player REPLACES the first (a half-open dead phone must not lock its owner out).
  const sessions = new Map();
  const rejoinTtlMs = Number.isFinite(opts.rejoinTtlMs) ? opts.rejoinTtlMs : REJOIN_TTL_MS;
  const secretMatches = (a, b) => {
    const x = Buffer.from(String(a)); const y = Buffer.from(String(b));
    return x.length === y.length && crypto.timingSafeEqual(x, y);
  };

  // Retire a poll's entire group before deciding who may join or act. The exact
  // deadline still belongs to the returning player. Plain R1 has no reservations.
  function expireReservations(now) {
    if (!haunt) return false;
    const due = [];
    for (const [id, session] of sessions) {
      if (!session.socket && now - session.goneAt > rejoinTtlMs) due.push(id);
    }
    if (!due.length) return false;
    haunt.expireSeats(due, now);
    for (const id of due) sessions.delete(id);
    // A started campaign refuses new players, even after its last seat is gone.
    if (!sessions.size) haunt.reset({ ...opts.haunt, startAt: now });
    return true;
  }

  const server = http.createServer((req, res) => {
    if (localOnly && !localRequest(req)) {
      res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('this PC only');
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { 'content-type': 'text/plain; charset=utf-8', allow: 'GET, HEAD' });
      res.end('method not allowed');
      return;
    }
    const url = (req.url || '/').split('?')[0];
    if (url === '/' || url === '/index.html') {
      res.writeHead(200, {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store',
        ...(localOnly ? { 'content-security-policy': SOLO_CSP } : {}),
      });
      res.end(req.method === 'HEAD' ? undefined : indexHtml);
      return;
    }
    if (url === '/health') {
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
      res.end(JSON.stringify({ ok: true, clients: clients.size }));
      return;
    }
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('not found');
  });

  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_PAYLOAD, clientTracking: true });
  server.on('upgrade', (req, sock, head) => {
    if (String(req.url || '').startsWith('/socket.io/')) return; // Socket.IO (native) owns its path
    if (localOnly && !localRequest(req)) { sock.destroy(); return; }
    wss.handleUpgrade(req, sock, head, (ws) => wss.emit('connection', ws, req));
  });

  function send(socket, payload) {
    if (socket.readyState !== 1) return;
    try {
      socket.send(JSON.stringify(payload));
    } catch (_) {
      socket.terminate();
    }
  }

  function broadcastSnapshots() {
    for (const entry of clients.values()) {
      if (!entry.joined) continue;
      send(entry.socket, snapshotFor(entry.playerId));
    }
  }

  function sendError(socket, code, message) {
    send(socket, { type: 'error', code, message });
  }

  function onConnection(socket) {
    if (clients.size >= maxClients) {
      socket.close(1013, 'server full');
      return;
    }
    clientCounter += 1;
    const playerId = `p${clientCounter}`;
    const entry = { socket, playerId, joined: false, name: '' };
    clients.set(socket, entry);

    const joinTimer = setTimeout(() => {
      if (!entry.joined) {
        sendError(socket, 'JOIN_TIMEOUT', 'send join first');
        socket.close(1008, 'join required');
      }
    }, JOIN_TIMEOUT_MS);
    joinTimer.unref();

    socket.on('message', (data, isBinary) => {
      if (isBinary) {
        sendError(socket, 'BAD_MESSAGE', 'text frames only');
        return;
      }
      let parsed;
      try {
        parsed = JSON.parse(String(data));
      } catch (_) {
        sendError(socket, 'BAD_MESSAGE', 'invalid JSON');
        return;
      }

      if (!entry.joined && parsed && parsed.type === 'rejoin') {
        const rj = RejoinSchema.safeParse(parsed);
        const now = Date.now();
        const expired = expireReservations(now);
        const live = rj.success ? sessions.get(rj.data.playerId) : null;
        if (!live || !secretMatches(live.secret, rj.data.secret)) {
          sendError(socket, 'REJOIN_DENIED', 'unknown, expired or wrong rejoin secret');
          socket.close(1008, 'rejoin denied');
          if (expired) broadcastSnapshots();
          return;
        }
        const old = live.socket;
        if (old && old !== socket) {
          const oldEntry = clients.get(old);
          if (oldEntry) oldEntry.superseded = true;
          clients.delete(old);
          old.terminate();
        }
        live.socket = socket;
        entry.playerId = rj.data.playerId;
        entry.joined = true;
        entry.name = live.name;
        clearTimeout(joinTimer);
        if (haunt) haunt.setConnected(entry.playerId, true, now); else engine.setConnected(entry.playerId, true);
        send(socket, { type: 'joined', playerId: entry.playerId, name: live.name, secret: live.secret, rejoined: true });
        broadcastSnapshots();
        return;
      }

      if (!entry.joined) {
        const join = JoinSchema.safeParse(parsed);
        if (!join.success) {
          sendError(socket, 'BAD_JOIN', 'first message must be a join');
          return;
        }
        const name = sanitizeName(join.data.name) || playerId;
        const expired = expireReservations(Date.now());
        const added = haunt ? haunt.addPlayer({ id: playerId, name }) : engine.addPlayer({ id: playerId, name, nodeId: 'hall' });
        if (!added.ok) {
          sendError(socket, added.error.code, added.error.message);
          socket.close(1011, 'join failed');
          if (expired) broadcastSnapshots();
          return;
        }
        entry.joined = true;
        entry.name = name;
        clearTimeout(joinTimer);
        // haunt mode only: the plain R1 slice keeps "reconnect = new participant"
        const secret = haunt ? crypto.randomBytes(24).toString('hex') : undefined;
        if (haunt) sessions.set(playerId, { secret, socket, name, goneAt: 0 });
        send(socket, secret ? { type: 'joined', playerId, name, secret } : { type: 'joined', playerId, name });
        broadcastSnapshots();
        return;
      }

      if (haunt && opts.soloDrop && parsed && parsed.type === 'drop') {
        const drop = DropSchema.safeParse(parsed);
        const you = drop.success ? haunt.getSnapshot(entry.playerId).you : null;
        if (!drop.success) sendError(socket, 'BAD_COMMAND', 'command failed schema validation');
        else if (haunt.getPhase() !== 'PREP' || !you || !you.carryingOfferingId) sendError(socket, 'CANNOT_DROP', 'you can only set an offering down while preparing');
        else {
          // the engine has no drop command; a seat that leaves and returns releases what it carried, where it stands
          const now = Date.now();
          haunt.setConnected(entry.playerId, false, now);
          haunt.setConnected(entry.playerId, true, now);
        }
        broadcastSnapshots();
        return;
      }

      const parsedCommand = haunt && HauntSchema.safeParse(parsed).success
        ? HauntSchema.safeParse(parsed)
        : CommandSchema.safeParse(parsed);
      if (!parsedCommand.success) {
        sendError(socket, 'BAD_COMMAND', 'command failed schema validation');
        return;
      }
      let result;
      try {
        const now = Date.now();
        expireReservations(now);
        result = haunt ? haunt.dispatch(entry.playerId, parsedCommand.data, now) : engine.dispatch(entry.playerId, parsedCommand.data, now);
      } catch (error) { // a bad command must never take the LAN server down
        process.stderr.write(`dispatch failed for ${entry.playerId} ${parsedCommand.data.type}: ${error && error.stack || error}
`);
        sendError(socket, 'INTERNAL', 'the server could not process that command');
        return;
      }
      if (!result.ok) {
        sendError(socket, result.error.code, result.error.message);
      } else if (result.replayed) {
        send(socket, { type: 'command-replayed', commandId: parsedCommand.data.commandId });
      }
      broadcastSnapshots();
    });

    socket.on('close', () => {
      clearTimeout(joinTimer);
      clients.delete(socket);
      if (entry.joined && !entry.superseded) {
        const now = Date.now();
        expireReservations(now);
        const session = sessions.get(entry.playerId);
        if (session && session.socket === socket) { session.socket = null; session.goneAt = now; }
        if (haunt) haunt.setConnected(entry.playerId, false, now); else engine.setConnected(entry.playerId, false);
        broadcastSnapshots();
      }
    });

    socket.on('error', () => {
      socket.terminate();
    });
  }
  wss.on('connection', onConnection);

  // P2D native transport (A2: Socket.IO is the native contract). Same JSON frames as the ws
  // browser protocol, carried as Socket.IO 'frame' events, fed into the same onConnection,
  // so browser and native share one authoritative haunt.
  const io = new IoServer(server, { serveClient: false, destroyUpgrade: false, maxHttpBufferSize: MAX_PAYLOAD, cors: { origin: false },
    ...(localOnly ? { allowRequest: (req, done) => done(null, localRequest(req)) } : {}) });
  io.on('connection', (ioSocket) => {
    const ee = new EventEmitter();
    const shim = {
      get readyState() { return ioSocket.connected ? 1 : 3; },
      send(text) { ioSocket.emit('frame', text); },
      close() { ioSocket.disconnect(true); },
      terminate() { ioSocket.disconnect(true); },
      on(event, fn) { ee.on(event, fn); return shim; },
    };
    ioSocket.on('frame', (data) => ee.emit('message', typeof data === 'string' ? data : JSON.stringify(data), false));
    ioSocket.on('disconnect', () => ee.emit('close'));
    onConnection(shim);
  });

  const timer = setInterval(() => {
    const now = Date.now();
    // expireSeats already advances the haunt to this instant.
    if (!expireReservations(now)) (haunt || engine).advanceTo(now);
    broadcastSnapshots();
  }, tickMs);
  timer.unref();

  const whenReady = new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, localOnly ? '127.0.0.1' : HOST, () => {
      server.removeListener('error', reject);
      resolve(server.address());
    });
  });

  async function close() {
    clearInterval(timer);
    for (const entry of clients.values()) {
      try {
        entry.socket.terminate();
      } catch (_) {
        // already gone
      }
    }
    clients.clear();
    io.disconnectSockets(true);
    await new Promise((resolve) => wss.close(() => resolve()));
    await new Promise((resolve) => server.close(() => resolve()));
  }

  return {
    server,
    wss,
    haunt,
    get engine() { return haunt ? haunt.engine : engine; },
    whenReady,
    get port() {
      const address = server.address();
      return address && typeof address === 'object' ? address.port : port;
    },
    close,
  };
}

if (require.main === module) {
  const requested = Number.parseInt(process.env.PORT || '3220', 10);
  const dev = createDevServer({
    port: Number.isInteger(requested) ? requested : 3220,
    haunt: process.env.HAUNT_ROOM ? { roomId: process.env.HAUNT_ROOM, seed: Number.parseInt(process.env.HAUNT_SEED || '1', 10) } : undefined,
  });
  dev.whenReady.then((address) => {
    process.stdout.write(`${JSON.stringify({ listening: true, host: HOST, port: address.port })}\n`);
  }).catch((error) => {
    process.stderr.write(`dev server failed to listen: ${error.message}\n`);
    process.exitCode = 1;
  });
  const shutdown = () => {
    dev.close().then(() => process.exit(0)).catch(() => process.exit(1));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

module.exports = { createDevServer, MAX_CLIENTS };
