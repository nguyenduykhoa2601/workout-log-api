import Joi from "joi";

export const envSchema = Joi.object({
  NODE_ENV: Joi.string().valid("development", "test", "production").default("development"),
  PORT: Joi.number().port().default(3000),
  LOG_LEVEL: Joi.string()
    .valid("fatal", "error", "warn", "info", "debug", "trace", "silent")
    .default("info"),
  DATABASE_URL: Joi.string()
    .uri({ scheme: ["postgres", "postgresql"] })
    .required(),
  DATABASE_POOL_MAX: Joi.number().integer().min(1).default(10),
  DATABASE_STATEMENT_TIMEOUT_MS: Joi.number().integer().min(100).default(5000),
  EXERCISE_CATALOG_PATH: Joi.string().default("config/exercise-catalog.json"),
  BULK_MAX_ENTRIES: Joi.number().integer().min(1).default(100),
  BULK_MAX_SETS_PER_ENTRY: Joi.number().integer().min(1).default(50),
  PAGE_SIZE_DEFAULT: Joi.number().integer().min(1).default(20),
  PAGE_SIZE_MAX: Joi.number().integer().min(1).default(100),
});
