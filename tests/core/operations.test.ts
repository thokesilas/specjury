import { describe, expect, it } from 'vitest';
import { makeSpec, makeSpecWithPath } from '../helpers/specs';
import {
  expectSingleFinding,
  findingsFor,
  jsonResponse,
  responseOperation,
  reviewDocs,
  reviewOperation,
} from '../helpers/review';

const okResponse = () => ({
  '200': { description: 'OK', content: { 'application/json': { schema: { type: 'string' } } } },
});

const okOperation = (extra: Record<string, unknown> = {}) => ({
  responses: okResponse(),
  ...extra,
});

const queryParam = (name: string, schema: unknown, required = false, extra: Record<string, unknown> = {}) => ({
  name,
  in: 'query',
  required,
  schema,
  ...extra,
});

describe('operation-level changes', () => {
  it('flags removed operations as breaking and added operations as compatible', () => {
    const base = makeSpec({
      paths: {
        '/a': { get: okOperation() },
        '/b': { get: okOperation() },
      },
    });
    const head = makeSpec({
      paths: {
        '/a': { get: okOperation() },
        '/c': { post: okOperation() },
      },
    });
    const result = reviewDocs(base, head);
    const removed = expectSingleFinding(result, { ruleId: 'operation.removed', impact: 'breaking' });
    expect(removed.operation).toBe('GET /b');
    const added = expectSingleFinding(result, { ruleId: 'operation.added', impact: 'compatible' });
    expect(added.operation).toBe('POST /c');
    expect(result.changes).toEqual({
      operationsAdded: ['POST /c'],
      operationsRemoved: ['GET /b'],
      operationsChanged: 0,
    });
    expect(result.verdict.level).toBe('major');
    expect(result.counts).toMatchObject({ total: 2, breaking: 1, compatible: 1 });
  });

  it('gives a compatible operation addition a minor verdict', () => {
    const base = makeSpec({ paths: { '/a': { get: okOperation() } } });
    const head = makeSpec({
      paths: { '/a': { get: okOperation() }, '/b': { get: okOperation() } },
    });
    const result = reviewDocs(base, head);
    expect(result.findings.map((finding) => finding.ruleId)).toEqual(['operation.added']);
    expect(result.verdict.level).toBe('minor');
    expect(result.verdict.suggestedVersion).toBe('1.1.0');
    expect(result.verdict.baseVersion).toBe('1.0.0');
    expect(result.verdict.proposedVersion).toBe('1.0.0');
  });

  it('flags operationId changes as risky', () => {
    const base = makeSpecWithPath('/invoices', 'get', okOperation({ operationId: 'listInvoices' }));
    const head = makeSpecWithPath('/invoices', 'get', okOperation({ operationId: 'getInvoices' }));
    const result = reviewDocs(base, head);
    const finding = expectSingleFinding(result, {
      ruleId: 'operation.operationId.changed',
      impact: 'risky',
      operation: 'GET /invoices',
    });
    expect(finding.migration).toMatch(/operationId|SDK/i);
    expect(result.verdict.level).toBe('patch');
  });

  it('treats newly deprecating an operation as risky and undeprecating as compatible', () => {
    const deprecated = reviewDocs(
      makeSpecWithPath('/invoices', 'get', okOperation()),
      makeSpecWithPath('/invoices', 'get', okOperation({ deprecated: true })),
    );
    expectSingleFinding(deprecated, { ruleId: 'operation.deprecated.changed', impact: 'risky' });

    const restored = reviewDocs(
      makeSpecWithPath('/invoices', 'get', okOperation({ deprecated: true })),
      makeSpecWithPath('/invoices', 'get', okOperation({ deprecated: false })),
    );
    expectSingleFinding(restored, { ruleId: 'operation.deprecated.changed', impact: 'compatible' });
  });

  it('treats summary, description, and tag edits as docs', () => {
    const base = makeSpecWithPath('/invoices', 'get', okOperation({ summary: 'List', tags: ['billing'] }));
    const head = makeSpecWithPath(
      '/invoices',
      'get',
      okOperation({ summary: 'List invoices', description: 'More detail', tags: ['billing', 'v2'] }),
    );
    const result = reviewDocs(base, head);
    expectSingleFinding(result, { ruleId: 'operation.docs.changed', impact: 'docs' });
    expect(result.verdict.level).toBe('patch');
  });

  it('ignores key reordering inside equivalent operations', () => {
    const base = makeSpecWithPath('/invoices', 'get', {
      responses: { '200': { description: 'OK' } },
      summary: 'List',
    });
    const head = makeSpecWithPath('/invoices', 'get', {
      summary: 'List',
      responses: { '200': { description: 'OK' } },
    });
    expect(reviewDocs(base, head).findings).toEqual([]);
  });
});

