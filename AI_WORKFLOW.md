# AI workflow

## Tools and what each was used for

| Tool                           | Used for                                                                                                                                                        |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Claude Code (CLI, Claude Opus) | Main pair: design discussion, implementation, running the app, curl probes, `EXPLAIN ANALYZE`, writing migrations and docs                                      |
| Claude Code subagents          | Parallel, independent work with a narrow brief: three separate code reviews (general, API boundary, domain logic), the integration test suite, the Docker setup |
| psql, curl, `bun test`         | Verifying every AI claim against the running system before accepting it                                                                                         |

Each feature was smoke-tested with curl against a real
Postgres before it was committed, and every review finding was reproduced before it was fixed.

## Prompting strategy

- **Full context, narrow task.** I gave the agent the whole brief once, then worked in small
  steps of one module or endpoint at a time, each ending in a typecheck, lint, tests and a curl
  check before a commit. Small steps kept the commits reviewable and made wrong output obvious.
- **Constraints stated up front.** Stack (NestJS on Bun, PostgreSQL), code style (English only,
  no debug output, comments only where the code cannot say it), pinned dependency versions, and
  "verify before claiming" were set at the start rather than corrected later.
- **Reviewers with a lens and no conclusion.** Each review subagent got the code and one angle
  (general quality, API boundary safety, domain correctness), a list of issues already known so
  it would not repeat them, and an instruction to reproduce every finding with a real request or
  query. They were told not to edit code, so their output was a report I had to accept or reject
  item by item.
- **Tests written by a different agent than the code.** The integration suite was written from
  the API contract by an agent that had not written the implementation, and was told not to
  weaken an assertion to make it pass. That separation found two real bugs: the inexact decimal check (4) and an empty search term
  matching everything (6).
- **Numbers over opinions for performance.** Index decisions were made from `EXPLAIN ANALYZE` on a
  seeded 50,000-entry user, not from what the model said an index would do.

## Where the AI was wrong or suboptimal, and how it was corrected

**1. Validation order produced misleading errors.** The generated DTOs listed decorators top-down
(`@IsDefined`, `@IsNumber`, `@Min`, `@Max`) as if that were execution order. A curl with
`"weight": "10"` came back as "weight must not be greater than 10000", and `"entries": "x"` as
"entries must contain at least one entry". class-validator runs property decorators bottom-up,
and with `stopAtFirstError` only the first failure is reported. I reordered them so presence and
type checks sit closest to the property, and added a one-line comment explaining why, because
the order now looks backwards.

**2. Malformed JSON got the wrong error code and lost its request id.** The first exception
filter checked `exception.type === "entity.parse.failed"`. Probing with an invalid body returned
`VALIDATION_FAILED` and no `requestId`. Reading the Nest 12 Express adapter showed it wraps
body-parser errors in a `BadRequestException` with the original in `cause`, and the request id
was missing because pino-http runs as Nest middleware, after the body parser. The fix reads
`cause`, and the request id is now assigned by a plain middleware registered before the body
parser.

**3. A rounding helper that looked right but was not.** The generated `roundTo` used
`Math.round((value + Number.EPSILON) * factor) / factor`, the common Stack Overflow answer. A
review agent ran it against 10 million values and found 2.135 displayed as 2.13: the epsilon
nudge is too small for values above about 2. It now shifts the decimal point through the
string form, and a test checks every four-decimal value below 50.

**4. My own fix was wrong, and the independent tests caught it.** A reviewer showed that
class-validator's `@IsNumber({ maxDecimalPlaces })` crashes on `1e-7` (it splits the string on "."), causing a 500. The first
replacement compared the scaled value against a `1e-6` tolerance. The separately written
integration test sent `10.0000000001`: it passed validation, Postgres stored `10.000`, and the
POST response disagreed with every later read. The check is now exact
(`Number(value.toFixed(3)) === value`).

