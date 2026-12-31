import { createServer } from "http";
import os from "node:os";
import express, { Request } from "express";
import QRCode from "qrcode";
import { Server } from "socket.io";
import { registerSocketHandlers, addPartyStopListener, triggerPartyAllStop } from "./socket.js";
import { safeParse, CreateRoomRequestSchema } from "./events.js";
import { closeDatabase, backupDatabase, getDatabasePath } from "./database.js";
import { getAllParties, getParty, createParty, authenticateDesktopController } from "./rooms.js";
import { CaptureStore } from "./capture-store.js";
import { registerDesktopRoutes, APPROVED_APKS } from "./desktop-routes.js";
import { mkdirSync, existsSync, statSync } from "fs";
import { join, dirname, resolve } from "path";
import { fileURLToPath } from "url";
import { MapRunnerImpl, MapRunner } from "./map-runner.js";
import { allowLanOrigin, AVAILABLE_HAUNTS, registerUnifiedHaunt } from "./unified-haunt.js";
import { startDirectorRuntime } from "./director-runtime.js";
import { createLanDiscoveryBeacon, type LanDiscoveryBeacon } from "./lan-discovery.js";

const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;
const HOST = process.env.HOST || "0.0.0.0";

const startupHaunt = AVAILABLE_HAUNTS.find(h => h === process.env.HAUNT_INVESTIGATION?.toLowerCase());
if (process.env.HAUNT_CASE_FILE === '1' && !startupHaunt && process.env.HAUNT_INVESTIGATION !== '0')
  throw new Error('Choose a Case File haunt from ' + AVAILABLE_HAUNTS.join(', '));
if (startupHaunt) console.log('[Case File] Starting', startupHaunt);
const app = express();
app.use('/api/captures/:setId/map-jobs/:jobId/tracking/:trackerId/localize',express.json({limit:'1500kb'}));
app.use('/api/rooms', express.json({ limit: '2mb' }));
app.use(express.json());

const httpServer = createServer(app);
const stopPlanner = startDirectorRuntime();
const io = new Server(httpServer, {
  allowRequest: allowLanOrigin,
  transports: ["websocket", "polling"],
});

// Initialize CaptureStore
const dbPath = getDatabasePath();
const mediaDir = join(dbPath, "..", "media");
if (!existsSync(mediaDir)) {
  mkdirSync(mediaDir, { recursive: true });
}
const captureStore = new CaptureStore({ databasePath: dbPath, mediaDirectory: mediaDir });

// App root with HAUNT_APP_ROOT override
const DEFAULT_APP_ROOT = fileURLToPath(new URL("../../", import.meta.url));
const appRoot = resolve(process.env.HAUNT_APP_ROOT || DEFAULT_APP_ROOT);

