# SpecJury

**Know what your API change breaks — before your consumers do.**

SpecJury is a local-first OpenAPI contract review studio and CLI. It compares a base and a proposed OpenAPI 3.0/3.1 spec, classifies every difference as **breaking**, **needs review**, **compatible**, or **docs**, returns a **SemVer verdict**, and writes plain-English migration notes for the people consuming your API.

> Created by **Thoke Silas Nchabeleng** · © 2026 Thoke Silas Nchabeleng · MIT License

---

## What it does

Paste two versions of an OpenAPI document (or run one CLI command). SpecJury returns:

- **A verdict:** `MAJOR`, `MINOR`, `PATCH`, or `NONE`.
- **A suggested next SemVer:** for the bundled sample, base `1.4.2` + 12 breaking changes → **`2.0.0`**, even though the author proposed `1.5.0`.
- **Evidence:** numbered findings with impact, location, rule, detail, before/after values, and migration guidance.
- **A shareable artifact:** Markdown or JSON report, ready for a pull request or CI artifact.
- **A local paper trail:** every review is saved to SQLite and listed in your review history.

The home page verdict card is computed live from the bundled **Ledgerline** sample case using the same engine as every other review. Ledgerline is fictional demo data, clearly labeled as a sample.

## The problem it solves

API producers change OpenAPI files every day. Reviewers see a large YAML diff and have to reason about which edits break existing consumers. Text diffs cannot tell a removed response field from a reordered list of tags, and heavyweight API governance suites are more than many teams need to answer one question:

> We changed the contract. Is this a major, minor, patch, or nothing — and what must consumers do about it?

SpecJury answers that question deterministically, locally, and with an artifact you can attach to the release conversation.

## Who should use it

- Backend and platform engineers who own OpenAPI 3.0/3.1 descriptions.
- API reviewers who approve contract changes in pull requests.
- Small teams and open-source maintainers who want a CI breaking-change gate without an account or hosted service.
- Anyone who wants to understand a breaking-change decision without relying on an LLM guess.

## Screenshots

Real captures of the production build with the bundled sample case and local review history.

### Home

![SpecJury home page with the sample Ledgerline verdict docket](docs/screenshots/home-desktop.png)

### Contract studio

![SpecJury contract studio with the base and head Ledgerline specs loaded](docs/screenshots/studio-desktop.png)

### Review detail

![SpecJury review detail showing a MAJOR verdict, finding counts, operation changes, and findings](docs/screenshots/review-desktop.png)

### Review history

![SpecJury review history showing major, minor, patch, and no-change reviews](docs/screenshots/reviews-desktop.png)

### Documentation

![SpecJury documentation page](docs/screenshots/docs-desktop.png)

### Mobile (390 px)

| Home | Studio | Review detail | Docs |
| --- | --- | --- | --- |
| ![Mobile home](docs/screenshots/home-mobile.png) | ![Mobile studio](docs/screenshots/studio-mobile.png) | ![Mobile review detail](docs/screenshots/review-mobile.png) | ![Mobile documentation](docs/screenshots/docs-mobile.png) |

## Main features

- **OpenAPI 3.0.x and 3.1.x**, JSON or YAML, single bundled documents. Swagger 2.0 is rejected with conversion guidance.
- **Spec panel in the studio:** paste, choose a file, or drag and drop; editable file name; byte and line counters; per-panel validation; sample case; clear; keyboard submit (`Ctrl/⌘ + Enter`).
- **Deterministic diff engine** covering operations, parameters, request bodies, responses, headers, media types, schemas, security requirements and schemes, servers, and metadata.
- **SemVer verdict and next-version suggestion** with explicit precedence and singular/plural summaries.
- **Migration guidance** on every breaking or risky finding.
- **Review history** in local SQLite, newest first, with verdict filters, empty/loading/error states, and inline-confirmed delete.
- **Reports:** copy Markdown, download `.md` or `.json` (safe filenames and escaped Markdown).
- **CLI:** `specjury check <base> <head>` with text/Markdown/JSON output, `--output`, and `--fail-on breaking|never`.
- **In-app documentation:** rulebook, CLI, CI example, HTTP API, configuration, security notes, limitations, and roadmap.
- **Hardened local server:** security headers and production CSP, bounded request/spec sizes, YAML alias and cycle guards, local-ref validation, same-origin mutation checks, in-memory write rate limiting, parameterized SQLite, no telemetry or outbound calls.

## How the verdict works

