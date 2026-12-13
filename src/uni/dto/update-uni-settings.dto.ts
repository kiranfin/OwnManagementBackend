import { UniReminder } from "@prisma/client";
import { IsBoolean, IsEnum, IsOptional } from "class-validator";

export class UpdateUniSettingsDto {
  @IsOptional()
  @IsBoolean()
  autoAssign?: boolean;

  @IsOptional()
  @IsEnum(UniReminder)
  reminder?: UniReminder;

  @IsOptional()
  @IsBoolean()
  pushNewDeadline?: boolean;

  @IsOptional()
  @IsBoolean()
  pushSyncProblem?: boolean;
}
