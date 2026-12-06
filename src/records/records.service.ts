import { Inject, Injectable } from "@nestjs/common";
import { ApiException } from "../common/errors/api.exception";
import { type ErrorDetail } from "../common/errors/error-codes";
import {
  DEFAULT_TIMEZONE,
  parseInstant,
  parseRangeEnd,
  periodRange,
  type TimeRange,
} from "../common/time/time";
import { EXERCISE_CATALOG, type ExerciseCatalog } from "../exercises/exercise-catalog";
import { displayExerciseName, exerciseKey } from "../exercises/exercise-name";
import { type CompareQueryDto } from "./dto/compare-query.dto";
import { type RecordsQueryDto } from "./dto/records-query.dto";
import { RecordsRepository } from "./records.repository";
import { type PersonalRecords } from "./records.types";

export interface RecordsResult {
  exerciseName: string;
  range: Partial<TimeRange> | null;
  records: PersonalRecords;
}

export interface ComparisonResult {
  exerciseName: string;
  current: { range: TimeRange; records: PersonalRecords };
  previous: { range: TimeRange; records: PersonalRecords };
}

const EXPLICIT_FIELDS = ["currentFrom", "currentTo", "previousFrom", "previousTo"] as const;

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

  async compare(
    userId: string,
    query: CompareQueryDto,
    now = new Date(),
  ): Promise<ComparisonResult> {
    const { current, previous } = this.comparisonRanges(query, now);
    const [currentResult, previousResult] = await Promise.all([
      this.findInRange(userId, query.exercise, current),
      this.findInRange(userId, query.exercise, previous),
    ]);
    return {
      exerciseName: currentResult.exerciseName,
      current: { range: current, records: currentResult.records },
      previous: { range: previous, records: previousResult.records },
    };
  }

  private comparisonRanges(
    query: CompareQueryDto,
    now: Date,
  ): { current: TimeRange; previous: TimeRange } {
    const timezone = query.timezone ?? DEFAULT_TIMEZONE;
    const given = EXPLICIT_FIELDS.filter((field) => query[field] !== undefined);

    if (given.length === 0) {
      const period = query.period ?? "month";
      const anchor = query.anchor ? parseInstant(query.anchor, timezone) : now;
      return {
        current: periodRange(period, anchor, timezone),
        previous: periodRange(period, anchor, timezone, -1),
      };
    }

    const problems: ErrorDetail[] = [];
    if (query.period !== undefined || query.anchor !== undefined) {
      problems.push({
        field: "period",
        message:
          "use either period/anchor or explicit currentFrom/currentTo/previousFrom/previousTo",
      });
    }
    for (const field of EXPLICIT_FIELDS) {
      if (query[field] === undefined) {
        problems.push({ field, message: `${field} is required when using explicit ranges` });
      }
    }
    if (problems.length > 0) throw ApiException.validation(problems);

    const current = {
      from: parseInstant(query.currentFrom as string, timezone),
      to: parseRangeEnd(query.currentTo as string, timezone),
    };
    const previous = {
      from: parseInstant(query.previousFrom as string, timezone),
      to: parseRangeEnd(query.previousTo as string, timezone),
    };
    if (current.from >= current.to)
      problems.push({ field: "currentFrom", message: "currentFrom must be before currentTo" });
    if (previous.from >= previous.to)
      problems.push({ field: "previousFrom", message: "previousFrom must be before previousTo" });
    if (problems.length > 0) throw ApiException.validation(problems);
    return { current, previous };
  }
}
