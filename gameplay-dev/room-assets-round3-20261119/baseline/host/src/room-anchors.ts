import * as fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';

export class RoomAnchorError extends Error {
  constructor(public status: number, message: string) { super(message); this.name = 'RoomAnchorError'; }
}

const idSchema = z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/).refine(
  id => !['__proto__', 'constructor', 'prototype'].includes(id),
);
const anchorSchema = z.object({
  id: idSchema,
  label: z.string().trim().min(1).max(80),
  position: z.tuple([
    z.number().finite().max(100000).min(-100000),
    z.number().finite().max(100000).min(-100000),
    z.number().finite().max(100000).min(-100000),
  ]),
}).strict();
const documentSchema = z.object({
  version: z.literal(1),
  frameId: z.string().regex(/^[0-9a-f]{64}$/),
  revision: z.number().int().nonnegative().safe(),
  anchors: z.array(anchorSchema).max(64),
}).strict().superRefine((document, ctx) => {
  const ids = new Set<string>();
  for (const anchor of document.anchors) {
    if (ids.has(anchor.id)) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Duplicate anchor id.' });
    ids.add(anchor.id);
  }
});
const requestSchema = z.object({
  frameId: z.string().regex(/^[0-9a-f]{64}$/),
  revision: z.number().int().nonnegative().safe(),
  anchors: z.array(anchorSchema).max(64),
}).strict().superRefine((request, ctx) => {
  const ids = new Set<string>();
  for (const anchor of request.anchors) {
    if (ids.has(anchor.id)) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Duplicate anchor id.' });
    ids.add(anchor.id);
  }
});

export type RoomAnchor = z.infer<typeof anchorSchema>;
export type RoomAnchorDocument = z.infer<typeof documentSchema>;

function checkedRoot(roomRoot: string): string {
  try {
    const rootStat = fs.lstatSync(roomRoot);
    if (!rootStat.isDirectory() || rootStat.isSymbolicLink()) throw new RoomAnchorError(403, 'Room folder is unavailable.');
    const realRoot = fs.realpathSync(roomRoot);
    if (!fs.statSync(realRoot).isDirectory()) throw new RoomAnchorError(403, 'Room folder is unavailable.');
    return realRoot;
  } catch (error: any) {
    if (error instanceof RoomAnchorError) throw error;
    throw new RoomAnchorError(error.code === 'ENOENT' ? 404 : 403, 'Room folder is unavailable.');
  }
}

function anchorPath(root: string): string { return path.join(root, 'anchors.json'); }

function assertAnchorsFileContained(root: string, file: string): void {
  try {
    const stat = fs.lstatSync(file);
    if (stat.isSymbolicLink()) {
      const target = fs.realpathSync(file);
      const relative = path.relative(root, target);
      if (relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) {
        throw new RoomAnchorError(403, 'Room anchors file is outside this room.');
      }
    }
    const target = fs.realpathSync(file);
    const relative = path.relative(root, target);
    if (relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) {
      throw new RoomAnchorError(403, 'Room anchors file is outside this room.');
    }
    if (!fs.statSync(target).isFile()) throw new RoomAnchorError(500, 'Room anchors data is invalid.');
  } catch (error: any) {
    if (error instanceof RoomAnchorError || error.code !== 'ENOENT') throw error;
  }
}

function readCurrent(root: string, frameId: string): RoomAnchorDocument {
  const file = anchorPath(root);
  assertAnchorsFileContained(root, file);
  let raw: string;
  try {
    const stat = fs.statSync(file);
    if (!stat.isFile() || stat.size > 128 * 1024) throw new RoomAnchorError(500, 'Room anchors data is invalid.');
    raw = fs.readFileSync(file, 'utf8');
  } catch (error: any) {
    if (error.code === 'ENOENT') return { version: 1, frameId, revision: 0, anchors: [] };
    if (error instanceof RoomAnchorError) throw error;
    throw new RoomAnchorError(500, 'Room anchors data is unavailable.');
  }
  let parsed: unknown;
  try { parsed = JSON.parse(raw); }
  catch { throw new RoomAnchorError(500, 'Room anchors data is corrupt.'); }
  const result = documentSchema.safeParse(parsed);
  if (!result.success) throw new RoomAnchorError(500, 'Room anchors data is invalid.');
  if (result.data.frameId !== frameId) throw new RoomAnchorError(409, 'Room anchors belong to another frame.');
  return result.data;
}

export function readRoomAnchors(roomRoot: string, frameId: string): RoomAnchorDocument {
  if (!/^[0-9a-f]{64}$/.test(frameId)) throw new RoomAnchorError(400, 'Invalid frame id.');
  return readCurrent(checkedRoot(roomRoot), frameId);
}

export function writeRoomAnchors(roomRoot: string, frameId: string, body: unknown): RoomAnchorDocument {
  if (!/^[0-9a-f]{64}$/.test(frameId)) throw new RoomAnchorError(400, 'Invalid frame id.');
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) throw new RoomAnchorError(400, 'Invalid room anchors.');
  if (parsed.data.frameId !== frameId) throw new RoomAnchorError(409, 'Room anchors belong to another frame.');

  const root = checkedRoot(roomRoot);
  const previous = readCurrent(root, frameId);
  if (parsed.data.revision !== previous.revision) throw new RoomAnchorError(409, 'Room anchors changed. Reload before saving.');
  if (previous.revision === Number.MAX_SAFE_INTEGER) throw new RoomAnchorError(409, 'Room anchors revision is exhausted.');
  const next: RoomAnchorDocument = {
    version: 1,
    frameId,
    revision: previous.revision + 1,
    anchors: parsed.data.anchors,
  };
  const destination = anchorPath(root);
  assertAnchorsFileContained(root, destination);
  const temporary = path.join(root, 'anchors-' + randomUUID() + '.tmp');
  try {
    fs.writeFileSync(temporary, JSON.stringify(next, null, 2), { flag: 'wx' });
    fs.renameSync(temporary, destination);
  } catch (error: any) {
    if (error instanceof RoomAnchorError) throw error;
    throw new RoomAnchorError(500, 'Room anchors could not be saved.');
  } finally {
    if (fs.existsSync(temporary)) fs.unlinkSync(temporary);
  }
  return next;
}
