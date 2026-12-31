/**
 * SQLite persistence for HIVE v4: house_sessions, round_mutations, telemetry_events,
 * player_mastery, house_memory (with cosine similarity retrieval), and grimoire_entries.
 */
import Database from 'better-sqlite3';
import { dirname } from 'node:path';
import { existsSync, mkdirSync } from 'node:fs';
import { MASTERY_NODES, type HiveMutationPatch, type MasteryNodeId, type PermanentScar } from './schema.js';
import type { HouseFloorPlan } from '../house-plan.js';

export interface MasteryRow {
  node_id: MasteryNodeId;
  score: number;
  samples: number;
  imprint: number;
  updated_at: number;
}

export interface MemoryRow {
  id: number;
  session_id: string;
  profile_key: string;
  round_number: number;
  dossier_text: string;
  embedding: number[];
  tags: string[];
  outcome: string;
  created_at: number;
  similarity?: number;
}

export interface GrimoireEntryRow {
  mutation_key: string;
  node_id: string;
  summary: string;
  discoverable_tell: string;
  counter_play: string;
  grimoire_hint: string;
  survived_count: number;
  unlocked_at: number;
}

export function cosineSimilarity(a: readonly number[], b: readonly number[]): number {
  const n = Math.min(a.length, b.length);
  if (n === 0) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < n; i++) {
    const x = a[i]!;
    const y = b[i]!;
    dot += x * y;
    na += x * x;
    nb += y * y;
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  return denom > 1e-8 ? dot / denom : 0;
}

export class HiveStore {
  private readonly db: Database.Database;

  constructor(dbPath: string = ':memory:') {
    if (dbPath !== ':memory:') {
      const dir = dirname(dbPath);
      if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    }
    this.db = new Database(dbPath);
    if (dbPath !== ':memory:') this.db.pragma('journal_mode = WAL');
    this.db.pragma('foreign_keys = ON');
    this.init();
  }

  private init(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS house_sessions (
        session_id TEXT PRIMARY KEY,
        room_id TEXT NOT NULL,
        frame_id TEXT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        floor_plan_json TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS round_mutations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id TEXT NOT NULL,
        round_number INTEGER NOT NULL,
        style_id TEXT NOT NULL,
        haunt_intensity REAL NOT NULL,
        triggered_rule_id TEXT,
        scars_json TEXT NOT NULL,
        patch_json TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (session_id) REFERENCES house_sessions(session_id)
      );

      CREATE TABLE IF NOT EXISTS telemetry_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id TEXT NOT NULL,
        round_number INTEGER NOT NULL,
        player_id TEXT,
        event_type TEXT NOT NULL,
        value_json TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS player_mastery (
        profile_key TEXT NOT NULL,
        node_id TEXT NOT NULL,
        score REAL NOT NULL,
        samples INTEGER NOT NULL DEFAULT 0,
        imprint REAL NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (profile_key, node_id)
      );

      CREATE TABLE IF NOT EXISTS house_memory (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id TEXT NOT NULL,
        profile_key TEXT NOT NULL,
        round_number INTEGER NOT NULL,
        dossier_text TEXT NOT NULL,
        embedding_json TEXT NOT NULL,
        embedding_model TEXT NOT NULL DEFAULT 'trigram-64',
        embedding_dim INTEGER NOT NULL DEFAULT 64,
        tags_json TEXT NOT NULL,
        outcome TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS grimoire_entries (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        profile_key TEXT NOT NULL,
        mutation_key TEXT NOT NULL,
        node_id TEXT NOT NULL,
        summary TEXT NOT NULL,
        discoverable_tell TEXT NOT NULL,
        counter_play TEXT NOT NULL,
        grimoire_hint TEXT NOT NULL,
        survived_count INTEGER NOT NULL DEFAULT 1,
        unlocked_at INTEGER NOT NULL,
        UNIQUE(profile_key, mutation_key)
      );
    `);

    // Upgrade Round-1 house_memory tables that lack embedding provenance columns.
    const memCols = this.db.prepare('PRAGMA table_info(house_memory)').all() as Array<{ name: string }>;
    const colNames = new Set(memCols.map((c) => c.name));
    if (!colNames.has('embedding_model')) {
      this.db.exec(`ALTER TABLE house_memory ADD COLUMN embedding_model TEXT NOT NULL DEFAULT 'trigram-64'`);
    }
    if (!colNames.has('embedding_dim')) {
      this.db.exec(`ALTER TABLE house_memory ADD COLUMN embedding_dim INTEGER NOT NULL DEFAULT 64`);
    }
  }

  saveHouseSession(plan: HouseFloorPlan): void {
    this.db
      .prepare(
        `INSERT INTO house_sessions (session_id, room_id, frame_id, floor_plan_json)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(session_id) DO UPDATE SET
           room_id = excluded.room_id,
           frame_id = excluded.frame_id,
           floor_plan_json = excluded.floor_plan_json`,
      )
      .run(plan.sessionId, plan.roomId, plan.frameId, JSON.stringify(plan));
  }

  getHouseSession(sessionId: string): HouseFloorPlan | null {
    const row = this.db
      .prepare('SELECT floor_plan_json FROM house_sessions WHERE session_id = ?')
      .get(sessionId) as { floor_plan_json: string } | undefined;
    return row ? (JSON.parse(row.floor_plan_json) as HouseFloorPlan) : null;
  }

  recordRoundMutation(
    sessionId: string,
    roundNumber: number,
    styleId: string,
    hauntIntensity: number,
    triggeredRuleId: string | null,
    scars: readonly PermanentScar[],
    patch?: HiveMutationPatch,
  ): void {
    this.db
      .prepare(
        `INSERT INTO round_mutations (session_id, round_number, style_id, haunt_intensity, triggered_rule_id, scars_json, patch_json)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        sessionId,
        roundNumber,
        styleId,
        hauntIntensity,
        triggeredRuleId,
        JSON.stringify(scars),
        patch ? JSON.stringify(patch) : null,
      );
  }

