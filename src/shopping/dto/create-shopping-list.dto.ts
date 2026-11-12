import { IsOptional, IsString, Matches, MaxLength } from "class-validator";

export class CreateShoppingListDto {
  @IsString()
  @MaxLength(120)
  name!: string;

  @IsOptional()
  @IsString()
  @Matches(/^#[0-9A-Fa-f]{6}$/)
  color?: string;
}
