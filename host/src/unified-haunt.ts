import crypto from 'node:crypto';
import { existsSync } from 'node:fs';
import { createServer, type Server as HttpServer } from 'node:http';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Express, type Request, type Response } from 'express';
import { Server as IoServer, type Socket } from 'socket.io';
import { z } from 'zod';
import {
  roomPackageV2FromSandboxLayout,
  validateRoomPackageV2,
  type RoomLandmarkV2,
  type RoomNodeBindingV2,
  type RoomPackageV2,
} from './room-package-v2.js';
import { resolveSpatialNode } from './spatial-node-resolver.js';
import { createLanDiscoveryBeacon, type LanDiscoveryBeacon } from './lan-discovery.js';

const require = createRequire(import.meta.url);

export const MAX_FRAME_BYTES = 4096;
export const DEFAULT_REJOIN_TTL_MS = 10 * 60 * 1000;
export const DEFAULT_MAX_CLIENTS = 8;
export const DEFAULT_POSE_BROADCAST_INTERVAL_MS = 100;

function findRepoRoot(explicitRoot?: string): string {
  if (explicitRoot) return resolve(explicitRoot);
  let dir = dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 8; i += 1) {
    if (existsSync(join(dir, 'gameplay-dev', 'minotaur', 'haunt.js'))) {
      return dir;
    }
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
}

const commandId = z.string().min(1).max(128);
const stopGenerationSchema = z.number().int().min(0);
const lit = <T extends string>(name: T) => z.literal(name);

const CommandSchema = z.discriminatedUnion('type', [
  z.object({ type: lit('move'), commandId, stopGeneration: stopGenerationSchema, toNodeId: z.string().min(1).max(64) }).strict(),
  z.object({ type: lit('pickup'), commandId, stopGeneration: stopGenerationSchema, offeringId: z.string().min(1).max(64) }).strict(),
  z.object({ type: lit('deliver'), commandId, stopGeneration: stopGenerationSchema, offeringId: z.string().min(1).max(64) }).strict(),
  z.object({ type: lit('cancel'), commandId, stopGeneration: stopGenerationSchema, channelId: commandId }).strict(),
  z.object({ type: lit('allStop'), commandId, stopGeneration: stopGenerationSchema }).strict(),
  z.object({ type: lit('holdAck'), commandId, stopGeneration: stopGenerationSchema, channelId: commandId }).strict(),
  z.object({ type: lit('finishDelivery'), commandId, stopGeneration: stopGenerationSchema, channelId: commandId }).strict(),
]);

const HauntSchema = z.discriminatedUnion('type', [
  z.object({ type: lit('begin'), commandId, stopGeneration: stopGenerationSchema }).strict(),
  z.object({ type: lit('start'), commandId, stopGeneration: stopGenerationSchema }).strict(),
  z.object({ type: lit('resume'), commandId, stopGeneration: stopGenerationSchema }).strict(),
  z.object({ type: lit('pickThread'), commandId, stopGeneration: stopGenerationSchema }).strict(),
  z.object({ type: lit('layThread'), commandId, stopGeneration: stopGenerationSchema }).strict(),
  z.object({ type: lit('sidestep'), commandId, stopGeneration: stopGenerationSchema }).strict(),
  z.object({ type: lit('hitMinotaur'), commandId, stopGeneration: stopGenerationSchema, amount: z.number().int().min(1).max(200) }).strict(),
  z.object({ type: lit('strike'), commandId, stopGeneration: stopGenerationSchema, targetId: z.string().min(1).max(64) }).strict(),
  z.object({ type: lit('revive'), commandId, stopGeneration: stopGenerationSchema, targetId: z.string().min(1).max(64) }).strict(),
  z.object({ type: lit('trackingState'), commandId, stopGeneration: stopGenerationSchema, state: z.enum(['tracking', 'limited', 'lost']) }).strict(),
]);

const JoinSchema = z.object({
  type: lit('join'),
  name: z.string().max(24).optional(),
}).strict();