**5. A test that locked in a bug.** The test agent hand-computed a comparison difference of
0.66 between estimated 1RMs of 117.33 and 116.67. The domain review agent then pointed out that
comparisons subtracted two-decimal display values; the real difference, 117.3333 - 116.6667, is
0.67. I fixed the code to compare unrounded values, and corrected the test rather than the code
when it failed.

**6. A normalization change with a side effect.** Treating hyphens and underscores as spaces
(so "Bench-Press" groups with "Bench Press") made a search for `_` normalize to an empty string,
and `LIKE '%%'` matched every entry. An existing test, "treats an underscore as a literal
character", failed. Names and search terms must now contain at least one letter or digit. A
related lint failure exposed that the zero-width-character regex was written with escapes that
ended up as raw invisible characters in the file; it was replaced with an explicit set of code
points, and the matching SQL migration was checked against the TypeScript output on five
adversarial inputs.

**7. Smaller corrections.**

- The suggested ESLint rule `consistent-type-imports` would have turned injected classes into
  type-only imports. With `emitDecoratorMetadata` that erases the runtime reference and breaks
  Nest DI, so I removed the rule.
- The first POST stored "bench Press" exactly as typed; known exercises now use the catalog's
  canonical name.
- After adding a pool connection timeout, the seed script failed with "timeout exceeded when
  trying to connect": it ran 20 users in parallel on 4 connections. It now uses bounded
  concurrency.

## AI suggestions I rejected, and why

- **"Drop the trigram index, it is unused for per-user queries."** I measured it before deciding.
  On the seeded 50,000-entry user, common search terms do use the `(user_id, performed_at)`
  index with an early `LIMIT`. A rare or non-matching term, though, is answered by a bitmap scan
  on the trigram index in 0.6 ms; without it Postgres walks the user's whole history. Kept.
- **"Return the weight itself as the 1RM for single-rep sets."** It is a common convention, but
  the brief specifies Epley, `weight x (1 + reps / 30)`. I kept the formula as specified,
  documented that a single at 100 kg estimates 103.33 kg, and made the formula an injectable
  strategy so the convention could be changed in one class.
- **"Map Postgres CHECK violations (23514) to 400 as a backstop."** A CHECK failure after
  validation means the validation has a gap. Returning 400 would hide that, so it stays a
  logged 500, and the actual gap (UTF-16 length vs code points) was fixed in the validator.
- **"Add a composite foreign key so copied columns on sets cannot drift from their entry."**
  Entries are immutable in this API, so nothing can drift. I documented that an update endpoint
  would need it, rather than paying for it now.
- **"Store the local calendar date of every entry."** It is reasonable, but I chose read-time
  timezone parameters and documented the trade-off in the README. It is the first thing I would
  add if day-level features (streaks, workouts per day) were in scope.
- **"Wrap the health response in the `data` envelope."** Load balancers and Docker health checks
  expect a flat body, so a healthy response stays `{ "status": "ok", "database": "up" }`. Only
  its 503 uses the error envelope, like every other error.
- **"Use TypeORM."** TypeORM 1.x was a new major version, and every important query here is
  shaped around a specific index (`unnest` bulk insert, one `ORDER BY ... LIMIT 1` per record,
  row-value keyset pagination). I used `pg` with SQL migrations so each query can be read and
  `EXPLAIN`ed directly.

## What the AI was good at

- Producing a working first draft of each module quickly, close to the style I asked for.
- Adversarial review once told to prove each claim: the reviews found the `1e-7` crash, the NUL
  byte 500, the cursor reuse that silently skipped rows, the pool `error` listener that would
  have crashed the process, and the bodyweight sets producing records of 0 kg.
- Writing table-driven tests with exact error paths, and hand-computed fixtures with the
  arithmetic shown.

It was weakest wherever the answer depended on the exact behaviour of a library version
(Nest 12's error wrapping, class-validator's decorator order, ESLint rules versus decorator
metadata). Every one of those was caught by running the code rather than by reading it.
