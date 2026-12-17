import { ArrowRight, ArrowUpRight, Check, ShieldCheck } from 'lucide-react';
import type { Impact } from '../../core/types';
import { CodeBlock } from '../components/CodeBlock';
import { getDemoReview } from '../lib/demo';
import { IMPACT_LABEL, IMPACT_PLURAL } from '../lib/labels';
import { Link } from '../lib/router';

const CLI_SNIPPET = `$ specjury check api/base.yaml api/head.yaml
Verdict: MAJOR — Major release required
12 breaking, 4 risky, 10 compatible, 3 docs (29 findings)
Suggested bump: 1.4.2 -> 2.0.0 (head proposes 1.5.0)

[BREAKING] F-001 Removed DELETE /invoices/{invoiceId}
  Migration: Keep the operation available, or announce
  a deprecation window before removing it.
...
$ echo $?
1`;

const STEPS = [
  {
    number: '01',
    title: 'Bring both contracts',
    body: 'Paste YAML or JSON, drop two files, or load the sample case. Bundled OpenAPI 3.0 and 3.1 specs up to 1 MB each by default.',
  },
  {
    number: '02',
    title: 'Let the rules cross-examine',
    body: 'A deterministic engine reads operations, parameters, bodies, schemas, security, servers, and metadata. No AI guesses. No network calls.',
  },
  {
    number: '03',
    title: 'Ship with evidence',
    body: 'Get a MAJOR, MINOR, PATCH, or NONE verdict, a suggested next SemVer, and migration notes written for the people consuming your API.',
  },
];

const RULE_COLUMNS = [
  {
    title: 'Operations',
    items: ['Added, removed, deprecated', 'Operation IDs and documentation', 'Effective authentication requirements'],
  },
  {
    title: 'Requests',
    items: ['Required parameters and bodies', 'Media types and serialization', 'Types, enums, bounds, formats'],
  },
  {
    title: 'Responses',
    items: ['Removed status codes and headers', 'Dropped or newly optional fields', 'Wider values that need a human call'],
  },
  {
    title: 'Schemas & trust',
    items: ['Recursive $refs and shared components', 'Composed or unknown keywords → review', 'Security schemes and server URLs'],
  },
];

const LOCAL_PROMISES = [
  {
    title: 'No accounts. No telemetry.',
    body: 'Nothing phones home and no API keys are needed. The studio talks only to the SpecJury server on this machine.',
  },
  {
    title: 'History stays in SQLite.',
    body: 'Reviews live in a local database file you choose. Delete any case from its page, or remove the file entirely.',
  },
  {
    title: 'Safe with messy input.',
    body: 'Size limits, YAML alias guards, safe Markdown escaping, and plain error messages for malformed specs.',
  },
  {
    title: 'Built for localhost.',
    body: 'Binds to 127.0.0.1 by default, with cross-origin write blocking and a rate limit on mutations.',
  },
];

