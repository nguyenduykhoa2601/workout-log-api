import { describe, expect, it } from "bun:test";
import { ApiException } from "../errors/api.exception";
import { decodeCursor, encodeCursor } from "./cursor";

describe("cursor codec", () => {
  const cursor = {
    performedAt: new Date("2026-12-01T10:00:00.000Z"),
    id: "01a249cb-ce65-7000-80b5-46145ea58169",
  };

  it("round-trips a position", () => {
    expect(decodeCursor(encodeCursor(cursor))).toEqual(cursor);
  });

  it("produces URL-safe output", () => {
    expect(encodeCursor(cursor)).toMatch(/^[\w-]+$/);
  });

  it.each([
    ["random text", "not-a-cursor"],
    ["valid base64 of non JSON", Buffer.from("hello").toString("base64url")],
    [
      "missing id",
      Buffer.from(JSON.stringify({ t: "2026-12-01T00:00:00Z" })).toString("base64url"),
    ],
    [
      "bad timestamp",
      Buffer.from(JSON.stringify({ t: "yesterday", id: cursor.id })).toString("base64url"),
    ],
    ["JSON null", Buffer.from("null").toString("base64url")],
  ])("rejects %s", (_label, value) => {
    expect(() => decodeCursor(value)).toThrow(ApiException);
  });
});
