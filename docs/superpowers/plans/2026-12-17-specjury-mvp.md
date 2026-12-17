# SpecJury MVP Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `executing-plans` to implement this plan task-by-task (the user requested autonomous delivery; no separate approval round). Steps use checkbox (`- [ ]`) syntax.

**Goal:** Ship a local-first OpenAPI contract review studio + CLI that returns a SemVer verdict, migration-ready findings, history, and shareable reports.

**Architecture:** One TypeScript package. `src/core` holds parsing, reference resolution, the deterministic diff/verdict engine, report formatters, and bundled demo specs. `src/server` exposes a small Express API and serves the built Vite React app, persisting reviews in SQLite via `node:sqlite` with a migrations table. `src/cli` bundles the core into a `specjury` binary. Tests use Vitest + Supertest; browser verification uses real flows at desktop and mobile widths.

**Tech Stack:** Node `>=22.13.0`, TypeScript, Express 5, zod, `yaml`, `node:sqlite`, React 19, Vite 7, lucide-react, Fontsource variable fonts, tsup, tsx, Vitest, Supertest.

**Spec:** `docs/superpowers/specs/2026-12-17-specjury-design.md`

## Global Constraints

- Palette only: `#080808`, `#151515`, `#FFFFFF`, `#A1A1AA`, `#FFD400`, `#292929`; no purple, no decorative gradients, no extra severity hues.
- Creator credit exactly `Created by Thoke Silas Nchabeleng`; copyright `© 2026 Thoke Silas Nchabeleng`.
- No hardcoded secrets, no external network calls from the app, no telemetry, no fake data presented as real. Demo data is labeled "Sample case".
- OpenAPI 3.0.x and 3.1.x only; Swagger 2.0 rejected with guidance.
- Default bind `127.0.0.1:8787`; default DB `./data/specjury.db`; default max spec 1 MiB.
- Verdict precedence: breaking → major; else compatible → minor; else risky/docs → patch; no findings → none.
- Default CLI gate `--fail-on breaking`; exit 0 pass, 1 policy failure, 2 usage/IO/parse error.
- Intentional validation, TS strict mode, no `any` leakage in public interfaces.

## Review Focus

- **Response semantics:** removing/optionalizing response fields and adding brand-new required response fields are breaking; tightening output constraints is compatible; widening output is risky; type replacement is breaking in both directions.
- **Schema blind spots:** unsupported or unhandled schema keywords, composition keywords, format/default/xml changes, and boolean schema forms must surface as at least `risky` when changed, never silently vanish.
- **Untrusted input:** malformed YAML, cyclic aliases, dangling/external refs, oversized specs, odd file names, and Markdown-breaking characters must produce clean errors or safe escaping, never crashes or injected report structure.
- **Persistence and limits:** history ordering, delete/404 behavior, body-size 413s, rate limiting (429), and parameterized IDs must work and be tested.
- **Verdict edges:** non-SemVer versions, pre-release strings, info.version-only changes, risky-only changes, and no-change reviews must produce the documented verdict and suggested version.

---

### Task 1: Project foundation and core types

**Files:**
- Create: `package.json`, `.gitignore`, `.env.example`, `tsconfig.json`, `vitest.config.ts`, `vite.config.ts`, `tsup.config.ts`, `index.html` placeholder, `src/web/main.tsx` placeholder
- Create: `src/core/types.ts`, `src/core/demo.ts` (initially empty exported strings filled in Task 3)
- Test: `tests/core/verdict.test.ts` (semver helper tests)

**Interfaces:**
- Produces: `Impact`, `VerdictLevel`, `Finding`, `SpecSummary`, `ReviewResult`, `ReviewSummary`, `SavedReview`, `SpecError` in `src/core/types.ts`; script names `dev`, `dev:server`, `dev:web`, `build`, `build:server`, `build:web`, `start`, `typecheck`, `test`, `test:watch`, `demo`, `cli`.
- Produces: `suggestNextVersion(version: string, level: VerdictLevel): string | null`.

- [ ] Write package manifests/configs and install dev/runtime dependencies; confirm `npm install` succeeds on Node 26.
- [ ] Write failing tests for version suggestion: `1.4.2` + major → `2.0.0`, minor → `1.5.0`, patch → `1.4.3`; `v2.0.0-beta.1` + major → `3.0.0`; `2026-01` and `1.4` → `null`; `level none` → `null`.
- [ ] Implement `core/version.ts` and verify tests pass; run typecheck.