export function HomePage() {
  const sample = getDemoReview();
  const countEntries = (['breaking', 'risky', 'compatible', 'docs'] as const).map((impact: Impact) => ({
    impact,
    count: sample.counts[impact],
    label: impact === 'breaking' ? 'Breaking' : IMPACT_LABEL[impact],
  }));
  const topBreaking = sample.findings.filter((finding) => finding.impact === 'breaking').slice(0, 3);
  const barEntries = countEntries.filter((entry) => entry.count > 0);

  return (
    <>
      <section className="hero" aria-labelledby="hero-title">
        <div className="container hero__grid">
          <div className="hero__copy">
            <h1 id="hero-title" className="hero__title">
              Know what your API change <span className="text-accent">breaks.</span>
            </h1>
            <p className="hero__lead">
              SpecJury cross-examines two OpenAPI specs, separates breaking changes from safe ones, and hands you the
              SemVer verdict, migration notes, and a report you can paste into the pull request.
            </p>
            <div className="hero__actions">
              <Link to="/studio?sample=1" className="btn btn--primary btn--lg">
                Try the sample case
                <ArrowUpRight size={18} strokeWidth={2.4} aria-hidden />
              </Link>
              <Link to="/studio" className="btn btn--ghost btn--lg">
                Open the studio
              </Link>
            </div>
            <ul className="hero__proof" aria-label="Product facts">
              <li>
                <Check size={15} strokeWidth={2.6} aria-hidden />
                Runs on your machine
              </li>
              <li>
                <Check size={15} strokeWidth={2.6} aria-hidden />
                No account or API key
              </li>
              <li>
                <Check size={15} strokeWidth={2.6} aria-hidden />
                OpenAPI 3.0 &amp; 3.1
              </li>
            </ul>
          </div>

          <div className="hero__stage">
            <article className="docket" aria-label="Sample SpecJury review of the Ledgerline API">
              <header className="docket__top">
                <span className="docket__tag">Sample case</span>
                <span className="docket__file mono">ledgerline · 1.4.2 → 1.5.0</span>
              </header>

              <div className="docket__verdict-row">
                <div>
                  <div className="docket__verdict-word">MAJOR</div>
                  <p className="docket__verdict-label">{sample.verdict.label}</p>
                </div>
                <div className="docket__bump">
                  <span className="docket__bump-label">Suggested bump</span>
                  <div className="docket__bump-nums">
                    <span className="mono">{sample.verdict.baseVersion}</span>
                    <ArrowRight size={17} strokeWidth={2.2} aria-hidden />
                    <span className="mono text-accent">{sample.verdict.suggestedVersion}</span>
                  </div>
                  <span className="docket__bump-note">head proposes {sample.verdict.proposedVersion}</span>
                </div>
              </div>

              <div className="docket__bar" aria-hidden="true">
                {barEntries.map((entry) => (
                  <span
                    key={entry.impact}
                    className={`docket__bar-seg docket__bar-seg--${entry.impact}`}
                    style={{ flexGrow: entry.count }}
                  />
                ))}
              </div>
              <div className="docket__counts">
                {countEntries.map((entry) => (
                  <div key={entry.impact} className={`docket__count docket__count--${entry.impact}`}>
                    <span className="docket__count-num mono">{entry.count}</span>
                    <span className="docket__count-label">{entry.label}</span>
                  </div>
                ))}
              </div>

              <div className="docket__findings">
                <div className="docket__findings-head">
                  <span>What breaks first</span>
                  <span className="mono">{sample.counts.breaking} breaking findings</span>
                </div>
                {topBreaking.map((finding) => (
                  <div key={finding.id} className="docket__finding">
                    <span className="docket__finding-id mono">{finding.id}</span>
                    <div>
                      <p>{finding.title}</p>
                      <span className="mono">{finding.operation}</span>
                    </div>
                  </div>
                ))}
              </div>

              <footer className="docket__foot">
                <span>Computed live from the bundled sample with the same rule engine.</span>
                <Link to="/studio?sample=1" className="text-link">
                  Open in studio
                  <ArrowUpRight size={15} strokeWidth={2.4} aria-hidden />
                </Link>
              </footer>
            </article>
          </div>
        </div>
      </section>

      <section className="section" aria-labelledby="how-title">
        <div className="container split-head">
          <div>
            <h2 id="how-title" className="section-title">
              Three steps.
              <br />
              No ceremony.
            </h2>
            <p className="section-lead">
              Contract review usually means squinting at a YAML diff and arguing about whether a change is breaking.
              SpecJury turns that argument into a repeatable review with a paper trail.
            </p>
          </div>
          <ol className="steps">
            {STEPS.map((step) => (
              <li key={step.number} className="step">
                <span className="step__num mono" aria-hidden="true">
                  {step.number}
                </span>
                <div>
                  <h3>{step.title}</h3>
                  <p>{step.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="section section--rulebook" aria-labelledby="rulebook-title">
        <div className="container">
          <div className="split-head split-head--tight">
            <h2 id="rulebook-title" className="section-title">
              Every change gets a charge.
            </h2>
            <p className="section-lead">
              Each finding lands in one of four buckets, with a location, the reason it matters, and the migration move
              that follows. No noise dressed up as insight.
            </p>
          </div>
          <div className="rule-columns">
            {RULE_COLUMNS.map((column) => (
              <div key={column.title} className="rule-column">
                <h3>{column.title}</h3>
                <ul>
                  {column.items.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="verdict-band" aria-labelledby="no-silent-title">
        <div className="container verdict-band__inner">
          <div>
            <h2 id="no-silent-title">No silent passes.</h2>
            <p>
              If a schema uses composition, or a keyword the engine does not classify, SpecJury says so and marks it for
              manual review. It never calls an unknown change safe.
            </p>
          </div>
          <Link to="/docs#coverage" className="btn btn--ink">
            Read the rulebook
            <ArrowRight size={17} strokeWidth={2.4} aria-hidden />
          </Link>
        </div>
      </section>

      <section className="section" aria-labelledby="cli-title">
        <div className="container cli-grid">
          <div className="cli-copy">
            <h2 id="cli-title" className="section-title">
              Use it where the work happens.
            </h2>
            <p className="section-lead">
              The same rule engine powers the browser studio and the <code className="inline-code">specjury</code> CLI.
              Gate a pull request on breaking changes, then paste the Markdown report into the review.
            </p>
            <ul className="check-list">
              <li>
                <Check size={17} strokeWidth={2.4} aria-hidden />
                Exit <code className="inline-code">1</code> only on breaking changes by default.
              </li>
              <li>
                <Check size={17} strokeWidth={2.4} aria-hidden />
                Emit text, Markdown, or parseable JSON.
              </li>
              <li>
                <Check size={17} strokeWidth={2.4} aria-hidden />
                Write the report to a file for CI artifacts or PR comments.
              </li>
            </ul>
            <Link to="/docs#cli" className="text-link">
              CLI reference
              <ArrowRight size={15} strokeWidth={2.4} aria-hidden />
            </Link>
          </div>
          <CodeBlock code={CLI_SNIPPET} label="Terminal" className="cli-code" />
        </div>
      </section>

      <section className="section" aria-labelledby="local-title">
        <div className="container">
          <div className="local-panel">
            <div className="local-panel__intro">
              <span className="local-panel__icon" aria-hidden="true">
                <ShieldCheck size={24} strokeWidth={2} />
              </span>
              <h2 id="local-title" className="section-title">
                Your contracts stay on your machine.
              </h2>
              <p className="section-lead">
                Specs often describe unreleased products. SpecJury is built so the default path never needs a cloud
                account, an AI provider, or an outbound request.
              </p>
            </div>
            <ul className="local-list">
              {LOCAL_PROMISES.map((promise) => (
                <li key={promise.title}>
                  <Check size={17} strokeWidth={2.5} aria-hidden />
                  <div>
                    <h3>{promise.title}</h3>
                    <p>{promise.body}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section className="section section--about" id="about" aria-labelledby="about-title">
        <div className="container about-grid">
          <div>
            <h2 id="about-title" className="section-title">
              Built for people who ship APIs.
            </h2>
            <p className="section-lead">
              SpecJury is an open-source, MIT-licensed contract review tool for API producers, reviewers, and the teams
              who depend on them. One verdict, the evidence behind it, and the migration work it creates.
            </p>
          </div>
          <div className="about-card">
            <p className="about-card__credit">Created by Thoke Silas Nchabeleng</p>
            <p className="about-card__copy">
              Version 1.0 focuses on doing one job well: deterministic OpenAPI compatibility review with a clear release
              verdict. The roadmap adds rule configuration, split-spec bundling, and deeper composition analysis.
            </p>
            <div className="about-card__actions">
              <Link to="/studio" className="btn btn--primary">
                Open the studio
                <ArrowRight size={17} strokeWidth={2.4} aria-hidden />
              </Link>
              <Link to="/docs#roadmap" className="text-link">
                What comes next
              </Link>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
