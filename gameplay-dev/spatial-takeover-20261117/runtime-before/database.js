import Database from "better-sqlite3";
import { join } from "path";
import { mkdirSync, existsSync } from "fs";
import { createHash } from "crypto";
function createDatabase(dbPath) {
    const dbDir = join(dbPath, "..");
    const backupDir = join(dbDir, "backups");
    if (!existsSync(dbDir)) {
        mkdirSync(dbDir, { recursive: true });
    }
    if (!existsSync(backupDir)) {
        mkdirSync(backupDir, { recursive: true });
    }
    const db = new Database(dbPath);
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
  updated_at INTEGER NOT NULL,
  host_kind TEXT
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
CREATE TABLE IF NOT EXISTS desktop_controllers (
  controller_id TEXT PRIMARY KEY,
  party_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
`;
    db.exec(initSchema);
    // Checked additive migration for host_kind column (legacy schemas)
    const roomCols = db.prepare("PRAGMA table_info(rooms)").all();
    const hasHostKind = roomCols.some((c) => c.name === "host_kind");
    if (!hasHostKind) {
        db.prepare("ALTER TABLE rooms ADD COLUMN host_kind TEXT").run();
        // Backfill desktop kind via existing desktop_controllers relation
        db.prepare(`
      UPDATE rooms
      SET host_kind = 'desktop'
      WHERE id IN (SELECT party_id FROM desktop_controllers)
    `).run();
    }
    // Hydrate in-memory chain state from SQLite on startup
    const roomSeq = new Map();
    const roomLastHash = new Map();
    const chainHeads = db.prepare("SELECT room_id, last_seq, last_hash FROM audit_chain_head").all();
    for (const head of chainHeads) {
        roomSeq.set(head.room_id, head.last_seq);
        roomLastHash.set(head.room_id, head.last_hash);
    }
    function getRoom(roomId) {
        const row = db.prepare("SELECT * FROM rooms WHERE id = ?").get(roomId);
        if (!row)
            return null;
        return {
            id: row.id,
            hostId: row.host_id,
            phase: row.phase,
            anchorMapVersion: row.anchor_map_version,
            anchorMap: row.anchor_map_json ? JSON.parse(row.anchor_map_json) : null,
            createdAt: row.created_at,
            updatedAt: row.updated_at,
            hostKind: row.host_kind || undefined,
        };
    }
    function createRoom(roomId, hostId, createdAt, hostKind) {
        db.prepare("INSERT INTO rooms (id, host_id, phase, anchor_map_version, created_at, updated_at, host_kind) VALUES (?, ?, 'lobby', 0, ?, ?, ?)").run(roomId, hostId, createdAt, createdAt, hostKind || null);
    }
    function updateRoomPhase(roomId, phase, updatedAt) {
        db.prepare("UPDATE rooms SET phase = ?, updated_at = ? WHERE id = ?").run(phase, updatedAt, roomId);
    }
    function updateRoomAnchorMap(roomId, anchorMap, version, updatedAt) {
        db.prepare("UPDATE rooms SET anchor_map_json = ?, anchor_map_version = ?, updated_at = ? WHERE id = ?")
            .run(JSON.stringify(anchorMap), version, updatedAt, roomId);
    }
    function getPlayers(roomId) {
        return db.prepare("SELECT * FROM players WHERE room_id = ?").all(roomId);
    }
    function addPlayer(player) {
        db.prepare("INSERT INTO players (id, room_id, name, is_host, front_camera_opt_in, token, joined_at) VALUES (?, ?, ?, ?, ?, ?, ?)").run(player.id, player.roomId, player.name, player.isHost ? 1 : 0, player.frontCameraOptIn ? 1 : 0, player.token, player.joinedAt);
    }
    function updatePlayerToken(playerId, token) {
        db.prepare("UPDATE players SET token = ? WHERE id = ?").run(token, playerId);
    }
    function removePlayer(playerId) {
        db.prepare("DELETE FROM players WHERE id = ?").run(playerId);
    }
    function getNextSeq(roomId) {
        const seq = (roomSeq.get(roomId) || 0) + 1;
        roomSeq.set(roomId, seq);
        return seq;
    }
    function getLastHash(roomId) {
        return roomLastHash.get(roomId) || "";
    }
    function setLastHash(roomId, hash) {
        roomLastHash.set(roomId, hash);
        // Persist to SQLite
        const seq = roomSeq.get(roomId) || 0;
        db.prepare("INSERT INTO audit_chain_head (room_id, last_seq, last_hash, updated_at) VALUES (?, ?, ?, ?) " +
            "ON CONFLICT(room_id) DO UPDATE SET last_seq = excluded.last_seq, last_hash = excluded.last_hash, updated_at = excluded.updated_at").run(roomId, seq, hash, Date.now());
    }
    function computeSHA256(input) {
        return createHash("sha256").update(input).digest("hex");
    }
    function canonicalizeForHash(seq, roomId, eventType, payload, prevHash, timestamp) {
        const payloadJson = JSON.stringify(payload);
        return `${seq}|${roomId}|${eventType}|${payloadJson}|${prevHash}|${timestamp}`;
    }
    function appendAuditLog(roomId, eventType, payload) {
        const timestamp = Date.now();
        const seq = getNextSeq(roomId);
        const prevHash = getLastHash(roomId);
        const canonical = canonicalizeForHash(seq, roomId, eventType, payload, prevHash, timestamp);
        const hash = computeSHA256(canonical);
        setLastHash(roomId, hash);
        db.prepare("INSERT INTO audit_log (room_id, seq, event_type, payload_json, prev_hash, hash, timestamp) VALUES (?, ?, ?, ?, ?, ?, ?)").run(roomId, seq, eventType, JSON.stringify(payload), prevHash, hash, timestamp);
        return { hash, timestamp, seq };
    }
    function getAuditLog(roomId, limit = 100) {
        const rows = db.prepare("SELECT * FROM audit_log WHERE room_id = ? ORDER BY seq DESC LIMIT ?").all(roomId, limit);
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
    function verifyAuditChain(roomId) {
        const rows = db.prepare("SELECT * FROM audit_log WHERE room_id = ? ORDER BY seq ASC").all(roomId);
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
    function tamperAuditLogForTest(roomId, seq, newPayload) {
        const entry = db.prepare("SELECT * FROM audit_log WHERE room_id = ? AND seq = ?").get(roomId, seq);
        if (!entry)
            return;
        db.prepare("UPDATE audit_log SET payload_json = ? WHERE id = ?").run(JSON.stringify(newPayload), entry.id);
    }
    function backupDatabase() {
        const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
        const backupPath = join(backupDir, `ar-party-horror-${timestamp}.db`);
        db.backup(backupPath);
        return backupPath;
    }
    function closeDatabase() {
        db.close();
    }
    function storeDesktopController(controllerId, partyId, tokenHash, createdAt) {
        db.prepare("INSERT OR REPLACE INTO desktop_controllers (controller_id, party_id, token_hash, created_at) VALUES (?, ?, ?, ?)").run(controllerId, partyId, tokenHash, createdAt);
    }
    function getSavedDesktopRooms() {
        const rows = db.prepare(`
      SELECT dc.party_id, dc.controller_id, dc.token_hash, dc.created_at
      FROM desktop_controllers dc
      JOIN rooms r ON r.id = dc.party_id
      WHERE r.host_kind = 'desktop'
    `).all();
        return rows.map(r => ({
            partyId: r.party_id,
            controllerId: r.controller_id,
            tokenHash: r.token_hash,
            createdAt: r.created_at,
        }));
    }
    function clearStalePlayersForDesktopRooms() {
        db.prepare(`
      DELETE FROM players
      WHERE room_id IN (
        SELECT party_id FROM desktop_controllers dc
        JOIN rooms r ON r.id = dc.party_id
        WHERE r.host_kind = 'desktop'
      )
    `).run();
    }
    function getDesktopController(partyId) {
        const row = db.prepare("SELECT controller_id, token_hash FROM desktop_controllers WHERE party_id = ?").get(partyId);
        if (!row)
            return null;
        return { controllerId: row.controller_id, tokenHash: row.token_hash };
    }
    function verifyDesktopControllerToken(partyId, token) {
        const controller = getDesktopController(partyId);
        if (!controller)
            return null;
        const computeHash = (input) => createHash("sha256").update(input).digest("hex");
        if (computeHash(token) === controller.tokenHash) {
            return { controllerId: controller.controllerId };
        }
        return null;
    }
    function removeDesktopController(controllerId) {
        db.prepare("DELETE FROM desktop_controllers WHERE controller_id = ?").run(controllerId);
    }
    return {
        getRoom,
        createRoom,
        updateRoomPhase,
        updateRoomAnchorMap,
        getPlayers,
        addPlayer,
        updatePlayerToken,
        removePlayer,
        appendAuditLog,
        getAuditLog,
        verifyAuditChain,
        tamperAuditLogForTest,
        backupDatabase,
        closeDatabase,
        storeDesktopController,
        getSavedDesktopRooms,
        clearStalePlayersForDesktopRooms,
        getDesktopController,
        verifyDesktopControllerToken,
        removeDesktopController,
        getDatabasePath: () => dbPath,
    };
}
// Default singleton instance for backward compatibility
const DEFAULT_DB_DIR = join(process.cwd(), "data");
const DEFAULT_DB_PATH = join(DEFAULT_DB_DIR, "ar-party-horror.db");
export const defaultDb = createDatabase(DEFAULT_DB_PATH);
export const { getRoom, createRoom, updateRoomPhase, updateRoomAnchorMap, getPlayers, addPlayer, updatePlayerToken, removePlayer, appendAuditLog, getAuditLog, verifyAuditChain, tamperAuditLogForTest, backupDatabase, closeDatabase, storeDesktopController, getSavedDesktopRooms, clearStalePlayersForDesktopRooms, getDesktopController, verifyDesktopControllerToken, removeDesktopController, getDatabasePath, } = defaultDb;
export { createDatabase };
//# sourceMappingURL=database.js.map