import { describe, expect, it } from "bun:test";
import { validateSync } from "class-validator";
import { IsDecimal, MaxCodePoints, NoControlCharacters } from "./validators";

class Sample {
  @IsDecimal(3)
  weight: unknown;

  @MaxCodePoints(5)
  name: unknown;
}

function errorsFor(weight: unknown, name: unknown = "ok"): string[] {
  const sample = Object.assign(new Sample(), { weight, name });
  return validateSync(sample).map((error) => error.property);
}

describe("IsDecimal", () => {
  it("accepts integers and up to three decimals", () => {
    expect(errorsFor(100)).toEqual([]);
    expect(errorsFor(102.5)).toEqual([]);
    expect(errorsFor(0.001)).toEqual([]);
    expect(errorsFor(1.1)).toEqual([]);
    expect(errorsFor(9999.999)).toEqual([]);
    expect(errorsFor(135.5)).toEqual([]);
  });

  it("rejects extra precision including exponent notation values", () => {
    expect(errorsFor(1.0001)).toEqual(["weight"]);
    expect(errorsFor(0.0000001)).toEqual(["weight"]);
    expect(errorsFor(10.0000000001)).toEqual(["weight"]);
    expect(errorsFor(1e-10)).toEqual(["weight"]);
  });

  it("rejects non-finite and non-number values", () => {
    expect(errorsFor(Number.NaN)).toEqual(["weight"]);
    expect(errorsFor(Number.POSITIVE_INFINITY)).toEqual(["weight"]);
    expect(errorsFor("10")).toEqual(["weight"]);
  });
});

describe("MaxCodePoints", () => {
  it("counts code points the way Postgres char_length does", () => {
    expect(errorsFor(1, "abcde")).toEqual([]);
    expect(errorsFor(1, "❤️❤️❤️")).toEqual(["name"]);
  });
});

class Named {
  @NoControlCharacters()
  name: unknown;
}

describe("NoControlCharacters", () => {
  const errors = (name: unknown) => validateSync(Object.assign(new Named(), { name })).length;

  it("rejects NUL and other control characters that Postgres text cannot store", () => {
    expect(errors("a\u0000b")).toBe(1);
    expect(errors("tab\there")).toBe(1);
  });

  it("accepts ordinary and unicode text", () => {
    expect(errors("Bench Press")).toBe(0);
    expect(errors(`Caf${String.fromCodePoint(0xe9)} Squat`)).toBe(0);
  });
});
