import { describe, expect, it } from 'vitest';
import { parseSpec } from '../../src/core/parse';
import { compareSpecs } from '../../src/core/diff';
import { makeSpec, makeSpecWithPath } from '../helpers/specs';
import {
  expectSingleFinding,
  findingsFor,
  jsonResponse,
  requestOperation,
  responseOperation,
  reviewDocs,
  reviewOperation,
  reviewSchema,
} from '../helpers/review';

describe('schema type compatibility', () => {
  it('treats a request type replacement as breaking', () => {
    const result = reviewSchema({ type: 'integer' }, { type: 'string' }, 'request');
    const finding = expectSingleFinding(result, {
      ruleId: 'schema.type.changed',
      impact: 'breaking',
      operation: 'POST /things',
    });
    expect(finding.detail).toContain('integer');
    expect(finding.detail).toContain('string');
    expect(result.verdict.level).toBe('major');
  });

  it('treats a response type replacement as breaking too', () => {
    const result = reviewSchema({ type: 'integer' }, { type: 'string' }, 'response');
    expectSingleFinding(result, { ruleId: 'schema.type.changed', impact: 'breaking' });
  });

  it('allows request widening with a new nullable type but flags response widening as risky', () => {
    const base = { type: 'string' };
    const head = { type: ['string', 'null'] };
    const request = reviewSchema(base, head, 'request', { openapi: '3.1.0' });
    expectSingleFinding(request, { ruleId: 'schema.type.changed', impact: 'compatible' });

    const response = reviewSchema(base, head, 'response', { openapi: '3.1.0' });
    expectSingleFinding(response, { ruleId: 'schema.type.changed', impact: 'risky' });
  });

  it('handles OpenAPI 3.0 nullable changes in each direction', () => {
    const defined = { type: 'string', nullable: true };
    const strict = { type: 'string' };
    expectSingleFinding(reviewSchema(defined, strict, 'request'), {
      ruleId: 'schema.type.changed',
      impact: 'breaking',
    });
    expectSingleFinding(reviewSchema(strict, defined, 'request'), {
      ruleId: 'schema.type.changed',
      impact: 'compatible',
    });
    expectSingleFinding(reviewSchema(strict, defined, 'response'), {
      ruleId: 'schema.type.changed',
      impact: 'risky',
    });
    expectSingleFinding(reviewSchema(defined, strict, 'response'), {
      ruleId: 'schema.type.changed',
      impact: 'compatible',
    });
  });
});

