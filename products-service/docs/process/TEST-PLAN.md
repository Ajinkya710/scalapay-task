# Test plan: Products module

Status: **draft, awaiting owner approval** (plan step 3). Nothing below is implemented yet.
Context: [PLAN.md](./PLAN.md) · decisions referenced as D/A/E/P: [DECISIONS.md](./DECISIONS.md).

## Owner checklist → tests
| # | Owner asked for | Tests |
|---|---|---|
| 1 | Prices with 3 decimals, zero, negative, larger than DECIMAL(10,2) allows | E-POST-10 (`"12.505"`, `"0"`, `"0.00"`, `"-1"`, `"-0.01"`, `"100000000.00"`, `"999999999"`), U-DTO-C (same matrix), I-MIG-02 (MySQL rejects 0, negative, too large; and rounds 3 decimals silently, which is why the API check matters) |
| 2 | Stock of 1.5, -1, or a string | E-POST-11 and E-PATCH-10 (`1.5`, `-1`, `"5"`, `"abc"`), U-DTO-C, U-DTO-U, I-MIG-02 (MySQL rejects -1 but silently stores 1.5 as 2, which is why the API check matters) |
| 3 | Two simultaneous creates with the same productToken | E-POST-30 (exactly two at once: one 201, one 409), E-POST-31 (ten at once, mixed case) |
| 4 | Deleting the same product twice | E-DEL-03 (one after the other: 204 then 404), E-DEL-06 (both at once: one 204, one 404) |
| 5 | `limit` 0 and 1000, `page` -1 | E-GET-10 (`limit=0`, `limit=1000`, plus 101, -1, 1.5, abc, empty), E-GET-11 (`page=-1`, plus 0, 1.5, abc, empty), U-DTO-L |

## Layers, files and how they run
| Layer | IDs | Files | Database | Command |
|---|---|---|---|---|
| Unit: config | U-CFG | `src/database/database.config.spec.ts` | none | `npm test` |
| Unit: startup migration check | U-MIGCHK | `src/database/migration-check.spec.ts` | none | `npm test` |
| Unit: DTOs | U-DTO-C/U/L, U-RESP | `src/products/dto/*.spec.ts` | none | `npm test` |
| Unit: service | U-SVC | `src/products/products.service.spec.ts` | none (model, Sequelize mocked with `vi.fn()`) | `npm test` |
| Unit: controller | U-CTL | `src/products/products.controller.spec.ts` | none | `npm test` |
| Unit: error filter | U-FLT | `src/common/filters/sequelize-exception.filter.spec.ts` | none | `npm test` |
| Integration: migrations | I-MIG | `test/migrations.e2e-spec.ts` | real `ecommerce_test` | `npm run test:e2e` |
| End to end: HTTP | E-POST/GET/PATCH/DEL/X | `test/products.e2e-spec.ts`, `test/errors.e2e-spec.ts` | real `ecommerce_test` | `npm run test:e2e` |

**e2e setup** (`test/helpers/test-app.ts`): runs the real migrations (`migrator.up()`, D10), builds
`AppModule`, applies `configureApp(app)` (same pipes and Swagger as `main.ts`), `TRUNCATE products`
before each test (never `SequelizeMeta`). Files run one at a time (`fileParallelism: false`).
Database assertions read rows directly, including soft-deleted ones (`paranoid: false`).
Test data: `aProduct(overrides)` builds a valid body with a unique token per call. No test assumes
consecutive ids (failed inserts leave gaps).

**Error bodies** (D4): every error case asserts the full body `{ statusCode, message, error }`.
Validation cases assert `statusCode: 400`, `error: "Bad Request"` and that `message` (an array)
contains a message naming the failing field. Every 400/404/409 case on a write also asserts that
the database is unchanged.

---

## Unit tests

### U-CFG: database config (`database.config.spec.ts`), updated per A4
Existing tests kept: DB_* vs DB_TEST_* selection, port default, root refused (`root`, `ROOT`, test prefix),
required variables (missing or empty), TLS verified by default, `*_SSL_VERIFY=false` disables verification.
| ID | Case | Expected |
|---|---|---|
| U-CFG-01 | **Changed (A4):** `"uses the DB_* variables outside tests"` no longer expects `synchronize: true` | options as before, `synchronize: false` |
| U-CFG-02 | **Changed (A4):** `"defaults ... synchronize to false"` becomes "never enables synchronize", with `DB_SYNCHRONIZE=true` and `DB_TEST_SYNCHRONIZE=true` set | `synchronize === false` **explicitly**. Why: `@nestjs/sequelize` runs `sync()` when `synchronize` is *undefined*, so leaving it out is not enough |

