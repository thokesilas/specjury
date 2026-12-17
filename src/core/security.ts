import { canonicalJson, previewValue, stableValue } from './findings';
import { collectOperations, isPlainObject, resolveLocal, type OperationEntry } from './refs';
import type { FindingDraft, OpenApiDoc } from './types';

export type AddFinding = (draft: FindingDraft) => void;

function hasOwn(value: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function canonicalRequirement(requirement: unknown): string {
  if (!isPlainObject(requirement)) return `invalid:${canonicalJson(requirement)}`;
  const entries = Object.keys(requirement)
    .sort()
    .map((scheme) => {
      const scopes = requirement[scheme];
      return [scheme, Array.isArray(scopes) ? [...scopes].map(String).sort() : scopes];
    });
  return JSON.stringify(entries);
}

function displayRequirement(canonical: string): string {
  if (canonical === '[]') return 'anonymous';
  try {
    const entries = JSON.parse(canonical) as Array<[string, unknown]>;
    if (!Array.isArray(entries)) return canonical;
    return entries
      .map(([scheme, scopes]) => {
        const scopeList = Array.isArray(scopes) ? scopes.map(String) : [];
        return scopeList.length > 0 ? `${scheme} (${scopeList.join(', ')})` : scheme;
      })
      .join(' + ');
  } catch {
    return canonical;
  }
}

function canonicalSet(requirements: unknown[]): Set<string> {
  if (requirements.length === 0) return new Set(['[]']);
  return new Set(requirements.map(canonicalRequirement));
}

function effectiveSecurity(doc: OpenApiDoc, entry: OperationEntry): unknown[] {
  if (Array.isArray(entry.operation.security)) return entry.operation.security;
  if (Array.isArray(doc.security)) return doc.security;
  return [];
}

export function diffOperationSecurity(
  baseDoc: OpenApiDoc,
  headDoc: OpenApiDoc,
  baseEntry: OperationEntry,
  headEntry: OperationEntry,
  add: AddFinding,
): void {
  const oldSet = canonicalSet(effectiveSecurity(baseDoc, baseEntry));
  const newSet = canonicalSet(effectiveSecurity(headDoc, headEntry));
  const oldKey = [...oldSet].sort();
  const newKey = [...newSet].sort();
  if (canonicalJson(oldKey) === canonicalJson(newKey)) return;

  const before = oldKey.map(displayRequirement).join(' | ');
  const after = newKey.map(displayRequirement).join(' | ');
  const removed = oldKey.filter((item) => !newSet.has(item));
  const added = newKey.filter((item) => !oldSet.has(item));
  const acceptsAnonymous = newSet.has('[]');
  const everyOldOptionKept = oldKey.every((item) => newSet.has(item));
  const isCompatible = acceptsAnonymous || (everyOldOptionKept && added.length > 0);

  if (isCompatible) {
    const title = acceptsAnonymous && !oldSet.has('[]')
      ? 'Authentication relaxed to allow anonymous access'
      : 'Authentication options expanded';
    const detail = acceptsAnonymous && !oldSet.has('[]')
      ? 'Anonymous access is now accepted. Existing authenticated clients can keep sending their credentials.'
      : 'New authentication alternatives were added. Existing clients can keep using their current credentials.';
    add({
      ruleId: 'security.requirement.changed',
      impact: 'compatible',
      title,
      detail,
      migration: null,
      area: 'security',
      operation: baseEntry.key,
      method: baseEntry.method,
      path: baseEntry.path,
      location: `${baseEntry.key} · security`,
      before,
      after,
    });
    return;
  }

  add({
    ruleId: 'security.requirement.changed',
    impact: 'breaking',
    title: 'Authentication requirements changed',
    detail: `Authentication requirements or scopes changed. Removed or altered options: ${
      removed.map(displayRequirement).join(' | ') || 'none'
    }. Added options: ${added.map(displayRequirement).join(' | ') || 'none'}.`,
    migration:
      'Keep accepting the previous authentication option during migration, or release the stricter requirement in a major version.',
    area: 'security',
    operation: baseEntry.key,
    method: baseEntry.method,
    path: baseEntry.path,
    location: `${baseEntry.key} · security`,
    before,
    after,
  });
}

const SCHEME_DOC_KEYS = new Set(['description', 'bearerFormat']);

function schemeCore(scheme: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(scheme)) {
    if (!SCHEME_DOC_KEYS.has(key)) result[key] = value;
  }
  return result;
}

