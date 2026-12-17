import type { ReviewResult, ReviewSummary } from './types';

export function buildReviewSummary(
  id: string,
  createdAt: string,
  baseName: string,
  headName: string,
  result: ReviewResult,
): ReviewSummary {
  return {
    id,
    createdAt,
    baseName,
    headName,
    title: result.base.title,
    verdict: result.verdict.level,
    verdictLabel: result.verdict.label,
    suggestedVersion: result.verdict.suggestedVersion,
    proposedVersion: result.verdict.proposedVersion,
    counts: { ...result.counts },
  };
}
