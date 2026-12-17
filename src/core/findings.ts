import type { Finding, FindingDraft, Impact } from './types';

const IMPACT_RANK: Record<Impact, number> = {
  breaking: 0,
  risky: 1,
  compatible: 2,
  docs: 3,
};

export function cleanInline(value: string, max = 160): string {
  const cleaned = value.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim();
  return cleaned.length > max ? `${cleaned.slice(0, max - 1)}…` : cleaned;
}

export function stableValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stableValue);
  if (typeof value === 'object' && value !== null) {
    const result: Record<string, unknown> = {};
    for (const key of Object.keys(value).sort()) {
      result[key] = stableValue((value as Record<string, unknown>)[key]);
    }
    return result;
  }
  return value;
}

export function canonicalJson(value: unknown): string {
  if (value === undefined) return 'undefined';
  const json = JSON.stringify(stableValue(value));
  return json === undefined ? String(value) : json;
}

export function previewValue(value: unknown, max = 160): string {
  const text = canonicalJson(value);
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

export function finalizeFindings(drafts: FindingDraft[]): Finding[] {
  const sorted = [...drafts].sort((a, b) => {
    return (
      IMPACT_RANK[a.impact] - IMPACT_RANK[b.impact] ||
      (a.operation ?? '').localeCompare(b.operation ?? '') ||
      a.location.localeCompare(b.location) ||
      a.ruleId.localeCompare(b.ruleId) ||
      a.title.localeCompare(b.title) ||
      a.detail.localeCompare(b.detail)
    );
  });

  return sorted.map((draft, index) => ({
    ...draft,
    id: `F-${String(index + 1).padStart(3, '0')}`,
  }));
}
