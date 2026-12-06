import { HttpException, HttpStatus } from "@nestjs/common";
import { ErrorCode, type ErrorDetail } from "./error-codes";

export class ApiException extends HttpException {
  constructor(
    status: HttpStatus,
    readonly code: ErrorCode,
    message: string,
    readonly details?: ErrorDetail[],
  ) {
    super(message, status);
  }

  static validation(details: ErrorDetail[]): ApiException {
    return new ApiException(
      HttpStatus.BAD_REQUEST,
      ErrorCode.ValidationFailed,
      "Request validation failed",
      details,
    );
  }

  static badRequest(code: ErrorCode, message: string, detail?: ErrorDetail): ApiException {
    return new ApiException(HttpStatus.BAD_REQUEST, code, message, detail ? [detail] : undefined);
  }

  static notFound(message: string): ApiException {
    return new ApiException(HttpStatus.NOT_FOUND, ErrorCode.NotFound, message);
  }
}
