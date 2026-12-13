import { createServer } from "http";
import os from "node:os";
import express from "express";
import QRCode from "qrcode";
import { Server } from "socket.io";
import { registerSocketHandlers, addPartyStopListener } from "./socket.js";
import { safeParse, CreateRoomRequestSchema } from "./events.js";
import { closeDatabase, backupDatabase, getDatabasePath } from "./database.js";
import { getParty, createParty } from "./rooms.js";
import { CaptureStore } from "./capture-store.js";
import { registerDesktopRoutes } from "./desktop-routes.js";
import { mkdirSync, existsSync, statSync } from "fs";
import { join, dirname, resolve } from "path";
import { fileURLToPath } from "url";
import { MapRunnerImpl } from "./map-runner.js";
const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;
const HOST = process.env.HOST || "0.0.0.0";
const app = express();
app.use(express.json());
const httpServer = createServer(app);
const io = new Server(httpServer, {
    cors: {
        origin: "*",
        methods: ["GET", "POST"],
    },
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
function validateReconstructionEnv() {
    const pythonPath = process.env.HAUNT_RECON_PYTHON;
    const checkpointPath = process.env.HAUNT_RECON_CHECKPOINT;
    const encoderSourcePath = process.env.HAUNT_RECON_ENCODER;
    if (![pythonPath, checkpointPath, encoderSourcePath].some(Boolean))
        return { valid: false };
    if (!pythonPath || !checkpointPath || !encoderSourcePath)
        throw new Error("Incomplete reconstruction configuration: set HAUNT_RECON_PYTHON, HAUNT_RECON_CHECKPOINT and HAUNT_RECON_ENCODER together.");
    for (const required of [pythonPath, join(checkpointPath, "config.json"), join(checkpointPath, "model.safetensors"),
        join(encoderSourcePath, "hubconf.py"), join(appRoot, "reconstruction", "reconstruct.py")]) {
        if (!existsSync(required) || !statSync(required).isFile() || statSync(required).size === 0) {
            throw new Error(`Required reconstruction file is unavailable: ${required}`);
        }
    }
    const splat = process.env.HAUNT_RECON_BACKEND === 'room-splat';
    if (process.env.HAUNT_RECON_BACKEND && !['mapanything-apache', 'room-splat'].includes(process.env.HAUNT_RECON_BACKEND)) {
        throw new Error('Unknown room reconstruction backend.');
    }
    if (splat) {
        const repos = process.env.HAUNT_REPOS_ROOT || 'D:/Repos';
        const mast = process.env.HAUNT_MAST3R_CHECKPOINT || join(os.homedir(), '.cache', 'haunt', 'mast3r', 'MASt3R_ViTLarge_BaseDecoder_512_catmlpdpt_metric.pth');
        for (const required of [mast, join(appRoot, 'reconstruction', 'room_scene.py'),
            join(appRoot, 'reconstruction', 'tools', 'brush-v0.3.0', 'brush_app.exe'),
            join(os.homedir(), '.cache', 'haunt', 'segformer-b0-ade20k', 'model.safetensors'),
            join(repos, 'roomsplat', 'roomsplat', 'pipeline', 'poses.py'),
            join(repos, 'mast3r', 'mast3r', 'model.py'),
            join(repos, 'Video-to-3D-Reconstruction', 'semantic_lifter.py'),
            join(repos, 'gaussian-interior-editor', 'scripts', 'ancrage.py'),
            join(repos, 'splat-room-edit', 'scripts', 'recolor.py'),
            join(repos, 'rtsm', 'rtsm', 'stores', 'working_memory.py'),
            join(repos, 'vid2scene', 'vid2scene_core', 'reduce_colmap_points.py')]) {
            if (!existsSync(required) || !statSync(required).isFile() || statSync(required).size === 0)
                throw new Error('Room splat component unavailable: ' + required);
        }
    }
    let maxFrames = splat ? 64 : 24;
    if (process.env.HAUNT_RECON_MAX_FRAMES) {
        const parsed = Number(process.env.HAUNT_RECON_MAX_FRAMES);
        if (!Number.isInteger(parsed) || parsed < 4 || parsed > (splat ? 96 : 48)) {
            throw new Error('HAUNT_RECON_MAX_FRAMES must be an integer from 4 to ' + (splat ? 96 : 48));
        }
        maxFrames = parsed;
    }
    return { valid: true, pythonPath, checkpointPath, encoderSourcePath, maxFrames };
}
const reconEnv = validateReconstructionEnv();
let mapRunner = null;
let backendConfigured = false;
let removePartyStopListener = null;
if (reconEnv.valid) {
    const legacyOutputRoot = join(dirname(dbPath), 'maps');
    const outputRoot = process.env.HAUNT_MAP_OUTPUT_ROOT ? resolve(process.env.HAUNT_MAP_OUTPUT_ROOT) : legacyOutputRoot;
    if (!existsSync(outputRoot)) {
        mkdirSync(outputRoot, { recursive: true });
    }
    const backend = process.env.HAUNT_RECON_BACKEND === 'room-splat' ? 'room-splat' : 'mapanything-apache';
    const scriptPath = join(appRoot, 'reconstruction', backend === 'room-splat' ? 'room_scene.py' : 'reconstruct.py');
    mapRunner = new MapRunnerImpl({
        store: captureStore,
        pythonPath: reconEnv.pythonPath,
        scriptPath,
        checkpointPath: reconEnv.checkpointPath,
        encoderSourcePath: reconEnv.encoderSourcePath,
        outputRoot,
        legacyOutputRoot,
        backend,
        maxFrames: reconEnv.maxFrames,
        isPartyActive: (partyId) => {
            const party = getParty(partyId);
            return party !== undefined && party.phase !== "ended";
        },
    });
    mapRunner.start();
    backendConfigured = true;
    console.log(`[AR Party Horror] Reconstruction backend configured: ${reconEnv.pythonPath}`);
}
else {
    console.log("[AR Party Horror] Reconstruction backend is not configured");
}
// Register desktop routes
function originCallback(req) {
    if (process.env.PUBLIC_ORIGIN) {
        return process.env.PUBLIC_ORIGIN.replace(/\/$/, "");
    }
    const localIP = getLocalIP();
    const address = httpServer.address();
    const port = address && typeof address === 'object' ? address.port : (process.env.PORT ? parseInt(process.env.PORT, 10) : 3000);
    return `http://${localIP}:${port}`;
}
registerDesktopRoutes(app, io, captureStore, originCallback, mapRunner ?? undefined, appRoot);
// Register party stop listener to cancel map jobs
removePartyStopListener = addPartyStopListener((partyId) => {
    if (mapRunner) {
        mapRunner.cancelParty(partyId);
    }
});
function getLocalIP() {
    const interfaces = os.networkInterfaces();
    const addresses = Object.entries(interfaces).flatMap(([name, values]) => (values ?? []).filter(iface => iface.family === "IPv4" && !iface.internal)
        .map(iface => ({ name, address: iface.address })));
    const privateAddress = (address) => /^10\.|^192\.168\.|^172\.(1[6-9]|2\d|3[01])\./.test(address);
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
    const room = getParty(partyId);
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
    }
    catch (err) {
        console.error("QR generation error:", err);
        res.status(500).send("Failed to generate QR code");
    }
});
app.get("/party/:partyId/qr", async (req, res) => {
    const { partyId } = req.params;
    const room = getParty(partyId);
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
    }
    catch (err) {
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
    }
    catch (err) {
        console.error("QR generation error:", err);
        res.status(500).json({ error: "Failed to generate QR code" });
    }
});
// Register socket handlers using shared default rooms instance
registerSocketHandlers(io);
httpServer.listen(PORT, HOST, () => {
    const localIP = getLocalIP();
    console.log(`[AR Party Horror] Host server listening on ${HOST}:${PORT}`);
    console.log(`[AR Party Horror] LAN IP: ${localIP}:${PORT}`);
    console.log(`[AR Party Horror] Socket.IO ready`);
    console.log(`[AR Party Horror] LAN-only mode - no cloud dependencies`);
    console.log(`[AR Party Horror] QR endpoint: http://${localIP}:${PORT}/party/<CODE>/qr`);
    console.log(`[AR Party Horror] Create party: POST http://${localIP}:${PORT}/party/create`);
});
async function shutdown() {
    console.log("\n[AR Party Horror] Shutting down...");
    if (mapRunner) {
        mapRunner.close();
    }
    if (removePartyStopListener) {
        removePartyStopListener();
    }
    captureStore.close();
    backupDatabase();
    closeDatabase();
    io.close();
    httpServer.close();
    process.exit(0);
}
process.on("SIGINT", async () => {
    await shutdown();
});
process.on("SIGTERM", async () => {
    await shutdown();
});
process.on("uncaughtException", (err) => {
    console.error("[AR Party Horror] Uncaught exception:", err);
    mapRunner?.close();
    removePartyStopListener?.();
    captureStore.close();
    backupDatabase();
    closeDatabase();
    process.exit(1);
});
process.on("unhandledRejection", (reason) => {
    console.error("[AR Party Horror] Unhandled rejection:", reason);
});
export { io, httpServer, app };
//# sourceMappingURL=server.js.map