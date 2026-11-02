import { v4 as uuidv4 } from "uuid";
import { PartyId, PlayerId, Room, Player, JoinRequest, JoinResponse } from "./events";
import { getRoom, createRoom, getPlayers, addPlayer, removePlayer, updateRoomPhase } from "./database";

const rooms = new Map<string, Room>();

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

export function createParty(hostName: string, frontCameraOptIn: boolean): { room: Room; hostPlayer: Player; partyId: PartyId } {
  const partyId = generatePartyId();
  const hostId = generatePlayerId();
  const now = Date.now();

  const hostPlayer: Player = {
    id: hostId,
    name: hostName,
    isHost: true,
    joinedAt: now,
    frontCameraOptIn,
  };

  const room: Room = {
    id: partyId,
    hostId,
    players: [hostPlayer],
    phase: "lobby",
    createdAt: now,
    anchorMapVersion: 0,
  };

  rooms.set(partyId, room);
  createRoom(partyId, hostId, now);
  addPlayer({ id: hostId, roomId: partyId, name: hostName, isHost: true, frontCameraOptIn, joinedAt: now });

  return { room, hostPlayer, partyId };
}

export function joinParty(request: JoinRequest): JoinResponse {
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

  const newPlayer: Player = {
    id: playerId,
    name: request.playerName,
    isHost: false,
    joinedAt: now,
    frontCameraOptIn: request.frontCameraOptIn,
  };

  room.players.push(newPlayer);
  rooms.set(request.partyId, room);
  addPlayer({ id: playerId, roomId: request.partyId, name: request.playerName, isHost: false, frontCameraOptIn: request.frontCameraOptIn, joinedAt: now });

  return { ok: true, playerId, room };
}

export function leaveParty(partyId: PartyId, playerId: PlayerId): boolean {
  const room = rooms.get(partyId);
  if (!room) return false;

  const index = room.players.findIndex((p) => p.id === playerId);
  if (index === -1) return false;

  const wasHost = room.players[index].isHost;
  room.players.splice(index, 1);
  removePlayer(playerId);

  if (room.players.length === 0) {
    rooms.delete(partyId);
    return true;
  }

  if (wasHost && room.players.length > 0) {
    room.players[0].isHost = true;
    room.hostId = room.players[0].id;
  }

  rooms.set(partyId, room);
  return true;
}

export function getParty(partyId: PartyId): Room | undefined {
  return rooms.get(partyId);
}

export function setPartyPhase(partyId: PartyId, phase: Room["phase"]): Room | null {
  const room = rooms.get(partyId);
  if (!room) return null;

  room.phase = phase;
  updateRoomPhase(partyId, phase, Date.now());
  rooms.set(partyId, room);
  return room;
}

export function getAllParties(): Room[] {
  return Array.from(rooms.values());
}

export function findPartyByPlayer(playerId: PlayerId): Room | undefined {
  for (const room of rooms.values()) {
    if (room.players.some((p) => p.id === playerId)) {
      return room;
    }
  }
  return undefined;
}

export function isHost(partyId: PartyId, playerId: PlayerId): boolean {
  const room = rooms.get(partyId);
  return room?.hostId === playerId;
}

export { generatePartyId, generatePlayerId };