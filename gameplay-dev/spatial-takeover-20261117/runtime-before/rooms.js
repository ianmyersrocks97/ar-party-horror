import { v4 as uuidv4 } from "uuid";
import { createHash } from "crypto";
import { defaultDb } from "./database.js";
import { createPrivateView, stripPrivateFields } from "./views.js";
function createRooms(db) {
    const rooms = new Map();
    const playerTokens = new Map();
    const tokenToPlayer = new Map();
    const playerReadyStates = new Map();
    function generatePartyId() {
        const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
        let result = "";
        for (let i = 0; i < 6; i++) {
            result += chars.charAt(Math.floor(Math.random() * chars.length));
        }
        return result;
    }
    function generatePlayerId() {
        return uuidv4();
    }
    function generateToken() {
        return uuidv4();
    }
    function issueToken(playerId) {
        const token = generateToken();
        playerTokens.set(playerId, token);
        tokenToPlayer.set(token, playerId);
        return token;
    }
    function validateToken(token) {
        return tokenToPlayer.get(token) || null;
    }
    function revokeToken(playerId) {
        const token = playerTokens.get(playerId);
        if (token) {
            tokenToPlayer.delete(token);
            playerTokens.delete(playerId);
        }
    }
    function computeTokenHash(token) {
        return createHash("sha256").update(token).digest("hex");
    }
    function hydrateSavedDesktopRooms() {
        db.clearStalePlayersForDesktopRooms();
        const savedRooms = db.getSavedDesktopRooms();
        for (const saved of savedRooms) {
            const roomData = db.getRoom(saved.partyId);
            if (!roomData)
                continue;
            const room = {
                id: roomData.id,
                hostId: roomData.hostId,
                players: [],
                phase: roomData.phase,
                createdAt: roomData.createdAt,
                anchorMapVersion: roomData.anchorMapVersion,
                anchorMap: roomData.anchorMap,
                hostKind: 'desktop',
            };
            rooms.set(saved.partyId, room);
        }
    }
    hydrateSavedDesktopRooms();
    function createParty(hostName, frontCameraOptIn) {
        const partyId = generatePartyId();
        const hostId = generatePlayerId();
        const now = Date.now();
        const hostToken = issueToken(hostId);
        const hostPlayer = {
            id: hostId,
            name: hostName,
            isHost: true,
            joinedAt: now,
            frontCameraOptIn,
            token: hostToken,
        };
        const room = {
            id: partyId,
            hostId,
            players: [hostPlayer],
            phase: "lobby",
            createdAt: now,
            anchorMapVersion: 0,
            anchorMap: { version: 0, anchors: [] },
        };
        rooms.set(partyId, room);
        db.createRoom(partyId, hostId, now);
        db.addPlayer({ id: hostId, roomId: partyId, name: hostName, isHost: true, frontCameraOptIn, token: hostToken, joinedAt: now });
        const publicRoom = { ...room, players: room.players.map(stripPrivateFields) };
        return { ok: true, room: publicRoom, hostPlayer, partyId };
    }
    function createDesktopParty(hostName) {
        const partyId = generatePartyId();
        const controllerId = generatePlayerId();
        const now = Date.now();
        const token = generateToken();
        const tokenHash = computeTokenHash(token);
        const desktopRoom = {
            id: partyId,
            hostId: controllerId,
            players: [],
            phase: "lobby",
            createdAt: now,
            anchorMapVersion: 0,
            anchorMap: { version: 0, anchors: [] },
            hostKind: 'desktop',
        };
        rooms.set(partyId, desktopRoom);
        db.createRoom(partyId, desktopRoom.hostId, now, 'desktop');
        db.storeDesktopController(desktopRoom.hostId, partyId, tokenHash, now);
        return { ok: true, partyId, controllerId, controllerToken: token, room: desktopRoom, error: undefined };
    }
    function authenticateDesktopController(partyId, token) {
        const controller = db.verifyDesktopControllerToken(partyId, token);
        return controller ? controller.controllerId : null;
    }
    function joinParty(request) {
        const room = rooms.get(request.partyId);
        if (!room) {
            return { ok: false, error: "Party not found" };
        }
        if (room.phase !== "lobby") {
            return { ok: false, error: "Party already in progress" };
        }
        if (room.players.length >= 8) {
            return { ok: false, error: "Party full" };
        }
        const playerId = generatePlayerId();
        const now = Date.now();
        const token = issueToken(playerId);
        const newPlayer = {
            id: playerId,
            name: request.playerName,
            isHost: false,
            joinedAt: now,
            frontCameraOptIn: request.frontCameraOptIn,
            token,
        };
        room.players.push(newPlayer);
        rooms.set(request.partyId, room);
        db.addPlayer({ id: playerId, roomId: request.partyId, name: request.playerName, isHost: false, frontCameraOptIn: request.frontCameraOptIn, token, joinedAt: now });
        const publicRoom = { ...room, players: room.players.map(stripPrivateFields) };
        return { ok: true, playerId, token, room: publicRoom };
    }
    function reconnectParty(request) {
        const room = rooms.get(request.partyId);
        if (!room) {
            return { ok: false, error: "Party not found" };
        }
        const playerId = validateToken(request.token);
        if (!playerId) {
            return { ok: false, error: "Invalid or expired token" };
        }
        const player = room.players.find((p) => p.id === playerId);
        if (!player) {
            return { ok: false, error: "Player not in party" };
        }
        const privateView = createPrivateView(room, playerId);
        const publicRoom = { ...room, players: room.players.map(stripPrivateFields) };
        return { ok: true, playerId, room: publicRoom, privateView };
    }
    function setPlayerReady(partyId, playerId, token, ready) {
        const room = rooms.get(partyId);
        if (!room) {
            return { ok: false, error: "Party not found" };
        }
        const validatedPlayerId = validateToken(token);
        if (validatedPlayerId !== playerId) {
            return { ok: false, error: "Invalid token" };
        }
        const player = room.players.find((p) => p.id === playerId);
        if (!player) {
            return { ok: false, error: "Player not in party" };
        }
        playerReadyStates.set(playerId, ready);
        const nonHostPlayers = room.players.filter((p) => !p.isHost);
        const allReady = nonHostPlayers.length > 0 && nonHostPlayers.every((p) => playerReadyStates.get(p.id) === true);
        return { ok: true, allReady };
    }
    function leaveParty(partyId, playerId, token) {
        const validatedPlayerId = validateToken(token);
        if (validatedPlayerId !== playerId) {
            return false;
        }
        const room = rooms.get(partyId);
        if (!room)
            return false;
        const index = room.players.findIndex((p) => p.id === playerId);
        if (index === -1)
            return false;
        const leavingPlayer = room.players[index];
        if (!leavingPlayer)
            return false;
        const wasHost = leavingPlayer.isHost;
        room.players.splice(index, 1);
        db.removePlayer(playerId);
        revokeToken(playerId);
        playerReadyStates.delete(playerId);
        const isDesktopRoom = room.hostKind === 'desktop';
        if (room.players.length === 0) {
            if (!isDesktopRoom) {
                rooms.delete(partyId);
            }
            return true;
        }
        if (wasHost && room.players.length > 0 && !isDesktopRoom) {
            const newHost = room.players[0];
            if (newHost) {
                newHost.isHost = true;
                room.hostId = newHost.id;
            }
        }
        rooms.set(partyId, room);
        return true;
    }
    function getParty(partyId) {
        return rooms.get(partyId);
    }
    function setPartyPhase(partyId, phase) {
        const room = rooms.get(partyId);
        if (!room)
            return null;
        if (phase === "play") {
            const canEnter = canEnterPlay(room.anchorMap ?? null);
            if (!canEnter.ok) {
                return null;
            }
        }
        room.phase = phase;
        db.updateRoomPhase(partyId, phase, Date.now());
        rooms.set(partyId, room);
        return room;
    }
    function setPartyAnchorMap(partyId, anchorMap) {
        const room = rooms.get(partyId);
        if (!room)
            return null;
        room.anchorMap = anchorMap;
        room.anchorMapVersion = anchorMap.version;
        db.updateRoomAnchorMap(partyId, anchorMap, anchorMap.version, Date.now());
        rooms.set(partyId, room);
        return room;
    }
    function getPartyAnchorMap(partyId) {
        const room = rooms.get(partyId);
        return room?.anchorMap || null;
    }
    function getAllParties() {
        return Array.from(rooms.values());
    }
    function findPartyByPlayer(playerId) {
        for (const room of rooms.values()) {
            if (room.players.some((p) => p.id === playerId)) {
                return room;
            }
        }
        return undefined;
    }
    function isHost(partyId, playerId) {
        const room = rooms.get(partyId);
        return room?.hostId === playerId;
    }
    function getPlayerToken(playerId) {
        return playerTokens.get(playerId);
    }
    function getPlayerByToken(token) {
        return validateToken(token);
    }
    function canEnterPlay(anchorMap) {
        if (!anchorMap || anchorMap.anchors.length < 5) {
            return { ok: false, code: "INSUFFICIENT_ANCHORS", message: "Must tag 5 anchors before starting play" };
        }
        const types = new Set(anchorMap.anchors.map(a => a.type));
        if (!types.has("door") || !types.has("window") || !types.has("mirror") || !types.has("vent") || !types.has("corner")) {
            return { ok: false, code: "MISSING_ANCHOR_TYPES", message: "Must tag all 5 anchor types: door, window, mirror, vent, corner" };
        }
        return { ok: true };
    }
    function logRoomCreate(roomId, hostId, hostName) {
        return db.appendAuditLog(roomId, "room_created", { hostId, hostName, timestamp: Date.now() });
    }
    function logPlayerJoin(roomId, playerId, playerName, frontCameraOptIn) {
        return db.appendAuditLog(roomId, "player_joined", { playerId, playerName, frontCameraOptIn, timestamp: Date.now() });
    }
    function logPlayerReady(roomId, playerId, ready) {
        return db.appendAuditLog(roomId, "player_ready", { playerId, ready, timestamp: Date.now() });
    }
    function logPlayerLeave(roomId, playerId) {
        return db.appendAuditLog(roomId, "player_left", { playerId, timestamp: Date.now() });
    }
    function logAllStop(roomId, reason, triggeredBy) {
        return db.appendAuditLog(roomId, "all_stop", { reason, triggeredBy, timestamp: Date.now() });
    }
    function logPhaseChange(roomId, from, to) {
        return db.appendAuditLog(roomId, "phase_changed", { from, to, timestamp: Date.now() });
    }
    function logAnchorMapUpdate(roomId, anchors, version) {
        return db.appendAuditLog(roomId, "anchor_map_update", { anchors, count: Array.isArray(anchors) ? anchors.length : 0, version, timestamp: Date.now() });
    }
    return {
        createParty,
        createDesktopParty,
        authenticateDesktopController,
        joinParty,
        reconnectParty,
        setPlayerReady,
        leaveParty,
        getParty,
        setPartyPhase,
        setPartyAnchorMap,
        getPartyAnchorMap,
        getAllParties,
        findPartyByPlayer,
        isHost,
        getPlayerToken,
        getPlayerByToken,
        generatePartyId,
        generatePlayerId,
        canEnterPlay,
        logRoomCreate,
        logPlayerJoin,
        logPlayerReady,
        logPlayerLeave,
        logAllStop,
        logPhaseChange,
        logAnchorMapUpdate,
    };
}
// Default singleton instance for backward compatibility
const defaultRooms = createRooms(defaultDb);
export const createParty = defaultRooms.createParty;
export const createDesktopParty = defaultRooms.createDesktopParty;
export const authenticateDesktopController = defaultRooms.authenticateDesktopController;
export const joinParty = defaultRooms.joinParty;
export const reconnectParty = defaultRooms.reconnectParty;
export const setPlayerReady = defaultRooms.setPlayerReady;
export const leaveParty = defaultRooms.leaveParty;
export const getParty = defaultRooms.getParty;
export const setPartyPhase = defaultRooms.setPartyPhase;
export const setPartyAnchorMap = defaultRooms.setPartyAnchorMap;
export const getPartyAnchorMap = defaultRooms.getPartyAnchorMap;
export const getAllParties = defaultRooms.getAllParties;
export const findPartyByPlayer = defaultRooms.findPartyByPlayer;
export const isHost = defaultRooms.isHost;
export const getPlayerToken = defaultRooms.getPlayerToken;
export const getPlayerByToken = defaultRooms.getPlayerByToken;
export const generatePartyId = defaultRooms.generatePartyId;
export const generatePlayerId = defaultRooms.generatePlayerId;
export const canEnterPlay = defaultRooms.canEnterPlay;
export const logRoomCreate = defaultRooms.logRoomCreate;
export const logPlayerJoin = defaultRooms.logPlayerJoin;
export const logPlayerReady = defaultRooms.logPlayerReady;
export const logPlayerLeave = defaultRooms.logPlayerLeave;
export const logAllStop = defaultRooms.logAllStop;
export const logPhaseChange = defaultRooms.logPhaseChange;
export const logAnchorMapUpdate = defaultRooms.logAnchorMapUpdate;
export { createRooms, defaultRooms };
//# sourceMappingURL=rooms.js.map