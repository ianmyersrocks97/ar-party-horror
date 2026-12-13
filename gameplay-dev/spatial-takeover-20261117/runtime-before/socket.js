import { safeParse, EventSchemas, } from "./events.js";
import { createPrivateView, createRoomStateSnapshot } from "./views.js";
import { partyMachine } from "./machine.js";
import { createActor } from "xstate";
import { defaultRooms } from "./rooms.js";
// Module-level singleton state
const playerSockets = new Map();
const partyActors = new Map();
const partyStopListeners = new Set();
function createSocketHandlers(deps) {
    const { rooms } = deps;
    function emitToParty(io, partyId, event, payload) {
        io.to(`room:${partyId}`).emit(event, payload);
    }
    function emitPlayerJoined(io, partyId, player) {
        io.to(`room:${partyId}`).emit("playerJoined", player);
    }
    function emitPrivateView(io, partyId, playerId) {
        const room = rooms.getParty(partyId);
        if (!room)
            return;
        const privateView = createPrivateView(room, playerId);
        const socketEntry = playerSockets.get(playerId);
        if (socketEntry) {
            socketEntry.socket.emit("privateView", privateView);
        }
    }
    function broadcastRoomState(io, partyId) {
        const room = rooms.getParty(partyId);
        if (!room)
            return;
        const snapshot = createRoomStateSnapshot(room);
        io.to(`room:${partyId}`).emit("roomState", snapshot);
    }
    function getOrCreatePartyActor(partyId) {
        let entry = partyActors.get(partyId);
        if (!entry) {
            const room = rooms.getParty(partyId);
            if (!room)
                throw new Error("Party not found");
            const initialContext = {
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
    function getPartyActorInternal(partyId) {
        return partyActors.get(partyId);
    }
    function setPartyActorInternal(partyId, actor, generation) {
        partyActors.set(partyId, { actor: actor, generation });
    }
    function incrementPartyGenerationInternal(partyId) {
        const entry = partyActors.get(partyId);
        if (entry) {
            partyActors.set(partyId, { actor: entry.actor, generation: entry.generation + 1 });
        }
    }
    function validateEvent(socket, eventName, data) {
        const schema = EventSchemas[eventName];
        const parsed = safeParse(schema, data);
        if (!parsed.success) {
            socket.emit("error", { code: "INVALID_REQUEST", message: `Invalid ${String(eventName)} request` });
            return { success: false, error: parsed.error };
        }
        return { success: true, data: parsed.data };
    }
    function triggerPartyAllStop(io, partyId, triggeredBy, reason) {
        if (!partyId || !triggeredBy)
            return;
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
            }
            catch (err) {
                console.error(`[AR Party Horror] Party stop listener error:`, err);
            }
        }
    }
    function registerSocketHandlers(io) {
        io.on("connection", (socket) => {
            let currentPlayerId = null;
            let currentPartyId = null;
            let currentGeneration = 0;
            socket.on("createRoom", (data) => {
                const result = validateEvent(socket, "createRoom", data);
                if (!result.success)
                    return;
                const response = rooms.createParty(result.data.hostName, result.data.frontCameraOptIn);
                if (!response.ok) {
                    socket.emit("roomCreated", response);
                    return;
                }
                currentPlayerId = response.hostPlayer.id;
                currentPartyId = response.partyId;
                currentGeneration = 1;
                const token = rooms.getPlayerToken(currentPlayerId);
                playerSockets.set(currentPlayerId, { socket, generation: currentGeneration });
                socket.join(`room:${currentPartyId}`);
                getOrCreatePartyActor(currentPartyId);
                socket.emit("roomCreated", response);
                rooms.logRoomCreate(currentPartyId, currentPlayerId, result.data.hostName);
                emitPrivateView(io, currentPartyId, currentPlayerId);
            });
            socket.on("join", (data) => {
                const result = validateEvent(socket, "join", data);
                if (!result.success)
                    return;
                const response = rooms.joinParty(result.data);
                if (!response.ok) {
                    socket.emit("joined", response);
                    return;
                }
                currentPlayerId = response.playerId;
                currentPartyId = result.data.partyId;
                currentGeneration = 1;
                playerSockets.set(currentPlayerId, { socket, generation: currentGeneration });
                socket.join(`room:${currentPartyId}`);
                getOrCreatePartyActor(currentPartyId);
                socket.emit("joined", response);
                const partyRoom = rooms.getParty(currentPartyId);
                const joinedPlayerRaw = partyRoom.players.find((p) => p.id === currentPlayerId);
                const { frontCameraOptIn: _fcoi, ...joinedPlayer } = { id: joinedPlayerRaw.id, name: joinedPlayerRaw.name, isHost: joinedPlayerRaw.isHost, joinedAt: joinedPlayerRaw.joinedAt, frontCameraOptIn: joinedPlayerRaw.frontCameraOptIn };
                emitPlayerJoined(io, currentPartyId, joinedPlayer);
                broadcastRoomState(io, currentPartyId);
                rooms.logPlayerJoin(currentPartyId, currentPlayerId, result.data.playerName, result.data.frontCameraOptIn);
                emitPrivateView(io, currentPartyId, currentPlayerId);
            });
            socket.on("reconnect", (data) => {
                const result = validateEvent(socket, "reconnect", data);
                if (!result.success)
                    return;
                const response = rooms.reconnectParty(result.data);
                if (!response.ok) {
                    socket.emit("reconnected", response);
                    return;
                }
                currentPlayerId = response.playerId;
                currentPartyId = result.data.partyId;
                currentGeneration = (partyActors.get(currentPartyId)?.generation || 0) + 1;
                playerSockets.set(currentPlayerId, { socket, generation: currentGeneration });
                socket.join(`room:${currentPartyId}`);
                getOrCreatePartyActor(currentPartyId);
                socket.emit("reconnected", response);
                rooms.logPlayerJoin(currentPartyId, currentPlayerId, "reconnect", false);
            });
            socket.on("leave", (data) => {
                const result = validateEvent(socket, "leave", data);
                if (!result.success)
                    return;
                if (!currentPartyId || !currentPlayerId)
                    return;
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
            socket.on("ready", (data) => {
                const result = validateEvent(socket, "ready", data);
                if (!result.success)
                    return;
                if (!currentPartyId || !currentPlayerId)
                    return;
                const { playerId, token, ready } = result.data;
                if (playerId !== currentPlayerId) {
                    socket.emit("error", { code: "UNAUTHORIZED", message: "Player ID mismatch" });
                    return;
                }
                const room = rooms.getParty(currentPartyId);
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
            socket.on("allStop", (data) => {
                const result = validateEvent(socket, "allStop", data);
                if (!result.success)
                    return;
                if (!currentPartyId || !currentPlayerId)
                    return;
                triggerPartyAllStop(io, currentPartyId, currentPlayerId, result.data.reason);
            });
            socket.on("anchorTagged", (data) => {
                const result = validateEvent(socket, "anchorTagged", data);
                if (!result.success)
                    return;
                if (!currentPartyId || !currentPlayerId)
                    return;
                if (!rooms.isHost(currentPartyId, currentPlayerId))
                    return;
                const room = rooms.getParty(currentPartyId);
                if (!room || room.phase !== "scan")
                    return;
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
            socket.on("phaseRequest", (data) => {
                const result = validateEvent(socket, "phaseRequest", data);
                if (!result.success)
                    return;
                if (!currentPartyId || !currentPlayerId)
                    return;
                if (!rooms.isHost(currentPartyId, currentPlayerId))
                    return;
                const room = rooms.getParty(currentPartyId);
                if (!room)
                    return;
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
                            if (!updatedRoom)
                                return;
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
                if (currentPartyId && currentPlayerId) {
                    const token = rooms.getPlayerToken(currentPlayerId);
                    if (token) {
                        rooms.leaveParty(currentPartyId, currentPlayerId, token);
                    }
                    playerSockets.delete(currentPlayerId);
                    io.to(`room:${currentPartyId}`).emit("playerLeft", { playerId: currentPlayerId });
                    broadcastRoomState(io, currentPartyId);
                    rooms.logPlayerLeave(currentPartyId, currentPlayerId);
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
export function addPartyStopListener(fn) {
    partyStopListeners.add(fn);
    return () => {
        partyStopListeners.delete(fn);
    };
}
//# sourceMappingURL=socket.js.map