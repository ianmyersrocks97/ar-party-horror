import { Server, Socket } from "socket.io";
import { z } from "zod";
import {
  PartyId,
  PlayerId,
  PlayerToken,
  safeParse,
  EventSchemas,
  CreateRoomRequest,
  JoinRequest,
  ReconnectRequest,
  ReadyRequest,
  AllStop,
} from "./events.js";
import {
  createParty,
  joinParty,
  reconnectParty,
  leaveParty,
  setPlayerReady,
  getParty,
  setPartyPhase,
  setPartyAnchorMap,
  getPartyAnchorMap,
  isHost,
  getPlayerToken,
} from "./rooms.js";
import { logRoomCreate, logPlayerJoin, logPlayerReady, logPlayerLeave, logAllStop, logPhaseChange, logAnchorMapUpdate } from "./audit.js";
import { createPrivateView, createRoomStateSnapshot } from "./views.js";

type AnySocket = Socket<any, any>;

interface PlayerSocketEntry {
  socket: AnySocket;
  generation: number;
}

const playerSockets = new Map<PlayerId, PlayerSocketEntry>();
const partyActors = new Map<PartyId, { actor: unknown; generation: number }>();

function emitToParty(io: Server, partyId: PartyId, event: string, payload: unknown): void {
  io.to(`room:${partyId}`).emit(event, payload);
}

function emitPrivateView(io: Server, partyId: PartyId, playerId: PlayerId): void {
  const room = getParty(partyId);
  if (!room) return;
  const privateView = createPrivateView(room, playerId);
  const socketEntry = playerSockets.get(playerId);
  if (socketEntry) {
    socketEntry.socket.emit("privateView", privateView);
  }
}

function broadcastRoomState(io: Server, partyId: PartyId): void {
  const room = getParty(partyId);
  if (!room) return;
  const snapshot = createRoomStateSnapshot(room);
  io.to(`room:${partyId}`).emit("roomState", snapshot);
}

function validateEvent<T>(socket: AnySocket, eventName: keyof typeof EventSchemas, data: unknown): { success: true; data: T } | { success: false; error: any } {
  const schema = EventSchemas[eventName] as unknown as z.ZodSchema<T>;
  const parsed = safeParse(schema, data);
  if (!parsed.success) {
    socket.emit("error", { code: "INVALID_REQUEST", message: `Invalid ${String(eventName)} request` });
    return { success: false, error: parsed.error };
  }
  return { success: true, data: parsed.data as T };
}

