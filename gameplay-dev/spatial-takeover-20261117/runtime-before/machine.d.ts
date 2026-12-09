export interface PartyContext {
    partyId: string;
    hostId: string;
    players: Array<{
        id: string;
        name: string;
        isHost: boolean;
        ready?: boolean;
        frontCameraOptIn?: boolean;
    }>;
    anchorMapVersion: number;
    anchorMap: unknown | null;
    allStopTriggered: boolean;
    allStopReason: string | null;
    socketGeneration: number;
}
export type PartyEvent = {
    type: "PLAYER_JOINED";
    player: {
        id: string;
        name: string;
        isHost: boolean;
        frontCameraOptIn?: boolean;
    };
} | {
    type: "PLAYER_LEFT";
    playerId: string;
} | {
    type: "PLAYER_READY";
    playerId: string;
    ready: boolean;
} | {
    type: "ALL_READY";
} | {
    type: "ANCHOR_MAP_RECEIVED";
    anchorMap: {
        version: number;
        anchors: unknown[];
    };
} | {
    type: "HOST_REQUESTS_PLAY";
} | {
    type: "ALL_STOP";
    reason: string;
    triggeredBy: string;
    timestamp?: number;
} | {
    type: "RESET";
} | {
    type: "SOCKET_DISCONNECTED";
};
export declare const partyMachine: import("xstate").StateMachine<PartyContext, {
    type: "PLAYER_JOINED";
    player: {
        id: string;
        name: string;
        isHost: boolean;
        frontCameraOptIn?: boolean;
    };
} | {
    type: "PLAYER_LEFT";
    playerId: string;
} | {
    type: "PLAYER_READY";
    playerId: string;
    ready: boolean;
} | {
    type: "ALL_READY";
} | {
    type: "ANCHOR_MAP_RECEIVED";
    anchorMap: {
        version: number;
        anchors: unknown[];
    };
} | {
    type: "HOST_REQUESTS_PLAY";
} | {
    type: "ALL_STOP";
    reason: string;
    triggeredBy: string;
    timestamp?: number;
} | {
    type: "RESET";
} | {
    type: "SOCKET_DISCONNECTED";
}, {}, never, never, {
    type: "anchorsAllowPlay";
    params: unknown;
}, never, "lobby" | "scan" | "play" | "ended", string, import("xstate").NonReducibleUnknown, import("xstate").NonReducibleUnknown, import("xstate").EventObject, import("xstate").MetaObject, {
    id: "party";
    states: {
        readonly lobby: {};
        readonly scan: {};
        readonly play: {};
        readonly ended: {};
    };
}, import("xstate").MetaObject>;
export declare function getSnapshotForPlayer(actor: any, playerId: string): unknown;
//# sourceMappingURL=machine.d.ts.map