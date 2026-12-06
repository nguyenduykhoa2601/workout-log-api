import { type IncomingMessage, type ServerResponse } from "node:http";
import { type ErrorBody, ErrorCode } from "../errors/error-codes";
import { type RequestWithId } from "./request-id";

const METHODS_WITH_BODY = new Set(["POST", "PUT", "PATCH"]);

function sendError(
  req: RequestWithId,
  res: ServerResponse,
  status: number,
  code: ErrorCode,
  message: string,
): void {
  const body: ErrorBody = { error: { code, message, ...(req.id ? { requestId: req.id } : {}) } };
  res.statusCode = status;
  res.setHeader("content-type", "application/json; charset=utf-8");
  res.end(JSON.stringify(body));
}

function hasBody(req: IncomingMessage): boolean {
  const length = req.headers["content-length"];
  return req.headers["transfer-encoding"] !== undefined || (length !== undefined && length !== "0");
}

export function requireJsonBody(req: RequestWithId, res: ServerResponse, next: () => void): void {
  const type = req.headers["content-type"]?.split(";")[0].trim().toLowerCase();
  if (METHODS_WITH_BODY.has(req.method ?? "") && hasBody(req) && type !== "application/json") {
    sendError(
      req,
      res,
      415,
      ErrorCode.UnsupportedMediaType,
      "Request body must be sent as application/json",
    );
    return;
  }
  next();
}

export function jsonNotFound(req: RequestWithId, res: ServerResponse): void {
  sendError(req, res, 404, ErrorCode.NotFound, `Cannot ${req.method} ${req.url}`);
}