describe('schema properties and required fields', () => {
  const baseObject = {
    type: 'object',
    required: ['id', 'total_cents'],
    properties: {
      id: { type: 'string' },
      total_cents: { type: 'integer' },
    },
  };

  it('flags removed response properties as breaking and new optional ones as compatible', () => {
    const headObject = {
      type: 'object',
      required: ['id'],
      properties: {
        id: { type: 'string' },
        amount_due_cents: { type: 'integer' },
      },
    };
    const result = reviewSchema(baseObject, headObject, 'response');
    const removed = expectSingleFinding(result, {
      ruleId: 'schema.property.removed',
      impact: 'breaking',
    });
    expect(removed.detail).toContain('total_cents');
    const added = expectSingleFinding(result, {
      ruleId: 'schema.property.added',
      impact: 'compatible',
    });
    expect(added.detail).toContain('amount_due_cents');
    expect(result.verdict.level).toBe('major');
  });

  it('flags a brand-new required response property as breaking', () => {
    const headObject = {
      type: 'object',
      required: ['id', 'total_cents', 'due_date'],
      properties: {
        ...baseObject.properties,
        due_date: { type: 'string' },
      },
    };
    const result = reviewSchema(baseObject, headObject, 'response');
    const finding = expectSingleFinding(result, {
      ruleId: 'schema.property.required.added',
      impact: 'breaking',
    });
    expect(finding.detail).toContain('due_date');
  });

  it('handles new optional and required request properties differently', () => {
    const optional = reviewSchema(baseObject, {
      ...baseObject,
      properties: { ...baseObject.properties, note: { type: 'string' } },
    }, 'request');
    expectSingleFinding(optional, { ruleId: 'schema.property.added', impact: 'compatible' });

    const required = reviewSchema(baseObject, {
      type: 'object',
      required: ['id', 'total_cents', 'note'],
      properties: { ...baseObject.properties, note: { type: 'string' } },
    }, 'request');
    expectSingleFinding(required, { ruleId: 'schema.property.required.added', impact: 'breaking' });
  });

  it('classifies required-flag changes by context', () => {
    const optionalProp = { type: 'string' };
    const requiredProp = { type: 'string' };
    const optional = { type: 'object', properties: { code: optionalProp } };
    const required = { type: 'object', required: ['code'], properties: { code: requiredProp } };

    expectSingleFinding(reviewSchema(optional, required, 'request'), {
      ruleId: 'schema.property.required.changed',
      impact: 'breaking',
    });
    expectSingleFinding(reviewSchema(required, optional, 'request'), {
      ruleId: 'schema.property.required.changed',
      impact: 'compatible',
    });
    expectSingleFinding(reviewSchema(optional, required, 'response'), {
      ruleId: 'schema.property.required.changed',
      impact: 'compatible',
    });
    expectSingleFinding(reviewSchema(required, optional, 'response'), {
      ruleId: 'schema.property.required.changed',
      impact: 'breaking',
    });
  });

  it('reports nested property changes with a readable path', () => {
    const make = (codeType: string) => ({
      type: 'object',
      properties: {
        data: {
          type: 'object',
          properties: { code: { type: codeType } },
        },
      },
    });
    const result = reviewSchema(make('string'), make('integer'), 'response');
    const finding = expectSingleFinding(result, {
      ruleId: 'schema.type.changed',
      impact: 'breaking',
    });
    expect(finding.location).toContain('data.code');
    expect(finding.detail).toContain('data.code');
  });

  it('recurses into array items and tracks the path', () => {
    const base = {
      type: 'object',
      properties: {
        line_items: {
          type: 'array',
          items: { type: 'object', properties: { unit_price_cents: { type: 'integer' } } },
        },
      },
    };
    const head = {
      type: 'object',
      properties: {
        line_items: {
          type: 'array',
          items: { type: 'object', properties: { unit_price_cents: { type: 'string' } } },
        },
      },
    };
    const result = reviewSchema(base, head, 'response');
    const finding = expectSingleFinding(result, { ruleId: 'schema.type.changed', impact: 'breaking' });
    expect(finding.location).toContain('line_items[].unit_price_cents');
  });
});

