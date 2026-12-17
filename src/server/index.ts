import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app';
import { loadConfig } from './config';
import { openDatabase } from './db';
import { createLogger } from './logger';

const envPath = resolve(process.cwd(), '.env');
if (existsSync(envPath)) process.loadEnvFile(envPath);

const config = loadConfig();
const logger = createLogger();

const here = dirname(fileURLToPath(import.meta.url));
const detectedWebDir = [
  resolve(here, 'web'),
  resolve(here, '../dist/web'),
  resolve(here, '../../dist/web'),
  resolve(process.cwd(), 'dist/web'),
].find((candidate) => existsSync(join(candidate, 'index.html')));

const webDir = config.webDir ?? detectedWebDir ?? null;
const store = openDatabase(config.databasePath);
const app = createApp({ config: { ...config, webDir }, store, logger });

const server = app.listen(config.port, config.host, () => {
  logger.info('SpecJury is listening', {
    url: `http://${config.host}:${config.port}`,
    web: webDir ? 'serving built studio' : 'API only (run the Vite dev server for the studio)',
    database: config.databasePath,
    production: config.isProduction,
  });
});

server.on('error', (error: NodeJS.ErrnoException) => {
  logger.error('SpecJury failed to start', { code: error.code, error: error.message });
  store.close();
  process.exitCode = 1;
});

let shuttingDown = false;
function shutdown(signal: string): void {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info('Shutting down', { signal });
  server.close(() => {
    store.close();
    process.exit(0);
  });
  const force = setTimeout(() => {
    store.close();
    process.exit(1);
  }, 5000);
  force.unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
