import { describe, expect, it } from 'vitest';
import { parseSpec } from '../../src/core/parse';
import { compareSpecs } from '../../src/core/diff';
import { makeSpec, makeSpecWithPath } from '../helpers/specs';
import { expectSingleFinding, reviewDocs } from '../helpers/review';

const okOperation = () => ({ responses: { '200': { description: 'OK' } } });

function review(base: Record<string, unknown>, head: Record<string, unknown>) {
  return compareSpecs(parseSpec(JSON.stringify(base)), parseSpec(JSON.stringify(head)));
}

describe('metadata changes', () => {
  it('returns a none verdict with no changes for identical specs', () => {
    const spec = makeSpecWithPath('/invoices', 'get', okOperation());
    const result = reviewDocs(spec, structuredClone(spec));
    expect(result.findings).toEqual([]);
    expect(result.counts).toEqual({ total: 0, breaking: 0, risky: 0, compatible: 0, docs: 0 });
    expect(result.verdict).toMatchObject({
      level: 'none',
      suggestedVersion: null,
      baseVersion: '1.0.0',
      proposedVersion: '1.0.0',
      reviewRequired: false,
    });
    expect(result.changes).toEqual({ operationsAdded: [], operationsRemoved: [], operationsChanged: 0 });
  });

  it('flags an OpenAPI dialect change as risky', () => {
    const result = review(
      makeSpec({ openapi: '3.0.3' }),
      makeSpec({ openapi: '3.1.0' }),
    );
    expectSingleFinding(result, { ruleId: 'spec.openapi.changed', impact: 'risky' });
    expect(result.verdict.level).toBe('patch');
  });

  it('flags title changes and info details as docs', () => {
    const base = makeSpec({ title: 'Invoices API' });
    const head = makeSpec({ title: 'Billing API', extra: {} });
    (head.info as Record<string, unknown>).description = 'New description';
    (head.info as Record<string, unknown>).contact = { name: 'API team' };
    const result = reviewDocs(base, head);
    expectSingleFinding(result, { ruleId: 'spec.info.title.changed', impact: 'docs' });
    expectSingleFinding(result, { ruleId: 'spec.info.details.changed', impact: 'docs' });
    expect(result.verdict.level).toBe('patch');
  });

  it('records info.version changes as docs and suggests the bump on the base version', () => {
    const result = reviewDocs(makeSpec({ version: '1.4.2' }), makeSpec({ version: '1.4.3' }));
    const finding = expectSingleFinding(result, { ruleId: 'spec.info.version.changed', impact: 'docs' });
    expect(finding.before).toBe('1.4.2');
    expect(finding.after).toBe('1.4.3');
    expect(result.verdict.level).toBe('patch');
    expect(result.verdict.proposedVersion).toBe('1.4.3');
    expect(result.verdict.suggestedVersion).toBe('1.4.3');
  });

  it('returns null suggested version for a non-SemVer base version', () => {
    const result = reviewDocs(
      makeSpecWithPath('/a', 'get', okOperation(), { version: '2026-01' }),
      makeSpec({ version: '2026-01' }),
    );
    expect(result.verdict.level).toBe('major');
    expect(result.verdict.suggestedVersion).toBeNull();
  });

  it('flags tag and externalDocs metadata edits as docs', () => {
    const base = makeSpec({ extra: { tags: [{ name: 'billing' }], externalDocs: { url: 'https://docs.example.com' } } });
    const head = makeSpec({
      extra: {
        tags: [{ name: 'billing' }, { name: 'payments' }],
        externalDocs: { url: 'https://docs.example.com/v2' },
      },
    });
    const result = reviewDocs(base, head);
    expectSingleFinding(result, { ruleId: 'spec.tags.changed', impact: 'docs' });
    expectSingleFinding(result, { ruleId: 'spec.externalDocs.changed', impact: 'docs' });
  });
});

