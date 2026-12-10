# Decisions

Every decision for this project: context, options considered, the choice and why.
The plan they belong to: [PLAN.md](./PLAN.md).

**Source** says who made the call: *owner* = chosen by the project owner from the options given;
*approved assumption* = proposed in the plan and approved with it; *infra* = made while setting up
the infrastructure, before this log existed (backfilled).

---

## Process

### P1. Execution order: tests committed failing before any implementation
- **Date / Source:** 2026-12-08, owner
- **Context:** AGENTS.md requires TDD. The first plan interleaved tests and code per slice.
- **Options:** (a) red/green per slice; (b) agree edge cases and a full test plan first, write every test, see them all fail, commit, then implement.
- **Choice:** (b): save plan → brainstorm edge cases → detailed test plan (approved by the owner) → all tests written and seen failing → commit → implement.
- **Why:** The failing tests are committed as the contract before any implementation exists, so the history shows the tests were not shaped around the code.

---

## Infrastructure (backfilled)

### D0.1 Docker Compose lives in `products-service` and shares the app's single `.env`
- **Date / Source:** 2026-12-08, infra (owner asked to remove duplication)
- **Context:** Compose first sat at the repo root with its own `.env`, so the app's database credentials existed in two files.
- **Options:** (a) root compose with its own `.env`; (b) compose inside `products-service` reading the app's `.env`.
- **Choice:** (b), with test-database settings in the same file as `DB_TEST_*`.
- **Why:** One source of truth, no drift between the two files.
- **Trade-off:** Locally, the app process also loads the MySQL root passwords. It still cannot connect as root (D0.2). In production the app gets only its own credentials.

### D0.2 Nothing outside the container can connect as root
- **Date / Source:** 2026-12-08, infra (requirement: "the app must not connect as root")
- **Options:** (a) root reachable over the network with a password; (b) random root password; (c) root restricted to inside its container.
- **Choice:** (c) `MYSQL_ROOT_HOST=localhost` for both services, plus the app refuses to start when `DB_USERNAME`/`DB_TEST_USERNAME` is `root`.
- **Why:** Two independent safeguards. Verified on 2026-12-08: root over TCP with the correct password got `ER_ACCESS_DENIED_ERROR` on both databases.

### D0.3 One dedicated app user per database
- **Date / Source:** 2026-12-08, infra (requirement)
- **Options:** (a) the image's built-in `MYSQL_USER` (ALL on its own database only); (b) a custom init script with narrower grants.
- **Choice:** (a).
- **Why:** Documented image behaviour; no global privileges and no GRANT OPTION; the migrations need DDL on their own database anyway. Verified: each user can't see the other database, create databases or read `mysql.user`.

### D0.4 Credentials only from environment variables, all required
- **Date / Source:** 2026-12-08, infra (requirement)
- **Choice:** Compose uses `${VAR:?message}` for every credential (refuses to start when one is missing or empty); the app has no credential defaults and fails at startup without them.
- **Why:** No hardcoded passwords, and misconfiguration fails loudly instead of silently connecting with defaults.

### D0.5 Image `mysql:8.4`
- **Date / Source:** 2026-12-08, infra
- **Options:** `mysql:8.0`; `mysql:8.4` (tag); exact patch tag or digest.
- **Choice:** `mysql:8.4`.
- **Why:** 8.4 is MySQL 8's long-term-support line; the tag picks up its security patches. **Follow-up:** pin an exact patch or digest when reproducibility matters more than automatic patches.

### D0.6 Test database is throwaway (tmpfs)
- **Date / Source:** 2026-12-08, infra
- **Choice:** `mysql-test` keeps its data in memory; every start is a fresh, empty database. `mysql` keeps its data in a named volume.
- **Why:** Tests start from a known state and run fast; losing test data on restart is intended.

### D0.7 Database ports bound to 127.0.0.1 only
- **Date / Source:** 2026-12-08, infra
- **Choice:** `127.0.0.1:3306` (`mysql`) and `127.0.0.1:3307` (`mysql-test`).
- **Why:** Reachable from this machine only, not from the rest of the network.

