## Summary

<!-- What does this PR change, and why? Link related issues with "Closes #123". -->

## Type of change

- [ ] Bug fix
- [ ] New rule / classification change
- [ ] New feature
- [ ] Refactor / internal improvement
- [ ] Documentation or screenshots
- [ ] Build / CI / dependency update

## How it was tested

<!-- Paste the commands you ran and their results. New behavior should have a test that failed before the change. -->

```text
npm run typecheck
npm test
npm run build
```

## UI evidence (if applicable)

<!-- Include before/after screenshots or describe the states checked at 1440px and 390px (default, hover, focus, loading, error, empty). -->

## Rule / verdict impact (if applicable)

<!-- Which ruleIds or verdict outcomes change? Does the bundled Ledgerline sample expectation need updating? Are DocsPage and the design spec updated? -->

## Checklist

- [ ] I read `CONTRIBUTING.md` and followed the test-driven workflow.
- [ ] `npm run typecheck && npm test && npm run build` passes locally.
- [ ] No secrets, private customer specs, or sensitive URLs were added.
- [ ] Security protections (validation, limits, escaping, origin/rate limiting, parameterized SQL) were not weakened.
- [ ] Documentation (README, in-app Docs, design spec, CHANGELOG) is updated where the behavior changed.
- [ ] No new dependency was added without a clear reason (or the reason is explained above).
