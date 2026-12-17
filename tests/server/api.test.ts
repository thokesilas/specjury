import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/server/app';
import type { Logger } from '../../src/server/logger';
import {
  cleanPayload,
  createTestContext,
  demoPayload,
  type TestContext,
} from '../helpers/server';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

let ctx: TestContext;

beforeEach(() => {
  ctx = createTestContext();
});

afterEach(() => {
  ctx.cleanup();
});

function expectError(
  response: request.Response,
  status: number,
  code: string,
): { error: { code: string; message: string; issues: Array<{ path: string; message: string }> } } {
  expect(response.status).toBe(status);
  expect(response.body).toMatchObject({ error: { code } });
  expect(typeof response.body.error.message).toBe('string');
  expect(Array.isArray(response.body.error.issues)).toBe(true);
  return response.body as never;
}

describe('GET /api/health', () => {
  it('reports service, version, and database status', async () => {
    const response = await request(ctx.app).get('/api/health');
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ok', service: 'specjury', version: '1.0.0', database: 'ok' });
  });
});

describe('review lifecycle', () => {
  it('creates, lists, reads, reports, and deletes a review', async () => {
    const created = await request(ctx.app).post('/api/reviews').send(demoPayload);
    expect(created.status).toBe(201);
    const review = created.body.review;
    expect(review.id).toMatch(UUID);
    expect(new Date(review.createdAt).toISOString()).toBe(review.createdAt);
    expect(review).toMatchObject({
      baseName: 'ledgerline-1.4.2.yaml',
      headName: 'ledgerline-1.5.0.yaml',
      title: 'Ledgerline API',
      verdict: 'major',
      verdictLabel: 'Major release required',
      suggestedVersion: '2.0.0',
      proposedVersion: '1.5.0',
      counts: { total: 29, breaking: 12, risky: 4, compatible: 10, docs: 3 },
    });
    expect(review.result.verdict.level).toBe('major');
    expect(review.result.findings).toHaveLength(29);

    const second = await request(ctx.app).post('/api/reviews').send(cleanPayload());
    expect(second.status).toBe(201);
    expect(second.body.review).toMatchObject({
      verdict: 'none',
      verdictLabel: 'No contract changes',
      suggestedVersion: null,
      counts: { total: 0, breaking: 0, risky: 0, compatible: 0, docs: 0 },
    });

    const list = await request(ctx.app).get('/api/reviews');
    expect(list.status).toBe(200);
    expect(list.body.reviews).toHaveLength(2);
    expect(list.body.reviews.map((item: { id: string }) => item.id)).toEqual(
      expect.arrayContaining([review.id, second.body.review.id]),
    );
    expect(list.body.reviews[0]).not.toHaveProperty('result');
    expect(Object.keys(list.body.reviews[0]).sort()).toEqual(
      [
        'baseName',
        'counts',
        'createdAt',
        'headName',
        'id',
        'proposedVersion',
        'suggestedVersion',
        'title',
        'verdict',
        'verdictLabel',
      ].sort(),
    );

    const detail = await request(ctx.app).get(`/api/reviews/${review.id}`);
    expect(detail.status).toBe(200);
    expect(detail.body.review).toEqual(review);

    const markdown = await request(ctx.app).get(`/api/reviews/${review.id}/report?format=markdown`);
    expect(markdown.status).toBe(200);
    expect(markdown.headers['content-type']).toContain('text/markdown');
    expect(markdown.headers['content-disposition']).toBe(
      'attachment; filename="specjury-ledgerline-1.4.2.yaml-to-ledgerline-1.5.0.yaml.md"',
    );
    expect(markdown.text).toContain('# SpecJury review — Ledgerline API');
    expect(markdown.text).toContain('## Breaking changes (12)');

    const json = await request(ctx.app).get(`/api/reviews/${review.id}/report?format=json`);
    expect(json.status).toBe(200);
    expect(json.headers['content-type']).toContain('application/json');
    expect(json.headers['content-disposition']).toBe(
      'attachment; filename="specjury-ledgerline-1.4.2.yaml-to-ledgerline-1.5.0.yaml.json"',
    );
    expect(json.body).toEqual(review.result);

    const defaultReport = await request(ctx.app).get(`/api/reviews/${review.id}/report`);
    expect(defaultReport.status).toBe(200);
    expect(defaultReport.headers['content-type']).toContain('text/markdown');

    const removed = await request(ctx.app).delete(`/api/reviews/${review.id}`);
    expect(removed.status).toBe(204);
    expect(removed.text).toBe('');

    await request(ctx.app).get(`/api/reviews/${review.id}`).expect(404);
    await request(ctx.app).delete(`/api/reviews/${review.id}`).expect(404);
    const remaining = await request(ctx.app).get('/api/reviews');
    expect(remaining.body.reviews.map((item: { id: string }) => item.id)).toEqual([second.body.review.id]);
  });

  it('validates the limit query parameter', async () => {
    const ok = await request(ctx.app).get('/api/reviews?limit=1');
    expect(ok.status).toBe(200);
    for (const bad of ['0', '101', 'abc', '1.5', '-2']) {
      const response = await request(ctx.app).get(`/api/reviews?limit=${bad}`);
      const body = expectError(response, 400, 'VALIDATION_ERROR');
      expect(body.error.issues[0]?.path).toBe('limit');
    }
  });

  it('returns JSON 404s for unknown reviews, malformed ids, and unknown API routes', async () => {
    for (const path of [
      '/api/reviews/00000000-0000-4000-8000-000000000000',
      '/api/reviews/not-a-uuid',
      '/api/reviews/..%2F..%2Fetc%2Fpasswd',
      '/api/reviews/not-a-uuid/report',
    ]) {
      const response = await request(ctx.app).get(path);
      expectError(response, 404, 'NOT_FOUND');
    }
    const unknown = await request(ctx.app).get('/api/unknown/route');
    expectError(unknown, 404, 'NOT_FOUND');
    const badDelete = await request(ctx.app).delete('/api/reviews/not-a-uuid');
    expectError(badDelete, 404, 'NOT_FOUND');
  });

  it('sanitizes hostile file names in report downloads', async () => {
    const created = await request(ctx.app)
      .post('/api/reviews')
      .send({
        base: { name: 'evil"; filename="x.sh', content: demoPayload.base.content },
        head: { name: 'head/with\\slash.json', content: demoPayload.head.content },
      });
    expect(created.status).toBe(201);
    const response = await request(ctx.app).get(`/api/reviews/${created.body.review.id}/report`);
    expect(response.status).toBe(200);
    expect(response.headers['content-disposition']).toMatch(
      /^attachment; filename="specjury-[a-z0-9.-]+-to-[a-z0-9.-]+\.md"$/,
    );
    expect(response.headers['content-disposition']).not.toContain('filename="x.sh');
  });
});

