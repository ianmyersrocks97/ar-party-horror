import { Router } from 'express';
import * as fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
class RoomFileError extends Error {
    status;
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}
const validName = (value) => typeof value === 'string' && /^[a-zA-Z0-9_-]+\.ply$/.test(value);
const record = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
function inside(root, file) {
    const relative = path.relative(root, file);
    return relative !== '' && !relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative);
}
function checkedFile(root, filename) {
    const file = fs.realpathSync(path.join(root, filename));
    if (!inside(root, file))
        throw new RoomFileError(403, 'Room file is outside this room.');
    if (!fs.statSync(file).isFile())
        throw new RoomFileError(404, 'Room file is unavailable.');
    return file;
}
function readJson(root, filename, limit = 512 * 1024) {
    const file = checkedFile(root, filename);
    if (fs.statSync(file).size > limit)
        throw new RoomFileError(500, 'Room metadata is invalid.');
    return JSON.parse(fs.readFileSync(file, 'utf8'));
}
function roomFiles(output) {
    const realOutput = fs.realpathSync(output), root = fs.realpathSync(path.join(realOutput, 'room'));
    if (!inside(realOutput, root))
        throw new RoomFileError(403, 'Room folder is unavailable.');
    const manifest = readJson(root, 'scene-index.json');
    if (manifest.version !== 1 || !Array.isArray(manifest.objects) || manifest.objects.length > 100 ||
        !(manifest.background == null || validName(manifest.background)))
        throw new RoomFileError(500, 'Room manifest is invalid.');
    const ids = new Set();
    const files = new Set(manifest.background ? [manifest.background] : []);
    for (const object of manifest.objects) {
        if (!record(object) || typeof object.id !== 'string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(object.id) ||
            ['__proto__', 'constructor', 'prototype'].includes(object.id) || ids.has(object.id) || !validName(object.ply)) {
            throw new RoomFileError(500, 'Room object manifest is invalid.');
        }
        ids.add(object.id);
        files.add(object.ply);
    }
    return { root, manifest, ids, files };
}
function readEdits(root) {
    let edits;
    try {
        edits = readJson(root, 'edits.json', 128 * 1024);
    }
    catch (error) {
        if (error.code === 'ENOENT')
            return { version: 1, revision: 0, objects: {} };
        throw error;
    }
    if (edits.version !== 1 || !Number.isSafeInteger(edits.revision) || edits.revision < 0 || !record(edits.objects)) {
        throw new RoomFileError(500, 'Saved room changes are invalid.');
    }
    return edits;
}
function validateEdits(body, ids) {
    const bad = () => { throw new RoomFileError(400, 'Invalid room changes.'); };
    if (!record(body) || Object.keys(body).some(k => !['revision', 'objects'].includes(k)) ||
        !Number.isSafeInteger(body.revision) || body.revision < 0 || !record(body.objects))
        return bad();
    const objects = {};
    for (const [id, change] of Object.entries(body.objects)) {
        if (!ids.has(id) || !record(change))
            return bad();
        const output = {};
        for (const [field, value] of Object.entries(change)) {
            if (field === 'label') {
                if (typeof value !== 'string' || !value.trim() || value.length > 100)
                    return bad();
            }
            else if (field === 'hidden') {
                if (typeof value !== 'boolean')
                    return bad();
            }
            else if (field === 'color') {
                if (typeof value !== 'string' || !/^#[0-9a-f]{6}$/i.test(value))
                    return bad();
            }
            else if (field === 'replacement') {
                if (value !== null && (typeof value !== 'string' || !ids.has(value) || value === id))
                    return bad();
            }
            else if (['position', 'rotation', 'scale'].includes(field)) {
                if (!Array.isArray(value) || value.length !== (field === 'rotation' ? 4 : 3) ||
                    !value.every(n => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= 10000))
                    return bad();
                if (field === 'scale' && !value.every(n => n >= .01 && n <= 100))
                    return bad();
                if (field === 'rotation') {
                    const norm = Math.hypot(...value);
                    if (norm < 1e-8)
                        return bad();
                    output[field] = value.map(n => n / norm);
                    continue;
                }
            }
            else
                return bad();
            output[field] = value;
        }
        objects[id] = output;
    }
    return { revision: body.revision, objects };
}
export function createRoomSceneRouter(resolveOutput) {
    const router = Router({ mergeParams: true });
    router.use((_req, res, next) => {
        res.set({ 'Cache-Control': 'no-store, private', 'Pragma': 'no-cache', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' });
        next();
    });
    const handle = (operation) => (req, res) => {
        const output = resolveOutput(req, res);
        if (!output)
            return;
        try {
            operation(req, res, roomFiles(output));
        }
        catch (error) {
            res.status(error.status || (error.code === 'ENOENT' ? 404 : 500)).json({ error: error instanceof RoomFileError ? error.message : 'Room files are unavailable.' });
        }
    };
    router.get('/manifest', handle((_req, res, room) => { res.json(room.manifest); }));
    router.get('/assets/:filename', handle((req, res, room) => {
        const filename = req.params.filename;
        if (!validName(filename) || !room.files.has(filename))
            throw new RoomFileError(404, 'Room asset not found.');
        res.type('application/octet-stream').sendFile(checkedFile(room.root, filename));
    }));
    router.get('/edits', handle((_req, res, room) => { res.json(readEdits(room.root)); }));
    router.put('/edits', handle((req, res, room) => {
        const changes = validateEdits(req.body, room.ids), previous = readEdits(room.root);
        if (changes.revision !== previous.revision)
            throw new RoomFileError(409, 'Room changed in another window. Reload it before saving.');
        const next = { version: 1, revision: previous.revision + 1, objects: changes.objects };
        const destination = path.join(room.root, 'edits.json');
        const temporary = path.join(room.root, 'edits-' + randomUUID() + '.tmp');
        // Synchronous read/check/write serializes competing revisions in this host.
        // The rename publishes a whole document; corrupt files never reset to empty.
        try {
            fs.writeFileSync(temporary, JSON.stringify(next, null, 2), { flag: 'wx' });
            fs.renameSync(temporary, destination);
        }
        finally {
            if (fs.existsSync(temporary))
                fs.unlinkSync(temporary);
        }
        res.json(next);
    }));
    return router;
}
//# sourceMappingURL=room-scene-routes.js.map