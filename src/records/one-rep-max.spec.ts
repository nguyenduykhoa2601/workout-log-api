import { describe, expect, it } from "bun:test";
import { EpleyFormula, setVolume } from "./one-rep-max";

describe("EpleyFormula", () => {
  const epley = new EpleyFormula();

  it("applies weight x (1 + reps / 30)", () => {
    expect(epley.estimate(100, 5)).toBeCloseTo(116.6667, 4);
    expect(epley.estimate(100, 10)).toBeCloseTo(133.3333, 4);
    expect(epley.estimate(60, 30)).toBe(120);
  });

  it("follows the formula as specified for single reps", () => {
    expect(epley.estimate(100, 1)).toBeCloseTo(103.3333, 4);
  });

  it("returns zero for unloaded sets", () => {
    expect(epley.estimate(0, 12)).toBe(0);
  });

  it("ranks a heavier triple above a lighter set of ten when the estimate says so", () => {
    expect(epley.estimate(120, 3)).toBeGreaterThan(epley.estimate(95, 10));
    expect(epley.estimate(100, 10)).toBeGreaterThan(epley.estimate(110, 5));
  });
});

describe("setVolume", () => {
  it("multiplies reps by weight", () => {
    expect(setVolume(102.0583, 5)).toBeCloseTo(510.2915, 4);
    expect(setVolume(0, 20)).toBe(0);
  });
});
