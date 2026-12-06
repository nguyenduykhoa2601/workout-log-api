import { DateTime, IANAZone } from "luxon";

export const DEFAULT_TIMEZONE = "UTC";

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,9})?)?(Z|[+-]\d{2}:?\d{2})?$/i;

export type PeriodUnit = "week" | "month" | "quarter" | "year";

export interface TimeRange {
  from: Date;
  to: Date;
}

export function isValidTimezone(zone: unknown): zone is string {
  return typeof zone === "string" && IANAZone.isValidZone(zone);
}

export function isDateOnly(value: string): boolean {
  return DATE_ONLY.test(value);
}

export function isIsoDateOrDateTime(value: unknown): value is string {
  if (typeof value !== "string" || !(DATE_ONLY.test(value) || DATE_TIME.test(value))) return false;
  return DateTime.fromISO(value, { zone: DEFAULT_TIMEZONE }).isValid;
}

export function parseInstant(value: string, timezone: string = DEFAULT_TIMEZONE): Date {
  const parsed = DateTime.fromISO(value, { zone: timezone, setZone: false });
  if (!parsed.isValid) throw new RangeError(`Invalid ISO 8601 value: ${value}`);
  return parsed.toUTC().toJSDate();
}

export function parseRangeEnd(value: string, timezone: string = DEFAULT_TIMEZONE): Date {
  if (isDateOnly(value)) {
    return DateTime.fromISO(value, { zone: timezone }).plus({ days: 1 }).toUTC().toJSDate();
  }
  return parseInstant(value, timezone);
}

export function periodRange(
  unit: PeriodUnit,
  anchor: Date,
  timezone: string = DEFAULT_TIMEZONE,
  offset = 0,
): TimeRange {
  const start = DateTime.fromJSDate(anchor, { zone: timezone })
    .startOf(unit, { useLocaleWeeks: false })
    .plus({ [`${unit}s`]: offset });
  return {
    from: start.toUTC().toJSDate(),
    to: start
      .plus({ [`${unit}s`]: 1 })
      .toUTC()
      .toJSDate(),
  };
}