describe('request validation', () => {
  it('returns field-level issues for missing or malformed fields', async () => {
    const missing = await request(ctx.app).post('/api/reviews').send({ base: demoPayload.base });
    const body = expectError(missing, 400, 'VALIDATION_ERROR');
    expect(body.error.issues.map((issue) => issue.path)).toContain('head');

    const blankName = await request(ctx.app)
      .post('/api/reviews')
      .send({ base: { name: '   ', content: 'x' }, head: demoPayload.head });
    const blankBody = expectError(blankName, 400, 'VALIDATION_ERROR');
    expect(blankBody.error.issues.map((issue) => issue.path)).toContain('base.name');

    const unknownField = await request(ctx.app)
      .post('/api/reviews')
      .send({ ...demoPayload, surprise: true });
    const unknownBody = expectError(unknownField, 400, 'VALIDATION_ERROR');
    expect(unknownBody.error.issues[0]?.path).toBe('');

    const controlName = await request(ctx.app)
      .post('/api/reviews')
      .send({ base: { name: 'bad\nname.yaml', content: demoPayload.base.content }, head: demoPayload.head });
    const controlBody = expectError(controlName, 400, 'VALIDATION_ERROR');
    expect(controlBody.error.issues.map((issue) => issue.path)).toContain('base.name');
    expect((await request(ctx.app).get('/api/reviews')).body.reviews).toHaveLength(0);
  });

  it('maps spec parser failures to the offending side with line details', async () => {
    const invalidYaml = await request(ctx.app)
      .post('/api/reviews')
      .send({ base: demoPayload.base, head: { name: 'broken.yaml', content: 'openapi: 3.0.3\ninfo: [oops\n' } });
    const body = expectError(invalidYaml, 400, 'INVALID_SPEC');
    expect(body.error.issues).toHaveLength(1);
    expect(body.error.issues[0]).toMatchObject({ path: 'head.content' });
    expect(body.error.issues[0]?.message).toMatch(/line \d+/i);

    const swagger = await request(ctx.app)
      .post('/api/reviews')
      .send({ base: { name: 'old.yaml', content: 'swagger: "2.0"\ninfo: { title: Old, version: 1 }\npaths: {}' }, head: demoPayload.head });
    const swaggerBody = expectError(swagger, 400, 'INVALID_SPEC');
    expect(swaggerBody.error.issues[0]?.message).toMatch(/Swagger 2\.0/i);

    const both = await request(ctx.app)
      .post('/api/reviews')
      .send({ base: { name: 'empty.yaml', content: '   ' }, head: { name: 'empty2.yaml', content: '' } });
    const bothBody = expectError(both, 400, 'INVALID_SPEC');
    expect(bothBody.error.issues.map((issue) => issue.path)).toEqual(['base.content', 'head.content']);
  });

  it('rejects specs over the configured byte limit', async () => {
    const small = createTestContext({ maxSpecBytes: 2000 });
    try {
      const response = await request(small.app)
        .post('/api/reviews')
        .send({ base: { name: 'big.yaml', content: 'a'.repeat(2500) }, head: demoPayload.head });
      const body = expectError(response, 400, 'VALIDATION_ERROR');
      expect(body.error.issues[0]?.path).toBe('base.content');
      expect(body.error.issues[0]?.message).toMatch(/2,?000|2\.0 KB|limit/i);
    } finally {
      small.cleanup();
    }
  });

  it('returns 413 for bodies that exceed the parser limit', async () => {
    const limited = createTestContext({ maxSpecBytes: 1024 });
    try {
      const response = await request(limited.app)
        .post('/api/reviews')
        .send({ base: { name: 'huge.yaml', content: 'x'.repeat(200_000) }, head: demoPayload.head });
      expectError(response, 413, 'PAYLOAD_TOO_LARGE');
    } finally {
      limited.cleanup();
    }
  });

  it('returns a JSON 400 for malformed JSON bodies', async () => {
    const response = await request(ctx.app)
      .post('/api/reviews')
      .set('Content-Type', 'application/json')
      .send('{"base": ');
    expectError(response, 400, 'INVALID_JSON');
  });

  it('rejects unsupported report formats', async () => {
    const created = await request(ctx.app).post('/api/reviews').send(cleanPayload());
    const response = await request(ctx.app).get(`/api/reviews/${created.body.review.id}/report?format=html`);
    const body = expectError(response, 400, 'VALIDATION_ERROR');
    expect(body.error.issues[0]?.path).toBe('format');
  });
});

