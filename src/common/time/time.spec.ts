import { describe, expect, it } from "bun:test";
import {
  isIsoDateOrDateTime,
  isValidTimezone,
  parseInstant,
  parseRangeEnd,
  periodRange,
} from "./time";

describe("isIsoDateOrDateTime", () => {
  it("accepts calendar dates and date-times with or without an offset", () => {
    expect(isIsoDateOrDateTime("2026-12-01")).toBe(true);
    expect(isIsoDateOrDateTime("2026-12-01T07:30:00Z")).toBe(true);
    expect(isIsoDateOrDateTime("2026-12-01T07:30:00.123+07:00")).toBe(true);
    expect(isIsoDateOrDateTime("2026-12-01T07:30")).toBe(true);
  });

  it("rejects impossible dates, other formats and non-strings", () => {
    expect(isIsoDateOrDateTime("2026-02-30")).toBe(false);
    expect(isIsoDateOrDateTime("2026-13-01")).toBe(false);
    expect(isIsoDateOrDateTime("01/12/2026")).toBe(false);
    expect(isIsoDateOrDateTime("2026-W49")).toBe(false);
    expect(isIsoDateOrDateTime("")).toBe(false);
    expect(isIsoDateOrDateTime(null)).toBe(false);
    expect(isIsoDateOrDateTime(1764547200000)).toBe(false);
  });
});

describe("isValidTimezone", () => {
  it("accepts IANA zones only", () => {
    expect(isValidTimezone("Asia/Ho_Chi_Minh")).toBe(true);
    expect(isValidTimezone("UTC")).toBe(true);
    expect(isValidTimezone("Mars/Olympus")).toBe(false);
    expect(isValidTimezone(undefined)).toBe(false);
  });
});

describe("parseInstant", () => {
  it("keeps an explicit offset regardless of the request timezone", () => {
    expect(parseInstant("2026-12-01T07:30:00+07:00", "America/New_York").toISOString()).toBe(
      "2026-12-01T00:30:00.000Z",
    );
  });

  it("interprets dates and offset-less times in the request timezone", () => {
    expect(parseInstant("2026-12-01", "Asia/Ho_Chi_Minh").toISOString()).toBe(
      "2026-11-30T17:00:00.000Z",
    );
    expect(parseInstant("2026-12-01T06:00", "Asia/Ho_Chi_Minh").toISOString()).toBe(
      "2026-11-30T23:00:00.000Z",
    );
    expect(parseInstant("2026-12-01").toISOString()).toBe("2026-12-01T00:00:00.000Z");
  });
});

describe("parseRangeEnd", () => {
  it("treats a calendar date as inclusive by moving to the next local midnight", () => {
    expect(parseRangeEnd("2026-12-31", "Asia/Ho_Chi_Minh").toISOString()).toBe(
      "2026-12-31T17:00:00.000Z",
    );
  });

  it("uses an explicit instant as is", () => {
    expect(parseRangeEnd("2026-12-31T10:00:00Z").toISOString()).toBe("2026-12-31T10:00:00.000Z");
  });
});

describe("periodRange", () => {
  const anchor = new Date("2026-12-06T03:00:00Z");

  it("returns the current calendar month in the given timezone", () => {
    const range = periodRange("month", anchor, "Asia/Ho_Chi_Minh");
    expect(range.from.toISOString()).toBe("2026-11-30T17:00:00.000Z");
    expect(range.to.toISOString()).toBe("2026-12-31T17:00:00.000Z");
  });

  it("returns the previous month with a negative offset", () => {
    const range = periodRange("month", anchor, "UTC", -1);
    expect(range.from.toISOString()).toBe("2026-11-01T00:00:00.000Z");
    expect(range.to.toISOString()).toBe("2026-12-01T00:00:00.000Z");
  });

  it("starts ISO weeks on Monday", () => {
    const range = periodRange("week", anchor, "UTC");
    expect(range.from.toISOString()).toBe("2026-11-30T00:00:00.000Z");
    expect(range.to.toISOString()).toBe("2026-12-07T00:00:00.000Z");
  });

  it("handles a daylight saving transition month", () => {
    const range = periodRange("month", new Date("2026-03-15T12:00:00Z"), "America/New_York");
    expect(range.from.toISOString()).toBe("2026-03-01T05:00:00.000Z");
    expect(range.to.toISOString()).toBe("2026-04-01T04:00:00.000Z");
  });
});
