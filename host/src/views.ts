import { PlayerId, Player, Anchor, AnchorMap } from "./events";

export interface PrivateView {
  playerId: PlayerId;
  visibleAnchors: Anchor[];
  otherPlayers: Omit<Player, "frontCameraOptIn">[];
  phase: "lobby" | "scan" | "play" | "ended";
  isHost: boolean;
  anchorMapVersion: number;
  personalState: Record<string, unknown>;
}

export function stripPrivateView(fullState: { room: any; requestingPlayerId: PlayerId }): PrivateView {
  const { room, requestingPlayerId } = fullState;
  const requestingPlayer = room.players.find((p: Player) => p.id === requestingPlayerId);

  if (!requestingPlayer) {
    throw new Error("Player not found in room");
  }

  const visibleAnchors = room.anchorMap?.anchors || [];

  return {
    playerId: requestingPlayerId,
    visibleAnchors,
    otherPlayers: room.players
      .filter((p: Player) => p.id !== requestingPlayerId)
      .map(({ frontCameraOptIn, ...rest }: Player) => rest),
    phase: room.phase,
    isHost: requestingPlayer.isHost,
    anchorMapVersion: room.anchorMapVersion,
    personalState: {},
  };
}

export function createPrivateView(room: any, playerId: PlayerId): PrivateView {
  return stripPrivateView({ room, requestingPlayerId: playerId });
}

export function filterAnchorMapForPlayer(anchorMap: AnchorMap | null, playerId: PlayerId, isHost: boolean): Anchor[] {
  if (!anchorMap) return [];
  if (isHost) return anchorMap.anchors;
  return anchorMap.anchors;
}