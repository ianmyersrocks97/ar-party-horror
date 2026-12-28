import { randomUUID } from 'node:crypto';
import type { Express, Request, Response } from 'express';
import { z } from 'zod';

const Display = z.object({
  artwork: z.literal('tv-mark-v1'),
  widthMeters: z.literal(0.22),
  layout: z.string().regex(/^[A-Za-z0-9_.:-]{1,256}$/),
}).strict();
const Revision = z.object({ revision: z.string().uuid() }).strict();
const meters = z.number().finite().min(-25).max(25);
const Registration = Revision.extend({
  frameId: z.string().min(1).max(100),
  at: z.tuple([meters, z.number().finite().min(0).max(4), meters]),
  turn: z.tuple([z.number(), z.number(), z.number(), z.number()]).refine(([x, y, z, w]) => {
    // The TV target is vertical. Its local +Z points up in the gravity-leveled room.
    const norm = Math.hypot(x, y, z, w);
    return Math.abs(norm - 1) <= 0.01 && 2 * (y * z - x * w) / (norm * norm) >= Math.cos(Math.PI / 9);
  }),
});
type Mark = Omit<z.infer<typeof Registration>, 'revision'>;

function trustedDisplay(req: Request): boolean {
  const { remoteAddress, localPort } = req.socket;
  if (!remoteAddress || !['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(remoteAddress)) return false;
  const { host, origin } = req.headers;
  if (!host || !['localhost', '127.0.0.1', '[::1]'].some(name => host === name + ':' + localPort)) return false;
  const expected = 'http://' + host;
  if (req.method === 'GET') return origin === undefined || origin === expected;
  return origin === expected && req.headers['x-haunt-tv'] === '1' && !!req.is('application/json');
}

type Room = {
  frame: () => string;
  seat: (req: Request, res: Response) => string | null;
  hasSeat: (playerId: string) => boolean;
  alignedPosition: (playerId: string) => [number, number, number] | undefined;
};

/** A display is fixed in one accepted room frame. Never occupy the transient peer mark slot. */
export function registerTvCalibration(app: Express, room: Room) {
  let scanLead: string | undefined;
  let display: (z.infer<typeof Display> & { revision: string }) | undefined;
  let mark: Mark | null = null;

  function checkLead(): boolean {
    if (scanLead && !room.hasSeat(scanLead)) {
      scanLead = undefined;
      // A confirmed pose belongs to the room. Only a pending lock needs its scanner.
      if (!mark) display = undefined;
    }
    return !!scanLead;
  }

  app.route('/api/tv-calibration')
    .all((req, res, next) => {
      res.set('Cache-Control', 'no-store');
      if (!trustedDisplay(req)) { res.sendStatus(403); return; }
      next();
    })
    .get((_req, res) => status(res))
    .post((req, res) => {
      const input = Display.safeParse(req.body);
      if (!input.success) { res.sendStatus(400); return; }
      if (!checkLead()) { res.status(409).json({ error: 'scan-required' }); return; }
      display = { ...input.data, revision: randomUUID() };
      mark = null;
      status(res);
    })
    .delete((req, res) => {
      const input = Revision.safeParse(req.body);
      if (!input.success) { res.sendStatus(400); return; }
      if (input.data.revision !== display?.revision) { res.sendStatus(409); return; }
      display = undefined;
      mark = null;
      status(res);
    });

  function status(res: Response): void {
    const leadReady = checkLead();
    res.json({ revision: null, artwork: null, widthMeters: null, layout: null, ...display,
      frameId: room.frame(), registered: mark !== null, leadReady });
  }

  const path = '/api/rooms/:roomId/tv-mark';
  app.get(path, (req, res) => {
    res.set('Cache-Control', 'no-store');
    const by = room.seat(req, res);
    if (!by) return;
    checkLead();
    if (!display) { res.sendStatus(404); return; }
    const { revision, artwork, widthMeters } = display;
    res.json({ frameId: room.frame(), revision, artwork, widthMeters, mark,
      canRegister: !mark && by === scanLead && !!room.alignedPosition(by) });
  });
  app.put(path, (req, res) => {
    const by = room.seat(req, res);
    if (!by) return;
    checkLead();
    if (!display) { res.sendStatus(404); return; }
    const input = Registration.safeParse(req.body);
    if (!input.success) { res.sendStatus(400); return; }
    const { revision, ...candidate } = input.data;
    if (revision !== display.revision || candidate.frameId !== room.frame() || mark) {
      res.sendStatus(409); return;
    }
    if (by !== scanLead) { res.sendStatus(403); return; }
    const eye = room.alignedPosition(by);
    if (!eye) { res.sendStatus(409); return; }
    // Scanned rooms have identity reconstruction transforms. Camera poses are canonical
    // right-handed, while TV transforms remain in the Unity room frame (+Z forward).
    const [x, y, z] = candidate.at;
    if (Math.hypot(x - eye[0], y - eye[1], z + eye[2]) > 6) { res.sendStatus(400); return; }
    mark = candidate;
    res.sendStatus(204);
  });

  return (lead?: string) => {
    scanLead = lead;
    display = undefined;
    mark = null;
  };
}