### U-MIGCHK: fail fast on pending migrations (D14)
| ID | Case | Expected |
|---|---|---|
| U-MIGCHK-01 | migrator reports no pending migrations | resolves |
| U-MIGCHK-02 | pending: `2026120801-create-products` | throws; message names the migration and says `Run "npm run db:migrate" first` |
| U-MIGCHK-03 | migrator itself fails (DB down) | the original error propagates (no misleading "pending" message) |

### U-DTO-C: `CreateProductDto` (`validate(plainToInstance(...))`)
Valid boundaries (no errors): token of 64 chars; token `A`, `a-b_C9`; name of 1 and 255 chars; name with emoji;
`"  Mug  "` transformed to `"Mug"`; price `"0.01"`, `"12"`, `"12.5"`, `"12.50"`, `"99999999.99"`; stock `0`, `4294967295`.

Invalid (exactly one error, on the named field):
| Field | Values |
|---|---|
| price | `"12.505"`, `"0"`, `"0.00"`, `"-1"`, `"-0.01"`, `"100000000.00"`, `"999999999"`, `"1e3"`, `"+12"`, `".5"`, `"12."`, `"012.5"`, `" 12.50"`, `"12,50"`, `""`, `12.5` (number), `null`, missing |
| stock | `1.5`, `-1`, `"5"`, `"abc"`, `4294967296`, `null`, `true`, missing |
| productToken | `""`, 65 chars, `" SKU-1"`, `"SKU 1"`, `"SKU/1"`, `"skü"`, `123` (number), `null`, missing |
| name | `""`, `"   "`, 256 chars, `"Mug\u0000"`, `"Line\nBreak"`, `42`, `null`, missing |

### U-DTO-U: `UpdateStockDto`
Valid: `{ id: 1, stock: 0 }`, `{ id: 4294967295, stock: 4294967295 }`, with and without `expectedStock` (`0`, `10`).
| Field | Invalid values |
|---|---|
| stock | `1.5`, `-1`, `"5"`, `"abc"`, `4294967296`, `null`, missing |
| id | `"42"`, `0`, `-1`, `1.5`, `4294967296`, `null`, missing |
| expectedStock | `null`, `-1`, `1.5`, `"10"`, `4294967296` (absent is valid) |

### U-DTO-L: `ListProductsQueryDto` (query strings, so values arrive as strings)
Valid: none given → `page 1, limit 10`; `page "2"`, `limit "1"`, `limit "100"` → numbers 2, 1, 100.
| Field | Invalid values |
|---|---|
| limit | `"0"`, `"1000"`, `"101"`, `"-1"`, `"1.5"`, `"abc"`, `""`, `["1","2"]` |
| page | `"-1"`, `"0"`, `"1.5"`, `"abc"`, `""`, `["1","2"]` |

### U-RESP: `ProductResponseDto.fromModel()`
| ID | Case | Expected |
|---|---|---|
| U-RESP-01 | model with all columns incl. `deletedAt` | exactly `id, productToken, name, price, stock, createdAt, updatedAt`; no `deletedAt` |
| U-RESP-02 | price from MySQL `"12.50"` | stays the string `"12.50"` (never a number) |
| U-RESP-03 | dates | ISO 8601 strings |

### U-SVC: `ProductsService` (model and Sequelize mocked)
| ID | Case | Expected |
|---|---|---|
| U-SVC-01 | create: valid DTO | `Product.create` called with exactly the 4 fields; row re-read by id; returns the re-read values |
| U-SVC-02 | create: `UniqueConstraintError` | `ConflictException("productToken 'SKU-001' already exists")` |
| U-SVC-03 | create: other error (e.g. `ConnectionRefusedError`) | rethrown unchanged (the filter maps it) |
| U-SVC-04 | list: page 3, limit 5 | offset 10, limit 5, order `id ASC` |
| U-SVC-05 | list: totals 12 / limit 10; 10 / 10; 0 / 10 | `totalPages` 2, 1, 0 |
| U-SVC-06 | list: transaction (D16) | count and rows run in the **same** transaction, isolation `REPEATABLE READ` |
| U-SVC-07 | update: no active row | `NotFoundException("Product 42 not found")`; no UPDATE issued |
| U-SVC-08 | update: `expectedStock` 10, current 5 (D13) | `ConflictException("Stock changed: expected 10, found 5")`; no UPDATE issued |
| U-SVC-09 | update: `expectedStock` matches / absent | UPDATE with the new stock; result re-read |
| U-SVC-10 | update: locking | row read with a `FOR UPDATE` lock inside the transaction; UPDATE and re-read use that transaction |
| U-SVC-11 | delete: `destroy` affects 0 rows | `NotFoundException("Product 42 not found")` |
| U-SVC-12 | delete: affects 1 row | resolves to nothing |

