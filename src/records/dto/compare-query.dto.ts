import { IsDefined, IsIn, IsNotEmpty, IsOptional, IsString } from "class-validator";
import { type PeriodUnit } from "../../common/time/time";
import { Trim, TrimLowercase } from "../../common/validation/transforms";
import {
  HasLetterOrDigit,
  IsIsoDateOrDateTime,
  MaxCodePoints,
  NoControlCharacters,
} from "../../common/validation/validators";
import { UnitTimezoneQueryDto } from "../../workouts/dto/history-query.dto";

const PERIODS: PeriodUnit[] = ["week", "month", "quarter", "year"];

export class CompareQueryDto extends UnitTimezoneQueryDto {
  @HasLetterOrDigit()
  @NoControlCharacters()
  @MaxCodePoints(100)
  @IsNotEmpty()
  @IsString()
  @IsDefined()
  @Trim()
  exercise: string;

  @IsIn(PERIODS, { message: `period must be one of: ${PERIODS.join(", ")}` })
  @IsOptional()
  @TrimLowercase()
  period?: PeriodUnit;

  @IsIsoDateOrDateTime()
  @IsOptional()
  anchor?: string;

  @IsIsoDateOrDateTime()
  @IsOptional()
  currentFrom?: string;

  @IsIsoDateOrDateTime()
  @IsOptional()
  currentTo?: string;

  @IsIsoDateOrDateTime()
  @IsOptional()
  previousFrom?: string;

  @IsIsoDateOrDateTime()
  @IsOptional()
  previousTo?: string;
}