describe('server changes', () => {
  it('flags removed and changed-default servers as risky and added servers as compatible', () => {
    const base = makeSpec({ servers: [{ url: 'https://api.example.com/v1' }] });
    const added = makeSpec({
      servers: [{ url: 'https://api.example.com/v1' }, { url: 'https://sandbox.example.com/v1' }],
    });
    expectSingleFinding(reviewDocs(base, added), { ruleId: 'server.added', impact: 'compatible' });

    const removed = reviewDocs(added, base);
    expectSingleFinding(removed, { ruleId: 'server.removed', impact: 'risky' });

    const changed = makeSpec({ servers: [{ url: 'https://api.example.com/v2' }] });
    const changedResult = reviewDocs(base, changed);
    expectSingleFinding(changedResult, { ruleId: 'server.removed', impact: 'risky' });
    expectSingleFinding(changedResult, { ruleId: 'server.added', impact: 'compatible' });
    expectSingleFinding(changedResult, { ruleId: 'server.default.changed', impact: 'risky' });
    expect(changedResult.verdict.level).toBe('minor');
  });

  it('flags a reordered server list as a risky default change', () => {
    const a = { url: 'https://a.example.com' };
    const b = { url: 'https://b.example.com' };
    const result = reviewDocs(makeSpec({ servers: [a, b] }), makeSpec({ servers: [b, a] }));
    const finding = expectSingleFinding(result, { ruleId: 'server.default.changed', impact: 'risky' });
    expect(finding.before).toContain('a.example.com');
    expect(finding.after).toContain('b.example.com');
  });

  it('reports server variable changes as risky and description changes as docs', () => {
    const make = (versionDefault: string, description?: string) =>
      makeSpec({
        servers: [
          {
            url: 'https://{region}.api.example.com/{version}',
            ...(description ? { description } : {}),
            variables: {
              region: { default: 'eu', enum: ['eu', 'us'] },
              version: { default: versionDefault },
            },
          },
        ],
      });
    expectSingleFinding(reviewDocs(make('v1'), make('v2')), {
      ruleId: 'server.variables.changed',
      impact: 'risky',
    });
    expectSingleFinding(reviewDocs(make('v1'), make('v1', 'Production')), {
      ruleId: 'server.docs.changed',
      impact: 'docs',
    });
  });
});

describe('verdict precedence', () => {
  it('breaking plus compatible yields major', () => {
    const base = makeSpec({ paths: { '/a': { get: okOperation() }, '/b': { get: okOperation() } } });
    const head = makeSpec({ paths: { '/a': { get: okOperation() }, '/c': { get: okOperation() } } });
    const result = reviewDocs(base, head);
    expect(result.counts.breaking).toBeGreaterThan(0);
    expect(result.counts.compatible).toBeGreaterThan(0);
    expect(result.verdict.level).toBe('major');
    expect(result.verdict.reviewRequired).toBe(true);
  });

  it('compatible plus risky yields minor, with risky still requiring review', () => {
    const base = makeSpecWithPath('/a', 'get', okOperation());
    const head = makeSpec({
      paths: {
        '/a': {
          get: {
            responses: {
              '200': { description: 'OK' },
              '409': { description: 'Conflict' },
            },
          },
        },
        '/b': { get: okOperation() },
      },
    });
    const result = reviewDocs(base, head);
    expect(result.counts).toMatchObject({ breaking: 0, risky: 1, compatible: 1 });
    expect(result.verdict.level).toBe('minor');
    expect(result.verdict.reviewRequired).toBe(true);
  });

  it('risky-only yields patch and requires review', () => {
    const base = makeSpecWithPath('/a', 'get', okOperation());
    const head = makeSpecWithPath('/a', 'get', {
      responses: { '200': { description: 'OK' }, '429': { description: 'Too many requests' } },
    });
    const result = reviewDocs(base, head);
    expect(result.verdict.level).toBe('patch');
    expect(result.verdict.reviewRequired).toBe(true);
    expect(result.verdict.suggestedVersion).toBe('1.0.1');
  });

  it('docs-only yields patch and does not require review', () => {
    const result = reviewDocs(
      makeSpecWithPath('/a', 'get', okOperation()),
      makeSpecWithPath('/a', 'get', { ...okOperation(), summary: 'Updated summary' }),
    );
    expect(result.verdict.level).toBe('patch');
    expect(result.verdict.reviewRequired).toBe(false);
  });
});

describe('determinism', () => {
  it('produces identical sorted findings and IDs regardless of path insertion order', () => {
    const pathA = { get: okOperation() };
    const pathB = { post: { responses: { '200': { description: 'OK' }, '409': { description: 'Conflict' } } } };
    const pathC = { delete: okOperation() };
    const pathM = { get: okOperation() };
    const baseA = makeSpec({ paths: { '/z': pathC, '/a': pathA, '/m': pathM } });
    const baseB = makeSpec({ paths: { '/m': pathM, '/a': pathA, '/z': pathC } });
    const head = makeSpec({ paths: { '/z': pathC, '/a': { get: okOperation(), put: okOperation() }, '/b': pathB } });

    const first = reviewDocs(baseA, head);
    const second = reviewDocs(baseB, structuredClone(head));
    expect(first.findings).toEqual(second.findings);
    expect(first.findings.map((finding) => finding.id)).toEqual(
      first.findings.map((_, index) => `F-${String(index + 1).padStart(3, '0')}`),
    );
    expect(first.findings.map((finding) => finding.ruleId)).toEqual([
      'operation.removed',
      'operation.added',
      'operation.added',
    ]);
    expect(first.findings.map((finding) => finding.operation)).toEqual(['GET /m', 'POST /b', 'PUT /a']);
  });
});