describe('parameter changes', () => {
  it('flags required query parameter additions as breaking and optional ones as compatible', () => {
    const base = makeSpecWithPath('/invoices', 'get', okOperation());
    const required = makeSpecWithPath(
      '/invoices',
      'get',
      okOperation({ parameters: [queryParam('region', { type: 'string' }, true)] }),
    );
    const requiredResult = reviewDocs(base, required);
    const finding = expectSingleFinding(requiredResult, {
      ruleId: 'parameter.required.added',
      impact: 'breaking',
    });
    expect(finding.detail).toContain('region');
    expect(finding.location).toContain("query 'region'");

    const optional = makeSpecWithPath(
      '/invoices',
      'get',
      okOperation({ parameters: [queryParam('cursor', { type: 'string' })] }),
    );
    const optionalResult = reviewDocs(base, optional);
    expectSingleFinding(optionalResult, { ruleId: 'parameter.added', impact: 'compatible' });
    expect(optionalResult.verdict.level).toBe('minor');
  });

  it('flags removed parameters as breaking', () => {
    const base = makeSpecWithPath(
      '/invoices',
      'get',
      okOperation({ parameters: [queryParam('status', { type: 'string' })] }),
    );
    const head = makeSpecWithPath('/invoices', 'get', okOperation());
    expectSingleFinding(reviewDocs(base, head), { ruleId: 'parameter.removed', impact: 'breaking' });
  });

  it('classifies required-flag transitions on non-path parameters', () => {
    const base = makeSpecWithPath(
      '/invoices',
      'get',
      okOperation({ parameters: [queryParam('status', { type: 'string' }, false)] }),
    );
    const head = makeSpecWithPath(
      '/invoices',
      'get',
      okOperation({ parameters: [queryParam('status', { type: 'string' }, true)] }),
    );
    expectSingleFinding(reviewDocs(base, head), {
      ruleId: 'parameter.required.changed',
      impact: 'breaking',
    });
    expectSingleFinding(reviewDocs(head, base), {
      ruleId: 'parameter.required.changed',
      impact: 'compatible',
    });
  });

  it('reports parameter schema constraints with the parameter in the location', () => {
    const base = makeSpecWithPath(
      '/invoices',
      'get',
      okOperation({ parameters: [queryParam('limit', { type: 'integer', maximum: 100 })] }),
    );
    const head = makeSpecWithPath(
      '/invoices',
      'get',
      okOperation({ parameters: [queryParam('limit', { type: 'integer', maximum: 50 })] }),
    );
    const result = reviewDocs(base, head);
    const finding = expectSingleFinding(result, {
      ruleId: 'schema.constraint.changed',
      impact: 'breaking',
    });
    expect(finding.location).toContain("query 'limit'");
    expect(finding.detail).toContain('maximum');
  });

  it('inherits path-level parameters and lets operation parameters override them', () => {
    const pathWith = (pathParam: unknown, opParams?: unknown[]) => ({
      parameters: [pathParam],
      get: okOperation(opParams ? { parameters: opParams } : {}),
    });
    const base = makeSpec({ paths: { '/invoices': pathWith(queryParam('limit', { type: 'integer', maximum: 100 })) } });
    const head = makeSpec({ paths: { '/invoices': pathWith(queryParam('limit', { type: 'integer', maximum: 50 })) } });
    const inherited = reviewDocs(base, head);
    expectSingleFinding(inherited, { ruleId: 'schema.constraint.changed', impact: 'breaking' });
    expect(inherited.findings).toHaveLength(1);

    const overriding = makeSpec({
      paths: {
        '/invoices': pathWith(
          queryParam('limit', { type: 'integer', maximum: 100 }),
          [queryParam('limit', { type: 'integer', maximum: 50 })],
        ),
      },
    });
    expectSingleFinding(reviewDocs(base, overriding), {
      ruleId: 'schema.constraint.changed',
      impact: 'breaking',
    });
  });

  it('reports serialization changes as risky and docs changes as docs', () => {
    const baseParam = queryParam('tags', { type: 'array', items: { type: 'string' } }, false, {
      style: 'form',
      explode: false,
    });
    const headParam = { ...baseParam, style: 'spaceDelimited', explode: true };
    const base = makeSpecWithPath('/invoices', 'get', okOperation({ parameters: [baseParam] }));
    const head = makeSpecWithPath('/invoices', 'get', okOperation({ parameters: [headParam] }));
    const serialization = reviewDocs(base, head);
    const finding = expectSingleFinding(serialization, {
      ruleId: 'parameter.serialization.changed',
      impact: 'risky',
    });
    expect(finding.detail).toMatch(/style|explode/i);

    const docsHead = makeSpecWithPath(
      '/invoices',
      'get',
      okOperation({ parameters: [{ ...baseParam, description: 'Filter by tag' }] }),
    );
    expectSingleFinding(reviewDocs(base, docsHead), {
      ruleId: 'parameter.docs.changed',
      impact: 'docs',
    });
  });
});