### U-CTL: `ProductsController`
| ID | Case | Expected |
|---|---|---|
| U-CTL-01 | each handler delegates | service called with the parsed DTO / id; its result returned as is |
| U-CTL-02 | status metadata | `remove` has `@HttpCode(204)`; `updateStock` has 200; `create` keeps 201 |

### U-FLT: Sequelize exception filter (A6, E1)
| ID | Error thrown | Response |
|---|---|---|
| U-FLT-01 | `ConnectionRefusedError`, `ConnectionError`, `ConnectionAcquireTimeoutError`, `HostNotReachableError` | 503 `{ statusCode: 503, message: "Service temporarily unavailable", error: "Service Unavailable" }` |
| U-FLT-02 | `TimeoutError` (lock-wait timeout) | same 503 |
| U-FLT-03 | `DatabaseError` whose message contains SQL | 500 `{ statusCode: 500, message: "Internal server error" }`; body contains no SQL; error logged server-side |

---

## Integration: migrations (I-MIG, real `ecommerce_test`)
| ID | Case | Expected |
|---|---|---|
| I-MIG-01 | after `up` | `products` columns (information_schema): `id` INT UNSIGNED AUTO_INCREMENT PK; `productToken` VARCHAR(64) NOT NULL, collation `utf8mb4_0900_ai_ci`, unique index; `name` VARCHAR(255) NOT NULL; `price` DECIMAL(10,2) NOT NULL; `stock` INT UNSIGNED NOT NULL; `createdAt`/`updatedAt` DATETIME NOT NULL; `deletedAt` DATETIME NULL; index `(deletedAt, id)`; CHECK `price > 0` |
| I-MIG-02 | raw SQL inserts bypassing the API | rejected by MySQL: NULL name (1048); price `0` and `-1` (3819, check constraint); price `100000000.00` (1264, out of range); stock `-1` (1264); token `sku-001` when `SKU-001` exists (1062, duplicate). **Documented behaviour:** price `12.345` is accepted and stored as `12.35`, and stock `1.5` is accepted and stored as `2` (MySQL rounds silently, even in strict mode), so the API's validation is the only guard for these two. All verified by hand on MySQL 8.4.13, 2026-12-09 |
| I-MIG-03 | `down` then `up` | table dropped, then recreated identically (migration is reversible) |
| I-MIG-04 | app bootstrap with the migration reverted (D14) | `app.init()` rejects naming `2026120801-create-products`; after `up`, bootstrap succeeds |

---

## End to end (real HTTP via supertest, real `ecommerce_test`)

