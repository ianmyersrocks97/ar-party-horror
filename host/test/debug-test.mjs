import { mkdtempSync, rmSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:http";
import WebSocket from "ws";
import { Server } from "socket.io";

const tempCwd = mkdtempSync(join(tmpdir(), "haunt-migration-"));
const previousCwd = process.cwd();
process.chdir(tempCwd);

const dbDir = join(tempCwd, "data");
mkdirSync(dbDir, { recursive: true });
const dbPath = join(dbDir, "ar-party-horror.db");

const Database = (await import("better-sqlite3")).default;
const db = new Database(dbPath);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

const legacySchema = `
    CREATE TABLE rooms (
      id TEXT PRIMARY KEY,
      host_id TEXT NOT NULL,
      phase TEXT NOT NULL DEFAULT 'lobby',
      anchor_map_version INTEGER NOT NULL DEFAULT 0,
      anchor_map_json TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE TABLE players (
      id TEXT PRIMARY KEY,
      room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      is_host INTEGER NOT NULL DEFAULT 0,
      front_camera_opt_in INTEGER NOT NULL DEFAULT 0,
      token TEXT,
      joined_at INTEGER NOT NULL
    );
    CREATE TABLE audit_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
      seq INTEGER NOT NULL,
      event_type TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      prev_hash TEXT,
      hash TEXT NOT NULL,
      timestamp INTEGER NOT NULL
    );
    CREATE TABLE audit_chain_head (
      room_id TEXT PRIMARY KEY REFERENCES rooms(id) ON DELETE CASCADE,
      last_seq INTEGER NOT NULL DEFAULT 0,
      last_hash TEXT NOT NULL DEFAULT '',
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX idx_players_room ON players(room_id);
    CREATE INDEX idx_audit_room ON audit_log(room_id);
    CREATE INDEX idx_audit_room_seq ON audit_log(room_id, seq);
    CREATE TABLE desktop_controllers (
      controller_id TEXT PRIMARY KEY,
      party_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
  `;
  db.exec(legacySchema);

  const partyId = "LEGACY1";
  const controllerId = "CONTROL1";
  const now = Date.now();
  db.prepare("INSERT INTO rooms (id, host_id, phase, anchor_map_version, created_at, updated_at) VALUES (?, ?, 'lobby', 0, ?, ?)")
    .run(partyId, controllerId, now, now);
  db.prepare("INSERT INTO desktop_controllers (controller_id, party_id, token_hash, created_at) VALUES (?, ?, ?, ?)")
    .run(controllerId, partyId, "hash123", now);

  db.close();

  const distPath = "file://" + process.env.HAUNT_TEST_DIST.replace(/\\/g, "/") + "/";
  const { registerSocketHandlers } = await import(distPath + "socket.js");
  const { closeDatabase } = await import(distPath + "database.js");

  console.log("Imports successful");

  const httpServer = createServer((req, res) => { res.statusCode = 404; res.end("not found"); });
  const io = new Server(httpServer, { transports: ["websocket"], cors: { origin: "*" } });
  registerSocketHandlers(io);
  console.log("Socket handlers registered");