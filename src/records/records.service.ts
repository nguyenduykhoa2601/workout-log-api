import { Inject, Injectable } from "@nestjs/common";
import { ApiException } from "../common/errors/api.exception";
import { DEFAULT_TIMEZONE, parseInstant, parseRangeEnd, type TimeRange } from "../common/time/time";
import { EXERCISE_CATALOG, type ExerciseCatalog } from "../exercises/exercise-catalog";
import { displayExerciseName, exerciseKey } from "../exercises/exercise-name";
import { type RecordsQueryDto } from "./dto/records-query.dto";
import { RecordsRepository } from "./records.repository";
import { type PersonalRecords } from "./records.types";

export interface RecordsResult {
  exerciseName: string;
  range: Partial<TimeRange> | null;
  records: PersonalRecords;
}

@Injectable()
export class RecordsService {
  constructor(
    private readonly repository: RecordsRepository,
    @Inject(EXERCISE_CATALOG) private readonly catalog: ExerciseCatalog,
  ) {}

  async find(userId: string, query: RecordsQueryDto): Promise<RecordsResult> {
    const timezone = query.timezone ?? DEFAULT_TIMEZONE;
    const range: Partial<TimeRange> = {};
    if (query.from !== undefined) range.from = parseInstant(query.from, timezone);
    if (query.to !== undefined) range.to = parseRangeEnd(query.to, timezone);
    if (range.from && range.to && range.from >= range.to) {
      throw ApiException.validation([{ field: "from", message: "from must be before to" }]);
    }
    const hasRange = range.from !== undefined || range.to !== undefined;
    return this.findInRange(userId, query.exercise, hasRange ? range : null);
  }

  async findInRange(
    userId: string,
    exercise: string,
    range: Partial<TimeRange> | null,
  ): Promise<RecordsResult> {
    const key = exerciseKey(exercise);
    const records = await this.repository.findRecords({
      userId,
      exerciseKey: key,
      ...(range ? { range } : {}),
    });
    return {
      exerciseName: this.catalog.find(key)?.name ?? displayExerciseName(exercise),
      range,
      records,
    };
  }
}
