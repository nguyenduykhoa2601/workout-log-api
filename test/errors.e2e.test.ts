import { afterAll, beforeAll, beforeEach, describe, expect, it } from "bun:test";
import {
  entry,
  type ErrorBody,
  errorFields,
  type HistoryResponse,
  isoDaysFromNow,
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

type Body = { timezone?: unknown; entries?: Record<string, unknown>[] } & Record<string, unknown>;

// The second entry is the one each case breaks, so paths prove the index is reported.
function validBody(): Body {
  return {
    entries: [
      entry("2026-03-02", "Bench Press", set(5, 100)),
      entry("2026-03-02", "Back Squat", set(5, 140)),
    ] as unknown as Record<string, unknown>[],
  };
}

function withSecondEntry(change: (target: Record<string, unknown>) => void): Body {
  const body = validBody();
  change((body.entries as Record<string, unknown>[])[1]);
  return body;
}

function withSecondSet(change: (target: Record<string, unknown>) => void): Body {
  return withSecondEntry((target) => change((target.sets as Record<string, unknown>[])[0]));
}

describe("POST /users/:userId/workouts validation", () => {
  const cases: [string, Body, string][] = [
    ["a null date", withSecondEntry((e) => (e.date = null)), "entries[1].date"],
    ["a malformed date", withSecondEntry((e) => (e.date = "03/02/2026")), "entries[1].date"],
    ["an impossible date", withSecondEntry((e) => (e.date = "2026-02-30")), "entries[1].date"],
    [
      "a date more than a day in the future",
      withSecondEntry((e) => (e.date = isoDaysFromNow(2))),
      "entries[1].date",
    ],
    ["a negative weight", withSecondSet((s) => (s.weight = -5)), "entries[1].sets[0].weight"],
    [
      "a weight sent as a string",
      withSecondSet((s) => (s.weight = "10")),
      "entries[1].sets[0].weight",
    ],
    [
      "a weight finer than a gram",
      withSecondSet((s) => (s.weight = 0.0000001)),
      "entries[1].sets[0].weight",
    ],
    [
      "a weight with a tiny excess beyond three decimals",
      withSecondSet((s) => (s.weight = 10.0000000001)),
      "entries[1].sets[0].weight",
    ],
    ["negative reps", withSecondSet((s) => (s.reps = -1)), "entries[1].sets[0].reps"],
    ["fractional reps", withSecondSet((s) => (s.reps = 2.5)), "entries[1].sets[0].reps"],
    ["an unknown unit", withSecondSet((s) => (s.unit = "stone")), "entries[1].sets[0].unit"],
    ["empty sets", withSecondEntry((e) => (e.sets = [])), "entries[1].sets"],
    [
      "a blank exercise name",
      withSecondEntry((e) => (e.exerciseName = "   ")),
      "entries[1].exerciseName",
    ],
    ["missing entries", {}, "entries"],
    ["empty entries", { entries: [] }, "entries"],
    ["an unknown top-level property", { ...validBody(), notes: "felt good" }, "notes"],
    ["an unknown set property", withSecondSet((s) => (s.rpe = 8)), "entries[1].sets[0].rpe"],
    ["an invalid timezone", { ...validBody(), timezone: "Mars/Olympus_Mons" }, "timezone"],
  ];

  it.each(cases)("rejects %s", async (_label, body, field) => {
    const { status, body: error } = await app.post<ErrorBody>(workoutsPath(), body);

    expect(status).toBe(400);
    expect(error.error.code).toBe("VALIDATION_FAILED");
    expect(errorFields(error)).toEqual([field]);

    const history = await app.get<HistoryResponse>(workoutsPath());
    expect(history.body.data).toEqual([]);
  });

  it("accepts a date up to a day ahead to allow for clock skew", async () => {
    const { status } = await app.post(workoutsPath(), {
      entries: [entry(isoDaysFromNow(0.5), "Bench Press", set(5, 100))],
    });

    expect(status).toBe(201);
  });

  it("rejects a malformed userId", async () => {
    const { status, body } = await app.post<ErrorBody>(workoutsPath("not.valid"), validBody());

    expect(status).toBe(400);
    expect(body.error.code).toBe("VALIDATION_FAILED");
    expect(errorFields(body)).toEqual(["userId"]);
  });

  it("rejects malformed JSON", async () => {
    const { status, body } = await app.postRaw<ErrorBody>(workoutsPath(), '{"entries": [');

    expect(status).toBe(400);
    expect(body.error.code).toBe("MALFORMED_JSON");
    expect(body.error.details).toBeUndefined();
  });

  it("rejects an Idempotency-Key with characters outside visible ASCII", async () => {
    const { status, body } = await app.post<ErrorBody>(workoutsPath(), validBody(), {
      "idempotency-key": "has space",
    });

    expect(status).toBe(400);
    expect(errorFields(body)).toEqual(["Idempotency-Key"]);
  });

  it("rejects an Idempotency-Key sent more than once", async () => {
    const headers = new Headers({ "content-type": "application/json" });
    headers.append("idempotency-key", "first");
    headers.append("idempotency-key", "second");
    const response = await fetch(`${app.baseUrl}${workoutsPath()}`, {
      method: "POST",
      headers,
      body: JSON.stringify(validBody()),
    });

    expect(response.status).toBe(400);
    expect(errorFields((await response.json()) as ErrorBody)).toEqual(["Idempotency-Key"]);
  });

  it("accepts 1900-01-01 in a timezone ahead of UTC", async () => {
    const { status } = await app.post(workoutsPath(), {
      timezone: "Asia/Tokyo",
      entries: [{ date: "1900-01-01", exerciseName: "Deadlift", sets: [set(1, 100)] }],
    });

    expect(status).toBe(201);
  });
});

describe("query validation", () => {
  it.each(["1e2", "1.0", "0x10", ""])("rejects limit=%p", async (limit) => {
    const { status, body } = await app.get<ErrorBody>(workoutsPath(), { limit });

    expect(status).toBe(400);
    expect(errorFields(body)).toEqual(["limit"]);
  });

  it("rejects unknown query parameters on the exercises endpoint", async () => {
    const { status, body } = await app.get<ErrorBody>("/api/v1/exercises", { foo: "1" });

    expect(status).toBe(400);
    expect(errorFields(body)).toEqual(["foo"]);
  });
});

describe("error envelope", () => {
  it("carries a request id that matches the response header", async () => {
    const response = await app.post<ErrorBody>(workoutsPath(), {});

    expect(response.body.error.requestId).toBeString();
    expect(response.body.error.requestId).toBe(response.headers.get("x-request-id") as string);
  });

  it("echoes a well-formed request id supplied by the client", async () => {
    const response = await app.post<ErrorBody>(workoutsPath(), {}, { "x-request-id": "trace-123" });

    expect(response.body.error.requestId).toBe("trace-123");
  });

  it.each(["/api/v1/nope", "/nope", "/health/extra"])(
    "returns a JSON NOT_FOUND for the unknown route %s",
    async (path) => {
      const response = await fetch(`${app.baseUrl}${path}`);
      const body = (await response.json()) as ErrorBody;

      expect(response.status).toBe(404);
      expect(response.headers.get("content-type")).toContain("application/json");
      expect(body.error.code).toBe("NOT_FOUND");
      expect(body.error.requestId).toBeString();
    },
  );

  it("rejects a body that is not JSON with 415", async () => {
    const { status, body } = await app.postRaw<ErrorBody>(workoutsPath(), "entries=1", {
      "content-type": "application/x-www-form-urlencoded",
    });

    expect(status).toBe(415);
    expect(body.error.code).toBe("UNSUPPORTED_MEDIA_TYPE");
  });
});

describe("GET /exercises", () => {
  it("lists the catalog filtered by muscle group", async () => {
    const { status, body } = await app.get<{ data: { name: string; muscleGroups: string[] }[] }>(
      "/api/v1/exercises",
      {
        muscleGroup: "calves",
      },
    );

    expect(status).toBe(200);
    expect(body.data).toEqual([{ name: "Calf Raise", muscleGroups: ["calves"] }]);
  });

  it("rejects an unknown muscle group", async () => {
    const { status, body } = await app.get<ErrorBody>("/api/v1/exercises", {
      muscleGroup: "wings",
    });

    expect(status).toBe(400);
    expect(body.error.code).toBe("UNKNOWN_MUSCLE_GROUP");
  });
});

describe("GET /health", () => {
  it("reports the database as up", async () => {
    const { status, body } = await app.get("/health");

    expect(status).toBe(200);
    expect(body).toEqual({ status: "ok", database: "up" });
  });
});
