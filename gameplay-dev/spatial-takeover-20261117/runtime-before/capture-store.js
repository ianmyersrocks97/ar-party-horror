import Database from "better-sqlite3";
import { createHash } from "crypto";
import path from "path";
import { mkdirSync, existsSync, unlinkSync, createWriteStream, renameSync } from "fs";
import { randomUUID } from "crypto";
import { Transform } from "stream";
import { pipeline } from "stream/promises";
const SCHEMA = `
  CREATE TABLE IF NOT EXISTS capture_sets (
    set_id TEXT PRIMARY KEY,
    party_id TEXT NOT NULL,
    upload_token_hash TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    revision INTEGER NOT NULL DEFAULT 0,
    byte_length INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS clips (
    clip_id TEXT PRIMARY KEY,
    set_id TEXT NOT NULL REFERENCES capture_sets(set_id) ON DELETE CASCADE,
    filename TEXT NOT NULL,
    content_type TEXT NOT NULL,
    stored_hash TEXT NOT NULL,
    declared_length INTEGER,
    created_at INTEGER NOT NULL,
    file_path TEXT NOT NULL,
    byte_length INTEGER NOT NULL,
    UNIQUE(set_id, stored_hash)
  );

  CREATE TABLE IF NOT EXISTS jobs (
    job_id TEXT PRIMARY KEY,
    set_id TEXT NOT NULL REFERENCES capture_sets(set_id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'awaiting_backend',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    revision INTEGER NOT NULL,
    result_json TEXT,
    error_text TEXT,
    output_directory TEXT,
    UNIQUE(set_id, revision)
  );
`;
const DEFAULT_MAX_CLIP_BYTES = 512 * 1024 * 1024;
function publicReconstructionSummary(value) {
    if (!value || typeof value !== "object")
        return undefined;
    const v = value;
    const positiveInteger = (n) => typeof n === "number" && Number.isSafeInteger(n) && n > 0;
    if (!["mapanything-apache", "room-splat"].includes(v.backend) || !positiveInteger(v.frameCount) || v.frameCount < 4 || v.frameCount > 96
        || !positiveInteger(v.clipCount) || v.clipCount > 3 || !positiveInteger(v.vertexCount) || !positiveInteger(v.faceCount)
        || !Array.isArray(v.warnings) || v.warnings.length > 20
        || !v.warnings.every(w => typeof w === "string" && w.length <= 500))
        return undefined;
    if (v.backend === 'room-splat' && (!positiveInteger(v.gaussianCount) || !positiveInteger(v.objectCount) || v.objectCount > 100))
        return undefined;
    return { backend: v.backend, frameCount: v.frameCount, clipCount: v.clipCount,
        vertexCount: v.vertexCount, faceCount: v.faceCount, warnings: [...v.warnings],
        ...(v.backend === 'room-splat' ? { gaussianCount: v.gaussianCount, objectCount: v.objectCount } : {}) };
}
function generateUploadToken() {
    return randomUUID() + Date.now().toString(36);
}
export class CaptureStore {
    db;
    mediaDirectory;
    maxClipBytes;
    constructor({ databasePath, mediaDirectory, maxClipBytes }) {
        this.mediaDirectory = mediaDirectory;
        this.maxClipBytes = maxClipBytes ?? DEFAULT_MAX_CLIP_BYTES;
        if (!existsSync(mediaDirectory)) {
            mkdirSync(mediaDirectory, { recursive: true });
        }
        this.db = new Database(databasePath);
        this.db.pragma("journal_mode = WAL");
        this.db.pragma("foreign_keys = ON");
        this.db.exec(SCHEMA);
        this.ensureSchemaColumns();
    }
    ensureSchemaColumns() {
        const setColumns = this.db.prepare("PRAGMA table_info(capture_sets)").all();
        const clipColumns = this.db.prepare("PRAGMA table_info(clips)").all();
        const jobColumns = this.db.prepare("PRAGMA table_info(jobs)").all();
        const hasRevisionSet = setColumns.some(c => c.name === "revision");
        const hasByteLengthSet = setColumns.some(c => c.name === "byte_length");
        const hasFilePath = clipColumns.some(c => c.name === "file_path");
        const hasByteLengthClip = clipColumns.some(c => c.name === "byte_length");
        const hasUniqueClip = clipColumns.some(c => c.name === "stored_hash" &&
            this.db.prepare("SELECT sql FROM sqlite_master WHERE type='index' AND tbl_name='clips'").all()
                .some((idx) => idx.sql && idx.sql.includes("UNIQUE") && idx.sql.includes("set_id") && idx.sql.includes("stored_hash")));
        const hasRevisionJob = jobColumns.some(c => c.name === "revision");
        const hasUniqueJob = jobColumns.some(c => c.name === "job_id" &&
            this.db.prepare("SELECT sql FROM sqlite_master WHERE type='index' AND tbl_name='jobs'").all()
                .some((idx) => idx.sql && idx.sql.includes("UNIQUE") && idx.sql.includes("set_id") && idx.sql.includes("revision")));
        const hasResultJson = jobColumns.some(c => c.name === "result_json");
        const hasErrorText = jobColumns.some(c => c.name === "error_text");
        const hasOutputDirectory = jobColumns.some(c => c.name === "output_directory");
        if (!hasRevisionSet) {
            this.db.exec("ALTER TABLE capture_sets ADD COLUMN revision INTEGER NOT NULL DEFAULT 0");
        }
        if (!hasByteLengthSet) {
            this.db.exec("ALTER TABLE capture_sets ADD COLUMN byte_length INTEGER NOT NULL DEFAULT 0");
        }
        if (!hasFilePath) {
            this.db.exec("ALTER TABLE clips ADD COLUMN file_path TEXT NOT NULL DEFAULT ''");
        }
        if (!hasByteLengthClip) {
            this.db.exec("ALTER TABLE clips ADD COLUMN byte_length INTEGER NOT NULL DEFAULT 0");
        }
        if (!hasUniqueClip) {
            try {
                this.db.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_clips_set_hash ON clips(set_id, stored_hash)");
            }
            catch { }
        }
        if (!hasRevisionJob) {
            this.db.exec("ALTER TABLE jobs ADD COLUMN revision INTEGER NOT NULL DEFAULT 0");
        }
        if (!hasUniqueJob) {
            try {
                this.db.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_jobs_set_revision ON jobs(set_id, revision)");
            }
            catch { }
        }
        if (!hasResultJson) {
            this.db.exec("ALTER TABLE jobs ADD COLUMN result_json TEXT");
        }
        if (!hasErrorText) {
            this.db.exec("ALTER TABLE jobs ADD COLUMN error_text TEXT");
        }
        if (!hasOutputDirectory) {
            this.db.exec("ALTER TABLE jobs ADD COLUMN output_directory TEXT");
        }
    }
    createSet(partyId) {
        const setId = `${partyId}-set-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
        const uploadToken = generateUploadToken();
        const tokenHash = createHash("sha256").update(uploadToken).digest("hex");
        const now = Date.now();
        const stmt = this.db.prepare("INSERT INTO capture_sets (set_id, party_id, upload_token_hash, created_at, revision, byte_length) VALUES (?, ?, ?, ?, 0, 0)");
        stmt.run(setId, partyId, tokenHash, now);
        return { setId, uploadToken };
    }
    authenticateUpload(setId, token) {
        const row = this.db.prepare("SELECT upload_token_hash FROM capture_sets WHERE set_id = ?").get(setId);
        if (!row)
            return false;
        const expectedHash = createHash("sha256").update(token).digest("hex");
        return expectedHash === row.upload_token_hash;
    }
    getSet(setId) {
        const setRow = this.db.prepare("SELECT set_id, party_id, created_at, revision, byte_length FROM capture_sets WHERE set_id = ?").get(setId);
        if (!setRow)
            return null;
        const clipRows = this.db.prepare("SELECT clip_id, filename, content_type, stored_hash, declared_length, created_at, byte_length FROM clips WHERE set_id = ?").all(setId);
        const clips = clipRows.map((row) => ({
            clipId: row.clip_id,
            setId,
            filename: row.filename,
            contentType: row.content_type,
            storedHash: row.stored_hash,
            declaredLength: row.declared_length ?? undefined,
            byteLength: row.byte_length,
            createdAt: row.created_at,
        }));
        return {
            setId: setRow.set_id,
            partyId: setRow.party_id,
            createdAt: setRow.created_at,
            revision: setRow.revision,
            byteLength: setRow.byte_length,
            clipCount: clips.length,
            clips,
        };
    }
    async addClip(setId, { filename, contentType, stream, declaredLength }) {
        const setRow = this.db.prepare("SELECT set_id FROM capture_sets WHERE set_id = ?").get(setId);
        if (!setRow) {
            throw new Error(`Set ${setId} not found`);
        }
        if (this.maxClipBytes <= 0 || !Number.isFinite(this.maxClipBytes) || !Number.isSafeInteger(this.maxClipBytes)) {
            throw new Error("maxClipBytes must be a positive finite safe integer");
        }
        if (declaredLength !== undefined) {
            if (declaredLength <= 0 || !Number.isFinite(declaredLength) || !Number.isSafeInteger(declaredLength)) {
                throw new Error("declaredLength must be a positive finite safe integer");
            }
            if (declaredLength > this.maxClipBytes) {
                throw new Error(`declaredLength ${declaredLength} exceeds maxClipBytes ${this.maxClipBytes}`);
            }
        }
        const tempName = `.tmp-clip-${randomUUID()}`;
        const tempPath = path.join(this.mediaDirectory, tempName);
        const maxClipBytes = this.maxClipBytes;
        let totalBytes = 0;
        let hash = createHash("sha256");
        let hashError = null;
        const hashTransform = new Transform({
            transform(chunk, _encoding, callback) {
                if (hashError)
                    return;
                totalBytes += chunk.length;
                if (totalBytes > maxClipBytes) {
                    hashError = new Error(`Clip exceeds maximum byte limit of ${maxClipBytes}`);
                    callback(hashError);
                    return;
                }
                hash.update(chunk);
                callback(null, chunk);
            },
            flush(callback) {
                if (hashError) {
                    callback(hashError);
                    return;
                }
                if (totalBytes === 0) {
                    hashError = new Error("Empty clip not allowed");
                    callback(hashError);
                    return;
                }
                if (declaredLength !== undefined && totalBytes !== declaredLength) {
                    hashError = new Error(`Declared length ${declaredLength} does not match actual ${totalBytes}`);
                    callback(hashError);
                    return;
                }
                callback();
            }
        });
        try {
            await pipeline(stream, hashTransform, createWriteStream(tempPath));
        }
        catch (err) {
            try {
                unlinkSync(tempPath);
            }
            catch { }
            throw err;
        }
        const contentHash = hash.digest("hex");
        const actualBytes = totalBytes;
        const now = Date.now();
        const clipId = randomUUID();
        const permanentName = `${clipId}`;
        const permanentPath = path.join(this.mediaDirectory, permanentName);
        try {
            this.db.transaction(() => {
                const existing = this.db.prepare("SELECT clip_id, filename, content_type, stored_hash, declared_length, created_at, file_path, byte_length FROM clips WHERE set_id = ? AND stored_hash = ?").get(setId, contentHash);
                if (existing) {
                    try {
                        unlinkSync(tempPath);
                    }
                    catch { }
                    throw { existingClip: existing };
                }
                renameSync(tempPath, permanentPath);
                const insertStmt = this.db.prepare("INSERT INTO clips (clip_id, set_id, filename, content_type, stored_hash, declared_length, created_at, file_path, byte_length) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)");
                const updateSetStmt = this.db.prepare("UPDATE capture_sets SET revision = revision + 1, byte_length = byte_length + ? WHERE set_id = ?");
                insertStmt.run(clipId, setId, filename, contentType, contentHash, declaredLength ?? null, now, permanentPath, actualBytes);
                updateSetStmt.run(actualBytes, setId);
            })();
            return {
                clipId,
                setId,
                filename,
                contentType,
                storedHash: contentHash,
                declaredLength,
                byteLength: actualBytes,
                createdAt: now,
            };
        }
        catch (err) {
            if (err.existingClip) {
                const existing = err.existingClip;
                return {
                    clipId: existing.clip_id,
                    setId,
                    filename: existing.filename,
                    contentType: existing.content_type,
                    storedHash: existing.stored_hash,
                    declaredLength: existing.declared_length ?? undefined,
                    byteLength: existing.byte_length,
                    createdAt: existing.created_at,
                };
            }
            try {
                unlinkSync(permanentPath);
            }
            catch { }
            try {
                unlinkSync(tempPath);
            }
            catch { }
            throw err;
        }
    }
    createJob(setId) {
        const setRow = this.db.prepare("SELECT revision FROM capture_sets WHERE set_id = ?").get(setId);
        if (!setRow) {
            throw new Error(`Set ${setId} not found`);
        }
        const revision = setRow.revision;
        const now = Date.now();
        const existingJob = this.db.prepare("SELECT job_id, set_id, status, created_at, updated_at, revision, result_json, error_text, output_directory FROM jobs WHERE set_id = ? AND revision = ?").get(setId, revision);
        if (existingJob) {
            return this.getJob(existingJob.job_id);
        }
        const jobId = `${setId}-job-${now}-${Math.random().toString(36).slice(2, 9)}`;
        const stmt = this.db.prepare("INSERT INTO jobs (job_id, set_id, status, created_at, updated_at, revision, result_json, error_text, output_directory) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)");
        stmt.run(jobId, setId, "awaiting_backend", now, now, revision, null, null, null);
        return {
            jobId,
            setId,
            status: "awaiting_backend",
            createdAt: now,
            updatedAt: now,
            revision,
        };
    }
    getLatestSetJob(setId) {
        const row = this.db.prepare("SELECT job_id FROM jobs WHERE set_id = ? ORDER BY revision DESC LIMIT 1").get(setId);
        return row ? this.getJob(row.job_id) : null;
    }
    getJob(jobId) {
        const row = this.db.prepare("SELECT job_id, set_id, status, created_at, updated_at, revision, result_json, error_text FROM jobs WHERE job_id = ?").get(jobId);
        if (!row)
            return null;
        let result;
        if (row.result_json) {
            try {
                result = publicReconstructionSummary(JSON.parse(row.result_json));
            }
            catch {
                result = undefined;
            }
        }
        return {
            jobId: row.job_id,
            setId: row.set_id,
            status: row.status,
            createdAt: row.created_at,
            updatedAt: row.updated_at,
            revision: row.revision,
            result,
            error: row.error_text?.substring(0, 500),
        };
    }
    getJobInput(jobId) {
        const job = this.getJob(jobId);
        if (!job)
            return null;
        const setRow = this.db.prepare("SELECT party_id FROM capture_sets WHERE set_id = ?").get(job.setId);
        if (!setRow)
            return null;
        const clipRows = this.db.prepare("SELECT clip_id, file_path FROM clips WHERE set_id = ? ORDER BY rowid LIMIT ?").all(job.setId, job.revision);
        const clips = clipRows.map((row) => ({
            clipId: row.clip_id,
            filePath: row.file_path,
        }));
        return {
            jobId: job.jobId,
            setId: job.setId,
            partyId: setRow.party_id,
            revision: job.revision,
            clips,
        };
    }
    markJobRunning(jobId) {
        const now = Date.now();
        const stmt = this.db.prepare("UPDATE jobs SET status = 'running', result_json = NULL, error_text = NULL, output_directory = NULL, updated_at = ? WHERE job_id = ? AND status = 'awaiting_backend'");
        const result = stmt.run(now, jobId);
        return result.changes > 0;
    }
    finishJob(jobId, summary, outputDirectory) {
        if (typeof outputDirectory !== "string" || !path.isAbsolute(outputDirectory))
            return false;
        const validated = publicReconstructionSummary(summary);
        if (!validated)
            return false;
        const jsonString = JSON.stringify(validated);
        const now = Date.now();
        const stmt = this.db.prepare("UPDATE jobs SET status = 'reconstruction_preview', result_json = ?, error_text = NULL, output_directory = ?, updated_at = ? WHERE job_id = ? AND status = 'running'");
        const result = stmt.run(jsonString, outputDirectory, now, jobId);
        return result.changes > 0;
    }
    failJob(jobId, message) {
        if (typeof message !== "string" || !message.trim() || message.length > 500)
            return false;
        const now = Date.now();
        const stmt = this.db.prepare("UPDATE jobs SET status = 'failed', error_text = ?, result_json = NULL, output_directory = NULL, updated_at = ? WHERE job_id = ? AND status = 'running'");
        const result = stmt.run(message, now, jobId);
        return result.changes > 0;
    }
    getJobOutputDirectory(jobId) {
        const row = this.db.prepare("SELECT output_directory FROM jobs WHERE job_id = ? AND status = 'reconstruction_preview'").get(jobId);
        return row?.output_directory || null;
    }
    listPendingJobIds() {
        const rows = this.db.prepare("SELECT job_id FROM jobs WHERE status = 'awaiting_backend' ORDER BY created_at ASC, rowid ASC").all();
        return rows.map((row) => row.job_id);
    }
    listPartyJobIds(partyId) {
        const setRows = this.db.prepare("SELECT set_id FROM capture_sets WHERE party_id = ?").all(partyId);
        const jobIds = [];
        for (const setRow of setRows) {
            const jobRows = this.db.prepare("SELECT job_id FROM jobs WHERE set_id = ?").all(setRow.set_id);
            for (const jobRow of jobRows) {
                if (!jobIds.includes(jobRow.job_id))
                    jobIds.push(jobRow.job_id);
            }
        }
        return jobIds;
    }
    recoverInterruptedJobs() {
        return this.db.prepare("UPDATE jobs SET status = 'failed', error_text = 'Reconstruction was interrupted. Retry the map.', result_json = NULL, output_directory = NULL, updated_at = ? WHERE status = 'running'").run(Date.now()).changes;
    }
    cancelJob(jobId) {
        const row = this.db.prepare("SELECT status FROM jobs WHERE job_id = ?").get(jobId);
        if (!row)
            return false;
        if (row.status === "cancelled") {
            return true;
        }
        let newStatus;
        if (row.status === "awaiting_backend" || row.status === "running" || row.status === "failed" || row.status === "reconstruction_preview") {
            newStatus = "cancelled";
        }
        else {
            return false;
        }
        const now = Date.now();
        const stmt = this.db.prepare("UPDATE jobs SET status = 'cancelled', error_text = NULL, result_json = NULL, output_directory = NULL, updated_at = ? WHERE job_id = ?");
        const result = stmt.run(now, jobId);
        return result.changes > 0;
    }
    retryJob(jobId) {
        const check = this.db.prepare("SELECT status FROM jobs WHERE job_id = ?").get(jobId);
        if (!check) {
            return this.getJob(jobId);
        }
        if (check.status !== "failed" && check.status !== "cancelled") {
            return this.getJob(jobId);
        }
        const now = Date.now();
        const stmt = this.db.prepare("UPDATE jobs SET status = 'awaiting_backend', error_text = NULL, result_json = NULL, output_directory = NULL, updated_at = ? WHERE job_id = ?");
        stmt.run(now, jobId);
        return this.getJob(jobId);
    }
    close() {
        this.db.close();
    }
}
//# sourceMappingURL=capture-store.js.map