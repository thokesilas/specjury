import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { buildReviewSummary } from '../core/summary';
import type { ReviewResult, ReviewSummary, SavedReview } from '../core/types';

export interface CreateReviewRecord {
  id: string;
  createdAt: string;
  baseName: string;
  headName: string;
  result: ReviewResult;
}

export interface ReviewStore {
  createReview(record: CreateReviewRecord): SavedReview;
  listReviews(limit: number): ReviewSummary[];
  getReview(id: string): SavedReview | null;
  deleteReview(id: string): boolean;
  ping(): boolean;
  close(): void;
}

const MIGRATIONS: Array<{ version: number; name: string; sql: string }> = [
  {
    version: 1,
    name: 'create_reviews',
    sql: `
      CREATE TABLE reviews (
        id TEXT PRIMARY KEY,
        created_at TEXT NOT NULL,
        base_name TEXT NOT NULL,
        head_name TEXT NOT NULL,
        title TEXT NOT NULL,
        verdict TEXT NOT NULL CHECK (verdict IN ('major', 'minor', 'patch', 'none')),
        verdict_label TEXT NOT NULL,
        suggested_version TEXT,
        proposed_version TEXT NOT NULL,
        counts_total INTEGER NOT NULL,
        counts_breaking INTEGER NOT NULL,
        counts_risky INTEGER NOT NULL,
        counts_compatible INTEGER NOT NULL,
        counts_docs INTEGER NOT NULL,
        result_json TEXT NOT NULL
      );
      CREATE INDEX idx_reviews_created_at ON reviews (created_at DESC, id DESC);
    `,
  },
];

const SUMMARY_COLUMNS =
  'id, created_at, base_name, head_name, title, verdict, verdict_label, suggested_version, proposed_version, counts_total, counts_breaking, counts_risky, counts_compatible, counts_docs';

interface ReviewRow {
  id: string;
  created_at: string;
  base_name: string;
  head_name: string;
  title: string;
  verdict: ReviewSummary['verdict'];
  verdict_label: string;
  suggested_version: string | null;
  proposed_version: string;
  counts_total: number;
  counts_breaking: number;
  counts_risky: number;
  counts_compatible: number;
  counts_docs: number;
  result_json?: string;
}

function rowToSummary(row: ReviewRow): ReviewSummary {
  return {
    id: row.id,
    createdAt: row.created_at,
    baseName: row.base_name,
    headName: row.head_name,
    title: row.title,
    verdict: row.verdict,
    verdictLabel: row.verdict_label,
    suggestedVersion: row.suggested_version,
    proposedVersion: row.proposed_version,
    counts: {
      total: row.counts_total,
      breaking: row.counts_breaking,
      risky: row.counts_risky,
      compatible: row.counts_compatible,
      docs: row.counts_docs,
    },
  };
}

function rowToSaved(row: ReviewRow): SavedReview {
  if (typeof row.result_json !== 'string') {
    throw new Error(`Review ${row.id} is missing its result payload.`);
  }
  return {
    ...rowToSummary(row),
    result: JSON.parse(row.result_json) as ReviewResult,
  };
}

export function openDatabase(path: string): ReviewStore {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });

  const db = new DatabaseSync(path);
  db.exec('PRAGMA foreign_keys = ON;');
  if (path !== ':memory:') db.exec('PRAGMA journal_mode = WAL;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );
  `);

  const applied = new Set(
    (db.prepare('SELECT version FROM schema_migrations').all() as Array<{ version: number }>).map(
      (row) => row.version,
    ),
  );

  for (const migration of MIGRATIONS) {
    if (applied.has(migration.version)) continue;
    db.exec('BEGIN IMMEDIATE;');
    try {
      db.exec(migration.sql);
      db.prepare('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)').run(
        migration.version,
        migration.name,
        new Date().toISOString(),
      );
      db.exec('COMMIT;');
    } catch (error) {
      db.exec('ROLLBACK;');
      throw error;
    }
  }

  let closed = false;

  return {
    createReview(record: CreateReviewRecord): SavedReview {
      const summary = buildReviewSummary(
        record.id,
        record.createdAt,
        record.baseName,
        record.headName,
        record.result,
      );
      db.prepare(
        `INSERT INTO reviews (${SUMMARY_COLUMNS}, result_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        summary.id,
        summary.createdAt,
        summary.baseName,
        summary.headName,
        summary.title,
        summary.verdict,
        summary.verdictLabel,
        summary.suggestedVersion,
        summary.proposedVersion,
        summary.counts.total,
        summary.counts.breaking,
        summary.counts.risky,
        summary.counts.compatible,
        summary.counts.docs,
        JSON.stringify(record.result),
      );
      return { ...summary, result: record.result };
    },

    listReviews(limit: number): ReviewSummary[] {
      const rows = db
        .prepare(`SELECT ${SUMMARY_COLUMNS} FROM reviews ORDER BY created_at DESC, id DESC LIMIT ?`)
        .all(limit) as unknown as ReviewRow[];
      return rows.map(rowToSummary);
    },

    getReview(id: string): SavedReview | null {
      const row = db
        .prepare(`SELECT ${SUMMARY_COLUMNS}, result_json FROM reviews WHERE id = ?`)
        .get(id) as unknown as ReviewRow | undefined;
      return row ? rowToSaved(row) : null;
    },

    deleteReview(id: string): boolean {
      const result = db.prepare('DELETE FROM reviews WHERE id = ?').run(id);
      return Number(result.changes) > 0;
    },

    ping(): boolean {
      const row = db.prepare('SELECT 1 AS ok').get() as { ok?: number } | undefined;
      return row?.ok === 1;
    },

    close(): void {
      if (closed) return;
      closed = true;
      db.close();
    },
  };
}
