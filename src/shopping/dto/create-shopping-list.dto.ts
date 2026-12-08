import { IsBoolean, IsOptional, IsString, Matches, MaxLength } from "class-validator";

export class CreateShoppingListDto {
  @IsString()
  @MaxLength(120)
  name!: string;

  @IsOptional()
  @IsString()
  @Matches(/^#[0-9A-Fa-f]{6}$/)
  color?: string;

  /** Share with the household. Defaults to true while the user is in a household. */
  @IsOptional()
  @IsBoolean()
  shared?: boolean;
}
