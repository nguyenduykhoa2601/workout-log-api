import { Inject, Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { ApiException } from "../common/errors/api.exception";
import { type ErrorDetail } from "../common/errors/error-codes";
import { DEFAULT_TIMEZONE, parseInstant } from "../common/time/time";
import { type AppConfig } from "../config/configuration";
import { DatabaseService } from "../database/database.service";
import { EXERCISE_CATALOG, type ExerciseCatalog } from "../exercises/exercise-catalog";
import { displayExerciseName, exerciseKey } from "../exercises/exercise-name";
import { IdempotencyRepository } from "../idempotency/idempotency.repository";
import { stableHash } from "../idempotency/stable-hash";
import { WeightUnitConverter } from "../units/weight-unit.converter";
import { type LogWorkoutsDto } from "./dto/log-workouts.dto";
import { type NewEntry, type StoredEntry } from "./workout.types";
import { WorkoutsRepository } from "./workouts.repository";

export interface LogResult {
  entries: StoredEntry[];
  replayed: boolean;
}

type SerializedEntry = Omit<StoredEntry, "performedAt" | "createdAt"> & {
  performedAt: string;
  createdAt: string;
};

const MAX_FUTURE_SKEW_MS = 24 * 60 * 60 * 1000;
const EARLIEST_DATE = new Date("1900-01-01T00:00:00Z");

@Injectable()
export class WorkoutsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly repository: WorkoutsRepository,
    private readonly idempotency: IdempotencyRepository,
    private readonly converter: WeightUnitConverter,
    private readonly config: ConfigService<AppConfig, true>,
    @Inject(EXERCISE_CATALOG) private readonly catalog: ExerciseCatalog,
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

  private toNewEntries(userId: string, dto: LogWorkoutsDto, now: Date): NewEntry[] {
    const limits = this.config.get("limits", { infer: true });
    const timezone = dto.timezone ?? DEFAULT_TIMEZONE;
    const latest = new Date(now.getTime() + MAX_FUTURE_SKEW_MS);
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
      if (performedAt > latest || performedAt < EARLIEST_DATE) {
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
        sets: entry.sets.map((set) => ({
          reps: set.reps,
          weight: set.weight,
          unit: set.unit,
          weightKg: this.converter.toKilograms(set.weight, set.unit),
        })),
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
