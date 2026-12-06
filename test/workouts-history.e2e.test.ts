import { afterAll, beforeAll, beforeEach, describe, expect, it } from "bun:test";
import {
  entry,
  type EntryInput,
  type EntryView,
  type ErrorBody,
  errorFields,
  type HistoryResponse,
  type LogResponse,
  OTHER_USER,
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

const names = (body: HistoryResponse): string[] => body.data.map((stored) => stored.exerciseName);

describe("GET /users/:userId/workouts", () => {
  describe("unit conversion", () => {
    beforeEach(async () => {
      await log([
        entry("2026-03-02", "Bench Press", set(3, 225, "lb")),
        entry("2026-03-01", "Back Squat", set(5, 100, "kg")),
      ]);
    });

    it("returns a pound set unchanged when lb is requested", async () => {
      const { body } = await app.get<HistoryResponse>(workoutsPath(), { unit: "lb" });

      expect(body.meta.unit).toBe("lb");
      expect(body.data[0].sets[0]).toMatchObject({ weight: 225, unit: "lb" });
    });

    it("converts a pound set to kilograms", async () => {
      const { body } = await app.get<HistoryResponse>(workoutsPath(), { unit: "kg" });

      expect(body.data[0].sets[0]).toEqual({
        reps: 3,
        weight: 102.06,
        unit: "kg",
        weightKg: 102.06,
        logged: { weight: 225, unit: "lb" },
      });
    });

    it("converts a kilogram set to pounds", async () => {
      const { body } = await app.get<HistoryResponse>(workoutsPath(), { unit: "LB" });

      // 100 kg / 0.45359237 = 220.462 lb
      expect(body.data[1].sets[0]).toEqual({
        reps: 5,
        weight: 220.46,
        unit: "lb",
        weightKg: 100,
        logged: { weight: 100, unit: "kg" },
      });
    });

    it("keeps each set in its logged unit when no unit is requested", async () => {
      const { body } = await app.get<HistoryResponse>(workoutsPath());

      expect(body.meta.unit).toBeNull();
      expect(body.data.map((stored) => stored.sets[0].unit)).toEqual(["lb", "kg"]);
    });
  });

  describe("exercise filter", () => {
    beforeEach(async () => {
      await log([
        entry("2026-03-01", "Bench Press", set(5, 100)),
        entry("2026-03-02", "Incline Bench Press", set(5, 80)),
        entry("2026-03-03", "Back Squat", set(5, 140)),
        entry("2026-03-04", "50% Row", set(8, 60)),
        entry("2026-03-05", "Barbell Row", set(8, 70)),
      ]);
    });

    it("matches part of the name case-insensitively", async () => {
      const { body } = await app.get<HistoryResponse>(workoutsPath(), { exercise: " BENCH " });

      expect(names(body)).toEqual(["Incline Bench Press", "Bench Press"]);
    });

    it("treats a percent sign as a literal character", async () => {
      const { body } = await app.get<HistoryResponse>(workoutsPath(), { exercise: "% Row" });

      expect(names(body)).toEqual(["50% Row"]);
    });

    it("rejects a search term without letters or digits instead of matching everything", async () => {
      const { status, body } = await app.get<ErrorBody>(workoutsPath(), { exercise: "_" });

      expect(status).toBe(400);
      expect(errorFields(body)).toEqual(["exercise"]);
    });

    it("matches spelling variants of the same exercise", async () => {
      await log([entry("2026-03-04", "Bench-Press", set(5, 100))]);

      const { body } = await app.get<HistoryResponse>(workoutsPath(), { exercise: "bench press" });

      expect(body.data.map((item) => item.exerciseName)).toContain("Bench Press");
    });
  });

  describe("muscle group filter", () => {
    beforeEach(async () => {
      await log([
        entry("2026-03-01", "Bench Press", set(5, 100)),
        entry("2026-03-02", "Push Up", set(20, 0)),
        entry("2026-03-03", "Back Squat", set(5, 140)),
      ]);
    });

    it("returns only exercises that train the muscle group", async () => {
      const { body } = await app.get<HistoryResponse>(workoutsPath(), { muscleGroup: "Chest" });

      expect(names(body)).toEqual(["Push Up", "Bench Press"]);
    });

    it("rejects an unknown muscle group", async () => {
      const { status, body } = await app.get<ErrorBody>(workoutsPath(), { muscleGroup: "wings" });

      expect(status).toBe(400);
      expect(body.error.code).toBe("UNKNOWN_MUSCLE_GROUP");
      expect(errorFields(body)).toEqual(["muscleGroup"]);
    });
  });

  describe("date range", () => {
    beforeEach(async () => {
      await log([
        entry("2026-03-09T16:59:59Z", "Bench Press", set(1, 1)),
        entry("2026-03-09T17:00:00Z", "Bench Press", set(1, 2)),
        entry("2026-03-12T16:59:00Z", "Bench Press", set(1, 3)),
        entry("2026-03-12T17:00:00Z", "Bench Press", set(1, 4)),
      ]);
    });

    const weights = (body: HistoryResponse): number[] =>
      body.data.map((stored) => stored.sets[0].weight);

    it("applies whole local days in a non-UTC timezone, inclusive of the end date", async () => {
      // Asia/Ho_Chi_Minh is UTC+7, so 2026-03-10..2026-03-12 local is
      // [2026-03-09T17:00Z, 2026-03-12T17:00Z).
      const { body } = await app.get<HistoryResponse>(workoutsPath(), {
        from: "2026-03-10",
        to: "2026-03-12",
        timezone: "Asia/Ho_Chi_Minh",
      });

      expect(weights(body)).toEqual([3, 2]);
    });

    it("uses UTC days without a timezone", async () => {
      const { body } = await app.get<HistoryResponse>(workoutsPath(), {
        from: "2026-03-10",
        to: "2026-03-12",
      });

      expect(weights(body)).toEqual([4, 3]);
    });

    it("returns an empty page with a message when nothing matches", async () => {
      const { status, body } = await app.get<HistoryResponse>(workoutsPath(), {
        from: "2025-01-01",
        to: "2025-01-31",
      });

      expect(status).toBe(200);
      expect(body).toEqual({
        data: [],
        meta: {
          count: 0,
          nextCursor: null,
          hasMore: false,
          unit: null,
          message: "No workouts found for the given filters",
        },
      });
    });

    it("rejects from after to", async () => {
      const { status, body } = await app.get<ErrorBody>(workoutsPath(), {
        from: "2026-03-12",
        to: "2026-03-10",
      });

      expect(status).toBe(400);
      expect(body.error.code).toBe("VALIDATION_FAILED");
      expect(errorFields(body)).toEqual(["from"]);
    });
  });

  describe("cursor pagination", () => {
    it("visits every entry exactly once, newest first, across ties on one timestamp", async () => {
      // Groups of 7 entries share a timestamp so that page boundaries (after 10 and 20)
      // fall inside a group and the id tie-breaker decides the order.
      const days = ["2026-03-01", "2026-03-02", "2026-03-03", "2026-03-04"];
      const sizes = [7, 7, 7, 4];
      const logged = await log(
        days.flatMap((day, group) =>
          Array.from({ length: sizes[group] }, (_, index) =>
            entry(`${day}T10:00:00Z`, "Bench Press", set(1, group * 10 + index)),
          ),
        ),
      );
      expect(logged).toHaveLength(25);
      const expected = [...logged]
        .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id))
        .map((stored) => stored.id);

      const visited: string[] = [];
      const pages: HistoryResponse["meta"][] = [];
      let cursor: string | undefined;
      do {
        const { status, body } = await app.get<HistoryResponse>(workoutsPath(), {
          limit: 10,
          cursor,
        });
        expect(status).toBe(200);
        visited.push(...body.data.map((stored) => stored.id));
        pages.push(body.meta);
        cursor = body.meta.nextCursor ?? undefined;
      } while (cursor && pages.length < 10);

      expect(pages.map((meta) => [meta.count, meta.hasMore])).toEqual([
        [10, true],
        [10, true],
        [5, false],
      ]);
      expect(new Set(visited).size).toBe(25);
      expect(visited).toEqual(expected);
    });

    it("reports no next page when the last page is exactly full", async () => {
      await log(Array.from({ length: 10 }, () => entry("2026-03-01", "Bench Press", set(1, 1))));

      const { body } = await app.get<HistoryResponse>(workoutsPath(), { limit: 10 });

      expect(body.meta).toMatchObject({ count: 10, hasMore: false, nextCursor: null });
    });

    it.each([
      ["garbage", "not-a-cursor!"],
      ["valid base64 of the wrong shape", Buffer.from('{"t":"x","id":"y"}').toString("base64url")],
    ])("rejects a %s cursor", async (_label, cursor) => {
      const { status, body } = await app.get<ErrorBody>(workoutsPath(), { cursor });

      expect(status).toBe(400);
      expect(body.error.code).toBe("INVALID_CURSOR");
      expect(errorFields(body)).toEqual(["cursor"]);
    });
  });

  it("never returns another user's entries", async () => {
    await log([entry("2026-03-01", "Bench Press", set(5, 100))], OTHER_USER);

    const { body } = await app.get<HistoryResponse>(workoutsPath());

    expect(body.data).toEqual([]);
  });
});

