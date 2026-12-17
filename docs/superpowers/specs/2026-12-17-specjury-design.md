# SpecJury — Product Design

**Date:** 2026-12-17
**Creator:** Thoke Silas Nchabeleng
**Status:** Approved direction (user requested autonomous project discovery and delivery)

## 1. Intent

SpecJury is a local-first contract review studio and CLI for OpenAPI specifications. It compares a base API contract with a proposed contract, cross-examines every change against deterministic compatibility rules, returns a SemVer verdict, and hands back consumer-focused migration notes.

The product answers one question every API team faces before publishing a release:

> "We changed the contract. Is this a major, minor, patch, or nothing — and exactly what do consumers need to do about it?"

## 2. Problem

API producers change OpenAPI files every day. Reviewers see a large YAML diff and have to reason about which edits break existing consumers. Generic text diffs cannot tell a removed response field from a reordered list of tags. Existing API-diff tools are mostly CLI output or large governance platforms; many teams want a fast, understandable review artifact they can run locally, paste into a pull request, or gate in CI without an account or cloud upload.

## 3. Target audience

- Backend and platform engineers who own OpenAPI 3.0/3.1 descriptions.
- API reviewers who approve contract changes in pull requests.
- Small teams that need a CI breaking-change gate without a hosted service.
- Open-source maintainers who publish client SDKs and public HTTP APIs.

## 4. Why people would use it

- **Immediate value:** paste two specs or run one CLI command; no signup, no API key, no external calls.
- **A verdict, not just a diff:** maps findings to MAJOR / MINOR / PATCH / NONE and suggests the next version.
- **Actionable evidence:** every finding has an impact, location, plain-English detail, and migration guidance.
- **Shareable artifact:** one-click Markdown and JSON reports for pull requests.
- **Local history:** SQLite keeps past reviews so teams can revisit a decision.
- **CI-ready:** CLI exit codes fail a pipeline on breaking changes.

## 5. What makes it different

- The core deliverable is a **semantic-version verdict with migration guidance**, not an undifferentiated structural diff.
- **Design-first local studio** with a focused black / white / yellow visual identity; no accounts, telemetry, or external data flow.
- **Deterministic rule engine** in TypeScript: no model guesses, same inputs always produce the same finding IDs and counts.
- **Dual interface from one engine:** browser studio, CLI, and HTTP API share the same code.

Prior art reviewed: `oasdiff/oasdiff`, `OpenAPITools/openapi-diff`, `pb33f/openapi-changes`, Bump.sh, SpecShield. SpecJury is an original implementation with its own parser validation layer, rule engine, verdict model, product identity, UI, and API.

## 6. Approaches considered

| Approach | Shape | Trade-offs | Decision |
| --- | --- | --- | --- |
| A. OpenAPI contract verdict studio + CLI | Shared TS engine, React/Vite studio, Express API, SQLite history, Node CLI | Crowded category, but clear gap in approachable review artifact + CI gate; deterministic and testable | **Chosen** |
| B. Local log pattern explorer | Paste logs, cluster templates, timeline | Broad appeal, but clustering heuristics are noisy and less precise; harder to prove correctness | Rejected |
| C. Database migration safety linter | Parse SQL migrations and flag unsafe operations | High value, but requires very deep dialect-specific semantics and risks false confidence | Rejected |

## 7. Goals

- Compare OpenAPI 3.0.x / 3.1.x JSON or YAML documents with useful structural validation and clear errors.
- Classify each difference as `breaking`, `risky`, `compatible`, or `docs`.
- Return one of `major`, `minor`, `patch`, `none`; suggest the next SemVer when the base version parses as SemVer.
- Cover operations, parameters, request bodies, responses, headers, media types, schemas (properties, types, required, enums, constraints, formats, defaults, additionalProperties, items), security requirements and schemes, servers, and metadata.
- Provide a polished responsive studio, persisted review history, Markdown/JSON export, and a working CLI.
- Ship with tests, security headers, safe defaults, open-source community files, and real screenshots.

