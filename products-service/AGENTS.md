# AGENTS.md

# products-service
NestJS + Sequelize (sequelize-typescript) + MySQL 8. Strict TypeScript.
Tests: Vitest + @nestjs/testing + supertest. Lint: oxlint.

## Commands (from package.json)
- Unit tests: npm test
- E2E tests: npm run test:e2e (needs `docker compose up -d`)
- Coverage: npm run test:cov
- Lint and types: npm run lint && npx tsc --noEmit
- API contract: npm run openapi:export

## Rules
- TDD: tests are written and must fail before any implementation.
- Never modify a test to make it pass. If a test looks wrong, stop and explain why.
- Money: price is DECIMAL(10,2). Never use floating-point arithmetic on it.
- Schema changes go through migrations. sequelize.sync() is allowed only in e2e test setup.
- Any change to the API contract (routes, status codes, response shape): ask me first.
- Log every other decision in docs/process/DECISIONS.md: context, options, choice, why.
- Secrets: never read .env or .env.* files, never hardcode credentials, never ask me
  for real values. Use .env.example placeholders only.

## Definition of done (every feature)
A feature is done only when /wrap-feature has run: tests green, docs/api/openapi.json
regenerated, README API section updated, docs/report/feature-report.html updated.
