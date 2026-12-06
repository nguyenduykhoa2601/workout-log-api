import { Controller, Get, Inject, Query } from "@nestjs/common";
import { ApiException } from "../common/errors/api.exception";
import { ErrorCode } from "../common/errors/error-codes";
import { ExercisesQueryDto } from "./dto/exercises-query.dto";
import { EXERCISE_CATALOG, type ExerciseCatalog } from "./exercise-catalog";

@Controller("exercises")
export class ExercisesController {
  constructor(@Inject(EXERCISE_CATALOG) private readonly catalog: ExerciseCatalog) {}

  @Get()
  list(@Query() query: ExercisesQueryDto) {
    const { muscleGroup } = query;
    if (muscleGroup !== undefined && !this.catalog.hasMuscleGroup(muscleGroup)) {
      throw ApiException.badRequest(
        ErrorCode.UnknownMuscleGroup,
        `Unknown muscle group "${muscleGroup}"`,
        {
          field: "muscleGroup",
          message: `must be one of: ${this.catalog.muscleGroups().join(", ")}`,
        },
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
