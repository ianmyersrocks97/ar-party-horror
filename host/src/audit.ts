import { appendAuditLog, getAuditLog } from "./database";

export interface AuditEntry {
  id: number;
  roomId: string;
  eventType: string;
  payload: unknown;
  prevHash: string | null;
  hash: string;
  timestamp: number;
}

export function logAnchorEvent(roomId: string, anchors: unknown[]) {
  return appendAuditLog(roomId, "anchor_map_update", { anchors, count: Array.isArray(anchors) ? anchors.length : 0 });
}

export function logAllStop(roomId: string, reason: string, triggeredBy: string) {
  return appendAuditLog(roomId, "all_stop", { reason, triggeredBy, timestamp: Date.now() });
}

export function logPhaseChange(roomId: string, from: string, to: string) {
  return appendAuditLog(roomId, "phase_changed", { from, to, timestamp: Date.now() });
}

export function logPlayerJoin(roomId: string, playerId: string, playerName: string) {
  return appendAuditLog(roomId, "player_joined", { playerId, playerName, timestamp: Date.now() });
}

export function logPlayerLeave(roomId: string, playerId: string) {
  return appendAuditLog(roomId, "player_left", { playerId, timestamp: Date.now() });
}

export function getRoomAuditTrail(roomId: string, limit = 100): AuditEntry[] {
  return getAuditLog(roomId, limit).map((row: any) => ({
    id: row.id,
    roomId: row.room_id,
    eventType: row.event_type,
    payload: JSON.parse(row.payload_json),
    prevHash: row.prev_hash,
    hash: row.hash,
    timestamp: row.timestamp,
  }));
}

export function verifyAuditChain(roomId: string): { valid: boolean; brokenAt: number | null } {
  const entries = getRoomAuditTrail(roomId, 1000).reverse();
  let prevHash = "";

  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    if (entry.prevHash !== prevHash) {
      return { valid: false, brokenAt: entry.id };
    }
    prevHash = entry.hash;
  }

  return { valid: true, brokenAt: null };
}