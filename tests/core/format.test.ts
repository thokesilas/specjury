import { describe, expect, it } from 'vitest';
import { compareSpecs } from '../../src/core/diff';
import { DEMO_BASE_SPEC, DEMO_HEAD_SPEC } from '../../src/core/demo';
import { formatReviewJson, formatReviewMarkdown, formatReviewText } from '../../src/core/format';
import { parseSpec } from '../../src/core/parse';
import { makeSpec, makeSpecWithPath } from '../helpers/specs';
import { reviewDocs } from '../helpers/review';

function demoResult() {
  return compareSpecs(parseSpec(DEMO_BASE_SPEC), parseSpec(DEMO_HEAD_SPEC));
}

describe('formatReviewMarkdown', () => {
  const markdown = formatReviewMarkdown(demoResult());

  it('includes the verdict, bump, and counts', () => {
    expect(markdown).toContain('# SpecJury review — Ledgerline API');
    expect(markdown).toContain('**Verdict:** MAJOR — Major release required');
    expect(markdown).toContain('`1.4.2` → `2.0.0`');
    expect(markdown).toContain('Proposed in head: `1.5.0`');
    expect(markdown).toContain('| Breaking | 12 |');
    expect(markdown).toContain('| Needs review | 4 |');
    expect(markdown).toContain('| Compatible | 10 |');
    expect(markdown).toContain('| Docs | 3 |');
    expect(markdown).toContain('| **Total** | **29** |');
  });

  it('lists operation changes and findings grouped by impact', () => {
    expect(markdown).toContain('## Operations');
    expect(markdown).toContain('- Removed: `DELETE /invoices/{invoiceId}`');
    expect(markdown).toContain('- Added: `POST /credit-notes`, `POST /invoices/{invoiceId}`');
    expect(markdown).toContain('## Breaking changes (12)');
    expect(markdown).toContain('## Needs review (4)');
    expect(markdown).toContain('## Compatible changes (10)');
    expect(markdown).toContain('## Documentation changes (3)');
    expect(markdown).toContain('### F-001 · Removed DELETE /invoices/{invoiceId}');
    expect(markdown).toContain('**Where:** `DELETE /invoices/{invoiceId}`');
    expect(markdown).toContain('**Rule:** `operation.removed`');
    expect(markdown).toContain('**Migration:**');
    expect(markdown).toContain('Created by Thoke Silas Nchabeleng');
  });

  it('handles a no-change review without empty groups', () => {
    const base = makeSpecWithPath('/a', 'get', { responses: { '200': { description: 'OK' } } });
    const result = reviewDocs(base, structuredClone(base));
    const output = formatReviewMarkdown(result);
    expect(output).toContain('**Verdict:** NONE — No contract changes');
    expect(output).not.toContain('## Breaking changes');
    expect(output).not.toContain('## Findings');
    expect(output).toContain('No findings. The two contracts match.');
    expect(output).not.toContain('- Removed:');
    expect(output).toContain('- Added: none');
  });

  it('escapes untrusted titles and findings so they cannot inject HTML, links, or table cells', () => {
    const hostile = 'Evil | API\n<script>alert(1)</script> [click](https://evil.example) `tick`';
    const base = makeSpec({ title: hostile });
    const head = makeSpec({ title: 'Clean title' });
    const result = reviewDocs(base, head);
    const output = formatReviewMarkdown(result);

    expect(output).not.toContain('<script>');
    const markdownHeading = output.split('\n')[0] ?? '';
    expect(markdownHeading).not.toContain('](https://evil.example)');
    expect(markdownHeading).toContain('\\[click\\]\\(https://evil.example\\)');
    expect(output).not.toContain('| Evil');
    expect(output).toContain('&lt;script&gt;');

    const hostilePath = '/evil`path|name';
    const pathResult = reviewDocs(
      makeSpec({ paths: { [hostilePath]: { get: { responses: { '200': { description: 'OK' } } } } } }),
      makeSpec({ paths: {} }),
    );
    const pathOutput = formatReviewMarkdown(pathResult);
    expect(pathOutput).toContain('## Breaking changes (1)');
    expect(pathOutput).toContain('\\`path\\|name');
    expect(pathOutput).not.toContain('<script>');

    for (const line of output.split('\n').filter((candidate) => candidate.startsWith('|'))) {
      const unescapedPipes = line.replace(/\\\|/g, '').split('|').length - 2;
      expect(unescapedPipes).toBe(2);
    }
  });
});

describe('formatReviewJson', () => {
  it('round-trips the exact review result', () => {
    const result = demoResult();
    const parsed = JSON.parse(formatReviewJson(result)) as typeof result;
    expect(parsed).toEqual(result);
    expect(parsed.findings).toHaveLength(29);
  });
});

describe('formatReviewText', () => {
  it('prints verdict, counts, operation changes, and findings for the CLI', () => {
    const output = formatReviewText(demoResult());
    expect(output).toContain('SpecJury review — Ledgerline API');
    expect(output).toContain('Verdict: MAJOR — Major release required');
    expect(output).toContain('12 breaking, 4 risky, 10 compatible, 3 docs (29 findings)');
    expect(output).toContain('Suggested bump: 1.4.2 -> 2.0.0 (head proposes 1.5.0)');
    expect(output).toContain('Removed operations: DELETE /invoices/{invoiceId}');
    expect(output).toContain('Added operations: POST /credit-notes, POST /invoices/{invoiceId}');
    expect(output).toContain('[BREAKING] F-001 Removed DELETE /invoices/{invoiceId}');
    expect(output).toContain('Location: DELETE /invoices/{invoiceId}');
    expect(output).toContain('Migration:');
    expect(output).toContain('[NEEDS REVIEW] F-013');
    expect(output).toContain('[COMPATIBLE] F-017 Added security scheme');
    expect(output).toContain('[DOCS] F-027');
  });

  it('summarizes a clean review', () => {
    const base = makeSpec({ title: 'Clean API' });
    const output = formatReviewText(reviewDocs(base, structuredClone(base)));
    expect(output).toContain('Verdict: NONE — No contract changes');
    expect(output).toContain('0 breaking, 0 risky, 0 compatible, 0 docs (0 findings)');
    expect(output).toContain('No findings. The two contracts match.');
  });
});