### D0.8 The app always connects over TLS
- **Date / Source:** 2026-12-08, infra (bug found while verifying the stack)
- **Context:** MySQL 8's default login method (`caching_sha2_password`) needs a secure connection whenever its login cache is cold, e.g. right after a restart. Over plain TCP the app then failed with `PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED`; it had only worked because the health check had just filled the cache.
- **Options:** (a) `allowPublicKeyRetrieval: true` (open to man-in-the-middle); (b) always TLS.
- **Choice:** (b). The certificate is verified by default; `DB_SSL_VERIFY=false` / `DB_TEST_SSL_VERIFY=false` turn verification off for the local self-signed certificates only.
- **Why:** Secure by default and fixes the cold-cache failure. Verified with the cache cleared via `FLUSH PRIVILEGES`.

---

## Products feature

### D1. Update-stock route: `PATCH /products/stock` with `{ id, stock }`
- **Date / Source:** 2026-12-08, owner
- **Context:** The task says the endpoint "should accept the product ID and the new stock quantity through the request body".
- **Options:** (a) `PATCH /products/stock` + `{ id, stock }`; (b) `PATCH /products/:id/stock` + `{ stock }`; (c) `PATCH /products/:id` + `{ stock }`.
- **Choice:** (a).
- **Why:** Matches the task wording exactly, so nothing deviates from the spec. Trade-off: less conventional REST than an id in the path.

### D2. Pagination: page + limit, with totals
- **Date / Source:** 2026-12-08, owner
- **Options:** (a) `?page&limit` with `meta: { page, limit, totalItems, totalPages }`; (b) `?offset&limit` with a total; (c) cursor/keyset.
- **Choice:** (a). `page` ≥ 1 (default 1), `limit` 1–100 (default 10).
- **Why:** Simplest for clients and reviewers; totals let a UI show page numbers. Trade-off: one COUNT query per request and slower deep offsets; acceptable at this scale, cursor pagination can come later.

### D3. Delete is a soft delete, 204
- **Date / Source:** 2026-12-08, owner
- **Options:** (a) hard delete, 204; (b) soft delete (Sequelize paranoid, `deletedAt`), 204; (c) hard delete, 200 + deleted product.
- **Choice:** (b). Deleted products disappear from the list and from updates (404), but the row stays.
- **Why (owner):** Hard deletes can break the history in e-commerce (orders, reports and audits that reference the product).
- **Verified by:** e2e test that the row still exists with `deletedAt` set after `DELETE`.

### D4. Error body: Nest's default shape
- **Date / Source:** 2026-12-08, owner
- **Options:** (a) Nest default `{ statusCode, message, error }`; (b) custom envelope with `path`/`timestamp`; (c) RFC 9457 problem+json.
- **Choice:** (a). Validation errors list every failing field in `message[]`; database errors are mapped to proper status codes (A6).
- **Why:** No extra filter code for the common cases; the shape Nest developers expect.

### D5. Price is a string in requests and responses
- **Date / Source:** 2026-12-08, owner
- **Context:** AGENTS.md: price is DECIMAL(10,2), never floating-point arithmetic. JSON numbers are IEEE-754 doubles; mysql2 returns DECIMAL as a string.
- **Options:** (a) string in and out; (b) number or string in, string out; (c) number in and out.
- **Choice:** (a). `"12.50"` in, `"12.50"` out; a JSON number (`12.5`) gets 400.
- **Why:** Exact from request to database and back; no float anywhere in the path.

### D6. productToken: 1–64 chars `[A-Za-z0-9_-]`, case-insensitive uniqueness
- **Date / Source:** 2026-12-08, owner
- **Options:** (a) 1–64 chars, case-sensitive (binary collation); (b) 1–64 chars, case-insensitive; (c) any string up to 255, case-insensitive.
- **Choice:** (b). `SKU-001` and `sku-001` are the same token: the second gets 409. The migration sets the column collation explicitly (`utf8mb4_0900_ai_ci`) instead of relying on the server default.
- **Why (owner):** MySQL compares case-insensitively by default; the owner has hit inconsistencies before when an application treated tokens as case-sensitive on top of that.
- **Verified by:** e2e test: create `SKU-001`, then `sku-001` → 409.

### D7. A deleted product's token is reserved forever
- **Date / Source:** 2026-12-08, owner
- **Context:** With soft delete (D3) the row, and its token, stay in the table.
- **Options:** (a) reserved forever: plain UNIQUE index over all rows; (b) reusable: unique index on a generated column that is NULL for deleted rows.
- **Choice:** (a). Creating a product with a deleted product's token gets 409.
- **Why (owner):** Reusing tokens can mess up the history: one token must always mean one product.
- **Verified by:** e2e test: create `SKU-001`, delete it, create `SKU-001` again → 409.

