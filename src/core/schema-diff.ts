import { canonicalJson, previewValue } from './findings';
import { isPlainObject, resolveLocal } from './refs';
import type { FindingArea, FindingDraft, HttpMethod, Impact, OpenApiDoc } from './types';

export type SchemaMode = 'request' | 'response';

export interface SchemaTarget {
  operation: string;
  method: HttpMethod;
  path: string;
  mode: SchemaMode;
  area: FindingArea;
  root: string;
  locationBase: string;
}

export interface SchemaEnv {
  baseDoc: OpenApiDoc;
  headDoc: OpenApiDoc;
  add: (draft: FindingDraft) => void;
}

type SeenPairs = WeakMap<object, WeakSet<object>>;

export function createSchemaEnv(
  baseDoc: OpenApiDoc,
  headDoc: OpenApiDoc,
  add: (draft: FindingDraft) => void,
): SchemaEnv {
  return { baseDoc, headDoc, add };
}

const DOC_KEYS = ['title', 'description', 'examples', 'example', 'externalDocs'] as const;
const COMPOSITION_KEYS = ['allOf', 'oneOf', 'anyOf', 'not', 'discriminator', 'if', 'then', 'else'] as const;
const ACCESS_KEYS = ['readOnly', 'writeOnly'] as const;
const BOOLEAN_BOUND_KEYS = new Set(['minimum', 'maximum', 'exclusiveMinimum', 'exclusiveMaximum']);
const HANDLED_KEYS = new Set<string>([
  'type',
  'nullable',
  'enum',
  'const',
  'properties',
  'required',
  'additionalProperties',
  'items',
  'minimum',
  'maximum',
  'exclusiveMinimum',
  'exclusiveMaximum',
  'minLength',
  'maxLength',
  'pattern',
  'minItems',
  'maxItems',
  'uniqueItems',
  'multipleOf',
  'minProperties',
  'maxProperties',
  'format',
  'default',
  'xml',
  'readOnly',
  'writeOnly',
  'deprecated',
  '$ref',
  ...DOC_KEYS,
  ...COMPOSITION_KEYS,
]);

function hasOwn(value: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function hasComposition(schema: Record<string, unknown>): boolean {
  return COMPOSITION_KEYS.some((key) => hasOwn(schema, key));
}

function stripDocs(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(stripDocs);
  if (isPlainObject(node)) {
    const result: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(node)) {
      if ((DOC_KEYS as readonly string[]).includes(key)) continue;
      result[key] = stripDocs(value);
    }
    return result;
  }
  return node;
}

function where(target: SchemaTarget, schemaPath: string): string {
  return `${target.root}${schemaPath ? ` at ${schemaPath}` : ''}`;
}

function joinProp(schemaPath: string, name: string): string {
  return schemaPath ? `${schemaPath}.${name}` : name;
}

function joinItems(schemaPath: string): string {
  return `${schemaPath}[]`;
}

function joinOther(schemaPath: string, key: string): string {
  return schemaPath ? `${schemaPath}.${key}` : key;
}

function emit(
  env: SchemaEnv,
  target: SchemaTarget,
  schemaPath: string,
  draft: Pick<FindingDraft, 'ruleId' | 'impact' | 'title' | 'detail' | 'migration'> &
    Partial<Pick<FindingDraft, 'before' | 'after'>>,
): void {
  env.add({
    ...draft,
    detail: `${where(target, schemaPath)}: ${draft.detail}`,
    area: target.area,
    operation: target.operation,
    method: target.method,
    path: target.path,
    location: target.locationBase + (schemaPath ? ` · ${schemaPath}` : ''),
  });
}

type ChangeDirection = 'tighter' | 'looser' | 'changed';

function impactFor(mode: SchemaMode, direction: ChangeDirection): Impact {
  if (direction === 'tighter') return mode === 'request' ? 'breaking' : 'compatible';
  if (direction === 'looser') return mode === 'request' ? 'compatible' : 'risky';
  return mode === 'request' ? 'breaking' : 'risky';
}

function verbFor(direction: ChangeDirection): string {
  return direction === 'tighter' ? 'tightened' : direction === 'looser' ? 'relaxed' : 'changed';
}

