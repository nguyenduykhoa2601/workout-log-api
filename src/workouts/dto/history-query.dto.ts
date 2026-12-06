import { Type } from "class-transformer";
import { IsIn, IsInt, IsNotEmpty, IsOptional, IsString, Max, Min } from "class-validator";
import { Trim, TrimLowercase } from "../../common/validation/transforms";
import {
  HasLetterOrDigit,
  IsIsoDateOrDateTime,
  IsTimezone,
  MaxCodePoints,
  NoControlCharacters,
} from "../../common/validation/validators";
import { SUPPORTED_WEIGHT_UNITS, type WeightUnit } from "../../units/weight-units";

export const HARD_MAX_PAGE_SIZE = 500;

export class UnitQueryDto {
  @IsIn(SUPPORTED_WEIGHT_UNITS, {
    message: `unit must be one of: ${SUPPORTED_WEIGHT_UNITS.join(", ")}`,
  })
  @IsOptional()
  @TrimLowercase()
  unit?: WeightUnit;

  @IsTimezone()
  @IsOptional()
  timezone?: string;
}

export class HistoryQueryDto extends UnitQueryDto {
  @HasLetterOrDigit()
  @NoControlCharacters()
  @MaxCodePoints(100)
  @IsNotEmpty()
  @IsString()
  @IsOptional()
  @Trim()
  exercise?: string;

  @NoControlCharacters()
  @MaxCodePoints(50)
  @IsNotEmpty()
  @IsString()
  @IsOptional()
  @Trim()
  muscleGroup?: string;

  @IsIsoDateOrDateTime()
  @IsOptional()
  from?: string;

  @IsIsoDateOrDateTime()
  @IsOptional()
  to?: string;

  @Max(HARD_MAX_PAGE_SIZE)
  @Min(1)
  @IsInt()
  @IsOptional()
  @Type(() => Number)
  limit?: number;

  @MaxCodePoints(512)
  @IsString()
  @IsOptional()
  cursor?: string;
}
