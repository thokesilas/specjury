import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../src/server/config';

describe('loadConfig', () => {
  it('uses secure local defaults', () => {
    expect(loadConfig({})).toEqual({
      port: 8787,
      host: '127.0.0.1',
      databasePath: './data/specjury.db',
      maxSpecBytes: 1048576,
      writeRateLimit: 60,
      isProduction: false,
      webDir: null,
    });
  });

  it('reads overrides from the environment', () => {
    expect(
      loadConfig({
        SPECJURY_PORT: '9000',
        SPECJURY_HOST: '0.0.0.0',
        SPECJURY_DATABASE_PATH: 'C:/tmp/reviews.sqlite',
        SPECJURY_MAX_SPEC_KB: '512',
        SPECJURY_WRITE_RATE_LIMIT: '10',
        SPECJURY_WEB_DIR: 'C:/app/web',
        NODE_ENV: 'production',
      }),
    ).toEqual({
      port: 9000,
      host: '0.0.0.0',
      databasePath: 'C:/tmp/reviews.sqlite',
      maxSpecBytes: 512 * 1024,
      writeRateLimit: 10,
      isProduction: true,
      webDir: 'C:/app/web',
    });
  });

  it('rejects invalid ports, size limits, and rate limits with named settings', () => {
    expect(() => loadConfig({ SPECJURY_PORT: 'abc' })).toThrow(/SPECJURY_PORT/);
    expect(() => loadConfig({ SPECJURY_PORT: '70000' })).toThrow(/SPECJURY_PORT/);
    expect(() => loadConfig({ SPECJURY_MAX_SPEC_KB: '1' })).toThrow(/SPECJURY_MAX_SPEC_KB/);
    expect(() => loadConfig({ SPECJURY_MAX_SPEC_KB: '999999' })).toThrow(/SPECJURY_MAX_SPEC_KB/);
    expect(() => loadConfig({ SPECJURY_WRITE_RATE_LIMIT: '0' })).toThrow(/SPECJURY_WRITE_RATE_LIMIT/);
    expect(() => loadConfig({ SPECJURY_HOST: '  ' })).toThrow(/SPECJURY_HOST/);
    expect(() => loadConfig({ SPECJURY_DATABASE_PATH: ' ' })).toThrow(/SPECJURY_DATABASE_PATH/);
  });
});
