import { AnchorMap } from "./events.js";
export interface AuditEntry {
    id: number;
    seq: number;
    roomId: string;
    eventType: string;
    payload: unknown;
    prevHash: string | null;
    hash: string;
    timestamp: number;
}
declare function createDatabase(dbPath: string): {
    getRoom: (roomId: string) => {
        id: string;
        hostId: string;
        phase: string;
        anchorMapVersion: number;
        anchorMap: any;
        createdAt: number;
        updatedAt: number;
        hostKind: string | undefined;
    } | null;
    createRoom: (roomId: string, hostId: string, createdAt: number, hostKind?: string) => void;
    updateRoomPhase: (roomId: string, phase: string, updatedAt: number) => void;
    updateRoomAnchorMap: (roomId: string, anchorMap: AnchorMap, version: number, updatedAt: number) => void;
    getPlayers: (roomId: string) => Array<{
        id: string;
        room_id: string;
        name: string;
        is_host: number;
        front_camera_opt_in: number;
        token: string | null;
        joined_at: number;
    }>;
    addPlayer: (player: {
        id: string;
        roomId: string;
        name: string;
        isHost: boolean;
        frontCameraOptIn: boolean;
        token: string;
        joinedAt: number;
    }) => void;
    updatePlayerToken: (playerId: string, token: string) => void;
    removePlayer: (playerId: string) => void;
    appendAuditLog: (roomId: string, eventType: string, payload: unknown) => {
        hash: string;
        timestamp: number;
        seq: number;
    };
    getAuditLog: (roomId: string, limit?: number) => AuditEntry[];
    verifyAuditChain: (roomId: string) => {
        valid: boolean;
        brokenAt: number | null;
        details: string;
    };
    tamperAuditLogForTest: (roomId: string, seq: number, newPayload: unknown) => void;
    backupDatabase: () => string;
    closeDatabase: () => void;
    storeDesktopController: (controllerId: string, partyId: string, tokenHash: string, createdAt: number) => void;
    getSavedDesktopRooms: () => Array<{
        partyId: string;
        controllerId: string;
        tokenHash: string;
        createdAt: number;
    }>;
    clearStalePlayersForDesktopRooms: () => void;
    getDesktopController: (partyId: string) => {
        controllerId: string;
        tokenHash: string;
    } | null;
    verifyDesktopControllerToken: (partyId: string, token: string) => {
        controllerId: string;
    } | null;
    removeDesktopController: (controllerId: string) => void;
    getDatabasePath: () => string;
};
export declare const defaultDb: {
    getRoom: (roomId: string) => {
        id: string;
        hostId: string;
        phase: string;
        anchorMapVersion: number;
        anchorMap: any;
        createdAt: number;
        updatedAt: number;
        hostKind: string | undefined;
    } | null;
    createRoom: (roomId: string, hostId: string, createdAt: number, hostKind?: string) => void;
    updateRoomPhase: (roomId: string, phase: string, updatedAt: number) => void;
    updateRoomAnchorMap: (roomId: string, anchorMap: AnchorMap, version: number, updatedAt: number) => void;
    getPlayers: (roomId: string) => Array<{
        id: string;
        room_id: string;
        name: string;
        is_host: number;
        front_camera_opt_in: number;
        token: string | null;
        joined_at: number;
    }>;
    addPlayer: (player: {
        id: string;
        roomId: string;
        name: string;
        isHost: boolean;
        frontCameraOptIn: boolean;
        token: string;
        joinedAt: number;
    }) => void;
    updatePlayerToken: (playerId: string, token: string) => void;
    removePlayer: (playerId: string) => void;
    appendAuditLog: (roomId: string, eventType: string, payload: unknown) => {
        hash: string;
        timestamp: number;
        seq: number;
    };
    getAuditLog: (roomId: string, limit?: number) => AuditEntry[];
    verifyAuditChain: (roomId: string) => {
        valid: boolean;
        brokenAt: number | null;
        details: string;
    };
    tamperAuditLogForTest: (roomId: string, seq: number, newPayload: unknown) => void;
    backupDatabase: () => string;
    closeDatabase: () => void;
    storeDesktopController: (controllerId: string, partyId: string, tokenHash: string, createdAt: number) => void;
    getSavedDesktopRooms: () => Array<{
        partyId: string;
        controllerId: string;
        tokenHash: string;
        createdAt: number;
    }>;
    clearStalePlayersForDesktopRooms: () => void;
    getDesktopController: (partyId: string) => {
        controllerId: string;
        tokenHash: string;
    } | null;
    verifyDesktopControllerToken: (partyId: string, token: string) => {
        controllerId: string;
    } | null;
    removeDesktopController: (controllerId: string) => void;
    getDatabasePath: () => string;
};
export declare const getRoom: (roomId: string) => {
    id: string;
    hostId: string;
    phase: string;
    anchorMapVersion: number;
    anchorMap: any;
    createdAt: number;
    updatedAt: number;
    hostKind: string | undefined;
} | null, createRoom: (roomId: string, hostId: string, createdAt: number, hostKind?: string) => void, updateRoomPhase: (roomId: string, phase: string, updatedAt: number) => void, updateRoomAnchorMap: (roomId: string, anchorMap: AnchorMap, version: number, updatedAt: number) => void, getPlayers: (roomId: string) => Array<{
    id: string;
    room_id: string;
    name: string;
    is_host: number;
    front_camera_opt_in: number;
    token: string | null;
    joined_at: number;
}>, addPlayer: (player: {
    id: string;
    roomId: string;
    name: string;
    isHost: boolean;
    frontCameraOptIn: boolean;
    token: string;
    joinedAt: number;
}) => void, updatePlayerToken: (playerId: string, token: string) => void, removePlayer: (playerId: string) => void, appendAuditLog: (roomId: string, eventType: string, payload: unknown) => {
    hash: string;
    timestamp: number;
    seq: number;
}, getAuditLog: (roomId: string, limit?: number) => AuditEntry[], verifyAuditChain: (roomId: string) => {
    valid: boolean;
    brokenAt: number | null;
    details: string;
}, tamperAuditLogForTest: (roomId: string, seq: number, newPayload: unknown) => void, backupDatabase: () => string, closeDatabase: () => void, storeDesktopController: (controllerId: string, partyId: string, tokenHash: string, createdAt: number) => void, getSavedDesktopRooms: () => Array<{
    partyId: string;
    controllerId: string;
    tokenHash: string;
    createdAt: number;
}>, clearStalePlayersForDesktopRooms: () => void, getDesktopController: (partyId: string) => {
    controllerId: string;
    tokenHash: string;
} | null, verifyDesktopControllerToken: (partyId: string, token: string) => {
    controllerId: string;
} | null, removeDesktopController: (controllerId: string) => void, getDatabasePath: () => string;
export { createDatabase };
export type DatabaseAPI = ReturnType<typeof createDatabase>;
//# sourceMappingURL=database.d.ts.map