describe('schema enum and const changes', () => {
  it('treats removed request enum values as breaking and added values as compatible', () => {
    const narrowed = reviewSchema({ type: 'string', enum: ['USD', 'EUR', 'GBP'] }, { type: 'string', enum: ['USD', 'EUR'] }, 'request');
    const finding = expectSingleFinding(narrowed, { ruleId: 'schema.enum.changed', impact: 'breaking' });
    expect(finding.detail).toContain('GBP');

    const widened = reviewSchema({ type: 'string', enum: ['USD'] }, { type: 'string', enum: ['USD', 'EUR'] }, 'request');
    expectSingleFinding(widened, { ruleId: 'schema.enum.changed', impact: 'compatible' });
  });

  it('flags added or replaced response enum values as risky, and removals as compatible', () => {
    const added = reviewSchema({ type: 'string', enum: ['open', 'paid'] }, { type: 'string', enum: ['open', 'paid', 'overdue'] }, 'response');
    expectSingleFinding(added, { ruleId: 'schema.enum.changed', impact: 'risky' });

    const removed = reviewSchema({ type: 'string', enum: ['open', 'paid', 'void'] }, { type: 'string', enum: ['open', 'paid'] }, 'response');
    expectSingleFinding(removed, { ruleId: 'schema.enum.changed', impact: 'compatible' });

    const replaced = reviewSchema({ type: 'string', enum: ['a', 'b'] }, { type: 'string', enum: ['b', 'c'] }, 'response');
    const finding = expectSingleFinding(replaced, { ruleId: 'schema.enum.changed', impact: 'risky' });
    expect(finding.detail).toContain('c');
  });

  it('treats const like a single-value enum', () => {
    const result = reviewSchema({ type: 'string', const: 'v1' }, { type: 'string', const: 'v2' }, 'request');
    expectSingleFinding(result, { ruleId: 'schema.enum.changed', impact: 'breaking' });
  });

  it('detects enum changes hidden beyond the first eight displayed values', () => {
    const base = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'];
    const replaced = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'j'];

    const requestReplaced = reviewSchema({ type: 'string', enum: base }, { type: 'string', enum: replaced }, 'request');
    const requestFinding = expectSingleFinding(requestReplaced, {
      ruleId: 'schema.enum.changed',
      impact: 'breaking',
    });
    expect(requestFinding.detail).toContain('i');
    expect(requestFinding.detail).toContain('j');

    const requestRemoved = reviewSchema(
      { type: 'string', enum: base },
      { type: 'string', enum: base.slice(0, 8) },
      'request',
    );
    expectSingleFinding(requestRemoved, { ruleId: 'schema.enum.changed', impact: 'breaking' });

    const responseAdded = reviewSchema(
      { type: 'string', enum: base },
      { type: 'string', enum: [...base, 'j'] },
      'response',
    );
    expectSingleFinding(responseAdded, { ruleId: 'schema.enum.changed', impact: 'risky' });

    const responseRemoved = reviewSchema(
      { type: 'string', enum: base },
      { type: 'string', enum: base.slice(0, 8) },
      'response',
    );
    expectSingleFinding(responseRemoved, { ruleId: 'schema.enum.changed', impact: 'compatible' });

    const identical = reviewSchema(
      { type: 'string', enum: base },
      { type: 'string', enum: [...base] },
      'response',
    );
    expect(identical.findings).toHaveLength(0);
  });

  it('handles enum added where none existed', () => {
    expectSingleFinding(reviewSchema({ type: 'string' }, { type: 'string', enum: ['a', 'b'] }, 'request'), {
      ruleId: 'schema.enum.changed',
      impact: 'breaking',
    });
    expectSingleFinding(reviewSchema({ type: 'string' }, { type: 'string', enum: ['a', 'b'] }, 'response'), {
      ruleId: 'schema.enum.changed',
      impact: 'compatible',
    });
  });
});

describe('schema constraints', () => {
  it('classifies tightened and relaxed bounds by direction', () => {
    const max = { type: 'integer', maximum: 100 };
    const lowerMax = { type: 'integer', maximum: 50 };

    const requestTighter = expectSingleFinding(reviewSchema(max, lowerMax, 'request'), {
      ruleId: 'schema.constraint.changed',
      impact: 'breaking',
    });
    expect(requestTighter.detail).toContain('maximum');

    expectSingleFinding(reviewSchema(lowerMax, max, 'request'), {
      ruleId: 'schema.constraint.changed',
      impact: 'compatible',
    });
    expectSingleFinding(reviewSchema(lowerMax, max, 'response'), {
      ruleId: 'schema.constraint.changed',
      impact: 'risky',
    });
    expectSingleFinding(reviewSchema(max, lowerMax, 'response'), {
      ruleId: 'schema.constraint.changed',
      impact: 'compatible',
    });
  });

  it('handles minimum, minLength, and maxLength in both contexts', () => {
    expectSingleFinding(reviewSchema({ type: 'integer', minimum: 1 }, { type: 'integer', minimum: 5 }, 'request'), {
      ruleId: 'schema.constraint.changed',
      impact: 'breaking',
    });
    expectSingleFinding(reviewSchema({ type: 'string', minLength: 5 }, { type: 'string', minLength: 2 }, 'response'), {
      ruleId: 'schema.constraint.changed',
      impact: 'risky',
    });
    expectSingleFinding(reviewSchema({ type: 'string', maxLength: 200 }, { type: 'string', maxLength: 80 }, 'response'), {
      ruleId: 'schema.constraint.changed',
      impact: 'compatible',
    });
    expectSingleFinding(reviewSchema({ type: 'string', maxLength: 200 }, { type: 'string', maxLength: 80 }, 'request'), {
      ruleId: 'schema.constraint.changed',
      impact: 'breaking',
    });
  });

  it('classifies adding and removing bounds', () => {
    expectSingleFinding(reviewSchema({ type: 'integer' }, { type: 'integer', maximum: 10 }, 'request'), {
      ruleId: 'schema.constraint.changed',
      impact: 'breaking',
    });
    expectSingleFinding(reviewSchema({ type: 'integer', maximum: 10 }, { type: 'integer' }, 'response'), {
      ruleId: 'schema.constraint.changed',
      impact: 'risky',
    });
    expectSingleFinding(reviewSchema({ type: 'integer', maximum: 10 }, { type: 'integer' }, 'request'), {
      ruleId: 'schema.constraint.changed',
      impact: 'compatible',
    });
  });

  it('handles pattern, multipleOf, and uniqueItems', () => {
    expectSingleFinding(reviewSchema({ type: 'string' }, { type: 'string', pattern: '^[A-Z]+$' }, 'request'), {
      ruleId: 'schema.constraint.changed',
      impact: 'breaking',
    });
    expectSingleFinding(reviewSchema({ type: 'string', pattern: '^[A-Z]+$' }, { type: 'string' }, 'response'), {
      ruleId: 'schema.constraint.changed',
      impact: 'risky',
    });
    expectSingleFinding(reviewSchema({ type: 'integer' }, { type: 'integer', multipleOf: 5 }, 'request'), {
      ruleId: 'schema.constraint.changed',
      impact: 'breaking',
    });
    expectSingleFinding(reviewSchema({ type: 'array', items: { type: 'string' } }, { type: 'array', items: { type: 'string' }, uniqueItems: true }, 'response'), {
      ruleId: 'schema.constraint.changed',
      impact: 'compatible',
    });
    expectSingleFinding(reviewSchema({ type: 'array', items: { type: 'string' }, uniqueItems: true }, { type: 'array', items: { type: 'string' } }, 'response'), {
      ruleId: 'schema.constraint.changed',
      impact: 'risky',
    });
  });
});

