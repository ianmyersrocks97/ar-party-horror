import { CaptureStore } from "./capture-store.js";
export interface MapRunnerOptions {
    store: CaptureStore;
    pythonPath: string;
    scriptPath: string;
    checkpointPath: string;
    encoderSourcePath: string;
    outputRoot: string;
    legacyOutputRoot?: string;
    backend?: 'mapanything-apache' | 'room-splat';
    maxFrames?: number;
    timeoutMs?: number;
    isPartyActive: (partyId: string) => boolean;
}
export interface MapRunner {
    start(): void;
    enqueue(jobId: string): void;
    cancel(jobId: string): void;
    cancelParty(partyId: string): void;
    close(): void;
    getScenePath(jobId: string): string | null;
    getJobOutputDirectory(jobId: string): string | null;
}
export declare class MapRunnerImpl implements MapRunner {
    private options;
    private awaitingQueue;
    private activeJob;
    private activeAttempt;
    private attemptCounter;
    private isClosed;
    private recovered;
    constructor(options: MapRunnerOptions);
    start(): void;
    enqueue(jobId: string): void;
    cancel(jobId: string): void;
    cancelParty(partyId: string): void;
    close(): void;
    getScenePath(jobId: string): string | null;
    getJobOutputDirectory(jobId: string): string | null;
    private pumpNext;
    private runJob;
    private failAndAdvance;
    private handleJobTimeout;
    private handleJobCompletion;
    private handleJobError;
    private getClipCountForJob;
}
export declare function createMapRunner(options: MapRunnerOptions): MapRunner;
export declare function MapRunner(options: MapRunnerOptions): MapRunner;
//# sourceMappingURL=map-runner.d.ts.map