### POST /products
| ID | Case | Expected |
|---|---|---|
| E-POST-01 | valid body `{ productToken: "SKU-001", name: "Mug", price: "12.50", stock: 10 }` | 201; body exactly `{ id, productToken, name, price: "12.50", stock: 10, createdAt, updatedAt }` (ISO dates, no `deletedAt`); one row in DB with those values |
| E-POST-02 | price `"12"` / `"12.5"` | 201 with `"12.00"` / `"12.50"` |
| E-POST-03 | response vs list | POST response deep-equals the item returned by `GET /products` (re-read after insert) |
| E-POST-04 | name `"  Mug  "` | 201 with `"Mug"` |
| E-POST-05 | name `"Tasse ☕ 🫖"` | 201; same string returned and stored (utf8mb4) |
| E-POST-06 | boundaries: token 64 chars; name 255 chars; stock `0` and `4294967295`; price `"0.01"` and `"99999999.99"` | 201 each, values round-trip exactly |
| E-POST-07 | two products, same name, different tokens | both 201 |
| E-POST-10 | **price** `"12.505"`, `"0"`, `"0.00"`, `"-1"`, `"-0.01"`, `"100000000.00"`, `"999999999"`, `"1e3"`, `"+12"`, `".5"`, `"12."`, `"012.5"`, `" 12.50"`, `"12,50"`, `""`, `12.5`, `null`, missing | 400 naming `price`; no row |
| E-POST-11 | **stock** `1.5`, `-1`, `"5"`, `"abc"`, `4294967296`, `null`, `true`, missing | 400 naming `stock`; no row |
| E-POST-12 | **productToken** `""`, 65 chars, `" SKU-1"`, `"SKU 1"`, `"SKU/1"`, `"skü"`, `123`, `null`, missing | 400 naming `productToken`; no row |
| E-POST-13 | **name** `""`, `"   "`, 256 chars, `"Mug\u0000"`, `"Line\nBreak"`, `42`, `null`, missing | 400 naming `name`; no row |
| E-POST-14 | extra field `id`, `createdAt`, `deletedAt`, `foo` | 400 `property <field> should not exist`; no row |
| E-POST-15 | body `[]`; body `"text"`; malformed JSON `{"name":`; empty body | 400; no row |
| E-POST-16 | body larger than 100 kB | 413 |
| E-POST-17 | several invalid fields at once (bad price and bad stock) | 400; `message` contains an entry for each |
| E-POST-18 | **Added 2026-12-10 (I9, owner's request).** One test per kind of invalid price: `50.50` (JSON number); `"12.505"`; `"0.00"` and `"-1.00"`; `"100000000.00"`; `"abc"` | 400 with **exactly one** message, in order: `price must be a string, not a number`; `price must have at most 2 decimal places`; `price must be greater than 0`; `price must be at most 99999999.99`; `price must be a decimal string such as "12.50"`; no row |
| E-POST-20 | same token twice | second: 409 `{ statusCode: 409, message: "productToken 'SKU-001' already exists", error: "Conflict" }`; one row |
| E-POST-21 | **D6:** `SKU-001` then `sku-001` | 409; one row |
| E-POST-22 | **D7:** create `SKU-001`, delete it, create `SKU-001` again; then `sku-001` | 409 both times; only the deleted row exists |
| E-POST-30 | **two simultaneous** POSTs with the same token | exactly one 201 and one 409; no 500; one row |
| E-POST-31 | **ten simultaneous** POSTs: `SKU-RACE`, `sku-race`, `Sku-Race`, … | exactly one 201 and nine 409; no 500; one row |

### GET /products
| ID | Case | Expected |
|---|---|---|
| E-GET-01 | empty table | 200 `{ data: [], meta: { page: 1, limit: 10, totalItems: 0, totalPages: 0 } }` |
| E-GET-02 | 12 products, no query | 10 items in ascending id order; `meta { page: 1, limit: 10, totalItems: 12, totalPages: 2 }` |
| E-GET-03 | `page=2&limit=10` | the remaining 2 items; same totals |
| E-GET-04 | `page=3&limit=5` | 2 items; `totalPages: 3` |
| E-GET-05 | `page=99` | 200, `data: []`, real totals |
| E-GET-06 | `limit=1`; `limit=100` (with 101 products) | 1 item; 100 items (boundaries accepted) |
| E-GET-07 | 3 products, 1 deleted | 2 items; `totalItems: 2`; deleted id absent |
| E-GET-08 | item shape | same shape as E-POST-01 (price string, no `deletedAt`) |
| E-GET-10 | **limit** `0`, `1000`, `101`, `-1`, `1.5`, `abc`, empty (`limit=`) | 400 naming `limit` |
| E-GET-11 | **page** `-1`, `0`, `1.5`, `abc`, empty (`page=`) | 400 naming `page` |
| E-GET-12 | `page=1&page=2` | 400 |
| E-GET-13 | unknown parameter `sort=name` | 400 `property sort should not exist` |
| E-GET-14 | **Added 2026-12-09 (I3, owner's request).** `page=9007199254740991` (the maximum), 1 product | 200, `data: []`, `meta { page: 9007199254740991, limit: 10, totalItems: 1, totalPages: 1 }` (the cap is inclusive) |
| E-GET-15 | **Added 2026-12-09 (I3, owner's request).** `page=9007199254740992`; `page=99999999999999999999` | 400, `message: ["page must not be greater than 9007199254740991"]`. Without the cap: 200 and 500 (`LIMIT 1e+21`) |

### PATCH /products/stock
| ID | Case | Expected |
|---|---|---|
| E-PATCH-01 | `{ id, stock: 25 }` on a product with stock 10 | 200 full product with `stock: 25`; `updatedAt` not earlier than before; DB: stock 25, token/name/price unchanged |
| E-PATCH-02 | same stock as current | 200 (not 404) |
| E-PATCH-03 | `stock: 0`; `stock: 4294967295` | 200 each |
| E-PATCH-04 | `expectedStock` equals current | 200, stock updated |
| E-PATCH-05 | `expectedStock: 10`, current is 5 | 409 `{ statusCode: 409, message: "Stock changed: expected 10, found 5", error: "Conflict" }`; DB stock still 5 |
| E-PATCH-06 | unknown id 999 | 404 `{ statusCode: 404, message: "Product 999 not found", error: "Not Found" }` |
| E-PATCH-07 | soft-deleted product | 404; DB row unchanged (stock and `deletedAt`) |
| E-PATCH-10 | **stock** `1.5`, `-1`, `"5"`, `"abc"`, `4294967296`, `null`, missing | 400 naming `stock`; DB unchanged |
| E-PATCH-11 | **id** `"42"`, `0`, `-1`, `1.5`, `4294967296`, `null`, missing | 400 naming `id` |
| E-PATCH-12 | **expectedStock** `null`, `-1`, `1.5`, `"10"` | 400 naming `expectedStock`; DB unchanged |
| E-PATCH-13 | extra `price`, `name` or `productToken` | 400 `property <field> should not exist`; DB unchanged |
| E-PATCH-14 | empty body `{}` | 400 naming `id` and `stock` |
| E-PATCH-20 | **two simultaneous** PATCHes, both `expectedStock: 10` (to 5 and to 7) | one 200, one 409; final stock equals the 200's value |
| E-PATCH-21 | two simultaneous PATCHes without `expectedStock` (5 and 7) | both 200; final stock is 5 or 7 |
| E-PATCH-22 | PATCH and DELETE at once, repeated 20 times on fresh products | never 500; if PATCH got 200, its body shows the new stock and the DB row has that stock; if PATCH got 404, stock unchanged; DELETE always 204; row always ends with `deletedAt` set |

### DELETE /products/:id
| ID | Case | Expected |
|---|---|---|
| E-DEL-01 | existing product | 204 with an empty body; DB row still present with `deletedAt` set; token, name, price, stock unchanged |
| E-DEL-02 | after delete | product absent from `GET /products` and its totals |
| E-DEL-03 | **delete the same product twice**, one after the other | 204, then 404 `{ statusCode: 404, message: "Product 42 not found", error: "Not Found" }` |
| E-DEL-04 | unknown id 999 | 404 |
| E-DEL-05 | id `abc`, `1.5`, `0`, `-1`, `4294967296` | 400 |
| E-DEL-06 | **two simultaneous** DELETEs of the same product | one 204, one 404; `deletedAt` set once |
| (see E-POST-22) | token of a deleted product stays reserved | |

### Cross-cutting (E-X)
| ID | Case | Expected |
|---|---|---|
| E-X-01 | DB connection refused (Sequelize overridden to throw `ConnectionRefusedError`) on `GET /products` | 503 `{ statusCode: 503, message: "Service temporarily unavailable", error: "Service Unavailable" }` |
| E-X-02 | lock-wait `TimeoutError` on `PATCH /products/stock` | 503, same body |
| E-X-03 | `DatabaseError` containing SQL text on `POST /products` | 500 `{ statusCode: 500, message: "Internal server error" }`; response contains no SQL |
| E-X-04 | `GET /` (scaffold route removed, A3) | 404 |
| E-X-05 | `GET /docs-json` | documents the 4 operations and their codes: POST 201/400/409, GET 200/400, PATCH 200/400/404/409 (with `expectedStock` optional), DELETE 204/400/404 |

---

## Removed tests (A3, approved with the plan)
- `src/app.controller.spec.ts` (sample `AppController`)
- `test/app.e2e-spec.ts` (sample `GET /` "Hello World"), replaced by E-X-04

## Red phase (step 4): expected failure reasons
Each suite must fail **because the implementation is missing**, never because the test itself is broken:
| Suite | Expected red reason |
|---|---|
| U-CFG-01/02 | assertion: `synchronize` is still derived from `DB_SYNCHRONIZE` |
| U-MIGCHK, U-DTO-*, U-RESP, U-SVC, U-CTL, U-FLT | module not found (files don't exist yet) |
| I-MIG, E-* | test helper can't import the migrator (doesn't exist yet) |

Not acceptable as red: syntax or type errors inside test code, failures to reach the test database,
or a test passing before implementation (that test would be checking nothing).
After Phase 0 is implemented, the products e2e suites must fail again with 404 (route missing):
that second red is recorded before each endpoint slice is implemented.

## Not covered by automated tests
- D16 snapshot isolation under a real concurrent insert: timing can't be forced reliably in e2e;
  covered by U-SVC-06 (both queries share one REPEATABLE READ transaction).
- The container's MySQL settings (root locked to the container, TLS): verified manually on
  2026-12-08 and recorded in DECISIONS D0.2 and D0.8.
