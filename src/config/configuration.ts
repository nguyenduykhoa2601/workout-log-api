import { envSchema } from "./env.schema";

export interface AppConfig {
  env: "development" | "test" | "production";
  port: number;
  logLevel: string;
  database: {
    url: string;
    poolMax: number;
    statementTimeoutMs: number;
  };
  exerciseCatalogPath: string;
  limits: {
    bulkMaxEntries: number;
    bulkMaxSetsPerEntry: number;
    pageSizeDefault: number;
    pageSizeMax: number;
  };
}

interface ValidatedEnv {
  NODE_ENV: AppConfig["env"];
  PORT: number;
  LOG_LEVEL: string;
  DATABASE_URL: string;
  DATABASE_POOL_MAX: number;
  DATABASE_STATEMENT_TIMEOUT_MS: number;
  EXERCISE_CATALOG_PATH: string;
  BULK_MAX_ENTRIES: number;
  BULK_MAX_SETS_PER_ENTRY: number;
  PAGE_SIZE_DEFAULT: number;
  PAGE_SIZE_MAX: number;
}

export function validateEnv(raw: NodeJS.ProcessEnv): ValidatedEnv {
  const { error, value } = envSchema.validate(raw, {
    abortEarly: false,
    allowUnknown: true,
    convert: true,
  });
  if (error) {
    throw new Error(`Invalid environment configuration: ${error.message}`);
  }
  return value as ValidatedEnv;
}

export function configuration(): AppConfig {
  const env = validateEnv(process.env);
  return {
    env: env.NODE_ENV,
    port: env.PORT,
    logLevel: env.LOG_LEVEL,
    database: {
      url: env.DATABASE_URL,
      poolMax: env.DATABASE_POOL_MAX,
      statementTimeoutMs: env.DATABASE_STATEMENT_TIMEOUT_MS,
    },
    exerciseCatalogPath: env.EXERCISE_CATALOG_PATH,
    limits: {
      bulkMaxEntries: env.BULK_MAX_ENTRIES,
      bulkMaxSetsPerEntry: env.BULK_MAX_SETS_PER_ENTRY,
      pageSizeDefault: env.PAGE_SIZE_DEFAULT,
      pageSizeMax: env.PAGE_SIZE_MAX,
    },
  };
}
