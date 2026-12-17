# Security Policy

**Created by Thoke Silas Nchabeleng** · © 2026 Thoke Silas Nchabeleng

## Supported versions

| Version | Supported |
| --- | --- |
| 1.0.x | Yes (initial release) |
| Earlier | Not applicable |

## Reporting a vulnerability

Please report security issues **privately**. Do not open a public GitHub issue, discussion, or pull request containing exploit details.

Once the repository is published on GitHub, use the repository's **Security → Report a vulnerability** private advisory form. Include:

- A description of the issue and the component affected (core, server/API, CLI, web studio).
- Steps to reproduce, or a minimal synthetic proof of concept.
- Impact and any preconditions (for example, whether the server must be bound to a non-loopback interface).
- Suggested fix or mitigation, if you have one.
- SpecJury commit/version, Node version, and OS.

Please use synthetic data in any payload; never send real secrets, customer specs, or personal data. The maintainer will acknowledge the report through the advisory thread and coordinate a fix and disclosure timeline there. No personal email address or bounty program is advertised.

## Threat model and secure defaults

SpecJury is a **local-first, single-user developer tool**. It has no login and is intended to run on `127.0.0.1`. It does not send telemetry or make outbound network requests at runtime.

### Protections in place

- **Network exposure:** binds to `127.0.0.1` by default. `SPECJURY_HOST` can change this, but exposing the server without your own authentication and TLS termination is outside the supported secure configuration.
- **Request validation:** zod schemas validate review requests; spec content is parsed only after size checks; per-spec UTF-8 byte limits and a derived JSON body limit are enforced; invalid JSON returns a JSON 400; oversized bodies return 413.
- **Parser hardening:** YAML is parsed with `yaml`'s data-only API (no code execution), a bounded alias count (200), unique-key checks, and explicit rejection of cyclic YAML alias graphs. External `$ref` values are rejected; every local `$ref` is checked to resolve, and reference chains are cycle-guarded.
- **XSS / Markdown injection:** React escapes rendered content by default; no `dangerouslySetInnerHTML` is used. Markdown exports escape headings, control characters, HTML-sensitive characters, and table delimiters; inline code spans dynamically size backtick fences. Downloaded report filenames are restricted to ASCII `[a-z0-9._-]` and sent in a quoted `Content-Disposition` attachment.
- **SQL:** all SQLite access uses prepared statements with bound parameters. No user input is concatenated into SQL.
- **CSRF / cross-origin writes:** mutation requests to `/api` that carry an `Origin` header must have an origin host exactly matching the `Host` header. Requests without `Origin` (CLI, curl) are allowed.
- **Rate limiting:** state-changing `/api` requests are limited per IP in a fixed 60-second window (default 60/min) and return 429 with `Retry-After`. Reads are not rate limited.
- **Headers:** `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, COOP/CORP, a restrictive Permissions Policy, and disabled `x-powered-by`. When `NODE_ENV=production`, a Content-Security-Policy is emitted (`default-src 'self'`, `script-src 'self'`, no inline scripts; `style-src` allows inline styles for React style attributes; `font-src`/`img-src` allow `data:` for bundled assets).
- **Logging:** request logs include only method, path (without query), status, and duration. Spec content, headers, and response bodies are not logged. Error logs contain error messages only.
- **Static serving:** the built studio is served from a fixed `dist/web` directory; SPA fallback only applies to extensionless `GET`/`HEAD` paths that are not under `/api`, and missing assets return JSON 404 rather than the SPA shell.
- **Dependencies:** runtime dependencies are intentionally few: `express`, `zod`, `yaml`, `react`, `react-dom`, `lucide-react`, and two Fontsource variable font packages. The CLI never imports the database or Express. `npm audit --omit=dev` is part of the release check.

### Known limitations and out-of-scope risks

- **No authentication or per-user authorization.** Anyone who can reach the server can read, create, and delete all local reviews. Do not expose the server publicly, on an untrusted LAN, or through port forwarding without an authenticated reverse proxy. Host-header/Origin checks are CSRF defenses, not authentication.
- **In-memory rate limiting.** Buckets are per process, reset on restart, and trust the socket address (Express `trust proxy` is disabled). This is a speed bump for accidental loops, not DDoS protection.
- **Local SQLite file.** Reviews are stored unencrypted in `SPECJURY_DATABASE_PATH`. Protect the filesystem and backups accordingly. Spec bodies are not stored as raw columns, but derived finding details and previews can still reveal fragments of your API contract.
- **Denial-of-service bounds.** Limits reduce but do not eliminate resource exhaustion from carefully crafted specs within the size cap. Run the server as a low-privilege user if processing untrusted inputs.
- **YAML parser dependency.** SpecJury relies on the `yaml` package for safe parsing; report parser-specific bypasses that result in code execution, prototype pollution, or unbounded expansion.
- **No sandbox around the browser studio.** It is a static SPA served by the same Express process. Browser extensions and local malware are outside the threat model.
- **Third-party deployment configurations** (reverse proxies, containers, public hosting, custom `SPECJURY_HOST`, custom CSP weakening) are the operator's responsibility.

## Release checks

Before publishing a release:

1. `npm ci`
2. `npm run typecheck`
3. `npm test`
4. `npm run build`
5. `npm audit --omit=dev --audit-level=high`
6. Verify the CLI, studio, and API flows at desktop and mobile widths.

Thank you for helping keep SpecJury and its users safe.