// Validate Python reconstruction environment
function validateReconstructionEnv(): { valid: boolean; error?: string; pythonPath?: string; checkpointPath?: string; encoderSourcePath?: string; maxFrames?: number; pipeline?: 'full-pass-sfm-tsdf' } {
  const backend = process.env.HAUNT_RECON_BACKEND;
  if (backend === 'room-splat') {
    throw new Error('HAUNT_RECON_BACKEND=room-splat is disabled: its MASt3R dependency has a noncommercial license. Use mapanything-apache.');
  }
  if (backend && backend !== 'mapanything-apache') {
    throw new Error('Unknown room reconstruction backend: ' + backend + '. Use mapanything-apache.');
  }
  const pythonPath = process.env.HAUNT_RECON_PYTHON;
  const checkpointPath = process.env.HAUNT_RECON_CHECKPOINT;
  const encoderSourcePath = process.env.HAUNT_RECON_ENCODER;
  const pipeline = process.env.HAUNT_RECON_PIPELINE;
  if (pipeline && pipeline !== 'sampled' && pipeline !== 'full-pass-sfm-tsdf') throw new Error('Unknown reconstruction pipeline.');

  if (![pythonPath, checkpointPath, encoderSourcePath].some(Boolean)) return { valid: false };
  if (!pythonPath || !checkpointPath || !encoderSourcePath) throw new Error("Incomplete reconstruction configuration: set HAUNT_RECON_PYTHON, HAUNT_RECON_CHECKPOINT and HAUNT_RECON_ENCODER together.");
  for (const required of [pythonPath, join(checkpointPath, "config.json"), join(checkpointPath, "model.safetensors"),
    join(encoderSourcePath, "hubconf.py"), join(appRoot, "reconstruction", pipeline === 'full-pass-sfm-tsdf' ? 'full_pass.py' : 'reconstruct.py')]) {
    if (!existsSync(required) || !statSync(required).isFile() || statSync(required).size === 0) {
      throw new Error(`Required reconstruction file is unavailable: ${required}`);
    }
  }

  let maxFrames = 12;
  if (process.env.HAUNT_RECON_MAX_FRAMES) {
    const parsed = Number(process.env.HAUNT_RECON_MAX_FRAMES);
    if (!Number.isInteger(parsed) || parsed < 4 || parsed > 48) {
      throw new Error('HAUNT_RECON_MAX_FRAMES must be an integer from 4 to 48');
    }
    maxFrames = parsed;
  }

  if (pipeline === 'full-pass-sfm-tsdf' && maxFrames > 12) throw new Error('Full-pass GPU batches support at most 12 views.');
  return { valid: true, pythonPath, checkpointPath, encoderSourcePath, maxFrames, ...(pipeline === 'full-pass-sfm-tsdf' ? {pipeline} : {}) };
}

const reconEnv = validateReconstructionEnv();
let mapRunner: MapRunner | null = null;
let backendConfigured = false;
let removePartyStopListener: (() => void) | null = null;

if (reconEnv.valid) {
  const legacyOutputRoot = join(dirname(dbPath), 'maps');
  const outputRoot = process.env.HAUNT_MAP_OUTPUT_ROOT ? resolve(process.env.HAUNT_MAP_OUTPUT_ROOT) : legacyOutputRoot;
  if (!existsSync(outputRoot)) {
    mkdirSync(outputRoot, { recursive: true });
  }

  const backend = 'mapanything-apache';
  const scriptPath = join(appRoot, 'reconstruction', reconEnv.pipeline ? 'full_pass.py' : 'reconstruct.py');

  mapRunner = new MapRunnerImpl({
    store: captureStore,
    pythonPath: reconEnv.pythonPath!,
    scriptPath,
    checkpointPath: reconEnv.checkpointPath!,
    encoderSourcePath: reconEnv.encoderSourcePath!,
    outputRoot,
    legacyOutputRoot,
    backend,
    maxFrames: reconEnv.maxFrames!,
    pipeline: reconEnv.pipeline,
    isPartyActive: (partyId: string) => {
      const party = getParty(partyId as any);
      return party !== undefined && party.phase !== "ended";
    },
  });

  mapRunner.start();
  backendConfigured = true;
  console.log(`[AR Party Horror] Reconstruction backend configured: ${reconEnv.pythonPath}`);
} else {
  console.log("[AR Party Horror] Reconstruction backend is not configured");
}

// Register desktop routes
function originCallback(req: Request) {
  if (process.env.PUBLIC_ORIGIN) {
    return process.env.PUBLIC_ORIGIN.replace(/\/$/, "");
  }
  const localIP = getLocalIP();
  const address = httpServer.address();
  const port = address && typeof address === 'object' ? address.port : (process.env.PORT ? parseInt(process.env.PORT, 10) : 3000);
  return `http://${localIP}:${port}`;
}
registerDesktopRoutes(app, io, captureStore, originCallback, mapRunner ?? undefined, appRoot,
  reconEnv.valid ? { backend: 'mapanything-apache', maxFrames: reconEnv.maxFrames!, pipeline: reconEnv.pipeline } : undefined,
  () => ({ phase: unifiedHaunt.haunt.getPhase(), roomPackage: unifiedHaunt.getRoomPackage(), players: unifiedHaunt.getPlayerCount() }));

