export const ErrorCode = {
  BadRequest: "BAD_REQUEST",
  ValidationFailed: "VALIDATION_FAILED",
  MalformedJson: "MALFORMED_JSON",
  PayloadTooLarge: "PAYLOAD_TOO_LARGE",
  InvalidCursor: "INVALID_CURSOR",
  UnknownMuscleGroup: "UNKNOWN_MUSCLE_GROUP",
  NotFound: "NOT_FOUND",
  MethodNotAllowed: "METHOD_NOT_ALLOWED",
  UnsupportedMediaType: "UNSUPPORTED_MEDIA_TYPE",
  RateLimited: "RATE_LIMITED",
  IdempotencyKeyReused: "IDEMPOTENCY_KEY_REUSED",
  Conflict: "CONFLICT",
  QueryTimeout: "QUERY_TIMEOUT",
  ServiceUnavailable: "SERVICE_UNAVAILABLE",
  InternalError: "INTERNAL_ERROR",
} as const;

export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];

export interface ErrorDetail {
  field: string;
  message: string;
}

export interface ErrorBody {
  error: {
    code: ErrorCode;
    message: string;
    details?: ErrorDetail[];
    requestId?: string;
  };
}