function migrationFor(impact: Impact, kind: 'constraint' | 'format'): string | null {
  if (impact === 'breaking') {
    return kind === 'format'
      ? 'Keep accepting the previous format, or release the stricter format in a major version.'
      : 'Accept values allowed by the previous schema, or ship the stricter constraint in a major version.';
  }
  if (impact === 'risky') {
    return kind === 'format'
      ? 'Confirm clients tolerate values without the previous format, or keep the format in place.'
      : 'Confirm clients tolerate values outside the previous constraint, or keep the old constraint.';
  }
  return null;
}

function typeSet(schema: Record<string, unknown>): Set<string> | null {
  const raw = schema.type;
  let set: Set<string> | null = null;
  if (typeof raw === 'string') set = new Set([raw]);
  else if (Array.isArray(raw)) set = new Set(raw.filter((item): item is string => typeof item === 'string'));
  if (schema.nullable === true && set) set.add('null');
  return set;
}

function formatType(set: Set<string> | null): string {
  return set ? [...set].sort().join(' | ') : 'any';
}

function diffTypes(
  env: SchemaEnv,
  oldSchema: Record<string, unknown>,
  newSchema: Record<string, unknown>,
  target: SchemaTarget,
  schemaPath: string,
): void {
  const oldSet = typeSet(oldSchema);
  const newSet = typeSet(newSchema);
  if (oldSet === null && newSet === null) return;

  const before = formatType(oldSet);
  const after = formatType(newSet);
  if (before === after) return;

  let impact: Impact;
  let detail: string;
  let title: string;
  const root = `${where(target, schemaPath)} — type`;

  if (oldSet === null && newSet !== null) {
    impact = target.mode === 'request' ? 'breaking' : 'compatible';
    detail = `Type narrowed from unconstrained to ${after}.`;
    title = `${root} narrowed`;
  } else if (oldSet !== null && newSet === null) {
    impact = target.mode === 'request' ? 'compatible' : 'breaking';
    detail = `Type widened from ${before} to unconstrained.`;
    title = `${root} widened`;
  } else {
    const oldValues = oldSet as Set<string>;
    const newValues = newSet as Set<string>;
    const removed = [...oldValues].filter((value) => !newValues.has(value)).sort();
    const added = [...newValues].filter((value) => !oldValues.has(value)).sort();

    if (removed.length > 0 && added.length > 0) {
      impact = 'breaking';
      detail = `Type changed from ${before} to ${after}.`;
      title = `${root} replaced`;
    } else if (removed.length > 0) {
      impact = target.mode === 'request' ? 'breaking' : 'compatible';
      detail = `Type narrowed from ${before} to ${after}.`;
      title = `${root} narrowed`;
    } else {
      impact = target.mode === 'request' ? 'compatible' : 'risky';
      detail = `Type widened from ${before} to ${after}.`;
      title = `${root} widened`;
    }
  }

  let migration: string | null = null;
  if (impact === 'breaking') {
    migration =
      target.mode === 'request'
        ? 'Keep accepting the previous type, or release the type change in a major version.'
        : 'Keep returning the previous type for existing consumers, or release the type change in a major version.';
  } else if (impact === 'risky') {
    migration = 'Confirm clients handle the additional response type, or keep the previous response type.';
  }

  emit(env, target, schemaPath, {
    ruleId: 'schema.type.changed',
    impact,
    title,
    detail,
    migration,
    before,
    after,
  });
}

function allowedValues(schema: Record<string, unknown>): string[] | null {
  if (Array.isArray(schema.enum)) return [...new Set(schema.enum.map((value) => canonicalJson(value)))].sort();
  if (hasOwn(schema, 'const')) return [canonicalJson(schema.const)];
  return null;
}

function showSet(values: readonly string[], max = 8): string {
  const shown = values.slice(0, max).join(', ');
  return values.length > max ? `${shown}, …` : shown;
}

