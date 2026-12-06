import { Injectable } from "@nestjs/common";
import { type Queryable } from "../database/database.service";
import { type NewEntry, type StoredEntry } from "./workout.types";

@Injectable()
export class WorkoutsRepository {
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
         (entry_id, position, user_id, exercise_key, performed_at, reps, weight, unit, weight_kg)
       SELECT * FROM unnest(
         $1::uuid[], $2::smallint[], $3::text[], $4::text[], $5::timestamptz[],
         $6::integer[], $7::numeric[], $8::text[], $9::numeric[]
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
      ],
    );

    const createdAt = new Map(rows.map((row) => [row.id, row.created_at]));
    return entries.map((entry) => ({ ...entry, createdAt: createdAt.get(entry.id) as Date }));
  }
}
