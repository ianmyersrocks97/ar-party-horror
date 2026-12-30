import express, { Request, Response, Express } from "express";
import { Server as SocketIOServer } from "socket.io";
import QRCode from "qrcode";
import { CaptureStore } from "./capture-store.js";
import { MapRunner } from "./map-runner.js";
import {
  createDesktopParty,
  authenticateDesktopController,
  getParty,
  type Room,
} from "./rooms.js";
import { createRoomStateSnapshot } from "./views.js";
import { triggerPartyAllStop, addPartyStopListener } from "./socket.js";
import { registerRoomLocationRoutes } from './location-routes.js';
import { registerGameplayPairing, type ActiveRoom } from './gameplay-pairing.js';
import { DESKTOP_HTML, CAPTURE_HTML, PLAYER_HTML } from "./desktop-pages.js";
import { MAP_VIEWER_JS } from "./map-viewer.js";
import { lanPage } from "./lan-page.js";
import { createRoomSceneRouter } from "./room-scene-routes.js";
import { readFileSync, existsSync } from "fs";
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

function isLoopback(req: Request): boolean {
  const ip = req.socket.remoteAddress || "";
  return (
    ip === "127.0.0.1" ||
    ip === "::1" ||
    ip === "::ffff:127.0.0.1" ||
    ip.startsWith("::ffff:127.0.0.")
  );
}

