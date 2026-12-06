import { Type } from "class-transformer";
import {
  ArrayMinSize,
  IsArray,
  IsDefined,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from "class-validator";
import { Trim, TrimLowercase } from "../../common/validation/transforms";
import { IsIsoDateOrDateTime, IsTimezone } from "../../common/validation/validators";
import { SUPPORTED_WEIGHT_UNITS, type WeightUnit } from "../../units/weight-units";

export const MAX_REPS = 1000;
export const MAX_WEIGHT = 10_000;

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
  @IsNumber(
    { allowNaN: false, allowInfinity: false, maxDecimalPlaces: 3 },
    { message: "weight must be a number with at most 3 decimal places" },
  )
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

  @MaxLength(100)
  @IsNotEmpty()
  @IsString()
  @IsDefined()
  @Trim()
  exerciseName: string;

  @Type(() => WorkoutSetDto)
  @ValidateNested({ each: true })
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
  @ArrayMinSize(1, { message: "entries must contain at least one entry" })
  @IsArray()
  @IsDefined()
  entries: WorkoutEntryDto[];
}
