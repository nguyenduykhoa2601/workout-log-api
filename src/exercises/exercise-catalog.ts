export interface ExerciseDefinition {
  name: string;
  key: string;
  muscleGroups: string[];
}

export interface ExerciseCatalog {
  list(muscleGroup?: string): ExerciseDefinition[];
  muscleGroups(): string[];
  hasMuscleGroup(muscleGroup: string): boolean;
  muscleGroupsFor(exerciseKey: string): string[];
  exerciseKeysFor(muscleGroup: string): string[];
}

export const EXERCISE_CATALOG = Symbol("EXERCISE_CATALOG");