function requireLoopbackOrigin(req: Request, res: Response): boolean {
  const origin = req.headers.origin;
  if (!origin) return true;
  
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

function getPublicOrigin(req: Request): string {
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

function getLocalIP(): string {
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

function requireLoopback(req: Request, res: Response): boolean {
  if (!isLoopback(req)) {
    res.status(403).json({ error: "Forbidden: loopback only" });
    return false;
  }
  if (!requireLoopbackOrigin(req, res)) {
    return false;
  }
  return true;
}

function requireControllerAuth(req: Request, res: Response, requiredPartyId?: string): string | null {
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

function requireUploadAuth(req: Request, res: Response, store: CaptureStore): { setId: string; partyId: string } | null {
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
  
  if (!requireLoopback(req, res)) return null;
  const controllerId = requireControllerAuth(req, res, setInfo.partyId);
  if (!controllerId) return null;
  
  const party = getParty(setInfo.partyId as any);
  if (!party || party.hostId !== controllerId) {
    res.status(403).json({ error: "Forbidden: controller not owner of this capture set" });
    return null;
  }
  
  return { setId, partyId: setInfo.partyId };
}

function decodeFilename(header: string | undefined): string | null {
  if (!header) return null;
  try {
    const decoded = decodeURIComponent(header);
    const basename = decoded.split(/[/\\]/).pop() || "";
    if (!basename || basename.length > 255) return null;
    return basename;
  } catch {
    return null;
  }
}

function generateJoinQR(origin: string, partyId: string): Promise<string> {
  const joinUrl = `${origin}/player/${partyId}`;
  return QRCode.toString(joinUrl, {
    type: "svg",
    width: 256,
    margin: 2,
    color: { dark: "#000000", light: "#ffffff" },
  });
}

function generateUploadQR(origin: string, setId: string, uploadToken: string): Promise<string> {
  const uploadUrl = `${origin}/capture/${setId}#token=${encodeURIComponent(uploadToken)}`;
  return QRCode.toString(uploadUrl, {
    type: "svg",
    width: 256,
    margin: 2,
    color: { dark: "#000000", light: "#ffffff" },
  });
}

function addNoStoreHeaders(res: Response): void {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Content-Type-Options", "nosniff");
}

/** The only APKs this host serves. A new build is downloadable once a person adds its name here; never list the folder. */
export const APPROVED_APKS: readonly string[] = [
  'haunt-v6-location-test.apk', 'haunt-v7-full-pass-test.apk', 'haunt-p3.apk', 'haunt-p3-v37.apk',
  'haunt-p3-v38.apk', 'haunt-p3-v39.apk', 'haunt-p3-v40.apk', 'haunt-p3-v41.apk',
  'haunt-p3-v42.apk', 'haunt-p3-v43.apk', 'haunt-p3-v44.apk', 'haunt-p3-v45.apk',
  'haunt-p3-v46.apk', 'haunt-p3-v47.apk', 'haunt-p3-v48.apk', 'haunt-p3-v49.apk',
  'haunt-p3-v50.apk', 'haunt-p3-v51.apk', 'haunt-p3-v52.apk',
];

export function registerDesktopRoutes(
  app: Express,
  io: SocketIOServer,
  store: CaptureStore,
  originCallback: (req: Request) => string,
  runner?: MapRunner,
  appRoot?: string,
  reconstructionConfig?: { backend: 'mapanything-apache'; maxFrames: number; pipeline?: 'full-pass-sfm-tsdf' },
  activeRoom?: ActiveRoom
): void {
  const mediaDir = store["mediaDirectory"] as string;
  const resolvedAppRoot = appRoot ?? fileURLToPath(new URL("../../", import.meta.url));

  const resolveCaptureMap = (req:Request, res:Response, authorize=true) => {
    const auth = authorize ? requireUploadAuth(req, res, store) : store.getSet(req.params.setId || '');
    if (!auth) { if(!authorize)res.status(404).json({error:'Room not found.'}); return null; }
    const job = store.getJob(req.params.jobId || '');
    if (!job || job.setId !== auth.setId) { res.status(404).json({ error: 'Room not found.' }); return null; }
    const party = getParty(auth.partyId as any);
    if (!party || party.phase === 'ended' || job.status !== 'reconstruction_preview') {
      res.status(409).json({ error: 'Room is not available.' }); return null;
    }
    const scene = runner?.getScenePath(job.jobId);
    if (!scene) { res.status(404).json({ error: 'Room files are unavailable.' }); return null; }
    return {output:dirname(scene),partyId:auth.partyId};
  };
  const resolveDesktopMap=(req:Request,res:Response,authorize=true)=>{
    if (!requireLoopback(req, res)) return null;
    const job = store.getJob(req.params.jobId || ''), set = job && store.getSet(job.setId);
    if (!job || !set) { res.status(404).json({ error: 'Room not found.' }); return null; }
    const controller = authorize ? requireControllerAuth(req, res, set.partyId) : null;
    if (authorize && !controller) return null;
    const party = getParty(set.partyId as any);
    if (!party || (authorize && party.hostId !== controller) || party.phase === 'ended' || job.status !== 'reconstruction_preview') {
      res.status(403).json({ error: 'Room is not available to this controller.' }); return null;
    }
    const scene = runner?.getScenePath(job.jobId);
    if (!scene) { res.status(404).json({ error: 'Room files are unavailable.' }); return null; }
    return {output:dirname(scene),partyId:set.partyId};
  };
  const phonePairing = registerGameplayPairing(app, {
    store, activeRoom, origin: originCallback, noStore: addNoStoreHeaders, resolveDesktopMap,
  });
  const locationRoutes=registerRoomLocationRoutes(app,{resolveMap:(req,res,authorize)=>{
    const map=req.params.setId?resolveCaptureMap(req,res,authorize):resolveDesktopMap(req,res,authorize);
    if(!map)return null;
    const job=store.getJob(req.params.jobId || '');
    const latest=job&&store.getLatestSetJob(job.setId);
    if(latest?.status==='reconstruction_preview'&&latest.jobId!==job?.jobId){
      res.status(409).json({error:'A newer room map is ready. Reconnect this phone to the current map.'});return null;
    }
    return map;
  },
    phoneRegistrationFrame:phonePairing.registrationFrame,
    routePrefixes:['/api/captures/:setId/map-jobs/:jobId','/api/map-jobs/:jobId'],appRoot:resolvedAppRoot,python:process.env.HAUNT_RECON_PYTHON,
    stopParty:partyId=>{const party=getParty(partyId as any);if(party)triggerPartyAllStop(io,party.id,party.hostId,'ALL STOP from a connected location phone.');}});
  const removeLocationStop=addPartyStopListener(locationRoutes.stopParty);
  io.httpServer?.once('close',()=>{removeLocationStop();locationRoutes.close();phonePairing.close();});
  app.use('/api/captures/:setId/map-jobs/:jobId/room', createRoomSceneRouter((req, res) => {
    return resolveCaptureMap(req,res)?.output??null;
  }));
  app.use('/api/map-jobs/:jobId/room', createRoomSceneRouter((req, res) => {
    if (!requireLoopback(req, res)) return null;
    const job = store.getJob(req.params.jobId || ''), set = job && store.getSet(job.setId);
    if (!job || !set) { res.status(404).json({ error: 'Room not found.' }); return null; }
    const controller = requireControllerAuth(req, res, set.partyId);
    if (!controller) return null;
    const party = getParty(set.partyId as any);
    if (!party || party.hostId !== controller || party.phase === 'ended' || job.status !== 'reconstruction_preview') {
      res.status(403).json({ error: 'Room is not available to this controller.' }); return null;
    }
    const scene = runner?.getScenePath(job.jobId);
    if (!scene) { res.status(404).json({ error: 'Room files are unavailable.' }); return null; }
    return dirname(scene);
  }));

  app.get("/api/room-mapper", (_req, res) => {
    addNoStoreHeaders(res);
    res.json({ app: "haunt-room-mapper", backendConfigured: !!runner,
      reconstructionBackend: runner ? reconstructionConfig?.backend ?? null : null,
      maxFrames: runner && !reconstructionConfig?.pipeline ? reconstructionConfig?.maxFrames ?? null : null,
      reconstructionPipeline: runner ? reconstructionConfig?.pipeline ?? 'sampled' : null,
      gpuBatchViews: runner && reconstructionConfig?.pipeline ? reconstructionConfig.maxFrames : null,
      frameSelection: runner && reconstructionConfig?.pipeline ? 'decode-every-frame-sharpest-time-windows' : 'sampled' });
  });
  for(const filename of APPROVED_APKS)app.get('/downloads/'+filename,(_req,res)=>{
    const apk=join(resolvedAppRoot,'builds','android',filename);
    if(!existsSync(apk))return res.status(404).json({error:'The location test build is not available yet.'});
    addNoStoreHeaders(res);res.type('application/vnd.android.package-archive');res.setHeader('Content-Disposition','attachment; filename="'+filename+'"');res.sendFile(apk);
  });

  const tvEnabled = process.env.HAUNT_TV === '1';
  if (tvEnabled) {
    app.get(['/tv', '/assets/tv-mark-v1.png', '/assets/tv-voxels.js', '/api/tv-join'], (req, res) => {
      if (!requireLoopback(req, res)) return;
      const port = req.socket.localPort;
      if (!['localhost', '127.0.0.1', '[::1]'].some(name => req.headers.host === name + ':' + port)) {
        return res.status(403).send('Use localhost on the host PC.');
      }
      addNoStoreHeaders(res);
      res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
      res.setHeader('Content-Security-Policy', "frame-ancestors 'none'; base-uri 'none'; connect-src 'self'; img-src 'self'");
      if (req.path === '/api/tv-join') {
        // The P3 QR reader accepts the same host origin as manual entry.
        // Never encode paths, query strings, credentials or controller tokens.
        const target = URL.parse(originCallback(req));
        if (!target || !['http:', 'https:'].includes(target.protocol)) return res.sendStatus(503);
        const { modules } = QRCode.create(target.origin, { errorCorrectionLevel: 'M' });
        return res.json({ origin: target.origin, size: modules.size, bits: modules.data.join('') });
      }
      if (req.path === '/assets/tv-voxels.js') return res.sendFile(join(resolvedAppRoot, 'host', 'src/tv-voxels.js'));
      res.sendFile(join(resolvedAppRoot, 'host', req.path === '/assets/tv-mark-v1.png' ? 'assets/tv-mark-v1.png' : 'src/tv-page.html'));
    });
  }

  app.get(["/host", "/map"], (_req, res) => {
    if (!isLoopback(_req)) {
      return res.status(403).send("Forbidden: desktop controls are loopback only");
    }
    addNoStoreHeaders(res);
    res.type('html').send(tvEnabled && _req.path === '/host'
      ? DESKTOP_HTML.replace('<!-- tv-setup -->', '<p><a href="/tv" target="_blank" rel="noopener" style="color:#efd29c">Set up TV alignment &#8599;</a> &nbsp; After the floor scan, use a wallet card or the screen size.</p>')
      : DESKTOP_HTML);
  });

  app.post("/api/desktop/parties", async (req, res) => {
    if (!requireLoopback(req, res)) return;
    
    const { hostName } = req.body;
    if (!hostName || typeof hostName !== "string" || hostName.length > 20) {
      return res.status(400).json({ error: "hostName required, max 20 characters" });
    }
    
    const result = createDesktopParty(hostName);
    if (!result.ok || !result.partyId || !result.controllerToken || !result.controllerId) {
      return res.status(500).json({ error: result.error || "Failed to create desktop party" });
    }
    
    const origin = originCallback(req);
    const party = getParty(result.partyId as any);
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
    if (!requireLoopback(req, res)) return;
    const controllerId = requireControllerAuth(req, res);
    if (!controllerId) return;
    
    const party = getParty(req.params.partyId as any);
    if (!party || party.hostId !== controllerId) {
      return res.status(404).json({ error: "Party not found or not owned by this controller" });
    }
    
    const snapshot = createRoomStateSnapshot(party);
    addNoStoreHeaders(res);
    res.json({ room: snapshot, backendConfigured: !!runner });
  });

  app.post("/api/desktop/parties/:partyId/captures", async (req, res) => {
    if (!requireLoopback(req, res)) return;
    const controllerId = requireControllerAuth(req, res);
    if (!controllerId) return;
    
    const party = getParty(req.params.partyId as any);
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
    if (!authResult) return;
    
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
      phase: getParty(setInfo.partyId as any)?.phase ?? "ended",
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
    if (!authResult) return;
    
    const contentType = req.headers["content-type"] || "";
    const mimeMatch = contentType.match(/^([^;]+)/);
    const mimeType = (mimeMatch ? (mimeMatch[1] ?? "").trim() : contentType).toLowerCase();
    if (!mimeType) {
      return res.status(400).json({ error: "Content-Type header required" });
    }
    if (!ALLOWED_VIDEO_MIME_TYPES.includes(mimeType)) {
      return res.status(415).json({ error: "Unsupported Media Type: only video/* allowed" });
    }
    
    const filename = decodeFilename(req.headers["x-filename"] as string);
    if (!filename) {
      return res.status(400).json({ error: "X-Filename header required with valid basename" });
    }
    if (/[\x00-\x1f\x7f]/.test(filename)) {
      return res.status(400).json({ error: "Filename contains control characters" });
    }
    
    const contentLength = req.headers["content-length"];
    let declaredLength: number | undefined;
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
    } catch (err: any) {
      if (req.aborted || res.destroyed) return;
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
    if (!auth) return;
    addNoStoreHeaders(res);
    if (!runner) return res.status(503).json({ error: "Room mapping is unavailable. Start Room Mapper on the PC, then retry." });
    const party = getParty(auth.partyId as any);
    if (!party || party.phase === "ended") return res.status(409).json({ error: "Session ended. Scan a new room QR on the PC." });
    const set = store.getSet(auth.setId)!;
    if (!set.clipCount || set.clipCount > 3) return res.status(400).json({ error: "Use 1 to 3 overlapping room videos." });
    if (req.body != null && (typeof req.body !== 'object' || Array.isArray(req.body) ||
        Object.keys(req.body).some(key => key !== 'rebuild') || (req.body.rebuild !== undefined && typeof req.body.rebuild !== 'boolean'))) {
      return res.status(400).json({error:'Invalid map build request.'});
    }
    let job = store.createJob(auth.setId, {rebuild:req.body?.rebuild === true});
    if (job.status === "failed" || job.status === "cancelled") job = store.retryJob(job.jobId)!;
    runner.enqueue(job.jobId);
    res.json(job);
  });

  app.get("/api/captures/:setId/map-jobs/:jobId/scene", (req, res) => {
    const auth = requireUploadAuth(req, res, store);
    if (!auth) return;
    addNoStoreHeaders(res);
    const job = store.getJob(req.params.jobId);
    if (!job || job.setId !== auth.setId) return res.status(404).json({ error: "Map not found for this room." });
    const party = getParty(auth.partyId as any);
    if (!party || party.phase === "ended" || job.status !== "reconstruction_preview") return res.status(409).json({ error: "Map is not available." });
    const scenePath = runner?.getScenePath(job.jobId);
    if (!scenePath) return res.status(404).json({ error: "Map file is unavailable. Retry the map on the PC." });
    res.setHeader("Content-Type", "model/gltf-binary");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Disposition", 'attachment; filename="haunt-room-' + auth.partyId + '.glb"');
    res.sendFile(scenePath);
  });

  app.post("/api/desktop/parties/:partyId/map-jobs", async (req, res) => {
    if (!requireLoopback(req, res)) return;
    const controllerId = requireControllerAuth(req, res);
    if (!controllerId) return;
    
    const party = getParty(req.params.partyId as any);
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
    
    if (req.body.rebuild !== undefined && typeof req.body.rebuild !== 'boolean') return res.status(400).json({error:'Invalid rebuild option.'});
    const job = store.createJob(setId, {rebuild:req.body.rebuild === true});
    if (runner) {
      runner.enqueue(job.jobId);
    }
    addNoStoreHeaders(res);
    res.json({ jobId: job.jobId, setId: job.setId, status: job.status, createdAt: job.createdAt, revision: job.revision, partyId: setInfo.partyId, backendConfigured: !!runner });
  });

  app.get("/api/map-jobs/:jobId", async (req, res) => {
    if (!requireLoopback(req, res)) return;
    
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
    if (!controllerId) return;
    
    const party = getParty(jobPartyId as any);
    if (!party || party.hostId !== controllerId) {
      return res.status(403).json({ error: "Forbidden: controller not owner of this job's party" });
    }
    
    addNoStoreHeaders(res);
    res.json({ ...job, backendConfigured: !!runner });
  });

  app.post("/api/map-jobs/:jobId/cancel", async (req, res) => {
    if (!requireLoopback(req, res)) return;
    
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
    if (!controllerId) return;
    
    const party = getParty(jobPartyId as any);
    if (!party || party.hostId !== controllerId) {
      return res.status(403).json({ error: "Forbidden: controller not owner of this job's party" });
    }
    
    if (runner) {
      runner.cancel(req.params.jobId);
    } else {
      store.cancelJob(req.params.jobId);
    }
    
    const updated = store.getJob(req.params.jobId);
    addNoStoreHeaders(res);
    res.json(updated);
  });

  app.post("/api/map-jobs/:jobId/retry", async (req, res) => {
    if (!requireLoopback(req, res)) return;
    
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
    if (!controllerId) return;
    
    const party = getParty(jobPartyId as any);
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
    if (!requireLoopback(req, res)) return;
    const controllerId = requireControllerAuth(req, res);
    if (!controllerId) return;
    
    const party = getParty(req.params.partyId as any);
    if (!party || party.hostId !== controllerId) {
      return res.status(404).json({ error: "Party not found or not owned by this controller" });
    }
    
    const { reason } = req.body;
    if (!reason || typeof reason !== "string" || reason.length > 200) {
      return res.status(400).json({ error: "reason required, max 200 characters" });
    }
    
    triggerPartyAllStop(io, req.params.partyId, controllerId, reason);
    
    const updatedParty = getParty(req.params.partyId as any);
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
  app.get('/assets/room-mesh-editor.mjs', (_req, res) => {
    addNoStoreHeaders(res);
    res.type('application/javascript').sendFile(join(resolvedAppRoot, 'host', 'src', 'room-mesh-editor.mjs'));
  });
  app.get('/assets/room-paint.mjs', (_req, res) => {
    addNoStoreHeaders(res);
    res.type('application/javascript').sendFile(join(resolvedAppRoot, 'host', 'src', 'room-paint.mjs'));
  });
  app.get('/assets/room-spatial-panel.mjs', (_req, res) => {
    addNoStoreHeaders(res);
    res.type('application/javascript').sendFile(join(resolvedAppRoot, 'host', 'src', 'room-spatial-panel.mjs'));
  });
  app.get('/assets/unified-panel.mjs', (_req, res) => {
    addNoStoreHeaders(res);
    res.type('application/javascript').sendFile(join(resolvedAppRoot, 'host', 'src', 'unified-panel.mjs'));
  });
  app.get('/assets/room-location-panel.mjs', (_req, res) => {
    addNoStoreHeaders(res);
    res.type('application/javascript').sendFile(join(resolvedAppRoot,'host','src','room-location-panel.mjs'));
  });
  // Flat layers of the player cards (ThingSheets.TvLayers): head-N, belief-N, profession-N and cards.json.
  app.use('/assets/cards', express.static(join(resolvedAppRoot, 'host', 'assets', 'cards'), { index: false, maxAge: '1h' }));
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
    if (!requireLoopback(req, res)) return;
    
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
    if (!controllerId) return;
    
    const party = getParty(jobPartyId as any);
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

  // Anyone on the LAN may ask: the phase and how many phones are in, nothing else.
  app.get("/api/unified/lobby", (_req, res) => {
    addNoStoreHeaders(res);
    const room = activeRoom?.();
    res.json({ phase: room?.phase ?? "LOBBY", players: room?.players ?? 0 });
  });

  app.get("/", (req, res) => {
    addNoStoreHeaders(res);
    if (isLoopback(req)) {
      res.redirect("/host");
      return;
    }
    const apk = [...APPROVED_APKS].reverse().find(name => /^haunt-p3-v\d+\.apk$/.test(name)
      && existsSync(join(resolvedAppRoot, "builds", "android", name)));
    res.setHeader("Content-Security-Policy", "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'");
    res.type("html").send(lanPage(apk));
  });
}
