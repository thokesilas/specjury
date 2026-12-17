import { describe, expect, it } from 'vitest';
import { collectOperations, resolveLocal, resolvePointer } from '../../src/core/refs';
import { makeSpec, makeSpecWithPath } from '../helpers/specs';

describe('JSON pointer helpers', () => {
  const doc = {
    components: {
      schemas: {
        'My Type/A~B': { type: 'string' },
        Invoice: { type: 'object', properties: { child: { $ref: '#/components/schemas/Alias' } } },
        Alias: { $ref: '#/components/schemas/Invoice' },
        LoopA: { $ref: '#/components/schemas/LoopB' },
        LoopB: { $ref: '#/components/schemas/LoopA' },
        Broken: { $ref: '#/components/schemas/Nope' },
      },
    },
  };

  it('resolves escaped and percent-encoded pointers', () => {
    expect(resolvePointer(doc, '#/components/schemas/My%20Type~1A~0B')).toEqual({ type: 'string' });
    expect(resolvePointer(doc, '#/components/schemas/Invoice')).toMatchObject({ type: 'object' });
  });

  it('returns undefined for missing or malformed pointers', () => {
    expect(resolvePointer(doc, '#/components/schemas/Nope')).toBeUndefined();
    expect(resolvePointer(doc, '#/components')).toBeDefined();
    expect(resolvePointer(doc, 'not-a-pointer')).toBeUndefined();
    expect(resolvePointer(doc, '#/components/schemas/My%20Type~1A~0B/type')).toBe('string');
  });

  it('follows local $ref chains and returns non-ref values unchanged', () => {
    const schema = { type: 'integer' };
    expect(resolveLocal(doc, schema)).toBe(schema);
    expect(resolveLocal(doc, { $ref: '#/components/schemas/Invoice' })).toMatchObject({ type: 'object' });
    expect(resolveLocal(doc, { $ref: '#/components/schemas/Broken' })).toBeUndefined();
  });

  it('stops on circular ref chains without throwing', () => {
    expect(resolveLocal(doc, { $ref: '#/components/schemas/LoopA' })).toBeUndefined();
  });
});

describe('collectOperations', () => {
  it('returns deterministic path/method order with resolved path items', () => {
    const doc = makeSpec({
      paths: {
        '/z': { get: { responses: { '200': { description: 'OK' } } } },
        '/a': { $ref: '#/components/x-paths/A' },
      },
      components: {
        'x-paths': {
          A: {
            post: { responses: { '201': { description: 'OK' } } },
            delete: { responses: { '204': { description: 'OK' } } },
          },
        },
      },
    });
    const operations = collectOperations(doc as never);
    expect(operations.map((entry) => entry.key)).toEqual(['DELETE /a', 'POST /a', 'GET /z']);
    expect(operations.map((entry) => entry.method)).toEqual(['delete', 'post', 'get']);
    expect(operations[0]?.operation).toMatchObject({ responses: { '204': { description: 'OK' } } });
  });

  it('ignores non-operation keys on path items', () => {
    const doc = makeSpecWithPath('/ping', 'get', { responses: { '200': { description: 'OK' } } });
    (doc.paths as Record<string, Record<string, unknown>>)['/ping']!.summary = 'Ping';
    (doc.paths as Record<string, Record<string, unknown>>)['/ping']!.parameters = [];
    expect(collectOperations(doc as never).map((entry) => entry.key)).toEqual(['GET /ping']);
  });
});