function diffEnums(
  env: SchemaEnv,
  oldSchema: Record<string, unknown>,
  newSchema: Record<string, unknown>,
  target: SchemaTarget,
  schemaPath: string,
): void {
  const oldValues = allowedValues(oldSchema);
  const newValues = allowedValues(newSchema);
  if (oldValues === null && newValues === null) return;

  // Display strings may be truncated; equality must always use the full sorted sets.
  const before = oldValues ? `[${showSet(oldValues)}]` : 'unrestricted';
  const after = newValues ? `[${showSet(newValues)}]` : 'unrestricted';

  const root = `${where(target, schemaPath)} — allowed values`;
  let impact: Impact;
  let detail: string;
  let title: string;

  if (oldValues === null && newValues !== null) {
    impact = target.mode === 'request' ? 'breaking' : 'compatible';
    detail = `Allowed values restricted from unrestricted to ${after}.`;
    title = `${root} restricted`;
  } else if (oldValues !== null && newValues === null) {
    impact = target.mode === 'request' ? 'compatible' : 'risky';
    detail = `Allowed values are no longer restricted (was ${before}).`;
    title = `${root} expanded to any value`;
  } else if (oldValues !== null && newValues !== null) {
    const oldSet = new Set(oldValues);
    const newSet = new Set(newValues);
    const removed = [...oldSet].filter((value) => !newSet.has(value)).sort();
    const added = [...newSet].filter((value) => !oldSet.has(value)).sort();
    if (removed.length === 0 && added.length === 0) return;

    const parts: string[] = [];
    if (removed.length > 0) parts.push(`removed ${showSet(removed)}`);
    if (added.length > 0) parts.push(`added ${showSet(added)}`);

    if (target.mode === 'request') {
      impact = removed.length > 0 ? 'breaking' : 'compatible';
      title = removed.length > 0 ? `${root} narrowed` : `${root} expanded`;
    } else {
      impact = added.length > 0 ? 'risky' : 'compatible';
      title = added.length > 0 ? `${root} expanded` : `${root} narrowed`;
    }
    detail = `Allowed values changed: ${parts.join('; ')}.`;
  } else {
    return;
  }

  let migration: string | null = null;
  if (impact === 'breaking') {
    migration = 'Keep accepting the removed value(s), or release the narrower value set in a major version.';
  } else if (impact === 'risky') {
    migration = 'Confirm clients tolerate the new value(s), or keep the previous allowed values.';
  }

  emit(env, target, schemaPath, {
    ruleId: 'schema.enum.changed',
    impact,
    title,
    detail,
    migration,
    before,
    after,
  });
}

