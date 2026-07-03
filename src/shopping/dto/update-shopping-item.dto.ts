import { IsBoolean, IsOptional, IsString, MaxLength } from "class-validator";

export class UpdateShoppingItemDto {
  @IsOptional()
  @IsString()
  @MaxLength(160)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  quantity?: string | null;

  @IsOptional()
  @IsBoolean()
  checked?: boolean;
}
