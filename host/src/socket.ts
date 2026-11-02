import { Server, Socket } from "socket.io";
import { PartyId, PlayerId, Room, Player, ClientToServerEventMap, ServerToClientEventMap, safeParse, JoinRequest, AllStop, PhaseChange, AnchorMap, Anchor } from "./events";
import { joinParty, leaveParty, getParty, setPartyPhase, isHost, findPartyByPlayer } from "./rooms";
import { appendAuditLog } from "./database";
import { stripPrivateView } from "./views";

type TypedSocket = Socket<ClientToServerEventMap, ServerToClientEventMap>;

const playerSockets = new Map<PlayerId, TypedSocket>();

export function registerSocketHandlers(io: Server) {
  io.on("connection", (socket: TypedSocket) => {
    let currentPlayerId: PlayerId | null = null;
    let currentPartyId: PartyId | null = null;

    socket.on("join", (data) => {
      const parsed = safeParse(JoinRequest.shape, data);
      if (!parsed.success) {
        socket.emit("error", { code: "INVALID_REQUEST", message: "Invalid join request" });
        return;
      }

      const response = joinParty(parsed.data);
      if (!response.ok) {
        socket.emit("joined", response);
        return;
      }

      currentPlayerId = response.playerId!;
      currentPartyId = parsed.data.partyId;
      playerSockets.set(currentPlayerId, socket);

      socket.join(`room:${currentPartyId}`);
      socket.emit("joined", response);

      const room = response.room!;
      socket.to(`room:${currentPartyId}`).emit("playerJoined", room.players.find((p) => p.id === currentPlayerId)!);

      appendAuditLog(currentPartyId, "player_joined", { playerId: currentPlayerId, playerName: parsed.data.playerName });
    });

    socket.on("leave", (data) => {
      if (!currentPartyId || !currentPlayerId) return;

      leaveParty(currentPartyId, currentPlayerId);
      playerSockets.delete(currentPlayerId);
      socket.leave(`room:${currentPartyId}`);
      socket.to(`room:${currentPartyId}`).emit("playerLeft", { playerId: currentPlayerId });

      appendAuditLog(currentPartyId, "player_left", { playerId: currentPlayerId });

      currentPartyId = null;
      currentPlayerId = null;
    });

    socket.on("ready", (data) => {
      if (!currentPartyId || !currentPlayerId) return;
      const room = getParty(currentPartyId);
      if (!room) return;

      const allReady = room.players.every((p) => p.id === room.hostId || p.id === currentPlayerId);
      if (allReady && room.phase === "lobby") {
        const updated = setPartyPhase(currentPartyId, "scan");
        if (updated) {
          io.to(`room:${currentPartyId}`).emit("phaseChanged", {
            from: "lobby",
            to: "scan",
            timestamp: Date.now(),
          });
          appendAuditLog(currentPartyId, "phase_changed", { from: "lobby", to: "scan" });
        }
      }
    });

    socket.on("anchorTagged", (data) => {
      if (!currentPartyId || !currentPlayerId) return;
      if (!isHost(currentPartyId, currentPlayerId)) return;

      const room = getParty(currentPartyId);
      if (!room || room.phase !== "scan") return;

      // In Phase 0/1, anchor tagging is host-only during scan phase
      // The host sends tagged anchors to all clients
      io.to(`room:${currentPartyId}`).emit("anchorMapUpdate", {
        version: room.anchorMapVersion + 1,
        anchors: [data.anchor],
        roomDimensions: undefined,
      });

      appendAuditLog(currentPartyId, "anchor_tagged", { anchor: data.anchor, taggedBy: data.taggedBy });
    });

    socket.on("allStop", (data) => {
      if (!currentPartyId || !currentPlayerId) return;

      const parsed = safeParse(AllStop.shape, data);
      if (!parsed.success) return;

      const allStopEvent = parsed.data;
      allStopEvent.triggeredBy = currentPlayerId;

      io.to(`room:${currentPartyId}`).emit("allStop", allStopEvent);
      setPartyPhase(currentPartyId, "ended");
      io.to(`room:${currentPartyId}`).emit("phaseChanged", {
        from: "scan",
        to: "ended",
        timestamp: Date.now(),
      });

      appendAuditLog(currentPartyId, "all_stop", allStopEvent);
    });

    socket.on("phaseRequest", (data) => {
      if (!currentPartyId || !currentPlayerId) return;
      if (!isHost(currentPartyId, currentPlayerId)) return;

      const room = getParty(currentPartyId);
      if (!room) return;

      if (data.targetPhase === "play" && room.phase === "scan") {
        const updated = setPartyPhase(currentPartyId, "play");
        if (updated) {
          io.to(`room:${currentPartyId}`).emit("phaseChanged", {
            from: "scan",
            to: "play",
            timestamp: Date.now(),
          });
          appendAuditLog(currentPartyId, "phase_changed", { from: "scan", to: "play" });
        }
      }
    });

    socket.on("disconnect", () => {
      if (currentPartyId && currentPlayerId) {
        leaveParty(currentPartyId, currentPlayerId);
        playerSockets.delete(currentPlayerId);
        io.to(`room:${currentPartyId}`).emit("playerLeft", { playerId: currentPlayerId });
        appendAuditLog(currentPartyId, "player_disconnected", { playerId: currentPlayerId });
      }
    });
  });
}

export function broadcastToParty(partyId: PartyId, event: keyof ServerToClientEventMap, payload: ServerToClientEventMap[keyof ServerToClientEventMap]) {
  // This would be used by the host to broadcast
}

export function sendPrivateView(playerId: PlayerId, view: unknown) {
  const socket = playerSockets.get(playerId);
  if (socket) {
    socket.emit("privateView", { playerId, view: stripPrivateView(view, playerId) });
  }
}

export function getConnectedPlayers(partyId: PartyId): PlayerId[] {
  const room = getParty(partyId);
  if (!room) return [];
  return room.players
    .filter((p) => playerSockets.has(p.id))
    .map((p) => p.id);
}