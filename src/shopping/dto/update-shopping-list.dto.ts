import { IsOptional, IsString, MaxLength } from "class-validator";

export class UpdateShoppingListDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  name?: string;
}
