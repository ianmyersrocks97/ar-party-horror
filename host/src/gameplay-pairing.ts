import type { Express, Request, Response } from 'express';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import QRCode from 'qrcode';
import type { CaptureStore } from './capture-store.js';
import { readTrackingFrame } from './location-routes.js';
import type { RoomPackageV2 } from './room-package-v2.js';

export type ActiveRoom = () => { phase: string; roomPackage: RoomPackageV2; players?: number };
type Grant = { setId: string; jobId: string; partyId: string; roomId: string; frameId: string };
type Options = {
  store: CaptureStore;
  activeRoom?: ActiveRoom;
  origin: (req: Request) => string;
  noStore: (res: Response) => void;
  resolveDesktopMap: (req: Request, res: Response) => { output: string; partyId: string } | null;
};

const digest = (ticket: string) => createHash('sha256').update(ticket).digest('hex');
// Allowlist, not denylist: only a physically calibrated, non-simulated package can pair phones.
const calibrated = (pkg: RoomPackageV2) =>
  pkg.reconstructionBackend !== 'sandbox-synthetic' && (pkg.tracking.readiness === 'pc_verified' || pkg.tracking.readiness === 'physical_qualified') &&
  pkg.tracking.relocalizationMethod != null && pkg.tracking.relocalizationMethod !== 'simulated';
const matches = (pkg: RoomPackageV2, grant: Grant) =>
  calibrated(pkg) &&
  pkg.roomId === grant.roomId && pkg.frameId === grant.frameId &&
  (pkg.setId == null || pkg.setId === grant.setId) && (pkg.jobId == null || pkg.jobId === grant.jobId);

