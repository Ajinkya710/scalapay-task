# products-service

A NestJS microservice that manages products: create, list (paginated), update stock and delete.
NestJS 12 · Sequelize (sequelize-typescript) · MySQL 8.4 · Vitest · Swagger.

- **API contract:** [docs/api/openapi.json](docs/api/openapi.json), or Swagger UI at `/docs` while the app runs
- **Plan, decisions, test plan:** [docs/process](docs/process/)
- **Feature report:** [docs/report/feature-report.html](docs/report/feature-report.html)
- **Test evidence (every red → green run):** [docs/evidence](docs/evidence/README.md)

## Setup

Requires Node.js 24 and Docker.

```bash
npm install
cp .env.example .env        # then fill in every empty value (passwords)
docker compose up -d        # mysql (ecommerce, port 3306) + mysql-test (ecommerce_test, port 3307)
npm run db:migrate          # creates the tables; the app refuses to start until this has run
```

All credentials come from `.env`; nothing has a default. The app connects with a dedicated user per
database (never root) and always over TLS. The local containers use self-signed certificates, so
`.env.example` sets `DB_SSL_VERIFY=false` and `DB_TEST_SSL_VERIFY=false`: keep both in your `.env`.

## Run

```bash
npm run start:dev           # watch mode, http://localhost:3000 (PORT in .env)
npm run build && npm run start:prod
```

## Database migrations

Schema changes go through migrations only (`src/database/migrations`, run by Umzug); the app never
creates or alters tables itself.

```bash
npm run db:migrate          # apply pending migrations
npm run db:migrate:undo     # revert the last one
```

If a migration is pending, the app stops at startup with
`Pending database migrations: <names>. Run "npm run db:migrate" first.`

## Tests

```bash
npm test                    # unit tests
npm run test:e2e            # e2e: real HTTP against the ecommerce_test database (needs docker compose up -d)
npm run test:cov            # unit tests with coverage
npm run lint && npx tsc --noEmit
npm run openapi:export      # regenerate docs/api/openapi.json (no database needed)
```

The e2e tests run the real migrations against `ecommerce_test`, which lives in memory and starts
empty on every container start.

## API

Base URL `http://localhost:3000`. Bodies are JSON. Errors use Nest's standard shape
`{ statusCode, message, error }`; validation errors list every invalid field in `message`.
The responses below were captured from the running app.

| Action | Route | Success | Errors |
|---|---|---|---|
| Create | `POST /products` | 201 + product | 400 invalid body · 409 token already used |
| List | `GET /products?page=1&limit=10` | 200 + `{ data, meta }` | 400 invalid page/limit |
| Update stock | `PATCH /products/stock` | 200 + product | 400 invalid body · 404 not found · 409 `expectedStock` mismatch |
| Delete | `DELETE /products/:id` | 204, no body | 400 invalid id · 404 not found |

Rules worth knowing:
- **price** is a **string** with up to 2 decimals, greater than 0 and at most `99999999.99`
  (`"12.5"` is stored and returned as `"12.50"`). A JSON number is rejected, so no floating-point value
  is ever involved. An invalid price gets exactly one message saying what is wrong:

  | Price sent | Message |
  |---|---|
  | `50.50` (a JSON number) | `price must be a string, not a number` |
  | `"abc"`, `"1e3"`, `"012.5"`, `""`, `null` | `price must be a decimal string such as "12.50"` |
  | `"12.505"` | `price must have at most 2 decimal places` |
  | `"0.00"`, `"-1.00"` | `price must be greater than 0` |
  | `"100000000.00"` | `price must be at most 99999999.99` |
- **stock** and **id** are JSON integers (`0`–`4294967295` for stock, from `1` for ids); strings like `"5"` are rejected.
- **productToken** is 1–64 letters, digits, `-` or `_`, unique **ignoring case** (`SKU-001` and
  `sku-001` collide). A deleted product keeps its token forever.
- **Delete is a soft delete**: the product disappears from the API, but its row stays for history.
- Unknown fields or query parameters are rejected with 400.
- If the database is unreachable or a lock wait times out, the API answers 503
  (`Service temporarily unavailable`) so clients know to retry; other failures are a generic 500.

### Create a product

```bash
curl -X POST http://localhost:3000/products \
  -H 'Content-Type: application/json' \
  -d '{"productToken":"SKU-001","name":"Ceramic Mug","price":"12.50","stock":100}'
```

`201 Created`
```json
{
  "id": 1,
  "productToken": "SKU-001",
  "name": "Ceramic Mug",
  "price": "12.50",
  "stock": 100,
  "createdAt": "2026-12-09T02:35:06.000Z",
  "updatedAt": "2026-12-09T02:35:06.000Z"
}
```

