# Plan: Products module

Status: **approved 2026-12-08**. Decisions and their reasons: [DECISIONS.md](./DECISIONS.md).

## Context
Take-home task: a `Products` module in `products-service` (NestJS + Sequelize + MySQL 8) with
create, paginated list, update-stock and delete, plus validation, error handling, tests and docs.
The rules in [AGENTS.md](../../AGENTS.md) apply throughout: TDD (each test seen failing first), never
edit a test to make it pass, price is DECIMAL(10,2) with no float arithmetic, schema only via
migrations, ask before API-contract changes, log decisions in DECISIONS.md, never read `.env*`,
a feature is done only after `/wrap-feature`.

## Execution order
No implementation code before step 4.

| Step | What | Status |
|---|---|---|
| 1 | Save this plan and the decisions (PLAN.md, DECISIONS.md). Docs only | done |
| 2 | Brainstorm edge cases per endpoint with the owner: validation, data integrity, concurrency, database failures. Record outcomes here and in DECISIONS.md | done (see [Edge cases](#edge-cases-step-2-outcome)) |
| 3 | Write the detailed test plan (every case: layer, input, expected status/body/DB state) in [TEST-PLAN.md](./TEST-PLAN.md), then wait for approval | done (approved 2026-12-09) |
| 4 | Write all tests (Phase 0 included) → run → confirm each fails for the right reason → commit the failing tests → implement Phase 0, then POST → GET → PATCH → DELETE until green → `/wrap-feature` | done 2026-12-09: red baseline approved and committed by the owner (842900c); Phase 0 and the 4 slices implemented with no test file changed; 145 unit + 153 e2e tests green. Every red/green run is in [docs/evidence](../evidence/README.md). Follow-up the same day: I3 approved by the owner with E-GET-14/15 added first (seen red, then green); 145 unit + 156 e2e tests green. 2026-12-10: one message per kind of invalid price (I9, E-POST-18 red then green); 145 unit + 161 e2e tests green |

## Decisions (summary)
| # | Topic | Choice |
|---|---|---|
| D1 | Update route | `PATCH /products/stock`, body `{ id, stock }` |
| D2 | Pagination | `?page=1&limit=10` (limit ≤ 100), `{ data, meta: { page, limit, totalItems, totalPages } }` |
| D3 | Delete | Soft delete (paranoid `deletedAt`), 204 |
| D4 | Error body | Nest default `{ statusCode, message, error }` |
| D5 | Price JSON | String in and out (`"12.50"`); a JSON number gets 400 |
| D6 | productToken | 1–64 chars `[A-Za-z0-9_-]`, case-insensitive unique, verified by an e2e test |
| D7 | Token reuse | Reserved forever, including soft-deleted products, verified by an e2e test |
| D8 | Timestamps | `createdAt`/`updatedAt` in responses; `deletedAt` never returned |
| D9 | Transport | HTTP REST only |
| D10 | Migrations | Umzug with TypeScript migrations; e2e runs the real migrations (no `sync()`) |
| D11 | Endpoints | Only the 4 required (no `GET /products/:id`) |
| D12 | Definition of done | `/wrap-feature` created as a project skill |
| A1 | Price range | > 0: 0.01–99999999.99, at most 2 decimal places; DB `CHECK (price > 0)` |
| A2 | Stock update | Sets the absolute value (last write wins); 0–4294967295 (INT UNSIGNED); JSON integer only |
| A3 | Scaffold sample | Remove `GET /` ("Hello World"), `AppController`/`AppService` and their two scaffold tests |
| A4 | `synchronize` | Removed from the app; the 2 tests asserting it are updated first (requirement change) |
| A5 | Routes and order | No prefix or versioning; list ordered by `id ASC`; a page past the end gives 200 with empty `data` |
| A6 | DB failures | Connection lost → 503 (Nest default body); anything else unexpected → 500, no internals leaked. Extended by E1 to all transient DB errors |
| D13 | Stock races | Optional `expectedStock` in the PATCH body; mismatch → 409, nothing changes; without it, last write wins |
| D14 | Pending migrations | App fails fast at startup, naming the pending migrations |
| D15 | Re-delete | Deleting an already-deleted product → 404 |
| D16 | List consistency | Count and rows read in one REPEATABLE READ transaction (one snapshot) |
| E1 | Edge-case defaults | Proposed in the brainstorm, not objected to; listed under [Edge cases](#edge-cases-step-2-outcome) |

## Phase 0: project setup (in step 4, after its tests are written and seen failing)
- Remove `synchronize` / `*_SYNCHRONIZE` from `src/database/database.config.ts` and `.env.example` (A4).
- Add `umzug`. `src/database/migrator.ts` (Umzug + SequelizeStorage, explicit ordered migration list,
  no filesystem glob, so it runs the same from `src` under Vitest and from `dist`), `src/database/migrate.ts` CLI,
  scripts `db:migrate` / `db:migrate:undo` (`nest build && node dist/database/migrate.js up|down`).
  Connection settings reuse `createSequelizeOptions()` (TLS, root refusal, required variables).
- Move `ValidationPipe` + Swagger setup from `src/main.ts` into `configureApp(app)` in `src/app.setup.ts`,
  used by both `main.ts` and the e2e tests.
- `src/scripts/export-openapi.ts` (moved under `src/` during implementation, see DECISIONS I5) + `openapi:export` script → `docs/api/openapi.json`, built without a database
  (`NestFactory.create(AppModule, { preview: true })`; fallback: a test module with Sequelize overridden).
- `vitest.config.e2e.ts`: `fileParallelism: false` (the test database is shared).
- `.claude/skills/wrap-feature/SKILL.md` (D12).

## Folder structure
```
src/
├─ main.ts                      # bootstrap → configureApp()
├─ app.setup.ts                 # configureApp(): pipes + Swagger
├─ app.module.ts
├─ common/
│  ├─ filters/sequelize-exception.filter.ts (+spec)   # A6
│  └─ pipes/parse-id.pipe.ts                          # path id rule (E1), added in implementation
├─ database/
│  ├─ database.config.ts (+spec)
│  ├─ migrator.ts, migrate.ts
│  ├─ migration-check.ts (+spec)                      # fail fast on pending migrations (D14)
│  └─ migrations/{index.ts, 2026120801-create-products.ts}
├─ products/
│  ├─ products.module.ts
│  ├─ products.controller.ts (+spec)
│  ├─ products.service.ts (+spec)
│  ├─ models/product.model.ts
│  └─ dto/{create-product, update-stock, list-products-query,
│          product-response, paginated-products-response}.dto.ts (+ validation specs)
└─ scripts/export-openapi.ts                          # moved under src/ (DECISIONS I5)
test/
├─ helpers/test-app.ts          # AppModule + configureApp + migrator.up() + truncate
├─ migrations.e2e-spec.ts, products.e2e-spec.ts, errors.e2e-spec.ts
docs/
├─ api/openapi.json
├─ evidence/                    # every red/green test run (owner request)
├─ process/{PLAN.md, DECISIONS.md, TEST-PLAN.md}
└─ report/feature-report.html
.claude/skills/wrap-feature/SKILL.md
```

## Table `products` (migration) and model
| Column | Type | Constraints |
|---|---|---|
| id | INT UNSIGNED | PK, AUTO_INCREMENT |
| productToken | VARCHAR(64) utf8mb4, `COLLATE utf8mb4_0900_ai_ci` (set explicitly, not left to the server default) | NOT NULL, UNIQUE (covers deleted rows: D7) |
| name | VARCHAR(255) | NOT NULL |
| price | DECIMAL(10,2) | NOT NULL, CHECK (price > 0) |
| stock | INT UNSIGNED | NOT NULL |
| createdAt, updatedAt | DATETIME | NOT NULL |
| deletedAt | DATETIME | NULL |

Index `(deletedAt, id)` for the list's `WHERE deletedAt IS NULL ORDER BY id LIMIT …` and its count.

Model: sequelize-typescript `@Table({ tableName: 'products', timestamps: true, paranoid: true })`.
Attributes are declared with `declare` (plain class fields would shadow Sequelize's getters under
ES2023). `price` is typed `string`. Registered with `SequelizeModule.forFeature([Product])` and
injected with `@InjectModel(Product)`.

## DTOs
class-validator rules; the Swagger CLI plugin documents them.
- `CreateProductDto`: `productToken` (`@Matches(/^[A-Za-z0-9_-]{1,64}$/)`, never trimmed),
  `name` (trimmed, 1–255, no control characters),
  `price` (string matching `^(0|[1-9]\d{0,7})(\.\d{1,2})?$` and > 0), `stock` (`@IsInt`, 0–4294967295).
- `UpdateStockDto`: `id` (`@IsInt`, 1–4294967295), `stock` (as above), optional `expectedStock`
  (same rules as `stock`; absent is fine, `null` is 400) (D13).
- Path ids: integer 1–4294967295, otherwise 400.
- `ListProductsQueryDto`: `page` (int ≥ 1, default 1), `limit` (int 1–100, default 10), `@Type(() => Number)`.
- `ProductResponseDto` (`fromModel()`): id, productToken, name, price, stock, createdAt, updatedAt.
- `PaginatedProductsResponseDto`: `{ data, meta }`.
- The global `ValidationPipe` already rejects unknown fields (`forbidNonWhitelisted`).

## Endpoints
| Action | Route | Request | Success | Errors |
|---|---|---|---|---|
| Create | `POST /products` | `{ productToken, name, price, stock }` | 201 + product | 400 validation; 409 token exists (any case, including deleted products) |
| List | `GET /products?page&limit` | query | 200 + `{ data, meta }`, deleted products excluded | 400 bad page/limit |
| Update stock | `PATCH /products/stock` | `{ id, stock, expectedStock? }` | 200 + updated product | 400 validation; 404 missing or deleted; 409 `expectedStock` doesn't match (D13) |
| Delete | `DELETE /products/:id` | path id | 204, no body | 400 invalid id; 404 missing or already deleted (D15) |

Service logic:
- Startup: if Umzug reports pending migrations, throw at bootstrap naming them (D14).
- Create: `Product.create`; `UniqueConstraintError` → `ConflictException`. No SELECT before insert:
  the unique index is the source of truth and has no race. Then re-read the row, so the response
  shows what MySQL stored (`"12.50"`, whole-second timestamps) and equals what the list returns.
- List: count + page (`order: [['id', 'ASC']]`) in one REPEATABLE READ transaction (D16).
- Update: one transaction: `SELECT … WHERE id = ? AND deletedAt IS NULL FOR UPDATE` → none: 404;
  `expectedStock` given and ≠ current: 409 `Stock changed: expected X, found Y`; else UPDATE, re-read, commit.
  The row lock also makes a concurrent DELETE wait, so the response never describes a deleted product.
- Delete: paranoid `destroy({ where: { id } })` (only matches rows not yet deleted); 0 rows → 404.

## Edge cases (step 2 outcome)
★ = would be a real bug without a plan. Status: D13–D16 chosen by the owner; the rest are E1 defaults.

**All endpoints**
- Malformed JSON → 400; body that is an array, `null` or a string → 400; body > 100 kB → 413.
- Unknown fields → 400, including `id`, `createdAt`, `deletedAt` on create (no mass assignment).
- No type coercion in bodies (`"25"` for stock, `25` for price, `true`, `null` → 400).
- Ids (path or body): integer 1–4294967295, else 400 (`abc`, `1.5`, `0`, `-1`, `99999999999`).
- Transient DB errors (connection refused/lost, pool exhausted, lock-wait timeout) → 503; other DB errors → 500 with a generic message; SQL never in a response.
- ★ Migrations not run → app refuses to start (D14).

**POST /products**
- price: rejects `"0"`, `"0.00"`, `"-1"`, `"12.505"`, `"1e3"`, `"+12"`, `".5"`, `"12."`, `"012.5"`, `" 12.50"`, `"12,50"`, `"100000000.00"`; accepts `"12"` / `"12.5"`, returned as `"12.00"` / `"12.50"`.
- productToken: never trimmed; `" SKU-1"`, `"SKU 1"`, `"SKU/1"`, `"skü"`, 65 chars, `""` → 400; 64 chars → 201.
- name: trimmed; `"   "` → 400; 255 ok, 256 → 400; control characters → 400; emoji round-trip intact.
- stock: 0 and 4294967295 ok; 4294967296, -1, 1.5 → 400.
- ★ POST response equals the item as later returned by GET (re-read after insert).
- 409 for same token, other-case token (D6), deleted product's token (D7). Same name, different tokens → both 201.
- MySQL itself rejects NULL name, price 0, negative stock, other-case duplicate token (tested with raw SQL).
- 10 parallel POSTs with the same token (mixed case) → exactly one 201, nine 409.
- Failed inserts leave gaps in ids; no test assumes consecutive ids.

**GET /products**
- `page`/`limit` of `abc`, `1.5`, `0`, `-1`, empty, `limit=101`, repeated `page=1&page=2` → 400; unknown parameters → 400.
- Empty table → `data: []`, `totalItems: 0`, `totalPages: 0`. Past the last page → 200, empty data, real totals.
- Deleted products excluded from data and totals; ordered by id.
- ★ Totals and rows from one snapshot (D16). Offset drift between page requests is inherent (D2), documented only.

**PATCH /products/stock**
- `{}`, missing `id`/`stock`, `id: "42"`, stock `null`/`-1`/`1.5`/`"5"`, `expectedStock: null`, extra `price`/`name`/`productToken` → 400.
- Unknown id → 404; deleted id → 404, row untouched.
- ★ Setting the current value again → 200, not 404.
- Only `stock` and `updatedAt` change (checked in the DB).
- `expectedStock` matches → 200; differs → 409 and the stock is unchanged (D13).
- ★ PATCH racing DELETE: one transaction with a row lock, never edits or describes a deleted product.
- Two PATCHes with the same `expectedStock` at once → one 200, one 409. Without `expectedStock` → both 200, last write wins.

**DELETE /products/:id**
- 204 with empty body; row kept with `deletedAt` (D3); token stays reserved (D7); gone from list and PATCH; other columns unchanged.
- Already deleted → 404 (D15). Two parallel DELETEs → one 204, one 404.

**Out of scope:** authentication, rate limiting, a restore endpoint, decrementing stock on orders.

## Test strategy (outline; full detail in TEST-PLAN.md, step 3)
All tests are written first and seen failing (step 4), committed, then implemented in the order
Phase 0 → POST → GET → PATCH → DELETE.
- **DTO validation specs** (`validate()` directly): price as number, 3 dp, 0, negative, too large;
  stock as float, negative, string; token with spaces, 65 chars, empty; unknown fields.
- **Service unit specs** (model mocked via `getModelToken(Product)` + `vi.fn()`): offset maths,
  409 mapping, 404 on 0 rows, other errors propagate.
- **Controller and filter unit specs**: delegation, status codes, `ConnectionError` → 503.
- **e2e** (supertest, real MySQL `mysql-test`, real migrations, table truncated between tests):
  - create: 201 shape; each 400; 409 same token; **409 `sku-001` after `SKU-001` (D6)**; **409 re-creating a deleted token (D7)**
  - list: defaults, meta maths, past the last page, `limit=101` → 400, `page=0` → 400, deleted excluded
  - update: 200; 404 unknown; 404 deleted; 400 negative / float / missing id / extra `price`
  - delete: 204 empty body; **row still in the DB with `deletedAt` set (D3)**; second delete 404; `/products/abc` 400
- Coverage with `npm run test:cov`, reported in `docs/report/feature-report.html`.

## Documentation
README: setup (docker compose, `.env`, migrations), running tests, and an **API section with curl
samples and real responses for all 4 endpoints** (the task's usage example); Swagger UI at `/docs`;
`docs/api/openapi.json`; `docs/report/feature-report.html` (endpoints, test results, coverage, decision links).

## Verification (what `/wrap-feature` runs)
1. `npm run lint && npx tsc --noEmit`
2. `docker compose up -d`, `npm run db:migrate`, `npm run test:cov`, `npm run test:e2e`
3. `npm run openapi:export`
4. `npm run start:dev`, then run every README curl example; responses must match the README
5. README API section and `feature-report.html` updated