| Impact | Meaning | Effect on verdict |
| --- | --- | --- |
| **Breaking** | Existing consumers can stop working: something they rely on was removed, narrowed, or made stricter. | Forces **MAJOR** |
| **Needs review** (risky) | Behavior widens or needs a human call, e.g. a new enum value, looser output bound, or a composed schema change. | Alone → **PATCH**; with compatible findings → **MINOR** |
| **Compatible** | Non-breaking additions or relaxations: new optional inputs, new operations, tightened output guarantees. | No breaking findings → **MINOR** |
| **Docs** | Descriptions, examples, summaries, tags, or metadata only. | Alone → **PATCH** |

Precedence: `any breaking → MAJOR`, else `any compatible → MINOR`, else `any risky or docs → PATCH`, else `no findings → NONE`.

The engine reads the base spec's `info.version` to suggest the next SemVer (`v?MAJOR.MINOR.PATCH`, optional prerelease/build). Changing `info.version` in the head spec is recorded as Docs and never overrides the verdict. Non-SemVer versions get no suggestion.

Risky findings do not fail the default CLI gate; they are shown prominently for human review.

See the in-app [Documentation](http://127.0.0.1:8787/docs) after starting the app, or the design spec at [`docs/superpowers/specs/2026-12-17-specjury-design.md`](docs/superpowers/specs/2026-12-17-specjury-design.md), for the full rule behavior and limitations.

## Technology stack

- **Language:** TypeScript (strict) on Node.js `>=22.13.0`; developed and verified on Node 26.13.0.
- **Core:** zero-dependency rule engine (plus `yaml` for safe YAML parsing), shared by the browser studio, server, and CLI.
- **Server:** Express 5, zod validation, Node built-in `node:sqlite` with a migrations table, custom structured logger and security middleware.
- **Web:** React 19, Vite 8, lucide-react icons, self-hosted variable fonts (`@fontsource-variable/inter`, `@fontsource-variable/jetbrains-mono`), hand-written CSS with three-layer design tokens. No UI kit, no Tailwind, no CSS framework.
- **CLI:** one esbuild bundle (`dist/cli.js`), shebang included, no database dependency.
- **Tests:** Vitest, Supertest, Node's built-in assertions through Vitest.
- **Build:** esbuild for server and CLI (`scripts/build-server.mjs`), Vite for the studio.

No account, API key, telemetry, external font CDN, or outbound network call is needed at runtime.

## Installation

Requirements: **Node.js 22.13 or newer** (Node 22 LTS, 24, or 26) and npm.

```bash
git clone <your-repository-url> specjury
cd specjury
npm ci
npm run build
npm start
```

Open **http://127.0.0.1:8787**. The SQLite database and its parent folder are created automatically at `./data/specjury.db`.

> SpecJury is not published to npm yet. Install from source and use `npm link` locally to expose the `specjury` command.

### Development

```bash
npm run dev
```

This starts the API on `127.0.0.1:8787` (tsx watch) and the Vite studio on `http://localhost:5173` with `/api` proxied to the API. You can also run the two processes separately with `npm run dev:server` and `npm run dev:web`.

### Try the sample in the terminal

```bash
npm run demo
# or the built CLI:
node dist/cli.js check tests/fixtures/demo-base.yaml tests/fixtures/demo-head.yaml --fail-on never
```

The sample is fictional Ledgerline API data: `1.4.2` → proposed `1.5.0` yields a **MAJOR** verdict, 29 findings (12 breaking, 4 needs review, 10 compatible, 3 docs), and a suggested bump to **2.0.0**.

## Configuration

Copy `.env.example` to `.env` if you want to override defaults. `.env` is loaded from the working directory when present. No secrets are required.

| Variable | Default | Purpose |
| --- | --- | --- |
| `SPECJURY_PORT` | `8787` | HTTP port (`1–65535`). |
| `SPECJURY_HOST` | `127.0.0.1` | Bind address. Keep loopback for local, single-user use. |
| `SPECJURY_DATABASE_PATH` | `./data/specjury.db` | SQLite file; parent folders are created automatically. |
| `SPECJURY_MAX_SPEC_KB` | `1024` | Per-spec size limit in KiB (`16–10240`). |
| `SPECJURY_WRITE_RATE_LIMIT` | `60` | Write requests (`POST`/`DELETE`) per IP per minute before HTTP 429. |
| `SPECJURY_WEB_DIR` | auto-detected | Optional folder containing the built studio (`index.html` + assets). |
| `NODE_ENV` | unset | Set to `production` to emit the Content-Security-Policy header. |

## How to run it

| Task | Command |
| --- | --- |
| Production build | `npm run build` |
| Start server + built studio | `npm start` → `http://127.0.0.1:8787` |
| Dev API + Vite studio | `npm run dev` → studio on `http://localhost:5173` |
| Type-check | `npm run typecheck` |
| Run the test suite | `npm test` |
| CLI in a checkout | `npm run cli -- check base.yaml head.yaml` |
| Expose the CLI locally | `npm link`, then `specjury --help` |
| Built CLI directly | `node dist/cli.js check base.yaml head.yaml` |

### CLI

```text
specjury check <base> <head> [options]

Options:
  --format <text|markdown|json>   Report format (default: text)
  --output <file>                 Write the report to a file instead of stdout
  --fail-on <breaking|never>      Exit 1 when breaking changes exist (default: breaking)
  -h, --help                      Show help
  -v, --version                   Show version

Exit codes:
  0  no policy failure
  1  breaking changes found with --fail-on breaking
  2  usage, file, or spec error
```

- JSON output is written to stdout with no banner (`json.loads` / `jq` friendly).
- With `--output`, only a one-line confirmation is printed to stdout and the report is written to the file.
- The CLI imports only the core, never the SQLite server, so runtime warnings cannot pollute JSON output.
- `--fail-on never` always prints the report and exits 0 unless a file/usage/spec error occurs.

### HTTP API

Base URL: `http://127.0.0.1:8787` (same origin as the studio).

| Method & path | Purpose | Response |
| --- | --- | --- |
| `GET /api/health` | Liveness and database check | `{ status, service, version, database }` |
| `POST /api/reviews` | Validate, compare, save. Body: `{ base: { name, content }, head: { name, content } }` | `201 { review }` |
| `GET /api/reviews?limit=50` | List summaries, newest first (`limit` 1–100) | `{ reviews }` |
| `GET /api/reviews/:id` | Fetch one full review | `{ review }` |
| `GET /api/reviews/:id/report?format=markdown\|json` | Download the report (default Markdown) | File attachment |
| `DELETE /api/reviews/:id` | Delete a saved review | `204 No Content` |

Errors use `{ "error": { "code", "message", "issues" } }`. Each issue has a `path` (for example `base.content` or `head.name`) and a `message`.

## Project structure

```text
specjury/
├─ src/
│  ├─ core/            # Parser, refs, diff rules, verdict, formatters, demo sample
│  ├─ server/          # Config, logger, SQLite store + migrations, Express app, entry
│  ├─ cli/             # runCli() + bin entry
│  └─ web/             # React studio, pages, components, API client, router, CSS
├─ tests/
│  ├─ core/            # Rule-engine, parser, formatting, determinism, demo tests
│  ├─ server/          # API, DB, config tests
│  ├─ cli/             # CLI behavior and error tests
│  ├─ web/             # Client helper tests
│  ├─ helpers/         # Test-only builders
│  └─ fixtures/        # Generated sample base/head YAML kept in sync by a test
├─ scripts/
│  └─ build-server.mjs # esbuild bundles for server and CLI
├─ docs/
│  ├─ screenshots/     # Real captures from the production build
│  ├─ ARCHITECTURE.md
│  └─ superpowers/     # Product design spec and implementation plan
├─ public/favicon.svg
├─ PRODUCT.md          # Product context
├─ DESIGN.md           # Visual system and palette rules
├─ .github/            # CI workflow, issue forms, PR template
├─ .env.example
├─ LICENSE
├─ SECURITY.md
├─ CONTRIBUTING.md
├─ CODE_OF_CONDUCT.md
└─ CHANGELOG.md
```

### Architecture in one paragraph

`src/core` contains no I/O: `parseSpec` validates and normalizes a document, `compareSpecs` runs deterministic rule modules and returns a `ReviewResult`, and formatters turn that result into text, Markdown, or JSON. The browser bundle calls the same core directly for the sample verdict and report copying. The Express server wraps the core with zod validation, limits, persistence, and static serving. The CLI wraps the core with file I/O and exit codes. The database stores review summaries as indexed columns and the full result payload as JSON; no raw spec bodies are stored.

More detail: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Testing and verification

```bash
npm run typecheck
npm test
npm run build
npm audit --omit=dev
```

The Vitest suite covers:

- Parsing and validation (YAML/JSON, OpenAPI 3.0/3.1, Swagger rejection, external/dangling refs, cyclic YAML aliases, line details).
- Rule families and both request/response directions: operation changes, parameters, request bodies, responses, headers, media types, types/nullability, properties/required, enums/const, constraints, `additionalProperties`, items, format/default/XML/deprecated/read-only, composition and unsupported keywords, recursive `$ref`s, and per-operation reporting of shared components.
- Security requirements, overrides, anonymous access, security schemes, and servers.
- Verdict precedence, singular/plural wording, SemVer suggestion edges, deterministic ordering and IDs, and the bundled sample case.
- Report formatting, JSON round-trip, and escape of hostile Markdown/HTML input.
- SQLite migrations/persistence, review lifecycle, validation issues, size limits, 413/400/404 behavior, security headers/CSP, cross-origin write blocking, write rate limiting, and log redaction.
- CLI success/failure exit codes, formats, file output, and error handling.

Browser verification was performed against the production build at 1440×1000 and 390×844: the sample CTA loads the studio, submitting stores and opens the review, impact filters change the result list, copy/download actions work, history persists across reloads, delete returns to the history empty state, invalid YAML maps to the correct spec panel, and no page has horizontal overflow.

## Security

SpecJury is designed for **local, single-user use**. It has no login. If you bind it to a public interface, place your own authenticated, TLS-terminating reverse proxy in front of it.

- Binds to `127.0.0.1` by default; no secrets or API keys are required or stored.
- No telemetry, analytics, or outbound network calls at runtime.
- YAML is parsed as data with a bounded alias count; cyclic YAML aliases are rejected. External `$ref` values are rejected and dangling local refs fail validation.
- Request body and per-spec byte limits are enforced; default maximum spec size is 1 MiB (configurable).
- Spec content and response bodies are never written to logs.
- State-changing browser requests carrying an `Origin` header must match the request host; writes are rate limited in memory per IP; reads are not limited.
- Security headers include `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, COOP/CORP, a permissions policy, disabled `x-powered-by`, and a production CSP (`font-src`/`img-src` allow `data:` for bundled fonts).
- SQLite access uses prepared statements. Report filenames are sanitized. Markdown exports escape untrusted spec text and control characters.
- Saved review payloads are derived findings, counts, and short value previews; raw spec bodies are not stored separately.

Report vulnerabilities privately as described in [`SECURITY.md`](SECURITY.md). Do not open a public issue with exploit details.

## Known limitations

- OpenAPI 3.0.x and 3.1.x only; Swagger 2.0 is rejected with conversion guidance.
- Single bundled documents only; external `$ref`s are rejected. Keywords placed beside a `$ref` are not evaluated.
- Composition and conditional schemas (`allOf`, `oneOf`, `anyOf`, `not`, `discriminator`) are not decomposed: changes are reported as **risky** for manual review. Docs-only edits inside a composition are ignored.
- Callbacks and webhooks are not diffed. Response links, content encodings, and operation-level servers are flagged risky when changed, not classified. Media examples are docs.
- Only components reachable from operations affect the verdict, except security schemes, which are always compared. Unused schemas or unused parameter/response components are not diffed.
- Structural validation checks what SpecJury needs, not every rule of the official OpenAPI specification. Use a dedicated validator for full conformance.
- Mixing 3.0 boolean exclusive bounds and 3.1 numeric exclusive bounds in one comparison is not precisely ranked.
- The write rate limiter is in-memory and resets on restart. Review history is not protected by per-user authentication.
- No live API probing, mocking, SDK generation, or auto-fixing is performed.
- The package is not published to npm yet and has no hosted demo. Run it locally from source.

The full list with explanations is in the in-app documentation (`/docs#limitations`) and the design spec.

## Roadmap

Planned directions, not shipped features:

- Configurable rule ignores and baselines in a project config file.
- Split-spec bundling and external `$ref` resolution.
- Deeper composition analysis (variant-level diffs for `allOf`/`oneOf`/`anyOf`).
- GitHub Action packaging, SARIF output, and PR annotations.
- Shareable/redactable report profiles for external reviewers.

## Contributing

Contributions are welcome. Read [`CONTRIBUTING.md`](CONTRIBUTING.md) and [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md) first. In short:

1. Open an issue or start from an existing one; small, focused pull requests work best.
2. Keep the architecture: pure core logic in `src/core`, I/O at the edges, strict TypeScript, no new dependency without a clear reason.
3. Write a failing test first for behavior changes, then implement until the suite is green.
4. Run `npm run typecheck && npm test && npm run build` before opening the PR.
5. Never paste secrets or private customer specs into issues, tests, or fixtures.

## License

[MIT](LICENSE) © 2026 Thoke Silas Nchabeleng.

## Creator

**Created by Thoke Silas Nchabeleng.**

SpecJury is an original open-source project: design, rule engine, studio, CLI, API, tests, and documentation. The bundled Ledgerline sample is fictional demo data.
