import { compareSpecs } from '../../core/diff';
import { DEMO_BASE_SPEC, DEMO_HEAD_SPEC } from '../../core/demo';
import { parseSpec } from '../../core/parse';
import type { ReviewResult } from '../../core/types';

let cached: ReviewResult | null = null;

export function getDemoReview(): ReviewResult {
  if (!cached) {
    cached = compareSpecs(parseSpec(DEMO_BASE_SPEC), parseSpec(DEMO_HEAD_SPEC));
  }
  return cached;
}
