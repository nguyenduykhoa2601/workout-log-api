import { describe, expect, it } from "bun:test";
import { WeightUnitConverter, roundTo } from "./weight-unit.converter";
import { isWeightUnit, SUPPORTED_WEIGHT_UNITS, WEIGHT_UNITS } from "./weight-units";

describe("WeightUnitConverter", () => {
  const converter = new WeightUnitConverter();

  it("keeps kilograms unchanged", () => {
    expect(converter.toKilograms(100, "kg")).toBe(100);
  });

  it("converts pounds using the exact international pound", () => {
    expect(converter.toKilograms(225, "lb")).toBe(102.0583);
    expect(converter.toKilograms(1, "lb")).toBe(0.4536);
  });

  it("converts kilograms back to the requested unit for display", () => {
    expect(converter.fromKilograms(100, "lb")).toBe(220.46);
    expect(converter.fromKilograms(102.0583, "kg")).toBe(102.06);
  });

  it("returns the originally logged value when the requested unit matches", () => {
    const set = { weight: 225, unit: "lb" as const, weightKg: 102.0583 };
    expect(converter.present(set, "lb")).toBe(225);
    expect(converter.present(set, "kg")).toBe(102.06);
  });

  it("handles zero weight for bodyweight movements", () => {
    expect(converter.toKilograms(0, "lb")).toBe(0);
    expect(converter.fromKilograms(0, "lb")).toBe(0);
  });
});

describe("weight unit registry", () => {
  it("derives the supported units from the registry", () => {
    expect(SUPPORTED_WEIGHT_UNITS).toEqual(expect.arrayContaining(["kg", "lb"]));
    expect([...SUPPORTED_WEIGHT_UNITS]).toEqual(
      Object.keys(WEIGHT_UNITS) as typeof SUPPORTED_WEIGHT_UNITS,
    );
  });

  it("rejects unknown units and prototype keys", () => {
    expect(isWeightUnit("kg")).toBe(true);
    expect(isWeightUnit("KG")).toBe(false);
    expect(isWeightUnit("stone")).toBe(false);
    expect(isWeightUnit("toString")).toBe(false);
    expect(isWeightUnit(undefined)).toBe(false);
  });
});

describe("roundTo", () => {
  it("rounds half away from zero at the given precision", () => {
    expect(roundTo(1.005, 2)).toBe(1.01);
    expect(roundTo(2.675, 2)).toBe(2.68);
    expect(roundTo(2.135, 2)).toBe(2.14);
    expect(roundTo(1234.5675, 3)).toBe(1234.568);
    expect(roundTo(-2.135, 2)).toBe(-2.14);
  });

  it("handles values printed in exponent notation", () => {
    expect(roundTo(0.0000001, 2)).toBe(0);
  });

  it("matches decimal rounding for every four-decimal value below 50", () => {
    const mismatches: number[] = [];
    for (let i = 0; i < 500_000; i += 1) {
      const hundredths = Math.floor(i / 100) + (i % 100 >= 50 ? 1 : 0);
      if (roundTo(i / 10_000, 2) !== hundredths / 100) mismatches.push(i / 10_000);
    }
    expect(mismatches).toEqual([]);
  });
});