// Register party stop listener to cancel map jobs & latch unified haunt ALL-STOP
let inUnifiedStop = false;
const unifiedHaunt = registerUnifiedHaunt(app, io, {
  appRoot,
  ...(startupHaunt ? { hauntType: startupHaunt } : {}),
  roomId: process.env.HAUNT_ROOM || 'minotaur-room-a',
  seed: Number.parseInt(process.env.HAUNT_SEED || '1', 10) || 1,
  hiveDbPath: join(dirname(dbPath), 'hive-mind.db'),
  styleCacheDir: join(dirname(dbPath), 'styles-cache'),
  authorizeEditor: (req) => {
    const auth = req.headers.authorization;
    if (!auth || !auth.startsWith('Bearer ')) return false;
    const token = auth.slice(7).trim();
    if (!token) return false;
    return getAllParties().some((p) => p.hostKind === 'desktop' && authenticateDesktopController(p.id, token) !== null);
  },
  onAllStop: ({ reason }) => {
    if (inUnifiedStop) return;
    inUnifiedStop = true;
    try {
      for (const party of getAllParties()) {
        mapRunner?.cancelParty(party.id);
        if (party.phase !== 'ended') {
          triggerPartyAllStop(io, party.id, party.hostId, reason);
        }
      }
    } finally {
      inUnifiedStop = false;
    }
  },
});

removePartyStopListener = addPartyStopListener((partyId: string) => {
  if (mapRunner) {
    mapRunner.cancelParty(partyId);
  }
  if (!inUnifiedStop) {
    inUnifiedStop = true;
    try {
      unifiedHaunt.triggerUnifiedAllStop(partyId, 'party-all-stop', { propagate: false });
    } finally {
      inUnifiedStop = false;
    }
  }
});

function getLocalIP(): string {
  const interfaces = os.networkInterfaces();
  const addresses = Object.entries(interfaces).flatMap(([name, values]) =>
    (values ?? []).filter(iface => iface.family === "IPv4" && !iface.internal)
      .map(iface => ({ name, address: iface.address }))
  );
  const privateAddress = (address: string) => /^10\.|^192\.168\.|^172\.(1[6-9]|2\d|3[01])\./.test(address);
  const virtualAdapter = /tailscale|wireguard|virtual|vethernet|docker|wsl|hyper-v|vpn/i;
  return addresses.find(iface => privateAddress(iface.address) && !virtualAdapter.test(iface.name))?.address
    ?? addresses.find(iface => privateAddress(iface.address))?.address
    ?? addresses[0]?.address
    ?? "127.0.0.1";
}

app.get("/health", (_req, res) => {
  res.json({ status: "ok", timestamp: Date.now() });
});

app.get("/join/:partyId", async (req, res) => {
  const { partyId } = req.params;
  const room = getParty(partyId as any);
  if (!room) {
    return res.status(404).send("Party not found");
  }

  const localIP = getLocalIP();
  const joinUrl = `http://${localIP}:${PORT}/socket.io/?partyId=${partyId}`;

  try {
    const qrSvg = await QRCode.toString(joinUrl, {
      type: "svg",
      width: 512,
      margin: 2,
      color: { dark: "#000000", light: "#ffffff" },
    });

    res.setHeader("Content-Type", "image/svg+xml");
    res.send(qrSvg);
  } catch (err) {
    console.error("QR generation error:", err);
    res.status(500).send("Failed to generate QR code");
  }
});

app.get("/party/:partyId/qr", async (req, res) => {
  const { partyId } = req.params;
  const room = getParty(partyId as any);
  if (!room) {
    return res.status(404).json({ error: "Party not found" });
  }

  const localIP = getLocalIP();
  const joinUrl = `http://${localIP}:${PORT}/join/${partyId}`;

  try {
    const qrSvg = await QRCode.toString(joinUrl, {
      type: "svg",
      width: 512,
      margin: 2,
      color: { dark: "#000000", light: "#ffffff" },
    });

    res.json({
      partyId,
      joinUrl,
      qrSvg,
      localIP,
      port: PORT,
    });
  } catch (err) {
    console.error("QR generation error:", err);
    res.status(500).json({ error: "Failed to generate QR code" });
  }
});

