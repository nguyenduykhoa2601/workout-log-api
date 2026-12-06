import { describe, expect, it } from "bun:test";
import { exerciseKey } from "./exercise-name";
import { InMemoryExerciseCatalog } from "./in-memory-exercise-catalog";

const catalog = new InMemoryExerciseCatalog({
  exercises: [
    { name: "Bench Press", muscleGroups: ["Chest", "triceps"] },
    { name: "Dip", muscleGroups: ["chest", "triceps", "triceps"] },
    { name: "Back Squat", muscleGroups: ["quadriceps"] },
  ],
});

describe("exerciseKey", () => {
  it("normalizes case and whitespace", () => {
    expect(exerciseKey("  Bench   PRESS ")).toBe("bench press");
  });

  it("treats hyphens and underscores as word separators", () => {
    expect(exerciseKey("Bench-Press")).toBe("bench press");
    expect(exerciseKey("pull_up")).toBe("pull up");
    expect(exerciseKey("Push - Up")).toBe("push up");
  });

  it("folds unicode variants and drops invisible characters", () => {
    expect(exerciseKey("Cafe\u0301 Squat")).toBe(exerciseKey("Caf\u00e9 Squat"));
    expect(exerciseKey("Bench\u200b Press")).toBe("bench press");
    expect(exerciseKey("\uff22ench Press")).toBe("bench press");
  });
});

describe("InMemoryExerciseCatalog", () => {
  it("resolves exercises for a muscle group case-insensitively", () => {
    expect(catalog.exerciseKeysFor("CHEST")).toEqual(["bench press", "dip"]);
    expect(catalog.exerciseKeysFor("hamstrings")).toEqual([]);
  });

  it("resolves muscle groups for an exercise and deduplicates them", () => {
    expect(catalog.muscleGroupsFor("dip")).toEqual(["chest", "triceps"]);
    expect(catalog.muscleGroupsFor("unknown move")).toEqual([]);
  });

  it("lists known muscle groups", () => {
    expect(catalog.muscleGroups()).toEqual(["chest", "quadriceps", "triceps"]);
    expect(catalog.hasMuscleGroup("Quadriceps")).toBe(true);
    expect(catalog.hasMuscleGroup("neck")).toBe(false);
  });

  it("rejects malformed documents", () => {
    expect(() => new InMemoryExerciseCatalog({ exercises: [{ name: "Row" }] })).toThrow(
      /Invalid exercise catalog/,
    );
  });

  it("rejects duplicate exercises after normalization", () => {
    const duplicate = {
      exercises: [
        { name: "Deadlift", muscleGroups: ["back"] },
        { name: " deadlift ", muscleGroups: ["glutes"] },
      ],
    };
    expect(() => new InMemoryExerciseCatalog(duplicate)).toThrow(/Duplicate exercise/);
  });
});