// Keep registration grants in this server only. Multiple phones can re-register
// after XR restarts without sharing the capture uploader's editing capability.
export function registerGameplayPairing(app: Express, options: Options) {
  const grants = new Map<string, Grant>();
  const path = '/api/map-jobs/:jobId/phone-pairing';
  const { store, activeRoom } = options;

  // Replacing the map revokes its links for good. Without this sweep, reinstalling the
  // original map before any phone retried would revive a link the operator had replaced.
  // Registered ahead of the room routes, so it observes every package PUT.
  // 'close' (not 'finish'): it also fires when the client disconnects before the response is written.
  app.put('/api/rooms/:roomId/package', (_req, res, next) => {
    res.once('close', () => {
      if (!activeRoom) return;
      const { roomPackage } = activeRoom();
      for (const [key, grant] of grants) if (!matches(roomPackage, grant)) grants.delete(key);
    });
    next();
  });

  function readStatus(req: Request, res: Response) {
    const map = options.resolveDesktopMap(req, res);
    if (!map) return null;
    const job = store.getJob(req.params.jobId || '');
    if (!job || store.getLatestSetJob(job.setId)?.jobId !== job.jobId || !activeRoom) {
      res.status(409).json({ error: 'Open the latest completed map on the running game host.' });
      return null;
    }
    const frameId = readTrackingFrame(map.output);
    if (!frameId) {
      res.status(409).json({ error: 'Rebuild this map to enable phone tracking.' });
      return null;
    }
    const { phase, roomPackage: pkg } = activeRoom();
    const grant: Grant = { setId: job.setId, jobId: job.jobId, partyId: map.partyId, roomId: pkg.roomId, frameId };
    const localizationAvailable = existsSync(join(map.output, 'localization-index.npz'));
    const canInstall = phase === 'LOBBY' && localizationAvailable;
    const ready = canInstall && matches(pkg, grant);
    const reason = phase !== 'LOBBY' ? 'Return to the lobby to pair phones.'
      : !localizationAvailable ? 'Rebuild this map with phone localization enabled.'
      : !ready ? 'Install the calibrated room package for this map to enable pairing.'
      : 'Ready to pair with the active room.';
    const status = {
      ready, canInstall, phase, setId: job.setId, jobId: job.jobId, frameId, roomId: pkg.roomId,
      mapRevision: pkg.mapRevision, activeFrameId: pkg.frameId, localizationAvailable, reason,
    };
    return { status, grant };
  }

  app.get(path, (req, res) => {
    options.noStore(res);
    try {
      const current = readStatus(req, res);
      if (current) res.json(current.status);
    } catch {
      res.status(409).json({ error: 'Check the current room reconstruction before pairing.' });
    }
  });

  // Hiding the code does not revoke it; this does. Existing phone sessions from these links end too.
  app.delete(path, (req, res) => {
    options.noStore(res);
    const map = options.resolveDesktopMap(req, res);
    if (!map) return;
    let revoked = 0;
    for (const [key, grant] of grants) {
      if (grant.jobId === req.params.jobId && grant.partyId === map.partyId) { grants.delete(key); revoked++; }
    }
    res.json({ revoked });
  });

  app.post(path, async (req, res) => {
    options.noStore(res);
    try {
      const current = readStatus(req, res);
      if (!current) return;
      const { grant, status } = current;
      const { setId, jobId, frameId, roomId } = grant;
      const { mapRevision } = status;
      if (!status.ready || req.body?.frameId !== frameId || req.body?.mapRevision !== mapRevision) {
        res.status(409).json({ error: 'Check the active room and map revision before pairing.' });
        return;
      }
      const endpoint = new URL(options.origin(req));
      if (!['http:', 'https:'].includes(endpoint.protocol) || endpoint.username || endpoint.password) {
        res.status(503).json({ error: 'Check the game host address.' });
        return;
      }
      const capability = randomBytes(32).toString('base64url');
      const pairingUrl = endpoint.origin + '/#haunt-pair?' + new URLSearchParams({ setId, jobId, capability });
      const qrDataUrl = await QRCode.toDataURL(pairingUrl, { type: 'image/png', width: 480, margin: 4 });
      // The operator may have changed the active room while the PNG was rendering.
      const latest = readStatus(req, res);
      if (!latest) return;
      if (!latest.status.ready || latest.status.mapRevision !== mapRevision || latest.grant.roomId !== roomId ||
          latest.grant.frameId !== frameId || latest.grant.setId !== setId || latest.grant.partyId !== grant.partyId) {
        res.status(409).json({ error: 'The room changed. Open the new map before pairing.' });
        return;
      }
      if (res.destroyed) return;
      // Bound memory even when an operator repeatedly reveals new codes.
      if (grants.size >= 128) grants.delete(grants.keys().next().value!);
      grants.set(digest(capability), grant);
      res.status(201).json({ setId, jobId, frameId, mapRevision, roomId, pairingUrl, qrDataUrl });
    } catch {
      res.status(409).json({ error: 'Pairing is unavailable. Check the host address and current map.' });
    }
  });

  // Only the capture router's tracker registration handler consumes this grant.
  // Gameplay can continue through a lobby-to-round transition and same-frame edits.
  function registrationFrame(req: Request) {
    const auth = req.headers.authorization;
    if (!activeRoom || !req.params.setId || !auth?.startsWith('Bearer ')) return;
    const key = digest(auth.slice(7));
    const grant = grants.get(key);
    if (!grant || req.params.jobId !== grant.jobId || req.params.setId !== grant.setId) return;
    if (store.getSet(grant.setId)?.partyId !== grant.partyId ||
        store.getLatestSetJob(grant.setId)?.jobId !== grant.jobId || !matches(activeRoom().roomPackage, grant)) {
      grants.delete(key);
      return;
    }
    // Move a used grant to the back so the 128-grant FIFO cap evicts idle codes first.
    grants.delete(key);
    grants.set(key, grant);
    // A session made from this grant dies with it (revoke, map swap, newer job).
    const live = () => grants.has(key) && !!activeRoom && matches(activeRoom().roomPackage, grant);
    return { frameId: grant.frameId, live };
  }

  return { registrationFrame, close: () => grants.clear() };
}
