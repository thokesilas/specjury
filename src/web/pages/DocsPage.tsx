import type { ReactNode } from 'react';
import { BookOpen, ShieldCheck } from 'lucide-react';
import { CodeBlock } from '../components/CodeBlock';
import { Link } from '../lib/router';

const QUICKSTART = `# Clone or unzip the repository, then:
npm ci
npm run build
npm start
# Studio + API: http://127.0.0.1:8787

# Development (API + Vite dev server):
npm run dev
# API on :8787, studio on http://localhost:5173

# Run the bundled sample in the terminal:
npm run demo`;

const CLI_USAGE = `specjury check <base> <head> [options]

Options:
  --format <text|markdown|json>   Report format (default: text)
  --output <file>                 Write the report to a file
  --fail-on <breaking|never>      Exit 1 on breaking changes (default: breaking)
  -h, --help                      Show help
  -v, --version                   Show version

Exit codes:
  0  pass
  1  breaking changes found under --fail-on breaking
  2  usage, file, or spec error

Examples:
  npm link                                   # expose "specjury" locally
  specjury check api/base.yaml api/head.yaml
  specjury check base.json head.yaml --format markdown --output report.md
  specjury check base.yaml head.yaml --format json --fail-on never`;

const CI_SNIPPET = `- uses: actions/checkout@v4
- uses: actions/setup-node@v4
  with:
    node-version: 22
- run: npm ci
- run: npm run build
- run: node dist/cli.js check api/base.yaml api/head.yaml --format markdown --output specjury-report.md
- uses: actions/upload-artifact@v4
  if: always()
  with:
    name: specjury-report
    path: specjury-report.md`;

const CURL_SNIPPET = `curl -s -X POST http://127.0.0.1:8787/api/reviews \\
  -H "Content-Type: application/json" \\
  --data @review-request.json
# review-request.json:
# {
#   "base": { "name": "base.yaml", "content": "openapi: 3.0.3\\n..." },
#   "head": { "name": "head.yaml", "content": "openapi: 3.0.3\\n..." }
# }`;

const TOC = [
  { href: '#quickstart', label: 'Quick start' },
  { href: '#verdicts', label: 'How the verdict works' },
  { href: '#coverage', label: 'What gets checked' },
  { href: '#cli', label: 'CLI reference' },
  { href: '#ci', label: 'CI gate' },
  { href: '#api', label: 'HTTP API' },
  { href: '#configuration', label: 'Configuration' },
  { href: '#security', label: 'Security & privacy' },
  { href: '#limitations', label: 'Known limitations' },
  { href: '#roadmap', label: 'Roadmap' },
  { href: '#about', label: 'About' },
] as const;

