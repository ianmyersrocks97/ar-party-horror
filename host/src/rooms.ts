import { v4 as uuidv4 } from "uuid";
import { createHash } from "crypto";
import {
  PartyId,
  PlayerId,
  PlayerToken,
  Room,
  Player,
  JoinRequest,
  JoinResponse,
  CreateRoomRequest,
  CreateRoomResponse,
  ReadyRequest,
  ReadyResponse,
  ReconnectRequest,
  ReconnectResponse,
  PrivateView,
  Anchor,
  AnchorMap,
} from "./events.js";
import { defaultDb, type DatabaseAPI } from "./database.js";
import { createPrivateView, stripPrivateFields } from "./views.js";
import type { PublicRoom } from "./events.js";

export type { Room } from "./events.js";

export const DEFAULT_SEAT_RESERVATION_TTL_MS = 10 * 60 * 1000;

export interface CreateRoomsOptions {
  seatReservationTtlMs?: number;
  now?: () => number;
}

export interface RoomsAPI {
  createParty: (hostName: string, frontCameraOptIn: boolean) => CreateRoomResponse;
  createDesktopParty: (hostName: string) => { ok: boolean; partyId?: string; controllerId?: string; controllerToken?: string; room?: Room; error?: string };
  authenticateDesktopController: (partyId: string, token: string) => string | null;
  joinParty: (request: JoinRequest) => JoinResponse;
  reconnectParty: (request: ReconnectRequest, now?: number) => ReconnectResponse;
  markPlayerDisconnected: (partyId: PartyId, playerId: PlayerId, now?: number) => { ok: boolean; reservedUntil?: number; hostPaused?: boolean };
  pruneExpiredSeats: (partyId: PartyId, now?: number) => PlayerId[];
  setPlayerReady: (partyId: PartyId, playerId: PlayerId, token: PlayerToken, ready: boolean) => ReadyResponse;
  leaveParty: (partyId: PartyId, playerId: PlayerId, token: PlayerToken) => boolean;
  getParty: (partyId: PartyId) => Room | undefined;
  setPartyPhase: (partyId: PartyId, phase: Room["phase"]) => Room | null;
  setPartyAnchorMap: (partyId: PartyId, anchorMap: AnchorMap) => Room | null;
  getPartyAnchorMap: (partyId: PartyId) => AnchorMap | null;
  getAllParties: () => Room[];
  findPartyByPlayer: (playerId: PlayerId) => Room | undefined;
  isHost: (partyId: PartyId, playerId: PlayerId) => boolean;
  getPlayerToken: (playerId: PlayerId) => PlayerToken | undefined;
  getPlayerByToken: (token: PlayerToken) => PlayerId | null;
  generatePartyId: () => PartyId;
  generatePlayerId: () => PlayerId;
  canEnterPlay: (anchorMap: AnchorMap | null) => { ok: true } | { ok: false; code: string; message: string };
  logRoomCreate: (roomId: string, hostId: string, hostName: string) => { hash: string; timestamp: number; seq: number };
  logPlayerJoin: (roomId: string, playerId: string, playerName: string, frontCameraOptIn: boolean) => { hash: string; timestamp: number; seq: number };
  logPlayerReady: (roomId: string, playerId: string, ready: boolean) => { hash: string; timestamp: number; seq: number };
  logPlayerLeave: (roomId: string, playerId: string) => { hash: string; timestamp: number; seq: number };
  logAllStop: (roomId: string, reason: string, triggeredBy: string) => { hash: string; timestamp: number; seq: number };
  logPhaseChange: (roomId: string, from: string, to: string) => { hash: string; timestamp: number; seq: number };
  logAnchorMapUpdate: (roomId: string, anchors: unknown[], version: number) => { hash: string; timestamp: number; seq: number };
}

