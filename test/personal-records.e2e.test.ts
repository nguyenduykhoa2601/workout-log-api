import { afterAll, beforeAll, beforeEach, describe, expect, it } from "bun:test";
import {
  type ComparisonResponse,
  entry,
  type EntryInput,
  type EntryView,
  type ErrorBody,
  errorFields,
  type LogResponse,
  OTHER_USER,
  recordsPath,
  type RecordsResponse,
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

async function log(entries: EntryInput[], userId?: string): Promise<EntryView[]> {
  const response = await app.post<LogResponse>(workoutsPath(userId), { entries });
  expect(response.status).toBe(201);
  return response.body.data;
}

/*
 * Hand-computed bench press history, in kg (Epley 1RM = weight * (1 + reps / 30)):
 *   2026-03-15  100 x 5                 volume 500, 1RM 116.67
 *   2026-04-01  100 x 5                 volume 500, 1RM 116.67
 *               110 x 2                 volume 220, 1RM 117.33  <- best 1RM
 *                80 x 12                volume 960, 1RM 112     <- best volume
 *   2026-04-08  225 lb x 3 = 102.0583   volume 306.17, 1RM 112.26
 *               250 lb x 1 = 113.3981   volume 113.40, 1RM 117.18  <- heaviest
 */
async function logBenchHistory(): Promise<{
  march: EntryView;
  april1: EntryView;
  april8: EntryView;
}> {
  const [march, april1, april8] = await log([
    entry("2026-03-15", "Bench Press", set(5, 100)),
    entry("2026-04-01", "Bench Press", set(5, 100), set(2, 110), set(12, 80)),
    entry("2026-04-08", "Bench Press", set(3, 225, "lb"), set(1, 250, "lb")),
  ]);
  return { march, april1, april8 };
}

describe("GET /users/:userId/personal-records", () => {
  it("finds the heaviest, highest-volume and best estimated 1RM sets across kg and lb", async () => {
    const { april1, april8 } = await logBenchHistory();

    const { status, body } = await app.get<RecordsResponse>(recordsPath(), {
      exercise: "bench press",
    });

    expect(status).toBe(200);
    expect(body).toEqual({
      data: {
        exerciseName: "Bench Press",
        unit: "kg",
        range: null,
        records: {
          heaviestSet: {
            value: 113.4,
            weight: 113.4,
            reps: 1,
            unit: "kg",
            date: "2026-04-08T00:00:00.000Z",
            entryId: april8.id,
          },
          highestVolumeSet: {
            value: 960,
            weight: 80,
            reps: 12,
            unit: "kg",
            date: "2026-04-01T00:00:00.000Z",
            entryId: april1.id,
          },
          bestEstimatedOneRepMax: {
            value: 117.33,
            weight: 110,
            reps: 2,
            unit: "kg",
            date: "2026-04-01T00:00:00.000Z",
            entryId: april1.id,
          },
        },
      },
      meta: {},
    });
  });

  it("presents records in pounds, keeping pound sets exactly as logged", async () => {
    await logBenchHistory();

    const { body } = await app.get<RecordsResponse>(recordsPath(), {
      exercise: "Bench Press",
      unit: "lb",
    });

    expect(body.data.unit).toBe("lb");
    const { heaviestSet, highestVolumeSet, bestEstimatedOneRepMax } = body.data.records;
    expect(heaviestSet).toMatchObject({ value: 250, weight: 250, unit: "lb" });
    // 960 kg / 0.45359237 = 2116.44 lb; 80 kg = 176.37 lb
    expect(highestVolumeSet).toMatchObject({ value: 2116.44, weight: 176.37, unit: "lb" });
    // 117.3333 kg = 258.68 lb; 110 kg = 242.51 lb
    expect(bestEstimatedOneRepMax).toMatchObject({ value: 258.68, weight: 242.51, unit: "lb" });
  });

  it("limits records to a date range", async () => {
    await logBenchHistory();

    const { body } = await app.get<RecordsResponse>(recordsPath(), {
      exercise: "Bench Press",
      from: "2026-04-02",
      to: "2026-04-30",
    });

    expect(body.data.range).toEqual({
      from: "2026-04-02T00:00:00.000Z",
      to: "2026-05-01T00:00:00.000Z",
    });
    const { heaviestSet, highestVolumeSet, bestEstimatedOneRepMax } = body.data.records;
    expect(heaviestSet).toMatchObject({ value: 113.4, reps: 1 });
    expect(highestVolumeSet).toMatchObject({ value: 306.17, weight: 102.06, reps: 3 });
    expect(bestEstimatedOneRepMax).toMatchObject({ value: 117.18, reps: 1 });
  });

  it("resolves a tie to the earliest date", async () => {
    const [later, earlier] = await log([
      entry("2026-05-10", "Bench Press", set(5, 100)),
      entry("2026-05-03", "Bench Press", set(5, 100)),
    ]);

    const { body } = await app.get<RecordsResponse>(recordsPath(), { exercise: "Bench Press" });

    const winners = Object.values(body.data.records).map((record) => record?.entryId);
    expect(winners).toEqual([earlier.id, earlier.id, earlier.id]);
    expect(winners).not.toContain(later.id);
  });

  it("ignores another user's heavier sets", async () => {
    await log([entry("2026-04-01", "Bench Press", set(5, 100))]);
    await log([entry("2026-04-01", "Bench Press", set(5, 200), set(20, 150))], OTHER_USER);

    const { body } = await app.get<RecordsResponse>(recordsPath(), { exercise: "Bench Press" });

    expect(body.data.records.heaviestSet?.value).toBe(100);
    expect(body.data.records.highestVolumeSet?.value).toBe(500);
    expect(body.data.records.bestEstimatedOneRepMax?.value).toBe(116.67);
  });

  it("returns null records and a message for an exercise with no data", async () => {
    await logBenchHistory();

    const { status, body } = await app.get<RecordsResponse>(recordsPath(), {
      exercise: "deadlift",
    });

    expect(status).toBe(200);
    expect(body.data.exerciseName).toBe("Deadlift");
    expect(body.data.records).toEqual({
      heaviestSet: null,
      highestVolumeSet: null,
      bestEstimatedOneRepMax: null,
    });
    expect(body.meta.message).toBe("No weighted sets logged for Deadlift yet");
  });

  it("ignores unloaded bodyweight sets for weight-based records", async () => {
    await log([
      entry("2026-11-01", "Pull Up", set(5, 0)),
      entry("2026-11-08", "Pull Up", set(15, 0), set(6, 10)),
    ]);

    const { body } = await app.get<RecordsResponse>(recordsPath(), { exercise: "Pull Up" });

    expect(body.data.records.heaviestSet).toMatchObject({ weight: 10, reps: 6 });
    expect(body.data.records.highestVolumeSet?.value).toBe(60);
  });

  it("returns no records when every set is unloaded", async () => {
    await log([entry("2026-11-01", "Pull Up", set(12, 0))]);

    const { body } = await app.get<RecordsResponse>(recordsPath(), { exercise: "Pull Up" });

    expect(body.data.records.heaviestSet).toBeNull();
    expect(body.meta.message).toBe("No weighted sets logged for Pull Up yet");
  });

  it("breaks equal volume ties the same way regardless of set order", async () => {
    await log([entry("2026-11-01", "Bench Press", set(10, 50), set(5, 100))]);
    await log([entry("2026-11-01", "Bench Press", set(5, 100), set(10, 50))], OTHER_USER);

    const first = await app.get<RecordsResponse>(recordsPath(), { exercise: "Bench Press" });
    const second = await app.get<RecordsResponse>(recordsPath(OTHER_USER), {
      exercise: "Bench Press",
    });

    expect(first.body.data.records.highestVolumeSet).toMatchObject({ weight: 100, reps: 5 });
    expect(second.body.data.records.highestVolumeSet).toMatchObject({ weight: 100, reps: 5 });
  });

  it("says the range is empty when a ranged query finds nothing", async () => {
    await logBenchHistory();

    const { body } = await app.get<RecordsResponse>(recordsPath(), {
      exercise: "Bench Press",
      from: "2025-01-01",
      to: "2025-01-31",
    });

    expect(body.data.records.heaviestSet).toBeNull();
    expect(body.meta.message).toBe("No weighted sets logged for Bench Press in this range");
  });

  it("requires an exercise", async () => {
    const { status, body } = await app.get<ErrorBody>(recordsPath());

    expect(status).toBe(400);
    expect(errorFields(body)).toEqual(["exercise"]);
  });
});

describe("GET /users/:userId/personal-records/compare", () => {
  const comparePath = () => `${recordsPath()}/compare`;

  it("compares a month with the previous month around a fixed anchor", async () => {
    await logBenchHistory();

    const { status, body } = await app.get<ComparisonResponse>(comparePath(), {
      exercise: "Bench Press",
      period: "month",
      anchor: "2026-04-15",
    });

    expect(status).toBe(200);
    expect(body.data.current.range).toEqual({
      from: "2026-04-01T00:00:00.000Z",
      to: "2026-05-01T00:00:00.000Z",
    });
    expect(body.data.previous.range).toEqual({
      from: "2026-03-01T00:00:00.000Z",
      to: "2026-04-01T00:00:00.000Z",
    });
    expect(body.data.changes).toEqual({
      heaviestSet: {
        current: 113.4,
        previous: 100,
        difference: 13.4,
        percentChange: 13.4,
        improved: true,
      },
      highestVolumeSet: {
        current: 960,
        previous: 500,
        difference: 460,
        percentChange: 92,
        improved: true,
      },
      // 117.3333 - 116.6667 = 0.6667, computed before rounding; 0.6667 / 116.6667 = 0.57%
      bestEstimatedOneRepMax: {
        current: 117.33,
        previous: 116.67,
        difference: 0.67,
        percentChange: 0.57,
        improved: true,
      },
    });
    expect(body.meta).toEqual({});
  });

  it("compares explicit ranges, inclusive of their end dates", async () => {
    await logBenchHistory();

    const { status, body } = await app.get<ComparisonResponse>(comparePath(), {
      exercise: "Bench Press",
      currentFrom: "2026-04-01",
      currentTo: "2026-04-07",
      previousFrom: "2026-03-01",
      previousTo: "2026-03-15",
    });

    expect(status).toBe(200);
    expect(body.data.current.range).toEqual({
      from: "2026-04-01T00:00:00.000Z",
      to: "2026-04-08T00:00:00.000Z",
    });
    expect(body.data.changes.heaviestSet).toEqual({
      current: 110,
      previous: 100,
      difference: 10,
      percentChange: 10,
      improved: true,
    });
  });

  it("rejects mixing a period with explicit range fields", async () => {
    const { status, body } = await app.get<ErrorBody>(comparePath(), {
      exercise: "Bench Press",
      period: "month",
      currentFrom: "2026-04-01",
    });

    expect(status).toBe(400);
    expect(body.error.code).toBe("VALIDATION_FAILED");
    expect(errorFields(body)).toEqual(["period", "currentTo", "previousFrom", "previousTo"]);
  });

  it("rejects an unknown period", async () => {
    const { status, body } = await app.get<ErrorBody>(comparePath(), {
      exercise: "Bench Press",
      period: "fortnight",
    });

    expect(status).toBe(400);
    expect(errorFields(body)).toEqual(["period"]);
  });

  it("returns null changes when a period has no data", async () => {
    await logBenchHistory();

    const { status, body } = await app.get<ComparisonResponse>(comparePath(), {
      exercise: "Bench Press",
      period: "month",
      anchor: "2025-06-15",
    });

    expect(status).toBe(200);
    for (const change of Object.values(body.data.changes)) {
      expect(change).toEqual({
        current: null,
        previous: null,
        difference: null,
        percentChange: null,
        improved: null,
      });
    }
    expect(body.meta.message).toBe("No weighted sets logged for Bench Press in this range");
  });

  it("reports the current value with a null change when only the previous period is empty", async () => {
    await logBenchHistory();

    const { body } = await app.get<ComparisonResponse>(comparePath(), {
      exercise: "Bench Press",
      period: "month",
      anchor: "2026-03-20",
    });

    expect(body.data.changes.heaviestSet).toEqual({
      current: 100,
      previous: null,
      difference: null,
      percentChange: null,
      improved: null,
    });
    expect(body.meta).toEqual({});
  });
});
