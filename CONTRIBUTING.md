# Contributing to SpecJury

Thanks for considering a contribution. SpecJury is a small, focused tool: deterministic OpenAPI contract review with a studio, API, and CLI. Contributions that keep it reliable and understandable are welcome.

**Created by Thoke Silas Nchabeleng** · © 2026 Thoke Silas Nchabeleng · MIT License

## Before you start

- Open an issue for bugs or feature proposals before large changes so the approach can be agreed on.
- Small fixes (typos, tests, rule corrections with clear evidence) can go straight to a pull request.
- By participating you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md).
- Do not include real secrets, private customer specs, or internal URLs in issues, fixtures, or screenshots. The bundled **Ledgerline** sample is fictional demo data.

## Development setup

Requirements: Node.js 22.13+ (developed on Node 26), npm.

```bash
npm ci
npm run dev        # API on 127.0.0.1:8787 + Vite studio on localhost:5173
npm run typecheck
npm test
npm run build
```

Useful commands:

| Command | Purpose |
| --- | --- |
| `npm run dev` | API watch + Vite dev server concurrently |
| `npm run dev:server` | API only on port 8787 |
| `npm run dev:web` | Vite studio only |
| `npm run typecheck` | `tsc --noEmit` across source and tests |
| `npm test` | Run the Vitest suite once |
| `npm run test:watch` | Watch mode |
| `npm run build` | esbuild server/CLI bundles + Vite studio in `dist/` |
| `npm start` | Run the production build (loads `.env` if present) |
| `npm run demo` | Print the bundled Ledgerline review in the terminal |
| `npm run cli -- check …` | Run the CLI from source |

Copy `.env.example` to `.env` only if you need non-default settings. Never commit `.env`, `data/`, or built output.

## Project layout and rules

- `src/core/` — pure, deterministic engine. No filesystem, network, Express, React, or database imports. Every rule change belongs here, with tests.
- `src/server/` — config, logger, SQLite store, Express middleware/routes, entry point. Route handlers validate input and delegate to core.
- `src/cli/` — argument parsing, file I/O, exit codes. It must not import the server or database.
- `src/web/` — React studio and design system. Use palette tokens and components from `src/web/styles.css`; do not introduce purple, extra semantic hues, gradients, UI kits, or inline ad-hoc colors. Creator credit and the black/white/yellow identity stay intact.
- `tests/` — core rules, parser, server, CLI, and web helper tests. Use test-only helpers in `tests/helpers/`.

Keep code idiomatic TypeScript, strict-mode clean, and consistent with the surrounding files. Avoid new runtime dependencies unless the benefit is clear and the cost is justified. No time-based sleeps or network access in tests.

## Test-driven workflow

1. Write a failing test that describes the behavior change or bug.
2. Run it and confirm it fails for the right reason.
3. Implement the smallest change that makes it pass.
4. Run the new test, then the full suite and type-check.
5. For UI changes, check the real rendered result at desktop (1440px) and mobile (390px) widths, including empty/loading/error states and keyboard focus. Update screenshots in `docs/screenshots/` only when the visible UI intentionally changes.

Never weaken validation, error handling, escaping, size limits, or origin/rate-limit protections to make a test pass. If a rule's classification changes, update the design doc (`docs/superpowers/specs/2026-12-17-specjury-design.md`) and the in-app docs (`src/web/pages/DocsPage.tsx`) so they stay truthful.

## Adding or changing a rule

1. Decide and document the impact for both request and response direction, and how it affects the verdict.
2. Add table-driven or focused tests in `tests/core/`.
3. Implement the rule with a stable `ruleId`, a plain-English title, detail, location, and migration text where the impact is breaking or risky.
4. Ensure unknown/unhandled schema keywords still surface as risky rather than silently disappearing.
5. Check that the bundled sample case's expected counts/fixtures in `tests/core/demo.test.ts` still hold, or update them deliberately and keep `tests/fixtures/demo-*.yaml` in sync with `src/core/demo.ts`.

## Pull requests

- Keep one logical change per PR; include tests and docs.
- Use clear commit messages, e.g. `fix(core): classify optional response headers as compatible`.
- Make sure `npm run typecheck && npm test && npm run build` passes locally.
- Fill in the PR template: what changed, why, how it was tested, and any limitation or follow-up.
- UI changes should include before/after screenshots captured from the real app.
- CI runs on Node 22 and 24 (type-check, tests, build, CLI smoke, production audit). Fix failures rather than skipping checks.

## Reporting bugs and requesting features

Use the GitHub issue forms. Include SpecJury version/commit, Node version, OS, exact reproduction steps (or minimal synthetic OpenAPI snippets), expected vs actual behavior, and whether the issue reproduces in CLI and studio. For security vulnerabilities, follow [SECURITY.md](SECURITY.md) instead of opening a public issue.

## License

By contributing, you agree that your contributions are licensed under the MIT License in [LICENSE](LICENSE).
