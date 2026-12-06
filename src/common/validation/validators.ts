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

export function IsDecimal(
  maxDecimalPlaces: number,
  options?: ValidationOptions,
): PropertyDecorator {
  return (target, propertyName) =>
    registerDecorator({
      name: "isDecimal",
      target: target.constructor,
      propertyName: String(propertyName),
      options: {
        message: `$property must be a number with at most ${maxDecimalPlaces} decimal places`,
        ...options,
      },
      validator: {
        validate: (value: unknown) =>
          typeof value === "number" &&
          Number.isFinite(value) &&
          Number(value.toFixed(maxDecimalPlaces)) === value,
      },
    });
}

export function MaxCodePoints(max: number, options?: ValidationOptions): PropertyDecorator {
  return (target, propertyName) =>
    registerDecorator({
      name: "maxCodePoints",
      target: target.constructor,
      propertyName: String(propertyName),
      options: { message: `$property must be at most ${max} characters long`, ...options },
      validator: {
        validate: (value: unknown) => typeof value === "string" && [...value].length <= max,
      },
    });
}

const CONTROL_CHARACTERS = /\p{Cc}/u;

export function NoControlCharacters(options?: ValidationOptions): PropertyDecorator {
  return (target, propertyName) =>
    registerDecorator({
      name: "noControlCharacters",
      target: target.constructor,
      propertyName: String(propertyName),
      options: { message: "$property must not contain control characters", ...options },
      validator: {
        validate: (value: unknown) => typeof value !== "string" || !CONTROL_CHARACTERS.test(value),
      },
    });
}

const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;

export function HasLetterOrDigit(options?: ValidationOptions): PropertyDecorator {
  return (target, propertyName) =>
    registerDecorator({
      name: "hasLetterOrDigit",
      target: target.constructor,
      propertyName: String(propertyName),
      options: { message: "$property must contain at least one letter or digit", ...options },
      validator: {
        validate: (value: unknown) => typeof value === "string" && LETTER_OR_DIGIT.test(value),
      },
    });
}