function createRooms(db: DatabaseAPI, options: CreateRoomsOptions = {}): RoomsAPI {
  const rooms = new Map<string, Room>();
  const playerTokens = new Map<string, PlayerToken>();
  const tokenToPlayer = new Map<PlayerToken, PlayerId>();
  const playerReadyStates = new Map<PlayerId, boolean>();
  const seatReservationTtlMs =
    typeof options.seatReservationTtlMs === "number" && Number.isFinite(options.seatReservationTtlMs) && options.seatReservationTtlMs >= 0
      ? options.seatReservationTtlMs
      : DEFAULT_SEAT_RESERVATION_TTL_MS;
  const clock = options.now ?? Date.now;

  function generatePartyId(): PartyId {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let result = "";
    for (let i = 0; i < 6; i++) {
      result += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return result as PartyId;
  }

  function generatePlayerId(): PlayerId {
    return uuidv4() as PlayerId;
  }

  function generateToken(): PlayerToken {
    return uuidv4() as PlayerToken;
  }

  function issueToken(playerId: PlayerId): PlayerToken {
    const token = generateToken();
    playerTokens.set(playerId, token);
    tokenToPlayer.set(token, playerId);
    return token;
  }

  function validateToken(token: PlayerToken): PlayerId | null {
    return tokenToPlayer.get(token) || null;
  }

  function revokeToken(playerId: PlayerId): void {
    const token = playerTokens.get(playerId);
    if (token) {
      tokenToPlayer.delete(token);
      playerTokens.delete(playerId);
    }
  }

  function computeTokenHash(token: string): string {
    return createHash("sha256").update(token).digest("hex");
  }

  function hydrateSavedDesktopRooms(): void {
    db.clearStalePlayersForDesktopRooms();
    const savedRooms = db.getSavedDesktopRooms();
    for (const saved of savedRooms) {
      const roomData = db.getRoom(saved.partyId);
      if (!roomData) continue;
      
      const room: Room = {
        id: roomData.id,
        hostId: roomData.hostId,
        players: [],
        phase: roomData.phase as "lobby" | "scan" | "play" | "ended",
        createdAt: roomData.createdAt,
        anchorMapVersion: roomData.anchorMapVersion,
        anchorMap: roomData.anchorMap,
        hostKind: 'desktop',
      };
      
      rooms.set(saved.partyId, room);
    }
  }

  hydrateSavedDesktopRooms();

  function createParty(hostName: string, frontCameraOptIn: boolean): CreateRoomResponse {
    const partyId = generatePartyId();
    const hostId = generatePlayerId();
    const now = Date.now();
    const hostToken = issueToken(hostId);

    const hostPlayer: Player = {
      id: hostId,
      name: hostName,
      isHost: true,
      joinedAt: now,
      frontCameraOptIn,
      token: hostToken,
      connected: true,
    };

    const room: Room = {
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

    const publicRoom: PublicRoom = { ...room, players: room.players.map(stripPrivateFields) };
    return { ok: true, room: publicRoom, hostPlayer, partyId };
  }

  function createDesktopParty(hostName: string): { ok: boolean; partyId?: string; controllerId?: string; controllerToken?: string; room?: Room; error?: string } {
    const partyId = generatePartyId();
    const controllerId = generatePlayerId();
    const now = Date.now();
    const token = generateToken();
    const tokenHash = computeTokenHash(token);

    const desktopRoom: Room = {
      id: partyId,
      hostId: controllerId,
      players: [] as Player[],
      phase: "lobby",
      createdAt: now,
      anchorMapVersion: 0,
      anchorMap: { version: 0, anchors: [] },
      hostKind: 'desktop',
    };

    rooms.set(partyId, desktopRoom);
    db.createRoom(partyId, desktopRoom.hostId, now, 'desktop');
    db.storeDesktopController(desktopRoom.hostId, partyId, tokenHash, now);

    return { ok: true, partyId, controllerId, controllerToken: token, room: desktopRoom, error: undefined } as {
      ok: boolean;
      partyId: string;
      controllerId: string;
      controllerToken: string;
      room: Room;
      error?: string | undefined;
    };
  }

  function authenticateDesktopController(partyId: string, token: string): string | null {
    const controller = db.verifyDesktopControllerToken(partyId, token);
    return controller ? controller.controllerId : null;
  }

  function joinParty(request: JoinRequest): JoinResponse {
    pruneExpiredSeats(request.partyId);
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

    const newPlayer: Player = {
      id: playerId,
      name: request.playerName,
      isHost: false,
      joinedAt: now,
      frontCameraOptIn: request.frontCameraOptIn,
      token,
      connected: true,
    };

    room.players.push(newPlayer);
    rooms.set(request.partyId, room);
    db.addPlayer({ id: playerId, roomId: request.partyId, name: request.playerName, isHost: false, frontCameraOptIn: request.frontCameraOptIn, token, joinedAt: now });

    const publicRoom: PublicRoom = { ...room, players: room.players.map(stripPrivateFields) };
    return { ok: true, playerId, token, room: publicRoom };
  }

  function pruneExpiredSeats(partyId: PartyId, now: number = clock()): PlayerId[] {
    const room = rooms.get(partyId);
    if (!room) return [];
    const expired: PlayerId[] = [];
    let hostExpired = false;
    for (let i = room.players.length - 1; i >= 0; i -= 1) {
      const p = room.players[i]!;
      if (p.connected === false && typeof p.disconnectedAt === "number" && now - p.disconnectedAt > seatReservationTtlMs) {
        if (p.isHost) hostExpired = true;
        room.players.splice(i, 1);
        db.removePlayer(p.id);
        revokeToken(p.id);
        playerReadyStates.delete(p.id);
        expired.push(p.id);
      }
    }
    if (expired.length > 0) {
      if (room.players.length === 0 && room.hostKind !== "desktop") {
        rooms.delete(partyId);
      } else {
        if (hostExpired && room.hostKind !== "desktop") {
          const newHost = room.players.find((p: Player) => p.connected !== false) ?? room.players[0];
          if (newHost) {
            newHost.isHost = true;
            room.hostId = newHost.id;
            room.hostPaused = newHost.connected === false;
          }
        }
        rooms.set(partyId, room);
      }
    }
    return expired;
  }

  function markPlayerDisconnected(
    partyId: PartyId,
    playerId: PlayerId,
    now: number = clock(),
  ): { ok: boolean; reservedUntil?: number; hostPaused?: boolean } {
    const room = rooms.get(partyId);
    if (!room) return { ok: false };
    const player = room.players.find((p: Player) => p.id === playerId);
    if (!player) return { ok: false };
    player.connected = false;
    player.disconnectedAt = now;
    let hostPaused = false;
    if (player.isHost && room.hostKind !== "desktop" && room.phase !== "ended") {
      room.hostPaused = true;
      hostPaused = true;
    }
    rooms.set(partyId, room);
    return {
      ok: true,
      reservedUntil: now + seatReservationTtlMs,
      hostPaused,
    };
  }

  function reconnectParty(request: ReconnectRequest, now: number = clock()): ReconnectResponse {
    pruneExpiredSeats(request.partyId, now);
    const room = rooms.get(request.partyId);
    if (!room) {
      return { ok: false, error: "Party not found" };
    }

    const playerId = validateToken(request.token);
    if (!playerId) {
      return { ok: false, error: "Invalid or expired token" };
    }

    const player = room.players.find((p: Player) => p.id === playerId);
    if (!player) {
      return { ok: false, error: "Player not in party" };
    }

    player.connected = true;
    delete player.disconnectedAt;
    let hostResumed = false;
    if (player.isHost && room.hostPaused) {
      room.hostPaused = false;
      hostResumed = true;
    }
    rooms.set(request.partyId, room);

    const privateView = createPrivateView(room, playerId);
    const publicRoom: PublicRoom = { ...room, players: room.players.map(stripPrivateFields) };

    return { ok: true, playerId, room: publicRoom, privateView, ...(hostResumed ? { hostResumed: true } : {}) };
  }

  function setPlayerReady(partyId: PartyId, playerId: PlayerId, token: PlayerToken, ready: boolean): ReadyResponse {
    const room = rooms.get(partyId);
    if (!room) {
      return { ok: false, error: "Party not found" };
    }

    const validatedPlayerId = validateToken(token);
    if (validatedPlayerId !== playerId) {
      return { ok: false, error: "Invalid token" };
    }

    const player = room.players.find((p: Player) => p.id === playerId);
    if (!player) {
      return { ok: false, error: "Player not in party" };
    }

    playerReadyStates.set(playerId, ready);

    const nonHostPlayers = room.players.filter((p: Player) => !p.isHost);
    const allReady = nonHostPlayers.length > 0 && nonHostPlayers.every((p: Player) => playerReadyStates.get(p.id) === true);

    return { ok: true, allReady };
  }

  function leaveParty(partyId: PartyId, playerId: PlayerId, token: PlayerToken): boolean {
    const validatedPlayerId = validateToken(token);
    if (validatedPlayerId !== playerId) {
      return false;
    }

    const room = rooms.get(partyId);
    if (!room) return false;

    const index = room.players.findIndex((p: Player) => p.id === playerId);
    if (index === -1) return false;

    const leavingPlayer = room.players[index];
    if (!leavingPlayer) return false;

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
      const newHost = room.players.find((p: Player) => p.connected !== false) ?? room.players[0];
      if (newHost) {
        newHost.isHost = true;
        room.hostId = newHost.id;
        room.hostPaused = newHost.connected === false;
      }
    }

    rooms.set(partyId, room);
    return true;
  }

  function getParty(partyId: PartyId): Room | undefined {
    return rooms.get(partyId);
  }

  function setPartyPhase(partyId: PartyId, phase: Room["phase"]): Room | null {
    const room = rooms.get(partyId);
    if (!room) return null;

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

  function setPartyAnchorMap(partyId: PartyId, anchorMap: AnchorMap): Room | null {
    const room = rooms.get(partyId);
    if (!room) return null;

    room.anchorMap = anchorMap;
    room.anchorMapVersion = anchorMap.version;
    db.updateRoomAnchorMap(partyId, anchorMap, anchorMap.version, Date.now());
    rooms.set(partyId, room);
    return room;
  }

  function getPartyAnchorMap(partyId: PartyId): AnchorMap | null {
    const room = rooms.get(partyId);
    return room?.anchorMap || null;
  }

  function getAllParties(): Room[] {
    return Array.from(rooms.values());
  }

  function findPartyByPlayer(playerId: PlayerId): Room | undefined {
    for (const room of rooms.values()) {
      if (room.players.some((p: Player) => p.id === playerId)) {
        return room;
      }
    }
    return undefined;
  }

  function isHost(partyId: PartyId, playerId: PlayerId): boolean {
    const room = rooms.get(partyId);
    return room?.hostId === playerId;
  }

  function getPlayerToken(playerId: PlayerId): PlayerToken | undefined {
    return playerTokens.get(playerId);
  }

  function getPlayerByToken(token: PlayerToken): PlayerId | null {
    return validateToken(token);
  }

  function canEnterPlay(anchorMap: AnchorMap | null): { ok: true } | { ok: false; code: string; message: string } {
    if (!anchorMap || anchorMap.anchors.length < 5) {
      return { ok: false, code: "INSUFFICIENT_ANCHORS", message: "Must tag 5 anchors before starting play" };
    }

    const types = new Set(anchorMap.anchors.map(a => a.type));
    if (!types.has("door") || !types.has("window") || !types.has("mirror") || !types.has("vent") || !types.has("corner")) {
      return { ok: false, code: "MISSING_ANCHOR_TYPES", message: "Must tag all 5 anchor types: door, window, mirror, vent, corner" };
    }

    return { ok: true };
  }

  function logRoomCreate(roomId: string, hostId: string, hostName: string): { hash: string; timestamp: number; seq: number } {
    return db.appendAuditLog(roomId, "room_created", { hostId, hostName, timestamp: Date.now() });
  }
  function logPlayerJoin(roomId: string, playerId: string, playerName: string, frontCameraOptIn: boolean): { hash: string; timestamp: number; seq: number } {
    return db.appendAuditLog(roomId, "player_joined", { playerId, playerName, frontCameraOptIn, timestamp: Date.now() });
  }
  function logPlayerReady(roomId: string, playerId: string, ready: boolean): { hash: string; timestamp: number; seq: number } {
    return db.appendAuditLog(roomId, "player_ready", { playerId, ready, timestamp: Date.now() });
  }
  function logPlayerLeave(roomId: string, playerId: string): { hash: string; timestamp: number; seq: number } {
    return db.appendAuditLog(roomId, "player_left", { playerId, timestamp: Date.now() });
  }
  function logAllStop(roomId: string, reason: string, triggeredBy: string): { hash: string; timestamp: number; seq: number } {
    return db.appendAuditLog(roomId, "all_stop", { reason, triggeredBy, timestamp: Date.now() });
  }
  function logPhaseChange(roomId: string, from: string, to: string): { hash: string; timestamp: number; seq: number } {
    return db.appendAuditLog(roomId, "phase_changed", { from, to, timestamp: Date.now() });
  }
  function logAnchorMapUpdate(roomId: string, anchors: unknown[], version: number): { hash: string; timestamp: number; seq: number } {
    return db.appendAuditLog(roomId, "anchor_map_update", { anchors, count: Array.isArray(anchors) ? anchors.length : 0, version, timestamp: Date.now() });
  }

  return {
    createParty,
    createDesktopParty,
    authenticateDesktopController,
    joinParty,
    reconnectParty,
    markPlayerDisconnected,
    pruneExpiredSeats,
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
export const markPlayerDisconnected = defaultRooms.markPlayerDisconnected;
export const pruneExpiredSeats = defaultRooms.pruneExpiredSeats;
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