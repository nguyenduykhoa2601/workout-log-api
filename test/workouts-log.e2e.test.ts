import { afterAll, beforeAll, beforeEach, describe, expect, it } from "bun:test";
import {
  entry,
  type ErrorBody,
  errorFields,
  type HistoryResponse,
  isoDaysFromNow,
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

describe("POST /users/:userId/workouts", () => {
  it("stores a bulk of several exercises in one request", async () => {
    const response = await app.post<LogResponse>(workoutsPath(), {
      entries: [
        entry("2026-03-02", "Bench Press", set(5, 100), set(5, 100), set(3, 105)),
        entry("2026-03-02", "Back Squat", set(5, 140)),
        entry("2026-03-03", "Deadlift", set(1, 200)),
      ],
    });

    expect(response.status).toBe(201);
    expect(response.body.meta).toEqual({ created: 3 });
    expect(response.body.data.map((stored) => stored.exerciseName)).toEqual([
      "Bench Press",
      "Back Squat",
      "Deadlift",
    ]);
    expect(response.body.data[0]).toMatchObject({
      userId: "athlete-1",
      muscleGroups: ["chest", "triceps", "shoulders"],
      date: "2026-03-02T00:00:00.000Z",
    });
    expect(response.body.data[0].sets.map(({ reps, weight }) => [reps, weight])).toEqual([
      [5, 100],
      [5, 100],
      [3, 105],
    ]);

    const history = await app.get<HistoryResponse>(workoutsPath());
    expect(history.body.meta.count).toBe(3);
    expect(new Set(history.body.data.map((stored) => stored.id))).toEqual(
      new Set(response.body.data.map((stored) => stored.id)),
    );
  });

  it("stores a pound set with its kilogram value and keeps the original", async () => {
    const response = await app.post<LogResponse>(workoutsPath(), {
      entries: [entry("2026-03-02", "Bench Press", set(3, 225, "lb"))],
    });

    expect(response.status).toBe(201);
    // 225 lb * 0.45359237 = 102.05828 kg, stored with 4 decimals and shown with 2.
    expect(response.body.data[0].sets[0]).toEqual({
      reps: 3,
      weight: 225,
      unit: "lb",
      weightKg: 102.06,
      logged: { weight: 225, unit: "lb" },
    });

    const { rows } = await app.db.query<{ weight: number; unit: string; weight_kg: number }>(
      "SELECT weight, unit, weight_kg FROM workout_sets",
    );
    expect(rows).toEqual([{ weight: 225, unit: "lb", weight_kg: 102.0583 }]);
  });

  it("applies the canonical catalog name to a messy exercise name", async () => {
    const response = await app.post<LogResponse>(workoutsPath(), {
      entries: [entry("2026-03-02", "  bench   PRESS ", set(5, 100))],
    });

    expect(response.status).toBe(201);
    expect(response.body.data[0].exerciseName).toBe("Bench Press");
    expect(response.body.data[0].muscleGroups).toEqual(["chest", "triceps", "shoulders"]);
  });

  it("keeps an exercise outside the catalog with collapsed whitespace", async () => {
    const response = await app.post<LogResponse>(workoutsPath(), {
      entries: [entry("2026-03-02", "  Zercher   Carry ", set(1, 60))],
    });

    expect(response.status).toBe(201);
    expect(response.body.data[0].exerciseName).toBe("Zercher Carry");
    expect(response.body.data[0].muscleGroups).toEqual([]);
  });

  it("interprets a date-only value in the request timezone", async () => {
    const response = await app.post<LogResponse>(workoutsPath(), {
      timezone: "Asia/Ho_Chi_Minh",
      entries: [entry("2026-03-02", "Bench Press", set(5, 100))],
    });

    expect(response.status).toBe(201);
    expect(response.body.data[0].date).toBe("2026-03-01T17:00:00.000Z");
  });

  describe("all-or-nothing", () => {
    it("stores nothing when one entry of a bulk fails request validation", async () => {
      const response = await app.post<ErrorBody>(workoutsPath(), {
        entries: [
          entry("2026-03-02", "Bench Press", set(5, 100)),
          entry("2026-03-02", "Back Squat", set(5, 140)),
          entry("2026-03-02", "Deadlift", set(5, -1)),
        ],
      });

      expect(response.status).toBe(400);
      expect(errorFields(response.body)).toEqual(["entries[2].sets[0].weight"]);
      const history = await app.get<HistoryResponse>(workoutsPath());
      expect(history.body.data).toEqual([]);
    });

    it("stores nothing when one entry of a bulk fails the date window check", async () => {
      const response = await app.post<ErrorBody>(workoutsPath(), {
        entries: [
          entry("2026-03-02", "Bench Press", set(5, 100)),
          entry(isoDaysFromNow(3), "Back Squat", set(5, 140)),
        ],
      });

      expect(response.status).toBe(400);
      expect(errorFields(response.body)).toEqual(["entries[1].date"]);
      const history = await app.get<HistoryResponse>(workoutsPath());
      expect(history.body.data).toEqual([]);
    });
  });
});