app.post("/party/create", async (req, res) => {
  const result = safeParse(CreateRoomRequestSchema, req.body);
  if (!result.success) {
    return res.status(400).json({ error: "Invalid input" });
  }

  const { hostName, frontCameraOptIn } = result.data;

  const response = createParty(hostName, frontCameraOptIn || false);

  if (!response.ok) {
    return res.status(500).json({ error: response.error });
  }

  const localIP = getLocalIP();
  const joinUrl = `http://${localIP}:${PORT}/join/${response.partyId}`;

  try {
    const qrSvg = await QRCode.toString(joinUrl, {
      type: "svg",
      width: 512,
      margin: 2,
      color: { dark: "#000000", light: "#ffffff" },
    });

    res.json({
      ...response,
      joinUrl,
      qrSvg,
      localIP,
      port: PORT,
    });
  } catch (err) {
    console.error("QR generation error:", err);
    res.status(500).json({ error: "Failed to generate QR code" });
  }
});

// Register socket handlers using shared default rooms instance
registerSocketHandlers(io);

let lanBeacon: LanDiscoveryBeacon | null = null;
httpServer.listen(PORT, HOST, () => {
  const localIP = getLocalIP();
  const address = httpServer.address();
  const listeningPort = address && typeof address === 'object' ? address.port : PORT;
  if (process.env.HAUNT_DISABLE_DISCOVERY !== '1') {
    lanBeacon = createLanDiscoveryBeacon({
      httpPort: listeningPort,
      lanIp: localIP,
      getMetadata: () => {
        const pkg = unifiedHaunt.getRoomPackage();
        return {
          roomId: pkg.roomId,
          frameId: pkg.frameId,
          mapRevision: pkg.mapRevision,
          phase: unifiedHaunt.haunt.getPhase(),
        };
      },
    });
    lanBeacon.start().catch(() => {
      // Discovery beacon is best-effort on restricted networks.
    });
  }
  console.log(`[AR Party Horror] Host server listening on ${HOST}:${listeningPort}`);
  console.log(`[AR Party Horror] LAN IP: ${localIP}:${listeningPort}`);
  for (const filename of [...APPROVED_APKS].reverse().filter((name) => /^haunt-p3-v\d+\.apk$/.test(name))) {
    if (!existsSync(join(appRoot, 'builds', 'android', filename))) continue;
    console.log(`[HAUNT] Case File APK: http://${localIP}:${listeningPort}/downloads/${filename}`);
    break;
  }
  console.log(`[AR Party Horror] Socket.IO ready`);
  console.log(`[AR Party Horror] LAN-only mode - no cloud dependencies`);
  console.log(`[AR Party Horror] QR endpoint: http://${localIP}:${listeningPort}/party/<CODE>/qr`);
  console.log(`[AR Party Horror] Create party: POST http://${localIP}:${listeningPort}/party/create`);
});

let shuttingDown = false;
async function shutdown(): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log("\n[AR Party Horror] Shutting down...");
  
  unifiedHaunt.close({ deferStorage: true });
  await stopPlanner?.();
  if (lanBeacon) {
    await lanBeacon.stop();
  }
  if (mapRunner) {
    mapRunner.close();
  }
  if (removePartyStopListener) {
    removePartyStopListener();
  }
  
  // Socket.IO also closes its attached HTTP server. Drain callbacks before closing SQLite.
  await io.close();
  unifiedHaunt.closeStorage();
  captureStore.close();
  try {
    await backupDatabase();
  } catch (error) {
    console.error("[AR Party Horror] Backup failed:", error);
    process.exitCode = 1;
  } finally {
    closeDatabase();
  }
}

process.on("SIGINT", async () => {
  await shutdown();
});

process.on("SIGTERM", async () => {
  await shutdown();
});

process.on("uncaughtException", (err) => {
  console.error("[AR Party Horror] Uncaught exception:", err);
  process.exitCode = 1;
  void shutdown();
});

process.on("unhandledRejection", (reason) => {
  console.error("[AR Party Horror] Unhandled rejection:", reason);
});

export { io, httpServer, app, unifiedHaunt };
