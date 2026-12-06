import { Injectable } from "@nestjs/common";
import { DatabaseService } from "../database/database.service";
import { type WeightUnit } from "../units/weight-units";
import { type PersonalRecords, type RecordQuery, type RecordSet } from "./records.types";

interface RecordRow {
  entry_id: string;
  performed_at: string;
  reps: number;
  weight: number;
  unit: WeightUnit;
  weight_kg: number;
  volume_kg: number;
  estimated_1rm_kg: number;
}

const TIE_BREAK = "s.entry_id ASC, s.position ASC";

const ORDERINGS: Record<keyof PersonalRecords, string> = {
  heaviestSet: `s.weight_kg DESC, s.performed_at ASC, s.reps DESC, ${TIE_BREAK}`,
  highestVolumeSet: `s.volume_kg DESC, s.performed_at ASC, s.weight_kg DESC, ${TIE_BREAK}`,
  bestEstimatedOneRepMax: `s.estimated_1rm_kg DESC, s.performed_at ASC, s.weight_kg DESC, ${TIE_BREAK}`,
};

function toRecordSet(row: RecordRow | null): RecordSet | null {
  if (!row) return null;
  return {
    entryId: row.entry_id,
    performedAt: new Date(row.performed_at),
    reps: row.reps,
    weight: Number(row.weight),
    unit: row.unit,
    weightKg: Number(row.weight_kg),
    volumeKg: Number(row.volume_kg),
    estimatedOneRepMaxKg: Number(row.estimated_1rm_kg),
  };
}

@Injectable()
export class RecordsRepository {
  constructor(private readonly database: DatabaseService) {}

  /*
   * Each record is a separate ORDER BY ... LIMIT 1 so that, without a date
   * range, every one is a single descent of its (user_id, exercise_key,
   * metric DESC) index instead of a scan of the user's history. Unloaded
   * bodyweight sets are excluded because every weight-based metric is 0.
   */
  async findRecords(query: RecordQuery): Promise<PersonalRecords> {
    const values: unknown[] = [query.userId, query.exerciseKey];
    const conditions = ["s.user_id = $1", "s.exercise_key = $2", "s.weight_kg > 0"];
    if (query.range?.from) {
      values.push(query.range.from);
      conditions.push(`s.performed_at >= $${values.length}`);
    }
    if (query.range?.to) {
      values.push(query.range.to);
      conditions.push(`s.performed_at < $${values.length}`);
    }
    const where = conditions.join(" AND ");

    const pick = (ordering: string) => `(
      SELECT row_to_json(best) FROM (
        SELECT s.entry_id, s.performed_at, s.reps, s.weight, s.unit,
               s.weight_kg, s.volume_kg, s.estimated_1rm_kg
        FROM workout_sets s
        WHERE ${where}
        ORDER BY ${ordering}
        LIMIT 1
      ) best
    )`;

    const [row] = await this.database.query<Record<keyof PersonalRecords, RecordRow | null>>(
      `SELECT ${pick(ORDERINGS.heaviestSet)} AS "heaviestSet",
              ${pick(ORDERINGS.highestVolumeSet)} AS "highestVolumeSet",
              ${pick(ORDERINGS.bestEstimatedOneRepMax)} AS "bestEstimatedOneRepMax"`,
      values,
    );

    return {
      heaviestSet: toRecordSet(row.heaviestSet),
      highestVolumeSet: toRecordSet(row.highestVolumeSet),
      bestEstimatedOneRepMax: toRecordSet(row.bestEstimatedOneRepMax),
    };
  }
}