function diffConstraints(
  env: SchemaEnv,
  oldSchema: Record<string, unknown>,
  newSchema: Record<string, unknown>,
  target: SchemaTarget,
  schemaPath: string,
): void {
  const emitConstraint = (
    key: string,
    oldValue: unknown,
    newValue: unknown,
    direction: ChangeDirection,
  ): void => {
    const impact = impactFor(target.mode, direction);
    const oldDisplay = oldValue === undefined ? 'unset' : String(oldValue);
    const newDisplay = newValue === undefined ? 'unset' : String(newValue);
    emit(env, target, schemaPath, {
      ruleId: 'schema.constraint.changed',
      impact,
      title: `${where(target, schemaPath)} — ${key} ${verbFor(direction)}`,
      detail: `${key} changed from ${oldDisplay} to ${newDisplay} (${verbFor(direction)} constraint).`,
      migration: migrationFor(impact, 'constraint'),
      ...(oldValue !== undefined ? { before: oldDisplay } : {}),
      ...(newValue !== undefined ? { after: newDisplay } : {}),
    });
  };

  const bounds: Array<{ key: string; lower: boolean }> = [
    { key: 'minimum', lower: true },
    { key: 'maximum', lower: false },
    { key: 'exclusiveMinimum', lower: true },
    { key: 'exclusiveMaximum', lower: false },
  ];

  for (const { key, lower } of bounds) {
    const oldValue = oldSchema[key];
    const newValue = newSchema[key];

    // OpenAPI 3.0 boolean exclusiveMinimum/exclusiveMaximum toggles the adjacent bound.
    if (key === 'exclusiveMinimum' || key === 'exclusiveMaximum') {
      if (typeof oldValue === 'boolean' || typeof newValue === 'boolean') {
        const oldFlag = oldValue === true;
        const newFlag = newValue === true;
        if (oldFlag !== newFlag) emitConstraint(key, oldFlag, newFlag, newFlag ? 'tighter' : 'looser');
      }
    }

    const oldNumber = typeof oldValue === 'number' ? oldValue : undefined;
    const newNumber = typeof newValue === 'number' ? newValue : undefined;
    const oldIsBoolean = typeof oldValue === 'boolean';
    const newIsBoolean = typeof newValue === 'boolean';
    if (oldNumber === undefined && newNumber === undefined) continue;
    if (oldIsBoolean || newIsBoolean) continue;

    if (oldNumber === undefined) {
      emitConstraint(key, undefined, newNumber, 'tighter');
    } else if (newNumber === undefined) {
      emitConstraint(key, oldNumber, undefined, 'looser');
    } else if (oldNumber !== newNumber) {
      const tighter = lower ? newNumber > oldNumber : newNumber < oldNumber;
      emitConstraint(key, oldNumber, newNumber, tighter ? 'tighter' : 'looser');
    }
  }

  const stringBounds: Array<{ key: string; lower: boolean }> = [
    { key: 'minLength', lower: true },
    { key: 'maxLength', lower: false },
    { key: 'minItems', lower: true },
    { key: 'maxItems', lower: false },
    { key: 'minProperties', lower: true },
    { key: 'maxProperties', lower: false },
  ];
  for (const { key, lower } of stringBounds) {
    const oldValue = oldSchema[key];
    const newValue = newSchema[key];
    const oldNumber = typeof oldValue === 'number' ? oldValue : undefined;
    const newNumber = typeof newValue === 'number' ? newValue : undefined;
    if (oldNumber === newNumber) continue;
    if (oldNumber === undefined) emitConstraint(key, undefined, newNumber, 'tighter');
    else if (newNumber === undefined) emitConstraint(key, oldNumber, undefined, 'looser');
    else emitConstraint(key, oldNumber, newNumber, (lower ? newNumber > oldNumber : newNumber < oldNumber) ? 'tighter' : 'looser');
  }

  const oldPattern = oldSchema.pattern;
  const newPattern = newSchema.pattern;
  if (canonicalJson(oldPattern) !== canonicalJson(newPattern)) {
    const direction: ChangeDirection =
      oldPattern === undefined ? 'tighter' : newPattern === undefined ? 'looser' : 'changed';
    emitConstraint('pattern', oldPattern, newPattern, direction);
  }

  const oldMultiple = oldSchema.multipleOf;
  const newMultiple = newSchema.multipleOf;
  if (canonicalJson(oldMultiple) !== canonicalJson(newMultiple)) {
    let direction: ChangeDirection = 'changed';
    if (oldMultiple === undefined) direction = 'tighter';
    else if (newMultiple === undefined) direction = 'looser';
    else if (typeof oldMultiple === 'number' && typeof newMultiple === 'number') {
      if (isMultipleOf(newMultiple, oldMultiple)) direction = 'tighter';
      else if (isMultipleOf(oldMultiple, newMultiple)) direction = 'looser';
    }
    emitConstraint('multipleOf', oldMultiple, newMultiple, direction);
  }

  const oldUnique = oldSchema.uniqueItems === true;
  const newUnique = newSchema.uniqueItems === true;
  if (oldUnique !== newUnique) emitConstraint('uniqueItems', oldUnique, newUnique, newUnique ? 'tighter' : 'looser');
}

function isMultipleOf(value: number, divisor: number): boolean {
  if (divisor === 0) return false;
  const quotient = value / divisor;
  return Math.abs(quotient - Math.round(quotient)) < 1e-9;
}

function diffFormat(
  env: SchemaEnv,
  oldSchema: Record<string, unknown>,
  newSchema: Record<string, unknown>,
  target: SchemaTarget,
  schemaPath: string,
): void {
  const oldFormat = oldSchema.format;
  const newFormat = newSchema.format;
  if (canonicalJson(oldFormat) === canonicalJson(newFormat)) return;

  const direction: ChangeDirection =
    oldFormat === undefined ? 'tighter' : newFormat === undefined ? 'looser' : 'changed';
  const impact = impactFor(target.mode, direction);
  emit(env, target, schemaPath, {
    ruleId: 'schema.format.changed',
    impact,
    title: `${where(target, schemaPath)} — format ${verbFor(direction)}`,
    detail: `Format changed from ${oldFormat === undefined ? 'unset' : String(oldFormat)} to ${
      newFormat === undefined ? 'unset' : String(newFormat)
    }.`,
    migration: migrationFor(impact, 'format'),
    ...(oldFormat !== undefined ? { before: String(oldFormat) } : {}),
    ...(newFormat !== undefined ? { after: String(newFormat) } : {}),
  });
}

type AdditionalKind = 'allow' | 'schema' | 'deny';

function kindOfAdditional(value: unknown): AdditionalKind {
  if (value === undefined || value === true) return 'allow';
  if (value === false) return 'deny';
  return 'schema';
}

