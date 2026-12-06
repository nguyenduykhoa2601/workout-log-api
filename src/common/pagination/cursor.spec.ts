import { describe, expect, it } from "bun:test";
import { ApiException } from "../errors/api.exception";
import { decodeCursor, encodeCursor, filterFingerprint } from "./cursor";

const encode = (payload: unknown) => Buffer.from(JSON.stringify(payload)).toString("base64url");

describe("cursor codec", () => {
  const cursor = {
    performedAt: new Date("2026-12-01T10:00:00.000Z"),
    id: "01a249cb-ce65-7000-80b5-46145ea58169",
  };
  const fingerprint = filterFingerprint({ userId: "u1", exercise: "bench" });

  it("round-trips a position for the same filters", () => {
    expect(decodeCursor(encodeCursor(cursor, fingerprint), fingerprint)).toEqual(cursor);
  });

  it("produces URL-safe output", () => {
    expect(encodeCursor(cursor, fingerprint)).toMatch(/^[\w-]+$/);
  });

  it("rejects a cursor issued for different filters", () => {
    const other = filterFingerprint({ userId: "u1", exercise: "squat" });
    expect(() => decodeCursor(encodeCursor(cursor, fingerprint), other)).toThrow(ApiException);
  });

  it.each([
    ["random text", "not-a-cursor"],
    ["valid base64 of non JSON", Buffer.from("hello").toString("base64url")],
    ["missing id", encode({ t: "2026-12-01T00:00:00.000Z" })],
    ["bad timestamp", encode({ t: "yesterday", id: cursor.id })],
    [
      "timestamp outside the Postgres range",
      encode({ t: "-271821-04-20T00:00:00.000Z", id: cursor.id }),
    ],
    ["non canonical timestamp", encode({ t: "2026-12-01T10:00:00Z", id: cursor.id })],
    ["JSON null", Buffer.from("null").toString("base64url")],
  ])("rejects %s", (_label, value) => {
    expect(() => decodeCursor(value, fingerprint)).toThrow(ApiException);
  });
});
