import { describe, expect, it } from 'vitest';
import { compareSpecs } from '../../src/core/diff';
import { DEMO_BASE_SPEC, DEMO_HEAD_SPEC } from '../../src/core/demo';
import { parseSpec } from '../../src/core/parse';
import { buildReviewSummary } from '../../src/core/summary';

describe('buildReviewSummary', () => {
  it('projects the review headline fields for history lists', () => {
    const result = compareSpecs(parseSpec(DEMO_BASE_SPEC), parseSpec(DEMO_HEAD_SPEC));
    const summary = buildReviewSummary('id-1', '2026-12-17T10:00:00.000Z', 'base.yaml', 'head.yaml', result);
    expect(summary).toEqual({
      id: 'id-1',
      createdAt: '2026-12-17T10:00:00.000Z',
      baseName: 'base.yaml',
      headName: 'head.yaml',
      title: 'Ledgerline API',
      verdict: 'major',
      verdictLabel: 'Major release required',
      suggestedVersion: '2.0.0',
      proposedVersion: '1.5.0',
      counts: { total: 29, breaking: 12, risky: 4, compatible: 10, docs: 3 },
    });
  });
});