function schemeDocs(scheme: Record<string, unknown>): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const key of SCHEME_DOC_KEYS) {
    if (hasOwn(scheme, key)) result[key] = scheme[key];
  }
  return result;
}

function referencedSchemeNames(doc: OpenApiDoc): Set<string> {
  const names = new Set<string>();
  for (const entry of collectOperations(doc)) {
    const effective = Array.isArray(entry.operation.security)
      ? entry.operation.security
      : Array.isArray(doc.security)
        ? doc.security
        : [];
    for (const requirement of effective) {
      if (!isPlainObject(requirement)) continue;
      for (const scheme of Object.keys(requirement)) names.add(scheme);
    }
  }
  return names;
}

function resolvedSchemeMap(doc: OpenApiDoc): Map<string, Record<string, unknown>> {
  const result = new Map<string, Record<string, unknown>>();
  if (!isPlainObject(doc.components) || !isPlainObject(doc.components.securitySchemes)) return result;
  for (const name of Object.keys(doc.components.securitySchemes).sort()) {
    const resolved = resolveLocal(doc, doc.components.securitySchemes[name]);
    if (isPlainObject(resolved)) result.set(name, resolved);
  }
  return result;
}

export function diffSecuritySchemes(baseDoc: OpenApiDoc, headDoc: OpenApiDoc, add: AddFinding): void {
  const oldSchemes = resolvedSchemeMap(baseDoc);
  const newSchemes = resolvedSchemeMap(headDoc);
  const referencedInHead = referencedSchemeNames(headDoc);
  const names = [...new Set([...oldSchemes.keys(), ...newSchemes.keys()])].sort();

  for (const name of names) {
    const oldScheme = oldSchemes.get(name);
    const newScheme = newSchemes.get(name);
    const location = `components.securitySchemes.${name}`;

    if (oldScheme && !newScheme) {
      const stillReferenced = referencedInHead.has(name);
      add({
        ruleId: 'security.scheme.removed',
        impact: stillReferenced ? 'breaking' : 'compatible',
        title: `Removed security scheme '${name}'`,
        detail: stillReferenced
          ? `Security scheme '${name}' is no longer defined, but an operation still references it.`
          : `Security scheme '${name}' is no longer defined, and no operation in the proposed spec requires it.`,
        migration: stillReferenced
          ? 'Restore the scheme definition or update the operation security requirements before shipping.'
          : null,
        area: 'security',
        operation: null,
        method: null,
        path: null,
        location,
      });
      continue;
    }

    if (!oldScheme && newScheme) {
      add({
        ruleId: 'security.scheme.added',
        impact: 'compatible',
        title: `Added security scheme '${name}'`,
        detail: `Security scheme '${name}' is now available.`,
        migration: null,
        area: 'security',
        operation: null,
        method: null,
        path: null,
        location,
        after: newScheme.type === undefined ? undefined : String(newScheme.type),
      });
      continue;
    }

    if (!oldScheme || !newScheme) continue;

    if (canonicalJson(schemeCore(oldScheme)) !== canonicalJson(schemeCore(newScheme))) {
      add({
        ruleId: 'security.scheme.changed',
        impact: 'breaking',
        title: `Security scheme '${name}' changed`,
        detail: `Security scheme '${name}' changed its definition. Clients configured for the previous scheme may no longer authenticate.`,
        migration: 'Keep the old scheme active alongside the new one during migration, or release the change in a major version.',
        area: 'security',
        operation: null,
        method: null,
        path: null,
        location,
        before: previewValue(stableValue(schemeCore(oldScheme)), 160),
        after: previewValue(stableValue(schemeCore(newScheme)), 160),
      });
    } else if (canonicalJson(schemeDocs(oldScheme)) !== canonicalJson(schemeDocs(newScheme))) {
      add({
        ruleId: 'security.scheme.docs.changed',
        impact: 'docs',
        title: `Docs updated for security scheme '${name}'`,
        detail: `Documentation for security scheme '${name}' changed.`,
        migration: null,
        area: 'security',
        operation: null,
        method: null,
        path: null,
        location,
      });
    }
  }
}
