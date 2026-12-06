import { Inject, Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { ApiException } from "../common/errors/api.exception";
import { type ErrorDetail, ErrorCode } from "../common/errors/error-codes";
import { decodeCursor, encodeCursor, filterFingerprint } from "../common/pagination/cursor";
import { DEFAULT_TIMEZONE, parseInstant, parseRangeEnd } from "../common/time/time";
import { type AppConfig } from "../config/configuration";
import { DatabaseService } from "../database/database.service";
import { EXERCISE_CATALOG, type ExerciseCatalog } from "../exercises/exercise-catalog";
import { displayExerciseName, exerciseKey } from "../exercises/exercise-name";
import { IdempotencyRepository } from "../idempotency/idempotency.repository";
import { stableHash } from "../idempotency/stable-hash";
import { ONE_REP_MAX_FORMULA, type OneRepMaxFormula, setVolume } from "../records/one-rep-max";
import { roundTo, WeightUnitConverter } from "../units/weight-unit.converter";
import { type HistoryQueryDto } from "./dto/history-query.dto";
import { type LogWorkoutsDto } from "./dto/log-workouts.dto";
import { type HistoryFilter } from "./history.types";
import { type NewEntry, type StoredEntry } from "./workout.types";
import { WorkoutsRepository } from "./workouts.repository";

export interface LogResult {
  entries: StoredEntry[];
  replayed: boolean;
}

export interface HistoryPage {
  entries: StoredEntry[];
  nextCursor: string | null;
}

type SerializedEntry = Omit<StoredEntry, "performedAt" | "createdAt"> & {
  performedAt: string;
  createdAt: string;
};

const MAX_FUTURE_SKEW_MS = 24 * 60 * 60 * 1000;
const EARLIEST_LOCAL_DATE = "1900-01-01";

@Injectable()
export class WorkoutsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly repository: WorkoutsRepository,
    private readonly idempotency: IdempotencyRepository,
    private readonly converter: WeightUnitConverter,
    private readonly config: ConfigService<AppConfig, true>,
    @Inject(EXERCISE_CATALOG) private readonly catalog: ExerciseCatalog,
    @Inject(ONE_REP_MAX_FORMULA) private readonly oneRepMax: OneRepMaxFormula,
  ) {}

  async log(
    userId: string,
    dto: LogWorkoutsDto,
    idempotencyKey?: string,
    now = new Date(),
  ): Promise<LogResult> {
    const entries = this.toNewEntries(userId, dto, now);

    return this.database.transaction(async (client) => {
      if (idempotencyKey) {
        const claim = await this.idempotency.claim<SerializedEntry[]>(
          client,
          userId,
          idempotencyKey,
          stableHash(dto),
        );
        if (!claim.claimed) return { entries: claim.response.map(deserialize), replayed: true };
      }

      const stored = await this.repository.insertEntries(client, entries);
      if (idempotencyKey) await this.idempotency.complete(client, userId, idempotencyKey, stored);
      return { entries: stored, replayed: false };
    });
  }

  async history(userId: string, query: HistoryQueryDto): Promise<HistoryPage> {
    const limits = this.config.get("limits", { infer: true });
    const limit = Math.min(query.limit ?? limits.pageSizeDefault, limits.pageSizeMax);
    const timezone = query.timezone ?? DEFAULT_TIMEZONE;
    const filter: HistoryFilter = { userId, limit: limit + 1 };

    if (query.exercise !== undefined) filter.exerciseLike = exerciseKey(query.exercise);
    if (query.muscleGroup !== undefined) {
      if (!this.catalog.hasMuscleGroup(query.muscleGroup)) {
        throw ApiException.badRequest(
          ErrorCode.UnknownMuscleGroup,
          `Unknown muscle group "${query.muscleGroup}"`,
          {
            field: "muscleGroup",
            message: `must be one of: ${this.catalog.muscleGroups().join(", ")}`,
          },
        );
      }
      filter.exerciseKeys = this.catalog.exerciseKeysFor(query.muscleGroup);
    }
    if (query.from !== undefined) filter.from = parseInstant(query.from, timezone);
    if (query.to !== undefined) filter.to = parseRangeEnd(query.to, timezone);
    if (filter.from && filter.to && filter.from >= filter.to) {
      throw ApiException.validation([{ field: "from", message: "from must be before to" }]);
    }
    const fingerprint = filterFingerprint({
      userId,
      exercise: filter.exerciseLike ?? null,
      muscleGroup: query.muscleGroup?.toLowerCase() ?? null,
      from: filter.from?.toISOString() ?? null,
      to: filter.to?.toISOString() ?? null,
    });
    if (query.cursor !== undefined) filter.after = decodeCursor(query.cursor, fingerprint);

    const rows = await this.repository.findPage(filter);
    const entries = rows.slice(0, limit);
    const last = entries.at(-1);
    const nextCursor =
      rows.length > limit && last
        ? encodeCursor({ performedAt: last.performedAt, id: last.id }, fingerprint)
        : null;
    return { entries, nextCursor };
  }

  async findOne(userId: string, entryId: string): Promise<StoredEntry> {
    const entry = await this.repository.findById(userId, entryId);
    if (!entry) throw ApiException.notFound(`Workout entry ${entryId} was not found`);
    return entry;
  }

  private toNewEntries(userId: string, dto: LogWorkoutsDto, now: Date): NewEntry[] {
    const limits = this.config.get("limits", { infer: true });
    const timezone = dto.timezone ?? DEFAULT_TIMEZONE;
    const latest = new Date(now.getTime() + MAX_FUTURE_SKEW_MS);
    const earliest = parseInstant(EARLIEST_LOCAL_DATE, timezone);
    const problems: ErrorDetail[] = [];

    if (dto.entries.length > limits.bulkMaxEntries) {
      throw ApiException.validation([
        {
          field: "entries",
          message: `entries must contain at most ${limits.bulkMaxEntries} entries per request`,
        },
      ]);
    }

    const entries = dto.entries.map((entry, index): NewEntry => {
      const performedAt = parseInstant(entry.date, timezone);
      if (performedAt > latest || performedAt < earliest) {
        problems.push({
          field: `entries[${index}].date`,
          message: "date must be between 1900-01-01 and one day from now",
        });
      }
      if (entry.sets.length > limits.bulkMaxSetsPerEntry) {
        problems.push({
          field: `entries[${index}].sets`,
          message: `sets must contain at most ${limits.bulkMaxSetsPerEntry} sets per entry`,
        });
      }
      const key = exerciseKey(entry.exerciseName);
      return {
        id: Bun.randomUUIDv7(),
        userId,
        exerciseName: this.catalog.find(key)?.name ?? displayExerciseName(entry.exerciseName),
        exerciseKey: key,
        performedAt,
        sets: entry.sets.map((set) => {
          const weightKg = this.converter.toKilograms(set.weight, set.unit);
          return {
            reps: set.reps,
            weight: set.weight,
            unit: set.unit,
            weightKg,
            volumeKg: roundTo(setVolume(weightKg, set.reps), 4),
            estimatedOneRepMaxKg: roundTo(this.oneRepMax.estimate(weightKg, set.reps), 4),
          };
        }),
      };
    });

    if (problems.length > 0) throw ApiException.validation(problems);
    return entries;
  }
}

function deserialize(entry: SerializedEntry): StoredEntry {
  return {
    ...entry,
    performedAt: new Date(entry.performedAt),
    createdAt: new Date(entry.createdAt),
  };
}
