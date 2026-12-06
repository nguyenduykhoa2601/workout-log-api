import Joi from "joi";
import { exerciseKey, displayExerciseName } from "./exercise-name";
import { type ExerciseCatalog, type ExerciseDefinition } from "./exercise-catalog";

interface CatalogDocument {
  exercises: { name: string; muscleGroups: string[] }[];
}

const catalogSchema = Joi.object<CatalogDocument>({
  exercises: Joi.array()
    .items(
      Joi.object({
        name: Joi.string().trim().min(1).max(100).required(),
        muscleGroups: Joi.array().items(Joi.string().trim().min(1).max(50)).min(1).required(),
      }),
    )
    .required(),
});

export class InMemoryExerciseCatalog implements ExerciseCatalog {
  private readonly byKey = new Map<string, ExerciseDefinition>();
  private readonly byMuscleGroup = new Map<string, string[]>();

  constructor(document: unknown) {
    const { error, value } = catalogSchema.validate(document, { abortEarly: false });
    if (error) throw new Error(`Invalid exercise catalog: ${error.message}`);

    for (const exercise of value.exercises) {
      const key = exerciseKey(exercise.name);
      if (this.byKey.has(key)) throw new Error(`Duplicate exercise in catalog: ${exercise.name}`);

      const muscleGroups = [...new Set(exercise.muscleGroups.map((group) => group.toLowerCase()))];
      this.byKey.set(key, { name: displayExerciseName(exercise.name), key, muscleGroups });
      for (const group of muscleGroups) {
        this.byMuscleGroup.set(group, [...(this.byMuscleGroup.get(group) ?? []), key]);
      }
    }
  }

  list(muscleGroup?: string): ExerciseDefinition[] {
    const exercises = [...this.byKey.values()];
    if (!muscleGroup) return exercises;
    const group = muscleGroup.toLowerCase();
    return exercises.filter((exercise) => exercise.muscleGroups.includes(group));
  }

  find(key: string): ExerciseDefinition | undefined {
    return this.byKey.get(key);
  }

  muscleGroups(): string[] {
    return [...this.byMuscleGroup.keys()].sort();
  }

  hasMuscleGroup(muscleGroup: string): boolean {
    return this.byMuscleGroup.has(muscleGroup.toLowerCase());
  }

  muscleGroupsFor(key: string): string[] {
    return this.byKey.get(key)?.muscleGroups ?? [];
  }

  exerciseKeysFor(muscleGroup: string): string[] {
    return this.byMuscleGroup.get(muscleGroup.toLowerCase()) ?? [];
  }
}
