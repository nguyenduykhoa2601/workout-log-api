import { Inject, Injectable } from "@nestjs/common";
import { roundTo, WeightUnitConverter } from "../units/weight-unit.converter";
import { type WeightUnit } from "../units/weight-units";
import { ONE_REP_MAX_FORMULA, type OneRepMaxFormula, setVolume } from "./one-rep-max";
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
  constructor(
    private readonly converter: WeightUnitConverter,
    @Inject(ONE_REP_MAX_FORMULA) private readonly oneRepMax: OneRepMaxFormula,
  ) {}

  records(records: PersonalRecords, unit: WeightUnit): RecordsView {
    return Object.fromEntries(
      RECORD_METRICS.map((metric) => [metric, this.record(records[metric], metric, unit)]),
    ) as RecordsView;
  }

  /*
   * Unrounded value of a metric in the requested unit. When the set was logged
   * in that unit the original weight is used, so 0.5 lb x 1000 is exactly 500 lb
   * rather than a value rebuilt from the 4-decimal kilogram column.
   */
  metricValue(set: RecordSet, metric: keyof PersonalRecords, unit: WeightUnit): number {
    if (set.unit === unit) {
      switch (metric) {
        case "heaviestSet":
          return set.weight;
        case "highestVolumeSet":
          return setVolume(set.weight, set.reps);
        case "bestEstimatedOneRepMax":
          return this.oneRepMax.estimate(set.weight, set.reps);
      }
    }
    switch (metric) {
      case "heaviestSet":
        return this.converter.fromKilogramsExact(set.weightKg, unit);
      case "highestVolumeSet":
        return this.converter.fromKilogramsExact(set.volumeKg, unit);
      case "bestEstimatedOneRepMax":
        return this.converter.fromKilogramsExact(set.estimatedOneRepMaxKg, unit);
    }
  }

  rawValues(
    records: PersonalRecords,
    unit: WeightUnit,
  ): Record<keyof PersonalRecords, number | null> {
    return Object.fromEntries(
      RECORD_METRICS.map((metric) => {
        const set = records[metric];
        return [metric, set ? this.metricValue(set, metric, unit) : null];
      }),
    ) as Record<keyof PersonalRecords, number | null>;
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
