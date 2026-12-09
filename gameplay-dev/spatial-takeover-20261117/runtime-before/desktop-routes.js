import express from "express";
import QRCode from "qrcode";
import { createDesktopParty, authenticateDesktopController, getParty, } from "./rooms.js";
import { createRoomStateSnapshot } from "./views.js";
import { triggerPartyAllStop } from "./socket.js";
import { DESKTOP_HTML, CAPTURE_HTML, PLAYER_HTML } from "./desktop-pages.js";
import { MAP_VIEWER_JS } from "./map-viewer.js";
import { createRoomSceneRouter } from "./room-scene-routes.js";
import { join, dirname } from "path";
import { fileURLToPath } from "url";
const DEFAULT_MAX_CLIP_BYTES = 512 * 1024 * 1024;
const ALLOWED_VIDEO_MIME_TYPES = [
    "video/mp4",
    "video/webm",
    "video/quicktime",
    "video/x-msvideo",
    "video/x-matroska",
    "video/3gpp",
    "video/3gpp2",
];
function isLoopback(req) {
    const ip = req.socket.remoteAddress || "";
    return (ip === "127.0.0.1" ||
        ip === "::1" ||
        ip === "::ffff:127.0.0.1" ||
        ip.startsWith("::ffff:127.0.0."));
}
function requireLoopbackOrigin(req, res) {
    const origin = req.headers.origin;
    if (!origin)
        return true;
    const localPort = req.socket.localPort;
    const allowedOrigins = [
        `http://localhost:${localPort}`,
        `http://127.0.0.1:${localPort}`,
        `http://[::1]:${localPort}`,
    ];
    if (!allowedOrigins.includes(origin)) {
        res.status(403).json({ error: "Forbidden: invalid origin" });
        return false;
    }
    return true;
}
function getPublicOrigin(req) {
    if (process.env.PUBLIC_ORIGIN) {
        return process.env.PUBLIC_ORIGIN.replace(/\/$/, "");
    }
    const host = req.headers.host;
    const protocol = req.protocol || "http";
    if (host) {
        return `${protocol}://${host}`;
    }
    const localIP = getLocalIP();
    const port = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;
    return `http://${localIP}:${port}`;
}
function getLocalIP() {
    const os = require("os");
    const interfaces = os.networkInterfaces();
    for (const name of Object.keys(interfaces)) {
        for (const iface of interfaces[name] ?? []) {
            if (iface.family === "IPv4" && !iface.internal) {
                return iface.address;
            }
        }
    }
    return "127.0.0.1";
}
function requireLoopback(req, res) {
    if (!isLoopback(req)) {
        res.status(403).json({ error: "Forbidden: loopback only" });
        return false;
    }
    if (!requireLoopbackOrigin(req, res)) {
        return false;
    }
    return true;
}
function requireControllerAuth(req, res, requiredPartyId) {
    const auth = req.headers.authorization;
    if (!auth || !auth.startsWith("Bearer ")) {
        res.status(401).json({ error: "Unauthorized: missing or invalid Authorization header" });
        return null;
    }
    const token = auth.slice(7);
    const partyId = requiredPartyId || req.params.partyId;
    if (!partyId) {
        res.status(400).json({ error: "Missing partyId parameter" });
        return null;
    }
    const controllerId = authenticateDesktopController(partyId, token);
    if (!controllerId) {
        res.status(401).json({ error: "Unauthorized: invalid controller token" });
        return null;
    }
    return controllerId;
}
function requireUploadAuth(req, res, store) {
    const setId = req.params.setId;
    if (!setId) {
        res.status(400).json({ error: "Missing setId parameter" });
        return null;
    }
    const auth = req.headers.authorization;
    if (auth && auth.startsWith("Bearer ")) {
        const token = auth.slice(7);
        if (store.authenticateUpload(setId, token)) {
            const setInfo = store.getSet(setId);
            if (setInfo) {
                return { setId, partyId: setInfo.partyId };
            }
        }
    }
    const setInfo = store.getSet(setId);
    if (!setInfo) {
        res.status(404).json({ error: "Capture set not found" });
        return null;
    }
    if (!requireLoopback(req, res))
        return null;
    const controllerId = requireControllerAuth(req, res, setInfo.partyId);
    if (!controllerId)
        return null;
    const party = getParty(setInfo.partyId);
    if (!party || party.hostId !== controllerId) {
        res.status(403).json({ error: "Forbidden: controller not owner of this capture set" });
        return null;
    }
    return { setId, partyId: setInfo.partyId };
}
function decodeFilename(header) {
    if (!header)
        return null;
    try {
        const decoded = decodeURIComponent(header);
        const basename = decoded.split(/[/\\]/).pop() || "";
        if (!basename || basename.length > 255)
            return null;
        return basename;
    }
    catch {
        return null;
    }
}
function generateJoinQR(origin, partyId) {
    const joinUrl = `${origin}/player/${partyId}`;
    return QRCode.toString(joinUrl, {
        type: "svg",
        width: 256,
        margin: 2,
        color: { dark: "#000000", light: "#ffffff" },
    });
}
function generateUploadQR(origin, setId, uploadToken) {
    const uploadUrl = `${origin}/capture/${setId}#token=${encodeURIComponent(uploadToken)}`;
    return QRCode.toString(uploadUrl, {
        type: "svg",
        width: 256,
        margin: 2,
        color: { dark: "#000000", light: "#ffffff" },
    });
}
function addNoStoreHeaders(res) {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Referrer-Policy", "no-referrer");
}
export function registerDesktopRoutes(app, io, store, originCallback, runner, appRoot) {
    const mediaDir = store["mediaDirectory"];
    const resolvedAppRoot = appRoot ?? fileURLToPath(new URL("../../", import.meta.url));
    app.use('/api/captures/:setId/map-jobs/:jobId/room', createRoomSceneRouter((req, res) => {
        const auth = requireUploadAuth(req, res, store);
        if (!auth)
            return null;
        const job = store.getJob(req.params.jobId || '');
        if (!job || job.setId !== auth.setId) {
            res.status(404).json({ error: 'Room not found.' });
            return null;
        }
        const party = getParty(auth.partyId);
        if (!party || party.phase === 'ended' || job.status !== 'reconstruction_preview') {
            res.status(409).json({ error: 'Room is not available.' });
            return null;
        }
        const scene = runner?.getScenePath(job.jobId);
        if (!scene) {
            res.status(404).json({ error: 'Room files are unavailable.' });
            return null;
        }
        return dirname(scene);
    }));
    app.use('/api/map-jobs/:jobId/room', createRoomSceneRouter((req, res) => {
        if (!requireLoopback(req, res))
            return null;
        const job = store.getJob(req.params.jobId || ''), set = job && store.getSet(job.setId);
        if (!job || !set) {
            res.status(404).json({ error: 'Room not found.' });
            return null;
        }
        const controller = requireControllerAuth(req, res, set.partyId);
        if (!controller)
            return null;
        const party = getParty(set.partyId);
        if (!party || party.hostId !== controller || party.phase === 'ended' || job.status !== 'reconstruction_preview') {
            res.status(403).json({ error: 'Room is not available to this controller.' });
            return null;
        }
        const scene = runner?.getScenePath(job.jobId);
        if (!scene) {
            res.status(404).json({ error: 'Room files are unavailable.' });
            return null;
        }
        return dirname(scene);
    }));
    app.get("/api/room-mapper", (_req, res) => {
        addNoStoreHeaders(res);
        res.json({ app: "haunt-room-mapper", backendConfigured: !!runner });
    });
    app.get(["/host", "/map"], (_req, res) => {
        if (!isLoopback(_req)) {
            return res.status(403).send("Forbidden: desktop controls are loopback only");
        }
        addNoStoreHeaders(res);
        res.type('html').send(DESKTOP_HTML);
    });
    app.post("/api/desktop/parties", async (req, res) => {
        if (!requireLoopback(req, res))
            return;
        const { hostName } = req.body;
        if (!hostName || typeof hostName !== "string" || hostName.length > 20) {
            return res.status(400).json({ error: "hostName required, max 20 characters" });
        }
        const result = createDesktopParty(hostName);
        if (!result.ok || !result.partyId || !result.controllerToken || !result.controllerId) {
            return res.status(500).json({ error: result.error || "Failed to create desktop party" });
        }
        const origin = originCallback(req);
        const party = getParty(result.partyId);
        const snapshot = party ? createRoomStateSnapshot(party) : null;
        const joinQR = await generateJoinQR(origin, result.partyId);
        addNoStoreHeaders(res);
        res.json({
            partyId: result.partyId,
            controllerId: result.controllerId,
            controllerToken: result.controllerToken,
            room: snapshot,
            joinQR,
            backendConfigured: !!runner,
        });
    });
    app.get("/api/desktop/parties/:partyId", async (req, res) => {
        if (!requireLoopback(req, res))
            return;
        const controllerId = requireControllerAuth(req, res);
        if (!controllerId)
            return;
        const party = getParty(req.params.partyId);
        if (!party || party.hostId !== controllerId) {
            return res.status(404).json({ error: "Party not found or not owned by this controller" });
        }
        const snapshot = createRoomStateSnapshot(party);
        addNoStoreHeaders(res);
        res.json({ room: snapshot, backendConfigured: !!runner });
    });
    app.post("/api/desktop/parties/:partyId/captures", async (req, res) => {
        if (!requireLoopback(req, res))
            return;
        const controllerId = requireControllerAuth(req, res);
        if (!controllerId)
            return;
        const party = getParty(req.params.partyId);
        if (!party || party.hostId !== controllerId) {
            return res.status(404).json({ error: "Party not found or not owned by this controller" });
        }
        const { setId, uploadToken } = store.createSet(req.params.partyId);
        const origin = originCallback(req);
        const uploadQR = await generateUploadQR(origin, setId, uploadToken);
        const uploadUrl = `${origin}/capture/${setId}#token=${encodeURIComponent(uploadToken)}`;
        const nativeUploadUrl = `hauntmapper://capture?url=${encodeURIComponent(uploadUrl)}`;
        const nativeUploadQR = await QRCode.toString(nativeUploadUrl, { type: "svg", width: 256, margin: 2 });
        addNoStoreHeaders(res);
        res.json({ setId, uploadToken, uploadUrl, uploadQR, nativeUploadUrl, nativeUploadQR });
    });
    app.get("/api/captures/:setId", async (req, res) => {
        const authResult = requireUploadAuth(req, res, store);
        if (!authResult)
            return;
        const setInfo = store.getSet(authResult.setId);
        if (!setInfo) {
            return res.status(404).json({ error: "Capture set not found" });
        }
        addNoStoreHeaders(res);
        res.json({
            setId: setInfo.setId,
            partyId: setInfo.partyId,
            createdAt: setInfo.createdAt,
            revision: setInfo.revision,
            byteLength: setInfo.byteLength,
            clipCount: setInfo.clipCount,
            backendConfigured: !!runner,
            phase: getParty(setInfo.partyId)?.phase ?? "ended",
            latestJob: store.getLatestSetJob(setInfo.setId),
            clips: setInfo.clips?.map(c => ({
                clipId: c.clipId,
                filename: c.filename,
                contentType: c.contentType,
                byteLength: c.byteLength,
                createdAt: c.createdAt,
            })) || [],
        });
    });
    app.post("/api/captures/:setId/clips", async (req, res) => {
        const bearer = req.headers.authorization;
        if (!bearer?.startsWith("Bearer ") || !store.authenticateUpload(req.params.setId, bearer.slice(7))) {
            return res.status(401).json({ error: "Unauthorized upload capability" });
        }
        const authResult = requireUploadAuth(req, res, store);
        if (!authResult)
            return;
        const contentType = req.headers["content-type"] || "";
        const mimeMatch = contentType.match(/^([^;]+)/);
        const mimeType = (mimeMatch ? (mimeMatch[1] ?? "").trim() : contentType).toLowerCase();
        if (!mimeType) {
            return res.status(400).json({ error: "Content-Type header required" });
        }
        if (!ALLOWED_VIDEO_MIME_TYPES.includes(mimeType)) {
            return res.status(415).json({ error: "Unsupported Media Type: only video/* allowed" });
        }
        const filename = decodeFilename(req.headers["x-filename"]);
        if (!filename) {
            return res.status(400).json({ error: "X-Filename header required with valid basename" });
        }
        if (/[\x00-\x1f\x7f]/.test(filename)) {
            return res.status(400).json({ error: "Filename contains control characters" });
        }
        const contentLength = req.headers["content-length"];
        let declaredLength;
        if (contentLength !== undefined) {
            const length = Number(contentLength);
            if (!/^\d+$/.test(contentLength) || !Number.isSafeInteger(length) || length <= 0 || length > DEFAULT_MAX_CLIP_BYTES) {
                return res.status(413).json({ error: "Content-Length exceeds maximum allowed" });
            }
            declaredLength = length;
        }
        try {
            const clip = await store.addClip(authResult.setId, {
                filename,
                contentType: mimeType,
                stream: req,
                declaredLength,
            });
            res.status(201).json({
                clipId: clip.clipId,
                filename: clip.filename,
                contentType: clip.contentType,
                byteLength: clip.byteLength,
                createdAt: clip.createdAt,
            });
        }
        catch (err) {
            if (req.aborted || res.destroyed)
                return;
            if (err.message?.includes("exceeds maximum byte limit") || err.message?.includes("Content-Length exceeds")) {
                return res.status(413).json({ error: err.message });
            }
            if (err.message?.includes("Empty clip not allowed")) {
                return res.status(400).json({ error: err.message });
            }
            console.error("Clip upload error:", err);
            if (!res.headersSent) {
                res.status(500).json({ error: "Upload failed" });
            }
        }
    });
    // The private phone link may build/read maps only for its own capture set.
    app.post("/api/captures/:setId/map-jobs", (req, res) => {
        const auth = requireUploadAuth(req, res, store);
        if (!auth)
            return;
        addNoStoreHeaders(res);
        if (!runner)
            return res.status(503).json({ error: "Room mapping is unavailable. Start Room Mapper on the PC, then retry." });
        const party = getParty(auth.partyId);
        if (!party || party.phase === "ended")
            return res.status(409).json({ error: "Session ended. Scan a new room QR on the PC." });
        const set = store.getSet(auth.setId);
        if (!set.clipCount || set.clipCount > 3)
            return res.status(400).json({ error: "Use 1 to 3 overlapping room videos." });
        let job = store.createJob(auth.setId);
        if (job.status === "failed" || job.status === "cancelled")
            job = store.retryJob(job.jobId);
        runner.enqueue(job.jobId);
        res.json(job);
    });
    app.get("/api/captures/:setId/map-jobs/:jobId/scene", (req, res) => {
        const auth = requireUploadAuth(req, res, store);
        if (!auth)
            return;
        addNoStoreHeaders(res);
        const job = store.getJob(req.params.jobId);
        if (!job || job.setId !== auth.setId)
            return res.status(404).json({ error: "Map not found for this room." });
        const party = getParty(auth.partyId);
        if (!party || party.phase === "ended" || job.status !== "reconstruction_preview")
            return res.status(409).json({ error: "Map is not available." });
        const scenePath = runner?.getScenePath(job.jobId);
        if (!scenePath)
            return res.status(404).json({ error: "Map file is unavailable. Retry the map on the PC." });
        res.setHeader("Content-Type", "model/gltf-binary");
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.setHeader("Content-Disposition", 'attachment; filename="haunt-room-' + auth.partyId + '.glb"');
        res.sendFile(scenePath);
    });
    app.post("/api/desktop/parties/:partyId/map-jobs", async (req, res) => {
        if (!requireLoopback(req, res))
            return;
        const controllerId = requireControllerAuth(req, res);
        if (!controllerId)
            return;
        const party = getParty(req.params.partyId);
        if (!party || party.hostId !== controllerId) {
            return res.status(404).json({ error: "Party not found or not owned by this controller" });
        }
        if (party.phase === "ended") {
            return res.status(409).json({ error: "Party has ended" });
        }
        const { setId } = req.body;
        if (!setId || typeof setId !== "string") {
            return res.status(400).json({ error: "setId required" });
        }
        const setInfo = store.getSet(setId);
        if (!setInfo || setInfo.partyId !== req.params.partyId) {
            return res.status(400).json({ error: "Capture set not found or does not belong to this party" });
        }
        if ((setInfo.clipCount || 0) < 1) {
            return res.status(400).json({ error: "Capture set must contain at least one clip" });
        }
        if (runner && (setInfo.clipCount || 0) > 3) {
            return res.status(400).json({ error: "Capture set has more than 3 clips" });
        }
        const job = store.createJob(setId);
        if (runner) {
            runner.enqueue(job.jobId);
        }
        addNoStoreHeaders(res);
        res.json({ jobId: job.jobId, setId: job.setId, status: job.status, createdAt: job.createdAt, revision: job.revision, partyId: setInfo.partyId, backendConfigured: !!runner });
    });
    app.get("/api/map-jobs/:jobId", async (req, res) => {
        if (!requireLoopback(req, res))
            return;
        const job = store.getJob(req.params.jobId);
        if (!job) {
            return res.status(404).json({ error: "Job not found" });
        }
        const setInfo = store.getSet(job.setId);
        if (!setInfo) {
            return res.status(404).json({ error: "Associated capture set not found" });
        }
        const jobPartyId = setInfo.partyId;
        const controllerId = requireControllerAuth(req, res, jobPartyId);
        if (!controllerId)
            return;
        const party = getParty(jobPartyId);
        if (!party || party.hostId !== controllerId) {
            return res.status(403).json({ error: "Forbidden: controller not owner of this job's party" });
        }
        addNoStoreHeaders(res);
        res.json({ ...job, backendConfigured: !!runner });
    });
    app.post("/api/map-jobs/:jobId/cancel", async (req, res) => {
        if (!requireLoopback(req, res))
            return;
        const job = store.getJob(req.params.jobId);
        if (!job) {
            return res.status(404).json({ error: "Job not found" });
        }
        const setInfo = store.getSet(job.setId);
        if (!setInfo) {
            return res.status(404).json({ error: "Associated capture set not found" });
        }
        const jobPartyId = setInfo.partyId;
        const controllerId = requireControllerAuth(req, res, jobPartyId);
        if (!controllerId)
            return;
        const party = getParty(jobPartyId);
        if (!party || party.hostId !== controllerId) {
            return res.status(403).json({ error: "Forbidden: controller not owner of this job's party" });
        }
        if (runner) {
            runner.cancel(req.params.jobId);
        }
        else {
            store.cancelJob(req.params.jobId);
        }
        const updated = store.getJob(req.params.jobId);
        addNoStoreHeaders(res);
        res.json(updated);
    });
    app.post("/api/map-jobs/:jobId/retry", async (req, res) => {
        if (!requireLoopback(req, res))
            return;
        const job = store.getJob(req.params.jobId);
        if (!job) {
            return res.status(404).json({ error: "Job not found" });
        }
        const setInfo = store.getSet(job.setId);
        if (!setInfo) {
            return res.status(404).json({ error: "Associated capture set not found" });
        }
        const jobPartyId = setInfo.partyId;
        const controllerId = requireControllerAuth(req, res, jobPartyId);
        if (!controllerId)
            return;
        const party = getParty(jobPartyId);
        if (!party || party.hostId !== controllerId) {
            return res.status(403).json({ error: "Forbidden: controller not owner of this job's party" });
        }
        if (party.phase === "ended") {
            return res.status(409).json({ error: "Party has ended" });
        }
        const updated = store.retryJob(req.params.jobId);
        if (!updated) {
            return res.status(404).json({ error: "Job not found" });
        }
        if (runner) {
            runner.enqueue(req.params.jobId);
        }
        addNoStoreHeaders(res);
        res.json({ ...updated, backendConfigured: !!runner });
    });
    app.post("/api/desktop/parties/:partyId/stop", async (req, res) => {
        if (!requireLoopback(req, res))
            return;
        const controllerId = requireControllerAuth(req, res);
        if (!controllerId)
            return;
        const party = getParty(req.params.partyId);
        if (!party || party.hostId !== controllerId) {
            return res.status(404).json({ error: "Party not found or not owned by this controller" });
        }
        const { reason } = req.body;
        if (!reason || typeof reason !== "string" || reason.length > 200) {
            return res.status(400).json({ error: "reason required, max 200 characters" });
        }
        triggerPartyAllStop(io, req.params.partyId, controllerId, reason);
        const updatedParty = getParty(req.params.partyId);
        const snapshot = updatedParty ? createRoomStateSnapshot(updatedParty) : null;
        addNoStoreHeaders(res);
        res.json({ room: snapshot, ended: true });
    });
    // Serve map viewer assets
    app.get("/assets/map-viewer.mjs", (_req, res) => {
        addNoStoreHeaders(res);
        res.setHeader("Content-Type", "application/javascript");
        res.send(MAP_VIEWER_JS);
    });
    app.get('/assets/room-editor.mjs', (_req, res) => {
        addNoStoreHeaders(res);
        res.type('application/javascript').sendFile(join(resolvedAppRoot, 'host', 'src', 'room-editor.mjs'));
    });
    app.get('/assets/room-paint.mjs', (_req, res) => {
        addNoStoreHeaders(res);
        res.type('application/javascript').sendFile(join(resolvedAppRoot, 'host', 'src', 'room-paint.mjs'));
    });
    app.get('/assets/gaussian-splats-3d.module.js', (_req, res) => {
        res.type('application/javascript').sendFile(join(resolvedAppRoot, 'host', 'assets', 'gaussian-splats-3d.module.js'));
    });
    app.get("/assets/camera-orbit-follow.js", (_req, res) => {
        addNoStoreHeaders(res);
        res.setHeader("Content-Type", "application/javascript");
        res.sendFile(join(resolvedAppRoot, "gameplay-dev", "asset-lab", "sources", "camera-orbit-follow.js"));
    });
    // Serve three.js from vendor
    app.use("/assets/three", express.static(join(resolvedAppRoot, "gameplay-dev", "asset-lab", "vendor", "three")));
    // Scene endpoint for reconstruction preview
    app.get("/api/map-jobs/:jobId/scene", async (req, res) => {
        if (!requireLoopback(req, res))
            return;
        const job = store.getJob(req.params.jobId);
        if (!job) {
            return res.status(404).json({ error: "Job not found" });
        }
        const setInfo = store.getSet(job.setId);
        if (!setInfo) {
            return res.status(404).json({ error: "Associated capture set not found" });
        }
        const jobPartyId = setInfo.partyId;
        const controllerId = requireControllerAuth(req, res, jobPartyId);
        if (!controllerId)
            return;
        const party = getParty(jobPartyId);
        if (!party || party.hostId !== controllerId) {
            return res.status(403).json({ error: "Forbidden: controller not owner of this job's party" });
        }
        // Preview only - reject if not reconstruction_preview
        if (job.status !== "reconstruction_preview") {
            return res.status(409).json({ error: "Preview not available" });
        }
        if (!runner) {
            return res.status(409).json({ error: "Reconstruction backend not configured" });
        }
        const scenePath = runner.getScenePath(req.params.jobId);
        if (!scenePath) {
            return res.status(404).json({ error: "Scene not found" });
        }
        addNoStoreHeaders(res);
        res.setHeader("Content-Type", "model/gltf-binary");
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.sendFile(scenePath);
    });
    app.get("/capture/:setId", (req, res) => {
        addNoStoreHeaders(res);
        res.type('html').send(CAPTURE_HTML);
    });
    app.get("/player/:partyId", (req, res) => {
        addNoStoreHeaders(res);
        res.type('html').send(PLAYER_HTML);
    });
    app.get("/", (req, res) => {
        if (isLoopback(req)) {
            res.redirect("/host");
        }
        else {
            res.redirect("/player/invalid");
        }
    });
}
//# sourceMappingURL=desktop-routes.js.map