import path from "path";
import * as fs from "fs";
import { spawn } from "child_process";
function terminateAttempt(child, descendants) {
    if (descendants && process.platform === 'win32' && child.pid) {
        // This PID belongs to the active attempt. Include its Brush subprocess.
        const killer = spawn('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
        killer.on('error', () => child.kill());
    }
    else
        child.kill();
}
export class MapRunnerImpl {
    options;
    awaitingQueue = new Set();
    activeJob = null;
    activeAttempt = null;
    attemptCounter = 0;
    isClosed = false;
    recovered = false;
    constructor(options) {
        this.options = options;
        if (!fs.existsSync(options.outputRoot)) {
            fs.mkdirSync(options.outputRoot, { recursive: true });
        }
    }
    start() {
        if (this.isClosed)
            return;
        if (!this.recovered) {
            this.options.store.recoverInterruptedJobs();
            this.recovered = true;
        }
        const pendingIds = this.options.store.listPendingJobIds();
        for (const jobId of pendingIds) {
            if (!this.awaitingQueue.has(jobId)) {
                this.awaitingQueue.add(jobId);
            }
        }
        this.pumpNext();
    }
    enqueue(jobId) {
        if (this.isClosed)
            return;
        if (this.options.store.getJob(jobId)?.status !== "awaiting_backend")
            return;
        if (!this.awaitingQueue.has(jobId)) {
            this.awaitingQueue.add(jobId);
        }
        this.pumpNext();
    }
    cancel(jobId) {
        if (this.isClosed)
            return;
        this.awaitingQueue.delete(jobId);
        this.options.store.cancelJob(jobId);
        if (this.activeJob === jobId && this.activeAttempt) {
            this.activeAttempt.cancelled = true;
            terminateAttempt(this.activeAttempt.child, this.options.backend === 'room-splat');
        }
        this.pumpNext();
    }
    cancelParty(partyId) {
        const jobIds = this.options.store.listPartyJobIds(partyId);
        for (const jobId of jobIds) {
            this.cancel(jobId);
        }
    }
    close() {
        this.isClosed = true;
        this.awaitingQueue.clear();
        if (this.activeAttempt) {
            this.options.store.cancelJob(this.activeJob);
            this.activeAttempt.cancelled = true;
            terminateAttempt(this.activeAttempt.child, this.options.backend === 'room-splat');
            clearTimeout(this.activeAttempt.timeoutId);
        }
    }
    getScenePath(jobId) {
        const outputDir = this.options.store.getJobOutputDirectory(jobId);
        if (!outputDir)
            return null;
        const sceneGlbPath = path.join(outputDir, "scene.glb");
        try {
            const realScenePath = fs.realpathSync(sceneGlbPath);
            const allowed = [this.options.outputRoot, this.options.legacyOutputRoot].filter(Boolean).some(root => {
                try {
                    return realScenePath.startsWith(fs.realpathSync(root) + path.sep);
                }
                catch {
                    return false;
                }
            });
            if (!allowed) {
                return null;
            }
            const stats = fs.statSync(realScenePath);
            if (!stats.isFile())
                return null;
            return realScenePath;
        }
        catch {
            return null;
        }
    }
    getJobOutputDirectory(jobId) {
        return this.options.store.getJobOutputDirectory(jobId);
    }
    pumpNext() {
        if (this.isClosed)
            return;
        if (this.activeJob !== null)
            return;
        const nextJobId = this.awaitingQueue.values().next().value;
        if (!nextJobId)
            return;
        const jobInput = this.options.store.getJobInput(nextJobId);
        if (!jobInput) {
            this.awaitingQueue.delete(nextJobId);
            this.options.store.failJob(nextJobId, "Failed to retrieve job input");
            this.pumpNext();
            return;
        }
        const { partyId } = jobInput;
        if (!this.options.isPartyActive(partyId)) {
            this.awaitingQueue.delete(nextJobId);
            this.options.store.cancelJob(nextJobId);
            this.pumpNext();
            return;
        }
        this.awaitingQueue.delete(nextJobId);
        this.activeJob = nextJobId;
        try {
            this.runJob(nextJobId);
        }
        catch {
            this.failAndAdvance(nextJobId, "Reconstruction could not start. Retry the map.");
        }
    }
    runJob(jobId) {
        const jobInput = this.options.store.getJobInput(jobId);
        if (!jobInput) {
            this.failAndAdvance(jobId, "Failed to retrieve job input");
            return;
        }
        const { jobId: inputJobId, setId, partyId, revision, clips } = jobInput;
        if (!this.options.store.markJobRunning(jobId)) {
            this.activeJob = null;
            this.pumpNext();
            return;
        }
        if (!this.options.isPartyActive(partyId)) {
            this.failAndAdvance(jobId, "Party no longer active");
            return;
        }
        if (clips.length < 1 || clips.length > 3) {
            this.failAndAdvance(jobId, "Invalid clip count: must be 1-3");
            return;
        }
        for (const clip of clips) {
            if (!clip.filePath || !path.isAbsolute(clip.filePath)) {
                this.failAndAdvance(jobId, "Invalid clip file path");
                return;
            }
            if (!fs.existsSync(clip.filePath) || !fs.statSync(clip.filePath).isFile() || fs.statSync(clip.filePath).size === 0) {
                this.failAndAdvance(jobId, "A saved video is unavailable. Upload it again.");
                return;
            }
        }
        this.attemptCounter++;
        const attemptId = this.attemptCounter;
        const attemptDir = fs.mkdtempSync(path.join(this.options.outputRoot, "map-"));
        const manifest = {
            jobId: inputJobId,
            setId,
            revision,
            clips: clips.map((c) => ({
                clipId: c.clipId,
                filePath: c.filePath,
            })),
        };
        const manifestPath = path.join(attemptDir, "manifest.json");
        fs.writeFileSync(manifestPath, JSON.stringify(manifest), { flag: "wx" });
        const outputDir = path.join(attemptDir, "output");
        fs.mkdirSync(outputDir, { recursive: true });
        const maxFrames = this.options.maxFrames ?? 24;
        const timeoutMs = this.options.timeoutMs ?? 20 * 60 * 1000;
        const pythonPath = this.options.pythonPath;
        const scriptPath = this.options.scriptPath;
        const checkpointPath = this.options.checkpointPath;
        const encoderSourcePath = this.options.encoderSourcePath;
        const args = this.options.backend === 'room-splat' ? [scriptPath,
            '--manifest', manifestPath, '--output-dir', outputDir, '--max-frames', String(maxFrames), '--device', 'cuda'] : [
            scriptPath,
            "--manifest",
            manifestPath,
            "--output-dir",
            outputDir,
            "--checkpoint",
            checkpointPath,
            "--encoder-source",
            encoderSourcePath,
            "--max-frames",
            String(maxFrames),
            "--device",
            "cuda",
        ];
        const child = spawn(pythonPath, args, {
            shell: false,
            windowsHide: true,
            stdio: ["ignore", "pipe", "pipe"],
            env: {
                ...process.env,
                HF_HUB_OFFLINE: "1",
                TRANSFORMERS_OFFLINE: "1",
                PYTHONUTF8: '1',
                PYTHONIOENCODING: 'utf-8',
            },
        });
        let stderrBounded = "";
        let stdoutBounded = "";
        const stderrLimit = 64 * 1024;
        const stdoutLimit = 64 * 1024;
        let stderrCollected = 0;
        let stdoutCollected = 0;
        const handleStderr = (chunk) => { stderrBounded = (stderrBounded + chunk.toString("utf8")).slice(-stderrLimit); };
        const handleStdout = (chunk) => { stdoutBounded = (stdoutBounded + chunk.toString("utf8")).slice(-stdoutLimit); };
        child.stderr.on("data", handleStderr);
        child.stdout.on("data", handleStdout);
        const timeoutId = setTimeout(() => {
            this.handleJobTimeout(jobId, attemptId, child, stderrBounded, stdoutBounded);
        }, timeoutMs);
        const context = { child, outputDir, attemptId, timeoutId };
        this.activeAttempt = context;
        let exitCode = null;
        let exitCodeSet = false;
        const handleExit = (code) => {
            exitCode = code;
            exitCodeSet = true;
        };
        child.on("exit", handleExit);
        child.on("close", (code) => {
            clearTimeout(timeoutId);
            try {
                fs.writeFileSync(path.join(attemptDir, "stdout.log"), stdoutBounded);
                fs.writeFileSync(path.join(attemptDir, "stderr.log"), stderrBounded);
            }
            catch { /* Diagnostics must not prevent queue cleanup. */ }
            child.stderr.removeListener("data", handleStderr);
            child.stdout.removeListener("data", handleStdout);
            child.removeListener("exit", handleExit);
            setImmediate(() => {
                this.handleJobCompletion(jobId, attemptId, child, stderrBounded, stdoutBounded, exitCodeSet ? exitCode : code);
            });
        });
        child.on("error", (err) => {
            clearTimeout(timeoutId);
            child.removeListener("exit", handleExit);
            this.handleJobError(jobId, attemptId, err);
        });
    }
    failAndAdvance(jobId, message) {
        this.options.store.failJob(jobId, message);
        this.awaitingQueue.delete(jobId);
        if (this.activeJob === jobId)
            this.activeJob = null;
        this.pumpNext();
    }
    handleJobTimeout(jobId, attemptId, child, stderrBounded, stdoutBounded) {
        if (this.isClosed || this.activeJob !== jobId || this.activeAttempt?.attemptId !== attemptId)
            return;
        this.options.store.failJob(jobId, "Reconstruction timed out");
        this.activeAttempt.timedOut = true;
        terminateAttempt(child, this.options.backend === 'room-splat');
    }
    handleJobCompletion(jobId, attemptId, child, stderrBounded, stdoutBounded, code) {
        if (this.activeJob !== jobId || this.activeAttempt?.attemptId !== attemptId)
            return;
        const context = this.activeAttempt;
        const outputDir = context.outputDir;
        this.activeAttempt = null;
        if (this.isClosed || context.cancelled || context.timedOut) {
            this.activeJob = null;
            this.pumpNext();
            return;
        }
        const input = this.options.store.getJobInput(jobId);
        if (!input || !this.options.isPartyActive(input.partyId)) {
            this.options.store.cancelJob(jobId);
            this.activeJob = null;
            this.pumpNext();
            return;
        }
        const resultPath = path.join(outputDir, "result.json");
        let resultJson = null;
        try {
            if (fs.existsSync(resultPath)) {
                if (!fs.statSync(resultPath).isFile() || fs.statSync(resultPath).size > 64 * 1024) {
                    this.failAndAdvance(jobId, "Reconstruction returned an invalid result.");
                    return;
                }
                const resultData = fs.readFileSync(resultPath, "utf8");
                if (resultData.length > 64 * 1024) {
                    this.failAndAdvance(jobId, "result.json too large");
                    return;
                }
                resultJson = JSON.parse(resultData);
            }
        }
        catch {
            // invalid or missing result.json
        }
        const validExit = code === 0 && !context.spawnError;
        const validIdentity = resultJson?.status === "reconstruction_preview" && resultJson?.jobId === jobId && resultJson?.setId === input.setId && resultJson?.revision === input.revision;
        const expectedBackend = this.options.backend ?? 'mapanything-apache';
        const validBackend = resultJson?.backend === expectedBackend;
        const validFrameCount = Number.isInteger(resultJson?.frameCount) && resultJson.frameCount >= 4 && resultJson.frameCount <= (this.options.maxFrames ?? 24);
        const validClipCount = resultJson?.clipCount === this.getClipCountForJob(jobId);
        const validVertexCount = Number.isSafeInteger(resultJson?.vertexCount) && resultJson.vertexCount > 0;
        const validFaceCount = Number.isSafeInteger(resultJson?.faceCount) && resultJson.faceCount > 0;
        const validWarnings = Array.isArray(resultJson?.warnings) && resultJson.warnings.length <= 20 && resultJson.warnings.every((w) => typeof w === "string" && w.length <= 500);
        const validArtifacts = resultJson?.artifacts?.scene === "scene.glb" &&
            resultJson?.artifacts?.frames === "frames.json" &&
            resultJson?.artifacts?.cameras === "cameras.json" &&
            (expectedBackend !== 'room-splat' || (resultJson?.artifacts?.room === 'room/scene-index.json' &&
                Number.isSafeInteger(resultJson.gaussianCount) && resultJson.gaussianCount > 1000 &&
                Number.isSafeInteger(resultJson.objectCount) && resultJson.objectCount > 0 && resultJson.objectCount <= 100));
        let glbValid = false;
        let artifactPathsValid = false;
        if (validExit && validIdentity && validBackend && validFrameCount && validClipCount &&
            validVertexCount && validFaceCount && validWarnings && validArtifacts) {
            const glbPath = path.join(outputDir, "scene.glb");
            const framesPath = path.join(outputDir, "frames.json");
            const camerasPath = path.join(outputDir, "cameras.json");
            try {
                const glbStat = fs.statSync(glbPath);
                const framesStat = fs.statSync(framesPath);
                const camerasStat = fs.statSync(camerasPath);
                if (glbStat.isFile() && framesStat.isFile() && camerasStat.isFile() &&
                    glbStat.size > 0 && framesStat.size > 0 && camerasStat.size > 0 &&
                    glbStat.size <= 512 * 1024 * 1024) {
                    const fd = fs.openSync(glbPath, "r");
                    const header = Buffer.alloc(12);
                    const bytesRead = fs.readSync(fd, header, 0, 12, null);
                    fs.closeSync(fd);
                    if (bytesRead >= 12) {
                        const magic = header.subarray(0, 4).toString("ascii");
                        const declaredLength = header.readUInt32LE(8);
                        if (magic === "glTF" && header.readUInt32LE(4) === 2 && declaredLength === glbStat.size) {
                            glbValid = true;
                        }
                    }
                }
            }
            catch {
                glbValid = false;
            }
            artifactPathsValid = glbValid;
            if (artifactPathsValid && expectedBackend === 'room-splat') {
                try {
                    const roomPath = path.join(outputDir, 'room', 'scene-index.json');
                    const stat = fs.statSync(roomPath);
                    if (!stat.isFile() || stat.size > 512 * 1024)
                        throw new Error('Invalid room manifest');
                    const room = JSON.parse(fs.readFileSync(roomPath, 'utf8'));
                    const roomRoot = fs.realpathSync(path.dirname(roomPath));
                    artifactPathsValid = room.version === 1 && room.gaussianCount === resultJson.gaussianCount &&
                        Array.isArray(room.objects) && room.objects.length === resultJson.objectCount &&
                        [room.background, ...room.objects.map((o) => o.ply)].filter(Boolean).every((file) => {
                            if (typeof file !== 'string' || !/^[a-zA-Z0-9_-]+\.ply$/.test(file))
                                return false;
                            const full = fs.realpathSync(path.join(roomRoot, file));
                            return full.startsWith(roomRoot + path.sep) && fs.statSync(full).isFile() && fs.statSync(full).size > 100;
                        });
                }
                catch {
                    artifactPathsValid = false;
                }
            }
        }
        if (!validExit || !validIdentity || !validBackend || !validFrameCount || !validClipCount ||
            !validVertexCount || !validFaceCount || !validWarnings || !validArtifacts || !artifactPathsValid) {
            this.options.store.failJob(jobId, "Reconstruction failed");
            this.activeJob = null;
            this.pumpNext();
            return;
        }
        const summary = {
            backend: expectedBackend,
            frameCount: resultJson.frameCount,
            clipCount: resultJson.clipCount,
            vertexCount: resultJson.vertexCount,
            faceCount: resultJson.faceCount,
            warnings: resultJson.warnings,
            ...(expectedBackend === 'room-splat' ? { gaussianCount: resultJson.gaussianCount, objectCount: resultJson.objectCount } : {}),
        };
        if (!this.options.store.finishJob(jobId, summary, outputDir)) {
            this.options.store.failJob(jobId, "Reconstruction could not be saved. Retry the map.");
        }
        this.activeJob = null;
        this.pumpNext();
    }
    handleJobError(jobId, attemptId, err) {
        if (this.isClosed || this.activeJob !== jobId || this.activeAttempt?.attemptId !== attemptId)
            return;
        this.activeAttempt.spawnError = true;
    }
    getClipCountForJob(jobId) {
        const jobInput = this.options.store.getJobInput(jobId);
        return jobInput?.clips.length ?? 0;
    }
}
export function createMapRunner(options) {
    return new MapRunnerImpl(options);
}
// Factory that can be called with `new` for test compatibility
export function MapRunner(options) {
    return new MapRunnerImpl(options);
}
//# sourceMappingURL=map-runner.js.map