describe('additionalProperties and array items', () => {
  it('classifies additionalProperties transitions by context', () => {
    const open = { type: 'object', properties: { id: { type: 'string' } } };
    const closed = { type: 'object', properties: { id: { type: 'string' } }, additionalProperties: false };
    expectSingleFinding(reviewSchema(open, closed, 'request'), {
      ruleId: 'schema.additionalProperties.changed',
      impact: 'breaking',
    });
    expectSingleFinding(reviewSchema(closed, open, 'request'), {
      ruleId: 'schema.additionalProperties.changed',
      impact: 'compatible',
    });
    expectSingleFinding(reviewSchema(open, closed, 'response'), {
      ruleId: 'schema.additionalProperties.changed',
      impact: 'compatible',
    });
    expectSingleFinding(reviewSchema(closed, open, 'response'), {
      ruleId: 'schema.additionalProperties.changed',
      impact: 'risky',
    });
  });

  it('handles additionalProperties schema transitions', () => {
    const closed = { type: 'object', additionalProperties: false };
    const map = { type: 'object', additionalProperties: { type: 'string' } };
    expectSingleFinding(reviewSchema(closed, map, 'request'), {
      ruleId: 'schema.additionalProperties.changed',
      impact: 'compatible',
    });
    expectSingleFinding(reviewSchema(map, closed, 'response'), {
      ruleId: 'schema.additionalProperties.changed',
      impact: 'compatible',
    });
    expectSingleFinding(reviewSchema(closed, map, 'response'), {
      ruleId: 'schema.additionalProperties.changed',
      impact: 'risky',
    });
  });

  it('recurses into additionalProperties schemas', () => {
    const map = (type: string) => ({ type: 'object', additionalProperties: { type } });
    const result = reviewSchema(map('string'), map('integer'), 'response');
    const finding = expectSingleFinding(result, { ruleId: 'schema.type.changed', impact: 'breaking' });
    expect(finding.location).toContain('additionalProperties');
  });

  it('classifies array items tightening and loosening', () => {
    const untyped = { type: 'array' };
    const typed = { type: 'array', items: { type: 'string' } };
    expectSingleFinding(reviewSchema(untyped, typed, 'request'), {
      ruleId: 'schema.items.changed',
      impact: 'breaking',
    });
    expectSingleFinding(reviewSchema(typed, untyped, 'response'), {
      ruleId: 'schema.items.changed',
      impact: 'risky',
    });
    expectSingleFinding(reviewSchema(untyped, typed, 'response'), {
      ruleId: 'schema.items.changed',
      impact: 'compatible',
    });
  });
});

