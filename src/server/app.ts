import { randomUUID } from 'node:crypto';
import { extname, join, resolve, sep } from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import { compareSpecs } from '../core/diff';
import { SpecError } from '../core/errors';
import { formatReviewJson, formatReviewMarkdown } from '../core/format';
import { parseSpec } from '../core/parse';
import type { ParsedSpec, ReviewResult } from '../core/types';
import type { AppConfig } from './config';
import type { ReviewStore } from './db';
import { silentLogger, type Logger } from './logger';

export interface CreateAppOptions {
  config: AppConfig;
  store: ReviewStore;
  logger?: Logger;
}

interface ApiIssue {
  path: string;
  message: string;
}

const REVIEW_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DEFAULT_LIST_LIMIT = 50;
const MAX_LIST_LIMIT = 100;
const REPORT_RATE_WINDOW_MS = 60_000;

const SpecSideSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, 'File name is required.')
      .max(160, 'File name must be 160 characters or fewer.')
      .refine((value) => !/[\u0000-\u001f\u007f]/.test(value), 'File name must not contain control characters.'),
    content: z.string(),
  })
  .strict();

const CreateReviewSchema = z
  .object({
    base: SpecSideSchema,
    head: SpecSideSchema,
  })
  .strict();

function fail(res: Response, status: number, code: string, message: string, issues: ApiIssue[] = []): void {
  res.status(status).json({ error: { code, message, issues } });
}

