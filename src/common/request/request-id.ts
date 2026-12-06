import { randomUUID } from "node:crypto";
import { type IncomingMessage, type ServerResponse } from "node:http";

export const REQUEST_ID_HEADER = "x-request-id";

const VALID_REQUEST_ID = /^[\w-]{1,128}$/;

export type RequestWithId = IncomingMessage & { id?: string };

export function requestIdMiddleware(
  req: RequestWithId,
  res: ServerResponse,
  next: () => void,
): void {
  const incoming = req.headers[REQUEST_ID_HEADER];
  req.id =
    typeof incoming === "string" && VALID_REQUEST_ID.test(incoming) ? incoming : randomUUID();
  res.setHeader(REQUEST_ID_HEADER, req.id);
  next();
}
