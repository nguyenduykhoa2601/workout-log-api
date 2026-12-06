import { IsDefined, IsNotEmpty, IsOptional, IsString } from "class-validator";
import { Trim } from "../../common/validation/transforms";
import {
  HasLetterOrDigit,
  IsIsoDateOrDateTime,
  MaxCodePoints,
  NoControlCharacters,
} from "../../common/validation/validators";
import { UnitTimezoneQueryDto } from "../../workouts/dto/history-query.dto";

export class RecordsQueryDto extends UnitTimezoneQueryDto {
  @HasLetterOrDigit()
  @NoControlCharacters()
  @MaxCodePoints(100)
  @IsNotEmpty()
  @IsString()
  @IsDefined()
  @Trim()
  exercise: string;

  @IsIsoDateOrDateTime()
  @IsOptional()
  from?: string;

  @IsIsoDateOrDateTime()
  @IsOptional()
  to?: string;
}
