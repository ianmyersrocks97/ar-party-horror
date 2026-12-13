export interface CaptureStoreConstructorOptions {
    databasePath: string;
    mediaDirectory: string;
    maxClipBytes?: number;
}
export declare class CaptureStore {
    private db;
    private mediaDirectory;
    private maxClipBytes;
    constructor({ databasePath, mediaDirectory, maxClipBytes }: CaptureStoreConstructorOptions);
    private ensureSchemaColumns;
    createSet(partyId: string): {
        setId: string;
        uploadToken: string;
    };
    authenticateUpload(setId: string, token: string): boolean;
    getSet(setId: string): SetInfo | null;
    addClip(setId: string, { filename, contentType, stream, declaredLength }: {
        filename: string;
        contentType: string;
        stream: NodeJS.ReadableStream;
        declaredLength?: number;
    }): Promise<Clip>;
    createJob(setId: string): JobInfo;
    getLatestSetJob(setId: string): JobInfo | null;
    getJob(jobId: string): JobInfo | null;
    getJobInput(jobId: string): JobInput | null;
    markJobRunning(jobId: string): boolean;
    finishJob(jobId: string, summary: ReconstructionSummary, outputDirectory: string): boolean;
    failJob(jobId: string, message: string): boolean;
    getJobOutputDirectory(jobId: string): string | null;
    listPendingJobIds(): string[];
    listPartyJobIds(partyId: string): string[];
    recoverInterruptedJobs(): number;
    cancelJob(jobId: string): boolean;
    retryJob(jobId: string): JobInfo | null;
    close(): void;
}
interface Clip {
    clipId: string;
    setId: string;
    filename: string;
    contentType: string;
    storedHash: string;
    declaredLength?: number;
    byteLength: number;
    createdAt: number;
}
export interface SetInfo {
    setId: string;
    partyId: string;
    createdAt: number;
    revision: number;
    byteLength: number;
    clipCount: number;
    clips?: ReadonlyArray<{
        clipId: string;
        filename: string;
        contentType: string;
        storedHash: string;
        declaredLength?: number;
        byteLength: number;
        createdAt: number;
    }> | undefined;
}
export type JobStatus = "awaiting_backend" | "running" | "failed" | "reconstruction_preview" | "cancelled";
export interface JobInput {
    jobId: string;
    setId: string;
    partyId: string;
    revision: number;
    clips: Array<{
        clipId: string;
        filePath: string;
    }>;
}
export interface ReconstructionSummary {
    backend: "mapanything-apache" | "room-splat";
    frameCount: number;
    clipCount: number;
    vertexCount: number;
    faceCount: number;
    warnings: string[];
    gaussianCount?: number;
    objectCount?: number;
}
export interface JobInfo {
    jobId: string;
    setId: string;
    status: JobStatus;
    createdAt: number;
    updatedAt: number;
    revision: number;
    result?: ReconstructionSummary;
    error?: string;
}
export {};
//# sourceMappingURL=capture-store.d.ts.map