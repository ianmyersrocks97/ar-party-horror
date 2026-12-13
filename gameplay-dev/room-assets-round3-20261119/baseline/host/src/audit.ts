import {
  appendAuditLog,
  getAuditLog,
  verifyAuditChain as dbVerifyAuditChain,
  tamperAuditLogForTest,
} from "./database.js";
import type { AuditEntry } from "./database.js";

export type { AuditEntry } from "./database.js";

export function logRoomCreate(roomId: string, hostId: string, hostName: string) {
  return appendAuditLog(roomId, "room_created", { hostId, hostName, timestamp: Date.now() });
}

export function logPlayerJoin(roomId: string, playerId: string, playerName: string, frontCameraOptIn: boolean) {
  return appendAuditLog(roomId, "player_joined", { playerId, playerName, frontCameraOptIn, timestamp: Date.now() });
}

export function logPlayerReady(roomId: string, playerId: string, ready: boolean) {
  return appendAuditLog(roomId, "player_ready", { playerId, ready, timestamp: Date.now() });
}

export function logPlayerLeave(roomId: string, playerId: string) {
  return appendAuditLog(roomId, "player_left", { playerId, timestamp: Date.now() });
}

export function logAllStop(roomId: string, reason: string, triggeredBy: string) {
  return appendAuditLog(roomId, "all_stop", { reason, triggeredBy, timestamp: Date.now() });
}

export function logPhaseChange(roomId: string, from: string, to: string) {
  return appendAuditLog(roomId, "phase_changed", { from, to, timestamp: Date.now() });
}

export function logAnchorMapUpdate(roomId: string, anchors: unknown[], version: number) {
  return appendAuditLog(roomId, "anchor_map_update", { anchors, count: Array.isArray(anchors) ? anchors.length : 0, version, timestamp: Date.now() });
}

export function getRoomAuditTrail(roomId: string, limit = 100): AuditEntry[] {
  return getAuditLog(roomId, limit);
}

export function verifyAuditChain(roomId: string): { valid: boolean; brokenAt: number | null; details: string } {
  return dbVerifyAuditChain(roomId);
}

export function tamperAuditForTest(roomId: string, seq: number, newPayload: unknown): void {
  tamperAuditLogForTest(roomId, seq, newPayload);
}