function Table({
  headers,
  rows,
}: {
  headers: string[];
  rows: Array<Array<ReactNode>>;
}) {
  return (
    <div className="doc-table-wrap">
      <table className="doc-table">
        <thead>
          <tr>
            {headers.map((header) => (
              <th key={header} scope="col">
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index}>
              {row.map((cell, cellIndex) =>
                cellIndex === 0 ? (
                  <th key={cellIndex} scope="row">
                    {cell}
                  </th>
                ) : (
                  <td key={cellIndex}>{cell}</td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function DocsPage() {
  return (
    <div className="container page docs-page">
      <div className="docs-hero">
        <h1>Documentation</h1>
        <p>
          How SpecJury judges a contract change, what the rule engine covers, and how to run the studio, CLI, and API
          locally or in CI.
        </p>
        <div className="docs-hero__meta mono">
          <span>v1.0.0</span>
          <span>OpenAPI 3.0 &amp; 3.1</span>
          <span>Node ≥ 22.13</span>
        </div>
      </div>

      <div className="docs-layout">
        <aside className="docs-toc">
          <nav aria-label="On this page">
            <span className="docs-toc__title">On this page</span>
            {TOC.map((item) => (
              <a key={item.href} href={item.href}>
                {item.label}
              </a>
            ))}
          </nav>
        </aside>

        <div className="docs-body">
          <section id="quickstart" className="doc-section">
            <h2>Quick start</h2>
            <p>
              SpecJury needs Node.js 22.13 or newer (developed on Node 26). Install dependencies, build the server and
              studio, then start the local app.
            </p>
            <CodeBlock code={QUICKSTART} label="shell" />
            <p>
              Open <code className="inline-code">http://127.0.0.1:8787</code>. The SQLite database and its parent folder
              are created automatically at <code className="inline-code">./data/specjury.db</code>. Copy{' '}
              <code className="inline-code">.env.example</code> to <code className="inline-code">.env</code> only if you
              want to change settings. No API keys or secrets are required.
            </p>
          </section>

          <section id="verdicts" className="doc-section">
            <h2>How the verdict works</h2>
            <p>
              Every difference becomes a finding in one of four impact buckets. The verdict is then chosen by
              precedence, not by a score.
            </p>
            <Table
              headers={['Impact', 'What it means', 'Verdict effect']}
              rows={[
                [
                  'Breaking',
                  'Existing consumers can stop working: something they rely on was removed, narrowed, or made stricter.',
                  'Forces MAJOR',
                ],
                [
                  'Needs review (risky)',
                  'Behavior widens or needs a human call — for example a new enum value, a looser output bound, or a composed schema. The engine does not claim it is safe.',
                  'Alone → PATCH; with compatible → MINOR',
                ],
                [
                  'Compatible',
                  'Non-breaking additions or relaxations: new optional inputs, new operations, removed guarantees on inputs, tightened output guarantees.',
                  'No breaking findings → MINOR',
                ],
                ['Docs', 'Descriptions, examples, summaries, tags, or metadata changed. No behavioral claim.', 'Alone → PATCH'],
              ]}
            />
            <div className="doc-callout">
              <span className="doc-callout__label">Precedence</span>
              <p>
                <code className="inline-code">any breaking → MAJOR</code>, else{' '}
                <code className="inline-code">any compatible → MINOR</code>, else{' '}
                <code className="inline-code">any risky or docs → PATCH</code>, else{' '}
                <code className="inline-code">no findings → NONE</code>.
              </p>
            </div>
            <h3>Suggested next version</h3>
            <p>
              SpecJury reads the base spec&apos;s <code className="inline-code">info.version</code> to suggest the next
              SemVer. A version matching <code className="inline-code">v?MAJOR.MINOR.PATCH</code> with optional
              prerelease or build metadata maps as follows: MAJOR → <code className="inline-code">(M+1).0.0</code>,
              MINOR → <code className="inline-code">M.(m+1).0</code>, PATCH →{' '}
              <code className="inline-code">M.m.(p+1)</code>, NONE → no bump. Non-SemVer versions (for example{' '}
              <code className="inline-code">2026-01</code> or <code className="inline-code">1.4</code>) return no
              suggestion.
            </p>
            <p>
              Changing <code className="inline-code">info.version</code> in the head spec is recorded as a Docs finding
              and never overrides the verdict. In the Ledgerline sample, the author proposed 1.5.0, but the 12 breaking
              findings force a major release, so SpecJury suggests 2.0.0.
            </p>
            <p>
              The default CLI gate fails on breaking findings only. Risky findings need a human decision but do not fail
              the build.
            </p>
          </section>

          <section id="coverage" className="doc-section">
            <h2>What gets checked</h2>
            <h3>Operations and metadata</h3>
            <ul>
              <li>Removed operations are breaking; added operations are compatible.</li>
              <li>
                <code className="inline-code">operationId</code> changes are risky (generated SDK names may change).
                Newly deprecating an operation is risky; undeprecating is compatible.
              </li>
              <li>
                Summary, description, tags, external docs, info metadata, title, version, top-level tags, and response
                or media examples are docs.
              </li>
              <li>An OpenAPI dialect change (for example 3.0.3 → 3.1.0) is risky; regenerate tooling for the new dialect.</li>
              <li>Operation-level server overrides are flagged risky when changed.</li>
            </ul>

            <h3>Parameters and request bodies</h3>
            <ul>
              <li>
                Removing a parameter or adding a required one is breaking. Adding an optional parameter, or making a
                non-path parameter optional, is compatible. Making one required is breaking.
              </li>
              <li>
                Path-level parameters are inherited and operation-level parameters override them. Serialization changes
                (<code className="inline-code">style</code>, <code className="inline-code">explode</code>,{' '}
                <code className="inline-code">allowReserved</code>, <code className="inline-code">allowEmptyValue</code>)
                are risky.
              </li>
              <li>
                A new required request body is breaking; an optional one is compatible. Removing the body or making it
                required is breaking; making it optional is compatible.
              </li>
              <li>
                Removing a request media type is breaking; adding one is compatible. Adding a request schema where none
                existed restricts callers and is breaking; removing it is compatible.
              </li>
            </ul>

            <h3>Responses and headers</h3>
            <ul>
              <li>Removing a response code, media type, header, or schema guarantee is breaking.</li>
              <li>
                A newly added 2xx response is compatible. Other newly added responses (4xx, 5xx, default, 3xx) are risky
                because existing clients may not handle them.
              </li>
              <li>
                Adding an optional response header is compatible. Removing a header, or making a required response
                header optional, is breaking. Making a response header required is compatible.
              </li>
              <li>
                Removed or newly optional response fields and brand-new required response fields are breaking. New
                optional fields are compatible.
              </li>
              <li>Changed response links are risky; description or example changes are docs.</li>
            </ul>

            <h3>Schemas</h3>
            <ul>
              <li>
                <strong>Request direction:</strong> narrowing is breaking (removed types, replaced types, removed enum
                values, tighter bounds, added or changed formats, new patterns or multipleOf, uniqueItems enabled, more
                restrictive additionalProperties). Relaxing is compatible.
              </li>
              <li>
                <strong>Response direction:</strong> widening is risky (added enum values, looser bounds, extra allowed
                types or additional properties, dropped format). Tightening output guarantees is compatible. A type
                replacement (e.g. integer → string) is breaking in both directions.
              </li>
              <li>
                <code className="inline-code">nullable: true</code> and 3.1 type arrays are normalized together.
                Recursive local <code className="inline-code">$ref</code> chains terminate, and a shared component reports
                once per consuming operation.
              </li>
              <li>
                <code className="inline-code">readOnly</code>, <code className="inline-code">writeOnly</code>,{' '}
                <code className="inline-code">default</code>, and <code className="inline-code">xml</code> changes are
                risky. Deprecating a schema is risky; undeprecating is compatible.
              </li>
              <li>
                Composition (<code className="inline-code">allOf</code>, <code className="inline-code">oneOf</code>,{' '}
                <code className="inline-code">anyOf</code>, <code className="inline-code">not</code>,{' '}
                <code className="inline-code">discriminator</code>) is not decomposed: if it changes, the engine reports a
                risky finding for manual review. Docs-only edits inside a composition are ignored.
              </li>
              <li>
                Unsupported keywords such as <code className="inline-code">patternProperties</code> or{' '}
                <code className="inline-code">prefixItems</code> are surfaced as risky when they change. Boolean schema
                changes are breaking.
              </li>
            </ul>

            <h3>Security and servers</h3>
            <ul>
              <li>
                Effective operation security is the operation&apos;s requirement, or the root requirement when it does not
                override it. Removing or changing an accepted option or adding a scope is breaking; adding an alternative
                or allowing anonymous access is compatible.
              </li>
              <li>
                Changing a security scheme definition is breaking. Removing a scheme is breaking if an operation still
                references it, otherwise compatible. Adding a scheme is compatible; description-only scheme edits are
                docs.
              </li>
              <li>
                Removing a server URL or changing the default (first) server is risky; adding a server is compatible;
                changing server variables is risky; description changes are docs.
              </li>
            </ul>
          </section>

          <section id="cli" className="doc-section">
            <h2>CLI reference</h2>
            <p>
              The <code className="inline-code">specjury</code> binary is bundled from the same core as the studio. Run{' '}
              <code className="inline-code">npm link</code> once to put it on your PATH, or call{' '}
              <code className="inline-code">node dist/cli.js</code> directly, or use{' '}
              <code className="inline-code">npm run cli -- check …</code> from a checkout.
            </p>
            <CodeBlock code={CLI_USAGE} label="shell" />
            <p>
              JSON output is written to stdout with no banner, so it can be piped into <code className="inline-code">jq</code>.
              With <code className="inline-code">--output</code>, only a one-line confirmation is printed. Errors go to
              stderr and exit with code 2.
            </p>
          </section>

          <section id="ci" className="doc-section">
            <h2>CI gate</h2>
            <p>
              Commit a known-good base spec and compare the pull request&apos;s head spec against it. Under the default{' '}
              <code className="inline-code">--fail-on breaking</code>, the step fails when consumers would break.
            </p>
            <CodeBlock code={CI_SNIPPET} label="GitHub Actions" />
            <p>
              The Markdown report is written whether the check passes or fails because the upload step uses{' '}
              <code className="inline-code">if: always()</code>. To make risky changes fail too, inspect the JSON counts
              in your own step or keep the gate at breaking-only and review risky findings in the studio.
            </p>
          </section>

          <section id="api" className="doc-section">
            <h2>HTTP API</h2>
            <p>
              The studio calls a small JSON API on the same origin. It is available at{' '}
              <code className="inline-code">http://127.0.0.1:8787</code> when running locally. There is no authentication
              layer; see <a href="#security">Security &amp; privacy</a>.
            </p>
            <Table
              headers={['Method & path', 'Purpose', 'Response']}
              rows={[
                ['GET /api/health', 'Liveness and database check', '{ status, service, version, database }'],
                [
                  'POST /api/reviews',
                  'Validate, compare, and save a review. Body: { base: { name, content }, head: { name, content } }',
                  '201 { review }',
                ],
                ['GET /api/reviews?limit=50', 'List saved summaries, newest first (limit 1–100)', '{ reviews }'],
                ['GET /api/reviews/:id', 'Fetch one review with its full result', '{ review }'],
                [
                  'GET /api/reviews/:id/report?format=markdown|json',
                  'Download the Markdown or JSON report (default markdown)',
                  'File attachment',
                ],
                ['DELETE /api/reviews/:id', 'Delete a saved review', '204 No Content'],
              ]}
            />
            <CodeBlock code={CURL_SNIPPET} label="shell" />
            <p>
              Error responses use <code className="inline-code">{'{ error: { code, message, issues } }'}</code>.{' '}
              <code className="inline-code">issues</code> carries field-level paths such as{' '}
              <code className="inline-code">base.content</code> or <code className="inline-code">head.name</code>.
            </p>
          </section>

          <section id="configuration" className="doc-section">
            <h2>Configuration</h2>
            <p>
              Settings come from environment variables; an optional <code className="inline-code">.env</code> in the
              working directory is loaded automatically. Start from <code className="inline-code">.env.example</code>.
            </p>
            <Table
              headers={['Variable', 'Default', 'Purpose']}
              rows={[
                ['SPECJURY_PORT', '8787', 'HTTP port (1–65535).'],
                ['SPECJURY_HOST', '127.0.0.1', 'Bind address. Keep loopback for local, single-user use.'],
                ['SPECJURY_DATABASE_PATH', './data/specjury.db', 'SQLite file. Parent folders are created automatically.'],
                ['SPECJURY_MAX_SPEC_KB', '1024', 'Per-spec size limit in KiB (16–10240).'],
                ['SPECJURY_WRITE_RATE_LIMIT', '60', 'Write requests per IP per minute before HTTP 429.'],
                ['SPECJURY_WEB_DIR', 'auto-detected', 'Optional folder containing the built studio (index.html + assets).'],
                ['NODE_ENV', 'unset', 'Set to production to emit the Content-Security-Policy header.'],
              ]}
            />
          </section>

          <section id="security" className="doc-section">
            <h2>Security &amp; privacy</h2>
            <div className="doc-callout doc-callout--icon">
              <ShieldCheck size={20} strokeWidth={2.1} aria-hidden />
              <p>
                SpecJury is designed for localhost, single-user use. It has no login. If you bind it to a public
                interface, put your own authenticated, TLS-terminating proxy in front of it.
              </p>
            </div>
            <ul>
              <li>No telemetry, analytics, external fonts, hosted APIs, or outbound network calls at runtime.</li>
              <li>
                YAML is parsed as data with a bounded alias count; cyclic YAML aliases are rejected. External{' '}
                <code className="inline-code">$ref</code> values are rejected, and dangling local refs fail validation.
              </li>
              <li>
                JSON bodies are limited from the spec size limit, and parsed spec sizes are checked in UTF-8 bytes.
                Spec content and response bodies are never written to logs.
              </li>
              <li>
                State-changing browser requests with an <code className="inline-code">Origin</code> header must match the
                request host. Writes are rate limited in memory per IP; reads are not.
              </li>
              <li>
                Responses set <code className="inline-code">nosniff</code>, frame denial, a strict referrer policy, and a
                production CSP. Express&apos;s <code className="inline-code">x-powered-by</code> header is disabled.
              </li>
              <li>
                SQLite access uses prepared statements. Report file names are sanitized, and Markdown exports escape
                untrusted spec text and control characters.
              </li>
              <li>Spec bodies are not stored separately; saved reviews contain derived findings and previews.</li>
            </ul>
            <p>
              To report a vulnerability, follow the process in <code className="inline-code">SECURITY.md</code> in the
              repository. Please do not open a public issue with exploit details.
            </p>
          </section>

          <section id="limitations" className="doc-section">
            <h2>Known limitations</h2>
            <ul>
              <li>OpenAPI 3.0.x and 3.1.x are supported. Swagger 2.0 is rejected with conversion guidance.</li>
              <li>
                Specs must be single bundled documents. External <code className="inline-code">$ref</code> values are not
                resolved. Keywords placed beside a <code className="inline-code">$ref</code> are not evaluated.
              </li>
              <li>
                Composition and conditional schemas are not decomposed; they are reported risky when they change.
                Callbacks and webhooks are not diffed. Links, encodings, and operation-level servers are flagged risky,
                not classified.
              </li>
              <li>
                Only components reachable from operations affect the verdict, except security schemes, which are always
                compared. Unused schemas or unused parameter/response components are not diffed.
              </li>
              <li>
                Validation checks the structure SpecJury needs, not every rule of the official OpenAPI specification. Run
                a dedicated validator if you need full conformance.
              </li>
              <li>
                Mixing 3.0 boolean exclusive bounds and 3.1 numeric exclusive bounds in one comparison is not precisely
                ranked.
              </li>
              <li>
                The write rate limiter is in-memory and resets on restart. Review history has no per-user access control.
              </li>
              <li>No live API probing, mocking, SDK generation, or auto-fixing is performed.</li>
            </ul>
          </section>

          <section id="roadmap" className="doc-section">
            <h2>Roadmap</h2>
            <p>These are planned directions, not shipped features. Version 1.0 deliberately stops at the core review.</p>
            <ol className="doc-roadmap">
              <li>
                <strong>Configurable rule policy:</strong> ignore lists and baselines in a project config file.
              </li>
              <li>
                <strong>Split specs and external refs:</strong> bundle multi-file contracts before comparison.
              </li>
              <li>
                <strong>Deeper composition analysis:</strong> variant-level diffs for allOf, oneOf, and anyOf.
              </li>
              <li>
                <strong>CI packaging:</strong> a published GitHub Action, SARIF output, and PR annotations.
              </li>
              <li>
                <strong>Shareable reports:</strong> optional redaction and export profiles for external reviewers.
              </li>
            </ol>
          </section>

          <section id="about" className="doc-section doc-about">
            <h2>About</h2>
            <p>
              SpecJury is MIT-licensed open-source software for people who ship and consume HTTP APIs. It is built with
              TypeScript, React, Express, SQLite, and a deterministic rule engine that runs in both the browser bundle
              and the CLI.
            </p>
            <div className="doc-about__credit">
              <BookOpen size={18} strokeWidth={2.1} aria-hidden />
              <p>
                <strong>Created by Thoke Silas Nchabeleng</strong>
                <span>© 2026 Thoke Silas Nchabeleng · MIT License</span>
              </p>
            </div>
            <div className="doc-about__links">
              <Link to="/studio" className="btn btn--primary">
                Open the studio
              </Link>
              <Link to="/reviews" className="btn btn--ghost">
                Review history
              </Link>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
