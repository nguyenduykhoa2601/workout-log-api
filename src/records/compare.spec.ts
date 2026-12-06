import { describe, expect, it } from "bun:test";
import { compareMetric } from "./compare";

describe("compareMetric", () => {
  it("reports the difference and percent change between periods", () => {
    expect(compareMetric(110, 100)).toEqual({
      current: 110,
      previous: 100,
      difference: 10,
      percentChange: 10,
      improved: true,
    });
  });

  it("marks regressions and equal values as not improved", () => {
    expect(compareMetric(95, 100)).toMatchObject({
      difference: -5,
      percentChange: -5,
      improved: false,
    });
    expect(compareMetric(100, 100)).toMatchObject({
      difference: 0,
      percentChange: 0,
      improved: false,
    });
  });

  it("leaves the change empty when either period has no data", () => {
    expect(compareMetric(100, null)).toEqual({
      current: 100,
      previous: null,
      difference: null,
      percentChange: null,
      improved: null,
    });
    expect(compareMetric(null, null).difference).toBeNull();
  });

  it("does not divide by a zero baseline", () => {
    expect(compareMetric(20, 0)).toMatchObject({
      difference: 20,
      percentChange: null,
      improved: true,
    });
  });

  it("rounds floating point noise", () => {
    expect(compareMetric(102.06, 99.79).difference).toBe(2.27);
  });
});