## 8. Non-goals and anti-goals

- No cloud accounts, hosted SaaS, billing, team RBAC, or telemetry.
- No AI/LLM calls or generative guesses.
- No live traffic capture, API mocking, or spec linting/style governance in the MVP.
- No Swagger 2.0 support; reject it with conversion guidance rather than mis-diffing it.
- No fake statistics, fabricated testimonials, placeholder buttons, or claims of full OpenAPI validation.
- No external URL fetching of specs (avoids SSRF and network dependence).

## 9. Key calls and constraints

### Stack

- TypeScript everywhere, Node.js `>=22.13.0` (developed on Node 26.13.0).
- Core: zero-dependency TypeScript plus `yaml` for safe YAML 1.2 parsing.
- Server: Express 5, `zod` for request validation, Node built-in `node:sqlite` (no native build step), parameterized SQL, migrations table.
- Web: React 19 + Vite 7, custom CSS (no UI kit or Tailwind), `lucide-react` icons, local variable fonts via Fontsource.
- CLI: `tsup` bundle with shebang, Node built-in argument parsing.
- Tests: Vitest + Supertest.

### Architecture

```
src/core      parse, refs, diff rules, verdict, markdown, text, demo fixtures
src/server    config, db + migrations, Express app, entrypoint
src/cli       check command
src/web       React app: home, studio, reviews, review detail, docs
tests         unit + API + CLI tests
docs          specs, plans, screenshots
```

### Compatibility rules (summary)

- **Request narrowing is breaking:** required additions, removals, type replacement, enum value removal, tighter bounds, new formats, fewer media types.
- **Response rules (specific clauses win over any summary):** removing a response field, making a previously required response field optional, adding a brand-new required response field, removing a response code/media type, or dropping a schema guarantee are breaking. Adding optional fields or tightening output guarantees are compatible. Widening output guarantees (new enum values, looser bounds, newly allowed types/properties) is risky. A type replacement (e.g. integer → string) is breaking in responses too.
- **SemVer inputs:** the engine reads base `info.version` only to suggest the next version. A base version matching `v?MAJOR.MINOR.PATCH` with optional prerelease/build metadata gets `major → (M+1).0.0`, `minor → M.(m+1).0`, `patch → M.m.(p+1)`, `none → null`; non-SemVer versions and 2-part versions return `null`. Changing `info.version` is recorded as a `docs` finding and never upgrades the verdict by itself.
- **SemVer verdict precedence:** any `breaking` → `major`; else any `compatible` → `minor`; else any `risky`/`docs` → `patch`; no findings → `none`. Golden tests cover breaking+compatible → major, compatible+risky → minor, risky-only → patch, docs-only → patch, and empty → none, plus deterministic finding IDs.
- **Operations:** removal breaking; addition compatible.
- **Security:** removed auth options or stricter effective requirements breaking; added alternative auth options compatible.
- **Servers:** removed/changed default server risky; added server compatible.
- **SemVer:** any `breaking` → `major`; else any `compatible` → `minor`; else any `risky`/`docs` → `patch`; no findings → `none`.
- `risky` findings do not fail the default CLI gate but are shown prominently for human review.
- Composition keywords (`allOf`, `oneOf`, `anyOf`, `not`), discriminator, and unsupported keywords are reported as `risky` when they differ, never silently ignored.

### API

- `GET /api/health`
- `POST /api/reviews` `{ base: { name, content }, head: { name, content } }` → 201 saved review
- `GET /api/reviews?limit=50` → summaries, newest first
- `GET /api/reviews/:id` → review detail
- `DELETE /api/reviews/:id` → 204
- `GET /api/reviews/:id/report?format=markdown|json` → downloadable report

### Database

SQLite file (`DATABASE_PATH`, default `./data/specjury.db`) with an applied-migrations table and a `reviews` table storing id, timestamps, file names, verdict summary columns for listing, and the full result JSON. No spec bodies are stored beyond the derived review result (names, metadata, findings, values shown in before/after previews).