describe('request body changes', () => {
  const withBody = (required: boolean, content: Record<string, unknown> = {}) => ({
    requestBody: {
      required,
      content: {
        'application/json': { schema: { type: 'object', properties: { name: { type: 'string' } } } },
        ...content,
      },
    },
    responses: { '204': { description: 'No content' } },
  });
  const noBody = () => ({ responses: { '204': { description: 'No content' } } });

  it('classifies new optional and required request bodies', () => {
    const base = makeSpecWithPath('/notes', 'post', noBody());
    const optional = reviewDocs(base, makeSpecWithPath('/notes', 'post', withBody(false)));
    expectSingleFinding(optional, { ruleId: 'request.body.added', impact: 'compatible' });

    const required = reviewDocs(base, makeSpecWithPath('/notes', 'post', withBody(true)));
    expectSingleFinding(required, { ruleId: 'request.body.required.added', impact: 'breaking' });
  });

  it('flags request body removal as breaking and required-flag transitions by direction', () => {
    const optionalDoc = makeSpecWithPath('/notes', 'post', withBody(false));
    const requiredDoc = makeSpecWithPath('/notes', 'post', withBody(true));
    const emptyDoc = makeSpecWithPath('/notes', 'post', noBody());

    expectSingleFinding(reviewDocs(requiredDoc, emptyDoc), {
      ruleId: 'request.body.removed',
      impact: 'breaking',
    });
    expectSingleFinding(reviewDocs(optionalDoc, requiredDoc), {
      ruleId: 'request.body.required.changed',
      impact: 'breaking',
    });
    expectSingleFinding(reviewDocs(requiredDoc, optionalDoc), {
      ruleId: 'request.body.required.changed',
      impact: 'compatible',
    });
  });

  it('handles request body media type additions and removals', () => {
    const base = makeSpecWithPath('/notes', 'post', withBody(true));
    const added = makeSpecWithPath(
      '/notes',
      'post',
      withBody(true, {
        'application/x-www-form-urlencoded': { schema: { type: 'object' } },
      }),
    );
    const addedResult = reviewDocs(base, added);
    expectSingleFinding(addedResult, { ruleId: 'content.mediaType.added', impact: 'compatible' });

    const removed = withBody(true);
    delete (removed.requestBody.content as Record<string, unknown>)['application/json'];
    (removed.requestBody.content as Record<string, unknown>)['application/xml'] = {
      schema: { type: 'object', properties: { name: { type: 'string' } } },
    };
    const removedResult = reviewDocs(base, makeSpecWithPath('/notes', 'post', removed));
    const finding = expectSingleFinding(removedResult, {
      ruleId: 'content.mediaType.removed',
      impact: 'breaking',
    });
    expect(finding.location).toContain('requestBody');
  });

  it('diffs schemas inside matching request media types', () => {
    const make = (type: string) => ({
      requestBody: {
        required: true,
        content: { 'application/json': { schema: { type: 'object', properties: { age: { type } } } } },
      },
      responses: { '204': { description: 'No content' } },
    });
    const result = reviewOperation(make('integer'), make('string'), { method: 'post', path: '/people' });
    const finding = expectSingleFinding(result, { ruleId: 'schema.type.changed', impact: 'breaking' });
    expect(finding.location).toContain('requestBody');
    expect(finding.location).toContain('age');
  });

  it('reports requestBody description changes as docs', () => {
    const base = makeSpecWithPath('/notes', 'post', {
      ...withBody(false),
      requestBody: { ...withBody(false).requestBody, description: 'Old' },
    });
    const head = makeSpecWithPath('/notes', 'post', {
      ...withBody(false),
      requestBody: { ...withBody(false).requestBody, description: 'New' },
    });
    expectSingleFinding(reviewDocs(base, head), { ruleId: 'request.body.docs.changed', impact: 'docs' });
  });
});

