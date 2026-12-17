import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DEMO_BASE_SPEC, DEMO_FILES, DEMO_HEAD_SPEC } from '../../src/core/demo';
import { createApp } from '../../src/server/app';
import type { AppConfig } from '../../src/server/config';
import { openDatabase, type ReviewStore } from '../../src/server/db';
import { silentLogger, type Logger } from '../../src/server/logger';

export function baseTestConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  return {
    port: 8787,
    host: '127.0.0.1',
    databasePath: './data/test.db',
    maxSpecBytes: 1024 * 1024,
    writeRateLimit: 1000,
    isProduction: false,
    webDir: null,
    ...overrides,
  };
}

export const demoPayload = {
  base: { name: DEMO_FILES.baseName, content: DEMO_BASE_SPEC },
  head: { name: DEMO_FILES.headName, content: DEMO_HEAD_SPEC },
};

export function cleanSpec(title = 'Clean API', version = '1.0.0'): string {
  return JSON.stringify({
    openapi: '3.0.3',
    info: { title, version },
    paths: {
      '/ping': {
        get: {
          responses: { '200': { description: 'Pong' } },
        },
      },
    },
  });
}

export function cleanPayload(title = 'Clean API', version = '1.0.0') {
  return {
    base: { name: 'v1.json', content: cleanSpec(title, version) },
    head: { name: 'v1-next.json', content: cleanSpec(title, version) },
  };
}

export interface TestContext {
  app: ReturnType<typeof createApp>;
  store: ReviewStore;
  config: AppConfig;
  dir: string;
  cleanup: () => void;
}

export function createTestContext(
  overrides: Partial<AppConfig> = {},
  logger: Logger = silentLogger,
): TestContext {
  const dir = mkdtempSync(join(tmpdir(), 'specjury-api-'));
  const config = baseTestConfig({ databasePath: join(dir, 'specjury.db'), ...overrides });
  const store = openDatabase(config.databasePath);
  const app = createApp({ config, store, logger });
  return {
    app,
    store,
    config,
    dir,
    cleanup: () => {
      store.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}
