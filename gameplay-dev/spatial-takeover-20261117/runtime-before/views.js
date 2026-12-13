export function stripPrivateFields(player) {
    const { token, frontCameraOptIn, ...rest } = player;
    return rest;
}
export function createPrivateView(room, playerId) {
    const requestingPlayer = room.players.find((p) => p.id === playerId);
    if (!requestingPlayer) {
        throw new Error("Player not found in room");
    }
    const visibleAnchors = room.anchorMap?.anchors || [];
    return {
        playerId,
        visibleAnchors,
        otherPlayers: room.players
            .filter((p) => p.id !== playerId)
            .map(stripPrivateFields),
        phase: room.phase,
        isHost: requestingPlayer.isHost,
        anchorMapVersion: room.anchorMapVersion,
        personalState: {},
    };
}
export function filterAnchorMapForPlayer(anchorMap, playerId, isHost) {
    if (!anchorMap)
        return [];
    return anchorMap.anchors;
}
export function createRoomStateSnapshot(room) {
    return {
        id: room.id,
        hostId: room.hostId,
        players: room.players.map(stripPrivateFields),
        phase: room.phase,
        createdAt: room.createdAt,
        anchorMapVersion: room.anchorMapVersion,
        ...(room.hostKind ? { hostKind: room.hostKind } : {}),
    };
}
//# sourceMappingURL=views.js.map