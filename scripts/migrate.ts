import { join } from "node:path";
import pino from "pino";
import { validateEnv } from "../src/config/configuration";
import { migrate } from "../src/database/migrator";
import { createPool } from "../src/database/pool";

const logger = pino({ name: "migrate" });

async function main(): Promise<void> {
  const env = validateEnv(process.env);
  const pool = createPool({
    url: env.DATABASE_URL,
    max: 1,
    statementTimeoutMs: 0,
    applicationName: "workout-log-migrate",
  });
  try {
    const { applied } = await migrate(pool, join(import.meta.dir, "..", "migrations"));
    logger.info({ applied }, applied.length ? "migrations applied" : "schema is up to date");
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  logger.error({ err: error }, "migration failed");
  process.exit(1);
});
