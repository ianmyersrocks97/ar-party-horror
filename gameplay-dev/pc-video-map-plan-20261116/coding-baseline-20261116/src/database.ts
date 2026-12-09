import Database from "better-sqlite3";
import { join } from "path";
import { mkdirSync, existsSync } from "fs";
import { createHash } from "crypto";
import { AnchorMap } from "./events.js";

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
  token TEXT,
  joined_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  seq INTEGER NOT NULL,
  event_type TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  prev_hash TEXT,
  hash TEXT NOT NULL,
  timestamp INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_chain_head (
  room_id TEXT PRIMARY KEY REFERENCES rooms(id) ON DELETE CASCADE,
  last_seq INTEGER NOT NULL DEFAULT 0,
  last_hash TEXT NOT NULL DEFAULT '',
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_players_room ON players(room_id);
CREATE INDEX IF NOT EXISTS idx_audit_room ON audit_log(room_id);
CREATE INDEX IF NOT EXISTS idx_audit_room_seq ON audit_log(room_id, seq);
`;

db.exec(initSchema);

// Hydrate in-memory chain state from SQLite on startup
const roomSeq = new Map<string, number>();
const roomLastHash = new Map<string, string>();

const chainHeads = db.prepare("SELECT room_id, last_seq, last_hash FROM audit_chain_head").all() as Array<{
  room_id: string;
  last_seq: number;
  last_hash: string;
}>;
for (const head of chainHeads) {
  roomSeq.set(head.room_id, head.last_seq);
  roomLastHash.set(head.room_id, head.last_hash);
}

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
    token: string | null;
    joined_at: number;
  }>;
}

export function addPlayer(player: { id: string; roomId: string; name: string; isHost: boolean; frontCameraOptIn: boolean; token: string; joinedAt: number }) {
  db.prepare(
    "INSERT INTO players (id, room_id, name, is_host, front_camera_opt_in, token, joined_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
  ).run(player.id, player.roomId, player.name, player.isHost ? 1 : 0, player.frontCameraOptIn ? 1 : 0, player.token, player.joinedAt);
}

export function updatePlayerToken(playerId: string, token: string) {
  db.prepare("UPDATE players SET token = ? WHERE id = ?").run(token, playerId);
}

export function removePlayer(playerId: string) {
  db.prepare("DELETE FROM players WHERE id = ?").run(playerId);
}

function getNextSeq(roomId: string): number {
  const seq = (roomSeq.get(roomId) || 0) + 1;
  roomSeq.set(roomId, seq);
  return seq;
}

function getLastHash(roomId: string): string {
  return roomLastHash.get(roomId) || "";
}

function setLastHash(roomId: string, hash: string): void {
  roomLastHash.set(roomId, hash);
  // Persist to SQLite
  const seq = roomSeq.get(roomId) || 0;
  db.prepare(
    "INSERT INTO audit_chain_head (room_id, last_seq, last_hash, updated_at) VALUES (?, ?, ?, ?) " +
    "ON CONFLICT(room_id) DO UPDATE SET last_seq = excluded.last_seq, last_hash = excluded.last_hash, updated_at = excluded.updated_at"
  ).run(roomId, seq, hash, Date.now());
}

function computeSHA256(input: string): string {
  return createHash("sha256").update(input).digest("hex");
}

function canonicalizeForHash(seq: number, roomId: string, eventType: string, payload: unknown, prevHash: string, timestamp: number): string {
  const payloadJson = JSON.stringify(payload);
  return `${seq}|${roomId}|${eventType}|${payloadJson}|${prevHash}|${timestamp}`;
}

export interface AuditEntry {
  id: number;
  seq: number;
  roomId: string;
  eventType: string;
  payload: unknown;
  prevHash: string | null;
  hash: string;
  timestamp: number;
}

export function appendAuditLog(roomId: string, eventType: string, payload: unknown): { hash: string; timestamp: number; seq: number } {
  const timestamp = Date.now();
  const seq = getNextSeq(roomId);
  const prevHash = getLastHash(roomId);
  const canonical = canonicalizeForHash(seq, roomId, eventType, payload, prevHash, timestamp);
  const hash = computeSHA256(canonical);
  setLastHash(roomId, hash);

  db.prepare(
    "INSERT INTO audit_log (room_id, seq, event_type, payload_json, prev_hash, hash, timestamp) VALUES (?, ?, ?, ?, ?, ?, ?)"
  ).run(roomId, seq, eventType, JSON.stringify(payload), prevHash, hash, timestamp);

  return { hash, timestamp, seq };
}

export function getAuditLog(roomId: string, limit = 100): AuditEntry[] {
  const rows = db.prepare("SELECT * FROM audit_log WHERE room_id = ? ORDER BY seq DESC LIMIT ?").all(roomId, limit) as Array<{
    id: number;
    seq: number;
    room_id: string;
    event_type: string;
    payload_json: string;
    prev_hash: string | null;
    hash: string;
    timestamp: number;
  }>;

  return rows.map((row) => ({
    id: row.id,
    seq: row.seq,
    roomId: row.room_id,
    eventType: row.event_type,
    payload: JSON.parse(row.payload_json),
    prevHash: row.prev_hash,
    hash: row.hash,
    timestamp: row.timestamp,
  }));
}

export function verifyAuditChain(roomId: string): { valid: boolean; brokenAt: number | null; details: string } {
  const rows = db.prepare("SELECT * FROM audit_log WHERE room_id = ? ORDER BY seq ASC").all(roomId) as Array<{
    id: number;
    seq: number;
    room_id: string;
    event_type: string;
    payload_json: string;
    prev_hash: string | null;
    hash: string;
    timestamp: number;
  }>;
  const entries = rows.map((row) => ({
    id: row.id,
    seq: row.seq,
    roomId: row.room_id,
    eventType: row.event_type,
    payload: JSON.parse(row.payload_json),
    prevHash: row.prev_hash,
    hash: row.hash,
    timestamp: row.timestamp,
  }));
  let prevHash = "";

  for (const entry of entries) {
    if (entry.prevHash !== prevHash) {
      return {
        valid: false,
        brokenAt: entry.seq,
        details: `Hash chain broken at seq ${entry.seq}: expected prevHash ${prevHash}, got ${entry.prevHash}`,
      };
    }
    // Recompute hash to verify integrity
    const canonical = canonicalizeForHash(entry.seq, entry.roomId, entry.eventType, entry.payload, entry.prevHash || "", entry.timestamp);
    const computedHash = computeSHA256(canonical);
    if (computedHash !== entry.hash) {
      return {
        valid: false,
        brokenAt: entry.seq,
        details: `Hash mismatch at seq ${entry.seq}: stored ${entry.hash}, computed ${computedHash}`,
      };
    }
    prevHash = entry.hash;
  }

  return { valid: true, brokenAt: null, details: "Chain intact" };
}

export function tamperAuditLogForTest(roomId: string, seq: number, newPayload: unknown): void {
  const entry = db.prepare("SELECT * FROM audit_log WHERE room_id = ? AND seq = ?").get(roomId, seq) as
    | { id: number; room_id: string; seq: number; event_type: string; payload_json: string; prev_hash: string | null; hash: string; timestamp: number }
    | undefined;
  if (!entry) return;

  db.prepare("UPDATE audit_log SET payload_json = ? WHERE id = ?").run(JSON.stringify(newPayload), entry.id);
}

export function backupDatabase(): string {
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const backupPath = join(BACKUP_DIR, `ar-party-horror-${timestamp}.db`);
  db.backup(backupPath);
  return backupPath;
}

export function closeDatabase(): void {
  db.close();
}

// db instance is not exported to avoid type issues with better-sqlite3 types