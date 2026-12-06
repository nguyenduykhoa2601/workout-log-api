import { createHash } from "node:crypto";
import { ApiException } from "../errors/api.exception";
import { ErrorCode } from "../errors/error-codes";

export interface EntryCursor {
  performedAt: Date;
  id: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EARLIEST = Date.UTC(1900, 0, 1);
const LATEST = Date.UTC(2100, 0, 1);

export function filterFingerprint(filters: Record<string, unknown>): string {
  return createHash("sha256").update(JSON.stringify(filters)).digest("base64url").slice(0, 16);
}

export function encodeCursor(cursor: EntryCursor, fingerprint: string): string {
  const payload = JSON.stringify({
    t: cursor.performedAt.toISOString(),
    id: cursor.id,
    f: fingerprint,
  });
  return Buffer.from(payload, "utf8").toString("base64url");
}

function invalidCursor(message: string): ApiException {
  return ApiException.badRequest(ErrorCode.InvalidCursor, "cursor is not valid for this request", {
    field: "cursor",
    message,
  });
}

export function decodeCursor(value: string, fingerprint: string): EntryCursor {
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
  } catch {
    throw invalidCursor("pass the nextCursor value from a previous page unchanged");
  }

  const { t, id, f } = (parsed ?? {}) as { t?: unknown; id?: unknown; f?: unknown };
  if (typeof t !== "string" || typeof id !== "string" || !UUID.test(id)) {
    throw invalidCursor("pass the nextCursor value from a previous page unchanged");
  }
  const performedAt = new Date(t);
  const time = performedAt.getTime();
  if (Number.isNaN(time) || time < EARLIEST || time >= LATEST || performedAt.toISOString() !== t) {
    throw invalidCursor("pass the nextCursor value from a previous page unchanged");
  }
  if (f !== fingerprint) {
    throw invalidCursor("the cursor was issued for different filters; start again without it");
  }
  return { performedAt, id };
}