### D8. Timestamps: `createdAt` and `updatedAt` added and returned; `deletedAt` hidden
- **Date / Source:** 2026-12-08, owner
- **Context:** The task lists 5 columns; soft delete (D3) requires `deletedAt`.
- **Options:** (a) add `createdAt`/`updatedAt` and return them; (b) add them but hide them; (c) only `deletedAt`.
- **Choice:** (a). `deletedAt` is never returned (deleted products are never returned at all).
- **Why:** Standard Sequelize timestamps; useful for audit and history.

### D9. HTTP REST only
- **Date / Source:** 2026-12-08, owner
- **Context:** The task says "microservice" but specifies endpoints, request bodies and HTTP status codes.
- **Options:** (a) HTTP only; (b) HTTP plus Nest message patterns over TCP (hybrid app).
- **Choice:** (a): a standalone service with its own database.
- **Why:** Matches everything the task actually specifies; no transport nobody calls.

### D10. Migrations with Umzug (TypeScript); e2e runs the real migrations
- **Date / Source:** 2026-12-08, owner
- **Context:** AGENTS.md: schema changes only via migrations; `sync()` only in e2e setup.
- **Options:** (a) Umzug with TypeScript migrations; (b) sequelize-cli.
- **Choice:** (a), with an explicit ordered list of migrations (no filesystem glob). The e2e setup runs the same migrations instead of `sync()`.
- **Why:** Umzug is the engine sequelize-cli runs on; it allows typed TS migrations in this ESM project (sequelize-cli would need untyped CommonJS `.cjs` files). Running real migrations in e2e tests the migrations too.

### D11. Only the 4 required endpoints
- **Date / Source:** 2026-12-08, owner
- **Options:** (a) only the 4; (b) also `GET /products/:id`.
- **Choice:** (a).
- **Why:** Stick to the task's contract; create, update and list already return full product data.

### D12. `/wrap-feature` is a project skill
- **Date / Source:** 2026-12-08, owner
- **Context:** AGENTS.md's definition of done requires `/wrap-feature`, which didn't exist.
- **Options:** (a) create it as a project skill; (b) the owner writes it; (c) do the steps by hand.
- **Choice:** (a): `.claude/skills/wrap-feature/` runs lint + types, unit + e2e tests with coverage, exports `docs/api/openapi.json`, updates the README API section and regenerates `docs/report/feature-report.html`, stopping at the first failure.
- **Why:** Reusable for every future feature; the definition of done becomes one repeatable command.

### A1. Price must be greater than 0
- **Date / Source:** 2026-12-08, approved assumption
- **Choice:** 0.01–99999999.99 with at most 2 decimal places; also enforced in the database with `CHECK (price > 0)`.
- **Why:** A product with a zero or negative price is almost always a data-entry error; the DB check guards against writes that bypass the API.

### A2. Stock update sets an absolute value
- **Date / Source:** 2026-12-08, approved assumption
- **Choice:** The new stock replaces the old one (last write wins). Range 0–4294967295 (INT UNSIGNED); must be a JSON integer.
- **Why:** The task says "the new stock quantity". Concurrent updates: see D13 (optional `expectedStock`).

### A3. Remove the scaffold sample route
- **Date / Source:** 2026-12-08, approved assumption
- **Choice:** Delete `GET /` ("Hello World"), `AppController`, `AppService`, `src/app.controller.spec.ts` and `test/app.e2e-spec.ts`.
- **Why:** Scaffold sample, not part of the products API. Removing a route is an API-contract change, and removing tests needed explicit approval: both given with the plan.

### A4. Remove `synchronize` from the app
- **Date / Source:** 2026-12-08, approved assumption
- **Context:** `DB_SYNCHRONIZE=true` let Sequelize create/alter tables at startup, which breaks the migrations rule.
- **Choice:** Remove the `*_SYNCHRONIZE` variables and set `synchronize: false` **explicitly**. The 2 tests in `src/database/database.config.spec.ts` that assert it are updated first (requirement change, not a test bent to pass), seen failing, then the code changes.
- **Gotcha (found 2026-12-08 while writing the test plan):** `@nestjs/sequelize` runs `sequelize.sync()` when `synchronize` is *undefined* (`typeof options.synchronize === 'undefined' || options.synchronize`). Deleting the option would have silently kept syncing; U-CFG-02 pins `synchronize === false`.
- **Why:** Schema changes only through migrations (AGENTS.md, D10).

