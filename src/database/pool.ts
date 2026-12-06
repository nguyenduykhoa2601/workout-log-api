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
  connectionTimeoutMs?: number;
  applicationName?: string;
  onError?: (error: Error) => void;
}

export function createPool(options: PoolOptions): Pool {
  const config: PoolConfig = {
    connectionString: options.url,
    max: options.max,
    statement_timeout: options.statementTimeoutMs,
    idle_in_transaction_session_timeout: options.statementTimeoutMs * 2,
    connectionTimeoutMillis: options.connectionTimeoutMs ?? 5000,
    application_name: options.applicationName ?? "workout-log-api",
    types: typeParsers,
  };
  const pool = new Pool(config);
  pool.on("error", options.onError ?? (() => undefined));
  return pool;
}