  getRoundMutations(sessionId: string): Array<{
    round_number: number;
    style_id: string;
    haunt_intensity: number;
    triggered_rule_id: string | null;
    scars: PermanentScar[];
  }> {
    const rows = this.db
      .prepare(
        'SELECT round_number, style_id, haunt_intensity, triggered_rule_id, scars_json FROM round_mutations WHERE session_id = ? ORDER BY id ASC',
      )
      .all(sessionId) as Array<{
      round_number: number;
      style_id: string;
      haunt_intensity: number;
      triggered_rule_id: string | null;
      scars_json: string;
    }>;
    return rows.map((r) => ({
      round_number: r.round_number,
      style_id: r.style_id,
      haunt_intensity: r.haunt_intensity,
      triggered_rule_id: r.triggered_rule_id,
      scars: JSON.parse(r.scars_json) as PermanentScar[],
    }));
  }

  appendTelemetryEvent(
    sessionId: string,
    roundNumber: number,
    playerId: string | null,
    eventType: string,
    value: unknown,
    createdAt: number = Date.now(),
  ): void {
    this.db
      .prepare(
        `INSERT INTO telemetry_events (session_id, round_number, player_id, event_type, value_json, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(sessionId, roundNumber, playerId, eventType, JSON.stringify(value), createdAt);
  }

  getMasteryGraph(profileKey: string): Record<MasteryNodeId, MasteryRow> {
    const rows = this.db
      .prepare('SELECT node_id, score, samples, imprint, updated_at FROM player_mastery WHERE profile_key = ?')
      .all(profileKey) as MasteryRow[];
    const map = new Map(rows.map((r) => [r.node_id, r]));
    const out = {} as Record<MasteryNodeId, MasteryRow>;
    for (const id of MASTERY_NODES) {
      out[id] = map.get(id) ?? { node_id: id, score: 0, samples: 0, imprint: 0, updated_at: 0 };
    }
    return out;
  }

  upsertMasteryNode(
    profileKey: string,
    nodeId: MasteryNodeId,
    score: number,
    samples: number,
    imprint: number,
    updatedAt: number = Date.now(),
  ): void {
    const clampedScore = Math.max(0, Math.min(1, score));
    const clampedImprint = Math.max(0, Math.min(0.65, imprint));
    this.db
      .prepare(
        `INSERT INTO player_mastery (profile_key, node_id, score, samples, imprint, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(profile_key, node_id) DO UPDATE SET
           score = excluded.score,
           samples = excluded.samples,
           imprint = excluded.imprint,
           updated_at = excluded.updated_at`,
      )
      .run(profileKey, nodeId, clampedScore, samples, clampedImprint, updatedAt);
  }

  /**
   * Run failure resets volatile round-level mastery back down to the persistent House Memory imprint,
   * folding 25% of the peak mastery score into the imprint so future runs remember playstyle habits.
   */
  resetRunPreserveImprint(profileKey: string, nowMs: number = Date.now()): void {
    const graph = this.getMasteryGraph(profileKey);
    const tx = this.db.transaction(() => {
      for (const id of MASTERY_NODES) {
        const row = graph[id];
        const nextImprint = Math.min(0.65, Math.max(row.imprint, row.imprint * 0.75 + row.score * 0.25));
        this.upsertMasteryNode(profileKey, id, nextImprint, 0, nextImprint, nowMs);
      }
    });
    tx();
  }

  addHouseMemory(
    sessionId: string,
    profileKey: string,
    roundNumber: number,
    dossierText: string,
    embedding: readonly number[],
    tags: readonly string[],
    outcome: string,
    createdAt: number = Date.now(),
    embeddingModel = 'trigram-64',
  ): void {
    this.db
      .prepare(
        `INSERT INTO house_memory (session_id, profile_key, round_number, dossier_text, embedding_json, embedding_model, embedding_dim, tags_json, outcome, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        sessionId,
        profileKey,
        roundNumber,
        dossierText,
        JSON.stringify(embedding),
        embeddingModel,
        embedding.length,
        JSON.stringify(tags),
        outcome,
        createdAt,
      );
  }

  updateLatestMemoryOutcome(profileKey: string, outcome: string, sessionId?: string): void {
    if (sessionId) {
      this.db
        .prepare(
          `UPDATE house_memory SET outcome = ?
           WHERE id = (SELECT id FROM house_memory WHERE profile_key = ? AND session_id = ? AND outcome = 'pending' ORDER BY id DESC LIMIT 1)`,
        )
        .run(outcome, profileKey, sessionId);
      return;
    }
    this.db
      .prepare(
        `UPDATE house_memory SET outcome = ?
         WHERE id = (SELECT id FROM house_memory WHERE profile_key = ? AND outcome = 'pending' ORDER BY id DESC LIMIT 1)`,
      )
      .run(outcome, profileKey);
  }

  retrieveSimilarMemories(
    profileKey: string,
    queryEmbedding: readonly number[],
    limit = 3,
    embeddingModel = 'trigram-64',
  ): MemoryRow[] {
    const rows = this.db
      .prepare(
        `SELECT id, session_id, profile_key, round_number, dossier_text, embedding_json, embedding_model, embedding_dim, tags_json, outcome, created_at
         FROM house_memory
         WHERE profile_key = ? AND embedding_model = ? AND embedding_dim = ?
         ORDER BY id DESC LIMIT 128`,
      )
      .all(profileKey, embeddingModel, queryEmbedding.length) as Array<{
      id: number;
      session_id: string;
      profile_key: string;
      round_number: number;
      dossier_text: string;
      embedding_json: string;
      embedding_model: string;
      embedding_dim: number;
      tags_json: string;
      outcome: string;
      created_at: number;
    }>;
    return rows
      .map((r) => {
        const embedding = JSON.parse(r.embedding_json) as number[];
        return {
          id: r.id,
          session_id: r.session_id,
          profile_key: r.profile_key,
          round_number: r.round_number,
          dossier_text: r.dossier_text,
          embedding,
          tags: JSON.parse(r.tags_json) as string[],
          outcome: r.outcome,
          created_at: r.created_at,
          similarity: cosineSimilarity(queryEmbedding, embedding),
        };
      })
      .sort((a, b) => (b.similarity ?? 0) - (a.similarity ?? 0))
      .slice(0, Math.max(0, limit));
  }

  unlockGrimoireEntry(
    profileKey: string,
    entry: {
      mutation_key: string;
      node_id: string;
      summary: string;
      discoverable_tell: string;
      counter_play: string;
      grimoire_hint: string;
    },
    unlockedAt: number = Date.now(),
  ): void {
    this.db
      .prepare(
        `INSERT INTO grimoire_entries (profile_key, mutation_key, node_id, summary, discoverable_tell, counter_play, grimoire_hint, survived_count, unlocked_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)
         ON CONFLICT(profile_key, mutation_key) DO UPDATE SET
           survived_count = grimoire_entries.survived_count + 1,
           unlocked_at = excluded.unlocked_at`,
      )
      .run(
        profileKey,
        entry.mutation_key,
        entry.node_id,
        entry.summary,
        entry.discoverable_tell,
        entry.counter_play,
        entry.grimoire_hint,
        unlockedAt,
      );
  }

  getGrimoireEntries(profileKey: string): GrimoireEntryRow[] {
    return this.db
      .prepare(
        'SELECT mutation_key, node_id, summary, discoverable_tell, counter_play, grimoire_hint, survived_count, unlocked_at FROM grimoire_entries WHERE profile_key = ? ORDER BY unlocked_at DESC',
      )
      .all(profileKey) as GrimoireEntryRow[];
  }

  close(): void {
    this.db.close();
  }
}