### A5. No route prefix; list ordered by id; empty page is not an error
- **Date / Source:** 2026-12-08, approved assumption
- **Choice:** Routes under `/products` (no `/api/v1`); list ordered by `id ASC`; a page past the end returns 200 with empty `data` and correct `meta`.
- **Why:** Simplest contract matching the task; stable order makes pages deterministic.

### A6. Database failures: 503 for lost connections, 500 otherwise
- **Date / Source:** 2026-12-08, approved assumption (extended by E1 to all transient errors)
- **Choice:** A small exception filter maps Sequelize connection errors to 503 in Nest's default body shape; any other unexpected error is a 500 with no internal details.
- **Why:** Tells clients the failure is temporary and worth retrying, without leaking SQL or stack traces.

---

## Edge-case brainstorm (plan step 2)

### D13. Concurrent stock updates: optional `expectedStock`
- **Date / Source:** 2026-12-08, owner
- **Context:** Two clients updating the same product's stock at once: with a plain absolute set, the later write silently wins.
- **Options:** (a) last write wins, body stays `{ id, stock }`; (b) optional `expectedStock`: mismatch → 409, nothing changes; without it, last write wins; (c) required `version` field on every PATCH.
- **Choice:** (b). Adds one optional field to the contract (owner's choice, so approved).
- **Design:** One transaction: `SELECT … WHERE id = ? AND deletedAt IS NULL FOR UPDATE` → none: 404; `expectedStock` given and different: 409 `Stock changed: expected X, found Y`; otherwise UPDATE, re-read, commit. The row lock also makes a concurrent DELETE wait, so a PATCH never edits or describes a deleted product.
- **Why:** Clients that care get a compare-and-set with a clear conflict; clients that don't keep the task's simple `{ id, stock }`.

### D14. Pending migrations: fail fast at startup
- **Date / Source:** 2026-12-08, owner
- **Context:** Without a check, an app started before `npm run db:migrate` answers every request with 500 ("table doesn't exist").
- **Options:** (a) fail fast naming the pending migrations; (b) auto-run migrations at startup; (c) no check.
- **Choice:** (a).
- **Why:** Migrations stay an explicit deployment step; auto-running would race when several instances start together (Umzug has no lock by default) and would need DDL rights for the runtime user.

### D15. Deleting an already-deleted product: 404
- **Date / Source:** 2026-12-08, owner
- **Options:** (a) 404; (b) 204 (idempotent "it's gone").
- **Choice:** (a). Two simultaneous DELETEs give one 204 and one 404.
- **Why:** Consistent with PATCH on a deleted product: to the API, a deleted product doesn't exist.

### D16. List totals and rows from one snapshot
- **Date / Source:** 2026-12-08, owner
- **Context:** The list runs a count and a page query; a write between them makes `meta.totalItems` disagree with the rows.
- **Options:** (a) both queries in one REPEATABLE READ transaction; (b) accept a rare mismatch.
- **Choice:** (a).
- **Why:** Totals always match the rows in the same response, at negligible cost. Item drift *between* page requests remains, as inherent to page/limit pagination (D2).

### E1. Edge-case defaults
- **Date / Source:** 2026-12-08, proposed in the brainstorm, not objected to by the owner. Final approval comes with the test plan (step 3).
- **Choices and why:**
  - **No type coercion in bodies** (`"25"` for stock, `25` for price → 400): what the client sent is exactly what gets validated.
  - **The API is the only guard against rounding.** Verified on MySQL 8.4.13 (strict mode) on 2026-12-09: a raw insert of price `12.345` is stored as `12.35`, and stock `1.5` as `2`, with no error. The database does reject price 0/negative/too large, stock -1, NULL name and duplicate tokens in any case. Pinned by test I-MIG-02.
  - **Ids are integers 1–4294967295** in path and body, otherwise 400: one rule everywhere, matching INT UNSIGNED.
  - **Strict price pattern** `^(0|[1-9]\d{0,7})(\.\d{1,2})?$` plus > 0, instead of class-validator's `IsDecimal` options: one readable rule that rejects signs, exponents, `.5`, `12.` and leading zeros.
  - **Tokens never trimmed; names trimmed and free of control characters:** tokens are identifiers, names are display text.
  - **Malformed JSON, non-object bodies, unknown fields or query parameters → 400; bodies > 100 kB → 413.**
  - **Create re-reads the row after insert:** Sequelize's `create()` echoes the input (`"12.5"`, millisecond timestamps), while MySQL stores `12.50` and whole seconds; without the re-read, POST and GET would disagree.
  - **Transient DB errors → 503** (connection refused/lost, pool exhausted, lock-wait timeout), extending A6; everything else 500, never SQL in a response.
  - **Index `(deletedAt, id)`** for the list query and its count.
  - **Out of scope:** authentication, rate limiting, a restore endpoint, decrementing stock on orders.

---

## Implementation (plan step 4)

Choices made while writing the code against the committed red tests (842900c). No existing test was changed;
the only test changes afterwards are additions at the owner's request: E-GET-14/15 (I3) and E-POST-18 (I9).

### I1. Umzug keeps its own `SequelizeMeta` table
- **Date / Source:** 2026-12-09, implementation
- **Context:** Umzug's `SequelizeStorage` records applied migrations in a `SequelizeMeta` table and creates it on first use with `Model.sync()` (a `CREATE TABLE IF NOT EXISTS` for that one table). AGENTS.md allows `sequelize.sync()` only in e2e setup.
- **Options:** (a) use `SequelizeStorage` as is; (b) write a custom storage that creates the table with raw SQL.
- **Choice:** (a).
- **Why:** It is migration bookkeeping, not the app's schema: `products` and every future table come only from migrations, and `synchronize` is explicitly off (A4). A custom storage would re-implement Umzug's for no behavioural gain.

### I2. Create: insert and re-read in one transaction
- **Date / Source:** 2026-12-09, implementation
- **Context:** E1 requires re-reading the row after insert. Without a transaction, a DELETE arriving between the insert and the re-read would make POST find nothing.
- **Choice:** `INSERT` and `SELECT` share one transaction: the re-read always sees the new row, and a concurrent delete waits for the commit. The 409 still comes from the unique index (no check-then-insert).
- **Why:** POST never needs an undocumented status for a race; the cost is one short transaction.

### I3. `page` has an upper bound of 9007199254740991 (`Number.MAX_SAFE_INTEGER`): approved by the owner
- **Date / Source:** 2026-12-09, implementation (the plan only said `page` ≥ 1); **approved by the owner on 2026-12-09, on condition that an e2e test is added first**
- **Context:** A huge `page` (e.g. `?page=99999999999999999999`) passes "integer ≥ 1", but `(page - 1) * limit` then becomes a float like `1e+21`, which Sequelize writes into SQL verbatim: MySQL rejects it and the client gets a 500.
- **Options:** (a) reject such pages with 400; (b) leave it (500); (c) clamp to the last page.
- **Choice:** (a) `@Max(Number.MAX_SAFE_INTEGER)`, with the error `page must not be greater than 9007199254740991` (same wording as `limit`'s). The offset is then always written as plain digits, and every page up to that bound is a normal 200 (empty past the end, A5).
- **Why:** A bad request is a 400, not a 500. It changes which requests get 400 (an API-contract detail), hence the owner's approval.
- **Tests:** E-GET-14 (the maximum itself: 200) and E-GET-15 (`9007199254740992` and `99999999999999999999`: 400 with that message). Seen red with the cap removed (200 and 500, [12-page-cap-red.e2e.txt](../evidence/12-page-cap-red.e2e.txt)), then green with it restored ([13-page-cap-green.e2e.txt](../evidence/13-page-cap-green.e2e.txt)). E-GET-14 passes either way: it guards against an off-by-one cap, not against the missing one.

### I8. Lint: `unbound-method` off in test files
- **Date / Source:** 2026-12-09, owner
- **Context:** U-CTL-02 passes controller methods (`ProductsController.prototype.remove`, …) to `Reflect.getMetadata` to read their HTTP status codes. oxlint's type-aware `typescript/unbound-method` warns about this 3 times, although the methods are never called.
- **Options:** (a) change the test (not allowed: AGENTS.md); (b) disable the rule per line; (c) turn the rule off for `*.spec.ts` / `*.e2e-spec.ts` in `.oxlintrc.json`.
- **Choice:** (c). Application code keeps the rule.
- **Why:** In tests, referencing a method to inspect it is normal; in application code an unbound method passed as a callback is a real bug.

### I9. Price errors: exactly one message per kind of problem
- **Date / Source:** 2026-12-10, owner
- **Context:** Price was checked by `@IsString()` + one `@Matches(PRICE_PATTERN)` message. A JSON number got two messages, and every invalid string got the same text. After 2c61a06 that text was `price must be a string such as "12.50", not a number`, which is wrong for `"12.505"` (it is a string).
- **Options:** (a) several class-validator decorators (`IsString`, `Matches`, custom checks): each failing one adds a message, so one bad price could still get 2–3; (b) one custom `@IsPrice()` validator that finds the first problem and reports only that.
- **Choice:** (b), in `src/products/dto/price.validator.ts`. Checks in this order, first failure wins:
  1. JSON number → `price must be a string, not a number`
  2. not a decimal string (letters, `+`, exponent, spaces, comma, leading zeros, `12.`, `.5`, empty; also `null`, missing, booleans) → `price must be a decimal string such as "12.50"`
  3. more than 2 decimals → `price must have at most 2 decimal places` (so `"-12.505"` reports the decimals)
  4. zero or negative → `price must be greater than 0`
  5. more than 8 integer digits → `price must be at most 99999999.99`
- **Why:** The client learns exactly what to fix, in one message. Everything is decided on the text (regex and digit counts), so no floating-point value exists (D5). The accepted set is unchanged: the validator agrees with `PRICE_PATTERN` (still used for the OpenAPI `pattern`) on every case in E-POST-10, U-DTO-C and E-POST-18.
- **Contract:** status codes and body shape are unchanged; only the price message texts change (owner's request).
- **Tests:** E-POST-18, one per kind of problem, each asserting exactly one message. Red on the old validation ([15-price-messages-red.e2e.txt](../evidence/15-price-messages-red.e2e.txt)), green after ([16-price-messages-green.e2e.txt](../evidence/16-price-messages-green.e2e.txt)). No existing test changed: E-POST-10 and U-DTO-C only check that the error names `price`.

### I4. Path ids validated by a small `ParseIdPipe`
- **Date / Source:** 2026-12-09, implementation
- **Context:** E1: ids are integers 1–4294967295 everywhere. Nest's `ParseIntPipe` accepts `0`, `-1` and `4294967296`.
- **Choice:** `src/common/pipes/parse-id.pipe.ts`: digits only, 1–4294967295, otherwise 400 `id must be an integer from 1 to 4294967295` in Nest's default body (D4).
- **Why:** Same rule and error shape as ids in bodies; reusable by future `:id` routes.

### I5. OpenAPI export script lives in `src/scripts/`, runs from the build
- **Date / Source:** 2026-12-09, implementation (the plan said `scripts/export-openapi.ts`)
- **Context:** The Swagger compiler plugin (nest-cli.json) runs only in `nest build`, and `tsconfig.build.json` compiles only `src/`.
- **Choice:** `src/scripts/export-openapi.ts`; `npm run openapi:export` = `nest build && node dist/scripts/export-openapi.js`. It uses `NestFactory.create(AppModule, { preview: true })`, so no database is needed.
- **Why:** The exported contract is built exactly like the running app's.

### I6. Swagger decorators written out on every DTO
- **Date / Source:** 2026-12-09, implementation
- **Context:** Vitest compiles TypeScript without the Swagger compiler plugin, so the e2e test of `/docs-json` (E-X-05) would see empty DTO schemas.
- **Choice:** Explicit `@ApiProperty` / `@ApiPropertyOptional` (with examples, limits and patterns) on all DTOs, and explicit `@Api…Response` decorators for every documented status.
- **Why:** The document is the same under Vitest, `nest build` and the export script, and reads better than inferred metadata.

### I7. Test runs kept as evidence
- **Date / Source:** 2026-12-09, owner (when approving the red baseline)
- **Choice:** Every stage's test run is saved as plain text in `docs/evidence/`, indexed in [docs/evidence/README.md](../evidence/README.md): the red baseline, the red run before each endpoint (route missing → 404), the green run after it, and the final runs.
- **Why:** Shows each red → green step of the TDD process, not just the end state.