describe('security controls', () => {
  it('sets protective headers and a production CSP without exposing Express', async () => {
    const production = createTestContext({ isProduction: true });
    try {
      const response = await request(production.app).get('/api/health');
      expect(response.headers['x-powered-by']).toBeUndefined();
      expect(response.headers['x-content-type-options']).toBe('nosniff');
      expect(response.headers['x-frame-options']).toBe('DENY');
      expect(response.headers['referrer-policy']).toBe('no-referrer');
      expect(response.headers['cross-origin-opener-policy']).toBe('same-origin');
      expect(response.headers['content-security-policy']).toContain("default-src 'self'");
      expect(response.headers['content-security-policy']).toContain("script-src 'self'");
      expect(response.headers['content-security-policy']).toContain("font-src 'self' data:");
      expect(response.headers['content-security-policy']).toContain("frame-ancestors 'none'");
    } finally {
      production.cleanup();
    }
    const devResponse = await request(ctx.app).get('/api/health');
    expect(devResponse.headers['x-content-type-options']).toBe('nosniff');
    expect(devResponse.headers['content-security-policy']).toBeUndefined();
  });

  it('blocks cross-origin mutations but allows same-origin writes', async () => {
    const blocked = await request(ctx.app)
      .post('/api/reviews')
      .set('Origin', 'https://evil.example')
      .send(cleanPayload());
    expectError(blocked, 403, 'CROSS_ORIGIN_BLOCKED');

    const allowed = await request(ctx.app)
      .post('/api/reviews')
      .set('Host', 'localhost:8787')
      .set('Origin', 'http://localhost:8787')
      .send(cleanPayload());
    expect(allowed.status).toBe(201);

    const created = await request(ctx.app).post('/api/reviews').send(cleanPayload());
    const blockedDelete = await request(ctx.app)
      .delete(`/api/reviews/${created.body.review.id}`)
      .set('Origin', 'https://evil.example');
    expectError(blockedDelete, 403, 'CROSS_ORIGIN_BLOCKED');
    // The blocked delete must not have removed anything.
    expect((await request(ctx.app).get(`/api/reviews/${created.body.review.id}`)).status).toBe(200);
  });

  it('rate limits writes while leaving reads available', async () => {
    const limited = createTestContext({ writeRateLimit: 2 });
    try {
      await request(limited.app).post('/api/reviews').send(cleanPayload()).expect(201);
      await request(limited.app).post('/api/reviews').send(cleanPayload()).expect(201);
      const blocked = await request(limited.app).post('/api/reviews').send(cleanPayload());
      expectError(blocked, 429, 'RATE_LIMITED');
      expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
      const list = await request(limited.app).get('/api/reviews');
      expect(list.status).toBe(200);
      expect(list.body.reviews).toHaveLength(2);
    } finally {
      limited.cleanup();
    }
  });

  it('never logs spec content or response bodies', async () => {
    const lines: string[] = [];
    const logger: Logger = {
      info: (message, fields) => lines.push(JSON.stringify({ message, ...fields })),
      warn: (message, fields) => lines.push(JSON.stringify({ message, ...fields })),
      error: (message, fields) => lines.push(JSON.stringify({ message, ...fields })),
    };
    const logged = createTestContext({}, logger);
    try {
      const secretPayload = {
        base: {
          name: 'secret-base.yaml',
          content: demoPayload.base.content.replace(
            'Invoicing and payments API for growing finance teams.',
            'TOP_SECRET_VALUE_123',
          ),
        },
        head: demoPayload.head,
      };
      const response = await request(logged.app).post('/api/reviews').send(secretPayload);
      expect(response.status).toBe(201);
      const output = lines.join('\n');
      expect(output).not.toContain('TOP_SECRET_VALUE_123');
      expect(output).not.toContain('Ledgerline API');
      expect(output).toContain('/api/reviews');
      expect(output).toContain('"status":201');
    } finally {
      logged.cleanup();
    }
  });
});

