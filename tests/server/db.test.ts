import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { compareSpecs } from '../../src/core/diff';
import { DEMO_BASE_SPEC, DEMO_HEAD_SPEC } from '../../src/core/demo';
import { parseSpec } from '../../src/core/parse';
import { openDatabase, type ReviewStore } from '../../src/server/db';

const tempDirs: string[] = [];

function tempDbPath(): string {
  const dir = mkdtempSync(join(tmpdir(), 'specjury-db-'));
  tempDirs.push(dir);
  return join(dir, 'nested', 'specjury.db');
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const demoResult = compareSpecs(parseSpec(DEMO_BASE_SPEC), parseSpec(DEMO_HEAD_SPEC));
const cleanBase = parseSpec(
  JSON.stringify({
    openapi: '3.0.3',
    info: { title: 'Clean API', version: '2.1.0' },
    paths: {},
  }),
);
const cleanResult = compareSpecs(cleanBase, cleanBase);

describe('SQLite review store', () => {
  it('persists reviews across reopen and creates parent directories', () => {
    const dbPath = tempDbPath();
    const first: ReviewStore = openDatabase(dbPath);
    expect(first.ping()).toBe(true);
    const created = first.createReview({
      id: '11111111-1111-4111-8111-111111111111',
      createdAt: '2026-12-17T10:00:00.000Z',
      baseName: 'ledgerline-1.4.2.yaml',
      headName: 'ledgerline-1.5.0.yaml',
      result: demoResult,
    });
    expect(created).toMatchObject({
      id: '11111111-1111-4111-8111-111111111111',
      baseName: 'ledgerline-1.4.2.yaml',
      headName: 'ledgerline-1.5.0.yaml',
      title: 'Ledgerline API',
      verdict: 'major',
      verdictLabel: 'Major release required',
      suggestedVersion: '2.0.0',
      proposedVersion: '1.5.0',
      counts: { total: 29, breaking: 12, risky: 4, compatible: 10, docs: 3 },
      result: demoResult,
    });
    first.close();

    const reopened = openDatabase(dbPath);
    expect(reopened.getReview('11111111-1111-4111-8111-111111111111')).toEqual(created);
    expect(reopened.listReviews(50)).toEqual([
      {
        id: '11111111-1111-4111-8111-111111111111',
        createdAt: '2026-12-17T10:00:00.000Z',
        baseName: 'ledgerline-1.4.2.yaml',
        headName: 'ledgerline-1.5.0.yaml',
        title: 'Ledgerline API',
        verdict: 'major',
        verdictLabel: 'Major release required',
        suggestedVersion: '2.0.0',
        proposedVersion: '1.5.0',
        counts: { total: 29, breaking: 12, risky: 4, compatible: 10, docs: 3 },
      },
    ]);
    reopened.close();
  });

  it('lists newest first and respects the limit', () => {
    const store = openDatabase(tempDbPath());
    store.createReview({ id: 'a', createdAt: '2026-12-15T09:00:00.000Z', baseName: 'a.yaml', headName: 'b.yaml', result: cleanResult });
    store.createReview({ id: 'b', createdAt: '2026-12-17T09:00:00.000Z', baseName: 'c.yaml', headName: 'd.yaml', result: demoResult });
    store.createReview({ id: 'c', createdAt: '2026-12-16T09:00:00.000Z', baseName: 'e.yaml', headName: 'f.yaml', result: cleanResult });

    expect(store.listReviews(10).map((review) => review.id)).toEqual(['b', 'c', 'a']);
    expect(store.listReviews(2).map((review) => review.id)).toEqual(['b', 'c']);
    expect(store.listReviews(1)[0]).toMatchObject({ id: 'b', verdict: 'major' });
    store.close();
  });

  it('deletes existing reviews and reports misses', () => {
    const store = openDatabase(tempDbPath());
    store.createReview({ id: '1', createdAt: '2026-12-17T09:00:00.000Z', baseName: 'a', headName: 'b', result: cleanResult });
    expect(store.deleteReview('missing')).toBe(false);
    expect(store.deleteReview('1')).toBe(true);
    expect(store.deleteReview('1')).toBe(false);
    expect(store.getReview('1')).toBeNull();
    expect(store.listReviews(50)).toEqual([]);
    store.close();
  });

  it('treats SQL metacharacters in ids as plain data', () => {
    const store = openDatabase(tempDbPath());
    store.createReview({ id: 'safe', createdAt: '2026-12-17T09:00:00.000Z', baseName: 'a', headName: 'b', result: cleanResult });
    expect(store.getReview("x' OR '1'='1")).toBeNull();
    expect(store.deleteReview("'; DROP TABLE reviews; --")).toBe(false);
    expect(store.getReview('safe')).not.toBeNull();
    store.close();
  });
});
