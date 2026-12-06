import { type WeightUnit } from "../units/weight-units";

export interface StoredSet {
  reps: number;
  weight: number;
  unit: WeightUnit;
  weightKg: number;
}

export interface StoredEntry {
  id: string;
  userId: string;
  exerciseName: string;
  exerciseKey: string;
  performedAt: Date;
  createdAt: Date;
  sets: StoredSet[];
}

export interface NewSet extends StoredSet {
  volumeKg: number;
  estimatedOneRepMaxKg: number;
}

export interface NewEntry {
  id: string;
  userId: string;
  exerciseName: string;
  exerciseKey: string;
  performedAt: Date;
  sets: NewSet[];
}
