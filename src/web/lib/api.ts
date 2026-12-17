import type { CreateReviewInput, ReviewSummary, SavedReview } from '../../core/types';

export interface ApiIssue {
  path: string;
  message: string;
}

export class ApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly issues: ApiIssue[];

  constructor(code: string, message: string, status: number, issues: ApiIssue[] = []) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.issues = issues;
  }
}

interface ErrorPayload {
  error?: { code?: string; message?: string; issues?: unknown };
}

function normalizeIssues(raw: unknown): ApiIssue[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is { path?: unknown; message?: unknown } => typeof item === 'object' && item !== null)
    .map((item) => ({
      path: typeof item.path === 'string' ? item.path : '',
      message: typeof item.message === 'string' ? item.message : 'Invalid value.',
    }));
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, { credentials: 'same-origin', ...init });
  } catch {
    throw new ApiError(
      'NETWORK_ERROR',
      'Could not reach the local SpecJury server. Make sure it is running, then try again.',
      0,
    );
  }

  if (response.status === 204) return undefined as T;

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const error = (payload as ErrorPayload | null)?.error;
    throw new ApiError(
      typeof error?.code === 'string' ? error.code : 'REQUEST_FAILED',
      typeof error?.message === 'string' ? error.message : `The request failed (${response.status}).`,
      response.status,
      normalizeIssues(error?.issues),
    );
  }

  return payload as T;
}

export async function createReview(input: CreateReviewInput): Promise<SavedReview> {
  const data = await requestJson<{ review: SavedReview }>('/api/reviews', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  return data.review;
}

export async function listReviews(limit = 50): Promise<ReviewSummary[]> {
  const data = await requestJson<{ reviews: ReviewSummary[] }>(`/api/reviews?limit=${limit}`);
  return data.reviews;
}

export async function getReview(id: string): Promise<SavedReview> {
  const data = await requestJson<{ review: SavedReview }>(`/api/reviews/${encodeURIComponent(id)}`);
  return data.review;
}

export async function deleteReview(id: string): Promise<void> {
  await requestJson<void>(`/api/reviews/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export function reportUrl(id: string, format: 'markdown' | 'json'): string {
  return `/api/reviews/${encodeURIComponent(id)}/report?format=${format}`;
}
