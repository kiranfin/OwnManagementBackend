import { IsBoolean, IsOptional, IsString, Matches, MaxLength } from "class-validator";

export class UpdateShoppingListDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @IsString()
  @Matches(/^#[0-9A-Fa-f]{6}$/)
  color?: string;

  /** Switch between private and shared. Only the creator may make a shared market private. */
  @IsOptional()
  @IsBoolean()
  shared?: boolean;
}
