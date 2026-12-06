import { Injectable } from "@nestjs/common";
import { DatabaseService, type Queryable } from "../database/database.service";
import { type WeightUnit } from "../units/weight-units";
import { type HistoryFilter } from "./history.types";
import { type NewEntry, type StoredEntry } from "./workout.types";

interface EntryRow {
  id: string;
  user_id: string;
  exercise_name: string;
  exercise_key: string;
  performed_at: Date;
  created_at: Date;
  sets: { reps: number; weight: number; unit: WeightUnit; weight_kg: number }[];
}

const ENTRY_WITH_SETS = `
  e.id, e.user_id, e.exercise_name, e.exercise_key, e.performed_at, e.created_at,
  (
    SELECT json_agg(
      json_build_object('reps', s.reps, 'weight', s.weight, 'unit', s.unit, 'weight_kg', s.weight_kg)
      ORDER BY s.position
    )
    FROM workout_sets s
    WHERE s.entry_id = e.id
  ) AS sets
`;

export function escapeLike(term: string): string {
  return term.replace(/[\\%_]/g, (match) => `\\${match}`);
}

function toEntry(row: EntryRow): StoredEntry {
  return {
    id: row.id,
    userId: row.user_id,
    exerciseName: row.exercise_name,
    exerciseKey: row.exercise_key,
    performedAt: row.performed_at,
    createdAt: row.created_at,
    sets: (row.sets ?? []).map((set) => ({
      reps: set.reps,
      weight: Number(set.weight),
      unit: set.unit,
      weightKg: Number(set.weight_kg),
    })),
  };
}

@Injectable()
export class WorkoutsRepository {
  constructor(private readonly database: DatabaseService) {}

  async findPage(filter: HistoryFilter): Promise<StoredEntry[]> {
    const values: unknown[] = [filter.userId];
    const conditions = ["e.user_id = $1"];
    const bind = (value: unknown) => {
      values.push(value);
      return `$${values.length}`;
    };

    if (filter.exerciseLike !== undefined) {
      conditions.push(`e.exercise_key LIKE ${bind(`%${escapeLike(filter.exerciseLike)}%`)}`);
    }
    if (filter.exerciseKeys !== undefined) {
      conditions.push(`e.exercise_key = ANY(${bind(filter.exerciseKeys)}::text[])`);
    }
    if (filter.from !== undefined) conditions.push(`e.performed_at >= ${bind(filter.from)}`);
    if (filter.to !== undefined) conditions.push(`e.performed_at < ${bind(filter.to)}`);
    if (filter.after !== undefined) {
      conditions.push(
        `(e.performed_at, e.id) < (${bind(filter.after.performedAt)}, ${bind(filter.after.id)}::uuid)`,
      );
    }

    const rows = await this.database.query<EntryRow>(
      `SELECT ${ENTRY_WITH_SETS}
       FROM workout_entries e
       WHERE ${conditions.join(" AND ")}
       ORDER BY e.performed_at DESC, e.id DESC
       LIMIT ${bind(filter.limit)}`,
      values,
    );
    return rows.map(toEntry);
  }

  async findById(userId: string, id: string): Promise<StoredEntry | undefined> {
    const rows = await this.database.query<EntryRow>(
      `SELECT ${ENTRY_WITH_SETS} FROM workout_entries e WHERE e.user_id = $1 AND e.id = $2`,
      [userId, id],
    );
    return rows[0] ? toEntry(rows[0]) : undefined;
  }

  async insertEntries(client: Queryable, entries: NewEntry[]): Promise<StoredEntry[]> {
    const { rows } = await client.query<{ id: string; created_at: Date }>(
      `INSERT INTO workout_entries (id, user_id, exercise_name, exercise_key, performed_at)
       SELECT * FROM unnest($1::uuid[], $2::text[], $3::text[], $4::text[], $5::timestamptz[])
       RETURNING id, created_at`,
      [
        entries.map((entry) => entry.id),
        entries.map((entry) => entry.userId),
        entries.map((entry) => entry.exerciseName),
        entries.map((entry) => entry.exerciseKey),
        entries.map((entry) => entry.performedAt),
      ],
    );

    const sets = entries.flatMap((entry) =>
      entry.sets.map((set, position) => ({ entry, set, position })),
    );
    await client.query(
      `INSERT INTO workout_sets
         (entry_id, position, user_id, exercise_key, performed_at,
          reps, weight, unit, weight_kg, volume_kg, estimated_1rm_kg)
       SELECT * FROM unnest(
         $1::uuid[], $2::smallint[], $3::text[], $4::text[], $5::timestamptz[],
         $6::integer[], $7::numeric[], $8::text[], $9::numeric[], $10::numeric[], $11::numeric[]
       )`,
      [
        sets.map(({ entry }) => entry.id),
        sets.map(({ position }) => position),
        sets.map(({ entry }) => entry.userId),
        sets.map(({ entry }) => entry.exerciseKey),
        sets.map(({ entry }) => entry.performedAt),
        sets.map(({ set }) => set.reps),
        sets.map(({ set }) => set.weight),
        sets.map(({ set }) => set.unit),
        sets.map(({ set }) => set.weightKg),
        sets.map(({ set }) => set.volumeKg),
        sets.map(({ set }) => set.estimatedOneRepMaxKg),
      ],
    );

    const createdAt = new Map(rows.map((row) => [row.id, row.created_at]));
    return entries.map((entry) => ({
      ...entry,
      sets: entry.sets.map(({ reps, weight, unit, weightKg }) => ({
        reps,
        weight,
        unit,
        weightKg,
      })),
      createdAt: createdAt.get(entry.id) as Date,
    }));
  }
}
