import { describe, expect, it } from "bun:test";
import { stableHash } from "./stable-hash";

describe("stableHash", () => {
  it("ignores object key order", () => {
    expect(stableHash({ a: 1, b: { c: 2, d: [1, 2] } })).toBe(
      stableHash({ b: { d: [1, 2], c: 2 }, a: 1 }),
    );
  });

  it("is sensitive to array order and values", () => {
    expect(stableHash({ sets: [1, 2] })).not.toBe(stableHash({ sets: [2, 1] }));
    expect(stableHash({ weight: 100 })).not.toBe(stableHash({ weight: 100.5 }));
  });
});
