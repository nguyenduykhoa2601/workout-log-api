import { Inject, Injectable } from "@nestjs/common";
import { EXERCISE_CATALOG, type ExerciseCatalog } from "../exercises/exercise-catalog";
import { roundTo, WeightUnitConverter } from "../units/weight-unit.converter";
import { type WeightUnit } from "../units/weight-units";
import { type StoredEntry } from "./workout.types";

export interface SetView {
  reps: number;
  weight: number;
  unit: WeightUnit;
  weightKg: number;
  logged: { weight: number; unit: WeightUnit };
}

export interface EntryView {
  id: string;
  userId: string;
  exerciseName: string;
  muscleGroups: string[];
  date: string;
  sets: SetView[];
  createdAt: string;
}

@Injectable()
export class WorkoutPresenter {
  constructor(
    private readonly converter: WeightUnitConverter,
    @Inject(EXERCISE_CATALOG) private readonly catalog: ExerciseCatalog,
  ) {}

  entry(entry: StoredEntry, unit?: WeightUnit): EntryView {
    return {
      id: entry.id,
      userId: entry.userId,
      exerciseName: entry.exerciseName,
      muscleGroups: this.catalog.muscleGroupsFor(entry.exerciseKey),
      date: entry.performedAt.toISOString(),
      sets: entry.sets.map((set) => {
        const target = unit ?? set.unit;
        return {
          reps: set.reps,
          weight: this.converter.present(set, target),
          unit: target,
          weightKg: roundTo(set.weightKg, 2),
          logged: { weight: set.weight, unit: set.unit },
        };
      }),
      createdAt: entry.createdAt.toISOString(),
    };
  }
}
