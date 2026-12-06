import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDefined,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  Min,
  ValidateNested,
} from "class-validator";
import { Trim, TrimLowercase } from "../../common/validation/transforms";
import {
  HasLetterOrDigit,
  IsDecimal,
  IsIsoDateOrDateTime,
  IsTimezone,
  MaxCodePoints,
  NoControlCharacters,
} from "../../common/validation/validators";
import { SUPPORTED_WEIGHT_UNITS, type WeightUnit } from "../../units/weight-units";

export const MAX_REPS = 1000;
export const MAX_WEIGHT = 10_000;
export const HARD_MAX_ENTRIES = 1000;
export const HARD_MAX_SETS_PER_ENTRY = 200;

// class-validator runs decorators bottom-up and stopAtFirstError keeps only the first
// failure, so presence and type checks sit closest to the property.
export class WorkoutSetDto {
  @Max(MAX_REPS)
  @Min(1)
  @IsInt()
  @IsDefined()
  reps: number;

  @Max(MAX_WEIGHT)
  @Min(0)
  @IsDecimal(3)
  @IsDefined()
  weight: number;

  @IsIn(SUPPORTED_WEIGHT_UNITS, {
    message: `unit must be one of: ${SUPPORTED_WEIGHT_UNITS.join(", ")}`,
  })
  @IsDefined()
  @TrimLowercase()
  unit: WeightUnit;
}

export class WorkoutEntryDto {
  @IsIsoDateOrDateTime()
  @IsDefined()
  date: string;

  @HasLetterOrDigit()
  @NoControlCharacters()
  @MaxCodePoints(100)
  @IsNotEmpty()
  @IsString()
  @IsDefined()
  @Trim()
  exerciseName: string;

  @Type(() => WorkoutSetDto)
  @ValidateNested({ each: true })
  @ArrayMaxSize(HARD_MAX_SETS_PER_ENTRY)
  @ArrayMinSize(1, { message: "sets must contain at least one set" })
  @IsArray()
  @IsDefined()
  sets: WorkoutSetDto[];
}

export class LogWorkoutsDto {
  @IsTimezone()
  @IsOptional()
  timezone?: string;

  @Type(() => WorkoutEntryDto)
  @ValidateNested({ each: true })
  @ArrayMaxSize(HARD_MAX_ENTRIES)
  @ArrayMinSize(1, { message: "entries must contain at least one entry" })
  @IsArray()
  @IsDefined()
  entries: WorkoutEntryDto[];
}
