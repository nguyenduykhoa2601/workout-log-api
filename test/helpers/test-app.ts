import "reflect-metadata";
import { type AddressInfo } from "node:net";
import { join } from "node:path";
import { type INestApplication } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { Logger } from "nestjs-pino";
import { type Pool } from "pg";
import { migrate } from "../../src/database/migrator";
import { createPool } from "../../src/database/pool";

// Bun loads .env into process.env before any test runs, so these are assigned rather than
// defaulted: the suite must never touch the development database.
const TEST_ENV: Record<string, string> = {
  NODE_ENV: "test",
  LOG_LEVEL: "silent",
  DATABASE_URL: process.env.TEST_DATABASE_URL ?? "postgres://localhost:5432/workout_log_test",
  DATABASE_POOL_MAX: "10",
  DATABASE_STATEMENT_TIMEOUT_MS: "5000",
  EXERCISE_CATALOG_PATH: join(import.meta.dir, "..", "..", "config", "exercise-catalog.json"),
  BULK_MAX_ENTRIES: "100",
  BULK_MAX_SETS_PER_ENTRY: "50",
  PAGE_SIZE_DEFAULT: "20",
  PAGE_SIZE_MAX: "100",
};
Object.assign(process.env, TEST_ENV);

const MIGRATIONS_DIR = join(import.meta.dir, "..", "..", "migrations");

let migrated: Promise<unknown> | undefined;

export interface ApiResponse<T> {
  status: number;
  headers: Headers;
  body: T;
}

export type Query = Record<string, string | number | undefined>;

export interface TestApp {
  baseUrl: string;
  db: Pool;
  get<T>(path: string, query?: Query): Promise<ApiResponse<T>>;
  post<T>(path: string, body: unknown, headers?: Record<string, string>): Promise<ApiResponse<T>>;
  postRaw<T>(path: string, raw: string, headers?: Record<string, string>): Promise<ApiResponse<T>>;
  reset(): Promise<void>;
  close(): Promise<void>;
}

function withQuery(path: string, query?: Query): string {
  if (!query) return path;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined) params.set(key, String(value));
  }
  const search = params.toString();
  return search ? `${path}?${search}` : path;
}

async function toResponse<T>(response: Response): Promise<ApiResponse<T>> {
  const text = await response.text();
  return {
    status: response.status,
    headers: response.headers,
    body: (text ? JSON.parse(text) : undefined) as T,
  };
}

/**
 * Boots the application exactly as src/main.ts does, but on an ephemeral port and against the
 * test database. Migrations run once per process, however many test files start an app.
 */
export async function startTestApp(): Promise<TestApp> {
  const db = createPool({
    url: TEST_ENV.DATABASE_URL,
    max: 2,
    statementTimeoutMs: 10_000,
    applicationName: "workout-log-tests",
  });
  migrated ??= migrate(db, MIGRATIONS_DIR);
  await migrated;

  // Imported lazily so that the configuration module sees TEST_ENV.
  const { AppModule } = await import("../../src/app.module");
  const { configureApp } = await import("../../src/app.setup");
  const app: INestApplication = await NestFactory.create(AppModule, {
    bufferLogs: true,
    bodyParser: false,
  });
  app.useLogger(app.get(Logger));
  configureApp(app);
  await app.listen(0, "127.0.0.1");
  const { port } = app.getHttpServer().address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${port}`;

  const send = async <T>(
    path: string,
    init: RequestInit & { headers?: Record<string, string> },
  ): Promise<ApiResponse<T>> => toResponse<T>(await fetch(`${baseUrl}${path}`, init));

  return {
    baseUrl,
    db,
    get: (path, query) => send(withQuery(path, query), { method: "GET" }),
    post: (path, body, headers = {}) =>
      send(path, {
        method: "POST",
        headers: { "content-type": "application/json", ...headers },
        body: JSON.stringify(body),
      }),
    postRaw: (path, raw, headers = {}) =>
      send(path, {
        method: "POST",
        headers: { "content-type": "application/json", ...headers },
        body: raw,
      }),
    reset: async () => {
      await db.query("TRUNCATE workout_sets, workout_entries, idempotency_keys");
    },
    close: async () => {
      await app.close();
      await db.end();
    },
  };
}
