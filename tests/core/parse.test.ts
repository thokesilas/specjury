import { describe, expect, it } from 'vitest';
import { parseSpec } from '../../src/core/parse';
import { SpecError } from '../../src/core/errors';

const VALID_YAML = `
openapi: 3.1.0
info:
  title: Ledgerline API
  version: 1.4.2
paths:
  /invoices:
    get:
      responses:
        '200':
          description: OK
    post:
      responses:
        '201':
          description: Created
  /customers:
    get:
      responses:
        '200':
          description: OK
components:
  schemas:
    Invoice:
      type: object
    Customer:
      type: object
`;

function expectSpecError(content: string, code: string, messagePattern?: RegExp): SpecError {
  let caught: unknown;
  try {
    parseSpec(content);
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(SpecError);
  const specError = caught as SpecError;
  expect(specError.code).toBe(code);
  if (messagePattern) expect(specError.message).toMatch(messagePattern);
  return specError;
}

describe('parseSpec', () => {
  it('parses a YAML OpenAPI 3.1 document and summarizes it', () => {
    const parsed = parseSpec(VALID_YAML);
    expect(parsed.summary).toEqual({
      title: 'Ledgerline API',
      version: '1.4.2',
      openapi: '3.1.0',
      operationCount: 3,
      schemaCount: 2,
    });
    expect(parsed.doc.openapi).toBe('3.1.0');
  });

  it('parses JSON OpenAPI 3.0 documents', () => {
    const parsed = parseSpec(
      JSON.stringify({
        openapi: '3.0.3',
        info: { title: 'JSON API', version: '2.0.0' },
        paths: { '/ping': { get: { responses: { '204': { description: 'No content' } } } } },
      }),
    );
    expect(parsed.summary.title).toBe('JSON API');
    expect(parsed.summary.version).toBe('2.0.0');
    expect(parsed.summary.operationCount).toBe(1);
    expect(parsed.summary.schemaCount).toBe(0);
  });

  it('counts operations behind path-item $refs and allows shared anchors', () => {
    const parsed = parseSpec(`
openapi: 3.0.3
info: { title: Anchored API, version: 1.0.0 }
paths:
  /items:
    $ref: '#/components/x-pathItems/Items'
  /shared:
    get:
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema: &shared
                type: object
                properties:
                  id: { type: string }
  /other:
    get:
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema: *shared
components:
  x-pathItems:
    Items:
      get:
        responses:
          '200': { description: OK }
`);
    expect(parsed.summary.operationCount).toBe(3);
  });

  it('rejects empty content', () => {
    expectSpecError('   \n\t ', 'EMPTY_SPEC', /empty/i);
  });

  it('rejects invalid YAML with a line reference', () => {
    const error = expectSpecError('openapi: 3.0.3\ninfo: [unclosed\npaths: {}', 'INVALID_SYNTAX', /YAML|parse/i);
    expect(error.line).toBeTypeOf('number');
    expect(error.line).toBeGreaterThan(0);
  });

  it('rejects a non-object document root', () => {
    expectSpecError('- just\n- a list', 'INVALID_ROOT', /object/i);
  });

  it('rejects Swagger 2.0 with conversion guidance', () => {
    expectSpecError(
      'swagger: "2.0"\ninfo: { title: Old, version: 1.0.0 }\npaths: {}',
      'UNSUPPORTED_VERSION',
      /Swagger 2\.0.*OpenAPI 3/i,
    );
  });

  it('rejects missing and unsupported openapi versions', () => {
    expectSpecError('info: { title: X, version: 1.0.0 }\npaths: {}', 'VALIDATION', /openapi/i);
    expectSpecError(
      'openapi: 3.2.0\ninfo: { title: X, version: 1.0.0 }\npaths: {}',
      'UNSUPPORTED_VERSION',
      /3\.0\.x.*3\.1\.x/i,
    );
  });

  it('validates info fields', () => {
    expectSpecError('openapi: 3.0.3\ninfo: { version: 1.0.0 }\npaths: {}', 'VALIDATION', /info\.title/);
    expectSpecError('openapi: 3.0.3\ninfo: { title: X }\npaths: {}', 'VALIDATION', /info\.version/);
    expectSpecError(
      'openapi: 3.0.3\ninfo: { title: X, version: 1.2 }\npaths: {}',
      'VALIDATION',
      /info\.version.*string/i,
    );
  });

  it('rejects cyclic YAML aliases instead of recursing forever', () => {
    expectSpecError(
      `openapi: 3.0.3
info: { title: X, version: 1.0.0 }
paths: {}
x-cycle: &cycle
  self: *cycle
`,
      'CYCLIC_ALIAS',
      /cyclic yaml alias/i,
    );
  });

  it('validates paths and operation structure', () => {
    expectSpecError(
      'openapi: 3.0.3\ninfo: { title: X, version: 1.0.0 }\npaths: [a]',
      'VALIDATION',
      /paths.*object/i,
    );
    expectSpecError(
      'openapi: 3.0.3\ninfo: { title: X, version: 1.0.0 }\npaths:\n  invoices: {}',
      'VALIDATION',
      /must start with/i,
    );
    expectSpecError(
      'openapi: 3.0.3\ninfo: { title: X, version: 1.0.0 }\npaths:\n  /invoices:\n    get: { summary: nope }',
      'VALIDATION',
      /GET \/invoices.*responses/i,
    );
    expectSpecError(
      'openapi: 3.0.3\ninfo: { title: X, version: 1.0.0 }\npaths:\n  /invoices:\n    get: { responses: {} }',
      'VALIDATION',
      /responses/i,
    );
  });

  it('rejects external and dangling $ref values', () => {
    expectSpecError(
      `openapi: 3.0.3
info: { title: X, version: 1.0.0 }
paths:
  /invoices:
    get:
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                $ref: './common.yaml#/components/schemas/Invoice'
`,
      'UNSUPPORTED_REF',
      /external.*bundle/i,
    );

    expectSpecError(
      `openapi: 3.0.3
info: { title: X, version: 1.0.0 }
paths:
  /invoices:
    get:
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/Missing'
`,
      'DANGLING_REF',
      /Missing/,
    );
  });

  it('accepts local refs with escaped and encoded pointer tokens', () => {
    const parsed = parseSpec(`
openapi: 3.0.3
info: { title: X, version: 1.0.0 }
paths:
  /things:
    get:
      responses:
        '200':
          description: OK
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/My%20Type~1A~0B'
components:
  schemas:
    "My Type/A~B":
      type: string
`);
    expect(parsed.summary.schemaCount).toBe(1);
  });
});