const ADDITIONAL_RANK: Record<AdditionalKind, number> = { allow: 0, schema: 1, deny: 2 };
const ADDITIONAL_LABEL: Record<AdditionalKind, string> = {
  allow: 'allowed',
  schema: 'schema-validated',
  deny: 'disallowed',
};

function diffAdditionalProperties(
  env: SchemaEnv,
  oldSchema: Record<string, unknown>,
  newSchema: Record<string, unknown>,
  target: SchemaTarget,
  schemaPath: string,
  seen: SeenPairs,
): void {
  const oldValue = oldSchema.additionalProperties;
  const newValue = newSchema.additionalProperties;
  const oldKind = kindOfAdditional(oldValue);
  const newKind = kindOfAdditional(newValue);

  if (oldKind === 'schema' && newKind === 'schema') {
    diffSchemaNode(env, oldValue, newValue, target, joinOther(schemaPath, 'additionalProperties'), seen);
    return;
  }
  if (oldKind === newKind) return;

  const tightening = ADDITIONAL_RANK[newKind] > ADDITIONAL_RANK[oldKind];
  const impact = impactFor(target.mode, tightening ? 'tighter' : 'looser');
  let migration: string | null = null;
  if (impact === 'breaking') {
    migration = 'Accept the previously allowed extra properties, or introduce the restriction in a major release.';
  } else if (impact === 'risky') {
    migration = 'Confirm clients ignore extra properties before allowing them.';
  }
  emit(env, target, schemaPath, {
    ruleId: 'schema.additionalProperties.changed',
    impact,
    title: `${where(target, schemaPath)} — additionalProperties ${tightening ? 'tightened' : 'relaxed'}`,
    detail: `Additional properties changed from ${ADDITIONAL_LABEL[oldKind]} to ${ADDITIONAL_LABEL[newKind]}.`,
    migration,
    before: ADDITIONAL_LABEL[oldKind],
    after: ADDITIONAL_LABEL[newKind],
  });
}

function diffItems(
  env: SchemaEnv,
  oldSchema: Record<string, unknown>,
  newSchema: Record<string, unknown>,
  target: SchemaTarget,
  schemaPath: string,
  seen: SeenPairs,
): void {
  const hasOld = hasOwn(oldSchema, 'items');
  const hasNew = hasOwn(newSchema, 'items');
  if (!hasOld && !hasNew) return;

  if (hasOld && hasNew) {
    diffSchemaNode(env, oldSchema.items, newSchema.items, target, joinItems(schemaPath), seen);
    return;
  }

  const tightening = hasNew;
  const impact = impactFor(target.mode, tightening ? 'tighter' : 'looser');
  let migration: string | null = null;
  if (impact === 'breaking') {
    migration = 'Keep accepting unconstrained items, or release the stricter item schema in a major version.';
  } else if (impact === 'risky') {
    migration = 'Keep documenting the item schema; dropping it widens what clients must accept.';
  }
  emit(env, target, schemaPath, {
    ruleId: 'schema.items.changed',
    impact,
    title: `${where(target, schemaPath)} — items schema ${hasNew ? 'added' : 'removed'}`,
    detail: hasNew ? 'An items schema was added to this array.' : 'The items schema was removed from this array.',
    migration,
  });
}

