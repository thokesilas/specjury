import { expect } from 'vitest';
import { parseSpec } from '../../src/core/parse';
import { compareSpecs } from '../../src/core/diff';
import type { Finding, Impact, OpenApiDoc, ReviewResult } from '../../src/core/types';
import { makeSpecWithPath } from './specs';

export function reviewDocs(base: OpenApiDoc, head: OpenApiDoc): ReviewResult {
  return compareSpecs(parseSpec(JSON.stringify(base)), parseSpec(JSON.stringify(head)));
}

export function reviewOperation(
  baseOperation: Record<string, unknown>,
  headOperation: Record<string, unknown>,
  options: {
    path?: string;
    method?: string;
    baseExtra?: Parameters<typeof makeSpecWithPath>[3];
    headExtra?: Parameters<typeof makeSpecWithPath>[3];
  } = {},
): ReviewResult {
  return reviewDocs(
    makeSpecWithPath(options.path ?? '/things', options.method ?? 'post', baseOperation, options.baseExtra),
    makeSpecWithPath(options.path ?? '/things', options.method ?? 'post', headOperation, options.headExtra),
  );
}

export function jsonResponse(schema: unknown, description = 'OK', extra: Record<string, unknown> = {}) {
  return {
    description,
    content: { 'application/json': { schema } },
    ...extra,
  };
}

export function responseOperation(schema: unknown, extra: Record<string, unknown> = {}) {
  return {
    responses: { '200': jsonResponse(schema) },
    ...extra,
  };
}

export function requestOperation(schema: unknown, extra: Record<string, unknown> = {}) {
  return {
    requestBody: {
      required: true,
      content: { 'application/json': { schema } },
    },
    responses: { '204': { description: 'No content' } },
    ...extra,
  };
}

export function reviewSchema(
  baseSchema: unknown,
  headSchema: unknown,
  mode: 'request' | 'response',
  options: { openapi?: string } = {},
): ReviewResult {
  const build = mode === 'request' ? requestOperation : responseOperation;
  const extra = options.openapi ? { openapi: options.openapi } : {};
  return reviewOperation(build(baseSchema), build(headSchema), { baseExtra: extra, headExtra: extra });
}

export function findingsFor(result: ReviewResult, ruleId: string, impact?: Impact): Finding[] {
  return result.findings.filter(
    (finding) => finding.ruleId === ruleId && (impact === undefined || finding.impact === impact),
  );
}

export function expectSingleFinding(
  result: ReviewResult,
  expected: { ruleId: string; impact: Impact; operation?: string },
): Finding {
  const matches = findingsFor(result, expected.ruleId, expected.impact);
  expect(
    matches,
    `Expected one ${expected.impact} ${expected.ruleId} finding, got: ${JSON.stringify(
      result.findings.map((finding) => `${finding.impact}:${finding.ruleId}`),
    )}`,
  ).toHaveLength(1);
  if (expected.operation) expect(matches[0]?.operation).toBe(expected.operation);
  return matches[0] as Finding;
}
