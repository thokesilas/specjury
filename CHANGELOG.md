# Changelog

All notable changes to SpecJury are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] - 2026-12-17

First public release. Created by Thoke Silas Nchabeleng.

### Added

- **Core rule engine:** deterministic OpenAPI 3.0.x / 3.1.x parsing and comparison with `breaking`, `risky`, `compatible`, and `docs` impacts; SemVer verdicts (`major`, `minor`, `patch`, `none`) and base-version next-SemVer suggestion.
- **Coverage:** operations, operation IDs/deprecation/docs, effective parameters (path-level inheritance and operation overrides), request bodies, media types, responses, headers, schema types/nullability, properties/required, enums/const, bounds/pattern/multipleOf/uniqueItems, `additionalProperties`, array items, format, default, XML, readOnly/writeOnly, deprecated, recursive `$ref`s, security requirements/overrides/schemes, servers, and metadata.
- **Blind-spot handling:** composed/conditional schemas and unhandled schema keywords surface as `risky` when changed; boolean schema changes are breaking; shared components report once per consuming operation.
- **Bundled Ledgerline sample case:** fictional demo specs (`1.4.2` → proposed `1.5.0`) producing a `major` verdict, 29 findings, and a suggested bump to `2.0.0`; kept in sync with CLI fixtures by a test.
- **Studio:** home page with live sample verdict docket, contract studio (paste, file upload, drag-and-drop, per-panel validation, sample loading, clear, keyboard submit), review history with filters, review detail with filterable findings/migration notes, in-app docs, empty/loading/error states, responsive layouts, accessible focus and reduced-motion handling.
- **Reports:** text, Markdown, and JSON formatters; copy Markdown in the studio; downloadable `.md` and `.json` reports with sanitized filenames and escaped Markdown.
- **HTTP API:** health, create/list/detail/delete reviews, report downloads; zod validation with field-level issues; security headers and production CSP; same-origin mutation checks; in-memory write rate limit; request logging without spec content.
- **SQLite persistence:** built-in `node:sqlite` store with a versioned migration runner, indexed summary columns, full result JSON payload, and prepared statements.
- **CLI:** `specjury check <base> <head>` with `--format text|markdown|json`, `--output`, `--fail-on breaking|never`, exit codes `0/1/2`, help and version.
- **Hardening:** per-spec UTF-8 size limit, bounded YAML alias count, cyclic YAML alias rejection, local-only `$ref` validation, body-size limit, cross-origin write blocking, filename sanitization.
- **Open-source project files:** README with real screenshots, MIT LICENSE, CONTRIBUTING, SECURITY, CODE_OF_CONDUCT, CHANGELOG, issue forms, PR template, GitHub Actions CI, design spec, implementation plan, architecture notes, PRODUCT.md and DESIGN.md.
- **Tests:** Vitest suites for core rules/parser/formatting/determinism/demo, SQLite store, Express API, CLI behavior, and web helpers; Supertest for HTTP behavior.

### Known limitations

- OpenAPI 3.0.x/3.1.x only; Swagger 2.0 rejected.
- Bundled single-document specs only; external `$ref`s rejected; sibling keywords next to `$ref` are not evaluated.
- Composition (`allOf`/`oneOf`/`anyOf`/`not`/`discriminator`) is reported for manual review rather than decomposed.
- Callbacks and webhooks are not diffed; links, encodings, and operation-level servers are flagged risky, not classified.
- Unused components are not diffed (except security schemes).
- Structural validation, not full official OpenAPI conformance validation.
- Local-only, single-user security model: no authentication on history; in-memory rate limiter resets on restart.