const RejoinSchema = z.object({
  type: lit('rejoin'),
  playerId: z.string().min(1).max(64),
  secret: z.string().min(1).max(128),
}).strict();

const PoseUpdateSchema = z.object({
  frameId: z.string().regex(/^[0-9a-f]{64}$/),
  position: z.tuple([z.number().finite(), z.number().finite(), z.number().finite()]),
  rotation: z.tuple([z.number().finite(), z.number().finite(), z.number().finite(), z.number().finite()]).optional(),
  trackingState: z.enum(['tracking', 'limited', 'lost']),
  timestampMs: z.number().finite(),
}).strict();

function sanitizeName(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 24);
}

function secretMatches(a: string, b: string): boolean {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function positionsFromPackage(pkg: RoomPackageV2): Record<string, [number, number, number]> {
  const out: Record<string, [number, number, number]> = {};
  for (const nb of pkg.nodeBindings) {
    out[nb.nodeId] = [nb.position[0], nb.position[1], nb.position[2]];
  }
  return out;
}

export interface UnifiedHauntOptions {
  appRoot?: string;
  roomId?: string;
  seed?: number;
  roomPackage?: RoomPackageV2;
  tickMs?: number;
  rejoinTtlMs?: number;
  trackingImmunityDelayMs?: number;
  poseBroadcastIntervalMs?: number;
  dedupeSnapshots?: boolean;
  maxClients?: number;
  now?: () => number;
  onAllStop?: (event: { triggeredBy: string; reason: string; stopGeneration: number; timestamp: number }) => void;
  onResume?: (event: { resumedBy: string; stopGeneration: number; timestamp: number }) => void;
}

export interface UnifiedHauntHandle {
  haunt: any;
  getRoomPackage: () => RoomPackageV2;
  triggerUnifiedAllStop: (by: string, reason?: string, options?: { propagate?: boolean }) => { ok: boolean; stopGeneration: number };
  close: () => void;
}

interface SessionEntry {
  playerId: string;
  name: string;
  secret: string;
  socket: Socket | null;
  goneAt: number;
}

interface SocketState {
  socket: Socket;
  playerId: string;
  name: string;
  joined: boolean;
  superseded: boolean;
  lastSnap: string | null;
  lastPose: {
    position: [number, number, number];
    rotation?: [number, number, number, number];
    trackingState: 'tracking' | 'limited' | 'lost';
    timestampMs: number;
  } | null;
}

export function registerUnifiedHaunt(
  app: Express,
  io: IoServer,
  options: UnifiedHauntOptions = {},
): UnifiedHauntHandle {
  const repoRoot = findRepoRoot(options.appRoot);
  const { createHaunt } = require(join(repoRoot, 'gameplay-dev', 'minotaur', 'haunt.js'));
  const contract = require(join(repoRoot, 'gameplay-dev', 'minotaur-scene', 'sandbox', 'contract.cjs'));

  const now = options.now ?? Date.now;
  const tickMs = Number.isFinite(options.tickMs) && (options.tickMs as number) > 0 ? (options.tickMs as number) : 100;
  const rejoinTtlMs = Number.isFinite(options.rejoinTtlMs) && (options.rejoinTtlMs as number) >= 0 ? (options.rejoinTtlMs as number) : DEFAULT_REJOIN_TTL_MS;
  const maxClients = Number.isInteger(options.maxClients) && (options.maxClients as number) > 0 ? (options.maxClients as number) : DEFAULT_MAX_CLIENTS;
  const poseBroadcastIntervalMs =
    Number.isFinite(options.poseBroadcastIntervalMs) && (options.poseBroadcastIntervalMs as number) >= 0
      ? (options.poseBroadcastIntervalMs as number)
      : DEFAULT_POSE_BROADCAST_INTERVAL_MS;
  const dedupeSnapshots = options.dedupeSnapshots !== false;

  const defaultLayout = contract.layouts.find((l: any) => l.roomId === (options.roomId ?? 'minotaur-room-a')) ?? contract.layouts[0];
  let activePackage: RoomPackageV2 = options.roomPackage
    ? validateRoomPackageV2(options.roomPackage)
    : roomPackageV2FromSandboxLayout(defaultLayout);

  const hauntRoomId = contract.layouts.some((l: any) => l.roomId === activePackage.roomId)
    ? activePackage.roomId
    : defaultLayout.roomId;

  const haunt = createHaunt({
    roomId: hauntRoomId,
    seed: Number.isInteger(options.seed) ? options.seed : 1,
    startAt: now(),
    positions: positionsFromPackage(activePackage),
    ...(options.trackingImmunityDelayMs !== undefined ? { trackingImmunityDelayMs: options.trackingImmunityDelayMs } : {}),
  });

  let clientCounter = 0;
  let internalCmdCounter = 0;
  let lastPoseBroadcastAt = 0;
  let poseDirty = false;
  let poseBroadcastTimer: NodeJS.Timeout | null = null;

  const clients = new Map<Socket, SocketState>();
  const sessions = new Map<string, SessionEntry>();

  function emitFrame(socket: Socket, payload: unknown): void {
    if (!socket.connected) return;
    socket.emit('frame', JSON.stringify(payload));
  }

  function sendError(socket: Socket, code: string, message: string): void {
    emitFrame(socket, { type: 'error', code, message });
  }

  function broadcastSnapshots(force = false): void {
    for (const entry of clients.values()) {
      if (!entry.joined || !entry.socket.connected) continue;
      const snap = haunt.getSnapshot(entry.playerId);
      const serialized = JSON.stringify(snap);
      if (!force && dedupeSnapshots && entry.lastSnap === serialized) continue;
      entry.lastSnap = serialized;
      entry.socket.emit('frame', serialized);
    }
  }

  function flushPartyPoses(force = false): void {
    if (!poseDirty && !force) return;
    const t = now();
    if (!force && t - lastPoseBroadcastAt < poseBroadcastIntervalMs) {
      if (!poseBroadcastTimer) {
        const wait = Math.max(0, poseBroadcastIntervalMs - (t - lastPoseBroadcastAt));
        poseBroadcastTimer = setTimeout(() => {
          poseBroadcastTimer = null;
          flushPartyPoses(true);
        }, wait);
        poseBroadcastTimer.unref();
      }
      return;
    }
    poseDirty = false;
    lastPoseBroadcastAt = t;
    const poses: Array<Record<string, unknown>> = [];
    for (const entry of clients.values()) {
      if (!entry.joined || !entry.lastPose) continue;
      poses.push({
        playerId: entry.playerId,
        position: entry.lastPose.position,
        ...(entry.lastPose.rotation ? { rotation: entry.lastPose.rotation } : {}),
        trackingState: entry.lastPose.trackingState,
        timestampMs: entry.lastPose.timestampMs,
      });
    }
    io.emit('partyPoses', {
      roomId: activePackage.roomId,
      frameId: activePackage.frameId,
      mapRevision: activePackage.mapRevision,
      poses,
      serverTimeMs: t,
    });
  }

  function triggerUnifiedAllStop(
    by: string,
    reason = 'all-stop',
    opts: { propagate?: boolean } = {},
  ): { ok: boolean; stopGeneration: number } {
    const t = now();
    const st = haunt.engine._state;
    const actorId = sessions.has(by) ? by : Array.from(sessions.keys())[0];
    if (actorId && !st.stopped) {
      const p = haunt.engine._state.players.get(actorId);
      const prevConnected = p ? p.connected : false;
      if (p && !prevConnected) haunt.setConnected(actorId, true, t);
      haunt.dispatch(
        actorId,
        { type: 'allStop', commandId: `unified-stop-${++internalCmdCounter}`, stopGeneration: st.stopGeneration },
        t,
      );
      if (p && !prevConnected) haunt.setConnected(actorId, false, t);
    }
    const stopGeneration = haunt.engine._state.stopGeneration;
    io.emit('unifiedAllStop', {
      triggeredBy: by,
      reason,
      stopGeneration,
      timestamp: t,
    });
    broadcastSnapshots(true);
    if (opts.propagate !== false && options.onAllStop) {
      options.onAllStop({ triggeredBy: by, reason, stopGeneration, timestamp: t });
    }
    return { ok: true, stopGeneration };
  }

  // Separate 2 MB JSON parser for RoomPackage v2 routes (never crammed into 4 KB frame cap).
  const roomJsonParser = express.json({ limit: '2mb' });

  function matchesRoomId(req: Request, res: Response): boolean {
    const requested = req.params.roomId;
    if (requested !== activePackage.roomId && requested !== hauntRoomId) {
      res.status(404).json({ error: `Unknown room ${requested}` });
      return false;
    }
    return true;
  }

  app.get('/api/rooms/:roomId/package', (req: Request, res: Response) => {
    if (!matchesRoomId(req, res)) return;
    const etag = `"rev-${activePackage.mapRevision}"`;
    res.setHeader('ETag', etag);
    res.setHeader('Cache-Control', 'no-cache');
    if (req.headers['if-none-match'] === etag) {
      res.status(304).end();
      return;
    }
    res.json(activePackage);
  });

  app.put('/api/rooms/:roomId/package', roomJsonParser, (req: Request, res: Response) => {
    if (!matchesRoomId(req, res)) return;
    if (haunt.getPhase() !== 'LOBBY') {
      res.status(409).json({ error: 'Cannot replace room package while match is active' });
      return;
    }
    let candidate: RoomPackageV2;
    try {
      candidate = validateRoomPackageV2(req.body);
    } catch (error: any) {
      res.status(400).json({ error: 'Invalid RoomPackage v2', detail: error?.message ?? String(error) });
      return;
    }
    if (candidate.mapRevision < activePackage.mapRevision) {
      res.status(409).json({
        error: `Stale mapRevision ${candidate.mapRevision}; current is ${activePackage.mapRevision}`,
      });
      return;
    }
    activePackage = candidate;
    haunt.setPositions(positionsFromPackage(activePackage));
    const announcement = {
      roomId: activePackage.roomId,
      frameId: activePackage.frameId,
      mapRevision: activePackage.mapRevision,
      landmarkCount: activePackage.landmarks.length,
      nodeBindingCount: activePackage.nodeBindings.length,
    };
    io.emit('roomPackageUpdated', announcement);
    res.setHeader('ETag', `"rev-${activePackage.mapRevision}"`);
    res.json(activePackage);
  });

  app.put('/api/rooms/:roomId/landmarks', roomJsonParser, (req: Request, res: Response) => {
    if (!matchesRoomId(req, res)) return;
    if (haunt.getPhase() !== 'LOBBY') {
      res.status(409).json({ error: 'Cannot edit landmarks while match is active' });
      return;
    }
    const body = req.body as {
      expectedRevision?: number;
      landmarks?: RoomLandmarkV2[];
      nodeBindings?: RoomNodeBindingV2[];
    };
    if (!body || typeof body !== 'object') {
      res.status(400).json({ error: 'Request body must be an object' });
      return;
    }
    if (body.expectedRevision !== undefined && body.expectedRevision !== activePackage.mapRevision) {
      res.status(409).json({ error: 'Map revision conflict; reload room package before saving' });
      return;
    }
    let next: RoomPackageV2;
    try {
      next = validateRoomPackageV2({
        ...activePackage,
        mapRevision: activePackage.mapRevision + 1,
        landmarks: body.landmarks ?? activePackage.landmarks,
        nodeBindings: body.nodeBindings ?? activePackage.nodeBindings,
      });
    } catch (error: any) {
      res.status(400).json({ error: 'Invalid landmark update', detail: error?.message ?? String(error) });
      return;
    }
    activePackage = next;
    haunt.setPositions(positionsFromPackage(activePackage));
    const announcement = {
      roomId: activePackage.roomId,
      frameId: activePackage.frameId,
      mapRevision: activePackage.mapRevision,
      landmarkCount: activePackage.landmarks.length,
      nodeBindingCount: activePackage.nodeBindings.length,
    };
    io.emit('roomPackageUpdated', announcement);
    res.setHeader('ETag', `"rev-${activePackage.mapRevision}"`);
    res.json(activePackage);
  });

  io.on('connection', (socket: Socket) => {
    let entry: SocketState | null = null;

    function ensureEntry(): SocketState | null {
      if (entry) return entry;
      if (clients.size >= maxClients) {
        sendError(socket, 'SERVER_FULL', 'party is full');
        socket.disconnect(true);
        return null;
      }
      clientCounter += 1;
      entry = {
        socket,
        playerId: `p${clientCounter}`,
        name: '',
        joined: false,
        superseded: false,
        lastSnap: null,
        lastPose: null,
      };
      clients.set(socket, entry);
      return entry;
    }

    socket.on('frame', (raw: unknown) => {
      let text: string;
      try {
        text = typeof raw === 'string' ? raw : JSON.stringify(raw);
      } catch {
        sendError(socket, 'BAD_MESSAGE', 'unserializable frame');
        return;
      }
      if (typeof text !== 'string' || Buffer.byteLength(text, 'utf8') > MAX_FRAME_BYTES) {
        sendError(socket, 'PAYLOAD_TOO_LARGE', `frame exceeds ${MAX_FRAME_BYTES}-byte limit`);
        return;
      }

      let parsed: any;
      try {
        parsed = JSON.parse(text);
      } catch {
        sendError(socket, 'BAD_MESSAGE', 'invalid JSON');
        return;
      }

      const st = ensureEntry();
      if (!st) return;

      if (!st.joined && parsed && parsed.type === 'rejoin') {
        const rj = RejoinSchema.safeParse(parsed);
        if (!rj.success) {
          sendError(socket, 'REJOIN_DENIED', 'unknown, expired or wrong rejoin secret');
          socket.disconnect(true);
          return;
        }
        const existingSession = sessions.get(rj.data.playerId);
        const t = now();
        if (existingSession && !existingSession.socket && t - existingSession.goneAt > rejoinTtlMs) {
          sessions.delete(rj.data.playerId);
        }
        const live = sessions.get(rj.data.playerId);
        if (!live || !secretMatches(live.secret, rj.data.secret)) {
          sendError(socket, 'REJOIN_DENIED', 'unknown, expired or wrong rejoin secret');
          socket.disconnect(true);
          return;
        }
        const oldSocket = live.socket;
        if (oldSocket && oldSocket !== socket) {
          const oldEntry = clients.get(oldSocket);
          if (oldEntry) oldEntry.superseded = true;
          clients.delete(oldSocket);
          oldSocket.disconnect(true);
        }
        live.socket = socket;
        st.playerId = rj.data.playerId;
        st.name = live.name;
        st.joined = true;
        st.lastSnap = null;
        haunt.setConnected(st.playerId, true, t);
        emitFrame(socket, {
          type: 'joined',
          playerId: st.playerId,
          name: live.name,
          secret: live.secret,
          isHost: haunt.getSnapshot(st.playerId).haunt.host === st.playerId,
          roomId: activePackage.roomId,
          mapRevision: activePackage.mapRevision,
          rejoined: true,
        });
        broadcastSnapshots(true);
        return;
      }

      if (!st.joined) {
        const join = JoinSchema.safeParse(parsed);
        if (!join.success) {
          sendError(socket, 'BAD_JOIN', 'first frame must be join or rejoin');
          return;
        }
        const name = sanitizeName(join.data.name) || st.playerId;
        const added = haunt.addPlayer({ id: st.playerId, name });
        if (!added.ok) {
          sendError(socket, added.error.code, added.error.message);
          socket.disconnect(true);
          return;
        }
        const secret = crypto.randomBytes(24).toString('hex');
        st.name = name;
        st.joined = true;
        st.lastSnap = null;
        sessions.set(st.playerId, { playerId: st.playerId, name, secret, socket, goneAt: 0 });
        emitFrame(socket, {
          type: 'joined',
          playerId: st.playerId,
          name,
          secret,
          isHost: haunt.getSnapshot(st.playerId).haunt.host === st.playerId,
          roomId: activePackage.roomId,
          mapRevision: activePackage.mapRevision,
        });
        broadcastSnapshots(true);
        return;
      }

      const hauntParse = HauntSchema.safeParse(parsed);
      const parsedCmd = hauntParse.success ? hauntParse : CommandSchema.safeParse(parsed);
      if (!parsedCmd.success) {
        sendError(socket, 'BAD_COMMAND', 'command failed schema validation');
        return;
      }

      const t = now();
      const prevGen = haunt.engine._state.stopGeneration;
      const wasStopped = haunt.getPhase() === 'STOPPED';
      let result: any;
      try {
        result = haunt.dispatch(st.playerId, parsedCmd.data, t);
      } catch (error: any) {
        sendError(socket, 'INTERNAL', error?.message ?? 'server dispatch error');
        return;
      }
      if (!result.ok) {
        sendError(socket, result.error.code, result.error.message);
      } else if (result.replayed) {
        emitFrame(socket, { type: 'command-replayed', commandId: parsedCmd.data.commandId });
      } else {
        if (parsedCmd.data.type === 'allStop' && haunt.engine._state.stopGeneration !== prevGen) {
          const event = {
            triggeredBy: st.playerId,
            reason: 'all-stop',
            stopGeneration: haunt.engine._state.stopGeneration,
            timestamp: t,
          };
          io.emit('unifiedAllStop', event);
          options.onAllStop?.(event);
        } else if (parsedCmd.data.type === 'resume' && wasStopped && haunt.getPhase() !== 'STOPPED') {
          const event = {
            resumedBy: st.playerId,
            stopGeneration: haunt.engine._state.stopGeneration,
            timestamp: t,
          };
          io.emit('unifiedResumed', event);
          options.onResume?.(event);
        }
      }
      broadcastSnapshots(true);
    });

    socket.on('poseUpdate', (raw: unknown) => {
      if (!entry || !entry.joined) {
        socket.emit('poseError', { code: 'NOT_JOINED', message: 'Join before sending poses' });
        return;
      }
      const parsed = PoseUpdateSchema.safeParse(raw);
      if (!parsed.success) {
        socket.emit('poseError', { code: 'INVALID_POSE', message: 'Invalid poseUpdate payload' });
        return;
      }
      const sample = parsed.data;
      if (sample.frameId !== activePackage.frameId) {
        socket.emit('poseError', { code: 'FRAME_MISMATCH', message: 'Pose frameId does not match active RoomPackage v2' });
        sendError(socket, 'FRAME_MISMATCH', 'Pose frameId does not match active RoomPackage v2');
        return;
      }

      const t = now();
      entry.lastPose = {
        position: sample.position,
        ...(sample.rotation ? { rotation: sample.rotation } : {}),
        trackingState: sample.trackingState,
        timestampMs: sample.timestampMs,
      };
      poseDirty = true;

      haunt.setTrackingState(entry.playerId, sample.trackingState, t);

      const phase = haunt.getPhase();
      const moving = ['PREP', 'R1', 'BREATHER_1', 'R2', 'BREATHER_2', 'R3'].includes(phase);
      if (sample.trackingState === 'tracking' && moving && !haunt.isHostPaused()) {
        const playerState = haunt.engine._state.players.get(entry.playerId);
        if (playerState) {
          const resolved = resolveSpatialNode({
            currentNodeId: playerState.nodeId,
            position: sample.position,
            nodeBindings: activePackage.nodeBindings,
            graph: haunt.engine.getGraph(),
          });
          if (resolved.forbiddenWarning) {
            socket.emit('forbiddenZoneWarning', { nodeId: resolved.forbiddenWarning, timestamp: t });
          }
          if (resolved.changed) {
            haunt.dispatch(
              entry.playerId,
              {
                type: 'move',
                commandId: `pose-${++internalCmdCounter}`,
                stopGeneration: haunt.engine._state.stopGeneration,
                toNodeId: resolved.nodeId,
              },
              t,
            );
            broadcastSnapshots(true);
          }
        }
      }
      flushPartyPoses(false);
    });

    socket.on('disconnect', () => {
      if (!entry) return;
      clients.delete(socket);
      if (entry.joined && !entry.superseded) {
        const session = sessions.get(entry.playerId);
        if (session && session.socket === socket) {
          session.socket = null;
          session.goneAt = now();
        }
        haunt.setConnected(entry.playerId, false, now());
        broadcastSnapshots(true);
      }
    });
  });

  const tickTimer = setInterval(() => {
    haunt.advanceTo(now());
    broadcastSnapshots(false);
  }, tickMs);
  tickTimer.unref();

  return {
    haunt,
    getRoomPackage: () => activePackage,
    triggerUnifiedAllStop,
    close: () => {
      clearInterval(tickTimer);
      if (poseBroadcastTimer) {
        clearTimeout(poseBroadcastTimer);
        poseBroadcastTimer = null;
      }
      clients.clear();
    },
  };
}

export interface UnifiedLanServerOptions extends UnifiedHauntOptions {
  host?: string;
  port?: number;
  lanIp?: string;
  enableDiscovery?: boolean;
  udpDiscoveryPort?: number;
  enableMulticast?: boolean;
}

export interface UnifiedLanServer {
  app: Express;
  httpServer: HttpServer;
  io: IoServer;
  unified: UnifiedHauntHandle;
  discovery: LanDiscoveryBeacon | null;
  whenReady: Promise<{ port: number; udpPort: number | null }>;
  close: () => Promise<void>;
}

export function createUnifiedLanServer(options: UnifiedLanServerOptions = {}): UnifiedLanServer {
  const host = options.host ?? '127.0.0.1';
  const port = options.port ?? 0;
  const app = express();
  app.use('/api/rooms', express.json({ limit: '2mb' }));
  app.use(express.json());
  const httpServer = createServer(app);
  const io = new IoServer(httpServer, {
    serveClient: false,
    cors: { origin: false },
    transports: ['websocket', 'polling'],
  });
  const unified = registerUnifiedHaunt(app, io, options);

  let httpPort = port;
  const discovery = options.enableDiscovery
    ? createLanDiscoveryBeacon({
        httpPort: () => httpPort,
        lanIp: options.lanIp ?? host,
        udpPort: options.udpDiscoveryPort ?? 0,
        enableMulticast: options.enableMulticast ?? false,
        getMetadata: () => {
          const pkg = unified.getRoomPackage();
          return {
            roomId: pkg.roomId,
            frameId: pkg.frameId,
            mapRevision: pkg.mapRevision,
            phase: unified.haunt.getPhase(),
          };
        },
      })
    : null;

  app.get('/health', (_req, res) => {
    const pkg = unified.getRoomPackage();
    res.json({
      ok: true,
      protocolVersion: 2,
      roomId: pkg.roomId,
      mapRevision: pkg.mapRevision,
      phase: unified.haunt.getPhase(),
    });
  });

  const whenReady = (async () => {
    await new Promise<void>((resolveReady, rejectReady) => {
      httpServer.once('error', rejectReady);
      httpServer.listen(port, host, () => {
        httpServer.removeListener('error', rejectReady);
        resolveReady();
      });
    });
    const addr = httpServer.address();
    httpPort = addr && typeof addr === 'object' ? addr.port : port;
    const udpInfo = discovery ? await discovery.start() : null;
    return { port: httpPort, udpPort: udpInfo ? udpInfo.port : null };
  })();

  async function close(): Promise<void> {
    unified.close();
    if (discovery) await discovery.stop();
    io.disconnectSockets(true);
    await new Promise<void>((resolveClose) => io.close(() => resolveClose()));
    if (httpServer.listening) {
      await new Promise<void>((resolveClose) => httpServer.close(() => resolveClose()));
    }
  }

  return { app, httpServer, io, unified, discovery, whenReady, close };
}
