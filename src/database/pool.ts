import { Pool, types, type PoolConfig } from "pg";

const NUMERIC_OID = 1700;
const INT8_OID = 20;

const typeParsers = {
  getTypeParser: ((oid: number, format?: "text" | "binary") => {
    if (oid === NUMERIC_OID || oid === INT8_OID) return (value: string) => Number(value);
    return types.getTypeParser(oid, format);
  }) as typeof types.getTypeParser,
};

export interface PoolOptions {
  url: string;
  max: number;
  statementTimeoutMs: number;
  applicationName?: string;
}

export function createPool(options: PoolOptions): Pool {
  const config: PoolConfig = {
    connectionString: options.url,
    max: options.max,
    statement_timeout: options.statementTimeoutMs,
    application_name: options.applicationName ?? "workout-log-api",
    types: typeParsers,
  };
  return new Pool(config);
}
