import { Transform } from "class-transformer";
import { IsBoolean, IsOptional, IsString, MaxLength, MinLength } from "class-validator";

export class UpdateProfileDto {
  /** Name the other household member sees, for example "Lea". */
  @Transform(({ value }: { value: unknown }) => (typeof value === "string" ? value.trim() : value))
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(40)
  displayName?: string;

  /** Push messages for what the other household member does. */
  @IsOptional()
  @IsBoolean()
  pushSharedEnabled?: boolean;
}
