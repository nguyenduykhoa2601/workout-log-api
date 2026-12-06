import { describe, expect, it } from "bun:test";
import { escapeLike } from "./workouts.repository";

describe("escapeLike", () => {
  it("escapes LIKE wildcards and the escape character", () => {
    expect(escapeLike("50%_row\\x")).toBe("50\\%\\_row\\\\x");
  });

  it("leaves ordinary text untouched", () => {
    expect(escapeLike("bench press")).toBe("bench press");
  });
});