### Task 2: Spec parsing, validation, and reference helpers

**Files:**
- Create: `src/core/parse.ts`, `src/core/refs.ts`
- Test: `tests/core/parse.test.ts`, `tests/core/refs.test.ts`

**Interfaces:**
- Produces: `parseSpec(content: string): ParsedSpec` where `ParsedSpec = { doc: OpenApiDoc; summary: SpecSummary }`; throws `SpecError` with `code`, `message`, optional `line`, `column`.
- Produces: `resolvePointer(doc, ref)`, `resolveLocal(doc, node)`, `collectOperations(doc)` returning entries `{ method, path, key, operation, pathItem }`; `isPlainObject(value)`.
- Consumes: types from Task 1.

- [ ] Tests: valid YAML and JSON specs (OpenAPI 3.0.3 and 3.1.0) summarize title/version/operation count; empty content, invalid YAML, non-object root, missing/unsupported `openapi`, Swagger 2.0, missing `info.title`/`info.version`, non-string version, invalid paths key, operation without `responses`, external `$ref`, dangling local `$ref`, and cyclic YAML alias all throw `SpecError` with helpful messages.
- [ ] Tests: `$ref` resolution for `#/components/schemas/Name`, escaped `~0`/`~1` pointer tokens, URL-encoded fragments, shared YAML anchors still accepted, path-item `$ref`.
- [ ] Implement parse/ref modules and pass tests.

### Task 3: Diff engine and demo fixtures (TDD by rule family)

**Files:**
- Create: `src/core/diff.ts`, `src/core/schema-diff.ts`, `src/core/security.ts` (if diff splits cleanly), `src/core/verdict.ts`, `src/core/findings.ts`
- Modify: `src/core/demo.ts`
- Test: `tests/core/schema.test.ts`, `tests/core/operations.test.ts`, `tests/core/security.test.ts`, `tests/core/demo.test.ts`, `tests/core/determinism.test.ts`

**Interfaces:**
- Produces: `compareSpecs(base: ParsedSpec, head: ParsedSpec): ReviewResult` (IDs `F-001…`, sorted by impact then operation then location then ruleId/title).
- Produces: `formatReviewText(result)`, `formatReviewMarkdown(result)`, `buildReviewSummary(id, createdAt, baseName, headName, result)`.
- Produces: `DEMO_BASE_SPEC`, `DEMO_HEAD_SPEC`, `DEMO_FILES`.
- Consumes: Tasks 1–2.

- [ ] Write failing tests for operations: removed op breaking, added op compatible; operationId change risky; deprecated addition risky / removal compatible; docs-only summary/description/tags → docs.
- [ ] Write failing tests for parameters: required added breaking, optional added compatible, removed breaking, required true→false compatible, constraint/type/enum schema changes on query params; style/explode risky; docs ignored into docs.
- [ ] Write failing tests for request bodies: required addition breaking, optional addition compatible, required flag false→true breaking, removal breaking, media type removed breaking/added compatible, schema changes.
- [ ] Write failing tests for responses: removed code breaking; added 2xx compatible, added 4xx/default risky; media type removal breaking/addition compatible; header removal breaking/added compatible; schema rules in response context (see Review Focus).
- [ ] Write failing tests for schema families: types (`integer`→`string` breaking both contexts; nullable variants), required/property additions/removals, enums/const, bounds/pattern/multipleOf/uniqueItems in both request and response directions, `additionalProperties`, `items`, `format`, `default`, `xml`, `deprecated`, docs fields, boolean schemas, and composition/unsupported keywords → risky. Recursive `$ref` (tree schema) must terminate and detect a nested change.
- [ ] Write failing tests for security: effective operation security (root + override, `[]`, `{}`), added alternative compatible, removed alternative/changed scope breaking, security scheme removal/changed breaking, additions compatible.
- [ ] Write failing tests for servers and metadata: removed/default URL change risky, added compatible, description-only docs; `info.version` change is docs and does not override verdict.
- [ ] Write failing tests for verdict precedence and determinism: breaking+compatible → major; compatible+risky → minor; risky-only → patch; docs-only → patch; identical → none; reversed spec operation order yields identical sorted findings/IDs.
- [ ] Build demo specs (`Ledgerline`, base `1.4.2` → proposed `1.5.0`) covering every impact; test expected verdict `major`, suggested `2.0.0`, and representative counts/findings.
- [ ] Implement diff modules incrementally, running each test group to green; ensure every visible string is spec-derived data only.