function diffProperties(
  env: SchemaEnv,
  oldSchema: Record<string, unknown>,
  newSchema: Record<string, unknown>,
  target: SchemaTarget,
  schemaPath: string,
  seen: SeenPairs,
): void {
  const oldProps = isPlainObject(oldSchema.properties) ? oldSchema.properties : {};
  const newProps = isPlainObject(newSchema.properties) ? newSchema.properties : {};
  const oldReq = new Set(Array.isArray(oldSchema.required) ? oldSchema.required.filter((v): v is string => typeof v === 'string') : []);
  const newReq = new Set(Array.isArray(newSchema.required) ? newSchema.required.filter((v): v is string => typeof v === 'string') : []);
  const names = [...new Set([...Object.keys(oldProps), ...Object.keys(newProps)])].sort();

  for (const name of names) {
    const inOld = hasOwn(oldProps, name);
    const inNew = hasOwn(newProps, name);
    const propPath = joinProp(schemaPath, name);
    const root = `${where(target, propPath)} — property '${name}'`;

    if (inOld && !inNew) {
      emit(env, target, propPath, {
        ruleId: 'schema.property.removed',
        impact: 'breaking',
        title: `${root} removed`,
        detail: `Property '${name}' is no longer part of this ${target.mode} schema.`,
        migration:
          target.mode === 'request'
            ? `Keep accepting '${name}' (ignoring it if needed), or remove it only in a major release.`
            : `Keep returning '${name}' during a deprecation window, or remove it in a major release.`,
      });
      continue;
    }

    if (!inOld && inNew) {
      const required = newReq.has(name);
      if (required) {
        emit(env, target, propPath, {
          ruleId: 'schema.property.required.added',
          impact: 'breaking',
          title: `${root} added as required`,
          detail: `New required property '${name}' was added to this ${target.mode} schema.`,
          migration:
            target.mode === 'request'
              ? `Make '${name}' optional, or accept that existing clients will break and release a major version.`
              : `Make '${name}' optional, or announce the field before requiring it; strict clients may reject unknown fields.`,
        });
      } else {
        emit(env, target, propPath, {
          ruleId: 'schema.property.added',
          impact: 'compatible',
          title: `${root} added as optional`,
          detail: `New optional property '${name}' was added to this ${target.mode} schema.`,
          migration: null,
        });
      }
      continue;
    }

    const wasRequired = oldReq.has(name);
    const isRequired = newReq.has(name);
    if (wasRequired !== isRequired) {
      if (isRequired) {
        const impact: Impact = target.mode === 'request' ? 'breaking' : 'compatible';
        emit(env, target, propPath, {
          ruleId: 'schema.property.required.changed',
          impact,
          title: `${root} made required`,
          detail:
            target.mode === 'request'
              ? `Property '${name}' is now required in requests.`
              : `Property '${name}' is now always returned in responses.`,
          migration:
            target.mode === 'request'
              ? `Make '${name}' optional, or release the new requirement in a major version.`
              : null,
        });
      } else {
        const impact: Impact = target.mode === 'request' ? 'compatible' : 'breaking';
        emit(env, target, propPath, {
          ruleId: 'schema.property.required.changed',
          impact,
          title: `${root} made optional`,
          detail:
            target.mode === 'request'
              ? `Property '${name}' is no longer required in requests.`
              : `Property '${name}' is no longer guaranteed in responses.`,
          migration:
            target.mode === 'response'
              ? `Keep returning '${name}', or release the optionality as a major change.`
              : null,
        });
      }
    }

    diffSchemaNode(env, oldProps[name], newProps[name], target, propPath, seen);
  }

  // Required names that are not declared in either properties map still change the contract.
  const undeclared = [...new Set([...oldReq, ...newReq])]
    .filter((name) => !hasOwn(oldProps, name) && !hasOwn(newProps, name))
    .sort();
  for (const name of undeclared) {
    const wasRequired = oldReq.has(name);
    const isRequired = newReq.has(name);
    if (wasRequired === isRequired) continue;
    const propPath = joinProp(schemaPath, name);
    const root = `${where(target, propPath)} — property '${name}'`;
    if (isRequired) {
      emit(env, target, propPath, {
        ruleId: 'schema.property.required.added',
        impact: 'breaking',
        title: `${root} required`,
        detail: `Required name '${name}' was added without a property definition.`,
        migration: `Define '${name}' as an optional property, or release the new requirement in a major version.`,
      });
    } else {
      emit(env, target, propPath, {
        ruleId: 'schema.property.required.changed',
        impact: target.mode === 'request' ? 'compatible' : 'breaking',
        title: `${root} made optional`,
        detail: `Required name '${name}' was removed from the required list.`,
        migration:
          target.mode === 'response'
            ? `Keep returning '${name}', or release the optionality as a major change.`
            : null,
      });
    }
  }
}

function diffSchemaDocs(
  env: SchemaEnv,
  oldSchema: Record<string, unknown>,
  newSchema: Record<string, unknown>,
  target: SchemaTarget,
  schemaPath: string,
): void {
  const changed = DOC_KEYS.filter((key) => canonicalJson(oldSchema[key]) !== canonicalJson(newSchema[key]));
  if (changed.length === 0) return;
  emit(env, target, schemaPath, {
    ruleId: 'schema.docs.changed',
    impact: 'docs',
    title: `${where(target, schemaPath)} — documentation updated`,
    detail: `Schema documentation changed (${changed.join(', ')}).`,
    migration: null,
  });
}

