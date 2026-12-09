---
name: wrap-feature
description: Definition of done for a feature in products-service (AGENTS.md). Runs lint and types, unit tests with coverage, e2e tests, exports docs/api/openapi.json, saves the final runs to docs/evidence, updates the README API section and docs/report/feature-report.html, stopping at the first failure. Use when the user types /wrap-feature or asks to finish, wrap up or close a feature.
---

# /wrap-feature

A feature is done only when every step below has passed, in order. **Stop at the first failure**:
report the failing command and its output, and do not continue to the documentation steps.

Project rules apply throughout (AGENTS.md): never change a test to make it pass (if a test looks
wrong, stop and explain why), never read `.env` or `.env.*`, never commit or push (the owner does).

## 1. Static checks

```bash
npm run lint && npx tsc --noEmit
```
Lint warnings don't fail the step but go into the report; errors do.

## 2. Unit tests with coverage

```bash
npm run test:cov
```
All tests must pass. Note the coverage summary (statements, branches, functions, lines).

## 3. e2e tests

The test database must be running: `docker compose up -d --wait` (Compose reads `.env` itself).

```bash
npm run test:e2e
```
All tests must pass. For the report's e2e coverage: `npx vitest run --config ./vitest.config.e2e.ts --coverage --coverage.reportsDirectory=coverage/e2e`.

## 4. Save the final runs as evidence

Save the final unit and e2e runs as plain text in `docs/evidence/` (no colours: `NO_COLOR=1`,
`--reporter=verbose`), each with a header line block: what the run shows, UTC date, commit,
working-tree state, exact command. Add them to the table in `docs/evidence/README.md`.

## 5. API contract

```bash
npm run openapi:export
```
Regenerates `docs/api/openapi.json` (no database needed). Review the diff: any change to routes,
status codes or response shapes must already have the owner's approval (AGENTS.md).

## 6. Try the API for real

Build, run the migrations, start the app on a free port, and call **every** curl example in the
README's API section (success and error cases). Each response's status and body must match the
README. Update the README where they legitimately changed. Stop the app by its PID afterwards.

```bash
npm run build && npm run db:migrate
PORT=<free port> node dist/main.js
```

## 7. README API section

The `## API` section of `README.md` lists every endpoint (route, success and error statuses), the
validation rules a client needs, and a curl example with the real response for each endpoint,
including at least one error per endpoint.

## 8. Feature report

Update `docs/report/feature-report.html` (one self-contained page, no external assets):
- endpoints with statuses;
- test results: unit and e2e counts, coverage for both;
- the TDD trail: links to the red and green runs in `docs/evidence/`;
- links to the decisions in `docs/process/DECISIONS.md`, with any decision still awaiting the owner flagged;
- known gaps and follow-ups.

## 9. Report back

Summarise the result of every step, list the files changed, flag anything that needs the owner
(pending decisions, lint warnings, environment issues), and suggest a commit message. Do not commit.
