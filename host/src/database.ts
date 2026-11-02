import Database from "better-sqlite3";
import { join } from "path";
import { mkdirSync, existsSync } from "fs";
import { AnchorMap, Anchor } from "./events";

const DB_DIR = join(process.cwd(), "data");
const DB_PATH = join(DB_DIR, "ar-party-horror.db");
const BACKUP_DIR = join(DB_DIR, "backups");

if (!existsSync(DB_DIR)) {
  mkdirSync(DB_DIR, { recursive: true });
}
if (!existsSync(BACKUP_DIR)) {
  mkdirSync(BACKUP_DIR, { recursive: true });
}

const db = new Database(DB_PATH);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

const initSchema = `
CREATE TABLE IF NOT EXISTS rooms (
  id TEXT PRIMARY KEY,
  host_id TEXT NOT NULL,
  phase TEXT NOT NULL DEFAULT 'lobby',
  anchor_map_version INTEGER NOT NULL DEFAULT 0,
  anchor_map_json TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS players (
  id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  is_host INTEGER NOT NULL DEFAULT 0,
  front_camera_opt_in INTEGER NOT NULL DEFAULT 0,
  joined_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  prev_hash TEXT,
  hash TEXT NOT NULL,
  timestamp INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_players_room ON players(room_id);
CREATE INDEX IF NOT EXISTS idx_audit_room ON audit_log(room_id);
`;

db.exec(initSchema);

export function getRoom(roomId: string) {
  const row = db.prepare("SELECT * FROM rooms WHERE id = ?").get(roomId) as
    | { id: string; host_id: string; phase: string; anchor_map_version: number; anchor_map_json: string | null; created_at: number; updated_at: number }
    | undefined;
  if (!row) return null;
  return {
    id: row.id,
    hostId: row.host_id,
    phase: row.phase,
    anchorMapVersion: row.anchor_map_version,
    anchorMap: row.anchor_map_json ? JSON.parse(row.anchor_map_json) : null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function createRoom(roomId: string, hostId: string, createdAt: number) {
  db.prepare(
    "INSERT INTO rooms (id, host_id, phase, anchor_map_version, created_at, updated_at) VALUES (?, ?, 'lobby', 0, ?, ?)"
  ).run(roomId, hostId, createdAt, createdAt);
}

export function updateRoomPhase(roomId: string, phase: string, updatedAt: number) {
  db.prepare("UPDATE rooms SET phase = ?, updated_at = ? WHERE id = ?").run(phase, updatedAt, roomId);
}

export function updateRoomAnchorMap(roomId: string, anchorMap: AnchorMap, version: number, updatedAt: number) {
  db.prepare("UPDATE rooms SET anchor_map_json = ?, anchor_map_version = ?, updated_at = ? WHERE id = ?")
    .run(JSON.stringify(anchorMap), version, updatedAt, roomId);
}

export function getPlayers(roomId: string) {
  return db.prepare("SELECT * FROM players WHERE room_id = ?").all(roomId) as Array<{
    id: string;
    room_id: string;
    name: string;
    is_host: number;
    front_camera_opt_in: number;
    joined_at: number;
  }>;
}

export function addPlayer(player: { id: string; roomId: string; name: string; isHost: boolean; frontCameraOptIn: boolean; joinedAt: number }) {
  db.prepare(
    "INSERT INTO players (id, room_id, name, is_host, front_camera_opt_in, joined_at) VALUES (?, ?, ?, ?, ?, ?)"
  ).run(player.id, player.roomId, player.name, player.isHost ? 1 : 0, player.frontCameraOptIn ? 1 : 0, player.joinedAt);
}

export function removePlayer(playerId: string) {
  db.prepare("DELETE FROM players WHERE id = ?").run(playerId);
}

let lastHash = "";

function computeHash(input: string): string {
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    const char = input.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash;
  }
  return hash.toString(16).padStart(8, "0");
}

export function appendAuditLog(roomId: string, eventType: string, payload: unknown) {
  const timestamp = Date.now();
  const payloadJson = JSON.stringify(payload);
  const prevHash = lastHash;
  const combined = `${prevHash}${roomId}${eventType}${payloadJson}${timestamp}`;
  const hash = computeHash(combined);
  lastHash = hash;

  db.prepare(
    "INSERT INTO audit_log (room_id, event_type, payload_json, prev_hash, hash, timestamp) VALUES (?, ?, ?, ?, ?, ?)"
  ).run(roomId, eventType, payloadJson, prevHash, hash, timestamp);

  return { hash, timestamp };
}

export function getAuditLog(roomId: string, limit = 100) {
  return db.prepare("SELECT * FROM audit_log WHERE room_id = ? ORDER BY id DESC LIMIT ?").all(roomId, limit);
}

export function backupDatabase() {
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const backupPath = join(BACKUP_DIR, `ar-party-horror-${timestamp}.db`);
  db.backup(backupPath);
  return backupPath;
}

export function closeDatabase() {
  db.close();
}

export { db };