### CLI

```
specjury check <base> <head> [--format text|markdown|json] [--output file] [--fail-on breaking|never]
```

Exit codes: 0 pass, 1 policy failure (breaking findings with default `--fail-on breaking`), 2 usage/IO/parse error.

### Design direction

- Palette strictly: `#080808` page, `#151515` surface, `#FFFFFF` primary text, `#A1A1AA` secondary, `#FFD400` accent, `#292929` borders. No purple, no decorative gradients, no extra semantic hues. Severity is communicated with yellow fill, outline, white, and muted grey plus explicit labels.
- Typography: Inter Variable for UI, JetBrains Mono for code and case metadata. Tight display headings, generous spacing, compact data density in reports.
- Visual language: editorial/legal "case file" framing (case reference, verdict, evidence, exhibits) executed as a modern developer tool, not a gimmick. Subtle ledger grid in hero, hairline borders, small radius (10–14px), restrained 150–200ms transitions.
- Pages: Home, Studio, Reviews (history), Review detail, Docs. Responsive at 390px and 1440px; keyboard accessible; visible focus; aria-live for async status; reduced-motion support.
- Demo data always labeled "Sample case" and built from a bundled fictional API (`Ledgerline`) that showcases every impact level.

### Security and operations

- Bind `127.0.0.1` by default; configurable host. No secrets required.
- JSON body limit derived from spec size limit; per-spec byte limit; YAML alias limit; reject cyclic YAML aliases and external or dangling `$ref`s with actionable messages.
- Security headers including CSP in production, `nosniff`, frame denial, referrer policy.
- Cross-origin write rejection via Origin check when an Origin header is present.
- In-memory rate limit on mutating endpoints (configurable for tests).
- Download filenames sanitized; Markdown export escapes untrusted spec text.
- No logging of spec contents; health endpoint; graceful shutdown closes SQLite.
- Tests must verify persistence, validation errors, report exports, CLI exit codes, security headers, and the demo review's expected verdict.

### Known MVP limitations (documented in README and Docs)

- Only OpenAPI 3.0.x/3.1.x; Swagger 2.0 rejected.
- Bundled single-file specs only; external `$ref`s rejected. Sibling keywords next to `$ref` are not evaluated.
- Composition/conditional schemas (`allOf`, `oneOf`, `anyOf`, `not`, `if/then/else`, discriminator) are not decomposed; they produce a manual-review finding when they differ.
- Callbacks, webhooks, links, encodings, examples validation, and operation-level `servers` are not diffed.
- Structural validation is intentional but not a complete OpenAPI schema validator.
- Local history has no authentication; intended for localhost/single-user use. Binding to a public interface requires an external auth/reverse proxy.
- Boolean `exclusiveMinimum`/`exclusiveMaximum` (3.0 form) are not compared numerically.

### Future roadmap

- Configurable rule ignores/baselines and `.specjuryrc`.
- GitHub Action and PR annotation mode.
- Directory/split-spec bundling and external `$ref` resolution.
- Deeper composition modeling and JSON Schema keyword coverage.
- SARIF export, team-shared report links, and diff-between-reviews.

## 10. Success checks

1. `npm ci`, `npm run typecheck`, `npm test`, `npm run build` all pass.
2. `npm run demo` prints a MAJOR verdict; CLI fails with exit 1 on breaking demo and 0 on compatible-only input.
3. Browser flow works: load sample case → run review → redirect to detail → filter findings → copy/download report → history lists review → delete → empty state.
4. Invalid files, invalid YAML, Swagger 2.0, oversized inputs, and missing fields produce helpful, non-crashing errors.
5. Mobile 390px and desktop 1440px screenshots show no horizontal overflow or clipped controls.
6. `npm audit --omit=dev` reports no high/critical vulnerabilities; security headers verified by tests.