### Task 4: Report formatters

**Files:**
- Create: `src/core/format.ts` (if not created in Task 3)
- Test: `tests/core/format.test.ts`

**Interfaces:**
- Produces: `formatReviewMarkdown(result): string`, `formatReviewJson(result): string`, `formatReviewText(result): string`.

- [ ] Tests: Markdown includes title, case verdict, suggested bump, summary counts, operations added/removed, findings grouped by impact with detail/migration; JSON round-trips to the original result; text output includes verdict, counts, finding locations.
- [ ] Tests: hostile spec values (`|`, backticks, newlines, `<script>`, `[link](url)`) in titles/descriptions/file names cannot break table cells/headings or inject raw HTML (table pipes escaped, control characters stripped, code spans safely fenced).
- [ ] Implement formatters and pass tests.

### Task 5: SQLite persistence and Express API

**Files:**
- Create: `src/server/config.ts`, `src/server/db.ts`, `src/server/logger.ts`, `src/server/app.ts`, `src/server/index.ts`
- Test: `tests/server/api.test.ts`, `tests/server/db.test.ts`

**Interfaces:**
- Produces: `loadConfig(env?): AppConfig` (`port`, `host`, `databasePath`, `maxSpecBytes`, `writeRateLimit`, `isProduction`); `openDatabase(path)` with `migrate()`, review CRUD, `close()`; `createApp({ config, store, logger? }): express.Express`.
- Endpoints per design; review create returns 201 `{ review: SavedReview }`, list returns `{ reviews: ReviewSummary[] }`, detail `{ review }`.
- Consumes: core `parseSpec`, `compareSpecs`, `formatReviewMarkdown/Json`, `buildReviewSummary`.

- [ ] Tests (temp SQLite file/dir + Supertest): migrations idempotent; create valid review persists and returns id/result; list newest first with counts; detail; delete 204 then 404; unknown id 404.
- [ ] Tests: zod validation failures 400 with field-level details (`issues` array); invalid base/head specs 400 naming `base`/`head`; malformed JSON 400; oversize body 413; unsupported report format 400.
- [ ] Tests: `GET /api/health`; security headers (`x-content-type-options`, `x-frame-options`, `referrer-policy`, CSP in production mode); cross-origin POST/DELETE rejected 403; rate limit 429 after configured write count; report markdown/json content types and sanitized `Content-Disposition`; path traversal style ids rejected/404.
- [ ] Implement config (loads optional `.env` via Node built-in), logger with redaction (never log bodies/spec content), migrations, repository with prepared statements, app middleware, error handler, production static serving with SPA fallback excluding `/api`.
- [ ] Verify with tests and `npm run typecheck`.

### Task 6: CLI

**Files:**
- Create: `src/cli/index.ts`, `src/cli/run.ts`
- Test: `tests/cli/run.test.ts`

**Interfaces:**
- Produces: `runCli(argv: string[], io?: CliIo): number` (argv after node/script).
- `specjury check <base> <head> [--format text|markdown|json] [--output file] [--fail-on breaking|never] [--help] [--version]`.

- [ ] Tests using temp fixture files and in-memory IO: breaking demo exits 1 and prints verdict; compatible-only exits 0; `--fail-on never` exits 0 on demo; JSON is parseable with no banner; Markdown written to `--output`; missing file/parse error exits 2 with message on stderr; bad flag/format exit 2; unwritable output path exits 2; `--help`/`--version` exit 0.
- [ ] Implement `runCli` and thin bin with shebang; add `bin` entry `specjury` and `demo` script (`tsx src/cli/index.ts check tests/fixtures/demo-base.yaml tests/fixtures/demo-head.yaml --fail-on never` or equivalent).
- [ ] Add demo spec files under `tests/fixtures/` generated from `DEMO_BASE_SPEC`/`DEMO_HEAD_SPEC` (kept in sync by test).

### Task 7: Frontend shell, router, API client, home page

**Files:**
- Create: `src/web/main.tsx`, `src/web/App.tsx`, `src/web/router.ts`, `src/web/api.ts`, `src/web/styles.css`, `src/web/components/*` (Logo, Footer, Nav, VerdictBadge, FindingCard, CopyButton, CodeBlock, etc.), `src/web/pages/HomePage.tsx`, `public/favicon.svg`
- Test: `tests/web/format.test.ts` or helper tests for client-side utilities (`formatDate`, file size validation, class names) — UI verified in browser in Task 9.

