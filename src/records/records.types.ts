import { type TimeRange } from "../common/time/time";
import { type WeightUnit } from "../units/weight-units";

export interface RecordSet {
  entryId: string;
  performedAt: Date;
  reps: number;
  weight: number;
  unit: WeightUnit;
  weightKg: number;
  volumeKg: number;
  estimatedOneRepMaxKg: number;
}

export interface PersonalRecords {
  heaviestSet: RecordSet | null;
  highestVolumeSet: RecordSet | null;
  bestEstimatedOneRepMax: RecordSet | null;
}

export const RECORD_METRICS: (keyof PersonalRecords)[] = [
  "heaviestSet",
  "highestVolumeSet",
  "bestEstimatedOneRepMax",
];

export interface RecordQuery {
  userId: string;
  exerciseKey: string;
  range?: Partial<TimeRange>;
}
