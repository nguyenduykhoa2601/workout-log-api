import { type ErrorBody } from "../../src/common/errors/error-codes";
import {
  type ComparisonResponse,
  type RecordsResponse,
} from "../../src/records/records.controller";
import { type WeightUnit } from "../../src/units/weight-units";
import { type HistoryResponse } from "../../src/workouts/workouts.controller";
import { type EntryView } from "../../src/workouts/workout.presenter";

export type { ComparisonResponse, EntryView, ErrorBody, HistoryResponse, RecordsResponse };

export interface LogResponse {
  data: EntryView[];
  meta: { created: number };
}

export interface SetInput {
  reps: number;
  weight: number;
  unit: WeightUnit;
}

export interface EntryInput {
  date: string;
  exerciseName: string;
  sets: SetInput[];
}

export const USER = "athlete-1";
export const OTHER_USER = "athlete-2";

export const workoutsPath = (userId: string = USER): string => `/api/v1/users/${userId}/workouts`;

export const recordsPath = (userId: string = USER): string =>
  `/api/v1/users/${userId}/personal-records`;

export const set = (reps: number, weight: number, unit: WeightUnit = "kg"): SetInput => ({
  reps,
  weight,
  unit,
});

export const entry = (date: string, exerciseName: string, ...sets: SetInput[]): EntryInput => ({
  date,
  exerciseName,
  sets,
});

export function isoDaysFromNow(days: number): string {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
}

export function errorFields(body: ErrorBody): string[] {
  return (body.error.details ?? []).map((detail) => detail.field);
}