describe('static web serving', () => {
  it('serves built assets and SPA fallbacks while keeping API 404s as JSON', async () => {
    const webDir = mkdtempSync(join(tmpdir(), 'specjury-web-'));
    mkdirSync(join(webDir, 'assets'));
    writeFileSync(join(webDir, 'index.html'), '<!doctype html><title>SpecJury</title><div id="root"></div>');
    writeFileSync(join(webDir, 'assets', 'app.js'), 'console.log("specjury");');
    const staticCtx = createTestContext({ webDir, isProduction: true });
    try {
      const home = await request(staticCtx.app).get('/');
      expect(home.status).toBe(200);
      expect(home.text).toContain('<div id="root"></div>');
      expect(home.headers['content-security-policy']).toContain("default-src 'self'");
      expect(home.headers['cache-control']).toBe('no-cache');

      const spa = await request(staticCtx.app).get('/reviews/some-id');
      expect(spa.status).toBe(200);
      expect(spa.text).toContain('<div id="root"></div>');

      const asset = await request(staticCtx.app).get('/assets/app.js');
      expect(asset.status).toBe(200);
      expect(asset.text).toContain('specjury');
      expect(asset.headers['cache-control']).toContain('immutable');

      const missingAsset = await request(staticCtx.app).get('/assets/missing.js');
      expectError(missingAsset, 404, 'NOT_FOUND');
      expect(missingAsset.text).not.toContain('<div id="root"></div>');

      const apiMissing = await request(staticCtx.app).get('/api/nope');
      expectError(apiMissing, 404, 'NOT_FOUND');
      expect(apiMissing.headers['content-type']).toContain('application/json');
    } finally {
      staticCtx.cleanup();
      rmSync(webDir, { recursive: true, force: true });
    }
  });
});

// Keep createApp import exercised for direct construction in tests.
describe('createApp wiring', () => {
  it('creates an express app', () => {
    expect(typeof createApp).toBe('function');
  });
});
