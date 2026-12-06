import { BadRequestException, Controller, Get, Inject, Query } from "@nestjs/common";
import { EXERCISE_CATALOG, type ExerciseCatalog } from "./exercise-catalog";

@Controller("exercises")
export class ExercisesController {
  constructor(@Inject(EXERCISE_CATALOG) private readonly catalog: ExerciseCatalog) {}

  @Get()
  list(@Query("muscleGroup") muscleGroup?: string) {
    if (muscleGroup !== undefined && !this.catalog.hasMuscleGroup(muscleGroup)) {
      throw new BadRequestException(
        `Unknown muscle group "${muscleGroup}". Known groups: ${this.catalog.muscleGroups().join(", ")}`,
      );
    }
    return {
      data: this.catalog
        .list(muscleGroup)
        .map(({ name, muscleGroups }) => ({ name, muscleGroups })),
      meta: { muscleGroups: this.catalog.muscleGroups() },
    };
  }
}
