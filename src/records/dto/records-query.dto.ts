import { IsDefined, IsNotEmpty, IsOptional, IsString } from "class-validator";
import { Trim } from "../../common/validation/transforms";
import { IsIsoDateOrDateTime, MaxCodePoints } from "../../common/validation/validators";
import { UnitQueryDto } from "../../workouts/dto/history-query.dto";

export class RecordsQueryDto extends UnitQueryDto {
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
