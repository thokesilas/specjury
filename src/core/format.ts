import { cleanInline } from './findings';
import type { Finding, Impact, ReviewResult } from './types';

const IMPACT_GROUPS: Array<{ impact: Impact; heading: string; short: string }> = [
  { impact: 'breaking', heading: 'Breaking changes', short: 'BREAKING' },
  { impact: 'risky', heading: 'Needs review', short: 'NEEDS REVIEW' },
  { impact: 'compatible', heading: 'Compatible changes', short: 'COMPATIBLE' },
  { impact: 'docs', heading: 'Documentation changes', short: 'DOCS' },
];

const CREDIT_LINE = 'Created by Thoke Silas Nchabeleng · © 2026 Thoke Silas Nchabeleng';

function headingEscape(value: string): string {
  return cleanInline(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/([\\`*_\[\]()#+!|])/g, '\\$1');
}

function inlineCode(value: string): string {
  const cleaned = cleanInline(value, 320)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  const runs = cleaned.match(/`+/g) ?? [];
  const fence = '`'.repeat(Math.max(1, ...runs.map((run) => run.length + 1)));
  const needsPadding = cleaned.startsWith('`') || cleaned.endsWith('`');
  const body = needsPadding ? ` ${cleaned} ` : cleaned;
  return `${fence}${body}${fence}`;
}

function codeList(values: readonly string[]): string {
  return values.length > 0 ? values.map(inlineCode).join(', ') : 'none';
}

function verdictLine(result: ReviewResult): string {
  return `**Verdict:** ${result.verdict.level.toUpperCase()} — ${result.verdict.label}`;
}

function bumpLine(result: ReviewResult): string {
  const { baseVersion, proposedVersion, suggestedVersion } = result.verdict;
  if (suggestedVersion) {
    return `**Suggested bump:** ${inlineCode(baseVersion)} → ${inlineCode(suggestedVersion)} · Proposed in head: ${inlineCode(proposedVersion)}`;
  }
  return `**Version:** base ${inlineCode(baseVersion)} · Proposed in head: ${inlineCode(proposedVersion)} · No bump suggested`;
}

function markdownFinding(finding: Finding): string {
  const lines: string[] = [];
  lines.push(`### ${finding.id} · ${headingEscape(finding.title)}`);
  lines.push(`- **Where:** ${inlineCode(finding.location)}`);
  lines.push(`- **Rule:** ${inlineCode(finding.ruleId)}`);
  lines.push(`- **Detail:** ${headingEscape(finding.detail)}`);
  if (finding.before !== undefined) lines.push(`- **Before:** ${inlineCode(finding.before)}`);
  if (finding.after !== undefined) lines.push(`- **After:** ${inlineCode(finding.after)}`);
  if (finding.migration) lines.push(`- **Migration:** ${headingEscape(finding.migration)}`);
  return lines.join('\n');
}

export function formatReviewMarkdown(result: ReviewResult): string {
  const lines: string[] = [];
  const { counts } = result;

  lines.push(`# SpecJury review — ${headingEscape(result.base.title)}`);
  lines.push('');
  lines.push(verdictLine(result));
  lines.push('');
  lines.push(bumpLine(result));
  lines.push('');
  lines.push(headingEscape(result.verdict.summary));
  lines.push('');
  lines.push('| Impact | Count |');
  lines.push('| --- | ---: |');
  lines.push(`| Breaking | ${counts.breaking} |`);
  lines.push(`| Needs review | ${counts.risky} |`);
  lines.push(`| Compatible | ${counts.compatible} |`);
  lines.push(`| Docs | ${counts.docs} |`);
  lines.push(`| **Total** | **${counts.total}** |`);
  lines.push('');
  lines.push('## Operations');
  lines.push('');
  lines.push(`- Added: ${codeList(result.changes.operationsAdded)}`);
  if (result.changes.operationsRemoved.length > 0) {
    lines.push(`- Removed: ${codeList(result.changes.operationsRemoved)}`);
  }
  lines.push(`- Changed: ${result.changes.operationsChanged} existing operation${result.changes.operationsChanged === 1 ? '' : 's'}`);
  lines.push('');

  if (result.findings.length === 0) {
    lines.push('## Result');
    lines.push('');
    lines.push('No findings. The two contracts match.');
    lines.push('');
    lines.push('---');
    lines.push('');
    lines.push(`Generated locally by SpecJury. ${CREDIT_LINE}`);
    lines.push('');
    return lines.join('\n');
  }

  lines.push('## Findings');
  lines.push('');
  for (const group of IMPACT_GROUPS) {
    const groupFindings = result.findings.filter((finding) => finding.impact === group.impact);
    if (groupFindings.length === 0) continue;
    lines.push(`## ${group.heading} (${groupFindings.length})`);
    lines.push('');
    for (const finding of groupFindings) {
      lines.push(markdownFinding(finding));
      lines.push('');
    }
  }

  lines.push('---');
  lines.push('');
  lines.push(`Generated locally by SpecJury. ${CREDIT_LINE}`);
  lines.push('');
  return lines.join('\n');
}

export function formatReviewJson(result: ReviewResult): string {
  return JSON.stringify(result, null, 2);
}

export function formatReviewText(result: ReviewResult): string {
  const lines: string[] = [];
  const { counts, verdict } = result;

  lines.push(`SpecJury review — ${cleanInline(result.base.title)}`);
  lines.push(`Verdict: ${verdict.level.toUpperCase()} — ${verdict.label}`);
  lines.push(cleanInline(verdict.summary));
  if (verdict.suggestedVersion) {
    lines.push(
      `Suggested bump: ${verdict.baseVersion} -> ${verdict.suggestedVersion} (head proposes ${verdict.proposedVersion})`,
    );
  } else {
    lines.push(`Version: base ${verdict.baseVersion}, head proposes ${verdict.proposedVersion} (no bump suggested)`);
  }
  lines.push(
    `${counts.breaking} breaking, ${counts.risky} risky, ${counts.compatible} compatible, ${counts.docs} docs (${counts.total} findings)`,
  );

  if (result.changes.operationsAdded.length > 0) {
    lines.push(`Added operations: ${result.changes.operationsAdded.join(', ')}`);
  }
  if (result.changes.operationsRemoved.length > 0) {
    lines.push(`Removed operations: ${result.changes.operationsRemoved.join(', ')}`);
  }
  if (result.changes.operationsChanged > 0) {
    lines.push(`Changed operations: ${result.changes.operationsChanged}`);
  }
  lines.push('');

  if (result.findings.length === 0) {
    lines.push('No findings. The two contracts match.');
    return `${lines.join('\n')}\n`;
  }

  lines.push(`Findings (${result.findings.length})`);
  lines.push('');
  for (const finding of result.findings) {
    const group = IMPACT_GROUPS.find((candidate) => candidate.impact === finding.impact) ?? IMPACT_GROUPS[0];
    lines.push(`[${group?.short}] ${finding.id} ${cleanInline(finding.title)}`);
    lines.push(`  Location: ${cleanInline(finding.location)}`);
    lines.push(`  Rule: ${finding.ruleId}`);
    lines.push(`  Detail: ${cleanInline(finding.detail, 400)}`);
    if (finding.before !== undefined) lines.push(`  Before: ${cleanInline(finding.before, 220)}`);
    if (finding.after !== undefined) lines.push(`  After: ${cleanInline(finding.after, 220)}`);
    if (finding.migration) lines.push(`  Migration: ${cleanInline(finding.migration, 400)}`);
    lines.push('');
  }

  return `${lines.join('\n').trimEnd()}\n`;
}
