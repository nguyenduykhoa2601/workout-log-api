import { parseArgs } from "node:util";
import pino from "pino";
import { validateEnv } from "../src/config/configuration";
import { createPool } from "../src/database/pool";
import { exerciseKey } from "../src/exercises/exercise-name";
import { WEIGHT_UNITS } from "../src/units/weight-units";

const logger = pino({ name: "seed" });

const EXERCISES = [
  "Bench Press",
  "Back Squat",
  "Deadlift",
  "Overhead Press",
  "Barbell Row",
  "Pull Up",
  "Romanian Deadlift",
  "Incline Bench Press",
  "Leg Press",
  "Barbell Curl",
  "Hip Thrust",
  "Lat Pulldown",
];

const BATCH_SIZE = 5000;
const SEED_CONCURRENCY = 4;

const { values: args } = parseArgs({
  options: {
    user: { type: "string", default: "athlete-50k" },
    entries: { type: "string", default: "50000" },
    "other-users": { type: "string", default: "20" },
    "other-entries": { type: "string", default: "5000" },
    years: { type: "string", default: "5" },
  },
});

/*
 * Rows are generated inside Postgres with generate_series so that seeding
 * 150k entries takes seconds. Weights trend upward over time so personal
 * records are spread across the history instead of clustering randomly.
 * Keys, unit factors and the kg normalization mirror what the API stores.
 */
const KG_PER_LB = WEIGHT_UNITS.lb.kilogramsPerUnit;

const SEED_SQL = `
  WITH new_entries AS (
    INSERT INTO workout_entries (id, user_id, exercise_name, exercise_key, performed_at)
    SELECT gen_random_uuid(), $1, ($4::text[])[pick], ($5::text[])[pick],
           now() - make_interval(secs => random() * $3::float8 * 365 * 86400)
    FROM generate_series(1, $2::int) AS g
    CROSS JOIN LATERAL (
      SELECT 1 + floor(random() * cardinality($4::text[]))::int AS pick
      WHERE g > 0
    ) picked
    RETURNING id, user_id, exercise_key, performed_at
  ),
  raw_sets AS (
    SELECT e.id, e.user_id, e.exercise_key, e.performed_at, position,
           (3 + floor(random() * 10))::int AS reps,
           CASE WHEN random() < 0.3 THEN 'lb' ELSE 'kg' END AS unit,
           40 + random() * 60
             + 40 * (1 - extract(epoch FROM now() - e.performed_at) / ($3::float8 * 365 * 86400))
             AS target_kg
    FROM new_entries e
    CROSS JOIN LATERAL generate_series(0, 2 + floor(random() * 3)::int) AS position
  ),
  logged_sets AS (
    SELECT *,
           round((target_kg / CASE WHEN unit = 'lb' THEN ${KG_PER_LB} ELSE 1 END)::numeric, 1)
             AS weight
    FROM raw_sets
  ),
  normalized_sets AS (
    SELECT *,
           round(weight * CASE WHEN unit = 'lb' THEN ${KG_PER_LB} ELSE 1 END, 4) AS weight_kg
    FROM logged_sets
  )
  INSERT INTO workout_sets
    (entry_id, position, user_id, exercise_key, performed_at,
     reps, weight, unit, weight_kg, volume_kg, estimated_1rm_kg)
  SELECT id, position, user_id, exercise_key, performed_at, reps, weight, unit, weight_kg,
         round(weight_kg * reps, 4), round(weight_kg * (1 + reps / 30.0), 4)
  FROM normalized_sets
`;

async function seedUser(
  pool: ReturnType<typeof createPool>,
  userId: string,
  total: number,
  years: number,
): Promise<void> {
  for (let done = 0; done < total; done += BATCH_SIZE) {
    const size = Math.min(BATCH_SIZE, total - done);
    await pool.query(SEED_SQL, [userId, size, years, EXERCISES, EXERCISES.map(exerciseKey)]);
  }
}

async function main(): Promise<void> {
  const env = validateEnv(process.env);
  const pool = createPool({
    url: env.DATABASE_URL,
    max: SEED_CONCURRENCY,
    statementTimeoutMs: 0,
    connectionTimeoutMs: 0,
  });
  const started = performance.now();
  const years = Number(args.years);

  try {
    await pool.query("DELETE FROM workout_entries WHERE user_id = $1 OR user_id LIKE 'noise-%'", [
      args.user,
    ]);
    await seedUser(pool, String(args.user), Number(args.entries), years);
    const others = Array.from({ length: Number(args["other-users"]) }, (_, i) => `noise-${i + 1}`);
    for (let i = 0; i < others.length; i += SEED_CONCURRENCY) {
      await Promise.all(
        others
          .slice(i, i + SEED_CONCURRENCY)
          .map((id) => seedUser(pool, id, Number(args["other-entries"]), years)),
      );
    }
    await pool.query("ANALYZE workout_entries");
    await pool.query("ANALYZE workout_sets");

    const [{ entries, sets }] = (
      await pool.query<{ entries: number; sets: number }>(
        `SELECT (SELECT count(*) FROM workout_entries) AS entries,
                (SELECT count(*) FROM workout_sets) AS sets`,
      )
    ).rows;
    logger.info(
      { user: args.user, entries, sets, seconds: Math.round(performance.now() - started) / 1000 },
      "seed complete",
    );
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  logger.error({ err: error }, "seed failed");
  process.exit(1);
});
