export const IMPACTS = ['breaking', 'risky', 'compatible', 'docs'] as const;
export type Impact = (typeof IMPACTS)[number];

export const VERDICT_LEVELS = ['major', 'minor', 'patch', 'none'] as const;
export type VerdictLevel = (typeof VERDICT_LEVELS)[number];

export const HTTP_METHODS = [
  'get',
  'put',
  'post',
  'delete',
  'options',
  'head',
  'patch',
  'trace',
] as const;
export type HttpMethod = (typeof HTTP_METHODS)[number];

export type FindingArea =
  | 'operation'
  | 'request'
  | 'response'
  | 'schema'
  | 'security'
  | 'metadata'
  | 'server';

export type OpenApiDoc = Record<string, unknown>;

export interface SpecSummary {
  title: string;
  version: string;
  openapi: string;
  operationCount: number;
  schemaCount: number;
}

export interface ParsedSpec {
  doc: OpenApiDoc;
  summary: SpecSummary;
}

export interface Finding {
  id: string;
  ruleId: string;
  impact: Impact;
  area: FindingArea;
  operation: string | null;
  method: HttpMethod | null;
  path: string | null;
  location: string;
  title: string;
  detail: string;
  migration: string | null;
  before?: string;
  after?: string;
}

export type FindingDraft = Omit<Finding, 'id'>;

export interface ReviewCounts {
  total: number;
  breaking: number;
  risky: number;
  compatible: number;
  docs: number;
}

export interface ReviewChanges {
  operationsAdded: string[];
  operationsRemoved: string[];
  operationsChanged: number;
}

export interface ReviewVerdict {
  level: VerdictLevel;
  label: string;
  summary: string;
  suggestedVersion: string | null;
  proposedVersion: string;
  baseVersion: string;
  reviewRequired: boolean;
}

export interface ReviewResult {
  schemaVersion: 1;
  base: SpecSummary;
  head: SpecSummary;
  verdict: ReviewVerdict;
  counts: ReviewCounts;
  changes: ReviewChanges;
  findings: Finding[];
}

export interface ReviewSummary {
  id: string;
  createdAt: string;
  baseName: string;
  headName: string;
  title: string;
  verdict: VerdictLevel;
  verdictLabel: string;
  suggestedVersion: string | null;
  proposedVersion: string;
  counts: ReviewCounts;
}

export interface SavedReview extends ReviewSummary {
  result: ReviewResult;
}

export interface CreateReviewInput {
  base: { name: string; content: string };
  head: { name: string; content: string };
}