Invalid body: `400 Bad Request`, every problem listed
```bash
curl -X POST http://localhost:3000/products \
  -H 'Content-Type: application/json' \
  -d '{"productToken":"SKU 003","name":"  ","price":12.5,"stock":-1}'
```
```json
{
  "message": [
    "productToken must be 1-64 characters: letters, digits, \"-\" or \"_\"",
    "name must be longer than or equal to 1 characters",
    "price must be a string, not a number",
    "stock must not be less than 0"
  ],
  "error": "Bad Request",
  "statusCode": 400
}
```

Token already used (in any case): `409 Conflict`
```bash
curl -X POST http://localhost:3000/products \
  -H 'Content-Type: application/json' \
  -d '{"productToken":"sku-001","name":"Another Mug","price":"9.99","stock":5}'
```
```json
{ "message": "productToken 'sku-001' already exists", "error": "Conflict", "statusCode": 409 }
```

### List products

`page` (default 1, 1–9007199254740991) and `limit` (default 10, 1–100). Products that are not
deleted, by ascending id. A page past the end returns empty `data` with the real totals.

```bash
curl 'http://localhost:3000/products?page=1&limit=10'
```

`200 OK`, after a second product (`SKU-002`, "Tea Pot") was created the same way:
```json
{
  "data": [
    {
      "id": 1,
      "productToken": "SKU-001",
      "name": "Ceramic Mug",
      "price": "12.50",
      "stock": 100,
      "createdAt": "2026-12-09T02:35:06.000Z",
      "updatedAt": "2026-12-09T02:35:06.000Z"
    },
    {
      "id": 2,
      "productToken": "SKU-002",
      "name": "Tea Pot",
      "price": "34.00",
      "stock": 15,
      "createdAt": "2026-12-09T02:35:06.000Z",
      "updatedAt": "2026-12-09T02:35:06.000Z"
    }
  ],
  "meta": { "page": 1, "limit": 10, "totalItems": 2, "totalPages": 1 }
}
```

```bash
curl 'http://localhost:3000/products?limit=1000'
```
`400 Bad Request`
```json
{ "message": ["limit must not be greater than 100"], "error": "Bad Request", "statusCode": 400 }
```

```bash
curl 'http://localhost:3000/products?page=99999999999999999999'
```
`400 Bad Request`
```json
{ "message": ["page must not be greater than 9007199254740991"], "error": "Bad Request", "statusCode": 400 }
```

### Update stock

The product id and the new stock go in the body; the new value replaces the current one.

```bash
curl -X PATCH http://localhost:3000/products/stock \
  -H 'Content-Type: application/json' \
  -d '{"id":1,"stock":80}'
```

`200 OK`
```json
{
  "id": 1,
  "productToken": "SKU-001",
  "name": "Ceramic Mug",
  "price": "12.50",
  "stock": 80,
  "createdAt": "2026-12-09T02:35:06.000Z",
  "updatedAt": "2026-12-09T02:35:06.000Z"
}
```

Optional **`expectedStock`**: update only if the stock is still what you last read. If someone
changed it in between (here another client had set it to 75), nothing is updated and you get `409 Conflict`:
```bash
curl -X PATCH http://localhost:3000/products/stock \
  -H 'Content-Type: application/json' \
  -d '{"id":1,"stock":70,"expectedStock":80}'
```
```json
{ "message": "Stock changed: expected 80, found 75", "error": "Conflict", "statusCode": 409 }
```

Unknown or deleted product: `404 Not Found`
```bash
curl -X PATCH http://localhost:3000/products/stock \
  -H 'Content-Type: application/json' \
  -d '{"id":999,"stock":1}'
```
```json
{ "message": "Product 999 not found", "error": "Not Found", "statusCode": 404 }
```

### Delete a product

```bash
curl -i -X DELETE http://localhost:3000/products/2
```
`204 No Content`, empty body. Deleting it again, or an unknown id: `404 Not Found`
```json
{ "message": "Product 2 not found", "error": "Not Found", "statusCode": 404 }
```
An id that is not a whole number from 1 to 4294967295 (`/products/abc`): `400 Bad Request`
```json
{ "message": "id must be an integer from 1 to 4294967295", "error": "Bad Request", "statusCode": 400 }
```

## Project structure

```
src/
├─ main.ts, app.setup.ts, app.module.ts   # bootstrap; pipes, error filter and Swagger in configureApp()
├─ common/                                # database error filter (503/500), path id pipe
├─ database/                              # connection config, migrations, migrator, startup check
├─ products/                              # module, controller, service, model, DTOs (+ unit specs)
└─ scripts/export-openapi.ts
test/                                     # e2e specs and helpers
docs/                                     # API contract, process docs, report, test evidence
```

## Observability

The app is instrumented with [NestJS Observe](https://observe.nestjs.com). To connect it, run
`npx @nestjs/observe link` (writes `OBSERVE_APP_KEY` / `OBSERVE_APP_SECRET` into `.env`); in
production, set both in the environment instead.
