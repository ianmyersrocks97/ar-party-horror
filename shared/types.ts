export interface PartyId {
  readonly __brand: unique symbol;
  value: string;
}

export interface PlayerId {
  readonly __brand: unique symbol;
  value: string;
}

export interface Player {
  id: PlayerId;
  name: string;
  isHost: boolean;
  joinedAt: number;
  frontCameraOptIn: boolean;
}

export interface Room {
  id: PartyId;
  hostId: PlayerId;
  players: Player[];
  phase: "lobby" | "scan" | "play" | "ended";
  createdAt: number;
  anchorMapVersion: number;
}

export interface JoinRequest {
  partyId: PartyId;
  playerName: string;
  frontCameraOptIn: boolean;
}

export interface JoinResponse {
  ok: boolean;
  playerId?: PlayerId;
  room?: Room;
  error?: string;
}

export interface Anchor {
  id: string;
  type: "door" | "window" | "mirror" | "vent" | "corner" | "custom";
  name: string;
  position: { x: number; y: number; z: number };
  rotation: { x: number; y: number; z: number; w: number };
  scale: { x: number; y: number; z: number };
  trackableId?: string;
}

export interface AnchorMap {
  version: number;
  anchors: Anchor[];
  roomDimensions?: { width: number; height: number; depth: number };
}

export interface AllStop {
  reason: string;
  triggeredBy: PlayerId;
  timestamp: number;
}

export interface PhaseChange {
  from: "lobby" | "scan" | "play" | "ended";
  to: "lobby" | "scan" | "play" | "ended";
  timestamp: number;
}

export interface PrivateView {
  playerId: PlayerId;
  visibleAnchors: Anchor[];
  otherPlayers: Omit<Player, "frontCameraOptIn">[];
  phase: "lobby" | "scan" | "play" | "ended";
  isHost: boolean;
  anchorMapVersion: number;
  personalState: Record<string, unknown>;
}

export function createPartyId(value: string): PartyId {
  return { __brand: Symbol(), value };
}

export function createPlayerId(value: string): PlayerId {
  return { __brand: Symbol(), value };
}

export function partyIdToString(id: PartyId): string {
  return id.value;
}

export function playerIdToString(id: PlayerId): string {
  return id.value;
}