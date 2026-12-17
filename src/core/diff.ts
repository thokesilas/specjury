import { canonicalJson, finalizeFindings, previewValue } from './findings';
import { collectOperations, isPlainObject, resolveLocal, type OperationEntry } from './refs';
import {
  createSchemaEnv,
  diffSchema,
  type SchemaEnv,
  type SchemaMode,
  type SchemaTarget,
} from './schema-diff';
import { diffOperationSecurity, diffSecuritySchemes, type AddFinding } from './security';
import type {
  FindingArea,
  FindingDraft,
  OpenApiDoc,
  ParsedSpec,
  ReviewResult,
  SpecSummary,
} from './types';
import { buildVerdict, countFindings, verdictLevelFor } from './verdict';

interface DiffEnv {
  baseDoc: OpenApiDoc;
  headDoc: OpenApiDoc;
  add: AddFinding;
  schemaEnv: SchemaEnv;
}

function hasOwn(value: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function valuesDiffer(a: unknown, b: unknown): boolean {
  return canonicalJson(a) !== canonicalJson(b);
}

function changedKeys(a: Record<string, unknown>, b: Record<string, unknown>, keys: readonly string[]): string[] {
  return keys.filter((key) => valuesDiffer(a[key], b[key]));
}

function capitalize(value: string): string {
  return value.length > 0 ? `${value[0]?.toUpperCase()}${value.slice(1)}` : value;
}

export function compareSpecs(base: ParsedSpec, head: ParsedSpec): ReviewResult {
  const drafts: FindingDraft[] = [];
  const add: AddFinding = (draft) => {
    drafts.push(draft);
  };
  const env: DiffEnv = {
    baseDoc: base.doc,
    headDoc: head.doc,
    add,
    schemaEnv: createSchemaEnv(base.doc, head.doc, add),
  };

  diffMetadata(env);
  diffSecuritySchemes(base.doc, head.doc, add);

  const baseOps = collectOperations(base.doc);
  const headOps = collectOperations(head.doc);
  const baseMap = new Map(baseOps.map((entry) => [entry.key, entry]));
  const headMap = new Map(headOps.map((entry) => [entry.key, entry]));
  const operationsAdded = headOps.filter((entry) => !baseMap.has(entry.key)).map((entry) => entry.key);
  const operationsRemoved = baseOps.filter((entry) => !headMap.has(entry.key)).map((entry) => entry.key);

  for (const key of operationsRemoved) {
    const entry = baseMap.get(key) as OperationEntry;
    add({
      ruleId: 'operation.removed',
      impact: 'breaking',
      area: 'operation',
      operation: key,
      method: entry.method,
      path: entry.path,
      location: key,
      title: `Removed ${key}`,
      detail: `Existing clients calling ${key} will receive no matching contract.`,
      migration: 'Keep the operation available, or announce a deprecation window before removing it.',
    });
  }

  for (const key of operationsAdded) {
    const entry = headMap.get(key) as OperationEntry;
    add({
      ruleId: 'operation.added',
      impact: 'compatible',
      area: 'operation',
      operation: key,
      method: entry.method,
      path: entry.path,
      location: key,
      title: `Added ${key}`,
      detail: `New operation available to consumers at ${key}.`,
      migration: null,
    });
  }

  const commonKeys = [...baseMap.keys()].filter((key) => headMap.has(key)).sort();
  for (const key of commonKeys) {
    diffOperation(env, baseMap.get(key) as OperationEntry, headMap.get(key) as OperationEntry);
  }

  const findings = finalizeFindings(drafts);
  const counts = countFindings(findings);
  const level = verdictLevelFor(counts);
  const verdict = buildVerdict(level, base.summary.version, head.summary.version, counts);
  const commonSet = new Set(commonKeys);
  const operationsChanged = new Set(
    findings
      .filter((finding) => finding.operation !== null && commonSet.has(finding.operation))
      .map((finding) => finding.operation as string),
  ).size;

  return {
    schemaVersion: 1,
    base: { ...base.summary },
    head: { ...head.summary },
    verdict,
    counts,
    changes: { operationsAdded, operationsRemoved, operationsChanged },
    findings,
  };
}

function diffMetadata(env: DiffEnv): void {
  const { baseDoc, headDoc, add } = env;

  if (typeof baseDoc.openapi === 'string' && typeof headDoc.openapi === 'string' && baseDoc.openapi !== headDoc.openapi) {
    add({
      ruleId: 'spec.openapi.changed',
      impact: 'risky',
      area: 'metadata',
      operation: null,
      method: null,
      path: null,
      location: 'openapi',
      title: 'OpenAPI dialect changed',
      detail: `OpenAPI version changed from ${baseDoc.openapi} to ${headDoc.openapi}. Re-run generators and validators against the new dialect.`,
      migration: `Regenerate clients and validators with ${headDoc.openapi}-aware tooling, or keep the previous dialect.`,
      before: baseDoc.openapi,
      after: headDoc.openapi,
    });
  }

  const baseInfo = isPlainObject(baseDoc.info) ? baseDoc.info : {};
  const headInfo = isPlainObject(headDoc.info) ? headDoc.info : {};

  if (typeof baseInfo.title === 'string' && typeof headInfo.title === 'string' && baseInfo.title !== headInfo.title) {
    add({
      ruleId: 'spec.info.title.changed',
      impact: 'docs',
      area: 'metadata',
      operation: null,
      method: null,
      path: null,
      location: 'info.title',
      title: 'API title changed',
      detail: `API title changed from '${previewValue(baseInfo.title, 80)}' to '${previewValue(headInfo.title, 80)}'.`,
      migration: null,
      before: baseInfo.title,
      after: headInfo.title,
    });
  }

  if (typeof baseInfo.version === 'string' && typeof headInfo.version === 'string' && baseInfo.version !== headInfo.version) {
    add({
      ruleId: 'spec.info.version.changed',
      impact: 'docs',
      area: 'metadata',
      operation: null,
      method: null,
      path: null,
      location: 'info.version',
      title: 'Documented API version changed',
      detail: `info.version changed from '${baseInfo.version}' to '${headInfo.version}'. The verdict is computed from contract changes; this label does not override it.`,
      migration: null,
      before: baseInfo.version,
      after: headInfo.version,
    });
  }

  const infoDetailKeys = [...new Set([...Object.keys(baseInfo), ...Object.keys(headInfo)])]
    .filter((key) => !['title', 'version'].includes(key))
    .sort();
  const changedInfo = infoDetailKeys.filter((key) => valuesDiffer(baseInfo[key], headInfo[key]));
  if (changedInfo.length > 0) {
    add({
      ruleId: 'spec.info.details.changed',
      impact: 'docs',
      area: 'metadata',
      operation: null,
      method: null,
      path: null,
      location: 'info',
      title: 'API metadata updated',
      detail: `Info metadata changed (${changedInfo.join(', ')}).`,
      migration: null,
    });
  }

  if (valuesDiffer(baseDoc.tags, headDoc.tags)) {
    add({
      ruleId: 'spec.tags.changed',
      impact: 'docs',
      area: 'metadata',
      operation: null,
      method: null,
      path: null,
      location: 'tags',
      title: 'Top-level tags changed',
      detail: 'Top-level tag metadata changed.',
      migration: null,
    });
  }

  if (valuesDiffer(baseDoc.externalDocs, headDoc.externalDocs)) {
    add({
      ruleId: 'spec.externalDocs.changed',
      impact: 'docs',
      area: 'metadata',
      operation: null,
      method: null,
      path: null,
      location: 'externalDocs',
      title: 'External documentation link changed',
      detail: 'The top-level externalDocs target changed.',
      migration: null,
    });
  }

  diffServers(env);
}

interface ServerEntry {
  url: string;
  description: string | undefined;
  variables: unknown;
}

function serversOf(doc: OpenApiDoc): ServerEntry[] {
  const raw = Array.isArray(doc.servers) && doc.servers.length > 0 ? doc.servers : [{ url: '/' }];
  const entries: ServerEntry[] = [];
  for (const item of raw) {
    if (!isPlainObject(item) || typeof item.url !== 'string' || item.url === '') continue;
    entries.push({
      url: item.url,
      description: typeof item.description === 'string' ? item.description : undefined,
      variables: item.variables,
    });
  }
  return entries.length > 0 ? entries : [{ url: '/', description: undefined, variables: undefined }];
}

function diffServers(env: DiffEnv): void {
  const { add } = env;
  const baseServers = serversOf(env.baseDoc);
  const headServers = serversOf(env.headDoc);
  const baseByUrl = new Map(baseServers.map((server) => [server.url, server]));
  const headByUrl = new Map(headServers.map((server) => [server.url, server]));

  for (const server of baseServers) {
    if (headByUrl.has(server.url)) continue;
    add({
      ruleId: 'server.removed',
      impact: 'risky',
      area: 'server',
      operation: null,
      method: null,
      path: null,
      location: `servers (${server.url})`,
      title: `Server URL removed: ${server.url}`,
      detail: `Clients using '${server.url}' as their base URL must switch.`,
      migration: 'Keep the previous server available during migration, or document the new base URL in release notes.',
      before: server.url,
    });
  }

  for (const server of headServers) {
    if (baseByUrl.has(server.url)) continue;
    add({
      ruleId: 'server.added',
      impact: 'compatible',
      area: 'server',
      operation: null,
      method: null,
      path: null,
      location: `servers (${server.url})`,
      title: `Server URL added: ${server.url}`,
      detail: `A new server URL '${server.url}' is available.`,
      migration: null,
      after: server.url,
    });
  }

  const oldDefault = baseServers[0]?.url ?? '/';
  const newDefault = headServers[0]?.url ?? '/';
  if (oldDefault !== newDefault) {
    add({
      ruleId: 'server.default.changed',
      impact: 'risky',
      area: 'server',
      operation: null,
      method: null,
      path: null,
      location: 'servers[0]',
      title: 'Default server changed',
      detail: `The default (first) server changed from '${oldDefault}' to '${newDefault}'.`,
      migration: 'Confirm clients use an explicitly configured base URL before changing the default.',
      before: oldDefault,
      after: newDefault,
    });
  }

  for (const server of baseServers) {
    const headServer = headByUrl.get(server.url);
    if (!headServer) continue;
    if (valuesDiffer(server.variables, headServer.variables)) {
      add({
        ruleId: 'server.variables.changed',
        impact: 'risky',
        area: 'server',
        operation: null,
        method: null,
        path: null,
        location: `servers (${server.url})`,
        title: `Server variables changed for ${server.url}`,
        detail: 'Server variable defaults, enums, or descriptions changed. Client base URL templates may resolve differently.',
        migration: 'Keep previous variable defaults and values during migration, or announce the template change.',
        ...(server.variables !== undefined ? { before: previewValue(server.variables, 120) } : {}),
        ...(headServer.variables !== undefined ? { after: previewValue(headServer.variables, 120) } : {}),
      });
    } else if (server.description !== headServer.description) {
      add({
        ruleId: 'server.docs.changed',
        impact: 'docs',
        area: 'server',
        operation: null,
        method: null,
        path: null,
        location: `servers (${server.url})`,
        title: `Server description updated for ${server.url}`,
        detail: 'The server description changed.',
        migration: null,
      });
    }
  }
}

function diffOperation(env: DiffEnv, baseEntry: OperationEntry, headEntry: OperationEntry): void {
  const { add } = env;
  const { key, method, path } = baseEntry;
  const oldOp = baseEntry.operation;
  const newOp = headEntry.operation;

  if (valuesDiffer(oldOp.operationId, newOp.operationId)) {
    add({
      ruleId: 'operation.operationId.changed',
      impact: 'risky',
      area: 'operation',
      operation: key,
      method,
      path,
      location: `${key} · operationId`,
      title: 'Operation ID changed',
      detail: `operationId changed from ${oldOp.operationId === undefined ? 'unset' : `'${previewValue(oldOp.operationId, 80)}'`} to ${
        newOp.operationId === undefined ? 'unset' : `'${previewValue(newOp.operationId, 80)}'`
      }. Generated SDK method names may change.`,
      migration: 'Keep the previous operationId or regenerate client SDKs and release them with the change.',
      ...(oldOp.operationId !== undefined ? { before: previewValue(oldOp.operationId, 80) } : {}),
      ...(newOp.operationId !== undefined ? { after: previewValue(newOp.operationId, 80) } : {}),
    });
  }

  const oldDeprecated = oldOp.deprecated === true;
  const newDeprecated = newOp.deprecated === true;
  if (oldDeprecated !== newDeprecated) {
    add({
      ruleId: 'operation.deprecated.changed',
      impact: newDeprecated ? 'risky' : 'compatible',
      area: 'operation',
      operation: key,
      method,
      path,
      location: `${key} · deprecated`,
      title: newDeprecated ? 'Operation deprecated' : 'Operation undeprecated',
      detail: newDeprecated ? `${key} is now marked deprecated.` : `${key} is no longer marked deprecated.`,
      migration: newDeprecated ? 'Publish a sunset date and migration path before removing this operation.' : null,
    });
  }

  const opDocKeys = ['summary', 'description', 'tags', 'externalDocs'] as const;
  const docsChanged = changedKeys(oldOp, newOp, opDocKeys);
  if (docsChanged.length > 0) {
    add({
      ruleId: 'operation.docs.changed',
      impact: 'docs',
      area: 'operation',
      operation: key,
      method,
      path,
      location: `${key} · docs`,
      title: 'Operation documentation updated',
      detail: `Operation documentation changed (${docsChanged.join(', ')}).`,
      migration: null,
    });
  }

  if (valuesDiffer(oldOp.servers, newOp.servers)) {
    add({
      ruleId: 'operation.servers.changed',
      impact: 'risky',
      area: 'server',
      operation: key,
      method,
      path,
      location: `${key} · servers`,
      title: 'Operation-level servers changed',
      detail: 'The server list specific to this operation changed; review client base URLs manually.',
      migration: 'Confirm generated clients use the intended base URL for this operation.',
    });
  }

  diffParameters(env, baseEntry, headEntry);
  diffRequestBody(env, baseEntry, headEntry);
  diffResponses(env, baseEntry, headEntry);
  diffOperationSecurity(env.baseDoc, env.headDoc, baseEntry, headEntry, add);
}

function parameterMap(doc: OpenApiDoc, entry: OperationEntry): Map<string, Record<string, unknown>> {
  const result = new Map<string, Record<string, unknown>>();
  const ingest = (list: unknown): void => {
    if (!Array.isArray(list)) return;
    for (const raw of list) {
      const resolved = resolveLocal(doc, raw);
      if (!isPlainObject(resolved)) continue;
      if (typeof resolved.name !== 'string' || typeof resolved.in !== 'string') continue;
      result.set(`${resolved.in}:${resolved.name}`, resolved);
    }
  };
  ingest(entry.pathItem.parameters);
  ingest(entry.operation.parameters);
  return result;
}

function parameterRoot(inName: string, name: string): string {
  return `${inName} parameter '${name}'`;
}

function diffParameters(env: DiffEnv, baseEntry: OperationEntry, headEntry: OperationEntry): void {
  const { add, baseDoc, headDoc } = env;
  const { key, method, path } = baseEntry;
  const oldParams = parameterMap(baseDoc, baseEntry);
  const newParams = parameterMap(headDoc, headEntry);
  const paramKeys = [...new Set([...oldParams.keys(), ...newParams.keys()])].sort();

  for (const paramKey of paramKeys) {
    const oldParam = oldParams.get(paramKey);
    const newParam = newParams.get(paramKey);
    const inName = (oldParam?.in ?? newParam?.in) as string;
    const name = (oldParam?.name ?? newParam?.name) as string;
    const location = `${key} · ${inName} '${name}'`;
    const root = parameterRoot(inName, name);
    const baseDraft = {
      area: 'request' as FindingArea,
      operation: key,
      method,
      path,
    };

    if (oldParam && !newParam) {
      add({
        ...baseDraft,
        ruleId: 'parameter.removed',
        impact: 'breaking',
        location,
        title: `Removed ${inName} parameter '${name}'`,
        detail: `The ${inName} parameter '${name}' is no longer documented.`,
        migration: `Keep accepting '${name}' (ignoring it if needed), or remove it only in a major release.`,
      });
      continue;
    }

    if (!oldParam && newParam) {
      const required = newParam.required === true || inName === 'path';
      if (required) {
        add({
          ...baseDraft,
          ruleId: 'parameter.required.added',
          impact: 'breaking',
          location,
          title: `Required ${inName} parameter '${name}' added`,
          detail: `A new required ${inName} parameter '${name}' is now part of the request.`,
          migration: `Make '${name}' optional, or release the new requirement in a major version.`,
        });
      } else {
        add({
          ...baseDraft,
          ruleId: 'parameter.added',
          impact: 'compatible',
          location,
          title: `Optional ${inName} parameter '${name}' added`,
          detail: `A new optional ${inName} parameter '${name}' is available.`,
          migration: null,
        });
      }
      continue;
    }

    if (!oldParam || !newParam) continue;

    const oldRequired = inName === 'path' || oldParam.required === true;
    const newRequired = inName === 'path' || newParam.required === true;
    if (oldRequired !== newRequired) {
      if (newRequired) {
        add({
          ...baseDraft,
          ruleId: 'parameter.required.changed',
          impact: 'breaking',
          location,
          title: `${capitalize(inName)} parameter '${name}' is now required`,
          detail: `The ${inName} parameter '${name}' changed from optional to required.`,
          migration: `Make '${name}' optional, or release the new requirement in a major version.`,
        });
      } else {
        add({
          ...baseDraft,
          ruleId: 'parameter.required.changed',
          impact: 'compatible',
          location,
          title: `${capitalize(inName)} parameter '${name}' is now optional`,
          detail: `The ${inName} parameter '${name}' is no longer required.`,
          migration: null,
        });
      }
    }

    const serializationKeys = ['style', 'explode', 'allowReserved', 'allowEmptyValue'] as const;
    const serialization = changedKeys(oldParam, newParam, serializationKeys);
    if (serialization.length > 0) {
      add({
        ...baseDraft,
        ruleId: 'parameter.serialization.changed',
        impact: 'risky',
        location,
        title: `Serialization of ${inName} parameter '${name}' changed`,
        detail: `Parameter serialization changed (${serialization.join(', ')}).`,
        migration: `Confirm every client encodes '${name}' the same way, or keep the previous serialization.`,
      });
    }

    const oldDep = oldParam.deprecated === true;
    const newDep = newParam.deprecated === true;
    if (oldDep !== newDep) {
      add({
        ...baseDraft,
        ruleId: 'parameter.deprecated.changed',
        impact: newDep ? 'risky' : 'compatible',
        location,
        title: newDep
          ? `${capitalize(inName)} parameter '${name}' deprecated`
          : `${capitalize(inName)} parameter '${name}' undeprecated`,
        detail: newDep
          ? `The ${inName} parameter '${name}' is now marked deprecated.`
          : `The ${inName} parameter '${name}' is no longer marked deprecated.`,
        migration: newDep ? `Publish a replacement for '${name}' and a sunset plan.` : null,
      });
    }

    const docs = changedKeys(oldParam, newParam, ['description', 'example', 'examples'] as const);
    if (docs.length > 0) {
      add({
        ...baseDraft,
        ruleId: 'parameter.docs.changed',
        impact: 'docs',
        location: `${location} · docs`,
        title: `Docs updated for ${inName} parameter '${name}'`,
        detail: `Parameter documentation changed (${docs.join(', ')}).`,
        migration: null,
      });
    }

    const oldHasSchema = hasOwn(oldParam, 'schema');
    const newHasSchema = hasOwn(newParam, 'schema');
    const oldHasContent = isPlainObject(oldParam.content);
    const newHasContent = isPlainObject(newParam.content);

    if (oldHasSchema && newHasSchema) {
      const target: SchemaTarget = {
        operation: key,
        method,
        path,
        mode: 'request',
        area: 'request',
        root,
        locationBase: location,
      };
      diffSchema(env.schemaEnv, oldParam.schema, newParam.schema, target);
    } else if (oldHasSchema !== newHasSchema && !oldHasContent && !newHasContent) {
      const schemaAdded = newHasSchema;
      add({
        ...baseDraft,
        ruleId: 'schema.structure.changed',
        impact: schemaAdded ? 'breaking' : 'compatible',
        location: `${location} · schema`,
        title: `${capitalize(root)} schema ${schemaAdded ? 'added' : 'removed'}`,
        detail: schemaAdded
          ? `A schema was added to the ${inName} parameter '${name}', restricting accepted values.`
          : `The schema was removed from the ${inName} parameter '${name}', relaxing accepted values.`,
        migration: schemaAdded
          ? `Keep accepting unconstrained '${name}' values, or release the new schema in a major version.`
          : null,
      });
    } else if (!oldHasSchema && !newHasSchema && (oldHasContent || newHasContent)) {
      add({
        ...baseDraft,
        ruleId: 'parameter.serialization.changed',
        impact: 'risky',
        location,
        title: `Representation of ${inName} parameter '${name}' changed`,
        detail: 'The parameter uses content-based serialization or changed between schema and content forms.',
        migration: `Confirm every client encodes '${name}' the same way, or keep the previous parameter representation.`,
      });
    }

    if (oldHasContent && newHasContent) {
      diffContent(env, oldParam.content, newParam.content, {
        operation: key,
        method,
        path,
        mode: 'request',
        area: 'request',
        label: capitalize(root),
        locationBase: `${location} · content`,
        mediaNoun: 'request media type',
      });
    }
  }
}

function diffRequestBody(env: DiffEnv, baseEntry: OperationEntry, headEntry: OperationEntry): void {
  const { add, baseDoc, headDoc } = env;
  const { key, method, path } = baseEntry;
  const baseDraft = { area: 'request' as FindingArea, operation: key, method, path };
  const oldRaw = baseEntry.operation.requestBody;
  const newRaw = headEntry.operation.requestBody;
  const oldBody = resolveLocal(baseDoc, oldRaw);
  const newBody = resolveLocal(headDoc, newRaw);
  const oldPresent = isPlainObject(oldBody);
  const newPresent = isPlainObject(newBody);
  const location = `${key} · requestBody`;

  if (!oldPresent && !newPresent) return;

  if (!oldPresent && newPresent) {
    const body = newBody as Record<string, unknown>;
    if (body.required === true) {
      add({
        ...baseDraft,
        ruleId: 'request.body.required.added',
        impact: 'breaking',
        location,
        title: 'Required request body added',
        detail: 'The operation now requires a request body.',
        migration: 'Make the request body optional, or release the new requirement in a major version.',
      });
    } else {
      add({
        ...baseDraft,
        ruleId: 'request.body.added',
        impact: 'compatible',
        location,
        title: 'Optional request body added',
        detail: 'The operation now accepts an optional request body.',
        migration: null,
      });
    }
    return;
  }

  if (oldPresent && !newPresent) {
    add({
      ...baseDraft,
      ruleId: 'request.body.removed',
      impact: 'breaking',
      location,
      title: 'Request body removed',
      detail: 'The operation no longer accepts a request body.',
      migration: 'Keep accepting the request body during a deprecation window, or remove it in a major release.',
    });
    return;
  }

  const oldRecord = oldBody as Record<string, unknown>;
  const newRecord = newBody as Record<string, unknown>;
  const oldRequired = oldRecord.required === true;
  const newRequired = newRecord.required === true;
  if (oldRequired !== newRequired) {
    if (newRequired) {
      add({
        ...baseDraft,
        ruleId: 'request.body.required.changed',
        impact: 'breaking',
        location,
        title: 'Request body is now required',
        detail: 'The request body changed from optional to required.',
        migration: 'Keep the request body optional, or release the new requirement in a major version.',
      });
    } else {
      add({
        ...baseDraft,
        ruleId: 'request.body.required.changed',
        impact: 'compatible',
        location,
        title: 'Request body is now optional',
        detail: 'The request body is no longer required.',
        migration: null,
      });
    }
  }

  const docs = changedKeys(oldRecord, newRecord, ['description', 'example', 'examples'] as const);
  if (docs.length > 0) {
    add({
      ...baseDraft,
      ruleId: 'request.body.docs.changed',
      impact: 'docs',
      location: `${location} · docs`,
      title: 'Request body documentation updated',
      detail: `Request body documentation changed (${docs.join(', ')}).`,
      migration: null,
    });
  }

  diffContent(env, oldRecord.content, newRecord.content, {
    operation: key,
    method,
    path,
    mode: 'request',
    area: 'request',
    label: 'Request body',
    locationBase: location,
    mediaNoun: 'request media type',
  });
}

interface ContentOptions {
  operation: string;
  method: OperationEntry['method'];
  path: string;
  mode: SchemaMode;
  area: FindingArea;
  label: string;
  locationBase: string;
  mediaNoun: string;
  schemaEnv?: SchemaEnv;
}

function diffContent(
  env: DiffEnv,
  oldContentRaw: unknown,
  newContentRaw: unknown,
  opts: ContentOptions,
): void {
  const { add } = env;
  const schemaEnv = opts.schemaEnv ?? env.schemaEnv;
  const oldContent = isPlainObject(oldContentRaw) ? oldContentRaw : {};
  const newContent = isPlainObject(newContentRaw) ? newContentRaw : {};
  const mediaTypes = [...new Set([...Object.keys(oldContent), ...Object.keys(newContent)])].sort();

  for (const media of mediaTypes) {
    const oldHas = hasOwn(oldContent, media);
    const newHas = hasOwn(newContent, media);
    const mediaLocation = `${opts.locationBase} · ${media}`;
    const baseDraft = {
      area: opts.area,
      operation: opts.operation,
      method: opts.method,
      path: opts.path,
      location: mediaLocation,
    };

    if (oldHas && !newHas) {
      add({
        ...baseDraft,
        ruleId: 'content.mediaType.removed',
        impact: 'breaking',
        title: `Removed ${media} ${opts.mediaNoun}`,
        detail: `${media} is no longer documented for ${opts.label}.`,
        migration: `Keep supporting ${media} during a deprecation window, or remove it in a major release.`,
      });
      continue;
    }

    if (!oldHas && newHas) {
      add({
        ...baseDraft,
        ruleId: 'content.mediaType.added',
        impact: 'compatible',
        title: `Added ${media} ${opts.mediaNoun}`,
        detail: `${media} is now documented for ${opts.label}.`,
        migration: null,
      });
      continue;
    }

    const oldMedia = resolveLocal(env.baseDoc, oldContent[media]);
    const newMedia = resolveLocal(env.headDoc, newContent[media]);
    if (!isPlainObject(oldMedia) || !isPlainObject(newMedia)) {
      if (valuesDiffer(oldMedia, newMedia)) {
        add({
          ...baseDraft,
          ruleId: 'content.structure.changed',
          impact: 'risky',
          title: `Structure changed for ${media} ${opts.mediaNoun}`,
          detail: 'The media type definition is not a plain object, and it changed. Review it manually.',
          migration: `Review the ${media} definition before shipping.`,
        });
      }
      continue;
    }

    const contentDocs = changedKeys(oldMedia, newMedia, ['example', 'examples'] as const);
    if (contentDocs.length > 0) {
      add({
        ...baseDraft,
        ruleId: 'content.docs.changed',
        impact: 'docs',
        location: `${mediaLocation} · docs`,
        title: `Examples updated for ${media}`,
        detail: `Media type documentation changed (${contentDocs.join(', ')}).`,
        migration: null,
      });
    }

    if (valuesDiffer(oldMedia.encoding, newMedia.encoding)) {
      add({
        ...baseDraft,
        ruleId: 'content.encoding.changed',
        impact: 'risky',
        title: `Encoding changed for ${media}`,
        detail: `Content encoding metadata changed for ${media}; review clients that serialize or parse it.`,
        migration: `Confirm clients encode and decode ${media} the same way, or keep the previous encoding.`,
      });
    }

    const oldHasSchema = hasOwn(oldMedia, 'schema');
    const newHasSchema = hasOwn(newMedia, 'schema');
    const schemaRoot = `${opts.label} (${media})`;

    if (oldHasSchema && newHasSchema) {
      const target: SchemaTarget = {
        operation: opts.operation,
        method: opts.method,
        path: opts.path,
        mode: opts.mode,
        area: opts.area,
        root: schemaRoot,
        locationBase: mediaLocation,
      };
      diffSchema(schemaEnv, oldMedia.schema, newMedia.schema, target);
    } else if (oldHasSchema !== newHasSchema) {
      const schemaAdded = newHasSchema;
      let impact: 'breaking' | 'compatible';
      let detail: string;
      let migration: string | null = null;

      if (opts.mode === 'request') {
        impact = schemaAdded ? 'breaking' : 'compatible';
        detail = schemaAdded
          ? `A request schema was added for ${media}, restricting what clients may send.`
          : `The request schema for ${media} was removed, so the body is no longer constrained.`;
        if (schemaAdded) {
          migration = `Keep accepting unvalidated ${media} bodies, or release the stricter request schema in a major version.`;
        }
      } else if (schemaAdded) {
        impact = 'compatible';
        detail = `A response schema was added for ${media}, documenting stronger guarantees.`;
      } else {
        impact = 'breaking';
        detail = `The response schema for ${media} was removed, withdrawing a guarantee clients rely on.`;
        migration = `Keep documenting the ${media} response schema, or release the removal in a major version.`;
      }

      add({
        ...baseDraft,
        ruleId: 'schema.structure.changed',
        impact,
        title: `${schemaRoot} — schema ${schemaAdded ? 'added' : 'removed'}`,
        detail,
        migration,
      });
    }
  }
}

function responseMap(operation: Record<string, unknown>): Record<string, unknown> {
  return isPlainObject(operation.responses) ? operation.responses : {};
}

function diffResponses(env: DiffEnv, baseEntry: OperationEntry, headEntry: OperationEntry): void {
  const { add, baseDoc, headDoc } = env;
  const { key, method, path } = baseEntry;
  const oldResponses = responseMap(baseEntry.operation);
  const newResponses = responseMap(headEntry.operation);
  const codes = [...new Set([...Object.keys(oldResponses), ...Object.keys(newResponses)])].sort();
  const baseDraft = { area: 'response' as FindingArea, operation: key, method, path };

  for (const code of codes) {
    const oldHas = hasOwn(oldResponses, code);
    const newHas = hasOwn(newResponses, code);
    const location = `${key} · response ${code}`;

    if (oldHas && !newHas) {
      add({
        ...baseDraft,
        ruleId: 'response.removed',
        impact: 'breaking',
        location,
        title: `Removed response ${code}`,
        detail: `The ${code} response is no longer documented for this operation.`,
        migration: 'Keep returning the response during a deprecation window, or remove it in a major release.',
      });
      continue;
    }

    if (!oldHas && newHas) {
      const isSuccess = /^2(?:\d\d|XX)$/i.test(code);
      add({
        ...baseDraft,
        ruleId: 'response.added',
        impact: isSuccess ? 'compatible' : 'risky',
        location,
        title: isSuccess ? `Added ${code} response` : `Added ${code} response may need client handling`,
        detail: isSuccess
          ? `A new success response (${code}) is now documented.`
          : `A new non-success response (${code}) is now part of the contract. Existing clients may not handle it.`,
        migration: isSuccess
          ? null
          : `Confirm clients handle ${code} responses, or document the new behavior before shipping.`,
      });
      continue;
    }

    const oldResp = resolveLocal(baseDoc, oldResponses[code]);
    const newResp = resolveLocal(headDoc, newResponses[code]);
    if (!isPlainObject(oldResp) || !isPlainObject(newResp)) {
      if (valuesDiffer(oldResp, newResp)) {
        add({
          ...baseDraft,
          ruleId: 'response.structure.changed',
          impact: 'risky',
          location,
          title: `Response ${code} structure changed`,
          detail: `The ${code} response is not a plain object, and it changed. Review it manually.`,
          migration: `Review the ${code} response definition before shipping.`,
        });
      }
      continue;
    }

    if (valuesDiffer(oldResp.description, newResp.description)) {
      add({
        ...baseDraft,
        ruleId: 'response.docs.changed',
        impact: 'docs',
        location: `${location} · docs`,
        title: `Docs updated for response ${code}`,
        detail: `The description for response ${code} changed.`,
        migration: null,
      });
    }

    diffResponseHeaders(env, key, method, path, code, oldResp.headers, newResp.headers);

    diffContent(env, oldResp.content, newResp.content, {
      operation: key,
      method,
      path,
      mode: 'response',
      area: 'response',
      label: `Response ${code} body`,
      locationBase: `${key} · response ${code}`,
      mediaNoun: 'response media type',
    });

    if (valuesDiffer(oldResp.links, newResp.links)) {
      add({
        ...baseDraft,
        ruleId: 'response.links.changed',
        impact: 'risky',
        location: `${location} · links`,
        title: `Links changed for response ${code}`,
        detail: 'Response link definitions changed; review client workflows that follow them.',
        migration: 'Check generated clients and API consumers that rely on these links before shipping.',
      });
    }
  }
}

interface ResolvedHeader {
  name: string;
  header: Record<string, unknown>;
}

function headerMap(doc: OpenApiDoc, rawHeaders: unknown): Map<string, ResolvedHeader> {
  const result = new Map<string, ResolvedHeader>();
  if (!isPlainObject(rawHeaders)) return result;
  for (const name of Object.keys(rawHeaders).sort()) {
    const resolved = resolveLocal(doc, rawHeaders[name]);
    if (isPlainObject(resolved)) result.set(name.toLowerCase(), { name, header: resolved });
  }
  return result;
}

function diffResponseHeaders(
  env: DiffEnv,
  operation: string,
  method: OperationEntry['method'],
  apiPath: string,
  code: string,
  oldRawHeaders: unknown,
  newRawHeaders: unknown,
): void {
  const { add } = env;
  const oldHeaders = headerMap(env.baseDoc, oldRawHeaders);
  const newHeaders = headerMap(env.headDoc, newRawHeaders);
  const keys = [...new Set([...oldHeaders.keys(), ...newHeaders.keys()])].sort();

  for (const headerKey of keys) {
    const oldEntry = oldHeaders.get(headerKey);
    const newEntry = newHeaders.get(headerKey);
    const name = (oldEntry ?? newEntry)?.name ?? headerKey;
    const location = `${operation} · response ${code} · header '${name}'`;
    const baseDraft = { area: 'response' as FindingArea, operation, method, path: apiPath };

    if (oldEntry && !newEntry) {
      add({
        ...baseDraft,
        ruleId: 'response.header.removed',
        impact: 'breaking',
        location,
        title: `Removed response header '${name}'`,
        detail: `Response header '${name}' is no longer documented.`,
        migration: `Continue sending '${name}' during a deprecation window, or remove it in a major release.`,
      });
      continue;
    }

    if (!oldEntry && newEntry) {
      add({
        ...baseDraft,
        ruleId: 'response.header.added',
        impact: 'compatible',
        location,
        title: `Added response header '${name}'`,
        detail: `A new response header '${name}' is now documented.`,
        migration: null,
      });
      continue;
    }

    if (!oldEntry || !newEntry) continue;
    const oldHeader = oldEntry.header;
    const newHeader = newEntry.header;

    const oldRequired = oldHeader.required === true;
    const newRequired = newHeader.required === true;
    if (oldRequired !== newRequired) {
      add({
        ...baseDraft,
        ruleId: 'response.header.required.changed',
        impact: newRequired ? 'compatible' : 'breaking',
        location,
        title: newRequired
          ? `Response header '${name}' is now guaranteed`
          : `Response header '${name}' is no longer guaranteed`,
        detail: newRequired
          ? `Response header '${name}' is now always returned.`
          : `Response header '${name}' may now be omitted from responses.`,
        migration: newRequired
          ? null
          : `Keep sending '${name}', or remove the guarantee in a major release.`,
      });
    }

    const serialization = changedKeys(oldHeader, newHeader, ['style', 'explode', 'allowReserved'] as const);
    if (serialization.length > 0) {
      add({
        ...baseDraft,
        ruleId: 'response.header.serialization.changed',
        impact: 'risky',
        location,
        title: `Serialization of response header '${name}' changed`,
        detail: `Response header serialization changed (${serialization.join(', ')}).`,
        migration: `Confirm clients decode '${name}' the same way, or keep the previous serialization.`,
      });
    }

    const docs = changedKeys(oldHeader, newHeader, ['description', 'example', 'examples'] as const);
    if (docs.length > 0) {
      add({
        ...baseDraft,
        ruleId: 'response.header.docs.changed',
        impact: 'docs',
        location: `${location} · docs`,
        title: `Docs updated for response header '${name}'`,
        detail: `Response header documentation changed (${docs.join(', ')}).`,
        migration: null,
      });
    }

    const oldHasSchema = hasOwn(oldHeader, 'schema');
    const newHasSchema = hasOwn(newHeader, 'schema');
    if (oldHasSchema && newHasSchema) {
      const target: SchemaTarget = {
        operation,
        method,
        path: apiPath,
        mode: 'response',
        area: 'response',
        root: `Response ${code} header '${name}'`,
        locationBase: location,
      };
      diffSchema(env.schemaEnv, oldHeader.schema, newHeader.schema, target);
    } else if (valuesDiffer(oldHeader.schema, newHeader.schema) || valuesDiffer(oldHeader.content, newHeader.content)) {
      add({
        ...baseDraft,
        ruleId: 'response.header.schema.changed',
        impact: 'risky',
        location,
        title: `Schema representation changed for response header '${name}'`,
        detail: 'The header schema or content form changed in a way the engine cannot classify automatically.',
        migration: `Review how clients decode '${name}' before shipping.`,
      });
    }
  }
}

export type { OpenApiDoc, ReviewResult, SpecSummary };
