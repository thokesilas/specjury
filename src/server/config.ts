export interface AppConfig {
  port: number;
  host: string;
  databasePath: string;
  maxSpecBytes: number;
  writeRateLimit: number;
  isProduction: boolean;
  webDir: string | null;
}

function intSetting(
  env: NodeJS.ProcessEnv,
  name: string,
  fallback: number,
  min: number,
  max: number,
): number {
  const raw = env[name];
  if (raw === undefined || raw.trim() === '') return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(`${name} must be an integer between ${min} and ${max}.`);
  }
  return value;
}

function stringSetting(env: NodeJS.ProcessEnv, name: string, fallback: string): string {
  const raw = env[name];
  if (raw === undefined) return fallback;
  const value = raw.trim();
  if (value === '') throw new Error(`${name} must not be empty.`);
  return value;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const maxSpecKb = intSetting(env, 'SPECJURY_MAX_SPEC_KB', 1024, 16, 10240);
  const webDirRaw = env.SPECJURY_WEB_DIR;

  return {
    port: intSetting(env, 'SPECJURY_PORT', 8787, 1, 65535),
    host: stringSetting(env, 'SPECJURY_HOST', '127.0.0.1'),
    databasePath: stringSetting(env, 'SPECJURY_DATABASE_PATH', './data/specjury.db'),
    maxSpecBytes: maxSpecKb * 1024,
    writeRateLimit: intSetting(env, 'SPECJURY_WRITE_RATE_LIMIT', 60, 1, 10000),
    isProduction: env.NODE_ENV === 'production',
    webDir: webDirRaw === undefined || webDirRaw.trim() === '' ? null : webDirRaw.trim(),
  };
}