describe("GET /users/:userId/workouts/:entryId", () => {
  it("returns the entry, converted when a unit is requested", async () => {
    const [stored] = await log([entry("2026-03-01", "Bench Press", set(5, 100))]);

    const { status, body } = await app.get<{ data: EntryView }>(`${workoutsPath()}/${stored.id}`, {
      unit: "lb",
    });

    expect(status).toBe(200);
    expect(body.data).toMatchObject({ id: stored.id, exerciseName: "Bench Press" });
    expect(body.data.sets[0]).toMatchObject({ weight: 220.46, unit: "lb" });
  });

  it("returns 404 for an unknown id", async () => {
    const { status, body } = await app.get<ErrorBody>(
      `${workoutsPath()}/0190a2b4-0000-7000-8000-000000000000`,
    );

    expect(status).toBe(404);
    expect(body.error.code).toBe("NOT_FOUND");
  });

  it("returns 404 for another user's entry", async () => {
    const [theirs] = await log([entry("2026-03-01", "Bench Press", set(5, 100))], OTHER_USER);

    const { status, body } = await app.get<ErrorBody>(`${workoutsPath()}/${theirs.id}`);

    expect(status).toBe(404);
    expect(body.error.code).toBe("NOT_FOUND");
  });

  it("rejects an id that is not a UUID", async () => {
    const { status, body } = await app.get<ErrorBody>(`${workoutsPath()}/42`);

    expect(status).toBe(400);
    expect(body.error.code).toBe("VALIDATION_FAILED");
    expect(errorFields(body)).toEqual(["entryId"]);
  });
});
