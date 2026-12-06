# Workout Log API

A REST API for coaches to log client workouts and track personal records over time.
Built with NestJS on Bun and PostgreSQL.

- Log one or many exercises per request, in kg or lb, with a normalized kg value stored next to
  the original.
- Browse a client's history filtered by exercise name, muscle group and date range, in the unit
  the caller asks for, with cursor pagination.
- Get personal records (heaviest set, highest volume set, best estimated 1RM) with the date each
  was achieved, for all time, a range, or two periods side by side.

## Contents

- [Quick start](#quick-start)
- [Architecture](#architecture)
- [API](#api)
- [Database design](#database-design)
- [Timezones](#timezones)
- [Concurrency and idempotency](#concurrency-and-idempotency)
- [Performance](#performance)
- [Extensibility](#extensibility)
- [Testing](#testing)
- [Configuration](#configuration)
- [Trade-offs and what I would change at scale](#trade-offs-and-what-i-would-change-at-scale)

## Quick start

### Docker

```bash
docker compose up --build
```

The API listens on http://localhost:3000. Migrations run automatically before the server starts.

```bash
curl -s localhost:3000/health

curl -s -X POST localhost:3000/api/v1/users/client-42/workouts \
  -H 'content-type: application/json' \
  -d '{
    "timezone": "Asia/Ho_Chi_Minh",
    "entries": [
      { "date": "2026-12-01", "exerciseName": "Bench Press",
        "sets": [{ "reps": 5, "weight": 100, "unit": "kg" }, { "reps": 3, "weight": 235, "unit": "lb" }] },
      { "date": "2026-12-01", "exerciseName": "Deadlift",
        "sets": [{ "reps": 5, "weight": 180, "unit": "kg" }] }
    ]
  }'

curl -s 'localhost:3000/api/v1/users/client-42/personal-records?exercise=bench%20press&unit=lb'
```

### Local

Requirements: Bun 1.3+, PostgreSQL 16 (the `pg_trgm` extension ships with it).

```bash
bun install
cp .env.example .env              # point DATABASE_URL at your database
bun run migrate
bun run dev
```

| Script              | Purpose                                                   |
| ------------------- | --------------------------------------------------------- |
| `bun run dev`       | Start with file watching                                  |
| `bun run migrate`   | Apply pending SQL migrations                              |
| `bun test`          | Unit and integration tests (needs `workout_log_test` DB)  |
| `bun run typecheck` | TypeScript in strict mode                                 |
| `bun run lint`      | ESLint                                                    |
| `bun run seed`      | 50,000 entries for `athlete-50k` plus 20 background users |
| `bun run benchmark` | p50/p95 latency for history and record queries            |

## Architecture

```mermaid
flowchart LR
  client([Client]) --> mw[Request id + JSON body parser]
  mw --> pipe[ValidationPipe<br/>class-validator DTOs]
  pipe --> ctrl

  subgraph Nest application
    ctrl[Controllers<br/>workouts · personal-records · exercises · health]
    ctrl --> svc[Services<br/>WorkoutsService · RecordsService]
    ctrl --> pres[Presenters<br/>unit conversion · rounding]
    svc --> repo[Repositories<br/>parameterized SQL]
    svc --> cat[(ExerciseCatalog<br/>JSON config)]
    svc --> formula[OneRepMaxFormula<br/>Epley]
    svc --> idem[IdempotencyRepository]
    pres --> conv[WeightUnitConverter<br/>unit registry]
  end

  repo --> pg[(PostgreSQL)]
  idem --> pg
  ctrl -. errors .-> filter[HttpExceptionFilter<br/>one error envelope]
```

```
src/
  app.module.ts, app.setup.ts, main.ts
  config/          env schema (Joi) and typed AppConfig
  common/          errors, validation, time, pagination, request id, logging
  database/        pg pool, DatabaseService (query, transaction), SQL migrator
  units/           weight unit registry and converter
  exercises/       ExerciseCatalog interface, JSON-backed implementation, GET /exercises
  workouts/        logging, history, entry lookup
  records/         personal records, comparison, 1RM formula
  idempotency/     Idempotency-Key storage
migrations/        plain SQL, applied in order under an advisory lock
config/            exercise-catalog.json
scripts/           migrate, seed, benchmark
test/              integration tests against a real Postgres
```

Controllers only translate HTTP to service calls. Services hold the rules (limits, time
parsing, which records to fetch). Repositories own SQL. Presenters turn stored values into
response shapes and units, so the same entry can be rendered in kg or lb without touching the
query. Everything is wired through Nest dependency injection; the catalog and the 1RM formula
are injected through tokens so they can be swapped without touching callers.

### Why NestJS on Bun

NestJS, as recommended, for modules, DI and pipes. Bun runs the TypeScript directly (no build
step), installs fast and provides the test runner, which keeps the toolchain small. Nest 12 runs
unchanged on Bun's Node compatibility layer.

### Why PostgreSQL

The core reads are aggregations over a user's sets ("best X for this user and exercise, maybe in
a range"), ordered pagination and partial text search. PostgreSQL answers each of those from a
purpose-built index: descending composite btrees for records, a keyset btree for history and a
trigram GIN index for `LIKE '%term%'`. Bulk logging must be atomic across entries and sets,
which is a plain transaction. The idempotency claim relies on a primary key conflict blocking a
concurrent insert until the first transaction ends, which gives exactly-once semantics without
an extra lock service. MongoDB could model an entry as one document with embedded sets, but a record query needs the
single best set across all of a user's entries for one exercise. With embedded sets that means
`$unwind` in an aggregation over every matching document rather than reading one index entry,
so sets would end up in their own collection anyway, and multi-document atomicity for bulk
logging would need transactions on a replica set.

I used `pg` with SQL migrations rather than an ORM. Every query here is shaped around a specific
index (`unnest` bulk inserts, `ORDER BY ... LIMIT 1` per record, row-value keyset comparison,
`json_agg` for sets) and is easier to review and `EXPLAIN` as SQL. All values are bound
parameters; only fixed fragments are concatenated.

## API

Base path `/api/v1`. No authentication; `userId` is a path parameter
(`^[A-Za-z0-9_-]{1,128}$`). All bodies are JSON. Every response carries `x-request-id` (echoed if
the client sends a valid one).

### Response format

Success: `{ "data": ... }`, plus `meta` on list, create and record endpoints.

Error (every 4xx and 5xx):

```json
{
  "error": {
    "code": "VALIDATION_FAILED",
    "message": "Request validation failed",
    "details": [
      { "field": "entries[1].sets[0].weight", "message": "weight must not be less than 0" }
    ],
    "requestId": "0b8f6c0e-..."
  }
}
```

| Code                     | Status | When                                                              |
| ------------------------ | ------ | ----------------------------------------------------------------- |
| `VALIDATION_FAILED`      | 400    | Body, query or path failed validation; `details` lists each field |
| `MALFORMED_JSON`         | 400    | Body is not valid JSON                                            |
| `INVALID_CURSOR`         | 400    | `cursor` was not produced by this API                             |
| `UNKNOWN_MUSCLE_GROUP`   | 400    | `muscleGroup` is not in the catalog                               |
| `BAD_REQUEST`            | 4xx    | Fallback for any other client error                               |
| `NOT_FOUND`              | 404    | Unknown route, or entry not found for this user                   |
| `PAYLOAD_TOO_LARGE`      | 413    | Body over 1 MB                                                    |
| `UNSUPPORTED_MEDIA_TYPE` | 415    | A request body that is not `application/json`                     |
| `IDEMPOTENCY_KEY_REUSED` | 422    | Same `Idempotency-Key` with a different body                      |
| `QUERY_TIMEOUT`          | 503    | A query exceeded the statement timeout                            |
| `SERVICE_UNAVAILABLE`    | 503    | Database unreachable or connection pool exhausted                 |
| `INTERNAL_ERROR`         | 500    | Anything unexpected (logged with the request id)                  |

### Log workouts

`POST /api/v1/users/:userId/workouts`

Optional header `Idempotency-Key` (1-255 visible ASCII characters).

```json
{
  "timezone": "Asia/Ho_Chi_Minh",
  "entries": [
    {
      "date": "2026-12-01",
      "exerciseName": "Bench Press",
      "sets": [{ "reps": 5, "weight": 225, "unit": "lb" }]
    }
  ]
}
```

| Field                    | Rules                                                                     |
| ------------------------ | ------------------------------------------------------------------------- |
| `timezone`               | Optional IANA zone, default `UTC`. Used to read dates without an offset   |
| `entries`                | 1 to `BULK_MAX_ENTRIES` (100) items; one request is all or nothing        |
| `entries[].date`         | `YYYY-MM-DD` or ISO 8601 date-time; not before 1900, at most 24 h ahead   |
| `entries[].exerciseName` | 1-100 characters with at least one letter or digit, no control characters |
| `entries[].sets`         | 1 to `BULK_MAX_SETS_PER_ENTRY` (50) items                                 |
| `sets[].reps`            | Integer 1-1000                                                            |
| `sets[].weight`          | Number 0-10000, at most 3 decimals (0 for bodyweight movements)           |
| `sets[].unit`            | `kg` or `lb` (case-insensitive)                                           |

`201 Created`:

```json
{
  "data": [
    {
      "id": "01a249cb-ce65-7000-80b5-46145ea58169",
      "userId": "client-42",
      "exerciseName": "Bench Press",
      "muscleGroups": ["chest", "triceps", "shoulders"],
      "date": "2026-11-30T17:00:00.000Z",
      "sets": [
        {
          "reps": 5,
          "weight": 225,
          "unit": "lb",
          "weightKg": 102.06,
          "logged": { "weight": 225, "unit": "lb" }
        }
      ],
      "createdAt": "2026-12-06T05:20:23.142Z"
    }
  ],
  "meta": { "created": 1 }
}
```

Exercise names are matched on a normalized key: Unicode NFKC, invisible characters removed,
hyphens, underscores and repeated whitespace collapsed to one space, lower-cased. So
`"  bench   PRESS "`, `"Bench-Press"` and `"bench_press"` are the same exercise, and a known one
is stored under its catalog name (`Bench Press`).
A replayed idempotent request returns the original body with `Idempotent-Replayed: true`.

### Workout history

`GET /api/v1/users/:userId/workouts`

| Query         | Description                                                                                         |
| ------------- | --------------------------------------------------------------------------------------------------- |
| `exercise`    | Case-insensitive partial match on the exercise name (`bench` matches `Incline Bench Press`)         |
| `muscleGroup` | Entries whose exercise maps to this group in the catalog                                            |
| `from`, `to`  | Date or date-time. A date-only `to` includes that whole day; a date-time `to` is exclusive          |
| `timezone`    | IANA zone used to read `from`/`to`, default `UTC`                                                   |
| `unit`        | `kg` or `lb`. Omitted: each set is returned in the unit it was logged in                            |
| `limit`       | Default `PAGE_SIZE_DEFAULT` (20); values above `PAGE_SIZE_MAX` (100) are capped; above 500 is a 400 |
| `cursor`      | `meta.nextCursor` from the previous page, with the same filters                                     |

Remember to URL-encode offsets in query strings (`+07:00` as `%2B07:00`); a bare `+` decodes to a
space and the date is rejected.

The cursor is opaque and bound to the user and filters it was issued for; reusing it with
different filters returns `400 INVALID_CURSOR` instead of silently skipping rows.

Entries are returned newest first. Each set always includes `weightKg` and the originally
`logged` value, so a client can show both.

```json
{
  "data": [ { "id": "...", "exerciseName": "Back Squat", "sets": [ ... ] } ],
  "meta": { "count": 20, "nextCursor": "eyJ0Ijoi...", "hasMore": true, "unit": "lb" }
}
```

No matches is not an error:

```json
{
  "data": [],
  "meta": {
    "count": 0,
    "nextCursor": null,
    "hasMore": false,
    "unit": null,
    "message": "No workouts found for the given filters"
  }
}
```

`GET /api/v1/users/:userId/workouts/:entryId?unit=lb` returns one entry, or 404 if it does not
exist for that user.

### Personal records

`GET /api/v1/users/:userId/personal-records?exercise=Bench%20Press`

| Query                    | Description                                         |
| ------------------------ | --------------------------------------------------- |
| `exercise`               | Required. Exact exercise (case and spacing ignored) |
| `from`, `to`, `timezone` | Optional range, same rules as history               |
| `unit`                   | `kg` (default) or `lb`                              |

```json
{
  "data": {
    "exerciseName": "Bench Press",
    "unit": "kg",
    "range": null,
    "records": {
      "heaviestSet": {
        "value": 113.4,
        "weight": 113.4,
        "reps": 1,
        "unit": "kg",
        "date": "2026-11-20T00:00:00.000Z",
        "entryId": "..."
      },
      "highestVolumeSet": {
        "value": 840,
        "weight": 70,
        "reps": 12,
        "unit": "kg",
        "date": "2026-12-03T00:00:00.000Z",
        "entryId": "..."
      },
      "bestEstimatedOneRepMax": {
        "value": 121,
        "weight": 110,
        "reps": 3,
        "unit": "kg",
        "date": "2026-12-03T00:00:00.000Z",
        "entryId": "..."
      }
    }
  },
  "meta": {}
}
```

- `heaviestSet.value` is the weight.
- `highestVolumeSet.value` is reps x weight for a single set.
- `bestEstimatedOneRepMax.value` uses Epley, weight x (1 + reps / 30), applied exactly as
  specified (a single rep at 100 kg estimates 103.33 kg).
- For every record, ties go to the earliest date, which is when the record was first achieved.
  Remaining ties go to more reps (heaviest set) or the heavier set (volume and 1RM), then a stable
  entry and set order.
- Unloaded sets (weight 0, such as bodyweight pull-ups) are excluded, since every weight-based
  metric would be 0. An exercise with only unloaded sets returns no records.
- When a record is shown in the unit it was logged in, its values come from the original
  weight, so 225 lb stays exactly 225 lb.

With no data the records are `null` and `meta.message` explains why.

### Compare records across periods

`GET /api/v1/users/:userId/personal-records/compare`

Either a calendar period:

```
?exercise=Deadlift&period=month&timezone=Asia/Ho_Chi_Minh          this month vs last month
?exercise=Deadlift&period=week&anchor=2026-11-15                    that ISO week vs the week before
```

`period` is `week`, `month` (default), `quarter` or `year`; `anchor` defaults to now. Or two
explicit ranges: `currentFrom`, `currentTo`, `previousFrom`, `previousTo` (all four required,
not combined with `period`).

```json
{
  "data": {
    "exerciseName": "Bench Press",
    "unit": "kg",
    "current":  { "range": { "from": "2026-12-01T00:00:00.000Z", "to": "2027-01-01T00:00:00.000Z" }, "records": { ... } },
    "previous": { "range": { "from": "2026-11-01T00:00:00.000Z", "to": "2026-12-01T00:00:00.000Z" }, "records": { ... } },
    "changes": {
      "heaviestSet":            { "current": 110, "previous": 100,    "difference": 10,   "percentChange": 10,    "improved": true },
      "highestVolumeSet":       { "current": 450, "previous": 500,    "difference": -50,  "percentChange": -10,   "improved": false },
      "bestEstimatedOneRepMax": { "current": 121, "previous": 116.67, "difference": 4.33, "percentChange": 3.71,  "improved": true }
    }
  },
  "meta": {}
}
```

Changes are computed from unrounded values and rounded only for output. When either side has no
data the change fields are `null`.

### Exercises and health

- `GET /api/v1/exercises?muscleGroup=back` lists catalog exercises and all known muscle groups.
- `GET /health` checks the database connection (503 if unreachable).

## Database design

```mermaid
erDiagram
  workout_entries ||--|{ workout_sets : has
  workout_entries {
    uuid id PK "UUIDv7 from the API"
    text user_id
    text exercise_name "display name"
    text exercise_key "lower-cased, whitespace collapsed"
    timestamptz performed_at "UTC"
    timestamptz created_at
  }
  workout_sets {
    uuid entry_id PK, FK
    smallint position PK
    text user_id "copied from entry"
    text exercise_key "copied from entry"
    timestamptz performed_at "copied from entry"
    int reps "> 0"
    numeric weight "as logged, 3 dp"
    text unit "as logged"
    numeric weight_kg "normalized, 4 dp"
    numeric volume_kg "reps x weight_kg"
    numeric estimated_1rm_kg "Epley"
  }
  idempotency_keys {
    text user_id PK
    text key PK
    text request_hash "sha256 of canonical body"
    jsonb response_body
    timestamptz created_at
  }
```

**Normalization.** An entry is one exercise performed at one time; its sets are rows, not a JSON
array, so each set can be indexed and compared. The logged `weight` and `unit` are kept
untouched for display, and `weight_kg` is the normalized value every comparison uses. Volume and
estimated 1RM are computed once at write time and stored, so a record query is an index lookup
rather than a computation over every set.

**Deliberate denormalization.** `user_id`, `exercise_key` and `performed_at` are copied onto each
set. Without them every record query would have to join entries first; with them, "heaviest
bench press for this user" is a single descent of one index. Entries are immutable in this API,
so the copies cannot drift; adding an update endpoint would mean updating both tables in one
transaction (or a composite foreign key with `ON UPDATE CASCADE`).

Entry ids are UUIDv7 generated by the application, so new rows land at the right edge of the
primary key index instead of at random pages. (The column default and the seed script use
`gen_random_uuid()`, which is fine for bulk test data.)

**Indexes and the query each one serves**

| Index                                                                       | Serves                                           |
| --------------------------------------------------------------------------- | ------------------------------------------------ |
| `workout_entries (user_id, performed_at DESC, id DESC)`                     | History pages and date ranges; keyset pagination |
| `workout_entries (user_id, exercise_key, performed_at DESC, id DESC)`       | History for one exact exercise                   |
| `workout_entries USING gin (exercise_key gin_trgm_ops)`                     | Partial-name searches that match few or no rows  |
| `workout_sets (user_id, exercise_key, weight_kg DESC, performed_at)`        | Heaviest set                                     |
| `workout_sets (user_id, exercise_key, volume_kg DESC, performed_at)`        | Highest volume set                               |
| `workout_sets (user_id, exercise_key, estimated_1rm_kg DESC, performed_at)` | Best estimated 1RM                               |
| `workout_sets (user_id, exercise_key, performed_at)`                        | Range-scoped records over short windows          |
| `idempotency_keys (created_at)`                                             | Purging expired keys                             |

Precision: the logged weight is `numeric(10,3)` (the API accepts at most 3 decimals, so nothing is
rounded silently) and the normalized `weight_kg` is `numeric(12,4)`, 0.1 g, which is far below
anything a gym scale measures.

The unit is a `text` column with no check constraint on purpose: valid units are enforced at the
API boundary from the unit registry, so adding a unit needs no migration.

Migrations are plain SQL files in `migrations/`, applied in order inside a transaction each,
under a Postgres advisory lock so several instances starting together do not race. They are
append-only, so the history shows how the schema evolved:

- `0001` creates entries, sets and indexes.
- `0002` adds idempotency keys.
- `0003` turns volume and estimated 1RM from generated columns into application-computed columns
  (`DROP EXPRESSION` keeps existing values), so the formula lives in one tested, swappable class.
- `0004` recomputes exercise keys after the name normalization was extended to hyphens, Unicode
  variants and invisible characters, and syncs the copies on sets.

## Timezones

- Every instant is stored as `timestamptz` and returned in UTC ISO 8601 (`...Z`).
- A value with an offset (`2026-12-01T07:30:00+07:00`) is taken as is.
- A date (`2026-12-01`) or a date-time without an offset is read in the request's `timezone`
  (IANA, default `UTC`). A coach in Ho Chi Minh City logging `2026-12-01` stores
  `2026-11-30T17:00:00Z`, the start of that local day.
- Range filters are read the same way.
- A date-only `to` covers the whole local day; a date-time `to` is exclusive (half-open ranges, so
  consecutive ranges never overlap).
- Calendar periods for comparisons (this month, last week) are computed in the caller's
  timezone with Luxon, so DST months have the right length. Weeks start on Monday (ISO).

Trade-off: only the instant is stored, not the local day the client meant. If a coach in Ho Chi
Minh City logs `2026-12-01` and someone queries in UTC, the entry shows as Nov 30 17:00 UTC. That
is correct for the instant but surprising if read as a calendar day. Clients should always send
their timezone when they think in local days. If day-level grouping becomes central (streaks,
"workouts per day"), I would also store the client's `timezone` or a `local_date` per entry,
captured at write time.

## Concurrency and idempotency

- A bulk request is one transaction: all entries and sets are written or none are.
- Two requests from the same user for the same exercise at the same moment are both valid
  workouts (two sessions), so without a key both are stored. Nothing is read-modify-written:
  records are derived from sets at read time, so there is no lost update to protect against.
- Retries are where duplicates actually come from. A client sends `Idempotency-Key`; the key is
  claimed with `INSERT ... ON CONFLICT DO NOTHING` in the same transaction as the entries. A
  concurrent request with the same key blocks on the primary key until the first commits, then
  replays the stored response (`Idempotent-Replayed: true`). If the first rolls back, the second
  claims the key and proceeds. Same key with a different body is `422`.

## Performance

Seeded with `bun run seed` (user `athlete-50k` with 50,000 entries plus 20 users with 5,000 each:
150,000 entries and 525,000 sets, in 19 seconds), then `bun run benchmark` with 50 iterations per
scenario on a laptop (Apple Silicon, Postgres 16, app on Bun). Numbers vary by about 1 ms between
runs.

| Scenario                              | p50 ms | p95 ms |
| ------------------------------------- | -----: | -----: |
| History, first page                   |    1.6 |    3.1 |
| History, 100 per page converted to lb |    4.2 |    5.1 |
| History, `exercise=bench`             |    1.6 |    2.2 |
| History, exercise with no match       |    1.7 |    2.2 |
| History, `muscleGroup=quadriceps`     |    1.4 |    2.1 |
| History, one month range              |    1.7 |    2.3 |
| Records, all time                     |    1.4 |    1.9 |
| Records, one month five years ago     |    5.2 |    6.8 |
| Compare, month vs previous            |    1.3 |    2.6 |
| Compare, year vs previous, in lb      |    1.0 |    1.2 |

Walking 100 pages of 100 entries, the hundredth page took 3.8 ms, no more than the first. Keyset
pagination seeks straight to the cursor position; `OFFSET` would read and discard the 9,900
rows in front of it.

Other measures: a statement timeout (5 s by default) and a pool connection timeout turn a
runaway query or exhausted pool into a `503` instead of a hung request; bulk inserts use two
`unnest` statements regardless of size; page size is capped.

## Extensibility

**Adding a unit** is one line in `src/units/weight-units.ts`:

```ts
st: { name: "stone", kilogramsPerUnit: 6.35029318 },
```

Validation messages, accepted query values and conversions all derive from that table, and the
database stores units as text, so nothing else changes.

**Muscle groups** live in `config/exercise-catalog.json` (path set by `EXERCISE_CATALOG_PATH`),
validated at startup. Business logic only talks to the `ExerciseCatalog` interface, injected by
token. Moving the catalog into a table, or a per-coach catalog, means a new implementation of
that interface. Because the mapping is resolved at read time, changing the file reclassifies
past entries too.

**The 1RM formula** is a `OneRepMaxFormula` provider (Epley by default); a different formula is
a new class bound to `ONE_REP_MAX_FORMULA` (plus a backfill of the stored column).

## Testing

```bash
createdb workout_log_test   # once
bun test
```

The tests use `postgres://localhost:5432/workout_log_test`; set `TEST_DATABASE_URL` if your
Postgres needs a user and password.

- Unit tests sit next to the code (`*.spec.ts`): unit conversion and rounding, Epley and volume,
  period and timezone maths (including DST), cursor encoding, LIKE escaping, validators,
  catalog loading, comparison maths.
- Integration tests (`test/*.e2e.test.ts`) boot the real application against a real Postgres
  and cover every endpoint, the validation matrix with exact error field paths, all-or-nothing
  bulk writes, concurrent idempotent requests, pagination over timestamp ties, record
  tie-breaking, user isolation and timezone ranges.

## Configuration

All configuration comes from environment variables, validated at startup (the process refuses to
start with a clear message if one is invalid). See `.env.example`.

| Variable                              | Default                      |                                     |
| ------------------------------------- | ---------------------------- | ----------------------------------- |
| `DATABASE_URL`                        | required                     | `postgres://user:pass@host:5432/db` |
| `PORT`                                | 3000                         |                                     |
| `NODE_ENV`                            | development                  | `development` pretty-prints logs    |
| `LOG_LEVEL`                           | info                         | pino levels                         |
| `DATABASE_POOL_MAX`                   | 10                           |                                     |
| `DATABASE_STATEMENT_TIMEOUT_MS`       | 5000                         |                                     |
| `EXERCISE_CATALOG_PATH`               | config/exercise-catalog.json |                                     |
| `BULK_MAX_ENTRIES`                    | 100                          | per request                         |
| `BULK_MAX_SETS_PER_ENTRY`             | 50                           |                                     |
| `PAGE_SIZE_DEFAULT` / `PAGE_SIZE_MAX` | 20 / 100                     |                                     |

Logs are structured JSON (pino) with the request id on every line, and the authorization and
cookie headers are redacted.

## Trade-offs and what I would change at scale

- **Records on read rather than a materialized table.** With the right indexes each record is
  one index descent, so there is no projection to keep consistent and backfills are free. At a
  much larger scale, or for leaderboards across users, I would maintain a `personal_records`
  table updated in the write transaction (`INSERT ... ON CONFLICT ... WHERE excluded.value >
current`) and keep the read path as a fallback for arbitrary ranges.
- **Write amplification.** Each set row maintains five indexes. That is the price of
  single-lookup records. If write volume dominated, the first candidate to drop is the
  `(user_id, exercise_key, performed_at)` index: in the plans above the range-scoped record
  queries already use the metric indexes with a filter on `performed_at`.
- **Partitioning.** At hundreds of millions of sets I would hash-partition `workout_sets` and
  `workout_entries` by `user_id`. Every query is already scoped to one user, so partition pruning
  is automatic.
- **Exercise identity.** Exercises are matched by a normalized name. A real catalog would give
  exercises ids and aliases ("Flat Bench" = "Bench Press"), and records would group by id.
- **Idempotency key retention.** Keys are kept indefinitely here; production needs a scheduled
  purge (for example 24 to 72 hours) using the `created_at` index.
- **Read scaling.** History and records are read-heavy and tolerate a little lag, so they could
  go to a read replica, with a short cache on all-time records invalidated on write.
- **Authentication.** Out of scope as requested. In production the user id would come from the
  token, and a coach could only read clients assigned to them.
