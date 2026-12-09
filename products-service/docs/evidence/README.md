# Test evidence

Every test run that marks a TDD stage of the products feature, saved as plain text (decision I7 in
[DECISIONS.md](../process/DECISIONS.md)). Each file starts with a header: what the run shows, the UTC
date, the commit, whether the working tree had uncommitted implementation code, and the exact command.

The red baseline was committed by the owner as **842900c** before any implementation existed.
**No test file was changed afterwards**: `git diff 842900c -- '*.spec.ts' '*.e2e-spec.ts' test/ vitest.config*.ts` is empty.

## Runs

| # | File | Stage | Result |
|---|---|---|---|
| 01 | [01-baseline-red.unit.txt](01-baseline-red.unit.txt) | Red baseline, unit | 3 failed, 12 passed; 8 files fail to load (module under test missing) |
| 01 | [01-baseline-red.e2e.txt](01-baseline-red.e2e.txt) | Red baseline, e2e | 3 of 3 files fail to load (`app.setup.js`, `migrator.js` missing) |
| 02 | [02-phase0-endpoints-red.e2e.txt](02-phase0-endpoints-red.e2e.txt) | After Phase 0 | 16 passed (12 migration tests, E-X-04, 3 body-parser tests, see below), 137 failed, all with **404 (route missing)** |
| 03 | [03-post-red.e2e.txt](03-post-red.e2e.txt) | POST, before | 68 failed (404), 3 passed (body-parser tests) |
| 04 | [04-post-green.e2e.txt](04-post-green.e2e.txt) | POST, after | 69 passed; 2 failed that need later routes: E-POST-03 (GET), E-POST-22 (DELETE) |
| 05 | [05-get-red.e2e.txt](05-get-red.e2e.txt) | GET, before | 22 failed (404) |
| 06 | [06-get-green.e2e.txt](06-get-green.e2e.txt) | GET, after (POST + GET tests) | 91 passed (E-POST-03 now green); 2 failed that need DELETE: E-POST-22, E-GET-07 |
| 07 | [07-patch-red.e2e.txt](07-patch-red.e2e.txt) | PATCH, before | 33 failed (404) |
| 08 | [08-patch-green.e2e.txt](08-patch-green.e2e.txt) | PATCH, after | 31 passed; 2 failed that need DELETE: E-PATCH-07, E-PATCH-22 |
| 09 | [09-delete-red.e2e.txt](09-delete-red.e2e.txt) | DELETE, before | 10 failed (404 or the router's 404 body) |
| 10 | [10-delete-green.e2e.txt](10-delete-green.e2e.txt) | DELETE, after | 10 passed |
| 11 | [11-final.e2e.txt](11-final.e2e.txt) | Final, all e2e | **153 passed** |
| 11 | [11-final.unit.txt](11-final.unit.txt) | Final, all unit + coverage | **145 passed** |

The per-endpoint runs use `-t "<METHOD> /products"`, so other describes show as skipped.

## Tests that passed before their code existed

| Test | Why it passes without the route |
|---|---|
| E-POST-15 rejects a body that is a JSON string | Express's JSON body parser runs before routing and rejects it with 400 |
| E-POST-15 rejects a body that is malformed JSON | Same: a parse error is a 400 before any route is matched |
| E-POST-16 rejects a body larger than 100 kB with 413 | Same: the parser's 100 kB limit answers 413 before routing |
| E-X-04 the scaffold route GET / is gone | Phase 0 removed `AppController` (A3); nothing answers `/` |

These were red in the baseline only because their files failed to load. They are correct as written:
they pin framework behaviour (body parsing, size limit) that the endpoint relies on.

## Environment note

From run 02 on, the e2e runs set `DB_TEST_SSL_VERIFY=false` in the shell (shown in each header).
The local MySQL containers use self-signed certificates; without the override, TLS verification
rejected them ("self-signed certificate in certificate chain"), which means the local `.env` does not
set this variable, although `.env.example` does. `.env` was never read. Variables set in the shell
take precedence over `.env` (ConfigModule), so the override changes nothing else.
