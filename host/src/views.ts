import { PlayerId, Player, Anchor, AnchorMap, PrivateView as PrivateViewType, PublicPlayer } from "./events.js";

export type PrivateView = PrivateViewType;
export type { PublicPlayer };

export function stripPrivateFields(player: Player): Omit<Player, "token" | "frontCameraOptIn" | "disconnectedAt"> {
  const { token, frontCameraOptIn, disconnectedAt, ...rest } = player;
  return rest;
}

export function createPrivateView(room: { players: Player[]; phase: string; anchorMapVersion: number; anchorMap?: { anchors: Anchor[] } }, playerId: PlayerId): PrivateView {
  const requestingPlayer = room.players.find((p: Player) => p.id === playerId);

  if (!requestingPlayer) {
    throw new Error("Player not found in room");
  }

  const visibleAnchors = room.anchorMap?.anchors || [];

  return {
    playerId,
    visibleAnchors,
    otherPlayers: room.players
      .filter((p: Player) => p.id !== playerId)
      .map(stripPrivateFields),
    phase: room.phase as "lobby" | "scan" | "play" | "ended",
    isHost: requestingPlayer.isHost,
    anchorMapVersion: room.anchorMapVersion,
    personalState: {},
  };
}

export function filterAnchorMapForPlayer(anchorMap: AnchorMap | null, playerId: PlayerId, isHost: boolean): Anchor[] {
  if (!anchorMap) return [];
  return anchorMap.anchors;
}

export function createRoomStateSnapshot(room: { players: Player[]; phase: string; anchorMapVersion: number; id: string; hostId: string; createdAt: number; hostKind?: string; hostPaused?: boolean }): unknown {
  return {
    id: room.id,
    hostId: room.hostId,
    players: room.players.map(stripPrivateFields),
    phase: room.phase,
    createdAt: room.createdAt,
    anchorMapVersion: room.anchorMapVersion,
    ...(room.hostKind ? { hostKind: room.hostKind } : {}),
    ...(room.hostPaused !== undefined ? { hostPaused: room.hostPaused } : {}),
  };
}