describe('format, default, and annotation keywords', () => {
  it('classifies format constraints by context', () => {
    expectSingleFinding(reviewSchema({ type: 'string' }, { type: 'string', format: 'uuid' }, 'request'), {
      ruleId: 'schema.format.changed',
      impact: 'breaking',
    });
    expectSingleFinding(reviewSchema({ type: 'string', format: 'date-time' }, { type: 'string' }, 'response'), {
      ruleId: 'schema.format.changed',
      impact: 'risky',
    });
    expectSingleFinding(reviewSchema({ type: 'string', format: 'date' }, { type: 'string', format: 'date-time' }, 'response'), {
      ruleId: 'schema.format.changed',
      impact: 'risky',
    });
  });

  it('flags default changes as risky', () => {
    const result = reviewSchema({ type: 'integer', default: 20 }, { type: 'integer', default: 50 }, 'request');
    expectSingleFinding(result, { ruleId: 'schema.default.changed', impact: 'risky' });
  });

  it('flags XML, deprecation, and access-mode changes as risky', () => {
    expectSingleFinding(reviewSchema({ type: 'string', xml: { name: 'old' } }, { type: 'string', xml: { name: 'new' } }, 'response'), {
      ruleId: 'schema.xml.changed',
      impact: 'risky',
    });
    expectSingleFinding(reviewSchema({ type: 'string' }, { type: 'string', deprecated: true }, 'response'), {
      ruleId: 'schema.deprecated.changed',
      impact: 'risky',
    });
    expectSingleFinding(reviewSchema({ type: 'string', deprecated: true }, { type: 'string' }, 'response'), {
      ruleId: 'schema.deprecated.changed',
      impact: 'compatible',
    });
    expectSingleFinding(reviewSchema({ type: 'string' }, { type: 'string', readOnly: true }, 'response'), {
      ruleId: 'schema.access.changed',
      impact: 'risky',
    });
  });

  it('treats description-only schema changes as docs', () => {
    const result = reviewSchema(
      { type: 'string', description: 'Old description' },
      { type: 'string', description: 'New description' },
      'response',
    );
    expectSingleFinding(result, { ruleId: 'schema.docs.changed', impact: 'docs' });
    expect(result.verdict.level).toBe('patch');
  });
});

