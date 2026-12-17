import { HTTP_METHODS, type HttpMethod, type OpenApiDoc } from './types';

export interface OperationEntry {
  method: HttpMethod;
  path: string;
  key: string;
  operation: Record<string, unknown>;
  pathItem: Record<string, unknown>;
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function decodeToken(segment: string): string | undefined {
  try {
    return decodeURIComponent(segment).replace(/~1/g, '/').replace(/~0/g, '~');
  } catch {
    return undefined;
  }
}

export function resolvePointer(doc: OpenApiDoc, ref: string): unknown {
  if (!ref.startsWith('#/')) return undefined;
  let current: unknown = doc;
  for (const raw of ref.slice(2).split('/')) {
    const token = decodeToken(raw);
    if (token === undefined) return undefined;
    if (Array.isArray(current)) {
      if (!/^(0|[1-9]\d*)$/.test(token)) return undefined;
      current = current[Number(token)];
    } else if (isPlainObject(current)) {
      if (!Object.prototype.hasOwnProperty.call(current, token)) return undefined;
      current = current[token];
    } else {
      return undefined;
    }
  }
  return current;
}

export function resolveLocal(doc: OpenApiDoc, node: unknown): unknown {
  let current = node;
  const seen = new Set<string>();
  while (isPlainObject(current) && typeof current.$ref === 'string') {
    const ref = current.$ref;
    if (seen.has(ref)) return undefined;
    seen.add(ref);
    current = resolvePointer(doc, ref);
    if (current === undefined) return undefined;
  }
  return current;
}

export function collectOperations(doc: OpenApiDoc): OperationEntry[] {
  const paths = isPlainObject(doc.paths) ? doc.paths : {};
  const entries: OperationEntry[] = [];
  const methods = [...HTTP_METHODS].sort();

  for (const path of Object.keys(paths).sort()) {
    const pathItem = resolveLocal(doc, paths[path]);
    if (!isPlainObject(pathItem)) continue;
    for (const method of methods) {
      if (!Object.prototype.hasOwnProperty.call(pathItem, method)) continue;
      const operation = pathItem[method];
      if (!isPlainObject(operation)) continue;
      entries.push({
        method,
        path,
        key: `${method.toUpperCase()} ${path}`,
        operation,
        pathItem,
      });
    }
  }
  return entries;
}

export function operationLabel(method: string, path: string): string {
  return `${method.toUpperCase()} ${path}`;
}
