# SpecJury — Product Context

> Inferred from the explicit brief and design spec because the user delegated project decisions and asked for autonomous delivery. No unverified user research is claimed.

## Product

SpecJury is a local-first OpenAPI contract review studio and CLI. It compares a base and proposed OpenAPI 3.0/3.1 contract, classifies every difference as breaking, risky, compatible, or documentation-only, returns a SemVer verdict, and provides plain-English migration guidance.

## Users

- API producers and backend engineers changing an OpenAPI contract.
- Reviewers who approve contract changes in pull requests.
- Small teams and open-source maintainers who want a CI breaking-change gate without a hosted service or account.

## Core job

Before releasing an API change, answer quickly and credibly: *Is this a major, minor, patch, or no change — and what must consumers do about it?*

## Modes

- Home (`/`): Persuade — explain the value, show a real sample verdict, drive to the studio or docs.
- Studio (`/studio`): Operate — get two contracts in, validate inputs, run the review, recover from errors.
- History (`/reviews`): Operate — scan saved verdicts, find one, handle empty/loading/error states.
- Review detail (`/reviews/:id`): Read + Operate — understand the verdict, filter evidence, copy/download report, delete.
- Docs (`/docs`): Read — understand rules, CLI, API, configuration, security, limitations.

## Principles

- Evidence over vibes: no AI guesses, no invented statistics, no fake testimonials. The home page verdict artifact is computed from the bundled sample case and labeled "Sample case".
- Local by default: no accounts, no telemetry, no external calls; SQLite history stays on the machine.
- Findings are actionable: impact, location, plain-English detail, and migration guidance.
- Silence is a bug: unknown or composed schema changes surface as risky for manual review.
- Creator credit is always visible: **Created by Thoke Silas Nchabeleng**.

## Non-goals

Swagger 2.0 support, hosted multi-user SaaS, live API probing, mocking, lint/style governance, billing, team RBAC.
