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
const Target = Revision.extend({
  frameId: z.string().min(1).max(100),
});
const connectionId = z.string().min(1).max(128);
const Ready = Target.extend({ connection: connectionId });
const Registration = Target.extend({
  connection: connectionId.optional(),
  at: z.tuple([meters, z.number().finite().min(0).max(4), meters]),
  turn: z.tuple([z.number(), z.number(), z.number(), z.number()]).refine(([x, y, z, w]) => {
    // The TV target is vertical. Its local +Z points up in the gravity-leveled room.
    const norm = Math.hypot(x, y, z, w);
    return Math.abs(norm - 1) <= 0.01 && 2 * (y * z - x * w) / (norm * norm) >= Math.cos(Math.PI / 9);
  }),
});
type Mark = Omit<z.infer<typeof Registration>, 'revision' | 'connection'>;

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
  connections: () => Map<string, string>;
  phase: () => string;
  paused: () => boolean;
  alignedPosition: (playerId: string) => [number, number, number] | undefined;
};

/** A display is fixed in one accepted room frame. Never occupy the transient peer mark slot. */
export function registerTvCalibration(app: Express, room: Room) {
  let scanLead: string | undefined;
  let display: (z.infer<typeof Display> & { revision: string }) | undefined;
  let mark: Mark | null = null;
  let morph = false;
  // Never shrink the waiting list when a phone goes away. The PC can explicitly
  // approve a fallback, but it cannot grant that phone a spatial shop lock.
  const participants = new Set<string>();
  const ready = new Map<string, string>();

  function resetMark(): void {
    mark = null;
    morph = false;
    participants.clear();
    ready.clear();
  }

  function state() {
    const phase = room.phase();
    return { morph, phase, paused: phase === 'STOPPED' || room.paused() };
  }

  function registrationOpen({ phase, paused } = state()): boolean {
    return !paused && (phase === 'LOBBY' || phase === 'PREP');
  }

  // At a break seats can only confirm the existing pose.
  function canConfirm(): boolean {
    const current = state();
    return registrationOpen(current) || (!current.paused && (current.phase === 'BREATHER_1' || current.phase === 'BREATHER_2'));
  }

  function registrationEye(id: string) {
    return registrationOpen() ? room.alignedPosition(id) : undefined;
  }

  function checkRoster() {
    const connected = room.connections();
    let readyCount = 0;
    const waiting = !morph && canConfirm();
    for (const id of participants) {
      const connection = connected.get(id);
      if (connection && connection === ready.get(id) && (!waiting || room.alignedPosition(id))) readyCount++;
    }
    if (waiting && mark && readyCount > 0 && readyCount === participants.size) morph = true;
    return { participantCount: participants.size, readyCount };
  }

  function checkLead(): boolean {
    if (scanLead && !room.hasSeat(scanLead)) {
      scanLead = undefined;
      // A confirmed pose belongs to the room. Only a pending lock needs its scanner.
      if (!mark) display = undefined;
    }
    return !!scanLead;
  }

  app.use('/api/tv-calibration', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (!trustedDisplay(req)) { res.sendStatus(403); return; }
    next();
  });
  app.route('/api/tv-calibration')
    .get((_req, res) => status(res))
    .post((req, res) => {
      const input = Display.safeParse(req.body);
      if (!input.success) { res.sendStatus(400); return; }
      if (!checkLead()) { res.status(409).json({ error: 'scan-required' }); return; }
      display = { ...input.data, revision: randomUUID() };
      resetMark();
      status(res);
    })
    .delete((req, res) => {
      const input = Revision.safeParse(req.body);
      if (!input.success) { res.sendStatus(400); return; }
      if (input.data.revision !== display?.revision) { res.sendStatus(409); return; }
      display = undefined;
      resetMark();
      status(res);
    });

  app.post('/api/tv-calibration/fallback', (req, res) => {
    const input = Revision.safeParse(req.body);
    if (!input.success) { res.sendStatus(400); return; }
    if (!mark || input.data.revision !== display?.revision || state().paused) {
      res.sendStatus(409); return;
    }
    morph = true;
    status(res);
  });

  function status(res: Response): void {
    const leadReady = checkLead();
    res.json({ revision: null, artwork: null, widthMeters: null, layout: null, ...display,
      frameId: room.frame(), registered: mark !== null, leadReady, registrationOpen: registrationOpen(),
      ...checkRoster(), ...state() });
  }

  app.post('/api/rooms/:roomId/tv-ready', (req, res) => {
    const by = room.seat(req, res);
    if (!by) return;
    const input = Ready.safeParse(req.body);
    if (!input.success) { res.sendStatus(400); return; }
    const { revision, frameId, connection } = input.data;
    if (!mark || !canConfirm() || revision !== display?.revision || frameId !== room.frame() ||
        connection !== room.connections().get(by) || !room.alignedPosition(by)) {
      res.sendStatus(409); return;
    }
    ready.set(by, connection);
    checkRoster();
    res.sendStatus(204);
  });

  const path = '/api/rooms/:roomId/tv-mark';
  app.get(path, (req, res) => {
    res.set('Cache-Control', 'no-store');
    const by = room.seat(req, res);
    if (!by) return;
    checkLead();
    if (!display) { res.sendStatus(404); return; }
    const { revision, artwork, widthMeters } = display;
    const connection = room.connections().get(by);
    if (!connection) { res.sendStatus(401); return; }
    checkRoster();
    res.json({ frameId: room.frame(), revision, artwork, widthMeters, mark,
      connection, ready: ready.get(by) === connection, ...state(),
      canRegister: !mark && by === scanLead && !!registrationEye(by) });
  });
  app.put(path, (req, res) => {
    const by = room.seat(req, res);
    if (!by) return;
    checkLead();
    if (!display) { res.sendStatus(404); return; }
    const input = Registration.safeParse(req.body);
    if (!input.success) { res.sendStatus(400); return; }
    const { revision, connection: reported, ...candidate } = input.data;
    if (revision !== display.revision || candidate.frameId !== room.frame() || mark) {
      res.sendStatus(409); return;
    }
    if (by !== scanLead) { res.sendStatus(403); return; }
    const eye = registrationEye(by);
    if (!eye) { res.sendStatus(409); return; }
    // Scanned rooms have identity reconstruction transforms. Camera poses are canonical
    // right-handed, while TV transforms remain in the Unity room frame (+Z forward).
    const [x, y, z] = candidate.at;
    if (Math.hypot(x - eye[0], y - eye[1], z + eye[2]) > 6) { res.sendStatus(400); return; }
    const connected = room.connections();
    const connection = connected.get(by);
    if (!connection) { res.sendStatus(401); return; }
    // New PREP registrations always need the live socket. Keep legacy lobby clients compatible.
    if (reported !== connection && (reported !== undefined || room.phase() !== 'LOBBY')) {
      res.sendStatus(409); return;
    }
    mark = candidate;
    for (const id of connected.keys()) participants.add(id);
    // v38 can still publish a shared pose. Without a socket-bound report it
    // needs explicit 2D approval, just like a guest using the doorway.
    if (reported) ready.set(by, reported);
    checkRoster();
    res.sendStatus(204);
  });

  return {
    // Called while serializing a live seat's own snapshot. Never expose another
    // player's readiness, the pose, or a socket ID in the round cue.
    readyTarget(id: string, connection: string) {
      if (!morph || !mark || !display || mark.frameId !== room.frame() || ready.get(id) !== connection) return;
      return { frameId: mark.frameId, revision: display.revision };
    },
    reset(lead?: string) {
      scanLead = lead;
      display = undefined;
      resetMark();
    },
    joined(id: string) {
      ready.delete(id);
      if (mark && !morph) participants.add(id);
    },
    left(id: string) {
      participants.delete(id);
      ready.delete(id);
      if (scanLead === id) {
        scanLead = undefined;
        if (!mark) display = undefined;
      }
    },
  };
}
