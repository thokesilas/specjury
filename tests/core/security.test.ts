import { describe, expect, it } from 'vitest';
import { makeSpec, makeSpecWithPath } from '../helpers/specs';
import { expectSingleFinding, reviewDocs } from '../helpers/review';

const okOperation = (extra: Record<string, unknown> = {}) => ({
  responses: { '200': { description: 'OK' } },
  ...extra,
});

const bearerScheme = { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' };
const apiKeyScheme = { type: 'apiKey', in: 'header', name: 'X-API-Key' };

function securedSpec(
  security: unknown,
  operation: Record<string, unknown> = okOperation(),
  schemes: Record<string, unknown> = { bearerAuth: bearerScheme },
) {
  return makeSpecWithPath('/invoices', 'get', operation, {
    security,
    components: { securitySchemes: schemes },
  });
}

describe('security requirements', () => {
  it('emits nothing when effective security is unchanged', () => {
    const result = reviewDocs(securedSpec([{ bearerAuth: [] }]), securedSpec([{ bearerAuth: [] }]));
    expect(result.findings).toEqual([]);
  });

  it('treats an added authentication alternative as compatible', () => {
    const base = securedSpec([{ bearerAuth: [] }]);
    const head = securedSpec(
      [{ bearerAuth: [] }, { apiKey: [] }],
      okOperation(),
      { bearerAuth: bearerScheme, apiKey: apiKeyScheme },
    );
    const result = reviewDocs(base, head);
    const requirement = expectSingleFinding(result, {
      ruleId: 'security.requirement.changed',
      impact: 'compatible',
    });
    expect(requirement.location).toContain('security');
    const scheme = expectSingleFinding(result, { ruleId: 'security.scheme.added', impact: 'compatible' });
    expect(scheme.detail).toContain('apiKey');
    expect(scheme.area).toBe('security');
    expect(result.verdict.level).toBe('minor');
  });

  it('treats a removed authentication alternative as breaking', () => {
    const base = securedSpec(
      [{ bearerAuth: [] }, { apiKey: [] }],
      okOperation(),
      { bearerAuth: bearerScheme, apiKey: apiKeyScheme },
    );
    const head = securedSpec([{ bearerAuth: [] }]);
    const result = reviewDocs(base, head);
    expectSingleFinding(result, { ruleId: 'security.requirement.changed', impact: 'breaking' });
    expectSingleFinding(result, { ruleId: 'security.scheme.removed', impact: 'compatible' });
    expect(result.verdict.level).toBe('major');
  });

  it('flags new authentication where none was required as breaking', () => {
    const base = securedSpec([], okOperation(), {});
    const head = securedSpec([{ bearerAuth: [] }]);
    const result = reviewDocs(base, head);
    const finding = expectSingleFinding(result, {
      ruleId: 'security.requirement.changed',
      impact: 'breaking',
    });
    expect(finding.migration).toBeTruthy();
    expect(result.verdict.level).toBe('major');
  });

  it('treats removing authentication as compatible', () => {
    const base = securedSpec([{ bearerAuth: [] }]);
    const head = securedSpec([], okOperation(), {});
    const result = reviewDocs(base, head);
    const requirement = expectSingleFinding(result, {
      ruleId: 'security.requirement.changed',
      impact: 'compatible',
    });
    expect(requirement.before).toContain('bearerAuth');
    expect(requirement.after).toContain('anonymous');
    expectSingleFinding(result, { ruleId: 'security.scheme.removed', impact: 'compatible' });
    expect(result.verdict.level).toBe('minor');
  });

  it('flags a removed scheme that is still referenced by an operation', () => {
    const base = securedSpec([{ bearerAuth: [] }]);
    const head = makeSpecWithPath('/invoices', 'get', okOperation({ security: [{ bearerAuth: [] }] }), {
      security: [],
      components: {},
    });
    const result = reviewDocs(base, head);
    expectSingleFinding(result, { ruleId: 'security.scheme.removed', impact: 'breaking' });
  });

  it('treats added OAuth scopes as breaking', () => {
    const oauth = {
      type: 'oauth2',
      flows: {
        authorizationCode: {
          authorizationUrl: 'https://auth.example.com/authorize',
          tokenUrl: 'https://auth.example.com/token',
          scopes: { 'invoices:read': 'Read invoices', 'invoices:write': 'Write invoices' },
        },
      },
    };
    const make = (scopes: string[]) =>
      securedSpec([{ oauth: scopes }], okOperation(), { oauth });
    const result = reviewDocs(make(['invoices:read']), make(['invoices:read', 'invoices:write']));
    const finding = expectSingleFinding(result, {
      ruleId: 'security.requirement.changed',
      impact: 'breaking',
    });
    expect(finding.detail).toMatch(/scope|requirement/i);
  });

  it('respects operation-level overrides of root security', () => {
    const base = securedSpec([{ bearerAuth: [] }], okOperation({ security: [{ bearerAuth: [] }] }));
    const head = securedSpec([{ bearerAuth: [] }], okOperation({ security: [] }));
    const result = reviewDocs(base, head);
    const finding = expectSingleFinding(result, {
      ruleId: 'security.requirement.changed',
      impact: 'compatible',
    });
    expect(finding.operation).toBe('GET /invoices');
  });

  it('treats [] and [{}] as equivalent anonymous access', () => {
    const result = reviewDocs(securedSpec([]), securedSpec([{}], okOperation(), { bearerAuth: bearerScheme }));
    expect(result.findings).toEqual([]);
  });

  it('flags a changed security scheme definition as breaking', () => {
    const base = securedSpec([{ bearerAuth: [] }]);
    const head = securedSpec([{ bearerAuth: [] }], okOperation(), { bearerAuth: apiKeyScheme });
    const result = reviewDocs(base, head);
    const finding = expectSingleFinding(result, {
      ruleId: 'security.scheme.changed',
      impact: 'breaking',
    });
    expect(finding.detail).toContain('bearerAuth');
  });

  it('treats description-only scheme edits as docs', () => {
    const base = securedSpec([{ bearerAuth: [] }]);
    const head = securedSpec([{ bearerAuth: [] }], okOperation(), {
      bearerAuth: { ...bearerScheme, description: 'Send a JWT access token.' },
    });
    expectSingleFinding(reviewDocs(base, head), {
      ruleId: 'security.scheme.docs.changed',
      impact: 'docs',
    });
  });

  it('applies root security changes to operations that inherit it', () => {
    const base = makeSpec({
      paths: {
        '/a': { get: okOperation() },
        '/b': { get: okOperation({ security: [] }) },
      },
      security: [],
      components: { securitySchemes: { bearerAuth: bearerScheme } },
    });
    const head = makeSpec({
      paths: {
        '/a': { get: okOperation() },
        '/b': { get: okOperation({ security: [] }) },
      },
      security: [{ bearerAuth: [] }],
      components: { securitySchemes: { bearerAuth: bearerScheme } },
    });
    const result = reviewDocs(base, head);
    const breaking = expectSingleFinding(result, {
      ruleId: 'security.requirement.changed',
      impact: 'breaking',
    });
    expect(breaking.operation).toBe('GET /a');
  });
});
