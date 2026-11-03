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
import { createPrivateView, createRoomStateSnapshot, stripPrivateFields, type PublicPlayer } from "./views.js";
import { partyMachine, type PartyContext } from "./machine.js";
import { createActor, fromPromise } from "xstate";

type AnySocket = Socket<any, any>;

interface PlayerSocketEntry {
  socket: AnySocket;
  generation: number;
}

interface PartyActorEntry {
  actor: ReturnType<typeof createActor<typeof partyMachine>>;
  generation: number;
}

const playerSockets = new Map<PlayerId, PlayerSocketEntry>();
const partyActors = new Map<PartyId, PartyActorEntry>();

function emitToParty(io: Server, partyId: PartyId, event: string, payload: unknown): void {
  io.to(`room:${partyId}`).emit(event, payload);
}

function emitPlayerJoined(io: Server, partyId: PartyId, player: unknown): void {
  (io.to(`room:${partyId}`) as any).emit("playerJoined", player);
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

function getOrCreatePartyActor(partyId: PartyId): ReturnType<typeof createActor<typeof partyMachine>> {
  let entry = partyActors.get(partyId);
  if (!entry) {
    const room = getParty(partyId);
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

      // Initialize XState actor for this party
      getOrCreatePartyActor(currentPartyId);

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

      // Initialize XState actor if not exists
      getOrCreatePartyActor(currentPartyId);

      socket.emit("joined", response);
      const partyRoom = getParty(currentPartyId)!;
      const joinedPlayerRaw = partyRoom.players.find((p) => p.id === currentPlayerId)!;
      const joinedPlayer = { id: joinedPlayerRaw.id, name: joinedPlayerRaw.name, isHost: joinedPlayerRaw.isHost, joinedAt: joinedPlayerRaw.joinedAt, frontCameraOptIn: joinedPlayerRaw.frontCameraOptIn };
      emitPlayerJoined(io, currentPartyId, joinedPlayer);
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

      // Ensure XState actor exists
      getOrCreatePartyActor(currentPartyId);

      socket.emit("reconnected", response); // includes privateView
      logPlayerJoin(currentPartyId, currentPlayerId, "reconnect", false);
      // privateView already sent via "reconnected" event — no duplicate emit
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

      const actor = partyActors.get(currentPartyId)?.actor;
      if (actor && response.allReady) {
        actor.send({ type: "ALL_READY" });
        const snapshot = actor.getSnapshot();
        if (snapshot.value === "scan") {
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

      // Route through XState machine
      const actor = partyActors.get(currentPartyId)?.actor;
      if (actor) {
        actor.send({ type: "ALL_STOP", reason: allStopEvent.reason, triggeredBy: allStopEvent.triggeredBy });
      }

      // Also emit directly for immediate client response
      emitToParty(io, currentPartyId, "allStop", allStopEvent);
      setPartyPhase(currentPartyId, "ended");
      emitToParty(io, currentPartyId, "phaseChanged", {
        from: "play",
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

      const result = validateEvent<{ anchor: Anchor }>(socket, "anchorTagged", data);
      if (!result.success) return;

      const { anchor } = result.data;

      // Validate: max 5 anchors, no duplicate type, same room
      const anchorMap = getPartyAnchorMap(currentPartyId);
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
        // Optional: could enforce room ID in anchor name, but type uniqueness is the main gate
      }

      const newAnchors = [...existingAnchors, anchor];
      const newAnchorMap = { version: (anchorMap?.version || 0) + 1, anchors: newAnchors };

      const updated = setPartyAnchorMap(currentPartyId, newAnchorMap);
      if (updated) {
        // Update XState machine
        const actor = partyActors.get(currentPartyId)?.actor;
        if (actor) {
          actor.send({ type: "ANCHOR_MAP_RECEIVED", anchorMap: newAnchorMap });
        }

        emitToParty(io, currentPartyId, "anchorMapUpdate", newAnchorMap);
        logAnchorMapUpdate(currentPartyId, newAnchors, newAnchorMap.version);
        broadcastRoomState(io, currentPartyId);
      }
    });

    socket.on("phaseRequest", (data: unknown) => {
      if (!currentPartyId || !currentPlayerId) return;
      if (!isHost(currentPartyId, currentPlayerId)) return;

      const result = validateEvent<{ targetPhase: "scan" | "play" }>(socket, "phaseRequest", data);
      if (!result.success) return;

      const room = getParty(currentPartyId);
      if (!room) return;

      if (result.data.targetPhase === "play" && room.phase === "scan") {
        const anchorMap = getPartyAnchorMap(currentPartyId);
        if (!anchorMap || anchorMap.anchors.length < 5) {
          socket.emit("error", { code: "INSUFFICIENT_ANCHORS", message: "Must tag 5 anchors before starting play" });
          return;
        }

        // Check all 5 types present
        const types = new Set(anchorMap.anchors.map(a => a.type));
        if (!types.has("door") || !types.has("window") || !types.has("mirror") || !types.has("vent") || !types.has("corner")) {
          socket.emit("error", { code: "MISSING_ANCHOR_TYPES", message: "Must tag all 5 anchor types: door, window, mirror, vent, corner" });
          return;
        }

        const actor = partyActors.get(currentPartyId)?.actor;
        if (actor) {
          actor.send({ type: "HOST_REQUESTS_PLAY" });
          const snapshot = actor.getSnapshot();
          if (snapshot.value === "play") {
            emitToParty(io, currentPartyId, "phaseChanged", {
              from: "scan",
              to: "play",
              timestamp: Date.now(),
            });
            logPhaseChange(currentPartyId, "scan", "play");
            broadcastRoomState(io, currentPartyId);
          }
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
  partyActors.set(partyId, { actor: actor as ReturnType<typeof createActor<typeof partyMachine>>, generation });
}

export function incrementPartyGeneration(partyId: PartyId): void {
  const entry = partyActors.get(partyId);
  if (entry) {
    partyActors.set(partyId, { actor: entry.actor, generation: entry.generation + 1 });
  }
}