function isMutation(method: string): boolean {
  return !['GET', 'HEAD', 'OPTIONS'].includes(method.toUpperCase());
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${bytes} B`;
}

function formatSpecError(error: SpecError): string {
  if (error.line === undefined) return error.message;
  const column = error.column === undefined ? '' : `, column ${error.column}`;
  return `Line ${error.line}${column}: ${error.message}`;
}

function sanitizeFilenamePart(value: string): string {
  const cleaned = value
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '')
    .slice(0, 40);
  return cleaned || 'spec';
}

function reportFilename(baseName: string, headName: string, extension: 'md' | 'json'): string {
  return `specjury-${sanitizeFilenamePart(baseName)}-to-${sanitizeFilenamePart(headName)}.${extension}`;
}

function parseListLimit(raw: unknown): number | null {
  if (raw === undefined) return DEFAULT_LIST_LIMIT;
  if (typeof raw !== 'string' || !/^\d+$/.test(raw)) return null;
  const limit = Number(raw);
  return limit >= 1 && limit <= MAX_LIST_LIMIT ? limit : null;
}

export function createApp(options: CreateAppOptions): express.Express {
  const { config, store } = options;
  const logger = options.logger ?? silentLogger;
  const app = express();

  app.disable('x-powered-by');

  app.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    if (config.isProduction) {
      res.setHeader(
        'Content-Security-Policy',
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
      );
    }
    next();
  });

  app.use((req: Request, res: Response, next: NextFunction) => {
    const startedAt = performance.now();
    const logPath = req.originalUrl.split('?')[0] ?? req.path;
    res.on('finish', () => {
      logger.info('request', {
        method: req.method,
        path: logPath,
        status: res.statusCode,
        durationMs: Math.round(performance.now() - startedAt),
      });
    });
    next();
  });

  // Reject cross-origin writes before any body is parsed. Requests without an Origin
  // header (CLI tools, curl) are allowed; browsers always send Origin on cross-origin writes.
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (!req.path.startsWith('/api') || !isMutation(req.method)) {
      next();
      return;
    }
    const origin = req.headers.origin;
    if (!origin) {
      next();
      return;
    }
    let originHost: string | null = null;
    try {
      const parsed = new URL(origin);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') originHost = parsed.host;
    } catch {
      originHost = null;
    }
    const host = req.headers.host;
    if (!host || originHost !== host) {
      fail(res, 403, 'CROSS_ORIGIN_BLOCKED', 'Cross-origin write requests are not allowed.');
      return;
    }
    next();
  });

  const jsonLimitBytes = Math.max(config.maxSpecBytes * 3 + 65_536, 131_072);
  app.use(express.json({ limit: jsonLimitBytes }));

  const buckets = new Map<string, { count: number; resetAt: number }>();
  const rateLimitWrites = (req: Request, res: Response, next: NextFunction): void => {
    if (!isMutation(req.method)) {
      next();
      return;
    }
    const now = Date.now();
    const key = req.ip ?? req.socket.remoteAddress ?? 'local';
    let bucket = buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + REPORT_RATE_WINDOW_MS };
      buckets.set(key, bucket);
    }
    if (bucket.count >= config.writeRateLimit) {
      res.setHeader('Retry-After', String(Math.max(1, Math.ceil((bucket.resetAt - now) / 1000))));
      fail(res, 429, 'RATE_LIMITED', 'Too many write requests. Wait a moment and try again.');
      return;
    }
    bucket.count += 1;
    next();
  };

  const api = express.Router();

  api.get('/health', (_req: Request, res: Response) => {
    try {
      store.ping();
      res.json({ status: 'ok', service: 'specjury', version: '1.0.0', database: 'ok' });
    } catch (error) {
      logger.error('health check failed', { error: error instanceof Error ? error.message : 'unknown' });
      res.status(503).json({ status: 'error', service: 'specjury', version: '1.0.0', database: 'unavailable' });
    }
  });

  api.post('/reviews', (req: Request, res: Response) => {
    const parsed = CreateReviewSchema.safeParse(req.body);
    if (!parsed.success) {
      const issues: ApiIssue[] = parsed.error.issues.map((issue) => ({
        path: issue.path.map(String).join('.'),
        message: issue.message,
      }));
      fail(res, 400, 'VALIDATION_ERROR', 'Check the highlighted fields and try again.', issues);
      return;
    }

    const sizeIssues: ApiIssue[] = [];
    for (const side of ['base', 'head'] as const) {
      const bytes = Buffer.byteLength(parsed.data[side].content, 'utf8');
      if (bytes > config.maxSpecBytes) {
        sizeIssues.push({
          path: `${side}.content`,
          message: `The ${side} spec is ${formatBytes(bytes)} (${bytes.toLocaleString('en-US')} bytes); the limit is ${formatBytes(config.maxSpecBytes)} (${config.maxSpecBytes.toLocaleString('en-US')} bytes).`,
        });
      }
    }
    if (sizeIssues.length > 0) {
      fail(res, 400, 'VALIDATION_ERROR', 'A spec exceeds the allowed size.', sizeIssues);
      return;
    }

    const issues: ApiIssue[] = [];
    const parsedSpecs: Partial<Record<'base' | 'head', ParsedSpec>> = {};
    for (const side of ['base', 'head'] as const) {
      try {
        parsedSpecs[side] = parseSpec(parsed.data[side].content);
      } catch (error) {
        if (error instanceof SpecError) {
          issues.push({ path: `${side}.content`, message: formatSpecError(error) });
        } else {
          throw error;
        }
      }
    }
    if (issues.length > 0 || !parsedSpecs.base || !parsedSpecs.head) {
      fail(
        res,
        400,
        'INVALID_SPEC',
        'One or both specs could not be reviewed. Fix the highlighted spec and try again.',
        issues,
      );
      return;
    }

    const result: ReviewResult = compareSpecs(parsedSpecs.base, parsedSpecs.head);
    const saved = store.createReview({
      id: randomUUID(),
      createdAt: new Date().toISOString(),
      baseName: parsed.data.base.name,
      headName: parsed.data.head.name,
      result,
    });
    res.status(201).json({ review: saved });
  });

  api.get('/reviews', (req: Request, res: Response) => {
    const limit = parseListLimit(req.query.limit);
    if (limit === null) {
      fail(res, 400, 'VALIDATION_ERROR', 'limit must be a whole number between 1 and 100.', [
        { path: 'limit', message: 'limit must be a whole number between 1 and 100.' },
      ]);
      return;
    }
    res.json({ reviews: store.listReviews(limit) });
  });

  api.get('/reviews/:id/report', (req: Request, res: Response) => {
    const rawFormat = req.query.format;
    const format = rawFormat === undefined ? 'markdown' : rawFormat;
    if (format !== 'markdown' && format !== 'json') {
      fail(res, 400, 'VALIDATION_ERROR', "format must be 'markdown' or 'json'.", [
        { path: 'format', message: "format must be 'markdown' or 'json'." },
      ]);
      return;
    }

    const id = req.params.id;
    const review = typeof id === 'string' && REVIEW_ID.test(id) ? store.getReview(id) : null;
    if (!review) {
      fail(res, 404, 'NOT_FOUND', 'Review not found.');
      return;
    }

    if (format === 'json') {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${reportFilename(review.baseName, review.headName, 'json')}"`,
      );
      res.send(formatReviewJson(review.result));
      return;
    }

    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${reportFilename(review.baseName, review.headName, 'md')}"`,
    );
    res.send(formatReviewMarkdown(review.result));
  });

  api.get('/reviews/:id', (req: Request, res: Response) => {
    const id = req.params.id;
    const review = typeof id === 'string' && REVIEW_ID.test(id) ? store.getReview(id) : null;
    if (!review) {
      fail(res, 404, 'NOT_FOUND', 'Review not found.');
      return;
    }
    res.json({ review });
  });

  api.delete('/reviews/:id', (req: Request, res: Response) => {
    const id = req.params.id;
    const deleted = typeof id === 'string' && REVIEW_ID.test(id) ? store.deleteReview(id) : false;
    if (!deleted) {
      fail(res, 404, 'NOT_FOUND', 'Review not found.');
      return;
    }
    res.status(204).end();
  });

  app.use('/api', rateLimitWrites, api);
  app.use('/api', (_req: Request, res: Response) => {
    fail(res, 404, 'NOT_FOUND', 'API route not found.');
  });

  if (config.webDir) {
    const webDir = resolve(config.webDir);
    app.use(
      express.static(webDir, {
        index: false,
        setHeaders: (res, filePath) => {
          if (filePath.includes(`${sep}assets${sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      }),
    );
    app.use((req: Request, res: Response, next: NextFunction) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        next();
        return;
      }
      if (extname(req.path) !== '') {
        next();
        return;
      }
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(join(webDir, 'index.html'), (error) => {
        if (error) next(error);
      });
    });
  }

  app.use((_req: Request, res: Response) => {
    fail(res, 404, 'NOT_FOUND', 'Route not found.');
  });

  app.use((error: unknown, req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) {
      next(error);
      return;
    }
    const candidate = error as { type?: string; status?: number };
    if (candidate?.type === 'entity.too.large') {
      fail(res, 413, 'PAYLOAD_TOO_LARGE', 'Request body exceeds the allowed size.');
      return;
    }
    if (candidate?.type === 'entity.parse.failed') {
      fail(res, 400, 'INVALID_JSON', 'Request body must be valid JSON.');
      return;
    }
    if (candidate?.type === 'charset.unsupported' || candidate?.type === 'encoding.unsupported') {
      fail(res, 415, 'UNSUPPORTED_MEDIA_TYPE', 'Request body encoding is not supported.');
      return;
    }
    logger.error('unhandled request error', {
      method: req.method,
      path: req.path,
      error: error instanceof Error ? error.message : 'unknown',
    });
    fail(res, 500, 'INTERNAL_ERROR', 'Something went wrong while handling the request.');
  });

  return app;
}
