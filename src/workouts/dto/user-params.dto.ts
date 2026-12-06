import { Matches } from "class-validator";

export class UserParamsDto {
  @Matches(/^[\w-]{1,128}$/, {
    message: "userId must be 1-128 characters of letters, digits, underscores or hyphens",
  })
  userId: string;
}

export class EntryParamsDto extends UserParamsDto {
  @Matches(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, {
    message: "entryId must be a UUID",
  })
  entryId: string;
}
