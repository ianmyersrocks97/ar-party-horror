import type { AuditEntry } from "./database.js";
export type { AuditEntry } from "./database.js";
export declare function logRoomCreate(roomId: string, hostId: string, hostName: string): {
    hash: string;
    timestamp: number;
    seq: number;
};
export declare function logPlayerJoin(roomId: string, playerId: string, playerName: string, frontCameraOptIn: boolean): {
    hash: string;
    timestamp: number;
    seq: number;
};
export declare function logPlayerReady(roomId: string, playerId: string, ready: boolean): {
    hash: string;
    timestamp: number;
    seq: number;
};
export declare function logPlayerLeave(roomId: string, playerId: string): {
    hash: string;
    timestamp: number;
    seq: number;
};
export declare function logAllStop(roomId: string, reason: string, triggeredBy: string): {
    hash: string;
    timestamp: number;
    seq: number;
};
export declare function logPhaseChange(roomId: string, from: string, to: string): {
    hash: string;
    timestamp: number;
    seq: number;
};
export declare function logAnchorMapUpdate(roomId: string, anchors: unknown[], version: number): {
    hash: string;
    timestamp: number;
    seq: number;
};
export declare function getRoomAuditTrail(roomId: string, limit?: number): AuditEntry[];
export declare function verifyAuditChain(roomId: string): {
    valid: boolean;
    brokenAt: number | null;
    details: string;
};
export declare function tamperAuditForTest(roomId: string, seq: number, newPayload: unknown): void;
//# sourceMappingURL=audit.d.ts.map