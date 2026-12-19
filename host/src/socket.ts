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
  Anchor,
} from "./events.js";
import type { RoomsAPI } from "./rooms.js";
import { logRoomCreate, logPlayerJoin, logPlayerReady, logPlayerLeave, logAllStop, logPhaseChange, logAnchorMapUpdate } from "./audit.js";
import { createPrivateView, createRoomStateSnapshot, stripPrivateFields, type PublicPlayer } from "./views.js";
import { partyMachine, type PartyContext } from "./machine.js";
import { createActor } from "xstate";
import { defaultRooms } from "./rooms.js";

type AnySocket = Socket<any, any>;

interface PlayerSocketEntry {
  socket: AnySocket;
  generation: number;
}

interface PartyActorEntry {
  actor: ReturnType<typeof createActor<typeof partyMachine>>;
  generation: number;
}

export interface SocketHandlersDeps {
  rooms: RoomsAPI;
}

// Module-level singleton state
const playerSockets = new Map<PlayerId, PlayerSocketEntry>();
const partyActors = new Map<PartyId, PartyActorEntry>();
const partyStopListeners = new Set<(partyId: string) => void>();
const supersededSockets = new WeakSet<AnySocket>();

function createSocketHandlers(deps: SocketHandlersDeps) {
  const { rooms } = deps;

  function emitToParty(io: Server, partyId: PartyId, event: string, payload: unknown): void {
    io.to(`room:${partyId}`).emit(event, payload);
  }

  function emitPlayerJoined(io: Server, partyId: PartyId, player: unknown): void {
    (io.to(`room:${partyId}`) as any).emit("playerJoined", player);
  }

  function emitPrivateView(io: Server, partyId: PartyId, playerId: PlayerId): void {
    const room = rooms.getParty(partyId);
    if (!room) return;
    const privateView = createPrivateView(room, playerId);
    const socketEntry = playerSockets.get(playerId);
    if (socketEntry) {
      socketEntry.socket.emit("privateView", privateView);
    }
  }

  function broadcastRoomState(io: Server, partyId: PartyId): void {
    const room = rooms.getParty(partyId);
    if (!room) return;
    const snapshot = createRoomStateSnapshot(room);
    io.to(`room:${partyId}`).emit("roomState", snapshot);
  }

  function getOrCreatePartyActor(partyId: PartyId): ReturnType<typeof createActor<typeof partyMachine>> {
    let entry = partyActors.get(partyId);
    if (!entry) {
      const room = rooms.getParty(partyId);
      if (!room) throw new Error("Party not found");
      
      const initialContext: PartyContext = {
        partyId: room.id,
        hostId: room.hostId,
        players: room.players.map(p => ({ id: p.id, name: p.name, isHost: p.isHost, frontCameraOptIn: p.frontCameraOptIn })),
        anchorMapVersion: room.anchorMapVersion,
        anchorMap: room.anchorMap,
        allStopTriggered: false,
        allStopReason: null,
        socketGeneration: 0,
      };
      
      const actor = createActor(partyMachine, { input: initialContext });
      actor.start();
      partyActors.set(partyId, { actor, generation: 1 });
      return actor;
    }
    return entry.actor;
  }

  function getPartyActorInternal(partyId: PartyId): PartyActorEntry | undefined {
    return partyActors.get(partyId);
  }

  function setPartyActorInternal(partyId: PartyId, actor: unknown, generation: number): void {
    partyActors.set(partyId, { actor: actor as ReturnType<typeof createActor<typeof partyMachine>>, generation });
  }

  function incrementPartyGenerationInternal(partyId: PartyId): void {
    const entry = partyActors.get(partyId);
    if (entry) {
      partyActors.set(partyId, { actor: entry.actor, generation: entry.generation + 1 });
    }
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

  function triggerPartyAllStop(io: Server, partyId: PartyId, triggeredBy: PlayerId, reason: string): void {
    if (!partyId || !triggeredBy) return;

    const timestamp = Date.now();
    const allStopEvent = { reason, triggeredBy, timestamp };

    const actor = partyActors.get(partyId)?.actor;
    if (actor) {
      actor.send({ type: "ALL_STOP", reason, triggeredBy, timestamp });
    }

    emitToParty(io, partyId, "allStop", allStopEvent);
    const room = rooms.getParty(partyId);
    const fromPhase = room?.phase || "lobby";
    rooms.setPartyPhase(partyId, "ended");
    emitToParty(io, partyId, "phaseChanged", {
      from: fromPhase,
      to: "ended",
      timestamp,
    });

    rooms.logAllStop(partyId, reason, triggeredBy);

    const entry = partyActors.get(partyId);
    if (entry) {
      partyActors.set(partyId, { actor: entry.actor, generation: entry.generation + 1 });
    }

    // Invoke party stop listeners
    for (const listener of partyStopListeners) {
      try {
        listener(partyId);
      } catch (err) {
        console.error(`[AR Party Horror] Party stop listener error:`, err);
      }
    }
  }

  function registerSocketHandlers(io: Server): void {
    io.on("connection", (socket: AnySocket) => {
      let currentPlayerId: PlayerId | null = null;
      let currentPartyId: PartyId | null = null;
      let currentGeneration = 0;

      socket.on("createRoom", (data: unknown) => {
        const result = validateEvent<CreateRoomRequest>(socket, "createRoom", data);
        if (!result.success) return;

        const response = rooms.createParty(result.data.hostName, result.data.frontCameraOptIn);
        if (!response.ok) {
          socket.emit("roomCreated", response);
          return;
        }

        currentPlayerId = response.hostPlayer!.id;
        currentPartyId = response.partyId!;
        currentGeneration = 1;

        const token = rooms.getPlayerToken(currentPlayerId);
        playerSockets.set(currentPlayerId, { socket, generation: currentGeneration });
        socket.join(`room:${currentPartyId}`);

        getOrCreatePartyActor(currentPartyId);

        socket.emit("roomCreated", response);
        rooms.logRoomCreate(currentPartyId, currentPlayerId, result.data.hostName);
        emitPrivateView(io, currentPartyId, currentPlayerId);
      });

      socket.on("join", (data: unknown) => {
        const result = validateEvent<JoinRequest>(socket, "join", data);
        if (!result.success) return;

        const response = rooms.joinParty(result.data);
        if (!response.ok) {
          socket.emit("joined", response);
          return;
        }

        currentPlayerId = response.playerId!;
        currentPartyId = result.data.partyId;
        currentGeneration = 1;

        playerSockets.set(currentPlayerId, { socket, generation: currentGeneration });
        socket.join(`room:${currentPartyId}`);

        getOrCreatePartyActor(currentPartyId);

        socket.emit("joined", response);
        const partyRoom = rooms.getParty(currentPartyId)!;
        const joinedPlayerRaw = partyRoom.players.find((p) => p.id === currentPlayerId)!;
        const { frontCameraOptIn: _fcoi, ...joinedPlayer } = { id: joinedPlayerRaw.id, name: joinedPlayerRaw.name, isHost: joinedPlayerRaw.isHost, joinedAt: joinedPlayerRaw.joinedAt, frontCameraOptIn: joinedPlayerRaw.frontCameraOptIn };
        emitPlayerJoined(io, currentPartyId, joinedPlayer);
        broadcastRoomState(io, currentPartyId);

        rooms.logPlayerJoin(currentPartyId, currentPlayerId, result.data.playerName, result.data.frontCameraOptIn);
        emitPrivateView(io, currentPartyId, currentPlayerId);
      });

      socket.on("reconnect", (data: unknown) => {
        const result = validateEvent<ReconnectRequest>(socket, "reconnect", data);
        if (!result.success) return;

        const response = rooms.reconnectParty(result.data);
        if (!response.ok) {
          socket.emit("reconnected", response);
          return;
        }

        currentPlayerId = response.playerId!;
        currentPartyId = result.data.partyId;
        currentGeneration = (partyActors.get(currentPartyId)?.generation || 0) + 1;

        const existing = playerSockets.get(currentPlayerId);
        if (existing && existing.socket !== socket) {
          supersededSockets.add(existing.socket);
          existing.socket.disconnect(true);
        }

        playerSockets.set(currentPlayerId, { socket, generation: currentGeneration });
        socket.join(`room:${currentPartyId}`);

        getOrCreatePartyActor(currentPartyId);

        socket.emit("reconnected", response);
        emitPrivateView(io, currentPartyId, currentPlayerId);
        io.to(`room:${currentPartyId}`).emit("playerReconnected", {
          playerId: currentPlayerId,
          isHost: rooms.isHost(currentPartyId, currentPlayerId),
          timestamp: Date.now(),
        });
        if (response.hostResumed) {
          emitToParty(io, currentPartyId, "hostResumed", {
            partyId: currentPartyId,
            hostId: currentPlayerId,
            paused: false,
            timestamp: Date.now(),
          });
        }
        broadcastRoomState(io, currentPartyId);
        rooms.logPlayerJoin(currentPartyId, currentPlayerId, "reconnect", false);
      });

      socket.on("leave", (data: unknown) => {
        const result = validateEvent<{ playerId: PlayerId; token: PlayerToken }>(socket, "leave", data);
        if (!result.success) return;

        if (!currentPartyId || !currentPlayerId) return;

        const { playerId: validatedPlayerId, token } = result.data;

        if (validatedPlayerId !== currentPlayerId) {
          socket.emit("error", { code: "UNAUTHORIZED", message: "Player ID mismatch" });
          return;
        }

        rooms.leaveParty(currentPartyId, currentPlayerId, token);
        playerSockets.delete(currentPlayerId);
        socket.leave(`room:${currentPartyId}`);
        socket.to(`room:${currentPartyId}`).emit("playerLeft", { playerId: currentPlayerId });
        broadcastRoomState(io, currentPartyId);

        rooms.logPlayerLeave(currentPartyId, currentPlayerId);

        currentPartyId = null;
        currentPlayerId = null;
      });

      socket.on("ready", (data: unknown) => {
        const result = validateEvent<ReadyRequest>(socket, "ready", data);
        if (!result.success) return;

        if (!currentPartyId || !currentPlayerId) return;

        const { playerId, token, ready } = result.data;
        if (playerId !== currentPlayerId) {
          socket.emit("error", { code: "UNAUTHORIZED", message: "Player ID mismatch" });
          return;
        }

        const room = rooms.getParty(currentPartyId);
        if (room?.hostPaused) {
          socket.emit("error", { code: "HOST_PAUSED", message: "Party is paused until the host reconnects" });
          return;
        }
        const isDesktopHost = room?.hostKind === 'desktop';
        
        const response = rooms.setPlayerReady(currentPartyId, playerId, token, ready);
        if (!response.ok) {
          socket.emit("readyUpdate", { playerId, ready, allReady: false, error: response.error });
          return;
        }

        io.to(`room:${currentPartyId}`).emit("readyUpdate", { playerId, ready, allReady: response.allReady });
        rooms.logPlayerReady(currentPartyId, playerId, ready);

        const actor = partyActors.get(currentPartyId)?.actor;
        if (actor && response.allReady && !isDesktopHost) {
          actor.send({ type: "ALL_READY" });
          const snapshot = actor.getSnapshot();
          if (snapshot.value === "scan") {
            const entry = partyActors.get(currentPartyId);
            if (entry) {
              partyActors.set(currentPartyId, { actor: entry.actor, generation: entry.generation + 1 });
            }
            emitToParty(io, currentPartyId, "phaseChanged", {
              from: "lobby",
              to: "scan",
              timestamp: Date.now(),
            });
            rooms.logPhaseChange(currentPartyId, "lobby", "scan");
            rooms.setPartyPhase(currentPartyId, "scan");
            broadcastRoomState(io, currentPartyId);
          }
        }
      });

      socket.on("allStop", (data: unknown) => {
        const result = validateEvent<AllStop>(socket, "allStop", data);
        if (!result.success) return;

        if (!currentPartyId || !currentPlayerId) return;

        triggerPartyAllStop(io, currentPartyId, currentPlayerId, result.data.reason);
      });

      socket.on("anchorTagged", (data: unknown) => {
        const result = validateEvent<{ anchor: Anchor }>(socket, "anchorTagged", data);
        if (!result.success) return;

        if (!currentPartyId || !currentPlayerId) return;
        if (!rooms.isHost(currentPartyId, currentPlayerId)) return;

        const room = rooms.getParty(currentPartyId);
        if (room?.hostPaused) {
          socket.emit("error", { code: "HOST_PAUSED", message: "Party is paused until the host reconnects" });
          return;
        }
        if (!room || room.phase !== "scan") return;

        const { anchor } = result.data;

        const anchorMap = rooms.getPartyAnchorMap(currentPartyId);
        const existingAnchors = anchorMap?.anchors || [];

        if (existingAnchors.length >= 5) {
          socket.emit("error", { code: "MAX_ANCHORS", message: "Maximum 5 anchors reached" });
          return;
        }

        if (existingAnchors.some(a => a.type === anchor.type)) {
          socket.emit("error", { code: "DUPLICATE_ANCHOR_TYPE", message: `Anchor type ${anchor.type} already tagged` });
          return;
        }

        if (anchor.name && !anchor.name.startsWith(currentPartyId)) {
        }

        const newAnchors = [...existingAnchors, anchor];
        const newAnchorMap = { version: (anchorMap?.version || 0) + 1, anchors: newAnchors };

        const updated = rooms.setPartyAnchorMap(currentPartyId, newAnchorMap);
        if (updated) {
          const actor = partyActors.get(currentPartyId)?.actor;
          if (actor) {
            actor.send({ type: "ANCHOR_MAP_RECEIVED", anchorMap: newAnchorMap });
          }

          emitToParty(io, currentPartyId, "anchorMapUpdate", newAnchorMap);
          rooms.logAnchorMapUpdate(currentPartyId, newAnchors, newAnchorMap.version);
          broadcastRoomState(io, currentPartyId);
        }
      });

      socket.on("phaseRequest", (data: unknown) => {
        const result = validateEvent<{ targetPhase: "scan" | "play" }>(socket, "phaseRequest", data);
        if (!result.success) return;

        if (!currentPartyId || !currentPlayerId) return;
        if (!rooms.isHost(currentPartyId, currentPlayerId)) return;

        const room = rooms.getParty(currentPartyId);
        if (room?.hostPaused) {
          socket.emit("error", { code: "HOST_PAUSED", message: "Party is paused until the host reconnects" });
          return;
        }
        if (!room) return;

        if (result.data.targetPhase === "play" && room.phase === "scan") {
          const anchorMap = rooms.getPartyAnchorMap(currentPartyId);
          const gate = rooms.canEnterPlay(anchorMap);
          if (!gate.ok) {
            socket.emit("error", { code: gate.code, message: gate.message });
            return;
          }

          const actor = partyActors.get(currentPartyId)?.actor;
          if (actor) {
            actor.send({ type: "HOST_REQUESTS_PLAY" });
            const snapshot = actor.getSnapshot();
            if (snapshot.value === "play") {
              const updatedRoom = rooms.setPartyPhase(currentPartyId, "play");
              if (!updatedRoom) return;
              emitToParty(io, currentPartyId, "phaseChanged", {
                from: "scan",
                to: "play",
                timestamp: Date.now(),
              });
              rooms.logPhaseChange(currentPartyId, "scan", "play");
              broadcastRoomState(io, currentPartyId);
            }
          }
        }
      });

      socket.on("disconnect", () => {
        if (supersededSockets.has(socket)) return;
        if (currentPartyId && currentPlayerId) {
          const existing = playerSockets.get(currentPlayerId);
          if (existing && existing.socket !== socket) return;
          const result = rooms.markPlayerDisconnected(currentPartyId, currentPlayerId);
          playerSockets.delete(currentPlayerId);
          if (result.ok) {
            io.to(`room:${currentPartyId}`).emit("playerDisconnected", {
              playerId: currentPlayerId,
              reservedUntil: result.reservedUntil,
              isHost: rooms.isHost(currentPartyId, currentPlayerId),
            });
            if (result.hostPaused) {
              emitToParty(io, currentPartyId, "hostPaused", {
                partyId: currentPartyId,
                hostId: currentPlayerId,
                paused: true,
                reason: "host-disconnected",
                timestamp: Date.now(),
              });
            }
          }
          broadcastRoomState(io, currentPartyId);
        }
      });
    });
  }

  return {
    registerSocketHandlers,
    triggerPartyAllStop,
    getPartyActor: getPartyActorInternal,
    setPartyActor: setPartyActorInternal,
    incrementPartyGeneration: incrementPartyGenerationInternal,
  };
}

// Create singleton instance using defaultRooms (shared with desktop/API)
const defaultHandlers = createSocketHandlers({ rooms: defaultRooms });

export const registerSocketHandlers = defaultHandlers.registerSocketHandlers;
export const triggerPartyAllStop = defaultHandlers.triggerPartyAllStop;
export const getPartyActor = defaultHandlers.getPartyActor;
export const setPartyActor = defaultHandlers.setPartyActor;
export const incrementPartyGeneration = defaultHandlers.incrementPartyGeneration;
export { createSocketHandlers };

export function addPartyStopListener(fn: (partyId: string) => void): () => void {
  partyStopListeners.add(fn);
  return () => {
    partyStopListeners.delete(fn);
  };
}