describe('response changes', () => {
  it('flags removed response codes as breaking', () => {
    const base = makeSpecWithPath('/invoices', 'get', {
      responses: { ...okResponse(), '404': { description: 'Not found' } },
    });
    const head = makeSpecWithPath('/invoices', 'get', okOperation());
    const finding = expectSingleFinding(reviewDocs(base, head), {
      ruleId: 'response.removed',
      impact: 'breaking',
    });
    expect(finding.location).toContain('404');
  });

  it('treats added 2xx responses as compatible and added error responses as risky', () => {
    const base = makeSpecWithPath('/invoices', 'post', okOperation());
    const okAdded = makeSpecWithPath('/invoices', 'post', {
      responses: { ...okResponse(), '201': { description: 'Created' } },
    });
    expectSingleFinding(reviewDocs(base, okAdded), { ruleId: 'response.added', impact: 'compatible' });

    const errorAdded = makeSpecWithPath('/invoices', 'post', {
      responses: { ...okResponse(), '409': { description: 'Conflict' } },
    });
    expectSingleFinding(reviewDocs(base, errorAdded), { ruleId: 'response.added', impact: 'risky' });

    const defaultAdded = makeSpecWithPath('/invoices', 'post', {
      responses: { ...okResponse(), default: { description: 'Unexpected error' } },
    });
    expectSingleFinding(reviewDocs(base, defaultAdded), { ruleId: 'response.added', impact: 'risky' });

    const classAdded = makeSpecWithPath('/invoices', 'post', {
      responses: { ...okResponse(), '5XX': { description: 'Server error' } },
    });
    expectSingleFinding(reviewDocs(base, classAdded), { ruleId: 'response.added', impact: 'risky' });
  });

  it('handles response media type additions and removals', () => {
    const base = makeSpecWithPath('/invoices', 'get', okOperation());
    const added = makeSpecWithPath('/invoices', 'get', {
      responses: {
        '200': {
          description: 'OK',
          content: {
            'application/json': { schema: { type: 'string' } },
            'text/plain': { schema: { type: 'string' } },
          },
        },
      },
    });
    expectSingleFinding(reviewDocs(base, added), {
      ruleId: 'content.mediaType.added',
      impact: 'compatible',
    });

    const removed = makeSpecWithPath('/invoices', 'get', {
      responses: { '200': { description: 'OK' } },
    });
    const result = reviewDocs(base, removed);
    const finding = expectSingleFinding(result, {
      ruleId: 'content.mediaType.removed',
      impact: 'breaking',
    });
    expect(finding.location).toContain('response 200');
  });

  it('reports response description changes as docs', () => {
    const base = makeSpecWithPath('/invoices', 'get', okOperation());
    const head = makeSpecWithPath('/invoices', 'get', {
      responses: {
        '200': { ...jsonResponse({ type: 'string' }), description: 'A page of invoices' },
      },
    });
    expectSingleFinding(reviewDocs(base, head), { ruleId: 'response.docs.changed', impact: 'docs' });
  });
});

