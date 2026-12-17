import type { OpenApiDoc } from '../../src/core/types';

export function makeSpec(overrides: {
  openapi?: string;
  title?: string;
  version?: string;
  paths?: Record<string, unknown>;
  components?: Record<string, unknown>;
  security?: unknown;
  servers?: unknown;
  extra?: Record<string, unknown>;
} = {}): OpenApiDoc {
  return {
    openapi: overrides.openapi ?? '3.0.3',
    info: {
      title: overrides.title ?? 'Test API',
      version: overrides.version ?? '1.0.0',
    },
    paths: overrides.paths ?? {},
    ...(overrides.components ? { components: overrides.components } : {}),
    ...(overrides.security !== undefined ? { security: overrides.security } : {}),
    ...(overrides.servers !== undefined ? { servers: overrides.servers } : {}),
    ...(overrides.extra ?? {}),
  };
}

export function makeJsonOperation(extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    responses: {
      '200': {
        description: 'OK',
        content: {
          'application/json': {
            schema: { type: 'string' },
          },
        },
      },
    },
    ...extra,
  };
}

export function makeSpecWithPath(
  path: string,
  method: string,
  operation: Record<string, unknown>,
  extra: Parameters<typeof makeSpec>[0] = {},
): OpenApiDoc {
  return makeSpec({
    ...extra,
    paths: { [path]: { [method]: operation } },
  });
}
