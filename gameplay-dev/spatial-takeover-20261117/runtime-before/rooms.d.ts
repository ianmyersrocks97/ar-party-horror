import { PartyId, PlayerId, PlayerToken, Room, JoinRequest, JoinResponse, CreateRoomResponse, ReadyResponse, ReconnectRequest, ReconnectResponse, AnchorMap } from "./events.js";
import { type DatabaseAPI } from "./database.js";
export type { Room } from "./events.js";
export interface RoomsAPI {
    createParty: (hostName: string, frontCameraOptIn: boolean) => CreateRoomResponse;
    createDesktopParty: (hostName: string) => {
        ok: boolean;
        partyId?: string;
        controllerId?: string;
        controllerToken?: string;
        room?: Room;
        error?: string;
    };
    authenticateDesktopController: (partyId: string, token: string) => string | null;
    joinParty: (request: JoinRequest) => JoinResponse;
    reconnectParty: (request: ReconnectRequest) => ReconnectResponse;
    setPlayerReady: (partyId: PartyId, playerId: PlayerId, token: PlayerToken, ready: boolean) => ReadyResponse;
    leaveParty: (partyId: PartyId, playerId: PlayerId, token: PlayerToken) => boolean;
    getParty: (partyId: PartyId) => Room | undefined;
    setPartyPhase: (partyId: PartyId, phase: Room["phase"]) => Room | null;
    setPartyAnchorMap: (partyId: PartyId, anchorMap: AnchorMap) => Room | null;
    getPartyAnchorMap: (partyId: PartyId) => AnchorMap | null;
    getAllParties: () => Room[];
    findPartyByPlayer: (playerId: PlayerId) => Room | undefined;
    isHost: (partyId: PartyId, playerId: PlayerId) => boolean;
    getPlayerToken: (playerId: PlayerId) => PlayerToken | undefined;
    getPlayerByToken: (token: PlayerToken) => PlayerId | null;
    generatePartyId: () => PartyId;
    generatePlayerId: () => PlayerId;
    canEnterPlay: (anchorMap: AnchorMap | null) => {
        ok: true;
    } | {
        ok: false;
        code: string;
        message: string;
    };
    logRoomCreate: (roomId: string, hostId: string, hostName: string) => {
        hash: string;
        timestamp: number;
        seq: number;
    };
    logPlayerJoin: (roomId: string, playerId: string, playerName: string, frontCameraOptIn: boolean) => {
        hash: string;
        timestamp: number;
        seq: number;
    };
    logPlayerReady: (roomId: string, playerId: string, ready: boolean) => {
        hash: string;
        timestamp: number;
        seq: number;
    };
    logPlayerLeave: (roomId: string, playerId: string) => {
        hash: string;
        timestamp: number;
        seq: number;
    };
    logAllStop: (roomId: string, reason: string, triggeredBy: string) => {
        hash: string;
        timestamp: number;
        seq: number;
    };
    logPhaseChange: (roomId: string, from: string, to: string) => {
        hash: string;
        timestamp: number;
        seq: number;
    };
    logAnchorMapUpdate: (roomId: string, anchors: unknown[], version: number) => {
        hash: string;
        timestamp: number;
        seq: number;
    };
}
declare function createRooms(db: DatabaseAPI): RoomsAPI;
declare const defaultRooms: RoomsAPI;
export declare const createParty: (hostName: string, frontCameraOptIn: boolean) => CreateRoomResponse;
export declare const createDesktopParty: (hostName: string) => {
    ok: boolean;
    partyId?: string;
    controllerId?: string;
    controllerToken?: string;
    room?: Room;
    error?: string;
};
export declare const authenticateDesktopController: (partyId: string, token: string) => string | null;
export declare const joinParty: (request: JoinRequest) => JoinResponse;
export declare const reconnectParty: (request: ReconnectRequest) => ReconnectResponse;
export declare const setPlayerReady: (partyId: PartyId, playerId: PlayerId, token: PlayerToken, ready: boolean) => ReadyResponse;
export declare const leaveParty: (partyId: PartyId, playerId: PlayerId, token: PlayerToken) => boolean;
export declare const getParty: (partyId: PartyId) => Room | undefined;
export declare const setPartyPhase: (partyId: PartyId, phase: Room["phase"]) => Room | null;
export declare const setPartyAnchorMap: (partyId: PartyId, anchorMap: AnchorMap) => Room | null;
export declare const getPartyAnchorMap: (partyId: PartyId) => AnchorMap | null;
export declare const getAllParties: () => Room[];
export declare const findPartyByPlayer: (playerId: PlayerId) => Room | undefined;
export declare const isHost: (partyId: PartyId, playerId: PlayerId) => boolean;
export declare const getPlayerToken: (playerId: PlayerId) => PlayerToken | undefined;
export declare const getPlayerByToken: (token: PlayerToken) => PlayerId | null;
export declare const generatePartyId: () => PartyId;
export declare const generatePlayerId: () => PlayerId;
export declare const canEnterPlay: (anchorMap: AnchorMap | null) => {
    ok: true;
} | {
    ok: false;
    code: string;
    message: string;
};
export declare const logRoomCreate: (roomId: string, hostId: string, hostName: string) => {
    hash: string;
    timestamp: number;
    seq: number;
};
export declare const logPlayerJoin: (roomId: string, playerId: string, playerName: string, frontCameraOptIn: boolean) => {
    hash: string;
    timestamp: number;
    seq: number;
};
export declare const logPlayerReady: (roomId: string, playerId: string, ready: boolean) => {
    hash: string;
    timestamp: number;
    seq: number;
};
export declare const logPlayerLeave: (roomId: string, playerId: string) => {
    hash: string;
    timestamp: number;
    seq: number;
};
export declare const logAllStop: (roomId: string, reason: string, triggeredBy: string) => {
    hash: string;
    timestamp: number;
    seq: number;
};
export declare const logPhaseChange: (roomId: string, from: string, to: string) => {
    hash: string;
    timestamp: number;
    seq: number;
};
export declare const logAnchorMapUpdate: (roomId: string, anchors: unknown[], version: number) => {
    hash: string;
    timestamp: number;
    seq: number;
};
export { createRooms, defaultRooms };
//# sourceMappingURL=rooms.d.ts.map