import { registerDecorator, type ValidationOptions } from "class-validator";
import { isIsoDateOrDateTime, isValidTimezone } from "../time/time";

export function IsIsoDateOrDateTime(options?: ValidationOptions): PropertyDecorator {
  return (target, propertyName) =>
    registerDecorator({
      name: "isIsoDateOrDateTime",
      target: target.constructor,
      propertyName: String(propertyName),
      options: {
        message: "$property must be an ISO 8601 date (YYYY-MM-DD) or date-time",
        ...options,
      },
      validator: { validate: (value: unknown) => isIsoDateOrDateTime(value) },
    });
}

export function IsTimezone(options?: ValidationOptions): PropertyDecorator {
  return (target, propertyName) =>
    registerDecorator({
      name: "isTimezone",
      target: target.constructor,
      propertyName: String(propertyName),
      options: {
        message: "$property must be an IANA timezone such as UTC or Asia/Ho_Chi_Minh",
        ...options,
      },
      validator: { validate: (value: unknown) => isValidTimezone(value) },
    });
}
