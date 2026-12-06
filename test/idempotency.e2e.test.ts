import { afterAll, beforeAll, beforeEach, describe, expect, it } from "bun:test";
import {
  entry,
  type ErrorBody,
  type HistoryResponse,
  type LogResponse,
  set,
  workoutsPath,
} from "./helpers/fixtures";
import { startTestApp, type TestApp } from "./helpers/test-app";

let app: TestApp;

beforeAll(async () => {
  app = await startTestApp();
});

afterAll(async () => {
  await app.close();
});

beforeEach(async () => {
  await app.reset();
});

const body = { entries: [entry("2026-03-02", "Bench Press", set(5, 100))] };

describe("concurrent logging", () => {
  it("stores one entry for 10 parallel requests sharing an Idempotency-Key", async () => {
    const responses = await Promise.all(
      Array.from({ length: 10 }, () =>
        app.post<LogResponse>(workoutsPath(), body, { "idempotency-key": "session-42" }),
      ),
    );

    expect(responses.map((response) => response.status)).toEqual(Array(10).fill(201));
    const replayed = responses.filter(
      (response) => response.headers.get("idempotent-replayed") === "true",
    );
    expect(replayed).toHaveLength(9);
    const original = responses.find((response) => !replayed.includes(response));
    for (const response of replayed) expect(response.body).toEqual(original?.body as LogResponse);

    const history = await app.get<HistoryResponse>(workoutsPath());
    expect(history.body.data).toHaveLength(1);
    expect(history.body.data[0].id).toBe(original?.body.data[0].id as string);
  });

  it("rejects a reused Idempotency-Key with a different body", async () => {
    const first = await app.post<LogResponse>(workoutsPath(), body, { "idempotency-key": "k-1" });
    const second = await app.post<ErrorBody>(
      workoutsPath(),
      { entries: [entry("2026-03-02", "Bench Press", set(5, 105))] },
      { "idempotency-key": "k-1" },
    );

    expect(first.status).toBe(201);
    expect(second.status).toBe(422);
    expect(second.body.error.code).toBe("IDEMPOTENCY_KEY_REUSED");
    const history = await app.get<HistoryResponse>(workoutsPath());
    expect(history.body.data.map((stored) => stored.sets[0].weight)).toEqual([100]);
  });

  it("scopes an Idempotency-Key to the user", async () => {
    const mine = await app.post<LogResponse>(workoutsPath(), body, { "idempotency-key": "k-1" });
    const theirs = await app.post<LogResponse>(workoutsPath("athlete-2"), body, {
      "idempotency-key": "k-1",
    });

    expect(mine.status).toBe(201);
    expect(theirs.status).toBe(201);
    expect(theirs.headers.get("idempotent-replayed")).toBeNull();
    expect(theirs.body.data[0].id).not.toBe(mine.body.data[0].id);
  });

  it("stores every parallel request without a key, since two sessions are legitimate", async () => {
    const responses = await Promise.all(
      Array.from({ length: 5 }, () => app.post<LogResponse>(workoutsPath(), body)),
    );

    expect(responses.map((response) => response.status)).toEqual(Array(5).fill(201));
    const history = await app.get<HistoryResponse>(workoutsPath());
    expect(history.body.data).toHaveLength(5);
    expect(new Set(history.body.data.map((stored) => stored.id)).size).toBe(5);
  });
});
