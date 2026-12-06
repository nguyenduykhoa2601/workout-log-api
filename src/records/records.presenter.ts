import { Injectable } from "@nestjs/common";
import { roundTo, WeightUnitConverter } from "../units/weight-unit.converter";
import { type WeightUnit } from "../units/weight-units";
import { type PersonalRecords, RECORD_METRICS, type RecordSet } from "./records.types";

export interface RecordView {
  value: number;
  weight: number;
  reps: number;
  unit: WeightUnit;
  date: string;
  entryId: string;
}

export type RecordsView = Record<keyof PersonalRecords, RecordView | null>;

@Injectable()
export class RecordsPresenter {
  constructor(private readonly converter: WeightUnitConverter) {}

  records(records: PersonalRecords, unit: WeightUnit): RecordsView {
    return Object.fromEntries(
      RECORD_METRICS.map((metric) => [metric, this.record(records[metric], metric, unit)]),
    ) as RecordsView;
  }

  metricValue(set: RecordSet, metric: keyof PersonalRecords, unit: WeightUnit): number {
    switch (metric) {
      case "heaviestSet":
        return this.converter.present(set, unit);
      case "highestVolumeSet":
        return this.converter.fromKilograms(set.volumeKg, unit);
      case "bestEstimatedOneRepMax":
        return this.converter.fromKilograms(set.estimatedOneRepMaxKg, unit);
    }
  }

  private record(
    set: RecordSet | null,
    metric: keyof PersonalRecords,
    unit: WeightUnit,
  ): RecordView | null {
    if (!set) return null;
    return {
      value: roundTo(this.metricValue(set, metric, unit), 2),
      weight: this.converter.present(set, unit),
      reps: set.reps,
      unit,
      date: set.performedAt.toISOString(),
      entryId: set.entryId,
    };
  }
}