function diffUnhandled(
  env: SchemaEnv,
  oldSchema: Record<string, unknown>,
  newSchema: Record<string, unknown>,
  target: SchemaTarget,
  schemaPath: string,
): void {
  const keys = [...new Set([...Object.keys(oldSchema), ...Object.keys(newSchema)])]
    .filter((key) => !HANDLED_KEYS.has(key))
    .sort();
  const changed = keys.filter((key) => canonicalJson(oldSchema[key]) !== canonicalJson(newSchema[key]));
  if (changed.length === 0) return;
  emit(env, target, schemaPath, {
    ruleId: 'schema.unhandled.changed',
    impact: 'risky',
    title: `${where(target, schemaPath)} — schema keywords need manual review`,
    detail: `The engine does not classify these keyword(s), and they changed: ${changed.slice(0, 6).join(', ')}.`,
    migration: 'Compare generated clients and contract tests for these keywords before shipping.',
  });
}

export function diffSchema(
  env: SchemaEnv,
  oldNode: unknown,
  newNode: unknown,
  target: SchemaTarget,
  schemaPath = '',
): void {
  // A fresh pair set per top-level call keeps cycle protection while still reporting
  // a shared component once for every operation that consumes it.
  diffSchemaNode(env, oldNode, newNode, target, schemaPath, new WeakMap());
}

