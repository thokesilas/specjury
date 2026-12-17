# Architecture

**Created by Thoke Silas Nchabeleng** · © 2026 Thoke Silas Nchabeleng

## System shape

```text
                    ┌─────────────────────────────────────────────┐
                    │                 src/core                    │
Browser (React) ───►│ parseSpec → compareSpecs → ReviewResult     │◄─── CLI (src/cli)
                    │        │          │            │            │
                    │   refs/parse  diff rules   formatters       │
                    └────────┬────────────────────┬───────────────┘
                             │                    │
                    ┌────────▼────────┐  ┌────────▼────────┐
                    │  src/server     │  │ dist/cli.js     │
                    │ Express + zod   │  │ file I/O        │
                    │ SQLite store    │  │ exit codes      │
                    │ static dist/web │  └─────────────────┘
                    └─────────────────┘
```

The browser also imports `src/core` directly to compute the home page sample verdict and the "Copy Markdown" report. In production the browser bundle and API come from the same Express origin.

## Core modules

| Module | Responsibility |
| --- | --- |
| `src/core/types.ts` | Shared `Finding`, `ReviewResult`, `ReviewSummary`, `SavedReview`, and spec summary types. |
| `src/core/errors.ts` | `SpecError` with stable codes and optional line/column location. |
| `src/core/refs.ts` | JSON Pointer decoding/resolution, local `$ref` chain resolution with cycle guard, deterministic operation collection. |
| `src/core/parse.ts` | `yaml` document parsing, structural validation, OpenAPI dialect checks, ref validation, cyclic YAML alias detection, spec summary. |
| `src/core/schema-diff.ts` | Schema comparison: types/nullability, enums/const, properties/required, additionalProperties, items, constraints, format, docs, deprecation, access flags, default, XML, composition/unknown keywords, per-top-level-call cycle guard. |
| `src/core/security.ts` | Effective security requirement comparison and security scheme definition comparison. |
| `src/core/diff.ts` | Orchestrates metadata, servers, operations, parameters, request bodies, content, responses, headers, operation security, counts, and changes. |
| `src/core/verdict.ts` | Counts, verdict precedence, singular/plural summaries, review-required flag. |
| `src/core/version.ts` | SemVer next-version suggestion for base `info.version`. |
| `src/core/findings.ts` | Stable sorting, `F-###` IDs, canonical/preview helpers, inline sanitization. |
| `src/core/format.ts` | Text, Markdown (escaped), and JSON report formatters. |
| `src/core/summary.ts` | Projects a `ReviewSummary` from a saved result. |
| `src/core/demo.ts` | Fictional Ledgerline sample specs as YAML strings. |

### Ordering and determinism

- Operations are collected by sorted path, then sorted HTTP method; rules iterate sorted keys.
- Draft findings are sorted by impact (`breaking`, `risky`, `compatible`, `docs`), operation key, location, rule ID, title, detail, then assigned `F-001…` IDs.
- No randomness, timestamps, or locale-dependent output exists in the diff engine.
- A fresh schema pair seen-set is created for every top-level schema diff call. This prevents infinite recursion on recursive `$ref`s while still reporting a shared component for every operation that consumes it.

## Server modules

| Module | Responsibility |
| --- | --- |
| `src/server/config.ts` | Pure `loadConfig(env)` with validation and ranges. |
| `src/server/logger.ts` | JSON line logger and silent logger; no body/spec logging. |
| `src/server/db.ts` | `openDatabase(path)` → `ReviewStore`; migrations, WAL for file DBs, prepared statements, row mapping. |
| `src/server/app.ts` | `createApp({ config, store, logger })`; middleware ordering: headers → request log → origin guard → JSON parser → routes (`/api` rate limit) → API 404 → static/SPA → 404 → error handler. |
| `src/server/index.ts` | Loads optional `.env`, detects `dist/web`, opens DB, listens, handles startup errors and graceful shutdown. |

### Database schema (migration 1)

- `schema_migrations (version PK, name, applied_at)`
- `reviews (id PK, created_at, base_name, head_name, title, verdict, verdict_label, suggested_version, proposed_version, counts_total, counts_breaking, counts_risky, counts_compatible, counts_docs, result_json)`
- Index `idx_reviews_created_at (created_at DESC, id DESC)`

Migrations run in a transaction at startup; each version is recorded once. Review list queries select summary columns only; detail queries add `result_json`.

### Request pipeline and security boundaries

1. Security headers (CSP added in production).
2. Request completion logger (method, path without query, status, duration).
3. `/api` mutation origin check before any body parsing (exact `Origin` host === `Host` when `Origin` is present).
4. `express.json` with a derived byte limit.
5. `/api` mutation rate limiter (fixed 60-second window per `req.ip`; proxy trust disabled).
6. Route validation (`zod`) → UTF-8 per-spec size check → spec parsing (both sides collected) → `compareSpecs` → SQLite insert.
7. API 404, static files, extensionless SPA fallback, final 404.
8. Error handler maps body-parser errors to JSON 400/413/415 and logs only the error message for unexpected failures.

## Build

- `scripts/build-server.mjs` runs esbuild twice: `src/server/index.ts` → `dist/server.js`, `src/cli/index.ts` → `dist/cli.js` with a `#!/usr/bin/env node` banner. `node:sqlite` is explicitly marked external so the `node:` prefix is preserved.
- `vite build` emits the studio to `dist/web` (hashed JS/CSS, self-hosted font subsets, `index.html`).
- `build:server` does not clear `dist/`, so rebuilding the server alone does not delete `dist/web`.

## Testing map

- `tests/core/parse.test.ts`, `refs.test.ts` — syntax/structure validation, refs, aliases.
- `tests/core/schema.test.ts`, `operations.test.ts`, `security.test.ts`, `metadata.test.ts` — rule families and verdict precedence.
- `tests/core/verdict.test.ts`, `format.test.ts`, `summary.test.ts`, `demo.test.ts` — wording, SemVer, formats, escaping, sample case and fixture sync.
- `tests/server/db.test.ts`, `config.test.ts`, `api.test.ts` — storage, config, HTTP behavior, security controls, logging, static serving.
- `tests/cli/run.test.ts` — CLI output, formats, exit codes, error paths.
- `tests/web/files.test.ts` — upload size checks and formatting helpers.
- `tests/fixtures/` — generated Ledgerline YAML for CLI/demo tests.

## Known architectural limits

- No external `$ref` bundler; the engine expects a single resolved document.
- Composition keywords are compared as canonical subtrees (docs stripped) and reported for manual review when they differ.
- Operation-level reachability bounds schema diffing; unused component schemas/parameters/responses are not traversed.
- Local history is single-user and unauthenticated by design; public deployment requires an external access-control layer.
