import { roundTo } from "../units/weight-unit.converter";

export interface MetricChange {
  current: number | null;
  previous: number | null;
  difference: number | null;
  percentChange: number | null;
  improved: boolean | null;
}

export function compareMetric(current: number | null, previous: number | null): MetricChange {
  const shown = (value: number | null) => (value === null ? null : roundTo(value, 2));
  if (current === null || previous === null) {
    return {
      current: shown(current),
      previous: shown(previous),
      difference: null,
      percentChange: null,
      improved: null,
    };
  }
  const difference = roundTo(current - previous, 2);
  return {
    current: shown(current),
    previous: shown(previous),
    difference,
    percentChange: previous === 0 ? null : roundTo(((current - previous) / previous) * 100, 2),
    improved: difference > 0,
  };
}
