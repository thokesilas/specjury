import { parseDocument } from 'yaml';
import { SpecError } from './errors';
import { collectOperations, isPlainObject, resolvePointer } from './refs';
import type { OpenApiDoc, ParsedSpec } from './types';

const OPENAPI_VERSION = /^3\.(?:0|1)\.\d+(?:[-+][0-9A-Za-z.-]+)?$/;

function validation(message: string): never {
  throw new SpecError('VALIDATION', message);
}

function assertLocalRefsAndNoCycles(doc: OpenApiDoc): void {
  const stack = new Set<object>();

  const visit = (node: unknown, path: string): void => {
    if (Array.isArray(node) || isPlainObject(node)) {
      if (stack.has(node)) {
        throw new SpecError(
          'CYCLIC_ALIAS',
          `Cyclic YAML alias detected at ${path || 'document root'}. Use $ref for recursive structures instead.`,
        );
      }
      stack.add(node);
      if (isPlainObject(node) && Object.prototype.hasOwnProperty.call(node, '$ref')) {
        const ref = node.$ref;
        if (typeof ref !== 'string') {
          validation(`${path}.$ref must be a string.`);
        }
        if (!ref.startsWith('#/')) {
          throw new SpecError(
            'UNSUPPORTED_REF',
            `External $ref '${ref}' at ${path} is not supported. Bundle the spec into a single document first.`,
          );
        }
        if (resolvePointer(doc, ref) === undefined) {
          throw new SpecError(
            'DANGLING_REF',
            `Reference '${ref}' at ${path} does not resolve within this document.`,
          );
        }
      }
      if (Array.isArray(node)) {
        node.forEach((item, index) => visit(item, `${path}[${index}]`));
      } else {
        for (const [key, value] of Object.entries(node)) {
          visit(value, path ? `${path}.${key}` : key);
        }
      }
      stack.delete(node);
    }
  };

  visit(doc, '');
}

function validateDoc(doc: OpenApiDoc): void {
  const openapi = doc.openapi;
  if (openapi === undefined) {
    if (typeof doc.swagger === 'string') {
      throw new SpecError(
        'UNSUPPORTED_VERSION',
        `Swagger ${doc.swagger} is not supported. Convert the document to OpenAPI 3.0 or 3.1 first.`,
      );
    }
    validation("Missing required 'openapi' version string.");
  }
  if (typeof openapi !== 'string') validation("'openapi' must be a version string such as 3.0.3 or 3.1.0.");
  if (!OPENAPI_VERSION.test(openapi)) {
    throw new SpecError(
      'UNSUPPORTED_VERSION',
      `Unsupported OpenAPI version '${openapi}'. SpecJury supports OpenAPI 3.0.x and 3.1.x.`,
    );
  }

  if (!isPlainObject(doc.info)) validation('info must be an object with string title and version.');
  if (typeof doc.info.title !== 'string' || doc.info.title.trim() === '') {
    validation('info.title must be a non-empty string.');
  }
  if (typeof doc.info.version !== 'string' || doc.info.version.trim() === '') {
    validation('info.version must be a non-empty string. Quote numeric versions such as "1.0".');
  }

  if (doc.paths !== undefined && !isPlainObject(doc.paths)) {
    validation('paths must be an object keyed by URL path.');
  }
  const paths = isPlainObject(doc.paths) ? doc.paths : {};
  for (const [path, rawItem] of Object.entries(paths)) {
    if (!path.startsWith('/')) {
      validation(`Path key '${path}' must start with '/'.`);
    }
    if (isPlainObject(rawItem) && typeof rawItem.$ref === 'string') continue;
    if (!isPlainObject(rawItem)) {
      validation(`Path item '${path}' must be an object.`);
    }
    validatePathItem(path, rawItem);
  }

  if (doc.components !== undefined && !isPlainObject(doc.components)) {
    validation('components must be an object.');
  }
  if (isPlainObject(doc.components) && doc.components.schemas !== undefined && !isPlainObject(doc.components.schemas)) {
    validation('components.schemas must be an object.');
  }
}

function validatePathItem(path: string, pathItem: Record<string, unknown>): void {
  if (pathItem.parameters !== undefined && !Array.isArray(pathItem.parameters)) {
    validation(`parameters on path '${path}' must be an array.`);
  }
  for (const method of Object.keys(pathItem)) {
    const upper = method.toUpperCase();
    if (!['GET', 'PUT', 'POST', 'DELETE', 'OPTIONS', 'HEAD', 'PATCH', 'TRACE'].includes(upper)) continue;
    const operation = pathItem[method];
    if (!isPlainObject(operation)) {
      validation(`${upper} ${path} must be an operation object.`);
    }
    if (!isPlainObject(operation.responses) || Object.keys(operation.responses).length === 0) {
      validation(`${upper} ${path} must define a non-empty responses object.`);
    }
    if (operation.parameters !== undefined && !Array.isArray(operation.parameters)) {
      validation(`${upper} ${path} parameters must be an array.`);
    }
    if (operation.requestBody !== undefined && !isPlainObject(operation.requestBody)) {
      validation(`${upper} ${path} requestBody must be an object.`);
    }
  }
}

export function parseSpec(content: string): ParsedSpec {
  if (typeof content !== 'string' || content.trim() === '') {
    throw new SpecError('EMPTY_SPEC', 'The spec is empty. Paste an OpenAPI document or choose a file.');
  }

  const document = parseDocument(content, {
    uniqueKeys: true,
    prettyErrors: true,
  });

  if (document.errors.length > 0) {
    const first = document.errors[0];
    const position = first?.linePos?.[0];
    const rawReason = (first?.message ?? 'Unknown syntax error').split('\n')[0]?.trim() ?? 'Unknown syntax error';
    const reason = rawReason.replace(/\s+at line \d+, column \d+:?$/i, '').replace(/:$/, '');
    throw new SpecError('INVALID_SYNTAX', `YAML or JSON could not be parsed: ${reason}`, {
      line: position?.line,
      column: position?.col,
    });
  }

  let raw: unknown;
  try {
    raw = document.toJS({ maxAliasCount: 200 });
  } catch (error) {
    throw new SpecError(
      'INVALID_SYNTAX',
      `YAML could not be converted safely: ${error instanceof Error ? error.message : 'unknown error'}`,
    );
  }

  if (!isPlainObject(raw)) {
    throw new SpecError('INVALID_ROOT', 'The spec root must be an object, not a list or scalar value.');
  }

  assertLocalRefsAndNoCycles(raw);
  validateDoc(raw);

  const schemas = isPlainObject(raw.components) && isPlainObject(raw.components.schemas)
    ? raw.components.schemas
    : {};
  const info = raw.info as Record<string, unknown>;

  return {
    doc: raw,
    summary: {
      title: (info.title as string).trim(),
      version: (info.version as string).trim(),
      openapi: raw.openapi as string,
      operationCount: collectOperations(raw).length,
      schemaCount: Object.keys(schemas).length,
    },
  };
}