function diffSchemaNode(
  env: SchemaEnv,
  oldNode: unknown,
  newNode: unknown,
  target: SchemaTarget,
  schemaPath: string,
  seen: SeenPairs,
): void {
  const oldResolved = resolveLocal(env.baseDoc, oldNode);
  const newResolved = resolveLocal(env.headDoc, newNode);

  if (oldResolved === undefined || newResolved === undefined) {
    if (oldResolved === newResolved) return;
    emit(env, target, schemaPath, {
      ruleId: 'schema.structure.changed',
      impact: 'risky',
      title: `${where(target, schemaPath)} — schema could not be compared`,
      detail: 'A schema reference could not be resolved locally, so this part of the contract needs manual review.',
      migration: 'Check the referenced schema and compare generated clients before shipping.',
    });
    return;
  }

  const oldBoolean = typeof oldResolved === 'boolean';
  const newBoolean = typeof newResolved === 'boolean';
  if (oldBoolean || newBoolean) {
    if (oldBoolean && newBoolean && oldResolved === newResolved) return;
    if (oldBoolean && newBoolean) {
      emit(env, target, schemaPath, {
        ruleId: 'schema.structure.changed',
        impact: 'breaking',
        title: `${where(target, schemaPath)} — boolean schema changed`,
        detail: `Schema changed from ${String(oldResolved)} to ${String(newResolved)}.`,
        migration: 'Restore the previous schema form, or release the change in a major version.',
        before: String(oldResolved),
        after: String(newResolved),
      });
      return;
    }
    if (isPlainObject(oldResolved) && isPlainObject(newResolved)) {
      // One side is a boolean schema and the other is an object schema.
    } else {
      if (canonicalJson(oldResolved) === canonicalJson(newResolved)) return;
      emit(env, target, schemaPath, {
        ruleId: 'schema.structure.changed',
        impact: 'breaking',
        title: `${where(target, schemaPath)} — schema form changed`,
        detail: 'The schema changed between a boolean form and a structured form.',
        migration: 'Review the schema change manually and ship it only with a major release if consumers are affected.',
        before: previewValue(oldResolved, 80),
        after: previewValue(newResolved, 80),
      });
      return;
    }
  }

  if (!isPlainObject(oldResolved) || !isPlainObject(newResolved)) {
    if (canonicalJson(oldResolved) === canonicalJson(newResolved)) return;
    emit(env, target, schemaPath, {
      ruleId: 'schema.structure.changed',
      impact: 'risky',
      title: `${where(target, schemaPath)} — schema structure changed`,
      detail: 'This schema value is not an object and changed in a way the engine cannot classify.',
      migration: 'Review this schema manually before shipping.',
    });
    return;
  }

  let seenForOld = seen.get(oldResolved);
  if (seenForOld?.has(newResolved)) return;
  if (!seenForOld) {
    seenForOld = new WeakSet();
    seen.set(oldResolved, seenForOld);
  }
  seenForOld.add(newResolved);

  if (hasComposition(oldResolved) || hasComposition(newResolved)) {
    if (canonicalJson(stripDocs(oldResolved)) !== canonicalJson(stripDocs(newResolved))) {
      emit(env, target, schemaPath, {
        ruleId: 'schema.composition.changed',
        impact: 'risky',
        title: `${where(target, schemaPath)} — composed or conditional schema changed`,
        detail:
          'A composed or conditional schema (allOf, oneOf, anyOf, not, discriminator, or if/then/else) changed. The engine reports it for manual review instead of guessing compatibility.',
        migration: 'Review generated clients and contract tests for this schema before shipping.',
      });
    }
    return;
  }

  diffSchemaDocs(env, oldResolved, newResolved, target, schemaPath);
  diffTypes(env, oldResolved, newResolved, target, schemaPath);
  diffEnums(env, oldResolved, newResolved, target, schemaPath);

  const oldDeprecated = oldResolved.deprecated === true;
  const newDeprecated = newResolved.deprecated === true;
  if (oldDeprecated !== newDeprecated) {
    emit(env, target, schemaPath, {
      ruleId: 'schema.deprecated.changed',
      impact: newDeprecated ? 'risky' : 'compatible',
      title: `${where(target, schemaPath)} — schema ${newDeprecated ? 'deprecated' : 'undeprecated'}`,
      detail: newDeprecated ? 'This schema is now marked deprecated.' : 'This schema is no longer marked deprecated.',
      migration: newDeprecated ? 'Publish a sunset plan and migration path before removing it.' : null,
    });
  }

  const accessChanged = ACCESS_KEYS.filter(
    (key) => (oldResolved[key] === true) !== (newResolved[key] === true),
  );
  if (accessChanged.length > 0) {
    emit(env, target, schemaPath, {
      ruleId: 'schema.access.changed',
      impact: 'risky',
      title: `${where(target, schemaPath)} — access mode changed`,
      detail: `Schema access flag(s) changed: ${accessChanged.join(', ')}.`,
      migration: 'Confirm request and response serializers treat this value the same way under the new access mode.',
    });
  }

  diffProperties(env, oldResolved, newResolved, target, schemaPath, seen);
  diffAdditionalProperties(env, oldResolved, newResolved, target, schemaPath, seen);
  diffItems(env, oldResolved, newResolved, target, schemaPath, seen);
  diffConstraints(env, oldResolved, newResolved, target, schemaPath);
  diffFormat(env, oldResolved, newResolved, target, schemaPath);

  const oldHasDefault = hasOwn(oldResolved, 'default');
  const newHasDefault = hasOwn(newResolved, 'default');
  if (
    (oldHasDefault || newHasDefault) &&
    canonicalJson(oldResolved.default) !== canonicalJson(newResolved.default)
  ) {
    emit(env, target, schemaPath, {
      ruleId: 'schema.default.changed',
      impact: 'risky',
      title: `${where(target, schemaPath)} — default changed`,
      detail: `Default changed from ${oldHasDefault ? previewValue(oldResolved.default, 60) : 'unset'} to ${
        newHasDefault ? previewValue(newResolved.default, 60) : 'unset'
      }.`,
      migration: 'Confirm generated clients and server behavior with the new default.',
      ...(oldHasDefault ? { before: previewValue(oldResolved.default, 60) } : {}),
      ...(newHasDefault ? { after: previewValue(newResolved.default, 60) } : {}),
    });
  }

  if (canonicalJson(oldResolved.xml) !== canonicalJson(newResolved.xml)) {
    emit(env, target, schemaPath, {
      ruleId: 'schema.xml.changed',
      impact: 'risky',
      title: `${where(target, schemaPath)} — XML metadata changed`,
      detail: 'XML serialization metadata changed; XML clients may parse or emit this value differently.',
      migration: 'Keep the previous XML mapping, or coordinate the change with XML consumers.',
      ...(hasOwn(oldResolved, 'xml') ? { before: previewValue(oldResolved.xml, 80) } : {}),
      ...(hasOwn(newResolved, 'xml') ? { after: previewValue(newResolved.xml, 80) } : {}),
    });
  }

  diffUnhandled(env, oldResolved, newResolved, target, schemaPath);
}

// Exposed for focused tests and for the diff layer's label formatting.
export const schemaKeywordSets = {
  docKeys: DOC_KEYS,
  compositionKeys: COMPOSITION_KEYS,
  bottomKeys: BOOLEAN_BOUND_KEYS,
};
