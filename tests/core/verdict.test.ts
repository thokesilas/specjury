import { describe, expect, it } from 'vitest';
import { countFindings, verdictLevelFor, buildVerdict } from '../../src/core/verdict';
import type { FindingDraft } from '../../src/core/types';

function draft(impact: FindingDraft['impact']): FindingDraft {
  return {
    ruleId: 'test.rule',
    impact,
    area: 'schema',
    operation: null,
    method: null,
    path: null,
    location: 'test',
    title: 'Test',
    detail: 'Test',
    migration: null,
  };
}

describe('verdict helpers', () => {
  it('counts findings and applies precedence', () => {
    const counts = countFindings([draft('breaking'), draft('compatible'), draft('risky'), draft('docs')]);
    expect(counts).toEqual({ total: 4, breaking: 1, risky: 1, compatible: 1, docs: 1 });
    expect(verdictLevelFor(counts)).toBe('major');
    expect(verdictLevelFor(countFindings([draft('compatible'), draft('risky')]))).toBe('minor');
    expect(verdictLevelFor(countFindings([draft('risky')]))).toBe('patch');
    expect(verdictLevelFor(countFindings([draft('compatible')]))).toBe('minor');
    expect(verdictLevelFor(countFindings([draft('docs')]))).toBe('patch');
    expect(verdictLevelFor(countFindings([]))).toBe('none');
  });

  it('uses singular verbs for one finding and plural verbs for many', () => {
    const majorOne = buildVerdict('major', '1.0.0', '2.0.0', { total: 1, breaking: 1, risky: 0, compatible: 0, docs: 0 });
    expect(majorOne.summary).toBe('1 breaking change requires a new major version.');
    expect(majorOne.suggestedVersion).toBe('2.0.0');
    expect(majorOne.reviewRequired).toBe(true);

    const majorMany = buildVerdict('major', '1.0.0', '2.0.0', { total: 2, breaking: 2, risky: 0, compatible: 0, docs: 0 });
    expect(majorMany.summary).toBe('2 breaking changes require a new major version.');

    const minorOne = buildVerdict('minor', '1.0.0', '1.1.0', { total: 1, breaking: 0, risky: 0, compatible: 1, docs: 0 });
    expect(minorOne.summary).toBe('No breaking changes. 1 compatible change supports a minor release.');
    expect(minorOne.reviewRequired).toBe(false);

    const minorWithRisky = buildVerdict('minor', '1.0.0', '1.1.0', { total: 2, breaking: 0, risky: 1, compatible: 1, docs: 0 });
    expect(minorWithRisky.summary).toContain('1 risky change still needs a human call.');
    expect(minorWithRisky.reviewRequired).toBe(true);

    const patchWithRisky = buildVerdict('patch', '1.0.0', '1.0.1', { total: 1, breaking: 0, risky: 1, compatible: 0, docs: 0 });
    expect(patchWithRisky.summary).toContain('1 risky change needs a human call before shipping');

    const patchDocs = buildVerdict('patch', '1.0.0', '1.0.1', { total: 1, breaking: 0, risky: 0, compatible: 0, docs: 1 });
    expect(patchDocs.summary).toContain('Documentation only.');
    expect(patchDocs.reviewRequired).toBe(false);

    const none = buildVerdict('none', '1.0.0', '1.0.0', { total: 0, breaking: 0, risky: 0, compatible: 0, docs: 0 });
    expect(none.summary).toBe('The proposed contract matches the base contract. No version bump is needed.');
    expect(none.suggestedVersion).toBeNull();
    expect(none.reviewRequired).toBe(false);
  });
});