describe('response header changes', () => {
  const headerOp = (headers: Record<string, unknown>) => ({
    responses: {
      '200': { description: 'OK', headers },
    },
  });

  it('flags removed headers as breaking and added headers as compatible', () => {
    const base = makeSpecWithPath(
      '/invoices',
      'get',
      headerOp({ 'X-Request-Id': { required: true, schema: { type: 'string' } } }),
    );
    const removed = makeSpecWithPath('/invoices', 'get', headerOp({}));
    const removedFinding = expectSingleFinding(reviewDocs(base, removed), {
      ruleId: 'response.header.removed',
      impact: 'breaking',
    });
    expect(removedFinding.detail).toContain('X-Request-Id');

    const empty = makeSpecWithPath('/invoices', 'get', headerOp({}));
    const added = makeSpecWithPath(
      '/invoices',
      'get',
      headerOp({ 'X-Trace-Id': { schema: { type: 'string' } } }),
    );
    expectSingleFinding(reviewDocs(empty, added), {
      ruleId: 'response.header.added',
      impact: 'compatible',
    });
  });

  it('classifies header required-flag transitions', () => {
    const requiredHeader = makeSpecWithPath(
      '/invoices',
      'get',
      headerOp({ 'X-Request-Id': { required: true, schema: { type: 'string' } } }),
    );
    const optionalHeader = makeSpecWithPath(
      '/invoices',
      'get',
      headerOp({ 'X-Request-Id': { schema: { type: 'string' } } }),
    );
    expectSingleFinding(reviewDocs(requiredHeader, optionalHeader), {
      ruleId: 'response.header.required.changed',
      impact: 'breaking',
    });
    expectSingleFinding(reviewDocs(optionalHeader, requiredHeader), {
      ruleId: 'response.header.required.changed',
      impact: 'compatible',
    });
  });

  it('reports header serialization changes as risky and docs as docs', () => {
    const base = makeSpecWithPath(
      '/invoices',
      'get',
      headerOp({ 'X-Ids': { schema: { type: 'array', items: { type: 'string' } }, explode: false } }),
    );
    const serialized = makeSpecWithPath(
      '/invoices',
      'get',
      headerOp({ 'X-Ids': { schema: { type: 'array', items: { type: 'string' } }, explode: true } }),
    );
    expectSingleFinding(reviewDocs(base, serialized), {
      ruleId: 'response.header.serialization.changed',
      impact: 'risky',
    });

    const docs = makeSpecWithPath(
      '/invoices',
      'get',
      headerOp({
        'X-Ids': {
          schema: { type: 'array', items: { type: 'string' } },
          explode: false,
          description: 'Resource identifiers',
        },
      }),
    );
    expectSingleFinding(reviewDocs(base, docs), {
      ruleId: 'response.header.docs.changed',
      impact: 'docs',
    });
  });

  it('resolves referenced headers', () => {
    const make = (type: string) =>
      makeSpecWithPath('/invoices', 'get', headerOp({ 'X-Rate-Limit': { $ref: '#/components/headers/RateLimit' } }), {
        components: { headers: { RateLimit: { schema: { type } } } },
      });
    const result = reviewDocs(make('integer'), make('string'));
    const finding = expectSingleFinding(result, { ruleId: 'schema.type.changed', impact: 'breaking' });
    expect(finding.location).toContain('X-Rate-Limit');
  });
});

describe('mixed response schema checks', () => {
  it('reports multiple findings and keeps counts accurate', () => {
    const make = (schema: unknown) =>
      makeSpecWithPath('/invoices', 'get', { responses: { '200': jsonResponse(schema) } });
    const base = make({
      type: 'object',
      required: ['id', 'total_cents'],
      properties: { id: { type: 'string' }, total_cents: { type: 'integer' } },
    });
    const head = make({
      type: 'object',
      required: ['id'],
      properties: { id: { type: 'string' }, amount_due_cents: { type: 'integer' } },
    });
    const result = reviewDocs(base, head);
    expect(findingsFor(result, 'schema.property.removed', 'breaking')).toHaveLength(1);
    expect(findingsFor(result, 'schema.property.added', 'compatible')).toHaveLength(1);
    expect(result.counts).toEqual({ total: 2, breaking: 1, risky: 0, compatible: 1, docs: 0 });
    expect(result.verdict.level).toBe('major');
    expect(result.changes.operationsChanged).toBe(1);
  });

  it('handles response 204 without content', () => {
    const base = makeSpecWithPath('/invoices/{id}', 'delete', {
      responses: { '204': { description: 'Deleted' } },
    });
    const head = makeSpecWithPath('/invoices/{id}', 'delete', {
      responses: { '204': { description: 'Deleted' }, '409': { description: 'Has payments' } },
    });
    expectSingleFinding(reviewDocs(base, head), { ruleId: 'response.added', impact: 'risky' });
  });
});

describe('unused helper sanity', () => {
  it('keeps responseOperation helper aligned', () => {
    expect(responseOperation({ type: 'string' }).responses['200']).toBeDefined();
  });
});
