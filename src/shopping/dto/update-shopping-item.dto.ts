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
  @IsString()
  @MaxLength(300)
  note?: string | null;

  @IsOptional()
  @IsBoolean()
  checked?: boolean;

  @IsOptional()
  @IsBoolean()
  marked?: boolean;

  /** Moves the item to another market of the same user. */
  @IsOptional()
  @IsString()
  shoppingListId?: string;
}
