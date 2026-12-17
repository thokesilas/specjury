import type { Finding, FindingDraft, ReviewCounts, ReviewVerdict, VerdictLevel } from './types';
import { suggestNextVersion } from './version';

export function countFindings(findings: readonly (Finding | FindingDraft)[]): ReviewCounts {
  const counts: ReviewCounts = { total: findings.length, breaking: 0, risky: 0, compatible: 0, docs: 0 };
  for (const finding of findings) counts[finding.impact] += 1;
  return counts;
}

export function verdictLevelFor(counts: ReviewCounts): VerdictLevel {
  if (counts.breaking > 0) return 'major';
  if (counts.compatible > 0) return 'minor';
  if (counts.risky > 0 || counts.docs > 0) return 'patch';
  return 'none';
}

function plural(count: number, singular: string, pluralForm = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

export function buildVerdict(
  level: VerdictLevel,
  baseVersion: string,
  proposedVersion: string,
  counts: ReviewCounts,
): ReviewVerdict {
  const suggestedVersion = suggestNextVersion(baseVersion, level);
  const reviewRequired = counts.breaking > 0 || counts.risky > 0;

  if (level === 'major') {
    return {
      level,
      label: 'Major release required',
      summary: `${plural(counts.breaking, 'breaking change')} ${counts.breaking === 1 ? 'requires' : 'require'} a new major version.`,
      suggestedVersion,
      proposedVersion,
      baseVersion,
      reviewRequired,
    };
  }

  if (level === 'minor') {
    const reviewNote =
      counts.risky > 0
        ? ` ${plural(counts.risky, 'risky change')} still ${counts.risky === 1 ? 'needs' : 'need'} a human call.`
        : '';
    return {
      level,
      label: 'Minor release recommended',
      summary: `No breaking changes. ${plural(counts.compatible, 'compatible change')} ${
        counts.compatible === 1 ? 'supports' : 'support'
      } a minor release.${reviewNote}`,
      suggestedVersion,
      proposedVersion,
      baseVersion,
      reviewRequired,
    };
  }

  if (level === 'patch') {
    const summary =
      counts.risky > 0
        ? `No breaking changes. ${plural(counts.risky, 'risky change')} ${
            counts.risky === 1 ? 'needs' : 'need'
          } a human call before shipping; keep the release to a patch.`
        : 'Documentation only. No contract behavior changed; ship as a patch.';
    return {
      level,
      label: 'Patch release recommended',
      summary,
      suggestedVersion,
      proposedVersion,
      baseVersion,
      reviewRequired,
    };
  }

  return {
    level,
    label: 'No contract changes',
    summary: 'The proposed contract matches the base contract. No version bump is needed.',
    suggestedVersion,
    proposedVersion,
    baseVersion,
    reviewRequired: false,
  };
}
