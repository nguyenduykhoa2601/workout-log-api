import { ApiException } from "../errors/api.exception";
import { ErrorCode } from "../errors/error-codes";

export interface EntryCursor {
  performedAt: Date;
  id: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function encodeCursor(cursor: EntryCursor): string {
  const payload = JSON.stringify({ t: cursor.performedAt.toISOString(), id: cursor.id });
  return Buffer.from(payload, "utf8").toString("base64url");
}

export function decodeCursor(value: string): EntryCursor {
  const invalid = () =>
    ApiException.badRequest(ErrorCode.InvalidCursor, "cursor is malformed or expired", {
      field: "cursor",
      message: "pass the nextCursor value from a previous page unchanged",
    });

  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
  } catch {
    throw invalid();
  }

  const { t, id } = (parsed ?? {}) as { t?: unknown; id?: unknown };
  if (typeof t !== "string" || typeof id !== "string" || !UUID.test(id)) throw invalid();
  const performedAt = new Date(t);
  if (Number.isNaN(performedAt.getTime())) throw invalid();
  return { performedAt, id };
}
