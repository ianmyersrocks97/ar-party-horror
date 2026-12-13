import { PlayerId, Player, Anchor, AnchorMap, PrivateView as PrivateViewType, PublicPlayer } from "./events.js";
export type PrivateView = PrivateViewType;
export type { PublicPlayer };
export declare function stripPrivateFields(player: Player): Omit<Player, "token" | "frontCameraOptIn">;
export declare function createPrivateView(room: {
    players: Player[];
    phase: string;
    anchorMapVersion: number;
    anchorMap?: {
        anchors: Anchor[];
    };
}, playerId: PlayerId): PrivateView;
export declare function filterAnchorMapForPlayer(anchorMap: AnchorMap | null, playerId: PlayerId, isHost: boolean): Anchor[];
export declare function createRoomStateSnapshot(room: {
    players: Player[];
    phase: string;
    anchorMapVersion: number;
    id: string;
    hostId: string;
    createdAt: number;
    hostKind?: string;
}): unknown;
//# sourceMappingURL=views.d.ts.map