**Interfaces:**
- Produces routes `/`, `/studio`, `/reviews`, `/reviews/:id`, `/docs`; API functions `createReview`, `listReviews`, `getReview`, `deleteReview`, `reportUrl`; shared `SeverityPill`, `VerdictMark`, `CopyButton`.
- Consumes: API endpoints from Task 5, demo strings from Task 3.

- [ ] Import Fontsource fonts + CSS; build design tokens and base component styles strictly per palette.
- [ ] Home: nav, hero with verbatim sample verdict artifact (derived from demo result at build/runtime via `compareSpecs` in browser bundle, labeled "Sample case"), feature evidence strip, how-it-works, real CLI snippet, CTA "Try the sample case" linking to `/studio?sample=1`, about/creator section, footer.
- [ ] Verify typecheck. (Full browser flow check in Task 9.)

### Task 8: Studio, Reviews, Review detail, Docs

**Files:**
- Create: `src/web/pages/StudioPage.tsx`, `src/web/pages/ReviewsPage.tsx`, `src/web/pages/ReviewDetailPage.tsx`, `src/web/pages/DocsPage.tsx`, `src/web/lib/files.ts`
- Test: `tests/web/files.test.ts` for client-side file validation/truncation helpers.

**Interfaces:**
- Studio: two spec panels (base/head), file picker + drag/drop + paste, per-panel error, "Load sample case", "Clear", submit disabled while invalid/loading; `?sample=1` preloads demo.
- Reviews: loading skeleton, error + retry, empty state, filter chips, rows with verdict/counts/date.
- Detail: verdict header, suggested bump, counts, filters, finding cards with migration callout, empty filtered state, copy Markdown, download `.md`/`.json`, delete with inline confirm, back link; loading/error/not-found states.
- Docs: quick start, verdict rules table, coverage, CLI reference, CI YAML snippet, env config, API reference, limitations, security, creator credit.

- [ ] Implement Studio flows and verify typecheck/build.
- [ ] Implement Reviews + Detail flows (copy uses clipboard with fallback message; download via Blob; delete redirects to `/reviews`).
- [ ] Implement Docs page and footer/creator credit on every page.
- [ ] Responsive CSS at 1024/768/390 widths; mobile nav usable; focus-visible styles; reduced-motion media query; aria-live for async errors and copy status.

### Task 9: Open-source housekeeping and browser verification

**Files:**
- Create: `README.md`, `LICENSE`, `CONTRIBUTING.md`, `SECURITY.md`, `CHANGELOG.md`, `CODE_OF_CONDUCT.md`, `.github/workflows/ci.yml`, `.github/ISSUE_TEMPLATE/bug_report.yml`, `.github/ISSUE_TEMPLATE/feature_request.yml`, `.github/pull_request_template.md`
- Create: `docs/screenshots/*.png` (real captures), `docs/ARCHITECTURE.md` (brief)
- Modify: `package.json` scripts/metadata, `.gitignore`

- [ ] Run full build (server + web), production start, and all tests.
- [ ] Browser-verify desktop + mobile: home renders, sample case loads via CTA, submit navigates to detail, filters work, copy shows feedback, downloads contain content, history persists across reload, delete returns empty state, invalid YAML shows per-panel errors, docs readable, no console errors, no horizontal overflow at 390px. Fix any bug found and rerun tests.
- [ ] Capture real screenshots (home desktop, studio desktop, review detail desktop, review detail or home mobile) into `docs/screenshots/`; verify visually.
- [ ] Write README with exact features, screenshots, stack, install/run/config, CLI, security notes, limitations, roadmap, creator credit; ensure claims match verified behavior.
- [ ] Add GitHub community files, CI workflow (npm ci, typecheck, test, build, CLI demo smoke + audit), changelog `1.0.0`.
- [ ] Run `npm audit --omit=dev`; record result. Run final `npm run typecheck && npm test && npm run build`; verify demo CLI output/exit code.
- [ ] Initialize git repository on `main` and create an initial commit if git identity is available; never add `.env`, DB, or node_modules.

## Self-review notes

- All design goals map to tasks 1–9; persistence, input hardening, blind-spot rules, report escaping, and verdict edges each have named tests (Review Focus).
- Public names are fixed in Interfaces blocks and reused consistently (`compareSpecs`, `parseSpec`, `buildReviewSummary`, `formatReviewMarkdown`, `runCli`, `createApp`).
- No unresolved placeholders: demo contents are specified in Task 3; screenshots are produced in Task 9.
