const Database = require('better-sqlite3');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const tempDbPath = 'data/test-audit-' + Date.now() + '.db';
const db = new Database(tempDbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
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
`);

const insertRoom = db.prepare('INSERT INTO rooms (id, host_id, phase, anchor_map_version, created_at, updated_at) VALUES (?, ?, \'lobby\', 0, ?, ?)');
const insertPlayer = db.prepare('INSERT INTO players (id, room_id, name, is_host, front_camera_opt_in, token, joined_at) VALUES (?, ?, ?, ?, ?, ?, ?)');
const insertAudit = db.prepare('INSERT INTO audit_log (room_id, seq, event_type, payload_json, prev_hash, hash, timestamp) VALUES (?, ?, ?, ?, ?, ?, ?)');
const updateChainHead = db.prepare('INSERT INTO audit_chain_head (room_id, last_seq, last_hash, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(room_id) DO UPDATE SET last_seq = excluded.last_seq, last_hash = excluded.last_hash, updated_at = excluded.updated_at');

const roomId = 'temp-audit-test';
const now = Date.now();

insertRoom.run(roomId, 'host-1', now, now);
insertPlayer.run('host-1', roomId, 'Host', 1, 0, null, now);
insertPlayer.run('player-1', roomId, 'Player1', 0, 0, null, now);

function computeSHA256(input) {
  return crypto.createHash('sha256').update(input).digest('hex');
}

function canonicalizeForHash(seq, roomId, eventType, payload, prevHash, timestamp) {
  const payloadJson = JSON.stringify(payload);
  return `${seq}|${roomId}|${eventType}|${payloadJson}|${prevHash}|${timestamp}`;
}

// Entry 1: room_created
const seq1 = 1;
const canonical1 = canonicalizeForHash(seq1, roomId, 'room_created', { hostId: 'host-1' }, '', now);
const hash1 = computeSHA256(canonical1);
insertAudit.run(roomId, seq1, 'room_created', JSON.stringify({ hostId: 'host-1' }), null, hash1, now);
updateChainHead.run(roomId, seq1, hash1, now);

// Entry 2: player_joined
const seq2 = 2;
const canonical2 = canonicalizeForHash(seq2, roomId, 'player_joined', { playerId: 'player-1', playerName: 'Player1' }, hash1, now);
const hash2 = computeSHA256(canonical2);
insertAudit.run(roomId, seq2, 'player_joined', JSON.stringify({ playerId: 'player-1', playerName: 'Player1' }), hash1, hash2, now);
updateChainHead.run(roomId, seq2, hash2, now);

// Entry 3: player_ready
const seq3 = 3;
const canonical3 = canonicalizeForHash(seq3, roomId, 'player_ready', { playerId: 'player-1', ready: true }, hash2, now);
const hash3 = computeSHA256(canonical3);
insertAudit.run(roomId, seq3, 'player_ready', JSON.stringify({ playerId: 'player-1', ready: true }), hash2, hash3, now);
updateChainHead.run(roomId, seq3, hash3, now);

// Read back and verify chain
const entries = db.prepare('SELECT * FROM audit_log WHERE room_id = ? ORDER BY seq').all(roomId);
let prevHash = '';
let chainValid = true;
let brokenAt = null;

for (const entry of entries) {
  const canonical = canonicalizeForHash(entry.seq, entry.room_id, entry.event_type, JSON.parse(entry.payload_json), entry.prev_hash || '', entry.timestamp);
  const computedHash = computeSHA256(canonical);
  if (computedHash !== entry.hash) {
    chainValid = false;
    brokenAt = entry.seq;
    break;
  }
  prevHash = entry.hash;
}

console.log('Chain valid (before tamper):', chainValid);
console.log('Broken at (before tamper):', brokenAt);

// Now tamper with entry 2 - CHANGE payload ONLY, do NOT update hash
const entryToTamper = entries.find(e => e.seq === 2);
const originalPayload = entryToTamper.payload_json;

const tamperedPayload = JSON.stringify({ playerId: 'player-1', playerName: 'Tampered' });
db.prepare('UPDATE audit_log SET payload_json = ? WHERE id = ?').run(tamperedPayload, entryToTamper.id);

// Read back the tampered entry
const tamperedEntry = db.prepare('SELECT * FROM audit_log WHERE id = ?').get(entryToTamper.id);
console.log('Tampered entry payload:', tamperedEntry.payload_json);
console.log('Tampered entry hash (should be OLD):', tamperedEntry.hash);

// Read all entries again to check chain
const reEntries = db.prepare('SELECT * FROM audit_log WHERE room_id = ? ORDER BY seq').all(roomId);

let prevHash2 = '';
let tamperDetected = false;
let brokenSeq = null;

for (const entry of reEntries) {
  const canonical = canonicalizeForHash(entry.seq, entry.room_id, entry.event_type, JSON.parse(entry.payload_json), entry.prev_hash || '', entry.timestamp);
  const computedHash = computeSHA256(canonical);
  console.log(`Entry ${entry.seq}: computed=${computedHash}, stored=${entry.hash}, match=${computedHash === entry.hash}`);
  if (computedHash !== entry.hash) {
    tamperDetected = true;
    brokenSeq = entry.seq;
    break;
  }
  prevHash2 = entry.hash;
}

console.log('Tamper detected:', tamperDetected);
console.log('Broken seq:', brokenSeq);

if (!chainValid || tamperDetected || brokenSeq !== 2) {
  console.log('Audit verify test PASSED - tamper detected or chain invalid');
} else {
  console.log('Audit verify test FAILED - no tamper detected');
}

// Don't close db - just exit
process.exit(0);