describe('schema blind spots are surfaced, never silently dropped', () => {
  it('reports composition changes for manual review', () => {
    const base = { oneOf: [{ type: 'string' }, { type: 'integer' }] };
    const head = { oneOf: [{ type: 'string' }, { type: 'boolean' }] };
    const result = reviewSchema(base, head, 'response', { openapi: '3.1.0' });
    expectSingleFinding(result, { ruleId: 'schema.composition.changed', impact: 'risky' });
  });

  it('reports if/then/else conditional schema changes for manual review', () => {
    const base = { type: 'string' };
    const head = { type: 'string', if: { minLength: 5 }, then: { maxLength: 10 }, else: { const: 'x' } };
    const result = reviewSchema(base, head, 'response', { openapi: '3.1.0' });
    const finding = expectSingleFinding(result, { ruleId: 'schema.composition.changed', impact: 'risky' });
    expect(finding.detail).toMatch(/conditional/i);

    const changedThen = reviewSchema(head, { ...head, then: { maxLength: 20 } }, 'request', { openapi: '3.1.0' });
    expectSingleFinding(changedThen, { ruleId: 'schema.composition.changed', impact: 'risky' });

    const docsOnly = reviewSchema(
      { type: 'string', if: { minLength: 5, description: 'Old' }, then: { maxLength: 10 } },
      { type: 'string', if: { minLength: 5, description: 'New' }, then: { maxLength: 10 } },
      'response',
      { openapi: '3.1.0' },
    );
    expect(docsOnly.findings).toHaveLength(0);
  });

  it('ignores docs-only edits inside a composition without emitting findings', () => {
    const base = { oneOf: [{ type: 'string', description: 'Old' }, { type: 'integer' }] };
    const head = { oneOf: [{ type: 'string', description: 'New' }, { type: 'integer' }] };
    const result = reviewSchema(base, head, 'response', { openapi: '3.1.0' });
    expect(result.findings).toHaveLength(0);
  });

  it('reports unsupported keyword changes as risky', () => {
    const base = { type: 'object', properties: { id: { type: 'string' } } };
    const head = {
      type: 'object',
      properties: { id: { type: 'string' } },
      patternProperties: { '^x-': { type: 'string' } },
    };
    const result = reviewSchema(base, head, 'response', { openapi: '3.1.0' });
    const finding = expectSingleFinding(result, { ruleId: 'schema.unhandled.changed', impact: 'risky' });
    expect(finding.detail).toContain('patternProperties');
  });

  it('reports boolean schema changes as breaking', () => {
    const result = reviewSchema(true, false, 'response', { openapi: '3.1.0' });
    expectSingleFinding(result, { ruleId: 'schema.structure.changed', impact: 'breaking' });
  });

  it('terminates and reports nested changes in recursive $ref schemas', () => {
    const node = (valueType: string) => ({
      type: 'object',
      properties: {
        value: { type: valueType },
        next: { $ref: '#/components/schemas/Node' },
      },
    });
    const build = (valueType: string) =>
      makeSpecWithPath('/node', 'get', responseOperation({ $ref: '#/components/schemas/Node' }), {
        components: { schemas: { Node: node(valueType) } },
      });
    const base = parseSpec(JSON.stringify(build('integer')));
    const head = parseSpec(JSON.stringify(build('string')));
    const result = compareSpecs(base, head);
    const typeFindings = findingsFor(result, 'schema.type.changed', 'breaking');
    expect(typeFindings).toHaveLength(1);
    expect(typeFindings[0]?.location).toContain('value');
    expect(result.verdict.level).toBe('major');
  });

  it('flags referenced schema changes through component refs', () => {
    const spec = (propType: string) =>
      makeSpecWithPath('/invoice', 'get', {
        responses: {
          '200': {
            description: 'OK',
            content: { 'application/json': { schema: { $ref: '#/components/schemas/Invoice' } } },
          },
        },
      }, {
        components: {
          schemas: {
            Invoice: {
              type: 'object',
              required: ['total'],
              properties: { total: { type: propType } },
            },
          },
        },
      });
    const direct = compareSpecs(parseSpec(JSON.stringify(spec('number'))), parseSpec(JSON.stringify(spec('string'))));
    const finding = expectSingleFinding(direct, { ruleId: 'schema.type.changed', impact: 'breaking' });
    expect(finding.location).toContain('total');
  });

  it('reports a shared component change for every operation that uses it', () => {
    const build = (type: string) =>
      makeSpec({
        paths: {
          '/invoices': {
            get: {
              responses: {
                '200': {
                  description: 'OK',
                  content: { 'application/json': { schema: { $ref: '#/components/schemas/Invoice' } } },
                },
              },
            },
          },
          '/invoices/{id}': {
            get: {
              responses: {
                '200': {
                  description: 'OK',
                  content: { 'application/json': { schema: { $ref: '#/components/schemas/Invoice' } } },
                },
              },
            },
          },
        },
        components: {
          schemas: { Invoice: { type: 'object', properties: { total: { type } } } },
        },
      });
    const result = reviewDocs(build('number'), build('string'));
    const typeFindings = findingsFor(result, 'schema.type.changed', 'breaking');
    expect(typeFindings.map((finding) => finding.operation)).toEqual(['GET /invoices', 'GET /invoices/{id}']);
  });

  it('does not emit findings for identical schemas', () => {
    const schema = {
      type: 'object',
      required: ['id'],
      properties: { id: { type: 'string' }, tags: { type: 'array', items: { type: 'string' } } },
    };
    const result = reviewOperation(responseOperation(schema), responseOperation(structuredClone(schema)));
    expect(result.findings).toEqual([]);
  });

  it('supports header schema context through a response header', () => {
    const base = {
      responses: {
        '200': {
          description: 'OK',
          headers: { 'X-Rate-Limit': { schema: { type: 'integer' } } },
        },
      },
    };
    const head = {
      responses: {
        '200': {
          description: 'OK',
          headers: { 'X-Rate-Limit': { schema: { type: 'string' } } },
        },
      },
    };
    const result = reviewOperation(base, head, { method: 'get', path: '/limited' });
    const finding = expectSingleFinding(result, { ruleId: 'schema.type.changed', impact: 'breaking' });
    expect(finding.location).toContain('X-Rate-Limit');
  });
});
