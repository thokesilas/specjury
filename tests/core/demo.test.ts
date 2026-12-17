import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { compareSpecs } from '../../src/core/diff';
import { DEMO_BASE_SPEC, DEMO_FILES, DEMO_HEAD_SPEC } from '../../src/core/demo';
import { parseSpec } from '../../src/core/parse';

const fixturesDir = resolve(process.cwd(), 'tests/fixtures');

describe('bundled Ledgerline sample case', () => {
  const base = parseSpec(DEMO_BASE_SPEC);
  const head = parseSpec(DEMO_HEAD_SPEC);
  const result = compareSpecs(base, head);

  it('summarizes both sample specs', () => {
    expect(result.base).toMatchObject({ title: 'Ledgerline API', version: '1.4.2', operationCount: 5 });
    expect(result.head).toMatchObject({ title: 'Ledgerline API', version: '1.5.0', operationCount: 6 });
    expect(DEMO_FILES).toEqual({ baseName: 'ledgerline-1.4.2.yaml', headName: 'ledgerline-1.5.0.yaml' });
  });

  it('returns a major verdict and suggests 2.0.0 over the proposed 1.5.0', () => {
    expect(result.verdict).toMatchObject({
      level: 'major',
      label: 'Major release required',
      baseVersion: '1.4.2',
      proposedVersion: '1.5.0',
      suggestedVersion: '2.0.0',
      reviewRequired: true,
    });
    expect(result.verdict.summary).toContain('12 breaking changes');
  });

  it('covers breaking, risky, compatible, and docs findings', () => {
    expect(result.counts).toEqual({ total: 29, breaking: 12, risky: 4, compatible: 10, docs: 3 });
    expect(result.findings.map((finding) => finding.id)).toEqual(
      Array.from({ length: 29 }, (_, index) => `F-${String(index + 1).padStart(3, '0')}`),
    );
  });

  it('lists the replaced operation and the two additions', () => {
    expect(result.changes).toEqual({
      operationsAdded: ['POST /credit-notes', 'POST /invoices/{invoiceId}'],
      operationsRemoved: ['DELETE /invoices/{invoiceId}'],
      operationsChanged: 3,
    });
  });

  it('features the headline migration stories', () => {
    const removed = result.findings.find((finding) => finding.ruleId === 'operation.removed');
    expect(removed?.operation).toBe('DELETE /invoices/{invoiceId}');
    expect(removed?.migration).toMatch(/deprecation/i);

    const added = result.findings.find(
      (finding) => finding.ruleId === 'operation.added' && finding.operation === 'POST /invoices/{invoiceId}',
    );
    expect(added?.impact).toBe('compatible');

    const dueDate = result.findings.find(
      (finding) => finding.ruleId === 'schema.property.required.added' && finding.detail.includes('due_date'),
    );
    expect(dueDate?.impact).toBe('breaking');

    const overdue = result.findings.find(
      (finding) =>
        finding.ruleId === 'schema.enum.changed' &&
        finding.impact === 'risky' &&
        finding.detail.includes('overdue'),
    );
    expect(overdue?.operation).toBe('GET /invoices');

    expect(result.findings.some((finding) => finding.operation === 'GET /customers')).toBe(false);
  });

  it('keeps the CLI fixture files in sync with the bundled demo', () => {
    const normalize = (text: string): string => text.replace(/\r\n/g, '\n');
    const fixture = (name: string): string => normalize(readFileSync(resolve(fixturesDir, name), 'utf8'));
    expect(fixture('demo-base.yaml')).toBe(normalize(DEMO_BASE_SPEC));
    expect(fixture('demo-head.yaml')).toBe(normalize(DEMO_HEAD_SPEC));
  });
});
