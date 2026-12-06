import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from "@nestjs/common";
import { type Request, type Response } from "express";
import { ApiException } from "./api.exception";
import { type ErrorBody, ErrorCode } from "./error-codes";

const STATUS_CODES: Partial<Record<number, ErrorCode>> = {
  [HttpStatus.BAD_REQUEST]: ErrorCode.ValidationFailed,
  [HttpStatus.NOT_FOUND]: ErrorCode.NotFound,
  [HttpStatus.METHOD_NOT_ALLOWED]: ErrorCode.MethodNotAllowed,
  [HttpStatus.CONFLICT]: ErrorCode.Conflict,
  [HttpStatus.PAYLOAD_TOO_LARGE]: ErrorCode.PayloadTooLarge,
  [HttpStatus.UNSUPPORTED_MEDIA_TYPE]: ErrorCode.UnsupportedMediaType,
  [HttpStatus.TOO_MANY_REQUESTS]: ErrorCode.RateLimited,
  [HttpStatus.SERVICE_UNAVAILABLE]: ErrorCode.ServiceUnavailable,
};

const PG_QUERY_CANCELED = "57014";
const UNAVAILABLE_CODES = new Set([
  "ECONNREFUSED",
  "ECONNRESET",
  "ETIMEDOUT",
  "57P01",
  "57P03",
  "53300",
]);
const POOL_TIMEOUT_MESSAGE = "timeout exceeded when trying to connect";

interface BodyParserError {
  type?: string;
  status?: number;
}

interface PgError {
  code?: string;
}

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const context = host.switchToHttp();
    const request = context.getRequest<Request & { id?: string }>();
    const response = context.getResponse<Response>();

    const { status, body } = this.toBody(exception);
    if (request.id !== undefined) body.error.requestId = String(request.id);

    if (status >= HttpStatus.INTERNAL_SERVER_ERROR) {
      this.logger.error({ err: exception, requestId: request.id }, body.error.message);
    }
    response.status(status).json(body);
  }

  private toBody(exception: unknown): { status: number; body: ErrorBody } {
    if (exception instanceof ApiException) {
      return this.build(
        exception.getStatus(),
        exception.code,
        exception.message,
        exception.details,
      );
    }

    const parserError = this.bodyParserError(exception);
    if (parserError?.type === "entity.parse.failed") {
      return this.build(
        HttpStatus.BAD_REQUEST,
        ErrorCode.MalformedJson,
        "Request body is not valid JSON",
      );
    }
    if (parserError?.type === "entity.too.large") {
      return this.build(
        HttpStatus.PAYLOAD_TOO_LARGE,
        ErrorCode.PayloadTooLarge,
        "Request body exceeds the allowed size",
      );
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const fallback = status < 500 ? ErrorCode.BadRequest : ErrorCode.InternalError;
      const code = STATUS_CODES[status] ?? fallback;
      return this.build(status, code, this.messageOf(exception));
    }

    if ((exception as PgError)?.code === PG_QUERY_CANCELED) {
      return this.build(
        HttpStatus.SERVICE_UNAVAILABLE,
        ErrorCode.QueryTimeout,
        "The query took too long; narrow the filters and retry",
      );
    }

    if (this.isDatabaseUnavailable(exception)) {
      return this.build(
        HttpStatus.SERVICE_UNAVAILABLE,
        ErrorCode.ServiceUnavailable,
        "The database is temporarily unavailable; retry shortly",
      );
    }

    return this.build(
      HttpStatus.INTERNAL_SERVER_ERROR,
      ErrorCode.InternalError,
      "An unexpected error occurred",
    );
  }

  private isDatabaseUnavailable(exception: unknown): boolean {
    if (!(exception instanceof Error)) return false;
    const code = (exception as PgError).code;
    return (
      (code !== undefined && UNAVAILABLE_CODES.has(code)) ||
      exception.message.includes(POOL_TIMEOUT_MESSAGE)
    );
  }

  private bodyParserError(exception: unknown): BodyParserError | undefined {
    const candidate = exception instanceof HttpException ? exception.cause : exception;
    if (candidate && typeof candidate === "object" && "type" in candidate) {
      return candidate as BodyParserError;
    }
    return undefined;
  }

  private messageOf(exception: HttpException): string {
    const response = exception.getResponse();
    if (typeof response === "string") return response;
    const message = (response as { message?: unknown }).message;
    if (Array.isArray(message)) return message.join("; ");
    return typeof message === "string" ? message : exception.message;
  }

  private build(
    status: number,
    code: ErrorCode,
    message: string,
    details?: ErrorBody["error"]["details"],
  ): { status: number; body: ErrorBody } {
    return { status, body: { error: { code, message, ...(details?.length ? { details } : {}) } } };
  }
}