export function registerSocketHandlers(io: Server): void {
  io.on("connection", (socket: AnySocket) => {
    let currentPlayerId: PlayerId | null = null;
    let currentPartyId: PartyId | null = null;
    let currentGeneration = 0;

    socket.on("createRoom", (data: unknown) => {
      const result = validateEvent<CreateRoomRequest>(socket, "createRoom", data);
      if (!result.success) return;

      const response = createParty(result.data.hostName, result.data.frontCameraOptIn);
      if (!response.ok) {
        socket.emit("roomCreated", response);
        return;
      }

      currentPlayerId = response.hostPlayer!.id;
      currentPartyId = response.partyId!;
      currentGeneration = 1;

      const token = getPlayerToken(currentPlayerId);
      playerSockets.set(currentPlayerId, { socket, generation: currentGeneration });
      socket.join(`room:${currentPartyId}`);

      socket.emit("roomCreated", response);
      logRoomCreate(currentPartyId, currentPlayerId, result.data.hostName);
      emitPrivateView(io, currentPartyId, currentPlayerId);
    });

    socket.on("join", (data: unknown) => {
      const result = validateEvent<JoinRequest>(socket, "join", data);
      if (!result.success) return;

      const response = joinParty(result.data);
      if (!response.ok) {
        socket.emit("joined", response);
        return;
      }

      currentPlayerId = response.playerId!;
      currentPartyId = result.data.partyId;
      currentGeneration = 1;

      playerSockets.set(currentPlayerId, { socket, generation: currentGeneration });
      socket.join(`room:${currentPartyId}`);

      socket.emit("joined", response);
      const room = response.room!;
      const joinedPlayer = room.players.find((p) => p.id === currentPlayerId)!;
      socket.to(`room:${currentPartyId}`).emit("playerJoined", joinedPlayer);
      broadcastRoomState(io, currentPartyId);

      logPlayerJoin(currentPartyId, currentPlayerId, result.data.playerName, result.data.frontCameraOptIn);
      emitPrivateView(io, currentPartyId, currentPlayerId);
    });

    socket.on("reconnect", (data: unknown) => {
      const result = validateEvent<ReconnectRequest>(socket, "reconnect", data);
      if (!result.success) return;

      const response = reconnectParty(result.data);
      if (!response.ok) {
        socket.emit("reconnected", response);
        return;
      }

      currentPlayerId = response.playerId!;
      currentPartyId = result.data.partyId;
      currentGeneration = (partyActors.get(currentPartyId)?.generation || 0) + 1;

      playerSockets.set(currentPlayerId, { socket, generation: currentGeneration });
      socket.join(`room:${currentPartyId}`);

      socket.emit("reconnected", response);
      logPlayerJoin(currentPartyId, currentPlayerId, "reconnect", false);
      emitPrivateView(io, currentPartyId, currentPlayerId);
    });

    socket.on("leave", (data: unknown) => {
      if (!currentPartyId || !currentPlayerId) return;

      const result = validateEvent<{ playerId: PlayerId; token: PlayerToken }>(socket, "leave", data);
      if (!result.success) return;

      const { playerId: validatedPlayerId, token } = result.data;

      if (validatedPlayerId !== currentPlayerId) {
        socket.emit("error", { code: "UNAUTHORIZED", message: "Player ID mismatch" });
        return;
      }

      leaveParty(currentPartyId, currentPlayerId, token);
      playerSockets.delete(currentPlayerId);
      socket.leave(`room:${currentPartyId}`);
      socket.to(`room:${currentPartyId}`).emit("playerLeft", { playerId: currentPlayerId });
      broadcastRoomState(io, currentPartyId);

      logPlayerLeave(currentPartyId, currentPlayerId);

      currentPartyId = null;
      currentPlayerId = null;
    });

    socket.on("ready", (data: unknown) => {
      if (!currentPartyId || !currentPlayerId) return;

      const result = validateEvent<ReadyRequest>(socket, "ready", data);
      if (!result.success) return;

      const { playerId, token, ready } = result.data;
      if (playerId !== currentPlayerId) {
        socket.emit("error", { code: "UNAUTHORIZED", message: "Player ID mismatch" });
        return;
      }

      const response = setPlayerReady(currentPartyId, playerId, token, ready);
      if (!response.ok) {
        socket.emit("readyUpdate", { playerId, ready, allReady: false, error: response.error });
        return;
      }

      io.to(`room:${currentPartyId}`).emit("readyUpdate", { playerId, ready, allReady: response.allReady });
      logPlayerReady(currentPartyId, playerId, ready);

      const room = getParty(currentPartyId);
      if (room && room.phase === "lobby" && response.allReady) {
        const updated = setPartyPhase(currentPartyId, "scan");
        if (updated) {
          emitToParty(io, currentPartyId, "phaseChanged", {
            from: "lobby",
            to: "scan",
            timestamp: Date.now(),
          });
          logPhaseChange(currentPartyId, "lobby", "scan");
          broadcastRoomState(io, currentPartyId);
        }
      }
    });

    socket.on("allStop", (data: unknown) => {
      if (!currentPartyId || !currentPlayerId) return;

      const result = validateEvent<AllStop>(socket, "allStop", data);
      if (!result.success) return;

      const allStopEvent = result.data;
      allStopEvent.triggeredBy = currentPlayerId;

      emitToParty(io, currentPartyId, "allStop", allStopEvent);
      setPartyPhase(currentPartyId, "ended");
      emitToParty(io, currentPartyId, "phaseChanged", {
        from: "scan",
        to: "ended",
        timestamp: Date.now(),
      });

      logAllStop(currentPartyId, allStopEvent.reason, allStopEvent.triggeredBy);
    });

    socket.on("anchorTagged", (data: unknown) => {
      if (!currentPartyId || !currentPlayerId) return;
      if (!isHost(currentPartyId, currentPlayerId)) return;

      const room = getParty(currentPartyId);
      if (!room || room.phase !== "scan") return;

      const result = validateEvent<{ anchor: import("./events.js").Anchor; taggedBy: PlayerId }>(socket, "anchorTagged", data);
      if (!result.success) return;

      const { anchor } = result.data;
      const anchorMap = getPartyAnchorMap(currentPartyId);
      const newAnchors = anchorMap ? [...anchorMap.anchors, anchor] : [anchor];
      const newAnchorMap = { version: (anchorMap?.version || 0) + 1, anchors: newAnchors };

      const updated = setPartyAnchorMap(currentPartyId, newAnchorMap);
      if (updated) {
        emitToParty(io, currentPartyId, "anchorMapUpdate", newAnchorMap);
        logAnchorMapUpdate(currentPartyId, newAnchors, newAnchorMap.version);
        broadcastRoomState(io, currentPartyId);
      }
    });

    socket.on("phaseRequest", (data: unknown) => {
      if (!currentPartyId || !currentPlayerId) return;
      if (!isHost(currentPartyId, currentPlayerId)) return;

      const result = validateEvent<{ targetPhase: "scan" | "play"; requestedBy: PlayerId }>(socket, "phaseRequest", data);
      if (!result.success) return;

      const room = getParty(currentPartyId);
      if (!room) return;

      if (result.data.targetPhase === "play" && room.phase === "scan") {
        const anchorMap = getPartyAnchorMap(currentPartyId);
        if (!anchorMap || anchorMap.anchors.length === 0) {
          socket.emit("error", { code: "NO_ANCHORS", message: "Must tag anchors before starting play" });
          return;
        }

        const updated = setPartyPhase(currentPartyId, "play");
        if (updated) {
          emitToParty(io, currentPartyId, "phaseChanged", {
            from: "scan",
            to: "play",
            timestamp: Date.now(),
          });
          logPhaseChange(currentPartyId, "scan", "play");
          broadcastRoomState(io, currentPartyId);
        }
      }
    });

    socket.on("disconnect", () => {
      if (currentPartyId && currentPlayerId) {
        const token = getPlayerToken(currentPlayerId);
        if (token) {
          leaveParty(currentPartyId, currentPlayerId, token);
        }
        playerSockets.delete(currentPlayerId);
        io.to(`room:${currentPartyId}`).emit("playerLeft", { playerId: currentPlayerId });
        broadcastRoomState(io, currentPartyId);
        logPlayerLeave(currentPartyId, currentPlayerId);
      }
    });
  });
}

export function getPartyActor(partyId: PartyId): { actor: unknown; generation: number } | undefined {
  return partyActors.get(partyId);
}

export function setPartyActor(partyId: PartyId, actor: unknown, generation: number): void {
  partyActors.set(partyId, { actor, generation });
}

export function incrementPartyGeneration(partyId: PartyId): void {
  const entry = partyActors.get(partyId);
  if (entry) {
    partyActors.set(partyId, { actor: entry.actor, generation: entry.generation + 1 });
  }
}