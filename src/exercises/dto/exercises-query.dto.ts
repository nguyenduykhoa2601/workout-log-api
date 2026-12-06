import { IsNotEmpty, IsOptional, IsString } from "class-validator";
import { Trim } from "../../common/validation/transforms";
import { MaxCodePoints, NoControlCharacters } from "../../common/validation/validators";

export class ExercisesQueryDto {
  @NoControlCharacters()
  @MaxCodePoints(50)
  @IsNotEmpty()
  @IsString()
  @IsOptional()
  @Trim()
  muscleGroup?: string;
}
